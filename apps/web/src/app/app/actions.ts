'use server';
import { revalidatePath } from 'next/cache';
import { AppError, admin, apiKeys, auth, automations, contacts, messaging, payments, senderIds, support, webhooks } from '@photoasms/services';
import { normalizeTzPhone, parseBirthday, type Birthday, type NetworkCode } from '@photoasms/core';
import { act, errorMessage, getCtx, requireCustomer, setFlash, str, withParam } from '@/lib/server';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { swText } from '@/lib/sw-dictionary';

// ---------- Campaigns ----------
export async function campaignControlAction(fd: FormData) {
  const p = await requireCustomer();
  const id = str(fd, 'id');
  const op = str(fd, 'op');
  await act(`/app/campaigns/${id}`, async () => {
    const ctx = getCtx();
    if (op === 'pause') await messaging.pauseCampaign(ctx, p, id);
    else if (op === 'resume') await messaging.resumeCampaign(ctx, p, id);
    else if (op === 'cancel') await messaging.cancelCampaign(ctx, p, id);
    revalidatePath(`/app/campaigns/${id}`);
    return op === 'cancel' ? 'Campaign cancelled. Unsent messages were refunded.' : op === 'pause' ? 'Campaign paused' : 'Campaign resumed';
  });
}

// ---------- Automatic messages ----------
/** Returns the error instead of redirecting with it, so the form keeps everything the customer typed. */
export async function saveAutomationAction(fd: FormData): Promise<{ error: string }> {
  const p = await requireCustomer();
  const id = str(fd, 'id') || undefined;
  let target: string;
  try {
    const frequency = str(fd, 'frequency');
    const r = await automations.saveAutomation(getCtx(), p, {
      id,
      name: str(fd, 'name'),
      kind: str(fd, 'kind') === 'recurring' ? 'recurring' : 'birthday',
      frequency: frequency === 'daily' || frequency === 'weekly' ? frequency : 'monthly',
      weekday: Number(str(fd, 'weekday')) || null,
      dayOfMonth: Number(str(fd, 'dayOfMonth')) || null,
      sendTime: str(fd, 'sendTime'),
      body: String(fd.get('body') ?? ''),
      senderName: str(fd, 'senderName') || null,
      messageType: str(fd, 'messageType') === 'transactional' ? 'transactional' : 'promotional',
      locale: str(fd, 'locale') === 'sw' ? 'sw' : 'en',
      groupIds: fd.getAll('groupIds').map(String).filter(Boolean),
    });
    target = withParam('/app/automations', 'ok', r.cost ? `Automatic message saved. It reaches ${r.recipients} people now and costs about ${r.cost} each time.` : `Automatic message saved. ${r.recipients} contacts have a birthday saved.`);
  } catch (e) {
    const error = errorMessage(e);
    return { error: (await getLocale()) === 'sw' ? swText(error) : error };
  }
  redirect(target);
}

export async function automationControlAction(fd: FormData) {
  const p = await requireCustomer();
  const op = str(fd, 'op');
  await act('/app/automations', async () => {
    const ctx = getCtx();
    const id = str(fd, 'id');
    if (op === 'delete') {
      await automations.deleteAutomation(ctx, p, id);
      return 'Automatic message deleted';
    }
    await automations.setAutomationActive(ctx, p, id, op === 'resume');
    return op === 'resume' ? 'Automatic message resumed' : 'Automatic message paused';
  });
}

// ---------- Contacts ----------
function birthdayInput(text: string): Birthday | null {
  if (!text) return null;
  const b = parseBirthday(text);
  if (!b) throw new AppError('invalid', 'Enter the birthday as day/month, for example 25/12', 422);
  return b;
}

export async function birthdayAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/contacts', async () => {
    await contacts.setBirthday(getCtx(), p, str(fd, 'phone'), birthdayInput(str(fd, 'birthday')));
    return 'Birthday saved';
  });
}

export async function createContactAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/contacts', async () => {
    await contacts.createContact(getCtx(), p, { phone: str(fd, 'phone'), firstName: str(fd, 'firstName') || null, lastName: str(fd, 'lastName') || null, birthday: birthdayInput(str(fd, 'birthday')), groupIds: fd.getAll('groupIds').map(String).filter(Boolean), consent: { source: 'manual', purpose: str(fd, 'purpose') || 'customer communication' } });
    return 'Contact added';
  });
}

export async function deleteContactsAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/contacts', async () => {
    const ids = fd.getAll('ids').map(String);
    if (!ids.length) return 'Nothing selected';
    await contacts.deleteContacts(getCtx(), p, ids);
    return `${ids.length} contact(s) deleted`;
  });
}

export async function toggleOptOutAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/contacts', async () => {
    await contacts.updateContact(getCtx(), p, str(fd, 'id'), { optedOut: str(fd, 'optedOut') === 'true' });
    return 'Contact updated';
  });
}

export async function groupAction(fd: FormData) {
  const p = await requireCustomer();
  const op = str(fd, 'op');
  await act('/app/contacts', async () => {
    const ctx = getCtx();
    if (op === 'create') await contacts.createGroup(ctx, p, str(fd, 'name'));
    else if (op === 'rename') await contacts.renameGroup(ctx, p, str(fd, 'id'), str(fd, 'name'));
    else if (op === 'delete') await contacts.deleteGroup(ctx, p, str(fd, 'id'));
    else if (op === 'add') {
      const ids = fd.getAll('ids').map(String);
      await contacts.addToGroup(ctx, p, str(fd, 'groupId'), ids);
      return `${ids.length} contact(s) added to the group`;
    }
    return 'Groups updated';
  });
}

export async function customFieldAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/contacts', async () => {
    await contacts.createCustomField(getCtx(), p, str(fd, 'label'));
    return 'Field added';
  });
}

export async function importAction(fd: FormData) {
  const p = await requireCustomer();
  const file = fd.get('file');
  let target: string;
  try {
    if (!(file instanceof File) || !file.size) throw new AppError('invalid', 'Choose a CSV or Excel file', 400);
    if (file.size > 10 * 1024 * 1024) throw new AppError('invalid', 'The file is larger than 10 MB', 400);
    const data = Buffer.from(await file.arrayBuffer());
    const pv = await contacts.previewImport(data, file.name);
    const pick = (k: string, fallback?: string) => str(fd, k) || fallback;
    const imp = await contacts.startImport(getCtx(), p, {
      filename: file.name,
      data,
      mapping: { phone: pick('phoneCol', pv.suggested.phone)!, firstName: pick('firstCol', pv.suggested.firstName), lastName: pick('lastCol', pv.suggested.lastName), birthday: pick('birthdayCol', pv.suggested.birthday) },
      groupId: str(fd, 'groupId') || undefined,
      consent: { source: str(fd, 'source') || 'import', purpose: str(fd, 'purpose') },
    });
    target = `/app/contacts/imports/${imp.id}`;
  } catch (e) {
    target = withParam('/app/contacts', 'err', errorMessage(e));
  }
  redirect(target);
}

export async function suppressAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/contacts?tab=optout', async () => {
    const r = await contacts.addSuppressions(getCtx(), p, String(fd.get('numbers') ?? '').split(/[\s,;]+/), 'manual');
    return `${r.added} number(s) added to your opt-out list${r.invalid.length ? `, ${r.invalid.length} invalid` : ''}`;
  });
}

// ---------- Sender IDs ----------
async function uploadFiles(p: Awaited<ReturnType<typeof requireCustomer>>, files: FormDataEntryValue[], kind: string) {
  const ids: string[] = [];
  for (const f of files) {
    if (!(f instanceof File) || !f.size) continue;
    const d = await senderIds.uploadDocument(getCtx(), p, { kind, filename: f.name, mimeType: f.type || 'application/octet-stream', data: Buffer.from(await f.arrayBuffer()) });
    ids.push(d.id);
  }
  return ids;
}

export async function requestSenderAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/sender-ids', async () => {
    const documentIds = await uploadFiles(p, fd.getAll('documents'), 'sender_authorisation');
    const networks = fd.getAll('networks').map(String).filter(Boolean) as NetworkCode[];
    await senderIds.requestSenderId(getCtx(), p, { name: str(fd, 'name'), purpose: str(fd, 'purpose'), sampleText: str(fd, 'sampleText'), documentIds, networks: networks.length ? networks : undefined });
    return 'Request sent. We will notify you when each network decides.';
  });
}

// ---------- Wallet ----------
export async function topUpAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/wallet', async () => {
    const pay = await payments.startMobileTopUp(getCtx(), p, { amount: str(fd, 'amount'), msisdn: str(fd, 'msisdn'), walletProvider: (str(fd, 'walletProvider') || undefined) as 'mpesa' | 'airtel' | 'mixx' | 'halopesa' | undefined });
    return `Payment request ${pay.reference} sent. Approve it on your phone; your balance updates when the payment is confirmed.`;
  });
}

export async function bankTransferAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/wallet', async () => {
    const [proofDocId] = await uploadFiles(p, fd.getAll('proof'), 'bank_proof');
    const pay = await payments.requestBankTransfer(getCtx(), p, { amount: str(fd, 'amount'), bankRef: str(fd, 'bankRef'), proofDocId });
    return `Bank transfer ${pay.reference} recorded. Our finance team will confirm it.`;
  });
}

export async function lowBalanceAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/wallet', async () => {
    const ctx = getCtx();
    await admin.setLowBalanceThreshold(ctx, p, str(fd, 'threshold') || '0');
    await admin.setNotifyPrefs(ctx, p, { lowBalanceSms: fd.get('lowBalanceSms') === 'on', lowBalanceEmail: fd.get('lowBalanceEmail') === 'on' });
    return 'Low-balance alert saved';
  });
}

// ---------- Developers ----------
export async function createKeyAction(fd: FormData) {
  const p = await requireCustomer();
  let target: string;
  try {
    const r = await apiKeys.createApiKey(getCtx(), p, { name: str(fd, 'name') || 'API key', scopes: fd.getAll('scopes').map(String), testMode: str(fd, 'mode') === 'test' });
    await setFlash('pa_secret', `API key (copy it now, it is shown only once): ${r.key}`);
    target = '/app/developers?ok=Key+created';
  } catch (e) {
    target = withParam('/app/developers', 'err', errorMessage(e));
  }
  redirect(target);
}

export async function revokeKeyAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/developers', async () => {
    await apiKeys.revokeApiKey(getCtx(), p, str(fd, 'id'));
    return 'Key revoked';
  });
}

export async function webhookAction(fd: FormData) {
  const p = await requireCustomer();
  const op = str(fd, 'op');
  await act('/app/developers', async () => {
    const ctx = getCtx();
    if (op === 'create') {
      const w = await webhooks.createWebhook(ctx, p, { url: str(fd, 'url'), events: fd.getAll('events').map(String) });
      await setFlash('pa_secret', `Webhook signing secret (copy it now, it is shown only once): ${w.secret}`);
      return 'Webhook added';
    }
    if (op === 'delete') await webhooks.deleteWebhook(ctx, p, str(fd, 'id'));
    if (op === 'test') {
      await webhooks.sendTestWebhook(ctx, p, str(fd, 'id'));
      return 'Test event queued. Check the delivery log in a few seconds.';
    }
    return 'Webhook removed';
  });
}

// ---------- Settings ----------
export async function profileAction(fd: FormData) {
  const p = await requireCustomer();
  await act('/app/settings', async () => {
    await auth.updateBusinessProfile(getCtx(), p, { name: str(fd, 'name') || undefined, type: str(fd, 'type') || undefined, tin: str(fd, 'tin') || undefined, regNo: str(fd, 'regNo') || undefined, locale: str(fd, 'locale') || undefined });
    return 'Business profile saved';
  });
}

export async function teamAction(fd: FormData) {
  const p = await requireCustomer();
  const op = str(fd, 'op');
  await act('/app/settings?tab=team', async () => {
    const ctx = getCtx();
    if (op === 'invite') {
      await auth.inviteMember(ctx, p, { identifier: str(fd, 'identifier'), role: str(fd, 'role') as 'manager' | 'agent' | 'owner', name: str(fd, 'name') || undefined });
      return 'Invitation sent';
    }
    await auth.removeMember(ctx, p, str(fd, 'userId'));
    return 'Member removed';
  });
}

export async function securityAction(fd: FormData) {
  const p = await requireCustomer();
  const op = str(fd, 'op');
  await act('/app/settings?tab=security', async () => {
    const ctx = getCtx();
    if (op === 'password') {
      await auth.changePassword(ctx, p, str(fd, 'current'), str(fd, 'next'));
      return 'Password changed. Other devices were logged out.';
    }
    if (op === 'disable2fa') {
      await auth.disableTotp(ctx, p, str(fd, 'password'));
      return 'Two-factor authentication turned off';
    }
    if (op === 'logoutAll') {
      await auth.logoutAll(ctx, p.userId!);
      return 'All sessions ended';
    }
    if (op === 'email') {
      const r = (await auth.requestEmailVerification(ctx, p, str(fd, 'email'))) as { devCode?: string };
      return `We emailed a code to verify the address.${r.devCode ? ` (development code ${r.devCode})` : ''}`;
    }
    if (op === 'verifyEmail') {
      await auth.verifyEmail(ctx, p, str(fd, 'code'));
      return 'Email verified';
    }
    return 'Done';
  });
}

export async function privacyAction(fd: FormData) {
  const p = await requireCustomer();
  const op = str(fd, 'op');
  await act('/app/settings?tab=privacy', async () => {
    const ctx = getCtx();
    if (op === 'export') {
      await support.requestDataExport(ctx, p);
      return 'Your data export is ready below';
    }
    if (op === 'subject') {
      const n = normalizeTzPhone(str(fd, 'phone'));
      if (!n.ok) throw new AppError('invalid', 'Enter a valid Tanzanian mobile number', 400);
      await support.deleteSubjectData(ctx, p, n.e164);
      return 'That person’s contact data was deleted and the number was added to your opt-out list';
    }
    if (op === 'deleteAccount') {
      if (str(fd, 'confirm') !== 'DELETE') throw new AppError('invalid', 'Type DELETE to confirm', 400);
      await support.requestAccountDeletion(ctx, p);
      return 'Account deletion requested. Our team will contact you to confirm.';
    }
    return 'Done';
  });
}

'use server';
import { redirect } from 'next/navigation';
import { messaging, type Principal } from '@photoasms/services';
import { errorMessage, getCtx, requireCustomer, str } from '@/lib/server';

export interface PreviewState {
  error?: string;
  preview?: {
    currency: string;
    encoding: string;
    segments: number;
    characters: number;
    totalRecipients: number;
    totalSegments: number;
    total: string;
    available: string;
    byNetwork: { network: string; recipients: number; segments: number; cost: string }[];
    invalid: { input: string; reason: string }[];
    duplicates: number;
    suppressed: number;
    quietHoursUntil: string | null;
    needsConfirmation: boolean;
    warnings: string[];
    errors: string[];
    defaultSender: string;
    fallbackNetworks: string[];
  };
  sent?: { campaignId: string; status: string };
  testSent?: string;
}

/** Datetime-local inputs carry no zone: we treat them as Tanzania time (UTC+3). */
function eatInput(v: string): string | null {
  if (!v) return null;
  return /([+-]\d\d:\d\d|Z)$/.test(v) ? v : `${v.length === 16 ? `${v}:00` : v}+03:00`;
}

function input(fd: FormData) {
  return {
    name: str(fd, 'name') || undefined,
    body: String(fd.get('body') ?? ''),
    messageType: (str(fd, 'messageType') === 'promotional' ? 'promotional' : 'transactional') as 'promotional' | 'transactional',
    senderName: str(fd, 'senderName') || null,
    addOptOut: fd.get('addOptOut') === 'on',
    locale: (str(fd, 'locale') === 'sw' ? 'sw' : 'en') as 'en' | 'sw',
    scheduledAt: eatInput(str(fd, 'scheduledAt')),
    recipients: { numbers: String(fd.get('numbers') ?? ''), groupIds: fd.getAll('groupIds').map(String).filter(Boolean) },
  };
}

const money = (m: bigint, currency: string) => `${currency} ${(Number(m) / 1e6).toLocaleString('en', { maximumFractionDigits: currency === 'USD' ? 4 : 2 })}`;

async function preview(p: Principal, fd: FormData): Promise<PreviewState['preview']> {
  const r = await messaging.previewSend(getCtx(), p, input(fd));
  return {
    currency: r.currency,
    encoding: r.encoding,
    segments: r.segments,
    characters: r.characters,
    totalRecipients: r.totalRecipients,
    totalSegments: r.totalSegments,
    total: money(r.totalMicros, r.currency),
    available: money(r.availableMicros, r.currency),
    byNetwork: Object.entries(r.byNetwork).map(([network, v]) => ({ network, recipients: v.recipients, segments: v.segments, cost: money(v.costMicros, r.currency) })),
    invalid: r.invalid.slice(0, 50),
    duplicates: r.duplicates,
    suppressed: r.suppressed,
    quietHoursUntil: r.quietHoursUntil ? r.quietHoursUntil.toISOString() : null,
    needsConfirmation: r.needsConfirmation,
    warnings: r.warnings,
    errors: r.errors,
    defaultSender: r.defaultSender,
    fallbackNetworks: r.fallbackNetworks,
  };
}

export async function composeAction(_prev: PreviewState, fd: FormData): Promise<PreviewState> {
  const p = await requireCustomer();
  const intent = str(fd, 'intent');
  try {
    if (intent === 'test') {
      const r = await messaging.testSend(getCtx(), p, input(fd));
      return { testSent: r.message?.id ?? 'sent', preview: await preview(p, fd) };
    }
    if (intent === 'send' || intent === 'confirm') {
      const r = await messaging.createCampaign(getCtx(), p, { ...input(fd), confirm: intent === 'confirm' });
      return { sent: { campaignId: r.campaign.id, status: r.campaign.status } };
    }
    return { preview: await preview(p, fd) };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'confirmation_required') return { preview: await preview(p, fd).catch(() => undefined), error: errorMessage(e) };
    return { error: errorMessage(e), preview: await preview(p, fd).catch(() => undefined) };
  }
}

export async function saveTemplateAction(fd: FormData) {
  const p = await requireCustomer();
  let err = '';
  try {
    await messaging.saveTemplate(getCtx(), p, { id: str(fd, 'id') || undefined, name: str(fd, 'templateName'), body: String(fd.get('body') ?? ''), locale: str(fd, 'locale') || 'en' });
  } catch (e) {
    err = errorMessage(e);
  }
  redirect(err ? `/app/send?err=${encodeURIComponent(err)}` : '/app/send?ok=Template+saved');
}

export async function deleteTemplateAction(fd: FormData) {
  const p = await requireCustomer();
  let err = '';
  try {
    await messaging.deleteTemplate(getCtx(), p, str(fd, 'id'));
  } catch (e) {
    err = errorMessage(e);
  }
  redirect(err ? `/app/send?err=${encodeURIComponent(err)}` : '/app/send?ok=Template+deleted');
}

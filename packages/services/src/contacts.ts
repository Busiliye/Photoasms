import { normalizeTzPhone, detectNetwork, formatBirthday, isValidBirthday, parseBirthday, type Birthday, type NetworkCode } from '@photoasms/core';
import type { Prisma } from '@photoasms/db';
import { now, type Ctx } from './context';
import { actorOf, requireRole, requireWrite, tenant, type Principal } from './access';
import { invalid, notFound } from './errors';
import { audit } from './audit';
import { loadPrefixes } from './pricing';
import { readSheet, toCsv } from './sheets';

const WRITE_ROLES = ['owner', 'manager'] as const;

export async function listContacts(ctx: Ctx, p: Principal, q: { search?: string; groupId?: string; optedOut?: boolean; cursor?: string; limit?: number } = {}) {
  const accountId = tenant(p);
  const limit = Math.min(q.limit ?? 50, 500);
  const where: Prisma.ContactWhereInput = {
    accountId,
    ...(q.groupId ? { groups: { some: { groupId: q.groupId } } } : {}),
    ...(q.optedOut === undefined ? {} : q.optedOut ? { optedOutAt: { not: null } } : { optedOutAt: null }),
    ...(q.search ? { OR: [{ phoneE164: { contains: q.search.replace(/\s/g, '') } }, { firstName: { contains: q.search, mode: 'insensitive' } }, { lastName: { contains: q.search, mode: 'insensitive' } }] } : {}),
  };
  const rows = await ctx.db.contact.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}), include: { groups: { select: { groupId: true } } } });
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null, total: await ctx.db.contact.count({ where }) };
}

export async function getContact(ctx: Ctx, p: Principal, id: string) {
  const c = await ctx.db.contact.findFirst({ where: { id, accountId: tenant(p) }, include: { consents: true, groups: { include: { group: true } } } });
  if (!c) throw notFound('Contact');
  return c;
}

export interface ContactInput {
  phone: string;
  firstName?: string | null;
  lastName?: string | null;
  /** Day and month; null clears it. The year is never stored. */
  birthday?: Birthday | null;
  fields?: Record<string, string>;
  groupIds?: string[];
  consent?: { source: string; purpose: string; evidence?: string };
}

function birthdayData(b: Birthday | null | undefined) {
  if (b === undefined) return {};
  if (b === null) return { birthMonth: null, birthDay: null };
  if (!isValidBirthday(b)) throw invalid('Enter the birthday as day/month, for example 25/12', { field: 'birthday' });
  return { birthMonth: b.month, birthDay: b.day };
}

/** Sets or clears the birthday of a contact that is already saved, found by phone number. */
export async function setBirthday(ctx: Ctx, p: Principal, phone: string, birthday: Birthday | null) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const n = normalizeTzPhone(phone);
  if (!n.ok) throw invalid('Invalid phone number', { field: 'phone', reason: n.reason });
  const r = await ctx.db.contact.updateMany({ where: { accountId, phoneE164: n.e164 }, data: birthdayData(birthday) });
  if (!r.count) throw notFound('Contact');
}

async function checkGroups(ctx: Ctx, accountId: string, groupIds: string[] = []) {
  if (!groupIds.length) return;
  const n = await ctx.db.contactGroup.count({ where: { accountId, id: { in: groupIds } } });
  if (n !== new Set(groupIds).size) throw notFound('Group');
}

export async function createContact(ctx: Ctx, p: Principal, input: ContactInput) {
  const accountId = requireRole(p, [...WRITE_ROLES, 'agent']);
  requireWrite(p);
  const ph = normalizeTzPhone(input.phone);
  if (!ph.ok) throw invalid('Invalid phone number', { field: 'phone', reason: ph.reason });
  await checkGroups(ctx, accountId, input.groupIds);
  const network = detectNetwork(ph.e164, await loadPrefixes(ctx));
  const exists = await ctx.db.contact.findUnique({ where: { accountId_phoneE164: { accountId, phoneE164: ph.e164 } } });
  if (exists) throw invalid('This number is already in your contacts', { field: 'phone', reason: 'duplicate', contactId: exists.id });
  return ctx.db.contact.create({
    data: {
      accountId,
      phoneE164: ph.e164,
      network,
      firstName: input.firstName?.trim() || null,
      lastName: input.lastName?.trim() || null,
      ...birthdayData(input.birthday),
      fields: input.fields ?? {},
      groups: input.groupIds?.length ? { create: input.groupIds.map((groupId) => ({ groupId })) } : undefined,
      consents: { create: [{ source: input.consent?.source ?? 'manual', purpose: input.consent?.purpose ?? 'messages from this sender', evidence: input.consent?.evidence }] },
    },
  });
}

export async function updateContact(ctx: Ctx, p: Principal, id: string, input: Partial<ContactInput> & { optedOut?: boolean }) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const c = await ctx.db.contact.findFirst({ where: { id, accountId } });
  if (!c) throw notFound('Contact');
  await checkGroups(ctx, accountId, input.groupIds);
  const data: Prisma.ContactUpdateInput = { firstName: input.firstName ?? undefined, lastName: input.lastName ?? undefined, fields: input.fields ?? undefined, ...birthdayData(input.birthday) };
  if (input.optedOut === true && !c.optedOutAt) data.optedOutAt = now(ctx);
  if (input.optedOut === false) data.optedOutAt = null;
  const updated = await ctx.db.$transaction(async (tx) => {
    if (input.groupIds) {
      await tx.groupMember.deleteMany({ where: { contactId: id } });
      if (input.groupIds.length) await tx.groupMember.createMany({ data: input.groupIds.map((groupId) => ({ groupId, contactId: id })) });
    }
    if (input.optedOut === true) await tx.suppression.upsert({ where: { accountId_phoneE164: { accountId, phoneE164: c.phoneE164 } }, create: { accountId, phoneE164: c.phoneE164, reason: 'manual', source: 'contact' }, update: {} });
    if (input.optedOut === false) await tx.suppression.deleteMany({ where: { accountId, phoneE164: c.phoneE164, reason: 'manual' } });
    return tx.contact.update({ where: { id }, data });
  });
  if (input.optedOut !== undefined) await audit(ctx, actorOf(p), input.optedOut ? 'contact.opt_out' : 'contact.opt_in', 'Contact', id, { optedOutAt: c.optedOutAt }, { optedOutAt: updated.optedOutAt });
  return updated;
}

export async function deleteContacts(ctx: Ctx, p: Principal, ids: string[]) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const r = await ctx.db.contact.deleteMany({ where: { accountId, id: { in: ids } } });
  return r.count;
}

// ---------------- Groups ----------------
export async function listGroups(ctx: Ctx, p: Principal) {
  const groups = await ctx.db.contactGroup.findMany({ where: { accountId: tenant(p) }, orderBy: { name: 'asc' }, include: { _count: { select: { members: true } } } });
  return groups.map((g) => ({ id: g.id, name: g.name, createdAt: g.createdAt, members: g._count.members }));
}

export async function createGroup(ctx: Ctx, p: Principal, name: string) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const n = name.trim();
  if (!n) throw invalid('Enter a group name', { field: 'name' });
  const exists = await ctx.db.contactGroup.findUnique({ where: { accountId_name: { accountId, name: n } } });
  if (exists) throw invalid('A group with this name exists', { field: 'name' });
  return ctx.db.contactGroup.create({ data: { accountId, name: n } });
}

export async function renameGroup(ctx: Ctx, p: Principal, id: string, name: string) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const g = await ctx.db.contactGroup.findFirst({ where: { id, accountId } });
  if (!g) throw notFound('Group');
  return ctx.db.contactGroup.update({ where: { id }, data: { name: name.trim() } });
}

export async function deleteGroup(ctx: Ctx, p: Principal, id: string) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const r = await ctx.db.contactGroup.deleteMany({ where: { id, accountId } });
  if (!r.count) throw notFound('Group');
}

export async function addToGroup(ctx: Ctx, p: Principal, groupId: string, contactIds: string[]) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const g = await ctx.db.contactGroup.findFirst({ where: { id: groupId, accountId } });
  if (!g) throw notFound('Group');
  const owned = await ctx.db.contact.findMany({ where: { accountId, id: { in: contactIds } }, select: { id: true } });
  await ctx.db.groupMember.createMany({ data: owned.map((c) => ({ groupId, contactId: c.id })), skipDuplicates: true });
  return owned.length;
}

export async function removeFromGroup(ctx: Ctx, p: Principal, groupId: string, contactIds: string[]) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const g = await ctx.db.contactGroup.findFirst({ where: { id: groupId, accountId } });
  if (!g) throw notFound('Group');
  return (await ctx.db.groupMember.deleteMany({ where: { groupId, contactId: { in: contactIds } } })).count;
}

// ---------------- Custom fields ----------------
export async function listCustomFields(ctx: Ctx, p: Principal) {
  return ctx.db.customField.findMany({ where: { accountId: tenant(p) }, orderBy: { key: 'asc' } });
}
export async function createCustomField(ctx: Ctx, p: Principal, label: string) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  const key = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (!key || ['first_name', 'last_name', 'phone', 'jina'].includes(key)) throw invalid('Choose another field name', { field: 'label' });
  return ctx.db.customField.upsert({ where: { accountId_key: { accountId, key } }, create: { accountId, key, label: label.trim() }, update: { label: label.trim() } });
}

// ---------------- Import ----------------
export interface ImportMapping {
  phone: string;
  firstName?: string;
  lastName?: string;
  birthday?: string;
  /** spreadsheet column → custom field key */
  custom?: Record<string, string>;
}

export async function previewImport(data: Buffer, filename: string) {
  const sheet = await readSheet(data, filename);
  const guess = (re: RegExp) => sheet.headers.find((h) => re.test(h));
  return {
    headers: sheet.headers,
    sample: sheet.rows.slice(0, 5),
    totalRows: sheet.rows.length,
    suggested: { phone: guess(/phone|simu|namba|mobile|msisdn|number/i) ?? sheet.headers[0], firstName: guess(/first|jina(?!.*mwisho)|name/i), lastName: guess(/last|surname|mwisho/i), birthday: guess(/birth|dob|kuzaliwa/i) },
  };
}

/** Creates the import record and stores the file; the worker processes it (progress is visible on the record). */
export async function startImport(ctx: Ctx, p: Principal, input: { filename: string; data: Buffer; mapping: ImportMapping; groupId?: string; consent: { source: string; purpose: string } }) {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  if (input.groupId) await checkGroups(ctx, accountId, [input.groupId]);
  if (!input.consent?.purpose) throw invalid('Say how these contacts agreed to receive messages', { field: 'consent' });
  const sheet = await readSheet(input.data, input.filename);
  if (!sheet.headers.includes(input.mapping.phone)) throw invalid('Choose the column with phone numbers', { field: 'mapping.phone' });
  const imp = await ctx.db.contactImport.create({ data: { accountId, filename: input.filename.slice(0, 200), totalRows: sheet.rows.length } });
  const key = `imports/${accountId}/${imp.id}/source${input.filename.toLowerCase().endsWith('.xlsx') ? '.xlsx' : '.csv'}`;
  await ctx.storage.put(key, input.data, 'application/octet-stream');
  await ctx.queue.enqueue('contacts.import', { importId: imp.id, key, filename: input.filename, mapping: input.mapping, groupId: input.groupId ?? null, consent: input.consent }, { jobId: `import-${imp.id}` });
  return imp;
}

const REASONS: Record<string, string> = { empty: 'Empty', invalid_characters: 'Invalid characters', wrong_length: 'Wrong length', not_tanzania: 'Not a Tanzanian number', not_mobile: 'Not a mobile number' };

/** Worker job: normalise, de-duplicate, detect networks, write contacts, and build the import report. */
export async function processImport(ctx: Ctx, job: { importId: string; key: string; filename: string; mapping: ImportMapping; groupId: string | null; consent: { source: string; purpose: string } }) {
  const imp = await ctx.db.contactImport.findUniqueOrThrow({ where: { id: job.importId } });
  let sheet: Awaited<ReturnType<typeof readSheet>>;
  try {
    sheet = await readSheet(await ctx.storage.get(job.key), job.filename);
  } catch (e) {
    // Without the file there is nothing to retry into: show the customer a failed import instead of endless "processing".
    await ctx.db.contactImport.update({ where: { id: imp.id }, data: { status: 'failed' } });
    throw e;
  }
  const idx = (col?: string) => (col ? sheet.headers.indexOf(col) : -1);
  const iPhone = idx(job.mapping.phone);
  const iFirst = idx(job.mapping.firstName);
  const iLast = idx(job.mapping.lastName);
  const iBirth = idx(job.mapping.birthday);
  const custom = Object.entries(job.mapping.custom ?? {}).map(([col, key]) => [idx(col), key] as const).filter(([i]) => i >= 0);
  const rules = await loadPrefixes(ctx);
  const report: (string | number)[][] = [['row', 'input', 'result', 'phone_e164', 'network', 'reason']];
  const seen = new Set<string>();
  const split: Record<string, number> = {};
  let valid = 0, invalidN = 0, dup = 0;
  const batch: { phoneE164: string; network: NetworkCode | null; firstName: string | null; lastName: string | null; birthMonth: number | null; birthDay: number | null; fields: Record<string, string> }[] = [];
  const flush = async () => {
    if (!batch.length) return;
    const existing = await ctx.db.contact.findMany({ where: { accountId: imp.accountId, phoneE164: { in: batch.map((b) => b.phoneE164) } }, select: { id: true, phoneE164: true } });
    const known = new Map(existing.map((e) => [e.phoneE164, e.id]));
    const fresh = batch.filter((b) => !known.has(b.phoneE164));
    if (fresh.length) await ctx.db.contact.createMany({ data: fresh.map((b) => ({ accountId: imp.accountId, ...b })), skipDuplicates: true });
    for (const b of batch.filter((x) => known.has(x.phoneE164))) {
      await ctx.db.contact.update({ where: { id: known.get(b.phoneE164)! }, data: { firstName: b.firstName ?? undefined, lastName: b.lastName ?? undefined, birthMonth: b.birthMonth ?? undefined, birthDay: b.birthDay ?? undefined, network: b.network } });
    }
    const all = await ctx.db.contact.findMany({ where: { accountId: imp.accountId, phoneE164: { in: batch.map((b) => b.phoneE164) } }, select: { id: true } });
    await ctx.db.consent.createMany({ data: all.map((c) => ({ contactId: c.id, source: job.consent.source || 'import', purpose: job.consent.purpose, evidence: `import ${imp.id}` })) });
    if (job.groupId) await ctx.db.groupMember.createMany({ data: all.map((c) => ({ groupId: job.groupId!, contactId: c.id })), skipDuplicates: true });
    batch.length = 0;
    await ctx.db.contactImport.update({ where: { id: imp.id }, data: { validRows: valid, invalidRows: invalidN, duplicateRows: dup } });
  };
  for (let r = 0; r < sheet.rows.length; r++) {
    const row = sheet.rows[r]!;
    const raw = (row[iPhone] ?? '').trim();
    const n = normalizeTzPhone(raw);
    if (!n.ok) {
      invalidN++;
      report.push([r + 2, raw, 'invalid', '', '', REASONS[n.reason] ?? n.reason]);
      continue;
    }
    if (seen.has(n.e164)) {
      dup++;
      report.push([r + 2, raw, 'duplicate', n.e164, '', 'Duplicate in file']);
      continue;
    }
    seen.add(n.e164);
    const network = detectNetwork(n.e164, rules);
    split[network ?? 'UNKNOWN'] = (split[network ?? 'UNKNOWN'] ?? 0) + 1;
    valid++;
    const birthText = iBirth >= 0 ? (row[iBirth] ?? '').trim() : '';
    const birthday = birthText ? parseBirthday(birthText) : null;
    report.push([r + 2, raw, 'valid', n.e164, network ?? 'UNKNOWN', birthText && !birthday ? 'Contact saved, but the birthday was not understood (use day/month, e.g. 25/12)' : '']);
    const fields: Record<string, string> = {};
    for (const [i, key] of custom) if (row[i]) fields[key] = row[i]!;
    batch.push({ phoneE164: n.e164, network, firstName: iFirst >= 0 ? row[iFirst]?.trim() || null : null, lastName: iLast >= 0 ? row[iLast]?.trim() || null : null, birthMonth: birthday?.month ?? null, birthDay: birthday?.day ?? null, fields });
    if (batch.length >= 1000) await flush();
  }
  await flush();
  const reportKey = `imports/${imp.accountId}/${imp.id}/report.csv`;
  await ctx.storage.put(reportKey, Buffer.from(toCsv(report)), 'text/csv');
  return ctx.db.contactImport.update({ where: { id: imp.id }, data: { status: 'completed', validRows: valid, invalidRows: invalidN, duplicateRows: dup, networkSplit: split, reportKey } });
}

export async function getImport(ctx: Ctx, p: Principal, id: string) {
  const imp = await ctx.db.contactImport.findFirst({ where: { id, accountId: tenant(p) } });
  if (!imp) throw notFound('Import');
  return { ...imp, reportUrl: imp.reportKey ? await ctx.storage.getSignedUrl(imp.reportKey, 600) : null };
}

export async function exportContacts(ctx: Ctx, p: Principal, q: { groupId?: string } = {}) {
  const accountId = requireRole(p, WRITE_ROLES);
  const fields = await ctx.db.customField.findMany({ where: { accountId } });
  const rows = await ctx.db.contact.findMany({ where: { accountId, ...(q.groupId ? { groups: { some: { groupId: q.groupId } } } : {}) }, orderBy: { createdAt: 'asc' } });
  const out: (string | null)[][] = [['phone', 'network', 'first_name', 'last_name', 'birthday', 'opted_out', ...fields.map((f) => f.key)]];
  for (const c of rows) {
    const f = (c.fields ?? {}) as Record<string, string>;
    out.push([c.phoneE164, c.network, c.firstName, c.lastName, formatBirthday(c), c.optedOutAt ? 'yes' : 'no', ...fields.map((x) => f[x.key] ?? '')]);
  }
  return toCsv(out);
}

// ---------------- Suppression (opt-out) ----------------
export async function addSuppressions(ctx: Ctx, p: Principal, numbers: string[], reason = 'manual') {
  const accountId = requireRole(p, WRITE_ROLES);
  requireWrite(p);
  let added = 0;
  const invalidList: string[] = [];
  for (const raw of numbers) {
    const n = normalizeTzPhone(raw);
    if (!n.ok) {
      if (raw.trim()) invalidList.push(raw);
      continue;
    }
    await ctx.db.suppression.upsert({ where: { accountId_phoneE164: { accountId, phoneE164: n.e164 } }, create: { accountId, phoneE164: n.e164, reason, source: 'upload' }, update: {} });
    await ctx.db.contact.updateMany({ where: { accountId, phoneE164: n.e164, optedOutAt: null }, data: { optedOutAt: now(ctx) } });
    added++;
  }
  await audit(ctx, actorOf(p), 'suppression.add', 'Suppression', null, null, { added, reason });
  return { added, invalid: invalidList };
}

export async function listSuppressions(ctx: Ctx, p: Principal, q: { cursor?: string; limit?: number } = {}) {
  const accountId = tenant(p);
  const limit = Math.min(q.limit ?? 50, 500);
  const rows = await ctx.db.suppression.findMany({ where: { accountId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

/** Staff: platform-wide suppression (accountId null). */
export async function addPlatformSuppression(ctx: Ctx, staff: Principal, numbers: string[], reason: string) {
  if (!staff.staffRole) throw invalid('Staff only');
  let added = 0;
  for (const raw of numbers) {
    const n = normalizeTzPhone(raw);
    if (!n.ok) continue;
    const exists = await ctx.db.suppression.findFirst({ where: { accountId: null, phoneE164: n.e164 } });
    if (!exists) await ctx.db.suppression.create({ data: { accountId: null, phoneE164: n.e164, reason, source: 'staff' } });
    added++;
  }
  await audit(ctx, { type: 'staff', userId: staff.userId }, 'suppression.platform_add', 'Suppression', null, null, { added, reason });
  return { added };
}

/** Returns the set of numbers that must not be messaged by this account (account + platform-wide). */
export async function suppressedSet(ctx: Ctx, accountId: string, numbers: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  // PostgreSQL allows at most 32,767 bind values per statement, so large campaigns are checked in chunks.
  for (let i = 0; i < numbers.length; i += 10_000) {
    const rows = await ctx.db.suppression.findMany({ where: { phoneE164: { in: numbers.slice(i, i + 10_000) }, OR: [{ accountId }, { accountId: null }] }, select: { phoneE164: true } });
    for (const r of rows) out.add(r.phoneE164);
  }
  return out;
}

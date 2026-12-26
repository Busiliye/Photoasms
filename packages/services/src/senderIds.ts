import { NETWORKS, validateSenderId, type NetworkCode } from '@photoasms/core';
import type { SenderStatus } from '@photoasms/db';
import { now, type Ctx } from './context';
import { requireRole, requireStaff, requireWrite, tenant, type Principal } from './access';
import { AppError, forbidden, invalid, notFound } from './errors';
import { audit } from './audit';
import { getSetting } from './settings';
import { notifySms, notifyStaff } from './notify';
import { decryptBuffer, encryptBuffer, randomToken } from './crypto';
import { sendBrandedEmail } from './emails';

const ALLOWED_MIME = ['application/pdf', 'image/png', 'image/jpeg'];
const MAX_BYTES = 5 * 1024 * 1024;

/** Private uploads (sender ID letters, bank slips). Encrypted at rest; served only through short-lived links. */
export async function uploadDocument(ctx: Ctx, p: Principal, input: { kind: string; filename: string; mimeType: string; data: Buffer; senderIdId?: string }) {
  const accountId = requireRole(p, ['owner', 'manager']);
  requireWrite(p);
  if (!ALLOWED_MIME.includes(input.mimeType)) throw invalid('Upload a PDF, PNG or JPEG file', { field: 'file' });
  if (input.data.length > MAX_BYTES) throw invalid('Files must be 5 MB or smaller', { field: 'file' });
  const sig = input.data.subarray(0, 4).toString('hex');
  const looksRight = (input.mimeType === 'application/pdf' && sig.startsWith('25504446')) || (input.mimeType === 'image/png' && sig === '89504e47') || (input.mimeType === 'image/jpeg' && sig.startsWith('ffd8'));
  if (!looksRight) throw invalid('The file content does not match its type', { field: 'file' });
  const storageKey = `documents/${accountId}/${randomToken(12)}`;
  await ctx.storage.put(storageKey, encryptBuffer(input.data, ctx.config.encryptionKey), 'application/octet-stream');
  return ctx.db.document.create({ data: { accountId, kind: input.kind, filename: input.filename.slice(0, 200), mimeType: input.mimeType, sizeBytes: input.data.length, storageKey, senderIdId: input.senderIdId } });
}

/** Returns decrypted bytes for the owner account or staff. The API streams this behind a signed link. */
export async function readDocument(ctx: Ctx, p: Principal, documentId: string) {
  const doc = await ctx.db.document.findUnique({ where: { id: documentId } });
  if (!doc) throw notFound('Document');
  if (!p.staffRole && doc.accountId !== p.accountId) throw notFound('Document');
  const data = decryptBuffer(await ctx.storage.get(doc.storageKey), ctx.config.encryptionKey);
  return { doc, data };
}

export async function requestSenderId(ctx: Ctx, p: Principal, input: { name: string; purpose: string; sampleText: string; documentIds: string[]; networks?: NetworkCode[] }) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId } });
  if (!account.tin && !account.regNo) throw new AppError('profile_incomplete', 'Add your TIN or business registration number before requesting a sender ID', 422);
  const generic = await getSetting(ctx, 'genericSenderWords');
  const check = validateSenderId(input.name, generic);
  if (!check.ok) throw invalid(`Sender ID not allowed (${check.reason})`, { field: 'name', reason: check.reason });
  if (input.purpose.trim().length < 5) throw invalid('Describe what you will send', { field: 'purpose' });
  if (input.sampleText.trim().length < 5) throw invalid('Add a sample message', { field: 'sampleText' });
  if (!input.documentIds.length) throw invalid('Upload the authorisation letter or business registration', { field: 'documents' });
  const docs = await ctx.db.document.findMany({ where: { id: { in: input.documentIds }, accountId } });
  if (docs.length !== new Set(input.documentIds).size) throw notFound('Document');
  const existing = await ctx.db.senderId.findUnique({ where: { accountId_name: { accountId, name: check.name } } });
  if (existing) throw invalid('You already requested this sender ID', { field: 'name' });
  const nets = input.networks?.length ? input.networks : [...NETWORKS];
  const s = await ctx.db.senderId.create({ data: { accountId, name: check.name, purpose: input.purpose.trim(), sampleText: input.sampleText.trim(), networks: { create: nets.map((network) => ({ network })) } }, include: { networks: true } });
  await ctx.db.document.updateMany({ where: { id: { in: input.documentIds } }, data: { senderIdId: s.id } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'sender_id.request', 'SenderId', s.id, null, { name: s.name, networks: nets });
  await notifyStaff(ctx, ['support'], 'New sender ID request', `${account.name} requested sender ID "${s.name}" for ${nets.join(', ')}.`);
  return s;
}

export async function listSenderIds(ctx: Ctx, p: Principal) {
  return ctx.db.senderId.findMany({ where: { accountId: tenant(p) }, include: { networks: true }, orderBy: { createdAt: 'desc' } });
}

/** Staff decision for ONE network (networks approve independently). */
export async function decideSenderId(ctx: Ctx, staff: Principal, input: { senderIdId: string; network: NetworkCode; status: Exclude<SenderStatus, 'pending'>; reason?: string }) {
  const userId = requireStaff(staff, ['support']);
  if (input.status === 'rejected' && !input.reason?.trim()) throw invalid('Give a reason for the rejection', { field: 'reason' });
  const row = await ctx.db.senderIdNetworkStatus.findUnique({ where: { senderIdId_network: { senderIdId: input.senderIdId, network: input.network } }, include: { senderId: { include: { account: true } } } });
  if (!row) throw notFound('Sender ID network status');
  const after = await ctx.db.senderIdNetworkStatus.update({ where: { id: row.id }, data: { status: input.status, reason: input.reason ?? null, decidedBy: userId, decidedAt: now(ctx) } });
  await audit(ctx, { type: 'staff', userId, ip: staff.ip }, 'sender_id.decision', 'SenderIdNetworkStatus', row.id, { status: row.status, reason: row.reason }, { status: after.status, reason: after.reason, network: input.network }, row.senderId.accountId);
  if (input.status === 'approved' || input.status === 'rejected') {
    const owner = await ctx.db.membership.findFirst({ where: { accountId: row.senderId.accountId, role: 'owner' }, include: { user: true } });
    const sw = row.senderId.account.locale === 'sw';
    const text = input.status === 'approved'
      ? sw ? `Jina la mtumaji "${row.senderId.name}" limekubaliwa kwa ${input.network}.` : `Sender ID "${row.senderId.name}" is approved for ${input.network}.`
      : sw ? `Jina la mtumaji "${row.senderId.name}" limekataliwa kwa ${input.network}: ${input.reason}` : `Sender ID "${row.senderId.name}" was rejected for ${input.network}: ${input.reason}`;
    if (owner?.user.email) await sendBrandedEmail(ctx, owner.user.email, 'sender_id_decision', row.senderId.account.locale, { name: row.senderId.name, network: input.network, approved: input.status === 'approved', reason: input.reason });
    if (owner?.user.phoneE164) await notifySms(ctx, owner.user.phoneE164, text);
  }
  return after;
}

export async function senderQueue(ctx: Ctx, staff: Principal, network?: NetworkCode) {
  requireStaff(staff, ['support']);
  return ctx.db.senderIdNetworkStatus.findMany({ where: { status: { in: ['pending', 'submitted'] }, network }, include: { senderId: { include: { account: { select: { id: true, name: true, tin: true, regNo: true } }, documents: true } } }, orderBy: { senderId: { createdAt: 'asc' } } });
}

/** Approved sender names per network for this account. */
export async function approvedSenders(ctx: Ctx, accountId: string): Promise<Map<string, Set<NetworkCode>>> {
  const rows = await ctx.db.senderIdNetworkStatus.findMany({ where: { status: 'approved', senderId: { accountId } }, include: { senderId: true } });
  const m = new Map<string, Set<NetworkCode>>();
  for (const r of rows) {
    if (!m.has(r.senderId.name)) m.set(r.senderId.name, new Set());
    m.get(r.senderId.name)!.add(r.network as NetworkCode);
  }
  return m;
}

/** The sender used for one recipient: the requested name if approved for that network, otherwise the shared default. */
export function resolveSender(requested: string | null | undefined, network: NetworkCode | null, approved: Map<string, Set<NetworkCode>>, defaultSender: string): { name: string; fallback: boolean } {
  if (requested && requested !== defaultSender) {
    if (network && approved.get(requested)?.has(network)) return { name: requested, fallback: false };
    return { name: defaultSender, fallback: true };
  }
  return { name: defaultSender, fallback: false };
}

export async function assertCanUseSender(ctx: Ctx, accountId: string, name: string | null | undefined) {
  if (!name) return;
  const def = await getSetting(ctx, 'defaultSenderId');
  if (name === def) return;
  const s = await ctx.db.senderId.findUnique({ where: { accountId_name: { accountId, name } } });
  if (!s) throw forbidden(`Sender ID "${name}" is not registered on this account`);
}

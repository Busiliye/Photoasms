import type { Ctx } from './context';
import { audit, type Actor } from './audit';
import { invalid } from './errors';
import { getSetting } from './settings';

export interface ContentCheck {
  action: 'allow' | 'review' | 'block';
  matched: string[];
}

function normalise(s: string) {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
}

/** Checks a message against the admin-editable blocked-patterns list (words, phrases or regular expressions). */
export async function checkContent(ctx: Ctx, body: string): Promise<ContentCheck> {
  const patterns = await ctx.db.blockedPattern.findMany();
  const text = normalise(body);
  const matched: string[] = [];
  let action: ContentCheck['action'] = 'allow';
  for (const p of patterns) {
    let hit = false;
    if (p.kind === 'regex') {
      try {
        hit = new RegExp(p.pattern, 'iu').test(body);
      } catch {
        hit = false;
      }
    } else hit = text.includes(normalise(p.pattern));
    if (hit) {
      matched.push(p.pattern);
      if (p.action === 'block') action = 'block';
      else if (action !== 'block') action = 'review';
    }
  }
  return { action, matched };
}

export async function addBlockedPattern(ctx: Ctx, actor: Actor, input: { pattern: string; kind: 'word' | 'regex'; action: 'review' | 'block'; note?: string }) {
  if (!input.pattern.trim()) throw invalid('Enter a pattern');
  if (input.kind === 'regex') {
    try {
      new RegExp(input.pattern, 'iu');
    } catch {
      throw invalid('Invalid regular expression');
    }
    if (input.pattern.length > 200) throw invalid('Pattern too long');
  }
  const row = await ctx.db.blockedPattern.create({ data: input });
  await audit(ctx, actor, 'content.pattern_add', 'BlockedPattern', row.id, null, row);
  return row;
}

export async function deleteBlockedPattern(ctx: Ctx, actor: Actor, id: string) {
  const row = await ctx.db.blockedPattern.delete({ where: { id } });
  await audit(ctx, actor, 'content.pattern_delete', 'BlockedPattern', id, row, null);
}

/** New accounts: their first N campaigns go to the review queue, and daily volume is capped. */
export async function reviewAndVelocity(ctx: Ctx, accountId: string, recipients: number, nowDate: Date): Promise<{ needsReview: boolean; reason?: string; overLimit?: { limit: number; usedToday: number } }> {
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId } });
  const reviewFirst = await getSetting(ctx, 'reviewFirstCampaigns');
  const days = await getSetting(ctx, 'newAccountDays');
  const limit = await getSetting(ctx, 'newAccountDailyLimit');
  const isNew = nowDate.getTime() - account.createdAt.getTime() < days * 86400_000;
  let overLimit;
  if (isNew) {
    const start = new Date(nowDate.getTime() - 86400_000);
    const usedToday = await ctx.db.message.count({ where: { accountId, createdAt: { gte: start }, status: { not: 'cancelled' } } });
    if (usedToday + recipients > limit) overLimit = { limit, usedToday };
  }
  const reviewed = await ctx.db.campaign.count({ where: { accountId, status: { in: ['queued', 'sending', 'completed', 'paused'] } } });
  const needsReview = account.status === 'review' || reviewed < reviewFirst;
  return { needsReview, reason: account.status === 'review' ? 'account under review' : needsReview ? `first ${reviewFirst} campaigns are reviewed` : undefined, overLimit };
}

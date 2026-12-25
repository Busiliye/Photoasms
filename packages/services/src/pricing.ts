import { detectNetwork, type NetworkCode, type PrefixRule, type Rate, type RateOverride, unitPrice, parseUnits, DEFAULT_TZ_PREFIXES } from '@photoasms/core';
import type { Currency } from '@photoasms/db';
import type { Ctx } from './context';
import { audit, type Actor } from './audit';
import { invalid } from './errors';

export async function loadPrefixes(ctx: Ctx): Promise<PrefixRule[]> {
  const rows = await ctx.db.networkPrefix.findMany();
  if (!rows.length) return [...DEFAULT_TZ_PREFIXES];
  return rows.map((r) => ({ prefix: r.prefix, network: r.network as NetworkCode, verified: r.verified }));
}

export async function networkOf(ctx: Ctx, e164: string, rules?: PrefixRule[]) {
  return detectNetwork(e164, rules ?? (await loadPrefixes(ctx)));
}

export async function loadRates(ctx: Ctx, currency: Currency): Promise<Rate[]> {
  const rows = await ctx.db.rate.findMany({ where: { currency } });
  return rows.map((r) => ({ network: r.network as NetworkCode, currency: r.currency, minSegments: r.minSegments, retailMicros: r.retailMicros }));
}

export async function loadOverrides(ctx: Ctx, accountId: string, currency: Currency): Promise<RateOverride[]> {
  const rows = await ctx.db.customerRateOverride.findMany({ where: { accountId, currency } });
  return rows.map((r) => ({ network: r.network as NetworkCode, currency: r.currency, retailMicros: r.retailMicros }));
}

export interface PriceBook {
  currency: Currency;
  rates: Rate[];
  overrides: RateOverride[];
  price(network: NetworkCode | null, totalSegments: number): bigint | null;
}

export async function priceBook(ctx: Ctx, accountId: string, currency: Currency): Promise<PriceBook> {
  const rates = await loadRates(ctx, currency);
  const overrides = await loadOverrides(ctx, accountId, currency);
  return { currency, rates, overrides, price: (n, total) => (n ? (unitPrice(n, currency, total, rates, overrides)?.micros ?? null) : null) };
}

/** Public price list for the pricing page and GET /v1/networks/price. */
export async function publicPriceList(ctx: Ctx, currency?: Currency) {
  const rows = await ctx.db.rate.findMany({ where: currency ? { currency } : undefined, orderBy: [{ currency: 'asc' }, { network: 'asc' }, { minSegments: 'asc' }] });
  return rows.map((r) => ({ network: r.network, currency: r.currency, minSegments: r.minSegments, retailMicros: r.retailMicros }));
}

// ---------- Admin: rates, overrides, prefixes, exchange rates, routes (all audited) ----------
export async function upsertRate(ctx: Ctx, actor: Actor, input: { network: NetworkCode; currency: Currency; minSegments: number; retail: string }) {
  const retailMicros = parseUnits(input.retail, input.currency).micros;
  if (retailMicros <= 0n) throw invalid('Rate must be more than zero');
  const where = { network_currency_minSegments: { network: input.network, currency: input.currency, minSegments: input.minSegments } };
  const before = await ctx.db.rate.findUnique({ where });
  const after = await ctx.db.rate.upsert({ where, create: { network: input.network, currency: input.currency, minSegments: input.minSegments, retailMicros }, update: { retailMicros } });
  await audit(ctx, actor, 'pricing.rate', 'Rate', after.id, before, after);
  return after;
}

export async function deleteRate(ctx: Ctx, actor: Actor, id: string) {
  const before = await ctx.db.rate.delete({ where: { id } });
  await audit(ctx, actor, 'pricing.rate_delete', 'Rate', id, before, null);
}

export async function setOverride(ctx: Ctx, actor: Actor, input: { accountId: string; network: NetworkCode; currency: Currency; retail: string | null }) {
  const where = { accountId_network_currency: { accountId: input.accountId, network: input.network, currency: input.currency } };
  const before = await ctx.db.customerRateOverride.findUnique({ where });
  if (input.retail === null) {
    if (before) await ctx.db.customerRateOverride.delete({ where });
    await audit(ctx, actor, 'pricing.override', 'CustomerRateOverride', before?.id ?? null, before, null, input.accountId);
    return null;
  }
  const retailMicros = parseUnits(input.retail, input.currency).micros;
  const after = await ctx.db.customerRateOverride.upsert({ where, create: { accountId: input.accountId, network: input.network, currency: input.currency, retailMicros }, update: { retailMicros } });
  await audit(ctx, actor, 'pricing.override', 'CustomerRateOverride', after.id, before, after, input.accountId);
  return after;
}

export async function upsertPrefix(ctx: Ctx, actor: Actor, input: { prefix: string; network: NetworkCode; verified: boolean; note?: string }) {
  if (!/^255[67]\d{1,3}$/.test(input.prefix)) throw invalid('Prefix must look like 25574 (country code + 2 to 4 digits)');
  const before = await ctx.db.networkPrefix.findUnique({ where: { prefix: input.prefix } });
  const after = await ctx.db.networkPrefix.upsert({ where: { prefix: input.prefix }, create: input, update: input });
  await audit(ctx, actor, 'network.prefix', 'NetworkPrefix', after.id, before, after);
  return after;
}

export async function deletePrefix(ctx: Ctx, actor: Actor, prefix: string) {
  const before = await ctx.db.networkPrefix.delete({ where: { prefix } });
  await audit(ctx, actor, 'network.prefix_delete', 'NetworkPrefix', before.id, before, null);
}

/** rate = how many `quote` per 1 `base`, e.g. base USD, quote TZS, rate "2650". */
export async function setExchangeRate(ctx: Ctx, actor: Actor, input: { base: Currency; quote: Currency; rate: string; effectiveDate?: Date }) {
  if (input.base === input.quote) throw invalid('Pick two different currencies');
  const rateMicros = parseUnits(input.rate, 'USD').micros;
  if (rateMicros <= 0n) throw invalid('Rate must be positive');
  const prev = await latestExchangeRate(ctx, input.base, input.quote);
  const row = await ctx.db.exchangeRate.create({ data: { base: input.base, quote: input.quote, rateMicros, effectiveDate: input.effectiveDate ?? new Date() } });
  await audit(ctx, actor, 'fx.rate', 'ExchangeRate', row.id, prev, row);
  return row;
}

export async function latestExchangeRate(ctx: Ctx, base: Currency, quote: Currency) {
  return ctx.db.exchangeRate.findFirst({ where: { base, quote }, orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }] });
}

export async function upsertRoute(ctx: Ctx, actor: Actor, input: { network: NetworkCode; providerCode: string; priority: number; cost: string; currency: Currency; active: boolean }) {
  const provider = await ctx.db.provider.findUniqueOrThrow({ where: { code: input.providerCode } });
  const costMicros = parseUnits(input.cost, input.currency).micros;
  const where = { network_providerId_currency: { network: input.network, providerId: provider.id, currency: input.currency } };
  const before = await ctx.db.route.findUnique({ where });
  const after = await ctx.db.route.upsert({ where, create: { network: input.network, providerId: provider.id, priority: input.priority, costMicros, currency: input.currency, active: input.active }, update: { priority: input.priority, costMicros, active: input.active } });
  await audit(ctx, actor, 'routing.route', 'Route', after.id, before, after);
  return after;
}

/** Upstream cost of one segment on the best active route (for margin reporting). */
export async function routeCost(ctx: Ctx, network: NetworkCode | null, currency: Currency): Promise<{ providerCode: string; costMicros: bigint } | null> {
  if (!network) return null;
  const r = await ctx.db.route.findFirst({ where: { network, currency, active: true, provider: { active: true } }, orderBy: { priority: 'asc' }, include: { provider: true } });
  return r ? { providerCode: r.provider.code, costMicros: r.costMicros } : null;
}

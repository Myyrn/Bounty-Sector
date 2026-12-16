// economics/treasury.js — the Government's own side of the economy (economics kb): in-kind upkeep from the inventory, purchases through the spending dial,
// trade-infrastructure construction and the borrowing ceiling. All numbers are placeholders.
import { parseCellKey } from '../../kernel/ids.js'
import { buyQuote, purchase, BUILDERS } from './trade.js'
const sum = a => a.reduce((s, x) => s + x, 0)
export const TREASURY_DEFAULTS = { 'infra.govCostPerLevel': 10, 'infra.builderPerLevel': 1, 'credit.ceilingMultiple': 5, 'credit.ceilingFloor': 500 }
export const treasuryKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? TREASURY_DEFAULTS[k]

// ---- upkeep in kind
const eaten = ctx => new Set(['subsistence', 'comfort'].flatMap(t => (ctx.ruleset.consumption[t] ?? []).flatMap(it => it.any)))
/** Eats inventory food and comforts, at last price, up to the mandatory upkeep floors. Returns the Ledger-equivalent value supplied. */
export function upkeepInKind(ctx, country, dial) {
  const inv = ctx.state.admin.governments[country].inventory, due = sum((dial?.entries ?? []).filter(e => e.mandatory).map(e => e.floor)); if (!inv || !(due > 0)) return 0
  const capital = capitalOf(ctx, country); if (!capital) return 0
  const can = eaten(ctx); let got = 0
  for (const g of Object.keys(inv).filter(x => can.has(x) && inv[x] > 0).sort()) { const { price } = buyQuote(ctx, capital, g); if (!(price > 0)) continue
    const q = Math.min(inv[g], (due - got) / price); inv[g] -= q; got += q * price; if (got >= due - 1e-9) break }
  return got }
const capitalOf = (ctx, country) => ctx.derive.countries?.capital?.(country) ?? Object.entries(ctx.state.world.provinces).filter(([, p]) => p.owner === country).map(([id]) => id).sort()[0]

// ---- the spending dial as buyer: an item `buy:<good>` spends its grant on the capital zone's market; what finds no seller returns to the Ledger
export function dialPurchases(ctx, country, rows) {
  let refund = 0; const capital = capitalOf(ctx, country)
  for (const r of rows) { if (typeof r.u !== 'string' || !r.u.startsWith('item:buy:') || !(r.grant > 0)) continue
    const good = r.u.slice('item:buy:'.length)
    if (!capital || !ctx.ruleset.goods[good]) { refund += r.grant; continue }
    const { price } = buyQuote(ctx, capital, good), got = purchase(ctx, country, good, price > 0 ? r.grant / price : 0, capital, r.grant)
    refund += r.grant - got.cost }
  return refund }

// ---- borrowing ceiling: outstanding Government principal may not exceed a multiple of last turn's tax revenue
export function borrowRoom(ctx, country) {
  const g = ctx.state.admin.governments[country], owed = sum((ctx.state.economy.obligations ?? []).filter(o => o.debtor === `gov:${country}`).map(o => o.principal))
  return Math.max(0, Math.max(treasuryKey(ctx, 'credit.ceilingFloor'), treasuryKey(ctx, 'credit.ceilingMultiple') * (g.lastRevenue ?? 0)) - owed) }

// ---- Government-built trade infrastructure
export function registerTreasuryActions(reg) {
  reg.register({ id: 'constructTradeInfra', module: 'economics', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const g = a.actor?.kind === 'government' ? ctx.state.admin.governments[a.actor.country] : null, { province, levels } = a.params ?? {}, no = r => ({ ok: false, reasons: [r] })
      if (!g) return no('a Government act'); const prov = ctx.state.world.provinces[province]
      if (!prov || prov.owner !== a.actor.country) return no('the province must belong to the Country')
      if (!(levels > 0)) return no('the levels must be above 0')
      if ((ctx.state.economy.tradeInfra[province] ?? 0) >= 100) return no('already at the maximum')
      const region = ctx.state.world.regionSnapshot.assignment[province]
      const free = sum(Object.entries(ctx.state.polity.cells).filter(([k]) => parseCellKey(k).region === region).map(([, c]) => Math.max(0, (c.labour?.[BUILDERS] ?? 0) - (c.labourCommitted?.[BUILDERS] ?? 0))))
      if (free < levels * treasuryKey(ctx, 'infra.builderPerLevel')) return no('not enough free Builders in the Region')
      return (g.ledger ?? 0) >= levels * treasuryKey(ctx, 'infra.govCostPerLevel') ? { ok: true } : no('not enough in the Ledger') },
    apply: (ctx, a) => { const g = ctx.state.admin.governments[a.actor.country], { province, levels } = a.params, now = ctx.state.economy.tradeInfra[province] ?? 0, add = Math.min(levels, 100 - now)
      g.ledger -= add * treasuryKey(ctx, 'infra.govCostPerLevel'); ctx.state.economy.tradeInfra[province] = now + add } })
}

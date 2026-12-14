// economics/cellActs.js — what cells themselves do in the economy: coin money under the Minting Right, build private granaries, perform Rituals (economics / actions kb).
// Commitments decided by the ordinary cell stance loop (polity/behaviour.js). All numbers are placeholders.
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { buyQuote, tradeKey, capacityOf } from './trade.js'
import { POOL, REAGENT, ritualOf, zoneReagents, takeReagents } from './ritual.js'
const METAL = 'Refined Precious Metals'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
const key = (ctx, k, d) => ctx.ruleset?.tuning?.[k]?.value ?? d
const cellOf = (ctx, k) => ctx.state.polity.cells[k]
const homeOf = (ctx, k) => ctx.derive.worldmap.regionProvinces(parseCellKey(k).region)[0]

// ---- Minting Right: a non-State issuer buys metal on the market and coins it, debased
export function mintQuote(ctx, k) {
  if (ctx.derive.polity.right(k, 'Minting') !== true) return null
  const c = cellOf(ctx, k), province = homeOf(ctx, k), { price } = buyQuote(ctx, province, METAL), f = key(ctx, 'mint.cellFineness', 0.9), base = ctx.ruleset.goods[METAL].baseValue
  const stock = sum((D.zones(ctx)[D.zoneOf(ctx, province)] ?? [province]).map(p => ctx.state.economy.warehouses[p]?.stock[METAL] ?? 0))
  const q = price > 0 ? Math.min(stock, 0.1 * c.wealth / price) : 0, face = q * base / f
  return q > 1e-6 && face > q * price ? { province, q, price, face, fineness: f } : null }
function cellMint(ctx, k) {
  const m = mintQuote(ctx, k); if (!m) return
  const c = cellOf(ctx, k), ps = D.zones(ctx)[D.zoneOf(ctx, m.province)] ?? [m.province]; let left = m.q
  for (const p of ps) { const s = ctx.state.economy.warehouses[p]?.stock; if (!s) continue; const n = Math.min(left, s[METAL] ?? 0); if (n > 0) { s[METAL] -= n; left -= n } }
  c.wealth += m.face - m.q * m.price
  const co = ctx.state.economy.coinage, old = (co.issuers ??= {})[k] ?? { fineness: m.fineness, face: 0, seigniorage: 0 }; co.supply += m.face
  co.issuers[k] = { fineness: (old.fineness * old.face + m.fineness * m.face) / (old.face + m.face), face: old.face + m.face, seigniorage: old.seigniorage + m.face - m.q * ctx.ruleset.goods[METAL].baseValue } }

// ---- private granaries: rich cells add capacity where the warehouses are nearly full
export function granaryQuote(ctx, k) {
  const c = cellOf(ctx, k); if (!(c.wealth > c.population * ctx.T('infra.richPerCap'))) return null
  const fill = p => sum(Object.values(ctx.state.economy.warehouses[p]?.stock ?? {})) / Math.max(1, capacityOf(ctx, p))
  const province = [...ctx.derive.worldmap.regionProvinces(parseCellKey(k).region)].sort((a, b) => fill(b) - fill(a) || (a < b ? -1 : 1))[0]
  if (!province || fill(province) < key(ctx, 'warehouse.privateAt', 0.8)) return null
  const cost = 0.1 * c.wealth; return { province, cost, amount: cost / tradeKey(ctx, 'warehouse.buildCost'), fill: fill(province) } }

// ---- Rituals performed by the cell's own Meteomancers
export function ritualChoice(ctx, k) {
  const c = cellOf(ctx, k), g = c.grievance ?? {}, id = (g.subsistence ?? 0) >= (g.fairness ?? 0) ? 'rain_calling' : 'consecration'
  const need = Math.max(g.subsistence ?? 0, g.fairness ?? 0); if (!(need > key(ctx, 'ritual.cellNeed', 0.2))) return null
  const def = ritualOf(ctx, id), province = homeOf(ctx, k), region = parseCellKey(k).region
  if ((c.labour?.[POOL] ?? 0) - (c.labourCommitted?.[POOL] ?? 0) < def.labour || zoneReagents(ctx, province) < def.reagents) return null
  if ((ctx.state.economy.rituals ?? []).some(r => ctx.state.world.regionSnapshot.assignment[r.province] === region)) return null
  return c.wealth >= def.reagents * buyQuote(ctx, province, REAGENT).price ? { ritual: id, province, need } : null }
function cellRitual(ctx, k) {
  const pick = ritualChoice(ctx, k); if (!pick) return
  const c = cellOf(ctx, k), def = ritualOf(ctx, pick.ritual); c.wealth -= def.reagents * buyQuote(ctx, pick.province, REAGENT).price
  takeReagents(ctx, pick.province, def.reagents); (c.labourCommitted ??= {})[POOL] = (c.labourCommitted[POOL] ?? 0) + def.labour
  ;(ctx.state.economy.rituals ??= []).push({ ritual: pick.ritual, province: pick.province, country: ctx.derive.worldmap.regionOwner(parseCellKey(k).region), from: [[k, def.labour]], paid: 0, value: def.price, done: ctx.state.meta.turn + def.duration - 1 }) }

export function registerCellEconomy(reg) {
  const act = (id, propose, utility, apply) => reg.register({ id, module: 'economics', class: 'commitment', cellAvailability: 'permitted', minRung: 0, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    propose: (ctx, k) => (propose(ctx, k) ? {} : null), utility, validate: () => ({ ok: true }), apply: (ctx, a) => apply(ctx, a.actor.key) })
  act('cellMint', mintQuote, (ctx, k) => { const m = mintQuote(ctx, k); return m ? clamp01((m.face - m.q * m.price) / Math.max(1, cellOf(ctx, k).wealth)) : 0 }, cellMint)
  act('cellBuildGranary', granaryQuote, (ctx, k) => (granaryQuote(ctx, k)?.fill ?? 0) * 0.2 - 0.05, (ctx, k) => { const q = granaryQuote(ctx, k); if (!q) return
    cellOf(ctx, k).wealth -= q.cost; const w = (ctx.state.economy.warehouses[q.province] ??= { capacity: null, stock: {} }); w.private = (w.private ?? 0) + q.amount })
  act('cellRitual', ritualChoice, (ctx, k) => (ritualChoice(ctx, k)?.need ?? 0) * 0.6 - 0.05, cellRitual)
}

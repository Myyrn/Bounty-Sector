// economics/ritual.js — the first Ritual catalogue (actions kb: Ritual; economics kb: Meteomancy/Theurgy valued at an authored price) and Estate-tariffs.
// Catalogue: one ritual each for food shortage, unrest and war (designer, 2026-12-14). Effects, prices and thresholds are placeholders; `ruleset.rituals.<id>` overrides.
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { buyQuote } from './trade.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
export const POOL = 'Meteomancy/Theurgy', REAGENT = 'Processed Reagents'
export const RITUALS = {
  rain_calling: { name: 'Calling the rains (food)', duration: 2, labour: 20, reagents: 4, price: 30, harvest: 1.25 },
  consecration: { name: 'Consecration (unrest)', duration: 1, labour: 15, reagents: 3, price: 20, grievance: 0.7 },
  war_storm: { name: 'War storm (battle and siege)', duration: 1, labour: 25, reagents: 5, price: 40, enemyCohesion: 0.2, ownCohesion: 0.1, siege: 0.1 } }
export const ritualOf = (ctx, id) => (RITUALS[id] ? { ...RITUALS[id], ...ctx.ruleset.rituals?.[id] } : null)
export const ritualKey = (ctx, k, d) => ctx.ruleset?.tuning?.[k]?.value ?? d
const regionOf = (ctx, p) => ctx.state.world.regionSnapshot.assignment[p]
const regionCells = (ctx, region) => Object.keys(ctx.state.polity.cells).filter(k => parseCellKey(k).region === region).sort()
const free = c => Math.max(0, (c.labour?.[POOL] ?? 0) - (c.labourCommitted?.[POOL] ?? 0))
export const zoneReagents = (ctx, province) => sum((D.zones(ctx)[D.zoneOf(ctx, province)] ?? [province]).map(p => ctx.state.economy.warehouses[p]?.stock[REAGENT] ?? 0))
export function takeReagents(ctx, province, qty) { let left = qty
  for (const p of D.zones(ctx)[D.zoneOf(ctx, province)] ?? [province]) { const s = ctx.state.economy.warehouses[p]?.stock; if (!s) continue
    const n = Math.min(left, s[REAGENT] ?? 0); if (n > 0) { s[REAGENT] -= n; left -= n } } }
/** Zones with Meteomancers want a small stock of reagents, so the chain that makes them has a demand. */
export function ritualDemand(ctx) {
  const zones = new Set(Object.entries(ctx.state.polity.cells).filter(([, c]) => (c.labour?.[POOL] ?? 0) > 0).map(([k]) => D.cellZone(ctx, k)))
  for (const z of zones) { const m = (ctx.scratch.mil[z] ??= {}); m[REAGENT] = Math.max(m[REAGENT] ?? 0, ritualKey(ctx, 'ritual.reagentStock', 10)) } }
/** Agriculture multiplier a completed rain ritual leaves for the next harvest. */
export const harvestBonus = (ctx, region, pool) => (pool === 'Agriculture' ? ctx.state.economy.harvest?.[region] ?? 1 : 1)

/** Step 3, after the cascade: finished rituals pay the performers their authored price (their contribution) and take effect. */
export function resolveRituals(ctx) {
  const e = ctx.state.economy, keep = []
  for (const r of e.rituals ?? []) { if (ctx.state.meta.turn < r.done) { keep.push(r); continue }
    const def = ritualOf(ctx, r.ritual), total = sum(r.from.map(f => f[1]))
    for (const [key, n] of r.from) { const c = ctx.state.polity.cells[key]; if (!c) continue
      c.labourCommitted[POOL] = Math.max(0, (c.labourCommitted[POOL] ?? 0) - n); const pay = r.paid * n / total, credit = (r.value ?? r.paid) * n / total; c.wealth += pay; c.salesValue = (c.salesValue ?? 0) + credit; c.salesValueBase = (c.salesValueBase ?? 0) + credit }     // a cell's own ritual is credited, not paid
    applyEffect(ctx, r, def)
  }
  e.rituals = keep }
function applyEffect(ctx, r, def) {
  const region = regionOf(ctx, r.province)
  if (def.harvest) (ctx.state.economy.harvest ??= {})[region] = def.harvest
  if (def.grievance !== undefined) for (const k of regionCells(ctx, region)) { const g = ctx.state.polity.cells[k].grievance; for (const ch of Object.keys(g ?? {})) g[ch] *= def.grievance }
  if (def.siege === undefined) return
  const W = ctx.state.war, enemy = o => W.wars.some(w => w.active && ((w.a === r.country && w.b === o) || (w.b === r.country && w.a === o)))
  for (const army of Object.values(W.armies)) { if (regionOf(ctx, army.position) !== region) continue
    const change = army.owner === r.country ? def.ownCohesion : enemy(army.owner) ? -def.enemyCohesion : 0
    if (change) for (const id of army.units) { const u = W.units[id]; u.cohesion = clamp01(u.cohesion + change) } }
  for (const [p, s] of Object.entries(W.sieges)) if (s.besieger === r.country && regionOf(ctx, p) === region) s.progress += def.siege * ctx.T('war.siege.capture') }

export function registerRitualActions(reg) {
  reg.register({ id: 'performRitual', module: 'economics', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const g = a.actor?.kind === 'government' ? ctx.state.admin.governments[a.actor.country] : null, { ritual, province } = a.params ?? {}, no = x => ({ ok: false, reasons: [x] })
      if (!g) return no('a Government act'); const def = ritualOf(ctx, ritual); if (!def) return no('unknown ritual')
      if (ctx.state.world.provinces[province]?.owner !== a.actor.country) return no('the province must belong to the Country')
      const region = regionOf(ctx, province); if ((ctx.state.economy.rituals ?? []).some(r => regionOf(ctx, r.province) === region)) return no('a ritual is already under way in the Region')
      if (sum(regionCells(ctx, region).map(k => free(ctx.state.polity.cells[k]))) < def.labour) return no(`needs ${def.labour} free ${POOL} labour in the Region`)
      if (zoneReagents(ctx, province) < def.reagents) return no(`needs ${def.reagents} ${REAGENT} in the trade zone`)
      return (g.ledger ?? 0) >= def.price + def.reagents * buyQuote(ctx, province, REAGENT).price ? { ok: true } : no('not enough in the Ledger') },
    apply: (ctx, a) => { const g = ctx.state.admin.governments[a.actor.country], { ritual, province } = a.params, def = ritualOf(ctx, ritual), keys = regionCells(ctx, regionOf(ctx, province))
      const total = sum(keys.map(k => free(ctx.state.polity.cells[k]))), from = []
      if (total < def.labour || zoneReagents(ctx, province) < def.reagents) return                     // spent by an earlier order of the same resolution
      for (const k of keys) { const c = ctx.state.polity.cells[k], n = def.labour * free(c) / total; if (n > 0) { from.push([k, n]); (c.labourCommitted ??= {})[POOL] = (c.labourCommitted[POOL] ?? 0) + n } }
      const cost = def.reagents * buyQuote(ctx, province, REAGENT).price, sellers = keys.map(k => ctx.state.polity.cells[k]), pop = sum(sellers.map(c => c.population)) || 1
      takeReagents(ctx, province, def.reagents); g.ledger -= def.price + cost; for (const c of sellers) c.wealth += cost * c.population / pop
      ;(ctx.state.economy.rituals ??= []).push({ ritual, province, country: a.actor.country, from, paid: def.price, done: ctx.state.meta.turn + def.duration - 1 }) } })
}

// ---- Estate-tariffs: the holders of Local Jurisdiction in a zone levy on goods entering it (designer, 2026-12-14). Extracted value only, never throughput.
export function collectEstateTariffs(ctx) {
  const rate = ritualKey(ctx, 'tariff.estate', 0.05); if (!(rate > 0) || !ctx.scratch.flows?.length) return
  const byZone = {}; for (const f of ctx.scratch.flows) byZone[f.to] = (byZone[f.to] ?? 0) + f.value
  const inZone = {}; for (const k of Object.keys(ctx.state.polity.cells).sort()) (inZone[D.cellZone(ctx, k)] ??= []).push(k)
  for (const [zone, value] of Object.entries(byZone)) {
    const keys = inZone[zone] ?? [], holders = keys.filter(k => ctx.derive.polity.right(k, 'LocalJurisdiction') === true), payers = keys.filter(k => !holders.includes(k)); if (!holders.length || !payers.length) continue
    const cells = ks => ks.map(k => ctx.state.polity.cells[k]), pp = sum(cells(payers).map(c => c.population)), hp = sum(cells(holders).map(c => c.population)); if (!(pp > 0 && hp > 0)) continue
    let got = 0; for (const c of cells(payers)) { const x = Math.min(c.wealth, rate * value * c.population / pp); c.wealth -= x; got += x }
    for (const c of cells(holders)) c.wealth += got * c.population / hp } }

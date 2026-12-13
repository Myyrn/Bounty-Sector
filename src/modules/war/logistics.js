// war/logistics.js — how an army's upkeep is acquired (kb: Fielding/Supply, Supply): market draw by default, wartime Requisition override, Vanguard foraging, ammunition.
import { regionStock, takeRegionStock } from './stock.js'
import { upkeepMult } from './kinds.js'
import { detachmentOf } from './positions.js'
import { estateMod, tk, tierOf, GUNPOWDER_POOLS } from './modifiers.js'
import { addOpinionMod } from '../polity/cellstate.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
const AMMO = 'Gunpowder'
export const regionOf = (ctx, p) => ctx.state.world.regionSnapshot?.assignment?.[p]
const regionCells = (ctx, region) => Object.keys(ctx.state.polity.cells).filter(k => k.endsWith(`|${region}`))
export function needOf(ctx, units) { const need = {}
  for (const u of units) for (const [g, q] of Object.entries(ctx.ruleset.pools[u.pool].combat.upkeep)) need[g] = (need[g] ?? 0) + q * u.n * upkeepMult(ctx, u) * estateMod(ctx, u).upkeep
  return need }
/** Warehousing is sufficient when the source Region holds `war.supply.minStock` turns of every need. */
export const stocked = (ctx, p, need) => { const r = regionOf(ctx, p); return !r || Object.entries(need).every(([g, q]) => regionStock(ctx, r, g) >= q * tk(ctx, 'war.supply.minStock')) }
function opinionHit(ctx, key, burden, id, source) { const c = ctx.state.polity.cells[key]; if (!c || !(burden > 0)) return
  addOpinionMod(c, { id: `${id}.${ctx.state.meta.turn}`, value: -ctx.T('req.opinionHit') * clamp01(burden), decay: { kind: 'exp', rateKey: 'opinion.modDecay' }, turn: ctx.state.meta.turn, source }) }
/** Takes `q` of a good for an army at war: first under the source Region's Requisition Duties (direct from stock, before the market), the rest by market draw. Returns the amount got. */
function acquire(ctx, army, good, q, atWar) {
  const region = regionOf(ctx, army.src), duty = ctx.derive.polity?.duty; let got = 0
  if (atWar && region && duty) { const owed = regionCells(ctx, region).map(k => [k, Number(duty(k, 'Requisition', 0)) || 0]).filter(([, d]) => d > 0), total = sum(owed.map(([, d]) => d))
    got = Math.min(q, total, regionStock(ctx, region, good))
    if (got > 0) { takeRegionStock(ctx, region, good, got); for (const [k, d] of owed) opinionHit(ctx, k, (got / q) * (d / total), `warreq.${good}`, 'requisition') } }
  return got + (q - got > 0 ? ctx.services.economics.draw(army.src, good, q - got) : 0) }
/** Sets every unit's `supply` (and `ammo` for gunpowder armies). `base` is the path factor of home supply. */
export function acquireUpkeep(ctx, army, base, { atWar, foraging }) {
  const units = army.units.map(id => ctx.state.war.units[id]), van = foraging ? units.filter(u => detachmentOf(u) === 'vanguard') : [], region = regionOf(ctx, army.position)
  let local = 0                                                                                        // Vanguard requisition on the ground: bypasses home-source pathing
  if (van.length && region) { const need = needOf(ctx, van); local = 1
    for (const [g, q] of Object.entries(need)) { const take = Math.min(q, regionStock(ctx, region, g)); if (take > 0) takeRegionStock(ctx, region, g, take); local = Math.min(local, q > 0 ? take / q : 1) }
    if (local > 0) for (const k of regionCells(ctx, region)) { opinionHit(ctx, k, local, 'forage.direct', 'requisition'); opinionHit(ctx, k, local, 'forage.structural', 'occupation') } }
  const main = units.filter(u => !van.includes(u) || local < 1); let got = 1
  for (const [g, q] of Object.entries(needOf(ctx, main))) got = Math.min(got, q > 0 ? acquire(ctx, army, g, q, atWar) / q : 1)
  for (const u of units) u.supply = clamp01(van.includes(u) ? Math.max(local, base * got) : base * got)
  if (tierOf(ctx, army.owner) !== 'gunpowder') { for (const u of units) delete u.ammo; return }
  const guns = units.filter(u => GUNPOWDER_POOLS.includes(u.pool)), q = sum(guns.map(u => u.n)) * tk(ctx, 'war.gunpowder.ammo')
  const share = q > 0 ? clamp01(base * acquire(ctx, army, AMMO, q, atWar) / q) : 0
  for (const u of guns) u.ammo = share }

// war/forts.js — Fortress/Blockade typing, the recurring-claim Garrison, and the siege actions Sally and Assault (kb war__kb.md; spec war__spec.md).
import { edgeKey } from '../worldmap/hex.js'
import { detachmentOf, tacticOf } from './positions.js'
import { tk } from './modifiers.js'
const W = ctx => ctx.state.war, P = ctx => ctx.state.world.provinces
const HARD_EDGES = ['mountain_pass', 'river', 'river_crossing']
export const fortEdge = (ctx, a, b) => { const e = ctx.state.world.edges[edgeKey(a, b)]; return e?.fortress && !e.reduced ? e : null }
/** 'hard' blocks movement until reduced; 'soft' only interdicts Supply. */
export const blockadeType = (ctx, a, b) => (HARD_EDGES.includes(ctx.state.world.edges[edgeKey(a, b)]?.type) || [a, b].some(p => P(ctx)[p].forestation >= ctx.T('war.forest.block')) ? 'hard' : 'soft')

// ---- Garrison: anonymous men per province, full until a siege wears it down ----
export const garrisonCapacity = (ctx, p) => ctx.T('war.garrison.perPop') * P(ctx)[p].population
export const garrisonStrength = (ctx, p) => Math.min(W(ctx).garrisons?.[p] ?? Infinity, garrisonCapacity(ctx, p))
export const setGarrison = (ctx, p, n) => { (W(ctx).garrisons ??= {})[p] = Math.max(0, n) }
/** Refill per turn, outside a siege: refill x the Region's priority dial x capacity. */
export function refillGarrisons(ctx) {
  for (const [p, n] of Object.entries(W(ctx).garrisons ?? {})) { if (W(ctx).sieges[p]) continue
    const region = ctx.state.world.regionSnapshot.assignment[p], priority = W(ctx).garrisonPriority?.[region] ?? tk(ctx, 'war.garrison.priority')
    const next = n + tk(ctx, 'war.garrison.refill') * priority * garrisonCapacity(ctx, p)
    if (next >= garrisonCapacity(ctx, p)) delete W(ctx).garrisons[p]; else W(ctx).garrisons[p] = next } }
/** The garrison as a full unit for one battle: a temporary unit (no origin cell, so no cell harm). `done()` writes the survivors back. */
export function garrisonUnit(ctx, p, armyId) {
  const id = `garrison:${p}`, scale = tk(ctx, 'war.garrison.men'), n = garrisonStrength(ctx, p) * scale        // fighting men per point of garrison strength
  W(ctx).units[id] = { id, army: armyId, pool: 'Shock Infantry', n, cohesion: 1, supply: 1, originCell: 'garrison', detachment: 'center' }
  return { id, n, done: () => { setGarrison(ctx, p, W(ctx).units[id].n / scale); delete W(ctx).units[id] } } }

/** Soft fortress against `army`'s supply: passes its holder, or when an army of the owner blockades it with mult x the far garrison. */
export function supplyInterdicted(ctx, army, a, b, friendly) {
  const e = fortEdge(ctx, a, b); if (!e || e.owner === army.owner || blockadeType(ctx, a, b) === 'hard') return false
  const far = [a, b].filter(p => !friendly(p)); if (!far.length) return false
  const men = Object.values(W(ctx).armies).filter(o => o.owner === army.owner && (o.position === a || o.position === b))
    .reduce((s, o) => s + o.units.map(id => W(ctx).units[id]).filter(u => u && tacticOf(o, detachmentOf(u)) === 'blockade').reduce((t, u) => t + u.n, 0), 0)
  return men === 0 || men < ctx.T('war.blockade.mult') * tk(ctx, 'war.garrison.men') * Math.max(...far.map(p => garrisonStrength(ctx, p))) }

export function registerSiegeActions(reg) {
  const own = (ctx, a) => { const ar = W(ctx).armies[a.params?.armyId]; return ar && ar.owner === a.actor.country ? ar : null }
  const no = reason => ({ ok: false, reasons: [reason] })
  reg.register({ id: 'setGarrisonPriority', module: 'war', class: 'dial', gateDomain: () => null, defaultVisibility: 'private', costs: () => [],
    validate: (ctx, a) => { const { region, value } = a.params ?? {}
      if (!region || ctx.derive.worldmap.regionOwner(region) !== a.actor.country) return no('not your Region')
      return typeof value === 'number' && value >= 0 && value <= 1 ? { ok: true } : no('value must be a number in [0, 1]') },
    apply: (ctx, a) => { (W(ctx).garrisonPriority ??= {})[a.params.region] = a.params.value } })
  reg.register({ id: 'sally', module: 'war', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const p = a.params?.province, s = W(ctx).sieges[p]
      if (!s || P(ctx)[p]?.owner !== a.actor.country) return no('no siege of your province there')
      return garrisonStrength(ctx, p) * tk(ctx, 'war.garrison.men') >= 1 ? { ok: true } : no('no garrison left') },
    apply: (ctx, a) => { const s = W(ctx).sieges[a.params.province]; if (s) s.sally = true } })
  reg.register({ id: 'assault', module: 'war', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const ar = own(ctx, a); if (!ar || W(ctx).sieges[ar.position]?.besieger !== ar.owner) return no('the army is not besieging')
      return ar.units.some(id => ctx.ruleset.pools[W(ctx).units[id].pool].combat.siege && W(ctx).units[id].n >= 1) ? { ok: true } : no('no Siege Corps') },
    apply: (ctx, a) => { const ar = own(ctx, a), s = ar && W(ctx).sieges[ar.position]; if (s) s.assault = ar.id } })
}

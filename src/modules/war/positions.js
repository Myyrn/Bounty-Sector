// war/positions.js — army position inside a province, detachment depths and depth tolerance (kb war__kb.md: Army Position & Maneuver, Depth tolerance; spec war__spec.md). Derived, nothing lateral is stored.
// army.entrySide (0-5, the hex side it came in by; hex.js: 0=E 1=NE 2=NW 3=W 4=SW 5=SE), army.routeSide (the side it leaves by), army.depths {vanguard, center, rearguard} in [0, 1] (0 = the entry edge, 1 = the far edge).
// position(army, d) = the point on the line from the entry-edge midpoint (radius 1) through the province centre at fraction depth(d): E x (1 - 2 depth); centre = origin, depth 0.5 = centre for every side.
// Alpha, (spec decisions) awaiting OK: a new army has entrySide 0 and the default depths `war.depth.*` (0.7 / 0.5 / 0.3); entering a province sets the sides and keeps the formation's depths.
// Depth dynamics (advanceDepths, once per turn): a marching army stretches (the Vanguard runs ahead of the army speed, the Rearguard strings out on poor roads), a halted one regroups.
// Spread gate (engagedDetachments, read by combat.js): spread = max - min of the held depths; above `war.spread.max` only the closest pair fights (with two held, the larger one). Missing fields read as the defaults, so older saves need no migration.
import { sideTo } from '../worldmap/hex.js'
import { armorSpeedPenalty } from './armor.js'
import { estateMod } from './modifiers.js'
import { tacticStats } from './tactics.js'
export const DETACHMENTS = ['vanguard', 'center', 'rearguard']
export const POSITION_DEFAULTS = { 'war.depth.vanguard': 0.7, 'war.depth.center': 0.5, 'war.depth.rearguard': 0.3, 'war.tol.base': 0.3, 'war.speed.ref': 1, 'war.depth.lead': 0.03, 'war.depth.lag': 0.04, 'war.depth.regroup': 0.2, 'war.spread.max': 0.5 }   // placeholders (numbers pass)
const TK = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? POSITION_DEFAULTS[k]
const clamp01 = x => Math.min(1, Math.max(0, x)), sum = a => a.reduce((s, x) => s + x, 0)

export const detachmentOf = u => u.detachment ?? 'center'
export const defaultDepths = ctx => ({ vanguard: TK(ctx, 'war.depth.vanguard'), center: TK(ctx, 'war.depth.center'), rearguard: TK(ctx, 'war.depth.rearguard') })
export const depthsOf = (ctx, army) => ({ ...defaultDepths(ctx), ...(army.depths ?? {}) })
export const entrySideOf = army => army.entrySide ?? 0
export const routeSideOf = army => army.routeSide ?? (entrySideOf(army) + 3) % 6
export const sideVector = side => ({ x: Math.cos(side * Math.PI / 3), y: Math.sin(side * Math.PI / 3) })
export const positionOf = (ctx, army, d) => { const E = sideVector(entrySideOf(army)), k = 1 - 2 * clamp01(depthsOf(ctx, army)[d]); return { x: E.x * k, y: E.y * k } }
export const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
/** The depth that places a point on the army's own entry axis (projection onto it). */
export const depthOfPoint = (army, pt) => { const E = sideVector(entrySideOf(army)); return clamp01((1 - (pt.x * E.x + pt.y * E.y)) / 2) }

export const unitSpeed = (ctx, u, army = null) => ctx.ruleset.pools[u.pool].combat.speed * (1 - armorSpeedPenalty(ctx, u)) * estateMod(ctx, u).speed * (army ? tacticStats(tacticOf(army, detachmentOf(u))).speed : 1)
/** army_speed = min(speed(Center), speed(Rearguard)), Vanguard exempt; an army with only Vanguard units uses all of them. (Movement still uses the slowest unit, `speedOf`: unchanged.) */
export function armySpeed(ctx, army) {
  const us = army.units.map(id => ctx.state.war.units[id]).filter(Boolean), core = us.filter(u => detachmentOf(u) !== 'vanguard'), use = core.length ? core : us
  return use.length ? Math.min(...use.map(u => unitSpeed(ctx, u, army))) : 0 }
/** depth_tolerance(S) = tol_base x S / speed_ref: quicker troops count as closer, so their tolerance is larger. */
export const depthTolerance = (ctx, S) => TK(ctx, 'war.tol.base') * S / TK(ctx, 'war.speed.ref')
export const troopsIn = (ctx, army, d) => sum(army.units.map(id => ctx.state.war.units[id]).filter(u => u && detachmentOf(u) === d).map(u => u.n))

/** Called when an army enters a province (`from` = the province it came from): sets the sides; the formation keeps its depths. */
export function enterProvince(ctx, army, from) {
  const g = ctx.state.world.grid, P = ctx.state.world.provinces, a = P[army.position], b = P[from]; if (!g || !a || !b) return
  const side = sideTo(a, b, g.w, g.h); army.entrySide = side >= 0 ? side : 0
  const nxt = army.path?.[0], rs = nxt && P[nxt] ? sideTo(a, P[nxt], g.w, g.h) : -1; army.routeSide = rs >= 0 ? rs : (army.entrySide + 3) % 6
  army.depths = depthsOf(ctx, army) }
/** A tactic is a dial per detachment: the detachment's own setting, else the army-wide one. */
export const tacticOf = (army, d) => army.tactics?.[d] ?? army.tactic ?? 'balanced'
/** The detachments that have troops in them. */
export const heldDetachments = (ctx, army) => DETACHMENTS.filter(d => troopsIn(ctx, army, d) > 0)
/** One turn of depth change, after movement. Marched (`army.arrived`): Vanguard + lead x max(0, speed(Vanguard)/army_speed - 1), Rearguard - lag x (1 - infrastructure/100).
 *  Halted: every depth moves back towards its default by at most `regroup`; an army with no stored depths is left alone. */
export function advanceDepths(ctx, army) {
  if (!army.arrived) { if (!army.depths) return
    const def = defaultDepths(ctx), cur = depthsOf(ctx, army), r = TK(ctx, 'war.depth.regroup')
    army.depths = Object.fromEntries(DETACHMENTS.map(d => [d, cur[d] + Math.max(-r, Math.min(r, def[d] - cur[d]))])); return }
  const depths = depthsOf(ctx, army), held = heldDetachments(ctx, army), speed = armySpeed(ctx, army)
  if (held.includes('vanguard') && speed > 0) {
    const van = army.units.map(id => ctx.state.war.units[id]).filter(u => u && detachmentOf(u) === 'vanguard' && u.n > 0)
    depths.vanguard = clamp01(depths.vanguard + TK(ctx, 'war.depth.lead') * Math.max(0, Math.min(...van.map(u => unitSpeed(ctx, u, army))) / speed - 1)) }
  if (held.includes('rearguard')) { const infra = ctx.state.world.provinces[army.position]?.infrastructureLevel ?? 30
    depths.rearguard = clamp01(depths.rearguard - TK(ctx, 'war.depth.lag') * (1 - clamp01(infra / 100))) }
  army.depths = depths }
/** Formation spread over the held detachments (0 with fewer than two). */
export function spreadOf(ctx, army) { const depths = depthsOf(ctx, army), v = heldDetachments(ctx, army).map(d => depths[d]); return v.length > 1 ? Math.max(...v) - Math.min(...v) : 0 }
/** The detachments that reach a battle. Within `war.spread.max` all of them; above it the closest pair by depth (tie: more troops). With only two held, the larger one (tie: Center, then Vanguard). */
export function engagedDetachments(ctx, army) {
  const held = heldDetachments(ctx, army); if (held.length < 2 || spreadOf(ctx, army) <= TK(ctx, 'war.spread.max') + 1e-9) return held
  const depths = depthsOf(ctx, army), n = d => troopsIn(ctx, army, d), rank = d => ['center', 'vanguard', 'rearguard'].indexOf(d)
  if (held.length === 2) return [[...held].sort((a, b) => n(b) - n(a) || rank(a) - rank(b))[0]]
  const pairs = [['vanguard', 'center'], ['center', 'rearguard'], ['vanguard', 'rearguard']], gap = ([a, b]) => Math.abs(depths[a] - depths[b])
  return pairs.sort((x, y) => (Math.abs(gap(x) - gap(y)) > 1e-9 ? gap(x) - gap(y) : n(y[0]) + n(y[1]) - n(x[0]) - n(x[1])))[0] }

/** Everything the UI or an AI needs about where an army stands inside its province. */
export function armyPosition(ctx, armyId) {
  const army = ctx.state.war.armies[armyId]; if (!army) return null
  return { entrySide: entrySideOf(army), routeSide: routeSideOf(army), depths: depthsOf(ctx, army), positions: Object.fromEntries(DETACHMENTS.map(d => [d, positionOf(ctx, army, d)])), speed: armySpeed(ctx, army), spread: spreadOf(ctx, army), engaged: engagedDetachments(ctx, army) } }

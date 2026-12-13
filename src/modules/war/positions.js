// war/positions.js — army position inside a province, detachment depths and depth tolerance (kb war__kb.md: Army Position & Maneuver, Depth tolerance; spec war__spec.md). Derived, nothing lateral is stored.
// army.entrySide (0-5, the hex side it came in by; hex.js: 0=E 1=NE 2=NW 3=W 4=SW 5=SE), army.routeSide (the side it leaves by), army.depths {vanguard, center, rearguard} in [0, 1] (0 = the entry edge, 1 = the far edge).
// position(army, d) = the point on the line from the entry-edge midpoint (radius 1) through the province centre at fraction depth(d): E x (1 - 2 depth); centre = origin, depth 0.5 = centre for every side.
// Alpha, (spec decisions) awaiting OK: an army that enters a province (movement) starts with the default depths `war.depth.*` (0.7 / 0.5 / 0.3) and leaves by the straight-through side when its path ends; a new army has entrySide 0.
// Depths do not advance along the route yet and the formation spread gate is not built. Missing fields read as these defaults, so older saves need no migration.
import { sideTo } from '../worldmap/hex.js'
import { armorSpeedPenalty } from './armor.js'
export const DETACHMENTS = ['vanguard', 'center', 'rearguard']
export const POSITION_DEFAULTS = { 'war.depth.vanguard': 0.7, 'war.depth.center': 0.5, 'war.depth.rearguard': 0.3, 'war.tol.base': 0.3, 'war.speed.ref': 1 }   // placeholders (numbers pass)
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

export const unitSpeed = (ctx, u) => ctx.ruleset.pools[u.pool].combat.speed * (1 - armorSpeedPenalty(ctx, u))
/** army_speed = min(speed(Center), speed(Rearguard)), Vanguard exempt; an army with only Vanguard units uses all of them. (Movement still uses the slowest unit, `speedOf`: unchanged.) */
export function armySpeed(ctx, army) {
  const us = army.units.map(id => ctx.state.war.units[id]).filter(Boolean), core = us.filter(u => detachmentOf(u) !== 'vanguard'), use = core.length ? core : us
  return use.length ? Math.min(...use.map(u => unitSpeed(ctx, u))) : 0 }
/** depth_tolerance(S) = tol_base x S / speed_ref: quicker troops count as closer, so their tolerance is larger. */
export const depthTolerance = (ctx, S) => TK(ctx, 'war.tol.base') * S / TK(ctx, 'war.speed.ref')
export const troopsIn = (ctx, army, d) => sum(army.units.map(id => ctx.state.war.units[id]).filter(u => u && detachmentOf(u) === d).map(u => u.n))

/** Called when an army enters a province (`from` = the province it came from): sets the sides and resets the depths. */
export function enterProvince(ctx, army, from) {
  const g = ctx.state.world.grid, P = ctx.state.world.provinces, a = P[army.position], b = P[from]; if (!g || !a || !b) return
  const side = sideTo(a, b, g.w, g.h); army.entrySide = side >= 0 ? side : 0
  const nxt = army.path?.[0], rs = nxt && P[nxt] ? sideTo(a, P[nxt], g.w, g.h) : -1; army.routeSide = rs >= 0 ? rs : (army.entrySide + 3) % 6
  army.depths = defaultDepths(ctx) }
/** Everything the UI or an AI needs about where an army stands inside its province. */
export function armyPosition(ctx, armyId) {
  const army = ctx.state.war.armies[armyId]; if (!army) return null
  return { entrySide: entrySideOf(army), routeSide: routeSideOf(army), depths: depthsOf(ctx, army), positions: Object.fromEntries(DETACHMENTS.map(d => [d, positionOf(ctx, army, d)])), speed: armySpeed(ctx, army) } }

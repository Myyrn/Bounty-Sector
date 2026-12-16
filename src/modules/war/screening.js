// war/screening.js — screening_strength and what it decides (kb: Screening, Evasion / Compel, Detachment roles): charge bypass, Compel, raids.
import { detachmentOf, tacticOf, armySpeed } from './positions.js'
import { tacticStats, stanceStats } from './tactics.js'
import { tk } from './modifiers.js'
const DISCIPLINE = { 'Shock Infantry': 1, 'Pike Infantry': 1.2, Skirmishers: 0.8, Cavalry: 1, Artillery: 0.6, 'Siege Corps': 0.7 }
const stat = (ctx, u) => ctx.ruleset.pools[u.pool].combat
const has = (ctx, u, t) => (stat(ctx, u).tags ?? []).includes(t)
/** Sum of men x discipline x reach_bonus x tactic modifier x cohesion. */
export const screeningStrength = (ctx, army, units) => units.reduce((s, u) => s + u.n * (stat(ctx, u).discipline ?? DISCIPLINE[u.pool] ?? 1) * (has(ctx, u, 'reach') ? tk(ctx, 'war.screen.reach') : 1) * tacticStats(tacticOf(army, detachmentOf(u))).screen * stanceStats(u.stance).screen * (u.cohesion ?? 1), 0)
export const detachmentUnits = (ctx, army, d) => army.units.map(id => ctx.state.war.units[id]).filter(u => u && u.n > 0 && detachmentOf(u) === d)
export const detachmentScreen = (ctx, army, d) => screeningStrength(ctx, army, detachmentUnits(ctx, army, d))

/** Melee contest: mounted against the enemy's screen. Winning bypasses to the fragile ranged units (charge bonus), losing forces them into reach. Reorders `opp` in place; returns the charging unit ids. */
export function chargePlan(ctx, army, own, enemy, opp) {
  const charging = new Set(), mounted = own.filter(u => has(ctx, u, 'mounted'))
  const prey = opp.filter(u => has(ctx, u, 'ranged')); if (!mounted.length || !prey.length) return charging
  const screen = opp.filter(u => !has(ctx, u, 'ranged') && !has(ctx, u, 'mounted')), wins = screeningStrength(ctx, army, mounted) > screeningStrength(ctx, enemy, screen)
  const target = u => has(ctx, u, wins ? 'ranged' : 'reach'), used = new Set()
  for (let i = 0; i < Math.min(own.length, opp.length); i++) { if (!has(ctx, own[i], 'mounted')) continue
    const j = opp.findIndex((u, k) => target(u) && !used.has(u.id) && k < opp.length); if (j < 0) continue
    ;[opp[i], opp[j]] = [opp[j], opp[i]]; used.add(opp[i].id); if (wins) charging.add(own[i].id) }
  return charging }

/** Evasion / Compel. Only a defender whose Vanguard is on `screen` tries to disengage. 'battle' | 'disengage' | 'deflect'. */
export function compel(ctx, attacker, defender) {
  if (tacticOf(defender, 'vanguard') !== 'screen') return 'battle'
  const def = detachmentScreen(ctx, defender, 'vanguard'); if (!(def > 0)) return 'battle'
  if (armySpeed(ctx, attacker) < armySpeed(ctx, defender) * tk(ctx, 'war.compel.gate')) return 'disengage'
  const ratio = detachmentScreen(ctx, attacker, 'vanguard') / def
  return ratio >= 1 ? 'battle' : ratio < tk(ctx, 'war.compel.deflect') ? 'deflect' : 'disengage' }

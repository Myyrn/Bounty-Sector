// war/modifiers.js — Technology Tier, Estate and Nation material modifiers, and the fallbacks of the numbers added with the 2026-12-13 gap closing (all placeholders).
export const GAP_DEFAULTS = { 'war.gunpowder.bonus': 0.5, 'war.gunpowder.ammo': 0.005, 'war.gunpowder.penetration': 0.6, 'war.k.charge': 0.1, 'war.screen.reach': 1.5, 'war.compel.gate': 1, 'war.compel.deflect': 0.5,
  'war.rearguard.pursuit': 0.5, 'war.encircle.ratio': 2, 'war.encircle.casualty': 0.5, 'war.raid.destroy': 0.1, 'war.raid.men': 500, 'war.raid.supplyCut': 0.3, 'war.march.cohesion': 0.02,
  'war.garrison.men': 10, 'war.garrison.refill': 0.25, 'war.garrison.priority': 0.5, 'war.garrison.attrition': 0.05, 'war.siege.cutOff': 0.5, 'war.assault.spend': 0.25, 'war.assault.gain': 0.5, 'war.supply.minStock': 1 }
export const tk = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? GAP_DEFAULTS[k]
/** Estate modifiers on the pool envelope (no new pools): {atk, def, speed, upkeep, pursuit}; `default` applies to every pool of the Estate. `ruleset.war.estateModifiers` overrides. */
export const ESTATE_MODIFIERS = { nobility: { default: { def: 1.1, upkeep: 1.1 }, Cavalry: { atk: 1.15, def: 1.15, speed: 0.9, upkeep: 1.3 } }, peasants: { Cavalry: { speed: 1.15, upkeep: 0.85, pursuit: 1.3 } } }
const cellOf = (ctx, u) => ctx.state?.polity?.cells?.[u.originCell]
export function estateMod(ctx, u) { const table = ctx.ruleset?.war?.estateModifiers ?? ESTATE_MODIFIERS, e = table[cellOf(ctx, u)?.estate]
  return { atk: 1, def: 1, speed: 1, upkeep: 1, pursuit: 1, ...e?.default, ...e?.[u.pool] } }
/** Armor only: a Nation's {effectiveness, speedPenalty} multipliers (`nations.<id>.materialModifier` in the scenario). */
export const nationMaterial = (ctx, u) => ({ effectiveness: 1, speedPenalty: 1, ...ctx.state?.nations?.material?.[cellOf(ctx, u)?.nation] })
export const tierOf = (ctx, country) => ctx.state?.countries?.[country]?.technologyTier ?? 'cold_steel'
export const GUNPOWDER_POOLS = ['Shock Infantry', 'Pike Infantry', 'Skirmishers', 'Cavalry', 'Artillery']
/** Gunpowder bonus, conditional on live ammunition (`u.ammo`, set by supply): full = 1 + bonus, none = 0.9 (below cold steel). Units without `ammo` are cold steel. */
export const ammoMult = (ctx, u) => (u.ammo === undefined ? 1 : 0.9 + u.ammo * (0.1 + tk(ctx, 'war.gunpowder.bonus')))

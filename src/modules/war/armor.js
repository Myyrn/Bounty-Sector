// war/armor.js — Armor (kb war__kb.md: Armor; spec war__spec.md). A player dial per unit set at fielding or refit: `u.armorInvested` in [0, 1] (the kb's 0-100 %).
// mitigation = war.k.armor1 x armorInvested: casualties taken are multiplied by (1 - mitigation); against RANGED attackers the mitigation is discounted by the attacker pool's `combat.penetration` (gunpowder ranged; absent = 0).
// speed penalty = war.k.armor2 x armorInvested x techModifier(tier) x nationMaterialModifier(nation).speedPenaltyMult: it lowers the unit's speed, so the formation (slowest unit) is slower.
// techModifier: 1.25 at the gunpowder tier. Nation material scales both mitigation and speed penalty. A gunpowder ranged unit with ammunition penetrates.
import { nationMaterial, tierOf, tk } from './modifiers.js'
const clamp01 = x => Math.min(1, Math.max(0, x))
export const armorOf = u => clamp01(Number(u?.armorInvested) || 0)
export const techModifier = tier => (tier === 'gunpowder' ? 1.25 : 1)
const penetration = (ctx, a) => { if (!a) return 0; const s = ctx.ruleset.pools[a.pool]?.combat, own = Number(s?.penetration) || 0
  return a.ammo > 0 && (s?.tags ?? []).includes('ranged') ? Math.max(own, tk(ctx, 'war.gunpowder.penetration')) : own }
export const armorMitigation = (ctx, u, attacker = null, kind = 'melee') => {
  const m = clamp01(ctx.T('war.k.armor1') * armorOf(u) * nationMaterial(ctx, u).effectiveness); return kind === 'ranged' ? m * (1 - clamp01(penetration(ctx, attacker))) : m }
export const armorSpeedPenalty = (ctx, u) => (armorOf(u) ? clamp01(ctx.T('war.k.armor2') * armorOf(u) * techModifier(tierOf(ctx, ctx.state?.war?.armies?.[u.army]?.owner)) * nationMaterial(ctx, u).speedPenalty) : 0)
/** The value a fielding or refit order may set: a number in [0, 1], absent = 0. */
export const armorParamOk = v => v === undefined || (typeof v === 'number' && v >= 0 && v <= 1)

/** Refit: set the armor dial of every unit of one of the Country's armies (kb: "at fielding/refit"). A dial, no gate. */
export function registerArmorActions(reg) {
  reg.register({ id: 'refitArmor', module: 'war', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const ar = ctx.state.war.armies[a.params?.armyId]
      if (!ar || ar.owner !== a.actor.country) return { ok: false, reasons: ['not your army'] }
      return typeof a.params.value === 'number' && armorParamOk(a.params.value) ? { ok: true } : { ok: false, reasons: ['value must be a number in [0, 1]'] } },
    apply: (ctx, a) => { for (const id of ctx.state.war.armies[a.params.armyId].units) { const u = ctx.state.war.units[id]; if (u) u.armorInvested = a.params.value } } })
}

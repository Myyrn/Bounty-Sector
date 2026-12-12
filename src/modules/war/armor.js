// war/armor.js — Armor (kb war__kb.md: Armor; spec war__spec.md). A player dial per unit set at fielding or refit: `u.armorInvested` in [0, 1] (the kb's 0-100 %).
// mitigation = war.k.armor1 x armorInvested: casualties taken are multiplied by (1 - mitigation); against RANGED attackers the mitigation is discounted by the attacker pool's `combat.penetration` (gunpowder ranged; absent = 0).
// speed penalty = war.k.armor2 x armorInvested x techModifier(tier) x nationMaterialModifier(nation).speedPenaltyMult: it lowers the unit's speed, so the formation (slowest unit) is slower.
// Alpha (spec decision): techModifier and nationMaterialModifier are 1 (Technology Tier and Nation material modifiers are not built).
const clamp01 = x => Math.min(1, Math.max(0, x))
export const armorOf = u => clamp01(Number(u?.armorInvested) || 0)
export const techModifier = () => 1
export const nationMaterialSpeedPenaltyMult = () => 1
export const armorMitigation = (ctx, u, attacker = null, kind = 'melee') => {
  const m = clamp01(ctx.T('war.k.armor1') * armorOf(u)); return kind === 'ranged' ? m * (1 - clamp01(Number(attacker && ctx.ruleset.pools[attacker.pool]?.combat?.penetration) || 0)) : m }
export const armorSpeedPenalty = (ctx, u) => clamp01(ctx.T('war.k.armor2') * armorOf(u) * techModifier() * nationMaterialSpeedPenaltyMult())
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

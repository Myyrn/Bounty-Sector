// war/templates.js — sorting templates (kb war__kb.md: Contingents and Army Composition, Sorting templates; spec war__spec.md). Player data, CRUD outside the simulation (no Decision Log entry): `state.war.templates[country][id]`.
// The simulation only sees `unit.detachment` ('vanguard' | 'center' | 'rearguard'). Whole Contingents only; capacity counted in troops; priority Vanguard, Rearguard, then Center (takes everything left, may exceed its share).
// `fight()` does not read detachments yet (depths, positions, Merge/Split/Reassign are not built); stance is always 'balanced'.
const sum = a => a.reduce((s, x) => s + x, 0)
export const DETACHMENTS = ['vanguard', 'center', 'rearguard']
export const DEFAULT_TEMPLATE = { name: 'Default', shares: { vanguard: 0.2, center: 0.6, rearguard: 0.2 },
  vanguard_rules: [{ take_all: 'Cavalry' }, { fill_ratio: { Skirmishers: 2, 'Shock Infantry': 1 } }],
  rearguard_rules: [{ take_share_of_remaining: ['Cavalry', 0.3] }, { fill_ratio: { Skirmishers: 3, 'Shock Infantry': 1, 'Pike Infantry': 1 } }] }

/** A template as the Country sees it: its own, else the shipped Default (ruleset.war.sortingTemplates.Default when present, else the settled default above). */
export function getTemplate(ctx, country, id = 'Default') {
  return ctx.state.war.templates?.[country]?.[id] ?? (id === 'Default' ? (ctx.ruleset.war?.sortingTemplates?.Default ?? DEFAULT_TEMPLATE) : null) }
export const templatesOf = (ctx, country) => ({ Default: getTemplate(ctx, country, 'Default'), ...(ctx.state.war.templates?.[country] ?? {}) })

/** Reasons a template is not usable (empty list = valid). */
export function templateProblems(ctx, t) {
  const bad = [], pools = ctx.ruleset.pools
  if (!t || typeof t !== 'object') return ['not a template']
  const sh = t.shares ?? {}; if (!DETACHMENTS.every(d => typeof sh[d] === 'number' && sh[d] >= 0) || Math.abs(sum(DETACHMENTS.map(d => sh[d])) - 1) > 1e-6) bad.push('shares must be three fractions that sum to 1')
  for (const side of ['vanguard_rules', 'rearguard_rules']) for (const r of t[side] ?? []) {
    const kind = Object.keys(r)[0], v = r[kind]
    if (kind === 'take_all') { if (!pools[v]) bad.push(`${side}: unknown pool ${v}`) }
    else if (kind === 'take_share_of_remaining') { if (!Array.isArray(v) || !pools[v[0]] || !(v[1] >= 0 && v[1] <= 1)) bad.push(`${side}: take_share_of_remaining needs [pool, fraction 0..1]`) }
    else if (kind === 'fill_ratio') { if (!v || typeof v !== 'object' || !Object.keys(v).length || Object.entries(v).some(([p, w]) => !pools[p] || !(w > 0))) bad.push(`${side}: fill_ratio needs {pool: weight > 0}`) }
    else bad.push(`${side}: unknown rule ${kind}`) }
  return bad }
export function saveTemplate(ctx, country, id, t) { const bad = templateProblems(ctx, t); if (bad.length) return { ok: false, reasons: bad }; ((ctx.state.war.templates ??= {})[country] ??= {})[id] = t; return { ok: true } }
export function deleteTemplate(ctx, country, id) { const own = ctx.state.war.templates?.[country]; if (!own || !(id in own)) return false; delete own[id]; return true }

/** Sort an army's Contingents into detachments (sets `unit.detachment`, `unit.stance = 'balanced'`); overrides any manual assignment. Returns the assignment {unitId: detachment}. */
export function autoSort(ctx, army, template) {
  const U = ctx.state.war.units, units = army.units.map(id => U[id]).filter(Boolean).sort((a, b) => (a.id < b.id ? -1 : 1)), total = sum(units.map(u => u.n)), left = new Set(units.map(u => u.id)), out = {}
  const poolUnits = p => units.filter(u => u.pool === p && left.has(u.id))
  for (const d of ['vanguard', 'rearguard']) {
    let cap = (template.shares[d] ?? 0) * total; const take = u => { left.delete(u.id); out[u.id] = d; cap -= u.n }
    for (const r of template[d + '_rules'] ?? []) { const kind = Object.keys(r)[0], v = r[kind]
      if (kind === 'take_all') { for (const u of poolUnits(v)) if (u.n <= cap + 1e-9) take(u) }
      else if (kind === 'take_share_of_remaining') { const [p, f] = v, target = f * sum(poolUnits(p).map(u => u.n)); let got = 0; for (const u of poolUnits(p)) { if (got >= target - 1e-9) break; if (u.n <= cap + 1e-9) { take(u); got += u.n } } }
      else if (kind === 'fill_ratio') { const pools = Object.keys(v), taken = Object.fromEntries(pools.map(p => [p, 0]))
        for (;;) { const cand = pools.map((p, i) => ({ p, i, u: poolUnits(p).find(u => u.n <= cap + 1e-9) })).filter(c => c.u).sort((a, b) => taken[a.p] / v[a.p] - taken[b.p] / v[b.p] || a.i - b.i)
          if (!cand.length) break; take(cand[0].u); taken[cand[0].p] += cand[0].u.n } } } }
  for (const u of units) out[u.id] ??= 'center'
  for (const u of units) { u.detachment = out[u.id]; u.stance = 'balanced' }
  return out }

export function registerTemplateActions(reg) {
  reg.register({ id: 'resortArmy', module: 'war', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [], impact: () => ({ cost: 0, relief: 0 }),
    validate: (ctx, a) => { const ar = ctx.state.war.armies[a.params?.armyId]; if (!ar || ar.owner !== a.actor.country) return { ok: false, reasons: ['not your army'] }
      return getTemplate(ctx, a.actor.country, a.params.templateId ?? 'Default') ? { ok: true } : { ok: false, reasons: ['unknown template'] } },
    apply: (ctx, a) => { autoSort(ctx, ctx.state.war.armies[a.params.armyId], getTemplate(ctx, a.actor.country, a.params.templateId ?? 'Default')) } })
}

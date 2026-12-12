// war/standing.js — the standing army's cost falls on the ORIGIN CELLS (kb war__kb.md: Levy, Standing Army and Mobilization). Alpha shape, (spec decision) awaiting OK:
//  - each turn, at step 4 (after Economics has settled the cells' Wealth), every cell pays `war.standing.cellCost` x its standing men from its own Wealth (never below 0): `cell.standingCost` is what it owes,
//    `cell.standingPaid` what it paid. The standing units' military GOODS demand is still drawn from the market as for any unit (multiplier `war.standing.upkeepMult`, kinds.js).
//  - the Government may compensate through the spending item `standingSubsidy` of its Ledger dial (Economics records every item grant in `ctx.scratch.itemGrants[country][id]`): the grant, up to what the
//    cells paid, is refunded to them in proportion (`cell.standingSubsidy`). A grant beyond that is simply spent (it leaves the Ledger).
//  - `standingBurden(cell)` = the uncompensated share of the cell's cost in [0, 1]; Polity's acceptance function adds `war.standing.burden` x it to the cost the cell bears (entitlement-loss acceptance).
// OFF while `war.standing.cellCost` is 0 (and the burden weight is 0).
import { unitKind } from './kinds.js'
const clamp01 = x => Math.min(1, Math.max(0, x)), sum = a => a.reduce((s, x) => s + x, 0)
export const STANDING_DEFAULTS = { 'war.standing.cellCost': 0, 'war.standing.burden': 0 }                 // placeholders (numbers pass)
const TK = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? STANDING_DEFAULTS[k]

export function stepStandingCost(ctx) {
  const cells = ctx.state.polity.cells, W = ctx.state.war, k = TK(ctx, 'war.standing.cellCost')
  for (const c of Object.values(cells)) if (c.standingCost !== undefined) { delete c.standingCost; delete c.standingPaid; delete c.standingSubsidy }
  if (!(k > 0)) return
  const men = {}; for (const u of Object.values(W.units)) if (unitKind(u) === 'standing' && W.armies[u.army] && cells[u.originCell]) men[u.originCell] = (men[u.originCell] ?? 0) + u.n
  for (const key of Object.keys(men).sort()) { const c = cells[key], cost = k * men[key], paid = Math.min(cost, Math.max(0, c.wealth ?? 0))
    c.wealth = Math.max(0, (c.wealth ?? 0) - paid); c.standingCost = cost; c.standingPaid = paid; c.standingSubsidy = 0 }
  const byCountry = {}; for (const key of Object.keys(men)) (byCountry[ctx.derive.worldmap.regionOwner(cells[key].region)] ??= []).push(key)
  for (const [country, keys] of Object.entries(byCountry)) { const grant = ctx.scratch?.itemGrants?.[country]?.standingSubsidy ?? 0, owed = sum(keys.map(x => cells[x].standingPaid)); if (!(grant > 0) || !(owed > 0)) continue
    const refund = Math.min(grant, owed); for (const x of keys) { const r = refund * cells[x].standingPaid / owed; cells[x].wealth += r; cells[x].standingSubsidy = r } } }

/** The uncompensated share of the cell's standing cost, in [0, 1]; 0 when it bears none. */
export const standingBurden = (ctx, key) => { const c = ctx.state.polity.cells[key]; return c?.standingCost > 0 ? clamp01((c.standingCost - (c.standingSubsidy ?? 0)) / c.standingCost) : 0 }

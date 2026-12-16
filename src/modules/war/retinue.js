// war/retinue.js — Retinue Right and military contribution (kb war__kb.md: Retinue Right and military contribution, 2026-11-10; spec war__spec.md).
// military_contribution(cell, pool) = base x (1 + war.retinue.k x retinue(cell)) for the pools below; never Artillery, Meteomancy/Theurgy. The boost raises the cell's GENERATION of those pools:
// Economics' Teaching reads `derive.war.retinueBoost(cell, pool)` when it forms the target profile, so it reaches `pool_share` and the pool value indirectly. It is not applied again at sorting or
// fielding and is not a Fairness term. OFF while `war.retinue.k` is 0. Open in the kb: whether Siege Corps stays on the list (it is on it here).
import { retinueScalar } from './internal.js'
export const RETINUE_POOLS = ['Shock Infantry', 'Pike Infantry', 'Skirmishers', 'Cavalry', 'Siege Corps']
export const retinueBoost = (ctx, key, pool) => {
  if (!RETINUE_POOLS.includes(pool)) return 1
  const k = ctx.ruleset?.tuning?.['war.retinue.k']?.value ?? 0; return k > 0 ? 1 + k * retinueScalar(ctx, key) : 1 }

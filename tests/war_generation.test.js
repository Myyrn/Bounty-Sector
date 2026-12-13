// The Contingent generation rule (war/mobilization.js `generation`): pool_share and contingent_min_share. WRITTEN 2026-12-12. Hand-worked cases on a fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generation, levyOwed, MIN_SHARE_EXEMPT } from '../src/modules/war/mobilization.js'
const POOLS = { 'Shock Infantry': 'army', 'Pike Infantry': 'army', Skirmishers: 'army', Artillery: 'army', Teaching: 'civil' }
const mk = (labour, { committed = {}, duty = 0.5, inv = 1, T = {} } = {}) => ({
  ruleset: { pools: Object.fromEntries(Object.entries(POOLS).map(([k, v]) => [k, { kind: v }])), tuning: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { value: v }])) },
  derive: { polity: { duty: () => duty, compliance: () => ({ involuntary: inv }) } },
  state: { polity: { cells: { c: { labour, labourCommitted: committed } } } } })
const L = { 'Shock Infantry': 600, 'Pike Infantry': 300, Skirmishers: 60, Artillery: 40, Teaching: 500 }

test('mobilized total = floor(duty x involuntary compliance x free Army labour); contribution = total x pool share; a share under 10% is not deployed unless the pool is exempt', () => {
  assert.deepEqual(generation(mk(L), 'c'), { 'Shock Infantry': 300, 'Pike Infantry': 150, Artillery: 20 }, 'total 500: 300 / 150 / 30 (6% < 10%: out) / 20 (4% but Artillery is exempt); Teaching is no Army pool')
  assert.deepEqual(MIN_SHARE_EXEMPT, ['Artillery', 'Siege Corps', 'Meteomancy/Theurgy']); assert.equal(levyOwed, generation)
})

test('the share comes from the pools the cell generates (labour), the total from what is free; a pool never gives more than its own free labour', () => {
  assert.deepEqual(generation(mk(L, { committed: { 'Shock Infantry': 300 } }), 'c'), { 'Shock Infantry': 210, 'Pike Infantry': 105, Artillery: 14 }, 'free 700 -> total 350, shares unchanged')
  assert.deepEqual(generation(mk(L, { committed: { Artillery: 38 } }), 'c'), { 'Shock Infantry': 288, 'Pike Infantry': 144, Artillery: 2 }, 'free 962 -> total 481; Artillery would give 19 but has 2 free')
})

test('duty and compliance scale the total; no duty, no compliance, no Army labour or a zero threshold behave', () => {
  assert.deepEqual(generation(mk(L, { inv: 0.5 }), 'c'), { 'Shock Infantry': 150, 'Pike Infantry': 75, Artillery: 10 }, 'half the compliance, half the men (same shares)')
  assert.deepEqual(generation(mk(L, { duty: 0 }), 'c'), {}); assert.deepEqual(generation(mk(L, { inv: 0 }), 'c'), {}); assert.deepEqual(generation(mk({ Teaching: 900 }), 'c'), {})
  assert.deepEqual(generation(mk(L, { T: { 'war.contingent.minShare': 0 } }), 'c'), { 'Shock Infantry': 300, 'Pike Infantry': 150, Skirmishers: 30, Artillery: 20 }, 'with no threshold every generated pool deploys')
  assert.deepEqual(generation(mk(L, { T: { 'war.contingent.minShare': 0.5 } }), 'c'), { 'Shock Infantry': 300, Artillery: 20 }, 'a 50% threshold drops Pike (30%) but never Artillery')
  assert.deepEqual(generation(mk({ 'Shock Infantry': 100, Artillery: 0 }), 'c'), { 'Shock Infantry': 50 }, 'a pool the cell does not generate is not deployed even if exempt')
})

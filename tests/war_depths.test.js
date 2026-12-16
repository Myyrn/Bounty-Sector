// Depth dynamics and the formation spread gate (war/positions.js, war/combat.js). WRITTEN 2026-12-13, not run. Fake ctx, hand-worked numbers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceDepths, spreadOf, engagedDetachments, enterProvince, depthsOf, armyPosition } from '../src/modules/war/positions.js'
import { fight } from '../src/modules/war/combat.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const RULES = { 'war.casualty.rate': 0.15, 'war.wounded.share': 0.5, 'war.wounded.delay': 3, 'war.flank': 0.2, 'war.cohesion.win': 0.05, 'war.cohesion.loss': 0.08, 'war.rout.threshold': 0.3, 'war.pursuit': 0.2 }
const pool = speed => ({ combat: { rangedAtk: 0, meleeAtk: 1, meleeDef: 1, speed, tags: ['shock'], upkeep: {} } })
const unit = (id, pool, n, detachment) => ({ id, pool, n, detachment, cohesion: 1, originCell: 'none' })
const fake = (T = {}) => {
  const units = Object.fromEntries([unit('v', 'Cav', 50, 'vanguard'), unit('c', 'Inf', 100, 'center'), unit('r', 'Inf', 80, 'rearguard'), unit('d1', 'Inf', 100, 'center'), unit('d2', 'Inf', 100, 'center')].map(u => [u.id, u]))
  return { ruleset: { tuning: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { value: v }])), pools: { Inf: pool(1), Cav: pool(3) }, terrain: {}, war: { interaction: {}, harassVsMelee: 0.4 } },
    T: k => RULES[k] ?? 0, state: { meta: { turn: 1 }, world: { provinces: { p: { terrain: 'Grassland' } } }, war: { units, armies: {} }, polity: { cells: {} } } } }
const host = (o = {}) => ({ id: 'A', position: 'p', units: ['v', 'c', 'r'], ...o })

test('march: the quick Vanguard runs ahead, the Rearguard strings out on poor roads, the Center holds', () => {
  const c = fake(), a = host({ arrived: true })
  advanceDepths(c, a); close(a.depths.vanguard, 0.76, 'lead 0.03 x (3/1 - 1)'); close(a.depths.center, 0.5); close(a.depths.rearguard, 0.272, 'lag 0.04 x 0.7')
  close(spreadOf(c, a), 0.488); assert.deepEqual(engagedDetachments(c, a), ['vanguard', 'center', 'rearguard'], 'one turn is still within 0.5')
  advanceDepths(c, a); close(spreadOf(c, a), 0.576); assert.deepEqual(engagedDetachments(c, a), ['center', 'rearguard'], 'the Vanguard is caught away')
  c.state.world.provinces.p.infrastructureLevel = 100; advanceDepths(c, a); close(a.depths.rearguard, 0.244, 'good roads: no lag')
  const inf = host({ units: ['c', 'r'], arrived: true }); advanceDepths(c, inf); close(inf.depths.vanguard, 0.7, 'no Vanguard: nothing runs ahead')
})

test('halt: depths return to the defaults by at most regroup per turn; an army that never moved is untouched; entering a province keeps depths', () => {
  const c = fake(), a = host({ arrived: false, depths: { vanguard: 1, center: 0.5, rearguard: 0.25 } })
  advanceDepths(c, a); close(a.depths.vanguard, 0.8); close(a.depths.rearguard, 0.3); advanceDepths(c, a); close(a.depths.vanguard, 0.7)
  const still = host({ arrived: false }); advanceDepths(c, still); assert.equal(still.depths, undefined)
  const g = fake(); g.state.world.grid = { w: 5, h: 5 }; g.state.world.provinces = { p: { x: 1, y: 1 }, q: { x: 0, y: 1 } }
  const m = host({ path: [], depths: { vanguard: 0.9 } }); enterProvince(g, m, 'q'); assert.deepEqual(depthsOf(g, m), { vanguard: 0.9, center: 0.5, rearguard: 0.3 })
})

test('spread gate: the closest pair; a tie goes to more troops; two detachments: the larger one; empty detachments do not count', () => {
  const c = fake({ 'war.spread.max': 0.3 })
  assert.deepEqual(engagedDetachments(c, host()), ['center', 'rearguard'], 'defaults spread 0.4, gaps tie at 0.2: 180 troops beat 150')
  const two = host({ units: ['v', 'c'], depths: { vanguard: 1, center: 0.4 } }); assert.deepEqual(engagedDetachments(c, two), ['center'])
  const one = host({ units: ['v'], depths: { vanguard: 1 } }); assert.equal(spreadOf(c, one), 0); assert.deepEqual(engagedDetachments(c, one), ['vanguard'])
})

test('fight: a detachment beyond the gate takes no casualties and is listed in missed', () => {
  const c = fake(), A = host({ depths: { vanguard: 1, center: 0.5, rearguard: 0.3 } }), D = { id: 'D', position: 'p', units: ['d1', 'd2'] }
  const r = fight(c, A, D, 'p'), U = c.state.war.units
  assert.deepEqual(r.missed, { A: ['v'], D: [] }); assert.equal(U.v.n, 50); assert.equal(U.v.cohesion, 1); assert.ok(U.c.n < 100 && U.r.n < 80)
})

test('armyPosition reports spread and engaged detachments', () => {
  const c = fake(); c.state.war.armies.A = host({ depths: { vanguard: 1, center: 0.5, rearguard: 0.3 } })
  const info = armyPosition(c, 'A'); close(info.spread, 0.7); assert.deepEqual(info.engaged, ['center', 'rearguard'])
})

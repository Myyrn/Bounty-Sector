// AI-War Rules 3, 5, 9 (ai/aiWar.js) and the apply guards they rely on. WRITTEN 2026-12-13, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { aiWarOrders } from '../src/modules/ai/aiWar.js'
import { registerWarActions } from '../src/modules/war/actions.js'

const army = (id, owner, units, o = {}) => ({ id, owner, units, position: 'p1', path: [], tactic: 'balanced', ...o })
function fake({ armies, war = true, levy = true } = {}) {
  const units = Object.fromEntries([['u1', 100], ['u2', 40], ['e1', 500]].map(([id, n]) => [id, { id, n, pool: 'Inf', detachment: 'center' }]))
  return { ruleset: { pools: { Inf: { combat: { speed: 1 } } }, tuning: {} }, T: () => 0,
    registry: { get: type => ({ validate: () => (type === 'mobilize' && !levy ? { ok: false } : { ok: true }) }) },
    derive: { worldmap: { neighbors: p => (p === 'p1' ? ['q1'] : ['p1']) } },
    state: { meta: { turn: 3 }, countries: { a: {}, b: { isPlayer: true } }, ai: { diplomacy: { campaigns: {} } }, polity: { cells: {} },
      world: { provinces: { p1: { owner: 'a' }, q1: { owner: 'b' } }, regionSnapshot: { assignment: { p1: 'r1' } } },
      war: { units, occupations: {}, wars: war ? [{ a: 'a', b: 'b', active: true }] : [], armies: Object.fromEntries(armies.map(x => [x.id, x])) } } } }
const of = (orders, type) => orders.filter(o => o.type === type)

test('outnumbered at war: Mobilize the border Region at the border province; not at parity, without a levy, or at peace', () => {
  const outnumbered = [army('a1', 'a', ['u1']), army('b1', 'b', ['e1'], { position: 'q1' })]
  const m = of(aiWarOrders(fake({ armies: outnumbered })), 'mobilize'); assert.equal(m.length, 1); assert.deepEqual(m[0].params, { scope: { kind: 'region', region: 'r1' }, at: 'p1' })
  assert.equal(of(aiWarOrders(fake({ armies: outnumbered, levy: false })), 'mobilize').length, 0)
  assert.equal(of(aiWarOrders(fake({ armies: outnumbered, war: false })), 'mobilize').length, 0)
  const c = fake({ armies: outnumbered }); c.state.war.units.e1.n = 100; assert.equal(of(aiWarOrders(c), 'mobilize').length, 0, 'equal strength')
})

test('two armies in one province: the smaller merges into the larger and gets no tactic order', () => {
  const orders = aiWarOrders(fake({ armies: [army('a1', 'a', ['u2']), army('a2', 'a', ['u1'])] }))
  assert.deepEqual(of(orders, 'mergeArmies').map(o => o.params), [{ from: 'a1', into: 'a2' }]); assert.ok(of(orders, 'setTactic').every(o => o.params.armyId === 'a2'))
  assert.equal(of(aiWarOrders(fake({ armies: [army('a1', 'a', ['u2']), army('a2', 'a', ['u1'], { position: 'q1' })] })), 'mergeArmies').length, 0)
})

test('tactic: the Rearguard is defensive at war; peace resets the whole army with one order', () => {
  const atWar = of(aiWarOrders(fake({ armies: [army('a1', 'a', ['u1'])] })), 'setTactic')
  assert.deepEqual(atWar.map(o => o.params), [{ armyId: 'a1', detachment: 'rearguard', tactic: 'defensive' }])
  const calm = fake({ armies: [army('a1', 'a', ['u1'], { tactics: { rearguard: 'defensive' } })], war: false }); calm.state.ai.diplomacy.campaigns.a = [{ type: 'Provoke', target: 'b' }]
  const peace = of(aiWarOrders(calm), 'setTactic')
  assert.deepEqual(peace.map(o => o.params), [{ armyId: 'a1', tactic: 'balanced' }])
})

test('orders on an army that no longer exists do nothing', () => {
  const types = {}; registerWarActions({ register: t => { types[t.id] = t } })
  const c = { state: { war: { armies: {}, units: {} } } }, act = (type, params) => types[type].apply(c, { actor: { country: 'a' }, params })
  act('orderMove', { armyId: 'gone', to: 'p1' }); act('setTactic', { armyId: 'gone', tactic: 'balanced' }); act('mergeArmies', { from: 'gone', into: 'x' })
  act('splitArmy', { armyId: 'gone', unitIds: ['u'] }); act('reassignContingent', { armyId: 'gone', unitId: 'u', to: 'center' })
})

test('at peace with no hostile Campaign the levy is Demobilized and nothing else is ordered; not at war or under a hostile Campaign', () => {
  const quiet = fake({ armies: [army('a1', 'a', ['u1'])], war: false }), orders = aiWarOrders(quiet)
  assert.deepEqual(orders.map(o => o.type), ['demobilize']); assert.deepEqual(orders[0].params, { scope: { kind: 'empire' } })
  assert.equal(of(aiWarOrders(fake({ armies: [army('a1', 'a', ['u1'])] })), 'demobilize').length, 0, 'at war')
  quiet.state.ai.diplomacy.campaigns.a = [{ type: 'Provoke', target: 'b' }]; assert.equal(of(aiWarOrders(quiet), 'demobilize').length, 0)
})

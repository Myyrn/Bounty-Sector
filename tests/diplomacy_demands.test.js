// Embargo controls, Demand treaties and the coalition CB (diplomacy/border.js, treaties.js). WRITTEN 2026-12-14, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ownerTradeFactor, borderOpenness } from '../src/modules/diplomacy/border.js'
import { installTreaty, tradeFactor } from '../src/modules/diplomacy/treaties.js'
import { axisGrants } from '../src/modules/diplomacy/readouts.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = (treaties = []) => ({ ruleset: { goods: { Grain: {}, Iron: {}, Wine: {}, Salt: {} } }, T: () => 0, nextId: p => `${p}1`, bump() {},
  state: { meta: { turn: 1 }, countries: { a: {}, b: {} }, economy: {}, admin: {}, war: { wars: [] }, world: { provinces: { pa: { owner: 'a' }, pb1: { owner: 'b' }, pb2: { owner: 'b' } }, edges: {}, regionSnapshot: { assignment: { pa: 'ra', pb1: 'rb1', pb2: 'rb2' } } },
    diplomacy: { treaties: treaties.map((t, i) => ({ id: `t${i}`, status: 'active', ...t })), cbs: [] } } })
const embargo = terms => ({ kind: 'Sanction', imposers: ['a'], target: 'b', axes: [{ axis: 'TradeAccess', terms: { embargo: 'b', ...terms } }] })

test('embargo: strength, chosen goods and chosen Regions scale the factor', () => {
  close(ownerTradeFactor(fake([embargo({})]), 'a', 'b', 'Grain'), 0, 'default = total')
  const c = fake([embargo({ strength: 0.5, goods: ['Grain'] })]); close(ownerTradeFactor(c, 'a', 'b', 'Grain'), 0.5); close(ownerTradeFactor(c, 'a', 'b', 'Iron'), 1)
  close(ownerTradeFactor(fake([embargo({ regions: ['rb1'] })]), 'a', 'b', 'Grain'), 0.5, 'one of the two provinces of b')
  close(borderOpenness(fake([embargo({ goods: ['Grain'] })]), 'a', 'b'), 0.75, 'one good of four')
})

test('trade factor by zone hubs follows the owner rule', () => { close(tradeFactor(fake([embargo({ strength: 0.25 })]), 'pa', 'pb1', 'Grain'), 0.75) })

test('a Demand is a grant by its target; a fortification demand dismantles fortresses', () => {
  const c = fake(); c.state.world.edges['pb1|pb2'] = { fortress: true }; c.state.world.edges['pa|pb1'] = { fortress: true }
  const t = installTreaty(c, { kind: 'Demand', from: 'a', to: 'b', axes: [{ axis: 'Fortification', terms: { mode: 'dismantle', regions: ['rb1'] } }] })
  assert.deepEqual(axisGrants(c).map(g => [g.grantor, g.grantee, g.axis]), [['b', 'a', 'Fortification']]); assert.equal(t.parties.length, 2)
  assert.equal(c.state.world.edges['pb1|pb2'].fortress, false); assert.equal(c.state.world.edges['pa|pb1'].fortress, false, 'touches a province of rb1')
  const d = fake(); d.state.world.edges['pa|pb2'] = { fortress: true }; installTreaty(d, { kind: 'Demand', from: 'a', to: 'b', axes: [{ axis: 'Fortification', terms: { mode: 'dismantle', regions: ['rb1'] } }] }); assert.equal(d.state.world.edges['pa|pb2'].fortress, true)
})

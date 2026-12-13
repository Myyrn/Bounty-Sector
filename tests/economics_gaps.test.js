// Warehousing, State tariffs and the Government as buyer (economics/trade.js). WRITTEN 2026-12-13, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { capacityOf, spoilage, warehouseUpkeep, registerTradeActions } from '../src/modules/economics/trade.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = () => ({ ruleset: { tuning: {}, goods: { Grain: { perishable: true, decayRate: 0.1 }, Stone: { decayRate: 0.1 } } }, derive: { worldmap: { regionOwner: () => 'a' } },
  state: { world: { provinces: { p: { owner: 'a', population: 100 } }, regionSnapshot: { assignment: { p: 'r' } } }, economy: { warehouses: { p: { capacity: null, stock: {} } } },
    admin: { governments: { a: { ledger: 100 } } }, polity: { cells: { 'n|peasants|r': { population: 100, wealth: 50, salesValue: 10, labour: { Builders: 10 }, labourCommitted: {} } } } } })

test('spoilage: only what exceeds capacity spoils; unrest strips non-perishables', () => {
  const c = fake(), s = c.state.economy.warehouses.p.stock; close(capacityOf(c, 'p'), 200)
  s.Grain = 100; spoilage(c); close(s.Grain, 100, 'fits')
  s.Grain = 200; s.Stone = 200; spoilage(c); close(s.Grain, 190, 'half over capacity x 0.1'); close(s.Stone, 198, 'slower: x 0.2')
  s.Grain = 10; s.Stone = 10; c.state.polity.cells['n|peasants|r'].flags = { rebel: 'b' }; spoilage(c); close(s.Grain, 10); close(s.Stone, 9)
})

test('warehouses: built from the Ledger with free Builders; unpaid upkeep loses capacity', () => {
  const types = {}; registerTradeActions({ register: t => { types[t.id] = t } })
  const c = fake(), gov = { kind: 'government', country: 'a' }, order = amount => ({ actor: gov, params: { province: 'p', amount } })
  assert.ok(types.buildWarehouse.validate(c, order(100)).ok); assert.ok(!types.buildWarehouse.validate(c, order(201)).ok, 'Builders limit 10 x 20')
  types.buildWarehouse.apply(c, order(100)); close(c.state.admin.governments.a.ledger, 50); close(capacityOf(c, 'p'), 300)
  c.state.admin.governments.a.ledger = 1; warehouseUpkeep(c); close(c.state.economy.warehouses.p.built, 50); close(c.state.admin.governments.a.ledger, 0)
})

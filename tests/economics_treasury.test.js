// Upkeep in kind, dial purchases, borrowing ceiling and trade-infrastructure construction (economics/treasury.js). WRITTEN 2026-12-14, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { upkeepInKind, borrowRoom, registerTreasuryActions } from '../src/modules/economics/treasury.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = () => ({ ruleset: { tuning: {}, goods: { Bread: { baseValue: 2 }, Iron: { baseValue: 5 } }, consumption: { subsistence: [{ any: ['Bread'] }], comfort: [] } },
  derive: { economics: { zoneOf: () => 'p', priceLevel: () => 1 } }, state: { economy: { obligations: [], lastMarket: {}, tradeInfra: { p: 98 } }, world: { provinces: { p: { owner: 'a' } }, regionSnapshot: { assignment: { p: 'r' } } },
    admin: { governments: { a: { ledger: 100, inventory: { Bread: 10, Iron: 10 } } } }, polity: { cells: { 'n|peasants|r': { labour: { Builders: 10 }, labourCommitted: {} } } } } })

test('upkeep in kind: food and comforts are eaten up to the mandatory floors, other goods are kept', () => {
  const c = fake(); close(upkeepInKind(c, 'a', { entries: [{ floor: 6, mandatory: true }, { floor: 50 }] }), 6)
  close(c.state.admin.governments.a.inventory.Bread, 7); close(c.state.admin.governments.a.inventory.Iron, 10)
  close(upkeepInKind(c, 'a', { entries: [{ floor: 100, mandatory: true }] }), 14, 'all the bread there is'); close(upkeepInKind(c, 'a', { entries: [] }), 0)
})

test('borrowing ceiling: the floor or a multiple of tax revenue, less what is owed', () => {
  const c = fake(); close(borrowRoom(c, 'a'), 500); c.state.admin.governments.a.lastRevenue = 200; close(borrowRoom(c, 'a'), 1000)
  c.state.economy.obligations.push({ debtor: 'gov:a', principal: 1200 }); close(borrowRoom(c, 'a'), 0)
})

test('trade infrastructure: paid from the Ledger, needs free Builders, stops at 100', () => {
  const types = {}; registerTreasuryActions({ register: t => { types[t.id] = t } })
  const c = fake(), order = levels => ({ actor: { kind: 'government', country: 'a' }, params: { province: 'p', levels } })
  assert.ok(types.constructTradeInfra.validate(c, order(5)).ok); assert.ok(!types.constructTradeInfra.validate(c, order(11)).ok)
  types.constructTradeInfra.apply(c, order(5)); close(c.state.economy.tradeInfra.p, 100); close(c.state.admin.governments.a.ledger, 80, 'only the two levels that fit are paid')
})

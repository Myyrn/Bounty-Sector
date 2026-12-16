// Rituals and Estate-tariffs (economics/ritual.js). WRITTEN 2026-12-14, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerRitualActions, resolveRituals, collectEstateTariffs, harvestBonus } from '../src/modules/economics/ritual.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = () => ({ ruleset: { tuning: {}, goods: { 'Processed Reagents': { baseValue: 2 } } }, T: () => 100,
  derive: { worldmap: { neighbors: () => [], regionProvinces: () => ['p'], presence: () => 1 }, economics: { zoneOf: () => 'p', priceLevel: () => 1 }, polity: { right: k => k.startsWith('n|nobility') } },
  state: { meta: { turn: 1 }, economy: { warehouses: { p: { stock: { 'Processed Reagents': 10 } } }, tradeInfra: {}, lastOutput: {} }, world: { provinces: { p: { owner: 'a', population: 100 } }, regionSnapshot: { assignment: { p: 'r' } } },
    admin: { governments: { a: { ledger: 100 } } }, war: { wars: [], armies: {}, units: {}, sieges: {} },
    polity: { cells: { 'n|peasants|r': { population: 90, wealth: 100, labour: { 'Meteomancy/Theurgy': 40 }, labourCommitted: {}, grievance: { fairness: 0.5 } }, 'n|nobility|r': { population: 10, wealth: 0, labour: {}, labourCommitted: {} } } } } })
const order = ritual => ({ actor: { kind: 'government', country: 'a' }, params: { ritual, province: 'p' } })
const types = {}; registerRitualActions({ register: t => { types[t.id] = t } })

test('a ritual needs labour, reagents and Ledger; on completion it pays the performers and takes effect', () => {
  const c = fake(), act = types.performRitual; assert.ok(act.validate(c, order('consecration')).ok); assert.ok(!act.validate(c, order('flood')).ok)
  act.apply(c, order('consecration'))
  const cell = c.state.polity.cells['n|peasants|r']; close(cell.labourCommitted['Meteomancy/Theurgy'], 15); close(c.state.economy.warehouses.p.stock['Processed Reagents'], 7)
  assert.ok(!act.validate(c, order('consecration')).ok, 'one at a time in a Region')
  resolveRituals(c); close(cell.labourCommitted['Meteomancy/Theurgy'], 0); close(cell.grievance.fairness, 0.35); close(cell.salesValue, 20); assert.equal(c.state.economy.rituals.length, 0)
})

test('rain calling lasts two turns and raises only Agriculture', () => {
  const c = fake(); types.performRitual.apply(c, order('rain_calling'))
  resolveRituals(c); assert.equal(c.state.economy.rituals.length, 1); c.state.meta.turn = 2; resolveRituals(c)
  close(harvestBonus(c, 'r', 'Agriculture'), 1.25); close(harvestBonus(c, 'r', 'Mining'), 1)
})

test('Estate-tariff: goods entering a zone pay its Local Jurisdiction holders', () => {
  const c = fake(); c.scratch = { flows: [{ to: 'p', value: 200 }] }
  collectEstateTariffs(c); const w = k => c.state.polity.cells[k].wealth; close(w('n|peasants|r') + w('n|nobility|r'), 100, 'only moved, never created')
})

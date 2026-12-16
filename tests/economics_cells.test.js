// Cell-level economy (economics/cellActs.js), essentialness and the debasement spread. WRITTEN 2026-12-14, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mintQuote, granaryQuote, ritualChoice, registerCellEconomy } from '../src/modules/economics/cellActs.js'
import { exchangeRate, spreadOf } from '../src/modules/economics/planning.js'
import { essentialness } from '../src/modules/economics/step.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const K = 'n|nobility|r'
const fake = () => ({ ruleset: { tuning: {}, goods: { 'Refined Precious Metals': { baseValue: 10 }, 'Processed Reagents': { baseValue: 2 }, Bread: { baseValue: 1 } }, consumption: { subsistence: [{ any: ['Bread'] }], luxury: [{ any: ['Wine'] }] } }, T: () => 1,
  derive: { polity: { right: () => true }, worldmap: { regionProvinces: () => ['p'], regionOwner: () => 'a', neighbors: () => [], presence: () => 1 }, economics: { zoneOf: () => 'p', priceLevel: () => 1 } },
  state: { meta: { turn: 1 }, world: { provinces: { p: { owner: 'a', population: 100 }, q: { owner: 'b' } }, regionSnapshot: { assignment: { p: 'r' } } },
    economy: { warehouses: { p: { capacity: null, stock: { 'Refined Precious Metals': 50, 'Processed Reagents': 10 } } }, coinage: { supply: 0, issuers: {} }, tradeInfra: { p: 100, q: 100 }, lastOutput: {} },
    polity: { cells: { [K]: { population: 10, wealth: 1000, labour: { 'Meteomancy/Theurgy': 30 }, labourCommitted: {}, grievance: { subsistence: 0.5 } } } } } })

test('minting: a cell with the Right buys metal and coins it at lower fineness, adding money and a fineness record', () => {
  const c = fake(), types = {}; registerCellEconomy({ register: t => { types[t.id] = t } })
  const m = mintQuote(c, K); assert.ok(m.face > m.q * m.price); types.cellMint.apply(c, { actor: { key: K } })
  close(c.state.economy.coinage.issuers[K].fineness, 0.9); close(c.state.economy.coinage.supply, m.face); close(c.state.polity.cells[K].wealth, 1000 + m.face - m.q * m.price)
  c.derive.polity.right = () => false; assert.equal(mintQuote(c, K), null)
})

test('granaries only where stock presses on capacity; a cell ritual follows its sharpest grievance', () => {
  const c = fake(); assert.equal(granaryQuote(c, K), null, '60 of 200 used')
  c.state.economy.warehouses.p.stock.Bread = 150; assert.equal(granaryQuote(c, K).province, 'p')
  assert.equal(ritualChoice(c, K).ritual, 'rain_calling'); c.state.polity.cells[K].grievance = { fairness: 0.6 }; assert.equal(ritualChoice(c, K).ritual, 'consecration')
  c.state.polity.cells[K].grievance = {}; assert.equal(ritualChoice(c, K), null)
})

test('essential goods weigh more; lending into debased coin needs a wider spread', () => {
  const c = fake(); close(essentialness(c, 'Bread'), 1.5); close(essentialness(c, 'Wine'), 0.6); close(essentialness(c, 'Stone'), 1)
  c.derive.diplomacy = { borderOpenness: () => 1 }; close(spreadOf(c, 'p', 'q'), 0.01)
  c.state.economy.coinage.issuers.b = { fineness: 0.5 }; close(exchangeRate(c, 'b', 'a'), 0.5); close(spreadOf(c, 'p', 'q'), 0.11)
})

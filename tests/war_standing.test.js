// Cell-paid standing cost, the Government's subsidy and the burden (war/standing.js; Economics item-grant hand-off). WRITTEN 2026-12-12.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { stepStandingCost, standingBurden } from '../src/modules/war/standing.js'
import { acceptance } from '../src/modules/polity/behaviour.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const mk = (T = {}, grants = null) => ({ ruleset: { tuning: Object.fromEntries(Object.entries({ 'war.standing.cellCost': 2, ...T }).map(([k, v]) => [k, { value: v }])) }, scratch: grants ? { itemGrants: grants } : {},
  derive: { worldmap: { regionOwner: r => (r === 'RX' ? 'X' : 'Y') } },
  state: { polity: { cells: { c1: { region: 'RX', wealth: 100 }, c2: { region: 'RX', wealth: 20 }, c3: { region: 'RY', wealth: 100 }, c4: { region: 'RX', wealth: 100 } } },
    war: { armies: { a1: {}, a2: {} }, units: { u1: { army: 'a1', originCell: 'c1', n: 10, kind: 'standing' }, u2: { army: 'a1', originCell: 'c2', n: 30, kind: 'standing' }, u3: { army: 'a2', originCell: 'c3', n: 5, kind: 'standing' },
      u4: { army: 'a1', originCell: 'c4', n: 50 }, u5: { army: 'gone', originCell: 'c4', n: 9, kind: 'standing' } } } } })

test('standing men are paid for by their origin cells from their own Wealth: cost = cellCost x men, never below 0; levy units and units of a vanished army cost nothing', () => {
  const c = mk(); stepStandingCost(c); const L = c.state.polity.cells
  assert.deepEqual([L.c1.standingCost, L.c1.standingPaid, L.c1.wealth], [20, 20, 80]); assert.deepEqual([L.c2.standingCost, L.c2.standingPaid, L.c2.wealth], [60, 20, 0], 'a poor cell pays what it has')
  assert.equal(L.c3.standingCost, 10); assert.equal(L.c4.standingCost, undefined, 'levy only: nothing'); assert.equal(L.c4.wealth, 100)
})

test('off at war.standing.cellCost 0, and stale fields are cleared when the units are gone', () => {
  const off = mk({ 'war.standing.cellCost': 0 }); stepStandingCost(off); assert.equal(off.state.polity.cells.c1.standingCost, undefined); assert.equal(off.state.polity.cells.c1.wealth, 100)
  const c = mk(); stepStandingCost(c); c.state.war.units = {}; stepStandingCost(c); assert.equal(c.state.polity.cells.c1.standingCost, undefined); assert.equal(c.state.polity.cells.c1.standingPaid, undefined)
})

test('subsidy: the standingSubsidy grant of the cells\' own Country, up to what they paid, is refunded in proportion; the rest of the grant is simply spent; another Country\'s grant does nothing', () => {
  const c = mk({}, { X: { standingSubsidy: 20 } }); stepStandingCost(c); const L = c.state.polity.cells        // c1 paid 20, c2 paid 20 (owed 40): refund 20 split 10 / 10
  close(L.c1.standingSubsidy, 10); close(L.c2.standingSubsidy, 10); close(L.c1.wealth, 90); close(L.c2.wealth, 10); assert.equal(L.c3.standingSubsidy, 0, 'Y\'s cell: no grant for Y')
  const big = mk({}, { X: { standingSubsidy: 1000 } }); stepStandingCost(big); close(big.state.polity.cells.c1.standingSubsidy, 20, 'capped at what was paid'); close(big.state.polity.cells.c1.wealth, 100)
  const other = mk({}, { Y: { standingSubsidy: 1000 } }); stepStandingCost(other); assert.equal(other.state.polity.cells.c1.standingSubsidy, 0); close(other.state.polity.cells.c3.wealth, 100)
})

test('standingBurden = the uncompensated share of the cost; 0 without a cost', () => {
  const c = mk({}, { X: { standingSubsidy: 20 } }); stepStandingCost(c)
  close(standingBurden(c, 'c1'), 1 - 10 / 20); close(standingBurden(c, 'c2'), 1 - 10 / 60, 'c2 owed 60 and was refunded 10'); assert.equal(standingBurden(c, 'c4'), 0); assert.equal(standingBurden(c, 'nope'), 0)
  const none = mk(); stepStandingCost(none); assert.equal(standingBurden(none, 'c1'), 1)
})

const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const boot = async T => { const rs = await readJson('data/ruleset.json'); rs.tuning['mig.rate'] = { value: 0 }; for (const [k, v] of Object.entries(T ?? {})) rs.tuning[k] = { value: v }
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs); c.state.polity.law.vantiria.duties.Levy = [{ scope: { kind: 'empire' }, value: 0.3, declaredTurn: 0, seq: 1 }]; return c }
const V = { kind: 'government', country: 'vantiria' }

test('on the demo: a standing army costs its cells Wealth each turn, the Ledger\'s standingSubsidy item refunds it, and the burden weakens acceptance only when the weight is set', async () => {
  const c = await boot({ 'war.standing.cellCost': 0.5, 'war.standing.burden': 1 })
  await c.submit({ actor: V, type: 'setStandingShare', params: { scope: { kind: 'empire' }, value: 1 } }); await c.endTurn()
  await c.submit({ actor: V, type: 'mobilize', params: { scope: { kind: 'empire' } } }); await c.endTurn()
  const standing = Object.values(c.state.war.units).filter(u => u.kind === 'standing'); assert.ok(standing.length > 0)
  const key = standing[0].originCell; await c.endTurn(); const cell = () => c.state.polity.cells[key]
  assert.ok(cell().standingCost > 0 && cell().standingPaid > 0, 'the origin cell pays'); assert.equal(cell().standingSubsidy, 0); assert.equal(c.ctx().derive.war.standingBurden(key), 1)
  const act = { type: 'mobilize', params: { addresses: [] } }, ctx0 = c.ctx(), base = acceptance(ctx0, key, act, 0.05)
  const noW = await boot({ 'war.standing.cellCost': 0.5, 'war.standing.burden': 0 }); noW.state.polity.cells[key].standingCost = 10; noW.state.polity.cells[key].standingSubsidy = 0
  assert.ok(acceptance(noW.ctx(), key, act, 0.05) >= base, 'weight 0: the burden does not enter; weight 1: it lowers acceptance (or leaves it at the floor)')
  const g = c.state.admin.governments.vantiria; g.spendingDial = { reserve: 0, sink: 'keep', entries: [...(g.spendingDial?.entries ?? []), { target: { kind: 'item', id: 'standingSubsidy' }, floor: 1e6, priority: 1, mandatory: false }] }; g.ledger = 1e9
  const before = cell().wealth; await c.endTurn(); assert.ok(cell().standingSubsidy > 0, 'the grant reaches the cell'); assert.ok(standingBurdenLess(c, key), 'burden falls'); assert.ok(cell().wealth > before - cell().standingPaid, 'refund was credited')
})
const standingBurdenLess = (c, key) => c.ctx().derive.war.standingBurden(key) < 1

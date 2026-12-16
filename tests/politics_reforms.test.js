// Government reforms and spending on cells (polity/reforms.js). WRITTEN 2026-12-14, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerReformActions, shiftProfile } from '../src/modules/polity/reforms.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const K = 'n|peasants|r'
const fake = () => ({ ruleset: { tuning: {}, pools: { Agriculture: {}, Mining: {} } }, derive: { worldmap: { regionOwner: () => 'a' } },
  state: { meta: { turn: 1 }, economy: { obligations: [{ debtor: K, creditor: 'n|nobility|r', principal: 50, arrears: 0 }] }, admin: { governments: { a: { ledger: 100 } } },
    polity: { cells: { [K]: { population: 100, wealth: 10, salesValue: 50, laborProfile: { Agriculture: 1 } }, 'n|nobility|r': { population: 10, wealth: 50 } } } } })
const types = {}; registerReformActions({ register: t => { types[t.id] = t } })
const order = params => ({ actor: { kind: 'government', country: 'a' }, params })

test('a grant moves Ledger to cells; forgiving debts costs the creditors, not the Ledger', () => {
  const c = fake(); assert.ok(types.grantWealth.validate(c, order({ cell: K, amount: 40 })).ok); assert.ok(!types.grantWealth.validate(c, order({ cell: K, amount: 400 })).ok)
  types.grantWealth.apply(c, order({ cell: K, amount: 40 })); close(c.state.admin.governments.a.ledger, 60); close(c.state.polity.cells[K].wealth, 50)
  types.forgiveDebts.apply(c, order({ region: 'r' })); assert.equal(c.state.economy.obligations.length, 0); close(c.state.admin.governments.a.ledger, 60)
})

test('reform is instant and breeds grievance; an incentive is capped and costs Ledger', () => {
  const p = { Agriculture: 1 }; close(shiftProfile(p, 'Mining', 0.25), 0.25); close(p.Agriculture, 0.75); close(p.Mining, 0.25)
  const c = fake(), cell = c.state.polity.cells[K]; types.structuralReform.apply(c, order({ nation: 'n', estate: 'peasants', pool: 'Mining', shift: 0.4 }))
  close(cell.laborProfile.Mining, 0.4); close(cell.grievance.fairness, 0.2)
  const d = fake(); types.fundIncentive.apply(d, order({ nation: 'n', estate: 'peasants', pool: 'Mining', amount: 100 }))
  close(d.state.polity.cells[K].laborProfile.Mining, 0.1, 'capped'); close(d.state.admin.governments.a.ledger, 0); close(d.state.polity.cells[K].wealth, 110)
})

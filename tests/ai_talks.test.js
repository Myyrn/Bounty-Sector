// AI treaty talks, the Coalition goal and coalition action, Demand / Sanction peace terms. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { aiTalkOrders } from '../src/modules/ai/aiTalks.js'
import { registerNegotiationActions, checkTerm, resolveNegotiations } from '../src/modules/diplomacy/negotiation.js'
import { inCoalitionAgainst } from '../src/modules/diplomacy/common.js'

const TUNE = { 'stance.approve': 0.5, 'treaty.coop': 1, 'treaty.pact': 2, 'treaty.pactBurden': 1, 'treaty.bn': 1 }
let ids = 0
const mk = () => ({ T: k => TUNE[k] ?? 0, nextId: p => `${p}${++ids}`, bump() {}, module: () => ({ gateHolders: () => [] }), derive: { polity: { gateHolders: () => [] } }, ruleset: { axes: { MilitaryCap: {} }, tuning: {} },
  state: { meta: { turn: 1 }, countries: { A: {}, B: {}, C: { isPlayer: true } }, war: { wars: [], armies: {}, units: {}, blocs: {} }, polity: { cells: {} }, world: { provinces: {} },
    diplomacy: { treaties: [], proposals: [], leverage: {}, cbs: [], claims: [], negotiations: {} } } })
const types = {}; registerNegotiationActions({ register: t => { types[t.id] = t } })
const run = (ctx, orders) => { for (const o of orders) if (types[o.type].validate(ctx, o).ok !== false) types[o.type].apply(ctx, o) }

test('an AI Country opens a talk, offers on the next turn, and the talk concludes', () => {
  const ctx = mk(); run(ctx, aiTalkOrders(ctx))
  const n = Object.values(ctx.state.diplomacy.negotiations)[0]; assert.deepEqual([n.a, n.b, n.state], ['A', 'B', 'open'])
  ctx.state.meta.turn = 2; run(ctx, aiTalkOrders(ctx)); assert.equal(n.terms.a[0].spec.tier, 'Defensive')
  resolveNegotiations(ctx); assert.equal(n.state, 'concluded'); assert.equal(ctx.state.diplomacy.treaties[0].tier, 'Defensive')
})

test('a Coalition needs a third Country as its goal; members act toward it', () => {
  const ctx = mk(), n = { kind: 'treaty', a: 'A', b: 'B', terms: { a: [], b: [] } }
  assert.equal(checkTerm(ctx, n, 'A', { kind: 'Alliance', tier: 'Coalition' }).ok, false)
  assert.equal(checkTerm(ctx, n, 'A', { kind: 'Alliance', tier: 'Coalition', against: 'B' }).ok, false)
  assert.equal(checkTerm(ctx, n, 'A', { kind: 'Alliance', tier: 'Coalition', against: 'C' }).ok, true)
  ctx.state.diplomacy.treaties.push({ kind: 'Alliance', tier: 'Coalition', status: 'active', parties: ['A', 'B'], against: 'C' })
  assert.deepEqual([inCoalitionAgainst(ctx, 'A', 'C'), inCoalitionAgainst(ctx, 'A', 'B')], [true, false])
})

test('Demand and Sanction are peace terms, need an axis, and both sides may make the same Demand', () => {
  const ctx = mk(), axes = [{ axis: 'MilitaryCap', terms: {} }], n = { kind: 'peace', a: 'A', b: 'B', terms: { a: [], b: [] } }
  for (const kind of ['Demand', 'Sanction']) { assert.equal(checkTerm(ctx, n, 'A', { kind, axes }).ok, true); assert.equal(checkTerm(ctx, n, 'A', { kind, axes: [] }).ok, false) }
  n.terms.a.push({ id: 'x', by: 'A', spec: { kind: 'Demand', axes } })
  assert.equal(checkTerm(ctx, n, 'B', { kind: 'Demand', axes }).ok, true); assert.equal(checkTerm(ctx, n, 'A', { kind: 'Demand', axes }).ok, false)
})

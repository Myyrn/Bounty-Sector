// Oppression-of-a-Nation and militaristic-disposition casus belli. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { activeCBs } from '../src/modules/diplomacy/readouts.js'

const mk = ruth => ({ T: k => (k === 'cb.militaristic.wars' ? 2 : 0), ruleset: { tuning: {} },
  derive: { worldmap: { regionOwner: r => ({ r1: 'B' })[r], presence: () => 0 }, polity: { portrait: () => ({ ruthlessness_restraint: ruth }) } },
  state: { countries: { A: { titularNations: ['n1'] }, B: { assimilationPolicy: {} }, C: {} }, war: { wars: [], occupations: {} }, world: { provinces: {} },
    polity: { cells: { 'n1|peasants|r1': { region: 'r1', population: 10 } } }, diplomacy: { treaties: [], cbs: [], claims: [] } } })
const oppression = (ctx, holder) => activeCBs(ctx, holder, 'B').find(c => c.reason === 'oppression')

test('suppression opens the Oppression CB: Sovereignty for kin, Rights for others, gone with the policy', () => {
  const ctx = mk(0); assert.equal(oppression(ctx, 'A'), undefined)
  ctx.state.countries.B.assimilationPolicy.n1 = 'suppress'
  assert.deepEqual([oppression(ctx, 'A').tier, oppression(ctx, 'C').tier, oppression(ctx, 'B')], ['Sovereignty', 'Rights', undefined])
  ctx.state.countries.B.assimilationPolicy.n1 = 'accommodate'; assert.equal(oppression(ctx, 'C'), undefined)
})

test('the militaristic disposition needs the war record and a Ruthless Portrait', () => {
  const has = ctx => activeCBs(ctx, 'A', 'C').some(c => c.reason === 'militaristic-disposition')
  const started = ctx => { ctx.state.war.wars.push({ a: 'A', b: 'x' }, { a: 'A', b: 'y' }); return ctx }
  assert.deepEqual([has(mk(0.8)), has(started(mk(0))), has(started(mk(0.8)))], [false, false, true])
})

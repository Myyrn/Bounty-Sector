// Planning posture and lending between zones (economics/planning.js). WRITTEN 2026-12-13, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { blendWeights, tierPriorities, planEfficiency, spreadOf, registerPlanningActions } from '../src/modules/economics/planning.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = (posture = 0) => ({ ruleset: { tuning: {}, consumption: { subsistence: [{ any: ['Bread'] }], luxury: [{ any: ['Wine'] }] }, goods: { Grain: {}, Grape: {}, Bread: { recipe: { inputs: [{ any: ['Grain'] }] } }, Wine: { recipe: { inputs: [{ any: ['Grape'] }] } } } },
  derive: {}, state: { admin: { governments: { a: { planningPosture: posture } } }, world: { provinces: { p: { owner: 'a' }, q: { owner: 'a' } } }, economy: { tradeInfra: { p: 1, q: 4 } } } })

test('planning: priorities follow the recipes; the posture blends market and plan shares and wastes labour', () => {
  const pr = tierPriorities(fake()); assert.equal(pr.Grain, 3); assert.equal(pr.Grape, 0.3)
  const market = [1, 9]; assert.equal(blendWeights(fake(), 'a', ['Bread', 'Wine'], market, { Bread: 10, Wine: 10 }), market, 'no posture: untouched')
  const w = blendWeights(fake(1), 'a', ['Bread', 'Wine'], market, { Bread: 10, Wine: 10 }); close(w[0], 30 / 33); close(w[1], 3 / 33)
  const half = blendWeights(fake(0.5), 'a', ['Bread', 'Wine'], market, { Bread: 10, Wine: 10 }); close(half[0], 0.5 * 0.1 + 0.5 * 30 / 33)
  close(planEfficiency(fake(1), 'a'), 0.98)
})

test('planning: the dial takes a posture in [0, 1] and known goods only', () => {
  const types = {}; registerPlanningActions({ register: t => { types[t.id] = t } })
  const c = fake(), order = params => ({ actor: { kind: 'government', country: 'a' }, params })
  assert.ok(types.setPlanningPosture.validate(c, order({ posture: 0.5 })).ok); assert.ok(!types.setPlanningPosture.validate(c, order({ posture: 2 })).ok)
  assert.ok(!types.setPlanningPosture.validate(c, order({ posture: 1, priorities: { Gold: 1 } })).ok)
})

test('lending spread: set by the weaker hub infrastructure', () => { close(spreadOf(fake(), 'p', 'q'), 0.01 * (1 + 4 * 0.99)) })

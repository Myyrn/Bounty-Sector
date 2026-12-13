// Supply network (war/step.js) and the Battle Report (war/combat.js). WRITTEN 2026-12-13, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { supplyNetwork } from '../src/modules/war/step.js'
import { fight, battleReport } from '../src/modules/war/combat.js'

const net = ({ tier = null, occupations = {}, sieges = {} } = {}) => supplyNetwork({ derive: { diplomacy: { treatyTier: () => tier } },
  state: { world: { provinces: { mine: { owner: 'a' }, theirs: { owner: 'b' } } }, war: { occupations, sieges, wars: [{ a: 'a', b: 'e', active: true }] } } }, { owner: 'a' })

test('supply: an enemy occupation interdicts, own occupation opens, a besieged province is no source', () => {
  assert.equal(net().source('mine'), true); assert.equal(net().friendly('theirs'), false)
  assert.equal(net({ occupations: { mine: { occupier: 'e' } } }).friendly('mine'), false)
  assert.equal(net({ occupations: { theirs: { occupier: 'a' } } }).source('theirs'), true)
  const s = net({ sieges: { mine: { besieger: 'e' } } }); assert.equal(s.source('mine'), false); assert.equal(s.friendly('mine'), true, 'still passable')
})

test('supply: allied territory counts, a Guarantee does not', () => {
  assert.equal(net({ tier: 'Defensive' }).source('theirs'), true); assert.equal(net({ tier: 'Guarantee' }).source('theirs'), false)
})

const RULES = { 'war.casualty.rate': 0.15, 'war.wounded.share': 0.5, 'war.wounded.delay': 3, 'war.flank': 0.2, 'war.cohesion.win': 0.05, 'war.cohesion.loss': 0.08, 'war.rout.threshold': 0.3, 'war.pursuit': 0.2 }
const unit = (id, pool, n) => ({ id, pool, n, cohesion: 1, originCell: 'none' })
const pool = tag => ({ combat: { rangedAtk: 0, meleeAtk: 1, meleeDef: 1, speed: 1, tags: [tag], upkeep: {} } })
const fake = () => ({ ruleset: { tuning: {}, pools: { Pike: pool('reach'), Cav: pool('charge') }, terrain: {}, war: { interaction: { reach: { charge: 1.5 }, charge: { reach: 0.5 } }, harassVsMelee: 0.4 } }, T: k => RULES[k] ?? 0,
  state: { meta: { turn: 4 }, world: { provinces: { p: { terrain: 'Grassland' } } }, war: { units: { a: unit('a', 'Cav', 100), d: unit('d', 'Pike', 100) } }, polity: { cells: {} } } })

test('battle report: three rounds whose casualties add up to the men lost; the countered side is marked', () => {
  const c = fake(), A = { id: 'A', owner: 'x', units: ['a'] }, D = { id: 'D', owner: 'y', units: ['d'] }, U = c.state.war.units
  const rep = battleReport(fight(c, A, D, 'p'), A, D, 'p', 4)
  assert.deepEqual(rep.rounds.map(r => r.step), ['skirmish', 'melee', 'rout']); assert.deepEqual(rep.battle, { province: 'p', turn: 4, sides: { A: 'x', B: 'y' } })
  assert.equal(rep.rounds[1].matchup_A, 'bad_counter'); assert.equal(rep.rounds[1].matchup_B, 'good_counter'); assert.equal(rep.winner, 'B')
  assert.ok(Math.abs(rep.total_casualties_A - (100 - U.a.n)) < 1e-9); assert.ok(Math.abs(rep.total_casualties_B - (100 - U.d.n)) < 1e-9)
})

test('battle report: a side with no troops gives no rounds', () => {
  const c = fake(); c.state.war.units.a.n = 0
  assert.deepEqual(fight(c, { units: ['a'] }, { units: ['d'] }, 'p').rounds, [])
})

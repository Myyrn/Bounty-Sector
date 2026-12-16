// Per-detachment tactic and the reroute turn (war/actions.js, war/combat.js, war/step.js). WRITTEN 2026-12-13, not run. power() on a fake ctx; orders on the demo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { power } from '../src/modules/war/combat.js'
import { tacticOf } from '../src/modules/war/positions.js'
import { findPath } from '../src/modules/war/graph.js'

const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const V = { kind: 'government', country: 'vantiria' }
const send = async (c, type, params) => { await c.submit({ actor: V, type, params }); return (await c.endTurn()).report }
async function oneArmy() {
  const rs = await readJson('data/ruleset.json'); rs.tuning['mig.rate'] = { value: 0 }
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs)
  const cell = Object.values(c.state.polity.cells).filter(x => c.ctx().derive.worldmap.regionOwner(x.region) === 'vantiria').sort((a, b) => (b.labour['Shock Infantry'] ?? 0) - (a.labour['Shock Infantry'] ?? 0))[0]
  await send(c, 'fieldUnits', { originCell: cell.key, composition: { 'Shock Infantry': Math.floor(cell.labour['Shock Infantry'] / 4) } })
  return { c, id: Object.values(c.state.war.armies).find(a => a.owner === 'vantiria').id } }

test('power: each Contingent fights under its detachment tactic, else the army-wide one', () => {
  const c = { ruleset: { pools: { Inf: { combat: { rangedAtk: 0, meleeAtk: 1 } } }, terrain: {} } }, army = { tactic: 'defensive', tactics: { vanguard: 'aggressive' } }
  const u = detachment => ({ pool: 'Inf', n: 100, cohesion: 1, detachment })
  assert.ok(Math.abs(power(c, u('vanguard'), army, 'Grassland', 'melee') - 115) < 1e-9); assert.ok(Math.abs(power(c, u('center'), army, 'Grassland', 'melee') - 90) < 1e-9)
  assert.equal(tacticOf(army, 'rearguard'), 'defensive'); assert.equal(tacticOf({}, 'center'), 'balanced')
})

test('setTactic: one detachment or the whole army; a bad detachment is rejected', async () => {
  const { c, id } = await oneArmy(), army = () => c.state.war.armies[id]
  assert.equal((await send(c, 'setTactic', { armyId: id, detachment: 'vanguard', tactic: 'aggressive' })).rejected.length, 0); assert.deepEqual(army().tactics, { vanguard: 'aggressive' }); assert.equal(army().tactic, 'balanced')
  assert.equal((await send(c, 'setTactic', { armyId: id, detachment: 'reserve', tactic: 'aggressive' })).rejected.length, 1)
  assert.equal((await send(c, 'setTactic', { armyId: id, tactic: 'defensive' })).rejected.length, 0); assert.equal(army().tactic, 'defensive'); assert.equal(army().tactics, undefined)
})

test('reroute: a changed next step costs the turn, the same next step costs nothing', async () => {
  const { c, id } = await oneArmy(), army = () => c.state.war.armies[id], P = c.state.world.provinces, from = army().position
  const friends = c.ctx().derive.worldmap.neighbors(from).filter(p => !['Sea', 'Mountain'].includes(P[p].terrain) && P[p].owner === 'vantiria')
  const to = friends[0], step = findPath(c.ctx(), from, to, army())[0], other = friends.find(p => p !== step); assert.ok(other, 'two friendly neighbours')
  army().path = [other]; army().destination = other; await send(c, 'orderMove', { armyId: id, to })
  assert.equal(army().position, from, 'zero progress on the turn of the reroute'); assert.equal(army().rerouteFrom, undefined)
  await c.endTurn(); assert.equal(army().position, step, 'moves on the next turn')
  army().position = from; army().path = [step]; army().destination = step; await send(c, 'orderMove', { armyId: id, to }); assert.equal(army().position, step, 'same heading: no penalty')
})

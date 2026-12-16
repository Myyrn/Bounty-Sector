// Positions, depths, depth tolerance, Merge, Split and Reassign (war/positions.js, war/formation.js). WRITTEN 2026-12-12. Geometry on a fake ctx; the orders on the demo through the real pipeline.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { positionOf, distance, depthOfPoint, depthsOf, armySpeed, depthTolerance, enterProvince, sideVector, defaultDepths, armyPosition } from '../src/modules/war/positions.js'
import { mergeProblems } from '../src/modules/war/formation.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = (T = {}) => ({ ruleset: { tuning: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { value: v }])), pools: { Inf: { combat: { speed: 1 } }, Cav: { combat: { speed: 3 } } } },
  T: k => ({ 'war.k.armor2': 0.3 })[k] ?? 0,
  state: { world: { grid: { w: 5, h: 5 }, provinces: { 'p:1,1': { x: 1, y: 1 }, 'p:0,1': { x: 0, y: 1 }, 'p:2,1': { x: 2, y: 1 } } },
    war: { units: { i1: { id: 'i1', pool: 'Inf', n: 100, detachment: 'center' }, c1: { id: 'c1', pool: 'Cav', n: 50, detachment: 'vanguard' }, i2: { id: 'i2', pool: 'Inf', n: 80, detachment: 'rearguard' } }, armies: {} } } })

test('position: E x (1 - 2 depth) on the entry axis; depth 0.5 is the centre for every side; the projection inverts it; same side = twice the depth difference', () => {
  const c = fake(), A = { entrySide: 0 }
  close(positionOf(c, A, 'center').x, 0); close(positionOf(c, A, 'vanguard').x, -0.4); close(positionOf(c, A, 'rearguard').x, 0.4, 'defaults 0.7 / 0.5 / 0.3')
  const W = { entrySide: 3, depths: { vanguard: 0, center: 0.5, rearguard: 1 } }; close(positionOf(c, W, 'vanguard').x, -1, 'depth 0 on side W is the entry-edge midpoint'); close(positionOf(c, W, 'rearguard').x, 1)
  for (const s of [0, 1, 2, 3, 4, 5]) { const p = positionOf(c, { entrySide: s }, 'center'); close(p.x, 0); close(p.y, 0); close(Math.hypot(sideVector(s).x, sideVector(s).y), 1) }
  for (const s of [0, 2, 5]) for (const d of [0, 0.3, 0.9]) close(depthOfPoint({ entrySide: s }, positionOf(c, { entrySide: s, depths: { center: d } }, 'center')), d, `side ${s} depth ${d}`)
  close(distance(positionOf(c, { depths: { center: 0.5 } }, 'center'), positionOf(c, { depths: { center: 0.6 } }, 'center')), 0.2); close(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5)
  assert.deepEqual(depthsOf(c, { depths: { center: 0.9 } }), { vanguard: 0.7, center: 0.9, rearguard: 0.3 }); assert.deepEqual(defaultDepths(fake({ 'war.depth.center': 0.4 })), { vanguard: 0.7, center: 0.4, rearguard: 0.3 })
})

test('armySpeed: Vanguard exempt (Center and Rearguard decide), an all-Vanguard army uses itself, armor slows; depthTolerance = tol_base x S / speed_ref', () => {
  const c = fake(), army = { units: ['i1', 'c1'] }; assert.equal(armySpeed(c, army), 1, 'fast Vanguard does not speed the army up, and slow Vanguard would not slow it')
  assert.equal(armySpeed(c, { units: ['c1'] }), 3); assert.equal(armySpeed(c, { units: [] }), 0)
  c.state.war.units.i1.armorInvested = 1; close(armySpeed(c, army), 0.7, 'armor penalty 0.3')
  close(depthTolerance(fake(), 1), 0.3); close(depthTolerance(fake(), 3), 0.9, 'cavalry may be farther apart'); close(depthTolerance(fake({ 'war.tol.base': 0.5, 'war.speed.ref': 2 }), 1), 0.25)
})

test('enterProvince: the entry side is the side of the new province facing the old one; the route side faces the next step, else straight through; depths are kept', () => {
  const c = fake(), a = { position: 'p:1,1', path: ['p:2,1'], depths: { center: 0.1 } }; enterProvince(c, a, 'p:0,1')
  assert.equal(a.entrySide, 3, 'came from the west: entered by the W side'); assert.equal(a.routeSide, 0, 'leaves by the E side'); assert.deepEqual(a.depths, { ...defaultDepths(c), center: 0.1 })
  const b = { position: 'p:1,1', path: [] }; enterProvince(c, b, 'p:2,1'); assert.equal(b.entrySide, 0); assert.equal(b.routeSide, 3, 'no next step: straight through')
  const none = { position: 'p:1,1', path: [] }; enterProvince({ ...c, state: { world: { provinces: c.state.world.provinces } } }, none, 'p:2,1'); assert.equal(none.entrySide, undefined, 'no grid: untouched')
})

test('mergeProblems: same owner and province; detachments both armies hold must lie within the tolerance of the slower army; opposite entry sides cannot merge', () => {
  const c = fake(); const mk = (id, units, o = {}) => ({ id, owner: 'X', position: 'p:1,1', units, ...o })
  const A = mk('A', ['i1']), B = mk('B', ['i2'], { depths: { center: 0.5 } }); c.state.war.units.i2.detachment = 'center'
  assert.deepEqual(mergeProblems(c, A, B), []); assert.ok(mergeProblems(c, A, A)[0].includes('two different')); assert.deepEqual(mergeProblems(c, A, mk('B', ['i2'], { owner: 'Y' })), ['different owners']); assert.deepEqual(mergeProblems(c, A, mk('B', ['i2'], { position: 'p:2,1' })), ['not in the same province'])
  const far = mk('B', ['i2'], { depths: { center: 0.9 } }); assert.deepEqual(mergeProblems(c, A, far), ['center: too far apart to merge'], 'distance 0.8 > 0.3')
  const near = mk('B', ['i2'], { depths: { center: 0.6 } }); assert.deepEqual(mergeProblems(c, A, near), [], 'distance 0.2 <= 0.3')
  const cavA = mk('A', ['c1'], { entrySide: 0 }), cavB = mk('B', ['c1'], { entrySide: 3 }); c.state.war.units.c1.detachment = 'vanguard'                  // vanguard: -0.4 vs +0.4 -> 0.8 apart, cavalry tolerance 0.9
  assert.deepEqual(mergeProblems(c, cavA, cavB), [], 'fast troops tolerate more'); const infV = mk('A', ['i1'], { entrySide: 0 }), infV2 = mk('B', ['i2'], { entrySide: 3 }); c.state.war.units.i1.detachment = 'rearguard'; c.state.war.units.i2.detachment = 'rearguard'
  assert.deepEqual(mergeProblems(c, infV, infV2), ['rearguard: too far apart to merge'], 'slow troops from opposite sides: 0.8 > 0.3')
  const lone = mk('B', ['i2']); c.state.war.units.i2.detachment = 'vanguard'; assert.deepEqual(mergeProblems(c, mk('A', ['i1']), lone), [], 'no shared detachment: nothing to compare (spec decision)')
})

// ---- orders through the real pipeline
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const boot = async () => { const rs = await readJson('data/ruleset.json'); rs.tuning['mig.rate'] = { value: 0 }; const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs); return c }
const V = { kind: 'government', country: 'vantiria' }, K = { kind: 'government', country: 'kerinia' }
const field = async (c, cell, n) => { await c.submit({ actor: V, type: 'fieldUnits', params: { originCell: cell.key, composition: { 'Shock Infantry': n }, templateId: 'Default' } }); assert.equal((await c.endTurn()).report.rejected.length, 0) }
const twoArmies = async () => { const c = await boot(), cell = Object.values(c.state.polity.cells).filter(x => c.ctx().derive.worldmap.regionOwner(x.region) === 'vantiria').sort((a, b) => (b.labour['Shock Infantry'] ?? 0) - (a.labour['Shock Infantry'] ?? 0))[0], n = Math.floor(cell.labour['Shock Infantry'] / 4)
  await field(c, cell, n); await field(c, cell, n); const as = Object.values(c.state.war.armies).sort((a, b) => (a.id < b.id ? -1 : 1)); return { c, as } }
const send = async (c, type, params, actor = V) => { await c.submit({ actor, type, params }); return (await c.endTurn()).report }

test('mergeArmies: legal for two armies of one owner in one province; the units and their detachments move, the army is not re-sorted, the other army disappears; foreign and distant ones are rejected', async () => {
  const { c, as } = await twoArmies(), [A, B] = as; assert.equal(A.position, B.position, 'both mustered at the same place')
  const uA = A.units.map(id => [id, c.state.war.units[id].detachment]); assert.equal((await send(c, 'mergeArmies', { from: A.id, into: 'nope' })).rejected.length, 1); assert.equal((await send(c, 'mergeArmies', { from: A.id, into: B.id }, K)).rejected.length, 1, 'not their armies')
  c.state.war.armies[A.id].position = 'p:0,0'; const far = await send(c, 'mergeArmies', { from: A.id, into: B.id }); assert.equal(far.rejected.length, 1); c.state.war.armies[A.id].position = B.position
  const rep = await send(c, 'mergeArmies', { from: A.id, into: B.id }); assert.equal(rep.rejected.length, 0, JSON.stringify(rep.rejected))
  assert.equal(c.state.war.armies[A.id], undefined); const merged = c.state.war.armies[B.id]; for (const [id, d] of uA) { assert.ok(merged.units.includes(id)); assert.equal(c.state.war.units[id].army, B.id); assert.equal(c.state.war.units[id].detachment, d, 'detachment kept') }
  assert.deepEqual(Object.keys(merged.depths).sort(), ['center', 'rearguard', 'vanguard'])
})

test('splitArmy: whole Contingents, the parent keeps at least one, the new army starts stationary with the parent\'s sides and depths; bad ids and foreign armies are rejected', async () => {
  const { c, as } = await twoArmies(), [A, B] = as; await send(c, 'mergeArmies', { from: A.id, into: B.id }); const army = c.state.war.armies[B.id], [u1, u2] = army.units
  assert.equal((await send(c, 'splitArmy', { armyId: B.id, unitIds: [u1, u2] })).rejected.length, 1, 'the parent keeps one'); assert.equal((await send(c, 'splitArmy', { armyId: B.id, unitIds: ['zz'] })).rejected.length, 1); assert.equal((await send(c, 'splitArmy', { armyId: B.id, unitIds: [u1] }, K)).rejected.length, 1)
  assert.equal((await send(c, 'splitArmy', { armyId: B.id, unitIds: [u1, u1] })).rejected.length, 1, 'distinct ids')
  const before = JSON.stringify(c.state.war.armies[B.id].depths), rep = await send(c, 'splitArmy', { armyId: B.id, unitIds: [u2] }); assert.equal(rep.rejected.length, 0)
  const child = Object.values(c.state.war.armies).find(a => a.id !== B.id); assert.deepEqual(child.units, [u2]); assert.deepEqual(c.state.war.armies[B.id].units, [u1]); assert.equal(c.state.war.units[u2].army, child.id)
  assert.equal(child.position, army.position); assert.equal(JSON.stringify(child.depths), before); assert.deepEqual(child.path, []); assert.equal(child.destination, null); assert.equal(child.owner, 'vantiria')
  assert.equal((await send(c, 'mergeArmies', { from: child.id, into: B.id })).rejected.length, 0, 'the two can be merged again at once')
})

test('reassignContingent: within depth tolerance only (Vanguard <-> Rearguard is too far for slow troops), own army and unit only, no-op rejected', async () => {
  const { c, as } = await twoArmies(), A = as[0], id = A.units[0]; const u = () => c.state.war.units[id]; u().detachment = 'vanguard'
  assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: id, to: 'rearguard' })).rejected.length, 1, '0.7 -> 0.3 = 0.4 > 0.3'); assert.equal(u().detachment, 'vanguard')
  assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: id, to: 'center' })).rejected.length, 0); assert.equal(u().detachment, 'center')
  assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: id, to: 'rearguard' })).rejected.length, 0, '0.5 -> 0.3 = 0.2'); assert.equal(u().detachment, 'rearguard')
  assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: id, to: 'rearguard' })).rejected.length, 1, 'already there'); assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: id, to: 'nowhere' })).rejected.length, 1)
  assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: id, to: 'center' }, K)).rejected.length, 1); assert.equal((await send(c, 'reassignContingent', { armyId: A.id, unitId: as[1].units[0], to: 'center' })).rejected.length, 1, 'a Contingent of another army')
})

import { sideTo } from '../src/modules/worldmap/hex.js'
test('movement gives the army its sides on entering a province; armyPosition reports them', async () => {
  const { c, as } = await twoArmies(), A = as[0], wm = c.ctx().derive.worldmap, from = A.position, P = c.state.world.provinces, g = c.state.world.grid
  const to = wm.neighbors(from).find(p => !['Sea', 'Mountain'].includes(P[p].terrain) && P[p].owner === 'vantiria'); assert.ok(to, 'a friendly neighbouring province')
  assert.equal(armyPosition(c.ctx(), A.id).entrySide, 0, 'a mustered army reads the defaults'); await send(c, 'orderMove', { armyId: A.id, to })
  for (let i = 0; i < 8 && c.state.war.armies[A.id].position !== to; i++) await c.endTurn()
  const moved = c.state.war.armies[A.id]; assert.equal(moved.position, to, 'the move completes within a few turns')
  assert.equal(moved.entrySide, sideTo(P[to], P[from], g.w, g.h), 'entered by the side that faces where it came from'); assert.deepEqual(Object.keys(moved.depths).sort(), ['center', 'rearguard', 'vanguard']); assert.equal(moved.routeSide, (moved.entrySide + 3) % 6, 'path ended: straight through')
  const info = armyPosition(c.ctx(), A.id); assert.equal(info.entrySide, moved.entrySide); assert.equal(Object.keys(info.positions).length, 3); assert.equal(armyPosition(c.ctx(), 'nope'), null)
})

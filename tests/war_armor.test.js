// Armor (war/armor.js). WRITTEN 2026-12-12. Rule on a fake ctx; wiring (fieldUnits/mobilize/refit, combat, speed) on the demo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { armorOf, armorMitigation, armorSpeedPenalty, armorParamOk } from '../src/modules/war/armor.js'
import { power } from '../src/modules/war/combat.js'
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = (pools = {}) => ({ T: k => ({ 'war.k.armor1': 0.4, 'war.k.armor2': 0.3 })[k], ruleset: { pools: { Gun: { combat: { penetration: 0.5 } }, Bow: { combat: {} }, ...pools } } })

test('armor dial: clamped to [0, 1], absent = 0; mitigation = k1 x armor; the penalty = k2 x armor (tech and material modifiers are 1 in alpha)', () => {
  const c = fake(); assert.equal(armorOf({}), 0); assert.equal(armorOf({ armorInvested: 5 }), 1); assert.equal(armorOf({ armorInvested: -1 }), 0)
  close(armorMitigation(c, { armorInvested: 0.5 }), 0.2); close(armorSpeedPenalty(c, { armorInvested: 0.5 }), 0.15); assert.equal(armorMitigation(c, {}), 0)
  assert.equal(armorParamOk(undefined), true); assert.equal(armorParamOk(0.4), true); assert.equal(armorParamOk(1.2), false); assert.equal(armorParamOk('x'), false)
})

test('penetration discounts the mitigation against RANGED attackers only; melee is unaffected', () => {
  const c = fake(), u = { armorInvested: 1 }
  close(armorMitigation(c, u, { pool: 'Gun' }, 'ranged'), 0.4 * 0.5, 'gunpowder ranged halves it'); close(armorMitigation(c, u, { pool: 'Bow' }, 'ranged'), 0.4, 'no penetration: full'); close(armorMitigation(c, u, { pool: 'Gun' }, 'melee'), 0.4, 'melee ignores penetration')
  close(armorMitigation(c, u, null, 'ranged'), 0.4)
})

const boot = async () => { const rs = await readJson('data/ruleset.json'); rs.tuning['mig.rate'] = { value: 0 }; const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs); return c }
const V = { kind: 'government', country: 'vantiria' }
const poolCell = c => Object.values(c.state.polity.cells).filter(x => c.ctx().derive.worldmap.regionOwner(x.region) === 'vantiria').sort((a, b) => (b.labour['Shock Infantry'] ?? 0) - (a.labour['Shock Infantry'] ?? 0))[0]

test('fieldUnits records the armor dial, rejects a bad value; refitArmor changes it for the whole army and only for the owner', async () => {
  const c = await boot(), cell = poolCell(c), n = Math.floor(cell.labour['Shock Infantry'] / 2)
  await c.submit({ actor: V, type: 'fieldUnits', params: { originCell: cell.key, composition: { 'Shock Infantry': n }, armor: 1.5 } }); assert.equal((await c.endTurn()).report.rejected.length, 1)
  await c.submit({ actor: V, type: 'fieldUnits', params: { originCell: cell.key, composition: { 'Shock Infantry': n }, armor: 0.6 } }); assert.equal((await c.endTurn()).report.rejected.length, 0)
  const army = Object.values(c.state.war.armies)[0], u = () => c.state.war.units[army.units[0]]; assert.equal(u().armorInvested, 0.6)
  await c.submit({ actor: V, type: 'refitArmor', params: { armyId: army.id, value: 0.2 } }); await c.endTurn(); assert.equal(u().armorInvested, 0.2)
  await c.submit({ actor: { kind: 'government', country: 'kerinia' }, type: 'refitArmor', params: { armyId: army.id, value: 1 } }); assert.equal((await c.endTurn()).report.rejected.length, 1); assert.equal(u().armorInvested, 0.2)
  await c.submit({ actor: V, type: 'refitArmor', params: { armyId: army.id, value: 2 } }); assert.equal((await c.endTurn()).report.rejected.length, 1)
})

import { fight } from '../src/modules/war/combat.js'
test('armor cuts casualties in a real battle (fight) and slows the formation', async () => {
  const pool = 'Shock Infantry', battle = async armor => { const c = await boot(), ctx = c.ctx(), prov = Object.keys(ctx.state.world.provinces)[0], W = ctx.state.war
    const mk = (id, army, a) => { W.units[id] = { id, army, originCell: 'none', pool, n: 100, cohesion: 1, supply: 1, wounded: [], armorInvested: a }; return id }
    const A = { id: 'A', tactic: 'balanced', units: [mk('ua', 'A', 0)] }, D = { id: 'D', tactic: 'balanced', units: [mk('ud', 'D', armor)] }
    const r = fight(ctx, A, D, prov); return W.units.ud?.n ?? (console.log('gone', JSON.stringify(r).slice(0, 200)), 0) }
  const bare = await battle(0), armored = await battle(1)
  assert.ok(armored > bare, `armored defender keeps more men: ${armored} vs ${bare}`)
  const c = await boot(), ctx = c.ctx(); assert.ok(ctx.ruleset.pools[pool].combat.speed * (1 - armorSpeedPenalty(ctx, { armorInvested: 1 })) < ctx.ruleset.pools[pool].combat.speed)
})

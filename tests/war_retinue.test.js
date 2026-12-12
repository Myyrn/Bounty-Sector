// Retinue contribution boost (war/retinue.js) and its Economics hook (economics/teaching.js teachCell). WRITTEN 2026-12-12.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { retinueBoost, RETINUE_POOLS } from '../src/modules/war/retinue.js'
import { teachCell } from '../src/modules/economics/teaching.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const fake = (k, r) => ({ ruleset: { tuning: k === undefined ? {} : { 'war.retinue.k': { value: k } } }, derive: { polity: { right: () => r } } })

test('retinueBoost: 1 + k x retinue for the five military pools; 1 for Artillery, Mages and civil pools; off at k 0 or absent; retinue clamped to [0, 1]', () => {
  assert.deepEqual(RETINUE_POOLS, ['Shock Infantry', 'Pike Infantry', 'Skirmishers', 'Cavalry', 'Siege Corps'])
  for (const p of RETINUE_POOLS) close(retinueBoost(fake(0.5, 0.4), 'c', p), 1.2, p)
  for (const p of ['Artillery', 'Meteomancy', 'Theurgy', 'Agriculture']) assert.equal(retinueBoost(fake(0.5, 0.4), 'c', p), 1, p)
  assert.equal(retinueBoost(fake(0, 1), 'c', 'Cavalry'), 1); assert.equal(retinueBoost(fake(undefined, 1), 'c', 'Cavalry'), 1)
  close(retinueBoost(fake(0.5, 7), 'c', 'Cavalry'), 1.5, 'retinue above 1 counts as 1'); assert.equal(retinueBoost(fake(0.5, undefined), 'c', 'Cavalry'), 1, 'no Right: no boost')
})

test('Teaching generates more of the military pools together when the Retinue Right is held and war.retinue.k > 0', async () => {
  const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
  const run = async (k, retinue) => { const rs = await readJson('data/ruleset.json'); rs.tuning['war.retinue.k'] = { value: k }; rs.tuning['mig.rate'] = { value: 0 }
    const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs); const ctx = c.ctx()
    const key = Object.keys(ctx.state.polity.cells).find(x => ctx.derive.worldmap.regionOwner(ctx.state.polity.cells[x].region) === 'vantiria' && ctx.state.polity.cells[x].estate === 'peasants')
    const cell = ctx.state.polity.cells[key]; cell.labour['Shock Infantry'] = 0; cell.labour['Teaching'] = 50
    ctx.derive.polity.right = (k2, id) => (id === 'Retinue' ? retinue : undefined); const bound = ctx.derive.polity.right
    teachCell(ctx, key); return { gained: RETINUE_POOLS.reduce((a, p) => a + (cell.labour[p] ?? 0), 0) - (cell.labour['Shock Infantry'] ?? 0) * 0 } }
  const none = await run(0, 1), boosted = await run(1, 1), noRight = await run(1, 0)
  assert.ok(boosted.gained > none.gained, `all military pools together are generated more: ${boosted.gained} > ${none.gained}`); assert.equal(noRight.gained, none.gained, 'without the Right the boost is 1')
})

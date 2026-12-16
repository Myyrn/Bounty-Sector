// Sorting templates (war/templates.js). WRITTEN 2026-12-12. Hand-worked cases on a fake ctx; wiring (mobilize, fieldUnits, resortArmy) on the demo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { DEFAULT_TEMPLATE, getTemplate, templatesOf, templateProblems, saveTemplate, deleteTemplate, autoSort } from '../src/modules/war/templates.js'
const POOLS = ['Cavalry', 'Skirmishers', 'Shock Infantry', 'Pike Infantry', 'Artillery']
const mk = (list, templates) => { const units = {}; for (const [id, pool, n] of list) units[id] = { id, pool, n }
  return { ruleset: { pools: Object.fromEntries(POOLS.map(p => [p, {}])) }, state: { war: { units, armies: { a: { id: 'a', owner: 'X', units: list.map(l => l[0]) } }, templates } } } }
const sorted = (ctx, t = DEFAULT_TEMPLATE) => { autoSort(ctx, ctx.state.war.armies.a, t); const by = {}; for (const u of Object.values(ctx.state.war.units)) (by[u.detachment] ??= []).push(u.id); for (const k in by) by[k].sort(); return by }

test('Default template (settled): Cavalry to the Vanguard, Skirmishers fill the Rearguard at ratio, the rest stays in the Center; capacity counts troops', () => {
  const c = mk([['c1', 'Cavalry', 50], ['c2', 'Cavalry', 30], ['s1', 'Skirmishers', 60], ['s2', 'Skirmishers', 40], ['h1', 'Shock Infantry', 120], ['h2', 'Shock Infantry', 80], ['p1', 'Pike Infantry', 120]])
  assert.deepEqual(sorted(c), { vanguard: ['c1', 'c2'], rearguard: ['s1', 's2'], center: ['h1', 'h2', 'p1'] })
  assert.ok(Object.values(c.state.war.units).every(u => u.stance === 'balanced'))
})

test('whole Contingents only: one that does not fit falls to the detachment below; Center may exceed its share; Artillery goes to the Center unless a rule claims it', () => {
  const c = mk([['c1', 'Cavalry', 90], ['a1', 'Artillery', 10]]); const by = sorted(c)                      // total 100: Vanguard capacity 20 < 90, Rearguard 20 < 90 (30% of Cavalry still too big): all to the Center
  assert.deepEqual(by, { center: ['a1', 'c1'] })
  const t = { ...DEFAULT_TEMPLATE, vanguard_rules: [{ take_all: 'Artillery' }] }; assert.deepEqual(sorted(mk([['c1', 'Cavalry', 90], ['a1', 'Artillery', 10]]), t), { vanguard: ['a1'], center: ['c1'] }, 'a rule can claim it')
})

test('take_share_of_remaining takes whole Contingents until the share is reached; fill_ratio picks the pool furthest below its weight', () => {
  const t = { name: 't', shares: { vanguard: 1, center: 0, rearguard: 0 }, vanguard_rules: [{ take_share_of_remaining: ['Cavalry', 0.5] }], rearguard_rules: [] }
  assert.deepEqual(sorted(mk([['c1', 'Cavalry', 10], ['c2', 'Cavalry', 10], ['c3', 'Cavalry', 10]]), t), { vanguard: ['c1', 'c2'], center: ['c3'] }, '15 wanted: 10 is short, 20 reaches it')
  const r = { name: 'r', shares: { vanguard: 1, center: 0, rearguard: 0 }, vanguard_rules: [{ fill_ratio: { Skirmishers: 2, 'Shock Infantry': 1 } }], rearguard_rules: [] }
  const c = mk([['s1', 'Skirmishers', 20], ['s2', 'Skirmishers', 20], ['s3', 'Skirmishers', 20], ['h1', 'Shock Infantry', 10], ['h2', 'Shock Infantry', 10]]); const by = sorted(c, r)
  assert.deepEqual(by.vanguard, ['h1', 'h2', 's1', 's2', 's3'], 'everything fits in a full-capacity Vanguard; order of picking is checked below')
  const c2 = mk([['s1', 'Skirmishers', 20], ['s2', 'Skirmishers', 20], ['s3', 'Skirmishers', 20], ['h1', 'Shock Infantry', 10], ['h2', 'Shock Infantry', 10]]); const small = { ...r, shares: { vanguard: 0.5, center: 0.5, rearguard: 0 } }   // capacity 40 of 80
  assert.deepEqual(sorted(c2, small), { vanguard: ['h1', 'h2', 's1'], center: ['s2', 's3'] }, 'ratio 2:1: s1 (0/2 ties 0/1, first pool), then h1 (0 < 10), then Skirmishers are at 10 and Shock at 10 but s2 (20) no longer fits the 10 left, so h2 fills it')
})

test('re-sorting overrides manual assignments; a missing detachment rule list is fine', () => {
  const c = mk([['c1', 'Cavalry', 50], ['h1', 'Shock Infantry', 100]]); c.state.war.units.c1.detachment = 'rearguard'; const by = sorted(c, { name: 'n', shares: { vanguard: 0, center: 1, rearguard: 0 } })
  assert.deepEqual(by, { center: ['c1', 'h1'] })
})

test('templateProblems, CRUD and lookup: shares sum to 1, rules name real pools; a Country may add and delete its own; Default is always there', () => {
  const c = mk([['c1', 'Cavalry', 50]], undefined); assert.deepEqual(templateProblems(c, DEFAULT_TEMPLATE), [])
  assert.ok(templateProblems(c, { ...DEFAULT_TEMPLATE, shares: { vanguard: 0.5, center: 0.5, rearguard: 0.5 } })[0].includes('sum to 1'))
  assert.ok(templateProblems(c, { ...DEFAULT_TEMPLATE, vanguard_rules: [{ take_all: 'Dragons' }] })[0].includes('unknown pool')); assert.ok(templateProblems(c, { ...DEFAULT_TEMPLATE, vanguard_rules: [{ nonsense: 1 }] })[0].includes('unknown rule'))
  assert.ok(templateProblems(c, { ...DEFAULT_TEMPLATE, rearguard_rules: [{ fill_ratio: { Cavalry: 0 } }] }).length === 1); assert.ok(templateProblems(c, null).length)
  assert.deepEqual(getTemplate(c, 'X'), DEFAULT_TEMPLATE); assert.equal(getTemplate(c, 'X', 'nope'), null)
  assert.equal(saveTemplate(c, 'X', 'mine', { ...DEFAULT_TEMPLATE, name: 'mine' }).ok, true); assert.equal(getTemplate(c, 'X', 'mine').name, 'mine'); assert.equal(getTemplate(c, 'Y', 'mine'), null, 'per Country')
  assert.deepEqual(Object.keys(templatesOf(c, 'X')).sort(), ['Default', 'mine']); assert.equal(saveTemplate(c, 'X', 'bad', { shares: {} }).ok, false)
  assert.equal(deleteTemplate(c, 'X', 'mine'), true); assert.equal(deleteTemplate(c, 'X', 'mine'), false); assert.equal(getTemplate(c, 'X', 'mine'), null)
  const shipped = mk([]); shipped.ruleset.war = { sortingTemplates: { Default: { ...DEFAULT_TEMPLATE, name: 'Shipped' } } }; assert.equal(getTemplate(shipped, 'X').name, 'Shipped', 'the ruleset\'s Default wins over the code fallback')
})

const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const boot = async () => { const rs = await readJson('data/ruleset.json'); rs.tuning['mig.rate'] = { value: 0 }; const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs); return c }
const V = { kind: 'government', country: 'vantiria' }
test('wiring: fieldUnits with a templateId sorts, without one leaves units unsorted; resortArmy re-sorts and overrides; unknown templates and foreign armies are rejected', async () => {
  const c = await boot(), cell = Object.values(c.state.polity.cells).filter(x => c.ctx().derive.worldmap.regionOwner(x.region) === 'vantiria').sort((a, b) => (b.labour['Shock Infantry'] ?? 0) - (a.labour['Shock Infantry'] ?? 0))[0], n = Math.floor(cell.labour['Shock Infantry'] / 3)
  await c.submit({ actor: V, type: 'fieldUnits', params: { originCell: cell.key, composition: { 'Shock Infantry': n } } }); await c.endTurn()
  const a1 = Object.values(c.state.war.armies)[0]; assert.equal(c.state.war.units[a1.units[0]].detachment, undefined, 'no template, no sorting')
  await c.submit({ actor: V, type: 'fieldUnits', params: { originCell: cell.key, composition: { 'Shock Infantry': n }, templateId: 'nope' } }); assert.equal((await c.endTurn()).report.rejected.length, 1)
  await c.submit({ actor: V, type: 'fieldUnits', params: { originCell: cell.key, composition: { 'Shock Infantry': n }, templateId: 'Default' } }); await c.endTurn()
  const a2 = Object.values(c.state.war.armies).find(a => a.id !== a1.id); assert.equal(c.state.war.units[a2.units[0]].detachment, 'center')
  c.state.war.units[a2.units[0]].detachment = 'vanguard'; await c.submit({ actor: V, type: 'resortArmy', params: { armyId: a2.id } }); await c.endTurn(); assert.equal(c.state.war.units[a2.units[0]].detachment, 'center', 'manual change overridden')
  await c.submit({ actor: { kind: 'government', country: 'kerinia' }, type: 'resortArmy', params: { armyId: a2.id } }); assert.equal((await c.endTurn()).report.rejected.length, 1)
  await c.submit({ actor: V, type: 'resortArmy', params: { armyId: a2.id, templateId: 'nope' } }); assert.equal((await c.endTurn()).report.rejected.length, 1)
})

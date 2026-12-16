import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePack, importDecision, indexPacks } from '../js/core/packs.js';
import { demoPack } from './helpers.mjs';

const broken = (fn) => { const p = demoPack(); fn(p); return validatePack(p); };
const hasErr = (res, re) => res.errors.some(e => re.test(e));

test('demo pack is valid, deep', () => {
  const r = validatePack(demoPack(), { deep: 200 });
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
});

test('each rule of 8.3 has a failing fixture', () => {
  assert.ok(hasErr(broken(p => { p.format = 'x'; }), /format/));
  assert.ok(hasErr(broken(p => { p.packId = 'OTHER'; }), /packId must equal/));
  assert.ok(hasErr(broken(p => { p.items[1].id = p.items[0].id; }), /duplicate id/));
  assert.ok(hasErr(broken(p => { p.items[0].id = 'X:' + p.items[0].id; }), /must start with/));
  assert.ok(hasErr(broken(p => { p.items[0].id = 'DEMO101:' + 'a'.repeat(130); }), /longer than 120/));
  assert.ok(hasErr(broken(p => { p.items[0].unit = 'u9'; }), /unknown unit/));
  const mcq = (p) => p.items.find(i => i.kind === 'mcq');
  assert.ok(hasErr(broken(p => { mcq(p).options.pop(); }), /exactly 4 options/));
  assert.ok(hasErr(broken(p => { mcq(p).options.forEach(o => { o.correct = true; }); }), /exactly one correct/));
  assert.ok(hasErr(broken(p => { const m = mcq(p); m.options[1].text = m.options[2].text; }), /unique/));
  assert.ok(hasErr(broken(p => { const m = mcq(p); delete m.options.find(o => !o.correct).why; }), /needs a "why"/));
  assert.ok(hasErr(broken(p => { delete mcq(p).explain; }), /explain missing/));
  const open = (p) => p.items.find(i => i.kind === 'open');
  assert.ok(hasErr(broken(p => { open(p).points = 7; }), /not in the exam profile|sum to/));
  assert.ok(hasErr(broken(p => { open(p).rubric[0].pts = 5; }), /sum to/));
  assert.ok(hasErr(broken(p => { delete open(p).model; }), /model answer/));
  const card = (p) => p.items.find(i => i.kind === 'card');
  assert.ok(hasErr(broken(p => { delete card(p).back; }), /front and back/));
  assert.ok(hasErr(broken(p => { p.items.find(i => i.points && i.kind === 'card').points = ['one']; }), /at least 2/));
  const gen = (p) => p.items.find(i => i.kind === 'gen');
  assert.ok(hasErr(broken(p => { gen(p).generator = 'nope.nothing'; }), /not registered/));
  assert.ok(hasErr(broken(p => { gen(p).params = { min: 5000, max: 6000 }; }), /rejects params/));
  assert.ok(hasErr(broken(p => { p.items[0].src = []; }), /src/));
  assert.ok(hasErr(broken(p => { p.mocks[0].itemIds.push('DEMO101:nope'); }), /unknown item/));
  assert.ok(hasErr(broken(p => { p.items[0].back = 'a \u2014 b'; }), /dash/));
  assert.ok(hasErr(broken(p => { p.units[0].notes[0].md = 'x'.repeat(2.2 * 1024 * 1024); }), /limit 2 MB/));
});

test('import decisions follow 8.4', () => {
  const p = demoPack();
  assert.equal(importDecision(null, p).action, 'install');
  assert.equal(importDecision(p, { ...p, packVersion: 2 }).action, 'upgrade');
  assert.equal(importDecision(p, p).action, 'refuse');
  assert.equal(importDecision({ ...p, packVersion: 3 }, p).action, 'refuse');
});

test('index exposes items with their course and namespaced notes', () => {
  const idx = indexPacks([demoPack()]);
  assert.equal(idx.courses.get('DEMO101').title, 'Lighthouse Keeping Basics');
  assert.equal(idx.items.get('DEMO101:u1:card:why-lens').course, 'DEMO101');
  assert.ok(idx.notes.has('DEMO101#u1.n1'));
});

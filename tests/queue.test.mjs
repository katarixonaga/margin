import test from 'node:test';
import assert from 'node:assert/strict';
import { computeState } from '../js/core/engine.js';
import { computePlan, pausesFrom } from '../js/core/plan.js';
import { buildBlock } from '../js/core/queue.js';
import { demoPack, rec, settingsRec, session, ans } from './helpers.mjs';

const recsWith = (extra = [], pack = demoPack()) => [settingsRec({ startDate: '2027-01-01' }), rec('pack:DEMO101', 'pack', pack), rec('course:DEMO101', 'course', { order: 0, targetDate: '2027-03-06' }), ...extra];
const block = (recs, today, opts = {}) => { const st = computeState(recs, today); const plan = computePlan(st, pausesFrom(recs)); return { st, b: buildBlock(st, plan, opts) }; };

test('first block of a unit: pretest MCQ, then notes, then new items', () => {
  const { b } = block(recsWith(), '2027-01-04', { minutes: 30 });
  assert.equal(b.entries[0].pretest, true);
  assert.equal(b.entries[1].mode, 'note');
  assert.ok(b.entries.some(e => e.mode === 'new' && !e.pretest));
});

test('reserve and official items never appear in a block before their mock', () => {
  const { st, b } = block(recsWith(), '2027-01-04', { minutes: 300, studyDayIndex: 0 });
  for (const e of b.entries) { const it = st.items.get(e.ref); if (it) assert.equal(it.pool, 'drill', e.ref); }
});

test('due reviews come back and the review share is capped', () => {
  const p = demoPack();
  const answers = p.items.filter(i => i.pool === 'drill').map((i, k) => ans(i.id, '2027-01-04', 3, { k: i.kind, minute: k }));
  const { b } = block(recsWith([session('2027-01-04', answers)]), '2027-01-20', { minutes: 10, studyDayIndex: 1 });
  const reviews = b.entries.filter(e => e.seg === 'reviews');
  assert.ok(reviews.length > 0);
  assert.ok(b.segs.reviews <= 10 * 0.4 + 1);
});

test('minimum day is at most 10 answers', () => {
  const { b } = block(recsWith(), '2027-01-04', { kind: 'minimum' });
  assert.ok(b.entries.length > 0 && b.entries.filter(e => e.mode !== 'note').length <= 10);
});

test('a parallel course goes first in the block', () => {
  const math = demoPack();
  math.packId = math.course.code = 'DEMO202'; math.course.title = 'Second demo'; math.course.track = 'parallel';
  for (const it of math.items) it.id = it.id.replace('DEMO101', 'DEMO202');
  for (const m of math.mocks) m.itemIds = m.itemIds.map(x => x.replace('DEMO101', 'DEMO202'));
  const recs = [...recsWith(), rec('pack:DEMO202', 'pack', math), rec('course:DEMO202', 'course', { order: 1, targetDate: '2027-04-03' })];
  const { st, b } = block(recs, '2027-01-04', { minutes: 60 });
  const first = b.entries.find(e => st.items.get(e.ref));
  assert.equal(st.items.get(first.ref).course, 'DEMO202');
  assert.ok(b.entries.some(e => st.items.get(e.ref)?.course === 'DEMO101'));
});

test('a short first block on a drill day still has items (onboarding starts with 10 minutes)', () => {
  const { b } = block(recsWith(), '2027-01-04', { minutes: 10, studyDayIndex: 0 });
  assert.ok(b.entries.length >= 3, `got ${b.entries.length} entries`);
  assert.ok(!b.entries.some(e => e.seg === 'drill'), 'no 12-minute drill in a 10-minute block');
});

test('a passed or sat course gets no more reviews, in any kind of block', () => {
  const p = demoPack();
  const answers = p.items.filter(i => i.pool === 'drill').map((i, k) => ans(i.id, '2027-01-04', 3, { k: i.kind, minute: k }));
  for (const status of ['passed', 'sat']) {
    const recs = recsWith([session('2027-01-04', answers)]).map(r => r.id === 'course:DEMO101' ? { ...r, data: { ...r.data, status } } : r);
    for (const kind of ['block', 'minimum', 'extra']) {
      const { b } = block(recs, '2027-01-20', { kind, minutes: 20, course: 'DEMO101', studyDayIndex: 1 });
      assert.equal(b.entries.length, 0, `${status} ${kind}: ${b.entries.length} entries`);
    }
  }
});

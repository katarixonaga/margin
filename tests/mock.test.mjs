import test from 'node:test';
import assert from 'node:assert/strict';
import { computeState } from '../js/core/engine.js';
import { assembleMock, paperSize, mockSlots, scoreMock, remainingMs, usedMinutes, unmarked, PAUSE_MS } from '../js/core/mock.js';
import { computeGame, mockMarks } from '../js/core/game.js';
import { pausesFrom } from '../js/core/plan.js';
import { demoPack, rec, settingsRec } from './helpers.mjs';

const base = (pack = demoPack(), course = {}) => [settingsRec(), rec('pack:DEMO101', 'pack', pack), rec('course:DEMO101', 'course', { order: 0, targetDate: '2027-03-06', ...course })];

test('assembled mock follows the exam profile and prefers reserve items', () => {
  const pack = demoPack();
  const ids = assembleMock(pack, 'mock-a1', { seed: 7 });
  const items = ids.map(id => pack.items.find(i => i.id === id));
  const need = pack.course.examProfile.parts.reduce((a, p) => a + p.count, 0);
  assert.equal(ids.length, need);
  assert.equal(new Set(ids).size, ids.length, 'no duplicates');
  for (const p of pack.course.examProfile.parts) {
    const n = items.filter(i => i.kind === p.kind && (p.kind !== 'open' || i.points === p.points)).length;
    assert.equal(n, p.count, `${p.kind} ${p.points}`);
  }
  const reserve = pack.items.filter(i => i.pool === 'reserve');
  for (const r of reserve) assert.ok(ids.includes(r.id), `reserve ${r.id} used first`);
  assert.ok(!items.some(i => i.pool === 'official'), 'never official items in an assembled mock');
});

test('a second assembled mock does not reuse items from the first', () => {
  const pack = demoPack();
  const first = assembleMock(pack, 'mock-a1', { seed: 1 });
  const second = assembleMock(pack, 'mock-a2', { used: new Set(first), seed: 2 });
  assert.equal(second.length, paperSize(pack), 'always a full paper');
  // Every unused item that fits a part is taken before anything from the first sitting is reused.
  for (const p of pack.course.examProfile.parts) {
    const fits = (i) => i.kind === p.kind && (p.kind !== 'open' || i.points === p.points) && i.pool !== 'official';
    const freshFit = pack.items.filter(i => fits(i) && !first.includes(i.id)).map(i => i.id);
    const inSecond = second.filter(id => fits(pack.items.find(i => i.id === id)));
    const reused = inSecond.filter(id => first.includes(id)).length;
    assert.equal(reused, Math.max(0, p.count - freshFit.length), `${p.kind} ${p.points}`);
  }
});

test('official mock is the paper as listed; listed assembled mocks without items are assembled', () => {
  const pack = demoPack();
  assert.deepEqual(assembleMock(pack, 'mock-official'), pack.mocks[0].itemIds);
  pack.mocks.push({ id: 'mock-a1', title: 'Mock 1', source: 'assembled', itemIds: [] });
  assert.equal(assembleMock(pack, 'mock-a1', { seed: 3 }).length, paperSize(pack));
});

test('slots: two assembled plus the practice paper, due 21, 14 and 10 days before the exam', () => {
  const st = computeState(base(), '2027-01-10');
  const s = mockSlots(st, st.courseByCode.get('DEMO101'));
  assert.deepEqual(s.map(x => x.mockId), ['mock-a1', 'mock-a2', 'mock-official']);
  assert.deepEqual(s.map(x => x.due), ['2027-02-13', '2027-02-20', '2027-02-24']);
  const noOfficial = demoPack(); noOfficial.mocks = []; noOfficial.items = noOfficial.items.filter(i => i.pool !== 'official');
  const st2 = computeState(base(noOfficial), '2027-01-10');
  assert.deepEqual(mockSlots(st2, st2.courseByCode.get('DEMO101')).map(x => x.mockId), ['mock-a1', 'mock-a2', 'mock-a3']);
});

test('scoring: right MCQ full points, wrong or blank zero, open by ticked rubric', () => {
  const pack = demoPack();
  const byId = new Map(pack.items.map(i => [i.id, i]));
  const mcq = pack.items.find(i => i.kind === 'mcq');
  const mcq2 = pack.items.filter(i => i.kind === 'mcq')[1];
  const open = pack.items.find(i => i.kind === 'open');
  const right = mcq.options.find(o => o.correct).id;
  const wrong = mcq2.options.find(o => !o.correct).id;
  const sc = scoreMock(byId, [mcq.id, mcq2.id, open.id], [{ i: mcq.id, c: right }, { i: mcq2.id, c: wrong }, { i: open.id, txt: 'x', pts: [open.rubric[0].id] }]);
  assert.equal(sc.max, 3 + 3 + open.points);
  assert.equal(sc.total, 3 + open.rubric[0].pts);
  assert.equal(sc.rows.find(r => r.i === mcq.id).g, 3);
  assert.equal(sc.rows.find(r => r.i === mcq2.id).g, 1);
  assert.deepEqual(unmarked(byId, [open.id], [{ i: open.id, txt: 'x' }]), [open.id]);
  assert.deepEqual(unmarked(byId, [open.id], [{ i: open.id, marked: true }]), []);
});

test('the pause stops the clock for at most 5 minutes', () => {
  const m = { startMs: 0, pausedMs: 0, pausedAt: 10 * 60_000 };
  assert.equal(remainingMs(m, 90, 12 * 60_000), 80 * 60_000);
  assert.equal(remainingMs(m, 90, 30 * 60_000), 90 * 60_000 + PAUSE_MS - 30 * 60_000);
  assert.equal(usedMinutes({ startMs: 0, pausedMs: PAUSE_MS, submittedMs: 65 * 60_000 }, 90), 60);
});

test('official items stay out of the schedule and spoiler notes stay hidden until the paper is sat; voided mocks count for nothing', () => {
  const pack = demoPack();
  const off = pack.mocks[0].itemIds;
  const mock = (data) => rec(`mock:2027-02-20T10:00:00:test`, 'mock', { course: 'DEMO101', mockId: 'mock-official', start: '2027-02-20T10:00:00', startMs: 0, itemIds: off, answers: off.map(i => ({ i, g: 3 })), total: 20, max: 20, usedMin: 25, ...data }, '2027-02-20');
  const before = computeState(base(pack), '2027-02-21');
  assert.ok(off.every(id => !before.items.get(id).inSchedule));
  const voided = computeState([...base(pack), mock({ end: '2027-02-20T10:30:00', voided: true })], '2027-02-21');
  assert.ok(off.every(id => !voided.items.get(id).inSchedule));
  assert.equal(voided.mocks.length, 0);
  const running = computeState([...base(pack), mock({ end: null })], '2027-02-21');
  assert.equal(running.openMocks.length, 1);
  assert.equal(running.mocks.length, 0);
  const sat = computeState([...base(pack), mock({ end: '2027-02-20T10:30:00' })], '2027-02-21');
  assert.ok(off.every(id => sat.items.get(id).inSchedule && sat.items.get(id).seen));
  assert.ok(sat.sittings.has('DEMO101|mock-official'));
  assert.equal(Math.round(sat.days.get('2027-02-20').minutes), 25, 'writing time counts on the day');
  assert.equal(sat.courseByCode.get('DEMO101').mocks[0].pct, 1);
});

test('mock marks: 50 for sitting one, 100 at 70 % or more', () => {
  assert.equal(mockMarks({ total: 30, max: 90 }), 50);
  assert.equal(mockMarks({ total: 63, max: 90 }), 100);
  const pack = demoPack();
  const recs = [...base(pack), rec('mock:x', 'mock', { course: 'DEMO101', mockId: 'mock-a1', start: '2027-02-13T10:00:00', end: '2027-02-13T11:00:00', itemIds: [], answers: [], total: 18, max: 20, usedMin: 25 }, '2027-02-13')];
  assert.equal(computeGame(computeState(recs, '2027-02-14'), pausesFrom(recs)).byDay.get('2027-02-13'), 100);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { computeState, LEECH } from '../js/core/engine.js';
import { demoPack, rec, settingsRec, session, ans } from './helpers.mjs';
import { shuffle } from '../js/core/util.js';

const CARD = 'DEMO101:u1:card:why-lens';
const base = (pack = demoPack()) => [settingsRec(), rec('pack:DEMO101', 'pack', pack), rec('course:DEMO101', 'course', { order: 0, targetDate: '2027-03-06' })];

test('replay does not depend on record arrival order', () => {
  const recs = [...base(),
    session('2027-01-04', [ans(CARD, '2027-01-04', 3)]),
    session('2027-01-07', [ans(CARD, '2027-01-07', 3)]),
    session('2027-01-15', [ans(CARD, '2027-01-15', 1)])];
  const a = computeState(recs, '2027-01-20').items.get(CARD);
  const b = computeState(shuffle(recs, 42), '2027-01-20').items.get(CARD);
  assert.equal(a.S, b.S); assert.equal(a.due, b.due); assert.equal(a.lapses, 1);
});

test('only the first answer per item per day counts; relearn answers never count', () => {
  const one = computeState([...base(), session('2027-01-04', [ans(CARD, '2027-01-04', 3)])], '2027-01-05').items.get(CARD);
  const many = computeState([...base(), session('2027-01-04', [ans(CARD, '2027-01-04', 3), ans(CARD, '2027-01-04', 1, { minute: 5 }), ans(CARD, '2027-01-04', 1, { minute: 9, mode: 'relearn' })])], '2027-01-05').items.get(CARD);
  assert.equal(one.S, many.S); assert.equal(many.reps, 1);
});

test('rev bump restarts scheduling but keeps history; removed items are retired', () => {
  const p = demoPack();
  p.items.find(i => i.id === CARD).rev = 2;
  p.items = p.items.filter(i => i.id !== 'DEMO101:u1:card:lens-sizes');
  const st = computeState([...base(p), session('2027-01-04', [ans(CARD, '2027-01-04', 3), ans('DEMO101:u1:card:lens-sizes', '2027-01-04', 3)])], '2027-01-05');
  assert.equal(st.items.get(CARD).seen, false);
  assert.ok(st.sessions[0].answers.some(a => a.i === CARD));
  assert.deepEqual(st.retired, ['DEMO101:u1:card:lens-sizes']);
});

test('leech after 4 lapses or 3 lapses within 14 days, remediation re-enters as new', () => {
  const days = ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-10'];
  const grades = [3, 1, 1, 1];
  const recs = [...base(), ...days.map((d, k) => session(d, [ans(CARD, d, grades[k])]))];
  const st = computeState(recs, '2027-01-11');
  assert.equal(LEECH.lapsesInWindow, 3);
  assert.equal(st.items.get(CARD).leech, true);
  const fixed = computeState([...recs, rec(`err:${CARD}`, 'err', { errorType: 'confused', note: 'x', remediatedAt: '2027-01-10T23:00:00' })], '2027-01-11');
  assert.equal(fixed.items.get(CARD).leech, false);
  assert.equal(fixed.items.get(CARD).seen, false);
});

test('due dates are capped before the exam', () => {
  const recs = [...base(), session('2027-01-04', [ans(CARD, '2027-01-04', 3)])];
  let d = '2027-01-04', checked = 0;
  while (d < '2027-03-03') {   // exam 2027-03-06: while more than 3 days remain, due is at most exam - 2
    const st = computeState(recs, d).items.get(CARD);
    assert.ok(st.due <= '2027-03-04', st.due);
    d = st.due; recs.push(session(d, [ans(CARD, d, 3)])); checked++;
  }
  assert.ok(checked >= 3, String(checked));
});

test('reserve and official items stay out of the schedule until their mock', () => {
  const st = computeState(base(), '2027-01-04');
  assert.equal(st.items.get('DEMO101:u1:mcq:why-lens:m1').inSchedule, false);
  assert.equal(st.items.get('DEMO101:u1:mcq:official:p1').inSchedule, false);
  assert.equal(st.items.get(CARD).inSchedule, true);
});

test('coverage gate flips at 95 % and spoiler notes stay hidden until the official mock', () => {
  const p = demoPack();
  const drill = p.items.filter(i => i.pool === 'drill');
  const st0 = computeState(base(), '2027-01-10');
  assert.equal(st0.courseByCode.get('DEMO101').gates.coverage, false);
  assert.ok(!st0.courseByCode.get('DEMO101').unitStats[1].notes.some(n => n.spoilerFor));
  const answers = drill.map((i, k) => ans(i.id, '2027-01-04', 3, { k: i.kind, minute: k }));
  const st1 = computeState([...base(), session('2027-01-04', answers)], '2027-01-10');
  assert.equal(st1.courseByCode.get('DEMO101').gates.coverage, true);
  const mock = rec('mock:2027-01-09T12:00:00', 'mock', { course: 'DEMO101', mockId: 'mock-official', start: '2027-01-09T12:00:00', end: '2027-01-09T12:25:00', itemIds: p.mocks[0].itemIds, answers: [], total: 20, max: 22, voided: false });
  const st2 = computeState([...base(), mock], '2027-01-10');
  assert.ok(st2.courseByCode.get('DEMO101').unitStats[1].notes.some(n => n.spoilerFor));
  assert.equal(st2.items.get('DEMO101:u1:mcq:official:p1').inSchedule, true);
});

test('day minutes are active time, capped per kind', () => {
  const st = computeState([...base(), session('2027-01-04', [ans(CARD, '2027-01-04', 3, { ms: 60_000 }), ans('DEMO101:u1:card:daily-round', '2027-01-04', 3, { ms: 10 * 60_000 })])], '2027-01-04');
  assert.equal(st.days.get('2027-01-04').minutes, 3);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { computeState } from '../js/core/engine.js';
import { computePlan, pausesFrom, weekPlanned, avgStudyDay, proposeOrder, proposeDates, replanOptions, capacityBetween } from '../js/core/plan.js';
import { demoPack, rec, settingsRec, session, ans } from './helpers.mjs';
import { daysBetween } from '../js/core/util.js';

const recsWith = (s = {}, extra = []) => [settingsRec(s), rec('pack:DEMO101', 'pack', demoPack()), rec('course:DEMO101', 'course', { order: 0, targetDate: '2027-06-19' }), ...extra];
const planAt = (recs, today) => { const st = computeState(recs, today); return computePlan(st, pausesFrom(recs)); };

test('the arithmetic of 6.2: 4 x 90 + 120 at 0.8 is 6.4 h per week, about 77 min per study day', () => {
  const s = settingsRec().data;
  assert.equal(weekPlanned(s), 384);
  assert.ok(Math.abs(avgStudyDay(s) - 76.8) < 1e-9);
});

test('a fully skipped planned day lowers the margin by exactly 1 (uniform rhythm)', () => {
  const recs = recsWith({ weekMinutes: [60, 60, 60, 60, 60, 60, 60], startDate: '2027-01-01' });
  const a = planAt(recs, '2027-01-04').margin;
  const b = planAt(recs, '2027-01-05').margin;
  assert.ok(Math.abs((a - b) - 1) < 1e-6, `${a} ${b}`);
});

test('extra study raises the margin, a pause week removes 5 study days of capacity', () => {
  const recs = recsWith({ startDate: '2027-01-01' });
  const before = planAt(recs, '2027-01-04');
  const pauses = pausesFrom([rec('pause:2027-02-01', 'pause', {})]);
  const s = settingsRec({ startDate: '2027-01-01' }).data;
  const lost = capacityBetween(s, '2027-01-04', '2027-06-30', { weeks: new Set(), days: new Set() }) - capacityBetween(s, '2027-01-04', '2027-06-30', pauses);
  assert.ok(Math.abs(lost / avgStudyDay(s) - 5) < 1e-9);
  const CARD = 'DEMO101:u1:card:why-lens';
  const after = planAt([...recs, session('2027-01-04', [ans(CARD, '2027-01-04', 3)])], '2027-01-04');
  assert.ok(after.margin > before.margin);
});

test('order proposal: lowest effort first, highest risk second, lowest risk last', () => {
  const list = [
    { code: 'BI', risk: 'low', estHours: 16 }, { code: 'DB', risk: 'medium', estHours: 32 },
    { code: 'MATH', risk: 'high', estHours: 55, parallel: true }, { code: 'NW', risk: 'low', estHours: 18 },
    { code: 'DL', risk: 'medium', estHours: 30 },
  ];
  assert.deepEqual(proposeOrder(list), ['NW', 'MATH', 'DL', 'DB', 'BI']);
});

test('date proposal: no two exams within 7 days, the spec plan fits before the deadline', () => {
  const s = settingsRec({ startDate: '2026-12-21' }).data;
  const list = [
    { code: 'NW', minutes: 18 * 60 }, { code: 'MATH', minutes: 55 * 60, parallel: true },
    { code: 'DL', minutes: 30 * 60 }, { code: 'DB', minutes: 32 * 60 }, { code: 'BI', minutes: 16 * 60 },
  ];
  const d = proposeDates(list, s, '2026-12-21');
  const dates = [...d.values()].map(x => x.date).sort();
  for (let i = 1; i < dates.length; i++) assert.ok(daysBetween(dates[i - 1], dates[i]) >= 7, dates.join(' '));
  assert.ok([...d.values()].every(x => x.fits), JSON.stringify([...d]));
  assert.ok(d.get('NW').date < d.get('MATH').date);
});

test('replan options compute for a course behind', () => {
  const recs = recsWith({ startDate: '2027-01-01', weekMinutes: [10, 0, 0, 0, 0, 0, 0] }, []);
  recs[2] = rec('course:DEMO101', 'course', { order: 0, targetDate: '2027-01-16' });
  const st = computeState(recs, '2027-01-04');
  const plan = computePlan(st, pausesFrom(recs));
  const c = plan.byCode.get('DEMO101');
  assert.ok(['behind', 'critical'].includes(c.status), c.status);
  const opts = replanOptions(st, plan, pausesFrom(recs), 'DEMO101');
  assert.deepEqual(opts.map(o => o.id), ['minutes', 'weekday', 'move']);
  assert.ok(opts[0].perDay > 0);
});

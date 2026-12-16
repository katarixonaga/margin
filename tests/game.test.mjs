import test from 'node:test';
import assert from 'node:assert/strict';
import { computeState } from '../js/core/engine.js';
import { pausesFrom } from '../js/core/plan.js';
import { answerMarks, levelOf, computeGame } from '../js/core/game.js';
import { demoPack, rec, settingsRec, session, ans } from './helpers.mjs';

// 2027-01-04 is a Monday. Planned days: Mon to Thu 90 min, Sat 120 min; Fri and Sun are rest days.
const dayOf = (date, n = 50) => session(date, Array.from({ length: n }, (_, k) => ans(`DEMO101:x${date}:${k}`, date, 3, { k: 'card', minute: k % 59, ms: 120000 })), { done: true });
const recsFor = (dates, extra = []) => [settingsRec(), rec('pack:DEMO101', 'pack', demoPack()), rec('course:DEMO101', 'course', { order: 0 }), ...dates.map(d => dayOf(d)), ...extra];
const game = (recs, today) => computeGame(computeState(recs, today), pausesFrom(recs));

test('marks per answer follow the spec, relearn and notes earn nothing, extra practice earns 20 %', () => {
  assert.equal(answerMarks({ k: 'card', g: 3 }), 2);
  assert.equal(answerMarks({ k: 'card', g: 1 }), 1);
  assert.equal(answerMarks({ k: 'mcq', g: 2 }), 3);
  assert.equal(answerMarks({ k: 'gen', g: 1 }), 2);
  assert.equal(answerMarks({ k: 'open', g: 2, score: 0.75 }, { points: 8 }), 6);
  assert.equal(answerMarks({ k: 'open', g: 1, score: 0 }, { points: 8 }), 2);
  assert.equal(answerMarks({ k: 'card', g: 3, mode: 'relearn' }), 0);
  assert.equal(answerMarks({ k: 'note', mode: 'note' }), 0);
  assert.equal(answerMarks({ k: 'mcq', g: 3 }, null, true), 1);
});

test('level never needs more than the formula and starts at 1', () => {
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(59).level, 1);
  assert.equal(levelOf(60).level, 2);
  assert.equal(levelOf(240).level, 3);
  assert.ok(levelOf(100).progress > 0 && levelOf(100).progress < 1);
});

test('a full week: chain over the rest day, day stamps, one clean week, marks add up', () => {
  const g = game(recsFor(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-09']), '2027-01-11');
  assert.equal(g.bestChain, 5);
  assert.equal(g.cleanWeeks, 1);
  assert.equal(g.dayDone, 5);
  assert.equal(g.marks, 5 * (50 * 2 + 20) + 60);
  assert.equal(g.studyDays, 5);
  assert.equal(g.stamps.get('2027-01-08'), 'rest');
});

test('a missed planned day breaks the chain and the clean week, today never breaks it', () => {
  const g = game(recsFor(['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-09']), '2027-01-11');
  assert.equal(g.bestChain, 2);
  assert.equal(g.cleanWeeks, 0);
  assert.equal(g.stamps.get('2027-01-06'), 'missed');
  const open = game(recsFor(['2027-01-04']), '2027-01-05');
  assert.equal(open.chain, 1, 'Tuesday is still open, so the chain holds');
});

test('a pause week freezes the chain instead of breaking it', () => {
  const recs = recsFor(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-09', '2027-01-18'], [rec('pause:2027-01-11', 'pause', {}, '2027-01-11')]);
  const g = game(recs, '2027-01-19');
  assert.equal(g.chain, 6);
});

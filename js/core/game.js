// Game layer (spec 7.1), derived from answers and the plan on every render. Nothing is stored, so
// it can never disagree with the data and needs no migration.
//
// Marks reward retrieval, including errors: card 2 or 1, MCQ 3 or 1, exercise 5 or 2, open question
// the rubric points earned (at least 2). Extra practice earns 20 %. Day done +20, clean week +60.
// Level = floor(sqrt(marks / 60)) + 1. Answer marks never go away; day and week bonuses follow the current plan. Rest days and pause weeks never break the chain.

import { addDays, mondayOf, isoDate } from './util.js';
import { dayStatus, plannedMinutes } from './plan.js';

const BASE = { card: [2, 1], mcq: [3, 1], gen: [5, 2] };
export const DAY_DONE_MARKS = 20;
export const CLEAN_WEEK_MARKS = 60;
const TITLES = ['Starter', 'Regular', 'Steady', 'Practised', 'Seasoned', 'Expert', 'Master', 'Grandmaster'];

/** Marks for one answer. `item` is the pack item (needed for open-question points). */
export function answerMarks(a, item, extra = false) {
  if (!a || !a.g || a.mode === 'relearn' || a.mode === 'skip' || a.mode === 'mock' || a.k === 'note' || a.k === 'skip') return 0;
  let m;
  if (a.k === 'open') m = Math.max(2, Math.round((a.score || 0) * (item?.points || 0)));
  else { const b = BASE[a.k]; if (!b) return 0; m = a.g >= 2 ? b[0] : b[1]; }
  return extra ? Math.max(1, Math.round(m * 0.2)) : m;
}

/** Marks for a finished, non-voided mock sitting. */
export function mockMarks(m) { return m && m.max ? (m.total / m.max >= 0.7 ? 100 : 50) : 0; }

export function levelOf(marks) {
  const level = Math.floor(Math.sqrt(Math.max(0, marks) / 60)) + 1;
  const floor = 60 * (level - 1) ** 2, next = 60 * level ** 2;
  return { level, title: TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 5))], floor, next, progress: (marks - floor) / (next - floor) };
}

/** Marks earned in one session (for the end-of-block screen). */
export function sessionMarks(state, sess) {
  const extra = sess.kind === 'extra';
  return (sess.answers || []).reduce((a, x) => a + answerMarks(x, state.idx.items.get(x.i), extra), 0);
}

const MILESTONES = [
  ['recalled', 'answers recalled', [25, 100, 250, 500, 1000, 2500, 5000]],
  ['studyDays', 'study days', [3, 10, 25, 50, 100, 150]],
  ['unitsSolid', 'units solid', [1, 3, 6, 12, 24]],
  ['cleanWeeks', 'clean weeks', [1, 4, 8, 16, 26]],
];

/**
 * Everything the game shows: marks, level, chain, week stamps, records, milestones.
 * @param state from computeState   @param pauses from pausesFrom
 */
export function computeGame(state, pauses) {
  const s = state.settings, today = state.today;
  // 1. Marks per day from answers.
  const byDay = new Map();
  let recalled = 0, graded = 0;
  const bestBlock = { share: 0, n: 0 };
  for (const sess of state.sessions) {
    const extra = sess.kind === 'extra';
    let r = 0, g = 0;
    for (const a of sess.answers || []) {
      const m = answerMarks(a, state.idx.items.get(a.i), extra);
      if (!m) continue;
      const d = isoDate(a.t);
      byDay.set(d, (byDay.get(d) || 0) + m);
      g++; if (a.g >= 2) r++;
    }
    recalled += r; graded += g;
    if (g >= 10 && r / g > bestBlock.share) Object.assign(bestBlock, { share: r / g, n: g });
  }
  // Mocks: completing one is the uncomfortable full rehearsal, +50; at 70 % or more, +100 (spec 7.1).
  for (const m of state.mocks || []) {
    const d = (m.end || m.start || '').slice(0, 10); if (!d) continue;
    byDay.set(d, (byDay.get(d) || 0) + mockMarks(m));
  }
  // 2. Walk the days from the first study or the start date: stamps, chain, clean weeks.
  const first = [s.startDate, ...state.days.keys()].filter(Boolean).sort()[0] || today;
  const stamps = new Map();            // date -> 'done' | 'part' | 'missed' | 'rest' | 'paused' | 'extra'
  let chain = 0, bestChain = 0, studyDays = 0, cleanWeeks = 0, dayDone = 0;
  let mostAnswers = 0, mostMinutes = 0;
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const st = dayStatus(state, d, pauses);
    const day = state.days.get(d);
    if (day && (day.minutes >= 5 || day.answers >= 10)) studyDays++;
    mostAnswers = Math.max(mostAnswers, day?.answers || 0);
    mostMinutes = Math.max(mostMinutes, day?.minutes || 0);
    stamps.set(d, st.status);
    if (st.status === 'done') { dayDone++; byDay.set(d, (byDay.get(d) || 0) + DAY_DONE_MARKS); }
    const planned = st.planned > 0 && !['grace', 'paused', 'rest'].includes(st.status);
    if (planned) {
      if (st.minimum || st.status === 'done') { chain++; bestChain = Math.max(bestChain, chain); }
      else if (d < today) chain = 0;          // today is still open
    } else if (st.minimum) { chain++; bestChain = Math.max(bestChain, chain); }   // a study day on a rest day counts too
    // A week is judged on its Sunday (or today, never: an open week cannot be clean yet).
    if (new Date(d + 'T12:00:00').getDay() === 0 && d < today) {
      const mon = mondayOf(d);
      let plannedMin = 0, doneMin = 0, ok = true, any = false;
      for (let i = 0; i < 7; i++) {
        const x = addDays(mon, i), p = plannedMinutes(s, x, pauses);
        if (p <= 0) continue;
        any = true; plannedMin += p; doneMin += state.days.get(x)?.minutes || 0;
        const sx = stamps.get(x);
        if (!(sx === 'done' || sx === 'part')) ok = false;
      }
      if (any && ok && doneMin >= 0.8 * plannedMin) { cleanWeeks++; byDay.set(d, (byDay.get(d) || 0) + CLEAN_WEEK_MARKS); }
    }
  }
  const marks = [...byDay.values()].reduce((a, b) => a + b, 0);
  const unitsSolid = state.courses.reduce((a, c) => a + c.unitStats.filter(u => u.seen && u.mastery >= 0.75).length, 0);
  const values = { recalled, studyDays, unitsSolid, cleanWeeks };
  const milestones = MILESTONES.map(([id, label, steps]) => {
    const v = values[id], target = steps.find(t => t > v) ?? null, prev = [...steps].reverse().find(t => t <= v) ?? 0;
    return { id, label, value: v, target, reached: prev, progress: target ? (v - prev) / (target - prev) : 1 };
  });
  const next = milestones.filter(m => m.target).sort((a, b) => b.progress - a.progress)[0] || null;
  return {
    marks, today: byDay.get(today) || 0, byDay, level: levelOf(marks),
    chain, bestChain, studyDays, cleanWeeks, dayDone, stamps,
    records: { bestChain, mostAnswers, mostMinutes: Math.round(mostMinutes), bestBlock: bestBlock.n ? Math.round(bestBlock.share * 100) : null, recalled, graded },
    milestones, next,
  };
}

/** Mastery step of a unit for the mastery map: 0 untouched, 1 seen, 2 familiar, 3 solid, 4 mastered. */
export function masteryStep(u) {
  if (!u.seen) return 0;
  return u.mastery >= 0.9 ? 4 : u.mastery >= 0.75 ? 3 : u.mastery >= 0.4 ? 2 : 1;
}
export const STEP_WORDS = ['untouched', 'started', 'building', 'solid', 'exam-ready'];

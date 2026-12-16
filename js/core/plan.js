// Planning engine (spec 6): capacity, remaining work, margin, per-course status, order and
// date proposals, replan options. A pure function of state, pauses and today.

import { UNIT_COST, MOCK_MINUTES, MOCKS_PER_COURSE, CONTENT_LEAD_DAYS, PARALLEL_SHARE, MIN_DAY, DAY_DONE_SHARE } from './defaults.js';
import { review, interval } from './fsrs.js';
import { addDays, daysBetween, weekday, mondayOf, nextSaturday, clamp } from './util.js';
import { isActive, exposure } from './engine.js';

/** Pause weeks (Mondays) and single day-offs from records. */
export function pausesFrom(records) {
  const weeks = new Set(), days = new Set();
  for (const r of records) {
    if (r.deleted || r.type !== 'pause') continue;
    if (r.id.startsWith('pause:')) weeks.add(r.id.slice(6));
    else if (r.id.startsWith('dayoff:')) days.add(r.id.slice(7));
  }
  return { weeks, days };
}

export function isPaused(date, pauses) {
  return pauses.weeks.has(mondayOf(date)) || pauses.days.has(date);
}

/** Planned minutes for one date (nominal x plan factor), 0 on rest, pause, before start, after deadline. */
export function plannedMinutes(s, date, pauses) {
  if (s.startDate && date < s.startDate) return 0;
  if (s.deadline && date > s.deadline) return 0;
  if (pauses && isPaused(date, pauses)) return 0;
  const nominal = Number(s.weekMinutes?.[weekday(date)]) || 0;
  return nominal * (s.planFactor || 0.8);
}

export function weekPlanned(s) {
  return (s.weekMinutes || []).reduce((a, m) => a + (Number(m) || 0), 0) * (s.planFactor || 0.8);
}

/** Average planned minutes per study day of a normal week. */
export function avgStudyDay(s) {
  const days = (s.weekMinutes || []).filter(m => Number(m) > 0).length;
  return days ? weekPlanned(s) / days : 0;
}

/** Sum of planned minutes from `from` to `to` inclusive, with today's done minutes taken off. */
export function capacityBetween(s, from, to, pauses, doneToday = 0, today = from) {
  let cap = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const m = plannedMinutes(s, d, pauses);
    cap += d === today ? Math.max(0, m - doneToday) : m;
  }
  return cap;
}

export function studyDaysBetween(s, from, to, pauses) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (plannedMinutes(s, d, pauses) > 0) n++;
  return n;
}

/** Expected review minutes for a seen item until its exam, simulating good answers. */
function reviewMinutesUntil(item, exam, s, minutesPerExposure) {
  if (!item.seen || !exam) return 0;
  let st = { S: item.S, D: item.D }, d = item.last, n = 0;
  for (let k = 0; k < 30; k++) {
    let ivl = interval(st.S, s.desiredRetention || 0.9);
    const toExam = daysBetween(d, exam);
    if (toExam > 3) ivl = Math.min(ivl, Math.max(1, toExam - 2));
    const next = addDays(d, ivl);
    if (next >= exam) break;
    n++;
    st = review(st, 3, ivl);
    d = next;
  }
  return n * minutesPerExposure;
}

/** Remaining planned minutes for one course (spec 6.4). */
export function courseRemaining(state, c, deadline) {
  if (!isActive(c)) return 0;
  const exam = c.examDate || deadline;
  const pack = c.pack;
  const cost = { ...UNIT_COST, ...(pack.course.unitCost || {}) };
  let newMin = 0, revMin = 0, lifetime = 0;
  for (const it of pack.items) {
    if (it.pool !== 'drill') continue;
    const life = it.kind === 'gen' ? (cost.gen || 4) * 20 : (cost[it.kind] || 0);
    lifetime += life;
    const st = state.items.get(it.id);
    if (!st?.seen) newMin += life;
    else {
      // Never more than the lifetime cost minus the first exposure, so answering an item always
      // lowers the remaining work by at least the time it took.
      const e = exposure(state, it.kind, it);
      const cap = Math.max(0, it.kind === 'gen' ? life - e : life - e);
      revMin += Math.min(cap, reviewMinutesUntil(st, exam, state.settings, e));
    }
  }
  // A mock costs the sitting plus marking and review: 150 min for a 90 minute paper, scaled by length.
  const mockMin = MOCK_MINUTES * ((pack.course.examProfile?.minutes || 90) / 90);
  const mocksPlanned = pack.course.mockCount ?? MOCKS_PER_COURSE;
  const mocksLeft = Math.max(0, mocksPlanned - (c.mocks?.length || 0));
  const estHours = c.estHoursOverride ?? pack.course.estHours ?? 0;
  const other = Math.max(0, estHours * 60 - lifetime - mocksPlanned * mockMin) * (1 - (c.coverage || 0));
  return newMin + revMin + mocksLeft * mockMin + other;
}

/** Day status for the week strip and the game. */
export function dayStatus(state, date, pauses) {
  const s = state.settings;
  const planned = plannedMinutes(s, date, pauses);
  const done = state.days.get(date) || { minutes: 0, answers: 0 };
  const blockDone = state.sessions.some(x => x.done && x.kind === 'block' && (x.start || '').slice(0, 10) === date);
  const minimum = done.minutes >= MIN_DAY.minutes || done.answers >= MIN_DAY.answers;
  let status;
  if (s.startDate && date < s.startDate) status = done.minutes > 0 ? 'extra' : 'grace';
  else if (isPaused(date, pauses)) status = 'paused';
  else if (planned <= 0) status = done.minutes > 0 ? 'extra' : 'rest';
  else if (blockDone || done.minutes >= DAY_DONE_SHARE * planned) status = 'done';
  else if (date > state.today) status = 'future';
  else if (minimum) status = 'part';
  else if (date === state.today) status = 'today';
  else if ((s.trackingFrom && date < s.trackingFrom) || (s.startDate && date < s.startDate)) status = 'grace';
  else status = 'missed';
  return { date, planned, minutes: done.minutes, answers: done.answers, status, minimum, blockDone };
}

/**
 * The whole plan for today.
 * Returns { margin, capacity, remaining, avgDay, courses: [...], today: {...}, week: [...] }.
 */
export function computePlan(state, pauses) {
  const s = state.settings, today = state.today;
  const deadline = s.deadline || addDays(today, 180);
  const doneToday = state.days.get(today)?.minutes || 0;
  const avgDay = avgStudyDay(s) || 1;
  const active = state.courses.filter(c => isActive(c));

  const rem = new Map(active.map(c => [c.code, courseRemaining(state, c, deadline)]));
  const remaining = [...rem.values()].reduce((a, b) => a + b, 0);
  const capacity = capacityBetween(s, today, deadline, pauses, doneToday, today);
  const unusedPauseWeeks = Math.max(0, (s.pauseWeeksAllowed || 0) - pauses.weeks.size);
  const pauseCost = unusedPauseWeeks * weekPlanned(s);
  const margin = (capacity - remaining - pauseCost) / avgDay;

  // Per course: cumulative need up to its exam against capacity up to the day before it.
  const dated = active.map(c => ({ c, exam: c.examDate || deadline })).sort((a, b) => a.exam.localeCompare(b.exam) || a.c.order - b.c.order);
  const courses = dated.map(({ c, exam }) => {
    const until = addDays(exam, -1);
    const capUntil = capacityBetween(s, today, until, pauses, doneToday, today);
    let need = 0;
    for (const o of dated) {
      const r = rem.get(o.c.code) || 0;
      if (o.exam <= exam) need += r;
      else if (o.c.parallel) {
        const capO = capacityBetween(s, today, addDays(o.exam, -1), pauses, doneToday, today) || 1;
        need += r * clamp(capUntil / capO, 0, 1);
      }
    }
    const buffer = (capUntil - need) / avgDay;
    const days = studyDaysBetween(s, today, until, pauses) || 1;
    const contentBy = addDays(exam, -CONTENT_LEAD_DAYS);
    const newDays = contentBy >= today ? (studyDaysBetween(s, today, contentBy, pauses) || 1) : 1;
    const status = buffer >= 3 ? 'ahead' : buffer >= 0 ? 'ontrack' : buffer > -5 ? 'behind' : 'critical';
    const testsDue = addDays(exam, -10);
    return {
      code: c.code, title: c.title, exam, examIsTarget: !c.booked, remaining: rem.get(c.code) || 0,
      needPerDay: (rem.get(c.code) || 0) / days, buffer, status, contentBy,
      newPerDay: Math.ceil((c.newLeft || 0) / newDays), daysToExam: daysBetween(today, exam),
      testsDue, testsPassed: c.testsPassed, parallel: c.parallel,
    };
  });

  const monday = mondayOf(today);
  const week = [...Array(7)].map((_, i) => dayStatus(state, addDays(monday, i), pauses));
  const todayStatus = dayStatus(state, today, pauses);
  return {
    deadline, margin, capacity, remaining, avgDay, pauseCost, unusedPauseWeeks,
    courses, byCode: new Map(courses.map(x => [x.code, x])),
    today: todayStatus, week,
    weekMinutes: week.reduce((a, d) => a + d.minutes, 0), weekPlanned: week.reduce((a, d) => a + d.planned, 0),
  };
}

/** Course order rule (spec 6.3 and 12.1): lowest effort first, highest risk second (parallel), lowest risk last. */
export function proposeOrder(list) {
  const rank = { low: 0, medium: 1, high: 2 };
  const effort = (c) => c.estHours || 0;
  const rest = list.slice();
  const out = [];
  const risky = rest.filter(c => c.parallel || c.risk === 'high').sort((a, b) => rank[b.risk] - rank[a.risk] || effort(b) - effort(a))[0];
  if (risky) rest.splice(rest.indexOf(risky), 1);
  let last = null;
  if (rest.length > 1) {
    last = rest.slice().sort((a, b) => rank[a.risk] - rank[b.risk] || effort(a) - effort(b))[0];
    rest.splice(rest.indexOf(last), 1);
  }
  rest.sort((a, b) => effort(a) - effort(b) || rank[a.risk] - rank[b.risk]);
  if (rest.length) out.push(rest.shift());
  if (risky) out.push(risky);
  out.push(...rest);
  if (last) out.push(last);
  return out.map(c => c.code);
}

/**
 * Propose exam dates by walking planned days: the parallel course takes PARALLEL_SHARE of every
 * block, the rest goes to the sequential courses in order. Exams land on the first Saturday after
 * the work is done, at least 7 days apart. Returns Map code -> { date, fits }.
 */
export function proposeDates(list, s, from, pauses = { weeks: new Set(), days: new Set() }) {
  const deadline = s.deadline || addDays(from, 180);
  const left = new Map(list.map(c => [c.code, Math.max(1, c.minutes)]));
  const par = list.find(c => c.parallel);
  const seq = list.filter(c => !c.parallel);
  const out = new Map();
  const taken = [];
  const place = (code, doneDate) => {
    let d = nextSaturday(addDays(doneDate, 1));
    while (taken.some(t => Math.abs(daysBetween(t, d)) < 7)) d = addDays(d, 7);
    const fits = d <= deadline;
    taken.push(d);
    out.set(code, { date: fits ? d : deadline, fits });
  };
  let si = 0;
  for (let d = from; (si < seq.length || (par && !out.has(par.code))) && d <= addDays(deadline, 400); d = addDays(d, 1)) {
    let m = plannedMinutes({ ...s, deadline: null }, d, pauses);
    if (m <= 0) continue;
    if (par && !out.has(par.code)) {
      const share = si < seq.length ? m * PARALLEL_SHARE : m;
      const r = left.get(par.code) - share;
      left.set(par.code, r);
      m -= share;
      if (r <= 0) { place(par.code, d); m += -r; }
    }
    while (m > 0 && si < seq.length) {
      const c = seq[si];
      const r = left.get(c.code) - m;
      if (r > 0) { left.set(c.code, r); m = 0; }
      else { m = -r; left.set(c.code, 0); place(c.code, d); si++; }
    }
  }
  return out;
}

/** The three replan options of spec 6.5 for a course in deficit. */
export function replanOptions(state, plan, pauses, code) {
  const s = state.settings;
  const c = plan.byCode.get(code);
  if (!c) return [];
  const deficitMin = Math.max(0, -c.buffer) * plan.avgDay;
  const days = studyDaysBetween(s, state.today, addDays(c.exam, -1), pauses) || 1;
  const opts = [{ id: 'minutes', label: `Add ${Math.ceil(deficitMin / days)} min on each of the ${days} study days before the exam`, perDay: Math.ceil(deficitMin / days) }];
  const restDay = (s.weekMinutes || []).findIndex(m => !(Number(m) > 0));
  if (restDay >= 0) {
    const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const nominal = Math.round(plan.avgDay / (s.planFactor || 0.8));
    const weeks = Math.max(1, Math.floor(daysBetween(state.today, c.exam) / 7));
    const gain = (weeks * nominal * (s.planFactor || 0.8)) / plan.avgDay;
    opts.push({ id: 'weekday', label: `Study ${nominal} min on ${names[restDay]}s too: about ${Math.round(gain)} days gained`, weekday: restDay, minutes: nominal });
  }
  const course = state.courseByCode.get(code);
  if (!course?.booked) opts.push({ id: 'move', label: `Move the target to ${addDays(c.exam, 7)}: gives this course about ${Math.round(weekPlanned(s) / plan.avgDay)} more study days and moves later exams with it`, date: addDays(c.exam, 7) });
  return opts;
}

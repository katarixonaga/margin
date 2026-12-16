// Block builder (spec 5.3). Deterministic for a given state, plan and date, so a block started on
// the phone continues on the PC: the queue is stored in the session record at start.

import { exposure, isActive } from './engine.js';
import { PARALLEL_SHARE, MIN_DAY } from './defaults.js';
import { hashStr, shuffle } from './util.js';

const REVIEW_SHARE = 0.4;
const DRILL_MIN = 12;

/** A note is part of new material until it has been read once. */
function unitNewMaterial(state, c, unit, budget, newCount, used) {
  const out = [];
  let cost = 0, count = 0;
  const unseen = [...state.items.values()].filter(x => x.course === c.code && x.unit === unit.id && x.pool === 'drill' && !x.seen && !x.leech && !used.has(x.id));
  const anyUnitSeen = [...state.items.values()].some(x => x.course === c.code && x.unit === unit.id && x.seen) || unit.notes.some(n => state.notesSeen.has(n.key));
  const item = (id) => state.idx.items.get(id);
  // Pretest: one unseen MCQ before the first notes of a unit.
  if (!anyUnitSeen) {
    const pre = unseen.find(x => x.kind === 'mcq');
    if (pre) { out.push({ ref: pre.id, mode: 'new', seg: 'new', pretest: true }); cost += exposure(state, 'mcq'); count++; used.add(pre.id); }
  }
  for (const n of unit.notes) {
    if (state.notesSeen.has(n.key) || used.has(n.key)) continue;
    if (cost >= budget) break;
    out.push({ ref: n.key, mode: 'note', seg: 'new' }); cost += exposure(state, 'note'); used.add(n.key);
  }
  // New items of the unit: cards and MCQs alternated, gen first in parallel tracks.
  const cards = unseen.filter(x => x.kind === 'card' && !used.has(x.id));
  const mcqs = unseen.filter(x => x.kind === 'mcq' && !used.has(x.id));
  const gens = unseen.filter(x => x.kind === 'gen' && !used.has(x.id));
  const seq = [...gens];
  for (let i = 0; i < Math.max(cards.length, mcqs.length); i++) { if (cards[i]) seq.push(cards[i]); if (mcqs[i]) seq.push(mcqs[i]); }
  for (const x of seq) {
    if (cost >= budget || count >= newCount) break;
    out.push({ ref: x.id, mode: 'new', seg: 'new' });
    cost += exposure(state, x.kind, item(x.id)); count++; used.add(x.id);
  }
  return { out, cost, count };
}

function newMaterial(state, c, budget, newCount, used) {
  const out = []; let cost = 0, count = 0;
  for (const u of c.unitStats.slice().sort((a, b) => a.n - b.n)) {
    if (cost >= budget || count >= newCount) break;
    const unit = c.units.find(x => x.id === u.id);
    if (!unit) continue;
    const r = unitNewMaterial(state, c, { ...unit, notes: u.notes }, budget - cost, newCount - count, used);
    out.push(...r.out); cost += r.cost; count += r.count;
  }
  return { out, cost, count };
}

/** Due reviews, most valuable first: nearest exam, then lowest recall on exam day. */
function dueReviews(state, filter, used) {
  return [...state.items.values()]
    .filter(x => x.seen && x.inSchedule && !x.leech && x.due <= state.today && !used.has(x.id) && isActive(state.courseByCode.get(x.course)) && filter(x))
    .map(x => ({ x, exam: state.courseByCode.get(x.course)?.examDate || '9999' }))
    .sort((a, b) => a.exam.localeCompare(b.exam) || a.x.rExam - b.x.rExam)
    .map(o => o.x);
}

function take(state, list, budget, seg, used, mode = 'review') {
  const out = []; let cost = 0;
  for (const x of list) {
    if (cost >= budget) break;
    const c = exposure(state, x.kind, state.idx.items.get(x.id));
    if (cost + c > budget * 1.1 && out.length) continue;   // a long open question does not blow the budget
    out.push({ ref: x.id, mode, seg }); cost += c; used.add(x.id);
  }
  return { out, cost };
}

/**
 * Build a block.
 * @param state  from computeState
 * @param plan   from computePlan
 * @param opts   { minutes, kind: 'block'|'minimum'|'extra', course, unit, studyDayIndex }
 * @returns { entries: [{ref, mode, seg}], est, segs }
 */
export function buildBlock(state, plan, opts = {}) {
  const kind = opts.kind || 'block';
  const used = new Set();
  const active = state.courses.filter(c => isActive(c));
  const par = active.find(c => c.parallel);
  const seqCourses = active.filter(c => !c.parallel);
  const segs = {};
  const entries = [];

  if (kind === 'extra') {
    const pick = state.courseByCode.get(opts.course);
    const c = (pick && isActive(pick) ? pick : null) || seqCourses[0] || par;
    if (!c) return { entries, est: 0, segs };
    const f = (x) => x.course === c.code && (!opts.unit || x.unit === opts.unit);
    const seen = [...state.items.values()].filter(x => x.seen && x.inSchedule && !x.leech && f(x)).sort((a, b) => a.rNow - b.rNow);
    const r1 = take(state, seen, (opts.minutes || 15) * 0.6, 'extra', used, 'extra');
    const r2 = newMaterial(state, { ...c, unitStats: c.unitStats.filter(u => !opts.unit || u.id === opts.unit) }, (opts.minutes || 15) - r1.cost, 99, used);
    entries.push(...r1.out, ...r2.out);
    return { entries, est: r1.cost + r2.cost, segs: { extra: r1.cost + r2.cost } };
  }

  if (kind === 'minimum') {
    const due = dueReviews(state, () => true, used);
    let picked = due.slice(0, MIN_DAY.answers);
    if (!picked.length && par) {
      const g = [...state.items.values()].find(x => x.course === par.code && x.kind === 'gen' && x.inSchedule);
      if (g) picked = [g];
    }
    for (const x of picked) { entries.push({ ref: x.id, mode: x.seen ? 'review' : 'new', seg: 'minimum' }); used.add(x.id); }
    if (entries.length < MIN_DAY.answers && seqCourses[0]) {
      const r = newMaterial(state, seqCourses[0], MIN_DAY.minutes, MIN_DAY.answers - entries.length, used);
      entries.push(...r.out.map(e => ({ ...e, seg: 'minimum' })));
    }
    return { entries, est: MIN_DAY.minutes, segs: { minimum: MIN_DAY.minutes } };
  }

  const M = Math.max(5, opts.minutes ?? plan.today.planned);
  // 1. Parallel track first (Math): exercises, its due items, then its new material.
  if (par) {
    const budget = M * PARALLEL_SHARE;
    const due = dueReviews(state, x => x.course === par.code, used);
    const gensDue = due.filter(x => x.kind === 'gen');
    const gensNew = [...state.items.values()].filter(x => x.course === par.code && x.kind === 'gen' && !x.seen && x.inSchedule && !used.has(x.id));
    const g = take(state, [...gensDue, ...gensNew].slice(0, 4), budget * 0.5, 'parallel', used);
    const r = take(state, due.filter(x => x.kind !== 'gen'), budget - g.cost, 'parallel', used);
    const pc = plan.byCode.get(par.code);
    const n = newMaterial(state, par, budget - g.cost - r.cost, pc?.newPerDay ?? 10, used);
    entries.push(...g.out.map(e => ({ ...e, mode: state.items.get(e.ref)?.seen ? 'review' : 'new' })), ...r.out, ...n.out.map(e => ({ ...e, seg: 'parallel' })));
    segs.parallel = g.cost + r.cost + n.cost;
  }
  // 2. Reviews of everything else, interleaved across courses and units.
  const drillDay = (opts.studyDayIndex ?? 0) % 2 === 0;
  const primary = seqCourses.find(c => c.newLeft > 0 && (plan.byCode.get(c.code)?.contentBy || '9999') >= state.today) || seqCourses[0];
  // The drill needs room: a short block (onboarding, a busy day) stays all new material and reviews.
  const drillBudget = drillDay && primary && M >= DRILL_MIN * 2 ? DRILL_MIN : 0;
  const reviewBudget = Math.min(M * REVIEW_SHARE, Math.max(0, M - (segs.parallel || 0) - drillBudget));
  const rv = take(state, dueReviews(state, x => !par || x.course !== par.code, used), reviewBudget, 'reviews', used);
  const mixed = shuffle(rv.out, hashStr(state.today + '|mix'));
  entries.push(...mixed);
  segs.reviews = rv.cost;
  // 3. New material from the primary course, one unit at a time.
  const newBudget = Math.max(0, M - (segs.parallel || 0) - rv.cost - drillBudget);
  if (primary && newBudget > 0) {
    const pc = plan.byCode.get(primary.code);
    const n = newMaterial(state, primary, newBudget, Math.max(pc?.newPerDay ?? 15, 5), used);
    entries.push(...n.out);
    segs.new = n.cost;
  }
  // 4. Exam drill: one timed open question every second study day.
  if (drillBudget && primary) {
    const unitsStarted = new Set(primary.unitStats.filter(u => u.seen > 0 || u.notesSeen > 0).map(u => u.id));
    entries.filter(e => e.seg === 'new').forEach(e => { const it = state.items.get(e.ref); if (it) unitsStarted.add(it.unit); });
    const opens = [...state.items.values()].filter(x => x.course === primary.code && x.kind === 'open' && x.inSchedule && !x.leech && !used.has(x.id) && unitsStarted.has(x.unit));
    const pick = opens.filter(x => x.seen && x.due <= state.today).sort((a, b) => a.rExam - b.rExam)[0] || opens.find(x => !x.seen);
    if (pick) { entries.push({ ref: pick.id, mode: pick.seen ? 'review' : 'new', seg: 'drill' }); used.add(pick.id); segs.drill = exposure(state, 'open', state.idx.items.get(pick.id)); }
  }
  const est = Object.values(segs).reduce((a, b) => a + (b || 0), 0);
  return { entries, est, segs, primary: primary?.code || null, parallel: par?.code || null };
}


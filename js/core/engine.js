// Derived state: replays the answer log through FSRS-6 and computes item states, due lists,
// unit mastery, readiness, error log and day totals. Nothing here is ever stored.

import { review, retrievability, interval } from './fsrs.js';
import { indexPacks } from './packs.js';
import { DEFAULT_SETTINGS, ACTIVE_CAP_MS, EXPOSURE_MIN, masteryWord } from './defaults.js';
import { isoDate, addDays, daysBetween, median } from './util.js';

export const LEECH = { lapses: 4, lapsesInWindow: 3, windowDays: 14 };
export const READY = { coverage: 0.95, mastery: 0.85, unitFloor: 0.75, mocksNeeded: 2, mockPct: 0.7, mockFreshDays: 10, maxLeeches: 5 };

const live = (r) => r && !r.deleted;

/** The exam date that counts for a course: booked date first, then the target. */
export function examDateOf(c) { return c?.bookedDate || c?.targetDate || null; }

/** Is this course still being studied? */
export function isActive(c) { return !c.status || c.status === 'active' || c.status === 'failed'; }

/**
 * @param {object[]} records all records
 * @param {string} today YYYY-MM-DD
 */
export function computeState(records, today) {
  const recs = records.filter(live);
  const byType = (t) => recs.filter(r => r.type === t);
  const settingsRec = recs.find(r => r.id === 'settings');
  const s = { ...DEFAULT_SETTINGS, ...(settingsRec?.data || {}) };

  const packs = byType('pack').map(r => r.data).filter(p => p?.course?.code);
  const idx = indexPacks(packs);
  const courseRecs = new Map(byType('course').map(r => [r.id.slice('course:'.length), r.data]));

  // ---- courses in plan order
  const courses = [...idx.courses.values()].map((ic, i) => {
    const cr = courseRecs.get(ic.code) || {};
    return {
      code: ic.code, title: ic.title, pack: ic.pack, units: ic.units, unitIndex: ic.unitIndex,
      order: Number.isFinite(cr.order) ? cr.order : 100 + i,
      targetDate: cr.targetDate || null, booked: !!cr.booked, bookedDate: cr.bookedDate || null,
      testsPassed: !!cr.testsPassed, status: cr.status || 'active', attempts: cr.attempts || [],
      estHoursOverride: cr.estHoursOverride ?? null,
      parallel: ic.pack.course.track === 'parallel', risk: ic.pack.course.risk || 'medium',
      demo: !!ic.pack.course.demo,
    };
  }).sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
  for (const c of courses) c.examDate = examDateOf(c);
  const courseByCode = new Map(courses.map(c => [c.code, c]));

  // ---- mocks: released items and results
  const mockRecs = byType('mock').map(r => ({ id: r.id, ...r.data }));
  const mocks = mockRecs.filter(m => m.end && !m.voided);
  const openMocks = mockRecs.filter(m => !m.end && !m.voided);
  const released = new Set();
  const sittings = new Set();
  for (const m of mocks) { for (const id of m.itemIds || []) released.add(id); sittings.add(`${m.course}|${m.mockId}`); }

  // ---- leech remediation and flags
  const errRecs = new Map(byType('err').map(r => [r.id.slice(4), r.data]));
  const flags = byType('flag').map(r => ({ itemId: r.id.slice(5), ...r.data }));

  // ---- flatten answers
  const sessions = byType('session').map(r => ({ id: r.id, ...r.data })).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const answers = [];
  for (const ss of sessions) for (const a of ss.answers || []) if (a.mode !== 'skip') answers.push({ ...a, session: ss.id });
  for (const m of mocks) for (const a of m.answers || []) {
    const it = idx.items.get(a.i); if (!it) continue;
    answers.push({ i: a.i, rev: it.rev, t: Date.parse(m.end), k: it.kind, mode: 'mock', g: a.g || 1, ms: 0, session: m.id });
  }
  answers.sort((a, b) => a.t - b.t);

  // ---- per day totals (active time, capped)
  const days = new Map();
  const msByKind = {};
  for (const a of answers) {
    if (a.mode === 'mock') continue;
    const d = isoDate(a.t);
    const cap = ACTIVE_CAP_MS[a.k] || 120_000;
    const ms = Math.min(Math.max(0, a.ms || 0), cap);
    const day = days.get(d) || { minutes: 0, answers: 0, graded: 0 };
    day.minutes += ms / 60000;
    if (a.k !== 'note') { day.answers++; if (a.g) day.graded++; (msByKind[a.k] ||= []).push(ms); }
    days.set(d, day);
  }
  for (const ss of sessions) {
    const d = (ss.start || '').slice(0, 10);
    if (ss.kind === 'lab' && ss.labMinutes) {
      const day = days.get(d) || { minutes: 0, answers: 0, graded: 0 };
      day.minutes += Math.min(240, ss.labMinutes); days.set(d, day);
    }
  }
  // A sat mock counts its writing time (pauses excluded) on the day it started.
  for (const m of mocks) {
    const d = (m.start || '').slice(0, 10);
    if (!d || !(m.usedMin > 0)) continue;
    const day = days.get(d) || { minutes: 0, answers: 0, graded: 0 };
    day.minutes += Math.min(240, m.usedMin); days.set(d, day);
  }
  const exposureMin = { ...EXPOSURE_MIN };
  for (const [k, list] of Object.entries(msByKind)) if (list.length >= 30) exposureMin[k] = median(list) / 60000;

  // ---- replay per item
  const byItem = new Map();
  const notesSeen = new Set();
  const errorLog = [];
  for (const a of answers) {
    if (a.k === 'note') { notesSeen.add(a.i); continue; }
    (byItem.get(a.i) || byItem.set(a.i, []).get(a.i)).push(a);
    if (a.g === 1 && a.mode !== 'relearn') errorLog.push({ itemId: a.i, t: a.t, chosen: a.c ?? null });
  }

  const items = new Map();
  for (const [id, it] of idx.items) {
    const c = courseByCode.get(it.course);
    const exam = c?.examDate;
    const log = byItem.get(id) || [];
    const remed = errRecs.get(id)?.remediatedAt || null;
    let st = null, last = null, lastDay = null, reps = 0, lapses = 0, stage = 0, lapseDays = [], lastGrade = null, firstSeen = null;
    let leechAt = null;
    for (const a of log) {
      if (a.mode === 'relearn') continue;
      if ((a.rev || 1) < it.rev) continue;              // rev bump: restart scheduling, history stays in the log
      if (remed && a.t <= Date.parse(remed)) continue;   // remediated leech re-enters as new
      const d = isoDate(a.t);
      if (d === lastDay) continue;                       // only the first counted answer per day
      const G = a.g || 1;
      const t = last ? daysBetween(last, d) : 0;
      if (st && G === 1) { lapses++; lapseDays.push(d); }
      st = review(st, G, t);
      last = d; lastDay = d; reps++; lastGrade = G;
      firstSeen ||= d;
      if (it.kind === 'gen') stage = G >= 3 ? Math.min(2, stage + 1) : G === 1 ? Math.max(0, stage - 1) : stage;
      if (!leechAt && (lapses >= LEECH.lapses || lapseDays.filter(x => daysBetween(x, d) <= LEECH.windowDays).length >= LEECH.lapsesInWindow)) leechAt = d;
    }
    let due = null, rExam = 0, rNow = 0;
    if (st) {
      let ivl = interval(st.S, s.desiredRetention);
      if (exam) {
        const toExam = daysBetween(last, exam);
        if (toExam > 3) ivl = Math.min(ivl, Math.max(1, toExam - 2));
      }
      due = addDays(last, ivl);
      rNow = retrievability(daysBetween(last, today), st.S);
      rExam = exam ? retrievability(Math.max(0, daysBetween(last, exam)), st.S) : rNow;
    }
    const inSchedule = it.pool === 'drill' || released.has(id);
    items.set(id, {
      id, course: it.course, unit: it.unit, kind: it.kind, pool: it.pool, concept: it.concept,
      seen: !!st, S: st?.S ?? null, D: st?.D ?? null, last, due, reps, lapses, stage, lastGrade, firstSeen,
      rNow, rExam, leech: !!leechAt, inSchedule,
      retired: false,
    });
  }
  // Items in the log that are no longer in any pack: retired (stats only).
  const retired = [...byItem.keys()].filter(id => !idx.items.has(id));

  // ---- units and courses
  for (const c of courses) {
    const its = [...items.values()].filter(x => x.course === c.code);
    const drill = its.filter(x => x.pool === 'drill');
    let wSum = 0, mSum = 0, pSum = 0;
    c.unitStats = c.units.map(u => {
      const ud = drill.filter(x => x.unit === u.id);
      const val = (x) => (x.seen ? x.rExam : 0);
      const mastery = ud.length ? ud.reduce((a, x) => a + val(x), 0) / ud.length : 0;
      const predicted = ud.length ? ud.reduce((a, x) => a + (x.kind === 'mcq' ? Math.max(0.25, val(x)) : val(x)), 0) / ud.length : 0;
      const w = Number(u.weight) || 1;
      wSum += w; mSum += w * mastery; pSum += w * predicted;
      const seenN = ud.filter(x => x.seen).length;
      return {
        id: u.id, n: u.n, title: u.title, weight: w, mastery, word: masteryWord(mastery, seenN > 0),
        total: ud.length, seen: seenN, due: ud.filter(x => x.seen && x.due <= today && !x.leech).length,
        notes: u.notes.filter(n => !n.spoilerFor || sittings.has(`${c.code}|${n.spoilerFor}`)),
        notesSeen: u.notes.filter(n => notesSeen.has(n.key)).length,
      };
    });
    c.mastery = wSum ? mSum / wSum : 0;
    c.model = wSum ? pSum / wSum : 0;
    c.coverage = drill.length ? drill.filter(x => x.seen).length / drill.length : 0;
    c.drillTotal = drill.length;
    c.newLeft = drill.filter(x => !x.seen).length;
    c.leeches = its.filter(x => x.leech).length;
    c.due = its.filter(x => x.inSchedule && x.seen && !x.leech && x.due <= today).length;
    const cm = mocks.filter(m => m.course === c.code).sort((a, b) => (a.end || '').localeCompare(b.end || ''));
    c.mocks = cm.map(m => ({ mockId: m.mockId, date: (m.end || '').slice(0, 10), pct: m.max ? m.total / m.max : 0 }));
    const latest = c.mocks[c.mocks.length - 1];
    c.predicted = latest ? 0.5 * c.model + 0.5 * latest.pct : c.model;
    const goodMocks = c.mocks.filter(m => m.pct >= READY.mockPct);
    const gates = {
      coverage: c.coverage >= READY.coverage,
      recall: c.mastery >= READY.mastery && c.unitStats.every(u => !u.total || u.mastery >= READY.unitFloor),
      mocks: goodMocks.length >= READY.mocksNeeded && !!goodMocks.length && daysBetween(goodMocks[goodMocks.length - 1].date, today) <= READY.mockFreshDays,
      leeches: c.leeches <= READY.maxLeeches,
    };
    c.gates = gates;
    c.ready = Object.values(gates).every(Boolean);
    c.daysToExam = c.examDate ? daysBetween(today, c.examDate) : null;
  }

  const leeches = [...items.values()].filter(x => x.leech);
  return {
    today, settings: s, idx, courses, courseByCode, items, notesSeen, sessions, mocks, openMocks, sittings,
    days, exposureMin, errorLog, leeches, flags, retired, released,
  };
}

/** Exposure minutes for an item kind (measured median once 30 answers exist). */
export function exposure(state, kind, item) {
  if (kind === 'open' && item?.points) return Math.max(state.exposureMin.open, item.points);
  return state.exposureMin[kind] ?? 1;
}

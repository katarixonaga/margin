// Mock exams (spec 5.6): which mocks a course has, assembly from the reserve pool, timing and scoring. Pure.
//
// Slots per course: two assembled mocks and the official practice paper, or three assembled when the pack has
// no official paper. Assembled mocks prefer reserve items (never seen in drills), sampled by unit weight, topped
// up from drill items, and never reuse an item an earlier sitting already used.

import { rng, hashStr, addDays, daysBetween } from './util.js';
import { gradeShare } from './grade.js';

export const PAUSE_MS = 5 * 60_000;
/** Days before the exam each slot is due: first honest reading, check the fixes, dress rehearsal. */
export const MOCK_DAYS = [21, 14, 10];

/** Mock slots for a course with their state: { mockId, n, title, source, due, sitting, result }. */
export function mockSlots(state, course) {
  const pack = course.pack;
  const official = (pack.mocks || []).find(m => m.source === 'official' && (m.itemIds || []).length);
  const count = Math.max(1, pack.course.mockCount ?? 3);
  const ids = [];
  for (let i = 1; i <= count - (official ? 1 : 0); i++) ids.push({ mockId: `mock-a${i}`, source: 'assembled', title: `Mock ${i}` });
  if (official) ids.push({ mockId: official.id, source: 'official', title: 'Practice paper' });
  const sittings = state.mocks.filter(m => m.course === course.code);
  return ids.map((s, i) => {
    const sitting = sittings.filter(m => m.mockId === s.mockId).sort((a, b) => (a.end || '').localeCompare(b.end || '')).pop() || null;
    const dueOffset = MOCK_DAYS[Math.max(0, MOCK_DAYS.length - ids.length + i)] ?? 10;
    return {
      ...s, n: i + 1,
      due: course.examDate ? addDays(course.examDate, -dueOffset) : null,
      sitting,
      result: sitting ? { total: sitting.total, max: sitting.max, pct: sitting.max ? sitting.total / sitting.max : 0, date: (sitting.end || '').slice(0, 10) } : null,
    };
  });
}

/** The next slot not yet sat, or null. */
export function nextMock(state, course) {
  return mockSlots(state, course).find(s => !s.sitting) || null;
}

/**
 * Item ids for a mock. Official: the paper as listed. Assembled: follows the exam profile part by part.
 * @param used Set of item ids already used by earlier sittings of this course
 */
export function assembleMock(pack, mockId, { used = new Set(), seed = 1 } = {}) {
  // A fixed paper only when the pack lists one with questions; assembled entries in pack.mocks are ignored.
  const fixed = (pack.mocks || []).find(m => m.id === mockId && (m.itemIds || []).length);
  if (fixed) return [...fixed.itemIds];
  const r = rng(hashStr(`${pack.course.code}|${mockId}|${seed}`));
  const weight = new Map(pack.units.map(u => [u.id, Number(u.weight) || 1]));
  const picked = [];
  const taken = new Set();
  for (const part of pack.course.examProfile?.parts || []) {
    const fits = (it) => it.kind === part.kind && (part.kind !== 'open' || it.points === part.points) && (it.pool === 'reserve' || it.pool === 'drill');
    const fresh = pack.items.filter(it => fits(it) && !used.has(it.id));
    const reused = pack.items.filter(it => fits(it) && used.has(it.id));
    for (let k = 0; k < part.count; k++) {
      const left = (list, pool) => list.filter(x => !taken.has(x.id) && (!pool || x.pool === pool));
      // Unused reserve first, then unused drill, and only when both run dry items from earlier sittings (retakes).
      const it = drawByUnit(left(fresh, 'reserve'), weight, picked, r) || drawByUnit(left(fresh, 'drill'), weight, picked, r) || drawByUnit(left(reused), weight, picked, r);
      if (!it) break;
      taken.add(it.id); picked.push(it);
    }
  }
  return picked.map(it => it.id);
}

// Weighted draw over units, favouring units that are under-represented so far.
function drawByUnit(cands, weight, picked, r) {
  if (!cands.length) return null;
  const units = [...new Set(cands.map(c => c.unit))];
  const have = (u) => picked.filter(p => p.unit === u).length;
  const score = units.map(u => (weight.get(u) || 1) / (1 + have(u)));
  let x = r() * score.reduce((a, b) => a + b, 0);
  let unit = units[units.length - 1];
  for (let i = 0; i < units.length; i++) { x -= score[i]; if (x <= 0) { unit = units[i]; break; } }
  const inUnit = cands.filter(c => c.unit === unit);
  return inUnit[Math.floor(r() * inUnit.length)];
}

/** Questions a full paper needs according to the exam profile. */
export function paperSize(pack) { return (pack.course.examProfile?.parts || []).reduce((a, p) => a + p.count, 0); }

/** Ids used by earlier completed sittings of a course (so assembled mocks never repeat). */
export function usedInMocks(state, code) {
  const s = new Set();
  for (const m of state.mocks) if (m.course === code) for (const id of m.itemIds || []) s.add(id);
  return s;
}

/** Remaining exam time in ms for a running mock record's data. */
export function remainingMs(m, minutes, now = Date.now()) {
  const paused = (m.pausedMs || 0) + (m.pausedAt ? Math.min(PAUSE_MS, now - m.pausedAt) : 0);
  return Math.max(0, m.startMs + minutes * 60_000 + paused - now);
}

/** Minutes actually spent writing (pauses excluded), capped at the paper length. */
export function usedMinutes(m, minutes) {
  const end = m.submittedMs ?? Date.now();
  const ms = end - m.startMs - (m.pausedMs || 0);
  return Math.max(0, Math.min(minutes, ms / 60_000));
}

/**
 * Score a mock. answers: [{ i, c (mcq option id), txt, pts (ticked rubric ids) }].
 * Returns { total, max, byUnit: [{ unit, got, max }], rows: [{ i, kind, got, max, g }] }. Wrong or missing MCQ = 0.
 */
export function scoreMock(itemsById, itemIds, answers, mcqPoints = 3) {
  const byId = new Map((answers || []).map(a => [a.i, a]));
  const rows = [];
  const units = new Map();
  for (const id of itemIds) {
    const it = itemsById.get(id); if (!it) continue;
    const a = byId.get(id) || {};
    let got = 0, max = 0, g = 1;
    if (it.kind === 'mcq') {
      max = mcqPoints;
      const right = it.options.find(o => o.correct)?.id === a.c;
      got = right ? max : 0; g = right ? 3 : 1;
    } else if (it.kind === 'open') {
      max = it.rubric.reduce((s, r) => s + (Number(r.pts) || 0), 0);
      const t = new Set(a.pts || []);
      got = it.rubric.filter(r => t.has(r.id)).reduce((s, r) => s + (Number(r.pts) || 0), 0);
      g = gradeShare(max ? got / max : 0);
    } else continue;
    rows.push({ i: id, kind: it.kind, unit: it.unit, got, max, g });
    const u = units.get(it.unit) || { unit: it.unit, got: 0, max: 0 };
    u.got += got; u.max += max; units.set(it.unit, u);
  }
  return { total: rows.reduce((s, r) => s + r.got, 0), max: rows.reduce((s, r) => s + r.max, 0), byUnit: [...units.values()], rows };
}

/** Open questions still waiting for his marking. */
export function unmarked(itemsById, itemIds, answers) {
  const byId = new Map((answers || []).map(a => [a.i, a]));
  return itemIds.filter(id => itemsById.get(id)?.kind === 'open' && !byId.get(id)?.marked);
}

/** Days until a slot is due (negative = overdue), or null without an exam date. */
export function dueIn(slot, today) { return slot.due ? daysBetween(today, slot.due) : null; }

/** Markdown export of a sitting for outside grading. */
export function mockMarkdown(itemsById, course, m) {
  const lines = [`# ${course.title}: ${m.title || m.mockId}`, '', `Sat ${String(m.start).slice(0, 10)}. Score ${m.total ?? '?'} of ${m.max ?? '?'}.`, ''];
  const byId = new Map((m.answers || []).map(a => [a.i, a]));
  m.itemIds.forEach((id, n) => {
    const it = itemsById.get(id); if (!it) return;
    const a = byId.get(id) || {};
    lines.push(`## Question ${n + 1} (${it.kind === 'mcq' ? 'multiple choice' : `${it.points} points`})`, '', it.stem, '');
    if (it.kind === 'mcq') {
      for (const o of it.options) lines.push(`- ${o.id === a.c ? '[x]' : '[ ]'} ${o.text}${o.correct ? ' (key)' : ''}`);
    } else {
      lines.push('**My answer**', '', a.txt?.trim() || '(no answer)', '', '**Model answer**', '', it.model, '', '**Rubric**', '');
      for (const r of it.rubric) lines.push(`- ${(a.pts || []).includes(r.id) ? '[x]' : '[ ]'} ${r.text} (${r.pts})`);
    }
    lines.push('');
  });
  return lines.join('\n');
}


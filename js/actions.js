// User actions that write records. Views call these; derived state recomputes on the next render.

import * as db from './core/db.js';
import { buildBlock } from './core/queue.js';
import { importDecision, validatePack } from './core/packs.js';
import { isoDate, localStamp, mondayOf, uid } from './core/util.js';
import { assembleMock, usedInMocks, scoreMock, usedMinutes, paperSize, PAUSE_MS } from './core/mock.js';

function device() {
  let d = localStorage.getItem('margin.device');
  if (!d) { d = uid().replace(/[^a-z0-9]/gi, '').slice(0, 4).toLowerCase(); localStorage.setItem('margin.device', d); }
  return d;
}

export function sessionRec(id) { const r = db.get(id); return r && !r.deleted ? r : null; }

/** Unfinished session of today (to continue), if any. */
export function openSessionToday(c) {
  return c.state.sessions.filter(x => !x.done && (x.start || '').slice(0, 10) === c.today && x.kind !== 'lab').sort((a, b) => b.start.localeCompare(a.start))[0] || null;
}

/** Index of today among planned study days since the start, used to alternate the exam drill. */
function studyDayIndex(c) {
  let n = 0;
  for (const [d, v] of c.state.days) if (d < c.today && v.minutes > 0) n++;
  return n;
}

export async function startSession(c, kind = 'block', opts = {}) {
  const minutes = opts.minutes ?? (kind === 'minimum' ? 5 : kind === 'extra' ? 15 : Math.max(10, Math.round(c.plan.today.planned - c.plan.today.minutes) || 30));
  const block = buildBlock(c.state, c.plan, { ...opts, kind, minutes, studyDayIndex: studyDayIndex(c) });
  if (!block.entries.length) return null;
  const start = localStamp();
  const id = `session:${start}:${device()}`;
  await db.put({
    id, type: 'session', date: start.slice(0, 10), source: 'app',
    data: { start, end: null, kind, planned: { minutes, queue: block.entries, segs: block.segs, marginAtStart: c.plan.margin, course: opts.course || null, unit: opts.unit || null }, answers: [], done: false },
  }, { silent: true });
  return id;
}

/** Append one answer. Saved locally at once; sync pushes it shortly after. */
export async function saveAnswer(id, answer) {
  const r = sessionRec(id); if (!r) return;
  const data = { ...r.data, answers: [...(r.data.answers || []), answer], end: localStamp() };
  await db.put({ ...r, data }, { silent: true });
}

export async function finishSession(id, done = true) {
  const r = sessionRec(id); if (!r) return;
  await db.put({ ...r, data: { ...r.data, done, end: localStamp() } });
}

export async function setCourse(code, patch) {
  const cur = db.get(`course:${code}`);
  const data = { ...(cur && !cur.deleted ? cur.data : {}), ...patch };
  await db.put({ id: `course:${code}`, type: 'course', date: '1970-01-01', source: 'app', data });
}

/** Import a parsed pack after validation. Returns { ok, message }. */
export async function importPack(pack, { force = false } = {}) {
  const v = validatePack(pack);
  if (!v.ok) return { ok: false, message: `Not imported: ${v.errors.length} problem(s). First: ${v.errors[0]}` };
  const cur = db.get(`pack:${pack.packId}`);
  const dec = importDecision(cur && !cur.deleted ? cur.data : null, pack);
  if (dec.action === 'refuse' && !force) return { ok: false, refused: true, message: dec.message };
  await db.put({ id: `pack:${pack.packId}`, type: 'pack', date: pack.generatedAt && /^\d{4}-\d{2}-\d{2}$/.test(pack.generatedAt) ? pack.generatedAt : isoDate(), source: 'pack', data: pack });
  if (!db.get(`course:${pack.packId}`) || db.get(`course:${pack.packId}`).deleted) {
    const orders = db.all().filter(r => r.type === 'course' && !r.deleted).map(r => r.data.order).filter(Number.isFinite);
    await setCourse(pack.packId, { order: orders.length ? Math.max(...orders) + 1 : 0, status: 'active' });
  }
  return { ok: true, message: `${pack.course.title}: ${dec.message} ${v.stats.items} items.` };
}

export async function deletePack(code) {
  await db.remove(`pack:${code}`);
}

export async function flagItem(itemId, kind, note, packVersion) {
  await db.put({ id: `flag:${itemId}`, type: 'flag', date: isoDate(), source: 'app', data: { kind, note: note || '', packVersion: packVersion || null } }, { silent: true });
}

export async function remediate(itemId, errorType, note) {
  await db.put({ id: `err:${itemId}`, type: 'err', date: isoDate(), source: 'app', data: { errorType, note, remediatedAt: localStamp() } });
}

export async function pauseWeek(date, reason = '') {
  const m = mondayOf(date);
  await db.put({ id: `pause:${m}`, type: 'pause', date: m, source: 'app', data: { reason } });
}
export async function dayOff(date, reason = '') {
  await db.put({ id: `dayoff:${date}`, type: 'pause', date, source: 'app', data: { reason } });
}
export async function undoPause(id) { await db.remove(id); }

// ---- mocks (spec 5.6). One record per sitting: mock:<start>:<device>. end stays null until marking is done.

/** Start a mock for a course slot. Returns the record id, or null when no items fit. */
export async function startMock(c, code, slot) {
  const x = c.state.courseByCode.get(code); if (!x) return null;
  const start = localStamp();
  const itemIds = assembleMock(x.pack, slot.mockId, { used: usedInMocks(c.state, code), seed: Date.now() });
  // Never a short paper: a 3-question mock at 70 % must not tick the readiness gate.
  if (!itemIds.length || (slot.source !== 'official' && itemIds.length < paperSize(x.pack))) return null;
  const id = `mock:${start}:${device()}`;
  await db.put({
    id, type: 'mock', date: start.slice(0, 10), source: 'app',
    data: { course: code, mockId: slot.mockId, title: slot.title, source: slot.source, start, startMs: Date.now(), end: null,
      minutes: x.pack.course.examProfile?.minutes || 90, itemIds, answers: [], pausedMs: 0, pausedAt: null, pauseUsed: false,
      submittedMs: null, phase: 'exam', total: null, max: null, voided: false, usedMin: 0 },
  }, { silent: true });
  return id;
}

async function patchMock(id, fn, opts = { silent: true }) {
  const r = db.get(id); if (!r || r.deleted) return null;
  const data = fn({ ...r.data });
  await db.put({ ...r, data }, opts);
  return data;
}

/** Store or change one answer: { c } for MCQ, { txt } for open, { pts, marked } when marking. */
export function setMockAnswer(id, itemId, patch) {
  return patchMock(id, (d) => {
    const list = [...(d.answers || [])];
    const i = list.findIndex(a => a.i === itemId);
    if (i >= 0) list[i] = { ...list[i], ...patch }; else list.push({ i: itemId, ...patch });
    return { ...d, answers: list };
  });
}

export function toggleMockFlag(id, itemId) {
  return patchMock(id, (d) => {
    const f = new Set(d.flagged || []);
    f.has(itemId) ? f.delete(itemId) : f.add(itemId);
    return { ...d, flagged: [...f] };
  });
}

/** The one allowed pause: at most 5 minutes, then the clock runs again by itself. */
export function pauseMock(id) {
  return patchMock(id, (d) => (d.pauseUsed || d.phase !== 'exam') ? d : { ...d, pausedAt: Date.now(), pauseUsed: true });
}
export function resumeMock(id) {
  return patchMock(id, (d) => d.pausedAt ? { ...d, pausedMs: (d.pausedMs || 0) + Math.min(PAUSE_MS, Date.now() - d.pausedAt), pausedAt: null } : d);
}

/** Hand in: the clock stops and marking starts. */
export function submitMock(id) {
  return patchMock(id, (d) => {
    if (d.phase !== 'exam') return d;
    const pausedMs = (d.pausedMs || 0) + (d.pausedAt ? Math.min(PAUSE_MS, Date.now() - d.pausedAt) : 0);
    const out = { ...d, pausedMs, pausedAt: null, submittedMs: Date.now(), phase: 'marking' };
    return { ...out, usedMin: Math.round(usedMinutes(out, d.minutes) * 10) / 10 };
  }, {});
}

/** Marking done: score, store grades per answer, set end. The items then enter the schedule. */
export async function finishMock(c, id) {
  const r = db.get(id); if (!r) return null;
  const x = c.state.courseByCode.get(r.data.course);
  const mcqPts = x?.pack.course.examProfile?.parts?.find(p => p.kind === 'mcq')?.points || 3;
  const sc = scoreMock(c.state.idx.items, r.data.itemIds, r.data.answers, mcqPts);
  const g = new Map(sc.rows.map(row => [row.i, row.g]));
  const answers = r.data.itemIds.map(i => ({ ...((r.data.answers || []).find(a => a.i === i) || { i }), g: g.get(i) || 1 }));
  return patchMock(id, (d) => ({ ...d, answers, total: sc.total, max: sc.max, phase: 'done', end: localStamp() }), {});
}

/** Leaving a mock voids it. Its items stay unseen and can be used again. */
export function voidMock(id) {
  return patchMock(id, (d) => d.phase !== 'exam' ? d : ({ ...d, voided: true, end: localStamp(), phase: 'void' }), {});
}

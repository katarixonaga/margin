// Content packs: validation (spec 8.3), indexing and import decisions (spec 8.4).
// Pure: used by the app, by tools/validate-pack.mjs and by the tests.

import { GENERATORS } from './gen/index.js';

export const PACK_FORMAT = 'margin-pack';
export const FORMAT_VERSION = 1;
export const MAX_PACK_BYTES = 2 * 1024 * 1024;
const KINDS = new Set(['card', 'mcq', 'open', 'gen']);
const POOLS = new Set(['drill', 'reserve', 'official']);
const DOCS = new Set(['handbook', 'book', 'slides', 'review', 'exam', 'solution']);
const DASH_RE = /[\u2013\u2014]/;

/** Every string anywhere in a value, with its JSON path. */
function* strings(v, path = '$') {
  if (typeof v === 'string') yield [path, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* strings(v[i], `${path}[${i}]`);
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) yield* strings(v[k], `${path}.${k}`);
}

/**
 * Validate a parsed pack. Returns { ok, errors, warnings, stats }.
 * opts.deep runs every generator item with 50 seeds (200 with deep: 200).
 */
export function validatePack(pack, opts = {}) {
  const errors = [], warnings = [];
  const err = (m) => { if (errors.length < 200) errors.push(m); };
  if (!pack || typeof pack !== 'object') return { ok: false, errors: ['Not a JSON object.'], warnings, stats: {} };
  if (pack.format !== PACK_FORMAT) err(`format must be "${PACK_FORMAT}".`);
  if (pack.formatVersion !== FORMAT_VERSION) err(`formatVersion must be ${FORMAT_VERSION}.`);
  if (typeof pack.packId !== 'string' || !pack.packId) err('packId missing.');
  if (!Number.isInteger(pack.packVersion) || pack.packVersion < 1) err('packVersion must be a positive integer.');
  const course = pack.course || {};
  if (!course.code) err('course.code missing.');
  if (course.code && pack.packId !== course.code) err('packId must equal course.code.');
  if (!course.title) err('course.title missing.');
  if (!Array.isArray(pack.units) || !pack.units.length) err('units missing.');
  if (!Array.isArray(pack.items)) err('items missing.');
  if (errors.length) return { ok: false, errors, warnings, stats: {} };

  const profile = course.examProfile || { minutes: 90, parts: [] };
  const openPoints = new Set((profile.parts || []).filter(p => p.kind === 'open').map(p => p.points));

  const unitIds = new Set();
  for (const u of pack.units) {
    if (!u.id || unitIds.has(u.id)) err(`unit id missing or duplicate: ${u.id}`);
    unitIds.add(u.id);
    const noteIds = new Set();
    for (const n of u.notes || []) {
      if (!n.id || noteIds.has(n.id)) err(`note id missing or duplicate in ${u.id}: ${n.id}`);
      noteIds.add(n.id);
      if (typeof n.md !== 'string' || !n.md.trim()) err(`note ${n.id} has no text.`);
    }
  }

  const ids = new Set();
  const stats = { items: pack.items.length, byKind: {}, byPool: {} };
  for (const it of pack.items) {
    const where = `item ${it?.id ?? '(no id)'}`;
    if (!it || typeof it.id !== 'string') { err('item without id.'); continue; }
    if (ids.has(it.id)) err(`${where}: duplicate id.`);
    ids.add(it.id);
    if (!it.id.startsWith(pack.packId + ':')) err(`${where}: id must start with "${pack.packId}:".`);
    if (it.id.length > 120) err(`${where}: id longer than 120 characters.`);
    if (!KINDS.has(it.kind)) err(`${where}: unknown kind "${it.kind}".`);
    if (!unitIds.has(it.unit)) err(`${where}: unknown unit "${it.unit}".`);
    if (!POOLS.has(it.pool)) err(`${where}: pool must be drill, reserve or official.`);
    if (!Number.isInteger(it.rev) || it.rev < 1) err(`${where}: rev must be a positive integer.`);
    if (!it.concept) err(`${where}: concept missing.`);
    if (!Array.isArray(it.src) || !it.src.length || it.src.some(s => !DOCS.has(s?.doc) || !s?.ref)) err(`${where}: needs at least one src with doc and ref.`);
    stats.byKind[it.kind] = (stats.byKind[it.kind] || 0) + 1;
    stats.byPool[it.pool] = (stats.byPool[it.pool] || 0) + 1;

    if (it.kind === 'mcq') {
      const o = it.options;
      if (!it.stem) err(`${where}: stem missing.`);
      if (!Array.isArray(o) || o.length !== 4) err(`${where}: needs exactly 4 options.`);
      else {
        if (o.filter(x => x.correct === true).length !== 1) err(`${where}: needs exactly one correct option.`);
        const texts = o.map(x => String(x.text || '').trim().toLowerCase());
        if (new Set(texts).size !== 4 || texts.some(t => !t)) err(`${where}: option texts must be present and unique.`);
        if (new Set(o.map(x => x.id)).size !== 4) err(`${where}: option ids must be unique.`);
        for (const x of o) if (!x.correct && !x.why) err(`${where}: wrong option ${x.id} needs a "why".`);
        if (texts.some(t => /all of the above|none of the above/.test(t))) err(`${where}: no "all/none of the above".`);
      }
      if (!it.explain) err(`${where}: explain missing.`);
    } else if (it.kind === 'open') {
      if (!it.stem) err(`${where}: stem missing.`);
      if (!it.model) err(`${where}: model answer missing.`);
      if (openPoints.size && !openPoints.has(it.points)) err(`${where}: points ${it.points} not in the exam profile.`);
      if (!Array.isArray(it.rubric) || !it.rubric.length) err(`${where}: rubric missing.`);
      else {
        const sum = it.rubric.reduce((a, r) => a + (Number(r.pts) || 0), 0);
        if (sum !== it.points) err(`${where}: rubric points sum to ${sum}, question is worth ${it.points}.`);
        if (new Set(it.rubric.map(r => r.id)).size !== it.rubric.length) err(`${where}: rubric ids must be unique.`);
      }
      if (it.answerFormat && !['text', 'sql', 'math'].includes(it.answerFormat)) err(`${where}: answerFormat must be text, sql or math.`);
    } else if (it.kind === 'card') {
      if (!it.front || !it.back) err(`${where}: front and back required.`);
      if (it.points != null && (!Array.isArray(it.points) || it.points.length < 2)) err(`${where}: points list needs at least 2 entries.`);
    } else if (it.kind === 'gen') {
      const g = GENERATORS.get(it.generator);
      if (!g) err(`${where}: generator "${it.generator}" is not registered.`);
      else if (!g.accepts(it.params)) err(`${where}: generator rejects params.`);
      else {
        const n = opts.deep ? (opts.deep === true ? 200 : opts.deep) : 50;
        for (let s = 1; s <= n; s++) {
          try {
            const inst = g.make(it.params, s * 7919);
            if (!inst.check(inst.answer)) { err(`${where}: seed ${s} fails its own checker.`); break; }
          } catch (e) { err(`${where}: seed ${s} throws ${e.message}.`); break; }
        }
      }
    }
  }

  for (const m of pack.mocks || []) {
    if (!m.id) err('mock without id.');
    for (const id of m.itemIds || []) if (!ids.has(id)) err(`mock ${m.id}: unknown item ${id}.`);
  }

  for (const [path, s] of strings(pack)) {
    if (DASH_RE.test(s)) { err(`em or en dash at ${path}.`); }
  }

  const bytes = new TextEncoder().encode(JSON.stringify(pack)).length;
  stats.bytes = bytes;
  if (bytes > MAX_PACK_BYTES) err(`pack is ${(bytes / 1048576).toFixed(2)} MB, limit 2 MB.`);

  return { ok: errors.length === 0, errors, warnings, stats };
}

/**
 * Decide what importing `next` does given the installed `cur` (spec 8.4).
 * Returns { action: 'install'|'upgrade'|'refuse', message }.
 */
export function importDecision(cur, next) {
  if (!cur) return { action: 'install', message: `New course ${next.course.title}.` };
  if (next.packVersion > cur.packVersion) return { action: 'upgrade', message: `Version ${cur.packVersion} to ${next.packVersion}. Progress stays attached.` };
  return { action: 'refuse', message: `Version ${next.packVersion} is not newer than the installed ${cur.packVersion}.` };
}

/** Index of all installed packs: course list, items by id, notes, units. */
export function indexPacks(packs) {
  const courses = new Map(), items = new Map(), notes = new Map();
  for (const p of packs) {
    if (!p?.course?.code || !Array.isArray(p.units) || !Array.isArray(p.items)) continue;   // broken record from a restore or sync
    const code = p.course.code;
    const units = p.units.map(u => ({ ...u, notes: (u.notes || []).map(n => ({ ...n, key: `${code}#${n.id}`, unit: u.id })) }));
    courses.set(code, { code, pack: p, title: p.course.title, units, unitIndex: new Map(units.map(u => [u.id, u])) });
    for (const u of units) for (const n of u.notes) notes.set(n.key, { ...n, course: code });
    for (const it of p.items) items.set(it.id, { ...it, course: code });
  }
  return { courses, items, notes };
}

/** Course-level estimate in minutes from item counts and unit costs (the pack's or the defaults). */
export function lifetimeMinutes(pack, defaults) {
  const cost = { ...defaults, ...(pack.course.unitCost || {}) };
  let m = 0;
  for (const it of pack.items) {
    if (it.pool !== 'drill') continue;
    m += it.kind === 'gen' ? (cost.gen || 4) * 20 : (cost[it.kind] || 0);
  }
  return m;
}

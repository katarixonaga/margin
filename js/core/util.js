// Pure helpers. No DOM access here so everything is testable in Node.

export const DAY_MS = 86400000;

export function pad(n) { return String(n).padStart(2, '0'); }

/** Local YYYY-MM-DD for a Date or ms epoch (default: now). */
export function isoDate(d = new Date()) {
  if (typeof d === 'number') d = new Date(d);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse YYYY-MM-DD as a local-midnight Date. */
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** Whole days from a to b (b - a), DST-safe. */
export function daysBetween(a, b) {
  return Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / DAY_MS);
}
function ymd(s) { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; }

/** Monday-based weekday 0..6 (0 = Monday). */
export function weekday(s) { return (parseDate(s).getDay() + 6) % 7; }

/** Monday of the week containing s. */
export function mondayOf(s) { return addDays(s, -weekday(s)); }

/** Next Monday on or after s. */
export function nextMonday(s) { const w = weekday(s); return w === 0 ? s : addDays(s, 7 - w); }

/** First Saturday on or after s. */
export function nextSaturday(s) { const w = weekday(s); return addDays(s, (5 - w + 7) % 7); }

export function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

export function round(x, dp = 0) {
  if (x == null || !Number.isFinite(x)) return null;
  const f = 10 ** dp;
  return Math.round(x * f) / f;
}

export function mean(arr) {
  const v = arr.filter(x => x != null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function median(arr) {
  const v = arr.filter(x => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function sum(arr) { return arr.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0); }

/** Deterministic small PRNG (mulberry32): same seed, same sequence on every device. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Fisher-Yates with a seeded generator. Returns a new array. */
export function shuffle(arr, seed) {
  const r = rng(seed), a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function fmtNum(x, dp = 0) {
  if (x == null || !Number.isFinite(x)) return '-';
  return x.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function fmtDate(s, opts = { day: 'numeric', month: 'short' }) {
  return parseDate(s).toLocaleDateString('en-GB', opts);
}

export function plural(n, one, many = one + 's') { return `${n} ${n === 1 ? one : many}`; }

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** Local date-time stamp 'YYYY-MM-DDTHH:MM:SS' (no zone), so slice(0, 10) is the local date. */
export function localStamp(ms = Date.now()) {
  const d = new Date(ms);
  return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

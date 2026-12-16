// Test helpers: build records and answers with generic data.
import { readFileSync } from 'node:fs';

export const demoPack = () => JSON.parse(readFileSync(new URL('../demo/demo.pack.json', import.meta.url)));

export const rec = (id, type, data, date = '1970-01-01') => ({ id, type, date, source: 'app', data, updatedAt: 1, deleted: false });

export const settingsRec = (patch = {}) => rec('settings', 'settings', {
  deadline: '2027-06-30', startDate: '2027-01-04', weekMinutes: [90, 90, 90, 90, 0, 120, 0], planFactor: 0.8, onboarded: true, ...patch,
});

/** Local-noon timestamp for a date, so isoDate(t) gives the same date in any time zone. */
export const at = (date, minute = 0) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 12, minute).getTime(); };

export const ans = (i, date, g, extra = {}) => ({ i, rev: 1, t: at(date, extra.minute || 0), k: extra.k || 'card', mode: extra.mode || 'review', g, ms: extra.ms ?? 20000, ...extra });

export function session(date, answers, extra = {}) {
  return rec(`session:${date}T12:00:00.000Z:test`, 'session', { start: `${date}T12:00:00.000Z`, end: `${date}T13:00:00.000Z`, kind: 'block', answers, done: false, ...extra }, date);
}

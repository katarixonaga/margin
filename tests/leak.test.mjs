// Spec section 11: nothing from a real course may live in this repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, repoFiles, isText } from './files.mjs';

const files = repoFiles();
const texts = files.filter(isText).map(f => [f, readFileSync(join(ROOT, f), 'utf8')]);

test('no content pack other than the demo pack', () => {
  const packs = files.filter(f => f.endsWith('.pack.json'));
  assert.deepEqual(packs, ['demo/demo.pack.json']);
  const demo = JSON.parse(readFileSync(join(ROOT, 'demo/demo.pack.json'), 'utf8'));
  assert.equal(demo.packId, 'DEMO101');
});

test('no university course codes, solution papers or personal identifiers in tracked files', () => {
  const patterns = [
    [/\bDLB[A-Z]{2,8}\d{2,3}(_E)?\b/, 'course code'],
    [new RegExp('master' + 'solution', 'i'), 'solution paper'],
    [new RegExp('matric' + 'ulation', 'i'), 'student id'],
    [new RegExp('\\bI' + 'U\\b'), 'university name'],
    [new RegExp('International' + ' University|Internationale' + ' Hochschule', 'i'), 'university name'],
  ];
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const hits = [];
  for (const [f, t] of texts) {
    for (const [re, what] of patterns) if (re.test(t)) hits.push(`${f}: ${what}`);
    for (const m of t.match(email) || []) if (!/noreply/i.test(m)) hits.push(`${f}: email ${m}`);
  }
  assert.deepEqual(hits, []);
});

test('no PDFs, raw text dumps or backups in the repo', () => {
  assert.deepEqual(files.filter(f => /\.pdf$|^raw\/|^packs\/|backup.*\.json$/i.test(f)), []);
});

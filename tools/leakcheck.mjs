#!/usr/bin/env node
// Deep leak check (spec 11): fails if any tracked file contains 8 consecutive words from a private pack.
// Usage: set MARGIN_PACKS_DIR to the folder that holds your *.pack.json files, then
//   node tools/leakcheck.mjs
// Wired as the pre-commit hook (.githooks/pre-commit). Without MARGIN_PACKS_DIR it warns and passes.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { execSync } from 'node:child_process';

const dir = process.env.MARGIN_PACKS_DIR;
if (!dir) { console.warn('leakcheck: MARGIN_PACKS_DIR is not set, skipped.'); process.exit(0); }

const words = (s) => String(s).toLowerCase().match(/[a-z0-9]+/g) || [];
const grams = new Set();
function addGrams(text) { const w = words(text); for (let i = 0; i + 8 <= w.length; i++) grams.add(w.slice(i, i + 8).join(' ')); }
function* strings(v) { if (typeof v === 'string') yield v; else if (Array.isArray(v)) for (const x of v) yield* strings(x); else if (v && typeof v === 'object') for (const x of Object.values(v)) yield* strings(x); }
function walk(d, out = []) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p, out); else if (n.endsWith('.pack.json')) out.push(p); } return out; }

const packs = walk(dir);
for (const p of packs) for (const s of strings(JSON.parse(readFileSync(p, 'utf8')))) addGrams(s);

let tracked;
try { tracked = execSync('git ls-files', { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean); }
catch { console.error('leakcheck: not a git repository.'); process.exit(1); }
const TEXT = new Set(['.js', '.mjs', '.json', '.md', '.html', '.css', '.yml', '.sql', '.svg', '.txt']);
const hits = [];
for (const f of tracked) {
  if (!TEXT.has(extname(f)) || f === 'demo/demo.pack.json') continue;
  const w = words(readFileSync(f, 'utf8'));
  for (let i = 0; i + 8 <= w.length; i++) if (grams.has(w.slice(i, i + 8).join(' '))) { hits.push(`${f}: "${w.slice(i, i + 8).join(' ')}"`); break; }
}
if (hits.length) { console.error('leakcheck: private pack text found in tracked files:\n' + hits.join('\n')); process.exit(1); }
console.log(`leakcheck: ${packs.length} pack(s), ${grams.size} phrases, ${tracked.length} files clean.`);

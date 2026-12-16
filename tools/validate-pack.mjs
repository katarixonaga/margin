#!/usr/bin/env node
// Validate a content pack: node tools/validate-pack.mjs <file.pack.json> [--deep]
// Prints errors and a short summary. Exit code 1 on any error.

import { readFileSync } from 'node:fs';
import { validatePack } from '../js/core/packs.js';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
if (!file) { console.error('Usage: node tools/validate-pack.mjs <file.pack.json> [--deep]'); process.exit(2); }

let pack;
try { pack = JSON.parse(readFileSync(file, 'utf8')); }
catch (e) { console.error(`Cannot read ${file}: ${e.message}`); process.exit(1); }

const res = validatePack(pack, { deep: args.includes('--deep') ? 200 : false });
for (const e of res.errors) console.log(`ERROR  ${e}`);
for (const w of res.warnings) console.log(`WARN   ${w}`);

const units = new Map((pack.units || []).map(u => [u.id, { card: 0, mcq: 0, open: 0, gen: 0, reserve: 0 }]));
for (const it of pack.items || []) {
  const u = units.get(it.unit); if (!u) continue;
  if (it.pool !== 'official') u[it.kind] = (u[it.kind] || 0) + 1;
  if (it.pool === 'reserve') u.reserve++;
}
console.log(`\n${pack.packId} v${pack.packVersion}: ${res.stats.items ?? 0} items, ${((res.stats.bytes || 0) / 1024).toFixed(0)} KB`);
console.log('unit   card  mcq  open  gen  reserve');
for (const [id, c] of units) console.log(`${id.padEnd(6)} ${String(c.card).padStart(4)} ${String(c.mcq).padStart(4)} ${String(c.open).padStart(5)} ${String(c.gen).padStart(4)} ${String(c.reserve).padStart(8)}`);
console.log(res.ok ? '\nOK' : `\n${res.errors.length} error(s)`);
process.exit(res.ok ? 0 : 1);

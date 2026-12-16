// Walk the repo's own text files (skips .git and node_modules).
import { readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TEXT = new Set(['.js', '.mjs', '.json', '.md', '.html', '.css', '.yml', '.yaml', '.sql', '.svg', '.txt', '']);
const SKIP = new Set(['.git', 'node_modules', '.claude']);

export function repoFiles(dir = ROOT, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) repoFiles(p, out);
    else out.push(relative(ROOT, p).replace(/\\/g, '/'));
  }
  return out;
}
export const isText = (f) => TEXT.has(extname(f)) && !f.endsWith('.png');

// House style: no em dashes, en dashes or middle dots in code strings or docs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, repoFiles, isText } from './files.mjs';

test('no em or en dashes and no middle dots anywhere in the repo', () => {
  const bad = new RegExp('[\u2013\u2014\u00b7]');
  const hits = repoFiles().filter(isText).filter(f => bad.test(readFileSync(join(ROOT, f), 'utf8')));
  assert.deepEqual(hits, []);
});

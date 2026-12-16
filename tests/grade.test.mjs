import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeMcq, gradeShare, rubricTotal, gradeGen, keywordHits, highlightSegments, sqlDiff } from '../js/core/grade.js';

test('grade mappings of 5.2', () => {
  const item = { options: [{ id: 'a' }, { id: 'b', correct: true }, { id: 'c' }, { id: 'd' }] };
  assert.equal(gradeMcq(item, 'a'), 1);
  assert.equal(gradeMcq(item, 'b', true), 2);
  assert.equal(gradeMcq(item, 'b'), 3);
  assert.equal(gradeShare(0.49), 1); assert.equal(gradeShare(0.5), 2); assert.equal(gradeShare(0.79), 2); assert.equal(gradeShare(0.8), 3);
  assert.equal(gradeGen(false, false), 1); assert.equal(gradeGen(true, true), 2); assert.equal(gradeGen(true, false), 3);
});

test('rubric totals and keyword hits', () => {
  const rubric = [{ id: 'r1', pts: 2, keywords: ['bell'] }, { id: 'r2', pts: 4, keywords: ['horn', 'air'] }];
  assert.deepEqual(rubricTotal(rubric, ['r2']), { got: 4, max: 6, share: 4 / 6 });
  assert.deepEqual([...keywordHits(rubric, 'The HORN uses compressed air')], ['r2']);
  const seg = highlightSegments('Bell and horn', ['horn', 'bell']);
  assert.deepEqual(seg.filter(s => s.hit).map(s => s.text), ['Bell', 'horn']);
  assert.equal(seg.map(s => s.text).join(''), 'Bell and horn');
});

test('SQL token diff ignores case and whitespace', () => {
  assert.equal(sqlDiff('select  name FROM country\nwhere pop > 5', 'SELECT name FROM Country WHERE pop>5').same, true);
  const d = sqlDiff('SELECT name FROM country', 'SELECT name, pop FROM country');
  assert.deepEqual(d.missing.sort(), [',', 'pop']);
});

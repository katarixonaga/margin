import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { review, retrievability, interval, intervalRaw } from '../js/core/fsrs.js';

const vectors = JSON.parse(readFileSync(new URL('./fixtures/fsrs6_vectors.json', import.meta.url)));
const near = (a, b, tol = 0.005) => Math.abs(a - b) <= Math.abs(b) * tol + 1e-9;

test('matches py-fsrs (FSRS-6, no fuzz, no learning steps) within 0.5 %', () => {
  for (const seq of vectors) {
    let st = null;
    for (const step of seq) {
      if (st) assert.ok(near(retrievability(step.t, st.S), step.R), `R ${retrievability(step.t, st.S)} vs ${step.R}`);
      st = review(st, step.g, step.t);
      assert.ok(near(st.S, step.S), `S ${st.S} vs ${step.S}`);
      assert.ok(near(st.D, step.D), `D ${st.D} vs ${step.D}`);
      assert.equal(interval(st.S), step.ivl);
    }
  }
});

test('R is 0.9 when t equals S, interval equals S at 0.9', () => {
  for (const S of [0.5, 3, 17.2, 200]) {
    assert.ok(Math.abs(retrievability(S, S) - 0.9) < 1e-9);
    assert.ok(Math.abs(intervalRaw(S, 0.9) - S) < 1e-9);
  }
});

test('a lapse never raises stability', () => {
  for (const S of [0.3, 2, 10, 90]) for (const D of [1, 5, 10]) for (const t of [0, 1, 5, 60]) {
    assert.ok(review({ S, D }, 1, t).S <= S + 1e-9);
  }
});

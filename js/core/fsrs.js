// FSRS-6 scheduler, a small pure port of the published algorithm
// (open-spaced-repetition, py-fsrs and ts-fsrs are MIT licensed; formulas are public).
// Deterministic: no fuzz, fixed parameters, so the same log gives the same state on every device.

export const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666,
  0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658,
  0.1542,
];
export const DECAY = -W[20];
export const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;
export const MAX_INTERVAL = 36500;

const clampD = (d) => Math.min(10, Math.max(1, d));

/** Probability of recall after t days at stability S. */
export function retrievability(t, S) {
  if (!(S > 0)) return 0;
  return Math.pow(1 + FACTOR * Math.max(0, t) / S, DECAY);
}

/** Days until recall falls to r. Equals S at r = 0.9. Unrounded. */
export function intervalRaw(S, r = 0.9) {
  return (S / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
}

/** Rounded interval, at least 1 day. */
export function interval(S, r = 0.9) {
  return Math.min(MAX_INTERVAL, Math.max(1, Math.round(intervalRaw(S, r))));
}

export function initDifficulty(G, clamp = true) {
  const d = W[4] - Math.exp(W[5] * (G - 1)) + 1;
  return clamp ? clampD(d) : d;
}

export function initStability(G) {
  return Math.max(W[G - 1], 0.001);
}

/**
 * One counted review.
 * @param {null|{S:number,D:number}} state  null for a first review
 * @param {1|2|3|4} G  grade
 * @param {number} t  elapsed days since the last counted review
 * @returns {{S:number,D:number}}
 */
export function review(state, G, t) {
  if (!state) return { S: initStability(G), D: initDifficulty(G) };
  const { S, D } = state;
  const R = retrievability(t, S);
  let S2;
  if (G === 1) {
    const sf = W[11] * Math.pow(D, -W[12]) * (Math.pow(S + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R));
    S2 = Math.min(sf, S / Math.exp(W[17] * W[18]));
  } else {
    const hard = G === 2 ? W[15] : 1;
    const easy = G === 4 ? W[16] : 1;
    S2 = S * (1 + Math.exp(W[8]) * (11 - D) * Math.pow(S, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * hard * easy);
  }
  // Difficulty: linear damping, then mean reversion towards the UNCLAMPED D0(Easy), as in the
  // reference implementation. Uses the old D for S above.
  const dD = -W[6] * (G - 3);
  const Dp = D + dD * (10 - D) / 9;
  const D2 = clampD(W[7] * initDifficulty(4, false) + (1 - W[7]) * Dp);
  return { S: Math.max(0.001, S2), D: D2 };
}

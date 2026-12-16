// Trivial generator for the demo pack and tests. Invented content, no course text.

import { rng } from '../util.js';

const divisorsOf3600 = (() => { const d = []; for (let i = 1; i <= 3600; i++) if (3600 % i === 0) d.push(i); return d; })();

export const signalPeriod = {
  id: 'demo.signalPeriod',
  accepts(params) {
    const { min, max } = params || {};
    return Number.isInteger(min) && Number.isInteger(max) && min >= 1 && max >= min && divisorsOf3600.some(d => d >= min && d <= max);
  },
  make(params, seed) {
    const r = rng(seed);
    const pool = divisorsOf3600.filter(d => d >= params.min && d <= params.max);
    const p = pool[Math.floor(r() * pool.length)];
    const n = 3600 / p;
    return {
      prompt: `A lighthouse lamp flashes once every ${p} seconds. How many flashes does it show in one hour?`,
      inputs: [{ id: 'n', label: 'Flashes per hour', kind: 'int' }],
      answer: { n },
      check: (input) => Number(String(input?.n ?? '').trim()) === n,
      steps: [`One hour has 3600 seconds.`, `3600 / ${p} = ${n}`, `Answer: ${n} flashes.`],
      stepPoints: [1, 1, 1],
      instance: { p },
    };
  },
};

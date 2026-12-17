// Exercise generators for discrete mathematics: sums, sets, relations, logic, number systems, functions,
// residue classes, primes, gcd, floor and mod, Euler phi, RSA key generation and shift ciphers.
// Generic mathematics only. Pure and deterministic per seed, same contract as demo.js.

import { rng } from '../util.js';

// ---------- small helpers ----------

const str = (v) => String(v ?? '').trim();
const MINUS = /[−\u2012\u2010\u2011]/g;
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const mod = (a, n) => ((a % n) + n) % n;
const isPrime = (n) => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
const primesBetween = (lo, hi) => { const out = []; for (let p = Math.max(2, lo); p <= hi; p++) if (isPrime(p)) out.push(p); return out; };
const par = (x) => (x < 0 ? `(${x})` : `${x}`);
const signed = (x) => (x < 0 ? `- ${-x}` : `+ ${x}`);
const isInt = (x) => Number.isInteger(x);
const intIn = (x, lo, hi) => isInt(x) && x >= lo && x <= hi;
const listOf = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** Integer from typed input: tolerates spaces, a leading plus and typographic minus signs. NaN if not an integer. */
function toInt(v) {
  const s = str(v).replace(MINUS, '-').replace(/\s+/g, '').replace(/^\+/, '');
  return /^-?\d+$/.test(s) ? Number(s) : NaN;
}
/** Decimal number from typed input, comma or point as separator. */
function toNum(v) {
  const s = str(v).replace(MINUS, '-').replace(/\s+/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
/** Bit string from typed input: spaces, a 0b prefix and a trailing _2 or (2) are ignored. Null if not binary. */
function toBits(v) {
  const s = str(v).replace(/\s+/g, '').replace(/^0b/i, '').replace(/(_\{?2\}?|\(2\))$/, '');
  return /^[01]+$/.test(s) ? s : null;
}
const bitsValue = (v) => { const b = toBits(v); return b === null ? NaN : parseInt(b, 2); };
function toHex(v) {
  const s = str(v).replace(/\s+/g, '').replace(/^0x/i, '').replace(/(_\{?16\}?|\(16\))$/, '').toUpperCase();
  return /^[0-9A-F]+$/.test(s) ? s.replace(/^0+(?=.)/, '') : null;
}
function yesNo(v) {
  const s = str(v).toLowerCase();
  if (/^(y|yes|j|ja|true|1)$/.test(s)) return true;
  if (/^(n|no|nein|false|0)$/.test(s)) return false;
  return null;
}
const YN = (b) => (b ? 'yes' : 'no');
/** Set of integers from typed input like "{1, 3, 5}"; "{}", "empty" or the empty-set sign give []. */
function toSet(v) {
  const s = str(v);
  if (/^(\{\s*\}|∅|empty|empty set)$/i.test(s)) return [];
  const m = s.match(/-?\d+/g);
  if (!m) return null;
  return [...new Set(m.map(Number))].sort((a, b) => a - b);
}
const fmtSet = (arr) => (arr.length ? `{${arr.join(', ')}}` : '{}');
const sameSet = (v, arr) => { const x = toSet(v); return !!x && x.length === arr.length && x.every((e, i) => e === arr[i]); };
const word = (v) => str(v).toLowerCase().replace(/\s+/g, '');
const nibbles = (b) => b.replace(/\B(?=(\d{4})+$)/g, ' ');

/** Euclid with non-negative remainders: rows [x, q, y, r] with x = q * y + r and 0 <= r < |y|. */
function euclidRows(a, b) {
  const rows = [];
  let x = a, y = b;
  while (y !== 0) {
    const r = mod(x, Math.abs(y));
    const q = (x - r) / y;
    rows.push([x, q, y, r]);
    x = y; y = r;
  }
  return { rows, g: Math.abs(x) };
}
const rowText = ([x, q, y, r]) => `${x} = ${par(q)} × ${par(y)} + ${r}`;

/**
 * Extended Euclid for a > b > 0 by back-substitution, as done by hand.
 * Returns { rows, g, s, t, back } with g = s * a + t * b and back the substitution lines.
 */
function extEuclid(a, b) {
  const { rows, g } = euclidRows(a, b);
  const seq = [a, b, ...rows.map(r => r[3])];      // a, b, r1, r2, ..., g, 0
  const q = rows.map(r => r[1]);                    // seq[i] = q[i] * seq[i+1] + seq[i+2]
  const k = seq.length - 2;                         // seq[k] = g
  const back = [];
  if (k < 2) return { rows, g, s: 0, t: 1, back: [`${b} divides ${a}, so gcd = ${b} = 0 × ${a} + 1 × ${b}`] };
  let i = k - 2, x = 1, y = -q[k - 2];              // g = x * seq[i] + y * seq[i+1]
  back.push(`${g} = ${seq[i]} ${signed(y)} × ${seq[i + 1]}`.replace('+ -', '- '));
  while (i > 0) {
    // seq[i+1] = seq[i-1] - q[i-1] * seq[i]
    const nx = y, ny = x - y * q[i - 1];
    back.push(`= ${x} × ${seq[i]} ${signed(y)} × (${seq[i - 1]} - ${q[i - 1]} × ${seq[i]}) = ${nx} × ${seq[i - 1]} ${signed(ny)} × ${seq[i]}`);
    x = nx; y = ny; i--;
  }
  return { rows, g, s: x, t: y, back };
}

// ---------- 1. sums in sigma notation ----------

const SUM_TERMS = [
  { id: 'i', tex: 'i', f: (i) => i, lo: 0, hi: 12 },
  { id: '2i', tex: '2i', f: (i) => 2 * i, lo: 0, hi: 12 },
  { id: '2i+1', tex: '2i + 1', f: (i) => 2 * i + 1, lo: 0, hi: 12 },
  { id: 'i2', tex: 'i^{2}', f: (i) => i * i, lo: 0, hi: 12 },
  { id: 'i(i+1)', tex: 'i(i + 1)', f: (i) => i * (i + 1), lo: 0, hi: 11 },
  { id: 'i(i-1)', tex: 'i(i - 1)', f: (i) => i * (i - 1), lo: 2, hi: 12 },
  { id: '2^i', tex: '2^{i}', f: (i) => 2 ** i, lo: 0, hi: 8 },
  { id: 'const', tex: null, f: null, lo: 1, hi: 8, constant: true },
];

export const sumNotation = {
  id: 'math.sumNotation',
  accepts(params) {
    const modes = listOf(params?.modes);
    return modes.length > 0 && modes.every(m => m === 'value' || m === 'limits');
  },
  make(params, seed) {
    const r = rng(seed);
    const mode = pick(r, listOf(params.modes));
    const pool = SUM_TERMS.filter(t => mode === 'value' || (!t.constant && t.id !== 'i'));
    const t = pick(r, pool);
    const c = int(r, 2, 9);
    const f = t.constant ? () => c : t.f;
    const tex = t.constant ? String(c) : t.tex;
    const count = mode === 'value' ? int(r, 3, 6) : int(r, 4, 6);
    const lo = mode === 'limits' ? Math.max(t.lo, 2) : t.lo;
    const m = int(r, lo, Math.min(t.hi - count + 1, 8));
    const n = m + count - 1;
    const terms = []; for (let i = m; i <= n; i++) terms.push(f(i));
    const total = terms.reduce((a, b) => a + b, 0);
    const sigma = `Σ_{i=${m}}^{${n}} ${tex}`;
    if (mode === 'value') {
      return {
        prompt: `Evaluate the sum ${sigma}.`, hint: 'Write out one term per index value, from the lower to the upper limit, then add them.',
        inputs: [{ id: 'v', label: 'Value of the sum', kind: 'int' }],
        answer: { v: total },
        check: (inp) => toInt(inp?.v) === total,
        steps: [
          `The index runs from i = ${m} to i = ${n}: ${count} terms.`,
          ...terms.map((x, j) => `i = ${m + j}: term ${x}`),
          `Sum: ${terms.join(' + ')} = ${total}`,
        ],
        stepPoints: [1, ...terms.map(() => null), 2],
        instance: { mode, term: t.id, m, n, total, c: t.constant ? c : null },
      };
    }
    return {
      prompt: `Write ${terms.join(' + ')} as Σ_{i=m}^{n} ${tex}. Find the lower limit m and the upper limit n.`, hint: 'Find the index value that produces the first term and the one that produces the last term.',
      inputs: [{ id: 'm', label: 'Lower limit m', kind: 'int' }, { id: 'n', label: 'Upper limit n', kind: 'int' }],
      answer: { m, n },
      check: (inp) => toInt(inp?.m) === m && toInt(inp?.n) === n,
      steps: [
        `First term ${terms[0]}: the term formula gives ${terms[0]} at i = ${m}.`,
        `Last term ${terms[count - 1]}: the term formula gives ${terms[count - 1]} at i = ${n}.`,
        `Check the count: ${n} - ${m} + 1 = ${count} terms.`,
        `Answer: m = ${m}, n = ${n}`,
      ],
      stepPoints: [1, 1, null, 1],
      instance: { mode, term: t.id, m, n, total },
    };
  },
};

// ---------- 2. set operations and counts ----------

export const setOps = {
  id: 'math.setOps',
  accepts(params) {
    const { maxElem, sizeMin, sizeMax } = params || {};
    return intIn(maxElem, 6, 20) && intIn(sizeMin, 2, 6) && intIn(sizeMax, sizeMin, 6) && sizeMax * 2 <= maxElem + 2;
  },
  make(params, seed) {
    const r = rng(seed);
    const draw = () => {
      const k = int(r, params.sizeMin, params.sizeMax);
      const s = new Set(); while (s.size < k) s.add(int(r, 1, params.maxElem));
      return [...s].sort((a, b) => a - b);
    };
    let A, B, inter, diffAB;
    do {
      A = draw(); B = draw();
      inter = A.filter(x => B.includes(x));
      diffAB = A.filter(x => !B.includes(x));
    } while (!inter.length || !diffAB.length);
    const union = [...new Set([...A, ...B])].sort((a, b) => a - b);
    const diffBA = B.filter(x => !A.includes(x));
    const op = pick(r, ['union', 'inter', 'diffAB', 'diffBA']);
    const OPS = {
      union: { sym: 'A ∪ B', res: union, why: 'every element that is in A or in B, each listed once' },
      inter: { sym: 'A ∩ B', res: inter, why: 'the elements that are in A and in B' },
      diffAB: { sym: 'A \\ B', res: diffAB, why: 'what A has and B lacks' },
      diffBA: { sym: 'B \\ A', res: diffBA, why: 'what B has and A lacks' },
    };
    const o = OPS[op];
    const countMode = pick(r, ['power', 'product']);
    const count = countMode === 'power' ? 2 ** A.length : A.length * B.length;
    const countSym = countMode === 'power' ? '|P(A)|' : '|A × B|';
    const countStep = countMode === 'power'
      ? `|A| = ${A.length}, so |P(A)| = 2^${A.length} = ${count}`
      : `|A| = ${A.length} and |B| = ${B.length}, so |A × B| = ${A.length} × ${B.length} = ${count}`;
    return {
      prompt: `Let A = ${fmtSet(A)} and B = ${fmtSet(B)}. Write down ${o.sym} as a set and compute ${countSym}.`, hint: 'Go through the elements one by one and decide membership. For counts: a power set has 2^n elements, a product |A| × |B|.',
      inputs: [{ id: 's', label: `${o.sym} (for example {1, 2})`, kind: 'text' }, { id: 'c', label: countSym, kind: 'int' }],
      answer: { s: fmtSet(o.res), c: count },
      check: (inp) => sameSet(inp?.s, o.res) && toInt(inp?.c) === count,
      steps: [
        `${o.sym} contains ${o.why}.`,
        `${o.sym} = ${fmtSet(o.res)}`,
        countStep,
        `Answer: ${o.sym} = ${fmtSet(o.res)}, ${countSym} = ${count}`,
      ],
      stepPoints: [null, 2, 1, null],
      instance: { A, B, op, countMode, count },
    };
  },
};

// ---------- 3. properties of a relation ----------

function relProps(n, R) {
  const has = (x, y) => R.some(([a, b]) => a === x && b === y);
  const els = Array.from({ length: n }, (_, i) => i + 1);
  const missingRefl = els.find(x => !has(x, x));
  const asym = R.find(([a, b]) => !has(b, a));
  let trans = null;
  for (const [a, b] of R) { for (const [c, d] of R) if (b === c && !has(a, d)) { trans = [a, b, d]; break; } if (trans) break; }
  return { refl: missingRefl === undefined, sym: !asym, trans: !trans, missingRefl, asym, transFail: trans };
}

export const relationProps = {
  id: 'math.relationProps',
  accepts(params) { const s = listOf(params?.sizes); return s.length > 0 && s.every(n => n === 3 || n === 4); },
  make(params, seed) {
    const r = rng(seed);
    const n = pick(r, listOf(params.sizes));
    const els = Array.from({ length: n }, (_, i) => i + 1);
    const kind = pick(r, ['equiv', 'near', 'near', 'random']);
    let R = [];
    if (kind === 'random') {
      for (const x of els) for (const y of els) if ((x === y && r() < 0.7) || (x !== y && r() < 0.3)) R.push([x, y]);
      if (!R.length) R.push([1, 1]);
    } else {
      const block = els.map(() => int(r, 0, n - 1));
      for (const x of els) for (const y of els) if (block[x - 1] === block[y - 1]) R.push([x, y]);
      if (kind === 'near') {
        if (r() < 0.5 && R.length > n) { const off = R.filter(([a, b]) => a !== b); const drop = pick(r, off); R = R.filter(p => p !== drop); }
        else {
          const absent = []; for (const x of els) for (const y of els) if (!R.some(([a, b]) => a === x && b === y)) absent.push([x, y]);
          if (absent.length) R.push(pick(r, absent)); else R = R.filter(([a, b]) => !(a === n && b === n));
        }
      }
    }
    R.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const pr = relProps(n, R);
    const equiv = pr.refl && pr.sym && pr.trans;
    const pairs = R.map(([a, b]) => `(${a}, ${b})`).join(', ');
    const steps = [
      pr.refl ? `Reflexive: every (x, x) with x in M is in R.` : `Not reflexive: (${pr.missingRefl}, ${pr.missingRefl}) is missing.`,
      pr.sym ? `Symmetric: for every (x, y) in R the pair (y, x) is in R too.` : `Not symmetric: (${pr.asym[0]}, ${pr.asym[1]}) is in R but (${pr.asym[1]}, ${pr.asym[0]}) is not.`,
      pr.trans ? `Transitive: whenever (x, y) and (y, z) are in R, (x, z) is in R.` : `Not transitive: (${pr.transFail[0]}, ${pr.transFail[1]}) and (${pr.transFail[1]}, ${pr.transFail[2]}) are in R but (${pr.transFail[0]}, ${pr.transFail[2]}) is not.`,
      `Answer: reflexive ${YN(pr.refl)}, symmetric ${YN(pr.sym)}, transitive ${YN(pr.trans)}, equivalence relation ${YN(equiv)}`,
    ];
    const ans = { refl: YN(pr.refl), sym: YN(pr.sym), trans: YN(pr.trans), equiv: YN(equiv) };
    return {
      prompt: `Let M = ${fmtSet(els)} and R = {${pairs}} ⊆ M × M. Is R reflexive, symmetric, transitive, and an equivalence relation? Enter yes or no for each.`, hint: 'Check every (x, x), then look for a pair whose swap is missing, then for two chained pairs (x, y), (y, z) without (x, z).',
      inputs: [
        { id: 'refl', label: 'Reflexive (yes/no)', kind: 'text' }, { id: 'sym', label: 'Symmetric (yes/no)', kind: 'text' },
        { id: 'trans', label: 'Transitive (yes/no)', kind: 'text' }, { id: 'equiv', label: 'Equivalence relation (yes/no)', kind: 'text' },
      ],
      answer: ans,
      check: (inp) => ['refl', 'sym', 'trans', 'equiv'].every(k => yesNo(inp?.[k]) === (ans[k] === 'yes')),
      steps,
      stepPoints: [1, 1, 1, 1],
      instance: { n, R, equiv },
    };
  },
};

// ---------- 4. truth tables ----------

const OPS = { and: ['∧', (a, b) => a && b], or: ['∨', (a, b) => a || b], imp: ['⇒', (a, b) => !a || b], iff: ['⇔', (a, b) => a === b] };
const V = (v) => ({ v });
const N = (x) => ({ not: x });
const B2 = (op, l, rr) => ({ op, l, r: rr });
function evalF(node, env) {
  if (node.v) return env[node.v];
  if (node.not) return !evalF(node.not, env);
  return OPS[node.op][1](evalF(node.l, env), evalF(node.r, env));
}
function fmtF(node) {
  if (node.v) return node.v;
  if (node.not) return node.not.v || node.not.not ? `¬${fmtF(node.not)}` : `¬(${fmtF(node.not)})`;
  const w = (x) => (x.op ? `(${fmtF(x)})` : fmtF(x));
  return `${w(node.l)} ${OPS[node.op][0]} ${w(node.r)}`;
}

export const truthTable = {
  id: 'math.truthTable',
  accepts(params) { const v = listOf(params?.vars); return v.length > 0 && v.every(n => n === 2 || n === 3); },
  make(params, seed) {
    const r = rng(seed);
    const nv = pick(r, listOf(params.vars));
    const names = nv === 2 ? ['A', 'B'] : ['A', 'B', 'C'];
    const lit = () => (r() < 0.3 ? N(V(pick(r, names))) : V(pick(r, names)));
    const op = () => pick(r, ['and', 'or', 'imp', 'iff']);
    const x = pick(r, names); const y = pick(r, names.filter(n => n !== x));
    const used = (node, acc = new Set()) => { if (node.v) acc.add(node.v); else if (node.not) used(node.not, acc); else { used(node.l, acc); used(node.r, acc); } return acc; };
    const sameKids = (node) => (node.v ? false : node.not ? sameKids(node.not) : fmtF(node.l) === fmtF(node.r) || sameKids(node.l) || sameKids(node.r));
    let F;
    for (let tries = 0; ; tries++) {
      const shape = r();
      if (shape < 0.25) {
        const special = [
          () => B2('or', B2('imp', V(x), V(y)), B2('imp', V(y), V(x))),
          () => B2('imp', B2('and', V(x), V(y)), V(x)),
          () => B2('imp', V(x), B2('or', V(x), V(y))),
          () => B2('and', B2('and', V(x), N(V(y))), B2('imp', V(x), V(y))),
          () => B2('and', N(B2('or', V(x), V(y))), V(x)),
          () => { const inner = B2(op(), V(x), V(y)); return B2(r() < 0.5 ? 'or' : 'and', inner, N(inner)); },
        ];
        F = pick(r, special)();
        if (nv === 2) break;
        continue;
      }
      F = nv === 2 ? B2(op(), lit(), B2(op(), lit(), lit())) : B2(op(), B2(op(), V('A'), lit()), B2(op(), lit(), V('C')));
      if (used(F).size === nv && !sameKids(F)) break;
      if (tries > 50) { F = nv === 2 ? B2('imp', V('A'), B2('or', N(V('B')), V('A'))) : B2('and', B2('or', V('A'), V('B')), B2('imp', V('B'), V('C'))); break; }
    }
    const rows = [];
    for (let i = 0; i < 2 ** nv; i++) {
      const env = {}; names.forEach((n, j) => { env[n] = !!((i >> j) & 1); });
      rows.push({ bits: names.map(n => (env[n] ? 1 : 0)).join(''), val: evalF(F, env) ? 1 : 0 });
    }
    const col = rows.map(x => x.val).join('');
    const cls = /^1+$/.test(col) ? 'tautology' : /^0+$/.test(col) ? 'contradiction' : 'neither';
    const order = rows.map(x => x.bits).join(', ');
    const clsOf = (v) => { const s = str(v).toLowerCase(); return /^t(aut(ology)?)?$/.test(s) ? 'tautology' : /^c(ontra(diction)?)?$/.test(s) ? 'contradiction' : /^n(either|one)?$/.test(s) ? 'neither' : null; };
    return {
      prompt: `Build the truth table of ${fmtF(F)}. Take the rows in the order ${names.join('')} = ${order}, so ${names[0]} changes fastest (1 = true), and enter the result column as one bit string. Then classify the formula: tautology, contradiction or neither.`, hint: 'Evaluate the inner brackets first, row by row. Remember: an implication is false only for true premise and false conclusion.',
      inputs: [{ id: 'col', label: `Result column (${rows.length} bits)`, kind: 'int' }, { id: 'cls', label: 'Tautology, contradiction or neither', kind: 'text' }],
      answer: { col, cls },
      check: (inp) => str(inp?.col).replace(/[\s,]+/g, '') === col && clsOf(inp?.cls) === cls,
      steps: [
        ...rows.map(x => `${names.map((n, j) => `${n} = ${x.bits[j]}`).join(', ')}: ${x.val}`),
        `Column ${col}: ${cls}`,
      ],
      stepPoints: [...rows.map(() => null), 2],
      instance: { vars: nv, formula: fmtF(F), col, cls },
    };
  },
};

// ---------- 5. decimal to binary, greedy method ----------

export const greedyBinary = {
  id: 'math.greedyBinary',
  accepts(params) { const { min, max } = params || {}; return intIn(min, 2, 4095) && intIn(max, min, 4095); },
  make(params, seed) {
    const r = rng(seed);
    const d0 = int(r, params.min, params.max);
    let d = d0; const used = []; const steps = [];
    while (d > 0) {
      let i = 0; while (2 ** (i + 1) <= d) i++;
      used.push(i);
      steps.push(`2^${i} = ${2 ** i} ≤ ${d} < ${2 ** (i + 1)} = 2^${i + 1}: set bit ${i}, d = ${d} - ${2 ** i} = ${d - 2 ** i}`);
      d -= 2 ** i;
    }
    const bits = Array.from({ length: used[0] + 1 }, (_, k) => (used.includes(used[0] - k) ? '1' : '0')).join('');
    steps.push(`d = 0, stop. Answer: ${bits} (check: ${used.map(i => 2 ** i).join(' + ')} = ${d0})`);
    return {
      prompt: `Convert ${d0}_{10} to binary with the greedy method: find the largest power of two not above the number, set that bit to 1, subtract it, and repeat until 0 is left.`, hint: 'Write down the powers of two up to the number, then subtract the largest one that fits again and again.',
      inputs: [{ id: 'b', label: 'Binary number', kind: 'int' }],
      answer: { b: bits },
      check: (inp) => bitsValue(inp?.b) === d0,
      steps,
      stepPoints: steps.map(() => 1),
      instance: { d: d0, bits },
    };
  },
};

// ---------- 6. conversions between bases ----------

const HEX = '0123456789ABCDEF';
const BASE_MODES = ['bin2dec', 'binfrac', 'hex2dec', 'bin2hex', 'hex2bin'];

export const baseConvert = {
  id: 'math.baseConvert',
  accepts(params) { const m = listOf(params?.modes); return m.length > 0 && m.every(x => BASE_MODES.includes(x)); },
  make(params, seed) {
    const r = rng(seed);
    const mode = pick(r, listOf(params.modes));
    if (mode === 'bin2dec') {
      const len = int(r, 6, 10); const v = int(r, 2 ** (len - 1), 2 ** len - 1); const b = v.toString(2);
      const parts = [...b].map((c, i) => (c === '1' ? 2 ** (len - 1 - i) : 0)).filter(Boolean);
      return {
        prompt: `Convert ${nibbles(b)}_{2} to decimal.`, hint: 'Write the power of two above each digit, from 1 on the right, and add those under the ones.', inputs: [{ id: 'v', label: 'Decimal value', kind: 'int' }],
        answer: { v }, check: (inp) => toInt(inp?.v) === v,
        steps: [`Weights of the 1 bits from the left: ${parts.join(', ')}`, `Sum: ${parts.join(' + ')} = ${v}`],
        stepPoints: [1, 1], instance: { mode, value: v, bits: b },
      };
    }
    if (mode === 'binfrac') {
      const ip = int(r, 1, 7); const fl = int(r, 2, 3); const fp = int(r, 1, 2 ** fl - 1);
      const ib = ip.toString(2); const fb = fp.toString(2).padStart(fl, '0');
      const v = ip + fp / 2 ** fl;
      const parts = [...ib].map((c, i) => (c === '1' ? 2 ** (ib.length - 1 - i) : 0)).filter(Boolean)
        .concat([...fb].map((c, i) => (c === '1' ? 1 / 2 ** (i + 1) : 0)).filter(Boolean));
      return {
        prompt: `Convert ${ib}.${fb}_{2} to decimal.`, hint: 'Before the point the weights are 1, 2, 4, ...; after it 1/2, 1/4, 1/8.', inputs: [{ id: 'v', label: 'Decimal value', kind: 'text' }],
        answer: { v: String(v) }, check: (inp) => Math.abs(toNum(inp?.v) - v) < 1e-9,
        steps: [`Places before the point weigh 2^0, 2^1, ...; places after it weigh 2^-1 = 0.5, 2^-2 = 0.25, 2^-3 = 0.125.`, `Sum: ${parts.join(' + ')} = ${v}`],
        stepPoints: [1, 1], instance: { mode, value: v },
      };
    }
    if (mode === 'hex2dec') {
      const len = int(r, 2, 3); const v = int(r, 16 ** (len - 1), 16 ** len - 1); const h = v.toString(16).toUpperCase();
      const terms = [...h].map((c, i) => `${HEX.indexOf(c)} × 16^${h.length - 1 - i}`);
      return {
        prompt: `Convert ${h}_{16} to decimal.`, hint: 'A to F stand for 10 to 15; multiply each digit by its power of 16.', inputs: [{ id: 'v', label: 'Decimal value', kind: 'int' }],
        answer: { v }, check: (inp) => toInt(inp?.v) === v,
        steps: [`Digits A to F stand for 10 to 15.`, `${terms.join(' + ')} = ${v}`],
        stepPoints: [1, 1], instance: { mode, value: v, hex: h },
      };
    }
    if (mode === 'bin2hex') {
      const len = pick(r, [8, 12]); const v = int(r, 2 ** (len - 4), 2 ** len - 1); const b = v.toString(2).padStart(len, '0');
      const h = v.toString(16).toUpperCase();
      const groups = b.match(/.{4}/g);
      return {
        prompt: `Convert ${nibbles(b)}_{2} to hexadecimal.`, hint: 'Split the bits into groups of four from the right; each group is one hex digit.', inputs: [{ id: 'h', label: 'Hexadecimal number', kind: 'text' }],
        answer: { h }, check: (inp) => toHex(inp?.h) === h,
        steps: [`Split into nibbles of four bits: ${groups.join(' ')}`, `Each nibble is one hex digit: ${groups.map(g => HEX[parseInt(g, 2)]).join(' ')}`, `Answer: ${h}`],
        stepPoints: [1, 1, null], instance: { mode, value: v },
      };
    }
    const v = int(r, 16, 255); const h = v.toString(16).toUpperCase(); const b = v.toString(2).padStart(8, '0');
    return {
      prompt: `Convert ${h}_{16} to binary.`, hint: 'Each hex digit becomes exactly four bits.', inputs: [{ id: 'b', label: 'Binary number', kind: 'int' }],
      answer: { b }, check: (inp) => bitsValue(inp?.b) === v,
      steps: [`Each hex digit becomes one nibble: ${[...h].map(c => `${c} = ${HEX.indexOf(c).toString(2).padStart(4, '0')}`).join(', ')}`, `Answer: ${b}`],
      stepPoints: [2, null], instance: { mode, value: v },
    };
  },
};

// ---------- 7. 8-bit two's complement ----------

export const twosComplement = {
  id: 'math.twosComplement',
  accepts(params) { const m = listOf(params?.modes); return params?.bits === 8 && m.length > 0 && m.every(x => x === 'decode' || x === 'encode'); },
  make(params, seed) {
    const r = rng(seed);
    const mode = pick(r, listOf(params.modes));
    const v = r() < 0.75 ? int(r, -128, -1) : int(r, 0, 127);
    const pattern = (v < 0 ? v + 256 : v).toString(2).padStart(8, '0');
    if (mode === 'decode') {
      const terms = [...pattern].map((c, i) => (c === '1' ? (i === 0 ? -128 : 2 ** (7 - i)) : 0)).filter(x => x !== 0);
      const steps = [
        pattern[0] === '1' ? `Leading bit is 1: the number is negative and that bit weighs -2^7 = -128.` : `Leading bit is 0: the number is not negative.`,
        `Value: ${terms.length ? terms.join(' + ').replace(/\+ -/g, '- ') : '0'} = ${v}`,
      ];
      if (v < 0) {
        const inv = [...pattern].map(c => (c === '1' ? '0' : '1')).join('');
        steps.push(`Check: invert ${nibbles(inv)}, add 1: ${nibbles((parseInt(inv, 2) + 1).toString(2).padStart(8, '0'))} = ${-v}, so the value is ${v}`);
      }
      return {
        prompt: `Interpret ${nibbles(pattern)}_{2} in 8-bit two's complement. Which decimal value does it encode?`, hint: 'The leftmost bit weighs minus 128, all other bits their usual positive weights.',
        inputs: [{ id: 'v', label: 'Decimal value', kind: 'text' }],
        answer: { v }, check: (inp) => toInt(inp?.v) === v,
        steps, stepPoints: steps.map((_, i) => (i === 1 ? 2 : 1)), instance: { mode, value: v, pattern },
      };
    }
    const absBits = Math.abs(v).toString(2).padStart(8, '0');
    const steps = v >= 0
      ? [`${v} is not negative: write it in binary with leading zeros to 8 bits: ${nibbles(absBits)}`, `Answer: ${pattern}`]
      : [
        `Binary of |${v}| = ${-v} with 8 bits: ${nibbles(absBits)}`,
        `Invert every bit: ${nibbles([...absBits].map(c => (c === '1' ? '0' : '1')).join(''))}`,
        `Add 1: ${nibbles(pattern)}. Answer: ${pattern}`,
      ];
    return {
      prompt: `Give the 8-bit two's complement pattern of ${v}.`, hint: 'Write the absolute value with 8 bits. For a negative number invert every bit and add 1.',
      inputs: [{ id: 'b', label: 'All 8 bits', kind: 'int' }],
      answer: { b: pattern },
      check: (inp) => toBits(inp?.b) === pattern,
      steps, stepPoints: steps.map(() => 1), instance: { mode, value: v, pattern },
    };
  },
};

// ---------- 8. injective, surjective, bijective on finite sets ----------

export const funcProps = {
  id: 'math.funcProps',
  accepts(params) { const s = listOf(params?.sizes); return s.length > 0 && s.every(n => n === 3 || n === 4); },
  make(params, seed) {
    const r = rng(seed);
    const m = pick(r, listOf(params.sizes));
    const k = r() < 0.4 ? m : pick(r, listOf(params.sizes));
    const A = Array.from({ length: m }, (_, i) => i + 1);
    const Bs = 'abcd'.slice(0, k).split('');
    let img;
    if (m === k && r() < 0.45) { img = Bs.slice(); for (let i = img.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [img[i], img[j]] = [img[j], img[i]]; } }
    else img = A.map(() => pick(r, Bs));
    const inj = new Set(img).size === img.length;
    const surj = Bs.every(b => img.includes(b));
    const bij = inj && surj;
    const clash = inj ? null : (() => { for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) if (img[i] === img[j]) return [i + 1, j + 1]; return null; })();
    const missed = Bs.find(b => !img.includes(b));
    const table = A.map((a, i) => `f(${a}) = ${img[i]}`).join(', ');
    const ans = { inj: YN(inj), surj: YN(surj), bij: YN(bij) };
    return {
      prompt: `Let f: {${A.join(', ')}} → {${Bs.join(', ')}} be given by ${table}. Is f injective, surjective, bijective? Enter yes or no for each.`, hint: 'Look for two arguments with the same value (injective?) and for a codomain element nobody maps to (surjective?).',
      inputs: [{ id: 'inj', label: 'Injective (yes/no)', kind: 'text' }, { id: 'surj', label: 'Surjective (yes/no)', kind: 'text' }, { id: 'bij', label: 'Bijective (yes/no)', kind: 'text' }],
      answer: ans,
      check: (inp) => ['inj', 'surj', 'bij'].every(x => yesNo(inp?.[x]) === (ans[x] === 'yes')),
      steps: [
        inj ? `Injective: no two arguments share a value.` : `Not injective: f(${clash[0]}) = f(${clash[1]}) = ${img[clash[0] - 1]}.`,
        surj ? `Surjective: no codomain element is missed.` : `Not surjective: ${missed} has no preimage.`,
        `Bijective means both. Answer: injective ${ans.inj}, surjective ${ans.surj}, bijective ${ans.bij}`,
      ],
      stepPoints: [1, 1, 1],
      instance: { m, k, img },
    };
  },
};

// ---------- 9. arithmetic in Z/nZ and its units ----------

export const unitsOfZn = {
  id: 'math.unitsOfZn',
  accepts(params) { const { min, max } = params || {}; const m = listOf(params?.modes); return intIn(min, 3, 30) && intIn(max, min, 30) && m.length > 0 && m.every(x => x === 'arith' || x === 'units'); },
  make(params, seed) {
    const r = rng(seed);
    const mode = pick(r, listOf(params.modes));
    const n = int(r, params.min, params.max);
    if (mode === 'arith') {
      const a = int(r, -n, 3 * n), b = int(r, n, 3 * n);
      const s = mod(a + b, n), p = mod(a * b, n);
      return {
        prompt: `In ℤ/${n}ℤ compute [${a}] + [${b}] and [${a}] × [${b}]. Give each result as [r] with 0 ≤ r < ${n} and enter r.`, hint: 'Calculate with the representatives as usual, then take the remainder on division by n.',
        inputs: [{ id: 's', label: 'Sum: r', kind: 'int' }, { id: 'p', label: 'Product: r', kind: 'int' }],
        answer: { s, p },
        check: (inp) => toInt(inp?.s) === s && toInt(inp?.p) === p,
        steps: [
          `Add representatives: ${a} + ${b} = ${a + b}, and ${a + b} mod ${n} = ${s}, so [${s}].`,
          `Multiply representatives: ${a} × ${b} = ${a * b}, and ${a * b} mod ${n} = ${p}, so [${p}].`,
          `Answer: sum [${s}], product [${p}]`,
        ],
        stepPoints: [1, 1, null],
        instance: { mode, n, a, b },
      };
    }
    const units = []; for (let a = 1; a < n; a++) if (gcd(a, n) === 1) units.push(a);
    const non = []; for (let a = 0; a < n; a++) if (gcd(a, n) !== 1) non.push(a);
    return {
      prompt: `Which residue classes [a] with 0 ≤ a < ${n} are units of ℤ/${n}ℤ, that is, have a multiplicative inverse? Enter the representatives a as a set, and the number of units.`, hint: 'A class has a multiplicative inverse exactly when its representative shares no factor with n.',
      inputs: [{ id: 'u', label: 'Units as a set, for example {1, 5}', kind: 'text' }, { id: 'c', label: 'Number of units', kind: 'int' }],
      answer: { u: fmtSet(units), c: units.length },
      check: (inp) => sameSet(inp?.u, units) && toInt(inp?.c) === units.length,
      steps: [
        `[a] has an inverse if and only if gcd(a, ${n}) = 1.`,
        `gcd is greater than 1 for a in ${fmtSet(non)}.`,
        `Answer: units ${fmtSet(units)}, ${units.length} of them`,
      ],
      stepPoints: [1, null, 2],
      instance: { mode, n, units },
    };
  },
};

// ---------- 10. prime factorisation with the square-root stopping rule ----------

const SUP = { '\u2070': '0', '\u00b9': '1', '\u00b2': '2', '\u00b3': '3', '\u2074': '4', '\u2075': '5', '\u2076': '6', '\u2077': '7', '\u2078': '8', '\u2079': '9' };
function parseFactors(v) {
  const s = str(v).replace(/[\u2070\u00b9\u00b2\u00b3\u2074-\u2079]+/g, (m) => '^' + [...m].map(ch => SUP[ch]).join('')).replace(/[\u00b7\u22c5*×x]/gi, ' ').replace(/\s*\^\s*/g, '^');
  const toks = s.split(/[\s,]+/).filter(Boolean);
  const out = [];
  for (const t of toks) {
    const m = /^(\d+)(?:\^(\d+))?$/.exec(t);
    if (!m) return null;
    const e = m[2] ? Number(m[2]) : 1;
    if (e > 20) return null;
    for (let i = 0; i < e; i++) out.push(Number(m[1]));
  }
  return out.sort((a, b) => a - b);
}
const fmtFactors = (fs) => {
  const cnt = new Map(); for (const p of fs) cnt.set(p, (cnt.get(p) || 0) + 1);
  return [...cnt].map(([p, e]) => (e > 1 ? `${p}^${e}` : `${p}`)).join(' × ');
};

export const primeFactor = {
  id: 'math.primeFactor',
  accepts(params) { const { min, max } = params || {}; return intIn(min, 4, 5000) && intIn(max, min + 20, 5000); },
  make(params, seed) {
    const r = rng(seed);
    let n;
    const primes = primesBetween(params.min, params.max);
    if (primes.length && r() < 0.3) n = pick(r, primes);
    else {
      do {
        n = 1; const small = [2, 2, 2, 3, 3, 5, 7, 11, 13];
        while (n < params.min) n *= pick(r, small);
      } while (n > params.max || isPrime(n));
    }
    const fs = []; const steps = []; let m = n;
    for (let p = 2; p * p <= m;) {
      if (m % p === 0) { steps.push(`${m} / ${p} = ${m / p}`); fs.push(p); m /= p; }
      else p++;
    }
    const root = Math.floor(Math.sqrt(m));
    const tested = primesBetween(2, root);
    if (fs.length === 0) {
      steps.push(`√${n} ≈ ${Math.sqrt(n).toFixed(1)}, so only primes up to ${root} need testing: ${tested.join(', ') || 'none'}.`);
      steps.push(`None of them divides ${n}, so ${n} is prime. Answer: ${n}`);
    } else {
      if (m > 1) { steps.push(m < 4 ? `${m} is prime.` : `${m} has no prime divisor up to √${m} ≈ ${Math.sqrt(m).toFixed(1)}, so ${m} is prime.`); fs.push(m); }
      steps.push(`Answer: ${n} = ${fmtFactors(fs)}`);
    }
    const answer = fs.length === 0 ? String(n) : fmtFactors(fs);
    const all = fs.length ? fs.slice().sort((a, b) => a - b) : [n];
    return {
      prompt: `Find the prime factorisation of ${n}. If ${n} is prime, show it with trial division up to √${n} and enter ${n} itself.`, hint: 'Try 2, 3, 5, 7, ... as divisors; keep dividing the quotient, and once p × p is larger than the rest, the rest is prime.',
      inputs: [{ id: 'f', label: 'Factorisation, for example 2^3 × 5', kind: 'text' }],
      answer: { f: answer },
      check: (inp) => { const got = parseFactors(inp?.f); return !!got && got.length === all.length && got.every((x, i) => x === all[i]); },
      steps,
      stepPoints: steps.map((_, i) => (i === steps.length - 1 ? 2 : 1)),
      instance: { n, factors: all, prime: fs.length === 0 },
    };
  },
};

// ---------- 11. gcd with the Euclidean algorithm ----------

export const euclid = {
  id: 'math.euclid',
  accepts(params) { const { min, max, negatives } = params || {}; return intIn(min, 2, 9999) && intIn(max, min + 10, 9999) && typeof negatives === 'boolean'; },
  make(params, seed) {
    const r = rng(seed);
    let a, b, res;
    do {
      const g = r() < 0.75 ? int(r, 2, 30) : 1;
      a = g * int(r, 2, Math.floor(params.max / g)); b = g * int(r, 2, Math.floor(params.max / g));
      if (Math.abs(a) < Math.abs(b)) [a, b] = [b, a];
      if (params.negatives) { if (r() < 0.4) a = -a; if (r() < 0.4) b = -b; }
      res = euclidRows(a, b);
    } while (Math.abs(a) < params.min || Math.abs(b) < params.min || Math.abs(a) > params.max || a === b || a === -b || res.rows.length < 2);
    const { rows, g } = res;
    return {
      prompt: `Compute gcd(${a}, ${b}) with the Euclidean algorithm. Keep every remainder non-negative.`, hint: 'Divide with remainder, continue with divisor and remainder, and stop at remainder 0.',
      inputs: [{ id: 'g', label: 'gcd', kind: 'int' }],
      answer: { g },
      check: (inp) => toInt(inp?.g) === g,
      steps: [...rows.map(rowText), `The last non-zero remainder is the gcd. Answer: gcd(${a}, ${b}) = ${g}`],
      stepPoints: [...rows.map(() => 1), 1],
      instance: { a, b, g, rows: rows.length },
    };
  },
};

// ---------- 12. extended Euclid and Bezout coefficients ----------

export const extEuclidGen = {
  id: 'math.extEuclid',
  accepts(params) { const { min, max } = params || {}; return intIn(min, 2, 9999) && intIn(max, min + 10, 9999); },
  make(params, seed) {
    const r = rng(seed);
    let a, b, e;
    do {
      a = int(r, params.min, params.max); b = int(r, params.min, params.max);
      if (a < b) [a, b] = [b, a];
      e = extEuclid(a, b);
    } while (a === b || a % b === 0 || e.rows.length > 6);
    const { rows, g, s, t, back } = e;
    return {
      prompt: `Use the extended Euclidean algorithm on a = ${a} and b = ${b}. Find gcd(a, b) and Bezout coefficients s, t so that s × a + t × b equals the gcd.`, hint: 'Run the Euclidean algorithm first. Then express the gcd through the line above it and replace remainders, working back up to a and b.',
      inputs: [{ id: 'g', label: 'gcd(a, b)', kind: 'int' }, { id: 's', label: 's', kind: 'text' }, { id: 't', label: 't', kind: 'text' }],
      answer: { g, s, t },
      check: (inp) => { const G = toInt(inp?.g), S = toInt(inp?.s), T = toInt(inp?.t); return G === g && isInt(S) && isInt(T) && S * a + T * b === g; },
      steps: [...rows.map(rowText), ...back, `Answer: gcd = ${g}, s = ${s}, t = ${t} (check: ${s} × ${a} ${signed(t)} × ${b} = ${g})`.replace('+ -', '- ')],
      stepPoints: [...rows.map((_, i) => (i === rows.length - 1 ? 1 : null)), ...back.map((_, i) => (i === back.length - 1 ? 2 : null)), null],
      instance: { a, b, g, s, t },
    };
  },
};

// ---------- 13. floor, mod and congruence classes ----------

export const modFloor = {
  id: 'math.modFloor',
  accepts(params) {
    const { min, max, nMax } = params || {}; const m = listOf(params?.modes);
    return intIn(min, -999, 0) && intIn(max, 10, 999) && intIn(nMax, 3, 30) && m.length > 0 && m.every(x => x === 'floorMod' || x === 'congruence');
  },
  make(params, seed) {
    const r = rng(seed);
    const mode = pick(r, listOf(params.modes));
    if (mode === 'floorMod') {
      let a; do { a = int(r, params.min, params.max); } while (a === 0);
      const b = int(r, 2, params.nMax);
      const q = Math.floor(a / b), rem = a - q * b;
      const quot = Number((a / b).toFixed(3));
      return {
        prompt: `Compute ⌊${a} / ${b}⌋ and ${a} mod ${b} with the floor formula a mod b = a - ⌊a / b⌋ × b.`, hint: 'The floor rounds down, also for negative numbers (towards minus infinity).',
        inputs: [{ id: 'q', label: `⌊${a} / ${b}⌋`, kind: 'text' }, { id: 'r', label: `${a} mod ${b}`, kind: 'int' }],
        answer: { q, r: rem },
        check: (inp) => toInt(inp?.q) === q && toInt(inp?.r) === rem,
        steps: [
          `${a} / ${b} = ${Number.isInteger(a / b) ? a / b : `${quot}${quot === a / b ? '' : '...'}`}`,
          `Round down to the next integer not above it: ⌊${a} / ${b}⌋ = ${q}`,
          `${a} mod ${b} = ${a} - ${par(q)} × ${b} = ${a} ${signed(-q * b)} = ${rem}`.replace('+ -', '- '),
          `Answer: ${q} and ${rem}`,
        ],
        stepPoints: [null, 1, 1, null],
        instance: { mode, a, b, q, r: rem },
      };
    }
    const n = int(r, 3, params.nMax);
    const a = int(r, params.min, params.max);
    const same = r() < 0.5;
    let b; do { b = same ? a + n * int(r, -6, 6) : int(r, params.min, params.max); } while (b === a || (!same && mod(b - a, n) === 0));
    const rep = mod(a, n);
    const cong = mod(b - a, n) === 0;
    return {
      prompt: `Work modulo n = ${n}. Which class [r] with 0 ≤ r < ${n} contains ${a}? Is ${a} ≡ ${b} mod ${n}? Enter r and yes or no.`, hint: 'The class is given by the remainder in 0, ..., n - 1; two numbers are congruent when n divides their difference.',
      inputs: [{ id: 'r', label: 'Representative r', kind: 'int' }, { id: 'c', label: `${a} ≡ ${b} mod ${n} (yes/no)`, kind: 'text' }],
      answer: { r: rep, c: YN(cong) },
      check: (inp) => toInt(inp?.r) === rep && yesNo(inp?.c) === cong,
      steps: [
        `${a} = ${par(Math.floor(a / n))} × ${n} + ${rep}, so ${a} lies in [${rep}].`,
        `${b} - ${par(a)} = ${b - a}; ${n} ${cong ? 'divides' : 'does not divide'} ${b - a}.`,
        `Answer: r = ${rep}, congruent: ${YN(cong)}`,
      ],
      stepPoints: [1, 1, null],
      instance: { mode, n, a, b, rep, cong },
    };
  },
};

// ---------- 14. Euler's phi ----------

export const eulerPhi = {
  id: 'math.eulerPhi',
  accepts(params) { const { max } = params || {}; return intIn(max, 30, 200); },
  make(params, seed) {
    const r = rng(seed);
    const kind = pick(r, ['prime', 'power', 'product', 'list']);
    let n, phi, steps;
    if (kind === 'prime') {
      n = pick(r, primesBetween(5, params.max)); phi = n - 1;
      steps = [`${n} is prime, so every a with 1 ≤ a < ${n} is coprime to it.`, `φ(${n}) = ${n} - 1 = ${phi}`];
    } else if (kind === 'power') {
      const opts = []; for (const p of [2, 3, 5, 7]) for (let k = 2; p ** k <= params.max; k++) opts.push([p, k]);
      const [p, k] = pick(r, opts); n = p ** k; phi = p ** (k - 1) * (p - 1);
      steps = [`${n} = ${p}^${k}. Exactly the multiples of ${p} share a factor with ${n}: there are ${n / p} of them up to ${n}.`, `φ(${n}) = ${n} - ${n / p} = ${phi}`];
    } else if (kind === 'product') {
      const opts = []; const ps = primesBetween(2, params.max);
      for (const p of ps) for (const q of ps) if (p < q && p * q <= params.max) opts.push([p, q]);
      const [p, q] = pick(r, opts); n = p * q; phi = (p - 1) * (q - 1);
      steps = [`${n} = ${p} × ${q} with distinct primes, and φ is multiplicative for coprime factors.`, `φ(${n}) = φ(${p}) × φ(${q}) = ${p - 1} × ${q - 1} = ${phi}`];
    } else {
      n = int(r, 6, 24);
      const cop = []; for (let a = 1; a <= n; a++) if (gcd(a, n) === 1) cop.push(a);
      phi = cop.length;
      steps = [`Integers up to ${n} that share no factor with it: ${fmtSet(cop)}`, `Count them: φ(${n}) = ${phi}`];
    }
    return {
      prompt: `Compute φ(${n}): how many integers among 1, 2, ..., ${n} are coprime to ${n}?`, hint: 'List the numbers from 1 to n that share no factor with n, or use the rules for primes, prime powers and products of coprime factors.',
      inputs: [{ id: 'phi', label: `φ(${n})`, kind: 'int' }],
      answer: { phi },
      check: (inp) => toInt(inp?.phi) === phi,
      steps,
      stepPoints: [1, 2],
      instance: { kind, n, phi },
    };
  },
};

// ---------- 15. RSA key generation ----------

export const rsaKeygen = {
  id: 'math.rsaKeygen',
  accepts(params) { const { minPrime, maxPrime } = params || {}; return intIn(minPrime, 3, 50) && intIn(maxPrime, minPrime + 6, 60) && primesBetween(minPrime, maxPrime).length >= 3; },
  make(params, seed) {
    const r = rng(seed);
    const ps = primesBetween(params.minPrime, params.maxPrime);
    let p, q, M, phi, e, d, ex;
    do {
      p = pick(r, ps); q = pick(r, ps);
      M = p * q; phi = (p - 1) * (q - 1);
      e = int(r, 3, Math.min(50, phi - 1));
      if (p === q || gcd(e, phi) !== 1) continue;
      ex = extEuclid(phi, e);
      d = mod(ex.t, phi);
    } while (p === q || gcd(e, phi) !== 1 || d === e || ex.rows.length < 2 || ex.rows.length > 6);
    const raw = ex.t;
    const steps = [
      `M = ${p} × ${q} = ${M}, φ(M) = (${p} - 1) × (${q} - 1) = ${p - 1} × ${q - 1} = ${phi}`,
      `gcd(${e}, ${phi}) = 1, so solve 1 = d × ${e} + x × ${phi} with the extended Euclidean algorithm.`,
      ...ex.rows.map(rowText),
      ...ex.back,
      raw < 0 ? `d = ${raw} is negative, so add φ(M): d = ${raw} + ${phi} = ${d}` : `d = ${raw} is already positive.`,
      `Check: ${e} × ${d} = ${e * d} = ${(e * d - 1) / phi} × ${phi} + 1. Keys: (${e}, ${M}) is public, (${d}, ${M}) stays private.`,
    ];
    const pts = [0.5, 1, ...ex.rows.map((_, i) => (i === ex.rows.length - 1 ? 1 : null)), ...ex.back.map((_, i) => (i === ex.back.length - 1 ? 2.5 : null)), 3, null];
    return {
      prompt: `RSA key generation with p = ${p}, q = ${q} and public exponent e = ${e}. Compute M, φ(M) and the private exponent d with 0 < d < φ(M) and e × d ≡ 1 mod φ(M).`, hint: 'M = p × q and φ(M) = (p - 1)(q - 1); then find d with the extended Euclidean algorithm on φ(M) and e, and make it positive.',
      inputs: [{ id: 'M', label: 'M', kind: 'int' }, { id: 'phi', label: 'φ(M)', kind: 'int' }, { id: 'd', label: 'd', kind: 'int' }],
      answer: { M, phi, d },
      check: (inp) => toInt(inp?.M) === M && toInt(inp?.phi) === phi && toInt(inp?.d) === d,
      steps,
      stepPoints: pts,
      instance: { p, q, e, M, phi, d },
    };
  },
};

// ---------- 16. shift cipher ----------

const WORDS = ['river', 'garden', 'window', 'planet', 'candle', 'forest', 'silver', 'number', 'bridge', 'orange', 'pocket',
  'summer', 'winter', 'travel', 'market', 'yellow', 'doctor', 'island', 'kitten', 'jungle', 'quartz', 'zebra', 'violin', 'harbor'];
const ALPHA = 'abcdefghijklmnopqrstuvwxyz';
const shift = (w, k) => [...w].map(c => ALPHA[mod(ALPHA.indexOf(c) + k, 26)]).join('');

export const caesar = {
  id: 'math.caesar',
  accepts(params) { const m = listOf(params?.modes); return m.length > 0 && m.every(x => ['enc', 'dec', 'crack'].includes(x)); },
  make(params, seed) {
    const r = rng(seed);
    const mode = pick(r, listOf(params.modes));
    const w = pick(r, WORDS); const k = int(r, 1, 25); const c = shift(w, k);
    const lines = (from, sgn) => [...from].map(ch => { const x = ALPHA.indexOf(ch); const raw = x + sgn * k; const y = mod(raw, 26); return `${ch} = ${x}, ${x} ${sgn > 0 ? '+' : '-'} ${k} = ${raw === y ? y : `${raw} ≡ ${y} mod 26`} → ${ALPHA[y]}`; });
    const table = 'Letters count from a = 0 to z = 25; all arithmetic is in ℤ/26ℤ.';
    if (mode === 'enc') {
      return {
        prompt: `Encrypt "${w}" with the shift cipher and key k = ${k}. ${table}`, hint: 'Replace each letter by its position (a = 0 to z = 25), add the key, reduce modulo 26, turn it back into a letter.',
        inputs: [{ id: 'c', label: 'Ciphertext', kind: 'text' }],
        answer: { c }, check: (inp) => word(inp?.c) === c,
        steps: [...lines(w, 1), `Ciphertext: ${c}`], stepPoints: [...[...w].map(() => null), 2], instance: { mode, w, k },
      };
    }
    if (mode === 'dec') {
      return {
        prompt: `Decrypt "${c}", which was made with the shift cipher and key k = ${k}. ${table}`, hint: 'Replace each letter by its position (a = 0 to z = 25), subtract the key, reduce modulo 26, turn it back into a letter.',
        inputs: [{ id: 'p', label: 'Plaintext', kind: 'text' }],
        answer: { p: w }, check: (inp) => word(inp?.p) === w,
        steps: [...lines(c, -1), `Plaintext: ${w}`], stepPoints: [...[...c].map(() => null), 2], instance: { mode, w, k },
      };
    }
    const tries = Array.from({ length: 25 }, (_, i) => `${i + 1}: ${shift(c.slice(0, 3), -(i + 1))}`).join(', ');
    return {
      prompt: `The ciphertext "${c}" was made with the shift cipher, but the shift s is unknown. The plaintext is an English word with ${c.length} letters. Find the shift s (0 < s < 26) and the plaintext. ${table}`,
      hint: 'Brute force: decrypt with s = 1, 2, 3, ... and stop when a word appears. Decrypting the first few letters is enough to rule most shifts out.',
      inputs: [{ id: 'k', label: 'Shift s', kind: 'int' }, { id: 'p', label: 'Plaintext', kind: 'text' }],
      answer: { k, p: w },
      check: (inp) => toInt(inp?.k) === k && word(inp?.p) === w,
      steps: [
        `Decrypt the first three letters with every shift: ${tries}.`,
        `s = ${k} gives a readable start. Decrypt the whole ciphertext with it:`,
        ...lines(c, -1),
        `Answer: s = ${k}, plaintext ${w}`,
      ],
      stepPoints: [2, null, ...[...c].map(() => null), 1],
      instance: { mode, w, k },
    };
  },
};

export const MATH_GENERATORS = [
  sumNotation, setOps, relationProps, truthTable, greedyBinary, baseConvert, twosComplement, funcProps,
  unitsOfZn, primeFactor, euclid, extEuclidGen, modFloor, eulerPhi, rsaKeygen, caesar,
];

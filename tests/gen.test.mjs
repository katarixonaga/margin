// Exercise generators: every generator, 200 seeds. The answer passes its own check, a perturbed answer fails,
// the worked steps end at the answer, and the numbers stay exam-sized.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GENERATORS, generator } from '../js/core/gen/index.js';

const SEEDS = 200;

// Parameter sets as the content packs use them.
const PARAMS = {
  'math.sumNotation': [{ modes: ['value', 'limits'] }, { modes: ['value'] }],
  'math.setOps': [{ maxElem: 12, sizeMin: 3, sizeMax: 5 }],
  'math.relationProps': [{ sizes: [3, 4] }],
  'math.truthTable': [{ vars: [2, 3] }],
  'math.greedyBinary': [{ min: 20, max: 1023 }, { min: 100, max: 2047 }],
  'math.baseConvert': [{ modes: ['bin2dec', 'binfrac', 'hex2dec', 'bin2hex', 'hex2bin'] }],
  'math.twosComplement': [{ bits: 8, modes: ['decode', 'encode'] }],
  'math.funcProps': [{ sizes: [3, 4] }],
  'math.unitsOfZn': [{ min: 5, max: 15, modes: ['arith', 'units'] }],
  'math.primeFactor': [{ min: 60, max: 1000 }],
  'math.euclid': [{ min: 12, max: 999, negatives: true }, { min: 12, max: 999, negatives: false }],
  'math.extEuclid': [{ min: 12, max: 200 }],
  'math.modFloor': [{ min: -99, max: 200, nMax: 12, modes: ['floorMod', 'congruence'] }],
  'math.eulerPhi': [{ max: 100 }],
  'math.rsaKeygen': [{ minPrime: 5, maxPrime: 29 }],
  'math.caesar': [{ modes: ['enc', 'dec', 'crack'] }],
};

const within = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const BOUNDS = {
  'math.sumNotation': (i) => within(i.m, 0, 12) && within(i.n, 0, 13) && (i.total === undefined || Math.abs(i.total) <= 2000),
  'math.setOps': (i) => i.A.length <= 5 && i.B.length <= 5 && [...i.A, ...i.B].every(x => within(x, 1, 12)) && i.count <= 32,
  'math.relationProps': (i) => within(i.n, 3, 4) && i.R.length <= 16,
  'math.truthTable': (i) => within(i.vars, 2, 3) && i.col.length === 2 ** i.vars,
  'math.greedyBinary': (i) => within(i.d, 20, 2047),
  'math.baseConvert': (i) => i.value > 0 && i.value <= 4095,
  'math.twosComplement': (i) => within(i.value, -128, 127) && i.pattern.length === 8,
  'math.funcProps': (i) => within(i.m, 3, 4) && within(i.k, 3, 4),
  'math.unitsOfZn': (i) => within(i.n, 5, 15) && (i.a === undefined || (Math.abs(i.a) <= 45 && Math.abs(i.b) <= 45)),
  'math.primeFactor': (i) => within(i.n, 60, 1000) && i.factors.reduce((a, b) => a * b, 1) === i.n,
  'math.euclid': (i) => Math.abs(i.a) <= 999 && Math.abs(i.b) >= 12 && i.rows <= 12,
  'math.extEuclid': (i) => within(i.a, 12, 200) && within(i.b, 12, 200) && i.s * i.a + i.t * i.b === i.g,
  'math.modFloor': (i) => (i.mode === 'floorMod' ? within(i.b, 2, 12) && Math.abs(i.a) <= 200 : within(i.n, 3, 12) && Math.abs(i.b) <= 300),
  'math.eulerPhi': (i) => within(i.n, 2, 100) && within(i.phi, 1, 99),
  'math.rsaKeygen': (i) => i.M <= 29 * 29 && within(i.d, 1, i.phi - 1) && (i.e * i.d) % i.phi === 1,
  'math.caesar': (i) => within(i.k, 1, 25) && /^[a-z]+$/.test(i.w),
};

/** A clearly wrong value for one answer field. */
function perturb(v) {
  if (typeof v === 'number') return v + 1;
  const s = String(v);
  if (s === 'yes') return 'no';
  if (s === 'no') return 'yes';
  if (/^[01]+$/.test(s)) return (s[0] === '1' ? '0' : '1') + s.slice(1);
  if (s.startsWith('{')) return s === '{}' ? '{99}' : s.replace('}', ', 99}');
  if (/^-?\d+(\.\d+)?$/.test(s)) return String(Number(s) + 1);
  return s + 'q';
}
const asInputs = (ans) => Object.fromEntries(Object.entries(ans).map(([k, v]) => [k, String(v)]));

test('every math generator has a parameter set in this test', () => {
  for (const id of GENERATORS.keys()) if (id.startsWith('math.')) assert.ok(PARAMS[id], `no params for ${id}`);
  for (const id of Object.keys(PARAMS)) assert.ok(generator(id), `not registered: ${id}`);
});

for (const [id, sets] of Object.entries(PARAMS)) {
  test(`${id}: ${SEEDS} seeds per parameter set`, () => {
    const g = generator(id);
    for (const params of sets) {
      assert.equal(g.accepts(params), true, `${id} rejects ${JSON.stringify(params)}`);
      const prompts = new Set();
      for (let s = 1; s <= SEEDS; s++) {
        const seed = s * 7919;
        const inst = g.make(params, seed);
        const again = g.make(params, seed);
        assert.equal(again.prompt, inst.prompt, `${id} not deterministic`);
        prompts.add(inst.prompt);
        assert.ok(inst.prompt && !/[*\u2013\u2014\u00b7]/.test(inst.prompt), `${id} prompt: ${inst.prompt}`);
        assert.ok(Array.isArray(inst.inputs) && inst.inputs.length > 0);
        for (const inp of inst.inputs) assert.ok(inp.id in inst.answer, `${id} input ${inp.id} has no answer`);
        // the answer, typed back as strings, passes
        assert.equal(inst.check(asInputs(inst.answer)), true, `${id} seed ${seed} rejects its answer ${JSON.stringify(inst.answer)}`);
        // each field perturbed alone fails
        for (const k of Object.keys(inst.answer)) {
          const bad = asInputs(inst.answer); bad[k] = String(perturb(inst.answer[k]));
          assert.equal(inst.check(bad), false, `${id} seed ${seed} accepts wrong ${k}=${bad[k]}`);
        }
        assert.equal(inst.check({}), false, `${id} accepts empty input`);
        // the hint nudges the method without giving the result away
        assert.ok(typeof inst.hint === 'string' && inst.hint.length > 10 && !/[*\u2013\u2014\u00b7]/.test(inst.hint), `${id} hint`);
        for (const v of Object.values(inst.answer)) {
          const t = String(v);
          if (t.length >= 2 && t !== 'no' && t !== 'yes') assert.ok(!inst.hint.includes(t), `${id} seed ${seed} hint gives away ${t}`);
        }
        // steps end at the answer
        assert.ok(inst.steps.length >= 2 && inst.steps.length === inst.stepPoints.length, `${id} steps/stepPoints`);
        const last = inst.steps[inst.steps.length - 1];
        for (const v of Object.values(inst.answer)) assert.ok(last.includes(String(v)), `${id} seed ${seed} last step "${last}" lacks ${v}`);
        for (const st of inst.steps) assert.ok(!/[*\u2013\u2014\u00b7]|undefined|NaN/.test(st), `${id} step: ${st}`);
        assert.ok(BOUNDS[id](inst.instance), `${id} seed ${seed} out of bounds ${JSON.stringify(inst.instance)}`);
      }
      assert.ok(prompts.size >= 20, `${id} too little variety (${prompts.size})`);
    }
  });
}

test('math checkers tolerate common typing variants', () => {
  const eu = generator('math.euclid').make({ min: 12, max: 999, negatives: true }, 42);
  assert.equal(eu.check({ g: ` ${eu.answer.g} ` }), true);
  const tc = generator('math.twosComplement');
  for (let s = 1; s < 60; s++) {
    const inst = tc.make({ bits: 8, modes: ['decode'] }, s);
    if (inst.answer.v < 0) { assert.equal(inst.check({ v: `−${-inst.answer.v}` }), true); break; }
  }
  const gb = generator('math.greedyBinary').make({ min: 20, max: 1023 }, 7);
  assert.equal(gb.check({ b: `0${gb.answer.b}_2` }), true);
  const pf = generator('math.primeFactor');
  for (let s = 1; s < 60; s++) {
    const inst = pf.make({ min: 60, max: 1000 }, s);
    if (!inst.instance.prime) { assert.equal(inst.check({ f: inst.instance.factors.join(' * ') }), true); break; }
  }
  const sup = { 2: '\u00b2', 3: '\u00b3', 4: '\u2074', 5: '\u2075', 6: '\u2076' };
  let supTested = 0;
  for (let s = 1; s < 200 && supTested < 5; s++) {
    const inst = pf.make({ min: 60, max: 1000 }, s);
    const f = String(inst.answer.f);
    if (!/\^/.test(f)) continue;
    assert.equal(inst.check({ f: f.replace(/\^(\d)/g, (_, d) => sup[d] || '^' + d) }), true, `superscripts: ${f}`);
    supTested++;
  }
  assert.ok(supTested > 0);
});

test('math.rsaKeygen keeps e exam-sized and math.sumNotation limits never use the bare index term', () => {
  for (let s = 1; s <= 200; s++) {
    assert.ok(generator('math.rsaKeygen').make({ minPrime: 5, maxPrime: 29 }, s * 7919).instance.e <= 50);
    const sn = generator('math.sumNotation').make({ modes: ['limits'] }, s * 7919);
    assert.notEqual(sn.instance.term, 'i');
  }
});

test('math.caesar crack mode does not reveal the first plaintext letter or the shift', () => {
  for (let s = 1; s <= 200; s++) {
    const inst = generator('math.caesar').make({ modes: ['crack'] }, s * 7919);
    assert.ok(!inst.prompt.includes(`"${inst.answer.p[0]}"`) && !inst.prompt.includes(inst.answer.p));
    assert.ok(!/key k/.test(inst.prompt));
  }
});

// Registry of public exercise generators. Generators hold generic maths only, never course text.
// Each: { id, accepts(params) -> bool, make(params, seed) -> { prompt, inputs, answer, check, steps, stepPoints } }.

import { signalPeriod } from './demo.js';
import {
  sumNotation, setOps, relationProps, truthTable, greedyBinary, baseConvert, twosComplement, funcProps,
  unitsOfZn, primeFactor, euclid, extEuclidGen, modFloor, eulerPhi, rsaKeygen, caesar,
} from './math.js';
import { hashStr } from '../util.js';

export const GENERATORS = new Map([
  [signalPeriod.id, signalPeriod],
  [sumNotation.id, sumNotation],
  [setOps.id, setOps],
  [relationProps.id, relationProps],
  [truthTable.id, truthTable],
  [greedyBinary.id, greedyBinary],
  [baseConvert.id, baseConvert],
  [twosComplement.id, twosComplement],
  [funcProps.id, funcProps],
  [unitsOfZn.id, unitsOfZn],
  [primeFactor.id, primeFactor],
  [euclid.id, euclid],
  [extEuclidGen.id, extEuclidGen],
  [modFloor.id, modFloor],
  [eulerPhi.id, eulerPhi],
  [rsaKeygen.id, rsaKeygen],
  [caesar.id, caesar],
]);

export function generator(id) { return GENERATORS.get(id) || null; }

/** Seed for one appearance: item id, local date and attempt number, so numbers change per day. */
export function genSeed(itemId, date, attempt = 0) { return hashStr(`${itemId}|${date}|${attempt}`); }

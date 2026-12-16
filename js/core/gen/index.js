// Registry of public exercise generators. Generators hold generic maths only, never course text.
// Each: { id, accepts(params) -> bool, make(params, seed) -> { prompt, inputs, answer, check, steps, stepPoints } }.

import { signalPeriod } from './demo.js';
import { hashStr } from '../util.js';

export const GENERATORS = new Map([
  [signalPeriod.id, signalPeriod],
]);

export function generator(id) { return GENERATORS.get(id) || null; }

/** Seed for one appearance: item id, local date and attempt number, so numbers change per day. */
export function genSeed(itemId, date, attempt = 0) { return hashStr(`${itemId}|${date}|${attempt}`); }

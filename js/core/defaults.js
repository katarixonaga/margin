// Settings defaults and tunable constants. Everything else is derived from records.

export const DEFAULT_SETTINGS = {
  deadline: null,                 // 'YYYY-MM-DD'
  startDate: null,                // first planned study day
  trackingFrom: null,             // first day the game judges; earlier days are grace
  weekMinutes: [90, 90, 90, 90, 0, 120, 0],   // Mon..Sun, nominal
  planFactor: 0.8,
  blockStart: '18:30',
  desiredRetention: 0.9,
  hardMode: true,
  hardModeFrom: null,             // Monday a change takes effect
  pauseWeeksAllowed: 2,
  dayOffsAllowed: 4,
  rewards: [],                    // [{ id, text, kind: 'pass'|'tier'|'level', course, value }]
  reportContact: '',              // free text, stays on device and in the private table
  ifThen: '',                     // his own start cue sentence from onboarding
  onboarded: false,
};

/** Seconds of active time per answer are capped so a phone left on the table does not count. */
export const ACTIVE_CAP_MS = { card: 120_000, mcq: 120_000, note: 300_000, open: 1_200_000, gen: 360_000 };

/** Planning cost of one exposure (minutes), used to size blocks until measured medians exist. */
export const EXPOSURE_MIN = { card: 0.4, mcq: 0.8, open: 6, gen: 4, note: 1.5 };

/** Lifetime cost per item (minutes) when a pack does not set unitCost. gen is per attempt (about 20 attempts per template). */
export const UNIT_COST = { card: 1.5, mcq: 2, open: 12, gen: 4 };

export const MOCK_MINUTES = 150;          // sitting + marking + review
export const MOCKS_PER_COURSE = 3;
export const CONTENT_LEAD_DAYS = 7;       // no new material in the final week
export const PARALLEL_SHARE = 0.4;        // share of each block for the parallel (Math) track
export const MIN_DAY = { minutes: 5, answers: 10 };
export const DAY_DONE_SHARE = 0.85;

export const MASTERY_WORDS = [
  [0.9, 'exam-ready'], [0.75, 'solid'], [0.4, 'building'], [0.000001, 'started'], [0, 'untouched'],
];
export function masteryWord(m, seen = m > 0) {
  if (!seen) return 'untouched';
  for (const [t, w] of MASTERY_WORDS) if (m >= t && w !== 'untouched') return w;
  return 'started';
}

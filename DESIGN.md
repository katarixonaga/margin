# Design rules (v2, 16 Dec 2026)

Evidence and sources: `00_brief/UX_RESEARCH.md` (in the private project folder). The short version: the answer moment is the best moment in the app, every block feels finished, consistency is forgiving, and the game layer rewards retrieval, not time.

## Look

- **Warm, calm, not bleak.** Warm near-black base `#16130f`, raised surfaces `#1f1b16` and `#29241d`, paper-coloured text `#efe7da`. One amber accent `#e8a55a` for the action and for progress, sage `#7fb8a4` for reviews and mastery, soft coral `#e58a7a` for misses and the margin rule. No alarm red, no pure black. A warm light theme follows the system setting.
- **Type.** Inter (interface, numbers) and Literata (questions, answers, notes), both SIL OFL, bundled in `fonts/` so phone and PC look the same. Reading text 19 px, line height 1.55, at most 34em per line. Interface 15 to 16 px. The margin number 52 px with tabular figures.
- **Shape.** 14 to 16 px corner radius, 1 px warm borders, soft amber glow on the main card. The vertical margin rule fades down the left of Today.
- **Phone first.** Bottom tab bar under 900 px, left rail above. Touch targets at least 40 px. No horizontal scrolling at 360 px. A session hides the navigation and keeps its main button at the bottom within thumb reach.

## Motion and feel

- Press: every button scales to 0.97 for 100 ms.
- Items slide in from the right in 260 ms (decelerate curve). Answers rise in under the question.
- Right answer: green tint and a soft glow. Wrong: coral tint and a short shake, calm copy ("Not this time. Here is the key point."). Never a full-screen red.
- Haptics on Android only: 12 ms tick for right, a double tick for a miss, a short triple at block end. Off under More, Feel.
- `prefers-reduced-motion` turns all animation off.
- No sound for now (research: optional, no learning evidence).

## Game layer (spec 7.1, built in `js/core/game.js`)

- Marks only for answers: card 2 or 1, MCQ 3 or 1, exercise 5 or 2, open question the rubric points earned (at least 2). Extra practice 20 %. Day done +20, clean week +60.
- Level = floor(sqrt(marks / 60)) + 1, title every 5 levels. Answer marks never go away; day-done and clean-week bonuses are judged against the current plan, so a replan can move them.
- The chain counts planned days with at least a minimum day; rest days and pause weeks never break it. Never shown as broken or in red.
- Milestones (answers recalled, study days, units solid, clean weeks) with a goal-gradient bar toward the next one.
- Mocks: +50 for sitting one, +100 at 70 % or more.
- Not built yet from spec 7: term marks, hard-mode penalties, missed-day cards, comeback quests.

## Screens

- **Today:** level pill and chain, the margin as one big number, one glowing card with one Start button sized to the day, a week strip whose dots fill as days are studied, a "New week, fresh page." line on Mondays.
- **Session:** a label per item (New, Review, Again, Read, Exam drill), Sure or Unsure before an MCQ answer, a verdict line with the marks earned, an "in a row" counter from 3 that quietly disappears after a miss.
- **End of block:** badge, one-line summary, minutes / recalled / marks, level progress, the units that moved, "worth a second look" (confident misses and lucky guesses), next planned block, then Keep going or Done.
- **Mock:** full screen, countdown, question navigator with answered and flagged marks, one 5-minute pause, leaving voids it. No feedback until handed in, then marking one open answer at a time against the rubric, then the result: points against the 50 % pass line and 70 % target, by unit, Markdown export. Slots on the course screen (two assembled plus the practice paper, due 21, 14 and 10 days before the exam), a Today row when one is due within a week.
- **Stats:** level, next milestone, a 6-month study calendar with the chain, the mastery map (one tile per unit, untouched to mastered), personal records, milestones; charts behind "More numbers".

## Copy

- No em or en dashes and no middle dots, anywhere (a test checks every shipped file).
- No exclamation marks, no eyebrow labels above headings, no guilt. State the cost plainly and offer the next step.
- The interface never names a university or a course; only pack content does.
- Numbers over adjectives. Estimates are labelled as estimates.

# Data contract

All state is a flat list of records in IndexedDB (`margin` database), mirrored to the Supabase table `margin_records`. Everything shown on screen is derived from these records on each render (`computeState`, then `computePlan`). Nothing derived is stored.

## Record

```json
{ "id": "...", "type": "...", "date": "YYYY-MM-DD", "source": "app", "data": { }, "updatedAt": 1765900000000, "deleted": false }
```

Sync is last write wins on `updatedAt` per record. Deleting sets `deleted: true` so the deletion syncs too.

## Types

| type | id | data |
|---|---|---|
| `settings` | `settings` | deadline, weekMinutes[7] (Mon first), blockStart, planFactor, startDate, trackingFrom, hardMode, hardModeFrom, ifThen, pauseWeeksAllowed, dayOffsAllowed, onboarded |
| `pack` | `pack:<code>` | The whole pack file (see PACK_FORMAT.md) |
| `course` | `course:<code>` | order, targetDate, booked, bookedDate, testsPassed, status (`active`, `sat`, `passed`, `failed`, `archived`), attempts[{date, result, grade}], estHoursOverride |
| `session` | `session:<local stamp>:<device>` | start, end, kind (`block`, `minimum`, `extra`), planned {minutes, queue, segs, marginAtStart, course, unit}, answers[], done |
| `mock` | `mock:<start>:<device>` | One mock sitting: `{ course, mockId, title, source, start, startMs, minutes, itemIds, answers: [{ i, c, txt, pts, marked, g }], flagged, pausedMs, pausedAt, pauseUsed, submittedMs, phase: exam, marking, done or void, total, max, usedMin, end, voided }`. `end` stays empty until marking is done; only then do its items enter the schedule. A voided sitting counts for nothing. Sit a mock on one device: a sitting edited on two devices at once keeps only the later copy (last write wins per record) |
| `pause` | `pause:<monday>` or `dayoff:<date>` | Pause week or single day off |
| `err` | `err:<itemId>` | Leech remediation: type, note, remediatedAt. Answers before remediatedAt no longer count toward the leech rule |
| `flag` | `flag:<itemId>` | Item report: kind, note, packVersion. A second report on the same item replaces the first |

## Answer

One entry in `session.data.answers`:

```json
{ "i": "<item id or note key>", "rev": 1, "t": 1765900000000, "k": "mcq", "mode": "new", "g": 3, "ms": 14200 }
```

- `k`: card, mcq, open, gen, note or skip. `mode`: new, review, note, relearn, extra, skip.
- `g`: grade 1 to 3 (null for notes and skips). Kind-specific extras: `c` and `guessed` (mcq), `pts`, `score`, `txt` (open, text capped at 5000 characters), `seed` (gen).
- Only the first counted answer per item per day updates the schedule. `relearn` answers (repeats inside a block) never do.
- Active time per answer is capped per kind (card and mcq 2 min, note 5 min, gen 6 min, open 20 min), so a phone left open does not count as study.

## Known limit

A session is one record, and sync keeps the newest write of a record. Continuing a block on the other device after it synced is fine. Answering the same block on phone and PC at the same time, before either syncs, keeps only one device's answers for that block.

## Backup

`More → Backup` writes `{ app: "margin", exportedAt, records }`. Packs are left out unless "Include packs" is ticked. Restoring imports records with the same last-write-wins rule as sync.

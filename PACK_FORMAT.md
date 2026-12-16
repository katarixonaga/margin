# Pack format (margin-pack, formatVersion 1)

A pack is one JSON file per course. It holds everything the app teaches and tests for that course. Packs are private: they never go into this repo (the demo course is the only exception, and it is invented). `tools/validate-pack.mjs` checks every rule below; the app runs the same checks before importing.

## Top level

```json
{
  "format": "margin-pack",
  "formatVersion": 1,
  "packId": "DEMO101",
  "packVersion": 1,
  "generatedAt": "2026-12-16",
  "course": { ... },
  "units": [ ... ],
  "items": [ ... ],
  "mocks": [ ... ]
}
```

- `packId` equals `course.code`.
- `packVersion` is a positive integer. Importing a higher version upgrades in place. The same or a lower version is refused unless you confirm the replacement.
- The file is at most 2 MB. No em or en dashes anywhere in the text.

## course

| Field | Meaning |
|---|---|
| `code`, `title` | Course code and title |
| `risk` | `low`, `medium` or `high`. Used to propose the order: the riskiest course runs second and early |
| `estHours` | Total study hours the course needs, including work outside the app (reading). The app counts the part it does not cover itself as "other" time |
| `examProfile` | `{ minutes, parts: [{ kind: "mcq" or "open", count, points }] }`. Open questions in the pack must use one of the point values listed here |
| `unitCost` | Optional lifetime minutes per item kind for planning: `card`, `mcq`, `open`, `gen` (gen is per attempt) |
| `track` | Optional. `"parallel"` puts the course on the parallel track (it gets 40 % of every block from day 1, for a skill course such as Math) |
| `demo` | Optional. `true` marks the invented demo course |
| `mockCount` | Optional. Number of mocks to plan for, default 3 |

## units

```json
{ "id": "u1", "n": 1, "title": "Lamps and lenses", "weight": 1,
  "notes": [ { "id": "u1.n1", "title": "Why a lens at all", "md": "...", "spoilerFor": null } ] }
```

- Unit ids are unique. Note ids are unique within the pack.
- `md` is a small Markdown subset: paragraphs, `**bold**`, `*italic*`, lists, `^{sup}`, `_{sub}`, inline code.
- `spoilerFor: "mock-official"` hides a note until that mock has been sat (used for model-answer notes taken from a practice paper).

## items

Every item has:

| Field | Rule |
|---|---|
| `id` | Starts with `<packId>:`, unique, at most 120 characters. Keep ids stable across versions: progress is stored per id |
| `kind` | `card`, `mcq`, `open` or `gen` |
| `unit` | An existing unit id |
| `concept` | Short slug. Items on the same concept are grouped for the weakest-concepts list |
| `pool` | `drill` (normal practice), `reserve` (held back for assembled mocks), `official` (from the practice paper; hidden until that mock is sat) |
| `rev` | Positive integer. Raise it when the content of an item changes; its schedule then starts fresh |
| `src` | At least one `{ doc, ref }`, doc one of `handbook`, `book`, `slides`, `review`, `exam`, `solution` |

By kind:

- **card**: `front`, `back`. Optional `points` (a list of at least 2 parts; the session then shows a tick list and grades by share) and `mnemonic`.
- **mcq**: `stem`, exactly 4 `options` `{ id, text, correct?, why? }`, exactly one `correct: true`, unique texts and ids, every wrong option has a `why`, no "all of the above" or "none of the above". `explain` is shown after answering.
- **open**: `stem`, `points` (one of the profile's open values), `model` (the model answer), `rubric` `[{ id, text, pts, keywords? }]` whose `pts` add up to `points`. Optional `answerFormat`: `text`, `sql` or `math` (`sql` adds a token diff against the model).
- **gen**: `generator` (a registered id, see `js/core/gen/`), `params`, `points`. Optional `core: true`. The validator runs 50 seeds (200 with `--deep`) and every generated instance must pass its own checker.

## mocks

```json
{ "id": "mock-official", "title": "Practice paper", "source": "official", "itemIds": ["..."] }
```

Every listed item id must exist. An empty `itemIds` is allowed for mocks the app assembles itself from the reserve pool.

## Grading map

Every answer becomes a grade from 1 to 3 for the scheduler: 1 missed, 2 partly, 3 got it. Shares (tick lists, rubric points) map as below 50 % → 1, below 80 % → 2, otherwise 3. A guessed right MCQ counts as 2. A worked exercise solved with the hint counts at most 2.

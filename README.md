# MARGIN

A study planner and trainer for finishing a set of written exams by a fixed deadline. It runs in the browser on phone and PC, works offline, and syncs through your own Supabase project.

The number on the first screen is the **margin**: how many study days you can still lose before the deadline. Every block you do keeps it; every planned day you skip costs one.

## What it does

- **Plans backwards from the deadline.** Course order, target exam dates, minutes per weekday, two pause weeks and four days off. The margin and each course's state (ahead, on track, behind, critical) update after every answer.
- **Builds each block for you.** Due reviews first, then new material one unit at a time (pretest question, notes, then cards and questions), and a timed open exam question every second study day. A parallel course such as Math gets 40 % of every block from day 1.
- **Schedules reviews with FSRS-6**, capped so nothing is due after the exam date. Missed items come back later in the same block.
- **Exam-style practice.** Multiple choice with a reason for every wrong option, open questions marked against the rubric with keyword highlights, worked exercises with fresh numbers every time.
- **Readiness gates per course:** 95 % introduced, recall 0.85 on exam day, two mocks at 70 %, at most 5 leeches.
- **Low friction to start.** One tap starts today's block. "Only 5 minutes" keeps a busy day from counting as missed. A calendar file adds every planned block to your phone's calendar.

Course content comes from private **packs** (see PACK_FORMAT.md). This repo contains only the app and an invented demo course.

## Files

| Path | What |
|---|---|
| `index.html`, `styles.css`, `sw.js`, `manifest.json` | Shell, design, offline cache, install |
| `js/app.js` | Router and derived state |
| `js/core/` | Data (`db.js`, `sync.js`), scheduler (`fsrs.js`), state (`engine.js`), plan (`plan.js`), block builder (`queue.js`), grading, packs, calendar file, exercise generators (`gen/`) |
| `js/views/` | Today, session, courses, course and unit, stats, more, onboarding, pack preview |
| `demo/demo.pack.json` | Invented demo course |
| `tools/` | Pack validator, leak check |
| `tests/` | Unit tests (`npm test`), including FSRS-6 test vectors from the reference implementation |
| `supabase/schema.sql` | Sync table with row level security |

Setup: SETUP.md. Data model: DATA_CONTRACT.md. Design rules: DESIGN.md.

No build step and no dependencies: plain ES modules served as static files.

## 2026-12-11 - Exercise Timer setup survives every copy, and can be changed on an existing day exercise

- Type: server actions + UI (no migration, no SQL, no env or flag change; follow-up to the timer-columns PR #331)
- WHAT changed:
  - Duplicate routine, duplicate/populate day (legacy rows) and the plan-linked day clone now carry `exercise_timer_enabled` / `exercise_timer_mode` / `exercise_timer_target_seconds`. Row copies use `pickRoutineDayExerciseTimerCopyValues`; the plan clone, whose plan rows have no timer columns, reads the timer from the linked planned rows (`loadLinkedRoutineDayExerciseTimers`, source day first). Every path keeps the older-database retry (drop the columns only when the database lacks them, and only when the timer is Off).
  - `updateRoutineDayExerciseAction` saves the timer setup when the form posts it (On writes the setup, Off writes Off explicitly, absent leaves the columns alone) and applies it to linked planned rows on a shared-plan sync, never to the plan row. A timer turned On against an older database returns `EXERCISE_TIMER_EDIT_UNAVAILABLE_MESSAGE` through the toast.
  - The edit-day card shows the same `ExerciseTimerSetup` in More options (controlled by the exercise draft, so autosave and the shared-plan decision see it). Dev fixture `/dev/edit-day-timer` (`?save=fail` shows the toast path).
  - `src/lib/routine-day-exercise-copy-sites.ts` lists every place that inserts `routine_day_exercises` rows; `tests/routine-day-exercise-timer-copy.contract.test.ts` fails when a copy site's source select or row builder drops the timer, or when an unlisted insert site appears.
- WHY it changed: after #331 the three copy paths rebuilt rows from an explicit column list, so a duplicated routine or day silently lost the timer; and the timer could only be set when adding an exercise.
- Rule: a new column on `routine_day_exercises` is not done until every entry in the copy-site registry carries it (the contract test names the site that does not).
- Failure Mode: explicit-column copies (`select("a, b, c")` + rebuilt payloads) drop new columns without any error; a `*` select does not save the copy if the row builder lists fields by hand.
- Follow-ups (not built here): `workout_plan_template_exercises` has no timer columns, so saving a day as a plan stores no timer (DB change, needs a migration); the account export (`src/lib/account-workout-export.ts`) omits the routine timer setup.
- Evidence: `tests/routine-day-exercise-timer-copy.contract.test.ts` (mutation check: 5 of 5 mutations caught), `tests/routine-day-exercise-timer-copy-actions.test.mjs` (10 action tests), `src/lib/routine-day-exercise-timer.test.ts`; fixture captures at 320 and 390 in chrome and webkit.
- Status: in PR (see PR body); nothing checked on a real phone.

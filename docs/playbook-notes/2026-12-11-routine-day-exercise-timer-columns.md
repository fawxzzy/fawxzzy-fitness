## 2026-12-11 - Routine day exercises get real Exercise Timer columns

- Type: feature + schema proposal (migration NOT applied).
- WHAT changed: `routine_day_exercises` gets the Exercise Timer setup columns `session_exercises` already has (`exercise_timer_enabled` default false, `exercise_timer_mode`, `exercise_timer_target_seconds`, three check constraints). `start_session_from_day_v1` copies the setup from the planned row into the session exercise. The routine day Add exercise screen offers the timer setup once the columns exist (one probe per page load) and saves it on the day row (and linked day rows, not on the shared plan template). Repo-chain twin `supabase/migrations/20261211000000_routine_day_exercise_timer_v1.sql`; master package `supabase/master-fitness/20261211000000_routine_day_exercise_timer_fitness_v1.*` (apply, preimage, readback, rollback-preimage, rollback).
- WHY it changed: the timers UI (PR #306) shipped on the existing session columns and named routine day timers as the missing migration; Zac approved real columns on 2026-12-11.
- Rule: a feature's state lives in columns named for it on the table that owns it; a stopgap on another table's columns names the migration that ends it.
- Pattern: schema-compat by probe and by "only name the new columns when the feature is On": the app runs before and after the migration, so apply and deploy can happen in either order.
- Failure Mode: `md5(prosrc)` of a function depends on the line endings of the file it was applied from (a Windows CRLF checkout differs from the LF blob); preimage checks must accept both or they block a correct apply.
- Decision: the timer setup is not added to `workout_plan_template_exercises` (template carry-over is a follow-up); editing the timer on an existing routine day exercise is a follow-up.
- Evidence: `src/lib/routine-day-exercise-timer.test.ts` (module, regression twin check, package contract), `tests/add-exercise-actions.test.mjs` (5 routine-day timer cases), the clean-replay CI job, and a pinned-PGlite scratch test of the master package (36/36).
- Status: source only. The master package needs Zac's exact-hash approval before any apply; nothing was applied.

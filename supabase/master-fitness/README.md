# Master `fitness` schema apply packages

Hand-applied SQL for the shared master Supabase project, where the Fitness
tables live in schema `fitness`. These files are deliberately **not** in
`supabase/migrations/`: that chain builds the legacy single-schema layout and is
replayed by CI, so a `fitness.*` statement there would fail a clean replay.

Nothing here is applied by merging a PR. Each package needs the exact sha256 of
its apply file to be approved, then a manual apply (`sb-query.ps1 -Write
-ApprovedSha256 <sha>` through the atlas-supabase skill).

## 20261106000000_session_start_atomicity_fitness_v1

Adds `fitness.sessions_user_routine_active_uq` (partial unique index: one
in-progress session per user and routine) and `fitness.start_session_from_day_v1`
(service-role-only atomic session start; the corrected 20260811043408 body
retargeted to `fitness.*`).

Files: `.sql` (apply), `.preimage.sql` and `.readback.sql` (read-only),
`.rollback.sql` (drops only the function and the index).

Order of operations:

1. Run the preimage. Require `idx_present = 0`, `fn_present = 0`,
   `dup_user_routine_groups = 0`, `auth_role_fn_present = 1`.
2. Approve the apply file hash; apply it (one transaction; aborts untouched if a
   duplicate active session appeared meanwhile).
3. Run the readback; require the index and function present, function ACL
   `{postgres=X/postgres,service_role=X/postgres}`, `search_path=""`.
4. Only then merge and deploy the application change that calls the function.

Rollback: if the app change is deployed, roll the deployment back first, then run
the `.rollback.sql` file. Without the function the app's session start fails
loudly by design (no fallback to direct inserts).

## 20261126000000_routine_archive_fitness_v1

Adds the nullable column `fitness.routines.archived_at timestamptz` (routines
are archived instead of deleted; restoring sets it back to NULL). Additive only:
no default, backfill, index, grant or policy change. Repo-chain twin:
`supabase/migrations/20261126000000_routine_archive_v1.sql`.

Files: `.sql` (apply), `.preimage.sql` and `.readback.sql` (read-only),
`.rollback.sql` (drops only the column).

Order of operations:

1. Run the preimage. Require `routines_table_present = 1`, `column_present = 0`.
2. Approve the apply file hash; apply it (one transaction, idempotent).
3. Run the readback; require `column_present = 1`, `data_type = timestamp with
   time zone`, `is_nullable = YES`, `column_default` null, `archived_total = 0`,
   and `routines_total` / `routines_policy_count` equal to the preimage.
4. Then merge and deploy the application change. Old code never names the
   column, so applying first is safe; the new code also runs without the column
   (it hides Archive until the column exists, see `src/lib/routine-archive.ts`).

Rollback: roll the deployment back first if archived routines must stay hidden,
then run `.rollback.sql`. Dropping the column lists every archived routine again;
no routine, day or session is deleted.

## 20261211000000_routine_day_exercise_timer_fitness_v1

Saves the Exercise Timer setup on a planned routine day exercise and copies it
onto the session exercise when a workout starts from that day. Adds to
`fitness.routine_day_exercises` the same setup columns `session_exercises`
already has (20260713013116_exercise_timer_truth): `exercise_timer_enabled
boolean not null default false`, `exercise_timer_mode text` (`count_up` /
`countdown`, required when enabled), `exercise_timer_target_seconds integer`
(1-86400), with three check constraints. Run state (status, elapsed, started,
completed) stays session-only. It also replaces `fitness.start_session_from_day_v1`
with the 20261106 body plus one change: the per-exercise ownership check now
reads the planned row's timer setup and the session insert copies it (from the
database row, never from the request body). Same signature, security invoker,
`search_path = ''`, service-role-only ACL. No backfill: no routine day timer
setup existed anywhere before. Repo-chain twin:
`supabase/migrations/20261211000000_routine_day_exercise_timer_v1.sql`.

Files: `.sql` (apply; sha256 of the committed LF blob
`bcae2e272bcad76ae697e1bbbdd0138c3308236978d7aea5e638ebc470b4385e`),
`.preimage.sql` and `.readback.sql` (read-only, aggregate counts and catalog
facts only), `.rollback-preimage.sql` (read-only list of rows holding a timer
setup, to keep with the rollback receipt), `.rollback.sql`.

Order of operations:

1. Run the preimage. Require `rde_table_present = 1`,
   `rde_timer_columns_present = 0`, `rde_timer_constraints_present = 0`,
   `session_timer_setup_columns_present = 3`, `fn_present = 1`,
   `fn_security_definer = false`, ACL `{postgres=X/postgres,service_role=X/postgres}`,
   and `fn_prosrc_md5` = `2718af4456a94c4130938935735c9c9f` (20261106 body
   applied from an LF file) or `3c3a522cf13e2bcf5c600ddf13c917c5` (same body
   from a CRLF checkout). Any other md5: stop, the live function is not the repo
   body and the rollback would restore something else. `long_open_transactions`
   should be 0 (the apply waits at most 5 s for its locks, then aborts cleanly).
2. Approve the apply file hash; apply it (one transaction; idempotent; a
   preflight aborts with `ROUTINE_DAY_EXERCISE_TIMER_V1_PREFLIGHT` and changes
   nothing when a prerequisite is missing, a column exists with another type,
   or the live function's `md5(prosrc)` is none of the two 20261106 values above
   and this package's own two values from step 3).
3. Run the readback; require 3 columns and 3 constraints, types boolean / NO /
   default false, text / YES, integer / YES, `rde_timer_enabled_total = 0`,
   `rde_total` and `rde_policy_count` equal to the preimage, `fn_prosrc_md5` =
   `398116955594fb39dd9a797ba7e8b9b6` (LF) or `08c54cac06695970c232aefcc0288abe`
   (CRLF), unchanged ACL / search_path / invoker, `fn_copies_timer = true`.
4. Then merge and deploy the application change, in either order. Old code never
   names the columns (default Off, the copy is a no-op). New code without the
   columns hides the timer setup on the routine day Add exercise screen (one
   probe per page load, `src/lib/routine-day-exercise-timer.ts`), and a timer-On
   save that still meets a missing column answers the plain "timers aren't
   available yet" notice after undoing its rows.

Rollback: roll the deployment back first (so nobody saves a new setup), run
`.rollback-preimage.sql` and keep its output, then run `.rollback.sql`. It
restores the exact 20261106 function body and ACL, then drops the three
constraints and columns: saved routine day timer setups are lost (the preimage
output is the record), sessions already started keep their timer values, and no
routine, day, exercise or session row is deleted. Idempotent.

Scratch test (pinned PGlite 0.5.13, not in CI): apply, readback, re-apply,
copy, request-body injection ignored, constraint failures, guard failures,
rollback, rollback re-run, re-apply and four preflight-abort databases
(including a hand-edited live function body) all passed (39/39) before this
package was proposed.

## 20261231000000_sets_feel_flag_fitness_v1

Adds the nullable `fitness.sets.feel` (easy | good | hard) and `fitness.sets.flag` (pain | form) columns for the version 6
workout screen's per-set "How was it?" answer. The app writes them only while `FITNESS_FLAG_SET_FEEL_PERSISTENCE` is on
(off in production), so the order relative to the deploy does not matter. Written, not applied.

Files: `.sql` (apply) and `.rollback.sql` (drops only the two constraints and two columns; export saved answers first).

## 20270101000000_routine_day_exercise_find_weight_fitness_v1

Adds the boolean `fitness.routine_day_exercises.find_weight` (NOT NULL, default false) behind "Re-test" on the version 6
exercise sheet: an exercise flagged this way starts its next workout with a find-your-weight test set. No earlier
find-your-weight concept exists in the repo, so this is the one column. The app writes it only while
`FITNESS_FLAG_FIND_WEIGHT_PERSISTENCE` is on (off in production), so the order relative to the deploy does not matter.
Written, not applied.

Files: `.sql` (apply) and `.rollback.sql` (drops only that column; export flagged rows first).

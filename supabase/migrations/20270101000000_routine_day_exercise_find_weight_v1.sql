-- Routine day exercise find-weight v1 (2027-01-01, version 6 PR 9 "Progression visibility and new working weight").
-- "Re-test" on the exercise sheet flags an exercise so its next appearance starts with a find-your-weight test set. The
-- app saves that flag ONLY while its one flag is on (src/lib/routine-find-weight-flag.ts, off in production).
--
-- Checked first: the repo has no existing "find your weight" or "re-test" concept (repo-wide search of src/, supabase/ and
-- docs/), so this adds the one column. It is additive: a single boolean on public.routine_day_exercises, NOT NULL with a
-- constant default of false (a metadata-only change on Postgres 11+, no table rewrite, no backfill, no index, no policy
-- change; the existing routine_day_exercises update policy already lets a member update their own rows). Old application
-- code never names the column.
-- The master `fitness` schema twin is supabase/master-fitness/20270101000000_routine_day_exercise_find_weight_fitness_v1.sql.
-- WRITTEN, NOT APPLIED: applying it needs the exact sha256 to be approved.

alter table public.routine_day_exercises
  add column if not exists find_weight boolean not null default false;

comment on column public.routine_day_exercises.find_weight is
  'When true the next workout with this exercise starts with a find-your-weight test set. Written by the app only while the find-weight flag is on.';

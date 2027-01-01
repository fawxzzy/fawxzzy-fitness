-- Routine day exercise find-weight v1 -- MASTER `fitness` schema apply package (version 6 PR 9).
--
-- NOT part of the supabase/migrations replay chain (its twin there is
-- supabase/migrations/20270101000000_routine_day_exercise_find_weight_v1.sql). See supabase/master-fitness/README.md.
--
-- What it does: adds one boolean column to fitness.routine_day_exercises, `find_weight` (NOT NULL, default false), the
-- "Re-test" flag. No backfill, no index, no policy or grant change. The application writes it only while its one flag
-- (FITNESS_FLAG_FIND_WEIGHT_PERSISTENCE) is on; with the flag off it never names the column, so applying this before or
-- after the deploy is safe either way.
--
-- Properties: single transaction; lock_timeout 5s (aborts instead of queueing app traffic); preflight aborts when
-- fitness.routine_day_exercises is missing or a column of the same name already exists with another type; idempotent
-- (re-running changes nothing). WRITTEN, NOT APPLIED: apply ONLY after the exact sha256 of this file is approved.

begin;

set local lock_timeout = '5s';

do $guard$
declare
  v_bad text;
begin
  if to_regclass('fitness.routine_day_exercises') is null then
    raise exception using message = 'ROUTINE_FIND_WEIGHT_V1_PREFLIGHT: fitness.routine_day_exercises is missing.';
  end if;

  select string_agg(c.column_name || ' is ' || c.data_type, ', ')
  into v_bad
  from information_schema.columns as c
  where c.table_schema = 'fitness'
    and c.table_name = 'routine_day_exercises'
    and c.column_name = 'find_weight'
    and c.data_type <> 'boolean';

  if v_bad is not null then
    raise exception using message = 'ROUTINE_FIND_WEIGHT_V1_PREFLIGHT: unexpected existing column type: ' || v_bad;
  end if;
end
$guard$;

alter table fitness.routine_day_exercises
  add column if not exists find_weight boolean not null default false;

comment on column fitness.routine_day_exercises.find_weight is
  'When true the next workout with this exercise starts with a find-your-weight test set. Written by the app only while the find-weight flag is on.';

commit;

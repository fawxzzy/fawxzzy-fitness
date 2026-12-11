-- Routine Day Exercise Timer v1 -- MASTER `fitness` schema apply package.
--
-- NOT part of the supabase/migrations replay chain (that chain builds the
-- legacy single-schema layout; its twin is
-- supabase/migrations/20261211000000_routine_day_exercise_timer_v1.sql). See
-- supabase/master-fitness/README.md.
--
-- What it does:
--   1. adds the exercise timer SETUP columns to fitness.routine_day_exercises
--      (exercise_timer_enabled / _mode / _target_seconds, the same names, values
--      and ranges as the session_exercises setup columns from
--      20260713013116_exercise_timer_truth); the session-only run state
--      (elapsed, status, started/completed at) stays on session_exercises;
--   2. replaces fitness.start_session_from_day_v1 (same signature, same ACL) so
--      a workout started from a day copies that setup from the planned row.
--      The body is the 20261106000000 body with exactly three edits: three
--      declared variables, the ownership check becomes a SELECT INTO of the
--      planned row's timer setup, and the session_exercises insert names the
--      three timer columns.
--
-- Properties:
--   * single transaction: any failure leaves the database unchanged;
--   * a preflight guard aborts with a clear message when the session_exercises
--     timer columns or the current function are missing, when the live function
--     body (md5(prosrc)) is neither the 20261106000000 body nor this package's
--     own body (LF or CRLF apply), or when a routine day
--     timer column already exists with another type; it never edits data;
--   * lock_timeout 5s: the apply aborts instead of queueing app traffic behind a
--     long transaction (re-run later);
--   * idempotent: re-running changes nothing the second time;
--   * no backfill: no routine-day timer setup existed anywhere before this
--     (session timers already live in their own session_exercises columns);
--   * old application code keeps working (it never names the new columns; the
--     new columns default to "timer off", so the copy is a no-op for it).
-- Apply ONLY after the exact sha256 of this file is approved.

begin;

set local lock_timeout = '5s';

do $guard$
declare
  v_missing text;
begin
  if to_regclass('fitness.routine_day_exercises') is null then
    raise exception using message = 'ROUTINE_DAY_EXERCISE_TIMER_V1_PREFLIGHT: fitness.routine_day_exercises is missing.';
  end if;

  select string_agg(required.column_name, ', ' order by required.column_name)
  into v_missing
  from (values ('exercise_timer_enabled'), ('exercise_timer_mode'), ('exercise_timer_target_seconds')) as required(column_name)
  where not exists (
    select 1
    from information_schema.columns as c
    where c.table_schema = 'fitness'
      and c.table_name = 'session_exercises'
      and c.column_name = required.column_name
  );

  if v_missing is not null then
    raise exception using
      message = 'ROUTINE_DAY_EXERCISE_TIMER_V1_PREFLIGHT: fitness.session_exercises lacks ' || v_missing || '; apply the exercise timer truth columns first.';
  end if;

  if to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)') is null then
    raise exception using
      message = 'ROUTINE_DAY_EXERCISE_TIMER_V1_PREFLIGHT: fitness.start_session_from_day_v1 is missing; apply 20261106000000_session_start_atomicity_fitness_v1 first.';
  end if;

  -- The live body must be the 20261106000000 body (LF or CRLF apply) or this
  -- package's own body (re-apply). Anything else is an unknown edit this
  -- package would silently overwrite: stop instead.
  select md5(p.prosrc)
  into v_missing
  from pg_catalog.pg_proc as p
  where p.oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)');

  if v_missing not in (
    '2718af4456a94c4130938935735c9c9f', -- 20261106000000 body, LF apply
    '3c3a522cf13e2bcf5c600ddf13c917c5', -- 20261106000000 body, CRLF apply
    '398116955594fb39dd9a797ba7e8b9b6', -- this package's body, LF apply (re-apply)
    '08c54cac06695970c232aefcc0288abe'  -- this package's body, CRLF apply (re-apply)
  ) then
    raise exception using
      message = 'ROUTINE_DAY_EXERCISE_TIMER_V1_PREFLIGHT: fitness.start_session_from_day_v1 has an unexpected body (md5(prosrc) ' || v_missing || '); stop and inspect.';
  end if;

  select string_agg(c.column_name || ' is ' || c.data_type, ', ' order by c.column_name)
  into v_missing
  from information_schema.columns as c
  where c.table_schema = 'fitness'
    and c.table_name = 'routine_day_exercises'
    and (
      (c.column_name = 'exercise_timer_enabled' and c.data_type <> 'boolean')
      or (c.column_name = 'exercise_timer_mode' and c.data_type <> 'text')
      or (c.column_name = 'exercise_timer_target_seconds' and c.data_type <> 'integer')
    );

  if v_missing is not null then
    raise exception using
      message = 'ROUTINE_DAY_EXERCISE_TIMER_V1_PREFLIGHT: fitness.routine_day_exercises already has ' || v_missing || '; stop and inspect.';
  end if;
end
$guard$;

alter table fitness.routine_day_exercises
  add column if not exists exercise_timer_enabled boolean not null default false,
  add column if not exists exercise_timer_mode text,
  add column if not exists exercise_timer_target_seconds integer;

alter table fitness.routine_day_exercises
  drop constraint if exists routine_day_exercises_timer_mode_check,
  add constraint routine_day_exercises_timer_mode_check
    check (exercise_timer_mode is null or exercise_timer_mode in ('count_up', 'countdown')),
  drop constraint if exists routine_day_exercises_timer_target_check,
  add constraint routine_day_exercises_timer_target_check
    check (exercise_timer_target_seconds is null or exercise_timer_target_seconds between 1 and 86400),
  drop constraint if exists routine_day_exercises_timer_enabled_config_check,
  add constraint routine_day_exercises_timer_enabled_config_check
    check (not exercise_timer_enabled or exercise_timer_mode is not null);

comment on column fitness.routine_day_exercises.exercise_timer_enabled is
  'Exercise timer setup for this planned exercise (a stopwatch, not a rest timer). Copied to session_exercises when a workout starts from the day.';
comment on column fitness.routine_day_exercises.exercise_timer_mode is
  'count_up or countdown; required when exercise_timer_enabled. Same values as session_exercises.exercise_timer_mode.';
comment on column fitness.routine_day_exercises.exercise_timer_target_seconds is
  'Countdown target in seconds (1-86400); NULL for count_up. Same range as session_exercises.exercise_timer_target_seconds.';

create or replace function fitness.start_session_from_day_v1(
  p_authenticated_user_id uuid,
  p_routine_id uuid,
  p_day_id uuid,
  p_routine_name text,
  p_routine_day_name text,
  p_exercises jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := p_authenticated_user_id;
  v_routine_day_index int;
  v_existing_session_id uuid;
  v_session_id uuid;
  v_exercise jsonb;
  v_exercise_count int := 0;
  v_timer_enabled boolean;
  v_timer_mode text;
  v_timer_target_seconds int;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception using
      errcode = '42501',
      message = 'SESSION_START_REQUIRES_SERVICE_ROLE';
  end if;

  if v_user_id is null then
    raise exception using
      errcode = '22023',
      message = 'SESSION_START_REQUIRES_AUTHENTICATED_USER_ID';
  end if;

  if p_routine_id is null or p_day_id is null then
    raise exception using
      errcode = '22023',
      message = 'SESSION_START_REQUIRES_ROUTINE_AND_DAY';
  end if;

  if jsonb_typeof(p_exercises) is distinct from 'array' then
    raise exception using
      errcode = '22023',
      message = 'SESSION_START_EXERCISES_MUST_BE_AN_ARRAY';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'session_start_v1:' || v_user_id::text || ':' || p_routine_id::text,
      0
    )
  );

  select session_row.id
  into v_existing_session_id
  from fitness.sessions as session_row
  where session_row.user_id = v_user_id
    and session_row.routine_id = p_routine_id
    and session_row.status = 'in_progress'
  order by session_row.performed_at desc
  limit 1;

  if v_existing_session_id is not null then
    return jsonb_build_object(
      'schemaVersion', 'fitness.session-start-response.v1',
      'outcome', 'existing',
      'sessionId', v_existing_session_id::text,
      'exerciseCount', null
    );
  end if;

  select routine_day.day_index
  into v_routine_day_index
  from fitness.routine_days as routine_day
  where routine_day.id = p_day_id
    and routine_day.routine_id = p_routine_id
    and routine_day.user_id = v_user_id;

  if not found then
    raise exception 'session start routine day was not found for this user';
  end if;

  if not exists (
    select 1
    from fitness.routines as routine
    where routine.id = p_routine_id
      and routine.user_id = v_user_id
  ) then
    raise exception 'session start routine was not found for this user';
  end if;

  begin
    insert into fitness.sessions (
      user_id,
      routine_id,
      routine_day_index,
      name,
      routine_day_name,
      status
    )
    values (
      v_user_id,
      p_routine_id,
      v_routine_day_index,
      p_routine_name,
      p_routine_day_name,
      'in_progress'
    )
    returning id into v_session_id;

    for v_exercise in select value from jsonb_array_elements(p_exercises)
    loop
      if coalesce(v_exercise ->> 'exerciseId', '') = ''
        or coalesce(v_exercise ->> 'routineDayExerciseId', '') = ''
        or (v_exercise ->> 'position') is null
      then
        raise exception 'session start exercise record is invalid';
      end if;

      -- The planned row is both the ownership check and the source of the exercise timer setup: the timer
      -- config is read from the database, never from the request body.
      select
        planned_exercise.exercise_timer_enabled,
        planned_exercise.exercise_timer_mode,
        planned_exercise.exercise_timer_target_seconds
      into v_timer_enabled, v_timer_mode, v_timer_target_seconds
      from fitness.routine_day_exercises as planned_exercise
      where planned_exercise.id = (v_exercise ->> 'routineDayExerciseId')::uuid
        and planned_exercise.routine_day_id = p_day_id
        and planned_exercise.user_id = v_user_id
        and planned_exercise.exercise_id = (v_exercise ->> 'exerciseId')::uuid;

      if not found then
        raise exception 'session start exercise was not found for this user and day';
      end if;

      v_timer_enabled := coalesce(v_timer_enabled, false);

      insert into fitness.session_exercises (
        session_id,
        user_id,
        exercise_id,
        routine_day_exercise_id,
        position,
        notes,
        is_skipped,
        measurement_type,
        default_unit,
        target_sets_min,
        target_sets_max,
        target_reps_min,
        target_reps_max,
        target_weight_min,
        target_weight_max,
        target_weight_unit,
        target_time_seconds_min,
        target_time_seconds_max,
        target_distance_min,
        target_distance_max,
        target_distance_unit,
        target_calories_min,
        target_calories_max,
        exercise_timer_enabled,
        exercise_timer_mode,
        exercise_timer_target_seconds
      )
      values (
        v_session_id,
        v_user_id,
        (v_exercise ->> 'exerciseId')::uuid,
        (v_exercise ->> 'routineDayExerciseId')::uuid,
        (v_exercise ->> 'position')::int,
        null,
        false,
        v_exercise ->> 'measurementType',
        v_exercise ->> 'defaultUnit',
        (v_exercise ->> 'targetSetsMin')::int,
        (v_exercise ->> 'targetSetsMax')::int,
        (v_exercise ->> 'targetRepsMin')::int,
        (v_exercise ->> 'targetRepsMax')::int,
        (v_exercise ->> 'targetWeightMin')::numeric,
        (v_exercise ->> 'targetWeightMax')::numeric,
        v_exercise ->> 'targetWeightUnit',
        (v_exercise ->> 'targetTimeSecondsMin')::int,
        (v_exercise ->> 'targetTimeSecondsMax')::int,
        (v_exercise ->> 'targetDistanceMin')::numeric,
        (v_exercise ->> 'targetDistanceMax')::numeric,
        v_exercise ->> 'targetDistanceUnit',
        (v_exercise ->> 'targetCaloriesMin')::numeric,
        (v_exercise ->> 'targetCaloriesMax')::numeric,
        v_timer_enabled,
        case when v_timer_enabled then v_timer_mode end,
        case when v_timer_enabled then v_timer_target_seconds end
      );

      v_exercise_count := v_exercise_count + 1;
    end loop;
  exception
    when unique_violation then
      select session_row.id
      into v_existing_session_id
      from fitness.sessions as session_row
      where session_row.user_id = v_user_id
        and session_row.routine_id = p_routine_id
        and session_row.status = 'in_progress'
      order by session_row.performed_at desc
      limit 1;

      if v_existing_session_id is null then
        raise;
      end if;

      return jsonb_build_object(
        'schemaVersion', 'fitness.session-start-response.v1',
        'outcome', 'existing',
        'sessionId', v_existing_session_id::text,
        'exerciseCount', null
      );
  end;

  return jsonb_build_object(
    'schemaVersion', 'fitness.session-start-response.v1',
    'outcome', 'created',
    'sessionId', v_session_id::text,
    'exerciseCount', v_exercise_count
  );
end;
$function$;

revoke all on function fitness.start_session_from_day_v1(
  uuid, uuid, uuid, text, text, jsonb
) from public, anon, authenticated;
grant execute on function fitness.start_session_from_day_v1(
  uuid, uuid, uuid, text, text, jsonb
) to service_role;

-- Ask PostgREST to pick up the new columns now (delivered at commit).
notify pgrst, 'reload schema';

commit;

-- Routine Day Exercise Timer v1 (2026-12-11).
-- The exercise timer setup (a stopwatch, not a rest timer) can now be saved on a planned routine day exercise,
-- and starting a workout from that day copies it onto the session exercise. Until now the timer could only be
-- set when adding an exercise to a live workout (session_exercises columns from 20260713013116); routine days
-- had nowhere to keep it.
--
-- 1. routine_day_exercises gets the three setup columns with the same names, values and ranges as the
--    session_exercises setup columns. Run state (elapsed, status, started/completed at) stays session-only.
-- 2. start_session_from_day_v1 keeps its signature and ACL; its body reads the planned row's timer setup in
--    the same query that already proves the planned row belongs to the member and day, and inserts it.
-- No backfill (no routine-day timer setup existed before). Old application code never names the new columns.
-- The master `fitness` schema twin is supabase/master-fitness/20261211000000_routine_day_exercise_timer_fitness_v1.sql.

alter table public.routine_day_exercises
  add column if not exists exercise_timer_enabled boolean not null default false,
  add column if not exists exercise_timer_mode text,
  add column if not exists exercise_timer_target_seconds integer;

alter table public.routine_day_exercises
  drop constraint if exists routine_day_exercises_timer_mode_check,
  add constraint routine_day_exercises_timer_mode_check
    check (exercise_timer_mode is null or exercise_timer_mode in ('count_up', 'countdown')),
  drop constraint if exists routine_day_exercises_timer_target_check,
  add constraint routine_day_exercises_timer_target_check
    check (exercise_timer_target_seconds is null or exercise_timer_target_seconds between 1 and 86400),
  drop constraint if exists routine_day_exercises_timer_enabled_config_check,
  add constraint routine_day_exercises_timer_enabled_config_check
    check (not exercise_timer_enabled or exercise_timer_mode is not null);

comment on column public.routine_day_exercises.exercise_timer_enabled is
  'Exercise timer setup for this planned exercise (a stopwatch, not a rest timer). Copied to session_exercises when a workout starts from the day.';
comment on column public.routine_day_exercises.exercise_timer_mode is
  'count_up or countdown; required when exercise_timer_enabled. Same values as session_exercises.exercise_timer_mode.';
comment on column public.routine_day_exercises.exercise_timer_target_seconds is
  'Countdown target in seconds (1-86400); NULL for count_up. Same range as session_exercises.exercise_timer_target_seconds.';

create or replace function public.start_session_from_day_v1(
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
  from public.sessions as session_row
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
  from public.routine_days as routine_day
  where routine_day.id = p_day_id
    and routine_day.routine_id = p_routine_id
    and routine_day.user_id = v_user_id;

  if not found then
    raise exception 'session start routine day was not found for this user';
  end if;

  if not exists (
    select 1
    from public.routines as routine
    where routine.id = p_routine_id
      and routine.user_id = v_user_id
  ) then
    raise exception 'session start routine was not found for this user';
  end if;

  begin
    insert into public.sessions (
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
      from public.routine_day_exercises as planned_exercise
      where planned_exercise.id = (v_exercise ->> 'routineDayExerciseId')::uuid
        and planned_exercise.routine_day_id = p_day_id
        and planned_exercise.user_id = v_user_id
        and planned_exercise.exercise_id = (v_exercise ->> 'exerciseId')::uuid;

      if not found then
        raise exception 'session start exercise was not found for this user and day';
      end if;

      v_timer_enabled := coalesce(v_timer_enabled, false);

      insert into public.session_exercises (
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
      from public.sessions as session_row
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

revoke all on function public.start_session_from_day_v1(
  uuid, uuid, uuid, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.start_session_from_day_v1(
  uuid, uuid, uuid, text, text, jsonb
) to service_role;

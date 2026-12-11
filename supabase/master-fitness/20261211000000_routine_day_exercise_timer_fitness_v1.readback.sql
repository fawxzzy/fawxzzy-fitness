-- READ-ONLY readback after the routine day exercise timer apply (master `fitness` schema).
-- Aggregate counts and catalog facts only; no user rows are selected.
-- Expected right after the apply:
--   rde_timer_columns_present = 3, rde_timer_constraints_present = 3,
--   enabled_type = boolean / enabled_nullable = NO / enabled_default = false,
--   mode_type = text / mode_nullable = YES, target_type = integer / target_nullable = YES,
--   rde_timer_enabled_total = 0 (nothing is backfilled),
--   rde_total and rde_policy_count equal to the preimage,
--   fn_prosrc_md5 = 398116955594fb39dd9a797ba7e8b9b6 (LF apply file) or 08c54cac06695970c232aefcc0288abe (CRLF),
--   fn_acl = {postgres=X/postgres,service_role=X/postgres}, fn_search_path = {search_path=""},
--   fn_security_definer = false, fn_copies_timer = true.
select
  (select count(*) from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name in ('exercise_timer_enabled', 'exercise_timer_mode', 'exercise_timer_target_seconds')) as rde_timer_columns_present,
  (select count(*) from pg_constraint where conrelid = to_regclass('fitness.routine_day_exercises') and conname like 'routine_day_exercises_timer_%') as rde_timer_constraints_present,
  (select data_type from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_enabled') as enabled_type,
  (select is_nullable from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_enabled') as enabled_nullable,
  (select column_default from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_enabled') as enabled_default,
  (select data_type from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_mode') as mode_type,
  (select is_nullable from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_mode') as mode_nullable,
  (select data_type from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_target_seconds') as target_type,
  (select is_nullable from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name = 'exercise_timer_target_seconds') as target_nullable,
  (select count(*) from fitness.routine_day_exercises where exercise_timer_enabled) as rde_timer_enabled_total,
  (select count(*) from fitness.routine_day_exercises) as rde_total,
  (select count(*) from pg_policies where schemaname = 'fitness' and tablename = 'routine_day_exercises') as rde_policy_count,
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_prosrc_md5,
  (select proacl::text from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_acl,
  (select proconfig::text from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_search_path,
  (select prosecdef from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_security_definer,
  (select prosrc like '%planned_exercise.exercise_timer_enabled%' from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_copies_timer;

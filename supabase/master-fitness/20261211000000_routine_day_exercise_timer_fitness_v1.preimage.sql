-- READ-ONLY preimage for the routine day exercise timer apply (master `fitness` schema).
-- Aggregate counts and catalog facts only; no user rows are selected.
-- Expected before the first apply:
--   rde_table_present = 1, rde_timer_columns_present = 0, rde_timer_constraints_present = 0,
--   session_timer_setup_columns_present = 3, fn_present = 1,
--   fn_acl = {postgres=X/postgres,service_role=X/postgres}, fn_search_path = {search_path=""},
--   fn_security_definer = false,
--   fn_prosrc_md5 = 2718af4456a94c4130938935735c9c9f (20261106000000 body applied from an LF file)
--                or 3c3a522cf13e2bcf5c600ddf13c917c5 (same body applied from a CRLF checkout).
--   Any other fn_prosrc_md5 means the live function is NOT the repo body: stop, the
--   rollback would restore a different function than the one live now. The apply's
--   preflight enforces the same check (it also accepts its own body, for a re-apply).
-- Keep rde_total, rde_policy_count and in_progress_total for the readback comparison.
select
  (select count(*) from information_schema.tables where table_schema = 'fitness' and table_name = 'routine_day_exercises') as rde_table_present,
  (select count(*) from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises' and column_name in ('exercise_timer_enabled', 'exercise_timer_mode', 'exercise_timer_target_seconds')) as rde_timer_columns_present,
  (select count(*) from pg_constraint where conrelid = to_regclass('fitness.routine_day_exercises') and conname like 'routine_day_exercises_timer_%') as rde_timer_constraints_present,
  (select count(*) from information_schema.columns where table_schema = 'fitness' and table_name = 'routine_day_exercises') as rde_column_count,
  (select count(*) from information_schema.columns where table_schema = 'fitness' and table_name = 'session_exercises' and column_name in ('exercise_timer_enabled', 'exercise_timer_mode', 'exercise_timer_target_seconds')) as session_timer_setup_columns_present,
  (select count(*) from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_present,
  (select md5(prosrc) from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_prosrc_md5,
  (select proacl::text from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_acl,
  (select proconfig::text from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_search_path,
  (select prosecdef from pg_proc where oid = to_regprocedure('fitness.start_session_from_day_v1(uuid, uuid, uuid, text, text, jsonb)')) as fn_security_definer,
  (select count(*) from fitness.routine_day_exercises) as rde_total,
  (select count(*) from pg_policies where schemaname = 'fitness' and tablename = 'routine_day_exercises') as rde_policy_count,
  (select count(*) from fitness.session_exercises where exercise_timer_enabled) as session_timer_enabled_total,
  (select count(*) from fitness.sessions where status = 'in_progress') as in_progress_total,
  (select count(*) from pg_stat_activity where state <> 'idle' and xact_start < now() - interval '1 minute') as long_open_transactions;

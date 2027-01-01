-- ROLLBACK for 20270101000000_routine_day_exercise_find_weight_fitness_v1.sql (master `fitness` schema).
--
-- Order: turn the app flag off / roll the deployment back FIRST (the app never names the column while the flag is off, so
-- a late rollback cannot break the workout). If flags were saved, export them first:
--   select id, find_weight from fitness.routine_day_exercises where find_weight;
-- Then run this file. It drops only the one column the apply file added; no other table, row, index, grant or policy is
-- touched. Single transaction, idempotent. Run ONLY after the exact sha256 of this file is approved.

begin;

set local lock_timeout = '5s';

alter table fitness.routine_day_exercises
  drop column if exists find_weight;

commit;

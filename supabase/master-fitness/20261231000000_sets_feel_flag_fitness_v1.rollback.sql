-- ROLLBACK for 20261231000000_sets_feel_flag_fitness_v1.sql (master `fitness` schema).
--
-- Order: turn the app flag off / roll the deployment back FIRST (the app never names the columns while the flag is off, so
-- a late rollback cannot break logging). If answers were saved, export them first:
--   select id, feel, flag from fitness.sets where feel is not null or flag is not null;
-- Then run this file. It drops only the two constraints and two columns the apply file added; no other table, row, index,
-- grant or policy is touched. Single transaction, idempotent. Run ONLY after the exact sha256 of this file is approved.

begin;

set local lock_timeout = '5s';

alter table fitness.sets
  drop constraint if exists sets_feel_check,
  drop constraint if exists sets_flag_check;

alter table fitness.sets
  drop column if exists feel,
  drop column if exists flag;

commit;

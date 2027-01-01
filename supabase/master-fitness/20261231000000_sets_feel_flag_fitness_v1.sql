-- Sets feel + flag v1 -- MASTER `fitness` schema apply package (version 6 PR 8).
--
-- NOT part of the supabase/migrations replay chain (its twin there is
-- supabase/migrations/20261231000000_sets_feel_flag_v1.sql). See supabase/master-fitness/README.md.
--
-- What it does: adds two nullable columns to fitness.sets, `feel` (easy | good | hard) and `flag` (pain | form), with
-- check constraints. No backfill, no default, no index, no policy or grant change. The application writes them only while
-- its one flag (FITNESS_FLAG_SET_FEEL_PERSISTENCE) is on; with the flag off it never names them, so applying this before
-- or after the deploy is safe either way.
--
-- Properties: single transaction; lock_timeout 5s (aborts instead of queueing app traffic); preflight aborts when
-- fitness.sets is missing or a column of the same name already exists with another type; idempotent (re-running changes
-- nothing). WRITTEN, NOT APPLIED: apply ONLY after the exact sha256 of this file is approved.

begin;

set local lock_timeout = '5s';

do $guard$
declare
  v_bad text;
begin
  if to_regclass('fitness.sets') is null then
    raise exception using message = 'SETS_FEEL_FLAG_V1_PREFLIGHT: fitness.sets is missing.';
  end if;

  select string_agg(c.column_name || ' is ' || c.data_type, ', ')
  into v_bad
  from information_schema.columns as c
  where c.table_schema = 'fitness'
    and c.table_name = 'sets'
    and c.column_name in ('feel', 'flag')
    and c.data_type <> 'text';

  if v_bad is not null then
    raise exception using message = 'SETS_FEEL_FLAG_V1_PREFLIGHT: unexpected existing column type: ' || v_bad;
  end if;
end
$guard$;

alter table fitness.sets
  add column if not exists feel text,
  add column if not exists flag text;

alter table fitness.sets
  drop constraint if exists sets_feel_check,
  add constraint sets_feel_check check (feel is null or feel in ('easy', 'good', 'hard')),
  drop constraint if exists sets_flag_check,
  add constraint sets_flag_check check (flag is null or flag in ('pain', 'form'));

comment on column fitness.sets.feel is
  'How the set felt: easy, good or hard; NULL when not answered. Written by the app only while the set-feel flag is on.';
comment on column fitness.sets.flag is
  'Optional flag on the set: pain or form; NULL when none. Written by the app only while the set-feel flag is on.';

commit;

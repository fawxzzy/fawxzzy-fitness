-- Sets feel + flag v1 (2026-12-31, version 6 PR 8 "Workout screen with per-set feel").
-- After a set, the person can answer "How was it?" (Easy / Good / Hard) and optionally flag it (Pain / Form). The app
-- saves those two answers per set ONLY while its one flag is on (src/lib/session-set-feel-flag.ts, off in production).
--
-- This is additive and nullable: two new columns on public.sets, no backfill, no default, no index, no policy change
-- (the existing sets_update_own policy already lets a member update their own rows). Old application code never names the
-- columns. sets.rpe (numeric effort) is a different thing and is left alone.
-- The master `fitness` schema twin is supabase/master-fitness/20261231000000_sets_feel_flag_fitness_v1.sql.
-- WRITTEN, NOT APPLIED: applying it needs the exact sha256 to be approved.

alter table public.sets
  add column if not exists feel text,
  add column if not exists flag text;

alter table public.sets
  drop constraint if exists sets_feel_check,
  add constraint sets_feel_check check (feel is null or feel in ('easy', 'good', 'hard')),
  drop constraint if exists sets_flag_check,
  add constraint sets_flag_check check (flag is null or flag in ('pain', 'form'));

comment on column public.sets.feel is
  'How the set felt: easy, good or hard; NULL when not answered. Written by the app only while the set-feel flag is on.';
comment on column public.sets.flag is
  'Optional flag on the set: pain or form; NULL when none. Written by the app only while the set-feel flag is on.';

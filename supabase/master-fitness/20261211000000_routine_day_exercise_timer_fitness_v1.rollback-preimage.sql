-- READ-ONLY, run immediately BEFORE the rollback (master `fitness` schema).
-- The rollback drops the routine day timer setup columns, so any setup members saved since the apply is lost.
-- This lists exactly what would be lost (ids and setup only: no names, notes or other member data) so it can be
-- kept with the rollback receipt and re-applied by hand if the feature returns. Expected right after the apply: 0 rows.
select
  rde.id as routine_day_exercise_id,
  rde.user_id,
  rde.routine_day_id,
  rde.exercise_timer_enabled,
  rde.exercise_timer_mode,
  rde.exercise_timer_target_seconds
from fitness.routine_day_exercises as rde
where rde.exercise_timer_enabled
   or rde.exercise_timer_mode is not null
   or rde.exercise_timer_target_seconds is not null
order by rde.user_id, rde.routine_day_id, rde.id;

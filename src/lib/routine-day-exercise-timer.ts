/**
 * Routine day exercise timer (2026-12-11): the Exercise Timer setup (a stopwatch, not a rest timer) can be saved on
 * a planned routine day exercise, and starting a workout from that day copies it onto the session exercise.
 *
 * Before this, the timer could only be set when adding an exercise to a live workout (the session_exercises
 * columns from 20260713013116_exercise_timer_truth): routine days had nowhere to keep it, so the routine-day Add
 * exercise flow did not offer it (PR #306 shipped on the session columns and named this migration as the gap).
 *
 * Columns (same names, values and ranges as the session_exercises setup columns; run state stays session-only):
 *   routine_day_exercises.exercise_timer_enabled         boolean not null default false
 *   routine_day_exercises.exercise_timer_mode            'count_up' | 'countdown' | null (required when enabled)
 *   routine_day_exercises.exercise_timer_target_seconds  1..86400 | null (countdown only)
 * Migration: supabase/migrations/20261211000000_routine_day_exercise_timer_v1.sql
 * (master: supabase/master-fitness/20261211000000_routine_day_exercise_timer_fitness_v1.sql). The copy into the
 * session happens inside start_session_from_day_v1, from the planned row, so the start path needs no app change.
 *
 * Schema compatibility: until the migration is applied, any read or write naming these columns fails with a
 * missing-column error. The add page probes once and hides the timer setup (`resolveRoutineDayExerciseTimerSupport`);
 * the add action only names the columns when the timer is On, and turns a missing-column failure into the plain
 * "timers aren't available yet" notice. With the timer Off the insert is byte-for-byte what it was before.
 */
import { parseExerciseTimerConfig } from "@/lib/exercise-timer";

type SupabaseLikeError = {
  message?: string | null;
  code?: string | null;
};

export const ROUTINE_DAY_EXERCISE_TIMER_COLUMNS = [
  "exercise_timer_enabled",
  "exercise_timer_mode",
  "exercise_timer_target_seconds",
] as const;

export type RoutineDayExerciseTimerValues = {
  exercise_timer_enabled: true;
  exercise_timer_mode: "count_up" | "countdown";
  exercise_timer_target_seconds: number | null;
};

type FormDataLike = { get(name: string): FormDataEntryValue | null };

/**
 * Reads the Exercise Timer setup fields (`exerciseTimerEnabled` / `Mode` / `TargetSeconds`, the same hidden fields
 * the session add flow posts) into routine_day_exercises column values. Timer Off returns no values at all, so the
 * insert never names the new columns (works before and after the migration; the column default is Off).
 */
export function parseRoutineDayExerciseTimerFormValues(formData: FormDataLike):
  | { ok: true; values: Record<string, never> | RoutineDayExerciseTimerValues }
  | { ok: false; error: string } {
  const enabled = String(formData.get("exerciseTimerEnabled") ?? "false") === "true";
  const parsed = parseExerciseTimerConfig({
    enabled,
    mode: formData.get("exerciseTimerMode"),
    targetSeconds: formData.get("exerciseTimerTargetSeconds"),
  });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  if (!parsed.config) {
    return { ok: true, values: {} };
  }
  return {
    ok: true,
    values: {
      exercise_timer_enabled: true,
      exercise_timer_mode: parsed.config.mode,
      exercise_timer_target_seconds: parsed.config.targetSeconds,
    },
  };
}

/**
 * True when a read or write failed only because a routine_day_exercises timer column does not exist yet (migration
 * not applied). Covers PostgREST select errors (`column routine_day_exercises.exercise_timer_enabled does not exist`,
 * SQLSTATE 42703) and schema-cache write errors (`Could not find the 'exercise_timer_enabled' column of
 * 'routine_day_exercises' in the schema cache`, PGRST204). A different table's timer column does not match.
 */
export function isMissingRoutineDayExerciseTimerColumnError(error: SupabaseLikeError | null | undefined): boolean {
  const message = (error?.message ?? "").toLowerCase();
  if (!ROUTINE_DAY_EXERCISE_TIMER_COLUMNS.some((column) => message.includes(column))) {
    return false;
  }
  if (!message.includes("routine_day_exercises")) {
    return false;
  }
  return (
    message.includes("does not exist")
    || message.includes("schema cache")
    || message.includes("could not find")
    || error?.code === "42703"
    || error?.code === "PGRST204"
  );
}

/**
 * Turns the add page's one-row probe (`select exercise_timer_enabled ... limit 1`) into "offer the timer or not".
 * Only a clean result offers it: a missing column hides it (migration not applied), and any other error hides it
 * too, because offering a setup that then fails to save is worse than not offering it this time.
 */
export function resolveRoutineDayExerciseTimerSupport(probe: { error: SupabaseLikeError | null }): boolean {
  return !probe.error;
}

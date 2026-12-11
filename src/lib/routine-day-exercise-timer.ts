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

// ---------------------------------------------------------------------------------------------------------------
// Copies (2026-12-11 follow-up): every code path that copies planned rows (duplicate routine, duplicate day,
// populate day, plan-linked clones) carries the timer setup. The registry of copy sites and the contract test that
// guards them: src/lib/routine-day-exercise-copy-sites.ts + tests/routine-day-exercise-timer-copy.contract.test.ts.

/** Column list for selects that read planned rows in order to copy them. */
export const ROUTINE_DAY_EXERCISE_TIMER_SELECT = ROUTINE_DAY_EXERCISE_TIMER_COLUMNS.join(", ");

export type RoutineDayExerciseTimerCopySource = {
  exercise_timer_enabled?: unknown;
  exercise_timer_mode?: unknown;
  exercise_timer_target_seconds?: unknown;
} | null | undefined;

/**
 * The timer setup to write on a copy of `source`. A row with the timer Off (or a row read before the migration,
 * which has no timer fields at all) gives no values, so the copy insert names no timer column and the column
 * default (Off) applies: the same "only name the columns when On" rule the add flow follows.
 */
export function pickRoutineDayExerciseTimerCopyValues(
  source: RoutineDayExerciseTimerCopySource,
): Record<string, never> | RoutineDayExerciseTimerValues {
  if (!source || source.exercise_timer_enabled !== true) {
    return {};
  }
  const mode = source.exercise_timer_mode;
  if (mode !== "count_up" && mode !== "countdown") {
    return {};
  }
  const target = source.exercise_timer_target_seconds;
  return {
    exercise_timer_enabled: true,
    exercise_timer_mode: mode,
    exercise_timer_target_seconds: typeof target === "number" && Number.isInteger(target) ? target : null,
  };
}

/** True when picked/parsed timer values describe a timer that is On (the `{}` "Off" result is not). */
export function isRoutineDayExerciseTimerOn(
  values: Record<string, never> | RoutineDayExerciseTimerValues,
): values is RoutineDayExerciseTimerValues {
  return (values as Partial<RoutineDayExerciseTimerValues>).exercise_timer_enabled === true;
}

type TimerColumn = (typeof ROUTINE_DAY_EXERCISE_TIMER_COLUMNS)[number];

/** Drops the timer columns from a payload (schema-compat retry before the migration, and spread copies). */
export function omitRoutineDayExerciseTimerColumns<T extends Record<string, unknown>>(payload: T): Omit<T, TimerColumn> {
  const next: Record<string, unknown> = { ...payload };
  for (const column of ROUTINE_DAY_EXERCISE_TIMER_COLUMNS) {
    delete next[column];
  }
  return next as Omit<T, TimerColumn>;
}

/** True when the payload names at least one timer column. */
export function hasRoutineDayExerciseTimerColumns(payload: Record<string, unknown>): boolean {
  return ROUTINE_DAY_EXERCISE_TIMER_COLUMNS.some((column) => Object.hasOwn(payload, column));
}

export type RoutineDayExerciseTimerLinkedRow = RoutineDayExerciseTimerCopySource & {
  id?: string | null;
  created_at?: string | null;
  routine_day_id?: string | null;
  workout_plan_template_exercise_id?: string | null;
};

/**
 * Columns the linked-row lookup reads. routine_day_exercises has no updated_at, so "first" is the newest row by
 * created_at, then the lowest id (a stable tie-break), never the order the database happened to return.
 */
export const ROUTINE_DAY_EXERCISE_TIMER_LINKED_SELECT =
  `id, created_at, routine_day_id, workout_plan_template_exercise_id, ${ROUTINE_DAY_EXERCISE_TIMER_SELECT}`;

function compareLinkedRowsNewestFirst(a: RoutineDayExerciseTimerLinkedRow, b: RoutineDayExerciseTimerLinkedRow): number {
  const aTime = Date.parse(a?.created_at ?? "");
  const bTime = Date.parse(b?.created_at ?? "");
  const aKey = Number.isFinite(aTime) ? aTime : Number.NEGATIVE_INFINITY;
  const bKey = Number.isFinite(bTime) ? bTime : Number.NEGATIVE_INFINITY;
  if (aKey !== bKey) return bKey > aKey ? 1 : -1;
  const aId = a?.id ?? "";
  const bId = b?.id ?? "";
  return aId < bId ? -1 : aId > bId ? 1 : 0;
}

/**
 * Plan (workout_plan_template_exercises) rows have no timer columns, so a day cloned from a plan takes the timer
 * setup from the planned rows already linked to the same plan exercise. The source day's row wins when it exists
 * (its setup is the one the member is copying, On or Off); otherwise the first linked row with the timer On, where
 * "first" is newest created_at, then lowest id, so the result does not depend on the order rows come back in.
 * Product choice (kept as is): with no source-day row, one linked row with the timer On wins over rows with it Off.
 * Returns plan exercise id -> timer values; a plan exercise with no entry is copied with the timer Off.
 */
export function selectRoutineDayExerciseTimerByPlanExercise(
  unorderedRows: readonly RoutineDayExerciseTimerLinkedRow[],
  preferredRoutineDayId?: string | null,
): Map<string, RoutineDayExerciseTimerValues> {
  const rows = [...unorderedRows].sort(compareLinkedRowsNewestFirst);
  const decided = new Set<string>();
  const result = new Map<string, RoutineDayExerciseTimerValues>();
  const preferred = preferredRoutineDayId?.trim() || null;
  if (preferred) {
    for (const row of rows) {
      const planExerciseId = row?.workout_plan_template_exercise_id;
      if (!planExerciseId || row?.routine_day_id !== preferred || decided.has(planExerciseId)) continue;
      decided.add(planExerciseId);
      const values = pickRoutineDayExerciseTimerCopyValues(row);
      if (isRoutineDayExerciseTimerOn(values)) result.set(planExerciseId, values);
    }
  }
  for (const row of rows) {
    const planExerciseId = row?.workout_plan_template_exercise_id;
    if (!planExerciseId || decided.has(planExerciseId)) continue;
    const values = pickRoutineDayExerciseTimerCopyValues(row);
    if (isRoutineDayExerciseTimerOn(values)) {
      decided.add(planExerciseId);
      result.set(planExerciseId, values);
    }
  }
  return result;
}

export type RoutineDayExerciseTimerUpdateValues =
  | RoutineDayExerciseTimerValues
  | { exercise_timer_enabled: false; exercise_timer_mode: null; exercise_timer_target_seconds: null };

/**
 * Edit (update) of an existing planned exercise. Unlike an insert, turning the timer Off has to write Off
 * explicitly, so: no timer fields posted (the setup was not shown, e.g. before the migration or for a stretch)
 * -> `values: null`, leave the columns alone; Off -> explicit Off values; On -> the validated setup.
 */
export function parseRoutineDayExerciseTimerUpdateValues(formData: FormDataLike):
  | { ok: true; values: RoutineDayExerciseTimerUpdateValues | null }
  | { ok: false; error: string } {
  if (formData.get("exerciseTimerEnabled") === null) {
    return { ok: true, values: null };
  }
  const parsed = parseRoutineDayExerciseTimerFormValues(formData);
  if (!parsed.ok) {
    return parsed;
  }
  if (isRoutineDayExerciseTimerOn(parsed.values)) {
    return { ok: true, values: parsed.values };
  }
  return {
    ok: true,
    values: { exercise_timer_enabled: false, exercise_timer_mode: null, exercise_timer_target_seconds: null },
  };
}

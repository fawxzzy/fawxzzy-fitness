/**
 * Registry of every place in the app code (TypeScript under src/) that writes NEW routine_day_exercises rows
 * (2026-12-11, timer follow-up). The contract test scans src/ only; database functions are listed by hand below.
 *
 * Why: PR #331 added the Exercise Timer setup columns to routine_day_exercises, and three copy paths (duplicate
 * routine, duplicate/populate day, plan-linked day clone) kept copying planned rows without them, so a copy silently
 * lost the timer. Every new column on this table has the same risk, so the copy paths are listed here and
 * tests/routine-day-exercise-timer-copy.contract.test.ts holds them to it:
 *   - every insert into routine_day_exercises in src/ (direct `.from("routine_day_exercises").insert/upsert`, or a
 *     call to `insertRoutineDayExerciseAtEnd` / `insertRoutineDayExerciseCopiesWithCompat`) must be listed here, by
 *     file and enclosing top-level function, and nothing listed here may be stale;
 *   - a `copy` site must carry the timer in the rows it builds (one of ROUTINE_DAY_EXERCISE_TIMER_CARRY_TOKENS in the
 *     function body), and the select that reads its source rows must name the timer columns (`*`, or a constant that
 *     includes ROUTINE_DAY_EXERCISE_TIMER_SELECT / all three column names);
 *   - a `copy-helper` must keep the timer compat retry (drop the columns only when the database lacks them);
 *   - any other mention of the table name in code (a `.from("routine_day_exercises")` kept in a variable instead of
 *     chained, or the name passed as a value) must be listed in ROUTINE_DAY_EXERCISE_TABLE_REFERENCES or above,
 *     so an insert written in two statements cannot slip past the scan. Comments are ignored.
 *
 * Database functions that insert rows (not scanned; recheck by hand when a column is added):
 *   - create_planner_routine_v1 (supabase/migrations/20260729000000_planner_persistence_adapter_v1.sql, the
 *     `insert into public.routine_day_exercises` at line 594): a CREATE site, not a copy. It builds rows from the
 *     planner payload, so the timer setup is whatever the payload says (today none: rows get the column default, Off).
 *
 * Adding a site: add the entry here first. A `create` site builds rows from scratch (a template, a form), so it has
 * no source row to copy from; say where its timer setup comes from (or that it has none) in `why`.
 *
 * Copies the app cannot carry yet (no column to carry from), listed so nobody assumes they are covered:
 *   - day -> plan: workout_plan_template_exercises has no timer columns, so saving a day as a plan stores no timer
 *     (plan clones recover it from linked planned rows, see cloneWorkoutPlanTemplateIntoRoutineDay). DB follow-up.
 *   - account export (src/lib/account-workout-export.ts) does not export the routine timer setup.
 */
export type RoutineDayExerciseWriteSite = {
  /** Repo-relative path. */
  file: string;
  /** Enclosing top-level function (or const) that holds the insert or the helper call. */
  owner: string;
  kind: "copy" | "copy-helper" | "create";
  /**
   * For `copy`: where the copied (source) rows are selected, and the select used there: `*`, or the name of a column
   * constant that must appear in that function and include the timer columns.
   */
  source?: { file: string; owner: string; select: string };
  why: string;
};

/**
 * What a copy's row builder must contain: the per-row pick (row copies), or the linked-row timer lookup result spread
 * into each row (plan clones, `timerResult.timers.get(<plan exercise id>)`).
 */
export const ROUTINE_DAY_EXERCISE_TIMER_CARRY_TOKENS = [
  "pickRoutineDayExerciseTimerCopyValues(",
  "timerResult.timers.get(",
] as const;

export const ROUTINE_DAY_EXERCISE_WRITE_SITES: readonly RoutineDayExerciseWriteSite[] = [
  {
    file: "src/app/routines/actions.ts",
    owner: "duplicateRoutineAction",
    kind: "copy",
    source: {
      file: "src/app/routines/actions.ts",
      owner: "duplicateRoutineAction",
      select: "ROUTINE_DAY_EXERCISE_ROUTINE_COPY_SELECT_WITH_TIMER",
    },
    why: "Duplicate routine: copies every planned row of every day.",
  },
  {
    file: "src/app/routines/actions.ts",
    owner: "cloneLegacyRoutineDayExercisesIntoDestination",
    kind: "copy",
    source: {
      file: "src/lib/workout-plan-templates.ts",
      // loadRoutineDayExercisesWithWorkoutPlanCompat (what the day actions call) is an alias of this loader.
      owner: "loadRoutineDayExercisesWithTemplateCompat",
      select: "*",
    },
    why: "Duplicate day / populate day from a day that is not linked to a plan.",
  },
  {
    file: "src/app/routines/actions.ts",
    owner: "insertRoutineDayExerciseCopiesWithCompat",
    kind: "copy-helper",
    why: "Shared insert for the two copies above, with the older-database retries.",
  },
  {
    file: "src/lib/workout-plan-templates.ts",
    owner: "cloneWorkoutPlanTemplateIntoRoutineDay",
    kind: "copy",
    source: {
      file: "src/lib/workout-plan-templates.ts",
      owner: "loadLinkedRoutineDayExerciseTimers",
      select: "ROUTINE_DAY_EXERCISE_TIMER_LINKED_SELECT",
    },
    why: "Duplicate / populate day from a plan: plan rows have no timer, so it comes from linked planned rows.",
  },
  {
    file: "src/app/routines/[id]/edit/day/actions.ts",
    owner: "insertRoutineDayExerciseWithCompat",
    kind: "create",
    why: "Add exercise to a day: the timer setup comes from the form (parseRoutineDayExerciseTimerFormValues).",
  },
  {
    file: "src/app/curated-onboarding/actions.ts",
    owner: "createCuratedRoutineDraft",
    kind: "create",
    why: "Curated onboarding routine built from a static template: no timer setup.",
  },
  {
    file: "src/app/routines/starter-actions.ts",
    owner: "createStarterRoutineAction",
    kind: "create",
    why: "Starter routine built from a static template: no timer setup.",
  },
];

export type RoutineDayExerciseTableReference = {
  /** Repo-relative path. */
  file: string;
  /** Enclosing top-level declaration (function, const, type or interface). */
  owner: string;
  why: string;
};

/**
 * Mentions of the table name that are not a chained `.from("routine_day_exercises").<operation>(...)` query and are
 * not a registered write site: each is checked by hand to never insert rows on its own.
 */
export const ROUTINE_DAY_EXERCISE_TABLE_REFERENCES: readonly RoutineDayExerciseTableReference[] = [
  {
    file: "src/app/session/[id]/actions-working-weight.ts",
    owner: "FindWeightReadClient",
    why: "Structural client type for the find_weight read/update (no insert; the repository only updates existing rows).",
  },
  {
    file: "src/app/session/[id]/actions-working-weight.ts",
    owner: "FindWeightWriteClient",
    why: "Structural client type for the find_weight read/update (no insert; the repository only updates existing rows).",
  },
  {
    file: "src/lib/ordered-position-insert.ts",
    owner: "OrderedTableName",
    why: "Type of the tables the ordered insert helper accepts.",
  },
  {
    file: "src/lib/ordered-position-insert.ts",
    owner: "insertRoutineDayExerciseAtEnd",
    why: "The generic ordered insert helper; each caller is a registered write site (scanned by name).",
  },
  {
    file: "src/lib/progression-schema-compat.ts",
    owner: "isMissingProgressionPlaybookColumnError",
    why: "Error-message match for the progression compat retry.",
  },
  {
    file: "src/lib/routine-day-exercise-timer.ts",
    owner: "isMissingRoutineDayExerciseTimerColumnError",
    why: "Error-message match for the timer compat retry.",
  },
  {
    file: "src/lib/workout-plan-templates.ts",
    owner: "isMissingRoutineDayExerciseTemplateColumnError",
    why: "Error-message match for the plan-link compat retry.",
  },
  {
    file: "src/lib/supabase/database.types.ts",
    owner: "Database",
    why: "Generated types (foreign-key referencedRelation).",
  },
];

import assert from "node:assert/strict";
import test from "node:test";
import { EXERCISE_TIMER_EDIT_UNAVAILABLE_MESSAGE } from "../src/lib/add-exercise-error-copy.ts";
import { createSupabaseRecorder, formDataOf, loadActionModule } from "./helpers/action-vm.mjs";

// Drives the REAL copy and edit paths for the routine-day Exercise Timer setup (2026-12-11 follow-up to PR #331)
// with only Supabase/auth/revalidation substituted: duplicate routine, plan-linked day clone, and the edit-day
// update (switch On, switch Off, setup not shown, older database without the columns, shared-plan sync).
// The static guard that every copy site is covered: tests/routine-day-exercise-timer-copy.contract.test.ts.

const TIMER_COLUMNS = ["exercise_timer_enabled", "exercise_timer_mode", "exercise_timer_target_seconds"];
const ON_COUNT_UP = { exercise_timer_enabled: true, exercise_timer_mode: "count_up", exercise_timer_target_seconds: null };
const ON_COUNTDOWN = { exercise_timer_enabled: true, exercise_timer_mode: "countdown", exercise_timer_target_seconds: 45 };
const OFF = { exercise_timer_enabled: false, exercise_timer_mode: null, exercise_timer_target_seconds: null };
const missingTimerColumn = { code: "PGRST204", message: "Could not find the 'exercise_timer_enabled' column of 'routine_day_exercises' in the schema cache" };
const missingTimerSelect = { code: "42703", message: "column routine_day_exercises.exercise_timer_enabled does not exist" };

const selectOf = (call) => call.filters.find(([name]) => name === "select")?.[1] ?? "";
const timerKeysOf = (row) => TIMER_COLUMNS.filter((column) => Object.hasOwn(row, column));

// ---------------------------------------------------------------- duplicate routine

function loadDuplicateRoutine({ sourceRows, failTimerSelect = false, failTimerInsert = false } = {}) {
  const recorder = createSupabaseRecorder((call) => {
    if (call.table === "routines" && call.op === "select" && selectOf(call) === "name") return { data: [], error: null };
    if (call.table === "routines" && call.op === "select") {
      return { data: { id: "routine-src", name: "Push", cycle_length_days: 7, timezone: "UTC", start_date: "2026-12-01", weight_unit: "lbs" }, error: null };
    }
    if (call.table === "routines" && call.op === "insert") return { data: { id: "routine-new" }, error: null };
    if (call.table === "routine_days" && call.op === "insert") return { data: [{ id: "day-new-1", day_index: 1 }], error: null };
    if (call.table === "routine_day_exercises" && call.op === "select") {
      if (failTimerSelect && selectOf(call).includes("exercise_timer_enabled")) return { data: null, error: missingTimerSelect };
      return { data: sourceRows, error: null };
    }
    if (call.table === "routine_day_exercises" && call.op === "insert") {
      if (failTimerInsert && call.payload.some((row) => timerKeysOf(row).length > 0)) return { data: null, error: missingTimerColumn };
      return { data: null, error: null };
    }
    return undefined;
  });
  const actions = loadActionModule("src/app/routines/actions.ts", {
    "server-only": {},
    "next/cache": { revalidatePath() {}, unstable_cache: (fn) => fn },
    "@/lib/auth": { requireUser: async () => ({ id: "user-1" }) },
    "@/lib/supabase/server": { supabaseServer: async () => recorder.client },
    "@/lib/billing/pro-access": { loadProAccessSnapshot: async () => ({ accessState: "pro" }) },
    "@/lib/revalidation": {
      getRoutineEditPath: (id) => `/routines/${id}/edit`,
      getRoutineHomePath: (id) => `/routines/${id}`,
      revalidateRoutinesViews() {},
    },
    "@/lib/workout-plan-templates": {
      loadRoutineDaysWithWorkoutPlanCompat: async () => ({ data: [{ id: "day-src-1", day_index: 1, name: "Push" }], error: null }),
      omitRoutineDayTemplateColumns: (row) => row,
    },
  });
  return { ...actions, calls: recorder.calls };
}

const sourceRow = (extra) => ({ routine_day_id: "day-src-1", exercise_id: "ex-1", position: 1, target_sets: 3, ...extra });

test("duplicate routine: reads the timer columns and copies a timer that is On; an Off row names no timer column", async () => {
  const { duplicateRoutineAction, calls } = loadDuplicateRoutine({
    sourceRows: [
      sourceRow({ exercise_id: "ex-1", ...ON_COUNTDOWN }),
      sourceRow({ exercise_id: "ex-2", position: 2, ...OFF }),
    ],
  });
  const result = await duplicateRoutineAction(formDataOf({ sourceRoutineId: "routine-src" }));
  assert.equal(result.ok, true);
  const select = calls.find((call) => call.table === "routine_day_exercises" && call.op === "select");
  for (const column of TIMER_COLUMNS) assert.ok(selectOf(select).includes(column), `source select names ${column}`);
  const insert = calls.find((call) => call.table === "routine_day_exercises" && call.op === "insert");
  assert.equal(insert.payload.length, 2);
  assert.deepEqual({ ...insert.payload[0] }, { ...sourceRow({ exercise_id: "ex-1" }), ...ON_COUNTDOWN, user_id: "user-1", routine_day_id: "day-new-1" });
  assert.deepEqual(timerKeysOf(insert.payload[1]), [], "the Off copy is the same insert as before the migration");
  assert.equal(insert.payload[1].routine_day_id, "day-new-1");
});

test("duplicate routine before the timer migration: the select falls back and the copy still succeeds", async () => {
  const { duplicateRoutineAction, calls } = loadDuplicateRoutine({
    failTimerSelect: true,
    sourceRows: [sourceRow({})],
  });
  const result = await duplicateRoutineAction(formDataOf({ sourceRoutineId: "routine-src" }));
  assert.equal(result.ok, true);
  const selects = calls.filter((call) => call.table === "routine_day_exercises" && call.op === "select");
  assert.equal(selects.length, 2);
  assert.ok(!selectOf(selects[1]).includes("exercise_timer_enabled"), "the retry select names no timer column");
  const inserts = calls.filter((call) => call.table === "routine_day_exercises" && call.op === "insert");
  assert.equal(inserts.length, 1);
  assert.deepEqual(timerKeysOf(inserts[0].payload[0]), []);
});

test("duplicate routine: a missing-column insert error retries once without the timer columns", async () => {
  const { duplicateRoutineAction, calls } = loadDuplicateRoutine({
    failTimerInsert: true,
    sourceRows: [sourceRow({ ...ON_COUNT_UP })],
  });
  const result = await duplicateRoutineAction(formDataOf({ sourceRoutineId: "routine-src" }));
  assert.equal(result.ok, true);
  const inserts = calls.filter((call) => call.table === "routine_day_exercises" && call.op === "insert");
  assert.equal(inserts.length, 2);
  assert.deepEqual(timerKeysOf(inserts[0].payload[0]), TIMER_COLUMNS);
  assert.deepEqual(timerKeysOf(inserts[1].payload[0]), []);
});

// ---------------------------------------------------------------- plan-linked day clone

function loadPlanClone({ linkedRows, failLinkedSelect = false }) {
  const recorder = createSupabaseRecorder((call) => {
    if (call.table === "workout_plan_template_exercises") {
      return {
        data: [
          { id: "plan-ex-a", exercise_id: "ex-a", position: 1, target_sets: 3 },
          { id: "plan-ex-b", exercise_id: "ex-b", position: 2, target_sets: 2 },
        ],
        error: null,
      };
    }
    if (call.table === "routine_day_exercises" && call.op === "select") {
      return failLinkedSelect ? { data: null, error: missingTimerSelect } : { data: linkedRows, error: null };
    }
    return undefined;
  });
  const lib = loadActionModule("src/lib/workout-plan-templates.ts", {});
  return { ...lib, calls: recorder.calls, client: recorder.client };
}

test("plan clone: each new row takes the source day's timer setup from the linked planned rows", async () => {
  const { cloneWorkoutPlanTemplateIntoRoutineDay, calls, client } = loadPlanClone({
    linkedRows: [
      { routine_day_id: "day-other", workout_plan_template_exercise_id: "plan-ex-a", ...ON_COUNT_UP },
      { routine_day_id: "day-src", workout_plan_template_exercise_id: "plan-ex-a", ...ON_COUNTDOWN },
      { routine_day_id: "day-src", workout_plan_template_exercise_id: "plan-ex-b", ...OFF },
    ],
  });
  const result = await cloneWorkoutPlanTemplateIntoRoutineDay({
    supabase: client,
    userId: "user-1",
    templateId: "plan-1",
    targetRoutineDayId: "day-new",
    timerSourceRoutineDayId: "day-src",
  });
  assert.deepEqual(result, { error: null });
  const linkedSelect = calls.find((call) => call.table === "routine_day_exercises" && call.op === "select");
  assert.deepEqual(linkedSelect.filters.find(([name]) => name === "in"), ["in", "workout_plan_template_exercise_id", ["plan-ex-a", "plan-ex-b"]]);
  const insert = calls.find((call) => call.table === "routine_day_exercises" && call.op === "insert");
  assert.equal(insert.payload[0].workout_plan_template_exercise_id, "plan-ex-a");
  assert.deepEqual(TIMER_COLUMNS.map((column) => insert.payload[0][column]), [true, "countdown", 45]);
  assert.deepEqual(timerKeysOf(insert.payload[1]), [], "the source day has plan-ex-b Off, so its copy is Off");
});

test("plan clone with no source day: the newest linked row that is On wins, whatever order the rows come back in", async () => {
  const older = { id: "rde-1", created_at: "2026-12-01T10:00:00Z", routine_day_id: "day-a", workout_plan_template_exercise_id: "plan-ex-a", ...ON_COUNTDOWN };
  const newer = { id: "rde-2", created_at: "2026-12-05T10:00:00Z", routine_day_id: "day-b", workout_plan_template_exercise_id: "plan-ex-a", ...ON_COUNT_UP };
  for (const linkedRows of [[older, newer], [newer, older]]) {
    const { cloneWorkoutPlanTemplateIntoRoutineDay, calls, client } = loadPlanClone({ linkedRows });
    const result = await cloneWorkoutPlanTemplateIntoRoutineDay({ supabase: client, userId: "user-1", templateId: "plan-1", targetRoutineDayId: "day-new" });
    assert.deepEqual(result, { error: null });
    const linkedSelect = calls.find((call) => call.table === "routine_day_exercises" && call.op === "select");
    assert.equal(
      // The module runs in its own vm realm: compare plain JSON, not objects from two realms.
      JSON.stringify(linkedSelect.filters.filter(([name]) => name === "order")),
      JSON.stringify([["order", "created_at", { ascending: false }], ["order", "id", { ascending: true }]]),
      "the lookup asks the database for a fixed order",
    );
    const insert = calls.find((call) => call.table === "routine_day_exercises" && call.op === "insert");
    assert.deepEqual(TIMER_COLUMNS.map((column) => insert.payload[0][column]), [true, "count_up", null]);
  }
});

test("plan clone before the timer migration: no timer lookup result, rows copied without timer columns", async () => {
  const { cloneWorkoutPlanTemplateIntoRoutineDay, calls, client } = loadPlanClone({ failLinkedSelect: true });
  const result = await cloneWorkoutPlanTemplateIntoRoutineDay({ supabase: client, userId: "user-1", templateId: "plan-1", targetRoutineDayId: "day-new" });
  assert.deepEqual(result, { error: null });
  const insert = calls.find((call) => call.table === "routine_day_exercises" && call.op === "insert");
  assert.deepEqual(insert.payload.map(timerKeysOf), [[], []]);
});

// ---------------------------------------------------------------- edit an existing day exercise

function loadUpdate({ failTimerUpdate = false, day = { id: "day-1", workout_plan_template_id: null }, existing = {} } = {}) {
  const recorder = createSupabaseRecorder((call) => {
    if (call.table === "routines") return { data: [{ id: "routine-1" }], error: null };
    if (call.table === "routine_day_exercises" && call.op === "select") {
      return { data: { id: "rde-1", exercise_id: "ex-1", target_sets: 3, workout_plan_template_exercise_id: null, ...existing }, error: null };
    }
    if (call.table === "routine_day_exercises" && call.op === "update") {
      if (failTimerUpdate && timerKeysOf(call.payload).length > 0) return { data: null, error: missingTimerColumn };
      return { data: null, error: null };
    }
    return undefined;
  });
  const actions = loadActionModule("src/app/routines/[id]/edit/day/actions.ts", {
    "server-only": {},
    "next/cache": { revalidatePath() {}, unstable_cache: (fn) => fn },
    "@/lib/auth": { requireUser: async () => ({ id: "user-1" }) },
    "@/lib/supabase/server": { supabaseServer: async () => recorder.client },
    "@/lib/pro-tier-access": {
      loadAccessibleRoutineIdsForCurrentTier: async () => ({ error: null, routineIds: new Set(["routine-1"]) }),
    },
    "@/lib/revalidation": {
      getRoutineEditPath: (id) => `/routines/${id}/edit`,
      getRoutineHomePath: (id) => `/routines/${id}`,
      getTodayPath: () => "/today",
      revalidateRoutinesViews() {},
    },
    "@/lib/progression-events": {
      buildProgressionEventPayload: () => ({}),
      recordProgressionEvent: async () => undefined,
      targetsDiffer: () => false,
    },
    "@/lib/workout-plan-templates": {
      WORKOUT_PLAN_TEMPLATE_EXERCISE_SELECT: "id",
      loadRoutineDayWithWorkoutPlanCompat: async () => ({ data: day, error: null }),
      loadRoutineDaysWithWorkoutPlanCompat: async () => ({ data: [day], error: null }),
      isMissingRoutineDayExerciseTemplateColumnError: () => false,
      omitRoutineDayExerciseWorkoutPlanColumn: (payload) => payload,
    },
  });
  return { ...actions, calls: recorder.calls };
}

const editFields = (extra = {}) => formDataOf({
  routineId: "routine-1",
  routineDayId: "day-1",
  exerciseRowId: "rde-1",
  targetSets: "3",
  targetRepsMin: "8",
  targetRepsMax: "10",
  measurementSelections: "reps",
  ...extra,
});
const rowUpdatesOf = (calls) => calls.filter((call) => call.table === "routine_day_exercises" && call.op === "update");

test("edit: switching the timer On writes the setup; switching it Off writes Off explicitly", async () => {
  const on = loadUpdate();
  assert.deepEqual(await on.updateRoutineDayExerciseAction(editFields({ exerciseTimerEnabled: "true", exerciseTimerMode: "count_up", exerciseTimerTargetSeconds: "" })), { ok: true });
  const [onUpdate] = rowUpdatesOf(on.calls);
  assert.deepEqual(TIMER_COLUMNS.map((column) => onUpdate.payload[column]), [true, "count_up", null]);
  assert.equal(onUpdate.payload.target_sets, 3, "the goal fields are saved in the same update");

  const off = loadUpdate({ existing: ON_COUNT_UP });
  assert.deepEqual(await off.updateRoutineDayExerciseAction(editFields({ exerciseTimerEnabled: "false", exerciseTimerMode: "count_up", exerciseTimerTargetSeconds: "" })), { ok: true });
  const [offUpdate] = rowUpdatesOf(off.calls);
  assert.deepEqual(TIMER_COLUMNS.map((column) => offUpdate.payload[column]), [false, null, null]);
});

test("edit: a form without the timer setup (stretch, or before the migration) leaves the timer columns alone", async () => {
  const { updateRoutineDayExerciseAction, calls } = loadUpdate();
  assert.deepEqual(await updateRoutineDayExerciseAction(editFields()), { ok: true });
  assert.deepEqual(timerKeysOf(rowUpdatesOf(calls)[0].payload), []);
});

test("edit: an invalid timer setup is refused before any write", async () => {
  const { updateRoutineDayExerciseAction, calls } = loadUpdate();
  const result = await updateRoutineDayExerciseAction(editFields({ exerciseTimerEnabled: "true", exerciseTimerMode: "stopwatch" }));
  assert.equal(result.ok, false);
  assert.equal(rowUpdatesOf(calls).length, 0);
});

test("edit on an older database: Off retries without the timer columns; On returns the plain notice copy", async () => {
  const off = loadUpdate({ failTimerUpdate: true });
  assert.deepEqual(await off.updateRoutineDayExerciseAction(editFields({ exerciseTimerEnabled: "false", exerciseTimerMode: "count_up" })), { ok: true });
  const offUpdates = rowUpdatesOf(off.calls);
  assert.equal(offUpdates.length, 2);
  assert.deepEqual(timerKeysOf(offUpdates[1].payload), []);

  const on = loadUpdate({ failTimerUpdate: true });
  assert.deepEqual(
    await on.updateRoutineDayExerciseAction(editFields({ exerciseTimerEnabled: "true", exerciseTimerMode: "count_up" })),
    { ok: false, error: EXERCISE_TIMER_EDIT_UNAVAILABLE_MESSAGE },
  );
  assert.equal(rowUpdatesOf(on.calls).length, 1, "a timer turned On is never silently dropped");
});

test("edit with shared-plan sync: the timer setup goes to every linked planned row, never to the plan row", async () => {
  const { updateRoutineDayExerciseAction, calls } = loadUpdate({
    day: { id: "day-1", workout_plan_template_id: "plan-1" },
    existing: { workout_plan_template_exercise_id: "plan-ex-1" },
  });
  const result = await updateRoutineDayExerciseAction(editFields({
    workoutPlanTemplateSyncMode: "sync",
    exerciseTimerEnabled: "true",
    exerciseTimerMode: "count_up",
  }));
  assert.deepEqual(result, { ok: true });
  const planUpdate = calls.find((call) => call.table === "workout_plan_template_exercises" && call.op === "update");
  assert.ok(planUpdate, "the plan row is updated");
  assert.deepEqual(timerKeysOf(planUpdate.payload), [], "plan rows have no timer columns");
  const linkedUpdate = rowUpdatesOf(calls).find((call) => call.filters.some(([name, column]) => name === "eq" && column === "workout_plan_template_exercise_id"));
  assert.ok(linkedUpdate, "linked planned rows are updated");
  assert.deepEqual(TIMER_COLUMNS.map((column) => linkedUpdate.payload[column]), [true, "count_up", null]);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  hasRoutineDayExerciseTimerColumns,
  isMissingRoutineDayExerciseTimerColumnError,
  isRoutineDayExerciseTimerOn,
  omitRoutineDayExerciseTimerColumns,
  parseRoutineDayExerciseTimerFormValues,
  parseRoutineDayExerciseTimerUpdateValues,
  pickRoutineDayExerciseTimerCopyValues,
  resolveRoutineDayExerciseTimerSupport,
  ROUTINE_DAY_EXERCISE_TIMER_COLUMNS,
  ROUTINE_DAY_EXERCISE_TIMER_SELECT,
  selectRoutineDayExerciseTimerByPlanExercise,
} from "./routine-day-exercise-timer.ts";

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
// Committed SQL is LF; a Windows checkout may be CRLF. Compare the git blob shape.
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const MASTER = "supabase/master-fitness/20261211000000_routine_day_exercise_timer_fitness_v1";
const TWIN = "supabase/migrations/20261211000000_routine_day_exercise_timer_v1.sql";
const SESSION_TIMER_MIGRATION = "supabase/migrations/20260713013116_exercise_timer_truth.sql";
const PREVIOUS_RPC_PACKAGE = "supabase/master-fitness/20261106000000_session_start_atomicity_fitness_v1.sql";

const stripSqlComments = (sql: string) => sql.replace(/--[^\n]*/g, "");
const BODY_OPEN = "as $function$";
const BODY_CLOSE = "$function$;";
const functionBody = (sql: string, schema: string) => {
  const start = sql.indexOf(`create or replace function ${schema}.start_session_from_day_v1(`);
  assert.notEqual(start, -1, `${schema}.start_session_from_day_v1 definition not found`);
  const open = sql.indexOf(BODY_OPEN, start);
  const close = sql.indexOf(BODY_CLOSE, open + BODY_OPEN.length);
  assert.ok(open > start && close > open, `${schema}.start_session_from_day_v1 body is not dollar-quoted as expected`);
  return sql.slice(open, close + BODY_CLOSE.length);
};

// ---------------------------------------------------------------- form values and compat

test("timer Off yields no column values at all, so the insert works before and after the migration", () => {
  assert.deepEqual(parseRoutineDayExerciseTimerFormValues(form({})), { ok: true, values: {} });
  assert.deepEqual(parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "false", exerciseTimerMode: "countdown", exerciseTimerTargetSeconds: "60" })), { ok: true, values: {} });
});

test("timer On yields the setup columns only (count-up has no target; countdown keeps its target)", () => {
  assert.deepEqual(parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "count_up", exerciseTimerTargetSeconds: "" })), {
    ok: true,
    values: { exercise_timer_enabled: true, exercise_timer_mode: "count_up", exercise_timer_target_seconds: null },
  });
  const countdown = parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "countdown", exerciseTimerTargetSeconds: "90" }));
  assert.deepEqual(countdown, {
    ok: true,
    values: { exercise_timer_enabled: true, exercise_timer_mode: "countdown", exercise_timer_target_seconds: 90 },
  });
  // Over the cap clamps to 24 h (shared parser behaviour), so the stored value always passes the 1..86400 check.
  assert.deepEqual(parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "countdown", exerciseTimerTargetSeconds: "86401" })), {
    ok: true,
    values: { exercise_timer_enabled: true, exercise_timer_mode: "countdown", exercise_timer_target_seconds: 86400 },
  });
});

test("an invalid timer setup is refused (unknown mode, countdown without a target)", () => {
  assert.equal(parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "stopwatch" })).ok, false);
  assert.equal(parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "countdown", exerciseTimerTargetSeconds: "0" })).ok, false);
  assert.equal(parseRoutineDayExerciseTimerFormValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "countdown", exerciseTimerTargetSeconds: "" })).ok, false);
});

test("missing-column detection matches only the routine day timer columns", () => {
  assert.equal(isMissingRoutineDayExerciseTimerColumnError({ code: "PGRST204", message: "Could not find the 'exercise_timer_enabled' column of 'routine_day_exercises' in the schema cache" }), true);
  assert.equal(isMissingRoutineDayExerciseTimerColumnError({ code: "42703", message: "column routine_day_exercises.exercise_timer_enabled does not exist" }), true);
  assert.equal(isMissingRoutineDayExerciseTimerColumnError({ message: 'column "exercise_timer_mode" of relation "routine_day_exercises" does not exist' }), true);
  // Same column name on another table, or another column on this table: not ours.
  assert.equal(isMissingRoutineDayExerciseTimerColumnError({ message: "column session_exercises.exercise_timer_enabled does not exist" }), false);
  assert.equal(isMissingRoutineDayExerciseTimerColumnError({ message: "column routine_day_exercises.progression_playbook_id does not exist" }), false);
  assert.equal(isMissingRoutineDayExerciseTimerColumnError({ message: "new row for relation \"routine_day_exercises\" violates check constraint \"routine_day_exercises_timer_mode_check\" (exercise_timer_mode)" }), false);
  assert.equal(isMissingRoutineDayExerciseTimerColumnError(null), false);
});

test("the add page offers the timer only on a clean probe", () => {
  assert.equal(resolveRoutineDayExerciseTimerSupport({ error: null }), true);
  assert.equal(resolveRoutineDayExerciseTimerSupport({ error: { message: "column routine_day_exercises.exercise_timer_enabled does not exist" } }), false);
  assert.equal(resolveRoutineDayExerciseTimerSupport({ error: { message: "fetch failed" } }), false);
});

// ---------------------------------------------------------------- regression: a feature must not live on borrowed columns

test("every session timer SETUP column has a routine day twin with the same type and range (no feature on repurposed columns)", () => {
  const session = read(SESSION_TIMER_MIGRATION).toLowerCase();
  const twin = read(TWIN).toLowerCase();
  for (const column of ROUTINE_DAY_EXERCISE_TIMER_COLUMNS) {
    assert.match(session, new RegExp(`add column if not exists ${column}\\b`), `session_exercises.${column} moved or renamed`);
    assert.match(twin, new RegExp(`add column if not exists ${column}\\b`), `routine_day_exercises.${column} missing from the chain twin`);
  }
  assert.match(twin, /exercise_timer_enabled boolean not null default false/);
  assert.match(twin, /exercise_timer_mode in \('count_up', 'countdown'\)/);
  assert.match(twin, /exercise_timer_target_seconds between 1 and 86400/);
  // Run state stays session-only.
  assert.doesNotMatch(stripSqlComments(twin), /add column if not exists exercise_timer_(status|elapsed_seconds|started_at|completed_at)/);
});

// ---------------------------------------------------------------- master package contract

test("master apply package is fitness-only, transactional, guarded, idempotent and keeps the RPC service-role-only", () => {
  const code = stripSqlComments(read(`${MASTER}.sql`).toLowerCase());
  assert.doesNotMatch(code, /\bpublic\./, "the master package must target fitness.* only");
  assert.match(code, /^\s*begin;/m);
  assert.match(code, /set local lock_timeout = '5s';/);
  assert.match(code, /routine_day_exercise_timer_v1_preflight/);
  // The live function body must be a known one (previous body or this body, LF or CRLF apply) before it is replaced.
  assert.match(code, /select md5\(p\.prosrc\)\s+into v_missing\s+from pg_catalog\.pg_proc as p/);
  for (const md5 of ["2718af4456a94c4130938935735c9c9f", "3c3a522cf13e2bcf5c600ddf13c917c5", "398116955594fb39dd9a797ba7e8b9b6", "08c54cac06695970c232aefcc0288abe"]) {
    assert.ok(code.includes(`'${md5}'`), `checksum guard is missing ${md5}`);
  }
  assert.match(code, /has an unexpected body/);
  assert.equal((code.match(/add column if not exists exercise_timer_/g) ?? []).length, 3);
  for (const constraint of ["routine_day_exercises_timer_mode_check", "routine_day_exercises_timer_target_check", "routine_day_exercises_timer_enabled_config_check"]) {
    assert.match(code, new RegExp(`drop constraint if exists ${constraint},\\s+add constraint ${constraint}`));
  }
  assert.match(code, /revoke all on function fitness\.start_session_from_day_v1\(/);
  assert.match(code, /grant execute on function fitness\.start_session_from_day_v1\([^;]*\) to service_role;/);
  assert.doesNotMatch(code, /grant [^;]* to (anon|authenticated|public)\b/);
  assert.match(code, /notify pgrst, 'reload schema';\s*commit;\s*$/);
});

test("the RPC copies the timer setup from the planned row, never from the request body", () => {
  const body = functionBody(read(`${MASTER}.sql`).toLowerCase(), "fitness");
  assert.match(body, /planned_exercise\.exercise_timer_enabled,\s*planned_exercise\.exercise_timer_mode,\s*planned_exercise\.exercise_timer_target_seconds\s*into v_timer_enabled, v_timer_mode, v_timer_target_seconds\s*from fitness\.routine_day_exercises as planned_exercise/);
  assert.match(body, /case when v_timer_enabled then v_timer_mode end/);
  assert.match(body, /case when v_timer_enabled then v_timer_target_seconds end/);
  assert.doesNotMatch(body, /->>\s*'exercise_timer/, "timer values must not be read from p_exercises");
});

test("the chain twin carries the same function change on public.*", () => {
  // Strip schema qualifiers on identifiers only (the 'fitness.session-start-response.v1' literal stays).
  const unqualify = (sql: string, schema: string) => sql.replace(new RegExp(`\\b${schema}\\.(?=[a-z_][a-z0-9_]*(?![a-z0-9_-]))`, "g"), "");
  const master = unqualify(functionBody(read(`${MASTER}.sql`).toLowerCase(), "fitness"), "fitness");
  const twin = unqualify(functionBody(read(TWIN).toLowerCase(), "public"), "public");
  assert.equal(twin, master);
});

test("rollback restores the exact 20261106 function body, then drops only the new constraints and columns", () => {
  const rollback = read(`${MASTER}.rollback.sql`).toLowerCase();
  const previous = read(PREVIOUS_RPC_PACKAGE).toLowerCase();
  assert.equal(functionBody(rollback, "fitness"), functionBody(previous, "fitness"));
  const code = stripSqlComments(rollback);
  assert.equal((code.match(/drop column if exists exercise_timer_/g) ?? []).length, 3);
  assert.equal((code.match(/drop constraint if exists routine_day_exercises_timer_/g) ?? []).length, 3);
  assert.doesNotMatch(code, /session_exercises\s+drop/, "rollback must never touch the session timer columns");
  assert.match(code, /grant execute on function fitness\.start_session_from_day_v1\([^;]*\) to service_role;/);
});

test("preimage, readback and rollback-preimage are read-only", () => {
  for (const suffix of ["preimage", "readback", "rollback-preimage"]) {
    const code = stripSqlComments(read(`${MASTER}.${suffix}.sql`).toLowerCase());
    assert.match(code, /\bselect\b/, `${suffix} selects nothing`);
    assert.doesNotMatch(code, /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate|comment on|notify)\b/, `${suffix} writes`);
  }
});

// ---------------------------------------------------------------- copies and edits (2026-12-11 follow-up)

const ON_COUNT_UP = { exercise_timer_enabled: true, exercise_timer_mode: "count_up", exercise_timer_target_seconds: null } as const;
const ON_COUNTDOWN = { exercise_timer_enabled: true, exercise_timer_mode: "countdown", exercise_timer_target_seconds: 45 } as const;

test("the copy select names exactly the three setup columns", () => {
  assert.equal(ROUTINE_DAY_EXERCISE_TIMER_SELECT, "exercise_timer_enabled, exercise_timer_mode, exercise_timer_target_seconds");
});

test("a copy carries a timer that is On and names no timer column when it is Off or unknown", () => {
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues(ON_COUNT_UP), ON_COUNT_UP);
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues(ON_COUNTDOWN), ON_COUNTDOWN);
  // Off, a row read before the migration (no fields), null, and a corrupt mode: the column default (Off) applies.
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues({ exercise_timer_enabled: false, exercise_timer_mode: "count_up" }), {});
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues({}), {});
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues(null), {});
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues({ exercise_timer_enabled: true, exercise_timer_mode: "stopwatch" }), {});
  assert.deepEqual(pickRoutineDayExerciseTimerCopyValues({ exercise_timer_enabled: true, exercise_timer_mode: "countdown", exercise_timer_target_seconds: 1.5 }), {
    exercise_timer_enabled: true,
    exercise_timer_mode: "countdown",
    exercise_timer_target_seconds: null,
  });
  assert.equal(isRoutineDayExerciseTimerOn({}), false);
  assert.equal(isRoutineDayExerciseTimerOn(ON_COUNT_UP), true);
});

test("omit and has work on the three timer columns only", () => {
  const row = { exercise_id: "ex-1", ...ON_COUNTDOWN };
  assert.equal(hasRoutineDayExerciseTimerColumns(row), true);
  assert.deepEqual(omitRoutineDayExerciseTimerColumns(row), { exercise_id: "ex-1" });
  assert.equal(hasRoutineDayExerciseTimerColumns({ exercise_id: "ex-1" }), false);
  assert.deepEqual(row.exercise_timer_mode, "countdown", "omit does not mutate its input");
});

test("a plan clone takes the source day's timer for each plan exercise, else the first linked row that is On", () => {
  const rows = [
    { routine_day_id: "day-other", workout_plan_template_exercise_id: "plan-a", ...ON_COUNTDOWN },
    { routine_day_id: "day-source", workout_plan_template_exercise_id: "plan-a", exercise_timer_enabled: false, exercise_timer_mode: null },
    { routine_day_id: "day-other", workout_plan_template_exercise_id: "plan-b", exercise_timer_enabled: false },
    { routine_day_id: "day-third", workout_plan_template_exercise_id: "plan-b", ...ON_COUNT_UP },
    { routine_day_id: "day-source", workout_plan_template_exercise_id: "plan-c", ...ON_COUNT_UP },
    { routine_day_id: "day-other", workout_plan_template_exercise_id: null, ...ON_COUNT_UP },
  ];
  const bySource = selectRoutineDayExerciseTimerByPlanExercise(rows, "day-source");
  // plan-a: the source day has it Off, so the copy is Off even though another day has it On.
  assert.equal(bySource.has("plan-a"), false);
  assert.deepEqual(bySource.get("plan-b"), ON_COUNT_UP);
  assert.deepEqual(bySource.get("plan-c"), ON_COUNT_UP);
  assert.equal(bySource.size, 2);
  // No source day (a day populated straight from a plan): the first linked row that is On.
  const noSource = selectRoutineDayExerciseTimerByPlanExercise(rows, null);
  assert.deepEqual(noSource.get("plan-a"), ON_COUNTDOWN);
  assert.deepEqual(noSource.get("plan-b"), ON_COUNT_UP);
  assert.deepEqual(selectRoutineDayExerciseTimerByPlanExercise([], "day-source").size, 0);
});

test("with no source-day row, the linked row that wins does not depend on the order rows come back in", () => {
  const older = { id: "rde-1", created_at: "2026-12-01T10:00:00Z", routine_day_id: "day-a", workout_plan_template_exercise_id: "plan-a", ...ON_COUNTDOWN };
  const newer = { id: "rde-2", created_at: "2026-12-05T10:00:00Z", routine_day_id: "day-b", workout_plan_template_exercise_id: "plan-a", ...ON_COUNT_UP };
  const off = { id: "rde-0", created_at: "2026-12-09T10:00:00Z", routine_day_id: "day-c", workout_plan_template_exercise_id: "plan-a", exercise_timer_enabled: false };
  for (const rows of [[older, newer, off], [off, newer, older], [newer, older, off]]) {
    // Newest On row wins; a newer row with the timer Off does not turn it Off (one On row wins, a product choice).
    assert.deepEqual(selectRoutineDayExerciseTimerByPlanExercise(rows, null).get("plan-a"), ON_COUNT_UP);
    assert.deepEqual(selectRoutineDayExerciseTimerByPlanExercise(rows, "day-missing").get("plan-a"), ON_COUNT_UP);
  }
  // Same created_at: the lowest id wins, in either order.
  const tieA = { ...older, created_at: newer.created_at };
  for (const rows of [[tieA, newer], [newer, tieA]]) {
    assert.deepEqual(selectRoutineDayExerciseTimerByPlanExercise(rows, null).get("plan-a"), ON_COUNTDOWN);
  }
});

test("an edit leaves the timer alone when the setup was not shown, and writes Off explicitly when switched Off", () => {
  assert.deepEqual(parseRoutineDayExerciseTimerUpdateValues(form({ targetSets: "3" })), { ok: true, values: null });
  assert.deepEqual(parseRoutineDayExerciseTimerUpdateValues(form({ exerciseTimerEnabled: "false", exerciseTimerMode: "count_up", exerciseTimerTargetSeconds: "" })), {
    ok: true,
    values: { exercise_timer_enabled: false, exercise_timer_mode: null, exercise_timer_target_seconds: null },
  });
  assert.deepEqual(parseRoutineDayExerciseTimerUpdateValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "count_up", exerciseTimerTargetSeconds: "" })), {
    ok: true,
    values: ON_COUNT_UP,
  });
  assert.equal(parseRoutineDayExerciseTimerUpdateValues(form({ exerciseTimerEnabled: "true", exerciseTimerMode: "stopwatch" })).ok, false);
});
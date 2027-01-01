import assert from "node:assert/strict";
import test from "node:test";

import {
  latestChangeByDay,
  NEW_WORKING_WEIGHT_REFUSAL_MESSAGES,
  runNewWorkingWeight,
  runUndoNewWorkingWeight,
  type NewWorkingWeightRepository,
  type WorkingWeightChangeEvent,
} from "@/lib/new-working-weight-run";
import type { ManualPromotionExerciseSnapshot } from "@/lib/progression-manual-promotion";
import type { ProgressionTargetPlan } from "@/lib/progression-playbooks";

type Row = { id: string; target: ProgressionTargetPlan };

function plan(weight: number | null): ProgressionTargetPlan {
  return {
    measurementType: "reps", setsMin: 3, setsMax: 3, repsTarget: 10, repsMin: 8, repsMax: 10,
    weightMin: weight, weightMax: weight, weightUnit: "lbs",
    durationSeconds: null, distance: null, distanceUnit: null, calories: null,
  };
}

function snapshot(row: Row): ManualPromotionExerciseSnapshot<Row> {
  return { row: { ...row }, id: row.id, storedTarget: row.target, effectiveTarget: row.target };
}

function weightOf(target: ProgressionTargetPlan) {
  return target.weightMax ?? target.weightMin ?? null;
}

type Fake = NewWorkingWeightRepository<Row> & {
  rows: Map<string, Row>;
  events: Array<WorkingWeightChangeEvent & { sourceSessionId: string }>;
  failAudit: boolean;
  failRestore: boolean;
  clock: number;
  beforeWrite: (() => void) | null;
};

function makeRepo(rows: Row[], outside: string[] = []): Fake {
  const state = new Map(rows.map((row) => [row.id, { ...row }]));
  const fake: Fake = {
    rows: state,
    events: [],
    failAudit: false,
    failRestore: false,
    clock: 0,
    beforeWrite: null,
    async readAnchor(id) {
      const row = state.get(id);
      return row && !outside.includes(id) ? snapshot(row) : null;
    },
    async readSameExerciseDays() {
      return [...state.values()].filter((row) => !outside.includes(row.id)).map(snapshot);
    },
    async readChangeEvents(ids, sessionId) {
      return fake.events.filter((event) => ids.includes(event.routine_day_exercise_id) && event.sourceSessionId === sessionId);
    },
    async updateTargetIfUnchanged(exercise, next) {
      fake.beforeWrite?.();
      const row = state.get(exercise.id);
      if (!row || weightOf(row.target) !== weightOf(exercise.storedTarget)) {
        return false;
      }
      row.target = next;
      return true;
    },
    async restoreTargetIfUnchanged(exercise, applied) {
      const row = state.get(exercise.id);
      if (fake.failRestore || !row || weightOf(row.target) !== weightOf(applied)) {
        return false;
      }
      row.target = exercise.storedTarget;
      return true;
    },
    holdsTarget(exercise, target) {
      return weightOf(state.get(exercise.id)?.target ?? plan(null)) === weightOf(target);
    },
    async readExercise(id) {
      const row = state.get(id);
      return row ? snapshot(row) : null;
    },
    async recordChange({ exercise, toTarget, sourceSessionId }) {
      if (fake.failAudit) {
        return false;
      }
      fake.clock += 1;
      fake.events.push({
        routine_day_exercise_id: exercise.id,
        created_at: new Date(Date.UTC(2027, 0, 1, 12, 0, fake.clock)).toISOString(),
        to_weight: weightOf(toTarget),
        sourceSessionId,
      });
      return true;
    },
  };
  return fake;
}

const REQUEST = { anchorRoutineDayExerciseId: "mon", sourceSessionId: "session-1", newWeight: 225, reason: "Made 225 lb the working weight." };

test("applies to every day with the exercise, only the weight moves, and each day gets an event", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }, { id: "thu", target: plan(165) }]);
  const result = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(result.ok);
  assert.equal(result.oldWeight, 165);
  assert.equal(result.alreadyApplied, false);
  assert.equal(result.changes.length, 2);
  assert.equal(weightOf(repo.rows.get("mon")!.target), 225);
  assert.equal(weightOf(repo.rows.get("thu")!.target), 225);
  assert.equal(repo.rows.get("thu")!.target.setsMin, 3);
  assert.equal(repo.rows.get("thu")!.target.repsMax, 10);
  assert.equal(repo.events.length, 2);
});

test("a second tap of the same change writes nothing twice", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }, { id: "thu", target: plan(165) }]);
  await runNewWorkingWeight(repo, REQUEST);
  const again = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(again.ok);
  assert.equal(again.alreadyApplied, true);
  assert.equal(again.changes.length, 0);
  assert.equal(repo.events.length, 2);
});

test("the double-apply check is the event, so a stale read of the old weight still writes once", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }]);
  await runNewWorkingWeight(repo, REQUEST);
  // A stale client re-sends after the row was put back by hand outside this workout: the event still says 225 was made here.
  repo.rows.get("mon")!.target = plan(165);
  const again = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(again.ok && again.alreadyApplied);
  assert.equal(weightOf(repo.rows.get("mon")!.target), 165);
  assert.equal(repo.events.length, 1);
});

test("a day that already holds a different weight is left alone", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }, { id: "thu", target: plan(135) }]);
  const result = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(result.ok);
  assert.deepEqual(result.skippedDayIds, ["thu"]);
  assert.equal(weightOf(repo.rows.get("thu")!.target), 135);
  assert.equal(repo.events.length, 1);
});

test("an exercise outside the active routine is not found", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }], ["mon"]);
  const result = await runNewWorkingWeight(repo, REQUEST);
  assert.deepEqual(result, { ok: false, code: "not_owned", error: NEW_WORKING_WEIGHT_REFUSAL_MESSAGES.not_owned });
});

test("a bad weight and a bodyweight row are refused before anything is read or written", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(null) }]);
  const bad = await runNewWorkingWeight(repo, { ...REQUEST, newWeight: 0 });
  assert.ok(!bad.ok && bad.code === "bad_weight");
  const none = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(!none.ok && none.code === "no_weight");
  assert.equal(repo.events.length, 0);
});

test("a newer edit wins: a lost conditional write changes nothing and says so", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }, { id: "thu", target: plan(165) }]);
  let writes = 0;
  repo.beforeWrite = () => {
    writes += 1;
    if (writes === 2) {
      repo.rows.get("thu")!.target = plan(155);
    }
  };
  const result = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(!result.ok && result.code === "lost_race");
  assert.equal(weightOf(repo.rows.get("mon")!.target), 165, "the day already written is put back");
  assert.equal(weightOf(repo.rows.get("thu")!.target), 155, "the newer edit is never overwritten");
});

test("when the event cannot be saved the weight is put back", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }]);
  repo.failAudit = true;
  const result = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(!result.ok && result.code === "audit_failed");
  assert.equal(weightOf(repo.rows.get("mon")!.target), 165);
});

test("when the event and the put-back both fail, the person is told to check the weight", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }]);
  repo.failAudit = true;
  repo.failRestore = true;
  const result = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(!result.ok && result.code === "audit_failed_unrestored");
});

test("undo puts every day back, records its own event, and the change can be made again", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }, { id: "thu", target: plan(165) }]);
  const applied = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(applied.ok);
  const undone = await runUndoNewWorkingWeight(repo, { sourceSessionId: "session-1", changes: applied.changes, reason: "Put the weight back." });
  assert.deepEqual(undone, { ok: true, undone: 2 });
  assert.equal(weightOf(repo.rows.get("mon")!.target), 165);
  assert.equal(weightOf(repo.rows.get("thu")!.target), 165);
  assert.equal(repo.events.length, 4);
  const again = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(again.ok && !again.alreadyApplied);
  assert.equal(weightOf(repo.rows.get("mon")!.target), 225);
});

test("undo refuses, and writes nothing, when a later edit changed any day", async () => {
  const repo = makeRepo([{ id: "mon", target: plan(165) }, { id: "thu", target: plan(165) }]);
  const applied = await runNewWorkingWeight(repo, REQUEST);
  assert.ok(applied.ok);
  repo.rows.get("thu")!.target = plan(230);
  const undone = await runUndoNewWorkingWeight(repo, { sourceSessionId: "session-1", changes: applied.changes, reason: "Put the weight back." });
  assert.ok(!undone.ok && undone.code === "lost_race");
  assert.equal(weightOf(repo.rows.get("mon")!.target), 225);
  assert.equal(repo.events.length, 2);
});

test("the newest event per day wins", () => {
  const latest = latestChangeByDay([
    { routine_day_exercise_id: "a", created_at: "2027-01-01T12:00:02.000Z", to_weight: 165 },
    { routine_day_exercise_id: "a", created_at: "2027-01-01T12:00:01.000Z", to_weight: 225 },
    { routine_day_exercise_id: "b", created_at: "2027-01-01T12:00:01.000Z", to_weight: 225 },
  ]);
  assert.equal(latest.get("a")?.to_weight, 165);
  assert.equal(latest.get("b")?.to_weight, 225);
});

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildNewWorkingWeightReason,
  buildWeightStepChips,
  buildWhatChanges,
  buildWorkingWeightTarget,
  nudgeWeight,
  readPlanWeight,
  shouldAskNewWorkingWeight,
} from "@/lib/new-working-weight";
import type { ProgressionTargetPlan } from "@/lib/progression-playbooks";

const work = { weight: 225, reps: 10, isWarmup: false };

function plan(weight: number | null, overrides: Partial<ProgressionTargetPlan> = {}): ProgressionTargetPlan {
  return {
    measurementType: "reps", setsMin: 3, setsMax: 3, repsTarget: 10, repsMin: 8, repsMax: 10,
    weightMin: weight, weightMax: weight, weightUnit: "lbs",
    durationSeconds: null, distance: null, distanceUnit: null, calories: null,
    ...overrides,
  };
}

test("asks when a working set is 110% or more of the plan and reaches the rep floor", () => {
  assert.equal(shouldAskNewWorkingWeight({ set: work, planWeight: 165, repsMin: 8, alreadyAsked: false }), true);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 182, reps: 8, isWarmup: false }, planWeight: 165, repsMin: 8, alreadyAsked: false }), true);
});

test("the 110% line is exact, including floating point (150 x 1.1 is 165.00000000000003)", () => {
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 165, reps: 8, isWarmup: false }, planWeight: 150, repsMin: 8, alreadyAsked: false }), true);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 164.5, reps: 8, isWarmup: false }, planWeight: 150, repsMin: 8, alreadyAsked: false }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 170, reps: 8, isWarmup: false }, planWeight: 165, repsMin: 8, alreadyAsked: false }), false);
});

test("never asks for warm-ups, below the rep floor, twice, or without a plan weight", () => {
  assert.equal(shouldAskNewWorkingWeight({ set: { ...work, isWarmup: true }, planWeight: 165, repsMin: 8, alreadyAsked: false }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: { ...work, reps: 7 }, planWeight: 165, repsMin: 8, alreadyAsked: false }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: work, planWeight: 165, repsMin: 8, alreadyAsked: true }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: work, planWeight: null, repsMin: 8, alreadyAsked: false }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: null, reps: 10, isWarmup: false }, planWeight: 165, repsMin: 8, alreadyAsked: false }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 225, reps: 0, isWarmup: false }, planWeight: 165, repsMin: null, alreadyAsked: false }), false);
});

test("a missing rep floor still needs at least one rep", () => {
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 225, reps: 1, isWarmup: false }, planWeight: 165, repsMin: null, alreadyAsked: false }), true);
});

test("find-your-weight asks on any working set at a different weight that reaches the floor", () => {
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 175, reps: 8, isWarmup: false }, planWeight: 165, repsMin: 8, alreadyAsked: false, findWeight: true }), true);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 165, reps: 8, isWarmup: false }, planWeight: 165, repsMin: 8, alreadyAsked: false, findWeight: true }), false);
  assert.equal(shouldAskNewWorkingWeight({ set: { weight: 175, reps: 5, isWarmup: false }, planWeight: 165, repsMin: 8, alreadyAsked: false, findWeight: true }), false);
});

test("step chips are two, four and eight steps of the exercise's own step", () => {
  assert.deepEqual(buildWeightStepChips(5, "lbs").map((chip) => chip.label), ["10 lb", "20 lb", "40 lb"]);
  assert.deepEqual(buildWeightStepChips(2.5, "kg").map((chip) => chip.label), ["5 kg", "10 kg", "20 kg"]);
  assert.deepEqual(buildWeightStepChips(null, "kg").map((chip) => chip.amount), [5, 10, 20]);
  assert.deepEqual(buildWeightStepChips(undefined, "lbs").map((chip) => chip.multiplier), [2, 4, 8]);
});

test("nudging never goes below the floor and stays tidy", () => {
  assert.equal(nudgeWeight(225, -10), 215);
  assert.equal(nudgeWeight(5, -40), 0.5);
  assert.equal(nudgeWeight(62.5, 2.5), 65);
  assert.equal(nudgeWeight(0.1 + 0.2, 0), 0.5);
});

test("the what-changes list names today, each day, and the promises", () => {
  const lines = buildWhatChanges({
    scope: "plan", newWeight: 225, unit: "lbs", remainingSetsToday: 2,
    days: [{ label: "Mon Push", routineDayExerciseId: "a" }, { label: "Thu Legs", routineDayExerciseId: "b" }],
  }).map((line) => line.text);
  assert.deepEqual(lines, [
    "The rest of your sets today use 225 lb.",
    "Mon Push: 225 lb, from now on.",
    "Thu Legs: 225 lb, from now on.",
    "Sets and reps stay the same. Your history is never changed.",
  ]);
  const today = buildWhatChanges({ scope: "today", newWeight: 225, unit: "lbs", remainingSetsToday: 0, days: [] }).map((line) => line.text);
  assert.ok(today.includes("Your plan does not change."));
  assert.ok(today.includes("Today's sets stay as you logged them."));
  const saved = buildWhatChanges({ scope: "plan", newWeight: 225, unit: "lbs", remainingSetsToday: 1, days: [], linkedWorkoutNames: ["Push A"], updateSavedWorkouts: false }).map((line) => line.text);
  assert.ok(saved.includes("Saved workouts stay as they are: Push A."));
});

test("an increase goes through the repo's target writer and moves only the weight", () => {
  const next = buildWorkingWeightTarget(plan(165, { setsMin: 4, setsMax: 5, repsMin: 6, repsMax: 9 }), 225);
  assert.equal(next.weightMin, 225);
  assert.equal(next.weightMax, 225);
  assert.equal(next.setsMin, 4);
  assert.equal(next.setsMax, 5);
  assert.equal(next.repsMin, 6);
  assert.equal(next.repsMax, 9);
  assert.equal(next.weightUnit, "lbs");
});

test("a decrease, or a plan with no weight, sets the weight directly", () => {
  assert.equal(buildWorkingWeightTarget(plan(225), 185).weightMax, 185);
  assert.equal(buildWorkingWeightTarget(plan(null), 135).weightMin, 135);
  assert.equal(buildWorkingWeightTarget(plan(165), 172.5).weightMax, 172.5);
});

test("readPlanWeight ignores zero and missing weights", () => {
  assert.equal(readPlanWeight(plan(165)), 165);
  assert.equal(readPlanWeight(plan(null)), null);
  assert.equal(readPlanWeight(plan(0)), null);
});

test("the event reason is a plain sentence", () => {
  assert.equal(buildNewWorkingWeightReason(225, "lbs"), "Made 225 lb the working weight.");
});

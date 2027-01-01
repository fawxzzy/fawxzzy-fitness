import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeRepsInput, stepReps, stepWeight, usesBigSteppers } from "./workoutStepping.ts";

test("reps step by 1 and empty out below 1, like the old edge buttons", () => {
  assert.equal(stepReps("", 1), "1");
  assert.equal(stepReps("9", 1), "10");
  assert.equal(stepReps("10", -1), "9");
  assert.equal(stepReps("1", -1), "");
  assert.equal(stepReps("", -1), "");
});

test("weight steps 2.5 lb and 1 kg on the grid", () => {
  assert.equal(stepWeight("165", 1, "lbs"), "167.5");
  assert.equal(stepWeight("165", -1, "lbs"), "162.5");
  assert.equal(stepWeight("100", 1, "kg"), "101");
  assert.equal(stepWeight("", 1, "lbs"), "2.5");
  assert.equal(stepWeight("0", -1, "lbs"), "0");
});

test("reps input keeps digits only", () => {
  assert.equal(sanitizeRepsInput("1a2.5"), "125");
});

test("big steppers cover reps and weight only", () => {
  const base = { reps: false, weight: false, time: false, distance: false, calories: false };
  assert.equal(usesBigSteppers({ ...base, reps: true, weight: true }), true);
  assert.equal(usesBigSteppers({ ...base, reps: true }), true);
  assert.equal(usesBigSteppers({ ...base, time: true }), false);
  assert.equal(usesBigSteppers({ ...base, reps: true, distance: true }), false);
  assert.equal(usesBigSteppers(base), false);
});

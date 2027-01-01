import assert from "node:assert/strict";
import test from "node:test";

import {
  buildNextTimeLine,
  buildRulesSheetCopy,
  buildStepRows,
  buildUpLine,
  formatRuleNumber,
  formatRuleWeight,
} from "@/lib/progression-rule-words";
import { inferProgressionStepPolicy } from "@/lib/progression-step-policy";

const BANNED = /\b(1rm|one rep max|volume|back-?off|to failure|split|calibration|cycle review)\b/i;

test("weights read without trailing zeros", () => {
  assert.equal(formatRuleNumber(165), "165");
  assert.equal(formatRuleNumber(62.5), "62.5");
  assert.equal(formatRuleWeight(165, "lbs"), "165 lb");
  assert.equal(formatRuleWeight(62.5, "kg"), "62.5 kg");
});

test("the up-line names the same next weight the engine's own step gives", () => {
  const step = inferProgressionStepPolicy({ measurementType: "reps", equipment: "Barbell", movementPattern: "Squat", weightUnit: "lbs", targetWeight: 165 });
  const line = buildUpLine({ sets: 3, repsMin: 8, repsMax: 10, weight: 165, weightUnit: "lbs", equipment: "Barbell", movementPattern: "Squat" });
  assert.ok(line);
  assert.equal(step.kind, "load");
  assert.equal(line.nextWeight, 165 + (step.defaultValue as number));
  assert.match(line.text, /^Hit 3 x 10 at 165 lb and next time is \d+ lb\.$/u);
});

test("a multi-workout window is said in words, not hidden", () => {
  const line = buildUpLine({ sets: 3, repsMin: 8, repsMax: 10, weight: 100, weightUnit: "lbs", equipment: "Dumbbell", requiredQualifiedSessions: 2 });
  assert.ok(line);
  assert.match(line.text, /in 2 workouts and next time is/u);
  const row = buildUpLine({ sets: 3, repsMin: 8, repsMax: 10, weight: 100, weightUnit: "lbs", equipment: "Dumbbell", requiredQualifiedSessions: 3, qualificationMode: "consecutive" });
  assert.match(row?.text ?? "", /in 3 workouts in a row/u);
});

test("there is no up-line for time or distance work", () => {
  assert.equal(buildUpLine({ measurementType: "time", weight: 100 }), null);
  assert.equal(buildUpLine({ measurementType: "distance" }), null);
});

test("reps-only rule adds a rep and leaves the weight alone", () => {
  const line = buildUpLine({ sets: 3, repsMin: 8, repsMax: 10, weight: 100, weightUnit: "lbs", equipment: "Barbell", promotionBasis: "reps_only" });
  assert.ok(line);
  assert.equal(line.nextWeight, null);
  assert.equal(line.nextRepsAdded, 1);
});

test("a kilogram exercise says kg", () => {
  const line = buildUpLine({ sets: 3, repsMin: 8, repsMax: 10, weight: 60, weightUnit: "kg", equipment: "Barbell", movementPattern: "Squat" });
  assert.match(line?.text ?? "", /at 60 kg and next time is [\d.]+ kg\./u);
});

test("the rules sheet is built from the step policy and uses plain words", () => {
  const copy = buildRulesSheetCopy();
  assert.equal(copy.title, "How weights go up");
  const how = copy.sections.find((section) => section.id === "how-much");
  assert.ok(how?.rows && how.rows.length === 5);
  assert.ok(how.rows.every((row) => /^\+[\d.]+ (lb|reps)$/u.test(row.value)), JSON.stringify(how.rows));
  assert.ok(buildStepRows("kg").every((row) => /^\+[\d.]+ (kg|reps)$/u.test(row.value)));
  const everything = JSON.stringify(copy);
  assert.doesNotMatch(everything, BANNED);
  assert.doesNotMatch(everything, /rated Hard|twice as much|pain/iu, "the rules sheet must not claim input the engine does not take");
  assert.match(everything, /110%|10%/u);
});

test("Next time: a full hit moves up, a miss stays, a new working weight wins", () => {
  const step = inferProgressionStepPolicy({ measurementType: "reps", equipment: "Barbell", movementPattern: "Squat", weightUnit: "lbs", targetWeight: 100 });
  const hit = buildNextTimeLine({
    name: "Back squat", planWeight: 100, weightUnit: "lbs", plannedSets: 2, goalReps: 10, step,
    loggedSets: [{ weight: 100, reps: 10 }, { weight: 100, reps: 10 }],
  });
  assert.equal(hit.kind, "up");
  assert.equal(hit.nextWeight, 100 + (step.defaultValue as number));

  const miss = buildNextTimeLine({
    name: "Back squat", planWeight: 100, weightUnit: "lbs", plannedSets: 2, goalReps: 10, step,
    loggedSets: [{ weight: 100, reps: 10 }, { weight: 100, reps: 7 }],
  });
  assert.equal(miss.kind, "stay");
  assert.equal(miss.nextWeight, null);
  assert.match(miss.reason, /aim for 10 reps/u);

  const fewer = buildNextTimeLine({ name: "x", planWeight: 100, weightUnit: "lbs", plannedSets: 3, goalReps: 10, step, loggedSets: [{ weight: 100, reps: 10 }] });
  assert.equal(fewer.kind, "stay");

  const made = buildNextTimeLine({ name: "x", planWeight: 165, weightUnit: "lbs", plannedSets: 3, goalReps: 10, step, loggedSets: [{ weight: 225, reps: 10 }], newWorkingWeight: 225 });
  assert.equal(made.kind, "new-weight");
  assert.equal(made.nextWeight, 225);

  assert.equal(buildNextTimeLine({ name: "x", planWeight: 165, weightUnit: "lbs", plannedSets: 3, goalReps: 10, step, loggedSets: [] }).kind, "none");
});

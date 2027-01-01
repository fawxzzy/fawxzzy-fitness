import assert from "node:assert/strict";
import test from "node:test";

import {
  applicableNextTimeRows,
  bestEstimatedMax,
  buildDoneHeadline,
  buildDoneNumbers,
  buildNewBests,
  buildNextTimeRows,
  buildRecapText,
  buildWorkedMuscles,
  estimateMax,
  formatDoneDuration,
  pickCooldownStretches,
  sumWeightLifted,
  toDoneExercises,
  type DoneExercise,
} from "@/lib/session-done-screen";
import { STRETCH_LIBRARY_SUMMARIES } from "@/lib/stretch-library-summaries";
import { inferProgressionStepPolicy } from "@/lib/progression-step-policy";

const BANNED = /\b(1rm|one rep max|volume|back-?off|to failure|split|calibration|cycle review)\b/i;

function exercise(overrides: Partial<DoneExercise> = {}): DoneExercise {
  return {
    sessionExerciseId: "se-1",
    exerciseId: "ex-1",
    routineDayExerciseId: "rde-1",
    name: "Bench Press",
    isSkipped: false,
    muscle: { primary_muscle: "Chest", secondary_muscles: ["Triceps", "Shoulders"] },
    sets: [
      { weight: 165, reps: 10 },
      { weight: 165, reps: 10 },
      { weight: 165, reps: 10 },
    ],
    planWeight: 165,
    plannedSets: 3,
    goalReps: 10,
    step: inferProgressionStepPolicy({ measurementType: "reps", equipment: "Barbell", movementPattern: "Push", weightUnit: "lbs", targetWeight: 165 }),
    ...overrides,
  };
}

test("estimated max: weight x (1 + reps / 30), rounded; long sets and empty sets say nothing", () => {
  assert.equal(estimateMax(200, 5), 233);
  assert.equal(estimateMax(225, 1), 233);
  assert.equal(estimateMax(100, 16), null);
  assert.equal(estimateMax(0, 5), null);
  assert.equal(estimateMax(100, null), null);
  assert.equal(bestEstimatedMax([{ weight: 100, reps: 5 }, { weight: 120, reps: 3, isWarmup: true }, { weight: 110, reps: 5 }]), 128);
});

test("headline reads '<day>, done.' and a bare number reads as a day", () => {
  assert.equal(buildDoneHeadline("Push"), "Push, done.");
  assert.equal(buildDoneHeadline("3"), "Day 3, done.");
  assert.equal(buildDoneHeadline("  "), "Workout, done.");
  assert.equal(buildDoneHeadline(null), "Workout, done.");
});

test("duration reads in whole minutes", () => {
  assert.equal(formatDoneDuration(30), "Under 1 min");
  assert.equal(formatDoneDuration(2670), "44 min");
  assert.equal(formatDoneDuration(4500), "1 h 15 min");
  assert.equal(formatDoneDuration(3600), "1 h");
});

test("four numbers: time, sets, weight lifted, and the change against last time", () => {
  const up = buildDoneNumbers({ durationSeconds: 2700, setCount: 12, weightLifted: 12450, unit: "lbs", previousVolume: 11000 });
  assert.deepEqual(up.map((item) => item.id), ["time", "sets", "weight", "change"]);
  assert.deepEqual(up.map((item) => item.value), ["45 min", "12", "12,450", "+13%"]);
  assert.equal(up[2].label, "lb lifted");
  assert.equal(up[3].label, "vs last time");

  assert.equal(buildDoneNumbers({ durationSeconds: 60, setCount: 1, weightLifted: 1000, unit: "kg", previousVolume: 1250 })[3].value, "-20%");
  assert.equal(buildDoneNumbers({ durationSeconds: 60, setCount: 1, weightLifted: 1000, unit: "kg", previousVolume: 1000 })[3].value, "Same");
  const first = buildDoneNumbers({ durationSeconds: 60, setCount: 1, weightLifted: 1000, unit: "kg", previousVolume: null });
  assert.equal(first[3].value, "New");
  assert.equal(first[2].label, "kg lifted");
  assert.equal(buildDoneNumbers({ durationSeconds: 60, setCount: 0, weightLifted: 0, unit: "lbs", previousVolume: 900 })[3].value, "--");
  assert.equal(buildDoneNumbers({ durationSeconds: 60, setCount: 1, weightLifted: 0, unit: "lbs", previousVolume: null })[2].value, "--");
});

test("weight lifted sums weight x reps and ignores unweighted sets", () => {
  assert.equal(sumWeightLifted([{ sets: [{ weight: 100, reps: 5 }, { weight: null, reps: 10 }, { weight: 50, reps: 0 }] }]), 500);
});

test("muscles worked come busiest first and pick the side that holds most of them", () => {
  const worked = buildWorkedMuscles([
    exercise(),
    exercise({ sessionExerciseId: "se-2", exerciseId: "ex-2", name: "Row", muscle: { primary_muscle: "Back", secondary_muscles: ["Biceps"] }, sets: [{ weight: 100, reps: 10 }] }),
    exercise({ sessionExerciseId: "se-3", exerciseId: "ex-3", name: "Curl", isSkipped: true, muscle: { primary_muscle: "Biceps" } }),
  ]);
  assert.equal(worked.muscles[0], "chest");
  assert.ok(worked.muscles.includes("back"));
  assert.ok(worked.muscles.includes("triceps"));
  assert.deepEqual(worked.labels, worked.muscles.map((key) => ({ chest: "Chest", back: "Back", triceps: "Triceps", shoulders: "Shoulders", biceps: "Biceps" } as Record<string, string>)[key]));
  assert.equal(buildWorkedMuscles([]).muscles.length, 0);
});

test("new bests need history to beat; first time on an exercise is not a best", () => {
  const bench = exercise({ sets: [{ weight: 200, reps: 5 }] });
  const squat = exercise({ sessionExerciseId: "se-2", exerciseId: "ex-2", name: "Squat", sets: [{ weight: 200, reps: 5 }] });
  const bests = buildNewBests({ exercises: [bench, squat], priorBests: { "ex-1": 220 }, unit: "lbs" });
  assert.equal(bests.length, 1);
  assert.equal(bests[0].name, "Bench Press");
  assert.equal(bests[0].gain, 13);
  assert.equal(bests[0].text, "Best estimated max 233 lb, up 13 lb");
  assert.equal(buildNewBests({ exercises: [bench], priorBests: { "ex-1": 233 }, unit: "lbs" }).length, 0);
  assert.equal(buildNewBests({ exercises: [{ ...bench, isSkipped: true }], priorBests: { "ex-1": 100 }, unit: "lbs" }).length, 0);
});

test("next time uses the engine's words; only a weight that goes up can be applied to the plan", () => {
  const hit = exercise();
  const short = exercise({ sessionExerciseId: "se-2", exerciseId: "ex-2", routineDayExerciseId: "rde-2", name: "Row", sets: [{ weight: 100, reps: 6 }], planWeight: 100 });
  const unplanned = exercise({ sessionExerciseId: "se-3", exerciseId: "ex-3", routineDayExerciseId: null, name: "Curl" });
  const bare = exercise({ sessionExerciseId: "se-4", exerciseId: "ex-4", name: "Plank", planWeight: null });
  const skipped = exercise({ sessionExerciseId: "se-5", exerciseId: "ex-5", isSkipped: true });
  const rows = buildNextTimeRows([hit, short, unplanned, bare, skipped], "lbs");
  assert.deepEqual(rows.map((row) => [row.name, row.kind]), [["Bench Press", "up"], ["Row", "stay"], ["Curl", "up"]]);
  assert.match(rows[0].reason, /^You hit 3 x 10, so next time is \d+ lb\.$/u);
  assert.match(rows[0].targetText ?? "", /^\d+(\.\d+)? lb$/u);
  assert.equal(rows[1].targetText, null);
  assert.deepEqual(applicableNextTimeRows(rows).map((row) => row.name), ["Bench Press"]);
  rows.forEach((row) => assert.doesNotMatch(row.reason, BANNED));
});

test("a warm-up set never counts toward next time", () => {
  const rows = buildNextTimeRows([exercise({ sets: [{ weight: 165, reps: 10, isWarmup: true }, { weight: 165, reps: 10 }, { weight: 165, reps: 10 }] })], "lbs");
  assert.equal(rows[0].kind, "stay");
});

test("cooldown picks up to three distinct stretches for the muscles worked", () => {
  const picks = pickCooldownStretches(["chest", "quads", "hamstrings", "calves"], STRETCH_LIBRARY_SUMMARIES);
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks.map((pick) => pick.id)).size, 3);
  assert.equal(picks[0].muscleLabel, "Chest");
  assert.equal(pickCooldownStretches([], STRETCH_LIBRARY_SUMMARIES).length, 0);
});

test("recap text is a summary only and stays in plain words", () => {
  const numbers = buildDoneNumbers({ durationSeconds: 2700, setCount: 12, weightLifted: 12450, unit: "lbs", previousVolume: 11000 });
  const text = buildRecapText({ headline: "Push, done.", numbers, muscleLabels: ["Chest", "Triceps"], newBests: buildNewBests({ exercises: [exercise({ sets: [{ weight: 200, reps: 5 }] })], priorBests: { "ex-1": 200 }, unit: "lbs" }) });
  assert.match(text, /^Push, done\.\n45 min time \| 12 sets \| 12,450 lb lifted \| \+13% vs last time\nWorked: Chest, Triceps\nBench Press: Best estimated max 233 lb, up 33 lb$/u);
  assert.doesNotMatch(text, BANNED);
});

test("toDoneExercises joins the plan with the live sets and falls back to the server sets", () => {
  const item = {
    id: "se-1",
    exerciseId: "ex-1",
    name: "Bench Press",
    isSkipped: false,
    routineDayExerciseId: "rde-1",
    primary_muscle: "Chest",
    quickLogTarget: { repsMin: 8, repsMax: 10, weightMin: 165, weightMax: 165 },
    targetSetsMin: 3,
    targetSetsMax: 3,
    initialSets: [{ weight: 100, reps: 5, is_warmup: true }],
  };
  const live = toDoneExercises([item], [{ id: "se-1", isSkipped: false, sets: [{ weight: 165, reps: 10 }, { weight: 95, reps: 8, isWarmup: true }] }]);
  assert.equal(live[0].sets.length, 2);
  assert.equal(live[0].sets[1].isWarmup, true);
  assert.equal(live[0].planWeight, 165);
  assert.equal(live[0].plannedSets, 3);
  assert.equal(live[0].goalReps, 8);
  const server = toDoneExercises([item], null);
  assert.deepEqual(server[0].sets, [{ weight: 100, reps: 5, isWarmup: true }]);
  assert.equal(toDoneExercises([{ ...item, quickLogTarget: null }], null)[0].planWeight, null);
});

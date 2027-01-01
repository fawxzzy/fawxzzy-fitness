import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWorkoutSegments,
  countDoneExercises,
  describeExercisePosition,
  isWorkoutItemDone,
  resolveCurrentWorkoutIndex,
  type WorkoutProgressItem,
} from "./workoutProgress.ts";

const item = (id: string, loggedSetCount: number, targetSets: number | null, isSkipped = false): WorkoutProgressItem => ({ id, loggedSetCount, targetSets, isSkipped });

test("an exercise is done when its planned sets are logged or it was skipped", () => {
  assert.equal(isWorkoutItemDone(item("a", 3, 3)), true);
  assert.equal(isWorkoutItemDone(item("a", 4, 3)), true);
  assert.equal(isWorkoutItemDone(item("a", 2, 3)), false);
  assert.equal(isWorkoutItemDone(item("a", 0, 3, true)), true);
  // No planned set count: logging sets never finishes it by count.
  assert.equal(isWorkoutItemDone(item("a", 5, null)), false);
  assert.equal(isWorkoutItemDone(item("a", 5, 0)), false);
});

test("the current segment is the open exercise, else the first one not done, else the first", () => {
  const items = [item("a", 3, 3), item("b", 1, 3), item("c", 0, 3)];
  assert.equal(resolveCurrentWorkoutIndex(items, "c"), 2);
  assert.equal(resolveCurrentWorkoutIndex(items, null), 1);
  assert.equal(resolveCurrentWorkoutIndex(items, "missing"), 1);
  assert.equal(resolveCurrentWorkoutIndex([item("a", 3, 3)], null), 0);
  assert.equal(resolveCurrentWorkoutIndex([], null), -1);
});

test("segments carry done, skipped and current", () => {
  const segments = buildWorkoutSegments([item("a", 3, 3), item("b", 0, 3, true), item("c", 0, 3)], "c");
  assert.deepEqual(segments.map((s) => [s.id, s.done, s.skipped, s.current]), [
    ["a", true, false, false],
    ["b", true, true, false],
    ["c", false, false, true],
  ]);
  assert.equal(countDoneExercises([item("a", 3, 3), item("b", 0, 3, true), item("c", 0, 3)]), 2);
});

test("position line reads Exercise N of M and is empty for an empty workout", () => {
  assert.equal(describeExercisePosition(1, 6), "Exercise 2 of 6");
  assert.equal(describeExercisePosition(-1, 0), "");
});

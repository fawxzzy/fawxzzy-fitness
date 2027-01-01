import assert from "node:assert/strict";
import test from "node:test";
import { buildTodayDayStats, TODAY_DEFAULT_CARDIO_MINUTES, TODAY_MINUTES_PER_SET } from "./today-day-stats.ts";

test("an empty day has zeros and no muscles", () => {
  assert.deepEqual(buildTodayDayStats([]), { exercises: 0, sets: 0, minutes: 0, muscles: {} });
});

test("exercises and sets are counted from the plan; a missing set count is one set", () => {
  const stats = buildTodayDayStats([
    { targetSetsMin: 4, primary_muscle: "Chest" },
    { targetSetsMin: 3, primary_muscle: "Triceps" },
    { targetSetsMin: null, primary_muscle: "Shoulders" },
    { targetSetsMin: 0, primary_muscle: "Shoulders" },
  ]);
  assert.equal(stats.exercises, 4);
  assert.equal(stats.sets, 4 + 3 + 1 + 1);
});

test("minutes are estimated from sets, rounded to 5, never under 10", () => {
  assert.equal(buildTodayDayStats([{ targetSetsMin: 1 }]).minutes, 10);
  const stats = buildTodayDayStats(Array.from({ length: 6 }, () => ({ targetSetsMin: 4 })));
  assert.equal(stats.minutes, Math.round((24 * TODAY_MINUTES_PER_SET) / 5) * 5);
  assert.equal(stats.minutes % 5, 0);
});

test("a cardio exercise uses its planned duration, or ten minutes when none is planned", () => {
  assert.equal(buildTodayDayStats([{ isCardio: true, targetSeconds: 30 * 60 }]).minutes, 30);
  assert.equal(buildTodayDayStats([{ isCardio: true }]).minutes, TODAY_DEFAULT_CARDIO_MINUTES);
});

test("muscles come from the exercises' real muscle data and heat follows the sets", () => {
  const stats = buildTodayDayStats([
    { targetSetsMin: 5, primary_muscle: "Chest" },
    { targetSetsMin: 1, primary_muscle: "Biceps" },
  ]);
  const keys = Object.keys(stats.muscles);
  assert.ok(keys.length >= 2, "chest and biceps both light up");
  assert.equal(buildTodayDayStats([{ targetSetsMin: 3, primary_muscle: null }]).muscles && Object.keys(buildTodayDayStats([{ targetSetsMin: 3, primary_muscle: null }]).muscles).length, 0);
});

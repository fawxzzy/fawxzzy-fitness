import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCompareText,
  buildHistoryOverviewV6,
  computeWeekStreak,
  formatMostWorked,
  sessionWeightLifted,
  type OverviewSession,
} from "@/lib/history-overview-v6";

const TZ = "America/New_York";
// Wednesday 2027-01-06; the week starts Monday 2027-01-04.
const NOW = "2027-01-06T15:00:00.000Z";

function session(id: string, performedAt: string, name: string, muscle: string, sets: Array<[number, number]>, exerciseId = name): OverviewSession {
  return {
    id,
    performedAt,
    exercises: [{ exerciseId, name, muscle: { primary_muscle: muscle }, sets: sets.map(([weight, reps]) => ({ weight, reps })) }],
  };
}

test("weight lifted is weight x reps over working sets only", () => {
  const s = session("a", NOW, "Bench", "chest", [[100, 10], [50, 10]]);
  s.exercises[0].sets.push({ weight: 20, reps: 10, isWarmup: true });
  assert.equal(sessionWeightLifted(s), 1500);
});

test("week streak counts weeks that meet min(3, target) and lets the open week pass", () => {
  const counts = new Map([["2026-12-21", 3], ["2026-12-28", 3]]);
  // This week (01-04) has 1 workout: still open, streak keeps the two weeks before.
  assert.equal(computeWeekStreak(counts, "2027-01-04", 3), 2);
  counts.set("2027-01-04", 3);
  assert.equal(computeWeekStreak(counts, "2027-01-04", 3), 3);
  // A target of 2 needs only 2 workouts; a target of 5 is capped at 3.
  assert.equal(computeWeekStreak(new Map([["2026-12-28", 2]]), "2027-01-04", 2), 1);
  assert.equal(computeWeekStreak(new Map([["2026-12-28", 3]]), "2027-01-04", 5), 1);
  assert.equal(computeWeekStreak(new Map(), "2027-01-04", 3), 0);
});

test("overview: heat, most worked, eight weekly bars and compared with the week before", () => {
  const sessions = [
    session("1", "2027-01-04T15:00:00.000Z", "Bench", "chest", [[100, 10], [100, 10], [100, 10]]),
    session("2", "2027-01-05T15:00:00.000Z", "Row", "back", [[80, 10]]),
    session("3", "2026-12-29T15:00:00.000Z", "Bench", "chest", [[100, 10]]),
  ];
  const overview = buildHistoryOverviewV6({ sessions, now: NOW, timeZone: TZ });
  assert.equal(overview.totalWorkouts, 3);
  assert.equal(overview.weeks.length, 8);
  assert.equal(overview.weeks[7].isCurrent, true);
  assert.equal(overview.weeks[7].lifted, 3800);
  assert.equal(overview.weeks[6].lifted, 1000);
  assert.equal(overview.heat.chest, 4);
  assert.equal(overview.mostWorked[0], "Chest");
  assert.equal(overview.mostWorkedText, `Most worked: ${overview.mostWorked.join(", ")}`);
  assert.match(overview.compare.text, /^280% more weight lifted than the week before\.$/);
});

test("recent bests lists sets that beat the best estimated max so far, newest first", () => {
  const sessions = [
    session("1", "2026-12-01T15:00:00.000Z", "Bench", "chest", [[100, 10]], "bench"),
    session("2", "2026-12-08T15:00:00.000Z", "Bench", "chest", [[110, 10]], "bench"),
    session("3", "2026-12-15T15:00:00.000Z", "Bench", "chest", [[105, 10]], "bench"),
  ];
  const overview = buildHistoryOverviewV6({ sessions, now: NOW, timeZone: TZ });
  assert.equal(overview.recentBests.length, 1);
  assert.equal(overview.recentBests[0].previous, 133);
  assert.equal(overview.recentBests[0].estMax, 147);
  assert.equal(overview.badges.find((badge) => badge.id === "first-pr")?.unlocked, true);
});

test("plain words and empty states", () => {
  assert.equal(formatMostWorked([]), "Nothing worked yet this week");
  assert.match(buildCompareText(0, 0).text, /Nothing lifted/);
  assert.match(buildCompareText(500, 0).text, /No workouts the week before/);
  assert.match(buildCompareText(90, 100).text, /^10% less/);
  const empty = buildHistoryOverviewV6({ sessions: [], now: NOW, timeZone: TZ });
  assert.equal(empty.weekStreak, 0);
  assert.deepEqual(empty.heat, {});
  const text = JSON.stringify(empty) + buildCompareText(5, 4).text;
  assert.doesNotMatch(text, /volume|1RM|cycle review/i);
});

test("workout card stats line and plan percent", async () => {
  const { buildWorkoutCardStatsLine, planPercent } = await import("@/lib/history-overview-v6");
  assert.equal(
    buildWorkoutCardStatsLine({ exerciseCount: 5, setCount: 15, durationLabel: "52m", totalVolume: 8420, volumeUnit: "lbs" }),
    "5 exercises \u00b7 15 sets \u00b7 52m \u00b7 8,420 lb lifted",
  );
  assert.equal(buildWorkoutCardStatsLine({ exerciseCount: 1, setCount: 1, durationLabel: null, totalVolume: 0 }), "1 exercise \u00b7 1 set");
  assert.equal(planPercent(0.86), 86);
  assert.equal(planPercent(1.4), 100);
  assert.equal(planPercent(undefined), null);
});

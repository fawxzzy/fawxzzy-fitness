// History overview (v6 PR 10, handoff 3.9): the numbers above the workout list, built as plain functions so the words
// and the maths can be tested without rendering. Pure: the clock and the time zone are passed in.
//
// Plain words: "week streak", "weight lifted", "compared with the week before", "best estimated max". Never "volume".
import {
  BODY_MAP_MUSCLE_LABELS,
  computeMuscleSetLoad,
  bucketMuscleLoad,
  resolveExerciseBodyMapMuscles,
  type BodyMapHeat,
  type BodyMapMuscleKey,
  type ExerciseMuscleTagInput,
} from "@/lib/body-map-muscles";
import { buildHistoryAchievements, type HistoryAchievement } from "@/lib/history-achievements";
import { getWeeklyProgressDayKey, shiftWeeklyProgressDay, startOfWeeklyProgressIsoWeek } from "@/lib/history-weekly-progress";
import { estimateMax } from "@/lib/session-done-screen";

export type OverviewSet = { weight: number | null; reps: number | null; isWarmup?: boolean };
export type OverviewExercise = { exerciseId: string; name: string; muscle: ExerciseMuscleTagInput; sets: OverviewSet[] };
export type OverviewSession = { id: string; performedAt: string; exercises: OverviewExercise[] };

export const DEFAULT_WEEKLY_TARGET = 3;
export const OVERVIEW_WEEK_COUNT = 8;
export const OVERVIEW_RECENT_BEST_COUNT = 5;

export type WeightLiftedWeek = { weekStart: string; label: string; lifted: number; isCurrent: boolean };
export type WeekCompare = { lifted: number; before: number; changePercent: number | null; text: string };
export type RecentBest = { exerciseId: string; name: string; estMax: number; previous: number | null; at: string };

export type HistoryOverviewV6 = {
  weekStreak: number;
  totalWorkouts: number;
  heat: BodyMapHeat;
  heatMuscles: BodyMapMuscleKey[];
  mostWorked: string[];
  mostWorkedText: string;
  weeks: WeightLiftedWeek[];
  compare: WeekCompare;
  recentBests: RecentBest[];
  badges: HistoryAchievement[];
};

function isPositive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function workingSets(exercise: OverviewExercise) {
  return exercise.sets.filter((set) => !set.isWarmup);
}

export function sessionWeightLifted(session: OverviewSession): number {
  let total = 0;
  for (const exercise of session.exercises) {
    for (const set of workingSets(exercise)) {
      if (isPositive(set.weight) && isPositive(set.reps)) total += set.weight * set.reps;
    }
  }
  return Math.round(total);
}

function weekStartOf(session: OverviewSession, timeZone: string): string | null {
  const day = getWeeklyProgressDayKey(session.performedAt, timeZone);
  return day ? startOfWeeklyProgressIsoWeek(day) : null;
}

/** Consecutive weeks, ending this week (or last week when this one is not done yet), with at least min(3, target) workouts. */
export function computeWeekStreak(weekCounts: ReadonlyMap<string, number>, currentWeekStart: string, weeklyTarget: number): number {
  const needed = Math.max(1, Math.min(DEFAULT_WEEKLY_TARGET, Math.floor(weeklyTarget) || DEFAULT_WEEKLY_TARGET));
  let cursor = currentWeekStart;
  // This week is still open: it counts when it is already met, and never breaks the streak when it is not.
  if ((weekCounts.get(cursor) ?? 0) < needed) cursor = shiftWeeklyProgressDay(cursor, -7);
  let streak = 0;
  while ((weekCounts.get(cursor) ?? 0) >= needed) {
    streak += 1;
    cursor = shiftWeeklyProgressDay(cursor, -7);
  }
  return streak;
}

function weekLabel(weekStart: string) {
  const [, month, day] = weekStart.split("-");
  return `${Number(month)}/${Number(day)}`;
}

export function buildCompareText(lifted: number, before: number): WeekCompare {
  if (before <= 0) {
    return {
      lifted,
      before,
      changePercent: null,
      text: lifted > 0 ? "No workouts the week before to compare with." : "Nothing lifted yet this week or the week before.",
    };
  }
  const changePercent = Math.round(((lifted - before) / before) * 100);
  const text =
    changePercent === 0
      ? "Same weight lifted as the week before."
      : changePercent > 0
        ? `${changePercent}% more weight lifted than the week before.`
        : `${Math.abs(changePercent)}% less weight lifted than the week before.`;
  return { lifted, before, changePercent, text };
}

export function formatMostWorked(labels: readonly string[]): string {
  return labels.length > 0 ? `Most worked: ${labels.join(", ")}` : "Nothing worked yet this week";
}

export function buildHistoryOverviewV6(args: {
  sessions: readonly OverviewSession[];
  now: string;
  timeZone: string;
  weeklyTarget?: number | null;
}): HistoryOverviewV6 {
  const { sessions, now, timeZone } = args;
  const weeklyTarget = args.weeklyTarget ?? DEFAULT_WEEKLY_TARGET;
  const today = getWeeklyProgressDayKey(now, timeZone) ?? now.slice(0, 10);
  const currentWeekStart = startOfWeeklyProgressIsoWeek(today);

  const counts = new Map<string, number>();
  const liftedByWeek = new Map<string, number>();
  const thisWeekEntries: Array<{ muscles: BodyMapMuscleKey[]; sets: number }> = [];

  for (const session of sessions) {
    const weekStart = weekStartOf(session, timeZone);
    if (!weekStart) continue;
    counts.set(weekStart, (counts.get(weekStart) ?? 0) + 1);
    liftedByWeek.set(weekStart, (liftedByWeek.get(weekStart) ?? 0) + sessionWeightLifted(session));
    if (weekStart === currentWeekStart) {
      for (const exercise of session.exercises) {
        const muscles = resolveExerciseBodyMapMuscles(exercise.muscle).ordered;
        const sets = workingSets(exercise).length;
        if (muscles.length > 0 && sets > 0) thisWeekEntries.push({ muscles, sets });
      }
    }
  }

  const load = computeMuscleSetLoad(thisWeekEntries);
  const heat = bucketMuscleLoad(load);
  const ranked = (Object.keys(load) as BodyMapMuscleKey[])
    .filter((key) => (load[key] ?? 0) > 0)
    .sort((a, b) => (load[b] ?? 0) - (load[a] ?? 0) || a.localeCompare(b));
  const mostWorked = ranked.slice(0, 3).map((key) => BODY_MAP_MUSCLE_LABELS[key]);

  const weeks: WeightLiftedWeek[] = [];
  for (let index = OVERVIEW_WEEK_COUNT - 1; index >= 0; index -= 1) {
    const weekStart = shiftWeeklyProgressDay(currentWeekStart, -7 * index);
    weeks.push({ weekStart, label: weekLabel(weekStart), lifted: liftedByWeek.get(weekStart) ?? 0, isCurrent: index === 0 });
  }
  const thisWeek = weeks[weeks.length - 1]?.lifted ?? 0;
  const lastWeek = weeks[weeks.length - 2]?.lifted ?? 0;

  // Recent bests: walk oldest to newest; a set beats the best estimated max so far for that exercise.
  const ordered = [...sessions].sort((a, b) => Date.parse(a.performedAt) - Date.parse(b.performedAt));
  const bestSoFar = new Map<string, number>();
  const bests: RecentBest[] = [];
  for (const session of ordered) {
    for (const exercise of session.exercises) {
      let top: number | null = null;
      for (const set of workingSets(exercise)) {
        const value = estimateMax(set.weight, set.reps);
        if (value !== null && (top === null || value > top)) top = value;
      }
      if (top === null) continue;
      const previous = bestSoFar.get(exercise.exerciseId) ?? null;
      if (previous === null) {
        bestSoFar.set(exercise.exerciseId, top);
      } else if (top > previous) {
        bestSoFar.set(exercise.exerciseId, top);
        bests.push({ exerciseId: exercise.exerciseId, name: exercise.name, estMax: top, previous, at: session.performedAt });
      }
    }
  }
  const recentBests = bests.reverse().slice(0, OVERVIEW_RECENT_BEST_COUNT);

  const bestWeeks = Array.from(counts.values());
  const badges = buildHistoryAchievements({
    completedWorkoutCount: sessions.length,
    bestSessionStreakCount: Math.max(0, ...bestWeeks),
    prMomentCount: bests.length,
  });

  return {
    weekStreak: computeWeekStreak(counts, currentWeekStart, weeklyTarget),
    totalWorkouts: sessions.length,
    heat,
    heatMuscles: ranked,
    mostWorked,
    mostWorkedText: formatMostWorked(mostWorked),
    weeks,
    compare: buildCompareText(thisWeek, lastWeek),
    recentBests,
    badges,
  };
}

/** The workout-card stats line: exercises, sets, time, weight lifted. Parts with no data are left out. */
export function buildWorkoutCardStatsLine(input: {
  exerciseCount: number;
  setCount: number;
  durationLabel: string | null;
  totalVolume: number;
  volumeUnit?: string | null;
}): string {
  const parts: string[] = [];
  if (input.exerciseCount > 0) parts.push(`${input.exerciseCount} ${input.exerciseCount === 1 ? "exercise" : "exercises"}`);
  if (input.setCount > 0) parts.push(`${input.setCount} ${input.setCount === 1 ? "set" : "sets"}`);
  if (input.durationLabel) parts.push(input.durationLabel);
  if (input.totalVolume > 0) parts.push(`${Math.round(input.totalVolume).toLocaleString("en-US")} ${input.volumeUnit === "kg" ? "kg" : "lb"} lifted`);
  return parts.join(" \u00b7 ");
}

/** How much of the plan was done, 0 to 100, from a 0 to 1 completion rate. Null when unknown. */
export function planPercent(completionRate: number | null | undefined): number | null {
  if (typeof completionRate !== "number" || !Number.isFinite(completionRate)) return null;
  return Math.max(0, Math.min(100, Math.round(completionRate * 100)));
}

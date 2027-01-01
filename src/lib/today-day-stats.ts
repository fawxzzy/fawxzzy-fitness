import {
  bodyMapStatesFromHeat,
  computeMuscleHeat,
  resolveExerciseBodyMapMuscles,
  type BodyMapMuscleStates,
} from "@/lib/body-map-muscles";

/**
 * The three numbers and the body map on Today's day block (v6 PR 7): exercises, sets, minutes, and which muscles the
 * day works. Pure and deterministic. The inputs are the planned exercises Today already loads for the selected day, so
 * the numbers always agree with the list underneath them.
 */

export type TodayDayStatsExercise = {
  /** Planned sets (`routine_day_exercises.target_sets`). Missing or zero counts as one set so the row is not lost. */
  targetSetsMin?: number | null;
  isCardio?: boolean | null;
  /** Planned duration for a timed or cardio exercise, in seconds. */
  targetSeconds?: number | null;
  primary_muscle?: string | null;
};

export type TodayDayStats = {
  exercises: number;
  sets: number;
  /** Rounded to 5 minutes, never under 10 for a day with exercises; 0 for an empty day. */
  minutes: number;
  muscles: BodyMapMuscleStates;
};

/** Minutes per strength set (work, rest and the walk to the next weight), the same estimate the v6 preview uses. */
export const TODAY_MINUTES_PER_SET = 2.6;
/** A cardio exercise with no planned duration is counted as ten minutes. */
export const TODAY_DEFAULT_CARDIO_MINUTES = 10;
const MINUTES_STEP = 5;
const MINUTES_FLOOR = 10;

function plannedSets(exercise: TodayDayStatsExercise) {
  const sets = exercise.targetSetsMin;
  return typeof sets === "number" && Number.isFinite(sets) && sets > 0 ? Math.floor(sets) : 1;
}

function exerciseMinutes(exercise: TodayDayStatsExercise) {
  if (exercise.isCardio) {
    const seconds = exercise.targetSeconds;
    return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
      ? seconds / 60
      : TODAY_DEFAULT_CARDIO_MINUTES;
  }
  return plannedSets(exercise) * TODAY_MINUTES_PER_SET;
}

export function buildTodayDayStats(exercises: readonly TodayDayStatsExercise[]): TodayDayStats {
  if (exercises.length === 0) {
    return { exercises: 0, sets: 0, minutes: 0, muscles: {} };
  }

  const sets = exercises.reduce((sum, exercise) => sum + plannedSets(exercise), 0);
  const rawMinutes = exercises.reduce((sum, exercise) => sum + exerciseMinutes(exercise), 0);
  const minutes = Math.max(MINUTES_FLOOR, Math.round(rawMinutes / MINUTES_STEP) * MINUTES_STEP);
  const heat = computeMuscleHeat(
    exercises.map((exercise) => ({
      muscles: resolveExerciseBodyMapMuscles({ primary_muscle: exercise.primary_muscle }).ordered,
      sets: plannedSets(exercise),
    })),
  );

  return { exercises: exercises.length, sets, minutes, muscles: bodyMapStatesFromHeat(heat) };
}

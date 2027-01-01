/**
 * Whole-workout progress model (v6 PR 8, handoff 3.5): one segment per exercise. Pure, so the segment states, the
 * "Exercise 2 of 6" line and the current-exercise fallback are unit-testable without React.
 */

export type WorkoutProgressItem = {
  id: string;
  /** Sets logged so far (queued sets included). */
  loggedSetCount: number;
  /** The planned number of sets; 0 or null means "no set target", which is never done by count alone. */
  targetSets: number | null;
  isSkipped: boolean;
};

export type WorkoutSegment = {
  id: string;
  done: boolean;
  skipped: boolean;
  current: boolean;
};

export function isWorkoutItemDone(item: WorkoutProgressItem): boolean {
  if (item.isSkipped) {
    return true;
  }
  return Boolean(item.targetSets && item.targetSets > 0 && item.loggedSetCount >= item.targetSets);
}

/**
 * The exercise the header talks about: the open one, else the first one not done yet, else the first one.
 * Returns -1 only for an empty workout.
 */
export function resolveCurrentWorkoutIndex(items: readonly WorkoutProgressItem[], selectedId: string | null): number {
  if (items.length === 0) {
    return -1;
  }
  const selected = selectedId ? items.findIndex((item) => item.id === selectedId) : -1;
  if (selected >= 0) {
    return selected;
  }
  const firstOpen = items.findIndex((item) => !isWorkoutItemDone(item));
  return firstOpen >= 0 ? firstOpen : 0;
}

export function buildWorkoutSegments(items: readonly WorkoutProgressItem[], selectedId: string | null): WorkoutSegment[] {
  const currentIndex = resolveCurrentWorkoutIndex(items, selectedId);
  return items.map((item, index) => ({
    id: item.id,
    done: isWorkoutItemDone(item),
    skipped: item.isSkipped,
    current: index === currentIndex,
  }));
}

export function describeExercisePosition(index: number, total: number): string {
  if (total <= 0 || index < 0) {
    return "";
  }
  return `Exercise ${index + 1} of ${total}`;
}

export function countDoneExercises(items: readonly WorkoutProgressItem[]): number {
  return items.filter(isWorkoutItemDone).length;
}

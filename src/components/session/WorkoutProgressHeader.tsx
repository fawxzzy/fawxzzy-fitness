"use client";

import { cn } from "@/lib/cn";
import { buildWorkoutSegments, countDoneExercises, describeExercisePosition, resolveCurrentWorkoutIndex, type WorkoutProgressItem } from "@/components/session/workoutProgress";

/**
 * Whole-workout progress (v6 PR 8, handoff 3.5): one segment per exercise (the current one glows, done ones are green),
 * "Exercise 2 of 6" and a More chip that opens the exercise sheet. Presentation only: SessionExerciseFocus owns the data
 * and the sheet. Segment motion uses the --ds-dur tokens, so reduced motion stops it with no extra rule.
 */
export function WorkoutProgressHeader({
  items,
  selectedExerciseId,
  onOpenMore,
  className,
}: {
  items: readonly WorkoutProgressItem[];
  selectedExerciseId: string | null;
  onOpenMore?: () => void;
  className?: string;
}) {
  if (items.length === 0) {
    return null;
  }
  const segments = buildWorkoutSegments(items, selectedExerciseId);
  const currentIndex = resolveCurrentWorkoutIndex(items, selectedExerciseId);
  const doneCount = countDoneExercises(items);
  const position = describeExercisePosition(currentIndex, items.length);

  return (
    <div data-workout-progress="true" className={cn("mb-3 grid gap-2", className)}>
      <div
        role="progressbar"
        aria-label="Workout progress"
        aria-valuemin={0}
        aria-valuemax={items.length}
        aria-valuenow={doneCount}
        aria-valuetext={`${doneCount} of ${items.length} exercises done`}
        className="flex gap-1"
      >
        {segments.map((segment) => (
          <span
            key={segment.id}
            data-workout-segment={segment.done ? "done" : segment.current ? "current" : "todo"}
            data-current={segment.current ? "true" : undefined}
            className={cn(
              "h-1.5 min-w-0 flex-1 rounded-full transition-[background-color,box-shadow] duration-[var(--ds-dur-2)] ease-[var(--ds-ease-out)]",
              segment.done
                ? "bg-[rgb(var(--ds-accent-text-rgb))]"
                : segment.current
                  ? "bg-[rgb(var(--ds-accent-text-rgb)/0.55)]"
                  : "bg-[rgb(var(--ds-s4-rgb))]",
              segment.current ? "shadow-[0_0_10px_rgb(var(--ds-accent-text-rgb)/0.7)]" : null,
            )}
          />
        ))}
      </div>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p data-workout-position="true" className="ds-callout font-medium text-[rgb(var(--ds-secondary-rgb))]">{position}</p>
        {onOpenMore ? (
          <button
            type="button"
            data-workout-more="true"
            aria-haspopup="dialog"
            onClick={onOpenMore}
            className="inline-flex h-11 min-w-16 items-center justify-center rounded-full !border !border-[rgb(var(--border-strong)/0.26)] !bg-[rgb(var(--ds-s2-rgb))] px-4 text-[13px] font-semibold leading-none !text-[rgb(var(--ds-ink-rgb))] shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent)/0.5)]"
          >
            More
          </button>
        ) : null}
      </div>
    </div>
  );
}

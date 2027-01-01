"use client";

import type { ReactNode } from "react";
import { ExerciseInfoIconButton } from "@/components/ExerciseInfoIconButton";
import { RiseIn } from "@/components/ui/RiseIn";
import { ExerciseThumb } from "@/components/exercises/ExerciseThumb";
import { ExerciseProgressBar, type ExerciseRowCardProgress } from "@/components/workout/ExerciseProgressBar";
import { normalizeExerciseTargetSummary, splitExerciseTargetValues } from "@/components/workout/exerciseRowCardValues";
import { formatExerciseGoalDisplay } from "@/lib/exercise-goal-display";
import { isStretchHubExercise } from "@/lib/stretch-library";

export type TodayExerciseListExercise = {
  id: string;
  exerciseId?: string;
  name: string;
  targets: string | null;
  slug?: string | null;
  image_path?: string | null;
  image_icon_path?: string | null;
  image_howto_path?: string | null;
  lastLine?: string | null;
  kind?: string | null;
  type?: string | null;
  tags?: string[] | string | null;
  categories?: string[] | string | null;
};

const THUMB_SIZE = 48;

/**
 * The planned exercises on Today (v6 PR 7): ONE surface, rows separated by hairlines, each with the exercise drawing,
 * the name, the goal and the last result, and the info control. The progression bar and the update action of a row
 * (`progress`, `footer`) keep working exactly as they did on the separate cards: the picker passes the same values.
 * The shared `TodayExerciseCard` is not used here and not changed; it still serves the in-session summary and the galleries.
 */
export function TodayExerciseList({
  exercises,
  getRowExtras,
}: {
  exercises: readonly TodayExerciseListExercise[];
  getRowExtras?: (exercise: TodayExerciseListExercise) => { progress?: ExerciseRowCardProgress | null; footer?: ReactNode } | null;
}) {
  return (
    <ul
      data-today-exercise-list="true"
      aria-label="Exercises"
      className="m-0 list-none overflow-hidden rounded-ds-card bg-ds-s1 p-0"
    >
      {exercises.map((exercise, index) => {
        const extras = getRowExtras?.(exercise) ?? null;
        const isStretchHub = isStretchHubExercise(exercise);
        const goal = isStretchHub ? null : formatExerciseGoalDisplay(splitExerciseTargetValues(normalizeExerciseTargetSummary(exercise.targets)));
        return (
          <RiseIn
            key={exercise.id}
            index={index}
            data-today-exercise-row="true"
            className={index === 0 ? "min-w-0" : "min-w-0 border-t border-ds-hairline"}
          >
            <div className="flex min-h-[64px] items-center gap-3 px-3 py-2">
              <ExerciseThumb
                exercise={{
                  name: exercise.name,
                  slug: exercise.slug,
                  image_path: exercise.image_path,
                  image_icon_path: exercise.image_icon_path,
                  image_howto_path: exercise.image_howto_path,
                }}
                size={THUMB_SIZE}
                intent="row-card"
                layout="inline"
                sizes={`${THUMB_SIZE}px`}
              />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[16px] font-semibold leading-5 text-ds-ink">{exercise.name}</p>
                {goal ? (
                  <p data-exercise-goal="true" className="m-0 mt-0.5 text-[14px] leading-5 tabular-nums text-ds-secondary">
                    <span aria-hidden="true">{goal.text}</span>
                    <span className="sr-only">{`Goal: ${goal.spoken}`}</span>
                  </p>
                ) : null}
                {exercise.lastLine ? <p className="m-0 truncate text-[13px] leading-4 text-ds-muted">{exercise.lastLine}</p> : null}
              </div>
              {exercise.exerciseId ? (
                <span className="shrink-0">
                  <ExerciseInfoIconButton exerciseId={exercise.exerciseId} exerciseName={exercise.name} />
                </span>
              ) : null}
            </div>
            {extras?.progress ? (
              <div className="px-3 pb-3">
                <ExerciseProgressBar progress={extras.progress} exerciseName={exercise.name} />
              </div>
            ) : null}
            {extras?.footer ? <div className="px-3 pb-3">{extras.footer}</div> : null}
          </RiseIn>
        );
      })}
    </ul>
  );
}

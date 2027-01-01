"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { describePlates, isBarbellEquipment } from "@/components/session/plateMath";
import { sanitizeRepsInput, sanitizeWeightInput, stepReps, stepWeight } from "@/components/session/workoutStepping";
import { WorkoutValueStepper } from "@/components/session/WorkoutValueStepper";

/**
 * The open exercise's entry area (v6 PR 8, handoff 3.5): two big steppers (reps, weight), plate math under the weight
 * for barbell lifts, then one chip row (Warm-up, Log all N). Used by SetLoggerCard when the exercise logs reps and/or
 * weight only; every other metric mix keeps MeasurementPanelV2. Presentation only: the card owns the values.
 */
export function WorkoutStepperBlock({
  showReps,
  showWeight,
  reps,
  weight,
  weightUnit,
  onRepsChange,
  onWeightChange,
  equipment,
  chips,
  caption,
  className,
}: {
  showReps: boolean;
  showWeight: boolean;
  reps: string;
  weight: string;
  weightUnit: "lbs" | "kg";
  onRepsChange: (next: string) => void;
  onWeightChange: (next: string) => void;
  equipment?: string | null;
  /** Warm-up / Failure / Log all chips; each is a 44 px target. */
  chips?: ReactNode;
  /** One plain line under the chips (what the pressed chip does). */
  caption?: ReactNode;
  className?: string;
}) {
  const parsedWeight = Number.parseFloat(weight);
  const plateLine = showWeight && isBarbellEquipment(equipment) ? describePlates(parsedWeight, weightUnit) : null;

  return (
    <div data-workout-entry="true" className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 px-3 py-3", className)}>
      {/* minmax(0, 1fr): an input's own default width (size 20 at 40 px type, 449 px) must not widen the track past the card. */}
      <div className="flex min-w-0 items-start gap-3">
        {showReps ? (
          <WorkoutValueStepper
            label="Reps"
            value={reps}
            onChange={onRepsChange}
            step={stepReps}
            inputMode="numeric"
            sanitize={sanitizeRepsInput}
            testId="workout-stepper-reps"
          />
        ) : null}
        {showWeight ? (
          <WorkoutValueStepper
            label="Weight"
            unitLabel={weightUnit}
            value={weight}
            onChange={onWeightChange}
            step={(current, direction) => stepWeight(current, direction, weightUnit)}
            inputMode="decimal"
            sanitize={sanitizeWeightInput}
            testId="workout-stepper-weight"
          />
        ) : null}
      </div>
      {plateLine ? (
        <p data-workout-plates="true" className="ds-caption text-center text-[rgb(var(--ds-secondary-rgb))]">{plateLine}</p>
      ) : null}
      {chips ? <div data-workout-chips="true" className="flex flex-wrap items-center gap-2">{chips}</div> : null}
      {caption}
    </div>
  );
}

/** The "Log all N" chip: logs the remaining N sets at the values on screen. */
export function WorkoutLogAllChip({ count, inactive, onPress }: { count: number; inactive: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      data-workout-log-all="true"
      aria-label={`Log all ${count} remaining sets at these values`}
      aria-disabled={inactive || undefined}
      onClick={() => {
        if (!inactive) onPress();
      }}
      className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-full !border !border-[rgb(var(--border-strong)/0.24)] !bg-[rgb(var(--ds-s3-rgb))] px-3 text-[13px] font-semibold leading-none !text-[rgb(var(--ds-ink-rgb))] shadow-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent)/0.5)] aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
    >
      {`Log all ${count}`}
    </button>
  );
}

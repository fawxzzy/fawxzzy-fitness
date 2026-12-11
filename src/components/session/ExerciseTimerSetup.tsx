"use client";

import { useId, useState } from "react";
import { appTokens } from "@/components/ui/app/tokens";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

type ExerciseTimerSetupProps = {
  /** Starting state when uncontrolled (add flows start Off). */
  defaultEnabled?: boolean;
  /** Controlled state (the edit-day list keeps it in the exercise draft so autosave and the plan decision see it). */
  enabled?: boolean;
  onEnabledChange?: (enabled: boolean) => void;
  /** Saved mode/target of an existing setup, posted back unchanged (the control only switches Off/On). */
  defaultMode?: "count_up" | "countdown" | null;
  defaultTargetSeconds?: number | null;
};

function formatCountdownLength(seconds: number) {
  if (seconds < 60) return `${seconds}-second`;
  if (seconds % 60 === 0) return `${seconds / 60}-minute`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * The one line under "Exercise Timer". It names what the saved setup will run: a stopwatch (the add flow, and any
 * count-up setup), or a countdown with its length when an existing exercise was saved as a countdown.
 */
export function describeExerciseTimerSetup(args: {
  enabled: boolean;
  mode?: "count_up" | "countdown" | null;
  targetSeconds?: number | null;
}) {
  if (args.mode === "countdown") {
    const savedSeconds = args.targetSeconds;
    const length = typeof savedSeconds === "number" && Number.isInteger(savedSeconds) && savedSeconds > 0
      ? `${formatCountdownLength(savedSeconds)} `
      : "";
    return args.enabled
      ? `A ${length}countdown for this exercise. You start it in your workout.`
      : `Optional ${length}countdown for this exercise. Not a rest timer.`;
  }
  return args.enabled
    ? "A stopwatch for this exercise. You start it in your workout."
    : "Optional stopwatch for this exercise. Not a rest timer.";
}

// Visible timer setup for the add-exercise flow and the edit-day exercise card: a labelled Off/On control with one
// plain line of copy, instead of a bare switch. The saved shape is unchanged (exerciseTimerEnabled / Mode / Target);
// only the surface is new.
export function ExerciseTimerSetup({
  defaultEnabled = false,
  enabled: controlledEnabled,
  onEnabledChange,
  defaultMode = null,
  defaultTargetSeconds = null,
}: ExerciseTimerSetupProps = {}) {
  const [uncontrolledEnabled, setUncontrolledEnabled] = useState(defaultEnabled);
  const enabled = controlledEnabled ?? uncontrolledEnabled;
  // One card per exercise on the edit-day screen: the label id must be unique per instance.
  const titleId = `exercise-timer-setup-title-${useId().replace(/:/g, "")}`;

  return (
    <section className="rounded-[1.2rem] border border-[rgb(var(--border-strong)/0.16)] bg-[rgb(var(--surface-2-rgb)/0.5)] px-3 py-2.5" aria-labelledby={titleId} data-exercise-timer-setup>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id={titleId} className={appTokens.curatedCardTitle}>Exercise Timer</p>
          <p className={appTokens.curatedMetaText}>
            {describeExerciseTimerSetup({ enabled, mode: defaultMode, targetSeconds: defaultTargetSeconds })}
          </p>
        </div>
        <SegmentedControl
          ariaLabel="Exercise timer"
          size="sm"
          fitContent
          value={enabled ? "on" : "off"}
          options={[
            { label: "Off", value: "off" },
            { label: "On", value: "on" },
          ]}
          onChange={(next) => {
            const nextEnabled = next === "on";
            if (controlledEnabled === undefined) setUncontrolledEnabled(nextEnabled);
            onEnabledChange?.(nextEnabled);
          }}
        />
      </div>

      <input type="hidden" name="exerciseTimerEnabled" value={enabled ? "true" : "false"} />
      <input type="hidden" name="exerciseTimerMode" value={defaultMode ?? "count_up"} />
      <input type="hidden" name="exerciseTimerTargetSeconds" value={defaultTargetSeconds === null ? "" : String(defaultTargetSeconds)} />
    </section>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/cn";
import { createHoldRepeat, resolveStepperFontSize } from "@/components/session/holdRepeat";

/**
 * One big value stepper for the workout screen (v6 PR 8, handoff 3.5): a 40 px number between a minus and a plus.
 * A tap steps once; holding the button repeats (420 ms delay, then every 110 ms, holdRepeat.ts). The number is still a
 * text field, so a tap on it types a value with the right keypad. The number shrinks for long values.
 * The step math is the caller's (`step`), so reps and weight keep the rules MeasurementPanelV2 already had.
 */
export function WorkoutValueStepper({
  label,
  unitLabel,
  value,
  onChange,
  step,
  inputMode,
  sanitize,
  name,
  testId,
  className,
}: {
  /** Visible caption, sentence case ("Reps", "Weight"). */
  label: string;
  /** Small unit next to the caption ("lbs"); omit for reps. */
  unitLabel?: string;
  value: string;
  onChange: (next: string) => void;
  /** Next value for a step in `direction`, from the current text. */
  step: (current: string, direction: 1 | -1) => string;
  inputMode: "numeric" | "decimal";
  sanitize: (raw: string) => string;
  name?: string;
  testId: string;
  className?: string;
}) {
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const stepRef = useRef(step);
  stepRef.current = step;

  const apply = useCallback((direction: 1 | -1) => {
    const next = stepRef.current(valueRef.current, direction);
    valueRef.current = next;
    onChangeRef.current(next);
  }, []);

  const repeaters = useMemo(
    () => ({
      down: createHoldRepeat(() => apply(-1)),
      up: createHoldRepeat(() => apply(1)),
    }),
    [apply],
  );
  useEffect(() => () => {
    repeaters.down.stop();
    repeaters.up.stop();
  }, [repeaters]);

  const fontSize = resolveStepperFontSize(value || "0");
  const lower = label.toLowerCase();

  function stepButton(kind: "down" | "up") {
    const direction = kind === "down" ? -1 : 1;
    const repeater = repeaters[kind];
    return (
      <button
        type="button"
        data-stepper-button={kind === "down" ? "decrease" : "increase"}
        aria-label={`${kind === "down" ? "Decrease" : "Increase"} ${lower}`}
        // Pointer drives tap and hold; a keyboard press (click with no pointer, detail 0) steps once.
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          repeater.start();
        }}
        onPointerUp={() => repeater.stop()}
        onPointerCancel={() => repeater.stop()}
        onLostPointerCapture={() => repeater.stop()}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          if (event.detail === 0) apply(direction);
        }}
        className="inline-flex h-14 w-14 shrink-0 touch-none select-none items-center justify-center rounded-full !border !border-[rgb(var(--border-strong)/0.3)] !bg-[rgb(var(--ds-s3-rgb))] text-[26px] font-semibold leading-none !text-[rgb(var(--ds-ink-rgb))] shadow-none transition-transform duration-[var(--ds-dur-1)] ease-[var(--ds-ease-out)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent)/0.5)]"
      >
        <span aria-hidden="true">{kind === "down" ? "\u2212" : "+"}</span>
      </button>
    );
  }

  return (
    <div data-workout-stepper={testId} data-no-swipe="true" className={cn("min-w-0 flex-1", className)}>
      <div className="ds-caption mb-1 flex items-baseline justify-center gap-1 text-[rgb(var(--ds-secondary-rgb))]">
        <span>{label}</span>
        {unitLabel ? <span className="text-[rgb(var(--ds-muted-rgb))]">{unitLabel}</span> : null}
      </div>
      <div className="flex min-w-0 items-center justify-between gap-1.5">
        {stepButton("down")}
        <input
          name={name}
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          aria-label={label}
          data-stepper-input="true"
          data-testid={testId}
          value={value}
          placeholder="0"
          onChange={(event) => onChange(sanitize(event.target.value))}
          style={{ fontSize }}
          className="ds-num w-0 min-w-0 flex-1 !rounded-none !border-0 !bg-transparent !p-0 text-center font-semibold leading-none !text-[rgb(var(--ds-ink-rgb))] shadow-none outline-none placeholder:text-[rgb(var(--ds-muted-rgb))]"
        />
        {stepButton("up")}
      </div>
    </div>
  );
}

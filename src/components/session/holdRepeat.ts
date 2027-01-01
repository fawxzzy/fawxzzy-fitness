/**
 * Hold-to-repeat timing for the workout steppers (v6 PR 8, handoff 3.5): a press steps once at once, and a hold that
 * lasts 420 ms then steps every 110 ms until release. Framework-free with injectable timers so the exact timings are
 * unit-tested; `useHoldRepeat` (the React wrapper) lives in WorkoutValueStepper.tsx.
 */

export const HOLD_REPEAT_DELAY_MS = 420;
export const HOLD_REPEAT_INTERVAL_MS = 110;

export type HoldRepeatTimers = {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  setInterval: (callback: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
};

const defaultTimers: HoldRepeatTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
  clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
};

export function createHoldRepeat(
  onStep: () => void,
  options: { delayMs?: number; intervalMs?: number; timers?: HoldRepeatTimers } = {},
) {
  const delayMs = options.delayMs ?? HOLD_REPEAT_DELAY_MS;
  const intervalMs = options.intervalMs ?? HOLD_REPEAT_INTERVAL_MS;
  const timers = options.timers ?? defaultTimers;
  let delayHandle: unknown = null;
  let intervalHandle: unknown = null;

  function stop() {
    if (delayHandle !== null) {
      timers.clearTimeout(delayHandle);
      delayHandle = null;
    }
    if (intervalHandle !== null) {
      timers.clearInterval(intervalHandle);
      intervalHandle = null;
    }
  }

  function start() {
    // A second press while one is held (multi-touch) restarts cleanly instead of stacking timers.
    stop();
    onStep();
    delayHandle = timers.setTimeout(() => {
      delayHandle = null;
      onStep();
      intervalHandle = timers.setInterval(onStep, intervalMs);
    }, delayMs);
  }

  return { start, stop, isActive: () => delayHandle !== null || intervalHandle !== null };
}

/** Number font size in px: 40 for up to 3 characters, smaller as a long value (a decimal weight) needs the room. */
export function resolveStepperFontSize(text: string): number {
  const length = text.trim().length;
  if (length <= 3) return 40;
  if (length === 4) return 34;
  if (length === 5) return 28;
  return 24;
}

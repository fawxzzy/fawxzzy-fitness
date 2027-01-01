"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/cn";
import {
  REST_TIMER_STEP_SECONDS,
  adjustRestTimer,
  describeDuration,
  formatElapsedClock,
  getRestProgress,
  getRestRemainingSeconds,
  isRestTimerExpired,
  readStoredRestTimer,
  startRestTimer,
  writeStoredRestTimer,
  type RestTimerState,
} from "@/components/session/restTimerModel";

function getSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Rest timer state for one workout (DESIGN #2). Local only: React state mirrored to sessionStorage so a reload keeps
 * the countdown; nothing is saved to the workout. `start()` runs after a set is logged; the timer hides itself a few
 * seconds after it reaches zero. `enabled=false` (workout finished) clears it.
 */
export function useRestTimer(sessionId: string, enabled: boolean) {
  const [state, setState] = useState<RestTimerState | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Restore after mount (sessionStorage is client-only; reading it during render would mismatch the server HTML).
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const stored = readStoredRestTimer(getSessionStorage(), sessionId, Date.now());
    if (stored) {
      setState(stored);
      setNow(Date.now());
    }
  }, [enabled, sessionId]);

  const update = useCallback((next: RestTimerState | null) => {
    setState(next);
    setNow(Date.now());
    writeStoredRestTimer(getSessionStorage(), sessionId, next);
  }, [sessionId]);

  useEffect(() => {
    if (!enabled && state) {
      update(null);
    }
  }, [enabled, state, update]);

  useEffect(() => {
    if (!state) {
      return;
    }
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (isRestTimerExpired(state, current)) {
        update(null);
      }
    };
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [state, update]);

  const start = useCallback(() => {
    if (enabled) {
      update(startRestTimer(Date.now()));
    }
  }, [enabled, update]);
  const adjust = useCallback((delta: number) => {
    setState((current) => {
      const next = adjustRestTimer(current, delta, Date.now());
      writeStoredRestTimer(getSessionStorage(), sessionId, next);
      return next;
    });
    setNow(Date.now());
  }, [sessionId]);
  const skip = useCallback(() => update(null), [update]);

  return { state, now, start, adjust, skip };
}

const restButtonClassName =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full !border !border-[rgb(var(--ds-s4-rgb))] !bg-[rgb(var(--ds-s3-rgb))] px-3 text-[14px] font-semibold leading-none tabular-nums !text-[rgb(var(--ds-ink-rgb))] shadow-none transition-colors hover:!bg-[rgb(var(--ds-s4-rgb))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--ds-accent-text-rgb)/0.6)] motion-reduce:transition-none";

const RING_SIZE = 56;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * The rest card above the dock (v6 PR 8, handoff 3.5): a 56px countdown ring, the big timer, -15 / +15 and Skip, with
 * room underneath for the "How was it?" row (`children`). Non-blocking (the page scrolls and logs underneath). At zero
 * it reads "Rest done" (announced politely once) and hides itself shortly after. The data-rest-timer* hooks are kept.
 */
export function RestTimer({
  state,
  now,
  onAdjust,
  onSkip,
  children,
}: {
  state: RestTimerState;
  now: number;
  onAdjust: (deltaSeconds: number) => void;
  onSkip: () => void;
  children?: ReactNode;
}) {
  const remaining = getRestRemainingSeconds(state, now);
  const done = remaining <= 0;
  const progress = getRestProgress(state, now);
  // v6 PR 11: a buzz when the rest ends while this card is showing (a timer restored already done stays quiet).
  const wasDoneRef = useRef(done);
  useEffect(() => {
    if (done && !wasDoneRef.current) {
      haptic("ok");
    }
    wasDoneRef.current = done;
  }, [done]);

  return (
    <div
      data-rest-timer={done ? "done" : "running"}
      className={cn(
        "relative grid w-full min-w-0 gap-2 overflow-hidden rounded-[var(--ds-radius-card)] !border p-2.5",
        done
          ? "border-[rgb(var(--ds-accent-text-rgb)/0.55)] bg-[rgb(var(--ds-accent-text-rgb)/0.14)]"
          : "border-[rgb(var(--ds-s4-rgb))] bg-[rgb(var(--ds-s2-rgb))]",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <svg
          aria-hidden="true"
          data-rest-timer-ring="true"
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          className="shrink-0 -rotate-90"
        >
          <circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={RING_RADIUS} fill="none" strokeWidth={RING_STROKE} className="stroke-[rgb(var(--ds-s4-rgb))]" />
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            className="stroke-[rgb(var(--ds-accent-text-rgb))] transition-[stroke-dashoffset] duration-500 ease-linear motion-reduce:transition-none"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={RING_CIRCUMFERENCE * (1 - (done ? 1 : progress))}
          />
        </svg>
        <div
          role="timer"
          aria-label={done ? "Rest done" : `Rest, ${describeDuration(remaining, true)} left`}
          className="flex min-w-0 flex-1 flex-col"
        >
          <span className="ds-callout text-[rgb(var(--ds-secondary-rgb))]">Rest</span>
          <span className="truncate text-[28px] font-bold leading-8 tabular-nums text-[rgb(var(--ds-ink-rgb))]">
            {done ? "Done" : formatElapsedClock(remaining)}
          </span>
        </div>
        <span className="sr-only" aria-live="polite">{done ? "Rest done." : ""}</span>
        {done ? null : (
          <button type="button" className={restButtonClassName} aria-label={`${REST_TIMER_STEP_SECONDS} seconds less rest`} data-rest-timer-adjust="-15" onClick={() => onAdjust(-REST_TIMER_STEP_SECONDS)}>
            −{REST_TIMER_STEP_SECONDS}
          </button>
        )}
        <button type="button" className={restButtonClassName} aria-label={`${REST_TIMER_STEP_SECONDS} seconds more rest`} data-rest-timer-adjust="15" onClick={() => onAdjust(REST_TIMER_STEP_SECONDS)}>
          +{REST_TIMER_STEP_SECONDS}
        </button>
        <button type="button" className={cn(restButtonClassName, "px-3.5")} data-rest-timer-skip="true" onClick={onSkip}>
          {done ? "Close" : "Skip"}
        </button>
      </div>
      {children}
    </div>
  );
}

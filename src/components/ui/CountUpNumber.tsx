"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/** Count-up length: the design system's long duration (`--ds-dur-3`, 380 ms). */
export const COUNT_UP_DURATION_SECONDS = 0.38;

/** Value shown at `progress` (0 to 1) of a count from `from` to `to`, eased out, whole numbers only. */
export function getCountUpValue(from: number, to: number, progress: number) {
  const clamped = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - clamped) ** 3;
  return Math.round(from + (to - from) * eased);
}

// `useLayoutEffect` warns during server rendering; the server never animates, so fall back to the plain effect there.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A whole number that counts up to its value (v6 PR 7: the exercises, sets and minutes on Today's day block).
 *
 * - The server and the first paint show the final value, so the number is right without JavaScript and never empty.
 * - On mount it counts from 0; when the value changes (a different day is previewed) it counts from what was shown.
 * - Reduced motion (the `prefers-reduced-motion` setting) turns the count off: the value is simply set, no frames.
 * - Tabular figures and a fixed width for the widest value keep the layout still while the digits change (layout shift
 *   is measured by the emulation harness).
 * - The number is written straight into the text node (no React state per frame), so 20 frames cost no re-renders.
 */
export function CountUpNumber({
  value,
  className,
  format = String,
  "data-testid": testId,
}: {
  value: number;
  className?: string;
  /** How a whole number is written (default plain digits; the done screen passes thousands separators). */
  format?: (value: number) => string;
  "data-testid"?: string;
}) {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const shownRef = useRef<number | null>(null);
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;

  useIsomorphicLayoutEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }
    const from = shownRef.current ?? 0;
    const setText = (next: number) => {
      shownRef.current = next;
      // Write into React's own text node (not `textContent`, which would swap it for a node React does not know).
      if (node.firstChild) {
        node.firstChild.nodeValue = format(next);
      } else {
        node.textContent = format(next);
      }
    };

    if (reduceMotion || from === safeValue) {
      setText(safeValue);
      return;
    }

    setText(from);
    const controls = animate(0, 1, {
      duration: COUNT_UP_DURATION_SECONDS,
      ease: "linear",
      onUpdate: (progress) => setText(getCountUpValue(from, safeValue, progress)),
      onComplete: () => setText(safeValue),
    });
    return () => {
      controls.stop();
      setText(safeValue);
    };
    // `format` is a stable module-level function at every call site; it is not a dependency on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion, safeValue]);

  return (
    <span
      ref={ref}
      data-count-up={safeValue}
      data-testid={testId}
      className={cn("inline-block min-w-[2ch] tabular-nums", className)}
    >
      {format(safeValue)}
    </span>
  );
}

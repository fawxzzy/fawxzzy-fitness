"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { getEnterMotion, type ScreenTransitionKind } from "@/lib/screen-depth";

// The out ease of dsMotion.ease.out (src/styles/tokens.ts), as the four numbers `motion` wants.
const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

/**
 * Wraps one screen (or one step of a flow) so it enters with the motion for `kind` (src/lib/screen-depth.ts). `kind` is
 * read once, on mount: the parent keys this component by the screen, so a new screen is a new instance. Under
 * `prefers-reduced-motion`, and for the first screen of a visit (`none`), the content simply appears.
 */
export function ScreenTransition({
  kind,
  children,
  className,
  onEntered,
  ...rest
}: {
  kind: ScreenTransitionKind;
  children: ReactNode;
  className?: string;
  /** Called once after mount, for the parent to remember where the person is. */
  onEntered?: () => void;
} & { [key: `data-${string}`]: string | undefined }) {
  const reduced = Boolean(useReducedMotion());
  // Frozen at mount: a later render (the remembered depth has moved on by then) must not restart or change the entry.
  const mountedKind = useRef(kind).current;
  const enter = getEnterMotion(mountedKind, reduced);

  useEffect(() => {
    onEntered?.();
    // Runs once per mounted screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <motion.div
      className={className}
      initial={enter.initial}
      animate={enter.animate}
      transition={{ duration: enter.durationSeconds, ease: EASE_OUT }}
      data-screen-transition={mountedKind}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

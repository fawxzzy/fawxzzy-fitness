"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { getListRiseMotion } from "@/lib/list-stagger";

// The out ease of dsMotion.ease.out (src/styles/tokens.ts), as the four numbers `motion` wants.
const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

/**
 * One list row (`<li>`) that rises in when the list opens (v6 PR 11): 8 px up and a fade, each row 45 ms after the one
 * before it (capped, see src/lib/list-stagger.ts). Enter only, on mount: a row added later rises in alone, a row that
 * stays never replays. Under `prefers-reduced-motion` the row just appears. Only opacity and a transform change, so the
 * layout never shifts.
 */
export function RiseIn({
  index,
  children,
  className,
  ...rest
}: {
  index: number;
  children?: ReactNode;
  className?: string;
} & { [key: `data-${string}`]: string | undefined }) {
  const reduced = Boolean(useReducedMotion());
  const enter = getListRiseMotion(index, reduced);
  return (
    <motion.li
      className={className}
      initial={enter.initial}
      animate={enter.animate}
      transition={{ duration: enter.durationSeconds, delay: enter.delaySeconds, ease: EASE_OUT }}
      data-rise-in={reduced ? "none" : "true"}
      {...rest}
    >
      {children}
    </motion.li>
  );
}

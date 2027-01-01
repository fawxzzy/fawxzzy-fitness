"use client";

import { useEffect } from "react";
import { haptic, resolveHapticForTarget } from "@/lib/haptics";

/**
 * Plays the tap haptics (src/lib/haptics.ts `HAPTIC_TAP_TARGETS`) from one delegated click listener, so no control
 * needs its own call. Draws nothing. A disabled control never fires a click, so it never buzzes.
 */
export function HapticsHost() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const name = resolveHapticForTarget(target);
      if (name) {
        haptic(name);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}

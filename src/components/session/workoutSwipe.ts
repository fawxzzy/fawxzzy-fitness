/**
 * Swipe between exercises (v6 PR 8, handoff 3.5). Pure decision logic for the touch handlers in SessionExerciseFocus:
 * a swipe left opens the NEXT exercise, a swipe right the PREVIOUS one, skipped exercises are passed over, and a drag
 * that is mostly vertical (scrolling) or too short never counts.
 */
export type SwipeDirection = "next" | "previous";

export const SWIPE_MIN_DISTANCE_PX = 56;
/** The drag must be at least this many times wider than tall, so scrolling the page never flips exercises. */
export const SWIPE_HORIZONTAL_DOMINANCE = 1.6;
export const SWIPE_MAX_DURATION_MS = 700;

export function resolveSwipe(input: { dx: number; dy: number; durationMs: number }): SwipeDirection | null {
  const { dx, dy, durationMs } = input;
  if (![dx, dy, durationMs].every(Number.isFinite)) return null;
  if (durationMs > SWIPE_MAX_DURATION_MS) return null;
  const horizontal = Math.abs(dx);
  if (horizontal < SWIPE_MIN_DISTANCE_PX) return null;
  if (horizontal < Math.abs(dy) * SWIPE_HORIZONTAL_DOMINANCE) return null;
  // Finger moves left (dx < 0) = the next page slides in from the right.
  return dx < 0 ? "next" : "previous";
}

export type SwipeTargetItem = { id: string; isSkipped: boolean };

/** The exercise a swipe lands on, or null at either end of the list (no wrap) or when nothing is open. */
export function resolveSwipeTarget(
  items: readonly SwipeTargetItem[],
  currentId: string | null,
  direction: SwipeDirection,
): string | null {
  if (!currentId) return null;
  const start = items.findIndex((item) => item.id === currentId);
  if (start < 0) return null;
  const step = direction === "next" ? 1 : -1;
  for (let index = start + step; index >= 0 && index < items.length; index += step) {
    if (!items[index].isSkipped) return items[index].id;
  }
  return null;
}

/** True when a touch began on something that owns horizontal drags or typing (fields, sliders, opted-out areas). */
export function isSwipeIgnoredTarget(target: EventTarget | null): boolean {
  const element = target as { closest?: (selector: string) => Element | null } | null;
  if (!element || typeof element.closest !== "function") return false;
  return element.closest('input, textarea, select, [role="slider"], [data-no-swipe]') !== null;
}

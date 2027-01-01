/** Gap between two list rows rising in (v6 PR 11: "lists rise in with 45 ms stagger"). */
export const LIST_RISE_STAGGER_MS = 45;

/** Rows past this index rise in together with it, so a long list never waits more than ~360 ms for its last row. */
export const LIST_RISE_MAX_STAGGER_INDEX = 8;

/** How far a row travels up while it rises in, in pixels. Transform only, so it cannot shift the layout. */
export const LIST_RISE_OFFSET_PX = 8;

/** Rise-in duration: the design system's short-to-medium step (`--ds-dur-2`, 240 ms). */
export const LIST_RISE_DURATION_SECONDS = 0.24;

/** Delay in seconds before row `index` (0 based) starts rising. Capped; negative or non-finite indexes count as 0. */
export function getListRiseDelaySeconds(index: number): number {
  const safe = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return (Math.min(safe, LIST_RISE_MAX_STAGGER_INDEX) * LIST_RISE_STAGGER_MS) / 1000;
}

/**
 * The enter motion for row `index`. Under reduced motion the row simply appears: no offset, no fade, no delay, no
 * duration (the same shape `getEnterMotion` returns for screens).
 */
export function getListRiseMotion(index: number, reduced: boolean) {
  if (reduced) {
    return { initial: false as const, animate: { opacity: 1, y: 0 }, delaySeconds: 0, durationSeconds: 0 };
  }
  return {
    initial: { opacity: 0, y: LIST_RISE_OFFSET_PX },
    animate: { opacity: 1, y: 0 },
    delaySeconds: getListRiseDelaySeconds(index),
    durationSeconds: LIST_RISE_DURATION_SECONDS,
  };
}

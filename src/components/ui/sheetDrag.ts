/** A sheet dragged down farther than this (CSS px) closes on release (v6 build handoff PR 11). Exactly 90 stays open. */
export const SHEET_DRAG_CLOSE_PX = 90;

export function shouldCloseSheetOnDrag(offsetY: number): boolean {
  return Number.isFinite(offsetY) && offsetY > SHEET_DRAG_CLOSE_PX;
}

/** The sheet's spring (stiffness, damping) on the way up: a little overshoot, settled in about the 240 ms screen step. */
export const SHEET_SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;

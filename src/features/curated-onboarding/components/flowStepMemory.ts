import { getStepTransitionKind, type ScreenTransitionKind } from "@/lib/screen-depth";

/**
 * Where the person was in the setup questions, so the next question slides the right way (handoff PR 11: inside the
 * questions the direction follows the index). `null` = no question has been shown in this tab yet, so the first paint
 * (a reload, or the server render) does not animate. The start screen writes -1 (everything is ahead of it) and the
 * checkpoint writes a large number (everything is behind it).
 */
let lastPosition: number | null = null;

export const FLOW_POSITION_START = -1;
export const FLOW_POSITION_CHECKPOINT = 100000;

export function rememberFlowPosition(position: number | null): void {
  lastPosition = position;
}

export function flowStepKind(position: number): ScreenTransitionKind {
  return getStepTransitionKind(lastPosition, position);
}

/** The position of a question: its place in the visible list, optional questions after all core ones. */
export function flowQuestionPosition(phase: "core" | "optional", indexInPhase: number): number {
  return (phase === "optional" ? 1000 : 0) + Math.max(indexInPhase, 0);
}

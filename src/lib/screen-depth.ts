/**
 * Screen depth and the motion between screens (v6 build handoff PR 11, section 4.5).
 *
 * Every screen has a depth: welcome 0, questions 1, building 2, reveal 3, main screens 4, editors and the workout 5,
 * library and the done screen 6, custom exercise 7. Going deeper slides the new screen in from the right, going back
 * slides it in from the left, and moving between two main screens cross-fades. Next.js cannot hold the old page
 * on screen while the new one enters, so only the entering screen moves; this module is pure so the rule is tested.
 */
export const SCREEN_DEPTH = {
  welcome: 0,
  questions: 1,
  building: 2,
  reveal: 3,
  main: 4,
  editor: 5,
  library: 6,
  custom: 7,
} as const;

export type ScreenTransitionKind = "none" | "forward" | "back" | "fade";

const MAIN_SCREEN_PATHS = new Set(["/today", "/history", "/routines", "/settings", "/account", "/progression-review"]);

/** The depth for a URL path. Unknown paths count as main screens so they cross-fade instead of sliding. */
export function getScreenDepth(pathname: string | null | undefined): number {
  const path = (pathname ?? "/").split("?")[0]?.replace(/\/+$/u, "") || "/";
  if (path === "/" || path === "/welcome" || path === "/login" || path === "/signup" || path === "/forgot-password" || path === "/reset-password") {
    return SCREEN_DEPTH.welcome;
  }
  if (path === "/curated-onboarding") {
    return SCREEN_DEPTH.questions;
  }
  if (MAIN_SCREEN_PATHS.has(path)) {
    return SCREEN_DEPTH.main;
  }
  // Add-exercise is the library; the exercise page, the History detail and the history sub-lists are read-only detail.
  if (/\/add-exercise$/u.test(path) || path.startsWith("/exercises/")) {
    return SCREEN_DEPTH.library;
  }
  if (/^\/history\/[^/]+$/u.test(path) && !["/history/exercises", "/history/progression"].includes(path)) {
    return SCREEN_DEPTH.library;
  }
  if (path.startsWith("/session/") || path.startsWith("/routines/")) {
    return SCREEN_DEPTH.editor;
  }
  if (path.startsWith("/history/")) {
    return SCREEN_DEPTH.editor;
  }
  return SCREEN_DEPTH.main;
}

/** How a screen at `to` enters when the person was on a screen at `from` (null = first screen of the visit). */
export function getTransitionKind(from: number | null, to: number): ScreenTransitionKind {
  if (from === null || from === to) {
    return from === null ? "none" : "fade";
  }
  return to > from ? "forward" : "back";
}

/** Same rule for a numbered step inside one screen (the questions): the direction follows the index. */
export function getStepTransitionKind(fromIndex: number | null, toIndex: number): ScreenTransitionKind {
  if (fromIndex === null) {
    return "none";
  }
  if (toIndex === fromIndex) {
    return "none";
  }
  return toIndex > fromIndex ? "forward" : "back";
}

/** Horizontal travel of an entering screen, in px. */
export const SCREEN_SLIDE_PX = 28;

export interface ScreenEnterMotion {
  initial: { x: number; opacity: number } | false;
  animate: { x: number; opacity: number };
  durationSeconds: number;
}

/** The enter animation for a transition; `initial: false` means render in place with no animation. */
export function getEnterMotion(kind: ScreenTransitionKind, reducedMotion: boolean): ScreenEnterMotion {
  const rest = { x: 0, opacity: 1 };
  if (reducedMotion || kind === "none") {
    return { initial: false, animate: rest, durationSeconds: 0 };
  }
  if (kind === "fade") {
    return { initial: { x: 0, opacity: 0 }, animate: rest, durationSeconds: 0.24 };
  }
  return { initial: { x: kind === "forward" ? SCREEN_SLIDE_PX : -SCREEN_SLIDE_PX, opacity: 0 }, animate: rest, durationSeconds: 0.24 };
}

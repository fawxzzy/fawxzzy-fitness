import type { SessionCopilotFeedbackSignal } from "@/lib/session-copilot-feedback";
import type { SetFeel, SetFlag } from "@/components/session/setListRows";

/**
 * Rolls the per-set "How was it?" answers of one exercise up into the exercise-level feedback signal that the
 * progression code already reads (v6 PR 8). Pure.
 *
 * Order: a Pain flag on any set wins, then a Form flag, then the feel majority. Hard wins a tie with Easy (the cautious
 * reading). Good-only or mixed answers are "completed_as_planned". Nothing answered returns null (no roll-up, so the
 * normal post-exercise prompt still asks).
 */
export function rollUpSetFeel(
  feels: readonly SetFeel[],
  flags: readonly SetFlag[] = [],
): SessionCopilotFeedbackSignal | null {
  if (flags.includes("pain")) return "pain_flag";
  if (flags.includes("form")) return "form_breakdown";
  if (feels.length === 0) return null;
  const hard = feels.filter((feel) => feel === "hard").length;
  const easy = feels.filter((feel) => feel === "easy").length;
  if (hard > 0 && hard * 2 >= feels.length) return "too_hard";
  if (easy > 0 && easy * 2 >= feels.length) return "too_easy";
  return "completed_as_planned";
}

import { CURATED_FORM_STEP_ORDER, CURATED_STEP_ORDER } from "./constants.ts";
import {
  CURATED_INTAKE_SECTIONS,
  formatCuratedResponse,
  getCuratedQuestion,
  getMissingRequiredQuestionIds,
  hasCuratedQuestionResponse,
  isCuratedQuestionVisible,
} from "./questionnaire.ts";
import { CURATED_CORE_QUESTION_IDS } from "./step-registry.ts";
import type {
  CuratedIntakeResponses,
  CuratedOnboardingData,
  CuratedOnboardingDraft,
  CuratedOnboardingState,
  CuratedStepId,
} from "./types.ts";

export type CuratedRoutineMenuOption = {
  href: string;
  label: "Build for me" | "Resume build";
};

export function getCuratedStepIndex(stepId: CuratedStepId) {
  return Math.max(CURATED_STEP_ORDER.indexOf(stepId), 0);
}

export function getCuratedProgressValue(stepId: CuratedStepId) {
  if (stepId === "generation-handoff") return 100;
  const formIndex = Math.max(CURATED_FORM_STEP_ORDER.indexOf(stepId), 0);
  return Math.round(((formIndex + 1) / CURATED_FORM_STEP_ORDER.length) * 100);
}

export function canGoBackCuratedStep(stepId: CuratedStepId) {
  return getCuratedStepIndex(stepId) > 0 && stepId !== "generation-handoff";
}

export function resolveCuratedRoutineMenuOption(args: {
  enabled: boolean;
  savedDraftId: string | null;
}): CuratedRoutineMenuOption | null {
  if (!args.enabled) return null;

  const savedDraftId = args.savedDraftId?.trim();
  if (!savedDraftId) {
    return {
      href: "/curated-onboarding",
      label: "Build for me",
    };
  }

  return {
    href: `/curated-onboarding?draft=${encodeURIComponent(savedDraftId)}`,
    label: "Resume build",
  };
}

/**
 * Core questions (the short path) that are visible and still unanswered. The registry names them per step; the
 * safety questions (pain, warning signs, acknowledgment, age) are core, so they gate both paths.
 */
export function getMissingCoreQuestionIds(responses: CuratedIntakeResponses) {
  return CURATED_CORE_QUESTION_IDS.filter((id) => {
    const question = getCuratedQuestion(id);
    // `required` keeps this as strict as the questionnaire was: an optional follow-up such as the joint list
    // (painDetails) is asked by the flow screen but never blocks the server, exactly as before.
    return Boolean(
      question
      && question.required
      && isCuratedQuestionVisible(question, responses)
      && !hasCuratedQuestionResponse(question, responses),
    );
  });
}

/**
 * Ready once every core question is answered and the engine inputs derived from them exist. Optional questions
 * (style, schedule days, lifts, food, ...) never block: the engine has defaults for each. Used by the UI and,
 * unchanged, by the server compile step, so the two can never disagree.
 */
export function isCuratedOnboardingReadyForHandoff(data: CuratedOnboardingData) {
  return Boolean(
    getMissingCoreQuestionIds(data.intakeResponses).length === 0
    && data.trainingGoal
    && data.experience
    && data.equipment.length > 0
    && data.daysPerWeek
    && data.sessionLengthMinutes,
  );
}

/** True when the short path was used to finish the questions, so Settings can offer "Answer the rest of the questions". */
export function usedCuratedShortPath(state: Pick<CuratedOnboardingState, "flow" | "draft" | "lifecycle">) {
  if (state.flow?.depth !== "core") return false;
  return state.draft.stepId === "review"
    || state.draft.stepId === "generation-handoff"
    || state.lifecycle.intakeStatus === "completed";
}

export function hasCuratedOnboardingProgress(draft: CuratedOnboardingDraft) {
  if (getCuratedStepIndex(draft.stepId) > 0) return true;

  const { data } = draft;
  return Boolean(
    Object.values(data.intakeResponses).some((value) =>
      value === true
      || (typeof value === "string" && value.trim().length > 0)
      || (Array.isArray(value) && value.length > 0),
    )
    || data.trainingGoal
    || data.experience
    || data.daysPerWeek
    || data.sessionLengthMinutes
    || data.equipment.length > 0
    || data.preferredStyle
    || data.cardioPreference
    || data.limitations?.trim()
    || data.exerciseLikes.length > 0
    || data.exerciseDislikes.length > 0
    || data.targetAreas.length > 0,
  );
}

export function canAdvanceCuratedStep(stepId: CuratedStepId, data: CuratedOnboardingData) {
  if (stepId === "generation-handoff") return true;
  if (stepId === "review") return isCuratedOnboardingReadyForHandoff(data);
  return true;
}

export function canAccessCuratedStep(stepId: CuratedStepId, _data: CuratedOnboardingData) {
  return stepId !== "generation-handoff";
}

export function getCuratedReviewSections(data: CuratedOnboardingDraft["data"]) {
  return CURATED_INTAKE_SECTIONS.map((section) => ({
    stepId: section.stepId,
    title: section.title,
    complete: getMissingRequiredQuestionIds(section.stepId, data.intakeResponses).length === 0,
    answers: section.questions
      .filter((question) => isCuratedQuestionVisible(question, data.intakeResponses))
      .map((question) => ({
        id: question.id,
        label: question.label,
        value: formatCuratedResponse(question, data.intakeResponses),
        incomplete: Boolean(
          question.required
          && !hasCuratedQuestionResponse(question, data.intakeResponses)
        ),
      })),
  }));
}

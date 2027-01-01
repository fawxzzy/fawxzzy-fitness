export type CuratedStepId =
  | "intro"
  | "goals"
  | "experience"
  | "equipment"
  | "schedule"
  | "preferences"
  | "constraints"
  | "nutrition"
  | "delivery"
  | "review"
  | "generation-handoff";

export type TrainingGoal = "build-muscle" | "get-leaner" | "get-stronger" | "general-fitness";
export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type EquipmentAccess = "full-gym" | "barbell" | "dumbbells" | "machines" | "bands" | "bodyweight";
export type PreferredStyle = "full-body" | "upper-lower" | "push-pull-legs" | "hybrid";
export type CardioPreference = "minimal" | "balanced" | "focus";
export type CuratedIntakeStatus = "draft" | "completed";
export type CuratedGenerationStatus = "idle" | "not-implemented" | "queued" | "ready" | "failed";
export type CuratedIntakeResponse = string | string[] | boolean;
export type CuratedIntakeResponses = Record<string, CuratedIntakeResponse>;

export type CuratedQuestionType = "short-text" | "long-text" | "single" | "multi" | "acknowledgment";

export interface CuratedQuestionOption {
  value: string;
  label: string;
}

export interface CuratedQuestionDefinition {
  id: string;
  label: string;
  type: CuratedQuestionType;
  required?: boolean;
  options?: readonly CuratedQuestionOption[];
  allowOther?: boolean;
  placeholder?: string;
  readOnly?: boolean;
  visibleWhen?: {
    questionId: string;
    values: readonly string[];
  };
}

export interface CuratedSectionNotice {
  afterQuestionId: string;
  title: string;
  body: string;
  tone: "warning" | "danger";
}

export interface CuratedIntakeSection {
  stepId: Exclude<CuratedStepId, "review" | "generation-handoff">;
  title: string;
  description?: string;
  questions: readonly CuratedQuestionDefinition[];
  notices?: readonly CuratedSectionNotice[];
}

export interface CuratedOnboardingData {
  intakeResponses: CuratedIntakeResponses;
  trainingGoal?: TrainingGoal | null;
  experience?: ExperienceLevel | null;
  daysPerWeek?: number | null;
  sessionLengthMinutes?: number | null;
  equipment: EquipmentAccess[];
  /** Equipment the member asked not to use, derived from the free-text `equipmentAvoid` answer. */
  avoidedEquipment?: EquipmentAccess[];
  preferredStyle?: PreferredStyle | null;
  cardioPreference?: CardioPreference | null;
  limitations?: string;
  exerciseLikes: string[];
  exerciseDislikes: string[];
  targetAreas: string[];
}

export interface CuratedOnboardingDraft {
  version: 3;
  draftId: string;
  stepId: CuratedStepId;
  updatedAt: string;
  data: CuratedOnboardingData;
}

export interface CuratedOnboardingLifecycleState {
  intakeStatus: CuratedIntakeStatus;
  generationStatus: CuratedGenerationStatus;
  planId: string | null;
  completedAt: string | null;
}

/** How many questions the person chose to answer: the short path (core) or everything (full). */
export type CuratedFlowDepth = "core" | "full";

/**
 * Where the one-question-per-screen flow is. Absent until the person presses Start on the start screen.
 * `questionId: null` means the checkpoint / "Check your answers" screen (draft.stepId is `review`).
 */
export interface CuratedFlowState {
  depth: CuratedFlowDepth;
  questionId: string | null;
  /** The "Pounds or kilos?" answer. Kept here because the questionnaire has no units question (Settings > Units writes the profile). */
  weightUnit?: "lb" | "kg";
}

export interface CuratedOnboardingState {
  draft: CuratedOnboardingDraft;
  lifecycle: CuratedOnboardingLifecycleState;
  message: string | null;
  flow?: CuratedFlowState;
}

export interface CuratedOnboardingGateState {
  hasCompletedCuratedIntake: boolean;
  hasSeenInitialExperience: boolean;
  savedCuratedDraftId: string | null;
  intakeStatus: CuratedIntakeStatus;
  generationStatus: CuratedGenerationStatus;
}

import { CURATED_STEP_ORDER } from "./constants.ts";
import type { CuratedStepId } from "./types.ts";

export interface CuratedStepDefinition {
  id: CuratedStepId;
  eyebrow: string;
  title: string;
  body: string;
  nextLabel: string;
  /**
   * Core questions: the short path asks only these (goal, experience, days, length, equipment, pain, warning signs).
   * Every other question in the step's section is optional and only asked on the full path.
   * The safety questions are core, so the warning-signs check is required on both paths.
   */
  coreQuestionIds: readonly string[];
}

export const CURATED_STEP_REGISTRY: CuratedStepDefinition[] = [
  {
    id: "intro",
    eyebrow: "Your Details",
    title: "Custom Workout Setup Intake",
    body: "Start with the same identity and consent details used by the canonical setup form.",
    nextLabel: "Next",
    coreQuestionIds: ["under18", "guardianPermission"],
  },
  {
    id: "goals",
    eyebrow: "Main Goal",
    title: "Main Goal",
    body: "Capture the complete goal, target-area, and current-struggle picture.",
    nextLabel: "Next",
    coreQuestionIds: ["mainGoals", "primaryGoal"],
  },
  {
    id: "experience",
    eyebrow: "Background",
    title: "Body + Training Background",
    body: "Record the baseline the routine and progression rules need to respect.",
    nextLabel: "Next",
    coreQuestionIds: ["trainingExperience"],
  },
  {
    id: "equipment",
    eyebrow: "Equipment",
    title: "Equipment Access",
    body: "Record where you train, everything available, and anything you do not want used.",
    nextLabel: "Next",
    coreQuestionIds: ["trainingLocations", "availableEquipment"],
  },
  {
    id: "schedule",
    eyebrow: "Schedule",
    title: "Schedule + Lifestyle",
    body: "Capture realistic availability, preferred days, activity, and recovery context.",
    nextLabel: "Next",
    coreQuestionIds: ["trainingDaysPerWeek", "workoutLength"],
  },
  {
    id: "preferences",
    eyebrow: "Preferences",
    title: "Exercise Preferences",
    body: "Capture what you enjoy, avoid, want to improve, and how the routine should feel.",
    nextLabel: "Next",
    coreQuestionIds: [],
  },
  {
    id: "constraints",
    eyebrow: "Safety",
    title: "Complications / Injuries / Things To Plan Around",
    body: "Record limitations, warning symptoms, professional restrictions, and safety acknowledgments.",
    nextLabel: "Next",
    coreQuestionIds: ["hasPainOrLimitations", "painDetails", "warningSymptoms", "safetyAcknowledgment"],
  },
  {
    id: "nutrition",
    eyebrow: "Nutrition",
    title: "Nutrition Basics",
    body: "Capture current habits and the nutrition support that should accompany the routine.",
    nextLabel: "Next",
    coreQuestionIds: [],
  },
  {
    id: "delivery",
    eyebrow: "Delivery",
    title: "Accountability + Delivery",
    body: "Set routine detail, delivery, follow-up, feedback, and final acknowledgments.",
    nextLabel: "Review",
    coreQuestionIds: [],
  },
  {
    id: "review",
    eyebrow: "Review",
    title: "Review the saved intake",
    body: "Confirm every answer before the curated engine builds an editable routine draft.",
    nextLabel: "Generate routine",
    coreQuestionIds: [],
  },
  {
    id: "generation-handoff",
    eyebrow: "Generated Routine",
    title: "Review your curated routine",
    body: "Review the generated routine, then open it as a normal editable routine draft before publishing.",
    nextLabel: "Create editable draft",
    coreQuestionIds: [],
  },
];

const STEP_REGISTRY_BY_ID = new Map(CURATED_STEP_REGISTRY.map((step) => [step.id, step]));

export function getCuratedStepDefinition(stepId: CuratedStepId) {
  return STEP_REGISTRY_BY_ID.get(stepId) ?? CURATED_STEP_REGISTRY[0];
}

export const CURATED_CORE_QUESTION_IDS: readonly string[] = CURATED_STEP_REGISTRY.flatMap((step) => step.coreQuestionIds);

export { CURATED_STEP_ORDER };

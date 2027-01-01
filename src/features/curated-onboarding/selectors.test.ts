import assert from "node:assert/strict";
import test from "node:test";

import { EMPTY_CURATED_ONBOARDING_DATA } from "./constants.ts";
import {
  createCuratedParityFixture,
  deriveCuratedEngineData,
} from "./questionnaire.ts";
import { createCuratedOnboardingDraft, createCuratedOnboardingState } from "./fixtures.ts";
import {
  canAccessCuratedStep,
  getMissingCoreQuestionIds,
  isCuratedOnboardingReadyForHandoff,
  resolveCuratedRoutineMenuOption,
  usedCuratedShortPath,
} from "./selectors.ts";

test("curated routine menu stays hidden while its feature is disabled", () => {
  assert.equal(resolveCuratedRoutineMenuOption({
    enabled: false,
    savedDraftId: "curated-primary",
  }), null);
});

test("curated routine menu starts or resumes the canonical flow", () => {
  assert.deepEqual(resolveCuratedRoutineMenuOption({
    enabled: true,
    savedDraftId: null,
  }), {
    href: "/curated-onboarding",
    label: "Build for me",
  });

  assert.deepEqual(resolveCuratedRoutineMenuOption({
    enabled: true,
    savedDraftId: " curated-primary ",
  }), {
    href: "/curated-onboarding?draft=curated-primary",
    label: "Resume build",
  });
});

test("curated step access permits free page and review navigation before completion", () => {
  assert.equal(canAccessCuratedStep("intro", EMPTY_CURATED_ONBOARDING_DATA), true);
  assert.equal(canAccessCuratedStep("goals", EMPTY_CURATED_ONBOARDING_DATA), true);
  assert.equal(canAccessCuratedStep("experience", EMPTY_CURATED_ONBOARDING_DATA), true);
  assert.equal(canAccessCuratedStep("review", EMPTY_CURATED_ONBOARDING_DATA), true);
  assert.equal(canAccessCuratedStep("generation-handoff", EMPTY_CURATED_ONBOARDING_DATA), false);
});

test("curated step access permits completed intake edits but never jumps directly to generation", () => {
  const intakeResponses = createCuratedParityFixture("standard");
  const completedIntake = {
    ...EMPTY_CURATED_ONBOARDING_DATA,
    ...deriveCuratedEngineData(intakeResponses),
    intakeResponses,
  };

  assert.equal(canAccessCuratedStep("review", completedIntake), true);
  assert.equal(canAccessCuratedStep("generation-handoff", completedIntake), false);
});

test("readiness needs every core answer and no longer needs the optional style answers", () => {
  const responses = { ...createCuratedParityFixture("standard") };
  // The short path never asks plan style, cardio, food or lifts: drop them and the intake is still ready.
  for (const id of ["planStyle", "equipmentPreference", "exerciseEnjoy", "movementsToImprove", "nutritionDirection", "nutritionHelp", "planDetail", "mainLiftNumbers", "topThreeGoals"]) {
    delete responses[id];
  }
  const data = { ...EMPTY_CURATED_ONBOARDING_DATA, ...deriveCuratedEngineData(responses), intakeResponses: responses };
  assert.deepEqual(getMissingCoreQuestionIds(responses), []);
  assert.equal(isCuratedOnboardingReadyForHandoff(data), true);

  // Each core answer is individually load-bearing.
  for (const id of ["under18", "mainGoals", "primaryGoal", "trainingExperience", "trainingLocations", "availableEquipment", "trainingDaysPerWeek", "workoutLength", "hasPainOrLimitations", "warningSymptoms", "safetyAcknowledgment"]) {
    const broken = { ...responses };
    delete broken[id];
    assert.deepEqual(getMissingCoreQuestionIds(broken), [id], id);
    assert.equal(
      isCuratedOnboardingReadyForHandoff({ ...EMPTY_CURATED_ONBOARDING_DATA, ...deriveCuratedEngineData(broken), intakeResponses: broken }),
      false,
      id,
    );
  }
});

test("the short path is reported only for a core-depth flow that reached the checkpoint or finished", () => {
  const state = createCuratedOnboardingState({ draft: createCuratedOnboardingDraft({ stepId: "review" }) });
  assert.equal(usedCuratedShortPath(state), false);
  assert.equal(usedCuratedShortPath({ ...state, flow: { depth: "core", questionId: null } }), true);
  assert.equal(usedCuratedShortPath({ ...state, flow: { depth: "full", questionId: null } }), false);
  const midway = createCuratedOnboardingState({ draft: createCuratedOnboardingDraft({ stepId: "schedule" }), flow: { depth: "core", questionId: "days" } });
  assert.equal(usedCuratedShortPath(midway), false);
});

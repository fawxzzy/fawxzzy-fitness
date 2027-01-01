import test from "node:test";
import assert from "node:assert/strict";

import { createCuratedOnboardingDraft, createCuratedOnboardingState } from "./fixtures.ts";
import { CURATED_ONBOARDING_STORAGE_PREFIX } from "./constants.ts";
import {
  loadCuratedOnboardingGateState,
  loadCuratedShortPathUsed,
  loadCuratedOnboardingState,
  saveCuratedOnboardingState,
} from "./storage.ts";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));

  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

test("curated onboarding storage loads a valid saved lifecycle state", () => {
  const storage = createMemoryStorage();
  const state = createCuratedOnboardingState({
    draft: createCuratedOnboardingDraft({
      draftId: "draft-5",
      stepId: "schedule",
      updatedAt: "2026-01-04T00:00:00.000Z",
      data: {
        intakeResponses: {
          email: "member@example.com",
        },
        trainingGoal: "general-fitness",
        experience: "beginner",
        daysPerWeek: 4,
        sessionLengthMinutes: 45,
        equipment: ["bodyweight"],
        avoidedEquipment: [],
        preferredStyle: "full-body",
        cardioPreference: "balanced",
        exerciseLikes: [],
        exerciseDislikes: [],
        targetAreas: [],
      },
    }),
  });

  assert.equal(saveCuratedOnboardingState("user-1", state, storage), true);
  assert.deepEqual(loadCuratedOnboardingState("user-1", storage), state);
});

test("curated onboarding storage migrates a v2 draft to the first parity page without losing engine inputs", () => {
  const storage = createMemoryStorage({
    "fawxzzy:curated-onboarding:v1:user-v2:state": JSON.stringify({
      version: 2,
      draft: {
        version: 2,
        draftId: "draft-v2",
        stepId: "schedule",
        updatedAt: "2026-01-04T00:00:00.000Z",
        data: {
          trainingGoal: "general-fitness",
          experience: "beginner",
          daysPerWeek: 4,
          sessionLengthMinutes: 45,
          equipment: ["bodyweight"],
          preferredStyle: "full-body",
          cardioPreference: "balanced",
          exerciseLikes: [],
          exerciseDislikes: [],
          targetAreas: [],
        },
      },
      lifecycle: {
        intakeStatus: "draft",
        generationStatus: "idle",
        planId: null,
        completedAt: null,
      },
      message: null,
    }),
  });

  const state = loadCuratedOnboardingState("user-v2", storage);

  assert.equal(state?.draft.version, 3);
  assert.equal(state?.draft.stepId, "intro");
  assert.equal(state?.draft.data.daysPerWeek, 4);
  assert.deepEqual(state?.draft.data.equipment, ["bodyweight"]);
  assert.deepEqual(state?.draft.data.intakeResponses, {});
});

test("curated onboarding storage falls back cleanly when the saved state is malformed", () => {
  const storage = createMemoryStorage({
    "fawxzzy:curated-onboarding:v1:user-2:state": "{not-json",
  });

  assert.equal(loadCuratedOnboardingState("user-2", storage), null);
});

test("curated onboarding gate state migrates a legacy v1 draft and completion flag", () => {
  const storage = createMemoryStorage({
    "fawxzzy:curated-onboarding:v1:user-3:draft": JSON.stringify({
      version: 1,
      draftId: "draft-legacy",
      stepId: "preferences",
      updatedAt: "2026-01-05T00:00:00.000Z",
      data: {
        trainingGoal: "build-muscle",
        experience: "intermediate",
        daysPerWeek: 4,
        sessionLengthMinutes: 60,
        equipment: ["dumbbells", "bodyweight"],
        preferredStyle: "upper-lower",
        cardioPreference: "minimal",
        exerciseLikes: ["rows"],
        exerciseDislikes: [],
        targetAreas: ["back"],
      },
    }),
    "fawxzzy:curated-onboarding:v1:user-3:completed": JSON.stringify({
      version: 1,
      at: "2026-01-06T00:00:00.000Z",
    }),
  });

  const gateState = loadCuratedOnboardingGateState("user-3", storage);

  assert.equal(gateState.hasCompletedCuratedIntake, true);
  assert.equal(gateState.intakeStatus, "completed");
  assert.equal(gateState.generationStatus, "not-implemented");
  assert.equal(gateState.savedCuratedDraftId, null);
});

test("curated onboarding gate state does not resume drafts after intake is already completed", () => {
  const storage = createMemoryStorage();

  saveCuratedOnboardingState(
    "user-4",
    createCuratedOnboardingState({
      draft: createCuratedOnboardingDraft({
        draftId: "draft-6",
        stepId: "generation-handoff",
      }),
      lifecycle: {
        intakeStatus: "completed",
        generationStatus: "not-implemented",
        planId: null,
        completedAt: "2026-01-05T00:00:00.000Z",
      },
    }),
    storage,
  );

  const gateState = loadCuratedOnboardingGateState("user-4", storage);

  assert.equal(gateState.hasCompletedCuratedIntake, true);
  assert.equal(gateState.savedCuratedDraftId, null);
});

test("the short path is remembered in the existing state record and survives a reload (no new key)", () => {
  const storage = createMemoryStorage();
  const base = createCuratedOnboardingState({
    draft: createCuratedOnboardingDraft({ draftId: "draft-short", stepId: "review", updatedAt: "2026-01-04T00:00:00.000Z" }),
  });

  assert.equal(loadCuratedShortPathUsed("member-short", storage), false);
  saveCuratedOnboardingState("member-short", { ...base, flow: { depth: "core", questionId: null, weightUnit: "kg" } }, storage);
  assert.equal(loadCuratedShortPathUsed("member-short", storage), true);
  assert.equal(loadCuratedOnboardingState("member-short", storage)?.flow?.weightUnit, "kg");

  // Answering the rest switches the depth to full: Settings stops offering it.
  saveCuratedOnboardingState("member-short", { ...base, flow: { depth: "full", questionId: "goal2" } }, storage);
  assert.equal(loadCuratedShortPathUsed("member-short", storage), false);

  // A saved record from before this feature has no flow: it never counts as the short path.
  saveCuratedOnboardingState("member-legacy", base, storage);
  assert.equal(loadCuratedShortPathUsed("member-legacy", storage), false);
  assert.equal(loadCuratedOnboardingState("member-legacy", storage)?.flow, undefined);
});

test("a malformed flow record is dropped, not trusted, and the rest of the saved state still loads", () => {
  const storage = createMemoryStorage();
  const state = createCuratedOnboardingState({
    draft: createCuratedOnboardingDraft({ stepId: "review", updatedAt: "2026-01-04T00:00:00.000Z" }),
    flow: { depth: "core", questionId: null },
  });
  saveCuratedOnboardingState("member-bad", state, storage);
  const key = `${CURATED_ONBOARDING_STORAGE_PREFIX}:member-bad:state`;
  const saved = JSON.parse(storage.getItem(key) ?? "{}");
  storage.setItem(key, JSON.stringify({ ...saved, flow: { depth: "everything", questionId: 7 } }));

  const loaded = loadCuratedOnboardingState("member-bad", storage);
  assert.equal(loaded?.draft.stepId, "review");
  assert.equal(loaded?.flow, undefined);
  assert.equal(loadCuratedShortPathUsed("member-bad", storage), false);
});

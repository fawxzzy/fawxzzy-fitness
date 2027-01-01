"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState, useTransition } from "react";
import { createCuratedRoutineDraftAction, generateCuratedWorkoutPlanAction } from "@/app/curated-onboarding/actions";
import {
  BOTTOM_ACTION_SHELL_CLASSNAME,
  BOTTOM_ACTION_SURFACE_OUTER_CLASSNAME,
  BottomActionSingle,
  BottomActionSplit,
} from "@/components/layout/CanonicalBottomActions";
import { BottomDockButton, BottomDockLink } from "@/components/layout/BottomDockButton";
import { ContentRail } from "@/components/layout/ContentRail";
import { MobileScreenScaffold } from "@/components/layout/MobileScreenScaffold";
import { RouteLoading } from "@/components/RouteLoading";
import { ConfirmDestructiveModal } from "@/components/ui/ConfirmDestructiveModal";
import { useFieldNotice } from "@/components/ui/FieldNotice";
import { Menu } from "@/components/ui/Menu";
import { AppShell } from "@/components/ui/app/AppShell";
import { ScreenHeaderBackButton } from "@/components/ui/app/ScreenHeaderBackButton";
import { ScreenHeader } from "@/components/ui/app/ScreenHeader";
import { ScreenScaffold } from "@/components/ui/app/ScreenScaffold";
import {
  trackCuratedAbandoned,
  trackCuratedCompleted,
  trackCuratedResumed,
  trackCuratedStarted,
} from "../analytics.ts";
import { CURATED_FORM_STEP_ORDER } from "../constants.ts";
import { createCuratedOnboardingState } from "../fixtures.ts";
import { getFlowQuestion, getFlowQuestionStepId, getVisibleFlowQuestions } from "../flow.ts";
import {
  deriveCuratedEngineData,
  getCuratedIntakeSection,
  getMissingRequiredQuestionIds,
  removeHiddenCuratedResponses,
} from "../questionnaire.ts";
import { curatedOnboardingReducer } from "../reducer.ts";
import {
  canAdvanceCuratedStep,
  canAccessCuratedStep,
  canGoBackCuratedStep,
  getCuratedProgressValue,
  getCuratedStepIndex,
  hasCuratedOnboardingProgress,
  isCuratedOnboardingReadyForHandoff,
} from "../selectors.ts";
import {
  loadCuratedOnboardingState,
  markInitialExperienceSeen,
  resetCuratedOnboardingProgress,
  saveCuratedOnboardingState,
} from "../storage.ts";
import { getCuratedStepDefinition } from "../step-registry.ts";
import {
  CURATED_CREATE_FAILED_MESSAGE,
  CURATED_LOST_RESPONSE_MESSAGE,
  CURATED_UNAVAILABLE_MESSAGE,
} from "../copy.ts";
import {
  CURATED_MANUAL_ROUTINE_HREF,
  getCuratedHandoffActions,
  type CuratedHandoffFailure,
} from "../handoff.ts";
import type { CuratedWeeklyLayout, CuratedWorkoutPlan } from "../engine.ts";
import { applyCuratedLayoutChoice } from "../reveal.ts";
import type {
  CuratedIntakeResponse,
  CuratedIntakeResponses,
  CuratedOnboardingData,
  CuratedFlowState,
  CuratedGenerationStatus,
  CuratedOnboardingState,
  CuratedStepId,
} from "../types.ts";
import { CuratedInfoCard } from "./CuratedOnboardingPrimitives";
import { CuratedOnboardingProgress } from "./CuratedOnboardingProgress";
import { QuestionnaireStep } from "./QuestionnaireStep";
import { ReviewStep } from "./ReviewStep";
import { GenerationHandoffStep } from "./GenerationHandoffStep";
import { FlowScreens } from "./FlowScreens";
import { writeRoutineDraftSession } from "@/lib/routine-draft-session";

type CuratedOnboardingShellProps = {
  userId: string;
  userEmail: string;
  userName: string;
  requestedDraftId?: string | null;
  previewOnly?: boolean;
  /** "Look around with sample data first" on the start screen. Null/absent hides the link (the app has no sample-data mode yet). */
  sampleHref?: string | null;
  /** From Settings "Answer the rest of the questions": reopen a finished short path on the first optional question. */
  openOptional?: boolean;
  /**
   * Dev QA only (needs `previewOnly`): open straight on the generation hand-off page with a fixed outcome, so the
   * ready, blocked, failed and create-notice screens can be captured without the server actions.
   */
  previewHandoff?: CuratedPreviewHandoff;
  /**
   * Dev QA only (needs `previewOnly`): open on a chosen setup screen with chosen answers, ignoring anything saved on
   * the device, so the start screen, any question and the checkpoint can be captured without tapping through.
   */
  previewFlow?: CuratedPreviewFlow;
};

/** `flow: null` is the start screen. `responses` are questionnaire answers (repo ids) applied before the screen opens. */
export type CuratedPreviewFlow = {
  flow: CuratedFlowState | null;
  responses?: Record<string, string | string[] | boolean>;
};

export type CuratedPreviewHandoff = {
  status: CuratedGenerationStatus;
  plan: CuratedWorkoutPlan | null;
  failure: CuratedHandoffFailure | null;
  notice: string | null;
  /**
   * Dev QA only: hold the plan back for this many ms, so the building screen runs against a mock server that answers
   * late instead of against a timer; the plan then arrives and the ready status follows, as in the real flow.
   */
  resolveAfterMs?: number;
  /** Dev QA only: the plan the mock server returns when a weekly layout chip is chosen (the real call is a server action). */
  layoutPlans?: Partial<Record<CuratedWeeklyLayout, CuratedWorkoutPlan>>;
  /** Dev QA only: answers merged over the blank setup, so the food notes and other answer-driven copy can be captured. */
  responses?: CuratedIntakeResponses;
};

// "Build manually" and "Create editable draft" are two full labels: a 0.85/1.15 split keeps both labels on one line
// (the default 0.92fr/1.78fr split wraps it to two lines at 390px).
const HANDOFF_SPLIT_CLASS_NAME = "!grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]";

// "Change my answers" and "Start with this plan" are about the same width, so the plan screen splits the dock evenly; the
// 0.85/1.15 split above wrapped "Change my answers" to two lines at 393px.
const REVEAL_SPLIT_CLASS_NAME = "!grid-cols-[minmax(0,1fr)_minmax(0,1fr)]";

// The CI runner draws the system font wider than a Windows dev machine, so two 17-to-19-letter labels wrapped there; a smaller size and
// tighter padding keep both on one line in every engine.
const DOCK_LABEL_FIT_CLASS_NAME = "!px-1 !text-[0.8125rem] !tracking-normal";

type SaveState = "idle" | "saving" | "saved" | "error";
type CompletionSource = "fresh" | "resumed";

function nowIso() {
  return new Date().toISOString();
}

function withCuratedIdentity(state: CuratedOnboardingState, userEmail: string, userName: string) {
  const intakeResponses: CuratedIntakeResponses = removeHiddenCuratedResponses({
    ...state.draft.data.intakeResponses,
    ...(userEmail.trim() ? { email: userEmail.trim() } : {}),
    ...(!state.draft.data.intakeResponses.name && userName.trim() ? { name: userName.trim() } : {}),
  });
  const derived = deriveCuratedEngineData(intakeResponses, state.draft.data);

  return {
    ...state,
    draft: {
      ...state.draft,
      data: {
        ...state.draft.data,
        ...derived,
        intakeResponses,
      },
    },
  };
}

export function CuratedOnboardingShell({
  userId,
  userEmail,
  userName,
  requestedDraftId,
  previewOnly = false,
  sampleHref = null,
  openOptional = false,
  previewHandoff,
  previewFlow,
}: CuratedOnboardingShellProps) {
  const previewHandoffRef = useRef(previewOnly ? previewHandoff : undefined);
  const previewFlowRef = useRef(previewOnly ? previewFlow : undefined);
  const router = useRouter();
  const [state, dispatch] = useReducer(curatedOnboardingReducer, undefined, () => createCuratedOnboardingState());
  const [hasHydrated, setHasHydrated] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [completionSource, setCompletionSource] = useState<CompletionSource>("fresh");
  const [didResumeDraft, setDidResumeDraft] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState<CuratedWorkoutPlan | null>(null);
  const [failure, setFailure] = useState<CuratedHandoffFailure | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  // The weekly layout the member picked on the reveal (null = the planner's own pick). It is applied on top of the saved
  // answers and never written to the draft, so "Change my answers" always shows what they really said.
  const [layoutChoice, setLayoutChoice] = useState<CuratedWeeklyLayout | null>(null);
  const [layoutBusy, setLayoutBusy] = useState(false);
  const [previewStarted, setPreviewStarted] = useState(false);
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const saveNotice = useFieldNotice("curated-onboarding:save", { persistent: true });
  const [isCreatingDraft, startCreatingDraft] = useTransition();
  const journeyTrackedRef = useRef(false);
  const completionTrackedRef = useRef(false);
  const abandonmentTrackedRef = useRef(false);
  const generationRequestedRef = useRef(false);
  const createInFlightRef = useRef(false);
  const createdRoutineRef = useRef<{ routineId: string; routineName: string } | null>(null);
  const layoutRequestRef = useRef(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestStateRef = useRef(state);
  const latestCompletionSourceRef = useRef<CompletionSource>(completionSource);

  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  useEffect(() => {
    latestCompletionSourceRef.current = completionSource;
  }, [completionSource]);

  useEffect(() => {
    const handoffPreview = previewHandoffRef.current;
    if (handoffPreview) {
      const blank = createCuratedOnboardingState();
      const base = withCuratedIdentity(
        handoffPreview.responses
          ? { ...blank, draft: { ...blank.draft, data: { ...blank.draft.data, intakeResponses: { ...blank.draft.data.intakeResponses, ...handoffPreview.responses } } } }
          : blank,
        userEmail,
        userName,
      );
      dispatch({
        type: "hydrate",
        state: {
          ...base,
          draft: { ...base.draft, stepId: "generation-handoff" },
          lifecycle: { ...base.lifecycle, intakeStatus: "completed", generationStatus: handoffPreview.status, completedAt: nowIso() },
        },
      });
      const resolveAfterMs = handoffPreview.resolveAfterMs;
      setFailure(handoffPreview.failure);
      setCreateNotice(handoffPreview.notice);
      setHasHydrated(true);
      if (resolveAfterMs !== undefined) {
        // The mock server answers late: start with no plan and a queued status, then hand the plan over.
        setGeneratedPlan(null);
        const timer = setTimeout(() => {
          setGeneratedPlan(handoffPreview.plan);
          dispatch({ type: "generation-resolved", status: "ready", planId: handoffPreview.plan?.planId });
        }, resolveAfterMs);
        return () => clearTimeout(timer);
      }
      setGeneratedPlan(handoffPreview.plan);
      return;
    }

    const flowPreview = previewFlowRef.current;
    if (flowPreview) {
      const base = withCuratedIdentity(createCuratedOnboardingState(), userEmail, userName);
      const responses = flowPreview.responses ?? {};
      const question = flowPreview.flow?.questionId ? getFlowQuestion(flowPreview.flow.questionId) : null;
      const stepId = flowPreview.flow ? (question ? getFlowQuestionStepId(question) : "review") : base.draft.stepId;
      dispatch({
        type: "hydrate",
        state: {
          ...base,
          draft: { ...base.draft, stepId, data: { ...base.draft.data, ...deriveCuratedEngineData(responses, base.draft.data), intakeResponses: responses } },
          ...(flowPreview.flow ? { flow: flowPreview.flow } : {}),
        },
      });
      setHasHydrated(true);
      return;
    }

    const savedState = loadCuratedOnboardingState(userId);

    if (savedState) {
      const hydrated = withCuratedIdentity(savedState, userEmail, userName);
      dispatch({ type: "hydrate", state: hydrated });
      if (openOptional && isCuratedOnboardingReadyForHandoff(hydrated.draft.data)) {
        // Settings > "Answer the rest of the questions": open the first optional question, even after a plan was built.
        const first = getVisibleFlowQuestions({ responses: hydrated.draft.data.intakeResponses, weightUnit: hydrated.flow?.weightUnit ?? null }, "optional")[0];
        if (first) {
          const at = nowIso();
          if (hydrated.lifecycle.intakeStatus === "completed") dispatch({ type: "reopen-intake", at });
          dispatch({
            type: "flow-go",
            flow: { depth: "full", questionId: first.id, ...(hydrated.flow?.weightUnit ? { weightUnit: hydrated.flow.weightUnit } : {}) },
            stepId: getFlowQuestionStepId(first),
            at,
          });
        }
      }
      const shouldResume = savedState.lifecycle.intakeStatus === "draft";

      setDidResumeDraft(shouldResume);
      setCompletionSource(shouldResume ? "resumed" : "fresh");
    } else {
      dispatch({
        type: "hydrate",
        state: withCuratedIdentity(createCuratedOnboardingState(), userEmail, userName),
      });
      setDidResumeDraft(false);
      setCompletionSource("fresh");
    }

    setHasHydrated(true);
  }, [openOptional, userEmail, userId, userName]);

  useEffect(() => {
    if (!hasHydrated || journeyTrackedRef.current || state.lifecycle.intakeStatus !== "draft") {
      return;
    }

    const tracked =
      completionSource === "resumed"
        ? trackCuratedResumed(
            {
              draftId: state.draft.draftId,
              stepId: state.draft.stepId,
            },
            userId,
          )
        : trackCuratedStarted(
            {
              draftId: state.draft.draftId,
              stepId: state.draft.stepId,
            },
            userId,
          );

    if (tracked) {
      journeyTrackedRef.current = true;
    }
  }, [completionSource, hasHydrated, state.draft.draftId, state.draft.stepId, state.lifecycle.intakeStatus, userId]);

  useEffect(() => {
    // A dev flow preview never writes to the device, so captures stay repeatable.
    if (!hasHydrated || previewFlowRef.current) {
      return;
    }

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    setSaveState("saving");
    saveTimerRef.current = setTimeout(() => {
      const saved = saveCuratedOnboardingState(userId, state);
      setSaveState(saved ? "saved" : "error");
    }, 280);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [hasHydrated, state, userId]);

  // A failed autosave is reported in the in-flow notice (never red text on the page) and clears when a save works.
  const reportSaveNotice = saveNotice.report;
  const clearSaveNotice = saveNotice.clear;
  useEffect(() => {
    if (saveState === "error") {
      reportSaveNotice("Changes could not be saved. Try again before leaving this page.");
    } else if (saveState === "saved") {
      clearSaveNotice();
    }
  }, [clearSaveNotice, reportSaveNotice, saveState]);

  useEffect(() => {
    if (!hasHydrated || state.lifecycle.intakeStatus !== "completed" || completionTrackedRef.current) {
      return;
    }

    completionTrackedRef.current = true;
    markInitialExperienceSeen(userId, state.lifecycle.completedAt ?? nowIso());
    trackCuratedCompleted(
      {
        draftId: state.draft.draftId,
        stepId: "review",
        completionSource,
      },
      userId,
    );
  }, [completionSource, hasHydrated, state.draft.draftId, state.lifecycle.completedAt, state.lifecycle.intakeStatus, userId]);

  useEffect(() => {
    if (previewOnly || !hasHydrated || state.draft.stepId !== "generation-handoff" || state.lifecycle.intakeStatus !== "completed" || generationRequestedRef.current) {
      return;
    }

    generationRequestedRef.current = true;
    setFailure(null);
    setCreateNotice(null);
    void generateCuratedWorkoutPlanAction(state.draft.data)
      .then((result) => {
        if (!result.ok) {
          setFailure({ code: result.code, message: result.error });
          dispatch({ type: "generation-resolved", status: "failed" });
          return;
        }
        setGeneratedPlan(result.plan);
        dispatch({ type: "generation-resolved", status: "ready", planId: result.plan.planId });
      })
      .catch(() => {
        setFailure({ code: "unavailable", message: CURATED_UNAVAILABLE_MESSAGE });
        dispatch({ type: "generation-resolved", status: "failed" });
      });
  }, [hasHydrated, previewOnly, state.draft.data, state.draft.stepId, state.lifecycle.generationStatus, state.lifecycle.intakeStatus, userId]);

  useEffect(() => {
    if (!hasHydrated || typeof window === "undefined") {
      return;
    }

    const handleExit = () => {
      const latestState = latestStateRef.current;

      if (
        abandonmentTrackedRef.current
        || latestState.lifecycle.intakeStatus !== "draft"
        || !hasCuratedOnboardingProgress(latestState.draft)
      ) {
        return;
      }

      const tracked = trackCuratedAbandoned(
        {
          draftId: latestState.draft.draftId,
          stepId: latestState.draft.stepId,
          completionSource: latestCompletionSourceRef.current,
        },
        userId,
      );

      if (tracked) {
        abandonmentTrackedRef.current = true;
      }
    };

    window.addEventListener("pagehide", handleExit);

    return () => {
      handleExit();
      window.removeEventListener("pagehide", handleExit);
    };
  }, [hasHydrated, userId]);

  const stepDefinition = getCuratedStepDefinition(state.draft.stepId);
  const progressValue = getCuratedProgressValue(state.draft.stepId);
  const currentStep = state.draft.stepId === "generation-handoff"
    ? CURATED_FORM_STEP_ORDER.length
    : getCuratedStepIndex(state.draft.stepId) + 1;
  const canAdvance = canAdvanceCuratedStep(state.draft.stepId, state.draft.data);
  const showBack = canGoBackCuratedStep(state.draft.stepId);
  const activeSection = getCuratedIntakeSection(state.draft.stepId);
  const incompleteQuestionIds = activeSection
    ? getMissingRequiredQuestionIds(state.draft.stepId, state.draft.data.intakeResponses)
    : [];
  const missingRequestedDraft = Boolean(requestedDraftId && hasHydrated && !didResumeDraft);
  function patchData(patch: Partial<CuratedOnboardingData>) {
    dispatch({
      type: "patch-data",
      patch,
      at: nowIso(),
    });
  }

  function patchResponse(questionId: string, value: CuratedIntakeResponse) {
    const intakeResponses = removeHiddenCuratedResponses({
      ...state.draft.data.intakeResponses,
      [questionId]: value,
    });
    const derived = deriveCuratedEngineData(intakeResponses, state.draft.data);

    patchData({
      ...derived,
      intakeResponses,
    });
  }

  function handleReset() {
    setConfirmStartOver(false);
    setLayoutChoice(null);
    setLayoutBusy(false);
    setPreviewStarted(false);
    layoutRequestRef.current += 1;
    saveNotice.clear();
    resetCuratedOnboardingProgress(userId);
    journeyTrackedRef.current = false;
    completionTrackedRef.current = false;
    abandonmentTrackedRef.current = false;
    generationRequestedRef.current = false;
    setGeneratedPlan(null);
    setFailure(null);
    setCreateNotice(null);
    setCompletionSource("fresh");
    setDidResumeDraft(false);
    setSaveState("idle");
    dispatch({
      type: "reset",
      nextState: withCuratedIdentity(createCuratedOnboardingState(), userEmail, userName),
    });
  }

  function handlePrimaryAction() {
    const at = nowIso();

    if (state.draft.stepId === "review") {
      if (previewOnly || !canAdvance) {
        return;
      }
      dispatch({ type: "complete-intake", at });
      return;
    }

    dispatch({ type: "go-next", at });
  }

  function handleRetryGeneration() {
    generationRequestedRef.current = false;
    setFailure(null);
    setCreateNotice(null);
    dispatch({ type: "generation-requested" });
  }

  function handleEditSetup() {
    generationRequestedRef.current = false;
    setLayoutChoice(null);
    setLayoutBusy(false);
    layoutRequestRef.current += 1;
    setGeneratedPlan(null);
    setFailure(null);
    setCreateNotice(null);
    dispatch({ type: "reopen-intake", at: nowIso() });
  }

  function openCreatedRoutine(created: { routineId: string; routineName: string }) {
    writeRoutineDraftSession(created.routineId, created.routineName);
    router.push("/routines/new");
  }

  /**
   * "Try a different weekly layout": ask the real planner again with the style answer swapped (the server rebuilds its
   * input from the answers alone), then show what it returned. A failed ask keeps the plan on screen and says so.
   */
  async function handleChooseLayout(layout: CuratedWeeklyLayout | null) {
    if (layoutBusy || layout === layoutChoice) {
      return;
    }
    const requestId = layoutRequestRef.current + 1;
    layoutRequestRef.current = requestId;
    setCreateNotice(null);
    setLayoutBusy(true);
    try {
      if (previewOnly) {
        const next = layout === null ? previewHandoffRef.current?.plan : previewHandoffRef.current?.layoutPlans?.[layout];
        await new Promise((resolve) => setTimeout(resolve, 260));
        if (requestId === layoutRequestRef.current && next) {
          setGeneratedPlan(next);
          setLayoutChoice(layout);
        }
        return;
      }
      const result = await generateCuratedWorkoutPlanAction(applyCuratedLayoutChoice(state.draft.data, layout));
      if (requestId !== layoutRequestRef.current) {
        return;
      }
      if (!result.ok) {
        setCreateNotice("We could not build that layout. Your plan is unchanged.");
        return;
      }
      setGeneratedPlan(result.plan);
      setLayoutChoice(layout);
      dispatch({ type: "generation-resolved", status: "ready", planId: result.plan.planId });
    } catch {
      if (requestId === layoutRequestRef.current) {
        setCreateNotice("We could not build that layout. Your plan is unchanged.");
      }
    } finally {
      if (requestId === layoutRequestRef.current) {
        setLayoutBusy(false);
      }
    }
  }

  function handleCreateDraft() {
    if (previewOnly && previewHandoff) {
      setPreviewStarted(true);
    }
    // One create per click: a double tap, or a tap while navigation is pending, never starts a second request.
    if (previewOnly || createInFlightRef.current) {
      return;
    }
    if (createdRoutineRef.current) {
      openCreatedRoutine(createdRoutineRef.current);
      return;
    }

    createInFlightRef.current = true;
    startCreatingDraft(async () => {
      setCreateNotice(null);
      try {
        const result = await createCuratedRoutineDraftAction(
          applyCuratedLayoutChoice(state.draft.data, layoutChoice),
          Intl.DateTimeFormat().resolvedOptions().timeZone,
          generatedPlan?.planId ?? null,
        );
        if (!result.ok) {
          if (result.code === "plan-changed" && result.plan) {
            // Recent history changed what fits: show the updated routine and let the member confirm it.
            setGeneratedPlan(result.plan);
            dispatch({ type: "generation-resolved", status: "ready", planId: result.plan.planId });
            setCreateNotice(result.error);
            return;
          }
          if (result.code && result.code !== "unavailable") {
            setFailure({ code: result.code, message: result.error });
            dispatch({ type: "generation-resolved", status: "failed" });
            return;
          }
          setCreateNotice(result.error || CURATED_CREATE_FAILED_MESSAGE);
          return;
        }
        createdRoutineRef.current = { routineId: result.routineId, routineName: result.routineName };
        openCreatedRoutine(createdRoutineRef.current);
      } catch {
        // The response may have been lost after the server created the routine; a retry reuses it.
        setCreateNotice(CURATED_LOST_RESPONSE_MESSAGE);
      } finally {
        createInFlightRef.current = false;
      }
    });
  }

  function renderStepBody() {
    if (activeSection) {
      return (
        <QuestionnaireStep
          section={activeSection}
          responses={state.draft.data.intakeResponses}
          incompleteQuestionIds={incompleteQuestionIds}
          onResponseChange={patchResponse}
        />
      );
    }

    if (state.draft.stepId === "review") {
      return (
        <ReviewStep
          data={state.draft.data}
          onEdit={(stepId) => {
            dispatch({ type: "go-to-step", stepId, at: nowIso() });
          }}
        />
      );
    }

    if (state.draft.stepId === "generation-handoff") {
      return (
        <GenerationHandoffStep
          generationStatus={state.lifecycle.generationStatus}
          plan={generatedPlan}
          failure={failure}
          notice={createNotice}
          responses={state.draft.data.intakeResponses}
          selectedLayout={layoutChoice}
          layoutBusy={layoutBusy}
          onChooseLayout={(layout) => void handleChooseLayout(layout)}
        />
      );
    }

    return null;
  }

  if (!hasHydrated) {
    return <RouteLoading label="Restoring your training setup" variant="route" />;
  }

  const isGenerationStep = state.draft.stepId === "generation-handoff";

  // Everything before the hand-off is the v6 flow: start screen, one question per screen, checkpoint. The hand-off
  // page below is unchanged. (The older single-page step JSX further down is now unreachable; remove it in the
  // follow-up once the building/reveal PR has merged, so the two PRs do not collide in this file.)
  if (!isGenerationStep) {
    return (
      <>
        <FlowScreens
          state={state}
          dispatch={dispatch}
          stateRef={latestStateRef}
          previewOnly={previewOnly}
          sampleHref={sampleHref}
          onBuild={() => dispatch({ type: "complete-intake", at: nowIso() })}
          onStartOver={() => setConfirmStartOver(true)}
        />
        <ConfirmDestructiveModal
          open={confirmStartOver}
          title="Start over"
          objectName="Routine setup"
          consequenceText="This clears every answer saved on this device and returns to the first page."
          confirmLabel="Start over"
          onCancel={() => setConfirmStartOver(false)}
          onConfirm={handleReset}
        />
      </>
    );
  }

  const generationIsLoading = isGenerationStep
    && !previewOnly
    && !failure
    && (!generatedPlan || isCreatingDraft);
  const manualRoutineLink = (
    <BottomDockLink href={CURATED_MANUAL_ROUTINE_HREF} intent="toggleInactive">
      Build manually
    </BottomDockLink>
  );
  const createDraftButton = (
    <BottomDockButton
      type="button"
      intent="positive"
      className={DOCK_LABEL_FIT_CLASS_NAME}
      disabled={(previewOnly && !previewHandoff) || !generatedPlan || state.lifecycle.generationStatus !== "ready" || layoutBusy}
      loading={generationIsLoading}
      loadingLabel={isCreatingDraft ? "Starting your plan" : "Building your plan"}
      onClick={handleCreateDraft}
    >
      Start with this plan
    </BottomDockButton>
  );
  const handoffActions = getCuratedHandoffActions(failure);
  const editSetupButton = (intent: "positive" | "toggleInactive") => (
    <BottomDockButton type="button" intent={intent} onClick={handleEditSetup}>
      Edit setup
    </BottomDockButton>
  );
  const changeAnswersButton = (
    <BottomDockButton type="button" intent="toggleInactive" className={DOCK_LABEL_FIT_CLASS_NAME} disabled={layoutBusy} onClick={handleEditSetup}>
      Change my answers
    </BottomDockButton>
  );
  const primaryManualLink = (
    <BottomDockLink href={CURATED_MANUAL_ROUTINE_HREF} intent="positive">
      Build manually
    </BottomDockLink>
  );
  const bottomActions = isGenerationStep ? (
    failure ? (
      handoffActions.primary === "build-manually" ? (
        <BottomActionSplit className={HANDOFF_SPLIT_CLASS_NAME} secondary={editSetupButton("toggleInactive")} primary={primaryManualLink} />
      ) : (
        <BottomActionSplit
          className={HANDOFF_SPLIT_CLASS_NAME}
          secondary={manualRoutineLink}
          primary={handoffActions.primary === "try-again" ? (
            <BottomDockButton type="button" intent="positive" onClick={handleRetryGeneration}>
              Try again
            </BottomDockButton>
          ) : editSetupButton("positive")}
        />
      )
    ) : generatedPlan ? (
      <BottomActionSplit className={REVEAL_SPLIT_CLASS_NAME} secondary={changeAnswersButton} primary={createDraftButton} />
    ) : (
      <BottomActionSingle>{createDraftButton}</BottomActionSingle>
    )
  ) : showBack ? (
    <BottomActionSplit
      secondary={(
        <BottomDockButton
          type="button"
          intent="toggleInactive"
          onClick={() => dispatch({ type: "go-back", at: nowIso() })}
        >
          Back
        </BottomDockButton>
      )}
      primary={(
        <BottomDockButton
          type="button"
          intent="positive"
          disabled={state.draft.stepId === "review" && (previewOnly || !canAdvance)}
          onClick={handlePrimaryAction}
        >
          {stepDefinition.nextLabel}
        </BottomDockButton>
      )}
    />
  ) : (
    <BottomActionSingle>
      <BottomDockButton
        type="button"
        intent="positive"
        onClick={handlePrimaryAction}
      >
        {stepDefinition.nextLabel}
      </BottomDockButton>
    </BottomActionSingle>
  );

  return (
    <AppShell topNavMode="none" className="h-[100dvh]" ambientPreset="editDay">
      <MobileScreenScaffold
        floatingHeader={(
          // Detail header (DESIGN-CONTRACT.md section 15). Back saves nothing new: answers autosave as you go,
          // so leaving resumes later. "Start over" is the one trailing action.
          <ScreenHeader
            kind="detail"
            title="Routine setup"
            back={<ScreenHeaderBackButton href="/today" historyBehavior="fallback-only" label="Back to Today" />}
            trailing={(
              <Menu
                label="Setup options"
                items={[{ id: "start-over", label: "Start over", tone: "danger", onSelect: () => setConfirmStartOver(true) }]}
              />
            )}
          />
        )}
        bottomDock={(
          <div className={`${BOTTOM_ACTION_SURFACE_OUTER_CLASSNAME} pointer-events-auto`}>
            <div className={BOTTOM_ACTION_SHELL_CLASSNAME}>{bottomActions}</div>
          </div>
        )}
      >
        <ContentRail className="pb-6 pt-2">
          <ScreenScaffold recipe="editDay" className="mx-auto w-full max-w-[720px] space-y-3">
            {!isGenerationStep ? (
              <CuratedOnboardingProgress
                currentStep={currentStep}
                totalSteps={CURATED_FORM_STEP_ORDER.length}
                progress={progressValue}
                steps={CURATED_FORM_STEP_ORDER.map((stepId) => ({
                  id: stepId,
                  label: getCuratedStepDefinition(stepId).eyebrow,
                  available: canAccessCuratedStep(stepId, state.draft.data),
                  status: getCuratedIntakeSection(stepId)
                    ? getMissingRequiredQuestionIds(stepId, state.draft.data.intakeResponses).length > 0
                      ? "needs-answers"
                      : "complete"
                    : null,
                }))}
                onStepSelect={(stepId: CuratedStepId) => {
                  dispatch({ type: "go-to-step", stepId, at: nowIso() });
                }}
              />
            ) : null}

            {/* The progress card already names the page; repeat it as a heading only when the title says more. */}
            {!isGenerationStep && stepDefinition.title !== stepDefinition.eyebrow ? (
              <h2 className="px-1 text-[1.05rem] font-semibold leading-tight text-[rgb(var(--text-primary))]">
                {stepDefinition.title}
              </h2>
            ) : null}

            {missingRequestedDraft ? (
              <CuratedInfoCard compact tone="warning">
                <p className="text-xs text-[rgb(var(--text-secondary)/0.94)]">Saved draft not found. A new setup was opened.</p>
              </CuratedInfoCard>
            ) : null}

            <section className="space-y-3" aria-label={stepDefinition.title}>
              {renderStepBody()}
            </section>

            {isGenerationStep && createNotice && !failure ? (
              <p className="px-1 text-center text-xs text-[rgb(var(--text-muted)/0.92)]">
                <Link href={CURATED_MANUAL_ROUTINE_HREF} className="font-semibold underline underline-offset-2">Build manually instead</Link>
              </p>
            ) : null}

            {previewStarted ? (
              <p role="status" data-preview-started="true" className="px-1 text-center text-xs text-[rgb(var(--text-muted)/0.92)]">
                Preview only: in the app this creates your routine.
              </p>
            ) : null}

            {state.message ? (
              <CuratedInfoCard compact>
                <p className="text-xs text-[rgb(var(--text-secondary)/0.94)]">{state.message}</p>
              </CuratedInfoCard>
            ) : null}
          </ScreenScaffold>
        </ContentRail>
      </MobileScreenScaffold>
      <ConfirmDestructiveModal
        open={confirmStartOver}
        title="Start over"
        objectName="Routine setup"
        consequenceText="This clears every answer saved on this device and returns to the first page."
        confirmLabel="Start over"
        onCancel={() => setConfirmStartOver(false)}
        onConfirm={handleReset}
      />
    </AppShell>
  );
}

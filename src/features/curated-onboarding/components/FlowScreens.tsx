"use client";

import { useRef, type Dispatch, type MutableRefObject } from "react";
import { deriveCuratedEngineData } from "../questionnaire.ts";
import type { CuratedOnboardingAction } from "../reducer.ts";
import { isCuratedOnboardingReadyForHandoff } from "../selectors.ts";
import {
  getFirstUnansweredFlowQuestion,
  getFlowProgress,
  getFlowQuestion,
  getFlowQuestionStepId,
  getFlowReviewRows,
  getNextFlowQuestion,
  getPreviousFlowQuestion,
  getVisibleFlowQuestions,
  type FlowContext,
  type FlowQuestion,
  type FlowWrite,
} from "../flow.ts";
import type { CuratedFlowDepth, CuratedFlowState, CuratedOnboardingState } from "../types.ts";
import { CheckpointScreen } from "./CheckpointScreen";
import { QuestionFlow } from "./QuestionFlow";
import { StartScreen } from "./StartScreen";
import { FLOW_POSITION_CHECKPOINT, FLOW_POSITION_START, rememberFlowPosition } from "./flowStepMemory";

export type FlowScreensProps = {
  state: CuratedOnboardingState;
  dispatch: Dispatch<CuratedOnboardingAction>;
  /** Always the newest state: a single-choice tap advances 220 ms later, after the answer has been stored. */
  stateRef: MutableRefObject<CuratedOnboardingState>;
  previewOnly: boolean;
  sampleHref: string | null;
  onBuild: () => void;
  onStartOver: () => void;
};

function contextOf(state: CuratedOnboardingState): FlowContext {
  return { responses: state.draft.data.intakeResponses, weightUnit: state.flow?.weightUnit ?? null };
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * Which setup screen to show, and the moves between them: start screen, one question per screen, then the checkpoint.
 * Every move is one `flow-go` action, so the position is saved with the answers and a reload lands on the same screen.
 */
export function FlowScreens({ state, dispatch, stateRef, previewOnly, sampleHref, onBuild, onStartOver }: FlowScreensProps) {
  // A row tapped in "Check your answers" returns to the checkpoint afterwards instead of walking on.
  const returnToCheckpoint = useRef(false);

  const go = (depth: CuratedFlowDepth, question: FlowQuestion | null, weightUnit?: CuratedFlowState["weightUnit"]) => {
    dispatch({
      type: "flow-go",
      flow: { depth, questionId: question?.id ?? null, ...(weightUnit ? { weightUnit } : {}) },
      stepId: question ? getFlowQuestionStepId(question) : "review",
      at: nowIso(),
    });
  };

  const ctx = contextOf(state);
  const flow = state.flow;
  const canBuild = isCuratedOnboardingReadyForHandoff(state.draft.data);
  const legacyReview = !flow && state.draft.stepId === "review";

  if (!flow && !legacyReview) {
    return (
      <StartScreen
        sampleHref={sampleHref}
        signedIn
        onStart={() => {
          rememberFlowPosition(FLOW_POSITION_START);
          const latest = stateRef.current;
          const first = getFirstUnansweredFlowQuestion(contextOf(latest), "core");
          go("core", first, latest.flow?.weightUnit);
        }}
      />
    );
  }

  const depth: CuratedFlowDepth = flow?.depth ?? "full";
  const question = flow?.questionId ? getFlowQuestion(flow.questionId) : null;

  if (!question || state.draft.stepId === "review") {
    const firstOptional = getVisibleFlowQuestions(ctx, "optional")[0] ?? null;
    return (
      <CheckpointScreen
        rows={getFlowReviewRows(ctx)}
        canBuild={canBuild}
        hasMoreQuestions={depth === "core" && firstOptional !== null}
        onBuild={() => {
          if (previewOnly || !canBuild) return;
          onBuild();
        }}
        onMore={() => go("full", firstOptional, flow?.weightUnit)}
        onStartOver={onStartOver}
        onBack={() => {
          rememberFlowPosition(FLOW_POSITION_CHECKPOINT);
          const last = getVisibleFlowQuestions(ctx, depth === "core" ? "core" : "optional").at(-1) ?? null;
          go(depth, last, flow?.weightUnit);
        }}
        onJump={(id) => {
          returnToCheckpoint.current = true;
          go(depth, getFlowQuestion(id), flow?.weightUnit);
        }}
      />
    );
  }

  const phase = question.phase;

  const handleWrite = (write: FlowWrite) => {
    const latest = stateRef.current;
    const derived = deriveCuratedEngineData(write.responses, latest.draft.data);
    dispatch({ type: "patch-data", patch: { ...derived, intakeResponses: write.responses }, at: nowIso() });
    const previousUnit = latest.flow?.weightUnit ?? null;
    if (latest.flow && write.weightUnit !== previousUnit) {
      dispatch({
        type: "flow-go",
        flow: { ...latest.flow, weightUnit: write.weightUnit ?? undefined },
        stepId: latest.draft.stepId,
        at: nowIso(),
      });
    }
  };

  const handleContinue = () => {
    const latest = stateRef.current;
    const latestFlow = latest.flow;
    if (!latestFlow) return;
    if (returnToCheckpoint.current) {
      returnToCheckpoint.current = false;
      go(latestFlow.depth, null, latestFlow.weightUnit);
      return;
    }
    const next = getNextFlowQuestion(contextOf(latest), phase, question.id);
    go(latestFlow.depth, next, latestFlow.weightUnit);
  };

  const handleBack = () => {
    const latest = stateRef.current;
    const latestFlow = latest.flow;
    if (!latestFlow) return;
    if (returnToCheckpoint.current) {
      returnToCheckpoint.current = false;
      go(latestFlow.depth, null, latestFlow.weightUnit);
      return;
    }
    const previous = getPreviousFlowQuestion(contextOf(latest), phase, question.id);
    if (previous) {
      go(latestFlow.depth, previous, latestFlow.weightUnit);
    } else if (phase === "optional") {
      go(latestFlow.depth, null, latestFlow.weightUnit);
    } else {
      // Back from the first question returns to the start screen; the answers stay saved.
      dispatch({ type: "flow-go", flow: null, stepId: latest.draft.stepId, at: nowIso() });
    }
  };

  return (
    <QuestionFlow
      question={question}
      ctx={ctx}
      progress={getFlowProgress(ctx, phase, question.id)}
      onWrite={handleWrite}
      onContinue={handleContinue}
      onBack={handleBack}
      onSkip={handleContinue}
    />
  );
}

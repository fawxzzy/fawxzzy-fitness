"use client";

import { type MutableRefObject, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SetLoggerCard,
  type SessionLoggerDraftState,
  type SetLoggerSeedSet,
} from "@/components/SessionTimers";
import { ExerciseInfo } from "@/components/ExerciseInfo";
import { WorkingWeightController, type WorkingWeightActions, type WorkingWeightRequest } from "@/components/session/WorkingWeightController";
import { buildUpLine } from "@/lib/progression-rule-words";
import { WorkingWeightCard } from "@/components/session/WorkingWeightCard";
import { useRouter } from "next/navigation";
import { appTokens } from "@/components/ui/app/tokens";
import { useToast } from "@/components/ui/ToastProvider";
import { SessionExerciseBlock } from "@/components/session/SessionExerciseBlock";
import { WorkoutProgressHeader } from "@/components/session/WorkoutProgressHeader";
import { ExerciseMoreSheet } from "@/components/session/ExerciseMoreSheet";
import { useWorkoutSetFeel } from "@/components/session/workoutSetFeelContext";
import { rollUpSetFeel } from "@/lib/session-set-feel";
import { isSwipeIgnoredTarget, resolveSwipe, resolveSwipeTarget, type SwipeDirection } from "@/components/session/workoutSwipe";
import type { WorkoutProgressItem } from "@/components/session/workoutProgress";
import {
  SessionExerciseRowCard,
  SessionHiddenRowCard,
  SessionCardBarButton,
  SessionCardMoreMenu,
  SessionQuickLogRow,
  SessionRowNote,
  resolveSessionSkippedStatus,
  type SessionFinishedExercise,
  type SessionStatusChip,
} from "@/components/session/SessionRowCards";
import { useIsOnline } from "@/components/session/useIsOnline";
import { toSessionSummarySets } from "@/components/session/sessionSummary";
import { didLogNewSet } from "@/components/session/restTimerModel";
import { REMOVE_EXERCISE_HAS_SETS_ERROR } from "@/lib/session-live-mutation";
import { resolveScreenContract } from "@/components/ui/app/screenContract";
import { buildExerciseCardMetadataItems } from "@/components/workout/ExerciseCardStandardTitle";
import { buildTodayExerciseLoggedProgress } from "@/app/today/TodayExerciseRows";
import type { ExerciseRowCardProgress } from "@/components/workout/ExerciseRowCard";
import {
  normalizeExerciseTargetSummary,
  splitExerciseTargetValues,
} from "@/components/workout/exerciseRowCardValues";
import type { CardTone } from "@/components/ui/card-system";
import type { ActionResult } from "@/lib/action-result";
import { deriveSessionExerciseProgressState } from "@/lib/session-exercise-progress";
import {
  resolveEffectiveQuickLogTarget,
  resolveSessionQuickLogAction,
  toQuickLogTargetFromSuggestedValues,
  type SessionQuickLogTarget,
} from "@/lib/session-quick-log";
import { buildInitialSessionRowClientState, reconcileSessionRowClientState, type SessionRowClientState } from "@/components/session/sessionRowClientState";
import { shouldAnchorExpandedSessionExercise } from "@/lib/session-expand-anchor";
import { scrollDockAwareIntoView } from "@/lib/scrollDockAwareIntoView";
import { mergeLoggedSetCountState } from "@/components/session/setCountSync";
import { deriveSessionExerciseRowViewModel } from "@/lib/session-row-view-model";
import { deriveSessionTargetHint } from "@/lib/session-target-hints";
import type { SessionTargetHint } from "@/lib/session-target-hints";
import { deriveCompletedVisibilityOverride } from "@/lib/session-completed-visibility";
import type { SessionCopilotFeedbackSignal } from "@/lib/session-copilot-feedback";
import {
  areSessionLoggerDraftStatesEqual,
  buildSessionSavedFeedbackLabel,
  hasSavedSessionExerciseFeedback,
} from "@/lib/session-feedback-ui";
import { resolveWorkoutCardSurfacePolicy } from "@/lib/workout-card-surface-policy";
import { areSetListsEquivalent, createStableSetId, mergeByStableSetId, resolveStableSetId, sortSetsByIndex } from "@/lib/offline/set-log-reconciliation";
import {
  claimSkipToggleQueueItemForSync,
  enqueueSkipToggle,
  readPendingSkipToggles,
  removeSkipToggleQueueItemIfCurrent,
  scheduleSkipToggleRetryIfCurrent,
} from "@/lib/offline/skip-toggle-queue";
import { createSkipToggleSyncEngine } from "@/lib/offline/skip-toggle-sync-engine";
import { enqueueSetLog } from "@/lib/offline/set-log-queue";
import {
  applySyncedItemToSnapshotMap,
  markSnapshotSetQueued,
  QUICK_LOG_FAILED_MESSAGE,
  reconcileSnapshotMapQueueStatuses,
  seedQueuedSetsIntoSnapshots,
  shouldRunSessionSetLogSync,
  submitQuickLogSet,
  toOfflineSetPayload,
} from "@/lib/offline/quick-log-queue";
import { useSessionSetLogSync } from "@/components/session/useSessionSetLogSync";
import { isStretchHubExercise } from "@/lib/stretch-library";
import { ExerciseTimerControl } from "@/components/session/ExerciseTimerControl";
import { findNextUnfinishedExerciseId, isLastPlannedSet } from "@/components/session/sessionAutoAdvance";
import { getLoggerRevealShift } from "@/components/session/loggerReveal";
import { SessionExerciseFeedbackPrompt } from "@/components/session/SessionExerciseFeedbackPrompt";
import type { ExerciseTimerCommand, ExerciseTimerSnapshot } from "@/lib/exercise-timer";
import { buildRecoveryTimingInsight } from "@/lib/recovery-timing";
import type { FitnessDistanceUnit } from "@/lib/fitness-distance-units";
import type { ProgressionProgressFill } from "@/lib/progression-progress-percent";
import type { ProgressionPlaybookFormState } from "@/lib/progression-playbook-form-state";
import type { ProgressionStepPolicy } from "@/lib/progression-step-policy";
import type { PromotionStepFieldId } from "@/lib/session-progression-display";
import type { SetRow } from "@/types/db";
import { createDeferredCommitQueue } from "@/components/session/deferredCommit";
import { haptic } from "@/lib/haptics";

type AddSetPayload = {
  sessionId: string;
  sessionExerciseId: string;
  weight: number;
  reps: number;
  durationSeconds: number | null;
  distance: number | null;
  distanceUnit: FitnessDistanceUnit | null;
  calories: number | null;
  isWarmup: boolean;
  notes: string | null;
  weightUnit: "lbs" | "kg";
  clientLogId: string;
};

type AddSetActionResult = ActionResult<{ set: SetRow }>;

type SessionExerciseLocalCacheEntry = {
  rowClientStateBySessionExerciseId: Record<string, SessionRowClientState>;
  setSnapshotsBySessionExerciseId: Record<string, SetLoggerSeedSet[]>;
  draftStateBySessionExerciseId: Record<string, SessionLoggerDraftState>;
  savedFeedbackByExerciseId: Record<string, {
    signal: SessionCopilotFeedbackSignal | null;
    note: string | null;
    effort: number | null;
  }>;
};

/** How long the per-set feel roll-up waits after an exercise is finished, so the last set's answer can land first. */
const SET_FEEL_ROLLUP_DELAY_MS = 4000;
// How long a removed exercise waits for Undo before the server delete is sent (matches the Undo pill).
const UNDO_REMOVE_WINDOW_MS = 6000;
const removePillId = (exerciseId: string) => `remove-exercise-${exerciseId}`;

/** How long a Skip / Hide / Unskip waits for the swapped card to render before giving up on moving focus to it. */
const SESSION_CARD_FOCUS_HANDOFF_MS = 10_000;

const sessionExerciseLocalStateCache = new Map<string, SessionExerciseLocalCacheEntry>();

type SyncQueuedSetLogsAction = (payload: {
  items: Array<{
    id: string;
    clientLogId: string;
    sessionId: string;
    sessionExerciseId: string;
    payload: {
      weight: number;
      reps: number;
      durationSeconds: number | null;
      distance: number | null;
      distanceUnit: FitnessDistanceUnit | null;
      calories: number | null;
      isWarmup: boolean;
      notes: string | null;
      weightUnit: "lbs" | "kg";
    };
  }>;
}) => Promise<ActionResult<{ results: Array<{ queueItemId: string; ok: boolean; serverSetId?: string; error?: string }> }>>;

type SessionExercisePrefill = {
  weight?: number;
  reps?: number;
  durationSeconds?: number;
  weightUnit?: "lbs" | "kg";
};

function areSessionRowClientStateMapsEqual(
  left: Record<string, SessionRowClientState>,
  right: Record<string, SessionRowClientState>,
) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  for (const key of leftKeys) {
    const leftValue = left[key];
    const rightValue = right[key];
    if (!rightValue) {
      return false;
    }
    if (
      leftValue.loggedSetCount !== rightValue.loggedSetCount
      || leftValue.setCountOverrideActive !== rightValue.setCountOverrideActive
      || leftValue.isSkipped !== rightValue.isSkipped
      || leftValue.isSkipOverrideActive !== rightValue.isSkipOverrideActive
      || leftValue.isQuickLogPending !== rightValue.isQuickLogPending
      || leftValue.isSkipPending !== rightValue.isSkipPending
      || leftValue.showWhenCompleted !== rightValue.showWhenCompleted
    ) {
      return false;
    }
  }

  return true;
}

function areSetSnapshotMapsEqual(
  left: Record<string, SetLoggerSeedSet[]>,
  right: Record<string, SetLoggerSeedSet[]>,
) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  for (const key of leftKeys) {
    if (!areSetListsEquivalent(left[key] ?? [], right[key] ?? [])) {
      return false;
    }
  }

  return true;
}

function toPrefillFromQuickLogTarget(
  target: SessionQuickLogTarget | null | undefined,
  fallbackWeightUnit: "lbs" | "kg",
): SessionExercisePrefill | undefined {
  if (!target) {
    return undefined;
  }

  const weight = target.weightMax ?? target.weightMin;
  const reps = target.repsMax ?? target.repsMin;
  const prefill: SessionExercisePrefill = {};
  if (weight !== undefined) {
    prefill.weight = weight;
    prefill.weightUnit = target.weightUnit ?? fallbackWeightUnit;
  }
  if (reps !== undefined) {
    prefill.reps = reps;
  }
  if (target.durationSeconds !== undefined) {
    prefill.durationSeconds = target.durationSeconds;
  }

  return Object.keys(prefill).length > 0 ? prefill : undefined;
}

function toSeedSet(set: SetRow): SetLoggerSeedSet {
  return {
    ...set,
    stableId: resolveStableSetId(set),
    pending: false,
    queueItemId: undefined,
    queueStatus: undefined,
  };
}

function removeSeedSetByStableId(sets: SetLoggerSeedSet[], stableId: string) {
  return sets.filter((set) => resolveStableSetId(set) !== stableId);
}

export type SessionExerciseFocusItem = {
  id: string;
  exerciseId: string;
  name: string;
  isSkipped: boolean;
  defaultUnit: FitnessDistanceUnit | null;
  isCardio: boolean;
  measurementType?: "reps" | "time" | "distance" | "time_distance" | "none" | null;
  primary_muscle?: string | null;
  equipment?: string | null;
  movement_pattern?: string | null;
  useIntervalLanguage: boolean;
  initialEnabledMetrics: {
    reps: boolean;
    weight: boolean;
    time: boolean;
    distance: boolean;
    calories: boolean;
  };
  routineDayExerciseId: string | null;
  planTargetsHash: string | null;
  goalLabel: string;
  prefill?: SessionExercisePrefill;
  quickLogTarget?: SessionQuickLogTarget;
  setFlowQuickLogTargets?: SessionQuickLogTarget[];
  targetHint?: SessionTargetHint;
  progressFill?: ProgressionProgressFill | null;
  progressionFormState?: ProgressionPlaybookFormState | null;
  progressionStepPolicy?: ProgressionStepPolicy | null;
  visiblePromotionStepFields?: PromotionStepFieldId[] | null;
  progressionSelectedMetrics?: Array<"reps" | "weight" | "time" | "distance" | "calories">;
  initialSets: SetRow[];
  loggedSetCount: number;
  targetSetsMin?: number | null;
  targetSetsMax?: number | null;
  image_path?: string | null;
  image_icon_path?: string | null;
  image_howto_path?: string | null;
  slug?: string | null;
  caloriesEstimationMethod?: string | null;
  copilotFeedbackSignal?: SessionCopilotFeedbackSignal | null;
  copilotFeedbackNote?: string | null;
  copilotFeedbackUpdatedAt?: string | null;
  copilotFeedbackEffort?: number | null;
  exerciseTimer?: ExerciseTimerSnapshot;
};

function resolveSessionExerciseTone(args: {
  loggedSetCount: number;
  isSkipped: boolean;
  isCompleted: boolean;
  isAddedToday: boolean;
}) {
  if (args.isCompleted) {
    return "completed";
  }

  if (args.isSkipped) {
    return "attention";
  }

  if (args.loggedSetCount > 0) {
    return "logged";
  }

  if (args.isAddedToday) {
    return "current";
  }

  return "neutral";
}

// Bring the open logger's Log set above the floating Add / Finish dock on short phones, keeping the logger box itself
// on screen (getLoggerRevealShift). Runs after the row anchor; no-op when Log set already shows.
function revealOpenLoggerActions(scrollContainer: HTMLElement, exerciseId: string) {
  const panel = document.querySelector(`[data-testid="session-exercise-panel-${exerciseId}"]`);
  const actions = panel?.querySelector("[data-logger-actions='true']");
  if (!(panel instanceof HTMLElement) || !(actions instanceof HTMLElement)) {
    return;
  }
  const scrollRect = scrollContainer.getBoundingClientRect();
  const dockTop = document.querySelector("[data-app-bottom-dock]")?.getBoundingClientRect().top ?? scrollRect.bottom;
  const shift = getLoggerRevealShift({
    actionsBottom: actions.getBoundingClientRect().bottom,
    panelTop: panel.getBoundingClientRect().top,
    visibleTop: scrollRect.top,
    visibleBottom: Math.min(scrollRect.bottom, dockTop),
  });
  if (shift > 0) {
    scrollContainer.scrollTop += shift;
  }
}

export function SessionExerciseFocus({
  userId,
  sessionId,
  unitLabel,
  cycleLengthDays,
  sessionDayIndex,
  exercises,
  selectedExerciseId,
  onSelectedExerciseIdChange,
  addSetAction,
  syncQueuedSetLogsAction,
  workingWeightActions = null,
  toggleSkipAction,
  removeExerciseAction,
  deleteSetAction,
  updateSessionExerciseCopilotFeedbackAction,
  updateSessionExerciseProgressionAction,
  updateSessionExerciseTimerAction,
  disableDraftPersistence = false,
  bottomDockCenter,
  listFooter,
  liveProgressRef,
  onSetLogged,
}: {
  userId: string;
  sessionId: string;
  unitLabel: string;
  cycleLengthDays?: number | null;
  sessionDayIndex?: number | null;
  exercises: SessionExerciseFocusItem[];
  selectedExerciseId: string | null;
  onSelectedExerciseIdChange: (exerciseId: string | null) => void;
  addSetAction: (payload: AddSetPayload) => Promise<AddSetActionResult>;
  syncQueuedSetLogsAction: SyncQueuedSetLogsAction;
  /** New working weight (v6 PR 9): the four server actions; the prompt, Change and the up-line are hidden when absent. */
  workingWeightActions?: WorkingWeightActions | null;
  toggleSkipAction: (formData: FormData) => Promise<ActionResult>;
  removeExerciseAction: (formData: FormData) => Promise<ActionResult>;
  deleteSetAction: (payload: { sessionId: string; sessionExerciseId: string; setId: string }) => Promise<ActionResult>;
  updateSessionExerciseCopilotFeedbackAction?: (payload: {
    sessionId: string;
    sessionExerciseId: string;
    signal: SessionCopilotFeedbackSignal | null;
    note: string | null;
    effort: number | null;
  }) => Promise<ActionResult<{ signal: SessionCopilotFeedbackSignal | null; note: string | null; effort: number | null; updatedAt: string | null }>>;
  updateSessionExerciseProgressionAction: (formData: FormData) => Promise<ActionResult>;
  updateSessionExerciseTimerAction?: (payload: {
    sessionId: string;
    sessionExerciseId: string;
    command: ExerciseTimerCommand;
  }) => Promise<ActionResult<{ timer: ExerciseTimerSnapshot }>>;
  disableDraftPersistence?: boolean;
  bottomDockCenter?: ReactNode;
  /** Drawn under the exercise list (v6 PR 8: "Add exercise" moved here from the dock). */
  listFooter?: ReactNode;
  /** Read-only snapshot for the finish screen: per-exercise set count (set snapshots, queued sets included) and skip state. Written by an effect; nothing here reads it back. */
  liveProgressRef?: MutableRefObject<SessionFinishedExercise[] | null>;
  /** Called once each time the total of logged sets goes up (a set or Log all was logged, queued sets included). Starts the rest timer. */
  onSetLogged?: () => void;
}) {
  const cachedSessionState = sessionExerciseLocalStateCache.get(sessionId);
  const contract = resolveScreenContract("exerciseLog");
  const surfacePolicy = resolveWorkoutCardSurfacePolicy("current-session", "compact");
  const router = useRouter();
  const [removingExerciseIds, setRemovingExerciseIds] = useState<string[]>([]);
  // A removed row leaves `exercises` after router.refresh(); drop its id then so no stale removing id lingers.
  const listedExerciseIdsKey = exercises.map((exercise) => exercise.id).join(" ");
  useEffect(() => {
    const listed = new Set(listedExerciseIdsKey.split(" "));
    setRemovingExerciseIds((current) => {
      const next = current.filter((id) => listed.has(id));
      return next.length === current.length ? current : next;
    });
  }, [listedExerciseIdsKey]);
  const [persistedLoggerExerciseId, setPersistedLoggerExerciseId] = useState<string | null>(selectedExerciseId);
  const [rowClientStateBySessionExerciseId, setRowClientStateBySessionExerciseId] = useState<Record<string, SessionRowClientState>>(() =>
    cachedSessionState?.rowClientStateBySessionExerciseId
      ? reconcileSessionRowClientState({
          current: cachedSessionState.rowClientStateBySessionExerciseId,
          rows: exercises,
          mergedLoggedSetCount: Object.fromEntries(
            exercises.map((exercise) => [
              exercise.id,
              cachedSessionState.setSnapshotsBySessionExerciseId[exercise.id]?.length
                ?? cachedSessionState.rowClientStateBySessionExerciseId[exercise.id]?.loggedSetCount
                ?? exercise.loggedSetCount,
            ]),
          ),
        })
      : buildInitialSessionRowClientState(exercises),
  );
  const [setSnapshotsBySessionExerciseId, setSetSnapshotsBySessionExerciseId] = useState<Record<string, SetLoggerSeedSet[]>>(() =>
    cachedSessionState?.setSnapshotsBySessionExerciseId
      ? Object.fromEntries(
          exercises.map((exercise) => [
            exercise.id,
            cachedSessionState.setSnapshotsBySessionExerciseId[exercise.id] ?? exercise.initialSets,
          ]),
        )
      : {},
  );
  const [draftStateBySessionExerciseId, setDraftStateBySessionExerciseId] = useState<Record<string, SessionLoggerDraftState>>(
    () => cachedSessionState?.draftStateBySessionExerciseId ?? {},
  );
  const [timerSnapshotsBySessionExerciseId, setTimerSnapshotsBySessionExerciseId] = useState<Record<string, ExerciseTimerSnapshot>>({});
  const [timerVisibilityBySessionExerciseId, setTimerVisibilityBySessionExerciseId] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(exercises
      .filter((exercise) => exercise.exerciseTimer?.enabled)
      .map((exercise) => [exercise.id, true])),
  );
  const [timerTogglePendingIds, setTimerTogglePendingIds] = useState<readonly string[]>([]);
  const [exerciseInfoExerciseId, setExerciseInfoExerciseId] = useState<string | null>(null);
  // The exercise whose More sheet is open (v6 PR 8). The sheet renders inside that exercise's row only.
  const [moreSheetExerciseId, setMoreSheetExerciseId] = useState<string | null>(null);
  const [workingWeightRequest, setWorkingWeightRequest] = useState<WorkingWeightRequest>(null);
  const clearWorkingWeightRequest = useCallback(() => setWorkingWeightRequest(null), []);
  const exerciseInfoSessionExercise = exerciseInfoExerciseId
    ? exercises.find((item) => item.exerciseId === exerciseInfoExerciseId) ?? null
    : null;
  // Swipe between exercises (v6 PR 8): where the touch began, and which exercise should play the slide-in.
  const swipeStartRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const [slide, setSlide] = useState<{ id: string; direction: SwipeDirection } | null>(null);
  const addExerciseHref = `/session/${sessionId}/add-exercise?returnTo=${encodeURIComponent(`/session/${sessionId}`)}`;
  const [answeredFeedbackExerciseIds, setAnsweredFeedbackExerciseIds] = useState<Set<string>>(() => new Set(
    Object.entries(cachedSessionState?.savedFeedbackByExerciseId ?? {})
      .filter(([, feedback]) => hasSavedSessionExerciseFeedback(feedback))
      .map(([exerciseId]) => exerciseId),
  ));
  const [savedFeedbackByExerciseId, setSavedFeedbackByExerciseId] = useState<Record<string, {
    signal: SessionCopilotFeedbackSignal | null;
    note: string | null;
    effort: number | null;
  }>>(() => cachedSessionState?.savedFeedbackByExerciseId ?? {});
  const rowViewModelBySessionExerciseId = useMemo(() => {
    const fallbackWeightUnit = unitLabel === "lbs" ? "lbs" : "kg";
    return new Map(
      exercises.map((exercise) => {
        const snapshotLoggedSetCount = setSnapshotsBySessionExerciseId[exercise.id]?.length;
        const rowClientState = rowClientStateBySessionExerciseId[exercise.id] ?? {
          loggedSetCount: exercise.loggedSetCount,
          setCountOverrideActive: false,
          isSkipped: exercise.isSkipped,
          isSkipOverrideActive: false,
          isQuickLogPending: false,
          isSkipPending: false,
          showWhenCompleted: false,
        };
        const resolvedLoggedSetCount = typeof snapshotLoggedSetCount === "number"
          ? snapshotLoggedSetCount
          : rowClientState.loggedSetCount;
        const setFlowQuickLogTarget = exercise.setFlowQuickLogTargets?.[resolvedLoggedSetCount] ?? null;
        const primaryQuickLogTarget = setFlowQuickLogTarget ?? exercise.quickLogTarget;
        const resolvedTargetHint = exercise.targetHint ?? deriveSessionTargetHint({
          measurementType: exercise.measurementType ?? "reps",
          fallbackWeightUnit,
          stats: null,
          plan: primaryQuickLogTarget ? {
            measurementType: primaryQuickLogTarget.measurementType ?? (exercise.measurementType ?? "reps"),
            setsMin: exercise.targetSetsMin ?? null,
            setsMax: exercise.targetSetsMax ?? null,
            repsMin: primaryQuickLogTarget.repsMin ?? null,
            repsMax: primaryQuickLogTarget.repsMax ?? null,
            weightMin: primaryQuickLogTarget.weightMin ?? null,
            weightMax: primaryQuickLogTarget.weightMax ?? null,
            weightUnit: primaryQuickLogTarget.weightUnit ?? fallbackWeightUnit,
            durationSeconds: primaryQuickLogTarget.durationSeconds ?? null,
            distance: primaryQuickLogTarget.distance ?? null,
            distanceUnit: primaryQuickLogTarget.distanceUnit ?? null,
            calories: primaryQuickLogTarget.calories ?? null,
          } : null,
        });
        const rowViewModel = deriveSessionExerciseRowViewModel({
          exerciseId: exercise.id,
          loggedSetCount: resolvedLoggedSetCount,
          isSkipped: rowClientState.isSkipped,
          isQuickLogPending: rowClientState.isQuickLogPending,
          isSkipPending: rowClientState.isSkipPending,
          targetSetsMin: exercise.targetSetsMin,
          targetSetsMax: exercise.targetSetsMax,
          quickLogTarget: primaryQuickLogTarget,
          quickLogNextTarget: toQuickLogTargetFromSuggestedValues(resolvedTargetHint.suggestedValues),
          quickLogLastTarget: toQuickLogTargetFromSuggestedValues(resolvedTargetHint.lastSuggestedValues),
          quickLogBestTarget: toQuickLogTargetFromSuggestedValues(resolvedTargetHint.recentBestSuggestedValues),
          fallbackWeightUnit,
        });

        return [exercise.id, rowViewModel] as const;
      }),
    );
  }, [exercises, rowClientStateBySessionExerciseId, setSnapshotsBySessionExerciseId, unitLabel]);
  const toast = useToast();
  // Remove from workout is offered only online, before any set is logged and while no Log set request is in flight.
  // The server re-checks the set count (removeExerciseAction); these refs let the confirm re-check the latest state.
  const isOnline = useIsOnline();
  const [loggerSavingIds, setLoggerSavingIds] = useState<string[]>([]);
  const handleLoggerSavingChange = useCallback((exerciseId: string, pending: boolean) => {
    setLoggerSavingIds((current) => {
      const has = current.includes(exerciseId);
      if (pending) return has ? current : [...current, exerciseId];
      return has ? current.filter((id) => id !== exerciseId) : current;
    });
  }, []);
  // Skip / Hide / Unskip swaps the card (full <-> compact), which unmounts the button that had focus. Remember where
  // focus belongs on the new card (its restore action, or its More button) and move it there once that card renders.
  const pendingCardFocusRef = useRef<{ exerciseId: string; target: "restore" | "more"; at: number } | null>(null);
  const requestCardFocus = useCallback((exerciseId: string, target: "restore" | "more") => {
    pendingCardFocusRef.current = { exerciseId, target, at: Date.now() };
  }, []);
  useEffect(() => {
    const pending = pendingCardFocusRef.current;
    if (!pending || typeof document === "undefined") {
      return;
    }
    if (Date.now() - pending.at > SESSION_CARD_FOCUS_HANDOFF_MS) {
      pendingCardFocusRef.current = null;
      return;
    }
    const row = document.querySelector<HTMLElement>(`[data-session-exercise-row-id="${pending.exerciseId}"]`);
    const selector = pending.target === "restore" ? '[data-session-restore="true"]' : '[data-session-more="true"] [data-menu-trigger]';
    const target = row?.querySelector<HTMLElement>(selector);
    if (!row || !target) {
      return;
    }
    pendingCardFocusRef.current = null;
    const active = document.activeElement;
    // Never steal focus the person already moved somewhere else on the page.
    if (active && active !== document.body && active.isConnected && !row.contains(active)) {
      return;
    }
    target.focus();
  });
  const removeGuardRef = useRef({ savingIds: loggerSavingIds, rows: rowViewModelBySessionExerciseId });
  useEffect(() => {
    removeGuardRef.current = { savingIds: loggerSavingIds, rows: rowViewModelBySessionExerciseId };
  }, [loggerSavingIds, rowViewModelBySessionExerciseId]);

  useEffect(() => {
    if (!liveProgressRef) {
      return;
    }
    liveProgressRef.current = exercises.map((exercise) => ({
      loggedSetCount: setSnapshotsBySessionExerciseId[exercise.id]?.length
        ?? rowClientStateBySessionExerciseId[exercise.id]?.loggedSetCount
        ?? exercise.loggedSetCount,
      isSkipped: rowClientStateBySessionExerciseId[exercise.id]?.isSkipped ?? exercise.isSkipped,
      id: exercise.id,
      name: exercise.name,
      sets: toSessionSummarySets(setSnapshotsBySessionExerciseId[exercise.id] ?? exercise.initialSets),
    }));
  }, [exercises, liveProgressRef, rowClientStateBySessionExerciseId, setSnapshotsBySessionExerciseId]);

  // Rest timer trigger: compare the total of set snapshots with the previous render (never fires on the first one).
  // The snapshot map starts empty and is filled by an effect after mount, so fall back to each exercise's server sets:
  // otherwise the first fill (0 -> N) reads as "a set was just logged" and a rest starts on page load.
  const loggedSetTotal = exercises.reduce(
    (total, exercise) => total + (setSnapshotsBySessionExerciseId[exercise.id] ?? exercise.initialSets).length,
    0,
  );
  const previousLoggedSetTotalRef = useRef<number | null>(null);
  const onSetLoggedRef = useRef(onSetLogged);
  useEffect(() => {
    onSetLoggedRef.current = onSetLogged;
  }, [onSetLogged]);
  useEffect(() => {
    const previous = previousLoggedSetTotalRef.current;
    previousLoggedSetTotalRef.current = loggedSetTotal;
    if (didLogNewSet(previous, loggedSetTotal)) {
      onSetLoggedRef.current?.();
    }
  }, [loggedSetTotal]);

  // Snapshot of the latest `exercises` prop for use inside the skip-toggle
  // sync engine's callbacks (registered in a mount-scoped effect below, see
  // `skipToggleEngineEffectDeps`), so a terminal-replay-failure rollback can
  // read the true last-known-server `isSkipped` value without re-running
  // that effect on every `exercises` change.
  const exercisesRef = useRef(exercises);
  useEffect(() => {
    exercisesRef.current = exercises;
  }, [exercises]);

  useEffect(() => {
    sessionExerciseLocalStateCache.set(sessionId, {
      rowClientStateBySessionExerciseId,
      setSnapshotsBySessionExerciseId,
      draftStateBySessionExerciseId,
      savedFeedbackByExerciseId,
    });
  }, [draftStateBySessionExerciseId, rowClientStateBySessionExerciseId, savedFeedbackByExerciseId, sessionId, setSnapshotsBySessionExerciseId]);
  useEffect(() => {
    if (!selectedExerciseId) {
      return;
    }
    setPersistedLoggerExerciseId(selectedExerciseId);
  }, [selectedExerciseId]);

  // Keep the newly-expanded exercise row anchored in the viewport. Mirrors
  // the Edit Day expand-anchor effect in EditableRoutineDayExerciseList.tsx
  // (double rAF + scrollDockAwareIntoView against the shared
  // [data-app-scroll-container] nested scroll container). Gated by
  // shouldAnchorExpandedSessionExercise so it only fires on a genuine
  // expand/switch transition of `selectedExerciseId` itself -- never on an
  // unrelated rerender (a sibling exercise's timer tick, A3's skip-reconcile
  // effect, etc.), since those never change this prop.
  const previousSelectedExerciseIdRef = useRef<string | null>(selectedExerciseId);
  useEffect(() => {
    const previousSelectedExerciseId = previousSelectedExerciseIdRef.current;
    previousSelectedExerciseIdRef.current = selectedExerciseId;

    if (!selectedExerciseId || !shouldAnchorExpandedSessionExercise(previousSelectedExerciseId, selectedExerciseId)) {
      return;
    }

    let frameA = 0;
    let frameB = 0;

    frameA = window.requestAnimationFrame(() => {
      frameB = window.requestAnimationFrame(() => {
        const scrollContainer = document.querySelector("[data-app-scroll-container='true']");
        const activeRow = document.querySelector(`[data-session-exercise-row-id="${selectedExerciseId}"]`);

        if (!(scrollContainer instanceof HTMLElement) || !(activeRow instanceof HTMLElement)) {
          return;
        }

        scrollDockAwareIntoView(scrollContainer, activeRow);
        revealOpenLoggerActions(scrollContainer, selectedExerciseId);
      });
    });

    return () => {
      window.cancelAnimationFrame(frameA);
      window.cancelAnimationFrame(frameB);
    };
  }, [selectedExerciseId]);

  // A logger that is already open when the workout loads gets the same Log set reveal once (no row anchor: the page
  // keeps its own starting scroll otherwise).
  const initialOpenExerciseIdRef = useRef(selectedExerciseId);
  useEffect(() => {
    const openExerciseId = initialOpenExerciseIdRef.current;
    if (!openExerciseId) {
      return;
    }
    let frameA = 0;
    let frameB = 0;
    frameA = window.requestAnimationFrame(() => {
      frameB = window.requestAnimationFrame(() => {
        const scrollContainer = document.querySelector("[data-app-scroll-container='true']");
        if (scrollContainer instanceof HTMLElement) {
          revealOpenLoggerActions(scrollContainer, openExerciseId);
        }
      });
    });
    return () => {
      window.cancelAnimationFrame(frameA);
      window.cancelAnimationFrame(frameB);
    };
  }, []);

  const patchRowState = useCallback((
    sessionExerciseId: string,
    patch: (previous: SessionRowClientState) => SessionRowClientState,
  ) => {
    setRowClientStateBySessionExerciseId((current) => {
      const exercise = exercises.find((item) => item.id === sessionExerciseId);
      if (!exercise) {
        return current;
      }
      const previous = current[sessionExerciseId] ?? {
        loggedSetCount: exercise.loggedSetCount,
        setCountOverrideActive: false,
        isSkipped: exercise.isSkipped,
        isSkipOverrideActive: false,
        isQuickLogPending: false,
        isSkipPending: false,
        showWhenCompleted: false,
      };
      const next = patch(previous);
      if (next === previous) {
        return current;
      }
      return {
        ...current,
        [sessionExerciseId]: next,
      };
    });
  }, [exercises]);

  // Skip-toggle offline replay worker: one engine instance per mounted
  // session view (not per-exercise-card, unlike the existing set-log
  // sync engine in SessionTimers.tsx -- a skip command can be queued for an
  // exercise whose card isn't currently expanded/mounted, so the replay
  // worker has to live at this level instead). See
  // skip-toggle-sync-engine.ts for the replay/backoff/terminal-classification
  // logic itself; this effect only wires it to this component's UI state.
  useEffect(() => {
    const engine = createSkipToggleSyncEngine({
      userId,
      toggleSkipAction,
      readPendingSkipToggles,
      claimSkipToggleQueueItemForSync,
      removeSkipToggleQueueItemIfCurrent,
      scheduleSkipToggleRetryIfCurrent,
      onItemSynced: () => {
        // No forced state change needed here: isSkipOverrideActive (owned by
        // sessionRowClientState.ts, untouched by this feature) already
        // self-clears once the next `exercises` prop refresh reflects the
        // now-confirmed server value. Forcing it here would risk racing a
        // newer optimistic patch already applied for a subsequent toggle.
      },
      onTerminalFailure: ({ item, error }) => {
        // Roll back to the last-known-server value using the exact same
        // patchRowState shape as the existing resolved-{ok:false} rollback
        // in handleSkipToggle below -- one rollback shape, not two.
        const serverExercise = exercisesRef.current.find((exercise) => exercise.id === item.sessionExerciseId);
        if (serverExercise) {
          patchRowState(item.sessionExerciseId, (current) => ({
            ...current,
            isSkipped: serverExercise.isSkipped,
            isSkipOverrideActive: true,
            isSkipPending: false,
          }));
        }
        toast.error(`Could not save: ${error}`);
      },
      onUnexpectedError: () => {
        // Deliberately observable (not a silently-swallowed catch) even
        // though there is nothing actionable to do beyond letting the next
        // tick retry: the item's persisted status is untouched by an
        // unexpected failure, so it remains pending.
      },
    });

    engine.start();
    return () => engine.stop();
  }, [patchRowState, toast, toggleSkipAction, userId]);

  // A collapsed row's quick log queues the set offline while no SetLoggerCard (and so no set-log sync engine)
  // is mounted; this session-level worker replays the queue then. See useSessionSetLogSync.
  const serverSetsFor = (sessionExerciseId: string) => exercises.find((exercise) => exercise.id === sessionExerciseId)?.initialSets;
  useSessionSetLogSync({
    userId,
    enabled: shouldRunSessionSetLogSync({
      selectedExerciseId,
      exerciseIds: exercises.map((exercise) => exercise.id),
    }),
    syncSetLogsAction: syncQueuedSetLogsAction,
    onItemSynced: ({ item, serverSetId }) => {
      setSetSnapshotsBySessionExerciseId((current) => applySyncedItemToSnapshotMap(current, item, serverSetId, userId, serverSetsFor));
    },
    onQueuedSetsRead: (queued) => {
      setSetSnapshotsBySessionExerciseId((current) => (
        reconcileSnapshotMapQueueStatuses(seedQueuedSetsIntoSnapshots(current, queued, serverSetsFor), queued)
      ));
    },
  });

  useEffect(() => {
    setRowClientStateBySessionExerciseId((current) => {
      const mergedCountState = mergeLoggedSetCountState(
        Object.fromEntries(
          Object.entries(current).map(([exerciseId, rowState]) => [exerciseId, rowState.loggedSetCount]),
        ),
        exercises,
      );
      const next = reconcileSessionRowClientState({
        current,
        rows: exercises,
        mergedLoggedSetCount: mergedCountState,
      });
      return areSessionRowClientStateMapsEqual(current, next) ? current : next;
    });
  }, [exercises]);

  useEffect(() => {
    setSetSnapshotsBySessionExerciseId((current) => {
      const next: Record<string, SetLoggerSeedSet[]> = {};
      for (const exercise of exercises) {
        next[exercise.id] = current[exercise.id] ?? exercise.initialSets;
      }
      return areSetSnapshotMapsEqual(current, next) ? current : next;
    });
  }, [exercises]);

  useEffect(() => {
    setDraftStateBySessionExerciseId((current) => {
      const next = Object.fromEntries(
        exercises
          .map((exercise) => {
            const draftState = current[exercise.id];
            return draftState ? [exercise.id, draftState] : null;
          })
          .filter((entry): entry is [string, SessionLoggerDraftState] => entry !== null),
      );

      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [exercises]);

  useEffect(() => {
    const availableExerciseIds = new Set(exercises.map((exercise) => exercise.id));

    setSavedFeedbackByExerciseId((current) => {
      const next = Object.fromEntries(
        Object.entries(current).filter(([exerciseId]) => availableExerciseIds.has(exerciseId)),
      );
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
    setAnsweredFeedbackExerciseIds((current) => {
      const next = new Set([...current].filter((exerciseId) => availableExerciseIds.has(exerciseId)));
      return next.size === current.size ? current : next;
    });
  }, [exercises]);

  useEffect(() => {
    setRowClientStateBySessionExerciseId((current) => {
      const next = Object.fromEntries(
        exercises.map((exercise) => {
          const previous = current[exercise.id] ?? {
            loggedSetCount: exercise.loggedSetCount,
            setCountOverrideActive: false,
            isSkipped: exercise.isSkipped,
            isSkipOverrideActive: false,
            isQuickLogPending: false,
            isSkipPending: false,
            showWhenCompleted: false,
          };
          const snapshotLoggedSetCount = setSnapshotsBySessionExerciseId[exercise.id]?.length;
          const resolvedLoggedSetCount = typeof snapshotLoggedSetCount === "number"
            ? snapshotLoggedSetCount
            : previous.loggedSetCount;

          return [exercise.id, {
            ...previous,
            loggedSetCount: resolvedLoggedSetCount,
            setCountOverrideActive: resolvedLoggedSetCount !== exercise.loggedSetCount || previous.setCountOverrideActive,
          } satisfies SessionRowClientState];
        }),
      );

      return areSessionRowClientStateMapsEqual(current, next) ? current : next;
    });
  }, [exercises, setSnapshotsBySessionExerciseId]);

  const handleSetCountChange = useCallback((exerciseId: string, count: number) => {
    patchRowState(exerciseId, (existing) => {
      const exercise = exercises.find((item) => item.id === exerciseId);
      const nextShowWhenCompleted = exercise
        ? deriveCompletedVisibilityOverride({
            previousLoggedSetCount: existing.loggedSetCount,
            nextLoggedSetCount: count,
            isSkipped: existing.isSkipped,
            targetSetsMin: exercise.targetSetsMin,
            targetSetsMax: exercise.targetSetsMax,
            previousShowWhenCompleted: existing.showWhenCompleted,
            retainWhenFirstCompleted: !answeredFeedbackExerciseIds.has(exercise.id) && !hasSavedSessionExerciseFeedback({
              signal: exercise.copilotFeedbackSignal,
              note: exercise.copilotFeedbackNote,
              effort: exercise.copilotFeedbackEffort,
            }),
          })
        : existing.showWhenCompleted;

      if (existing.loggedSetCount === count && existing.showWhenCompleted === nextShowWhenCompleted) {
        return existing;
      }

      return {
        ...existing,
        loggedSetCount: count,
        setCountOverrideActive: true,
        showWhenCompleted: nextShowWhenCompleted,
      };
    });
  }, [answeredFeedbackExerciseIds, exercises, patchRowState]);

  const toggleExercise = useCallback((exerciseId: string) => {
    setPersistedLoggerExerciseId(exerciseId);
    const exercise = exercises.find((item) => item.id === exerciseId);
    const clientRowState = rowClientStateBySessionExerciseId[exerciseId];
    const rowViewModel = rowViewModelBySessionExerciseId.get(exerciseId);
    const progressState = exercise ? deriveSessionExerciseProgressState({
      loggedSetCount: clientRowState?.loggedSetCount ?? exercise.loggedSetCount,
      isSkipped: clientRowState?.isSkipped ?? exercise.isSkipped,
      targetSetsMin: exercise.targetSetsMin,
      targetSetsMax: exercise.targetSetsMax,
    }) : null;
    const isOpeningExercise = selectedExerciseId !== exerciseId;
    const shouldRetainCompletedCard = Boolean(exercise) && !answeredFeedbackExerciseIds.has(exerciseId) && !hasSavedSessionExerciseFeedback({
      signal: exercise?.copilotFeedbackSignal,
      note: exercise?.copilotFeedbackNote,
      effort: exercise?.copilotFeedbackEffort,
    });
    const isActuallySkipped = clientRowState?.isSkipped ?? exercise?.isSkipped ?? false;

    if (isOpeningExercise && progressState?.isGoalCompleted && !rowViewModel?.isSkipped) {
      patchRowState(exerciseId, (current) => ({
        ...current,
        showWhenCompleted: true,
      }));
      onSelectedExerciseIdChange(exerciseId);
      return;
    }

    if (isActuallySkipped) {
      return;
    }
    if (!isOpeningExercise && progressState?.isGoalCompleted) {
      patchRowState(exerciseId, (current) => ({
        ...current,
        showWhenCompleted: shouldRetainCompletedCard,
      }));
    }
    onSelectedExerciseIdChange(selectedExerciseId === exerciseId ? null : exerciseId);
  }, [answeredFeedbackExerciseIds, exercises, onSelectedExerciseIdChange, patchRowState, rowClientStateBySessionExerciseId, rowViewModelBySessionExerciseId, selectedExerciseId]);

  // Auto-advance (SIMPLIFY #5): the logger reports each saved Log set tap; the one that reaches the plan closes this card
  // and opens the next unfinished exercise. Read from a ref so a save that lands after the user moved on never yanks
  // the selection back.
  const autoAdvanceStateRef = useRef({ selectedExerciseId, rowClientStateBySessionExerciseId, setSnapshotsBySessionExerciseId });
  autoAdvanceStateRef.current = { selectedExerciseId, rowClientStateBySessionExerciseId, setSnapshotsBySessionExerciseId };
  const handleLoggerSetSaved = useCallback((exerciseId: string, savedSetCount: number) => {
    const {
      selectedExerciseId: openExerciseId,
      rowClientStateBySessionExerciseId: rowStates,
      setSnapshotsBySessionExerciseId: setSnapshots,
    } = autoAdvanceStateRef.current;
    if (openExerciseId !== exerciseId) {
      return;
    }
    const exercise = exercises.find((item) => item.id === exerciseId);
    if (!exercise) {
      return;
    }
    const { goalSetTarget } = deriveSessionExerciseProgressState({
      loggedSetCount: savedSetCount,
      isSkipped: false,
      targetSetsMin: exercise.targetSetsMin,
      targetSetsMax: exercise.targetSetsMax,
    });
    if (!isLastPlannedSet(savedSetCount, goalSetTarget)) {
      return;
    }

    const nextExerciseId = findNextUnfinishedExerciseId(exercises.map((item) => {
      const isSkipped = rowStates[item.id]?.isSkipped ?? item.isSkipped;
      const loggedSetCount = item.id === exerciseId
        ? savedSetCount
        : (setSnapshots[item.id]?.length ?? rowStates[item.id]?.loggedSetCount ?? item.loggedSetCount);
      return {
        id: item.id,
        isSkipped,
        isGoalCompleted: deriveSessionExerciseProgressState({
          loggedSetCount,
          isSkipped,
          targetSetsMin: item.targetSetsMin,
          targetSetsMax: item.targetSetsMax,
        }).isGoalCompleted,
      };
    }), exerciseId);

    // Close exactly as a header tap on a done card does: keep it on screen while its feedback is still unanswered.
    handleSetCountChange(exerciseId, savedSetCount);
    const shouldRetainCompletedCard = !answeredFeedbackExerciseIds.has(exerciseId) && !hasSavedSessionExerciseFeedback({
      signal: exercise.copilotFeedbackSignal,
      note: exercise.copilotFeedbackNote,
      effort: exercise.copilotFeedbackEffort,
    });
    patchRowState(exerciseId, (current) => ({ ...current, showWhenCompleted: shouldRetainCompletedCard }));
    if (nextExerciseId) {
      setPersistedLoggerExerciseId(nextExerciseId);
    }
    onSelectedExerciseIdChange(nextExerciseId);
  }, [answeredFeedbackExerciseIds, exercises, handleSetCountChange, onSelectedExerciseIdChange, patchRowState]);

  // The exercise timer is shown or hidden from the card's More menu (SIMPLIFY #4): the open logger keeps only Warm-up
  // and Failure. Turning it on enables the server timer; a failed toggle shows the in-flow notice and changes nothing.
  const handleExerciseTimerToggle = useCallback(async (exerciseId: string, nextVisible: boolean) => {
    if (!updateSessionExerciseTimerAction) {
      return;
    }
    setTimerTogglePendingIds((current) => (current.includes(exerciseId) ? current : [...current, exerciseId]));
    try {
      const result = await updateSessionExerciseTimerAction({
        sessionId,
        sessionExerciseId: exerciseId,
        command: nextVisible ? "enable" : "disable",
      });
      if (!result.ok || !result.data?.timer) {
        toast.error((!result.ok && result.error) || "Could not update exercise timer.");
        return;
      }
      const nextTimer = result.data.timer;
      setTimerSnapshotsBySessionExerciseId((current) => ({ ...current, [exerciseId]: nextTimer }));
      setTimerVisibilityBySessionExerciseId((current) => ({ ...current, [exerciseId]: nextVisible }));
    } catch {
      toast.error("Could not update exercise timer.");
    } finally {
      setTimerTogglePendingIds((current) => current.filter((id) => id !== exerciseId));
    }
  }, [sessionId, toast, updateSessionExerciseTimerAction]);

  // Holds the latest handleSkipToggle so the Undo action in its own success toast can call it again.
  const handleSkipToggleRef = useRef<((...args: [string, boolean, boolean, boolean, boolean, boolean, number]) => Promise<void>) | null>(null);
  const handleSkipToggle = useCallback(async (
    exerciseId: string,
    previousSkipped: boolean,
    previousHidden: boolean,
    isGoalCompleted: boolean,
    isQuickLogPending: boolean,
    isSkipPending: boolean,
    loggedSetCount: number,
  ) => {
    if (isQuickLogPending || isSkipPending) {
      return;
    }

    if (isGoalCompleted && !previousSkipped) {
      const nextShowWhenCompleted = previousHidden;
      requestCardFocus(exerciseId, nextShowWhenCompleted ? "more" : "restore");
      patchRowState(exerciseId, (current) => ({
        ...current,
        showWhenCompleted: nextShowWhenCompleted,
      }));
      if (selectedExerciseId === exerciseId) {
        onSelectedExerciseIdChange(null);
      }
      return;
    }

    const nextSkipped = !previousSkipped;
    requestCardFocus(exerciseId, nextSkipped ? "restore" : "more");
    // isSkipOverrideActive marks this row's isSkipped as a locally-known,
    // authoritative value: reconcileSessionRowClientState will preserve it
    // against a stale `exercises` prop (e.g. from an unrelated timer
    // revalidate) until the server-provided row actually agrees, at which
    // point the override clears itself. See sessionRowClientState.ts.
    patchRowState(exerciseId, (current) => ({
      ...current,
      isSkipped: nextSkipped,
      isSkipOverrideActive: true,
      isSkipPending: true,
    }));

    // Durability path: queue the ABSOLUTE desired state (`nextSkipped`) for
    // offline replay. Used both when we know we're offline up front and when
    // `toggleSkipAction` throws (genuine transport failure) below. Unlike a
    // resolved `{ ok: false }` (an explicit server rejection -- reconciled
    // immediately, never queued), this keeps the optimistic value on screen
    // quietly (show/hide/skip never raises a notice, Zac 2026-11-23) instead of
    // losing the mutation or rolling back a change the user actually made.
    const enqueueForOfflineReplay = async () => {
      try {
        const queued = await enqueueSkipToggle({
          userId,
          sessionId,
          sessionExerciseId: exerciseId,
          desiredSkipped: nextSkipped,
        });
        if (!queued) {
          // enqueue itself failed (e.g. IndexedDB unavailable) -- there is
          // nowhere durable to hold this intent, so roll back rather than
          // leave a phantom local-only state that nothing will ever retry.
          patchRowState(exerciseId, (current) => ({
            ...current,
            isSkipped: previousSkipped,
            isSkipOverrideActive: true,
            isSkipPending: false,
          }));
          toast.error("Could not queue change for sync.");
        }
      } catch {
        patchRowState(exerciseId, (current) => ({
          ...current,
          isSkipped: previousSkipped,
          isSkipOverrideActive: true,
          isSkipPending: false,
        }));
        toast.error("Could not queue change for sync.");
      }
    };

    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (isOffline) {
      try {
        await enqueueForOfflineReplay();
      } finally {
        patchRowState(exerciseId, (current) => ({
          ...current,
          isSkipPending: false,
        }));
      }
      return;
    }

    try {
      const formData = new FormData();
      formData.set("sessionId", sessionId);
      formData.set("sessionExerciseId", exerciseId);
      formData.set("nextSkipped", String(nextSkipped));
      const result = await toggleSkipAction(formData);
      // Success is silent (the card itself changes); only a refusal raises the in-flow error notice.
      if (!result.ok) {
        toast.error(result.error || "Could not update skip state.");
      }

      if (result.ok) {
        if (nextSkipped && selectedExerciseId === exerciseId) {
          onSelectedExerciseIdChange(null);
        }
        if (nextSkipped) {
          // v6 PR 8: "Skip for today" offers Undo (a skip is a reversible toggle, so Undo is the opposite toggle).
          toast.info("Skipped for today.", {
            durationMs: 5000,
            pill: true,
            action: {
              label: "Undo",
              onClick: () => {
                void handleSkipToggleRef.current?.(exerciseId, true, previousHidden, isGoalCompleted, false, false, loggedSetCount);
              },
            },
          });
        }
      } else {
        // Explicit server rejection (validation/auth/completed-session/etc)
        // is NOT a transport failure -- reconcile immediately, do not queue
        // a mutation the server has already explicitly refused.
        patchRowState(exerciseId, (current) => ({
          ...current,
          isSkipped: previousSkipped,
          isSkipOverrideActive: true,
          isSkipPending: false,
        }));
      }
    } catch {
      // Genuine thrown transport failure (dropped connection, aborted
      // fetch, Next.js server-action RPC failure) -- this is the bug this
      // feature fixes: previously there was no catch here at all, so the
      // optimistic patch above silently stood as a phantom "success" that
      // was never sent and never retried. Now it durably queues instead.
      await enqueueForOfflineReplay();
    } finally {
      patchRowState(exerciseId, (current) => ({
        ...current,
        isSkipPending: false,
      }));
    }
  }, [onSelectedExerciseIdChange, patchRowState, requestCardFocus, selectedExerciseId, sessionId, toast, toggleSkipAction, userId]);
  useEffect(() => {
    handleSkipToggleRef.current = handleSkipToggle;
  }, [handleSkipToggle]);

  // Remove from workout (More menu). Online only: it deletes the session row, so there is no offline queue for it. The
  // row collapses at once. v6 PR 11: Undo replaces the confirm (like delete set): the server delete runs after the Undo
  // window, Undo cancels it. Swap passes `undo: false` (it sends the person straight to Add exercise, so it commits now).
  // Either way the row comes back with an error notice if the server refuses.
  const deferredRemovesRef = useRef(createDeferredCommitQueue());
  const dismissToastRef = useRef(toast.dismiss);
  dismissToastRef.current = toast.dismiss;
  const handleRemoveExercise = useCallback(async (exerciseId: string, options: { undo?: boolean } = {}): Promise<boolean> => {
    if (removingExerciseIds.includes(exerciseId)) {
      return false;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast.error("Removing an exercise needs a connection.");
      return false;
    }
    const guard = removeGuardRef.current;
    const guardRow = guard.rows.get(exerciseId);
    if (guard.savingIds.includes(exerciseId) || guardRow?.isQuickLogPending) {
      toast.error("A set is still saving. Try again in a moment.");
      return false;
    }
    if ((guardRow?.loggedSetCount ?? 0) > 0) {
      toast.error(REMOVE_EXERCISE_HAS_SETS_ERROR);
      return false;
    }

    const restore = () => setRemovingExerciseIds((current) => current.filter((id) => id !== exerciseId));
    setRemovingExerciseIds((current) => [...current, exerciseId]);
    if (selectedExerciseId === exerciseId) {
      onSelectedExerciseIdChange(null);
    }

    const commitRemove = async (): Promise<boolean> => {
    try {
      const formData = new FormData();
      formData.set("sessionId", sessionId);
      formData.set("sessionExerciseId", exerciseId);
      const result = await removeExerciseAction(formData);
      if (!result.ok) {
        restore();
        toast.error(result.error || "Could not remove exercise.");
        return false;
      }
      // Success: the id is dropped by the prune effect once the refresh no longer lists the row (dropping it here would
      // flash the row back until the refresh lands).
      router.refresh();
      return true;
    } catch {
      restore();
      toast.error("Could not remove exercise.");
      return false;
    }
    };

    if (options.undo === false) {
      return commitRemove();
    }
    haptic("warn");
    deferredRemovesRef.current.schedule(exerciseId, () => {
      void commitRemove().then((ok) => {
        if (!ok) haptic("warn");
      });
    }, UNDO_REMOVE_WINDOW_MS);
    toast.info("Exercise removed.", {
      id: removePillId(exerciseId),
      durationMs: UNDO_REMOVE_WINDOW_MS,
      pill: true,
      action: {
        label: "Undo",
        onClick: () => {
          if (deferredRemovesRef.current.cancel(exerciseId)) restore();
        },
      },
    });
    return true;
  }, [onSelectedExerciseIdChange, removeExerciseAction, removingExerciseIds, router, selectedExerciseId, sessionId, toast]);
  // Leaving the screen commits every remove still waiting, so an unfinished Undo window never loses the person's choice.
  useEffect(() => {
    const queue = deferredRemovesRef.current;
    return () => {
      // The pill lives above this screen (in the root toast provider), so it is dismissed with the commit: its Undo could
      // no longer bring the exercise back.
      for (const key of queue.flushAll()) dismissToastRef.current(removePillId(key));
    };
  }, []);

  // v6 PR 8: when an exercise is finished and its sets carry "How was it?" answers, save the roll-up as that exercise's
  // feedback (same action the post-exercise prompt uses, so no new column). The short delay lets the last set's answer
  // arrive after the set that finishes the exercise; if the save fails the normal prompt still asks.
  const setFeelContext = useWorkoutSetFeel();
  const rolledUpFeedbackIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!updateSessionExerciseCopilotFeedbackAction) {
      return;
    }
    const pending = exercises.flatMap((exercise) => {
      if (rolledUpFeedbackIdsRef.current.has(exercise.id) || answeredFeedbackExerciseIds.has(exercise.id)) {
        return [];
      }
      const saved = savedFeedbackByExerciseId[exercise.id] ?? {
        signal: exercise.copilotFeedbackSignal,
        note: exercise.copilotFeedbackNote,
        effort: exercise.copilotFeedbackEffort,
      };
      if (hasSavedSessionExerciseFeedback(saved)) {
        return [];
      }
      const clientRow = rowClientStateBySessionExerciseId[exercise.id];
      const progress = deriveSessionExerciseProgressState({
        loggedSetCount: clientRow?.loggedSetCount ?? exercise.loggedSetCount,
        isSkipped: clientRow?.isSkipped ?? exercise.isSkipped,
        targetSetsMin: exercise.targetSetsMin,
        targetSetsMax: exercise.targetSetsMax,
      });
      if (!progress.isGoalCompleted) {
        return [];
      }
      const setIds = Object.keys(setFeelContext.exerciseOfSet).filter((setId) => setFeelContext.exerciseOfSet[setId] === exercise.id);
      const signal = rollUpSetFeel(
        setIds.flatMap((setId) => (setFeelContext.feels[setId] ? [setFeelContext.feels[setId]] : [])),
        setIds.flatMap((setId) => (setFeelContext.flags[setId] ? [setFeelContext.flags[setId]] : [])),
      );
      return signal ? [{ exerciseId: exercise.id, signal }] : [];
    });
    if (pending.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      for (const { exerciseId, signal } of pending) {
        rolledUpFeedbackIdsRef.current.add(exerciseId);
        void updateSessionExerciseCopilotFeedbackAction({ sessionId, sessionExerciseId: exerciseId, signal, note: null, effort: null })
          .then((result) => {
            if (!result.ok) {
              rolledUpFeedbackIdsRef.current.delete(exerciseId);
              return;
            }
            setAnsweredFeedbackExerciseIds((current) => new Set([...current, exerciseId]));
            setSavedFeedbackByExerciseId((current) => ({
              ...current,
              [exerciseId]: { signal: result.data?.signal ?? signal, note: result.data?.note ?? null, effort: result.data?.effort ?? null },
            }));
          })
          .catch(() => {
            rolledUpFeedbackIdsRef.current.delete(exerciseId);
          });
      }
    }, SET_FEEL_ROLLUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [answeredFeedbackExerciseIds, exercises, rowClientStateBySessionExerciseId, savedFeedbackByExerciseId, sessionId, setFeelContext, updateSessionExerciseCopilotFeedbackAction]);

  // v6 PR 8: one progress segment per exercise, read from the same row state the list below uses.
  const workoutProgressItems: WorkoutProgressItem[] = exercises.map((exercise) => {
    const rowViewModel = rowViewModelBySessionExerciseId.get(exercise.id);
    return {
      id: exercise.id,
      loggedSetCount: rowViewModel?.loggedSetCount ?? exercise.loggedSetCount,
      targetSets: exercise.targetSetsMax ?? exercise.targetSetsMin ?? null,
      isSkipped: rowViewModel?.isSkipped ?? exercise.isSkipped,
    };
  });

  const handleSwipeStart = (event: React.TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    swipeStartRef.current = touch && !isSwipeIgnoredTarget(event.target)
      ? { x: touch.clientX, y: touch.clientY, at: Date.now() }
      : null;
  };
  const handleSwipeEnd = (event: React.TouchEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || !selectedExerciseId) {
      return;
    }
    const direction = resolveSwipe({ dx: touch.clientX - start.x, dy: touch.clientY - start.y, durationMs: Date.now() - start.at });
    const targetId = direction
      ? resolveSwipeTarget(workoutProgressItems.map((item) => ({ id: item.id, isSkipped: item.isSkipped })), selectedExerciseId, direction)
      : null;
    if (direction && targetId) {
      setSlide({ id: targetId, direction });
      toggleExercise(targetId);
    }
  };

  return (
    <div className={appTokens.currentSessionFocusStack} data-row-interaction={contract.rowInteraction}>
      <WorkoutProgressHeader
        items={workoutProgressItems}
        selectedExerciseId={selectedExerciseId}
        onOpenMore={selectedExerciseId ? () => setMoreSheetExerciseId(selectedExerciseId) : undefined}
      />
      {/* 8px between cards: each SessionExerciseBlock carries pb-2, the list adds nothing (a collapsing removed row
          leaves no gap behind). */}
      <ul className="flex flex-col" data-workout-swipe-area="true" onTouchStart={handleSwipeStart} onTouchEnd={handleSwipeEnd} onTouchCancel={() => { swipeStartRef.current = null; }}>
        {exercises.map((exercise) => {
          const isRemoving = removingExerciseIds.includes(exercise.id);
          const isExpanded = selectedExerciseId === exercise.id;
          const isStretchHub = isStretchHubExercise(exercise);
          const clientRowState = rowClientStateBySessionExerciseId[exercise.id];
          const currentExerciseSets = setSnapshotsBySessionExerciseId[exercise.id] ?? exercise.initialSets;
          const currentExerciseTimer = timerSnapshotsBySessionExerciseId[exercise.id] ?? exercise.exerciseTimer ?? {
            enabled: false,
            mode: "count_up" as const,
            targetSeconds: null,
            elapsedSeconds: 0,
            status: "idle" as const,
            startedAt: null,
            completedAt: null,
          };
          const isExerciseTimerVisible = currentExerciseTimer.enabled === true
            && (timerVisibilityBySessionExerciseId[exercise.id] ?? true);
          const recoveryTimingInsight = buildRecoveryTimingInsight(currentExerciseSets);
          const snapshotLoggedSetCount = setSnapshotsBySessionExerciseId[exercise.id]?.length;
          const loggedCountForTarget = typeof snapshotLoggedSetCount === "number"
            ? snapshotLoggedSetCount
            : (clientRowState?.loggedSetCount ?? exercise.loggedSetCount);
          const setFlowQuickLogTarget = exercise.setFlowQuickLogTargets?.[loggedCountForTarget] ?? null;
          const primaryQuickLogTarget = setFlowQuickLogTarget ?? exercise.quickLogTarget;
          const baseRowViewModel = rowViewModelBySessionExerciseId.get(exercise.id) ?? deriveSessionExerciseRowViewModel({
            exerciseId: exercise.id,
            loggedSetCount: exercise.loggedSetCount,
            isSkipped: exercise.isSkipped,
            isQuickLogPending: false,
            isSkipPending: false,
            targetSetsMin: exercise.targetSetsMin,
            targetSetsMax: exercise.targetSetsMax,
            quickLogTarget: primaryQuickLogTarget,
            quickLogNextTarget: toQuickLogTargetFromSuggestedValues(exercise.targetHint?.suggestedValues ?? null),
            quickLogLastTarget: toQuickLogTargetFromSuggestedValues(exercise.targetHint?.lastSuggestedValues ?? null),
            quickLogBestTarget: toQuickLogTargetFromSuggestedValues(exercise.targetHint?.recentBestSuggestedValues ?? null),
            fallbackWeightUnit: unitLabel === "lbs" ? "lbs" : "kg",
          });
          const setCount = baseRowViewModel.loggedSetCount;
          const canOfferRemove = setCount === 0 && isOnline && !loggerSavingIds.includes(exercise.id);
          const resolvedTargetHint = exercise.targetHint ?? deriveSessionTargetHint({
            measurementType: exercise.measurementType ?? "reps",
            fallbackWeightUnit: unitLabel === "lbs" ? "lbs" : "kg",
            stats: null,
            plan: primaryQuickLogTarget ? {
              measurementType: primaryQuickLogTarget.measurementType ?? (exercise.measurementType ?? "reps"),
              setsMin: exercise.targetSetsMin ?? null,
              setsMax: exercise.targetSetsMax ?? null,
              repsMin: primaryQuickLogTarget.repsMin ?? null,
              repsMax: primaryQuickLogTarget.repsMax ?? null,
              weightMin: primaryQuickLogTarget.weightMin ?? null,
              weightMax: primaryQuickLogTarget.weightMax ?? null,
              weightUnit: primaryQuickLogTarget.weightUnit ?? (unitLabel === "lbs" ? "lbs" : "kg"),
              durationSeconds: primaryQuickLogTarget.durationSeconds ?? null,
              distance: primaryQuickLogTarget.distance ?? null,
              distanceUnit: primaryQuickLogTarget.distanceUnit ?? null,
              calories: primaryQuickLogTarget.calories ?? null,
            } : null,
          });
          const resolvedQuickLogTarget = resolveEffectiveQuickLogTarget({
            quickLogTarget: primaryQuickLogTarget,
            nextTarget: toQuickLogTargetFromSuggestedValues(resolvedTargetHint.suggestedValues),
            lastTarget: toQuickLogTargetFromSuggestedValues(resolvedTargetHint.lastSuggestedValues),
            bestTarget: toQuickLogTargetFromSuggestedValues(resolvedTargetHint.recentBestSuggestedValues),
          });
          const setLoggerPrefill = toPrefillFromQuickLogTarget(
            primaryQuickLogTarget,
            unitLabel === "lbs" ? "lbs" : "kg",
          ) ?? exercise.prefill;
          const progressState = deriveSessionExerciseProgressState({
            loggedSetCount: setCount,
            isSkipped: clientRowState?.isSkipped ?? exercise.isSkipped,
            targetSetsMin: exercise.targetSetsMin,
            targetSetsMax: exercise.targetSetsMax,
          });
          const isActuallySkipped = clientRowState?.isSkipped ?? exercise.isSkipped;
          const savedFeedback = savedFeedbackByExerciseId[exercise.id] ?? {
            signal: exercise.copilotFeedbackSignal,
            note: exercise.copilotFeedbackNote,
            effort: exercise.copilotFeedbackEffort,
          };
          const hasSavedFeedback = answeredFeedbackExerciseIds.has(exercise.id) || hasSavedSessionExerciseFeedback({
            signal: savedFeedback.signal,
            note: savedFeedback.note,
            effort: savedFeedback.effort,
          });
          const needsPostCloseFeedback = Boolean(updateSessionExerciseCopilotFeedbackAction)
            && progressState.isGoalCompleted
            && !hasSavedFeedback;
          const effectiveIsHidden = isActuallySkipped || (
            progressState.isGoalCompleted
            && !(clientRowState?.showWhenCompleted ?? false)
            && !needsPostCloseFeedback
            && !isExpanded
          );
          const rowViewModel = effectiveIsHidden === baseRowViewModel.isSkipped
            ? baseRowViewModel
            : deriveSessionExerciseRowViewModel({
                ...baseRowViewModel,
                isSkipped: effectiveIsHidden,
          });
          const rowState = rowViewModel.rowState;
          const isCompletedRow = rowState.cardState === "completed";
          const shouldShowFeedbackPrompt = Boolean(updateSessionExerciseCopilotFeedbackAction)
            && progressState.isGoalCompleted
            && !isExpanded
            && !hasSavedFeedback;
          const savedFeedbackLabel = buildSessionSavedFeedbackLabel({
            signal: savedFeedback.signal,
            note: savedFeedback.note,
            effortValue: savedFeedback.effort,
          });
          const rowProgress: ExerciseRowCardProgress | null = buildTodayExerciseLoggedProgress(progressState, false);
          const draftState = draftStateBySessionExerciseId[exercise.id] ?? null;
          const quickLogAction = resolveSessionQuickLogAction({
            draftPayload: draftState?.quickLogPayload ?? null,
            resolvedTarget: resolvedQuickLogTarget,
            fallbackWeightUnit: unitLabel === "lbs" ? "lbs" : "kg",
          });
          const exerciseSummary = isStretchHub ? null : (draftState?.goalLabel ?? exercise.goalLabel);
          const semanticTone = resolveSessionExerciseTone({
            loggedSetCount: setCount,
            isSkipped: effectiveIsHidden,
            isCompleted: rowState.cardState === "completed",
            isAddedToday: exercise.routineDayExerciseId === null,
          });
          const shouldRenderCompactSkippedRow = effectiveIsHidden && !isExpanded;
          const headerMetaItems = buildExerciseCardMetadataItems({
            primaryMuscle: exercise.primary_muscle,
            movementPattern: exercise.movement_pattern,
            equipment: exercise.equipment,
          }).slice(0, 2);
          const exerciseVisual = {
            name: exercise.name,
            slug: exercise.slug,
            image_path: exercise.image_path,
            image_icon_path: exercise.image_icon_path,
            image_howto_path: exercise.image_howto_path,
          };
          const rowStatus: SessionStatusChip = rowViewModel.isSkipped
            ? resolveSessionSkippedStatus(setCount)
            : isCompletedRow
              ? "done"
              : exercise.routineDayExerciseId === null
                ? "added"
                : null;
          const rowCardTone: CardTone = isExpanded && semanticTone !== "completed" ? "current" : semanticTone;
          const rowTargetValues = isStretchHub ? [] : splitExerciseTargetValues(normalizeExerciseTargetSummary(exerciseSummary));

          const upLine = workingWeightActions && currentExerciseSets.length === 0 && !exercise.isSkipped
            ? buildUpLine({
                measurementType: exercise.measurementType ?? "reps",
                sets: exercise.targetSetsMax ?? exercise.targetSetsMin ?? null,
                repsMin: exercise.quickLogTarget?.repsMin ?? null,
                repsMax: exercise.quickLogTarget?.repsMax ?? null,
                weight: exercise.quickLogTarget?.weightMax ?? exercise.quickLogTarget?.weightMin ?? null,
                weightUnit: unitLabel === "lbs" ? "lbs" : "kg",
                step: exercise.progressionStepPolicy ?? null,
                equipment: exercise.equipment ?? null,
                movementPattern: exercise.movement_pattern ?? null,
              })
            : null;

          const sessionPanel = (
              <>
                {upLine ? (
                  <button
                    type="button"
                    className="mb-2 block w-full text-left text-sm text-muted underline-offset-2 hover:underline"
                    data-testid={`progression-up-line-${exercise.id}`}
                    onClick={() => setWorkingWeightRequest({ exerciseId: exercise.id, kind: "rules" })}
                  >
                    {upLine.text}
                  </button>
                ) : null}
                <SetLoggerCard
                  userId={userId}
                  sessionId={sessionId}
                  sessionExerciseId={exercise.id}
                  addSetAction={addSetAction}
                  syncQueuedSetLogsAction={syncQueuedSetLogsAction}
                  unitLabel={unitLabel}
                  initialSets={currentExerciseSets}
                  onSetsChange={(nextSets) => {
                    setSetSnapshotsBySessionExerciseId((current) => {
                      const previous = current[exercise.id];
                      if (previous && areSetListsEquivalent(previous, nextSets)) {
                        return current;
                      }
                      return {
                        ...current,
                        [exercise.id]: nextSets,
                      };
                    });
                  }}
                  prefill={setLoggerPrefill}
                  setFlowQuickLogTargets={exercise.setFlowQuickLogTargets}
                  fallbackQuickLogTarget={exercise.setFlowQuickLogTargets?.[0] ?? exercise.quickLogTarget ?? null}
                  defaultDistanceUnit={exercise.defaultUnit}
                  isCardio={exercise.isCardio}
                  targetHint={resolvedTargetHint}
                  useIntervalLanguage={exercise.useIntervalLanguage}
                  initialEnabledMetrics={exercise.initialEnabledMetrics}
                  routineDayExerciseId={exercise.routineDayExerciseId}
                  planTargetsHash={exercise.planTargetsHash}
                  deleteSetAction={deleteSetAction}
                  copilotFeedbackSignal={exercise.copilotFeedbackSignal ?? null}
                  copilotFeedbackNote={exercise.copilotFeedbackNote ?? null}
                  copilotFeedbackUpdatedAt={exercise.copilotFeedbackUpdatedAt ?? null}
                  initialEffortRating={draftState?.copilotFeedbackEffort ?? exercise.copilotFeedbackEffort ?? null}
                  updateCopilotFeedbackAction={updateSessionExerciseCopilotFeedbackAction}
                  progressionFormState={exercise.progressionFormState ?? null}
                  progressionStepPolicy={exercise.progressionStepPolicy ?? null}
                  visiblePromotionStepFields={exercise.visiblePromotionStepFields ?? null}
                  progressionSelectedMetrics={exercise.progressionSelectedMetrics ?? []}
                  calorieEstimationExercise={{
                    name: exercise.name,
                    slug: exercise.slug ?? null,
                    equipment: exercise.equipment ?? null,
                    movementPattern: exercise.movement_pattern ?? null,
                    measurementType: exercise.measurementType ?? null,
                    defaultUnit: exercise.defaultUnit ?? null,
                    caloriesEstimationMethod: exercise.caloriesEstimationMethod ?? null,
                  }}
                  exerciseMeasurementType={exercise.measurementType ?? "reps"}
                  exerciseEquipment={exercise.equipment ?? null}
                  exerciseMovementPattern={exercise.movement_pattern ?? null}
                  exerciseName={exercise.name}
                  targetSetsMin={exercise.targetSetsMin ?? null}
                  targetSetsMax={exercise.targetSetsMax ?? null}
                  cycleLengthDays={cycleLengthDays ?? null}
                  progressionExampleDayNumber={sessionDayIndex ?? null}
                  showAllMeasurementInputs={false}
                  showWarmupToggle={!isStretchHub}
                  showFailureToggle={!isStretchHub}
                  showProgressionControls={!isStretchHub}
                  updateProgressionAction={updateSessionExerciseProgressionAction}
                  bottomDockCenter={bottomDockCenter}
                  fallbackGoalLabel={exercise.goalLabel}
                  reportDraftState={isExpanded}
                  draftFormState={draftState?.formState ?? null}
                  disableDraftPersistence={disableDraftPersistence}
                  onDraftStateChange={(nextDraftState) => {
                    setDraftStateBySessionExerciseId((current) => {
                      const previous = current[exercise.id];
                      if (areSessionLoggerDraftStatesEqual(previous, nextDraftState)) {
                        return current;
                      }

                      return {
                        ...current,
                        [exercise.id]: nextDraftState,
                      };
                    });
                  }}
                  onSetCountChange={(count) => {
                    handleSetCountChange(exercise.id, count);
                  }}
                  onSetSaved={(count) => {
                    handleLoggerSetSaved(exercise.id, count);
                  }}
                  onLogRequestPendingChange={(pending) => {
                    handleLoggerSavingChange(exercise.id, pending);
                  }}
                />
                {isExerciseTimerVisible && updateSessionExerciseTimerAction ? (
                  <ExerciseTimerControl
                    sessionId={sessionId}
                    sessionExerciseId={exercise.id}
                    initialTimer={currentExerciseTimer}
                    updateTimerAction={updateSessionExerciseTimerAction}
                  />
                ) : null}
              </>
          );

          const collapsedFooter = (
            <>
                  {shouldShowFeedbackPrompt && updateSessionExerciseCopilotFeedbackAction ? (
                    <SessionExerciseFeedbackPrompt
                      sessionId={sessionId}
                      sessionExerciseId={exercise.id}
                      initialFeedback={savedFeedback}
                      updateFeedbackAction={updateSessionExerciseCopilotFeedbackAction}
                      onSaved={(feedback) => {
                        const cachedState = sessionExerciseLocalStateCache.get(sessionId);
                        if (cachedState) {
                          sessionExerciseLocalStateCache.set(sessionId, {
                            ...cachedState,
                            savedFeedbackByExerciseId: {
                              ...cachedState.savedFeedbackByExerciseId,
                              [exercise.id]: feedback,
                            },
                          });
                        }
                        setAnsweredFeedbackExerciseIds((current) => new Set([...current, exercise.id]));
                        setSavedFeedbackByExerciseId((current) => ({ ...current, [exercise.id]: feedback }));
                        patchRowState(exercise.id, (current) => ({ ...current, showWhenCompleted: false }));
                      }}
                    />
                  ) : null}
              {recoveryTimingInsight || savedFeedbackLabel ? (
                <SessionRowNote>
                  {recoveryTimingInsight ? <>{recoveryTimingInsight.label}</> : null}
                  {recoveryTimingInsight && savedFeedbackLabel ? " \u00b7 " : null}
                  {savedFeedbackLabel}
                </SessionRowNote>
              ) : null}
              <SessionQuickLogRow
                exerciseName={exercise.name}
                logAllCount={Math.max(0, (exercise.targetSetsMax ?? exercise.targetSetsMin ?? 0) - setCount)}
                rowContract={{
                  label: quickLogAction.ok ? quickLogAction.label : rowState.quickLogLabel,
                  skipLabel: rowState.skipActionLabel,
                  skipActionIntent: rowState.skipActionIntent,
                  isQuickLogDisabled: rowState.isQuickLogDisabled,
                  isSkipDisabled: rowState.isSkipDisabled,
                  quickLogDisabledMessage: rowState.quickLogDisabledMessage,
                  isSkipPending: rowViewModel.isSkipPending,
                  isQuickLogPending: rowViewModel.isQuickLogPending,
                }}
                onSkip={() => {
                  void handleSkipToggle(
                    exercise.id,
                    baseRowViewModel.isSkipped,
                    effectiveIsHidden,
                    progressState.isGoalCompleted,
                    rowViewModel.isQuickLogPending,
                    rowViewModel.isSkipPending,
                    setCount,
                  );
                }}
                // Remove is offered only online and before any set is logged: once sets exist, Skip keeps them (no data loss).
                onRemove={canOfferRemove ? () => { void handleRemoveExercise(exercise.id); } : undefined}
              onPress={async () => {
                if (rowViewModel.isQuickLogPending || rowViewModel.isSkipPending || rowState.isQuickLogDisabled) {
                  return;
                }
                if (!quickLogAction.ok) {
                  toast.error(quickLogAction.reason);
                  toggleExercise(exercise.id);
                  return;
                }
                patchRowState(exercise.id, (current) => ({
                  ...current,
                  isQuickLogPending: true,
                }));
                const clientLogId = createStableSetId();
                const loggedAtIso = new Date().toISOString();
                try {
                  const quickLogPayload = quickLogAction.payload;

                  setSetSnapshotsBySessionExerciseId((current) => {
                    const previous = current[exercise.id] ?? exercise.initialSets;
                    const nextSetIndex = previous.reduce((max, set) => Math.max(max, set.set_index), -1) + 1;
                    const optimisticSet: SetLoggerSeedSet = {
                      id: clientLogId,
                      client_log_id: clientLogId,
                      stableId: clientLogId,
                      session_exercise_id: exercise.id,
                      user_id: userId,
                      set_index: nextSetIndex,
                      weight: quickLogPayload.weight,
                      reps: quickLogPayload.reps,
                      duration_seconds: quickLogPayload.durationSeconds,
                      distance: quickLogPayload.distance,
                      distance_unit: quickLogPayload.distanceUnit,
                      calories: quickLogPayload.calories,
                      is_warmup: quickLogPayload.isWarmup,
                      notes: quickLogPayload.notes,
                      rpe: null,
                      weight_unit: quickLogPayload.weightUnit,
                      logged_at: loggedAtIso,
                      pending: true,
                    };
                    const next = sortSetsByIndex(mergeByStableSetId(previous, [optimisticSet]));
                    if (areSetListsEquivalent(previous, next)) {
                      return current;
                    }
                    return {
                      ...current,
                      [exercise.id]: next,
                    };
                  });

                  // Same route as the expanded logger: offline up front or a thrown request queues the set
                  // locally (IndexedDB set-log queue, deduped by clientLogId) instead of dropping it.
                  // A resolved { ok: false } is an explicit server refusal and is rolled back, never queued.
                  const outcome = await submitQuickLogSet({
                    isOffline: typeof navigator !== "undefined" && navigator.onLine === false,
                    addSet: () => addSetAction({
                      sessionId,
                      sessionExerciseId: exercise.id,
                      weight: quickLogPayload.weight,
                      reps: quickLogPayload.reps,
                      durationSeconds: quickLogPayload.durationSeconds,
                      distance: quickLogPayload.distance,
                      distanceUnit: quickLogPayload.distanceUnit,
                      calories: quickLogPayload.calories,
                      isWarmup: quickLogPayload.isWarmup,
                      notes: quickLogPayload.notes,
                      weightUnit: quickLogPayload.weightUnit,
                      clientLogId,
                    }),
                    enqueue: () => enqueueSetLog({
                      userId,
                      sessionId,
                      sessionExerciseId: exercise.id,
                      clientLogId,
                      createdAt: loggedAtIso,
                      payload: toOfflineSetPayload(quickLogPayload),
                    }),
                  });

                  if (outcome.kind === "queued") {
                    setSetSnapshotsBySessionExerciseId((current) => {
                      const previous = current[exercise.id] ?? exercise.initialSets;
                      const next = markSnapshotSetQueued(previous, clientLogId, outcome.queueItem.id);
                      if (areSetListsEquivalent(previous, next)) {
                        return current;
                      }
                      return {
                        ...current,
                        [exercise.id]: next,
                      };
                    });
                    toast.success(outcome.message);
                  } else if (outcome.kind === "saved") {
                    toast.success("Set logged.");
                    if (outcome.result.data?.set) {
                      const savedSet = toSeedSet(outcome.result.data.set);
                      setSetSnapshotsBySessionExerciseId((current) => {
                        const previous = current[exercise.id] ?? exercise.initialSets;
                        const next = sortSetsByIndex(mergeByStableSetId(previous, [savedSet]));
                        if (areSetListsEquivalent(previous, next)) {
                          return current;
                        }
                        return {
                          ...current,
                          [exercise.id]: next,
                        };
                      });
                    }
                  } else {
                    toast.error(outcome.message);
                    setSetSnapshotsBySessionExerciseId((current) => {
                      const previous = current[exercise.id] ?? exercise.initialSets;
                      const next = removeSeedSetByStableId(previous, clientLogId);
                      if (areSetListsEquivalent(previous, next)) {
                        return current;
                      }
                      return {
                        ...current,
                        [exercise.id]: next,
                      };
                    });
                  }
                } catch {
                  setSetSnapshotsBySessionExerciseId((current) => {
                    const previous = current[exercise.id] ?? exercise.initialSets;
                    const next = removeSeedSetByStableId(previous, clientLogId);
                    if (areSetListsEquivalent(previous, next)) {
                      return current;
                    }
                    return {
                      ...current,
                        [exercise.id]: next,
                      };
                    });
                  toast.error(QUICK_LOG_FAILED_MESSAGE);
                } finally {
                  patchRowState(exercise.id, (current) => ({
                    ...current,
                    isQuickLogPending: false,
                  }));
                }
              }}
              />
            </>
          );


          return (
            <li
              key={exercise.id}
              data-session-exercise-row-id={exercise.id}
              data-exercise-slide={isExpanded && slide?.id === exercise.id ? slide.direction : undefined}
              className={[
                "origin-top transition-all duration-75 ease-out motion-reduce:transition-none",
                isRemoving
                  ? "max-h-0 scale-[0.98] overflow-hidden opacity-0"
                  : "scale-100 overflow-visible opacity-100",
              ].join(" ")}
            >
              <SessionExerciseBlock>
                {shouldRenderCompactSkippedRow ? (
                  <SessionHiddenRowCard
                    exercise={exerciseVisual}
                    status={baseRowViewModel.isSkipped ? resolveSessionSkippedStatus(setCount) : "done"}
                    progress={buildTodayExerciseLoggedProgress(progressState, baseRowViewModel.isSkipped)}
                    action={(
                      <SessionCardBarButton
                        variant="quiet"
                        className="flex-1"
                        intentAttr={rowState.skipActionIntent}
                        label={rowViewModel.isSkipPending ? "Saving..." : rowState.skipActionLabel}
                        ariaLabel={`${rowViewModel.isSkipPending ? "Saving..." : rowState.skipActionLabel}: ${exercise.name}`}
                        inactive={rowViewModel.isSkipPending}
                        buttonProps={{ "data-session-restore": "true" }}
                        onPress={() => {
                          void handleSkipToggle(
                            exercise.id,
                            baseRowViewModel.isSkipped,
                            effectiveIsHidden,
                            progressState.isGoalCompleted,
                            rowViewModel.isQuickLogPending,
                            rowViewModel.isSkipPending,
                            setCount,
                          );
                        }}
                      />
                    )}
                  />
                ) : (
                  <SessionExerciseRowCard
                    itemId={exercise.id}
                    exercise={exerciseVisual}
                    expanded={isExpanded}
                    onToggle={() => toggleExercise(exercise.id)}
                    metaItems={headerMetaItems}
                    targetValues={rowTargetValues}
                    progress={rowProgress}
                    status={rowStatus}
                    tone={rowCardTone}
                    showMedia={surfacePolicy.showMedia}
                    infoLabel={`Open exercise info for ${exercise.name}`}
                    onOpenInfo={() => setExerciseInfoExerciseId(exercise.exerciseId)}
                    panel={sessionPanel}
                    footer={collapsedFooter}
                  />
                )}
                {isExpanded ? (
                  <ExerciseMoreSheet
                    open={moreSheetExerciseId === exercise.id}
                    onClose={() => setMoreSheetExerciseId(null)}
                    exerciseName={exercise.name}
                    skipped={baseRowViewModel.isSkipped}
                    skipPending={rowViewModel.isSkipPending}
                    skipDisabled={rowViewModel.isQuickLogPending || rowState.isSkipDisabled}
                    timerVisible={isExerciseTimerVisible}
                    timerInactive={timerTogglePendingIds.includes(exercise.id)}
                    removeInactive={rowViewModel.isSkipPending || rowViewModel.isQuickLogPending}
                    addHref={addExerciseHref}
                    onAbout={() => setExerciseInfoExerciseId(exercise.exerciseId)}
                    onNewWorkingWeight={workingWeightActions && exercise.routineDayExerciseId && exercise.quickLogTarget?.weightMin !== undefined
                      ? () => {
                          setMoreSheetExerciseId(null);
                          setWorkingWeightRequest({ exerciseId: exercise.id, kind: "change" });
                        }
                      : undefined}
                    onSwap={canOfferRemove ? async () => {
                      if (await handleRemoveExercise(exercise.id, { undo: false })) router.push(addExerciseHref);
                    } : undefined}
                    onToggleTimer={updateSessionExerciseTimerAction
                      ? () => handleExerciseTimerToggle(exercise.id, !isExerciseTimerVisible)
                      : undefined}
                    onSkip={() => handleSkipToggle(
                      exercise.id,
                      baseRowViewModel.isSkipped,
                      effectiveIsHidden,
                      progressState.isGoalCompleted,
                      rowViewModel.isQuickLogPending,
                      rowViewModel.isSkipPending,
                      setCount,
                    )}
                    onRemove={canOfferRemove ? () => { void handleRemoveExercise(exercise.id); } : undefined}
                  />
                ) : null}
              </SessionExerciseBlock>
            </li>
          );
        })}
      </ul>
      {listFooter}
      <ExerciseInfo
        exerciseId={exerciseInfoExerciseId}
        open={Boolean(exerciseInfoExerciseId)}
        onOpenChange={(open) => {
          if (!open) setExerciseInfoExerciseId(null);
        }}
        onClose={() => setExerciseInfoExerciseId(null)}
        sourceContext="SessionExerciseFocus"
        workingWeightCard={workingWeightActions && exerciseInfoSessionExercise?.routineDayExerciseId ? (
          <WorkingWeightCard
            weight={exerciseInfoSessionExercise.quickLogTarget?.weightMax ?? exerciseInfoSessionExercise.quickLogTarget?.weightMin ?? null}
            unit={unitLabel === "lbs" ? "lbs" : "kg"}
            onChange={() => {
              setWorkingWeightRequest({ exerciseId: exerciseInfoSessionExercise.id, kind: "change" });
              setExerciseInfoExerciseId(null);
            }}
            onRules={() => setWorkingWeightRequest({ exerciseId: exerciseInfoSessionExercise.id, kind: "rules" })}
          />
        ) : null}
      />
      <WorkingWeightController
        sessionId={sessionId}
        unit={unitLabel === "lbs" ? "lbs" : "kg"}
        exercises={exercises}
        setsByExerciseId={setSnapshotsBySessionExerciseId}
        actions={workingWeightActions}
        request={workingWeightRequest}
        onRequestDone={clearWorkingWeightRequest}
      />
    </div>
  );
}

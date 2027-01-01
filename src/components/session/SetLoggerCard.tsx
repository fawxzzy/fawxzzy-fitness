"use client";

import { type FocusEvent as ReactFocusEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  enqueueSetLog,
  readQueuedSetLogsBySessionExerciseIdForUser,
  removeSetLogQueueItem,
  type SetLogQueueItem,
} from "@/lib/offline/set-log-queue";
import { createSetLogSyncEngine } from "@/lib/offline/sync-engine";
import {
  areSetListsEquivalent,
  createStableSetId,
  mergeByStableSetId,
  resolveStableSetId,
  sortSetsByIndex,
  toRestorableQueueSet,
} from "@/lib/offline/set-log-reconciliation";
import { buildSessionDraftStorageKey, isOfflineSnapshotStale } from "@/lib/offline/client-storage";
import { useToast } from "@/components/ui/ToastProvider";
import {
  LoggerPrimaryLogButton,
  LoggerToggleChip,
} from "@/components/session/SetLoggerControls";
import { describeLoggerChips, resolveLoggerLogPrefix } from "@/components/session/loggerChipCaption";
import { formatLastTimeLine } from "@/components/session/lastTimeLine";
import { WorkoutLogAllChip, WorkoutStepperBlock } from "@/components/session/WorkoutStepperBlock";
import { usesBigSteppers } from "@/components/session/workoutStepping";
import { appTokens } from "@/components/ui/app/tokens";
import { MeasurementPanelV2, type MeasurementPanelAuxiliaryField } from "@/components/ui/measurements/MeasurementPanelV2";
import { WorkoutEntrySection } from "@/components/ui/workout-entry/EntrySection";
import { WorkoutSetList } from "@/components/session/WorkoutSetList";
import { buildSetListRows, formatRepsWeightTarget } from "@/components/session/setListRows";
import { createDeferredCommitQueue } from "@/components/session/deferredCommit";
import { haptic } from "@/lib/haptics";
import { useWorkoutSetFeel } from "@/components/session/workoutSetFeelContext";
import { useWorkoutDock } from "@/components/session/workoutDock";
import { tapFeedbackClass } from "@/components/ui/interactionClasses";
import { formatDurationClock } from "@/lib/duration";
import { getLiveSetInputOrder, type LiveSetMetricFlags } from "@/lib/live-set-input-order";
import { deriveMeasurementPresenceFromValues, sanitizeEnabledMeasurementValues, sanitizeLoggedMeasurementValues } from "@/lib/measurement-sanitization";
import {
  addDeletedSetIdentityKeys,
  filterDeletedDisplaySets,
  removeDeletedSetIdentityKeys,
} from "@/lib/session-deleted-set-identities";
import { deriveSimpleSessionPrToast } from "@/lib/session-set-entry";
import type { SessionTargetHint } from "@/lib/session-target-hints";
import { resolveSetFlowQuickLogTarget, toQuickLogTargetFromSuggestedValues, type SessionQuickLogTarget } from "@/lib/session-quick-log";
import { type ProgressionPlaybookFormState } from "@/lib/progression-playbook-form-state";
import { estimateCaloriesFromExerciseMetrics, resolveCaloriesEstimationMethod, type CalorieEstimationExerciseInput } from "@/lib/calorie-estimation";
import type { ProgressionStepPolicy } from "@/lib/progression-step-policy";
import { type PromotionStepFieldId } from "@/lib/session-progression-display";
import type { ActionResult } from "@/lib/action-result";
import { getNextPublishedSetCount } from "@/components/session/setCountSync";
import { isTrackedMeasurementInputStillFocused } from "@/lib/session-measurement-input-focus";
import { cn } from "@/lib/cn";
import { isFitnessDistanceUnit, normalizeFitnessDistanceUnit, type FitnessDistanceUnit } from "@/lib/fitness-distance-units";
import {
  buildSessionCopilotActionLabel,
  buildSessionEffortContextLabel,
  buildSessionEffortNotePlaceholder,
  SESSION_FEEDBACK_SUMMARY_SEPARATOR,
} from "@/lib/session-feedback-ui";
import { normalizeSessionCopilotFeedbackEffort, normalizeSessionCopilotFeedbackNote, normalizeSessionCopilotFeedbackSignal, type SessionCopilotFeedbackSignal } from "@/lib/session-copilot-feedback";
import { type AddSetPayload, type AddSetActionResult, FAILURE_NOTE_SENTINEL, type SessionLoggerDraftQuickLogPayload, type SessionLoggerDraftFormState, type SessionLoggerDraftState, type SessionLoggerFormState, areLoggerFormStatesEqual, parseDurationInput, formatDurationInput, type DisplaySet, type AnimatedDisplaySet, type SetLoggerSeedSet, mergeDisplaySets, toDisplaySet, formatLoggedSetRowLabel, getSessionSummaryItems, deriveLiveTargetMetrics, deriveDraftMetricPresence } from "./sessionLoggerModel";

/** How long a deleted set waits for Undo before the delete is sent. */
const UNDO_DELETE_WINDOW_MS = 5000;
const deleteSetPillId = (stableId: string) => `delete-set-${stableId}`;

export function SetLoggerCard({
  userId,
  sessionId,
  sessionExerciseId,
  addSetAction,
  syncQueuedSetLogsAction,
  unitLabel,
  initialSets,
  onSetsChange,
  onSetCountChange,
  onLogRequestPendingChange,
  prefill,
  setFlowQuickLogTargets,
  fallbackQuickLogTarget,
  defaultDistanceUnit,
  isCardio,
  targetHint,
  useIntervalLanguage = false,
  initialEnabledMetrics,
  routineDayExerciseId,
  planTargetsHash,
  deleteSetAction,
  copilotFeedbackSignal,
  copilotFeedbackNote,
  copilotFeedbackUpdatedAt: _copilotFeedbackUpdatedAt,
  updateCopilotFeedbackAction,
  secondaryActionLabel: _secondaryActionLabel,
  onSecondaryAction: _onSecondaryAction,
  progressionFormState,
  progressionStepPolicy: _progressionStepPolicy,
  visiblePromotionStepFields: _visiblePromotionStepFields,
  progressionSelectedMetrics,
  calorieEstimationExercise,
  exerciseMeasurementType,
  exerciseEquipment,
  exerciseMovementPattern,
  exerciseName,
  targetSetsMin,
  targetSetsMax,
  cycleLengthDays: _cycleLengthDays,
  progressionExampleDayNumber: _progressionExampleDayNumber,
  showAllMeasurementInputs = false,
  showWarmupToggle = true,
  showFailureToggle = false,
  showProgressionControls: _showProgressionControls = true,
  updateProgressionAction: _updateProgressionAction,
  bottomDockCenter: _bottomDockCenter,
  loggerLeadingAction,
  fallbackGoalLabel,
  onDraftStateChange,
  reportDraftState = true,
  draftFormState,
  disableDraftPersistence = false,
  initialEffortRating = null,
  onSetSaved,
}: {
  userId: string;
  sessionId: string;
  sessionExerciseId: string;
  addSetAction: (payload: AddSetPayload) => Promise<AddSetActionResult>;
  syncQueuedSetLogsAction: (payload: {
    items: SetLogQueueItem[];
  }) => Promise<ActionResult<{ results: Array<{ queueItemId: string; ok: boolean; serverSetId?: string; error?: string }> }>>;
  unitLabel: string;
  initialSets: SetLoggerSeedSet[];
  onSetsChange?: (sets: DisplaySet[]) => void;
  onSetCountChange?: (count: number) => void;
  /** True while a Log set request is in flight (the parent blocks Remove from workout until it settles). */
  onLogRequestPendingChange?: (pending: boolean) => void;
  prefill?: {
    weight?: number;
    reps?: number;
    durationSeconds?: number;
    weightUnit?: "lbs" | "kg";
  };
  setFlowQuickLogTargets?: SessionQuickLogTarget[];
  fallbackQuickLogTarget?: SessionQuickLogTarget | null;
  defaultDistanceUnit: FitnessDistanceUnit | null;
  isCardio: boolean;
  targetHint: SessionTargetHint;
  useIntervalLanguage?: boolean;
  initialEnabledMetrics: {
    reps: boolean;
    weight: boolean;
    time: boolean;
    distance: boolean;
    calories: boolean;
  };
  routineDayExerciseId?: string | null;
  planTargetsHash?: string | null;
  deleteSetAction: (payload: { sessionId: string; sessionExerciseId: string; setId: string }) => Promise<ActionResult>;
  copilotFeedbackSignal?: SessionCopilotFeedbackSignal | null;
  copilotFeedbackNote?: string | null;
  copilotFeedbackUpdatedAt?: string | null;
  updateCopilotFeedbackAction?: (payload: {
    sessionId: string;
    sessionExerciseId: string;
    signal: SessionCopilotFeedbackSignal | null;
    note: string | null;
    effort: number | null;
  }) => Promise<ActionResult<{ signal: SessionCopilotFeedbackSignal | null; note: string | null; effort: number | null; updatedAt: string | null }>>;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => Promise<void> | void;
  progressionFormState?: ProgressionPlaybookFormState | null;
  progressionStepPolicy?: ProgressionStepPolicy | null;
  visiblePromotionStepFields?: PromotionStepFieldId[] | null;
  progressionSelectedMetrics?: Array<"reps" | "weight" | "time" | "distance" | "calories">;
  calorieEstimationExercise?: CalorieEstimationExerciseInput | null;
  exerciseMeasurementType?: "reps" | "time" | "distance" | "time_distance" | "none" | null;
  exerciseEquipment?: string | null;
  exerciseMovementPattern?: string | null;
  exerciseName?: string | null;
  targetSetsMin?: number | null;
  targetSetsMax?: number | null;
  cycleLengthDays?: number | null;
  progressionExampleDayNumber?: number | null;
  showAllMeasurementInputs?: boolean;
  showWarmupToggle?: boolean;
  showFailureToggle?: boolean;
  showProgressionControls?: boolean;
  updateProgressionAction?: (formData: FormData) => Promise<ActionResult>;
  bottomDockCenter?: ReactNode;
  /** Card-level control placed first in the logger's secondary row (the session's More menu: Skip/Hide/Remove). */
  loggerLeadingAction?: ReactNode;
  fallbackGoalLabel?: string | null;
  onDraftStateChange?: (draftState: SessionLoggerDraftState) => void;
  reportDraftState?: boolean;
  draftFormState?: SessionLoggerDraftFormState | null;
  disableDraftPersistence?: boolean;
  initialEffortRating?: number | null;
  /** Called after a Log set tap is saved (server) or queued on this device, with the card's new set count. */
  onSetSaved?: (setCount: number) => void;
}) {
  // Manual QA checklist (Step 2 session logging contract)
  // - Routine cardio with time target: logger defaults to duration input and saves duration_seconds.
  // - Routine cardio with distance target: logger defaults to distance + unit and saves distance fields.
  // - Routine cardio with time + distance targets: both show and both are required to save.
  // - Open cardio exercise: defaults to time input and can add distance/reps/weight/calories via + Modify Metrics.
  // - Strength exercise defaults remain reps + weight.
  // - History view behavior is out of scope for this step.
  const [weight, setWeight] = useState(prefill?.weight !== undefined ? String(prefill.weight) : "");
  const [selectedWeightUnit, setSelectedWeightUnit] = useState<"lbs" | "kg">(prefill?.weightUnit ?? (unitLabel === "kg" ? "kg" : "lbs"));
  const [reps, setReps] = useState(prefill?.reps !== undefined ? String(prefill.reps) : "");
  const [durationInput, setDurationInput] = useState(prefill?.durationSeconds !== undefined ? formatDurationClock(prefill.durationSeconds) : "");
  const [distance, setDistance] = useState("");
  const [distanceUnit, setDistanceUnit] = useState<FitnessDistanceUnit>(normalizeFitnessDistanceUnit(defaultDistanceUnit, "mi"));
  const [calories, setCalories] = useState("");
  const lastAutoEstimatedCaloriesRef = useRef<string | null>(null);
  const didDismissAutoEstimatedCaloriesRef = useRef(false);
  const lastCaloriesAutoResetKeyRef = useRef<string | null>(null);
  const seededInitialEffortRating = typeof initialEffortRating === "number" && Number.isFinite(initialEffortRating)
    ? Math.min(10, Math.max(1, Math.round(initialEffortRating)))
    : null;
  const [rpe, setRpe] = useState(seededInitialEffortRating === null ? "" : String(seededInitialEffortRating));
  const [isWarmup, setIsWarmup] = useState(false);
  const [isFailure, setIsFailure] = useState(false);
  const [didApplyLastTarget, setDidApplyLastTarget] = useState(false);
  const resolvedIsWarmup = isWarmup;
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLogRequestPending, setIsLogRequestPending] = useState(false);
  const lastInitializedSessionExerciseIdRef = useRef<string | null>(null);
  const [sets, setSets] = useState<DisplaySet[]>(() => initialSets.map(toDisplaySet));
  const [animatedSets, setAnimatedSets] = useState<AnimatedDisplaySet[]>(() => initialSets.map(toDisplaySet));
  const [deletingSetIds, setDeletingSetIds] = useState<string[]>([]);
  // Delete with Undo (v6 PR 8): the row hides at once, the real delete runs after the Undo window, Undo cancels it.
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const deferredDeletesRef = useRef(createDeferredCommitQueue());
  const dismissToastRef = useRef<(id: string) => void>(() => {});
  const [justLoggedId, setJustLoggedId] = useState<string | null>(null);
  const justLoggedTimerRef = useRef<number | null>(null);
  const previousSetIdsRef = useRef<{ sessionExerciseId: string; ids: Set<string> } | null>(null);
  const workoutFeel = useWorkoutSetFeel();
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isMetricsExpanded, setIsMetricsExpanded] = useState(false);
  const [copilotSignalState, setCopilotSignalState] = useState<SessionCopilotFeedbackSignal | null>(
    normalizeSessionCopilotFeedbackSignal(copilotFeedbackSignal),
  );
  const [copilotNoteState, setCopilotNoteState] = useState(() => normalizeSessionCopilotFeedbackNote(copilotFeedbackNote) ?? "");
  const [isSavingCopilotFeedback, setIsSavingCopilotFeedback] = useState(false);
  const lastPublishedSetCountRef = useRef<number | null>(initialSets.length);
  const latestSetsRef = useRef<DisplaySet[]>(initialSets.map(toDisplaySet));
  // Auto-advance (SIMPLIFY #5): the parent hears about a set only once it is saved (server) or queued on this device.
  // Validation errors and a failed local save never call it, so the card never moves on past a failed save.
  const onSetSavedRef = useRef(onSetSaved);
  onSetSavedRef.current = onSetSaved;
  const notifySetSaved = useCallback(() => {
    onSetSavedRef.current?.(latestSetsRef.current.length);
  }, []);
  const draftStorageWriteTimeoutRef = useRef<number | null>(null);
  const draftStorageIdleCallbackRef = useRef<number | null>(null);
  const draftStorageSnapshotRef = useRef<{ key: string; payload: string } | null>(null);
  const lastQueueStatusByStableIdRef = useRef<Record<string, SetLogQueueItem["status"] | undefined>>({});
  const locallyDeletedSetIdentityKeysRef = useRef<Set<string>>(new Set());
  const logRequestInFlightRef = useRef(false);
  const committedCopilotSignalRef = useRef<SessionCopilotFeedbackSignal | null>(
    normalizeSessionCopilotFeedbackSignal(copilotFeedbackSignal),
  );
  const committedCopilotNoteRef = useRef(normalizeSessionCopilotFeedbackNote(copilotFeedbackNote));
  const committedCopilotEffortRef = useRef<number | null>(normalizeSessionCopilotFeedbackEffort(initialEffortRating));
  // Tracks whichever measurement input (target/weight, reps, duration, etc.)
  // currently has focus, so it can be kept visible above the mobile
  // on-screen keyboard without stealing focus or fighting the browser's own
  // scrolling. See scrollFocusedMeasurementInputIntoView below.
  const focusedMeasurementInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const prefillWeight = prefill?.weight;
  const prefillReps = prefill?.reps;
  const prefillDurationSeconds = prefill?.durationSeconds;
  const prefillWeightUnit = prefill?.weightUnit;

  const toast = useToast();
  dismissToastRef.current = toast.dismiss;
  useEffect(() => {
    const normalizedSignal = normalizeSessionCopilotFeedbackSignal(copilotFeedbackSignal);
    const normalizedNote = normalizeSessionCopilotFeedbackNote(copilotFeedbackNote);
    const normalizedEffort = normalizeSessionCopilotFeedbackEffort(initialEffortRating);
    committedCopilotSignalRef.current = normalizedSignal;
    committedCopilotNoteRef.current = normalizedNote;
    committedCopilotEffortRef.current = normalizedEffort;
    setCopilotSignalState(normalizedSignal);
    setCopilotNoteState(normalizedNote ?? "");
    setRpe(normalizedEffort === null ? "" : String(normalizedEffort));
  }, [copilotFeedbackNote, copilotFeedbackSignal, initialEffortRating]);
  const currentLiveQuickLogTarget = useMemo(
    () => resolveSetFlowQuickLogTarget(setFlowQuickLogTargets, sets.length, fallbackQuickLogTarget) ?? toQuickLogTargetFromSuggestedValues(targetHint.suggestedValues),
    [fallbackQuickLogTarget, setFlowQuickLogTargets, sets.length, targetHint.suggestedValues],
  );
  const canonicalFormState = useMemo<SessionLoggerFormState>(() => {
    const nextWeight = currentLiveQuickLogTarget?.weightMax ?? currentLiveQuickLogTarget?.weightMin;
    const nextReps = currentLiveQuickLogTarget?.repsMax ?? currentLiveQuickLogTarget?.repsMin;
    const fallbackDistanceUnit = normalizeFitnessDistanceUnit(defaultDistanceUnit, "mi");

    return {
      weight: nextWeight !== undefined
        ? String(nextWeight)
        : (prefillWeight !== undefined ? String(prefillWeight) : ""),
      reps: nextReps !== undefined
        ? String(nextReps)
        : (prefillReps !== undefined ? String(prefillReps) : ""),
      durationInput: currentLiveQuickLogTarget?.durationSeconds !== undefined
        ? formatDurationClock(currentLiveQuickLogTarget.durationSeconds)
        : (prefillDurationSeconds !== undefined ? formatDurationClock(prefillDurationSeconds) : ""),
      distance: currentLiveQuickLogTarget?.distance !== undefined ? String(currentLiveQuickLogTarget.distance) : "",
      calories: currentLiveQuickLogTarget?.calories !== undefined ? String(currentLiveQuickLogTarget.calories) : "",
      weightUnit: currentLiveQuickLogTarget?.weightUnit === "kg" || currentLiveQuickLogTarget?.weightUnit === "lbs"
        ? currentLiveQuickLogTarget.weightUnit
        : (prefillWeightUnit ?? (unitLabel === "kg" ? "kg" : "lbs")),
      distanceUnit: isFitnessDistanceUnit(currentLiveQuickLogTarget?.distanceUnit)
        ? currentLiveQuickLogTarget.distanceUnit
        : fallbackDistanceUnit,
      isWarmup: false,
      isFailure: false,
    };
  }, [
    currentLiveQuickLogTarget,
    defaultDistanceUnit,
    prefillDurationSeconds,
    prefillReps,
    prefillWeight,
    prefillWeightUnit,
    unitLabel,
  ]);
  const currentLiveTargetMetrics = useMemo(
    () => deriveLiveTargetMetrics(currentLiveQuickLogTarget, initialEnabledMetrics),
    [currentLiveQuickLogTarget, initialEnabledMetrics],
  );
  const draftMetricPresence = useMemo(
    () => deriveDraftMetricPresence({
      reps,
      weight,
      duration: durationInput,
      distance,
      calories,
    }),
    [calories, distance, durationInput, reps, weight],
  );
  const liveSetInputOrder = useMemo(() => getLiveSetInputOrder({
    requiredMetrics: currentLiveTargetMetrics,
    configuredMetrics: initialEnabledMetrics,
    draftValues: {
      reps,
      weight,
      time: durationInput,
      distance,
      calories,
    },
    isCardio,
    showAllMetrics: showAllMeasurementInputs,
  }), [calories, currentLiveTargetMetrics, distance, durationInput, initialEnabledMetrics, isCardio, reps, showAllMeasurementInputs, weight]);
  const liveMeasurementMetrics = useMemo<LiveSetMetricFlags>(() => ({
    reps: showAllMeasurementInputs ? liveSetInputOrder.visibleMetrics.includes("reps") : (liveSetInputOrder.visibleMetrics.includes("reps") || draftMetricPresence.reps),
    weight: showAllMeasurementInputs ? liveSetInputOrder.visibleMetrics.includes("weight") : (liveSetInputOrder.visibleMetrics.includes("weight") || draftMetricPresence.weight),
    time: showAllMeasurementInputs ? liveSetInputOrder.visibleMetrics.includes("time") : (liveSetInputOrder.visibleMetrics.includes("time") || draftMetricPresence.time),
    distance: showAllMeasurementInputs ? liveSetInputOrder.visibleMetrics.includes("distance") : (liveSetInputOrder.visibleMetrics.includes("distance") || draftMetricPresence.distance),
    calories: showAllMeasurementInputs ? liveSetInputOrder.visibleMetrics.includes("calories") : (liveSetInputOrder.visibleMetrics.includes("calories") || draftMetricPresence.calories),
  }), [draftMetricPresence, liveSetInputOrder.visibleMetrics, showAllMeasurementInputs]);
  const parsedDurationSeconds = useMemo(
    () => parseDurationInput(durationInput),
    [durationInput],
  );
  const parsedDistance = useMemo(() => {
    const trimmedDistance = distance.trim();
    if (!trimmedDistance) {
      return null;
    }

    const parsedValue = Number(trimmedDistance);
    return Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : null;
  }, [distance]);
  const resolvedCaloriesEstimationMethod = useMemo(
    () => calorieEstimationExercise ? resolveCaloriesEstimationMethod(calorieEstimationExercise) : null,
    [calorieEstimationExercise],
  );
  const caloriesAutoResetKey = useMemo(
    () => JSON.stringify({
      sessionExerciseId,
      method: resolvedCaloriesEstimationMethod,
    }),
    [resolvedCaloriesEstimationMethod, sessionExerciseId],
  );
  const estimatedCalories = useMemo(
    () => estimateCaloriesFromExerciseMetrics({
      method: resolvedCaloriesEstimationMethod,
      durationSeconds: parsedDurationSeconds,
      distance: parsedDistance,
      distanceUnit,
      context: {
        userProfile: {
          bodyWeightKg: null,
          bodyWeightLbs: null,
        },
      },
    }),
    [distanceUnit, parsedDistance, parsedDurationSeconds, resolvedCaloriesEstimationMethod],
  );

  useEffect(() => {
    setIsMetricsExpanded(false);
  }, [sessionExerciseId]);

  const applyLoggerFormState = useCallback((nextFormState: SessionLoggerDraftFormState) => {
    setWeight(nextFormState.weight);
    setSelectedWeightUnit(nextFormState.weightUnit);
    setReps(nextFormState.reps);
    setDurationInput(nextFormState.durationInput);
    setDistance(nextFormState.distance);
    setDistanceUnit(nextFormState.distanceUnit);
    setCalories(nextFormState.calories);
    setIsWarmup(nextFormState.isWarmup);
    setIsFailure(nextFormState.isFailure);
  }, []);

  useEffect(() => {
    if (lastInitializedSessionExerciseIdRef.current === sessionExerciseId) {
      return;
    }

    lastInitializedSessionExerciseIdRef.current = sessionExerciseId;
    applyLoggerFormState(draftFormState ?? canonicalFormState);
    setDidApplyLastTarget(false);
    setError(null);
    locallyDeletedSetIdentityKeysRef.current = new Set();
    const nextDisplaySets = filterDeletedDisplaySets(initialSets.map(toDisplaySet), locallyDeletedSetIdentityKeysRef.current);
    latestSetsRef.current = nextDisplaySets;
    setSets(nextDisplaySets);
    setAnimatedSets(nextDisplaySets);
    lastPublishedSetCountRef.current = nextDisplaySets.length;
  }, [applyLoggerFormState, canonicalFormState, draftFormState, initialSets, sessionExerciseId]);

  useEffect(() => {
    if (lastCaloriesAutoResetKeyRef.current === caloriesAutoResetKey) {
      return;
    }

    lastCaloriesAutoResetKeyRef.current = caloriesAutoResetKey;
    didDismissAutoEstimatedCaloriesRef.current = false;
  }, [caloriesAutoResetKey]);

  useEffect(() => {
    setCalories((current) => {
      const currentCalories = current.trim();
      const lastAutoEstimatedCalories = lastAutoEstimatedCaloriesRef.current;

      if (estimatedCalories === null) {
        if (currentCalories.length > 0 && currentCalories === lastAutoEstimatedCalories) {
          lastAutoEstimatedCaloriesRef.current = null;
          return "";
        }

        lastAutoEstimatedCaloriesRef.current = null;
        return current;
      }

      const nextCalories = String(estimatedCalories);
      const isAutoControlled = currentCalories.length === 0 || currentCalories === lastAutoEstimatedCalories;

      lastAutoEstimatedCaloriesRef.current = nextCalories;
      if (didDismissAutoEstimatedCaloriesRef.current || !isAutoControlled || currentCalories === nextCalories) {
        return current;
      }

      return nextCalories;
    });
  }, [estimatedCalories]);

  useEffect(() => {
    if (!showWarmupToggle) {
      setIsWarmup(false);
    }
  }, [showWarmupToggle]);

  useEffect(() => {
    const nextDisplaySets = filterDeletedDisplaySets(initialSets.map(toDisplaySet), locallyDeletedSetIdentityKeysRef.current);
    setSets((current) => {
      const next = mergeDisplaySets(current, nextDisplaySets);
      latestSetsRef.current = next;
      return areSetListsEquivalent(current, next) ? current : next;
    });
  }, [initialSets, sessionExerciseId]);

  // Callers pass inline callbacks and the session page re-renders every second (the workout clock), so every
  // child-to-parent report callback sits in a ref and its effect keys on data only. Keying an effect on the
  // callback re-ran it on every parent render and scheduled a parent setState from the passive-effect phase;
  // chained renders stacked those into "Maximum update depth exceeded" (regression test:
  // tests/dom/session-logger-update-depth.dom.test.tsx). The ref-sync effect is declared before the report
  // effects so they always call the latest callback.
  const onSetsChangeRef = useRef(onSetsChange);
  const onSetCountChangeRef = useRef(onSetCountChange);
  const onDraftStateChangeRef = useRef(onDraftStateChange);
  const onLogRequestPendingChangeRef = useRef(onLogRequestPendingChange);
  useEffect(() => {
    onSetsChangeRef.current = onSetsChange;
    onSetCountChangeRef.current = onSetCountChange;
    onDraftStateChangeRef.current = onDraftStateChange;
    onLogRequestPendingChangeRef.current = onLogRequestPendingChange;
  }, [onDraftStateChange, onLogRequestPendingChange, onSetCountChange, onSetsChange]);

  useEffect(() => {
    onSetsChangeRef.current?.(sets);
  }, [sessionExerciseId, sets]);

  // The pending report also sends false on unmount.
  useEffect(() => {
    onLogRequestPendingChangeRef.current?.(isLogRequestPending);
  }, [isLogRequestPending]);
  useEffect(() => () => {
    onLogRequestPendingChangeRef.current?.(false);
  }, []);

  useEffect(() => {
    const reportSetCount = onSetCountChangeRef.current;
    if (!reportSetCount) {
      return;
    }

    const nextPublishedCount = getNextPublishedSetCount(lastPublishedSetCountRef.current, sets.length);
    if (nextPublishedCount === null) {
      return;
    }

    lastPublishedSetCountRef.current = nextPublishedCount;
    reportSetCount(nextPublishedCount);
  }, [sets.length]);

  useEffect(() => {
    if (disableDraftPersistence || draftFormState) {
      return;
    }

    const storageKey = buildSessionDraftStorageKey(userId, sessionId, sessionExerciseId);
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return;
    }

    try {
      const parsed = JSON.parse(raw) as {
        sets?: DisplaySet[];
      form?: { weight?: string; reps?: string; durationSeconds?: string; distance?: string; distanceUnit?: FitnessDistanceUnit; calories?: string; isWarmup?: boolean; isFailure?: boolean; selectedWeightUnit?: "lbs" | "kg"; didApplyLastTarget?: boolean };
      };

      if (isOfflineSnapshotStale((parsed as { updatedAt?: number | string }).updatedAt)) {
        window.localStorage.removeItem(storageKey);
        return;
      }

      if (Array.isArray(parsed.sets)) {
        const storedSets = parsed.sets.map((set) => ({
          ...set,
          stableId: resolveStableSetId(set),
        })) as DisplaySet[];
        setSets((current) => {
          const next = mergeDisplaySets(
            filterDeletedDisplaySets(initialSets.map(toDisplaySet), locallyDeletedSetIdentityKeysRef.current),
            filterDeletedDisplaySets(storedSets, locallyDeletedSetIdentityKeysRef.current),
          );
          return areSetListsEquivalent(current, next) ? current : next;
        });
      }

      if (parsed.form) {
        const sanitizedForm = sanitizeEnabledMeasurementValues(deriveMeasurementPresenceFromValues({
          reps: parsed.form.reps,
          weight: parsed.form.weight,
          duration: parsed.form.durationSeconds,
          distance: parsed.form.distance,
          calories: parsed.form.calories,
        }), {
          weight: parsed.form.weight,
          reps: parsed.form.reps,
          duration: parsed.form.durationSeconds,
          distance: parsed.form.distance,
          calories: parsed.form.calories,
        });

        if (typeof sanitizedForm.weight === "string") setWeight(sanitizedForm.weight);
        if (typeof sanitizedForm.reps === "string") setReps(sanitizedForm.reps);
        if (typeof sanitizedForm.duration === "string") setDurationInput(sanitizedForm.duration);
        if (typeof sanitizedForm.distance === "string") setDistance(sanitizedForm.distance);
        if (isFitnessDistanceUnit(parsed.form.distanceUnit)) setDistanceUnit(parsed.form.distanceUnit);
        if (typeof sanitizedForm.calories === "string") setCalories(sanitizedForm.calories);
        if (typeof parsed.form.isWarmup === "boolean") setIsWarmup(parsed.form.isWarmup);
        if (typeof parsed.form.isFailure === "boolean") setIsFailure(parsed.form.isFailure);
        if (parsed.form.selectedWeightUnit === "kg" || parsed.form.selectedWeightUnit === "lbs") {
          setSelectedWeightUnit(parsed.form.selectedWeightUnit);
        }
        if (typeof parsed.form.didApplyLastTarget === "boolean") {
          setDidApplyLastTarget(parsed.form.didApplyLastTarget);
        }
      }
    } catch {
      window.localStorage.removeItem(storageKey);
    }
  }, [disableDraftPersistence, draftFormState, initialSets, sessionExerciseId, sessionId, userId]);

  useEffect(() => {
    if (disableDraftPersistence) {
      return;
    }

    const storageKey = buildSessionDraftStorageKey(userId, sessionId, sessionExerciseId);
    const sanitizedForm = sanitizeEnabledMeasurementValues(deriveMeasurementPresenceFromValues({
      reps,
      weight,
      duration: durationInput,
      distance,
      calories,
    }), {
      weight,
      reps,
      duration: durationInput,
      distance,
      calories,
    });
    const payload = JSON.stringify({
      sets,
      form: {
        weight: sanitizedForm.weight,
        reps: sanitizedForm.reps,
        durationSeconds: sanitizedForm.duration,
        distance: sanitizedForm.distance,
        distanceUnit,
        calories: sanitizedForm.calories,
        isWarmup: resolvedIsWarmup,
        isFailure,
        selectedWeightUnit,
        didApplyLastTarget,
      },
      updatedAt: Date.now(),
    });

    draftStorageSnapshotRef.current = { key: storageKey, payload };
    if (draftStorageWriteTimeoutRef.current !== null) {
      window.clearTimeout(draftStorageWriteTimeoutRef.current);
    }
    if (draftStorageIdleCallbackRef.current !== null && "cancelIdleCallback" in window) {
      window.cancelIdleCallback(draftStorageIdleCallbackRef.current);
      draftStorageIdleCallbackRef.current = null;
    }
    draftStorageWriteTimeoutRef.current = window.setTimeout(() => {
      const pendingWrite = draftStorageSnapshotRef.current;
      if (!pendingWrite) {
        return;
      }

      const writePendingSnapshot = () => {
        window.localStorage.setItem(pendingWrite.key, pendingWrite.payload);
        if (draftStorageSnapshotRef.current?.key === pendingWrite.key && draftStorageSnapshotRef.current?.payload === pendingWrite.payload) {
          draftStorageSnapshotRef.current = null;
        }
        draftStorageIdleCallbackRef.current = null;
      };

      if ("requestIdleCallback" in window) {
        draftStorageIdleCallbackRef.current = window.requestIdleCallback(() => {
          writePendingSnapshot();
        }, { timeout: 320 });
      } else {
        writePendingSnapshot();
      }

      draftStorageWriteTimeoutRef.current = null;
    }, 260);

    return () => {
      if (draftStorageWriteTimeoutRef.current !== null) {
        window.clearTimeout(draftStorageWriteTimeoutRef.current);
      }
      if (draftStorageIdleCallbackRef.current !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(draftStorageIdleCallbackRef.current);
        draftStorageIdleCallbackRef.current = null;
      }
    };
  }, [calories, didApplyLastTarget, disableDraftPersistence, distance, distanceUnit, durationInput, isFailure, reps, resolvedIsWarmup, selectedWeightUnit, sessionExerciseId, sessionId, sets, userId, weight]);

  useEffect(() => () => {
    if (disableDraftPersistence) {
      return;
    }

    if (draftStorageWriteTimeoutRef.current !== null) {
      window.clearTimeout(draftStorageWriteTimeoutRef.current);
    }
    if (draftStorageIdleCallbackRef.current !== null && "cancelIdleCallback" in window) {
      window.cancelIdleCallback(draftStorageIdleCallbackRef.current);
      draftStorageIdleCallbackRef.current = null;
    }
    const pendingWrite = draftStorageSnapshotRef.current;
    if (pendingWrite) {
      window.localStorage.setItem(pendingWrite.key, pendingWrite.payload);
      draftStorageSnapshotRef.current = null;
    }
  }, [disableDraftPersistence]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setPrefersReducedMotion(mediaQuery.matches);
    syncPreference();
    mediaQuery.addEventListener("change", syncPreference);
    return () => mediaQuery.removeEventListener("change", syncPreference);
  }, []);

  useEffect(() => {
    setAnimatedSets(sets);
    latestSetsRef.current = sets;
  }, [sets]);

  useEffect(() => {
    const engine = createSetLogSyncEngine({
      userId,
      syncSetLogsAction: syncQueuedSetLogsAction,
      onItemSynced: ({ item, serverSetId }) => {
        setSets((current) =>
          current.map((set) => (
            set.stableId === item.clientLogId
              ? {
                  ...set,
                  id: serverSetId ?? set.id,
                  client_log_id: item.clientLogId,
                  pending: false,
                  queueItemId: undefined,
                  queueStatus: undefined,
                  user_id: userId,
                }
              : set
          )),
        );
        delete lastQueueStatusByStableIdRef.current[item.clientLogId];
        toast.success("Saved set synced.");
      },
      onTerminalFailure: () => {
        // The set stays saved on this device (parked in the queue); say so instead of failing silently.
        toast.error("Could not sync a saved set. It stays saved on this device.");
      },
      onUnexpectedError: () => {
        // Offline storage failed mid-replay; the item stays pending and is retried on a later tick.
      },
      onQueueUpdate: () => {
        void readQueuedSetLogsBySessionExerciseIdForUser(userId, sessionExerciseId).then((queued) => {
          const previousQueueStatusByStableId = lastQueueStatusByStableIdRef.current;
          const nextQueueStatusByStableId = Object.fromEntries(
            queued.map((item) => [item.clientLogId, item.status] as const),
          );
          for (const item of queued) {
            const previousStatus = previousQueueStatusByStableId[item.clientLogId];
            if (item.status === "syncing" && previousStatus !== "syncing") {
              toast.success("Syncing saved sets...");
              break;
            }
            if (item.status === "failed" && previousStatus !== "failed") {
              toast.error("Could not sync a saved set.");
              break;
            }
          }
          lastQueueStatusByStableIdRef.current = nextQueueStatusByStableId;
          setSets((current) =>
            current.map((set) => {
              const queuedMatch = queued.find((item) => item.clientLogId === set.stableId);
              if (!queuedMatch) {
                return set.queueStatus || set.pending
                  ? {
                      ...set,
                      pending: false,
                      queueStatus: undefined,
                    }
                  : set;
              }
              return {
                ...set,
                queueItemId: queuedMatch.id,
                pending: true,
                queueStatus: queuedMatch.status,
              };
            }),
          );
        });
      },
    });

    engine.start();
    return () => engine.stop();
  }, [sessionExerciseId, syncQueuedSetLogsAction, toast, userId]);

  useEffect(() => {
    let isCancelled = false;

    async function restoreQueuedSets() {
      try {
        const queued = await readQueuedSetLogsBySessionExerciseIdForUser(userId, sessionExerciseId);
        if (isCancelled || queued.length === 0) {
          return;
        }

        setSets((current) => {
          const existingIds = new Set(current.map((set) => set.stableId));
          const nextSetIndex = current.reduce((max, set) => Math.max(max, set.set_index), -1) + 1;
          const restored = queued
            .map(toRestorableQueueSet)
            .filter((item): item is NonNullable<ReturnType<typeof toRestorableQueueSet>> => Boolean(item))
            .filter((item) => !existingIds.has(item.stableId))
            .map((item, index): DisplaySet => ({
              id: item.stableId,
              client_log_id: item.stableId,
              stableId: item.stableId,
              queueItemId: item.queueItemId,
              session_exercise_id: item.sessionExerciseId,
              user_id: "queued",
              set_index: nextSetIndex + index,
              weight: item.payload.weight,
              reps: item.payload.reps,
              duration_seconds: item.payload.durationSeconds,
              distance: item.payload.distance,
              distance_unit: item.payload.distanceUnit,
              calories: item.payload.calories,
              is_warmup: item.payload.isWarmup,
              notes: item.payload.notes,
              rpe: null,
              weight_unit: item.payload.weightUnit,
              logged_at: item.createdAt,
              pending: true,
              queueStatus: item.status,
            }));

          if (restored.length === 0) {
            return current;
          }

          return [...current, ...restored];
        });
      } catch {
        // Ignore restore failures to keep logger usable.
      }
    }

    void restoreQueuedSets();

    return () => {
      isCancelled = true;
    };
  }, [sessionExerciseId, userId]);

  const resolvedIsFailure = showFailureToggle && !resolvedIsWarmup && isFailure;
  const isSaveDisabled = isSubmitting || isLogRequestPending;
  const applyQuickLogTargetToInputs = useCallback((target: SessionQuickLogTarget | null | undefined) => {
    if (!target) {
      return false;
    }

    const nextWeight = target.weightMax ?? target.weightMin;
    const nextReps = target.repsMax ?? target.repsMin;
    setWeight(nextWeight !== undefined ? String(nextWeight) : "");
    setReps(nextReps !== undefined ? String(nextReps) : "");
    setDurationInput(target.durationSeconds !== undefined ? formatDurationClock(target.durationSeconds) : "");
    setDistance(target.distance !== undefined ? String(target.distance) : "");
    if (isFitnessDistanceUnit(target.distanceUnit)) {
      setDistanceUnit(target.distanceUnit);
    } else {
      setDistanceUnit(normalizeFitnessDistanceUnit(defaultDistanceUnit, "mi"));
    }
    setCalories(target.calories !== undefined ? String(target.calories) : "");
    if (target.weightUnit === "kg" || target.weightUnit === "lbs") {
      setSelectedWeightUnit(target.weightUnit);
    } else {
      setSelectedWeightUnit(unitLabel === "kg" ? "kg" : "lbs");
    }
    setIsFailure(false);
    setError(null);
    return true;
  }, [defaultDistanceUnit, unitLabel]);

  const applyNextSetFlowTarget = useCallback((setIndex: number) => {
    return applyQuickLogTargetToInputs(resolveSetFlowQuickLogTarget(setFlowQuickLogTargets, setIndex, fallbackQuickLogTarget));
  }, [applyQuickLogTargetToInputs, fallbackQuickLogTarget, setFlowQuickLogTargets]);
  const advanceLoggerAfterOptimisticLog = useCallback((args: {
    nextSetIndex: number;
    presentMetrics: ReturnType<typeof deriveMeasurementPresenceFromValues>;
    sanitizedValues: ReturnType<typeof sanitizeEnabledMeasurementValues>;
    parsedDuration: number | null;
    parsedDistance: number | null;
    parsedCalories: number | null;
    parsedWeight: number;
    parsedReps: number;
    resolvedIsFailure: boolean;
    resolvedIsWarmup: boolean;
  }) => {
    const appliedNextSetTarget = applyNextSetFlowTarget(args.nextSetIndex + 1);
    if (!appliedNextSetTarget) {
      setDurationInput(args.presentMetrics.time ? formatDurationInput(args.parsedDuration) : (args.sanitizedValues.duration ?? ""));
      setDistance(args.presentMetrics.distance ? (args.parsedDistance === null ? "" : String(args.parsedDistance)) : String(args.sanitizedValues.distance ?? ""));
      setCalories(args.presentMetrics.calories ? (args.parsedCalories === null ? "" : String(args.parsedCalories)) : String(args.sanitizedValues.calories ?? ""));
      setWeight(args.presentMetrics.weight ? String(args.parsedWeight) : String(args.sanitizedValues.weight ?? ""));
      setReps(args.presentMetrics.reps ? (args.resolvedIsFailure ? "" : String(args.parsedReps)) : String(args.sanitizedValues.reps ?? ""));
    }
    setIsFailure(false);
    setIsWarmup(args.resolvedIsWarmup);
  }, [applyNextSetFlowTarget]);
  const releaseLogRequest = useCallback(() => {
    logRequestInFlightRef.current = false;
    setIsLogRequestPending(false);
  }, []);

  const handleLogSet = useCallback(async () => {
    if (logRequestInFlightRef.current) {
      return;
    }

    const presentMetrics = deriveMeasurementPresenceFromValues({
      reps,
      weight,
      duration: durationInput,
      distance,
      calories,
    });
    const sanitizedValues = sanitizeLoggedMeasurementValues({
      weight,
      reps,
      duration: durationInput,
      distance,
      calories,
    });
    const parsedWeight = sanitizedValues.weight.trim() ? Number(sanitizedValues.weight) : 0;
    const parsedReps = sanitizedValues.reps.trim() ? Number(sanitizedValues.reps) : 0;
    const parsedDuration = parseDurationInput(sanitizedValues.duration);
    const parsedDistance = sanitizedValues.distance.trim() ? Number(sanitizedValues.distance) : null;
    const parsedCalories = sanitizedValues.calories.trim() ? Number(sanitizedValues.calories) : null;
    if (presentMetrics.weight && (!Number.isFinite(parsedWeight) || parsedWeight < 0)) {
      const message = "Weight must be 0 or greater.";
      setError(message);
      toast.error(message);
      return;
    }

    if (presentMetrics.reps && (!Number.isFinite(parsedReps) || parsedReps < 0)) {
      const message = "Reps must be 0 or greater.";
      setError(message);
      toast.error(message);
      return;
    }

    if (parsedDuration !== null && (!Number.isInteger(parsedDuration) || parsedDuration < 0)) {
      const message = "Time must be an integer in seconds.";
      setError(message);
      toast.error(message);
      return;
    }

    if (parsedDistance !== null && (!Number.isFinite(parsedDistance) || parsedDistance < 0)) {
      const message = "Distance must be 0 or greater.";
      setError(message);
      toast.error(message);
      return;
    }

    if (parsedCalories !== null && (!Number.isFinite(parsedCalories) || parsedCalories < 0)) {
      const message = "Calories must be 0 or greater.";
      setError(message);
      toast.error(message);
      return;
    }

    setError(null);

    const clientLogId = createStableSetId();
    const loggedAtIso = new Date().toISOString();
    const failureNote = resolvedIsFailure ? FAILURE_NOTE_SENTINEL : null;
    const nextSetIndex = latestSetsRef.current.reduce((max, set) => Math.max(max, set.set_index), -1) + 1;
    const optimisticSet: DisplaySet = {
      id: clientLogId,
      client_log_id: clientLogId,
      stableId: clientLogId,
      session_exercise_id: sessionExerciseId,
      user_id: "pending",
      set_index: nextSetIndex,
      weight: parsedWeight,
      reps: parsedReps,
      duration_seconds: parsedDuration,
      distance: parsedDistance,
      distance_unit: parsedDistance !== null ? distanceUnit : null,
      calories: parsedCalories,
      is_warmup: resolvedIsWarmup,
      notes: failureNote,
      rpe: null,
      weight_unit: selectedWeightUnit,
      logged_at: loggedAtIso,
      pending: true,
    };

    flushSync(() => {
      logRequestInFlightRef.current = true;
      setIsSubmitting(true);
      setIsLogRequestPending(true);
      setSets((current) => {
        const next = [...current, optimisticSet];
        latestSetsRef.current = next;
        return next;
      });
    });
    advanceLoggerAfterOptimisticLog({
      nextSetIndex,
      presentMetrics,
      sanitizedValues,
      parsedDuration,
      parsedDistance,
      parsedCalories,
      parsedWeight,
      parsedReps,
      resolvedIsFailure,
      resolvedIsWarmup,
    });
    setIsSubmitting(false);

    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;

    if (isOffline) {
      const queued = await enqueueSetLog({
        userId,
        sessionId,
        sessionExerciseId,
        clientLogId,
        createdAt: loggedAtIso,
        payload: {
          weight: parsedWeight,
          reps: parsedReps,
          durationSeconds: parsedDuration,
          distance: parsedDistance,
          distanceUnit: parsedDistance !== null ? distanceUnit : null,
          calories: parsedCalories,
          rpe: null,
          isWarmup: resolvedIsWarmup,
          notes: failureNote,
          weightUnit: selectedWeightUnit,
        },
      });

      setSets((current) => {
        const next = current.map((item) =>
          item.stableId === clientLogId
            ? {
                ...item,
                queueItemId: queued?.id ?? item.queueItemId,
                pending: true,
                queueStatus: "queued" as const,
                user_id: "queued",
              }
            : item,
        );
        latestSetsRef.current = next;
        return next;
      });
      const message = queued ? "Offline: set queued for sync." : "Offline: unable to save set locally.";
      // A queued set is saved locally, not an invalid value: no outline marker for it.
      setError(queued ? null : message);
      if (queued) {
        toast.success(message);
      } else {
        haptic("warn");
        toast.error(message);
      }
      releaseLogRequest();
      if (queued) notifySetSaved();
      return;
    }

    try {
      const result = await addSetAction({
        sessionId,
        sessionExerciseId,
        weight: parsedWeight,
        reps: parsedReps,
        durationSeconds: parsedDuration,
        distance: parsedDistance,
        distanceUnit: parsedDistance !== null ? distanceUnit : null,
        calories: parsedCalories,
        isWarmup: resolvedIsWarmup,
        notes: failureNote,
        weightUnit: selectedWeightUnit,
        clientLogId,
      });

      if (!result.ok || !result.data?.set) {
        const queued = await enqueueSetLog({
          userId,
          sessionId,
          sessionExerciseId,
          clientLogId,
          createdAt: loggedAtIso,
          payload: {
            weight: parsedWeight,
            reps: parsedReps,
            durationSeconds: parsedDuration,
            distance: parsedDistance,
            distanceUnit: parsedDistance !== null ? distanceUnit : null,
            calories: parsedCalories,
            rpe: null,
            isWarmup: resolvedIsWarmup,
            notes: failureNote,
            weightUnit: selectedWeightUnit,
          },
        });

        setSets((current) => {
          const next = current.map((item) =>
            item.stableId === clientLogId
              ? {
                  ...item,
                  queueItemId: queued?.id ?? item.queueItemId,
                  pending: true,
                  queueStatus: "queued" as const,
                  user_id: "queued",
                }
              : item,
          );
          latestSetsRef.current = next;
          return next;
        });
        const message = queued ? "Could not reach server. Set queued for sync." : (!result.ok ? result.error : "Could not log set.");
        // A queued set is saved locally, not an invalid value: no outline marker for it.
        setError(queued ? null : message);
        if (queued) {
          toast.success(message);
        } else {
          haptic("warn");
          toast.error(message);
        }
        releaseLogRequest();
        if (queued) notifySetSaved();
        return;
      }

      const previousSetsBeforePersist = latestSetsRef.current;
      const savedSet = toDisplaySet(result.data!.set);
      const nextSets = previousSetsBeforePersist.some((item) => item.stableId === clientLogId)
        ? previousSetsBeforePersist.map((item) => (item.stableId === clientLogId ? savedSet : item))
        : sortSetsByIndex(mergeByStableSetId(previousSetsBeforePersist, [savedSet]));
      latestSetsRef.current = nextSets;
      setSets(nextSets);
      onSetsChangeRef.current?.(nextSets);
      const prToast = deriveSimpleSessionPrToast({
        previousSets: previousSetsBeforePersist.filter((item) => item.stableId !== clientLogId),
        candidate: result.data!.set,
        fallbackWeightUnit: unitLabel === "lbs" ? "lbs" : "kg",
      });
      toast.success(prToast ? `Set logged. ${prToast}` : "Set logged.");
    } catch {
      const queued = await enqueueSetLog({
        userId,
        sessionId,
        sessionExerciseId,
        clientLogId,
        createdAt: loggedAtIso,
        payload: {
          weight: parsedWeight,
          reps: parsedReps,
          durationSeconds: parsedDuration,
          distance: parsedDistance,
          distanceUnit: parsedDistance !== null ? distanceUnit : null,
          calories: parsedCalories,
          rpe: null,
          isWarmup: resolvedIsWarmup,
          notes: failureNote,
          weightUnit: selectedWeightUnit,
        },
      });
      setSets((current) => {
        const next = current.map((item) =>
          item.stableId === clientLogId
            ? {
                ...item,
                queueItemId: queued?.id ?? item.queueItemId,
                pending: true,
                queueStatus: "queued" as const,
                user_id: "queued",
              }
            : item,
        );
        latestSetsRef.current = next;
        return next;
      });
      const message = queued ? "Request failed. Set queued for sync." : "Could not log set.";
      // A queued set is saved locally, not an invalid value: no outline marker for it.
      setError(queued ? null : message);
      if (queued) {
        toast.success(message);
      } else {
        haptic("warn");
        toast.error(message);
      }
      releaseLogRequest();
      if (queued) notifySetSaved();
      return;
    }
    releaseLogRequest();
    notifySetSaved();
  }, [
    advanceLoggerAfterOptimisticLog,
    calories,
    distance,
    distanceUnit,
    durationInput,
    resolvedIsFailure,
    resolvedIsWarmup,
    reps,
    selectedWeightUnit,
    sessionExerciseId,
    sessionId,
    setSets,
    toast,
    unitLabel,
    userId,
    weight,
    addSetAction,
    releaseLogRequest,
    notifySetSaved,
  ]);

  const liveSummaryItems = useMemo(() => {
    const hasVisibleMeasurements = liveSetInputOrder.visibleMetrics.length > 0;
    return getSessionSummaryItems({
      reps: reps.trim() ? Number(reps) : null,
      weight: weight.trim() ? Number(weight) : null,
      weightUnit: selectedWeightUnit,
      durationSeconds: parseDurationInput(durationInput),
      distance: distance.trim() ? Number(distance) : null,
      distanceUnit,
      calories: calories.trim() ? Number(calories) : null,
      failure: resolvedIsFailure,
      isWarmup: resolvedIsWarmup,
      emptyLabel: hasVisibleMeasurements ? "Add measurements" : "",
      includeWarmupTag: false,
    }).filter((item) => item.trim().length > 0);
  }, [calories, distance, distanceUnit, durationInput, liveSetInputOrder.visibleMetrics.length, reps, resolvedIsFailure, resolvedIsWarmup, selectedWeightUnit, weight]);
  const liveLogButtonPrefix = resolveLoggerLogPrefix({ warmup: resolvedIsWarmup, failure: resolvedIsFailure });
  const liveLogButtonLabel = liveSummaryItems.length > 0
    ? `${liveLogButtonPrefix}: ${liveSummaryItems.join(SESSION_FEEDBACK_SUMMARY_SEPARATOR)}`
    : liveLogButtonPrefix;
  const currentFormState = useMemo<SessionLoggerFormState>(() => ({
    weight,
    reps,
    durationInput,
    distance,
    calories,
    weightUnit: selectedWeightUnit,
    distanceUnit,
    isWarmup: resolvedIsWarmup,
    isFailure,
  }), [calories, distance, distanceUnit, durationInput, isFailure, reps, resolvedIsWarmup, selectedWeightUnit, weight]);
  const isEditedFromCurrentTarget = useMemo(
    () => !areLoggerFormStatesEqual(currentFormState, canonicalFormState),
    [canonicalFormState, currentFormState],
  );
  const draftQuickLogPayload = useMemo<SessionLoggerDraftQuickLogPayload | null>(() => {
    const presentMetrics = deriveMeasurementPresenceFromValues({
      reps,
      weight,
      duration: durationInput,
      distance,
      calories,
    });
    const sanitizedValues = sanitizeLoggedMeasurementValues({
      weight,
      reps,
      duration: durationInput,
      distance,
      calories,
    });
    const parsedWeight = sanitizedValues.weight.trim() ? Number(sanitizedValues.weight) : 0;
    const parsedReps = sanitizedValues.reps.trim() ? Number(sanitizedValues.reps) : 0;
    const parsedDuration = parseDurationInput(sanitizedValues.duration);
    const parsedDistance = sanitizedValues.distance.trim() ? Number(sanitizedValues.distance) : null;
    const parsedCalories = sanitizedValues.calories.trim() ? Number(sanitizedValues.calories) : null;

    if (presentMetrics.weight && (!Number.isFinite(parsedWeight) || parsedWeight < 0)) return null;
    if (presentMetrics.reps && (!Number.isFinite(parsedReps) || parsedReps < 0)) return null;
    if (sanitizedValues.duration.trim() && (parsedDuration === null || !Number.isInteger(parsedDuration) || parsedDuration < 0)) return null;
    if (parsedDistance !== null && (!Number.isFinite(parsedDistance) || parsedDistance < 0)) return null;
    if (parsedCalories !== null && (!Number.isFinite(parsedCalories) || parsedCalories < 0)) return null;

    return {
      weight: parsedWeight,
      reps: parsedReps,
      durationSeconds: parsedDuration,
      distance: parsedDistance,
      distanceUnit: parsedDistance !== null ? distanceUnit : null,
      calories: parsedCalories,
      isWarmup: resolvedIsWarmup,
      notes: resolvedIsFailure ? FAILURE_NOTE_SENTINEL : null,
      weightUnit: selectedWeightUnit,
    };
  }, [calories, distance, distanceUnit, durationInput, reps, resolvedIsFailure, resolvedIsWarmup, selectedWeightUnit, weight]);
  const selectedEffortValue = rpe.trim() ? Number(rpe.trim()) : null;
  const hasSelectedEffortValue = selectedEffortValue !== null && Number.isFinite(selectedEffortValue);
  const liveGoalLabel = liveSummaryItems.length > 0
    ? liveSummaryItems.join(SESSION_FEEDBACK_SUMMARY_SEPARATOR)
    : (fallbackGoalLabel?.trim() || null);

  useEffect(() => {
    const reportDraft = onDraftStateChangeRef.current;
    if (!reportDraft || !reportDraftState) {
      return;
    }

    reportDraft({
      goalLabel: liveGoalLabel,
      quickLogLabel: liveLogButtonLabel,
      quickLogPayload: draftQuickLogPayload,
      isEditedFromCurrentTarget,
      didApplyLastTarget,
      copilotFeedbackSignal: copilotSignalState,
      copilotFeedbackNote: normalizeSessionCopilotFeedbackNote(copilotNoteState),
      copilotFeedbackEffort: selectedEffortValue,
      formState: currentFormState,
    });
  }, [copilotNoteState, copilotSignalState, currentFormState, didApplyLastTarget, draftQuickLogPayload, isEditedFromCurrentTarget, liveGoalLabel, liveLogButtonLabel, reportDraftState, selectedEffortValue, sessionExerciseId]);

  const applyHintValues = useCallback((values: SessionTargetHint["suggestedValues"] | null | undefined) => {
    if (!values) return;

    setWeight(values.weight !== null ? String(values.weight) : "");
    setReps(values.reps !== null ? String(values.reps) : "");
    setDurationInput(values.durationSeconds !== null ? formatDurationClock(values.durationSeconds) : "");
    setDistance(values.distance !== null ? String(values.distance) : "");
    if (isFitnessDistanceUnit(values.distanceUnit)) {
      setDistanceUnit(values.distanceUnit);
    }
    setCalories(values.calories !== null ? String(values.calories) : "");
    if (values.weightUnit === "kg" || values.weightUnit === "lbs") {
      setSelectedWeightUnit(values.weightUnit);
    }
    setError(null);
    toast.success("Applied to current set.");
  }, [toast]);
  async function handleDeleteSet(set: DisplaySet) {
    if (deletingSetIds.includes(set.stableId)) {
      return;
    }

    setDeletingSetIds((current) => current.includes(set.stableId) ? current : [...current, set.stableId]);

    const isQueuedOnlySet = Boolean(set.pending || set.queueStatus) && (set.id === set.stableId || set.user_id === "queued");

    if (isQueuedOnlySet) {
      if (set.queueItemId) {
        await removeSetLogQueueItem(set.queueItemId);
      }
      addDeletedSetIdentityKeys(locallyDeletedSetIdentityKeysRef.current, set);
      setSets((current) => {
        const next = current.filter((item) => item.stableId !== set.stableId);
        latestSetsRef.current = next;
        return next;
      });
      toast.success("Queued set removed.");
      setDeletingSetIds((current) => current.filter((item) => item !== set.stableId));
      return;
    }

    const removalIndex = sets.findIndex((item) => item.stableId === set.stableId);
    if (removalIndex === -1) {
      setDeletingSetIds((current) => current.filter((item) => item !== set.stableId));
      return;
    }

    addDeletedSetIdentityKeys(locallyDeletedSetIdentityKeysRef.current, set);
    setSets((current) => {
      const next = current.filter((item) => item.stableId !== set.stableId);
      latestSetsRef.current = next;
      return next;
    });

    try {
      const result = await deleteSetAction({
        sessionId,
        sessionExerciseId,
        setId: set.id,
      });

      if (!result.ok) {
        removeDeletedSetIdentityKeys(locallyDeletedSetIdentityKeysRef.current, set);
        setSets((current) => {
          if (current.some((item) => item.stableId === set.stableId)) return current;
          const next = [...current];
          next.splice(removalIndex, 0, set);
          latestSetsRef.current = next;
          return next;
        });
        toast.error(result.error || "Could not remove set.");
        return;
      }

      toast.success("Set removed.");
    } finally {
      setDeletingSetIds((current) => current.filter((item) => item !== set.stableId));
    }
  }

  const handleDeleteSetRef = useRef(handleDeleteSet);
  handleDeleteSetRef.current = handleDeleteSet;

  const handleDeleteWithUndo = useCallback((stableId: string, displayNumber: number) => {
    const target = latestSetsRef.current.find((item) => item.stableId === stableId);
    if (!target || deferredDeletesRef.current.has(stableId)) {
      return;
    }
    const noun = useIntervalLanguage ? "Interval" : "Set";
    setPendingDeleteIds((current) => (current.includes(stableId) ? current : [...current, stableId]));
    deferredDeletesRef.current.schedule(stableId, () => {
      setPendingDeleteIds((current) => current.filter((item) => item !== stableId));
      void handleDeleteSetRef.current(target);
    }, UNDO_DELETE_WINDOW_MS);
    haptic("warn");
    toast.info(target.is_warmup ? "Warm-up deleted." : `${noun} ${displayNumber} deleted.`, {
      id: deleteSetPillId(stableId),
      durationMs: UNDO_DELETE_WINDOW_MS,
      pill: true,
      action: {
        label: "Undo",
        onClick: () => {
          if (deferredDeletesRef.current.cancel(stableId)) {
            setPendingDeleteIds((current) => current.filter((item) => item !== stableId));
          }
        },
      },
    });
  }, [toast, useIntervalLanguage]);

  // Leaving the screen commits every delete still waiting, so an unfinished Undo window never loses the person's choice.
  useEffect(() => {
    const queue = deferredDeletesRef.current;
    return () => {
      // The pill lives above this screen, so it goes with the commit (its Undo could no longer restore the set).
      for (const key of queue.flushAll()) dismissToastRef.current(deleteSetPillId(key));
      if (justLoggedTimerRef.current !== null) window.clearTimeout(justLoggedTimerRef.current);
    };
  }, []);

  // A set that just landed pops once and becomes the set "How was it?" talks about (per-set feel).
  const reportLoggedRef = useRef(workoutFeel.reportLogged);
  reportLoggedRef.current = workoutFeel.reportLogged;
  useEffect(() => {
    const ids = new Set(animatedSets.map((item) => item.stableId));
    const previous = previousSetIdsRef.current;
    previousSetIdsRef.current = { sessionExerciseId, ids };
    if (!previous || previous.sessionExerciseId !== sessionExerciseId) {
      return;
    }
    const fresh = animatedSets.filter((item) => {
      if (previous.ids.has(item.stableId)) return false;
      const loggedAtMs = item.logged_at ? Date.parse(item.logged_at) : Number.NaN;
      return Boolean(item.pending || item.queueStatus) || (Number.isFinite(loggedAtMs) && Date.now() - loggedAtMs < 15000);
    });
    const newest = fresh[fresh.length - 1];
    if (!newest) {
      return;
    }
    setJustLoggedId(newest.stableId);
    reportLoggedRef.current(sessionExerciseId, newest.stableId);
    if (justLoggedTimerRef.current !== null) window.clearTimeout(justLoggedTimerRef.current);
    justLoggedTimerRef.current = window.setTimeout(() => setJustLoggedId((current) => (current === newest.stableId ? null : current)), 700);
  }, [animatedSets, sessionExerciseId]);

  const handleToggleWarmup = useCallback(() => {
    const nextWarmup = !resolvedIsWarmup;
    setIsWarmup(nextWarmup);
    if (nextWarmup) {
      setIsFailure(false);
    }
  }, [resolvedIsWarmup]);
  const handleToggleFailure = useCallback(() => {
    setIsFailure((current) => {
      const nextValue = !current;
      if (nextValue) {
        setIsWarmup(false);
      }
      return nextValue;
    });
    if (!resolvedIsFailure) {
      setReps("");
    }
  }, [resolvedIsFailure]);

  // One "Last time" line (wave 2, SIMPLIFY #3): what was lifted last time; a tap fills the fields with it. It replaces
  // the Use last / Resync / Clear last button. No last performance: no line.
  const lastTimeLine = targetHint.lastSuggestedValues
    ? formatLastTimeLine(targetHint.lastSummary, targetHint.lastPerformedAtLabel)
    : null;
  const lastTimeValues = targetHint.lastSuggestedValues;
  const handleApplyLastTime = useCallback(() => {
    if (!lastTimeValues) {
      return;
    }
    applyHintValues(lastTimeValues);
    setDidApplyLastTarget(true);
    setError(null);
  }, [applyHintValues, lastTimeValues]);
  // Logger actions (wave 2, SIMPLIFY #4): the card's More menu and the one big Log set. Log all lives only on the closed
  // card bar. Inside the logger box, padded; every control is a 44px+ target.
  // Dock hosting (v6 PR 8): when the screen has a dock, "Log set N" lives there beside Finish, with the values it will
  // save on a second line. The card registers its current action; without a dock it draws the button itself, as before.
  const dock = useWorkoutDock();
  const registerDockLogAction = dock.registerLogAction;
  const dockHosted = dock.hasHost;
  const handleLogSetRef = useRef(handleLogSet);
  handleLogSetRef.current = handleLogSet;
  const dockSetNumber = animatedSets.filter((item) => !item.is_warmup && !pendingDeleteIds.includes(item.stableId)).length + 1;
  const dockPrefix = liveLogButtonPrefix === "Log" ? `Log set ${dockSetNumber}` : liveLogButtonPrefix;
  const dockRepsWeight = usesBigSteppers(liveMeasurementMetrics) && reps.trim() && weight.trim()
    ? formatRepsWeightTarget({ repsMax: Number(reps), weightMax: Number(weight), weightUnit: selectedWeightUnit }, unitLabel)
    : null;
  const dockSummaryKey = (dockRepsWeight ? [dockRepsWeight] : liveSummaryItems).join("\u0001");
  useEffect(() => {
    if (!dockHosted) {
      return;
    }
    registerDockLogAction(sessionExerciseId, {
      prefix: dockPrefix,
      summaryItems: dockSummaryKey ? dockSummaryKey.split("\u0001") : [],
      inactive: isSaveDisabled,
      onPress: () => { void handleLogSetRef.current(); },
    });
  }, [dockHosted, dockPrefix, dockSummaryKey, isSaveDisabled, registerDockLogAction, sessionExerciseId]);
  useEffect(() => {
    if (!dockHosted) {
      return;
    }
    return () => registerDockLogAction(sessionExerciseId, null);
  }, [dockHosted, registerDockLogAction, sessionExerciseId]);

  const attachedLoggerActionStrip = useMemo(
    () => (
      <div data-logger-actions="true" className="flex items-center gap-2 px-3 pb-3 pt-2">
        {loggerLeadingAction}
        {dockHosted ? null : (
          <div className="min-w-0 flex-1">
            <LoggerPrimaryLogButton
              prefix={liveLogButtonPrefix}
              summaryItems={liveSummaryItems}
              inactive={isSaveDisabled}
              onPress={() => { void handleLogSet(); }}
            />
          </div>
        )}
      </div>
    ),
    [dockHosted, handleLogSet, isSaveDisabled, liveLogButtonPrefix, liveSummaryItems, loggerLeadingAction],
  );
  // Keeps whichever measurement input (target/weight, reps, duration, etc.)
  // the user is actively editing visible once the mobile on-screen keyboard
  // opens and shrinks the usable viewport. Reuses the browser's own
  // `visualViewport` resize signal (the keyboard-open/close event) rather
  // than a guessed delay, and only ever acts on the input that is *still*
  // focused (isTrackedMeasurementInputStillFocused), so it never steals
  // focus, never scrolls after the user has already moved to a different
  // field, and never fights the native scroll restoration that happens when
  // the keyboard closes.
  const scrollFocusedMeasurementInputIntoView = useCallback(() => {
    const trackedInput = focusedMeasurementInputRef.current;
    if (typeof document === "undefined" || !isTrackedMeasurementInputStillFocused(document.activeElement, trackedInput)) {
      return;
    }
    trackedInput?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }

    let frame = 0;
    const handleViewportChange = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(scrollFocusedMeasurementInputIntoView);
    };

    viewport.addEventListener("resize", handleViewportChange);
    return () => {
      viewport.removeEventListener("resize", handleViewportChange);
      window.cancelAnimationFrame(frame);
    };
  }, [scrollFocusedMeasurementInputIntoView]);

  const handleMeasurementInputFocusCapture = useCallback((event: ReactFocusEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
      return;
    }

    focusedMeasurementInputRef.current = target;

    // Double rAF: wait for layout to settle (e.g. the panel's own
    // expand/mount transition) before checking whether the input still
    // needs to be scrolled into view.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (isTrackedMeasurementInputStillFocused(document.activeElement, target)) {
          target.scrollIntoView({ block: "nearest" });
        }
      });
    });
  }, []);

  const handleMeasurementInputBlurCapture = useCallback((event: ReactFocusEvent<HTMLDivElement>) => {
    if (focusedMeasurementInputRef.current === event.target) {
      focusedMeasurementInputRef.current = null;
    }
  }, []);

  const measurementAuxiliaryFields = useMemo<MeasurementPanelAuxiliaryField[]>(() => {
    const warmupField: MeasurementPanelAuxiliaryField = {
      title: "Warm-Up",
      input: null,
      inlineLabel: "WARM-UP",
      useInlineFieldShell: false,
      showEmptyValue: false,
      hasValue: true,
      renderInput: () => (
        <LoggerToggleChip
          pressed={resolvedIsWarmup}
          label="Warm-up"
          ariaLabel="Warm-up set"
          onPress={handleToggleWarmup}
        />
      ),
    };

    const fields: MeasurementPanelAuxiliaryField[] = showWarmupToggle ? [warmupField] : [];

    if (showFailureToggle) {
      fields.push({
        title: "Reps / Failure",
        input: null,
        inlineLabel: "REPS / FAILURE",
        useInlineFieldShell: false,
        showEmptyValue: false,
        hasValue: true,
        renderInput: () => (
          <LoggerToggleChip
            pressed={resolvedIsFailure}
            label="Failure"
            ariaLabel="Failure"
            onPress={handleToggleFailure}
          />
        ),
      });
    }

    return fields;
  }, [handleToggleFailure, handleToggleWarmup, resolvedIsFailure, resolvedIsWarmup, showFailureToggle, showWarmupToggle]);
  // One plain line under the chips that says what the pressed chip does (loggerChipCaption.ts has the verified rules).
  // Nothing pressed: no line.
  const loggerChipCaption = describeLoggerChips({
    warmup: showWarmupToggle && resolvedIsWarmup,
    failure: resolvedIsFailure,
  });
  // v6 workout entry (PR 8): reps and/or weight only gets the big steppers; any other metric mix keeps the classic panel.
  const useBigSteppers = !showAllMeasurementInputs && usesBigSteppers(liveMeasurementMetrics);
  // Log all N: the remaining planned sets, logged one after another at the values on screen. It stops at the first set
  // that does not land (a bad value, a failed save) so one problem never repeats N times.
  const logAllRemaining = Math.max(0, (targetSetsMax ?? targetSetsMin ?? 0) - sets.length);
  const handleLogAllRemaining = useCallback(async () => {
    for (let index = 0; index < logAllRemaining; index += 1) {
      const before = latestSetsRef.current.length;
      await handleLogSet();
      if (latestSetsRef.current.length <= before) {
        break;
      }
    }
  }, [handleLogSet, logAllRemaining]);
  const bigStepperChips = useBigSteppers ? (
    <>
      {measurementAuxiliaryFields.map((field) => (
        <div key={field.title} className="min-w-0 flex-1">{field.renderInput?.({ inputClassName: "" })}</div>
      ))}
      {logAllRemaining > 1 ? (
        <WorkoutLogAllChip count={logAllRemaining} inactive={isSaveDisabled} onPress={() => { void handleLogAllRemaining(); }} />
      ) : null}
    </>
  ) : null;
  const persistCopilotFeedback = useCallback(async (
    nextSignal: SessionCopilotFeedbackSignal | null,
    nextNote: string,
    nextEffort: number | null,
    revertOnError = true,
  ) => {
    const normalizedSignal = normalizeSessionCopilotFeedbackSignal(nextSignal);
    const normalizedNote = normalizeSessionCopilotFeedbackNote(nextNote);
    const normalizedEffort = normalizeSessionCopilotFeedbackEffort(nextEffort);

    if (!updateCopilotFeedbackAction) {
      committedCopilotSignalRef.current = normalizedSignal;
      committedCopilotNoteRef.current = normalizedNote;
      committedCopilotEffortRef.current = normalizedEffort;
      setCopilotSignalState(normalizedSignal);
      setCopilotNoteState(normalizedNote ?? "");
      setRpe(normalizedEffort === null ? "" : String(normalizedEffort));
      return true;
    }
    setIsSavingCopilotFeedback(true);

    try {
      const result = await updateCopilotFeedbackAction({
        sessionId,
        sessionExerciseId,
        signal: normalizedSignal,
        note: normalizedNote,
        effort: normalizedEffort,
      });

      if (!result.ok) {
        if (revertOnError) {
          setCopilotSignalState(committedCopilotSignalRef.current);
          setCopilotNoteState(committedCopilotNoteRef.current ?? "");
          setRpe(committedCopilotEffortRef.current === null ? "" : String(committedCopilotEffortRef.current));
        }
        toast.error(result.error || "Could not save workout feedback.");
        return false;
      }

      const committedSignal = result.data
        ? normalizeSessionCopilotFeedbackSignal(result.data.signal)
        : normalizedSignal;
      const committedNote = result.data
        ? normalizeSessionCopilotFeedbackNote(result.data.note)
        : normalizedNote;
      const committedEffort = result.data
        ? normalizeSessionCopilotFeedbackEffort(result.data.effort)
        : normalizedEffort;
      committedCopilotSignalRef.current = committedSignal;
      committedCopilotNoteRef.current = committedNote;
      committedCopilotEffortRef.current = committedEffort;
      setCopilotSignalState(committedSignal);
      setCopilotNoteState(committedNote ?? "");
      setRpe(committedEffort === null ? "" : String(committedEffort));
      return true;
    } catch {
      if (revertOnError) {
        setCopilotSignalState(committedCopilotSignalRef.current);
        setCopilotNoteState(committedCopilotNoteRef.current ?? "");
        setRpe(committedCopilotEffortRef.current === null ? "" : String(committedCopilotEffortRef.current));
      }
      toast.error("Could not save workout feedback.");
      return false;
    } finally {
      setIsSavingCopilotFeedback(false);
    }
  }, [sessionExerciseId, sessionId, toast, updateCopilotFeedbackAction]);
  const handleCopilotSignalPress = useCallback(async (signal: SessionCopilotFeedbackSignal) => {
    const nextSignal = copilotSignalState === signal ? null : signal;
    setCopilotSignalState(nextSignal);
    await persistCopilotFeedback(nextSignal, copilotNoteState, selectedEffortValue);
  }, [copilotNoteState, copilotSignalState, persistCopilotFeedback, selectedEffortValue]);
  const handleCopilotNoteCommit = useCallback(async () => {
    const normalizedNote = normalizeSessionCopilotFeedbackNote(copilotNoteState);
    const committedSignal = committedCopilotSignalRef.current;
    const committedNote = committedCopilotNoteRef.current;
    const committedEffort = committedCopilotEffortRef.current;
    if (
      copilotSignalState === committedSignal
      && normalizedNote === committedNote
      && selectedEffortValue === committedEffort
    ) {
      return;
    }
    await persistCopilotFeedback(copilotSignalState, normalizedNote ?? "", selectedEffortValue);
  }, [copilotNoteState, copilotSignalState, persistCopilotFeedback, selectedEffortValue]);
  const handleCopilotEffortPress = useCallback(async (value: number) => {
    const nextEffort = selectedEffortValue === value ? null : value;
    setRpe(nextEffort === null ? "" : String(nextEffort));
    await persistCopilotFeedback(copilotSignalState, copilotNoteState, nextEffort);
  }, [copilotNoteState, copilotSignalState, persistCopilotFeedback, selectedEffortValue]);
  const hasCopilotNote = copilotNoteState.trim().length > 0;
  const shouldShowCopilotNoteInput = Boolean(copilotSignalState) || hasCopilotNote || hasSelectedEffortValue;
  const copilotWhyLabel = buildSessionCopilotActionLabel({
    targetSource: targetHint.source,
    isEditedFromCurrentTarget,
    didApplyLastTarget,
  });
  const copilotNoteContextLabel = buildSessionEffortContextLabel({
    signal: copilotSignalState,
    effortValue: hasSelectedEffortValue ? selectedEffortValue : null,
  });
  const copilotNotePlaceholder = buildSessionEffortNotePlaceholder({
    signal: copilotSignalState,
    effortValue: hasSelectedEffortValue ? selectedEffortValue : null,
  });
  const isCopilotFeedbackDirty = copilotSignalState !== committedCopilotSignalRef.current
    || normalizeSessionCopilotFeedbackNote(copilotNoteState) !== committedCopilotNoteRef.current
    || selectedEffortValue !== committedCopilotEffortRef.current;

  const setListRows = buildSetListRows({
    sets: animatedSets.map((item) => ({ stableId: item.stableId, isWarmup: item.is_warmup })),
    hiddenIds: new Set(pendingDeleteIds),
    feels: workoutFeel.feels,
    flags: workoutFeel.flags,
    justLoggedId,
    plannedSets: targetSetsMax ?? targetSetsMin ?? null,
    targetLabelFor: (absoluteIndex) => formatRepsWeightTarget(
      resolveSetFlowQuickLogTarget(setFlowQuickLogTargets, absoluteIndex, fallbackQuickLogTarget)
        ?? (absoluteIndex === sets.length ? toQuickLogTargetFromSuggestedValues(targetHint.suggestedValues) : null),
      unitLabel,
    ),
  });
  const loggedSetSummaryFor = (stableId: string) => {
    const set = animatedSets.find((item) => item.stableId === stableId);
    if (!set) {
      return "";
    }
    const isFailure = !set.is_warmup && set.notes === FAILURE_NOTE_SENTINEL;
    const hasOtherMetrics = [set.duration_seconds, set.distance, set.calories].some((value) => (value ?? 0) > 0);
    const repsWeight = hasOtherMetrics ? null : formatRepsWeightTarget({
      repsMax: set.reps > 0 ? set.reps : undefined,
      weightMax: set.weight > 0 ? set.weight : undefined,
      weightUnit: set.weight_unit ?? undefined,
    }, unitLabel);
    const text = repsWeight ?? getSessionSummaryItems({
      reps: set.reps,
      weight: set.weight,
      weightUnit: set.weight_unit ?? unitLabel,
      durationSeconds: set.duration_seconds,
      distance: set.distance,
      distanceUnit: set.distance_unit,
      calories: set.calories,
      failure: false,
      isWarmup: set.is_warmup,
      queueStatus: set.queueStatus,
      pending: set.pending,
      emptyLabel: "No measurements",
      includeWarmupTag: false,
    }).join(" · ");
    return isFailure ? `${text} · Failure` : text;
  };
  const loggedSetList = (
    <WorkoutSetList
      rows={setListRows}
      summaryFor={loggedSetSummaryFor}
      deletingIds={deletingSetIds}
      onDelete={handleDeleteWithUndo}
      deleteLabelNoun={useIntervalLanguage ? "interval" : "set"}
    />
  );

  return (
    <div
      className={cn(
        appTokens.currentSessionLoggerStack,
        "relative flex flex-col",
      )}
      data-testid="set-logger-card"
      onFocusCapture={handleMeasurementInputFocusCapture}
      onBlurCapture={handleMeasurementInputBlurCapture}
    >
      {/* Manual QA checklist:
          - Add/exercise metric hints are visible inside input boxes
          - No Set Timer UI remains; duration logging still works via mm:ss
          - RPE tooltip does not reserve blank space when closed
          - Save button remains stable while toggling measurements */}

      {loggedSetList}

      {/* Errors never render as red text here: every setError site also raises the in-flow notice (toast.error), and
          the box only gains a neutral outline while a value is invalid. */}
      <div
        data-logger-invalid={error ? "true" : undefined}
        className={cn(
          "relative z-[1] mt-2 overflow-hidden rounded-[1.05rem] border bg-[rgb(var(--surface-1-rgb)/0.16)]",
          error ? "border-[rgb(var(--text-primary)/0.55)]" : "border-[rgb(var(--accent-divider-rgb)/0.18)]",
        )}
      >
        {lastTimeLine ? (
          <button
            type="button"
            data-logger-last-time="true"
            aria-label={`${lastTimeLine}. Tap to fill reps and weight with it.`}
            onClick={handleApplyLastTime}
            className={cn(
              // The global unlayered button rule adds a full border and fill; the ! utilities keep only the divider.
              "flex min-h-11 w-full items-center gap-2 !rounded-none !border-x-0 !border-t-0 !border-b !border-[rgb(var(--accent-divider-rgb)/0.14)] !bg-transparent px-3 text-left text-[13px] font-medium leading-5 text-[rgb(var(--text-secondary))] transition-colors hover:text-[rgb(var(--text-primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[rgb(var(--accent)/0.5)]",
              tapFeedbackClass,
            )}
          >
            <span className="min-w-0 flex-1 truncate">{lastTimeLine}</span>
            <span aria-hidden="true" className="shrink-0 text-[12px] font-semibold text-[rgb(var(--accent))]">Tap to fill</span>
          </button>
        ) : null}
        <WorkoutEntrySection
          className={cn(
            appTokens.currentSessionLoggerPanel,
            "relative !space-y-0 !rounded-b-none !border-0 bg-transparent !p-0 shadow-none backdrop-blur-0",
          )}
          contentClassName="!space-y-0"
        >
          {useBigSteppers ? (
            <WorkoutStepperBlock
              showReps={liveMeasurementMetrics.reps}
              showWeight={liveMeasurementMetrics.weight}
              reps={reps}
              weight={weight}
              weightUnit={selectedWeightUnit}
              onRepsChange={setReps}
              onWeightChange={setWeight}
              equipment={exerciseEquipment}
              chips={bigStepperChips}
              caption={loggerChipCaption ? (
                <p data-logger-chip-caption="true" className="ds-caption text-center text-[rgb(var(--ds-secondary-rgb))] [text-wrap:balance]">
                  {loggerChipCaption}
                </p>
              ) : null}
            />
          ) : (
          <MeasurementPanelV2
            values={{
              reps,
              weight,
              duration: durationInput,
              distance,
              calories,
              weightUnit: selectedWeightUnit,
              distanceUnit,
            }}
            activeMetrics={liveMeasurementMetrics}
            isExpanded={isMetricsExpanded}
            onExpandedChange={setIsMetricsExpanded}
            onMetricToggle={undefined}
            onChange={(patch) => {
              if (patch.reps !== undefined) setReps(patch.reps);
              if (patch.weight !== undefined) setWeight(patch.weight);
              if (patch.duration !== undefined) setDurationInput(patch.duration);
              if (patch.distance !== undefined) setDistance(patch.distance);
              if (patch.calories !== undefined) {
                const nextCaloriesValue = patch.calories;
                setCalories((current) => {
                  const currentCalories = current.trim();
                  const nextCalories = nextCaloriesValue.trim();
                  const lastAutoEstimatedCalories = lastAutoEstimatedCaloriesRef.current;

                  if (currentCalories !== nextCalories) {
                    if (nextCalories === "" && currentCalories === lastAutoEstimatedCalories) {
                      didDismissAutoEstimatedCaloriesRef.current = true;
                    } else if (nextCalories.length > 0 && nextCalories !== lastAutoEstimatedCalories) {
                      didDismissAutoEstimatedCaloriesRef.current = true;
                    } else if (nextCalories === lastAutoEstimatedCalories) {
                      didDismissAutoEstimatedCaloriesRef.current = false;
                    }
                  }

                  return nextCaloriesValue;
                });
              }
              if (patch.weightUnit !== undefined) setSelectedWeightUnit(patch.weightUnit);
              if (patch.distanceUnit !== undefined) setDistanceUnit(patch.distanceUnit);
            }}
            className={tapFeedbackClass}
            showInnerHeader={false}
            layoutMode="horizontal-scroll"
            labelTreatment="floating-border"
            metricLabelOverrides={{
              // The time field steps and reads as m:ss (MeasurementPanelV2), so the label says so; "(s)" was wrong.
              time: "Time (m:ss)",
              distance: `Dist (${distanceUnit})`,
            }}
            visibleMetrics={liveSetInputOrder.visibleMetrics}
            metricOrder={liveSetInputOrder.metricOrder}
            dimmedMetrics={liveSetInputOrder.dimmedMetrics}
            rpe={undefined}
            onRpeChange={undefined}
            auxiliaryFields={measurementAuxiliaryFields}
            auxiliaryCaption={loggerChipCaption ? (
              <p data-logger-chip-caption="true" className="text-center text-[12px] font-medium leading-4 text-[rgb(var(--text-secondary))] [text-wrap:balance]">
                {loggerChipCaption}
              </p>
            ) : null}
            footerContent={null}
            showInlineStepControls
            wrapHorizontalFields
          />
          )}
        </WorkoutEntrySection>

        {attachedLoggerActionStrip}
      </div>
    </div>
  );
}

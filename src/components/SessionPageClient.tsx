"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ActionFeedbackToasts } from "@/components/ActionFeedbackToasts";
import { OfflineSyncBadge } from "@/components/OfflineSyncBadge";
import { SessionExerciseFocus, type SessionExerciseFocusItem } from "@/components/SessionExerciseFocus";
import { SessionHeaderControls } from "@/components/SessionHeaderControls";
import type { SessionFinishedExercise } from "@/components/session/SessionRowCards";
import { SessionDoneScreen } from "@/components/session/SessionDoneScreen";
import { EMPTY_DONE_CONTEXT, applicableNextTimeRows, buildNextTimeRows, toDoneExercises, type DoneExercise, type DoneScreenContext } from "@/lib/session-done-screen";
import type { DoneScreenActions, DoneScreenPlanUpdate } from "@/app/session/[id]/actions-done-screen";
import Link from "next/link";
import { useRestTimer } from "@/components/session/RestTimer";
import { WorkoutDockBar } from "@/components/session/WorkoutDockBar";
import { WorkoutDockProvider } from "@/components/session/workoutDock";
import { WorkoutSetFeelProvider } from "@/components/session/workoutSetFeelContext";
import { SetFeelPersistence, type UpdateSetFeelAction } from "@/components/session/SetFeelPersistence";
import type { WorkingWeightActions } from "@/components/session/WorkingWeightController";
import type { SetFeel, SetFlag } from "@/components/session/setListRows";
import { BottomActionSplit } from "@/components/layout/CanonicalBottomActions";
import { BottomDockButton, BottomDockLink } from "@/components/layout/BottomDockButton";
import { ContentRail } from "@/components/layout/ContentRail";
import { PublishBottomActions } from "@/components/layout/PublishBottomActions";
import { ScrollScreenWithBottomActions } from "@/components/layout/ScrollScreenWithBottomActions";
import { ConfirmDestructiveModal } from "@/components/ui/ConfirmDestructiveModal";
import { appTokens } from "@/components/ui/app/tokens";
import { resolveScreenRecipe } from "@/components/ui/app/screenContract";
import { useToast } from "@/components/ui/ToastProvider";
import { useToastMessageEffect } from "@/components/ui/useToastMessageEffect";
import { getReturnNavigationHref, useReturnNavigation } from "@/components/ui/useReturnNavigation";
import { toastActionResult } from "@/lib/action-feedback";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/cn";
import { writeInstallEarnedMoment } from "@/lib/install/earned-install-prompt";
import { clearActiveSessionHint, writeActiveSessionHint } from "@/lib/session-state-sync";
import { buildSessionFinishCheck, type SessionFinishCheck } from "@/lib/session-finish";
import type { FitnessDistanceUnit } from "@/lib/fitness-distance-units";
import type { SessionCopilotFeedbackSignal } from "@/lib/session-copilot-feedback";
import type { SetRow } from "@/types/db";
import type { ExerciseTimerCommand, ExerciseTimerSnapshot } from "@/lib/exercise-timer";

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

type ServerAction = (formData: FormData) => Promise<ActionResult<{
  sessionId: string;
}>>;
type ProgressionUpdateAction = (formData: FormData) => Promise<ActionResult>;
type CopilotFeedbackUpdateAction = (payload: {
  sessionId: string;
  sessionExerciseId: string;
  signal: SessionCopilotFeedbackSignal | null;
  note: string | null;
  effort: number | null;
}) => Promise<ActionResult<{ signal: SessionCopilotFeedbackSignal | null; note: string | null; effort: number | null; updatedAt: string | null }>>;

function getElapsedDuration(baseDurationSeconds: number, performedAt: string) {
  const parsed = Date.parse(performedAt);
  if (Number.isNaN(parsed)) {
    return baseDurationSeconds;
  }

  const elapsed = Math.floor((Date.now() - parsed) / 1000);
  return elapsed > 0 ? elapsed : baseDurationSeconds;
}

export function SessionPageClient({
  userId,
  sessionId,
  initialDurationSeconds,
  initialIsSessionCompleted,
  performedAt,
  routineName,
  sessionDayName,
  routineCycleLengthDays,
  sessionDayIndex,
  searchError,
  unitLabel,
  exercises,
  initialSelectedExerciseId = null,
  saveSessionAction,
  quickAddAction,
  requestedReturnTo,
  addSetAction,
  syncQueuedSetLogsAction,
  toggleSkipAction,
  removeExerciseAction,
  deleteSetAction,
  updateSessionExerciseCopilotFeedbackAction,
  updateSessionExerciseProgressionAction,
  updateSessionExerciseTimerAction,
  updateSetFeelAction,
  workingWeightActions,
  doneScreenActions,
  initialSetFeels,
  initialSetFlags,
  disableDraftPersistence = false,
}: {
  userId: string;
  sessionId: string;
  initialDurationSeconds: number | null;
  initialIsSessionCompleted: boolean;
  performedAt: string;
  routineName: string;
  sessionDayName: string;
  routineCycleLengthDays?: number | null;
  sessionDayIndex?: number | null;
  searchError?: string;
  unitLabel: string;
  exercises: SessionExerciseFocusItem[];
  initialSelectedExerciseId?: string | null;
  saveSessionAction: ServerAction;
  quickAddAction: import("react").ReactNode;
  requestedReturnTo?: string;
  addSetAction: (payload: AddSetPayload) => Promise<ActionResult<{ set: SetRow }>>;
  syncQueuedSetLogsAction: SyncQueuedSetLogsAction;
  toggleSkipAction: (formData: FormData) => Promise<ActionResult>;
  removeExerciseAction: (formData: FormData) => Promise<ActionResult>;
  deleteSetAction: (payload: { sessionId: string; sessionExerciseId: string; setId: string }) => Promise<ActionResult>;
  updateSessionExerciseCopilotFeedbackAction?: CopilotFeedbackUpdateAction;
  updateSessionExerciseProgressionAction: ProgressionUpdateAction;
  /** Saves per-set feel. Passed only while the feel flag is on (src/lib/session-set-feel-flag.ts); absent = nothing is saved. */
  updateSetFeelAction?: UpdateSetFeelAction;
  /** New working weight (v6 PR 9): read / apply / undo / re-test. Absent = no prompt, no Change, no up-line. */
  workingWeightActions?: WorkingWeightActions;
  /** Done screen (v6 PR 10): last time's numbers, "Update my plan with these" and its Undo. Absent = the screen shows what it holds and writes nothing. */
  doneScreenActions?: DoneScreenActions;
  initialSetFeels?: Readonly<Record<string, SetFeel>>;
  initialSetFlags?: Readonly<Record<string, SetFlag>>;
  updateSessionExerciseTimerAction?: (payload: {
    sessionId: string;
    sessionExerciseId: string;
    command: ExerciseTimerCommand;
  }) => Promise<ActionResult<{ timer: ExerciseTimerSnapshot }>>;
  disableDraftPersistence?: boolean;
}) {
  const sessionRecipe = resolveScreenRecipe("currentSession");
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(initialSelectedExerciseId);
  // Live per-exercise set counts, written by SessionExerciseFocus (read-only mirror of its local state, queued sets included).
  // The finish card reads it; a session opened already completed has no live list and uses the server snapshot.
  const liveProgressRef = useRef<SessionFinishedExercise[] | null>(null);
  const baseDurationSeconds = initialDurationSeconds ?? 0;
  const [durationSeconds, setDurationSeconds] = useState(baseDurationSeconds);
  const [isSessionCompleted, setIsSessionCompleted] = useState(initialIsSessionCompleted);
  // Set only when Finish is tapped with planned sets still unlogged; null means the sheet is closed.
  const [finishConfirm, setFinishConfirm] = useState<SessionFinishCheck | null>(null);
  const finishFormRef = useRef<HTMLFormElement>(null);
  // Finish guard: a second tap (or a confirm tap racing the first submit) must not send saveSessionAction twice, which
  // would also put an error toast over the summary the first save just opened.
  const finishInFlightRef = useRef(false);
  const [isFinishing, setIsFinishing] = useState(false);
  // Done screen (v6 PR 10). Finish opens it in "review" (the workout is still open); "Save workout" saves, "Back to it" returns.
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewSnapshot, setReviewSnapshot] = useState<{ exercises: DoneExercise[]; durationSeconds: number } | null>(null);
  const [doneContext, setDoneContext] = useState<DoneScreenContext>(EMPTY_DONE_CONTEXT);
  const [doneNote, setDoneNote] = useState("");
  const [updatePlan, setUpdatePlan] = useState(false);
  const [planUpdate, setPlanUpdate] = useState<DoneScreenPlanUpdate | null>(null);
  const doneContextLoadedRef = useRef(false);
  // Rest timer (DESIGN #2): local only, started by SessionExerciseFocus when a set is logged; cleared on finish.
  const restTimer = useRestTimer(sessionId, !isSessionCompleted);
  const toast = useToast();
  useToastMessageEffect("error", searchError, { id: "session-search-error" });
  const fallbackReturnHref = useMemo(
    () => getReturnNavigationHref({ fallbackHref: "/today", currentPath: `/session/${sessionId}`, requestedReturnTo }),
    [requestedReturnTo, sessionId],
  );
  const { navigateReturn } = useReturnNavigation(fallbackReturnHref ?? "/today");

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const url = new URL(window.location.href);
    if (selectedExerciseId) {
      url.searchParams.set("exerciseId", selectedExerciseId);
    } else {
      url.searchParams.delete("exerciseId");
    }

    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", nextHref);
  }, [selectedExerciseId]);

  useEffect(() => {
    if (isSessionCompleted) {
      clearActiveSessionHint(sessionId);
      return;
    }

    writeActiveSessionHint(sessionId);
  }, [isSessionCompleted, sessionId]);

  useEffect(() => {
    if (isSessionCompleted) {
      return;
    }

    setDurationSeconds(getElapsedDuration(baseDurationSeconds, performedAt));
    const timer = window.setInterval(() => {
      setDurationSeconds(getElapsedDuration(baseDurationSeconds, performedAt));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [baseDurationSeconds, isSessionCompleted, performedAt]);

  const hasExercises = exercises.length > 0;
  const weightUnit = unitLabel.toLowerCase().startsWith("kg") ? "kg" : "lbs";
  // What the done screen shows. Review: the list frozen when Finish was tapped. Saved: that same list after a save in this
  // visit, or (a workout opened already completed has no live list) the server rows.
  const doneExercises = useMemo<DoneExercise[]>(
    () => reviewSnapshot?.exercises ?? toDoneExercises(exercises, null),
    [exercises, reviewSnapshot],
  );
  const beginReview = () => {
    const snapshotExercises = toDoneExercises(exercises, liveProgressRef.current);
    setReviewSnapshot({ exercises: snapshotExercises, durationSeconds });
    setIsReviewing(true);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if ((!isReviewing && !isSessionCompleted) || !doneScreenActions || doneContextLoadedRef.current) {
      return;
    }
    doneContextLoadedRef.current = true;
    let cancelled = false;
    void doneScreenActions
      .read({ sessionId, exerciseIds: doneExercises.map((exercise) => exercise.exerciseId) })
      .then((result) => {
        if (!cancelled && result.ok && result.data) setDoneContext(result.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      doneContextLoadedRef.current = false;
    };
  }, [doneExercises, doneScreenActions, isReviewing, isSessionCompleted, sessionId]);
  const undoPlanUpdate = planUpdate && doneScreenActions
    ? () => {
        void doneScreenActions.undo({ sessionId, update: planUpdate }).then((result) => {
          if (result.ok) {
            setPlanUpdate(null);
            toast.success("Plan put back.");
          } else {
            toast.error(result.error);
          }
        });
      }
    : null;
  // The header stays on screen while an exercise is open. No menu button here: Pause (top right) returns to Today with
  // the workout still running, Finish (dock) ends it (sessionBackAction.ts). A completed workout shows Back instead.
  const floatingHeader = (
    <SessionHeaderControls
      routineName={routineName}
      sessionDayName={sessionDayName}
      backHref={fallbackReturnHref ?? "/today"}
      statusBadge={<OfflineSyncBadge userId={userId} variant="header" />}
      completed={isSessionCompleted}
      elapsedSeconds={isSessionCompleted ? undefined : durationSeconds}
    />
  );

  const emptyState = useMemo(
    () => (hasExercises ? null : (
      <div data-session-empty="true" className={cn(appTokens.currentSessionEmptyState, "grid gap-1 py-4 text-center")}>
        <p className="text-[15px] font-semibold text-[rgb(var(--text-primary))]">No exercises yet</p>
        <p>Tap Add below to put the first exercise in this workout.</p>
      </div>
    )),
    [hasExercises],
  );
  // Finish (narrow, left of Log set in the v6 dock). Opens the done screen; "Save workout" there submits the form in renderSessionActions.
  const finishButton = (
    <BottomDockButton
      type="button"
      intent="positive"
      className="!min-h-[44px]"
      data-haptic="medium"
      onClick={() => {
        // One tap opens the done screen when every planned set is logged; a confirm sheet only when some are unfinished.
        const check = buildSessionFinishCheck({ exercises, live: liveProgressRef.current });
        if (check.needsConfirm) {
          setFinishConfirm(check);
          return;
        }
        beginReview();
      }}
    >
      Finish
    </BottomDockButton>
  );
  // `row` is the action row the dock builds (Finish + Log set N, or add + Finish); the Finish form wraps it here.
  const renderSessionActions = (row: import("react").ReactNode) =>
    isSessionCompleted ? (
      // Post-workout summary dock: "View in History" opens this session's History detail, "Done" returns to Today.
      <BottomActionSplit
        secondary={(
          <BottomDockLink href={`/history/${sessionId}?returnTab=sessions`} intent="info" className="!min-h-[44px]">
            View in History
          </BottomDockLink>
        )}
        primary={(
          <BottomDockButton
            type="button"
            intent="positive"
            className="!min-h-[44px]"
            onClick={navigateReturn}
            data-session-summary-done="true"
          >
            Done
          </BottomDockButton>
        )}
      />
    ) : (
      <form
        ref={finishFormRef}
        action={async (formData) => {
          try {
            // "Update my plan with these": apply first so the saved workout and the plan agree. A failure here is told, the save goes on.
            if (updatePlan && doneScreenActions) {
              const items = applicableNextTimeRows(buildNextTimeRows(doneExercises, weightUnit)).map((row) => ({
                routineDayExerciseId: row.routineDayExerciseId as string,
                newWeight: row.nextWeight as number,
              }));
              if (items.length > 0) {
                const applied = await doneScreenActions.apply({ sessionId, items });
                if (applied.ok && applied.data) {
                  setPlanUpdate(applied.data);
                } else if (!applied.ok) {
                  toast.error(applied.error);
                }
              }
            }
            const result = await saveSessionAction(formData);
            toastActionResult(toast, result, {
              success: "Workout saved.",
              error: "Could not save workout.",
            });

            if (result.ok) {
              clearActiveSessionHint(sessionId);
              writeInstallEarnedMoment("workout-completed");
              setSelectedExerciseId(null);
              setIsReviewing(false);
              // Stay on this screen: it turns into the post-workout summary (DESIGN #1). "Done" in the dock goes to Today.
              setIsSessionCompleted(true);
              window.scrollTo({ top: 0 });
              // Saved: the guard stays on so nothing can submit this session again from this screen.
              return;
            }
          } catch {
            toast.error("Could not save workout.");
          }
          finishInFlightRef.current = false;
          setIsFinishing(false);
        }}
        // The urgent update lives here, not in the action: state set inside a form action waits for the whole action,
        // so the busy button (and the guard) would not show until the save had already finished.
        onSubmit={(event) => {
          if (finishInFlightRef.current) {
            event.preventDefault();
            return;
          }
          finishInFlightRef.current = true;
          setIsFinishing(true);
        }}
        className="w-full"
      >
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="durationSeconds" value={String(reviewSnapshot?.durationSeconds ?? durationSeconds)} />
        <input type="hidden" name="note" value={doneNote} />
        {isReviewing ? (
          <BottomActionSplit
            secondary={(
              <BottomDockButton type="button" intent="info" className="!min-h-[44px]" disabled={isFinishing} onClick={() => setIsReviewing(false)} data-done-back="true">
                Back to it
              </BottomDockButton>
            )}
            primary={(
              <BottomDockButton type="submit" intent="positive" className="!min-h-[44px]" loading={isFinishing} data-done-save="true">
                Save workout
              </BottomDockButton>
            )}
          />
        ) : row}
      </form>
    );

  return (
    <WorkoutSetFeelProvider initialFeels={initialSetFeels} initialFlags={initialSetFlags}>
    {updateSetFeelAction ? <SetFeelPersistence sessionId={sessionId} action={updateSetFeelAction} /> : null}
    <WorkoutDockProvider>
    <ScrollScreenWithBottomActions className={cn(appTokens.currentSessionScreenStack, "overflow-x-clip [touch-action:pan-x_pan-y]")} floatingHeader={floatingHeader} noticePlacement="above-dock">
      <PublishBottomActions>
        <WorkoutDockBar
          rest={restTimer.state && !isSessionCompleted ? { state: restTimer.state, now: restTimer.now, onAdjust: restTimer.adjust, onSkip: restTimer.skip } : null}
          finishButton={finishButton}
          renderActions={renderSessionActions}
          fallbackSecondary={quickAddAction}
        />
      </PublishBottomActions>

      <ContentRail className={cn(appTokens.currentSessionContentRail, "!gap-0 !py-0")}>
        <section
          data-screen-scaffold={sessionRecipe.scaffold}
          data-section-chrome={sessionRecipe.sectionChrome}
          data-footer-dock={sessionRecipe.footerDock}
          data-row-interaction={sessionRecipe.rowInteraction}
          className={cn(appTokens.currentSessionSectionStack, "!gap-0")}
        >
          <ActionFeedbackToasts />

          {isSessionCompleted ? (
            <SessionDoneScreen
              mode="saved"
              dayName={sessionDayName}
              durationSeconds={reviewSnapshot?.durationSeconds ?? durationSeconds}
              unit={weightUnit}
              exercises={doneExercises}
              context={doneContext}
              canUpdatePlan={false}
              updatePlan={false}
              onUpdatePlanChange={() => undefined}
              note={doneNote}
              onNoteChange={setDoneNote}
              planUpdatedCount={planUpdate?.updatedCount ?? 0}
              onUndoPlanUpdate={undoPlanUpdate}
            />
          ) : isReviewing ? (
            <SessionDoneScreen
              mode="review"
              dayName={sessionDayName}
              durationSeconds={reviewSnapshot?.durationSeconds ?? durationSeconds}
              unit={weightUnit}
              exercises={doneExercises}
              context={doneContext}
              canUpdatePlan={Boolean(doneScreenActions)}
              updatePlan={updatePlan}
              onUpdatePlanChange={setUpdatePlan}
              note={doneNote}
              onNoteChange={setDoneNote}
            />
          ) : null}
          {isSessionCompleted ? null : hasExercises ? (
            // Stays mounted (hidden) while the done screen is open so "Back to it" loses nothing.
            <div hidden={isReviewing} data-session-logger-host="true">
            <SessionExerciseFocus
              userId={userId}
              sessionId={sessionId}
              unitLabel={unitLabel}
              cycleLengthDays={routineCycleLengthDays ?? null}
              sessionDayIndex={sessionDayIndex ?? null}
              exercises={exercises}
              selectedExerciseId={selectedExerciseId}
              onSelectedExerciseIdChange={setSelectedExerciseId}
              addSetAction={addSetAction}
              syncQueuedSetLogsAction={syncQueuedSetLogsAction}
              workingWeightActions={workingWeightActions ?? null}
              toggleSkipAction={toggleSkipAction}
              removeExerciseAction={removeExerciseAction}
              deleteSetAction={deleteSetAction}
              updateSessionExerciseCopilotFeedbackAction={updateSessionExerciseCopilotFeedbackAction}
              updateSessionExerciseProgressionAction={updateSessionExerciseProgressionAction}
              updateSessionExerciseTimerAction={updateSessionExerciseTimerAction}
              disableDraftPersistence={disableDraftPersistence}
              bottomDockCenter={null}
              listFooter={(
                <Link
                  href={`/session/${sessionId}/add-exercise?returnTo=${encodeURIComponent(`/session/${sessionId}`)}`}
                  data-add-exercise="true"
                  className="mt-1 flex min-h-[48px] w-full items-center justify-center rounded-[var(--ds-radius-card)] !border border-dashed !border-[rgb(var(--ds-s4-rgb))] px-4 text-[15px] font-semibold text-[rgb(var(--ds-secondary-rgb))] transition-colors hover:!bg-[rgb(var(--ds-s2-rgb))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--ds-accent-text-rgb)/0.6)] motion-reduce:transition-none"
                >
                  Add exercise
                </Link>
              )}
              liveProgressRef={liveProgressRef}
              onSetLogged={restTimer.start}
            />
            </div>
          ) : null}

          {isSessionCompleted || isReviewing ? null : emptyState}
        </section>
      </ContentRail>
      {finishConfirm && !isSessionCompleted ? (
        <ConfirmDestructiveModal
          open
          title="Finish workout?"
          titleVariant="raw"
          description={finishConfirm.message}
          confirmLabel="Finish"
          confirmActionLabel="Finish"
          confirmVariant="primary"
          cancelLabel="Keep going"
          onCancel={() => setFinishConfirm(null)}
          onConfirm={() => {
            setFinishConfirm(null);
            beginReview();
          }}
        />
      ) : null}
    </ScrollScreenWithBottomActions>
    </WorkoutDockProvider>
    </WorkoutSetFeelProvider>
  );
}

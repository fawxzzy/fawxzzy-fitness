import { TodayFloatingHeaderSlot } from "@/app/today/TodayFloatingHeaderSlot";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isRoutineArchived, selectWithRoutineArchiveCompat } from "@/lib/routine-archive";
import { revalidatePath } from "next/cache";
import { TodayClientShell } from "@/app/today/TodayClientShell";
import { TodayStartButton } from "@/app/today/TodayStartButton";
import { TodayOfflineBridge } from "@/app/today/TodayOfflineBridge";
import { TodayDayPicker, type TodayWeekData } from "@/app/today/TodayDayPicker";
import { TodayDayBlock } from "@/app/today/TodayDayBlock";
import { TodayNoticeHost } from "@/app/today/TodayNoticeHost";
import { TodayRouteRevalidator } from "@/app/today/TodayRouteRevalidator";
import { TodayExerciseRows } from "@/app/today/TodayExerciseRows";
import { TodayInSessionCard } from "@/app/today/TodayInSessionCard";
import { loadTodayLastPerformanceLines } from "@/app/today/todayLastPerformance";
import { OfflineSyncBadge } from "@/components/OfflineSyncBadge";
import { EarnedInstallPrompt } from "@/components/install/EarnedInstallPrompt";
import { LoadingDiagnosticsClientBridge } from "@/components/shared/LoadingDiagnosticsClientBridge";
import { PublishBottomActions } from "@/components/layout/PublishBottomActions";
import { BottomActionSingle } from "@/components/layout/CanonicalBottomActions";
import {
  TodayOverviewContent,
  TodayOverviewScaffold,
  TodayRouteScaffold,
} from "@/components/today/TodayScreenFamily";
import { ScreenHeader } from "@/components/ui/app/ScreenHeader";
import { requireUser } from "@/lib/auth";
import { LoadingDiagnosticsCollector } from "@/lib/loading-diagnostics";
import type { ActionResult } from "@/lib/action-result";
import { runBestEffortSteps } from "@/lib/best-effort-steps";
import { buildExerciseProgressionStateLabel } from "@/lib/exercise-progression-state-label";
import { TODAY_CACHE_SCHEMA_VERSION, type TodayCacheSnapshot } from "@/lib/offline/today-cache";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";
import {
  buildTodayRoutinePayloadState,
  formatTodayHeaderSubtitle,
  resolveTodayDisplayDay,
} from "@/lib/today-page-state";
import { resolveTodayNoticeMessage } from "@/lib/today-notice";
import { buildTodayDayStats } from "@/lib/today-day-stats";
import { addDays, getWeekLookupDates, getWeekStartDate } from "@/lib/today-week";
import { parseTodayWeekPrefs, resolveTodayWeekPrefs, TODAY_WEEK_PREFS_COOKIE } from "@/lib/today-week-prefs";
import { resolveWeekDayIndexByDate } from "@/lib/today-week-schedule";
import {
  formatDateInTimeZone,
  formatRoutineDayStableDisplayName,
  getCurrentCycleOccurrenceContext,
  getRoutineDayResolvedWeekdayLabel,
  getTimeZoneDayWindow,
  resolveCompletedRoutineDayIndexesForOccurrence,
  resolveRoutineScheduleForToday,
} from "@/lib/routines";
import { buildCanonicalDaySummaries } from "@/lib/routine-day-loader";
import { loadProgressionUpdatesDisplayData } from "@/lib/progression-review-loader";
import type { ProgressionReviewDisplayItem } from "@/lib/progression-review-display";
import type { ProgressionStatusSurfaceItem } from "@/lib/progression-status-display";
import { getRunnableDayState } from "@/lib/runnable-day";
import { toExerciseCountSummaryInput } from "@/lib/day-summary";
import type { RoutineDayExerciseRow, RoutineDayRow, RoutineRow, SessionRow } from "@/types/db";
import { TodayRecoveryShadowPlacement } from "@/app/today/TodayRecoveryShadowPlacement";
import {
  applyProgressionReviewCandidateAction,
  promoteExerciseAction,
  revertProgressionReviewCandidateAction,
} from "@/app/progression-review/actions";
import {
  publishFitnessIntegrationStateForMember,
  recordFitnessSignalForMember,
} from "@/lib/ecosystem/fitness-integration-server";
import { prepareTodayRecoveryShadowPlacement } from "@/lib/ecosystem/fitness-shadow-placement";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { guardLiveSessionMutation, parseLiveSessionStatus } from "@/lib/session-live-mutation";
import { loadTodayRecoveryShadowPlacementSafely } from "@/app/today/recovery-shadow-placement.server";
import type { TodayNoRoutineState } from "@/lib/start-fast-guards";
import { loadTodayNoRoutineState } from "@/lib/start-fast-state.server";

export const dynamic = "force-dynamic";

function createLiveSessionMutationRepository(supabase: Awaited<ReturnType<typeof supabaseServer>>) {
  return {
    async readSession(sessionId: string) {
      const { data } = await supabase
        .from("sessions")
        .select("id, user_id, status")
        .eq("id", sessionId)
        .maybeSingle();

      const status = parseLiveSessionStatus(data?.status);
      return data && status
        ? {
            id: data.id,
            userId: data.user_id,
            status,
          }
        : null;
    },
    async readSessionExercise(sessionExerciseId: string) {
      const { data } = await supabase
        .from("session_exercises")
        .select("id, session_id, user_id")
        .eq("id", sessionExerciseId)
        .maybeSingle();

      return data
        ? {
            id: data.id,
            sessionId: data.session_id,
            userId: data.user_id,
          }
        : null;
    },
  };
}

type TodayBootstrapStep =
  | "routine fetch"
  | "routine days fetch"
  | "exercises fetch"
  | "completion fetch"
  | "in-progress fetch"
  | "progression review fetch"
  | "optional enrichments fetch";

function getTodayBootstrapErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }

  if (typeof error === "string" && error.trim()) {
    return error;
  }

  return "Unknown Today bootstrap error";
}

function logTodayBootstrapFailure(args: {
  step: TodayBootstrapStep;
  userId: string;
  routineId?: string | null;
  activeRoutineId?: string | null;
  error: unknown;
}) {
  console.error("[today/bootstrap] failed to load Today state", {
    step: args.step,
    userId: args.userId,
    routineId: args.routineId ?? null,
    activeRoutineId: args.activeRoutineId ?? null,
    message: getTodayBootstrapErrorMessage(args.error),
  });
}

// Failures return a result so the Discard dialog closes and shows this notice (TodayInSessionCard
// failureMessage); success still redirects to a fresh Today.
const DISCARD_IN_PROGRESS_FAILED_MESSAGE = "Could not discard the workout. Try again.";

// Every failure also revalidates Today, so a screen that is out of date (the workout was already discarded in another
// tab, or a partial delete) re-renders from the server instead of leaving a Discard button that can only fail again.
function discardInProgressFailed(): ActionResult {
  revalidatePath("/today");
  return { ok: false, error: DISCARD_IN_PROGRESS_FAILED_MESSAGE };
}

async function discardInProgressSessionAction(formData: FormData): Promise<ActionResult> {
  "use server";

  const user = await requireUser();
  const supabase = await supabaseServer();
  const sessionId = String(formData.get("sessionId") ?? "").trim();

  if (!sessionId) {
    return discardInProgressFailed();
  }

  const liveSession = await guardLiveSessionMutation(createLiveSessionMutationRepository(supabase), {
    userId: user.id,
    sessionId,
  });

  if (!liveSession.ok) {
    return discardInProgressFailed();
  }

  const { data: sessionExerciseRows, error: sessionExerciseReadError } = await supabase
    .from("session_exercises")
    .select("id")
    .eq("session_id", sessionId)
    .eq("user_id", user.id);

  if (sessionExerciseReadError) {
    return discardInProgressFailed();
  }

  const sessionExerciseIds = (sessionExerciseRows ?? []).map((row) => row.id);
  if (sessionExerciseIds.length > 0) {
    const { error: setsDeleteError } = await supabase
      .from("sets")
      .delete()
      .in("session_exercise_id", sessionExerciseIds)
      .eq("user_id", user.id);

    if (setsDeleteError) {
      return discardInProgressFailed();
    }

    const { error: sessionExerciseDeleteError } = await supabase
      .from("session_exercises")
      .delete()
      .eq("session_id", sessionId)
      .eq("user_id", user.id);

    if (sessionExerciseDeleteError) {
      return discardInProgressFailed();
    }
  }

  const { error: sessionDeleteError } = await supabase
    .from("sessions")
    .delete()
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .eq("status", "in_progress");

  if (sessionDeleteError) {
    return discardInProgressFailed();
  }

  const now = new Date();

  // The workout is gone from here on: telemetry is best-effort and can never turn this into a reported failure.
  await runBestEffortSteps("today.discardInProgressSession", [
    ["recordFitnessSignal", () => recordFitnessSignalForMember({
      memberId: user.id,
      signalType: "workout_missed",
      reason: "session_discarded",
      emittedAt: now,
      payload: {
        memberId: user.id,
        sessionId,
        scheduledAt: now.toISOString(),
        missReasonCode: "discarded_in_progress",
        consecutiveMisses: 1,
      },
    })],
    ["publishFitnessIntegrationState", () => publishFitnessIntegrationStateForMember({
      memberId: user.id,
      reason: "session_discarded",
      now,
    })],
  ]);

  redirect("/today");
}

export default async function TodayPage(
  props: {
    searchParams?: Promise<{
      notice?: string;
      focus?: string;
      shadowPlacement?: string;
    }>;
  }
) {
  const searchParams = await props.searchParams;
  const diagnostics = new LoadingDiagnosticsCollector("/today");
  const user = await requireUser({
    gate: "today.auth.session",
    route: "/today",
    blockingReason: "Waiting for authenticated session before loading Today.",
    timeoutMs: 5000,
    collector: diagnostics,
  });
  const profile = await diagnostics.measure("today.profile.bootstrap", () => ensureProfile(user.id), {
    blockingReason: "Waiting for Today profile bootstrap.",
    metadata: {
      userId: user.id,
    },
    timeoutMs: 5000,
  });
  const supabase = await supabaseServer();

  let activeRoutine: RoutineRow | null = null;
  let todayRoutineDay: RoutineDayRow | null = null;
  let allDayExercises: RoutineDayExerciseRow[] = [];
  let todayDayIndex: number | null = null;
  let todayReferenceDate: string | null = null;
  let weekData: TodayWeekData | null = null;
  let completedTodayCount = 0;
  let completedDayIndexes: number[] = [];
  let inProgressSession: SessionRow | null = null;
  let inProgressSessionLoggedSetCount = 0;
  let inProgressExerciseProgressByRoutineExerciseId: Record<string, { loggedSetCount: number; isSkipped: boolean; targetSetsMin: number | null; targetSetsMax: number | null }> = {};
  let inProgressExerciseProgressByExerciseId: Record<string, { loggedSetCount: number; isSkipped: boolean; targetSetsMin: number | null; targetSetsMax: number | null }> = {};
  let fetchFailed = false;
  let detailedRoutineStateFailed = false;
  let routineDays: RoutineDayRow[] = [];

  const markBootstrapFailure = (step: TodayBootstrapStep, error: unknown, routineId = activeRoutine?.id ?? null) => {
    fetchFailed = true;
    if (step === "routine days fetch" || step === "exercises fetch" || step === "optional enrichments fetch") {
      detailedRoutineStateFailed = true;
    }
    logTodayBootstrapFailure({
      step,
      userId: user.id,
      routineId,
      activeRoutineId: profile.active_routine_id,
      error,
    });
  };

  if (profile.active_routine_id) {
    const activeRoutineId = profile.active_routine_id;
    try {
      activeRoutine = await diagnostics.measure("today.active-routine.fetch", async () => {
        const TODAY_ROUTINE_SELECT = "id, user_id, name, cycle_length_days, schedule_mode, start_date, timezone, updated_at, weight_unit";
        const { data: routine, error: routineError } = await selectWithRoutineArchiveCompat<RoutineRow>((withArchive) => supabase
          .from("routines")
          .select(withArchive ? `${TODAY_ROUTINE_SELECT}, archived_at` : TODAY_ROUTINE_SELECT)
          .eq("id", activeRoutineId)
          .eq("user_id", user.id)
          .maybeSingle<RoutineRow>());

        if (routineError) {
          throw routineError;
        }

        // Archiving clears the active pointer; an archived routine that is still referenced is treated as no
        // active routine, so Today shows the no-routine panel (loadTodayNoRoutineState) instead of a plan the person archived.
        return routine && !isRoutineArchived(routine) ? routine : null;
      }, {
        blockingReason: "Waiting for Today active routine lookup.",
        metadata: {
          activeRoutineId: profile.active_routine_id,
          userId: user.id,
        },
        timeoutMs: 7000,
      });
    } catch (error) {
      markBootstrapFailure("routine fetch", error, profile.active_routine_id);
    }
  }

  // No active routine: starter plans only on a true first run (no routines, no finished workouts). People with
  // routines pick one of theirs; all-archived adds "Restore a routine"; any failed read shows the plain Routines card.
  let noRoutineState: TodayNoRoutineState | null = null;
  if (!activeRoutine && !fetchFailed) {
    try {
      noRoutineState = await loadTodayNoRoutineState(supabase, user.id);
    } catch (error) {
      logTodayBootstrapFailure({ step: "routine fetch", userId: user.id, routineId: null, activeRoutineId: profile.active_routine_id, error });
      noRoutineState = { kind: "choose" };
    }
  }

  if (activeRoutine) {
    try {
      const { dayIndex, todayDate } = resolveRoutineScheduleForToday({
        cycleLengthDays: activeRoutine.cycle_length_days,
        scheduleMode: activeRoutine.schedule_mode,
        startDate: activeRoutine.start_date,
        profileTimeZone: activeRoutine.timezone || profile.timezone,
      });

      todayReferenceDate = todayDate;
      todayDayIndex = dayIndex;
    } catch (error) {
      markBootstrapFailure("routine days fetch", error);
      todayDayIndex = null;
    }

    try {
      routineDays = await diagnostics.measure("today.routine-days.fetch", async () => {
        const { data: routineDayRows, error: routineDaysError } = await supabase
          .from("routine_days")
          .select("id, user_id, routine_id, day_index, name, is_rest, is_optional, notes")
          .eq("routine_id", activeRoutine.id)
          .eq("user_id", user.id)
          .order("day_index", { ascending: true });

        if (routineDaysError) {
          throw routineDaysError;
        }

        return (routineDayRows ?? []) as RoutineDayRow[];
      }, {
        blockingReason: "Waiting for Today routine-day rows.",
        metadata: {
          activeRoutineId: activeRoutine.id,
          userId: user.id,
        },
        timeoutMs: 7000,
      });
      todayRoutineDay = routineDays.find((day) => day.day_index === todayDayIndex) ?? null;
    } catch (error) {
      markBootstrapFailure("routine days fetch", error);
    }

    if (routineDays.length > 0) {
      try {
        allDayExercises = await diagnostics.measure("today.day-exercises.fetch", async () => {
          const { data: allExercises, error: exercisesError } = await supabase
            .from("routine_day_exercises")
            .select("id, user_id, routine_day_id, exercise_id, position, target_sets, target_reps, target_reps_min, target_reps_max, target_weight, target_weight_unit, target_duration_seconds, target_distance, target_distance_unit, target_calories, measurement_type, default_unit, notes, progression_playbook_id, progression_playbook_config")
            .in("routine_day_id", routineDays.map((day) => day.id))
            .eq("user_id", user.id)
            .order("position", { ascending: true });

          if (exercisesError) {
            throw exercisesError;
          }

          return (allExercises ?? []) as RoutineDayExerciseRow[];
        }, {
          blockingReason: "Waiting for Today routine-day exercises.",
          metadata: {
            routineDayCount: routineDays.length,
            userId: user.id,
          },
          timeoutMs: 7000,
        });
      } catch (error) {
        markBootstrapFailure("exercises fetch", error);
      }
    }

    try {
      const completionSummary = await diagnostics.measure("today.completed-sessions.fetch", async () => {
        const routineTimeZone = activeRoutine.timezone || profile.timezone;
        const dayIndexes = routineDays.map((day, index) => (
          Number.isFinite(day.day_index) ? day.day_index : index + 1
        ));
        const todayWindow = getTimeZoneDayWindow(routineTimeZone);
        const cycleOccurrenceContext = activeRoutine.start_date && todayDayIndex !== null
          ? getCurrentCycleOccurrenceContext({
              cycleLengthDays: activeRoutine.cycle_length_days,
              startDate: activeRoutine.start_date,
              profileTimeZone: routineTimeZone,
              dayIndexes,
            })
          : null;
        const { startIso: cycleStartIso, endIso: cycleEndIso } = cycleOccurrenceContext
          ? {
              startIso: `${cycleOccurrenceContext.queryStartDate}T00:00:00.000Z`,
              endIso: `${cycleOccurrenceContext.queryEndDate}T00:00:00.000Z`,
            }
          : todayWindow;

        const { count: completedTodayCountValue, error: completedTodayCountError } = await supabase
          .from("sessions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("status", "completed")
          .eq("routine_id", activeRoutine.id)
          .gte("performed_at", todayWindow.startIso)
          .lt("performed_at", todayWindow.endIso)
          .limit(1);

        if (completedTodayCountError) {
          throw completedTodayCountError;
        }

        const { data: completedTodaySessions, error: completedTodaySessionsError } = await supabase
          .from("sessions")
          .select("routine_day_index, performed_at")
          .eq("user_id", user.id)
          .eq("status", "completed")
          .eq("routine_id", activeRoutine.id)
          .gte("performed_at", cycleStartIso)
          .lt("performed_at", cycleEndIso);

        if (completedTodaySessionsError) {
          throw completedTodaySessionsError;
        }

        return {
          completedTodayCountValue: completedTodayCountValue ?? 0,
          completedDayIndexes: cycleOccurrenceContext
            ? resolveCompletedRoutineDayIndexesForOccurrence({
                sessions: completedTodaySessions ?? [],
                occurrenceDateByDayIndex: cycleOccurrenceContext.occurrenceDateByDayIndex,
                timeZone: routineTimeZone,
              })
            : [...new Set(
                (completedTodaySessions ?? [])
                  .map((session) => session.routine_day_index)
                  .filter((value): value is number => Number.isFinite(value)),
              )],
        };
      }, {
        blockingReason: "Waiting for Today completed-session summary.",
        metadata: {
          activeRoutineId: activeRoutine.id,
          userId: user.id,
        },
        timeoutMs: 7000,
      });

      completedTodayCount = completionSummary.completedTodayCountValue;
      completedDayIndexes = completionSummary.completedDayIndexes;
    } catch (error) {
      markBootstrapFailure("completion fetch", error);
    }

    // Week strip data (v6 PR 7): the routine day per date from the same schedule resolver, the dates with a finished
    // workout this week, and whether this person has finished any workout yet (first-time tip). Never fatal: without
    // it Today shows the single-day screen it always had.
    if (todayReferenceDate && routineDays.length > 0 && !fetchFailed) {
      try {
        const routineTimeZone = activeRoutine.timezone || profile.timezone;
        const weekDates = getWeekLookupDates(todayReferenceDate);
        const weekMonday = getWeekStartDate(todayReferenceDate);
        const [doneSessionsResult, finishedCountResult] = await Promise.all([
          supabase
            .from("sessions")
            .select("performed_at")
            .eq("user_id", user.id)
            .eq("status", "completed")
            .eq("routine_id", activeRoutine.id)
            .gte("performed_at", `${addDays(weekMonday, -1)}T00:00:00.000Z`)
            .lt("performed_at", `${addDays(weekMonday, 8)}T00:00:00.000Z`),
          supabase
            .from("sessions")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id)
            .eq("status", "completed"),
        ]);
        const cookieStore = await cookies();
        if (doneSessionsResult.error) {
          throw doneSessionsResult.error;
        }
        const weekDateSet = new Set(weekDates.filter((date) => date >= weekMonday));
        const doneDates = [...new Set(
          (doneSessionsResult.data ?? [])
            .map((row) => formatDateInTimeZone(new Date(row.performed_at), routineTimeZone))
            .filter((date): date is string => date !== null && weekDateSet.has(date)),
        )];
        weekData = {
          routineId: activeRoutine.id,
          dayIndexByDate: resolveWeekDayIndexByDate({
            todayDate: todayReferenceDate,
            cycleLengthDays: activeRoutine.cycle_length_days,
            scheduleMode: activeRoutine.schedule_mode,
            startDate: activeRoutine.start_date,
          }),
          doneDates,
          routineStartDate: activeRoutine.start_date ?? null,
          scheduleMode: activeRoutine.schedule_mode ?? null,
          initialPrefs: resolveTodayWeekPrefs(
            parseTodayWeekPrefs(cookieStore.get(TODAY_WEEK_PREFS_COOKIE)?.value),
            { routineId: activeRoutine.id, weekStart: weekMonday },
          ),
          showFirstTimeTip: !finishedCountResult.error && (finishedCountResult.count ?? 0) === 0,
        };
      } catch (error) {
        logTodayBootstrapFailure({
          step: "optional enrichments fetch",
          userId: user.id,
          routineId: activeRoutine.id,
          activeRoutineId: profile.active_routine_id,
          error,
        });
        weekData = null;
      }
    }

    try {
      inProgressSession = await diagnostics.measure("today.in-progress-session.fetch", async () => {
        const { data: inProgress, error: inProgressError } = await supabase
          .from("sessions")
          .select("id, user_id, performed_at, notes, routine_id, routine_day_index, name, routine_day_name, duration_seconds, status")
          .eq("user_id", user.id)
          .eq("routine_id", activeRoutine.id)
          .eq("status", "in_progress")
          .order("performed_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (inProgressError) {
          throw inProgressError;
        }

        return (inProgress as SessionRow | null) ?? null;
      }, {
        blockingReason: "Waiting for Today in-progress session hint.",
        metadata: {
          activeRoutineId: activeRoutine.id,
          userId: user.id,
        },
        timeoutMs: 7000,
      });
    } catch (error) {
      markBootstrapFailure("in-progress fetch", error);
    }

    if (inProgressSession?.id) {
      try {
        const { data: sessionExercises, error: sessionExercisesError } = await supabase
          .from("session_exercises")
          .select("id, exercise_id, routine_day_exercise_id, is_skipped, target_sets_min, target_sets_max")
          .eq("session_id", inProgressSession.id)
          .eq("user_id", user.id);

        if (sessionExercisesError) {
          markBootstrapFailure("in-progress fetch", sessionExercisesError);
        } else {
          const sessionExerciseIds = (sessionExercises ?? []).map((row) => row.id);
          if (sessionExerciseIds.length > 0) {
            const { data: setRows, error: setsError } = await supabase
              .from("sets")
              .select("session_exercise_id")
              .eq("user_id", user.id)
              .in("session_exercise_id", sessionExerciseIds);

            if (setsError) {
              markBootstrapFailure("in-progress fetch", setsError);
            } else {
              const setCountsBySessionExerciseId = (setRows ?? []).reduce<Record<string, number>>((acc, row) => {
                const key = row.session_exercise_id;
                if (!key) return acc;
                acc[key] = (acc[key] ?? 0) + 1;
                return acc;
              }, {});

              inProgressSessionLoggedSetCount = Object.values(setCountsBySessionExerciseId).reduce((sum, count) => sum + count, 0);

              inProgressExerciseProgressByRoutineExerciseId = {};
              inProgressExerciseProgressByExerciseId = {};

              for (const sessionExercise of sessionExercises ?? []) {
                const progress = {
                  loggedSetCount: setCountsBySessionExerciseId[sessionExercise.id] ?? 0,
                  isSkipped: sessionExercise.is_skipped === true,
                  targetSetsMin: sessionExercise.target_sets_min,
                  targetSetsMax: sessionExercise.target_sets_max,
                };

                if (sessionExercise.routine_day_exercise_id) {
                  inProgressExerciseProgressByRoutineExerciseId[sessionExercise.routine_day_exercise_id] = progress;
                }

                if (sessionExercise.exercise_id && !(sessionExercise.exercise_id in inProgressExerciseProgressByExerciseId)) {
                  inProgressExerciseProgressByExerciseId[sessionExercise.exercise_id] = progress;
                }
              }
            }
          }
        }
      } catch (error) {
        markBootstrapFailure("in-progress fetch", error);
      }
    }
  }

  let normalizedDaySummaries: Awaited<ReturnType<typeof buildCanonicalDaySummaries>>["summaries"] = [];
  if (routineDays.length > 0) {
    try {
      const { summaries } = await diagnostics.measure("today.canonical-day-summaries.fetch", async () => buildCanonicalDaySummaries({
        supabase,
        routineDays,
        allDayExercises,
      }), {
        blockingReason: "Waiting for Today canonical day summaries.",
        metadata: {
          routineDayCount: routineDays.length,
          userId: user.id,
        },
        timeoutMs: 7000,
      });
      normalizedDaySummaries = summaries;
    } catch (error) {
      markBootstrapFailure("optional enrichments fetch", error);
    }
  }
  const normalizedDayByIndex = new Map(normalizedDaySummaries.map((entry) => [entry.day.day_index, entry]));
  const exerciseNameByRoutineExerciseId = new Map(
    normalizedDaySummaries.flatMap((summary) => summary.runnableExercises.map((exercise) => [exercise.id, exercise.displayName] as const)),
  );
  const routineDayNameById = new Map(
    routineDays.map((day) => [
      day.id,
      day.name?.trim() || `Day ${day.day_index}`,
    ] as const),
  );
  const routineDayIndexById = new Map(
    routineDays.map((day) => [day.id, day.day_index] as const),
  );
  // "Last: 5 × 225 lb" per exercise for Today's compact list (wave 2 "Start fast"): one read of exercise_stats,
  // never fatal (an empty map just hides the line).
  const lastPerformanceByExerciseId = allDayExercises.length > 0
    ? await loadTodayLastPerformanceLines({
        supabase,
        userId: user.id,
        exerciseIds: normalizedDaySummaries.flatMap((summary) => summary.runnableExercises.map((exercise) => exercise.details?.id ?? exercise.exercise_id)),
      })
    : new Map<string, string>();
  const progressionUpdatesEnabled = isFeatureEnabled("progressionUpdatesSurface");
  const earnedInstallPromptEnabled = isFeatureEnabled("earnedInstallPromptTiming");
  let progressionReviewItems: ProgressionReviewDisplayItem[] = [];
  let progressionStatusItems: ProgressionStatusSurfaceItem[] = [];
  if (progressionUpdatesEnabled && activeRoutine && !inProgressSession && allDayExercises.length > 0) {
    try {
      const progressionUpdates = await diagnostics.measure("today.progression-review.fetch", () => loadProgressionUpdatesDisplayData({
        supabase,
        userId: user.id,
        routineId: activeRoutine.id,
        fallbackWeightUnit: activeRoutine.weight_unit,
        exercises: allDayExercises,
        exerciseNameByRoutineExerciseId,
        routineDayNameById,
        routineDayIndexById,
      }), {
        blockingReason: "Waiting for Today progression review candidates.",
        metadata: {
          activeRoutineId: activeRoutine.id,
          exerciseCount: allDayExercises.length,
          userId: user.id,
        },
        timeoutMs: 7000,
      });
      progressionReviewItems = progressionUpdates.readyItems;
      progressionStatusItems = progressionUpdates.statusSurfaceItems;
    } catch (error) {
      logTodayBootstrapFailure({
        step: "progression review fetch",
        userId: user.id,
        routineId: activeRoutine.id,
        activeRoutineId: profile.active_routine_id,
        error,
      });
    }
  }
  // Manual QA checklist:
  // - Start from the default day, back out, and confirm Resume still targets that same day.
  // - Select a different day, start workout, back out, and confirm Resume restores that selected day instead of recalculating calendar today.
  // - Hard refresh Today with an active session and confirm the started day still resumes.
  const fallbackTemplateDay = todayRoutineDay ?? routineDays[0] ?? null;
  const displayDay = resolveTodayDisplayDay({
    calendarDayIndex: todayDayIndex,
    todayRoutineDay,
    fallbackRoutineDay: fallbackTemplateDay,
    routineDays,
    inProgressSession,
  });
  const effectiveDayIndex = displayDay.dayIndex;
  const effectiveRoutineDay = displayDay.routineDay;
  const effectiveDaySummary = effectiveRoutineDay ? normalizedDayByIndex.get(effectiveRoutineDay.day_index) ?? null : null;
  const routineDayName = effectiveDayIndex !== null
    ? formatRoutineDayStableDisplayName({
        name: displayDay.dayName,
        dayIndex: effectiveDayIndex,
        startDate: activeRoutine?.start_date ?? null,
      })
    : displayDay.dayName;
  const routineDayWeekday = activeRoutine?.start_date && effectiveDayIndex !== null
    ? getRoutineDayResolvedWeekdayLabel({
        dayIndex: effectiveDayIndex,
        startDate: activeRoutine.start_date,
        cycleLengthDays: activeRoutine.cycle_length_days,
        scheduleMode: activeRoutine.schedule_mode,
        profileTimeZone: activeRoutine.timezone || profile.timezone,
        referenceDate: todayReferenceDate,
        weekday: "short",
      })
    : null;
  const routinePayloadState = buildTodayRoutinePayloadState({
    activeRoutine,
    effectiveDayIndex,
    routineDayName,
    routineDayWeekday,
    isRest: effectiveRoutineDay?.is_rest ?? false,
    isOptional: Boolean(effectiveRoutineDay?.is_optional),
    state: effectiveDaySummary?.state ?? getRunnableDayState({
      isRest: effectiveRoutineDay?.is_rest ?? false,
      runnableExerciseCount: 0,
      invalidExerciseCount: 0,
    }),
    routineDayId: effectiveRoutineDay?.id ?? null,
    fallbackDayIndex: fallbackTemplateDay?.day_index ?? todayDayIndex,
  });
  const hasDetailedRoutineState = Boolean(
    routinePayloadState && normalizedDaySummaries.length > 0 && !detailedRoutineStateFailed,
  );

  const todayPayload = {
    routine: routinePayloadState,
    exercises: (effectiveDaySummary?.runnableExercises ?? []).map((exercise) => {
      const progress = inProgressExerciseProgressByRoutineExerciseId[exercise.id]
        ?? inProgressExerciseProgressByExerciseId[exercise.details?.id ?? exercise.exercise_id]
        ?? null;

      return {
        id: exercise.id,
        exerciseId: exercise.details?.id ?? exercise.exercise_id,
        name: exercise.displayName,
        targets: exercise.goalLine,
        loggedSetCount: progress?.loggedSetCount ?? 0,
        isSkipped: progress?.isSkipped ?? false,
        targetSetsMin: progress?.targetSetsMin ?? null,
        targetSetsMax: progress?.targetSetsMax ?? null,
        notes: exercise.notes,
        measurement_type: exercise.details?.measurement_type ?? exercise.measurement_type ?? null,
        primary_muscle: exercise.details?.primary_muscle ?? null,
        equipment: exercise.details?.equipment ?? null,
        movement_pattern: exercise.details?.movement_pattern ?? null,
        kind: exercise.details?.kind ?? null,
        type: exercise.details?.type ?? null,
        tags: exercise.details?.tags ?? null,
        categories: exercise.details?.categories ?? null,
        isCardio: toExerciseCountSummaryInput({
          measurement_type: exercise.details?.measurement_type ?? exercise.measurement_type ?? null,
          equipment: exercise.details?.equipment ?? null,
          movement_pattern: exercise.details?.movement_pattern ?? null,
          primary_muscle: exercise.details?.primary_muscle ?? null,
          kind: exercise.details?.kind ?? null,
          type: exercise.details?.type ?? null,
          tags: exercise.details?.tags ?? null,
          categories: exercise.details?.categories ?? null,
        }).isCardio,
        progressionStateLabel: buildExerciseProgressionStateLabel({
          progression_playbook_id: exercise.progression_playbook_id ?? null,
          progression_playbook_config: exercise.progression_playbook_config ?? null,
        }),
        image_howto_path: exercise.details?.image_howto_path ?? null,
        image_icon_path: exercise.details?.image_icon_path ?? null,
        slug: exercise.details?.slug ?? null,
        how_to_short: exercise.details?.how_to_short ?? null,
      };
    }),
    completedTodayCount,
    inProgressSessionId: inProgressSession?.id ?? null,
  };
  const todayNotice = resolveTodayNoticeMessage({ notice: searchParams?.notice });
  const todaySnapshot: TodayCacheSnapshot | null =
    todayPayload.routine === null
      ? null
        : {
          schemaVersion: TODAY_CACHE_SCHEMA_VERSION,
          userId: user.id,
          capturedAt: new Date().toISOString(),
          routine: todayPayload.routine,
          exercises: todayPayload.exercises,
          hints: {
            inProgressSessionId: todayPayload.inProgressSessionId,
            completedTodayCount,
            recentExerciseIds: (effectiveDaySummary?.runnableExercises ?? []).map((exercise) => exercise.exercise_id),
          },
        };
  const shouldLoadRecoveryShadowPlacement =
    searchParams?.shadowPlacement === "recovery_reset_shadow_placement"
    || searchParams?.focus === "recovery_reset_shadow";
  const recoveryShadowPlacement = fetchFailed || !shouldLoadRecoveryShadowPlacement
    ? null
    : await diagnostics.measure("today.recovery-shadow.fetch", () => loadTodayRecoveryShadowPlacementSafely({
      memberId: user.id,
      loadPlacement: prepareTodayRecoveryShadowPlacement,
    }), {
      blockingReason: "Waiting for Today recovery shadow placement.",
      metadata: {
        userId: user.id,
      },
      timeoutMs: 5000,
    });
  return (
    <TodayRouteScaffold
      floatingHeader={todayPayload.routine && !todayPayload.inProgressSessionId && hasDetailedRoutineState ? (
          // The day picker portals the "Today" header into one of these slots (its subtitle follows the selected day).
          <>
            <div id="today-routine-switch-floating-header-slot" />
            <TodayFloatingHeaderSlot />
          </>
        ) : (
          <ScreenHeader
            kind="tab"
            title="Today"
            subtitle={todayPayload.routine
              ? formatTodayHeaderSubtitle(todayPayload.routine.dayName, todayPayload.routine.name)
              : "No active routine"}
            status={<OfflineSyncBadge userId={user.id} variant="header" label={fetchFailed ? "Offline" : null} />}
          />
        )}
    >
      <LoadingDiagnosticsClientBridge entries={diagnostics.snapshot()} />
      <TodayRouteRevalidator />
      {todayPayload.routine && hasDetailedRoutineState ? (
        <TodayOverviewContent>
          {recoveryShadowPlacement ? (
            <TodayRecoveryShadowPlacement
              placementId={recoveryShadowPlacement.placementId}
              surfaceId={recoveryShadowPlacement.surfaceId}
              sourceOutboundId={recoveryShadowPlacement.sourceOutboundId}
              cohortId={recoveryShadowPlacement.cohortId}
              destinationHref={recoveryShadowPlacement.destinationHref}
              destinationPath={recoveryShadowPlacement.destinationPath}
            />
          ) : null}
          {earnedInstallPromptEnabled ? <EarnedInstallPrompt /> : null}
          {todayPayload.inProgressSessionId ? (
            <TodayOverviewScaffold>
              {weekData ? (
                <TodayDayBlock
                  eyebrow={[todayPayload.routine.name.trim(), routineDayWeekday].filter(Boolean).join(" · ")}
                  title={todayPayload.routine.dayName}
                  stats={buildTodayDayStats((effectiveDaySummary?.runnableExercises ?? []).map((exercise) => ({
                    targetSetsMin: exercise.target_sets ?? null,
                    targetSeconds: exercise.target_duration_seconds ?? null,
                    primary_muscle: exercise.details?.primary_muscle ?? null,
                    isCardio: toExerciseCountSummaryInput({
                      measurement_type: exercise.details?.measurement_type ?? exercise.measurement_type ?? null,
                      equipment: exercise.details?.equipment ?? null,
                      movement_pattern: exercise.details?.movement_pattern ?? null,
                      primary_muscle: exercise.details?.primary_muscle ?? null,
                      kind: exercise.details?.kind ?? null,
                      type: exercise.details?.type ?? null,
                      tags: exercise.details?.tags ?? null,
                      categories: exercise.details?.categories ?? null,
                    }).isCardio,
                  })))}
                />
              ) : null}
              {/* One "Workout in progress" card (Discard lives in its ⋯ menu), then the same compact list as the picker. */}
              <TodayInSessionCard
                sessionId={todayPayload.inProgressSessionId}
                dayName={todayPayload.routine.dayName}
                loggedSetCount={inProgressSessionLoggedSetCount}
                action={discardInProgressSessionAction}
                failureMessage={DISCARD_IN_PROGRESS_FAILED_MESSAGE}
              />
              <div className="pt-0.5">
                <TodayExerciseRows
                  exercises={todayPayload.exercises.map((exercise) => ({
                    ...exercise,
                    lastLine: lastPerformanceByExerciseId.get(exercise.exerciseId) ?? null,
                  }))}
                  emptyMessage={todayPayload.routine.state === "rest" ? "Recovery and mobility only." : "No runnable exercises planned for this day."}
                  isRestDay={todayPayload.routine.state === "rest"}
                  compact
                />
              </div>
            </TodayOverviewScaffold>
          ) : (
            <TodayDayPicker
              days={normalizedDaySummaries.map(({ day, state, runnableExercises, invalidExercises }) => ({
                id: day.id,
                dayIndex: day.day_index,
                name: day.name || `Day ${day.day_index}`,
                occurrenceWeekday: activeRoutine?.start_date
                  ? getRoutineDayResolvedWeekdayLabel({
                      dayIndex: day.day_index,
                      startDate: activeRoutine.start_date,
                      cycleLengthDays: activeRoutine.cycle_length_days,
                      scheduleMode: activeRoutine.schedule_mode,
                      profileTimeZone: activeRoutine.timezone || profile.timezone,
                      referenceDate: todayReferenceDate,
                      weekday: "short",
                    })
                  : null,
                isRest: day.is_rest,
                isOptional: Boolean(day.is_optional),
                state,
                invalidExerciseCount: invalidExercises.length,
                exercises: runnableExercises.map((exercise) => ({
                  id: exercise.id,
                  exerciseId: exercise.details?.id ?? exercise.exercise_id,
                  name: exercise.displayName,
                  targets: exercise.goalLine,
                  targetSetsMin: exercise.target_sets ?? null,
                  targetSetsMax: exercise.target_sets ?? null,
                  targetSeconds: exercise.target_duration_seconds ?? null,
                  primary_muscle: exercise.details?.primary_muscle ?? null,
                  equipment: exercise.details?.equipment ?? null,
                  movement_pattern: exercise.details?.movement_pattern ?? null,
                  measurement_type: exercise.details?.measurement_type ?? exercise.measurement_type ?? null,
                  kind: exercise.details?.kind ?? null,
                  type: exercise.details?.type ?? null,
                  tags: exercise.details?.tags ?? null,
                  categories: exercise.details?.categories ?? null,
                  isCardio: toExerciseCountSummaryInput({
                    measurement_type: exercise.details?.measurement_type ?? exercise.measurement_type ?? null,
                    equipment: exercise.details?.equipment ?? null,
                    movement_pattern: exercise.details?.movement_pattern ?? null,
                    primary_muscle: exercise.details?.primary_muscle ?? null,
                    kind: exercise.details?.kind ?? null,
                    type: exercise.details?.type ?? null,
                    tags: exercise.details?.tags ?? null,
                    categories: exercise.details?.categories ?? null,
                  }).isCardio,
                  progressionStateLabel: buildExerciseProgressionStateLabel({
                    progression_playbook_id: exercise.progression_playbook_id ?? null,
                    progression_playbook_config: exercise.progression_playbook_config ?? null,
                  }),
                  image_howto_path: exercise.details?.image_howto_path ?? null,
                  image_icon_path: exercise.details?.image_icon_path ?? null,
                  slug: exercise.details?.slug ?? null,
                  how_to_short: exercise.details?.how_to_short ?? null,
                  lastLine: lastPerformanceByExerciseId.get(exercise.details?.id ?? exercise.exercise_id) ?? null,
                })),
              }))}
              currentDayIndex={displayDay.hasScheduledDayToday ? todayPayload.routine.dayIndex : null}
              noScheduledDayMessage={null}
              inProgressSessionId={todayPayload.inProgressSessionId}
              completedDayIndexes={completedDayIndexes}
              inSessionDayIndex={inProgressSession?.routine_day_index ?? null}
              loggedSetCountsByDayIndex={inProgressSession?.routine_day_index
                ? { [inProgressSession.routine_day_index]: inProgressSessionLoggedSetCount }
                : {}}
              routineName={todayPayload.routine.name}
              startDate={activeRoutine?.start_date ?? null}
              floatingHeaderSlotId="today-floating-header-slot"
              headerStatus={<OfflineSyncBadge userId={user.id} variant="header" />}
              switchFloatingHeaderSlotId="today-routine-switch-floating-header-slot"
              progressionReviewItems={progressionReviewItems}
              progressionStatusItems={progressionStatusItems}
              progressionRoutineId={todayPayload.routine.id}
              applyProgressionReviewCandidateAction={applyProgressionReviewCandidateAction}
              revertProgressionReviewCandidateAction={revertProgressionReviewCandidateAction}
              promoteExerciseAction={promoteExerciseAction}
              todayDate={todayReferenceDate}
              doneToday={completedTodayCount > 0 && !todayPayload.inProgressSessionId}
              week={weekData}
            />
          )}
        </TodayOverviewContent>
      ) : (
        <TodayClientShell userId={user.id} payload={todayPayload} fetchFailed={fetchFailed} noRoutineState={noRoutineState} />
      )}

      {todayPayload.routine && todayPayload.inProgressSessionId && hasDetailedRoutineState ? (
        <PublishBottomActions>
          {/* ONE primary (wave 2 "Start fast"); Discard moved to the in-session card's ⋯ menu and keeps its confirm. */}
          <BottomActionSingle>
            <TodayStartButton
              sessionId={todayPayload.inProgressSessionId}
              returnTo="/today"
              fullWidth
              className="w-full"
              label="Resume workout"
            />
          </BottomActionSingle>
        </PublishBottomActions>
      ) : null}

      <TodayOfflineBridge snapshot={todaySnapshot} />

      <TodayNoticeHost message={todayNotice} />
    </TodayRouteScaffold>
  );
}

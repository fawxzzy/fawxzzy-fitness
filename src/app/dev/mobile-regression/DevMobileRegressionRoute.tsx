import { TodayFloatingHeaderSlot } from "@/app/today/TodayFloatingHeaderSlot";
import Link from "next/link";
import nextDynamic from "next/dynamic";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RegressionBodyFlag } from "@/app/dev/mobile-regression/RegressionBodyFlag";
import { DevTodayDiscardButton } from "@/app/dev/mobile-regression/DevTodayDiscardButton";
import { RegressionDayRestToggleDockControl } from "@/app/dev/mobile-regression/RegressionDayRestToggleDockControl";
import {
  applySessionRegressionScenarioState,
  mobileRegressionSelectedSessionExerciseByScenarioId,
} from "@/app/dev/mobile-regression/sessionScenarioFixtures";
import { AppMenuPreview } from "@/components/AppMenu";
import { deriveSessionTargetHint } from "@/lib/session-target-hints";
import { OfflineSyncBadge } from "@/components/OfflineSyncBadge";
import { AddExerciseScaffold } from "@/components/exercises/AddExerciseScaffold";
import { formatAddExerciseSubtitle } from "@/lib/header-meta";
import { ExerciseChooserAddFlowForm } from "@/components/exercises/ExerciseChooserAddFlowForm";
import { ContentRail } from "@/components/layout/ContentRail";
import { ScrollScreenWithBottomActions } from "@/components/layout/ScrollScreenWithBottomActions";
import { RoutineDayExerciseList } from "@/app/routines/[id]/days/[dayId]/RoutineDayExerciseList";
import { DayTaxonomyHeaderSummary } from "@/components/day-list/DayTaxonomyHeaderSummary";
import { BottomActionSingle, BottomActionSplit } from "@/components/layout/CanonicalBottomActions";
import { BottomActionDock } from "@/components/layout/BottomActionDock";
import { BottomDockButton } from "@/components/layout/BottomDockButton";
import { PublishBottomActions } from "@/components/layout/PublishBottomActions";
import { CardEmptyState } from "@/components/ui/card-system";
import { HistoryRouteScaffold } from "@/components/history/HistoryRouteScaffold";
import { SettingsFloatingHeader } from "@/components/settings/SettingsFloatingHeader";
import { ScreenHeader } from "@/components/ui/app/ScreenHeader";
import { SettingsScreenStateProvider } from "@/components/settings/SettingsScreenState";
import { MainTabScreen } from "@/components/ui/app/MainTabScreen";
import { AppShell } from "@/components/ui/app/AppShell";
import { AppBadge } from "@/components/ui/app/AppBadge";
import { getAppButtonClassName } from "@/components/ui/appButtonClasses";
import { ScreenScaffold } from "@/components/ui/app/ScreenScaffold";
import { appTokens } from "@/components/ui/app/tokens";
import { ScreenHeaderBackButton } from "@/components/ui/app/ScreenHeaderBackButton";
import { RoutineDetailsScreenShell } from "@/components/routines/RoutineEditorShared";
import { Chip } from "@/components/ui/Chip";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { EXERCISE_PICKER_CUSTOM_EXERCISE_ID } from "@/components/ExercisePicker";
import {
  mobileRegressionScenarios,
  resolveMobileRegressionScenario,
  type MobileRouteKey,
  type MobileFixtureScenario,
} from "@/features/mobile-regression/fixtures";
import { getRestDayExerciseCountSummaryFromInputs } from "@/lib/day-summary";
import type { HistoryScopeSummary } from "@/lib/history-scope-summary";
import type { WeeklyProgressSummary } from "@/lib/history-weekly-progress";
import { buildProgressionHistoryDisplayModel, type ProgressionHistoryDisplayModel } from "@/lib/progression-history-display";
import type { ProgressionAnalyticsEvent } from "@/lib/progression-event-analytics";
import {
  applyProgressionHistoryFilters,
  buildProgressionHistoryFilterOptions,
  type ProgressionHistoryFilters,
} from "@/lib/progression-history-filters";
import type { ProgressionReviewDisplayItem } from "@/lib/progression-review-display";
import type { ProgressionStatusSurfaceItem } from "@/lib/progression-status-display";
import { formatGoalInlineSummaryText } from "@/lib/measurement-display";
import { formatTodayHeaderSubtitle } from "@/lib/today-page-state";
import type { IncomingHistoryAuditExercise } from "@/lib/history-log-normalization";
import type { ExerciseTimerStatus } from "@/lib/exercise-timer";
import type { SessionCopilotFeedbackSignal } from "@/lib/session-copilot-feedback";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

const SECTION_TITLE_CLASS_NAME = "text-[1.3125rem] font-semibold leading-[1.04] tracking-[-0.03em]";

const EditDayRegressionSurface = nextDynamic(
  () => import("@/app/dev/mobile-regression/EditDayRegressionSurface").then((mod) => mod.EditDayRegressionSurface),
  { ssr: true },
);
const RegressionExerciseInfoSheet = nextDynamic(
  () => import("@/app/dev/mobile-regression/RegressionExerciseInfoSheet").then((mod) => mod.RegressionExerciseInfoSheet),
  { ssr: true },
);
const MeasurementComboBoard = nextDynamic(
  () => import("@/app/dev/mobile-regression/MeasurementComboBoard").then((mod) => mod.MeasurementComboBoard),
  { ssr: true },
);
// Today scenarios use the real picker through a client wrapper with LOCAL Promote/Revert stubs (never the server action).
const DevTodayPickerWithPromote = nextDynamic(() => import("@/app/dev/mobile-regression/DevTodayPickerWithPromote").then((mod) => mod.DevTodayPickerWithPromote), { ssr: true });
const TodayExerciseRows = nextDynamic(
  () => import("@/app/today/TodayExerciseRows").then((mod) => mod.TodayExerciseRows),
  { ssr: true },
);
const TodayStartButton = nextDynamic(
  () => import("@/app/today/TodayStartButton").then((mod) => mod.TodayStartButton),
  { ssr: true },
);
const RoutinesPageClient = nextDynamic(
  () => import("@/app/routines/RoutinesPageClient").then((mod) => mod.RoutinesPageClient),
  { ssr: true },
);
const RoutineHomeClient = nextDynamic(
  () => import("@/app/routines/RoutineHomeClient").then((mod) => mod.RoutineHomeClient),
  { ssr: true },
);
const HistorySessionsClient = nextDynamic(
  () => import("@/app/history/HistorySessionsClient").then((mod) => mod.HistorySessionsClient),
  { ssr: true },
);
const ExerciseBrowserClient = nextDynamic(
  () => import("@/app/history/exercises/ExerciseBrowserClient").then((mod) => mod.ExerciseBrowserClient),
  { ssr: true },
);
const HistoryLogPageClient = nextDynamic(
  () => import("@/app/history/[sessionId]/HistoryLogPageClient").then((mod) => mod.HistoryLogPageClient),
  { ssr: true },
);
const ProgressionHistorySurface = nextDynamic(
  () => import("@/components/history/ProgressionHistorySurface").then((mod) => mod.ProgressionHistorySurface),
  { ssr: true },
);
const HistoryProgressOverview = nextDynamic(
  () => import("@/components/history/HistoryProgressOverview").then((mod) => mod.HistoryProgressOverview),
  { ssr: true },
);
const NewRoutineDraftForm = nextDynamic(
  () => import("@/app/routines/new/NewRoutineDraftForm").then((mod) => mod.NewRoutineDraftForm),
  { ssr: true },
);
const EditRoutineAutosaveForm = nextDynamic(
  () => import("@/app/routines/[id]/edit/EditRoutineAutosaveForm").then((mod) => mod.EditRoutineAutosaveForm),
  { ssr: true },
);
const SessionPageClient = nextDynamic(() => import("@/components/SessionPageClient").then((mod) => mod.SessionPageClient), {
  ssr: true,
});
const SettingsSectionsClient = nextDynamic(
  () => import("@/components/settings/SettingsSectionsClient").then((mod) => mod.SettingsSectionsClient),
  { ssr: true },
);

const MOCK_EXERCISE_IDS = {
  squat: "11111111-1111-4111-8111-111111111111",
  lunge: "22222222-2222-4222-8222-222222222222",
  bench: "33333333-3333-4333-8333-333333333333",
  row: "44444444-4444-4444-8444-444444444444",
  walk: "55555555-5555-4555-8555-555555555555",
  pullup: "66666666-6666-4666-8666-666666666666",
  plank: "77777777-7777-4777-8777-777777777777",
  rower: "88888888-8888-4888-8888-888888888888",
  bike: "99999999-9999-4999-8999-999999999999",
} as const;

const PREVIEW_ROUTINE_NAME = "Atlas Routine";
const PREVIEW_ROUTINE_SUMMARY = "5 days • 4 training • 1 rest • 16 exercises";
const PREVIEW_SECONDARY_ROUTINE_NAME = "Atlas Hypertrophy";
const PREVIEW_SECONDARY_ROUTINE_SUMMARY = "4 days • 4 training • 0 rest • 14 exercises";
const PREVIEW_DAY_LABEL = "Lower A";
const PREVIEW_CREATE_ROUTINE_NAME = "Atlas Builder";

async function noopActionResult(_: unknown) {
  "use server";
  return { ok: true as const };
}

async function noopCopilotFeedbackAction(payload: {
  signal: SessionCopilotFeedbackSignal | null;
  note: string | null;
  effort: number | null;
}) {
  "use server";
  return {
    ok: true as const,
    data: {
      signal: payload.signal,
      note: payload.note,
      effort: payload.effort,
      updatedAt: "2026-07-17T04:00:00.000Z",
    },
  };
}

async function noopAppendDayAction(_: unknown) {
  "use server";
  return { ok: true as const, routineDayId: "regression-day" };
}

async function noopDuplicateRoutineResult(_: unknown) {
  "use server";
  return { ok: true as const, routineId: "routine-duplicate" };
}

async function noopDeleteRoutineDayAction(_: unknown) {
  "use server";
  return { ok: true as const };
}

const regressionSetIndexByExercise = new Map<string, number>();

async function noopSetAction(payload: {
  sessionId: string;
  sessionExerciseId: string;
  weight: number;
  reps: number;
  durationSeconds: number | null;
  distance: number | null;
  distanceUnit: "mi" | "km" | "m" | "steps" | null;
  calories: number | null;
  isWarmup: boolean;
  notes: string | null;
  weightUnit: "lbs" | "kg";
  clientLogId?: string;
}) {
  "use server";
  const nextSetIndex = regressionSetIndexByExercise.get(payload.sessionExerciseId) ?? 0;
  regressionSetIndexByExercise.set(payload.sessionExerciseId, nextSetIndex + 1);

  return {
    ok: true as const,
    data: {
      set: {
        id: payload.clientLogId ?? `regression-set-${nextSetIndex}`,
        client_log_id: payload.clientLogId ?? null,
        session_exercise_id: payload.sessionExerciseId,
        user_id: "dev-user",
        set_index: nextSetIndex,
        weight: payload.weight,
        reps: payload.reps,
        is_warmup: payload.isWarmup,
        notes: payload.notes,
        duration_seconds: payload.durationSeconds,
        distance: payload.distance,
        distance_unit: payload.distanceUnit,
        calories: payload.calories,
        rpe: null,
        weight_unit: payload.weightUnit,
      },
    },
  };
}

async function noopExerciseTimerAction(payload: { command: "enable" | "disable" | "start" | "pause" | "reset" | "complete" }) {
  "use server";
  const status: ExerciseTimerStatus = payload.command === "enable" || payload.command === "start"
    ? "running"
    : payload.command === "disable" || payload.command === "pause"
      ? "paused"
      : payload.command === "complete"
        ? "completed"
        : "idle";
  return {
    ok: true as const,
    data: {
      timer: {
        enabled: payload.command !== "disable",
        mode: "count_up" as const,
        targetSeconds: null,
        elapsedSeconds: payload.command === "reset" ? 0 : 24,
        status,
        startedAt: status === "running" ? new Date().toISOString() : null,
        completedAt: status === "completed" ? new Date().toISOString() : null,
      },
    },
  };
}

async function noopSyncQueuedSetLogsAction(_: unknown) {
  "use server";
  return { ok: true as const, data: { results: [] } };
}

// The product route each fixture stands in for, so the real header menu shows (or hides) exactly as it would
// there (src/lib/app-tabs.ts decides; the preview only applies under /dev).
const REGRESSION_MENU_PATHS: Record<MobileRouteKey, string> = {
  today: "/today",
  session: "/session/fixture",
  routines: "/routines",
  viewDay: "/routines/fixture",
  editDay: "/routines/fixture/edit/day/fixture",
  createRoutine: "/routines/new",
  editRoutine: "/routines/fixture/edit",
  addExercise: "/routines/fixture/edit/day/fixture/add-exercise",
  historySessions: "/history",
  historyProgression: "/history/progression",
  historyExercises: "/history/exercises",
  historyDetail: "/history/fixture",
  settings: "/settings",
  exerciseDetail: "/exercises/fixture",
};

function RegressionMarker({ scenario }: { scenario: MobileFixtureScenario }) {
  return (
    <>
      <div hidden data-mobile-regression-root="true" data-mobile-regression-id={scenario.id} data-mobile-regression-screen={scenario.screen} />
      <AppMenuPreview pathname={REGRESSION_MENU_PATHS[scenario.route]} />
    </>
  );
}

function getRegressionRenderBoundary(route: MobileRouteKey) {
  switch (route) {
    case "today":
      return "renderTodayScenario";
    case "session":
      return "renderSessionScenario";
    case "routines":
      return "renderRoutinesScenario";
    case "viewDay":
      return "renderViewDayScenario";
    case "editDay":
      return "renderEditDayScenario";
    case "createRoutine":
      return "renderCreateRoutineScenario";
    case "editRoutine":
      return "renderEditRoutineScenario";
    case "addExercise":
      return "renderAddExerciseScenario";
    case "historySessions":
      return "renderHistorySessionsScenario";
    case "historyProgression":
      return "renderHistoryProgressionScenario";
    case "historyExercises":
      return "renderHistoryExercisesScenario";
    case "historyDetail":
      return "renderHistoryDetailScenario";
    case "settings":
      return "renderSettingsScenario";
    case "exerciseDetail":
      return "renderExerciseDetailScenario";
    default:
      return "unknown";
  }
}

function traceMobileRegression(event: string, details: Record<string, unknown>) {
  if (process.env.NODE_ENV === "production") {
    return;
  }

  console.info(`[mobile-regression] ${event}`, details);
}

function RegressionIndex() {
  return (
    <MainTabScreen topNavMode="none" ambientPreset="viewDay">
      <div hidden data-mobile-regression-root="true" />
      <ScrollScreenWithBottomActions
        floatingHeader={<ScreenHeader kind="tab" title="Mobile regression" subtitle="Auth-free fixtures for deterministic captures" />}
      >
        <ContentRail className="space-y-3 pb-6">
          <SurfaceCard>
            <div className="space-y-2 text-sm text-[rgb(var(--text-secondary)/0.96)]">
              <p>Example: <code>/dev/mobile-regression?screen=today&amp;fixture=default</code>.</p>
              <p>Use `screen` + `fixture` or pass a direct `scenario` id. The matrix script targets this route at `375`, `393`, and `430` widths.</p>
              <ul className="space-y-2">
                {mobileRegressionScenarios.map((scenario) => (
                  <li key={scenario.id}>
                    <Link
                      href={`/dev/mobile-regression?screen=${encodeURIComponent(scenario.screen)}&fixture=${encodeURIComponent(scenario.fixture)}`}
                      className="text-[rgb(var(--text)/0.98)] underline underline-offset-4"
                    >
                      {scenario.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </SurfaceCard>
        </ContentRail>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}

const mockPickerExercises = [
  {
    id: MOCK_EXERCISE_IDS.squat,
    name: "Back Squat",
    user_id: null,
    is_global: true,
    primary_muscle: "Quads",
    equipment: "Barbell",
    movement_pattern: "Squat",
    measurement_type: "reps" as const,
    default_unit: "lbs",
    calories_estimation_method: null,
    image_howto_path: "/missing/howto-squat.png",
    image_icon_path: "/missing/icon-squat.png",
    how_to_short: "Brace, sit down between the knees, and drive straight up.",
    slug: "back-squat",
  },
  {
    id: MOCK_EXERCISE_IDS.lunge,
    name: "Walking Lunge",
    user_id: null,
    is_global: true,
    primary_muscle: "Glutes",
    equipment: "Dumbbell",
    movement_pattern: "Lunge",
    measurement_type: "reps" as const,
    default_unit: "lbs",
    calories_estimation_method: null,
    image_howto_path: null,
    image_icon_path: "/missing/icon-lunge.png",
    how_to_short: "Keep your stride long and torso stacked over the front foot.",
    slug: "walking-lunge",
  },
  {
    id: MOCK_EXERCISE_IDS.walk,
    name: "Incline Walk",
    user_id: null,
    is_global: true,
    primary_muscle: "Cardio",
    equipment: "Treadmill",
    movement_pattern: "Gait",
    measurement_type: "time_distance" as const,
    default_unit: "mi",
    calories_estimation_method: null,
    image_howto_path: "/missing/howto-walk.png",
    image_icon_path: "/missing/icon-walk.png",
    how_to_short: "Keep the pace steady and maintain nasal breathing if possible.",
    slug: "incline-walk",
  },
  {
    id: MOCK_EXERCISE_IDS.pullup,
    name: "Pull-Up",
    user_id: null,
    is_global: true,
    primary_muscle: "Back",
    equipment: "Pull-Up Bar",
    movement_pattern: "Vertical Pull",
    measurement_type: "reps" as const,
    default_unit: null,
    calories_estimation_method: null,
    image_howto_path: "/missing/howto-pullup.png",
    image_icon_path: "/missing/icon-pullup.png",
    how_to_short: "Start from a dead hang, drive elbows down, and keep the ribs tucked.",
    slug: "pull-up",
  },
  {
    id: MOCK_EXERCISE_IDS.plank,
    name: "Plank",
    user_id: null,
    is_global: true,
    primary_muscle: "Core",
    equipment: "Bodyweight",
    movement_pattern: "Brace",
    measurement_type: "time" as const,
    default_unit: "seconds",
    calories_estimation_method: null,
    image_howto_path: "/missing/howto-plank.png",
    image_icon_path: "/missing/icon-plank.png",
    how_to_short: "Squeeze glutes, keep ribs down, and push the floor away.",
    slug: "plank",
  },
  {
    id: MOCK_EXERCISE_IDS.rower,
    name: "Row Erg Distance",
    user_id: null,
    is_global: true,
    primary_muscle: "Cardio",
    equipment: "Rower",
    movement_pattern: "Gait",
    measurement_type: "distance" as const,
    default_unit: "mi",
    calories_estimation_method: null,
    image_howto_path: null,
    image_icon_path: "/missing/icon-rower.png",
    how_to_short: "Hold a consistent split and let the drive length set the distance.",
    slug: "row-erg-distance",
  },
  {
    id: MOCK_EXERCISE_IDS.bike,
    name: "Air Bike Calories",
    user_id: null,
    is_global: true,
    primary_muscle: "Cardio",
    equipment: "Bike",
    movement_pattern: "Gait",
    measurement_type: "time" as const,
    default_unit: "seconds",
    calories_estimation_method: null,
    image_howto_path: null,
    image_icon_path: "/missing/icon-bike.png",
    how_to_short: "Push steady and treat calories like the primary target instead of time.",
    slug: "air-bike-calories",
  },
];

const REGRESSION_BACK_SQUAT_TARGET = formatGoalInlineSummaryText({
  sets: 4,
  reps: 5,
  weight: 225,
  weightUnit: "lbs",
});
const REGRESSION_PUSH_BENCH_TARGET = formatGoalInlineSummaryText({
  sets: 4,
  reps: 6,
  weight: 185,
  weightUnit: "lbs",
});
const REGRESSION_WALKING_LUNGE_TARGET = formatGoalInlineSummaryText({
  sets: 4,
  reps: 8,
  repsMax: 10,
  weight: 35,
  weightUnit: "lbs",
});
const LONG_GOAL_SUMMARY = REGRESSION_WALKING_LUNGE_TARGET;
const REGRESSION_INCLINE_WALK_TARGET = formatGoalInlineSummaryText({
  sets: 1,
  durationSeconds: 1080,
  distance: 2,
  distanceUnit: "km",
  enabledMeasurements: {
    reps: false,
    weight: false,
    time: true,
    distance: true,
    calories: false,
  },
});
const REGRESSION_PULLUP_TARGET = formatGoalInlineSummaryText({
  sets: 4,
  reps: 6,
});
const REGRESSION_PLANK_TARGET = formatGoalInlineSummaryText({
  sets: 3,
  durationSeconds: 45,
  enabledMeasurements: {
    reps: false,
    weight: false,
    time: true,
    distance: false,
    calories: false,
  },
});
const REGRESSION_ROWER_DISTANCE_TARGET = formatGoalInlineSummaryText({
  sets: 3,
  distance: 0.5,
  distanceUnit: "mi",
  enabledMeasurements: {
    reps: false,
    weight: false,
    time: false,
    distance: true,
    calories: false,
  },
});
const REGRESSION_BIKE_CALORIES_TARGET = formatGoalInlineSummaryText({
  sets: 4,
  calories: 20,
  enabledMeasurements: {
    reps: false,
    weight: false,
    time: false,
    distance: false,
    calories: true,
  },
});
const REGRESSION_BACK_SQUAT_NEXT_TARGET = formatGoalInlineSummaryText({
  sets: 4,
  reps: 5,
  weight: 230,
  weightUnit: "lbs",
});

const mockTodayDays = [
  {
    id: "day-1",
    dayIndex: 1,
    name: "Push",
    isRest: false,
    state: "runnable" as const,
    invalidExerciseCount: 0,
    exercises: [
      {
        id: "td-1",
        exerciseId: MOCK_EXERCISE_IDS.bench,
        name: "Bench Press",
        targets: REGRESSION_PUSH_BENCH_TARGET,
        targetSetsMin: 4,
        targetSetsMax: 4,
        primary_muscle: "Chest",
        equipment: "Barbell",
        movement_pattern: "Horizontal Push",
        measurement_type: "reps" as const,
        image_howto_path: null,
        image_icon_path: "/missing/icon-bench.png",
        slug: "bench-press",
        how_to_short: "Keep the wrists stacked and drive the bar back over the shoulders.",
      },
    ],
  },
  {
    id: "day-2",
    dayIndex: 2,
    name: "Lower",
    isRest: false,
    state: "runnable" as const,
    invalidExerciseCount: 0,
    exercises: [
      {
        id: "td-2",
        exerciseId: MOCK_EXERCISE_IDS.squat,
        name: "Back Squat",
        targets: REGRESSION_BACK_SQUAT_TARGET,
        targetSetsMin: 4,
        targetSetsMax: 4,
        primary_muscle: "Quads",
        equipment: "Barbell",
        movement_pattern: "Squat",
        measurement_type: "reps" as const,
        image_howto_path: "/missing/howto-squat.png",
        image_icon_path: "/missing/icon-squat.png",
        slug: "back-squat",
        how_to_short: "Brace hard and keep pressure through the whole foot.",
      },
      {
        id: "td-3",
        exerciseId: MOCK_EXERCISE_IDS.lunge,
        name: "Walking Lunge",
        targets: REGRESSION_WALKING_LUNGE_TARGET,
        targetSetsMin: 4,
        targetSetsMax: 4,
        primary_muscle: "Glutes",
        equipment: "Dumbbell",
        movement_pattern: "Lunge",
        measurement_type: "reps" as const,
        image_howto_path: null,
        image_icon_path: "/missing/icon-lunge.png",
        slug: "walking-lunge",
        how_to_short: "Stay tall and let the back knee sink straight down.",
      },
      {
        id: "td-4",
        exerciseId: MOCK_EXERCISE_IDS.walk,
        name: "Incline Walk",
        targets: REGRESSION_INCLINE_WALK_TARGET,
        targetSetsMin: 1,
        targetSetsMax: 1,
        primary_muscle: "Cardio",
        equipment: "Treadmill",
        movement_pattern: "Gait",
        measurement_type: "time_distance" as const,
        image_howto_path: "/missing/howto-walk.png",
        image_icon_path: "/missing/icon-walk.png",
        slug: "incline-walk",
        how_to_short: "Find a pace that keeps posture tall while the incline does the work.",
      },
    ],
  },
  {
    id: "day-3",
    dayIndex: 3,
    name: "Recovery",
    isRest: true,
    state: "rest" as const,
    invalidExerciseCount: 0,
    exercises: [],
  },
  {
    id: "day-4",
    dayIndex: 4,
    name: "Travel Reset",
    isRest: false,
    state: "empty" as const,
    invalidExerciseCount: 0,
    exercises: [],
  },
];

const mockViewDayExercises = [
  {
    id: "view-1",
    name: "Back Squat",
    targets: REGRESSION_BACK_SQUAT_TARGET,
    exerciseId: MOCK_EXERCISE_IDS.squat,
    image_icon_path: "/missing/icon-squat.png",
    image_howto_path: "/missing/howto-squat.png",
    slug: "back-squat",
  },
  {
    id: "view-2",
    name: "Walking Lunge",
    targets: REGRESSION_WALKING_LUNGE_TARGET,
    exerciseId: MOCK_EXERCISE_IDS.lunge,
    image_icon_path: "/missing/icon-lunge.png",
    image_howto_path: null,
    slug: "walking-lunge",
  },
] as const;

const longExerciseInfoHowTo = [
  "Start tall, keep the front foot fully planted, and let the back knee travel straight down without rushing the descent.",
  "Pause briefly at the bottom so the front heel, mid-foot pressure, and stacked torso position all stay honest before you drive up.",
  "If the stride shortens as fatigue builds, reset the step length and keep the load balanced instead of letting the front knee shoot forward.",
  "Treat every rep like a controlled setup: brace, lower, settle, and push through the floor before taking the next step.",
].join(" ");

// The strength-weight logger fixture carries one last performance, so the "Last time" line (wave 2, SIMPLIFY #3)
// renders in captures and verifiers. Other session scenarios keep no last performance.
const REGRESSION_LAST_TIME_SCENARIO_IDS = new Set(["session-logger-strength-weight"]);

function withRegressionLastTime<T extends { id: string; exerciseId: string }>(scenarioId: string, exercises: T[]): T[] {
  if (!REGRESSION_LAST_TIME_SCENARIO_IDS.has(scenarioId)) {
    return exercises;
  }
  return exercises.map((exercise) => (
    exercise.id === "session-ex-1"
      ? {
        ...exercise,
        targetHint: deriveSessionTargetHint({
          measurementType: "reps",
          fallbackWeightUnit: "lbs",
          plan: { measurementType: "reps", setsMin: 4, setsMax: 4, repsMin: 5, repsMax: 5, weightMin: 225, weightMax: 225, weightUnit: "lbs" },
          stats: {
            exercise_id: exercise.exerciseId,
            last_weight: 220,
            last_reps: 5,
            last_unit: "lbs",
            last_performed_at: "2026-04-02T13:00:00.000Z",
            pr_weight: 220,
            pr_reps: 5,
            pr_est_1rm: null,
            pr_achieved_at: null,
            actual_pr_weight: null,
            actual_pr_reps: null,
            actual_pr_at: null,
          },
        }),
      }
      : exercise
  ));
}

const mockSessionExercises = [
  {
    id: "session-ex-1",
    exerciseId: MOCK_EXERCISE_IDS.squat,
    name: "Back Squat",
    isSkipped: false,
    defaultUnit: null,
    isCardio: false,
    measurementType: "reps" as const,
    primary_muscle: "Quads",
    equipment: "Barbell",
    movement_pattern: "Squat",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: true, weight: true, time: false, distance: false, calories: false },
    routineDayExerciseId: "routine-row-1",
    planTargetsHash: "11000",
    goalLabel: REGRESSION_BACK_SQUAT_TARGET,
    prefill: { weight: 225, reps: 5, weightUnit: "lbs" as const },
    quickLogTarget: { measurementType: "reps" as const, repsMin: 5, repsMax: 5, weightMin: 225, weightMax: 225, weightUnit: "lbs" as const },
    initialSets: [
      {
        id: "set-1",
        session_exercise_id: "session-ex-1",
        user_id: "dev-user",
        set_index: 0,
        weight: 225,
        reps: 5,
        is_warmup: false,
        notes: null,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        rpe: 8,
        weight_unit: "lbs" as const,
      },
    ],
    loggedSetCount: 1,
    targetSetsMin: 4,
    targetSetsMax: 4,
    image_icon_path: "/missing/icon-squat.png",
    image_howto_path: "/missing/howto-squat.png",
    slug: "back-squat",
  },
  {
    id: "session-ex-2",
    exerciseId: MOCK_EXERCISE_IDS.lunge,
    name: "Walking Lunge",
    isSkipped: false,
    defaultUnit: null,
    isCardio: false,
    measurementType: "reps" as const,
    primary_muscle: "Glutes",
    equipment: "Dumbbell",
    movement_pattern: "Lunge",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: true, weight: true, time: false, distance: false, calories: false },
    routineDayExerciseId: "routine-row-2",
    planTargetsHash: "11000",
    goalLabel: REGRESSION_WALKING_LUNGE_TARGET,
    prefill: { weight: 35, reps: 8, weightUnit: "lbs" as const },
    quickLogTarget: { measurementType: "reps" as const, repsMin: 8, repsMax: 8, weightMin: 35, weightMax: 35, weightUnit: "lbs" as const },
    initialSets: [],
    loggedSetCount: 0,
    targetSetsMin: 4,
    targetSetsMax: 4,
    image_icon_path: "/missing/icon-lunge.png",
    image_howto_path: null,
    slug: "walking-lunge",
  },
  {
    id: "session-ex-3",
    exerciseId: MOCK_EXERCISE_IDS.walk,
    name: "Incline Walk",
    isSkipped: false,
    defaultUnit: "km" as const,
    isCardio: true,
    measurementType: "time_distance" as const,
    primary_muscle: "Cardio",
    equipment: "Treadmill",
    movement_pattern: "Gait",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: false, weight: false, time: true, distance: true, calories: false },
    routineDayExerciseId: "routine-row-3",
    planTargetsHash: "00110",
    goalLabel: REGRESSION_INCLINE_WALK_TARGET,
    prefill: { durationSeconds: 1080 },
    quickLogTarget: {
      measurementType: "time_distance" as const,
      durationSeconds: 1080,
      distance: 2,
      distanceUnit: "km" as const,
    },
    initialSets: [],
    loggedSetCount: 0,
    targetSetsMin: 1,
    targetSetsMax: 1,
    image_icon_path: "/missing/icon-walk.png",
    image_howto_path: null,
    slug: "incline-walk",
    exerciseTimer: {
      enabled: true,
      mode: "count_up" as const,
      targetSeconds: null,
      elapsedSeconds: 24,
      status: "paused" as const,
      startedAt: null,
      completedAt: null,
    },
  },
  {
    id: "session-ex-4",
    exerciseId: MOCK_EXERCISE_IDS.pullup,
    name: "Pull-Up",
    isSkipped: false,
    defaultUnit: null,
    isCardio: false,
    measurementType: "reps" as const,
    primary_muscle: "Back",
    equipment: "Pull-Up Bar",
    movement_pattern: "Vertical Pull",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: true, weight: true, time: false, distance: false, calories: false },
    routineDayExerciseId: "routine-row-4",
    planTargetsHash: "11000",
    goalLabel: REGRESSION_PULLUP_TARGET,
    prefill: { reps: 6 },
    quickLogTarget: { measurementType: "reps" as const, repsMin: 6, repsMax: 6 },
    initialSets: [
      {
        id: "set-4a",
        session_exercise_id: "session-ex-4",
        user_id: "dev-user",
        set_index: 0,
        weight: 0,
        reps: 6,
        is_warmup: false,
        notes: null,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        rpe: 8,
        weight_unit: "lbs" as const,
        logged_at: "2026-07-12T14:00:00.000Z",
      },
      {
        id: "set-4b",
        session_exercise_id: "session-ex-4",
        user_id: "dev-user",
        set_index: 1,
        weight: 0,
        reps: 6,
        is_warmup: false,
        notes: null,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        rpe: 8,
        weight_unit: "lbs" as const,
        logged_at: "2026-07-12T14:01:30.000Z",
      },
      {
        id: "set-4c",
        session_exercise_id: "session-ex-4",
        user_id: "dev-user",
        set_index: 2,
        weight: 0,
        reps: 6,
        is_warmup: false,
        notes: null,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        rpe: 8,
        weight_unit: "lbs" as const,
        logged_at: "2026-07-12T14:03:10.000Z",
      },
      {
        id: "set-4d",
        session_exercise_id: "session-ex-4",
        user_id: "dev-user",
        set_index: 3,
        weight: 0,
        reps: 6,
        is_warmup: false,
        notes: null,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        rpe: 8,
        weight_unit: "lbs" as const,
        logged_at: "2026-07-12T14:04:50.000Z",
      },
    ],
    loggedSetCount: 4,
    targetSetsMin: 4,
    targetSetsMax: 4,
    image_icon_path: "/missing/icon-pullup.png",
    image_howto_path: "/missing/howto-pullup.png",
    slug: "pull-up",
  },
  {
    id: "session-ex-5",
    exerciseId: MOCK_EXERCISE_IDS.plank,
    name: "Plank",
    isSkipped: true,
    defaultUnit: null,
    isCardio: false,
    measurementType: "time" as const,
    primary_muscle: "Core",
    equipment: "Bodyweight",
    movement_pattern: "Brace",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: false, weight: false, time: true, distance: false, calories: false },
    routineDayExerciseId: "routine-row-5",
    planTargetsHash: "00100",
    goalLabel: REGRESSION_PLANK_TARGET,
    prefill: { durationSeconds: 45 },
    quickLogTarget: { measurementType: "time" as const, durationSeconds: 45 },
    initialSets: [
      {
        id: "set-5",
        session_exercise_id: "session-ex-5",
        user_id: "dev-user",
        set_index: 0,
        weight: 0,
        reps: 0,
        is_warmup: false,
        notes: null,
        duration_seconds: 45,
        distance: null,
        distance_unit: null,
        calories: null,
        rpe: null,
        weight_unit: "lbs" as const,
      },
    ],
    loggedSetCount: 1,
    targetSetsMin: 3,
    targetSetsMax: 3,
    image_icon_path: "/missing/icon-plank.png",
    image_howto_path: "/missing/howto-plank.png",
    slug: "plank",
  },
  {
    id: "session-ex-6",
    exerciseId: MOCK_EXERCISE_IDS.rower,
    name: "Row Erg Distance",
    isSkipped: false,
    defaultUnit: "mi" as const,
    isCardio: true,
    measurementType: "distance" as const,
    primary_muscle: "Cardio",
    equipment: "Rower",
    movement_pattern: "Gait",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: false, weight: false, time: false, distance: true, calories: false },
    routineDayExerciseId: "routine-row-6",
    planTargetsHash: "00010",
    goalLabel: REGRESSION_ROWER_DISTANCE_TARGET,
    quickLogTarget: { measurementType: "distance" as const, distance: 0.5, distanceUnit: "mi" as const },
    initialSets: [],
    loggedSetCount: 0,
    targetSetsMin: 3,
    targetSetsMax: 3,
    image_icon_path: "/missing/icon-rower.png",
    image_howto_path: null,
    slug: "row-erg-distance",
  },
  {
    id: "session-ex-7",
    exerciseId: MOCK_EXERCISE_IDS.bike,
    name: "Air Bike Calories",
    isSkipped: false,
    defaultUnit: null,
    isCardio: true,
    measurementType: "time" as const,
    primary_muscle: "Cardio",
    equipment: "Bike",
    movement_pattern: "Gait",
    useIntervalLanguage: false,
    initialEnabledMetrics: { reps: false, weight: false, time: false, distance: false, calories: true },
    routineDayExerciseId: "routine-row-7",
    planTargetsHash: "00001",
    goalLabel: REGRESSION_BIKE_CALORIES_TARGET,
    quickLogTarget: { measurementType: "time" as const, calories: 20 },
    initialSets: [],
    loggedSetCount: 0,
    targetSetsMin: 4,
    targetSetsMax: 4,
    image_icon_path: "/missing/icon-bike.png",
    image_howto_path: null,
    slug: "air-bike-calories",
  },
];

const mockHistorySessions = [
  {
    id: "history-session-1",
    startedAt: "2026-04-09T13:00:00.000Z",
    routineTitle: "Atlas Push",
    dayTitle: "Push A",
    durationSec: 3120,
    exerciseCount: 6,
    setCount: 18,
    repCount: 88,
    prCounts: { reps: 0, weight: 1, total: 1 },
    prLabel: "1 PR",
    topSet: { exerciseName: "Bench Press", display: "205 lbs x 4" },
    bestLift: { exerciseName: "Bench Press", display: "205 lbs x 4" },
    totalVolume: 6820,
    completionRate: 1,
    hasNote: false,
    hasSetData: true,
  },
  {
    id: "history-session-2",
    startedAt: "2026-04-07T13:00:00.000Z",
    routineTitle: PREVIEW_ROUTINE_NAME,
    dayTitle: PREVIEW_DAY_LABEL,
    durationSec: 3660,
    exerciseCount: 7,
    setCount: 24,
    repCount: 102,
    prCounts: { reps: 1, weight: 1, total: 3 },
    prLabel: "3 PRs",
    topSet: { exerciseName: "Back Squat", display: "275 lbs x 3" },
    bestLift: { exerciseName: "Back Squat", display: "275 lbs x 3" },
    totalVolume: 11340,
    completionRate: 0.86,
    hasNote: true,
    hasSetData: true,
  },
  {
    id: "history-session-3",
    startedAt: "2026-04-05T13:00:00.000Z",
    routineTitle: "Atlas Conditioning",
    dayTitle: "Conditioning",
    durationSec: 2280,
    exerciseCount: 4,
    setCount: 12,
    repCount: 0,
    prCounts: { reps: 0, weight: 0, total: 0 },
    prLabel: "",
    totalVolume: 0,
    completionRate: 0.75,
    hasNote: false,
    hasSetData: false,
  },
];

const mockHistoryWeeklyProgress: WeeklyProgressSummary = {
  timezone: "America/New_York",
  weekStart: "2026-04-06",
  weekEnd: "2026-04-12",
  primaryRoutineTitle: "Atlas",
  primaryRoutineTargetCount: 4,
  completedWorkoutCount: 3,
  previousWeekWorkoutCount: 2,
  activeDayCount: 3,
  prMomentCount: 4,
  prExerciseNames: ["Back Squat", "Bench Press", "Weighted Chin-Up"],
  consistencyTrend: {
    direction: "up",
    label: "+1 vs last week",
    detail: "3 workouts this week, 2 workouts last week.",
    delta: 1,
  },
  volumeCategories: [
    { key: "strength", label: "Strength", setCount: 34, exerciseCount: 7 },
    { key: "cardio", label: "Cardio", setCount: 6, exerciseCount: 2 },
  ],
  progressScore: {
    value: 8,
    max: 10,
    breakdown: [
      { label: "Workouts", value: 3, max: 4 },
      { label: "PRs", value: 3, max: 3 },
      { label: "Consistency", value: 2, max: 2 },
      { label: "Coverage", value: 0, max: 1 },
    ],
    summary: "3/4 workouts • 3/3 prs • 2/2 consistency",
  },
  progressionSummary: {
    totalEventCount: 4,
    promotionCount: 2,
    deloadCount: 1,
    manualChangeCount: 1,
    chartSections: [
      {
        id: "progression-activity",
        title: "Progression Activity",
        description: "How progression changes stacked across the current week.",
        emptyTitle: "No progression activity yet.",
        emptyCaption: "Applied changes will start the timeline once the first progression event lands.",
        bars: [
          { id: "2026-04-07", label: "Apr 7", value: 1, valueLabel: "1 event", detail: "1 change landed." },
          { id: "2026-04-08", label: "Apr 8", value: 2, valueLabel: "2 events", detail: "2 changes landed." },
          { id: "2026-04-10", label: "Apr 10", value: 1, valueLabel: "1 event", detail: "1 change landed." },
        ],
      },
      {
        id: "progression-event-mix",
        title: "Change Mix",
        description: "Which change types are driving the visible progression slice.",
        emptyTitle: "No change mix yet.",
        emptyCaption: "The mix appears after the first progression event is recorded.",
        bars: [
          { id: "promotion_applied", label: "Promotion applied", value: 2, valueLabel: "2 events", detail: null },
          { id: "deload_applied", label: "Deload applied", value: 1, valueLabel: "1 event", detail: null },
          { id: "manual_target_change", label: "Manual goal change", value: 1, valueLabel: "1 event", detail: null },
        ],
      },
      {
        id: "progression-hotspots",
        title: "Promotion Hotspots",
        description: "Exercises with the most promotions in the visible progression slice.",
        emptyTitle: "No promotion hotspots yet.",
        emptyCaption: "Promotion hotspots appear after the first applied promotion lands.",
        bars: [
          { id: "back-squat", label: "Back Squat", value: 1, valueLabel: "1 promotion", detail: null },
          { id: "bench-press", label: "Bench Press", value: 1, valueLabel: "1 promotion", detail: null },
        ],
      },
    ],
    activityBuckets: [
      {
        id: "2026-04-07",
        label: "Apr 7",
        detail: "1 change landed.",
        valueLabel: "1 event",
        eventCount: 1,
        promotionCount: 1,
        deloadCount: 0,
        manualChangeCount: 0,
        revertCount: 0,
        items: [
          "Back Squat promoted | 5 reps -> 6 reps",
        ],
        hotspotItems: [
          "Back Squat drove the most promotions.",
        ],
      },
      {
        id: "2026-04-08",
        label: "Apr 8",
        detail: "2 changes landed.",
        valueLabel: "2 events",
        eventCount: 2,
        promotionCount: 0,
        deloadCount: 1,
        manualChangeCount: 1,
        revertCount: 0,
        items: [
          "Bench Press regressed | 225 lbs -> 215 lbs",
          "Incline Walk manual goal change | 12:00 -> 15:00",
        ],
        hotspotItems: [
          "Bench Press had the most regressions.",
          "Incline Walk had the most manual goal changes.",
        ],
      },
      {
        id: "2026-04-10",
        label: "Apr 10",
        detail: "1 change landed.",
        valueLabel: "1 event",
        eventCount: 1,
        promotionCount: 1,
        deloadCount: 0,
        manualChangeCount: 0,
        revertCount: 0,
        items: [
          "Bench Press promoted | 215 lbs -> 225 lbs",
        ],
        hotspotItems: [
          "Bench Press drove the most promotions.",
        ],
      },
    ],
    topProgressedExerciseNames: ["Back Squat", "Bench Press"],
    topDeloadExerciseNames: ["Bench Press"],
    topAdjustedExerciseNames: ["Incline Walk"],
    reviewItems: [
    ],
    hotspotItems: [
      "Back Squat drove the most promotions.",
      "Bench Press had the most regressions.",
      "Incline Walk had the most manual goal changes.",
    ],
    timelineItems: [
      "Active progression days: 3 days.",
      "Busiest day: Apr 10 (2 events).",
      "Latest progression: Bench Press on Apr 10.",
    ],
    attentionItems: [],
  },
  hotspotItems: [
    "Back Squat led the cycle with 2 sessions, had the strongest PR signal, and drove the most promotions.",
    "Bench Press had the most regressions.",
    "Incline Walk had the most manual goal changes.",
  ],
  attentionItems: [
    "1 planned day is still open this cycle.",
  ],
  recapItems: [
    { id: "weekly-recap-back-squat", primary: "Back Squat", value: "2 sessions", signals: ["pr", "promotion"], layout: "single-column" },
    { id: "weekly-recap-bench-press", primary: "Bench Press", value: "1 session", signals: ["promotion", "regression"], layout: "single-column" },
    { id: "weekly-recap-incline-walk", primary: "Incline Walk", value: "progression", signals: ["watch"], tagLabels: ["MANUAL"], layout: "single-column" },
  ],
};

const mockHistoryScopeSummary: HistoryScopeSummary = {
  timezone: "America/New_York",
  windowStart: "2026-03-11",
  windowEnd: "2026-04-09",
  scopeLabel: "All Time",
  primaryRoutineTitle: PREVIEW_ROUTINE_NAME,
  completedWorkoutCount: 3,
  activeDayCount: 3,
  plannedWorkoutDayCount: 4,
  completedWorkoutDayCount: 3,
  skippedWorkoutDayCount: 1,
  exerciseCount: 13,
  routineCount: 3,
  prMomentCount: 4,
  prExerciseNames: ["Back Squat", "Bench Press", "Weighted Chin-Up"],
  primaryRoutineCoverage: {
    completedDayCount: 1,
    targetDayCount: 4,
  },
  consistencyTrend: {
    direction: "up",
    label: "+1 this week",
    detail: "2 workouts in the last 7 days, up from 1 the week before.",
    delta: 1,
  },
  progressionSummary: {
    totalEventCount: 4,
    promotionCount: 2,
    deloadCount: 1,
    manualChangeCount: 1,
    revertCount: 0,
    chartSections: [
      {
        id: "progression-activity",
        title: "Progression Timeline",
        description: "How progression changes stacked across recent weekly buckets.",
        emptyTitle: "No progression activity yet.",
        emptyCaption: "Applied changes will start the timeline once the first progression event lands.",
        bars: [
          { id: "2026-03-30", label: "Mar 30 - Apr 5", value: 1, valueLabel: "1 event", detail: "1 change landed." },
          { id: "2026-04-06", label: "Apr 6 - Apr 12", value: 3, valueLabel: "3 events", detail: "3 changes landed." },
        ],
      },
      {
        id: "progression-event-mix",
        title: "Change Mix",
        description: "Which change types are driving the visible progression slice.",
        emptyTitle: "No change mix yet.",
        emptyCaption: "The mix appears after the first progression event is recorded.",
        bars: [
          { id: "promotion_applied", label: "Promotion applied", value: 2, valueLabel: "2 events", detail: null },
          { id: "deload_applied", label: "Deload applied", value: 1, valueLabel: "1 event", detail: null },
          { id: "manual_target_change", label: "Manual goal change", value: 1, valueLabel: "1 event", detail: null },
        ],
      },
      {
        id: "progression-hotspots",
        title: "Promotion Hotspots",
        description: "Exercises with the most promotions in the visible progression slice.",
        emptyTitle: "No promotion hotspots yet.",
        emptyCaption: "Promotion hotspots appear after the first applied promotion lands.",
        bars: [
          { id: "back-squat", label: "Back Squat", value: 1, valueLabel: "1 promotion", detail: null },
          { id: "bench-press", label: "Bench Press", value: 1, valueLabel: "1 promotion", detail: null },
        ],
      },
    ],
    activityBuckets: [
      {
        id: "2026-03-30",
        label: "Mar 30 - Apr 5",
        detail: "1 change landed.",
        valueLabel: "1 event",
        eventCount: 1,
        promotionCount: 1,
        deloadCount: 0,
        manualChangeCount: 0,
        revertCount: 0,
        items: [
          "Back Squat promoted | 5 reps -> 6 reps",
        ],
        hotspotItems: [
          "Back Squat drove the most promotions.",
        ],
      },
      {
        id: "2026-04-06",
        label: "Apr 6 - Apr 12",
        detail: "3 changes landed.",
        valueLabel: "3 events",
        eventCount: 3,
        promotionCount: 1,
        deloadCount: 1,
        manualChangeCount: 1,
        revertCount: 0,
        items: [
          "Bench Press promoted | 215 lbs -> 225 lbs",
          "Bench Press regressed | 225 lbs -> 215 lbs",
          "Incline Walk manual goal change | 12:00 -> 15:00",
        ],
        hotspotItems: [
          "Bench Press drove the most promotions.",
          "Bench Press had the most regressions.",
          "Incline Walk had the most manual goal changes.",
        ],
      },
    ],
    topProgressedExerciseNames: ["Back Squat", "Bench Press"],
    topDeloadExerciseNames: ["Bench Press"],
    topAdjustedExerciseNames: ["Incline Walk"],
    reviewItems: [
    ],
    hotspotItems: [
      "Back Squat drove the most promotions.",
      "Bench Press had the most regressions.",
      "Incline Walk had the most manual goal changes.",
    ],
    timelineItems: [
      "Active weeks: 3 weeks.",
      "Busiest week: Apr 7 (2 events).",
      "Latest progression: Bench Press on Apr 9.",
    ],
    attentionItems: [],
  },
  hotspotItems: [
    "Back Squat led progress across this scope and drove the most promotions.",
    "Incline Walk appeared in 1 session without a PR or progression signal.",
    "Bench Press had the most regressions.",
    "Incline Walk had the most manual goal changes.",
  ],
  reviewItems: [
    "3 completed workout days across 3 routines.",
    `${PREVIEW_ROUTINE_NAME} led with 1 workout.`,
    "13 exercises trained.",
  ],
  attentionItems: [],
  recapItems: [
    { id: "scope-recap-back-squat", primary: "Back Squat", value: "2 sessions", signals: ["pr", "promotion"], layout: "single-column" },
    { id: "scope-recap-bench-press", primary: "Bench Press", value: "1 session", signals: ["pr", "promotion", "regression"], layout: "single-column" },
    { id: "scope-recap-incline-walk", primary: "Incline Walk", value: "1 session", signals: ["watch"], tagLabels: ["MANUAL"], layout: "single-column" },
    { id: "scope-recap-weighted-chin-up", primary: "Weighted Chin-Up", value: "1 session", signals: ["pr"] },
  ],
};

const mockHistoryExerciseRows = [
  {
    exerciseId: MOCK_EXERCISE_IDS.walk,
    name: "Incline Walk",
    slug: "incline-walk",
    image_path: null,
    image_icon_path: "/missing/icon-walk.png",
    image_howto_path: "/missing/howto-walk.png",
    how_to_short: "Steady treadmill incline walk.",
    primary_muscle: "Cardio",
    equipment: "Treadmill",
    movement_pattern: "Gait",
    last_performed_at: "2026-04-09T13:00:00.000Z",
    last_weight: null,
    last_reps: null,
    last_unit: null,
    pr_weight: null,
    pr_reps: null,
    pr_est_1rm: null,
    actual_pr_weight: null,
    actual_pr_reps: null,
    actual_pr_at: null,
    kind: "cardio" as const,
    lastSummary: "22m • 1.7 mi • 12:56/mi",
    bestSummary: "Best: 2.1 mi",
    prLabel: "",
    prCount: 0,
    sessionCount: 12,
    deltaFromBest: "-0.4mi vs best",
    tagsSummary: "Cardio | Gait | Treadmill",
  },
  {
    exerciseId: MOCK_EXERCISE_IDS.row,
    name: "Chest-Supported Row With Extremely Long Exercise Label To Force Wrap",
    slug: "chest-supported-row",
    image_path: null,
    image_icon_path: "/missing/icon-row.png",
    image_howto_path: "/missing/howto-row.png",
    how_to_short: "Pull elbows to hips and pause hard at the top.",
    primary_muscle: "Back",
    equipment: "Machine",
    movement_pattern: "Horizontal Pull",
    last_performed_at: "2026-04-06T13:00:00.000Z",
    last_weight: null,
    last_reps: null,
    last_unit: null,
    pr_weight: null,
    pr_reps: null,
    pr_est_1rm: null,
    actual_pr_weight: null,
    actual_pr_reps: null,
    actual_pr_at: null,
    kind: "strength" as const,
    lastSummary: "Technique reset block | 4 controlled sets | slow eccentric | pause on every top-end squeeze",
    bestSummary: null,
    prLabel: "",
    prCount: 0,
    sessionCount: 3,
    deltaFromBest: null,
    tagsSummary: "Back | Horizontal Pull | Machine",
  },
  {
    exerciseId: MOCK_EXERCISE_IDS.pullup,
    name: "Pull-Up",
    slug: "pull-up",
    image_path: null,
    image_icon_path: "/missing/icon-pullup.png",
    image_howto_path: "/missing/howto-pullup.png",
    how_to_short: "Drive elbows down and stay hollow through the trunk.",
    primary_muscle: "Back",
    equipment: "Pull-Up Bar",
    movement_pattern: "Vertical Pull",
    last_performed_at: "2026-04-08T13:00:00.000Z",
    last_weight: 0,
    last_reps: 9,
    last_unit: null,
    pr_weight: null,
    pr_reps: 12,
    pr_est_1rm: null,
    actual_pr_weight: 0,
    actual_pr_reps: 12,
    actual_pr_at: "2026-03-28T13:00:00.000Z",
    kind: "strength" as const,
    lastSummary: "9 reps",
    bestSummary: "Best: 12 reps",
    prLabel: "Rep PR",
    prCount: 1,
    sessionCount: 9,
    deltaFromBest: "-3 reps vs best",
    tagsSummary: "Bodyweight | Vertical Pull | Pull-Up Bar",
  },
  {
    exerciseId: MOCK_EXERCISE_IDS.plank,
    name: "Plank",
    slug: "plank",
    image_path: null,
    image_icon_path: "/missing/icon-plank.png",
    image_howto_path: "/missing/howto-plank.png",
    how_to_short: "Lock the ribcage down and keep the pelvis tucked.",
    primary_muscle: "Core",
    equipment: "Bodyweight",
    movement_pattern: "Brace",
    last_performed_at: "2026-04-10T13:00:00.000Z",
    last_weight: null,
    last_reps: null,
    last_unit: null,
    pr_weight: null,
    pr_reps: null,
    pr_est_1rm: null,
    actual_pr_weight: null,
    actual_pr_reps: null,
    actual_pr_at: null,
    kind: "cardio" as const,
    lastSummary: "60 sec hold",
    bestSummary: "Best: 90 sec",
    prLabel: "",
    prCount: 0,
    sessionCount: 11,
    deltaFromBest: "-30 sec vs best",
    tagsSummary: "Timed | Brace | Bodyweight",
  },
];

const mockHistoryDetailExercises: IncomingHistoryAuditExercise[] = [
  {
    id: "audit-1",
    exercise_id: MOCK_EXERCISE_IDS.squat,
    exercise_name: "Back Squat",
    exercise_slug: "back-squat",
    exercise_image_icon_path: "/missing/icon-squat.png",
    exercise_image_howto_path: "/missing/howto-squat.png",
    notes: "Broken image fallback should keep the row height stable.",
    measurement_type: "reps" as const,
    default_unit: "lbs",
    progressionSummary: {
      eventCount: 3,
      promotionCount: 1,
      deloadCount: 0,
      manualChangeCount: 1,
      revertCount: 1,
      lockInCount: 0,
      linkedSessionCount: 2,
      distinctExerciseCount: 1,
      firstChangeAt: "2026-03-31T12:00:00.000Z",
      latestChangeAt: "2026-04-07T13:00:00.000Z",
      lastPromotionAt: "2026-04-07T13:00:00.000Z",
      firstTargetLabel: "4 reps | 225 lbs",
      currentTargetLabel: "5 reps | 225 lbs",
      latestChangeSummary: "Reps increased | 4 reps | 225 lbs -> 5 reps | 225 lbs",
      latestEventLabel: "Promotion applied",
      timelineSummary: "4 reps | 225 lbs -> 5 reps | 225 lbs",
      recentWindowDays: 30,
      recentEventCount: 3,
      recentPromotionCount: 1,
      recentDeloadCount: 0,
      recentManualChangeCount: 1,
      recentActivitySummary: "3 updates | 1 promotion | 1 manual change | 1 revert",
      recentFocusSummary: "1 promotion led recent changes",
      activityDays: [
        {
          id: "2026-03-31",
          label: "Mar 31",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 0,
          deloadCount: 0,
          manualChangeCount: 1,
          revertCount: 0,
          items: [
            "Manual change | 4 reps | 215 lbs -> 4 reps | 225 lbs",
          ],
        },
        {
          id: "2026-04-04",
          label: "Apr 4",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 0,
          deloadCount: 0,
          manualChangeCount: 0,
          revertCount: 1,
          items: [
            "Promotion reverted | 5 reps | 225 lbs -> 4 reps | 225 lbs",
          ],
        },
        {
          id: "2026-04-07",
          label: "Apr 7",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 1,
          deloadCount: 0,
          manualChangeCount: 0,
          revertCount: 0,
          items: [
            "Promotion | 4 reps | 225 lbs -> 5 reps | 225 lbs",
          ],
        },
      ],
      lifelineItems: [
        "Latest: Reps increased | 4 reps | 225 lbs -> 5 reps | 225 lbs",
        "Started: 4 reps | 225 lbs",
        "Current: 5 reps | 225 lbs",
      ],
    },
    sets: [
      {
        id: "audit-set-1",
        set_index: 0,
        weight: 225,
        reps: 5,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        weight_unit: "lbs" as const,
      },
      {
        id: "audit-set-2",
        set_index: 1,
        weight: 245,
        reps: 3,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        weight_unit: "lbs" as const,
      },
    ],
  },
  {
    id: "audit-2",
    exercise_id: MOCK_EXERCISE_IDS.walk,
    exercise_name: "Incline Walk",
    exercise_slug: "incline-walk",
    exercise_image_icon_path: "/missing/icon-walk.png",
    exercise_image_howto_path: "/missing/howto-walk.png",
    notes: null,
    copilot_feedback_signal: "form_breakdown",
    copilot_feedback_note: "Stride felt sloppy once the incline ramped up.",
    copilot_feedback_effort: 8,
    measurement_type: "time_distance" as const,
    default_unit: "mi",
    progressionSummary: {
      eventCount: 2,
      promotionCount: 1,
      deloadCount: 0,
      manualChangeCount: 1,
      revertCount: 0,
      lockInCount: 0,
      linkedSessionCount: 1,
      distinctExerciseCount: 1,
      firstChangeAt: "2026-04-01T12:00:00.000Z",
      latestChangeAt: "2026-04-06T12:00:00.000Z",
      lastPromotionAt: "2026-04-06T12:00:00.000Z",
      firstTargetLabel: "18:00 | 1 mi",
      currentTargetLabel: "20:00 | 1.2 mi",
      latestChangeSummary: "Distance added | 20:00 | 1 mi -> 20:00 | 1.2 mi",
      latestEventLabel: "Promotion applied",
      timelineSummary: "18:00 | 1 mi -> 20:00 | 1.2 mi",
      recentWindowDays: 30,
      recentEventCount: 2,
      recentPromotionCount: 1,
      recentDeloadCount: 0,
      recentManualChangeCount: 1,
      recentActivitySummary: "2 updates | 1 promotion | 1 manual change",
      recentFocusSummary: "1 promotion led recent changes",
      activityDays: [
        {
          id: "2026-04-01",
          label: "Apr 1",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 0,
          deloadCount: 0,
          manualChangeCount: 1,
          revertCount: 0,
          items: [
            "Manual change | 18:00 | 1 mi -> 20:00 | 1 mi",
          ],
        },
        {
          id: "2026-04-06",
          label: "Apr 6",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 1,
          deloadCount: 0,
          manualChangeCount: 0,
          revertCount: 0,
          items: [
            "Promotion | 20:00 | 1 mi -> 20:00 | 1.2 mi",
          ],
        },
      ],
      lifelineItems: [
        "Latest: Distance added | 20:00 | 1 mi -> 20:00 | 1.2 mi",
        "Started: 18:00 | 1 mi",
        "Current: 20:00 | 1.2 mi",
      ],
    },
    sets: [
      {
        id: "audit-set-3",
        set_index: 0,
        weight: 0,
        reps: 0,
        duration_seconds: 1200,
        distance: 1.2,
        distance_unit: "mi" as const,
        calories: 180,
        weight_unit: null,
      },
    ],
  },
];

const mockTodayProgressionReviewItems: ProgressionReviewDisplayItem[] = [
  {
    id: "td-2",
    exerciseName: "Back Squat",
    dayName: "Lower",
    dayGroupId: "day-2",
    type: "promote",
    badgeLabel: "Promote",
    summary: `Back Squat: ${REGRESSION_BACK_SQUAT_TARGET} -> ${REGRESSION_BACK_SQUAT_NEXT_TARGET}`,
    summaryParts: {
      exerciseName: "Back Squat",
      currentTarget: REGRESSION_BACK_SQUAT_TARGET,
      proposedTarget: REGRESSION_BACK_SQUAT_NEXT_TARGET,
      fallback: null,
    },
    reason: "Ready: met the load evidence requirement from the latest qualifying session.",
    actionLabel: "Promote",
    currentTarget: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 225,
      weightMax: 225,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    proposedTarget: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 230,
      weightMax: 230,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
  },
];

const mockHistoryDetailLongMetricExercises: IncomingHistoryAuditExercise[] = [
  {
    id: "audit-3",
    exercise_id: MOCK_EXERCISE_IDS.pullup,
    exercise_name: "Weighted Pull-Up",
    exercise_slug: "weighted-pull-up",
    exercise_image_icon_path: "/missing/icon-pullup.png",
    exercise_image_howto_path: "/missing/howto-pullup.png",
    notes: null,
    measurement_type: "reps" as const,
    default_unit: "lbs",
    progressionSummary: {
      eventCount: 2,
      promotionCount: 1,
      deloadCount: 0,
      manualChangeCount: 1,
      revertCount: 0,
      lockInCount: 0,
      linkedSessionCount: 1,
      distinctExerciseCount: 1,
      firstChangeAt: "2026-04-02T12:00:00.000Z",
      latestChangeAt: "2026-04-07T13:00:00.000Z",
      lastPromotionAt: "2026-04-07T13:00:00.000Z",
      firstTargetLabel: "6 reps | 45 lbs",
      currentTargetLabel: "7 reps | 45 lbs",
      latestChangeSummary: "Reps increased | 6 reps | 45 lbs -> 7 reps | 45 lbs",
      latestEventLabel: "Promotion applied",
      timelineSummary: "6 reps | 45 lbs -> 7 reps | 45 lbs",
      recentWindowDays: 30,
      recentEventCount: 2,
      recentPromotionCount: 1,
      recentDeloadCount: 0,
      recentManualChangeCount: 1,
      recentActivitySummary: "2 updates | 1 promotion | 1 manual change",
      recentFocusSummary: "1 promotion led recent changes",
      activityDays: [
        {
          id: "2026-04-02",
          label: "Apr 2",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 0,
          deloadCount: 0,
          manualChangeCount: 1,
          revertCount: 0,
          items: [
            "Manual change | 6 reps | 35 lbs -> 6 reps | 45 lbs",
          ],
        },
        {
          id: "2026-04-07",
          label: "Apr 7",
          detail: "1 change landed.",
          valueLabel: "1 event",
          eventCount: 1,
          promotionCount: 1,
          deloadCount: 0,
          manualChangeCount: 0,
          revertCount: 0,
          items: [
            "Promotion | 6 reps | 45 lbs -> 7 reps | 45 lbs",
          ],
        },
      ],
      lifelineItems: [
        "Latest: Reps increased | 6 reps | 45 lbs -> 7 reps | 45 lbs",
        "Started: 6 reps | 45 lbs",
        "Current: 7 reps | 45 lbs",
      ],
    },
    sets: [
      {
        id: "audit-set-4",
        set_index: 0,
        weight: 45,
        reps: 6,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        weight_unit: "lbs" as const,
      },
      {
        id: "audit-set-5",
        set_index: 1,
        weight: 45,
        reps: 7,
        duration_seconds: null,
        distance: null,
        distance_unit: null,
        calories: null,
        weight_unit: "lbs" as const,
      },
    ],
  },
  {
    id: "audit-4",
    exercise_id: MOCK_EXERCISE_IDS.row,
    exercise_name: "Chest-Supported Row",
    exercise_slug: "chest-supported-row",
    exercise_image_icon_path: "/missing/icon-row.png",
    exercise_image_howto_path: "/missing/howto-row.png",
    notes: "Carryover note should stay hidden when nothing was logged for this exercise in the session.",
    measurement_type: "reps" as const,
    default_unit: "lbs",
    progressionSummary: null,
    sets: [],
  },
];

const mockTodayProgressionStatusItems: ProgressionStatusSurfaceItem[] = [
  {
    id: "td-2",
    exerciseName: "Back Squat",
    dayName: "Lower",
    dayGroupId: "day-2",
    readinessState: "ready",
    readinessLabel: "Ready",
    currentTargetLine: `Current target: ${REGRESSION_BACK_SQUAT_TARGET}`,
    promotionBasisLabel: "Weight only",
    promotionBasisDetail: "Weight only: Reps are tracked for guidance but do not count toward Promote.",
    repTargetLine: "Top half of range (10+ reps)",
    latestLine: "Latest: Jun 8 | 225 lbs | 10 / 10 / 10 / 10 reps",
    targetLine: "Needs: 4 sets at the current load with top-half reps.",
    detailLine: "Result: ready to increase the load on the next update.",
    nextUpdateLine: `Next update: ${REGRESSION_BACK_SQUAT_NEXT_TARGET}`,
    reason: "Ready: met the load evidence requirement from the latest qualifying session.",
    progress: {
      percent: 100,
      state: "ready",
      label: "Ready",
    },
  },
  // Manual Promote (2026-11-19): a partial bar shows progress but never a Promote button.
  {
    id: "td-3",
    exerciseName: "Walking Lunge",
    dayName: "Lower",
    dayGroupId: "day-2",
    readinessState: "not_ready",
    readinessLabel: "Building",
    currentTargetLine: `Current target: ${REGRESSION_WALKING_LUNGE_TARGET}`,
    promotionBasisLabel: "Reps then weight",
    promotionBasisDetail: "Reps then weight: hit the top of the rep range on every set, then add load.",
    repTargetLine: "Top of range (10 reps)",
    latestLine: "Latest: Jun 8 | 8 / 8 reps",
    targetLine: "Needs: 3 sets at the top of the rep range.",
    detailLine: "Result: keep building reps at the current load.",
    nextUpdateLine: null,
    reason: "Building: 2 of 3 sets met the target in the latest session.",
    progress: {
      percent: 67,
      state: "partial",
      label: "2/3 sets",
    },
  },
];

const mockTodayLinkedProgressionReviewItems: ProgressionReviewDisplayItem[] = [
  {
    id: "td-2",
    exerciseName: "Back Squat",
    dayName: "Lower",
    dayGroupId: "day-2",
    linkedUpdate: {
      count: 2,
      dayNames: ["Lower", "Push"],
      routineDayExerciseIds: ["td-2", "td-1"],
      targets: [
        {
          routineDayExerciseId: "td-2",
          dayName: "Lower",
          dayGroupId: "day-2",
        },
        {
          routineDayExerciseId: "td-1",
          dayName: "Push",
          dayGroupId: "day-1",
        },
      ],
      displayOnly: true,
    },
    type: "promote",
    badgeLabel: "Promote",
    summary: `Back Squat: ${REGRESSION_BACK_SQUAT_TARGET} -> ${REGRESSION_BACK_SQUAT_NEXT_TARGET}`,
    summaryParts: {
      exerciseName: "Back Squat",
      currentTarget: REGRESSION_BACK_SQUAT_TARGET,
      proposedTarget: REGRESSION_BACK_SQUAT_NEXT_TARGET,
      fallback: null,
    },
    reason: "Ready: linked days share the same target and can be promoted together.",
    actionLabel: "Promote",
    currentTarget: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 225,
      weightMax: 225,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    proposedTarget: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 230,
      weightMax: 230,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
  },
];

const mockProgressionHistoryEvents: ProgressionAnalyticsEvent[] = [
  {
    id: "progress-event-4",
    user_id: "dev-user",
    routine_id: "routine-1",
    routine_day_exercise_id: "td-2",
    exercise_id: MOCK_EXERCISE_IDS.squat,
    event_type: "promotion_applied",
    from_target: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 225,
      weightMax: 225,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    to_target: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 230,
      weightMax: 230,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    method: "double_progression",
    vector: "load",
    step: {
      vector: "load",
      loadDelta: 5,
    },
    reason: "Ready: met the weight-only promotion rule.",
    source_session_id: "history-session-2",
    created_at: "2026-05-10T14:30:00.000Z",
  },
  {
    id: "progress-event-3",
    user_id: "dev-user",
    routine_id: "routine-1",
    routine_day_exercise_id: "td-3",
    exercise_id: MOCK_EXERCISE_IDS.lunge,
    event_type: "manual_target_change",
    from_target: {
      measurementType: "reps",
      setsMin: 3,
      setsMax: 3,
      repsTarget: null,
      repsMin: 8,
      repsMax: 12,
      weightMin: 35,
      weightMax: 35,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    to_target: {
      measurementType: "reps",
      setsMin: 3,
      setsMax: 3,
      repsTarget: null,
      repsMin: 8,
      repsMax: 12,
      weightMin: 40,
      weightMax: 40,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    method: "double_progression",
    vector: "load",
    step: {
      vector: "load",
      loadDelta: 5,
    },
    reason: "Manual goal increase after accessory block review.",
    source_session_id: null,
    created_at: "2026-05-08T11:15:00.000Z",
  },
  {
    id: "progress-event-2",
    user_id: "dev-user",
    routine_id: "routine-2",
    routine_day_exercise_id: "td-4",
    exercise_id: MOCK_EXERCISE_IDS.walk,
    event_type: "deload_applied",
    from_target: {
      measurementType: "time_distance",
      setsMin: 1,
      setsMax: 1,
      repsTarget: null,
      repsMin: null,
      repsMax: null,
      weightMin: null,
      weightMax: null,
      weightUnit: null,
      durationSeconds: 1200,
      distance: 1.35,
      distanceUnit: "mi",
      calories: null,
    },
    to_target: {
      measurementType: "time_distance",
      setsMin: 1,
      setsMax: 1,
      repsTarget: null,
      repsMin: null,
      repsMax: null,
      weightMin: null,
      weightMax: null,
      weightUnit: null,
      durationSeconds: 1080,
      distance: 1.2,
      distanceUnit: "mi",
      calories: null,
    },
    method: "cardio_progression",
    vector: "coupled_duration_distance",
    step: {
      vector: "coupled_duration_distance",
      durationSecondsDelta: -120,
      distanceDelta: -0.15,
    },
    reason: "Deload applied after repeated missed cardio targets.",
    source_session_id: "history-session-1",
    created_at: "2026-05-05T09:00:00.000Z",
  },
  {
    id: "progress-event-1",
    user_id: "dev-user",
    routine_id: "routine-1",
    routine_day_exercise_id: "td-2",
    exercise_id: MOCK_EXERCISE_IDS.squat,
    event_type: "promotion_reverted",
    from_target: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 230,
      weightMax: 230,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    to_target: {
      measurementType: "reps",
      setsMin: 4,
      setsMax: 4,
      repsTarget: null,
      repsMin: 5,
      repsMax: 5,
      weightMin: 225,
      weightMax: 225,
      weightUnit: "lbs",
      durationSeconds: null,
      distance: null,
      distanceUnit: null,
      calories: null,
    },
    method: "double_progression",
    vector: "load",
    step: {
      vector: "load",
      loadDelta: -5,
    },
    reason: "Reverted after logging the wrong target.",
    source_session_id: null,
    created_at: "2026-05-02T16:45:00.000Z",
  },
];

const mockProgressionHistoryRoutineNameById = new Map([
  ["routine-1", PREVIEW_ROUTINE_NAME],
  ["routine-2", PREVIEW_SECONDARY_ROUTINE_NAME],
]);

const mockProgressionHistoryExerciseNameById = new Map([
  [MOCK_EXERCISE_IDS.squat, "Back Squat"],
  [MOCK_EXERCISE_IDS.lunge, "Walking Lunge"],
  [MOCK_EXERCISE_IDS.walk, "Incline Walk"],
]);

const mockFilteredProgressionHistoryFilters: ProgressionHistoryFilters = {
  eventType: "promotion_applied",
  routineId: "routine-1",
  exerciseId: MOCK_EXERCISE_IDS.squat,
  dateFrom: "2026-05-08",
  dateTo: "2026-05-10",
};

const mockProgressionHistoryDisplayModel: ProgressionHistoryDisplayModel = buildProgressionHistoryDisplayModel({
  events: mockProgressionHistoryEvents,
  routineNameById: mockProgressionHistoryRoutineNameById,
  exerciseNameById: mockProgressionHistoryExerciseNameById,
  filterOptions: buildProgressionHistoryFilterOptions({
    events: mockProgressionHistoryEvents,
    routineNameById: mockProgressionHistoryRoutineNameById,
    exerciseNameById: mockProgressionHistoryExerciseNameById,
    filters: {
      eventType: null,
      routineId: null,
      exerciseId: null,
      dateFrom: null,
      dateTo: null,
    },
  }),
  totalEventCount: mockProgressionHistoryEvents.length,
});

const mockFilteredProgressionHistoryDisplayModel: ProgressionHistoryDisplayModel = buildProgressionHistoryDisplayModel({
  events: applyProgressionHistoryFilters(mockProgressionHistoryEvents, mockFilteredProgressionHistoryFilters),
  routineNameById: mockProgressionHistoryRoutineNameById,
  exerciseNameById: mockProgressionHistoryExerciseNameById,
  filters: mockFilteredProgressionHistoryFilters,
  filterOptions: buildProgressionHistoryFilterOptions({
    events: mockProgressionHistoryEvents,
    routineNameById: mockProgressionHistoryRoutineNameById,
    exerciseNameById: mockProgressionHistoryExerciseNameById,
    filters: mockFilteredProgressionHistoryFilters,
  }),
  totalEventCount: mockProgressionHistoryEvents.length,
});

function renderTodayScenario(scenario: MobileFixtureScenario) {
  const selectedDayIndex = scenario.id === "today-rest"
    ? 3
    : scenario.id === "today-empty"
      ? 4
      : 2;
  const selectedDay = mockTodayDays.find((day) => day.dayIndex === selectedDayIndex) ?? mockTodayDays[1];
  const progressionReviewItems = scenario.id === "today-progression-linked"
    ? mockTodayLinkedProgressionReviewItems
    : scenario.id === "today-progression-status"
      ? mockTodayProgressionReviewItems
      : [];
  const progressionStatusItems = scenario.id === "today-progression-status"
    ? mockTodayProgressionStatusItems
    : [];

  if (scenario.id === "today-in-session-summary") {
    return (
      <MainTabScreen topNavMode="none">
        <RegressionMarker scenario={scenario} />
        <ScrollScreenWithBottomActions
          floatingHeader={<ScreenHeader kind="tab" title="Today" subtitle={formatTodayHeaderSubtitle(selectedDay.name, PREVIEW_ROUTINE_NAME)} />}
        >
          <ContentRail className="space-y-3">
            <ScreenScaffold recipe="todayOverview" className="w-full">
              {/* Mirrors /today's resume screen: same wrapper as the Today picker's list, no section container. */}
              <div className="pt-0.5">
                <TodayExerciseRows
                  exercises={[
                    {
                      id: "summary-1",
                      exerciseId: MOCK_EXERCISE_IDS.squat,
                      name: "Back Squat",
                      targets: "4 sets • 5 reps • 225 lbs",
                      primary_muscle: "Quads",
                      movement_pattern: "Squat",
                      image_icon_path: "/missing/icon-squat.png",
                      image_howto_path: "/missing/howto-squat.png",
                      slug: "back-squat",
                      loggedSetCount: 4,
                      targetSetsMin: 4,
                      targetSetsMax: 4,
                    },
                    {
                      id: "summary-2",
                      exerciseId: MOCK_EXERCISE_IDS.lunge,
                      name: "Walking Lunge",
                      targets: "4 sets • 8-10 reps",
                      primary_muscle: "Glutes",
                      movement_pattern: "Lunge",
                      image_icon_path: "/missing/icon-lunge.png",
                      image_howto_path: null,
                      slug: "walking-lunge",
                      loggedSetCount: 3,
                      targetSetsMin: 3,
                      targetSetsMax: 3,
                    },
                  ]}
                  emptyMessage="No runnable exercises planned for this day."
                />
              </div>
            </ScreenScaffold>
          </ContentRail>

          <PublishBottomActions>
            <BottomActionSplit
              secondary={<DevTodayDiscardButton />}
              primary={<TodayStartButton sessionId="dev-session" returnTo="/today" label="Resume" fullWidth className="w-full" />}
            />
          </PublishBottomActions>
        </ScrollScreenWithBottomActions>
      </MainTabScreen>
    );
  }

  return (
    <MainTabScreen topNavMode="none" ambientPreset="today">
      <RegressionMarker scenario={scenario} />
      <ScrollScreenWithBottomActions
        floatingHeader={<TodayFloatingHeaderSlot />}
      >
        <ContentRail className="space-y-3">
          <DevTodayPickerWithPromote
            days={mockTodayDays}
            currentDayIndex={selectedDayIndex}
            completedDayIndexes={[1]}
            loggedSetCountsByDayIndex={{ 2: 5 }}
            routineName={PREVIEW_ROUTINE_NAME}
            startDate="2025-03-10"
            floatingHeaderSlotId="today-floating-header-slot"
            headerStatus={<OfflineSyncBadge userId="dev-fixture-user" variant="header" />}
            progressionRoutineId="routine-1"
            progressionReviewItems={progressionReviewItems}
            progressionStatusItems={progressionStatusItems}
          />
        </ContentRail>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}

// New working weight (v6 PR 9) fixture actions: the same shapes the server actions return, nothing is written. Each is its own
// inline server action because this route is a server component and only server actions can cross to the client.
async function mockReadWorkingWeightAction(payload: { sessionId: string; sessionExerciseId: string }) {
  "use server";
  const isLunge = payload.sessionExerciseId === "session-ex-2";
  return {
    ok: true as const,
    data: {
      routineDayExerciseId: isLunge ? "routine-row-2" : "routine-row-1",
      exerciseId: isLunge ? MOCK_EXERCISE_IDS.lunge : MOCK_EXERCISE_IDS.squat,
      exerciseName: isLunge ? "Walking Lunge" : "Back Squat",
      unit: "lbs" as const,
      weight: isLunge ? 35 : 225,
      setsLabel: "4 sets",
      days: [
        { routineDayExerciseId: "routine-row-1", routineDayId: "day-1", label: "Mon Push", weight: 225, linkedWorkoutTemplateId: null, linkedWorkoutName: null },
        { routineDayExerciseId: "routine-row-9", routineDayId: "day-3", label: "Thu Legs", weight: 225, linkedWorkoutTemplateId: null, linkedWorkoutName: null },
      ],
      linkedWorkouts: [],
      findWeight: false,
      retestAvailable: true,
      step: null,
    },
  };
}

async function mockApplyWorkingWeightAction(payload: { newWeight: number; scope: "plan" | "today" }) {
  "use server";
  return {
    ok: true as const,
    data: {
      scope: payload.scope,
      newWeight: payload.newWeight,
      oldWeight: 225,
      unit: "lbs" as const,
      changes: [],
      templateChanges: [],
      sessionFrom: null,
      todayUpdated: true,
      alreadyApplied: false,
    },
  };
}

async function mockUndoWorkingWeightAction(_: unknown) {
  "use server";
  return { ok: true as const };
}

async function mockRetestWorkingWeightAction(_: unknown) {
  "use server";
  return { ok: true as const };
}

function renderSessionScenario(scenario: MobileFixtureScenario) {
  if (
    scenario.id === "session-logger-combo-board"
    || scenario.id === "session-logger-combo-board-2"
    || scenario.id === "session-logger-combo-board-3"
    || scenario.id === "session-logger-combo-board-4"
  ) {
    const sectionByScenarioId: Record<string, "q1" | "q2" | "q3" | "q4"> = {
      "session-logger-combo-board": "q1",
      "session-logger-combo-board-2": "q2",
      "session-logger-combo-board-3": "q3",
      "session-logger-combo-board-4": "q4",
    };
    return (
      <AppShell topNavMode="none" ambientPreset="logSet">
        <RegressionMarker scenario={scenario} />
        <ScrollScreenWithBottomActions>
          <ContentRail className="flex min-h-0 flex-1 flex-col gap-3 py-3">
            <MeasurementComboBoard section={sectionByScenarioId[scenario.id]} />
          </ContentRail>
        </ScrollScreenWithBottomActions>
      </AppShell>
    );
  }

  const capturePerformedAt = new Date(Date.now() + 5000).toISOString();
  const sessionScenarioExercises = withRegressionLastTime(
    scenario.id,
    applySessionRegressionScenarioState(scenario.id, mockSessionExercises, capturePerformedAt),
  );
  const regressionSessionId = `dev-session-${scenario.fixtureState}`;

  return (
    <AppShell topNavMode="none" ambientPreset="logSet">
        <RegressionMarker scenario={scenario} />
        <SessionPageClient
          userId="dev-user"
          sessionId={regressionSessionId}
          initialDurationSeconds={0}
          initialIsSessionCompleted={false}
          performedAt={capturePerformedAt}
          routineName={PREVIEW_ROUTINE_NAME}
          sessionDayName={PREVIEW_DAY_LABEL}
          unitLabel="lbs"
          exercises={sessionScenarioExercises}
        initialSelectedExerciseId={mobileRegressionSelectedSessionExerciseByScenarioId[scenario.id] ?? null}
          saveSessionAction={noopActionResult}
          requestedReturnTo="/today"
              quickAddAction={<BottomDockButton type="button" intent="info">Add</BottomDockButton>}
        addSetAction={noopSetAction}
        syncQueuedSetLogsAction={noopSyncQueuedSetLogsAction}
        toggleSkipAction={noopActionResult}
        removeExerciseAction={noopActionResult}
        deleteSetAction={noopActionResult}
        updateSessionExerciseProgressionAction={noopActionResult}
        updateSessionExerciseCopilotFeedbackAction={noopCopilotFeedbackAction}
        updateSessionExerciseTimerAction={noopExerciseTimerAction}
        updateSetFeelAction={noopActionResult}
        workingWeightActions={{
          read: mockReadWorkingWeightAction,
          apply: mockApplyWorkingWeightAction,
          undo: mockUndoWorkingWeightAction,
          retest: mockRetestWorkingWeightAction,
        }}
        disableDraftPersistence
      />
    </AppShell>
  );
}

function renderRoutinesScenario(scenario: MobileFixtureScenario) {
  const activeRoutine = {
    id: "routine-1",
    name: PREVIEW_ROUTINE_NAME,
    summary: PREVIEW_ROUTINE_SUMMARY,
  } as const;
  const fixture = scenario.fixture as "current-view" | "current-add-day-duplicate" | "list-view" | "list-create-duplicate";
  const isListView = fixture === "list-view" || fixture === "list-create-duplicate";
  const isCreateRoutineDuplicateOpen = fixture === "list-create-duplicate";
  const isAddDayDuplicateOpen = fixture === "current-add-day-duplicate";
  const previewDays = [
    { id: "preview-rd-1", dayIndex: 1, title: "Hunt", weekdayLabel: "Mon", isRest: false, exerciseCount: 8 },
    { id: "preview-rd-2", dayIndex: 2, title: "Forge", weekdayLabel: "Tue", isRest: false, exerciseCount: 8 },
    { id: "preview-rd-3", dayIndex: 3, title: "Rest", weekdayLabel: "Wed", isRest: true, exerciseCount: 0 },
  ];
  const routineBrowseCards = [
    {
      id: "routine-1",
      name: PREVIEW_ROUTINE_NAME,
      summaryParts: ["16 exercises", "4 train", "1 rest", "5 workout plans"],
      href: `/routines/${activeRoutine.id}`,
      isActive: true,
      previewDays,
    },
    {
      id: "routine-2",
      name: PREVIEW_SECONDARY_ROUTINE_NAME,
      summaryParts: ["14 exercises", "4 train", "0 rest", "4 workout plans"],
      href: "/routines/routine-2",
      isActive: false,
      previewDays: previewDays.slice(0, 2),
    },
  ];
  const workoutPlanSources = [
    {
      id: "source-hunt",
      workoutPlanTemplateId: "template-hunt",
      sourceRoutineDayId: "source-day-hunt",
      sourceRoutineId: "routine-1",
      sourceRoutineName: PREVIEW_ROUTINE_NAME,
      isCurrentRoutine: true,
      dayIndex: 1,
      title: "Hunt",
      weekdayLabel: "Mon",
      isRest: false,
      splitSummary: { total: 8, strength: 6, cardio: 1, bodyweight: 1, unknown: 0 },
      recapExercises: [
        { id: "hunt-1", name: "Treadmill Run", signatureLabel: "Cardio | Push", setLabel: "1 set", targetLabel: "3:00", progressionStateLabel: "AUTO • SESSION • SET" },
        { id: "hunt-2", name: "Weighted Pull-Up", signatureLabel: "Lats, Upper Back | Pull", setLabel: "5 sets", targetLabel: "5 reps • 35 lbs", progressionStateLabel: "MANUAL" },
      ],
      remainingExerciseCount: 6,
    },
    {
      id: "source-forge",
      workoutPlanTemplateId: "template-forge",
      sourceRoutineDayId: "source-day-forge",
      sourceRoutineId: "routine-2",
      sourceRoutineName: PREVIEW_SECONDARY_ROUTINE_NAME,
      isCurrentRoutine: false,
      dayIndex: 2,
      title: "Forge",
      weekdayLabel: "Tue",
      isRest: false,
      splitSummary: { total: 7, strength: 5, cardio: 1, bodyweight: 1, unknown: 0 },
      recapExercises: [
        { id: "forge-1", name: "Back Squat", signatureLabel: "Quads | Squat", setLabel: "4 sets", targetLabel: "5 reps • 225 lbs", progressionStateLabel: "AUTO • SESSION" },
        { id: "forge-2", name: "Walking Lunge", signatureLabel: "Glutes | Lunge", setLabel: "4 sets", targetLabel: "8-10 reps", progressionStateLabel: "MANUAL" },
      ],
      remainingExerciseCount: 5,
    },
  ];

  if (isListView) {
    return (
      <MainTabScreen topNavMode="none" ambientPreset="viewDay">
        <RegressionMarker scenario={scenario} />
        <ScrollScreenWithBottomActions
          floatingHeader={<ScreenHeader kind="tab" title="Routines" />}
        >
          <ContentRail className="space-y-3">
            <RoutinesPageClient
              newRoutineHref="/routines/new"
              routines={[...routineBrowseCards]}
              duplicateRoutineAction={noopDuplicateRoutineResult}
              initialCreateRoutineOpen={isCreateRoutineDuplicateOpen}
              initialCreateRoutineDuplicateExpanded={isCreateRoutineDuplicateOpen}
            />
          </ContentRail>
        </ScrollScreenWithBottomActions>
      </MainTabScreen>
    );
  }

  return (
    <MainTabScreen topNavMode="none" ambientPreset="viewDay">
      <RegressionMarker scenario={scenario} />
      <ScrollScreenWithBottomActions
        floatingHeader={(
          <ScreenHeader
            kind="detail"
            title={activeRoutine.name}
            back={<ScreenHeaderBackButton href="/routines" label="Back to routines" />}
            trailing={<AppBadge tone="success">Active</AppBadge>}
          />
        )}
      >
        <ContentRail className="space-y-3">
          <p data-routine-cycle-summary="true" className="px-1 text-[13px] text-[rgb(var(--text-secondary)/0.9)]">
            4 training days · 1 rest day
          </p>
          <RoutineHomeClient
            routineId={activeRoutine.id}
            routineStartDate="2026-04-21"
            isActiveRoutine
            appendRoutineDayAction={noopAppendDayAction}
            createRoutineDayAction={noopAppendDayAction}
            deleteRoutineDayAction={noopDeleteRoutineDayAction}
            reorderRoutineDaysAction={noopActionResult}
            workoutPlanSources={workoutPlanSources}
            initialAddDayMenuOpen={isAddDayDuplicateOpen}
            initialDuplicateSourceListOpen={isAddDayDuplicateOpen}
            days={[
              { id: "rd-1", dayIndex: 1, title: "Push", isRest: false, exerciseSummary: "3 strength • 1 cardio", notes: null, href: "#", isToday: false, isCompleted: true, isInSession: false, loggedSetCount: 0 },
              { id: "rd-2", dayIndex: 2, title: PREVIEW_DAY_LABEL, isRest: false, exerciseSummary: "2 strength • 1 cardio", notes: "Heavy compound focus with accessory finishers", href: "#", isToday: true, isCompleted: false, isInSession: false, loggedSetCount: 0 },
              { id: "rd-3", dayIndex: 3, title: "Recovery", isRest: true, exerciseSummary: "Recovery and mobility only", notes: null, href: "#", isToday: false, isCompleted: false, isInSession: false, loggedSetCount: 0 },
            ]}
          />
        </ContentRail>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}

function renderViewDayScenario(scenario: MobileFixtureScenario) {
  const isRestFixture = scenario.id === "view-day-rest";
  const isEmptyFixture = scenario.id === "view-day-empty";
  const viewDaySummary = isRestFixture
    ? getRestDayExerciseCountSummaryFromInputs([], true)
    : isEmptyFixture
      ? getRestDayExerciseCountSummaryFromInputs([], false)
      : { strength: 2, cardio: 1, bodyweight: 0, unknown: 0 };
  return (
    <MainTabScreen topNavMode="none" ambientPreset="viewDay">
      <RegressionMarker scenario={scenario} />
      <ScrollScreenWithBottomActions
        floatingHeader={(
          <ScreenHeader
            kind="detail"
            title={isRestFixture ? "Recovery" : isEmptyFixture ? "Travel Reset" : PREVIEW_DAY_LABEL}
            subtitle={PREVIEW_ROUTINE_NAME}
            back={<ScreenHeaderBackButton href="/routines" label="Back to routine" />}
          />
        )}
      >
        <ContentRail>
          <ScreenScaffold recipe="viewDay" className="w-full">
            <div className="px-1 pb-2 text-[13px]">
              <DayTaxonomyHeaderSummary dayName={PREVIEW_DAY_LABEL} summary={viewDaySummary} isRest={isRestFixture} />
            </div>
            {isRestFixture || isEmptyFixture ? (
              <div className="space-y-2.5">
                {isRestFixture ? (
                  <CardEmptyState
                    title="Rest day"
                    body="Use this day for recovery, mobility, or an easy walk."
                  />
                ) : (
                  <CardEmptyState
                    title="No exercises planned"
                    body="Add exercises to this day to start a workout."
                  />
                )}
              </div>
            ) : (
              <RoutineDayExerciseList
                exercises={[...mockViewDayExercises]}
              />
            )}
          </ScreenScaffold>
        </ContentRail>

        <PublishBottomActions>
          <BottomActionDock
            left={<RegressionDayRestToggleDockControl isRest={false} />}
            right={<BottomDockButton type="button" intent="positive">Edit</BottomDockButton>}
          />
        </PublishBottomActions>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}

function renderEditDayScenario(scenario: MobileFixtureScenario) {
  const fixture = scenario.fixture as "default" | "reorder" | "empty" | "edit-exercise" | "add-exercise" | "card-parity";
  const editDayExercises = fixture === "empty"
    ? []
    : [
      {
        id: "edit-1",
        name: "Back Squat",
        summary: REGRESSION_BACK_SQUAT_TARGET,
        iconSrc: "/missing/icon-squat.png",
        orderNumber: 1,
        measurementType: "reps" as const,
        primary_muscle: "Quads",
        equipment: "Barbell",
        movement_pattern: "Squat",
      },
      {
        id: "edit-2",
        name: "Romanian Deadlift",
        summary: formatGoalInlineSummaryText({ sets: 3, reps: 8, weight: 185, weightUnit: "lbs" }),
        iconSrc: "/missing/icon-row.png",
        orderNumber: 2,
        measurementType: "reps" as const,
        primary_muscle: "Hamstrings",
        equipment: "Barbell",
        movement_pattern: "Hinge",
      },
      {
        id: "edit-3",
        name: "Walking Lunge",
        summary: REGRESSION_WALKING_LUNGE_TARGET,
        iconSrc: "/missing/icon-lunge.png",
        orderNumber: 3,
        measurementType: "reps" as const,
        primary_muscle: "Glutes",
        equipment: "Dumbbell",
        movement_pattern: "Lunge",
      },
    ];
  return (
    <AppShell topNavMode="none" className="h-[100dvh]" ambientPreset="editDay">
      <RegressionMarker scenario={scenario} />
      <ScrollScreenWithBottomActions
        floatingHeader={fixture === "edit-exercise" ? null : (
          <ScreenHeader
            kind="detail"
            title={fixture === "empty" ? "Travel Reset" : PREVIEW_DAY_LABEL}
            subtitle={PREVIEW_ROUTINE_NAME}
            back={<ScreenHeaderBackButton href="/routines" label="Back to routine" />}
          />
        )}
      >
        <ContentRail className="flex min-h-0 flex-1 flex-col gap-3 py-1">
          <ScreenScaffold recipe="editDay" className="w-full">
            {fixture === "reorder" ? (
              <BottomDockButton type="button" intent="toggleActive" className="mb-3 w-full">Done</BottomDockButton>
            ) : null}
            <EditDayRegressionSurface
              fixture={fixture}
              exercises={editDayExercises}
            />
          </ScreenScaffold>
        </ContentRail>

        <PublishBottomActions>
            {fixture === "edit-exercise" ? (
              <BottomActionDock
                left={<div />}
                right={<BottomDockButton type="button" intent="positive">Add Exercise</BottomDockButton>}
              />
            ) : (
              <BottomActionDock
                left={<RegressionDayRestToggleDockControl isRest={false} />}
                right={<BottomDockButton type="button" intent="positive">Add Exercise</BottomDockButton>}
              />
            )}
        </PublishBottomActions>
      </ScrollScreenWithBottomActions>
    </AppShell>
  );
}

function renderCreateRoutineScenario(scenario: MobileFixtureScenario) {
  return (
    <RoutineDetailsScreenShell backHref="/routines" title="New routine">
      <RegressionMarker scenario={scenario} />
      <div className="pointer-events-none">
        <NewRoutineDraftForm
          defaults={{
            name: PREVIEW_CREATE_ROUTINE_NAME,
            cycleLengthDays: 5,
            scheduleMode: "weekday_anchored",
            startDate: "2026-04-07",
            startWeekday: "monday",
            timezone: "America/New_York",
            weightUnit: "lbs",
            distanceUnit: "mi",
          }}
        />
      </div>
    </RoutineDetailsScreenShell>
  );
}

function renderEditRoutineScenario(scenario: MobileFixtureScenario) {
  return (
    <RoutineDetailsScreenShell backHref="/routines" title="Edit routine" subtitle={PREVIEW_ROUTINE_NAME}>
      <RegressionMarker scenario={scenario} />
      <div className="pointer-events-none">
        <EditRoutineAutosaveForm
          routineId="routine-1"
          existingStartDate="2026-04-07"
          returnHref="/routines"
          name={PREVIEW_ROUTINE_NAME}
          cycleLengthDays={5}
          scheduleMode="weekday_anchored"
          startDate="2026-04-07"
          startWeekday="monday"
          timezone="America/New_York"
          weightUnit="lbs"
        />
      </div>
    </RoutineDetailsScreenShell>
  );
}

function renderAddExerciseScenario(scenario: MobileFixtureScenario) {
  const isCustomTaxonomyFixture = scenario.id === "add-exercise-custom-taxonomy";

  return (
    <AddExerciseScaffold
      recipe="sessionAddExercise"
      subtitle={formatAddExerciseSubtitle(PREVIEW_DAY_LABEL, PREVIEW_ROUTINE_NAME)}
      backHref="/session/dev-session"
      backLabel="Back to workout"
    >
      <RegressionMarker scenario={scenario} />
      <ExerciseChooserAddFlowForm
        formId="dev-add-exercise-regression-form"
        hiddenFields={{ sessionId: "dev-session" }}
        exercises={[...mockPickerExercises]}
        initialSelectedId={isCustomTaxonomyFixture ? EXERCISE_PICKER_CUSTOM_EXERCISE_ID : MOCK_EXERCISE_IDS.squat}
        initialCustomExerciseDraft={isCustomTaxonomyFixture ? {
          name: "Hip Flexor Stretch",
          primaryMuscle: "Recovery",
          secondaryMuscle: "Core",
          movementPattern: "Stretch",
          equipment: "Bodyweight",
        } : undefined}
        weightUnit="lbs"
        defaultProgressionPlaybookId={null}
        defaultProgressionPlaybookConfig={null}
        exerciseStats={[]}
        customExerciseEnabled
        backHref="/session/dev-session"
        addExerciseAction={noopActionResult}
        successMessage="Exercise added to session."
        errorMessage="Could not add exercise."
      />
    </AddExerciseScaffold>
  );
}

function renderHistorySessionsScenario(scenario: MobileFixtureScenario) {
  const initialViewMode = scenario.fixture === "detailed" ? "detailed" : "compact";
  const sessionHrefOverrides = {
    "history-session-1": "/dev/mobile-regression?scenario=history-detail-progression-expanded",
    "history-session-2": "/dev/mobile-regression?scenario=history-detail-feedback-note",
    "history-session-3": "/dev/mobile-regression?scenario=history-detail-broken-images",
  } satisfies Record<string, string>;

  return (
    <HistoryRouteScaffold mode="overview" activeTab="sessions">
      <RegressionMarker scenario={scenario} />
      <div className="flex min-h-0 flex-1 flex-col gap-3 py-1">
          <HistorySessionsClient
            sessions={[...mockHistorySessions]}
            currentRoutineSessions={[...mockHistorySessions]}
            currentCycleSessions={[...mockHistorySessions]}
            plannedSkippedDayKeys={["2026-04-08"]}
            currentRoutinePlannedSkippedDayKeys={["2026-04-08"]}
            currentCyclePlannedSkippedDayKeys={["2026-04-08"]}
            activeRoutineTitle={mockHistoryWeeklyProgress.primaryRoutineTitle}
            scopeSummary={mockHistoryScopeSummary}
            currentRoutineScopeSummary={{
              ...mockHistoryScopeSummary,
              scopeLabel: mockHistoryWeeklyProgress.primaryRoutineTitle
                ? `Current Routine: ${mockHistoryWeeklyProgress.primaryRoutineTitle}`
                : "Current Routine",
            }}
            currentCycleScopeSummary={{
              ...mockHistoryScopeSummary,
              scopeLabel: "Current Cycle: Apr 6 - Apr 12",
            }}
            weeklyProgress={mockHistoryWeeklyProgress}
            currentRoutineWeeklyProgress={mockHistoryWeeklyProgress}
            currentCycleWeeklyProgress={mockHistoryWeeklyProgress}
            weeklyProgressByWeek={[mockHistoryWeeklyProgress]}
            currentRoutineWeeklyProgressByWeek={[mockHistoryWeeklyProgress]}
            currentCycleWeeklyProgressByWeek={[mockHistoryWeeklyProgress]}
            selectedSessionId="history-session-2"
            initialViewMode={initialViewMode}
            sessionHrefOverrides={sessionHrefOverrides}
          />
      </div>
    </HistoryRouteScaffold>
  );
}

function renderHistoryProgressionScenario(scenario: MobileFixtureScenario) {
  const model = scenario.fixture === "filtered"
    ? mockFilteredProgressionHistoryDisplayModel
    : mockProgressionHistoryDisplayModel;

  return (
    <HistoryRouteScaffold
      mode="overview"
      activeTab="progression"
    >
      <RegressionMarker scenario={scenario} />
      <ProgressionHistorySurface
        {...model}
        overview={(
          <HistoryProgressOverview
            sessions={[...mockHistorySessions]}
            plannedSkippedDayKeys={["2026-04-08"]}
            scopeSummary={mockHistoryScopeSummary}
            weeklyProgress={mockHistoryWeeklyProgress}
            activeRoutineTitle={mockHistoryWeeklyProgress.primaryRoutineTitle}
            calendarNow="2026-04-10T12:00:00.000Z"
            workoutsHref="/dev/mobile-regression?scenario=history-sessions-compact"
          />
        )}
      />
    </HistoryRouteScaffold>
  );
}

function renderHistoryExercisesScenario(scenario: MobileFixtureScenario) {
  const initialViewMode = scenario.fixture === "detailed" ? "detailed" : "compact";
  const rows = scenario.id === "history-exercises-cardio-taxonomy"
    ? [mockHistoryExerciseRows[0]]
    : scenario.id === "history-exercises-media-fallback"
      ? [mockHistoryExerciseRows[1]]
      : [...mockHistoryExerciseRows];

  return (
    <HistoryRouteScaffold mode="overview" activeTab="exercises">
      <RegressionMarker scenario={scenario} />
      <ExerciseBrowserClient initialRows={rows} inlineHeaderControls initialViewMode={initialViewMode} />
    </HistoryRouteScaffold>
  );
}

function renderHistoryDetailScenario(scenario: MobileFixtureScenario) {
  const historySession = scenario.fixture === "progression-expanded"
    ? mockHistorySessions[0]
    : scenario.fixture === "feedback-note"
      ? mockHistorySessions[1]
      : scenario.fixture === "broken-images"
        ? mockHistorySessions[2]
        : mockHistorySessions[1];
  const initialExpandedExerciseId = scenario.fixture === "progression-expanded"
    ? "audit-1"
    : scenario.fixture === "feedback-note"
      ? "audit-2"
    : scenario.fixture === "long-metrics"
      ? "audit-3"
      : null;
  const exercises = scenario.fixture === "long-metrics"
    ? mockHistoryDetailLongMetricExercises
    : mockHistoryDetailExercises;
  const exerciseNameMap: Record<string, string> = scenario.fixture === "long-metrics"
    ? {
        [MOCK_EXERCISE_IDS.pullup]: "Weighted Pull-Up",
        [MOCK_EXERCISE_IDS.row]: "Chest-Supported Row",
      }
    : {
        [MOCK_EXERCISE_IDS.squat]: "Back Squat",
        [MOCK_EXERCISE_IDS.walk]: "Incline Walk",
      };

  return (
    <AppShell className="gap-4" topNavMode="none" ambientPreset="history">
      <RegressionMarker scenario={scenario} />
      <ScrollScreenWithBottomActions
        floatingHeader={<div id="history-log-floating-header" />}
        className="flex flex-col gap-3"
      >
        <ContentRail>
          <ScreenScaffold className="space-y-2">
            <HistoryLogPageClient
              logId={historySession.id}
              initialDayName={historySession.dayTitle ?? null}
              initialNotes={scenario.fixture === "feedback-note" ? null : "Broken media fixtures should preserve spacing and not collapse summary rows."}
              unitLabel="lbs"
              exerciseNameMap={exerciseNameMap}
              sessionSummary={historySession}
              recapArtifact={{
                id: `recap:${historySession.id}`,
                sessionId: historySession.id,
                title: `${historySession.routineTitle} | ${historySession.dayTitle ?? "Workout"} recap`,
                completedAt: historySession.startedAt,
                metrics: [
                  { label: "Exercises", value: String(historySession.exerciseCount) },
                  { label: "Sets", value: String(historySession.setCount) },
                  { label: "Duration", value: `${Math.floor(historySession.durationSec / 60)}m` },
                ],
                topEfforts: historySession.topSet ? [{ exerciseName: historySession.topSet.exerciseName, value: historySession.topSet.display }] : [],
                prMoments: historySession.topSet && historySession.prCounts.total > 0 ? [historySession.topSet.exerciseName] : [],
                shareText: `${historySession.routineTitle} | ${historySession.dayTitle ?? "Workout"} recap\nExercises: ${historySession.exerciseCount} | Sets: ${historySession.setCount} | Duration: ${Math.floor(historySession.durationSec / 60)}m`,
              }}
              backHref="/history?tab=sessions"
              exercises={[...exercises]}
              initialExpandedExerciseId={initialExpandedExerciseId}
            />
          </ScreenScaffold>
        </ContentRail>
      </ScrollScreenWithBottomActions>
    </AppShell>
  );
}

function renderSettingsScenario(scenario: MobileFixtureScenario) {
  return (
    <MainTabScreen topNavMode="none" ambientPreset="today">
      <RegressionMarker scenario={scenario} />
      <ScrollScreenWithBottomActions
        floatingHeader={<SettingsFloatingHeader />}
      >
        <ContentRail className={appTokens.settingsContentRail}>
          <div className="space-y-3">
            <SettingsScreenStateProvider initialExpandedSection={scenario.fixture === "data-export" ? "data" : scenario.fixture === "units" ? "units" : null}>
              <div className="pointer-events-none">
                <SettingsSectionsClient
                  userKind="human"
                  userNumber={null}
                  canAccessQaVisibilitySetting={false}
                  showQaLlelData={false}
                  initialExportDateFrom="2026-05-01"
                  initialExportDateTo="2026-05-09"
                  proAccess={{
                    schemaReady: true,
                    accessState: "free",
                    accessLabel: "Free",
                    accessSource: null,
                    offerMode: "founding",
                    offerLabel: "Monthly Pro",
                    checkoutConfigured: false,
                    customerPortalAvailable: false,
                    grantedAt: null,
                    renewsAt: null,
                    cancellationScheduledFor: null,
                    lastPurchaseStatus: null,
                    supportNote: "Stripe configuration has not been added yet, so upgrade checkout is not ready on this surface.",
                  }}
                  billingNotice={null}
                  // Fixture only: a chosen (not new-account) zone keeps the device preset off. No unitsAction here: this
                  // route is a server component, and an inline function cannot cross into the client component (React
                  // throws "Functions cannot be passed directly to Client Components" and the settings scenarios render the
                  // error boundary). The wrapper below is pointer-events-none, so the default action never runs.
                  units={{ weightUnit: "lbs", distanceUnit: "mi", timeZone: "America/Chicago" }}
                />
              </div>
            </SettingsScreenStateProvider>
          </div>
        </ContentRail>

        <div className="pointer-events-none">
          <PublishBottomActions>
            <BottomActionSingle>
              <button
                type="button"
                className={getAppButtonClassName({ variant: "primary", fullWidth: true })}
              >
                Export
              </button>
            </BottomActionSingle>
          </PublishBottomActions>
        </div>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}

function getRegressionExerciseDetailFixture(scenario: MobileFixtureScenario) {
  if (scenario.id === "exercise-detail-cardio" || scenario.id === "exercise-detail-long-scroll") {
    const isLongScrollFixture = scenario.id === "exercise-detail-long-scroll";
    return {
      exercise: {
        id: MOCK_EXERCISE_IDS.walk,
        name: isLongScrollFixture ? "Incline Walk With Long-Scroll Bottom Reach Audit" : "Incline Walk",
        primary_muscle: "Cardio",
        equipment: "Treadmill",
        movement_pattern: "Gait",
        image_howto_path: "/missing/howto-walk.png",
        image_icon_path: "/missing/icon-walk.png",
        slug: "incline-walk",
        how_to_short: isLongScrollFixture
          ? longExerciseInfoHowTo
          : "Keep posture tall, let the incline drive the effort, and settle into a repeatable pace.",
      },
      stats: {
        kind: "cardio" as const,
        presentationKind: "cardio" as const,
        recent: {
          lastPerformedAt: "2026-04-09T13:00:00.000Z",
          lastSummary: "24m | 1.85 mi | 12:58/mi",
          lastDurationSeconds: 1440,
          lastDistance: 1.85,
          lastCalories: 286,
          lastPaceSecondsPerUnit: 778,
          lastDistanceUnit: "mi" as const,
        },
        totals: {
          sessions: 14,
          sets: 14,
          durationSeconds: 18640,
          distance: 21.7,
          calories: 3120,
        },
        bests: {
          bestSetSummary: "31m | 2.35 mi | 13:11/mi",
          bestDurationSeconds: 1860,
          bestDistance: 2.35,
          bestPace: 791,
          bestDistanceUnit: "mi" as const,
          bestCalories: 364,
        },
        prLabel: "",
        prCount: 0,
        quickMetrics: [
          { label: "Last", value: "Wed, Apr 9", timeframe: "24m | 1.85 mi | 12:58/mi" },
          { label: "Best", value: "31m | 2.35 mi | 13:11/mi" },
          { label: "PRs", value: "0", timeframe: "Pace tracking live" },
          { label: "Sessions", value: "14", timeframe: "14 sets logged" },
        ],
        performanceMetrics: [
          { label: "Best Pace", value: "12:58/mi" },
          { label: "Longest Distance", value: "2.35 mi" },
          { label: "Longest Time", value: "31m" },
        ],
        progress: {
          metrics: [
            { label: "Vs Previous", value: "+0.20 mi" },
            { label: "30D Frequency", value: "5 sessions", timeframe: "last 30 days" },
          ],
          performances: [
            { label: "Wed, Apr 9", value: "24m | 1.85 mi | 12:58/mi", context: "1 set" },
            { label: "Mon, Apr 7", value: "22m | 1.65 mi | 13:20/mi", context: "1 set" },
            { label: "Thu, Apr 3", value: "31m | 2.35 mi | 13:11/mi", context: "1 set" },
          ],
        },
      },
    };
  }

  if (scenario.id === "exercise-detail-bodyweight") {
    return {
      exercise: {
        id: MOCK_EXERCISE_IDS.pullup,
        name: "Pull-Up",
        primary_muscle: "Back",
        secondary_muscles: ["biceps", "forearms"],
        equipment: "Pull-Up Bar",
        movement_pattern: "Vertical Pull",
        image_howto_path: "/missing/howto-pullup.png",
        image_icon_path: "/missing/icon-pullup.png",
        slug: "pull-up",
        how_to_short: "Start from a dead hang, keep the ribs tucked, and drive the elbows down before the chin clears the bar.",
      },
      stats: {
        kind: "strength" as const,
        presentationKind: "bodyweight" as const,
        recent: {
          lastPerformedAt: "2026-04-08T13:00:00.000Z",
          lastSummary: "9 reps",
        },
        totals: {
          sessions: 12,
          sets: 36,
          reps: 248,
        },
        bests: {
          bestBodyweightReps: 12,
          bestWeight: 25,
          bestRepsAtBestWeight: 5,
          bestSetSummary: "12 reps",
        },
        prLabel: "Rep PR",
        prCount: 1,
        quickMetrics: [
          { label: "Last", value: "Tue, Apr 8", timeframe: "9 reps" },
          { label: "Best Set", value: "12 reps" },
          { label: "PRs", value: "1", timeframe: "Rep PR" },
          { label: "Sessions", value: "12", timeframe: "36 sets logged" },
        ],
        performanceMetrics: [
          { label: "Best Reps", value: "12 reps" },
          { label: "Added Load", value: "25 lbs" },
        ],
        progress: {
          metrics: [
            { label: "Vs Previous", value: "+1 rep" },
            { label: "30D Frequency", value: "5 sessions", timeframe: "last 30 days" },
          ],
          performances: [
            { label: "Tue, Apr 8", value: "9 reps", context: "4 sets" },
            { label: "Sat, Apr 5", value: "8 reps", context: "4 sets" },
            { label: "Tue, Apr 1", value: "12 reps", context: "5 sets" },
          ],
        },
      },
    };
  }

  if (scenario.id === "exercise-detail-weighted-strength" || scenario.id === "exercise-detail-weighted-strength-long-target") {
    const isLongTargetStressScenario = scenario.id === "exercise-detail-weighted-strength-long-target";

    return {
      exercise: {
        id: MOCK_EXERCISE_IDS.bench,
        name: "Dumbbell Bench Press",
        primary_muscle: "Chest",
        secondary_muscles: ["front delts", "triceps"],
        equipment: "Dumbbell",
        movement_pattern: "Horizontal Push",
        image_howto_path: "/missing/howto-bench.png",
        image_icon_path: "/missing/icon-bench.png",
        slug: "dumbbell-bench-press",
        how_to_short: "Set the shoulder blades, keep the forearms stacked, and press both dumbbells through the same bar path every rep.",
      },
      stats: {
        kind: "strength" as const,
        presentationKind: "strength" as const,
        recent: {
          lastPerformedAt: "2026-06-08T13:00:00.000Z",
          lastSummary: "225 lbs x 5",
        },
        totals: {
          sessions: 22,
          sets: 66,
          reps: 318,
        },
        bests: {
          bestWeight: 245,
          bestRepsAtBestWeight: 4,
          bestSetSummary: "245 lbs x 4",
        },
        prLabel: "Load PR",
        prCount: 3,
        quickMetrics: [
          { label: "Last", value: "Sun, Jun 8", timeframe: "225 lbs x 5" },
          { label: "Best Set", value: "245 lbs x 4" },
          { label: "PRs", value: "3", timeframe: "Load PRs" },
          { label: "Sessions", value: "22", timeframe: "66 sets logged" },
        ],
        surfaceMetrics: [
          { label: "Sessions", value: "22" },
          { label: "Sets", value: "66" },
          { label: "Last", value: "5 reps | 225 lbs" },
          { label: "Best", value: "4 reps | 245 lbs" },
        ],
        performanceMetrics: [
          { label: "Best Weight", value: "245 lbs" },
          { label: "Best Reps", value: "11 reps" },
          { label: "Top Set", value: "245 lbs x 4" },
          { label: "Max Estimate", value: "278 lbs" },
        ],
        progress: {
          metrics: [
            { label: "Vs Previous", value: "+1 rep" },
            { label: "30D", value: "6 sessions" },
            { label: "Last", value: "5 reps | 225 lbs" },
            { label: "Best", value: "11 reps | 225 lbs" },
          ],
          reviewSections: [
            { title: "Progress", items: ["Matched target load.", "1 Rep PR landed this week."] },
            { title: "PR History", items: ["Rep PR | 225 lbs | Jun 8", "Load PR | 245 lbs | May 17"] },
          ],
          performances: [
            { label: "Jun 8", value: "225 lbs x 5", context: "3 sets" },
            { label: "Jun 4", value: "225 lbs x 4", context: "3 sets" },
            { label: "May 29", value: "245 lbs x 4", context: "4 sets" },
          ],
        },
        progression: {
          eventCount: 3,
          promotionCount: 1,
          deloadCount: 0,
          manualChangeCount: 1,
          revertCount: 0,
          lockInCount: 1,
          linkedSessionCount: 2,
          distinctExerciseCount: 1,
          firstChangeAt: "2026-05-14T11:00:00.000Z",
          latestChangeAt: "2026-06-08T13:00:00.000Z",
          lastPromotionAt: "2026-06-08T13:00:00.000Z",
          firstTargetLabel: isLongTargetStressScenario ? "4 reps | 225 lbs | 2 sec pause" : "4 reps | 225 lbs",
          currentTargetLabel: isLongTargetStressScenario ? "5 reps | 225 lbs | 2 sec pause" : "5 reps | 225 lbs",
          latestChangeSummary: isLongTargetStressScenario
            ? "Reps increased | 4 reps | 225 lbs | 2 sec pause -> 5 reps | 225 lbs | 2 sec pause"
            : "Reps increased | 4 reps | 225 lbs -> 5 reps | 225 lbs",
          latestEventLabel: "Promotion applied",
          timelineSummary: isLongTargetStressScenario
            ? "4 reps | 225 lbs | 2 sec pause -> 5 reps | 225 lbs | 2 sec pause"
            : "4 reps | 225 lbs -> 5 reps | 225 lbs",
          recentWindowDays: 30,
          recentEventCount: 2,
          recentPromotionCount: 1,
          recentDeloadCount: 0,
          recentManualChangeCount: 1,
          recentActivitySummary: isLongTargetStressScenario
            ? "2 updates | 1 promotion | 1 manual pause-target change"
            : "2 updates | 1 promotion | 1 manual change",
          recentFocusSummary: "1 promotion led recent changes",
          chartSections: [
            {
              id: "progression-activity",
              title: "Progression Activity",
              description: "How progression changes stacked across the current week.",
              emptyTitle: "No progression activity yet.",
              emptyCaption: "Applied changes will start the timeline once the first progression event lands.",
              bars: [
                {
                  id: "2026-05-28",
                  label: "May 28",
                  value: 1,
                  valueLabel: "1 event",
                  detail: "1 change landed.",
                },
                {
                  id: "2026-06-08",
                  label: "Jun 8",
                  value: 1,
                  valueLabel: "1 event",
                  detail: "1 change landed.",
                },
              ],
            },
            {
              id: "progression-event-mix",
              title: "Change Mix",
              description: "Which change types are driving the visible progression slice.",
              emptyTitle: "No change mix yet.",
              emptyCaption: "The mix appears after the first progression event is recorded.",
              bars: [
                {
                  id: "promotion_applied",
                  label: "Promotion",
                  value: 1,
                  valueLabel: "1 event",
                  detail: null,
                },
                {
                  id: "manual_target_change",
                  label: "Manual change",
                  value: 1,
                  valueLabel: "1 event",
                  detail: null,
                },
              ],
            },
            {
              id: "progression-hotspots",
              title: "Promotion Hotspots",
              description: "Exercises with the most promotions in the visible progression slice.",
              emptyTitle: "No promotion hotspots yet.",
              emptyCaption: "Promotion hotspots appear after the first applied promotion lands.",
              bars: [
                {
                  id: "dumbbell-bench-press",
                  label: "Dumbbell Bench Press",
                  value: 1,
                  valueLabel: "1 promotion",
                  detail: null,
                },
              ],
            },
          ],
          lifelineItems: [
            isLongTargetStressScenario
              ? "Latest: Reps increased | 4 reps | 225 lbs | 2 sec pause -> 5 reps | 225 lbs | 2 sec pause"
              : "Latest: Reps increased | 4 reps | 225 lbs -> 5 reps | 225 lbs",
            isLongTargetStressScenario
              ? "Target Path: 4 reps | 225 lbs | 2 sec pause -> 5 reps | 225 lbs | 2 sec pause"
              : "Target Path: 4 reps | 225 lbs -> 5 reps | 225 lbs",
            isLongTargetStressScenario
              ? "Recent activity: 2 updates | 1 promotion | 1 manual pause-target change"
              : "Recent activity: 2 updates | 1 promotion | 1 manual change",
          ],
          activityDays: [
            {
              id: "2026-06-08",
              label: "Jun 8",
              detail: "1 change landed.",
              valueLabel: "1 event",
              eventCount: 1,
              promotionCount: 1,
              deloadCount: 0,
              manualChangeCount: 0,
              revertCount: 0,
              items: [isLongTargetStressScenario
                ? "Promotion applied | Reps increased | 4 reps | 225 lbs | 2 sec pause -> 5 reps | 225 lbs | 2 sec pause"
                : "Promotion applied | Reps increased | 4 reps | 225 lbs -> 5 reps | 225 lbs"],
            },
            {
              id: "2026-05-28",
              label: "May 28",
              detail: "1 change landed.",
              valueLabel: "1 event",
              eventCount: 1,
              promotionCount: 0,
              deloadCount: 0,
              manualChangeCount: 1,
              revertCount: 0,
              items: [isLongTargetStressScenario
                ? "Manual goal change | Pause goal adjusted | 4 reps | 225 lbs | 1 sec pause -> 4 reps | 225 lbs | 2 sec pause"
                : "Manual goal change | Load adjusted | 4 reps | 220 lbs -> 4 reps | 225 lbs"],
            },
          ],
        },
      },
    };
  }

  return {
    exercise: {
      id: MOCK_EXERCISE_IDS.squat,
      name: "Back Squat",
      primary_muscle: "Quads",
      secondary_muscles: ["glutes", "hamstrings", "core"],
      equipment: "Barbell",
      movement_pattern: "Squat",
      image_howto_path: "/missing/howto-squat.png",
      image_icon_path: "/missing/icon-squat.png",
      slug: "back-squat",
      how_to_short: "Brace hard, stay rooted through the whole foot, and drive the bar straight up through the mid-foot.",
    },
    stats: {
      kind: "strength" as const,
      presentationKind: "strength" as const,
      recent: {
        lastPerformedAt: "2026-04-09T13:00:00.000Z",
        lastSummary: "225 lbs x 5",
      },
      totals: {
        sessions: 14,
        sets: 42,
        reps: 168,
      },
      bests: {
        bestWeight: 275,
        bestRepsAtBestWeight: 3,
        bestSetSummary: "275 lbs x 3",
      },
      prLabel: "Load PR",
      prCount: 1,
      // Renders the "Current State" strip card (DetailSectionItems inside the overview strip).
      progressionDerived: {
        signalLabel: "Ready to promote",
        methodLabel: "Auto | Session | Set",
        currentTargetLabel: "4 sets x 5 reps | 225 lbs",
        nextTargetLabel: "4 sets x 5 reps | 230 lbs",
        reason: "Hit every target rep for the last two sessions, so the next session adds 5 lbs.",
        historySessionCount: 14,
        historySetCount: 42,
      },
      quickMetrics: [
          { label: "Last", value: "Wed, Apr 9", timeframe: "225 lbs x 5" },
          { label: "Best Set", value: "275 lbs x 3" },
        { label: "PRs", value: "1", timeframe: "Load PR" },
        { label: "Sessions", value: "14", timeframe: "42 sets logged" },
      ],
      performanceMetrics: [
          { label: "Best Weight", value: "275 lbs" },
          { label: "Best Reps", value: "10 reps" },
          { label: "Top Set", value: "275 lbs x 3" },
          { label: "Max Estimate", value: "303 lbs" },
      ],
      progress: {
        metrics: [
          { label: "Vs Previous", value: "+10 lbs" },
          { label: "30D Frequency", value: "6 sessions", timeframe: "last 30 days" },
        ],
        performances: [
          { label: "Wed, Apr 9", value: "225 lbs x 5", context: "4 sets" },
          { label: "Mon, Apr 7", value: "220 lbs x 5", context: "4 sets" },
          { label: "Thu, Apr 3", value: "275 lbs x 3", context: "5 sets" },
        ],
      },
    },
  };
}

function renderExerciseDetailScenario(scenario: MobileFixtureScenario) {
  const fixture = getRegressionExerciseDetailFixture(scenario);

  return (
    <>
      <RegressionMarker scenario={scenario} />
      <RegressionExerciseInfoSheet
        scenarioId={scenario.id}
        scrollToBottom={scenario.captureScrollPosition === "bottom"}
        exercise={fixture.exercise}
        stats={fixture.stats}
      />
    </>
  );
}

function renderScenario(scenario: MobileFixtureScenario) {
  traceMobileRegression("render", {
    scenarioId: scenario.id,
    resolvedScreen: scenario.screen,
    resolvedFixture: scenario.fixture,
    componentChosen: getRegressionRenderBoundary(scenario.route),
    firstRenderBoundaryEntered: getRegressionRenderBoundary(scenario.route),
  });

  switch (scenario.route) {
    case "today":
      return renderTodayScenario(scenario);
    case "session":
      return renderSessionScenario(scenario);
    case "routines":
      return renderRoutinesScenario(scenario);
    case "viewDay":
      return renderViewDayScenario(scenario);
    case "editDay":
      return renderEditDayScenario(scenario);
    case "createRoutine":
      return renderCreateRoutineScenario(scenario);
    case "editRoutine":
      return renderEditRoutineScenario(scenario);
    case "addExercise":
      return renderAddExerciseScenario(scenario);
    case "historySessions":
      return renderHistorySessionsScenario(scenario);
    case "historyProgression":
      return renderHistoryProgressionScenario(scenario);
    case "historyExercises":
      return renderHistoryExercisesScenario(scenario);
    case "historyDetail":
      return renderHistoryDetailScenario(scenario);
    case "settings":
      return renderSettingsScenario(scenario);
    case "exerciseDetail":
      return renderExerciseDetailScenario(scenario);
    default:
      notFound();
  }
}

export default function DevMobileRegressionPage({
  allowProductionPreview = false,
  searchParams,
}: {
  allowProductionPreview?: boolean;
  searchParams?: {
    scenario?: string;
    screen?: string;
    fixture?: string;
  };
}) {
  if (process.env.NODE_ENV === "production" && !allowProductionPreview) {
    notFound();
  }

  const scenario = resolveMobileRegressionScenario({
    scenario: searchParams?.scenario,
    screen: searchParams?.screen,
    fixture: searchParams?.fixture,
  });

  if (!searchParams?.scenario && !searchParams?.screen && !searchParams?.fixture) {
    return <RegressionIndex />;
  }

  if (!scenario) {
    traceMobileRegression("resolve-miss", {
      requestedScenario: searchParams?.scenario ?? null,
      requestedScreen: searchParams?.screen ?? null,
      requestedFixture: searchParams?.fixture ?? null,
    });
    notFound();
  }

  traceMobileRegression("resolve", {
    requestedScenario: searchParams?.scenario ?? null,
    requestedScreen: searchParams?.screen ?? null,
    requestedFixture: searchParams?.fixture ?? null,
    resolvedScenario: scenario.id,
    resolvedScreen: scenario.screen,
    resolvedFixture: scenario.fixture,
    componentChosen: getRegressionRenderBoundary(scenario.route),
  });

  return (
    <>
      <RegressionBodyFlag />
      {renderScenario(scenario)}
    </>
  );
}

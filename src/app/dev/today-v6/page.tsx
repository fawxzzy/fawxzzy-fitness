import type { Metadata } from "next";
import { TodayFloatingHeaderSlot } from "@/app/today/TodayFloatingHeaderSlot";
import { TodayDayPicker, type TodayWeekData } from "@/app/today/TodayDayPicker";
import { OfflineSyncBadge } from "@/components/OfflineSyncBadge";
import { AppMenuPreview } from "@/components/AppMenu";
import { ContentRail } from "@/components/layout/ContentRail";
import { ScrollScreenWithBottomActions } from "@/components/layout/ScrollScreenWithBottomActions";
import { MainTabScreen } from "@/components/ui/app/MainTabScreen";
import { assertDevPageAvailable } from "@/lib/dev-route-guard-page";
import { EMPTY_TODAY_WEEK_PREFS } from "@/lib/today-week-prefs";

// Fixture route for Today v6 (emulation harness states `dev:today-v6-*`). It renders the REAL TodayDayPicker with fixed
// dates and in-repo data: no sign-in, no server call, no database. `?state=` picks the moment:
//   normal      a training day, nothing missed                 missed      Tuesday's pull day was not done
//   resume      a workout is in progress                        rest        a rest day (Take it easy)
//   first-time  no finished workout yet (the tip shows)
// In production /dev answers 404 (proxy and this guard).
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

type FixtureState = "normal" | "missed" | "resume" | "rest" | "first-time";
const STATES: readonly FixtureState[] = ["normal", "missed", "resume", "rest", "first-time"];

// 2026-12-31 is a Thursday. The routine repeats push, pull, rest, so Monday the 28th is day 1.
const THURSDAY = "2026-12-31";
const WEDNESDAY = "2026-12-30";
const DAY_BY_DATE: Record<string, number | null> = {
  "2026-12-22": 1,
  "2026-12-23": 2,
  "2026-12-24": 3,
  "2026-12-25": 1,
  "2026-12-26": 2,
  "2026-12-27": 3,
  "2026-12-28": 1,
  "2026-12-29": 2,
  "2026-12-30": 3,
  "2026-12-31": 1,
  "2027-01-01": 2,
  "2027-01-02": 3,
  "2027-01-03": 1,
};

function exercise(id: string, name: string, slug: string, muscle: string, sets: number, reps: number, pattern: string) {
  return {
    id,
    exerciseId: `dev-ex-${id}`,
    name,
    targets: `${sets} sets • ${reps} reps`,
    targetSetsMin: sets,
    targetSetsMax: sets,
    primary_muscle: muscle,
    equipment: null,
    movement_pattern: pattern,
    measurement_type: "reps" as const,
    image_howto_path: null,
    image_icon_path: null,
    slug,
    how_to_short: null,
    lastLine: "Last: 8 × 135 lb",
  };
}

const DAYS = [
  {
    id: "dev-day-1",
    dayIndex: 1,
    name: "Push",
    isRest: false,
    state: "runnable" as const,
    invalidExerciseCount: 0,
    exercises: [
      exercise("p1", "Bench Press", "bench-press", "Chest", 4, 8, "Horizontal Push"),
      exercise("p2", "Overhead Press", "overhead-press", "Shoulders", 3, 8, "Vertical Push"),
      exercise("p3", "Incline Dumbbell Press", "incline-dumbbell-press", "Chest", 3, 10, "Horizontal Push"),
      exercise("p4", "Triceps Pushdown", "triceps-pushdown", "Triceps", 3, 12, "Extension"),
    ],
  },
  {
    id: "dev-day-2",
    dayIndex: 2,
    name: "Pull",
    isRest: false,
    state: "runnable" as const,
    invalidExerciseCount: 0,
    exercises: [
      exercise("q1", "Barbell Row", "barbell-row", "Lats", 4, 8, "Horizontal Pull"),
      exercise("q2", "Lat Pulldown", "lat-pulldown", "Lats", 3, 10, "Vertical Pull"),
      exercise("q3", "Dumbbell Curl", "dumbbell-curl", "Biceps", 3, 12, "Flexion"),
    ],
  },
  { id: "dev-day-3", dayIndex: 3, name: "Rest", isRest: true, state: "rest" as const, invalidExerciseCount: 0, exercises: [] },
];

export default async function DevTodayV6Page(props: { searchParams?: Promise<{ state?: string }> }) {
  await assertDevPageAvailable();
  const requested = (await props.searchParams)?.state;
  const state: FixtureState = STATES.includes(requested as FixtureState) ? (requested as FixtureState) : "normal";

  const todayDate = state === "rest" ? WEDNESDAY : THURSDAY;
  const currentDayIndex = state === "rest" ? 3 : 1;
  const doneDates = state === "missed" || state === "first-time" ? ["2026-12-28"] : ["2026-12-28", "2026-12-29"];
  const week: TodayWeekData = {
    routineId: "dev-routine",
    dayIndexByDate: DAY_BY_DATE,
    // The first-time fixture has the strip and a missed day too; its tip only depends on having no finished workout.
    doneDates: state === "first-time" ? ["2026-12-29", "2026-12-28"] : doneDates,
    routineStartDate: "2026-12-01",
    scheduleMode: "weekday_anchored",
    initialPrefs: EMPTY_TODAY_WEEK_PREFS,
    showFirstTimeTip: state === "first-time",
  };

  return (
    <MainTabScreen topNavMode="none" ambientPreset="today">
      <div hidden data-today-v6-fixture={state} />
      <AppMenuPreview pathname="/today" />
      <ScrollScreenWithBottomActions floatingHeader={<TodayFloatingHeaderSlot />}>
        <ContentRail className="space-y-3">
          <TodayDayPicker
            days={DAYS}
            currentDayIndex={currentDayIndex}
            completedDayIndexes={state === "rest" ? [1, 2] : []}
            inProgressSessionId={state === "resume" ? "dev-session" : null}
            inSessionDayIndex={state === "resume" ? 1 : null}
            loggedSetCountsByDayIndex={state === "resume" ? { 1: 3 } : {}}
            routineName="Atlas Routine"
            startDate="2026-12-01"
            floatingHeaderSlotId="today-floating-header-slot"
            headerStatus={<OfflineSyncBadge userId="dev-fixture-user" variant="header" />}
            todayDate={todayDate}
            week={week}
          />
        </ContentRail>
      </ScrollScreenWithBottomActions>
    </MainTabScreen>
  );
}

import type { Metadata } from "next";
import { DoneHistoryFixtureClient } from "./DoneHistoryFixtureClient";
import { assertDevPageAvailable } from "@/lib/dev-route-guard-page";
import { buildHistoryOverviewV6, type OverviewSession } from "@/lib/history-overview-v6";

// Fixture route for the v6 Done screen and History overview (emulation harness states `dev:done-*` and `dev:history-v6`).
// It renders the REAL SessionDoneScreen, HistoryOverviewV6 and HistorySessionCard from fixed in-repo data: no sign-in, no
// server call, no database. `?screen=done` (review or saved via `&mode=saved`), `?screen=history`, or `?screen=delete` (the real delete-workout menu with Undo and a mocked delete). In production /dev answers 404.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

// Wednesday 2027-01-06, so the current week starts Monday 2027-01-04.
const NOW = "2027-01-06T15:00:00.000Z";

function session(id: string, performedAt: string, exercises: OverviewSession["exercises"]): OverviewSession {
  return { id, performedAt, exercises };
}

function lift(exerciseId: string, name: string, muscle: string, secondary: string[], weight: number, reps: number, count: number) {
  return {
    exerciseId,
    name,
    muscle: { primary_muscle: muscle, secondary_muscles: secondary },
    sets: Array.from({ length: count }, () => ({ weight, reps })),
  };
}

function buildFixtureSessions(): OverviewSession[] {
  const out: OverviewSession[] = [];
  // Eight weeks back: three workouts a week, weights creeping up so recent bests and the streak show.
  for (let week = 0; week < 8; week += 1) {
    const monday = Date.parse("2027-01-04T15:00:00.000Z") - week * 7 * 86_400_000;
    const bump = (7 - week) * 5;
    const days = week === 0 ? 2 : 3;
    for (let day = 0; day < days; day += 1) {
      const at = new Date(monday + day * 86_400_000).toISOString();
      out.push(
        session(`fx-${week}-${day}`, at, [
          lift("bench", "Bench Press", "Chest", ["Triceps", "Shoulders"], 135 + bump, 8, 4),
          lift("row", "Barbell Row", "Back", ["Biceps"], 115 + bump, 10, 3),
          lift("squat", "Back Squat", "Quads", ["Glutes", "Hamstrings"], 185 + bump, 5, 3),
        ]),
      );
    }
  }
  return out;
}

export default async function DevDoneHistoryV6Page(props: { searchParams?: Promise<{ screen?: string; mode?: string }> }) {
  await assertDevPageAvailable();
  const params = await props.searchParams;
  const screen = params?.screen === "history" ? "history" : params?.screen === "delete" ? "delete" : "done";
  const mode = params?.mode === "saved" ? "saved" : "review";
  const overview = buildHistoryOverviewV6({ sessions: buildFixtureSessions(), now: NOW, timeZone: "America/New_York" });
  return <DoneHistoryFixtureClient screen={screen} mode={mode} overview={overview} />;
}

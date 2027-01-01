"use client";

import { useState, useSyncExternalStore } from "react";
import type { SessionSummary } from "@/app/history/session-summary";
import { HistoryOverviewV6 } from "@/components/history/HistoryOverviewV6";
import { HistorySessionCard } from "@/components/history/HistorySessionCard";
import { HistorySessionDeleteMenu } from "@/components/history/HistorySessionDeleteMenu";
import { SessionDoneScreen } from "@/components/session/SessionDoneScreen";
import { RiseIn } from "@/components/ui/RiseIn";
import { pendingWorkoutDeletes } from "@/lib/pending-workout-deletes";
import { inferProgressionStepPolicy } from "@/lib/progression-step-policy";
import type { HistoryOverviewV6 as HistoryOverviewData } from "@/lib/history-overview-v6";
import type { DoneExercise, DoneScreenContext } from "@/lib/session-done-screen";

const STEP = inferProgressionStepPolicy({ measurementType: "reps", equipment: "Barbell", movementPattern: "Push", weightUnit: "lbs", targetWeight: 165 });

const EXERCISES: DoneExercise[] = [
  {
    sessionExerciseId: "se-1",
    exerciseId: "bench",
    routineDayExerciseId: "rde-1",
    name: "Bench Press",
    isSkipped: false,
    muscle: { primary_muscle: "Chest", secondary_muscles: ["Triceps", "Shoulders"] },
    sets: [{ weight: 165, reps: 10 }, { weight: 165, reps: 10 }, { weight: 165, reps: 10 }],
    planWeight: 165,
    plannedSets: 3,
    goalReps: 10,
    step: STEP,
  },
  {
    sessionExerciseId: "se-2",
    exerciseId: "press",
    routineDayExerciseId: "rde-2",
    name: "Overhead Press",
    isSkipped: false,
    muscle: { primary_muscle: "Shoulders", secondary_muscles: ["Triceps"] },
    sets: [{ weight: 95, reps: 8 }, { weight: 95, reps: 7 }, { weight: 95, reps: 6 }],
    planWeight: 95,
    plannedSets: 3,
    goalReps: 8,
    step: STEP,
  },
];

const CONTEXT: DoneScreenContext = { previousVolume: 9200, priorBests: { bench: 200, press: 120 }, note: null };

const COMPACT_SESSION: SessionSummary = {
  id: "fx-session",
  routineTitle: "Atlas Routine",
  dayTitle: "Push",
  startedAt: "2027-01-05T15:00:00.000Z",
  durationSec: 3120,
  exerciseCount: 5,
  setCount: 15,
  totalVolume: 8420,
  volumeUnit: "lbs",
  completionRate: 0.86,
  prCounts: { reps: 0, weight: 0, total: 0 },
  prLabel: "",
} as unknown as SessionSummary;

const DELETE_FIXTURE_IDS = ["fx-del-1", "fx-del-2", "fx-del-3"] as const;

// Delete workout with Undo (v6 PR 11): the REAL HistorySessionDeleteMenu and pending store, with a mocked delete (no server,
// no writes). The list hides a workout at once, like HistorySessionsClient does, and Undo brings it back.
function DeleteWorkoutFixture() {
  const hidden = useSyncExternalStore(pendingWorkoutDeletes.subscribe, pendingWorkoutDeletes.getSnapshot, pendingWorkoutDeletes.getSnapshot);
  const visible = DELETE_FIXTURE_IDS.filter((id) => !hidden.has(id));
  return (
    <main data-done-history-fixture="delete" className="mx-auto grid w-full max-w-md gap-4 px-4 py-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="m-0 text-base font-semibold text-text">Workout Day 5</h1>
        <HistorySessionDeleteMenu
          sessionId="fx-del-1"
          sessionName="Day 5"
          failureMessage="Could not delete this workout."
          backHref="/dev/done-history-v6?screen=delete"
          commitAction={async () => ({ ok: true })}
        />
      </div>
      <ul data-history-session-list="true" className="m-0 grid list-none gap-2 p-0">
        {visible.map((id, index) => (
          <RiseIn key={id} index={index}>
            <HistorySessionCard
              session={{ ...COMPACT_SESSION, id, dayTitle: `Day ${5 - index}` } as SessionSummary}
              viewMode="compact"
              href="/dev/done-history-v6?screen=delete"
            />
          </RiseIn>
        ))}
      </ul>
    </main>
  );
}

export function DoneHistoryFixtureClient({ screen, mode, overview }: { screen: "done" | "history" | "delete"; mode: "review" | "saved"; overview: HistoryOverviewData }) {
  const [updatePlan, setUpdatePlan] = useState(true);
  const [note, setNote] = useState("");
  if (screen === "delete") {
    return <DeleteWorkoutFixture />;
  }
  if (screen === "history") {
    return (
      <main data-done-history-fixture="history" className="mx-auto grid w-full max-w-md gap-4 px-4 py-6">
        <HistoryOverviewV6 overview={overview} />
        <HistorySessionCard session={COMPACT_SESSION} viewMode="compact" href="/dev/done-history-v6?screen=history" />
      </main>
    );
  }
  return (
    <main data-done-history-fixture="done" className="mx-auto w-full max-w-md px-4 py-6">
      <SessionDoneScreen
        mode={mode}
        dayName="Push"
        durationSeconds={3120}
        unit="lbs"
        exercises={EXERCISES}
        context={CONTEXT}
        canUpdatePlan
        updatePlan={updatePlan}
        onUpdatePlanChange={setUpdatePlan}
        note={note}
        onNoteChange={setNote}
      />
    </main>
  );
}

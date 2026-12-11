"use client";

import { AppShell } from "@/components/ui/app/AppShell";
import { DetailScreenScaffold } from "@/components/routines/day-detail/DetailScreenScaffold";
import { EditableRoutineDayExerciseList } from "@/app/routines/[id]/edit/day/[dayId]/EditableRoutineDayExerciseList";
import { EXERCISE_TIMER_EDIT_UNAVAILABLE_MESSAGE } from "@/lib/add-exercise-error-copy";

type FixtureExercise = Parameters<typeof EditableRoutineDayExerciseList>[0]["exercises"][number];

const EXERCISES: FixtureExercise[] = [
  {
    id: "rde-plank",
    exerciseId: "ex-plank",
    orderNumber: 1,
    name: "Plank",
    measurementType: "time",
    equipment: "bodyweight",
    targetSummary: "3 sets · 45s",
    isCardio: false,
    defaultDistanceUnit: "mi",
    defaults: {
      targetSets: 3,
      targetDurationSeconds: 45,
      exerciseTimerEnabled: true,
      exerciseTimerMode: "countdown",
      exerciseTimerTargetSeconds: 45,
    },
  },
  {
    id: "rde-squat",
    exerciseId: "ex-squat",
    orderNumber: 2,
    name: "Back Squat",
    measurementType: "reps",
    equipment: "barbell",
    targetSummary: "3 sets · 8-10 reps · 185 lbs",
    isCardio: false,
    defaultDistanceUnit: "mi",
    defaults: {
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
      targetWeight: 185,
      targetWeightUnit: "lbs",
    },
  },
];

export function EditDayTimerFixture({ failSaves }: { failSaves: boolean }) {
  const save = async () => (failSaves ? { ok: false as const, error: EXERCISE_TIMER_EDIT_UNAVAILABLE_MESSAGE } : { ok: true as const });
  return (
    <AppShell topNavMode="none" className="h-[100dvh]" ambientPreset="editDay">
      <DetailScreenScaffold recipe="editDay" floatingHeader={<div id="edit-day-floating-header-slot" />}>
        <EditableRoutineDayExerciseList
          routineId="routine-fixture"
          routineDayId="day-fixture"
          dayIndex={1}
          cycleLengthDays={7}
          weightUnit="lbs"
          exercises={EXERCISES}
          updateAction={save}
          resolveWorkoutPlanDecisionAction={async () => ({ ok: true as const })}
          loadWorkoutPlanDecisionStateAction={async () => ({ ok: true as const, workoutPlanId: null, requiresWorkoutPlanEditDecision: false })}
          deleteAction={save}
          reorderAction={save}
          initialIsRest={false}
          addExerciseHref="/dev/edit-day-timer"
          duplicateWorkoutPlanHref="/dev/edit-day-timer"
          showDayAdjustmentControl={false}
          initialDayAdjustmentDirection="straight"
          exerciseTimerSupported
        />
      </DetailScreenScaffold>
    </AppShell>
  );
}

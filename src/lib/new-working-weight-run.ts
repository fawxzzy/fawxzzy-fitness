// New working weight (v6 PR 9): the orchestration. Like progression-manual-promotion.ts it holds every refusal path as
// plain code that an in-memory repository can drive; the Supabase repository and the server action live elsewhere.
//
// Rules it enforces:
//  - only the ACTIVE routine's days that hold this exercise change (the repository hands them over; nothing else is read);
//  - only the weight moves (sets, reps, time, distance stay as they are) and history is never touched;
//  - each changed day gets a progression_events row (manual_target_change) tagged with the workout, and that row is the
//    double-apply check: the newest row for a day in this workout already saying "weight is N" means a second tap does
//    nothing. A day's write is conditional on the row still holding what was read, so a newer edit is never overwritten;
//  - if a day's event cannot be saved, that day's weight is put back and the whole change fails (no silent half-apply).
import type { ProgressionTargetPlan } from "@/lib/progression-playbooks";
import type { ManualPromotionExerciseSnapshot } from "@/lib/progression-manual-promotion";
import {
  buildWorkingWeightTarget,
  readPlanWeight,
  type WorkingWeightChange,
} from "@/lib/new-working-weight";

export type WorkingWeightChangeEvent = {
  routine_day_exercise_id: string;
  created_at: string;
  /** The weight the event moved the day to, or null when it carried none. */
  to_weight: number | null;
};

export type NewWorkingWeightRepository<Row> = {
  /** Null when the exercise is missing, another user's, or not in this routine. */
  readAnchor(routineDayExerciseId: string): Promise<ManualPromotionExerciseSnapshot<Row> | null>;
  /** Every row in the active routine with the same exercise as the anchor (the anchor included). */
  readSameExerciseDays(anchor: ManualPromotionExerciseSnapshot<Row>): Promise<ManualPromotionExerciseSnapshot<Row>[]>;
  /** manual_target_change events for these days that came from this workout. Newest information wins, see below. */
  readChangeEvents(routineDayExerciseIds: string[], sourceSessionId: string): Promise<WorkingWeightChangeEvent[]>;
  /** Conditional write: only succeeds while the row still holds `exercise.storedTarget`. */
  updateTargetIfUnchanged(exercise: ManualPromotionExerciseSnapshot<Row>, nextTarget: ProgressionTargetPlan): Promise<boolean>;
  /** Put the original columns back, conditional on the row still holding `appliedTarget`. Never throws. */
  restoreTargetIfUnchanged(exercise: ManualPromotionExerciseSnapshot<Row>, appliedTarget: ProgressionTargetPlan): Promise<boolean>;
  /** True while the row still holds the columns `target` wrote. */
  holdsTarget(exercise: ManualPromotionExerciseSnapshot<Row>, target: ProgressionTargetPlan): boolean;
  /** Re-read one row (after a lost conditional write). */
  readExercise(routineDayExerciseId: string): Promise<ManualPromotionExerciseSnapshot<Row> | null>;
  /** False when the progression_events row was not written. */
  recordChange(args: {
    exercise: ManualPromotionExerciseSnapshot<Row>;
    fromTarget: ProgressionTargetPlan;
    toTarget: ProgressionTargetPlan;
    sourceSessionId: string;
    reason: string;
  }): Promise<boolean>;
};

export type NewWorkingWeightRefusalCode =
  | "bad_weight"
  | "not_owned"
  | "no_weight"
  | "lost_race"
  | "audit_failed"
  | "audit_failed_unrestored";

export const NEW_WORKING_WEIGHT_REFUSAL_MESSAGES: Record<NewWorkingWeightRefusalCode, string> = {
  bad_weight: "Enter a weight above zero.",
  not_owned: "That exercise is no longer in your plan.",
  no_weight: "This exercise does not have a planned weight to change.",
  lost_race: "Your plan changed while you were choosing. Refresh and try again.",
  audit_failed: "Could not save the change, so your plan was left as it was. Try again.",
  audit_failed_unrestored: "The change could not be saved and could not be put back. Check this exercise's weight in your plan before changing it.",
};

export type NewWorkingWeightRefusal = { ok: false; code: NewWorkingWeightRefusalCode; error: string };

function refuse(code: NewWorkingWeightRefusalCode): NewWorkingWeightRefusal {
  return { ok: false, code, error: NEW_WORKING_WEIGHT_REFUSAL_MESSAGES[code] };
}

export type NewWorkingWeightRunRequest = {
  anchorRoutineDayExerciseId: string;
  sourceSessionId: string;
  newWeight: number;
  reason: string;
};

export type NewWorkingWeightRunSuccess = {
  ok: true;
  oldWeight: number | null;
  /** Days that were written. Empty with alreadyApplied when the same change had already been saved. */
  changes: WorkingWeightChange[];
  alreadyApplied: boolean;
  /** Days that hold a different weight than the anchor and were left alone (a day nobody should change silently). */
  skippedDayIds: string[];
};

function toMs(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** The newest event per day wins: an Undo written after the change makes the same change legal again. */
export function latestChangeByDay(events: WorkingWeightChangeEvent[]) {
  const latest = new Map<string, WorkingWeightChangeEvent>();
  events.forEach((event) => {
    const current = latest.get(event.routine_day_exercise_id);
    if (!current || toMs(event.created_at) >= toMs(current.created_at)) {
      latest.set(event.routine_day_exercise_id, event);
    }
  });
  return latest;
}

export async function runNewWorkingWeight<Row>(
  repo: NewWorkingWeightRepository<Row>,
  request: NewWorkingWeightRunRequest,
): Promise<NewWorkingWeightRunSuccess | NewWorkingWeightRefusal> {
  if (!Number.isFinite(request.newWeight) || request.newWeight <= 0) {
    return refuse("bad_weight");
  }

  const anchor = await repo.readAnchor(request.anchorRoutineDayExerciseId);
  if (!anchor) {
    return refuse("not_owned");
  }

  const anchorWeight = readPlanWeight(anchor.storedTarget);
  const days = await repo.readSameExerciseDays(anchor);
  const candidates = days.filter((day) => readPlanWeight(day.storedTarget) !== null);
  if (candidates.length === 0) {
    return refuse("no_weight");
  }

  const events = latestChangeByDay(await repo.readChangeEvents(candidates.map((day) => day.id), request.sourceSessionId));
  const changes: WorkingWeightChange[] = [];
  const written: Array<{ exercise: ManualPromotionExerciseSnapshot<Row>; applied: ProgressionTargetPlan }> = [];
  const skippedDayIds: string[] = [];

  const rollBack = async () => {
    let allRestored = true;
    for (const entry of written.slice().reverse()) {
      allRestored = (await repo.restoreTargetIfUnchanged(entry.exercise, entry.applied)) && allRestored;
    }
    return allRestored;
  };

  for (const day of candidates) {
    const current = readPlanWeight(day.storedTarget);
    if (current === request.newWeight) {
      continue;
    }

    // A day that already differs from the anchor is the person's own deliberate setting (a lighter day, say): the same
    // weight is for "every day with this exercise" only where the days agree on today's plan weight.
    if (day.id !== anchor.id && anchorWeight !== null && current !== anchorWeight) {
      skippedDayIds.push(day.id);
      continue;
    }

    if (events.get(day.id)?.to_weight === request.newWeight) {
      continue;
    }

    const toTarget = buildWorkingWeightTarget(day.storedTarget, request.newWeight);
    const updated = await repo.updateTargetIfUnchanged(day, toTarget);
    if (!updated) {
      // A second tap of the same change lands here: the first one already wrote it. Anything else is a real race.
      const fresh = await repo.readExercise(day.id);
      if (fresh && readPlanWeight(fresh.storedTarget) === request.newWeight) {
        continue;
      }
      if (written.length > 0 && !(await rollBack())) {
        return refuse("audit_failed_unrestored");
      }
      return refuse("lost_race");
    }

    written.push({ exercise: day, applied: toTarget });
    const recorded = await repo.recordChange({
      exercise: day,
      fromTarget: day.storedTarget,
      toTarget,
      sourceSessionId: request.sourceSessionId,
      reason: request.reason,
    });
    if (!recorded) {
      return (await rollBack()) ? refuse("audit_failed") : refuse("audit_failed_unrestored");
    }

    changes.push({ routineDayExerciseId: day.id, fromTarget: day.storedTarget, toTarget });
  }

  return {
    ok: true,
    oldWeight: anchorWeight,
    changes,
    alreadyApplied: changes.length === 0,
    skippedDayIds,
  };
}

/**
 * Undo of a saved change. Every day must still hold the weight this change wrote (a later edit is never overwritten);
 * all days are checked before any is written. The undo is recorded as its own manual_target_change for this workout, so
 * it shows in the history and the same change can be made again afterwards.
 */
export async function runUndoNewWorkingWeight<Row>(
  repo: NewWorkingWeightRepository<Row>,
  request: { sourceSessionId: string; changes: WorkingWeightChange[]; reason: string },
): Promise<{ ok: true; undone: number } | NewWorkingWeightRefusal> {
  const rows: Array<{ change: WorkingWeightChange; exercise: ManualPromotionExerciseSnapshot<Row> }> = [];
  for (const change of request.changes) {
    const exercise = await repo.readExercise(change.routineDayExerciseId);
    if (!exercise) {
      return refuse("not_owned");
    }
    if (!repo.holdsTarget(exercise, change.toTarget)) {
      return refuse("lost_race");
    }
    rows.push({ change, exercise });
  }

  const undone: Array<{ exercise: ManualPromotionExerciseSnapshot<Row>; applied: ProgressionTargetPlan }> = [];
  for (const { change, exercise } of rows) {
    if (!(await repo.updateTargetIfUnchanged(exercise, change.fromTarget))) {
      return refuse("lost_race");
    }
    undone.push({ exercise, applied: change.fromTarget });
    const recorded = await repo.recordChange({
      exercise,
      fromTarget: change.toTarget,
      toTarget: change.fromTarget,
      sourceSessionId: request.sourceSessionId,
      reason: request.reason,
    });
    if (!recorded) {
      // Put the new weight back so the plan and its history still agree.
      const restored = await repo.restoreTargetIfUnchanged(exercise, change.fromTarget);
      return refuse(restored ? "audit_failed" : "audit_failed_unrestored");
    }
  }

  return { ok: true, undone: undone.length };
}

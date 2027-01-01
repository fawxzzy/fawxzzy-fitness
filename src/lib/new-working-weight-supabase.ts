// Supabase-backed repository for "New working weight" (v6 PR 9). Server only; no "use server" so tests can drive it with a
// recording query-builder fake. It wraps the Manual Promote repository (ownership and routine checks, the conditional
// target write, the put-back) and adds only what this change needs: the days in the routine with the same exercise, and the
// progression_events rows that stop a double apply.
import { createManualPromotionRepository, type ProgressionReviewMutationExerciseRow } from "@/lib/progression-manual-promotion-repository";
import type { ManualPromotionExerciseSnapshot } from "@/lib/progression-manual-promotion";
import { buildProgressionEventPayload, recordProgressionEvent } from "@/lib/progression-events";
import type { NewWorkingWeightRepository, WorkingWeightChangeEvent } from "@/lib/new-working-weight-run";
import type { supabaseServer } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof supabaseServer>>;

/** A routine never holds more days than this with one exercise; the shared reader also caps linked reads at 12. */
const SAME_EXERCISE_DAY_LIMIT = 12;

function readEventWeight(toTarget: unknown): number | null {
  if (!toTarget || typeof toTarget !== "object") {
    return null;
  }
  const record = toTarget as { weightMax?: unknown; weightMin?: unknown };
  const value = record.weightMax ?? record.weightMin ?? null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function createNewWorkingWeightRepository(args: {
  supabase: Supabase;
  userId: string;
  routineId: string;
}): NewWorkingWeightRepository<ProgressionReviewMutationExerciseRow> {
  const { supabase, userId, routineId } = args;
  const base = createManualPromotionRepository({ supabase, userId, routineId });

  return {
    readAnchor: (routineDayExerciseId) => base.readOwnedExercise(routineDayExerciseId),
    readExercise: (routineDayExerciseId) => base.readOwnedExercise(routineDayExerciseId),
    async readSameExerciseDays(anchor) {
      const { data: days, error: daysError } = await supabase
        .from("routine_days")
        .select("id")
        .eq("user_id", userId)
        .eq("routine_id", routineId);
      if (daysError) {
        throw new Error("Could not read your routine days.");
      }
      const dayIds = (days ?? []).map((day) => day.id);
      if (dayIds.length === 0) {
        return [anchor];
      }

      const { data: rows, error } = await supabase
        .from("routine_day_exercises")
        .select("id")
        .eq("user_id", userId)
        .eq("exercise_id", anchor.row.exercise_id)
        .in("routine_day_id", dayIds)
        .limit(SAME_EXERCISE_DAY_LIMIT);
      if (error) {
        throw new Error("Could not read the days with this exercise.");
      }

      const ids = Array.from(new Set([anchor.id, ...(rows ?? []).map((row) => row.id)])).slice(0, SAME_EXERCISE_DAY_LIMIT);
      const snapshots = await base.readRoutineExercises(ids);
      if (!snapshots) {
        throw new Error("Could not read the days with this exercise.");
      }
      return snapshots as ManualPromotionExerciseSnapshot<ProgressionReviewMutationExerciseRow>[];
    },
    async readChangeEvents(routineDayExerciseIds, sourceSessionId) {
      if (routineDayExerciseIds.length === 0) {
        return [];
      }
      const { data, error } = await supabase
        .from("progression_events")
        .select("routine_day_exercise_id, created_at, to_target")
        .eq("user_id", userId)
        .eq("routine_id", routineId)
        .eq("event_type", "manual_target_change")
        .eq("source_session_id", sourceSessionId)
        .in("routine_day_exercise_id", routineDayExerciseIds);
      if (error) {
        // Not knowing whether this was already applied is not the same as "not applied": never guess.
        throw new Error("Could not check whether this change was already saved.");
      }

      return (data ?? []).map((row): WorkingWeightChangeEvent => ({
        routine_day_exercise_id: row.routine_day_exercise_id,
        created_at: row.created_at,
        to_weight: readEventWeight(row.to_target),
      }));
    },
    async updateTargetIfUnchanged(exercise, nextTarget) {
      try {
        return await base.updateTargetIfUnchanged(exercise, nextTarget);
      } catch {
        // A failed write is treated like a lost race: the caller puts back whatever it already wrote.
        return false;
      }
    },
    restoreTargetIfUnchanged: (exercise, appliedTarget) => base.restoreTargetIfUnchanged(exercise, appliedTarget),
    holdsTarget: (exercise, target) => base.holdsTarget(exercise, target),
    async recordChange({ exercise, fromTarget, toTarget, sourceSessionId, reason }) {
      const result = await recordProgressionEvent({
        supabase,
        payload: buildProgressionEventPayload({
          userId,
          routineId,
          routineDayExerciseId: exercise.id,
          exerciseId: exercise.row.exercise_id,
          eventType: "manual_target_change",
          fromTarget,
          toTarget,
          reason,
          playbookId: exercise.row.progression_playbook_id,
          config: exercise.row.progression_playbook_config,
          sourceSessionId,
        }),
        context: "session.newWorkingWeight",
      });
      return result.ok;
    },
  };
}

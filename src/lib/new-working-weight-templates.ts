// Saved workouts linked to a routine day (workout_plan_template_exercises). Changed only when the person said yes, and each
// row moves only while it still holds the old weight, so a later edit is never overwritten. Shared by the live "new working
// weight" actions (v6 PR 9) and the done screen's "Update my plan with these" (v6 PR 10). Not a server-action file: plain
// functions that take the caller's Supabase client.
import type { supabaseServer } from "@/lib/supabase/server";
import type { WorkingWeightTemplateChange } from "@/lib/new-working-weight";

type Supabase = Awaited<ReturnType<typeof supabaseServer>>;

export async function updateLinkedSavedWorkouts(
  supabase: Supabase,
  userId: string,
  routineDayExerciseIds: string[],
  oldWeight: number | null,
  newWeight: number,
): Promise<WorkingWeightTemplateChange[]> {
  if (routineDayExerciseIds.length === 0) {
    return [];
  }
  const { data: rows } = await supabase
    .from("routine_day_exercises")
    .select("workout_plan_template_exercise_id")
    .eq("user_id", userId)
    .in("id", routineDayExerciseIds);
  const templateExerciseIds = Array.from(
    new Set((rows ?? []).map((row) => row.workout_plan_template_exercise_id).filter((id): id is string => Boolean(id))),
  );
  const changes: WorkingWeightTemplateChange[] = [];
  for (const templateExerciseId of templateExerciseIds) {
    const { data: current } = await supabase
      .from("workout_plan_template_exercises")
      .select("target_weight")
      .eq("id", templateExerciseId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!current || current.target_weight === null || current.target_weight === newWeight || (oldWeight !== null && current.target_weight !== oldWeight)) {
      continue;
    }
    const { data: updated } = await supabase
      .from("workout_plan_template_exercises")
      .update({ target_weight: newWeight, updated_at: new Date().toISOString() })
      .eq("id", templateExerciseId)
      .eq("user_id", userId)
      .eq("target_weight", current.target_weight)
      .select("id");
    if ((updated?.length ?? 0) === 1) {
      changes.push({ templateExerciseId, from: current.target_weight, to: newWeight });
    }
  }
  return changes;
}

/** Puts saved workouts back, each only while it still holds the weight the change wrote. */
export async function restoreLinkedSavedWorkouts(supabase: Supabase, userId: string, changes: readonly WorkingWeightTemplateChange[]) {
  for (const change of changes) {
    await supabase
      .from("workout_plan_template_exercises")
      .update({ target_weight: change.from, updated_at: new Date().toISOString() })
      .eq("id", change.templateExerciseId)
      .eq("user_id", userId)
      .eq("target_weight", change.to);
  }
}

"use server";

// Done screen (v6 PR 10): what the screen asks the server for, once. Reads last time's weight lifted on this day, the best
// estimated max per exercise before today, and the saved note. "Update my plan with these" applies each weight that goes up
// (plan scope only: routine days, never today's open sets) and can be undone as long as nothing has edited the weight since.
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import { revalidateRoutinesViews } from "@/lib/revalidation";
import { estimateMax, EMPTY_DONE_CONTEXT, type DoneScreenContext } from "@/lib/session-done-screen";
import { createNewWorkingWeightRepository } from "@/lib/new-working-weight-supabase";
import { runNewWorkingWeight, runUndoNewWorkingWeight } from "@/lib/new-working-weight-run";
import {
  buildNewWorkingWeightReason,
  type WorkingWeightChange,
  type WorkingWeightTemplateChange,
} from "@/lib/new-working-weight";
import { restoreLinkedSavedWorkouts, updateLinkedSavedWorkouts } from "@/lib/new-working-weight-templates";

const GENERIC_ERROR = "Could not update your plan. Try again.";
const MAX_ITEMS = 40;

type SetJoinRow = {
  weight: number | null;
  reps: number | null;
  is_warmup: boolean | null;
  session_exercise: { session_id: string; exercise_id: string } | { session_id: string; exercise_id: string }[] | null;
};

function joinedExercise(row: SetJoinRow) {
  return Array.isArray(row.session_exercise) ? (row.session_exercise[0] ?? null) : row.session_exercise;
}

export type DoneScreenActions = {
  read: (payload: { sessionId: string; exerciseIds: string[] }) => Promise<ActionResult<DoneScreenContext>>;
  apply: (payload: {
    sessionId: string;
    items: Array<{ routineDayExerciseId: string; newWeight: number }>;
    updateSavedWorkouts?: boolean;
  }) => Promise<ActionResult<DoneScreenPlanUpdate>>;
  undo: (payload: { sessionId: string; update: DoneScreenPlanUpdate }) => Promise<ActionResult>;
};

export type DoneScreenPlanUpdate = {
  results: Array<{ newWeight: number; changes: WorkingWeightChange[] }>;
  templateChanges: WorkingWeightTemplateChange[];
  updatedCount: number;
};

/** Last time's weight lifted on this day, best estimated max per exercise before today, and the saved note. Empty on any error. */
export async function readDoneScreenContextAction(payload: { sessionId: string; exerciseIds: string[] }): Promise<ActionResult<DoneScreenContext>> {
  try {
    const user = await requireUser();
    const supabase = await supabaseServer();
    const sessionId = payload.sessionId.trim();
    if (!sessionId) return { ok: true, data: EMPTY_DONE_CONTEXT };

    const { data: session } = await supabase
      .from("sessions")
      .select("id, routine_id, routine_day_index, notes")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!session) return { ok: true, data: EMPTY_DONE_CONTEXT };

    let previousVolume: number | null = null;
    if (session.routine_id && session.routine_day_index !== null && session.routine_day_index !== undefined) {
      const { data: previous } = await supabase
        .from("sessions")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "completed")
        .eq("routine_id", session.routine_id)
        .eq("routine_day_index", session.routine_day_index)
        .neq("id", sessionId)
        .order("performed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (previous?.id) {
        const { data: previousSets } = await supabase
          .from("sets")
          .select("weight, reps, is_warmup, session_exercise:session_exercises!inner(session_id, exercise_id)")
          .eq("user_id", user.id)
          .eq("session_exercise.session_id", previous.id);
        let total = 0;
        for (const row of (previousSets ?? []) as unknown as SetJoinRow[]) {
          if (typeof row.weight === "number" && typeof row.reps === "number" && row.weight > 0 && row.reps > 0) total += row.weight * row.reps;
        }
        previousVolume = total > 0 ? total : null;
      }
    }

    const exerciseIds = Array.from(new Set(payload.exerciseIds.filter((id) => typeof id === "string" && id.length > 0))).slice(0, MAX_ITEMS);
    const priorBests: Record<string, number> = {};
    if (exerciseIds.length > 0) {
      const { data: priorSets } = await supabase
        .from("sets")
        .select("weight, reps, is_warmup, session_exercise:session_exercises!inner(session_id, exercise_id, session:sessions!inner(status))")
        .eq("user_id", user.id)
        .in("session_exercise.exercise_id", exerciseIds)
        .eq("session_exercise.session.status", "completed")
        .neq("session_exercise.session_id", sessionId)
        .limit(5000);
      for (const row of (priorSets ?? []) as unknown as SetJoinRow[]) {
        if (row.is_warmup) continue;
        const exercise = joinedExercise(row);
        const value = estimateMax(row.weight, row.reps);
        if (!exercise || value === null) continue;
        if (value > (priorBests[exercise.exercise_id] ?? 0)) priorBests[exercise.exercise_id] = value;
      }
    }

    return { ok: true, data: { previousVolume, priorBests, note: session.notes ?? null } };
  } catch (error) {
    console.error("[session] done screen context failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: true, data: EMPTY_DONE_CONTEXT };
  }
}

/** Puts each rising weight into the plan (every day of this routine with the exercise). Saving twice writes nothing twice. */
export async function applyNextTimeAction(payload: {
  sessionId: string;
  items: Array<{ routineDayExerciseId: string; newWeight: number }>;
  updateSavedWorkouts?: boolean;
}): Promise<ActionResult<DoneScreenPlanUpdate>> {
  try {
    const user = await requireUser();
    const supabase = await supabaseServer();
    const sessionId = payload.sessionId.trim();
    const items = payload.items.slice(0, MAX_ITEMS).filter(
      (item) => typeof item.routineDayExerciseId === "string" && item.routineDayExerciseId.length > 0 && Number.isFinite(Number(item.newWeight)) && Number(item.newWeight) > 0,
    );
    if (!sessionId || items.length === 0) return { ok: false, error: "Nothing to update." };

    const { data: session } = await supabase
      .from("sessions")
      .select("id, routine_id, status")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!session || !session.routine_id) return { ok: false, error: GENERIC_ERROR };

    const repo = createNewWorkingWeightRepository({ supabase, userId: user.id, routineId: session.routine_id });
    const update: DoneScreenPlanUpdate = { results: [], templateChanges: [], updatedCount: 0 };
    for (const item of items) {
      const newWeight = Number(item.newWeight);
      const run = await runNewWorkingWeight(repo, {
        anchorRoutineDayExerciseId: item.routineDayExerciseId,
        sourceSessionId: sessionId,
        newWeight,
        reason: buildNewWorkingWeightReason(newWeight, "lbs"),
      });
      if (!run.ok) {
        // Put back what this tap already moved so a partial update never stays behind.
        if (update.results.length > 0) {
          await undoUpdate(supabase, user.id, session.routine_id, sessionId, update);
        }
        return { ok: false, error: run.error };
      }
      if (run.changes.length > 0) {
        update.results.push({ newWeight, changes: run.changes });
        update.updatedCount += 1;
        if (payload.updateSavedWorkouts) {
          const templateChanges = await updateLinkedSavedWorkouts(supabase, user.id, run.changes.map((change) => change.routineDayExerciseId), run.oldWeight, newWeight);
          update.templateChanges.push(...templateChanges);
        }
      }
    }

    revalidateAfter(session.routine_id);
    return { ok: true, data: update };
  } catch (error) {
    console.error("[session] next time apply failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Puts every weight the update moved back, as long as nothing has edited it since. */
export async function undoNextTimeAction(payload: { sessionId: string; update: DoneScreenPlanUpdate }): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const supabase = await supabaseServer();
    const { data: session } = await supabase
      .from("sessions")
      .select("id, routine_id")
      .eq("id", payload.sessionId.trim())
      .eq("user_id", user.id)
      .maybeSingle();
    if (!session || !session.routine_id) return { ok: false, error: GENERIC_ERROR };

    const undone = await undoUpdate(supabase, user.id, session.routine_id, session.id, payload.update);
    if (!undone.ok) return undone;
    revalidateAfter(session.routine_id);
    return { ok: true };
  } catch (error) {
    console.error("[session] next time undo failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: false, error: GENERIC_ERROR };
  }
}

type Supabase = Awaited<ReturnType<typeof supabaseServer>>;

async function undoUpdate(supabase: Supabase, userId: string, routineId: string, sessionId: string, update: DoneScreenPlanUpdate): Promise<ActionResult> {
  const repo = createNewWorkingWeightRepository({ supabase, userId, routineId });
  for (const result of update.results.slice(0, MAX_ITEMS)) {
    const undone = await runUndoNewWorkingWeight(repo, { sourceSessionId: sessionId, changes: result.changes, reason: "Put the weight back." });
    if (!undone.ok) return { ok: false, error: undone.error };
  }
  await restoreLinkedSavedWorkouts(supabase, userId, update.templateChanges);
  return { ok: true };
}

function revalidateAfter(routineId: string) {
  revalidatePath("/today");
  revalidatePath(`/routines/${routineId}/edit`);
  revalidateRoutinesViews();
}

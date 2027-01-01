"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { isRedirectError } from "@/lib/next-navigation-errors";
import { getExerciseIdsForSessionExercises, recomputeExerciseStatsForExercises, recomputeExerciseStatsForSessionExercises } from "@/lib/exercise-stats";
import { resolveCanonicalExercise } from "@/lib/exercise-resolution";
import { supabaseServer } from "@/lib/supabase/server";
import { getHistoryDetailPath, revalidateHistoryViews } from "@/lib/revalidation";
import { defaultUnitForSessionExerciseMeasurementType, resolveSessionExerciseMeasurementType, warnOnSessionExerciseUnitMismatch } from "@/lib/session-exercise-measurement";
import { insertSessionExerciseAtEnd } from "@/lib/ordered-position-insert";
import type { FitnessDistanceUnit } from "@/lib/fitness-distance-units";
import type { SetRow } from "@/types/db";

type ActionResult = {
  ok: boolean;
  error?: string;
};

async function deleteCompletedSessionById(sessionId: string) {
  const user = await requireUser();
  const supabase = await supabaseServer();

  if (!sessionId) {
    throw new Error("Missing session ID");
  }

  const { data: affectedExerciseRows, error: affectedExerciseError } = await supabase
    .from("session_exercises")
    .select("exercise_id")
    .eq("session_id", sessionId)
    .eq("user_id", user.id);

  if (affectedExerciseError) {
    throw new Error(affectedExerciseError.message);
  }

  const affectedExerciseIds = Array.from(new Set((affectedExerciseRows ?? []).map((row) => row.exercise_id)));

  const { error } = await supabase
    .from("sessions")
    .delete()
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .eq("status", "completed");

  if (error) {
    throw new Error(error.message);
  }

  if (affectedExerciseIds.length > 0) {
    await recomputeExerciseStatsForExercises(user.id, affectedExerciseIds);
  }

  revalidatePath("/today");
  revalidatePath("/routines");
  revalidateHistoryViews();
}

/**
 * Delete with Undo (v6 PR 11): the same delete, run after the Undo window, so it answers instead of redirecting (the
 * screen already went back to History when the person tapped Delete). A failure comes back as `ok: false`.
 */
export async function deleteCompletedSessionWithUndoAction(sessionId: string): Promise<ActionResult> {
  try {
    await deleteCompletedSessionById(String(sessionId ?? "").trim());
    return { ok: true };
  } catch (error) {
    // A signed-out person is redirected to sign in: that is not a delete failure.
    if (isRedirectError(error)) throw error;
    return { ok: false, error: error instanceof Error ? error.message : "Could not delete this workout." };
  }
}

export async function updateLogMetaAction(payload: { logId: string; dayNameOverride: string; notes: string }): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const dayNameOverride = payload.dayNameOverride.trim();
  const notes = payload.notes.trim();

  if (!logId) {
    return { ok: false, error: "Missing log id." };
  }

  const { error } = await supabase
    .from("sessions")
    .update({
      day_name_override: dayNameOverride || null,
      notes: notes || null,
    })
    .eq("id", logId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  return { ok: true };
}

export async function updateLogExerciseNotesAction(payload: { logId: string; logExerciseId: string; notes: string }): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const logExerciseId = payload.logExerciseId.trim();
  const notes = payload.notes.trim();

  if (!logId || !logExerciseId) {
    return { ok: false, error: "Missing log exercise details." };
  }

  const { error } = await supabase
    .from("session_exercises")
    .update({ notes: notes || null })
    .eq("id", logExerciseId)
    .eq("session_id", logId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  return { ok: true };
}

async function ensureCompletedLogOwner(logId: string, userId: string) {
  const supabase = await supabaseServer();
  const { data: session } = await supabase
    .from("sessions")
    .select("id, status")
    .eq("id", logId)
    .eq("user_id", userId)
    .maybeSingle();

  return Boolean(session && session.status === "completed");
}

export async function addLogExerciseSetAction(payload: {
  logId: string;
  logExerciseId: string;
  weight: number;
  reps: number;
  durationSeconds: number | null;
  distance: number | null;
  distanceUnit: FitnessDistanceUnit | null;
  calories: number | null;
  weightUnit: "lbs" | "kg";
}): Promise<ActionResult & { data?: { set: SetRow } }> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const logExerciseId = payload.logExerciseId.trim();

  if (!logId || !logExerciseId) {
    return { ok: false, error: "Missing log set details." };
  }

  if (!Number.isFinite(payload.weight) || !Number.isFinite(payload.reps) || payload.weight < 0 || payload.reps < 0) {
    return { ok: false, error: "Weight and reps must be 0 or greater." };
  }

  if (payload.durationSeconds !== null && (!Number.isInteger(payload.durationSeconds) || payload.durationSeconds < 0)) {
    return { ok: false, error: "Time must be an integer in seconds." };
  }

  if (payload.distance !== null && (!Number.isFinite(payload.distance) || payload.distance < 0)) {
    return { ok: false, error: "Distance must be 0 or greater." };
  }

  if (payload.calories !== null && (!Number.isFinite(payload.calories) || payload.calories < 0)) {
    return { ok: false, error: "Calories must be 0 or greater." };
  }

  const canEdit = await ensureCompletedLogOwner(logId, user.id);
  if (!canEdit) {
    return { ok: false, error: "Log not found." };
  }

  const { data: latestSet } = await supabase
    .from("sets")
    .select("set_index")
    .eq("session_exercise_id", logExerciseId)
    .eq("user_id", user.id)
    .order("set_index", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextSetIndex = latestSet ? latestSet.set_index + 1 : 0;

  const { data: insertedSet, error } = await supabase
    .from("sets")
    .insert({
      session_exercise_id: logExerciseId,
      user_id: user.id,
      set_index: nextSetIndex,
      weight: payload.weight,
      reps: payload.reps,
      duration_seconds: payload.durationSeconds,
      distance: payload.distance,
      distance_unit: payload.distanceUnit,
      calories: payload.calories,
      is_warmup: false,
      notes: null,
      rpe: null,
      weight_unit: payload.weightUnit,
    })
    .select("id, session_exercise_id, user_id, set_index, weight, reps, is_warmup, notes, duration_seconds, distance, distance_unit, calories, rpe, weight_unit")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  await recomputeExerciseStatsForSessionExercises(user.id, [logExerciseId]);

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  if (!insertedSet) {
    return { ok: false, error: "Unable to return inserted set." };
  }

  return { ok: true, data: { set: insertedSet as SetRow } };
}

export async function updateLogExerciseSetAction(payload: {
  logId: string;
  logExerciseId: string;
  setId: string;
  weight: number;
  reps: number;
  durationSeconds: number | null;
  distance: number | null;
  distanceUnit: FitnessDistanceUnit | null;
  calories: number | null;
  weightUnit: "lbs" | "kg";
}): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const logExerciseId = payload.logExerciseId.trim();
  const setId = payload.setId.trim();

  if (!logId || !logExerciseId || !setId) {
    return { ok: false, error: "Missing set details." };
  }

  if (!Number.isFinite(payload.weight) || !Number.isFinite(payload.reps) || payload.weight < 0 || payload.reps < 0) {
    return { ok: false, error: "Weight and reps must be 0 or greater." };
  }

  if (payload.durationSeconds !== null && (!Number.isInteger(payload.durationSeconds) || payload.durationSeconds < 0)) {
    return { ok: false, error: "Time must be an integer in seconds." };
  }

  if (payload.distance !== null && (!Number.isFinite(payload.distance) || payload.distance < 0)) {
    return { ok: false, error: "Distance must be 0 or greater." };
  }

  if (payload.calories !== null && (!Number.isFinite(payload.calories) || payload.calories < 0)) {
    return { ok: false, error: "Calories must be 0 or greater." };
  }

  const canEdit = await ensureCompletedLogOwner(logId, user.id);
  if (!canEdit) {
    return { ok: false, error: "Log not found." };
  }

  const { error } = await supabase
    .from("sets")
    .update({
      weight: payload.weight,
      reps: payload.reps,
      duration_seconds: payload.durationSeconds,
      distance: payload.distance,
      distance_unit: payload.distanceUnit,
      calories: payload.calories,
      weight_unit: payload.weightUnit,
    })
    .eq("id", setId)
    .eq("session_exercise_id", logExerciseId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  await recomputeExerciseStatsForSessionExercises(user.id, [logExerciseId]);

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  return { ok: true };
}

export async function deleteLogExerciseSetAction(payload: { logId: string; logExerciseId: string; setId: string }): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const logExerciseId = payload.logExerciseId.trim();
  const setId = payload.setId.trim();

  if (!logId || !logExerciseId || !setId) {
    return { ok: false, error: "Missing set details." };
  }

  const canEdit = await ensureCompletedLogOwner(logId, user.id);
  if (!canEdit) {
    return { ok: false, error: "Log not found." };
  }

  const { error } = await supabase
    .from("sets")
    .delete()
    .eq("id", setId)
    .eq("session_exercise_id", logExerciseId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  await recomputeExerciseStatsForSessionExercises(user.id, [logExerciseId]);

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  return { ok: true };
}

export async function addLogExerciseAction(payload: { logId: string; exerciseId: string }): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const exerciseIdentifier = payload.exerciseId.trim();

  if (!logId || !exerciseIdentifier) {
    return { ok: false, error: "Missing exercise details." };
  }

  const resolvedExercise = await resolveCanonicalExercise({
    exerciseIdOrSlugOrName: exerciseIdentifier,
  });

  if (!resolvedExercise?.id) {
    return { ok: false, error: "Exercise must map to a canonical exercise before logging." };
  }

  const canEdit = await ensureCompletedLogOwner(logId, user.id);
  if (!canEdit) {
    return { ok: false, error: "Log not found." };
  }

  const measurementType = resolveSessionExerciseMeasurementType(resolvedExercise.measurementType);
  const defaultUnit = defaultUnitForSessionExerciseMeasurementType(measurementType);
  warnOnSessionExerciseUnitMismatch({ measurementType, defaultUnit, context: "addLogExerciseAction" });

  const { error } = await insertSessionExerciseAtEnd({
    supabase,
    sessionId: logId,
    userId: user.id,
    values: {
      session_id: logId,
      user_id: user.id,
      exercise_id: resolvedExercise.id,
      is_skipped: false,
      measurement_type: measurementType,
      default_unit: defaultUnit,
    },
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  return { ok: true };
}

export async function deleteLogExerciseAction(payload: { logId: string; logExerciseId: string }): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await supabaseServer();

  const logId = payload.logId.trim();
  const logExerciseId = payload.logExerciseId.trim();

  if (!logId || !logExerciseId) {
    return { ok: false, error: "Missing exercise details." };
  }

  const canEdit = await ensureCompletedLogOwner(logId, user.id);
  if (!canEdit) {
    return { ok: false, error: "Log not found." };
  }

  const affectedExerciseIds = await getExerciseIdsForSessionExercises(user.id, [logExerciseId]);

  const { error } = await supabase
    .from("session_exercises")
    .delete()
    .eq("id", logExerciseId)
    .eq("session_id", logId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  await recomputeExerciseStatsForExercises(user.id, affectedExerciseIds);

  revalidateHistoryViews();
  revalidatePath(getHistoryDetailPath(logId));
  return { ok: true };
}

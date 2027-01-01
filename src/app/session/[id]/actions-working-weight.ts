"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import { guardLiveSessionMutation } from "@/lib/session-live-mutation";
import { isRoutineFindWeightEnabled } from "@/lib/routine-find-weight-flag";
import { formatRoutineDayStableDisplayName } from "@/lib/routines";
import { revalidateRoutinesViews } from "@/lib/revalidation";
import { createNewWorkingWeightRepository } from "@/lib/new-working-weight-supabase";
import { runNewWorkingWeight, runUndoNewWorkingWeight } from "@/lib/new-working-weight-run";
import {
  buildNewWorkingWeightReason,
  readPlanWeight,
  type NewWorkingWeightScope,
  type WorkingWeightApplyResult,
  type WorkingWeightContext,
  type WorkingWeightDay,
  type WorkingWeightLinkedWorkout,
  type WorkingWeightTemplateChange,
} from "@/lib/new-working-weight";
import { createLiveSessionMutationRepository } from "./actions-shared";

type Supabase = Awaited<ReturnType<typeof supabaseServer>>;

const GENERIC_ERROR = "Could not change the weight. Try again.";

// `routine_day_exercises.find_weight` comes from supabase/migrations/20270101000000_routine_day_exercise_find_weight_v1.sql,
// written but not applied, so the generated database types do not list it. These narrow shapes are the only place that
// names it, and only while the find-weight flag is on.
type FindWeightReadClient = {
  from: (table: "routine_day_exercises") => {
    select: (columns: "id, find_weight") => {
      eq: (column: string, value: string) => {
        in: (column: string, values: string[]) => Promise<{ data: Array<{ id: string; find_weight: boolean | null }> | null; error: { message: string } | null }>;
      };
    };
  };
};

type FindWeightWriteClient = {
  from: (table: "routine_day_exercises") => {
    update: (values: { find_weight: boolean }) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          select: (columns: "id") => Promise<{ data: Array<{ id: string }> | null; error: { message: string } | null }>;
        };
      };
    };
  };
};

type LiveContext = {
  userId: string;
  sessionId: string;
  sessionExerciseId: string;
  routineId: string | null;
  routineDayExerciseId: string | null;
  exerciseId: string;
  sessionTarget: { weight: number | null; weightMin: number | null; weightMax: number | null };
};

async function loadLiveContext(supabase: Supabase, payload: { sessionId: string; sessionExerciseId: string }): Promise<ActionResult<LiveContext>> {
  const user = await requireUser();
  const sessionId = payload.sessionId.trim();
  const sessionExerciseId = payload.sessionExerciseId.trim();
  if (!sessionId || !sessionExerciseId) {
    return { ok: false, error: "Missing workout details." };
  }

  const live = await guardLiveSessionMutation(createLiveSessionMutationRepository(supabase), {
    userId: user.id,
    sessionId,
    sessionExerciseId,
  });
  if (!live.ok) {
    return live;
  }

  const [{ data: session, error: sessionError }, { data: exercise, error: exerciseError }] = await Promise.all([
    supabase.from("sessions").select("routine_id").eq("id", sessionId).eq("user_id", user.id).maybeSingle(),
    supabase
      .from("session_exercises")
      .select("routine_day_exercise_id, exercise_id, target_weight, target_weight_min, target_weight_max")
      .eq("id", sessionExerciseId)
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (sessionError || exerciseError || !session || !exercise) {
    return { ok: false, error: GENERIC_ERROR };
  }

  return {
    ok: true,
    data: {
      userId: user.id,
      sessionId,
      sessionExerciseId,
      routineId: session.routine_id ?? null,
      routineDayExerciseId: exercise.routine_day_exercise_id ?? null,
      exerciseId: exercise.exercise_id,
      sessionTarget: {
        weight: exercise.target_weight ?? null,
        weightMin: exercise.target_weight_min ?? null,
        weightMax: exercise.target_weight_max ?? null,
      },
    },
  };
}

/** Moves the open workout's own target for this exercise (the rest of today's sets). Returns what it held before. */
async function updateTodayTarget(supabase: Supabase, live: LiveContext, weight: number) {
  const before = live.sessionTarget;
  const { data, error } = await supabase
    .from("session_exercises")
    .update({ target_weight: weight, target_weight_min: weight, target_weight_max: weight })
    .eq("id", live.sessionExerciseId)
    .eq("session_id", live.sessionId)
    .eq("user_id", live.userId)
    .select("id");
  if (error || (data?.length ?? 0) !== 1) {
    return null;
  }
  return before;
}

async function restoreTodayTarget(supabase: Supabase, live: LiveContext, from: { weight: number | null; weightMin: number | null; weightMax: number | null }, appliedWeight: number) {
  const { data, error } = await supabase
    .from("session_exercises")
    .update({ target_weight: from.weight, target_weight_min: from.weightMin, target_weight_max: from.weightMax })
    .eq("id", live.sessionExerciseId)
    .eq("session_id", live.sessionId)
    .eq("user_id", live.userId)
    .eq("target_weight_max", appliedWeight)
    .select("id");
  return !error && (data?.length ?? 0) === 1;
}

type DayRow = { id: string; name: string | null; day_index: number; workout_plan_template_id: string | null };
type DayExerciseRow = { id: string; routine_day_id: string; workout_plan_template_exercise_id: string | null };

function revalidateAfterChange(routineId: string | null, sessionId: string) {
  revalidatePath("/today");
  revalidatePath(`/session/${sessionId}`);
  if (routineId) {
    revalidatePath(`/routines/${routineId}/edit`);
  }
  revalidateRoutinesViews();
}

/**
 * Reads what the "New working weight" sheet and the prompt need: each day in the session's routine with this exercise
 * (name, current weight, saved workout it is linked to), the exercise's step, and whether Re-test is available.
 */
export async function readWorkingWeightContextAction(payload: {
  sessionId: string;
  sessionExerciseId: string;
}): Promise<ActionResult<WorkingWeightContext>> {
  try {
    const supabase = await supabaseServer();
    const live = await loadLiveContext(supabase, payload);
    if (!live.ok || !live.data) {
      return live.ok ? { ok: false, error: GENERIC_ERROR } : live;
    }

    const context = live.data;
    const retestAvailable = isRoutineFindWeightEnabled();
    const { data: exerciseRow } = await supabase.from("exercises").select("name").eq("id", context.exerciseId).maybeSingle();
    const base = {
      routineDayExerciseId: context.routineDayExerciseId ?? "",
      exerciseId: context.exerciseId,
      exerciseName: exerciseRow?.name ?? "this exercise",
      unit: "lbs" as const,
      weight: context.sessionTarget.weightMax ?? context.sessionTarget.weightMin ?? context.sessionTarget.weight,
      setsLabel: null,
      days: [] as WorkingWeightDay[],
      linkedWorkouts: [] as WorkingWeightLinkedWorkout[],
      findWeight: false,
      retestAvailable: false,
      step: null,
    } satisfies WorkingWeightContext;

    if (!context.routineId || !context.routineDayExerciseId) {
      return { ok: true, data: base };
    }

    const repo = createNewWorkingWeightRepository({ supabase, userId: context.userId, routineId: context.routineId });
    const anchor = await repo.readAnchor(context.routineDayExerciseId);
    if (!anchor) {
      return { ok: true, data: base };
    }

    const sameDays = await repo.readSameExerciseDays(anchor);
    const dayExerciseIds = sameDays.map((day) => day.id);
    const [{ data: dayExercises }, { data: routineDays }] = await Promise.all([
      supabase
        .from("routine_day_exercises")
        .select("id, routine_day_id, workout_plan_template_exercise_id")
        .eq("user_id", context.userId)
        .in("id", dayExerciseIds),
      supabase
        .from("routine_days")
        .select("id, name, day_index, workout_plan_template_id")
        .eq("user_id", context.userId)
        .eq("routine_id", context.routineId),
    ]);

    const dayById = new Map(((routineDays ?? []) as DayRow[]).map((day) => [day.id, day]));
    const exerciseRowById = new Map(((dayExercises ?? []) as DayExerciseRow[]).map((row) => [row.id, row]));
    const templateIds = Array.from(new Set(((routineDays ?? []) as DayRow[]).map((day) => day.workout_plan_template_id).filter((id): id is string => Boolean(id))));
    const { data: templates } = templateIds.length > 0
      ? await supabase.from("workout_plan_templates").select("id, name").eq("user_id", context.userId).in("id", templateIds)
      : { data: [] as Array<{ id: string; name: string }> };
    const templateNameById = new Map((templates ?? []).map((template) => [template.id, template.name]));

    const days: WorkingWeightDay[] = sameDays
      .map((day) => {
        const exerciseRow = exerciseRowById.get(day.id);
        const routineDay = exerciseRow ? dayById.get(exerciseRow.routine_day_id) : undefined;
        const templateId = routineDay?.workout_plan_template_id && exerciseRow?.workout_plan_template_exercise_id
          ? routineDay.workout_plan_template_id
          : null;
        return {
          routineDayExerciseId: day.id,
          routineDayId: routineDay?.id ?? "",
          label: routineDay
            ? formatRoutineDayStableDisplayName({ name: routineDay.name, dayIndex: routineDay.day_index, startDate: null })
            : "Another day",
          weight: readPlanWeight(day.storedTarget),
          linkedWorkoutTemplateId: templateId,
          linkedWorkoutName: templateId ? (templateNameById.get(templateId) ?? null) : null,
          dayIndex: routineDay?.day_index ?? 0,
        };
      })
      .sort((left, right) => left.dayIndex - right.dayIndex)
      .map(({ dayIndex: _dayIndex, ...day }) => day);

    const linkedWorkouts = Array.from(
      new Map(days.filter((day) => day.linkedWorkoutTemplateId && day.linkedWorkoutName).map((day) => [day.linkedWorkoutTemplateId as string, { templateId: day.linkedWorkoutTemplateId as string, name: day.linkedWorkoutName as string }])).values(),
    );

    let findWeight = false;
    if (retestAvailable) {
      const { data: findRows } = await (supabase as unknown as FindWeightReadClient)
        .from("routine_day_exercises")
        .select("id, find_weight")
        .eq("user_id", context.userId)
        .in("id", [context.routineDayExerciseId]);
      findWeight = findRows?.[0]?.find_weight === true;
    }

    return {
      ok: true,
      data: {
        ...base,
        unit: anchor.storedTarget.weightUnit === "kg" ? "kg" : "lbs",
        weight: readPlanWeight(anchor.storedTarget) ?? base.weight,
        setsLabel: anchor.storedTarget.setsMin ? `${anchor.storedTarget.setsMax ?? anchor.storedTarget.setsMin} sets` : null,
        days,
        linkedWorkouts,
        findWeight,
        retestAvailable,
      },
    };
  } catch (error) {
    console.error("[session] working weight context failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: false, error: GENERIC_ERROR };
  }
}

/**
 * Makes a weight the new working weight. Scope "plan" changes the rest of today's sets and every day in the workout's own
 * routine that has this exercise (weight only; sets, reps and history stay), and, when asked, the linked saved workouts.
 * Scope "today" changes only the rest of today's sets and writes no event. Saving the same change twice writes nothing twice.
 */
export async function applyNewWorkingWeightAction(payload: {
  sessionId: string;
  sessionExerciseId: string;
  newWeight: number;
  scope: NewWorkingWeightScope;
  updateSavedWorkouts?: boolean;
}): Promise<ActionResult<WorkingWeightApplyResult>> {
  let supabase: Supabase | null = null;
  try {
    supabase = await supabaseServer();
    const live = await loadLiveContext(supabase, payload);
    if (!live.ok || !live.data) {
      return live.ok ? { ok: false, error: GENERIC_ERROR } : live;
    }
    const context = live.data;
    const newWeight = Number(payload.newWeight);
    if (!Number.isFinite(newWeight) || newWeight <= 0 || (payload.scope !== "plan" && payload.scope !== "today")) {
      return { ok: false, error: "Enter a weight above zero." };
    }

    const sessionWeight = context.sessionTarget.weightMax ?? context.sessionTarget.weightMin ?? context.sessionTarget.weight;

    if (payload.scope === "today" || !context.routineId || !context.routineDayExerciseId) {
      const sessionFrom = sessionWeight === newWeight ? null : await updateTodayTarget(supabase, context, newWeight);
      if (sessionWeight !== newWeight && !sessionFrom) {
        return { ok: false, error: GENERIC_ERROR };
      }
      revalidateAfterChange(context.routineId, context.sessionId);
      return {
        ok: true,
        data: {
          scope: "today",
          newWeight,
          oldWeight: sessionWeight,
          unit: "lbs",
          changes: [],
          templateChanges: [],
          sessionFrom,
          todayUpdated: sessionFrom !== null || sessionWeight === newWeight,
          alreadyApplied: sessionWeight === newWeight,
        },
      };
    }

    const repo = createNewWorkingWeightRepository({ supabase, userId: context.userId, routineId: context.routineId });
    const run = await runNewWorkingWeight(repo, {
      anchorRoutineDayExerciseId: context.routineDayExerciseId,
      sourceSessionId: context.sessionId,
      newWeight,
      reason: buildNewWorkingWeightReason(newWeight, "lbs"),
    });
    if (!run.ok) {
      return { ok: false, error: run.error };
    }

    const sessionFrom = sessionWeight === newWeight ? null : await updateTodayTarget(supabase, context, newWeight);
    const templateChanges = payload.updateSavedWorkouts
      ? await updateLinkedSavedWorkouts(supabase, context.userId, run.changes.map((change) => change.routineDayExerciseId), run.oldWeight, newWeight)
      : [];

    revalidateAfterChange(context.routineId, context.sessionId);
    return {
      ok: true,
      data: {
        scope: "plan",
        newWeight,
        oldWeight: run.oldWeight,
        unit: run.changes[0]?.fromTarget.weightUnit === "kg" ? "kg" : "lbs",
        changes: run.changes,
        templateChanges,
        sessionFrom,
        todayUpdated: sessionFrom !== null || sessionWeight === newWeight,
        alreadyApplied: run.alreadyApplied,
      },
    };
  } catch (error) {
    console.error("[session] new working weight failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Saved workouts are changed only when the person said yes; each row moves only while it still holds the old weight. */
async function updateLinkedSavedWorkouts(supabase: Supabase, userId: string, routineDayExerciseIds: string[], oldWeight: number | null, newWeight: number): Promise<WorkingWeightTemplateChange[]> {
  if (routineDayExerciseIds.length === 0) {
    return [];
  }
  const { data: rows } = await supabase
    .from("routine_day_exercises")
    .select("workout_plan_template_exercise_id")
    .eq("user_id", userId)
    .in("id", routineDayExerciseIds);
  const templateExerciseIds = Array.from(new Set((rows ?? []).map((row) => row.workout_plan_template_exercise_id).filter((id): id is string => Boolean(id))));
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

/** Puts every weight the change moved back, as long as nothing has edited it since (a later edit is never overwritten). */
export async function undoNewWorkingWeightAction(payload: {
  sessionId: string;
  sessionExerciseId: string;
  result: WorkingWeightApplyResult;
}): Promise<ActionResult> {
  try {
    const supabase = await supabaseServer();
    const live = await loadLiveContext(supabase, payload);
    if (!live.ok || !live.data) {
      return live.ok ? { ok: false, error: GENERIC_ERROR } : live;
    }
    const context = live.data;
    const result = payload.result;

    if (result.changes.length > 0) {
      if (!context.routineId) {
        return { ok: false, error: GENERIC_ERROR };
      }
      const repo = createNewWorkingWeightRepository({ supabase, userId: context.userId, routineId: context.routineId });
      const undone = await runUndoNewWorkingWeight(repo, {
        sourceSessionId: context.sessionId,
        changes: result.changes,
        reason: "Put the weight back.",
      });
      if (!undone.ok) {
        return { ok: false, error: undone.error };
      }
    }

    for (const change of result.templateChanges) {
      await supabase
        .from("workout_plan_template_exercises")
        .update({ target_weight: change.from, updated_at: new Date().toISOString() })
        .eq("id", change.templateExerciseId)
        .eq("user_id", context.userId)
        .eq("target_weight", change.to);
    }

    if (result.sessionFrom) {
      await restoreTodayTarget(supabase, context, result.sessionFrom, result.newWeight);
    }

    revalidateAfterChange(context.routineId, context.sessionId);
    return { ok: true };
  } catch (error) {
    console.error("[session] undo new working weight failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: false, error: GENERIC_ERROR };
  }
}

/** Re-test: flags the exercise so its next appearance starts with a find-your-weight test set. Does nothing while the flag is off. */
export async function retestWorkingWeightAction(payload: {
  sessionId: string;
  sessionExerciseId: string;
  retest: boolean;
}): Promise<ActionResult> {
  if (!isRoutineFindWeightEnabled()) {
    return { ok: false, error: "Re-test is not available yet." };
  }

  try {
    const supabase = await supabaseServer();
    const live = await loadLiveContext(supabase, payload);
    if (!live.ok || !live.data) {
      return live.ok ? { ok: false, error: GENERIC_ERROR } : live;
    }
    const context = live.data;
    if (!context.routineDayExerciseId) {
      return { ok: false, error: "This exercise is not part of your plan." };
    }

    const { data, error } = await (supabase as unknown as FindWeightWriteClient)
      .from("routine_day_exercises")
      .update({ find_weight: payload.retest })
      .eq("id", context.routineDayExerciseId)
      .eq("user_id", context.userId)
      .select("id");
    if (error || (data?.length ?? 0) !== 1) {
      return { ok: false, error: GENERIC_ERROR };
    }

    revalidateAfterChange(context.routineId, context.sessionId);
    return { ok: true };
  } catch (error) {
    console.error("[session] re-test failed", { message: error instanceof Error ? error.message : "unknown" });
    return { ok: false, error: GENERIC_ERROR };
  }
}

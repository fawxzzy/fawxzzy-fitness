// History overview loader (v6 PR 10): one bounded read for the numbers above the workout list. Completed workouts of the
// last 365 days only, work sets only, and it never throws: an error gives null and the page simply skips the block.
import type { OverviewExercise, OverviewSession } from "@/lib/history-overview-v6";

type SupabaseLike = { from: (table: string) => any };

const WINDOW_DAYS = 365;
const MAX_SET_ROWS = 20000;
const EXERCISE_CHUNK = 150;

type SetRow = {
  weight: number | null;
  reps: number | null;
  is_warmup: boolean | null;
  session_exercise:
    | { id: string; session_id: string; exercise_id: string; is_skipped: boolean | null; session: { performed_at: string; status: string } | { performed_at: string; status: string }[] | null }
    | Array<{ id: string; session_id: string; exercise_id: string; is_skipped: boolean | null; session: { performed_at: string; status: string } | { performed_at: string; status: string }[] | null }>
    | null;
};

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function loadHistoryOverviewSessions(args: { supabase: SupabaseLike; userId: string; now: string }): Promise<OverviewSession[] | null> {
  try {
    const since = new Date(Date.parse(args.now) - WINDOW_DAYS * 86_400_000).toISOString();
    const { data: setData, error } = await args.supabase
      .from("sets")
      .select("weight, reps, is_warmup, session_exercise:session_exercises!inner(id, session_id, exercise_id, is_skipped, session:sessions!inner(performed_at, status))")
      .eq("user_id", args.userId)
      .eq("session_exercise.session.status", "completed")
      .gte("session_exercise.session.performed_at", since)
      .limit(MAX_SET_ROWS);
    if (error) return null;

    const rows = (Array.isArray(setData) ? setData : []) as SetRow[];
    const exerciseIds = Array.from(new Set(rows.map((row) => one(row.session_exercise)?.exercise_id).filter((id): id is string => Boolean(id))));
    const exerciseById = new Map<string, { name: string; primary_muscle: string | null; primary_muscles: string[] | null; secondary_muscles: string[] | null }>();
    for (let index = 0; index < exerciseIds.length; index += EXERCISE_CHUNK) {
      const { data } = await args.supabase
        .from("exercises")
        .select("id, name, primary_muscle, primary_muscles, secondary_muscles")
        .in("id", exerciseIds.slice(index, index + EXERCISE_CHUNK));
      for (const exercise of (Array.isArray(data) ? data : []) as Array<{ id: string; name: string; primary_muscle: string | null; primary_muscles: string[] | null; secondary_muscles: string[] | null }>) {
        exerciseById.set(exercise.id, exercise);
      }
    }

    const sessions = new Map<string, { performedAt: string; exercises: Map<string, OverviewExercise> }>();
    for (const row of rows) {
      const link = one(row.session_exercise);
      const session = one(link?.session);
      if (!link || !session || link.is_skipped) continue;
      const bucket = sessions.get(link.session_id) ?? { performedAt: session.performed_at, exercises: new Map<string, OverviewExercise>() };
      sessions.set(link.session_id, bucket);
      const exercise = exerciseById.get(link.exercise_id);
      const entry = bucket.exercises.get(link.id) ?? {
        exerciseId: link.exercise_id,
        name: exercise?.name ?? "Exercise",
        muscle: {
          primary_muscle: exercise?.primary_muscle ?? null,
          primary_muscles: exercise?.primary_muscles ?? null,
          secondary_muscles: exercise?.secondary_muscles ?? null,
        },
        sets: [],
      };
      entry.sets.push({ weight: row.weight, reps: row.reps, isWarmup: Boolean(row.is_warmup) });
      bucket.exercises.set(link.id, entry);
    }

    return Array.from(sessions.entries()).map(([id, value]) => ({ id, performedAt: value.performedAt, exercises: Array.from(value.exercises.values()) }));
  } catch {
    return null;
  }
}

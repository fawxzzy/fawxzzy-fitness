import { isSetFeel, isSetFlag, type SetFeel, type SetFlag } from "@/components/session/setListRows";
import { isSetFeelPersistenceEnabled } from "@/lib/session-set-feel-flag";

type FeelRow = { id: string; feel: string | null; flag: string | null };
type FeelReadClient = {
  from: (table: "sets") => {
    select: (columns: string) => {
      in: (column: string, values: string[]) => {
        eq: (column: string, value: string) => Promise<{ data: FeelRow[] | null; error: { message: string } | null }>;
      };
    };
  };
};

export type SavedSetFeel = { feels: Record<string, SetFeel>; flags: Record<string, SetFlag> };

/** Pure: keeps only rows whose values are known (an unexpected stored value is ignored, never shown). */
export function toSavedSetFeel(rows: readonly FeelRow[]): SavedSetFeel {
  const feels: Record<string, SetFeel> = {};
  const flags: Record<string, SetFlag> = {};
  for (const row of rows) {
    if (isSetFeel(row.feel)) feels[row.id] = row.feel;
    if (isSetFlag(row.flag)) flags[row.id] = row.flag;
  }
  return { feels, flags };
}

/**
 * Reads the saved feel / flag of this workout's sets. Returns empty without touching the database while the flag is off;
 * a read error also returns empty (the screen just starts without the saved answers).
 */
export async function getSavedSetFeelForSession(
  supabase: unknown,
  input: { userId: string; sessionExerciseIds: readonly string[] },
): Promise<SavedSetFeel> {
  if (!isSetFeelPersistenceEnabled() || input.sessionExerciseIds.length === 0) {
    return { feels: {}, flags: {} };
  }
  const { data, error } = await (supabase as FeelReadClient)
    .from("sets")
    .select("id,feel,flag")
    .in("session_exercise_id", [...input.sessionExerciseIds])
    .eq("user_id", input.userId);
  if (error || !data) {
    return { feels: {}, flags: {} };
  }
  return toSavedSetFeel(data);
}

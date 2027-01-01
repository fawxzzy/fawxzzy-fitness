import { parseFeatureFlagValue } from "@/lib/feature-flags";

/**
 * The ONE flag for saving per-set feel (v6 PR 8). Off unless the env var is set to a true value, so production stays
 * off: the database columns `sets.feel` / `sets.flag` (supabase/migrations/20261231000000_sets_feel_flag_v1.sql) are
 * written but NOT applied, and every read or write of them goes through this check. With the flag off the "How was it?"
 * row still works on screen and still rolls up into the per-exercise feedback (which has its own columns); nothing
 * touches the new columns. The emulation run and local dev turn it on with the env var.
 *
 * Note: `sets.rpe` is a numeric effort value from the logger, a different thing from Easy / Good / Hard, so it is not reused.
 */
export const SET_FEEL_PERSISTENCE_FLAG_ENV = "FITNESS_FLAG_SET_FEEL_PERSISTENCE";

export function isSetFeelPersistenceEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return parseFeatureFlagValue(env[SET_FEEL_PERSISTENCE_FLAG_ENV]) ?? false;
}

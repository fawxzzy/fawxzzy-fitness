import { parseFeatureFlagValue } from "@/lib/feature-flags";

/**
 * The ONE flag for "Re-test" (v6 PR 9): saving that an exercise should start with a find-your-weight test set. Off unless
 * the env var is set to a true value, so production stays off: the column `routine_day_exercises.find_weight`
 * (supabase/migrations/20270101000000_routine_day_exercise_find_weight_v1.sql) is written but NOT applied, and every read
 * or write of it goes through this check. With the flag off the Re-test button is hidden and nothing names the column.
 * The emulation run and local dev turn it on with the env var.
 */
export const ROUTINE_FIND_WEIGHT_FLAG_ENV = "FITNESS_FLAG_FIND_WEIGHT_PERSISTENCE";

export function isRoutineFindWeightEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return parseFeatureFlagValue(env[ROUTINE_FIND_WEIGHT_FLAG_ENV]) ?? false;
}

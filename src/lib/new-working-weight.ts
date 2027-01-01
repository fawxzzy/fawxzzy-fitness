// New working weight (v6 PR 9): the pure rules. When a person lifts clearly more than the plan, the workout asks once
// whether that should become the plan. Everything that decides "ask or not", what the choices change, and what the new
// target looks like lives here so it can be tested without a browser or a database. The write itself reuses the repo's
// target writer (progression-target-mutation.ts) and is orchestrated in new-working-weight-run.ts.
import { applyTargetMutation } from "@/lib/progression-target-mutation";
import type { ProgressionTargetPlan } from "@/lib/progression-playbooks";
import { formatRuleNumber, formatRuleUnit, formatRuleWeight, type RuleWeightUnit } from "@/lib/progression-rule-words";

/** Zac's pick (2026-12-31 handoff, open question 3): keep the 110% threshold. */
export const NEW_WORKING_WEIGHT_THRESHOLD = 1.1;

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export type NewWorkingWeightSetCheck = {
  weight: number | null | undefined;
  reps: number | null | undefined;
  isWarmup: boolean;
};

/**
 * Should the workout ask "Make 225 lb your new working weight?" after this set?
 * Yes when a working set (warm-ups never count) is at least 110% of the planned weight AND reaches the bottom of the rep
 * range, and it has not been asked for this exercise in this workout yet. An exercise flagged "find your weight" asks on
 * any working set that reaches the bottom of the range at a different weight, because that set was the test.
 */
export function shouldAskNewWorkingWeight(args: {
  set: NewWorkingWeightSetCheck;
  planWeight: number | null | undefined;
  repsMin: number | null | undefined;
  alreadyAsked: boolean;
  findWeight?: boolean;
}): boolean {
  if (args.alreadyAsked || args.set.isWarmup) {
    return false;
  }

  const weight = args.set.weight;
  const reps = args.set.reps;
  if (!isPositive(weight) || !isPositive(reps)) {
    return false;
  }

  const floor = isPositive(args.repsMin) ? args.repsMin : 1;
  if (reps < floor) {
    return false;
  }

  if (args.findWeight === true) {
    return !isPositive(args.planWeight) || weight !== args.planWeight;
  }

  if (!isPositive(args.planWeight)) {
    return false;
  }

  // 1e-9: 150 x 1.1 is 165.00000000000003 in floating point, and 165 must count as 110%.
  return weight >= args.planWeight * NEW_WORKING_WEIGHT_THRESHOLD - 1e-9;
}

export type WeightStepChip = { multiplier: 2 | 4 | 8; amount: number; label: string };

/** The +/- chips on the New working weight sheet: two, four and eight steps of this exercise's own step, labelled in weight. */
export function buildWeightStepChips(step: number | null | undefined, unit: RuleWeightUnit | null | undefined): WeightStepChip[] {
  const base = isPositive(step) ? step : unit === "kg" ? 2.5 : 5;
  return ([2, 4, 8] as const).map((multiplier) => {
    const amount = Number((base * multiplier).toFixed(3));
    return { multiplier, amount, label: `${formatRuleNumber(amount)} ${formatRuleUnit(unit)}` };
  });
}

/** Move a weight by a step, never below one step (a weight of 0 is not a working weight). */
export function nudgeWeight(current: number, delta: number, floor = 0.5) {
  return Math.max(floor, Number((current + delta).toFixed(3)));
}

export type WorkingWeightDay = {
  routineDayExerciseId: string;
  routineDayId: string;
  /** "Mon Push", the way the day is named elsewhere. */
  label: string;
  weight: number | null;
  /** Set when the day is linked to a saved workout. */
  linkedWorkoutTemplateId: string | null;
  linkedWorkoutName: string | null;
};

export type WorkingWeightLinkedWorkout = { templateId: string; name: string };

export type WorkingWeightContext = {
  routineDayExerciseId: string;
  exerciseId: string;
  exerciseName: string;
  unit: RuleWeightUnit;
  weight: number | null;
  setsLabel: string | null;
  days: WorkingWeightDay[];
  linkedWorkouts: WorkingWeightLinkedWorkout[];
  /** True when Re-test is already set for this exercise. */
  findWeight: boolean;
  /** False when the database column behind Re-test is not switched on yet; the button is then hidden. */
  retestAvailable: boolean;
  /** The step (in weight) this exercise moves by, for the chips. */
  step: number | null;
};

export type NewWorkingWeightScope = "plan" | "today";

export type WorkingWeightChange = {
  routineDayExerciseId: string;
  fromTarget: ProgressionTargetPlan;
  toTarget: ProgressionTargetPlan;
};

export type WorkingWeightTemplateChange = { templateExerciseId: string; from: number | null; to: number };

export type WorkingWeightApplyResult = {
  scope: NewWorkingWeightScope;
  newWeight: number;
  oldWeight: number | null;
  unit: RuleWeightUnit;
  /** The routine days that were changed (empty when it was already applied, or for Just for today). */
  changes: WorkingWeightChange[];
  templateChanges: WorkingWeightTemplateChange[];
  /** The open workout's own target for this exercise, as it was before (for Undo), or null when it was not changed. */
  sessionFrom: { weightMin: number | null; weightMax: number | null; weightUnit: string | null } | null;
  todayUpdated: boolean;
  /** True when the same change had already been saved (a double tap), so nothing was written twice. */
  alreadyApplied: boolean;
};

export type WhatChangesLine = { id: string; text: string };

/**
 * The "what changes" list under the new weight: the rest of today's sets, then each day with this exercise, then the
 * promises (sets and reps stay, history stays). Plain words, no jargon.
 */
export function buildWhatChanges(args: {
  scope: NewWorkingWeightScope;
  newWeight: number;
  unit: RuleWeightUnit;
  days: Array<Pick<WorkingWeightDay, "label" | "routineDayExerciseId">>;
  remainingSetsToday: number | null;
  /** True when the person chose to update the saved workouts too. */
  updateSavedWorkouts?: boolean;
  linkedWorkoutNames?: string[];
}): WhatChangesLine[] {
  const weight = formatRuleWeight(args.newWeight, args.unit);
  const lines: WhatChangesLine[] = [];
  const remaining = args.remainingSetsToday;
  lines.push({
    id: "today",
    text: remaining === null || remaining > 0
      ? `The rest of your sets today use ${weight}.`
      : `Today's sets stay as you logged them.`,
  });

  if (args.scope === "plan") {
    if (args.days.length === 0) {
      lines.push({ id: "plan", text: "Your plan uses this weight from now on." });
    } else {
      for (const day of args.days) {
        lines.push({ id: `day:${day.routineDayExerciseId}`, text: `${day.label}: ${weight}, from now on.` });
      }
    }
    const names = args.linkedWorkoutNames ?? [];
    if (names.length > 0) {
      lines.push({
        id: "saved",
        text: args.updateSavedWorkouts
          ? `Saved workouts updated too: ${names.join(", ")}.`
          : `Saved workouts stay as they are: ${names.join(", ")}.`,
      });
    }
  } else {
    lines.push({ id: "plan", text: "Your plan does not change." });
  }

  lines.push({ id: "same", text: "Sets and reps stay the same. Your history is never changed." });
  return lines;
}

/**
 * The target a day holds after its weight changes. Only the weight moves. For an increase this goes through the repo's own
 * target writer (increase_load with the exact difference as the step, so no auto-promotion cap applies); a decrease or a
 * writer result that is not exactly the asked weight falls back to setting the weight directly.
 */
export function buildWorkingWeightTarget(plan: ProgressionTargetPlan, newWeight: number): ProgressionTargetPlan {
  const current = plan.weightMax ?? plan.weightMin ?? null;
  const direct: ProgressionTargetPlan = { ...plan, weightMin: newWeight, weightMax: newWeight };
  if (!isPositive(current) || newWeight <= current) {
    return direct;
  }

  const mutation = applyTargetMutation({
    targetMutation: "increase_load",
    plan,
    loadStep: Number((newWeight - current).toFixed(3)),
    maxAutoPromotionSteps: 1,
  });
  const proposed = mutation?.proposedTarget ?? null;
  const written = proposed ? (proposed.weightMax ?? proposed.weightMin ?? null) : null;
  if (!proposed || written === null || Math.abs(written - newWeight) > 1e-9) {
    return direct;
  }

  // Only the weight may move: sets, reps, time and distance come back exactly as they were.
  return {
    ...plan,
    weightMin: proposed.weightMin ?? newWeight,
    weightMax: proposed.weightMax ?? newWeight,
  };
}

/** The weight a plan holds, or null for a bodyweight / cardio row. */
export function readPlanWeight(plan: Pick<ProgressionTargetPlan, "weightMin" | "weightMax">): number | null {
  const value = plan.weightMax ?? plan.weightMin ?? null;
  return isPositive(value) ? value : null;
}

export function buildNewWorkingWeightReason(newWeight: number, unit: RuleWeightUnit) {
  return `Made ${formatRuleWeight(newWeight, unit)} the working weight.`;
}

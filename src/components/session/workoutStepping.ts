import { resolveWeightStep, sanitizeDecimalInput, stepNumericValue } from "@/components/ui/measurements/numericFieldPolicy";

/**
 * Step rules for the big workout steppers. They match what MeasurementPanelV2's edge buttons already did, so moving to
 * the big steppers changes the look and the hold-to-repeat, not the numbers: reps go by 1 and empty out at 1 going
 * down, weight goes by the unit's step (2.5 lb, 1 kg) on its grid.
 */
export function stepReps(current: string, direction: 1 | -1): string {
  const parsed = Number.parseInt(current ?? "", 10);
  if (direction > 0) {
    return String((Number.isFinite(parsed) ? parsed : 0) + 1);
  }
  if (!Number.isFinite(parsed) || parsed <= 1) {
    return "";
  }
  return String(parsed - 1);
}

export function stepWeight(current: string, direction: 1 | -1, unit: string): string {
  return stepNumericValue(current, resolveWeightStep(unit), direction);
}

export function sanitizeRepsInput(raw: string): string {
  return raw.replace(/\D+/g, "");
}

export { sanitizeDecimalInput as sanitizeWeightInput };

/** True when the active metrics are exactly reps and/or weight, the only case the big steppers cover. */
export function usesBigSteppers(metrics: { reps: boolean; weight: boolean; time: boolean; distance: boolean; calories: boolean }): boolean {
  return (metrics.reps || metrics.weight) && !metrics.time && !metrics.distance && !metrics.calories;
}

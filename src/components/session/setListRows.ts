import type { SessionQuickLogTarget } from "@/lib/session-quick-log";

/**
 * Set list model for the workout screen (v6 PR 8, handoff 3.5). Pure, so the row states are unit-testable:
 * done sets (green number, their feel, delete with Undo), warm-ups (amber W), the set that is up now (breathing ring),
 * later sets ("To do" plus their target) and the set that was just logged (it pops once).
 */

export type SetFeel = "easy" | "good" | "hard";
export type SetFlag = "pain" | "form";

export const SET_FEEL_VALUES: readonly SetFeel[] = ["easy", "good", "hard"];
export const SET_FLAG_VALUES: readonly SetFlag[] = ["pain", "form"];

export function isSetFeel(value: unknown): value is SetFeel {
  return value === "easy" || value === "good" || value === "hard";
}

export function isSetFlag(value: unknown): value is SetFlag {
  return value === "pain" || value === "form";
}

export function describeSetFeel(feel: SetFeel): string {
  return feel === "easy" ? "Easy" : feel === "good" ? "Good" : "Hard";
}

export function describeSetFlag(flag: SetFlag): string {
  return flag === "pain" ? "Pain" : "Form";
}

export type SetListInputSet = {
  stableId: string;
  isWarmup: boolean;
};

export type SetListRow =
  | {
    kind: "done" | "warmup";
    key: string;
    stableId: string;
    /** "1", "2" ... for working sets and "W" for warm-ups. */
    numberLabel: string;
    /** 1-based position among working sets, null for warm-ups. */
    setNumber: number | null;
    feel: SetFeel | null;
    flag: SetFlag | null;
    justLogged: boolean;
  }
  | {
    kind: "current";
    key: string;
    setNumber: number;
    numberLabel: string;
    /** "10 x 165 lb" or null when the plan has no target for this set. */
    targetLabel: string | null;
  }
  | {
    kind: "todo";
    key: string;
    setNumber: number;
    numberLabel: string;
    targetLabel: string | null;
  };

export const MAX_TODO_ROWS = 12;

export function buildSetListRows(args: {
  sets: readonly SetListInputSet[];
  /** Sets waiting for their delete to commit (Undo window): not shown, not counted. */
  hiddenIds?: ReadonlySet<string>;
  feels?: Readonly<Record<string, SetFeel | null | undefined>>;
  flags?: Readonly<Record<string, SetFlag | null | undefined>>;
  justLoggedId?: string | null;
  /** The planned number of working sets (targetSetsMax, else targetSetsMin); 0 or null = no plan. */
  plannedSets: number | null | undefined;
  /** Target for the set at this absolute index (warm-ups count), or null. */
  targetLabelFor?: (absoluteIndex: number) => string | null;
  /** False hides the up-now row (for example a finished workout). */
  showCurrent?: boolean;
}): SetListRow[] {
  const hidden = args.hiddenIds ?? new Set<string>();
  const visible = args.sets.filter((set) => !hidden.has(set.stableId));
  const rows: SetListRow[] = [];
  let workingCount = 0;

  for (const set of visible) {
    const feel = args.feels?.[set.stableId] ?? null;
    const flag = args.flags?.[set.stableId] ?? null;
    if (set.isWarmup) {
      rows.push({
        kind: "warmup",
        key: set.stableId,
        stableId: set.stableId,
        numberLabel: "W",
        setNumber: null,
        feel,
        flag,
        justLogged: args.justLoggedId === set.stableId,
      });
      continue;
    }
    workingCount += 1;
    rows.push({
      kind: "done",
      key: set.stableId,
      stableId: set.stableId,
      numberLabel: String(workingCount),
      setNumber: workingCount,
      feel,
      flag,
      justLogged: args.justLoggedId === set.stableId,
    });
  }

  if (args.showCurrent === false) {
    return rows;
  }

  const planned = Math.max(0, Math.floor(args.plannedSets ?? 0));
  const targetFor = args.targetLabelFor ?? (() => null);
  const currentNumber = workingCount + 1;
  rows.push({
    kind: "current",
    key: `current-${currentNumber}`,
    setNumber: currentNumber,
    numberLabel: String(currentNumber),
    targetLabel: targetFor(visible.length),
  });

  const remainingAfterCurrent = Math.min(MAX_TODO_ROWS, Math.max(0, planned - currentNumber));
  for (let offset = 1; offset <= remainingAfterCurrent; offset += 1) {
    const number = currentNumber + offset;
    rows.push({
      kind: "todo",
      key: `todo-${number}`,
      setNumber: number,
      numberLabel: String(number),
      targetLabel: targetFor(visible.length + offset),
    });
  }
  return rows;
}

/** "10 x 165 lb" from a quick-log target (reps and weight only; other metrics return null so the caller falls back). */
export function formatRepsWeightTarget(target: SessionQuickLogTarget | null | undefined, fallbackUnit: string): string | null {
  if (!target) {
    return null;
  }
  const reps = target.repsMax ?? target.repsMin;
  const weight = target.weightMax ?? target.weightMin;
  const unit = target.weightUnit === "kg" ? "kg" : target.weightUnit === "lbs" ? "lb" : (fallbackUnit === "kg" ? "kg" : "lb");
  const hasReps = typeof reps === "number" && Number.isFinite(reps) && reps > 0;
  const hasWeight = typeof weight === "number" && Number.isFinite(weight) && weight > 0;
  if (hasReps && hasWeight) {
    return `${reps} x ${weight} ${unit}`;
  }
  if (hasReps) {
    return `${reps} reps`;
  }
  if (hasWeight) {
    return `${weight} ${unit}`;
  }
  return null;
}

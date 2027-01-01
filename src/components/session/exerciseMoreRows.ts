/**
 * Rows of the workout "More" sheet for the open exercise (v6 PR 8, handoff 3.5). Pure: which rows show, in what order,
 * and which are disabled. The sheet component renders them and SessionExerciseFocus supplies the handlers; a row whose
 * handler is missing is not offered at all (no dead buttons).
 *
 * Order: About, New working weight, Swap, Timer, Skip, Add another, Remove.
 */
export type ExerciseMoreRowId = "about" | "new-working-weight" | "swap" | "timer" | "skip" | "add" | "remove";

export type ExerciseMoreRow = {
  id: ExerciseMoreRowId;
  label: string;
  tone: "default" | "danger";
  disabled: boolean;
  /** "link" rows navigate (Add another exercise); everything else is a button. */
  kind: "button" | "link";
};

export type ExerciseMoreInput = {
  hasAbout: boolean;
  /** PR 9 EXTENSION POINT: true when the workout screen can open New working weight from here (v6 PR 9 sets it when the actions are passed). */
  hasNewWorkingWeight: boolean;
  /** Swap is offered only while no set is logged and the screen is online (same guard as Remove). */
  canSwap: boolean;
  hasTimerToggle: boolean;
  timerVisible: boolean;
  timerInactive: boolean;
  skipped: boolean;
  skipPending: boolean;
  skipDisabled: boolean;
  hasAdd: boolean;
  canRemove: boolean;
  removeInactive: boolean;
};

export function buildExerciseMoreRows(input: ExerciseMoreInput): ExerciseMoreRow[] {
  const rows: ExerciseMoreRow[] = [];
  if (input.hasAbout) {
    rows.push({ id: "about", label: "About this exercise", tone: "default", disabled: false, kind: "button" });
  }
  if (input.hasNewWorkingWeight) {
    rows.push({ id: "new-working-weight", label: "New working weight", tone: "default", disabled: false, kind: "button" });
  }
  if (input.canSwap) {
    rows.push({ id: "swap", label: "Swap exercise", tone: "default", disabled: input.removeInactive, kind: "button" });
  }
  if (input.hasTimerToggle) {
    rows.push({ id: "timer", label: input.timerVisible ? "Hide timer" : "Show timer", tone: "default", disabled: input.timerInactive, kind: "button" });
  }
  rows.push({
    id: "skip",
    label: input.skipPending ? "Saving..." : input.skipped ? "Bring it back" : "Skip for today",
    tone: "default",
    disabled: input.skipPending || input.skipDisabled,
    kind: "button",
  });
  if (input.hasAdd) {
    rows.push({ id: "add", label: "Add another exercise", tone: "default", disabled: false, kind: "link" });
  }
  if (input.canRemove) {
    rows.push({ id: "remove", label: "Remove from workout", tone: "danger", disabled: input.removeInactive, kind: "button" });
  }
  return rows;
}

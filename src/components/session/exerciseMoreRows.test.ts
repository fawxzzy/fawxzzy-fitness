import assert from "node:assert/strict";
import test from "node:test";
import { buildExerciseMoreRows, type ExerciseMoreInput } from "./exerciseMoreRows";

const base: ExerciseMoreInput = {
  hasAbout: true,
  hasNewWorkingWeight: false,
  canSwap: true,
  hasTimerToggle: true,
  timerVisible: false,
  timerInactive: false,
  skipped: false,
  skipPending: false,
  skipDisabled: false,
  hasAdd: true,
  canRemove: true,
  removeInactive: false,
};

test("full sheet, in order, with New working weight shows only when the screen wires it (PR 9)", () => {
  assert.deepEqual(buildExerciseMoreRows(base).map((row) => row.id), ["about", "swap", "timer", "skip", "add", "remove"]);
  assert.deepEqual(
    buildExerciseMoreRows({ ...base, hasNewWorkingWeight: true }).map((row) => row.id),
    ["about", "new-working-weight", "swap", "timer", "skip", "add", "remove"],
  );
});

test("Skip reads Skip for today / Bring it back / Saving... and the timer row follows its state", () => {
  assert.equal(buildExerciseMoreRows(base).find((row) => row.id === "skip")?.label, "Skip for today");
  assert.equal(buildExerciseMoreRows({ ...base, skipped: true }).find((row) => row.id === "skip")?.label, "Bring it back");
  const pending = buildExerciseMoreRows({ ...base, skipPending: true }).find((row) => row.id === "skip");
  assert.equal(pending?.label, "Saving...");
  assert.equal(pending?.disabled, true);
  assert.equal(buildExerciseMoreRows({ ...base, timerVisible: true }).find((row) => row.id === "timer")?.label, "Hide timer");
  assert.equal(buildExerciseMoreRows(base).find((row) => row.id === "timer")?.label, "Show timer");
});

test("rows without a handler are not offered; Remove is the only danger row; Add is a link", () => {
  const rows = buildExerciseMoreRows({ ...base, hasAbout: false, canSwap: false, hasTimerToggle: false, hasAdd: false, canRemove: false });
  assert.deepEqual(rows.map((row) => row.id), ["skip"]);
  const full = buildExerciseMoreRows(base);
  assert.deepEqual(full.filter((row) => row.tone === "danger").map((row) => row.id), ["remove"]);
  assert.equal(full.find((row) => row.id === "add")?.kind, "link");
});

test("copy stays inside the v6 word list", () => {
  const labels = buildExerciseMoreRows({ ...base, hasNewWorkingWeight: true }).map((row) => row.label).join(" ");
  assert.doesNotMatch(labels, /1RM|volume|back-off|failure|split|calibration|cycle review/i);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Regression (FF-V6-8, seen by eye in the emulation shots): a text input's own width (size 20 at 40 px type, 449 px) widened the
// grid track and the flex row, so each stepper was 573 px on a 393 px phone and the plus buttons sat off screen inside a clipping card.
// jsdom has no layout, so pin the three constraints that stop it; the emulation driver `workout-v6` measures the real boxes.
const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

test("workout steppers cannot be widened by their input's intrinsic width", () => {
  const block = read("./WorkoutStepperBlock.tsx");
  const stepper = read("./WorkoutValueStepper.tsx");

  assert.match(block, /data-workout-entry="true"[^>]*grid-cols-\[minmax\(0,1fr\)\]/, "the entry grid track may shrink below its content");
  assert.match(block, /className="flex min-w-0 items-start gap-3"/, "the stepper row may shrink below its content");
  assert.match(stepper, /className="ds-num w-0 min-w-0 flex-1/, "the value input takes the leftover room, not its default width");
  assert.match(stepper, /className="flex min-w-0 items-center justify-between/, "the stepper's button row may shrink");
});

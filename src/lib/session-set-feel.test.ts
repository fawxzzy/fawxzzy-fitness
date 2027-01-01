import assert from "node:assert/strict";
import test from "node:test";
import { rollUpSetFeel } from "./session-set-feel";

test("nothing answered rolls up to nothing", () => {
  assert.equal(rollUpSetFeel([], []), null);
});

test("pain beats form beats the feel majority", () => {
  assert.equal(rollUpSetFeel(["easy", "easy"], ["pain", "form"]), "pain_flag");
  assert.equal(rollUpSetFeel(["easy", "easy"], ["form"]), "form_breakdown");
  assert.equal(rollUpSetFeel([], ["pain"]), "pain_flag", "a flag alone still counts");
});

test("feel majority: half or more Hard is too hard, half or more Easy is too easy, Hard wins a tie", () => {
  assert.equal(rollUpSetFeel(["hard", "good", "good"]), "completed_as_planned", "one Hard in three is not half");
  assert.equal(rollUpSetFeel(["hard", "good"]), "too_hard");
  assert.equal(rollUpSetFeel(["easy", "easy", "good"]), "too_easy");
  assert.equal(rollUpSetFeel(["easy", "hard"]), "too_hard");
  assert.equal(rollUpSetFeel(["good", "good", "good"]), "completed_as_planned");
});

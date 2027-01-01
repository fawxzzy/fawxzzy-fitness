import assert from "node:assert/strict";
import test from "node:test";
import { isSwipeIgnoredTarget, resolveSwipe, resolveSwipeTarget } from "./workoutSwipe";

test("a quick, mostly horizontal drag swipes; left is next and right is previous", () => {
  assert.equal(resolveSwipe({ dx: -90, dy: 10, durationMs: 200 }), "next");
  assert.equal(resolveSwipe({ dx: 90, dy: -10, durationMs: 200 }), "previous");
});

test("short, slow, diagonal, vertical or non-finite drags never swipe", () => {
  assert.equal(resolveSwipe({ dx: -40, dy: 0, durationMs: 100 }), null, "too short");
  assert.equal(resolveSwipe({ dx: -120, dy: 0, durationMs: 900 }), null, "too slow (a held drag)");
  assert.equal(resolveSwipe({ dx: -100, dy: 80, durationMs: 200 }), null, "diagonal");
  assert.equal(resolveSwipe({ dx: -20, dy: 160, durationMs: 200 }), null, "scrolling");
  assert.equal(resolveSwipe({ dx: Number.NaN, dy: 0, durationMs: 100 }), null);
});

test("the target skips skipped exercises and stops at both ends", () => {
  const items = [
    { id: "a", isSkipped: false },
    { id: "b", isSkipped: true },
    { id: "c", isSkipped: false },
    { id: "d", isSkipped: true },
  ];
  assert.equal(resolveSwipeTarget(items, "a", "next"), "c");
  assert.equal(resolveSwipeTarget(items, "c", "previous"), "a");
  assert.equal(resolveSwipeTarget(items, "c", "next"), null, "the trailing skipped exercise is not a target and there is no wrap");
  assert.equal(resolveSwipeTarget(items, "a", "previous"), null);
  assert.equal(resolveSwipeTarget(items, null, "next"), null, "nothing open");
  assert.equal(resolveSwipeTarget(items, "zzz", "next"), null);
});

test("touches that start in a field, slider or data-no-swipe area are ignored", () => {
  const made = (matches: boolean) => ({ closest: () => (matches ? {} : null) }) as unknown as EventTarget;
  assert.equal(isSwipeIgnoredTarget(made(true)), true);
  assert.equal(isSwipeIgnoredTarget(made(false)), false);
  assert.equal(isSwipeIgnoredTarget(null), false);
});

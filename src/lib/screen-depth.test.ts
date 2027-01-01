import test from "node:test";
import assert from "node:assert/strict";
import {
  SCREEN_DEPTH,
  SCREEN_SLIDE_PX,
  getEnterMotion,
  getScreenDepth,
  getStepTransitionKind,
  getTransitionKind,
} from "@/lib/screen-depth";

test("screen depth follows the handoff ladder", () => {
  assert.equal(getScreenDepth("/welcome"), SCREEN_DEPTH.welcome);
  assert.equal(getScreenDepth("/curated-onboarding"), SCREEN_DEPTH.questions);
  for (const main of ["/today", "/history", "/routines", "/settings"]) {
    assert.equal(getScreenDepth(main), SCREEN_DEPTH.main, main);
  }
  assert.equal(getScreenDepth("/session/abc"), SCREEN_DEPTH.editor);
  assert.equal(getScreenDepth("/routines/r1/edit"), SCREEN_DEPTH.editor);
  assert.equal(getScreenDepth("/session/abc/add-exercise"), SCREEN_DEPTH.library);
  assert.equal(getScreenDepth("/routines/r1/edit/day/d1/add-exercise"), SCREEN_DEPTH.library);
  assert.equal(getScreenDepth("/exercises/e1"), SCREEN_DEPTH.library);
  assert.equal(getScreenDepth("/history/s1"), SCREEN_DEPTH.library);
  assert.equal(getScreenDepth("/history/exercises"), SCREEN_DEPTH.editor);
  assert.equal(getScreenDepth("/today/"), SCREEN_DEPTH.main);
  assert.equal(getScreenDepth("/something-new"), SCREEN_DEPTH.main);
});

test("deeper slides forward, back slides back, main screens cross-fade, the first screen does not move", () => {
  assert.equal(getTransitionKind(null, 4), "none");
  assert.equal(getTransitionKind(4, 5), "forward");
  assert.equal(getTransitionKind(6, 5), "back");
  assert.equal(getTransitionKind(4, 4), "fade");
  assert.equal(getTransitionKind(0, 7), "forward");
});

test("inside the questions the direction follows the index", () => {
  assert.equal(getStepTransitionKind(null, 0), "none");
  assert.equal(getStepTransitionKind(2, 3), "forward");
  assert.equal(getStepTransitionKind(3, 2), "back");
  assert.equal(getStepTransitionKind(3, 3), "none");
});

test("enter motion: slide distance by direction, and nothing at all under reduced motion", () => {
  assert.deepEqual(getEnterMotion("forward", false).initial, { x: SCREEN_SLIDE_PX, opacity: 0 });
  assert.deepEqual(getEnterMotion("back", false).initial, { x: -SCREEN_SLIDE_PX, opacity: 0 });
  assert.deepEqual(getEnterMotion("fade", false).initial, { x: 0, opacity: 0 });
  for (const kind of ["forward", "back", "fade", "none"] as const) {
    const reduced = getEnterMotion(kind, true);
    assert.equal(reduced.initial, false, kind);
    assert.equal(reduced.durationSeconds, 0, kind);
  }
  assert.equal(getEnterMotion("none", false).initial, false);
});

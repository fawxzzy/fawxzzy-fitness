import assert from "node:assert/strict";
import test from "node:test";
import {
  getListRiseDelaySeconds,
  getListRiseMotion,
  LIST_RISE_MAX_STAGGER_INDEX,
  LIST_RISE_STAGGER_MS,
} from "@/lib/list-stagger";

test("rows rise in 45 ms apart", () => {
  assert.equal(LIST_RISE_STAGGER_MS, 45);
  assert.equal(getListRiseDelaySeconds(0), 0);
  assert.equal(getListRiseDelaySeconds(1), 0.045);
  assert.equal(getListRiseDelaySeconds(4), 0.18);
});

test("the delay is capped so a long list does not wait for its last row", () => {
  const cap = getListRiseDelaySeconds(LIST_RISE_MAX_STAGGER_INDEX);
  assert.equal(getListRiseDelaySeconds(200), cap);
  assert.ok(cap <= 0.4);
});

test("bad indexes count as the first row", () => {
  assert.equal(getListRiseDelaySeconds(-3), 0);
  assert.equal(getListRiseDelaySeconds(Number.NaN), 0);
});

test("reduced motion: no offset, no fade, no delay, no duration", () => {
  const motion = getListRiseMotion(5, true);
  assert.equal(motion.initial, false);
  assert.equal(motion.delaySeconds, 0);
  assert.equal(motion.durationSeconds, 0);
});

test("normal motion starts low and transparent and moves with a transform only", () => {
  const motion = getListRiseMotion(2, false);
  assert.deepEqual(motion.initial, { opacity: 0, y: 8 });
  assert.deepEqual(motion.animate, { opacity: 1, y: 0 });
  assert.equal(motion.delaySeconds, 0.09);
});

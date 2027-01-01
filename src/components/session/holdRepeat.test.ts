import assert from "node:assert/strict";
import test from "node:test";
import { createHoldRepeat, HOLD_REPEAT_DELAY_MS, HOLD_REPEAT_INTERVAL_MS, resolveStepperFontSize, type HoldRepeatTimers } from "./holdRepeat.ts";

function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const timeouts = new Map<number, { at: number; cb: () => void }>();
  const intervals = new Map<number, { every: number; next: number; cb: () => void }>();
  const timers: HoldRepeatTimers = {
    setTimeout: (cb, ms) => { const id = nextId++; timeouts.set(id, { at: now + ms, cb }); return id; },
    clearTimeout: (id) => { timeouts.delete(id as number); },
    setInterval: (cb, ms) => { const id = nextId++; intervals.set(id, { every: ms, next: now + ms, cb }); return id; },
    clearInterval: (id) => { intervals.delete(id as number); },
  };
  function advance(ms: number) {
    const end = now + ms;
    while (now < end) {
      now += 1;
      for (const [id, t] of [...timeouts]) if (t.at <= now) { timeouts.delete(id); t.cb(); }
      for (const [, i] of [...intervals]) if (i.next <= now) { i.next += i.every; i.cb(); }
    }
  }
  return { timers, advance, pending: () => timeouts.size + intervals.size };
}

test("a tap steps exactly once and leaves no timer behind after release", () => {
  const clock = fakeTimers();
  let steps = 0;
  const hold = createHoldRepeat(() => { steps += 1; }, { timers: clock.timers });
  hold.start();
  clock.advance(100);
  hold.stop();
  clock.advance(1000);
  assert.equal(steps, 1);
  assert.equal(clock.pending(), 0);
});

test("a hold waits 420 ms, steps once more, then steps every 110 ms", () => {
  assert.equal(HOLD_REPEAT_DELAY_MS, 420);
  assert.equal(HOLD_REPEAT_INTERVAL_MS, 110);
  const clock = fakeTimers();
  let steps = 0;
  const hold = createHoldRepeat(() => { steps += 1; }, { timers: clock.timers });
  hold.start();
  assert.equal(steps, 1);
  clock.advance(419);
  assert.equal(steps, 1);
  clock.advance(1);
  assert.equal(steps, 2);
  clock.advance(110);
  assert.equal(steps, 3);
  clock.advance(110 * 4);
  assert.equal(steps, 7);
  hold.stop();
  clock.advance(1000);
  assert.equal(steps, 7);
  assert.equal(hold.isActive(), false);
});

test("a second press while held restarts the hold instead of stacking timers", () => {
  const clock = fakeTimers();
  let steps = 0;
  const hold = createHoldRepeat(() => { steps += 1; }, { timers: clock.timers });
  hold.start();
  clock.advance(500);
  hold.start();
  clock.advance(110 * 3);
  hold.stop();
  assert.equal(clock.pending(), 0);
});

test("the number shrinks for long values and stays 40 px for short ones", () => {
  assert.equal(resolveStepperFontSize("10"), 40);
  assert.equal(resolveStepperFontSize("225"), 40);
  assert.equal(resolveStepperFontSize("102.5"), 28);
  assert.equal(resolveStepperFontSize("1002.5"), 24);
  assert.ok(resolveStepperFontSize("47.5") < 40);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createDeferredCommitQueue } from "./deferredCommit";

function fakeTimers() {
  let next = 1;
  const jobs = new Map<number, () => void>();
  return {
    timers: {
      setTimeout: (callback: () => void) => {
        const id = next++;
        jobs.set(id, callback);
        return id;
      },
      clearTimeout: (handle: unknown) => {
        jobs.delete(handle as number);
      },
    },
    fireAll() {
      for (const [id, job] of [...jobs]) {
        jobs.delete(id);
        job();
      }
    },
    pending: () => jobs.size,
  };
}

test("the commit runs when the window ends", () => {
  const fake = fakeTimers();
  const queue = createDeferredCommitQueue(fake.timers);
  let committed = 0;
  queue.schedule("a", () => { committed += 1; }, 5000);
  assert.equal(queue.has("a"), true);
  fake.fireAll();
  assert.equal(committed, 1);
  assert.equal(queue.has("a"), false);
});

test("Undo cancels: the commit never runs and the timer is cleared", () => {
  const fake = fakeTimers();
  const queue = createDeferredCommitQueue(fake.timers);
  let committed = 0;
  queue.schedule("a", () => { committed += 1; }, 5000);
  assert.equal(queue.cancel("a"), true);
  assert.equal(fake.pending(), 0);
  fake.fireAll();
  assert.equal(committed, 0);
  assert.equal(queue.cancel("a"), false);
});

test("flushAll commits everything waiting, once", () => {
  const fake = fakeTimers();
  const queue = createDeferredCommitQueue(fake.timers);
  const log: string[] = [];
  queue.schedule("a", () => log.push("a"), 5000);
  queue.schedule("b", () => log.push("b"), 5000);
  queue.flushAll();
  fake.fireAll();
  assert.deepEqual(log.sort(), ["a", "b"]);
  assert.equal(queue.size(), 0);
});

test("scheduling the same key twice commits the first one, never drops it", () => {
  const fake = fakeTimers();
  const queue = createDeferredCommitQueue(fake.timers);
  const log: string[] = [];
  queue.schedule("a", () => log.push("first"), 5000);
  queue.schedule("a", () => log.push("second"), 5000);
  assert.deepEqual(log, ["first"]);
  fake.fireAll();
  assert.deepEqual(log, ["first", "second"]);
});

test("flushAll commits everything waiting and returns the keys it committed (callers dismiss their Undo pills)", () => {
  const fake = fakeTimers();
  const queue = createDeferredCommitQueue(fake.timers);
  const committed: string[] = [];
  queue.schedule("a", () => committed.push("a"), 6000);
  queue.schedule("b", () => committed.push("b"), 6000);
  queue.cancel("b");
  assert.deepEqual(queue.flushAll(), ["a"]);
  assert.deepEqual(committed, ["a"]);
  assert.deepEqual(queue.flushAll(), []);
});

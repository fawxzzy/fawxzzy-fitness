import assert from "node:assert/strict";
import test from "node:test";
import { createPendingWorkoutDeletes } from "./pending-workout-deletes";

function fakeTimers() {
  const pending = new Map<number, () => void>();
  let next = 1;
  return {
    timers: {
      setTimeout: (callback: () => void) => {
        const id = next++;
        pending.set(id, callback);
        return id;
      },
      clearTimeout: (handle: unknown) => {
        pending.delete(handle as number);
      },
    },
    fireAll() {
      for (const [id, callback] of [...pending]) {
        pending.delete(id);
        callback();
      }
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("scheduling hides the workout at once and notifies subscribers", () => {
  const clock = fakeTimers();
  const store = createPendingWorkoutDeletes(clock.timers);
  let notified = 0;
  store.subscribe(() => { notified += 1; });
  store.schedule({ sessionId: "s1", commit: async () => ({ ok: true }), onFailure: () => {} });
  assert.equal(store.getSnapshot().has("s1"), true);
  assert.equal(store.isWaiting("s1"), true);
  assert.equal(notified, 1);
});

test("Undo inside the window brings the workout back and never commits", async () => {
  const clock = fakeTimers();
  const store = createPendingWorkoutDeletes(clock.timers);
  let commits = 0;
  store.schedule({ sessionId: "s1", commit: async () => { commits += 1; return { ok: true }; }, onFailure: () => {} });
  assert.equal(store.undo("s1"), true);
  assert.equal(store.getSnapshot().has("s1"), false);
  clock.fireAll();
  await flush();
  assert.equal(commits, 0);
  assert.equal(store.undo("s1"), false);
});

test("after the window the delete commits and the workout stays hidden", async () => {
  const clock = fakeTimers();
  const store = createPendingWorkoutDeletes(clock.timers);
  let commits = 0;
  let committed = 0;
  store.schedule({
    sessionId: "s1",
    commit: async () => { commits += 1; return { ok: true }; },
    onFailure: () => assert.fail("no failure expected"),
    onCommitted: () => { committed += 1; },
  });
  clock.fireAll();
  await flush();
  assert.equal(commits, 1);
  assert.equal(committed, 1);
  assert.equal(store.getSnapshot().has("s1"), true);
  assert.equal(store.undo("s1"), false);
});

test("a refused or thrown delete shows the workout again and reports the failure", async () => {
  for (const mode of ["refused", "thrown"] as const) {
    const clock = fakeTimers();
    const store = createPendingWorkoutDeletes(clock.timers);
    const failures: Array<string | null> = [];
    store.schedule({
      sessionId: "s1",
      commit: async () => {
        if (mode === "thrown") throw new Error("boom");
        return { ok: false, error: " nope " };
      },
      onFailure: (error) => failures.push(error),
    });
    clock.fireAll();
    await flush();
    assert.equal(store.getSnapshot().has("s1"), false, mode);
    assert.deepEqual(failures, [mode === "refused" ? "nope" : null], mode);
  }
});

test("snapshots are new sets per change so useSyncExternalStore re-renders", () => {
  const clock = fakeTimers();
  const store = createPendingWorkoutDeletes(clock.timers);
  const before = store.getSnapshot();
  store.schedule({ sessionId: "s1", commit: async () => ({ ok: true }), onFailure: () => {} });
  assert.notEqual(store.getSnapshot(), before);
  const same = store.getSnapshot();
  assert.equal(store.getSnapshot(), same);
});

/**
 * Deferred commit queue for "do it now on screen, make it permanent after an Undo window" (v6 PR 8: delete a set, skip
 * an exercise). Pure and timer-injectable so it is unit-testable. `schedule` starts the window, `cancel` is Undo (the
 * commit never runs), `flushAll` commits everything still waiting (screen unmount, so nothing is lost on navigation).
 */
export type DeferredCommitTimers = {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};

export function createDeferredCommitQueue(timers: DeferredCommitTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}) {
  const waiting = new Map<string, { handle: unknown; commit: () => void }>();

  function settle(key: string, run: boolean) {
    const entry = waiting.get(key);
    if (!entry) {
      return false;
    }
    waiting.delete(key);
    timers.clearTimeout(entry.handle);
    if (run) {
      entry.commit();
    }
    return true;
  }

  return {
    schedule(key: string, commit: () => void, delayMs: number) {
      // Scheduling the same key again commits the earlier one first, so a repeated action never drops a change.
      settle(key, true);
      const handle = timers.setTimeout(() => {
        settle(key, true);
      }, delayMs);
      waiting.set(key, { handle, commit });
    },
    /** Undo: true when something was waiting and is now cancelled. */
    cancel(key: string) {
      return settle(key, false);
    },
    /** Commit now (true when something was waiting). */
    flush(key: string) {
      return settle(key, true);
    },
    /** Commit everything waiting now; returns the keys it committed (the caller dismisses their Undo pills). */
    flushAll() {
      const keys = [...waiting.keys()];
      for (const key of keys) {
        settle(key, true);
      }
      return keys;
    },
    has(key: string) {
      return waiting.has(key);
    },
    size() {
      return waiting.size;
    },
  };
}

export type DeferredCommitQueue = ReturnType<typeof createDeferredCommitQueue>;

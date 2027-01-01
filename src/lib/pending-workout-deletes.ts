import { createDeferredCommitQueue, type DeferredCommitTimers } from "@/components/session/deferredCommit";

/**
 * Delete a finished workout with Undo (v6 PR 11). The workout leaves every History list at once (its id is in this
 * store), the server delete runs after the Undo window, Undo cancels it. One module-level instance outlives the screen
 * that started it, so going back to History does not cancel or lose the delete. Closing the tab inside the window
 * keeps the workout (the delete never ran: the safe way to fail).
 */
export type WorkoutDeleteResult = { ok: boolean; error?: string };

export const WORKOUT_DELETE_UNDO_WINDOW_MS = 6000;

export function createPendingWorkoutDeletes(timers?: DeferredCommitTimers) {
  const queue = createDeferredCommitQueue(timers);
  const listeners = new Set<() => void>();
  let hidden: ReadonlySet<string> = new Set();

  function setHidden(next: Set<string>) {
    hidden = next;
    listeners.forEach((listener) => listener());
  }
  function hide(id: string) {
    if (!hidden.has(id)) setHidden(new Set([...hidden, id]));
  }
  function unhide(id: string) {
    if (hidden.has(id)) {
      const next = new Set(hidden);
      next.delete(id);
      setHidden(next);
    }
  }

  return {
    /**
     * Hides the workout and starts the window. `commit` is the real delete; `onFailure` runs (after the workout is shown
     * again) when it returned `ok: false` or threw.
     */
    schedule(params: {
      sessionId: string;
      commit: () => Promise<WorkoutDeleteResult>;
      onFailure: (error: string | null) => void;
      onCommitted?: () => void;
      windowMs?: number;
    }) {
      const { sessionId } = params;
      hide(sessionId);
      queue.schedule(sessionId, () => {
        void (async () => {
          try {
            const result = await params.commit();
            if (result.ok) {
              params.onCommitted?.();
              return;
            }
            unhide(sessionId);
            params.onFailure(result.error?.trim() || null);
          } catch {
            unhide(sessionId);
            params.onFailure(null);
          }
        })();
      }, params.windowMs ?? WORKOUT_DELETE_UNDO_WINDOW_MS);
    },
    /** Undo: true when the delete was still waiting (the workout is back in the lists). */
    undo(sessionId: string) {
      const cancelled = queue.cancel(sessionId);
      if (cancelled) unhide(sessionId);
      return cancelled;
    },
    isWaiting(sessionId: string) {
      return queue.has(sessionId);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot(): ReadonlySet<string> {
      return hidden;
    },
  };
}

export const pendingWorkoutDeletes = createPendingWorkoutDeletes();

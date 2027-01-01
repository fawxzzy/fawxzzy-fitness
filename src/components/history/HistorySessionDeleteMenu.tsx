"use client";

import { useRouter } from "next/navigation";
import { Menu } from "@/components/ui/Menu";
import { UNDO_PILL_DURATION_MS, useToast } from "@/components/ui/ToastProvider";
import { friendlyActionError } from "@/lib/action-error-copy";
import { haptic } from "@/lib/haptics";
import { pendingWorkoutDeletes, WORKOUT_DELETE_UNDO_WINDOW_MS, type WorkoutDeleteResult } from "@/lib/pending-workout-deletes";

// The pill and the held-back delete share one window, so the Undo button is there for exactly as long as Undo works.
const UNDO_WINDOW_MS = Math.min(UNDO_PILL_DURATION_MS, WORKOUT_DELETE_UNDO_WINDOW_MS);

/**
 * Session detail kebab (DESIGN #7): "Delete workout" is a red, instant Delete (v6 PR 11: Undo replaces the confirm, like
 * deleting a set). The workout leaves the History lists at once, the screen goes back to History, an Undo pill shows
 * for the window, and only after it does the real delete run (`commitAction`, which answers instead of redirecting).
 * A failure shows the workout again with an error notice. Closing the tab inside the window keeps the workout.
 */
export function HistorySessionDeleteMenu({
  sessionId,
  commitAction,
  onBeforeCommit,
  sessionName,
  failureMessage,
  disabled = false,
  backHref = "/history",
  undoWindowMs = UNDO_WINDOW_MS,
}: {
  sessionId: string;
  /** The real delete, run after the Undo window. */
  commitAction: (sessionId: string) => Promise<WorkoutDeleteResult>;
  /** Runs right before the real delete (not on Undo), e.g. to mark local pins whose source workout is gone. */
  onBeforeCommit?: () => void;
  /** The session as named in the menu label ("Day 5"). */
  sessionName: string;
  failureMessage: string;
  disabled?: boolean;
  backHref?: string;
  /** Undo window in ms (tests shorten it). */
  undoWindowMs?: number;
}) {
  const toast = useToast();
  const router = useRouter();

  const startDelete = () => {
    if (pendingWorkoutDeletes.isWaiting(sessionId)) return;
    haptic("warn");
    pendingWorkoutDeletes.schedule({
      sessionId,
      windowMs: undoWindowMs,
      commit: async () => {
        onBeforeCommit?.();
        return commitAction(sessionId);
      },
      onFailure: (error) => {
        haptic("warn");
        toast.error(error ? friendlyActionError(error, failureMessage, { refreshes: true }) : failureMessage);
        router.refresh();
      },
    });
    toast.info("Workout deleted.", {
      durationMs: undoWindowMs,
      pill: true,
      action: {
        label: "Undo",
        onClick: () => {
          if (pendingWorkoutDeletes.undo(sessionId)) router.refresh();
        },
      },
    });
    router.push(backHref);
  };

  return (
    <div data-history-session-actions="true">
      <Menu
        label={`Actions for ${sessionName}`}
        minWidth={176}
        items={[{
          id: "delete-session",
          label: "Delete workout",
          tone: "danger",
          disabled,
          onSelect: startDelete,
        }]}
      />
    </div>
  );
}

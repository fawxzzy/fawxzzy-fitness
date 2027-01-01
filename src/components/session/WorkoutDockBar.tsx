"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BottomActionSplit } from "@/components/layout/CanonicalBottomActions";
import { RestTimer } from "@/components/session/RestTimer";
import { SetFeelRow } from "@/components/session/SetFeelRow";
import { LoggerPrimaryLogButton } from "@/components/session/SetLoggerControls";
import { useWorkoutDock } from "@/components/session/workoutDock";
import { useWorkoutSetFeel } from "@/components/session/workoutSetFeelContext";
import type { RestTimerState } from "@/components/session/restTimerModel";

export const DOCK_FLASH_MS = 500;

/**
 * The workout dock (v6 PR 8): rest card with "How was it?" on top, then Finish (narrow) beside the big "Log set N" button
 * with the values on a second line. The button flashes for a moment whenever a set lands. With no registered log action
 * (no open exercise, or a card that is not hosted) it falls back to the existing "add + Finish" split.
 */
export function WorkoutDockBar({
  rest,
  finishButton,
  renderActions,
  fallbackSecondary,
}: {
  rest: { state: RestTimerState; now: number; onAdjust: (delta: number) => void; onSkip: () => void } | null;
  finishButton: ReactNode;
  /** Wraps the action row (the Finish form lives in SessionPageClient). */
  renderActions: (row: ReactNode) => ReactNode;
  fallbackSecondary: ReactNode;
}) {
  const dock = useWorkoutDock();
  const feelContext = useWorkoutSetFeel();
  const last = feelContext.lastLogged;
  const loggedAt = last?.loggedAt ?? null;
  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (loggedAt === null) {
      return;
    }
    setFlashing(true);
    const timer = window.setTimeout(() => setFlashing(false), DOCK_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [loggedAt]);

  const action = dock.logAction;
  const row = action ? (
    <BottomActionSplit
      className="!grid-cols-[auto_minmax(0,1fr)]"
      secondary={finishButton}
      primary={(
        <div data-dock-log="true" data-dock-flash={flashing ? "true" : undefined} className="w-full min-w-0 rounded-full">
          <LoggerPrimaryLogButton
            prefix={action.prefix}
            summaryItems={action.summaryItems}
            inactive={action.inactive}
            onPress={action.onPress}
          />
        </div>
      )}
    />
  ) : (
    <BottomActionSplit secondary={fallbackSecondary} primary={finishButton} />
  );

  return (
    <div className="grid w-full gap-2" data-workout-dock="true">
      {rest ? (
        <RestTimer state={rest.state} now={rest.now} onAdjust={rest.onAdjust} onSkip={rest.onSkip}>
          {last ? (
            <SetFeelRow
              feel={feelContext.feels[last.setId] ?? null}
              flag={feelContext.flags[last.setId] ?? null}
              onFeelChange={(next) => feelContext.setFeel(last.setId, next)}
              onFlagChange={(next) => feelContext.setFlag(last.setId, next)}
            />
          ) : null}
        </RestTimer>
      ) : null}
      {renderActions(row)}
    </div>
  );
}

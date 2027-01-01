"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * The workout dock's "Log set N" action (v6 PR 8, handoff 3.5). The open exercise's SetLoggerCard owns the values and
 * the save; the dock (SessionPageClient) owns where the button lives. The card registers its current action here and the
 * dock draws it beside Finish. With no dock host (any other screen that mounts the card) `hasHost` is false and the card
 * keeps drawing its own button exactly as before.
 */
export type WorkoutDockLogAction = {
  /** "Log set 3", "Log warm-up set", ... */
  prefix: string;
  /** Second line, for example "10 x 165 lb". */
  summaryItems: readonly string[];
  inactive: boolean;
  onPress: () => void;
};

type WorkoutDockValue = {
  hasHost: boolean;
  logAction: WorkoutDockLogAction | null;
  /** Register the action of the card with this owner id; `null` clears it (only if that owner still holds it). */
  registerLogAction: (owner: string, action: WorkoutDockLogAction | null) => void;
};

const NO_HOST: WorkoutDockValue = { hasHost: false, logAction: null, registerLogAction: () => undefined };
const WorkoutDockContext = createContext<WorkoutDockValue>(NO_HOST);

export function useWorkoutDock(): WorkoutDockValue {
  return useContext(WorkoutDockContext);
}

export function WorkoutDockProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ owner: string; action: WorkoutDockLogAction } | null>(null);
  const registerLogAction = useCallback((owner: string, action: WorkoutDockLogAction | null) => {
    setState((current) => {
      if (action === null) {
        return current && current.owner === owner ? null : current;
      }
      if (
        current
        && current.owner === owner
        && current.action.prefix === action.prefix
        && current.action.inactive === action.inactive
        && current.action.onPress === action.onPress
        && current.action.summaryItems.join("|") === action.summaryItems.join("|")
      ) {
        return current;
      }
      return { owner, action };
    });
  }, []);
  const value = useMemo<WorkoutDockValue>(
    () => ({ hasHost: true, logAction: state?.action ?? null, registerLogAction }),
    [registerLogAction, state],
  );
  return <WorkoutDockContext.Provider value={value}>{children}</WorkoutDockContext.Provider>;
}

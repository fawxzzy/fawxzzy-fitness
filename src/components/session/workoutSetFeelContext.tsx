"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { SetFeel, SetFlag } from "@/components/session/setListRows";

/**
 * Per-set feel for the open workout (v6 PR 8, decided pick 1). The set list shows it, the dock "How was it?" row sets it
 * on the set that was just logged, and the exercise feedback roll-up reads it. It lives here, client-side, for the life
 * of the screen so the dock and the set list never need prop threading; persisting it to `sets.feel` / `sets.flag` is a
 * separate step behind the one flag in `src/lib/session-set-feel-flag.ts`. Without a provider every read is empty and
 * every write is a no-op, so screens that never mount the dock behave as before.
 */
export type LastLoggedSet = { sessionExerciseId: string; setId: string; loggedAt: number };

export type WorkoutSetFeelValue = {
  feels: Readonly<Record<string, SetFeel>>;
  flags: Readonly<Record<string, SetFlag>>;
  lastLogged: LastLoggedSet | null;
  /** Which exercise each reported set belongs to (feel is keyed by set id; the roll-up and persistence need the owner). */
  exerciseOfSet: Readonly<Record<string, string>>;
  /** Called by the set list when a new set shows up on the open exercise. */
  reportLogged: (sessionExerciseId: string, setId: string) => void;
  setFeel: (setId: string, feel: SetFeel | null) => void;
  setFlag: (setId: string, flag: SetFlag | null) => void;
};

const EMPTY_FEELS: Readonly<Record<string, SetFeel>> = Object.freeze({});
const EMPTY_FLAGS: Readonly<Record<string, SetFlag>> = Object.freeze({});
const NOOP_VALUE: WorkoutSetFeelValue = {
  feels: EMPTY_FEELS,
  flags: EMPTY_FLAGS,
  lastLogged: null,
  exerciseOfSet: Object.freeze({}),
  reportLogged: () => undefined,
  setFeel: () => undefined,
  setFlag: () => undefined,
};

const WorkoutSetFeelContext = createContext<WorkoutSetFeelValue>(NOOP_VALUE);

export function useWorkoutSetFeel(): WorkoutSetFeelValue {
  return useContext(WorkoutSetFeelContext);
}

export function WorkoutSetFeelProvider({
  children,
  initialFeels,
  initialFlags,
}: {
  children: ReactNode;
  /** Persisted values (only ever passed while the feel flag is on). */
  initialFeels?: Readonly<Record<string, SetFeel>>;
  initialFlags?: Readonly<Record<string, SetFlag>>;
}) {
  const [feels, setFeels] = useState<Record<string, SetFeel>>(() => ({ ...(initialFeels ?? {}) }));
  const [flags, setFlags] = useState<Record<string, SetFlag>>(() => ({ ...(initialFlags ?? {}) }));
  const [lastLogged, setLastLogged] = useState<LastLoggedSet | null>(null);
  const [exerciseOfSet, setExerciseOfSet] = useState<Record<string, string>>({});

  const reportLogged = useCallback((sessionExerciseId: string, setId: string) => {
    setExerciseOfSet((current) => (current[setId] === sessionExerciseId ? current : { ...current, [setId]: sessionExerciseId }));
    setLastLogged((current) => (current?.setId === setId ? current : { sessionExerciseId, setId, loggedAt: Date.now() }));
  }, []);
  const setFeel = useCallback((setId: string, feel: SetFeel | null) => {
    setFeels((current) => {
      if (feel === null) {
        if (!(setId in current)) return current;
        const next = { ...current };
        delete next[setId];
        return next;
      }
      return current[setId] === feel ? current : { ...current, [setId]: feel };
    });
  }, []);
  const setFlag = useCallback((setId: string, flag: SetFlag | null) => {
    setFlags((current) => {
      if (flag === null) {
        if (!(setId in current)) return current;
        const next = { ...current };
        delete next[setId];
        return next;
      }
      return current[setId] === flag ? current : { ...current, [setId]: flag };
    });
  }, []);

  const value = useMemo<WorkoutSetFeelValue>(
    () => ({ feels, flags, lastLogged, exerciseOfSet, reportLogged, setFeel, setFlag }),
    [feels, flags, lastLogged, exerciseOfSet, reportLogged, setFeel, setFlag],
  );
  return <WorkoutSetFeelContext.Provider value={value}>{children}</WorkoutSetFeelContext.Provider>;
}

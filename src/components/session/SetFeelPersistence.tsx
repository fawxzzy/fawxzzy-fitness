"use client";

import { useEffect, useRef } from "react";
import type { ActionResult } from "@/lib/action-result";
import { useWorkoutSetFeel } from "@/components/session/workoutSetFeelContext";

export type UpdateSetFeelAction = (payload: {
  sessionId: string;
  sessionExerciseId: string;
  setId: string;
  feel: string | null;
  flag: string | null;
}) => Promise<ActionResult>;

/**
 * Saves feel / flag changes to the server (v6 PR 8). Rendered ONLY when the page passes an action, which it does only
 * while the feel flag is on, so with the flag off this never mounts and nothing is sent. Each change is sent once per
 * value; a set the server does not know yet (answer "Set not found.") is retried on the next change, never shown as an
 * error (the local value stays on screen).
 */
export function SetFeelPersistence({ sessionId, action }: { sessionId: string; action: UpdateSetFeelAction }) {
  const { feels, flags, exerciseOfSet } = useWorkoutSetFeel();
  const sentRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const setIds = new Set([...Object.keys(feels), ...Object.keys(flags), ...sentRef.current.keys()]);
    for (const setId of setIds) {
      const sessionExerciseId = exerciseOfSet[setId];
      if (!sessionExerciseId) continue;
      const feel = feels[setId] ?? null;
      const flag = flags[setId] ?? null;
      const signature = `${feel ?? ""}|${flag ?? ""}`;
      if ((sentRef.current.get(setId) ?? "|") === signature) continue;
      sentRef.current.set(setId, signature);
      void action({ sessionId, sessionExerciseId, setId, feel, flag })
        .then((result) => {
          if (!result.ok) sentRef.current.delete(setId);
        })
        .catch(() => {
          sentRef.current.delete(setId);
        });
    }
  }, [action, exerciseOfSet, feels, flags, sessionId]);

  return null;
}

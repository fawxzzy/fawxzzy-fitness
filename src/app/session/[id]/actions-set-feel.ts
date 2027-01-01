"use server";

import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import { guardLiveSessionMutation } from "@/lib/session-live-mutation";
import { isSetFeel, isSetFlag } from "@/components/session/setListRows";
import { isSetFeelPersistenceEnabled } from "@/lib/session-set-feel-flag";
import { createLiveSessionMutationRepository } from "./actions-shared";

// `sets.feel` / `sets.flag` come from supabase/migrations/20261231000000_sets_feel_flag_v1.sql, which is written but not
// applied, so the generated database types do not list them. This narrow shape is the only place that names them.
type FeelUpdateClient = {
  from: (table: "sets") => {
    update: (values: { feel: string | null; flag: string | null }) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          eq: (column: string, value: string) => {
            select: (columns: string) => { maybeSingle: () => Promise<{ data: { id: string } | null; error: { message: string } | null }> };
          };
        };
      };
    };
  };
};

/**
 * Saves the Easy / Good / Hard answer and the Pain / Form flag for one logged set (v6 PR 8). Does nothing (and touches no
 * column) while the flag in `session-set-feel-flag.ts` is off. A set that is not saved on the server yet answers
 * "Set not found." and the screen keeps its local value.
 */
export async function updateSetFeelAction(payload: {
  sessionId: string;
  sessionExerciseId: string;
  setId: string;
  feel: string | null;
  flag: string | null;
}): Promise<ActionResult> {
  if (!isSetFeelPersistenceEnabled()) {
    return { ok: true };
  }

  const user = await requireUser();
  const supabase = await supabaseServer();
  const sessionId = payload.sessionId.trim();
  const sessionExerciseId = payload.sessionExerciseId.trim();
  const setId = payload.setId.trim();
  if (!sessionId || !sessionExerciseId || !setId) {
    return { ok: false, error: "Missing set details" };
  }
  if (payload.feel !== null && !isSetFeel(payload.feel)) {
    return { ok: false, error: "Unknown feel" };
  }
  if (payload.flag !== null && !isSetFlag(payload.flag)) {
    return { ok: false, error: "Unknown flag" };
  }

  const liveSession = await guardLiveSessionMutation(createLiveSessionMutationRepository(supabase), {
    userId: user.id,
    sessionId,
    sessionExerciseId,
  });
  if (!liveSession.ok) {
    return liveSession;
  }

  const { data, error } = await (supabase as unknown as FeelUpdateClient)
    .from("sets")
    .update({ feel: payload.feel, flag: payload.flag })
    .eq("id", setId)
    .eq("session_exercise_id", sessionExerciseId)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();
  if (error) {
    return { ok: false, error: error.message };
  }
  if (!data) {
    return { ok: false, error: "Set not found." };
  }
  return { ok: true };
}

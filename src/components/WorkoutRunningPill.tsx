"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useAppMenuStore } from "@/components/AppMenu";
import { isDevPath, resolveAppMenuPath, resolveWorkoutRunningPillVisibility } from "@/lib/app-tabs";
import { ACTIVE_SESSION_EVENT, ACTIVE_SESSION_HINT_KEY, readActiveSessionHint } from "@/lib/session-state-sync";

// The bottom "workout running" pill (DESIGN-CONTRACT.md 15.6): while a workout is open, the main screens other than
// Today show one green pill at the bottom that opens the workout again. One instance in the root layout, an in-flow
// sibling AFTER <main> (so content and screen docks end above it). The workout is the one `readActiveSessionHint`
// already tracks (written by the live workout and Start, cleared on Finish, Today and a failed resume); no second
// store. WHERE it shows is decided only by `resolveWorkoutRunningPillVisibility` (src/lib/app-tabs.ts). When hidden
// it renders nothing, so `body:has(> [data-app-running-pill])` in globals.css tells docks above it to drop their
// own home-indicator padding (the pill row carries the safe area).

function subscribeActiveSession(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ACTIVE_SESSION_HINT_KEY) onChange();
  };
  window.addEventListener(ACTIVE_SESSION_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(ACTIVE_SESSION_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

// The snapshot is the session id string (stable between reads), never the hint object (a new object every read).
function readActiveSessionId(): string | null {
  return readActiveSessionHint()?.sessionId ?? null;
}

export function useActiveSessionId(): string | null {
  return useSyncExternalStore(subscribeActiveSession, readActiveSessionId, () => null);
}

export function WorkoutRunningPill() {
  const pathname = usePathname();
  const router = useRouter();
  const { suppressors, previewPathname } = useAppMenuStore();
  const sessionId = useActiveSessionId();
  const decisionPath = resolveAppMenuPath(pathname, previewPathname);
  const visible = resolveWorkoutRunningPillVisibility({
    pathname: decisionPath,
    suppressed: suppressors > 0,
    hasActiveSession: Boolean(sessionId),
  });
  const href = sessionId ? `/session/${sessionId}?returnTo=${encodeURIComponent("/today")}` : null;

  // Warm the workout so the tap feels instant. Never on /dev (dev fixtures stay inert).
  useEffect(() => {
    if (!visible || !href || isDevPath(pathname)) return;
    router.prefetch(href);
  }, [href, pathname, router, visible]);

  if (!visible || !href) {
    return null;
  }

  return (
    <div data-app-running-pill="" className="app-running-pill-row">
      <button
        type="button"
        className="app-running-pill"
        onClick={() => {
          router.push(href);
        }}
      >
        <span className="app-running-pill-dot" aria-hidden="true" />
        <span className="app-running-pill-label">Workout running</span>
        <span className="app-running-pill-go">Resume</span>
      </button>
    </div>
  );
}

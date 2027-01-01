"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  readSessionActionResult,
  runSessionAction,
  SESSION_RESUME_FAILED_MESSAGE,
  SESSION_START_FAILED_MESSAGE,
} from "@/lib/session-action-response";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfirmDestructiveModal } from "@/components/ui/ConfirmDestructiveModal";
import { BottomDockButton } from "@/components/layout/BottomDockButton";
import { isSessionExpiredResponse, redirectToLoginForExpiredSession } from "@/lib/session-expired-client";
import { clearActiveSessionHint, writeActiveSessionHint } from "@/lib/session-state-sync";
import {
  clearProgressionAppliedPinsForRoutineDay,
  getPendingProgressionAppliedPinsForRoutineDay,
  getProgressionAppliedPinsStorageKey,
  pruneExpiredProgressionAppliedPins,
  type ProgressionAppliedPin,
} from "@/lib/progression-applied-pins";

async function requestSessionStart(payload: { selectedDayIndex?: number; routineId?: string; dayId?: string }) {
  return runSessionAction<{ sessionId: string }>(async () => {
    const response = await fetch("/api/sessions/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (isSessionExpiredResponse(response.status)) {
      redirectToLoginForExpiredSession();
      return { ok: false, error: "Your session has expired. Sign in again." };
    }

    return readSessionActionResult<{ sessionId: string }>(response, SESSION_START_FAILED_MESSAGE);
  }, SESSION_START_FAILED_MESSAGE);
}

async function requestSessionResume(payload: { sessionId: string; returnTo?: string }) {
  return runSessionAction<{ href: string }>(async () => {
    const response = await fetch("/api/sessions/resume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (isSessionExpiredResponse(response.status)) {
      redirectToLoginForExpiredSession();
      return { ok: false, error: "Your session has expired. Sign in again." };
    }

    return readSessionActionResult<{ href: string }>(response, SESSION_RESUME_FAILED_MESSAGE);
  }, SESSION_RESUME_FAILED_MESSAGE);
}

export function TodayStartButton({
  selectedDayIndex,
  routineId,
  dayId,
  returnTo,
  fullWidth = true,
  className,
  label = "Start Workout",
  sessionId,
}: {
  selectedDayIndex?: number;
  routineId?: string;
  dayId?: string;
  returnTo?: string;
  fullWidth?: boolean;
  className?: string;
  label?: string;
  sessionId?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [confirmLockInOpen, setConfirmLockInOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const prefetchedHref = sessionId
    ? (returnTo
      ? `/session/${sessionId}?returnTo=${encodeURIComponent(returnTo)}`
      : `/session/${sessionId}`)
    : null;

  useEffect(() => {
    if (!prefetchedHref) {
      return;
    }

    router.prefetch(prefetchedHref);
  }, [prefetchedHref, router]);

  function navigateToSession(href: string) {
    router.push(href);
  }

  function readPendingPinsForDay() {
    if (!routineId || !dayId || typeof window === "undefined") {
      return [];
    }

    try {
      const raw = window.sessionStorage.getItem(getProgressionAppliedPinsStorageKey(routineId));
      const pins = raw ? JSON.parse(raw) as ProgressionAppliedPin[] : [];
      return getPendingProgressionAppliedPinsForRoutineDay({
        pins: Array.isArray(pins) ? pins : [],
        routineDayId: dayId,
      });
    } catch {
      return [];
    }
  }

  function clearPinsForDay() {
    if (!routineId || !dayId || typeof window === "undefined") {
      return;
    }

    try {
      const storageKey = getProgressionAppliedPinsStorageKey(routineId);
      const raw = window.sessionStorage.getItem(storageKey);
      const pins = raw ? JSON.parse(raw) as ProgressionAppliedPin[] : [];
      const nextPins = pruneExpiredProgressionAppliedPins(clearProgressionAppliedPinsForRoutineDay({
        pins: Array.isArray(pins) ? pins : [],
        routineDayId: dayId,
      }));
      if (nextPins.length > 0) {
        window.sessionStorage.setItem(storageKey, JSON.stringify(nextPins));
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Bad local pin state should not block a user from starting a workout.
    }
  }

  function startOrResumeSession() {
    startTransition(async () => {
      if (sessionId) {
        const resumeResult = await requestSessionResume({ sessionId, returnTo });
        if (!resumeResult.ok || !resumeResult.data?.href) {
          toast.error(resumeResult.ok ? SESSION_RESUME_FAILED_MESSAGE : resumeResult.error);
          if (!resumeResult.ok && resumeResult.unanswered) {
            // No usable answer (offline, HTML 500): the workout may still be open, so keep the hint and the page.
            return;
          }
          clearActiveSessionHint(sessionId);
          router.refresh();
          return;
        }

        writeActiveSessionHint(sessionId);
        navigateToSession(resumeResult.data.href);
        return;
      }

      const result = await requestSessionStart({ selectedDayIndex, routineId, dayId });
      if (!result.ok || !result.data?.sessionId) {
        toast.error(result.ok ? SESSION_START_FAILED_MESSAGE : result.error);
        return;
      }
      const sessionHref = returnTo
        ? `/session/${result.data.sessionId}?returnTo=${encodeURIComponent(returnTo)}`
        : `/session/${result.data.sessionId}`;
      writeActiveSessionHint(result.data.sessionId);
      navigateToSession(sessionHref);
    });
  }

  return (
    <>
      <BottomDockButton
        type="button"
        intent="positive"
        data-haptic="medium"
        loading={isPending}
        fullWidth={fullWidth}
        className={className}
        onClick={() => {
          if (!sessionId && readPendingPinsForDay().length > 0) {
            setConfirmLockInOpen(true);
            return;
          }

          startOrResumeSession();
        }}
      >
        {isPending ? (sessionId ? "Opening..." : "Starting...") : label}
      </BottomDockButton>
      <ConfirmDestructiveModal
        open={confirmLockInOpen}
        title="Lock in applied progression updates?"
        consequenceText="Starting this workout will keep the applied progression targets and clear quick undo for this day."
        confirmLabel="Lock In"
        confirmActionLabel="Lock In"
        cancelLabel="Keep Revert"
        confirmVariant="primary"
        titleVariant="raw"
        isLoading={isPending}
        onCancel={() => setConfirmLockInOpen(false)}
        onConfirm={() => {
          clearPinsForDay();
          setConfirmLockInOpen(false);
          startOrResumeSession();
        }}
      />
    </>
  );
}

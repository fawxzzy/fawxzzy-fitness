// Regression: "Maximum update depth exceeded" in the session logger (2026-12-30).
// The session page re-renders every second (the workout clock) and SessionExerciseFocus passes inline
// onSetsChange / onSetCountChange / onDraftStateChange callbacks. SetLoggerCard keyed its report effects on
// those callbacks, so every parent render re-ran them and each one scheduled a parent setState from the
// passive-effect phase. Chained renders (clock tick + keyboard/viewport resize + draft echo) could stack
// those into React's nested passive update limit. The fix keeps the callbacks in refs: a parent render with
// unchanged data must not call any report callback again.
import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders, createRouterSpy } from "./providers.tsx";
import { SetLoggerCard } from "../../src/components/session/SetLoggerCard.tsx";
import type { SessionExerciseFocusItem } from "../../src/components/SessionExerciseFocus.tsx";

afterEach(() => cleanup());

// The open logger reads prefers-reduced-motion; jsdom has no matchMedia.
if (typeof window.matchMedia !== "function") {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function lastHint(): NonNullable<SessionExerciseFocusItem["targetHint"]> {
  const values = { measurementType: "reps" as const, weight: 205, reps: 6, durationSeconds: null, distance: null, distanceUnit: null, calories: null, weightUnit: "lbs" as const };
  return {
    shortLabel: "Next: 6 reps",
    reason: "Last time",
    source: "fallback_last_successful_set",
    confidence: "medium",
    suggestedValues: values,
    lastSummary: "205 lbs x 6",
    lastSuggestedValues: values,
    lastPerformedAt: "2026-11-19T12:00:00.000Z",
    lastPerformedAtLabel: "Nov 19",
    recentBestSummary: null,
    recentBestSuggestedValues: null,
    recentBestPerformedAt: null,
    recentBestPerformedAtLabel: null,
  };
}

type Calls = { sets: number; count: number; draft: number };

const INITIAL_SETS = [
  { id: "set-1", set_index: 0, weight: 135, reps: 8, duration_seconds: null, distance: null, distance_unit: null, calories: null, is_warmup: false, notes: null, weight_unit: "lbs" as const },
];
const HINT = lastHint();
const METRICS = { reps: true, weight: true, time: false, distance: false, calories: false };
const noop = async () => ({ ok: true as const });
const syncNoop = async () => ({ ok: true as const, data: { results: [] } });

// Module scope (not a prop): the lint rule forbids mutating props inside a component.
const calls: Calls = { sets: 0, count: 0, draft: 0 };

// Mirrors how SessionExerciseFocus renders the card: fresh inline callbacks on every render, stable data.
function Parent() {
  const [tick, setTick] = useState(0);
  return (
    <div data-tick={tick}>
      <button type="button" data-testid="parent-tick" onClick={() => setTick((value) => value + 1)}>tick</button>
      <SetLoggerCard
        userId="u1"
        sessionId="s1"
        sessionExerciseId="se-a"
        addSetAction={noop as never}
        syncQueuedSetLogsAction={syncNoop as never}
        unitLabel="lbs"
        initialSets={INITIAL_SETS as never}
        onSetsChange={() => { calls.sets += 1; }}
        onSetCountChange={() => { calls.count += 1; }}
        onDraftStateChange={() => { calls.draft += 1; }}
        reportDraftState
        defaultDistanceUnit={null}
        isCardio={false}
        targetHint={HINT}
        initialEnabledMetrics={METRICS}
        deleteSetAction={noop}
        copilotFeedbackSignal="completed_as_planned"
        initialEffortRating={5}
        exerciseName="Bench Press"
        fallbackGoalLabel="4 sets - 8 reps - 135 lbs"
        disableDraftPersistence
      />
    </div>
  );
}

test("SetLoggerCard does not re-report to its parent when only the inline callbacks change", async () => {
  Object.assign(calls, { sets: 0, count: 0, draft: 0 });
  const updateDepthErrors: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (/Maximum update depth/i.test(String(args[0]))) updateDepthErrors.push(String(args[0]));
  };
  try {
    const { router } = createRouterSpy();
    render(
      <StrictMode>
        <AppProviders router={router} pathname="/session/s1">
          <Parent />
        </AppProviders>
      </StrictMode>,
    );
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

    // Mount reports the real state once (StrictMode may double it); the parent still learns the sets and draft.
    assert.ok(calls.sets >= 1, "mount reports the seeded sets");
    assert.ok(calls.draft >= 1, "mount reports the open draft");

    const afterMount = { ...calls };
    // Five parent renders with identical data, like five ticks of the session clock.
    for (let tick = 0; tick < 5; tick += 1) {
      await act(async () => { fireEvent.click(screen.getByTestId("parent-tick")); });
    }

    assert.deepEqual(
      { sets: calls.sets - afterMount.sets, count: calls.count - afterMount.count, draft: calls.draft - afterMount.draft },
      { sets: 0, count: 0, draft: 0 },
      "a parent render with unchanged data must not call onSetsChange / onSetCountChange / onDraftStateChange",
    );
    assert.deepEqual(updateDepthErrors, []);
  } finally {
    console.error = origError;
  }
});

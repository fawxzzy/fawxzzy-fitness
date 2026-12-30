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

type Report = { tag: string; kind: "sets" | "draft"; reps?: string; weight?: string; setCount?: number };

const SET_1 = { id: "set-1", set_index: 0, weight: 135, reps: 8, duration_seconds: null, distance: null, distance_unit: null, calories: null, is_warmup: false, notes: null, weight_unit: "lbs" as const };
const SET_2 = { ...SET_1, id: "set-2", set_index: 1, reps: 7 };
const ONE_SET = [SET_1];
const TWO_SETS = [SET_1, SET_2];
const HINT = lastHint();
const METRICS = { reps: true, weight: true, time: false, distance: false, calories: false };
const noop = async () => ({ ok: true as const });
const syncNoop = async () => ({ ok: true as const, data: { results: [] } });

// Module scope (not a prop): the lint rule forbids mutating props inside a component.
const reports: Report[] = [];

// Mirrors how SessionExerciseFocus renders the card: fresh inline callbacks on every render. The buttons stand in for
// the session clock (re-render, same data), a parent that swaps in different callbacks (tag A -> B), and a server
// refresh that brings a new set (initialSets changes).
function Parent() {
  const [tick, setTick] = useState(0);
  const [tag, setTag] = useState("A");
  const [initialSets, setInitialSets] = useState(ONE_SET);
  return (
    <div data-tick={tick}>
      <button type="button" data-testid="parent-tick" onClick={() => setTick((value) => value + 1)}>tick</button>
      <button type="button" data-testid="parent-use-b" onClick={() => setTag("B")}>use B</button>
      <button type="button" data-testid="parent-add-set" onClick={() => setInitialSets(TWO_SETS)}>add set</button>
      <SetLoggerCard
        userId="u1"
        sessionId="s1"
        sessionExerciseId="se-a"
        addSetAction={noop as never}
        syncQueuedSetLogsAction={syncNoop as never}
        unitLabel="lbs"
        initialSets={initialSets as never}
        onSetsChange={(sets) => { reports.push({ tag, kind: "sets", setCount: sets.length }); }}
        onDraftStateChange={(draft) => { reports.push({ tag, kind: "draft", reps: draft.formState?.reps, weight: draft.formState?.weight }); }}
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

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
}

async function click(testId: string) {
  await act(async () => { fireEvent.click(screen.getByTestId(testId)); });
  await settle();
}

async function type(inputMode: "numeric" | "decimal", value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[inputmode="${inputMode}"]`);
  assert.ok(input, `the logger renders its ${inputMode === "numeric" ? "reps" : "weight"} input`);
  await act(async () => { fireEvent.change(input, { target: { value } }); });
  await settle();
}

function renderParent() {
  reports.length = 0;
  const { router } = createRouterSpy();
  render(
    <StrictMode>
      <AppProviders router={router} pathname="/session/s1">
        <Parent />
      </AppProviders>
    </StrictMode>,
  );
}

function withUpdateDepthSpy(run: (errors: string[]) => Promise<void>) {
  return async () => {
    const errors: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      if (/Maximum update depth/i.test(String(args[0]))) errors.push(String(args[0]));
    };
    try {
      await run(errors);
    } finally {
      console.error = origError;
    }
  };
}

test("SetLoggerCard does not re-report to its parent when only the inline callbacks change", withUpdateDepthSpy(async (errors) => {
  renderParent();
  await settle();
  // Mount reports the real state (StrictMode may double it); the parent still learns the sets and the draft.
  assert.ok(reports.some((r) => r.kind === "sets" && r.setCount === 1), "mount reports the seeded set");
  assert.ok(reports.some((r) => r.kind === "draft"), "mount reports the open draft");

  const afterMount = reports.length;
  // Five parent renders with identical data, like five ticks of the session clock.
  for (let tick = 0; tick < 5; tick += 1) await click("parent-tick");
  assert.deepEqual(reports.slice(afterMount), [], "a parent render with unchanged data must not call onSetsChange / onDraftStateChange");
  assert.deepEqual(errors, []);
}));

test("SetLoggerCard reports real changes to the newest callback, never a stale one", withUpdateDepthSpy(async (errors) => {
  renderParent();
  await settle();

  // A real draft change reaches callback A.
  await type("numeric", "12");
  await type("decimal", "185");
  const lastDraftA = reports.filter((r) => r.kind === "draft").at(-1);
  assert.deepEqual(lastDraftA, { tag: "A", kind: "draft", reps: "12", weight: "185" }, "typed reps and weight reach the parent");

  // New callback identities (B), same data: nothing is reported again.
  const beforeSwap = reports.length;
  await click("parent-use-b");
  await click("parent-tick");
  assert.deepEqual(reports.slice(beforeSwap), [], "swapping to callbacks B with unchanged data reports nothing");

  // The next real draft change goes to B, not A.
  await type("numeric", "10");
  const afterDraft = reports.slice(beforeSwap);
  assert.ok(afterDraft.length > 0, "a real draft change after the swap is reported");
  assert.deepEqual(afterDraft.at(-1), { tag: "B", kind: "draft", reps: "10", weight: "185" }, "the draft change reaches callback B");
  assert.ok(afterDraft.every((r) => r.tag === "B"), "no report goes to the stale callback A");

  // A server refresh with a new set reaches B through the sets report.
  const beforeSets = reports.length;
  await click("parent-add-set");
  const afterSets = reports.slice(beforeSets);
  assert.ok(afterSets.some((r) => r.kind === "sets" && r.tag === "B" && r.setCount === 2), "the new set list reaches callback B");
  assert.ok(afterSets.every((r) => r.tag === "B"), "no sets report goes to the stale callback A");
  assert.deepEqual(errors, []);
}));

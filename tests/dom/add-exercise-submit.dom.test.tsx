import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProviders, createRouterSpy } from "./providers.tsx";
import { BottomActionsProvider, BottomActionsSlot } from "../../src/components/layout/bottom-actions.tsx";
import { SessionQuickAddExerciseForm } from "../../src/app/session/[id]/SessionQuickAddExerciseForm.tsx";
import { EditDayAddExerciseScreen } from "../../src/app/routines/[id]/edit/day/[dayId]/EditDayAddExerciseScreen.tsx";
import { detailScreenFixtureExercises, detailScreenFixtureStats } from "../../src/app/dev/detail-screens/fixtureData.ts";
import type { ActionResult } from "../../src/lib/action-result.ts";
import { EXERCISE_TIMER_UNAVAILABLE_MESSAGE } from "../../src/lib/add-exercise-error-copy.ts";

afterEach(() => cleanup());

// Node's global FormData rejects jsdom's form element (`new FormData(form)` throws cross-realm), so this file, which runs
// in its own process, uses jsdom's FormData the way a browser would.
Object.defineProperty(globalThis, "FormData", { value: window.FormData, configurable: true, writable: true });

// "Zed" names resolve to no bundled thumbnail: next/image cannot render under node:test (its CJS default export does not load there).
const EXERCISES = [{ ...detailScreenFixtureExercises[0]!, id: "zed-1", name: "Zed Lift" }];
const STATS = detailScreenFixtureStats().map((row) => ({ ...row, exerciseId: "zed-1", statsExerciseId: "zed-1" }));

function renderForm(addExerciseAction: (formData: FormData) => Promise<ActionResult>, stats = STATS) {
  const { router, calls } = createRouterSpy();
  render(
    <AppProviders router={router} pathname="/session/s1/add-exercise">
      <BottomActionsProvider>
        <SessionQuickAddExerciseForm
          sessionId="s1"
          exercises={EXERCISES}
          weightUnit="lbs"
          exerciseStats={stats}
          backHref="/session/s1"
          addExerciseAction={addExerciseAction}
        />
        <BottomActionsSlot />
      </BottomActionsProvider>
    </AppProviders>,
  );
  return calls;
}

// Nothing is preselected (DESIGN #3): pick the exercise first, the way a person does.
function selectExercise() {
  fireEvent.click(screen.getByText("Zed Lift"));
}

function addButton() {
  return screen.getByRole("button", { name: /Add Exercise|Adding exercise/u });
}

test("Add exercise: a slow add shows the pending state at once and a second tap does not call the action twice", async () => {
  const received: FormData[] = [];
  let release: (value: ActionResult) => void = () => {};
  const calls = renderForm((formData) => {
    received.push(formData);
    return new Promise<ActionResult>((resolve) => {
      release = resolve;
    });
  });

  // "Same as last time" fills the goal from history (SIMPLIFY #6).
  selectExercise();
  const lastTime = screen.getByRole("button", { name: "Same as last time" });
  assert.ok((lastTime.textContent ?? "").trim().length <= 14, "dock label fits DESIGN C12");
  fireEvent.click(lastTime);
  assert.equal((addButton() as HTMLButtonElement).disabled, false);

  fireEvent.click(addButton());
  await waitFor(() => assert.equal(received.length, 1));
  // Pending is visible while the action is still unresolved: the button is busy, disabled and says so to a screen reader.
  await waitFor(() => assert.equal(addButton().getAttribute("aria-busy"), "true"));
  assert.equal((addButton() as HTMLButtonElement).disabled, true);
  assert.ok(screen.getByText("Adding exercise"));

  // A second tap, and a second submit event straight on the form, must both be ignored while the first is in flight.
  fireEvent.click(addButton());
  fireEvent.submit(document.getElementById("session-quick-add-exercise-form") as HTMLFormElement);
  fireEvent.submit(document.getElementById("session-quick-add-exercise-form") as HTMLFormElement);
  assert.equal(received.length, 1, "the action ran once");
  assert.equal(received[0]?.get("sessionId"), "s1", "hidden fields still reach the action");

  await act(async () => {
    release({ ok: true });
  });
  await waitFor(() => assert.deepEqual(calls.push, ["/session/s1"]));
  assert.equal(addButton().getAttribute("aria-busy"), "false");
  assert.equal(received.length, 1);
});

test("Add exercise: after a failed add the button comes back and another tap can try again", async () => {
  let attempts = 0;
  renderForm(async () => {
    attempts += 1;
    return { ok: false, error: "Could not add exercise." } as ActionResult;
  });
  // The default 3 x 8–12 goal is complete on its own: pick and add, no goal typing.
  selectExercise();
  fireEvent.click(addButton());
  await waitFor(() => assert.equal(attempts, 1));
  await waitFor(() => assert.equal(addButton().getAttribute("aria-busy"), "false"));
  assert.equal((addButton() as HTMLButtonElement).disabled, false);
  fireEvent.click(addButton());
  await waitFor(() => assert.equal(attempts, 2));
});

test("Add exercise: picking a strength exercise and tapping Add submits the 3 x 8–12 default goal", async () => {
  const received: FormData[] = [];
  renderForm(async (formData) => {
    received.push(formData);
    return { ok: true } as ActionResult;
  });
  selectExercise();
  // Strength shows no time, distance or calorie field at all (docs/goal-schema-matrix.md).
  for (const name of ["targetDuration", "targetDistance", "targetCalories"]) {
    assert.equal(document.querySelector(`[name="${name}"]`), null, `${name} is not on screen`);
  }
  fireEvent.click(addButton());
  await waitFor(() => assert.equal(received.length, 1));
  assert.equal(received[0]?.get("targetSets"), "3");
  assert.equal(received[0]?.get("targetRepsMin"), "8");
  assert.equal(received[0]?.get("targetRepsMax"), "12");
  // Strength asks only Sets, Reps and Weight: no time, distance or calorie goal is sent (docs/goal-schema-matrix.md).
  assert.equal(received[0]?.get("targetDuration") ?? "", "");
  assert.equal(received[0]?.get("targetDistance") ?? "", "");
  assert.equal(received[0]?.get("targetCalories") ?? "", "");
});

test("Add exercise: without history there is no Same as last time button, only Add", () => {
  renderForm(async () => ({ ok: true }) as ActionResult, []);
  selectExercise();
  assert.equal(screen.queryByRole("button", { name: "Same as last time" }), null);
  assert.equal(screen.queryByRole("button", { name: /Use Last/u }), null);
  assert.ok(addButton());
});

// ---------------------------------------------------------------- routine day Add exercise: Exercise Timer setup (2026-12-11)

function renderRoutineDayForm(addExerciseAction: (formData: FormData) => Promise<ActionResult>, exerciseTimerSupported: boolean) {
  const { router } = createRouterSpy();
  render(
    <AppProviders router={router} pathname="/routines/r1/edit/day/d1/add-exercise">
      <BottomActionsProvider>
        <EditDayAddExerciseScreen
          routineId="r1"
          routineDayId="d1"
          dayIndex={1}
          cycleLengthDays={4}
          exercises={EXERCISES}
          weightUnit="lbs"
          addExerciseAction={addExerciseAction}
          resolveWorkoutPlanDecisionAction={async () => ({ ok: true }) as ActionResult}
          loadWorkoutPlanDecisionStateAction={async () => ({ ok: true }) as ActionResult}
          exerciseStats={STATS}
          backHref="/routines/r1/edit/day/d1"
          exerciseTimerSupported={exerciseTimerSupported}
        />
        <BottomActionsSlot />
      </BottomActionsProvider>
    </AppProviders>,
  );
}

test("Routine day Add exercise: the Exercise Timer setup is hidden until the day can store it", () => {
  renderRoutineDayForm(async () => ({ ok: true }) as ActionResult, false);
  selectExercise();
  assert.equal(document.querySelector("[data-exercise-timer-setup]"), null);
  assert.equal(document.querySelector('[name="exerciseTimerEnabled"]'), null);
});

test("Routine day Add exercise: with timer columns the setup shows, starts Off, and On is submitted with the day exercise", async () => {
  const received: FormData[] = [];
  renderRoutineDayForm(async (formData) => {
    received.push(formData);
    return { ok: true } as ActionResult;
  }, true);
  selectExercise();
  assert.ok(document.querySelector("[data-exercise-timer-setup]"));
  assert.equal((document.querySelector('[name="exerciseTimerEnabled"]') as HTMLInputElement).value, "false");
  const onTab = document.querySelector("[data-exercise-timer-setup] [data-segmented-control-value=\"on\"]");
  assert.ok(onTab, "the On option is rendered");
  fireEvent.click(onTab);
  assert.equal((document.querySelector('[name="exerciseTimerEnabled"]') as HTMLInputElement).value, "true");
  fireEvent.click(addButton());
  await waitFor(() => assert.equal(received.length, 1));
  assert.equal(received[0]?.get("routineDayId"), "d1");
  assert.equal(received[0]?.get("exerciseTimerEnabled"), "true");
  assert.equal(received[0]?.get("exerciseTimerMode"), "count_up");
});

test("Routine day Add exercise: 'timers aren't available yet' shows in the in-flow notice, never as inline red text", async () => {
  let attempts = 0;
  renderRoutineDayForm(async () => {
    attempts += 1;
    return { ok: false, error: EXERCISE_TIMER_UNAVAILABLE_MESSAGE } as ActionResult;
  }, true);
  selectExercise();
  fireEvent.click(document.querySelector("[data-exercise-timer-setup] [data-segmented-control-value=\"on\"]") as Element);
  fireEvent.click(addButton());
  await waitFor(() => assert.equal(attempts, 1));

  const shown = await screen.findByText(EXERCISE_TIMER_UNAVAILABLE_MESSAGE);
  assert.ok(shown.closest('[data-app-notice-stack="true"], [data-app-notice-flow-stack="true"]'), "the message is in the notice system");
  assert.equal(screen.getAllByText(EXERCISE_TIMER_UNAVAILABLE_MESSAGE).length, 1, "the message is shown once, only in the notice");
  const form = document.getElementById("routine-day-add-exercise-form") as HTMLFormElement;
  assert.ok(form, "the add form is on screen");
  assert.equal(form.querySelectorAll("[role='alert'], [class*='danger'], [class*='text-red'], [class*='error-text']").length, 0, "no inline error element in the form");
  assert.equal((form.textContent ?? "").includes("aren't available"), false, "no inline error text in the form");
  await waitFor(() => assert.equal(addButton().getAttribute("aria-busy"), "false"));
});

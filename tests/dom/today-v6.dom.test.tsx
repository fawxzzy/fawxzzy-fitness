import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProviders, createRouterSpy } from "./providers.tsx";
import { BottomActionsProvider } from "../../src/components/layout/bottom-actions.tsx";
import { TodayDayPicker, type TodayWeekData } from "../../src/app/today/TodayDayPicker.tsx";
import { CountUpNumber } from "../../src/components/ui/CountUpNumber.tsx";
import { EMPTY_TODAY_WEEK_PREFS, TODAY_WEEK_PREFS_COOKIE, parseTodayWeekPrefs } from "../../src/lib/today-week-prefs.ts";

// Today v6 (PR 7): the week strip, the day block, the missed day card (Do it today / Shift my week / Skip it with Undo),
// the rest day card, the first-time tip, and the count-up numbers that switch off under reduced motion.
// "Zed" names resolve to no bundled thumbnail (next/image cannot render under node:test).

// 2026-12-31 is a Thursday: the week is Mon 28 Dec to Sun 3 Jan.
const TODAY = "2026-12-31";
const BY_DATE: Record<string, number | null> = {
  "2026-12-22": 1,
  "2026-12-23": 2,
  "2026-12-24": 3,
  "2026-12-25": 1,
  "2026-12-26": 2,
  "2026-12-27": 3,
  "2026-12-28": 1,
  "2026-12-29": 2,
  "2026-12-30": 3,
  "2026-12-31": 1,
  "2027-01-01": 2,
  "2027-01-02": 3,
  "2027-01-03": 1,
};

function exercise(id: string, name: string, muscle: string, sets: number) {
  return {
    id,
    exerciseId: `ex-${id}`,
    name,
    targets: `${sets} sets • 8 reps`,
    targetSetsMin: sets,
    targetSetsMax: sets,
    primary_muscle: muscle,
    equipment: null,
    movement_pattern: null,
    image_howto_path: null,
    image_icon_path: null,
    slug: null,
    how_to_short: null,
  };
}

const days = [
  { id: "d1", dayIndex: 1, name: "Zed Push", isRest: false, state: "runnable" as const, invalidExerciseCount: 0, exercises: [exercise("e1", "Zed Bench", "Chest", 4), exercise("e2", "Zed Press", "Shoulders", 3)] },
  { id: "d2", dayIndex: 2, name: "Zed Pull", isRest: false, state: "runnable" as const, invalidExerciseCount: 0, exercises: [exercise("e3", "Zed Row", "Lats", 4)] },
  { id: "d3", dayIndex: 3, name: "Rest", isRest: true, state: "rest" as const, invalidExerciseCount: 0, exercises: [] },
];

function cookieValue() {
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${TODAY_WEEK_PREFS_COOKIE}=`));
  return match ? match.slice(TODAY_WEEK_PREFS_COOKIE.length + 1) : null;
}

// motion reads the preference once and then follows the media query's change event, so the stub is one object that
// flips `matches` and tells its listeners (a fresh stub per test would be ignored after the first read).
const reducedMotionQuery = {
  matches: false,
  media: "(prefers-reduced-motion: reduce)",
  listeners: new Set<(event: { matches: boolean }) => void>(),
  addEventListener(_type: string, listener: (event: { matches: boolean }) => void) { this.listeners.add(listener); },
  removeEventListener(_type: string, listener: (event: { matches: boolean }) => void) { this.listeners.delete(listener); },
  addListener(listener: (event: { matches: boolean }) => void) { this.listeners.add(listener); },
  removeListener(listener: (event: { matches: boolean }) => void) { this.listeners.delete(listener); },
};
Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: () => reducedMotionQuery });
// jsdom's window has SVGElement; motion checks for the global when it starts an animation.
Object.defineProperty(globalThis, "SVGElement", { configurable: true, writable: true, value: (window as unknown as { SVGElement: unknown }).SVGElement });

function setReducedMotion(reduce: boolean) {
  reducedMotionQuery.matches = reduce;
  for (const listener of reducedMotionQuery.listeners) listener({ matches: reduce });
}

function renderToday({ week, currentDayIndex = 1 }: { week?: Partial<TodayWeekData>; currentDayIndex?: number | null } = {}) {
  const { router, calls } = createRouterSpy();
  const data: TodayWeekData = {
    routineId: "routine-1",
    dayIndexByDate: BY_DATE,
    doneDates: ["2026-12-28"],
    routineStartDate: "2026-12-01",
    scheduleMode: "weekday_anchored",
    initialPrefs: EMPTY_TODAY_WEEK_PREFS,
    showFirstTimeTip: false,
    ...week,
  };
  const view = render(
    <AppProviders router={router} pathname="/today">
      <BottomActionsProvider>
        <TodayDayPicker days={days} currentDayIndex={currentDayIndex} routineName="Atlas" startDate="2026-12-01" todayDate={TODAY} week={data} />
      </BottomActionsProvider>
    </AppProviders>,
  );
  return { ...view, calls };
}

beforeEach(() => {
  setReducedMotion(false);
  document.cookie = `${TODAY_WEEK_PREFS_COOKIE}=; Max-Age=0; path=/`;
});

afterEach(() => {
  cleanup();
});

test("the strip shows seven days with today marked; tapping a day previews it without changing today", () => {
  renderToday();
  const strip = document.querySelector("[data-today-week-strip]");
  assert.ok(strip);
  assert.equal(strip.querySelectorAll("[data-today-week-day]").length, 7);
  const today = strip.querySelector(`[data-today-week-day="${TODAY}"]`);
  assert.equal(today?.getAttribute("aria-current"), "date");
  assert.match(document.querySelector("[data-today-exercise-list]")?.textContent ?? "", /Zed Bench/);

  fireEvent.click(strip.querySelector('[data-today-week-day="2027-01-01"]')!);
  const list = document.querySelector("[data-today-exercise-list]")?.textContent ?? "";
  assert.match(list, /Zed Row/, "Friday is the pull day");
  assert.doesNotMatch(list, /Zed Bench/);
  assert.equal(strip.querySelector('[data-today-week-day="2027-01-01"]')?.getAttribute("aria-pressed"), "true");
  assert.equal(strip.querySelector(`[data-today-week-day="${TODAY}"]`)?.getAttribute("aria-current"), "date", "today keeps its ring");
  assert.equal(cookieValue(), null, "previewing writes nothing");
});

test("the exercises sit on one surface with hairlines between the rows", () => {
  renderToday();
  const list = document.querySelector("[data-today-exercise-list]");
  assert.ok(list);
  const rows = list.querySelectorAll("[data-today-exercise-row]");
  assert.equal(rows.length, 2);
  assert.doesNotMatch(rows[0].className, /border-t/);
  assert.match(rows[1].className, /border-t/);
  assert.equal(list.querySelectorAll("[data-today-exercise-card]").length, 0, "no separate cards");
});

test("missed day: Skip it hides the card and Undo brings it back; the choice lives in the device-local setting", async () => {
  renderToday();
  assert.ok(screen.getByText("You missed Tuesday: Zed Pull"));
  fireEvent.click(screen.getByTestId("today-missed-skip"));
  assert.equal(document.querySelector("[data-today-missed-card]"), null);
  assert.deepEqual(parseTodayWeekPrefs(cookieValue()).skippedDates, ["2026-12-29"]);

  const undo = await screen.findByRole("button", { name: "Undo" });
  fireEvent.click(undo);
  await waitFor(() => assert.ok(document.querySelector("[data-today-missed-card]")));
  assert.deepEqual(parseTodayWeekPrefs(cookieValue()).skippedDates, []);
});

test("missed day: Shift my week moves today to the missed day, leaves a note with Undo, and Undo restores the plan", () => {
  renderToday();
  fireEvent.click(screen.getByTestId("today-missed-shift"));
  assert.equal(document.querySelector("[data-today-missed-card]"), null);
  assert.match(document.querySelector("[data-today-shift-note]")?.textContent ?? "", /Week shifted by 2 days/);
  assert.match(document.querySelector("[data-today-exercise-list]")?.textContent ?? "", /Zed Row/, "today now shows the missed pull day");
  assert.equal(parseTodayWeekPrefs(cookieValue()).shift?.days, 2);

  fireEvent.click(screen.getByTestId("today-shift-undo"));
  assert.equal(document.querySelector("[data-today-shift-note]"), null);
  assert.match(document.querySelector("[data-today-exercise-list]")?.textContent ?? "", /Zed Bench/);
  assert.equal(parseTodayWeekPrefs(cookieValue()).shift, null);
  assert.ok(document.querySelector("[data-today-missed-card]"), "the missed day card is back");
});

test("missed day: Do it today previews the missed day and changes nothing stored", () => {
  renderToday();
  fireEvent.click(screen.getByTestId("today-missed-do-it"));
  assert.match(document.querySelector("[data-today-exercise-list]")?.textContent ?? "", /Zed Row/);
  assert.equal(cookieValue(), null);
});

test("nothing is missed when the past training days were done", () => {
  renderToday({ week: { doneDates: ["2026-12-28", "2026-12-29"] } });
  assert.equal(document.querySelector("[data-today-missed-card]"), null);
});

test("rest day: Take it easy with Stretches and Train anyway; Train anyway previews the next training day", () => {
  renderToday({ currentDayIndex: 3 });
  const card = document.querySelector("[data-today-rest-card]");
  assert.ok(card);
  assert.match(card.textContent ?? "", /Take it easy/);
  assert.ok(screen.getByTestId("today-rest-stretches"));
  fireEvent.click(screen.getByTestId("today-rest-train-anyway"));
  assert.equal(document.querySelector("[data-today-rest-card]"), null);
  assert.ok(document.querySelector("[data-today-exercise-list]"));
});

test("first-time tip shows until dismissed, and the dismissal is remembered on the device", () => {
  renderToday({ week: { showFirstTimeTip: true } });
  assert.ok(document.querySelector("[data-today-first-time-tip]"));
  fireEvent.click(screen.getByTestId("today-tip-dismiss"));
  assert.equal(document.querySelector("[data-today-first-time-tip]"), null);
  assert.equal(parseTodayWeekPrefs(cookieValue()).tipDismissed, true);
  cleanup();
  renderToday({ week: { showFirstTimeTip: true, initialPrefs: parseTodayWeekPrefs(cookieValue()) } });
  assert.equal(document.querySelector("[data-today-first-time-tip]"), null, "stays dismissed");
});

test("the day block shows the three numbers for the day", () => {
  renderToday();
  const block = document.querySelector("[data-today-day-block]");
  assert.ok(block, "day block is drawn");
  assert.match(block.textContent ?? "", /Atlas/);
  assert.match(block.textContent ?? "", /Zed Push|Push/);
  assert.equal(block.querySelectorAll("[data-count-up]").length, 3);
  assert.deepEqual(Array.from(block.querySelectorAll("[data-count-up]")).slice(0, 2).map((node) => node.getAttribute("data-count-up")), ["2", "7"]);
});

test("count-up: reduced motion sets the value at once with no frames", async () => {
  setReducedMotion(true);
  let frames = 0;
  const realRaf = window.requestAnimationFrame;
  window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    frames += 1;
    return realRaf(callback);
  }) as typeof window.requestAnimationFrame;
  try {
    const { container } = render(<CountUpNumber value={42} />);
    assert.equal(container.querySelector("[data-count-up]")?.textContent, "42");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    assert.equal(container.querySelector("[data-count-up]")?.textContent, "42");
    assert.equal(frames, 0, "no animation frame was requested");
  } finally {
    window.requestAnimationFrame = realRaf;
  }
});

test("count-up: with motion on the final value is in the first paint and the number settles on it", async () => {
  const { container, rerender } = render(<CountUpNumber value={30} />);
  assert.equal(container.querySelector("[data-count-up]")?.getAttribute("data-count-up"), "30");
  await waitFor(() => assert.equal(container.querySelector("[data-count-up]")?.textContent, "30"), { timeout: 1500 });
  rerender(<CountUpNumber value={45} />);
  await waitFor(() => assert.equal(container.querySelector("[data-count-up]")?.textContent, "45"), { timeout: 1500 });
});

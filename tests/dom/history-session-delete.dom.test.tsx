import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProviders, createRouterSpy } from "./providers.tsx";
import { HistorySessionDeleteMenu } from "../../src/components/history/HistorySessionDeleteMenu.tsx";
import { pendingWorkoutDeletes } from "../../src/lib/pending-workout-deletes.ts";
import { buildHistorySessionDeleteCopy } from "../../src/lib/history-session-delete-copy.ts";

// v6 PR 11 (2027-01-01): Delete workout is a red instant Delete with an Undo pill, no confirm (it replaced the named
// confirm of History review item 3 / DESIGN #7). The workout leaves the lists at once, the screen goes back to History,
// and the real delete runs only after the Undo window. Each test uses its own session id: the pending store is module-wide.

const FAILURE = "Could not delete this session. Try again.";
const WINDOW_MS = 120;

afterEach(() => {
  cleanup();
});

function renderSessionDelete(sessionId: string, commit: (sessionId: string) => Promise<{ ok: boolean; error?: string }>) {
  const { router, calls } = createRouterSpy();
  const events: string[] = [];
  const copy = buildHistorySessionDeleteCopy({ dayTitle: "Day 5", dayName: "Legs", dateLabel: "Nov 21", exerciseCount: 4 });
  render(
    <AppProviders router={router} pathname={`/history/${sessionId}`}>
      <HistorySessionDeleteMenu
        sessionId={sessionId}
        commitAction={async (id) => {
          events.push(`commit:${id}`);
          return commit(id);
        }}
        onBeforeCommit={() => events.push("before")}
        sessionName={copy.name}
        failureMessage={FAILURE}
        undoWindowMs={WINDOW_MS}
      />
    </AppProviders>,
  );
  return { events, calls };
}

function tapDelete() {
  fireEvent.click(screen.getByRole("button", { name: "Actions for Day 5" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete workout" }));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("delete copy names the session and counts what goes with it", () => {
  assert.deepEqual(buildHistorySessionDeleteCopy({ dayTitle: "Day 5", dateLabel: "Nov 21", exerciseCount: 4 }), {
    name: "Day 5",
    triggerAriaLabel: "Delete Day 5",
    title: "Delete Day 5?",
    consequence: "Removes the Nov 21 workout and its 4 exercises. This cannot be undone.",
  });
  assert.equal(buildHistorySessionDeleteCopy({ dayTitle: " ", dayName: "Legs", exerciseCount: 1 }).consequence, "Removes this workout and its 1 exercise. This cannot be undone.");
  assert.equal(buildHistorySessionDeleteCopy({ exerciseCount: 0 }).title, "Delete this workout?");
});

test("History session delete: one tap hides the workout, goes to History, shows the Undo pill and commits nothing yet", async () => {
  const { events, calls } = renderSessionDelete("log-a", async () => ({ ok: true }));

  tapDelete();

  assert.equal(screen.queryByRole("dialog"), null, "no confirm dialog");
  assert.deepEqual(calls.push, ["/history"]);
  assert.equal(pendingWorkoutDeletes.getSnapshot().has("log-a"), true);
  assert.ok(document.querySelector("[data-app-notice-pill]"), "the Undo pill is up");
  assert.deepEqual(events, [], "nothing is sent inside the window");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  });
  assert.equal(pendingWorkoutDeletes.getSnapshot().has("log-a"), false, "Undo shows the workout again");
  await act(async () => {
    await sleep(WINDOW_MS + 80);
  });
  assert.deepEqual(events, [], "Undo means the delete never runs");
});

test("History session delete: after the window the delete runs once, with the local pin marker before it", async () => {
  const { events } = renderSessionDelete("log-b", async () => ({ ok: true }));

  tapDelete();
  await act(async () => {
    await sleep(WINDOW_MS + 80);
  });

  assert.deepEqual(events, ["before", "commit:log-b"]);
  assert.equal(pendingWorkoutDeletes.getSnapshot().has("log-b"), true, "stays hidden once it is really gone");
});

test("History session delete: a refused delete shows the workout again, says so, and refreshes the screen", async () => {
  const { calls } = renderSessionDelete("log-c", async () => ({ ok: false, error: "not_found" }));

  tapDelete();
  await act(async () => {
    await sleep(WINDOW_MS + 80);
  });

  const notice = await waitFor(() => screen.getByRole("alert"));
  assert.equal(notice.textContent?.includes("That item is no longer there. The screen has been refreshed."), true);
  assert.equal(calls.refresh, 1);
  assert.equal(pendingWorkoutDeletes.getSnapshot().has("log-c"), false);
});

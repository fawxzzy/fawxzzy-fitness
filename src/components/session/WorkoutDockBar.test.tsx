import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkoutDockBar } from "./WorkoutDockBar";
import { WorkoutDockProvider } from "./workoutDock";
import { WorkoutSetFeelProvider } from "./workoutSetFeelContext";

const noop = () => {};

function render(rest: boolean) {
  return renderToStaticMarkup(
    <WorkoutSetFeelProvider>
      <WorkoutDockProvider>
        <WorkoutDockBar
          rest={rest ? { state: { endsAt: 91000, totalSeconds: 90 }, now: 1000, onAdjust: noop, onSkip: noop } : null}
          finishButton={<button type="button">Finish</button>}
          renderActions={(row) => <form>{row}</form>}
          fallbackSecondary={<a href="/x">Add</a>}
        />
      </WorkoutDockProvider>
    </WorkoutSetFeelProvider>,
  );
}

test("without a registered Log set action the dock keeps the add + Finish split", () => {
  const html = render(false);
  assert.match(html, /data-workout-dock/);
  assert.match(html, />Add</);
  assert.match(html, />Finish</);
  assert.doesNotMatch(html, /data-rest-timer/);
  assert.doesNotMatch(html, /data-dock-log/);
});

test("the rest card draws above the action row when a rest timer runs", () => {
  const html = render(true);
  assert.match(html, /data-rest-timer="running"/);
  assert.ok(html.indexOf("data-rest-timer") < html.indexOf(">Finish<"), "rest card sits above the buttons");
  assert.doesNotMatch(html, /data-set-feel-row/, "no feel row until a set has been logged");
});

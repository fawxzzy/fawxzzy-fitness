import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { describeExerciseTimerSetup, ExerciseTimerSetup } from "./ExerciseTimerSetup.tsx";

const STOPWATCH_ON = "A stopwatch for this exercise. You start it in your workout.";
const STOPWATCH_OFF = "Optional stopwatch for this exercise. Not a rest timer.";

test("the setup line names what the saved timer runs: stopwatch, or a countdown with its length", () => {
  // Add flow (nothing saved yet) and saved count-up setups: the stopwatch copy, unchanged.
  assert.equal(describeExerciseTimerSetup({ enabled: true }), STOPWATCH_ON);
  assert.equal(describeExerciseTimerSetup({ enabled: false }), STOPWATCH_OFF);
  assert.equal(describeExerciseTimerSetup({ enabled: true, mode: "count_up", targetSeconds: null }), STOPWATCH_ON);
  // A saved countdown never reads "stopwatch".
  assert.equal(describeExerciseTimerSetup({ enabled: true, mode: "countdown", targetSeconds: 45 }), "A 45-second countdown for this exercise. You start it in your workout.");
  assert.equal(describeExerciseTimerSetup({ enabled: false, mode: "countdown", targetSeconds: 45 }), "Optional 45-second countdown for this exercise. Not a rest timer.");
  assert.equal(describeExerciseTimerSetup({ enabled: true, mode: "countdown", targetSeconds: 120 }), "A 2-minute countdown for this exercise. You start it in your workout.");
  assert.equal(describeExerciseTimerSetup({ enabled: true, mode: "countdown", targetSeconds: 90 }), "A 1:30 countdown for this exercise. You start it in your workout.");
  assert.equal(describeExerciseTimerSetup({ enabled: true, mode: "countdown", targetSeconds: null }), "A countdown for this exercise. You start it in your workout.");
});

test("rendered: the add flow shows the stopwatch line; an existing countdown shows its countdown line and posts its setup back", () => {
  const addFlow = renderToStaticMarkup(<ExerciseTimerSetup />);
  assert.ok(addFlow.includes(STOPWATCH_OFF));

  const savedCountdown = renderToStaticMarkup(<ExerciseTimerSetup enabled defaultMode="countdown" defaultTargetSeconds={45} />);
  assert.ok(savedCountdown.includes("A 45-second countdown for this exercise."));
  assert.ok(!savedCountdown.includes("stopwatch"));
  assert.match(savedCountdown, /name="exerciseTimerMode" value="countdown"/u);
  assert.match(savedCountdown, /name="exerciseTimerTargetSeconds" value="45"/u);
});

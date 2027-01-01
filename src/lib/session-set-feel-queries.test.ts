import assert from "node:assert/strict";
import test from "node:test";
import { getSavedSetFeelForSession, toSavedSetFeel } from "./session-set-feel-queries";

test("saved rows keep only known feel and flag values", () => {
  assert.deepEqual(
    toSavedSetFeel([
      { id: "s1", feel: "hard", flag: "pain" },
      { id: "s2", feel: "weird", flag: null },
      { id: "s3", feel: null, flag: "form" },
    ]),
    { feels: { s1: "hard" }, flags: { s1: "pain", s3: "form" } },
  );
});

test("with the flag off the database is never touched", async () => {
  const previous = process.env.FITNESS_FLAG_SET_FEEL_PERSISTENCE;
  delete process.env.FITNESS_FLAG_SET_FEEL_PERSISTENCE;
  try {
    const trap = new Proxy({}, { get() { throw new Error("database touched while the flag is off"); } });
    assert.deepEqual(await getSavedSetFeelForSession(trap, { userId: "u", sessionExerciseIds: ["a"] }), { feels: {}, flags: {} });
  } finally {
    if (previous !== undefined) process.env.FITNESS_FLAG_SET_FEEL_PERSISTENCE = previous;
  }
});

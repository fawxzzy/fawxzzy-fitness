import assert from "node:assert/strict";
import test from "node:test";
import { SET_FEEL_PERSISTENCE_FLAG_ENV, isSetFeelPersistenceEnabled } from "./session-set-feel-flag";

test("the set feel flag is off unless the env var says on", () => {
  assert.equal(isSetFeelPersistenceEnabled({}), false);
  assert.equal(isSetFeelPersistenceEnabled({ [SET_FEEL_PERSISTENCE_FLAG_ENV]: "" }), false);
  assert.equal(isSetFeelPersistenceEnabled({ [SET_FEEL_PERSISTENCE_FLAG_ENV]: "nonsense" }), false);
  assert.equal(isSetFeelPersistenceEnabled({ [SET_FEEL_PERSISTENCE_FLAG_ENV]: "0" }), false);
  assert.equal(isSetFeelPersistenceEnabled({ [SET_FEEL_PERSISTENCE_FLAG_ENV]: "1" }), true);
  assert.equal(isSetFeelPersistenceEnabled({ [SET_FEEL_PERSISTENCE_FLAG_ENV]: "on" }), true);
});

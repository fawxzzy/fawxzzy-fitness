import assert from "node:assert/strict";
import test from "node:test";
import { ROUTINE_FIND_WEIGHT_FLAG_ENV, isRoutineFindWeightEnabled } from "./routine-find-weight-flag";

test("the find-your-weight flag is off unless the env var says on", () => {
  assert.equal(isRoutineFindWeightEnabled({}), false);
  assert.equal(isRoutineFindWeightEnabled({ [ROUTINE_FIND_WEIGHT_FLAG_ENV]: "" }), false);
  assert.equal(isRoutineFindWeightEnabled({ [ROUTINE_FIND_WEIGHT_FLAG_ENV]: "nonsense" }), false);
  assert.equal(isRoutineFindWeightEnabled({ [ROUTINE_FIND_WEIGHT_FLAG_ENV]: "0" }), false);
  assert.equal(isRoutineFindWeightEnabled({ [ROUTINE_FIND_WEIGHT_FLAG_ENV]: "1" }), true);
  assert.equal(isRoutineFindWeightEnabled({ [ROUTINE_FIND_WEIGHT_FLAG_ENV]: "on" }), true);
});

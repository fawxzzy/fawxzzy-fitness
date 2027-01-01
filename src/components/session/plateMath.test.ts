import assert from "node:assert/strict";
import test from "node:test";
import { computePlates, describePlates, isBarbellEquipment } from "./plateMath.ts";

test("225 lb is two 45s a side; the empty bar reads Empty bar", () => {
  assert.deepEqual(computePlates(225, "lbs")?.plates, [45, 45]);
  assert.equal(describePlates(225, "lbs"), "Each side: 45 + 45 lbs");
  assert.equal(describePlates(45, "lbs"), "Empty bar");
  assert.equal(describePlates(20, "kg"), "Empty bar");
});

test("mixed plates go heaviest first and kg uses the metric set", () => {
  assert.equal(describePlates(165, "lbs"), "Each side: 45 + 10 + 5 lbs");
  assert.equal(describePlates(100, "kg"), "Each side: 25 + 15 lbs".replace("lbs", "kg"));
});

test("a weight no plates cover says to round, a weight under the bar shows nothing", () => {
  assert.match(describePlates(137, "lbs") ?? "", /round to the nearest plate/);
  assert.equal(describePlates(30, "lbs"), null);
  assert.equal(describePlates(0, "lbs"), null);
  assert.equal(describePlates(Number.NaN, "kg"), null);
});

test("only barbell equipment gets plate math", () => {
  assert.equal(isBarbellEquipment("barbell"), true);
  assert.equal(isBarbellEquipment(" Barbell "), true);
  assert.equal(isBarbellEquipment("dumbbell"), false);
  assert.equal(isBarbellEquipment(null), false);
});

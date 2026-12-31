import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("routine home keeps the route header in the server page floating slot", () => {
  const pageSource = readFileSync(new URL("./[id]/page.tsx", import.meta.url), "utf8");
  const frameSource = readFileSync(new URL("./[id]/RoutineHomeFrame.tsx", import.meta.url), "utf8");
  const clientSource = readFileSync(new URL("./RoutineHomeClient.tsx", import.meta.url), "utf8");

  // The server page renders the shared frame, which owns the floating slot header (also measured by the emulation fixture).
  assert.match(pageSource, /<RoutineHomeFrame\b/);
  assert.match(frameSource, /floatingHeader=\{\(\s*<ScreenHeader\s+kind="detail"/);
  assert.doesNotMatch(pageSource, /RoutinesRouteHeaderCard|HeaderInfoRail|TopRightBackButton/);
  assert.doesNotMatch(frameSource, /RoutinesRouteHeaderCard|HeaderInfoRail|TopRightBackButton/);
  assert.doesNotMatch(clientSource, /createPortal/);
  assert.doesNotMatch(clientSource, /RoutinesRouteHeaderCard/);
});

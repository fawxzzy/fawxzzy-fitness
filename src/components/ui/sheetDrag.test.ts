import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SHEET_DRAG_CLOSE_PX, shouldCloseSheetOnDrag } from "@/components/ui/sheetDrag";

test("a sheet closes only when dragged down more than 90 px", () => {
  assert.equal(SHEET_DRAG_CLOSE_PX, 90);
  assert.equal(shouldCloseSheetOnDrag(91), true);
  assert.equal(shouldCloseSheetOnDrag(90), false);
  assert.equal(shouldCloseSheetOnDrag(40), false);
  assert.equal(shouldCloseSheetOnDrag(-200), false);
  assert.equal(shouldCloseSheetOnDrag(Number.NaN), false);
});

test("the one Sheet drags from the handle and title row only, springs up, and does not drag under reduced motion", async () => {
  const source = await readFile(new URL("./Sheet.tsx", import.meta.url), "utf8");
  assert.match(source, /dragListener=\{false\}/);
  assert.match(source, /dragControls\.start\(event\)/);
  assert.match(source, /data-sheet-drag-zone/);
  assert.match(source, /drag=\{reduceMotion \|\| !isPresent \? false : "y"\}/);
  assert.match(source, /shouldCloseSheetOnDrag\(info\.offset\.y\)/);
  assert.match(source, /SHEET_SPRING/);
  // The scrolling body is outside the drag zone, so a scroll can never close the sheet.
  const zoneStart = source.indexOf("data-sheet-drag-zone");
  const bodyStart = source.indexOf("overlayChromeClassNames.body");
  assert.ok(zoneStart > 0 && bodyStart > zoneStart);
});

import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SetFeelRow } from "./SetFeelRow";

test("feel row shows How was it? with Easy, Good, Hard and a flag button", () => {
  const html = renderToStaticMarkup(<SetFeelRow feel={null} flag={null} onFeelChange={() => {}} onFlagChange={() => {}} />);
  assert.match(html, /How was it\?/);
  for (const label of ["Easy", "Good", "Hard"]) {
    assert.match(html, new RegExp(`data-set-feel-option="${label.toLowerCase()}"[^>]*>${label}<`));
  }
  assert.match(html, /aria-label="Flag this set \(pain or form\)"/);
  assert.doesNotMatch(html, /data-set-flag-options/, "pain/form chips stay closed until the flag is opened");
});

test("the chosen feel is aria-pressed and a chosen flag opens the flag chips", () => {
  const html = renderToStaticMarkup(<SetFeelRow feel="hard" flag="pain" onFeelChange={() => {}} onFlagChange={() => {}} />);
  assert.match(html, /aria-pressed="true"[^>]*data-set-feel-option="hard"/);
  assert.match(html, /aria-pressed="false"[^>]*data-set-feel-option="easy"/);
  assert.match(html, /data-set-flag-options/);
  assert.match(html, /aria-pressed="true"[^>]*data-set-flag-option="pain"/);
  assert.doesNotMatch(html, /1RM|volume|back-off|to failure/i);
});

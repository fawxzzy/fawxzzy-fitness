import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkoutSetList } from "./WorkoutSetList";
import { buildSetListRows } from "./setListRows";

test("set list renders done, warm-up, up-now and to-do states", () => {
  const rows = buildSetListRows({
    sets: [{ stableId: "w", isWarmup: true }, { stableId: "a", isWarmup: false }],
    feels: { a: "hard" },
    flags: { a: "form" },
    justLoggedId: "a",
    plannedSets: 4,
    targetLabelFor: () => "10 x 165 lb",
  });
  const html = renderToStaticMarkup(
    <WorkoutSetList rows={rows} summaryFor={(id) => `sum-${id}`} deletingIds={[]} onDelete={() => {}} deleteLabelNoun="set" />,
  );
  assert.match(html, /data-set-row-kind="warmup"[\s\S]*>W</, "warm-up shows an amber W");
  assert.match(html, /data-set-row-kind="done"/);
  assert.match(html, /data-set-just-logged="true"/, "a just-logged set pops");
  assert.match(html, /data-set-feel="hard"[^>]*>Hard</);
  assert.match(html, /data-set-flag="form"[^>]*>Form</);
  assert.match(html, /aria-label="Delete set 1"/);
  assert.match(html, /Up now · 10 x 165 lb/);
  assert.match(html, /aria-current="step"/);
  assert.equal((html.match(/>To do</g) ?? []).length, 2, "sets 3 and 4 are still to do");
  assert.doesNotMatch(html, /1RM|volume|back-off|to failure/i);
});

test("the PR 9 up-line slot renders only when something is passed", () => {
  const rows = buildSetListRows({ sets: [], plannedSets: 1 });
  const without = renderToStaticMarkup(<WorkoutSetList rows={rows} summaryFor={() => ""} deletingIds={[]} onDelete={() => {}} deleteLabelNoun="set" />);
  assert.doesNotMatch(without, /data-workout-up-line-slot/);
  const withSlot = renderToStaticMarkup(<WorkoutSetList rows={rows} summaryFor={() => ""} deletingIds={[]} onDelete={() => {}} deleteLabelNoun="set" upLineSlot={<span>line</span>} />);
  assert.match(withSlot, /data-workout-up-line-slot/);
});

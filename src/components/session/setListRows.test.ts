import assert from "node:assert/strict";
import test from "node:test";
import { buildSetListRows, formatRepsWeightTarget } from "./setListRows";

const s = (id: string, isWarmup = false) => ({ stableId: id, isWarmup });

test("done sets number from 1, warm-ups are W and never take a number", () => {
  const rows = buildSetListRows({ sets: [s("w", true), s("a"), s("b")], plannedSets: 0, showCurrent: false });
  assert.deepEqual(rows.map((row) => [row.kind, row.numberLabel]), [["warmup", "W"], ["done", "1"], ["done", "2"]]);
});

test("the up-now row follows the logged sets and later sets are to do up to the plan", () => {
  const rows = buildSetListRows({
    sets: [s("a")],
    plannedSets: 4,
    targetLabelFor: (index) => `t${index}`,
  });
  assert.deepEqual(rows.map((row) => row.kind), ["done", "current", "todo", "todo"]);
  const current = rows[1];
  assert.equal(current.kind === "current" && current.targetLabel, "t1");
  const last = rows[3];
  assert.equal(last.kind === "todo" && last.targetLabel, "t3");
  assert.equal(last.kind === "todo" && last.setNumber, 4);
});

test("no plan still shows the up-now row and no to-do rows", () => {
  const rows = buildSetListRows({ sets: [], plannedSets: null });
  assert.deepEqual(rows.map((row) => row.kind), ["current"]);
});

test("a finished plan keeps an up-now row for an extra set", () => {
  const rows = buildSetListRows({ sets: [s("a"), s("b")], plannedSets: 2 });
  assert.deepEqual(rows.map((row) => row.kind), ["done", "done", "current"]);
});

test("hidden sets (delete waiting for Undo) are neither shown nor counted", () => {
  const rows = buildSetListRows({ sets: [s("a"), s("b"), s("c")], hiddenIds: new Set(["b"]), plannedSets: 3 });
  assert.deepEqual(rows.map((row) => row.kind === "done" ? row.numberLabel : row.kind), ["1", "2", "current"]);
});

test("feel, flag and the just-logged pop ride on the done row", () => {
  const rows = buildSetListRows({
    sets: [s("a"), s("b")],
    plannedSets: 0,
    showCurrent: false,
    feels: { a: "hard" },
    flags: { b: "pain" },
    justLoggedId: "b",
  });
  const [a, b] = rows;
  assert.equal(a.kind === "done" && a.feel, "hard");
  assert.equal(a.kind === "done" && a.justLogged, false);
  assert.equal(b.kind === "done" && b.flag, "pain");
  assert.equal(b.kind === "done" && b.justLogged, true);
});

test("to-do rows are capped", () => {
  const rows = buildSetListRows({ sets: [], plannedSets: 99 });
  assert.equal(rows.length, 1 + 12);
});

test("formatRepsWeightTarget", () => {
  assert.equal(formatRepsWeightTarget({ repsMax: 10, weightMax: 165, weightUnit: "lbs" }, "lbs"), "10 x 165 lb");
  assert.equal(formatRepsWeightTarget({ repsMin: 8, weightMin: 60, weightUnit: "kg" }, "lbs"), "8 x 60 kg");
  assert.equal(formatRepsWeightTarget({ repsMin: 8 }, "lbs"), "8 reps");
  assert.equal(formatRepsWeightTarget({ durationSeconds: 60 }, "lbs"), null);
  assert.equal(formatRepsWeightTarget(null, "lbs"), null);
});

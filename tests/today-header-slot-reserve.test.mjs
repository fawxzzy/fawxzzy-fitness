// Today floating header slot contract (CI emulation red 2026-12-29, CLS 0.101 on today-default).
// The slot the day picker portals the "Today" header into must reserve the header height before hydration;
// an empty 0px slot made content paint first and jump 76px down on slow devices.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(join(root, dir))) {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

test("header token reserves the 4.75rem tab header with subtitle", () => {
  assert.match(read("src/components/ui/app/headerTokens.ts"), /tabHeaderWithSubtitleReserve\s*=\s*"min-h-\[4\.75rem\]"/);
});

test("TodayFloatingHeaderSlot keeps the portal id and reserves height", () => {
  const src = read("src/app/today/TodayFloatingHeaderSlot.tsx");
  assert.match(src, /id="today-floating-header-slot"/);
  assert.match(src, /className=\{tabHeaderWithSubtitleReserve\}/);
});

test("no raw empty today-floating-header-slot div remains in src", () => {
  const offenders = sourceFiles("src").filter((f) => /<div\s+id="today-floating-header-slot"\s*\/>/.test(read(f)));
  assert.deepEqual(offenders, []);
});

test("emulation harness names shifting elements and can throttle the CPU", () => {
  const src = read("scripts/emulation/run.mjs");
  assert.match(src, /describeShifts/);
  assert.match(src, /--cpu-throttle/);
});

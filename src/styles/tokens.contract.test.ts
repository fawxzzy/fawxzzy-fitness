import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { buildPreHydrationAppThemePrimerScript, getAppThemeCssVariables, ROSE_APP_THEME, DEFAULT_APP_THEME, APP_THEME_VARIABLE_NAMES } from "../lib/app-theme";
import { buildPreHydrationAppBootPrimerScript } from "../lib/app-boot-primer";
import {
  designTokens,
  dsColors,
  dsDurationMs,
  dsFontFamily,
  dsHaptics,
  dsMotion,
  dsRadius,
  dsSpace,
  dsType,
} from "./tokens";

// Version 6 tokens (docs/redesign-v6/v6-build-handoff.md section 1): the typed mirror in tokens.ts and the --ds-* custom
// properties in globals.css are one set of values; this contract fails when either side moves alone.

const globalsUrl = new URL("../app/globals.css", import.meta.url);

async function readRoot() {
  const css = (await readFile(globalsUrl, "utf8")).replace(/\r\n/g, "\n");
  const start = css.indexOf(":root {\n  color-scheme: dark;");
  assert.ok(start >= 0, "the default :root block exists");
  const end = css.indexOf("\n}\n", start);
  return { css, root: css.slice(start, end) };
}

function prop(root: string, name: string) {
  const match = root.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, "m"));
  assert.ok(match, `${name} is defined in :root`);
  return match[1].trim();
}

function hexToTriplet(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

test("colour roles in globals.css equal the typed tokens, hex for hex", async () => {
  const { root } = await readRoot();
  const roles: Array<[string, keyof typeof dsColors]> = [
    ["--ds-bg-rgb", "bg"],
    ["--ds-s1-rgb", "s1"],
    ["--ds-s2-rgb", "s2"],
    ["--ds-s3-rgb", "s3"],
    ["--ds-s4-rgb", "s4"],
    ["--ds-ink-rgb", "ink"],
    ["--ds-secondary-rgb", "secondary"],
    ["--ds-muted-rgb", "muted"],
    ["--ds-accent-fill-rgb", "accentFill"],
    ["--ds-accent-text-rgb", "accentText"],
    ["--ds-amber-rgb", "amber"],
    ["--ds-danger-rgb", "danger"],
  ];
  for (const [name, key] of roles) {
    // The CSS line carries a trailing /* #hex */ comment; the value is the triplet before it.
    assert.equal(prop(root, name).replace(/\/\*.*$/, "").trim(), hexToTriplet(dsColors[key]), `${name} equals ${key} ${dsColors[key]}`);
  }
  assert.equal(dsColors.hairline, "rgba(178,191,204,.08)");
  assert.match(prop(root, "--ds-hairline"), /^rgb\(178 191 204 \/ 0\.08\)/);
});

test("the handoff values are the ones in the typed tokens (value for value)", () => {
  assert.deepEqual(
    { ...dsColors },
    {
      bg: "#060d15",
      s1: "#0c1621",
      s2: "#121e2b",
      s3: "#1b2a39",
      s4: "#243649",
      ink: "#f3f6f9",
      secondary: "#b2bfcc",
      muted: "#77889a",
      accentFill: "#20974e",
      accentText: "#5fd394",
      amber: "#f0b24e",
      danger: "#ff5c6a",
      hairline: "rgba(178,191,204,.08)",
    },
  );
  assert.deepEqual({ ...dsType.display }, { size: 40, line: 44, weight: 800 });
  assert.deepEqual({ ...dsType.title }, { size: 28, line: 32, weight: 750 });
  assert.deepEqual({ ...dsType.headline }, { size: 20, line: 26, weight: 650 });
  assert.deepEqual({ ...dsType.body }, { size: 17, line: 24, weight: 400 });
  assert.equal(`${dsType.callout.size}/${dsType.callout.line}`, "15/20");
  assert.equal(`${dsType.caption.size}/${dsType.caption.line}`, "13/16");
  assert.equal(Object.keys(dsType).length, 6, "six type sizes, no seventh");
  assert.deepEqual([...dsSpace.rhythm], [8, 16, 24, 32, 48]);
  assert.equal(dsSpace.base, 4);
  assert.equal(dsSpace.targetMin, 44);
  assert.equal(dsSpace.mainButtonHeight, 56);
  assert.equal(dsRadius.card, 20);
  assert.equal(dsRadius.pill, 999);
  assert.equal(dsMotion.ease.out, "cubic-bezier(.2,.8,.2,1)");
  assert.equal(dsMotion.ease.inOut, "cubic-bezier(.65,0,.35,1)");
  assert.equal(dsMotion.ease.spring, "cubic-bezier(.34,1.45,.64,1)");
  assert.deepEqual({ ...dsMotion.durationMs }, { fast: 140, base: 240, slow: 380 });
  assert.deepEqual(
    { ...dsHaptics },
    { light: 8, medium: 14, ok: [10, 50, 16], pr: [12, 40, 12, 40, 28], warn: [30, 60, 30] },
  );
  assert.equal(designTokens.colors, dsColors);
});

test("type, space, radius and motion in globals.css equal the typed tokens", async () => {
  const { root } = await readRoot();
  for (const [step, value] of Object.entries(dsType)) {
    assert.equal(prop(root, `--ds-type-${step}-size`), `${value.size}px`);
    assert.equal(prop(root, `--ds-type-${step}-line`), `${value.line}px`);
    assert.equal(prop(root, `--ds-type-${step}-weight`), String(value.weight));
  }
  assert.equal(prop(root, "--ds-space-base"), `${dsSpace.base}px`);
  for (const px of dsSpace.rhythm) assert.equal(prop(root, `--ds-space-${px}`), `${px}px`);
  assert.equal(prop(root, "--ds-target-min"), `${dsSpace.targetMin}px`);
  assert.equal(prop(root, "--ds-button-main-height"), `${dsSpace.mainButtonHeight}px`);
  assert.equal(prop(root, "--ds-radius-card"), `${dsRadius.card}px`);
  assert.equal(prop(root, "--ds-radius-pill"), String(dsRadius.pill) + "px");
  const squash = (value: string) => value.replace(/\s+/g, "").replace(/\b0\./g, ".");
  assert.equal(squash(prop(root, "--ds-ease-out")), dsMotion.ease.out);
  assert.equal(squash(prop(root, "--ds-ease-in-out")), dsMotion.ease.inOut);
  assert.equal(squash(prop(root, "--ds-ease-spring")), dsMotion.ease.spring);
  assert.equal(prop(root, "--ds-dur-1"), `${dsMotion.durationMs.fast}ms`);
  assert.equal(prop(root, "--ds-dur-2"), `${dsMotion.durationMs.base}ms`);
  assert.equal(prop(root, "--ds-dur-3"), `${dsMotion.durationMs.slow}ms`);
  assert.equal(prop(root, "--ds-font-family"), dsFontFamily);
  assert.equal(prop(root, "--ds-numeric"), "tabular-nums");
});

test("legacy token names alias the version 6 roles where the role is the same", async () => {
  const { root } = await readRoot();
  assert.equal(prop(root, "--bg-0"), "var(--ds-bg-rgb)");
  assert.equal(prop(root, "--surface-1-rgb"), "var(--ds-s1-rgb)");
  assert.equal(prop(root, "--surface-2-rgb"), "var(--ds-s1-rgb)");
  assert.equal(prop(root, "--surface-3-rgb"), "var(--ds-s2-rgb)");
  assert.equal(prop(root, "--text-primary"), "var(--ds-ink-rgb)");
  assert.equal(prop(root, "--text-secondary"), "var(--ds-secondary-rgb)");
  assert.equal(prop(root, "--text-muted"), "var(--ds-muted-rgb)");
  assert.equal(prop(root, "--palette-red-rgb"), "var(--ds-danger-rgb)");
  assert.equal(prop(root, "--card-radius"), "var(--ds-radius-card)");
  // Accent fill is the one green: the legacy palette value and the version 6 role are the same triplet.
  assert.equal(prop(root, "--palette-green-rgb").replace(/\/\*.*$/, "").trim(), prop(root, "--ds-accent-fill-rgb").replace(/\/\*.*$/, "").trim());
});

test("no glass, keylines or background grid in the version 6 roles", async () => {
  const { root } = await readRoot();
  const ds = root.split("\n").filter((line) => line.trim().startsWith("--ds-")).join("\n");
  assert.ok(ds.length > 0);
  assert.doesNotMatch(ds, /blur|backdrop|glass|grid|keyline|sheen|linear-gradient|radial-gradient/i);
  // The hairline is the only divider role: 8% of the secondary text colour, no stroke colour of its own.
  assert.match(ds, /--ds-hairline: rgb\(178 191 204 \/ 0\.08\);/);
});

test("accent fill is one role for the main action; accent text is the success and progress role", () => {
  assert.equal(dsColors.accentFill, "#20974e");
  assert.equal(dsColors.accentText, "#5fd394");
  assert.equal(dsColors.accentFill, DEFAULT_APP_THEME.primaryActionColor);
});

test("Rose Circuit stays the second accent theme and re-maps the accent roles", () => {
  const rose = getAppThemeCssVariables(ROSE_APP_THEME);
  assert.equal(ROSE_APP_THEME.preset, "rose");
  assert.equal(rose["--ds-accent-fill-rgb"], "255 94 168");
  assert.equal(rose["--accent"], "255 94 168");
  // Accent text is a lighter tint of the theme accent, so success and progress text keeps contrast on dark surfaces.
  const [r, g, b] = rose["--ds-accent-text-rgb"].split(" ").map(Number);
  assert.ok(r >= 255 * 0.9 && g > 94 && b > 168, `rose accent text is a tint of the accent (${rose["--ds-accent-text-rgb"]})`);
  assert.ok((APP_THEME_VARIABLE_NAMES as readonly string[]).includes("--ds-accent-fill-rgb"));
  assert.ok((APP_THEME_VARIABLE_NAMES as readonly string[]).includes("--ds-accent-text-rgb"));
  // The pre-hydration primers are hand-written copies of the same function: each must write the same two roles.
  for (const primer of [buildPreHydrationAppBootPrimerScript(), buildPreHydrationAppThemePrimerScript()]) {
    assert.match(primer, /"--ds-accent-fill-rgb":toRgbCssValue\(accent\)/);
    assert.match(primer, /"--ds-accent-text-rgb":toRgbCssValue\(accentText\)/);
  }
});

test("the default theme defaults are the version 6 roles (the Settings editor starts from them)", () => {
  assert.equal(DEFAULT_APP_THEME.textPrimaryColor, dsColors.ink);
  assert.equal(DEFAULT_APP_THEME.textSecondaryColor, dsColors.secondary);
  assert.equal(DEFAULT_APP_THEME.textMutedColor, dsColors.muted);
  assert.equal(DEFAULT_APP_THEME.dangerColor, dsColors.danger);
  assert.equal(DEFAULT_APP_THEME.surfaceCardColor, dsColors.s1);
  assert.equal(DEFAULT_APP_THEME.warningColor, dsColors.amber);
});

test("the page colour is the version 6 background in the shell, manifest and offline page", async () => {
  const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");
  for (const file of ["../app/layout.tsx", "../app/manifest.ts", "../../scripts/offline-page.mjs", "../../public/app-sw.js"]) {
    const source = await read(file);
    assert.ok(source.includes(dsColors.bg), `${file} uses ${dsColors.bg}`);
    assert.ok(!source.includes("#07111b"), `${file} no longer carries the old page colour`);
  }
});

test("motion durations resolve to zero under reduced motion", () => {
  assert.equal(dsDurationMs("base", false), 240);
  assert.equal(dsDurationMs("fast", true), 0);
  assert.equal(dsDurationMs("base", true), 0);
  assert.equal(dsDurationMs("slow", true), 0);
});

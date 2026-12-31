import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const globalsUrl = new URL("./globals.css", import.meta.url);
const glassEffectsUrl = new URL("../lib/useGlassEffects.ts", import.meta.url);
const tokensUrl = new URL("../styles/tokens.ts", import.meta.url);
const tailwindUrl = new URL("../../tailwind.config.ts", import.meta.url);

test("reduced-motion keeps canonical ambient and interactive motion nonessential", async () => {
  const styles = await readFile(globalsUrl, "utf8");

  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /\.app-ambient__haze,[\s\S]*?animation-duration: 1ms !important;[\s\S]*?transform: none !important;/);
  assert.match(styles, /\.ambient-background__orb,[\s\S]*?animation: none;[\s\S]*?transform: none;/);
  assert.match(styles, /\.glass-interactive:active \{[\s\S]*?transform: none;/);
  assert.match(styles, /\.action-chrome:active:not\(:disabled\) \{[\s\S]*?transform: none;/);
});

test("glass effects default off for reduced-motion preference while retaining explicit user modes", async () => {
  const source = await readFile(glassEffectsUrl, "utf8");

  assert.match(source, /export type GlassEffectsMode = "on" \| "reduced" \| "off"/);
  assert.match(source, /window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches \? "off" : "reduced"/);
  assert.match(source, /window\.localStorage\.getItem\(STORAGE_KEY\)/);
  assert.match(source, /isGlassEffectsMode\(saved\) \? saved : resolveDefaultMode\(\)/);
  assert.match(source, /document\.documentElement\.dataset\.glassEffects = mode/);
});

test("Promote shine: one shared class, a pure-CSS sweep on a pseudo-element, none under reduced motion or when disabled", async () => {
  const styles = await readFile(globalsUrl, "utf8");

  assert.match(styles, /\.promote-shine \{[^}]*position: relative;[^}]*overflow: hidden;/);
  const band = styles.match(/\.promote-shine::after \{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(band, /pointer-events: none;/);
  assert.match(band, /animation: promote-shine-sweep [\d.]+s ease-in-out infinite;/);
  assert.match(band, /rgb\(var\(--text-primary\) \/ 0\.3\)/, "a 30% white band from the text token");
  assert.match(styles, /@keyframes promote-shine-sweep \{[\s\S]*?translateX\(-130%\)[\s\S]*?translateX\(290%\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{\s*\.promote-shine::after \{\s*animation: none;/);
  assert.match(styles, /\.promote-shine\[aria-disabled="true"\]::after/);
});

test("version 6 motion tokens: every duration is zero under prefers-reduced-motion, and Tailwind reads only those tokens", async () => {
  const styles = (await readFile(globalsUrl, "utf8")).replace(/\r\n/g, "\n");

  // Default values (handoff section 1): 140 / 240 / 380 ms.
  assert.match(styles, /--ds-dur-1: 140ms;/);
  assert.match(styles, /--ds-dur-2: 240ms;/);
  assert.match(styles, /--ds-dur-3: 380ms;/);
  assert.match(styles, /--ds-motion: 1;/);

  // The reduced block zeroes EVERY duration token and the script-readable flag. A new --ds-dur-N added without a zero line fails here.
  const reduced = styles.match(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{([^}]*)\}/)?.[1] ?? "";
  assert.ok(reduced.length > 0, "a prefers-reduced-motion block redefines :root");
  assert.match(reduced, /--ds-motion: 0;/);
  const durations = [...new Set([...styles.matchAll(/^\s*(--ds-dur-\d+):/gm)].map((match) => match[1]))];
  assert.deepEqual(durations, ["--ds-dur-1", "--ds-dur-2", "--ds-dur-3"]);
  for (const name of durations) {
    assert.match(reduced, new RegExp(`${name}: 0ms;`), `${name} is 0ms under reduced motion`);
  }

  // Tailwind's ds duration utilities read only these tokens, so they stop with them (no literal ms in that config).
  const tailwind = await readFile(tailwindUrl, "utf8");
  const durationConfig = tailwind.match(/transitionDuration: \{([^}]*)\}/)?.[1] ?? "";
  for (const name of durations) assert.ok(durationConfig.includes(`var(${name})`), `tailwind ds duration uses ${name}`);
  assert.doesNotMatch(durationConfig, /\d+ms/);
});

test("version 6 typed motion tokens collapse to zero for reduced motion, and haptics are constants only", async () => {
  const source = await readFile(tokensUrl, "utf8");

  assert.match(source, /export const dsMotionReduced = \{ durationMs: \{ fast: 0, base: 0, slow: 0 \} \} as const;/);
  assert.match(source, /return prefersReducedMotion \? dsMotionReduced\.durationMs\[step\] : dsMotion\.durationMs\[step\];/);
  // Haptics are constants in this module; nothing in tokens.ts calls vibrate (the helper and the Settings switch ship later).
  assert.doesNotMatch(source, /\.vibrate\(/);
});

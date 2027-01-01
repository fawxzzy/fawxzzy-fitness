// Header drop-down menu, header colour, inline offline status, header anchor and dock look
// (docs/design-system/DESIGN-CONTRACT.md section 15.6, docs/mobile-shell-contract.md "Header drop-down menu"). Source-level
// checks with mutation guards: each checker is also run against a broken copy of the source to prove it fails.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

function listSourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(join(root, dir))) {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) {
      out.push(...listSourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|\b(?:emerald|green|lime|teal)-\d{2,3}\b/;

// Returns a list of problems; empty means the source follows the contract.
function headerTokenProblems(tokensSource) {
  const problems = [];
  const block = tokensSource.slice(tokensSource.indexOf("export const screenHeaderTokens"));
  const title = block.match(/title: "([^"]+)"/)?.[1] ?? "";
  if (!title.includes("text-[rgb(var(--accent))]")) problems.push("title is not the accent token");
  if (/text-\[rgb\(var\(--text-primary\)\)\]/.test(title)) problems.push("title still uses the primary text colour");
  const code = block.slice(0, block.indexOf("} as const;")).replace(/^\s*\/\/.*$/gm, "");
  if (RAW_COLOUR.test(code)) problems.push("raw colour in header tokens");
  return problems;
}

// The menu is the shared kit's (`@fawxzzy/app-kit/menu`), configured only: no second copy of its behaviour or CSS.
function menuProblems(menuSource, cssSource) {
  const problems = [];
  for (const [pattern, why] of [
    [/from "@fawxzzy\/app-kit\/menu"/, "behaviour comes from the shared kit, not a hand-built menu"],
    [/createAppMenu\(\{ toggle, panel \}\)/, "the kit controller is created with the toggle and the panel"],
    [/aria-label="Main"/, "the panel is a labelled nav"],
    [/aria-current=\{item\.href === currentHref \? "page" : undefined\}/, "the current row is marked"],
    [/resolveAppMenuVisibility\(/, "visibility comes from the one rule function"],
    [/APP_TAB_DESTINATIONS\.map\(/, "rows are built from the one destination list"],
    [/if \(!visible\) \{\s*return null;/, "hidden means no node"],
    [/createPortal\(panelNode, host\)/, "the panel is portalled out of the header"],
  ]) {
    if (!pattern.test(menuSource)) problems.push(why);
  }
  if (/\bhref: "\/(?:today|routines|history|settings)"/.test(menuSource)) problems.push("AppMenu keeps its own destination list");
  // One keydown listener is allowed: the Tab seam between the button and row 0 (the kit ring is [button, ...rows] but the panel is
  // portalled to the end of <body>, so the browser alone would send Tab to the page behind). It may handle Tab and nothing else.
  const keydownListeners = menuSource.match(/addEventListener\("keydown"/g) ?? [];
  if (keydownListeners.length !== 1 || !/addEventListener\("keydown", onTabKeyDown/.test(menuSource)) problems.push("AppMenu hand-rolls keyboard handling the kit already owns (only the Tab seam handler is allowed)");
  const tabSeam = menuSource.match(/const onTabKeyDown = [^]*?\n    \};/)?.[0] ?? "";
  if (!/key\.key !== "Tab"/.test(tabSeam) || /"(Escape|ArrowDown|ArrowUp|Home|End)"/.test(tabSeam)) problems.push("the Tab seam handler must handle Tab only");
  if (!/!key\.shiftKey && active === toggle[^]*first\.focus\(\)/.test(tabSeam) || !/key\.shiftKey && active === first[^]*toggle\.focus\(\)/.test(tabSeam)) problems.push("forward Tab from the button must enter row 0 and Shift+Tab from row 0 must return to the button");
  for (const [pattern, why] of [
    [/--fx-menu-width: 176px;/, "panel is 176px wide"],
    [/background-color: rgb\(9 13 18\);/, "panel is opaque rgb(9,13,18)"],
    [/--fx-menu-border: rgb\(var\(--accent\) \/ 0\.62\);/, "1px keyline is the accent at 62%"],
    [/--fx-elev-menu: 0 0 18px rgb\(var\(--accent\) \/ 0\.16\), 0 18px 40px rgb\(var\(--bg-app\) \/ 0\.55\);/, "glow is the spec glow"],
    [/--fx-menu-rise: 10px;/, "10px slide"],
    [/--fx-menu-open-ms: 180ms;/, "opens in 180ms"],
    [/--fx-menu-close-ms: 140ms;/, "closes in 140ms"],
    [/animation-delay: calc\(40ms \+ var\(--app-menu-row, 0\) \* 35ms\);/, "rows stagger at 40 + i x 35 ms"],
    [/@media \(prefers-reduced-motion: reduce\) \{[^]*?--fx-menu-rise: 0px;[^]*?\.app-menu-item \{\s*animation: none;/, "reduced motion turns the slide and the stagger off"],
  ]) {
    if (!pattern.test(cssSource)) problems.push(why);
  }
  return problems;
}

function bodyOfflinePillProblems(files) {
  return files
    .filter(([, source]) => /<OfflineSyncBadge\b(?![^>]*variant="header")[^>]*\/>/.test(source))
    .map(([path]) => `${path}: offline state rendered as a body pill instead of inline on the title line`);
}

// The flat look is scoped to the screen dock (`[data-app-bottom-dock]` on MobileScreenShell) so card action rows,
// timers and sheets that reuse `.bottom-action` keep their own look.
const DOCK = "[data-app-bottom-dock] ";

function dockProblems(css) {
  const problems = [];
  const blockOf = (selector) => {
    // Rule at line start only, so an unrelated scoped copy (`body:has(...) .bottom-action {`) never matches.
    const found = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    if (!found) return "";
    const start = found.index;
    return css.slice(start, css.indexOf("\n}", start + 1));
  };
  for (const selector of [".bottom-action {", ".bottom-action--primary {", ".bottom-action--secondary {", '.bottom-action[data-bottom-action-intent="toggleActive"] {'].map((s) => DOCK + s)) {
    const block = blockOf(selector);
    if (!block) problems.push(`${selector} missing`);
    if (/linear-gradient/.test(block)) problems.push(`${selector} has a gloss gradient`);
    if (/rgb\(0 0 0|rgb\(255 255 255/.test(block)) problems.push(`${selector} uses a raw black/white instead of a token`);
  }
  if (!/--bottom-action-shadow: none;/.test(blockOf(DOCK + ".bottom-action {"))) problems.push("dock buttons still cast a shadow");
  if (!/background: none;/.test(blockOf(DOCK + ".bottom-action::before {"))) problems.push("dock buttons still have the top gloss");
  if (!/outline: 2px solid rgb\(var\(--accent\)/.test(blockOf(DOCK + ".bottom-action:focus-visible {"))) {
    problems.push("dock focus ring is not the 2px accent ring");
  }
  return problems;
}

test("header titles use the app accent on every screen, from tokens only", () => {
  const tokens = read("src/components/ui/app/headerTokens.ts");
  assert.deepEqual(headerTokenProblems(tokens), []);
  // Mutation guards.
  assert.notDeepEqual(headerTokenProblems(tokens.replace("text-[rgb(var(--accent))]", "text-[rgb(var(--text-primary))]")), []);
  assert.notDeepEqual(headerTokenProblems(tokens.replace("text-[rgb(var(--accent))]", "text-[#20974e]")), []);
});

test("ScreenHeader puts the inline status after the title, then at most one trailing chip, then the menu slot", () => {
  const header = read("src/components/ui/app/ScreenHeader.tsx");
  assert.match(header, /<h1 className=\{screenHeaderTokens\.title\} title=\{title\}>\{title\}<\/h1>\s*\{status \?\? null\}/);
  assert.match(header, /data-screen-header-menu="true"><AppMenu \/>/, "the menu button is the last item of the header row");
  assert.ok(header.indexOf("screenHeaderTokens.trailing") < header.indexOf("<AppMenu />"), "the trailing chip comes before the menu button");
  assert.match(header, /appMenu = true/, "the menu is on by default and a sheet header opts out");
  assert.doesNotMatch(header, /data-app-notice-anchor/);
  const tokens = read("src/components/ui/app/headerTokens.ts");
  assert.match(tokens, /row: "flex min-h-11 min-w-0 items-start/, "row is top aligned so the title shares the button line");
  assert.match(tokens, /menuSlot: "flex shrink-0/, "the menu slot never shrinks");
});

test("the header drop-down menu replaces the bottom tab bar: one workout pill after <main>, no AppTabBar anywhere", () => {
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /<\/main>\s*\{\/\*[^]*?\*\/\}\s*<WorkoutRunningPill \/>/, "the pill is the in-flow sibling right after <main>");
  assert.equal((layout.match(/<WorkoutRunningPill\b/g) ?? []).length, 1, "mounted once");
  assert.doesNotMatch(layout, /AppTabBar/);
  assert.match(layout, /import "@fawxzzy\/app-kit\/menu\/menu\.css";\s*\n\s*import "\.\/globals\.css";\s*\n\s*import "\.\/app-menu\.css";/, "kit CSS, then globals, then the Fitness values");
  const css = read("src/app/globals.css");
  assert.match(css, /body:has\(> \[data-app-running-pill\]\) #app-main \{\s*--app-dock-safe-padding-bottom: 2px;/, "docks above the pill drop their own safe-area padding");
  assert.doesNotMatch(css, /data-app-tab-bar/);
  for (const path of ["src/components/AppTabBar.tsx", "src/components/AppNav.tsx", "src/lib/app-menu.ts", "src/components/ui/app/ScreenHeaderMenu.tsx"]) {
    assert.equal(existsSync(join(root, path)), false, `${path} is deleted`);
  }
  const offenders = listSourceFiles("src").filter((path) => /<AppTabBar\b|\bAppTabBarPreview\b|useHideAppTabBar|<AppNav\b|headerMenu=|ScreenHeaderMenu/.test(read(path)));
  assert.deepEqual(offenders, []);
  // Zac 2026-11-23: the live workout owns the screen (Pause top right, Finish in the dock); the menu is hidden there.
  assert.match(read("src/lib/app-tabs.ts"), /if \(section === "session"\) return "workout";/);
  assert.match(read("src/lib/app-tabs.ts"), /kind === "tab" \|\| kind === "child"/);
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.dependencies["@fawxzzy/app-kit"], /^github:fawxzzy\/fawxzzy-app-kit#v\d+\.\d+\.\d+$/, "the kit is pinned to a tag");
});

test("the menu is the shared kit's, configured only, and token-only on the Fitness side", () => {
  const menu = read("src/components/AppMenu.tsx");
  const css = read("src/app/app-menu.css");
  assert.deepEqual(menuProblems(menu, css), []);
  // Mutation guards.
  assert.notDeepEqual(menuProblems(menu.replace('"@fawxzzy/app-kit/menu"', '"./localMenu"'), css), []);
  assert.notDeepEqual(menuProblems(menu.replace("APP_TAB_DESTINATIONS.map(", "LOCAL_TABS.map("), css), []);
  assert.notDeepEqual(menuProblems(`${menu}\nconst extra = [{ href: "/today", label: "Today" }];`, css), []);
  assert.notDeepEqual(menuProblems(menu, css.replace("--fx-menu-width: 176px;", "--fx-menu-width: 216px;")), []);
  assert.notDeepEqual(menuProblems(menu, css.replace("background-color: rgb(9 13 18);", "background-color: rgb(9 13 18 / 0.9);")), []);
  assert.notDeepEqual(menuProblems(menu, css.replace(/(\.app-menu-item \{\s*)animation: none;/, "$1animation: x;")), []);
  // No raw colours outside the one spec background and the panel colour triplet.
  const colours = css.replace(/^\s*\/\*[^]*?\*\//m, "").replace(/rgb\(9 13 18\)/g, "").replace(/--fx-panel-strong: 9 13 18;/, "");
  assert.doesNotMatch(colours, /#[0-9a-fA-F]{3,8}\b|\b(?:emerald|green|lime|teal)-\d/);
});

test("the offline state is inline on the header title line, never a body pill", () => {
  const files = listSourceFiles("src")
    .filter((path) => !path.endsWith("OfflineSyncBadge.tsx"))
    .map((path) => [path, read(path)])
    .filter(([, source]) => source.includes("<OfflineSyncBadge"));
  assert.ok(files.length >= 5, "Today, Routines, History and the live workout all show the inline status");
  assert.deepEqual(bodyOfflinePillProblems(files), []);
  // Mutation guard: a body pill like the old Today one is caught.
  assert.notDeepEqual(bodyOfflinePillProblems([["mutant.tsx", "<div><OfflineSyncBadge userId={user.id} /></div>"]]), []);

  const badge = read("src/components/OfflineSyncBadge.tsx");
  assert.match(badge, /variant === "header"/);
  assert.match(badge, /<span aria-hidden="true">– <\/span>/, "the dash is decorative; screen readers hear only the status");
  assert.match(badge, /role="status"/);
});

test("notices have one header anchor: --app-notice-top (PR #294), no second set of header variables", () => {
  // Review fix (PR #293): `--app-header-height` / `--app-header-menu-bottom` duplicated PR #294's anchor and nothing
  // read them. They are gone; the toast stack reads only `--app-notice-top`.
  const css = read("src/app/globals.css");
  assert.doesNotMatch(css, /--app-header-height|--app-header-menu-bottom/);
  const shell = read("src/components/shared/mobile-shell/MobileScreenShell.tsx");
  assert.doesNotMatch(shell, /appHeaderMetrics|syncAppHeaderMetrics/);
  assert.match(shell, /useAppNoticeAnchor\(/);
  assert.match(shell, /ref=\{floatingHeaderRef\}\s*data-app-header="true"/);
  assert.equal(existsSync(join(root, "src/components/shared/mobile-shell/appHeaderMetrics.ts")), false);
  const contract = read("docs/design-system/DESIGN-CONTRACT.md");
  assert.match(contract, /toasts 110 < sheets and modals 120/);
  assert.doesNotMatch(contract, /--app-header-menu-bottom|--app-header-height/);
});

test("notice anchor: no header menu slot any more; the Pause pill or the floating header anchors notices", () => {
  const shell = read("src/components/shared/mobile-shell/MobileScreenShell.tsx");
  // The shell renders no anchor element of its own (the old menu-only row's slot is gone); it only falls back.
  assert.doesNotMatch(shell, /APP_NOTICE_ANCHOR_ATTRIBUTE|data-app-notice-anchor=/);
  assert.match(shell, /useAppNoticeAnchor\(\{ shellRef, topChromeRef, floatingHeaderRef/);
  assert.match(read("src/components/SessionHeaderControls.tsx"), /APP_NOTICE_ANCHOR_ATTRIBUTE/);
});

test("layers: the menu is above content and below toasts; the pill is in flow, not a layer", () => {
  const toasts = read("src/components/ui/ToastProvider.tsx");
  assert.match(toasts, /z-\[110\]/, "toasts stay at 110");
  assert.match(read("src/app/app-menu.css"), /--fx-menu-z: 60;/, "the menu panel sits above content and docks, under the listbox menu, toasts and sheets");
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /<main id="app-main" className="[^"]*\brelative z-10\b/);
  const contract = read("docs/design-system/DESIGN-CONTRACT.md");
  assert.match(contract, /The workout running pill is not a layer: it is in flow after `<main>`/);
});

test("dock buttons are flat: no gloss gradient, no drop shadow, token colours", () => {
  const css = read("src/app/globals.css");
  assert.deepEqual(dockProblems(css), []);
  const shell = read("src/components/shared/mobile-shell/MobileScreenShell.tsx");
  assert.match(shell, /ref=\{dockRef\}\s*data-app-bottom-dock=""/, "the screen dock carries the scope attribute");
  // 2026-11-23: rgba(var(--bg-app),a) is invalid CSS (the token is space-separated), so the dock had no background and
  // card text showed through it on Safari, which skips the blur. The dock cover must use the valid "/ alpha" syntax.
  const dockLayer = shell.slice(shell.indexOf('data-app-bottom-dock=""'), shell.indexOf("{bottomDock ?"));
  assert.match(dockLayer, /bg-\[linear-gradient\(180deg,rgb\(var\(--bg-app\)\/0\.9\)_0%,rgb\(var\(--bg-app\)\)_16%/);
  assert.doesNotMatch(dockLayer, /rgba\(var\(--bg-app\),/);
  // Mutation guards.
  assert.notDeepEqual(dockProblems(css.replaceAll(DOCK, "")), [], "unscoped rules do not count");
  assert.notDeepEqual(dockProblems(css.replace("--bottom-action-shadow: none;", "--bottom-action-shadow: 0 8px 18px rgb(0 0 0 / 0.16);")), []);
  assert.notDeepEqual(
    dockProblems(css.replace(DOCK + ".bottom-action--primary {", DOCK + ".bottom-action--primary {\n  background: linear-gradient(180deg, red, blue);")),
    [],
  );
});

function statusTokenProblems(tokensSource) {
  const problems = [];
  const status = tokensSource.match(/status: "([^"]+)"/)?.[1] ?? "";
  const title = tokensSource.match(/\btitle: "([^"]+)"/)?.[1] ?? "";
  if (/\bshrink-0\b/.test(status)) problems.push("status cannot shrink");
  if (!/\btruncate\b/.test(status) || !/\bmin-w-0\b/.test(status)) problems.push("status does not end in an ellipsis");
  if (!/\bshrink-0\b/.test(title) || !/\bmax-w-full\b/.test(title)) problems.push("title does not win the line over the status");
  return problems;
}

test("narrow phones: the inline status shrinks before the title does", () => {
  const tokens = read("src/components/ui/app/headerTokens.ts");
  assert.deepEqual(statusTokenProblems(tokens), []);
  assert.notDeepEqual(statusTokenProblems(tokens.replace('status: "min-w-0 truncate', 'status: "shrink-0 whitespace-nowrap')), []);
  assert.notDeepEqual(statusTokenProblems(tokens.replace('title: "max-w-full shrink-0 truncate', 'title: "truncate')), []);
});

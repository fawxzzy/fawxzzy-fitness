#!/usr/bin/env node
/**
 * Fitness emulation harness playthrough (docs/emulation-harness.json `playthrough.script`). Runner shape follows Mazer's
 * scripts/test-harness/run.mjs; nothing of Mazer's game code is used. See docs/ops/EMULATION-HARNESS.md.
 *
 *   node scripts/emulation/run.mjs [--preset default|all|<id>[,<id>]] [--scenario all|<id>[,<id>]] [--out <dir>]
 *                                  [--url <dev server url>] [--list] [--no-shots] [--cpu-throttle <n>]
 *
 * --cpu-throttle <n> slows Chromium cases n times (a slow phone; CI's shared runner is slow in the same way). A layout-shift
 * failure names the shifting elements, their rects and when they moved. Layout-shift problems that only show up on a slow
 * device (late hydration, portalled headers) reproduce deterministically with e.g. --cpu-throttle 6.
 *
 * Starts `next dev` on a free loopback port with DUMMY Supabase values and every other provider secret blanked, then for
 * every preset x scenario opens the scenario's `/dev/*` fixture route (fixture data only: no sign-in, no server call),
 * saves one screenshot per step, and checks: console errors/warnings, uncaught page errors, failed requests, any request
 * that tried to leave the dev server (network-guard.mjs blocks and records it), horizontal overflow, assertion elements
 * outside the viewport, the scenario's own text/selector assertion, and layout shift (CLS). A step the runner cannot
 * perform is a SKIP with its reason, never a pass. Never waits for networkidle. Headless.
 * Writes report.json + report.md + PNGs under --out (default tmp/emulation/<stamp>, gitignored). Exit 1 on any FAIL.
 * Also writes the emulation-receipt.v1 receipt (.playbook/emulation-receipt.json, gitignored) that the Playbook rule
 * requireEmulationHarness (requireReceipt) reads (run-receipt.mjs); skipped with --no-shots or an --out outside the repo.
 * Emulated browsers only: nothing here is a real-phone check.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium, webkit } from 'playwright';
import { installNetworkGuard } from './network-guard.mjs';
import { CLS_BUDGET, writeRunReceipt } from './run-receipt.mjs';
import { DEFAULT_PRESET_IDS, PRESETS, PRESET_CATEGORIES, findPreset } from './presets.mjs';
import { resolveScenarios } from './scenarios.mjs';
import { findEngineNoise } from './engine-noise.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
/** Console noise that is not an app failure: the network guard reports blocked requests on its own line. */
const CONSOLE_ALLOW = [/ERR_BLOCKED_BY_CLIENT/i, /Download the React DevTools/i];
// The app's own boot diagnostics (src/lib/boot-diagnostics.ts) log a [boot.auth] WARNING when there is no session to keep
// alive; every fixture runs without one by design. Warnings only: a [boot.auth] ERROR still fails the case.
// Also the Next.js dev-only LCP image advisory (a next/image hint, not a failure; listed as a follow-up in the PR).
// Also motion's dev-only advisory printed when reduced motion is on: the reduced-motion steps turn it on on purpose.
const WARNING_ALLOW = [/^\[boot\.auth\]/, /was detected as the Largest Contentful Paint/, /You have Reduced Motion enabled on your device/];
// Chrome reports ERR_ABORTED for requests it cancels itself (dev chunk prefetches cut off when the page settles or the case
// ends). A real failure carries another errorText (refused, reset, name-not-resolved) and still fails the case.
const ABORTED = /ERR_ABORTED|Load request cancelled/; // the second is WebKit's wording for the same self-cancel
const HOST_FLAKE = /ERR_NO_BUFFER_SPACE|ERR_INSUFFICIENT_RESOURCES/;
const KEEPALIVE_PATH = '/auth/session-keepalive';
const MS = { settle: 900, step: 400 };
let cpuThrottle = 1; // set from --cpu-throttle in main()
/** Files `next dev` rewrites on every start; restored after the run so the harness leaves the tree as it found it. */
const NEXT_TOUCHED = ['AGENTS.md', 'next-env.d.ts'];
/** Provider secrets blanked in the dev-server environment (dotenv never overrides a key that is already set). */
const BLANKED_ENV = ['SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'DISCORD_BOT_TOKEN', 'DISCORD_VERIFICATION_BOT_SECRET', 'DISCORD_MEMBER_SYNC_SECRET', 'FITNESS_QA_EMAIL', 'FITNESS_QA_PASSWORD', 'FITNESS_ZAC_EMAIL', 'FITNESS_ZAC_PASSWORD', 'ALLOW_PROD_SUPABASE_IN_DEV'];

const parseArgs = (argv) => {
  const o = { preset: 'default', scenario: 'all', out: null, url: null, list: false, shots: true, cpuThrottle: 1 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--preset') o.preset = argv[++i];
    else if (a === '--scenario') o.scenario = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--url') o.url = argv[++i];
    else if (a === '--list') o.list = true;
    else if (a === '--no-shots') o.shots = false;
    else if (a === '--cpu-throttle') o.cpuThrottle = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${a}`);
  }
  return o;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ensureDir = (d) => { mkdirSync(d, { recursive: true }); return d; };
const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});

const readIfExists = (file) => { try { return readFileSync(file); } catch { return null; } };

/** Starts `next dev` with dummy backend values. Returns { url, stop }. */
const startDevServer = async () => {
  const port = await freePort();
  const before = Object.fromEntries(NEXT_TOUCHED.map((f) => [f, readIfExists(join(ROOT, f))]));
  const env = { ...process.env, NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'emulation-harness-dummy-key', FITNESS_EXPECT_SUPABASE_HOST: '127.0.0.1:9' };
  for (const key of BLANKED_ENV) env[key] = '';
  delete env.VERCEL_ENV;
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log = (log + d).slice(-4000); });
  child.stderr.on('data', (d) => { log = (log + d).slice(-4000); });
  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
    for (const [f, content] of Object.entries(before)) {
      const now = readIfExists(join(ROOT, f));
      if (content && now && !now.equals(content)) writeFileSync(join(ROOT, f), content);
    }
  };
  for (let i = 0; i < 240; i += 1) {
    if (child.exitCode !== null) throw new Error(`next dev exited early (${child.exitCode}): ${log.slice(-600)}`);
    try { const r = await fetch(`${url}/dev/ui-kit`); if (r.status < 500) return { url, stop }; } catch { /* not up yet */ }
    await sleep(500);
  }
  stop();
  throw new Error(`next dev did not answer in 120 s: ${log.slice(-600)}`);
};

/** In-page: layout-shift accumulator (buffered), installed before any app script. */
const CLS_INIT = `(() => { window.__clsTotal = 0; window.__clsShifts = [];
  const name = (n) => { try { return !n ? 'unknown' : n.nodeType === 1 ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(' ').slice(0, 2).join('.') : '') : '#text'; } catch (x) { return 'unknown'; } };
  try { new PerformanceObserver((list) => { for (const e of list.getEntries()) { if (!e.hadRecentInput) { window.__clsTotal += e.value; window.__clsShifts.push({ value: e.value, at: Math.round(e.startTime), nodes: (e.sources || []).slice(0, 3).map((s) => name(s.node) + ' ' + [s.previousRect, s.currentRect].map((r) => r ? [r.x, r.y, r.width, r.height].map(Math.round).join(',') : '-').join('>')) }); } } }).observe({ type: 'layout-shift', buffered: true }); } catch (e) { window.__clsUnsupported = true; } })();`;
const STANDALONE_INIT = `(() => { Object.defineProperty(window.navigator, 'standalone', { configurable: true, get: () => true });
  const orig = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q === '(display-mode: standalone)' ? new Proxy(orig(q), { get(v, k) { if (k === 'matches') return true; const e = Reflect.get(v, k, v); return typeof e === 'function' ? e.bind(v) : e; } }) : orig(q)); })();`;
/** Dev-only chrome (the Next.js dev badge) is hidden from screenshots; it is not part of the app UI. */
const HIDE_DEV_BADGE = 'nextjs-portal { display: none !important; }';

/** In-page measurement after a step: horizontal overflow and assertion-selector boxes outside the viewport. */
const measure = (page, selectors) => page.evaluate((sels) => {
  const vw = window.innerWidth; const out = [];
  for (const sel of sels) {
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      out.push({ selector: sel, x: Math.round(r.x), w: Math.round(r.width), outside: r.left < -1 || r.right > vw + 1 });
    }
  }
  const de = document.documentElement;
  return { vw, vh: window.innerHeight, overflowX: de.scrollWidth > vw + 1, boxes: out, cls: window.__clsTotal ?? 0, scheme: getComputedStyle(de).colorScheme };
}, selectors);

/** Names the elements behind a CLS failure so a red run says WHICH element moved and when (ms after navigation). */
const describeShifts = (shifts) => (shifts.length === 0 ? '' : ` [${shifts.slice().sort((x, y) => y.value - x.value).slice(0, 3).map((x) => `${x.value.toFixed(3)} @${x.at}ms ${x.nodes.join(', ') || 'unknown'}`).join('; ')}]`);

const hasText =(page, needle) => page.waitForFunction((n) => (document.body?.innerText ?? '').toLowerCase().includes(n.toLowerCase()), needle, { timeout: 8000 }).then(() => true, () => false);

/** Header drop-down menu (DESIGN-CONTRACT 15.6): hooks and the numbers the spec pins. All measured in the page, never assumed. */
const MENU = { toggle: '[data-app-menu-toggle]', panel: '[data-app-menu-panel]', row: '[data-app-menu-item]' };
// waitForSelector whose timeout error names the selector (a bare Playwright timeout does not say which wait failed).
const waitSel = async (page, selector, opts) => { try { return await page.waitForSelector(selector, opts); } catch (e) { throw new Error(`waitForSelector ${JSON.stringify(selector)} (${opts?.state ?? 'visible'}, ${opts?.timeout ?? 'default'} ms): ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`); } };
// "Gone" for animated surfaces: removed from the DOM, or still mounted but closing (a Sheet keeps itself inert with data-sheet-state="closing" until the exit animation ends,
// which WebKit on a slow CI runner can hold for seconds). Use this instead of a bare waitForSelector { state: 'detached' }, which fails on that hold (PR 9 rules sheet, PR 10 working-weight prompt).
const waitGone = async (page, selector, timeout = 8000) => { try { await page.waitForFunction((sel) => { const el = document.querySelector(sel); return !el || el.closest('[data-sheet-root]')?.getAttribute('data-sheet-state') === 'closing'; }, selector, { timeout: Math.max(timeout, 8000) }); } catch (e) { throw new Error(`waitGone ${JSON.stringify(selector)} (${Math.max(timeout, 8000)} ms): still open`); } };
const menuOpen = (page) => page.waitForSelector(`${MENU.panel}[data-state="open"]`, { state: 'attached', timeout: 4000 });
const menuClosed = (page) => page.waitForSelector(`${MENU.panel}[data-state="closed"]`, { state: 'attached', timeout: 4000 });
const MENU_STAGGER_SETTLE_MS = 600; // 40 + 3 x 35 ms delay + 180 ms row animation, with margin
/** Waits out the open animation: the nominal 600 ms, then until the panel and its rows run no animation or transition (slow engines such as headless WebKit start the 180 ms slide late; asserted values come from computed style, never from this wait). */
const menuSettled = async (page) => {
  await sleep(MENU_STAGGER_SETTLE_MS);
  await page.waitForFunction((sel) => { const p = document.querySelector(sel); return !!p && p.getAnimations({ subtree: true }).every((a) => a.playState !== 'running'); }, MENU.panel, { timeout: 5000 });
  // WebKit on slow CI can still be sliding when getAnimations() reports idle: wait until the panel top holds still for 3 frames.
  await page.waitForFunction((sel) => {
    const p = document.querySelector(sel); if (!p) return false;
    const w = window; const top = p.getBoundingClientRect().top;
    if (w.__menuLastTop === top) w.__menuStable = (w.__menuStable || 0) + 1; else { w.__menuLastTop = top; w.__menuStable = 0; }
    return w.__menuStable >= 3;
  }, MENU.panel, { timeout: 5000, polling: 'raf' });
  await page.evaluate(() => { delete window.__menuLastTop; delete window.__menuStable; });
};
const need = (ok, what) => { if (!ok) throw new Error(what); };
/** Which element has focus: 'toggle', 'row:<index>' or the tag name. */
const focusInfo = (page) => page.evaluate(({ toggle, row }) => {
  const a = document.activeElement; if (!a) return 'none';
  if (a.matches(toggle)) return 'toggle';
  const rows = [...document.querySelectorAll(row)]; const i = rows.indexOf(a);
  return i >= 0 ? `row:${i}` : a.tagName.toLowerCase();
}, MENU);

/** A real pointer tap at the button centre. Playwright's locator.click waits for a "stable" element, which never settles in WebKit on these pages (34 running ambient animations); a pointer tap is what a finger does anyway. */
const tapToggle = async (page) => {
  const b = await page.locator(MENU.toggle).boundingBox();
  need(b, 'menu button has no box');
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
};

/** Extra drive steps. Each returns { shots: [label...], skip?: reason }. */
const pressFlip = async (panel) => { const button = panel.locator('button').first(); try { await button.click({ timeout: 4000 }); } catch { await button.dispatchEvent('click'); } };

// A real tap first; WebKit on Windows cannot scroll a button into view inside the app's own scroller, so fall back to a DOM click there.
const tap = async (loc) => { try { await loc.click({ timeout: 4000 }); } catch { await loc.dispatchEvent('click'); } };

const DRIVE_STEPS = {
  'menu-open': async ({ page, scenario }) => {
    need(await page.locator(MENU.toggle).count() === 1, 'menu button missing on a screen that shows it');
    const tb = await page.locator(MENU.toggle).boundingBox();
    need(tb && Math.round(tb.width) === 44 && Math.round(tb.height) === 44, `menu button is ${tb?.width}x${tb?.height}, expected 44x44`);
    await tapToggle(page);
    await menuOpen(page);
    await menuSettled(page);
    const m = await page.evaluate(({ toggle, panel, row }) => {
      const t = document.querySelector(toggle).getBoundingClientRect(); const p = document.querySelector(panel); const pr = p.getBoundingClientRect();
      const rows = [...document.querySelectorAll(row)]; const cs = getComputedStyle(p);
      const current = rows.filter((r) => r.getAttribute('aria-current') === 'page');
      return {
        width: pr.width, gap: pr.top - t.bottom, rightEdge: Math.abs(pr.right - t.right), radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, borderWidth: cs.borderTopWidth,
        openTransition: cs.transitionDuration, expanded: document.querySelector(toggle).getAttribute('aria-expanded'), toggleLabel: document.querySelector(toggle).getAttribute('aria-label'),
        rows: rows.map((r) => ({ h: r.getBoundingClientRect().height, icon: r.querySelector('svg')?.getBoundingClientRect().width ?? 0, font: getComputedStyle(r.querySelector('span')).fontSize, delay: getComputedStyle(r).animationDelay, text: r.textContent.trim() })),
        current: current.map((r) => r.textContent.trim()), focused: document.activeElement?.getAttribute('aria-current') === 'page' ? document.activeElement.textContent.trim() : 'not-current-row'
      };
    }, MENU);
    need(Math.abs(m.width - 176) <= 1, `panel is ${m.width}px wide, expected 176`);
    need(Math.abs(m.gap - 4) <= 1, `panel sits ${m.gap}px under the button, expected 4`);
    need(m.rightEdge <= 1, `panel is not right-aligned to the button (off by ${m.rightEdge}px)`);
    need(m.radius === '10px' && m.bg === 'rgb(9, 13, 18)' && m.borderWidth === '1px', `panel radius/background/keyline are ${m.radius} ${m.bg} ${m.borderWidth}`);
    need(m.expanded === 'true' && m.toggleLabel === 'Close menu', 'button does not turn into the close state');
    need(m.rows.length === 4, `${m.rows.length} rows, expected 4`);
    need(m.rows.every((r) => Math.abs(r.h - 44) <= 1 && Math.abs(r.icon - 20) <= 1 && r.font === '15px'), `rows are not 44px / 20px icon / 15px label: ${JSON.stringify(m.rows.map((r) => [r.h, r.icon, r.font]))}`);
    need(m.rows.every((r, i) => Math.abs(parseFloat(r.delay) * 1000 - (40 + i * 35)) <= 1), `stagger is not 40 + i x 35 ms: ${m.rows.map((r) => r.delay).join(', ')}`);
    need(/(^|, )0\.18s/.test(m.openTransition), `open transition is ${m.openTransition}, expected 0.18s`);
    need(m.current.length === 1 && (!scenario.currentRow || m.current[0] === scenario.currentRow), `current row is [${m.current}], expected ${scenario.currentRow ?? 'exactly one'}`);
    need(m.focused === m.current[0], `focus is on ${m.focused}, expected the current row`);
    return { shots: ['menu-open'], after: async () => { await page.keyboard.press('Escape'); await menuClosed(page); need(await focusInfo(page) === 'toggle', 'Escape did not return focus to the button'); } };
  },
  'menu-keyboard': async ({ page }) => {
    // Keyboard only: no pointer touches the menu in this step.
    await page.locator(MENU.toggle).focus();
    await page.keyboard.press('Enter');
    await menuOpen(page); await menuSettled(page);
    const start = await page.evaluate((row) => [...document.querySelectorAll(row)].findIndex((r) => r === document.activeElement), MENU.row);
    need(start >= 0 && await page.evaluate((row) => document.activeElement?.getAttribute('aria-current') === 'page', MENU.row), 'focus did not land on the current row at open');
    const expect = async (key, want) => { await page.keyboard.press(key); need(await focusInfo(page) === want, `${key}: focus is ${await focusInfo(page)}, expected ${want}`); };
    await expect('ArrowDown', `row:${(start + 1) % 4}`);
    await expect('ArrowUp', `row:${start}`);
    await expect('Home', 'row:0');
    await expect('End', 'row:3');
    await expect('Tab', 'toggle');          // Tab cycles: past the last row it wraps to the button...
    await expect('Shift+Tab', 'row:3');     // ...and back from the button to the last row
    await expect('Home', 'row:0');
    // Polled: a slow engine (CI WebKit) applies :focus-visible a frame or two after the key press.
    need(await page.waitForFunction(() => getComputedStyle(document.activeElement).outlineStyle !== 'none', null, { timeout: 3000 }).then(() => true, () => false), 'focused row has no visible focus ring');
    return { shots: ['menu-keyboard-focus'], after: async () => { await page.keyboard.press('Escape'); await menuClosed(page); need(await focusInfo(page) === 'toggle', 'Escape did not return focus to the button'); need(await page.evaluate((s) => document.querySelector(s).getAttribute('aria-expanded') === 'false', MENU.toggle), 'button still reads expanded after Escape'); const closeT = await page.evaluate((s) => getComputedStyle(document.querySelector(s)).transitionDuration, MENU.panel); need(/(^|, )0\.14s/.test(closeT), `close transition is ${closeT}, expected 0.14s`); } };
  },
  'menu-tab-entry': async ({ page }) => {
    // Keyboard only, the seam the first review found: forward Tab from the button must go INTO the panel (row 0), and Shift+Tab from row 0 must come back to the button; neither may land on the page behind (the panel sits at the end of <body>).
    await page.locator(MENU.toggle).focus();
    await page.keyboard.press('Enter');
    await menuOpen(page); await menuSettled(page);
    const expect = async (key, want) => { await page.keyboard.press(key); const got = await focusInfo(page); need(got === want, `${key}: focus is ${got}, expected ${want}`); };
    await page.keyboard.press('Home');
    await expect('Shift+Tab', 'toggle');   // row 0 back to the button...
    await expect('Tab', 'row:0');          // ...and forward from the button into the panel
    // WebKit (Safari default) does not Tab onto links, so between rows its native Tab cannot move; ArrowDown is the row move there. The two seams (button <-> row 0) and the wrap are the menu's own handlers and run on every engine.
    const native = page.context().browser()?.browserType().name() !== 'webkit';
    const between = native ? 'Tab' : 'ArrowDown';
    await expect(between, 'row:1');
    await expect(between, 'row:2');
    await expect(between, 'row:3');
    await expect('Tab', 'toggle');         // the ring closes on the button
    await expect('Tab', 'row:0');          // a full lap never touched the page content
    await expect('Shift+Tab', 'toggle');
    await expect('Shift+Tab', 'row:3');
    await page.keyboard.press('Home');
    return { shots: [], after: async () => { await page.keyboard.press('Escape'); await menuClosed(page); need(await focusInfo(page) === 'toggle', 'Escape did not return focus to the button'); } };
  },
  'detail-header': async ({ page }) => {
    // A detail screen with a long title and a trailing chip: Back 44 + one-line title with ellipsis + ONE chip + the 44px menu button, all inside the viewport and not overlapping.
    const m = await page.evaluate(() => {
      const header = document.querySelector('[data-screen-header="detail"]'); if (!header) return null;
      const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
      const back = header.querySelector('a[aria-label^="Back"], button[aria-label^="Back"]');
      const h1 = header.querySelector('h1'); const chip = header.querySelector('[data-screen-header-trailing]'); const menu = header.querySelector('[data-app-menu-toggle]');
      const cs = getComputedStyle(h1);
      return { back: box(back), title: box(h1), chip: box(chip), menu: box(menu), trailing: header.querySelectorAll('[data-screen-header-trailing]').length, titleText: h1.textContent.trim(), clipped: h1.scrollWidth > h1.clientWidth + 1, ellipsis: cs.textOverflow, nowrap: cs.whiteSpace, lines: Math.round(h1.getBoundingClientRect().height / parseFloat(cs.lineHeight)), fontSize: cs.fontSize, fontWeight: cs.fontWeight, vw: window.innerWidth };
    });
    need(m, 'no detail header on this screen');
    need(m.back && Math.round(m.back.w) === 44 && Math.round(m.back.h) === 44, `Back is ${m.back?.w}x${m.back?.h}, expected 44x44`);
    need(m.menu && Math.round(m.menu.w) === 44 && Math.round(m.menu.h) === 44, `menu button is ${m.menu?.w}x${m.menu?.h}, expected 44x44`);
    need(m.trailing === 1 && m.chip, `${m.trailing} trailing items, expected exactly one chip`);
    need(m.title.h <= 29 && m.lines === 1 && m.nowrap === 'nowrap' && m.ellipsis === 'ellipsis', `title is not one ellipsised line (height ${m.title.h}, ${m.nowrap}, ${m.ellipsis})`);
    need(m.clipped, `the long title "${m.titleText}" was not clipped, so the ellipsis path was not exercised`);
    need(m.fontSize === '22px' && Number(m.fontWeight) === 600, `title is ${m.fontSize}/${m.fontWeight}, expected 22px/600`);
    need(m.back.r <= m.title.x + 1 && m.title.r <= m.chip.x + 1 && m.chip.r <= m.menu.x + 1, `header items overlap: back ${m.back.r}, title ${m.title.x}-${m.title.r}, chip ${m.chip.x}-${m.chip.r}, menu ${m.menu.x}`);
    need(m.menu.r <= m.vw + 0.5 && m.back.x >= -0.5, 'header items leave the viewport');
    return { shots: ['detail-header'] };
  },
  'menu-outside-tap': async ({ page, preset }) => {
    // An outside tap closes the menu and is swallowed: the click never reaches what was underneath (here a body listener).
    await page.evaluate(() => { window.__underClicks = 0; document.body.addEventListener('click', () => { window.__underClicks += 1; }); });
    await tapToggle(page);
    await menuOpen(page); await menuSettled(page);
    await page.evaluate(() => { window.__underClicks = 0; }); // the toggle click itself bubbled to body: count only the outside tap
    await page.mouse.click(3, Math.round(preset.height / 2));
    await menuClosed(page); await sleep(150);
    need(await page.evaluate(() => window.__underClicks) === 0, 'the outside tap also reached the screen underneath');
    await page.mouse.click(3, Math.round(preset.height / 2)); await sleep(100);
    need(await page.evaluate(() => window.__underClicks) >= 1, 'taps stay swallowed after the menu closed');
    return { shots: [] };
  },
  'menu-reduced-motion': async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await tapToggle(page);
    await menuOpen(page); await sleep(150);
    const m = await page.evaluate(({ panel, row }) => ({ rise: getComputedStyle(document.querySelector(panel)).getPropertyValue('--fx-menu-rise').trim(), transition: getComputedStyle(document.querySelector(panel)).transitionDuration, rows: [...document.querySelectorAll(row)].map((r) => getComputedStyle(r).animationName), opacity: [...document.querySelectorAll(row)].map((r) => getComputedStyle(r).opacity) }), MENU);
    need(m.rise === '0px', `slide is ${m.rise} under reduced motion, expected 0px`);
    need(m.rows.every((n) => n === 'none') && m.opacity.every((o) => o === '1'), `row stagger still runs under reduced motion (${m.rows}; opacity ${m.opacity})`);
    need(/^0s(, 0s)*$/.test(m.transition), `panel still transitions under reduced motion (${m.transition})`);
    return { shots: ['menu-reduced-motion'], after: async () => { await page.keyboard.press('Escape'); await menuClosed(page); await page.emulateMedia({ reducedMotion: 'no-preference' }); } };
  },
  'workout-header': async ({ page, preset }) => {
    need(await page.locator(MENU.toggle).count() === 0, 'the live workout shows a menu button');
    need(await page.evaluate(() => [...document.querySelectorAll('h1')].some((h) => h.textContent.trim().startsWith('Workout'))), 'live workout title is not "Workout"');
    const pause = page.getByRole('button', { name: /Pause workout/i });
    need(await pause.count() === 1, 'live workout has no Pause pill');
    const b = await pause.boundingBox();
    // Top right of the app column (on iPad and desktop the shell is a centred column, not the whole viewport).
    const col = await pause.evaluate((el) => { const h = el.closest('header') ?? el.parentElement; const r = h.getBoundingClientRect(); return { right: r.right, top: r.top }; });
    need(b && b.height >= 44 && b.x + b.width > col.right - 40 && b.y < col.top + 96, `Pause pill is not top right of the app column (pill ${JSON.stringify(b)}, column right ${col.right}, top ${col.top})`);
    return { shots: [] };
  },
  'running-pill': async ({ page }) => {
    await page.evaluate(() => { localStorage.setItem('today:active-session', JSON.stringify({ sessionId: 'emulation-session', updatedAt: Date.now() })); window.dispatchEvent(new Event('today:active-session-change')); });
    await page.waitForSelector('[data-app-running-pill]', { state: 'visible', timeout: 4000 });
    await sleep(MS.step);
    const m = await page.evaluate(() => { const b = document.querySelector('[data-app-running-pill] button').getBoundingClientRect(); return { h: b.height, bottom: b.bottom, vh: window.innerHeight, text: document.querySelector('[data-app-running-pill]').textContent.trim(), after: document.querySelector('#app-main').nextElementSibling?.hasAttribute('data-app-running-pill') }; });
    need(m.h >= 44 && m.bottom <= m.vh + 1, `pill is ${m.h}px tall, bottom ${m.bottom}/${m.vh}`);
    need(m.text.includes('Workout running') && m.text.includes('Resume'), `pill text is "${m.text}"`);
    need(m.after === true, 'pill is not the in-flow sibling right after <main>');
    return { shots: ['running-pill'], after: async () => { await page.evaluate(() => { localStorage.removeItem('today:active-session'); window.dispatchEvent(new Event('today:active-session-change')); }); await waitGone(page, '[data-app-running-pill]', 4000); } };
  },
  'running-pill-hidden': async ({ page }) => {
    await page.evaluate(() => { localStorage.setItem('today:active-session', JSON.stringify({ sessionId: 'emulation-session', updatedAt: Date.now() })); window.dispatchEvent(new Event('today:active-session-change')); });
    await sleep(MS.step);
    need(await page.locator('[data-app-running-pill]').count() === 0, 'the running pill shows on Today, which has its own Resume workout button');
    return { shots: [], after: async () => { await page.evaluate(() => { localStorage.removeItem('today:active-session'); window.dispatchEvent(new Event('today:active-session-change')); }); } };
  },
  'keyboard-open': async ({ page, preset }) => {
    if (!preset.touch || preset.keyboard === 0) return { shots: [], skip: `no soft keyboard on ${preset.id}` };
    const field = page.locator('input:not([type="hidden"]):not([disabled]):not([type="checkbox"]):not([type="radio"])').first();
    if (await field.count() === 0) return { shots: [], skip: 'no text field on this screen' };
    await field.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined);
    await field.focus({ timeout: 4000 });
    const clsBefore = await page.evaluate(() => window.__clsTotal ?? 0);
    await page.setViewportSize({ width: preset.width, height: preset.height - preset.keyboard });
    await sleep(MS.step);
    await page.evaluate(() => document.activeElement?.scrollIntoView?.({ block: 'nearest' }));
    await sleep(MS.step);
    // The resize itself is the keyboard, not an app shift: keep the CLS the app earned before it.
    return { shots: ['keyboard-open'], after: async () => { await page.evaluate((v) => { window.__clsTotal = v; }, clsBefore); await page.setViewportSize({ width: preset.width, height: preset.height }); await sleep(MS.step); } };
  },
  // v6 PR 6 building + reveal (fixtures /dev/curated-onboarding?handoff=building|ready). Plain-words list: the reveal never shows planner jargon.
  'plan-building': async ({ page }) => {
    const read = () => page.evaluate(() => {
      const root = document.querySelector('[data-plan-building]');
      if (!root) return null;
      return { percent: Number(root.getAttribute('data-build-percent')), done: root.querySelectorAll('[data-build-stage][data-state="done"]').length, total: root.querySelectorAll('[data-build-stage]').length, live: root.querySelector('[data-build-live-line]')?.textContent?.trim() ?? '', liveAria: root.querySelector('[data-build-live-line]')?.closest('[aria-live]')?.getAttribute('aria-live') ?? root.querySelector('[aria-live]')?.getAttribute('aria-live') ?? '' };
    });
    const first = await read();
    need(first, 'building screen is not showing (the plan arrived before the screen mounted)');
    need(first.total >= 4 && first.live.length > 0, `building screen has ${first.total} checks and live line "${first.live}"`);
    need(first.liveAria === 'polite', `live line is not aria-live polite (${first.liveAria})`);
    need(first.percent < 100 && first.done < first.total, `building is already complete at the landing shot (${first.percent}%)`);
    // Driven by the real arrival: the percent only moves up, then the reveal replaces the screen once the mock server answers.
    let last = first.percent;
    for (let i = 0; i < 60; i += 1) {
      const now = await read();
      if (!now) break;
      need(now.percent >= last, `percent went backwards (${last} to ${now.percent})`);
      last = now.percent;
      await sleep(150);
    }
    need(await page.waitForSelector('[data-plan-reveal]', { state: 'attached', timeout: 10000 }).then(() => true, () => false), 'the reveal never replaced the building screen');
    await sleep(MS.settle + 700);
    return { shots: ['reveal-after-building'] };
  },
  'plan-reveal': async ({ page, scenario }) => {
    await page.waitForSelector('[data-plan-reveal]', { state: 'attached', timeout: 10000 });
    await sleep(1400); // the stagger runs about a second
    const m = await page.evaluate(() => {
      const root = document.querySelector('[data-plan-reveal]');
      const days = [...root.querySelectorAll('details[data-plan-day]')];
      const text = document.body.innerText;
      return {
        name: root.querySelector('[data-plan-name]')?.textContent?.trim() ?? '', dots: root.querySelectorAll('[data-plan-week] li').length, days: days.length, open: days.filter((d) => d.open).length,
        why: root.querySelectorAll('[data-plan-why] li').length, food: root.querySelectorAll('[data-plan-food] p').length, chips: [...root.querySelectorAll('[data-layout-choice]')].map((c) => c.textContent.trim()),
        opacities: [...root.children].map((c) => Number(getComputedStyle(c).opacity)), text,
        dock: [...document.querySelectorAll('button, a')].map((b) => b.textContent.trim()).filter((t) => t === 'Start with this plan' || t === 'Change my answers'),
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    });
    need(m.name.length > 0, 'plan name missing');
    need(m.dots === 7, `${m.dots} day dots, expected 7`);
    need(m.days >= 1 && m.open === 1, `${m.days} day cards, ${m.open} open (expected one open card)`);
    need(m.why >= 1, 'no "Why this plan" reasons');
    need(m.food >= 1, 'no food notes although food answers were given');
    need(m.chips.length >= 2 && m.chips.includes('My best pick'), `weekly layout chips are [${m.chips}]`);
    need(/Try a different weekly layout/.test(m.text) && /Why this plan/.test(m.text), 'section headings missing');
    need(m.dock.includes('Start with this plan') && m.dock.includes('Change my answers'), `dock labels are [${m.dock}]`);
    const dockLines = await page.evaluate(() => [...document.querySelectorAll(".bottom-action__label")].filter((l) => /^(Start with this plan|Change my answers)$/.test(l.textContent.trim())).map((l) => ({ t: l.textContent.trim(), lines: Math.round(l.getBoundingClientRect().height / parseFloat(getComputedStyle(l).lineHeight)) })));
    need(dockLines.length === 2 && dockLines.every((d) => d.lines === 1), `dock labels do not each fit on one line: ${JSON.stringify(dockLines)}`);
    need(m.opacities.every((o) => o === 1), `sections still faded after the stagger: ${m.opacities}`);
    const jargon = m.text.match(/\b(split|1RM|one-rep max|volume|back-off|to failure|calibration|cycle review)\b/i);
    need(!jargon, `planner jargon on the reveal: "${jargon?.[0]}"`);
    need(!m.overflowX, 'reveal scrolls sideways');
    // A day card opens and closes from its row.
    const second = page.locator('details[data-plan-day]').nth(1);
    if (await second.count() > 0) {
      await second.locator('summary').click({ timeout: 4000 }).catch(() => second.locator('summary').dispatchEvent('click'));
      await sleep(MS.step);
      need(await second.evaluate((d) => d.open), 'second day card did not open');
    }
    return { shots: ['reveal-day-open'], after: async () => { await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await sleep(MS.step); } };
  },
  'plan-layout': async ({ page }) => {
    const before = await page.locator('[data-plan-layout]').first().textContent();
    const target = page.locator('[data-layout-choice]:not([data-layout-choice="best"])').filter({ hasNotText: before.trim() }).first(); // a chip for a layout the plan does not already have
    need(await target.count() > 0, 'no weekly layout chip to try');
    const wanted = await target.textContent();
    await target.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined);
    await target.click({ timeout: 4000 }).catch(() => target.dispatchEvent('click'));
    const changed = await page.waitForFunction((b) => document.querySelector('[data-plan-layout]')?.textContent?.trim() !== b.trim(), before, { timeout: 6000 }).then(() => true, () => false);
    need(changed, `the plan did not change after choosing "${wanted}" (still "${before}")`);
    await sleep(MS.settle);
    need(await page.evaluate(() => document.querySelector('[data-layout-choice][aria-pressed="true"]')?.textContent?.trim()) === wanted?.trim(), 'the chosen chip is not the pressed one');
    const bgs = await page.evaluate(() => { const bg = (el) => (el ? getComputedStyle(el).backgroundColor : null); return { on: bg(document.querySelector('[data-layout-choice][aria-pressed="true"]')), off: bg(document.querySelector('[data-layout-choice][aria-pressed="false"]')) }; });
    need(bgs.on && bgs.off && bgs.on !== bgs.off, `the pressed layout chip looks the same as an unpressed one (${bgs.on} vs ${bgs.off})`);
    return { shots: ['different-weekly-layout'] };
  },
  'plan-start': async ({ page }) => {
    const btn = page.getByRole('button', { name: 'Start with this plan' });
    need(await btn.count() === 1, 'Start with this plan button missing');
    need(await btn.isEnabled(), 'Start with this plan is disabled');
    await btn.click({ timeout: 4000 }).catch(() => btn.dispatchEvent('click'));
    need(await page.waitForSelector('[data-preview-started]', { state: 'attached', timeout: 6000 }).then(() => true, () => false), 'Start with this plan did nothing in the preview');
    return { shots: ['start-with-this-plan'] };
  },
  'plan-change-answers': async ({ page }) => {
    const btn = page.getByRole('button', { name: 'Change my answers' });
    need(await btn.count() === 1, 'Change my answers button missing');
    await btn.click({ timeout: 4000 }).catch(() => btn.dispatchEvent('click'));
    need(await waitGone(page, '[data-plan-reveal]', 6000).then(() => true, () => false), 'Change my answers did not leave the plan');
    await sleep(MS.settle);
    return { shots: ['change-my-answers'] };
  },
  'plan-reduced-motion': async ({ page, scenario }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.addStyleTag({ content: HIDE_DEV_BADGE });
    await page.waitForSelector('[data-plan-reveal]', { state: 'attached', timeout: 15000 });
    const m = await page.evaluate(() => ({ opacities: [...document.querySelector('[data-plan-reveal]').children].map((c) => Number(getComputedStyle(c).opacity)), transforms: [...document.querySelector('[data-plan-reveal]').children].map((c) => getComputedStyle(c).transform) }));
    need(m.opacities.every((o) => o === 1), `stagger still runs under reduced motion (opacity ${m.opacities})`);
    need(m.transforms.every((t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'), `sections still move under reduced motion (${m.transforms})`);
    return { shots: ['reveal-reduced-motion'], after: async () => { await page.emulateMedia({ reducedMotion: 'no-preference' }); } };
  },
  // Workout v6 (FF-V6-8): log a set from the dock (rest card + "How was it?"), answer Hard, hold a stepper (it repeats),
  // delete the set and Undo it, open the More sheet, swipe to the next exercise. Fixture actions are mocked: no server, no writes.
  'workout-v6': async ({ page, preset, shoot }) => {
    const shots = [];
    // WebKit on Windows cannot scroll or hit-test some controls inside the app scroller: fall back to a DOM click there only.
    const press = async (loc) => { try { await loc.click({ timeout: 2500 }); } catch (e) { if (preset.engine !== 'webkit') throw e; await loc.evaluate((el) => el.click()); } }; // a shot must be taken where the state is, so each one is shot in place (shoot) instead of after the step
    const sheet = '[data-exercise-more-sheet="true"]';
    const log = page.locator('[data-dock-log="true"] [data-logger-primary="true"]');
    need(await log.count() === 1, 'the dock has no Log set button');
    const logged = () => page.locator('[data-workout-set-list] [data-set-row-kind="done"]').count();
    const before = await logged();
    // Layout guard (caught by eye on 2027-01-01): the two steppers must fit the card. An input's default width once pushed each
    // stepper to 573 px on a 393 px phone and the plus buttons off screen, with no overflow flagged (the card clips).
    const fit = await page.evaluate(() => { const vw = window.innerWidth; const card = document.querySelector('[data-workout-entry]').getBoundingClientRect(); return [...document.querySelectorAll('[data-workout-stepper]')].map((el) => { const r = el.getBoundingClientRect(); return { right: Math.round(r.right), left: Math.round(r.left), vw, cardRight: Math.round(card.right) }; }); });
    need(fit.length > 0 && fit.every((s) => s.left >= -1 && s.right <= s.cardRight + 1 && s.right <= s.vw + 1), 'a workout stepper is wider than its card: ' + JSON.stringify(fit));
    // Hold-to-repeat first (before the log moves the values): a press steps once, a hold keeps stepping.
    const up = page.locator('[data-workout-stepper] [data-stepper-button="increase"]').first();
    await up.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined);
    const box = await up.boundingBox();
    need(box !== null, 'no stepper plus button');
    const hit = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? (e.closest('[data-stepper-button]') ? 'button' : e.tagName + '.' + String(e.className).slice(0, 60)) : 'nothing'; }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    // WebKit on Windows cannot scroll a control into view inside the app's own scroller (same limit as the body-map gallery), so the
    // plus button can sit off screen there; that engine skips the hold check instead of failing it. Other engines must pass.
    if (hit !== 'button' && preset.engine === 'webkit') {
      console.log('  workout-v6: hold-to-repeat skipped on WebKit (button not reachable by mouse: ' + hit + ')');
    } else {
      need(hit === 'button', 'the plus button is covered at its centre by ' + hit + ' (box ' + JSON.stringify(box) + ')');
      const field = page.locator('[data-workout-stepper] [data-stepper-input="true"]').first();
      const v0 = Number((await field.inputValue()).replace(/[^0-9.]/g, ''));
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await sleep(1000); await page.mouse.up();
      const v1 = Number((await field.inputValue()).replace(/[^0-9.]/g, ''));
      need(v1 - v0 >= 3, 'holding the plus button did not repeat (went ' + v0 + ' to ' + v1 + ')');
    }
    await press(log);
    await page.waitForSelector('[data-set-feel-row="true"]', { state: 'visible', timeout: 4000 });
    need(await logged() === before + 1, 'logging did not add a done set row');
    await sleep(MS.step);
    await shoot('workout-rest-feel');
    await press(page.locator('[data-set-feel-row="true"] [data-set-feel-option="hard"]'));
    await page.waitForSelector('[data-workout-set-list] [data-set-feel="hard"]', { state: 'attached', timeout: 4000 });
    await press(page.locator('[data-set-feel-row="true"] [data-set-flag-toggle]'));
    need(await page.locator('[data-set-flag-option]').count() === 2, 'the flag button does not open Pain and Form');
    await press(page.locator('[data-set-flag-option="form"]'));
    await page.waitForSelector('[data-workout-set-list] [data-set-flag="form"]', { state: 'attached', timeout: 4000 });
    await shoot('workout-feel-answered');
    // Delete with Undo: the row leaves at once, the toast carries Undo, Undo brings it back.
    await press(page.locator('[data-workout-set-list] [data-set-row-kind="done"]').last().getByRole('button', { name: /^Delete/ }));
    await page.getByRole('button', { name: 'Undo' }).waitFor({ state: 'visible', timeout: 4000 });
    need(await logged() === before, 'the deleted set row did not leave at once');
    need(await page.locator('[data-app-notice-pill] [data-app-notice-pill-action]').count() === 1, 'the delete-set Undo is not the top pill');
    await shoot('workout-delete-undo');
    await press(page.getByRole('button', { name: 'Undo' }));
    await page.waitForFunction((n) => document.querySelectorAll('[data-workout-set-list] [data-set-row-kind="done"]').length === n, before + 1, { timeout: 4000 });
    // More sheet.
    await press(page.locator('[data-workout-more="true"]'));
    await page.waitForSelector(sheet, { state: 'visible', timeout: 4000 });
    await sleep(MS.step);
    const rows = await page.locator(sheet + ' [data-more-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-more-row')));
    need(rows.includes('about') && rows.includes('skip') && rows.includes('add'), 'More sheet rows are ' + rows.join(','));
    need(rows.includes('new-working-weight'), 'More sheet has no New working weight row (PR 9): ' + rows.join(','));
    await shoot('workout-more-sheet');
    await page.keyboard.press('Escape');
    await waitGone(page, sheet, 4000).catch(() => undefined);
    // Swipe left on the open exercise: the next exercise opens with a slide.
    let swipe = 'skipped: no real touch input on this engine';
    if (preset.touch && preset.engine === 'chromium') {
      // Real touch input through the DevTools protocol (not a synthetic DOM event), so the browser counts the slide as the
      // person's own action (layout shift within 500 ms of input is excluded from the CLS budget, like a real swipe).
      const cdp = await page.context().newCDPSession(page);
      const area = await page.locator('[data-workout-swipe-area="true"] [data-workout-set-list]').first().boundingBox();
      need(area !== null, 'no set list to swipe on');
      const y = Math.round(area.y + Math.min(area.height / 2, 60));
      const fromX = Math.round(preset.width * 0.8); const toX = Math.round(preset.width * 0.25);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y }] });
      await sleep(40);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round((fromX + toX) / 2), y }] });
      await sleep(40);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForSelector('[data-exercise-slide="next"]', { state: 'attached', timeout: 4000 });
      await sleep(MS.step);
      swipe = 'swiped to the next exercise (real touch)';
      need(await page.locator('[data-testid^="progression-up-line-"]').count() >= 1, 'no progression up-line before the first set of the next exercise');
      await shoot('workout-swiped-next');
    }
    console.log('  workout-v6: ' + swipe);
    return { shots };
  },
  // New working weight (FF-V6-9): More > New working weight opens the stepper sheet (Change), Save shows the Undo notice and Undo
  // puts it back, Re-test answers, the rules sheet opens from the sheet, and logging a set 15% over the plan asks "Make X your new
  // working weight?" (Just for today, then Undo). Actions are mocked by the fixture: no server, no writes.
  'workout-v6-weight': async ({ page, preset, shoot }) => {
    const press = async (loc) => { try { await loc.click({ timeout: 2500 }); } catch (e) { if (preset.engine !== 'webkit') throw e; await loc.evaluate((el) => el.click(), undefined, { timeout: 4000 }).catch((err) => { throw new Error(`press ${String(loc)}: ${String(err?.message ?? err).split(String.fromCharCode(10))[0]}`); }); } };
    const sheet = '[data-exercise-more-sheet="true"]';
    await press(page.locator('[data-workout-more="true"]'));
    await waitSel(page, sheet, { state: 'visible', timeout: 4000 });
    const rows = await page.locator(sheet + ' [data-more-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-more-row')));
    need(rows.includes('new-working-weight'), 'More sheet has no New working weight row: ' + rows.join(','));
    await press(page.locator(sheet + ' [data-more-row="new-working-weight"]'));
    const change = '[data-testid="working-weight-change"]';
    await waitSel(page, change + ' [data-testid="working-weight-value"]', { state: 'visible', timeout: 6000 });
    await sleep(MS.step);
    const planText = (await page.locator(change + ' [data-testid="working-weight-value"]').innerText()).trim();
    const plan = Number(planText.replace(/[^0-9.]/g, ''));
    need(plan > 0, 'the Change sheet shows no weight: ' + planText);
    need(await page.locator(change + ' [data-testid="working-weight-retest"]').count() === 1, 'Re-test is missing from the Change sheet');
    need(await page.locator(change + ' [data-testid="working-weight-what-changes"] li').count() >= 3, 'the what-changes list is short');
    await press(page.locator(change + ' [aria-label="Raise the weight"]'));
    const raised = Number((await page.locator(change + ' [data-testid="working-weight-value"]').innerText()).replace(/[^0-9.]/g, ''));
    need(raised > plan, 'Raise did not raise the weight (' + plan + ' to ' + raised + ')');
    await shoot('working-weight-change');
    await press(page.locator(change + ' [data-testid="working-weight-rules-link"]'));
    const rulesSheet = '[data-testid="working-weight-rules"]';
    await waitSel(page, rulesSheet, { state: 'visible', timeout: 4000 });
    need(await page.locator(rulesSheet + ' h3').count() >= 4, 'the rules sheet has no sections');
    await sleep(MS.step);
    await shoot('working-weight-rules');
    // Escape closes the sheet. A closing sheet stays in the DOM (inert, data-sheet-state="closing") until the exit animation ends, and
    // WebKit on a slow CI runner can hold that for seconds, so "closed" means gone OR closing, not only detached.
    await page.keyboard.press('Escape');
    await page.waitForFunction((sel) => { const el = document.querySelector(sel); return !el || el.closest('[data-sheet-root]')?.getAttribute('data-sheet-state') === 'closing'; }, rulesSheet, { timeout: 8000 }).catch(() => { throw new Error('the rules sheet did not close on Escape (' + rulesSheet + ' still open after 8000 ms)'); });
    await press(page.locator(change + ' [data-testid="working-weight-retest"]'));
    await page.getByText(/test set to find your weight/i).waitFor({ state: 'visible', timeout: 4000 });
    await press(page.locator(change + ' [data-testid="working-weight-save"]'));
    await page.getByRole('button', { name: 'Undo' }).waitFor({ state: 'visible', timeout: 4000 });
    await sleep(MS.step);
    await shoot('working-weight-saved-undo');
    await press(page.getByRole('button', { name: 'Undo' }));
    await page.getByText('Put the weight back.').waitFor({ state: 'visible', timeout: 4000 });
    // The prompt: a working set 15% over the plan asks once.
    const weightInput = page.locator('[data-workout-stepper="workout-stepper-weight"] [data-stepper-input="true"]').first();
    await weightInput.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined);
    await weightInput.fill(String(Math.ceil((plan * 1.15) / 5) * 5));
    await weightInput.blur();
    await press(page.locator('[data-dock-log="true"] [data-logger-primary="true"]'));
    const prompt = '[data-testid="working-weight-prompt"]';
    await waitSel(page, prompt + ' [data-testid="working-weight-compare"]', { state: 'visible', timeout: 6000 });
    await sleep(MS.step);
    need(await page.locator(prompt + ' [data-testid="working-weight-update-plan"]').count() === 1, 'the prompt has no Update my plan');
    need(await page.locator(prompt + ' [data-testid="working-weight-just-today"]').count() === 1, 'the prompt has no Just for today');
    await shoot('working-weight-prompt');
    await press(page.locator(prompt + ' [data-testid="working-weight-just-today"]'));
    await waitGone(page, prompt, 4000);
    await page.getByRole('button', { name: 'Undo' }).waitFor({ state: 'visible', timeout: 4000 });
    return { shots: [] };
  },
  // Body figure: press "Show back" / "Show front" and shoot both sides. The flip runs 460 ms, so wait past it before the shot.
  // WebKit on Windows cannot scroll a button into view inside the dev gallery's own scroller; a DOM click is the fallback there.
  'body-map-flip': async ({ page }) => {
    const panel = page.locator('[data-exercise-info-body-map] [data-body-map-panel], [data-body-map-panel]').first();
    await panel.waitFor({ state: 'attached', timeout: 15000 });
    await panel.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined);
    const figure = panel.locator('svg[data-body-map-view]').first();
    const before = await figure.getAttribute('data-body-map-view');
    await pressFlip(panel);
    await sleep(MS.settle);
    const after = await figure.getAttribute('data-body-map-view');
    if (after === before) throw new Error(`the flip button did not turn the figure (still ${before})`);
    return { shots: [`body-map-${after}`], after: async () => { await pressFlip(panel); await sleep(MS.settle); } };
  },
  // Body figure: a muscle is a button, so Tab/focus + Enter lights it and Space puts it out; aria-pressed must follow.
  'body-map-keyboard': async ({ page }) => {
    const pick = page.locator('g[role="button"][data-muscle][aria-pressed="false"]').first();
    await pick.waitFor({ state: 'attached', timeout: 15000 });
    // Pin the element by its muscle key: the pick selector above stops matching once the muscle is lit.
    const muscle = page.locator(`g[role="button"][data-muscle="${await pick.getAttribute('data-muscle')}"]`).first();
    await muscle.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined);
    // Wait for React to attach the handler (hydration), or an early Enter does nothing.
    await muscle.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onKeyDown === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 100); }; tick(); }));
    await muscle.focus({ timeout: 4000 });
    await page.keyboard.press('Enter');
    await sleep(MS.step);
    if ((await muscle.getAttribute('aria-pressed')) !== 'true') throw new Error('Enter did not light the focused muscle (aria-pressed stayed false)');
    return { shots: ['body-map-muscle-lit'], after: async () => {
      await page.keyboard.press('Space');
      await sleep(MS.step);
      if ((await muscle.getAttribute('aria-pressed')) !== 'false') throw new Error('Space did not put the muscle out again');
    } };
  },
  // Today v6: week strip, missed card, first-time tip. Wait for React to attach the handler (hydration) before the first tap.
  'today-week-tap': async ({ page }) => {
    const strip = page.locator('[data-today-week-strip]').first();
    await strip.waitFor({ state: 'attached', timeout: 15000 });
    const hydrated = (loc) => loc.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onClick === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 100); }; tick(); }));
    const today = strip.locator('[data-today-week-state~="today"]').first();
    const other = strip.locator('[data-today-week-state~="planned"]:not([data-today-week-state~="today"])').first();
    need(await other.count() > 0, 'no other planned day in the week strip to tap');
    await hydrated(other);
    await tap(other);
    await sleep(MS.settle);
    need((await other.getAttribute('aria-pressed')) === 'true', 'tapping a week day did not select it');
    need((await today.getAttribute('aria-pressed')) === 'false', 'today stayed selected after tapping another day');
    return { shots: ['today-week-preview'], after: async () => { await tap(today); await sleep(MS.step); need((await today.getAttribute('aria-pressed')) === 'true', 'today did not come back'); } };
  },
  'today-skip-undo': async ({ page }) => {
    const card = page.locator('[data-today-missed-card]').first();
    await card.waitFor({ state: 'visible', timeout: 15000 });
    const skip = card.locator('[data-testid="today-missed-skip"]');
    await skip.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onClick === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 100); }; tick(); }));
    await tap(skip);
    await sleep(MS.settle);
    need(await page.locator('[data-today-missed-card]').count() === 0, 'the missed card stayed after Skip it');
    const undo = page.getByRole('button', { name: 'Undo' }).first();
    need(await undo.count() > 0, 'Skip it left no Undo');
    return { shots: ['today-skipped'], after: async () => { await tap(undo); await sleep(MS.settle); need(await page.locator('[data-today-missed-card]').count() > 0, 'Undo did not bring the missed card back'); } };
  },
  'today-shift-undo': async ({ page }) => {
    const card = page.locator('[data-today-missed-card]').first();
    await card.waitFor({ state: 'visible', timeout: 15000 });
    await tap(card.locator('[data-testid="today-missed-shift"]'));
    await sleep(MS.settle);
    const note = page.locator('[data-today-shift-note]').first();
    need(await note.count() > 0, 'Shift my week showed no note with Undo');
    need(await page.locator('[data-today-missed-card]').count() === 0, 'the missed card stayed after Shift my week');
    return { shots: ['today-shifted'], after: async () => { await tap(note.locator('[data-testid="today-shift-undo"]')); await sleep(MS.settle); need(await page.locator('[data-today-missed-card]').count() > 0, 'Undo did not bring the missed card back'); } };
  },
  // Done screen and History overview (FF-V6-10): fixture route, real components, no server.
  'done-screen': async ({ page }) => {
    await waitSel(page, '[data-done-headline]', { state: 'visible', timeout: 15000 });
    need(await page.locator('[data-done-number]').count() === 4, 'the done screen does not show four numbers');
    need(await page.locator('[data-done-section="muscles"] svg[data-body-map-view]').count() > 0, 'the done screen shows no muscle map');
    need(await page.locator('[data-done-next-row]').count() > 0, 'the done screen shows no Next time rows');
    const sw = page.locator('[data-done-update-plan]').first();
    await sw.waitFor({ state: 'attached', timeout: 8000 });
    await sw.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onClick === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 100); }; tick(); }));
    const before = await sw.getAttribute('aria-checked');
    await tap(sw);
    await sleep(MS.settle);
    need((await sw.getAttribute('aria-checked')) !== before, 'the "Update my plan with these" switch did not flip');
    const note = page.locator('[data-done-note]').first();
    await note.fill('Felt strong today.');
    need((await note.inputValue()) === 'Felt strong today.', 'the note did not take the typed text');
    return { shots: ['done-screen-filled'] };
  },
  'history-v6': async ({ page }) => {
    await waitSel(page, '[data-history-overview="v6"]', { state: 'visible', timeout: 15000 });
    need(await page.locator('[data-history-number]').count() === 2, 'History does not show two numbers');
    need(await page.locator('[data-history-section="muscle-heat"] svg[data-body-map-view]').count() === 2, 'the heat card does not draw both the front and the back');
    need(await page.locator('[data-heat-legend]').count() === 4, 'the heat legend does not show four levels');
    need(await page.locator('[data-history-week-bar]').count() === 8, 'the weight lifted chart does not show eight weeks');
    const most = await page.locator('[data-history-most-worked]').first().innerText();
    need(/^Most worked: \w/.test(most), `unexpected most worked line: ${most}`);
    need(await page.locator('[data-history-compare-text]').first().innerText() !== '', 'the compared-with-the-week-before line is empty');
    need(await page.locator('[data-history-compact-stats] [role="progressbar"]').count() === 1, 'the workout card shows no plan bar');
    await page.waitForFunction(() => { const n = document.querySelector('[data-history-number="total-workouts"] [data-count-up]'); return n !== null && n.textContent === n.getAttribute('data-count-up'); }, undefined, { timeout: 6000 }).catch(() => { throw new Error('the History total-workouts number never finished counting up'); });
    return { shots: ['history-v6-overview'] };
  },
  // Smoothness pass (FF-V6-11). The Undo pill: top centre, inside the phone width, the Undo button at least 44 px tall.
  'history-delete-undo': async ({ page, preset }) => {
    await waitSel(page, '[data-done-history-fixture="delete"] [data-history-session-list]', { state: 'visible', timeout: 15000 });
    const cards = () => page.locator('[data-history-session-list] > li').count();
    need(await cards() === 3, 'the delete fixture does not list three workouts');
    const trigger = page.getByRole('button', { name: /^Actions for Day 5/ });
    await trigger.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onClick === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 50); }; tick(); }));
    await tap(trigger);
    const item = page.getByRole('menuitem', { name: 'Delete workout' });
    await item.waitFor({ state: 'visible', timeout: 4000 });
    await tap(item);
    await waitSel(page, '[data-app-notice-pill]', { state: 'visible', timeout: 4000 });
    await sleep(MS.step);
    const pill = await page.evaluate(() => { const p = document.querySelector('[data-app-notice-pill]'); const r = p.getBoundingClientRect(); const b = p.querySelector('[data-app-notice-pill-action]'); return { text: p.innerText, top: r.top, left: r.left, right: r.right, vw: window.innerWidth, undoH: b ? b.getBoundingClientRect().height : 0 }; });
    need(/Workout deleted/.test(pill.text), 'the pill does not say "Workout deleted.": ' + pill.text);
    need(pill.top < 120 && pill.left >= 0 && pill.right <= pill.vw, 'the pill is not at the top inside the screen: ' + JSON.stringify(pill));
    need(pill.undoH >= 44, 'the pill Undo button is under 44 px: ' + pill.undoH);
    need(await page.locator('[data-app-notice-pill]').count() === 1, 'more than one Undo pill at once');
    await page.waitForFunction(() => document.querySelectorAll('[data-history-session-list] > li').length === 2, undefined, { timeout: 4000 });
    console.log('  history-delete-undo (' + preset.name + '): pill "' + pill.text.replace(/\s+/g, ' ').trim() + '", Undo ' + Math.round(pill.undoH) + ' px');
    return { shots: ['history-delete-pill'], after: async () => { await tap(page.locator('[data-app-notice-pill-action]')); await page.waitForFunction(() => document.querySelectorAll('[data-history-session-list] > li').length === 3, undefined, { timeout: 4000 }); await waitGone(page, '[data-app-notice-pill]', 6000); } };
  },
  // Reduced motion (FF-V6-11): rows appear at once (no rise), the pill has no offset or fade, count-ups are already final.
  'smoothness-reduced-motion': async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.addStyleTag({ content: HIDE_DEV_BADGE });
    await waitSel(page, '[data-history-session-list] [data-rise-in]', { state: 'attached', timeout: 15000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll('[data-rise-in]')].map((el) => ({ mode: el.getAttribute('data-rise-in'), opacity: Number(getComputedStyle(el).opacity), transform: getComputedStyle(el).transform })));
    need(rows.length === 3 && rows.every((r) => r.mode === 'none' && r.opacity === 1 && (r.transform === 'none' || r.transform === 'matrix(1, 0, 0, 1, 0, 0)')), 'list rows still rise under reduced motion: ' + JSON.stringify(rows));
    const trigger = page.getByRole('button', { name: /^Actions for Day 5/ });
    await trigger.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onClick === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 50); }; tick(); }));
    await tap(trigger);
    await tap(page.getByRole('menuitem', { name: 'Delete workout' }));
    await waitSel(page, '[data-app-notice-pill]', { state: 'visible', timeout: 4000 });
    // The reload shows the app loader for a moment; a shot taken through it is not the screen (caught by eye 2027-01-01).
    await page.waitForFunction(() => { const l = document.querySelector('[data-app-loader]'); if (!l) return true; const s = getComputedStyle(l); return s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0 || l.getBoundingClientRect().height === 0; }, undefined, { timeout: 8000 }).catch(() => undefined);
    await sleep(MS.step);
    const pill = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('[data-app-notice-pill]')); return { opacity: Number(s.opacity), transform: s.transform }; });
    need(pill.opacity === 1 && (pill.transform === 'none' || pill.transform === 'matrix(1, 0, 0, 1, 0, 0)'), 'the pill still moves or fades under reduced motion: ' + JSON.stringify(pill));
    return { shots: ['smoothness-reduced-motion'], after: async () => { await tap(page.locator('[data-app-notice-pill-action]')); await page.emulateMedia({ reducedMotion: 'no-preference' }); } };
  },
  // Pill toasts in the workout (FF-V6-11): Skip exercise and Remove exercise each show the top pill with Undo, and Undo brings it back.
  'session-pills': async ({ page, preset, shoot }) => {
    const press = async (loc) => { try { await loc.click({ timeout: 2500 }); } catch (e) { if (preset.engine !== 'webkit') throw e; await loc.evaluate((el) => el.click()); } };
    const sheet = '[data-exercise-more-sheet="true"]';
    // Runs on the exercise the workout-v6 step swiped to. Remove goes first: it is offered only before a set is logged, and Skip
    // closes the open exercise, so nothing is left open after it.
    let skipped = null;
    for (const [row, text] of [['remove', /removed/i], ['skip', /Skipped/]]) {
      if (await page.locator('[data-workout-more="true"]').count() === 1) {
        await page.evaluate(() => document.querySelector('[data-workout-more="true"]')?.scrollIntoView({ block: 'center' }));
        await press(page.locator('[data-workout-more="true"]'));
        await page.waitForSelector(sheet, { state: 'visible', timeout: 4000 });
        await sleep(MS.step);
        const rowBtn = page.locator(`${sheet} [data-more-row="${row}"]`);
        if (row === 'remove' && await rowBtn.count() === 0 && !(preset.touch && preset.engine === 'chromium')) {
          // Engines without touch input cannot swipe to the second exercise; the first already has logged sets, so Remove is not offered there.
          skipped = 'remove pill not checked: this engine cannot swipe to an exercise with no logged sets (Remove is offered only before a set is logged)';
          await page.keyboard.press('Escape');
          await waitGone(page, sheet, 4000).catch(() => undefined);
          continue;
        }
        need(await rowBtn.count() === 1, `the More sheet has no ${row} row`);
        await press(rowBtn);
      } else {
        // Remove leaves the first exercise in its collapsed card: its own More menu carries Skip.
        need(row === 'skip', 'no More button before the ' + row + ' step');
        await press(page.locator('button[aria-label^="More actions for"]').first());
        await press(page.getByRole('menuitem', { name: /Skip/ }).first());
      }
      await waitSel(page, '[data-app-notice-pill]', { state: 'visible', timeout: 4000 });
      const msg = await page.locator('[data-app-notice-pill]').innerText();
      need(text.test(msg), `the ${row} pill says "${msg}"`);
      need(await page.locator('[data-app-notice-pill] [data-app-notice-pill-action]').count() === 1, `the ${row} pill has no Undo`);
      await sleep(MS.step);
      await shoot(`session-pill-${row}`);
      await press(page.locator('[data-app-notice-pill-action]'));
      await waitGone(page, '[data-app-notice-pill]', 6000);
    }
    return skipped ? { shots: [], skip: skipped } : { shots: [] };
  },
  'today-tip-dismiss': async ({ page }) => {
    const tip = page.locator('[data-today-first-time-tip]').first();
    await tip.waitFor({ state: 'visible', timeout: 15000 });
    const btn = tip.locator('[data-testid="today-tip-dismiss"]');
    await btn.evaluate((el) => new Promise((resolve) => { const t = Date.now(); const tick = () => { const k = Object.keys(el).find((x) => x.startsWith('__reactProps')); if ((k && typeof el[k].onClick === 'function') || Date.now() - t > 15000) resolve(); else setTimeout(tick, 100); }; tick(); }));
    await tap(btn);
    await sleep(MS.settle);
    need(await page.locator('[data-today-first-time-tip]').count() === 0, 'the tip stayed after dismiss');
    return { shots: ['today-tip-dismissed'] };
  }
};

/** The v6 setup flow (PR 5). Every wait is on a rendered selector, never a fixed sleep, so a slow engine is not a fault. */
const FLOW = { question: '[data-flow-screen="question"]', checkpoint: '[data-flow-screen="checkpoint"]', heading: '#flow-question-title', back: '[data-flow-back]' };
const flowQuestionId = (page) => page.evaluate((sel) => document.querySelector(sel)?.getAttribute('data-flow-question') ?? null, FLOW.question);
const flowWaitQuestion = (page, id) => page.waitForSelector(`[data-flow-question="${id}"]`, { state: 'attached', timeout: 8000 }).catch(() => { throw new Error(`the question "${id}" never appeared`); });
const flowTap = async (locator) => { await locator.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => undefined); await locator.evaluate((el) => { const r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'center', behavior: 'instant' }); }).catch(() => undefined); const b = await locator.boundingBox(); need(b, 'nothing to tap'); await locator.page().mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const flowButton = (page, name) => page.getByRole('button', { name, exact: true });

DRIVE_STEPS['onboarding-core'] = async ({ page }) => {
  // Start screen: one Start button, big enough to press, inside the screen; then the short path to the checkpoint by tapping.
  need(await page.locator('[data-flow-screen="start"] h1').count() === 1, 'start screen has no heading');
  need(await page.locator('[data-flow-screen="start"] ol li').count() === 3, 'start screen does not list three steps');
  need(await page.getByRole('link', { name: /sample data/i }).count() === 1, 'the fixture start screen lacks the sample-data link');
  const start = flowButton(page, 'Start');
  const sb = await start.boundingBox();
  need(sb && sb.height >= 44 && sb.y + sb.height <= page.viewportSize().height + 1, `Start button is ${JSON.stringify(sb)}`);
  await flowTap(start);
  const seen = [];
  for (let i = 0; i < 16; i += 1) {
    const done = await page.locator(FLOW.checkpoint).count();
    if (done) break;
    const id = await page.waitForFunction(() => document.querySelector('[data-flow-screen="question"]')?.getAttribute('data-flow-question') || (document.querySelector('[data-flow-screen="checkpoint"]') ? 'checkpoint' : null), null, { timeout: 8000 }).then((h) => h.jsonValue());
    if (id === 'checkpoint') break;
    seen.push(id);
    need(await page.evaluate((sel) => document.activeElement === document.querySelector(sel), FLOW.heading), `focus is not on the heading of "${id}"`);
    const grp = page.locator(`${FLOW.question} [role="radiogroup"]`);
    if (id === 'days') { await flowTap(page.locator('[data-flow-day-tiles] button').nth(3)); await flowTap(flowButton(page, 'Continue')); }
    else if (id === 'symptoms') {
      await flowTap(page.getByRole('button', { name: /None of these/ }));
      need(await flowButton(page, 'Continue').isDisabled(), 'Continue is enabled before the safety acknowledgment is ticked');
      await flowTap(page.locator('[data-flow-safety-ack]'));
      await flowTap(flowButton(page, 'Continue'));
    } else if (await grp.count()) {
      const no = grp.getByRole('radio', { name: /^No\b/ });
      await flowTap((id === 'under18' || id === 'pain') && await no.count() ? no.first() : grp.getByRole('radio').first());
    } else { await flowTap(page.locator(`${FLOW.question} [role="group"] button`).first()); await flowTap(flowButton(page, 'Continue')); }
    await page.waitForFunction((prev) => document.querySelector('[data-flow-screen="checkpoint"]') || document.querySelector('[data-flow-screen="question"]')?.getAttribute('data-flow-question') !== prev, id, { timeout: 8000 }).catch(() => { throw new Error(`"${id}" did not move on after an answer`); });
  }
  need(await page.locator(FLOW.checkpoint).count() === 1, `never reached the checkpoint (saw ${seen.join(', ')})`);
  need(['goal', 'units', 'exp', 'days', 'len', 'where', 'pain', 'symptoms'].every((id) => seen.includes(id)), `short path skipped a question (saw ${seen.join(', ')})`);
  need(await flowButton(page, 'Build my plan now').isEnabled(), 'Build is disabled after the short path');
  return { shots: ['checkpoint-after-short-path'] };
};

DRIVE_STEPS['onboarding-keyboard'] = async ({ page }) => {
  // Keyboard only: the heading holds focus on arrival, Tab reaches an option, Enter answers and the next question takes the focus.
  await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), FLOW.heading, { timeout: 5000 }).catch(() => { throw new Error('focus is not on the question heading on arrival'); });
  let onRadio = false;
  for (let i = 0; i < 8 && !onRadio; i += 1) { await page.keyboard.press('Tab'); onRadio = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'radio'); }
  need(onRadio, 'Tab never reached an answer option');
  need(await page.waitForFunction(() => getComputedStyle(document.activeElement).outlineStyle !== 'none', null, { timeout: 3000 }).then(() => true, () => false), 'the focused option has no visible focus ring');
  await page.keyboard.press('Enter');
  await flowWaitQuestion(page, 'units');
  need(await page.waitForFunction((sel) => document.activeElement === document.querySelector(sel), FLOW.heading, { timeout: 5000 }).then(() => true, () => false), 'focus did not move to the next question heading');
  return { shots: ['keyboard-next-question'] };
};

DRIVE_STEPS['onboarding-swipe-back'] = async ({ page }) => {
  // Back returns to the previous screen: by the Back button everywhere, and by a right swipe where the engine can build touches.
  await flowWaitQuestion(page, 'days');
  await flowTap(page.locator(FLOW.back));
  await flowWaitQuestion(page, 'exp');
  await flowTap(flowButton(page, 'Continue').or(page.locator('[role="radiogroup"] [role="radio"]').first()));
  await flowWaitQuestion(page, 'days');
  const canTouch = await page.evaluate(() => { try { new Touch({ identifier: 1, target: document.body, clientX: 0, clientY: 0 }); return typeof TouchEvent === 'function'; } catch { return false; } });
  if (!canTouch) return { shots: [], skip: 'this engine cannot build touch events; swipe-back not checked (the Back button was)' };
  await page.evaluate(() => {
    const el = document.querySelector('[data-flow-screen="question"]');
    const touch = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(40, 300)], changedTouches: [touch(40, 300)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(220, 310)] }));
  });
  await flowWaitQuestion(page, 'exp');
  return { shots: ['swipe-back-result'] };
};

DRIVE_STEPS['onboarding-symptoms'] = async ({ page }) => {
  // Picking a warning sign shows the doctor card and asks for the acknowledgment before Continue opens.
  need(await page.locator('[data-flow-doctor-card]').count() === 0, 'the doctor card shows before anything is picked');
  await flowTap(page.getByRole('button', { name: /Chest pain/ }));
  await page.waitForSelector('[data-flow-doctor-card]', { state: 'visible', timeout: 4000 });
  need(await flowButton(page, 'Continue').isDisabled(), 'Continue is enabled before the acknowledgment is ticked');
  await flowTap(page.locator('[data-flow-safety-ack]'));
  const ackState = await page.evaluate(() => { const el = document.querySelector('[data-flow-safety-ack]'); const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { checked: el.getAttribute('aria-checked'), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, covered: !(hit && el.contains(hit)), hit: hit ? `${hit.tagName}.${String(hit.className).slice(0, 40)}` : null }; });
  need(ackState.checked === 'true', `the acknowledgment did not tick (${JSON.stringify(ackState)})`);
  need(await flowButton(page, 'Continue').isEnabled(), 'Continue stayed disabled after the acknowledgment');
  return { shots: ['symptom-doctor-card'] };
};

DRIVE_STEPS['onboarding-full'] = async ({ page }) => {
  // Checkpoint: "Check your answers" opens with a row per answer, "Answer more questions" opens the first optional one, Back returns.
  const review = page.locator('[data-flow-review]');
  need(await review.evaluate((el) => el.open === false), '"Check your answers" starts open although the plan can be built');
  await flowTap(flowButton(page, 'Answer more questions'));
  await page.waitForSelector(FLOW.question, { state: 'attached', timeout: 8000 });
  need(await page.locator('[data-flow-section-bar]').count() === 1, 'the optional questions show no progress bar');
  await flowTap(page.locator(FLOW.back));
  await page.waitForSelector(FLOW.checkpoint, { state: 'attached', timeout: 8000 });
  await flowTap(review.locator('summary'));
  await page.waitForFunction(() => document.querySelector('[data-flow-review]')?.open === true, null, { timeout: 4000 });
  const rows = await page.locator('[data-flow-review-row]').count();
  need(rows >= 7, `only ${rows} answer rows in "Check your answers"`);
  await sleep(MS.step);
  return { shots: ['check-your-answers-open'] };
};

const browserFor = { chromium, webkit };

const runCase = async (browser, preset, scenario, baseUrl, outDir, shots) => {
  const result = { preset: preset.id, category: preset.category, engine: preset.engine, scenario: scenario.id, steps: [], problems: [], skips: [], cls: 0, status: 'PASS' };
  if (scenario.browserOnly && preset.standalone) { result.skips.push('browser-mode screen, not shown to an installed app'); result.status = 'PASS-with-skips'; return result; }
  const ctx = await browser.newContext({
    viewport: { width: preset.width, height: preset.height },
    deviceScaleFactor: preset.dpr,
    hasTouch: preset.touch,
    isMobile: preset.mobile,
    colorScheme: preset.colorScheme,
    reducedMotion: 'no-preference',
    userAgent: preset.mobile && preset.engine === 'chromium' ? 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36' : undefined
  });
  const guard = await installNetworkGuard(ctx, baseUrl);
  const page = await ctx.newPage();
  await page.addInitScript(CLS_INIT);
  if (!scenario.browserOnly) await page.addInitScript(STANDALONE_INIT);
  if (preset.engine === 'chromium') {
    try {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: preset.insets });
      // Slow-phone emulation (--cpu-throttle): a late-arriving element (a portalled header) shifts layout only when hydration is slow.
      if (cpuThrottle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });
    } catch { result.skips.push('safe-area CDP override unavailable'); }
  } else if (Object.values(preset.insets).some((v) => v > 0)) {
    result.skips.push('safe-area insets not emulated on WebKit (no override): env(safe-area-inset-*) stays 0');
  }
  const consoleErrors = []; const pageErrors = []; const failedRequests = [];
  // Console objects print as "{tag: ..., stage: ...}" in WebKit; resolve the args so a failure line carries the real fields
  // (errorName/errorMessage), which is what tells an engine difference from an app bug. Awaited before the tally below.
  const consolePending = [];
  const describe = async (m) => {
    const t = m.text();
    try {
      const vals = await Promise.all(m.args().map((a) => a.jsonValue().catch(() => null)));
      const detail = vals.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ');
      return detail.length > t.length ? detail : t;
    } catch { return t; }
  };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consolePending.push((async () => { const t = await describe(m); if (!CONSOLE_ALLOW.some((re) => re.test(t)) && !(m.type() === 'warning' && WARNING_ALLOW.some((re) => re.test(t)))) consoleErrors.push({ type: m.type(), text: t.slice(0, 400) }); })()); });
  page.on('pageerror', (e) => pageErrors.push(`${e.name ?? 'Error'}: ${String(e.message ?? e)}`.slice(0, 400)));
  let keepaliveAnswered = false;
  page.on('response', (r) => { try { if (new URL(r.url()).pathname === KEEPALIVE_PATH) keepaliveAnswered = true; } catch { /* not a URL */ } });
  page.on('requestfailed', (r) => { const reason = r.failure()?.errorText ?? 'failed'; if (!/blockedbyclient/i.test(reason) && !ABORTED.test(reason)) failedRequests.push(`${reason} ${r.url().slice(0, 120)}`); });
  const dir = ensureDir(join(outDir, preset.id));
  const selectors = scenario.assertions.filter((a) => a.kind === 'selector').map((a) => a.value);
  const shoot = async (label) => {
    const m = await measure(page, selectors);
    const file = `${scenario.id.replace(':', '-')}__${result.steps.length + 1}-${label}.png`.replace(/[^\w.-]/g, '_');
    if (shots) await page.screenshot({ path: join(dir, file), fullPage: false }).catch((e) => result.problems.push(`screenshot ${label}: ${e.message}`));
    const bad = m.boxes.filter((b) => b.outside);
    if (m.overflowX) result.problems.push(`${label}: horizontal overflow`);
    if (bad.length > 0) result.problems.push(`${label}: outside viewport ${[...new Set(bad.map((b) => b.selector))].join(', ')}`);
    if (!/dark/.test(m.scheme)) result.problems.push(`${label}: color-scheme is "${m.scheme}", expected dark (the app ships one dark theme)`);
    result.steps.push({ label, file: shots ? `${preset.id}/${file}` : null, cls: Number(m.cls.toFixed(4)) });
    result.cls = Math.max(result.cls, m.cls);
  };
  try {
    await page.goto(`${baseUrl}${scenario.route}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.addStyleTag({ content: HIDE_DEV_BADGE });
    for (const a of scenario.assertions) {
      if (a.kind === 'selector') await page.waitForSelector(a.value, { state: 'attached', timeout: 15000 }).catch(() => result.problems.push(`assertion selector missing: ${a.value}`));
      else if (a.kind === 'text' && !(await hasText(page, a.value))) result.problems.push(`assertion text missing: "${a.value}"`);
    }
    // The route-level loading fallback ("Opening Fitness…") can still be on screen when the assertions pass (slower on WebKit, where
    // the dev server compiles on demand). A landing shot of the splash proves nothing, so wait it out and fail if it never leaves.
    const leftSplash = await page.waitForFunction(() => !(document.body?.innerText ?? '').includes('Opening Fitness'), null, { timeout: 30000 }).then(() => true, () => false);
    if (!leftSplash) result.problems.push('stuck on the "Opening Fitness…" loading fallback for 30 s');
    await sleep(MS.settle);
    await shoot('landing');
    for (const stepId of scenario.drive) {
      const step = DRIVE_STEPS[stepId];
      if (!step) { result.problems.push(`unknown drive step ${stepId}`); continue; }
      let out;
      try { out = await step({ page, preset, scenario, shoot }); } catch (e) { result.problems.push(`step ${stepId} failed: ${String(e.message).split('\n')[0]}`); break; }
      if (out.skip) { result.skips.push(`${stepId}: ${out.skip}`); continue; }
      for (const label of out.shots) await shoot(label);
      if (out.after) await out.after();
    }
    const state = await page.evaluate(() => ({ cls: window.__clsTotal ?? 0, clsUnsupported: window.__clsUnsupported === true, shifts: window.__clsShifts ?? [] }));
    result.cls = Math.max(result.cls, state.cls);
    if (guard.blocked.length > 0) result.problems.push(`live network attempted: ${guard.blocked.join(', ').slice(0, 300)}`);
    if (state.clsUnsupported) result.skips.push('layout-shift observer unsupported in this engine (CLS not measured)');
    else if (result.cls > CLS_BUDGET) result.problems.push(`layout shift ${result.cls.toFixed(3)} over budget ${CLS_BUDGET}${describeShifts(state.shifts)}`);
  } catch (e) {
    result.problems.push(`run failed: ${String(e.message).split('\n')[0]}`);
  }
  await Promise.all(consolePending);
  const noise = (kind, text) => findEngineNoise(preset.engine, kind, text, keepaliveAnswered);
  for (const c of consoleErrors) {
    const n = noise('console', c.text);
    if (n) result.skips.push(`allowed ${preset.engine} noise (${n.reason}): ${c.text.slice(0, 80)}`); else result.problems.push(`console ${c.type}: ${c.text}`);
  }
  for (const c of pageErrors) {
    const n = noise('pageerror', c);
    if (n) result.skips.push(`allowed ${preset.engine} noise (${n.reason}): ${c.slice(0, 80)}`); else result.problems.push(`pageerror ${c}`);
  }
  for (const c of failedRequests) result.problems.push(`requestfailed ${c}`);
  result.status = result.problems.length > 0 ? 'FAIL' : result.skips.length > 0 ? 'PASS-with-skips' : 'PASS';
  await ctx.close();
  return result;
};

const renderMd = (report) => {
  const L = ['# Fitness emulation harness report', '', `Run ${report.stamp}. URL ${report.url}. ${report.counts.pass} pass, ${report.counts.skips} with skips, ${report.counts.fail} fail of ${report.results.length}.`, '', '| Preset | Scenario | Status | CLS | Steps | Notes |', '|---|---|---|---|---|---|'];
  for (const r of report.results) L.push(`| ${r.preset} | ${r.scenario} | ${r.status} | ${r.cls.toFixed(3)} | ${r.steps.length} | ${[...r.problems, ...r.skips.map((s) => `SKIP ${s}`)].join('; ').replace(/\|/g, '/').slice(0, 300)} |`);
  L.push('', 'A SKIP means the runner could not perform a step: that part was NOT checked. Nothing here was checked on a real phone.');
  return L.join('\n');
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (!Number.isFinite(args.cpuThrottle) || args.cpuThrottle < 1) throw new Error('--cpu-throttle needs a number >= 1');
  cpuThrottle = args.cpuThrottle;
  const all = resolveScenarios();
  if (args.list) { for (const s of all) console.log(`${s.id}\t${s.route}`); return; }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = ensureDir(resolve(args.out ?? join(ROOT, 'tmp', 'emulation', stamp)));
  const presetIds = args.preset === 'all' ? PRESETS.map((p) => p.id) : args.preset === 'default' ? DEFAULT_PRESET_IDS : args.preset.split(',');
  const presets = presetIds.map((id) => findPreset(id) ?? (() => { throw new Error(`Unknown preset ${id}. Known: ${PRESETS.map((p) => p.id).join(', ')}`); })());
  const picked = args.scenario === 'all' ? all : args.scenario.split(',').map((id) => all.find((s) => s.id === id || s.id === `signed-in:${id}` || s.id === `auth:${id}` || s.id === `dev:${id}`) ?? (() => { throw new Error(`Unknown scenario ${id}`); })());
  const missing = PRESET_CATEGORIES.filter((c) => !new Set(presets.map((p) => p.category)).has(c));
  const server = args.url ? null : await startDevServer();
  const baseUrl = args.url ?? server.url;
  try {
    // Warm every route once so the first browser hit is not a cold Next compile (a slow compile is not an app fault).
    for (const s of picked) await fetch(`${baseUrl}${s.route}`, { signal: AbortSignal.timeout(90000) }).catch(() => undefined);
    const results = [];
    for (const engine of ['chromium', 'webkit']) {
      const group = presets.filter((p) => p.engine === engine);
      if (group.length === 0) continue;
      let browser;
      try { browser = await browserFor[engine].launch({ headless: true }); } catch (e) {
        for (const p of group) for (const s of picked) results.push({ preset: p.id, category: p.category, engine, scenario: s.id, steps: [], problems: [`engine ${engine} not launchable: ${String(e.message).split('\n')[0]}`], skips: [], cls: 0, status: 'FAIL' });
        continue;
      }
      // Browser warm-up (unrecorded): the first real browser hit on a route makes the dev server compile its client chunks,
      // and a cold CSS/font arrival can shift layout (CI measured 0.101 on the first measured case). Warm once per engine.
      { const wctx = await browser.newContext(); const wpage = await wctx.newPage();
        for (const s of picked) await wpage.goto(`${baseUrl}${s.route}`, { waitUntil: 'load', timeout: 60000 }).catch(() => undefined);
        await wctx.close(); }
      for (const p of group) for (const s of picked) {
        let r = await runCase(browser, p, s, baseUrl, outDir, args.shots);
        // One retry, only when the failure is the host running out of sockets (Windows ERR_NO_BUFFER_SPACE under a dev
        // server that serves hundreds of chunks), never for an app problem. A retried case says so in its skips.
        if (r.status === 'FAIL' && r.problems.some((x) => HOST_FLAKE.test(x))) {
          r = await runCase(browser, p, s, baseUrl, outDir, args.shots);
          r.skips.push('retried once after a host socket-exhaustion error (ERR_NO_BUFFER_SPACE)');
          if (r.status === 'PASS') r.status = 'PASS-with-skips';
        }
        console.log(`${r.status.padEnd(15)} ${p.id} / ${s.id}${r.problems.length ? `  ${r.problems[0]}` : ''}`);
        results.push(r);
      }
      await browser.close();
    }
    const counts = { pass: results.filter((r) => r.status === 'PASS').length, skips: results.filter((r) => r.status === 'PASS-with-skips').length, fail: results.filter((r) => r.status === 'FAIL').length };
    const report = { stamp, url: baseUrl, categoriesNotCovered: missing, counts, results };
    writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
    writeFileSync(join(outDir, 'report.md'), renderMd(report));
    console.log(`\nreport: ${join(outDir, 'report.md')}\n${counts.pass} pass, ${counts.skips} pass-with-skips, ${counts.fail} fail${missing.length ? `; categories not covered by this run: ${missing.join(', ')}` : ''}`);
    const rc = writeRunReceipt({ root: ROOT, results, presets, outDir, shots: args.shots });
    console.log(rc.receipt ? `receipt: ${rc.outPath} (exitStatus ${rc.receipt.exitStatus})` : `receipt NOT written: ${rc.skipped}`);
    process.exitCode = counts.fail > 0 || (rc.receipt?.exitStatus ?? 0) !== 0 ? 1 : 0;
  } finally {
    server?.stop();
  }
};

main().catch((e) => { console.error(e.stack ?? e); process.exit(2); });

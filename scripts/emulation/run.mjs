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
const WARNING_ALLOW = [/^\[boot\.auth\]/, /was detected as the Largest Contentful Paint/];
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

/** Extra drive steps. Each returns { shots: [label...], skip?: reason }. */
const pressFlip = async (panel) => { const button = panel.locator('button').first(); try { await button.click({ timeout: 4000 }); } catch { await button.dispatchEvent('click'); } };

const DRIVE_STEPS = {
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
  }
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
      try { out = await step({ page, preset }); } catch (e) { result.problems.push(`step ${stepId} failed: ${String(e.message).split('\n')[0]}`); break; }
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

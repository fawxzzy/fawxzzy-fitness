import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { findEngineNoise } from './engine-noise.mjs';
import { findMock, isAllowedUrl } from './network-guard.mjs';
import { DEFAULT_PRESET_IDS, PRESET_CATEGORIES, PRESETS, findPreset } from './presets.mjs';
import { CLS_BUDGET, MANIFEST, writeRunReceipt } from './run-receipt.mjs';
import { SCENARIO_PLAN, resolveScenarios } from './scenarios.mjs';
import { VISUAL_FITNESS_STATE_REGISTRY } from '../qa/visual-fitness-state-registry.mjs';

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');

test('presets cover every emulation category and WebKit presets use the webkit engine', () => {
  for (const category of PRESET_CATEGORIES) assert.ok(PRESETS.some((p) => p.category === category), `no preset for ${category}`);
  for (const p of PRESETS.filter((x) => x.category === 'safari-webkit')) assert.equal(p.engine, 'webkit', p.id);
  for (const p of PRESETS.filter((x) => x.category === 'standalone')) assert.equal(p.standalone, true, p.id);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length, 'preset ids are unique');
});

test('the default preset set covers all seven categories and the light-OS check', () => {
  const rows = DEFAULT_PRESET_IDS.map((id) => findPreset(id));
  assert.ok(rows.every(Boolean), 'every default id exists');
  assert.deepEqual([...new Set(rows.map((p) => p.category))].sort(), [...PRESET_CATEGORIES].sort());
  assert.ok(rows.some((p) => p.colorScheme === 'light'), 'one preset reports a light OS scheme');
});

test('every planned scenario resolves to a /dev fixture route in the visual state registry', () => {
  const resolved = resolveScenarios();
  assert.equal(resolved.length, SCENARIO_PLAN.length);
  for (const s of resolved.filter((x) => !x.browserOnly)) assert.match(s.route, /^\/dev\//, s.id);
  assert.ok(resolved.every((s) => s.assertions.length > 0), 'each scenario asserts something rendered');
});

test('a planned id missing from the registry throws instead of drifting silently', () => {
  assert.throws(() => resolveScenarios(VISUAL_FITNESS_STATE_REGISTRY, [{ id: 'signed-in:does-not-exist', drive: [] }]), /not in scripts\/qa/);
  assert.throws(() => resolveScenarios([{ id: 'x', requestedRoute: '/today' }], [{ id: 'x', drive: [] }]), /not a \/dev fixture route/);
});

test('a direct /dev plan entry (the body map gallery) resolves without a registry state, and only on /dev', () => {
  const resolved = resolveScenarios();
  const gallery = resolved.find((s) => s.id === 'dev:body-map');
  assert.ok(gallery, 'dev:body-map is planned');
  assert.equal(gallery.route, '/dev/body-map');
  assert.ok(gallery.assertions.some((a) => a.kind === 'selector' && a.value === '[data-body-map-gallery]'));
  assert.throws(() => resolveScenarios(VISUAL_FITNESS_STATE_REGISTRY, [{ id: 'dev:x', route: '/today', assertions: [{ kind: 'selector', value: 'main' }], drive: [] }]), /not a [/]dev fixture route/);
  assert.throws(() => resolveScenarios(VISUAL_FITNESS_STATE_REGISTRY, [{ id: 'dev:x', route: '/dev/x', assertions: [], drive: [] }]), /must assert something/);
});

test('every drive step named in the plan is implemented by run.mjs', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
  for (const step of new Set(SCENARIO_PLAN.flatMap((entry) => entry.drive))) {
    assert.ok(source.includes(`'${step}': async`) || source.includes(`DRIVE_STEPS['${step}'] = async`), `drive step ${step} has an implementation in run.mjs`);
  }
});

test('the network guard allows only the dev origin and inline URLs', () => {
  const origin = 'http://127.0.0.1:3000';
  assert.equal(isAllowedUrl('http://127.0.0.1:3000/dev/mobile-regression?scenario=x', origin), true);
  assert.equal(isAllowedUrl('data:image/png;base64,AAAA', origin), true);
  assert.equal(isAllowedUrl('https://bxtcuhkotumitoqtrcej.supabase.co/rest/v1/profiles', origin), false);
  assert.equal(isAllowedUrl('http://127.0.0.1:9/auth/v1/token', origin), false);
  assert.equal(isAllowedUrl('http://localhost:3000/', origin), false, 'a different host name is a different origin');
});

const withTempRepo = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitness-emulation-'));
  try {
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.copyFileSync(path.join(repoRoot, MANIFEST), path.join(dir, MANIFEST));
    for (const rel of ['src/lib/dev-page-guard-runtime.test.ts', 'scripts/qa/visual-fitness-state-registry.mjs', 'scripts/emulation/network-guard.mjs', 'scripts/emulation/run.mjs']) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), '// stub\n');
    }
    fs.mkdirSync(path.join(dir, 'tmp/emulation/run1/iphone-15'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp/emulation/run1/iphone-15/a.png'), 'png-bytes');
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

const passingResults = () =>
  PRESETS.map((p) => ({ preset: p.id, scenario: 'signed-in:today-default', status: 'PASS', problems: [], cls: 0.01, steps: [{ file: 'iphone-15/a.png' }] }));

test('writeRunReceipt writes an honest emulation-receipt.v1 for a green run', () => {
  withTempRepo((dir) => {
    const out = writeRunReceipt({ root: dir, results: passingResults(), presets: PRESETS, outDir: path.join(dir, 'tmp/emulation/run1'), shots: true, appSha: 'a'.repeat(40), now: '2026-12-29T00:00:00.000Z' });
    assert.equal(out.skipped, undefined, out.skipped);
    assert.equal(out.receipt.schema, 'emulation-receipt.v1');
    assert.equal(out.receipt.exitStatus, 0);
    assert.equal(out.receipt.cls.budget, CLS_BUDGET);
    assert.equal(out.receipt.consoleErrors, 0);
    assert.ok(fs.existsSync(out.outPath));
  });
});

test('a red run is recorded red: failing device, console errors and CLS over budget all reach the receipt', () => {
  withTempRepo((dir) => {
    const results = passingResults();
    results[0] = { ...results[0], status: 'FAIL', cls: CLS_BUDGET + 0.2, problems: ['console error: boom', 'pageerror x'] };
    const out = writeRunReceipt({ root: dir, results, presets: PRESETS, outDir: path.join(dir, 'tmp/emulation/run1'), shots: true, appSha: 'b'.repeat(40) });
    assert.equal(out.skipped, undefined, out.skipped);
    assert.equal(out.receipt.consoleErrors, 2);
    assert.ok(out.receipt.cls.value > CLS_BUDGET);
    assert.notEqual(out.receipt.exitStatus, 0);
    assert.equal(out.receipt.devices.find((d) => d.name === results[0].preset).passed, false);
  });
});

test('no screenshots means no receipt (verify then says receipt-missing, never a hollow pass)', () => {
  withTempRepo((dir) => {
    const out = writeRunReceipt({ root: dir, results: passingResults(), presets: PRESETS, outDir: path.join(dir, 'tmp/emulation/run1'), shots: false });
    assert.match(out.skipped, /no screenshots/);
    assert.ok(!fs.existsSync(path.join(dir, '.playbook/emulation-receipt.json')));
  });
});

// Root cause the harness found on its first run (settings-default / data-export / units scenarios rendered the error
// boundary): DevMobileRegressionRoute is a SERVER component, and an inline function prop crossing into a client component
// makes React throw "Functions cannot be passed directly to Client Components". Same class, same file: keep it free of them.
test('the server-rendered mobile-regression fixture route passes no inline function props', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'src/app/dev/mobile-regression/DevMobileRegressionRoute.tsx'), 'utf8');
  assert.ok(!/^\s*["']use client["']/.test(source), 'this guard assumes a server component');
  const inline = source.split('\n').filter((line) => /=\{\s*(async\s*)?(\([^)]*\)|[A-Za-z_]\w*)\s*=>/.test(line) || /=\{\s*async\s*\(/.test(line));
  assert.deepEqual(inline, [], 'inline function props in a server component throw at render time');
});

test('network guard mocks the anonymous session keepalive on the dev origin only', () => {
  const origin = 'http://127.0.0.1:3000';
  const mock = findMock('GET', `${origin}/auth/session-keepalive`, origin);
  assert.equal(mock?.body.authState, 'anonymous');
  assert.equal(findMock('GET', 'https://evil.example/auth/session-keepalive', origin), null);
  assert.equal(findMock('POST', `${origin}/auth/session-keepalive`, origin), null);
  assert.equal(findMock('GET', `${origin}/today`, origin), null);
});

test('engine noise allow-list is narrow: a generic [boot.auth] error on webkit is NOT allowed', () => {
  assert.equal(findEngineNoise('webkit', 'console', '[boot.auth] stage=session-keepalive-failed errorMessage=Load failed', false), undefined);
  assert.equal(findEngineNoise('webkit', 'console', '[boot.auth] anything', false), undefined);
  assert.equal(findEngineNoise('chromium', 'pageerror', 'Fetch API cannot load http://x/auth/session-keepalive due to access control checks.', false), undefined);
  assert.equal(findEngineNoise('webkit', 'pageerror', 'Fetch API cannot load http://x/auth/session-keepalive due to access control checks.', true), undefined);
  assert.ok(findEngineNoise('webkit', 'pageerror', 'Fetch API cannot load http://x/auth/session-keepalive due to access control checks.', false));
});

test('drive steps never use a bare detached wait (animated surfaces close slowly on WebKit CI: use waitGone)', () => {
  const source = fs.readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
  const bare = source.split(/\r?\n/).map((line, index) => ({ line, n: index + 1 })).filter(({ line }) => /state:\s*'detached'/.test(line) && !line.trim().startsWith('//'));
  assert.deepEqual(bare.map((x) => x.n), [], 'use waitGone(page, selector, ms) instead of waitForSelector state detached');
});

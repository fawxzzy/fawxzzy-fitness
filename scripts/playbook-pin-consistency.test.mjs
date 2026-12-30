// The Playbook release pin lives in two files that must agree:
//   scripts/playbook-runtime.mjs  DEFAULT_PLAYBOOK_VERSION + DEFAULT_OFFICIAL_FALLBACK_SHA256 (the URL is derived from the version)
//   .github/workflows/ci.yml      env PLAYBOOK_OFFICIAL_FALLBACK_SPEC + PLAYBOOK_OFFICIAL_FALLBACK_SHA256
// A pin changed in only one of them makes local verify and CI validate different Playbook builds.
// This test holds no pin literal, so a re-pin never edits it. PLAYBOOK_PIN_ROOT points it at another checkout (mutation proof on a scratch copy).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.env.PLAYBOOK_PIN_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await import(pathToFileURL(path.join(root, 'scripts', 'playbook-runtime.mjs')).href);
const workflow = readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8');

// Every `NAME: value` env line in ci.yml (any job); the pin must be present at least once and every copy must agree.
const ciValues = (name) => [...workflow.matchAll(new RegExp(`^\\s+${name}:\\s*(\\S+)\\s*$`, 'gm'))].map((m) => m[1]);

function assertAllEqual(name, expected, source) {
  const found = ciValues(name);
  assert.ok(found.length > 0, `ci.yml has no ${name} env line (scripts/playbook-runtime.mjs ${source} = ${expected})`);
  for (const value of found) {
    assert.equal(value, expected, `ci.yml ${name} = ${value} but scripts/playbook-runtime.mjs ${source} = ${expected}`);
  }
}

test('ci.yml fallback URL equals the URL derived from the runtime script version', () => {
  assertAllEqual('PLAYBOOK_OFFICIAL_FALLBACK_SPEC', runtime.DEFAULT_OFFICIAL_FALLBACK_SPEC, `DEFAULT_PLAYBOOK_VERSION (${runtime.DEFAULT_PLAYBOOK_VERSION})`);
});

test('ci.yml fallback URL carries the runtime script version in both the tag and the file name', () => {
  const version = runtime.DEFAULT_PLAYBOOK_VERSION;
  for (const url of ciValues('PLAYBOOK_OFFICIAL_FALLBACK_SPEC')) {
    const [, tagVersion, fileVersion] = url.match(/\/download\/v([^/]+)\/playbook-cli-(.+)\.tgz$/) ?? [];
    assert.equal(tagVersion, version, `ci.yml URL tag version = ${tagVersion} but scripts/playbook-runtime.mjs DEFAULT_PLAYBOOK_VERSION = ${version}`);
    assert.equal(fileVersion, version, `ci.yml URL file version = ${fileVersion} but scripts/playbook-runtime.mjs DEFAULT_PLAYBOOK_VERSION = ${version}`);
  }
});

test('ci.yml fallback sha256 equals the runtime script DEFAULT_OFFICIAL_FALLBACK_SHA256', () => {
  assert.match(runtime.DEFAULT_OFFICIAL_FALLBACK_SHA256, /^[0-9a-f]{64}$/);
  assertAllEqual('PLAYBOOK_OFFICIAL_FALLBACK_SHA256', runtime.DEFAULT_OFFICIAL_FALLBACK_SHA256, 'DEFAULT_OFFICIAL_FALLBACK_SHA256');
});

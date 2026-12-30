// The Playbook release pin lives in the vendored runtime and in every workflow that installs or runs it; they must agree.
//   runtime    DEFAULT_PLAYBOOK_VERSION + DEFAULT_OFFICIAL_FALLBACK_SHA256 (the URL is derived from the version)
//   workflows  env PLAYBOOK_OFFICIAL_FALLBACK_SPEC + PLAYBOOK_OFFICIAL_FALLBACK_SHA256, in every workflow file that carries them
// A pin changed in only one place makes local verify and CI validate different Playbook builds.
// This test holds no pin literal, so a re-pin never edits it. PLAYBOOK_PIN_ROOT points it at another checkout (mutation proof on a scratch copy).
// COPIERS: per repo, change only the two paths below (Mazer's workflow is .github/workflows/verify.yml, found by the same scan).
const RUNTIME_PATH = 'scripts/playbook-runtime.mjs';
const WORKFLOW_DIR = '.github/workflows';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.env.PLAYBOOK_PIN_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = await import(pathToFileURL(path.join(root, RUNTIME_PATH)).href);

// Every workflow file that carries a pin env line or mentions the runtime script.
const workflows = readdirSync(path.join(root, WORKFLOW_DIR))
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({ name: `${WORKFLOW_DIR}/${name}`, text: readFileSync(path.join(root, WORKFLOW_DIR, name), 'utf8') }))
  .filter(({ text }) => /PLAYBOOK_OFFICIAL_FALLBACK_(SPEC|SHA256)|playbook-runtime\.mjs/.test(text));

// Every `NAME: value` env line across the kept workflow files, with the file it came from.
const pinLines = (envName) =>
  workflows.flatMap(({ name, text }) =>
    [...text.matchAll(new RegExp(`^\\s+${envName}:\\s*(\\S+)\\s*$`, 'gm'))].map((m) => ({ file: name, value: m[1] }))
  );

function assertAllEqual(envName, expected, source) {
  const lines = pinLines(envName);
  assert.ok(lines.length > 0, `no workflow under ${WORKFLOW_DIR} carries ${envName} (${RUNTIME_PATH} ${source} = ${expected}); the pin check would pass vacuously`);
  for (const { file, value } of lines) {
    assert.equal(value, expected, `${file} ${envName} = ${value} but ${RUNTIME_PATH} ${source} = ${expected}`);
  }
}

test('every workflow fallback URL equals the URL derived from the runtime version', () => {
  assertAllEqual('PLAYBOOK_OFFICIAL_FALLBACK_SPEC', runtime.DEFAULT_OFFICIAL_FALLBACK_SPEC, `DEFAULT_PLAYBOOK_VERSION (${runtime.DEFAULT_PLAYBOOK_VERSION})`);
});

test('every workflow fallback URL carries the runtime version in both the tag and the file name', () => {
  const version = runtime.DEFAULT_PLAYBOOK_VERSION;
  for (const { file, value } of pinLines('PLAYBOOK_OFFICIAL_FALLBACK_SPEC')) {
    const [, tagVersion, fileVersion] = value.match(/\/download\/v([^/]+)\/playbook-cli-(.+)\.tgz$/) ?? [];
    assert.equal(tagVersion, version, `${file} URL tag version = ${tagVersion} but ${RUNTIME_PATH} DEFAULT_PLAYBOOK_VERSION = ${version}`);
    assert.equal(fileVersion, version, `${file} URL file version = ${fileVersion} but ${RUNTIME_PATH} DEFAULT_PLAYBOOK_VERSION = ${version}`);
  }
});

test('every workflow fallback sha256 equals the runtime DEFAULT_OFFICIAL_FALLBACK_SHA256', () => {
  assert.match(runtime.DEFAULT_OFFICIAL_FALLBACK_SHA256, /^[0-9a-f]{64}$/);
  assertAllEqual('PLAYBOOK_OFFICIAL_FALLBACK_SHA256', runtime.DEFAULT_OFFICIAL_FALLBACK_SHA256, 'DEFAULT_OFFICIAL_FALLBACK_SHA256');
});

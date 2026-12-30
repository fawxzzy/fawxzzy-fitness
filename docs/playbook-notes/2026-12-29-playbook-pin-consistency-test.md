## 2026-12-29 - Playbook pin-consistency test

- WHAT changed:
  - New `scripts/playbook-pin-consistency.test.mjs` reads the Playbook version, release URL and sha256 from `scripts/playbook-runtime.mjs` (DEFAULT_PLAYBOOK_VERSION, the URL derived from it, DEFAULT_OFFICIAL_FALLBACK_SHA256) and from `.github/workflows/ci.yml` (env PLAYBOOK_OFFICIAL_FALLBACK_SPEC and _SHA256) and fails, naming both values, when they differ.
  - `scripts/playbook-runtime.test.mjs` no longer hardcodes the pin: it asserts the package spec and URL are derived from the version and the sha is 64 hex. Its CI-vs-runtime test moved into the new file. `npm run test:playbook-runtime` runs both.
- WHY it changed: the weekly digest named the failure: a pin changed in only one of the runtime script and the CI workflow makes local verify and CI validate different Playbook builds. The test also had the pin as a third place to edit on every re-pin.
- Rule: A value that must agree across two files gets one test that reads both and holds no literal of its own.
- Failure Mode: a re-pin edits the runtime script and misses ci.yml (or the reverse); the clean-environment job then installs a different build than local verify.
- Evidence: mutation proof on a scratch copy (version, URL, runtime sha256, ci.yml sha256 each red with both values, green after restore); the same two test files stay green with a simulated 0.91.0 re-pin applied to the two pin files only.
- Status: source only. No `src/**` change.

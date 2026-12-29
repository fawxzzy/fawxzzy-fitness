# 2026-12-29 - Pin Playbook 0.90.0

- WHAT changed:
  - The pinned Playbook CLI moved to 0.90.0 (SHA-256 `662ff2db7a7214e9b4642a7a7759cbe0cf841515ba9111358dc28c9b38782100`, hashed from the downloaded release asset (1582102 bytes) and equal to the digest GitHub reports) in `scripts/playbook-runtime.mjs`, `scripts/playbook-runtime.test.mjs`, `.github/workflows/ci.yml`.
- WHY it changed: Zac approved the 0.90.0 release and its re-pins (2026-12-29). Playbook 0.90 adds opt-in rules; none are enabled here by this change.
- Rule: A re-pin changes the version, the tarball URL and the SHA-256 together, in every file that carries them, with the hash read from the release asset (never typed).
- Pattern: Before a release that adds rules, run verify on the new pin and report new findings instead of suppressing them.
- Failure Mode: A pin changed in only one of the runtime script, its test and the CI workflow makes local verify and CI validate different Playbook builds.
- Decision: pin 0.90.0 only; tooling pin, no app behaviour change, no deploy needed for the pin.
- Evidence: this pull request's Playbook verify job and local `npm run verify` on the pinned v0.90.0 build.
- Status: source only.

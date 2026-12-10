# 2026-12-09 - Pin Playbook 0.81.0

- WHAT changed: the pinned Playbook CLI moved from 0.79.0 to 0.81.0 (version, GitHub release fallback tarball URL and its SHA-256 `ee0f68c534bc0526cd64061624112ae860fcc7b9c677d9ebc61f6d3b31e6b0c0`) in `scripts/playbook-runtime.mjs`, its test and the `ci.yml` fallback env.
- WHY it changed: Playbook v0.81.0 was released on 2026-12-09 (tag on `f8600d42`). There is no v0.80.0 release (0.80.0 was source-only). Since 0.79.0, an unregistered id in `verify.policy.rules` and a non-object config section are `config.invalid`, exclude globs are normalised, release governance fails closed on managed changelog markers, and `memory candidates` hides promoted candidates by default.
- Rule: the version and the fallback SHA-256 always move together; the hash is read from the downloaded release asset, never typed from memory.
- Pattern: a pin bump touches exactly the runtime script, its pinned-value test, the CI fallback env and one note; lock files and old notes keep their history.
- Failure Mode: bumping the version without the hash (or the reverse) makes the clean-environment install fail the hash check.
- Decision: no `playbook.config.json` change; it lists only `requireNotesOnChanges` and `migrationsAppendOnly` (no `verify.policy`), with globs already in normalised form.
- Evidence: this pull request's Playbook verify job and local `npm run verify`.
- Status: source only; tooling pin, no app behavior change, no deploy needed.

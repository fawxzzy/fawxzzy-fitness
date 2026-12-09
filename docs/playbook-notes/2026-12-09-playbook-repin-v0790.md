# 2026-12-09 - Pin Playbook 0.79.0

- WHAT changed: the pinned Playbook CLI moved from 0.76.0 to 0.79.0 (version, GitHub release fallback tarball URL and its SHA-256 `4d3175c62550c6e4a2b16512fc3a924faf559a08e3bcb20416ea5272f9587c92`) in `scripts/playbook-runtime.mjs`, its test and the `ci.yml` fallback env.
- WHY it changed: Playbook v0.79.0 was released on 2026-12-09 (tag on `7e267bfc`). An unknown or out-of-phase `--rule` id now fails, a wrong-type rule or policy config fails with `config.invalid`, globs with a leading `/`, `./` or `\` are normalised, and a CRLF-only changelog change no longer counts as updated. `playbook memory replay` and `playbook memory status` are new.
- Rule: the version and the fallback SHA-256 always move together; the hash is read from the downloaded release asset, never typed from memory.
- Pattern: a pin bump touches exactly the runtime script, its pinned-value test and the CI fallback env; lock files and old notes keep their history.
- Failure Mode: bumping the version without the hash (or the reverse) makes the clean-environment install fail the hash check.
- Decision: no `playbook.config.json` change; the existing `requireNotesOnChanges` and `migrationsAppendOnly` globs are already in the normalised form.
- Evidence: this pull request's Playbook verify job and local `npm run verify`.
- Status: source only; tooling pin, no app behavior change, no deploy needed.

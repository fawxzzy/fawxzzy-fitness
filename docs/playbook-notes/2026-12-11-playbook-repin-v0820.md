# 2026-12-11 - Pin Playbook 0.82.0

- WHAT changed: the pinned Playbook CLI moved from 0.81.0 to 0.82.0 (version, GitHub release fallback tarball URL and its SHA-256 `57b5afe6fa87a1ad5e132644ea61b38c53c976de33485afa5e4e86800fa060df`) in `scripts/playbook-runtime.mjs`, its test and the `ci.yml` fallback env.
- WHY it changed: Playbook v0.82.0 was released on 2026-12-11 (tag on `9eca8e8f`, PR #87). Since 0.81.0, `--out` is honoured per command or rejected (exit 1) for commands and subcommands that write no artifact (`session show|pin|resume|clear|cleanup`, `changelog validate|append`, `learn doctrine`, `commit`, and commands outside the CLI's `--out` list), `--out` files are an artifact envelope, value options before a subcommand are read, and `verify --policy` warns `verify.policy.rules.no-hook`.
- Rule: the version and the fallback SHA-256 always move together; the hash is read from the downloaded release asset, never typed from memory.
- Pattern: before a release that rejects a flag, search every consumer script and workflow for callers of that flag; here `package.json` and `ci.yml` pass no `--out` and no `--policy`.
- Failure Mode: a CI step that still passes a newly rejected flag fails only after the re-pin merges, because local verify runs the pinned build.
- Decision: no `playbook.config.json` change. The local v0.82.0 build ran `verify`, `ai-context`, `ai-contract`, `context`, `index`, `plan` and `pilot` on this tree before the tag: all exit 0.
- Evidence: this pull request's Playbook verify job and local `npm run verify`.
- Status: source only; tooling pin, no app behavior change, no deploy needed.

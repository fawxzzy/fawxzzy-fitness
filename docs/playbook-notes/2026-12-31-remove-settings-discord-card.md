# 2026-12-31 - Remove the Settings Discord card (v6 PR 3)

- WHAT changed: Settings no longer has a "Discord Connector" section. `DiscordAccessSettings.tsx` (only used by that card) and its DOM test `tests/dom/settings-discord.dom.test.tsx` are deleted; the `discord` section key is gone from `SETTINGS_SECTION_ORDER`, `SettingsSectionKey`, the settings page resolver, the `/dev/settings-cards` fixture, the offline notice copy and the contract tests. `?section=discord` now opens the section list like any unknown key.
- WHY it changed: Zac's "build version 6 ship it" (handoff section 3.10): the community/verification card is not part of v6 Settings.
- Not changed: `src/lib/discord*`, `src/app/api/discord/*` (including `verification-token`, now without a Settings caller), `discord_*` tables, migrations. DiscordOS and other services keep using them.
- Rule: removing a user-facing card removes its section key, deep-link, fixture entry and tests in the same PR; the backend it called stays until its owner retires it.
- Failure Mode: leaving the key in the section union or page resolver keeps a dead deep link that renders an empty panel.
- Regression: `SettingsSections.contract.test.ts` asserts the Settings sources contain no "discord" and the component file does not exist.
- Status: source only; emulation, not a phone.

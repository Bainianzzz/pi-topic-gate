# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Dim `gating...` indicator below the input box while a gate check is in flight (hidden once all checks finish).
- README (English and Chinese): copy-paste prompt for asking the agent to change `topicGate.model` in settings without hand-editing JSON.
- `topicGate.model` setting to choose the gate model: `provider/model-id` or a bare `model-id` (matched across providers, preferring one with working auth). Defaults to the current session model; unknown models or missing auth fall back to it.

### Changed

- Parking an unrelated message is silent: no warning toast and no `⏸ parked` transcript marker; the pending area (status bar `⏸ pending N` and widget) is the only indication.
- Topic is anchored to the session's first user message: every later message (idle and mid-run) is compared against that anchor, and accepted idle messages no longer replace the topic.

## [0.1.2] - 2026-12-01

### Changed

- Gate every user message once a topic exists, not just mid-run injections — idle input now passes the relevance check too.
- An accepted idle message becomes the next round's topic.

### Fixed

- Restore the topic from the current session branch on `session_start` and `session_tree`, so resumed and branched sessions keep a comparison baseline.

## [0.1.1] - 2026-12-01

### Changed

- Renamed the npm package to `@bainianzzz/pi-topic-gate` and prepared it for public npm publish.
- Renamed `extension/` to `extensions/` and dropped the `pi` manifest in favor of auto-discovery.
- Gate verdicts are constrained to `RELATED` / `UNRELATED` with a 128-token output cap.
- Main README switched to English; added a Chinese version (`README.zh-CN.md`) and npm badges.

## [0.1.0] - 2026-11-30

### Added

- Initial release: topic-relevance gate for mid-run messages; unrelated messages are parked in a pending area instead of entering the conversation.
- Pending area rendered next to the normal queue (Steering/Follow-up) in the same style, with stable numbering and clickable entries in fullscreen mode.
- `/pending` and `/pending n` to handle parked messages (send in a new session / discard); `/pending new n` sends directly, `/pending delete n` discards.
- `topicGate.enabled` setting in `settings.json` (default: enabled).
- Persistence of parked records, rebuilt after restart, `/resume`, and branch switches.
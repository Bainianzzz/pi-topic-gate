# AGENTS.md

## Changelog 维护（Keep a Changelog 格式，条目用英文）

- 实现完一个功能/修复：在 `CHANGELOG.md` 的 `[Unreleased]` 下按分类（Added / Changed / Fixed / Removed）写入对应条目，描述行为变化。完成标准：本次每处行为改动都有对应条目。
- 修改 `package.json` 版本号：把 `[Unreleased]` 的全部条目移到新标题 `## [x.y.z] - YYYY-MM-DD`（当天日期）下，保留空的 `[Unreleased]` 段。完成标准：changelog 最新版本号与 `package.json` 一致。
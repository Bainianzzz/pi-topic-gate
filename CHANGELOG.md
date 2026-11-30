# Changelog

## [0.1.0] - 2026-11-30

- 初始版本：运行中插话的主题相关性门禁，无关消息挂起到 pending 区。
- `/pending` 处理挂起消息：新会话发送 / 丢弃；`/pending delete n` 丢弃，`/pending new n` 直接发送。
- 挂起消息稳定数字编号，点击条目直接在新会话中发送。
- 设置项 `topicGate.enabled`（settings.json，默认开启）。
- 挂起记录持久化，支持重启、resume、切分支重建。

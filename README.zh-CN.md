# pi-topic-gate

[![npm version](https://img.shields.io/npm/v/@bainianzzz/pi-topic-gate)](https://www.npmjs.com/package/@bainianzzz/pi-topic-gate) [![npm monthly downloads](https://img.shields.io/npm/dm/@bainianzzz/pi-topic-gate)](https://www.npmjs.com/package/@bainianzzz/pi-topic-gate)

[English](README.md) | 简体中文

Pi 会话主题门禁插件。模型回答过程中插入的消息先经过门禁：用当前模型判断它与本轮主题是否相关，无关的消息不会进入本轮对话，而是挂起到 pending 区，本轮结束后可在新会话中发送。

## 功能

- **主题识别**：本轮第一条用户消息（空闲时发出的那条）作为会话主题。
- **门禁判定**：运行中按 `Enter`（转向）/ `Alt+Enter`（追加）插入的消息，用当前模型做一次相关性判断（关思考、128 token 上限，不阻塞模型运行）。
  - 相关 → 正常入队。
  - 无关 → 不入队，模型答完也不会看到它。
- **挂起提示**：pending 列表渲染在正常排队区（Steering/Follow-up）那块，同样式、分隔线隔开；另有会话流内 `⏸ 已挂起` 标记（不进模型上下文）、footer 状态和通知。
- **挂起处理**：每条挂起消息有稳定数字编号（删除后不重排）：
  - 点击 pending 条目（全屏模式）→ 直接在新会话中发送
  - `/pending` / `/pending n` → 两个选项：在新会话中发送 / 丢弃
  - `/pending delete n` → 丢弃编号 n
  - 新会话发送时，其余挂起消息自动跟随到新会话
- **持久化**：挂起记录写入 session，重启、`/resume`、`/tree` 切分支后自动重建。
- **失败放行**：无可用模型、判定请求出错或被中止时放行消息，不阻塞用户。

## 安装

```bash
pi install git:github.com/Bainianzzz/pi-topic-gate
```

## 命令

| 命令 | 说明 |
|---|---|
| `/pending` | 选择挂起消息处理（新会话发送 / 丢弃） |
| `/pending n` | 处理编号 n 的挂起消息 |
| `/pending new n` | 直接在新会话中发送编号 n（widget 点击走这里） |
| `/pending delete n` | 丢弃编号 n 的挂起消息 |

## 设置

在 `~/.pi/agent/settings.json`（全局）或 `.pi/settings.json`（项目级，覆盖全局）中：

```json
{
  "topicGate": {
    "enabled": false
  }
}
```

默认 `true`（开启）。修改后 `/reload` 生效。

## 工作原理

1. `input` 事件里 `streamingBehavior` 为空（空闲）→ 记录为本轮主题。
2. `streamingBehavior` 为 `steer`/`followUp`（运行中插话）→ `ctx.modelRegistry.streamSimple` 调当前模型判定 RELATED / UNRELATED。
3. UNRELATED → `pi.appendEntry` 持久化 + `{ action: "handled" }` 拦截，消息不入队。
4. `/pending` 在命令上下文中 `waitForIdle` 后 `ctx.newSession` + `sendUserMessage` 发送；点击条目经 `/pending new n` 直接发送。

## 已知限制

- 鼠标点击 pending 条目仅全屏模式可用；普通模式用 `/pending`。
- 每次运行中插话多一次小模型调用（入队延迟增加，但不阻塞模型本身）。
- 频繁将被判断为与会话主题不相关的 pending 信息发至新对话，会增加无缓存输入。
- 主题取本轮第一条用户消息。不会根据会话内容不断修正主题。（两种方案都会导致一定程度的主题判断不准确，但经权衡后本人选择前者）
- 目前无法将 prompt 接回原有的与之相关的主题

## License

MIT

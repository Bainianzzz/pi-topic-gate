# pi-topic-gate

[![npm version](https://img.shields.io/npm/v/@bainianzzz/pi-topic-gate)](https://www.npmjs.com/package/@bainianzzz/pi-topic-gate) [![npm monthly downloads](https://img.shields.io/npm/dm/@bainianzzz/pi-topic-gate)](https://www.npmjs.com/package/@bainianzzz/pi-topic-gate)

[English](README.md) | 简体中文

Pi 会话主题门禁插件。建立主题后，每条用户消息都会先经过门禁：用门禁模型（可配置，默认当前模型）判断它与会话第一条用户消息（锚定主题）是否相关，无关的消息不会进入本轮对话，而是挂起到 pending 区，本轮结束后可在新会话中发送。全新会话的第一条消息用于建立主题，不参与判定。

## 功能

- **主题锚定**：全新会话的第一条用户消息成为整个会话的锚定主题；之后每条消息都与它比较，主题不随后续消息滚动。
- **门禁判定**：已有主题时，每条用户消息都会用门禁模型做一次相关性判断（关思考、128 token 上限，不阻塞模型运行），包括空闲消息和运行中按 `Enter`（转向）/ `Alt+Enter`（追加）插入的消息。
  - 相关 → 正常入队。
  - 无关 → 不入队，模型答完也不会看到它。
- **挂起提示**：pending 列表渲染在正常排队区（Steering/Follow-up）那块，同样式、分隔线隔开，另有 footer 状态。会话流内不显示标记、不弹通知，pending 区是唯一提示。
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
    "enabled": true,
    "model": "deepseek/deepseek-chat"
  }
}
```

- `enabled`：默认 `true`（开启）。
- `model`：门禁判定使用的模型，支持 `provider/model-id`（如 `deepseek/deepseek-chat`）或裸 `model-id`（在所有 provider 中匹配，优先有可用鉴权的）。省略时用当前会话模型；配置无效或无鉴权时回退当前模型。适合指定一个便宜快速的小模型做判定。

修改后 `/reload` 生效。

### 用提示词修改门禁模型

不想手改 JSON？复制下面的提示词，替换模型后直接贴给你的 pi 模型：

```text
把 pi-topic-gate 的门禁模型设置为 <model>。

编辑 ~/.pi/agent/settings.json（不存在则创建）：在现有 JSON 中合并 "topicGate" 对象，设置 "model": "<model>"，其余设置保持不变。不要动项目级 .pi/settings.json。改完后把最终的 topicGate 部分展示给我，并提醒我执行 /reload。
```

然后自己执行 `/reload` 生效。

## 工作原理

1. 还没有主题时（全新会话），第一条用户消息建立主题并放行。
2. 之后的每条用户消息 → `ctx.modelRegistry.streamSimple` 调门禁模型（`topicGate.model`，默认当前模型）判定 RELATED / UNRELATED，空闲消息和 `steer`/`followUp` 消息都包含在内。
3. RELATED → 正常放行，锚定主题保持不变。
4. UNRELATED → `pi.appendEntry` 持久化 + `{ action: "handled" }` 拦截，消息不入队。
5. `/pending` 在命令上下文中 `waitForIdle` 后 `ctx.newSession` + `sendUserMessage` 发送；点击条目经 `/pending new n` 直接发送。

## 已知限制

- 鼠标点击 pending 条目仅全屏模式可用；普通模式用 `/pending`。
- 每条参与判定的消息多一次小模型调用；空闲消息会等待判定后再发送。
- 全新会话的第一条消息没有可比较的主题，因此不判定。斜杠命令和扩展主动发送的消息不经过门禁。
- 频繁将被判断为与会话主题不相关的 pending 信息发至新对话，会增加无缓存输入。
- 主题取会话第一条用户消息。不会根据会话内容不断修正主题。（两种方案都会导致一定程度的主题判断不准确，但经权衡后本人选择前者）
- 目前无法将 prompt 接回原有的与之相关的主题

## License

MIT

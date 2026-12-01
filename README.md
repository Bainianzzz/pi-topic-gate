# pi-topic-gate

[![npm version](https://img.shields.io/npm/v/@bainianzzz/pi-topic-gate)](https://www.npmjs.com/package/@bainianzzz/pi-topic-gate) [![npm monthly downloads](https://img.shields.io/npm/dm/@bainianzzz/pi-topic-gate)](https://www.npmjs.com/package/@bainianzzz/pi-topic-gate)

English | [简体中文](README.zh-CN.md)

A topic gate for [Pi](https://pi.dev) sessions. Every user message with an existing topic passes through a gate first: a gate model (configurable, defaults to the current model) judges whether it relates to the session's first user message (the anchored topic). Unrelated messages never enter the conversation — they are parked in a pending area, and you can send them in a new session once the round finishes. The first message in a brand-new session establishes the topic without a check.

## Features

- **Topic anchoring**: the first user message in a brand-new session anchors the topic for the whole session. Every later message is compared against that anchor; it never rolls forward.
- **Gate check**: every user message is checked once an established topic exists, including idle messages and messages injected mid-run via `Enter` (steer) / `Alt+Enter` (follow-up). The check uses the gate model (reasoning off, 128-token cap; the running model is not blocked). While a check is in flight, a dim `gating...` line shows right below the input box.
  - Related → queued as usual.
  - Unrelated → never queued; the model won't see it even after finishing.
- **Park indicators**: the pending list renders right by the normal queue area (Steering/Follow-up) in the same style, separated by a divider, plus a footer status. Nothing is shown in the transcript and no notification pops up — the pending area is the only indication.
- **Pending handling**: every parked message gets a stable number (no renumbering after deletion):
  - Click a pending entry (fullscreen mode) → send it in a new session directly
  - `/pending` / `/pending n` → two options: send in a new session / discard
  - `/pending delete n` → discard number n
  - When sending in a new session, the remaining parked messages follow you there
- **Persistence**: parked records are written to the session and rebuilt after restart, `/resume`, and `/tree` branch switches.
- **Fail-open**: with no usable model, a failed request, or an aborted check, the message passes through — the gate never blocks you.

## Install

```bash
pi install git:github.com/Bainianzzz/pi-topic-gate
```

## Commands

| Command | Description |
|---|---|
| `/pending` | Pick a parked message to handle (send in new session / discard) |
| `/pending n` | Handle parked message number n |
| `/pending new n` | Send number n in a new session directly (widget clicks use this) |
| `/pending delete n` | Discard parked message number n |

## Settings

In `~/.pi/agent/settings.json` (global) or `.pi/settings.json` (project-level, overrides global):

```json
{
  "topicGate": {
    "enabled": true,
    "model": "deepseek/deepseek-chat"
  }
}
```

- `enabled`: defaults to `true`.
- `model`: the model used for gate checks. Accepts `provider/model-id` (e.g. `deepseek/deepseek-chat`) or a bare `model-id` (matched across all providers, preferring one with working auth). Omit it to use the current session model; an unknown model or one without auth also falls back to the current model. Handy for pointing the gate at a cheap, fast model.

Run `/reload` after changing settings.

### Change the gate model via a prompt

Don't want to edit JSON by hand? Copy this prompt, replace the model, and paste it to your pi agent:

```text
Edit ~/.pi/agent/settings.json (create it if missing): merge a "topicGate" object with "model": "<--- model ！--->" into the existing JSON, keeping all other settings unchanged. Do not touch the project-level .pi/settings.json. After editing, show me the resulting topicGate section and remind me to run /reload.
```

Then run `/reload` yourself to apply it.

## How it works

1. With no topic yet (a brand-new session), the first user message establishes it and passes through.
2. Every later user message → `ctx.modelRegistry.streamSimple` asks the gate model (`topicGate.model`, defaults to the current model) for RELATED / UNRELATED. This includes idle input and `steer`/`followUp` input.
3. RELATED → the message passes through; the anchored topic stays unchanged.
4. UNRELATED → persisted via `pi.appendEntry` and intercepted with `{ action: "handled" }`; the message never enters the queue.
5. `/pending` runs `waitForIdle` in command context, then `ctx.newSession` + `sendUserMessage`; clicking an entry sends directly via `/pending new n`.

## Known limitations

- Mouse clicks on pending entries only work in fullscreen mode; use `/pending` in regular mode.
- Every checked message adds one small model call; idle messages wait for this check before being sent.
- The first message in a brand-new session cannot be checked because there is no topic to compare against. Slash commands and extension-injected messages bypass the gate.
- Frequently sending parked messages judged unrelated into new sessions increases uncached input (prompt cache misses).
- The topic is the session's first user message and is never revised from the conversation content. (Both approaches suffer some topic-judgment inaccuracy; after weighing them, the author chose the former.)
- There is currently no way to route a parked prompt back into the original session it relates to.

## License

MIT

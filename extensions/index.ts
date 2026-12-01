/**
 * Topic Gate — 会话主题门禁
 *
 * 每条用户消息都先经过门禁（全新会话的第一条消息用于建立主题）：
 * 用门禁模型（可配置，默认当前模型）判断它是否与会话第一条用户消息（锚定主题）相关。
 * 判定期间输入框下方显示灰字 gating...。
 * - 相关：正常入队，不打断原有流程。
 * - 无关：不入队（模型答完也不会发出），挂起到 pending 区：
 *   排队区（Steering/Follow-up）下方同样式列表，分隔线隔开 + footer 状态。
 *   本轮结束后，点击 widget 条目（全屏模式）直接在新会话中发送该消息；
 *   /pending 选择后只有两个选项：新会话发送 / 丢弃。
 *
 * 命令：
 *   /pending           选择挂起消息处理（新会话发送 / 丢弃）
 *   /pending n         处理编号 n 的挂起消息
 *   /pending new n     直接在新会话中发送编号 n（widget 点击走这里）
 *   /pending delete n  丢弃编号 n 的挂起消息
 *
 * 设置（settings.json，全局或项目级，默认开启）：
 *   { "topicGate": { "enabled": false, "model": "provider/model-id" } }
 *   model 省略时用当前会话模型；配置无效或无鉴权时回退当前模型。
 *
 * 判定失败（无模型、请求出错、被中止）时放行消息，不阻塞用户。
 *
 * 模块划分：
 *   store.ts           挂起消息状态与持久化（含锚定主题恢复）
 *   ui.ts              pending 区 / footer 状态 / gating 指示
 *   gate.ts            设置读取与输入拦截（门禁判定）
 *   pending-command.ts /pending 命令
 *   widget.ts          pending 区渲染组件
 *   utils.ts           文本整形与门禁模型调用
 *   types.ts           类型与持久化常量
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createPendingStore } from "./store.ts";
import { createGateUI } from "./ui.ts";
import { registerInputGate } from "./gate.ts";
import { registerPendingCommand } from "./pending-command.ts";

export default function topicGate(pi: ExtensionAPI) {
	const ui = createGateUI((index) => openPendingByIndex(index));
	const store = createPendingStore(pi, () => ui.refresh(store.items));

	const openPendingByIndex = (index: number) => {
		const ctx = ui.ctx;
		if (!ctx?.hasUI) return;
		if (!ctx.isIdle()) {
			ctx.ui.notify("本轮还在进行，结束后再处理 pending 消息", "warning");
			return;
		}
		const item = store.items[index];
		if (!item) return;
		// 点击 = 直接在新会话中发送；经由扩展命令拿到 ExtensionCommandContext
		pi.sendUserMessage(`/pending new ${item.num}`, { expandPromptTemplates: true });
	};

	// ---------- 会话生命周期 ----------

	pi.on("session_start", async (_event, ctx) => {
		ui.reset(ctx);
		store.rebuild(ctx);
		ui.refresh(store.items);
	});

	pi.on("session_tree", async (_event, ctx) => {
		store.rebuild(ctx);
		ui.refresh(store.items);
	});

	pi.on("session_shutdown", async () => {
		ui.reset(undefined);
	});

	// 挂起记录仅持久化（PARK_ENTRY 无渲染器，不在会话流中显示），pending 区是唯一提示
	registerInputGate(pi, store, ui);
	registerPendingCommand(pi, store);
}

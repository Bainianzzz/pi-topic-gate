/** 输入拦截：设置读取、主题锚定与门禁判定 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { judgeRelevance } from "./utils.ts";
import { restoreTopic, type PendingStore } from "./store.ts";
import type { GateUI } from "./ui.ts";

export function registerInputGate(pi: ExtensionAPI, store: PendingStore, ui: GateUI): void {
	/** 设置项 topicGate，enabled 默认 true，model 省略时用当前模型 */
	const readSettings = (): { enabled: boolean; model?: string } => {
		const settings = pi.getSettings() as { topicGate?: { enabled?: boolean; model?: string } };
		return { enabled: settings.topicGate?.enabled !== false, model: settings.topicGate?.model };
	};
	let enabled = true;
	let gateModel: string | undefined;
	/** 锚定主题：会话第一条用户消息，不随后续消息滚动 */
	let topic: string | undefined;

	pi.on("session_start", async (_event, ctx) => {
		({ enabled, model: gateModel } = readSettings());
		topic = restoreTopic(ctx);
	});

	pi.on("session_tree", async (_event, ctx) => {
		topic = restoreTopic(ctx);
	});

	pi.on("input", async (event, ctx) => {
		ui.attach(ctx);
		if (!enabled || event.source === "extension") return;
		const text = event.text.trim();
		if (!text) return;

		// 命令/模板放行；扩展主动发送的消息（如 /pending new）不重复判定
		if (text.startsWith("/")) return;

		// 没有可比较的主题时，第一条消息负责建立主题
		if (!topic) {
			topic = event.text;
			return;
		}

		// 空闲消息和运行中插话都过门禁，统一与会话第一条比较；判定期间显示 gating...
		ui.beginGating();
		let related: boolean;
		try {
			related = await judgeRelevance(ctx, topic, event.text, gateModel);
		} finally {
			ui.endGating();
		}
		if (related) return;

		store.park(event.text, event.images, topic);
		return { action: "handled" };
	});
}

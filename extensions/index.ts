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
 */
import type {
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { ImageContent } from "@earendil-works/pi-ai";
import { Text } from "@earendil-works/pi-tui";
import { randomUUID } from "node:crypto";
import {
	GATING_WIDGET_KEY,
	PARK_ENTRY,
	RESOLVE_ENTRY,
	STATUS_KEY,
	WIDGET_KEY,
	type ParkedItem,
	type ResolveAction,
} from "./types.ts";
import { judgeRelevance, oneLine } from "./utils.ts";
import { PendingWidget } from "./widget.ts";

export default function topicGate(pi: ExtensionAPI) {
	/** 设置项 topicGate，enabled 默认 true，model 省略时用当前模型 */
	const readSettings = (): { enabled: boolean; model?: string } => {
		const settings = pi.getSettings() as { topicGate?: { enabled?: boolean; model?: string } };
		return { enabled: settings.topicGate?.enabled !== false, model: settings.topicGate?.model };
	};
	let enabled = true;
	let gateModel: string | undefined;
	/** 锚定主题：会话第一条用户消息，不随后续消息滚动 */
	let topic: string | undefined;
	let pending: ParkedItem[] = [];
	let uiCtx: ExtensionContext | undefined;
	let widget: PendingWidget | undefined;
	/** 正在判定中的消息数，>0 时输入框下方显示灰字 gating... */
	let gatingCount = 0;

	// ---------- UI ----------

	const refreshGating = () => {
		const ctx = uiCtx;
		if (!ctx?.hasUI) return;
		if (gatingCount > 0) {
			ctx.ui.setWidget(
				GATING_WIDGET_KEY,
				(_tui, theme) => new Text(theme.fg("dim", " gating..."), 0, 0),
				{ placement: "belowEditor" },
			);
		} else {
			ctx.ui.setWidget(GATING_WIDGET_KEY, undefined);
		}
	};

	const refreshUI = () => {
		const ctx = uiCtx;
		if (!ctx?.hasUI) return;
		ctx.ui.setStatus(STATUS_KEY, pending.length > 0 ? `⏸ pending ${pending.length}` : undefined);
		if (pending.length === 0) {
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			widget = undefined;
			return;
		}
		if (!widget) {
			ctx.ui.setWidget(WIDGET_KEY, (tui, theme) => {
				widget = new PendingWidget(
					theme,
					() => pending,
					(index) => openPendingByIndex(index),
					() => tui.requestRender(),
				);
				return widget;
			});
		} else {
			widget.refresh();
		}
	};

	const openPendingByIndex = (index: number) => {
		const ctx = uiCtx;
		if (!ctx?.hasUI) return;
		if (!ctx.isIdle()) {
			ctx.ui.notify("本轮还在进行，结束后再处理 pending 消息", "warning");
			return;
		}
		const item = pending[index];
		if (!item) return;
		// 点击 = 直接在新会话中发送；经由扩展命令拿到 ExtensionCommandContext
		pi.sendUserMessage(`/pending new ${item.num}`, { expandPromptTemplates: true });
	};

	// ---------- 持久化与状态重建 ----------

	// 取当前分支的第一条用户消息作为锚定主题
	const restoreTopic = (ctx: ExtensionContext): string | undefined => {
		const branch = ctx.sessionManager.getBranch();
		for (let i = 0; i < branch.length; i++) {
			const entry = branch[i];
			if (entry.type !== "message" || entry.message.role !== "user") continue;
			const content = entry.message.content;
			if (typeof content === "string" && content.trim()) return content;
			if (Array.isArray(content)) {
				const text = content
					.filter((part): part is { type: "text"; text: string } => part.type === "text")
					.map((part) => part.text)
					.join("\n")
					.trim();
				if (text) return text;
			}
		}
		return undefined;
	};

	const rebuildState = (ctx: ExtensionContext) => {
		pending = [];
		const byId = new Map<string, ParkedItem>();
		for (const entry of ctx.sessionManager.getBranch()) {
			if (entry.type !== "custom") continue;
			if (entry.customType === PARK_ENTRY) {
				const item = entry.data as ParkedItem;
				if (item?.id) byId.set(item.id, item);
			} else if (entry.customType === RESOLVE_ENTRY) {
				const data = entry.data as { id?: string } | undefined;
				if (data?.id) byId.delete(data.id);
			}
		}
		pending = [...byId.values()].sort((a, b) => a.at - b.at);
		// 旧记录无编号时补号
		let next = pending.reduce((max, p) => Math.max(max, p.num ?? 0), 0) + 1;
		for (const item of pending) {
			if (!item.num) item.num = next++;
		}
	};

	const resolveItem = (ctx: ExtensionContext, id: string, action: ResolveAction) => {
		pi.appendEntry(RESOLVE_ENTRY, { id, action });
		pending = pending.filter((item) => item.id !== id);
		refreshUI();
	};

	pi.on("session_start", async (_event, ctx) => {
		({ enabled, model: gateModel } = readSettings());
		uiCtx = ctx;
		widget = undefined;
		gatingCount = 0;
		topic = restoreTopic(ctx);
		rebuildState(ctx);
		refreshUI();
	});

	pi.on("session_tree", async (_event, ctx) => {
		topic = restoreTopic(ctx);
		rebuildState(ctx);
		refreshUI();
	});

	pi.on("session_shutdown", async () => {
		uiCtx = undefined;
		widget = undefined;
	});

	// 挂起记录仅持久化（PARK_ENTRY 无渲染器，不在会话流中显示），pending 区是唯一提示

	// ---------- 输入拦截 ----------

	pi.on("input", async (event, ctx) => {
		uiCtx = ctx;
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
		gatingCount++;
		refreshGating();
		let related: boolean;
		try {
			related = await judgeRelevance(ctx, topic, event.text, gateModel);
		} finally {
			gatingCount = Math.max(0, gatingCount - 1);
			refreshGating();
		}
		if (related) return;

		const item: ParkedItem = {
			id: randomUUID(),
			num: pending.reduce((max, p) => Math.max(max, p.num), 0) + 1,
			text: event.text,
			images: event.images,
			topic,
			at: Date.now(),
		};
		pending.push(item);
		pi.appendEntry(PARK_ENTRY, item);
		refreshUI();
		return { action: "handled" };
	});

	// ---------- /pending 命令 ----------

	const sendToNewSession = async (item: ParkedItem, ctx: ExtensionCommandContext) => {
		// 等本轮所有相关消息处理完
		await ctx.waitForIdle();
		const content: string | ({ type: "text"; text: string } | ImageContent)[] = item.images?.length
			? [{ type: "text", text: item.text }, ...item.images]
			: item.text;
		const remaining = pending.filter((p) => p.id !== item.id);
		const parentSession = ctx.sessionManager.getSessionFile() ?? undefined;
		resolveItem(ctx, item.id, "sent");
		await ctx.newSession({
			parentSession,
			// 其余挂起消息跟随到新会话，避免丢失
			setup: async (sm) => {
				for (const p of remaining) sm.appendCustomEntry(PARK_ENTRY, p);
			},
			withSession: async (newCtx) => {
				await newCtx.sendUserMessage(content);
			},
		});
	};

	const handleItem = async (item: ParkedItem, ctx: ExtensionCommandContext) => {
		const action = await ctx.ui.select(`挂起消息 [${item.num}]：${oneLine(item.text, 80)}`, [
			"在新会话中发送",
			"丢弃",
		]);
		if (!action) return;
		if (action === "丢弃") {
			resolveItem(ctx, item.id, "discard");
			ctx.ui.notify(`已丢弃挂起消息 [${item.num}]`, "info");
			return;
		}
		await sendToNewSession(item, ctx);
	};

	const findByNum = (n: number) => pending.find((p) => p.num === n);

	pi.registerCommand("pending", {
		description: "处理挂起消息：/pending [n] 选择处理，new n 新会话发送，delete n 丢弃",
		getArgumentCompletions: (prefix) => {
			const items = [
				...pending.map((p) => ({ value: String(p.num), label: `[${p.num}] ${oneLine(p.text, 50)}` })),
				...pending.flatMap((p) => [
					{ value: `new ${p.num}`, label: `new [${p.num}] 新会话发送` },
					{ value: `delete ${p.num}`, label: `delete [${p.num}] 丢弃` },
				]),
			].filter((item) => item.value.startsWith(prefix));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			if (pending.length === 0) {
				ctx.ui.notify("没有挂起的消息", "info");
				return;
			}
			const match = args.trim().match(/^(?:(new|delete)\s+)?(\d+)$/);
			if (match) {
				const item = findByNum(Number.parseInt(match[2], 10));
				if (!item) {
					ctx.ui.notify(`没有编号为 ${match[2]} 的挂起消息`, "warning");
					return;
				}
				if (match[1] === "new") {
					await sendToNewSession(item, ctx);
				} else if (match[1] === "delete") {
					resolveItem(ctx, item.id, "discard");
					ctx.ui.notify(`已丢弃挂起消息 [${item.num}]`, "info");
				} else {
					await handleItem(item, ctx);
				}
				return;
			}
			const labels = pending.map((item) => `[${item.num}] ${oneLine(item.text, 70)}`);
			const choice = await ctx.ui.select("挂起的消息（与本轮主题无关）", labels);
			if (!choice) return;
			const index = labels.indexOf(choice);
			if (index >= 0) await handleItem(pending[index], ctx);
		},
	});
}

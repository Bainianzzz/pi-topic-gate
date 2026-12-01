/** /pending 命令：选择处理 / 新会话发送 / 丢弃 */
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { ImageContent } from "@earendil-works/pi-ai";
import { PARK_ENTRY, type ParkedItem } from "./types.ts";
import { oneLine } from "./utils.ts";
import type { PendingStore } from "./store.ts";

export function registerPendingCommand(pi: ExtensionAPI, store: PendingStore): void {
	const sendToNewSession = async (item: ParkedItem, ctx: ExtensionCommandContext) => {
		// 等本轮所有相关消息处理完
		await ctx.waitForIdle();
		const content: string | ({ type: "text"; text: string } | ImageContent)[] = item.images?.length
			? [{ type: "text", text: item.text }, ...item.images]
			: item.text;
		const remaining = store.items.filter((p) => p.id !== item.id);
		const parentSession = ctx.sessionManager.getSessionFile() ?? undefined;
		store.resolve(item.id, "sent");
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
			store.resolve(item.id, "discard");
			ctx.ui.notify(`已丢弃挂起消息 [${item.num}]`, "info");
			return;
		}
		await sendToNewSession(item, ctx);
	};

	pi.registerCommand("pending", {
		description: "处理挂起消息：/pending [n] 选择处理，new n 新会话发送，delete n 丢弃",
		getArgumentCompletions: (prefix) => {
			const items = [
				...store.items.map((p) => ({ value: String(p.num), label: `[${p.num}] ${oneLine(p.text, 50)}` })),
				...store.items.flatMap((p) => [
					{ value: `new ${p.num}`, label: `new [${p.num}] 新会话发送` },
					{ value: `delete ${p.num}`, label: `delete [${p.num}] 丢弃` },
				]),
			].filter((item) => item.value.startsWith(prefix));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			if (store.items.length === 0) {
				ctx.ui.notify("没有挂起的消息", "info");
				return;
			}
			const match = args.trim().match(/^(?:(new|delete)\s+)?(\d+)$/);
			if (match) {
				const item = store.findByNum(Number.parseInt(match[2], 10));
				if (!item) {
					ctx.ui.notify(`没有编号为 ${match[2]} 的挂起消息`, "warning");
					return;
				}
				if (match[1] === "new") {
					await sendToNewSession(item, ctx);
				} else if (match[1] === "delete") {
					store.resolve(item.id, "discard");
					ctx.ui.notify(`已丢弃挂起消息 [${item.num}]`, "info");
				} else {
					await handleItem(item, ctx);
				}
				return;
			}
			const labels = store.items.map((item) => `[${item.num}] ${oneLine(item.text, 70)}`);
			const choice = await ctx.ui.select("挂起的消息（与本轮主题无关）", labels);
			if (!choice) return;
			const index = labels.indexOf(choice);
			if (index >= 0) await handleItem(store.items[index], ctx);
		},
	});
}

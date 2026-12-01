/** 挂起消息状态与持久化 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ImageContent } from "@earendil-works/pi-ai";
import { randomUUID } from "node:crypto";
import { PARK_ENTRY, RESOLVE_ENTRY, type ParkedItem, type ResolveAction } from "./types.ts";

export interface PendingStore {
	readonly items: ParkedItem[];
	/** 从当前分支的 custom entry 重建挂起列表 */
	rebuild(ctx: ExtensionContext): void;
	/** 挂起一条消息：持久化 + 入列 + 触发 onChange */
	park(text: string, images: ImageContent[] | undefined, topic: string): void;
	/** 处置一条消息（sent / discard）：持久化 + 出列 + 触发 onChange */
	resolve(id: string, action: ResolveAction): void;
	findByNum(n: number): ParkedItem | undefined;
}

export function createPendingStore(pi: ExtensionAPI, onChange: () => void): PendingStore {
	let pending: ParkedItem[] = [];

	return {
		get items() {
			return pending;
		},

		rebuild(ctx) {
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
		},

		park(text, images, topic) {
			const item: ParkedItem = {
				id: randomUUID(),
				num: pending.reduce((max, p) => Math.max(max, p.num), 0) + 1,
				text,
				images,
				topic,
				at: Date.now(),
			};
			pending.push(item);
			pi.appendEntry(PARK_ENTRY, item);
			onChange();
		},

		resolve(id, action) {
			pi.appendEntry(RESOLVE_ENTRY, { id, action });
			pending = pending.filter((item) => item.id !== id);
			onChange();
		},

		findByNum(n) {
			return pending.find((p) => p.num === n);
		},
	};
}

/** 取当前分支的第一条用户消息作为锚定主题 */
export function restoreTopic(ctx: ExtensionContext): string | undefined {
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
}

/** 类型与持久化常量 */
import type { ImageContent } from "@earendil-works/pi-ai";

/** session 持久化 entry 类型与 UI key */
export const PARK_ENTRY = "topic-gate-park";
export const RESOLVE_ENTRY = "topic-gate-resolve";
export const WIDGET_KEY = "topic-gate";
export const STATUS_KEY = "topic-gate";

/** 一条挂起消息 */
export interface ParkedItem {
	id: string;
	/** 稳定编号，删除后不重排 */
	num: number;
	text: string;
	images?: ImageContent[];
	reason: string;
	topic: string;
	at: number;
}

/** 挂起消息的处置方式 */
export type ResolveAction = "sent" | "discard";

/** 门禁判定结果 */
export interface GateVerdict {
	related: boolean;
	reason: string;
}

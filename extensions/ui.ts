/** pending 区、footer 状态与 gating 指示的 UI 管理 */
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { GATING_WIDGET_KEY, STATUS_KEY, WIDGET_KEY, type ParkedItem } from "./types.ts";
import { PendingWidget } from "./widget.ts";

export interface GateUI {
	/** 最近一次交互的上下文（可能无 UI） */
	readonly ctx: ExtensionContext | undefined;
	/** 仅更新上下文（每次 input 事件），不清空 widget */
	attach(ctx: ExtensionContext): void;
	/** 换会话/关闭时重置：更新上下文并清空 widget 与 gating 计数 */
	reset(ctx: ExtensionContext | undefined): void;
	/** 按挂起列表刷新 pending widget 与 footer 状态 */
	refresh(items: ParkedItem[]): void;
	beginGating(): void;
	endGating(): void;
}

export function createGateUI(onOpenPending: (index: number) => void): GateUI {
	let uiCtx: ExtensionContext | undefined;
	let widget: PendingWidget | undefined;
	/** 正在判定中的消息数，>0 时输入框下方显示灰字 gating... */
	let gatingCount = 0;
	/** widget 读的实时列表（refresh 时更新） */
	let currentItems: ParkedItem[] = [];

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

	return {
		get ctx() {
			return uiCtx;
		},

		attach(ctx) {
			uiCtx = ctx;
		},

		reset(ctx) {
			uiCtx = ctx;
			widget = undefined;
			gatingCount = 0;
		},

		refresh(items) {
			const ctx = uiCtx;
			currentItems = items;
			if (!ctx?.hasUI) return;
			ctx.ui.setStatus(STATUS_KEY, items.length > 0 ? `⏸ pending ${items.length}` : undefined);
			if (items.length === 0) {
				ctx.ui.setWidget(WIDGET_KEY, undefined);
				widget = undefined;
				return;
			}
			if (!widget) {
				ctx.ui.setWidget(WIDGET_KEY, (tui, theme) => {
					widget = new PendingWidget(theme, () => currentItems, onOpenPending, () => tui.requestRender());
					return widget;
				});
			} else {
				widget.refresh();
			}
		},

		beginGating() {
			gatingCount++;
			refreshGating();
		},

		endGating() {
			gatingCount = Math.max(0, gatingCount - 1);
			refreshGating();
		},
	};
}

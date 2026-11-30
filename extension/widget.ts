/** pending 区 widget */
import type { Theme } from "@earendil-works/pi-coding-agent";
import type { Component, TuiMouseEvent, TuiMouseEventResult } from "@earendil-works/pi-tui";
import { truncateToWidth } from "@earendil-works/pi-tui";
import type { ParkedItem } from "./types.ts";
import { oneLine } from "./utils.ts";

/**
 * pending 区：渲染在排队区（Steering/Follow-up）同一侧、编辑器上方，
 * 样式与排队消息一致（dim、1 空格缩进），顶部用分隔线隔开。
 * 全屏模式下条目可点击。
 */
export class PendingWidget implements Component {
	private cachedWidth: number | undefined;
	private cachedLines: string[] | undefined;

	constructor(
		private readonly theme: Theme,
		private readonly getItems: () => ParkedItem[],
		private readonly onOpen: (index: number) => void,
		private readonly requestRender: () => void,
	) {}

	render(width: number): string[] {
		if (this.cachedLines && this.cachedWidth === width) return this.cachedLines;
		const items = this.getItems();
		// 分隔线：── ⏸ pending ──────
		const label = " ⏸ pending ";
		const rule = "─".repeat(Math.max(0, width - label.length - 2));
		const lines = [
			this.theme.fg("dim", `──${label}${rule}`),
			// 与排队区同样式：dim、1 空格缩进，[编号] 前缀
			...items.map((item) => this.theme.fg("dim", ` [${item.num}] ${oneLine(item.text, 100)}`)),
		];
		this.cachedWidth = width;
		this.cachedLines = lines.map((line) => truncateToWidth(line, width));
		return this.cachedLines;
	}

	handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (event.type !== "click" || event.button !== "left") return undefined;
		const index = event.y - 1; // 第 0 行是分隔线
		if (index < 0 || index >= this.getItems().length) return undefined;
		this.onOpen(index);
		return { handled: true };
	}

	invalidate(): void {
		this.cachedWidth = undefined;
		this.cachedLines = undefined;
	}

	refresh(): void {
		this.invalidate();
		this.requestRender();
	}
}

/** 工具函数：文本整形与门禁判定 */
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { GateVerdict } from "./types.ts";

/** 压平空白并截断到 max 个字符 */
export const oneLine = (s: string, max: number): string => {
	const flat = s.replace(/\s+/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/**
 * 用当前模型判断新消息是否与会话主题相关。
 * 判定失败（无模型、请求出错、被中止、输出无法解析）时放行，不阻塞用户。
 */
export const judgeRelevance = async (
	ctx: ExtensionContext,
	topicText: string,
	newText: string,
): Promise<GateVerdict> => {
	const model = ctx.model;
	if (!model || !ctx.modelRegistry.hasConfiguredAuth(model)) {
		return { related: true, reason: "无可用模型，放行" };
	}
	const prompt = [
		"判断<new_message>是否与<topic>所述任务相关。",
		"相关：同一任务的补充、纠正、追问、约束或后续步骤。",
		"无关：另起的新话题、与当前任务无关的请求。",
		"只输出两行：第一行 RELATED 或 UNRELATED；第二行不超过 30 字的中文理由。",
		"",
		`<topic>\n${topicText}\n</topic>`,
		`<new_message>\n${newText}\n</new_message>`,
	].join("\n");
	try {
		const response = await ctx.modelRegistry
			.streamSimple(
				model,
				{
					messages: [{ role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }],
				},
				{ reasoning: "off", maxTokens: 512, temperature: 0, signal: ctx.signal },
			)
			.result();
		if (response.stopReason !== "stop" && response.stopReason !== "length") {
			return { related: true, reason: "判定被中止，放行" };
		}
		const answer = response.content
			.filter((c): c is { type: "text"; text: string } => c.type === "text")
			.map((c) => c.text)
			.join("\n")
			.trim();
		const [verdictLine, ...rest] = answer.split("\n");
		const verdict = (verdictLine ?? "").trim().toUpperCase();
		const reason = rest.join(" ").trim() || "模型未给出理由";
		if (verdict.startsWith("UNRELATED")) return { related: false, reason };
		if (verdict.startsWith("RELATED")) return { related: true, reason };
		return { related: true, reason: "判定输出无法解析，放行" };
	} catch (error) {
		return { related: true, reason: `判定出错，放行: ${error instanceof Error ? error.message : error}` };
	}
};

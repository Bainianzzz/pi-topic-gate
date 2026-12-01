/** 工具函数：文本整形与门禁判定 */
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Api, Model } from "@earendil-works/pi-ai";

/** 压平空白并截断到 max 个字符 */
export const oneLine = (s: string, max: number): string => {
	const flat = s.replace(/\s+/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/**
 * 解析门禁模型（设置项 topicGate.model）：
 * - "provider/model-id"：精确查找（model-id 自身可含 "/"，按第一个 "/" 拆分）
 * - 裸 model-id：在所有 provider 中按 id 匹配，优先有可用鉴权的
 * 未配置、找不到或无鉴权时回退当前会话模型；当前模型也不可用则返回 undefined。
 */
export const resolveGateModel = (
	ctx: ExtensionContext,
	configured?: string,
): Model<Api> | undefined => {
	const registry = ctx.modelRegistry;
	const spec = configured?.trim();
	if (spec) {
		let model: Model<Api> | undefined;
		const slash = spec.indexOf("/");
		if (slash > 0) {
			model = registry.find(spec.slice(0, slash), spec.slice(slash + 1));
		}
		if (!model) {
			const matches = registry.getAll().filter((m) => m.id === spec);
			model = matches.find((m) => registry.hasConfiguredAuth(m)) ?? matches[0];
		}
		if (model && registry.hasConfiguredAuth(model)) return model;
	}
	const current = ctx.model;
	return current && registry.hasConfiguredAuth(current) ? current : undefined;
};

/**
 * 用门禁模型判断新消息是否与会话主题相关，模型只输出 RELATED / UNRELATED。
 * 判定失败（无模型、请求出错、被中止、输出无法解析）时放行，不阻塞用户。
 */
export const judgeRelevance = async (
	ctx: ExtensionContext,
	topicText: string,
	newText: string,
	configuredModel?: string,
): Promise<boolean> => {
	const model = resolveGateModel(ctx, configuredModel);
	if (!model) {
		return true;
	}
	const prompt = [
		"判断<new_message>是否与<topic>所述任务相关。",
		"相关：同一任务的补充、纠正、追问、约束或后续步骤。",
		"无关：另起的新话题、与当前任务无关的请求。",
		"只输出一个词：RELATED 或 UNRELATED，不要输出其他内容。",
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
				{ reasoning: "off", maxTokens: 128, temperature: 0, signal: ctx.signal },
			)
			.result();
		if (response.stopReason !== "stop" && response.stopReason !== "length") {
			return true;
		}
		const answer = response.content
			.filter((c): c is { type: "text"; text: string } => c.type === "text")
			.map((c) => c.text)
			.join("\n")
			.trim()
			.toUpperCase();
		if (answer.startsWith("UNRELATED")) return false;
		return true;
	} catch {
		return true;
	}
};

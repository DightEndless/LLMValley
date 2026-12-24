import {
  DEFAULT_NPC_MAX_TOKENS,
  isLLMMode,
  isLLMProtocol,
  isNpcLLMMode,
  isReasoningEffort,
  maskApiKey,
  MIN_LLM_TOKENS,
  MAX_LLM_TOKENS,
  type AppConfig,
  type LlmProfilePreset,
  type NpcLLMConfig,
} from "../config.ts";

export type RuntimeLLMConfig = AppConfig["llm"];
import {parseNetwork} from "../model-network.ts";
export type LLMProtocol = RuntimeLLMConfig["protocol"];
export type ProbeTarget = "main" | "npc";

export function publicLLMConfig({ apiKey, npcLlm, presets, npcPresetId, residentModels, ...config }: RuntimeLLMConfig) {
  const npcKey = npcLlm?.apiKey ?? "";
  return {
    ok: true,
    ...config,
    vision: config.vision === true,
    npcAiDialogue: config.npcAiDialogue === true,
    proactiveChat: config.proactiveChat !== false,
    npcLlmMode: config.npcLlmMode === "custom" ? "custom" : "follow",
    npcLlm: {
      protocol: npcLlm?.protocol ?? "openai-compatible",
      baseURL: npcLlm?.baseURL ?? "",
      model: npcLlm?.model ?? "",
      hasApiKey: Boolean(npcKey),
      apiKeyMasked: maskApiKey(npcKey),
      reasoningEffort: npcLlm?.reasoningEffort ?? "low",
      maxTokens: npcLlm?.maxTokens ?? DEFAULT_NPC_MAX_TOKENS,
    },
    presets: (presets ?? []).map(({ apiKey: pKey, ...rest }) => ({
      ...rest,
      hasApiKey: Boolean(pKey),
      apiKeyMasked: maskApiKey(pKey),
    })),
    npcPresetId: npcPresetId ?? "",
    residentModels: { ...(residentModels ?? {}) },
    hasApiKey: Boolean(apiKey),
    apiKeyMasked: maskApiKey(apiKey),
  };
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parseHttpBaseURL(raw: unknown, label: string): { baseURL: string } | { error: string } {
  if (typeof raw !== "string") return { error: `${label} 必须是字符串` };
  const baseURL = raw.trim();
  if (baseURL) {
    try {
      const url = new URL(baseURL);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        return { error: `${label} 必须是无凭据、查询或片段的 HTTP(S) 地址` };
      }
    } catch {
      return { error: `${label} 必须是有效的 HTTP(S) 地址` };
    }
  }
  return { baseURL };
}

export function parseLLMConfig(
  body: unknown,
  current: RuntimeLLMConfig,
  options: { probe?: boolean } = {},
):
  | { config: RuntimeLLMConfig; patch: Partial<RuntimeLLMConfig>; persist: boolean; target: ProbeTarget }
  | { error: string } {
  if (!isObject(body)) return { error: "请求体必须是对象" };
  let target: ProbeTarget = "main";
  if (options.probe && body.target !== undefined) {
    if (body.target !== "main" && body.target !== "npc") {
      return { error: "target 只能是 main 或 npc" };
    }
    target = body.target;
  }
  const patch: Partial<RuntimeLLMConfig> = {};
  if(body.network!==undefined){
    try{patch.network=parseNetwork(body.network);}catch(e){return {error:String(e)};}
  }
  if (body.vision !== undefined) {
    if (typeof body.vision !== "boolean") return { error: "vision 必须是布尔值" };
    patch.vision = body.vision;
  }
  if (body.npcAiDialogue !== undefined) {
    if (typeof body.npcAiDialogue !== "boolean") return { error: "npcAiDialogue 必须是布尔值" };
    patch.npcAiDialogue = body.npcAiDialogue;
  }
  if (body.proactiveChat !== undefined) {
    if (typeof body.proactiveChat !== "boolean") return { error: "proactiveChat 必须是布尔值" };
    patch.proactiveChat = body.proactiveChat;
  }
  if (body.npcLlmMode !== undefined) {
    if (!isNpcLLMMode(body.npcLlmMode)) return { error: "npcLlmMode 只能是 follow 或 custom" };
    patch.npcLlmMode = body.npcLlmMode;
  }
  if (body.npcLlm !== undefined) {
    if (!isObject(body.npcLlm)) return { error: "npcLlm 必须是对象" };
    const prev: NpcLLMConfig = {
      protocol: current.npcLlm?.protocol ?? "openai-compatible",
      baseURL: current.npcLlm?.baseURL ?? "",
      apiKey: current.npcLlm?.apiKey ?? "",
      model: current.npcLlm?.model ?? "",
      reasoningEffort: current.npcLlm?.reasoningEffort ?? "low",
      maxTokens: current.npcLlm?.maxTokens ?? DEFAULT_NPC_MAX_TOKENS,
    };
    const nextNpc: NpcLLMConfig = { ...prev };
    const npcBody = body.npcLlm;
    if (npcBody.protocol !== undefined) {
      if (!isLLMProtocol(npcBody.protocol)) return { error: "不支持的 NPC LLM protocol" };
      nextNpc.protocol = npcBody.protocol;
    }
    if (npcBody.baseURL !== undefined) {
      const parsed = parseHttpBaseURL(npcBody.baseURL, "npcLlm.baseURL");
      if ("error" in parsed) return parsed;
      nextNpc.baseURL = parsed.baseURL;
    }
    if (npcBody.apiKey !== undefined) {
      if (typeof npcBody.apiKey !== "string" || /[\r\n]/.test(npcBody.apiKey)) {
        return { error: "npcLlm.apiKey 必须是单行字符串" };
      }
      if (npcBody.apiKey.trim()) nextNpc.apiKey = npcBody.apiKey.trim();
    }
    if (npcBody.model !== undefined) {
      if (typeof npcBody.model !== "string") return { error: "npcLlm.model 必须是字符串" };
      nextNpc.model = npcBody.model.trim();
    }
    if (npcBody.reasoningEffort !== undefined) {
      if (!isReasoningEffort(npcBody.reasoningEffort)) {
        return { error: "npcLlm.reasoningEffort 只能是 low、medium、high 或 auto" };
      }
      nextNpc.reasoningEffort = npcBody.reasoningEffort;
    }
    if (npcBody.maxTokens !== undefined) {
      if (
        typeof npcBody.maxTokens !== "number" ||
        !Number.isSafeInteger(npcBody.maxTokens) ||
        npcBody.maxTokens < MIN_LLM_TOKENS ||
        npcBody.maxTokens > MAX_LLM_TOKENS
      ) {
        return { error: `npcLlm.maxTokens 须为 ${MIN_LLM_TOKENS}–${MAX_LLM_TOKENS} 的整数` };
      }
      nextNpc.maxTokens = npcBody.maxTokens;
    }
    patch.npcLlm = nextNpc;
  }
  if (body.protocol !== undefined) {
    if (!isLLMProtocol(body.protocol)) return { error: "不支持的 LLM protocol" };
    patch.protocol = body.protocol;
  }
  if (body.mode !== undefined) {
    if (!isLLMMode(body.mode)) return { error: "mode 只能是 fake、hybrid 或 live" };
    patch.mode = body.mode;
  }
  if (body.baseURL !== undefined) {
    const parsed = parseHttpBaseURL(body.baseURL, "baseURL");
    if ("error" in parsed) return parsed;
    patch.baseURL = parsed.baseURL;
  }
  if (body.apiKey !== undefined) {
    if (typeof body.apiKey !== "string" || /[\r\n]/.test(body.apiKey)) return { error: "apiKey 必须是单行字符串" };
    if (body.apiKey.trim()) patch.apiKey = body.apiKey.trim();
  }
  if (body.model !== undefined) {
    if (typeof body.model !== "string" || !body.model.trim()) return { error: "model 不能为空" };
    patch.model = body.model.trim();
  }
  if (body.temperature !== undefined) {
    if (typeof body.temperature !== "number" || !Number.isFinite(body.temperature) ||
      body.temperature < 0 || body.temperature > 2) return { error: "temperature 须在 0 至 2 之间" };
    patch.temperature = body.temperature;
  }
  if (body.maxTokens !== undefined) {
    if (typeof body.maxTokens !== "number" || !Number.isSafeInteger(body.maxTokens) ||
      body.maxTokens < MIN_LLM_TOKENS || body.maxTokens > MAX_LLM_TOKENS) {
      return { error: `maxTokens 须为 ${MIN_LLM_TOKENS}–${MAX_LLM_TOKENS} 的整数` };
    }
    patch.maxTokens = body.maxTokens;
  }
  if (body.reasoningEffort !== undefined) {
    if (!isReasoningEffort(body.reasoningEffort)) return { error: "reasoningEffort 只能是 low、medium、high 或 auto" };
    patch.reasoningEffort = body.reasoningEffort;
  }
  if (body.presets !== undefined) {
    if (!Array.isArray(body.presets) || body.presets.length > 32) {
      return { error: "presets 必须是最多 32 项的数组" };
    }
    const existingById = new Map((current.presets ?? []).map((p) => [p.id, p]));
    const seenIds = new Set<string>();
    const nextPresets: LlmProfilePreset[] = [];
    for (const item of body.presets) {
      if (!isObject(item)) return { error: "每项模型预设必须是对象" };
      const id = typeof item.id === "string" ? item.id.trim() : "";
      if (!/^[A-Za-z0-9_-]{1,48}$/.test(id)) return { error: "预设 id 须为 1–48 位字母、数字、下划线或连字符" };
      if (seenIds.has(id)) return { error: `预设 id 重复：${id}` };
      seenIds.add(id);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!name || name.length > 40) return { error: "预设名称须为 1–40 字" };
      const protocol = item.protocol ?? "openai-compatible";
      if (!isLLMProtocol(protocol)) return { error: `预设「${name}」protocol 不支持` };
      const parsedUrl = parseHttpBaseURL(item.baseURL ?? "", `预设「${name}」baseURL`);
      if ("error" in parsedUrl) return parsedUrl;
      const model = typeof item.model === "string" ? item.model.trim() : "";
      if (!model) return { error: `预设「${name}」模型名称不能为空` };
      let apiKey = existingById.get(id)?.apiKey ?? "";
      if (item.apiKey !== undefined) {
        if (typeof item.apiKey !== "string" || /[\r\n]/.test(item.apiKey)) {
          return { error: `预设「${name}」apiKey 必须是单行字符串` };
        }
        if (item.apiKey.trim()) apiKey = item.apiKey.trim();
      }
      const reasoningEffort = item.reasoningEffort !== undefined ? item.reasoningEffort : (existingById.get(id)?.reasoningEffort ?? "low");
      if (!isReasoningEffort(reasoningEffort)) return { error: `预设「${name}」reasoningEffort 无效` };
      const maxTokensRaw = item.maxTokens !== undefined ? item.maxTokens : existingById.get(id)?.maxTokens;
      let maxTokens: number | undefined;
      if (maxTokensRaw !== undefined) {
        if (typeof maxTokensRaw !== "number" || !Number.isSafeInteger(maxTokensRaw) || maxTokensRaw < MIN_LLM_TOKENS || maxTokensRaw > MAX_LLM_TOKENS) {
          return { error: `预设「${name}」maxTokens 无效` };
        }
        maxTokens = maxTokensRaw;
      }
      let network;
      try{network=parseNetwork(item.network===undefined?existingById.get(id)?.network:item.network);}
      catch(e){return {error:String(e)};}
      nextPresets.push({ id, name, protocol, baseURL: parsedUrl.baseURL, apiKey, model, reasoningEffort, ...(network?{network}:{}), ...(maxTokens ? { maxTokens } : {}) });
    }
    patch.presets = nextPresets;
  }
  if (body.npcPresetId !== undefined) {
    if (typeof body.npcPresetId !== "string") return { error: "npcPresetId 必须是字符串" };
    patch.npcPresetId = body.npcPresetId.trim();
  }
  if (body.residentModels !== undefined) {
    if (!isObject(body.residentModels)) return { error: "residentModels 必须是对象" };
    const nextMap: Record<string, string> = {};
    for (const [botId, presetId] of Object.entries(body.residentModels)) {
      if (typeof presetId !== "string") return { error: `residentModels.${botId} 必须是字符串` };
      const trimmed = presetId.trim();
      if (trimmed) nextMap[botId] = trimmed;
    }
    patch.residentModels = nextMap;
  }
  if (body.persist !== undefined && typeof body.persist !== "boolean") return { error: "persist 必须是布尔值" };
  const resolvedPresets = patch.presets ?? current.presets ?? [];
  const validPresetIds = new Set(resolvedPresets.map((p) => p.id));
  const resolvedNpcPresetId = patch.npcPresetId !== undefined ? patch.npcPresetId : (current.npcPresetId ?? "");
  const cleanNpcPresetId = resolvedNpcPresetId && validPresetIds.has(resolvedNpcPresetId) ? resolvedNpcPresetId : "";
  const rawResidentModels = patch.residentModels ?? current.residentModels ?? {};
  const cleanResidentModels = Object.fromEntries(
    Object.entries(rawResidentModels).filter(([, pid]) => pid && validPresetIds.has(pid)),
  );
  if (patch.presets !== undefined || patch.npcPresetId !== undefined) patch.npcPresetId = cleanNpcPresetId;
  if (patch.presets !== undefined || patch.residentModels !== undefined) patch.residentModels = cleanResidentModels;
  const config: RuntimeLLMConfig = {
    ...current,
    ...patch,
    presets: resolvedPresets,
    npcPresetId: cleanNpcPresetId,
    residentModels: cleanResidentModels,
    npcLlmMode: (patch.npcLlmMode ?? current.npcLlmMode) === "custom" ? "custom" : "follow",
    npcLlm: patch.npcLlm ?? current.npcLlm ?? {
      protocol: "openai-compatible",
      baseURL: "",
      apiKey: "",
      model: "",
      reasoningEffort: "low",
      maxTokens: DEFAULT_NPC_MAX_TOKENS,
    },
  };
  if (target === "npc") {
    if (config.npcLlmMode === "custom") {
      if (!config.npcLlm?.model) return { error: "NPC 模型名称（npcLlm.model）不能为空" };
      if (config.npcLlm.protocol === "openai-compatible" && !config.npcLlm.baseURL) {
        return { error: "NPC openai-compatible 需要 baseURL" };
      }
    } else if (config.mode !== "fake" && config.protocol === "openai-compatible" && !config.baseURL) {
      return { error: "openai-compatible 需要 baseURL" };
    }
  } else if (config.mode !== "fake" && config.protocol === "openai-compatible" && !config.baseURL) {
    return { error: "openai-compatible 需要 baseURL" };
  }
  if(options.probe&&body.probePreset&&!patch.apiKey){
    const p=current.presets?.find(p=>p.id===body.probePreset);
    if(!p||p.baseURL!==config.baseURL||p.protocol!==config.protocol)return {error:"变更服务地址或协议后，请重新填写密钥再测试"};
    config.apiKey=p.apiKey||current.apiKey;
  }
  return { config, patch, persist: body.persist !== false, target };
}

function extractModelIds(data: unknown): string[] {
  const found = new Set<string>();
  const addFromList = (list: unknown[]) => {
    for (const item of list) {
      if (typeof item === "string" && item.trim()) {
        found.add(item.trim().replace(/^models\//u, ""));
      } else if (isObject(item)) {
        const id = typeof item.id === "string"
          ? item.id.trim()
          : typeof item.name === "string"
            ? item.name.trim().replace(/^models\//u, "")
            : typeof item.model === "string"
              ? item.model.trim()
              : "";
        if (id) found.add(id);
      }
    }
  };
  if (Array.isArray(data)) addFromList(data);
  else if (isObject(data)) {
    if (Array.isArray(data.data)) addFromList(data.data);
    if (Array.isArray(data.models)) addFromList(data.models);
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

import {modelRoute} from "../ai/llm.ts";
export async function fetchProviderModels(opts: {
  network?:RuntimeLLMConfig["network"];
  protocol: LLMProtocol;
  baseURL: string;
  apiKey: string;
}): Promise<{ ok: boolean; models: string[]; source: "remote"; error?: string }> {
  const rawBase = opts.baseURL
    .trim()
    .replace(/\/+$/u, "")
    .replace(/\/(chat\/completions|responses|messages)$/iu, "");
  const parsedBase = rawBase ? parseHttpBaseURL(rawBase, "baseURL") : { baseURL: "" };
  if ("error" in parsedBase) {
    return { ok: false, models: [], source: "remote", error: parsedBase.error };
  }

  const attempts: Array<{ endpoint: string; headers: Record<string, string> }> = [];

  if (opts.protocol === "anthropic") {
    const base = (parsedBase.baseURL || "https://api.anthropic.com").replace(/\/v1$/u, "");
    const h1: Record<string, string> = { accept: "application/json", "anthropic-version": "2023-06-01" };
    if (opts.apiKey) h1["x-api-key"] = opts.apiKey;
    attempts.push({ endpoint: `${base}/v1/models`, headers: h1 });
    if (opts.apiKey) {
      attempts.push({
        endpoint: `${base}/v1/models`,
        headers: { accept: "application/json", authorization: `Bearer ${opts.apiKey}` },
      });
    }
  } else if (opts.protocol === "google") {
    const base = parsedBase.baseURL || "https://generativelanguage.googleapis.com/v1beta";
    const keyQuery = opts.apiKey ? `?key=${encodeURIComponent(opts.apiKey)}` : "";
    const gHeaders: Record<string, string> = { accept: "application/json" };
    if (opts.apiKey) gHeaders["x-goog-api-key"] = opts.apiKey;
    const primary = base.endsWith("/models") ? base : `${base}/models`;
    attempts.push({ endpoint: `${primary}${keyQuery}`, headers: gHeaders });
    if (!base.endsWith("/v1beta") && !base.endsWith("/models")) {
      attempts.push({ endpoint: `${base}/v1beta/models${keyQuery}`, headers: gHeaders });
      const bHeaders: Record<string, string> = { accept: "application/json" };
      if (opts.apiKey) bHeaders.authorization = `Bearer ${opts.apiKey}`;
      attempts.push({ endpoint: `${base}/v1/models`, headers: bHeaders });
    }
  } else {
    const base = parsedBase.baseURL || (opts.protocol === "openai" ? "https://api.openai.com/v1" : "");
    if (!base) {
      return { ok: false, models: [], source: "remote", error: "请先填写接口地址 Base URL" };
    }
    const headers: Record<string, string> = { accept: "application/json" };
    if (opts.apiKey) headers.authorization = `Bearer ${opts.apiKey}`;
    const primary = base.endsWith("/models") ? base : `${base}/models`;
    attempts.push({ endpoint: primary, headers });
    if (!base.endsWith("/v1") && !base.endsWith("/models")) {
      attempts.push({ endpoint: `${base}/v1/models`, headers });
    }
  }

  let lastError = "接口未返回可用模型列表";
  for (const attempt of attempts) {
    try {
      const res = await fetch(attempt.endpoint, {
        ...modelRoute(opts.network),
        method: "GET",
        headers: attempt.headers,
        signal: AbortSignal.timeout(12_000),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data === null) {
        const msg = isObject(data) && isObject(data.error) && typeof data.error.message === "string"
          ? data.error.message
          : isObject(data) && typeof data.message === "string"
            ? data.message
            : `HTTP ${res.status}`;
        lastError = `拉取模型列表失败（${msg}）`;
        continue;
      }
      const list = extractModelIds(data);
      if (list.length > 0) {
        return { ok: true, models: list, source: "remote" };
      }
      lastError = "该接口返回的模型列表为空";
    } catch (err) {
      lastError = `拉取模型列表失败：${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return { ok: false, models: [], source: "remote", error: lastError };
}

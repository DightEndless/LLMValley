import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export interface PricingPreset {
  id: string;
  label: string;
  currency: "RMB" | "USD";
  symbol: "¥" | "$";
  inputPerM: number;
  cachedInputPerM: number;
  outputPerM: number;
}

export const PRICING_PRESETS: Readonly<Record<string, PricingPreset>> = {
  deepseek_standard: {
    id: "deepseek_standard",
    label: "DeepSeek 标准示例（¥2 / 命中 ¥0.5 / 输出 ¥8 每百万）",
    currency: "RMB",
    symbol: "¥",
    inputPerM: 2.0,
    cachedInputPerM: 0.5,
    outputPerM: 8.0,
  },
  deepseek_offpeak: {
    id: "deepseek_offpeak",
    label: "DeepSeek 夜间示例（¥1 / 命中 ¥0.25 / 输出 ¥4 每百万）",
    currency: "RMB",
    symbol: "¥",
    inputPerM: 1.0,
    cachedInputPerM: 0.25,
    outputPerM: 4.0,
  },
  custom: {
    id: "custom",
    label: "自定义单价（手动填写输入 / 命中 / 输出）",
    currency: "RMB",
    symbol: "¥",
    inputPerM: 2.0,
    cachedInputPerM: 0.5,
    outputPerM: 8.0,
  },
};

export interface UsageBucket {
  /** Calls with reported usage, including explicitly reported zero. */
  calls: number;
  missingUsage: number;
  externalResults: number;
  promptTokens: number;
  cachedPromptTokens: number;
  uncachedPromptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cacheHitPct: number;
  estimatedCost: number;
}

export interface ResidentUsageRow extends UsageBucket {
  botId: string;
  botName: string;
}

export interface ModelUsageRow extends UsageBucket {
  model: string;
}

export interface SessionUsageRow extends UsageBucket {
  file: string;
  updatedAt: number;
}

export interface UsageSummaryReport {
  ok: true;
  preset: PricingPreset;
  presets: PricingPreset[];
  total: UsageBucket;
  byResident: ResidentUsageRow[];
  byModel: ModelUsageRow[];
  sessions: SessionUsageRow[];
  callAllowance?: number | null;
  activeSlot?: string | null;
}

function emptyBucket(): UsageBucket {
  return {
    calls: 0,
    missingUsage: 0,
    externalResults: 0,
    promptTokens: 0,
    cachedPromptTokens: 0,
    uncachedPromptTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
    cacheHitPct: 0,
    estimatedCost: 0,
  };
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

function addUsage(
  bucket: UsageBucket,
  prompt: number,
  cached: number,
  completion: number,
  reasoning: number,
): void {
  const safeCached = Math.min(cached, prompt);
  bucket.calls += 1;
  bucket.promptTokens += prompt;
  bucket.cachedPromptTokens += safeCached;
  bucket.uncachedPromptTokens += Math.max(0, prompt - safeCached);
  bucket.completionTokens += completion;
  bucket.reasoningTokens += reasoning;
  bucket.totalTokens += prompt + completion;
}

function finalizeBucket(bucket: UsageBucket, preset: PricingPreset): UsageBucket {
  bucket.cacheHitPct =
    bucket.promptTokens > 0
      ? Math.round((bucket.cachedPromptTokens / bucket.promptTokens) * 1000) / 10
      : 0;
  const cost =
    (bucket.uncachedPromptTokens / 1_000_000) * preset.inputPerM +
    (bucket.cachedPromptTokens / 1_000_000) * preset.cachedInputPerM +
    (bucket.completionTokens / 1_000_000) * preset.outputPerM;
  bucket.estimatedCost = Math.round(cost * 10000) / 10000;
  return bucket;
}

export interface CustomPricingInput {
  symbol?: "¥" | "$";
  inputPerM?: number;
  cachedInputPerM?: number;
  outputPerM?: number;
}

export function summarizeUsageFromLogs(
  logDir: string,
  presetId = "deepseek_standard",
  maxFiles = 20,
  custom?: CustomPricingInput,
  filter: {slot?: string; since?: number} = {},
): UsageSummaryReport {
  let preset = PRICING_PRESETS[presetId] ?? PRICING_PRESETS.deepseek_standard!;
  if (preset.id === "custom" && custom) {
    const symbol: "¥" | "$" = custom.symbol === "$" ? "$" : "¥";
    const safeRate = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fb);
    preset = {
      ...preset,
      symbol,
      currency: symbol === "$" ? "USD" : "RMB",
      inputPerM: safeRate(custom.inputPerM, preset.inputPerM),
      cachedInputPerM: safeRate(custom.cachedInputPerM, preset.cachedInputPerM),
      outputPerM: safeRate(custom.outputPerM, preset.outputPerM),
    };
  }
  const total = emptyBucket();
  const residents = new Map<string, ResidentUsageRow>();
  const models = new Map<string, ModelUsageRow>();
  const sessions: SessionUsageRow[] = [];

  if (existsSync(logDir)) {
    const files = readdirSync(logDir)
      .filter((name) => name.startsWith("session-") && name.endsWith(".jsonl"))
      .map((name) => {
        const full = join(logDir, name);
        let mtime = 0;
        try { mtime = statSync(full).mtimeMs; } catch { /* ignore */ }
        return { name, full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, maxFiles);

    for (const file of files) {
      const sessionBucket: SessionUsageRow = { ...emptyBucket(), file: file.name, updatedAt: Math.round(file.mtime) };
      let raw = "";
      try { raw = readFileSync(file.full, "utf8"); } catch { continue; }
      for (const line of raw.split(/\r?\n/)) {
        if (!line.trim()) continue;
        let rec: Record<string, unknown>;
        try { rec = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
        if (filter.slot !== undefined && rec.slot !== filter.slot) continue;
        if (filter.since !== undefined && !(Date.parse(String(rec.ts)) >= filter.since)) continue;
        const type = typeof rec.type === "string" ? rec.type : "";
        const external = type === "driver_result" && rec.ok === true;
        if (!external &&
          type !== "llm_call" &&
          type !== "npc_dialogue" &&
          type !== "npc_call" &&
          type !== "npc_llm_call" &&
          type !== "chronicle_call" &&
          type !== "chronicle_usage" &&
          type !== "designer_call"
        ) continue;
        const resp = rec.response as Record<string, unknown> | undefined;
        const usage = (resp?.usage ?? rec.usage) as Record<string, unknown> | undefined;
        const input = usage?.promptTokens ?? usage?.inputTokens;
        const output = usage?.completionTokens ?? usage?.outputTokens;
        const reported = [input, output].some(v => typeof v === "number" && Number.isFinite(v) && v >= 0);
        if (!reported && !external && !["llm_call","npc_llm_call","designer_call","chronicle_call"].includes(type)) continue;

        const botId = typeof rec.botId === "string" && rec.botId
          ? rec.botId
          : type === "llm_call"
            ? "unknown"
            : type === "designer_call"
              ? "designer"
              : "npc";
        const botName = typeof rec.botName === "string" && rec.botName
          ? rec.botName
          : external ? "外部驱动 · " + botId
          : botId === "npc"
            ? "NPC 对话"
            : botId === "designer"
              ? "语花设计"
              : botId;
        const resKey = `${botId}:${botName}`;
        let resRow = residents.get(resKey);
        if (!resRow) {
          resRow = { ...emptyBucket(), botId, botName };
          residents.set(resKey, resRow);
        }

        const modelName = typeof rec.model === "string" && rec.model ? rec.model : "unknown";
        let modelRow = models.get(modelName);
        if (!modelRow) {
          modelRow = { ...emptyBucket(), model: modelName };
          models.set(modelName, modelRow);
        }
        const cached = num(usage?.cachedPromptTokens ?? usage?.cacheReadTokens ?? usage?.cachedInputTokens);
        for (const bucket of [total, sessionBucket, resRow, modelRow]) {
          if (external) bucket.externalResults++;
          else if (!reported) bucket.missingUsage++;
          else addUsage(bucket, num(input), cached, num(output), num(usage?.reasoningTokens));
        }
      }
      if (sessionBucket.calls || sessionBucket.missingUsage || sessionBucket.externalResults) {
        finalizeBucket(sessionBucket, preset);
        sessions.push(sessionBucket);
      }
    }
  }

  finalizeBucket(total, preset);
  const byResident = [...residents.values()]
    .map((r) => finalizeBucket(r, preset) as ResidentUsageRow)
    .sort((a, b) => b.totalTokens - a.totalTokens);
  const byModel = [...models.values()]
    .map((m) => finalizeBucket(m, preset) as ModelUsageRow)
    .sort((a, b) => b.totalTokens - a.totalTokens);

  return {
    ok: true,
    preset,
    presets: Object.values(PRICING_PRESETS),
    total,
    byResident,
    byModel,
    sessions,
  };
}

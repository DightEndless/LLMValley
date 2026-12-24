// ============================================================
// 配置 —— 用户的 apiKey / model 从这里读
//
// 优先级：环境变量 > config.json > 默认值
// config.json 不进版本库（已在 .gitignore 里）
// ============================================================

import { readFileSync, existsSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { DEFAULT_MAX_TOKENS, LLM_PROTOCOLS, type LLMProtocol, type ReasoningEffort } from "./ai/llm.ts";
import {
  defaultChannelsConfig,
  normalizeChannelsConfig,
  type ChannelsConfig,
} from "./server/channels/types.ts";
export type { ReasoningEffort } from "./ai/llm.ts";

import { userData as ROOT } from "./user-data.ts";
const CONFIG_PATH = join(ROOT, "config.json");
export const LLM_MODES = ["fake", "hybrid", "live"] as const;
export const NPC_LLM_MODES = ["follow", "custom"] as const;
export type NpcLLMMode = (typeof NPC_LLM_MODES)[number];
export const MIN_LLM_TOKENS = 64;
export const MAX_LLM_TOKENS = 131072;
export const DEFAULT_NPC_MAX_TOKENS = 512;

export interface NpcLLMConfig {
  protocol: LLMProtocol;
  baseURL: string;
  apiKey: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  maxTokens?: number;
}

export interface LlmProfilePreset {
  network?:import("./model-network.ts").ModelNetwork;
  id: string;
  name: string;
  protocol: LLMProtocol;
  baseURL: string;
  apiKey: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  maxTokens?: number;
}

export interface AppConfig {
  llm: {
    protocol: LLMProtocol;
    baseURL: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
    network?:import("./model-network.ts").ModelNetwork;
    reasoningEffort: ReasoningEffort;
    mode: (typeof LLM_MODES)[number];
    vision?: boolean;
    npcAiDialogue?: boolean;
    proactiveChat?: boolean;
    npcLlmMode?: NpcLLMMode;
    npcLlm?: NpcLLMConfig;
    /** 可复用的模型配置预设列表（保存协议、URL、Key 与模型名） */
    presets?: LlmProfilePreset[];
    /** NPC 对话绑定的模型预设 ID（留空则按 npcLlmMode 决定） */
    npcPresetId?: string;
    /** 按居民 botId 绑定的模型预设 ID（留空跟随默认主模型） */
    residentModels?: Record<string, string>;
  };
  world: {
    /** 跑多少天后停（0 = 不停） */
    maxDay: number;
    /** 每游戏分钟对应多少真实毫秒（画面用） */
    msPerGameMinute: number;
  };
  channels?: ChannelsConfig;
}

const DEFAULT_NPC_LLM: NpcLLMConfig = {
  protocol: "openai-compatible",
  baseURL: "",
  apiKey: "",
  model: "",
  reasoningEffort: "low",
  maxTokens: DEFAULT_NPC_MAX_TOKENS,
};

const DEFAULT_CONFIG: AppConfig = {
  llm: {
    baseURL: "https://api.deepseek.com/v1",
    apiKey: "",
    model: "deepseek-chat",
    temperature: 0.8,
    maxTokens: DEFAULT_MAX_TOKENS,
    reasoningEffort: "low",
    protocol: "openai-compatible",
    mode: "live",
    vision: false,
    npcAiDialogue: false,
    proactiveChat: true,
    npcLlmMode: "follow",
    npcLlm: { ...DEFAULT_NPC_LLM },
    presets: [],
    npcPresetId: "",
    residentModels: {},
  },
  world: {
    maxDay: 3,
    msPerGameMinute: 50,
  },
};

type ConfigFile = {
  llm?: Omit<Partial<AppConfig["llm"]>, "mode" | "npcLlm"> & {
    mode?: AppConfig["llm"]["mode"] | "full";
    npcLlm?: Partial<NpcLLMConfig>;
  };
  world?: Partial<AppConfig["world"]>;
  channels?: unknown;
};

function readConfigFile(): ConfigFile {
  if (!existsSync(CONFIG_PATH)) return {};
  const file = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
  if (!file || typeof file !== "object" || Array.isArray(file)) throw new Error("config.json 必须是对象");
  return file;
}

export function loadConfig(): AppConfig {
  let file: ConfigFile = {};
  try {
    file = readConfigFile();
  } catch {
    console.warn("[config] config.json 读取失败，使用默认配置");
  }
  const env = process.env;
  const protocol = env.LLM_PROTOCOL ?? file.llm?.protocol;
  const rawMaxTokens = env.LLM_MAX_TOKENS?.trim();
  const maxTokens = rawMaxTokens ? Number(rawMaxTokens) : file.llm?.maxTokens;
  const reasoningEffort = env.LLM_REASONING_EFFORT ?? file.llm?.reasoningEffort;
  const rawNpcMode = env.LLM_NPC_MODE?.trim().toLowerCase() ?? file.llm?.npcLlmMode;
  const rawNpcLlm = file.llm?.npcLlm;
  const npcMaxTokens = rawNpcLlm?.maxTokens;

  return {
    llm: {
      protocol: isLLMProtocol(protocol) ? protocol : DEFAULT_CONFIG.llm.protocol,
      baseURL: env.LLM_BASE_URL ?? file.llm?.baseURL ??
        (!isLLMProtocol(protocol) || protocol === "openai-compatible" ? DEFAULT_CONFIG.llm.baseURL : ""),
      apiKey: env.LLM_API_KEY ?? env.DEEPSEEK_API_KEY ?? file.llm?.apiKey ?? DEFAULT_CONFIG.llm.apiKey,
      model: env.LLM_MODEL ?? file.llm?.model ?? DEFAULT_CONFIG.llm.model,
      temperature: file.llm?.temperature ?? DEFAULT_CONFIG.llm.temperature,
      maxTokens: typeof maxTokens === "number" && Number.isFinite(maxTokens)
        ? Math.max(MIN_LLM_TOKENS, Math.min(MAX_LLM_TOKENS, Math.trunc(maxTokens))) : DEFAULT_CONFIG.llm.maxTokens,
      reasoningEffort: isReasoningEffort(reasoningEffort) ? reasoningEffort : DEFAULT_CONFIG.llm.reasoningEffort,
      network:file.llm?.network,
      mode: isLLMMode(file.llm?.mode) ? file.llm.mode : DEFAULT_CONFIG.llm.mode,
      vision: env.LLM_VISION !== undefined
        ? /^(1|true)$/i.test(env.LLM_VISION)
        : file.llm?.vision === true,
      npcAiDialogue: env.LLM_NPC_DIALOGUE !== undefined
        ? /^(1|true)$/i.test(env.LLM_NPC_DIALOGUE)
        : file.llm?.npcAiDialogue === true,
      proactiveChat: env.LLM_PROACTIVE_CHAT !== undefined
        ? /^(1|true)$/i.test(env.LLM_PROACTIVE_CHAT)
        : file.llm?.proactiveChat !== false,
      npcLlmMode: isNpcLLMMode(rawNpcMode) ? rawNpcMode : "follow",
      npcLlm: {
        protocol: isLLMProtocol(rawNpcLlm?.protocol) ? rawNpcLlm.protocol : DEFAULT_NPC_LLM.protocol,
        baseURL: typeof rawNpcLlm?.baseURL === "string" ? rawNpcLlm.baseURL.trim() : DEFAULT_NPC_LLM.baseURL,
        apiKey: typeof rawNpcLlm?.apiKey === "string" ? rawNpcLlm.apiKey : DEFAULT_NPC_LLM.apiKey,
        model: typeof rawNpcLlm?.model === "string" ? rawNpcLlm.model.trim() : DEFAULT_NPC_LLM.model,
        reasoningEffort: isReasoningEffort(rawNpcLlm?.reasoningEffort)
          ? rawNpcLlm.reasoningEffort
          : DEFAULT_NPC_LLM.reasoningEffort,
        maxTokens: typeof npcMaxTokens === "number" && Number.isFinite(npcMaxTokens)
          ? Math.max(MIN_LLM_TOKENS, Math.min(MAX_LLM_TOKENS, Math.trunc(npcMaxTokens)))
          : DEFAULT_NPC_MAX_TOKENS,
      },
      presets: Array.isArray(file.llm?.presets)
        ? file.llm.presets
            .filter((p): p is LlmProfilePreset => Boolean(p && typeof p === "object" && typeof p.id === "string" && typeof p.name === "string"))
            .map((p) => ({
              id: p.id.trim(),
              name: p.name.trim(),
              protocol: isLLMProtocol(p.protocol) ? p.protocol : "openai-compatible",
              baseURL: typeof p.baseURL === "string" ? p.baseURL.trim() : "",
              apiKey: typeof p.apiKey === "string" ? p.apiKey : "",
              model: typeof p.model === "string" ? p.model.trim() : "",
              reasoningEffort: isReasoningEffort(p.reasoningEffort) ? p.reasoningEffort : "low",
              network:p.network,
              maxTokens: typeof p.maxTokens === "number" && Number.isFinite(p.maxTokens)
                ? Math.max(MIN_LLM_TOKENS, Math.min(MAX_LLM_TOKENS, Math.trunc(p.maxTokens)))
                : DEFAULT_CONFIG.llm.maxTokens,
            }))
            .filter((p) => p.id && p.name)
        : [],
      npcPresetId: typeof file.llm?.npcPresetId === "string" ? file.llm.npcPresetId.trim() : "",
      residentModels:
        file.llm?.residentModels && typeof file.llm.residentModels === "object" && !Array.isArray(file.llm.residentModels)
          ? Object.fromEntries(
              Object.entries(file.llm.residentModels)
                .filter(([k, v]) => typeof k === "string" && typeof v === "string" && v.trim())
                .map(([k, v]) => [k, v.trim()]),
            )
          : {},
    },
    world: {
      maxDay: file.world?.maxDay ?? DEFAULT_CONFIG.world.maxDay,
      msPerGameMinute: file.world?.msPerGameMinute ?? DEFAULT_CONFIG.world.msPerGameMinute,
    },
    channels: normalizeChannelsConfig(file.channels, defaultChannelsConfig()),
  };
}

export function isLLMProtocol(value: unknown): value is LLMProtocol {
  return LLM_PROTOCOLS.some((protocol) => protocol === value);
}

export function isLLMMode(value: unknown): value is AppConfig["llm"]["mode"] {
  return LLM_MODES.some((mode) => mode === value);
}

export function isNpcLLMMode(value: unknown): value is NpcLLMMode {
  return NPC_LLM_MODES.some((mode) => mode === value);
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return value === "low" || value === "medium" || value === "high" || value === "auto";
}

export function saveConfig(patch: Partial<AppConfig["llm"]>): AppConfig {
  const file = readConfigFile();
  const mergedNpcLlm = patch.npcLlm
    ? {
        ...file.llm?.npcLlm,
        ...patch.npcLlm,
        apiKey: patch.npcLlm.apiKey || file.llm?.npcLlm?.apiKey || "",
      }
    : file.llm?.npcLlm;
  const mergedPresets = patch.presets !== undefined
    ? patch.presets.map((p) => {
        const prev = file.llm?.presets?.find((x) => x.id === p.id);
        return { ...p, apiKey: p.apiKey || prev?.apiKey || "" };
      })
    : file.llm?.presets;
  const nextLlm = {
    ...file.llm,
    ...patch,
    ...(mergedNpcLlm ? { npcLlm: mergedNpcLlm } : {}),
    ...(mergedPresets !== undefined ? { presets: mergedPresets } : {}),
  };
  const temp = `${CONFIG_PATH}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify({ ...file, llm: nextLlm }, null, 2) + "\n",
      { encoding: "utf8", mode: 0o600, flag: "wx" });
    renameSync(temp, CONFIG_PATH);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  return loadConfig();
}

export function saveChannelsConfig(patch: unknown): ChannelsConfig {
  const file = readConfigFile();
  const prev = normalizeChannelsConfig(file.channels, defaultChannelsConfig());
  const next = normalizeChannelsConfig(patch, prev);
  const temp = `${CONFIG_PATH}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify({ ...file, channels: next }, null, 2) + "\n",
      { encoding: "utf8", mode: 0o600, flag: "wx" });
    renameSync(temp, CONFIG_PATH);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  return next;
}

export function maskApiKey(key: string): string {
  return key ? (key.length > 8 ? `****${key.slice(-4)}` : "****") : "";
}

/** 第一次运行时生成一份带注释的模板 */
export function ensureConfigTemplate(): string {
  if (existsSync(CONFIG_PATH)) return CONFIG_PATH;
  writeFileSync(
    CONFIG_PATH,
    JSON.stringify(
      {
        _说明: "把 apiKey 换成你自己的。key 不要提交到 git。",
        llm: {
          baseURL: "https://api.deepseek.com/v1",
          apiKey: "在这里填你的 key",
          model: "deepseek-chat",
          temperature: 0.8,
          maxTokens: DEFAULT_CONFIG.llm.maxTokens,
          reasoningEffort: DEFAULT_CONFIG.llm.reasoningEffort,
          protocol: "openai-compatible",
          mode: "live",
          vision: false,
          npcAiDialogue: false,
          proactiveChat: true,
        },
        world: { maxDay: 3, msPerGameMinute: 50 },
      },
      null,
      2,
    ),
    "utf8",
  );
  return CONFIG_PATH;
}

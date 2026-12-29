import { publicResidents } from "../core/public-residents.ts";
import { DecisionBook } from "./decision-book.ts";
import { translateReasoning } from "./translator.ts";
import { festivalForDay } from "../core/calendar.ts";
import { companionScene, recordMoment } from "./companion-scene.ts";
import {visitReflection} from "../core/reflection.ts";
import {orders,proofs,permissions} from "../core/tailoring.ts";
import {designerRequest,pump} from "./designer.ts";
// ============================================================
// Web 服务 —— 保留 HTTP 状态快照，用 SSE 单向推送动作时间线。
// ============================================================

import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { phoneLink, phoneStates } from "./phone-link.ts";
import { readFile } from "node:fs/promises";
import { diagnostics } from "./diagnostics.ts";
import { stripTypeScriptTypes } from "node:module";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { GameWorld, type AgentRunner } from "../core/world.ts";
import { makeWorld, starterBag } from "../data/init-world.ts";
import { makeAgentRunner, type AgentCaller } from "../agent/loop.ts";
import { makeLLMCaller, type LLMUsage, type LLMCaller } from "../ai/llm.ts";
import { createResidentDiaryWriters } from "../ai/diary-writer.ts";
import { defaultRelationship } from "../core/resident-relationships.ts";
import { buildCatchupDigest, catchupCursor, type DigestCursor } from "../core/catchup-digest.ts";
import { summarizeUsageFromLogs } from "./usage-stats.ts";
import { resolveNpcDialogueCaller } from "../ai/npc-dialogue.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { makeHybridLLM } from "../ai/hybrid-llm.ts";
import { loadConfig, saveChannelsConfig, saveConfig } from "../config.ts";
import { ChannelBridge } from "./channels/bridge.ts";
import { pollWechatQrCodeStatus, requestWechatQrCode } from "./channels/adapters/wechat.ts";
import { QqQrBindSession } from "./channels/qq-qr-bind.ts";
import { isChannelId, normalizeChannelsConfig } from "./channels/types.ts";
import { fetchProviderModels, isObject, parseLLMConfig, publicLLMConfig, type RuntimeLLMConfig } from "./llm-config.ts";
import { listenWithPort, validatePort } from "./listen.ts";
import { toRenderWorld } from "../render/export-state.ts";
import {
  listCachedScene3dKeys,
  renderSceneSnapshot,
  renderSceneSvg,
  saveScene3dSnapshotPng,
} from "../render/scene-snapshot.ts";
import { pendingActions, renderPose } from "../render/action-timeline.ts";
import { buildTownBlueprint } from "../data/town.ts";
import { INTERIORS } from "../data/interiors.ts";
import { BEACH, LAKE } from "../data/waterfront.ts";
import { FOREST, MOUNTAIN } from "../data/uplands.ts";
import { MAP_LINKS } from "../core/navigation.ts";
import {
  defaultAppearance,
  validateAppearance,
  normalizeAppearance,
  genderFromAppearance,
} from "../character/appearance.ts";
import {
  applyWardrobeChange,
  extractWardrobeKeys,
  listCachedPortraitIds,
  saveActorPortraitPng,
  saveWardrobeSheetPng,
  type WardrobeCatalogItem,
} from "../character/wardrobe-catalog.ts";
import { commitWardrobeAppearance, evaluateWardrobeCommit } from "../core/culinary.ts";
import { captureImmediateResources } from "../core/resource-timeline.ts";
import { formatClock } from "../core/time.ts";
import { loadFromFile, saveToFile, serializeWorld, replaceSavePayload } from "../core/save.ts";
import { saveHistory } from "../core/save-history.ts";
import { handleTownSaves } from "./town-session.ts";
import { cleanChatText } from "../core/comm.ts";
import { createResident, housingState, reserveArrival } from "../core/residents.ts";
import { arrivalInput } from "../core/new-town.ts";
import { applications } from "./assistant-arrival.ts";
import { agyPath, agyTurn, chatPrompt, createAgyRunner } from "./agy-turn.ts";
import { codexPath, codexTurn } from "./codex-turn.ts";
import { botHousing, homePosition } from "../data/town-life.ts";
import { resolveDynamicDossierStages } from "../data/story-copy.ts";
import type { Bot, BotTraceEntry, Persona, UsageTotals, UserChatMessage, World } from "../types.ts";

import { userData } from "../user-data.ts";
const here = dirname(fileURLToPath(import.meta.url));
// src/server/ → src/ → 项目根
const ROOT_DIR = join(here, "..", "..");
const CLIENT_DIR = join(ROOT_DIR, "client");
const DEFAULT_SPEED = 1;
export const PROTOCOL_VERSION = 1;
const validSpeed = (speed: number) => Number.isFinite(speed) && speed > 0 && speed <= 200;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ts": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

const PERSONA: Persona = {
  name: "居民1",
  background:
    "从城里搬来海湾镇，用全部积蓄买下了这座荒了很久的农场。种过一年阳台，没种过地。",
  traits: ["有点轴", "不爱多说话"],
  speechStyle: "短句，偶尔自嘲",
  likes: ["清早的空气", "把地收拾整齐"],
  dislikes: ["被人催"],
};

// ---------- 游戏状态 ----------

export interface HeartEventPayload {
  eventId: string;
  npcId: string;
  npcName: string;
  botName: string;
  title: string;
  location: string;
  portraitVariant?: "formB" | "default";
  beats: string[];
}

const morningSaves = new WeakMap<GameWorld,{day:number; savedAt?:number; history:boolean}>();
export interface DaySettlementState {
  morningSave?: {day:number; savedAt?:number; history:boolean};
  settledDay: number;
  settledSeason: string;
  nextDay: number;
  nextSeason: string;
  nextWeather: { type: string; temp: number };
  diaries: Array<{ botId: string; botName: string; text: string; events?: string[]; weekly?: string; monthly?: string }>;
  shippingLines: string[];
  highlights: string[];
  morningNotes: string[];
  residents: Array<{ id: string; name: string; wallet: number; energy: number; hp: number }>;
  publicTreasury: number;
  planningState: "idle" | "planning" | "ready";
  nextDayThinkingReady: boolean;
  continueWhenReady?: boolean;
}

export interface ServerState {
  npcCaller?: () => import("../ai/llm.ts").LLMCaller | undefined;
  diagnose?:(record:Record<string,unknown>)=>void;
  journal?:ReturnType<typeof diagnostics>;
  assistant?: {
    slot: string;
    target: string;
    endpoint: ReturnType<typeof import("./resident-mcp.ts").residentEndpoint>;
    manual: boolean;
  };
  delegates?: Map<string,{status:string; used:number; cap:number; stopped:boolean; stop:()=>void}>;
  turnEndpoints?: Map<string,NonNullable<ServerState["assistant"]>["endpoint"]>;
  assistantLocal?: boolean;
  assistantRevision?: string;
  driverWorld?: string;
  world: GameWorld;
  bot: ReturnType<typeof makeWorld>["bots"] extends Map<string, infer B> ? B : never;
  running: boolean;
  /** 冷启动门控：false 表示停留在起始页等待选档/新建后再启动 AI 推进 */
  started: boolean;
  loopActive: boolean;
  /** 日终结算转场状态（非 null 时前端弹出日终结算页） */
  daySettlement: DaySettlementState | null;
  /** 全员已入睡、正在快进晚间日程并撰写晚间日记的过渡状态 */
  settlingNight: { day: number; season: string } | null;
  /** 正式好感心事件剧情卡片（如克莱儿温室揭秘，用户确认后关闭） */
  pendingHeartEvent: HeartEventPayload | null;
  /** 勾选后：进入结算页时自动在后台预跑次日 06:00 思考；默认 false 等用户点击「规划次日行动」 */
  autoPlanNextDay: boolean;
  /** 勾选后：日终结算且次日思考就绪时自动关闭转场继续下一天；默认 false 停在结算页等确认 */
  autoContinueDay: boolean;
  remainingDays?: number;
  /** 游戏分钟 / 真实秒（画面节奏） */
  speed: number;
  /** 当前分钟内已走过的小数部分（[0, 1)，用于同步 60 FPS 前端平滑时钟） */
  clockFraction: number;
  live: boolean;
  currentSlot: string;
  llmConfig: RuntimeLLMConfig;
  activeCallerRef: { current: AgentCaller };
  wrapWorld: (world: World) => GameWorld;
  timelineClients: Set<ServerResponse>;
  /** 仅订阅 user_chat 通道的外部/通信客户端（绝不推 bot_trace），值为可选 botId 过滤 */
  commStreamClients: Map<ServerResponse, string | null>;
  /** 本地内存环形缓冲区：碎碎念与工具 I/O */
  traceRing: BotTraceEntry[];
  decisions: DecisionBook;
  /** 本地实时 Token 与缓存命中累计统计 */
  usageTotals: UsageTotals;
  callAllowance?: number;
  recordUsage:(usage:LLMUsage)=>void;
  /** 优雅保存并关闭本地服务回调 */
  requestShutdown?: () => void;
  /** 社交软件官方机器人双向桥接器（WP-15） */
  channelBridge?: ChannelBridge;
  /** QQ 官方机器人扫码绑定会话（基于腾讯官方 @tencent-connect/qqbot-connector） */
  qqQrBind?: QqQrBindSession;
  /** 前端需要的历史动作事件 */
  recentActions: Array<{ at: number; type: string; desc: string; botId: string }>;
}

let state: ServerState | null = null;

// 静态端点不访问世界，也不为每次请求重新生成或序列化蓝图。
const townBlueprint = buildTownBlueprint();

/** 将后端极简滨水蓝图转换成前端体素积木套件可渲染的丰富材质（shallow/deep water、pier_wood、road_dirt） */
function toFrontendWaterfront(src: typeof BEACH | typeof LAKE) {
  const waterSet = new Set(src.tiles.filter((t) => t.kind === "water").map((t) => `${t.x},${t.y}`));
  const mappedTiles = src.tiles.map((t) => {
    if (t.kind === "boardwalk") return { ...t, kind: "pier_wood" };
    if (t.kind === "path") return { ...t, kind: "road_dirt" };
    if (t.kind === "water") {
      // 靠岸 2 格用浅青蓝浅滩，深处用深蔚蓝
      const nearLand =
        !waterSet.has(`${t.x},${t.y - 1}`) ||
        !waterSet.has(`${t.x},${t.y - 2}`) ||
        (src.id === "lake" &&
          (!waterSet.has(`${t.x - 1},${t.y}`) ||
            !waterSet.has(`${t.x + 1},${t.y}`) ||
            !waterSet.has(`${t.x},${t.y + 1}`)));
      return { ...t, kind: nearLand ? "shallow_water" : "deep_water" };
    }
    return t;
  });
  const mappedProps = src.props.map((p) => {
    if (p.type === "pine") return { ...p, type: "wild_tree" };
    if (p.type === "crab") return { ...p, type: "shell" };
    if (p.type === "orca") return { ...p, type: "boat" };
    return p;
  });
  return { ...src, tiles: mappedTiles, props: mappedProps };
}

const staticMaps = new Map([
  ["/api/town", JSON.stringify(townBlueprint)],
  ["/api/map/town", JSON.stringify(townBlueprint)],
  ["/api/beach", JSON.stringify(BEACH)],
  ["/api/map/beach", JSON.stringify(toFrontendWaterfront(BEACH))],
  ["/api/lake", JSON.stringify(LAKE)],
  ["/api/map/lake", JSON.stringify(toFrontendWaterfront(LAKE))],
  ...[FOREST, MOUNTAIN].flatMap((map) => {
    const json = JSON.stringify(map);
    return [[`/api/${map.id}`, json], [`/api/map/${map.id}`, json]] as const;
  }),
  ["/api/interiors", JSON.stringify({ ok: true, interiors: INTERIORS })],
  ...Object.values(INTERIORS).map((interior) => [`/api/map/${interior.id}`, JSON.stringify(interior)] as const),
  ["/api/maps", JSON.stringify({
    blueprints: {
      town: "/api/town", beach: "/api/beach", lake: "/api/lake", forest: "/api/forest", mountain: "/api/mountain",
      ...Object.fromEntries(Object.keys(INTERIORS).map((id) => [id, `/api/map/${id}`])),
    },
    links: MAP_LINKS,
  })],
]);

interface ServerOptions {
  phonePairing?: boolean;
  port: number;
  autoPort?: boolean;
  host?: string;
  token?: string;
  corsOrigin?: string;
  live: boolean;
  agent?: AgentRunner;
  load?: boolean;
  hybrid?: boolean;
  speed?: number;
  /** true 时启动先进入暂停门控态（running=false, started=false），等网页端选档或点击开始 */
  startPaused?: boolean;
}

const fallback = makeFarmerLLM({ townSocial: true });

function callerFor(config: RuntimeLLMConfig): AgentCaller {
  if (config.mode === "fake") return fallback;
  const llm = makeLLMCaller(config);
  return config.mode === "hybrid" ? makeHybridLLM({ llm, fallback }) : llm;
}

function residentPreset(config: RuntimeLLMConfig, bot: Pick<Bot, "id" | "modelPresetId">) {
  const id = bot.modelPresetId ?? config.residentModels?.[bot.id];
  const preset = id && config.presets?.find(p => p.id === id);
  if (!preset || !preset.model) return;
  const apiKey = preset.apiKey || config.apiKey;
  const baseURL = preset.baseURL || (preset.protocol === "openai-compatible" ? config.baseURL : "");
  if (!apiKey || (preset.protocol === "openai-compatible" && !baseURL)) return;
  return { protocol:preset.protocol, model:preset.model, apiKey, baseURL, id:preset.id,
    temperature:config.temperature, maxTokens:preset.maxTokens ?? config.maxTokens,
    network:preset.network,reasoningEffort:preset.reasoningEffort ?? config.reasoningEffort };
}

export function chronicleRoute(config: RuntimeLLMConfig, bot: Bot) {
  if (config.mode === "fake" || bot.assistantDriver) return;
  const preset = residentPreset(config, bot);
  if (!preset && (bot.modelPresetId ?? config.residentModels?.[bot.id])) return;
  const route = preset ?? config;
  if (!route.apiKey || route.apiKey.includes("在这里填")) return;
  return {model:route.model, call:makeLLMCaller({...route, temperature:0.55, maxTokens:Math.min(route.maxTokens ?? 1024,1024)})};
}

export function resolveBotCaller(
  config: RuntimeLLMConfig,
  bot: Pick<Bot, "id" | "modelPresetId">,
  defaultCaller: AgentCaller,
): { caller: AgentCaller; model: string; protocol: string; presetId: string } {
  if (config.mode === "fake") {
    return { caller: defaultCaller, model: "fake", protocol: "fake", presetId: "" };
  }
  const preset = residentPreset(config, bot);
  if (preset) {
    const llm = makeLLMCaller(preset);
    const caller = config.mode === "hybrid" ? makeHybridLLM({ llm, fallback }) : llm;
    return { caller, model:preset.model, protocol:preset.protocol, presetId:preset.id };
  }
  return { caller: defaultCaller, model: config.model, protocol: config.protocol, presetId: "" };
}

function freshWorld(body: Record<string, unknown> = {}): World | null {
  const persona = { ...PERSONA };
  if (body.residentName !== undefined) {
    if (typeof body.residentName !== "string" || !body.residentName.trim() || body.residentName.trim().length > 32) return null;
    persona.name = body.residentName.trim();
  }
  for (const [key, maxLen] of [["background", 2000], ["speechStyle", 500]] as const) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > maxLen) return null;
    persona[key] = value;
  }
  for (const key of ["traits", "likes", "dislikes"] as const) {
    const value = body[key];
    if (value === undefined) continue;
    if (!Array.isArray(value) || value.length > 8 || !value.every((s) => typeof s === "string" && s.length <= 80)) return null;
    persona[key] = value;
  }
  if (body.appearance !== undefined && !validateAppearance(body.appearance).ok) return null;
  let botAppearance = body.appearance === undefined ? undefined : normalizeAppearance(body.appearance);
  if (!botAppearance && typeof body.outfitPreset === "string" && body.outfitPreset.trim()) {
    const applied = applyWardrobeChange(defaultAppearance(), { preset: body.outfitPreset.trim() });
    if (applied.ok) botAppearance = applied.next;
  }
  const world = makeWorld({ botPersona: persona, botAppearance });
  world.bots.values().next().value!.bag = starterBag().bag;
  return world;
}

function buildWorld({ live, agent, load, hybrid, speed = DEFAULT_SPEED, startPaused = false, token }: ServerOptions): ServerState {
  const llmConfig = loadConfig().llm;
  llmConfig.mode = live
    ? hybrid
      ? "hybrid"
      : agent && llmConfig.mode === "fake"
        ? "live"
        : llmConfig.mode
    : "fake";
  if (llmConfig.mode !== "fake" && !agent && (!llmConfig.apiKey || llmConfig.apiKey.includes("在这里填"))) {
    console.error("⚠️  没有 apiKey，退回假 LLM 模式");
    llmConfig.mode = "fake";
  }
  const activeCallerRef = { current: agent ? fallback : callerFor(llmConfig) };
  const recentActions: ServerState["recentActions"] = [];
  const timelineClients = new Set<ServerResponse>();
  const commStreamClients = new Map<ServerResponse, string | null>();
  const traceRing: BotTraceEntry[] = [];
  const decisions = new DecisionBook();
  const traceSeqRef = { value: 0 };
  const usageTotals: UsageTotals = {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    cachedPromptTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
  };
  const currentSlot = "web";
  const journal=diagnostics(join(userData,"logs"),()=>[token,llmConfig.apiKey,llmConfig.npcLlm?.apiKey,...(llmConfig.presets??[]).map(p=>p.apiKey)]);
  const writeSessionLog=(record:Record<string,unknown>)=>{
    const w=session.world;
    journal.write({slot:session.started?session.currentSlot:null,day:w.day,gameTime:formatClock(w.time),...record});
  };
  const sanitizeMessages = (messages: readonly unknown[]) =>
    messages.map((m) => {
      if (!m || typeof m !== "object") return m;
      const msg = m as Record<string, unknown>;
      if (Array.isArray(msg.images) && msg.images.length > 0) {
        return {
          ...msg,
          images: msg.images.map((img) =>
            typeof img === "object" && img && "data" in img && typeof (img as { data: unknown }).data === "string"
              ? `[image ${(img as { data: string }).data.length} chars]`
              : "[image]"),
        };
      }
      return msg;
    });

  const recordUsage = (usage: LLMUsage) => {
    usageTotals.calls += 1;
    usageTotals.promptTokens += usage.promptTokens;
    usageTotals.completionTokens += usage.completionTokens;
    usageTotals.cachedPromptTokens += usage.cachedPromptTokens ?? 0;
    usageTotals.cacheWriteTokens += usage.cacheWriteTokens ?? 0;
    usageTotals.reasoningTokens += usage.reasoningTokens ?? 0;
    writeSessionLog({ type: "usage_totals", totals: { ...usageTotals } });
    const frame = `event: usage_stats\ndata: ${JSON.stringify(usageTotals)}\n\n`;
    for (const res of timelineClients) writeStream(res, frame);
  };

  // A wakeup keeps its callers and settings for the whole tool conversation.
  const textOnlyModels = new Set<string>();
  // 按发起次数预扣，不依赖供应商是否返回用量；并行居民不能同时拿到最后一份。
  function reserveCall() {
    if (session.callAllowance === undefined) return;
    if (session.callAllowance === 0) throw new Error("本次调用额度已用完，请在控制台调整");
    if (--session.callAllowance === 0) {
      session.running = false;
      publishTimeline(session);
    }
  }
  let callSeq=0,roundSeq=0;
  const npcCaller = (roundId?:number) => {
    const baseNpcLlm = llmConfig.mode !== "fake" && llmConfig.npcAiDialogue
      ? resolveNpcDialogueCaller({...llmConfig,npcPresetId:session.world.townProfile?.npcPresetId ?? llmConfig.npcPresetId}) : undefined;
    const npcDialogueLlm = baseNpcLlm
      ? (async (req) => {
          const startedAt = Date.now();
          const trace={roundId,callId:++callSeq,kind:"npc",model:baseNpcLlm.model};
          try {
            reserveCall();
            const res = await baseNpcLlm({...req,diagnose:event=>writeSessionLog({...event,...trace})});
            if (res.usage) recordUsage(res.usage);
            writeSessionLog({
              type: "npc_llm_call", ...trace,
              durationMs: Date.now() - startedAt,
              messages: sanitizeMessages(req.messages),
              response: { content: res.content, usage: res.usage },
            });
            return res;
          } catch (err) {
            writeSessionLog({ type: "npc_llm_error", ...trace, durationMs: Date.now() - startedAt, error: String(err) });
            throw err;
          }
        }) as LLMCaller
      : undefined;
    return npcDialogueLlm;
  };
  const activeRunner = (kind:string) => {
    const roundId=++roundSeq;
    const vision = llmConfig.vision === true;
    const proactive = llmConfig.proactiveChat !== false;
    const npcDialogueLlm = npcCaller(roundId);
    const baseCaller = activeCallerRef.current;
    const loggedCaller: AgentCaller = llmConfig.mode === "fake"
      ? baseCaller
      : async (req, meta) => {
          const startedAt = Date.now();
          const resolved = resolveBotCaller(llmConfig, meta.bot, baseCaller);
          const trace={roundId,callId:++callSeq,kind,botId:meta.bot.id,botName:meta.bot.name,model:resolved.model};
          const view=!meta.chatOnly&&meta.world instanceof GameWorld?meta.world.expeditionViews.get(meta.bot.id):undefined;
          if(view){
            view.phase="等待响应";
            view.summary=undefined;
            req={...req,previewSummary:text=>{view.summary=text}};
          }
          req={...req,diagnose:event=>{
            if(view){
              const phases:Record<string,string>={headers:"已连接",retry:"重试中","reasoning-delta":"正在思考","tool-input-start":"正在选择行动","text-delta":"正在回复"};
              const phase=phases[String(event.phase)];
              if(phase)view.phase=phase;
            }
            writeSessionLog({...event,...trace});
          }};
          const ticket = decisions.begin(meta.bot, meta.world, resolved.model, !!meta.chatOnly, meta.plan.cursor);
          if (meta.chatOnly) req = { ...req, previewReply: ticket.preview };
          try {
            const key = JSON.stringify([resolved.presetId,resolved.model,resolved.protocol]);
            const withImages = req.messages.some(m => m.images?.length);
            const asText = () => ({ ...req, messages:req.messages.map(m => m.images?.length
              ? {...m,images:undefined,content:"当前模型不支持图片，请按文字信息行动。"} : m) });
            const request = withImages && textOnlyModels.has(key) ? asText() : req;
            let res;
            try {
              reserveCall();
              res = await resolved.caller(request, meta);
            } catch (error) {
              if (!withImages || request !== req ||
                  !/unsupport(?:ed)?[_ ]image|(?:image|vision|图片|图像).{0,60}(?:not supported|unsupported|不支持)|(?:does not support|不支持).{0,60}(?:image|vision|图片|图像)/i.test(String(error))) throw error;
              textOnlyModels.add(key);
              writeSessionLog({type:"vision_unsupported",botId:meta.bot.id,model:resolved.model});
              reserveCall();
              res = await resolved.caller(asText(),meta);
            }
            const u = res.usage;
            ticket.finish(res);
            const cacheHitPct = u && u.promptTokens > 0
              ? Math.round(((u.cachedPromptTokens ?? 0) / u.promptTokens) * 1000) / 10
              : 0;
            writeSessionLog({
              type: "llm_call",...trace,
              day: meta.world.day,
              gameTime: formatClock(meta.world.time),
              chatOnly: Boolean(meta.chatOnly),
              protocol: resolved.protocol,
              presetId: resolved.presetId || undefined,
              durationMs: Date.now() - startedAt,
              messages: sanitizeMessages(req.messages),
              response: { content: res.content, toolCalls: res.toolCalls, usage: u },
              cacheHitPct,
            });
            return { ...res, recordOutcome: ticket.outcome };
          } catch (err) {
            ticket.failed();
            writeSessionLog({
              type: "llm_error",...trace,
              day: meta.world.day,
              gameTime: formatClock(meta.world.time),
              durationMs: Date.now() - startedAt,
              error: String(err),
            });
            throw err;
          }
        };
    return makeAgentRunner({
      llm: loggedCaller,
      visionEnabled: () => vision,
      proactiveChat: () => proactive,
      npcDialogueLlm,
      onTrace: (entry) => {
        const full: BotTraceEntry = { ...entry, seq: ++traceSeqRef.value };
        traceRing.push(full);
        if (traceRing.length > 300) traceRing.splice(0, traceRing.length - 300);
        writeSessionLog({ type: "trace", entry: full });
        const frame = `event: bot_trace\nid: ${full.seq}\ndata: ${JSON.stringify(full)}\n\n`;
        for (const res of timelineClients) writeStream(res, frame);
      },
      onUsage: ({ usage }) => recordUsage(usage),
    });
  };
  const routedAgent: AgentRunner = (...args) => activeRunner(args[3].chatOnly?"chat":"decision")(...args);
  routedAgent.prepare = (...args) => activeRunner("prepare").prepare!(...args);
  routedAgent.draft = (...args) => activeRunner("draft").draft!(...args);
  const computeLookaheadMinutes = (live: boolean, speed: number): number =>
    live ? Math.min(120, Math.max(30, Math.round(30 * speed))) : 0;
  const wrapWorld = (world: World) => new GameWorld(world, {
    onMorning(current) {
      if (session.world !== current || !session.started) return;
      writeSessionLog({type:"morning",treasury:current.farm.publicTreasury});
      if (session.remainingDays !== undefined) {
        session.remainingDays--;
        if (current.townProfile) current.townProfile.remainingDays = session.remainingDays || undefined;
      }
      try {
        morningSaves.set(current,{day:current.day,history:false});
        const payload = serializeWorld(current);
        replaceSavePayload(payload, session.currentSlot);
        morningSaves.set(current,{day:current.day,savedAt:payload.savedAt,history:false});
        saveHistory(session.currentSlot).add(payload);
        morningSaves.set(current,{day:current.day,savedAt:payload.savedAt,history:true});
      } catch (error) {
        console.error("每日存档失败", error);
        writeSessionLog({type:"autosave_error",error:String(error)});
        current.log("narration", "每日存档未完整保存，请检查磁盘空间并手动保存。");
      }
    },
    agent: agent ?? routedAgent,
    onDecision:event=>writeSessionLog({...event,botName:world.bots.get(String(event.botId))?.name}),
    maxDay: 999,
    lookaheadMinutes: computeLookaheadMinutes(llmConfig.mode !== "fake", speed),
    clockSpeed:speed,
    ...createResidentDiaryWriters({
      caller: id => {
        const bot = world.bots.get(id);
        const route = !agent && bot ? chronicleRoute(llmConfig,bot) : undefined;
        if (!route) return;
        return { model:route.model, call: async (req: Parameters<LLMCaller>[0]) => { reserveCall(); return route.call(req); } };
      },
      getPersona: (botId) => world.bots.get(botId)?.persona,
      publicResidents: () => publicResidents(world.bots.values()),
      onUsage: ({ bot, level, usage, model }) => {
        recordUsage(usage);
        writeSessionLog({ type: "chronicle_usage", botId: bot.id, botName: bot.name, level, model, usage });
      },
    }),

    onUserChat: (msg) => {
      writeSessionLog({type:"user_chat",msg});
      const frame = `event: user_chat\nid: ${msg.seq}\ndata: ${JSON.stringify(msg)}\n\n`;
      for (const res of timelineClients) writeStream(res, frame);
      for (const [res, filterBotId] of commStreamClients) {
        if (!filterBotId || filterBotId === msg.botId) writeStream(res, frame);
      }
      if (msg.role === "user" && state?.channelBridge) {
        void state.channelBridge.onPlayerMessage(state.world, msg);
      } else if (msg.role === "aside" && state?.channelBridge) {
        void state.channelBridge.onAside(state.world, msg);
      } else if (msg.role === "bot" && state?.channelBridge) {
        void state.channelBridge.onBotReply(state.world, msg);
      }
    },
    onDiaryWritten: (bot, diary) => {
      if (state?.channelBridge) void state.channelBridge.onDiaryWritten(state.world, bot, diary);
    },
    onGameEvent: (ev) => {
      writeSessionLog({type:"game_event",event:ev});
      if (state && ev.type === "heart_event" && ev.data && typeof ev.data === "object") {
        state.pendingHeartEvent = ev.data as unknown as HeartEventPayload;
        publishTimeline(state);
      }
      if (state?.channelBridge) void state.channelBridge.onWorldEvent(state.world, ev);
    },

    onEvent: (ev,current) => {
      if(current===session.world && ev.type!=="npc_schedule" && ev.type!=="npc_arrive"){
        const resources=[...current.bots.values()].map(b=>({id:b.id,wallet:b.wallet,bag:b.bag.map(i=>[i.id,i.count])}));
        writeSessionLog({type:ev.type,action:ev.type==="action_done"?ev.action.type:undefined,event:ev,
          treasury:current.farm.publicTreasury,resources});
      }
      if (ev.type === "action_done" && !(ev.action.interaction?.kind==="resident-gold-gift" && ev.action.interaction.delivered)) {
        recentActions.push({
          at: ev.at,
          botId: ev.bot,
          type: ev.action.type,
          desc: ev.action.desc ?? ev.action.target ?? "",
        });
        if (recentActions.length > 200) recentActions.shift();
      }
    },
  });

  const world = wrapWorld(load ? loadFromFile(currentSlot) : freshWorld()!);
  const session: ServerState = {
    world, bot: world.bots.values().next().value!, running: !startPaused, started: !startPaused, loopActive: false,
    daySettlement: null, settlingNight: null, pendingHeartEvent: null, autoPlanNextDay: false, autoContinueDay: false,
    speed, clockFraction: 0,
    live: llmConfig.mode !== "fake", timelineClients, commStreamClients, traceRing, decisions, usageTotals, recordUsage,
    recentActions, currentSlot, llmConfig, activeCallerRef, wrapWorld,
    diagnose:writeSessionLog,journal, npcCaller,
  };
  return session;
}

function exactTime(s: ServerState): number {
  return s.world.time + Math.max(0, Math.min(0.999, s.clockFraction));
}

function isWorldThinking(s: ServerState): boolean {
  return s.world.plan !== null;
}

function isWorldPrefetching(s: ServerState): boolean {
  return s.world.plan === null && s.world.thinkingBots.size > 0;
}

function buildDaySettlement(
  world: GameWorld,
  settledDay: number,
  settledSeason: string,
  prevLogCount: number,
  prevEventCount: number,
): DaySettlementState {
  const bots = [...world.bots.values()];
  const diaries = bots.map((b) => {
    const d = b.diary.find((entry) => entry.day === settledDay) ?? b.diary.at(-1);
    const w = b.weeklyChronicles?.find((entry) => entry.toDay === settledDay);
    const m = b.monthlyChronicles?.find((entry) => entry.toDay === settledDay);
    return {
      botId: b.id,
      botName: b.name,
      text: d?.text ?? "今天平稳度过，没有额外记录。",
      ...(d?.events?.length ? { events: [...d.events] } : {}),
      ...(w ? { weekly: w.text } : {}),
      ...(m ? { monthly: m.text } : {}),
    };
  });
  const dayStartMin = (settledDay - 1) * 1440;
  const dayEndMin = settledDay * 1440;
  const newEvents = world.events.slice(prevEventCount);
  const shippingLines = newEvents
    .filter((ev) => ev.type === "shipping_settled" || ev.type === "automation_settled")
    .map((ev) => ev.text);
  const highlights = world.events
    .filter((ev) =>
      ev.at >= dayStartMin &&
      ev.at <= dayEndMin &&
      (ev.category === "milestone" ||
        ev.type === "shared_activity_completed" ||
        ev.type === "compendium_new" ||
        ev.type === "mine_delve" ||
        ev.type === "mine_faint"),
    )
    .slice(-10)
    .map((ev) => (ev.bot ? `${ev.bot}：${ev.text}` : ev.text));
  const morningNotes = world.logs
    .slice(prevLogCount)
    .filter((l) => l.type === "narration")
    .map((l) => l.text)
    .slice(0, 12);
  return {
    settledDay,
    morningSave: morningSaves.get(world),
    settledSeason,
    nextDay: world.day,
    nextSeason: world.season,
    nextWeather: { ...world.weather },
    diaries,
    shippingLines,
    highlights,
    morningNotes,
    residents: bots.map((b) => ({
      id: b.id,
      name: b.name,
      wallet: Math.round(b.wallet),
      energy: Math.round(b.energy),
      hp: Math.round(b.hp),
    })),
    publicTreasury: Math.max(0, Math.floor(world.farm.publicTreasury ?? 0)),
    planningState: "idle",
    nextDayThinkingReady: false,
  };
}

async function runNextDayPlanning(s: ServerState): Promise<void> {
  const settlement = s.daySettlement;
  if (!settlement || settlement.planningState !== "idle") return;
  const world = s.world;
  settlement.planningState = "planning";
  publishTimeline(s);
  try {
    while (s.world === world && s.world.nextStepAt === s.world.time) {
      const wakeStep = s.world.step();
      if (s.world.plan) publishTimeline(s);
      await wakeStep;
      if (s.world.queue.some((ev) => ev.type === "action_done")) break;
    }
  } catch (err) {
    console.error("次日清晨预思考出错：", err);
  }
  if (s.daySettlement === settlement && s.world === world) {
    settlement.planningState = "ready";
    settlement.nextDayThinkingReady = true;
    if (s.autoContinueDay || settlement.continueWhenReady) {
      s.daySettlement = null;
    }
    publishTimeline(s);
    if (!s.daySettlement && s.running) void gameLoop(s);
  }
}

function timelineFrame(s: ServerState) {
  return {
    protocolVersion: PROTOCOL_VERSION,
    time: s.world.time,
    exactTime: exactTime(s),
    started: s.started,
    running: s.running,
    speed: s.speed,
    thinking: isWorldThinking(s),
    prefetching: isWorldPrefetching(s),
    thinkingBots: [...s.world.thinkingBots],
    daySettlement: s.daySettlement,
    settlingNight: s.settlingNight,
    heartEvent: s.pendingHeartEvent,
    autoPlanNextDay: s.autoPlanNextDay,
    autoContinueDay: s.autoContinueDay,
    remainingDays: s.remainingDays,
    bots: [...s.world.bots.values()].map((bot) => ({ id: bot.id, ...renderPose(s.world, bot) })),
    actions: pendingActions(s.world),
  };
}

function writeStream(res: ServerResponse, data: string): void {
  // 慢客户端或同刻突发多条日程推送时不累积历史帧，也不误杀正常连接。
  if (res.destroyed || res.writableNeedDrain) return;
  res.write(data);
}

function publishTimeline(s: ServerState, event: "timeline" | "clock" = "timeline"): void {
  if (!s.timelineClients.size) return;
  const data = event === "timeline" ? timelineFrame(s) : {
    protocolVersion: PROTOCOL_VERSION,
    time: s.world.time,
    exactTime: exactTime(s),
    started: s.started,
    running: s.running,
    speed: s.speed,
    thinking: isWorldThinking(s),
    prefetching: isWorldPrefetching(s),
    thinkingBots: [...s.world.thinkingBots],
  };
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of s.timelineClients) writeStream(res, frame);
}

function openTimeline(s: ServerState, res: ServerResponse): void {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    "x-accel-buffering": "no",
  });
  const heartbeat = setInterval(() => writeStream(res, ": heartbeat\n\n"), 15000);
  res.once("close", () => {
    clearInterval(heartbeat);
    s.timelineClients.delete(res);
  });
  s.timelineClients.add(res);
  writeStream(res, `event: timeline\ndata: ${JSON.stringify(timelineFrame(s))}\n\n`);
}

function openCommStream(s: ServerState, res: ServerResponse, afterSeq: number, botId?: string | null): void {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    "x-accel-buffering": "no",
  });
  const heartbeat = setInterval(() => writeStream(res, ": heartbeat\n\n"), 15000);
  res.once("close", () => {
    clearInterval(heartbeat);
    s.commStreamClients.delete(res);
  });
  s.commStreamClients.set(res, botId ?? null);
  writeStream(res, `event: ready\ndata: ${JSON.stringify({ ok: true, protocolVersion: PROTOCOL_VERSION })}\n\n`);
  for (const msg of s.world.userChats) {
    if (msg.seq <= afterSeq) continue;
    if (botId && msg.botId !== botId) continue;
    writeStream(res, `event: user_chat\nid: ${msg.seq}\ndata: ${JSON.stringify(msg)}\n\n`);
  }
}

// ---------- 后台推进 ----------
//
// ★ 关键：必须节流。
//   DES 的事件是「跳跃」的（一个 sleep 就跳 8 小时），如果按事件数推进，
//   几秒钟就会跑完几百天，画面完全没法看。
//   所以按「游戏时间 / 真实时间」的速率来控：跑快了就等一等。
//
//   行走与钓鱼按速度推进；没有这两类动作时保留长空档跳时。

async function gameLoop(s: ServerState): Promise<void> {
  // 挂起的 step 或节流等待还属于原循环，快速暂停再继续时复用它。
  if (s.loopActive) return;
  s.loopActive = true;
  let lastReal = performance.now();
  let fraction = 0;
  try {
    while (s.running) {
      if (s.daySettlement) {
        await sleep(120);
        lastReal = performance.now();
        continue;
      }
      const world = s.world;
      void pump(s);
      const next = world.nextStepAt;
      if (next === undefined) {
        await sleep(300);
        lastReal = performance.now();
        continue;
      }

      // 只要有居民清醒，时钟按固定速率 s.speed 均匀走钟（不跳白天空档）；
      // 全员入睡后快速过渡到次日 06:00，避免黑屏干等。
      const bots = [...world.bots.values()];
      const allAsleep = bots.length > 0 && bots.every((bot) => bot.asleep);
      if (allAsleep) {
        if (!s.settlingNight || s.settlingNight.day !== world.day) {
          s.settlingNight = { day: world.day, season: world.season };
          publishTimeline(s);
        }
      } else if (s.settlingNight) {
        s.settlingNight = null;
        publishTimeline(s);
      }
      const playing = !allAsleep;
      if (playing && next > s.world.time) {
        const tick = performance.now();
        await sleep(50);
        if (!s.running) break;
        // A resident may have queued an immediate wakeup while the clock was waiting.
        if (s.world !== world) {
          fraction = 0;
          s.clockFraction = 0;
          continue;
        }
        if (world.nextStepAt !== next) continue;
        fraction += (performance.now() - tick) * s.speed / 1000;
        const minutes = Math.floor(fraction);
        fraction -= minutes;
        // 只推进到事件之前。到边界仍交给 DES，动作切换与时间一起提交。
        if (s.world.time + minutes < next) {
          s.clockFraction = fraction;
          if (minutes) {
            s.world.advanceClock(s.world.time + minutes);
            publishTimeline(s, "clock");
          }
          continue;
        }
        fraction += s.world.time + minutes - next;
        s.clockFraction = Math.max(0, Math.min(0.999, fraction));
      }

      const before = s.world.time;
      const beforeDay = s.world.day;
      const beforeSeason = s.world.season;
      const beforeLogCount = s.world.logs.length;
      const beforeEventCount = s.world.events.length;
      try {
        const step = s.world.step();
        if (s.world.plan) publishTimeline(s);
        await step;
      } catch (err) {
        console.error("世界推进出错：", err);
        await sleep(1000);
        continue;
      }
      // 刚跨越到新的一天（daily_tick 结算完成）：立刻弹出日终结算转场页；仅在开启「自动规划」或「自动继续」时立刻后台跑次日 06:00 思考
      if (s.world === world && s.world.day > beforeDay) {
        s.settlingNight = null;
        s.daySettlement = buildDaySettlement(s.world, beforeDay, beforeSeason, beforeLogCount, beforeEventCount);
        const reachedLimit = s.remainingDays === 0;
        if (reachedLimit) {
          s.autoContinueDay = false;
          s.remainingDays = undefined;
        }
        fraction = 0;
        s.clockFraction = 0;
        publishTimeline(s);
        if (s.callAllowance !== 0 && !reachedLimit && (s.autoPlanNextDay || s.autoContinueDay)) {
          void runNextDayPlanning(s);
        }
        lastReal = performance.now();
        continue;
      }
      // 同刻（如 06:30 / 12:00）多名 NPC 同步切换日程时合并尾部广播，避免瞬间刷爆 SSE
      if (s.world.nextStepAt !== s.world.time) {
        publishTimeline(s);
      }

      const advanced = s.world.time - before;
      if (playing) {
        lastReal = performance.now();
        continue;
      }
      fraction = 0;
      s.clockFraction = 0;
      // 全员已入睡时前端已显示夜幕过渡页，不再逐跳等待 1.2s，直接收束至 22:00 写日记并进入日终结算
      if (allAsleep) {
        lastReal = performance.now();
        continue;
      }
      if (advanced <= 0) continue;

      // 单次最多等 1.2 秒，避免 sleep 事件把画面冻住十几秒
      const wait = Math.min((advanced / s.speed) * 1000, 1200);
      const deficit = wait - (performance.now() - lastReal);

      if (deficit > 0) await sleep(deficit);
      lastReal = performance.now();
    }
  } finally {
    s.loopActive = false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, Math.max(0, ms)));
}

// ---------- HTTP ----------

function json(res: ServerResponse, data: unknown, code = 200): void {
  if(code===200)data=phoneStates.get(res)?.(data)??data;
  const body = JSON.stringify(data);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

async function serveStatic(res: ServerResponse, urlPath: string): Promise<void> {
  // /assets/... 从项目根的 assets/ 取，其余从 client/
  const isAsset = urlPath.startsWith("/assets/");
  const rel = urlPath.replace(/\.\./g, "").replace(/^\/+/, "");
  const generated = /^assets\/(wardrobe|scene-snapshots)\//.test(rel);
  const path = isAsset ? join(generated ? userData : ROOT_DIR, rel) : join(CLIENT_DIR, rel || "index.html");
  const isTs = path.endsWith(".ts");

  let body: string | Buffer;
  try {
    const raw = await readFile(path);
    body = isTs ? stripTypeScriptTypes(raw.toString("utf8"), { mode: "transform" }) : raw;
  } catch (err) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end(`404 ${rel}`);
    return;
  }

  res.writeHead(200, {
    "content-type": MIME[extname(path)] ?? "application/octet-stream",
    "cache-control": isAsset ? "public, max-age=3600" : "no-store",
  });
  res.end(body);
}

const companionWorlds = new WeakMap<GameWorld, string>();
function residentSummary(world: GameWorld, bot: Bot) {
  return { id: bot.id, name: bot.name, housing: botHousing(bot).kind, homeAssignment: botHousing(bot), home: homePosition(bot,world.farmUpgrades.includes("house_upgrade")),
    position: renderPose(world, bot), appearance: bot.appearance };
}

function matchesToken(expected: Buffer, candidate: string | null | undefined): boolean {
  if (candidate == null) return false;
  const actual = Buffer.from(candidate, "utf8");
  return actual.length === expected.length && timingSafeEqual(expected, actual);
}

function trustedConfigOrigin(req: IncomingMessage, corsOrigin: string) {
  const origin = req.headers.origin;
  if (!origin || origin === corsOrigin && corsOrigin !== "*") return true;
  try {
    const url = new URL(origin);
    return (url.protocol === "http:" || url.protocol === "https:") && url.host === req.headers.host &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

function replaceWorld(state: ServerState, world: GameWorld, slot: string): void {
  if (state.world !== world) {
    state.driverWorld = randomUUID();
    state.assistantRevision = randomUUID();
    stopDelegates(state);
    if (state.assistant?.manual) revokeAssistant(state);
  }
  if (state.world !== world) state.world.retireControls();
  state.world = world;
  state.bot = world.bots.values().next().value!;
  state.currentSlot = slot;
  state.callAllowance = undefined;
  state.clockFraction = 0;
  state.daySettlement = null;
  const days = world.townProfile?.remainingDays;
  state.remainingDays = days && Number.isSafeInteger(days) && days > 0 ? days : undefined;
  state.autoContinueDay = state.remainingDays !== undefined;
  state.autoPlanNextDay = world.townProfile?.autoPlanNextDay ?? state.autoContinueDay;
  state.settlingNight = null;
  state.pendingHeartEvent = null;
  state.recentActions.length = 0;
  state.traceRing.length = 0;
  state.decisions.clear();
  Object.assign(state.usageTotals, {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    cachedPromptTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
  });
  publishTimeline(state);
  const resetFrame = `event: chat_reset\ndata: ${JSON.stringify({ slot })}\n\n`;
  const usageFrame = `event: usage_stats\ndata: ${JSON.stringify(state.usageTotals)}\n\n`;
  for (const res of state.timelineClients) {
    writeStream(res, resetFrame);
    writeStream(res, usageFrame);
  }
}

function llmConfigWithResidents(state: ServerState, config: RuntimeLLMConfig) {
  const validPresetIds = new Set((config.presets ?? []).map((p) => p.id));
  const residents = [...state.world.bots.values()].map((b) => {
    const raw = b.modelPresetId ?? config.residentModels?.[b.id] ?? "";
    const job=state.delegates?.get(b.id);
    return { id:b.id, name:b.name, userBond:b.persona.userBond, modelPresetId:validPresetIds.has(raw)?raw:"",
      assistantModel:b.assistantModel, driver:b.assistantDriver, connected:!!job && !job.stopped, driverError:job?.stopped ? job.status : undefined };
  });
  return {
    ...publicLLMConfig(config),
    npcPresetId:state.world.townProfile?.npcPresetId ?? config.npcPresetId ?? "",
    started: state.started,
    currentSlot: state.currentSlot,
    residents,
  };
}

async function handleLLMConfig(state: ServerState, req: IncomingMessage, res: ServerResponse, probe: boolean): Promise<void> {
  if (!probe && req.method === "GET") return json(res, llmConfigWithResidents(state, state.llmConfig));
  if (req.method !== "POST") {
    res.setHeader("allow", probe ? "POST" : "GET, POST");
    return json(res, { ok: false, error: "此端点不支持该请求方法" }, 405);
  }
  const input = await readJson(req, {});
  if (!probe && input && typeof input === "object" && "userBond" in input) {
    const {slot, botId, userBond} = input as Record<string,unknown>;
    const bot = typeof botId === "string" && state.world.bots.get(botId);
    if (!state.started || slot !== state.currentSlot || !bot) return json(res,{ok:false,error:"请重新选择存档与居民"},409);
    if (typeof userBond !== "string" || !userBond.trim() || userBond.length > 200)
      return json(res,{ok:false,error:"请填写 1 至 200 字的关系描述"},400);
    if (state.world.plan || state.world.settlingDay) return json(res,{ok:false,error:"正在安排动作或结算，请稍后再保存"},409);
    const previous = bot.persona.userBond;
    bot.persona.userBond = userBond.trim();
    try { saveToFile(state.world, state.currentSlot); }
    catch {
      bot.persona.userBond = previous;
      return json(res,{ok:false,error:"关系未能写入存档"},500);
    }
    return json(res,llmConfigWithResidents(state,state.llmConfig));
  }
  const candidate = parseLLMConfig(input, state.llmConfig, { probe });
  if ("error" in candidate) return json(res, { ok: false, error: candidate.error }, 400);
  const { config, patch, persist, target } = candidate;
  if (probe) {
    const start = performance.now();
    try {
      const useCustomNpc = target === "npc" && config.npcLlmMode === "custom";
      const probeFake = !useCustomNpc && config.mode === "fake";
      const probeConfig = useCustomNpc
        ? { ...config.npcLlm!, maxTokens: 512 }
        : { ...config, maxTokens: target === "npc" ? 512 : 1024 };
      const reply = probeFake ? "OK" : (await makeLLMCaller(probeConfig)({
        messages: [{ role: "user", content: "Reply OK" }], tools: [],
      })).content;
      if (!reply?.trim()) return json(res, { ok: false, error: "模型返回空回复" });
      let safeReply = reply;
      for (const secret of [config.apiKey, config.npcLlm?.apiKey]) {
        if (secret) safeReply = safeReply.split(secret).join("****");
      }
      return json(res, { ok: true, latencyMs: Math.round(performance.now() - start), reply: safeReply });
    } catch (error) {
      const status = error instanceof Error && /^LLM HTTP \d{3}$/.test(error.message) ? error.message : null;
      return json(res, { ok: false, error: status ?? (config.network?.proxy?"代理连接测试失败，请检查代理端口和模型配置":"模型连接测试失败，请检查服务地址、模型及凭据") });
    }
  }
  const caller = callerFor(config);
  if (persist) {
    try {
      saveConfig(patch);
    } catch {
      return json(res, { ok: false, error: "无法更新 config.json，运行中配置未更改" }, 500);
    }
  }
  if (JSON.stringify(state.llmConfig.presets)!==JSON.stringify(config.presets) ||
      state.llmConfig.apiKey!==config.apiKey || state.llmConfig.baseURL!==config.baseURL) {
    permissions.delete(state.world);
  }
  Object.assign(state.llmConfig, config);
  if (state.world.townProfile && patch.vision !== undefined) state.world.townProfile.vision = config.vision;
  if(state.world.townProfile && patch.npcPresetId!==undefined && patch.presets===undefined)
    state.world.townProfile.npcPresetId=config.npcPresetId??"";
  if (patch.residentModels !== undefined || patch.presets !== undefined) {
    const validPresetIds = new Set((config.presets ?? []).map((p) => p.id));
    for (const bot of state.world.bots.values()) {
      const assigned = patch.residentModels !== undefined
        ? (config.residentModels?.[bot.id] ?? "")
        : (bot.modelPresetId ?? "");
      bot.modelPresetId = assigned && validPresetIds.has(assigned) ? assigned :
        patch.residentModels !== undefined || bot.modelPresetId==="" ? "" : undefined;
    }
  }
  state.activeCallerRef.current = caller;
  state.live = config.mode !== "fake";
  state.world.setLookaheadMinutes(state.live ? Math.min(120, Math.max(30, Math.round(30 * state.speed))) : 0,{speed:state.speed});
  return json(res, llmConfigWithResidents(state, config));
}

export function stopDelegates(s: ServerState) {
  for (const delegate of s.delegates?.values() ?? []) delegate.stop();
  s.delegates?.clear();
}

export async function delegateResident(state: ServerState, target:string, exe:string, url:string, trial:boolean, run = agyTurn, compact = true, model = "") {
  const world = state.world;
  const bot = world.bots.get(target)!;
  const { residentEndpoint } = await import("./resident-mcp.ts");
  if (world !== state.world || !state.started || world.residentOnline(target) || state.assistant?.target === target ||
      state.delegates?.get(target)?.stopped === false) return false;
  const endpoints = state.turnEndpoints ??= new Map();
  const delegates = state.delegates ??= new Map();
  const driver = run === codexTurn ? "codex" : "agy";
  const runner = run === agyTurn ? createAgyRunner() : undefined;
  const invoke = runner?.run ?? run;
  const log=(type:string,details:Record<string,unknown>={})=>{
    if(state.world===world) state.diagnose?.({type,driver,botId:target,model,...details});
  };
  log("driver_connect");
  const native = { driver,status:"等待居民醒来", used:0, cap:trial ? 1 : 0, stopped:false,
    stop() {
      log("driver_stop",{status:native.status});
      native.stopped = true;
      runner?.close();
      if (delegates.get(target) === native) {
        world.setResidentDriver(target);
      }
    }
  };
  delegates.set(target,native);
  if (!trial) {
    if (bot.assistantDriver !== driver || bot.assistantModel !== model || !bot.driverBinding) bot.driverBinding=randomUUID();
    bot.assistantDriver=driver;
    bot.assistantModel=model || undefined;
  }
  world.setResidentDriver(target, async (view,signal,ahead,context) => {
    if (native.stopped || signal.aborted || !state.started || world !== state.world ||
        (state.daySettlement && !state.autoContinueDay && !state.daySettlement.continueWhenReady) ||
        (trial && (ahead || native.used))) return;
    const key = randomUUID();
    const slot = state.currentSlot;
    const started=Date.now();
    log("driver_wake",{ahead});
    const committed=Promise.withResolvers<void>();
    const turnId = native.used + 1;
    const socialObs: import("./resident-mcp.ts").DriverSocialObs = { shown: [], repliedThreads: [] };
    const draft: import("./resident-mcp.ts").DraftTurn = {ahead,compact,agy:!!runner && !trial,
      turnId, socialObs,
      onCommitted:runner && !trial ? committed.resolve : undefined,
      context, proactive: () => state.llmConfig?.proactiveChat !== false,
      vision: state.llmConfig?.vision === true, npc: state.npcCaller?.(),
      trace:(action,result)=>log("driver_rehearsal",{action,result,ok:result.ok}),
      report(status,failed) {
      log("driver_result",{status,ok:!failed});
      native.status = failed ? "计划未执行：" + status : trial ? "试运行结束" : status;
      if (trial) native.stop();
    }};
    const endpoint = residentEndpoint({world:view,currentSlot:slot,started:true,running:true},slot,target,key,draft);
    endpoints.set("Bearer " + key,endpoint);
    native.used++;
    native.status = ahead ? "正在预想下一步" : "正在安排生活";
    let failed=false;
    let errorMessage="";
    try {
      if (runner) {
        const prompt=compact && !trial ? (await import("./agy-turn.ts")).stagedPrompt : undefined;
        const ending=runner.run(exe,url,key,signal,false,model,prompt,()=>{
          if (draft.intent || native.stopped || signal.aborted || !state.started ||
              state.world!==world || state.currentSlot!==slot || !state.running) return false;
          log("driver_reminder",{durationMs:Date.now()-started});
          return true;
        });
        await Promise.race([ending,committed.promise]);
        if(draft.intent)void ending.catch(error=>log(signal.aborted?"driver_close_cancel":"driver_close_error",{
          ahead,durationMs:Date.now()-started,
          error:error instanceof Error ? error.message.replaceAll(key,"[redacted]").slice(0,180) : "AGY 收尾异常"
        }));
      } else await invoke(exe,url,key,signal,false,model);
      if (signal.aborted || native.stopped) return;
      if (!draft.intent) throw Error("未收到计划，请检查连接后重试");
      native.status = "计划已备好";
      log("driver_ready",{durationMs:Date.now()-started});
      return draft.intent;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error ?? "");
      if (!signal.aborted) {
        failed=true;
        native.status = error instanceof Error ? error.message : "客户端异常";
        native.stop();
      }
    } finally {
      endpoints.delete("Bearer " + key);
      const endReason = draft.intent ? "committed"
        : failed && /超时|timeout/i.test(errorMessage) ? "timeout"
        : failed && /未收到计划/.test(errorMessage) ? "no_plan"
        : failed ? "error"
        : signal.aborted ? "aborted"
        : native.stopped ? "stopped" : "cancelled";
      const shownThreads = [...new Set(socialObs.shown.map((s) => s.threadId))];
      const unrepliedThreads = shownThreads.filter((tid) => !socialObs.repliedThreads.includes(tid));
      const socialStatus = shownThreads.length === 0
        ? "no_calls"
        : unrepliedThreads.length === 0
          ? "replied"
          : endReason === "committed"
            ? "seen_unreplied"
            : "interrupted_before_reply";
      log("driver_social_obs", {
        turnId,
        ahead,
        endReason,
        socialStatus,
        shown: socialObs.shown,
        repliedThreads: socialObs.repliedThreads,
      });
      if(failed || signal.aborted || !draft.intent) log(failed?"driver_error":"driver_cancel",{durationMs:Date.now()-started,status:native.status,endReason});
      endpoint.close();
    }
  },trial ? undefined : async signal=>{
    const slot=state.currentSlot;
    const valid=()=>!signal.aborted && !native.stopped && state.started && state.world===world && state.currentSlot===slot;
    await new Promise(resolve=>setTimeout(resolve,350));
    const {unreadUserMessages}=await import("../core/comm.ts");
    const {initialMessages}=await import("../agent/loop.ts");
    const {toolReplyUser}=await import("../agent/tools.ts");
    const batch=unreadUserMessages(world,target);
    if(!valid() || !batch.length) return false;
    const chat:NonNullable<import("./resident-mcp.ts").DraftTurn["chat"]>={
      context:initialMessages(bot,world,world.decisionPlan(),{chatOnly:true}).messages.map(m=>m.content)
    };
    const key=randomUUID();
    const endpoint=residentEndpoint(state,slot,target,key,{chat,ahead:false,report:()=>{}});
    endpoints.set("Bearer "+key,endpoint);
    try {
      log("driver_chat",{count:batch.length});
      await invoke(exe,url,key,signal,false,model,chatPrompt);
      if(!valid() || !chat.text || !batch.every(m=>unreadUserMessages(world,target).includes(m))) return false;
      if(!toolReplyUser({world,bot,plan:world.decisionPlan(),chatOnly:true,incoming:batch},{text:chat.text}).ok) return false;
      for(const m of batch) m.delivered=true;
      return true;
    } catch {
      if(valid()) {native.status="聊天未完成，来信已保留"; log("driver_chat_error",{});native.stop();}
      return false;
    } finally {
      endpoints.delete("Bearer "+key);
      endpoint.close();
    }
  });
  return true;
}

function revokeAssistant(s: ServerState) {
  s.assistant?.endpoint.close();
  s.assistant = undefined;
  applications.delete(s.world);
  s.assistantRevision = randomUUID();
}

async function handle(
  state: ServerState, req: IncomingMessage, res: ServerResponse, token: Buffer | undefined, corsOrigin: string,
  phone?: ReturnType<typeof phoneLink>,
  pairedPhone = false,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = url.pathname;

  // ---------- API / Bridge ----------
  if (p.startsWith("/api/") || p.startsWith("/v1/")) {
    if (corsOrigin) res.setHeader("access-control-allow-origin", corsOrigin);
    res.setHeader("access-control-allow-headers", "Authorization, Content-Type");
    res.setHeader("access-control-allow-methods", "GET, POST, HEAD, OPTIONS");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (p === "/api/health") {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.setHeader("allow", "GET, HEAD");
        return json(res, { error: "此端点只支持 GET 和 HEAD" }, 405);
      }
      return json(res, {
        ok: true, protocolVersion: PROTOCOL_VERSION, authRequired: Boolean(token),
        live: state.live, running: state.running, speed: state.speed,
      });
    }

    if (token) {
      const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization?.trim() ?? "")?.[1]?.trim();
      if (!matchesToken(token, bearer) && !matchesToken(token, url.searchParams.get("token"))) {
        return json(res, {
          ok: false, error: "需要有效的访问令牌（token）", code: "UNAUTHORIZED", protocolVersion: PROTOCOL_VERSION,
        }, 401);
      }
    }
  }

  const desktop = !!token && !!phone && process.platform === "win32" && req.socket.remoteAddress === "127.0.0.1";
  if (p === "/api/decisions" || p === "/api/impressions") {
    const host = req.headers.host;
    res.setHeader("Cache-Control", "no-store");
    const phoneRead = pairedPhone && p === "/api/decisions" && req.method === "GET";
    if (!phoneRead && (!state.assistantLocal || req.socket.remoteAddress !== "127.0.0.1" ||
        !["127.0.0.1:" + req.socket.localPort, "localhost:" + req.socket.localPort].includes(host ?? "") ||
        req.headers.forwarded || req.headers["x-forwarded-for"] || req.headers["x-forwarded-host"] ||
        (req.headers.origin && req.headers.origin !== "http://" + host && !(token && req.headers.origin === corsOrigin))))
      return json(res, {error:"仅限本机"}, 403);
    if (p === "/api/impressions") {
      const world = state.world;
      if (!state.started) return json(res, {error:"请先进入小镇"}, 409);
      const revision = state.driverWorld ??= randomUUID();
      if (req.method === "GET") {
        const residents = [...world.bots.values()];
        const pairs = residents.flatMap(bot => residents.filter(peer => peer !== bot).map(peer => ({
          botId: bot.id, peerId: peer.id, from: bot.name, to: peer.name,
          impression: bot.residentRelationships?.[peer.id]?.impression ?? "",
        })));
        return json(res, {revision, pairs});
      }
      if (req.method !== "POST") return json(res, {error:"不支持此操作"}, 405);
      const body = await readJson(req);
      if (!isObject(body) || body.revision !== revision || state.world !== world || !state.started)
        return json(res, {error:"存档已切换，请重新打开设置"}, 409);
      const bot = typeof body.botId === "string" && world.bots.get(body.botId);
      const peer = typeof body.peerId === "string" && world.bots.get(body.peerId);
      if (!bot || !peer || bot === peer || typeof body.impression !== "string" || body.impression.length > 600)
        return json(res, {error:"请选择两位不同居民，印象最多 600 字"}, 400);
      const before = bot.residentRelationships;
      const old = before?.[peer.id];
      if ((old?.impression ?? "") !== body.previous)
        return json(res, {error:"印象已有变化，请重新打开设置核对"}, 409);
      if (world.plan || world.settlingDay) return json(res, {error:"正在安排动作或结算，请稍后再保存"}, 409);
      bot.residentRelationships = {...before, [peer.id]: {...(old ?? defaultRelationship()),
        impression:body.impression.trim(), evidenceIds:[], impressionAt:world.time}};
      try { saveToFile(world, state.currentSlot); }
      catch {
        bot.residentRelationships = before;
        return json(res, {error:"保存失败，请重试"}, 500);
      }
      world.discardPrefetch(bot.id);
      return json(res, {ok:true});
    }
    return json(res, state.decisions.read(url.searchParams.get("bot")));
  }
  if (p === "/api/translate" && req.method === "POST") {
    const host = req.headers.host;
    res.setHeader("Cache-Control", "no-store");
    if (!state.assistantLocal || req.socket.remoteAddress !== "127.0.0.1" ||
        !["127.0.0.1:" + req.socket.localPort, "localhost:" + req.socket.localPort].includes(host ?? "") ||
        req.headers.forwarded || req.headers["x-forwarded-for"] || req.headers["x-forwarded-host"] ||
        (req.headers.origin && req.headers.origin !== "http://" + host && !(token && req.headers.origin === corsOrigin)))
      return json(res, { ok: false, error: "仅限本机" }, 403);
    const body = await readJson(req);
    const text = isObject(body) && typeof body.text === "string" ? body.text : "";
    const target = isObject(body) && typeof body.target === "string" && body.target.trim() ? body.target.trim() : "zh";
    if (!text.trim()) return json(res, { ok: false, error: "缺少待翻译内容" }, 400);
    return json(res, await translateReasoning(text, target, true));
  }
  if (p === "/api/assistant") {
    const host = req.headers.host;
    if (!state.assistantLocal || req.socket.remoteAddress !== "127.0.0.1" ||
        !["127.0.0.1:" + req.socket.localPort, "localhost:" + req.socket.localPort].includes(host ?? "") ||
        (req.headers.origin && req.headers.origin !== "http://" + host && !(token && req.headers.origin === corsOrigin)))
      return json(res, { error: "请从本机游戏窗口管理助手。" }, 403);
    const catalog = url.searchParams.get("models");
    if (catalog && req.method === "GET" && desktop) {
      const exe = catalog === "agy" ? agyPath() : catalog === "codex" ? codexPath() : undefined;
      if (!exe) return json(res, {error:"未检测到客户端"}, 400);
      try {
        const { driverModels, driverQuota } = await import("./driver-models.ts");
        if(url.searchParams.has("quota")) return json(res,{rows:await driverQuota(catalog,exe)});
        return json(res, await driverModels(catalog === "agy" ? "agy" : "codex", exe));
      } catch { return json(res,{error:"无法读取模型列表，请检查客户端版本和登录状态"},502); }
    }
    if (!state.started && req.method === "GET") return json(res, {title:true, desktop:!!token && !!phone && process.platform === "win32", agy:!!token && !!phone && !!agyPath(),codex:!!token && !!phone && !!codexPath()});
    if (!state.started) return json(res, { error: "请先进入存档。" }, 409);
    const world = state.world;
    let key: string | undefined;
    const exe = desktop ? agyPath() : undefined;
    const codex = desktop ? codexPath() : undefined;
    state.assistantRevision ??= randomUUID();
    if (req.method === "POST") {
      if (req.headers["content-type"]?.split(";")[0] !== "application/json") return json(res, {}, 415);
      const body = await readJson(req) as Record<string, unknown>;
      if (!body || body.revision !== state.assistantRevision || world !== state.world || !state.started)
        return json(res, { error: "连接已变更，请刷新。" }, 409);
      const target = String(body.target);
      const bot = world.bots.get(target);
      if (body.op === "native" && bot && (body.cap === 1 || body.cap === "town")) {
        const driver = body.driver ?? bot.assistantDriver ?? "agy";
        const path = driver==="codex" ? codex : driver==="agy" ? exe : undefined;
        if (!path) return json(res,{error:"未检测到所选客户端"},400);
        const model = body.model ?? (driver === bot.assistantDriver ? bot.assistantModel : undefined) ?? "";
        if (typeof model !== "string" || (model && !/^[a-zA-Z0-9][\w./:-]{0,127}$/.test(model))) return json(res,{error:"无效的模型名称"},400);
        if (body.cap==="town" && state.delegates?.get(target)?.stopped===false && (bot.assistantDriver!==driver || bot.assistantModel!==model)) {
          state.delegates.get(target)?.stop();
        }
        if (!await delegateResident(state,target,path,"http://127.0.0.1:" + req.socket.localPort + "/mcp",body.cap === 1,driver==="codex"?codexTurn:agyTurn,true,model))
          return json(res,{error:"这位居民已被接管，请先结束原连接。"},409);
        state.assistantRevision = randomUUID();
      } else if (body.op === "model" && bot && desktop) {
        const preset=body.preset;
        if (typeof preset!=="string" || (preset && !state.llmConfig.presets?.some(p=>p.id===preset)))
          return json(res,{error:"模型预设不可用"},400);
        state.delegates?.get(target)?.stop();
        state.delegates?.delete(target);
        delete bot.assistantDriver;
        delete bot.driverBinding;
        delete bot.assistantModel;
        world.setAssistantWaiting(target,false);
        bot.modelPresetId=preset;
        state.assistantRevision=randomUUID();
      } else if (body.op === "stop" && bot) {
        state.delegates?.get(target)?.stop();
        state.delegates?.delete(target);
        delete bot.assistantDriver;
        delete bot.assistantModel;
        state.assistantRevision = randomUUID();
      } else if (body.op === "revoke") revokeAssistant(state);
      else if (body.op === "policy" && bot && typeof body.wait === "boolean") {
        if (!body.wait) {
          state.delegates?.get(target)?.stop();
          state.delegates?.delete(target);
          delete bot.assistantDriver;
          delete bot.assistantModel;
        }
        world.setAssistantWaiting(target, body.wait);
        state.assistantRevision = randomUUID();
      } else if (body.op === "grant" && (bot || target === "apply")) {
        const { residentEndpoint } = await import("./resident-mcp.ts");
        if (state.delegates?.get(target)?.stopped === false || state.assistant || body.revision !== state.assistantRevision || world !== state.world || !state.started)
          return json(res, { error: "请先撤销原授权。" }, 409);
        key = randomUUID();
        const slot = state.currentSlot;
        state.assistant = { slot, target, manual: true, endpoint: residentEndpoint(state, slot, target, key) };
        state.assistantRevision = randomUUID();
      } else return json(res, { error: "请选择有效居民。" }, 400);
    } else if (req.method !== "GET") return json(res, {}, 405);
    const grant = state.assistant;
    const request = applications.get(world);
    return json(res, { revision: state.assistantRevision, driverWorld:state.driverWorld ??= randomUUID(), slot: state.currentSlot, key,
      desktop, agy:!!exe,codex:!!codex,
      url: "http://127.0.0.1:" + req.socket.localPort + "/mcp",
      target: grant?.target, grantSlot: grant?.slot, application: request?.status,
      bots: [...world.bots.values()].map(b => ({ id: b.id, name: b.name,
        assistantModel:b.assistantModel, binding:b.driverBinding, native:state.delegates?.get(b.id), driver:b.assistantDriver, online:world.residentOnline(b.id),wait:!!b.waitForAssistant })) });
  }

  if (phone && p === "/api/desktop/phone") {
    const body = req.method === "POST" ? await readJson(req) : {};
    return json(res, await phone.control(isObject(body) ? body : {}));
  }
  const mapJson = staticMaps.get(p);
  if (mapJson !== undefined) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("allow", "GET, HEAD");
      return json(res, { error: "此端点只支持 GET 和 HEAD" }, 405);
    }
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "content-length": Buffer.byteLength(mapJson),
      "cache-control": token ? "no-store" : "public, max-age=300",
    });
    res.end(req.method === "HEAD" ? undefined : mapJson);
    return;
  }

  if (p === "/api/npcs/roster") {
    try {
      const raw = await readFile(join(ROOT_DIR, "data", "npcs", "roster.json"), "utf8");
      const list = JSON.parse(raw) as Array<{
        id: string;
        name: string;
        role?: string;
        ageGroup?: string;
        birthday?: { season: string; day: number };
        dossierStages?: Array<{ minAffinity: number; title: string; body: string }>;
        appearanceLabel?: string;
        appearance?: unknown;
        alternateAppearances?: Record<string, { label?: string; appearance?: unknown }>;
      }>;
      const npcs = list.map((n) => ({
        id: n.id,
        name: n.name,
        role: n.role ?? "",
        ageGroup: n.ageGroup ?? "adult",
        birthday: n.birthday,
        dossierStages: resolveDynamicDossierStages(state?.world, n.id, n.dossierStages),
        appearanceLabel: n.appearanceLabel ?? "",
        appearance: n.appearance,
        alternateAppearances: n.alternateAppearances,
      }));
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ ok: true, npcs }));
    } catch (e) {
      return json(res, { ok: false, error: `读取镇民花名册失败: ${String(e)}` }, 500);
    }
    return;
  }

  if (p === "/api/item-notes" && req.method==="GET") {
    const {itemNotes}=await import("../core/item-notes.ts");
    return json(res,itemNotes());
  }
  if (p === "/api/state") {
    if (!state) return json(res, { error: "世界还没开始" }, 503);
    if (url.searchParams.get("view") === "tray") {
      const { world, started, running, daySettlement, settlingNight } = state;
      return json(res, {
        started, running, town: world.townProfile?.name || "拉拉米山谷",
        day: world.day, season: world.season, clock: formatClock(world.time),
        residents: world.bots.size, settling: !!settlingNight, settlement: !!daySettlement,
      });
    }
    const rw = toRenderWorld(state.world);
    return json(res, {
      ...rw,
      needsProof:orders(state.world).some(({order})=>["待审","缝制"].includes(order.state) && !proofs.has(order)),
      protocolVersion: PROTOCOL_VERSION,
      serverTime: Date.now(),
      desktopDrivers:desktop,
      driverWorld:desktop && state.started && [...state.world.bots.values()].some(b=>b.assistantDriver) ? (state.driverWorld ??= randomUUID()) : undefined,
      callAllowance: state.callAllowance ?? null,
      chatMode: state.llmConfig.mode,
      externalResidents: [...state.world.bots.values()].filter(b => b.assistantDriver || state.world.residentOnline(b.id)).map(b => b.id),
      exactTime: exactTime(state),
      thinking: isWorldThinking(state),
      prefetching: isWorldPrefetching(state),
      started: state.started,
      running: state.running,
      speed: state.speed,
      daySettlement: state.daySettlement,
      settlingNight: state.settlingNight,
      heartEvent: state.pendingHeartEvent,
      autoPlanNextDay: state.autoPlanNextDay,
      autoContinueDay: state.autoContinueDay,
      remainingDays: state.remainingDays,
      currentSlot: state.currentSlot,
      catchupCursor: catchupCursor(state.world),
      recentActions: [...state.recentActions.slice(-64).reverse(),
        ...(rw.townLife?.goldReceipts ?? []).flatMap(r=>{
          const from=state.world.bots.get(r.fromId)?.name ?? r.fromId;
          const to=state.world.bots.get(r.toId)?.name ?? r.toId;
          return [r.fromId,r.toId].map(botId=>({botId,at:r.at,type:"resident_transfer",
            desc:from+" → "+to+"　"+r.amount+" G"+(r.note?"｜"+r.note:"")+"｜已到账"}));
        })].sort((a,b)=>b.at-a.at).slice(0,64),
      logText: state.world.logs
        .slice(-6)
        .map((l) => `${formatClock(l.at)} ${l.text}`),
    });
  }

  if (p === "/api/catchup") {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
    }
    if (!state) return json(res, { ok: false, error: "世界还没开始" }, 503);
    const body = (await readJson(req, {})) as Record<string, unknown> | null;
    const raw = body?.cursor as Record<string, unknown> | undefined;
    let cursor: DigestCursor | undefined;
    if (raw && typeof raw === "object" && !Array.isArray(raw)
      && typeof raw.time === "number" && Number.isFinite(raw.time) && raw.time >= 0
      && typeof raw.seq === "number" && Number.isSafeInteger(raw.seq) && raw.seq >= -1
      && Array.isArray(raw.mailIds) && raw.mailIds.every((id) => typeof id === "string")) {
      cursor = { time: raw.time, seq: raw.seq, mailIds: raw.mailIds as string[] };
    }
    const digest = buildCatchupDigest(state.world, cursor);
    return json(res, {
      ok: true,
      slot: state.currentSlot,
      ...digest,
    });
  }

  if(p==="/api/diagnostics"){
    if(req.method==="GET") return json(res,state.journal?.summary());
    if(req.method!=="POST") return json(res,{},405);
    const body=await readJson(req,null,8192) as {message?:string;kind?:string}|null;
    if(typeof body?.message!=="string") return json(res,{},400);
    state.diagnose?.({type:"client_error",kind:String(body.kind).slice(0,32),message:body.message.slice(0,1800)});
    return json(res,{ok:true});
  }
  if (p === "/api/usage/allowance" && req.method === "POST") {
    const body = await readJson(req);
    if (!state.started || !isObject(body) || body.slot !== state.currentSlot)
      return json(res, { error: "请在当前小镇内重新设置" }, 409);
    const calls = body.calls;
    if (calls !== null && (typeof calls !== "number" || !Number.isSafeInteger(calls) || calls < 1))
      return json(res, { error: "请输入正整数次数" }, 400);
    state.callAllowance = calls ?? undefined;
    return json(res, { ok: true });
  }
  if (p === "/api/usage") {
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, { ok: false, error: "此端点只支持 GET" }, 405);
    }
    const presetId = url.searchParams.get("pricing") ?? "deepseek_standard";
    const custom = presetId === "custom"
      ? {
          symbol: (url.searchParams.get("symbol") === "$" ? "$" : "¥") as "¥" | "$",
          inputPerM: Number(url.searchParams.get("in")),
          cachedInputPerM: Number(url.searchParams.get("cached")),
          outputPerM: Number(url.searchParams.get("out")),
        }
      : undefined;
    const scope = url.searchParams.get("scope");
    const slot = state.started ? state.currentSlot : null;
    const report = summarizeUsageFromLogs(join(userData, "logs"), presetId, 20, custom, {
      slot: scope === "slot" ? slot ?? "" : undefined,
      since: scope === "today" ? new Date().setHours(0, 0, 0, 0) : undefined,
    });
    return json(res, { ...report, activeSlot: slot, callAllowance: state.callAllowance ?? null });
  }

  if (p === "/api/control/shutdown") {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
    }
    const error = await saveBeforeShutdown(state);
    if (error) return json(res, { ok: false, error }, 500);
    json(res, { ok: true, saved: Boolean(state?.started), slot: state?.currentSlot ?? null, message: "存档已保存，服务即将关闭。" });
    setTimeout(() => {
      state?.requestShutdown?.();
    }, 200).unref();
    return;
  }

  if (p === "/api/snapshot") {
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, { ok: false, error: "此端点只支持 GET" }, 405);
    }
    const botId = url.searchParams.get("botId");
    const bot = botId === null ? state.world.bots.values().next().value : state.world.bots.get(botId);
    if (!bot) return json(res, { ok: false, error: "找不到居民" }, 404);
    const format = url.searchParams.get("format") ?? "png";
    if (format !== "png" && format !== "svg") return json(res, { ok: false, error: "format 只能是 png 或 svg" }, 400);
    if (format === "svg") {
      const body = renderSceneSvg(state.world, bot);
      res.writeHead(200, {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(body),
        "x-snapshot-mode": "2d",
      });
      res.end(body);
      return;
    }
    const rawMode = (url.searchParams.get("mode") ?? "2d").trim().toLowerCase();
    if (rawMode !== "2d" && rawMode !== "3d") {
      return json(res, { ok: false, error: "mode 只能是 2d 或 3d" }, 400);
    }
    const snap = renderSceneSnapshot(state.world, bot, rawMode);
    const headers: Record<string, string | number> = {
      "content-type": "image/png",
      "cache-control": "no-store",
      "content-length": Buffer.byteLength(snap.png),
      "x-snapshot-mode": snap.actualMode,
    };
    if (snap.warning) {
      headers["x-snapshot-warning"] = encodeURIComponent(snap.warning);
    }
    res.writeHead(200, headers);
    res.end(snap.png);
    return;
  }

  // ---------- 3D 场景实景底图缓存（供 see(mode="3d") 与前端 3D 预览） ----------
  if (p === "/api/scene-snapshots" && req.method === "GET") {
    return json(res, { ok: true, keys: listCachedScene3dKeys() });
  }
  if (p === "/api/scene-snapshots" && req.method === "POST") {
    const body = await readJson(req, null, 4 * 1024 * 1024);
    if (!isObject(body)) return json(res, { ok: false, error: "请求体不是合法 JSON 或超出大小上限" }, 400);
    const mapId = String(body.map ?? "");
    const season = body.season === undefined ? undefined : String(body.season);
    const dataUrl = String(body.dataUrl ?? "");
    const saved = saveScene3dSnapshotPng(mapId, season, dataUrl);
    if (!saved.ok) return json(res, { ok: false, error: saved.error }, 400);
    return json(res, saved);
  }

  if (p === "/api/bots/arrival") {
    const world = state.world;
    const application = applications.get(world);
    if (req.method === "GET") return json(res, { application: application?.status === "pending" ? application : undefined, pending: world.pendingArrival ?
      { name: world.pendingArrival.name, day: world.day + 1 } : null });
    if (req.method !== "POST") return json(res, { ok: false }, 405);
    if (req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      return json(res, { ok: false, error: "请使用 application/json" }, 415);
    const body = await readJson(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json(res, { error: "入住资料无效" }, 400);
    const { applicationKey, identity, ...resident } = body as Record<string, unknown>;
    if (!state.started || state.world !== world) return json(res, { ok: false, error: "请先进入小镇。" }, 409);
    if (applicationKey !== undefined) {
      if (!application || application !== applications.get(world) || application.key !== applicationKey || application.status !== "pending")
        return json(res, { error: "申请已失效，请重新打开邀请窗口。" }, 409);
      if (identity === "decline") {
        application.status = "declined";
        return json(res, { ok: true });
      }
      if (identity !== "self" && identity !== "role") return json(res, { error: "请选择入住身份。" }, 400);
    }
    const input = arrivalInput(resident);
    if (!input.ok) return json(res, input, 400);
    const result = reserveArrival(world, input.prepared);
    if (result.ok && application?.status === "pending") {
      if (applicationKey === undefined) application.status = "declined";
      else {
        application.status = "approved";
        application.identity = identity === "self" ? "self" : "role";
        application.resident = result.name;
      }
    }
    return json(res, result, result.ok ? 202 : result.status);
  }

  if (p === "/api/bots") {
    if (req.method === "GET") {
      if (url.searchParams.get("view") === "companion") {
        const world = state.world;
        const session = companionWorlds.get(world) ?? randomUUID();
        companionWorlds.set(world, session);
        const id = url.searchParams.get("botId");
        const bot = id && state.started ? world.bots.get(id) : undefined;
        if (id) {
          const scene = bot && state.daySettlement
            ? { activity: "sleep", peer: null, speaking: false }
            : bot && state.started
              ? companionScene(world.bots, bot)
              : { activity: null, peer: null, speaking: false };
          // The desktop host forwards this scene context unchanged to its local WebView.
          const mealId = scene.activity === "eat" ? bot?.currentAction?.args?.itemId : undefined;
          const poseMap = bot ? renderPose(world, bot).map : null;
          const climate = {season:world.season, weather:world.weather.type,
            ...(typeof mealId === "string" ? { mealId } : {}),
            outdoors:!!poseMap && scene.activity !== "sleep" && ["farm","north_annex","town","beach","lake","forest","mountain","river"].includes(poseMap),
            festival:festivalForDay(world.day,world.townProfile?.initialSeason)?.name ?? null};
          const after=Number(url.searchParams.get("chatAfter")??-1);
          const chats=world.userChats;
          const cursor=chats.at(-1)?.seq??0;
          const messages=after>=cursor ? [] : chats.filter(m=>m.botId===id && m.seq>after)
            .slice(-12).map(({role,text,seq})=>({role,text,seq}));
          return json(res, { session, id, climate, cursor, messages, appearance: bot?.appearance ?? null,
            ...scene });
        }
        return json(res, { session, slot:state.currentSlot, bots: [...world.bots.values()].map(bot => residentSummary(world, bot)) });
      }
      return json(res, { bots: [...state.world.bots.values()].map((bot) => residentSummary(state.world, bot)),
        housing: housingState(state.world) });
    }
    if (req.method === "POST") {
      if (req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
        return json(res, { ok: false, error: "请使用 application/json" }, 415);
      }
      const result = createResident(state.world, await readJson(req));
      if (!result.ok) return json(res, { ok: false, error: result.error }, result.status);
      state.world.discardAllPrefetches();
      publishTimeline(state);
      return json(res, { ok: true, bot: residentSummary(state.world, result.bot) }, 201);
    }
    res.setHeader("allow", "GET, POST");
    return json(res, { ok: false, error: "此端点只支持 GET 和 POST" }, 405);
  }

  if (p === "/api/timeline") {
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, { error: "此端点只支持 GET" }, 405);
    }
    if (!state) return json(res, { error: "世界还没开始" }, 503);
    return openTimeline(state, res);
  }

  if (p === "/api/comm/stream" || p === "/v1/events") {
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, { ok: false, error: "此端点只支持 GET" }, 405);
    }
    const botId = url.searchParams.get("botId")?.trim() || null;
    if (botId && !state.world.bots.has(botId)) {
      return json(res, { ok: false, error: `找不到居民「${botId}」` }, 404);
    }
    const rawAfter = url.searchParams.get("after") ?? (typeof req.headers["last-event-id"] === "string" ? req.headers["last-event-id"] : "0");
    const afterSeq = Number.isFinite(Number(rawAfter)) ? Math.max(0, Math.floor(Number(rawAfter))) : 0;
    return openCommStream(state, res, afterSeq, botId);
  }

  if (p === "/api/companion/moment" && req.method==="POST"){
    const body=await readJson(req);
    if(!isObject(body) || typeof body.botId!=="string" || typeof body.key!=="string" ||
      typeof body.session!=="string")return json(res,{ok:false},400);
    const world=state.world, bot=world.bots.get(body.botId);
    if(!state.started || !bot || body.session!==companionWorlds.get(world) || state.daySettlement)
      return json(res,{ok:false},409);
    const scene=companionScene(world.bots,bot).activity;
    const match:Record<string,string[]>={quilt:["sleep"],night:["sleep"],wait:["fish"],meal:["eat"],wave:["phone"],tv:["tv"],cook:["cook"],
      water:["water","plant","till","harvest"],wipe:["water","plant","till","harvest"]};
    if((Object.hasOwn(match,body.key) && !match[body.key]!.includes(scene??"")) ||
      (body.key==="umbrella" && !["rain","storm"].includes(world.weather.type)) ||
      (bot.asleep && !["quilt","night"].includes(body.key)))return json(res,{ok:true,recorded:false});
    return json(res,{ok:true,recorded:recordMoment(bot,world.time,body.key)});
  }
  if (p === "/api/chat" || p === "/v1/chat" || p === "/v1/chat/history") {
    if (req.method === "GET" && p !== "/v1/chat") {
      const reqBotId = url.searchParams.get("botId")?.trim();
      const after = Math.max(0, Math.floor(Number(url.searchParams.get("after") ?? 0) || 0));
      if (reqBotId === "all") {
        const messages = state.world.userChats.filter((m) => m.seq > after);
        return json(res, {
          ok: true,
          botId: "all",
          messages,
          proactiveChat: state.llmConfig.proactiveChat !== false,
        });
      }
      const targetBot = reqBotId ? state.world.bots.get(reqBotId) : state.world.bots.values().next().value;
      if (!targetBot) return json(res, { ok: false, error: reqBotId ? `找不到居民「${reqBotId}」` : "世界里没有居民" }, reqBotId ? 404 : 503);
      const messages = state.world.userChats.filter((m) => m.botId === targetBot.id && m.seq > after);
      return json(res, {
        ok: true,
        botId: targetBot.id,
        messages,
        proactiveChat: state.llmConfig.proactiveChat !== false,
      });
    }
    if (req.method === "POST" && p !== "/v1/chat/history") {
      const body = await readJson(req);
      if (!isObject(body)) return json(res, { ok: false, error: "请求体必须是合法 JSON 对象" }, 400);
      if(body.companionSession!==undefined && (!state.started || !body.botId ||
        body.companionSession!==companionWorlds.get(state.world)))return json(res,{ok:false,error:"存档已切换"},409);
      const text = cleanChatText(body.text, 4000);
      if (!text) return json(res, { ok: false, error: "消息正文须为 1–4000 字" }, 400);
      const reqBotId = typeof body.botId === "string" ? body.botId.trim() : typeof body.actor === "string" ? body.actor.trim() : "";
      const targetBot = reqBotId ? state.world.bots.get(reqBotId) : state.world.bots.values().next().value;
      if (!targetBot) return json(res, { ok: false, error: reqBotId ? `找不到居民「${reqBotId}」` : "世界里没有居民" }, reqBotId ? 404 : 503);
      const sender = typeof body.sender === "string" && body.sender.trim() ? body.sender.trim().slice(0, 40) : "用户";
      const source = typeof body.source === "string" && body.source.trim()
        ? body.source.trim().slice(0, 32)
        : p === "/v1/chat" ? "external" : "web";
      const botBusy = state.world.activeAgentBots.has(targetBot.id) || state.world.hasPendingActions(targetBot.id);
      const message = state.world.deliverUserMessage(targetBot.id, { text, sender, source });
      publishTimeline(state);
      // 角色正在执行动作或入睡中：直接后台非阻塞回复，不暂停主世界时钟
      const shouldBackgroundChat =
        ((!state.world.activeAgentBots.has(targetBot.id) && !state.world.thinkingBots.has(targetBot.id)) ||
          state.world.residentSocial.wait(targetBot.id) !== undefined) &&
        (!state.running || state.world.hasPendingActions(targetBot.id) || targetBot.asleep);
      if (shouldBackgroundChat) {
        state.world.startBackgroundChat(targetBot.id, () => publishTimeline(state));
      }
      return json(res, { ok: true, botId: targetBot.id, message, botBusy, running: state.running }, 202);
    }
    const allowed = p === "/v1/chat" ? "POST" : p === "/v1/chat/history" ? "GET" : "GET, POST";
    res.setHeader("allow", allowed);
    return json(res, { ok: false, error: `此端点只支持 ${allowed}` }, 405);
  }

  if (p === "/api/trace") {
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, { ok: false, error: "此端点只支持 GET" }, 405);
    }
    const reqBotId = url.searchParams.get("botId")?.trim() || null;
    if (reqBotId && !state.world.bots.has(reqBotId)) {
      return json(res, { ok: false, error: `找不到居民「${reqBotId}」` }, 404);
    }
    const after = Math.max(0, Math.floor(Number(url.searchParams.get("after") ?? 0) || 0));
    const traces = state.traceRing.filter((entry) => entry.seq > after && (!reqBotId || entry.botId === reqBotId));
    return json(res, { ok: true, ...(reqBotId ? { botId: reqBotId } : {}), traces, usage: state.usageTotals });
  }

  if (p === "/api/day-settlement/plan" && req.method === "POST") {
    if (state?.daySettlement && state.daySettlement.planningState === "idle") {
      void runNextDayPlanning(state);
    }
    return json(res, { ok: true, daySettlement: state?.daySettlement ?? null });
  }

  if (p === "/api/day-settlement/continue" && req.method === "POST") {
    if (state?.daySettlement) {
      if (state.daySettlement.planningState === "ready") {
        state.daySettlement = null;
  state.settlingNight = null;
        publishTimeline(state);
        if (state.running) void gameLoop(state);
      } else {
        state.daySettlement.continueWhenReady = true;
        if (state.daySettlement.planningState === "idle") {
          void runNextDayPlanning(state);
        } else {
          publishTimeline(state);
        }
      }
    }
    return json(res, { ok: true, daySettlement: state?.daySettlement ?? null });
  }

  if (p === "/api/day-settlement/settings" && req.method === "POST") {
    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (state) {
      const enabling = body?.autoContinueDay === true && !state.autoContinueDay;
      if (typeof body?.autoContinueDay === "boolean") {
        const days = body.remainingDays;
        if (body.autoContinueDay && days !== undefined &&
            (typeof days !== "number" || !Number.isSafeInteger(days) || days < 1))
          return json(res,{error:"请输入正整数天数"},400);
        state.autoContinueDay = body.autoContinueDay;
        state.remainingDays = state.autoContinueDay && typeof days === "number" ? days : undefined;
        if (state.world.townProfile) state.world.townProfile.remainingDays = state.remainingDays;
      }
      if (enabling) state.autoPlanNextDay = true;
      else if (typeof body?.autoPlanNextDay === "boolean") state.autoPlanNextDay = body.autoPlanNextDay;
      if (state.world.townProfile) state.world.townProfile.autoPlanNextDay = state.autoPlanNextDay;
      if ((state.autoPlanNextDay || state.autoContinueDay) && state.daySettlement?.planningState === "idle") {
        void runNextDayPlanning(state);
      }
      if (state.autoContinueDay && state.daySettlement?.planningState === "ready") {
        state.daySettlement = null;
  state.settlingNight = null;
      }
      publishTimeline(state);
      if (!state.daySettlement && state.running) void gameLoop(state);
    }
    return json(res, {
      ok: true,
      autoPlanNextDay: state?.autoPlanNextDay ?? false,
      autoContinueDay: state?.autoContinueDay ?? false,
      remainingDays: state.remainingDays,
      daySettlement: state?.daySettlement ?? null,
    });
  }

  if (p === "/api/heart-event/dismiss" && req.method === "POST") {
    if (state) {
      state.pendingHeartEvent = null;
      publishTimeline(state);
    }
    return json(res, { ok: true });
  }

  if (p === "/api/pause") {
    if (state) {
      state.running = false;
      publishTimeline(state);
    }
    return json(res, { ok: true, running: false });
  }

  if (p === "/api/speed") {
    const v = Number(url.searchParams.get("value") ?? DEFAULT_SPEED);
    if (state && validSpeed(v)) {
      state.speed = v;
      state.world.setLookaheadMinutes(state.live ? Math.min(120, Math.max(30, Math.round(30 * v))) : 0, { keepPrefetches: true,speed:v });
      publishTimeline(state);
    }
    return json(res, { ok: true, speed: state?.speed ?? DEFAULT_SPEED });
  }

  if ((p === "/api/start" || p === "/api/resume") && state.callAllowance === 0) {
    return json(res, { error: "调用额度已用完，请在「控制台与费用」调整后继续", running: false }, 409);
  }
  if (p === "/api/start") {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
    }
    if (state) {
      state.started = true;
      state.running = true;
      publishTimeline(state);
      void gameLoop(state);
    }
    return json(res, { ok: true, running: true, started: true });
  }

  if (p === "/api/resume") {
    if (state) {
      state.started = true;
      state.running = true;
      publishTimeline(state);
      void gameLoop(state);
    }
    return json(res, { ok: true, running: true, started: true });
  }

  if (p === "/api/save") {
    if (!state) return json(res, { ok: false }, 503);
    if (state.world.plan) return json(res, { ok: false, error: "这一轮还在安排动作，请稍后存档" }, 409);
    if (state.world.settlingDay) return json(res, { ok: false, error: "正在结算今天的日记，请稍后存档" }, 409);
    const path = saveToFile(state.world, state.currentSlot);
    return json(res, { ok: true, path });
  }

  const saveAction = /^\/api\/saves(?:\/(save|load|new|delete|rename|import|export|demo|return-title|settings|history))?$/.exec(p);
  if (saveAction) return handleTownSaves(state, req, res, saveAction[1] ?? "", {
    json, readJson, freshWorld, callerFor, replaceWorld, publishTimeline, gameLoop, desktop,
    defaultVision: loadConfig().llm.vision === true,
  });
  if (
    p === "/api/config/channels/qq/qr-start" ||
    p === "/api/config/channels/qq/qr-status" ||
    p === "/api/config/channels/qq/qr-cancel"
  ) {
    if (!token && !trustedConfigOrigin(req, corsOrigin)) {
      return json(res, { ok: false, error: "此来源需要通过 --cors 授权或使用访问令牌" }, 403);
    }
    const bridge = state.channelBridge;
    const qrBind = state.qqQrBind;
    if (!bridge || !qrBind) return json(res, { ok: false, error: "QQ 扫码服务未初始化" }, 503);
    if (p.endsWith("/qr-cancel")) {
      if (req.method !== "POST") {
        res.setHeader("allow", "POST");
        return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
      }
      qrBind.cancel();
      return json(res, { ok: true, phase: "idle" });
    }
    if (p.endsWith("/qr-status")) {
      if (req.method !== "GET") {
        res.setHeader("allow", "GET");
        return json(res, { ok: false, error: "此端点只支持 GET" }, 405);
      }
      const st = qrBind.getState();
      if (st.phase === "confirmed") {
        const residents = [...state.world.bots.values()].map((b) => ({ id: b.id, name: b.name }));
        return json(res, { ...st, ...bridge.getPublicState(), residents });
      }
      return json(res, st);
    }
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
    }
    const body = (await readJson(req, {})) as Record<string, unknown> | null;
    const persist = body?.persist !== false;
    const st = await qrBind.start(async (cred) => {
      const patch = {
        enabled: true,
        qq: {
          enabled: true,
          appId: cred.appId,
          clientSecret: cred.appSecret,
          ...(cred.userOpenid ? { defaultOpenId: cred.userOpenid } : {}),
        },
      };
      const next = persist
        ? saveChannelsConfig(patch)
        : normalizeChannelsConfig(patch, bridge.getConfig());
      await bridge.reconfigure(next);
    });
    if (st.phase === "confirmed") {
      const residents = [...state.world.bots.values()].map((b) => ({ id: b.id, name: b.name }));
      return json(res, { ...st, ...bridge.getPublicState(), residents });
    }
    return json(res, st, st.ok ? 200 : 502);
  }
  if (p === "/api/config/channels/wechat/qrcode" || p === "/api/config/channels/wechat/qrcode-status") {
    if (!token && !trustedConfigOrigin(req, corsOrigin)) {
      return json(res, { ok: false, error: "此来源需要通过 --cors 授权或使用访问令牌" }, 403);
    }
    const bridge = state.channelBridge;
    if (!bridge) return json(res, { ok: false, error: "社交软件桥接器未初始化" }, 503);
    const curBase = bridge.getConfig().wechat.baseUrl;
    if (p.endsWith("/qrcode")) {
      if (req.method !== "POST") {
        res.setHeader("allow", "POST");
        return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
      }
      const body = (await readJson(req, {})) as Record<string, unknown> | null;
      const customBase = typeof body?.baseUrl === "string" && body.baseUrl.trim() ? body.baseUrl.trim() : curBase;
      const qr = await requestWechatQrCode(customBase);
      return json(res, qr, qr.ok ? 200 : 502);
    }
    if (req.method !== "GET") {
      res.setHeader("allow", "GET");
      return json(res, { ok: false, error: "此端点只支持 GET" }, 405);
    }
    const qrcode = url.searchParams.get("qrcode") ?? "";
    const customBase = url.searchParams.get("baseUrl")?.trim() || curBase;
    const persist = url.searchParams.get("persist") !== "0";
    const st = await pollWechatQrCodeStatus(qrcode, customBase);
    if (!st.ok) return json(res, st, 502);
    if (st.status === "confirmed" && st.botToken) {
      const patch = {
        enabled: true,
        wechat: {
          enabled: true,
          botToken: st.botToken,
          ...(st.baseUrl ? { baseUrl: st.baseUrl } : customBase ? { baseUrl: customBase } : {}),
          ...(st.botId ? { botId: st.botId } : {}),
          ...(st.userId ? { defaultUserId: st.userId } : {}),
        },
      };
      const next = persist
        ? saveChannelsConfig(patch)
        : normalizeChannelsConfig(patch, bridge.getConfig());
      await bridge.reconfigure(next);
      const residents = [...state.world.bots.values()].map((b) => ({ id: b.id, name: b.name }));
      return json(res, { ok: true, status: "confirmed", ...bridge.getPublicState(), residents });
    }
    return json(res, st);
  }
  if (p === "/api/config/channels" || p === "/api/config/channels/test") {
    if (req.method === "POST" && !token && !trustedConfigOrigin(req, corsOrigin)) {
      return json(res, { ok: false, error: "此来源需要通过 --cors 授权或使用访问令牌" }, 403);
    }
    const bridge = state.channelBridge;
    if (!bridge) return json(res, { ok: false, error: "社交软件桥接器未初始化" }, 503);
    if (p.endsWith("/test")) {
      if (req.method !== "POST") {
        res.setHeader("allow", "POST");
        return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
      }
      const body = await readJson(req);
      if (!isObject(body) || !isChannelId(body.channel)) {
        return json(res, { ok: false, error: "请指定有效的 channel（qq/wechat/dingtalk/telegram/discord/webhook）" }, 400);
      }
      const text = typeof body.text === "string" ? body.text : undefined;
      const result = await bridge.sendTestMessage(body.channel, text);
      return json(res, result, result.ok ? 200 : 400);
    }
    if (req.method === "GET") {
      const residents = [...state.world.bots.values()].map((b) => ({ id: b.id, name: b.name }));
      return json(res, { ok: true, ...bridge.getPublicState(), residents });
    }
    if (req.method === "POST") {
      const body = await readJson(req);
      if (!isObject(body)) return json(res, { ok: false, error: "请求体必须是合法 JSON 对象" }, 400);
      const persist = body.persist !== false;
      const next = persist
        ? saveChannelsConfig(body)
        : normalizeChannelsConfig(body, bridge.getConfig());
      await bridge.reconfigure(next);
      const residents = [...state.world.bots.values()].map((b) => ({ id: b.id, name: b.name }));
      return json(res, { ok: true, ...bridge.getPublicState(), residents });
    }
    res.setHeader("allow", "GET, POST");
    return json(res, { ok: false, error: "此端点只支持 GET 或 POST" }, 405);
  }

  if (p === "/api/channels/webhook/inbound") {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
    }
    const bridge = state.channelBridge;
    if (!bridge) return json(res, { ok: false, error: "社交软件桥接器未初始化" }, 503);
    const rawBody = await readRawBody(req);
    if (rawBody === null) return json(res, { ok: false, error: "请求体过大或读取失败" }, 413);
    let parsed: unknown = null;
    try { parsed = JSON.parse(rawBody || "{}"); } catch { parsed = null; }
    if (!isObject(parsed)) return json(res, { ok: false, error: "请求体必须是合法 JSON 对象" }, 400);
    const out = bridge.handleWebhookInboundRequest(req.headers, rawBody, parsed);
    return json(res, out.body, out.status);
  }

  if (p === "/api/config/llm/models") {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return json(res, { ok: false, error: "此端点只支持 POST" }, 405);
    }
    if (!token && !trustedConfigOrigin(req, corsOrigin)) {
      return json(res, { ok: false, error: "此来源需要通过 --cors 授权或使用访问令牌" }, 403);
    }
    const body = (await readJson(req, {})) as Record<string, unknown> | null;
    if (!isObject(body)) return json(res, { ok: false, error: "请求体必须是合法 JSON 对象" }, 400);
    const presetId = typeof body.presetId === "string" ? body.presetId.trim() : "";
    const matchedPreset = presetId ? (state.llmConfig.presets ?? []).find((x) => x.id === presetId) : undefined;
    const rawProto = typeof body.protocol === "string" ? body.protocol : (matchedPreset?.protocol ?? state.llmConfig.protocol);
    const protocol = (rawProto === "openai" || rawProto === "anthropic" || rawProto === "google" || rawProto === "openai-compatible")
      ? rawProto
      : "openai-compatible";
    const baseURL = typeof body.baseURL === "string" ? body.baseURL.trim() : (matchedPreset?.baseURL ?? state.llmConfig.baseURL);
    const incomingKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const apiKey = incomingKey || matchedPreset?.apiKey || state.llmConfig.apiKey || "";
    const network=body.network===undefined?(matchedPreset?matchedPreset.network:state.llmConfig.network):body.network;
    const result = await fetchProviderModels({ protocol, baseURL, apiKey,network:network as RuntimeLLMConfig["network"] });
    return json(res, result, result.ok ? 200 : 200);
  }

  if (p === "/api/config/llm" || p === "/api/config/llm/test") {
    // Without a token, a browser on another site must not be able to redirect provider credentials.
    if (req.method === "POST" && !token && !trustedConfigOrigin(req, corsOrigin)) {
      return json(res, { ok: false, error: "此来源需要通过 --cors 授权或使用访问令牌" }, 403);
    }
    return handleLLMConfig(state, req, res, p.endsWith("/test"));
  }

  if(p==="/api/reflection" && req.method==="POST"){
    if(!token&&!trustedConfigOrigin(req,corsOrigin))return json(res,{error:"请从游戏内打开照影花"},403);
    const body=await readJson(req,null,4096);
    if(!state.started||!isObject(body))return json(res,{error:"请先进镇"},400);
    try{return json(res,visitReflection(state.world,body))}
    catch(e){return json(res,{error:(e as Error).message},400)}
  }

  if(p==="/api/designer" && req.method==="POST"){
    if(!token && !trustedConfigOrigin(req,corsOrigin))return json(res,{error:"需要同源连接或访问令牌"},403);
    const controller=new AbortController();
    res.once("close",()=>controller.abort());
    const body=await readJson(req,null,1024*1024);
    if(!isObject(body))return json(res,{error:"无效的设计请求"},400);
    try{return json(res,await designerRequest(state,body,controller.signal))}
    catch(e){return json(res,{error:(e as Error).message},400)}
  }

  // ---------- 改外观 ----------
  // 前端角色工坊改完，POST 回来存进世界。
  // 这里只做校验+归一，字段定义以 client/modules/character/skeleton.ts 为准。
  if (p === "/api/appearance" && req.method === "POST") {
    if (!state) return json(res, { ok: false, error: "世界还没开始" }, 503);

    const body = await readJson(req);
    if (!body) return json(res, { ok: false, error: "请求体不是合法 JSON" }, 400);

    const botId = String((body as Record<string, unknown>).botId ?? "");
    const raw = (body as Record<string, unknown>).appearance;
    const mode = String((body as Record<string, unknown>).mode ?? "save").toLowerCase();
    const usedPreset = Boolean((body as Record<string, unknown>).usedPreset);
    const initialSetup = Boolean((body as Record<string, unknown>).initialSetup);

    const bot = botId
      ? state.world.bots.get(botId)
      : [...state.world.bots.values()][0];

    if (!bot) return json(res, { ok: false, error: `没有 bot「${botId}」` }, 404);

    // 校验（只报不改）。前端可以拿到 issues 自查。
    const v = validateAppearance(raw);
    if (!v.ok) {
      return json(res, { ok: false, error: "外观数据有问题", issues: v.issues }, 400);
    }

    const nextApp = normalizeAppearance(raw);
    // Ordinary wardrobe saves cannot create, erase or replace the flower's imprint.
    if(bot.appearance.reflection)nextApp.reflection=bot.appearance.reflection;
    else delete nextApp.reflection;

    if (initialSetup) {
      bot.appearance = nextApp;
      bot.unlockedWardrobe = extractWardrobeKeys(nextApp);
      bot.persona.gender = genderFromAppearance(bot.appearance);
      return json(res, {
        ok: true,
        botId: bot.id,
        appearance: bot.appearance,
        gender: bot.persona.gender,
        unlockedWardrobe: bot.unlockedWardrobe,
      });
    }

    if (mode === "preview") {
      const evaluation = evaluateWardrobeCommit(bot, nextApp, usedPreset);
      return json(res, {
        ok: true,
        preview: true,
        botId: bot.id,
        evaluation,
      });
    }

    const recordResources = captureImmediateResources(state.world, bot);
    const committed = commitWardrobeAppearance(bot, nextApp, usedPreset);
    recordResources();
    if (!committed.ok) {
      return json(res, {
        ok: false,
        error: committed.error,
        evaluation: committed.evaluation,
      }, 400);
    }

    // 性别标签同步到 persona（Agent 上下文里要用）
    bot.persona.gender = genderFromAppearance(bot.appearance);

    return json(res, {
      ok: true,
      botId: bot.id,
      appearance: bot.appearance,
      gender: bot.persona.gender,
      unlockedWardrobe: bot.unlockedWardrobe,
      clothUsed: committed.clothUsed,
      goldSpent: committed.goldSpent,
      unlockedNow: committed.unlockedNow,
    });
  }

  // ---------- 同步 3D 灰模衣柜图鉴给 AI（同时支持动态部件目录扩展） ----------
  if (p === "/api/wardrobe-sheet" && req.method === "POST") {
    const body = await readJson(req, null, 3 * 1024 * 1024);
    if (!isObject(body)) return json(res, { ok: false, error: "请求体不是合法 JSON 或超出大小上限" }, 400);
    const category = String(body.category ?? "");
    const dataUrl = String(body.dataUrl ?? "");
    const items = Array.isArray(body.items) ? (body.items as WardrobeCatalogItem[]) : undefined;
    const saved = saveWardrobeSheetPng(category, dataUrl, items);
    if (!saved.ok) return json(res, { ok: false, error: saved.error }, 400);
    return json(res, saved);
  }

  // ---------- 同步角色 / NPC 3D 全身定妆照（供 mirror 照镜子 & see 同图人物栏） ----------
  if (p === "/api/wardrobe-portrait" && req.method === "POST") {
    const body = await readJson(req, null, 3 * 1024 * 1024);
    if (!isObject(body)) return json(res, { ok: false, error: "请求体不是合法 JSON 或超出大小上限" }, 400);
    const actorId = String(body.actorId ?? "");
    const dataUrl = String(body.dataUrl ?? "");
    const saved = saveActorPortraitPng(actorId, dataUrl);
    if (!saved.ok) return json(res, { ok: false, error: saved.error }, 400);
    return json(res, saved);
  }

  if (p === "/api/wardrobe-portraits/status" && req.method === "GET") {
    return json(res, { ok: true, ids: listCachedPortraitIds() });
  }

  // ---------- 静态文件 ----------
  return serveStatic(res, p === "/" ? "index.html" : p);
}

async function readRawBody(req: IncomingMessage, maxBytes = 256 * 1024): Promise<string | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > maxBytes) { req.resume(); return null; }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** 读请求体并解析成 JSON（有大小上限，防止撑爆内存） */
async function readJson(req: IncomingMessage, empty: unknown = null, maxBytes = 256 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > maxBytes) { req.resume(); return null; }
    chunks.push(buf);
  }

  if (total === 0) return empty;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

// ---------- 启动 ----------

export async function startServer(opts: ServerOptions): Promise<Server> {
  validatePort(opts.port);
  if (opts.speed !== undefined && !validSpeed(opts.speed)) {
    throw new RangeError("--speed 须为大于 0 且不超过 200 的数字（游戏分钟/真实秒）");
  }
  const s = state = buildWorld(opts);
  const cfgChannels = loadConfig().channels;
  s.channelBridge = new ChannelBridge(cfgChannels, {
    getWorld: () => s.world,
    isRunning: () => s.running,
    onTimelineDirty: () => publishTimeline(s),
  });
  s.qqQrBind = new QqQrBindSession();
  void s.channelBridge.start();
  const { host = "127.0.0.1", corsOrigin = "*" } = opts;
  const token = opts.token ? Buffer.from(opts.token, "utf8") : undefined;

  const phone = opts.phonePairing && token && host === "127.0.0.1"
    ? phoneLink((req, res, origin) => handle(s, req, res, undefined, origin, undefined, true), () => s.started ? s.world : null)
    : undefined;
  const { VALLEY_MCP_SLOT: slot, VALLEY_MCP_BOT: resident, VALLEY_MCP_TOKEN: secret } = process.env;
  s.assistantLocal = host === "127.0.0.1";
  if (s.assistantLocal && slot && resident && secret && secret.length >= 32)
    s.assistant = { slot, target: resident, manual: false,
      endpoint: (await import("./resident-mcp.ts")).residentEndpoint(s, slot, resident, secret) };
  const server = createServer((req, res) => {
    if (req.url === "/mcp" || req.url === "/mcp/visit") {
      const mcp = s.turnEndpoints?.get(req.headers.authorization ?? "") ?? s.assistant?.endpoint;
      if (!mcp) return res.writeHead(404).end();
      void mcp.handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      return;
    }
    handle(s, req, res, token, corsOrigin, phone).catch((err) => {
      console.error("请求出错：", err);
      try {
        json(res, { error: String(err) }, 500);
      } catch {
        /* ignore */
      }
    });
  });

  await listenWithPort(server, opts.port, host, opts.autoPort);
  s.requestShutdown = () => {
    phone?.stop();
    try { server.close(); } catch { /* ignore */ }
    if (opts.port !== 0) {
      setTimeout(() => process.exit(0), 200).unref();
    }
  };
  server.once("close", () => {
    stopDelegates(s);
    revokeAssistant(s);
    phone?.stop();
    s.running = false;
    for (const res of s.timelineClients) res.end();
    void s.channelBridge?.stop();
    s.qqQrBind?.cancel();
    for (const res of s.commStreamClients.keys()) res.end();
    s.timelineClients.clear();
    s.commStreamClients.clear();
  });

  console.log("═".repeat(60));
  const address = server.address();
  const urlHost = host.includes(":") ? `[${host}]` : host;
  console.log(`  AI 农场小镇  ·  http://${urlHost}:${typeof address === "object" && address ? address.port : opts.port}`);
  console.log(`  模式：${s.live ? `真模型（${s.llmConfig.model} · ${s.llmConfig.mode}）` : "假 LLM（不花钱）"}`);
  if (!s.started) {
    console.log("  门控：等待网页起始页选择存档或新建开局后再启动 AI（加 --auto-start 可跳过）");
  }
  console.log("═".repeat(60));

  if (s.running) void gameLoop(s);
  return server;
}

/** Stop the clock and let an in-flight step finish before serializing the world. */
export async function saveBeforeShutdown(s: ServerState): Promise<string | undefined> {
  s.running = false;
  if (!s.started) return;
  const deadline = Date.now() + 8000;
  while (s.world.plan || s.world.settlingDay) {
    if (Date.now() >= deadline) return "小镇仍在结算，尚未保存。请稍后重试。";
    await sleep(100);
  }
  try {
    saveToFile(s.world, s.currentSlot);
  } catch {
    return "保存失败，游戏已暂停。请检查磁盘空间和写入权限后重试。";
  }
}

export function getState(): ServerState | null {
  return state;
}

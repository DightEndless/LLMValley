import { faunaIds } from "./modules/mine/fauna-models.ts";
import { mountFunds } from "./modules/ui/family-funds.ts";
import {mountTelevision} from "./modules/ui/television.ts";
import { showJournal } from "./modules/ui/plan-journal.ts";
import { mountWorkshopItems, toggleAccessory } from "./modules/ui/wardrobe-controls.ts";
import { createResidentPreview } from "./modules/ui/resident-preview.ts";
import {openReflection} from "./modules/ui/reflection.ts";
import {designerPanel,submitProof} from "./modules/ui/designer.ts";
import {patterns} from "./modules/character/pattern.ts";
import {mountTailor} from "./modules/ui/tailor.ts";
import { starterAppearance } from "./modules/ui/title-appearance.ts";
import { RESIDENT_PRESETS } from "./modules/character/resident-presets.ts";
// ============================================================
// 前端主入口 —— 轮询 /api/state、时间平滑插值、HUD 交互绑定
// ============================================================

import {
  VoxelFarmRenderer,
  type BlueprintMapId,
  type OutdoorViewMode,
  type WorldRenderSnapshot,
  type ViewMode,
} from "./renderer.ts";
import { isInteriorMapId, type InteriorBlueprint } from "./modules/interior/scene.ts";
import { createCatchupCard } from "./modules/ui/catchup-card.ts";
import { createUsageConsole } from "./modules/ui/usage-console.ts";
import { createChannelsPanel } from "./modules/ui/channels-panel.ts";
import {
  createLlmPresetBar,
  createSaveModelAssignPanel,
  type LlmPresetsSnapshot,
  type PublicLlmPreset,
} from "./modules/ui/llm-presets.ts";
import { createSoundscape } from "./modules/audio/soundscape.ts";
import { createPhotoMode } from "./modules/ui/photo-mode.ts";
import { createJournalMotion } from "./modules/ui/journal-motion.ts";
import type { LightingPreset } from "./engine/lighting.ts";
import { mountLightSwitch } from "./modules/ui/light-switch.ts";
import type { ResidentGift } from "../src/types.ts";
import type { PlotState } from "./modules/crops.ts";
import {
  BODY_PRESETS,
  defaultAppearance,
  normalizeSlotList,
  type Appearance,
  type BodyPresetId,
  type BodyType,
  type ExpressionId,
  type EyeStyleId,
  type FaceShapeId,
  type Facing4,
  type HairStyleId,
  type InnerwearId,
  type MouthStyleId,
  type MultiSlotValue,
  type VoxelStyleId,
} from "./modules/character/skeleton.ts";
import { dyeControl, selectCloth } from "./modules/ui/cloth-dye-control.ts";
import type { TownBlueprint } from "./modules/town/blocks.ts";
import type { BotMapId, BotMoodId, RenderActionStep } from "./modules/character/billboard.ts";
import {
  hydratePaneThumbnails,
  scheduleActorPortraitSync,
  dialogueHead,
  syncAllWardrobeSheetsToServer,
} from "./modules/character/wardrobe-thumbs.ts";
import {
  CLIENT_PROTOCOL_VERSION,
  apiFetch,
  apiUrl,
  getConnectionConfig,
  isRemoteConnection,
  resetConnectionConfig,
  setConnectionConfig,
  testConnection,
} from "./modules/api-client.ts";
import {
  ITEM_KIND_LABEL,
  renderItemIconHtml,
  renderItemSlotHtml,
  resolveItemIconSpec,
} from "./modules/items/item-icons.ts";
import { Item3DShowcase } from "./modules/items/voxel-item.ts";
import { createInvitation } from "./modules/ui/invitation.ts";
import { assistantPanel } from "./modules/ui/assistant-panel.ts";
import { showConfirmDialog } from "./modules/ui/title-dom.ts";
import { createTitleScreen } from "./modules/ui/title-screen.ts";
import { driverDefault, setDesktopDrivers, desktopDrivers } from "./modules/ui/resident-drivers.ts";
import { onBackdropClick } from "./modules/ui/backdrop.ts";
import { setupPhone, setupPhoneMenu } from "./modules/ui/phone-link.ts";
const pairedView = typeof location !== "undefined" && new URLSearchParams(location.search).get("phone") === "1";
if (pairedView) document.documentElement.classList.add("paired-view");
import {
  collectSeenFormB,
  ensureVillagerDirectoryAssets,
  hasMetVillager,
  renderVillagerDirectoryHtml,
  type VillagerDirectoryFilter,
  type VillagerDirectorySort,
  type VillagerDossierProfile,
} from "./modules/ui/villager-directory.ts";
import {
  DEMO_MINE_REPORTS,
  isWorldTreeZone,
  type ApiMineCombatReport,
  type MineZoneKey,
} from "./modules/mine/scene.ts";

interface ApiBotRelationship {
  id: string;
  name: string;
  affinity: number;
  familiarity: number;
  lastMetAt?: number;
}

interface ApiBotCommitment {
  id: string;
  withName: string;
  text: string;
  dueDay: number;
  done: boolean;
}

interface ApiBotDiaryEntry {
  day: number;
  text: string;
}

interface ApiBotSpeech {
  text: string;
  at: number;
  toName?: string;
}

interface ApiCommunityBoard {
  id: string;
  title: string;
  desc: string;
  requirements: Array<{ item: string; itemId?: string; itemKind?: string; need: number; have: number }>;
  completedCount: number;
}

interface ApiDialogueEntry {
  threadId?:string;
  remote?: boolean;
  toIds?: string[];
  at: number;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  text: string;
  map: string;
}

interface ApiBot {
  id: string;
  name: string;
  x: number;
  y: number;
  /** bot 所在地图（后端下发，用于农场/城镇/海滩/湖区视图过滤） */
  map?: BotMapId;
  facing: "down" | "up" | "left" | "right";
  moving: boolean;
  energy: number;
  hunger: number;
  hp: number;
  wallet: number;
  activity: string;
  /** 动作时间线（用于 60 FPS 平滑走路与逐格干活） */
  timeline?: RenderActionStep[];
  /** LLM 情绪状态 */
  mood?: BotMoodId;
  /** LLM 简短独白 */
  thought?: string;
  /** 居住方式：合住主农舍或农场独居小屋 */
  housing?: "shared" | "cottage";
  /** 与其他居民的关系好感度 */
  relationships?: ApiBotRelationship[];
  /** 与其他居民的约定/承诺 */
  planJournal?: import("../src/render/plan-journal.ts").PlanJournal;
  commitments?: ApiBotCommitment[];
  /** 居民日记 */
  growth?: Array<{day:number;kind:string;topic:string;text:string;end?:string}>;
  diary?: ApiBotDiaryEntry[];
  /** 双人对话气泡发言 */
  speech?: ApiBotSpeech;
  bag: Array<{ id?: string; name: string; count: number; kind?: string; quality?: number }>;
  bagCapacity?: number;
  bagSlots?: number;
  minePlayback?: ApiMineCombatReport;
  dreamRoute?:ApiMineCombatReport["route"];
  mineRescue?:{time:number;helper:string};
  mineLog?:{day:number;time:number;summary:string;note?:string;rounds?:string[]}[];
  dreamLog?: {day:number;text:string}[];
  dreamNotes?: {day:number;text:string;position?:string;companions:string[];blessings?:string[];relics?:string[];drinks?:string[];result?:string;bookmarked?:boolean}[];
  liveMine?: { startedAt: number; until: number; report: ApiMineCombatReport };
  /** 角色外观（后端存档里的） */
  appearance?: Record<string, unknown>;
  /** 性别标签：male / female / machine（纯标签，不影响外观） */
  gender?: "male" | "female" | "machine";
}

interface ApiCalendarSnapshot {
  day: number;
  season: string;
  dayOfSeason: number;
  weekday: number;
  weekdayLabel: string;
  isWeekend: boolean;
  closedShops: Array<{ shopId: string; name: string; reason: string }>;
  weekendMarket: {
    openToday: boolean;
    activeNow: boolean;
    hours: string;
    place: string;
    sellBonusPct: number;
  };
  festival: {
    id: string;
    name: string;
    theme: string;
    activeNow: boolean;
    hours: string;
    place: string;
    map: string;
  } | null;
  upcomingFestival: {
    id: string;
    name: string;
    daysUntil: number;
    dayOfSeason: number;
    hours: string;
    place: string;
  } | null;
}

interface HeartEventPayload {
  eventId: string;
  npcId: string;
  npcName: string;
  botName: string;
  title: string;
  location: string;
  portraitVariant?: "formB" | "default";
  beats: string[];
}

interface DaySettlementPayload {
  settledDay: number;
  morningSave?: {day:number; savedAt?:number; history:boolean};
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

interface ApiState extends WorldRenderSnapshot {
  meteor?:{day:number;time:number};
  mineRooms?:import("./modules/mine/scene.ts").MineRoom[];
  dreamRooms?:import("./modules/mine/scene.ts").MineRoom[];
  dreamBattles?:(import("../src/core/tree-dream.ts").DreamBattle & {enemyName?:string})[];
  callAllowance?: number | null;
  chatMode?: LlmMode;
  externalResidents?: string[];
  driverWorld?: string;
  desktopDrivers?: boolean;
  needsProof?:boolean;
  townLife?: { residentGifts?: ResidentGift[] } & Pick<import("../src/types.ts").TownLife,"walletLedger"|"goldReceipts">;
  publicLedger?: import("../src/types.ts").PublicTreasuryEntry[];
  publicTreasury?: number;
  protocolVersion?: number;
  serverTime?: number;
  exactTime?: number;
  thinking?: boolean;
  prefetching?: boolean;
  thinkingBots?: string[];
  daySettlement?: DaySettlementPayload | null;
  settlingNight?: { day: number; season: string } | null;
  heartEvent?: HeartEventPayload | null;
  autoPlanNextDay?: boolean;
  autoContinueDay?: boolean;
  started?: boolean;
  currentSlot?: string;
  catchupCursor?: { time: number; seq: number; mailIds: string[] };
  calendar?: ApiCalendarSnapshot;
  bots: ApiBot[];
  /** 旧后端兼容字段（新后端改走独立 GET /api/town） */
  town?: TownBlueprint;
  /** 广场公告栏共同项目 */
  board?: ApiCommunityBoard;
  /** 广场公告栏每日邻里小委托 */
  dailyCommissions?: Array<{
    id?: string;
    npcId?: string;
    npcName?: string;
    giver?: string;
    itemId?: string;
    itemName?: string;
    itemKind?: string;
    item?: string;
    count?: number;
    need?: number;
    title?: string;
    rewardGold?: number;
    reward?: number;
    expiresDay?: number;
    note?: string;
    completed?: boolean;
  }>;
  /** 最近居民对话流 */
  recentDialogues?: ApiDialogueEntry[];
  chest?: Array<{ id?: string; name: string; count: number; kind?: string; quality?: number }>;
  chestCapacity?: number;
  shippingBin?: Array<{ id?: string; name: string; count: number; kind?: string; subtotal: number; quality?: number }>;
  running: boolean;
  speed: number;
  seenNpcForms?: string[];
  recentActions: Array<{ at: number; type: string; desc: string; botId?: string }>;
}

interface SaveSlotInfo {
  slot: string;
  day: number;
  season: string;
  savedAt: number;
  bots: string[];
  weather?: string;
}

interface SavesListResponse {
  ok?: boolean;
  currentSlot?: string;
  saves?: SaveSlotInfo[];
  error?: string;
}

type LlmProtocol = "openai-compatible" | "openai" | "anthropic" | "google";
type LlmMode = "fake" | "hybrid" | "live";
type LlmReasoningEffort = "low" | "medium" | "high" | "auto";
type NpcLlmMode = "follow" | "custom";

interface NpcLlmConfigResponse {
  protocol?: LlmProtocol;
  baseURL?: string;
  model?: string;
  hasApiKey?: boolean;
  apiKeyMasked?: string;
  reasoningEffort?: LlmReasoningEffort;
  maxTokens?: number;
}

interface LlmConfigResponse {
  ok?: boolean;
  protocol?: LlmProtocol;
  baseURL?: string;
  model?: string;
  mode?: LlmMode;
  vision?: boolean;
  npcAiDialogue?: boolean;
  proactiveChat?: boolean;
  npcLlmMode?: NpcLlmMode;
  npcLlm?: NpcLlmConfigResponse;
  hasApiKey?: boolean;
  apiKeyMasked?: string;
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: LlmReasoningEffort;
  error?: string;
}

interface LlmTestResponse {
  ok?: boolean;
  latencyMs?: number;
  reply?: string;
  error?: string;
}

interface ChatMessageItem {
  id: string;
  seq: number;
  botId: string;
  role: "user" | "bot" | "aside";
  sender: string;
  source: string;
  text: string;
  at: number;
  realAt: number;
  delivered?: boolean;
}

type TraceKind = "wakeup" | "chat_turn" | "thought" | "tool_call" | "tool_result" | "summary";

interface TraceUsage {
  promptTokens: number;
  completionTokens: number;
  cachedPromptTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
}

interface UsageTotals {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  cachedPromptTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
}

interface TraceItem {
  seq: number;
  botId: string;
  botName: string;
  at: number;
  realAt: number;
  kind: TraceKind;
  title: string;
  detail?: string;
  ok?: boolean;
  usage?: TraceUsage;
}

const SEASON_CN: Record<string, string> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  winter: "冬",
};

const WEATHER_LABEL: Record<string, string> = {
  sunny: "☀ 晴朗",
  cloudy: "⛅ 多云",
  rain: "🌧 小雨",
  storm: "⛈ 雷雨",
  snow: "❄ 降雪",
};

const STAGE_LABEL = ["种子", "嫩芽", "幼苗", "花苞", "已成熟 ✨"];

function formatClock(minutes: number): string {
  const inDay = ((Math.floor(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(inDay / 60);
  const m = inDay % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function dayPhaseIcon(minutes: number): string {
  const h = (((minutes % 1440) + 1440) % 1440) / 60;
  if (h < 5.5 || h >= 19.5) return "🌙";
  if (h < 8.5) return "🌅";
  if (h < 16.5) return "☀️";
  return "🌇";
}

function bootstrap(): void {
  let nextErrorReport=0;
  function reportError(kind:string,reason:unknown){
    if(Date.now()<nextErrorReport) return;
    nextErrorReport=Date.now()+1000;
    const message=String(reason instanceof Error ? reason.stack || reason.message : reason).slice(0,1600);
    void apiFetch("/api/diagnostics",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({kind,message})}).catch(()=>{});
  }
  window.addEventListener("error",event=>reportError("error",event.error??event.message));
  window.addEventListener("unhandledrejection",event=>reportError("promise",event.reason));
  document.addEventListener("webglcontextlost",()=>reportError("webgl","WebGL context lost"),true);
  const mount = document.getElementById("viewport")!;
  const renderer = new VoxelFarmRenderer(mount);
  const tvPlayer=mountTelevision();
  const followButton = document.getElementById("btn-follow-bot") as HTMLButtonElement;
  let followEnabled = false;
  const closeFollowZoom = (mode: ViewMode) => (isInteriorMapId(mode) ? 0.34 : 0.45);
  // 近景跟随时焦点略微上移，给角色头顶与气泡留出更舒适的上方构图空间
  const FOLLOW_OFFSET_Z = -1.6;
  const setFollow = (enabled: boolean) => {
    followEnabled = enabled;
    renderer.cameraCtrl.preserveFrameZoom = enabled;
    followButton.setAttribute("aria-pressed", String(enabled));
    followButton.textContent = "🎥";
    followButton.title = enabled
      ? "近景跟随中（大幅拖动画面或再次点击解除）"
      : "近景自动跟随当前居民（大幅拖动画面停止跟随）";
    if (enabled && !elCharDrawer.classList.contains("open")) {
      const pose = renderer.characters.getActorState(getActiveBotId());
      if (pose) {
        const map = mapIdToViewMode(pose.map);
        if (renderer.getViewMode() !== map) {
          switchViewMode(map, true, { fromAutoFollow: true });
        }
        renderer.cameraCtrl.focusAt(pose.x, pose.z + FOLLOW_OFFSET_Z, closeFollowZoom(map));
      }
    }
  };
  followButton.textContent = "🎥";
  followButton.addEventListener("click", () => setFollow(!followEnabled));
  renderer.cameraCtrl.onManualPan = () => {
    if(renderer.getViewMode()==="mine"&&watchMine){
      renderer.cameraCtrl.expeditionBounds=renderer.mineScene.parkCamera();
      freeViewing=true;
    }else setFollow(false);
  };
  // 暴露到 window，方便社区开发者或调试台替换 2D 纸片精灵表
  (window as unknown as Record<string, unknown>).AI_TOWN_RENDERER = renderer;

  // ---------- 状态与插值 ----------
  const lastBotBagCounts = new Map<string, Map<string, number>>();
  let previousResidentGiftIds: Set<string> | undefined;
  function detectAndShowItemPickups(st: ApiState): void {
    const gifts = st.townLife?.residentGifts ?? [];
    const received = new Map<string, number>();
    if (previousResidentGiftIds) for (const gift of gifts) {
      if (previousResidentGiftIds.has(gift.id)) continue;
      for (const [index, item] of gift.items.entries()) {
        renderer.characters.spawnItemPickup(gift.fromId, item.id, item.name, -item.count, index);
        renderer.characters.spawnItemPickup(gift.toId, item.id, item.name, item.count, index);
        const key = `${gift.toId}:${item.id || item.name}`;
        received.set(key, (received.get(key) ?? 0) + item.count);
      }
    }
    previousResidentGiftIds = new Set(gifts.map((gift) => gift.id));
    for (const bot of st.bots ?? []) {
      const nextMap = new Map<string, number>();
      const nameByKey = new Map<string, { id: string; name: string }>();
      for (const item of bot.bag ?? []) {
        const key = item.id || item.name;
        nextMap.set(key, (nextMap.get(key) ?? 0) + item.count);
        if (!nameByKey.has(key)) {
          nameByKey.set(key, { id: item.id ?? "", name: item.name });
        }
      }
      const prevMap = lastBotBagCounts.get(bot.id);
      lastBotBagCounts.set(bot.id, nextMap);
      if (!prevMap) continue; // 首次快照/读档不触发飘字
      let shown = 0;
      for (const [key, count] of nextMap) {
        const delta = count - (prevMap.get(key) ?? 0) - (received.get(`${bot.id}:${key}`) ?? 0);
        if (delta > 0) {
          const meta = nameByKey.get(key)!;
          renderer.characters.spawnItemPickup(bot.id, meta.id, meta.name, delta, shown);
          shown++;
        }
      }
    }
  }

  let latestState: ApiState | null = null;
  /** 各静态蓝图地图是否已从后端成功拉取 */
  const BLUEPRINT_IDS: readonly BlueprintMapId[] = ["town", "beach", "lake", "forest", "mountain"];
  const mapApplied: Record<BlueprintMapId, boolean> = {
    town: false,
    beach: false,
    lake: false,
    forest: false,
    mountain: false,
  };
  const mapLoading: Record<BlueprintMapId, boolean> = {
    town: false,
    beach: false,
    lake: false,
    forest: false,
    mountain: false,
  };
  const interiorBlueprints = new Map<string, InteriorBlueprint>();
  let interiorsLoaded = false;
  let interiorsLoading = false;
  let interiorsUnsupported = false;
  const interiorSingleLoading = new Set<string>();
  let pinnedViewByUser = false;
  let lastTrackedBotId: string | null = null;
  let lastTrackedBotMap: BotMapId | undefined = undefined;
  let smoothTime: number | null = null;
  let targetServerTime = 360;
  let liveRunning = true;
  let liveSpeed = 1;
  let liveThinking = false;
  let livePrefetching = false;
  const elNightSettlingOverlay = document.getElementById("night-settling-overlay") as HTMLElement | null;
  const elNightSettlingTitle = document.getElementById("night-settling-title") as HTMLElement | null;
  const elMorningPlanningOverlay = document.getElementById("morning-planning-overlay") as HTMLElement | null;
  const elMorningPlanningTitle = document.getElementById("morning-planning-title") as HTMLElement | null;
  const elMorningPlanningSub = document.getElementById("morning-planning-sub") as HTMLElement | null;
  let awaitingResumePlanning = false;
  let watchingMorningLoad = false;
  let resumePlanningSawThinking = false;
  let resumePlanningEnteredAt = 0;
  let resumePlanningGraceTimer: number | null = null;
  const elHeartEventModal = document.getElementById("heart-event-modal") as HTMLElement | null;
  const elHeartEventPortrait = document.getElementById("heart-event-portrait") as HTMLImageElement | null;
  const elHeartEventBadge = document.getElementById("heart-event-badge") as HTMLElement | null;
  const elHeartEventTitle = document.getElementById("heart-event-title") as HTMLElement | null;
  const elHeartEventSub = document.getElementById("heart-event-sub") as HTMLElement | null;
  const elHeartEventBody = document.getElementById("heart-event-body") as HTMLElement | null;
  const elBtnHeartEventClose = document.getElementById("btn-heart-event-close") as HTMLButtonElement | null;
  const elDaySettlementModal = document.getElementById("day-settlement-modal") as HTMLElement | null;
  const elDaySettlementTitle = document.getElementById("day-settlement-title") as HTMLElement | null;
  const elDaySettlementNextBadge = document.getElementById("day-settlement-next-badge") as HTMLElement | null;
  const elDaySettlementBody = document.getElementById("day-settlement-body") as HTMLElement | null;
  const elDaySettlementStatus = document.getElementById("day-settlement-status") as HTMLElement | null;
  const elBtnDaySettlementSave = document.getElementById("btn-day-settlement-save") as HTMLButtonElement | null;
  const elBtnDaySettlementSaveExit = document.getElementById("btn-day-settlement-save-exit") as HTMLButtonElement | null;
  const elBtnDaySettlementPlan = document.getElementById("btn-day-settlement-plan") as HTMLButtonElement | null;
  const elBtnDaySettlementContinue = document.getElementById("btn-day-settlement-continue") as HTMLButtonElement | null;
  const elBtnDsOpenDialogue = document.getElementById("btn-ds-open-dialogue") as HTMLButtonElement | null;
  const elBtnDsOpenChat = document.getElementById("btn-ds-open-chat") as HTMLButtonElement | null;
  const elBtnDsOpenTrace = document.getElementById("btn-ds-open-trace") as HTMLButtonElement | null;
  let settlementSavedPanels: { chatOpen: boolean; traceOpen: boolean; dialogueCollapsed: boolean } | null = null;
  let toggleChatDrawerAction: ((opts?: { forceOpen?: boolean; keepOthers?: boolean; focusInput?: boolean }) => void) | null = null;
  let toggleTraceDrawerAction: ((opts?: { forceOpen?: boolean; keepOthers?: boolean }) => void) | null = null;

  function syncSettlementPanelUI(): void {
    const chatOpen = Boolean(document.getElementById("chat-drawer")?.classList.contains("open"));
    const traceOpen = Boolean(document.getElementById("trace-drawer")?.classList.contains("open"));
    const dlgCard = document.getElementById("dialogue-card");
    const dialogueOpen = Boolean(dlgCard && !dlgCard.classList.contains("collapsed"));
    const inSettlement = document.body.classList.contains("settlement-open");
    document.body.classList.toggle("settlement-chat-open", inSettlement && chatOpen);
    document.body.classList.toggle("settlement-trace-open", inSettlement && traceOpen);
    document.body.classList.toggle("settlement-dialogue-open", inSettlement && dialogueOpen);
    elBtnDsOpenDialogue?.classList.toggle("active", dialogueOpen);
    elBtnDsOpenDialogue?.setAttribute("aria-pressed", String(dialogueOpen));
    elBtnDsOpenChat?.classList.toggle("active", chatOpen);
    elBtnDsOpenChat?.setAttribute("aria-pressed", String(chatOpen));
    elBtnDsOpenTrace?.classList.toggle("active", traceOpen);
    elBtnDsOpenTrace?.setAttribute("aria-pressed", String(traceOpen));
  }

  document.getElementById("btn-ds-open-handbook")?.addEventListener("click", () => {
    document.getElementById("btn-handbook")?.click();
  });
  elBtnDsOpenDialogue?.addEventListener("click", () => {
    document.getElementById("dialogue-card")?.classList.toggle("collapsed");
    syncSettlementPanelUI();
  });
  elBtnDsOpenChat?.addEventListener("click", () => {
    toggleChatDrawerAction?.({ keepOthers: true, focusInput: true });
    syncSettlementPanelUI();
  });
  elBtnDsOpenTrace?.addEventListener("click", () => {
    toggleTraceDrawerAction?.({ keepOthers: true });
    syncSettlementPanelUI();
  });
  const elSettlementAutoPlan = document.getElementById("settlement-auto-plan") as HTMLInputElement | null;
  const elSettingAutoPlanNextDay = document.getElementById("setting-auto-plan-next-day") as HTMLInputElement | null;
  const dayMenus = document.querySelectorAll<HTMLSelectElement>(".day-run select");

  const confirmedRun = {autoPlanNextDay:false, autoContinueDay:false, remainingDays:undefined as number|undefined};
  let currentDaySettlement: DaySettlementPayload | null = null;
  let lastRenderedSettlementKey = "";

  // 注入与主菜单一致的暖纸高对比日终结算样式（确保长日记易读、深浅分明）
  if (!document.getElementById("day-settlement-theme-style")) {
    const st = document.createElement("style");
    st.id = "day-settlement-theme-style";
    st.textContent = `
      .day-settlement-dialog {
        width: min(94vw, 880px);
        max-height: 88vh;
        display: flex;
        flex-direction: column;
        background: #f6eedc;
        color: #2c1e12;
        border: 2px solid #8c653a;
        border-radius: 14px;
        box-shadow: 0 24px 60px rgba(24, 14, 6, 0.55), inset 0 1px 0 rgba(255, 250, 238, 0.9);
        overflow: hidden;
        font-family: inherit;
      }
      .ds-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        padding: 14px 20px;
        background: linear-gradient(180deg, #efe2c6 0%, #e7d5b1 100%);
        border-bottom: 1px solid #cdb284;
      }
      .ds-head-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .ds-head-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .ds-tool-btn {
        padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer;
        border: 1px solid #c5a373; background: #fffbf2; color: #4a3016;
        transition: background 0.14s ease, border-color 0.14s ease;
      }
      .ds-tool-btn:hover { background: #f2e2c4; border-color: #9b7341; }
      .ds-tool-btn.active {
        background: #8c5a2b; color: #fffaf0; border-color: #633c18;
      }
      .ds-tool-btn.active:hover { background: #9c6734; border-color: #633c18; }
      body.settlement-open {
        --ds-side-w: min(380px, calc(100vw - 24px));
      }
      @media (min-width: 1200px) {
        body.settlement-open {
          --ds-side-w: clamp(296px, calc((100vw - 860px) / 2 - 28px), 410px);
        }
        body.settlement-open .day-settlement-dialog {
          width: clamp(540px, calc(100vw - 720px), 840px);
          max-height: 90vh;
        }
      }
      body.settlement-open .hud-top-left-stack {
        z-index: 1250 !important;
        top: 14px;
        left: 14px;
      }
      body.settlement-open .hud-top-left-stack > .almanac-widget,
      body.settlement-open .hud-top-left-stack > #community-card {
        display: none !important;
      }
      body.settlement-open #dialogue-card {
        width: var(--ds-side-w) !important;
        max-width: calc(100vw - 28px) !important;
        pointer-events: auto !important;
      }
      body.settlement-open #dialogue-card:not(.collapsed) {
        display: flex;
        flex-direction: column;
        max-height: calc(100vh - 28px);
      }
      body.settlement-open.settlement-trace-open #dialogue-card:not(.collapsed) {
        height: calc(44vh - 20px);
        max-height: calc(44vh - 20px);
      }
      body.settlement-open #dialogue-card:not(.collapsed) .community-body,
      body.settlement-open #dialogue-card:not(.collapsed) .dialogue-section {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }
      body.settlement-open #dialogue-card:not(.collapsed) .dialogue-list {
        flex: 1;
        min-height: 0;
        max-height: none !important;
        overflow-y: auto;
      }
      body.settlement-open #trace-drawer.open {
        z-index: 1250 !important;
        left: 14px !important;
        right: auto !important;
        width: var(--ds-side-w) !important;
        top: 58px !important;
        bottom: 14px !important;
        height: auto !important;
      }
      body.settlement-open.settlement-dialogue-open #trace-drawer.open {
        top: calc(44vh + 4px) !important;
        bottom: 14px !important;
      }
      body.settlement-open #chat-drawer.open {
        z-index: 1250 !important;
        right: 14px !important;
        left: auto !important;
        width: var(--ds-side-w) !important;
        top: 14px !important;
        bottom: 14px !important;
        height: auto !important;
      }
      body.settlement-open #handbook-modal.open {
        z-index: 1270 !important;
      }
      .ds-title { font-size: 18px; font-weight: 800; color: #3a2410; letter-spacing: 0.02em; }
      .ds-next-pill {
        font-size: 12.5px; font-weight: 600; color: #5b3e1f;
        background: rgba(255, 250, 238, 0.85);
        border: 1px solid #cbb082;
        padding: 3px 10px; border-radius: 999px;
      }
      .ds-status-pill {
        font-size: 12.5px; font-weight: 600; color: #5b3e1f;
        background: rgba(198, 146, 52, 0.16);
        border: 1px solid rgba(176, 124, 42, 0.4);
        padding: 4px 11px; border-radius: 999px;
      }
      .ds-status-pill.is-ready { background: rgba(74, 142, 74, 0.15); border-color: rgba(66, 130, 66, 0.45); color: #245724; }
      .ds-status-pill.is-planning { background: rgba(196, 128, 36, 0.18); border-color: rgba(180, 114, 24, 0.5); color: #7a460b; }
      .ds-body {
        flex: 1; overflow-y: auto; padding: 16px 20px;
        display: flex; flex-direction: column; gap: 14px;
        background: #f8f2e4;
      }
      .ds-stats-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .ds-stat-chip {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 5px 12px; border-radius: 999px;
        background: #fffaf0; border: 1px solid #d7c19b;
        color: #3a2614; font-size: 13px; font-weight: 600;
      }
      .ds-stat-chip.treasury { background: #fdf2d6; border-color: #d3a650; color: #6a440c; }
      .ds-diary-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
        gap: 14px;
      }
      .ds-card {
        background: #fffbf2;
        border: 1px solid #d8c29d;
        border-radius: 10px;
        padding: 14px 16px;
        box-shadow: 0 2px 6px rgba(72, 46, 18, 0.06);
      }
      .ds-card-title {
        font-size: 14.5px; font-weight: 800; color: #3d2612;
        margin-bottom: 10px; padding-bottom: 7px;
        border-bottom: 1px solid #eadbc0;
        display: flex; align-items: center; gap: 6px;
      }
      .ds-diary-block {
        margin-bottom: 10px; padding: 8px 10px; border-radius: 7px;
        background: #faf3e4; border-left: 3px solid #c59143;
      }
      .ds-diary-block:last-child { margin-bottom: 0; }
      .ds-diary-tag {
        display: inline-block; font-size: 11.5px; font-weight: 700;
        color: #7a4f1b; background: #f0dfc0;
        padding: 1px 7px; border-radius: 4px; margin-bottom: 5px;
      }
      .ds-diary-prose {
        font-size: 13.5px; line-height: 1.72; color: #2b1d10;
        white-space: pre-wrap; word-break: break-word;
      }
      .ds-list { margin: 0; padding-left: 18px; font-size: 13.5px; line-height: 1.7; color: #352414; }
      .ds-list li { margin-bottom: 4px; }
      .ds-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
      .ds-footer {
        display: flex; align-items: center; justify-content: space-between;
        gap: 12px; flex-wrap: wrap;
        padding: 12px 20px;
        background: #efe2c6;
        border-top: 1px solid #cdb284;
      }
      .ds-toggles { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .ds-check {
        display: inline-flex; align-items: center; gap: 6px;
        font-size: 13px; font-weight: 600; color: #3d2814; cursor: pointer;
      }
      .ds-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .ds-btn {
        padding: 7px 13px; border-radius: 8px;
        border: 1px solid #a88354; background: #fff9ec; color: #3a2410;
        font-size: 13px; font-weight: 700; cursor: pointer;
        transition: background 0.15s, border-color 0.15s;
      }
      .ds-btn:hover:not(:disabled) { background: #f5e6c8; border-color: #8c6230; }
      .ds-btn:disabled { opacity: 0.55; cursor: not-allowed; }
      .ds-btn-plan { background: #f2e1bc; border-color: #b5843c; color: #4d2e0b; }
      .ds-btn-primary {
        background: linear-gradient(180deg, #c97f34 0%, #a96220 100%);
        border-color: #864912; color: #fffaf0;
      }
      .ds-btn-primary:hover:not(:disabled) { background: linear-gradient(180deg, #d68b3e 0%, #b86c25 100%); }
      .ds-empty { font-size: 13.5px; color: #6b5236; padding: 12px 0; }
      body.theme-dark-scene .day-settlement-dialog {
        background: #271d14; color: #f3e6ce; border-color: #7d5b36;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 232, 190, 0.08);
      }
      body.theme-dark-scene .ds-head, body.theme-dark-scene .ds-footer {
        background: #211810; border-color: #563e24;
      }
      body.theme-dark-scene .ds-title { color: #f6e2b8; }
      body.theme-dark-scene .ds-next-pill { background: #332518; border-color: #6b4e2e; color: #edd7b0; }
      body.theme-dark-scene .ds-tool-btn { background: #332518; border-color: #705230; color: #f2dfb9; }
      body.theme-dark-scene .ds-tool-btn:hover { background: #46321f; border-color: #9e7544; }
      body.theme-dark-scene .ds-tool-btn.active { background: #b57732; border-color: #df9e4f; color: #fffaf0; }
      body.theme-dark-scene .ds-tool-btn.active:hover { background: #c5843b; }
      body.theme-dark-scene .ds-status-pill { background: rgba(212, 158, 66, 0.16); border-color: #8c6533; color: #f0d6a3; }
      body.theme-dark-scene .ds-status-pill.is-ready { background: rgba(74, 156, 82, 0.2); border-color: #4f8e56; color: #b7eab9; }
      body.theme-dark-scene .ds-body { background: #1e1610; }
      body.theme-dark-scene .ds-stat-chip { background: #2e2217; border-color: #63482b; color: #f2e4c9; }
      body.theme-dark-scene .ds-stat-chip.treasury { background: #3b2b15; border-color: #9b7030; color: #f8dca0; }
      body.theme-dark-scene .ds-card { background: #2b2016; border-color: #5c4328; }
      body.theme-dark-scene .ds-card-title { color: #f5e2bc; border-bottom-color: #4b3620; }
      body.theme-dark-scene .ds-diary-block { background: #221911; border-left-color: #d09a43; }
      body.theme-dark-scene .ds-diary-tag { background: #3c2b17; color: #f2cf8c; }
      body.theme-dark-scene .ds-diary-prose, body.theme-dark-scene .ds-list { color: #efe2c8; }
      body.theme-dark-scene .ds-check { color: #ebd9b8; }
      body.theme-dark-scene .ds-btn { background: #34261a; border-color: #6f5130; color: #f3e4c7; }
      body.theme-dark-scene .ds-btn:hover:not(:disabled) { background: #433120; }
      body.theme-dark-scene .ds-btn-plan { background: #463218; border-color: #9e7234; color: #fae0a8; }
      .night-settling-card {
        width: min(440px, 88vw);
        padding: 28px 26px;
        border-radius: 16px;
        background: #f6eedc;
        color: #2c1e12;
        border: 2px solid #9a7446;
        box-shadow: 0 22px 54px rgba(18, 11, 5, 0.52);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
      }
      .night-settling-moon { font-size: 34px; line-height: 1; }
      .night-settling-title { font-size: 18px; font-weight: 800; color: #2b1a0c; letter-spacing: 0.3px; }
      .night-settling-sub { font-size: 13.5px; line-height: 1.6; color: #5c4328; }
      body.theme-dark-scene .night-settling-card {
        background: #271d14;
        color: #f3e6ce;
        border-color: #7d5b36;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
      }
      body.theme-dark-scene .night-settling-title { color: #f6e2b8; }
      body.theme-dark-scene .night-settling-sub { color: #d8c29b; }
      .heart-event-dialog {
        width: min(580px, 92vw);
        max-height: 84vh;
        display: flex;
        flex-direction: column;
        border-radius: 16px;
        background: #f6eedc;
        color: #2c1e12;
        border: 2px solid #9a7446;
        box-shadow: 0 24px 60px rgba(18, 11, 5, 0.56);
        overflow: hidden;
      }
      .he-head {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 16px 20px;
        background: #efe2c6;
        border-bottom: 1px solid #cdb284;
      }
      .he-portrait-wrap {
        width: 72px;
        height: 72px;
        border-radius: 12px;
        overflow: hidden;
        border: 2px solid #b58d56;
        background: #e3d2b0;
        flex-shrink: 0;
      }
      .he-portrait { width: 100%; height: 100%; object-fit: cover; object-position: 50% 18%; display: block; }
      .he-meta { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .he-badge {
        display: inline-block;
        align-self: flex-start;
        font-size: 11.5px;
        font-weight: 700;
        padding: 2px 9px;
        border-radius: 999px;
        background: #e5cf9e;
        color: #5a3810;
      }
      .he-title { margin: 0; font-size: 18px; font-weight: 800; color: #2b1a0c; }
      .he-sub { font-size: 12.5px; color: #684d2f; }
      .he-body {
        padding: 18px 22px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
        background: #fbf5e8;
      }
      .he-beat {
        margin: 0;
        font-size: 14.5px;
        line-height: 1.8;
        color: #2d1e12;
      }
      .he-footer {
        display: flex;
        justify-content: flex-end;
        padding: 12px 20px;
        background: #efe2c6;
        border-top: 1px solid #cdb284;
      }
      body.theme-dark-scene .heart-event-dialog { background: #271d14; color: #f3e6ce; border-color: #7d5b36; }
      body.theme-dark-scene .he-head, body.theme-dark-scene .he-footer { background: #211810; border-color: #563e24; }
      body.theme-dark-scene .he-badge { background: #463218; color: #f8dca0; }
      body.theme-dark-scene .he-title { color: #f6e2b8; }
      body.theme-dark-scene .he-sub { color: #cdb288; }
      body.theme-dark-scene .he-body { background: #1e1610; }
      body.theme-dark-scene .he-beat { color: #f2e5cc; }
      .ds-events-details {
        margin-top: 10px;
        border-top: 1px dashed #d4be96;
        padding-top: 8px;
      }
      .ds-events-details summary {
        font-size: 12px;
        font-weight: 700;
        color: #7c5c38;
        cursor: pointer;
        user-select: none;
      }
      .ds-events-details ul {
        margin: 6px 0 0;
        padding-left: 18px;
        font-size: 12.5px;
        line-height: 1.6;
        color: #5b432a;
      }
      body.theme-dark-scene .ds-events-details { border-top-color: #543d25; }
      body.theme-dark-scene .ds-events-details summary { color: #d6bc8f; }
      body.theme-dark-scene .ds-events-details ul { color: #d5c19e; }
      #char-drawer.char-drawer {
        top: 50%;
        left: 50%;
        right: auto;
        transform: translate(-50%, -50%);
        width: min(880px, 94vw);
        height: min(650px, 86vh);
        max-height: 86vh;
        padding: 0;
        gap: 0;
        border-radius: 14px !important;
        clip-path: none !important;
        background: #f6eedc !important;
        color: #2c1e12 !important;
        border: 2px solid #9a7446 !important;
        box-shadow: 0 0 0 100vmax rgba(15, 10, 5, 0.54), 0 24px 60px rgba(15, 10, 5, 0.52) !important;
      }
      #char-drawer .drawer-head {
        padding: 12px 16px;
        background: #efe2c6;
        border-bottom: 1px solid #cdb284;
        color: #2b1a0c;
        margin: 0;
      }
      .char-studio-split {
        flex: 1;
        min-height: 0;
        display: flex;
        overflow: hidden;
      }
      .char-stage-pane {
        width: 320px;
        flex-shrink: 0;
        padding: 16px 14px;
        background: linear-gradient(180deg, #efe2c6 0%, #e4d2ae 100%);
        border-right: 1px solid #cdb284;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }
      .char-preview-host {
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
      }
      .char-preview-host .lv-preview {
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
      }
      .char-preview-host .lv-preview-canvas {
        width: 100%;
        max-width: 286px;
        height: 360px;
        border-radius: 12px;
        background: radial-gradient(circle at 50% 42%, rgba(255, 250, 236, 0.92), rgba(226, 206, 170, 0.72));
        border: 1px solid #c4a472;
        cursor: grab;
        touch-action: none;
      }
      .char-preview-host .lv-preview-canvas:active { cursor: grabbing; }
      .char-preview-host .lv-actions {
        display: flex;
        gap: 6px;
        justify-content: center;
        flex-wrap: wrap;
      }
      .char-preview-host .lv-actions button {
        padding: 5px 11px;
        border-radius: 7px;
        border: 1px solid #a88354;
        background: #fff9ec;
        color: #3a2410;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .char-preview-host .lv-actions button:hover { background: #f3e3c2; }
      .char-preview-host .lv-hint {
        margin: 0;
        font-size: 12px;
        color: #6b5134;
        text-align: center;
      }
      .char-controls-pane {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        padding: 12px 14px 8px;
        gap: 8px;
        overflow: hidden;
        background: #fbf5e8;
      }
      .char-controls-pane .drawer-body { flex: 1; min-height: 0; overflow-y: auto; }
      body.theme-dark-scene #char-drawer.char-drawer {
        background: #271d14 !important;
        color: #f3e6ce !important;
        border-color: #7d5b36 !important;
        box-shadow: 0 0 0 100vmax rgba(5, 3, 2, 0.68), 0 24px 60px rgba(0, 0, 0, 0.72) !important;
      }
      body.theme-dark-scene #char-drawer .drawer-head {
        background: #211810;
        border-bottom-color: #563e24;
        color: #f6e2b8;
      }
      body.theme-dark-scene .char-stage-pane {
        background: linear-gradient(180deg, #241b12 0%, #1b140e 100%);
        border-right-color: #563e24;
      }
      body.theme-dark-scene .char-preview-host .lv-preview-canvas {
        background: radial-gradient(circle at 50% 42%, rgba(72, 54, 36, 0.72), rgba(26, 19, 13, 0.9));
        border-color: #66492a;
      }
      body.theme-dark-scene .char-preview-host .lv-actions button {
        background: #34261a;
        border-color: #6f5130;
        color: #f3e4c7;
      }
      body.theme-dark-scene .char-preview-host .lv-actions button:hover { background: #433120; }
      body.theme-dark-scene .char-preview-host .lv-hint { color: #cbb288; }
      body.theme-dark-scene .char-controls-pane { background: #221911; }
      @media (max-width: 760px) {
        .char-studio-split { flex-direction: column; overflow-y: auto; }
        .char-stage-pane { width: auto; border-right: none; border-bottom: 1px solid #cdb284; padding: 10px; }
        .char-preview-host .lv-preview-canvas { height: 220px; max-width: 220px; }
      }
    `;
    document.head.appendChild(st);
  }

  const SEASON_LABEL_UI: Record<string, string> = { spring: "春", summer: "夏", autumn: "秋", winter: "冬" };
  const WEATHER_LABEL_UI: Record<string, string> = { sunny: "晴朗", cloudy: "多云", rain: "小雨", snow: "降雪" };

  function syncSettlementCheckboxes(opts: { autoPlanNextDay?: boolean; autoContinueDay?: boolean; remainingDays?:number }): void {
    if (typeof opts.autoPlanNextDay === "boolean") {
      if (elSettlementAutoPlan) elSettlementAutoPlan.checked = opts.autoPlanNextDay;
      if (elSettingAutoPlanNextDay) elSettingAutoPlanNextDay.checked = opts.autoPlanNextDay;
    }
    if (typeof opts.autoContinueDay === "boolean") {
      dayMenus.forEach(menu => {
        const value = opts.autoContinueDay ? String(opts.remainingDays ?? "always") : "off";
        if (menu.dataset.active === value) return;
        menu.dataset.active = value;
        menu.replaceChildren(new Option("每天结算后暂停","off"),new Option("连续 10 天","10"),
          new Option("连续 28 天","28"),new Option("自定义天数…","custom"),new Option("不限天数","always"));
        if (opts.remainingDays) menu.add(new Option("剩余 "+opts.remainingDays+" 天","active"),0);
        menu.value = opts.remainingDays ? "active" : value;
        menu.dataset.selected = menu.value;
      });
    }
  }

  async function pushSettlementSettings(patch: { autoPlanNextDay?: boolean; autoContinueDay?: boolean; remainingDays?:number }): Promise<void> {
    const controls = [elSettlementAutoPlan, elSettingAutoPlanNextDay, ...Array.from(dayMenus)];
    for (const control of controls) if (control) control.disabled = true;
    syncSettlementCheckboxes(patch.autoContinueDay && !confirmedRun.autoContinueDay
      ? {...patch, autoPlanNextDay:true} : patch);
    try {
      const resp = await fetch("/api/day-settlement/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!resp.ok) throw Error();
      {
        const res = (await resp.json()) as {
          daySettlement?: DaySettlementPayload | null;
          remainingDays?:number;
          autoPlanNextDay?: boolean;
          autoContinueDay?: boolean;
        };
        if ("daySettlement" in res) {
          syncDaySettlement(res.daySettlement ?? null, res.autoContinueDay, res.autoPlanNextDay,res.remainingDays);
        }
      }
    } catch {
      syncSettlementCheckboxes(confirmedRun);
      window.alert("未能更新结算设置，请检查连接。");
    } finally {
      for (const control of controls) if (control) control.disabled = false;
    }
  }

  elSettlementAutoPlan?.addEventListener("change", () => {
    void pushSettlementSettings({ autoPlanNextDay: Boolean(elSettlementAutoPlan.checked) });
  });
  elSettingAutoPlanNextDay?.addEventListener("change", () => {
    void pushSettlementSettings({ autoPlanNextDay: Boolean(elSettingAutoPlanNextDay.checked) });
  });
  dayMenus.forEach(menu => {
    const input = document.createElement("input"), apply = document.createElement("button");
    input.type="number"; input.min="1"; input.required=true; input.value="10";
    input.setAttribute("aria-label","连续运行天数");
    apply.type="button"; apply.textContent="确认";
    input.hidden=apply.hidden=true;
    menu.after(input,apply);
    const submit = async (value:string) => {
      input.hidden=apply.hidden=true;
      await pushSettlementSettings({autoContinueDay:value!=="off",
        ...(/^[0-9]+$/.test(value) ? {remainingDays:Number(value)} : {})});
    };
    apply.onclick=()=>{
      if (input.reportValidity() && Number.isSafeInteger(input.valueAsNumber)) void submit(String(input.valueAsNumber));
    };
    menu.onchange=()=>{
      const value=menu.value;
      menu.value=menu.dataset.selected ?? "off";
      input.hidden=apply.hidden=value!=="custom";
      if (value==="custom") { input.select(); return; }
      if (value==="active") return;
      if (value==="always" && !window.confirm("全镇将持续跨日，内置模型和外部助手可能不断消耗 API 费用或账号额度。确认不限天数？")) return;
      void submit(value);
    };
  });

  elBtnDaySettlementSave?.addEventListener("click", async () => {
    if (elBtnDaySettlementSave) elBtnDaySettlementSave.disabled = true;
    try {
      const resp = await apiFetch("/api/save", { method: "POST" });
      const res = (await resp.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      showToast(res?.ok ? "已保存当前进度" : (res?.error ?? "保存失败，请稍后重试"));
    } catch {
      showToast("保存失败，请检查网络连接");
    } finally {
      if (elBtnDaySettlementSave) elBtnDaySettlementSave.disabled = false;
    }
  });

  elBtnDaySettlementSaveExit?.addEventListener("click", async () => {
    if (elBtnDaySettlementSaveExit) elBtnDaySettlementSaveExit.disabled = true;
    try {
      const saveResp = await apiFetch("/api/save", { method: "POST" });
      const saveRes = (await saveResp.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!saveRes?.ok) {
        showToast(saveRes?.error ?? "当前正在规划中，请稍后再保存退出");
        return;
      }
      const exitResp = await apiFetch("/api/saves/return-title", { method: "POST" });
      if (exitResp.ok) {
        syncDaySettlement(null);
        showToast("已保存并返回主菜单");
      } else {
        showToast("已保存，但返回主菜单失败");
      }
    } catch {
      showToast("保存退出失败，请检查网络连接");
    } finally {
      if (elBtnDaySettlementSaveExit) elBtnDaySettlementSaveExit.disabled = false;
    }
  });

  elBtnDaySettlementPlan?.addEventListener("click", async () => {
    if (elBtnDaySettlementPlan) elBtnDaySettlementPlan.disabled = true;
    try {
      const resp = await fetch("/api/day-settlement/plan", { method: "POST" });
      if (resp.ok) {
        const res = (await resp.json()) as { daySettlement?: DaySettlementPayload | null };
        if ("daySettlement" in res) syncDaySettlement(res.daySettlement ?? null);
      }
    } catch {
      if (elBtnDaySettlementPlan) elBtnDaySettlementPlan.disabled = false;
    }
  });

  elBtnDaySettlementContinue?.addEventListener("click", async () => {
    if (elBtnDaySettlementContinue) elBtnDaySettlementContinue.disabled = true;
    try {
      const resp = await fetch("/api/day-settlement/continue", { method: "POST" });
      if (resp.ok) {
        const res = (await resp.json()) as { daySettlement?: DaySettlementPayload | null };
        if ("daySettlement" in res) syncDaySettlement(res.daySettlement ?? null);
      }
    } catch {
      if (elBtnDaySettlementContinue) elBtnDaySettlementContinue.disabled = false;
    }
  });

  function formatDiaryHtml(rawText: string, esc: (s: string) => string): string {
    const trimmed = rawText.trim();
    if (!trimmed) return `<div class="ds-diary-prose">今天平稳度过，没有额外记录。</div>`;
    const blocks = trimmed.split(/\n{2,}/);
    const out: string[] = [];
    for (const block of blocks) {
      const b = block.trim();
      if (!b || b === "这一天，留下这些记录。") continue;
      const m = /^【([^】]+)】([^\n]*)\n([\s\S]+)$/.exec(b);
      if (m) {
        const tag = `${m[1]}${m[2] ? ` · ${m[2].replace(/：$/, "")}` : ""}`;
        const body = m[3]!.trim().replace(/^「([\s\S]*)」$/, "$1");
        out.push(`<div class="ds-diary-block"><span class="ds-diary-tag">${esc(tag)}</span><div class="ds-diary-prose">${esc(body)}</div></div>`);
      } else {
        out.push(`<div class="ds-diary-block"><div class="ds-diary-prose">${esc(b)}</div></div>`);
      }
    }
    return out.length ? out.join("") : `<div class="ds-diary-prose">${esc(trimmed)}</div>`;
  }

  let currentSettlingNight: { day: number; season: string } | null = null;
  let shownHeartEventId = "";

  function syncHeartEvent(ev: HeartEventPayload | null | undefined): void {
    if (!elHeartEventModal) return;
    if (!ev) {
      elHeartEventModal.classList.remove("open");
      elHeartEventModal.setAttribute("aria-hidden", "true");
      return;
    }
    if (shownHeartEventId === ev.eventId && !elHeartEventModal.classList.contains("open")) return;
    shownHeartEventId = ev.eventId;
    if (elHeartEventPortrait) {
      elHeartEventPortrait.src = `/assets/npc-portraits/${encodeURIComponent(ev.npcId)}.webp`;
      elHeartEventPortrait.alt = ev.npcName;
    }
    if (elHeartEventBadge) elHeartEventBadge.textContent = `✨ ${ev.location} · 心事件`;
    if (elHeartEventTitle) elHeartEventTitle.textContent = ev.title;
    if (elHeartEventSub) elHeartEventSub.textContent = `${ev.npcName} × ${ev.botName}`;
    if (elHeartEventBody) {
      elHeartEventBody.innerHTML = ev.beats.map((b) => `<p class="he-beat">${escapeHtml(b)}</p>`).join("");
    }
    elHeartEventModal.classList.add("open");
    elHeartEventModal.setAttribute("aria-hidden", "false");
  }

  elBtnHeartEventClose?.addEventListener("click", async () => {
    if (elHeartEventModal) {
      elHeartEventModal.classList.remove("open");
      elHeartEventModal.setAttribute("aria-hidden", "true");
    }
    try {
      await apiFetch("/api/heart-event/dismiss", { method: "POST" });
    } catch {}
  });

  function syncNightSettling(settling: { day: number; season: string } | null | undefined): void {
    if (settling !== undefined) currentSettlingNight = settling ?? null;
    if (!elNightSettlingOverlay) return;
    const show = Boolean(currentSettlingNight && !currentDaySettlement);
    elNightSettlingOverlay.classList.toggle("open", show);
    elNightSettlingOverlay.setAttribute("aria-hidden", show ? "false" : "true");
    if (show && currentSettlingNight && elNightSettlingTitle) {
      const sLabel = SEASON_LABEL_UI[currentSettlingNight.season] ?? currentSettlingNight.season;
      elNightSettlingTitle.textContent = `🌙 ${sLabel} · 第 ${currentSettlingNight.day} 天 · 全员已入睡`;
    }
    if (show) hideResumePlanningOverlay();
  }

  function hideResumePlanningOverlay(): void {
    awaitingResumePlanning = false;
    resumePlanningSawThinking = false;
    if (resumePlanningGraceTimer !== null) {
      window.clearTimeout(resumePlanningGraceTimer);
      resumePlanningGraceTimer = null;
    }
    if (elMorningPlanningOverlay) {
      elMorningPlanningOverlay.classList.remove("open");
      elMorningPlanningOverlay.setAttribute("aria-hidden", "true");
    }
  }

  function startResumePlanningOverlay(): void {
    awaitingResumePlanning = true;
    resumePlanningSawThinking = false;
    resumePlanningEnteredAt = Date.now();
    if (resumePlanningGraceTimer !== null) window.clearTimeout(resumePlanningGraceTimer);
    resumePlanningGraceTimer = window.setTimeout(() => {
      resumePlanningGraceTimer = null;
      if (awaitingResumePlanning && !resumePlanningSawThinking && !liveThinking) {
        hideResumePlanningOverlay();
      }
    }, 3200);
    if (elMorningPlanningTitle) elMorningPlanningTitle.textContent = "🌅 正在规划行动";
    if (elMorningPlanningSub) elMorningPlanningSub.textContent = "居民刚醒来，正在安排接下来的行程，请稍候…";
    if (elMorningPlanningOverlay && !currentDaySettlement && !currentSettlingNight) {
      elMorningPlanningOverlay.classList.add("open");
      elMorningPlanningOverlay.setAttribute("aria-hidden", "false");
    }
  }

  function syncResumePlanningOverlay(
    running: boolean,
    thinking: boolean,
    thinkingBots: string[] | undefined,
    bots: ApiBot[] | undefined,
  ): void {
    if (!elMorningPlanningOverlay) return;
    if (!awaitingResumePlanning) {
      elMorningPlanningOverlay.classList.remove("open");
      elMorningPlanningOverlay.setAttribute("aria-hidden", "true");
      return;
    }
    if (!serverStarted || currentDaySettlement || currentSettlingNight || !running) {
      hideResumePlanningOverlay();
      return;
    }
    if (thinking) {
      resumePlanningSawThinking = true;
      if (resumePlanningGraceTimer !== null) {
        window.clearTimeout(resumePlanningGraceTimer);
        resumePlanningGraceTimer = null;
      }
      const names = (thinkingBots ?? [])
        .map((id) => bots?.find((b) => b.id === id)?.name?.trim() || "")
        .filter(Boolean);
      const dayLabel = latestState?.day ? `第 ${latestState.day} 天 · ` : "";
      if (elMorningPlanningTitle) {
        elMorningPlanningTitle.textContent = `🌅 ${dayLabel}正在规划行动`;
      }
      if (elMorningPlanningSub) {
        elMorningPlanningSub.textContent = names.length > 0
          ? `${names.join("、")} 正在安排今天的行程，规划完成后自动开始…`
          : "居民正在安排今天的行程，规划完成后自动开始…";
      }
      elMorningPlanningOverlay.classList.add("open");
      elMorningPlanningOverlay.setAttribute("aria-hidden", "false");
      return;
    }
    if (resumePlanningSawThinking || Date.now() - resumePlanningEnteredAt > 3000) {
      hideResumePlanningOverlay();
      return;
    }
    elMorningPlanningOverlay.classList.add("open");
    elMorningPlanningOverlay.setAttribute("aria-hidden", "false");
  }

  function foldSettlementPanels() {
    closeChatDrawer();
    closeTraceDrawer();
    document.getElementById("dialogue-card")?.classList.add("collapsed");
    syncSettlementPanelUI();
  }
  window.matchMedia("(max-width: 1199px)").addEventListener("change", e=>{
    if(e.matches && currentDaySettlement) foldSettlementPanels();
  });

  function syncDaySettlement(
    settlement: DaySettlementPayload | null | undefined,
    autoContinue?: boolean,
    autoPlan?: boolean,
    remainingDays?:number,
  ): void {
    if (typeof autoPlan === "boolean") confirmedRun.autoPlanNextDay = autoPlan;
    if (typeof autoContinue === "boolean") {
      confirmedRun.autoContinueDay = autoContinue;
      confirmedRun.remainingDays = remainingDays;
    }
    syncSettlementCheckboxes(confirmedRun);
    if (!elDaySettlementModal) return;
    const wasSettlementOpen = document.body.classList.contains("settlement-open");
    currentDaySettlement = settlement ?? null;
    document.body.classList.toggle("settlement-open", Boolean(currentDaySettlement));
    if (!currentDaySettlement) {
      elDaySettlementModal.classList.remove("open");
      elDaySettlementModal.setAttribute("aria-hidden", "true");
      lastRenderedSettlementKey = "";
      syncNightSettling(undefined);
      if (wasSettlementOpen && settlementSavedPanels) {
        const saved = settlementSavedPanels;
        settlementSavedPanels = null;
        document.getElementById("dialogue-card")?.classList.toggle("collapsed", saved.dialogueCollapsed);
        if (!saved.chatOpen) closeChatDrawer();
        else if (!document.getElementById("chat-drawer")?.classList.contains("open")) {
          toggleChatDrawerAction?.({ forceOpen: true, keepOthers: false, focusInput: false });
        }
        if (!saved.traceOpen) closeTraceDrawer();
        else if (!document.getElementById("trace-drawer")?.classList.contains("open")) {
          toggleTraceDrawerAction?.({ forceOpen: true, keepOthers: false });
        }
      }
      syncSettlementPanelUI();
      return;
    }
    if (!wasSettlementOpen) {
      settlementSavedPanels = {
        chatOpen: Boolean(document.getElementById("chat-drawer")?.classList.contains("open")),
        traceOpen: Boolean(document.getElementById("trace-drawer")?.classList.contains("open")),
        dialogueCollapsed: Boolean(document.getElementById("dialogue-card")?.classList.contains("collapsed")),
      };
      if (window.innerWidth >= 1200) {
        document.getElementById("dialogue-card")?.classList.remove("collapsed");
        toggleChatDrawerAction?.({ forceOpen: true, keepOthers: true, focusInput: false });
        toggleTraceDrawerAction?.({ forceOpen: true, keepOthers: true });
      } else {
        foldSettlementPanels();
      }
      syncSettlementPanelUI();
    }
    syncNightSettling(null);
    const s = currentDaySettlement;
    const planState = s.planningState ?? (s.nextDayThinkingReady ? "ready" : "idle");
    elDaySettlementModal.classList.add("open");
    elDaySettlementModal.setAttribute("aria-hidden", "false");
    if (elDaySettlementTitle) {
      elDaySettlementTitle.textContent = `🌙 ${SEASON_LABEL_UI[s.settledSeason] ?? s.settledSeason} · 第 ${s.settledDay} 天日终结算`;
    }
    if (elDaySettlementNextBadge) {
      const wLabel = WEATHER_LABEL_UI[s.nextWeather.type] ?? s.nextWeather.type;
      elDaySettlementNextBadge.textContent = `次日：${SEASON_LABEL_UI[s.nextSeason] ?? s.nextSeason} · 第 ${s.nextDay} 天（${wLabel} ${s.nextWeather.temp}°C）`;
    }
    if (elDaySettlementStatus) {
      elDaySettlementStatus.className = `ds-status-pill${planState === "ready" ? " is-ready" : planState === "planning" ? " is-planning" : ""}`;
      elDaySettlementStatus.textContent =
        planState === "ready"
          ? "✅ 次日清晨已规划就绪"
          : planState === "planning"
            ? "🧠 正在后台规划次日 06:00 行动…"
            : "尚未规划次日";
      const save = s.morningSave;
      if (save && save.day===s.nextDay) {
        const status = save.savedAt ? "已自动保存 "+new Date(save.savedAt).toLocaleTimeString("zh-CN",{hour12:false})+(save.history?"":" · 回溯点写入失败") : "自动保存失败，请手动保存";
        elDaySettlementStatus.textContent = status+" · "+elDaySettlementStatus.textContent;
      }
    }
    if (elBtnDaySettlementSave) elBtnDaySettlementSave.disabled = planState === "planning";
    if (elBtnDaySettlementSaveExit) elBtnDaySettlementSaveExit.disabled = planState === "planning";
    if (elBtnDaySettlementPlan) {
      elBtnDaySettlementPlan.disabled = planState !== "idle";
      elBtnDaySettlementPlan.textContent =
        planState === "ready" ? "✅ 次日已规划" : planState === "planning" ? "🧠 规划中…" : "🧠 规划次日行动";
    }
    if (elBtnDaySettlementContinue) {
      elBtnDaySettlementContinue.disabled = planState === "planning" && Boolean(s.continueWhenReady);
      elBtnDaySettlementContinue.textContent =
        planState === "planning" && s.continueWhenReady
          ? `⏳ 规划完自动进入第 ${s.nextDay} 天…`
          : `☀ 开始第 ${s.nextDay} 天`;
    }
    const renderKey = `${s.settledDay}:${s.nextDay}:${s.diaries.length}:${s.shippingLines.length}`;
    if (elDaySettlementBody && renderKey !== lastRenderedSettlementKey) {
      lastRenderedSettlementKey = renderKey;
      const esc = (raw: string) =>
        raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const residentsHtml = s.residents
        .map((r) => `<span class="ds-stat-chip">👤 ${esc(r.name)} · <b>${r.wallet} G</b></span>`)
        .join("") +
        (s.residents.length > 1
          ? `<span class="ds-stat-chip treasury">🏦 农场公账 <b>${s.publicTreasury} G</b></span>`
          : "");
      const diariesHtml = s.diaries
        .map((d) => `
          <div class="ds-card">
            <div class="ds-card-title">📔 ${esc(d.botName)} 的晚间日记</div>
            ${formatDiaryHtml(d.text, esc)}
            ${d.events && d.events.length ? `<details class="ds-events-details"><summary>📋 当日实录明细（${d.events.length} 条）</summary><ul>${d.events.map((ev) => `<li>${esc(ev)}</li>`).join("")}</ul></details>` : ""}
            ${d.weekly ? `<div class="ds-diary-block" style="margin-top:10px;"><span class="ds-diary-tag">🗓 本周周记</span><div class="ds-diary-prose">${esc(d.weekly)}</div></div>` : ""}
            ${d.monthly ? `<div class="ds-diary-block" style="margin-top:10px;"><span class="ds-diary-tag">📆 本月月记</span><div class="ds-diary-prose">${esc(d.monthly)}</div></div>` : ""}
          </div>`)
        .join("");
      const shippingHtml = s.shippingLines.length
        ? `<div class="ds-card"><div class="ds-card-title">💰 出货与自动结算</div><ul class="ds-list">${s.shippingLines.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>`
        : "";
      const highlightsHtml = s.highlights.length
        ? `<div class="ds-card"><div class="ds-card-title">✨ 今日重要事件</div><ul class="ds-list">${s.highlights.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>`
        : "";
      const morningHtml = s.morningNotes.length
        ? `<div class="ds-card"><div class="ds-card-title">🌅 次日清晨动态</div><ul class="ds-list">${s.morningNotes.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>`
        : "";
      const extraRow = [shippingHtml, highlightsHtml, morningHtml].filter(Boolean).join("");
      elDaySettlementBody.innerHTML = `
        <div class="ds-stats-bar">${residentsHtml}</div>
        <div class="ds-diary-grid">${diariesHtml}</div>
        ${extraRow ? `<div class="ds-two-col">${extraRow}</div>` : ""}
      `;
    }
  }

  let liveThinkingBots: string[] = [];
  const quickView=pairedView && location.hostname.endsWith(".trycloudflare.com");
  let revision=0, snapshot:Record<string,unknown>={};
  const POLL_MS = quickView?500:400;
  let clockReceived=0;

  // ---------- HUD DOM 引用 ----------
  const elHudTopLeft = document.querySelector(".hud-top-left") as HTMLElement | null;
  const elPhaseIcon = document.getElementById("phase-icon")!;
  const elDate = document.getElementById("hud-date")!;
  const elClock = document.getElementById("hud-clock")!;
  const elWeather = document.getElementById("hud-weather")!;
  const elGold = document.getElementById("hud-gold")!;
  const refreshFunds = mountFunds(elGold,()=>latestState);
  const elGoldVal = document.getElementById("hud-gold-val") ?? elGold;
  const elGoldIcon = document.getElementById("hud-gold-icon") as HTMLImageElement | null;
  if (elGoldIcon) {
    elGoldIcon.src = apiUrl("/assets/items/icon_gold_pouch.png");
  }
  const elHudRunStatus = document.getElementById("hud-run-status") as HTMLElement | null;
  const elHudCalendarBadge = document.getElementById("hud-calendar-badge") as HTMLElement | null;
  const elBotPills = document.getElementById("bot-pills")!;
  const elBotName = document.getElementById("bot-name")!;
  const elBotHousing = document.getElementById("bot-housing")!;
  const elBotActivity = document.getElementById("bot-activity")!;
  const elBarEnergy = document.getElementById("bar-energy")!;
  const elBarHunger = document.getElementById("bar-hunger")!;
  const elBarHp = document.getElementById("bar-hp")!;
  const elBotTabPanel = document.getElementById("bot-tab-panel")!;
  const elBtnPause = document.getElementById("btn-pause")!;
  const elToast = document.getElementById("toast")!;
  const elPlotTip = document.getElementById("plot-tooltip")!;
  const elCommunityCard = document.getElementById("community-card")!;
  const elCommunityToggle = document.getElementById("community-toggle")!;
  const elDialogueCard = document.getElementById("dialogue-card");
  const elDialogueToggle = document.getElementById("dialogue-toggle");
  const elDialogueSummary = document.getElementById("dialogue-summary");
  const elBoardSummary = document.getElementById("board-summary")!;
  const elBoardTitle = document.getElementById("board-title")!;
  const elBoardCompleted = document.getElementById("board-completed")!;
  const elBoardDesc = document.getElementById("board-desc")!;
  const elBoardReqs = document.getElementById("board-reqs")!;
  const elDialogueList = document.getElementById("dialogue-list")!;
  const elCharDrawerTitle = document.getElementById("char-drawer-title");
  const elBtnConnStatus = document.getElementById("btn-conn-status") as HTMLButtonElement | null;
  const elConnDot = document.getElementById("conn-dot");
  const elConnLabel = document.getElementById("conn-label");
  const elSelectInterior = document.getElementById("select-interior") as HTMLSelectElement | null;
  const elBtnMapSwitcher = document.getElementById("btn-map-switcher") as HTMLButtonElement | null;
  const elCurrentMapIcon = document.getElementById("current-map-icon") as HTMLElement | null;
  const elCurrentMapName = document.getElementById("current-map-name") as HTMLElement | null;
  const elMapPopover = document.getElementById("map-switcher-popover") as HTMLElement | null;
  const elBtnHandbook = document.getElementById("btn-handbook") as HTMLButtonElement | null;
  const elHandbookUnreadDot = document.getElementById("handbook-unread-dot") as HTMLElement | null;
  const elHandbookModal = document.getElementById("handbook-modal") as HTMLElement | null;
  const elHandbookClose = document.getElementById("handbook-close") as HTMLButtonElement | null;
  const elHandbookBody = document.getElementById("handbook-body") as HTMLElement | null;
  const elBotDetailModal = document.getElementById("bot-detail-modal") as HTMLElement | null;
  const elBotDetailTitle = document.getElementById("bot-detail-title") as HTMLElement | null;
  const elBotDetailClose = document.getElementById("bot-detail-close") as HTMLButtonElement | null;
  const elBotDetailBody = document.getElementById("bot-detail-body") as HTMLElement | null;
  const elLightingPillBar = document.getElementById("lighting-pill-bar") as HTMLElement | null;
  const elBtnLightToggle = document.getElementById("btn-light-toggle") as HTMLButtonElement | null;
  const elBotCard = document.getElementById("bot-card") as HTMLElement | null;
  const elBtnBotCardToggle = document.getElementById("btn-bot-card-toggle") as HTMLButtonElement | null;
  const elBtnExitInterior = document.getElementById("btn-exit-interior") as HTMLButtonElement | null;
  const elInteriorBanner = document.getElementById("interior-banner") as HTMLElement | null;
  const elBtnMineView = document.getElementById("btn-mine-view") as HTMLButtonElement | null;
  const elBtnWorldTreeView = document.getElementById("btn-world-tree-view") as HTMLButtonElement | null;
  const elMineNotifyPill = document.getElementById("mine-notify-pill") as HTMLButtonElement | null;
  const elMineNotifyText = document.getElementById("mine-notify-text") as HTMLElement | null;
  const elMinePlaybackHud = document.getElementById("mine-playback-hud") as HTMLElement | null;
  const elMineHudTitle = document.getElementById("mine-hud-title") as HTMLElement | null;
  const elMineHudZone = document.getElementById("mine-hud-zone") as HTMLElement | null;
  const elMineHudHpFill = document.getElementById("mine-hud-hp-fill") as HTMLElement | null;
  const elMineHudHpText = document.getElementById("mine-hud-hp-text") as HTMLElement | null;
  const elMineHudStep = document.getElementById("mine-hud-step") as HTMLElement | null;
  const elMineHudDetail = document.getElementById("mine-hud-detail") as HTMLElement | null;
  const elMineHudProgress = document.getElementById("mine-hud-progress") as HTMLElement | null;
  const elMineDemoZones = document.getElementById("mine-demo-zones") as HTMLElement | null;
  const elBtnMineSpeed = document.getElementById("btn-mine-speed") as HTMLButtonElement | null;
  const elBtnMineReplay = document.getElementById("btn-mine-replay") as HTMLButtonElement | null;
  const elBtnMineExit = document.getElementById("btn-mine-exit") as HTMLButtonElement | null;
  const elBtnChatDrawer = document.getElementById("btn-chat-drawer") as HTMLButtonElement | null;
  const elChatUnreadDot = document.getElementById("chat-unread-dot") as HTMLElement | null;
  const elBtnTraceDrawer = document.getElementById("btn-trace-drawer") as HTMLButtonElement | null;
  const elChatDrawer = document.getElementById("chat-drawer") as HTMLElement | null;
  const elChatDrawerTitle = document.getElementById("chat-drawer-title");
  const elChatStatusPill = document.getElementById("chat-status-pill");
  const elChatProactiveToggle = document.getElementById("chat-proactive-toggle") as HTMLInputElement | null;
  const elChatBotTabs = document.getElementById("chat-bot-tabs") as HTMLElement | null;
  const elChatMessages = document.getElementById("chat-messages");
  const elChatForm = document.getElementById("chat-form") as HTMLFormElement | null;
  const elChatInput = document.getElementById("chat-input") as HTMLInputElement | null;
  const elChatSend = document.getElementById("chat-send") as HTMLButtonElement | null;
  const elDlgChannelTabs = document.getElementById("dlg-channel-tabs") as HTMLElement | null;
  let chatSendTarget = "";
  let dialogueChannelFilter: "all" | "team" | "npc" = "all";
  try {
    chatSendTarget = localStorage.getItem("ai-town:chat-send-target") ?? "";
  } catch {}

  // 高频文字阅读区（聊天、思维流、最近居民对话）统一采用主菜单暖纸高对比排版，同时修正右侧相机跟随按钮为方格图标
  if (!document.getElementById("readable-parchment-ui-style")) {
    const st = document.createElement("style");
    st.id = "readable-parchment-ui-style";
    st.textContent = `
      #btn-follow-bot.follow-btn {
        width: 34px; min-width: 34px; max-width: 34px; padding: 0;
        display: inline-flex; align-items: center; justify-content: center;
        font-size: 16px; line-height: 1;
      }
      #btn-follow-bot.follow-btn[aria-pressed="true"] {
        background: #ecc774; color: #2c1b0e; border-color: #9e6b22;
        box-shadow: 0 0 0 2px rgba(236, 199, 116, 0.35);
      }
      #chat-drawer.comm-drawer, #trace-drawer.comm-drawer {
        background: #f6eedc; color: #2b1d10;
        border: 2px solid #8c653a;
        box-shadow: 0 18px 42px rgba(24, 14, 6, 0.45);
      }
      #chat-drawer .drawer-head, #trace-drawer .drawer-head {
        background: linear-gradient(180deg, #efe2c6 0%, #e6d3ad 100%);
        color: #3a2410; border-bottom: 1px solid #cdb284;
      }
      #chat-drawer .drawer-close, #trace-drawer .drawer-close {
        color: #4a3016; background: rgba(255,250,238,0.7); border: 1px solid #c6ab7c;
      }
      #chat-drawer .comm-status-bar, #trace-drawer .trace-toolbar {
        background: #f2e7d0; color: #4a331b; border-bottom: 1px solid #dcc69e;
      }
      #chat-drawer .comm-status-bar { flex-wrap: wrap; }
      #chat-drawer .comm-status-pill { flex: 1 0 140px; white-space: normal; }
      #chat-drawer .chat-aside { display:flex; align-items:flex-start; gap:9px; color:#59634e; padding:3px 5px; font-size:14px; line-height:1.6; overflow-wrap:anywhere; }
      #chat-drawer .chat-aside img { width:34px; height:34px; object-fit:contain; }
      #chat-drawer .chat-aside small { display:block; font-weight:600; }
      #chat-drawer .chat-aside small::before { content:""; display:inline-block; width:11px; height:7px; border:1.5px solid currentColor; border-radius:50%; margin:0 6px 2px 1px; box-shadow:-3px 5px 0 -4px currentColor; }
      body.theme-dark-scene #chat-drawer .chat-aside { color:#c4ceae; }
      #chat-drawer .comm-status-pill { color: #5b3e1f; background: #fff9ec; border: 1px solid #d5bc92; }
      #chat-drawer .proactive-toggle, #trace-drawer .proactive-toggle { color: #3d2814; font-weight: 600; }
      #chat-drawer .chat-messages, #trace-drawer .trace-list {
        background: #faf4e6; padding: 14px; gap: 11px;
      }
      #chat-drawer .comm-empty, #trace-drawer .comm-empty { color: #6e5438; font-size: 13.5px; line-height: 1.65; }
      #chat-drawer .chat-bubble {
        max-width: 92%; padding: 10px 13px; border-radius: 10px;
        font-size: 13.5px; line-height: 1.68; color: #2b1d10;
        border: 1px solid #d8c29d; box-shadow: 0 1px 3px rgba(68, 42, 16, 0.06);
      }
      #chat-drawer .chat-bubble.bot { background: #fffbf2; border-left: 3px solid #c58f38; }
      #chat-drawer .chat-bubble.user { background: #f3e2be; border-color: #c8a263; }
      #chat-drawer .chat-meta { color: #6e5130; font-size: 12px; font-weight: 700; margin-bottom: 4px; }
      #chat-drawer .chat-text { color: #26180d; white-space: pre-wrap; word-break: break-word; }
      #chat-drawer .chat-form {
        background: #efe2c6; border-top: 1px solid #cdb284; padding: 10px 12px;
        display: flex; flex-direction: column; gap: 8px;
      }
      #chat-drawer .chat-form-bar {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
      }
      .chat-target-select {
        min-width: 132px; max-width: 180px; padding: 6px 10px; border-radius: 7px;
        border: 1px solid #b48f5d; background: #fffaf0; color: #362210;
        font-size: 12.5px; font-weight: 700; cursor: pointer;
      }
      #chat-drawer .chat-input {
        width: 100%; box-sizing: border-box;
        background: #fffcf5; color: #26180d; border: 1px solid #b89463;
        border-radius: 8px; padding: 9px 11px; font-size: 13.5px; line-height: 1.45;
      }
      #chat-drawer .chat-input::placeholder { color: #8c7050; }
      #chat-drawer .chat-send-btn { margin-left: auto; padding: 6px 16px; }
      #trace-drawer .trace-usage-bar {
        background: #efe4cc; color: #543a1f; border-bottom: 1px solid #d9c39b; font-size: 12px; font-weight: 600;
      }
      #trace-drawer .trace-future-bar {
        background: #fbf0d3; color: #6c4614; border-bottom: 1px solid #dfc184; font-size: 12.5px;
      }
      #trace-drawer .trace-item {
        background: #fffbf2; color: #2b1d10; border: 1px solid #dac59f; border-radius: 9px;
        padding: 10px 12px;
      }
      #trace-drawer .trace-item.thought { border-left: 3px solid #c58f38; background: #fffaf0; }
      #trace-drawer .trace-item.err { border-left: 3px solid #b83b2d; background: #fff2ef; }
      #trace-drawer .trace-head { color: #6f5232; font-size: 12px; font-weight: 700; margin-bottom: 4px; }
      #trace-drawer .trace-title { color: #2b1d10; font-size: 13.5px; font-weight: 700; line-height: 1.5; }
      #trace-drawer .trace-detail {
        color: #362414; background: #f6eedc; border: 1px solid #e4d2b1; border-radius: 6px;
        padding: 8px 10px; margin-top: 6px; font-size: 12.5px; line-height: 1.65;
        white-space: pre-wrap; word-break: break-word; font-family: inherit;
      }
      #trace-drawer .trace-usage-chip { color: #6e5232; font-size: 11.5px; margin-top: 6px; }
      #dialogue-card.hud-dialogue-card {
        background: #f6eedc; color: #2b1d10; border: 2px solid #8c653a;
      }
      #dialogue-card .community-head {
        background: linear-gradient(180deg, #efe2c6 0%, #e6d3ad 100%);
        color: #3a2410; border-bottom: 1px solid #cdb284;
      }
      #dialogue-card .community-summary, #dialogue-card .community-caret { color: #3a2410 !important; }
      #dialogue-card .community-body { background: #faf4e6; }
      .dlg-channel-tabs {
        display: flex; gap: 6px; padding: 8px 10px 6px; border-bottom: 1px solid #e2cfa9;
        background: #f3e8d2;
      }
      .dlg-ch-tab {
        padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;
        border: 1px solid #c3a574; background: #fffaf0; color: #5b3e1f; cursor: pointer;
      }
      .dlg-ch-tab.active { background: #b8732a; color: #fffaf0; border-color: #8c5115; }
      #dialogue-card .dialogue-list li {
        background: #fffbf2; color: #2b1d10 !important; border: 1px solid #dec9a4;
        border-radius: 8px; padding: 9px 11px; margin-bottom: 8px;
        font-size: 13.5px; line-height: 1.65;
      }
      #dialogue-card .dialogue-list li.muted { background: transparent; border: none; color: #6e5438 !important; }
      #dialogue-card .dialogue-list li.dlg-team { border-left: 4px solid #c98c2e; background: #fffaf0; }
      #dialogue-card .dialogue-list li.dlg-npc { border-left: 4px solid #5c8a5e; }
      #dialogue-card .dlg-time { color: #7a5c3a; font-size: 12px; font-weight: 700; margin-right: 6px; }
      #dialogue-card .dlg-speaker { color: #3d240f; font-weight: 800; }
      #dialogue-card .dlg-badge {
        display: inline-block; font-size: 11px; font-weight: 700; padding: 1px 6px;
        border-radius: 4px; margin-right: 6px; vertical-align: 1px;
      }
      #dialogue-card .dlg-badge.team { background: #f4dfae; color: #6a4208; }
      #dialogue-card .dlg-badge.npc { background: #dcebd9; color: #265428; }
      #dialogue-card .dlg-hint {
        margin-top: 6px; padding: 6px 9px; border-radius: 6px;
        background: #f5ebd4; border-left: 3px solid #c69234;
        color: #4d3518 !important; font-size: 12.5px; line-height: 1.6;
      }
      /* 夜间模式（20:00–05:30、矿洞或手动夜景）自动切为高对比深胡桃木配色 */
      body.theme-dark-scene #chat-drawer.comm-drawer,
      body.theme-dark-scene #trace-drawer.comm-drawer,
      body.theme-dark-scene #dialogue-card.hud-dialogue-card {
        background: #271d14; color: #f3e6ce; border-color: #7d5b36;
      }
      body.theme-dark-scene #chat-drawer .drawer-head,
      body.theme-dark-scene #trace-drawer .drawer-head,
      body.theme-dark-scene #dialogue-card .community-head {
        background: linear-gradient(180deg, #322417 0%, #241a11 100%);
        color: #f6e2b8; border-bottom-color: #563e24;
      }
      body.theme-dark-scene #dialogue-card .community-summary,
      body.theme-dark-scene #dialogue-card .community-caret { color: #f6e2b8 !important; }
      body.theme-dark-scene #chat-drawer .drawer-close,
      body.theme-dark-scene #trace-drawer .drawer-close {
        color: #f3e2c2; background: rgba(66, 46, 26, 0.8); border-color: #755532;
      }
      body.theme-dark-scene #chat-drawer .comm-status-bar,
      body.theme-dark-scene #trace-drawer .trace-toolbar,
      body.theme-dark-scene .dlg-channel-tabs {
        background: #221911; color: #e9d7b5; border-bottom-color: #4c3720;
      }
      body.theme-dark-scene #chat-drawer .comm-status-pill {
        color: #ebd5ab; background: #312316; border-color: #63482b;
      }
      body.theme-dark-scene #chat-drawer .proactive-toggle,
      body.theme-dark-scene #trace-drawer .proactive-toggle { color: #ebd7b3; }
      body.theme-dark-scene #chat-drawer .chat-messages,
      body.theme-dark-scene #trace-drawer .trace-list,
      body.theme-dark-scene #dialogue-card .community-body { background: #1c150f; }
      body.theme-dark-scene #chat-drawer .comm-empty,
      body.theme-dark-scene #trace-drawer .comm-empty,
      body.theme-dark-scene #dialogue-card .dialogue-list li.muted { color: #bca684 !important; }
      body.theme-dark-scene #chat-drawer .chat-bubble {
        color: #f3e6ce; border-color: #5b4227;
      }
      body.theme-dark-scene #chat-drawer .chat-bubble.bot { background: #2c2016; border-left-color: #d49b40; }
      body.theme-dark-scene #chat-drawer .chat-bubble.user { background: #3c2b18; border-color: #8c6533; }
      body.theme-dark-scene #chat-drawer .chat-meta { color: #d8be90; }
      body.theme-dark-scene #chat-drawer .chat-text { color: #f5e9d3; }
      body.theme-dark-scene #chat-drawer .chat-form { background: #231911; border-top-color: #563e24; }
      body.theme-dark-scene .chat-target-select { background: #322417; color: #f4e4c4; border-color: #755532; }
      body.theme-dark-scene #chat-drawer .chat-input { background: #1a130d; color: #f5e9d3; border-color: #70512f; }
      body.theme-dark-scene #chat-drawer .chat-input::placeholder { color: #a99272; }
      body.theme-dark-scene #trace-drawer .trace-usage-bar { background: #241b12; color: #dcc498; border-bottom-color: #4f3922; }
      body.theme-dark-scene #trace-drawer .trace-future-bar { background: #362714; color: #f2cf8c; border-bottom-color: #7d5928; }
      body.theme-dark-scene #trace-drawer .trace-item { background: #2a1f15; color: #f3e6ce; border-color: #584026; }
      body.theme-dark-scene #trace-drawer .trace-item.thought { background: #2e2216; border-left-color: #d49b40; }
      body.theme-dark-scene #trace-drawer .trace-item.err { background: #3a1d19; border-left-color: #e06150; }
      body.theme-dark-scene #trace-drawer .trace-head { color: #d5ba8c; }
      body.theme-dark-scene #trace-drawer .trace-title { color: #f6e7cb; }
      body.theme-dark-scene #trace-drawer .trace-detail { background: #1e1610; color: #ead9ba; border-color: #4b3620; }
      body.theme-dark-scene #trace-drawer .trace-usage-chip { color: #c7ad81; }
      body.theme-dark-scene .dlg-ch-tab { background: #312316; border-color: #6b4e2e; color: #ebd7b3; }
      body.theme-dark-scene .dlg-ch-tab.active { background: #c47d2e; color: #fffaf0; border-color: #e0a04c; }
      body.theme-dark-scene #dialogue-card .dialogue-list li {
        background: #2b2016; color: #f2e5cc !important; border-color: #594127;
      }
      body.theme-dark-scene #dialogue-card .dialogue-list li.dlg-team { background: #302317; border-left-color: #dda241; }
      body.theme-dark-scene #dialogue-card .dialogue-list li.dlg-npc { border-left-color: #6da870; }
      body.theme-dark-scene #dialogue-card .dlg-time { color: #cdb48a; }
      body.theme-dark-scene #dialogue-card .dlg-speaker { color: #fae6be; }
      body.theme-dark-scene #dialogue-card .dlg-badge.team { background: #4c3515; color: #fbd78d; }
      body.theme-dark-scene #dialogue-card .dlg-badge.npc { background: #223b24; color: #b5e3b7; }
      body.theme-dark-scene #dialogue-card .dlg-hint {
        background: #332615; border-left-color: #d49b40; color: #f0dbb1 !important;
      }
    `;
    document.head.appendChild(st);
  }

  elDlgChannelTabs?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-dlg-channel]");
    if (!btn) return;
    const next = btn.dataset.dlgChannel;
    if (next !== "all" && next !== "team" && next !== "npc") return;
    dialogueChannelFilter = next;
    elDialogueList.scrollTop = 0;
    elDlgChannelTabs.querySelectorAll<HTMLButtonElement>("[data-dlg-channel]").forEach((el) => {
      el.classList.toggle("active", el.dataset.dlgChannel === next);
    });
    if (latestState) renderCommunityHud(latestState);
  });

  function selectChatTab(target: string): void {
    if (chatSendTarget === target) return;
    chatSendTarget = target;
    try { localStorage.setItem("ai-town:chat-send-target", chatSendTarget); } catch {}
    chatMessages = [];
    chatSeenSeq.clear();
    chatLoadedBotId = null;
    chatWaitingReply = false;
    syncChatBotTabs();
    updateChatHeaderAndStatus();
    void loadChatHistory(desiredChatScope());
  }

  function syncChatBotTabs(): void {
    if (!elChatBotTabs) return;
    const bots = latestState?.bots ?? [];
    if (bots.length <= 1) {
      elChatBotTabs.style.display = "none";
      chatSendTarget = bots[0]?.id ?? "";
      return;
    }
    const validIds = new Set(["all", ...bots.map((b) => b.id)]);
    if (!chatSendTarget || !validIds.has(chatSendTarget)) {
      chatSendTarget = resolvedCommBotId() ?? bots[0]!.id;
    }
    const desiredSig = bots.map((b) => `${b.id}:${b.name}`).join("|");
    if (elChatBotTabs.dataset.sig !== desiredSig) {
      elChatBotTabs.dataset.sig = desiredSig;
      elChatBotTabs.innerHTML = [
        ...bots.map((b) => `<button type="button" class="dlg-tab" role="tab" data-chat-tab="${escapeHtml(b.id)}">${escapeHtml(b.name)}</button>`),
        `<button type="button" class="dlg-tab" role="tab" data-chat-tab="all">👥 全体群发</button>`,
      ].join("");
      elChatBotTabs.querySelectorAll<HTMLButtonElement>("[data-chat-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const v = btn.dataset.chatTab ?? "";
          if (v) selectChatTab(v);
        });
      });
    }
    elChatBotTabs.querySelectorAll<HTMLButtonElement>("[data-chat-tab]").forEach((btn) => {
      const active = btn.dataset.chatTab === chatSendTarget;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    elChatBotTabs.style.display = "flex";
  }
  const elBtnCloseChat = document.getElementById("btn-close-chat") as HTMLButtonElement | null;
  const elTraceDrawer = document.getElementById("trace-drawer") as HTMLElement | null;
  const elTraceDrawerTitle = document.getElementById("trace-drawer-title");
  const elTraceUsageBar = document.getElementById("trace-usage-bar");
  const elTraceFutureBar = document.getElementById("trace-future-bar") as HTMLElement | null;
  const elTraceShowFuture = document.getElementById("trace-show-future") as HTMLInputElement | null;
  const elTraceBotTabs = document.getElementById("trace-bot-tabs") as HTMLElement | null;
  const elTraceList = document.getElementById("trace-list");
  let traceBotFilter = "all";
  try {
    const savedTraceFilter = localStorage.getItem("ai-town:trace-bot-filter");
    if (savedTraceFilter) traceBotFilter = savedTraceFilter;
  } catch {}
  const isMultiResidentNow = () => (latestState?.bots?.length ?? 0) > 1;
  const isChatAggregated = () => isMultiResidentNow() && chatSendTarget === "all";
  const isTraceAggregated = () => isMultiResidentNow() && traceBotFilter === "all";
  const desiredChatScope = (botId?: string | null) => {
    if (!isMultiResidentNow()) return botId ?? resolvedCommBotId();
    if (chatSendTarget === "all") return "all";
    if (chatSendTarget && latestState?.bots?.some((b) => b.id === chatSendTarget)) return chatSendTarget;
    return botId ?? resolvedCommBotId();
  };
  const desiredTraceScope = (botId?: string | null) => {
    if (!isMultiResidentNow()) return botId ?? resolvedCommBotId();
    if (traceBotFilter === "all") return null;
    if (traceBotFilter && latestState?.bots?.some((b) => b.id === traceBotFilter)) return traceBotFilter;
    return null;
  };
  const botDisplayName = (botId?: string) =>
    (botId ? latestState?.bots?.find((b) => b.id === botId)?.name : undefined) || botId || "居民";
  function selectTraceTab(target: string): void {
    if (traceBotFilter === target) return;
    traceBotFilter = target;
    try { localStorage.setItem("ai-town:trace-bot-filter", traceBotFilter); } catch {}
    traceEntries = [];
    traceSeenSeq.clear();
    traceLoadedBotId = null;
    syncTraceBotTabs();
    updateChatHeaderAndStatus();
    if (traceFilter === "decisions") {
      renderTraceList(true);
    } else {
      void loadTraceHistory(desiredTraceScope());
    }
  }
  function syncTraceBotTabs(): void {
    if (!elTraceBotTabs) return;
    const bots = latestState?.bots ?? [];
    if (bots.length <= 1) {
      elTraceBotTabs.style.display = "none";
      traceBotFilter = bots[0]?.id ?? "all";
      return;
    }
    const validIds = new Set(["all", ...bots.map((b) => b.id)]);
    if (!traceBotFilter || !validIds.has(traceBotFilter)) {
      traceBotFilter = "all";
    }
    const desiredSig = bots.map((b) => `${b.id}:${b.name}`).join("|");
    if (elTraceBotTabs.dataset.sig !== desiredSig) {
      elTraceBotTabs.dataset.sig = desiredSig;
      elTraceBotTabs.innerHTML = [
        `<button type="button" class="dlg-tab" role="tab" data-trace-tab="all">全部居民</button>`,
        ...bots.map((b) => `<button type="button" class="dlg-tab" role="tab" data-trace-tab="${escapeHtml(b.id)}">${escapeHtml(b.name)}</button>`),
      ].join("");
      elTraceBotTabs.querySelectorAll<HTMLButtonElement>("[data-trace-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const v = btn.dataset.traceTab ?? "";
          if (v) selectTraceTab(v);
        });
      });
    }
    elTraceBotTabs.querySelectorAll<HTMLButtonElement>("[data-trace-tab]").forEach((btn) => {
      const active = btn.dataset.traceTab === traceBotFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    elTraceBotTabs.style.display = "flex";
  }
  const elBtnClearTrace = document.getElementById("btn-clear-trace") as HTMLButtonElement | null;
  const elBtnCloseTrace = document.getElementById("btn-close-trace") as HTMLButtonElement | null;

  // ---------- 统一聊天通道（user_chat）与本地碎碎念面板（bot_trace）状态 ----------
  let chatMessages: ChatMessageItem[] = [];
  let lastReceiptKey = "";
  const chatSeenSeq = new Set<number>();
  let chatLoadedBotId: string | null = null;
  let chatLoadingBotId: string | null = null;
  let chatUnreadCount = 0;
  let chatWaitingReply = false;

  let traceEntries: TraceItem[] = [];
  const traceSeenSeq = new Set<number>();
  let traceLoadedBotId: string | null = null;
  let traceLoadingBotId: string | null = null;
  let traceClearedSeq = 0;
  let traceFilter: "all" | "thought" | "tools" | "decisions" = "decisions";
  let traceShowFuture = false;
  let hiddenFutureTraceCount = 0;
  let lastTraceCutoffMin = -1;
  let usageTotals: UsageTotals | null = null;

  function formatCompactTokens(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
    return String(n);
  }

  function renderUsageBar(): void {
    if (!elTraceUsageBar) return;
    if (!usageTotals || usageTotals.calls === 0) {
      elTraceUsageBar.textContent = "Token 用量：尚未收到统计，外部驱动不计入";
      return;
    }
    const { calls, promptTokens, completionTokens, cachedPromptTokens } = usageTotals;
    const hitPct = promptTokens > 0 ? ((cachedPromptTokens / promptTokens) * 100).toFixed(1) : "0.0";
    elTraceUsageBar.textContent =
      `已回报 ${calls} 次 · 输入 ${formatCompactTokens(promptTokens)}（缓存命中 ${formatCompactTokens(cachedPromptTokens)} / ${hitPct}%）· 输出 ${formatCompactTokens(completionTokens)}`;
  }

  function resolvedCommBotId(): string | undefined {
    if (selectedBotId && latestState?.bots?.some((b) => b.id === selectedBotId)) {
      return selectedBotId;
    }
    return latestState?.bots?.[0]?.id ?? selectedBotId ?? undefined;
  }

  function updateChatUnreadBadge(): void {
    if (!elChatUnreadDot) return;
    elChatUnreadDot.style.display = chatUnreadCount > 0 ? "inline-block" : "none";
  }

  const chatMode = document.getElementById("chat-mode") as HTMLButtonElement;
  chatMode.addEventListener("click", () => openManageModal("llm"));
  function updateChatHeaderAndStatus(): void {
    syncChatBotTabs();
    syncTraceBotTabs();
    const activeChatScope = desiredChatScope();
    const chatBot = activeChatScope && activeChatScope !== "all"
      ? latestState?.bots?.find((b) => b.id === activeChatScope)
      : latestState?.bots?.[0];
    const activeTraceScope = desiredTraceScope();
    const traceBot = activeTraceScope
      ? latestState?.bots?.find((b) => b.id === activeTraceScope)
      : latestState?.bots?.[0];
    const external = latestState?.externalResidents ?? [];
    const mode = latestState?.chatMode;
    const special = isChatAggregated() ? external.length > 0 : external.includes(chatBot?.id ?? "");
    const simulated = !special && mode === "fake";
    chatMode.textContent = special ? (isChatAggregated() ? "含外部助手" : "外部助手")
      : simulated ? (pairedView ? "模拟 · 固定回复" : "模拟回复 · 接入 AI") : mode === "hybrid" ? "混合模式" : mode === "live" ? "AI 居民" : "居民聊天";
    chatMode.disabled = pairedView || !simulated;
    chatMode.title = simulated ? "当前按规则回复。请在主机配置模型并切换存档模式" : "";
    const chatBotName = chatBot?.name?.trim() || "居民";
    const traceBotName = traceBot?.name?.trim() || "居民";
    if (elChatDrawerTitle) {
      elChatDrawerTitle.textContent = isChatAggregated() ? "💬 聊天 · 全体群发" : `💬 聊天 · ${chatBotName}`;
    }
    if (elTraceDrawerTitle) {
      elTraceDrawerTitle.textContent = isTraceAggregated() ? "🧠 思维与行动 · 全部居民" : `🧠 思维与行动 · ${traceBotName}`;
    }
    if (elChatInput) {
      elChatInput.placeholder = isChatAggregated()
        ? "群发给全体居民（Enter 发送，不打断当前动作）…"
        : `发给 ${chatBotName}（Enter 发送，不打断当前动作）…`;
    }
    if (!elChatStatusPill) return;
    if (chatWaitingReply) {
      elChatStatusPill.textContent = "已送达 · 等待居民回复（不中断动作）";
    } else if (latestState && !latestState.running) {
      elChatStatusPill.textContent = "世界已暂停 · 发消息仍会即时回复";
    } else if (!isChatAggregated() && chatBot?.activity) {
      elChatStatusPill.textContent = `边玩边聊 · 当前：${chatBot.activity}`;
    } else {
      elChatStatusPill.textContent = "边玩边聊 · 不中断动作";
    }
  }

  const asideFilter = document.querySelector<HTMLInputElement>("#chat-asides");
  if (asideFilter) {
    asideFilter.checked = localStorage.getItem("lv.chat.asides") !== "off";
    asideFilter.onchange = () => {
      localStorage.setItem("lv.chat.asides", asideFilter.checked ? "on" : "off");
      renderChatMessages(true);
    };
  }

  function renderChatMessages(scrollToBottom = false): void {
    updateChatHeaderAndStatus();
    if (!elChatMessages) return;
    const scope = desiredChatScope();
    const receipts = (latestState?.townLife?.goldReceipts ?? [])
      .filter(r => !r.error && (scope === "all" || r.fromId === scope || r.toId === scope))
      .map(r => ({ at:r.at, receipt:r }));
    const visible = [...chatMessages.filter(m => m.role !== "aside" || asideFilter?.checked !== false),
      ...receipts].sort((a,b)=>a.at-b.at);
    if (!visible.length) {
      elChatMessages.innerHTML = `<div class="comm-empty">${latestState?.chatMode === "fake" && !latestState.externalResidents?.length ? "这里是模拟体验，居民只会按规则回应。连接 AI 后，就能聊聊今天的打算。" : "和居民聊聊吧。来信不会打断手上的事。"}</div>`;
      return;
    }
    const showBotTag = isChatAggregated();
    elChatMessages.innerHTML = visible
      .map((msg) => {
        if ("receipt" in msg) {
          const r = msg.receipt;
          const label = botDisplayName(r.fromId) + " → " + botDisplayName(r.toId);
          return `<div class="chat-aside transfer-receipt"><div><small>${escapeHtml(label)} · ${formatClock(r.at)}</small><b>${r.amount} G　已到账</b>${r.note ? " · "+escapeHtml(r.note) : ""}</div></div>`;
        }
        if (msg.role === "aside") {
          const actor = latestState?.bots?.find(b => b.id === msg.botId);
          const head = actor && dialogueHead(actor.id, actor.appearance);
          return `<div class="chat-aside">${head ? `<img src="${escapeHtml(head)}" alt="">` : ""}<div><small>${escapeHtml(msg.sender)} · 心声　${formatClock(msg.at)}</small>${escapeHtml(msg.text)}</div></div>`;
        }
        const cls = msg.role === "user" ? "user" : "bot";
        const sourceBadge =
          msg.source && msg.source !== "web"
            ? `<span class="chat-source-tag">${escapeHtml(msg.source)}</span>`
            : "";
        const targetLabel = showBotTag
          ? msg.role === "user"
            ? `${msg.sender} → ${botDisplayName(msg.botId)}`
            : botDisplayName(msg.botId)
          : msg.sender;
        return `<div class="chat-bubble ${cls}"><div class="chat-meta"><span>${escapeHtml(
          targetLabel,
        )}</span>${sourceBadge}<span>${formatClock(msg.at)}</span></div><div class="chat-text">${escapeHtml(
          msg.text,
        )}</div></div>`;
      })
      .join("");
    if (scrollToBottom) {
      elChatMessages.scrollTop = elChatMessages.scrollHeight;
    }
  }

  const TRACE_KIND_LABEL: Record<TraceKind, string> = {
    wakeup: "唤醒",
    chat_turn: "插队聊天",
    thought: "碎碎念",
    tool_call: "工具调用",
    tool_result: "工具返回",
    summary: "本轮总结",
  };

  function renderTraceList(scrollToBottom = false, forceScrollBottom = false): void {
    updateChatHeaderAndStatus();
    if (!elTraceList) return;
    const prevScrollTop = elTraceList.scrollTop;
    const wasNearBottom =
      elTraceList.scrollHeight - elTraceList.scrollTop - elTraceList.clientHeight <= 48;
    const cutoffMin = Math.floor(smoothTime ?? latestState?.time ?? Number.MAX_SAFE_INTEGER);
    lastTraceCutoffMin = cutoffMin;
    if (traceFilter === "decisions") {
      if (elTraceFutureBar) elTraceFutureBar.style.display="none";
      if (elTraceDrawer?.classList.contains("open")) void refreshBook(desiredTraceScope() ?? "*");
      return;
    }

    const categoryFiltered = traceEntries.filter((entry) => {
      if (entry.seq <= traceClearedSeq) return false;
      if (traceFilter === "thought") {
        return entry.kind === "thought" || entry.kind === "summary" || entry.kind === "wakeup" || entry.kind === "chat_turn";
      }
      if (traceFilter === "tools") {
        return entry.kind === "tool_call" || entry.kind === "tool_result";
      }
      return true;
    });

    const futureEntries = categoryFiltered.filter((entry) => entry.at > cutoffMin);
    hiddenFutureTraceCount = traceShowFuture ? 0 : futureEntries.length;
    if (elTraceFutureBar) {
      if (!traceShowFuture && hiddenFutureTraceCount > 0) {
        elTraceFutureBar.textContent = `⏳ 另有 ${hiddenFutureTraceCount} 条已排期记录，将随时间推进自动显现（勾选上方「透视排期」可提前查看）`;
        elTraceFutureBar.style.display = "block";
      } else {
        elTraceFutureBar.style.display = "none";
        elTraceFutureBar.textContent = "";
      }
    }

    const visible = traceShowFuture
      ? categoryFiltered
      : categoryFiltered.filter((entry) => entry.at <= cutoffMin);

    if (visible.length === 0) {
      elTraceList.innerHTML = hiddenFutureTraceCount > 0
        ? `<div class="comm-empty">当前播放时刻前暂无可见记录；${hiddenFutureTraceCount} 条已排期动作将随时间到达逐步显示…</div>`
        : `<div class="comm-empty">暂无符合当前筛选条件的内部记录…</div>`;
      return;
    }
    const showTraceBotTag = isTraceAggregated();
    elTraceList.innerHTML = visible
      .map((entry) => {
        const isFuture = entry.at > cutoffMin;
        const errCls = entry.kind === "tool_result" && entry.ok === false ? " err" : "";
        const futureCls = isFuture ? " future" : "";
        const baseLabel = TRACE_KIND_LABEL[entry.kind] ?? entry.kind;
        const label = showTraceBotTag ? `[${entry.botName || botDisplayName(entry.botId)}] ${baseLabel}` : baseLabel;
        const clockText = isFuture ? `计划于 ${formatClock(entry.at)}` : formatClock(entry.at);
        const detailHtml = entry.detail
          ? `<pre class="trace-detail">${escapeHtml(entry.detail)}</pre>`
          : "";
        const usageHtml = entry.usage
          ? (() => {
              const u = entry.usage;
              const cached = u.cachedPromptTokens ?? 0;
              const hitText =
                u.promptTokens > 0
                  ? `（缓存命中 ${formatCompactTokens(cached)} / ${((cached / u.promptTokens) * 100).toFixed(1)}%）`
                  : "";
              return `<div class="trace-usage-chip">本轮用量：输入 ${formatCompactTokens(u.promptTokens)}${hitText} · 输出 ${formatCompactTokens(u.completionTokens)}</div>`;
            })()
          : "";
        return `<div class="trace-item ${entry.kind}${errCls}${futureCls}"><div class="trace-head"><span>${escapeHtml(
          label,
        )}</span><span>${clockText}</span></div><div class="trace-title">${escapeHtml(
          entry.title,
        )}</div>${detailHtml}${usageHtml}</div>`;
      })
      .join("");
    if (forceScrollBottom || (scrollToBottom && wasNearBottom)) {
      elTraceList.scrollTop = elTraceList.scrollHeight;
    } else {
      elTraceList.scrollTop = prevScrollTop;
    }
  }

  let activeThought: HTMLElement | undefined;
  function showThought(msg: ChatMessageItem) {
    if (!asideFilter?.checked || document.hidden) return;
    activeThought?.remove();
    const bubble = document.createElement("div");
    activeThought = bubble;
    bubble.className = "resident-thought";
    bubble.style.cssText = "position:fixed;pointer-events:none;z-index:10;transform:translate(-50%,-100%);width:max-content;max-width:min(260px,78vw);padding:8px 13px;border:1px solid #899676;border-radius:18px 18px 18px 5px;background:#fffff1ec;color:#38472e;font-size:14px;line-height:1.5;overflow-wrap:anywhere;box-shadow:0 3px 8px #23341726";
    const who = document.createElement("strong");
    who.textContent = msg.sender + " · 心声";
    bubble.append(who, document.createElement("br"), msg.text);
    document.body.append(bubble);
    const end = performance.now() + 6500;
    const camera = renderer.cameraCtrl.camera;
    const point = camera.position.clone();
    function position() {
      const remaining = end - performance.now();
      if (!bubble.isConnected || remaining <= 0 || !asideFilter?.checked) return bubble.remove();
      const actor = renderer.characters.getActorState(msg.botId);
      const rect = mount.getBoundingClientRect();
      let x = innerWidth / 2, y = innerHeight * 0.75;
      if (actor?.visible && renderer.characters.isBotInView(msg.botId)) {
        point.set(actor.x,2.5,actor.z).project(camera);
        if (Math.abs(point.x)<1 && Math.abs(point.y)<1) {
          x = rect.left + rect.width * (1+point.x)/2;
          y = rect.top + rect.height * (1-point.y)/2;
        }
      }
      const margin = bubble.offsetWidth/2 + 8;
      bubble.style.left = Math.max(margin,Math.min(innerWidth-margin,x))+"px";
      bubble.style.top = Math.max(bubble.offsetHeight+54,y)+"px";
      bubble.style.opacity = String(Math.min(1,remaining/500));
      requestAnimationFrame(position);
    }
    position();
  }

  function appendChatMessage(msg: ChatMessageItem): void {
    if (msg.role === "aside" && Date.now() - msg.realAt < 10000 && !chatSeenSeq.has(msg.seq)) showThought(msg);
    const activeScope = desiredChatScope();
    if (!isChatAggregated() && activeScope && msg.botId !== activeScope) return;
    if (chatSeenSeq.has(msg.seq)) return;
    chatSeenSeq.add(msg.seq);
    chatMessages.push(msg);
    chatMessages.sort((a, b) => a.seq - b.seq);
    if (chatMessages.length > 200) {
      chatMessages.splice(0, chatMessages.length - 200);
    }
    if (msg.role === "aside" && asideFilter?.checked === false) return;
    if (msg.role === "bot") {
      chatWaitingReply = false;
      if (!elChatDrawer?.classList.contains("open")) {
        chatUnreadCount += 1;
        updateChatUnreadBadge();
      }
    }
    renderChatMessages(true);
  }

  function appendTraceEntry(entry: TraceItem): void {
    const activeBotId = resolvedCommBotId();
    if (!isTraceAggregated() && activeBotId && entry.botId !== activeBotId) return;
    if (traceSeenSeq.has(entry.seq)) return;
    traceSeenSeq.add(entry.seq);
    traceEntries.push(entry);
    traceEntries.sort((a, b) => a.seq - b.seq);
    if (traceEntries.length > 300) {
      traceEntries.splice(0, traceEntries.length - 300);
    }
    renderTraceList(true);
  }

  async function loadChatHistory(botId?: string | null): Promise<void> {
    if (connectionStatus === "unauthorized") return;
    const key = botId?.trim() || "__default__";
    if (chatLoadingBotId === key) return;
    chatLoadingBotId = key;
    const myEpoch = connectionEpoch;
    try {
      const qs = botId?.trim() ? `?botId=${encodeURIComponent(botId.trim())}` : "";
      const res = await apiFetch(`/api/chat${qs}`, { cache: "no-store" });
      if (myEpoch !== connectionEpoch) return;
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        botId?: string;
        messages?: ChatMessageItem[];
        proactiveChat?: boolean;
      } | null;
      if (myEpoch !== connectionEpoch || !data?.ok || !Array.isArray(data.messages)) return;
      if (typeof data.proactiveChat === "boolean") {
        if (elChatProactiveToggle) elChatProactiveToggle.checked = data.proactiveChat;
        if (elLlmProactiveChat) elLlmProactiveChat.checked = data.proactiveChat;
      }
      const currentScope = desiredChatScope();
      if (data.botId && data.botId !== "all" && !isChatAggregated() && currentScope && data.botId !== currentScope) return;

      const tail = chatMessages.filter(
        (m) => (!data.botId || data.botId === "all" || m.botId === data.botId) && m.seq > (data.messages!.at(-1)?.seq ?? 0),
      );
      chatMessages = [...data.messages, ...tail];
      chatMessages.sort((a, b) => a.seq - b.seq);
      if (chatMessages.length > 200) chatMessages.splice(0, chatMessages.length - 200);
      chatSeenSeq.clear();
      for (const m of chatMessages) chatSeenSeq.add(m.seq);
      chatLoadedBotId = data.botId ?? botId ?? "__default__";
      chatWaitingReply = false;
      renderChatMessages(true);
    } catch {
      // 网络暂不可用时等下次唤醒重试
    } finally {
      if (chatLoadingBotId === key) chatLoadingBotId = null;
    }
  }

  async function loadTraceHistory(botId?: string | null): Promise<void> {
    if (connectionStatus === "unauthorized") return;
    const key = botId?.trim() || "__default__";
    if (traceLoadingBotId === key) return;
    traceLoadingBotId = key;
    const myEpoch = connectionEpoch;
    try {
      const qs = botId?.trim() ? `?botId=${encodeURIComponent(botId.trim())}` : "";
      const res = await apiFetch(`/api/trace${qs}`, { cache: "no-store" });
      if (myEpoch !== connectionEpoch) return;
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        botId?: string;
        traces?: TraceItem[];
        usage?: UsageTotals;
      } | null;
      if (myEpoch !== connectionEpoch || !data?.ok || !Array.isArray(data.traces)) return;
      if (data.usage) {
        usageTotals = data.usage;
        renderUsageBar();
      }
      const currentActive = resolvedCommBotId();
      if (data.botId && !isTraceAggregated() && currentActive && data.botId !== currentActive) return;

      const tail = traceEntries.filter(
        (t) => (!data.botId || t.botId === data.botId) && t.seq > (data.traces!.at(-1)?.seq ?? 0),
      );
      traceEntries = [...data.traces, ...tail];
      traceEntries.sort((a, b) => a.seq - b.seq);
      if (traceEntries.length > 300) traceEntries.splice(0, traceEntries.length - 300);
      traceSeenSeq.clear();
      for (const t of traceEntries) traceSeenSeq.add(t.seq);
      traceLoadedBotId = data.botId ?? botId ?? "__default__";
      traceClearedSeq = 0;
      renderTraceList(true);
    } catch {
      // 网络暂不可用时静默等待
    } finally {
      if (traceLoadingBotId === key) traceLoadingBotId = null;
    }
  }

  function resetCommViewsAndReload(reloadIfKnownBot = true): void {
    chatMessages = [];
    chatSeenSeq.clear();
    chatLoadedBotId = null;
    chatLoadingBotId = null;
    chatUnreadCount = 0;
    chatWaitingReply = false;
    updateChatUnreadBadge();

    traceEntries = [];
    traceSeenSeq.clear();
    traceLoadedBotId = null;
    traceLoadingBotId = null;
    traceClearedSeq = 0;
    usageTotals = null;

    renderChatMessages(false);
    renderTraceList(false);
    renderUsageBar();

    if (reloadIfKnownBot) {
      const activeId = resolvedCommBotId();
      if (activeId) {
        void loadChatHistory(desiredChatScope(activeId));
        void loadTraceHistory(desiredTraceScope(activeId));
      }
    }
  }

  function closeChatDrawer(): void {
    elChatDrawer?.classList.remove("open");
    elBtnChatDrawer?.classList.remove("active");
    syncSettlementPanelUI();
  }

  function closeTraceDrawer(): void {
    elTraceDrawer?.classList.remove("open");
    elBtnTraceDrawer?.classList.remove("active");
    syncSettlementPanelUI();
  }

  // ---------- 后端连接状态与 SSE 时间线重连 ----------
  type ConnectionStatus =
    | "connected"
    | "reconnecting"
    | "unauthorized"
    | "disconnected"
    | "version_mismatch";
  let connectionStatus: ConnectionStatus = "reconnecting";
  let serverProtocolVersion: number | undefined = undefined;
  let consecutivePollFailures = 0;
  let unauthorizedNotified = false;
  let connectionEpoch = 0;
  let timelineSse: EventSource | null = null;
  let sseReconnectTimer: number | null = null;
  let sseBackoffMs = 1000;
  const SSE_MAX_BACKOFF_MS = 10000;

  function updateConnectionPill(): void {
    if (!elBtnConnStatus || !elConnDot || !elConnLabel) return;
    const cfg = getConnectionConfig();
    const targetDesc = cfg.apiBase || "本机同源";

    elConnDot.classList.remove("ok", "warn", "err");
    elBtnConnStatus.classList.remove("warn", "err");

    if (connectionStatus === "connected") {
      elConnDot.classList.add("ok");
      elConnLabel.textContent = isRemoteConnection(cfg) ? "远端已连接" : "本机已连接";
      const verText =
        serverProtocolVersion !== undefined ? `，协议 v${serverProtocolVersion}` : "";
      elBtnConnStatus.title = `当前连接：${targetDesc}${verText}（点击配置）`;
      return;
    }

    if (connectionStatus === "version_mismatch") {
      elConnDot.classList.add("warn");
      elBtnConnStatus.classList.add("warn");
      elConnLabel.textContent = "协议版本不一致";
      elBtnConnStatus.title = `协议版本警告：前端 v${CLIENT_PROTOCOL_VERSION} / 后端 v${serverProtocolVersion ?? "未知"}（不影响继续浏览，点击查看连接）`;
      return;
    }

    if (connectionStatus === "reconnecting") {
      elConnDot.classList.add("warn");
      elBtnConnStatus.classList.add("warn");
      elConnLabel.textContent = "重连中";
      elBtnConnStatus.title = `正在连接后端：${targetDesc}（点击配置）`;
      return;
    }

    if (connectionStatus === "unauthorized") {
      elConnDot.classList.add("err");
      elBtnConnStatus.classList.add("err");
      elConnLabel.textContent = "需要令牌";
      elBtnConnStatus.title = "后端已启用访问令牌校验，请点击填写 Token";
      return;
    }

    elConnDot.classList.add("err");
    elBtnConnStatus.classList.add("err");
    elConnLabel.textContent = "连接断开";
    elBtnConnStatus.title = `无法连接到后端：${targetDesc}（点击检查设置）`;
  }

  function setConnectionStatus(next: ConnectionStatus): void {
    connectionStatus = next;
    updateConnectionPill();
  }

  function disconnectTimelineSse(): void {
    if (sseReconnectTimer !== null) {
      window.clearTimeout(sseReconnectTimer);
      sseReconnectTimer = null;
    }
    if (timelineSse) {
      timelineSse.onopen = null;
      timelineSse.onmessage = null;
      timelineSse.onerror = null;
      timelineSse.close();
      timelineSse = null;
    }
  }

  function handleUnauthorized(): void {
    disconnectTimelineSse();
    setConnectionStatus("unauthorized");
    if (!unauthorizedNotified) {
      unauthorizedNotified = true;
      showToast("需要访问令牌：请点击右上角「需要令牌」填写 Token");
    }
  }

  function connectTimelineSse(): void {
    if(quickView)return;
    if (typeof EventSource === "undefined") return;
    if (connectionStatus === "unauthorized") return;
    if (timelineSse) return;

    const myEpoch = connectionEpoch;
    const url = apiUrl("/api/timeline", { forEventSource: true });
    let es: EventSource;
    try {
      es = new EventSource(url);
    } catch {
      return;
    }
    timelineSse = es;

    es.onopen = () => {
      if (myEpoch !== connectionEpoch) return;
      sseBackoffMs = 1000;
    };

    es.onmessage = (evt) => {
      if (myEpoch !== connectionEpoch) return;
      try {
        const payload = JSON.parse(evt.data) as { protocolVersion?: number };
        if (
          payload &&
          typeof payload.protocolVersion === "number" &&
          payload.protocolVersion !== CLIENT_PROTOCOL_VERSION
        ) {
          serverProtocolVersion = payload.protocolVersion;
          setConnectionStatus("version_mismatch");
        }
      } catch {
        // 忽略心跳或非 JSON 片段
      }
    };

    es.addEventListener("user_chat", (evt) => {
      if (myEpoch !== connectionEpoch) return;
      try {
        const msg = JSON.parse((evt as MessageEvent).data) as ChatMessageItem;
        if (msg && typeof msg.seq === "number") appendChatMessage(msg);
      } catch {
        // 忽略非法片段
      }
    });

    es.addEventListener("bot_trace", (evt) => {
      if (myEpoch !== connectionEpoch) return;
      try {
        const entry = JSON.parse((evt as MessageEvent).data) as TraceItem;
        if (entry && typeof entry.seq === "number") appendTraceEntry(entry);
      } catch {
        // 忽略非法片段
      }
    });

    es.addEventListener("chat_reset", () => {
      if (myEpoch !== connectionEpoch) return;
      resetCommViewsAndReload(true);
    });

    es.addEventListener("usage_stats", (evt) => {
      if (myEpoch !== connectionEpoch) return;
      try {
        const next = JSON.parse((evt as MessageEvent).data) as UsageTotals;
        if (next && typeof next.calls === "number") {
          usageTotals = next;
          renderUsageBar();
        }
      } catch {
        // 忽略非法片段
      }
    });

    const onServerClockEvent = (evt: Event) => {
      if (myEpoch !== connectionEpoch) return;
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          time?: number;
          exactTime?: number;
          started?: boolean;
  currentSlot?: string;
  catchupCursor?: { time: number; seq: number; mailIds: string[] };
          running?: boolean;
          speed?: number;
          thinking?: boolean;
          prefetching?: boolean;
          thinkingBots?: string[];
          daySettlement?: DaySettlementPayload | null;
          settlingNight?: { day: number; season: string } | null;
          heartEvent?: HeartEventPayload | null;
          autoPlanNextDay?: boolean;
          autoContinueDay?: boolean;
        };
        if (!payload || typeof payload.time !== "number") return;
        if ("daySettlement" in payload || "autoContinueDay" in payload || "autoPlanNextDay" in payload) {
          syncDaySettlement(payload.daySettlement, payload.autoContinueDay, payload.autoPlanNextDay,(payload as {remainingDays?:number}).remainingDays);
        }
        if ("settlingNight" in payload) {
          syncNightSettling(payload.settlingNight ?? null);
        }
        if ("heartEvent" in payload) {
          syncHeartEvent(payload.heartEvent ?? null);
        }
        syncStartScreen(payload.started);
        syncServerClock(payload.exactTime ?? payload.time, {
          running: payload.running,
          speed: payload.speed,
          thinking: payload.thinking,
          prefetching: payload.prefetching,
          thinkingBots: payload.thinkingBots,
        });
        updateRunStatusUi(liveRunning, liveThinking, livePrefetching, liveThinkingBots, latestState?.bots);
        if (latestState) {
          latestState.running = liveRunning;
          latestState.speed = liveSpeed;
          if (typeof payload.thinking === "boolean") latestState.thinking = payload.thinking;
          if (typeof payload.prefetching === "boolean") latestState.prefetching = payload.prefetching;
          if (payload.thinkingBots) latestState.thinkingBots = payload.thinkingBots;
          syncSpeedButtons(liveSpeed);
        }
      } catch {
        // 忽略非法时钟事件
      }
    };
    es.addEventListener("clock", onServerClockEvent);
    es.addEventListener("timeline", onServerClockEvent);

    es.onerror = () => {
      if (myEpoch !== connectionEpoch) return;
      es.onopen = null;
      es.onmessage = null;
      es.onerror = null;
      es.close();
      if (timelineSse === es) {
        timelineSse = null;
      }
      if (connectionStatus === "unauthorized") return;
      if (connectionStatus === "connected") {
        setConnectionStatus("reconnecting");
      }
      const delay = sseBackoffMs;
      sseBackoffMs = Math.min(SSE_MAX_BACKOFF_MS, sseBackoffMs * 2);
      if (sseReconnectTimer !== null) {
        window.clearTimeout(sseReconnectTimer);
      }
      sseReconnectTimer = window.setTimeout(() => {
        sseReconnectTimer = null;
        if (myEpoch !== connectionEpoch) return;
        connectTimelineSse();
      }, delay);
    };
  }

  function reconnectBackend(): void {
    if (document.documentElement.dataset.valleyAndroid || ("chrome" in window && "webview" in (window.chrome as object))) {
      location.reload();
      return;
    }
    connectionEpoch += 1;
    disconnectTimelineSse();
    sseBackoffMs = 1000;
    consecutivePollFailures = 0;
    unauthorizedNotified = false;
    serverProtocolVersion = undefined;
    tvPlayer.close();
    latestState = null;
    lastBotBagCounts.clear();
    previousResidentGiftIds = undefined;
    lastBotPillsKey = "";
    resetCommViewsAndReload(false);
    for (const id of BLUEPRINT_IDS) {
      mapApplied[id] = false;
      mapLoading[id] = false;
    }
    interiorsLoaded = false;
    interiorsLoading = false;
    interiorsUnsupported = false;
    interiorSingleLoading.clear();
    setConnectionStatus("reconnecting");
    connectTimelineSse();
    void loadInteriors();
    void pollState();
  }

  /** 当前在左下角选中的居民 ID（为空时默认首个 bot） */
  let selectedBotId: string | null = null;
  type BotSubTabId = "actions" | "bag" | "relations" | "commitments" | "diary" | "npcs";
  type BagSubView = "bag" | "chest" | "shipping";
  let activeBotTab: BotSubTabId = "actions";
  let activeBagSubView: BagSubView = "bag";
  let lastBotPillsKey = "";
  let lastBagRenderKey = "";

  const elItemShowcaseModal = document.getElementById("item-showcase-modal");
  const elItemShowcaseCanvas = document.getElementById("item-showcase-canvas");
  const elItemShowcase2d = document.getElementById("item-showcase-2d");
  const elItemShowcaseName = document.getElementById("item-showcase-name");
  const elItemShowcaseMeta = document.getElementById("item-showcase-meta");
  const noteEl=document.getElementById("item-notes");
  let notes:Promise<Record<string,string>>|undefined;
  let inspection=0;
  const item3dShowcase = elItemShowcaseCanvas ? new Item3DShowcase(elItemShowcaseCanvas) : null;

  function openItemShowcase(opts: { id?: string; name: string } & (
    | { collected: true }
    | { collected?: false; count: number; kind?: string; quality?: number; subtotal?: number; nonSellable?:boolean; source?: string }
  )): void {
    if (!elItemShowcaseModal) return;
    const held = opts.collected ? undefined : opts;
    const version=++inspection;
    if(noteEl){
      noteEl.textContent="正在查阅物品志…";
      notes??=apiFetch("/api/item-notes").then(r=>{if(!r.ok)throw Error();return r.json();});
      void notes!.then(all=>{
        if(version!==inspection)return;
        const id=opts.id??"";
        noteEl.textContent=(held?.kind==="seed"?all["seed:"+id]:undefined)||all[id]||"尚无详细记录。";
      }).catch(()=>{notes=undefined;if(version===inspection)noteEl.textContent="物品志暂时无法连接。";});
    }
    const spec = resolveItemIconSpec(opts.id, held?.kind);
    if (elItemShowcaseName) {
      elItemShowcaseName.textContent = opts.name || opts.id || "物品详情";
    }
    if (elItemShowcase2d) {
      elItemShowcase2d.innerHTML = renderItemIconHtml({
        id: opts.id,
        kind: held?.kind,
        name: opts.name,
        size: 48,
        quality: held?.quality,
      });
    }
    if (elItemShowcaseMeta) {
      const kindLabel = held?.kind ? (ITEM_KIND_LABEL[held.kind] ?? held.kind) : "未知分类";
      const rows = opts.collected ? [
        '<span class="hb-collected">山谷图鉴 · 已收录</span>',
      ] : [
        `<div>分类：<span>${escapeHtml(kindLabel)}</span></div>`,
        `<div>数量：<span>×${opts.count}</span></div>`,
      ];
      if (held?.quality && held.quality > 0) {
        rows.push(`<div>品质：<span>★${held.quality}</span></div>`);
      }
      if(held?.nonSellable)rows.push("<div>不可出售</div>");
      else if (held?.subtotal !== undefined && held.subtotal >= 0) {
        rows.push(`<div>估值：<span>${held.subtotal} G</span></div>`);
      }
      if (held?.source) {
        rows.push(`<div>位置：<span>${escapeHtml(held.source)}</span></div>`);
      }
      elItemShowcaseMeta.innerHTML = rows.join("");
    }
    elItemShowcaseModal.classList.add("open");
    elItemShowcaseModal.setAttribute("aria-hidden", "false");
    item3dShowcase?.open(spec.extrudeUrl);
  }

  function closeItemShowcase(): void {
    if (!elItemShowcaseModal) return;
    elItemShowcaseModal.classList.remove("open");
    elItemShowcaseModal.setAttribute("aria-hidden", "true");
    item3dShowcase?.close();
  }

  document.getElementById("item-showcase-close")?.addEventListener("click", closeItemShowcase);
  onBackdropClick(elItemShowcaseModal, () => closeItemShowcase());

  const NPC_MAP_CN: Record<string, string> = {
    farm: "农场",
    house: "农舍",
    town: "城镇",
    beach: "海滩",
    lake: "湖区",
    forest: "森林",
    mountain: "山区",
    mine: "矿洞",
    river: "河畔",
  };

  const INTERIOR_NAME_FALLBACK: Record<string, string> = {
    house: "农舍",
    in_shop_general: "麦金百货",
    in_shop_general_home: "麦金家二楼",
    in_shop_tavern: "红砖酒馆",
    in_shop_tavern_home: "酒馆二楼",
    in_shop_flower: "语花花店",
    in_shop_flower_home: "克莱儿起居室",
    in_shop_flower_greenhouse: "语花玻璃温室",
    in_shop_clinic: "温蒂诊所",
    in_shop_blacksmith: "白石铁艺",
    in_watermill: "瓦特工坊",
    in_shop_carpenter: "木木木匠铺",
    in_library: "图书馆",
    in_library_home: "馆长起居阁楼",
    in_town_hall: "钟楼市政厅",
    in_town_hall_home: "镇长套间",
    in_house_west_1: "西侧民居 1",
    in_house_west_2: "西侧民居 2",
    in_house_east_1: "东侧民居 1",
    in_house_east_2: "东侧民居 2",
    in_coast_light: "海岸灯塔",
    in_beach_hut: "海滩小屋",
    in_forest_cabin: "林间木屋",
  };

  const getInteriorDisplayName = (id: string): string => {
    const bp = interiorBlueprints.get(id) ?? renderer.getInteriorBlueprint(id);
    if (bp?.name) return bp.name;
    return INTERIOR_NAME_FALLBACK[id] ?? id;
  };

  const formatMapLabel = (map: BotMapId | undefined): string => {
    if (!map) return "农场";
    if (isInteriorMapId(map)) {
      return `${getInteriorDisplayName(map)}（室内）`;
    }
    return NPC_MAP_CN[map] ?? map;
  };

  const mapIdToViewMode = (map: BotMapId | undefined): ViewMode => {
    if (!map || map === "farm" || map === "river") return "farm";
    if (map === "mine") return "mountain";
    return map;
  };

  const isNpcInViewMode = (map: BotMapId | undefined, viewMode: ViewMode): boolean => {
    if (isInteriorMapId(viewMode)) return map === viewMode;
    if (viewMode === "town") return map === "town";
    if (viewMode === "beach") return map === "beach";
    if (viewMode === "lake") return map === "lake";
    if (viewMode === "forest") return map === "forest";
    if (viewMode === "mountain") return map === "mountain" || map === "mine";
    return map === undefined || map === "farm";
  };

  const getActiveBot = (state: ApiState | null = latestState): ApiBot | undefined => {
    const bots = state?.bots ?? [];
    if (bots.length === 0) return undefined;
    if (selectedBotId) {
      const found = bots.find((b) => b.id === selectedBotId);
      if (found) return found;
    }
    return bots[0];
  };

  const getActiveBotId = (): string | undefined => {
    const bot = getActiveBot();
    return bot?.id ?? renderer.characters.getPrimaryBotId() ?? undefined;
  };

  let toastTimer: number | null = null;
  function showToast(text: string): void {
    elToast.textContent = text;
    elToast.classList.add("show");
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => elToast.classList.remove("show"), 2000);
  }

  // ---------- 把当前外观推给后端 ----------
  // 后端只存不改，字段定义以 skeleton.ts 为准；兼容多 bot 时带上 botId。
  /** 单调递增的外观同步纪元，用于丢弃在本地编辑/POST 之前发出的过期 /api/state 外观字段 */
  let appearanceEpoch = 0;

  interface AppearanceEval {
    blocked: boolean;
    reason?: string;
    clothCost: number;
    goldCost: number;
    haveCloth: number;
    haveGold: number;
    canAfford: boolean;
    costLabel: string;
  }

  let studioBaselineApp: Appearance | null = null;
  let studioDirty = false;
  let studioUsedPreset = false;

  async function requestAppearanceApi(
    botId: string | undefined,
    opts: { mode: "preview" | "save"; usedPreset?: boolean; initialSetup?: boolean },
  ): Promise<{ ok: boolean; error?: string; evaluation?: AppearanceEval; clothUsed?: string[]; goldSpent?: number }> {
    try {
      const targetBotId = botId ?? getActiveBotId();
      const editVersion = renderer.characters.getAppearanceEditVersion(targetBotId);
      const app = renderer.characters.getAppearance(targetBotId);
      const payload = {
        ...(targetBotId ? { botId: targetBotId } : {}),
        appearance: app,
        mode: opts.mode,
        ...(opts.usedPreset ? { usedPreset: true } : {}),
        ...(opts.initialSetup ? { initialSetup: true } : {}),
      };
      const res = await apiFetch("/api/appearance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return { ok: false, error: "登录已失效" };
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        evaluation?: AppearanceEval;
        clothUsed?: string[];
        goldSpent?: number;
      };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error ?? "外观操作失败", evaluation: data.evaluation };
      }
      if (opts.mode === "save") {
        appearanceEpoch += 1;
        renderer.characters.markAppearanceSynced(targetBotId, app, editVersion);
      }
      return {
        ok: true,
        evaluation: data.evaluation,
        clothUsed: data.clothUsed,
        goldSpent: data.goldSpent,
      };
    } catch {
      return { ok: false, error: "网络异常" };
    }
  }

  async function pushAppearance(botId?: string): Promise<boolean> {
    if (studioDirty) return true;
    const r = await requestAppearanceApi(botId, { mode: "save", usedPreset: false });
    return r.ok;
  }

  let previewTimer: number | null = null;
  let onStudioPreviewUpdate: ((ev?: AppearanceEval, err?: string) => void) | null = null;
  function queueAppearancePreview(botId?: string): void {
    appearanceEpoch += 1;
    if (previewTimer !== null) window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => {
      previewTimer = null;
      void requestAppearanceApi(botId, { mode: "preview", usedPreset: studioUsedPreset }).then((r) => {
        onStudioPreviewUpdate?.(r.evaluation, r.ok ? undefined : r.error);
      });
    }, 180);
  }

  // ---------- 主动拉取静态地图蓝图（/api/town 与 /api/map/*，失败时自动重试） ----------
  const MAP_ENDPOINTS: Record<BlueprintMapId, string> = {
    town: "/api/town",
    beach: "/api/map/beach",
    lake: "/api/map/lake",
    forest: "/api/map/forest",
    mountain: "/api/map/mountain",
  };

  async function loadMapBlueprint(mapId: BlueprintMapId): Promise<void> {
    if (mapApplied[mapId] || mapLoading[mapId] || connectionStatus === "unauthorized") return;
    const myEpoch = connectionEpoch;
    mapLoading[mapId] = true;
    try {
      let res = await apiFetch(MAP_ENDPOINTS[mapId], { cache: "no-store" });
      if (myEpoch !== connectionEpoch) return;
      if (mapId === "town" && res.status === 404) {
        res = await apiFetch("/api/map/town", { cache: "no-store" });
        if (myEpoch !== connectionEpoch) return;
      }
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) return;
      const raw = (await res.json()) as Partial<TownBlueprint> & {
        town?: TownBlueprint;
        map?: TownBlueprint;
      };
      if (myEpoch !== connectionEpoch) return;
      const candidate =
        raw && typeof raw.width === "number" && Array.isArray(raw.tiles)
          ? (raw as TownBlueprint)
          : raw?.town && typeof raw.town.width === "number"
            ? raw.town
            : raw?.map && typeof raw.map.width === "number"
              ? raw.map
              : null;
      if (candidate) {
        mapApplied[mapId] = true;
        renderer.setMapBlueprint(mapId, candidate);
      }
    } catch {
      // 服务重启间隙静默等待下次轮询或切图时自动重试
    } finally {
      if (myEpoch === connectionEpoch) {
        mapLoading[mapId] = false;
      }
    }
  }

  /** 刷新顶部「🚪 室内」下拉菜单选项 */
  function renderInteriorDropdown(): void {
    if (!elSelectInterior) return;
    const curView = renderer.getViewMode();
    const list = [...interiorBlueprints.values()].sort((a, b) => {
      if (a.id === "house") return -1;
      if (b.id === "house") return 1;
      const parentOrder = (p: string) =>
        p === "farm" ? 0 : p === "town" ? 1 : p === "beach" ? 2 : 3;
      const d = parentOrder(a.parentMap) - parentOrder(b.parentMap);
      if (d !== 0) return d;
      return a.name.localeCompare(b.name, "zh-CN");
    });

    const optsHtml = [
      `<option value="">🚪 室内 (${list.length})</option>`,
      ...list.map(
        (bp) =>
          `<option value="${escapeHtml(bp.id)}">${escapeHtml(bp.name)} · ${escapeHtml(
            NPC_MAP_CN[bp.parentMap] ?? bp.parentMap,
          )}</option>`,
      ),
    ].join("");

    elSelectInterior.innerHTML = optsHtml;
    elSelectInterior.value = isInteriorMapId(curView) && interiorBlueprints.has(curView) ? curView : "";
    elSelectInterior.classList.toggle("active", isInteriorMapId(curView));
  }

  /** 启动/重连时批量拉取全部室内蓝图（旧后端 404 时静默降级） */
  async function loadInteriors(): Promise<void> {
    if (interiorsLoaded || interiorsLoading || interiorsUnsupported || connectionStatus === "unauthorized") {
      return;
    }
    const myEpoch = connectionEpoch;
    interiorsLoading = true;
    try {
      const res = await apiFetch("/api/interiors", { cache: "no-store" });
      if (myEpoch !== connectionEpoch) return;
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.status === 404) {
        interiorsUnsupported = true;
        return;
      }
      if (!res.ok) return;
      const raw = (await res.json()) as {
        ok?: boolean;
        interiors?: Record<string, InteriorBlueprint>;
      };
      if (myEpoch !== connectionEpoch) return;
      const dict = raw?.interiors;
      if (dict && typeof dict === "object") {
        for (const [id, bp] of Object.entries(dict)) {
          if (bp && typeof bp.width === "number" && typeof bp.height === "number") {
            const normalized: InteriorBlueprint = { ...bp, id: bp.id || id };
            interiorBlueprints.set(id, normalized);
            renderer.applyInteriorBlueprint(id, normalized);
          }
        }
        interiorsLoaded = true;
        renderInteriorDropdown();
        updateInteriorHud(renderer.getViewMode());
        if (activeBotTab === "npcs" && latestState) {
          renderBotTabContent(latestState, getActiveBot(latestState));
        }
      }
    } catch {
      // 网络暂不可用时静默等待下次轮询重试
    } finally {
      if (myEpoch === connectionEpoch) {
        interiorsLoading = false;
      }
    }
  }

  /** 按需拉取单个室内蓝图（兜底 /api/map/<interiorId>） */
  async function loadSingleInterior(id: string): Promise<void> {
    if (
      interiorBlueprints.has(id) ||
      interiorSingleLoading.has(id) ||
      interiorsUnsupported ||
      connectionStatus === "unauthorized"
    ) {
      return;
    }
    const myEpoch = connectionEpoch;
    interiorSingleLoading.add(id);
    try {
      const res = await apiFetch(`/api/map/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (myEpoch !== connectionEpoch) return;
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) return;
      const raw = (await res.json()) as Partial<InteriorBlueprint> & { map?: InteriorBlueprint };
      if (myEpoch !== connectionEpoch) return;
      const bp =
        raw && typeof raw.width === "number" && Array.isArray(raw.furniture)
          ? (raw as InteriorBlueprint)
          : raw?.map && typeof raw.map.width === "number"
            ? raw.map
            : null;
      if (bp) {
        const normalized: InteriorBlueprint = { ...bp, id: bp.id || id };
        interiorBlueprints.set(id, normalized);
        renderer.applyInteriorBlueprint(id, normalized);
        renderInteriorDropdown();
        updateInteriorHud(renderer.getViewMode());
      }
    } catch {
      // 静默忽略
    } finally {
      interiorSingleLoading.delete(id);
    }
  }

  // ---------- 轮询 /api/state ----------
  let stateRequest: AbortController | undefined;
  async function pollState(): Promise<void> {
    stateRequest?.abort();
    const request = stateRequest = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 15000);
    const myEpoch = connectionEpoch;
    if (connectionStatus !== "unauthorized") {
      for (const id of BLUEPRINT_IDS) {
        if (!mapApplied[id] && !mapLoading[id]) {
          void loadMapBlueprint(id);
        }
      }
      if (!interiorsLoaded && !interiorsLoading && !interiorsUnsupported) {
        void loadInteriors();
      }
    }
    const reqEpoch = appearanceEpoch;
    try {
      const res = await apiFetch("/api/state", { cache: "no-store", signal: request.signal,
        headers:quickView?{"X-Valley-Revision":String(revision)}:undefined });
      if (myEpoch !== connectionEpoch || request !== stateRequest) return;
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        consecutivePollFailures += 1;
        setConnectionStatus(consecutivePollFailures >= 3 ? "disconnected" : "reconnecting");
        return;
      }
      const payload=await res.json();
      if (myEpoch !== connectionEpoch || request !== stateRequest) return;
      if(quickView && payload.revision){
        if(payload.base && payload.base!==revision){revision=0;return;}
        snapshot={...(payload.base?snapshot:{}),...payload.changes};
        for(const key of payload.removed)delete snapshot[key];
        revision=payload.revision;
      }
      const data = (quickView && payload.revision?JSON.parse(JSON.stringify(snapshot)):payload) as ApiState;
      if (myEpoch !== connectionEpoch || request !== stateRequest) return;

      const localUI = !pairedView && !document.documentElement.dataset.valleyAndroid && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      setDesktopDrivers(localUI && data.desktopDrivers === true);
      const clientTab = document.querySelector<HTMLButtonElement>('[data-manage-tab="assistant"]');
      if (clientTab) {
        clientTab.hidden = !desktopDrivers && !(localUI && ["localhost", "127.0.0.1"].includes(location.hostname) && !getConnectionConfig().apiBase);
        const label = desktopDrivers ? "🔗 客户端管理" : "🔗 MCP 短访";
        if (clientTab.textContent !== label) clientTab.textContent = label;
      }
      consecutivePollFailures = 0;
      unauthorizedNotified = false;
      if(data.needsProof)void submitProof();
      serverProtocolVersion = data.protocolVersion;
      if (
        data.protocolVersion !== undefined &&
        data.protocolVersion !== CLIENT_PROTOCOL_VERSION
      ) {
        setConnectionStatus("version_mismatch");
      } else {
        setConnectionStatus("connected");
      }
      if (!timelineSse && sseReconnectTimer === null) {
        connectTimelineSse();
      }

      // 若本次轮询在本地换装/同步之前发出，剥离其旧 appearance 字段，避免晚到响应闪回旧穿搭
      if (reqEpoch !== appearanceEpoch && Array.isArray(data.bots)) {
        for (const b of data.bots) {
          delete b.appearance;
        }
      }

      syncStartScreen(data.started);
      if (desktopDrivers && data.driverWorld && data.driverWorld!==driverRevision && !checkingDrivers)
        void restoreDrivers(data.driverWorld);
      document.body.classList.remove("title-pending");
      const serverExact = typeof data.exactTime === "number" ? data.exactTime : data.time;
      const thinkingBots = Array.isArray(data.thinkingBots) ? data.thinkingBots : [];
      const prefetching = Boolean(data.prefetching);
      const thinking = Boolean(data.thinking ?? (!prefetching && thinkingBots.length > 0));
      syncServerClock(serverExact, {
        running: data.running,
        speed: data.speed,
        thinking,
        prefetching,
        thinkingBots,
      });
      const previousWish=latestState?.meteor;
      latestState = data;
      renderer.characters.expeditionIds=new Set([...explorers(false),...explorers(true)]);
      if(data.daySettlement)document.getElementById("sky-meteor")?.remove();
      if(!data.daySettlement && data.meteor && (previousWish?.day!==data.meteor.day||previousWish.time!==data.meteor.time)
        && ["farm","north_annex","town","beach","lake","forest","mountain"].includes(renderer.getViewMode())
        && !matchMedia("(prefers-reduced-motion: reduce)").matches){
        const rect=renderer.renderer.domElement.getBoundingClientRect();
        const sky=document.createElement("div");
        sky.id="sky-meteor";
        sky.style.cssText="position:fixed;pointer-events:none;overflow:hidden;z-index:2;left:"+rect.left+"px;top:"+rect.top+"px;width:"+rect.width+"px;height:"+rect.height+"px";
        document.body.append(sky);
        for(const i of [-1,0,1]){
          const star=document.createElement("div");
          star.style.cssText="position:absolute;left:0;top:0;height:3px;width:12%;background:linear-gradient(90deg,#ffc56000,#ffe58e 85%,white);transform-origin:right center;filter:drop-shadow(0 0 4px #ffb155)";
          sky.append(star);
          star.animate([
            {transform:"translate(0,4vh) rotate(19deg)",opacity:0},
            {transform:"translate(10vw,8vh) rotate(19deg)",opacity:1,offset:.18},
            {transform:"translate(43vw,19vh) rotate(19deg)",opacity:1,offset:.63},
            {transform:"translate(70vw,"+(29+i*6)+"vh) rotate("+(19+i*13)+"deg) scale(.4)",opacity:0}
          ],{duration:2550,fill:"forwards"});
        }
        window.setTimeout(()=>sky.remove(),2600);
      }
      if(watchMine)syncMineRoom(data);
      tvPlayer.update(data.television);
      syncDaySettlement(data.daySettlement ?? null, data.autoContinueDay, data.autoPlanNextDay,(data as {remainingDays?:number}).remainingDays);
      syncNightSettling(data.settlingNight ?? null);
      syncHeartEvent(data.heartEvent ?? null);
      catchupCard.sync(data.currentSlot, data.catchupCursor, Boolean(data.started));
      const curView = renderer.getViewMode();
      soundscape.updateScene({
        map: curView,
        weather: data.weather?.type ?? "sunny",
        hour: ((data.time ?? 360) % 1440) / 60,
        season: data.season ?? "spring",
        isIndoor: isInteriorMapId(curView),
        hasChickens: data.livestock?.animals.some(a => a.kind === "chicken"),
        busySquare: isSquareBusy(data.calendar),
      });
      detectAndShowItemPickups(data);
      updateHud(data);

      // ★ 旧后端兜底：从 /api/state 读取城镇蓝图
      if (data.town && !mapApplied.town) {
        mapApplied.town = true;
        renderer.setMapBlueprint("town", data.town);
      }
    } catch {
      if (myEpoch !== connectionEpoch || request !== stateRequest) return;
      consecutivePollFailures += 1;
      setConnectionStatus(consecutivePollFailures >= 3 ? "disconnected" : "reconnecting");
    } finally {
      window.clearTimeout(timeout);
      if (stateRequest === request) stateRequest = undefined;
    }
  }

  function renderBotTabContent(s: ApiState, bot: ApiBot | undefined): void {
    if (activeBotTab !== "bag") {
      lastBagRenderKey = "";
    }
    if (activeBotTab === "actions") {
      const items = (s.recentActions ?? []).filter(a => a.botId === bot?.id || (!a.botId && s.bots.length === 1)).slice(0, 6);
      if (items.length === 0) {
        elBotTabPanel.innerHTML = `<ul class="actions-list"><li class="muted">等待新的农事活动…</li></ul>`;
      } else {
        elBotTabPanel.innerHTML = `<ul class="actions-list">${items
          .map(
            (a) =>
              `<li><span class="act-time">${formatClock(a.at)}</span><span class="act-desc">${escapeHtml(
                a.desc || a.type,
              )}</span></li>`,
          )
          .join("")}</ul>`;
      }
      return;
    }

    if (activeBotTab === "bag") {
      const bagItems = bot?.bag ?? [];
      const chestItems = s.chest ?? [];
      const shippingItems = s.shippingBin ?? [];
      const bagCap = bot?.bagCapacity ?? 16;
      const chestCap = s.chestCapacity ?? 36;
      const activeItems =
        activeBagSubView === "chest"
          ? chestItems
          : activeBagSubView === "shipping"
            ? shippingItems
            : bagItems;
      const sourceLabel =
        activeBagSubView === "chest"
          ? "农舍储物箱"
          : activeBagSubView === "shipping"
            ? "农场出货箱"
            : `${bot?.name?.trim() || "居民"}背包`;
      const bagRenderKey = `${activeBagSubView}|${bot?.id ?? ""}|${bot?.bagSlots??bagItems.length}/${bagCap}${bot?.bagSlots!==undefined?" · 含素材袋":""}|${chestItems.length}/${chestCap}|${shippingItems.length}|${activeItems
        .map((i) => `${i.id ?? i.name}:${i.count}:${i.quality ?? 0}:${(i as { subtotal?: number }).subtotal ?? ""}`)
        .join(",")}`;
      if (bagRenderKey === lastBagRenderKey) return;
      lastBagRenderKey = bagRenderKey;

      const subbar = `<div class="bag-subbar">
        <button type="button" class="bag-sub-btn${activeBagSubView === "bag" ? " active" : ""}" data-bag-subview="bag">背包 ${bot?.bagSlots??bagItems.length}/${bagCap}${bot?.bagSlots!==undefined?" · 含素材袋":""}</button>
        <button type="button" class="bag-sub-btn${activeBagSubView === "chest" ? " active" : ""}" data-bag-subview="chest">储物箱 ${chestItems.length}/${chestCap}</button>
        <button type="button" class="bag-sub-btn${activeBagSubView === "shipping" ? " active" : ""}" data-bag-subview="shipping">出货箱 ${shippingItems.length}</button>
      </div>`;

      if (activeItems.length === 0) {
        const emptyText =
          activeBagSubView === "chest"
            ? "农舍储物箱目前空空如也"
            : activeBagSubView === "shipping"
              ? "出货箱暂无待结算物品（次日 06:00 结算）"
              : "背包还是空的，去采集、耕作或商店逛逛吧";
        elBotTabPanel.innerHTML = `${subbar}<div class="empty-muted">${emptyText}</div>`;
      } else {
        const shippingSummary =
          activeBagSubView === "shipping"
            ? `<div class="bag-shipping-sum">预计次日结算：<span>${shippingItems.reduce((acc, it) => acc + (it.subtotal ?? 0), 0)} G</span></div>`
            : "";
        elBotTabPanel.innerHTML = `${subbar}${shippingSummary}<div class="item-grid">${activeItems
          .map((item) => renderItemSlotHtml(item, { source: sourceLabel }))
          .join("")}</div>`;
      }
      return;
    }

    if (activeBotTab === "relations") {
      const rels = bot?.relationships ?? [];
      if (rels.length === 0) {
        elBotTabPanel.innerHTML = `<div class="empty-muted">暂未结识其他居民，添加更多居民后就会互相打招呼哦</div>`;
      } else {
        const sorted = [...rels].sort((a, b) => b.affinity - a.affinity);
        elBotTabPanel.innerHTML = `<ul class="rel-list">${sorted
          .map((r) => {
            const pct = Math.max(0, Math.min(100, Math.round(r.affinity)));
            return `<li class="rel-item">
              <div class="rel-top">
                <span>${escapeHtml(r.name || r.id)}</span>
                <span class="rel-score">❤ ${pct} · 熟悉 ${Math.round(r.familiarity ?? 0)}</span>
              </div>
              <div class="rel-bar-track"><div class="rel-bar-fill" style="width:${pct}%"></div></div>
            </li>`;
          })
          .join("")}</ul>`;
      }
      return;
    }

    if (activeBotTab === "commitments") {
      if (bot) showJournal(elBotTabPanel,bot,s.day);
      else elBotTabPanel.textContent="等待居民数据…";
      return;
    }

    if (activeBotTab === "npcs") {
      const npcs = s.npcs ?? [];
      if (npcs.length === 0) {
        elBotTabPanel.innerHTML = `<div class="empty-muted">当前小镇暂无在线镇民</div>`;
      } else {
        const curView = renderer.getViewMode();
        const sorted = [...npcs].sort((a, b) => {
          const aAway = a.away ? 1 : 0;
          const bAway = b.away ? 1 : 0;
          if (aAway !== bAway) return aAway - bAway;
          const aHere = !a.away && isNpcInViewMode(a.map, curView) ? 0 : 1;
          const bHere = !b.away && isNpcInViewMode(b.map, curView) ? 0 : 1;
          if (aHere !== bHere) return aHere - bHere;
          return (a.name || a.id).localeCompare(b.name || b.id, "zh-CN");
        });
        elBotTabPanel.innerHTML = `<ul class="npc-list">${sorted
          .map((n) => {
            const here = !n.away && isNpcInViewMode(n.map, curView);
            const mapLabel = formatMapLabel(n.map);
            const actLabel = n.activity?.trim() || "悠闲漫步";
            const locText = n.away
              ? `⚓ ${n.away.reason} · ${n.away.returnsInDays} 天后归港`
              : `📍 ${mapLabel}${here ? " · 当前" : ""}`;
            const titleText = n.away
              ? `${n.name}正在${n.away.reason}，预计 ${n.away.returnsInDays} 天后归港`
              : `点击切图并聚焦至 ${n.name}`;
            return `<li class="npc-item" data-focus-npc="${escapeHtml(n.id)}" title="${escapeHtml(titleText)}">
              <div class="npc-top">
                <span class="npc-name">${escapeHtml(n.name || n.id)}</span>
                <span class="npc-role">${escapeHtml(n.role || "镇民")}</span>
              </div>
              <div class="npc-meta">
                <span class="npc-map-tag${here ? " here" : ""}">${escapeHtml(locText)}</span>
                <span class="npc-act">${escapeHtml(actLabel)}</span>
              </div>
            </li>`;
          })
          .join("")}</ul>`;
      }
      return;
    }

    // diary
    const diary = bot?.diary ?? [];
    if (diary.length === 0) {
      elBotTabPanel.innerHTML = `<div class="empty-muted">还没有写下日记，夜晚休息后会记录今天的故事…</div>`;
    } else {
      const latestFirst = [...diary].reverse().slice(0, 6);
      elBotTabPanel.innerHTML = `<ul class="diary-list">${latestFirst
        .map(
          (d) =>
            `<li class="diary-item"><span class="diary-day">第 ${d.day} 天</span><span>${escapeHtml(
              d.text,
            )}</span></li>`,
        )
        .join("")}</ul>`;
    }
  }

  function renderBotPills(bots: ApiBot[], activeId: string | undefined): void {
    const pillsKey = `${bots.length <= 1 ? "solo" : activeId ?? ""}|${bots.map((b) => `${b.id}:${b.name}`).join(",")}`;
    if (pillsKey === lastBotPillsKey) return;
    lastBotPillsKey = pillsKey;

    if (!bots.length || (pairedView && bots.length === 1)) {
      elBotPills.style.display = "none";
      elBotPills.innerHTML = "";
      return;
    }
    elBotPills.style.display = "";
    const botHtml = bots
      .map((b) => {
        const label = b.name?.trim() || b.id;
        const isActive = b.id === activeId;
        return `<button type="button" class="bot-pill${isActive ? " active" : ""}" data-select-bot="${escapeHtml(
          b.id,
        )}">${escapeHtml(label)}</button>`;
      })
      .join("");
    elBotPills.innerHTML = botHtml + (!pairedView && bots.length < 4
      ? '<button type="button" id="btn-open-add-bot" class="bot-pill add-pill">＋ 邀请入住</button>' : "");
  }

  let previousDialogueHtml = "";
  function renderCommunityHud(s: ApiState): void {
    const board = s.board;
    const comms = (s.dailyCommissions ?? []).filter((c) => !c.completed);
    const dialogues = s.recentDialogues ?? [];
    const commCardsHtml = comms
      .map((c) => {
        const giver = c.giver ?? c.npcName ?? "镇民";
        const itemName = c.itemName ?? c.item ?? "物品";
        const count = c.count ?? c.need ?? 1;
        const reward = c.rewardGold ?? c.reward ?? 0;
        const iconHtml = c.itemId
          ? renderItemIconHtml({ id: c.itemId, kind: c.itemKind, name: itemName, size: 16 })
          : "";
        const dueText = c.expiresDay ? `截止第${c.expiresDay}天` : "";
        const noteHtml = c.note ? `<div class="board-comm-note">${escapeHtml(c.note)}</div>` : "";
        return `<div class="board-comm-item">
          <div class="board-comm-top">
            <span class="board-comm-main">${iconHtml}<span>${escapeHtml(giver)} · 求购${escapeHtml(itemName)}×${count}</span></span>
            <span class="board-comm-reward">${reward} G</span>
          </div>
          ${dueText ? `<div class="board-comm-meta">${escapeHtml(dueText)} · 当面或邮箱交付</div>` : ""}
          ${noteHtml}
        </div>`;
      })
      .join("");
    const commSummaryLabel = comms.length === 1
      ? `${comms[0]!.giver ?? comms[0]!.npcName ?? "镇民"}求购${comms[0]!.itemName ?? comms[0]!.item ?? "物品"}×${comms[0]!.count ?? comms[0]!.need ?? 1}`
      : comms.length > 1
        ? `${comms.length} 条邻里委托`
        : "";

    if (board) {
      elBoardTitle.textContent = board.title || "小镇共同项目";
      elBoardCompleted.textContent = `已完成 ${board.completedCount ?? 0}`;
      elBoardDesc.textContent = board.desc || "居民们共同收集材料推进建设";
      const reqs = board.requirements ?? [];
      const reqHtml = reqs.length === 0
        ? `<span class="board-req-pill">自由协力中</span>`
        : reqs
            .map((r) => {
              const done = r.have >= r.need;
              const iconHtml = r.itemId
                ? renderItemIconHtml({ id: r.itemId, kind: r.itemKind, name: r.item, size: 16 })
                : "";
              return `<span class="board-req-pill${done ? " done" : ""}">${iconHtml}<span>${escapeHtml(r.item)} ${r.have}/${
                r.need
              }${done ? " ✓" : ""}</span></span>`;
            })
            .join("");
      elBoardReqs.innerHTML = reqHtml + (commCardsHtml ? `<div class="board-comm-list">${commCardsHtml}</div>` : "");
      const reqSummary = reqs.map((r) => `${r.item} ${r.have}/${r.need}`).join(" · ");
      elBoardSummary.textContent = commSummaryLabel
        ? `广场公告栏 · ${commSummaryLabel}`
        : reqSummary
          ? `${board.title} · ${reqSummary}`
          : `${board.title} · 已完成 ${board.completedCount ?? 0}`;
    } else if (comms.length > 0) {
      elBoardTitle.textContent = "今日邻里委托";
      elBoardCompleted.textContent = `${comms.length} 条待交`;
      elBoardDesc.textContent = "带齐物品当面交给委托人，或从农舍邮箱寄交即可领赏";
      elBoardReqs.innerHTML = `<div class="board-comm-list">${commCardsHtml}</div>`;
      elBoardSummary.textContent = `广场公告栏 · ${commSummaryLabel}`;
    } else {
      elBoardTitle.textContent = "暂无委托与公告";
      elBoardCompleted.textContent = "0 条待交";
      elBoardDesc.textContent = "广场公告栏当前没有待交的邻里委托或共同项目";
      elBoardReqs.innerHTML = "";
      elBoardSummary.textContent = "广场公告栏 · 暂无委托";
    }

    const multiResident = (s.bots?.length ?? 0) > 1;
    if (elDlgChannelTabs) {
      elDlgChannelTabs.style.display = multiResident ? "" : "none";
    }
    const effectiveFilter = multiResident ? dialogueChannelFilter : "all";
    if (dialogues.length === 0) {
      elDialogueList.innerHTML = `<li class="muted">居民们还没开始聊天…</li>`;
      if (elDialogueSummary) elDialogueSummary.textContent = "最近居民对话";
    } else {
      const botIds = new Set((s.bots ?? []).map((b) => b.id));
      const isTeamDialogue = (d: ApiDialogueEntry) => multiResident && botIds.has(d.fromId) && botIds.has(d.toId);
      const filtered = dialogues.filter((d) =>
        effectiveFilter === "all"
          ? true
          : effectiveFilter === "team"
            ? isTeamDialogue(d)
            : !isTeamDialogue(d),
      );
      const latest = filtered.reverse();
      const order=new Map(dialogues.map((line,i)=>[line,i]));
      if (elDialogueSummary) {
        const newest = latest[0];
        const title = effectiveFilter==="team"?"队友对话":effectiveFilter==="npc"?"镇民对话":"最近居民对话";
        elDialogueSummary.textContent = newest
          ? `${title}（${filtered.length}）· ${newest.fromName}→${newest.toName}` : title;
      }
      if (latest.length === 0) {
        elDialogueList.innerHTML = `<li class="muted">${effectiveFilter === "team" ? "暂时还没有队友之间的对话…" : "暂时还没有与镇民 NPC 的对话…"}</li>`;
      } else {
        const actors = [...s.bots ?? [], ...s.npcs ?? []];
        const portraits=new Map(actors.map((a,i)=>[a.id,{actor:a,tone:i%5}]));
        const groups: ApiDialogueEntry[][] = [];
        for (const d of latest) {
          const last = groups.at(-1)?.[0];
          const pair=(line:ApiDialogueEntry)=>[line.fromId,...(line.toIds?.length?line.toIds:[line.toId])].sort().join("|");
          if (last && pair(last)===pair(d) && last.threadId===d.threadId &&
            // Older NPC exchanges recorded the two speakers on different maps at the same tick.
            !!last.remote===!!d.remote && (last.remote || last.map===d.map ||
              (last.at===d.at && !isTeamDialogue(d))) &&
            order.get(last)===order.get(d)!+1 &&
            Math.floor(last.at/1440)===Math.floor(d.at/1440) && last.at-d.at <= (d.threadId?60:10))
            groups.at(-1)!.unshift(d);
          else groups.push([d]);
        }
        const html = groups.map(group => {
            const d = group[0]!;
            const actor = actors.find(a=>a.id===d.fromId);
            const head = actor && dialogueHead(actor.id,actor.appearance);
            const team = isTeamDialogue(d);
            const badge = multiResident
              ? team
                ? `<span class="dlg-badge team">队友</span>`
                : `<span class="dlg-badge npc">镇民</span>`
              : "";
            const lines = group.map(line => {
              const hint = (line as {hint?:string}).hint;
              const [note,system] = (hint ?? "").split("【系统提示】");
              const lineKey = escapeHtml(JSON.stringify([line.threadId,line.at,line.fromId,line.toId,line.text]));
              const speaker=portraits.get(line.fromId);
              const name=group.length>1
                ? `<b class="dlg-name tone-${speaker?.tone??0}">${escapeHtml(line.fromName)}</b>` : "";
              const portrait=group.length>1 && speaker?.actor.appearance
                ? `<img alt="" class="dlg-face" data-speaker="${escapeHtml(line.fromId)}">` : "";
              return `<div class="dlg-line" data-line="${lineKey}">${portrait}<div>${name}${escapeHtml(line.text)}</div></div>`+
                (note ? `<div class="dlg-hint">${escapeHtml(note.replace(/[（(]\s*$/,""))}</div>` : "")+
                (system ? `<div class="dlg-task">${escapeHtml(system.replace(/[）)]\s*$/,""))}</div>` : "");
            }).join("");
            const end=group.at(-1)!;
            const key=escapeHtml(JSON.stringify([d.threadId,d.at,d.fromId,d.toId,d.text]));
            const content=group.length===1?lines:`<details data-conversation="${key}"><summary>${group.length} 条 · ${escapeHtml(end.fromName)}：${escapeHtml(end.text)}</summary>${lines}</details>`;
            return `<li class="${team ? "dlg-team" : "dlg-npc"}">
              ${head ? `<img class="dlg-head" alt="" src="${head}">` : ""}
              <div class="dlg-by"><span class="dlg-speaker">${escapeHtml(d.fromName)} → ${escapeHtml(d.toName)}</span>
              ${badge}<span class="dlg-time">${formatClock(d.at)}</span></div>${content}</li>`;
          })
          .join("");
        if (html !== previousDialogueHtml || !elDialogueList.querySelector(".dlg-by")) {
          const open = new Set(Array.from(elDialogueList.querySelectorAll<HTMLElement>("details[open] [data-line]"), e=>e.dataset.line));
          const scroll=elDialogueList.scrollTop;
          const top = elDialogueList.getBoundingClientRect().top;
          const anchor = scroll > 0 && Array.from(elDialogueList.querySelectorAll<HTMLElement>("[data-line]")).find(e=>{
            const rect=e.getBoundingClientRect();
            return rect.height && rect.bottom>top && rect.top<top+elDialogueList.clientHeight;
          });
          const before = anchor && anchor.getBoundingClientRect().top;
          elDialogueList.innerHTML = html;
          const faces=new Map<string,string>();
          elDialogueList.querySelectorAll<HTMLImageElement>("img[data-speaker]").forEach(img=>{
            const id=img.dataset.speaker!;
            const url=faces.get(id)??dialogueHead(id,portraits.get(id)?.actor.appearance);
            faces.set(id,url);
            if(url)img.src=url;
            else img.remove();
          });
          elDialogueList.querySelectorAll<HTMLDetailsElement>("details").forEach(e=>{
            e.open=Array.from(e.querySelectorAll<HTMLElement>("[data-line]")).some(line=>open.has(line.dataset.line));
          });
          elDialogueList.scrollTop=scroll;
          if (anchor && typeof before==="number") {
            const match=Array.from(elDialogueList.querySelectorAll<HTMLElement>("[data-line]")).find(e=>e.dataset.line===anchor.dataset.line);
            if(match) elDialogueList.scrollTop+=match.getBoundingClientRect().top-before;
          }
          previousDialogueHtml = html;
        }
      }
    }
  }

  function selectBot(botId: string): void {
    const changed = selectedBotId !== botId;
    selectedBotId = botId;
    pinnedViewByUser = false;
    renderer.characters.setSelectedBotId(botId);
    const bot = latestState?.bots?.find((b) => b.id === botId);
    if (bot) {
      lastTrackedBotId = bot.id;
      lastTrackedBotMap = bot.map;
      const targetView = mapIdToViewMode(bot.map);
      if (renderer.getViewMode() !== targetView && !elCharDrawer.classList.contains("open")) {
        switchViewMode(targetView, true, { fromAutoFollow: true });
      }
    }
    if (changed) {
      resetCommViewsAndReload(true);
      if (latestState) {
        updateHud(latestState);
      }
    }
    if (elCharDrawer.classList.contains("open")) {
      syncStudioFromSelectedBot();
      applyStudioPreviewFocus();
    }
  }

  function syncServerClock(
    serverExactTime: number,
    opts?: { running?: boolean; speed?: number; thinking?: boolean; prefetching?: boolean; thinkingBots?: string[] },
  ): void {
    targetServerTime = serverExactTime;
    clockReceived=performance.now();
    if (typeof opts?.running === "boolean") liveRunning = opts.running;
    if (typeof opts?.speed === "number" && Number.isFinite(opts.speed) && opts.speed > 0) {
      liveSpeed = opts.speed;
    }
    if (typeof opts?.thinking === "boolean") liveThinking = opts.thinking;
    if (typeof opts?.prefetching === "boolean") livePrefetching = opts.prefetching;
    if (Array.isArray(opts?.thinkingBots)) liveThinkingBots = opts.thinkingBots;

    if (smoothTime === null || Math.abs(serverExactTime - smoothTime) > 30) {
      smoothTime = serverExactTime;
    }
  }

  function syncSpeedButtons(speed: number): void {
    document.querySelectorAll<HTMLButtonElement>("[data-speed]").forEach((b) => {
      const v = Number(b.dataset.speed ?? NaN);
      b.classList.toggle("active", Number.isFinite(v) && Math.abs(v - speed) < 1e-3);
    });
    const elSpeedLbl = document.getElementById("speed-toggle-label");
    if (elSpeedLbl) elSpeedLbl.textContent = `${speed}×`;
  }

  function updateRunStatusUi(
    running: boolean,
    thinking: boolean,
    prefetching: boolean,
    thinkingBots: string[] | undefined,
    bots: ApiBot[] | undefined,
  ): void {
    elBtnPause.innerHTML = running
      ? `<img class="ui-ico ui-ico-sm" src="/assets/ui/pause.png" alt="" /><span>暂停</span>`
      : `<img class="ui-ico ui-ico-sm" src="/assets/ui/play.png" alt="" /><span>继续</span>`;
    elBtnPause.classList.toggle("is-paused", !running);

    if (elHudTopLeft) {
      elHudTopLeft.classList.toggle("is-thinking", thinking);
    }
    if (elHudRunStatus) {
      if (thinking) {
        const names = (thinkingBots ?? [])
          .map((id) => bots?.find((b) => b.id === id)?.name?.trim() || "")
          .filter(Boolean);
        elHudRunStatus.textContent = names.length > 0
          ? `🧠 ${names.join("、")} 正在思考决策…`
          : "🧠 AI 正在思考决策…";
        elHudRunStatus.className = "hud-run-status almanac-ribbon thinking";
        elHudRunStatus.style.display = "inline-flex";
      } else if (prefetching && running) {
        elHudRunStatus.textContent = "⚡ 后台预规划下一轮…";
        elHudRunStatus.className = "hud-run-status almanac-ribbon prefetching";
        elHudRunStatus.style.display = "inline-flex";
      } else if (!running) {
        elHudRunStatus.textContent = latestState?.callAllowance === 0 ? "调用已用完 · 请打开费用控制台" : "⏸ 时间已暂停";
        elHudRunStatus.className = "hud-run-status almanac-ribbon paused";
        elHudRunStatus.style.display = "inline-flex";
      } else {
        elHudRunStatus.textContent = "";
        elHudRunStatus.className = "hud-run-status";
        elHudRunStatus.style.display = "none";
      }
    }

    const activeBot = getActiveBot();
    const activeThinking = Boolean(thinking && activeBot && thinkingBots?.includes(activeBot.id));
    if (activeBot) {
      elBotActivity.textContent = activeThinking ? "🧠 思考决策中…" : expeditionStatus(activeBot.id)?.activity || activeBot.activity || "空闲漫步";
    }
    elBotActivity.classList.toggle("thinking", activeThinking);
    if (watchingMorningLoad && latestState?.started && latestState.time % 1440 !== 360) watchingMorningLoad = false;
    if (watchingMorningLoad && running && thinking && !awaitingResumePlanning && !currentDaySettlement && !currentSettlingNight) {
      startResumePlanningOverlay();
    }
    syncResumePlanningOverlay(running, thinking, thinkingBots, bots);
  }

  const elSeasonSeal = document.getElementById("season-seal");
  const elChronoSkyRect = document.getElementById("chrono-sky-rect");
  const elChronoHandGroup = document.getElementById("chrono-hand-group");
  const elChronoOrb = document.getElementById("chrono-orb");
  const elWeatherSvgSlot = document.getElementById("weather-svg-slot");

  function weatherSvgMarkup(weatherType: string): string {
    const t = weatherType.toLowerCase();
    const iconName =
      t.includes("rain") || t.includes("storm")
        ? "weather_rainy"
        : t.includes("snow")
          ? "weather_snowy"
          : t.includes("cloud") || t.includes("overcast")
            ? "weather_cloudy"
            : "weather_sunny";
    return `<img class="ui-ico" src="/assets/ui/${iconName}.png" alt="" />`;
  }

  function updateHud(s: ApiState): void {
    refreshFunds();
    const seasonText = SEASON_CN[s.season] ?? s.season;
    const weekdayText = s.calendar?.weekdayLabel
      ?? ["周一", "周二", "周三", "周四", "周五", "周六", "周日"][((Math.max(1, s.day) - 1) % 7)];
    elPhaseIcon.textContent = dayPhaseIcon(s.time);
    if (elSeasonSeal) {
      const seasonKey = ["spring", "summer", "autumn", "winter"].includes(s.season) ? s.season : "spring";
      elSeasonSeal.className = `season-seal season-${seasonKey}`;
      elSeasonSeal.innerHTML = `<img class="ui-ico" src="/assets/ui/season_${seasonKey}.png" alt="${escapeHtml(seasonText)}" />`;
    }
    elDate.textContent = `${seasonText} · 第 ${s.day} 天 · ${weekdayText}`;
    elClock.textContent = formatClock(s.time);

    // 实时驱动黄铜天球怀表盘（日出 -72° → 正午 0° → 日落 +72°，夜间切换月盘）
    const mins = ((s.time % 1440) + 1440) % 1440;
    const isNight = mins >= 1170 || mins < 330;
    const skyGrad =
      isNight ? "url(#skyNight)" : mins < 510 ? "url(#skyDawn)" : mins < 1020 ? "url(#skyNoon)" : "url(#skyDusk)";
    elChronoSkyRect?.setAttribute("fill", skyGrad);
    if (elChronoHandGroup) {
      const deg = isNight
        ? ((mins >= 1170 ? mins - 1170 : mins + 270) / 600) * 140 - 70
        : ((mins - 360) / 780) * 144 - 72;
      elChronoHandGroup.setAttribute("transform", `rotate(${Math.max(-74, Math.min(74, deg)).toFixed(1)} 44 46)`);
    }
    if (elChronoOrb) {
      elChronoOrb.setAttribute("fill", isNight ? "#e8f0ff" : "#ffe169");
      elChronoOrb.setAttribute("stroke", isNight ? "#6e87b8" : "#b87314");
    }

    const wText = (WEATHER_LABEL[s.weather.type] ?? s.weather.type).replace(/^[^\u4e00-\u9fa5]+/, "").trim();
    if (elWeatherSvgSlot) {
      elWeatherSvgSlot.innerHTML = weatherSvgMarkup(s.weather.type);
    }
    elWeather.textContent = `${wText || "晴朗"} ${Math.round(s.weather.temp)}°C`;

    if (elHudCalendarBadge) {
      const cal = s.calendar;
      if (cal?.festival) {
        elHudCalendarBadge.textContent = `${cal.festival.name}${cal.festival.activeNow ? " · 进行中" : ` · ${cal.festival.hours}`}`;
        elHudCalendarBadge.className = "hud-calendar-badge almanac-ribbon festival";
        elHudCalendarBadge.style.display = "inline-flex";
      } else if (cal?.weekendMarket?.openToday) {
        elHudCalendarBadge.textContent = `周末广场集市${cal.weekendMarket.activeNow ? " · 营业中" : ` · ${cal.weekendMarket.hours}`}`;
        elHudCalendarBadge.className = "hud-calendar-badge almanac-ribbon market";
        elHudCalendarBadge.style.display = "inline-flex";
      } else if (cal?.closedShops?.length) {
        elHudCalendarBadge.textContent = `今日休店：${cal.closedShops.map((c) => c.name).join("、")}`;
        elHudCalendarBadge.className = "hud-calendar-badge almanac-ribbon closed";
        elHudCalendarBadge.style.display = "inline-flex";
      } else if (cal?.upcomingFestival) {
        const prefix = cal.upcomingFestival.daysUntil === 1 ? "明日" : `${cal.upcomingFestival.daysUntil}天后`;
        elHudCalendarBadge.textContent = `${prefix}：${cal.upcomingFestival.name}`;
        elHudCalendarBadge.className = "hud-calendar-badge almanac-ribbon";
        elHudCalendarBadge.style.display = "inline-flex";
      } else {
        elHudCalendarBadge.textContent = "";
        elHudCalendarBadge.style.display = "none";
      }
    }

    syncSpeedButtons(s.speed);

    // 若当前选中 bot 不存在了，自动回落到首个 bot
    const bots = s.bots ?? [];
    if (bots.length > 0 && (!selectedBotId || !bots.some((b) => b.id === selectedBotId))) {
      selectedBotId = bots[0]!.id;
      renderer.characters.setSelectedBotId(selectedBotId);
    }

    const thinkingBots = Array.isArray(s.thinkingBots) ? s.thinkingBots : [];
    const prefetching = Boolean(s.prefetching);
    const thinking = Boolean(s.thinking ?? (!prefetching && thinkingBots.length > 0));
    updateRunStatusUi(s.running, thinking, prefetching, thinkingBots, bots);

    const bot = getActiveBot(s);
    renderBotPills(bots, bot?.id);

    // 若已购置北方新田或有居民在北方新田内，自动显示顶部「🌱 新田」切换按钮
    const elBtnAnnex = document.getElementById("btn-annex-view");
    if (elBtnAnnex) {
      const showAnnex =
        ((s.townProjects?.farmAnnexLevel ?? 0) > 0) ||
        bots.some((b) => b.map === "north_annex");
      elBtnAnnex.style.display = showAnnex ? "" : "none";
    }

    // 同步后端持久化的双形态目击记录（避免刷新清空或跨档串联）
    if (Array.isArray(s.seenNpcForms)) {
      seenNpcFormB.clear();
      for (const npcId of s.seenNpcForms) seenNpcFormB.add(npcId);
    }

    // 同步昼夜/副本手账暗色模式、山谷手册红点与实时内容刷新
    syncHudDarkTheme();
    if (elHandbookUnreadDot) {
      const mb = (s as unknown as { mailbox?: { unread?: number; unclaimed?: number } }).mailbox;
      const hasNotice = ((mb?.unread ?? 0) + (mb?.unclaimed ?? 0)) > 0;
      elHandbookUnreadDot.style.display = hasNotice ? "inline-block" : "none";
    }
    if (elHandbookModal?.classList.contains("open")) {
      renderHandbookContent();
    }
    if (elBotDetailModal?.classList.contains("open")) {
      renderBotDetailModalContent();
    }

    // 监听各居民新的矿洞探险战报（仅进入存档后有新战报才弹轻量提醒胶囊，绝不抢镜头或读档误报旧记录）
    if (!pairedView) scheduleActorPortraitSync(apiFetch, bots, s.npcs ?? []);
    const activeSlot = s.currentSlot ?? "__default__";
    if (!s.started) {
      seenMineKeys.clear();
      seenMineSlot = "";
      mineNotifyPending = null;
      if (elMineNotifyPill) elMineNotifyPill.style.display = "none";
    } else {
      if (seenMineSlot !== activeSlot) {
        seenMineSlot = activeSlot;
        seenMineKeys.clear();
        mineNotifyPending = null;
        if (elMineNotifyPill) elMineNotifyPill.style.display = "none";
      }
      const notifiedExpeditions = new Set<string>();
      let liveDelvingBot: ApiBot | undefined;
      for (const b of bots) {
        if (!liveDelvingBot && b.liveMine) {
          liveDelvingBot = b;
        }
        const mp = b.minePlayback;
        const mKey = mp ? (mp.expeditionId ?? `${mp.day}:${mp.time}:${mp.floor}`) : "";
        const prevKey = seenMineKeys.get(b.id);
        if (prevKey === undefined) {
          seenMineKeys.set(b.id, mKey);
          continue;
        }
        if (!mp || prevKey === mKey) continue;
        if(mp.floor===0&&!mp.encounters.length&&!mp.leviathan)continue;
        seenMineKeys.set(b.id, mKey);
        if (mp.expeditionId) {
          if (notifiedExpeditions.has(mp.expeditionId)) continue;
          notifiedExpeditions.add(mp.expeditionId);
        }
        if (renderer.getViewMode() !== "mine") {
          const partyNames = mp.partyMembers && mp.partyMembers.length > 1
            ? mp.partyMembers.map((m) => m.name).join("、")
            : undefined;
          mineNotifyPending = { botId: b.id, botName: partyNames ?? b.name, report: mp, appearance: b.appearance };
          if (elMineNotifyPill && elMineNotifyText) {
            elMineNotifyText.textContent = partyNames
              ? `⛏ ${partyNames} 结伴完成第 ${mp.floor} 层${mp.floorName}探险 · 探险记录`
              : mp.floor===0 ? `⛏ ${b.name} · ${mp.floorName} · 探险记录` : `⛏ ${b.name} 完成第 ${mp.floor} 层${mp.floorName}探险 · 探险记录`;
            elMineNotifyPill.style.display = "inline-flex";
          }
        }
      }
      if (elMineNotifyPill && elMineNotifyText) {
        if (liveDelvingBot?.liveMine && renderer.getViewMode() !== "mine") {
          const lm = liveDelvingBot.liveMine.report;
          mineNotifyPending = {
            botId: liveDelvingBot.id,
            botName: liveDelvingBot.name,
            report: lm,
            appearance: liveDelvingBot.appearance,
            live: true,
          };
          elMineNotifyText.textContent = `🔴 ${liveDelvingBot.name} 正在第 ${lm.floor} 层${lm.floorName}探险 · 点击实时围观`;
          elMineNotifyPill.style.display = "inline-flex";
        } else if (!mineNotifyPending && elMineNotifyText.textContent?.includes("点击实时围观")) {
          elMineNotifyPill.style.display = "none";
        }
      }
    }

    if (bot) {
      const multi = bots.length > 1;
      const botLabel = bot.name?.trim() || "居民";
      elGoldVal.textContent = multi ? `${botLabel} ${bot.wallet} G` : `${bot.wallet} G`;
      const elGoldWrap = document.getElementById("hud-gold");
      if (elGoldWrap) {
        if (multi) {
          const totalGold = bots.reduce((sum, item) => sum + (item.wallet || 0), 0);
          const breakdown = bots.map((item) => `${item.name?.trim() || "居民"}：${item.wallet} G`).join("｜");
          elGoldWrap.title = `${breakdown}（合计 ${totalGold} G）`;
        } else {
          elGoldWrap.title = `${botLabel}的随身资金`;
        }
      }
      // 人设留白友好：有名字显示名字，否则显示默认标签
      elBotName.textContent = bot.name?.trim() || "农场居民";
      const exploring=expeditionStatus(bot.id);
      const locTag = exploring ? exploring.place : isInteriorMapId(bot.map)
        ? `🚪 ${formatMapLabel(bot.map)}`
        : bot.housing === "cottage"
          ? "🏡 独居小屋"
          : "🏠 农场农舍";
      elBotHousing.innerHTML = `<img class="ui-ico ui-ico-xs" src="/assets/ui/housing.png" alt="" /><span>${escapeHtml(locTag.replace(/^[^\u4e00-\u9fa5]+/, "").trim() || locTag)}</span>`;
      if (!(thinking && thinkingBots.includes(bot.id))) {
        elBotActivity.textContent = exploring?.activity || bot.activity || "空闲漫步";
      }
      elBarEnergy.style.width = `${Math.max(0, Math.min(100, bot.energy))}%`;
      elBarHunger.style.width = `${Math.max(0, Math.min(100, bot.hunger))}%`;
      elBarHp.style.width = `${Math.max(0, Math.min(100, bot.hp))}%`;

      // 若用户未手动固定其他地图，且当前关注的居民跨图（含进出室内），平滑跟随切换视图
      if (lastTrackedBotId === bot.id && lastTrackedBotMap !== bot.map) {
        const prevView = mapIdToViewMode(lastTrackedBotMap);
        const nextView = mapIdToViewMode(bot.map);
        if (
          !pinnedViewByUser &&
          !elCharDrawer.classList.contains("open") &&
          renderer.getViewMode() === prevView &&
          nextView !== prevView
        ) {
          switchViewMode(nextView, true, { fromAutoFollow: true });
        }
      }
      lastTrackedBotId = bot.id;
      lastTrackedBotMap = bot.map;
    }

    renderBotTabContent(s, bot);
    renderCommunityHud(s);
    const receiptKey = JSON.stringify(s.townLife?.goldReceipts ?? []);
    if (receiptKey !== lastReceiptKey) {
      lastReceiptKey = receiptKey;
      renderChatMessages(false);
    }
    if (bot) {
      const chatScope = desiredChatScope(bot.id) ?? "__default__";
      if (chatLoadedBotId !== chatScope && chatLoadingBotId !== chatScope) {
        void loadChatHistory(desiredChatScope(bot.id));
      }
      const traceScope = desiredTraceScope(bot.id) ?? "__default__";
      if (traceLoadedBotId !== traceScope && traceLoadingBotId !== traceScope) {
        void loadTraceHistory(desiredTraceScope(bot.id));
      }
      updateChatHeaderAndStatus();
    }
  }

  const dreamIcons = ["新芽","荆棘","疾风","雷鸣","繁花","星辉","新芽·含露","荆棘·木甲","疾风·轻羽","雷鸣·引雷","繁花·花环","星辉·聚光","梦露","昨日的倒影","逆生树枝","空白地图","松针茶"];
  function dreamMarkup(value:string, compact=false){
    return escapeHtml(value).replace(/新芽·含露|荆棘·木甲|疾风·轻羽|雷鸣·引雷|繁花·花环|星辉·聚光|新芽|荆棘|疾风|雷鸣|繁花|星辉|梦露|昨日的倒影|逆生树枝|空白地图|松针茶/g,
      name=>'<span style="display:inline-block;white-space:nowrap"><img width="22" height="22" style="vertical-align:middle" src="/assets/ui/dream_'+dreamIcons.indexOf(name)+'.png" title="'+name+'" alt="'+(compact?name:"")+'">'+(compact?"":name)+'</span>');
  }
  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // ---------- 顶部与底部交互按钮 ----------
  const VIEW_LABELS: Record<OutdoorViewMode, string> = {
    farm: "农场",
    north_annex: "北方新田",
    town: "城镇",
    beach: "海滩",
    lake: "湖区",
    forest: "森林",
    mountain: "山区",
  };

  const seenMineKeys = new Map<string, string>();
  let seenMineSlot = "";
  let mineNotifyPending: { botId: string; botName: string; report: ApiMineCombatReport; appearance: unknown; live?: boolean } | null = null;
  let liveMineBotId: string | null = null;
  function expeditionStatus(id:string){
    const dream=latestState?.dreamRooms?.find(r=>r.people.some(p=>p.id===id));
    const room=dream??latestState?.mineRooms?.find(r=>r.people.some(p=>p.id===id));
    const person=room?.people.find(p=>p.id===id);
    if(!room||!person)return;
    const moving=person.journey?.landing;
    return {place:(dream?"世界树":"矿洞")+" · "+room.name,
      activity:person.preview?"正在决策":moving?"行进中":dream?"梦境探索":person.label||"井下探索"};
  }
  let watchMine:{bot?:string;site?:string}|undefined;
  const panels=document.createElement("button");
  panels.type="button";
  panels.id="expedition-panels";
  panels.className="hud-btn";
  function setPanels(open:boolean){
    document.body.classList.toggle("expedition-panels-open",open);
    panels.setAttribute("aria-expanded",String(open));
    panels.textContent=open?"收起面板":"展开面板";
  }
  panels.onclick=()=>setPanels(!document.body.classList.contains("expedition-panels-open"));
  document.getElementById("btn-speed-toggle")?.after(panels);
  setPanels(false);
  let watchedReports=new Map<string,number>();
  let dreamSeq:number|undefined;
  let withdrawing=0;
  const atlas=document.createElement("details");
  let freeViewing=false;
  atlas.style.cssText="position:fixed;right:12px;top:76px;z-index:120;max-width:min(320px,90vw);max-height:40vh;overflow:auto;padding:9px;background:#192b32f5;color:#fff3ce;border:1px solid #bda273;border-radius:6px;font-size:14px;pointer-events:auto";
  atlas.hidden=true;
  const compactAtlas=matchMedia("(max-width: 760px), (max-height: 520px)");
  atlas.open=!compactAtlas.matches;
  compactAtlas.addEventListener("change",()=>{atlas.open=!compactAtlas.matches;});
  document.body.append(atlas);
  const insight=document.createElement("details");
  insight.className="mine-insight";
  insight.hidden=true;
  const heading=document.createElement("summary");
  const facts=document.createElement("div");
  let decisionPhase="";
  insight.append(heading,facts);
  document.body.append(insight);
  insight.open=!compactAtlas.matches;
  let decisionStart=0;
  let journeyTimer:number|undefined;
  let dreamReplay=false;
  function liftTransition(destination:string){
    const direction=destination==="station"?1:-1;
    renderer.mineScene.resumeCamera();
    renderer.cameraCtrl.resetView();
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
      renderer.renderer.domElement.animate([
        {transform:"translateY("+direction*12+"%)",filter:"brightness(.08)"},
        {transform:"translateY(0)",filter:"brightness(1)"}
      ],{duration:850,easing:"ease-out"});
  }
  let scheduledStep:(()=>void)|undefined;
  let dueAt=0;
  function scheduleJourney(step:()=>void,ms:number){
    scheduledStep=step;
    dueAt=performance.now()+ms/mineSpeedMul;
    journeyTimer=window.setTimeout(step,ms/mineSpeedMul);
  }
  let journeyClock:{at:number;duration:number;start:number;end:number}|undefined;
  const vitals=document.createElement("div");
  vitals.className="encounter-vitals";
  elMineHudStep?.parentElement?.after(vitals);
  let showContact:(()=>void)|undefined;
  function watchFight(state:ApiState,members:{botId:string;hpBefore:number;totalHpLost:number}[],rounds=0){
    const seconds=renderer.mineScene.paceLiveEncounter(rounds);
    if(!seconds)return;
    const changes=members.map(m=>{
      const row=document.createElement("div"),label=document.createElement("span");
      const track=document.createElement("span"),fill=document.createElement("i"),value=document.createElement("b");
      label.textContent=state.bots.find(b=>b.id===m.botId)?.name??m.botId;
      track.append(fill);
      const hp=Math.max(0,m.hpBefore-m.totalHpLost);
      const paint=(n:number)=>{fill.style.width=Math.min(100,n)+"%";value.textContent=n+" HP";};
      paint(m.hpBefore);
      row.append(label,track,value);
      return {row,hit:()=>{
        paint(hp);
        value.textContent+=m.totalHpLost?"  −"+m.totalHpLost:"  无伤";
        row.classList.toggle("hurt",m.totalHpLost>0);
      }};
    });
    vitals.replaceChildren(...changes.map(c=>c.row));
    showContact=()=>changes.forEach(c=>c.hit());
    return seconds;
  }
  function stopWatching(){
    vitals.replaceChildren();
    showContact=undefined;
    renderer.mineScene.setSpeedMul(1);
    dreamReplay=false;
    renderer.mineScene.resumeCamera();
    renderer.cameraCtrl.expeditionBounds=undefined;
    scheduledStep=undefined;
    if(freeViewing)renderer.cameraCtrl.resetView();
    freeViewing=false;
    journeyClock=undefined;
    insight.hidden=true;
    clearTimeout(journeyTimer);
    journeyTimer=undefined;
    clearTimeout(withdrawing);
    withdrawing=0;
    watchedReports.clear();
    dreamSeq=undefined;
    watchMine=undefined;
    document.body.classList.remove("watching-expedition","live-expedition","dream-clash");
    setPanels(false);
    atlas.hidden=true;
    for(const el of [elBtnMineReplay,elBtnMineSpeed,elMineHudProgress?.parentElement,elMineHudHpText?.parentElement])if(el)el.style.display="";
  }
  function syncMineRoom(state:ApiState){
    if(!watchMine)return;
    document.body.classList.add("watching-expedition","live-expedition");
    if(withdrawing)return;
    insight.hidden=true;
    const dreaming=watchMine.site?.startsWith("dream:")??state.dreamRooms?.some(r=>r.people.some(p=>p.id===watchMine?.bot));
    const rooms=(dreaming?state.dreamRooms:state.mineRooms)??[];
    if(dreaming){
      const battles=state.dreamBattles??[];
      const cue=battles.find(b=>dreamSeq!==undefined&&b.seq>dreamSeq&&
        (watchMine?.bot?b.members.some(m=>m.botId===watchMine?.bot):b.site===watchMine?.site));
      dreamSeq=cue?.seq??battles.at(-1)?.seq??0;
      if(cue){
        const current=rooms.find(r=>r.site===cue.site);
        const people=cue.members.map(m=>({id:m.botId,weapon:m.weapon,hp:m.hpBefore,label:"",choice:"",leaving:false}));
        const spectators=current?.people.filter(p=>!people.some(m=>m.id===p.id))??[];
        const currentField=current?.field??state.bots.flatMap(b=>b.dreamRoute?.at(-1)?.travel?.rooms??[]).find(r=>r.field.room.id===cue.site)?.field;
        if(currentField){
          const battleRoom={...current,field:currentField,site:cue.site,name:cue.name,act:cue.act,zone:"dream" as const,
            links:current?.links??[],stage:0 as const,unknown:0,remaining:0,capacity:0,trapped:false,cleared:cue.won,people:[...people,...spectators]};
          renderer.mineScene.observeDistrict(battleRoom,[...rooms.filter(r=>r.site!==cue.site).map(r=>({...r,people:r.people.filter(p=>!people.some(m=>m.id===p.id))})),battleRoom],state.bots,watchMine.bot);
        }else renderer.mineScene.observe({site:cue.site,name:cue.name,act:cue.act,zone:"dream",links:[],
          stage:0,unknown:0,remaining:0,capacity:0,trapped:false,cleared:cue.won,people:[...people,...spectators]},state.bots,watchMine.bot);
        renderer.mineScene.surround(cue.enemy,cue.members,cue.won);
        const duration=watchFight(state,cue.members)??5.1;
        watchMine.site=cue.site;
        const others=rooms.flatMap(r=>r.people).filter(p=>p.id!==watchMine?.bot);
        const wasOpen=atlas.open;
        delete atlas.dataset.content;
        atlas.open=false;
        atlas.hidden=!others.length;
        atlas.innerHTML='<summary style="cursor:pointer">切换跟随</summary>'+others.map(p=>{
          const label=state.bots.find(b=>b.id===p.id)?.name??p.id;
          return '<button class="hud-btn" data-follow="'+escapeHtml(p.id)+'">跟随 '+escapeHtml(label)+'</button>';
        }).join("");
        document.body.classList.add("dream-clash");
        const enemyName=cue.enemyName??"未知生物";
        const fighter=(id:string)=>state.bots.find(b=>b.id===id)?.name??id;
        if(elMineHudTitle)elMineHudTitle.textContent=cue.name+" · 遭遇"+enemyName;
        if(elMineHudZone)elMineHudZone.textContent="交战中";
        if(elMineHudStep)elMineHudStep.textContent=people.map(m=>fighter(m.id)+" · "+m.weapon).join("　");
        if(elMineHudDetail)elMineHudDetail.textContent="";
        withdrawing=window.setTimeout(()=>{
          withdrawing=0;
          document.body.classList.remove("dream-clash");
          atlas.open=wasOpen;
          showToast((cue.won?"击败":"未能击败")+enemyName+"　"+cue.members.map(m=>
            fighter(m.botId)+(m.fainted?" 倒下":m.totalHpLost?" −"+m.totalHpLost+" HP":" 无伤")).join(" · "));
          if(latestState&&watchMine)syncMineRoom(latestState);
        },duration*1000+100);
        return;
      }
    }
    const room=rooms.find(r=>watchMine?.bot?r.people.some(x=>x.id===watchMine?.bot):r.site===watchMine?.site);
    const fresh=dreaming?undefined:state.bots.find(b=>{
      const mp=b.minePlayback;
      return mp?.floor===0&&mp.encounters.length&&watchedReports.has(b.id)&&watchedReports.get(b.id)!==mp.time&&
        (watchMine?.bot?b.id===watchMine.bot:room?.name===mp.floorName);
    });
    const cues=dreaming?[]:state.bots.filter(b=>b.minePlayback&&watchedReports.has(b.id)&&watchedReports.get(b.id)!==b.minePlayback.time&&room?.people.some(p=>p.id===b.id));
    watchedReports=new Map(state.bots.map(b=>[b.id,b.minePlayback?.time??-1]));
    if(!room&&fresh?.minePlayback&&watchMine.bot){
      const report=fresh.minePlayback;
      const site=report.lake?.site??report.thermal?.site??report.passage?.site??report.shallowScene?.kind??(report.ford?"ford":undefined);
      const stage=rooms.find(r=>r.site===site);
      if(stage){
        const party=report.partyMembers??[{botId:fresh.id,weapon:report.weapon,hpBefore:report.hpBefore,totalHpLost:report.totalHpLost,fainted:true}];
        const ghosts=party.filter(m=>!stage.people.some(p=>p.id===m.botId)).map(m=>({id:m.botId,weapon:m.weapon,hp:m.hpBefore,choice:"",label:"",leaving:false}));
        const battleRoom={...stage,people:[...ghosts,...stage.people]};
        if(stage.field)renderer.mineScene.observeDistrict(battleRoom,rooms.map(r=>r===stage?battleRoom:r),state.bots,fresh.id);
        else renderer.mineScene.observe(battleRoom,state.bots,fresh.id);
        const enemy=report.encounters[0]!.id;
        if(report.partyMembers||report.encounters[0]!.isBoss||report.leviathan)renderer.mineScene.surround(enemy,party,report.victory);
        else renderer.mineScene.incident(fresh.id,enemy,"lose",undefined,report.totalHpLost);
        const duration=watchFight(state,party,report.encounters[0]?.rounds)??5.1;
        if(elMineHudDetail)elMineHudDetail.textContent=report.summary;
        if(elMineHudTitle)elMineHudTitle.textContent=report.floorName+" · 负伤撤离";
        withdrawing=window.setTimeout(()=>{stopWatching();switchViewMode(lastNonMineView||"farm")},duration*1000+100);
        return;
      }
    }
    if(!room){
      const home=state.bots.find(b=>b.id===watchMine?.bot)?.minePlayback?.route?.at(-1);
      if(home?.action==="exit"&&watchMine.site&&!dreaming){
        if(elMineHudTitle)elMineHudTitle.textContent="已返回矿口";
        if(elMineHudStep)elMineHudStep.textContent=formatClock(home.time)+" · 本趟结束";
        if(elMineHudDetail)elMineHudDetail.textContent=home.detail;
        withdrawing=window.setTimeout(()=>{stopWatching();switchViewMode(lastNonMineView||"farm")},4500);
        return;
      }
      stopWatching();
      switchViewMode(lastNonMineView||"farm");
      return;
    }
    if(watchMine.site&&watchMine.site!==room.site){
      const canvas=renderer.renderer.domElement;
      if(dreaming&&watchMine.bot&&watchMine.site.endsWith(":古鹿圣坛")&&room.name==="初晴台"){
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches)canvas.animate([
          {clipPath:"circle(5% at 50% 24%)",filter:"brightness(1.65) saturate(.5)"},
          {clipPath:"circle(43% at 50% 32%)",filter:"brightness(1.12)",offset:.55},
          {clipPath:"circle(115% at 50% 40%)",filter:"brightness(1)"}
        ],{duration:850,easing:"ease-in-out"});
      }else if(!dreaming&&rooms.find(r=>r.site===watchMine?.site)?.zone!==room.zone)liftTransition(room.site);
      else if(!dreaming&&!room.field)canvas.animate([{filter:"brightness(.22)"},{filter:"brightness(1)"}],{duration:430});
    }
    watchMine.site=room.site;
    const absent=fresh?.minePlayback?.partyMembers?.filter(m=>m.fainted&&!room.people.some(p=>p.id===m.botId))??[];
    const staged=absent.length?{...room,people:[...room.people,...absent.map(m=>({id:m.botId,weapon:m.weapon,hp:m.hpBefore,choice:"",label:"",leaving:false}))]}:room;
    const preview=(room.people.find(p=>p.id===watchMine?.bot)??room.people[0])?.preview;
    if(preview){
      insight.hidden=false;
      const info=preview as typeof preview & {phase?:string;summary?:string};
      decisionPhase=info.phase??"正在决策";
      if(decisionStart!==preview.started){
        decisionStart=preview.started;
        facts.replaceChildren(...preview.lines.map(line=>{
          const row=document.createElement("div");
          row.textContent=line;
          return row;
        }));
        facts.scrollTop=0;
      }
      if(info.summary){
        let note=facts.querySelector<HTMLElement>("[data-summary]");
        if(!note){note=document.createElement("div");note.dataset.summary="";facts.prepend(note);}
        note.textContent="决策摘要 · "+info.summary;
      }else facts.querySelector("[data-summary]")?.remove();
    }
    const gallery=rooms.filter(r=>r.layout);
    if(room.field)renderer.mineScene.observeDistrict(staged,rooms.map(r=>r===room?staged:r),state.bots,watchMine.bot);
    else renderer.mineScene.observe(room.layout&&!absent.length?{...room,
      counts:["fork","copper"].map(site=>gallery.find(r=>r.site===site)?.remaining??-1),
      deposits:["fork","copper"].map(site=>gallery.find(r=>r.site===site)?.nodes??[]),
      people:gallery.flatMap(r=>r.people)
    }:staged,state.bots,watchMine.bot);
    for(const b of cues){
      const report=b.minePlayback!;
      if(report.hazard)renderer.mineScene.hazard(b.id,report.hazard);
      if(report.leviathan&&!report.encounters.length)renderer.mineScene.dragon(false);
    }
    if(fresh?.minePlayback){
      const mp=fresh.minePlayback;
      const helper=fresh.mineRescue?.time===mp.time?fresh.mineRescue.helper:undefined;
      const enemy=mp.encounters[0]!;
      if(mp.partyMembers||enemy.isBoss||mp.leviathan){
        renderer.mineScene.surround(enemy.id,mp.partyMembers??[{botId:fresh.id,totalHpLost:mp.totalHpLost}],mp.victory);
        if(absent.length&&!room.field)renderer.mineScene.observe(room,state.bots,watchMine.bot);
      }else if(room.people.some(p=>p.id===fresh.id))renderer.mineScene.incident(fresh.id,enemy.id,mp.victory?"win":helper?"save":"revive",helper,mp.totalHpLost);
      watchFight(state,mp.partyMembers??[{botId:fresh.id,hpBefore:mp.hpBefore,totalHpLost:mp.totalHpLost}],enemy.rounds);
    }
    const name=(id:string)=>escapeHtml(state.bots.find(b=>b.id===id)?.name??id);
    const positions:Record<string,number[]>={station:[34,24],fork:[125,24],copper:[222,24],camp:[222,73],bend:[222,122],ford:[125,73],west:[125,122],nest:[34,122],pool:[34,173],cart:[125,173],moss:[222,173],post:[34,220],wind:[125,220]};
    const zone=dreaming?(room.act==="树冠"?"云冠浮岛":"年轮之梦"):room.zone==="blue"?"幽蓝矿渊区":room.zone==="vent"?"海底热泉区":"浅岩铜脉区";
    const visible=rooms.filter(r=>r.zone===room.zone);
    if(room.zone)visible.forEach((r,i)=>{
      const row=Math.floor(i/3);
      const col=dreaming&&row%2?2-i%3:i%3;
      positions[r.site]=[42+88*col,24+54*row];
    });
    const coords=visible.flatMap(r=>r.field?[r.field.room]:[]);
    if(coords.length===visible.length){
      const left=Math.min(...coords.map(c=>c.x)),top=Math.min(...coords.map(c=>c.z));
      for(const c of coords)positions[c.id]=[40+Math.round((c.x-left)*4),24+Math.round((c.z-top)*3.7)];
    }
    const links=visible.flatMap(r=>r.links.filter(k=>k<r.site&&visible.some(v=>v.site===k)).map(k=>{
      const [x,y]=positions[r.site]!,[a,b]=positions[k]!;
      return '<line x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" '+(r.shortcut===k?'stroke="#ffcf70" stroke-dasharray="5 3"':'stroke="#a8b7a3"')+' stroke-width="2"/>';
    })).join("");
    const nodes=visible.map(r=>{
      const [x,y]=positions[r.site]!;
      return '<g data-site="'+r.site+'" style="cursor:pointer"><rect x="'+(x!-34)+'" y="'+(y!-15)+'" width="68" height="30" rx="4" fill="'+(r===room?"#8a4929":"#29494b")+'" stroke="'+(r.people.length?"#ffce76":"#70978f")+'"/><text x="'+x+'" y="'+(y!+4)+'" fill="white" text-anchor="middle" font-size="12">'+escapeHtml(r.name)+'</text><text x="'+x+'" y="'+(y!+27)+'" fill="#ffe292" font-size="11" text-anchor="middle">'+(r.sack?"矿袋 ":r.trapped?"受困 ":r.site==="ford"&&r.stage===2?"通桥 ":"")+r.people.map(p=>name(p.id)).join("·")+(r.unknown?" ?":"")+'</text></g>';
    }).join("");
    const html='<summary style="cursor:pointer">'+zone+' · '+escapeHtml(room.name)+(watchMine.bot?" · 跟随 "+name(watchMine.bot):" · 定点")+'</summary><svg width="264" viewBox="-2 0 264 '+(Math.max(...visible.map(r=>positions[r.site]![1]!))+32)+'" style="display:block;max-width:100%">'+links+nodes+'</svg>'+(visible.some(r=>r.shortcut)?'<div>金色虚线 · 共享近路</div>':'')+visible.map(r=>r.surveyNote?'<div>'+escapeHtml(r.surveyNote)+'</div>':'').join('')+rooms.flatMap(r=>r.people.map(p=>'<button class="hud-btn" data-follow="'+escapeHtml(p.id)+'">跟随 '+name(p.id)+'</button>')).join("");
    const width=Math.max(264,...visible.map(r=>positions[r.site]![0]!+40));
    const overview=html.replace('width="264" viewBox="-2 0 264 ', 'width="'+width+'" viewBox="-2 0 '+width+' ')
      .replace('display:block;max-width:100%','display:block;max-width:none')
      .replace('<svg ', '<div style="overflow:auto;max-height:26dvh"><svg ').replace('</svg>','</svg></div>');
    const content=freeViewing?overview.replace(/ · 跟随 [^<]+<\/summary>/," · 自由观察</summary>"):overview;
    if(atlas.dataset.content!==content){atlas.innerHTML=content;atlas.dataset.content=content;}
    atlas.hidden=false;
    for(const el of [elBtnMineReplay,elBtnMineSpeed,elMineHudProgress?.parentElement,elMineHudHpText?.parentElement,elMineDemoZones])if(el)el.style.display="none";
    if(elMineHudTitle)elMineHudTitle.textContent=zone+" · "+room.name;
    if(elMineHudZone)elMineHudZone.textContent="实时围观";
    if(elMineHudStep)elMineHudStep.textContent=room.people.map(p=>(state.bots.find(b=>b.id===p.id)?.name??p.id)+" "+p.hp+" HP").join(" · ")||"无人";
    if(elMineHudDetail){
      if(dreaming)elMineHudDetail.innerHTML=room.people.map(p=>{
        const [resident, ...rest]=p.label.split(" · ");
        if(!rest.length)return escapeHtml(resident??"");
        return (room.people.length>1?name(p.id)+"　":"")+dreamMarkup(rest.join("  ").replaceAll("、",""),true);
      }).join("<br>");
      else {
        const person=room.people.find(p=>p.id===watchMine?.bot);
        const route=state.bots.find(b=>b.id===person?.id)?.minePlayback?.route;
        const last=route?.at(-1);
        const previous=route?.findLast(step=>step.site!==room.site);
        if(person && elMineHudStep)elMineHudStep.textContent=name(person.id)+" · "+person.label+" · "+person.hp+" HP";
        if(person && elMineHudTitle)elMineHudTitle.textContent=(previous?previous.name+" → ":"")+room.name;
        if(person?.journey?.lift&&elMineHudTitle){
          const dest=person.journey.lift;
          elMineHudTitle.textContent=room.name+" → "+(dest==="blue"?"幽蓝矿渊":dest==="vent"?"海底热泉":"浅岩铜脉")+" · 升降梯换乘";
        }
        elMineHudDetail.textContent=person && last ? formatClock(last.time)+" "+last.detail+
          (room.capacity?" · 余矿 "+room.remaining:""):room.people.map(p=>p.label).join(" · ");
      }
    }
    const walker=room.people.find(p=>p.id===watchMine?.bot);
    const dest=walker?.journey?.landing?.room.id;
    if(dest&&walker&&dest!==room.site&&!walker.journey?.lift){
      const target=rooms.find(r=>r.site===dest)?.name??(dreaming?dest.split(":").at(-1):undefined);
      if(elMineHudTitle)elMineHudTitle.textContent=room.name+" → "+(target||"未探索区域");
      if(elMineHudZone)elMineHudZone.textContent="行进中";
      if(!dreaming&&elMineHudStep)elMineHudStep.textContent=(state.bots.find(b=>b.id===walker.id)?.name??walker.id)+" · "+walker.hp+" HP";
      if(!dreaming&&elMineHudDetail)elMineHudDetail.textContent=walker.label==="待命"?"":walker.label;
    }else if(preview&&elMineHudZone)elMineHudZone.textContent=decisionPhase;
  }
  atlas.onclick=e=>{
    const t=(e.target as Element).closest<HTMLElement>("[data-site],[data-follow]");
    if(!t||!latestState)return;
    stopWatching();
    watchMine=t.dataset.site?{site:t.dataset.site}:{bot:t.dataset.follow};
    syncMineRoom(latestState);
    if(compactAtlas.matches)atlas.open=false;
  };
  let lastNonMineView: Exclude<ViewMode, "mine"> = "farm";
  let mineSpeedMul: 1 | 2 = 1;

  function replayJourney(bot:ApiBot,index:number,dream=false){
    const route=dream?bot.dreamRoute!:bot.minePlayback!.route!;
    const cur=renderer.getViewMode();
    if(cur!=="mine")lastNonMineView=cur;
    stopWatching();
    closeBotDetailModal();
    liveMineBotId=null;
    renderer.mineScene.setLiveMode(false);
    dreamReplay=dream;
    renderer.mineScene.setSpeedMul(mineSpeedMul);
    document.body.classList.add("watching-expedition");
    switchViewMode("mine");
    for(const el of [elBtnMineReplay,elMineHudHpText?.parentElement,elMineDemoZones])if(el)el.style.display="none";
    if(elBtnMineSpeed){elBtnMineSpeed.style.display="";elBtnMineSpeed.textContent=mineSpeedMul+"× 速度";}
    function play(){
      const step=route[index];
      if(step&&!step.travel&&!step.gallery){index++;scheduleJourney(play,0);return;}
      if(!step){
        stopWatching();
        switchViewMode(lastNonMineView);
        showJourney(bot,dream);
        return;
      }
      const prev=route[index-1],next=route[index+1];
      const record=step.travel?undefined:step.gallery;
      const motion=step.travel??record;
      const duration=step.enemy?5200:step.action==="dig"?3600:2700;
      journeyClock=motion?{at:performance.now(),duration:duration/mineSpeedMul,start:motion.track.start,end:motion.track.end}:undefined;
      const room:import("./modules/mine/scene.ts").MineRoom={
        site:step.site,name:step.name,zone:dream?"dream":step.zone,act:step.travel?.rooms.at(-1)?.field.act,stage:step.stage,capacity:step.capacity,
        remaining:step.before,links:prev?[prev.site]:[],unknown:0,cleared:false,trapped:false,
        people:[{id:bot.id,hp:step.hp,label:step.detail,choice:step.action,leaving:step.action==="exit",
          arrival:step.arrival,weapon:bot.minePlayback?.weapon}]
      };
      if(record){
        room.layout=record.layout;
        room.people[0]!.track=record.track;
        room.deposits=record.before;
        room.counts=record.before.map(row=>row.reduce((a,b)=>a+b,0));
      }
      const present=(done:boolean)=>{
        const travel=step.travel;
        if(!travel){
          renderer.mineScene.observe({...room,remaining:done?step.remaining:step.before},[bot],bot.id);
          return;
        }
        const focusSite=travel.arrival&&!done?travel.rooms[0]!.field.room.id:step.site;
        const rooms=travel.rooms.map(({field,nodes,state})=>{
          const site=field.room.id;
          const journey=done?travel.arrival??{from:travel.track.to,to:travel.track.to,start:step.time,end:step.time,via:[],work:false}:travel.track;
          const status=done&&site===step.site?travel.settled??state:state;
          return {...room,...status,zone:status?status.zone:room.zone,site,field,act:field.act,nodes:done&&site===step.site?travel.after:nodes,
            people:site===focusSite?[{...room.people[0]!,journey}]:[]};
        });
        if(done&&travel.arrival)liftTransition(step.site);
        renderer.mineScene.observeDistrict(rooms.find(r=>r.site===focusSite)!,rooms,[bot],bot.id);
      };
      present(false);
      const fight=()=>{
        if(step.enemy)renderer.mineScene.incident(bot.id,step.enemy,step.won?"win":"lose");
      };
      if(!step.travel)fight();
      if(elMineHudZone)elMineHudZone.textContent=bot.name+" · 探险回顾";
      if(elMineHudTitle)elMineHudTitle.textContent=step.name;
      if(elMineHudStep)elMineHudStep.textContent=formatClock(step.time)+" · "+(index+1)+" / "+route.length;
      if(elMineHudDetail)elMineHudDetail.textContent=step.travel?.arrival?"升降梯换乘 · 前往"+step.name:step.action==="dig"?"正在开采":prev&&prev.site!==step.site?prev.name+" → "+step.name:"探索中";
      if(elMineHudProgress)elMineHudProgress.style.width=(index+1)/route.length*100+"%";
      scheduleJourney(()=>{
        const actor=room.people[0]!;
        actor.choice="";
        if(record){
          room.deposits=record.after;
          room.counts=record.after.map(row=>row.reduce((a,b)=>a+b,0));
          actor.track={...record.track,from:record.track.to,work:false};
        }
        present(true);
        if(step.travel)fight();
        index++;
        const result=()=>{
          if(elMineHudDetail)elMineHudDetail.textContent=step.detail;
          scheduleJourney(play,1400);
        };
        if(step.enemy&&step.travel)scheduleJourney(result,5200);
        else result();
      },duration);
    }
    play();
  }

  function showJourney(bot:ApiBot,dream=false){
    const report=bot.minePlayback!;
    const log=document.createElement("dialog");
    log.className="mine-journal";
    const route=dream?bot.dreamRoute??[]:report.route??[];
    if(!route.length&&!report)return;
    log.innerHTML='<header><strong>'+escapeHtml(bot.name)+' · 探险记录</strong><form method="dialog"><button aria-label="关闭">×</button></form></header>';
    const list=document.createElement("ol");
    let previous="";
    for(const step of route.length?route:[{day:report.day,time:report.time,name:report.floorName,detail:report.summary}]){
      const row=document.createElement("li");
      const clock=document.createElement("time");
      clock.textContent=formatClock(step.time);
      const body=document.createElement("div");
      if(previous!==step.name){
        const title=document.createElement("strong");
        title.textContent="第"+step.day+"天 · "+step.name;
        body.append(title);
      }
      previous=step.name;
      body.append(step.detail);
      const segment=route[list.childElementCount];
      if(segment?.travel||segment?.gallery){
        const start=list.childElementCount;
        const button=document.createElement("button");
        button.textContent="▶";
        button.title=start?"从这里回顾":"回顾整趟探险";
        button.setAttribute("aria-label",button.title);
        button.onclick=()=>{log.close();replayJourney(bot,start,dream);};
        body.prepend(button);
      }
      row.append(clock,body);
      list.append(row);
    }
    log.append(list);
    log.onclose=()=>log.remove();
    document.body.append(log);
    log.showModal();
  }

  function openMinePlaybackForBot(targetBot?: ApiBot, forceDemoZone?: MineZoneKey, live = false): void {
    if(targetBot?.minePlayback?.floor===0&&!forceDemoZone&&!live){
      showJourney(targetBot);
      return;
    }
    stopWatching();
    const cur = renderer.getViewMode();
    if (cur !== "mine") {
      lastNonMineView = cur;
    }
    const bot = targetBot ?? getActiveBot(latestState ?? undefined);
    const liveData = live && !forceDemoZone ? bot?.liveMine : undefined;
    const hasRealReport = Boolean(!forceDemoZone && (liveData?.report || bot?.minePlayback));
    const zoneKey: MineZoneKey = forceDemoZone ?? "shallow";
    const report = liveData?.report ?? (hasRealReport ? bot!.minePlayback! : DEMO_MINE_REPORTS[zoneKey]);
    const appearance = bot?.appearance ?? renderer.characters.getAppearance(bot?.id);
    const partyAppearances: Record<string, unknown> = {};
    for (const b of latestState?.bots ?? []) {
      const app = b.appearance ?? renderer.characters.getAppearance(b.id);
      if (app) partyAppearances[b.id] = app;
    }
    liveMineBotId = liveData && bot ? bot.id : null;
    renderer.mineScene.setSpeedMul(mineSpeedMul);
    renderer.mineScene.loadReport(report, appearance, {
      isDemo: !hasRealReport,
      demoZone: hasRealReport ? undefined : zoneKey,
      partyAppearances,
      live: Boolean(liveData),
    });
    if (liveData) {
      const nowMin = smoothTime ?? latestState?.time ?? liveData.startedAt;
      const p01 = (nowMin - liveData.startedAt) / Math.max(1, liveData.until - liveData.startedAt);
      renderer.mineScene.syncLiveProgress(p01, Boolean(latestState?.running));
    }
    if (elMineNotifyPill) elMineNotifyPill.style.display = "none";
    mineNotifyPending = null;
    switchViewMode("mine");
  }

  function updateMinePlaybackHud(): void {
    if (!elMinePlaybackHud) return;
    const isMine = renderer.getViewMode() === "mine";
    elMinePlaybackHud.style.display = isMine ? "flex" : "none";
    if(journeyTimer!==undefined){
      if(!isMine)stopWatching();
      return;
    }
    if(watchMine&&isMine)return;
    if(watchMine&&!isMine)stopWatching();
    if (!isMine) return;
    const st = renderer.mineScene.getHudState();
    if (!st.report) return;
    const isWt = isWorldTreeZone(st.demoZone);
    if (elMineHudTitle) {
      const icon = isWt ? "🌳" : "⛏";
      const partyTag = st.partyStatus && st.partyStatus.length > 1 ? ` · 结伴 ${st.partyStatus.length} 人` : "";
      const tag = st.isDemo ? (isWt ? " · 年轮之梦场景预览" : " · 三区演示") : partyTag;
      elMineHudTitle.textContent = `${icon} ${st.report.floor===0?st.report.zone:"第 "+st.report.floor+" 层"} · ${st.report.floorName}${tag}`;
    }
    if (elMineHudZone) {
      elMineHudZone.textContent = st.report.zone;
    }
    if (elMineHudHpFill) {
      const pct = Math.max(0, Math.min(100, (st.currentHp / Math.max(1, st.maxHp)) * 100));
      elMineHudHpFill.style.width = `${pct}%`;
    }
    if (elMineHudHpText) {
      elMineHudHpText.textContent = st.partyStatus && st.partyStatus.length > 1
        ? st.partyStatus.map((m) => `${m.name} ${m.downed ? "倒下" : `${m.hp}HP`}`).join(" · ")
        : `${st.currentHp}/${st.maxHp}`;
    }
    if (elMineHudStep) {
      elMineHudStep.textContent = `[${st.stepIndex}/${st.totalSteps}] ${st.stepLabel}`;
    }
    if (elMineHudDetail) {
      elMineHudDetail.textContent = st.stepDetail;
    }
    if (elMineHudProgress) {
      const pct = st.totalSteps > 0 ? Math.min(100, (st.stepIndex / st.totalSteps) * 100) : 0;
      elMineHudProgress.style.width = `${pct}%`;
    }
    if (elMineDemoZones) {
      elMineDemoZones.style.display = st.isDemo ? "flex" : "none";
      const targetGroup = isWt ? "wt" : "mine";
      elMineDemoZones.querySelectorAll<HTMLButtonElement>("[data-mine-demo-zone]").forEach((btn) => {
        const grp = btn.dataset.mineDemoGroup ?? "mine";
        btn.style.display = grp === targetGroup ? "" : "none";
        btn.classList.toggle("active", btn.dataset.mineDemoZone === st.demoZone);
      });
    }
    if (elBtnMineView) {
      elBtnMineView.classList.toggle("active", isMine && !isWt);
    }
    if (elBtnWorldTreeView) {
      elBtnWorldTreeView.classList.toggle("active", isMine && isWt);
    }
    if (elBtnMineSpeed) {
      elBtnMineSpeed.textContent = `${st.speedMul}× 速度`;
    }
  }

  function updateInteriorHud(mode: ViewMode): void {
    const indoor = isInteriorMapId(mode);
    const isMine = mode === "mine";
    const bp = indoor ? (interiorBlueprints.get(mode) ?? renderer.getInteriorBlueprint(mode)) : undefined;
    if (elBtnExitInterior) {
      elBtnExitInterior.style.display = indoor ? "" : "none";
      const exitLabel = bp?.parentInterior
        ? `返回${getInteriorDisplayName(bp.parentInterior)}`
        : "走出室内";
      elBtnExitInterior.innerHTML = `<img class="ui-ico ui-ico-sm" src="/assets/ui/exit_door.png" alt="" />${escapeHtml(exitLabel)}`;
    }
    if (elInteriorBanner) {
      elInteriorBanner.querySelectorAll("[data-inner-door-btn]").forEach((el) => el.remove());
      const doors = indoor ? (bp?.innerDoors ?? []).filter((d) => Boolean(d.targetMap)) : [];
      elInteriorBanner.style.display = doors.length > 0 ? "flex" : "none";
      for (const door of doors) {
        const target = door.targetMap!;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.innerDoorBtn = target;
        btn.className = "hud-btn exit-interior-btn";
        btn.textContent = `↗ ${getInteriorDisplayName(target)}`;
        btn.addEventListener("click", () => switchViewMode(target));
        elInteriorBanner.appendChild(btn);
      }
    }
    if (elSelectInterior) {
      elSelectInterior.classList.toggle("active", indoor);
      elSelectInterior.value = indoor && interiorBlueprints.has(mode) ? mode : "";
    }
    if (elBtnMineView && !isMine) {
      elBtnMineView.classList.remove("active");
    }
    if (elBtnWorldTreeView && !isMine) {
      elBtnWorldTreeView.classList.remove("active");
    }
    updateMapPillDisplay(mode);
    syncHudDarkTheme();
    updateMinePlaybackHud();
  }

  const MAP_ICONS: Record<string, string> = {
    farm: "🌾",
    north_annex: "🌱",
    town: "🏘",
    beach: "🏖",
    lake: "🌊",
    forest: "🌲",
    mountain: "⛰",
    mine: "⛏",
  };

  function updateMapPillDisplay(mode: ViewMode): void {
    if (!elCurrentMapIcon || !elCurrentMapName) return;
    if (mode === "mine") {
      const isWt = watchMine?watchMine.site?.startsWith("dream:"):document.body.classList.contains("watching-expedition")?dreamReplay:isWorldTreeZone(renderer.mineScene.getHudState().demoZone);
      elCurrentMapIcon.textContent = isWt ? "🌳" : "⛏";
      elCurrentMapName.textContent = isWt ? "年轮之梦" : watchMine?"矿洞围观":"矿洞回顾";
    } else if (isInteriorMapId(mode)) {
      elCurrentMapIcon.textContent = "🏠";
      elCurrentMapName.textContent = pairedView ? getInteriorDisplayName(mode) : `${getInteriorDisplayName(mode)}（室内）`;
    } else {
      elCurrentMapIcon.textContent = MAP_ICONS[mode] ?? "🗺";
      elCurrentMapName.textContent = VIEW_LABELS[mode] ?? mode;
    }
  }

  let currentLightPreset: LightingPreset = "auto";
  function syncHudDarkTheme(): void {
    const mode = renderer.getViewMode();
    const t = ((latestState?.time ?? 600) % 1440 + 1440) % 1440;
    const isNightAuto = currentLightPreset === "auto" && (t >= 1200 || t < 330);
    const dark = mode === "mine" || currentLightPreset === "night" || isNightAuto;
    document.body.classList.toggle("theme-dark-scene", dark);
  }

  let mapSnapCapturing = false;
  async function refreshMapPreviewSnapshots(): Promise<void> {
    if (mapSnapCapturing) return;
    mapSnapCapturing = true;
    try {
      // 确保 5 张蓝图室外地图已拉取真实后端数据，拍出与实机一致的 3D 实拍图
      const bpMaps: Array<"town" | "beach" | "lake" | "forest" | "mountain"> = [
        "town",
        "beach",
        "lake",
        "forest",
        "mountain",
      ];
      await Promise.all(
        bpMaps.map((id) => (mapApplied[id] ? Promise.resolve() : loadMapBlueprint(id))),
      );
      const imgs = document.querySelectorAll<HTMLImageElement>("img[data-map-thumb]");
      imgs.forEach((img) => {
        const id = img.dataset.mapThumb as OutdoorViewMode | undefined;
        if (!id) return;
        const url = renderer.captureOutdoorSnapshot(id);
        if (url) img.src = url;
      });
    } finally {
      mapSnapCapturing = false;
    }
  }

  function setMapPopoverOpen(open: boolean): void {
    if (!elMapPopover || !elBtnMapSwitcher) return;
    if (!open && elMapPopover.contains(document.activeElement)) elBtnMapSwitcher.focus();
    elMapPopover.classList.toggle("open", open);
    elMapPopover.setAttribute("aria-hidden", open ? "false" : "true");
    elBtnMapSwitcher.classList.toggle("open", open);
    if (open) {
      void refreshMapPreviewSnapshots();
    }
  }

  elBtnMapSwitcher?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = Boolean(elMapPopover?.classList.contains("open"));
    setMapPopoverOpen(!isOpen);
  });

  document.addEventListener("click", (e) => {
    if (!elMapPopover?.classList.contains("open")) return;
    const target = e.target as Node | null;
    if (target && (elMapPopover.contains(target) || elBtnMapSwitcher?.contains(target))) return;
    setMapPopoverOpen(false);
  });

  elBtnLightToggle?.addEventListener("click", () => {
    elLightingPillBar?.classList.toggle("collapsed");
  });

  if (window.innerWidth <= 960) {
    elBotCard?.classList.add("mobile-collapsed");
  }
  elBtnBotCardToggle?.addEventListener("click", () => {
    elBotCard?.classList.toggle("mobile-collapsed");
  });

  // ---------- 📖 山谷手册（5 页渐进披露：不剧透未触发内容，每条信息皆可服务当下观景） ----------
  type HandbookTab = "today" | "farm" | "world" | "study" | "npcs";
  let activeHandbookTab: HandbookTab = "today";
  let lastStudyKey = "";

  function renderHandbookContent(force = false): void {
    if (!elHandbookBody) return;
    if (!force && handbookPointerDown) return;
    const st = latestState as (ApiState & {
      calendar?: {
        dayOfSeason?: number;
        weekdayLabel?: string;
        closedShops?: Array<{ shopId: string; name: string; reason: string }>;
        weekendMarket?: { openToday: boolean; activeNow: boolean; hours?: string; place?: string; sellBonusPct?: number };
        festival?: { id: string; name: string; activeNow: boolean; hours?: string; place?: string } | null;
        upcomingFestival?: { name: string; daysUntil: number; hours?: string; place?: string } | null;
      };
      shippingBin?: Array<{ id: string; name: string; count: number; subtotal: number }>;
      lastShippingReport?: { day?: number; total?: number; count?: number };
      fruitTrees?: Array<{ id: string; name: string; mature: boolean; readyFruit: number; ageProgress: number; growthDays: number }>;
      livestock?: {
        coopLevel?: number;
        barnLevel?: number;
        hasCoop?: boolean;
        hasBarn?: boolean;
        coopSlots?: number;
        barnSlots?: number;
      };
      automation?: {
        unlocked?: boolean;
        hubLevel?: number;
        usedSlots?: number;
        maxSlots?: number;
        dailyUpkeep?: number;
        paused?: boolean;
        rawSiloCount?: number;
        productSiloCount?: number;
      };
      compendium?: {
        totalFound?: number;
        totalAll?: number;
        categories?: Record<string, { label: string; count: number; total: number }>;
        discovered?: string[];
        discoveredItems?: Array<{ id: string; name: string }>;
        fauna?:Array<{id:string;名称:string;区域:string;类型:string;首见:[string,number];战胜:number;习性?:string;素材?:string;战力?:number[]}>;
      };
      mailbox?: {
        unread?: number;
        unclaimed?: number;
        recent?: Array<{ id?: string; from?: string; title?: string; body?: string; day?: number; read?: boolean }>;
      };
      dailyCommissions?: Array<{ id?: string; giver?: string; title?: string; item?: string; need?: number; reward?: number; completed?: boolean }>;
      townProjects?: ApiState["townProjects"] & {
        libraryAppraisals?: string[];
        worldTree?: { stage?: number; planted?: boolean };
        farmGreenhouse?: { tier?: number; underConstruction?: boolean; buildingUntilDay?: number; totalPlots?: number; autoIrrigate?: boolean; growthBoostPct?: number; qualityFloorBonus?: number };
      };
    }) | null;

    if (!st) {
      elHandbookBody.innerHTML = `<div class="muted">等待世界数据加载…</div>`;
      return;
    }

    const activeBot = getActiveBot(st) as (ApiBot & {
      research?: {
        libraryRenovated?: boolean;
        domains?: Array<{
          id: string;
          name: string;
          level: number;
          xp: number;
          nextLevelXp?: number;
          spec?: { name: string; desc: string };
          mastery?: { name: string; desc: string };
          unlockedTechs?: string[];
        }>;
        appraisals?: string[];
      };
    }) | undefined;

    elHandbookModal?.querySelector?.(".handbook-dialog")?.classList.toggle("hb-villagers-wide", activeHandbookTab === "npcs");
    if (activeHandbookTab === "today") {
      const cal = st.calendar;
      const closed = cal?.closedShops ?? [];
      const scheduleItems: string[] = [];

      if (cal?.festival) {
        scheduleItems.push(
          `<div class="hb-card"><div class="hb-card-top"><span>今日节庆 · ${escapeHtml(cal.festival.name)}</span><span class="hb-pill${cal.festival.activeNow ? " done" : ""}">${cal.festival.activeNow ? "进行中" : (cal.festival.hours ?? "今日")}</span></div><div class="hb-card-sub">地点：${escapeHtml(cal.festival.place ?? "海湾镇")}</div></div>`,
        );
      }
      if (cal?.weekendMarket?.openToday) {
        scheduleItems.push(
          `<div class="hb-card"><div class="hb-card-top"><span>周末广场集市</span><span class="hb-pill${cal.weekendMarket.activeNow ? " done" : ""}">${cal.weekendMarket.activeNow ? "营业中" : (cal.weekendMarket.hours ?? "09:00–17:00")}</span></div><div class="hb-card-sub">特惠 8 折 · 收购 +${cal.weekendMarket.sellBonusPct ?? 15}%（${escapeHtml(cal.weekendMarket.place ?? "广场")}）</div></div>`,
        );
      }
      if (!cal?.festival && cal?.upcomingFestival) {
        scheduleItems.push(
          `<div class="hb-card"><div class="hb-card-top"><span>临近节庆 · ${escapeHtml(cal.upcomingFestival.name)}</span><span class="hb-pill">${cal.upcomingFestival.daysUntil} 天后</span></div><div class="hb-card-sub">${escapeHtml(cal.upcomingFestival.place ?? "")} ${escapeHtml(cal.upcomingFestival.hours ?? "")}</div></div>`,
        );
      }

      const closedHtml = closed.length
        ? closed
            .map(
              (c) =>
                `<div class="hb-card"><div class="hb-card-top"><span>${escapeHtml(c.name)}</span><span class="hb-pill warn">今日休店</span></div><div class="hb-card-sub">${escapeHtml(c.reason)}</div></div>`,
            )
            .join("")
        : `<div class="hb-card-sub">今日全镇商铺正常营业，无休店</div>`;

      const comms = st.dailyCommissions ?? [];
      const commHtml = comms.length
        ? `<div class="hb-grid">${comms
            .map(
              (c) => `<div class="hb-card">
                <div class="hb-card-top"><span>${escapeHtml(c.title ?? c.item ?? "邻里委托")}</span><span class="hb-pill${c.completed ? " done" : ""}">${c.completed ? "已完成" : `${c.reward ?? 0} G`}</span></div>
                <div class="hb-card-sub">${escapeHtml(c.giver ?? "镇民")}${c.need ? ` · 需求 ×${c.need}` : ""}</div>
              </div>`,
            )
            .join("")}</div>`
        : `<div class="hb-card-sub">今日暂无邻里委托</div>`;

      const mail = st.mailbox;
      const mails = mail?.recent ?? [];
      const mailHtml = mails.length
        ? mails
            .slice()
            .reverse()
            .slice(0, 8)
            .map(
              (m) => `<div class="hb-mail-item${m.read === false ? " unread" : ""}">
                <div class="hb-card-top"><span>${escapeHtml(m.title ?? "山谷来信")}</span><span class="hb-pill">${escapeHtml(m.from ?? "镇民")} · 第${m.day ?? st.day}天</span></div>
                <div class="hb-card-sub">${escapeHtml(m.body ?? "")}</div>
              </div>`,
            )
            .join("")
        : `<div class="hb-card-sub">邮箱暂无来信</div>`;

      elHandbookBody.innerHTML = `
        <div class="hb-section">
          <div class="hb-sec-title"><span>今日营业与日程</span><span class="hb-pill">${escapeHtml(cal?.weekdayLabel ?? "")} · 第 ${cal?.dayOfSeason ?? st.day} 天</span></div>
          ${scheduleItems.length ? `<div class="hb-grid">${scheduleItems.join("")}</div>` : ""}
          <div class="hb-grid">${closedHtml}</div>
        </div>
        <div class="hb-section">
          <div class="hb-sec-title"><span>农舍邮箱</span><span class="hb-pill${(mail?.unread ?? 0) > 0 ? " warn" : " done"}">${(mail?.unread ?? 0) > 0 ? `未读 ${mail!.unread}` : "已全部阅览"}</span></div>
          ${mailHtml}
        </div>
      `;
    } else if (activeHandbookTab === "farm") {
      const plots = st.plots ?? [];
      const tilled = plots.filter((p) => p.tilled).length;
      const watered = plots.filter((p) => p.tilled && p.watered).length;
      const needWater = Math.max(0, tilled - watered);
      const growing = plots.filter((p) => p.crop).length;
      const ready = plots.filter((p) => p.crop?.ready).length;
      const forecasts = new Set(plots.flatMap(p=>p.crop?.forecast
        ? [(p.map==="farm_greenhouse"?"温室":"露天")+(p.crop.name??p.crop.id)+"："+p.crop.forecast] : []));
      const bin = st.shippingBin ?? [];
      const binTotal = bin.reduce((sum, it) => sum + (it.subtotal ?? 0), 0);
      const binCount = bin.reduce((sum, it) => sum + (it.count ?? 0), 0);
      const machines = st.machines ?? [];
      const trees = st.fruitTrees ?? [];
      const ls = st.livestock;
      const animals = ls?.animals ?? [];
      const housingNames = [
        ls?.coopLevel ? `鸡舍 ${ls.coopLevel} 级` : ls?.hasCoop ? "低矮畜牧围栏" : "",
        ls?.barnLevel ? `牛棚 ${ls.barnLevel} 级` : ls?.hasBarn ? "半高畜牧围栏" : "",
      ].filter(Boolean).join(" · ");
      const hasRanch = !!housingNames || animals.length > 0;
      const auto = st.automation;

      const sections: string[] = [];
      sections.push(`
        <div class="hb-section">
          <div class="hb-sec-title"><span>农田与出货箱</span><span class="hb-pill">已垦 ${tilled} 格</span></div>
          <div class="hb-grid">
            <div class="hb-card">
              <div class="hb-card-top"><span>田间实况</span><span class="hb-pill${ready > 0 ? " done" : needWater > 0 ? " warn" : ""}">${ready > 0 ? `待收 ${ready}` : needWater > 0 ? `待浇水 ${needWater}` : "已照料"}</span></div>
              <div class="hb-card-sub">生长中 ${growing} 格 · 今日已浇水 ${watered}/${tilled}</div>
              ${[...forecasts].map(line=>`<div class="hb-card-sub crop-forecast">${escapeHtml(line)}</div>`).join("")}
            </div>
            <div class="hb-card">
              <div class="hb-card-top"><span>今夜出货箱结算</span><span class="hb-pill${binTotal > 0 ? " done" : ""}">${binTotal} G</span></div>
              <div class="hb-card-sub">${binCount > 0 ? `待出货 ${binCount} 件` : "今夜暂无待出货物品"}${st.lastShippingReport?.total ? ` · 第${st.lastShippingReport.day}天全场到账 ${st.lastShippingReport.total} G` : ""}</div>
            </div>
          </div>
          ${
            machines.length > 0
              ? `<div class="hb-card-sub">农场加工机：共 ${machines.length} 台 · 待收取 ${machines.filter((m) => m.job && st.day >= m.job.readyDay).length} 台</div>`
              : ""
          }
        </div>
      `);

      // 仅在种下果树后显现
      if (trees.length > 0) {
        const readyFruits = trees.reduce((s, t) => s + (t.readyFruit ?? 0), 0);
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>果园</span><span class="hb-pill${readyFruits > 0 ? " done" : ""}">${trees.length} 棵 · 挂果 ${readyFruits}</span></div>
            <div class="hb-grid">${trees
              .map(
                (t) => `<div class="hb-card">
                  <div class="hb-card-top"><span>${escapeHtml(t.name)}</span><span class="hb-pill${t.readyFruit > 0 ? " done" : ""}">${t.readyFruit > 0 ? `可收 ${t.readyFruit}` : t.mature ? "成树" : `幼树 ${t.ageProgress}/${t.growthDays}天`}</span></div>
                </div>`,
              )
              .join("")}</div>
          </div>
        `);
      }

      // 仅在建成鸡舍/牛棚或拥有动物后显现
      if (hasRanch) {
        const animalHtml = animals.length
          ? animals
              .map((a) => {
                const hp = Math.round(a.health ?? 100);
                const cls = hp >= 110 ? " done" : hp < 90 ? " warn" : "";
                return `<div class="hb-card">
                  <div class="hb-card-top"><span>${escapeHtml(a.name ?? a.kind ?? "动物")}</span><span class="hb-pill${cls}">健康 ${hp}</span></div>
                  <div class="hb-card-sub">${a.adult === false ? "幼年" : "成年"}${a.readyProduce ? ` · 待收 ${escapeHtml(a.readyProduce)}` : ""}</div>
                </div>`;
              })
              .join("")
          : `<div class="hb-card-sub">畜舍已建成，等待买入禽畜</div>`;
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>畜牧与健康</span><span class="hb-pill">${housingNames}</span></div>
            <div class="hb-grid">${animalHtml}</div>
          </div>
        `);
      }

      // 仅在解锁工坊自动化后显现
      if (auto?.unlocked) {
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>瓦特工坊自动化</span><span class="hb-pill${auto.paused || auto.lastReport?.pausedReason ? " warn" : " done"}">${auto.paused ? "已停机" : escapeHtml(auto.lastReport?.pausedReason || "运行中")}</span></div>
            ${machines.map(m => m.lineText ? `<div class="hb-card-sub">${escapeHtml(m.lineText)}</div>` : "").join("")}
            <div class="hb-card-sub">调度中枢 ${auto.hubLevel ?? 1} 级（槽位 ${auto.usedSlots ?? 0}/${auto.maxSlots ?? 16}） · 原料仓 ${auto.rawSiloCount ?? 0} · 成品仓 ${auto.productSiloCount ?? 0} · 日维护 ${auto.dailyUpkeep ?? 0} G</div>
          </div>
        `);
      }

      elHandbookBody.innerHTML = sections.join("");
    } else if (activeHandbookTab === "world") {
      const sections: string[] = [];

      // 广场公告栏当前共同项目（实效材料进度）
      if (st.board && (st.board.requirements.length > 0 || st.board.completedCount > 0)) {
        const reqs = st.board.requirements
          .map((r) => `${escapeHtml(r.item)} ${r.have}/${r.need}`)
          .join(" · ");
        const totalNeed = st.board.requirements.reduce((s, r) => s + r.need, 0);
        const totalHave = st.board.requirements.reduce((s, r) => s + Math.min(r.have, r.need), 0);
        const pct = totalNeed > 0 ? Math.round((totalHave / totalNeed) * 100) : 0;
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>广场公告栏共同项目</span><span class="hb-pill">累计完成 ${st.board.completedCount}</span></div>
            <div class="hb-card">
              <div class="hb-card-top"><span>${escapeHtml(st.board.title)}</span><span class="hb-pill">${pct}%</span></div>
              ${totalNeed > 0 ? `<div class="hb-progress-track"><div class="hb-progress-fill" style="width:${pct}%"></div></div>` : ""}
              <div class="hb-card-sub">${reqs || escapeHtml(st.board.desc)}</div>
            </div>
          </div>
        `);
      }

      // 初来乍到 · 结识全镇 18 位邻里（按当前角色独立计算进度与 150 G 贺礼）
      const allTownNpcs = st.npcs ?? [];
      const focusBotForIntro = getActiveBot();
      if (allTownNpcs.length > 0 && focusBotForIntro) {
        const botRelMap = new Map<string, NonNullable<ApiBot["relationships"]>[number]>();
        for (const rel of focusBotForIntro.relationships ?? []) {
          botRelMap.set(rel.id, rel);
        }
        const metCount = allTownNpcs.filter((n) => hasMetVillager(n.id, botRelMap)).length;
        const unmetList = allTownNpcs.filter((n) => !hasMetVillager(n.id, botRelMap));
        const pct = Math.round((metCount / allTownNpcs.length) * 100);
        const done = unmetList.length === 0;
        const introOwnerPrefix = (st.bots?.length ?? 0) > 1 ? `${escapeHtml(focusBotForIntro.name)} · ` : "";
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>${introOwnerPrefix}初来乍到 · 结识全镇邻里</span><span class="hb-pill${done ? " done" : ""}">${done ? "已达成 · 800 G 贺礼" : `${metCount} / ${allTownNpcs.length}`}</span></div>
            <div class="hb-card">
              <div class="hb-card-top"><span>结识海湾镇全部 ${allTownNpcs.length} 位邻里</span><span class="hb-pill${done ? " done" : ""}">${pct}%</span></div>
              <div class="hb-progress-track"><div class="hb-progress-fill" style="width:${pct}%"></div></div>
              <div class="hb-card-sub">${
                done
                  ? `${escapeHtml(focusBotForIntro.name)}已结识全镇邻里，镇长奥古斯的 800 G 安家贺礼已寄往农舍邮箱（个人专属领取）。`
                  : `尚未结识（${unmetList.length} 位）：${unmetList.map((n) => escapeHtml(n.name)).join("、")}（结识满 5 / 10 / 15 / 18 位均有邻里阶段寄礼，认全可获镇长 800 G 贺礼）`
              }</div>
            </div>
          </div>
        `);
      }

      // 今日邻里委托（统一集成到任务与建设菜单）
      const comms = st.dailyCommissions ?? [];
      sections.push(`
        <div class="hb-section">
          <div class="hb-sec-title"><span>今日邻里委托</span><span class="hb-pill">${comms.filter((c) => !c.completed).length} 进行中</span></div>
          ${
            comms.length
              ? `<div class="hb-grid">${comms
                  .map(
                    (c) => `<div class="hb-card">
                      <div class="hb-card-top"><span>${escapeHtml(c.title ?? c.item ?? "邻里委托")}</span><span class="hb-pill${c.completed ? " done" : ""}">${c.completed ? "已完成" : `${c.reward ?? 0} G`}</span></div>
                      <div class="hb-card-sub">委托人：${escapeHtml(c.giver ?? "镇民")}${c.need ? ` · 需求 ×${c.need}` : ""}</div>
                    </div>`,
                  )
                  .join("")}</div>`
              : `<div class="hb-card-sub">今日暂无新的邻里委托</div>`
          }
        </div>
      `);

      // 海湾镇重建工程：初始以「？？？」隐藏，AI 了解剧情线索或投入材料后显现真实标题与进度；不剧透奖励
      const tp = st.townProjects;
      const expanded=new Set(Array.from(elHandbookBody.querySelectorAll<HTMLElement>("details[open][data-design]"),el=>el.dataset.design));
      for(const [heading,ids] of [["农舍典藏 · 木木木匠铺",true],["万愿之泉 · 世界树旁的六个愿望",false]] as const){
        const entries=tp?.heritage?.filter(e=>e.art===ids)??[];
        if(!entries.length)continue;
        const cards=entries.map(e=>{
          const gift=e.dedication;
          const label=e.day!==undefined?"第 "+e.day+" 天":"一次付清 "+(e.cost-e.paid).toLocaleString()+" G";
          const lines=[...(e.wish?["「"+e.wish+"」"]:[]),e.story,...(gift?[gift.from+" 赠 "+gift.to,gift.text]:[]),
            ...(e.day===undefined?[e.materials.filter(m=>m.need>m.have).map(m=>m.name+" × "+(m.need-m.have)).join(" · ")]:[]),
            ...e.contributors.map(c=>c.name+" · "+c.gold.toLocaleString()+" G "+c.items.join("、"))];
          return '<details data-design="'+escapeHtml(e.id)+'" '+(expanded.has(e.id)?'open ':'')+'class="hb-card" style="overflow-wrap:anywhere"><summary>'+escapeHtml(e.name)+" · "+label+
            '</summary>'+lines.filter(Boolean).map(s=>'<div class="hb-card-sub" style="white-space:pre-wrap">'+escapeHtml(s)+'</div>').join("")+'</details>';
        });
        sections.push('<div class="hb-section"><div class="hb-sec-title">'+heading+' · '+entries.filter(e=>e.day!==undefined).length+'/'+entries.length+'</div><div class="hb-grid">'+cards.join("")+'</div></div>');
      }
      const projList = (tp?.projects ?? []) as Array<{
        id: string;
        name?: string;
        completed: boolean;
        discovered?: boolean;
        requirements?: Array<{ id: string; name: string; have: number; need: number }>;
      }>;
      const doneSet = new Set(projList.filter((p) => p.completed).map((p) => p.id));
      const projFallback: Record<string, { name: string; storyHint: string }> = {
        rebuild_lighthouse: { name: "修缮老灯塔", storyHint: "海岸边的石灯塔熄灭已久，修好阶梯与灯座后就能重新为夜航引路。" },
        rebuild_pier: { name: "翻新旧码头", storyHint: "海湾旧木栈年久失修，加固桩木与栏杆后更适合停船和垂钓。" },
        rebuild_clock_plaza: { name: "翻新钟楼广场", storyHint: "镇中心钟楼与石板广场需要大家合力修葺，让集市和节庆更热闹。" },
        rebuild_library: { name: "翻新石砖图书馆", storyHint: "石砖图书馆藏书室需要整修防潮与书架，恢复安静查阅与研究。" },
        renovate_library: { name: "翻新石砖图书馆", storyHint: "石砖图书馆藏书室需要整修防潮与书架，恢复安静查阅与研究。" },
      };
      if (projList.length > 0) {
        const revealedProjects = projList.filter((p) => {
          const reqs = p.requirements ?? [];
          const totalHave = reqs.reduce((s, r) => s + Math.min(r.have, r.need), 0);
          return Boolean(p.completed || p.discovered || totalHave > 0);
        });
        const hiddenCount = projList.length - revealedProjects.length;
        const projectCards = revealedProjects.map((p) => {
          const reqs = p.requirements ?? [];
          const totalNeed = reqs.reduce((s, r) => s + r.need, 0);
          const totalHave = reqs.reduce((s, r) => s + Math.min(r.have, r.need), 0);
          const fallback = projFallback[p.id];
          const title = p.name || fallback?.name || p.id;
          const pct = totalNeed > 0 ? Math.round((totalHave / totalNeed) * 100) : p.completed ? 100 : 0;
          const reqSummary = reqs.map((r) => `${escapeHtml(r.name)} ${r.have}/${r.need}`).join(" · ");
          const descLine = fallback?.storyHint ?? "小镇居民正在合力推进这项长期修缮工程。";
          return `<div class="hb-card">
            <div class="hb-card-top"><span>${escapeHtml(title)}</span><span class="hb-pill${p.completed ? " done" : ""}">${p.completed ? "已完工" : `${pct}%`}</span></div>
            <div class="hb-progress-track"><div class="hb-progress-fill" style="width:${pct}%"></div></div>
            <div class="hb-card-sub">${escapeHtml(descLine)}</div>
            ${reqSummary ? `<div class="hb-card-sub">${reqSummary}</div>` : ""}
          </div>`;
        });
        if (hiddenCount > 0) {
          projectCards.push(`<div class="hb-card">
            <div class="hb-card-top"><span>尚有 ${hiddenCount} 项待发掘工程</span><span class="hb-pill mystery">探索线索</span></div>
            <div class="hb-card-sub">在广场、码头、酒馆或工坊多与镇民闲聊、参与日常委托，会陆续打听到老设施的修缮线索。</div>
          </div>`);
        }
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>海湾镇长期工程</span><span class="hb-pill">${doneSet.size} / ${projList.length}</span></div>
            <div class="hb-grid">${projectCards.join("")}</div>
          </div>
          <div class="hb-section">
            <div class="hb-sec-title"><span>小镇营业与活动时间</span><span class="hb-pill">每日参考</span></div>
            <div class="hb-grid">
              <div class="hb-card"><div class="hb-card-top"><span>麦金百货 · 语花花店</span><span class="hb-pill">08:00–18:00</span></div><div class="hb-card-sub">种子、杂货、烘焙点心与花束；花店 09:00 开门。</div></div>
              <div class="hb-card"><div class="hb-card-top"><span>铁匠铺 · 木匠铺 · 诊所</span><span class="hb-pill">08:00–17:00</span></div><div class="hb-card-sub">工具升级、建筑施工、矿石加工与草药诊疗。</div></div>
              <div class="hb-card"><div class="hb-card-top"><span>图书馆 · 钟楼市政厅</span><span class="hb-pill">08:00–18:00</span></div><div class="hb-card-sub">古籍查阅、图鉴研究、地契办理与长期工程登记。</div></div>
              <div class="hb-card"><div class="hb-card-top"><span>红砖酒馆 · 节庆集市</span><span class="hb-pill">11:00–22:00</span></div><div class="hb-card-sub">午间简餐与晚间小聚；换季庆典日 09:00–20:00 于广场举行。</div></div>
            </div>
          </div>
        `);
      }

      // 后期拓展设施：严格按里程碑解锁后才显现，未触达绝不剧透
      const unlockedCards: string[] = [];
      if (tp?.seaTrap?.unlocked || tp?.lakeTrapDlc?.unlocked) {
        const sLvl = tp?.seaTrap?.unlocked ? tp.seaTrap.level : 0;
        const lLvl = tp?.lakeTrapDlc?.unlocked ? tp.lakeTrapDlc.level : 0;
        const readyTotal = (tp?.seaTrap?.readyCount ?? 0) + (tp?.lakeTrapDlc?.readyCount ?? 0);
        unlockedCards.push(`<div class="hb-card">
          <div class="hb-card-top"><span>海湾 / 湖区鱼笼</span><span class="hb-pill${readyTotal > 0 ? " done" : ""}">海 ${sLvl} 级 · 湖 ${lLvl} 级</span></div>
          <div class="hb-card-sub">${readyTotal > 0 ? `待收 ${readyTotal} 条鱼` : "持续捕捞中"} · 升级可扩容，满笼后不再增加</div>
        </div>`);
      }
      const aqua = tp?.finnAquaculture;
      if (aqua && (aqua.tier > 0 || aqua.underConstruction)) {
        unlockedCards.push(`<div class="hb-card">
          <div class="hb-card-top"><span>芬恩水产养殖</span><span class="hb-pill done">${aqua.underConstruction ? "施工中" : `${aqua.tier} 阶`}</span></div>
          <div class="hb-card-sub">海湾产出箱 ${aqua.seaCrateCount} · 湖区产出箱 ${aqua.lakeCrateCount}</div>
        </div>`);
      }
      if ((tp?.farmAnnexLevel ?? 0) > 0 || (projList.length >= 4 && doneSet.size >= 4)) {
        const annexLvl = tp?.farmAnnexLevel ?? 0;
        unlockedCards.push(`<div class="hb-card">
          <div class="hb-card-top"><span>北方新田地契</span><span class="hb-pill${annexLvl > 0 ? " done" : ""}">${annexLvl > 0 ? `第 ${annexLvl} 期 (${annexLvl * 80} 格)` : "市政厅可购"}</span></div>
          <div class="hb-card-sub">独立连通高地良田</div>
        </div>`);
      }
      const appraisals = activeBot?.research?.appraisals ?? tp?.libraryAppraisals ?? [];
      if (appraisals.includes("strange_seed") || tp?.worldTree?.planted || (tp?.worldTree?.stage ?? -1) >= 0) {
        const stg = tp?.worldTree?.stage ?? 0;
        const wishes=tp?.heritage?.filter(e=>!e.art)??[];
        const hint=stg<4?"":stg<7?"风停以后，树根底下还听得见水声。":
          !wishes.length?"明早去世界树旁看看，万愿之泉即将涌出。":
          wishes.every(e=>e.day!==undefined)?"万愿之泉的六片金叶都开花了。":"世界树旁的万愿之泉已开放。每个愿望须一次交齐金币和材料，没有报酬或期限。";
        unlockedCards.push(`<div class="hb-card">
          <div class="hb-card-top"><span>森林世界树</span><span class="hb-pill done">${stg > 0 ? `${stg} 阶` : tp?.worldTree?.planted?"已萌芽":"古种已鉴定"}</span></div>
          <div class="hb-card-sub">${!tp?.worldTree?.planted?"带古种去森林中心古坛":stg<2?"培育至二阶可入梦":stg<4?"年轮之梦已开放，四阶可前往云冠":"击败云冠首领可获金币"}${stg>=7?" · 养分偏好每五天轮换，偏好品抵双倍":""}${tp?.worldTree?.planted?" · 古坛西侧照影花可改貌":""}</div>
          ${hint?'<div class="hb-card-sub">'+hint+'</div>':""}
        </div>`);
      }
      const gh = tp?.farmGreenhouse;
      if (gh && ((gh.tier ?? 0) > 0 || gh.underConstruction)) {
        const perks: string[] = [];
        if (gh.autoIrrigate) perks.push("自动滴灌");
        if ((gh.growthBoostPct ?? 0) > 0) perks.push(`生长提速 ${gh.growthBoostPct}%`);
        if ((gh.qualityFloorBonus ?? 0) > 0) perks.push(`保底 +${gh.qualityFloorBonus} 星`);
        unlockedCards.push(`<div class="hb-card">
          <div class="hb-card-top"><span>反季农场温室</span><span class="hb-pill done">${gh.underConstruction ? "联合施工中" : `${gh.tier ?? 1} 阶 (${gh.totalPlots ?? 48} 格)`}</span></div>
          <div class="hb-card-sub">${gh.underConstruction ? `预计第 ${gh.buildingUntilDay ?? "?"} 天清晨落成` : `四季反季种植${perks.length ? ` · ${perks.join(" · ")}` : ""}`}</div>
        </div>`);
      }
      if (unlockedCards.length > 0) {
        sections.push(`
          <div class="hb-section">
            <div class="hb-sec-title"><span>已解锁拓展设施</span></div>
            <div class="hb-grid">${unlockedCards.join("")}</div>
          </div>
        `);
      }

      elHandbookBody.innerHTML = sections.join("") || `<div class="hb-card-sub">当前暂无进行中的城镇建设</div>`;
    } else if (activeHandbookTab === "study") {
      const domains = activeBot?.research?.domains ?? [];
      const studyKey = JSON.stringify([activeBot?.name, domains, st.compendium]);
      if (!force && studyKey === lastStudyKey) return;
      lastStudyKey = studyKey;
      const researchHtml = domains.length
        ? `<div class="hb-grid">${domains
            .map((d) => {
              const pct = d.nextLevelXp ? Math.min(100, Math.round((d.xp / Math.max(1, d.nextLevelXp)) * 100)) : 100;
              const sub = d.spec
                ? `${escapeHtml(d.spec.name)} · ${escapeHtml(d.spec.desc)}${d.mastery ? `<br>${escapeHtml(d.mastery.name)} · ${escapeHtml(d.mastery.desc)}` : d.level === 5 ? "<br>可选大师能力" : ""}`
                : d.level >= 3 ? "待选专精" : "";
              return `<div class="hb-card">
                <div class="hb-card-top"><span>${escapeHtml(d.name)}</span><span class="hb-pill${d.level >= 5 ? " done" : ""}">${d.level} 阶</span></div>
                <div class="hb-progress-track"><div class="hb-progress-fill" style="width:${pct}%"></div></div>
                <div class="hb-card-sub">${[d.nextLevelXp ? `心得 ${d.xp} / ${d.nextLevelXp}` : "", sub,
                  d.unlockedTechs?.length ? "已解锁："+escapeHtml(d.unlockedTechs.join("、")) : ""].filter(Boolean).join("<br>")}</div>
              </div>`;
            })
            .join("")}</div>`
        : `<div class="hb-card-sub">尚无研究记录</div>`;

      const comp = st.compendium;
      const cats = comp?.categories ? Object.values(comp.categories) : [];
      const catHtml = cats.length
        ? `<div class="hb-grid">${cats
            .map((c) => {
              const pct = c.total > 0 ? Math.round((c.count / c.total) * 100) : 0;
              return `<div class="hb-card">
                <div class="hb-card-top"><span>${escapeHtml(c.label)}</span><span class="hb-pill${c.count >= c.total && c.total > 0 ? " done" : ""}">${c.count}/${c.total}</span></div>
                <div class="hb-progress-track"><div class="hb-progress-fill" style="width:${pct}%"></div></div>
              </div>`;
            })
            .join("")}</div>`
        : "";

      const discoveredItems = comp?.discoveredItems?.length
        ? comp.discoveredItems
        : (comp?.discovered ?? []).map((id) => ({ id, name: id }));
      const discHtml = discoveredItems.length
        ? `<div class="hb-comp-grid">${discoveredItems
            .slice().reverse()
            .map(({ id, name }) => `<button type="button" class="hb-comp-chip" data-hb-collect="${escapeHtml(id)}" data-name="${escapeHtml(name)}" aria-label="查看${escapeHtml(name)}的图鉴">${renderItemIconHtml({ id, kind: "item", name, size: 30 })}<span>${escapeHtml(name)}</span></button>`)
            .join("")}</div>`
        : `<div class="hb-card-sub">收获作物、钓鱼、采集或加工后将自动收录进图鉴</div>`;

      elHandbookBody.innerHTML = `
        <div class="hb-section">
          <div class="hb-sec-title"><span>${escapeHtml(activeBot?.name ?? "居民")} · 学科研究</span><span class="hb-pill">${domains.length} 科已开</span></div>
          ${researchHtml}
        </div>
        <div class="hb-section">
          <div class="hb-sec-title"><span>山谷图鉴（小镇共享）</span><span class="hb-pill">${comp?.totalFound ?? 0} / ${comp?.totalAll ?? 0}</span></div>
          ${catHtml}
          ${discHtml}
        </div>
        <div class="hb-section">
          <div class="hb-sec-title"><span>矿洞与世界树生物志</span><span class="hb-pill">${comp?.fauna?.length??0} / 36</span></div>
          ${comp?.fauna?.map(f=>`<details style="padding:8px 0;overflow-wrap:anywhere"><summary style="cursor:pointer">${faunaIds.includes(f.id)?`<img width="52" height="52" style="vertical-align:middle" alt="" src="${apiUrl("/assets/fauna/"+f.id+".png")}">`:""}<b>${escapeHtml(f.名称)}</b> · ${escapeHtml(f.类型)} · ${escapeHtml(f.区域)}</summary>
            <p>${escapeHtml(f.习性??"仅有目击记录")}</p>
            <div class="hb-card-sub">第${f.首见[1]}天 · ${escapeHtml(f.首见[0])} 首见${f.素材?" · "+escapeHtml(f.素材):""}${f.战力?" · 生命/攻/防/敏 "+f.战力.join("/")+" · 战胜 "+f.战胜+" 次":""}</div></details>`).join("")||'<div class="hb-card-sub">尚未发现地下生物</div>'}
        </div>
      `;
    } else {
      // 镇民名录（3 列手账立绘卡墙 + SVG 真实轮廓剪影 + 渐进好感档案详情页）
      ensureVillagerDirectoryAssets();
      const npcs = st.npcs ?? [];
      const relObjMap = new Map((activeBot?.relationships ?? []).map((r) => [r.id, r]));

      collectSeenFormB(npcs, seenNpcFormB);

      if (npcRosterCache.size === 0 && !npcRosterLoading) {
        npcRosterLoading = true;
        void apiFetch("/api/npcs/roster")
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { npcs?: VillagerDossierProfile[] } | null) => {
            if (data?.npcs) {
              for (const item of data.npcs) npcRosterCache.set(item.id, item);
              if (activeHandbookTab === "npcs" && elHandbookModal?.classList.contains("open")) {
                renderHandbookContent(true);
              }
            }
          })
          .catch(() => {})
          .finally(() => {
            npcRosterLoading = false;
          });
      }

      if (
        selectedHandbookNpcId &&
        (!hasMetVillager(selectedHandbookNpcId, relObjMap) || !npcs.some((x) => x.id === selectedHandbookNpcId))
      ) {
        selectedHandbookNpcId = null;
      }

      const nextHtml = renderVillagerDirectoryHtml({
        npcs,
        relations: relObjMap,
        rosterCache: npcRosterCache,
        seenFormB: seenNpcFormB,
        selectedNpcId: selectedHandbookNpcId,
        selectedForm: selectedHandbookNpcForm,
        filter: villagerDirectoryFilter,
        sort: villagerDirectorySort,
        resolveLocationLabel: (n) =>
          n.away
            ? `出海远航（还剩 ${n.away.returnsInDays} 天）`
            : isInteriorMapId(n.map)
              ? `${getInteriorDisplayName(n.map)}（室内）`
              : (VIEW_LABELS[n.map as OutdoorViewMode] ?? n.map),
      });

      if (nextHtml !== lastHandbookVillagersHtml) {
        lastHandbookVillagersHtml = nextHtml;
        elHandbookBody.innerHTML = nextHtml;
      }
    }
  }

  const npcRosterCache = new Map<string, VillagerDossierProfile>();
  const seenNpcFormB = new Set<string>();
  let npcRosterLoading = false;
  let selectedHandbookNpcId: string | null = null;
  let selectedHandbookNpcForm: "A" | "B" = "A";
  let villagerDirectoryFilter: VillagerDirectoryFilter = "all";
  let villagerDirectorySort: VillagerDirectorySort = "default";
  let lastHandbookVillagersHtml = "";
  let directoryScroll = 0;
  let handbookPointerDown = false;

  function openPortraitLightbox(src: string, alt: string): void {
    document.getElementById("hb-portrait-lightbox")?.remove();
    const overlay = document.createElement("div");
    overlay.id = "hb-portrait-lightbox";
    overlay.className = "hb-portrait-lightbox";
    overlay.innerHTML = `<img class="hb-lightbox-img" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />`;
    overlay.addEventListener("click", () => overlay.remove());
    document.body.appendChild(overlay);
  }

  function setHandbookOpen(open: boolean): void {
    if (!elHandbookModal) return;
    if (!open && elHandbookModal.contains(document.activeElement)) elBtnHandbook?.focus();
    elHandbookModal.classList.toggle("open", open);
    elHandbookModal.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) {
      lastHandbookVillagersHtml = "";
      renderHandbookContent(true);
      journal.page(elHandbookBody);
      elHandbookClose?.focus();
    }
  }

  elBtnHandbook?.addEventListener("click", () => {
    setMapPopoverOpen(false);
    setHandbookOpen(true);
  });
  elHandbookClose?.addEventListener("click", () => setHandbookOpen(false));
  onBackdropClick(elHandbookModal, () => setHandbookOpen(false));
  elHandbookBody?.addEventListener("pointerdown", () => {
    handbookPointerDown = true;
  });
  window.addEventListener("pointerup", () => {
    handbookPointerDown = false;
  });
  elHandbookBody?.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null;
    const entry = target?.closest<HTMLButtonElement>("[data-hb-collect]");
    if (entry?.dataset.hbCollect) {
      openItemShowcase({ id: entry.dataset.hbCollect, name: entry.dataset.name ?? "", collected: true });
      journal.collect(elItemShowcase2d);
      return;
    }
    const locateBtn = target?.closest<HTMLButtonElement>("[data-hb-locate-map]");
    if (locateBtn) {
      const mapId = locateBtn.dataset.hbLocateMap as ViewMode | undefined;
      if (!mapId) return;
      setHandbookOpen(false);
      switchViewMode(mapId);
      const lx = Number(locateBtn.dataset.hbLocateX);
      const ly = Number(locateBtn.dataset.hbLocateY);
      if (Number.isFinite(lx) && Number.isFinite(ly)) {
        renderer.cameraCtrl.focusAt(lx, ly);
      }
      return;
    }
    const zoomEl = target?.closest<HTMLElement>("[data-hb-zoom-src]");
    if (zoomEl && zoomEl.dataset.hbZoomSrc) {
      openPortraitLightbox(zoomEl.dataset.hbZoomSrc, zoomEl.dataset.hbZoomAlt ?? "");
      return;
    }
    if (target?.closest("[data-hb-npc-back]")) {
      const previousId = selectedHandbookNpcId;
      selectedHandbookNpcId = null;
      selectedHandbookNpcForm = "A";
      lastHandbookVillagersHtml = "";
      renderHandbookContent(true);
      elHandbookBody.scrollTop = directoryScroll;
      const previous = Array.from(elHandbookBody.querySelectorAll<HTMLElement>("[data-hb-npc-open]"))
        .find(item => item.dataset.hbNpcOpen === previousId);
      previous?.querySelector("button")?.focus({ preventScroll: true });
      journal.card(previous ?? null, true);
      return;
    }
    const filterBtn = target?.closest<HTMLButtonElement>("[data-hb-npc-filter]");
    if (filterBtn) {
      const nextFilter = filterBtn.dataset.hbNpcFilter;
      if (nextFilter === "all" || nextFilter === "met" || nextFilter === "unmet") {
        villagerDirectoryFilter = nextFilter;
        lastHandbookVillagersHtml = "";
        renderHandbookContent(true);
      }
      return;
    }
    const sortBtn = target?.closest<HTMLButtonElement>("[data-hb-npc-sort]");
    if (sortBtn) {
      villagerDirectorySort = sortBtn.dataset.hbNpcSort === "affinity" ? "affinity" : "default";
      lastHandbookVillagersHtml = "";
      renderHandbookContent(true);
      return;
    }
    const formBtn = target?.closest<HTMLButtonElement>("[data-hb-npc-form]");
    if (formBtn) {
      if (formBtn.classList.contains("active")) return;
      selectedHandbookNpcForm = formBtn.dataset.hbNpcForm === "B" ? "B" : "A";
      lastHandbookVillagersHtml = "";
      renderHandbookContent(true);
      elHandbookBody.querySelector<HTMLButtonElement>("[data-hb-npc-form].active")?.focus({ preventScroll: true });
      journal.card(elHandbookBody.querySelector(".vd-dossier-frame"), selectedHandbookNpcForm === "A");
      return;
    }
    const npcCard = target?.closest<HTMLElement>("[data-hb-npc-open]");
    if (npcCard && npcCard.dataset.hbNpcOpen) {
      directoryScroll = elHandbookBody.scrollTop;
      selectedHandbookNpcId = npcCard.dataset.hbNpcOpen;
      selectedHandbookNpcForm = "A";
      lastHandbookVillagersHtml = "";
      renderHandbookContent(true);
      elHandbookBody.scrollTop = 0;
      elHandbookBody.querySelector<HTMLButtonElement>("[data-hb-npc-back]")?.focus({ preventScroll: true });
      journal.card(elHandbookBody.querySelector(".vd-dossier-frame"));
    }
  });
  document.querySelectorAll<HTMLButtonElement>("[data-hbtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.hbtab as HandbookTab | undefined;
      if (!tab || tab === activeHandbookTab) return;
      const backwards = btn.matches(":has(~ .active)");
      activeHandbookTab = tab;
      lastHandbookVillagersHtml = "";
      if (tab !== "npcs") selectedHandbookNpcId = null;
      document.querySelectorAll<HTMLButtonElement>("[data-hbtab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.hbtab === tab);
      });
      renderHandbookContent(true);
      if (elHandbookBody) elHandbookBody.scrollTop = 0;
      journal.page(elHandbookBody, backwards);
    });
  });

  // ---------- 居民档案悬浮窗（动态时间轴 / 背包收纳袋 / 关系手账 / 承诺清单 / 日记本） ----------
  type BotDetailTab = "actions" | "bag" | "relations" | "commitments" | "diary";
  let activeBotDetailTab: BotDetailTab = "actions";
  const decisionTab = document.querySelector<HTMLButtonElement>('[data-trace-filter="decisions"]')!;
  const draftBox = document.getElementById("reply-draft")!;
  const elTraceAutoTranslate = document.getElementById("trace-auto-translate") as HTMLInputElement | null;
  const translatePreference = "valley_cot_bing_opt_in_v1";
  const translateNotice = "外文思考可能包含私人对话和居民记忆。";
  let autoTranslateCot = localStorage.getItem(translatePreference) === "1";
  if (elTraceAutoTranslate) {
    elTraceAutoTranslate.checked = autoTranslateCot;
    const enableTranslation = (enabled: boolean) => {
      autoTranslateCot = elTraceAutoTranslate.checked = enabled;
      localStorage.setItem(translatePreference, enabled ? "1" : "0");
      nextBook = 0;
      const logRoot = elTraceList?.querySelector<HTMLElement>(".decision-log");
      if (logRoot) bookKeys.delete(logRoot);
      if (traceFilter === "decisions") void refreshBook(desiredTraceScope() ?? "*");
    };
    elTraceAutoTranslate.addEventListener("change", () => {
      if (!elTraceAutoTranslate.checked) return enableTranslation(false);
      elTraceAutoTranslate.checked = false;
      showConfirmDialog(translateNotice + "以后每次展开时，自动将这段文字发送至微软必应翻译？本设备可随时关闭。", () => enableTranslation(true));
    });
  }
  const cotRawTexts = new Map<string, string>();
  const cotTranslations = new Map<string, { state: "loading" | "done" | "error"; text?: string; error?: string }>();
  const cotShowOriginal = new Set<string>();
  function needsZhTranslate(text: string): boolean {
    const letters = text.match(/[A-Za-z]/g)?.length ?? 0;
    if (letters < 16) return false;
    const han = text.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
    return han === 0 || han / (han + letters) < 0.45;
  }
  async function requestCotTranslation(key: string, text: string): Promise<void> {
    const cur = cotTranslations.get(key);
    if (cur && (cur.state === "loading" || cur.state === "done")) return;
    cotTranslations.set(key, { state: "loading" });
    nextBook = 0;
    const lr0 = elTraceList?.querySelector<HTMLElement>(".decision-log");
    if (lr0) bookKeys.delete(lr0);
    if (traceFilter === "decisions") void refreshBook(desiredTraceScope() ?? "*");
    try {
      const res = await apiFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, target: "zh" }),
      });
      const out = (await res.json()) as { ok?: boolean; text?: string; error?: string };
      if (out?.ok && typeof out.text === "string" && out.text.trim()) {
        cotTranslations.set(key, { state: "done", text: out.text });
        cotShowOriginal.delete(key);
      } else {
        cotTranslations.set(key, { state: "error", error: out?.error || "翻译失败" });
      }
    } catch {
      cotTranslations.set(key, { state: "error", error: "翻译服务暂不可用" });
    }
    nextBook = 0;
    const logRoot = elTraceList?.querySelector<HTMLElement>(".decision-log");
    if (logRoot) bookKeys.delete(logRoot);
    if (traceFilter === "decisions") void refreshBook(desiredTraceScope() ?? "*");
  }
  elTraceList?.addEventListener("toggle", (ev) => {
    const det = ev.target as HTMLDetailsElement | null;
    if (!det || det.tagName !== "DETAILS" || !det.open) return;
    const k = det.id;
    const raw = cotRawTexts.get(k);
    if (raw && autoTranslateCot && needsZhTranslate(raw) && !cotTranslations.has(k)) {
      void requestCotTranslation(k, raw);
    }
  }, true);
  elTraceList?.addEventListener("click", (ev) => {
    const btn = (ev.target as Element | null)?.closest<HTMLButtonElement>("button[data-cot-act]");
    if (!btn) return;
    ev.preventDefault();
    const k = btn.dataset.cotKey || "";
    const act = btn.dataset.cotAct || "";
    if (act === "toggle") {
      if (cotShowOriginal.has(k)) cotShowOriginal.delete(k);
      else cotShowOriginal.add(k);
      nextBook = 0;
      const logRoot = elTraceList?.querySelector<HTMLElement>(".decision-log");
      if (logRoot) bookKeys.delete(logRoot);
      void refreshBook(desiredTraceScope() ?? "*");
    } else if (act === "translate") {
      const raw = cotRawTexts.get(k);
      if (raw) {
        const translate = () => {
          cotTranslations.delete(k);
          void requestCotTranslation(k, raw);
        };
        if (autoTranslateCot) translate();
        else showConfirmDialog(translateNotice + "仅将这一段发送至微软必应翻译？", translate);
      }
    }
  });
  let checkingBook = false, nextBook = 0;
  async function refreshBook(id: string) {
    const body = elTraceList!;
    if (body.firstElementChild?.getAttribute("data-book") !== id) {
      body.innerHTML = '<div class="decision-log">正在翻阅…</div>';
      body.firstElementChild!.setAttribute("data-book",id);
      nextBook = 0;
    }
    if (checkingBook || Date.now() < nextBook) return;
    checkingBook = true;
    nextBook = Date.now() + 1600;
    const root = body.firstElementChild as HTMLElement;
    try {
      const res = await apiFetch("/api/decisions?bot="+encodeURIComponent(id),{cache:"no-store"});
      if (!res.ok) throw Error();
      const data: import("../src/server/decision-book.ts").DecisionEntry[] = await res.json();
      const cutoff = Math.floor(smoothTime ?? latestState?.time ?? 0);
      if (!root.isConnected || traceFilter !== "decisions") return;
      const rows = data.filter(r=>r.id>clearedBook).reverse();
      if(!data.length && traceEntries.length && !traceEntries.every(e=>e.seq<=traceClearedSeq)){
        document.querySelector<HTMLButtonElement>('[data-trace-filter="all"]')?.click();
        return;
      }
      const steps:{at:number; html:string}[]=[];
      const open = new Set(Array.from(root.querySelectorAll("details[open]"), d=>d.id));
      const esc = escapeHtml;
      const actions:Record<string,string>={eat:"进食",go:"前往",visit:"到访",reply_user:"回复",reply_resident:"回话",look:"观察",talk:"交谈",done:"收尾",fish:"钓鱼",sleep:"睡觉",nap:"小憩",give:"赠送",plant:"播种",water:"浇水",till:"开垦",harvest:"收获",mine:"下矿",forage:"采集",craft:"制作",ship:"出货",take:"取出",store:"存放",see:"查看",wardrobe:"换装",watch_tv:"看电视",joint_plan:"共同计划",personal_goal:"个人目标",search_memory:"查找记忆",expand_memory:"回忆",read_note:"读便笺",write_note:"记便笺",shared_activity:"共同活动",complete_commitment:"履约",reflect_relationship:"回顾关系"};
      for (const r of rows) {
        const line=(suffix:string,at:number,label:string,brief:string,detail:string,flag="")=>{
          const key="step-"+r.id+"-"+suffix;
          steps.push({at,html:`<details id="${key}" ${open.has(key)?"open":""}>
            <summary><small>${formatClock(at)} ${esc(r.name)}</small> <span>${esc(label)}</span> <i>${esc(brief.slice(0,36))}${brief.length>36?"…":""}</i> <b>${esc(flag)}</b></summary>
            <pre class="${brief===detail?"prose":""}">${esc(detail)}</pre></details>`});
        };
        const u=r.usage;
        const scene=formatMapLabel(r.map)+" · "+(WEATHER_LABEL[r.weather]??r.weather)+" · "+r.scene;
        line("state",r.time,"状态",formatMapLabel(r.map)+" · "+r.scene.split(" · ").slice(1,3).join(" · "),
          "第 "+r.day+" 天 · "+scene+"\n"+r.model+" · "+r.status+(r.ms===undefined?"":" · "+r.ms+" ms")+
          (u?"\nToken 输入 "+u.promptTokens+" · 输出 "+u.completionTokens+" · 推理 "+(u.reasoningTokens??"—")+" · 缓存 "+(u.cachedPromptTokens??"—"):""),
          r.ms===undefined?"思考中…":r.status==="请求失败"?"请求失败":"");
        if(r.summary) {
          const key = "step-" + r.id + "-summary";
          cotRawTexts.set(key, r.summary);
          const foreign = needsZhTranslate(r.summary);
          const tr = cotTranslations.get(key);
          const isOpen = open.has(key);
          if (foreign && isOpen && autoTranslateCot && !tr) {
            void requestCotTranslation(key, r.summary);
          }
          let barHtml = "";
          let bodyText = r.summary;
          if (foreign) {
            if (tr?.state === "loading") {
              barHtml = '<div class="cot-bar"><span class="cot-note">正在翻译思考过程…</span></div>';
            } else if (tr?.state === "done" && tr.text) {
              const showOrig = cotShowOriginal.has(key);
              bodyText = showOrig ? r.summary : tr.text;
              barHtml = `<div class="cot-bar"><button type="button" class="cot-btn" data-cot-act="toggle" data-cot-key="${key}">${showOrig ? "查看译文" : "查看原文"}</button></div>`;
            } else if (tr?.state === "error") {
              barHtml = `<div class="cot-bar"><button type="button" class="cot-btn" data-cot-act="translate" data-cot-key="${key}">重试翻译</button><span class="cot-note">${esc(tr.error || "翻译失败")}</span></div>`;
            } else {
              barHtml = `<div class="cot-bar"><button type="button" class="cot-btn" data-cot-act="translate" data-cot-key="${key}">翻译成中文</button></div>`;
            }
          }
          const preview = (tr?.state === "done" && tr.text && !cotShowOriginal.has(key)) ? tr.text : r.summary;
          steps.push({
            at: r.time,
            html: `<details id="${key}" ${isOpen ? "open" : ""}>
              <summary><small>${formatClock(r.time)} ${esc(r.name)}</small> <span>思考</span> <i>${esc(preview.slice(0, 36))}${preview.length > 36 ? "…" : ""}</i> <b></b></summary>
              ${barHtml}<pre class="prose">${esc(bodyText)}</pre></details>`,
          });
        }
        if(r.text) line("text",r.time,"碎碎念",r.text,r.text);
        r.calls.forEach((c,i)=>{
          const verb=c.name==="visit"?({buy:"购买",sell:"出售",browse:"查看",upgrade:"升级"} as Record<string,string>)[c.action]:
            c.name==="eat"&&/饮|茶|咖啡|果汁/.test(c.target)?"饮用":undefined;
          line(String(i),c.at??r.time,verb??actions[c.name]??c.name,c.target,c.name+" "+c.args+"\n"+(c.result??"尚无执行结果"),
            c.result?.startsWith("失败")?"未成功":c.change??"");
        });
      }
      const visible=steps.filter(s=>traceShowFuture||s.at<=cutoff).sort((a,b)=>a.at-b.at);
      const html=visible.map(s=>s.html).join("") || "<p>等待居民的下一次行动…</p>";
      if(bookKeys.get(root)===html)return;
      bookKeys.set(root,html);
      const follow=body.scrollHeight-body.clientHeight-body.scrollTop<42;
      const anchor=Array.from(root.children).find(e=>e.getBoundingClientRect().bottom>body.getBoundingClientRect().top);
      const top=anchor?.getBoundingClientRect().top;
      root.innerHTML=html;
      if(follow) body.scrollTop=body.scrollHeight;
      else if(anchor?.id && top!==undefined) body.scrollTop+=(document.getElementById(anchor.id)?.getBoundingClientRect().top??top)-top;
      for(const row of rows) latestBook=Math.max(latestBook,row.id);
    } catch { root.textContent = "暂时无法读取决策记录。"; bookKeys.delete(root); }
    finally { checkingBook=false; }
  }
  const bookKeys = new WeakMap<HTMLElement,string>();
  let clearedBook=0, latestBook=0;
  async function previewChat() {
    if (traceFilter==="decisions" && elTraceDrawer?.classList.contains("open")) void refreshBook(desiredTraceScope() ?? "*");
    const opened = elChatDrawer?.classList.contains("open");
    if (opened || decisionTab.hidden) {
      try {
        const res = await apiFetch("/api/decisions",{cache:"no-store"});
        if (res.status===403) {
          draftBox.hidden=true;
          decisionTab.hidden=true;
          if(traceFilter==="decisions") document.querySelector<HTMLButtonElement>('[data-trace-filter="all"]')?.click();
          return;
        }
        if (!res.ok) throw Error();
        const drafts: {botId:string;name:string;text:string}[] = await res.json();
        if(decisionTab.hidden) {
          decisionTab.hidden=false;
          if(traceFilter==="all") decisionTab.click();
        }
        const scope = desiredChatScope();
        draftBox.textContent=drafts.filter(d=>scope==="all"||d.botId===scope).map(d=>d.name+" 正在回复："+d.text).join("\n");
        draftBox.hidden=!draftBox.textContent;
        draftBox.scrollTop=draftBox.scrollHeight;
      } catch { draftBox.hidden=true; }
    } else draftBox.hidden=true;
    setTimeout(previewChat,opened ? 200 : 1200);
  }
  void previewChat();

  function renderBotDetailModalContent(): void {
    if (!elBotDetailBody) return;
    const st = latestState;
    const bot = getActiveBot(st ?? undefined);
    if (elBotDetailTitle) {
      elBotDetailTitle.textContent = `${bot?.name ?? "农场居民"} · 手账档案`;
    }
    if (!st || !bot) {
      elBotDetailBody.innerHTML = `<div class="muted">等待居民数据加载…</div>`;
      return;
    }

    if (activeBotDetailTab === "actions") {
      const lm = bot.liveMine;
      const mp = lm?.report ?? bot.minePlayback;
      const mineCardHtml = mp
        ? `<div class="hb-card" style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px">
            <div><div class="hb-card-top"><span>${lm ? "🔴 实时探险" : "⛏"} ${mp.floor===0?escapeHtml(mp.zone):"第 "+mp.floor+" 层"} · ${escapeHtml(mp.floorName || "矿洞探险")}</span></div><div class="hb-card-sub">${lm ? "正在井下探险，可实时进入围观" : `第 ${mp.day} 天 ${escapeHtml(formatClock(mp.time))} · ${mp.floor===0?"现场回顾":mp.victory ? "探险胜利" : "负伤撤回"}`}</div></div>
            <button type="button" class="hud-btn" data-open-mine-playback="${escapeHtml(bot.id)}" data-live-mine="${lm ? "1" : "0"}">${lm ? "实时围观" : "探险记录"}</button>
          </div>`
        : "";
      const items = (st.recentActions ?? []).filter(a => a.botId === bot.id || (!a.botId && st.bots.length === 1)).slice(0, 16);
      const openLogs=new Set(Array.from(elBotDetailBody.querySelectorAll("details[open][data-log]"),el=>el.getAttribute("data-log")));
      const disclosure=(key:string)=>{
        const id=escapeHtml(bot.id+":"+key);
        return '<details data-log="'+id+'" '+(openLogs.has(bot.id+":"+key)?"open":"")+'>';
      };
      const journal=bot.mineLog?.length?disclosure("mine")+
        '<summary class="hb-sec-title" style="cursor:pointer">矿洞日志 · '+bot.mineLog.length+' 条 ▾</summary><div class="bd-diary-list">'+
        bot.mineLog.slice().reverse().map(row=>
          '<article class="bd-diary-entry"><div class="bd-diary-day">第 '+row.day+' 天　'+formatClock(row.time)+'</div>'+
          '<div class="bd-diary-text">'+escapeHtml(row.summary)+'</div>'+
          (row.note?'<div class="bd-diary-text" style="margin-top:6px">'+escapeHtml(row.note)+'</div>':'')+
          (row.rounds?.length?disclosure(String(row.time))+'<summary style="cursor:pointer">逐回合战报</summary><div class="bd-diary-text">'+row.rounds.map(s=>escapeHtml(s)).join("<br>")+'</div></details>':'')+
          '</article>').join("")+'</div></details>':'';
      const place=st.dreamRooms?.some(r=>r.people.some(p=>p.id===bot.id))?"世界树":st.mineRooms?.some(r=>r.people.some(p=>p.id===bot.id))?"矿洞":"";
      const observe=place?'<button class="hud-btn" data-watch-room="'+escapeHtml(bot.id)+'">'+place+' · 实时围观</button>':"";
      const dreamLog=bot.dreamLog?.length ? disclosure("dream")+
        '<summary class="hb-sec-title" style="cursor:pointer">年轮之梦 · '+bot.dreamLog.length+' 条 ▾</summary><div class="bd-diary-list">'+
        bot.dreamLog.slice().reverse().map((row,i)=>{
          const start=row.text.search(/第\d+回合：/);
          const text=start<0?row.text:row.text.slice(0,start);
          const rounds=start<0?"":disclosure("dream:"+row.day+":"+(bot.dreamLog!.length-i))+
            '<summary style="cursor:pointer">逐回合战报与结算</summary><div class="bd-diary-text">'+
            escapeHtml(row.text.slice(start)).replace(/ (?=第\d+回合：)/g,"<br>")+'</div></details>';
          return '<article class="bd-diary-entry"><div class="bd-diary-day">第 '+row.day+' 天</div><div class="bd-diary-text">'+(text.startsWith("换得「")?dreamMarkup(text):escapeHtml(text))+
            '</div>'+rounds+'</article>';
        }).join("")+'</div></details>':"";
      const notes=bot.dreamNotes?.length?disclosure("dreamNotes")+
        '<summary class="hb-sec-title" style="cursor:pointer">探索手记 ▾</summary><div class="bd-diary-list">'+
        bot.dreamNotes.slice().reverse().map(row=>{
          const heading=[row.bookmarked?"★":"", "第 "+row.day+" 天",row.position,...row.companions].filter(Boolean).join(" · ");
          const build=[...row.blessings??[],...row.relics??[],...row.drinks??[]].join("、");
          return '<article class="bd-diary-entry"><div class="bd-diary-day">'+escapeHtml(heading)+'</div><div class="bd-diary-text">'+
            escapeHtml(row.text)+'</div><div class="hb-card-sub">'+dreamMarkup(build)+(build&&row.result?" · ":"")+escapeHtml(row.result??"")+'</div></article>';
        }).join("")+'</div></details>':"";
      const dreamButton=bot.dreamRoute?.length?'<button class="hud-btn" data-dream-replay="'+escapeHtml(bot.id)+'">世界树 · 探险回顾</button>':"";
      elBotDetailBody.innerHTML = observe + dreamButton + mineCardHtml + journal + dreamLog + notes + (items.length
        ? `<div class="bd-timeline">${items
            .map(
              (a) => `<div class="bd-timeline-item">
                <div class="bd-timeline-time">${escapeHtml(formatClock(a.at))}</div>
                <div class="bd-timeline-text">${escapeHtml(a.desc || a.type)}</div>
              </div>`,
            )
            .join("")}</div>`
        : observe || mineCardHtml || journal || dreamLog || notes ? "" : `<div class="hb-card-sub">等待新的农事与生活记录…</div>`);
    } else if (activeBotDetailTab === "bag") {
      const shippingTotal = (st.shippingBin ?? []).reduce(
        (sum, item) => sum + ((item as { subtotal?: number }).subtotal ?? 0),
        0,
      );
      const containers = [
        { title: "随身行囊", bag: bot.bag ?? [], cap: bot.bagCapacity ?? 16, pill: bot.bagSlots===undefined?null:`${bot.bagSlots}/${bot.bagCapacity??16} 格 · 含素材袋` },
        { title: "共享储物箱", bag: st.chest ?? [], cap: st.chestCapacity ?? 36, pill: null as string | null },
        {
          title: "农场出货箱",
          bag: st.shippingBin ?? [],
          cap: null,
          pill: (st.shippingBin?.length ?? 0) > 0
            ? `${st.shippingBin!.length} 组 · 预计 ${shippingTotal} G`
            : "0 组",
        },
      ];
      elBotDetailBody.innerHTML = containers.map(({ title, bag, cap, pill }) => {
        const slotsHtml = bag.length
          ? `<div class="bd-bag-grid">${bag
              .map((item) => {
                const q = (item as { quality?: number }).quality ?? 0;
                const starTxt = q > 0 ? `${"★".repeat(Math.min(5, q))}` : "";
                const stack = item as { subtotal?: number; nonSellable?: boolean };
                return `<button type="button" class="bd-bag-slot" data-bd-item-id="${escapeHtml(item.id ?? "")}" data-bd-item-name="${escapeHtml(item.name)}" data-bd-item-kind="${escapeHtml(item.kind ?? "item")}" data-bd-item-count="${item.count}"
                  data-quality="${q}" data-subtotal="${stack.subtotal ?? -1}" data-restricted="${!!stack.nonSellable}">
                  ${starTxt ? `<span class="bd-bag-star">${starTxt}</span>` : ""}
                  <span class="bd-bag-qty">×${item.count}</span>
                  ${renderItemIconHtml({ id: item.id, kind: item.kind, name: item.name, size: 36 })}
                  <span class="bd-bag-name">${escapeHtml(item.name)}</span>
                </button>`;
              })
              .join("")}</div>`
          : `<div class="hb-card-sub">暂无物品</div>`;
        return `
          <div class="hb-section">
            <div class="hb-sec-title"><span>${title}</span><span class="hb-pill">${pill ?? (cap === null ? bag.length + " 组" : bag.length + " / " + cap + " 格")}</span></div>
            ${slotsHtml}
          </div>
        `;
      }).join("");
    } else if (activeBotDetailTab === "relations") {
      const rels = (bot.relationships ?? []).slice().sort((a, b) => b.affinity - a.affinity);
      elBotDetailBody.innerHTML = rels.length
        ? `<div class="bd-bond-grid">${rels
            .map((r) => {
              const pct = Math.max(0, Math.min(100, Math.round(r.affinity)));
              const isNpc = r.id.startsWith("npc_");
              return `<div class="bd-bond-card">
                <div class="hb-card-top">
                  <span class="bd-bond-who">${isNpc ? `<img class="bd-bond-avatar" src="/assets/npcs/avatars/${escapeHtml(r.id)}.webp?v=3" alt="" loading="lazy" onerror="this.style.display='none'" />` : ""}${escapeHtml(r.name)}</span>
                  <span class="hb-pill${r.affinity >= 60 ? " done" : ""}">好感 ${r.affinity}</span>
                </div>
                <div class="hb-progress-track"><div class="hb-progress-fill" style="width:${pct}%"></div></div>
                <div class="hb-card-sub">交流 ${r.familiarity ?? 0} 次</div>
              </div>`;
            })
            .join("")}</div>`
        : `<div class="hb-card-sub">尚未与镇民或伙伴建立深厚往来</div>`;
    } else if (activeBotDetailTab === "commitments") {
      showJournal(elBotDetailBody,bot,st.day);
    } else {
      const opened = elBotDetailBody.querySelector<HTMLDetailsElement>("details")?.open;
      const entries = (bot.diary ?? []).slice().reverse();
      elBotDetailBody.innerHTML = entries.length
        ? `<div class="bd-diary-list">${entries
            .map(
              (d) => `<article class="bd-diary-entry">
                <div class="bd-diary-day">第 ${d.day} 天 · 随记</div>
                <div class="bd-diary-text">${escapeHtml(d.text)}</div>
              </article>`,
            )
            .join("")}</div>`
        : `<div class="hb-card-sub">日记本还没有写下第一页</div>`;
      if (bot.growth?.length) {
        const rows = bot.growth.slice().reverse().map(m => `<article class="bd-diary-entry">
          <div class="bd-diary-day">第 ${m.day} 天 · ${escapeHtml(m.kind)} · ${escapeHtml(m.topic)}${m.end ? " · 已"+escapeHtml(m.end) : ""}</div>
          <div class="bd-diary-text">${escapeHtml(m.text)}</div></article>`).join("");
        elBotDetailBody.insertAdjacentHTML("afterbegin", `<details ${opened?"open":""} class="hb-section"><summary class="hb-sec-title" style="cursor:pointer">个人档案 · ${escapeHtml(bot.name)}　▾</summary><div class="bd-diary-list">${rows}</div></details>`);
      }
    }
  }

  function openBotDetailModal(tab: BotDetailTab): void {
    activeBotDetailTab = tab;
    document.querySelectorAll<HTMLButtonElement>("[data-bdtab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.bdtab === tab);
    });
    setMapPopoverOpen(false);
    setHandbookOpen(false);
    if (elBotDetailModal) {
      elBotDetailModal.classList.add("open");
      elBotDetailModal.setAttribute("aria-hidden", "false");
    }
    renderBotDetailModalContent();
    journal.page(elBotDetailBody);
  }

  function closeBotDetailModal(): void {
    if (!elBotDetailModal) return;
    elBotDetailModal.classList.remove("open");
    elBotDetailModal.setAttribute("aria-hidden", "true");
  }

  document.querySelectorAll<HTMLButtonElement>("[data-bot-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.botModal as BotDetailTab | undefined;
      if (tab) openBotDetailModal(tab);
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-bdtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.bdtab as BotDetailTab | undefined;
      if (!tab || tab === activeBotDetailTab) return;
      const backwards = btn.matches(":has(~ .active)");
      activeBotDetailTab = tab;
      document.querySelectorAll<HTMLButtonElement>("[data-bdtab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.bdtab === tab);
      });
      renderBotDetailModalContent();
      if (elBotDetailBody) elBotDetailBody.scrollTop = 0;
      journal.page(elBotDetailBody, backwards);
    });
  });
  elBotDetailClose?.addEventListener("click", closeBotDetailModal);
  onBackdropClick(elBotDetailModal, () => closeBotDetailModal());
  elBotDetailBody?.addEventListener("click", (e) => {
    const slot = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-bd-item-id]");
    if (!slot) return;
    const id = slot.dataset.bdItemId ?? "";
    const name = slot.dataset.bdItemName ?? id;
    const kind = slot.dataset.bdItemKind ?? "item";
    const count = Number(slot.dataset.bdItemCount ?? "1");
    if (id && typeof openItemShowcase === "function") {
      const subtotal = Number(slot.dataset.subtotal);
      openItemShowcase({ id, name, kind, count, quality: Number(slot.dataset.quality),
        nonSellable: slot.dataset.restricted === "true", ...(subtotal >= 0 ? { subtotal } : {}) });
    }
  });

  const cachedScene3dKeys = new Set<string>();
  let scene3dCacheLoaded = false;
  let scene3dCaptureTimer: number | null = null;

  function scene3dKeyFor(mapId: ViewMode, season: string): string {
    if (mapId === "mine" || mapId === "house" || isInteriorMapId(mapId)) {
      return mapId;
    }
    return `${mapId}_${season || "spring"}`;
  }

  async function ensureScene3dCacheIndex(): Promise<void> {
    if (pairedView) return;
    if (scene3dCacheLoaded) return;
    scene3dCacheLoaded = true;
    try {
      const res = await apiFetch("/api/scene-snapshots", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; keys?: string[] };
      if (data.ok && Array.isArray(data.keys)) {
        for (const k of data.keys) cachedScene3dKeys.add(k);
      }
    } catch {
      scene3dCacheLoaded = false;
    }
  }

  async function syncScene3dSnapshotNow(mapId: ViewMode, force = false): Promise<boolean> {
    if (pairedView) return false;
    const season = latestState?.season ?? "spring";
    await ensureScene3dCacheIndex();
    const key = scene3dKeyFor(mapId, season);
    if (!force && cachedScene3dKeys.has(key)) return true;
    const dataUrl = renderer.captureScene3dPng(mapId);
    if (!dataUrl) return false;
    try {
      const res = await apiFetch("/api/scene-snapshots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ map: mapId, season, dataUrl }),
      });
      if (!res.ok) return false;
      cachedScene3dKeys.add(key);
      return true;
    } catch {
      return false;
    }
  }

  function scheduleScene3dCache(mapId: ViewMode, force = false): void {
    if (scene3dCaptureTimer !== null) {
      window.clearTimeout(scene3dCaptureTimer);
    }
    scene3dCaptureTimer = window.setTimeout(() => {
      scene3dCaptureTimer = null;
      void syncScene3dSnapshotNow(mapId, force);
    }, 1200);
  }

  const viewFadeVeil = document.createElement("div");
  viewFadeVeil.id = "scene-fade-veil";
  viewFadeVeil.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:880;background:#1e1610;opacity:0;transition:opacity 220ms ease;";
  document.body.appendChild(viewFadeVeil);
  let fadeTimer: number | null = null;
  const triggerViewTransition = (): void => {
    if (fadeTimer !== null) window.clearTimeout(fadeTimer);
    viewFadeVeil.style.transition = "none";
    viewFadeVeil.style.opacity = "0.42";
    void viewFadeVeil.offsetWidth;
    viewFadeVeil.style.transition = "opacity 240ms ease";
    viewFadeVeil.style.opacity = "0";
    fadeTimer = window.setTimeout(() => { fadeTimer = null; }, 260);
  };

  const switchViewMode = (
    mode: ViewMode,
    silent = false,
    opts?: { fromAutoFollow?: boolean },
  ) => {
    if (document.body.classList.contains("title-active")) return;
    const prevMode = renderer.getViewMode();
    if (!opts?.fromAutoFollow) {
      setFollow(false);
      pinnedViewByUser = true;
    }
    if (mode === "mine") {
      // 矿洞舞台由 renderer.mineScene 管理
    } else if (isInteriorMapId(mode)) {
      if (!interiorBlueprints.has(mode)) {
        if (!interiorsLoaded && !interiorsLoading && !interiorsUnsupported) {
          void loadInteriors();
        }
        void loadSingleInterior(mode);
      }
    } else if (mode !== "farm" && mode !== "north_annex" && !mapApplied[mode]) {
      void loadMapBlueprint(mode);
    }
    if (prevMode !== mode) {
      triggerViewTransition();
      if (isInteriorMapId(prevMode) || isInteriorMapId(mode)) {
        soundscape.playFoley("door");
      }
    }
    renderer.setViewMode(mode);
    soundscape.updateScene({
      map: mode,
      weather: latestState?.weather?.type ?? "sunny",
      hour: ((latestState?.time ?? 360) % 1440) / 60,
      season: latestState?.season ?? "spring",
      isIndoor: isInteriorMapId(mode),
      hasChickens: latestState?.livestock?.animals.some(a => a.kind === "chicken"),
      busySquare: isSquareBusy(latestState?.calendar),
    });
    scheduleScene3dCache(mode);
    document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((b) => {
      b.classList.toggle("active", (b.dataset.view ?? "farm") === mode);
    });
    setMapPopoverOpen(false);
    updateInteriorHud(mode);
    elPlotTip.classList.remove("show");
    if (!silent) {
      const label =
        mode === "mine"
          ? watchMine?(watchMine.site?.startsWith("dream:")?"年轮之梦围观":"矿洞围观"):
            document.body.classList.contains("watching-expedition")?(dreamReplay?"年轮之梦回顾":"探险回顾"):
            isWorldTreeZone(renderer.mineScene.getHudState().demoZone)?"年轮之梦":"矿洞探险"
          : isInteriorMapId(mode)
            ? `${getInteriorDisplayName(mode)}（室内）`
            : VIEW_LABELS[mode];
      showToast(`已切换至：${label}`);
    }
    // 若角色工坊正打开着，切换视图后立即刷新试衣预览位与相机聚焦，避免对着空场景
    if (elCharDrawer.classList.contains("open")) {
      applyStudioPreviewFocus();
    }
    // 若左下角正停留在「镇民」页签，立即按新地图重排置顶
    if (activeBotTab === "npcs" && latestState) {
      renderBotTabContent(latestState, getActiveBot(latestState));
    }
  };

  const exitInterior = (): void => {
    const curView = renderer.getViewMode();
    if (!isInteriorMapId(curView)) return;
    const bp = interiorBlueprints.get(curView) ?? renderer.getInteriorBlueprint(curView);
    if (bp?.parentInterior) {
      switchViewMode(bp.parentInterior);
      return;
    }
    const parent: OutdoorViewMode = bp?.parentMap ?? (curView === "house" ? "farm" : "town");
    switchViewMode(parent);
  };

  const catchupCard = createCatchupCard({
    scope: getConnectionConfig().apiBase || window.location.origin,
    fetchCatchup: async (cursor) => {
      const res = await apiFetch("/api/catchup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cursor }),
      });
      return res.json();
    },
    onFocusTarget: (target) => {
      if (target.botId) {
        selectedBotId = target.botId;
      }
      const nextMap = mapIdToViewMode(target.position.map as BotMapId);
      switchViewMode(nextMap);
      renderer.cameraCtrl.focusAt(target.position.x, target.position.y);
    },
  });

  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = (btn.dataset.view ?? "farm") as OutdoorViewMode;
      switchViewMode(mode);
    });
  });

  elSelectInterior?.addEventListener("change", () => {
    const val = elSelectInterior.value;
    if (!val || !isInteriorMapId(val)) return;
    switchViewMode(val);
  });

  function isSquareBusy(calendar?: ApiCalendarSnapshot): boolean {
    return Boolean(calendar?.weekendMarket.activeNow ||
      (calendar?.festival?.activeNow && calendar.festival.map === "town"));
  }

  const soundscape = createSoundscape();
  const journal = createJournalMotion(soundscape.playFoley);
  renderer.characters.actionCues.onSound = kind => {
    if (!document.hidden && serverStarted) soundscape.playFoley(kind);
  };
  const elBtnAudioToggle = document.getElementById("btn-audio-toggle") as HTMLButtonElement | null;
  const elAudioToggleIcon = document.getElementById("audio-toggle-icon");
  const syncAudioIcon = (): void => {
    const p = soundscape.getPrefs();
    if (elAudioToggleIcon) elAudioToggleIcon.textContent = p.muted ? "🔇" : "🔊";
    elBtnAudioToggle?.classList.toggle("active", !p.muted);
  };
  syncAudioIcon();

  let audioPopover: HTMLDivElement | null = null;
  const toggleAudioPopover = (): void => {
    if (audioPopover) {
      audioPopover.remove();
      audioPopover = null;
      return;
    }
    const pop = document.createElement("div");
    pop.style.cssText =
      "position:fixed;top:58px;right:18px;z-index:1200;width:230px;padding:12px 14px;border-radius:12px;background:rgba(52,35,22,0.96);border:2px solid #8a623c;color:#f6e7cc;box-shadow:0 12px 28px rgba(0,0,0,0.42);display:flex;flex-direction:column;gap:10px;font-size:12px;";
    const prefs = soundscape.getPrefs();
    const mkRow = (label: string, val: number, onChange: (v: number) => void): HTMLElement => {
      const row = document.createElement("label");
      row.style.cssText = "display:flex;flex-direction:column;gap:4px;";
      const span = document.createElement("span");
      span.textContent = `${label}：${Math.round(val * 100)}%`;
      const range = document.createElement("input");
      range.type = "range";
      range.min = "0";
      range.max = "100";
      range.value = String(Math.round(val * 100));
      range.addEventListener("input", () => {
        const next = Number(range.value) / 100;
        span.textContent = `${label}：${Math.round(next * 100)}%`;
        onChange(next);
        syncAudioIcon();
      });
      row.append(span, range);
      return row;
    };
    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.className = "hud-btn";
    muteBtn.textContent = prefs.muted ? "🔊 取消静音" : "🔇 一键静音";
    muteBtn.addEventListener("click", () => {
      const muted = soundscape.toggleMute();
      muteBtn.textContent = muted ? "🔊 取消静音" : "🔇 一键静音";
      syncAudioIcon();
    });
    pop.append(
      mkRow("环境声场", prefs.ambienceVol, (v) => soundscape.setPrefs({ ambienceVol: v, muted: false })),
      mkRow("动作音效", prefs.foleyVol, (v) => { soundscape.setPrefs({ foleyVol: v, muted: false }); soundscape.playFoley("bubble"); }),
      muteBtn,
    );
    document.body.appendChild(pop);
    audioPopover = pop;
  };
  elBtnAudioToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleAudioPopover();
  });
  elBtnAudioToggle?.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    soundscape.toggleMute();
    syncAudioIcon();
  });
  document.addEventListener("pointerdown", (e) => {
    if (audioPopover && !audioPopover.contains(e.target as Node) && e.target !== elBtnAudioToggle) {
      audioPopover.remove();
      audioPopover = null;
    }
  });

  const photoMode = createPhotoMode({
    captureFrame: () => renderer.captureFrameDataUrl(),
    getMeta: () => {
      const mode = renderer.getViewMode();
      return {
        townName: "拉拉米山谷",
        day: latestState?.day ?? 1,
        season: latestState?.season ?? "spring",
        weather: latestState?.weather?.type ?? "sunny",
        locationLabel: isInteriorMapId(mode) ? `${getInteriorDisplayName(mode)}（室内）` : (NPC_MAP_CN[mode] ?? mode),
      };
    },
    onShutter: () => soundscape.playFoley("shutter"),
    onNotify: (msg) => showToast(msg),
  });
  document.getElementById("btn-photo-mode")?.addEventListener("click", () => {
    photoMode.toggle();
  });

  document.getElementById("btn-catchup-digest")?.addEventListener("click", () => {
    soundscape.playFoley("page");
    catchupCard.openManual();
  });

  elBtnExitInterior?.addEventListener("click", () => {
    soundscape.playFoley("door");
    exitInterior();
  });

  function explorers(tree:boolean){
    const rooms=tree?latestState?.dreamRooms:latestState?.mineRooms;
    return [...new Set(rooms?.flatMap(r=>r.people.map(p=>p.id)))];
  }
  function watchResident(id?:string){
    if(!id||!latestState||!renderer.characters.expeditionIds.has(id))return false;
    if(followEnabled)setFollow(false);
    liveMineBotId=null;
    const cur=renderer.getViewMode();
    if(cur!=="mine")lastNonMineView=cur;
    stopWatching();
    watchMine={bot:id};
    syncMineRoom(latestState);
    if(watchMine)switchViewMode("mine");
    return true;
  }
  const gate=document.createElement("button");
  gate.type="button";
  gate.id="expedition-gate";
  gate.hidden=true;
  gate.style.cssText="position:fixed;z-index:6;transform:translate(-50%,-100%);min-height:38px;padding:5px 12px;border:2px solid #663b1e;border-radius:6px;background:#fff1ce;color:#225d50;font:inherit;white-space:nowrap;box-shadow:0 3px #643a20;cursor:pointer";
  document.body.append(gate);
  gate.onclick=()=>watchResident(gate.dataset.bot);
  const anchor=renderer.cameraCtrl.camera.position.clone();
  const portal={x:0,top:0,bottom:0,radius:0};
  function updateGate(){
    const view=renderer.getViewMode(),tree=view==="forest";
    if((!tree&&view!=="mountain")||document.body.matches(".title-active,.title-pending")||!renderer.characters.expeditionIds.size){
      gate.hidden=true;return;
    }
    const ids=explorers(tree);
    if(!ids.length){gate.hidden=true;return;}
    const rect=mount.getBoundingClientRect();
    anchor.set(tree?35.5:30.5,tree?4:5,tree?27.5:9).project(renderer.cameraCtrl.camera);
    gate.hidden=Math.abs(anchor.x)>1||Math.abs(anchor.y)>1;
    const label=(tree?"入梦":"井下")+" "+ids.length+" 人 · 围观";
    if(gate.textContent!==label)gate.textContent=label;
    gate.dataset.bot=ids.find(id=>id===selectedBotId)??ids[0]!;
    portal.x=rect.left+rect.width*(1+anchor.x)/2;
    portal.top=rect.top+rect.height*(1-anchor.y)/2;
    anchor.set(tree?38:33,0,tree?29:11).project(renderer.cameraCtrl.camera);
    portal.bottom=rect.top+rect.height*(1-anchor.y)/2;
    portal.radius=Math.max(24,Math.abs(rect.left+rect.width*(1+anchor.x)/2-portal.x));
    const pad=gate.offsetWidth/2+8;
    gate.style.left=Math.max(pad,Math.min(innerWidth-pad,portal.x))+"px";
    gate.style.top=Math.max(gate.offsetHeight+8,portal.top+22)+"px";
  }

  elBtnMineView?.addEventListener("click", () => {
    if(watchResident(explorers(false)[0]))return;
    openMinePlaybackForBot();
  });

  elBtnWorldTreeView?.addEventListener("click", () => {
    if(watchResident(explorers(true)[0]))return;
    openMinePlaybackForBot(undefined, "wt_roots");
  });

  elMineNotifyPill?.addEventListener("click", () => {
    if (mineNotifyPending) {
      const target = latestState?.bots?.find((b) => b.id === mineNotifyPending?.botId);
      const isLive = Boolean(mineNotifyPending.live && target?.liveMine);
      openMinePlaybackForBot(target ?? {
        id: mineNotifyPending.botId,
        name: mineNotifyPending.botName,
        x: 0,
        y: 0,
        facing: "down",
        moving: false,
        energy: 100,
        hunger: 100,
        hp: 100,
        wallet: 0,
        activity: "",
        bag: [],
        minePlayback: mineNotifyPending.report,
        appearance: mineNotifyPending.appearance as Record<string, unknown>,
      }, undefined, isLive);
    } else {
      openMinePlaybackForBot();
    }
  });

  elBtnMineReplay?.addEventListener("click", () => {
    renderer.mineScene.replay();
    updateMinePlaybackHud();
  });

  elBtnMineSpeed?.addEventListener("click", () => {
    const previous=mineSpeedMul;
    mineSpeedMul = mineSpeedMul === 1 ? 2 : 1;
    if(journeyTimer!==undefined&&scheduledStep){
      const now=performance.now();
      clearTimeout(journeyTimer);
      if(journeyClock){
        const elapsed=(now-journeyClock.at)/journeyClock.duration;
        journeyClock.duration*=previous/mineSpeedMul;
        journeyClock.at=now-elapsed*journeyClock.duration;
      }
      scheduleJourney(scheduledStep,Math.max(0,dueAt-now)*previous);
      elBtnMineSpeed.textContent=mineSpeedMul+"× 速度";
      return;
    }
    renderer.mineScene.setSpeedMul(mineSpeedMul);
    updateMinePlaybackHud();
  });

  elMineDemoZones?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-mine-demo-zone]");
    const z = btn?.dataset.mineDemoZone as MineZoneKey | undefined;
    if (!z) return;
    openMinePlaybackForBot(undefined, z);
  });

  elBtnMineExit?.addEventListener("click", () => {
    stopWatching();
    liveMineBotId = null;
    renderer.mineScene.setLiveMode(false);
    switchViewMode(lastNonMineView || "farm");
  });
  elBotDetailBody?.addEventListener("click", (e) => {
    const dreamId=(e.target as Element).closest<HTMLElement>("[data-dream-replay]")?.dataset.dreamReplay;
    if(dreamId){
      const bot=latestState?.bots.find(b=>b.id===dreamId);
      if(bot?.dreamRoute?.length)showJourney(bot,true);
      return;
    }
    const id=(e.target as Element).closest<HTMLElement>("[data-watch-room]")?.dataset.watchRoom;
    if(id&&latestState){
      closeBotDetailModal();
      watchResident(id);
      return;
    }
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-open-mine-playback]");
    if (!btn) return;
    const targetId = btn.dataset.openMinePlayback;
    const targetBot = latestState?.bots?.find((b) => b.id === targetId);
    openMinePlaybackForBot(targetBot, undefined, btn.dataset.liveMine === "1");
  });

  elBtnPause.addEventListener("click", async () => {
    try {
      if (latestState?.callAllowance === 0) {
        if (pairedView) showToast("调用次数已用完，请在主机调整。");
        else openManageModal("console");
        return;
      }
      const target = latestState?.running ? "/api/pause" : "/api/resume";
      const res = await apiFetch(target, { method: "POST" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      await pollState();
    } catch {
      showToast("操作失败，请检查后端连接");
    }
  });

  const elBtnSpeedToggle = document.getElementById("btn-speed-toggle") as HTMLButtonElement | null;
  const elSpeedPopover = document.getElementById("speed-debug-popover") as HTMLElement | null;
  const elBtnSpeedClose = document.getElementById("btn-speed-close") as HTMLButtonElement | null;
  const elSpeedToggleLabel = document.getElementById("speed-toggle-label") as HTMLElement | null;
  const SPEED_DEBUG_STORAGE_KEY = "ai_town_speed_debug_open";

  const setSpeedPopoverOpen = (open: boolean) => {
    if (elSpeedPopover) elSpeedPopover.style.display = open ? "flex" : "none";
    elBtnSpeedToggle?.classList.toggle("active", open);
    try {
      window.localStorage.setItem(SPEED_DEBUG_STORAGE_KEY, open ? "1" : "0");
    } catch {
      // 忽略隐私模式存储限制
    }
  };
  try {
    setSpeedPopoverOpen(window.localStorage.getItem(SPEED_DEBUG_STORAGE_KEY) === "1");
  } catch {
    setSpeedPopoverOpen(false);
  }
  elBtnSpeedToggle?.addEventListener("click", () => {
    const isOpen = elSpeedPopover?.style.display !== "none";
    setSpeedPopoverOpen(!isOpen);
  });
  elBtnSpeedClose?.addEventListener("click", () => {
    setSpeedPopoverOpen(false);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-speed]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const val = Number(btn.dataset.speed ?? 8);
      try {
        const res = await apiFetch(`/api/speed?value=${val}`, { method: "POST" });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!res.ok) {
          showToast("切换流速失败");
          return;
        }
        document.querySelectorAll("[data-speed]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (elSpeedToggleLabel) elSpeedToggleLabel.textContent = `${val}×`;
        showToast(`时间流速已切换：${btn.textContent}`);
      } catch {
        showToast("切换流速失败，请检查后端连接");
      }
    });
  });

  let savingWorld = false;
  const quickSave = document.querySelector<HTMLButtonElement>("#btn-save");
  quickSave?.addEventListener("click", async (event) => {
    if (savingWorld || event.detail > 1) return;
    savingWorld = quickSave.disabled = true;
    try {
      // ★ 先把当前外观推给后端（这样存下来的存档里带外观）
      const appSaved = await pushAppearance();

      const res = await apiFetch("/api/save", { method: "POST" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean };
      showToast(!res.ok || !json.ok ? "存档失败" : appSaved ? "已保存当前世界进度" : "进度已保存，外观同步失败，请重试");
    } catch {
      showToast("存档失败，请检查后端连接");
    } finally {
      savingWorld = quickSave.disabled = false;
    }
  });

  document.getElementById("btn-reset-view")?.addEventListener("click", () => {
    renderer.cameraCtrl.resetView();
  });

  document.getElementById("btn-zoom-in")?.addEventListener("click", () => {
    renderer.cameraCtrl.zoomBy(0.84);
  });

  document.getElementById("btn-zoom-out")?.addEventListener("click", () => {
    renderer.cameraCtrl.zoomBy(1.18);
  });

  const focusBot = (botId?: string) => {
    const targetId = botId ?? getActiveBotId();
    if(watchResident(targetId))return;
    const actor = renderer.characters.getActorState(targetId);
    if (!actor) return;
    pinnedViewByUser = false;
    const curView = renderer.getViewMode();
    const targetView = mapIdToViewMode(actor.map);
    if (curView !== targetView) {
      switchViewMode(targetView, true, { fromAutoFollow: true });
    }
    const pos = renderer.characters.getPrimaryPosition(targetId);
    if (pos) {
      const targetZoom = isInteriorMapId(targetView) ? 0.36 : 0.58;
      renderer.cameraCtrl.focusAt(pos.x, pos.y, targetZoom);
    }
  };

  window.addEventListener("valley:locate",event=>{
    const id=(event as CustomEvent<string>).detail;
    if(!latestState?.bots?.some(bot=>bot.id===id)||!renderer.characters.getActorState(id))return;
    selectBot(id);
    focusBot(id);
    if(selectedBotId===id && renderer.characters.getPrimaryPosition(id))event.preventDefault();
  });

  document.getElementById("btn-focus-bot")?.addEventListener("click", () => {
    focusBot();
  });

  document.getElementById("btn-locate-bot")?.addEventListener("click", () => {
    focusBot();
  });

  // 公告栏与独立居民对话卡片折叠/展开
  elCommunityToggle.addEventListener("click", () => {
    elCommunityCard.classList.toggle("collapsed");
  });
  elDialogueToggle?.addEventListener("click", () => {
    elDialogueCard?.classList.toggle("collapsed");
    syncSettlementPanelUI();
  });

  // 左下角居民卡片：4 个子 Tab（动态 / 关系 / 承诺 / 日记）
  document.querySelectorAll<HTMLButtonElement>("[data-bottab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = (btn.dataset.bottab ?? "actions") as BotSubTabId;
      activeBotTab = tab;
      document.querySelectorAll<HTMLButtonElement>("[data-bottab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.bottab === tab);
      });
      if (latestState) {
        renderBotTabContent(latestState, getActiveBot(latestState));
      }
    });
  });

  // 左下角面板事件委托：背包子视图切换、物品 3D 展示、镇民一键定位
  elBotTabPanel.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const bagViewBtn = target.closest<HTMLElement>("[data-bag-subview]");
    if (bagViewBtn) {
      const nextView = bagViewBtn.getAttribute("data-bag-subview") as BagSubView | null;
      if (nextView && (nextView === "bag" || nextView === "chest" || nextView === "shipping")) {
        activeBagSubView = nextView;
        lastBagRenderKey = "";
        if (latestState) {
          renderBotTabContent(latestState, getActiveBot(latestState));
        }
      }
      return;
    }

    const inspectBtn = target.closest<HTMLElement>("[data-inspect-name]");
    if (inspectBtn) {
      const id = inspectBtn.getAttribute("data-inspect-id") || undefined;
      const kind = inspectBtn.getAttribute("data-inspect-kind") || undefined;
      const name = inspectBtn.getAttribute("data-inspect-name") || "物品";
      const count = Number(inspectBtn.getAttribute("data-inspect-count") || "1");
      const quality = Number(inspectBtn.getAttribute("data-inspect-quality") || "0");
      const subtotalRaw = Number(inspectBtn.getAttribute("data-inspect-subtotal") || "-1");
      const source = inspectBtn.getAttribute("data-inspect-source") || undefined;
      openItemShowcase({
        id,
        kind,
        name,
        count: Number.isFinite(count) ? count : 1,
        ...(quality > 0 ? { quality } : {}),
        ...(subtotalRaw >= 0 ? { subtotal: subtotalRaw } : {}),
        nonSellable:inspectBtn.dataset.inspectRestricted==="true",
        ...(source ? { source } : {}),
      });
      return;
    }

    const item = target.closest<HTMLElement>("[data-focus-npc]");
    if (!item) return;
    const npcId = item.getAttribute("data-focus-npc");
    if (!npcId) return;
    const npc = latestState?.npcs?.find((n) => n.id === npcId);
    if (npc?.away) {
      showToast(`${npc.name}正在${npc.away.reason}，预计 ${npc.away.returnsInDays} 天后归港`);
      return;
    }
    focusBot(npcId);
    if (npc) {
      const mapLabel = formatMapLabel(npc.map);
      showToast(`已定位至：${npc.name}（${mapLabel}）`);
    }
  });

  // 左下角居民切换药丸栏（事件委托，兼容动态新增居民）
  elBotPills.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement | null)?.closest("button");
    if (!target) return;
    if (target.id === "btn-open-add-bot") {
      openAddBotModal();
      return;
    }
    const botId = target.getAttribute("data-select-bot");
    if (botId) {
      selectBot(botId);
      watchResident(botId);
    }
  });

  // 光影预览条（自动 / 晨曦 / 正午 / 夕照 / 月夜）
  mountLightSwitch(renderer);
  document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = (btn.dataset.light ?? "auto") as LightingPreset;
      currentLightPreset = preset;
      renderer.setLightingPreset(preset);
      document.querySelectorAll("[data-light]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      syncHudDarkTheme();
      elLightingPillBar?.classList.add("collapsed");
    });
  });

  // ---------- 独立 3D 试衣间弹窗 ----------
  const elCharDrawer = document.getElementById("char-drawer")!;
  journal.bindCloset(elCharDrawer);
  const elCharPreviewHost = document.getElementById("char-preview-host") as HTMLElement | null;
  const studioPreview = createResidentPreview();
  let studioPreviewAttached = false;
  const elHumanOnly = document.getElementById("human-only-controls")!;
  const elBtnChar = document.getElementById("btn-char-studio")!;
  const elRngHeight = document.getElementById("rng-height") as HTMLInputElement;
  const elValHeight = document.getElementById("val-height")!;
  const elRngTilt = document.getElementById("rng-tilt") as HTMLInputElement | null;
  const elValTilt = document.getElementById("val-tilt");
  const elPickHairCol = document.getElementById("pick-hair-color") as HTMLInputElement | null;
  const elPickEyeL = document.getElementById("pick-eye-l") as HTMLInputElement | null;
  const elPickEyeR = document.getElementById("pick-eye-r") as HTMLInputElement | null;
  const syncEyePickers = (left: string, right?: string) => {
    if (elPickEyeL) elPickEyeL.value = left;
    if (elPickEyeR) elPickEyeR.value = right ?? left;
  };

  // 角色工坊分页切换 + 吉祥物隐藏人形分页
  const elHumanPresetsBox = document.getElementById("human-presets-box");
  let buildPresetThumbAppearance: (presetId: string) => Appearance | null = () => null;
  const hydrateActiveCharPane = () => {
    const activePane = elCharDrawer.querySelector<HTMLElement>(".drawer-pane.active");
    if (activePane) {
      hydratePaneThumbnails(activePane, (id) => buildPresetThumbAppearance(id));
    }
  };
  const peek = document.getElementById("tailor-peek")!;
  const setPeek = (enabled:boolean) => {
    elCharDrawer.classList.toggle("peek",enabled);
    peek.textContent=enabled?"继续试穿":"看效果";
    peek.setAttribute("aria-pressed",String(enabled));
  };
  peek.onclick=()=>setPeek(!elCharDrawer.classList.contains("peek"));
  const switchCharTab = (tabId: string) => {
    setPeek(false);
    document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((t) => {
      t.classList.toggle("active", t.getAttribute("data-tab") === tabId);
    });
    document.querySelectorAll<HTMLElement>("[data-pane]").forEach((p) => {
      p.classList.toggle("active", p.getAttribute("data-pane") === tabId);
    });
    if (tabId === "tailor") {refreshTailor();void designer.refresh()}
    if (elCharDrawer.classList.contains("open")) {
      hydrateActiveCharPane();
    }
  };
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchCharTab(btn.getAttribute("data-tab") ?? "presets");
    });
  });

  // 在角色工坊底部注入「预览状态 + 保存穿搭 / 取消还原」两段式操作栏
  const elStudioFooter = document.createElement("div");
  elStudioFooter.id = "char-studio-footer";
  elStudioFooter.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-top:1px solid rgba(255,255,255,0.12);background:rgba(24,18,14,0.92);font-size:12px;flex-shrink:0;";
  const elStudioStatus = document.createElement("span");
  elStudioStatus.id = "char-preview-status";
  elStudioStatus.style.cssText = "color:#e8dcc8;line-height:1.35;flex:1;";
  elStudioStatus.textContent = "预览模式：点选部件免费试穿，点击「保存穿搭」才会消耗织物/金币";
  const elStudioBtnWrap = document.createElement("div");
  elStudioBtnWrap.style.cssText = "display:flex;gap:6px;flex-shrink:0;";
  const elBtnStudioReset = document.createElement("button");
  elBtnStudioReset.type = "button";
  elBtnStudioReset.textContent = "取消还原";
  elBtnStudioReset.style.cssText =
    "padding:5px 10px;border-radius:6px;border:1px solid rgba(255,255,255,0.25);background:transparent;color:#e8dcc8;cursor:pointer;font-size:12px;";
  const elBtnStudioSave = document.createElement("button");
  elBtnStudioSave.type = "button";
  elBtnStudioSave.textContent = "保存穿搭";
  elBtnStudioSave.style.cssText =
    "padding:5px 12px;border-radius:6px;border:none;background:#4c8d56;color:#fff;cursor:pointer;font-size:12px;font-weight:600;";
  elStudioBtnWrap.append(elBtnStudioReset, elBtnStudioSave);
  elStudioFooter.append(elStudioStatus, elStudioBtnWrap);
  elCharDrawer.append(elStudioFooter);

  const resetStudioToBaseline = () => {
    const targetBotId = getActiveBotId();
    if (studioBaselineApp) {
      renderer.characters.setAppearance(structuredClone(studioBaselineApp), targetBotId);
      if (studioPreviewAttached) studioPreview.setAppearance(structuredClone(studioBaselineApp));
      syncStudioFromSelectedBot();
    }
    studioDirty = false;
    studioUsedPreset = false;
    elStudioStatus.style.color = "#e8dcc8";
    elStudioStatus.textContent = "已还原为当前已保存穿搭";
  };

  onStudioPreviewUpdate = (ev, err) => {
    if (!studioDirty) return;
    if (err || !ev) {
      elStudioStatus.style.color = "#f2a65a";
      elStudioStatus.textContent = err ?? "预览评估失败";
      return;
    }
    if (ev.blocked || !ev.canAfford) {
      elStudioStatus.style.color = "#f28482";
      elStudioStatus.textContent = `预览中（暂不可保存）：${ev.reason ?? ev.costLabel}`;
      return;
    }
    elStudioStatus.style.color = "#a8e6a3";
    elStudioStatus.textContent = `预览中 · ${ev.costLabel}`;
  };

  elBtnStudioReset.addEventListener("click", () => {
    resetStudioToBaseline();
    showToast("已还原试穿预览");
  });

  elBtnStudioSave.addEventListener("click", async () => {
    if (!studioDirty) {
      showToast("当前没有待保存的新穿搭");
      return;
    }
    const targetBotId = getActiveBotId();
    elBtnStudioSave.disabled = true;
    try {
      const res = await requestAppearanceApi(targetBotId, { mode: "save", usedPreset: studioUsedPreset });
      if (!res.ok) {
        elStudioStatus.style.color = "#f28482";
        elStudioStatus.textContent = res.error ?? "保存穿搭失败";
        showToast(res.error ?? "保存穿搭失败");
        return;
      }
      studioBaselineApp = structuredClone(renderer.characters.getAppearance(targetBotId));
      studioDirty = false;
      studioUsedPreset = false;
      const costParts: string[] = [];
      if (res.clothUsed?.length) costParts.push(res.clothUsed.join("、"));
      if (res.goldSpent && res.goldSpent > 0) costParts.push(`${res.goldSpent} G`);
      const msg = costParts.length ? `已保存穿搭（消耗 ${costParts.join(" + ")}）` : "已保存当前穿搭";
      elStudioStatus.style.color = "#a8e6a3";
      elStudioStatus.textContent = msg;
      showToast(msg);
    } finally {
      elBtnStudioSave.disabled = false;
    }
  });

  const syncTopDye=dyeControl(document.getElementById("dye-top")!, "top", c=>updateApp(a=>{a.outfit.topColor=c;}));
  const syncBottomDye=dyeControl(document.getElementById("dye-bottom")!, "bottom", c=>updateApp(a=>{a.outfit.bottomColor=c;}));
  const updateApp = (
    mutate: (app: ReturnType<typeof renderer.characters.getAppearance>) => void,
    opts?: { usedPreset?: boolean },
  ) => {
    const targetBotId = getActiveBotId();
    const cur = renderer.characters.getAppearance(targetBotId);
    if (!studioDirty && !studioBaselineApp) {
      studioBaselineApp = structuredClone(cur);
    }
    const next = {
      ...cur,
      stretch: { ...cur.stretch },
      features: { ...cur.features },
      outfit: { ...cur.outfit },
    };
    mutate(next);
    syncTopDye(next.outfit);
    syncBottomDye(next.outfit);
    renderer.characters.setAppearance(next, targetBotId);
    if (studioPreviewAttached) studioPreview.setAppearance(next);
    // ★ 两段式：点击仅本地 3D 实时预览并查询预计消耗，不自动扣费保存
    studioDirty = true;
    if (opts?.usedPreset) studioUsedPreset = true;
    queueAppearancePreview(targetBotId);
    const isHuman = next.body === "human";
    if (elHumanPresetsBox) elHumanPresetsBox.style.display = isHuman ? "flex" : "none";
    document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((t) => {
      const id = t.getAttribute("data-tab");
      if (id !== "presets") t.style.display = isHuman ? "" : "none";
    });
    if (!isHuman) switchCharTab("presets");
    void elHumanOnly;
  };

  const refreshTailor = mountTailor(document.getElementById("tailor")!,
    () => renderer.characters.getAppearance(getActiveBotId()),
    customParts => updateApp(a => { a.outfit.customParts = customParts; }));

  const designer=designerPanel(()=>renderer.characters.getAppearance(getActiveBotId()),p=>{
    updateApp(a=>{a.outfit.customParts=patterns({...a.outfit.customParts,[p.slot]:p})});
    refreshTailor();
  },{bot:getActiveBotId,slot:document.querySelector("#tailor-slot")!,idea:document.querySelector("#tailor-idea")!});
  document.getElementById("tailor-slot")!.parentElement!.after(designer.root);

  /**
   * 同步独立 3D 试衣间舞台预览（不劫持主地图镜头，也不定住地图上的居民）
   */
  const applyStudioPreviewFocus = () => {
    if (!elCharPreviewHost || !elCharDrawer.classList.contains("open")) return;
    const targetBotId = getActiveBotId();
    const app = structuredClone(renderer.characters.getAppearance(targetBotId));
    if (!studioPreviewAttached) {
      studioPreview.attach(elCharPreviewHost, app);
      studioPreviewAttached = true;
    } else {
      studioPreview.setAppearance(app);
    }
  };

  /** 关闭独立试衣间：卸载 3D 预览、未保存试穿自动还原，不干扰主地图视角 */
  const closeStudioDrawer = () => {
    setPeek(false);
    if (studioDirty && studioBaselineApp) {
      renderer.characters.setAppearance(structuredClone(studioBaselineApp), getActiveBotId());
      studioDirty = false;
      studioUsedPreset = false;
    }
    if (studioPreviewAttached) {
      studioPreview.detach();
      studioPreviewAttached = false;
    }
    elCharDrawer.classList.remove("open");
    elBtnChar.classList.remove("active");
    renderer.characters.setStudioOpen(false);
    renderer.characters.setPreviewOverrides({
      botId: null,
      stageSpot: null,
      facing: null,
      activity: null,
      turntable: false,
    });
  };

  elBtnChar.addEventListener("click", () => {
    const willOpen = !elCharDrawer.classList.contains("open");
    if (willOpen) {
      closeChatDrawer();
      closeTraceDrawer();
      elCharDrawer.classList.add("open");
      elBtnChar.classList.add("active");
      renderer.characters.setStudioOpen(true);
      syncStudioFromSelectedBot();
      studioBaselineApp = structuredClone(renderer.characters.getAppearance(getActiveBotId()));
      studioDirty = false;
      studioUsedPreset = false;
      elStudioStatus.style.color = "#e8dcc8";
      elStudioStatus.textContent = "预览模式：点选部件免费试穿，点击「保存穿搭」才会消耗织物/金币";
      applyStudioPreviewFocus();
      hydrateActiveCharPane();
    } else {
      closeStudioDrawer();
    }
  });
  document.getElementById("btn-close-char")?.addEventListener("click", () => {
    closeStudioDrawer();
  });

  // ---------- 统一聊天面板 & 本地碎碎念/工具 I/O 面板交互 ----------
  toggleChatDrawerAction = (opts = {}) => {
    const isOpen = Boolean(elChatDrawer?.classList.contains("open"));
    const willOpen = opts.forceOpen ? true : !isOpen;
    if (willOpen) {
      if (elCharDrawer.classList.contains("open")) closeStudioDrawer();
      const keepOthers = opts.keepOthers ?? document.body.classList.contains("settlement-open");
      if (!keepOthers) closeTraceDrawer();
      elChatDrawer?.classList.add("open");
      elBtnChatDrawer?.classList.add("active");
      chatUnreadCount = 0;
      updateChatUnreadBadge();
      const activeId = resolvedCommBotId();
      const chatScope = desiredChatScope(activeId);
      const chatKey = chatScope ?? "__default__";
      if (activeId && chatLoadedBotId !== chatKey && chatLoadingBotId !== chatKey) {
        void loadChatHistory(chatScope);
      }
      renderChatMessages(true);
      if (opts.focusInput !== false) elChatInput?.focus();
      syncSettlementPanelUI();
    } else {
      closeChatDrawer();
    }
  };

  toggleTraceDrawerAction = (opts = {}) => {
    const isOpen = Boolean(elTraceDrawer?.classList.contains("open"));
    const willOpen = opts.forceOpen ? true : !isOpen;
    if (willOpen) {
      if (elCharDrawer.classList.contains("open")) closeStudioDrawer();
      const keepOthers = opts.keepOthers ?? document.body.classList.contains("settlement-open");
      if (!keepOthers) closeChatDrawer();
      elTraceDrawer?.classList.add("open");
      elBtnTraceDrawer?.classList.add("active");
      const activeId = resolvedCommBotId();
      const traceScope = desiredTraceScope(activeId);
      const traceKey = traceScope ?? "__default__";
      if (activeId && traceLoadedBotId !== traceKey && traceLoadingBotId !== traceKey) {
        void loadTraceHistory(traceScope);
      }
      renderTraceList(true);
      syncSettlementPanelUI();
    } else {
      closeTraceDrawer();
    }
  };

  elBtnChatDrawer?.addEventListener("click", () => {
    toggleChatDrawerAction?.({ focusInput: true });
  });
  elBtnCloseChat?.addEventListener("click", () => closeChatDrawer());

  elBtnTraceDrawer?.addEventListener("click", () => {
    toggleTraceDrawerAction?.();
  });
  elBtnCloseTrace?.addEventListener("click", () => closeTraceDrawer());

  document.querySelectorAll<HTMLButtonElement>("[data-trace-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = (btn.dataset.traceFilter ?? "all") as "all" | "thought" | "tools" | "decisions";
      traceFilter = next;
      document.querySelectorAll<HTMLButtonElement>("[data-trace-filter]").forEach((b) => {
        b.classList.toggle("active", b.dataset.traceFilter === next);
      });
      renderTraceList(true);
    });
  });

  elTraceShowFuture?.addEventListener("change", () => {
    traceShowFuture = elTraceShowFuture.checked;
    renderTraceList(true);
  });

  elBtnClearTrace?.addEventListener("click", () => {
    const maxSeq = traceEntries.reduce((max, item) => Math.max(max, item.seq), 0);
    traceClearedSeq = maxSeq;
    if(traceFilter==="decisions"){ clearedBook=latestBook; nextBook=0; }
    renderTraceList(false);
  });

  elChatForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!elChatInput || !elChatSend) return;
    const text = elChatInput.value.trim();
    if (!text) return;
    const bots = latestState?.bots ?? [];
    const targetIds =
      bots.length > 1 && chatSendTarget === "all"
        ? bots.map((b) => b.id)
        : [
            (bots.length > 1 && chatSendTarget && bots.some((b) => b.id === chatSendTarget)
              ? chatSendTarget
              : resolvedCommBotId() ?? getActiveBotId()),
          ];
    elChatSend.disabled = true;
    try {
      const responses = await Promise.all(
        targetIds.map((botId) =>
          apiFetch("/api/chat", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ botId, text, source: "web" }),
          }),
        ),
      );
      const res = responses.find((r) => !r.ok) ?? responses[0]!;
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: ChatMessageItem;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        showToast(data.error || `发送失败（HTTP ${res.status}）`);
        return;
      }
      elChatInput.value = "";
      chatWaitingReply = true;
      if (data.message) appendChatMessage(data.message);
      else updateChatHeaderAndStatus();
      elChatInput.focus();
    } catch {
      showToast("网络异常，消息发送失败");
    } finally {
      elChatSend.disabled = false;
    }
  });

  mountWorkshopItems(document);
  const bindGroup = (attr: string, onPick: (val: string) => void) => {
    document.querySelectorAll<HTMLButtonElement>(`[${attr}]`).forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        onPick(btn.getAttribute(attr) ?? "");
      });
    });
  };

  bindGroup("data-body", (val) => {
    updateApp((a) => {
      a.body = val as BodyType;
    });
  });
  bindGroup("data-expr", (val) => {
    updateApp((a) => {
      a.expression = val as ExpressionId;
    });
  });
  bindGroup("data-act", (val) => {
    renderer.characters.setPreviewOverrides({ activity: val || null });
  });
  bindGroup("data-vstyle", (val) => {
    updateApp((a) => {
      a.voxelStyle = val as VoxelStyleId;
    });
  });
  const syncPill = (attr: string, val: string) => {
    document.querySelectorAll(`[${attr}]`).forEach((b) => {
      b.classList.toggle("active", b.getAttribute(attr) === val);
    });
  };

  const syncMultiPill = (attr: string, vals: MultiSlotValue) => {
    const list = normalizeSlotList(vals);
    document.querySelectorAll(`[${attr}]`).forEach((b) => {
      const v = b.getAttribute(attr) ?? "";
      b.classList.toggle("active", list.length === 0 ? v === "none" : list.includes(v));
    });
  };

  /** 多选配饰槽位绑定（支持同区叠加，点「无」一键清空） */
  const bindMultiGroup = (
    attr: string,
    getSlot: (a: ReturnType<typeof renderer.characters.getAppearance>) => MultiSlotValue,
    setSlot: (a: ReturnType<typeof renderer.characters.getAppearance>, next: string[]) => void,
  ) => {
    document.querySelectorAll<HTMLButtonElement>(`[${attr}]`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute(attr) ?? "none";
        updateApp((a) => {
          setSlot(a, toggleAccessory(getSlot(a), val));
          syncMultiPill(attr, getSlot(a));
        });
      });
    });
  };

  const elPickInnerCol = document.getElementById("pick-inner-color") as HTMLInputElement | null;
  const stretchSliders = [
    { key: "height", rng: document.getElementById("rng-st-height") as HTMLInputElement | null, val: document.getElementById("val-st-height") },
    { key: "shoulder", rng: document.getElementById("rng-st-shoulder") as HTMLInputElement | null, val: document.getElementById("val-st-shoulder") },
    { key: "headSize", rng: document.getElementById("rng-st-head") as HTMLInputElement | null, val: document.getElementById("val-st-head") },
    { key: "legLength", rng: document.getElementById("rng-st-leg") as HTMLInputElement | null, val: document.getElementById("val-st-leg") },
  ] as const;
  const syncStretchSliders = (st: { height: number; shoulder: number; headSize: number; legLength: number }) => {
    for (const s of stretchSliders) {
      const v = st[s.key];
      if (s.rng) s.rng.value = v.toFixed(2);
      if (s.val) s.val.textContent = v.toFixed(2);
    }
  };
  for (const s of stretchSliders) {
    s.rng?.addEventListener("input", () => {
      const v = Number(s.rng!.value);
      if (s.val) s.val.textContent = v.toFixed(2);
      document.querySelectorAll("[data-bodypreset]").forEach((b) => b.classList.remove("active"));
      updateApp((a) => {
        a.stretch[s.key] = v;
      });
    });
  }

  buildPresetThumbAppearance = (id) => {
    const preset = RESIDENT_PRESETS.find(p => p.id === id);
    return preset ? starterAppearance(preset.id) : null;
  };

  const elBtnSyncWardrobeAi = document.getElementById("btn-sync-wardrobe-ai") as HTMLButtonElement | null;
  elBtnSyncWardrobeAi?.addEventListener("click", async () => {
    if (elBtnSyncWardrobeAi.disabled) return;
    elBtnSyncWardrobeAi.disabled = true;
    const oldText = elBtnSyncWardrobeAi.textContent ?? "📷 同步图鉴";
    try {
      const res = await syncAllWardrobeSheetsToServer(
        apiFetch,
        (id) => buildPresetThumbAppearance(id),
        (msg) => {
          elBtnSyncWardrobeAi.textContent = msg.slice(0, 12);
        },
      );
      if (res.ok) {
        if (latestState) {
          scheduleActorPortraitSync(apiFetch, latestState.bots ?? [], latestState.npcs ?? [], true);
        }
        showToast(`已同步 ${res.uploaded} 组 3D 灰模衣柜图鉴与角色定妆照给 AI`);
      } else {
        showToast(`同步图鉴失败：${res.error ?? "未知错误"}`);
      }
    } catch {
      showToast("同步衣柜图鉴时发生异常");
    } finally {
      elBtnSyncWardrobeAi.textContent = oldText;
      elBtnSyncWardrobeAi.disabled = false;
    }
  });

  bindGroup("data-aipreset", (val) => {
    const next = buildPresetThumbAppearance(val);
    if (!next) return;
    updateApp(a => {
      a.gender = next.gender;
      a.proportion = next.proportion;
      a.stretch = next.stretch;
      a.skin = next.skin;
      a.faceShape = next.faceShape;
      a.features = next.features;
      a.outfit = next.outfit;
    }, { usedPreset: true });
    syncStudioFromSelectedBot();
    syncPill("data-bodypreset", "standard");
  });

  bindGroup("data-bodypreset", (val) => {
    const preset = BODY_PRESETS[val as BodyPresetId];
    if (preset) {
      syncStretchSliders(preset.stretch);
      updateApp((a) => {
        a.proportion = preset.proportion;
        a.stretch = { ...preset.stretch };
      });
    }
  });
  bindGroup("data-skin", (val) => {
    updateApp((a) => {
      a.skin = val;
    });
  });
  bindGroup("data-hair", (val) => {
    updateApp((a) => {
      a.outfit.hairStyle = val as HairStyleId;
    });
  });
  bindGroup("data-haircol", (val) => {
    if (elPickHairCol) elPickHairCol.value = val;
    updateApp((a) => {
      a.outfit.hairColor = val;
    });
  });
  elPickHairCol?.addEventListener("input", () => {
    document.querySelectorAll("[data-haircol]").forEach((b) => b.classList.remove("active"));
    updateApp((a) => {
      a.outfit.hairColor = elPickHairCol.value;
    });
  });
  elRngTilt?.addEventListener("input", () => {
    const deg = Number(elRngTilt.value);
    if (elValTilt) elValTilt.textContent = String(deg);
    updateApp((a) => {
      a.tiltDeg = deg;
    });
  });
  bindGroup("data-inner", (val) => {
    updateApp((a) => {
      a.outfit.innerwear = val as InnerwearId;
    });
  });
  bindGroup("data-innercol", (val) => {
    if (elPickInnerCol) elPickInnerCol.value = val;
    updateApp((a) => {
      a.outfit.innerColor = val;
    });
  });
  elPickInnerCol?.addEventListener("input", () => {
    document.querySelectorAll("[data-innercol]").forEach((b) => b.classList.remove("active"));
    updateApp((a) => {
      a.outfit.innerColor = elPickInnerCol.value;
    });
  });
  bindGroup("data-facing", (val) => {
    if (val === "turntable") {
      renderer.characters.setPreviewOverrides({ facing: null, turntable: true });
    } else {
      renderer.characters.setPreviewOverrides({
        facing: (val || null) as Facing4 | null,
        turntable: false,
      });
    }
  });
  bindGroup("data-faceshape", (val) => {
    updateApp((a) => {
      a.faceShape = val as FaceShapeId;
    });
  });
  bindGroup("data-eye", (val) => {
    updateApp((a) => {
      a.features.eyeStyle = val as EyeStyleId;
    });
  });
  bindGroup("data-mouth", (val) => {
    updateApp((a) => {
      a.features.mouthStyle = val as MouthStyleId;
    });
  });
  bindGroup("data-eyecol", (val) => {
    syncEyePickers(val, val);
    updateApp((a) => {
      a.features.eyeColor = val;
      a.features.eyeColorRight = undefined;
    });
  });
  elPickEyeL?.addEventListener("input", () => {
    document.querySelectorAll("[data-eyecol]").forEach((b) => b.classList.remove("active"));
    updateApp((a) => {
      a.features.eyeColor = elPickEyeL.value;
    });
  });
  elPickEyeR?.addEventListener("input", () => {
    document.querySelectorAll("[data-eyecol]").forEach((b) => b.classList.remove("active"));
    updateApp((a) => {
      a.features.eyeColorRight = elPickEyeR.value;
    });
  });
  document.getElementById("btn-eye-sync")?.addEventListener("click", () => {
    if (!elPickEyeL) return;
    if (elPickEyeR) elPickEyeR.value = elPickEyeL.value;
    updateApp((a) => {
      a.features.eyeColorRight = undefined;
    });
  });
  bindMultiGroup(
    "data-headwear",
    (a) => a.outfit.headwear,
    (a, next) => {
      a.outfit.headwear = next;
    },
  );
  bindGroup("data-top", (val) => {
    updateApp((a) => {
      selectCloth(a.outfit,"top",val);
    });
  });
  bindGroup("data-bottom", (val) => {
    updateApp((a) => {
      selectCloth(a.outfit,"bottom",val);
    });
  });
  bindGroup("data-shoes", (val) => {
    updateApp((a) => {
      a.outfit.shoes = val;
    });
  });
  bindMultiGroup(
    "data-faceacc",
    (a) => a.outfit.faceAcc,
    (a, next) => {
      a.outfit.faceAcc = next;
    },
  );
  bindMultiGroup(
    "data-neckacc",
    (a) => a.outfit.neckAcc,
    (a, next) => {
      a.outfit.neckAcc = next;
    },
  );
  bindMultiGroup(
    "data-backacc",
    (a) => a.outfit.backAcc,
    (a, next) => {
      a.outfit.backAcc = next;
    },
  );
  bindMultiGroup(
    "data-waistacc",
    (a) => a.outfit.waistAcc,
    (a, next) => {
      a.outfit.waistAcc = next;
    },
  );
  bindGroup("data-tailacc", (val) => {
    updateApp((a) => {
      a.outfit.tailAcc = val;
    });
  });
  bindGroup("data-wristacc", (val) => {
    updateApp((a) => {
      a.outfit.wristAcc = val;
    });
  });
  bindGroup("data-handacc", (val) => {
    updateApp((a) => {
      a.outfit.handAcc = val;
    });
  });

  elRngHeight.addEventListener("input", () => {
    const v = Number(elRngHeight.value);
    elValHeight.textContent = v.toFixed(2);
    updateApp((a) => {
      a.worldHeight = v;
    });
  });

  /** 根据当前选中居民的外观同步角色工坊全部控件与标题 */
  function syncStudioFromSelectedBot(): void {
    const bot = getActiveBot();
    const targetBotId = getActiveBotId();
    if (elCharDrawerTitle) {
      const label = bot?.name?.trim() || "当前居民";
      elCharDrawerTitle.textContent = `👗 独立试衣间 · ${label}`;
    }
    const a = renderer.characters.getAppearance(targetBotId);
    refreshTailor();
    void designer.refresh();
    const isHuman = a.body === "human";
    if (elHumanPresetsBox) elHumanPresetsBox.style.display = isHuman ? "flex" : "none";
    document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((t) => {
      const id = t.getAttribute("data-tab");
      if (id !== "presets") t.style.display = isHuman ? "" : "none";
    });
    if (!isHuman) switchCharTab("presets");

    syncPill("data-body", a.body);
    syncPill("data-vstyle", a.voxelStyle ?? "outline");
    syncPill("data-expr", a.expression);
    elRngHeight.value = a.worldHeight.toFixed(2);
    elValHeight.textContent = a.worldHeight.toFixed(2);
    const tilt = a.tiltDeg ?? 12;
    if (elRngTilt) elRngTilt.value = String(tilt);
    if (elValTilt) elValTilt.textContent = String(tilt);
    syncStretchSliders(a.stretch);
    syncPill("data-skin", a.skin);
    syncPill("data-faceshape", a.faceShape);
    syncPill("data-eye", a.features.eyeStyle);
    syncPill("data-mouth", a.features.mouthStyle);
    syncEyePickers(a.features.eyeColor, a.features.eyeColorRight ?? a.features.eyeColor);
    syncPill("data-eyecol", a.features.eyeColorRight ? "" : a.features.eyeColor);
    // 缺省槽位与体素模型的兜底保持一致，不回写居民外观。
    syncPill("data-hair", a.outfit.hairStyle ?? "bob");
    syncPill("data-haircol", a.outfit.hairColor ?? "#42587a");
    if (elPickHairCol) elPickHairCol.value = a.outfit.hairColor ?? "#42587a";
    syncPill("data-inner", a.outfit.innerwear ?? "none");
    syncPill("data-innercol", a.outfit.innerColor ?? "#f3f5f8");
    if (elPickInnerCol) elPickInnerCol.value = a.outfit.innerColor ?? "#f3f5f8";
    syncMultiPill("data-headwear", a.outfit.headwear);
    syncTopDye(a.outfit);
    syncBottomDye(a.outfit);
    syncPill("data-top", a.outfit.top ?? "none");
    syncPill("data-bottom", a.outfit.bottom ?? "none");
    syncPill("data-shoes", a.outfit.shoes ?? "none");
    syncMultiPill("data-faceacc", a.outfit.faceAcc);
    syncMultiPill("data-neckacc", a.outfit.neckAcc);
    syncMultiPill("data-backacc", a.outfit.backAcc);
    syncMultiPill("data-waistacc", a.outfit.waistAcc);
    syncPill("data-tailacc", normalizeSlotList(a.outfit.tailAcc)[0] ?? "none");
    syncPill("data-wristacc", normalizeSlotList(a.outfit.wristAcc)[0] ?? "none");
    syncPill("data-handacc", normalizeSlotList(a.outfit.handAcc)[0] ?? "none");
  }


  const elAddBotModal = document.getElementById("add-bot-modal")!;
  const { open: openAddBotModal, close: closeAddBotModal } = createInvitation(elAddBotModal, apiFetch);

  // ---------- 连接后端服务器设置弹窗 ----------
  const elConnModal = document.getElementById("conn-modal");
  const phone = setupPhone();
  setupPhoneMenu(() => openBotDetailModal("diary"),pairedView);
  const elBtnDesktopCompanion = document.getElementById("btn-desktop-companion") as HTMLButtonElement | null;
  const webviewBridge = (window as unknown as { chrome?: { webview?: { postMessage?: (msg: string) => void } } }).chrome?.webview;
  if (elBtnDesktopCompanion && !pairedView && typeof webviewBridge?.postMessage === "function") {
    elBtnDesktopCompanion.style.display = "";
    elBtnDesktopCompanion.addEventListener("click", () => {
      const botId = (latestState ? getActiveBot(latestState)?.id : undefined) || latestState?.bots?.[0]?.id || "";
      webviewBridge.postMessage!(`valley-companion:${botId}`);
    });
  }
  const elConnForm = document.getElementById("conn-form") as HTMLFormElement | null;
  const elConnApiBase = document.getElementById("conn-api-base") as HTMLInputElement | null;
  const elConnToken = document.getElementById("conn-token") as HTMLInputElement | null;
  const elBtnToggleToken = document.getElementById("btn-toggle-token") as HTMLButtonElement | null;
  const elConnFeedback = document.getElementById("conn-feedback");
  const elBtnTestConn = document.getElementById("btn-test-conn") as HTMLButtonElement | null;
  const elBtnResetConn = document.getElementById("btn-reset-conn") as HTMLButtonElement | null;
  const elBtnSaveConn = document.getElementById("btn-save-conn") as HTMLButtonElement | null;

  function setConnFeedback(text: string, tone: "" | "ok" | "warn" | "err" = ""): void {
    if (!elConnFeedback) return;
    elConnFeedback.textContent = text;
    elConnFeedback.classList.remove("ok", "warn", "err");
    if (tone) elConnFeedback.classList.add(tone);
  }

  function openConnModal(): void {
    if (!elConnModal || !elConnApiBase || !elConnToken) return;
    const cfg = getConnectionConfig();
    elConnApiBase.value = cfg.apiBase;
    elConnToken.value = cfg.token;
    elConnToken.type = "password";
    if (elBtnToggleToken) elBtnToggleToken.textContent = "显示";

    if (connectionStatus === "unauthorized") {
      setConnFeedback("当前后端已开启访问令牌鉴权（HTTP 401），请在上方填写 Token 后保存并重连。", "err");
    } else if (connectionStatus === "version_mismatch") {
      setConnFeedback(
        `协议版本不一致：前端 v${CLIENT_PROTOCOL_VERSION} / 后端 v${serverProtocolVersion ?? "未知"}。`,
        "warn",
      );
    } else if (connectionStatus === "connected") {
      setConnFeedback(
        `已连接到 ${cfg.apiBase || "本机同源"}（协议 v${serverProtocolVersion ?? CLIENT_PROTOCOL_VERSION}）。`,
        "ok",
      );
    } else if (connectionStatus === "disconnected") {
      setConnFeedback(`当前无法连接到 ${cfg.apiBase || "本机同源"}，请检查后端地址或网络状态。`, "err");
    } else {
      setConnFeedback(`当前目标：${cfg.apiBase || "本机同源"}，正在连接中…`, "warn");
    }

    elConnModal.classList.add("open");
    phone.open(Boolean(cfg.apiBase));
    elConnModal.setAttribute("aria-hidden", "false");
    if (connectionStatus === "unauthorized") {
      window.setTimeout(() => elConnToken.focus(), 40);
    } else {
      window.setTimeout(() => elConnApiBase.focus(), 40);
    }
  }

  function closeConnModal(): void {
    if (!elConnModal) return;
    elConnModal.classList.remove("open");
    phone.close();
    elConnModal.setAttribute("aria-hidden", "true");
  }

  elBtnConnStatus?.addEventListener("click", openConnModal);
  document.getElementById("btn-close-conn")?.addEventListener("click", closeConnModal);
  document.getElementById("btn-cancel-conn")?.addEventListener("click", closeConnModal);
  onBackdropClick(elConnModal, () => closeConnModal());

  elBtnToggleToken?.addEventListener("click", () => {
    if (!elConnToken || !elBtnToggleToken) return;
    const isHidden = elConnToken.type === "password";
    elConnToken.type = isHidden ? "text" : "password";
    elBtnToggleToken.textContent = isHidden ? "隐藏" : "显示";
  });

  elBtnTestConn?.addEventListener("click", async () => {
    if (!elConnApiBase || !elConnToken || !elBtnTestConn) return;
    const candidate = {
      apiBase: elConnApiBase.value,
      token: elConnToken.value,
    };
    elBtnTestConn.disabled = true;
    setConnFeedback("正在测试后端连通性与鉴权状态…", "warn");
    try {
      const result = await testConnection(candidate);
      if (result.ok) {
        const ver = result.protocolVersion ?? "未知";
        const authText = result.authRequired ? "已启用鉴权（Token 验证通过）" : "未启用鉴权";
        const latencyText = result.latencyMs !== undefined ? `，延迟 ${result.latencyMs}ms` : "";
        const mismatch =
          result.protocolVersion !== undefined &&
          result.protocolVersion !== CLIENT_PROTOCOL_VERSION;
        if (mismatch) {
          setConnFeedback(
            `连接成功（协议 v${ver} 与前端 v${CLIENT_PROTOCOL_VERSION} 不一致，${authText}${latencyText}）`,
            "warn",
          );
        } else {
          setConnFeedback(`连接成功：协议 v${ver}，${authText}${latencyText}`, "ok");
        }
      } else {
        const verHint =
          result.protocolVersion !== undefined ? `（服务端协议 v${result.protocolVersion}）` : "";
        const latencyHint = result.latencyMs !== undefined ? `，耗时 ${result.latencyMs}ms` : "";
        setConnFeedback(
          `测试失败：${result.error ?? `HTTP ${result.status}`}${verHint}${latencyHint}`,
          "err",
        );
      }
    } finally {
      elBtnTestConn.disabled = false;
    }
  });

  elBtnResetConn?.addEventListener("click", () => {
    resetConnectionConfig();
    if (elConnApiBase) elConnApiBase.value = "";
    if (elConnToken) elConnToken.value = "";
    closeConnModal();
    reconnectBackend();
    showToast("已恢复本机同源连接");
  });

  elConnForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!elConnApiBase || !elConnToken) return;
    if (elBtnSaveConn) elBtnSaveConn.disabled = true;
    try {
      const candidate = { apiBase: elConnApiBase.value.trim(), token: elConnToken.value };
      if (candidate.apiBase && (document.documentElement.dataset.valleyAndroid || ("chrome" in window && "webview" in (window.chrome as object)))) {
        if (!getConnectionConfig().apiBase && serverStarted) {
          setConnFeedback("请先保存本机小镇并返回标题，再切换服务器。", "warn");
          return;
        }
        const result = await testConnection(candidate);
        if (!result.ok || (document.documentElement.dataset.valleyAndroid && result.protocolVersion === undefined) || (result.protocolVersion !== undefined && result.protocolVersion !== CLIENT_PROTOCOL_VERSION)) {
          setConnFeedback(result.error || "服务器不可用或版本不兼容，已保留原连接。", "err");
          return;
        }
        if (!elConnModal?.classList.contains("open") || elConnApiBase.value.trim() !== candidate.apiBase || elConnToken.value !== candidate.token) return;
      }
      setConnectionConfig(candidate);
      closeConnModal();
      reconnectBackend();
      showToast("已保存连接配置，正在重连后端…");
    } finally {
      if (elBtnSaveConn) elBtnSaveConn.disabled = false;
    }
  });

  // ---------- 存档管理 & 大模型配置弹窗 ----------
  const elBtnManageModal = document.getElementById("btn-manage-modal") as HTMLButtonElement | null;
  const elManageModal = document.getElementById("manage-modal");
  let serverStarted = true;
  const titleHudState = new Map<HTMLElement, { hidden: string | null; inert: boolean }>();
  journal.bindCloset(document.getElementById("start-screen")!);
  const titleScreen = createTitleScreen({
    onConnect: openConnModal,
    root: document.getElementById("start-screen")!,
    onTownCreated: () => soundscape.playFoley("valley"),
    onLatestSave: save => renderer.setTitleResidents(save?.residents ?? []),
    apiFetch: (input, init) => apiFetch(input instanceof Request ? input.url : String(input), init),
    onEntered: async (slot) => {
      currentSaveSlot = slot;
      if (elCharDrawer.classList.contains("open")) closeStudioDrawer();
      selectedBotId = null;
      lastBotBagCounts.clear();
      previousResidentGiftIds = undefined;
      lastBotPillsKey = "";
      syncStartScreen(true);
      watchingMorningLoad = true;
      if (!awaitingResumePlanning) startResumePlanningOverlay();
      await pollState();
    },
    onFirstVisit: () => {
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        // 仅入住时定位一次；不锁定镜头，不改变玩家之后的跟随选择。
        focusBot();
        showToast("点「定位」找回居民，点摄像机跟着走。");
      }
    },
    onVisibilityChange: (visible) => {
      document.getElementById("start-screen")!.setAttribute("aria-hidden", String(!visible));
      document.body.classList.toggle("title-active", visible);
      renderer.setTitleMode(visible);
      if (visible) {
        setFollow(false);
        document.body.classList.remove("pure-mode");
        document.getElementById("exit-portal-tip")?.classList.remove("show");
        elPlotTip.classList.remove("show");
        document.querySelectorAll<HTMLElement>(
          ".hud-layer > :not(#start-screen):not(#manage-modal):not(#conn-modal)",
        ).forEach((element) => {
          if (!titleHudState.has(element)) {
            titleHudState.set(element, { hidden: element.getAttribute("hidden"), inert: element.inert });
          }
          element.hidden = true;
          element.inert = true;
        });
      } else {
        for (const [element, previous] of titleHudState) {
          if (previous.hidden === null) element.removeAttribute("hidden");
          else element.setAttribute("hidden", previous.hidden);
          element.inert = previous.inert;
        }
        titleHudState.clear();
      }
    },
    onSettings: () => {
      openManageModal("llm");
      document.getElementById("btn-close-manage")?.focus();
    },
  });

  function syncStartScreen(started: boolean | undefined): void {
    if (typeof started !== "boolean") return;
    const enteringFromTitle = !serverStarted && started;
    serverStarted = started;
    titleScreen.sync(started);
    if (enteringFromTitle && !awaitingResumePlanning) {
      watchingMorningLoad = true;
      startResumePlanningOverlay();
    } else if (!started) {
      watchingMorningLoad = false;
      hideResumePlanningOverlay();
    }
  }
  const elManageCurrentSlot = document.getElementById("manage-current-slot");
  const elBtnSaveCurrent = document.getElementById("btn-save-current") as HTMLButtonElement | null;
  const elBtnReturnTitle = document.getElementById("btn-save-return-title") as HTMLButtonElement | null;
  const elBtnRefreshSaves = document.getElementById("btn-refresh-saves") as HTMLButtonElement | null;
  const elSavesFeedback = document.getElementById("saves-feedback");
  const elSavesList = document.getElementById("saves-list");
  const elNewSaveForm = document.getElementById("new-save-form") as HTMLFormElement | null;
  const elNewSaveSlot = document.getElementById("new-save-slot") as HTMLInputElement | null;
  const elNewSaveResident = document.getElementById("new-save-resident") as HTMLInputElement | null;
  const elNewSaveBg = document.getElementById("new-save-bg") as HTMLTextAreaElement | null;
  const elNewSaveOpenStudio = document.getElementById("new-save-open-studio") as HTMLInputElement;
  const elNewSaveAiOutfit = document.getElementById("new-save-ai-outfit") as HTMLInputElement;
  const elNewSaveOutfit = document.getElementById("new-save-outfit") as HTMLSelectElement | null;
  const elNewSaveTraits = document.getElementById("new-save-traits") as HTMLInputElement | null;
  const elBtnCreateNewSave = document.getElementById("btn-create-new-save") as HTMLButtonElement | null;

  const elLlmForm = document.getElementById("llm-config-form") as HTMLFormElement | null;
  const elLlmProtocol = document.getElementById("llm-protocol") as HTMLSelectElement | null;
  const elLlmMode = document.getElementById("llm-mode") as HTMLSelectElement | null;
  const elLlmBaseUrl = document.getElementById("llm-base-url") as HTMLInputElement | null;
  const elLlmApiKey = document.getElementById("llm-api-key") as HTMLInputElement | null;
  const elBtnToggleLlmKey = document.getElementById("btn-toggle-llm-key") as HTMLButtonElement | null;
  const elLlmModel = document.getElementById("llm-model") as HTMLInputElement | null;
  const elLlmModelSelect = document.getElementById("llm-model-select") as HTMLSelectElement | null;
  const elLlmModelOptions = document.getElementById("llm-model-options") as HTMLDataListElement | null;
  const elBtnFetchLlmModels = document.getElementById("btn-fetch-llm-models") as HTMLButtonElement | null;
  const elLlmProviderQuick = document.getElementById("llm-provider-quick");
  const elLlmReasoningEffort = document.getElementById("llm-reasoning-effort") as HTMLSelectElement | null;
  const elLlmMaxTokens = document.getElementById("llm-max-tokens") as HTMLInputElement | null;
  const elLlmVision = document.getElementById("llm-vision") as HTMLInputElement | null;
  const elLlmNpcAi = document.getElementById("llm-npc-ai") as HTMLInputElement | null;
  const elLlmProactiveChat = document.getElementById("llm-proactive-chat") as HTMLInputElement | null;
  const elNpcLlmPanel = document.getElementById("npc-llm-panel");
  const elNpcLlmMode = document.getElementById("npc-llm-mode") as HTMLSelectElement | null;
  const elNpcLlmCustomFields = document.getElementById("npc-llm-custom-fields");
  const elNpcLlmProtocol = document.getElementById("npc-llm-protocol") as HTMLSelectElement | null;
  const elNpcLlmReasoning = document.getElementById("npc-llm-reasoning") as HTMLSelectElement | null;
  const elNpcLlmBaseUrl = document.getElementById("npc-llm-base-url") as HTMLInputElement | null;
  const elNpcLlmApiKey = document.getElementById("npc-llm-api-key") as HTMLInputElement | null;
  const elBtnToggleNpcLlmKey = document.getElementById("btn-toggle-npc-llm-key") as HTMLButtonElement | null;
  const elNpcLlmModel = document.getElementById("npc-llm-model") as HTMLInputElement | null;
  const elBtnTestNpcLlm = document.getElementById("btn-test-npc-llm") as HTMLButtonElement | null;
  const elBtnPreviewSnapshot = document.getElementById("btn-preview-snapshot") as HTMLButtonElement | null;
  const elSnapshotPreviewBox = document.getElementById("snapshot-preview-box");
  const elSnapshotPreviewCaption = document.getElementById("snapshot-preview-caption");
  const elSnapshotPreviewImg = document.getElementById("snapshot-preview-img") as HTMLImageElement | null;
  const elBtnSnapshotMode2d = document.getElementById("btn-snapshot-mode-2d") as HTMLButtonElement | null;
  const elBtnSnapshotMode3d = document.getElementById("btn-snapshot-mode-3d") as HTMLButtonElement | null;
  const elBtnCloseSnapshot = document.getElementById("btn-close-snapshot") as HTMLButtonElement | null;
  const elLlmFeedback = document.getElementById("llm-feedback");
  const elBtnTestLlm = document.getElementById("btn-test-llm") as HTMLButtonElement | null;
  const elBtnSaveLlm = document.getElementById("btn-save-llm") as HTMLButtonElement | null;

  type ManageTabId = "saves" | "save-settings" | "llm" | "channels" | "console" | "assistant";
  const assistants = assistantPanel(apiFetch, () => { configRequested = false; });
  let driverRevision="", checkingDrivers=false;
  async function readDrivers() {
    const res=await apiFetch("/api/assistant",{cache:"no-store"});
    if(!res.ok) throw Error("请在本机桌面端设置居民模型");
    return res.json();
  }
  async function chooseDriver(data:any,id:string,value:string) {
    const bot=data.bots.find((b:{id:string})=>b.id===id);
    const [driver="", selected] = value.startsWith("@") ? value.slice(1).split("#") : [];
    const model = selected ?? (bot?.driver === driver ? bot.assistantModel : driverDefault(driver)) ?? "";
    const approval = model ? driver+"#"+model : driver;
    if (!bot || !data.desktop) throw Error("请在 Windows 桌面端设置");
    if(driver) {
      if(!data[driver]) throw Error("未检测到 "+driver+" 客户端");
      if(!bot.binding || bot.driver!==driver || localStorage.getItem("valley.driver."+bot.binding)!==approval){
        if(!window.confirm("让"+bot.name+"使用 "+(driver==="agy"?"Antigravity":"Codex")+" · "+(model || (driver==="agy"?"Hydrogen Low":"默认模型"))+"？将消耗本机账号额度，今后在本机读档时自动连接。")) return data;
      }
    }
    const res=await apiFetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({op:driver?"native":"model",target:id,driver,model,preset:value,cap:"town",revision:data.revision})});
    const result=await res.json();
    if(!res.ok) throw Error(result.error);
    const binding=result.bots.find((b:{id:string})=>b.id===id)?.binding;
    if(binding && driver) localStorage.setItem("valley.driver."+binding,approval);
    driverRevision=result.driverWorld;
    return result;
  }
  async function restoreDrivers(revision:string){
    checkingDrivers=true;
    driverRevision=revision;
    try{
      let data=await readDrivers();
      if(!data.desktop || data.driverWorld!==revision) return;
      for(const b of data.bots) if(b.driver && !b.native && !b.online && b.id!==data.target){
        try{data=await chooseDriver(data,b.id,"@"+b.driver)}
        catch(e){showToast(String(e))}
      }
    }catch(e){showToast(String(e))}finally{checkingDrivers=false}
  }
  if (pairedView) document.querySelector('[data-manage-tab="assistant"]')?.remove();
  let activeManageTab: ManageTabId = "saves";
  let currentSaveSlot = "";
  let pendingDeleteSlot: string | null = null;
  let pendingDeleteTimer: number | null = null;
  let llmHasApiKey = false;
  let llmApiKeyMasked = "";
  let npcLlmHasApiKey = false;
  let npcLlmApiKeyMasked = "";
  let snapshotObjectUrl: string | null = null;
  let snapshotPreviewMode: "2d" | "3d" = "2d";

  function revokeSnapshotObjectUrl(): void {
    if (snapshotObjectUrl) {
      URL.revokeObjectURL(snapshotObjectUrl);
      snapshotObjectUrl = null;
    }
  }

  const LLM_PROTOCOL_HINTS: Record<LlmProtocol, { baseUrl: string; model: string }> = {
    "openai-compatible": {
      baseUrl: "例如：https://api.deepseek.com/v1（或 OpenRouter / Ollama / OneAPI 地址）",
      model: "例如：deepseek-v4.1-flash",
    },
    openai: {
      baseUrl: "留空默认官方端点（https://api.openai.com/v1）",
      model: "例如：gpt-4o-mini",
    },
    anthropic: {
      baseUrl: "留空默认官方端点（https://api.anthropic.com）",
      model: "例如：claude-sonnet-4-5",
    },
    google: {
      baseUrl: "留空默认官方端点（Google Gemini API）",
      model: "例如：gemini-2.5-flash",
    },
  };

  function formatSaveTime(ts: number): string {
    if (!Number.isFinite(ts) || ts <= 0) return "未知时间";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return "未知时间";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
      d.getMinutes(),
    )}:${pad(d.getSeconds())}`;
  }

  function setSavesFeedback(text: string, tone: "" | "ok" | "warn" | "err" = ""): void {
    if (!elSavesFeedback) return;
    if (!text) {
      elSavesFeedback.style.display = "none";
      elSavesFeedback.textContent = "";
      elSavesFeedback.classList.remove("ok", "warn", "err");
      return;
    }
    elSavesFeedback.style.display = "";
    elSavesFeedback.textContent = text;
    elSavesFeedback.classList.remove("ok", "warn", "err");
    if (tone) elSavesFeedback.classList.add(tone);
  }

  function setLlmFeedback(text: string, tone: "" | "ok" | "warn" | "err" = ""): void {
    if (!elLlmFeedback) return;
    elLlmFeedback.textContent = text;
    elLlmFeedback.classList.remove("ok", "warn", "err");
    if (tone) elLlmFeedback.classList.add(tone);
  }

  function normalizeNpcLlmMode(value: unknown): NpcLlmMode {
    return value === "custom" ? "custom" : "follow";
  }

  function syncNpcLlmVisibility(): void {
    const npcAiEnabled = Boolean(elLlmNpcAi?.checked);
    if (elNpcLlmPanel) {
      elNpcLlmPanel.classList.toggle("open", npcAiEnabled);
      elNpcLlmPanel.setAttribute("aria-hidden", npcAiEnabled ? "false" : "true");
    }
    const showCustom = npcAiEnabled && normalizeNpcLlmMode(elNpcLlmMode?.value) === "custom";
    if (elNpcLlmCustomFields) {
      elNpcLlmCustomFields.classList.toggle("open", showCustom);
      elNpcLlmCustomFields.setAttribute("aria-hidden", showCustom ? "false" : "true");
    }
  }

  function syncNpcLlmPlaceholders(): void {
    const protocol = (elNpcLlmProtocol?.value || "openai-compatible") as LlmProtocol;
    const hint = LLM_PROTOCOL_HINTS[protocol] ?? LLM_PROTOCOL_HINTS["openai-compatible"];
    if (elNpcLlmBaseUrl) elNpcLlmBaseUrl.placeholder = hint.baseUrl;
    if (elNpcLlmModel) elNpcLlmModel.placeholder = hint.model;
    if (elNpcLlmApiKey) {
      elNpcLlmApiKey.placeholder = npcLlmHasApiKey
        ? `已配置（${npcLlmApiKeyMasked || "已加密"}），留空则保持不变`
        : "填写对应平台的 API Key";
    }
  }

  function syncLlmPlaceholders(): void {
    const protocol = (elLlmProtocol?.value || "openai-compatible") as LlmProtocol;
    const hint = LLM_PROTOCOL_HINTS[protocol] ?? LLM_PROTOCOL_HINTS["openai-compatible"];
    if (elLlmBaseUrl) elLlmBaseUrl.placeholder = hint.baseUrl;
    if (elLlmModel) elLlmModel.placeholder = hint.model;
    if (elLlmApiKey) {
      elLlmApiKey.placeholder = llmHasApiKey
        ? `已配置（${llmApiKeyMasked || "已加密"}），留空则保持不变`
        : "填写对应平台的 API Key";
    }
    syncNpcLlmPlaceholders();
  }

  function clearPendingDelete(): void {
    pendingDeleteSlot = null;
    if (pendingDeleteTimer !== null) {
      window.clearTimeout(pendingDeleteTimer);
      pendingDeleteTimer = null;
    }
  }

  function renderSavesList(saves: SaveSlotInfo[]): void {
    if (!elSavesList) return;
    if (saves.length === 0) {
      elSavesList.innerHTML = `<div class="saves-empty">暂无已保存档位，可点击上方「存入当前档」或在下方「新建开局」</div>`;
      return;
    }
    elSavesList.innerHTML = saves
      .map((item) => {
        const isCurrent = item.slot === currentSaveSlot;
        const seasonText = SEASON_CN[item.season] ?? item.season ?? "春";
        const weatherText = item.weather ? ` · ${WEATHER_LABEL[item.weather] ?? item.weather}` : "";
        const botsText =
          Array.isArray(item.bots) && item.bots.length > 0 ? item.bots.join("、") : "暂无居民";
        const timeText = formatSaveTime(item.savedAt);
        const isConfirming = pendingDeleteSlot === item.slot;
        return `
          <div class="save-item${isCurrent ? " current" : ""}">
            <div class="save-item-main">
              <div class="save-item-top">
                <span class="save-item-slot">${escapeHtml(item.slot)}</span>
                ${isCurrent ? `<span class="save-badge-current">当前档位</span>` : ""}
              </div>
              <div class="save-item-meta">第 ${item.day} 天 · ${escapeHtml(seasonText)}${escapeHtml(weatherText)} · 居民：${escapeHtml(botsText)}</div>
              <div class="save-item-meta">保存于 ${escapeHtml(timeText)}</div>
            </div>
            <div class="save-item-actions">
              <button type="button" class="hud-btn" data-load-slot="${escapeHtml(item.slot)}">读取</button>
              <button type="button" class="hud-btn danger-btn${isConfirming ? " confirming" : ""}" data-delete-slot="${escapeHtml(item.slot)}">${
                isConfirming ? "确认移入？" : "移入废纸篓"
              }</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  let latestSavesCache: SaveSlotInfo[] = [];

  async function loadSavesList(silent = false): Promise<void> {
    if (!silent && elSavesList) {
      elSavesList.innerHTML = `<div class="saves-empty">正在读取存档列表…</div>`;
    }
    if (elBtnRefreshSaves) elBtnRefreshSaves.disabled = true;
    try {
      const res = await apiFetch("/api/saves", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        setSavesFeedback("需要访问令牌，请先点击右上角「需要令牌」填写 Token。", "err");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as SavesListResponse;
      if (!res.ok || data.ok === false) {
        setSavesFeedback(data.error || `读取存档列表失败（HTTP ${res.status}）`, "err");
        if (elSavesList) {
          elSavesList.innerHTML = `<div class="saves-empty">无法读取存档列表</div>`;
        }
        return;
      }
      currentSaveSlot = data.currentSlot || "";
      if (elManageCurrentSlot) {
        elManageCurrentSlot.textContent = currentSaveSlot || "未命名档位";
      }
      latestSavesCache = Array.isArray(data.saves) ? data.saves : [];
      clearPendingDelete();
      renderSavesList(latestSavesCache);
      if (!silent) setSavesFeedback("");
    } catch {
      setSavesFeedback("网络异常，无法读取存档列表。", "err");
      if (elSavesList) {
        elSavesList.innerHTML = `<div class="saves-empty">网络异常，请检查后端连接</div>`;
      }
    } finally {
      if (elBtnRefreshSaves) elBtnRefreshSaves.disabled = false;
    }
  }

  const LLM_MAX_TOKENS_MIN = 64;
  const LLM_MAX_TOKENS_MAX = 131072;
  const LLM_MAX_TOKENS_DEFAULT = 16384;
  const LLM_REASONING_LABELS: Record<LlmReasoningEffort, string> = {
    low: "低思考",
    medium: "中思考",
    high: "高思考",
    auto: "自动",
  };

  function normalizeReasoningEffort(value: unknown): LlmReasoningEffort {
    if (value === "low" || value === "medium" || value === "high" || value === "auto") {
      return value;
    }
    return "low";
  }

  function applyNpcLlmFromResponse(
    data: LlmConfigResponse,
    fallbackMode?: NpcLlmMode,
  ): NpcLlmMode {
    const npcMode = normalizeNpcLlmMode(data.npcLlmMode ?? fallbackMode);
    if (elNpcLlmMode) elNpcLlmMode.value = npcMode;
    const npcCfg = data.npcLlm;
    if (npcCfg) {
      if (elNpcLlmProtocol && npcCfg.protocol) elNpcLlmProtocol.value = npcCfg.protocol;
      if (elNpcLlmReasoning) {
        elNpcLlmReasoning.value = normalizeReasoningEffort(npcCfg.reasoningEffort);
      }
      if (elNpcLlmBaseUrl && npcCfg.baseURL !== undefined) elNpcLlmBaseUrl.value = npcCfg.baseURL;
      if (elNpcLlmModel && npcCfg.model !== undefined) elNpcLlmModel.value = npcCfg.model;
      npcLlmHasApiKey = Boolean(npcCfg.hasApiKey);
      npcLlmApiKeyMasked = npcCfg.apiKeyMasked ?? "";
    } else if (fallbackMode === undefined) {
      if (elNpcLlmProtocol) elNpcLlmProtocol.value = "openai-compatible";
      if (elNpcLlmReasoning) elNpcLlmReasoning.value = "low";
      if (elNpcLlmBaseUrl) elNpcLlmBaseUrl.value = "";
      if (elNpcLlmModel) elNpcLlmModel.value = "";
      npcLlmHasApiKey = false;
      npcLlmApiKeyMasked = "";
    }
    if (elNpcLlmApiKey) {
      elNpcLlmApiKey.value = "";
      elNpcLlmApiKey.type = "password";
    }
    if (elBtnToggleNpcLlmKey) elBtnToggleNpcLlmKey.textContent = "显示";
    syncNpcLlmPlaceholders();
    syncNpcLlmVisibility();
    return npcMode;
  }

  let configEpoch = 0;
  let configRequested = false;
  async function loadLlmConfig(): Promise<void> {
    const epoch = ++configEpoch;
    configRequested = true;
    const edits = new Set<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>();
    const watch = new AbortController();
    elLlmForm?.addEventListener("input", ({target}) => {
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) edits.add(target);
    }, {signal: watch.signal});
    elLlmProviderQuick?.addEventListener("click", () => {
      if (elLlmProtocol) edits.add(elLlmProtocol);
      if (elLlmBaseUrl) edits.add(elLlmBaseUrl);
    }, {signal: watch.signal});
    let loaded = false;
    setLlmFeedback("正在读取当前模型配置…", "warn");
    try {
      const res = await apiFetch("/api/config/llm", { cache: "no-store" });
      if (epoch !== configEpoch) return;
      if (res.status === 401) {
        handleUnauthorized();
        setLlmFeedback("需要访问令牌，请先点击右上角「需要令牌」填写 Token。", "err");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as LlmConfigResponse;
      if (epoch !== configEpoch) return;
      const restore = Array.from(edits, field => {
        const value = field.value;
        const checked = field instanceof HTMLInputElement && field.checked;
        return () => {
          if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = checked;
          else field.value = value;
        };
      });
      if (!res.ok || data.ok === false) {
        setLlmFeedback(data.error || `读取模型配置失败（HTTP ${res.status}）`, "err");
        return;
      }
      if (elLlmProtocol && data.protocol) elLlmProtocol.value = data.protocol;
      if (elLlmMode && data.mode) elLlmMode.value = data.mode;
      if (elLlmBaseUrl) elLlmBaseUrl.value = data.baseURL ?? "";
      if (elLlmModel) elLlmModel.value = data.model ?? "";
      const reasoningEffort = normalizeReasoningEffort(data.reasoningEffort);
      fillNetwork((data as {network?:PublicLlmPreset["network"]}).network);
      if (elLlmReasoningEffort) elLlmReasoningEffort.value = reasoningEffort;
      const maxTokensVal =
        typeof data.maxTokens === "number" &&
        Number.isFinite(data.maxTokens) &&
        data.maxTokens >= LLM_MAX_TOKENS_MIN &&
        data.maxTokens <= LLM_MAX_TOKENS_MAX
          ? Math.round(data.maxTokens)
          : LLM_MAX_TOKENS_DEFAULT;
      if (elLlmMaxTokens) elLlmMaxTokens.value = String(maxTokensVal);
      if (elLlmVision) elLlmVision.checked = Boolean(data.vision);
      if (elLlmNpcAi) elLlmNpcAi.checked = Boolean(data.npcAiDialogue);
      const proactiveVal = data.proactiveChat !== false;
      if (elLlmProactiveChat) elLlmProactiveChat.checked = proactiveVal;
      if (elChatProactiveToggle) elChatProactiveToggle.checked = proactiveVal;
      if (elLlmApiKey) {
        elLlmApiKey.value = "";
        elLlmApiKey.type = "password";
      }
      if (elBtnToggleLlmKey) elBtnToggleLlmKey.textContent = "显示";
      llmHasApiKey = Boolean(data.hasApiKey);
      llmApiKeyMasked = data.apiKeyMasked ?? "";
      activePresetIdForModels = "";
      activePresetHasApiKey = false;
      const npcMode = applyNpcLlmFromResponse(data);
      restore.forEach(fn => fn());
      syncNpcLlmVisibility();
      syncNpcLlmPlaceholders();
      loaded = true;
      if (!edits.size) void fetchLiveLlmModels({ silent: true });
      syncLlmPlaceholders();
      const snap = data as unknown as LlmPresetsSnapshot;
      llmPresetBar?.sync(snap);
      saveModelAssignPanel?.sync(snap);

      const keyHint = llmHasApiKey ? `密钥已配置（${llmApiKeyMasked}）` : "尚未配置 API Key";
      const visionHint = data.vision ? "视觉已开启" : "视觉未开启";
      const npcAiHint = data.npcAiDialogue
        ? npcMode === "custom"
          ? "NPC对话AI已开启（独立模型）"
          : "NPC对话AI已开启（跟随主模型）"
        : "NPC对话AI未开启";
      setLlmFeedback(
        `当前模式：${data.mode ?? "fake"} · 协议：${data.protocol ?? "openai-compatible"} · 思考：${LLM_REASONING_LABELS[reasoningEffort]} · maxTokens：${maxTokensVal} · ${visionHint} · ${npcAiHint} · ${keyHint}`,
        "ok",
      );
    } catch {
      if (epoch === configEpoch) setLlmFeedback("网络异常，无法读取当前模型配置。", "err");
    } finally {
      watch.abort();
      if (epoch === configEpoch && !loaded) configRequested = false;
    }
  }

  async function postLlmPatch(patch: Record<string, unknown>): Promise<LlmPresetsSnapshot | null> {
    const res = await apiFetch("/api/config/llm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.status === 401) {
      handleUnauthorized();
      setLlmFeedback("需要访问令牌，请先填写 Token。", "err");
      return null;
    }
    const data = (await res.json().catch(() => ({}))) as LlmPresetsSnapshot & { ok?: boolean; error?: string };
    if (!res.ok || data.ok === false) {
      const errMsg = data.error || `保存配置失败（HTTP ${res.status}）`;
      setLlmFeedback(errMsg, "err");
      showToast(errMsg);
      return null;
    }
    llmPresetBar?.sync(data);
    saveModelAssignPanel?.sync(data);
    return data;
  }

  let activePresetIdForModels = "";
  const field=(id:string)=>document.getElementById("net-"+id) as HTMLInputElement;
  function syncNetwork(){
    const enabled=field("mode").value==="proxy";
    field("proxy").parentElement!.style.display=enabled?"":"none";
    field("first").disabled=field("idle").disabled=field("stream").value==="off";
  }
  function fillNetwork(n?:PublicLlmPreset["network"]){
    field("mode").value=n?.proxy?"proxy":"direct";
    field("proxy").value=n?.proxy||"http://127.0.0.1:7897";
    field("stream").value=n?.stream===false?"off":"on";
    field("first").value=String(n?.first??20);
    field("idle").value=String(n?.idle??15);
    field("total").value=String(n?.total??45);
    syncNetwork();
  }
  function readNetwork(){
    return {proxy:field("mode").value==="proxy"?field("proxy").value.trim()||"invalid":"",
      stream:field("stream").value==="on",first:Number(field("first").value),
      idle:Number(field("idle").value),total:Number(field("total").value)};
  }
  for(const id of ["mode","stream"])field(id)?.addEventListener("change",syncNetwork);
  let activePresetHasApiKey = false;
  let modelFetchSeq = 0;

  const QUICK_PROVIDERS: Record<string, { protocol: PublicLlmPreset["protocol"]; baseURL: string }> = {
    deepseek: { protocol: "openai-compatible", baseURL: "https://api.deepseek.com/v1" },
    openai: { protocol: "openai", baseURL: "https://api.openai.com/v1" },
    anthropic: { protocol: "anthropic", baseURL: "https://api.anthropic.com" },
    google: { protocol: "google", baseURL: "https://generativelanguage.googleapis.com/v1beta" },
    openrouter: { protocol: "openai-compatible", baseURL: "https://openrouter.ai/api/v1" },
    siliconflow: { protocol: "openai-compatible", baseURL: "https://api.siliconflow.cn/v1" },
    ollama: { protocol: "openai-compatible", baseURL: "http://127.0.0.1:11434/v1" },
  };

  function populateModelChoices(models: readonly string[], emptyOrHeaderText: string): void {
    const unique = [...new Set(models.map((m) => m.trim()).filter(Boolean))];
    const current = elLlmModel?.value.trim() ?? "";
    if (elLlmModelOptions) {
      elLlmModelOptions.replaceChildren();
      for (const id of unique) {
        const opt = document.createElement("option");
        opt.value = id;
        elLlmModelOptions.appendChild(opt);
      }
    }
    if (elLlmModelSelect) {
      elLlmModelSelect.replaceChildren();
      const head = document.createElement("option");
      head.value = "";
      head.textContent = unique.length > 0
        ? `— ${emptyOrHeaderText}（共 ${unique.length} 个，点击快速填入）—`
        : `— ${emptyOrHeaderText} —`;
      elLlmModelSelect.appendChild(head);
      for (const id of unique) {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = id;
        elLlmModelSelect.appendChild(opt);
      }
      elLlmModelSelect.value = unique.includes(current) ? current : "";
    }
  }

  function canAutoFetchModels(): boolean {
    const proto = elLlmProtocol?.value || "openai-compatible";
    const base = (elLlmBaseUrl?.value || "").trim();
    const typedKey = (elLlmApiKey?.value || "").trim();
    const hasEndpoint = Boolean(base) || proto === "openai" || proto === "anthropic" || proto === "google";
    if (!hasEndpoint) return false;
    const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(base);
    return Boolean(typedKey || activePresetHasApiKey || llmHasApiKey || isLocal);
  }

  async function fetchLiveLlmModels(opts: { silent?: boolean } = {}): Promise<void> {
    const silent = Boolean(opts.silent);
    if (silent && !canAutoFetchModels()) {
      populateModelChoices([], "填好接口地址与 API Key 后将自动拉取实时模型列表");
      return;
    }
    const seq = ++modelFetchSeq;
    const prevText = elBtnFetchLlmModels?.textContent ?? "拉取列表";
    if (elBtnFetchLlmModels) {
      elBtnFetchLlmModels.disabled = true;
      elBtnFetchLlmModels.textContent = "拉取中…";
    }
    populateModelChoices([], "正在从接口拉取实时模型列表…");
    try {
      const res = await apiFetch("/api/config/llm/models", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          protocol: elLlmProtocol?.value || "openai-compatible",
          baseURL: elLlmBaseUrl?.value ?? "",
          apiKey: elLlmApiKey?.value ?? "",
          ...(activePresetIdForModels ? { presetId: activePresetIdForModels } : {}),
          network:readNetwork(),
        }),
      });
      if (seq !== modelFetchSeq) return;
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        models?: string[];
        error?: string;
      };
      if (data.ok && Array.isArray(data.models) && data.models.length > 0) {
        populateModelChoices(data.models, "接口实时模型列表");
        if (!silent) {
          setLlmFeedback(`已从当前接口拉取 ${data.models.length} 个实时可用模型，可在下拉框点选。`, "ok");
          showToast(`已拉取 ${data.models.length} 个实时模型`);
        }
      } else {
        populateModelChoices([], data.error || "未能拉取到模型列表，可检查地址/Key 后点「拉取列表」或手动输入");
        if (!silent) {
          setLlmFeedback(data.error || "拉取模型列表失败，请检查接口地址与 API Key（或直接手动输入模型名）", "warn");
          showToast(data.error || "拉取失败，请检查接口地址与 API Key");
        }
      }
    } catch {
      if (seq !== modelFetchSeq) return;
      populateModelChoices([], "网络异常，未能拉取到模型列表");
      if (!silent) {
        setLlmFeedback("网络异常，无法拉取模型列表。", "err");
      }
    } finally {
      if (seq === modelFetchSeq && elBtnFetchLlmModels) {
        elBtnFetchLlmModels.disabled = false;
        elBtnFetchLlmModels.textContent = prevText || "拉取列表";
      }
    }
  }

  elLlmModelSelect?.addEventListener("change", () => {
    if (elLlmModelSelect.value && elLlmModel) {
      elLlmModel.value = elLlmModelSelect.value;
    }
  });
  elLlmProtocol?.addEventListener("change", () => {
    void fetchLiveLlmModels({ silent: true });
  });
  elLlmBaseUrl?.addEventListener("change", () => {
    void fetchLiveLlmModels({ silent: true });
  });
  elLlmApiKey?.addEventListener("change", () => {
    void fetchLiveLlmModels({ silent: true });
  });
  elLlmProviderQuick?.querySelectorAll<HTMLButtonElement>("[data-llm-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.llmQuick ?? "";
      const preset = QUICK_PROVIDERS[key];
      if (!preset) return;
      if (elLlmProtocol) elLlmProtocol.value = preset.protocol;
      if (elLlmBaseUrl) elLlmBaseUrl.value = preset.baseURL;
      if (canAutoFetchModels()) {
        void fetchLiveLlmModels({ silent: false });
      } else {
        populateModelChoices([], `已填入 ${btn.textContent?.trim() ?? key} 地址，填写 API Key 后自动拉取模型`);
        showToast(`已填入 ${btn.textContent?.trim() ?? key} 接口地址，填好 Key 后将自动拉取实际模型列表`);
      }
    });
  });
  elBtnFetchLlmModels?.addEventListener("click", () => {
    void fetchLiveLlmModels({ silent: false });
  });

  const elLlmPresetBarHost = document.getElementById("llm-preset-bar-host");
  const llmPresetBar = elLlmPresetBarHost
    ? createLlmPresetBar({
        host: elLlmPresetBarHost,
        readForm: () => {
          const maxRaw = Number(elLlmMaxTokens?.value);
          return {
            protocol: (elLlmProtocol?.value || "openai-compatible") as PublicLlmPreset["protocol"],
            baseURL: elLlmBaseUrl?.value ?? "",
            apiKey: elLlmApiKey?.value ?? "",
            model: elLlmModel?.value ?? "",
            reasoningEffort: normalizeReasoningEffort(elLlmReasoningEffort?.value),
            network:readNetwork(),
            ...(Number.isSafeInteger(maxRaw) && maxRaw >= LLM_MAX_TOKENS_MIN && maxRaw <= LLM_MAX_TOKENS_MAX
              ? { maxTokens: maxRaw }
              : {}),
          };
        },
        onLoadPreset: (preset) => {
          activePresetIdForModels = preset.id;
          fillNetwork(preset.network);
          activePresetHasApiKey = Boolean(preset.hasApiKey);
          if (elLlmProtocol) elLlmProtocol.value = preset.protocol;
          if (elLlmBaseUrl) elLlmBaseUrl.value = preset.baseURL;
          if (elLlmModel) elLlmModel.value = preset.model;
          if (elLlmReasoningEffort) elLlmReasoningEffort.value = normalizeReasoningEffort(preset.reasoningEffort);
          if (elLlmMaxTokens && preset.maxTokens) elLlmMaxTokens.value = String(preset.maxTokens);
          if (elLlmApiKey) {
            elLlmApiKey.value = "";
            elLlmApiKey.placeholder = preset.hasApiKey
              ? `预设已存 Key（${preset.apiKeyMasked}），留空则保持不变`
              : "未单独填写 Key（将沿用默认主 Key）";
          }
          void fetchLiveLlmModels({ silent: true });
        },
        onLoadDefault: () => {
          activePresetIdForModels = "";
          void loadLlmConfig();
        },
        savePatch: postLlmPatch,
        onNotify: (msg) => showToast(msg),
      })
    : null;

  const elSaveModelAssignHost = document.getElementById("save-model-assign-host");
  const elSaveSettingsActiveBody = document.getElementById("save-settings-active-body");
  const saveModelAssignPanel = elSaveModelAssignHost
    ? createSaveModelAssignPanel({
        host: elSaveModelAssignHost,
        activeBody: elSaveSettingsActiveBody,
        onOpenLlmTab: () => switchManageTab("llm"),
        changeDriver:pairedView?undefined:async (id,value,slot)=>{
          try{
            if(!desktopDrivers) return;
            const data=await readDrivers();
            if(data.slot!==slot) throw Error("存档已切换");
            await chooseDriver(data,id,value);
            await loadLlmConfig();
          }catch(e){showToast(String(e))}
        },
        savePatch: postLlmPatch,
        onNotify: (msg) => showToast(msg),
      })
    : null;

  document.getElementById("btn-cancel-save-settings")?.addEventListener("click", () => {
    closeManageModal();
  });

  // 「存档设置」里的模式与开关改为切换即保存，无需手动点按钮
  elLlmMode?.addEventListener("change", () => {
    void postLlmPatch({ mode: elLlmMode.value }).then((ok) => {
      if (ok) showToast("已切换当前存档运行模式");
    });
  });
  elLlmVision?.addEventListener("change", () => {
    void postLlmPatch({ vision: elLlmVision.checked }).then((ok) => {
      if (ok) showToast(elLlmVision.checked ? "已开启视觉看图" : "已关闭视觉看图");
    });
  });
  elLlmNpcAi?.addEventListener("change", () => {
    void postLlmPatch({ npcAiDialogue: elLlmNpcAi.checked }).then((ok) => {
      if (ok) showToast(elLlmNpcAi.checked ? "已开启 NPC AI 实时对话" : "已关闭 NPC AI 实时对话");
    });
  });
  elLlmProactiveChat?.addEventListener("change", () => {
    const val = elLlmProactiveChat.checked;
    if (elChatProactiveToggle) elChatProactiveToggle.checked = val;
    void postLlmPatch({ proactiveChat: val }).then((ok) => {
      if (ok) showToast(val ? "已允许居民主动推送消息" : "已关闭居民主动推送消息");
    });
  });

  const exportLog=document.querySelector<HTMLButtonElement>("#diagnostic-export");
  const logStatus=document.querySelector<HTMLElement>("#diagnostic-tools small");
  if(exportLog && logStatus) exportLog.onclick=async()=>{
    exportLog.disabled=true;
    try{
      const res=await apiFetch("/api/diagnostics",{cache:"no-store"});
      if(!res.ok) throw Error();
      const summary=await res.json();
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([JSON.stringify(summary,null,2)],{type:"application/json"}));
      link.download="valley-report-"+Date.now()+".json";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),5000);
      logStatus.textContent=summary.failed?"部分日志未能保存或清理，请检查磁盘空间和权限。":"已请求下载 "+summary.events.length+" 条事件，不含对话正文。";
    }catch{ logStatus.textContent="无法读取摘要，请检查连接后重试。"; }
    finally{exportLog.disabled=false;}
  };
  const elUsageConsoleHost = document.getElementById("usage-console-host");
  const usageConsole = elUsageConsoleHost
    ? createUsageConsole({
        host: elUsageConsoleHost,
        setAllowance: async (slot, calls) => {
          const res = await apiFetch("/api/usage/allowance", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slot, calls }),
          });
          if (!res.ok) throw new Error((await res.json()).error || "未能设置额度");
        },
        fetchUsage: async (pricingId, custom, scope) => {
          const qs = new URLSearchParams({ pricing: pricingId, scope });
          if (pricingId === "custom" && custom) {
            qs.set("symbol", custom.symbol);
            qs.set("in", String(custom.inputPerM));
            qs.set("cached", String(custom.cachedInputPerM));
            qs.set("out", String(custom.outputPerM));
          }
          const res = await apiFetch(`/api/usage?${qs.toString()}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        },
        requestShutdown: async () => {
          const res = await apiFetch("/api/control/shutdown", { method: "POST" });
          const result = await res.json();
          if (!res.ok || !result.ok) throw new Error(result.error || "未能保存进度，请重试。");
          return result;
        },
        onNotify: (msg) => showToast(msg),
      })
    : null;

  const elChannelsPanelHost = document.getElementById("channels-panel-host");
  const channelsPanel = elChannelsPanelHost
    ? createChannelsPanel({
        host: elChannelsPanelHost,
        fetchChannels: async () => {
          const res = await apiFetch("/api/config/channels");
          return res.json();
        },
        saveChannels: async (payload) => {
          const res = await apiFetch("/api/config/channels", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          return res.json();
        },
        testChannel: async (channel, text) => {
          const res = await apiFetch("/api/config/channels/test", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ channel, ...(text ? { text } : {}) }),
          });
          return res.json();
        },
        requestWechatQr: async (baseUrl) => {
          const res = await apiFetch("/api/config/channels/wechat/qrcode", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(baseUrl ? { baseUrl } : {}),
          });
          return res.json();
        },
        pollWechatQrStatus: async (qrcode, baseUrl) => {
          const qs = new URLSearchParams({ qrcode });
          if (baseUrl) qs.set("baseUrl", baseUrl);
          const res = await apiFetch(`/api/config/channels/wechat/qrcode-status?${qs.toString()}`);
          return res.json();
        },
        startQqQr: async () => {
          const res = await apiFetch("/api/config/channels/qq/qr-start", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          });
          return res.json();
        },
        pollQqQrStatus: async () => {
          const res = await apiFetch("/api/config/channels/qq/qr-status");
          return res.json();
        },
        cancelQqQr: async () => {
          await apiFetch("/api/config/channels/qq/qr-cancel", { method: "POST" });
        },
        onNotify: (msg) => showToast(msg),
      })
    : null;

  const impressions = document.getElementById("companion-impressions")!;
  let impressionEpoch = 0;
  async function loadImpressions(epoch: number) {
    if (pairedView || !serverStarted) return;
    const select = impressions.querySelector("select")!;
    const input = impressions.querySelector("textarea")!;
    const save = impressions.querySelector("button")!;
    const status = impressions.querySelector("span")!;
    try {
      const res = await apiFetch("/api/impressions", {cache:"no-store"});
      if (!res.ok) return;
      type Pair = {botId:string; peerId:string; from:string; to:string; impression:string};
      const {revision, pairs} = await res.json() as {revision:string; pairs:Pair[]};
      if (epoch !== impressionEpoch || !pairs.length) return;
      const drafts = pairs.map(p => p.impression);
      select.replaceChildren(...pairs.map(p => new Option(p.from + " 对 " + p.to + " 的印象")));
      const display = () => {
        input.value = drafts[select.selectedIndex]!;
        save.disabled = input.value === pairs[select.selectedIndex]!.impression;
        status.textContent = "";
      };
      select.onchange = display;
      input.oninput = () => {
        drafts[select.selectedIndex] = input.value;
        save.disabled = input.value.trim() === pairs[select.selectedIndex]!.impression;
        status.textContent = "";
      };
      save.onclick = async () => {
        const index = select.selectedIndex, pair = pairs[index]!;
        const impression = input.value.trim();
        select.disabled = input.disabled = save.disabled = true;
        try {
          const result = await apiFetch("/api/impressions", {method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({revision, botId:pair.botId, peerId:pair.peerId, previous:pair.impression, impression})});
          const reply = await result.json();
          if (epoch !== impressionEpoch) return;
          if (!reply.ok) throw new Error(reply.error);
          input.value = drafts[index] = pair.impression = impression;
          status.textContent = "已保存";
        } catch (err) {
          if (epoch === impressionEpoch) {
            status.textContent = err instanceof Error ? err.message : "保存失败";
            save.disabled = false;
          }
        } finally {
          if (epoch === impressionEpoch) select.disabled = input.disabled = false;
        }
      };
      select.disabled = input.disabled = false;
      display();
      impressions.hidden = false;
    } catch { if (epoch === impressionEpoch) showToast("未能读取同伴印象"); }
  }
  function switchManageTab(tab: ManageTabId): void {
    impressions.hidden = true;
    impressionEpoch++;
    if (tab === "save-settings") void loadImpressions(impressionEpoch);
    assistants.stop();
    activeManageTab = tab;
    document.querySelectorAll<HTMLButtonElement>("[data-manage-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.manageTab === tab);
    });
    document.querySelectorAll<HTMLElement>("[data-manage-pane]").forEach((pane) => {
      pane.classList.toggle("active", pane.dataset.managePane === tab);
    });
    if (tab === "saves") {
      void loadSavesList();
    } else if (tab === "assistant") {
      assistants.open();
    } else if (tab === "console") {
      void usageConsole?.refresh();
    } else if (tab === "channels") {
      void channelsPanel?.refresh();
    } else if (!configRequested) {
      void loadLlmConfig();
    }
  }

  function openManageModal(initialTab: ManageTabId = activeManageTab): void {
    if (!elManageModal) return;
    elManageModal.classList.add("open");
    elManageModal.setAttribute("aria-hidden", "false");
    switchManageTab(initialTab);
    document.getElementById("btn-close-manage")?.focus();
  }

  function closeManageModal(): void {
    configEpoch++;
    configRequested = false;
    assistants.stop();
    if (!elManageModal) return;
    clearPendingDelete();
    impressionEpoch++;
    impressions.hidden = true;
    elManageModal.classList.remove("open");
    elManageModal.setAttribute("aria-hidden", "true");
  }

  elBtnManageModal?.addEventListener("click", () => openManageModal());
  document.getElementById("btn-close-manage")?.addEventListener("click", closeManageModal);
  document.getElementById("btn-cancel-saves")?.addEventListener("click", closeManageModal);
  document.getElementById("btn-cancel-llm")?.addEventListener("click", closeManageModal);
  onBackdropClick(elManageModal, () => closeManageModal());

  document.querySelectorAll<HTMLButtonElement>("[data-manage-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = (btn.dataset.manageTab ?? "saves") as ManageTabId;
      switchManageTab(tab);
    });
  });

  elBtnRefreshSaves?.addEventListener("click", () => {
    void loadSavesList();
  });

  elBtnSaveCurrent?.addEventListener("click", async (event) => {
    if (savingWorld || event.detail > 1) return;
    savingWorld = true;
    elBtnSaveCurrent.disabled = true;
    setSavesFeedback("正在写入当前存档…", "warn");
    try {
      const appearanceSaved = await pushAppearance();
      const res = await apiFetch("/api/saves/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(currentSaveSlot ? { slot: currentSaveSlot } : {}),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        slot?: string;
        savedAt?: number;
        error?: string;
      };
      if (res.status === 409) {
        setSavesFeedback(data.error || "世界正在处理其他存档操作，请稍后再试。", "warn");
        return;
      }
      if (!res.ok || !data.ok) {
        setSavesFeedback(data.error || `保存失败（HTTP ${res.status}）`, "err");
        return;
      }
      const slotName = data.slot || currentSaveSlot || "当前档";
      const message = `已存入「${slotName}」` + (appearanceSaved ? "" : "，外观同步失败，请重试");
      setSavesFeedback(message, appearanceSaved ? "ok" : "warn");
      showToast(message);
      await loadSavesList(true);
    } catch {
      setSavesFeedback("网络异常，保存当前档失败。", "err");
    } finally {
      savingWorld = false;
      elBtnSaveCurrent.disabled = false;
    }
  });

  const elBtnHudReturnTitle = document.getElementById("btn-hud-return-title") as HTMLButtonElement | null;
  async function handleReturnToTitle(triggerBtn?: HTMLButtonElement | null): Promise<void> {
    if (triggerBtn?.disabled) return;
    if (!serverStarted) {
      titleScreen.open();
      return;
    }
    if (triggerBtn) triggerBtn.disabled = true;
    if (elBtnReturnTitle) elBtnReturnTitle.disabled = true;
    setSavesFeedback("正在保存并返回起始页…", "warn");
    try {
      if (studioDirty && !(await pushAppearance())) {
        setSavesFeedback("外观保存失败，未返回起始页，请稍后重试。", "err");
        showToast("外观保存失败，未返回起始页");
        return;
      }
      const res = await apiFetch("/api/saves/return-title", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean; slot?: string; error?: string;
      };
      if (res.status === 401) handleUnauthorized();
      if (res.status === 409) {
        const msg = data.error || "计划仍在结算或有其他存档操作，请等待完成后重试。";
        setSavesFeedback(msg, "warn");
        showToast(msg);
        return;
      }
      if (!res.ok || !data.ok) {
        const msg = data.error || `保存并返回失败（HTTP ${res.status}）`;
        setSavesFeedback(msg, "err");
        showToast(msg);
        return;
      }
      currentSaveSlot = data.slot || currentSaveSlot;
      closeManageModal();
      syncStartScreen(false);
      void titleScreen.refresh();
    } catch {
      setSavesFeedback("网络异常，保存并返回起始页失败。", "err");
      showToast("网络异常，返回起始页失败");
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
      if (elBtnReturnTitle) elBtnReturnTitle.disabled = false;
    }
  }
  elBtnReturnTitle?.addEventListener("click", () => { void handleReturnToTitle(elBtnReturnTitle); });
  elBtnHudReturnTitle?.addEventListener("click", () => { void handleReturnToTitle(elBtnHudReturnTitle); });

  elSavesList?.addEventListener("click", async (e) => {
    const target = e.target as HTMLElement | null;
    const loadBtn = target?.closest<HTMLButtonElement>("[data-load-slot]");
    if (loadBtn) {
      const slot = loadBtn.dataset.loadSlot;
      if (!slot) return;
      loadBtn.disabled = true;
      setSavesFeedback(`正在读取存档「${slot}」…`, "warn");
      try {
        const res = await apiFetch("/api/saves/load", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ slot }),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          slot?: string;
          day?: number;
          season?: string;
          error?: string;
        };
        if (res.status === 409) {
          setSavesFeedback(data.error || "世界正在处理其他存档操作，请稍后再试。", "warn");
          return;
        }
        if (res.status === 404) {
          setSavesFeedback(data.error || `未找到存档「${slot}」`, "err");
          await loadSavesList(true);
          return;
        }
        if (!res.ok || !data.ok) {
          setSavesFeedback(data.error || `读取失败（HTTP ${res.status}）`, "err");
          return;
        }
        currentSaveSlot = data.slot || slot;
        selectedBotId = null;
        lastBotPillsKey = "";
        closeManageModal();
        await pollState();
        const seasonCn = SEASON_CN[data.season ?? ""] ?? data.season ?? "";
        const dayHint = data.day ? `（${seasonCn ? `${seasonCn} · ` : ""}第 ${data.day} 天）` : "";
        showToast(`已读取存档「${currentSaveSlot}」${dayHint}`);
      } catch {
        setSavesFeedback("网络异常，读取存档失败。", "err");
      } finally {
        loadBtn.disabled = false;
      }
      return;
    }

    const delBtn = target?.closest<HTMLButtonElement>("[data-delete-slot]");
    if (delBtn) {
      const slot = delBtn.dataset.deleteSlot;
      if (!slot) return;
      if (pendingDeleteSlot !== slot) {
        clearPendingDelete();
        pendingDeleteSlot = slot;
        renderSavesList(latestSavesCache);
        setSavesFeedback(`再次点击「确认移入？」将把「${slot}」移入废纸篓（可手工恢复）。`, "warn");
        pendingDeleteTimer = window.setTimeout(() => {
          pendingDeleteSlot = null;
          pendingDeleteTimer = null;
          renderSavesList(latestSavesCache);
        }, 3500);
        return;
      }

      clearPendingDelete();
      delBtn.disabled = true;
      setSavesFeedback(`正在将「${slot}」移入废纸篓…`, "warn");
      try {
        const res = await apiFetch("/api/saves/delete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ slot }),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          slot?: string;
          archivedTo?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setSavesFeedback(data.error || `移入废纸篓失败（HTTP ${res.status}）`, "err");
          return;
        }
        setSavesFeedback(`已将「${slot}」移入废纸篓。`, "ok");
        showToast(`存档「${slot}」已移入废纸篓`);
        await loadSavesList(true);
      } catch {
        setSavesFeedback("网络异常，移入废纸篓失败。", "err");
      } finally {
        delBtn.disabled = false;
      }
    }
  });

  elNewSaveForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!elBtnCreateNewSave) return;
    const slot = elNewSaveSlot?.value.trim() || undefined;
    const residentName = elNewSaveResident?.value.trim() || "小满";
    const baseBackground = elNewSaveBg?.value.trim() || "";
    const background = elNewSaveAiOutfit.checked
      ? `${baseBackground}${baseBackground ? "\n" : ""}请在首轮调用 wardrobe，根据自己的性格自由搭配一套穿搭。`
      : baseBackground || undefined;
    const openStudio = elNewSaveOpenStudio.checked;
    if (background && background.length > 2000) {
      setSavesFeedback("背景简介加上 AI 穿搭引导不能超过 2000 字，请缩短简介后重试。", "err");
      return;
    }
    const traits = (elNewSaveTraits?.value || "")
      .split(/[,，、]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    elBtnCreateNewSave.disabled = true;
    setSavesFeedback("正在创建新档并初始化小镇…", "warn");
    try {
      const res = await apiFetch("/api/saves/new", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slot,
          residentName,
          background,
          outfitPreset: elNewSaveOutfit?.value || undefined,
          traits: traits.length > 0 ? traits : undefined,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        slot?: string;
        day?: number;
        season?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setSavesFeedback(data.error || `新建开局失败（HTTP ${res.status}）`, "err");
        return;
      }
      currentSaveSlot = data.slot || slot || "";
      if (elNewSaveSlot) elNewSaveSlot.value = "";
      if (elNewSaveBg) elNewSaveBg.value = "";
      if (elNewSaveTraits) elNewSaveTraits.value = "";
      if (elCharDrawer.classList.contains("open")) closeStudioDrawer();
      selectedBotId = null;
      lastBotBagCounts.clear();
      previousResidentGiftIds = undefined;
      lastBotPillsKey = "";
      closeManageModal();
      await pollState();
      if (openStudio) elBtnChar.click();
      soundscape.playFoley("valley");
      showToast(`已开启新档「${currentSaveSlot || "新世界"}」· 居民「${residentName}」报到`);
    } catch {
      setSavesFeedback("网络异常，新建开局失败。", "err");
    } finally {
      elBtnCreateNewSave.disabled = false;
    }
  });

  elLlmProtocol?.addEventListener("change", syncLlmPlaceholders);
  elLlmNpcAi?.addEventListener("change", syncNpcLlmVisibility);
  elNpcLlmMode?.addEventListener("change", syncNpcLlmVisibility);
  elNpcLlmProtocol?.addEventListener("change", syncNpcLlmPlaceholders);

  elBtnToggleLlmKey?.addEventListener("click", () => {
    if (!elLlmApiKey || !elBtnToggleLlmKey) return;
    const isHidden = elLlmApiKey.type === "password";
    elLlmApiKey.type = isHidden ? "text" : "password";
    elBtnToggleLlmKey.textContent = isHidden ? "隐藏" : "显示";
  });

  elBtnToggleNpcLlmKey?.addEventListener("click", () => {
    if (!elNpcLlmApiKey || !elBtnToggleNpcLlmKey) return;
    const isHidden = elNpcLlmApiKey.type === "password";
    elNpcLlmApiKey.type = isHidden ? "text" : "password";
    elBtnToggleNpcLlmKey.textContent = isHidden ? "隐藏" : "显示";
  });

  interface NpcLlmConfigPayload {
    protocol: LlmProtocol;
    baseURL: string;
    model: string;
    reasoningEffort: LlmReasoningEffort;
    apiKey?: string;
  }

  interface LlmConfigPayload {
    protocol: LlmProtocol;
    mode: LlmMode;
    baseURL: string;
    model: string;
    vision: boolean;
    npcAiDialogue: boolean;
    proactiveChat: boolean;
    npcLlmMode: NpcLlmMode;
    npcLlm: NpcLlmConfigPayload;
    reasoningEffort: LlmReasoningEffort;
    maxTokens?: number;
    apiKey?: string;
  }

  function collectNpcLlmPayload(): { npcLlmMode: NpcLlmMode; npcLlm: NpcLlmConfigPayload } {
    const npcLlmMode = normalizeNpcLlmMode(elNpcLlmMode?.value);
    const protocol = (elNpcLlmProtocol?.value || "openai-compatible") as LlmProtocol;
    const baseURL = elNpcLlmBaseUrl?.value.trim() ?? "";
    const model = elNpcLlmModel?.value.trim() ?? "";
    const reasoningEffort = normalizeReasoningEffort(elNpcLlmReasoning?.value);
    const rawKey = elNpcLlmApiKey?.value.trim() ?? "";
    const npcLlm: NpcLlmConfigPayload = {
      protocol,
      baseURL,
      model,
      reasoningEffort,
    };
    if (rawKey) npcLlm.apiKey = rawKey;
    return { npcLlmMode, npcLlm };
  }

  function collectLlmPayload():
    | { ok: true; payload: LlmConfigPayload }
    | { ok: false; error: string } {
    const protocol = (elLlmProtocol?.value || "openai-compatible") as LlmProtocol;
    const mode = (elLlmMode?.value || "fake") as LlmMode;
    const baseURL = elLlmBaseUrl?.value.trim() ?? "";
    const model = elLlmModel?.value.trim() ?? "";
    const vision = Boolean(elLlmVision?.checked);
    const npcAiDialogue = Boolean(elLlmNpcAi?.checked);
    const proactiveChat = elLlmProactiveChat ? Boolean(elLlmProactiveChat.checked) : true;
    const reasoningEffort = normalizeReasoningEffort(elLlmReasoningEffort?.value);
    const rawKey = elLlmApiKey?.value.trim() ?? "";
    const rawMaxTokens = elLlmMaxTokens?.value.trim() ?? "";
    const { npcLlmMode, npcLlm } = collectNpcLlmPayload();

    let maxTokens: number | undefined = undefined;
    if (rawMaxTokens !== "") {
      const parsed = Number(rawMaxTokens);
      if (
        !Number.isFinite(parsed) ||
        !Number.isInteger(parsed) ||
        parsed < LLM_MAX_TOKENS_MIN ||
        parsed > LLM_MAX_TOKENS_MAX
      ) {
        return {
          ok: false,
          error: `最大输出 Token（maxTokens）必须为 ${LLM_MAX_TOKENS_MIN} ~ ${LLM_MAX_TOKENS_MAX} 之间的整数。`,
        };
      }
      maxTokens = parsed;
    }

    const payload: LlmConfigPayload = {
      protocol,
      mode,
      baseURL,
      model,
      vision,
      npcAiDialogue,
      proactiveChat,
      npcLlmMode,
      npcLlm,
      reasoningEffort,
    };
    Object.assign(payload,{network:readNetwork()});
    if (maxTokens !== undefined) payload.maxTokens = maxTokens;
    if (rawKey) payload.apiKey = rawKey;
    return { ok: true, payload };
  }

  elBtnCloseSnapshot?.addEventListener("click", () => {
    if (!elSnapshotPreviewBox) return;
    elSnapshotPreviewBox.classList.remove("open");
    elSnapshotPreviewBox.setAttribute("aria-hidden", "true");
  });

  function updateSnapshotModeButtons(): void {
    elBtnSnapshotMode2d?.classList.toggle("active", snapshotPreviewMode === "2d");
    elBtnSnapshotMode3d?.classList.toggle("active", snapshotPreviewMode === "3d");
  }

  async function loadSnapshotPreview(mode: "2d" | "3d"): Promise<void> {
    if (!elBtnPreviewSnapshot) return;
    snapshotPreviewMode = mode;
    updateSnapshotModeButtons();

    const activeBot = getActiveBot();
    const targetBotId = activeBot?.id ?? getActiveBotId();
    const botLabel = activeBot?.name?.trim() || targetBotId || "当前居民";
    const modeLabel = mode === "3d" ? "3D 实景" : "2D 标注俯视图";

    elBtnPreviewSnapshot.disabled = true;
    if (elBtnSnapshotMode2d) elBtnSnapshotMode2d.disabled = true;
    if (elBtnSnapshotMode3d) elBtnSnapshotMode3d.disabled = true;
    setLlmFeedback(`正在获取「${botLabel}」的${modeLabel}…`, "warn");
    try {
      // 切到 3D 预览时，若目标居民所在地图可由当前前端离屏抓拍，先同步刷新缓存
      if (mode === "3d" && activeBot?.map) {
        const botMap = activeBot.map as ViewMode;
        const canCapture = !isInteriorMapId(botMap) && botMap !== "mine"
          ? true
          : renderer.getViewMode() === botMap;
        if (canCapture) {
          await syncScene3dSnapshotNow(botMap, true);
        }
      }
      const query = targetBotId
        ? `?botId=${encodeURIComponent(targetBotId)}&format=png&mode=${mode}`
        : `?format=png&mode=${mode}`;
      const res = await apiFetch(`/api/snapshot${query}`, { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        setLlmFeedback("需要访问令牌，请先点击右上角「需要令牌」填写 Token。", "err");
        return;
      }
      if (!res.ok) {
        let errText = "";
        const contentType = res.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          errText = errJson.error ?? "";
        }
        setLlmFeedback(errText || `获取模型视角失败（HTTP ${res.status}）`, "err");
        return;
      }
      const actualMode = res.headers.get("x-snapshot-mode") ?? mode;
      const rawWarning = res.headers.get("x-snapshot-warning");
      const warningText = rawWarning ? decodeURIComponent(rawWarning) : "";
      const blob = await res.blob();
      revokeSnapshotObjectUrl();
      snapshotObjectUrl = URL.createObjectURL(blob);
      if (elSnapshotPreviewImg) {
        elSnapshotPreviewImg.src = snapshotObjectUrl;
      }
      if (elSnapshotPreviewCaption) {
        if (actualMode === "2d_fallback") {
          elSnapshotPreviewCaption.textContent = `当前视角：${botLabel}（未缓存 3D，已回退 2D）`;
        } else if (actualMode === "3d") {
          elSnapshotPreviewCaption.textContent = `当前视角：${botLabel} · 3D 实景`;
        } else {
          elSnapshotPreviewCaption.textContent = `当前视角：${botLabel} · 2D 标注`;
        }
      }
      if (elSnapshotPreviewBox) {
        elSnapshotPreviewBox.classList.add("open");
        elSnapshotPreviewBox.setAttribute("aria-hidden", "false");
      }
      if (actualMode === "2d_fallback" && warningText) {
        setLlmFeedback(warningText, "warn");
      } else {
        setLlmFeedback(`已刷新「${botLabel}」的${actualMode === "3d" ? "3D 实景图" : "2D 标注俯视图"}。`, "ok");
      }
    } catch {
      setLlmFeedback("网络异常，无法获取模型视角预览图。", "err");
    } finally {
      elBtnPreviewSnapshot.disabled = false;
      if (elBtnSnapshotMode2d) elBtnSnapshotMode2d.disabled = false;
      if (elBtnSnapshotMode3d) elBtnSnapshotMode3d.disabled = false;
    }
  }

  elBtnPreviewSnapshot?.addEventListener("click", () => {
    void loadSnapshotPreview(snapshotPreviewMode);
  });
  elBtnSnapshotMode2d?.addEventListener("click", () => {
    void loadSnapshotPreview("2d");
  });
  elBtnSnapshotMode3d?.addEventListener("click", () => {
    void loadSnapshotPreview("3d");
  });

  // 首次启动后延迟缓存初始视图（默认农场）的 3D 实景底图
  scheduleScene3dCache(renderer.getViewMode());

  async function testLlmConfig(): Promise<void> {
    if (!elBtnTestLlm) return;
    const collected = collectLlmPayload();
    if (!collected.ok) {
      setLlmFeedback(collected.error, "err");
      elLlmMaxTokens?.focus();
      return;
    }
    elBtnTestLlm.disabled = true;
    setLlmFeedback("正在测试大模型接口连通性…", "warn");
    try {
      const res = await apiFetch("/api/config/llm/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // 只对测试请求使用真实通道，不切换当前存档的运行模式。
        body: JSON.stringify({ ...collected.payload, mode: "live",probePreset:activePresetIdForModels }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as LlmTestResponse;
      if (res.ok && data.ok) {
        const latency = data.latencyMs !== undefined ? `延迟 ${data.latencyMs}ms` : "连接正常";
        const replyPreview = data.reply ? `，模型回复：「${data.reply.slice(0, 80)}」` : "";
        setLlmFeedback(`连通测试通过（${latency}${replyPreview}）。请保存后在存档设置中选择 AI 模式。`, "ok");
      } else {
        setLlmFeedback(`连通测试失败：${data.error || `HTTP ${res.status}`}`, "err");
      }
    } catch {
      setLlmFeedback("网络异常，连通测试请求未完成。", "err");
    } finally {
      elBtnTestLlm.disabled = false;
    }
  }

  async function testNpcLlmConfig(): Promise<void> {
    if (!elBtnTestNpcLlm) return;
    const { npcLlmMode, npcLlm } = collectNpcLlmPayload();
    elBtnTestNpcLlm.disabled = true;
    setLlmFeedback("正在测试 NPC 模型接口连通性…", "warn");
    try {
      const res = await apiFetch("/api/config/llm/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          target: "npc",
          mode: "live",
          npcLlmMode,
          npcLlm,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as LlmTestResponse;
      if (res.ok && data.ok) {
        const latency = data.latencyMs !== undefined ? `延迟 ${data.latencyMs}ms` : "连接正常";
        const replyPreview = data.reply ? `，模型回复：「${data.reply.slice(0, 80)}」` : "";
        setLlmFeedback(`NPC 模型连通测试通过（${latency}${replyPreview}）。请保存后在存档设置中选择 AI 模式。`, "ok");
      } else {
        setLlmFeedback(`NPC 模型连通测试失败：${data.error || `HTTP ${res.status}`}`, "err");
      }
    } catch {
      setLlmFeedback("网络异常，NPC 模型连通测试请求未完成。", "err");
    } finally {
      elBtnTestNpcLlm.disabled = false;
    }
  }

  async function saveLlmConfig(): Promise<void> {
    if (!elBtnSaveLlm || elBtnSaveLlm.disabled) return;
    const collected = collectLlmPayload();
    if (!collected.ok) {
      setLlmFeedback(collected.error, "err");
      elLlmMaxTokens?.focus();
      return;
    }
    const { payload } = collected;
    configEpoch++;
    elBtnSaveLlm.disabled = true;
    setLlmFeedback("正在保存模型配置并热切换…", "warn");
    try {
      const res = await apiFetch("/api/config/llm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as LlmConfigResponse;
      if (!res.ok || data.ok === false) {
        setLlmFeedback(data.error || `保存配置失败（HTTP ${res.status}）`, "err");
        return;
      }
      if (elLlmProtocol && data.protocol) elLlmProtocol.value = data.protocol;
      if (elLlmMode && data.mode) elLlmMode.value = data.mode;
      if (elLlmBaseUrl && data.baseURL !== undefined) elLlmBaseUrl.value = data.baseURL;
      if (elLlmModel && data.model !== undefined) elLlmModel.value = data.model;
      const savedReasoning = normalizeReasoningEffort(data.reasoningEffort ?? payload.reasoningEffort);
      if (elLlmReasoningEffort) elLlmReasoningEffort.value = savedReasoning;
      const savedMaxTokens =
        typeof data.maxTokens === "number" && Number.isFinite(data.maxTokens)
          ? Math.round(data.maxTokens)
          : (payload.maxTokens ?? LLM_MAX_TOKENS_DEFAULT);
      if (elLlmMaxTokens) elLlmMaxTokens.value = String(savedMaxTokens);
      if (elLlmVision) elLlmVision.checked = Boolean(data.vision ?? payload.vision);
      if (elLlmNpcAi) elLlmNpcAi.checked = Boolean(data.npcAiDialogue ?? payload.npcAiDialogue);
      const savedProactive =
        data.proactiveChat !== undefined ? Boolean(data.proactiveChat) : payload.proactiveChat;
      if (elLlmProactiveChat) elLlmProactiveChat.checked = savedProactive;
      if (elChatProactiveToggle) elChatProactiveToggle.checked = savedProactive;
      if (elLlmApiKey) {
        elLlmApiKey.value = "";
        elLlmApiKey.type = "password";
      }
      if (elBtnToggleLlmKey) elBtnToggleLlmKey.textContent = "显示";
      llmHasApiKey = Boolean(data.hasApiKey);
      llmApiKeyMasked = data.apiKeyMasked ?? "";
      const savedNpcMode = applyNpcLlmFromResponse(data, payload.npcLlmMode);
      syncLlmPlaceholders();

      const keyHint = llmHasApiKey ? `密钥已保存（${llmApiKeyMasked}）` : "未配置密钥";
      const visionEnabled = Boolean(data.vision ?? payload.vision);
      const visionHint = visionEnabled ? "视觉已开启" : "视觉未开启";
      const npcAiEnabled = Boolean(data.npcAiDialogue ?? payload.npcAiDialogue);
      const npcAiHint = npcAiEnabled
        ? savedNpcMode === "custom"
          ? "NPC对话AI已开启（独立模型）"
          : "NPC对话AI已开启（跟随主模型）"
        : "NPC对话AI未开启";
      const proactiveHint = savedProactive ? "主动推送已开启" : "主动推送已关闭";
      setLlmFeedback(
        `配置已生效：${data.mode ?? payload.mode} · ${data.protocol ?? payload.protocol} · 思考：${LLM_REASONING_LABELS[savedReasoning]} · maxTokens：${savedMaxTokens} · ${visionHint} · ${npcAiHint} · ${proactiveHint} · ${keyHint}`,
        "ok",
      );
      showToast((data.mode ?? payload.mode) === "fake" ? "模型已保存。当前仍在模拟模式，可到存档设置切换。" : "模型配置已保存并生效");
    } catch {
      setLlmFeedback("网络异常，保存模型配置失败。", "err");
    } finally {
      elBtnSaveLlm.disabled = false;
    }
  }

  elBtnTestLlm?.addEventListener("click", () => {
    showConfirmDialog("向所选模型发送一次「Reply OK」连通测试？即使在模拟模式下，也可能产生少量费用。不会切换小镇模式。", () => void testLlmConfig());
  });

  elBtnTestNpcLlm?.addEventListener("click", () => {
    showConfirmDialog("向镇民模型发送一次「Reply OK」连通测试？可能产生少量费用。", () => void testNpcLlmConfig());
  });

  elLlmForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    void saveLlmConfig();
  });

  elChatProactiveToggle?.addEventListener("change", async () => {
    if (!elChatProactiveToggle) return;
    const nextVal = elChatProactiveToggle.checked;
    elChatProactiveToggle.disabled = true;
    try {
      const res = await apiFetch("/api/config/llm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ proactiveChat: nextVal }),
      });
      if (res.status === 401) {
        elChatProactiveToggle.checked = !nextVal;
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as LlmConfigResponse;
      if (!res.ok || data.ok === false) {
        elChatProactiveToggle.checked = !nextVal;
        showToast(data.error || "切换主动推送开关失败");
        return;
      }
      const confirmed = data.proactiveChat !== false;
      elChatProactiveToggle.checked = confirmed;
      if (elLlmProactiveChat) elLlmProactiveChat.checked = confirmed;
      showToast(confirmed ? "已开启居民主动推送消息" : "已关闭居民主动推送消息（仅回复你的提问）");
    } catch {
      elChatProactiveToggle.checked = !nextVal;
      showToast("网络异常，切换主动推送开关失败");
    } finally {
      elChatProactiveToggle.disabled = false;
    }
  });

  // 纯净录屏模式（隐藏全部 UI，按 H 键或点悬浮小按钮恢复）
  const togglePureMode = () => {
    document.body.classList.toggle("pure-mode");
    if (document.body.classList.contains("pure-mode")) {
      showToast("已进入纯净模式 · 按 H 键退出");
    }
  };
  document.getElementById("btn-pure")?.addEventListener("click", togglePureMode);
  document.getElementById("btn-exit-pure")?.addEventListener("click", togglePureMode);
  window.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || document.querySelector("dialog[open], .lv-confirm-backdrop")) return;
    if (e.key === "Tab" && elManageModal?.classList.contains("open") && !elConnModal?.classList.contains("open")) {
      const controls = Array.from(elManageModal.querySelectorAll<HTMLElement>(
        "button, input, select, textarea, a[href], [tabindex]"
      )).filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
      const edge = e.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement === edge || !elManageModal.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
      return;
    }
    if (e.key === "Escape" && e.repeat) return;
    if (document.body.classList.contains("title-active") || document.body.classList.contains("title-pending")) {
      if (e.key === "Escape") {
        if (elManageModal?.classList.contains("open")) closeManageModal();
        else if (elConnModal?.classList.contains("open")) closeConnModal();
      }
      return;
    }
    if (e.key === "Escape") {
      if (elItemShowcaseModal?.classList.contains("open")) {
        closeItemShowcase();
        return;
      }
      if (elBotDetailModal?.classList.contains("open")) {
        closeBotDetailModal();
        return;
      }
      if (elHandbookModal?.classList.contains("open")) {
        setHandbookOpen(false);
        return;
      }
      if (elManageModal?.classList.contains("open")) {
        closeManageModal();
        return;
      }
      if (elConnModal?.classList.contains("open")) {
        closeConnModal();
        return;
      }
      if (elAddBotModal.classList.contains("open")) {
        closeAddBotModal();
        return;
      }
      if (elChatDrawer?.classList.contains("open")) {
        closeChatDrawer();
        return;
      }
      if (elTraceDrawer?.classList.contains("open")) {
        closeTraceDrawer();
        return;
      }
      if (elCharDrawer.classList.contains("open")) {
        closeStudioDrawer();
        return;
      }
    }
    const activeEl = document.activeElement as HTMLElement | null;
    const activeTag = activeEl?.tagName;
    if (
      activeTag === "INPUT" ||
      activeTag === "TEXTAREA" ||
      activeTag === "SELECT" ||
      activeEl?.isContentEditable ||
      elManageModal?.classList.contains("open") ||
      elAddBotModal.classList.contains("open") ||
      elConnModal?.classList.contains("open") ||
      elItemShowcaseModal?.classList.contains("open")
    ) {
      return;
    }
    if (e.key === "h" || e.key === "H") togglePureMode();
  });

  // 边界出口小路悬停提示气泡
  const elExitPortalTip = document.createElement("div");
  elExitPortalTip.id = "exit-portal-tip";
  elExitPortalTip.className = "exit-portal-tip";
  document.body.appendChild(elExitPortalTip);

  // 点击室外房屋进入室内；点击边界小路切换相连地图；点击农场农田查看地块详情
  renderer.renderer.domElement.addEventListener("click", (e) => {
    if (document.body.classList.contains("title-active") || document.body.classList.contains("title-pending")) return;
    if (renderer.cameraCtrl.wasDragging() || !latestState) return;
    if(!gate.hidden){
      if(Math.abs(e.clientX-portal.x)<portal.radius&&e.clientY>=portal.top&&e.clientY<=portal.bottom&&watchResident(gate.dataset.bot))return;
    }
    if(renderer.pickTV(e.clientX,e.clientY)){
      elExitPortalTip.classList.remove("show");
      if(latestState.television)tvPlayer.open(latestState.television);
      else showToast("电视关着。居民收看节目时，可以点屏幕陪看。");
      return;
    }
    const id = renderer.pickLine(e.clientX,e.clientY);
    renderer.facilities.selectLine(id);
    const detail = latestState.machines?.find(m => m.id === id)?.lineText;
    if (detail) {
      elPlotTip.classList.remove("show");
      showToast(detail);
      return;
    }
    if(renderer.pickReflection(e.clientX,e.clientY)){
      elExitPortalTip.classList.remove("show");
      const bot=getActiveBot();
      if(!bot)return;
      if(studioDirty)return showToast("请先保存或取消正在试穿的造型");
      if(elCharDrawer.classList.contains("open"))closeStudioDrawer();
      void openReflection(bot.id,bot.name,app=>{
        appearanceEpoch++;
        const version=renderer.characters.setAppearance(app,bot.id);
        renderer.characters.markAppearanceSynced(bot.id,app,version);
        showToast(bot.name+" 的倒影已更新");
      }).catch(e=>showToast(e.message));
      return;
    }
    const hitInterior = renderer.pickBuildingInterior(e.clientX, e.clientY);
    if (hitInterior) {
      elPlotTip.classList.remove("show");
      elExitPortalTip.classList.remove("show");
      switchViewMode(hitInterior);
      return;
    }
    const hitExit = renderer.pickExitPortal(e.clientX, e.clientY);
    if (hitExit && !(hitExit.target === "north_annex" && !latestState.northAnnex?.unlocked)) {
      elPlotTip.classList.remove("show");
      elExitPortalTip.classList.remove("show");
      switchViewMode(hitExit.target);
      return;
    }
    if (renderer.getViewMode() !== "farm") {
      elPlotTip.classList.remove("show");
      return;
    }
    const cell = renderer.pickGridCell(e.clientX, e.clientY);
    if (!cell) {
      elPlotTip.classList.remove("show");
      return;
    }
    const plot: PlotState | undefined = latestState.plots.find(
      (p) => p.x === cell.x && p.y === cell.y,
    );
    if (!plot) {
      elPlotTip.classList.remove("show");
      return;
    }
    const areaCn =
      { north_field: "北边田", east_field: "东边田", south_field: "南边田" }[plot.area] ??
      plot.area;
    const fertCn = plot.fertilizer
      ? ({
          fert_quality_basic: " · 基础沃土肥",
          fert_quality_high: " · 高级沃土肥",
          fert_speed_basic: " · 基础催熟肥",
          fert_speed_high: " · 高级催熟肥",
        }[plot.fertilizer] ?? "")
      : "";
    const soilText = `${!plot.tilled ? "未开垦草地" : plot.watered ? "已开垦 · 已浇水 💧" : "已开垦 · 待浇水"}${fertCn}`;
    const cropLabel = plot.crop ? (plot.crop.name?.trim() || `作物 #${plot.crop.id}`) : "";
    const cropIconHtml = plot.crop
      ? renderItemIconHtml({ id: plot.crop.id, kind: "crop", name: cropLabel, size: 24 })
      : "";
    const cropText = plot.crop
      ? `${cropLabel} · ${STAGE_LABEL[plot.crop.stage] ?? `阶段 ${plot.crop.stage}`}`
      : "暂无作物";

    elPlotTip.innerHTML = `
      <div class="tip-title">${areaCn} (${plot.x}, ${plot.y})</div>
      <div class="tip-row">${soilText}</div>
      <div class="tip-row plot-tip-crop-row">${cropIconHtml}<span>${escapeHtml(cropText)}</span></div>
    `;
    elPlotTip.style.left = `${Math.min(window.innerWidth - 220, e.clientX + 14)}px`;
    elPlotTip.style.top = `${Math.min(window.innerHeight - 110, e.clientY - 12)}px`;
    elPlotTip.classList.add("show");
  });

  // 悬停在边界出口小路或可进入房屋时显示手型光标与切图提示
  renderer.renderer.domElement.addEventListener("pointermove", (e) => {
    if (document.body.classList.contains("title-active") || document.body.classList.contains("title-pending") || !latestState || e.buttons !== 0) {
      elExitPortalTip.classList.remove("show");
      renderer.renderer.domElement.style.cursor = "";
      return;
    }
    if(renderer.pickTV(e.clientX,e.clientY)){
      elExitPortalTip.textContent=latestState.television?"陪看 · "+latestState.television.title:"电视机";
      elExitPortalTip.style.left=Math.min(innerWidth-175,e.clientX+16)+"px";
      elExitPortalTip.style.top=Math.max(12,e.clientY-34)+"px";
      elExitPortalTip.classList.add("show");
      renderer.renderer.domElement.style.cursor="pointer";
      return;
    }
    if(renderer.pickReflection(e.clientX,e.clientY)){
      elExitPortalTip.textContent="照影花 · 点击试照";
      elExitPortalTip.style.left=Math.min(innerWidth-165,e.clientX+16)+"px";
      elExitPortalTip.style.top=Math.max(12,e.clientY-34)+"px";
      elExitPortalTip.classList.add("show");
      renderer.renderer.domElement.style.cursor="pointer";
      return;
    }
    const hitExit = renderer.pickExitPortal(e.clientX, e.clientY);
    if (hitExit && !(hitExit.target === "north_annex" && !latestState.northAnnex?.unlocked)) {
      elExitPortalTip.textContent = `前往 ${hitExit.label} ${hitExit.direction}`;
      elExitPortalTip.style.left = `${Math.min(window.innerWidth - 150, e.clientX + 16)}px`;
      elExitPortalTip.style.top = `${Math.max(12, e.clientY - 34)}px`;
      elExitPortalTip.classList.add("show");
      renderer.renderer.domElement.style.cursor = "pointer";
      return;
    }
    elExitPortalTip.classList.remove("show");
    const hitInterior = renderer.pickBuildingInterior(e.clientX, e.clientY);
    renderer.renderer.domElement.style.cursor = hitInterior ? "pointer" : "";
  });

  renderer.renderer.domElement.addEventListener("pointerleave", () => {
    elExitPortalTip.classList.remove("show");
    renderer.renderer.domElement.style.cursor = "";
  });

  // ---------- 启动多图蓝图加载、SSE 订阅、轮询（防堆积顺序轮询）与 60 FPS 主循环 ----------
  updateConnectionPill();
  connectTimelineSse();
  let resumeRefreshTimer: number | undefined;
  const refreshAfterResume = () => {
    if (document.visibilityState !== "visible") return;
    window.clearTimeout(resumeRefreshTimer);
    resumeRefreshTimer = window.setTimeout(() => {
      if (document.visibilityState !== "visible") return;
      if (connectionStatus === "unauthorized") return;
      disconnectTimelineSse();
      sseBackoffMs = 1000;
      connectTimelineSse();
      void pollState();
    }, 180);
  };
  document.addEventListener("visibilitychange", refreshAfterResume);
  window.addEventListener("online", refreshAfterResume);
  window.addEventListener("beforeunload", () => {
    titleScreen.dispose();
    disconnectTimelineSse();
    document.removeEventListener("visibilitychange", refreshAfterResume);
    window.removeEventListener("online", refreshAfterResume);
    window.clearTimeout(resumeRefreshTimer);
    revokeSnapshotObjectUrl();
  });

  for (const id of BLUEPRINT_IDS) {
    void loadMapBlueprint(id);
  }
  void loadInteriors();
  const schedulePoll = () => {
    if (stateRequest || (quickView && document.hidden)) {
      window.setTimeout(schedulePoll, POLL_MS);
      return;
    }
    const started=performance.now();
    void pollState().finally(() => {
      window.setTimeout(schedulePoll,quickView?Math.max(80,POLL_MS-(performance.now()-started)):POLL_MS);
    });
  };
  schedulePoll();

  let firstFrame = true;
  let prevMs = performance.now();
  const startMs = prevMs;

  function frame(nowMs: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (nowMs - prevMs) / 1000);
    prevMs = nowMs;
    const elapsedSec = (nowMs - startMs) / 1000;

    if (latestState) {
      // /api/state 不导出 asleep；睡眠快进仍以服务端 exactTime 校准。
      const ticking = liveRunning && !liveThinking;
      if (smoothTime === null) {
        smoothTime = targetServerTime;
      } else if (ticking) {
        smoothTime += dt * liveSpeed;
        const projected=targetServerTime+(quickView?Math.min(5,Math.max(0,nowMs-clockReceived)/1000)*liveSpeed:0);
        const drift = projected - smoothTime;
        if (Math.abs(drift) > 8) {
          smoothTime = projected;
        } else {
          smoothTime += quickView?Math.max(-dt*liveSpeed,Math.min(dt*liveSpeed,drift*dt*2)):drift * Math.min(1, dt * 3.5);
        }
        if(quickView)smoothTime=Math.min(smoothTime,targetServerTime+5*liveSpeed);
        else if (smoothTime > targetServerTime + 1.5) {
          smoothTime = targetServerTime + 1.5;
        }
      } else {
        const drift = targetServerTime - smoothTime;
        if (Math.abs(drift) > 0.005) {
          smoothTime += drift * Math.min(1, dt * 10);
        }
      }
      renderer.syncState(latestState, smoothTime);
      renderer.mineScene.worldMinute=journeyClock?journeyClock.start+(journeyClock.end-journeyClock.start)*
        Math.min(1,(performance.now()-journeyClock.at)/journeyClock.duration):smoothTime;
      if(vitals.childElementCount){
        const contact=renderer.mineScene.liveContact;
        if(contact===undefined){vitals.replaceChildren();showContact=undefined;}
        else if(contact&&showContact){showContact();showContact=undefined;}
      }
      if(!insight.hidden){
        const label="探险实况 · "+decisionPhase+" "+Math.max(0,Math.floor((Date.now()-decisionStart)/1000))+" 秒";
        if(heading.textContent!==label)heading.textContent=label;
      }
      const curMin = Math.floor(smoothTime);
      if (
        curMin !== lastTraceCutoffMin &&
        !traceShowFuture &&
        hiddenFutureTraceCount > 0 &&
        elTraceDrawer?.classList.contains("open")
      ) {
        renderTraceList(true);
      }
    }

    if (followEnabled && !elCharDrawer.classList.contains("open")) {
      const pose = renderer.characters.getActorState(getActiveBotId());
      if (pose) {
        const map = mapIdToViewMode(pose.map);
        if (renderer.getViewMode() !== map) {
          const view = renderer.cameraCtrl.getViewState();
          switchViewMode(map, true, {fromAutoFollow:true});
          renderer.cameraCtrl.restoreViewState({...view,x:pose.x,z:pose.z + FOLLOW_OFFSET_Z,zoom:closeFollowZoom(map)});
        }
        renderer.cameraCtrl.followAt(pose.x, pose.z + FOLLOW_OFFSET_Z);
      }
    }
    renderer.render(dt, elapsedSec);
    updateGate();
    if (firstFrame && latestState) {
      firstFrame = false;
      requestAnimationFrame(() => window.dispatchEvent(new Event("valley:first-frame")));
    }
    if (renderer.getViewMode() === "mine") {
      if (liveMineBotId && renderer.mineScene.isLiveMode()) {
        const liveBot = latestState?.bots?.find((b) => b.id === liveMineBotId);
        if (liveBot?.liveMine) {
          const lm = liveBot.liveMine;
          const nowMin = smoothTime ?? latestState?.time ?? lm.startedAt;
          const p01 = (nowMin - lm.startedAt) / Math.max(1, lm.until - lm.startedAt);
          renderer.mineScene.syncLiveProgress(p01, Boolean(latestState?.running));
        } else {
          renderer.mineScene.syncLiveProgress(1, true);
          renderer.mineScene.setLiveMode(false);
          liveMineBotId = null;
        }
      }
      updateMinePlaybackHud();
    }
  }
  requestAnimationFrame(frame);
}

bootstrap();

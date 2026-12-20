import { digest, morningEnergy } from "./appetite.ts";
import { arriveAtTailor, permissions } from "./tailoring.ts";
// ============================================================
// DES 时序引擎 —— 整个世界的心脏
//
// 核心原则（三句口诀）：
//   冻结思考，不冻结行动。
//   模型做决定，程序做执行。
//   状态摆眼前，寻路归程序。
//
// 时间语义：
//   world.time 是「现在的游戏时间」。
//   thinkFor() 期间 world.time 不动；预想只与已提交动作并行。
//   一次唤醒产生的多个动作在 ActionPlan 里顺序排期，各自占用一段时间。
//
// ★ 关键决策：资源预扣和田地占位在「决策时」应用；钓鱼在收竿时结算鱼获。
//   因为思考是串行的，这样两个 bot 抢同一块地会被自然仲裁（后到的失败），
//   不需要加锁，也不会出现「两个人都以为自己浇了水」。
// ============================================================

import type {
  World,
  Bot,
  SimEvent,
  SimEventType,
  DiaryEntry,
  GameEvent,
  GameEventCategory,
  Action,
  ActionType,
  FestivalParticipation,
  Item,
  NowSnapshot,
  NpcState,
  Position,
  Season,
  ShippingReportItem,
  UserChatMessage,
  Weather,
} from "../types.ts";
import { MINUTES_PER_DAY, DAY_START, DEFAULT_WAKE_MINUTES } from "../types.ts";
import { DAYS_PER_SEASON, DAYS_PER_WEEK, periodForDay, seasonForDay, formatTime, formatClock, weekdayForDay } from "./time.ts";
import { calendarSnapshot, festivalForDay, upcomingFestival } from "./calendar.ts";
import { isPierBonusItem, isProjectCompleted, normalizeTownProjectsState, syncProjectDiscoveries, tickFishTrapsAtDawn } from "./town-projects.ts";
import { tickAquacultureAtDawn } from "./aquaculture.ts";
import { tickFarmGreenhouseAtDawn } from "./greenhouse.ts";
import { normalizeAutomationState, runAutomationAtDawn } from "./automation.ts";
import { PUBLIC_TREASURY_OWNER, creditPublicTreasury } from "./public-treasury.ts";
import { FODDER_GRASS_DEF, effectiveGrowDays } from "./fertilizer.ts";
import { cropById, itemDisplayName } from "../data/game-data.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { rollFishing, techniqueName, type FishingSetup } from "../data/fish.ts";
import { catalogItem, fishingBait } from "../data/items.ts";
import { FARM_HOUSE_DOOR } from "../data/farm-map.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { addItemsToBag, addToBag, itemSellPrice } from "./inventory.ts";
import { gatheringItems } from "./gathering.ts";
import { captureImmediateResources, commitResourcePlan, pruneResourceTimeline, resourceItemKey } from "./resource-timeline.ts";
import { deliverLoot } from "./loot-delivery.ts";
import { applySprinklersAtDawn } from "./crafting.ts";
import { recordCompendiumDiscovery } from "./compendium.ts";
import { tickLivestockAtDawn } from "./livestock.ts";
import { tickOrchardAtDawn } from "./orchard.ts";
import { tickFarmObstaclesAtDawn } from "./farm-obstacles.ts";
import { isFarmTillable } from "./farm-patches.ts";
import { enqueueMail, refreshDailyCommissions, unreadMailCount } from "./mailbox.ts";
import { FOREST_SHORTCUT_COPY } from "../data/story-copy.ts";
import {
  FAINT_MINE_NOTE,
  FAINT_WORLD_TREE_NOTE,
  FESTIVAL_INVITE_MAILS,
  LATE_NIGHT_SLEEP_LOG,
  RANCH_FEEDBACK,
  REVIVE_POTION_LOG,
  SEASON_DAY1_BANNERS,
  WEEKEND_MARKET_DAWN_NOTICE,
} from "../data/atmosphere-copy.ts";
import { botGear, computeMineHpLoss, mineFloorDef, resolveMineDelve, type MineDelveResolution } from "./mine.ts";
import { ensureWorldTree, resolveWorldTreeClimb, worldTreeFloorDef } from "./world-tree.ts";
import { fishingStarBonus, grantResearchXp } from "./research.ts";
import { finishInteraction, recordTeammateBroadcast } from "./town-life.ts";
import { homePosition } from "../data/town-life.ts";
import { ResidentSocialScheduler } from "./resident-social.ts";
import { residentPosition } from "./resident-presence.ts";
import { observeJointWork } from "./joint-plans.ts";
import { commandSharedActivity, meetingDeparture } from "./shared-activities.ts";
import { finishResidentExchange } from "./resident-exchange.ts";
import { advanceSharedActivity, observeSharedActivityAction, restoreSharedActivities, settleExpeditionActivity } from "./shared-activities.ts";
import { resolvePartyExpedition } from "./party-expedition.ts";
import { checkAllVillagersMetReward, publishGreeting, npcNearby, npcPose, npcScheduleEvents, rollNpcGiftWeek, settleNpcWalk, startNpcSlot, syncNpcAwayStates, boostFestivalFriendship, tickNpcFriendshipGiftsAtDawn } from "./npcs.ts";
import { isInteriorMap } from "../data/interiors.ts";
import { draftDiary, draftMonth, draftWeek, type DiaryWriter, type MonthlyWriter, type WeeklyWriter } from "./diary.ts";
import { captureDayPrefix, SEASON_LABEL, WEATHER_LABEL } from "./day-prefix.ts";
import { createResident } from "./residents.ts";
import { advanceTV, finishTV, playing } from "./television.ts";
import { rollDailyWeather } from "./weather.ts";
import { reflectSelf } from "./growth.ts";
import { recordToday, remember } from "./memory.ts";
import { consolidateNightlyNotes } from "./notes.ts";
import { appendAside, appendUserChat, unreadUserMessages } from "./comm.ts";

// ---------- 事件优先级（at 相同时排序） ----------
const PRIORITY: Record<SimEventType, number> = {
  crisis: 0,
  encounter: 1,
  weather_change: 2,
  daily_tick: 3,
  day_end: 3,
  npc_arrive: 4,
  npc_schedule: 5,
  user_chat_wake: 6,
  shared_activity_start: 6.5,
  tv_end: 6.75,
  action_done: 7,
  shared_activity_check: 7.25,
  shared_activity_end: 7.5,
  resident_social: 8,
  wakeup: 9,
  crop_ready: 10,
};

/** 当天收工时间：23:59（游戏分钟 1439，等同午夜 24:00 截点且不跨日回卷） */
export const DAY_END = 23 * 60 + 59;

/** 一次唤醒最多推进多少游戏分钟 */
export const MAX_THINK_GAME_TIME = 180;
const ENCOUNTER_COOLDOWN = 45;

/** Agent 运行器签名 —— 由 agent 模块实现，也可注入假实现用于测试 */
export type AgentRunner = ((
  bot: Bot,
  world: GameWorld,
  plan: ActionPlan,
  ctx: AgentTurnContext,
) => Promise<AgentResult>) & {
  /** 只准备首个模型回复，不能执行工具。返回的令牌只交给同一 Agent。 */
  prepare?: (bot: Bot, snapshot: GameWorld, plan: ActionPlan, ctx: AgentTurnContext) => Promise<unknown>;
};

export interface AgentTurnContext {
  interrupted?: string;
  recovery?: boolean;
  prepared?: unknown;
  chatOnly?: boolean;
  channel?: "resident_social";
  socialMessages?: import("../types.ts").ResidentSocialMessage[];
  socialActivities?: import("../types.ts").SharedActivityNotice[];
}

export type ResidentIntent = (world: GameWorld, bot: Bot, plan: ActionPlan) => AgentResult | Promise<AgentResult>;
export type ResidentDriver = (view: GameWorld, signal: AbortSignal, ahead: boolean, context?: AgentTurnContext) => Promise<ResidentIntent | undefined>;

export interface AgentResult {
  nextWakeIn?: number;
  pocketNote?: string;
  aside?: string;
  summary?: string;
  recovery?: boolean;
}

export interface WorldOptions {
  onMorning?: (world: GameWorld) => void;
  agent: AgentRunner;
  weatherRoller?: (season: Season, day: number) => Weather;
  /** 停止条件：跑到第几天 */
  maxDay?: number;
  /** 日志钩子 */
  onEvent?: (ev: SimEvent, world: GameWorld) => void;
  /** 统一用户聊天通道回调（用户输入与 reply_user 正式回复） */
  onUserChat?: (msg: UserChatMessage) => void;
  /** 晚间日记落盘后回调 */
  onDiaryWritten?: (bot: Bot, diary: DiaryEntry) => void;
  /** 世界重要事件落盘后回调 */
  onGameEvent?: (event: GameEvent) => void;
  lookaheadMinutes?: number;
  diaryWriter?: DiaryWriter;
  weeklyWriter?: WeeklyWriter;
  monthlyWriter?: MonthlyWriter;
}

type Wakeup = Extract<SimEvent, { type: "wakeup" }>;
interface SpeculativeOutcome {
  snapshot: GameWorld;
  plan: ActionPlan;
  origin: Position;
  result: AgentResult;
  baseChatCount: number;
}
interface Prefetch {
  wake: Wakeup;
  actions: Action[];
  response: Promise<void>;
  prepared?: unknown;
  speculative?: SpeculativeOutcome;
  driver?: ResidentDriver;
  intent?: ResidentIntent;
  cancel?: AbortController;
  discarded: boolean;
  finished: boolean;
}

// ============================================================
// ActionPlan —— 一次唤醒内的时间游标
// ============================================================

export class ActionPlan {
  readonly start: number;
  cursor: number;
  actions: Action[] = [];
  resourceChanges: NonNullable<World["resourceTimeline"]> = [];
  /** 一次唤醒建议的时间窗上限（通常 180 分钟）；最后一件跨段动作可顺延到 hardEnd */
  readonly maxGameTime: number;
  /** 本日硬性截止时刻（通常为 22:00 收工线；单测未传时等同 start + maxGameTime） */
  readonly hardEnd: number;

  constructor(start: number, maxGameTime = 180, hardEnd?: number) {
    this.start = start;
    this.cursor = start;
    this.maxGameTime = maxGameTime;
    this.hardEnd = hardEnd !== undefined ? Math.max(start + maxGameTime, hardEnd) : start + maxGameTime;
  }

  /** 软时间窗内还能用多少分钟 */
  remaining(): number {
    return Math.max(0, this.start + this.maxGameTime - this.cursor);
  }

  /** 距离今日硬性收工线（hardEnd）还剩多少分钟 */
  hardRemaining(): number {
    return Math.max(0, this.hardEnd - this.cursor);
  }

  hasBudget(minutes: number): boolean {
    if (minutes === 0) return this.cursor <= this.hardEnd;
    return this.remaining() > 0 && this.cursor + minutes <= this.hardEnd;
  }

  /**
   * 记录一个动作。时间从当前游标起算，游标向后推进。
   * 副作用由调用方在此之前应用（副作用即「占位」）。
   */
  push(opts: {
    type: ActionType;
    minutes: number;
    energyCost?: number;
    target?: string;
    args?: Record<string, unknown>;
    interaction?: Action["interaction"];
    path?: Position[];
    desc?: string;
  }): Action {
    const startedAt = this.cursor;
    const until = startedAt + opts.minutes;
    const act: Action = {
      type: opts.type,
      ...(opts.target !== undefined ? { target: opts.target } : {}),
      ...(opts.args !== undefined ? { args: opts.args } : {}),
      ...(opts.interaction ? { interaction: opts.interaction } : {}),
      ...(opts.path ? { path: opts.path } : {}),
      startedAt,
      until,
      energyCost: opts.energyCost ?? 0,
      ...(opts.desc !== undefined ? { desc: opts.desc } : {}),
    };
    this.actions.push(act);
    this.cursor = until;
    return act;
  }

  get end(): number {
    return this.cursor;
  }

  get elapsed(): number {
    return this.cursor - this.start;
  }
}

// ============================================================
// 世界
// ============================================================

export class GameWorld implements World {
  townProfile?: World["townProfile"];
  pendingArrival?: World["pendingArrival"];
  time: number;
  day: number;
  season: World["season"];
  weather: World["weather"];

  forecast() {
    const day = this.day+1;
    if (this.townLife.forecast?.day!==day) this.townLife.forecast={
      day,weather:(this.opts.weatherRoller??rollDailyWeather)(seasonForDay(day,this.townProfile?.initialSeason),day)
    };
    return this.townLife.forecast.weather;
  }

  private waterRainFields() {
    if (this.weather.type !== "rain") return;
    for (const plot of this.farm.plots) {
      if (plot.tilled && plot.map !== "farm_greenhouse") plot.wateredToday = true;
    }
  }

  bots: Map<string, Bot>;
  npcs: World["npcs"];
  farm: World["farm"];
  farmUpgrades: string[];
  town: unknown = null;
  river: unknown = null;
  usedResourceNodes: World["usedResourceNodes"];
  townLife: World["townLife"];
  festivalParticipation: Record<string, FestivalParticipation>;
  compendium: NonNullable<World["compendium"]>;
  mailbox: NonNullable<World["mailbox"]>;
  dailyCommissions: NonNullable<World["dailyCommissions"]>;
  townProjects: NonNullable<World["townProjects"]>;
  automation: NonNullable<World["automation"]>;
  recentDialogues: World["recentDialogues"];
  userChats: UserChatMessage[];
  resourceTimeline: NonNullable<World["resourceTimeline"]>;
  seenNpcForms: string[];
  marnieDailyStock?: World["marnieDailyStock"];
  wendyDailyOrders?: World["wendyDailyOrders"];

  queue: SimEvent[] = [];
  events: GameEvent[] = [];
  logs: World["logs"] = [];
  readonly thinkingBots = new Set<string>();
  // 仅驻留当前世界。连接标识由服务端分配，不接受客户端指定。
  private seats = new Map<string, {
    connection: symbol;
    lease: symbol;
    expires: number;
    turn?: (bot: Bot, plan: ActionPlan) => AgentResult | Promise<AgentResult>;
  }>();
  private retired = false;
  private drivers = new Map<string, ResidentDriver>();
  private activeDrivers = new Map<string, AbortController>();

  private chatDrivers = new Map<string,(signal:AbortSignal)=>Promise<boolean>>();
  private activeChatDrivers = new Map<string,AbortController>();
  setResidentDriver(id: string, driver?: ResidentDriver, chat?: (signal:AbortSignal)=>Promise<boolean>) {
    this.activeChatDrivers.get(id)?.abort();
    if(driver && chat) this.chatDrivers.set(id,chat);
    else this.chatDrivers.delete(id);
    this.discardPrefetch(id);
    this.activeDrivers.get(id)?.abort();
    if (driver) {
      this.setAssistantWaiting(id, true, true);
      this.drivers.set(id, driver);
    } else this.drivers.delete(id);
  }

  private liveSeat(id: string) {
    const seat = this.seats.get(id);
    if (seat && seat.expires <= performance.now()) {
      this.seats.delete(id);
      return undefined;
    }
    return seat;
  }

  private externallyDriven(id: string) {
    return this.retired || !!this.liveSeat(id) || this.bots.get(id)?.waitForAssistant === true;
  }

  claimResident(id: string, connection: symbol): symbol | undefined {
    if (this.retired || this.drivers.has(id) || !this.bots.has(id)) return;
    const current = this.liveSeat(id);
    if (current && current.connection !== connection) return;
    if (!current && (this.activePlans.has(id) || this.pendingChats.has(id) ||
      this.activeAgentBots.has(id) || this.residentSocial.wait(id))) return;
    this.discardPrefetch(id);
    this.prefetches.delete(id);
    const lease = current?.lease ?? Symbol();
    this.seats.set(id, { ...current, connection, lease, expires: performance.now() + 90_000 });
    return lease;
  }

  residentOnline(id: string) {
    return !!this.liveSeat(id);
  }

  // Offline retry ticks belong to the same turn until a plan is committed.
  private readonly assistantWakes = new Map<string, { day:number; claimed:boolean }>();

  setAssistantWaiting(id:string, wait:boolean, restart = false) {
    const bot = this.bots.get(id);
    const pending = this.assistantWakes.get(id);
    if (restart && wait && pending) pending.claimed = false;
    if (!bot || !!bot.waitForAssistant === wait) return;
    this.assistantWakes.delete(id);
    bot.waitForAssistant = wait;
    this.discardPrefetch(id);
  }

  takeAssistantWake(id: string) {
    const wake = this.assistantWakes.get(id);
    if (this.retired || !this.bots.get(id)?.waitForAssistant || !wake ||
        wake.day !== this.day || wake.claimed || this.hasPendingActions(id)) return false;
    wake.claimed = true;
    return true;
  }

  holdsResident(id: string, lease: symbol) {
    return this.liveSeat(id)?.lease === lease;
  }

  releaseResident(id: string, lease: symbol) {
    if (this.liveSeat(id)?.lease !== lease) return false;
    this.seats.delete(id);
    if (!this.externallyDriven(id)) {
      this.residentSocial.schedule(id);
      if (unreadUserMessages(this, id).length) this.scheduleChatWake(id);
    }
    return true;
  }

  retireControls() {
    this.retired = true;
    for (const id of this.drivers.keys()) this.setResidentDriver(id);
    this.seats.clear();
    this.discardAllPrefetches();
  }

  // 只接收服务端已校验的同步操作，世界推进不等待外部网络。
  queueResidentTurn(id: string, lease: symbol, turn: (bot: Bot, plan: ActionPlan) => AgentResult | Promise<AgentResult>) {
    const seat = this.liveSeat(id);
    const bot = this.bots.get(id);
    if (!seat || seat.lease !== lease || seat.turn || !bot || bot.asleep ||
      bot.inConversation || this.timeInDay() >= DAY_END) return false;
    seat.turn = turn;
    if (!this.hasPendingActions(id)) {
      this.cancelWakeups(id);
      bot.nextWakeAt = this.time;
      this.schedule({ type: "wakeup", bot: id, at: this.time });
    }
    return true;
  }
  /** 正在运行 makeAgentRunner 循环的居民（用于判断能否向进行中对话直接插队注入） */
  readonly activeAgentBots = new Set<string>();

  private insertSeq = 0;
  private eventSeq = 0;
  private opts: WorldOptions & { maxDay: number; lookaheadMinutes: number };
  private prefetches = new Map<string, Prefetch>();
  private pendingChats = new Map<string, Promise<void>>();
  private diaryPending = false;
  /** 当前正在推进的计划（用于工具取用） */
  private activePlans = new Map<string, ActionPlan>();
  private thinkingOrigins = new Map<string, { position: Position; asleep: boolean }>();
  readonly residentSocial = new ResidentSocialScheduler(this, async (bot, socialMessages, socialActivities) => {
    await this.opts.agent(bot, this, new ActionPlan(this.time, 0, this.time), {
      channel: "resident_social",
      socialMessages,
      ...(socialActivities.length ? { socialActivities } : {}),
    });
  }, (botId) => this.externallyDriven(botId) || this.pendingChats.has(botId) || this.activeAgentBots.has(botId) || this.thinkingOrigins.has(botId),
  (botId) => {
    if (!this.pendingChats.has(botId) && unreadUserMessages(this, botId).length) this.scheduleChatWake(botId);
  });

  constructor(world: World, opts: WorldOptions) {
    this.townProfile = world.townProfile ? { ...world.townProfile } : undefined;
    this.pendingArrival = world.pendingArrival;
    this.time = world.time;
    this.day = world.day;
    this.season = world.season;
    this.weather = world.weather;
    this.bots = world.bots;
    this.npcs = world.npcs;
    this.farm = world.farm;
    this.waterRainFields();
    this.farmUpgrades = world.farmUpgrades ?? [];
    this.town = world.town;
    this.river = world.river;
    this.usedResourceNodes = world.usedResourceNodes;
    this.townLife = world.townLife;
    this.festivalParticipation = structuredClone(world.festivalParticipation ?? {});
    this.compendium = structuredClone(world.compendium ?? { discovered: [], milestonesClaimed: [] });
    this.mailbox = structuredClone(world.mailbox ?? []);
    checkAllVillagersMetReward(this);
    this.dailyCommissions = structuredClone(world.dailyCommissions ?? []);
    this.townProjects = normalizeTownProjectsState(world.townProjects);
    this.automation = normalizeAutomationState(world.automation);
    this.recentDialogues = world.recentDialogues;
    this.userChats = [...(world.userChats ?? [])];
    this.resourceTimeline = [...(world.resourceTimeline ?? [])];
    this.seenNpcForms = [...(world.seenNpcForms ?? [])];
    this.marnieDailyStock = world.marnieDailyStock ? { ...world.marnieDailyStock } : undefined;
    this.wendyDailyOrders = world.wendyDailyOrders ? { ...world.wendyDailyOrders } : undefined;

    // ★ 必须接住 world 里已有的队列（开局唤醒事件放在那儿），
    //   否则新世界一启动就是死的。
    this.queue = [...world.queue].sort((a, b) => a.at - b.at || PRIORITY[a.type] - PRIORITY[b.type])
      .map((ev) => ({ ...ev, _seq: this.insertSeq++ }));
    this.events = [...world.events];
    this.eventSeq = this.events.reduce((next, event) => Math.max(next, event.seq + 1), 0);
    this.logs = [...world.logs];
    this.syncCurrentActions();
    for (const bot of this.bots.values()) captureDayPrefix(bot, this);

    this.opts = {
      ...opts,
      maxDay: opts.maxDay ?? 999,
      lookaheadMinutes: opts.lookaheadMinutes ?? 0,
    };
    for (const bot of this.bots.values()) this.residentSocial.schedule(bot.id);
    restoreSharedActivities(this);
  }

  // ---------- 队列 ----------

  schedule(ev: SimEvent): void {
    if (ev.type === "action_done") {
      const tvUntil=Number(ev.action.args?.tvUntil);
      if(playing(ev.action)&&tvUntil<ev.action.until&&tvUntil>this.time)
        this.schedule({type:"tv_end",at:tvUntil,bot:ev.bot,start:ev.action.startedAt});
      const orders = new Set(ev.action.resourceChanges?.map((change) => {
        change.committed = true;
        return change.order;
      }));
      for (const change of this.resourceTimeline) if (orders.has(change.order)) change.committed = true;
    }
    const withSeq = Object.assign({}, ev, { _seq: this.insertSeq++ }) as SimEvent;
    this.queue.push(withSeq);
    this.queue.sort((a, b) => {
      const sa = (a as SimEvent & { _seq: number })._seq;
      const sb = (b as SimEvent & { _seq: number })._seq;
      return a.at - b.at || PRIORITY[a.type] - PRIORITY[b.type] || sa - sb;
    });
  }

  /** 移除某个 bot 的待处理唤醒，避免同一 bot 堆叠多个唤醒 */
  cancelWakeups(botId: string): void {
    this.queue = this.queue.filter((ev) => !(ev.type === "wakeup" && ev.bot === botId));
    this.discardPrefetch(botId);
  }

  discardPrefetch(botId: string): void {
    const job = this.prefetches.get(botId);
    if (job) {
      job.discarded = true;
      job.cancel?.abort();
    }
  }

  discardAllPrefetches(): void {
    for (const id of this.prefetches.keys()) this.discardPrefetch(id);
  }

  setLookaheadMinutes(minutes: number, opts?: { keepPrefetches?: boolean }): void {
    if (this.opts.lookaheadMinutes === minutes) return;
    this.opts.lookaheadMinutes = minutes;
    // 切换模型时必须作废旧预想；仅随倍速微调预热窗口时保留正在进行的合法预想。
    if (!opts?.keepPrefetches) this.discardAllPrefetches();
  }

  private needsFarmTurn(id: string) {
    const map = this.bots.get(id)?.position.map;
    return map === "farm" || map === "house" || map === "north_annex";
  }

  private farmGate?: { bot: string; release: () => void };

  wateringPlanned(bot: string) {
    if (this.farmGate?.bot === bot && !this.sharedFarmWork()) this.farmGate.release();
  }

  private sharedFarmWork() {
    return this.bots.size > 1 && this.farm.plots.some(p => p.crop && !p.wateredToday);
  }

  private *lookaheadCandidates() {
    const internal = this.opts.lookaheadMinutes > 0 && this.opts.agent.prepare;
    const dayEnd = this.dayStartAbs() + DAY_END;
    for (const wake of this.queue) {
      if (wake.at >= dayEnd) break;
      if (wake.type !== "wakeup") continue;
      if (this.needsFarmTurn(wake.bot) && this.sharedFarmWork() &&
          this.queue.some(e => e.type === "wakeup" && e.at === wake.at && e.bot !== wake.bot && this.needsFarmTurn(e.bot))) continue;
      const native = this.drivers.has(wake.bot);
      if (!native && (!internal || this.externallyDriven(wake.bot))) continue;
      if (native && unreadUserMessages(this, wake.bot).length) continue;
      const bot = this.bots.get(wake.bot);
      const job = this.prefetches.get(wake.bot);
      if (!bot || bot.asleep || bot.inConversation || wake.at <= this.time || this.residentSocial.wait(bot.id) ||
        this.townLife.socialInbox?.some((message) => message.botId === bot.id) ||
        this.townLife.activityInbox?.some((notice) => notice.botId === bot.id) ||
        (job && (job.wake === wake || !job.finished))) continue;

      const at = Math.max(this.time, wake.at - (native ? Math.max(60, this.opts.lookaheadMinutes) : this.opts.lookaheadMinutes));
      if (bot.currentAction) {
        if (bot.currentAction.interrupted || bot.currentAction.until <= this.time) continue;
        if (at < bot.currentAction.until) yield { at, bot, wake };
      } else if (this.bots.size === 1 && at < wake.at) {
        // 单居民在播完动作到下次唤醒的空闲窗口内同样可以后台预规划。
        yield { at, bot, wake };
      }
    }
  }

  /** Web 节流与 DES 共用同一预想边界；预想本身不入存档队列。 */
  get nextStepAt(): number | undefined {
    let next = this.queue[0]?.at;
    if (next === undefined) return undefined;
    for (const { at } of this.lookaheadCandidates()) next = Math.min(next, at);
    return next;
  }

  private canSpeculateFullPlan(bot: Bot, wake: Wakeup, actions: Action[]): boolean {
    if (permissions.get(this)?.size || bot.tailoring?.length || this.bots.size !== 1) return false;
    if (unreadUserMessages(this, bot.id).length > 0) return false;
    for (const action of actions) {
      if (action.until > this.time && action.until <= wake.at) {
        const blockingInteraction = action.interaction && action.interaction.kind !== "reply-user";
        if (blockingInteraction || ["fish", "forage", "mine"].includes(action.type)) return false;
      }
    }
    for (const ev of this.queue) {
      if (ev.at > wake.at) break;
      if (["weather_change", "crisis", "encounter", "daily_tick", "day_end", "user_chat_wake", "shared_activity_start", "shared_activity_check", "shared_activity_end"].includes(ev.type)) {
        return false;
      }
    }
    return true;
  }

  decisionPlan(at = this.time, bot?: Bot) {
    const leave = bot ? meetingDeparture(this, bot, at) : Infinity;
    const end = Math.min(this.dayStartAbs() + DAY_END, leave > at ? leave : Infinity);
    return new ActionPlan(at, Math.min(this.turnBudget(at), end - at), end);
  }

  decisionView(at = this.time) {
    return new GameWorld(structuredClone({
      time: at, day: this.day, season: this.season, weather: this.weather,
      townProfile: this.townProfile,
      bots: this.bots, npcs: this.npcs, farm: this.farm, farmUpgrades: this.farmUpgrades, town: this.town, river: this.river,
      usedResourceNodes: this.usedResourceNodes, townLife: this.townLife,
      festivalParticipation: this.festivalParticipation, compendium: this.compendium,
      mailbox: this.mailbox, dailyCommissions: this.dailyCommissions, townProjects: this.townProjects,
      automation: this.automation,
      recentDialogues: this.recentDialogues,
      userChats: this.userChats,
      seenNpcForms: this.seenNpcForms,
      marnieDailyStock: this.marnieDailyStock,
      wendyDailyOrders: this.wendyDailyOrders,
      resourceTimeline: this.resourceTimeline,
      queue: this.queue.filter((ev) => ev.at >= at), events: [], logs: [],
    }), { agent: this.opts.agent });
  }

  private startPrefetch(bot: Bot, wake: Wakeup): void {
    const actions = this.queue.flatMap((ev) => ev.type === "action_done" && ev.bot === bot.id ? [ev.action] : []);
    const snapshot = this.decisionView(wake.at);
    // 已排期的普通动作结果是确定的；先补进预想日志，结算后仍须逐字核对真实提示词。
    const projected = snapshot.bots.get(bot.id)!;
    for (const action of actions) {
      if (action.until > this.time && action.until <= wake.at && !action.interaction &&
        !["fish", "forage", "mine"].includes(action.type)) {
        recordToday(projected, action.until, dayActionText(action));
      }
    }
    const plan = this.decisionPlan(wake.at, bot);
    const driver = this.drivers.get(bot.id);
    if (driver) {
      projected.currentAction = undefined;
      const cancel = new AbortController();
      this.thinkingBots.add(bot.id);
      const job: Prefetch = {
        wake, actions, driver, cancel, finished:false, discarded:false,
        response: driver(snapshot, cancel.signal, true, { interrupted: wake.interrupted, recovery: wake.recovery }).then(intent => { job.intent = intent; })
          .finally(() => { job.finished = true; this.thinkingBots.delete(bot.id); }),
      };
      this.prefetches.set(bot.id, job);
      return;
    }
    const fullSpeculative = this.canSpeculateFullPlan(bot, wake, actions);
    this.thinkingBots.add(bot.id);
    const job: Prefetch = {
      wake, actions, discarded: false, finished: false,
      response: fullSpeculative
        ? Promise.resolve().then(async () => {
            const origin = { ...projected.position };
            const baseChatCount = snapshot.userChats.length;
            snapshot.activePlans.set(bot.id, plan);
            snapshot.thinkingOrigins.set(bot.id, { position: origin, asleep: projected.asleep });
            try {
              const result = await this.opts.agent(projected, snapshot, plan, { recovery: wake.recovery });
              job.speculative = { snapshot, plan, origin, result, baseChatCount };
            } finally {
              snapshot.activePlans.delete(bot.id);
              snapshot.thinkingOrigins.delete(bot.id);
            }
          }).then(() => undefined, () => undefined).finally(() => {
            job.finished = true;
            this.thinkingBots.delete(bot.id);
          })
        : Promise.resolve().then(() => this.opts.agent.prepare!(
            projected, snapshot, plan, { recovery: wake.recovery },
          )).then((prepared) => { job.prepared = prepared; }, () => undefined).finally(() => {
            job.finished = true;
            this.thinkingBots.delete(bot.id);
          }),
    };
    this.prefetches.set(bot.id, job);
  }

  private turnBudget(at: number): number {
    return Math.max(1, Math.min(MAX_THINK_GAME_TIME, this.dayStartAbs() + DAY_END - at));
  }
  advanceClock(to: number) {
    if (to <= this.time) return;
    for (const bot of this.bots.values()) { advanceTV(bot,this.time,to); digest(bot, this.time, to); }
    this.time = to;
  }


  // ---------- 主循环 ----------

  /**
   * 单步推进一个事件。
   * 给需要「让出控制权」的场景用（Web 服务、调试器）。
   * 返回是否真的推进了。
   */
  async step(): Promise<boolean> {
    if (this.day > this.opts.maxDay) return false;

    const next = this.nextStepAt;
    if (next !== undefined && next < this.queue[0]!.at) {
      this.advanceClock(next);
      this.syncCurrentActions();
      for (const { at, bot, wake } of this.lookaheadCandidates()) {
        if (at <= this.time) this.startPrefetch(bot, wake);
      }
      return true;
    }

    const ev = this.queue.shift();
    if (!ev) return false;

    this.advanceClock(ev.at);
    if (ev.type === "npc_arrive") {
      const npc = this.npcs.get(ev.npc);
      if (npc) settleNpcWalk(npc, this.time);
    }
    this.syncCurrentActions();
    if (ev.type === "wakeup") {
      // 同刻的农务先后排期，游戏时钟不动，实际行动仍然并行。
      const batch: Wakeup[] = [ev];
      const seenBots = new Set<string>([ev.bot]);
      while (
        this.queue[0] &&
        this.queue[0].type === "wakeup" &&
        this.queue[0].at === ev.at &&
        !seenBots.has(this.queue[0].bot)
      ) {
        const nextWake = this.queue.shift() as Wakeup;
        seenBots.add(nextWake.bot);
        batch.push(nextWake);
      }
      if (batch.length > 1) {
        const farm = this.sharedFarmWork() ? batch.filter(w => this.needsFarmTurn(w.bot)) : [];
        if (farm.length < 2) {
          await Promise.all(batch.map(w => this.handle(w)));
        } else {
          farm.sort((a,b) => a.bot.localeCompare(b.bot));
          farm.push(...farm.splice(0, (this.day-1) % farm.length));
          const planFarm = async (index = 0): Promise<void> => {
            if (this.retired || index >= farm.length) return;
            if (!this.sharedFarmWork()) {
              await Promise.all(farm.slice(index).map(w => this.handle(w)));
              return;
            }
            const wake = farm[index]!;
            let release!: () => void;
            const ready = new Promise<void>(resolve => { release = resolve; });
            this.farmGate = { bot: wake.bot, release };
            const planning = this.handle(wake);
            try {
              await Promise.race([planning, ready]);
            } finally {
              this.farmGate = undefined;
            }
            await Promise.all([planning, planFarm(index + 1)]);
          };
          await Promise.all([planFarm(), ...batch.filter(w => !farm.includes(w)).map(w => this.handle(w))]);
        }
      } else {
        await this.handle(ev);
      }
    } else {
      await this.handle(ev);
    }
    if (this.diaryPending && !this.queue.some((event) => event.at === this.time && event.type === "action_done")) {
      await this.writeDiaries();
    }
    return true;
  }

  async run(): Promise<void> {
    const GUARD_MAX = 50000;
    for (let guard = 0; guard < GUARD_MAX; guard++) {
      if (!(await this.step())) return;
    }
    throw new Error(`[world] 事件循环达上限 ${GUARD_MAX}，可能存在无限调度`);
  }

  private async handle(ev: SimEvent): Promise<void> {
    const completingBot = ev.type === "action_done" ? this.bots.get(ev.bot) : undefined;
    if (ev.type === "action_done" && completingBot && ev.action.greeting && !ev.action.interrupted)
      publishGreeting(this, completingBot, ev.action.greeting);
    const recordCompletion = completingBot ? captureImmediateResources(this, completingBot) : undefined;
    if (ev.type === "action_done" && ev.action.interaction) {
      const bot = this.bots.get(ev.bot);
      if (bot) finishInteraction(this, bot, ev.action);
    }
    if (ev.type === "action_done" && ev.action.type === "fish") this.finishFishing(ev.bot, ev.action);
    if (ev.type === "action_done" && (ev.action.type === "forage" || ev.action.type === "mine")) {
      this.finishGathering(ev.bot, ev.action);
    }
    recordCompletion?.();
    if (ev.type === "action_done" && completingBot) {
      if (this.bots.size > 1 && ev.action.type === "craft" && !ev.action.interrupted &&
          ev.action.args?.action === "collect" && Array.isArray(ev.action.args.collected) && ev.action.args.collected.length) {
        this.pushEvent({
          type: "machine_collection", category: "daily", baseScore: 22, bot: completingBot.name,
          text: completingBot.name + "取走了加工成品：" + ev.action.args.collected.join("、"),
          focus: { botId: ev.bot, label: completingBot.name, position: { ...completingBot.position } },
        });
      }
      if (ev.action.type === "water" && !ev.action.interrupted) {
        const done = ev.action.resourceChanges?.flatMap(c => c.committed && c.effectiveAt <= this.time ? c.plots ?? [] : [])
          .filter(p => !p.before?.wateredToday && p.after?.wateredToday).length;
        if (done) remember(completingBot,this.time,"已完成：" + (ev.action.desc ?? "浇水") + "（实际" + done + "格）",3);
      }
      finishTV(this,completingBot,ev.action);
      observeSharedActivityAction(this, completingBot, ev.action);
      observeJointWork(this, completingBot, ev.action);
      if (!ev.action.interrupted) for (const args of ev.action.afterSocial ?? []) {
        const outcome = commandSharedActivity(this, completingBot, args, true);
        if (!outcome.ok) remember(completingBot, this.time, "共同活动协商失败：" + outcome.error, 6);
      }
    }
    pruneResourceTimeline(this);
    if (ev.type === "action_done") this.recordDayAction(ev.bot, ev.action);
    if (completingBot) this.beginExchange(completingBot);
    this.opts.onEvent?.(ev, this);

    switch (ev.type) {
      case "wakeup":
        await this.thinkFor(ev.bot, { recovery: ev.recovery, interrupted: ev.interrupted }, ev);
        break;

      case "user_chat_wake":
        await this.chatFor(ev.bot);
        break;

      case "resident_social":
        this.residentSocial.start(ev.bot);
        break;

      case "shared_activity_start":
      case "shared_activity_check":
      case "shared_activity_end":
        advanceSharedActivity(this, ev);
        break;

      case "action_done": {
        this.residentSocial.schedule(ev.bot);
        // 当前动作已随时钟更新；钓鱼与采集结果已结算。
        const bot = this.bots.get(ev.bot);
        if (bot && ev.action.type === "sleep" && !ev.action.interrupted) {
          bot.asleep = true;
          bot.currentAction = undefined;
          const wakeAt = this.dayStartAbs() + MINUTES_PER_DAY + DAY_START;
          bot.nextWakeAt = wakeAt;
          this.cancelWakeups(bot.id);
          this.log("narration", `${bot.name} 收工休息了`, bot.name);
          recordToday(bot, this.time, "收工休息了");
          recordTeammateBroadcast(this, bot, "已经回到住处上床休息了");
        }
        if (bot && ev.action.type === "shop" && ev.action.target === "shop_flower" && ev.action.args?.orderId)
          arriveAtTailor(this, bot, ev.action.args.orderId, !!ev.action.interrupted);
        if (bot && ev.action.type === "go" && !ev.action.interrupted) {
          this.maybeWakeForEncounter(bot, this.npcs.values(), true);
        }
        break;
      }

      case "daily_tick":
        this.runDailyTick(ev.day);
        if (this.pendingArrival) {
          const input = this.pendingArrival;
          this.pendingArrival = undefined;
          const result = createResident(this, input);
          if (result.ok) {
            const { bot } = result;
            bot.wallet = 0;
            bot.bag = [];
            bot.allowAutonomousOutfit = input.allowAutonomousOutfit !== false;
            if (typeof input.modelPresetId === "string") bot.modelPresetId = input.modelPresetId.trim();
            this.discardAllPrefetches();
            this.residentSocial.schedule(bot.id);
            for (const resident of this.bots.values()) captureDayPrefix(resident, this);
          } else this.log("narration", "入住未完成：" + result.error);
        }
        this.opts.onMorning?.(this);
        break;

      case "day_end":
        this.runDayEnd();
        break;

      case "crop_ready":
        this.discardAllPrefetches();
        this.pushEvent({
          type: "crop_ready",
          category: "daily",
          baseScore: 15,
          text: `${ev.plot} 的作物成熟了`,
        });
        break;

      case "tv_end": {
        const b=this.bots.get(ev.bot);
        if(b?.currentAction?.startedAt===ev.start) finishTV(this,b,b.currentAction);
        break;
      }
      case "weather_change":
        this.discardAllPrefetches();
        this.weather = ev.weather;
        this.waterRainFields();
        this.pushEvent({
          type: "weather_change",
          category: "ambient",
          baseScore: 25,
          text: `天气变成 ${ev.weather.type}`,
        });
        break;

      case "encounter":
        this.discardPrefetch(ev.a);
        this.discardPrefetch(ev.b);
        this.log("narration", `${ev.a} 遇见了 ${ev.b}`);
        break;

      case "crisis":
        this.discardPrefetch(ev.bot);
        this.log("narration", `${ev.bot} 出状况：${ev.reason}`);
        break;

      case "npc_schedule": {
        const npc = this.npcs.get(ev.npc);
        if (npc) startNpcSlot(this, npc, ev.slot);
        break;
      }
      case "npc_arrive": {
        const npc = this.npcs.get(ev.npc);
        if (npc) for (const bot of this.bots.values()) this.maybeWakeForEncounter(bot, [npc]);
        break;
      }
    }
  }

  private maybeWakeForEncounter(bot: Bot, candidates: Iterable<NpcState>, finishedWalk = false): void {
    if (bot.asleep || bot.inConversation || this.timeInDay() >= DAY_END ||
      this.time - (bot.lastEncounterAt ?? -Infinity) < ENCOUNTER_COOLDOWN) return;
    // 工具在计划提交时已预扣资源并写入最终位置；等整段计划结束，
    // 避免把中途经过的 NPC 当成已抵达，或在仍有排期时开启另一份计划。
    if (this.queue.some((event) => event.type === "action_done" && event.bot === bot.id &&
      event.action.until > this.time && !event.action.interrupted)) return;

    for (const npc of candidates) {
      if (bot.encounteredToday?.includes(npc.id)) continue;
      if (this.queue.some((event) => event.type === "action_done" && event.bot === bot.id &&
        event.action.interaction?.kind === "npc-exchange" && event.action.interaction.npcId === npc.id &&
        !event.action.interrupted)) continue;
      const sharesRoom = finishedWalk && isInteriorMap(bot.position.map) && npcPose(npc, this.time).map === bot.position.map;
      if (!sharesRoom && !npcNearby(npc, bot.position, this.time)) continue;
      (bot.encounteredToday ??= []).push(npc.id);
      bot.lastEncounterAt = this.time;
      const wake = this.queue.find((event): event is Wakeup => event.type === "wakeup" && event.bot === bot.id);
      this.cancelWakeups(bot.id);
      bot.nextWakeAt = this.time;
      this.schedule({ at: this.time, type: "wakeup", bot: bot.id, ...(wake?.recovery ? { recovery: true } : {}),
        interrupted: `迎面遇到了${npc.name}（${npc.role}），要不要打个招呼？` });
      break;
    }
  }

  private finishFishing(botId: string, action: Action): void {
    const bot = this.bots.get(botId);
    const spot = FISHING_SPOTS.find((point) => point.id === action.target);
    // 旧存档的占位动作没有有效钓点。
    if (!bot || !spot || action.interrupted) return;
    const args = action.args;
    const setup: FishingSetup = {
      depth: args?.depth === "deep" ? "deep" : "shallow",
      technique: args?.technique === "quick" ? "quick" : "steady",
      rodLevel: Number(args?.rodLevel ?? 1),
      fishingBiteBonus: Number(args?.fishingBiteBonus ?? 0),
      rareFishBonus: Number(args?.rareFishBonus ?? 0),
      bait: typeof args?.bait === "string" ? fishingBait(args.bait) : undefined,
    };
    const deepAnglerBonus = bot.research?.fishing.spec === "deep_angler"
      ? (setup.rodLevel - 1) * 0.1 + 0.15
      : undefined;
    const biteBonus = typeof args?.biteBonus === "number" ? args.biteBonus : deepAnglerBonus;
    const result = rollFishing(spot.map, this.season, this.weather.type, action.until, setup, biteBonus);
    let landed = false;
    let text = `在${spot.name}空手收竿`;
    if (result.kind === "caught") {
      const star = fishingStarBonus(bot, setup.bait);
      const caughtItem = star > 0 ? { ...result.item, quality: star } : result.item;
      landed = addToBag(bot, caughtItem);
      if (landed) recordCompendiumDiscovery(this, bot, result.item.id);
      text = landed
        ? `在${spot.name}钓到 ${result.item.name}${star > 0 ? `（${star}星）` : ""}（${result.sizeCm} 厘米）`
        : `在${spot.name}钓到 ${result.item.name}，背包满了，放回水里`;
    } else if (result.kind === "escaped") {
      const { fish, lowRod } = result;
      const tips: string[] = [];
      if (lowRod) tips.push(`换至少 ${fish.minRodLevel} 级的钓竿`);
      if (setup.technique !== fish.preferredTechnique) tips.push(`用「${techniqueName(fish.preferredTechnique)}」收线`);
      if (fish.preferredBait && setup.bait !== fish.preferredBait) tips.push(`配${catalogItem(fish.preferredBait)!.name}`);
      text = `在${spot.name}让${fish.name}挣脱了${tips.length ? `——下次试试${tips.join("、")}` : ""}`;
    }
    grantResearchXp(this, bot, "fishing", landed ? 12 : 4);
    action.args = {
      ...(action.args ?? {}),
      spotName: spot.name,
      fishingOutcome: result.kind,
      landed,
      ...(result.kind === "caught"
        ? { caughtItemId: result.item.id, caughtItemName: result.item.name, sizeCm: result.sizeCm }
        : {}),
      ...(result.kind === "escaped" ? { escapedFishName: result.fish.name } : {}),
    };
    action.desc = text;
    this.log("action", text, bot.name);
    this.pushEvent({ type: "fishing_result", category: "daily", baseScore: landed ? 15 : 5, text, bot: bot.name, botId: bot.id });
    remember(bot, this.time, text, landed ? 6 : 3);
  }

  private rollbackPreSettledGather(bot: Bot, action: Action, items: readonly Item[]): void {
    const orders = new Set(action.resourceChanges?.map((change) => change.order));
    if (orders.size > 0) {
      for (const change of [...(action.resourceChanges ?? []), ...this.resourceTimeline]) {
        if (orders.has(change.order) && change.bag) delete change.bag;
      }
    }
    for (const target of items) {
      let left = Math.max(0, target.count);
      const key = resourceItemKey(target);
      for (const stack of bot.bag) {
        if (left <= 0) break;
        if (resourceItemKey(stack) !== key || stack.count <= 0) continue;
        const take = Math.min(stack.count, left);
        stack.count -= take;
        left -= take;
      }
    }
    bot.bag = bot.bag.filter((stack) => stack.count > 0);
  }

  private finishGathering(botId: string, action: Action): void {
    if (action.type === "mine" && typeof action.args?.floor === "number") {
      if (action.args.tower === "world_tree") {
        this.finishWorldTreeClimb(botId, action, action.args.floor);
      } else {
        this.finishMineDelve(botId, action, action.args.floor);
      }
      return;
    }
    const node = RESOURCE_NODES.find((point) => point.id === action.target && point.action === action.type);
    if (!node) return;
    const bot = this.bots.get(botId);
    const preSettled = action.args?.preSettled === true;
    const presetItems = Array.isArray(action.args?.gatheredItems)
      ? (action.args.gatheredItems as Item[]).map((item) => ({ ...item }))
      : undefined;
    if (!bot || action.interrupted) {
      if (bot && preSettled) {
        this.rollbackPreSettledGather(bot, action, presetItems ?? gatheringItems(bot, node, Number(action.args?.bonusOre ?? 0)));
      }
      this.usedResourceNodes.delete(node.id);
      return;
    }
    const items = preSettled && presetItems
      ? presetItems
      : gatheringItems(bot, node, Number(action.args?.bonusOre ?? 0));
    const gathered = preSettled ? true : addItemsToBag(bot, items);
    if (gathered) {
      for (const item of items) recordCompendiumDiscovery(this, bot, item.id);
      if (node.action === "mine") grantResearchXp(this, bot, "mining", 10);
      action.args = { ...(action.args ?? {}), gatheredItems: items.map((item) => ({ ...item })) };
    }
    if (!gathered) this.usedResourceNodes.delete(node.id);
    const text = gathered
      ? `在${node.name}${node.action === "mine" ? "挖到" : "采到"} ${items.map((item) => `${item.name}×${item.count}`).join("、")}`
      : `背包已满，装不下${node.name}的全部产物，未领取任何产物；资源点保留，整理背包后可重试`;
    action.desc = text;
    this.log("action", text, bot.name);
    this.pushEvent({ type: `${node.action}_result`, category: "daily", baseScore: gathered ? 15 : 5, text, bot: bot.name, botId: bot.id });
    remember(bot, this.time, text, gathered ? 6 : 3);
  }

  private deliverExplorationLoot(bot: Bot, resolved: MineDelveResolution, source: string, mineAction?:Action): string {
    const delivery = deliverLoot(this, bot, resolved.lootItems, source);
    if (mineAction) observeJointWork(this,bot,mineAction,delivery.bagged);
    resolved.report.gained = delivery.gained;
    for (const reward of resolved.lootItems) recordCompendiumDiscovery(this, bot, reward.id);
    const carried = delivery.bagged.map((item) => `${item.name}×${item.count}`).join("、");
    if (delivery.pending.length) {
      const exit = resolved.report.playback.findIndex((step) => step.kind === "exit");
      resolved.report.playback.splice(exit < 0 ? resolved.report.playback.length : exit, 0,
        { kind: "loot", label: "农舍邮箱寄存", detail: delivery.message });
    }
    return `${carried ? `，带回 ${carried}` : ""}${delivery.message ? `，${delivery.message}` : ""}`;
  }

  private finishPartyExpedition(runId: string, action: Action): void {
    const run = this.townLife.partyExpeditions?.[runId];
    if (!run || run.settled || action.interrupted) return;
    run.settled = true;

    const members = run.memberIds
      .map((id) => this.bots.get(id))
      .filter((b): b is Bot => Boolean(b));
    if (members.length === 0) return;

    const def = run.site === "mine" ? mineFloorDef(run.floor) : worldTreeFloorDef(run.floor);
    if (!def) return;

    const hasStrangeSeed =
      [...this.bots.values()].some((b) => b.bag.some((i) => i.id === "strange_seed")) ||
      (this.farm.chest ?? []).some((i) => i.id === "strange_seed") ||
      this.mailbox.some((mail) => !mail.claimed && mail.items?.some((i) => i.id === "strange_seed")) ||
      Boolean(this.townProjects?.worldTree?.planted) ||
      Boolean(this.townProjects?.libraryAppraisals?.includes("strange_seed"));
    const worldTreeStage = run.site === "world_tree"
      ? ensureWorldTree(this).stage
      : (this.townProjects?.worldTree?.planted ? this.townProjects.worldTree.stage : 0);

    const resolved = resolvePartyExpedition({
      site: run.site,
      floor: run.floor,
      day: this.day,
      time: this.time,
      runId,
      members,
      alreadyHasStrangeSeed: hasStrangeSeed,
      worldTreeStage,
    });

    const sourceLabel = run.site === "mine"
      ? `结伴矿洞第 ${run.floor} 层战利品`
      : `结伴世界树第 ${run.floor} 层战利品`;

    const deliveredNotes: string[] = [];
    for (const member of members) {
      const outcome = resolved.memberOutcomes.get(member.id);
      if (!outcome) continue;

      if (outcome.victory) {
        member.hp = outcome.hpAfter;
        if (run.site === "mine") {
          member.maxMineFloor = Math.max(member.maxMineFloor ?? 0, run.floor);
          grantResearchXp(this, member, "mining", 15 + run.floor * 2);
        } else {
          member.maxTreeFloor = Math.max(member.maxTreeFloor ?? 0, run.floor);
          grantResearchXp(this, member, "mining", 22 + run.floor * 3);
        }
        const delivery = deliverLoot(this, member, outcome.lootItems, sourceLabel);
        if (run.site==="mine") observeJointWork(this,member,action,delivery.bagged);
        outcome.report.gained = delivery.gained;
        for (const reward of outcome.lootItems) recordCompendiumDiscovery(this, member, reward.id);
        if (delivery.pending.length) {
          deliveredNotes.push(`${member.name}：${delivery.message}`);
        }
        const pm = outcome.report.partyMembers?.find((m) => m.botId === member.id);
        if (pm) pm.gained = delivery.gained;
        const text = `${outcome.report.summary}${delivery.message ? `（${delivery.message}）` : ""}`;
        outcome.report.summary = text;
        member.lastMineReport = outcome.report;
        this.log("action", text, member.name);
        remember(member, this.time, text, resolved.droppedStrangeSeed ? 8 : 7);
      } else if (outcome.revivedByElixir || outcome.revivedByTeammate) {
        member.hp = outcome.hpAfter;
        const delivery = deliverLoot(this, member, outcome.lootItems, sourceLabel);
        if (run.site==="mine") observeJointWork(this,member,action,delivery.bagged);
        outcome.report.gained = delivery.gained;
        for (const reward of outcome.lootItems) recordCompendiumDiscovery(this, member, reward.id);
        const prefix = outcome.revivedByElixir ? `${REVIVE_POTION_LOG} ` : "";
        const text = `${prefix}${outcome.report.summary}${delivery.message ? `（${delivery.message}）` : ""}`;
        outcome.report.summary = text;
        member.lastMineReport = outcome.report;
        this.log("action", text, member.name);
        remember(member, this.time, text, 7);
      } else {
        member.hp = 15;
        const fee = Math.min(member.wallet, 50);
        member.wallet -= fee;
        member.position = { map: "farm", ...FARM_HOUSE_DOOR };
        const text = `${outcome.report.summary}，被送回农舍门口并花去 ${fee} G 救治`;
        outcome.report.summary = text;
        member.lastMineReport = outcome.report;
        this.log("narration", text, member.name);
        if (run.site === "mine") {
          this.log("narration", FAINT_MINE_NOTE, "温蒂");
          enqueueMail(this, {
            day: this.day,
            recipient: member.id,
            fromId: "npc_18",
            fromName: "温蒂",
            subject: "诊所急救便条",
            body: FAINT_MINE_NOTE,
          });
        } else {
          this.log("narration", FAINT_WORLD_TREE_NOTE, "叶琳");
          enqueueMail(this, {
            day: this.day,
            recipient: member.id,
            fromId: "npc_16",
            fromName: "叶琳",
            subject: "林间木屋便条",
            body: FAINT_WORLD_TREE_NOTE,
          });
        }
        this.pushEvent({ type: "mine_faint", category: "crisis", baseScore: 30, text, bot: member.name });
        remember(member, this.time, text, 8);
      }
    }

    // 同步最终溢箱说明到所有成员共享回放，保证任何队员视角看到一致的遭遇时间线
    if (deliveredNotes.length > 0) {
      const overflowStep = { kind: "loot" as const, label: "农舍邮箱寄存", detail: deliveredNotes.join("；") };
      for (const member of members) {
        const pb = member.lastMineReport?.playback;
        if (!pb) continue;
        const exitIdx = pb.findIndex((s) => s.kind === "exit");
        pb.splice(exitIdx < 0 ? pb.length : exitIdx, 0, { ...overflowStep });
      }
    }

    const rosterNames = members.map((m) => m.name).join("、");
    const sharedText = `${rosterNames}结伴探险${run.site === "mine" ? `矿洞第 ${run.floor} 层` : `世界树第 ${run.floor} 层`}（${def.name}）：共同遭遇 ${resolved.encounters.map((e) => e.name).join("、")}，${resolved.partyVictory ? "小队通关" : "探险受挫"}`;
    action.desc = sharedText;
    this.pushEvent({
      type: run.site === "mine" ? "mine_delve" : "world_tree_climb",
      category: resolved.droppedStrangeSeed || run.floor % 4 === 0 ? "milestone" : "daily",
      baseScore: resolved.droppedStrangeSeed ? 36 : 24,
      text: sharedText,
    });
    settleExpeditionActivity(this, run.activityId, runId, run.memberIds, resolved);
  }

  private prepareLiveDelve(bot: Bot, action: Action): void {
    const args = action.args;
    const floor = args?.floor;
    if (!args || action.type !== "mine" || typeof floor !== "number" || typeof args.partyRunId === "string" || args._preResolved) return;
    const snapBot = { ...bot, bag: bot.bag.map((item) => ({ ...item })) };
    if (args.tower === "world_tree") {
      if (!worldTreeFloorDef(floor)) return;
      const worldTreeStage = ensureWorldTree(this).stage;
      args._preResolved = resolveWorldTreeClimb(snapBot, floor, this.day, action.until, worldTreeStage);
    } else {
      if (!mineFloorDef(floor)) return;
      const hasStrangeSeed = [...this.bots.values()].some((b) => b.bag.some((i) => i.id === "strange_seed")) ||
        (this.farm.chest ?? []).some((i) => i.id === "strange_seed") ||
        this.mailbox.some((mail) => !mail.claimed && mail.items?.some((i) => i.id === "strange_seed"));
      const worldTreeStage = this.townProjects?.worldTree?.planted ? this.townProjects.worldTree.stage : 0;
      args._preResolved = resolveMineDelve(snapBot, floor, this.day, action.until, hasStrangeSeed, worldTreeStage);
    }
  }

  private finishMineDelve(botId: string, action: Action, floor: number): void {
    if (typeof action.args?.partyRunId === "string") {
      this.finishPartyExpedition(action.args.partyRunId, action);
      return;
    }
    const bot = this.bots.get(botId);
    const def = mineFloorDef(floor);
    if (!bot || !def || action.interrupted) return;
    const pre = action.args?._preResolved as ReturnType<typeof resolveMineDelve> | undefined;
    if (action.args) delete action.args._preResolved;
    let resolved: ReturnType<typeof resolveMineDelve>;
    if (pre) {
      resolved = pre;
      if (resolved.revivedByElixir) {
        const idx = bot.bag.findIndex((i) => i.id === "root_regen_elixir" && i.count > 0);
        if (idx >= 0) {
          bot.bag[idx]!.count -= 1;
          if (bot.bag[idx]!.count <= 0) bot.bag.splice(idx, 1);
        }
      }
    } else {
      const hasStrangeSeed = [...this.bots.values()].some((b) => b.bag.some((i) => i.id === "strange_seed")) ||
        (this.farm.chest ?? []).some((i) => i.id === "strange_seed") ||
        this.mailbox.some((mail) => !mail.claimed && mail.items?.some((i) => i.id === "strange_seed"));
      const worldTreeStage = this.townProjects?.worldTree?.planted ? this.townProjects.worldTree.stage : 0;
      resolved = resolveMineDelve(bot, floor, this.day, this.time, hasStrangeSeed, worldTreeStage);
    }
    bot.lastMineReport = resolved.report;

    if (!resolved.report.victory) {
      if (resolved.revivedByElixir) {
        bot.hp = resolved.report.hpAfter;
        const deliveryText = this.deliverExplorationLoot(bot, resolved, `${def.name}战利品`, action);
        const text = `${REVIVE_POTION_LOG} ${resolved.report.summary}${deliveryText}`;
        resolved.report.summary = text;
        action.desc = text;
        this.log("action", text, bot.name);
        this.pushEvent({ type: "mine_delve", category: "daily", baseScore: 22, text, bot: bot.name });
        remember(bot, this.time, text, 7);
        return;
      }
      bot.hp = 15;
      const fee = Math.min(bot.wallet, 50);
      bot.wallet -= fee;
      bot.position = { map: "farm", ...FARM_HOUSE_DOOR };
      const text = `${resolved.report.summary}，被送回农舍门口并花去 ${fee} G 救治`;
      action.desc = text;
      this.log("narration", text, bot.name);
      this.log("narration", FAINT_MINE_NOTE, "温蒂");
      enqueueMail(this, {
        day: this.day,
        recipient: bot.id,
        fromId: "npc_18",
        fromName: "温蒂",
        subject: "诊所急救便条",
        body: FAINT_MINE_NOTE,
      });
      this.pushEvent({ type: "mine_faint", category: "crisis", baseScore: 30, text, bot: bot.name });
      remember(bot, this.time, text, 8);
      return;
    }

    bot.hp = resolved.report.hpAfter;
    bot.maxMineFloor = Math.max(bot.maxMineFloor ?? 0, floor);
    grantResearchXp(this, bot, "mining", 15 + floor * 2);
    const deliveryText = this.deliverExplorationLoot(bot, resolved, `矿洞第 ${floor} 层战利品`, action);
    const text = `深入矿洞第 ${floor} 层（${def.name}·${def.zone}）：遭遇 ${resolved.report.encounters.map((e) => e.name).join("、")}，损血 ${resolved.report.totalHpLost}（剩余 ${bot.hp} HP）${deliveryText}`;
    resolved.report.summary = text;
    action.desc = text;
    this.log("action", text, bot.name);
    this.pushEvent({
      type: "mine_delve",
      category: resolved.droppedStrangeSeed ? "milestone" : "daily",
      baseScore: resolved.droppedStrangeSeed ? 36 : 18,
      text,
      bot: bot.name,
    });
    remember(bot, this.time, text, resolved.droppedStrangeSeed ? 8 : 6);
  }

  private finishWorldTreeClimb(botId: string, action: Action, floor: number): void {
    if (typeof action.args?.partyRunId === "string") {
      this.finishPartyExpedition(action.args.partyRunId, action);
      return;
    }
    const bot = this.bots.get(botId);
    const def = worldTreeFloorDef(floor);
    if (!bot || !def || action.interrupted) return;
    const pre = action.args?._preResolved as ReturnType<typeof resolveWorldTreeClimb> | undefined;
    if (action.args) delete action.args._preResolved;
    let resolved: ReturnType<typeof resolveWorldTreeClimb>;
    // 老版本会误把同层矿洞战报缓存到攀塔动作中。
    if (pre?.report.zone === def.zone && pre.report.floor === floor) {
      resolved = pre;
      if (resolved.revivedByElixir) {
        const idx = bot.bag.findIndex((i) => i.id === "root_regen_elixir" && i.count > 0);
        if (idx >= 0) {
          bot.bag[idx]!.count -= 1;
          if (bot.bag[idx]!.count <= 0) bot.bag.splice(idx, 1);
        }
      }
    } else {
      const worldTreeStage = ensureWorldTree(this).stage;
      resolved = resolveWorldTreeClimb(bot, floor, this.day, this.time, worldTreeStage);
    }
    bot.lastMineReport = resolved.report;

    if (!resolved.report.victory) {
      if (resolved.revivedByElixir) {
        bot.hp = resolved.report.hpAfter;
        const deliveryText = this.deliverExplorationLoot(bot, resolved, `${def.name}战利品`);
        const text = `${REVIVE_POTION_LOG} ${resolved.report.summary}${deliveryText}`;
        resolved.report.summary = text;
        action.desc = text;
        this.log("action", text, bot.name);
        this.pushEvent({ type: "mine_delve", category: "daily", baseScore: 22, text, bot: bot.name });
        remember(bot, this.time, text, 7);
        return;
      }
      bot.hp = 15;
      const fee = Math.min(bot.wallet, 50);
      bot.wallet -= fee;
      bot.position = { map: "farm", ...FARM_HOUSE_DOOR };
      const text = `${resolved.report.summary}，被送回农舍门口并花去 ${fee} G 救治`;
      action.desc = text;
      this.log("narration", text, bot.name);
      this.log("narration", FAINT_WORLD_TREE_NOTE, "叶琳");
      enqueueMail(this, {
        day: this.day,
        recipient: bot.id,
        fromId: "npc_16",
        fromName: "叶琳",
        subject: "林间木屋便条",
        body: FAINT_WORLD_TREE_NOTE,
      });
      this.pushEvent({ type: "mine_faint", category: "crisis", baseScore: 30, text, bot: bot.name });
      remember(bot, this.time, text, 8);
      return;
    }

    bot.hp = resolved.report.hpAfter;
    bot.maxTreeFloor = Math.max(bot.maxTreeFloor ?? 0, floor);
    grantResearchXp(this, bot, "mining", 22 + floor * 3);
    const deliveryText = this.deliverExplorationLoot(bot, resolved, `世界树第 ${floor} 层战利品`);
    const text = `攀登世界树中空塔第 ${floor} 层（${def.name}·${def.zone}）：遭遇 ${resolved.report.encounters.map((e) => e.name).join("、")}，损血 ${resolved.report.totalHpLost}（剩余 ${bot.hp} HP）${deliveryText}`;
    resolved.report.summary = text;
    action.desc = text;
    this.log("action", text, bot.name);
    this.pushEvent({
      type: "world_tree_climb",
      category: floor % 4 === 0 || floor > 12 ? "milestone" : "daily",
      baseScore: 24,
      text,
      bot: bot.name,
    });
    remember(bot, this.time, text, 7);
  }

  emitUserChat(msg: UserChatMessage): void {
    this.opts.onUserChat?.(msg);
  }

  hasPendingActions(botId: string): boolean {
    return this.queue.some((ev) => ev.type === "action_done" && ev.bot === botId &&
      ev.action.until > this.time && !ev.action.interrupted);
  }

  private scheduleChatWake(botId: string): void {
    if (!this.queue.some((ev) => ev.type === "user_chat_wake" && ev.bot === botId)) {
      this.schedule({ at: this.time, type: "user_chat_wake", bot: botId });
    }
  }

  deliverUserMessage(
    botId: string,
    opts: { text: string; sender?: string; source?: string },
  ): UserChatMessage {
    const bot = this.bots.get(botId);
    if (!bot) throw new Error(`找不到居民 ${botId}`);
    const msg = appendUserChat(this, botId, opts);
    this.emitUserChat(msg);
    // 玩家在播片期间来信会改变上下文，立刻作废未应用的后台预规划与尚未到点的未来汇报消息。
    this.discardPrefetch(botId);
    this.queue = this.queue.filter(
      (ev) => !(ev.type === "action_done" && ev.bot === botId && ev.action.interaction?.kind === "reply-user"),
    );

    if (this.activeAgentBots.has(botId)) {
      return msg;
    }

    if (!bot.asleep && this.timeInDay() < DAY_END && !this.hasPendingActions(botId)) {
      this.cancelWakeups(botId);
      bot.nextWakeAt = this.time;
      this.schedule({ at: this.time, type: "wakeup", bot: botId, interrupted: "用户刚刚发来新消息" });
      return msg;
    }

    // 正在赶路/干活或夜间休息中：只排入零耗时聊天唤醒，完全不打断当前动作。
    this.scheduleChatWake(botId);
    return msg;
  }

  async chatFor(botId: string, opts?: { background?: boolean }): Promise<boolean> {
    await this.residentSocial.wait(botId);
    const chat=this.chatDrivers.get(botId);
    if(chat) {
      if(this.activeChatDrivers.has(botId) || this.activeDrivers.has(botId) || !unreadUserMessages(this,botId).length) return false;
      const controller=new AbortController();
      this.activeChatDrivers.set(botId,controller);
      try { return await chat(controller.signal); }
      finally { this.activeChatDrivers.delete(botId); }
    }
    if (this.externallyDriven(botId)) return false;
    const bot = this.bots.get(botId);
    if (!bot || bot.inConversation || this.activeAgentBots.has(botId)) return false;
    if (unreadUserMessages(this, botId).length === 0) return false;
    this.discardPrefetch(botId);

    captureDayPrefix(bot, this);
    const chatPlan = new ActionPlan(this.time, 0, this.time);
    const ownsActivePlan = !opts?.background && !this.activePlans.has(botId);
    if (ownsActivePlan) this.activePlans.set(botId, chatPlan);
    let recovered = false;
    try {
      const result = await this.opts.agent(bot, this, chatPlan, {
        chatOnly: true,
        interrupted: "用户刚刚发来新消息（当前动作继续执行，不中断）",
      });
      recovered = result.recovery === true;
    } finally {
      commitResourcePlan(chatPlan);
      if (ownsActivePlan) this.activePlans.delete(botId);
      pruneResourceTimeline(this);
      this.residentSocial.schedule(botId);
    }
    if (unreadUserMessages(this, botId).length > 0 && !opts?.background) {
      if (recovered) {
        if (!this.queue.some((ev) => ev.type === "user_chat_wake" && ev.bot === botId)) {
          this.queue.push({ at: this.time + 5, type: "user_chat_wake", bot: botId });
        }
      } else {
        this.scheduleChatWake(botId);
      }
    }
    return !recovered;
  }

  /** 在后台非阻塞处理玩家插队聊天（不暂停主世界时钟，防并发重入） */
  startBackgroundChat(botId: string, onDone?: () => void): boolean {
    if (this.externallyDriven(botId) && !this.chatDrivers.has(botId)) return false;
    if (this.pendingChats.has(botId) || (this.activeAgentBots.has(botId) && !this.residentSocial.wait(botId))) return false;
    const beforeUnread = unreadUserMessages(this, botId);
    if (beforeUnread.length === 0) return false;
    const beforeCount = beforeUnread.length;
    const beforeMaxSeq = beforeUnread.at(-1)?.seq ?? -1;
    this.queue = this.queue.filter((ev) => !(ev.type === "user_chat_wake" && ev.bot === botId));
    let succeeded = false;
    const p = this.chatFor(botId, { background: true })
      .then((ok) => { succeeded = ok; })
      .catch(() => undefined)
      .finally(() => {
        this.pendingChats.delete(botId);
        onDone?.();
        const remaining = unreadUserMessages(this, botId);
        if (remaining.length > 0) {
          const progressed = remaining.length < beforeCount || (remaining.at(-1)?.seq ?? -1) > beforeMaxSeq;
          if (succeeded && progressed) {
            this.startBackgroundChat(botId, onDone);
          } else if (!this.externallyDriven(botId) && !this.queue.some((ev) => ev.type === "user_chat_wake" && ev.bot === botId)) {
            this.queue.push({ at: this.time + 5, type: "user_chat_wake", bot: botId });
          }
        }
      });
    this.pendingChats.set(botId, p);
    return true;
  }

  async processUserChatNow(botId: string): Promise<void> {
    this.queue = this.queue.filter((ev) => !(ev.type === "user_chat_wake" && ev.bot === botId));
    const inflight = this.pendingChats.get(botId);
    if (inflight) {
      await inflight;
      return;
    }
    await this.chatFor(botId);
  }

  // ---------- thinkFor：唯一暂停游戏时间的地方 ----------

  async thinkFor(botId: string, ctx: AgentTurnContext = {}, wake?: Wakeup): Promise<void> {
    while (this.pendingChats.has(botId)) await this.pendingChats.get(botId);
    if (!this.hasPendingActions(botId)) this.residentSocial.start(botId);
    const socialWait = this.residentSocial.wait(botId);
    if (socialWait) await socialWait;
    const bot = this.bots.get(botId);
    if (!bot) return;
    if (bot.inConversation || bot.asleep) {
      this.discardPrefetch(botId);
      if (unreadUserMessages(this, botId).length > 0) this.scheduleChatWake(botId);
      return;
    }

    // ★ 天黑了就收工：超过 DAY_END 不再唤醒，直接推到次日
    if (this.timeInDay() >= DAY_END) {
      this.sendToSleep(bot);
      if (unreadUserMessages(this, botId).length > 0) this.scheduleChatWake(botId);
      return;
    }
    const external = this.externallyDriven(botId);
    if (!external) captureDayPrefix(bot, this);
    if (!external && !this.hasPendingActions(botId)) {
      if (this.townLife.socialIntents?.length) {
        this.townLife.socialIntents = this.townLife.socialIntents.filter(i => i.at >= this.dayStartAbs() - MINUTES_PER_DAY);
        for (const intent of this.townLife.socialIntents) intent.id ??= crypto.randomUUID();
      }
    }

    // ★ 这一轮的时间预算不能越过收工时间，
    //   否则会出现「22:00 收工了，动作还在 22:01 完成」的怪事
    const dayEndAbs = this.dayStartAbs() + DAY_END;
    let plan = this.decisionPlan(this.time, bot);
    let origin = { ...bot.position };
    let result: AgentResult | undefined;

    // ★★ 这里 await 的是模型思考：若后台方案 A 预规划已完成且未失效，则直接提交，不再冻结时钟。
    this.activePlans.set(botId, plan);
    this.thinkingOrigins.set(botId, { position: origin, asleep: bot.asleep });
    // 多人模式下顺手预热极近窗口（20 游戏分钟内）将要唤醒的队友，减少下午错峰连续停表
    if (this.bots.size > 1 && this.opts.lookaheadMinutes > 0 && this.opts.agent.prepare) {
      const nearLimit = this.time + 20;
      for (const candidate of this.lookaheadCandidates()) {
        if (candidate.bot.id !== botId && candidate.wake.at <= nearLimit && !this.activePlans.has(candidate.bot.id)) {
          this.startPrefetch(candidate.bot, candidate.wake);
        }
      }
    }
    try {
      const job = this.prefetches.get(botId);
      const driver = this.drivers.get(botId);
      if (driver) {
        const cancel = new AbortController();
        this.activeDrivers.set(botId, cancel);
        try {
          if (job && (job.driver !== driver || wake !== job.wake || ctx.interrupted)) this.discardPrefetch(botId);
          if (job?.driver === driver && wake === job.wake && !ctx.interrupted && !job.discarded)
            await job.response;
          const usable = job?.driver === driver && wake === job.wake && !ctx.interrupted &&
            !job.discarded && !job.actions.some(a => a.interrupted) &&
            !unreadUserMessages(this, botId).length && !this.townLife.socialInbox?.some(m => m.botId === botId) && !this.townLife.activityInbox?.some(m => m.botId === botId);
          const intent = usable && job.intent ? job.intent : !cancel.signal.aborted && !this.retired
            ? await driver(this, cancel.signal, false, ctx) : undefined;
          if (this.retired) return;
          result = intent && !cancel.signal.aborted && this.drivers.get(botId) === driver
            ? await intent(this, bot, plan) : { nextWakeIn: 10 };
        } finally {
          this.activeDrivers.delete(botId);
          this.discardPrefetch(botId);
          this.prefetches.delete(botId);
        }
      } else if (external) {
        const seat = this.liveSeat(botId);
        const turn = seat?.turn;
        if (seat) delete seat.turn;
        if (turn) this.assistantWakes.delete(botId);
        else if (bot.waitForAssistant && !seat && !this.hasPendingActions(botId) &&
            this.assistantWakes.get(botId)?.day !== this.day) {
          this.assistantWakes.set(botId, { day:this.day, claimed:false });
        }
        result = turn ? await turn(bot, plan) : { nextWakeIn: 10 };
      } else if (job) {
        if (!job.finished) await job.response;
        if (this.retired) return;
        this.prefetches.delete(botId);
        const jobValid = wake === job.wake && !ctx.interrupted && !job.discarded && !job.actions.some((a) => a.interrupted);
        if (jobValid && job.speculative && unreadUserMessages(this, botId).length === 0) {
          const spec = job.speculative;
          const projected = spec.snapshot.bots.get(botId)!;
          // 保留原 bot 引用与前端可能已修改的外观，避免外部持有引用失步。
          const liveAppearance = bot.appearance;
          const liveGender = bot.persona.gender;
          Object.assign(bot, projected);
          bot.appearance = liveAppearance;
          bot.persona.gender = liveGender;
          this.farm = spec.snapshot.farm;
          this.farmUpgrades = spec.snapshot.farmUpgrades;
          this.usedResourceNodes = spec.snapshot.usedResourceNodes;
          this.townLife = spec.snapshot.townLife;
          this.festivalParticipation = spec.snapshot.festivalParticipation;
          this.compendium = spec.snapshot.compendium;
          this.mailbox = spec.snapshot.mailbox;
          this.dailyCommissions = spec.snapshot.dailyCommissions;
          this.townProjects = spec.snapshot.townProjects;
          this.automation = spec.snapshot.automation;
          this.seenNpcForms = [...new Set([...this.seenNpcForms, ...spec.snapshot.seenNpcForms])];
          this.marnieDailyStock = spec.snapshot.marnieDailyStock;
          this.wendyDailyOrders = spec.snapshot.wendyDailyOrders;
          this.resourceTimeline = spec.snapshot.resourceTimeline;
          this.recentDialogues = spec.snapshot.recentDialogues;
          for (const [npcId, snapNpc] of spec.snapshot.npcs) {
            const liveNpc = this.npcs.get(npcId);
            if (liveNpc) {
              liveNpc.friendship = snapNpc.friendship;
              liveNpc.memoryCounters = snapNpc.memoryCounters;
              liveNpc.recentLines = snapNpc.recentLines;
            }
          }
          this.logs.push(...spec.snapshot.logs);
          for (const ev of spec.snapshot.events) {
            this.pushEvent({ type: ev.type, category: ev.category, baseScore: ev.baseScore, text: ev.text, ...(ev.bot ? { bot: ev.bot } : {}) });
          }
          if (spec.snapshot.userChats.length > spec.baseChatCount) {
            for (const msg of spec.snapshot.userChats.slice(spec.baseChatCount)) {
              this.userChats.push(msg);
              this.emitUserChat(msg);
            }
          }
          plan = spec.plan;
          origin = spec.origin;
          result = spec.result;
        } else if (jobValid && job.prepared !== undefined) {
          ctx = { ...ctx, prepared: job.prepared };
        }
      }

      if (result === undefined) {
        result = await this.opts.agent(bot, this, plan, ctx);
      }
    } finally {
      this.activePlans.delete(botId);
      this.thinkingOrigins.delete(botId);
    }

    commitResourcePlan(plan);
    // 排期每个动作的完成事件
    let position = origin;
    for (const act of plan.actions) {
      act.position = position;
      position = act.path?.at(-1) ?? position;
      this.schedule({ at: act.until, type: "action_done", bot: botId, action: act });
    }
    this.syncCurrentActions();
    this.beginExchange(bot);
    this.residentSocial.schedule(botId);

    // 设定下次唤醒：若本轮已排入上床休息或已入睡，则不再排当日唤醒，等次日 06:00
    const plannedSleep = bot.asleep || plan.actions.some((act) => act.type === "sleep" && !act.interrupted);
    bot.lastWakeAt = this.time;
    if (plannedSleep) {
      bot.nextWakeAt = this.dayStartAbs() + MINUTES_PER_DAY + DAY_START;
      this.cancelWakeups(botId);
    } else {
      const base = plan.elapsed > 0 ? plan.end : this.time;
      const interval = result.nextWakeIn;
      const desired = base + clamp(interval !== undefined && Number.isFinite(interval) ? interval : DEFAULT_WAKE_MINUTES, 1, 720);
      const leave = meetingDeparture(this, bot, this.time);
      const nextAbs = Math.min(desired, dayEndAbs, leave > this.time ? Math.max(base, leave) : Infinity);

      bot.nextWakeAt = nextAbs;
      this.cancelWakeups(botId);
      this.schedule({ at: nextAbs, type: "wakeup", bot: botId, ...(result.recovery ? { recovery: true } : {}) });
    }

    if (result.aside) {
      const aside = appendAside(this, bot, result.aside);
      if (aside) this.emitUserChat(aside);
    }
    if (typeof result.pocketNote === "string") {
      const note = Array.from(result.pocketNote.trim()).slice(0, 150).join("");
      if (note) bot.pocketNote = note;
      else delete bot.pocketNote;
    }
    if (result.summary && plan.actions.length) {
      const steps = [...new Set(plan.actions.map(a => a.desc?.split("，")[0]).filter(Boolean))];
      if (steps.length) {
        const intent = "计划：" + steps.slice(0, 3).join(" → ") + (steps.length > 3 ? "…" : "");
        this.log("narration", intent, bot.name);
        this.pushEvent({ type: "bot_summary", category: "daily", baseScore: 10, text: intent, bot: bot.name });
      }
    }
    if (unreadUserMessages(this, botId).length > 0) {
      this.scheduleChatWake(botId);
    }
  }

  /** 今天已经过了多少分钟（从 00:00 算） */
  private timeInDay(): number {
    return this.time % MINUTES_PER_DAY;
  }

  /** 今天 0 点的绝对时间 */
  private dayStartAbs(): number {
    return this.time - this.timeInDay();
  }

  /** 让 bot 睡下，明天 06:00 自动醒 */
  private sendToSleep(bot: Bot): void {
    const home = homePosition(bot);
    const returnedHome = bot.position.map !== home.map;
    bot.position = { ...home };
    bot.asleep = true;
    bot.currentAction = undefined;
    const wakeAt = this.dayStartAbs() + MINUTES_PER_DAY + DAY_START;
    bot.nextWakeAt = wakeAt;
    this.cancelWakeups(bot.id);
    this.log("narration", returnedHome ? `${bot.name} 看天黑了，赶回住处休息` : `${bot.name} 看天黑了，收工休息`, bot.name);
  }

  // ---------- 每日结算 ----------

  private runDailyTick(newDay: number): void {
    const prevSeason = this.season;
    this.day = newDay;
    this.usedResourceNodes.clear();
    this.season = seasonForDay(newDay, this.townProfile?.initialSeason);
    this.time = (newDay - 1) * MINUTES_PER_DAY + DAY_START;
    this.weather = this.townLife.forecast?.day===newDay ? this.townLife.forecast.weather :
      (this.opts.weatherRoller ?? rollDailyWeather)(this.season, newDay);
    delete this.townLife.forecast;
    this.log("narration", `今日天气：${WEATHER_LABEL[this.weather.type]}，${this.weather.temp}°C`);

    const cal = calendarSnapshot(newDay, this.time, this.townProfile?.initialSeason);
    const festToday = festivalForDay(newDay, this.townProfile?.initialSeason);
    if (festToday) {
      const text = `今日小镇节日：${festToday.name}（${festToday.theme}，${formatClock(festToday.from)}–${formatClock(festToday.to)} @ ${festToday.placeName}）`;
      this.log("narration", text);
      this.pushEvent({ type: "festival_today", category: "milestone", baseScore: 40, text });
    } else {
      const upcoming = upcomingFestival(newDay, 1, this.townProfile?.initialSeason);
      if (upcoming) {
        const text = `明日小镇节日预告：${upcoming.festival.name}（${formatClock(upcoming.festival.from)}–${formatClock(upcoming.festival.to)} @ ${upcoming.festival.placeName}）`;
        this.log("narration", text);
        this.pushEvent({ type: "festival_preview", category: "daily", baseScore: 25, text });
        const invite = FESTIVAL_INVITE_MAILS[upcoming.festival.season];
        if (invite && !(this.mailbox ?? []).some((m) => m.day === newDay && m.subject === invite.subject)) {
          enqueueMail(this, {
            day: newDay,
            fromId: "npc_11",
            fromName: "奥古斯",
            subject: invite.subject,
            body: invite.body,
          });
        }
      }
    }
    if (cal.weekendMarket.openToday) {
      this.log("narration", `周末广场集市今日 ${cal.weekendMarket.hours} 开放（农产/鱼获/料理收购价 +${cal.weekendMarket.sellBonusPct}%）`);
      if (weekdayForDay(newDay) === 6) {
        this.log("narration", WEEKEND_MARKET_DAWN_NOTICE);
      }
    }
    if (cal.closedShops.length > 0) {
      this.log("narration", `今日（${cal.weekdayLabel}）休业店铺：${cal.closedShops.map((c) => `${c.name}（${c.reason}）`).join("、")}`);
    }

    // 先结算换季与过期肥料（肥料持续 28 天，不随换季清空），再把昨天的浇水折算给仍在地里的作物（温室内跨季不枯萎）。
    const seasonChanged = this.season !== prevSeason;
    const greenhouseTier = this.townProjects?.farmGreenhouse?.tier ?? 0;
    let withered = 0;
    for (const plot of this.farm.plots) {
      if (plot.fertilizer && plot.fertilizer.expiresDay < newDay) {
        delete plot.fertilizer;
      }
      const crop = plot.crop;
      if (crop) {
        const def = crop.id === FODDER_GRASS_DEF.id
          ? { seasons: FODDER_GRASS_DEF.seasons, growDays: FODDER_GRASS_DEF.growDays }
          : cropById(crop.id);
        if (seasonChanged && plot.map !== "farm_greenhouse" && def && !def.seasons.includes(this.season)) {
          plot.crop = undefined;
          withered++;
        } else if (plot.wateredToday && crop.stage < 4) {
          crop.daysWatered += 1;
          if (def) {
            // 再生中的作物已经长成，不退回幼苗阶段；支持随时施催熟肥缩短生长天数；3 阶温室额外提速 25%。
            const baseEff = effectiveGrowDays(def.growDays, plot, newDay);
            const effDays = plot.map === "farm_greenhouse" && greenhouseTier >= 3
              ? Math.max(1, Math.round(baseEff * 0.75))
              : baseEff;
            const stage = Math.floor(crop.daysWatered * 4 / effDays);
            crop.stage = Math.min(4, Math.max(crop.stage, stage));
          }
        }
      }
      plot.wateredToday = false;
    }
    if (seasonChanged) {
      const banner = SEASON_DAY1_BANNERS[this.season];
      this.log("narration", banner);
      this.pushEvent({ type: "season_change", category: "milestone", baseScore: 30, text: banner });
    }
    if (withered) {
      const text = `换季进入${SEASON_LABEL[this.season]}季，有 ${withered} 格过季露天作物枯萎了`;
      this.log("narration", text);
      this.pushEvent({ type: "crop_withered", category: "daily", baseScore: 15, text });
    }

    if (this.weather.type === "rain") {
      this.waterRainFields();
      this.log("narration", "下雨了，农田自动浇透了水");
    }

    const sprinklerWatered = applySprinklersAtDawn(this);
    if (sprinklerWatered > 0) {
      this.log("narration", `农田洒水器清晨自动浇灌了 ${sprinklerWatered} 格作物`);
    }
    const readyMachines = (this.farm.machines ?? []).filter((m) => !m.line && m.job && m.job.readyDay <= newDay);
    if (readyMachines.length > 0) {
      this.log("narration", `有 ${readyMachines.length} 台加工机器已制好成品，可随时收取`);
    }
    const livestock = tickLivestockAtDawn(this);
    if (livestock.produced.length > 0) {
      this.log("narration", `清晨畜舍产出：${livestock.produced.join("、")}`);
      if (livestock.produced.some((p) => p.includes("特大鸡蛋") || p.includes("特大牛奶"))) {
        this.log("narration", RANCH_FEEDBACK.superFodder);
      }
    }
    const orchard = tickOrchardAtDawn(this);
    if (orchard.matured.length > 0) {
      this.log("narration", `农场果树已成林挂果：${orchard.matured.join("、")}`);
    }
    if (orchard.produced.length > 0) {
      this.log("narration", `清晨果园结果：${orchard.produced.join("、")}`);
    }
    const farmObs = tickFarmObstaclesAtDawn(this, (x, y) => isFarmTillable(this, x, y));
    if (farmObs.matured > 0) {
      this.log("narration", `农场有 ${farmObs.matured} 棵用材树长成大树，可挥斧砍伐收获木材与树种`);
    }
    if (farmObs.spawnedTrees > 0 || farmObs.spawnedRocks > 0) {
      const parts: string[] = [];
      if (farmObs.spawnedTrees > 0) parts.push(`${farmObs.spawnedTrees} 株野生树苗`);
      if (farmObs.spawnedRocks > 0) parts.push(`${farmObs.spawnedRocks} 块碎石`);
      this.log("narration", `农场空地上自然冒出了 ${parts.join("、")}`);
    }
    const traps = tickFishTrapsAtDawn(this);
    if (traps.seaCaught.length > 0) {
      this.log("narration", `海滩海洋鱼笼清晨捕到：${traps.seaCaught.join("、")}`);
    }
    if (traps.lakeCaught.length > 0) {
      this.log("narration", `湖区淡水鱼笼清晨捕到：${traps.lakeCaught.join("、")}`);
    }
    const aqua = tickAquacultureAtDawn(this);
    if (aqua.completedNow) {
      this.log("narration", "海滩浮排网箱与湖区淡水网箱已正式落成，芬恩开始日常养殖工作");
    }
    if (aqua.produced.length > 0) {
      this.log("narration", `清晨养殖网箱收鱼入箱：${aqua.produced.join("、")}`);
    }
    const greenhouse = tickFarmGreenhouseAtDawn(this);
    if (greenhouse.completedNow) {
      this.log("narration", "克莱儿与三工匠联合建造的反季农场温室正式落成（48 格恒温花床，语花同步开放全四季反季种子）");
    }
    if (greenhouse.autoWatered > 0) {
      this.log("narration", `反季农场温室恒温微雾系统清晨自动滴灌了 ${greenhouse.autoWatered} 格作物`);
    }
    const yelin = this.npcs.get("npc_16");
    if (
      yelin &&
      this.townProjects &&
      !this.townProjects.forestShortcutUnlocked &&
      !this.townProjects.forestShortcutMailSent &&
      [...this.bots.values()].some((b) => (yelin.friendship[b.id] ?? 0) >= 40)
    ) {
      this.townProjects.forestShortcutMailSent = true;
      enqueueMail(this, {
        day: newDay,
        fromId: FOREST_SHORTCUT_COPY.inviteMail.fromId,
        fromName: FOREST_SHORTCUT_COPY.inviteMail.fromName,
        subject: FOREST_SHORTCUT_COPY.inviteMail.subject,
        body: FOREST_SHORTCUT_COPY.inviteMail.body,
      });
    }
    runAutomationAtDawn(this);

    rollNpcGiftWeek(this.npcs, newDay);
    syncNpcAwayStates(this);
    syncProjectDiscoveries(this);
    if (isProjectCompleted(this, "rebuild_clock_plaza") && weekdayForDay(newDay) === 1) {
      for (const bot of this.bots.values()) boostFestivalFriendship(this, bot, 2);
      this.log("narration", "钟楼广场整修福利：每周一全镇居民好感度 +2");
    }
    for (const event of npcScheduleEvents(this)) this.schedule(event);
    this.settleShippingBin(newDay);
    const createdComms = refreshDailyCommissions(this, newDay);
    if (createdComms.length > 0) {
      this.log("narration", `今日新增邻里委托：${createdComms.map((c) => `${c.npcName}需要${c.itemName}×${c.count}`).join("、")}`);
    }
    const friendGifts = tickNpcFriendshipGiftsAtDawn(this);
    if (friendGifts.length > 0) {
      this.log("narration", `邻里好感回礼：${friendGifts.join("、")}`);
    }
    const unreadMail = unreadMailCount(this);
    if (unreadMail > 0) {
      this.log("narration", `农舍邮箱收到了 ${unreadMail} 封未读信件`);
    }

    const stove = this.farmUpgrades.includes("house_upgrade");
    for (const bot of this.bots.values()) {
      bot.energy = morningEnergy(bot.hunger, stove);
      bot.hp = Math.min(100, bot.hp + 20);

      bot.asleep = false;
      bot.currentAction = undefined;
      bot.todayLog = [];
      bot.todayLore = [];
      bot.encounteredToday = [];
      captureDayPrefix(bot, this);

      // ★ 新的一天，把每个 bot 都叫醒
      bot.lastWakeAt = this.time;
      this.cancelWakeups(bot.id);
      this.schedule({ at: this.time, type: "wakeup", bot: bot.id });
    }

    this.log("narration", `第 ${newDay} 天开始了`);

    // ★ 排入今天的收工时间（自成循环，不依赖队列是否为空）
    this.schedule({
      at: this.dayStartAbs() + DAY_END,
      type: "day_end",
      day: newDay,
    });
  }

  /** 06:00 统一结算前一日投递进出货箱的物品并入账 */
  private settleShippingBin(newDay: number): void {
    const pending = this.farm.storage;
    if (!pending.length) return;
    const fallbackBot = [...this.bots.values()][0];
    const items: ShippingReportItem[] = [];
    const byBot = new Map<string, { bot: Bot; amount: number; summary: string[] }>();
    let publicSubtotal = 0;
    const publicSummary: string[] = [];
    let total = 0;
    const pierBonus = isProjectCompleted(this, "rebuild_pier");

    for (const entry of pending) {
      const name = itemDisplayName(entry);
      const basePrice = itemSellPrice(entry);
      const unitPrice = pierBonus && isPierBonusItem(entry) ? Math.ceil(basePrice * 1.1) : basePrice;
      const subtotal = unitPrice * entry.count;
      total += subtotal;
      if (entry.ownerId === PUBLIC_TREASURY_OWNER) {
        publicSubtotal += subtotal;
        publicSummary.push(`${name}×${entry.count}（${subtotal}G）`);
        items.push({
          id: entry.id,
          name,
          kind: entry.kind,
          count: entry.count,
          unitPrice,
          subtotal,
          ownerId: PUBLIC_TREASURY_OWNER,
        });
        continue;
      }
      const owner = (entry.ownerId ? this.bots.get(entry.ownerId) : undefined) ?? fallbackBot;
      items.push({
        id: entry.id,
        name,
        kind: entry.kind,
        count: entry.count,
        unitPrice,
        subtotal,
        ...(owner ? { ownerId: owner.id } : {}),
      });
      if (owner) {
        owner.wallet += subtotal;
        const bucket = byBot.get(owner.id) ?? { bot: owner, amount: 0, summary: [] };
        bucket.amount += subtotal;
        bucket.summary.push(`${name}×${entry.count}（${subtotal}G）`);
        byBot.set(owner.id, bucket);
      }
    }

    if (publicSubtotal > 0) {
      creditPublicTreasury(this, publicSubtotal, `自动出货结算（${publicSummary.join("、")}）`);
    }

    this.farm.storage = [];
    this.farm.lastShippingReport = { day: newDay, total, items };

    const detailText = items.map((entry) => `${entry.name}×${entry.count}（${entry.subtotal}G）`).join("、");
    const publicNote = publicSubtotal > 0 ? `（其中公共账户入账 ${publicSubtotal} G）` : "";
    const logText = `出货箱结算到账 ${total} G${publicNote}：${detailText}`;
    this.log("narration", logText);
    this.pushEvent({ type: "shipping_settled", category: "daily", baseScore: 15, text: logText });
    for (const { bot, amount, summary } of byBot.values()) {
      remember(bot, this.time, `出货箱结算到账 ${amount} G（${summary.join("、")}）`, 7);
    }
  }

  /** 22:00 收工：所有人停下，排入明天的 daily_tick */
  private runDayEnd(): void {
    this.diaryPending = true;
    const nextWake = this.dayStartAbs() + MINUTES_PER_DAY + DAY_START;
    if (this.day + 1 <= this.opts.maxDay) {
      this.schedule({ at: nextWake, type: "daily_tick", day: this.day + 1 });
    }
  }

  private recordDayAction(botId: string, action: Action): void {
    const bot = this.bots.get(botId);
    if (!bot) return;
    const text = dayActionText(action);
    if (action.interrupted || (!action.interaction && !["fish", "forage", "mine"].includes(action.type))) {
      recordToday(bot, this.time, text);
    }
    if (!action.interrupted && action.desc && !["talk", "fish", "forage", "mine", "idle"].includes(action.type)) {
      this.pushEvent({ type: `day_action:${action.type}`, category: "daily", baseScore: 5, bot: bot.name, botId: bot.id, text });
    }
  }

  /** 和 22:00 同刻完成的动作也计入当天；不改变原有事件优先级。 */
  private async writeDiaries(): Promise<void> {
    for (const bot of this.bots.values()) {
      const home = homePosition(bot);
      if (!bot.asleep && bot.position.map !== home.map) {
        this.log("narration", LATE_NIGHT_SLEEP_LOG, bot.name);
      }
      bot.position = { ...home };
      bot.asleep = true;
      bot.currentAction = undefined;
      bot.nextWakeAt = this.dayStartAbs() + MINUTES_PER_DAY + DAY_START;
      this.cancelWakeups(bot.id);
    }
    this.log("narration", `天黑了，第 ${this.day} 天结束`);

    const week = periodForDay(this.day, DAYS_PER_WEEK);
    const month = periodForDay(this.day, DAYS_PER_SEASON);
    await Promise.all([...this.bots.values()].map(async (bot) => {
      consolidateNightlyNotes(this, bot);
      const resident = { id: bot.id, name: bot.name, feelings: bot.growth?.filter(m=>m.day===this.day && m.source!=="建档").slice(-3).map(m=>m.text) };
      if (bot.diary.at(-1)?.day !== this.day) {
        const draft = draftDiary(this, bot);
        let reflection: Record<string,unknown> | undefined;
        const text = bot.assistantDiary?.day === this.day ? bot.assistantDiary.text : await this.writeMemory("日记", bot, draft.text,
          this.opts.diaryWriter && (() => this.opts.diaryWriter!(draft, { ...resident, reflect: (args:Record<string,unknown>)=>{ reflection=args; } })));
        if (reflection) reflectSelf(bot,this.day,(this.day*1440)-1,reflection);
        const entry = { ...draft, text };
        delete bot.assistantDiary;
        bot.diary.push(entry);
        this.opts.onDiaryWritten?.(bot, entry);
      }
      if (this.day === week.toDay && !bot.weeklyChronicles?.some((entry) => entry.week === week.number)) {
        const diaries = bot.diary.filter((entry) => entry.day >= week.fromDay && entry.day <= week.toDay);
        const draft = draftWeek(week, this.season, diaries);
        const text = await this.writeMemory("周记", bot, draft.text,
          this.opts.weeklyWriter && (() => this.opts.weeklyWriter!(diaries, resident)));
        (bot.weeklyChronicles ??= []).push({ ...draft, text });
      }
      if (this.day === month.toDay && !bot.monthlyChronicles?.some((entry) => entry.month === month.number)) {
        const weeks = (bot.weeklyChronicles ?? []).filter((entry) => entry.fromDay >= month.fromDay && entry.toDay <= month.toDay);
        const draft = draftMonth(month, this.season, weeks);
        const text = await this.writeMemory("月记", bot, draft.text,
          this.opts.monthlyWriter && (() => this.opts.monthlyWriter!(weeks, resident)));
        (bot.monthlyChronicles ??= []).push({ ...draft, text });
      }
    }));
    this.diaryPending = false;
  }

  private async writeMemory(label: string, bot: Bot, draft: string, writer?: () => string | Promise<string>): Promise<string> {
    if (!writer || bot.waitForAssistant) return draft;
    try {
      const text = (await writer()).trim();
      if (text) return text;
      this.log("narration", `${label}改写为空，保留本地摘要`, bot.name);
    } catch (err) {
      this.log("narration", `${label}改写失败，保留本地摘要：${String(err).slice(0, 100)}`, bot.name);
    }
    return draft;
  }

  get settlingDay(): boolean {
    return this.diaryPending;
  }

  // ---------- 状态收尾 ----------

  /** 已提交的队列是动作的真相源；不展示仍在思考中的计划。 */
  private beginExchange(bot: Bot): void {
    const act = bot.currentAction;
    const data = act?.interaction;
    if (!act || act.startedAt !== this.time || !data ||
        (data.kind !== "resident-gift" && data.kind !== "resident-gold-gift") || data.settled) return;
    const record = captureImmediateResources(this, bot);
    finishResidentExchange(this, bot, act);
    record();
  }

  private syncCurrentActions(): void {
    for (const bot of this.bots.values()) bot.currentAction = undefined;
    for (const ev of this.queue) {
      if (ev.type !== "action_done") continue;
      const bot = this.bots.get(ev.bot);
      const a = ev.action;
      if (bot && !bot.currentAction && a.startedAt <= this.time && this.time < a.until) {
        bot.currentAction = a;
        this.prepareLiveDelve(bot, a);
      }
    }
  }

  // ---------- 记录 ----------

  log(type: "talk" | "action" | "narration", text: string, speaker?: string): void {
    this.logs.push({ at: this.time, type, ...(speaker ? { speaker } : {}), text });
  }

  pushEvent(partial: {
    type: string;
    category: GameEventCategory;
    baseScore: number;
    text: string;
    bot?: string;
    botId?: string;
    focus?: GameEvent["focus"];
    subjectId?: string;
    data?: Record<string, unknown>;
  }): void {
    let focus = partial.focus && structuredClone(partial.focus);
    if (!focus && partial.bot) {
      const matches = [...this.bots.values()].filter((bot) => bot.name === partial.bot);
      if (matches.length === 1) {
        const bot = matches[0]!;
        focus = { position: residentPosition(this, bot), label: bot.name, botId: bot.id };
      }
    }
    const stored: GameEvent = {
      ...partial,
      seq: this.eventSeq++,
      at: this.time,
      realAt: Date.now(),
      ...(focus ? { focus } : {}),
    };
    this.events.push(stored);
    if (
      this.bots.size > 1 &&
      (stored.category === "milestone" || stored.type === "mine_faint" || stored.type === "shared_activity_completed")
    ) {
      const actor = stored.botId
        ? this.bots.get(stored.botId)
        : stored.bot
          ? [...this.bots.values()].find((b) => b.name === stored.bot)
          : undefined;
      if (actor) {
        recordTeammateBroadcast(this, actor, stored.text, stored.at);
      }
    }
    this.opts.onGameEvent?.(stored);
  }

  snapshot(bot: Bot): NowSnapshot {
    return {
      time: this.time,
      energy: Math.round(bot.energy),
      hunger: Math.round(bot.hunger),
      hp: Math.round(bot.hp),
      wallet: bot.wallet,
    };
  }

  /** 当前活跃的计划（兼容外部判断是否有居民在思考） */
  get plan(): ActionPlan | null {
    return this.activePlans.values().next().value ?? null;
  }

  /** 按居民获取当前活跃计划（支持多居民并发思考） */
  planFor(botId: string): ActionPlan | null {
    return this.activePlans.get(botId) ?? null;
  }

  /** 判断指定计划是否处于未提交的思考阶段 */
  isPlanActive(plan: ActionPlan): boolean {
    for (const active of this.activePlans.values()) {
      if (active === plan) return true;
    }
    return false;
  }

  viewOrigin(bot: Bot): { position: Position; asleep: boolean } {
    return this.thinkingOrigins.get(bot.id) ?? bot;
  }

  /** 推进世界时间到某个点（用于 go 之类的连续动作占位） */
  clockLabel(): string {
    return formatTime(this.time);
  }
}

function dayActionText(action: Action): string {
  const desc = action.desc ?? action.type;
  if (action.interrupted) return `${desc}（中断）`;
  const gained = action.type === "harvest" && action.args?.gained;
  const yieldText = gained && typeof gained === "object"
    ? Object.entries(gained).map(([name, count]) => `${name}×${count}`).join("、") : "";
  return yieldText ? `${desc}，收成 ${yieldText}` : desc;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

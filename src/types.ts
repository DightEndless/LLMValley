// ============================================================
// 全局类型定义 —— 对齐 spec/01-state.md
// 改任何字段前先改 spec，再改这里。
// ============================================================

import type { StoredAppearance } from "./character/appearance.ts";

// ---------- 时间 ----------
// 游戏时间单位：从第 1 天 00:00 起算的「游戏分钟」
// 第 1 天 06:00 = 360
export const MINUTES_PER_DAY = 1440;
export const DAY_START = 360; // 每天 06:00
export const DEFAULT_WAKE_MINUTES = 60;

export type Season = "spring" | "summer" | "autumn" | "winter";
export type WeatherType = "sunny" | "cloudy" | "rain" | "storm" | "snow";

export interface Weather {
  type: WeatherType;
  temp: number; // 摄氏度
}

// ---------- 位置 ----------
export type InteriorMapId = "house" | "in_shop_general" | "in_shop_general_home"
  | "in_shop_tavern" | "in_shop_tavern_home" | "in_shop_flower" | "in_shop_flower_home"
  | "in_shop_flower_greenhouse" | "in_shop_clinic" | "in_shop_blacksmith" | "in_watermill" | "in_shop_carpenter"
  | "in_library" | "in_library_home" | "in_town_hall" | "in_town_hall_home" | "in_house_west_1" | "in_house_west_2"
  | "in_house_east_1" | "in_house_east_2" | "in_coast_light" | "in_beach_hut" | "in_forest_cabin";
export type MapId = "farm" | "north_annex" | "town" | "beach" | "lake" | "forest" | "mountain" | "river" | "mine" | InteriorMapId;

export interface Position {
  map: MapId;
  x: number;
  y: number;
}

// ---------- 行动 ----------
export type ActionType =
  | "till"
  | "plant"
  | "water"
  | "harvest"
  | "fish"
  | "forage"
  | "mine"
  | "craft"
  | "livestock"
  | "store"
  | "take"
  | "ship"
  | "go"
  | "talk"
  | "landmark"
  | "shop"
  | "eat"
  | "sleep"
  | "idle"
  | "leisure";

export interface Action {
  completionAside?: string;
  afterSocial?: Record<string, unknown>[];
  greeting?: { npcId: string; line: string; map: MapId };
  type: ActionType;
  position?: Position;
  path?: Position[];
  target?: string;
  /** 效果参数，按 type 解释（area/seed/place/item/count/level…） */
  args?: Record<string, unknown>;
  interaction?: TownInteraction;
  startedAt: number;
  until: number; // 完成时间（游戏分钟）
  energyCost: number;
  interrupted?: boolean;
  /** 已完成比例 0-1（被打断时 < 1） */
  progress?: number;
  /** 给观众看的描述 */
  desc?: string;
  resourceChanges?: ResourceChange[];
}

export type ResourceStat = "wallet" | "energy" | "hunger" | "hp";

export interface ResourceChange {
  order: number;
  botId: string;
  startedAt: number;
  effectiveAt: number;
  committed: boolean;
  values?: Partial<Record<ResourceStat, {
    before: number;
    after: number;
    smooth: boolean;
    operation: "delta" | "set";
  }>>;
  bag?: Item[];
  plots?: Array<{ id: string; before: Plot | null; after: Plot | null }>;
  chest?: Item[];
  storage?: Item[];
}

// ---------- 物品 ----------
export type ItemKind = "seed" | "crop" | "fish" | "food" | "tool" | "equipment" | "mineral" | "forage" | "bait" | "material";

export interface Item {
  id: string;
  name: string;
  count: number;
  kind: ItemKind;
  /** 星级品质（0/未设 = 无星；1–5 = 1星–5星） */
  quality?: number;
  /** 动态加工品的 0 星基础单价（按投入原料售价计算，未设时回退物品目录价） */
  unitPrice?: number;
  /** 出货箱投递时记录归属，次日 06:00 结算入账给对应居民 */
  ownerId?: string;
  /** 不可出售标记（如玛茜每日限购/特价蛋奶，仅限自用/送礼/烹饪） */
  nonSellable?: boolean;
}

// ---------- 记忆 ----------
export interface Memory {
  at: number;
  text: string;
  importance: number; // 1-10
  embedding?: number[];
}

export interface BotNote {
  title: string;
  keywords: string[];
  summary: string;
  content: string;
  updatedDay: number;
}

export interface ActivatedLoreEntry {
  at: number;
  key: string;
  title: string;
  content: string;
}

// ---------- 人格 ----------
export interface Persona {
  name: string;
  userBond?: string;
  background: string; // 来历，最重要
  traits: string[];
  speechStyle: string;
  likes: string[];
  dislikes: string[];
  /**
   * 性别标签：male / female / machine
   * ★ 纯标签，不影响外观。「machine」是给吉祥物用的（鲸鱼/螃蟹）。
   */
  gender?: "male" | "female" | "machine";
}

// ---------- Bot ----------
export interface ToolLevels {
  axe?: number;
  wateringCan: number;
  hoe: number;
  pickaxe: number;
  fishingRod: number;
}

export interface GearState {
  weaponLevel: number;
  armorLevel: number;
}

export interface CombatBuff {
  day: number;
  source: string;
  atk: number;
  def: number;
  agi: number;
  res: number;
}

export interface DailyBuff {
  day: number;
  source: string;
  slot: "food" | "drink" | "medicine";
  quality?: number;
  atk?: number;
  def?: number;
  agi?: number;
  res?: number;
  healOnWin?: number;
  mineShield?: number;
  farmEnergySave?: number;
  forageEnergySave?: number;
  allEnergySave?: number;
  moveSpeedPct?: number;
  fishingBiteBonus?: number;
  rareFishBonus?: number;
  harvestStarBonus?: number;
  socialFriendshipBonus?: number;
}

export interface StovePantry {
  salt: number;
  sugar: number;
  vinegar: number;
  /** 食用油/自产压榨油按星级分槽（"0".."5"） */
  oil: Record<string, number>;
  /** 酱/自产菜酱按星级分槽（"0".."5"） */
  soy_sauce: Record<string, number>;
}

export interface MineMonsterEncounter {
  roundLog?: string[];
  id: string;
  name: string;
  isBoss: boolean;
  hp: number;
  atk: number;
  def: number;
  agi: number;
  damageType: "physical" | "elemental";
  skillName: string;
  rounds: number;
  hpLost: number;
  won: boolean;
  skillsTriggered: string[];
  drop?: string;
}

export interface MinePlaybackStep {
  kind: "enter" | "mine" | "combat" | "boss" | "loot" | "faint" | "exit";
  label: string;
  detail?: string;
  hpDelta?: number;
  /** 结伴探险时每位队员在该步骤的血量变化（botId -> delta） */
  memberHpDeltas?: Record<string, number>;
  /** 结伴探险时在该步骤倒下的队员 ID */
  downedIds?: string[];
}

export interface PartyExpeditionMemberReport {
  weapon?: MineWeapon;
  botId: string;
  name: string;
  hpBefore: number;
  hpAfter: number;
  totalHpLost: number;
  victory: boolean;
  fainted?: boolean;
  revivedByElixir?: boolean;
  revivedByTeammate?: boolean;
  gained: string[];
  appearance?: Record<string, unknown>;
}

export type MineWeapon = "长剑"|"双刃"|"战锤"|"长枪";
export interface MineCombatReport {
  route?: {travel?:import("./core/expedition-map.ts").TravelRecord;gallery?:import("./core/copper-track.ts").GalleryRecord;time:number;day:number;site:string;name:string;action:string;detail:string;hp:number;remaining:number;capacity:number;zone?:'blue'|'vent';stage:0|1|2;enemy?:string;won:boolean;arrival:number;before:number}[];
  hazard?:"surge"|"steam";
  weapon?: MineWeapon;
  day: number;
  time: number;
  floor: number;
  floorName: string;
  leviathan?: boolean;
  thermal?: {site:"vent"|"tide"|"gold"|"steam"|"chimney"|"eel"|"bath"|"ridge"|"arch"|"shelf"|"reef"|"shrimp"|"snail"|"flute"|"drift"|"pearl";rush?:boolean;ore?:number;cleared?:boolean};
  lake?: {site:"ice"|"geode"|"falls"|"crab"|"mirror"|"ledge"|"shoal"|"quay"|"silk"|"bell"|"moth"|"raft"|"reed"|"shell"; ore?:number; cleared?:boolean};
  shallowScene?: {kind:"camp";stage:0|1|2} | {kind:"copper"|"west";remaining:number;capacity:number} | {kind:"nest";cleared:boolean};
  passage?: {site:"station"|"fork"|"bend"|"pool"|"moss"|"wind"|"cart"|"post"|"blue"|"pump"|"wheel"; drained:boolean; lowered:boolean};
  ford?: {stage:number; crossing?: "east"|"west"; chalk:string};
  zone: string;
  /** 结伴探险共享标识（单人探险省略） */
  expeditionId?: string;
  /** 探险地点类型（mine 或 world_tree） */
  site?: "mine" | "world_tree";
  /** 结伴探险全队成员结果与外观快照（单人探险省略） */
  partyMembers?: PartyExpeditionMemberReport[];
  victory: boolean;
  hpBefore: number;
  hpAfter: number;
  totalHpLost: number;
  encounters: MineMonsterEncounter[];
  gained: string[];
  summary: string;
  playback: MinePlaybackStep[];
}

export type ResearchDomain = "nature" | "adventure" | "farming_ranch" | "fishing" | "mining" | "engineering";

export type ResearchSpecId =
  | "crop_artisan"
  | "ranch_artisan"
  | "deep_angler"
  | "trap_master"
  | "ore_prospector"
  | "delve_warden" | "food_engineer" | "automation_engineer"
  | "gatherer" | "observer" | "slayer" | "explorer";

export interface ResearchProgress {
  xp: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  spec?: ResearchSpecId;
  mastery?: string;
}

export type BotResearchState = Record<ResearchDomain, ResearchProgress>;

export type ResidentRelationshipLabel = "stranger" | "neighbor" | "friend" | "family" | "business_partner" | "rival" | "lover" | "custom";

export interface ResidentRelationshipPreset {
  withId: string;
  label: ResidentRelationshipLabel;
  customLabel?: string;
  allowRomance?: boolean;
  impression?: string;
  peerImpression?: string;
  sharedHistory?: string;
}

export interface ResidentRelationship {
  label: ResidentRelationshipLabel;
  customLabel?: string;
  allowRomance: boolean;
  initialImpression: string;
  impressionAt?: number;
  impression: string;
  evidenceIds: string[];
  experiences: Array<{ factId: string; at: number; observation: string; importance: number }>;
  daily?: { day: number; dialogueGain: number; actionGain: number };
}

export interface RelationshipFact {
  id: string;
  at: number;
  kind: "preset" | "dialogue" | "gift" | "arrival" | "activity";
  participants: string[];
  actorId?: string;
  text: string;
  importance: number;
}

export interface Bot {
  outings?: {day:number; counts:Record<string,number>; recent:string[]};
  wildlife?:{day:number;at:number;kind:"dragon"|"orca"|"clawd"|"crab";x:number;y:number};
  tailoring?: import("./core/tailoring.ts").Order[];
  garments?: Record<string,import("../client/modules/character/pattern.ts").Garment>;
  id: string;
  name: string;
  persona: Persona;

  /**
   * 外观配置（由前端定义结构，后端只负责存）。
   * 见 src/character/appearance.ts
   */
  appearance: StoredAppearance;
  allowAutonomousOutfit?: boolean;
  /** 居民独立绑定的模型配置预设 ID（留空则跟随默认主模型；随存档保存） */
  modelPresetId?: string;
  /** 外部助手断开后等待重连；默认恢复原有驱动。 */
  waitForAssistant?: boolean;
  assistantDriver?: "agy" | "codex";
  assistantModel?: string;
  driverBinding?: string;
  assistantDiary?: {day:number; text:string};
  pocketNote?: string;
  lastTvNoticeDay?: number;
  personalGoal?: { title: string; next: string; startedDay: number; updatedDay: number };
  growth?: import("./core/growth.ts").Moment[];

  position: Position;
  housing?: Housing;
  tools?: ToolLevels;
  gear?: GearState;
  combatBuff?: CombatBuff;
  foodBuff?: DailyBuff;
  drinkBuff?: DailyBuff;
  medicineBuff?: DailyBuff;
  neighborRewards?: number[];
  neighborAdvice?: { day: number; count: number };
  neighborLessons?: { key: string; source: string; day: number; followed?: boolean }[];
  learnedRecipes?: string[];
  /** 已解锁的衣柜服饰键列表（如 "top:plaid_shirt"）；初始穿搭自动解锁 */
  unlockedWardrobe?: string[];
  /** 锄头开垦每日翻土副产触发计数（防重复开垦填平刷取） */
  hoeByproductDaily?: { day: number; count: number };
  lastMineReport?: MineCombatReport;
  dreamRoute?:MineCombatReport["route"];
  research?: BotResearchState;
  /** 已成功探索并通过的最高矿洞层数（0 表示尚未下井） */
  maxMineFloor?: number;
  /** 已安全通过的世界树中空塔最高层数（0 表示尚未攀登） */
  maxTreeFloor?: number;

  energy: number; // 0-100 体力
  hunger: number; // 0-100 饱腹
  hp: number; // 0-100 血量

  wallet: number;
  bag: Item[];
  /** 背包容量上限（默认 12，购买扩容后为 24） */
  bagCapacity?: number;
  materialPouch?: boolean;

  currentAction?: Action;
  currentPlan?: string;
  lastWakeAt: number;
  encounteredToday?: string[];
  lastEncounterAt?: number;
  nextWakeAt: number;
  inConversation: boolean;

  memory: Memory[];
  diary: DiaryEntry[];
  weeklyChronicles?: WeeklyChronicle[];
  monthlyChronicles?: MonthlyChronicle[];
  todayLog?: string[];
  notes?: BotNote[];
  todayLore?: ActivatedLoreEntry[];
  dayFrozenPrefix?: { day: number; text: string };
  commitments: Commitment[];
  relationships: Map<string, number>;
  residentRelationships?: Record<string, ResidentRelationship>;
  knowledge: Set<string>;

  /** 本日睡眠状态 */
  asleep: boolean;
}

export interface DiaryEntry {
  day: number;
  season: string;
  text: string;
  /** 完整经过独立于日记摘要保存，HUD 仍展示摘要。 */
  events?: readonly string[];
}

export interface WeeklyChronicle { week: number; season: string; fromDay: number; toDay: number; text: string }
export interface MonthlyChronicle { month: number; season: string; fromDay: number; toDay: number; text: string }

export interface Commitment {
  playerRequest?: string;
  id: string;
  withId: string;
  withName: string;
  text: string;
  dueDay: number;
  done: boolean;
  createdDay: number;
}

export interface CommitmentDraft { text: string; dueDay: number; createdDay: number; playerRequest?: string }

export type Housing = { kind: "shared"; slot: number } | { kind: "cottage"; buildingId: string };

export interface DialogueTurn {
  /** Resolved at delivery. Old turns without this flag use face-to-face playback. */
  remote?: boolean;
  at: number;
  speakerId: string;
  text: string;
  tone: "friendly" | "neutral" | "tense";
  map: MapId;
}

export interface DialogueThread {
  id: string;
  participants: string[];
  turns: DialogueTurn[];
  autoReplies?: number;
  cooldownUntil?: number;
  closedAt?: number;
}

export interface ResidentSocialMessage {
  botId: string;
  threadId: string;
  heardTurns: number[];
  at: number;
}

export interface ResidentSocialIntent {
  id?: string;
  botId: string;
  threadId: string;
  text: string;
  at: number;
}

export interface NoticeRequirement { item: string; itemId: string; itemKind: ItemKind; need: number; have: number }

export interface TownNotice {
  id: string;
  authorId: string;
  text: string;
  createdAt: number;
  joinedBy: string[];
  requirement?: NoticeRequirement;
  requirements?: NoticeRequirement[];
  completedAt?: number;
}

export type SharedActivityStatus = "proposed" | "accepted" | "declined" | "scheduled" | "active" | "completed" | "cancelled" | "missed" | "expired";
export type SharedActivityCloseReason = "declined" | "unconfirmed" | "unscheduled" | "missed" | "cancelled";
export interface SharedActivityNotice { botId: string; activityId: string; revision: number; kind: "invite" | "ready_to_schedule"; at: number; }

export interface PartyExpeditionRun {
  runId: string;
  activityId: string;
  site: "mine" | "world_tree";
  floor: number;
  memberIds: string[];
  departedAt: number;
  settled: boolean;
}

export interface SharedActivity {
  watchTogether?: boolean;
  fieldWork?: {
    label: string;
    plotIds: string[];
    task: "water" | "plant" | "harvest";
    contributions: Record<string, number>;
  };
  togetherAt?: number;
  outcomeSummary?: string;
  autoSchedule?: boolean;
  id: string;
  revision: number;
  title: string;
  kind: "labor" | "handoff" | "gathering" | "meal" | "fishing" | "care" | "expedition";
  proposerId: string;
  participants: string[];
  responses: Record<string, { status: "pending" | "accepted" | "declined"; at?: number; reason?: string }>;
  status: SharedActivityStatus;
  closeReason?: SharedActivityCloseReason;
  position: Position;
  startsAt: number;
  endsAt: number;
  arrivedAt: Record<string, number>;
  gatherSince?: number;
  leisureSpans?: Array<{botId:string; start:number; end:number; activity:string; position:Position;
    walk?:{from:number; until:number; path:Position[]}}>;
  sharedMealAt?: number;
  fishingSpans?: { botId: string; start: number; end: number }[];
  chestBatches?: Array<{ key: string; fromId: string; toId: string; item: Item; remaining: number; takeObjectiveIndex?: number }>;
  observed?: string[];
  outcomeDetails?: Array<{ botId: string; at: number; action: string; summary: string }>;
  expedition?: {
    site: "mine" | "world_tree";
    floor: number;
    runId?: string;
    departedIds?: string[];
    settled?: boolean;
  };
  objectives: Array<{
    botId: string;
    action: "buy" | "water" | "harvest" | "plant" | "forage" | "craft" | "eat" | "fish" | "delve" | "give" | "receive" | "store" | "take" | "meet";
    item?: string;
    target?: string;
    withId?: string;
    count: number;
    done: number;
    evidence: Array<{ key: string; at: number; count: number }>;
  }>;
  history: Array<{ at: number; byId?: string; status: SharedActivityStatus; reason?: string; startsAt?: number; endsAt?: number }>;
}

export interface ResidentGift {
  id: string;
  at: number;
  fromId: string;
  toId: string;
  items: Item[];
  gold?: number;
}

export interface TownLife {
  shallow?: import("./core/shallow.ts").Shallow;
  forecast?: {day:number; weather:Weather};
  threads: DialogueThread[];
  notices: TownNotice[];
  completedNotices: number;
  socialInbox?: ResidentSocialMessage[];
  activityInbox?: SharedActivityNotice[];
  socialIntents?: ResidentSocialIntent[];
  jointPlans?: import("./core/joint-plans.ts").JointPlan[];
  sharedActivities?: SharedActivity[];
  partyExpeditions?: Record<string, PartyExpeditionRun>;
  walletLedger?: Array<{ at: number; day: number; botId: string; delta: number; reason: string; internal?: boolean }>;
  residentGifts?: ResidentGift[];
  goldReceipts?: Array<{ id: string; at: number; fromId: string; toId: string; amount: number;
    note: string; method: "remote" | "hand"; activityId?:string; revision?:number; error?: string }>;
  relationshipFacts?: RelationshipFact[];
  teammateFeed?: Array<{ at: number; day: number; botId: string; botName: string; text: string }>;
}

export interface FestivalParticipation {
  attended: string[];
  contributed: string[];
}

export type CompendiumCategory = "crops" | "livestock" | "fish" | "forage_mine" | "artisan_cooking";

export interface CompendiumState {
  discovered: string[];
  milestonesClaimed: string[];
}

export interface MailItem {
  recipeId?: string;
  saltPortions?: number;
  recipient?: string;
  designId?: string;
  id: string;
  day: number;
  fromId: string;
  fromName: string;
  subject: string;
  body: string;
  gold?: number;
  items?: Item[];
  read: boolean;
  claimed: boolean;
}

export type TownProjectId = "rebuild_lighthouse" | "rebuild_pier" | "rebuild_clock_plaza" | "rebuild_library";

export interface AquaculturePen {
  id: string;
  water: "sea" | "lake";
  lockedFishId?: string;
  lockedFishName?: string;
  baseStar: number;
  progress: number;
  fedToday?: boolean;
  fedStarFloor?: number;
  fedYieldBonus?: number;
  fedRoeEligible?: boolean;
}

export interface FinnAquacultureState {
  tier: 0 | 1 | 2 | 3;
  buildingUntilDay?: number;
  inviteMailSent?: boolean;
  /** 实际出资开工的赞助居民 ID（用于落成时归属 NPC 好感、记忆与事件署名；旧档缺失时使用中性记录） */
  sponsorBotId?: string;
  seaPens: AquaculturePen[];
  lakePens: AquaculturePen[];
  seaCrate: Item[];
  lakeCrate: Item[];
}

export interface TownProjectProgress {
  contributed: Record<string, number>;
  /** 各居民累计提交的材料明细：botId -> itemId -> count（旧档缺失时不补猜） */
  contributedBy?: Record<string, Record<string, number>>;
  /** 该工程专项累计已筹工程款（独立于农场公共维护账户） */
  goldContributed?: number;
  /** 各居民累计向该工程投入的工程款：botId -> amount */
  goldBy?: Record<string, number>;
  completedDay?: number;
}

export interface WorldTreeState {
  dream?: import("./core/tree-dream.ts").DreamDay;
  dreamLogs?: Record<string, Array<{ day: number; text: string }>>;
  dreamLetters?: Record<string,{day:number; delivered:boolean}>;
  dreamJournals?: Record<string, Array<{ day: number; text: string; companions: string[]; position?:string; blessings?:string[]; relics?:string[]; drinks?:string[]; result?:string; bookmarked?:boolean }>>;
  dreamFacts?: Record<string, string[]>;
  dreamFauna?: import("./core/mine-fauna.ts").Journal;
  dreamSeed?: number;
  meteor?: {day:number;time:number};
  canopyVictory?: { firstDay:number; lastDay:number; clears:number; souvenir?:"云海樱"|"浮空庭灯" };
  planted: boolean;
  stage: number;
  /** 7 阶后由居民自选培育养分形成的折价抵扣余额 */
  nutrientCredit?: number;
  plantedDay?: number;
  totalNurtures: number;
}

export interface FarmGreenhouseState {
  tier: 0 | 1 | 2 | 3;
  buildingUntilDay?: number;
  inviteMailSent?: boolean;
  /** 实际出资开工的赞助居民 ID（用于落成时归属 NPC 好感、记忆与事件署名；旧档缺失时使用中性记录） */
  sponsorBotId?: string;
}

export interface TownProjectsState {
  springDay?: number;
  heritage?: Record<string,import("./core/heritage.ts").HeritageRecord>;
  trapCarry?: {sea:number;lake:number};
  projects: Record<TownProjectId, TownProjectProgress>;
  discoveredProjects?: TownProjectId[];
  seaTrapLevel: number;
  seaTrapCatch: Item[];
  freshwaterBlueprintDone: boolean;
  lakeBeaconDone: boolean;
  lakeTrapLevel: number;
  lakeTrapCatch: Item[];
  hakePurchasedKeys: string[];
  farmAnnexLevel: number;
  annexNoticeSent?: boolean;
  bayTownTrophyAwarded?: boolean;
  bayTownTrophyDisplayed?: boolean;
  honoraryLibraryCard?: boolean;
  /** 叶琳好感 ≥ 40 并带 12 木材修缮路标后解锁：农场东北角直通森林入口 */
  forestShortcutUnlocked?: boolean;
  /** 是否已投递叶琳「林间近道」清晨解锁来信 */
  forestShortcutMailSent?: boolean;
  lastCompletedProjectId?: TownProjectId;
  libraryAppraisals?: string[];
  finnAquaculture?: FinnAquacultureState;
  strangeSeedIssued?: boolean;
  worldTree?: WorldTreeState;
  farmGreenhouse?: FarmGreenhouseState;
}

export interface AutomationDailyReport {
  day: number;
  ran: boolean;
  upkeepPaid: number;
  pausedReason?: string;
  collected: string[];
  processed: string[];
  shipped: string[];
  managedSlotsUsed: number;
  managedSlotsMax: number;
  bottlenecks: string[];
}

export interface AutomationState {
  siloBuilt: boolean;
  siloTier: number;
  inputBin: Item[];
  outputBin: Item[];
  collectors: string[];
  hubLevel: number;
  outputMode: "output_bin" | "shipping_bin";
  minQualityForDirectShip?: number;
  paused?: boolean;
  lastReport?: AutomationDailyReport;
}

export interface DailyCommission {
  id: string;
  npcId: string;
  npcName: string;
  itemId: string;
  itemName: string;
  itemKind: ItemKind;
  count: number;
  rewardGold: number;
  rewardFriendship: number;
  createdDay: number;
  expiresDay: number;
  completedBy?: string;
  completedAt?: number;
  deliveryMode?: "in_person" | "mail";
  note?: string;
}

export type TownInteraction =
  | { kind: "resident-gift"; id: string; recipientId: string; items: Item[]; settled?: boolean; delivered?: boolean }
  | { kind: "resident-gold-gift"; id: string; recipientId: string; amount: number; settled?: boolean; delivered?: boolean; activityId?: string; revision?: number }
  | { kind: "farm-treasury-donate"; id: string; amount: number; settled?: boolean }
  | { kind: "resident-seek"; residentId: string; activityId?: string; revision?: number; waiting?: boolean; foundAt?: number }
  | { kind: "talk"; threadId: string; recipients: string[]; text: string; tone: DialogueTurn["tone"]; replyAt?: number; commitment?: CommitmentDraft }
  | { kind: "npc-exchange"; npcId: string; botText?: string; line?: string; hintText?: string; diary: string; commitment?: CommitmentDraft; casual?: boolean }
  | { kind: "reply-user"; text: string; completedId?: string }
  | { kind: "board-read" }
  | { kind: "board-post"; text: string; requirement?: TownNotice["requirement"] }
  | { kind: "board-join" | "board-complete"; noticeId: string }
  | { kind: "board-contribute"; noticeId: string; count: number; itemId?: string }
  | { kind: "town-project-contribute"; id: string; projectId: TownProjectId; payment?: "wallet" | "treasury"; itemId?: string; itemName?: string; count?: number; items?: Item[]; goldPaid?: number; settled?: boolean }
  | import("./core/heritage.ts").HeritageOrder
  | { kind: "library-read"; bookId?: string }
  | { kind: "tavern-gather"; met?: string[] };

// ---------- 农场 ----------
export type AreaId = "north_field" | "east_field" | "south_field";
export type PlotArea = AreaId | "free" | "greenhouse";

export type CropStage = 0 | 1 | 2 | 3 | 4;

export interface PlotCrop {
  id: string;
  plantedAt: number;
  stage: number; // 0-4
  daysWatered: number;
}

export type FertilizerKind =
  | "fert_quality_basic"
  | "fert_quality_high"
  | "fert_speed_basic"
  | "fert_speed_high";

export interface PlotFertilizer {
  kind: FertilizerKind;
  /** 到期游戏日（不含当日即 <= expiresDay 有效，持续 28 天不随换季清空） */
  expiresDay: number;
}

export interface Plot {
  id: string;
  map?: "farm" | "north_annex" | "farm_greenhouse";
  area: PlotArea;
  x: number;
  y: number;
  tilled: boolean;
  wateredToday: boolean;
  crop?: PlotCrop;
  fertilizer?: PlotFertilizer;
}

export interface Building {
  id: string;
  type: "house" | "shop" | "barn" | "well";
  map: MapId;
  x: number;
  y: number;
}

export interface ShippingReportItem {
  id: string;
  name: string;
  kind: ItemKind;
  count: number;
  unitPrice: number;
  subtotal: number;
  ownerId?: string;
}

export interface ShippingReport {
  /** 完成结算并入账的游戏日（06:00） */
  day: number;
  total: number;
  items: ShippingReportItem[];
}

export type MachineKind = "furnace" | "preserves_jar" | "drying_rack" | "simmering_kettle" | "mayo_maker" | "cheese_press" | "loom" | "auto_cooker" | "stone_mill";
export type MachineLocation = "house" | "workshop";
export type AnimalKind = "chicken" | "goose" | "sheep" | "cow";
export type AnimalHousingKind = "coop" | "barn";

export interface FarmAnimal {
  growthCredit?: number;
  id: string;
  kind: AnimalKind;
  name: string;
  housing: AnimalHousingKind;
  /** 所属畜舍建筑 ID（多座鸡舍/牛棚时区分归属） */
  buildingId?: string;
  ageDays: number;
  /** 动态健康值（初始 100，高星牧草可超频至 160；>=110 起产出提升品质，>=120 产特大蛋奶） */
  health?: number;
  fedToday: boolean;
  pettedToday: boolean;
  /** 本日所喂牧草的星级（0/未设 = 0 星，1–5 = 1–5 星，次日清晨产出时加算） */
  fedHayQuality?: number;
  readyProduce?: Item;
}

export type TreeFertilizerKind = "tree_fert_basic" | "tree_fert_high";

export interface FruitTree {
  id: string;
  kind: string;
  name: string;
  x: number;
  y: number;
  plantedDay: number;
  growthDays: number;
  mature: boolean;
  ageProgress: number;
  fertilizer?: TreeFertilizerKind;
  readyFruit: number;
  offSeasonTick: number;
}

export interface ProductionLine {
  owner: string;
  input: string;
  to: string; // 下游机器 ID、output_bin 或 shipping_bin
  wait?: string;
  stopping?: boolean;
  reserve?: Item[]; // 单批不足时暂存（例如黑曜合金需要五块铁锭）
}

export interface FarmMachine {
  timeCredit?: number;
  line?: ProductionLine;
  id: string;
  kind: MachineKind;
  location: MachineLocation;
  /** 所属工坊棚 ID（仅 location === "workshop" 时使用） */
  shedId?: string;
  /** 语义分区标签，便于后续配合看图调整布局 */
  zone?: string;
  /** 摆放中心坐标（工坊棚内由自动重排写入；前端渲染在 pos.x+0.5, pos.y+0.5） */
  pos?: { x: number; y: number };
  /** 占用的工坊棚矩形格数（1 槽机器为 1×2，2 槽机器为 2×2） */
  span?: { w: number; h: number };
  job?: {
    inputName: string;
    output: Item;
    readyDay: number;
  };
  /** 多人存档专用：记录最近一次被哪位居民取走了成品（单人档不写入） */
  lastCollected?: {
    byId: string;
    byName: string;
    item: string;
    day: number;
    at: number;
  };
}

export interface FarmLivestockBuilding {
  map?: "farm" | "north_annex";
  id: string;
  kind: AnimalHousingKind;
  name: string;
  level: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorkshopShed {
  map?: "farm" | "north_annex";
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type FarmTreeSpecies = "pine" | "oak";

export interface FarmObstacle {
  id: string;
  kind: "tree" | "rock";
  x: number;
  y: number;
  /** 仅 kind === "tree" 有效：树种 */
  species?: FarmTreeSpecies;
  /** 仅 kind === "tree" 有效：0=树苗, 1=幼树, 2=成树(可砍伐产满木) */
  stage?: number;
  /** 仅 kind === "tree" 有效：已生长天数 */
  ageDays?: number;
  /** 视觉变体随机种子 */
  seed?: number;
}

export interface PublicTreasuryEntry {
  at: number;
  day: number;
  /** 正数为入账（捐款/自动化自动出货/公共工程酬金），负数为支出（自动化每日维护费） */
  amount: number;
  balanceAfter: number;
  byId?: string;
  byName?: string;
  reason: string;
}

export interface Farm {
  talentCarry?: Record<string,number>;
  plots: Plot[];
  buildings: Building[];
  storage: Item[]; // 出货箱
  /** 多居民共享农场公共账户余额（维护费与自动出货结算通道，不触碰居民私人钱包） */
  publicTreasury?: number;
  /** 农场公共账户近期流水（最多保留 40 条） */
  publicLedger?: PublicTreasuryEntry[];
  /** 农舍储物箱 */
  chest?: Item[];
  /** 农舍与工坊内的加工机器 */
  machines?: FarmMachine[];
  /** 农场内可多座自选址建造的半透明工坊棚（每块 6×4 = 24 格 = 12 槽） */
  workshopSheds?: WorkshopShed[];
  /** 农场内可多座自选址建造的鸡舍/牛棚建筑实例 */
  livestockBuildings?: FarmLivestockBuilding[];
  /** 农舍灶台调料槽（不占背包，油与酱支持按星级分槽） */
  pantry?: StovePantry;
  /** 养殖动物列表（鸡舍鸡群与牛棚奶牛） */
  animals?: FarmAnimal[];
  /** 畜舍共用牧草饲料库存 */
  hay?: number;
  /** 农场果园果树列表 */
  orchard?: FruitTree[];
  /** 农场荒地树木与石头障碍（含玩家种下的用材树苗） */
  obstacles?: FarmObstacle[];
  /** 各自由田块配置的洒水器数量，键为连通田块锚点坐标 "x,y" */
  sprinklers?: Record<string, { basic: number; quality: number }>;
  /** 最近一次 06:00 出货箱结算账单 */
  lastShippingReport?: ShippingReport;
  tools: Map<string, number>; // 工具等级
  /** 田块自定义名称，键为连通田块锚点坐标 "x,y" */
  fieldNames?: Record<string, string>;
}

// ---------- NPC ----------
export type FriendshipTier = "stranger" | "known" | "familiar" | "friend" | "close";

export type NpcAgeGroup = "child" | "youth" | "adult" | "middle" | "elder";
export type NpcGender = "male" | "female";
export type Facing = "up" | "down" | "left" | "right";
export type GiftTaste = "loved" | "liked" | "neutral" | "disliked";
export type NpcSpecialCondition = "first_visit" | "absent_5_days" | "visit_count_10" |
  "visit_count_30" | "player_broke" | "board_completed";
export type NpcPlace = { map: MapId; place: string; zone?: string };
export type NpcScheduleSlot = NpcPlace & { from: number; to: number; activity: string };
export interface NpcDossierStage {
  minAffinity: number;
  title: string;
  body: string;
}
export interface NpcTutorialHint {
  id: string;
  condition: string;
  line: string;
  systemHint: string;
}

export interface NpcDefinition {
  id: string;
  name: string;
  role: string;
  ageGroup: NpcAgeGroup;
  gender: NpcGender;
  birthday: { season: Season; day: number };
  home: NpcPlace;
  workplace: NpcPlace;
  relations: Array<{ targetId: string; label: string }>;
  personaCard: { summary: string; speechStyle: string; avoids: string[] };
  secrets: Array<{ id: string; summary: string; unlockLevel: "friend" | "close"; lines: string[] }>;
  giftTastes: Record<Exclude<GiftTaste, "neutral">, string[]>;
  schedule: {
    default: NpcScheduleSlot[];
    rain?: NpcScheduleSlot[];
    spring?: NpcScheduleSlot[];
    summer?: NpcScheduleSlot[];
    autumn?: NpcScheduleSlot[];
    winter?: NpcScheduleSlot[];
    dayOff?: NpcScheduleSlot[];
    dayOffWeekday?: number;
  };
  visualDescription?: string;
  dossierStages?: NpcDossierStage[];
  tutorialHints?: NpcTutorialHint[];
  appearance: StoredAppearance;
  alternateAppearances?: Record<string, { label?: string; visualDescription?: string; appearance: StoredAppearance }>;
  dialogue: {
    greeting: Record<FriendshipTier, string[]>;
    giftReaction: Record<GiftTaste | "birthday", string[]>;
    context: Record<string, string[]>;
    smalltalk: string[];
    special: Array<{ condition: NpcSpecialCondition; line: string }>;
  };
}

export interface NpcAwayState {
  reason: string;
  returnDay: number;
}

export interface NpcDialogueTurn {
  delivery?: string;
  day: number;
  season: Season;
  time: number;
  botText: string;
  npcText: string;
}

export interface NpcMemory {
  kindness?: { aidDay?: number; giftDay?: number; value?: number };
  visitCount: number;
  lastMetDay?: number;
  giftsThisWeek: number;
  weekResetDay: number;
  lastBirthdayRewardDay?: number;
  lastFriendshipGiftDay?: number;
  overflowPoints?: number;
  overflowLetterIndex?: number;
  seenSpecial: string[];
  seenHints?: string[];
  unlockedSecrets: string[];
  encounter?: { advised?: boolean; startedAt: number; turnCount: number; recent: Array<{ botText: string; line?: string }> };
  /** 超过阈值后自动压缩沉淀的长期交往记忆摘要 */
  dialogueSummary?: string;
  /** 永久累计的带时间戳原始对话记录（达到 token 上限时压缩旧轮次） */
  dialogueLog?: NpcDialogueTurn[];
}

export interface NpcRuntime {
  position: Position;
  facing: Facing;
  activity: string;
  away?: NpcAwayState;
  currentAction?: Omit<Action, "path"> & { path: Array<Position & { at: number }> };
  lastSpeech?: { text: string; at: number; toName?: string };
  friendship: Record<string, number>;
  memoryCounters: Record<string, NpcMemory>;
  recentLines: string[];
}

export interface NpcState extends NpcDefinition, NpcRuntime {}

export interface RecentDialogue {
  remote?: boolean;
  at: number;
  fromId: string;
  fromName: string;
  toId: string;
  toIds: string[];
  toName: string;
  text: string;
  hint?: string;
  map: MapId;
}

export interface UserChatMessage {
  replyToId?: string;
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

export type BotTraceKind = "wakeup" | "chat_turn" | "thought" | "tool_call" | "tool_result" | "summary";

export interface TraceUsage {
  promptTokens: number;
  completionTokens: number;
  cachedPromptTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
}

export interface UsageTotals {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  cachedPromptTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
}

export interface BotTraceEntry {
  seq: number;
  botId: string;
  botName: string;
  at: number;
  realAt: number;
  kind: BotTraceKind;
  title: string;
  detail?: string;
  ok?: boolean;
  usage?: TraceUsage;
}

// ---------- 事件 ----------
export type SimEvent =
  | { at: number; type: "wakeup"; bot: string; recovery?: boolean; interrupted?: string }
  | { at: number; type: "user_chat_wake"; bot: string }
  | { at: number; type: "resident_social"; bot: string }
  | { at: number; type: "shared_activity_start" | "shared_activity_check" | "shared_activity_end"; activityId: string; revision: number }
  | { at: number; type: "action_done"; bot: string; action: Action }
  | { at: number; type: "encounter"; a: string; b: string }
  | { at: number; type: "crop_ready"; plot: string }
  | { at:number;type:"tv_end";bot:string;start:number }
  | { at: number; type: "weather_change"; weather: Weather }
  | { at: number; type: "npc_schedule"; npc: string; slot: NpcScheduleSlot }
  | { at: number; type: "npc_arrive"; npc: string }
  | { at: number; type: "daily_tick"; day: number }
  | { at: number; type: "day_end"; day: number }
  | { at: number; type: "crisis"; bot: string; reason: string };

export type SimEventType = SimEvent["type"];

export type GameEventCategory = "milestone" | "emotion" | "crisis" | "daily" | "ambient";

export interface GameEvent {
  seq: number;
  at: number;
  realAt: number;
  type: string;
  bot?: string;
  botId?: string;
  category: GameEventCategory;
  baseScore: number;
  text: string;
  focus?: { position: Position; label: string; botId?: string };
  subjectId?: string;
  data?: Record<string, unknown>;
}

export type LogType = "talk" | "action" | "narration";

export interface LogEntry {
  at: number;
  type: LogType;
  speaker?: string;
  text: string;
}

// ---------- 世界 ----------
export interface TownProfile {
  name: string;
  initialSeason: Season;
  economy: "cozy" | "standard" | "hard";
  initialCoins: number;
  initialFields: "wild" | "tilled" | "planted";
  driverMode: "fake" | "live" | "hybrid";
  npcAiDialogue: boolean;
  npcPresetId?: string;
  vision?: boolean;
  remainingDays?: number;
  autoPlanNextDay?: boolean;
  defaultSpeed: number;
}

export interface World {
  pendingArrival?: Record<string, unknown>;
  townProfile?: TownProfile;
  time: number;
  day: number;
  season: Season;
  weather: Weather;

  bots: Map<string, Bot>;
  npcs: Map<string, NpcState>;
  farm: Farm;
  farmUpgrades?: string[];
  town: unknown;
  river: unknown;
  usedResourceNodes: Set<string>;
  townLife: TownLife;
  festivalParticipation?: Record<string, FestivalParticipation>;
  compendium?: CompendiumState;
  mailbox?: MailItem[];
  dailyCommissions?: DailyCommission[];
  townProjects?: TownProjectsState;
  automation?: AutomationState;
  recentDialogues: RecentDialogue[];
  userChats?: UserChatMessage[];
  resourceTimeline?: ResourceChange[];
  seenNpcForms?: string[];
  /** 玛茜每日限购蛋奶与织物已购记录 */
  marnieDailyStock?: { day: number; egg: number; milk: number; cloth?: number };
  /** 温蒂诊所每日代配药剂已委托份数 */
  wendyDailyOrders?: { day: number; count: number };
  /** 各钓点当日全镇收竿次数（按存档人数分梯触发鱼群惊扰衰减，跨日懒重置） */
  fishSpotCasts?: Record<string, { day: number; casts: number }>;

  queue: SimEvent[];
  events: GameEvent[];
  logs: LogEntry[];
}

// ---------- 存档 ----------
export interface SaveFile {
  version: 1;
  savedAt: number;
  world: {
    townProfile?: TownProfile;
    time: number;
    day: number;
    season: Season;
    weather: Weather;
    bots: Bot[];
    npcs: Array<{ id: string } & NpcRuntime>;
    farm: Farm;
    events: GameEvent[];
    townLife?: TownLife;
    festivalParticipation?: Record<string, FestivalParticipation>;
    compendium?: CompendiumState;
    mailbox?: MailItem[];
    dailyCommissions?: DailyCommission[];
    townProjects?: TownProjectsState;
    automation?: AutomationState;
    recentDialogues?: RecentDialogue[];
    userChats?: UserChatMessage[];
    seenNpcForms?: string[];
  /** 玛茜每日限购蛋奶与织物已购记录 */
  marnieDailyStock?: { day: number; egg: number; milk: number; cloth?: number };
  /** 温蒂诊所每日代配药剂已委托份数 */
  wendyDailyOrders?: { day: number; count: number };
  /** 各钓点当日全镇收竿次数（按存档人数分梯触发鱼群惊扰衰减，跨日懒重置） */
  fishSpotCasts?: Record<string, { day: number; casts: number }>;
  };
}

// ---------- 工具返回 ----------
export interface NowSnapshot {
  time: number;
  energy: number;
  hunger: number;
  hp: number;
  wallet: number;
}

export interface ToolResult {
  ok: boolean;
  time_cost_minutes: number;
  now: NowSnapshot;
  [key: string]: unknown;
}

import { trained } from "./talent-effects.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { cheapestSeedPrice, crops } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { PROJECT_COMPLETION_MAILS } from "../data/story-copy.ts";
import { normalizeAquacultureState } from "./aquaculture.ts";
import { farmGreenhouseSummary, normalizeFarmGreenhouseState } from "./greenhouse.ts";
import { deliverLoot } from "./loot-delivery.ts";
import { enqueueMail } from "./mailbox.ts";
import { remember } from "./memory.ts";
import { boostNpcFriendship } from "./npcs.ts";
import { normalizeWorldTreeState, worldTreeSummary } from "./world-tree.ts";
import { trapBonusCount } from "./research.ts";
import { debitPublicTreasury, publicTreasuryBalance, creditPublicTreasury, isMultiResidentWorld } from "./public-treasury.ts";
import type { GameWorld } from "./world.ts";
import type {
  Action,
  Bot,
  Item,
  ItemKind,
  Plot,
  Position,
  Season,
  TownProjectId,
  TownProjectsState,
  World,
} from "../types.ts";

// ============================================================
// 三大长期重建工程（老灯塔 / 旧码头 / 钟楼广场）
// 海洋与淡水鱼笼（无上限线性升级）、海克远洋稀缺补给、北方新田地契
// ============================================================

export interface TownProjectReq {
  id: string;
  name: string;
  kind: ItemKind;
  need: number;
}

export interface TownProjectDef {
  id: TownProjectId;
  name: string;
  aliases: readonly string[];
  desc: string;
  rewardText: string;
  goldCost: number;
  completionGoldReward?: number;
  requirements: readonly TownProjectReq[];
  npcRewards: readonly string[];
}

export const TOWN_PROJECTS: readonly TownProjectDef[] = [
  {
    id: "rebuild_lighthouse",
    name: "修缮海湾老灯塔",
    aliases: ["rebuild_lighthouse", "老灯塔", "灯塔", "海湾老灯塔"],
    desc: "修复海滩老灯塔灯室与塔基；老怀特备有修塔酬金，清理塔底时意外发现尘封的海洋鱼笼图纸",
    rewardText: "获得老怀特修塔酬金 5000 G；瓦特依据塔底古图纸在海滩码头安放 1 级海洋鱼笼（可无上限线性升级），并解锁「淡水鱼笼」蓝图研发",
    goldCost: 10000,
    completionGoldReward: 5000,
    requirements: [
      { id: "copper_bar", name: "铜锭", kind: "material", need: 10 },
      { id: "iron_bar", name: "铁锭", kind: "material", need: 5 },
      { id: "gold_bar", name: "金锭", kind: "material", need: 5 },
      { id: "gear_assembly", name: "精工齿轮组", kind: "material", need: 1 },
      { id: "wood", name: "木材", kind: "material", need: 120 },
      { id: "stone", name: "石头", kind: "material", need: 120 },
      { id: "quartz", name: "石英", kind: "mineral", need: 10 },
      { id: "dried_fish", name: "鱼干", kind: "food", need: 5 },
      { id: "down_cloth", name: "羽绒布", kind: "material", need: 2 },
    ],
    npcRewards: ["npc_14", "npc_06"],
  },
  {
    id: "rebuild_pier",
    name: "扩建海滩旧码头",
    aliases: ["rebuild_pier", "旧码头", "码头", "海滩旧码头"],
    desc: "加固并扩建深水泊位，方便海克远航靠泊与冷鲜出货",
    rewardText: "出货箱卖鱼与加工品永久 +10%，海克每 9 天归港时支起「远洋稀有补给摊」",
    goldCost: 10000,
    requirements: [
      { id: "copper_bar", name: "铜锭", kind: "material", need: 5 },
      { id: "iron_bar", name: "铁锭", kind: "material", need: 10 },
      { id: "gold_bar", name: "金锭", kind: "material", need: 5 },
      { id: "pressure_valve", name: "稳压阀芯", kind: "material", need: 1 },
      { id: "wood", name: "木材", kind: "material", need: 150 },
      { id: "stone", name: "石头", kind: "material", need: 100 },
      { id: "artisan_cheese", name: "手工奶酪", kind: "food", need: 3 },
      { id: "pressed_oil", name: "压榨油", kind: "food", need: 5 },
      { id: "wool_cloth", name: "毛呢布", kind: "material", need: 2 },
    ],
    npcRewards: ["npc_09"],
  },
  {
    id: "rebuild_clock_plaza",
    name: "整修镇中心钟楼与广场",
    aliases: ["rebuild_clock_plaza", "钟楼广场", "钟楼", "广场整修"],
    desc: "修缮钟楼报时齿轮并铺设广场节庆长桌",
    rewardText: "全镇民好感只增不减、每周一在镇全员好感 +2、节日奖励翻倍、每日委托报酬 +25%",
    goldCost: 10000,
    requirements: [
      { id: "copper_bar", name: "铜锭", kind: "material", need: 5 },
      { id: "gold_bar", name: "金锭", kind: "material", need: 10 },
      { id: "gear_assembly", name: "精工齿轮组", kind: "material", need: 1 },
      { id: "pressure_valve", name: "稳压阀芯", kind: "material", need: 1 },
      { id: "stone", name: "石头", kind: "material", need: 150 },
      { id: "wood", name: "木材", kind: "material", need: 100 },
      { id: "simmered_fruit_syrup", name: "浓缩果浆", kind: "food", need: 3 },
      { id: "hearty_feast", name: "山谷丰收大餐", kind: "food", need: 2 },
      { id: "wool_cloth", name: "毛呢布", kind: "material", need: 3 },
    ],
    npcRewards: ["npc_11"],
  },
  {
    id: "rebuild_library",
    name: "翻新石砖图书馆",
    aliases: ["rebuild_library", "图书馆翻新", "修缮图书馆", "石砖图书馆"],
    desc: "修补馆内古籍书架并辟出分科研究台与古物鉴定室",
    rewardText: "开放薇拉的分科结题选流派、古籍鉴定（含矿洞奇异种子）、显现工程科研究条，且全分科日常心得 +25%",
    goldCost: 10000,
    requirements: [
      { id: "copper_bar", name: "铜锭", kind: "material", need: 5 },
      { id: "iron_bar", name: "铁锭", kind: "material", need: 5 },
      { id: "gold_bar", name: "金锭", kind: "material", need: 5 },
      { id: "pressure_valve", name: "稳压阀芯", kind: "material", need: 1 },
      { id: "gear_assembly", name: "精工齿轮组", kind: "material", need: 1 },
      { id: "stone", name: "石头", kind: "material", need: 150 },
      { id: "wood", name: "木材", kind: "material", need: 100 },
      { id: "quartz", name: "石英", kind: "mineral", need: 15 },
      { id: "pressed_oil", name: "压榨油", kind: "food", need: 5 },
      { id: "down_cloth", name: "羽绒布", kind: "material", need: 2 },
    ],
    npcRewards: ["npc_07"],
  },
];

export const SEA_TRAP_POS: Position = { map: "beach", x: 32, y: 27 };
export const LAKE_TRAP_POS: Position = { map: "lake", x: 25, y: 18 };
export const TRAP_STORAGE_CAP = 24;

export const FRESHWATER_BLUEPRINT_COST = {
  gold: 150,
  materials: { wood: 10, quartz: 2, fish_crucian: 2 } as Readonly<Record<string, number>>,
};

export const LAKE_BEACON_COST = {
  gold: 250,
  materials: { copper_bar: 2, iron_bar: 2, quartz: 2 } as Readonly<Record<string, number>>,
};

export interface AnnexDeedTier {
  level: number;
  name: string;
  price: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
}

export function annexDeedPrice(level: number): number {
  return 100_000 + Math.max(0, level - 1) * 200_000;
}

export const ANNEX_DEEDS: readonly AnnexDeedTier[] = [
  { level: 1, name: "北方新田地契·一期（西片 80 格）", price: annexDeedPrice(1), x0: 4, y0: 4, w: 10, h: 8 },
  { level: 2, name: "北方新田地契·二期（中片 80 格）", price: annexDeedPrice(2), x0: 15, y0: 4, w: 10, h: 8 },
  { level: 3, name: "北方新田地契·三期（东片 80 格）", price: annexDeedPrice(3), x0: 26, y0: 4, w: 10, h: 8 },
];

export function annexDeedForLevel(level: number): AnnexDeedTier {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl <= ANNEX_DEEDS.length) return ANNEX_DEEDS[lvl - 1]!;
  const colSlot = (lvl - 1) % 3;
  const band = Math.floor((lvl - 1) / 3);
  // 1~3 期排在北排 (y=4..11)，4~6 期排在南排 (y=13..20)；
  // 第 7 期起每 3 期自动向北新开一排（y 递减 9 格），保持南侧入口 (20, 24) 固定且永不重叠
  const y0 = band === 1 ? 13 : 4 - (band - 1) * 9;
  return {
    level: lvl,
    name: `北方新田地契·第 ${lvl} 期（扩建 80 格）`,
    price: annexDeedPrice(lvl),
    x0: 4 + colSlot * 11,
    y0,
    w: 10,
    h: 8,
  };
}

export function defaultTownProjectsState(): TownProjectsState {
  return {
    projects: {
      rebuild_lighthouse: { contributed: {} },
      rebuild_pier: { contributed: {} },
      rebuild_clock_plaza: { contributed: {} },
      rebuild_library: { contributed: {} },
    },
    discoveredProjects: [],
    seaTrapLevel: 0,
    seaTrapCatch: [],
    freshwaterBlueprintDone: false,
    lakeBeaconDone: false,
    lakeTrapLevel: 0,
    lakeTrapCatch: [],
    hakePurchasedKeys: [],
    farmAnnexLevel: 0,
    libraryAppraisals: [],
  };
}

export function normalizeTownProjectsState(raw: unknown): TownProjectsState {
  const base = defaultTownProjectsState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<TownProjectsState>;
  const projects = { ...base.projects };
  if (r.projects && typeof r.projects === "object") {
    for (const id of ["rebuild_lighthouse", "rebuild_pier", "rebuild_clock_plaza", "rebuild_library"] as const) {
      const p = r.projects[id];
      if (p && typeof p === "object") {
        const contributedBy: Record<string, Record<string, number>> = {};
        if (p.contributedBy && typeof p.contributedBy === "object") {
          for (const [botId, itemsMap] of Object.entries(p.contributedBy)) {
            if (!itemsMap || typeof itemsMap !== "object") continue;
            const clean: Record<string, number> = {};
            for (const [itemId, n] of Object.entries(itemsMap)) {
              if (typeof n === "number" && Number.isFinite(n) && n > 0) clean[itemId] = Math.floor(n);
            }
            if (Object.keys(clean).length > 0) contributedBy[botId] = clean;
          }
        }
        const goldBy: Record<string, number> = {};
        if (p.goldBy && typeof p.goldBy === "object") {
          for (const [botId, n] of Object.entries(p.goldBy)) {
            if (typeof n === "number" && Number.isFinite(n) && n > 0) goldBy[botId] = Math.floor(n);
          }
        }
        const goldContributed =
          typeof p.goldContributed === "number" && Number.isFinite(p.goldContributed) && p.goldContributed > 0
            ? Math.floor(p.goldContributed)
            : undefined;
        projects[id] = {
          contributed: p.contributed && typeof p.contributed === "object" ? { ...p.contributed } : {},
          ...(Object.keys(contributedBy).length > 0 ? { contributedBy } : {}),
          ...(goldContributed !== undefined ? { goldContributed } : {}),
          ...(Object.keys(goldBy).length > 0 ? { goldBy } : {}),
          ...(typeof p.completedDay === "number" ? { completedDay: p.completedDay } : {}),
        };
      }
    }
  }
  const VALID_PROJECT_IDS = new Set<TownProjectId>([
    "rebuild_lighthouse",
    "rebuild_pier",
    "rebuild_clock_plaza",
    "rebuild_library",
  ]);
  const discoveredProjects = Array.isArray(r.discoveredProjects)
    ? [...new Set(r.discoveredProjects.filter((id): id is TownProjectId => VALID_PROJECT_IDS.has(id as TownProjectId)))]
    : [];
  return {
    projects,
    ...(Number.isSafeInteger(r.springDay)?{springDay:r.springDay}:{}),
    ...(r.heritage?{heritage:structuredClone(r.heritage)}:{}),
    discoveredProjects,
    trapCarry: {sea:r.trapCarry?.sea??0,lake:r.trapCarry?.lake??0},
    seaTrapLevel: typeof r.seaTrapLevel === "number" && r.seaTrapLevel >= 0 ? Math.floor(r.seaTrapLevel) : 0,
    seaTrapCatch: Array.isArray(r.seaTrapCatch) ? r.seaTrapCatch.map((i) => ({ ...i })) : [],
    freshwaterBlueprintDone: Boolean(r.freshwaterBlueprintDone),
    lakeBeaconDone: Boolean(r.lakeBeaconDone),
    lakeTrapLevel: typeof r.lakeTrapLevel === "number" && r.lakeTrapLevel >= 0 ? Math.floor(r.lakeTrapLevel) : 0,
    lakeTrapCatch: Array.isArray(r.lakeTrapCatch) ? r.lakeTrapCatch.map((i) => ({ ...i })) : [],
    hakePurchasedKeys: Array.isArray(r.hakePurchasedKeys) ? r.hakePurchasedKeys.filter((k) => typeof k === "string") : [],
    farmAnnexLevel: typeof r.farmAnnexLevel === "number" && r.farmAnnexLevel >= 0 ? Math.floor(r.farmAnnexLevel) : 0,
    ...(r.annexNoticeSent ? { annexNoticeSent: true } : {}),
    ...(r.bayTownTrophyAwarded ? { bayTownTrophyAwarded: true } : {}),
    ...(r.bayTownTrophyDisplayed ? { bayTownTrophyDisplayed: true } : {}),
    ...(r.honoraryLibraryCard ? { honoraryLibraryCard: true } : {}),
    ...(r.lastCompletedProjectId && VALID_PROJECT_IDS.has(r.lastCompletedProjectId)
      ? { lastCompletedProjectId: r.lastCompletedProjectId }
      : {}),
    libraryAppraisals: Array.isArray(r.libraryAppraisals) ? r.libraryAppraisals.filter((k) => typeof k === "string") : [],
    ...(r.finnAquaculture ? { finnAquaculture: normalizeAquacultureState(r.finnAquaculture) } : {}),
    ...(r.strangeSeedIssued === true ? { strangeSeedIssued:true } : {}),
    ...(r.worldTree ? { worldTree: normalizeWorldTreeState(r.worldTree) } : {}),
    ...(r.farmGreenhouse ? { farmGreenhouse: normalizeFarmGreenhouseState(r.farmGreenhouse) } : {}),
  };
}

export function ensureTownProjects(world: { townProjects?: TownProjectsState }): TownProjectsState {
  return (world.townProjects ??= defaultTownProjectsState());
}

export function markProjectDiscovered(world: { townProjects?: TownProjectsState }, id: TownProjectId): boolean {
  const state = ensureTownProjects(world);
  const list = (state.discoveredProjects ??= []);
  if (list.includes(id)) return false;
  list.push(id);
  return true;
}

export function hasMetNpc(world: Pick<World, "npcs">, npcId: string): boolean {
  const npc = world.npcs.get(npcId);
  if (!npc) return false;
  return Object.values(npc.memoryCounters).some((m) => m.visitCount > 0 || (m.lastMetDay ?? 0) > 0);
}

/** 按四大工程正式揭晓门槛检查并解锁公告栏工程：
 *  - 灯塔：结识老怀特(npc_14) + 雷恩(npc_05) 且天数 > 5
 *  - 码头：结识海克(npc_09) 且天数 > 10 且海克当日在港
 *  - 钟楼广场：结识全镇全部居民（18人）
 *  - 图书馆：结识薇拉(npc_07) 且天数 > 20
 */
export function syncProjectDiscoveries(
  world: Pick<World, "day" | "npcs" | "townProjects">,
): TownProjectId[] {
  const newlyDiscovered: TownProjectId[] = [];
  if (hasMetNpc(world, "npc_14") && hasMetNpc(world, "npc_05") && world.day > 5) {
    if (markProjectDiscovered(world, "rebuild_lighthouse")) newlyDiscovered.push("rebuild_lighthouse");
  }
  const hake = world.npcs.get("npc_09");
  if (hasMetNpc(world, "npc_09") && world.day > 10 && hake && !hake.away) {
    if (markProjectDiscovered(world, "rebuild_pier")) newlyDiscovered.push("rebuild_pier");
  }
  if (world.npcs.size > 0 && [...world.npcs.keys()].every((id) => hasMetNpc(world, id))) {
    if (markProjectDiscovered(world, "rebuild_clock_plaza")) newlyDiscovered.push("rebuild_clock_plaza");
  }
  if (hasMetNpc(world, "npc_07") && world.day > 20) {
    if (markProjectDiscovered(world, "rebuild_library")) newlyDiscovered.push("rebuild_library");
  }
  return newlyDiscovered;
}

export function discoverProjectFromNpc(
  world: Pick<World, "day" | "npcs" | "townProjects">,
  _npcId?: string,
): TownProjectId | undefined {
  const newly = syncProjectDiscoveries(world);
  return newly[0];
}

export function isProjectCompleted(world: { townProjects?: TownProjectsState }, id: TownProjectId): boolean {
  return world.townProjects?.projects[id]?.completedDay !== undefined;
}

const MAIN_THREE_PROJECT_IDS: readonly TownProjectId[] = [
  "rebuild_lighthouse",
  "rebuild_pier",
  "rebuild_clock_plaza",
];

export const ALL_FOUR_PROJECT_IDS: readonly TownProjectId[] = [
  "rebuild_lighthouse",
  "rebuild_pier",
  "rebuild_clock_plaza",
  "rebuild_library",
];

export function allMainProjectsCompleted(world: { townProjects?: TownProjectsState }): boolean {
  return MAIN_THREE_PROJECT_IDS.every((id) => isProjectCompleted(world, id));
}

export function allFourProjectsCompleted(world: { townProjects?: TownProjectsState }): boolean {
  return ALL_FOUR_PROJECT_IDS.every((id) => isProjectCompleted(world, id));
}

export function isPierBonusItem(item: Pick<Item, "id" | "kind">): boolean {
  if (item.kind === "fish") return true;
  return [
    "fruit_jam",
    "pickled_veggie",
    "dried_mushroom",
    "dried_fern",
    "dried_fish",
    "refined_fish_oil",
    "simmered_stock_jelly",
    "caviar",
    "mayonnaise",
    "artisan_cheese",
  ].includes(item.id);
}

/** 无上限线性鱼笼升级费用：每升 1 级，金币 +200、铜锭 +1、铁锭每 2 级 +1 */
export function trapUpgradeCost(currentLevel: number) {
  const lvl = Math.max(1, currentLevel);
  return {
    nextLevel: lvl + 1,
    gold: 200 * lvl,
    materials: {
      copper_bar: lvl,
      iron_bar: Math.ceil(lvl / 2),
    } as Readonly<Record<string, number>>,
  };
}

export function trapDailyCatchCount(level: number): number {
  return level <= 0 ? 0 : 1 + level;
}

export function trapCapacity(level:number){
  // Two mornings at maximum trained yield, retaining the original early storage.
  return Math.max(TRAP_STORAGE_CAP,2*(trapDailyCatchCount(level)+Math.floor(level/2)+Math.ceil(level/5)));
}

function addTrapCatch(bucket: Item[], item: Item, level:number): number {
  const cap=trapCapacity(level);
  const total = bucket.reduce((sum, entry) => sum + entry.count, 0);
  if (total >= cap) return 0;
  const add = Math.min(item.count, cap - total);
  const existing = bucket.find((entry) => entry.id === item.id);
  if (existing) existing.count += add;
  else bucket.push({ ...item, count: add });
  return add;
}

function dailyTrap(state:TownProjectsState,world:{bots?: World["bots"]},key:"sea"|"lake",commit=false){
  const level=key==="sea"?state.seaTrapLevel:state.lakeTrapLevel;
  const base=trapDailyCatchCount(level)+(world.bots?trapBonusCount({bots:world.bots},level):0);
  if(!trained(world,"fishing","catch"))return base;
  const total=(state.trapCarry?.[key]??0)+level;
  if(commit)(state.trapCarry??={sea:0,lake:0})[key]=total%5;
  return base+Math.floor(total/5);
}

export function trapForecast(state:TownProjectsState,world:{bots?:World["bots"]},key:"sea"|"lake"){
  const level=key==="sea"?state.seaTrapLevel:state.lakeTrapLevel;
  const ready=(key==="sea"?state.seaTrapCatch:state.lakeTrapCatch).reduce((sum,i)=>sum+i.count,0);
  const capacity=trapCapacity(level);
  const daily=level>0?dailyTrap(state,world,key):0;
  return {daily,capacity,next:Math.min(daily,Math.max(0,capacity-ready))};
}

export function tickFishTrapsAtDawn(world: {
  day: number;
  season: Season;
  townProjects?: TownProjectsState;
  bots?: World["bots"];
}): {
  seaCaught: string[];
  lakeCaught: string[];
} {
  const state = ensureTownProjects(world);
  const seaCaught: string[] = [];
  const lakeCaught: string[] = [];
  const fishStar = world.bots
    ? Math.min(2, [...world.bots.values()].reduce((mx, b) => Math.max(mx, b.research?.fishing.level ?? 0), 0))
    : 0;

  if (state.seaTrapLevel >= 1) {
    const pool = FISH.filter((f) => f.water === "beach" && (!f.seasons || f.seasons.includes(world.season)));
    const count = dailyTrap(state,world,"sea",true);
    for (let i = 0; i < count && pool.length > 0; i++) {
      const fish = pool[(world.day + i) % pool.length]!;
      const item = fishStar > 0 ? { ...fishItem(fish), quality: fishStar } : fishItem(fish);
      if (addTrapCatch(state.seaTrapCatch, item,state.seaTrapLevel) > 0) seaCaught.push(fish.name);
    }
  }

  if (state.lakeTrapLevel >= 1) {
    const pool = FISH.filter((f) => f.water === "lake" && (!f.seasons || f.seasons.includes(world.season)));
    const count = dailyTrap(state,world,"lake",true);
    for (let i = 0; i < count && pool.length > 0; i++) {
      const fish = pool[(world.day * 3 + i) % pool.length]!;
      const item = fishStar > 0 ? { ...fishItem(fish), quality: fishStar } : fishItem(fish);
      if (addTrapCatch(state.lakeTrapCatch, item,state.lakeTrapLevel) > 0) lakeCaught.push(fish.name);
    }
  }

  return { seaCaught, lakeCaught };
}

export function hakeCycleForDay(day: number): number {
  return Math.floor((day - 1) / 9);
}

export interface HakeSupplyDeal {
  key: string;
  id: string;
  name: string;
  kind: ItemKind;
  price: number;
  tag: string;
}

export function hakeSupplyDeals(day: number, season: Season): HakeSupplyDeal[] {
  const cycle = hakeCycleForDay(day);
  const offSeasonCrops = crops().filter((c) => !c.seasons.includes(season));
  const seedCrop = (offSeasonCrops.length ? offSeasonCrops : crops())[cycle % (offSeasonCrops.length || crops().length)]!;
  const seedPrice = Math.max(25, Math.round(cheapestSeedPrice(seedCrop) * 1.4));

  const extras = [
    { id: "artisan_cheese", price: 150, tag: "海外乳酪珍品" },
    { id: "hearty_feast", price: 140, tag: "船长私藏大餐" },
    { id: "copper_bar", price: 85, tag: "远洋精炼锭" },
    { id: "iron_bar", price: 140, tag: "远洋精炼锭" },
  ] as const;
  const extraSpec = extras[cycle % extras.length]!;
  const extraEntry = catalogItem(extraSpec.id)!;
  const goldOre = catalogItem("gold_ore")!;
  const seaLure = catalogItem("bait_sea_lure")!;

  return [
    {
      key: `c${cycle}:seed:${seedCrop.id}`,
      id: seedCrop.id,
      name: seedCrop.seedName,
      kind: "seed",
      price: seedPrice,
      tag: "远洋异季良种",
    },
    {
      key: `c${cycle}:${goldOre.id}`,
      id: goldOre.id,
      name: goldOre.name,
      kind: goldOre.kind,
      price: 90,
      tag: "海外矿船珍矿",
    },
    {
      key: `c${cycle}:${seaLure.id}`,
      id: seaLure.id,
      name: seaLure.name,
      kind: seaLure.kind,
      price: 15,
      tag: "远洋特价拟饵",
    },
    {
      key: `c${cycle}:${extraEntry.id}`,
      id: extraEntry.id,
      name: extraEntry.name,
      kind: extraEntry.kind,
      price: extraSpec.price,
      tag: extraSpec.tag,
    },
  ];
}

export function buildAnnexPlotsForTier(tier: AnnexDeedTier): Plot[] {
  const plots: Plot[] = [];
  for (let row = 0; row < tier.h; row++) {
    for (let col = 0; col < tier.w; col++) {
      const x = tier.x0 + col;
      const y = tier.y0 + row;
      plots.push({
        id: `annex_t${tier.level}_${y}_${x}`,
        map: "north_annex",
        area: "free",
        x,
        y,
        tilled: false,
        wateredToday: false,
      });
    }
  }
  return plots;
}

export function townProjectsSummary(world: Pick<World, "townProjects"> & Partial<Pick<World,"bots">>) {
  const state = ensureTownProjects(world);
  return {
    projects: TOWN_PROJECTS.map((def) => {
      const prog = state.projects[def.id];
      const contributedAny = Object.values(prog.contributed).some((v) => v > 0) || (prog.goldContributed ?? 0) > 0;
      const discovered = Boolean(
        prog.completedDay !== undefined || contributedAny || state.discoveredProjects?.includes(def.id),
      );
      const goldHave = Math.min(def.goldCost, Math.max(0, Math.floor(prog.goldContributed ?? 0)));
      const contributorIds = new Set<string>([
        ...Object.keys(prog.contributedBy ?? {}),
        ...Object.keys(prog.goldBy ?? {}),
      ]);
      const contributors = [...contributorIds].map((botId) => ({
        botId,
        materials: { ...(prog.contributedBy?.[botId] ?? {}) },
        gold: prog.goldBy?.[botId] ?? 0,
      }));
      return {
        id: def.id,
        name: def.name,
        completed: prog.completedDay !== undefined,
        discovered,
        ...(prog.completedDay !== undefined ? { completedDay: prog.completedDay } : {}),
        rewardText: def.rewardText,
        goldHave,
        goldNeed: def.goldCost,
        goldRemaining: Math.max(0, def.goldCost - goldHave),
        contributors,
        requirements: def.requirements.map((req) => ({
          id: req.id,
          name: req.name,
          have: prog.contributed[req.id] ?? 0,
          need: req.need,
        })),
      };
    }),
    allMainCompleted: allMainProjectsCompleted(world),
    allFourCompleted: allFourProjectsCompleted(world),
    bayTownTrophyAwarded: Boolean(state.bayTownTrophyAwarded),
    bayTownTrophyDisplayed: Boolean(state.bayTownTrophyDisplayed),
    honoraryLibraryCard: Boolean(state.honoraryLibraryCard || isProjectCompleted(world, "rebuild_library")),
    seaTrap: {
      unlocked: state.seaTrapLevel >= 1,
      level: state.seaTrapLevel,
      dailyCatch: dailyTrap(state,world,"sea"),
      readyCount: state.seaTrapCatch.reduce((s, i) => s + i.count, 0),
    },
    lakeTrapDlc: {
      unlockedByLighthouse: isProjectCompleted(world, "rebuild_lighthouse"),
      freshwaterBlueprintDone: state.freshwaterBlueprintDone,
      lakeBeaconDone: state.lakeBeaconDone,
      unlocked: state.lakeTrapLevel >= 1,
      level: state.lakeTrapLevel,
      dailyCatch: dailyTrap(state,world,"lake"),
      readyCount: state.lakeTrapCatch.reduce((s, i) => s + i.count, 0),
    },
    farmAnnexLevel: state.farmAnnexLevel,
    nextAnnexDeed: annexDeedForLevel(state.farmAnnexLevel + 1),
    libraryRenovated: isProjectCompleted(world, "rebuild_library"),
    finnAquaculture: {
      tier: state.finnAquaculture?.tier ?? 0,
      underConstruction: state.finnAquaculture?.buildingUntilDay !== undefined,
      seaCrateCount: (state.finnAquaculture?.seaCrate ?? []).reduce((s, i) => s + i.count, 0),
      lakeCrateCount: (state.finnAquaculture?.lakeCrate ?? []).reduce((s, i) => s + i.count, 0),
    },
    worldTree: worldTreeSummary(world),
    farmGreenhouse: farmGreenhouseSummary(world),
  };
}

export function projectBill(world: GameWorld, bot: Bot, def: TownProjectDef, treasury: boolean) {
  const progress = ensureTownProjects(world).projects[def.id];
  const gold = Math.max(0, def.goldCost - (progress.goldContributed ?? 0));
  const balance = treasury ? publicTreasuryBalance(world) : bot.wallet;
  const missing: string[] = [];
  const takes: { stack: Item; count: number }[] = [];
  for (const req of def.requirements) {
    let left = req.need - (progress.contributed[req.id] ?? 0);
    for (const stack of [...bot.bag, ...(world.farm.chest ?? [])]) {
      if (left <= 0) break;
      if (stack.id !== req.id || stack.kind !== req.kind) continue;
      const count = Math.min(left, stack.count);
      takes.push({ stack, count });
      left -= count;
    }
    if (left > 0) missing.push(req.name + "×" + left);
  }
  if (gold > balance) missing.push((treasury ? "公账" : "个人") + "还差 " + (gold - balance) + " G");
  return { gold, missing, takes };
}

export function goalProjectGapText(world: GameWorld, bot: Bot, goalText: string): string | undefined {
  const text = goalText.trim();
  if (!text) return undefined;
  const state = ensureTownProjects(world);
  const parts: string[] = [];
  for (const def of TOWN_PROJECTS) {
    if (state.projects[def.id]?.completedDay !== undefined) continue;
    const matched = text.includes(def.name) || def.aliases.some((alias) => alias.length >= 2 && text.includes(alias));
    if (!matched) continue;
    const personal = projectBill(world, bot, def, false);
    if (personal.missing.length === 0) {
      parts.push(`「${def.name}」当前个人包+共享箱材料与个人款已齐，可直接去广场公告栏整单交付`);
      continue;
    }
    if (isMultiResidentWorld(world)) {
      const treasury = projectBill(world, bot, def, true);
      if (treasury.missing.length === 0) {
        parts.push(`「${def.name}」材料已齐且农场公账够付，可直接去广场公告栏用公账整单交付`);
        continue;
      }
      const treasuryGold = treasury.gold > publicTreasuryBalance(world)
        ? `公账还差 ${treasury.gold - publicTreasuryBalance(world)} G`
        : "公账金币已够";
      parts.push(`「${def.name}」当前缺口（个人包+共享箱）：${personal.missing.join("、")}（${treasuryGold}）`);
    } else {
      parts.push(`「${def.name}」当前缺口（个人包+共享箱）：${personal.missing.join("、")}`);
    }
  }
  return parts.length ? parts.join("；") : undefined;
}


function takeSubsetItems(items: readonly Item[], count: number): { used: Item[]; excess: Item[] } {
  const used: Item[] = [];
  const excess: Item[] = [];
  let left = Math.max(0, count);
  for (const stack of items) {
    if (stack.count <= 0) continue;
    if (left <= 0) {
      excess.push({ ...stack });
    } else if (stack.count <= left) {
      used.push({ ...stack });
      left -= stack.count;
    } else {
      used.push({ ...stack, count: left });
      excess.push({ ...stack, count: stack.count - left });
      left = 0;
    }
  }
  return { used, excess };
}

/**
 * 动作完成时刻提交公共工程材料/金币并结算完工、奖励与场景解锁。
 * 返回 true 表示已处理该 town-project-contribute 交互（含中途取消与重复保护退款）。
 */
export function finishTownProjectContribute(
  world: GameWorld,
  bot: Bot,
  action: Action,
  at: number = world.time,
): boolean {
  const data = action.interaction;
  if (!data || data.kind !== "town-project-contribute") return false;
  if (data.settled) return true;
  data.settled = true;

  const def = TOWN_PROJECTS.find((p) => p.id === data.projectId);
  const state = ensureTownProjects(world);
  const prog = def ? state.projects[def.id] : undefined;
  const reservedItems = (data.items ?? []).map((i) => ({ ...i }));
  let reservedGold = Math.max(0, Math.floor(data.goldPaid ?? 0));

  const refundAll = (reason: string) => {
    if (reservedGold > 0) bot.wallet += reservedGold;
    if (reservedItems.length > 0) {
      deliverLoot(world, bot, reservedItems, `${def?.name ?? "镇建工程"}退还材料`);
    }
    action.desc = reason;
    world.log("narration", reason, bot.name);
    remember(bot, at, reason, 4);
  };

  if (!def || !prog) {
    refundAll("镇建工程记录不可用，已退还预留物资");
    return true;
  }
  if (action.interrupted) {
    refundAll(`前往「${def.name}」交付工程物资的行动被打断，预留物资已退还`);
    return true;
  }
  if (prog.completedDay !== undefined) {
    refundAll(`「${def.name}」已先一步完工，预留的物资与工程款已原路退还`);
    return true;
  }

  markProjectDiscovered(world, def.id);
  // 新交付只在抵达时结算。旧存档中已扣款的在途行动仍按原预留处理。
  if (data.payment) {
    const treasury = data.payment === "treasury";
    const bill = projectBill(world, bot, def, treasury);
    if (bill.missing.length || (treasury && !debitPublicTreasury(world, bill.gold, def.name, bot))) {
      action.desc = def.name + "未开工，物资未扣：" + bill.missing.join("、");
      world.log("narration", action.desc, bot.name);
      return true;
    }
    if (!treasury) bot.wallet -= bill.gold;
    reservedGold = bill.gold;
    const byBot = ((prog.contributedBy ??= {})[bot.id] ??= {});
    for (const { stack, count } of bill.takes) {
      stack.count -= count;
      byBot[stack.id] = (byBot[stack.id] ?? 0) + count;
      prog.contributed[stack.id] = (prog.contributed[stack.id] ?? 0) + count;
    }
    bot.bag = bot.bag.filter(i => i.count > 0);
    if (world.farm.chest) world.farm.chest = world.farm.chest.filter(i => i.count > 0);
  }
  let committedCount = 0;
  let itemName = data.itemName ?? "";
  let refundItems: Item[] = [];
  if (data.itemId && (data.count ?? 0) > 0) {
    const req = def.requirements.find((r) => r.id === data.itemId);
    if (req) {
      itemName = req.name;
      const needLeft = Math.max(0, req.need - (prog.contributed[req.id] ?? 0));
      committedCount = Math.min(data.count!, needLeft);
      const split = takeSubsetItems(reservedItems, committedCount);
      refundItems = split.excess;
      if (committedCount > 0) {
        prog.contributed[req.id] = (prog.contributed[req.id] ?? 0) + committedCount;
        const byBot = (prog.contributedBy ??= {});
        const botMats = (byBot[bot.id] ??= {});
        botMats[req.id] = (botMats[req.id] ?? 0) + committedCount;
      }
    } else {
      refundItems = reservedItems;
    }
  } else {
    refundItems = reservedItems;
  }

  if (refundItems.length > 0) {
    deliverLoot(world, bot, refundItems, `${def.name}多余材料退还`);
  }

  const goldBefore = Math.max(0, Math.floor(prog.goldContributed ?? 0));
  const goldNeedLeft = Math.max(0, def.goldCost - goldBefore);
  const usedGold = Math.min(reservedGold, goldNeedLeft);
  const refundGold = reservedGold - usedGold;
  if (usedGold > 0) {
    prog.goldContributed = goldBefore + usedGold;
    const goldBy = (prog.goldBy ??= {});
    goldBy[bot.id] = (goldBy[bot.id] ?? 0) + usedGold;
  }
  if (refundGold > 0) {
    bot.wallet += refundGold;
  }

  const materialsDone = def.requirements.every((r) => (prog.contributed[r.id] ?? 0) >= r.need);
  const goldDone = def.goldCost <= 0 || (prog.goldContributed ?? 0) >= def.goldCost;
  const doneNow = materialsDone && goldDone;
  if (doneNow) {
    const multiResident = isMultiResidentWorld(world);
    if (def.completionGoldReward && def.completionGoldReward > 0) {
      if (multiResident) {
        creditPublicTreasury(world, def.completionGoldReward, `镇建工程「${def.name}」完工酬金`, bot);
      } else {
        bot.wallet += def.completionGoldReward;
      }
    }
    prog.completedDay = world.day;
    state.lastCompletedProjectId = def.id;

    // 所有实际出过材料或出过工程款的居民统一获得一次 NPC 好感与感谢记忆（旧档无记录时回退到完工提交人）
    const participantIds = new Set<string>([
      ...Object.keys(prog.contributedBy ?? {}),
      ...Object.keys(prog.goldBy ?? {}),
    ]);
    const participants: Bot[] = [];
    for (const id of participantIds) {
      const member = world.bots.get(id);
      if (member) participants.push(member);
    }
    if (participants.length === 0) participants.push(bot);
    for (const member of participants) {
      for (const npcId of def.npcRewards) {
        boostNpcFriendship(world, npcId, member, 15);
      }
    }
    if (def.id === "rebuild_lighthouse" && state.seaTrapLevel < 1) {
      state.seaTrapLevel = 1;
    }
    if (def.id === "rebuild_clock_plaza") {
      state.bayTownTrophyAwarded = true;
      state.bayTownTrophyDisplayed = true;
    }
    if (def.id === "rebuild_library") {
      state.honoraryLibraryCard = true;
    }
    const completionMail = PROJECT_COMPLETION_MAILS[def.id];
    enqueueMail(world, {
      day: world.day + 1,
      fromId: completionMail.fromId,
      fromName: completionMail.fromName,
      subject: completionMail.subject,
      body: completionMail.body,
    });
    if (allFourProjectsCompleted(world) && !state.annexNoticeSent) {
      state.annexNoticeSent = true;
      enqueueMail(world, {
        day: world.day,
        fromId: "npc_11",
        fromName: "镇长奥古斯",
        subject: "关于开放『北方新田』扩建地契的正式通知",
        body: "随着海滩老灯塔、深水新码头、中心钟楼广场以及北高地石砖图书馆四大公共工程全部在你的襄助下圆满落成，市政厅正式向你开放「北方新田」扩建地契申购（一期 100,000 G 扩建 80 格，每期递增 200,000 G），请前往钟楼市政厅（town_hall）办理认购。",
      });
    }
    const rewardNote = def.completionGoldReward && def.completionGoldReward > 0 && multiResident
      ? `（${def.completionGoldReward} G 酬金已存入农场公共账户）`
      : "";
    const rosterText = participants.length > 1 ? `${participants.map((p) => p.name).join("、")}合力` : "";
    const text = `${rosterText}完成了镇建工程「${def.name}」：${def.rewardText}${rewardNote}`;
    action.desc = text;
    for (const member of participants) {
      remember(member, at, text, 9);
    }
    world.log("narration", text, participants.length === 1 ? bot.name : undefined);
    world.pushEvent({
      type: "town_project_done",
      category: "milestone",
      baseScore: 45,
      ...(participants.length === 1 ? { bot: bot.name, botId: bot.id } : {}),
      text,
    });
  } else if (committedCount > 0 || usedGold > 0) {
    const parts: string[] = [];
    if (committedCount > 0) parts.push(`${itemName}×${committedCount}`);
    if (usedGold > 0) parts.push(`工程款 ${usedGold} G`);
    const goldLeftNow = Math.max(0, def.goldCost - (prog.goldContributed ?? 0));
    const tail = materialsDone && goldLeftNow > 0 ? `（材料已齐，尚需筹款 ${goldLeftNow} G）` : "";
    const text = `向「${def.name}」提交了 ${parts.join(" + ")}${tail}`;
    action.desc = text;
    remember(bot, at, text, 6);
    world.log("action", text, bot.name);
  } else {
    const text = `到达「${def.name}」时所需物资与资金已齐，已退还多余预留`;
    action.desc = text;
    world.log("narration", text, bot.name);
  }

  return true;
}

import { catalogItem, resourceItem } from "../data/items.ts";
import type {
  Bot,
  Item,
  MineCombatReport,
  MineMonsterEncounter,
  MinePlaybackStep,
  Position,
  TownProjectsState,
  World,
  WorldTreeState,
} from "../types.ts";
import { botCombatStats, botGear, simulateTowerBattle, type MineDelveResolution } from "./mine.ts";
import { miningYieldMultiplier } from "./research.ts";
import { tryConsumeReviveElixir } from "./culinary.ts";

// ============================================================
// 森林世界树中空塔终局 DLC：
// - 奇异种子经图书馆鉴定后，于森林中心种植「世界树」
// - 在巡林员叶琳（森林木屋）以石英/木材/金币换取魔法培育素材「树灵培育剂」
// - 0 → 1 → 2 → 3 → 4 → 5+ 无限培育拔高，线性增幅战斗属性并阶段性解锁战斗技能
// - 2 阶起开放贯通海陆空的三层中空树塔（浅层浸水根窟 / 中层古木树心 / 深层云端树冠 + F13+ 无限穹顶）
// ============================================================

export const WORLD_TREE_POS: Position = { map: "forest", x: 35, y: 29 };
export const YELIN_NPC_ID = "npc_16";

export const CATALYST_EXCHANGE_COST = {
  gold: 2000,
  materials: { quartz: 3, wood: 20 } as Readonly<Record<string, number>>,
};

export type WorldTreeZone = "世界树·浸水根窟" | "世界树·古木树心" | "世界树·云端树冠";

export interface WorldTreeFloorDef {
  floor: number;
  name: string;
  zone: WorldTreeZone;
  danger: number;
  minPickaxe: 4 | 5 | 6;
  minutes: number;
  energy: number;
  bossId?: string;
  loot: ReadonlyArray<{ id: string; count: number }>;
}

export interface WorldTreeMonsterDef {
  id: string;
  name: string;
  zone: WorldTreeZone;
  isBoss: boolean;
  hp: number;
  atk: number;
  def: number;
  agi: number;
  damageType: "physical" | "elemental";
  skillName: string;
  skillDesc: string;
  dropId: "root_dew" | "world_tree_resin" | "lumen_feather";
  dropCount: number;
}

export const WORLD_TREE_MONSTERS: readonly WorldTreeMonsterDef[] = [
  {
    id: "root_serpent",
    name: "根须水蛇",
    zone: "世界树·浸水根窟",
    isBoss: false,
    hp: 62,
    atk: 26,
    def: 8,
    agi: 15,
    damageType: "physical",
    skillName: "水藤缠绕",
    skillDesc: "高速掠水缠击（考验身法与物理护甲）",
    dropId: "root_dew",
    dropCount: 1,
  },
  {
    id: "bog_mossling",
    name: "泥沼苔灵",
    zone: "世界树·浸水根窟",
    isBoss: false,
    hp: 68,
    atk: 27,
    def: 7,
    agi: 12,
    damageType: "elemental",
    skillName: "泥沼侵蚀",
    skillDesc: "释放水系沼泽元素冲击（受抗性抵御）",
    dropId: "root_dew",
    dropCount: 1,
  },
  {
    id: "boss_tide_root",
    name: "潮根守卫",
    zone: "世界树·浸水根窟",
    isBoss: true,
    hp: 138,
    atk: 34,
    def: 12,
    agi: 15,
    damageType: "elemental",
    skillName: "潮汐根击",
    skillDesc: "每 3 回合召唤地下潮涌重击（护戒抗性与世界树增益大幅降损）",
    dropId: "root_dew",
    dropCount: 3,
  },
  {
    id: "obsidian_beetle",
    name: "黑曜甲虫",
    zone: "世界树·古木树心",
    isBoss: false,
    hp: 94,
    atk: 36,
    def: 15,
    agi: 15,
    damageType: "physical",
    skillName: "黑曜冲撞",
    skillDesc: "依托黑曜甲壳发动沉重物理撞击",
    dropId: "world_tree_resin",
    dropCount: 1,
  },
  {
    id: "spore_moth",
    name: "孢子灯蛾",
    zone: "世界树·古木树心",
    isBoss: false,
    hp: 86,
    atk: 37,
    def: 11,
    agi: 18,
    damageType: "elemental",
    skillName: "荧光孢粉",
    skillDesc: "高速洒出灼亮孢粉脉冲",
    dropId: "world_tree_resin",
    dropCount: 1,
  },
  {
    id: "boss_ancient_stag",
    name: "古木岩鹿",
    zone: "世界树·古木树心",
    isBoss: true,
    hp: 185,
    atk: 43,
    def: 17,
    agi: 17,
    damageType: "physical",
    skillName: "琥珀角击",
    skillDesc: "古木枝角猛烈突刺（高防御与连击破甲克制）",
    dropId: "world_tree_resin",
    dropCount: 3,
  },
  {
    id: "cloud_falcon",
    name: "云翼风隼",
    zone: "世界树·云端树冠",
    isBoss: false,
    hp: 118,
    atk: 45,
    def: 15,
    agi: 22,
    damageType: "physical",
    skillName: "疾风俯冲",
    skillDesc: "极高敏捷的高空突袭",
    dropId: "lumen_feather",
    dropCount: 1,
  },
  {
    id: "lumen_wisp",
    name: "辉光星灵",
    zone: "世界树·云端树冠",
    isBoss: false,
    hp: 112,
    atk: 47,
    def: 14,
    agi: 20,
    damageType: "elemental",
    skillName: "星辉射线",
    skillDesc: "穿透性星辉元素光束",
    dropId: "lumen_feather",
    dropCount: 1,
  },
  {
    id: "boss_canopy_spirit",
    name: "树冠辉灵",
    zone: "世界树·云端树冠",
    isBoss: true,
    hp: 235,
    atk: 53,
    def: 19,
    agi: 21,
    damageType: "elemental",
    skillName: "辉光裁决",
    skillDesc: "周期降下云巅辉光裁决（需黑曜/辉金装备与世界树高阶培育）",
    dropId: "lumen_feather",
    dropCount: 3,
  },
];

const BASE_FLOORS: readonly WorldTreeFloorDef[] = [
  { floor: 1, name: "浸水根窟·浅滩", zone: "世界树·浸水根窟", danger: 13, minPickaxe: 4, minutes: 55, energy: 22, loot: [{ id: "deep_sea_ore", count: 2 }, { id: "gold_ore", count: 2 }, { id: "quartz", count: 2 }] },
  { floor: 2, name: "浸水根窟·盘根水廊", zone: "世界树·浸水根窟", danger: 14, minPickaxe: 4, minutes: 58, energy: 24, loot: [{ id: "deep_sea_ore", count: 3 }, { id: "gold_ore", count: 2 }, { id: "quartz", count: 3 }] },
  { floor: 3, name: "浸水根窟·潜流泉池", zone: "世界树·浸水根窟", danger: 15, minPickaxe: 4, minutes: 60, energy: 25, loot: [{ id: "deep_sea_ore", count: 3 }, { id: "gold_ore", count: 3 }, { id: "quartz", count: 3 }] },
  { floor: 4, name: "浸水根窟·潮根王庭", zone: "世界树·浸水根窟", danger: 16, minPickaxe: 4, minutes: 64, energy: 27, bossId: "boss_tide_root", loot: [{ id: "deep_sea_ore", count: 4 }, { id: "gold_ore", count: 3 }, { id: "quartz", count: 4 }] },
  { floor: 5, name: "古木树心·琥珀石壁", zone: "世界树·古木树心", danger: 17, minPickaxe: 5, minutes: 66, energy: 28, loot: [{ id: "obsidian_ore", count: 2 }, { id: "iron_ore", count: 4 }, { id: "quartz", count: 3 }] },
  { floor: 6, name: "古木树心·黑曜年轮", zone: "世界树·古木树心", danger: 18, minPickaxe: 5, minutes: 68, energy: 29, loot: [{ id: "obsidian_ore", count: 3 }, { id: "iron_ore", count: 4 }, { id: "quartz", count: 4 }] },
  { floor: 7, name: "古木树心·林脉石廊", zone: "世界树·古木树心", danger: 19, minPickaxe: 5, minutes: 70, energy: 30, loot: [{ id: "obsidian_ore", count: 3 }, { id: "iron_ore", count: 5 }, { id: "quartz", count: 4 }] },
  { floor: 8, name: "古木树心·古鹿圣坛", zone: "世界树·古木树心", danger: 20, minPickaxe: 5, minutes: 72, energy: 32, bossId: "boss_ancient_stag", loot: [{ id: "obsidian_ore", count: 4 }, { id: "iron_ore", count: 5 }, { id: "gold_ore", count: 3 }] },
  { floor: 9, name: "云端树冠·高枝风道", zone: "世界树·云端树冠", danger: 21, minPickaxe: 6, minutes: 74, energy: 33, loot: [{ id: "lumen_ore", count: 2 }, { id: "obsidian_ore", count: 2 }, { id: "gold_ore", count: 3 }] },
  { floor: 10, name: "云端树冠·辉光叶海", zone: "世界树·云端树冠", danger: 22, minPickaxe: 6, minutes: 76, energy: 34, loot: [{ id: "lumen_ore", count: 3 }, { id: "obsidian_ore", count: 2 }, { id: "gold_ore", count: 4 }] },
  { floor: 11, name: "云端树冠·星露云阶", zone: "世界树·云端树冠", danger: 23, minPickaxe: 6, minutes: 78, energy: 35, loot: [{ id: "lumen_ore", count: 3 }, { id: "obsidian_ore", count: 3 }, { id: "gold_ore", count: 4 }] },
  { floor: 12, name: "云端树冠·辉灵神座", zone: "世界树·云端树冠", danger: 24, minPickaxe: 6, minutes: 80, energy: 36, bossId: "boss_canopy_spirit", loot: [{ id: "lumen_ore", count: 4 }, { id: "obsidian_ore", count: 3 }, { id: "gold_ore", count: 5 }] },
];

export function worldTreeMaxFloorForStage(stage: number): number {
  const s = Math.max(0, Math.floor(stage));
  if (s < 2) return 0;
  if (s === 2) return 4;
  if (s === 3) return 8;
  if (s === 4) return 12;
  return 12 + (s - 4) * 3;
}

export function worldTreeFloorDef(floor: number): WorldTreeFloorDef | undefined {
  if (!Number.isInteger(floor) || floor < 1) return undefined;
  if (floor <= BASE_FLOORS.length) return BASE_FLOORS[floor - 1];
  const extra = floor - 12;
  const isBoss = floor % 3 === 0;
  return {
    floor,
    name: `云端树冠·第 ${floor} 层穹顶`,
    zone: "世界树·云端树冠",
    danger: 24 + extra,
    minPickaxe: 6,
    minutes: Math.min(95, 80 + Math.floor(extra / 2) * 2),
    energy: Math.min(48, 36 + Math.floor(extra / 2)),
    ...(isBoss ? { bossId: "boss_canopy_spirit" } : {}),
    loot: [
      { id: "lumen_ore", count: 4 + Math.floor(extra / 2) },
      { id: "obsidian_ore", count: 3 + Math.floor(extra / 3) },
      { id: "gold_ore", count: 5 + Math.floor(extra / 3) },
    ],
  };
}

export function defaultWorldTreeState(): WorldTreeState {
  return {
    planted: false,
    stage: 0,
    totalNurtures: 0,
  };
}

export function normalizeWorldTreeState(raw: unknown): WorldTreeState {
  if (!raw || typeof raw !== "object") return defaultWorldTreeState();
  const r = raw as Partial<WorldTreeState>;
  const planted = Boolean(r.planted);
  const stage = typeof r.stage === "number" && Number.isInteger(r.stage) && r.stage >= 0 ? r.stage : 0;
  const totalNurtures = typeof r.totalNurtures === "number" && Number.isInteger(r.totalNurtures) && r.totalNurtures >= 0
    ? r.totalNurtures : 0;
  return {
    planted,
    stage: planted ? stage : 0,
    ...(typeof r.plantedDay === "number" ? { plantedDay: r.plantedDay } : {}),
    totalNurtures,
  };
}

export function ensureWorldTree(world: { townProjects?: TownProjectsState }): WorldTreeState {
  const tp = (world.townProjects ??= {
    projects: {
      rebuild_lighthouse: { contributed: {} },
      rebuild_pier: { contributed: {} },
      rebuild_clock_plaza: { contributed: {} },
      rebuild_library: { contributed: {} },
    },
    seaTrapLevel: 0,
    seaTrapCatch: [],
    freshwaterBlueprintDone: false,
    lakeBeaconDone: false,
    lakeTrapLevel: 0,
    lakeTrapCatch: [],
    hakePurchasedKeys: [],
    farmAnnexLevel: 0,
    libraryAppraisals: [],
  });
  return (tp.worldTree ??= defaultWorldTreeState());
}

export interface WorldTreeNurtureCost {
  nextStage: number;
  title: string;
  gold: number;
  materials: Readonly<Record<string, number>>;
}

export function worldTreeNurtureCost(currentStage: number): WorldTreeNurtureCost {
  const stage = Math.max(0, Math.floor(currentStage));
  if (stage === 0) {
    return {
      nextStage: 1,
      title: "初生灵木（世界树破土成形）",
      gold: 2000,
      materials: { world_tree_catalyst: 1, wood: 30 },
    };
  }
  if (stage === 1) {
    return {
      nextStage: 2,
      title: "成型古木（开启浅层·浸水根窟 F1–4 + 技能「根系汲取」）",
      gold: 5000,
      materials: { world_tree_catalyst: 2, pressurized_copper_bar: 2, red_brick: 20 },
    };
  }
  if (stage === 2) {
    return {
      nextStage: 3,
      title: "参天世界树（开启中层·古木树心 F5–8）",
      gold: 10000,
      materials: { world_tree_catalyst: 3, pressurized_copper_bar: 3, root_dew: 4 },
    };
  }
  if (stage === 3) {
    return {
      nextStage: 4,
      title: "云端通天（开启深层·云端树冠 F9–12 + 技能「树心重击」）",
      gold: 20000,
      materials: { world_tree_catalyst: 4, obsidian_alloy: 3, world_tree_resin: 4 },
    };
  }
  const k = stage - 3;
  const nextStage = stage + 1;
  return {
    nextStage,
    title: `无限穹顶·第 ${nextStage} 阶（开放至第 ${worldTreeMaxFloorForStage(nextStage)} 层${nextStage === 6 ? " + 技能「穹顶辉佑」" : ""}）`,
    gold: 20000 + k * 10000,
    materials: {
      world_tree_catalyst: 3 + k,
      lumen_gold_bar: 2,
      lumen_feather: 2 + k,
    },
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function scaleMonster(base: WorldTreeMonsterDef, floor: number): WorldTreeMonsterDef {
  if (floor <= 12) return base;
  const extra = floor - 12;
  return {
    ...base,
    hp: base.hp + extra * (base.isBoss ? 18 : 10),
    atk: base.atk + extra * 2,
    def: base.def + Math.floor(extra * 0.8),
    agi: base.agi + Math.floor(extra * 0.6),
  };
}

export function rollWorldTreeMonsters(floor: number, day: number, botId: string): WorldTreeMonsterDef[] {
  const def = worldTreeFloorDef(floor)!;
  const pool = WORLD_TREE_MONSTERS.filter((m) => m.zone === def.zone && !m.isBoss);
  const h = hashSeed(`wt:${botId}:${day}:${floor}`);
  const count = floor >= 7 ? 3 : 2;
  const result: WorldTreeMonsterDef[] = [];
  for (let i = 0; i < count; i++) {
    result.push(scaleMonster(pool[(h + i) % pool.length]!, floor));
  }
  if (def.bossId) {
    const boss = WORLD_TREE_MONSTERS.find((m) => m.id === def.bossId);
    if (boss) result.push(scaleMonster(boss, floor));
  }
  return result;
}

export function resolveWorldTreeClimb(
  bot: Pick<Bot, "id" | "gear" | "maxMineFloor" | "combatBuff" | "hp" | "research"> & Partial<Pick<Bot, "bag" | "foodBuff" | "drinkBuff" | "medicineBuff">>,
  floor: number,
  day: number,
  time: number,
  worldTreeStage: number,
  allowPassiveRevive = true,
): MineDelveResolution {
  const def = worldTreeFloorDef(floor)!;
  const gear = botGear(bot);
  const stats = botCombatStats(bot, day, worldTreeStage);
  const monsters = rollWorldTreeMonsters(floor, day, bot.id);

  const hpBefore = Math.round(bot.hp);
  let curHp = hpBefore;
  const encounters: MineMonsterEncounter[] = [];
  const playback: MinePlaybackStep[] = [
    { kind: "enter", label: `踏入世界树·${def.name}`, detail: `${def.zone}（危险度 ${def.danger}）` },
  ];
  const dropCounts = new Map<string, number>();

  for (const mon of monsters) {
    if (curHp <= 0) break;
    const res = simulateTowerBattle(stats, curHp, mon);
    curHp = res.hpAfter;
    const dropLabel = res.won ? `${catalogItem(mon.dropId)?.name ?? mon.dropId}×${mon.dropCount}` : undefined;
    if (res.won) {
      dropCounts.set(mon.dropId, (dropCounts.get(mon.dropId) ?? 0) + mon.dropCount);
    }
    encounters.push({
      id: mon.id,
      name: mon.name,
      isBoss: mon.isBoss,
      hp: mon.hp,
      atk: mon.atk,
      def: mon.def,
      agi: mon.agi,
      damageType: mon.damageType,
      skillName: mon.skillName,
      rounds: res.rounds,
      hpLost: res.hpLost,
      won: res.won,
      skillsTriggered: res.skillsTriggered,
      ...(dropLabel ? { drop: dropLabel } : {}),
    });
    playback.push({
      kind: mon.isBoss ? "boss" : "combat",
      label: `${res.won ? "击败" : "不敌"}${mon.isBoss ? "守层首领 " : ""}${mon.name}`,
      detail: `${res.rounds} 回合${res.skillsTriggered.length ? ` · 触发${res.skillsTriggered.join("、")}` : ""} · 损血 ${res.hpLost}`,
      hpDelta: -res.hpLost,
    });
  }

  if (curHp > 0) {
    const hazard = Math.max(2, Math.floor(def.danger / 2) + 1 - gear.armorLevel);
    const hazardLoss = Math.min(curHp, Math.max(1, hazard));
    curHp = Math.max(0, curHp - hazardLoss);
    const envLabel = def.zone === "世界树·浸水根窟" ? "采集根窟伴生深海原矿" : def.zone === "世界树·古木树心" ? "开采树心黑曜石矿脉" : "开采云端辉石晶簇";
    playback.push({
      kind: "mine",
      label: envLabel,
      detail: `树塔灵压消耗 ${hazardLoss} 点生命`,
      hpDelta: -hazardLoss,
    });
  }

  let revivedByElixir = false;
  if (curHp <= 0 && allowPassiveRevive && bot.bag && tryConsumeReviveElixir({ bag: bot.bag })) {
    revivedByElixir = true;
    curHp = 50;
    playback.push({
      kind: "loot",
      label: "辉羽复苏剂自动生效",
      detail: "濒死免晕，恢复 50 点生命并安全撤离",
      hpDelta: 50,
    });
  }

  const victory = curHp > 0 && encounters.every((e) => e.won);
  const lootItems: Item[] = [];

  if (victory) {
    const yieldMult = miningYieldMultiplier(bot);
    for (const entry of def.loot) {
      const count = yieldMult > 1 ? Math.ceil(entry.count * yieldMult) : entry.count;
      lootItems.push(resourceItem(entry.id, count).item);
    }
    for (const [id, count] of dropCounts) {
      lootItems.push(resourceItem(id, count).item);
    }
    playback.push({ kind: "loot", label: "世界树战利品", detail: lootItems.map((i) => `${i.name}×${i.count}`).join("、") });
    playback.push({ kind: "exit", label: `安然撤离中空塔第 ${floor} 层` });
  } else if (revivedByElixir) {
    for (const [id, count] of dropCounts) {
      lootItems.push(resourceItem(id, count).item);
    }
    playback.push({ kind: "exit", label: `凭辉羽复苏剂免晕撤离中空塔第 ${floor} 层（剩余 50 HP）` });
  } else {
    playback.push({ kind: "faint", label: "在树塔中力竭昏迷，被巡林员护送回农舍" });
  }

  const totalHpLost = Math.max(0, hpBefore - curHp);
  const monsterText = encounters.map((e) => `${e.name}(${e.won ? `胜/-${e.hpLost}HP` : "败"})`).join("、");
  const gained = (victory || revivedByElixir) ? lootItems.map((i) => `${i.name}×${i.count}`) : [];
  const summary = victory
    ? `通关世界树中空塔第 ${floor} 层（${def.name}）：遭遇 ${monsterText}，共损血 ${totalHpLost}（剩余 ${curHp} HP），带回 ${gained.join("、")}`
    : revivedByElixir
      ? `在世界树中空塔第 ${floor} 层（${def.name}）濒死时触发辉羽复苏剂免晕撤离（剩余 50 HP）`
      : `在世界树中空塔第 ${floor} 层（${def.name}）遭遇 ${monsterText} 时重伤昏迷`;

  return {
    report: {
      day,
      time,
      floor,
      floorName: def.name,
      zone: def.zone,
      victory,
      hpBefore,
      hpAfter: curHp,
      totalHpLost,
      encounters,
      gained,
      summary,
      playback,
    },
    lootItems,
    droppedStrangeSeed: false,
    ...(revivedByElixir ? { revivedByElixir } : {}),
  };
}

export function previewWorldTreeFloor(
  bot: Pick<Bot, "id" | "gear" | "maxMineFloor" | "combatBuff" | "hp" | "research"> & Partial<Pick<Bot, "foodBuff" | "drinkBuff" | "medicineBuff">>,
  floor: number,
  day: number,
  worldTreeStage: number,
) {
  const stats = botCombatStats(bot, day, worldTreeStage);
  const resolved = resolveWorldTreeClimb(bot, floor, day, 0, worldTreeStage, false);
  return {
    stats,
    monsters: rollWorldTreeMonsters(floor, day, bot.id),
    predictedHpLoss: resolved.report.totalHpLost,
    predictedHpAfter: resolved.report.hpAfter,
    predictedVictory: resolved.report.victory,
    encounters: resolved.report.encounters,
  };
}

export function worldTreeSkillsForStage(stage: number): string[] {
  const skills: string[] = [];
  if (stage >= 2) skills.push("根系汲取（每回合受到伤害后回复 +2 HP）");
  if (stage >= 4) skills.push("树心重击（每 3 回合额外造成 50% 攻击穿透伤害）");
  if (stage >= 6) skills.push("穹顶辉佑（首回合壁垒减伤翻倍，胜利额外回复 +6 HP）");
  return skills;
}

export function worldTreeSummary(world: Pick<World, "townProjects">) {
  const appraised = world.townProjects?.libraryAppraisals?.includes("strange_seed") ?? false;
  const wt = world.townProjects?.worldTree;
  if (!wt?.planted) {
    return {
      planted: false,
      appraised,
    };
  }
  const nextNurture = worldTreeNurtureCost(wt.stage);
  return {
    planted: true,
    appraised: true,
    stage: wt.stage,
    ...(wt.plantedDay !== undefined ? { plantedDay: wt.plantedDay } : {}),
    totalNurtures: wt.totalNurtures,
    maxTowerFloor: worldTreeMaxFloorForStage(wt.stage),
    bonuses: {
      atk: wt.stage * 3,
      def: wt.stage * 2,
      agi: wt.stage * 1,
      res: wt.stage * 3,
      skills: worldTreeSkillsForStage(wt.stage),
    },
    nextNurture,
  };
}

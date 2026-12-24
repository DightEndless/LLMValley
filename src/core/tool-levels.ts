import type { Bot, ToolLevels } from "../types.ts";

export type ToolTier = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type ToolId = keyof ToolLevels;

export const DEFAULT_TOOL_LEVELS: Readonly<Required<ToolLevels>> = {
  wateringCan: 1,
  hoe: 1,
  pickaxe: 1,
  fishingRod: 1,
  axe: 1,
};

export function clampToolTier(level: number | undefined): ToolTier {
  if (level === 2 || level === 3 || level === 4 || level === 5 || level === 6 || level === 7) return level;
  return 1;
}

export function toolLevel(bot: Pick<Bot, "tools">, tool: ToolId): ToolTier {
  return clampToolTier(bot.tools?.[tool]);
}

// ============================================================
// 1. 水壶（三维度：蓄水量 / 省体力 / 浇水速度，3 维度 × 2 轮主升）
// ============================================================

export interface WateringCanSpec {
  capacity: number;
  energyPerTile: number;
  minutesPerTile: number;
  highlight: string;
}

export const WATERING_CAN_SPECS: Readonly<Record<ToolTier, WateringCanSpec>> = {
  1: { capacity: 10, energyPerTile: 2.00, minutesPerTile: 1.00, highlight: "初始水壶（蓄水 10 格、每格 2 体力 / 1 分）" },
  2: { capacity: 20, energyPerTile: 1.85, minutesPerTile: 1.00, highlight: "主升蓄水量 10→20 格，微降体力" },
  3: { capacity: 20, energyPerTile: 1.30, minutesPerTile: 0.90, highlight: "主升省体力 1.85→1.30/格，微提速度" },
  4: { capacity: 24, energyPerTile: 1.20, minutesPerTile: 0.60, highlight: "主升浇水速度 0.90→0.60 分/格，蓄水微增至 24 格" },
  5: { capacity: 50, energyPerTile: 1.05, minutesPerTile: 0.55, highlight: "主升蓄水量 24→50 格，整片大田少补水" },
  6: { capacity: 50, energyPerTile: 0.60, minutesPerTile: 0.50, highlight: "主升省体力 1.05→0.60/格" },
  7: { capacity: 100, energyPerTile: 0.50, minutesPerTile: 0.25, highlight: "主升速度至 0.25 分/格，蓄水增至 100 格" },
};

export const WATER_CISTERN_ENERGY_DISCOUNT = 0.25;
export const WATER_REFILL_MINUTES_POND = 6;
export const WATER_REFILL_MINUTES_CISTERN = 2;

export function wateringCanSpec(level: ToolTier): WateringCanSpec {
  return WATERING_CAN_SPECS[level];
}

export function wateringWorkEnergy(count: number, level: ToolTier, hasCistern = false): number {
  if (count <= 0) return 0;
  const spec = WATERING_CAN_SPECS[level];
  const perTile = Math.max(0.25, spec.energyPerTile - (hasCistern ? WATER_CISTERN_ENERGY_DISCOUNT : 0));
  return Math.round(count * perTile * 100) / 100;
}

export function wateringWorkTime(
  count: number,
  level: ToolTier,
  hasCistern = false,
): { totalMinutes: number; workMinutes: number; refills: number; refillMinutes: number } {
  if (count <= 0) return { totalMinutes: 0, workMinutes: 0, refills: 0, refillMinutes: 0 };
  const spec = WATERING_CAN_SPECS[level];
  const workMinutes = Math.max(1, Math.round(count * spec.minutesPerTile));
  const refills = Math.floor((count - 1) / spec.capacity);
  const perRefill = hasCistern ? WATER_REFILL_MINUTES_CISTERN : WATER_REFILL_MINUTES_POND;
  const refillMinutes = refills * perRefill;
  return { totalMinutes: workMinutes + refillMinutes, workMinutes, refills, refillMinutes };
}

// ============================================================
// 2. 锄头（三维度：省体力 / 开垦速度 / 翻土副产，预留探林寻宝联动）
// ============================================================

export interface HoeSpec {
  energyPerTile: number;
  minutesPerTile: number;
  byproductChance: number;
  byproductPool: readonly string[];
  highlight: string;
}

export const HOE_DAILY_BYPRODUCT_CAP = 10;

export const HOE_SPECS: Readonly<Record<ToolTier, HoeSpec>> = {
  1: { energyPerTile: 2.00, minutesPerTile: 2.00, byproductChance: 0,    byproductPool: [], highlight: "初始锄头（每格 2 体力 / 2 分）" },
  2: { energyPerTile: 1.40, minutesPerTile: 1.85, byproductChance: 0.05, byproductPool: ["clay", "bait_worm"], highlight: "主升省体力 2.0→1.40/格，初具 5% 翻土副产" },
  3: { energyPerTile: 1.30, minutesPerTile: 1.25, byproductChance: 0.08, byproductPool: ["clay", "stone", "bait_worm"], highlight: "主升开垦速度 1.85→1.25 分/格" },
  4: { energyPerTile: 1.15, minutesPerTile: 1.15, byproductChance: 0.20, byproductPool: ["clay", "stone", "bait_worm", "copper_ore"], highlight: "主升翻土收获至 20%（含黏土/鱼饵/铜矿）" },
  5: { energyPerTile: 0.75, minutesPerTile: 1.00, byproductChance: 0.22, byproductPool: ["clay", "stone", "bait_worm", "copper_ore", "iron_ore"], highlight: "主升省体力 1.15→0.75/格，副产新增铁矿" },
  6: { energyPerTile: 0.65, minutesPerTile: 0.60, byproductChance: 0.25, byproductPool: ["clay", "bait_worm", "copper_ore", "iron_ore", "quartz"], highlight: "主升开垦速度至 0.60 分/格，副产新增石英" },
  7: { energyPerTile: 0.50, minutesPerTile: 0.50, byproductChance: 0.40, byproductPool: ["clay", "bait_worm", "iron_ore", "quartz", "gold_ore"], highlight: "主升翻土收获至 40%（偏石英/金矿/鱼饵）" },
};

export function hoeSpec(level: ToolTier): HoeSpec {
  return HOE_SPECS[level];
}

export function hoeWorkEnergy(count: number, level: ToolTier): number {
  if (count <= 0) return 0;
  return Math.round(count * HOE_SPECS[level].energyPerTile * 100) / 100;
}

export function hoeWorkMinutes(count: number, level: ToolTier): number {
  if (count <= 0) return 0;
  return Math.max(1, Math.round(count * HOE_SPECS[level].minutesPerTile));
}

/** 兼容旧调用签名（用于水壶或锄头基础田间能耗计算；水壶建议优先使用 wateringWorkEnergy）。 */
export function fieldWorkEnergy(count: number, level: ToolTier, discount = 0): number {
  if (count <= 0) return 0;
  const spec = WATERING_CAN_SPECS[level];
  const perTile = Math.max(0.25, spec.energyPerTile - discount);
  return Math.round(count * perTile * 100) / 100;
}

// ============================================================
// 3. 镐（三维度：省体力 / 产出 / 速度）
// ============================================================

export interface PickaxeSpec {
  openMineEnergy: number;
  delveEnergyMult: number;
  openMineralBonus: number;
  openStoneBonus: number;
  delveLootMult: number;
  speedMult: number;
  farmRockEnergy: number;
  farmRockStone: number;
  highlight: string;
}

export const PICKAXE_SPECS: Readonly<Record<ToolTier, PickaxeSpec>> = {
  1: { openMineEnergy: 8, delveEnergyMult: 1.00, openMineralBonus: 0, openStoneBonus: 0,  delveLootMult: 1.00, speedMult: 1.00, farmRockEnergy: 6, farmRockStone: 3, highlight: "初始矿镐，可进浅岩铜脉区" },
  2: { openMineEnergy: 5, delveEnergyMult: 0.88, openMineralBonus: 1, openStoneBonus: 3,  delveLootMult: 1.00, speedMult: 0.95, farmRockEnergy: 5, farmRockStone: 4, highlight: "浅岩采矿更省力；主升省体力（露天 8→5、矿洞 -12%）" },
  3: { openMineEnergy: 5, delveEnergyMult: 0.85, openMineralBonus: 2, openStoneBonus: 6,  delveLootMult: 1.15, speedMult: 0.95, farmRockEnergy: 4, farmRockStone: 5, highlight: "本人击败前区守卫后可换乘下一矿区；主升产出（露天 +2、矿洞矿石 ×1.15）" },
  4: { openMineEnergy: 4, delveEnergyMult: 0.82, openMineralBonus: 3, openStoneBonus: 9,  delveLootMult: 1.15, speedMult: 0.82, farmRockEnergy: 3, farmRockStone: 6, highlight: "主升速度（挖矿/下井耗时 -18%）" },
  5: { openMineEnergy: 2, delveEnergyMult: 0.70, openMineralBonus: 4, openStoneBonus: 12, delveLootMult: 1.20, speedMult: 0.80, farmRockEnergy: 2, farmRockStone: 7, highlight: "主升省体力（露天 2、矿洞 -30%）" },
  6: { openMineEnergy: 2, delveEnergyMult: 0.68, openMineralBonus: 6, openStoneBonus: 18, delveLootMult: 1.40, speedMult: 0.78, farmRockEnergy: 2, farmRockStone: 8, highlight: "主升产出（矿洞矿石 ×1.40）" },
  7: { openMineEnergy: 1, delveEnergyMult: 0.60, openMineralBonus: 8, openStoneBonus: 24, delveLootMult: 1.50, speedMult: 0.68, farmRockEnergy: 1, farmRockStone: 9, highlight: "终局辉金镐：耗时 -32%、矿洞省体 40%、矿石 ×1.50" },
};

export function pickaxeSpec(level: ToolTier): PickaxeSpec {
  return PICKAXE_SPECS[level];
}

export function pickaxeDelveEnergy(baseEnergy: number, level: ToolTier): number {
  return Math.max(1, Math.round(baseEnergy * PICKAXE_SPECS[level].delveEnergyMult));
}

export function pickaxeWorkMinutes(baseMinutes: number, level: ToolTier): number {
  return Math.max(1, Math.round(baseMinutes * PICKAXE_SPECS[level].speedMult));
}

// ============================================================
// 4. 钓竿（保留 2/3 级稀鱼解锁；三维度：咬钩 / 防脱钩 / 大鱼与稀鱼星级）
// ============================================================

export interface FishingRodSpec {
  biteBonus: number;
  landingBonus: number;
  rareWeightBonus: number;
  sizeFloorLift: number;
  extraStarChance: number;
  highlight: string;
}

export const FISHING_ROD_SPECS: Readonly<Record<ToolTier, FishingRodSpec>> = {
  1: { biteBonus: 0,    landingBonus: 0,    rareWeightBonus: 0,    sizeFloorLift: 0,    extraStarChance: 0,    highlight: "初始钓竿" },
  2: { biteBonus: 0.08, landingBonus: 0.03, rareWeightBonus: 0,    sizeFloorLift: 0,    extraStarChance: 0,    highlight: "解锁 2 级稀有鱼；主升咬钩率 +8%" },
  3: { biteBonus: 0.10, landingBonus: 0.15, rareWeightBonus: 0,    sizeFloorLift: 0.10, extraStarChance: 0,    highlight: "解锁 3 级稀有鱼；主升防脱钩 +15%，鱼体略大" },
  4: { biteBonus: 0.12, landingBonus: 0.18, rareWeightBonus: 0.12, sizeFloorLift: 0.25, extraStarChance: 0.20, highlight: "主升稀鱼权重 +12%、大鱼尺寸抬升 25%、20% 概率 +1 星" },
  5: { biteBonus: 0.20, landingBonus: 0.20, rareWeightBonus: 0.15, sizeFloorLift: 0.25, extraStarChance: 0.20, highlight: "主升咬钩率至 +20%，有效对冲钓点鱼口衰减" },
  6: { biteBonus: 0.22, landingBonus: 0.32, rareWeightBonus: 0.18, sizeFloorLift: 0.40, extraStarChance: 0.35, highlight: "主升防脱钩至 +32%，大鱼抬升 40%、35% 概率 +1 星" },
  7: { biteBonus: 0.25, landingBonus: 0.35, rareWeightBonus: 0.30, sizeFloorLift: 0.55, extraStarChance: 0.50, highlight: "终局辉金竿：稀鱼权重 +30%、大鱼抬升 55%、50% 概率 +1 星" },
};

export function fishingRodSpec(level: number | undefined): FishingRodSpec {
  return FISHING_ROD_SPECS[clampToolTier(level)];
}

// ============================================================
// 5. 斧头（正式接入铁匠铺升级；三维度：省体力 / 产量 / 速度）
// ============================================================

export interface AxeSpec {
  farmTreeEnergy: number;
  farmTreeMinutes: number;
  farmWood: number;
  forestWoodBonus: number;
  seedDrops: number;
  forestMinutes: number;
  forestEnergy: number;
  highlight: string;
}

export const AXE_SPECS: Readonly<Record<ToolTier, AxeSpec>> = {
  1: { farmTreeEnergy: 7, farmTreeMinutes: 10, farmWood: 7,  forestWoodBonus: 0,  seedDrops: 1, forestMinutes: 15, forestEnergy: 3, highlight: "初始斧头（成树 7 体力 / 10 分 / 7 木）" },
  2: { farmTreeEnergy: 5, farmTreeMinutes: 9,  farmWood: 8,  forestWoodBonus: 2,  seedDrops: 1, forestMinutes: 14, forestEnergy: 3, highlight: "主升省体力（成树 7→5），微增木材" },
  3: { farmTreeEnergy: 5, farmTreeMinutes: 9,  farmWood: 11, forestWoodBonus: 8,  seedDrops: 2, forestMinutes: 14, forestEnergy: 3, highlight: "主升产量（成树 11 木、双倍树种、森林 +8 木）" },
  4: { farmTreeEnergy: 4, farmTreeMinutes: 6,  farmWood: 12, forestWoodBonus: 10, seedDrops: 2, forestMinutes: 10, forestEnergy: 3, highlight: "主升砍伐速度（成树 9→6 分、森林 14→10 分）" },
  5: { farmTreeEnergy: 2, farmTreeMinutes: 6,  farmWood: 13, forestWoodBonus: 12, seedDrops: 2, forestMinutes: 10, forestEnergy: 2, highlight: "主升省体力（成树 2、森林伐木 2）" },
  6: { farmTreeEnergy: 2, farmTreeMinutes: 5,  farmWood: 17, forestWoodBonus: 20, seedDrops: 3, forestMinutes: 9,  forestEnergy: 2, highlight: "主升产量（成树 17 木、三倍树种、森林 +20 木）" },
  7: { farmTreeEnergy: 1, farmTreeMinutes: 3,  farmWood: 19, forestWoodBonus: 24, seedDrops: 3, forestMinutes: 6,  forestEnergy: 1, highlight: "主升速度（成树 3 分、森林 6 分、最低体力 1）" },
};

export function axeSpec(level: ToolTier): AxeSpec {
  return AXE_SPECS[level];
}

export function toolUpgradeHighlight(tool: ToolId, nextLevel: ToolTier): string {
  switch (tool) {
    case "wateringCan": return WATERING_CAN_SPECS[nextLevel].highlight;
    case "hoe": return HOE_SPECS[nextLevel].highlight;
    case "pickaxe": return PICKAXE_SPECS[nextLevel].highlight;
    case "fishingRod": return FISHING_ROD_SPECS[nextLevel].highlight;
    case "axe": return AXE_SPECS[nextLevel].highlight;
  }
}

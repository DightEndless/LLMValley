import type { FertilizerKind, Plot, Season } from "../types.ts";

// ============================================================
// 肥料体系（基础直购 / 高级合成，随时可施，持续 28 天跨季保留）
// 与农田自种高星牧草
// ============================================================

export const FERTILIZER_DURATION_DAYS = 28;

export interface FertilizerDef {
  id: FertilizerKind;
  name: string;
  aliases: readonly string[];
  tier: "basic" | "high";
  buyPrice?: number;
  starBonus: number;
  speedRate: number;
  minDaysSaved: number;
  craftYield?: number;
  craftMaterials?: Readonly<Record<string, number>>;
  desc: string;
}

export const FERTILIZER_DEFS: readonly FertilizerDef[] = [
  {
    id: "fert_quality_basic",
    name: "基础沃土肥",
    aliases: ["基础沃土肥", "沃土肥", "基础品质肥", "fert_quality_basic"],
    tier: "basic",
    buyPrice: 40,
    starBonus: 1,
    speedRate: 0,
    minDaysSaved: 0,
    desc: "随时可撒于已耕地块（持续 28 天且不随换季清空），收获作物与牧草 +1 星",
  },
  {
    id: "fert_speed_basic",
    name: "基础催熟肥",
    aliases: ["基础催熟肥", "催熟肥", "基础加速肥", "fert_speed_basic"],
    tier: "basic",
    buyPrice: 45,
    starBonus: 0,
    speedRate: 0.25,
    minDaysSaved: 1,
    desc: "随时可撒于已耕地块（持续 28 天且不随换季清空），生长所需天数缩短约 25%（至少省 1 天）",
  },
  {
    id: "fert_quality_high",
    name: "高级沃土肥",
    aliases: ["高级沃土肥", "高级品质肥", "fert_quality_high"],
    tier: "high",
    starBonus: 2,
    speedRate: 0,
    minDaysSaved: 0,
    craftYield: 2,
    craftMaterials: { fert_quality_basic: 1, root_dew: 1 },
    desc: "由基础沃土肥×1 + 树根润露×1 合成 2 份；收获作物与牧草 +2 星（持续 28 天）",
  },
  {
    id: "fert_speed_high",
    name: "高级催熟肥",
    aliases: ["高级催熟肥", "高级加速肥", "fert_speed_high"],
    tier: "high",
    starBonus: 0,
    speedRate: 0.45,
    minDaysSaved: 2,
    craftYield: 2,
    craftMaterials: { fert_speed_basic: 1, world_tree_resin: 1 },
    desc: "由基础催熟肥×1 + 世界树树脂×1 合成 2 份；生长天数缩短约 45%（至少省 2 天，持续 28 天）",
  },
];

export const FODDER_GRASS_DEF = {
  id: "fodder_grass",
  name: "牧草",
  seedName: "牧草种子",
  buyPrice: 15,
  growDays: 2,
  harvestCount: 4,
  seasons: ["spring", "summer", "autumn"] as readonly Season[],
} as const;

export function findFertilizerDef(query: string): FertilizerDef | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return FERTILIZER_DEFS.find((d) =>
    d.id === q || d.name.toLowerCase() === q || d.aliases.some((a) => a.toLowerCase() === q));
}

export function isFodderSeedQuery(query: string): boolean {
  const q = query.trim().toLowerCase();
  return ["牧草种子", "牧草", "fodder_grass", "fodder_seed", "grass_seed"].includes(q);
}

export function isFertilizerActive(plot: Pick<Plot, "fertilizer">, day: number): boolean {
  return Boolean(plot.fertilizer && plot.fertilizer.expiresDay >= day);
}

export function plotQualityBonus(plot: Pick<Plot, "fertilizer">, day: number): number {
  if (!isFertilizerActive(plot, day)) return 0;
  return FERTILIZER_DEFS.find((d) => d.id === plot.fertilizer!.kind)?.starBonus ?? 0;
}

export function effectiveGrowDays(baseGrowDays: number, plot: Pick<Plot, "fertilizer">, day: number): number {
  if (!isFertilizerActive(plot, day)) return baseGrowDays;
  const def = FERTILIZER_DEFS.find((d) => d.id === plot.fertilizer!.kind);
  if (!def || def.speedRate <= 0) return baseGrowDays;
  const saved = Math.max(def.minDaysSaved, Math.floor(baseGrowDays * def.speedRate));
  return Math.max(1, baseGrowDays - saved);
}

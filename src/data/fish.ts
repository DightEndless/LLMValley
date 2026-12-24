import { MINUTES_PER_DAY, type Item, type Season, type WeatherType } from "../types.ts";
import { BAIT_BITE_BONUS, type FishingBait } from "./items.ts";
import type { WaterfrontId } from "./waterfront.ts";
import { fishingRodSpec } from "../core/tool-levels.ts";

export type FishingDepth = "shallow" | "deep";
export type FishingTechnique = "steady" | "quick";
export interface FishingSetup {
  depth: FishingDepth;
  technique: FishingTechnique;
  rodLevel: number;
  bait?: FishingBait;
  fishingBiteBonus?: number;
  rareFishBonus?: number;
  spotPenalty?: number;
}

export const FISH_SPOT_DECAY_TIERS = [0, 0.24, 0.48] as const;
export const FISH_BITE_CHANCE_FLOOR = 0.12;

/**
 * 按存档人数 x 计算某钓点下一竿（第 priorCasts + 1 竿）的鱼群活跃度衰减：
 * - 第 1..x 竿（0 梯）：0%（正常）
 * - 第 x+1..2x 竿（1 梯）：-24%
 * - 第 2x+1 竿起（2 梯）：-48% 封顶
 */
export function fishingSpotDecay(priorCasts: number, residentCount: number): {
  tier: 0 | 1 | 2;
  penalty: number;
  freeCasts: number;
} {
  const x = Math.max(1, Math.floor(residentCount));
  const prior = Math.max(0, Math.floor(priorCasts));
  const tier = (prior < x ? 0 : prior < 2 * x ? 1 : 2) as 0 | 1 | 2;
  return { tier, penalty: FISH_SPOT_DECAY_TIERS[tier], freeCasts: x };
}

interface Fish {
  id: string;
  name: string;
  water: WaterfrontId;
  tier: "common" | "uncommon" | "rare";
  depth: FishingDepth;
  preferredTechnique: FishingTechnique;
  minRodLevel: 1 | 2 | 3;
  preferredBait?: FishingBait;
  requiresBait?: boolean;
  price: number;
  chance: number;
  size: readonly [number, number];
  seasons?: readonly Season[];
  hours?: readonly [number, number];
  weather?: readonly WeatherType[];
}

const shallow = { tier: "common", depth: "shallow", minRodLevel: 1 } as const;
const deep = { tier: "uncommon", depth: "deep", minRodLevel: 1, preferredBait: "bait_worm" } as const;
const rare = { tier: "rare", depth: "deep", requiresBait: true } as const;

export const FISH: readonly Fish[] = [
  { ...shallow, id: "fish_silverside", name: "银汉鱼", water: "beach", preferredTechnique: "steady", price: 28, chance: 0.76, size: [9, 17] },
  { ...shallow, id: "fish_sardine", name: "沙丁鱼", water: "beach", preferredTechnique: "steady", price: 22, chance: 0.82, size: [8, 16] },
  { ...shallow, id: "fish_saury", name: "秋刀鱼", water: "beach", preferredTechnique: "quick", price: 38, chance: 0.66, size: [20, 34], seasons: ["autumn"] },
  { ...shallow, id: "fish_mackerel", name: "青花鱼", water: "beach", preferredTechnique: "quick", price: 44, chance: 0.62, size: [23, 39], seasons: ["spring", "summer"] },
  { ...deep, id: "fish_sea_bream", name: "海鲷", water: "beach", preferredTechnique: "steady", price: 58, chance: 0.58, size: [22, 39] },
  { ...rare, id: "fish_conger", name: "星康吉鳗", water: "beach", preferredTechnique: "steady", minRodLevel: 2, preferredBait: "bait_sea_lure",
    price: 135, chance: 0.50, size: [38, 68], hours: [16, 23], weather: ["cloudy", "rain"] },
  { ...rare, id: "fish_bluefin_tuna", name: "蓝鳍金枪鱼", water: "beach", preferredTechnique: "steady", minRodLevel: 2, preferredBait: "bait_sea_lure",
    price: 185, chance: 0.40, size: [75, 140], seasons: ["summer", "winter"] },
  { ...rare, id: "fish_storm_seabass", name: "风暴海鲈", water: "beach", preferredTechnique: "quick", minRodLevel: 3, preferredBait: "bait_sea_lure",
    price: 220, chance: 0.38, size: [48, 82], seasons: ["spring", "autumn"], weather: ["rain"] },
  { ...shallow, id: "fish_crucian", name: "鲫鱼", water: "lake", preferredTechnique: "steady", price: 24, chance: 0.80, size: [12, 25] },
  { ...shallow, id: "fish_carp", name: "鲤鱼", water: "lake", preferredTechnique: "steady", price: 26, chance: 0.75, size: [18, 35] },
  { ...shallow, id: "fish_bleak", name: "白条鱼", water: "lake", preferredTechnique: "quick", price: 34, chance: 0.62, size: [9, 18], seasons: ["spring", "summer"] },
  { ...shallow, id: "fish_smelt", name: "冰湖公鱼", water: "lake", preferredTechnique: "quick", price: 42, chance: 0.65, size: [10, 21], seasons: ["winter"] },
  { ...deep, id: "fish_perch", name: "河鲈", water: "lake", preferredTechnique: "quick", price: 52, chance: 0.64, size: [16, 32] },
  { ...deep, id: "fish_catfish", name: "黄颡鱼", water: "lake", preferredTechnique: "steady", requiresBait: true,
    price: 74, chance: 0.54, size: [15, 29], hours: [12, 18], weather: ["rain"] },
  { ...rare, id: "fish_red_trout", name: "深水红鳟", water: "lake", preferredTechnique: "quick", minRodLevel: 2, preferredBait: "bait_worm",
    price: 145, chance: 0.46, size: [32, 55], seasons: ["spring", "autumn"] },
  { ...rare, id: "fish_moon_koi", name: "月光锦鲤", water: "lake", preferredTechnique: "steady", minRodLevel: 3, preferredBait: "wild_berry",
    price: 210, chance: 0.43, size: [42, 72], seasons: ["summer", "autumn"], hours: [18, 23] },
];

export const DEFAULT_FISHING: FishingSetup = { depth: "shallow", technique: "steady", rodLevel: 1 };

function localFish(water: WaterfrontId, season: Season, weather: WeatherType, time: number, setup: FishingSetup): Fish[] {
  const hour = (time % MINUTES_PER_DAY) / 60;
  return FISH.filter((fish) => fish.water === water && fish.depth === setup.depth &&
    (!fish.requiresBait || fish.preferredBait === setup.bait) &&
    (!fish.seasons || fish.seasons.includes(season)) &&
    (!fish.weather || fish.weather.includes(weather)) &&
    (!fish.hours || (hour >= fish.hours[0] && hour < fish.hours[1])));
}

export function fishPool(water: WaterfrontId, season: Season, weather: WeatherType, time: number,
  setup = DEFAULT_FISHING): Fish[] {
  return localFish(water, season, weather, time, setup).filter((fish) => setup.rodLevel >= fish.minRodLevel);
}

export function fishItem(fish: Fish): Item {
  return { id: fish.id, name: fish.name, kind: "fish", count: 1 };
}

export const techniqueName = (technique: FishingTechnique) => technique === "steady" ? "稳收" : "快收";

export function landingChance(fish: Fish, setup: FishingSetup): number {
  const wrongDeepBait = fish.depth === "deep" && fish.preferredBait && setup.bait !== fish.preferredBait;
  const modifier = setup.technique === fish.preferredTechnique ? 0.22 : -0.28;
  const rodLanding = fishingRodSpec(setup.rodLevel).landingBonus;
  return Math.min(1, 0.72 + modifier + rodLanding - (wrongDeepBait ? 0.14 : 0));
}

export function rollCatch(pool: readonly Fish[], weather: WeatherType, setup = DEFAULT_FISHING, legacyRodBonus?: number) {
  if (pool.length === 0) return { kind: "no_bite" } as const;
  const rodSpec = fishingRodSpec(setup.rodLevel);
  // Only reroute to rare fish already eligible for this season, bait and rod.
  const rareChance = Math.min(0.85, (setup.rareFishBonus ?? 0) + rodSpec.rareWeightBonus);
  const rarePool = rareChance > 0 ? pool.filter(f => f.tier === "rare" && setup.rodLevel >= f.minRodLevel) : [];
  const candidates = rarePool.length && Math.random() < rareChance ? rarePool : pool;
  const fish = candidates[Math.floor(Math.random() * candidates.length)]!;
  const weatherBonus = weather === "rain" || weather === "storm" ? 0.1 : 0;
  const rodBonus = legacyRodBonus ?? rodSpec.biteBonus;
  const baitBonus = setup.bait ? BAIT_BITE_BONUS[setup.bait] : 0;
  const penalty = Math.max(0, setup.spotPenalty ?? 0);
  const rawBite = fish.chance + weatherBonus + rodBonus + baitBonus + (setup.fishingBiteBonus ?? 0) - penalty;
  const biteChance = penalty > 0 ? Math.max(FISH_BITE_CHANCE_FLOOR, rawBite) : rawBite;
  if (Math.random() >= biteChance) return { kind: "no_bite" } as const;
  if (setup.rodLevel < fish.minRodLevel) return { kind: "escaped", fish, lowRod: true } as const;
  if (Math.random() >= landingChance(fish, setup)) return { kind: "escaped", fish, lowRod: false } as const;
  const [lo, hi] = fish.size;
  const liftedLo = Math.min(hi, Math.round(lo + (hi - lo) * rodSpec.sizeFloorLift));
  const sizeCm = liftedLo + Math.floor(Math.random() * (hi - liftedLo + 1));
  const extraStar = rodSpec.extraStarChance > 0 && Math.random() < rodSpec.extraStarChance ? 1 : 0;
  return { kind: "caught", item: fishItem(fish), sizeCm, ...(extraStar ? { extraStar } : {}) } as const;
}

export function rollFishing(water: WaterfrontId, season: Season, weather: WeatherType, time: number,
  setup: FishingSetup, legacyRodBonus?: number) {
  return rollCatch(localFish(water, season, weather, time, setup), weather, setup, legacyRodBonus);
}

export function fishPrice(id: string): number | undefined {
  return FISH.find((fish) => fish.id === id)?.price;
}

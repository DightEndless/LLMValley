import { randomUUID } from "node:crypto";
import { FARM_H, FARM_W, FIELD_BOUNDS } from "../data/farm-map.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { itemNameKey } from "../data/game-data.ts";
import type { Bot, FruitTree, Season, TreeFertilizerKind, World } from "../types.ts";
import { recordCompendiumDiscovery } from "./compendium.ts";
import { addToBag } from "./inventory.ts";
import { farmProduceStarBonus, grantResearchXp } from "./research.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 果树种植与专属树肥体系（8 种跨季钟形产出，无 3×3 杂物死锁）
// ============================================================

export const TREE_MATURE_DAYS = 28;
export const TREE_YEAR_DAYS = 112;
export const TREE_MAX_READY_FRUIT = 3;

export interface FruitTreeDef {
  id: string;
  saplingId: string;
  name: string;
  saplingName: string;
  fruitId: string;
  fruitName: string;
  saplingPrice: number;
  mainSeason: Season;
  adjacentSeasons: readonly [Season, Season];
  dormantSeason: Season;
}

export const FRUIT_TREE_DEFS: readonly FruitTreeDef[] = [
  { id: "apricot", saplingId: "sapling_apricot", name: "杏树", saplingName: "杏树苗", fruitId: "apricot", fruitName: "杏", saplingPrice: 400, mainSeason: "spring", adjacentSeasons: ["winter", "summer"], dormantSeason: "autumn" },
  { id: "cherry", saplingId: "sapling_cherry", name: "樱桃树", saplingName: "樱桃树苗", fruitId: "cherry", fruitName: "樱桃", saplingPrice: 400, mainSeason: "spring", adjacentSeasons: ["winter", "summer"], dormantSeason: "autumn" },
  { id: "peach", saplingId: "sapling_peach", name: "桃树", saplingName: "桃树苗", fruitId: "peach", fruitName: "桃", saplingPrice: 400, mainSeason: "summer", adjacentSeasons: ["spring", "autumn"], dormantSeason: "winter" },
  { id: "orange", saplingId: "sapling_orange", name: "橙树", saplingName: "橙树苗", fruitId: "orange", fruitName: "橙", saplingPrice: 400, mainSeason: "summer", adjacentSeasons: ["spring", "autumn"], dormantSeason: "winter" },
  { id: "apple", saplingId: "sapling_apple", name: "苹果树", saplingName: "苹果树苗", fruitId: "apple", fruitName: "苹果", saplingPrice: 400, mainSeason: "autumn", adjacentSeasons: ["summer", "winter"], dormantSeason: "spring" },
  { id: "pomegranate", saplingId: "sapling_pomegranate", name: "石榴树", saplingName: "石榴树苗", fruitId: "pomegranate", fruitName: "石榴", saplingPrice: 400, mainSeason: "autumn", adjacentSeasons: ["summer", "winter"], dormantSeason: "spring" },
  { id: "pear", saplingId: "sapling_pear", name: "梨树", saplingName: "梨树苗", fruitId: "pear", fruitName: "梨", saplingPrice: 400, mainSeason: "winter", adjacentSeasons: ["autumn", "spring"], dormantSeason: "summer" },
  { id: "tangerine", saplingId: "sapling_tangerine", name: "柑橘树", saplingName: "柑橘树苗", fruitId: "tangerine", fruitName: "柑橘", saplingPrice: 400, mainSeason: "winter", adjacentSeasons: ["autumn", "spring"], dormantSeason: "summer" },
];

export interface TreeFertilizerRecipe {
  id: TreeFertilizerKind;
  name: string;
  aliases: readonly string[];
  ingredients: Readonly<Record<string, number>>;
  desc: string;
}

export const TREE_FERTILIZER_RECIPES: readonly TreeFertilizerRecipe[] = [
  {
    id: "tree_fert_basic",
    name: "初级树肥",
    aliases: ["tree_fert_basic", "初级树木肥"],
    ingredients: { slime_gel: 2, crystal_shard: 1 },
    desc: "幼树成长期缩至 21 天；成树年份进度 ×2 且果实保底 +1 星",
  },
  {
    id: "tree_fert_high",
    name: "高级树肥",
    aliases: ["tree_fert_high", "高级树木肥"],
    ingredients: { world_tree_resin: 2, root_dew: 2 },
    desc: "由世界树树脂×2 + 树根润露×2 合成；幼树成长期缩至 14 天，成树年份进度 ×4 且果实保底 +2 星",
  },
];

export function findFruitTreeDef(query: string): FruitTreeDef | undefined {
  const q = itemNameKey(query);
  if (!q) return undefined;
  return FRUIT_TREE_DEFS.find((d) =>
    d.id === q || d.saplingId === q || itemNameKey(d.name) === q ||
    itemNameKey(d.saplingName) === q || itemNameKey(d.fruitName) === q);
}

export function findTreeFertilizerRecipe(query: string): TreeFertilizerRecipe | undefined {
  const q = itemNameKey(query);
  if (!q) return undefined;
  return TREE_FERTILIZER_RECIPES.find((r) =>
    r.id === q || itemNameKey(r.name) === q || r.aliases.some((a) => itemNameKey(a) === q));
}

export function validTreeSpacing(trees: readonly FruitTree[], x: number, y: number): boolean {
  return trees.every((t) => Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) >= 2);
}

function isInsidePresetField(x: number, y: number): boolean {
  return FIELD_BOUNDS.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
}

function findAutoTreeSpot(world: Pick<World, "farm">, trees: readonly FruitTree[]): { x: number; y: number } | undefined {
  const occupied = new Set(world.farm.plots.filter((p) => p.tilled).map((p) => `${p.x},${p.y}`));
  for (let y = 14; y < FARM_H - 2; y++) {
    for (let x = 3; x < FARM_W - 3; x++) {
      if (isInsidePresetField(x, y) || occupied.has(`${x},${y}`)) continue;
      if (validTreeSpacing(trees, x, y)) return { x, y };
    }
  }
  return undefined;
}

export function plantFruitTree(
  world: Pick<World, "day" | "farm">,
  kindQuery: string,
  x?: number,
  y?: number,
): { ok: true; tree: FruitTree } | { ok: false; error: string } {
  const def = findFruitTreeDef(kindQuery);
  if (!def) return { ok: false, error: `未知果树品种「${kindQuery}」` };
  const orchard = (world.farm.orchard ??= []);
  const pos = x !== undefined && y !== undefined ? { x, y } : findAutoTreeSpot(world, orchard);
  if (!pos) return { ok: false, error: "农场空位不足，无法种下新的果树" };
  if (pos.x < 1 || pos.x >= FARM_W - 1 || pos.y < 1 || pos.y >= FARM_H - 1) {
    return { ok: false, error: "种植坐标超出农场范围" };
  }
  if (!validTreeSpacing(orchard, pos.x, pos.y)) {
    return { ok: false, error: "果树之间需至少保持 1 格间距（中心距 >= 2 格），避免树冠重叠" };
  }
  const tree: FruitTree = {
    id: `tree_${def.id}_${randomUUID().slice(0, 6)}`,
    kind: def.id,
    name: def.name,
    x: pos.x,
    y: pos.y,
    plantedDay: world.day,
    growthDays: 0,
    mature: false,
    ageProgress: 0,
    readyFruit: 0,
    offSeasonTick: 0,
  };
  orchard.push(tree);
  return { ok: true, tree };
}

export function applyTreeFertilizer(
  tree: FruitTree,
  fert: TreeFertilizerKind,
): { ok: true } | { ok: false; error: string } {
  if (tree.fertilizer === fert) {
    return { ok: false, error: `${tree.name}已经施过该树肥了` };
  }
  tree.fertilizer = fert;
  return { ok: true };
}

export function treeFruitStar(tree: FruitTree, world?: Pick<World, "bots">): number {
  const ageStar = Math.floor(tree.ageProgress / TREE_YEAR_DAYS);
  const fertBonus = tree.fertilizer === "tree_fert_high" ? 2 : tree.fertilizer === "tree_fert_basic" ? 1 : 0;
  const researchBonus = world ? farmProduceStarBonus(world, "crop") : 0;
  return Math.min(5, ageStar + fertBonus + researchBonus);
}

export function tickOrchardAtDawn(world: Pick<World, "season" | "farm">): { produced: string[]; matured: string[] } {
  const orchard = world.farm.orchard ?? [];
  const produced: string[] = [];
  const matured: string[] = [];

  for (const tree of orchard) {
    const def = findFruitTreeDef(tree.kind);
    if (!def) continue;

    if (!tree.mature) {
      const step = tree.fertilizer === "tree_fert_high"
        ? 2
        : tree.fertilizer === "tree_fert_basic"
          ? TREE_MATURE_DAYS / 21
          : 1;
      tree.growthDays += step;
      if (tree.growthDays + 1e-6 >= TREE_MATURE_DAYS) {
        tree.mature = true;
        matured.push(tree.name);
      }
      continue;
    }

    const ageMult = tree.fertilizer === "tree_fert_high" ? 4 : tree.fertilizer === "tree_fert_basic" ? 2 : 1;
    tree.ageProgress += ageMult;

    if (tree.readyFruit >= TREE_MAX_READY_FRUIT || world.season === def.dormantSeason) {
      continue;
    }
    if (world.season === def.mainSeason) {
      tree.readyFruit += 1;
      produced.push(`${def.name}(${def.fruitName})`);
    } else if (def.adjacentSeasons.includes(world.season)) {
      tree.offSeasonTick += 1;
      if (tree.offSeasonTick >= 3) {
        tree.offSeasonTick = 0;
        tree.readyFruit += 1;
        produced.push(`${def.name}(${def.fruitName})`);
      }
    }
  }
  return { produced, matured };
}

export function harvestOrchard(
  world: GameWorld,
  bot: Bot,
  treeId?: string,
): { harvested: string[]; blockedByBag: boolean } {
  const orchard = world.farm.orchard ?? [];
  const harvested: string[] = [];
  let blockedByBag = false;

  for (const tree of orchard) {
    if (treeId && tree.id !== treeId && tree.kind !== treeId && tree.name !== treeId) continue;
    if (tree.readyFruit <= 0) continue;
    const def = findFruitTreeDef(tree.kind);
    if (!def) continue;
    const entry = catalogItem(def.fruitId, "crop");
    if (!entry) continue;
    const star = treeFruitStar(tree, world);
    let took = 0;
    while (took < tree.readyFruit) {
      const fruit = { ...itemStack(entry, 1), ...(star > 0 ? { quality: star } : {}) };
      if (!addToBag(bot, fruit)) {
        blockedByBag = true;
        break;
      }
      took += 1;
    }
    if (took > 0) {
      tree.readyFruit -= took;
      harvested.push(`${def.fruitName}${star > 0 ? `（${star}星）` : ""}×${took}`);
      recordCompendiumDiscovery(world, bot, def.fruitId);
      grantResearchXp(world, bot, "farming_ranch", 6 * took);
    }
  }
  return { harvested, blockedByBag };
}

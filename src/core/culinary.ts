import { baseItemSellPrice, itemSellPrice } from "./inventory.ts";
import type { Bot, DailyBuff, Farm, Item, ItemKind, Season, StovePantry, World } from "../types.ts";
import { cropById, itemDisplayName, itemNameKey } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { FISH } from "../data/fish.ts";
import { archiveWorn, normalizeAppearance, type StoredAppearance } from "../character/appearance.ts";
import { extractWardrobeKeys } from "../character/wardrobe-catalog.ts";

// ============================================================
// 灶台调料槽（不占背包；油与酱按星级分槽）、玛茜每日蛋奶、
// 巴克/麦琪/菲娅学艺配方、双槽+药剂增益、温蒂代配药剂
// ============================================================

export type SimpleSeasoningId = "salt" | "sugar" | "vinegar";
export type StarredSeasoningId = "oil" | "soy_sauce";
export type SeasoningId = SimpleSeasoningId | StarredSeasoningId;

export interface PantryPackDef {
  id: SeasoningId;
  name: string;
  packName: string;
  unitPrice: number;
  packPrice: number;
  packPortions: number;
  starred: boolean;
  aliases: readonly string[];
}

export const PANTRY_PACKS: readonly PantryPackDef[] = [
  { id: "salt", name: "盐", packName: "食盐（10份袋装）", unitPrice: 3, packPrice: 30, packPortions: 10, starred: false, aliases: ["salt", "食盐", "盐袋", "盐"] },
  { id: "sugar", name: "糖", packName: "白糖（10份袋装）", unitPrice: 3, packPrice: 30, packPortions: 10, starred: false, aliases: ["sugar", "白糖", "砂糖", "糖袋", "糖"] },
  { id: "oil", name: "食用油", packName: "食用油（10份瓶装）", unitPrice: 4, packPrice: 40, packPortions: 10, starred: true, aliases: ["oil", "油", "菜油", "食用油"] },
  { id: "vinegar", name: "醋", packName: "米醋（10份瓶装）", unitPrice: 5, packPrice: 50, packPortions: 10, starred: false, aliases: ["vinegar", "米醋", "香醋", "醋"] },
  { id: "soy_sauce", name: "酱", packName: "酿造酱油（10份瓶装）", unitPrice: 5, packPrice: 50, packPortions: 10, starred: true, aliases: ["soy_sauce", "酱油", "酱", "调味酱"] },
];

export const REFILL_PORTIONS_PER_BOTTLE = 10;

export function findPantryPack(raw: string): PantryPackDef | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return PANTRY_PACKS.find((p) =>
    itemNameKey(p.id) === key ||
    itemNameKey(p.name) === key ||
    itemNameKey(p.packName) === key ||
    p.aliases.some((a) => itemNameKey(a) === key));
}

export function normalizePantry(raw?: Partial<StovePantry>): StovePantry {
  const cleanBucket = (b?: Record<string, number>): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!b || typeof b !== "object") return out;
    for (const [k, v] of Object.entries(b)) {
      const star = Math.max(0, Math.min(5, Math.floor(Number(k))));
      const count = Math.max(0, Math.floor(Number(v)));
      if (Number.isFinite(star) && count > 0) {
        out[String(star)] = (out[String(star)] ?? 0) + count;
      }
    }
    return out;
  };
  return {
    salt: Math.max(0, Math.floor(Number(raw?.salt ?? 0))),
    sugar: Math.max(0, Math.floor(Number(raw?.sugar ?? 0))),
    vinegar: Math.max(0, Math.floor(Number(raw?.vinegar ?? 0))),
    oil: cleanBucket(raw?.oil),
    soy_sauce: cleanBucket(raw?.soy_sauce),
  };
}

export function ensurePantry(farm: Pick<Farm, "pantry">): StovePantry {
  if (!farm.pantry) farm.pantry = normalizePantry();
  return farm.pantry;
}

export function addPantrySeasoning(
  farm: Pick<Farm, "pantry">,
  id: SeasoningId,
  portions: number,
  star = 0,
): void {
  if (portions <= 0) return;
  const pantry = ensurePantry(farm);
  if (id === "oil" || id === "soy_sauce") {
    const k = String(Math.max(0, Math.min(5, Math.floor(star))));
    pantry[id][k] = (pantry[id][k] ?? 0) + portions;
    return;
  }
  pantry[id] = (pantry[id] ?? 0) + portions;
}

export function pantrySeasoningTotal(pantry: StovePantry | undefined, id: SeasoningId): number {
  if (!pantry) return 0;
  if (id === "oil" || id === "soy_sauce") {
    return Object.values(pantry[id] ?? {}).reduce((s, n) => s + Math.max(0, n), 0);
  }
  return Math.max(0, pantry[id] ?? 0);
}

export function formatStarredBucket(bucket?: Record<string, number>): string {
  if (!bucket) return "0";
  const parts = Object.entries(bucket)
    .filter(([, n]) => n > 0)
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([star, n]) => (Number(star) > 0 ? `${star}星×${n}` : `普通×${n}`));
  return parts.length ? parts.join("、") : "0";
}

export function formatPantrySummary(pantry?: StovePantry) {
  const p = normalizePantry(pantry);
  return {
    盐: p.salt,
    糖: p.sugar,
    醋: p.vinegar,
    油: formatStarredBucket(p.oil),
    酱: formatStarredBucket(p.soy_sauce),
  };
}

export function refillableSeasoningForItem(itemId: string): StarredSeasoningId | undefined {
  if (itemId === "pressed_oil") return "oil";
  if (itemId === "simmered_veggie_sauce") return "soy_sauce";
  return undefined;
}

export function consumePantrySeasonings(
  pantry: StovePantry | undefined,
  reqs?: Partial<Record<SeasoningId, number>>,
): {
  ok: true;
  nextPantry: StovePantry;
  used: string[];
  consumedStarred: Array<{ id: StarredSeasoningId; star: number }>;
} | { ok: false; missing: string[] } {
  const next = normalizePantry(pantry);
  if (!reqs) return { ok: true, nextPantry: next, used: [], consumedStarred: [] };
  const missing: string[] = [];
  const used: string[] = [];
  const consumedStarred: Array<{ id: StarredSeasoningId; star: number }> = [];

  for (const pack of PANTRY_PACKS) {
    const need = reqs[pack.id] ?? 0;
    if (need <= 0) continue;
    if (pack.id === "oil" || pack.id === "soy_sauce") {
      const bucket = next[pack.id];
      let left = need;
      // 优先消耗高星自制油/酱，最大化成品星级收益
      for (let star = 5; star >= 0 && left > 0; star--) {
        const key = String(star);
        const have = bucket[key] ?? 0;
        if (have <= 0) continue;
        const take = Math.min(have, left);
        bucket[key] = have - take;
        if (bucket[key] <= 0) delete bucket[key];
        left -= take;
        for (let i = 0; i < take; i++) consumedStarred.push({ id: pack.id, star });
        used.push(`${star > 0 ? `${star}星` : ""}${pack.name}×${take}`);
      }
      if (left > 0) missing.push(`灶台${pack.name}×${left}`);
    } else {
      const have = next[pack.id];
      if (have < need) {
        missing.push(`灶台${pack.name}×${need - have}`);
      } else {
        next[pack.id] = have - need;
        used.push(`${pack.name}×${need}`);
      }
    }
  }

  if (missing.length) return { ok: false, missing };
  return { ok: true, nextPantry: next, used, consumedStarred };
}

// ============================================================
// 玛茜每日限购蛋奶（前 14 天半价，不可出售）
// ============================================================

export const MARNIE_DAILY_DAIRY_LIMIT = 2;
export const MARNIE_DAIRY_DISCOUNT_DAYS = 14;

export interface MarnieDairyDef {
  id: "egg" | "milk";
  name: string;
  basePrice: number;
  aliases: readonly string[];
}

export const MARNIE_DAILY_DAIRY: readonly MarnieDairyDef[] = [
  { id: "egg", name: "农场鸡蛋", basePrice: 45, aliases: ["egg", "鸡蛋", "特价鸡蛋"] },
  { id: "milk", name: "鲜牛奶", basePrice: 70, aliases: ["milk", "牛奶", "特价牛奶"] },
];

export function findMarnieDailyDairy(raw: string): MarnieDairyDef | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return MARNIE_DAILY_DAIRY.find((d) =>
    itemNameKey(d.id) === key ||
    itemNameKey(d.name) === key ||
    d.aliases.some((a) => itemNameKey(a) === key));
}

export function marnieDailyDairyPrice(def: MarnieDairyDef, day: number): { price: number; discounted: boolean } {
  const discounted = day <= MARNIE_DAIRY_DISCOUNT_DAYS;
  return {
    price: discounted ? Math.floor(def.basePrice / 2) : def.basePrice,
    discounted,
  };
}

export function marnieDailyRemaining(world: Pick<World, "day" | "marnieDailyStock">, id: "egg" | "milk"): number {
  const rec = world.marnieDailyStock;
  if (!rec || rec.day !== world.day) return MARNIE_DAILY_DAIRY_LIMIT;
  return Math.max(0, MARNIE_DAILY_DAIRY_LIMIT - (rec[id] ?? 0));
}

export function recordMarnieDailyPurchase(world: Pick<World, "day" | "marnieDailyStock">, id: "egg" | "milk", count: number): void {
  if (!world.marnieDailyStock || world.marnieDailyStock.day !== world.day) {
    world.marnieDailyStock = { day: world.day, egg: 0, milk: 0, cloth: 0 };
  }
  world.marnieDailyStock[id] += count;
}

export const MARNIE_DAILY_CLOTH_LIMIT = 1;

export interface MarnieClothDef {
  id: "wool_cloth" | "down_cloth";
  name: string;
  price: number;
  aliases: readonly string[];
}

export const MARNIE_DAILY_CLOTHS: readonly MarnieClothDef[] = [
  { id: "wool_cloth", name: "毛呢布", price: 420, aliases: ["wool_cloth", "羊毛布", "布料"] },
  { id: "down_cloth", name: "羽绒布", price: 460, aliases: ["down_cloth", "鹅绒布"] },
];

export function findMarnieDailyCloth(raw: string): MarnieClothDef | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return MARNIE_DAILY_CLOTHS.find((c) =>
    itemNameKey(c.id) === key ||
    itemNameKey(c.name) === key ||
    c.aliases.some((a) => itemNameKey(a) === key));
}

export function marnieDailyClothRemaining(world: Pick<World, "day" | "marnieDailyStock">): number {
  const rec = world.marnieDailyStock;
  if (!rec || rec.day !== world.day) return MARNIE_DAILY_CLOTH_LIMIT;
  return Math.max(0, MARNIE_DAILY_CLOTH_LIMIT - (rec.cloth ?? 0));
}

export function recordMarnieDailyClothPurchase(world: Pick<World, "day" | "marnieDailyStock">, count: number): void {
  if (!world.marnieDailyStock || world.marnieDailyStock.day !== world.day) {
    world.marnieDailyStock = { day: world.day, egg: 0, milk: 0, cloth: 0 };
  }
  world.marnieDailyStock.cloth = (world.marnieDailyStock.cloth ?? 0) + count;
}

// ============================================================
// 烹饪 / 烘焙 / 调饮配方体系
// ============================================================

export type CulinaryIngredientSpec =
  | { kind: "item"; id: string; label: string; count: number }
  | { kind: "anyOf"; ids: readonly string[]; label: string; count: number }
  | { kind: "category"; itemKind: Extract<ItemKind, "crop" | "fish">; label: string; count: number };

import { kitchenShows } from "../data/kitchen-shows.ts";
export type CulinaryTier = "mail" | "broadcast" | "default" | "basic" | "mid" | "high" | "seasonal";
export type CulinaryTeacherId = "npc_12" | "npc_02" | "npc_13";

export type BuffSpec = Omit<DailyBuff, "day" | "source" | "slot" | "quality">;

export interface CulinaryRecipe {
  id: string;
  name: string;
  aliases: readonly string[];
  slot: "food" | "drink";
  tier: CulinaryTier;
  teacherNpcId?: CulinaryTeacherId;
  requiredFriendship?: 6 | 40 | 60;
  /** 向巴克/麦琪/菲娅请教时需消耗的底料 ID 列表（满足任一即可，消耗 1 份换配方+成品） */
  teachIngredientIds?: readonly string[];
  teachIngredientLabel?: string;
  /** 菲娅四季轮换金币直购配方 */
  seasonalBuy?: { season: Season; price: number };
  /** 需升级农舍（house_upgrade）后方可制作 */
  requiresHouseUpgrade?: boolean;
  desc: string;
  /** 标准原料；若设 variants 则任选其一变体即可制作 */
  ingredients: readonly CulinaryIngredientSpec[];
  variants?: ReadonlyArray<{ label: string; ingredients: readonly CulinaryIngredientSpec[] }>;
  seasonings?: Partial<Record<SeasoningId, number>>;
  buff?: BuffSpec;
}

const itemReq = (id: string, count: number): CulinaryIngredientSpec => ({
  kind: "item",
  id,
  label: catalogItem(id)?.name ?? cropById(id)?.name ?? id,
  count,
});

const anyReq = (ids: readonly string[], label: string, count: number): CulinaryIngredientSpec => ({
  kind: "anyOf",
  ids,
  label,
  count,
});

const catReq = (itemKind: "crop" | "fish", count: number): CulinaryIngredientSpec => ({
  kind: "category",
  itemKind,
  label: itemKind === "crop" ? "任意作物" : "任意鱼类",
  count,
});

const EGG_IDS = ["egg", "large_egg", "goose_egg"] as const;
const MILK_IDS = ["milk", "large_milk"] as const;

export const CULINARY_RECIPES: readonly CulinaryRecipe[] = [
  // 与商店商品共用物品 ID，制作批次用 unitPrice 区别于外购栈。
  {
    id: "bread", name: "面包", aliases: ["基础面包"], slot: "food", tier: "default",
    desc: "石磨面粉烤出的日常主食（饱腹 +38，体力 +10）",
    ingredients: [itemReq("flour", 1)], seasonings: { salt: 1 },
  },
  {
    id: "garlic_baguette", name: "蒜香法棍", aliases: ["法棍"], slot: "food", tier: "basic",
    teacherNpcId: "npc_02", requiredFriendship: 6, teachIngredientIds: ["flour"], teachIngredientLabel: "面粉",
    desc: "可继续制作鱼子酱黄油脆吐司（饱腹 +46，体力 +16）",
    ingredients: [itemReq("flour", 1), itemReq("garlic", 1)], seasonings: { oil: 1 },
  },
  {
    id: "salt_croissant", name: "海盐可颂", aliases: ["可颂"], slot: "food", tier: "mid",
    teacherNpcId: "npc_02", requiredFriendship: 40, teachIngredientIds: ["flour"], teachIngredientLabel: "面粉",
    desc: "可继续制作可颂果浆塔（饱腹 +42，体力 +15）",
    ingredients: [itemReq("flour", 1), anyReq(MILK_IDS, "牛奶", 1)], seasonings: { salt: 1 },
  },
  {
    id:"egg_drop_soup", name:"鲜蔬蛋花汤", slot:"food", tier:"mail", aliases:["蛋花汤"],
    desc:"结识五位镇民后拆开麦琪的来信（饱腹 +52，体力 +26，生命 +22）",
    ingredients:[anyReq(["pea_shoot","water_spinach","lettuce","winter_turnip"],"豌豆苗或空心菜或生菜或冬萝卜",1),anyReq(EGG_IDS,"鸡蛋",1)],
    seasonings:{salt:1},
  },
  // ---------- 默认解锁（初级农舍可做） ----------
  { id:"steamed_clams", name:"清蒸蛤蜊", aliases:["清蒸花蛤"], slot:"food", tier:"default", desc:"开口就起锅，留一口鲜汤。", ingredients:[itemReq("clam",2)], seasonings:{salt:1} },
  { id:"steamed_crab", name:"清蒸海蟹", aliases:["清蒸螃蟹"], slot:"food", tier:"default", desc:"蟹壳蒸得通红，掰开来趁热吃。", ingredients:[itemReq("sea_crab",1)], seasonings:{salt:1} },
  {
    id:"stir_greens", name:"清炒时蔬", slot:"food", tier:"default", aliases:["炒青菜"],
    desc:"两把嫩菜快炒（饱腹 +36，体力 +18，生命 +8）",
    ingredients:[anyReq(["pea_shoot","water_spinach","lettuce"],"豌豆苗或空心菜或生菜",2)],
  },
  {
    id: "fried_egg",
    name: "煎蛋",
    aliases: ["荷包蛋", "煎鸡蛋"],
    slot: "food",
    tier: "default",
    desc: "极简农家早饭（饱腹 +42，体力 +20，生命 +18）",
    ingredients: [anyReq(EGG_IDS, "鸡蛋", 1)],
    seasonings: { oil: 1 },
    buff: { farmEnergySave: 1 },
  },
  {
    id: "pan_fried_fish",
    name: "香煎鲜鱼",
    aliases: ["煎鱼"],
    slot: "food",
    tier: "default",
    desc: "外酥里嫩的家常煎鱼（饱腹 +60，体力 +32，生命 +40）",
    ingredients: [catReq("fish", 1)],
    seasonings: { oil: 1, salt: 1 },
    buff: { atk: 4, agi: 3 },
  },
  {
    id: "veggie_stew",
    name: "田园蔬菜炖锅",
    aliases: ["蔬菜炖锅", "炖菜"],
    slot: "food",
    tier: "default",
    desc: "春夏秋三季时蔬炖煮（饱腹 +60，体力 +28，生命 +35）",
    ingredients: [itemReq("parsnip", 1), itemReq("carrot", 1)],
    variants: [
      { label: "春季时蔬", ingredients: [itemReq("parsnip", 1), itemReq("carrot", 1)] },
      { label: "夏季时蔬", ingredients: [itemReq("tomato", 1), itemReq("summer_squash", 1)] },
      { label: "秋季时蔬", ingredients: [itemReq("pumpkin", 1), itemReq("eggplant", 1)] },
      { label:"春日嫩苗", ingredients:[itemReq("pea_shoot",1),itemReq("carrot",1)] },
      { label:"夏日绿叶", ingredients:[itemReq("water_spinach",1),itemReq("tomato",1)] },
      { label:"秋日鲜蔬", ingredients:[itemReq("lettuce",1),itemReq("eggplant",1)] },
    ],
    seasonings: { salt: 1 },
    buff: { farmEnergySave: 1, harvestStarBonus: 0.05 },
  },
  {
    id: "berry_porridge",
    name: "浆果麦片粥",
    aliases: ["浆果燕麦粥", "浆果粥", "麦片粥"],
    slot: "food",
    tier: "default",
    desc: "香甜温润的麦片果粥（饱腹 +50，体力 +25，生命 +30）",
    ingredients: [itemReq("wild_berry", 2), itemReq("wheat", 1)],
    seasonings: { sugar: 1 },
    buff: { forageEnergySave: 1 },
  },

  // ---------- 巴克 · 正餐与炖煮（7 道，食物槽，偏战斗与续航） ----------
  {
    id: "mushroom_soup",
    name: "林地蘑菇浓汤",
    aliases: ["蘑菇浓汤", "蘑菇汤"],
    slot: "food",
    tier: "basic",
    teacherNpcId: "npc_12",
    requiredFriendship: 6,
    teachIngredientIds: ["wild_mushroom"],
    teachIngredientLabel: "野蘑菇",
    desc: "浓郁菌菇暖汤（饱腹 +55，体力 +32，生命 +45）",
    ingredients: [itemReq("wild_mushroom", 2), itemReq("wild_fern", 1)],
    seasonings: { oil: 1, salt: 1 },
    buff: { def: 4, res: 5 },
  },
  {
    id: "garlic_mayo_potato",
    name: "蒜香蛋黄酱烤土豆",
    aliases: ["蛋黄酱烤土豆", "烤土豆"],
    slot: "food",
    tier: "basic",
    teacherNpcId: "npc_12",
    requiredFriendship: 6,
    teachIngredientIds: ["mayonnaise"],
    teachIngredientLabel: "鲜蛋黄酱",
    desc: "酒馆招牌炙烤热盘（饱腹 +58，体力 +36，生命 +42）",
    ingredients: [itemReq("potato", 2), itemReq("garlic", 1), itemReq("mayonnaise", 1)],
    seasonings: { salt: 1 },
    buff: { atk: 4, def: 2, agi: 2, res: 2 },
  },
  {
    id: "cheese_gratin",
    name: "奶酪焗时蔬",
    aliases: ["焗时蔬"],
    slot: "food",
    tier: "mid",
    teacherNpcId: "npc_12",
    requiredFriendship: 40,
    teachIngredientIds: ["artisan_cheese"],
    teachIngredientLabel: "手工奶酪",
    desc: "拉丝奶酪焗西兰花番茄（饱腹 +62，体力 +42，生命 +52）",
    ingredients: [itemReq("artisan_cheese", 1), itemReq("broccoli", 1), itemReq("tomato", 1)],
    seasonings: { salt: 1 },
    buff: { atk: 4, def: 4, agi: 2, res: 4 },
  },
  {
    id: "cream_fish_soup",
    name: "奶香海鲜浓汤",
    aliases: ["海鲜浓汤"],
    slot: "food",
    tier: "mid",
    teacherNpcId: "npc_12",
    requiredFriendship: 40,
    teachIngredientIds: MILK_IDS,
    teachIngredientLabel: "鲜牛奶",
    desc: "醇厚鲜甜的渔港浓汤（饱腹 +72，体力 +50，生命 +60）",
    ingredients: [anyReq(MILK_IDS, "牛奶", 1), catReq("fish", 1), itemReq("potato", 1)],
    seasonings: { salt: 1 },
    buff: { atk: 5, def: 3, agi: 3, res: 5 },
  },
  {
    id: "sweet_sour_meat",
    name: "酸甜辣子炒肉",
    aliases: ["辣子炒肉", "糖醋炒肉"],
    slot: "food",
    tier: "mid",
    teacherNpcId: "npc_12",
    requiredFriendship: 40,
    teachIngredientIds: ["simmered_veggie_sauce"],
    teachIngredientLabel: "菜酱",
    desc: "大火快炒的香辣硬菜（饱腹 +70，体力 +48，生命 +58）",
    ingredients: [anyReq(["fresh_chicken", "fresh_mutton"], "鲜鸡肉/鲜羊肉", 1), itemReq("hot_pepper", 1)],
    seasonings: { soy_sauce: 1, vinegar: 1, sugar: 1 },
    buff: { atk: 7, def: 3, agi: 4, res: 3 },
  },
  {
    id: "braised_beef",
    name: "高汤慢炖牛腩",
    aliases: ["慢炖牛腩", "炖牛腩"],
    slot: "food",
    tier: "high",
    teacherNpcId: "npc_12",
    requiredFriendship: 60,
    teachIngredientIds: ["simmered_stock_jelly"],
    teachIngredientLabel: "高汤冻",
    requiresHouseUpgrade: true,
    desc: "高汤慢煨的厚重硬菜（饱腹 +82，体力 +58，生命 +72）",
    ingredients: [itemReq("fresh_beef", 1), itemReq("carrot", 1), itemReq("simmered_stock_jelly", 1)],
    seasonings: { soy_sauce: 1, oil: 1 },
    buff: { def: 9, healOnWin: 6 },
  },
  {
    id: "hearty_feast",
    name: "山谷丰收大餐",
    aliases: ["丰收大餐"],
    slot: "food",
    tier: "high",
    teacherNpcId: "npc_12",
    requiredFriendship: 60,
    teachIngredientIds: ["simmered_stock_jelly"],
    teachIngredientLabel: "高汤冻",
    requiresHouseUpgrade: true,
    desc: "拉拉米山谷顶级盛宴（饱腹 +80，体力 +60，生命 +70）",
    ingredients: [itemReq("pumpkin", 1), itemReq("cauliflower", 1), catReq("fish", 1), itemReq("simmered_stock_jelly", 1)],
    seasonings: { soy_sauce: 1, salt: 1 },
    buff: { atk: 8, def: 6, agi: 5, res: 8, healOnWin: 4 },
  },

  // ---------- 麦琪 · 烘焙与甜品（7 道，食物槽，偏日常效率与社交） ----------
  {
    id: "omelette",
    name: "农家煎蛋卷",
    aliases: ["煎蛋卷", "厚蛋烧"],
    slot: "food",
    tier: "basic",
    teacherNpcId: "npc_02",
    requiredFriendship: 6,
    teachIngredientIds: EGG_IDS,
    teachIngredientLabel: "鸡蛋",
    desc: "松软微甜的蛋奶卷（饱腹 +50，体力 +34，生命 +42）",
    ingredients: [anyReq(EGG_IDS, "鸡蛋", 1), anyReq(MILK_IDS, "牛奶", 1)],
    seasonings: { oil: 1, sugar: 1 },
    buff: { farmEnergySave: 1, atk: 2, def: 2 },
  },
  {
    id: "caramel_pudding",
    name: "焦糖布丁",
    aliases: ["布丁"],
    slot: "food",
    tier: "basic",
    teacherNpcId: "npc_02",
    requiredFriendship: 6,
    teachIngredientIds: MILK_IDS,
    teachIngredientLabel: "鲜牛奶",
    desc: "嫩滑焦香的午后甜点（饱腹 +35，体力 +38，生命 +26）",
    ingredients: [anyReq(EGG_IDS, "鸡蛋", 1), anyReq(MILK_IDS, "牛奶", 1)],
    seasonings: { sugar: 2 },
    buff: { forageEnergySave: 2 },
  },
  {
    id: "french_toast_sandwich",
    name: "法式吐司三明治",
    aliases: ["法式吐司", "吐司三明治"],
    slot: "food",
    tier: "mid",
    teacherNpcId: "npc_02",
    requiredFriendship: 40,
    teachIngredientIds: ["bread"],
    teachIngredientLabel: "面包",
    desc: "香煎吐司夹蛋黄酱（饱腹 +60，体力 +44，生命 +34）",
    ingredients: [itemReq("bread", 1), anyReq(EGG_IDS, "鸡蛋", 1), itemReq("mayonnaise", 1)],
    seasonings: { sugar: 1 },
    buff: { farmEnergySave: 1, forageEnergySave: 1, harvestStarBonus: 0.08 },
  },
  {
    id: "peach_fruit_pie",
    name: "蜜桃鲜果派",
    aliases: ["鲜果派", "水果派"],
    slot: "food",
    tier: "mid",
    teacherNpcId: "npc_02",
    requiredFriendship: 40,
    teachIngredientIds: ["simmered_fruit_syrup"],
    teachIngredientLabel: "浓缩果浆",
    desc: "酥皮裹满果浆与鲜果（饱腹 +40，体力 +40，生命 +40）",
    ingredients: [itemReq("wheat", 1), anyReq(["peach", "apple", "cherry"], "桃/苹果/樱桃", 1), itemReq("simmered_fruit_syrup", 1)],
    seasonings: { sugar: 1 },
    buff: { harvestStarBonus: 0.15, farmEnergySave: 1 },
  },
  {
    id: "goose_egg_souffle",
    name: "鹅蛋芝士舒芙蕾",
    aliases: ["芝士舒芙蕾", "舒芙蕾"],
    slot: "food",
    tier: "mid",
    teacherNpcId: "npc_02",
    requiredFriendship: 40,
    teachIngredientIds: ["goose_egg"],
    teachIngredientLabel: "鹅蛋",
    desc: "蓬松香浓的芝士甜点（饱腹 +38，体力 +40，生命 +38）",
    ingredients: [itemReq("goose_egg", 1), itemReq("artisan_cheese", 1), anyReq(MILK_IDS, "牛奶", 1)],
    seasonings: { sugar: 1 },
    buff: { socialFriendshipBonus: 3, allEnergySave: 1 },
  },
  {
    id: "croissant_syrup_tart",
    name: "可颂果浆塔",
    aliases: ["果浆塔"],
    slot: "food",
    tier: "high",
    teacherNpcId: "npc_02",
    requiredFriendship: 60,
    teachIngredientIds: ["simmered_fruit_syrup"],
    teachIngredientLabel: "浓缩果浆",
    requiresHouseUpgrade: true,
    desc: "千层可颂配浆果蜜炼果浆（饱腹 +40，体力 +40，生命 +45）",
    ingredients: [itemReq("salt_croissant", 1), anyReq(["strawberry", "blueberry"], "草莓/蓝莓", 1), itemReq("simmered_fruit_syrup", 1), anyReq(MILK_IDS, "牛奶", 1)],
    buff: { farmEnergySave: 2, harvestStarBonus: 0.22 },
  },
  {
    id: "caviar_butter_toast",
    name: "鱼子酱黄油脆吐司",
    aliases: ["鱼子酱吐司"],
    slot: "food",
    tier: "high",
    teacherNpcId: "npc_02",
    requiredFriendship: 60,
    teachIngredientIds: ["caviar"],
    teachIngredientLabel: "鱼子酱",
    requiresHouseUpgrade: true,
    desc: "奢华烘焙珍馐（饱腹 +78，体力 +62，生命 +52）",
    ingredients: [itemReq("garlic_baguette", 1), itemReq("caviar", 1), itemReq("artisan_cheese", 1)],
    seasonings: { oil: 1 },
    buff: { allEnergySave: 2, harvestStarBonus: 0.2, socialFriendshipBonus: 4 },
  },

  // ---------- 菲娅 · 饮品与特调（独立饮料槽，与食物共存） ----------
  {
    id: "pour_over_coffee",
    name: "手冲黑咖啡",
    aliases: ["黑咖啡", "手冲咖啡"],
    slot: "drink",
    tier: "basic",
    teacherNpcId: "npc_13",
    requiredFriendship: 6,
    teachIngredientIds: ["coffee_bean"],
    teachIngredientLabel: "咖啡豆",
    desc: "提神醒脑的醇苦热咖（饱腹 +8，体力 +34，生命 +8）",
    ingredients: [itemReq("coffee_bean", 2)],
    seasonings: { sugar: 1 },
    buff: { moveSpeedPct: 0.15 },
  },
  {
    id: "fresh_veggie_fruit_drink",
    name: "鲜榨果蔬轻饮",
    aliases: ["果蔬轻饮", "果蔬饮"],
    slot: "drink",
    tier: "basic",
    teacherNpcId: "npc_13",
    requiredFriendship: 6,
    teachIngredientIds: ["cold_pressed_juice", "veggie_juice"],
    teachIngredientLabel: "果汁/蔬菜汁",
    desc: "清爽解乏的果蔬特饮（饱腹 +18，体力 +30，生命 +18）",
    ingredients: [anyReq(["cold_pressed_juice", "veggie_juice"], "果汁/蔬菜汁", 1), anyReq(["cucumber", "carrot"], "黄瓜/胡萝卜", 1)],
    seasonings: { sugar: 1 },
    buff: { allEnergySave: 1 },
  },
  {
    id: "basil_sea_breeze",
    name: "罗勒海风特调",
    aliases: ["海风特调"],
    slot: "drink",
    tier: "mid",
    teacherNpcId: "npc_13",
    requiredFriendship: 40,
    teachIngredientIds: ["cold_pressed_juice"],
    teachIngredientLabel: "果汁",
    desc: "海湾垂钓客钟爱的微咸特饮（饱腹 +16，体力 +28，生命 +20）",
    ingredients: [itemReq("cold_pressed_juice", 1), itemReq("basil", 1)],
    seasonings: { salt: 1, vinegar: 1 },
    buff: { fishingBiteBonus: 0.15, rareFishBonus: 0.12 },
  },
  {
    id: "iced_cheese_americano",
    name: "奶盖冰美式",
    aliases: ["冰美式"],
    slot: "drink",
    tier: "mid",
    teacherNpcId: "npc_13",
    requiredFriendship: 40,
    teachIngredientIds: ["coffee_bean"],
    teachIngredientLabel: "咖啡豆",
    desc: "绵密奶盖与冰咖碰撞（饱腹 +10，体力 +40，生命 +14）",
    ingredients: [itemReq("coffee_bean", 2), anyReq(MILK_IDS, "牛奶", 1)],
    seasonings: { sugar: 1 },
    buff: { moveSpeedPct: 0.22, agi: 4 },
  },
  {
    id: "syrup_sparkling_drink",
    name: "蜜炼果浆气泡饮",
    aliases: ["果浆气泡饮", "气泡饮"],
    slot: "drink",
    tier: "high",
    teacherNpcId: "npc_13",
    requiredFriendship: 60,
    teachIngredientIds: ["simmered_fruit_syrup"],
    teachIngredientLabel: "浓缩果浆",
    requiresHouseUpgrade: true,
    desc: "果香四溢的高阶气泡特调（饱腹 +20，体力 +30，生命 +26）",
    ingredients: [itemReq("simmered_fruit_syrup", 1), anyReq(["tangerine", "orange"], "柑橘/橙", 1)],
    seasonings: { sugar: 1 },
    buff: { allEnergySave: 2, harvestStarBonus: 0.12, moveSpeedPct: 0.15 },
  },
  {
    id: "red_brick_fruit_wine",
    name: "红砖秘酿果酒",
    aliases: ["秘酿果酒", "果酒"],
    slot: "drink",
    tier: "high",
    teacherNpcId: "npc_13",
    requiredFriendship: 60,
    teachIngredientIds: ["grape"],
    teachIngredientLabel: "葡萄",
    requiresHouseUpgrade: true,
    desc: "菲娅压箱底的陈酿果酒（饱腹 +18，体力 +30，生命 +32）",
    ingredients: [itemReq("grape", 2), itemReq("simmered_fruit_syrup", 1)],
    seasonings: { sugar: 1 },
    buff: { atk: 4, def: 4, agi: 3, res: 4, socialFriendshipBonus: 3 },
  },

  // ---------- 菲娅四季轮换限定（金币直购永久学会） ----------
  {
    id: "spring_floral_tea",
    name: "花香蜜茶",
    aliases: ["春花蜜茶"],
    slot: "drink",
    tier: "seasonal",
    teacherNpcId: "npc_13",
    seasonalBuy: { season: "spring", price: 300 },
    desc: "春季限定花茶（饱腹 +18，体力 +30，生命 +16）",
    ingredients: [anyReq(["tulip", "hyacinth"], "郁金香/风信子", 1), itemReq("wild_berry", 1)],
    seasonings: { sugar: 1 },
    buff: { socialFriendshipBonus: 3, moveSpeedPct: 0.1 },
  },
  {
    id: "summer_melon_slush",
    name: "甜瓜冰沙",
    aliases: ["夏日冰沙"],
    slot: "drink",
    tier: "seasonal",
    teacherNpcId: "npc_13",
    seasonalBuy: { season: "summer", price: 350 },
    desc: "夏季限定消暑冰沙（饱腹 +20，体力 +30，生命 +18）",
    ingredients: [itemReq("melon", 1), itemReq("blueberry", 1)],
    seasonings: { sugar: 1 },
    buff: { farmEnergySave: 2, moveSpeedPct: 0.18 },
  },
  {
    id: "autumn_cranberry_malt",
    name: "蔓越莓热麦饮",
    aliases: ["热麦饮"],
    slot: "drink",
    tier: "seasonal",
    teacherNpcId: "npc_13",
    seasonalBuy: { season: "autumn", price: 350 },
    desc: "秋季限定暖身麦饮（饱腹 +18，体力 +28，生命 +20）",
    ingredients: [itemReq("cranberry", 1), itemReq("wheat", 1)],
    seasonings: { sugar: 1 },
    buff: { fishingBiteBonus: 0.12, forageEnergySave: 2 },
  },
  {
    id: "winter_snowdrop_milk",
    name: "雪莲暖奶",
    aliases: ["冬日暖奶"],
    slot: "drink",
    tier: "seasonal",
    teacherNpcId: "npc_13",
    seasonalBuy: { season: "winter", price: 400 },
    desc: "冬季限定暖心热饮（饱腹 +20，体力 +30，生命 +30）",
    ingredients: [itemReq("snowdrop", 1), anyReq(MILK_IDS, "牛奶", 1)],
    seasonings: { sugar: 1 },
    buff: { res: 5, healOnWin: 3 },
  },
  ...kitchenShows.map((d):CulinaryRecipe=>({
    id:d.id,name:d.name,slot:"food",tier:"broadcast",aliases:[],seasonings:d.seasonings,
    desc:"《家常厨房》"+(d.season?"当季第3天":"第"+d.day+"天")+"首播",
    ingredients:d.ingredients.map(ids=>ids.length===1 ? itemReq(ids[0]!,1) :
      anyReq(ids,ids.map(id=>itemReq(id,1).label).join("或"),1)),
  })),
];

for (const recipe of CULINARY_RECIPES) {
  const item = catalogItem(recipe.id);
  if (!item || recipe.desc.includes("饱腹 +")) continue;
  const health = item.hpGain === undefined ? "" : "，生命 +" + item.hpGain;
  recipe.desc += `（饱腹 +${item.hungerGain}，体力 +${item.energyGain}${health}）`;
}

export const DEFAULT_RECIPE_IDS = new Set(
  CULINARY_RECIPES.filter((r) => r.tier === "default").map((r) => r.id),
);

export function findCulinaryRecipe(raw: string): CulinaryRecipe | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return CULINARY_RECIPES.find((r) =>
    itemNameKey(r.id) === key ||
    itemNameKey(r.name) === key ||
    r.aliases.some((a) => itemNameKey(a) === key));
}

// Manual stove time only. Machine jobs use their own production schedule.
const quickDishes = new Set(["stir_greens","egg_drop_soup","garlic_shoots","chili_spinach","garden_sandwich","steamed_rice","fried_egg","garden_salad","jam_toast","orchard_cup",
  "fruit_oats","pour_over_coffee","fresh_veggie_fruit_drink","fish_onigiri"]);
const slowDishes = new Set(["baked_artichoke","woodland_rice","radish_goose","winter_hotpot"]);
export function handCookingMinutes(recipe:CulinaryRecipe):number {
  if (recipe.tier === "high") return 30;
  if (recipe.tier === "mid" || slowDishes.has(recipe.id)) return 20;
  return quickDishes.has(recipe.id) ? 10 : 15;
}

export function isRecipeUnlocked(bot: Pick<Bot, "learnedRecipes">, recipe: CulinaryRecipe): boolean {
  if (recipe.tier === "default") return true;
  return (bot.learnedRecipes ?? []).includes(recipe.id);
}

export function canCookAtFarmhouse(world: Pick<World, "farmUpgrades">, recipe: CulinaryRecipe): boolean {
  if (!recipe.requiresHouseUpgrade) return true;
  return world.farmUpgrades?.includes("house_upgrade") ?? false;
}

export function recipesByTeacher(teacherNpcId: CulinaryTeacherId): CulinaryRecipe[] {
  return CULINARY_RECIPES.filter((r) => r.teacherNpcId === teacherNpcId && r.tier !== "seasonal");
}

export function fiaSeasonalRecipe(season: Season): CulinaryRecipe | undefined {
  return CULINARY_RECIPES.find((r) => r.teacherNpcId === "npc_13" && r.seasonalBuy?.season === season);
}

export function formatCulinaryIngredients(recipe: CulinaryRecipe): string {
  const fmtList = (list: readonly CulinaryIngredientSpec[]) => list.map((r) => `${r.label}×${r.count}`).join(" + ");
  const main = recipe.variants?.length
    ? recipe.variants.map((v) => `${v.label}(${fmtList(v.ingredients)})`).join(" 或 ")
    : fmtList(recipe.ingredients);
  const seas = recipe.seasonings
    ? Object.entries(recipe.seasonings)
      .filter(([, n]) => (n ?? 0) > 0)
      .map(([id, n]) => `${PANTRY_PACKS.find((p) => p.id === id)?.name ?? id}×${n}`)
      .join(" + ")
    : "";
  return seas ? `${main} + 调料[${seas}]` : main;
}

export function findFishDef(raw: string): (typeof FISH)[number] | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return FISH.find((f) => itemNameKey(f.id) === key || itemNameKey(f.name) === key);
}

function isFishId(id: string): boolean {
  return FISH.some((f) => f.id === id);
}

function isFishIngredientSpec(req: CulinaryIngredientSpec): boolean {
  if (req.kind === "category") return req.itemKind === "fish";
  if (req.kind === "item") return isFishId(req.id);
  return req.ids.some(isFishId);
}

function specAcceptsFish(req: CulinaryIngredientSpec, fishId: string): boolean {
  if (req.kind === "category") return req.itemKind === "fish";
  if (req.kind === "item") return req.id === fishId;
  return req.ids.includes(fishId);
}

function recipeVariants(recipe: CulinaryRecipe) {
  return recipe.variants?.length ? recipe.variants : [{ label: "标准", ingredients: recipe.ingredients }];
}

export function recipeHasFish(recipe: CulinaryRecipe): boolean {
  return recipeVariants(recipe).some((v) => v.ingredients.some(isFishIngredientSpec));
}

export function recipeAcceptsFish(recipe: CulinaryRecipe, fishId: string): boolean {
  return recipeVariants(recipe).some((v) => v.ingredients.some((req) => isFishIngredientSpec(req) && specAcceptsFish(req, fishId)));
}

/** 原子扣除烹饪原料（支持多变体配方并返回所消耗原料的星级和 ID，用于成品星级计算） */
export function takeCulinaryIngredients(
  bag: Item[],
  specs: readonly CulinaryIngredientSpec[],
  mode: "manual" | "economy" = "manual",
  opts?: { fishId?: string },
): {
  ok: true;
  nextBag: Item[];
  used: string[];
  consumed: Item[];
  remaining: Item[];
  usedItemMeta: Array<{ id: string; quality: number }>;
} | { ok: false; missing: string[] } {
  const virtual = bag.map((item) => ({ ...item }));
  const missing: string[] = [];
  const used: string[] = [];
  const consumed: Item[] = [];
  const usedItemMeta: Array<{ id: string; quality: number }> = [];
  const ordered = [
    ...specs.filter((r) => r.kind === "item"),
    ...specs.filter((r) => r.kind === "anyOf"),
    ...specs.filter((r) => r.kind === "category"),
  ];

  for (const req of ordered) {
    let left = req.count;
    const pinnedFish = opts?.fishId && isFishIngredientSpec(req) ? opts.fishId : undefined;
    if (pinnedFish && !specAcceptsFish(req, pinnedFish)) {
      missing.push(`${FISH.find((f) => f.id === pinnedFish)?.name ?? pinnedFish}×${left}`);
      continue;
    }
    // 优先使用高星食材，且不限制 nonSellable（特价蛋奶可做菜）
    const indices = virtual
      .map((slot, idx) => ({ slot, idx }))
      .filter(({ slot }) => {
        if (slot.count <= 0) return false;
        if (pinnedFish) return slot.id === pinnedFish;
        if (req.kind === "item") return slot.id === req.id;
        if (req.kind === "anyOf") return req.ids.includes(slot.id);
        return slot.kind === req.itemKind;
      })
      .sort((a, b) => mode === "economy" ? itemSellPrice(a.slot) - itemSellPrice(b.slot) : (b.slot.quality ?? 0) - (a.slot.quality ?? 0));

    for (const { slot } of indices) {
      if (left <= 0) break;
      const take = Math.min(slot.count, left);
      slot.count -= take;
      left -= take;
      consumed.push({ ...slot, count: take });
      used.push(`${itemDisplayName(slot)}×${take}`);
      for (let i = 0; i < take; i++) {
        usedItemMeta.push({ id: slot.id, quality: Math.max(0, Math.min(5, Math.floor(slot.quality ?? 0))) });
      }
    }
    if (left > 0) {
      const label = pinnedFish ? (FISH.find((f) => f.id === pinnedFish)?.name ?? pinnedFish) : req.label;
      missing.push(`${label}×${left}`);
    }
  }

  if (missing.length) return { ok: false, missing };
  return { ok: true, nextBag: virtual.filter((item) => item.count > 0), used, consumed, remaining: virtual, usedItemMeta };
}

// 百分比按工序定档，与学习门槛、季节和食用增益分开。
const COOKING_PERCENT: Record<string, number> = {
  ...Object.fromEntries(kitchenShows.map(d=>[d.id,135])),
  steamed_clams: 135, steamed_crab: 135, stir_greens: 135, egg_drop_soup: 135,
  bread: 135, garlic_baguette: 135, salt_croissant: 135,
  fried_egg: 135, pan_fried_fish: 135, veggie_stew: 135, berry_porridge: 135,
  mushroom_soup: 135, omelette: 135, caramel_pudding: 135, pour_over_coffee: 135,
  spring_floral_tea: 135, summer_melon_slush: 135, autumn_cranberry_malt: 135, winter_snowdrop_milk: 135,
  garlic_mayo_potato: 170, cheese_gratin: 170, cream_fish_soup: 170, sweet_sour_meat: 170,
  french_toast_sandwich: 170, peach_fruit_pie: 170, fresh_veggie_fruit_drink: 170,
  basil_sea_breeze: 170, iced_cheese_americano: 170,
  braised_beef: 190, hearty_feast: 190, goose_egg_souffle: 190, croissant_syrup_tart: 190,
  syrup_sparkling_drink: 190, red_brick_fruit_wine: 190, caviar_butter_toast: 210,
};

function ingredientBasis(item: Item): number {
  // 外购烘焙品按常规采购价核算，自制批次保留实际基价。星级只在出售时计入。
  if (!item.unitPrice && ["bread", "garlic_baguette", "salt_croissant"].includes(item.id)) {
    return catalogItem(item.id)!.buyPrice!;
  }
  return baseItemSellPrice(item);
}

/** 无副作用的单批试算。调用者确认容量和行动成功后再提交库存及灶台。 */
export function prepareCookingBatch(
  recipe: CulinaryRecipe, bag: Item[], pantry: StovePantry | undefined,
  mode: "manual" | "economy" = "manual",
  opts?: { fishId?: string },
) {
  const pantryTaken = consumePantrySeasonings(pantry, recipe.seasonings);
  if (!pantryTaken.ok) return { ok: false, reason: "pantry", missing: pantryTaken.missing } as const;
  const allVariants = recipeVariants(recipe);
  const variants = opts?.fishId
    ? allVariants.filter((v) => v.ingredients.some((req) => isFishIngredientSpec(req) && specAcceptsFish(req, opts.fishId!)))
    : allVariants;
  const missing: string[] = [];
  for (const variant of variants) {
    const taken = takeCulinaryIngredients(bag, variant.ingredients, mode, opts);
    if (!taken.ok) {
      const detail = taken.missing.join("、");
      missing.push(recipe.variants?.length ? variant.label + "缺(" + detail + ")" : detail);
      continue;
    }
    const quality = computeCookedQuality(taken.usedItemMeta, pantryTaken.consumedStarred);
    const entry = catalogItem(recipe.id)!;
    const percent = COOKING_PERCENT[recipe.id];
    if (!percent) throw new Error("未配置料理定价：" + recipe.id);
    const seasoningCost = PANTRY_PACKS.reduce((n, p) => n + p.unitPrice * (recipe.seasonings?.[p.id] ?? 0), 0);
    const basis = taken.consumed.reduce((n, item) => n + ingredientBasis(item) * item.count, seasoningCost);
    // 预览保留高星原料的机会成本，避免把品质溢价当作加工收益。
    const inputValue = taken.consumed.reduce((n, item) =>
      n + Math.max(ingredientBasis(item), itemSellPrice(item)) * item.count, seasoningCost);
    const unitPrice = Math.max(entry.sellPrice, Math.round(basis * percent / 100));
    const dish: Item = { ...itemStack(entry, 1), unitPrice, ...(quality ? { quality } : {}) };
    return {
      ok: true, dish, quality, entry, basis, inputValue, percent, seasoningCost, taken, pantryTaken,
      matchedVariantLabel: variant.label,
    } as const;
  }
  return { ok: false, reason: "ingredients", missing } as const;
}

const STAR_BOOST_ITEM_IDS = new Set([
  "simmered_fruit_syrup",
  "simmered_veggie_sauce",
  "simmered_stock_jelly",
  "pressed_oil",
]);

/** 按投入原料与星级调料槽计算成品星级；使用慢熬底料或高星自制油/酱可触发 +1 星跃升（上限 5 星） */
export function computeCookedQuality(
  usedItemMeta: ReadonlyArray<{ id: string; quality: number }>,
  consumedStarred: ReadonlyArray<{ id: StarredSeasoningId; star: number }>,
): number {
  const stars: number[] = [
    ...usedItemMeta.map((m) => m.quality),
    ...consumedStarred.map((s) => s.star),
  ];
  const avg = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : 0;
  const baseStar = Math.round(avg);
  const hasBoost = usedItemMeta.some((m) => STAR_BOOST_ITEM_IDS.has(m.id)) ||
    consumedStarred.some((s) => s.star >= 1);
  return Math.max(0, Math.min(5, baseStar + (hasBoost ? 1 : 0)));
}

export function scaleBuffByQuality(buff: BuffSpec, quality = 0): BuffSpec {
  const q = Math.max(0, Math.min(5, Math.floor(quality)));
  if (q < 3) return { ...buff };
  const mult = q >= 5 ? 1.5 : 1.25;
  const scaleInt = (v?: number) => (v !== undefined && v > 0 ? Math.max(v + 1, Math.round(v * mult)) : v);
  const scaleFloat = (v?: number) => (v !== undefined && v > 0 ? Number((v * mult).toFixed(2)) : v);
  return {
    ...(buff.atk !== undefined ? { atk: scaleInt(buff.atk) } : {}),
    ...(buff.def !== undefined ? { def: scaleInt(buff.def) } : {}),
    ...(buff.agi !== undefined ? { agi: scaleInt(buff.agi) } : {}),
    ...(buff.res !== undefined ? { res: scaleInt(buff.res) } : {}),
    ...(buff.healOnWin !== undefined ? { healOnWin: scaleInt(buff.healOnWin) } : {}),
    ...(buff.mineShield !== undefined ? { mineShield: scaleInt(buff.mineShield) } : {}),
    ...(buff.farmEnergySave !== undefined ? { farmEnergySave: scaleInt(buff.farmEnergySave) } : {}),
    ...(buff.forageEnergySave !== undefined ? { forageEnergySave: scaleInt(buff.forageEnergySave) } : {}),
    ...(buff.allEnergySave !== undefined ? { allEnergySave: scaleInt(buff.allEnergySave) } : {}),
    ...(buff.moveSpeedPct !== undefined ? { moveSpeedPct: scaleFloat(buff.moveSpeedPct) } : {}),
    ...(buff.fishingBiteBonus !== undefined ? { fishingBiteBonus: scaleFloat(buff.fishingBiteBonus) } : {}),
    ...(buff.rareFishBonus !== undefined ? { rareFishBonus: scaleFloat(buff.rareFishBonus) } : {}),
    ...(buff.harvestStarBonus !== undefined ? { harvestStarBonus: scaleFloat(buff.harvestStarBonus) } : {}),
    ...(buff.socialFriendshipBonus !== undefined ? { socialFriendshipBonus: scaleInt(buff.socialFriendshipBonus) } : {}),
  };
}

export function scaleRecoveryByQuality(val: number | undefined, quality = 0): number | undefined {
  if (val === undefined) return undefined;
  const q = Math.max(0, Math.min(5, Math.floor(quality)));
  if (q <= 0) return val;
  return Math.round(val * (1 + 0.1 * q));
}

export function formatBuffLabel(buff: BuffSpec): string {
  const parts: string[] = [];
  if (buff.atk) parts.push(`攻 +${buff.atk}`);
  if (buff.def) parts.push(`防 +${buff.def}`);
  if (buff.agi) parts.push(`敏 +${buff.agi}`);
  if (buff.res) parts.push(`抗 +${buff.res}`);
  if (buff.healOnWin) parts.push(`战后回血 +${buff.healOnWin}`);
  if (buff.mineShield) parts.push(`矿洞护盾 +${buff.mineShield}`);
  if (buff.farmEnergySave) parts.push(`每批农活省体 ${buff.farmEnergySave}`);
  if (buff.forageEnergySave) parts.push(`每次采集省体 ${buff.forageEnergySave}`);
  if (buff.allEnergySave) parts.push(`每次劳动省体 ${buff.allEnergySave}`);
  if (buff.moveSpeedPct) parts.push(`步行提速 ${Math.round(buff.moveSpeedPct * 100)}%`);
  if (buff.fishingBiteBonus) parts.push(`咬钩 +${Math.round(buff.fishingBiteBonus * 100)}%`);
  if (buff.rareFishBonus) parts.push(`优先抽取可钓稀鱼概率 ${Math.round(buff.rareFishBonus * 100)}%`);
  if (buff.harvestStarBonus) parts.push(`手收升一星概率 +${Math.round(buff.harvestStarBonus * 100)}%`);
  if (buff.socialFriendshipBonus) parts.push(`社交好感 +${buff.socialFriendshipBonus}`);
  return parts.join(" · ");
}

export function activeBotBuffs(
  bot: Pick<Bot, "combatBuff" | "foodBuff" | "drinkBuff" | "medicineBuff">,
  day?: number,
): {
  food?: DailyBuff;
  drink?: DailyBuff;
  medicine?: DailyBuff;
  totals: Required<Pick<DailyBuff,
    "atk" | "def" | "agi" | "res" | "healOnWin" | "mineShield" |
    "farmEnergySave" | "forageEnergySave" | "allEnergySave" |
    "moveSpeedPct" | "fishingBiteBonus" | "rareFishBonus" | "harvestStarBonus" | "socialFriendshipBonus">>;
  sources: string[];
} {
  const valid = (b?: DailyBuff) => (b && (day === undefined || b.day === day) ? b : undefined);
  const food = valid(bot.foodBuff);
  const drink = valid(bot.drinkBuff);
  const medicine = valid(bot.medicineBuff);
  const legacyCombat = !food && bot.combatBuff && (day === undefined || bot.combatBuff.day === day)
    ? bot.combatBuff
    : undefined;

  const list: Array<Partial<DailyBuff>> = [food, drink, medicine, legacyCombat].filter(Boolean) as Array<Partial<DailyBuff>>;
  const sum = (key: keyof DailyBuff) => list.reduce((acc, b) => acc + (typeof b[key] === "number" ? (b[key] as number) : 0), 0);

  return {
    food,
    drink,
    medicine,
    totals: {
      atk: sum("atk"),
      def: sum("def"),
      agi: sum("agi"),
      res: sum("res"),
      healOnWin: sum("healOnWin"),
      mineShield: sum("mineShield"),
      farmEnergySave: sum("farmEnergySave"),
      forageEnergySave: sum("forageEnergySave"),
      allEnergySave: sum("allEnergySave"),
      moveSpeedPct: Math.min(0.45, sum("moveSpeedPct")),
      fishingBiteBonus: sum("fishingBiteBonus"),
      rareFishBonus: sum("rareFishBonus"),
      harvestStarBonus: sum("harvestStarBonus"),
      socialFriendshipBonus: sum("socialFriendshipBonus"),
    },
    sources: list.map((b) => b.source).filter((s): s is string => Boolean(s)),
  };
}

// ============================================================
// 温蒂诊所 · 代配药剂（交材料 + 手工费，次日邮箱寄送，每日上限 20 份）
// ============================================================

export const WENDY_DAILY_ORDER_CAP = 20;

export interface WendyMedicineDef {
  id: string;
  name: string;
  aliases: readonly string[];
  fee: number;
  ingredients: readonly CulinaryIngredientSpec[];
  desc: string;
  passiveRevive?: boolean;
  buff?: BuffSpec;
}

export const WENDY_MEDICINES: readonly WendyMedicineDef[] = [
  { id:"agility_tonic", name:"轻身药剂", aliases:["轻身药"], fee:60,
    ingredients:[itemReq("monster_wing",2),itemReq("slime_gel",1)],
    desc:"当日敏捷 +3，占用药剂槽", buff:{agi:3} },
  {
    id: "gel_salve",
    name: "凝胶创伤膏",
    aliases: ["创伤膏", "凝胶药膏"],
    fee: 30,
    ingredients: [itemReq("slime_gel", 2)],
    desc: "即时恢复 55 生命（不占饮食增益槽）",
  },
  {
    id: "fish_oil_tonic",
    name: "鱼油调理剂",
    aliases: ["鱼油药剂", "调理剂"],
    fee: 50,
    ingredients: [itemReq("refined_fish_oil", 1), catReq("crop", 1)],
    desc: "即时恢复 40 生命与 45 体力（不占饮食增益槽）",
  },
  {
    id: "frost_clarity_dew",
    name: "寒晶清心露",
    aliases: ["清心露"],
    fee: 80,
    ingredients: [itemReq("crystal_shard", 1), itemReq("refined_fish_oil", 1)],
    desc: "即时恢复 65 体力、15 生命，当日元素抗性 +5",
    buff: { res: 5 },
  },
  {
    id: "thermal_guard_powder",
    name: "热泉护体散",
    aliases: ["护体散"],
    fee: 120,
    ingredients: [itemReq("obsidian_core", 1), itemReq("refined_fish_oil", 1)],
    desc: "恢复 25 生命与 15 体力，当日获得矿洞护盾 +12 与战后回血 +4",
    buff: { mineShield: 12, healOnWin: 4 },
  },
  {
    id: "root_regen_elixir",
    name: "根露再生药",
    aliases: ["再生药"],
    fee: 180,
    ingredients: [itemReq("root_dew", 1), itemReq("refined_fish_oil", 1)],
    desc: "回满生命并恢复 20 体力，当日战后持续回血 +8",
    buff: { healOnWin: 8 },
  },
  {
    id: "resin_iron_balm",
    name: "树脂铁壁膏",
    aliases: ["铁壁膏"],
    fee: 220,
    ingredients: [itemReq("world_tree_resin", 1), itemReq("refined_fish_oil", 1)],
    desc: "恢复 30 生命与 15 体力，当日物理防御 +8、元素抗性 +8",
    buff: { def: 8, res: 8 },
  },
  {
    id: "lumen_revive_elixir",
    name: "辉羽复苏剂",
    aliases: ["复苏晶瓶", "复苏剂"],
    fee: 350,
    ingredients: [itemReq("lumen_feather", 1), itemReq("root_dew", 1)],
    desc: "被动保命药：放背包即可，濒死时自动消耗 1 份免晕。动态矿洞恢复至 30 健康，年轮之梦恢复至 50 健康",
    passiveRevive: true,
  },
];

export function findWendyMedicine(raw: string): WendyMedicineDef | undefined {
  const key = itemNameKey(raw);
  if (!key) return undefined;
  return WENDY_MEDICINES.find((m) =>
    itemNameKey(m.id) === key ||
    itemNameKey(m.name) === key ||
    m.aliases.some((a) => itemNameKey(a) === key));
}

export function wendyDailyRemaining(world: Pick<World, "day" | "wendyDailyOrders">): number {
  const rec = world.wendyDailyOrders;
  if (!rec || rec.day !== world.day) return WENDY_DAILY_ORDER_CAP;
  return Math.max(0, WENDY_DAILY_ORDER_CAP - rec.count);
}

export function recordWendyOrder(world: Pick<World, "day" | "wendyDailyOrders">, count: number): void {
  if (!world.wendyDailyOrders || world.wendyDailyOrders.day !== world.day) {
    world.wendyDailyOrders = { day: world.day, count: 0 };
  }
  world.wendyDailyOrders.count += count;
}

export function formatMedicineIngredients(med: WendyMedicineDef): string {
  return med.ingredients.map((r) => `${r.label}×${r.count}`).join(" + ");
}

  /** 在矿洞或年轮之梦濒死时检查背包是否携带辉羽复苏剂；有则自动消耗 1 份并返回 true */
export function tryConsumeReviveElixir(bot: Pick<Bot, "bag">): boolean {
  const idx = bot.bag.findIndex((it) => it.id === "lumen_revive_elixir" && it.count > 0);
  if (idx < 0) return false;
  const slot = bot.bag[idx]!;
  slot.count -= 1;
  if (slot.count <= 0) bot.bag.splice(idx, 1);
  return true;
}

export function buildMedicineStack(med: WendyMedicineDef, count: number): Item {
  return itemStack(catalogItem(med.id)!, count);
}

// ============================================================
// 衣柜织物解锁与整套预设打包结算（预览 / 保存两段式共用）
// ============================================================

export const PRESET_PACK_CLOTH_COST = 5;
export const PRESET_PACK_GOLD_COST = 150;

export interface WardrobeEvaluation {
  blocked: boolean;
  reason?: string;
  usedPreset: boolean;
  hairChanged: boolean;
  neededKeys: string[];
  clothCost: number;
  goldCost: number;
  haveCloth: number;
  haveGold: number;
  canAfford: boolean;
  costLabel: string;
}

export function evaluateWardrobeCommit(
  bot: Pick<Bot, "appearance" | "unlockedWardrobe" | "bag" | "wallet">,
  nextAppearance: StoredAppearance,
  usedPreset = false,
): WardrobeEvaluation {
  const curNorm = normalizeAppearance(bot.appearance);
  const nextNorm = normalizeAppearance(nextAppearance);
  const owned = new Set(bot.unlockedWardrobe ?? extractWardrobeKeys(curNorm));
  const neededKeys = extractWardrobeKeys(nextNorm).filter((k) => !owned.has(k));

  const curOutfit = (curNorm.outfit ?? {}) as Record<string, unknown>;
  const nextOutfit = (nextNorm.outfit ?? {}) as Record<string, unknown>;
  const hairChanged =
    String(curOutfit.hairStyle ?? "") !== String(nextOutfit.hairStyle ?? "") ||
    String(curOutfit.hairColor ?? "").toLowerCase() !== String(nextOutfit.hairColor ?? "").toLowerCase();

  const haveCloth = bot.bag
    .filter((i) => i.id === "wool_cloth" || i.id === "down_cloth")
    .reduce((s, i) => s + Math.max(0, i.count), 0);
  const haveGold = bot.wallet;

  if (usedPreset) {
    if (neededKeys.length > 0) {
      const clothCost = PRESET_PACK_CLOTH_COST;
      const goldCost = PRESET_PACK_GOLD_COST;
      const canAfford = haveCloth >= clothCost && haveGold >= goldCost;
      return {
        blocked: false,
        usedPreset: true,
        hairChanged,
        neededKeys,
        clothCost,
        goldCost,
        haveCloth,
        haveGold,
        canAfford,
        costLabel: `整套预设打包解锁：任意织物×${clothCost} + ${goldCost} G（含预设发型发色）`,
        ...(!canAfford
          ? {
              reason: `整套预设解锁需要任意织物×${clothCost}（当前 ${haveCloth}）+ ${goldCost} G（当前 ${haveGold} G）`,
            }
          : {}),
      };
    }
    if (hairChanged) {
      const goldCost = PRESET_PACK_GOLD_COST;
      const canAfford = haveGold >= goldCost;
      return {
        blocked: false,
        usedPreset: true,
        hairChanged,
        neededKeys: [],
        clothCost: 0,
        goldCost,
        haveCloth,
        haveGold,
        canAfford,
        costLabel: `预设服饰均已拥有，仅需发型造型费 ${goldCost} G`,
        ...(!canAfford ? { reason: `切换预设发型需要 ${goldCost} G（当前 ${haveGold} G）` } : {}),
      };
    }
    return {
      blocked: false,
      usedPreset: true,
      hairChanged: false,
      neededKeys: [],
      clothCost: 0,
      goldCost: 0,
      haveCloth,
      haveGold,
      canAfford: true,
      costLabel: "免费换穿（服饰与发型均已拥有）",
    };
  }

  if (hairChanged) {
    return {
      blocked: true,
      reason: "发型与发色不能在农舍衣柜单独更改，请前往「语花」造型区找克莱儿更换（150 G），或直接选整套预设（5 织物 + 150 G 一站解锁）",
      usedPreset: false,
      hairChanged: true,
      neededKeys,
      clothCost: neededKeys.length,
      goldCost: PRESET_PACK_GOLD_COST,
      haveCloth,
      haveGold,
      canAfford: false,
      costLabel: "需去语花找克莱儿更换发型（150 G）",
    };
  }

  const clothCost = neededKeys.length;
  const canAfford = haveCloth >= clothCost;
  return {
    blocked: false,
    usedPreset: false,
    hairChanged: false,
    neededKeys,
    clothCost,
    goldCost: 0,
    haveCloth,
    haveGold,
    canAfford,
    costLabel: clothCost > 0 ? `消耗任意织物×${clothCost} 永久解锁 ${clothCost} 件新服饰` : "免费微调 / 换穿已拥有服饰",
    ...(!canAfford
      ? {
          reason: `解锁 ${clothCost} 件新服饰（${neededKeys.join("、")}）需要任意织物×${clothCost}（当前 ${haveCloth} 块）；可用织布机自制或在玛茜牧场每日限购 1 块`,
        }
      : {}),
  };
}

export function commitWardrobeAppearance(
  bot: Bot,
  nextAppearance: StoredAppearance,
  usedPreset = false,
): {
  ok: true;
  evaluation: WardrobeEvaluation;
  clothUsed: string[];
  goldSpent: number;
  unlockedNow: string[];
} | { ok: false; error: string; evaluation: WardrobeEvaluation } {
  if (!bot.unlockedWardrobe) {
    bot.unlockedWardrobe = extractWardrobeKeys(bot.appearance);
  }
  const evaluation = evaluateWardrobeCommit(bot, nextAppearance, usedPreset);
  if (evaluation.blocked || !evaluation.canAfford) {
    return { ok: false, error: evaluation.reason ?? "不满足保存穿搭条件", evaluation };
  }

  const clothUsed: string[] = [];
  if (evaluation.clothCost > 0) {
    const taken = takeCulinaryIngredients(bot.bag, [
      { kind: "anyOf", ids: ["wool_cloth", "down_cloth"], label: "任意织物（毛呢布/羽绒布）", count: evaluation.clothCost },
    ]);
    if (!taken.ok) {
      return { ok: false, error: `织物不足：${taken.missing.join("、")}`, evaluation };
    }
    bot.bag = taken.nextBag;
    clothUsed.push(...taken.used);
  }
  if (evaluation.goldCost > 0) {
    bot.wallet -= evaluation.goldCost;
  }
  if (evaluation.neededKeys.length > 0) {
    bot.unlockedWardrobe = [...new Set([...bot.unlockedWardrobe, ...evaluation.neededKeys])];
  }
  archiveWorn(bot);
  bot.appearance = normalizeAppearance(nextAppearance);
  archiveWorn(bot);
  return {
    ok: true,
    evaluation,
    clothUsed,
    goldSpent: evaluation.goldCost,
    unlockedNow: evaluation.neededKeys,
  };
}

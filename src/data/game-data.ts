import { readFileSync } from "node:fs";
import type { Item, Season } from "../types.ts";
import { catalogItem } from "./items.ts";
export { BREAD } from "./items.ts";

export interface CropDef {
  id: string;
  name: string;
  seedName: string;
  legacyName: string;
  legacySeedName: string;
  category: string;
  seasons: Season[];
  growDays: number;
  regrowDays: number | null;
  seedBuyPrice: number;
  cropSellPrice: number;
  harvestQuantity: { min: number; max: number };
}

let catalog: CropDef[] | undefined;
const CROP_ALIASES: Readonly<Record<string, readonly string[]>> = { hyacinth: ["蓝鸢尾", "蓝爵"] };

// 退役品种换成当前目录里相近的作物，旧档不留下无法生长或交易的 ID。
const LEGACY_CROP_ID_MAP = new Map(Object.entries({
  "24": "parsnip", "188": "green_bean", "190": "cauliflower", "192": "potato",
  "248": "garlic", "250": "kale", "252": "carrot", "400": "strawberry",
  "271": "rice", "591": "tulip", "597": "hyacinth", blue_jazz: "hyacinth", Carrot: "carrot",
  "433": "coffee_bean", "254": "melon", "256": "tomato", "258": "blueberry",
  "260": "hot_pepper", "264": "radish", "266": "red_cabbage", "268": "cucumber",
  "304": "basil", "376": "sunflower", "593": "sunflower", SummerSquash: "summer_squash",
  "830": "yam", "270": "corn", "262": "wheat", "421": "sunflower",
  "276": "pumpkin", "272": "eggplant", "274": "artichoke", "300": "bok_choy",
  "398": "grape", "282": "cranberry", "278": "bok_choy", "280": "yam",
  "284": "bok_choy", "417": "cranberry", "595": "sunflower", Broccoli: "broccoli",
  Powdermelon: "winter_turnip", "454": "grape", "90": "hot_pepper", "832": "melon",
  "889": "melon", "815": "kale", "771": "wheat",
}));

export function crops(): CropDef[] {
  return catalog ??= JSON.parse(readFileSync(new URL("../../data/crops.json", import.meta.url), "utf8")) as CropDef[];
}

export function cropById(id: string): CropDef | undefined {
  const canonical = LEGACY_CROP_ID_MAP.get(id) ?? id;
  return crops().find((c) => c.id === canonical);
}

export function itemNameKey(name: string): string {
  return name
    .replace(/[（(]\s*\d+\s*星\s*[）)]/gu, "")
    .replace(/★+/gu, "")
    .trim()
    .toLowerCase();
}

export function cropByName(name: string): CropDef | undefined {
  const key = itemNameKey(name);
  return cropById(name.trim()) ?? crops().find(
    (c) => c.name === key || itemNameKey(c.legacyName) === key || CROP_ALIASES[c.id]?.includes(key),
  );
}

/** 中文种子名优先，同时接受旧英文种子名及旧工具的简称。 */
export function cropBySeedName(name: string): CropDef | undefined {
  const key = itemNameKey(name);
  const bare = key.replace(/\s*seeds?$/i, "");
  return crops().find(
    (c) => c.seedName === key ||
      CROP_ALIASES[c.id]?.some((alias) => `${alias}种子` === key) ||
      itemNameKey(c.legacySeedName).replace(/\s*seeds?$/i, "") === bare ||
      itemNameKey(c.legacyName) === bare,
  );
}

export function itemDisplayName(item: Item): string {
  if (item.kind !== "seed" && item.kind !== "crop") return catalogItem(item.id, item.kind)?.name ?? item.name;
  const crop = cropById(item.id);
  return (item.kind === "seed" ? crop?.seedName : crop?.name) ?? catalogItem(item.id, item.kind)?.name ?? item.name;
}

/** 已知物品的显示名和旧名可以互换，但种子与收成不是同一堆。 */
export function matchesItemName(item: Item, input: string): boolean {
  const key = itemNameKey(input);
  if (itemNameKey(item.name) === key || itemNameKey(itemDisplayName(item)) === key) return true;
  if (item.kind !== "seed" && key === itemNameKey(item.id)) return true;
  if (item.kind !== "seed" && item.kind !== "crop") {
    const entry = catalogItem(item.id, item.kind);
    return entry?.id === key || (entry?.aliases?.some((alias) => itemNameKey(alias) === key) ?? false);
  }
  const crop = cropById(item.id);
  if (!crop) return false;
  if (item.kind === "crop") return cropByName(input) === crop;
  return itemNameKey(crop.legacySeedName) === key ||
    (CROP_ALIASES[crop.id]?.some((alias) => `${alias}种子` === key) ?? false);
}

/** 麦金百货与语花使用同一目录价。 */
export function cheapestSeedPrice(crop: CropDef): number {
  return crop.seedBuyPrice;
}

/** 开局只发春季、八天内成熟、价格 1–100 G 的蔬果种子。 */
export function starterCrops(): CropDef[] {
  return crops()
    .filter((c) =>
      c.seasons.includes("spring") &&
      c.growDays <= 8 &&
      (c.category === "vegetable" || c.category === "fruit") &&
      c.seedBuyPrice > 0 && c.seedBuyPrice <= 100,
    )
    .sort((a, b) => a.seedBuyPrice - b.seedBuyPrice);
}

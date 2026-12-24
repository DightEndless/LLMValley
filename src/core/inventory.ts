import type { Bot, Item } from "../types.ts";
import { fishPrice } from "../data/fish.ts";
import { cropById, cropByName } from "../data/game-data.ts";
import { catalogItem } from "../data/items.ts";

export const MAX_STACK_SIZE = 99;
export const DEFAULT_BAG_CAPACITY = 16;
export const EXPANDED_BAG_CAPACITY = 28;
export const MAX_BAG_CAPACITY = 40;
export const CHEST_CAPACITY = 36;
export const EXPANDED_CHEST_CAPACITY = 72;
export const CHEST_TIER2_CAPACITY = 108;
export const CHEST_TIER3_CAPACITY = 144;

export function chestCapacity(world: { farmUpgrades?: readonly string[] }): number {
  if (world.farmUpgrades?.includes("chest_upgrade_3")) return CHEST_TIER3_CAPACITY;
  if (world.farmUpgrades?.includes("chest_upgrade_2")) return CHEST_TIER2_CAPACITY;
  return world.farmUpgrades?.includes("chest_upgrade") ? EXPANDED_CHEST_CAPACITY : CHEST_CAPACITY;
}

export function bagCapacity(bot: Pick<Bot, "bagCapacity">): number {
  return typeof bot.bagCapacity === "number" && Number.isInteger(bot.bagCapacity) && bot.bagCapacity > 0
    ? bot.bagCapacity
    : DEFAULT_BAG_CAPACITY;
}

function matchingStacks(list: Item[], item: Item): Item[] {
  if (item.kind === "tool" || item.kind === "equipment") return [];
  const q = item.quality ?? 0;
  const p = item.unitPrice ?? 0;
  return list.filter((i) =>
    i.id === item.id &&
    i.kind === item.kind &&
    i.name === item.name &&
    i.ownerId === item.ownerId &&
    Boolean(i.nonSellable) === Boolean(item.nonSellable) &&
    (i.quality ?? 0) === q &&
    (i.unitPrice ?? 0) === p);
}

const pouchIds = new Set(["slime_gel","crystal_shard","obsidian_core","hard_carapace","monster_wing","glow_gland","monster_essence"]);

// The pouch is a partition of the real stacks, never a second inventory.
export function bagUsage(list: readonly Item[], enabled = false) {
  const pouch = new Map<string, number>();
  let slots = 0;
  for (const item of list) {
    if (!enabled || !pouchIds.has(item.id)) { slots++; continue; }
    const used = pouch.get(item.id) ?? 0;
    const n = Math.min(20 - used, item.count);
    pouch.set(item.id, used + n);
    if (item.count > n) slots++;
  }
  return {slots, pouch};
}

export function canAddItemStack(list: readonly Item[], item: Item, capacity = CHEST_CAPACITY, pouch = false): boolean {
  if (item.count <= 0) return true;
  if (pouch) {
    const next = list.map(x => ({...x}));
    return addItemStack(next,item,Infinity) && bagUsage(next,true).slots <= capacity;
  }
  if (item.kind === "tool" || item.kind === "equipment") {
    return list.length + 1 <= capacity;
  }
  const matches = matchingStacks(list as Item[], item);
  const existingRoom = matches.reduce((sum, s) => sum + Math.max(0, MAX_STACK_SIZE - s.count), 0);
  const remaining = Math.max(0, item.count - existingRoom);
  const extraSlots = remaining > 0 ? Math.ceil(remaining / MAX_STACK_SIZE) : 0;
  return list.length + extraSlots <= capacity;
}

export function addItemStack(list: Item[], item: Item, capacity = CHEST_CAPACITY, pouch = false): boolean {
  if (item.count <= 0) return true;
  if (!canAddItemStack(list, item, capacity, pouch)) return false;

  if (item.kind === "tool" || item.kind === "equipment") {
    list.push({ ...item });
    return true;
  }

  let left = item.count;
  for (const existing of matchingStacks(list, item)) {
    if (left <= 0) break;
    const room = Math.max(0, MAX_STACK_SIZE - existing.count);
    if (room <= 0) continue;
    const add = Math.min(room, left);
    existing.name = item.name;
    existing.count += add;
    left -= add;
  }

  while (left > 0) {
    const chunk = Math.min(MAX_STACK_SIZE, left);
    list.push({ ...item, count: chunk });
    left -= chunk;
  }
  return true;
}

export function canAddToBag(bot: Bot, item: Item): boolean {
  return canAddItemStack(bot.bag, item, bagCapacity(bot),bot.materialPouch);
}

export function addToBag(bot: Bot, item: Item, capacity = bagCapacity(bot)): boolean {
  return addItemStack(bot.bag, item, capacity,bot.materialPouch);
}

/** 使用真实堆叠规则在独立副本上模拟整批入包，失败不修改任何原有堆叠。 */
function simulateBagItems(bot: Bot, items: readonly Item[], capacity: number): Item[] | undefined {
  const bag = bot.bag.map((item) => ({ ...item }));
  for (const item of items) {
    if (!addItemStack(bag, item, capacity,bot.materialPouch)) return undefined;
  }
  return bag;
}

export function canAddItemsToBag(bot: Bot, items: readonly Item[], capacity = bagCapacity(bot)): boolean {
  return simulateBagItems(bot, items, capacity) !== undefined;
}

export function addItemsToBag(bot: Bot, items: readonly Item[], capacity = bagCapacity(bot)): boolean {
  const bag = simulateBagItems(bot, items, capacity);
  if (!bag) return false;
  bot.bag = bag;
  return true;
}

export function formatStarTag(quality?: number): string {
  const q = Math.max(0, Math.min(5, Math.floor(quality ?? 0)));
  return q > 0 ? `（${q}星）` : "";
}

export function baseItemSellPrice(item: Item): number {
  if (typeof item.unitPrice === "number" && item.unitPrice > 0) return item.unitPrice;
  if (item.kind === "fish") return fishPrice(item.id) ?? 10;
  if (item.kind === "seed") return Math.floor((cropById(item.id)?.seedBuyPrice ?? 0) / 2);
  if (item.kind === "crop") {
    return cropById(item.id)?.cropSellPrice
      ?? cropByName(item.name)?.cropSellPrice
      ?? catalogItem(item.id, "crop")?.sellPrice
      ?? 10;
  }
  return catalogItem(item.id, item.kind)?.sellPrice ?? 10;
}

export function itemSellPrice(item: Item): number {
  const base = baseItemSellPrice(item);
  const q = Math.max(0, Math.min(5, Math.floor(item.quality ?? 0)));
  return q > 0 ? Math.round(base * (1 + 0.2 * q)) : base;
}

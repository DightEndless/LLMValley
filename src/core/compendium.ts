import { FISH } from "../data/fish.ts";
import { crops } from "../data/game-data.ts";
import { catalogItem } from "../data/items.ts";
import type { Bot, CompendiumCategory, MapId } from "../types.ts";
import { enqueueMail } from "./mailbox.ts";
import { remember } from "./memory.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 全存档共享《山谷图鉴》：5 大独立分类 + 自动收录 + 里程碑奖励 + 场景缺口提示
// ============================================================

export const COMPENDIUM_LABELS: Readonly<Record<CompendiumCategory, string>> = {
  crops: "农作物",
  livestock: "畜牧蛋奶",
  fish: "鱼类",
  forage_mine: "矿产与采集",
  artisan_cooking: "料理与加工",
};

const LIVESTOCK_IDS = [
  "egg",
  "large_egg",
  "goose_egg",
  "goose_down",
  "milk",
  "large_milk",
  "wool",
  "fresh_chicken",
  "fresh_goose",
  "fresh_mutton",
  "fresh_beef",
] as const;
const FORAGE_MINE_IDS = [
  "wild_fern",
  "wild_mushroom",
  "wild_berry",
  "wood",
  "stone",
  "copper_ore",
  "iron_ore",
  "gold_ore",
  "deep_sea_ore",
  "obsidian_ore",
  "lumen_ore",
  "quartz",
  "clay",
] as const;
const ARTISAN_COOKING_IDS = [
  "copper_bar",
  "iron_bar",
  "gold_bar",
  "pressurized_copper_bar",
  "obsidian_alloy",
  "lumen_gold_bar",
  "red_brick",
  "fruit_jam",
  "pickled_veggie",
  "dried_mushroom",
  "dried_fern",
  "dried_fish",
  "jerky",
  "dried_fruit",
  "dried_veggie",
  "cold_pressed_juice",
  "veggie_juice",
  "pressed_oil",
  "floral_oil",
  "dried_flowers",
  "refined_fish_oil",
  "simmered_fruit_syrup",
  "simmered_veggie_sauce",
  "simmered_stock_jelly",
  "caviar",
  "flour",
  "bread",
  "garlic_baguette",
  "salt_croissant",
  "mayonnaise",
  "artisan_cheese",
  "wool_cloth",
  "down_cloth",
  "veggie_stew",
  "pan_fried_fish",
  "mushroom_soup",
  "berry_porridge",
  "hearty_feast",
  "omelette",
  "cheese_gratin",
  "cream_fish_soup",
] as const;

export interface CompendiumEntryMeta {
  id: string;
  name: string;
  category: CompendiumCategory;
}

function buildCatalog(): CompendiumEntryMeta[] {
  const entries: CompendiumEntryMeta[] = [];
  for (const crop of crops()) {
    entries.push({ id: crop.id, name: crop.name, category: "crops" });
  }
  for (const id of LIVESTOCK_IDS) {
    const item = catalogItem(id);
    if (item) entries.push({ id: item.id, name: item.name, category: "livestock" });
  }
  for (const fish of FISH) {
    entries.push({ id: fish.id, name: fish.name, category: "fish" });
  }
  for (const id of FORAGE_MINE_IDS) {
    const item = catalogItem(id);
    if (item) entries.push({ id: item.id, name: item.name, category: "forage_mine" });
  }
  for (const id of ARTISAN_COOKING_IDS) {
    const item = catalogItem(id);
    if (item) entries.push({ id: item.id, name: item.name, category: "artisan_cooking" });
  }
  return entries;
}

export const COMPENDIUM_ENTRIES: readonly CompendiumEntryMeta[] = buildCatalog();
const ENTRY_BY_ID = new Map(COMPENDIUM_ENTRIES.map((e) => [e.id, e]));
const CATEGORIES: readonly CompendiumCategory[] = [
  "crops",
  "livestock",
  "fish",
  "forage_mine",
  "artisan_cooking",
];

export function compendiumEntryName(itemId: string): string {
  return ENTRY_BY_ID.get(itemId)?.name ?? catalogItem(itemId)?.name ?? itemId;
}

export function compendiumEntriesByCategory(category: CompendiumCategory): CompendiumEntryMeta[] {
  return COMPENDIUM_ENTRIES.filter((entry) => entry.category === category);
}

export function recordCompendiumDiscovery(
  world: GameWorld,
  bot: Bot | undefined,
  itemId: string,
): { isNew: boolean; category?: CompendiumCategory; milestone?: string } {
  const meta = ENTRY_BY_ID.get(itemId);
  if (!meta) return { isNew: false };
  const store = (world.compendium ??= { discovered: [], milestonesClaimed: [] });
  if (store.discovered.includes(meta.id)) return { isNew: false };

  store.discovered.push(meta.id);
  const catLabel = COMPENDIUM_LABELS[meta.category];
  const noteText = `图鉴新收录（${catLabel}）：${meta.name}`;
  if (bot) {
    remember(bot, world.time, noteText, 6);
    world.pushEvent({
      type: "compendium_new",
      category: "milestone",
      baseScore: 22,
      bot: bot.name,
      text: `${bot.name}点亮了《山谷图鉴·${catLabel}》新条目：${meta.name}`,
    });
  } else {
    world.pushEvent({
      type: "compendium_new",
      category: "milestone",
      baseScore: 22,
      text: `农场产线点亮了《山谷图鉴·${catLabel}》新条目：${meta.name}`,
    });
  }

  // 检查 50% 与 100% 里程碑并投递祝贺奖金邮件
  const catEntries = compendiumEntriesByCategory(meta.category);
  const discoveredSet = new Set(store.discovered);
  const count = catEntries.filter((e) => discoveredSet.has(e.id)).length;
  const total = catEntries.length;
  let milestone: string | undefined;

  const checkTier = (pct: 50 | 100, needed: number, gold: number) => {
    const key = `${meta.category}:${pct}`;
    if (count >= needed && !store.milestonesClaimed.includes(key)) {
      store.milestonesClaimed.push(key);
      milestone = `《山谷图鉴·${catLabel}》达成 ${pct}%（${count}/${total}）`;
      enqueueMail(world, {
        day: world.day,
        fromId: "npc_11",
        fromName: "镇长奥古斯",
        subject: `${milestone}祝贺信`,
        body: `恭喜你们在《山谷图鉴·${catLabel}》达成 ${pct}% 收集进度（${count}/${total}）！市政厅特附上 ${gold} G 博物奖励金。`,
        gold,
      });
      world.log("narration", `${milestone}，市政厅已向农舍邮箱寄出 ${gold} G 奖励`);
    }
  };

  checkTier(50, Math.ceil(total * 0.5), 150);
  checkTier(100, total, 400);

  return { isNew: true, category: meta.category, ...(milestone ? { milestone } : {}) };
}

export function compendiumSummary(world: Pick<GameWorld, "compendium">) {
  const discovered = new Set(world.compendium?.discovered ?? []);
  const categories = Object.fromEntries(
    CATEGORIES.map((cat) => {
      const entries = compendiumEntriesByCategory(cat);
      const count = entries.filter((e) => discovered.has(e.id)).length;
      return [cat, { label: COMPENDIUM_LABELS[cat], count, total: entries.length }];
    }),
  ) as Record<CompendiumCategory, { label: string; count: number; total: number }>;

  const totalFound = COMPENDIUM_ENTRIES.filter((e) => discovered.has(e.id)).length;
  const totalAll = COMPENDIUM_ENTRIES.length;
  const line = CATEGORIES.map((c) => `${categories[c].label} ${categories[c].count}/${categories[c].total}`).join(" · ");
  return {
    totalFound,
    totalAll,
    categories,
    line: `${line}（总计 ${totalFound}/${totalAll}）`,
  };
}

/** 按当前所在地图与季节，返回最多 4 项未收录缺口提示 */
export function contextualCompendiumHints(
  world: Pick<GameWorld, "compendium" | "season">,
  map: MapId,
): string[] {
  const discovered = new Set(world.compendium?.discovered ?? []);
  const missing: string[] = [];

  if (map === "beach" || map === "lake") {
    for (const fish of FISH) {
      if (fish.water !== map || discovered.has(fish.id)) continue;
      if (fish.seasons && !fish.seasons.includes(world.season)) continue;
      missing.push(`${fish.name}（${fish.depth === "deep" ? "深水" : "浅水"}）`);
      if (missing.length >= 4) break;
    }
    return missing;
  }

  if (map === "farm" || map === "in_shop_general" || map === "in_shop_flower") {
    for (const crop of crops()) {
      if (!crop.seasons.includes(world.season) || discovered.has(crop.id)) continue;
      missing.push(crop.name);
      if (missing.length >= 4) break;
    }
    return missing;
  }

  if (map === "house") {
    for (const id of ARTISAN_COOKING_IDS) {
      if (discovered.has(id)) continue;
      const item = catalogItem(id);
      if (item) missing.push(item.name);
      if (missing.length >= 4) break;
    }
    return missing;
  }

  if (map === "forest" || map === "mountain") {
    for (const id of FORAGE_MINE_IDS) {
      if (discovered.has(id)) continue;
      const item = catalogItem(id);
      if (item) missing.push(item.name);
      if (missing.length >= 4) break;
    }
    return missing;
  }

  return missing;
}

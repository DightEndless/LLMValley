import { cropExtra } from "./talent-effects.ts";
import { activeBotBuffs } from "./culinary.ts";
import type { Bot, Item, Plot } from "../types.ts";
import { cropById, type CropDef } from "../data/game-data.ts";
import { catalogItem } from "../data/items.ts";
import { recordCompendiumDiscovery } from "./compendium.ts";
import { FODDER_GRASS_DEF, plotQualityBonus } from "./fertilizer.ts";
import { addItemStack, bagCapacity } from "./inventory.ts";
import { farmProduceStarBonus, grantResearchXp } from "./research.ts";
import type { GameWorld } from "./world.ts";

interface HarvestSelection {
  bag: Item[];
  entries: Array<{ plot: Plot; item: Item; crop?: CropDef }>;
  remaining: number;
}

export function prepareHarvest(world: GameWorld, bot: Bot, plots: Plot[], targetId: string): HarvestSelection {
  const bag = bot.bag.map((item) => ({ ...item }));
  const entries: HarvestSelection["entries"] = [];
  const { harvestStarBonus } = activeBotBuffs(bot, world.day).totals;
  const cropQuality = farmProduceStarBonus(world, "crop");
  const greenhouseStar = targetId === "farm_greenhouse" && (world.townProjects?.farmGreenhouse?.tier ?? 0) >= 3 ? 1 : 0;
  for (const plot of plots) {
    const isHay = plot.crop!.id === FODDER_GRASS_DEF.id;
    const crop = isHay ? undefined : cropById(plot.crop!.id);
    if (!isHay && !crop) continue;
    const extraStar = crop && harvestStarBonus > 0 && Math.random() < harvestStarBonus ? 1 : 0;
    const star = Math.min(5, cropQuality + plotQualityBonus(plot, world.day) + greenhouseStar + extraStar);
    const item: Item = isHay
      ? { id: "hay", name: catalogItem("hay")!.name, kind: "material", count: FODDER_GRASS_DEF.harvestCount }
      : { id: crop!.id, name: crop!.name, kind: "crop", count: crop!.harvestQuantity.min + cropExtra(world) };
    if (star > 0) item.quality = star;
    if (addItemStack(bag, item, bagCapacity(bot), bot.materialPouch)) entries.push({ plot, item, crop });
  }
  return { bag, entries, remaining: plots.length - entries.length };
}

export function commitHarvest(world: GameWorld, bot: Bot, selection: HarvestSelection) {
  bot.bag = selection.bag;
  const gained: Record<string, number> = {};
  const regrowing = new Set<string>();
  for (const { plot, item, crop } of selection.entries) {
    gained[item.name] = (gained[item.name] ?? 0) + item.count;
    if (crop) {
      recordCompendiumDiscovery(world, bot, crop.id);
      if (crop.regrowDays !== null && crop.regrowDays > 0) {
        plot.crop!.daysWatered = Math.max(0, crop.growDays - crop.regrowDays);
        plot.crop!.stage = 3;
        regrowing.add(`${crop.name}留在地里，再浇水 ${crop.regrowDays} 天可再次收获`);
        continue;
      }
    }
    plot.crop = undefined;
    plot.tilled = true;
    plot.wateredToday = world.weather.type === "rain" && plot.map !== "farm_greenhouse";
  }
  grantResearchXp(world, bot, "farming_ranch", Math.max(2, selection.entries.length * 2));
  return { gained, regrowth: [...regrowing].join("；") };
}

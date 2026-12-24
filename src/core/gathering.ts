import type { Bot, Item } from "../types.ts";
import { resourceItem } from "../data/items.ts";
import type { ResourceNode } from "../data/uplands.ts";
import { miningYieldMultiplier } from "./research.ts";
import { axeSpec, pickaxeSpec, toolLevel } from "./tool-levels.ts";

export function gatheringToolBonus(bot: Bot, node: ResourceNode): number {
  const pickaxe = pickaxeSpec(toolLevel(bot, "pickaxe"));
  const axe = axeSpec(toolLevel(bot, "axe"));
  if (node.item.kind === "mineral") return pickaxe.openMineralBonus;
  if (node.item.id === "stone") return pickaxe.openStoneBonus;
  if (node.item.id === "wood") return axe.forestWoodBonus;
  return 0;
}

export function gatheringItems(bot: Bot, node: ResourceNode, bonusOre: number): Item[] {
  const baseCount = node.item.count + bonusOre;
  const multiplier = node.action === "mine" ? miningYieldMultiplier(bot) : 1;
  const items = [{ ...node.item, count: multiplier > 1 ? Math.ceil(baseCount * multiplier) : baseCount }];
  if (node.item.kind === "mineral") items.push(resourceItem("stone", 3).item);
  return items;
}

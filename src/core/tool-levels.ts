import type { Bot, ToolLevels } from "../types.ts";

export const DEFAULT_TOOL_LEVELS: Readonly<ToolLevels> = { wateringCan: 1, hoe: 1, pickaxe: 1, fishingRod: 1 };

export function toolLevel(bot: Bot, tool: keyof ToolLevels): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const level = bot.tools?.[tool];
  return level === 2 || level === 3 || level === 4 || level === 5 || level === 6 || level === 7 ? level : 1;
}

export function fieldWorkEnergy(count: number, level: 1 | 2 | 3 | 4 | 5 | 6 | 7, discount = 0): number {
  const effective = Math.min(3, level);
  return Math.round(count * Math.max(1, 2 - (effective - 1) * 0.5 - discount));
}

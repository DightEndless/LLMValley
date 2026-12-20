import { activeBotBuffs } from "./culinary.ts";
import type { Bot } from "../types.ts";

export function appetiteCue(hunger: number): string {
  if (hunger <= 0) return "胃里空得发疼，干活多费一半体力。再饿下去会伤身体，空腹也睡不踏实。";
  if (hunger < 20) return "饿得有点发软，干活多费四分之一体力，晚上也睡不踏实。";
  if (hunger < 40) return "肚子开始咕咕叫了，有点想吃东西。";
  return hunger >= 80 ? "吃得很饱，干活能省一成体力。" : "";
}

// Charge in hundredths so short jobs also benefit from a meal.
export function workCost(bot: Bot, base: number, day?: number, task?: "farm" | "forage"): number {
  // One discount per work action, including a batch. Paid work never becomes free.
  if (day !== undefined && base > 0) {
    const buffs = activeBotBuffs(bot, day).totals;
    const specific = task === "farm" ? buffs.farmEnergySave : task === "forage" ? buffs.forageEnergySave : 0;
    base = Math.max(1, base - buffs.allEnergySave - specific);
  }
  const rate = bot.hunger <= 0 ? 150 : bot.hunger < 20 ? 125 : bot.hunger >= 80 ? 90 : 100;
  return Math.round(base * rate) / 100;
}

export function spendWork(bot: Bot, cost: number) {
  bot.energy = Math.round((bot.energy - cost) * 100) / 100;
  bot.hunger = Math.max(0, Math.round((bot.hunger - cost / 5) * 1000) / 1000);
}

// Absolute ten-minute boundaries survive saving, pausing and event subdivision.
export function digest(bot: Bot, from: number, to: number) {
  if (bot.asleep) return;
  const ticks = Math.floor(to / 10) - Math.floor(from / 10);
  if (ticks <= 0) return;
  const emptyTicks = Math.max(0, ticks - Math.ceil(bot.hunger));
  bot.hunger = Math.max(0, Math.round((bot.hunger - ticks) * 1000) / 1000);
  if (emptyTicks && bot.hp > 20) bot.hp = Math.max(20, Math.round((bot.hp - emptyTicks / 2) * 100) / 100);
}

export function morningEnergy(hunger: number, stove: boolean) {
  return Math.min(100, (hunger <= 0 ? 60 : hunger < 20 ? 80 : 100) + (stove ? 15 : 0));
}

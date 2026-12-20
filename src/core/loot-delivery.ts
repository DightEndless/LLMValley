import type { Bot, Item } from "../types.ts";
import { addToBag } from "./inventory.ts";
import { enqueueMail } from "./mailbox.ts";
import type { GameWorld } from "./world.ts";

export interface LootDelivery {
  bagged: Item[];
  pending: Item[];
  /** 可直接用于战报，待领物品明确标注去向。 */
  gained: string[];
  message: string;
}

/** 不可回滚的战利品/回礼逐项入包，装不下的整项合为一封农舍寄存信。 */
export function deliverLoot(world: GameWorld, bot: Bot, items: readonly Item[], source: string): LootDelivery {
  const bagged: Item[] = [];
  const pending: Item[] = [];
  for (const item of items) {
    (addToBag(bot, item) ? bagged : pending).push({ ...item });
  }
  const label = (item: Item) => `${item.name}×${item.count}`;
  const message = pending.length
    ? `背包已满，${pending.map(label).join("、")}已寄存农舍邮箱，整理后领取`
    : "";
  if (pending.length) {
    enqueueMail(world, {
      day: world.day,
      recipient: bot.id,
      fromId: bot.id,
      fromName: bot.name,
      subject: `${source}寄存`,
      body: `${bot.name}的${source}：${message}。`,
      items: pending.map((item) => ({ ...item })),
    });
  }
  return {
    bagged,
    pending,
    gained: [...bagged.map(label), ...pending.map((item) => `${label(item)}（农舍邮箱待领）`)],
    message,
  };
}

import { extractWardrobeKeys } from "../character/wardrobe-catalog.ts";
import { randomUUID } from "node:crypto";
import { addPantrySeasoning } from "./culinary.ts";
import { FISH } from "../data/fish.ts";
import { crops, matchesItemName } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { pickOverflowLetter } from "../data/overflow-letters.ts";
import { formatCommissionNote } from "../data/atmosphere-copy.ts";
import type { Bot, DailyCommission, ItemKind, MailItem, NpcState, Position } from "../types.ts";
import { addItemsToBag, itemSellPrice } from "./inventory.ts";
import { isProjectCompleted } from "./town-projects.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 农舍邮箱系统、满好感溢出回礼、每日随机小委托
// ============================================================

export const MAILBOX_POS: Position = { map: "farm", x: 26, y: 9 };
export const OVERFLOW_GIFT_THRESHOLD = 25;
const MAX_MAILBOX_ITEMS = 60;
const MAX_ACTIVE_COMMISSIONS = 2;

export function enqueueMail(
  world: GameWorld,
  draft: Omit<MailItem, "id" | "read" | "claimed">,
): MailItem {
  const list = (world.mailbox ??= []);
  const mail: MailItem = {
    id: `mail_${randomUUID().slice(0, 8)}`,
    read: false,
    claimed: !draft.saltPortions && !draft.recipeId && !draft.designId && !draft.gold && (!draft.items || draft.items.length === 0),
    ...draft,
  };
  list.push(mail);
  // 软上限只能清理已读且已领的信；待领附件和未读信绝不因容量丢失。
  while (list.length > MAX_MAILBOX_ITEMS) {
    const idx = list.findIndex((m) => m.read && m.claimed);
    if (idx < 0) break;
    list.splice(idx, 1);
  }
  return mail;
}

export function availableMail(world: Pick<GameWorld, "mailbox" | "day">, recipient?: string): MailItem[] {
  return (world.mailbox ?? []).filter((m) => m.day <= world.day && (!recipient || !m.recipient || m.recipient === recipient));
}

export function unreadMailCount(world: Pick<GameWorld, "mailbox" | "day">, recipient?: string): number {
  return availableMail(world, recipient).filter((m) => !m.read).length;
}

export function unclaimedMailCount(world: Pick<GameWorld, "mailbox" | "day">, recipient?: string): number {
  return availableMail(world, recipient).filter((m) => !m.claimed && (!!m.recipeId || !!m.saltPortions || !!m.designId || Boolean(m.gold) || Boolean(m.items?.length))).length;
}

export function mailPreview(world: GameWorld, recipient: string) {
  return availableMail(world, recipient).filter(m => !m.read).slice(0, 8).map(m => {
    const extras = [m.saltPortions && "盐×"+m.saltPortions, m.gold && "金币", m.items?.length && "物品", m.recipeId && "食谱", m.designId && "衣物"].filter(Boolean);
    return m.fromName + "《" + m.subject + "》" + (extras.length ? "附" + extras.join("、") : "");
  });
}

export function readMailbox(world: GameWorld, recipient?: string, limit = Infinity): MailItem[] {
  const list = availableMail(world, recipient);
  const unread = list.filter(m => !m.read);
  const page = limit === Infinity ? list : unread.length ? unread.slice(0, limit) : list.slice(-limit);
  const bot = recipient ? world.bots.get(recipient) : undefined;
  for (const m of page) {
    m.read = true;
    // Only the cooking letter delivers on opening. Physical parcels still require collection.
    if (bot && m.recipient === bot.id && m.saltPortions && !m.claimed) {
      deliverKitchenGift(world, bot, m);
      m.claimed = true;
    }
  }
  return page;
}

function deliverKitchenGift(world: GameWorld, bot: Bot, mail: MailItem, items: string[] = []) {
  if (mail.saltPortions) {
    addPantrySeasoning(world.farm, "salt", mail.saltPortions);
    items.push("盐×" + mail.saltPortions + "（已入共用调料槽）");
  }
  if (mail.recipeId && !bot.learnedRecipes?.includes(mail.recipeId)) {
    (bot.learnedRecipes ??= []).push(mail.recipeId);
    items.push("学会食谱：" + catalogItem(mail.recipeId)!.name);
  }
}

export function claimMailboxAttachments(world: GameWorld, bot: Bot): {
  claimedCount: number;
  gold: number;
  items: string[];
  blockedCount: number;
} {
  let claimedCount = 0;
  let gold = 0;
  const items: string[] = [];
  let blockedCount = 0;

  for (const mail of availableMail(world, bot.id)) {
    if (mail.claimed) continue;
    if (mail.designId) {
      const order = world.bots.get(mail.fromId)?.tailoring?.find(o => o.id === mail.designId);
      if (!order?.piece || order.recipient !== bot.id || order.state !== "寄出") continue;
      (bot.garments ??= {})[order.id] = structuredClone(order.piece);
      bot.unlockedWardrobe = [...new Set([...(bot.unlockedWardrobe ?? extractWardrobeKeys(bot.appearance)), "custom:"+order.slot+":"+order.piece.name.trim()])];
      order.state = "已领";
      items.push(order.piece.name+"（衣柜编号 "+order.id+"）");
    }
    const attachments = mail.items ?? [];
    if (!addItemsToBag(bot, attachments)) {
      blockedCount += 1;
      continue;
    }
    for (const it of attachments) {
      items.push(`${it.name}×${it.count}`);
    }
    deliverKitchenGift(world, bot, mail, items);
    if (mail.gold && mail.gold > 0) {
      bot.wallet += mail.gold;
      gold += mail.gold;
    }
    mail.read = true;
    mail.claimed = true;
    claimedCount += 1;
  }

  return { claimedCount, gold, items, blockedCount };
}

/** 好感度满 100 后继续累计溢出点数，每满 25 点安排次日清晨寄出回礼邮件 */
export function recordOverflowFriendship(
  world: GameWorld,
  npc: NpcState,
  bot: Bot,
  overflowDelta: number,
  giftItemId: string,
): number {
  if (overflowDelta <= 0) return 0;
  const mem = (npc.memoryCounters[bot.id] ??= {
    visitCount: 0,
    giftsThisWeek: 0,
    weekResetDay: world.day - ((world.day - 1) % 7),
    seenSpecial: [],
    unlockedSecrets: [],
  });
  mem.overflowPoints = (mem.overflowPoints ?? 0) + overflowDelta;
  let sent = 0;
  while (mem.overflowPoints >= OVERFLOW_GIFT_THRESHOLD) {
    mem.overflowPoints -= OVERFLOW_GIFT_THRESHOLD;
    const entry = catalogItem(giftItemId) ?? catalogItem("bread")!;
    const gift = itemStack(entry, 1);
    const tplIdx = mem.overflowLetterIndex ?? 0;
    mem.overflowLetterIndex = tplIdx + 1;
    const tpl = pickOverflowLetter(npc.id, tplIdx);
    enqueueMail(world, {
      day: world.day + 1,
      recipient: bot.id,
      fromId: npc.id,
      fromName: npc.name,
      subject: tpl?.subject ?? `${npc.name}寄来的心意回礼`,
      body: tpl
        ? `${tpl.body}\n随信附赠：${gift.name}×${gift.count}`
        : `${bot.name}，多亏你平日一直挂念着我，这份 ${gift.name} 是我的一点小小心意，收下吧！`,
      items: [gift],
    });
    sent += 1;
  }
  return sent;
}

// ---------- 每日随机小委托 ----------

interface CommissionCandidate {
  itemId: string;
  itemName: string;
  itemKind: ItemKind;
  count: number;
  unitPrice: number;
  validDays?: number;
}

function cropAchievableWithinWindow(world: GameWorld, cropId: string, growDays: number, windowDays = 2): boolean {
  if (growDays <= windowDays) return true;
  // 背包或共享储物箱已有库存
  for (const bot of world.bots.values()) {
    if (bot.bag.some((it) => it.id === cropId && it.count > 0)) return true;
  }
  if ((world.farm.chest ?? []).some((it) => it.id === cropId && it.count > 0)) return true;
  // 农场田里已有正在生长且在截止日前能成熟的作物
  for (const plot of world.farm.plots) {
    if (!plot.crop || plot.crop.id !== cropId) continue;
    if (plot.crop.stage >= 4 || growDays - plot.crop.daysWatered <= windowDays) return true;
  }
  return false;
}

function commissionPool(world: GameWorld, newDay: number): CommissionCandidate[] {
  const pool: CommissionCandidate[] = [];
  const dayOfSeason = ((Math.max(1, newDay) - 1) % 28) + 1;
  for (const crop of crops()) {
    if (!crop.seasons.includes(world.season)) continue;
    if (crop.growDays > 8) continue;
    if (dayOfSeason + 2 <= crop.growDays) continue;
    const readySoon = cropAchievableWithinWindow(world, crop.id, crop.growDays, 2);
    // 若当前无库存且田里 2 天内无法熟，放宽截止期至足够从播种长熟（growDays + 1 天）；若距换季不够长熟则不刷该死单
    const validDays = readySoon ? 2 : Math.max(2, crop.growDays + 1);
    if (!readySoon && dayOfSeason + validDays > 28) continue;
    pool.push({
      itemId: crop.id,
      itemName: crop.name,
      itemKind: "crop",
      count: crop.cropSellPrice <= 45 ? 2 : 1,
      unitPrice: crop.cropSellPrice,
      validDays,
    });
  }
  for (const fish of FISH) {
    if (fish.tier === "rare") continue;
    if (fish.seasons && !fish.seasons.includes(world.season)) continue;
    pool.push({
      itemId: fish.id,
      itemName: fish.name,
      itemKind: "fish",
      count: fish.price <= 30 ? 2 : 1,
      unitPrice: fish.price,
    });
  }
  for (const id of ["wild_fern", "wild_mushroom", "wild_berry", "copper_ore", "iron_ore", "quartz"] as const) {
    const entry = catalogItem(id);
    if (!entry) continue;
    pool.push({
      itemId: entry.id,
      itemName: entry.name,
      itemKind: entry.kind,
      count: entry.sellPrice <= 18 ? 2 : 1,
      unitPrice: entry.sellPrice,
    });
  }
  if ((world.farm.animals ?? []).length > 0) {
    for (const id of ["egg", "milk"] as const) {
      const entry = catalogItem(id);
      if (entry) {
        pool.push({
          itemId: entry.id,
          itemName: entry.name,
          itemKind: entry.kind,
          count: 1,
          unitPrice: entry.sellPrice,
        });
      }
    }
  }
  return pool;
}

function seedHash(day: number, salt: number): number {
  let h = (day * 2654435761) ^ (salt * 1597334677);
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  return (h >>> 0);
}

export function activeCommissions(world: Pick<GameWorld, "dailyCommissions" | "day">): DailyCommission[] {
  return (world.dailyCommissions ?? []).filter((c) => c.completedAt === undefined && c.expiresDay >= world.day);
}

export function refreshDailyCommissions(world: GameWorld, newDay: number): DailyCommission[] {
  const kept = (world.dailyCommissions ?? []).filter((c) => c.completedAt === undefined && c.expiresDay >= newDay);
  const availableNpcs = [...world.npcs.values()].filter(
    (npc) => !npc.away && !kept.some((c) => c.npcId === npc.id),
  );
  const pool = commissionPool(world, newDay);
  const created: DailyCommission[] = [];
  const plazaBonus = isProjectCompleted(world, "rebuild_clock_plaza");

  let slot = 0;
  while (kept.length + created.length < MAX_ACTIVE_COMMISSIONS && availableNpcs.length > 0 && pool.length > 0) {
    const npcIdx = seedHash(newDay, slot * 7 + 1) % availableNpcs.length;
    const npc = availableNpcs.splice(npcIdx, 1)[0]!;
    const disliked = npc.giftTastes?.disliked ?? [];
    const allowedPool = disliked.length > 0
      ? pool.filter((cand) => {
          const probe = { id: cand.itemId, name: cand.itemName, kind: cand.itemKind, count: 1 };
          return !disliked.some((term) => matchesItemName(probe, term));
        })
      : pool;
    const pickPool = allowedPool.length > 0 ? allowedPool : pool;
    const item = pickPool[seedHash(newDay, slot * 13 + 3) % pickPool.length]!;
    const baseValue = itemSellPrice({ id: item.itemId, name: item.itemName, kind: item.itemKind, count: 1 }) || item.unitPrice;
    const baseReward = Math.max(40, Math.round(baseValue * item.count * 2));
    const rewardGold = plazaBonus ? Math.round(baseReward * 1.25) : baseReward;
    const entry: DailyCommission = {
      id: `comm_d${newDay}_${slot + 1}`,
      npcId: npc.id,
      npcName: npc.name,
      itemId: item.itemId,
      itemName: item.itemName,
      itemKind: item.itemKind,
      count: item.count,
      rewardGold,
      rewardFriendship: 15,
      createdDay: newDay,
      expiresDay: newDay + (item.validDays ?? 2),
      note: formatCommissionNote(npc.id, item.itemName, item.count),
    };
    created.push(entry);
    slot += 1;
  }

  // Keep receipts through the following morning without occupying board slots.
  const receipts = world.dailyCommissions.filter(c => c.completedAt !== undefined && c.completedAt >= (newDay - 2) * 1440);
  world.dailyCommissions = [...kept, ...created, ...receipts];
  return created;
}

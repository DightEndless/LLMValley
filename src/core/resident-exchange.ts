import type { Action, Bot, Item, Position } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { addItemsToBag, canAddItemsToBag } from "./inventory.ts";
import { deliverLoot } from "./loot-delivery.ts";
import { postWallet } from "./wallet-ledger.ts";
import { creditPayment, recordInPersonExchange } from "./shared-activities.ts";
import { remember } from "./memory.ts";
import { isInteriorMap } from "../data/interiors.ts";
import { withinWalkingSteps } from "./navigation.ts";
import { residentAction, residentPosition } from "./resident-presence.ts";
import { captureImmediateResources, projectResources } from "./resource-timeline.ts";
import { recordResidentGift, recordResidentGoldGift } from "./resident-relationships.ts";

export function settleGold(world: GameWorld, bot: Bot, peer: Bot, amount: number,
  id: string, note: string, method: "remote" | "hand", activityId?: string, revision?: number) {
  const receipts = world.townLife.goldReceipts ??= [];
  const previous = receipts.find(r => r.fromId === bot.id && r.id === id);
  if (previous) {
    if (previous.toId !== peer.id || previous.amount !== amount || previous.method !== method || previous.note !== note ||
        previous.activityId !== activityId || previous.revision !== revision)
      return { error: "该操作编号已用于另一笔交易" };
    return previous;
  }
  if (!id.trim() || bot.id === peer.id || world.bots.get(peer.id) !== peer ||
      world.bots.get(bot.id) !== bot || !Number.isSafeInteger(amount) || amount < 1)
    return { error: "请核对付款人、收款人和正整数金额" };
  const receipt = { id, at: world.time, fromId: bot.id, toId: peer.id, amount, method, note, activityId, revision };
  if (method === "remote" && bot.wallet < amount) {
    const failure = { ...receipt, error: `可用 ${bot.wallet}G，还差 ${amount - bot.wallet}G` };
    receipts.push(failure);
    return failure;
  }
  // 当面交接已在出发时预扣，远程转账只在正式调用时扣款。
  const debit = method === "remote" ? captureImmediateResources(world,bot) : undefined;
  const credit = captureImmediateResources(world,peer);
  if (method === "remote") bot.wallet -= amount;
  peer.wallet += amount;
  debit?.();
  credit();
  receipts.push(receipt);
  const label = (method === "hand" ? "当面赠金" : "远程转账") + (note ? " · " + note : "");
  postWallet(world,bot.id,-amount,label + " → " + peer.name,true);
  postWallet(world,peer.id,amount,label + " ← " + bot.name,true);
  creditPayment(world, bot, peer, amount, id, method, activityId, revision);
  if (method === "remote") {
    const text = `${bot.name} → ${peer.name}　${amount}G${note ? "｜" + note : ""}｜已到账`;
    world.log("action", text, bot.name);
    world.pushEvent({ type: "resident_transfer", category: "daily", baseScore: 15, bot: bot.name, text });
    remember(bot, world.time, text, 6);
    remember(peer, world.time, text, 6);
  }
  return receipt;
}

/** 只检查主动送出者。接收者无需停工或醒来。 */
export function residentExchangeAvailable(world: GameWorld, bot: Bot, at = world.time): boolean {
  if (bot.inConversation) return false;
  const action = residentAction(world, bot, at);
  if (action) return ["go", "water", "idle", "shop", "talk", "eat"].includes(action.type) ||
    action.interaction?.kind === "tavern-gather";
  return !world.viewOrigin(bot).asleep;
}

export function canReceiveResidentGift(world: GameWorld, bot: Bot, items: readonly Item[]): boolean {
  if (!canAddItemsToBag(bot, items)) return false;
  const times = new Set([world.time, ...world.resourceTimeline
    .filter((change) => change.botId === bot.id && change.committed && change.bag?.length && change.effectiveAt > world.time)
    .map((change) => change.effectiveAt)]);
  for (const at of times) {
    const visible = projectResources(world, at).bots.get(bot.id);
    if (!visible || !canAddItemsToBag({ ...bot, bag: visible.bag }, items)) return false;
  }
  return true;
}

function endpoint(world: GameWorld, bot: Bot, action: Action): Position {
  return action.path?.at(-1) ?? action.position ?? residentPosition(world, bot);
}

function awake(world: GameWorld, bot: Bot): boolean {
  const action = residentAction(world, bot);
  return action ? action.type !== "sleep" : !world.viewOrigin(bot).asleep;
}

function record(world: GameWorld, bot: Bot, action: Action, type: string, text: string): void {
  action.desc = text;
  world.log("action", text, bot.name);
  world.pushEvent({ type, category: "daily", baseScore: 15, bot: bot.name, botId: bot.id, text });
  remember(bot, world.time, text, 6);
}

// 按 order 同步读档后的副本，避免提前退款与未来扣减相抵时显示双份。
function settleEscrowTime(world: GameWorld, bot: Bot, action: Action): void {
  const orders = new Set(action.resourceChanges?.filter((change) => change.botId === bot.id && (change.bag?.length || change.values?.wallet !== undefined))
    .map((change) => change.order));
  for (const change of [...(action.resourceChanges ?? []), ...world.resourceTimeline]) {
    if (!orders.has(change.order)) continue;
    change.committed = true;
    change.effectiveAt = Math.min(change.effectiveAt, world.time);
  }
}

/** 返回 true 表示此交互已经处理（包括退款/扑空），调用方不要再走 generic finishInteraction。 */
function withinHandoverRange(a: Position, b: Position): boolean {
  if (isInteriorMap(a.map) && a.map === b.map) return true;
  return withinWalkingSteps(a, b, 4);
}

export function finishResidentExchange(world: GameWorld, bot: Bot, action: Action): boolean {
  const data = action.interaction;
  if (data?.kind !== "resident-gift" && data?.kind !== "resident-gold-gift" && data?.kind !== "resident-seek") return false;
  if (data.kind === "resident-gold-gift") {
    settleEscrowTime(world, bot, action);
    if (data.settled) return true;
    const peer = world.bots.get(data.recipientId);
    const near = peer && withinHandoverRange(endpoint(world, bot, action), residentPosition(world, peer));
    const reason = action.interrupted ? "赠金交接中断" : !peer || peer.id === bot.id ? "接收居民不可用"
      : !near ? "对方已经离开，未能当面交接"
      : !awake(world, bot) ? "送出者正在休息，未能交接" : undefined;
    const amount = Math.max(0, Math.floor(data.amount));
    if (reason || !peer || amount <= 0) {
      if (amount > 0) bot.wallet += amount;
      data.settled = true;
      data.delivered = false;
      record(world, bot, action, "resident_gold_gift_returned", `${reason ?? "赠金数额无效"}；${amount} G 已原路退还`);
      world.discardAllPrefetches();
      return true;
    }
    data.settled = true;
    data.delivered = true;
    settleGold(world, bot, peer, amount, data.id, "", "hand", data.activityId, data.revision);
    const gifts = world.townLife.residentGifts ??= [];
    gifts.push({ id: data.id, at: world.time, fromId: bot.id, toId: peer.id, items: [], gold: amount });
    if (gifts.length > 50) gifts.splice(0, gifts.length - 50);
    recordResidentGoldGift(world, bot, peer, data.id, amount);
    recordInPersonExchange(world, bot, peer, data.id);
    record(world, bot, action, "resident_gold_gift", `当面自愿赠予${peer.name} ${amount} G`);
    remember(peer, world.time, `当面收到了${bot.name}自愿赠予的 ${amount} G`, 6);
    world.discardAllPrefetches();
    return true;
  }
  if (data.kind === "resident-gift") {
    settleEscrowTime(world, bot, action);
    if (data.settled) return true;
    const peer = world.bots.get(data.recipientId);
    const near = peer && withinHandoverRange(endpoint(world, bot, action), residentPosition(world, peer));
    const reason = action.interrupted ? "交接中断" : !peer || peer.id === bot.id ? "收礼居民不可用"
      : !near ? "对方已经离开，未能当面交接"
      // 完成边界上下一件专注工作可能已经开始；不把它误当成本次交接失败。
      : !awake(world, bot) ? "送出者正在休息，未能交接"
      : !canReceiveResidentGift(world, peer, data.items) ? "对方背包空间不足" : undefined;
    const creditPeer = !reason && peer ? captureImmediateResources(world, peer) : undefined;
    if (reason || !peer || !addItemsToBag(peer, data.items)) {
      const refund = deliverLoot(world, bot, data.items, "未送达礼物退还");
      data.settled = true;
      data.delivered = false;
      record(world, bot, action, "resident_gift_returned",
        `给${peer?.name ?? data.recipientId}的${data.items.map(i => i.name + "×" + i.count).join("、")}未送达：${reason ?? "对方背包空间不足"}；礼物已退还${refund.message ? `，${refund.message}` : "到背包"}`);
      world.discardAllPrefetches();
      return true;
    }
    creditPeer?.();
    data.settled = true;
    data.delivered = true;
    const gifts = world.townLife.residentGifts ??= [];
    gifts.push({ id: data.id, at: world.time, fromId: bot.id, toId: peer.id, items: structuredClone(data.items) });
    if (gifts.length > 50) gifts.splice(0, gifts.length - 50);
    recordResidentGift(world, bot, peer, data.id, data.items);
    recordInPersonExchange(world, bot, peer, data.id);
    const label = data.items.map((item) => `${item.name}×${item.count}`).join("、");
    record(world, bot, action, "resident_gift", `当面送给${peer.name}：${label}`);
    remember(peer, world.time, `当面收到了${bot.name}送来的${label}`, 6);
    world.discardAllPrefetches();
    return true;
  }

  const peer = world.bots.get(data.residentId);
  const name = peer?.name ?? data.residentId;
  const activity = data.activityId && world.townLife.sharedActivities?.find((entry) => entry.id === data.activityId);
  if (data.revision !== undefined && (!activity || activity.revision !== data.revision)) return true;
  if (data.foundAt !== undefined) {
    record(world,bot,action,"resident_seek_found",`已与${name}碰面`);
    return true;
  }
  let outcome: "found" | "late" | "missed" | "completed";
  let text: string;
  if (action.interrupted) {
    outcome = "missed";
    text = `寻找${name}的行程中断，没有确认见面`;
  } else if (data.activityId && (!activity || !activity.participants.includes(bot.id) ||
    !activity.participants.includes(data.residentId))) {
    outcome = "missed";
    text = `赴约记录不可用，未能确认与${name}的约定`;
  } else if (activity && activity.status === "completed") {
    outcome = "completed";
    text = `赴约「${activity.title}」：活动已完成`;
  } else if (activity && ["cancelled", "declined", "proposed"].includes(activity.status)) {
    outcome = "missed";
    text = `赴约「${activity.title}」：约定已取消、被拒绝或尚未确认`;
  } else if (activity && (world.time >= activity.endsAt || activity.status === "missed")) {
    outcome = "late";
    text = `赴约「${activity.title}」迟到，约定时间已过`;
  } else if (activity && !withinWalkingSteps(endpoint(world, bot, action), activity.position, 2)) {
    outcome = "missed";
    text = `没有到达「${activity.title}」当前的约定地点，未确认赴约`;
  } else if (peer && withinWalkingSteps(endpoint(world, bot, action), residentPosition(world, peer), 2)) {
    outcome = "found";
    text = `在${activity ? `「${activity.title}」的约定地点` : "目的地"}找到了${name}`;
  } else {
    outcome = "missed";
    text = `${data.waiting ? "等候结束" : "到达目的地"}，没有遇到${name}；对方可能尚未到达或已离开，未继续追踪`;
  }
  record(world, bot, action, `resident_seek_${outcome}`, text);
  return true;
}

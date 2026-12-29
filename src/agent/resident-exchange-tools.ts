import { randomUUID } from "node:crypto";
import type { Bot, Item, Position, ToolResult } from "../types.ts";
import type { GameWorld } from "../core/world.ts";
import type { ToolCtx } from "./tools.ts";
import { isInteriorMap } from "../data/interiors.ts";
import { gridPosition, isWalkableCell, withinWalkingSteps } from "../core/navigation.ts";
import { residentPosition } from "../core/resident-presence.ts";
import { canReceiveResidentGift, finishResidentExchange, residentExchangeAvailable } from "../core/resident-exchange.ts";
import { captureImmediateResources } from "../core/resource-timeline.ts";
import { matchesItemName } from "../data/game-data.ts";

export type ResidentMatch = Bot | { ambiguous: true; candidates: Bot[] };

/** 精确 ID 优先；姓名必须唯一。歧义不能当作“不是 Bot”落回 NPC 分支。 */
export function findResident(world: GameWorld, query: string): ResidentMatch | undefined {
  const key = query.trim();
  if (!key) return undefined;
  const byId = world.bots.get(key);
  if (byId) return byId;
  const candidates = [...world.bots.values()].filter((bot) => bot.name === key);
  return candidates.length > 1 ? { ambiguous: true, candidates } : candidates[0];
}

function fail(ctx: ToolCtx, error: string, extra: Record<string, unknown> = {}): ToolResult {
  return { ok: false, error, time_cost_minutes: 0, now: ctx.world.snapshot(ctx.bot), ...extra };
}

function ambiguous(ctx: ToolCtx, match: Extract<ResidentMatch, { ambiguous: true }>): ToolResult {
  return fail(ctx, "有多位同名居民，请使用精确居民 ID", {
    candidates: match.candidates.map(({ id, name }) => ({ id, name })),
  });
}

const GOLD_GIFT_ALIASES = new Set(["金币", "gold", "g", "钱", "资金"]);

export function isGoldGiftQuery(args: Record<string, unknown>): boolean {
  if (args.gold !== undefined) return true;
  const query = args.item ?? args.name ?? args.id;
  return typeof query === "string" && GOLD_GIFT_ALIASES.has(query.trim().toLowerCase());
}

function withinHandoverRange(a: Position, b: Position): boolean {
  if (isInteriorMap(a.map) && a.map === b.map) return true;
  return withinWalkingSteps(a, b, 4);
}

/** 规划只预留物品或金币，交接实际开始时结算。 */
export function planResidentGift(ctx: ToolCtx, args: Record<string, unknown>): ToolResult | undefined {
  const { world, bot, plan } = ctx;
  const match = typeof args.to === "string" ? findResident(world, args.to) : undefined;
  if (!match) return undefined;
  if ("ambiguous" in match) return ambiguous(ctx, match);
  const peer = match;
  if (peer.id === bot.id) return fail(ctx, isGoldGiftQuery(args) ? "不能给自己转金币" : "不能给自己送礼");

  if (isGoldGiftQuery(args)) {
    const rawAmount = args.gold !== undefined ? args.gold : args.count;
    if (typeof rawAmount !== "number" || !Number.isSafeInteger(rawAmount) || rawAmount < 1) {
      return fail(ctx, "赠予金币数额必须是大于 0 的整数");
    }
    if (!plan.hasBudget(1)) return fail(ctx, "本轮没有足够时间当面交接金币");
    if (!withinHandoverRange(bot.position, residentPosition(world, peer, plan.cursor))) {
      return fail(ctx, "这位居民不在同一室内或附近 4 步内", { hint: "先按姓名或 ID 寻人，再当面赠金" });
    }
    if (bot.asleep || !residentExchangeAvailable(world, bot, plan.cursor)) return fail(ctx, "你正在休息或忙碌，暂时不能交接金币");
    if (bot.wallet < rawAmount) {
      return fail(ctx, `金币不足：要赠予 ${rawAmount} G，你只有 ${bot.wallet} G`);
    }
    const immediate = plan.cursor === world.time && world.isPlanActive(plan);
    const id = randomUUID();
    const action = plan.push({
      type: "talk",
      minutes: 1,
      target: peer.id,
      desc: `准备当面赠予${peer.name} ${rawAmount} G`,
      interaction: { kind: "resident-gold-gift", id, recipientId: peer.id, amount: rawAmount,
        activityId: typeof args.activity_id === "string" ? args.activity_id : undefined,
        revision: typeof args.revision === "number" ? args.revision : undefined },
    });
    action.position = { ...bot.position };
    const debit = immediate ? captureImmediateResources(world, bot) : undefined;
    bot.wallet -= rawAmount;
    debit?.();
    if (immediate) finishResidentExchange(world, bot, action);
    const delivered = action.interaction?.kind === "resident-gold-gift" && action.interaction.delivered === true;
    return {
      ok: true,
      scheduled: true,
      ...(delivered ? { delivered: true, 交接状态: `已当面赠予${peer.name} ${rawAmount} G，对方已收到` } : {}),
      gift_id: id,
      residentId: peer.id,
      gold: rawAmount,
      time_cost_minutes: plan.elapsed,
      now: world.snapshot(bot),
    };
  }

  const count = args.count === undefined ? 1 : args.count;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || count > 99) {
    return fail(ctx, "count 必须是 1–99 的整数");
  }
  if (!plan.hasBudget(1)) return fail(ctx, "本轮没有足够时间当面交接礼物");
  if (!withinHandoverRange(bot.position, residentPosition(world, peer, plan.cursor))) {
    return fail(ctx, "这位居民不在同一室内或附近 4 步内", {
      hint: "先按姓名或 ID 寻人再当面交接；若不便碰头，也可先用 store 把物品放进农舍共享储物箱，让搭档用 take 取走",
    });
  }
  if (bot.asleep || !residentExchangeAvailable(world, bot, plan.cursor)) return fail(ctx, "你正在休息或忙碌，暂时不能交接礼物");

  const query = args.item ?? args.name ?? args.id;
  if (typeof query !== "string" || !query.trim()) return fail(ctx, "请填写礼物的名称或物品 ID");
  const key = query.trim();
  const byId = bot.bag.filter((item) => item.count > 0 && item.id === key);
  const stacks = byId.length ? byId : bot.bag.filter((item) => item.count > 0 && matchesItemName(item, key));
  const items: Item[] = [];
  const deductions = new Map<Item, number>();
  let left = count;
  for (const stack of stacks) {
    if (!left) break;
    if (stack.kind === "tool" || stack.kind === "equipment" || stack.ownerId !== undefined) {
      return fail(ctx, "工具、装备和有归属绑定的物品不能赠送");
    }
    const take = Math.min(left, stack.count);
    items.push({ ...stack, count: take });
    deductions.set(stack, take);
    left -= take;
  }
  if (left) return fail(ctx, "背包里的这件礼物数量不足");
  if (!canReceiveResidentGift(world, peer, items)) return fail(ctx, "对方背包空间不足，无法装下整份礼物");

  const immediate = plan.cursor === world.time && world.isPlanActive(plan);
  const id = randomUUID();
  const nextBag = bot.bag.map((item) => ({ ...item, count: item.count - (deductions.get(item) ?? 0) }))
    .filter((item) => item.count > 0);
  const action = plan.push({ type: "talk", minutes: 1, target: peer.id,
    desc: `准备当面送礼给${peer.name}`,
    interaction: { kind: "resident-gift", id, recipientId: peer.id, items } });
  action.position = { ...bot.position };
  const debit = immediate ? captureImmediateResources(world, bot) : undefined;
  bot.bag = nextBag;
  debit?.();
  if (immediate) finishResidentExchange(world, bot, action);
  const delivered = action.interaction?.kind === "resident-gift" && action.interaction.delivered === true;
  const label = items.map((item) => `${item.name}×${item.count}`).join("、");
  return { ok: true, scheduled: true, ...(delivered ? { delivered: true } : {}), gift_id: id, residentId: peer.id,
    交接状态: delivered
      ? `已当面交给${peer.name}：${label}，对方已收到`
      : "尚未送达，结束本轮后核对交接结果。现在只能说准备送，不能说已送到。",
    time_cost_minutes: plan.elapsed, now: world.snapshot(bot) };
}

export interface ResidentVisit {
  residentId: string;
  destination: Position;
  label: string;
  activityId?: string;
  waitMinutes: number;
}

/** 不行走、不记忆、不修改活动。调用方复用 prepareWalk/commitWalk，并挂 seek 或 idle 等候。 */
export function residentVisit(ctx: ToolCtx, args: { place?: string; activity_id?: string; wait_minutes?: number }):
  undefined | ToolResult | ResidentVisit {
  const { world, bot, plan } = ctx;
  const match = typeof args.place === "string" ? findResident(world, args.place) : undefined;
  if (!match && args.activity_id === undefined) return undefined;
  if (match && "ambiguous" in match) return ambiguous(ctx, match);
  const waitMinutes = args.wait_minutes === undefined ? 0 : args.wait_minutes;
  if (typeof waitMinutes !== "number" || !Number.isSafeInteger(waitMinutes) || waitMinutes < 0 || waitMinutes > 120) {
    return fail(ctx, "wait_minutes 必须是 0–120 的整数");
  }
  let peer = match;
  if (args.activity_id !== undefined) {
    const activity = world.townLife.sharedActivities?.find((entry) => entry.id === args.activity_id);
    if (!activity || !activity.participants.includes(bot.id)) return fail(ctx, "活动不存在或你不是参与者");
    if (!["accepted", "scheduled", "active"].includes(activity.status) ||
      !Number.isFinite(activity.startsAt) || !Number.isFinite(activity.endsAt) ||
      activity.startsAt >= activity.endsAt || plan.cursor >= activity.endsAt ||
      !isWalkableCell(gridPosition(activity.position))) return fail(ctx, "活动尚未确认、已经结束或约定时地不可用");
    if (!peer && args.place?.trim()) return fail(ctx, "没有找到指定的活动参与居民");
    if (!peer) {
      const otherId = activity.proposerId !== bot.id ? activity.proposerId
        : activity.participants.find((id) => id !== bot.id);
      peer = otherId ? world.bots.get(otherId) : undefined;
    }
    if (!peer || peer.id === bot.id || !activity.participants.includes(peer.id)) {
      return fail(ctx, "请指定另一位活动参与居民");
    }
    return { residentId: peer.id, destination: gridPosition(activity.position),
      label: `与${peer.name}赴约：${activity.title}`, activityId: activity.id, waitMinutes };
  }
  if (!peer) return undefined;
  if (peer.id === bot.id) return fail(ctx, "不能寻找自己");
  const destination = gridPosition(residentPosition(world, peer, world.time));
  if (!isWalkableCell(destination)) return fail(ctx, "这位居民当前所在位置不可到达");
  return { residentId: peer.id, destination, label: `寻找${peer.name}（当前位置）`, waitMinutes };
}

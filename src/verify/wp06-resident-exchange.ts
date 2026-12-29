import assert from "node:assert/strict";
import test from "node:test";
import { buildContext } from "../agent/context.ts";
import { findResident, planResidentGift, residentVisit, type ResidentVisit } from "../agent/resident-exchange-tools.ts";
import { executeTool, type ToolCtx } from "../agent/tools.ts";
import { finishResidentExchange } from "../core/resident-exchange.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { addItemsToBag } from "../core/inventory.ts";
import { gridPosition, route, routeMinutes } from "../core/navigation.ts";
import { residentPosition } from "../core/resident-presence.ts";
import { captureResources, projectResources, recordResources } from "../core/resource-timeline.ts";
import { ActionPlan, GameWorld, type AgentRunner } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import type { Action, Bot, Item, Position, SharedActivity, ToolResult } from "../types.ts";

// node --test src/verify/wp06-resident-exchange.ts && npm run typecheck
// 只使用内存世界、真实 ActionPlan/资源 journal/队列；不读取配置、个人存档或模型。
const persona = { name: "阿青", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const pos = (x = 20, y = 12): Position => ({ map: "farm", x, y });
const item = (count = 1, extra: Partial<Item> = {}): Item =>
  ({ id: "gift", name: "礼物", kind: "material", count, ...extra });
const amount = (items: readonly Item[]) => items.reduce((sum, entry) => sum + entry.count, 0);

function fresh(agent: AgentRunner = async () => ({ nextWakeIn: 120 })) {
  const data = makeWorld({ botPersona: persona });
  data.queue = [];
  data.npcs.clear();
  data.townLife = { threads: [], notices: [], completedNotices: 0 };
  data.mailbox = [];
  const a = data.bots.get("bot_1")!;
  const b = makeBot({ id: "bot_2", persona: { ...persona, name: "阿梨" } });
  const c = makeBot({ id: "bot_3", persona: { ...persona, name: "阿岚" } });
  data.bots.set(b.id, b);
  data.bots.set(c.id, c);
  for (const bot of [a, b, c]) {
    bot.position = pos();
    bot.bag = [];
    bot.memory = [];
    bot.todayLog = [];
  }
  const world = new GameWorld(data, { agent, lookaheadMinutes: 0 });
  return { world, a, b, c };
}

function ctx(world: GameWorld, bot: Bot, plan = new ActionPlan(world.time)): ToolCtx { return { world, bot, plan }; }

// 直接覆盖模块边界；公开工具接线另由共同活动集成测试验收。
function gift(context: ToolCtx, args: Record<string, unknown>): ToolResult | undefined {
  const capture = captureResources(context.world, context.bot, context.plan);
  try { return planResidentGift(context, args); }
  finally { recordResources(context.world, context.bot, context.plan, capture); }
}

function queue(context: ToolCtx): void {
  for (const action of context.plan.actions) context.world.schedule({ type: "action_done",
    bot: context.bot.id, at: action.until, action });
}

function send(world: GameWorld, from: Bot, to: Bot, args: Record<string, unknown> = {}): Action {
  const context = ctx(world, from);
  assert.equal(gift(context, { to: to.id, item: "gift", ...args })?.ok, true);
  queue(context);
  return context.plan.actions.at(-1)!;
}

async function through(world: GameWorld, at: number): Promise<void> {
  let steps = 0;
  while (world.queue[0] && world.queue[0].at <= at) {
    assert.ok(++steps < 100, "队列必须有界");
    assert.equal(await world.step(), true);
  }
}

function visible(world: GameWorld, bot: Bot): Item[] { return projectResources(world).bots.get(bot.id)!.bag; }

function reserveBag(world: GameWorld, bot: Bot, next: Item[], minutes = 30): void {
  const plan = new ActionPlan(world.time);
  const capture = captureResources(world, bot, plan);
  const action = plan.push({ type: "shop", minutes });
  action.position = { ...bot.position };
  bot.bag = structuredClone(next);
  recordResources(world, bot, plan, capture);
  queue(ctx(world, bot, plan));
}

function activity(a: Bot, b: Bot, extra: Partial<SharedActivity> = {}): SharedActivity {
  return { id: "meeting", revision: 1, title: "田边碰面", kind: "gathering", proposerId: a.id,
    participants: [a.id, b.id], responses: { [a.id]: { status: "accepted" }, [b.id]: { status: "accepted" } },
    position: pos(24), startsAt: 365, endsAt: 400, status: "scheduled", arrivedAt: {},
    objectives: [], history: [], ...extra };
}

function visit(context: ToolCtx, args: Parameters<typeof residentVisit>[1]): ResidentVisit {
  const result = residentVisit(context, args);
  assert.ok(result && !("ok" in result), JSON.stringify(result));
  return result as ResidentVisit;
}

function seek(world: GameWorld, bot: Bot, destination: ResidentVisit): Action {
  const start = { ...bot.position };
  const path = route(start, destination.destination);
  assert.ok(path);
  const plan = new ActionPlan(world.time);
  const interaction = { kind: "resident-seek" as const, residentId: destination.residentId,
    ...(destination.activityId ? { activityId: destination.activityId } : {}) };
  if (path.length > 1) {
    const walk = plan.push({ type: "go", minutes: routeMinutes(path), path, desc: destination.label,
      ...(destination.waitMinutes ? {} : { interaction }) });
    walk.position = start;
  }
  bot.position = { ...destination.destination };
  if (destination.waitMinutes || !plan.actions.length) {
    const idle = plan.push({ type: "idle", minutes: destination.waitMinutes, desc: `等候：${destination.label}`,
      interaction: { ...interaction, waiting: destination.waitMinutes > 0 } });
    idle.position = { ...destination.destination };
  }
  queue(ctx(world, bot, plan));
  return plan.actions.at(-1)!;
}

const seekEvent = (world: GameWorld) => world.events.findLast((event) => event.type.startsWith("resident_seek_"))!;

test("WP06 交接开始即到账，动画中离开不撤回也不重复交付", async () => {
  const { world, a, b } = fresh(async (bot, current, plan) => {
    assert.equal(gift(ctx(current, bot, plan), { to: "阿梨", item: "礼物" })?.ok, true);
    return { nextWakeIn: 120 };
  });
  a.bag = [item(2)];
  let invalidated = 0;
  world.discardAllPrefetches = () => { invalidated++; };
  await world.thinkFor(a.id);
  const pending = world.queue.find((event) => event.type === "action_done")!;
  assert.equal(pending.type, "action_done");
  if (pending.type !== "action_done") return;
  const data = pending.action.interaction!;
  assert.equal(data.kind, "resident-gift");
  if (data.kind !== "resident-gift") return;
  assert.match(data.id, /^[0-9a-f-]{36}$/);
  assert.equal(pending.action.until - pending.action.startedAt, 1);
  assert.equal(amount(a.bag), 1);
  assert.equal(amount(visible(world, a)), 1);
  assert.equal(amount(b.bag), 1);
  assert.equal(data.delivered, true);
  b.position = {map:"town",x:10,y:10};
  await through(world, pending.at);
  assert.equal(amount(visible(world, a)), 1);
  assert.deepEqual(b.bag, [item()]);
  assert.equal(data.settled, true);
  assert.equal(data.delivered, true);
  assert.equal(world.townLife.residentGifts?.length, 1);
  assert.equal(world.events.filter((event) => event.type === "resident_gift").length, 1);
  assert.ok(a.memory.some((entry) => entry.text.includes("阿梨")));
  assert.ok(b.memory.some((entry) => entry.text.includes("阿青")));
  assert.ok(invalidated > 0);
});

test("WP06 非 Bot 和旧交互让原 NPC 契约接管；精确 ID 优先，姓名歧义可检测且不扣物", () => {
  const { world, a, b, c } = fresh();
  const context = ctx(world, a);
  a.bag = [item(5)];
  assert.equal(planResidentGift(context, { to: "某 NPC", count: -1 }), undefined);
  assert.equal(residentVisit(context, { place: "酒馆", wait_minutes: -1 }), undefined);
  assert.equal(finishResidentExchange(world, a, { type: "talk", startedAt: 360, until: 361,
    energyCost: 0, interaction: { kind: "npc-exchange", npcId: "npc", diary: "旧接口" } }), false);
  c.name = b.name;
  const match = findResident(world, b.name)!;
  assert.ok("ambiguous" in match);
  if ("ambiguous" in match) assert.deepEqual(match.candidates.map((bot) => bot.id), [b.id, c.id]);
  assert.equal(findResident(world, b.id), b);
  assert.equal(findResident(world, "不存在"), undefined);
  assert.equal(planResidentGift(context, { to: b.name, item: "gift" })?.ok, false);
  assert.equal((residentVisit(context, { place: b.name }) as ToolResult).ok, false);
  assert.equal(planResidentGift(context, { to: a.id, item: "gift" })?.ok, false);
  assert.equal((residentVisit(context, { place: a.id }) as ToolResult).ok, false);
  assert.equal(amount(a.bag), 5);
  assert.equal(context.plan.actions.length, 0);
});

for (const count of [0, -1, 100, 1.5, NaN, Infinity, "1", null]) {
  test(`WP06 非法数量 ${String(count)} 原子拒绝`, () => {
    const { world, a, b } = fresh();
    a.bag = [item(99)];
    const context = ctx(world, a);
    assert.equal(gift(context, { to: b.id, item: "gift", count })?.ok, false);
    assert.equal(amount(a.bag), 99);
    assert.deepEqual(context.plan.actions, []);
  });
}

for (const bound of [{ kind: "tool" }, { kind: "equipment" }, { ownerId: "bot_1" }, { ownerId: "bot_2" }] as const) {
  test(`WP06 拒绝绑定物 ${JSON.stringify(bound)}，包括选中跨堆后才遇到绑定物`, () => {
    const { world, a, b } = fresh();
    a.bag = [item(), item(2, bound)];
    const before = structuredClone(a.bag);
    const context = ctx(world, a);
    assert.equal(gift(context, { to: b.id, item: "gift", count: 2 })?.ok, false);
    assert.deepEqual(a.bag, before);
    assert.deepEqual(context.plan.actions, []);
  });
}

test("WP06 同名真实堆元数据完整保留，99 堆拆分且不共享发送方/日志引用", async () => {
  const { world, a, b } = fresh();
  const first = item(2, { id: "recipe_a", quality: 5, unitPrice: 127, nonSellable: true });
  const second = item(99, { id: "recipe_b", quality: 2, unitPrice: 39, nonSellable: false });
  a.bag = [first, second];
  b.bag = [{ ...second, count: 98 }];
  b.bagCapacity = 3;
  const action = send(world, a, b, { item: "礼物", count: 99 });
  assert.deepEqual(a.bag, [{ ...second, count: 2 }]);
  assert.equal(action.interaction?.kind, "resident-gift");
  if (action.interaction?.kind !== "resident-gift") return;
  assert.deepEqual(action.interaction.items, [first, { ...second, count: 97 }]);
  assert.deepEqual(visible(world, a).sort((left, right) => left.id.localeCompare(right.id)), [first, second]);
  await through(world, action.until);
  assert.deepEqual(b.bag, [{ ...second, count: 99 }, first, { ...second, count: 96 }]);
  assert.ok(b.bag.every((entry) => entry.count <= 99));
  const journal = structuredClone(world.townLife.residentGifts![0]);
  action.interaction.items[0]!.quality = 1;
  b.bag[1]!.count = 1;
  assert.deepEqual(world.townLife.residentGifts![0], journal);
  assert.deepEqual(a.bag, [{ ...second, count: 2 }]);
});

test("WP06 不能提前取用其他居民未来才存入的物品，等待实物入箱后可转送", async () => {
  const { world, a, b, c } = fresh();
  for (const bot of [a, b, c]) bot.position = { map: "house", x: 13, y: 2 };
  a.bag = [item(1, { id: "wood", name: "木材", quality: 2 })];
  const storing = ctx(world, a);
  storing.plan.push({ type: "idle", minutes: 30 }).position = { ...a.position };
  assert.equal(executeTool(storing, "store", { item: "wood", count: 1 }).ok, true);
  queue(storing);
  const taking = ctx(world, b);
  const before = structuredClone([world.farm.chest, a.bag, b.bag]);
  assert.equal(executeTool(taking, "take", { item: "wood", count: 1 }).ok, false);
  assert.deepEqual([world.farm.chest, a.bag, b.bag], before);
  assert.equal(taking.plan.actions.length, 0);
  assert.equal(visible(world, a)[0]?.count, 1);
  await through(world, storing.plan.cursor);
  const later = ctx(world, b);
  assert.equal(executeTool(later, "take", { item: "wood", count: 1 }).ok, true);
  assert.equal(executeTool(later, "give", { to: c.id, item: "wood", count: 1 }).ok, true);
  queue(later);
  await through(world, later.plan.cursor);
  assert.equal(visible(world, a).length, 0);
  assert.equal(visible(world, b).length, 0);
  assert.equal(visible(world, c)[0]?.quality, 2);
  assert.equal(visible(world, c)[0]?.count, 1);
});

for (const storedQuality of [1, 2]) {
  test(`WP06 可用箱库存按完整元数据与数量验证，不能拿未来品质${storedQuality}的物品补缺`, () => {
    const { world, a, b } = fresh();
    a.position = b.position = { map: "house", x: 13, y: 2 };
    world.farm.chest = [item(1, { id: "wood", name: "木材", quality: 1 })];
    a.bag = [item(1, { id: "wood", name: "木材", quality: storedQuality })];
    const storing = ctx(world, a);
    storing.plan.push({ type: "idle", minutes: 30 }).position = { ...a.position };
    assert.equal(executeTool(storing, "store", { item: "wood", count: 1 }).ok, true);
    queue(storing);
    const receiving = ctx(world, b);
    const before = structuredClone(world.farm.chest);
    assert.equal(executeTool(receiving, "take", { item: "wood", count: 2 }).ok, false);
    assert.deepEqual(world.farm.chest, before);
    assert.equal(b.bag.length, 0);
    assert.equal(executeTool(receiving, "take", { item: "wood", count: 1 }).ok, true);
    assert.equal(b.bag[0]?.quality, 1);
    assert.equal(b.bag[0]?.count, 1);
  });
}

test("WP06 按计划等待供货以及同计划先存后取都保持物品时序守恒", async () => {
  const { world, a, b } = fresh();
  a.position = b.position = { map: "house", x: 13, y: 2 };
  a.bag = [item(1, { id: "wood", name: "木材" })];
  const storing = ctx(world, a);
  storing.plan.push({ type: "idle", minutes: 30 }).position = { ...a.position };
  assert.equal(executeTool(storing, "store", { item: "wood", count: 1 }).ok, true);
  queue(storing);
  const receiving = ctx(world, b);
  receiving.plan.push({ type: "idle", minutes: 32 }).position = { ...b.position };
  assert.equal(executeTool(receiving, "take", { item: "wood", count: 1 }).ok, true);
  assert.equal(executeTool(receiving, "store", { item: "wood", count: 1 }).ok, true);
  assert.equal(executeTool(receiving, "take", { item: "wood", count: 1 }).ok, true);
  const flags = receiving.plan.resourceChanges.map((change) => change.committed);
  projectResources(world, receiving.plan.cursor, receiving.plan);
  assert.deepEqual(receiving.plan.resourceChanges.map((change) => change.committed), flags);
  assert.equal(world.time, 360);
  queue(receiving);
  assert.equal(amount(visible(world, a)), 1);
  assert.equal(amount(visible(world, b)), 0);
  await through(world, storing.plan.cursor);
  assert.equal(amount(projectResources(world).chest), 1);
  assert.equal(amount(visible(world, b)), 0);
  await through(world, receiving.plan.cursor);
  assert.equal(amount(projectResources(world).chest), 0);
  assert.equal(amount(visible(world, a)), 0);
  assert.equal(amount(visible(world, b)), 1);
});

test("WP06 真实未提交计划内先存后取可用，但查询不得提前提交或显示未来动作", async () => {
  const { world, a } = fresh(async (bot, current, plan) => {
    const context = ctx(current, bot, plan);
    assert.equal(executeTool(context, "store", { item: "wood", count: 1 }).ok, true);
    assert.equal(executeTool(context, "take", { item: "wood", count: 1 }).ok, true);
    assert.ok(plan.resourceChanges.every((change) => !change.committed));
    assert.equal(amount(projectResources(current).chest), 0);
    assert.equal(amount(visible(current, bot)), 1);
    return { nextWakeIn: 120 };
  });
  a.position = { map: "house", x: 13, y: 2 };
  a.bag = [item(1, { id: "wood", name: "木材" })];
  await world.thinkFor(a.id);
  assert.equal(amount(projectResources(world).chest), 0);
  await through(world, 362);
  assert.equal(amount(projectResources(world).chest), 1);
  assert.equal(amount(visible(world, a)), 0);
  await through(world, 364);
  assert.equal(amount(projectResources(world).chest), 0);
  assert.equal(amount(visible(world, a)), 1);
});

test("WP06 接收者中间取物后再存回的容量峰值也必须保留", () => {
  const { world, a, b } = fresh();
  a.position = b.position = { map: "house", x: 13, y: 2 };
  world.farm.chest = [item(1, { id: "wood", name: "木材" })];
  a.bag = [item(1, { id: "stone", name: "石头" })];
  b.bagCapacity = 1;
  const receiving = ctx(world, b);
  receiving.plan.push({ type: "idle", minutes: 10 }).position = { ...b.position };
  assert.equal(executeTool(receiving, "take", { item: "wood", count: 1 }).ok, true);
  receiving.plan.push({ type: "idle", minutes: 10 }).position = { ...b.position };
  assert.equal(executeTool(receiving, "store", { item: "wood", count: 1 }).ok, true);
  queue(receiving);
  assert.deepEqual(visible(world, b), []);
  assert.deepEqual(b.bag, []);
  const giving = ctx(world, a);
  assert.equal(executeTool(giving, "give", { to: b.id, item: "stone", count: 1 }).ok, false);
  assert.equal(giving.plan.actions.length, 0);
  assert.equal(a.bag[0]?.count, 1);
});

for (const [count, quality, allowed] of [[98, 2, true], [99, 2, false], [98, 3, false]] as const) {
  test(`WP06 中间容量按真实99堆及元数据计算 ${count}/${quality}，JSON往返不改变判断`, () => {
    const { world, a, b } = fresh();
    a.position = b.position = { map: "house", x: 13, y: 2 };
    world.farm.chest = [item(count, { id: "wood", name: "木材", quality: 2 })];
    a.bag = [item(1, { id: "wood", name: "木材", quality })];
    b.bagCapacity = 1;
    const context = ctx(world, b);
    context.plan.push({ type: "idle", minutes: 10 }).position = { ...b.position };
    assert.equal(executeTool(context, "take", { item: "wood", count }).ok, true);
    context.plan.push({ type: "idle", minutes: 10 }).position = { ...b.position };
    assert.equal(executeTool(context, "store", { item: "wood", count }).ok, true);
    queue(context);
    const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))),
      { agent: async () => ({ nextWakeIn: 720 }), lookaheadMinutes: 0 });
    assert.equal(executeTool(ctx(restored, restored.bots.get(a.id)!), "give", { to: b.id, item: "wood", count: 1 }).ok, allowed);
  });
}

test("WP06 礼物排定后新增的中间容量冲突在交付时复核并退款", async () => {
  const { world, a, b } = fresh();
  a.position = b.position = { map: "house", x: 13, y: 2 };
  a.bag = [item()];
  b.bagCapacity = 1;
  world.farm.chest = [item(1, { id: "wood", name: "木材" })];
  const action = send(world, a, b);
  const receiving = ctx(world, b);
  receiving.plan.push({ type: "idle", minutes: 10 }).position = { ...b.position };
  assert.equal(executeTool(receiving, "take", { item: "wood", count: 1 }).ok, true);
  receiving.plan.push({ type: "idle", minutes: 10 }).position = { ...b.position };
  assert.equal(executeTool(receiving, "store", { item: "wood", count: 1 }).ok, true);
  queue(receiving);
  await through(world, action.until);
  assert.equal(action.interaction?.kind === "resident-gift" && action.interaction.delivered, false);
  assert.equal(amount(visible(world, a)), 1);
  assert.deepEqual(visible(world, b), []);
  await through(world, receiving.plan.actions[1]!.until);
  assert.equal(visible(world, b).length, 1);
  assert.equal(visible(world, b)[0]?.id, "wood");
});

test("WP06 满包/整批容量不足在规划时失败，部分可叠入也不能扣半份", () => {
  const { world, a, b } = fresh();
  a.bag = [item(2), item(2, { quality: 5 })];
  b.bag = [item(98)];
  b.bagCapacity = 1;
  const before = structuredClone([a.bag, b.bag]);
  const context = ctx(world, a);
  assert.equal(gift(context, { to: b.id, item: "gift", count: 3 })?.ok, false);
  assert.deepEqual([a.bag, b.bag], before);
  assert.deepEqual(context.plan.actions, []);
});

for (const phase of ["plan", "finish"] as const) for (const full of ["visible", "reserved"] as const) {
  test(`WP06 ${phase} 必须同时满足 ${full} 包容量`, async () => {
    const { world, a, b } = fresh();
    a.bag = [item()];
    b.bagCapacity = 1;
    let action: Action | undefined;
    if (phase === "finish") action = send(world, a, b);
    if (full === "visible") {
      b.bag = [item(99, { id: "occupied" })];
      reserveBag(world, b, []);
      assert.equal(b.bag.length, 0);
      assert.equal(visible(world, b).length, 1);
    } else {
      reserveBag(world, b, [item(99, { id: "occupied" })]);
      assert.equal(b.bag.length, 1);
      assert.equal(visible(world, b).length, 0);
    }
    if (!action) {
      const context = ctx(world, a);
      assert.equal(gift(context, { to: b.id, item: "gift" })?.ok, false);
      assert.deepEqual(context.plan.actions, []);
    } else {
      await through(world, action.until);
      assert.equal(action.interaction?.kind === "resident-gift" && action.interaction.delivered, false);
    }
    assert.deepEqual(a.bag, [item()]);
    assert.equal(typeof world.townLife.residentGifts, "undefined");
  });
}

test("WP06 并发最后一格只允许第一份真正交付，第二份原样退回", async () => {
  const { world, a, b, c } = fresh();
  a.bag = [item(99)];
  c.bag = [item(99, { quality: 5 })];
  b.bagCapacity = 1;
  const first = send(world, a, b, { count: 99 });
  const second = send(world, c, b, { count: 99 });
  await through(world, second.until);
  assert.deepEqual(b.bag, [item(99)]);
  assert.deepEqual(c.bag, [item(99, { quality: 5 })]);
  assert.equal(first.interaction?.kind === "resident-gift" && first.interaction.delivered, true);
  assert.equal(second.interaction?.kind === "resident-gift" && second.interaction.delivered, false);
  assert.equal(world.townLife.residentGifts?.length, 1);
});

for (const reason of ["departed", "sleep", "interrupted", "missing"] as const) {
  test(`WP06 ${reason} 完成退款；重复/序列化后结算不重复送退`, async () => {
    const { world, a, b } = fresh();
    const original = item(7, { quality: 4, nonSellable: true, unitPrice: 101 });
    a.bag = [original];
    const action = send(world, a, b, { count: 7 });
    if (reason === "departed") b.position = pos(35);
    if (reason === "sleep") a.asleep = true;
    if (reason === "interrupted") action.interrupted = true;
    if (reason === "missing") world.bots.delete(b.id);
    await through(world, action.until);
    assert.deepEqual(a.bag, [original]);
    assert.deepEqual(visible(world, a), [original]);
    assert.deepEqual(b.bag, []);
    assert.equal(typeof world.townLife.residentGifts, "undefined");
    const before = structuredClone([a.bag, a.memory, b.bag, b.memory, world.events]);
    assert.equal(finishResidentExchange(world, a, action), true);
    assert.equal(finishResidentExchange(world, a, JSON.parse(JSON.stringify(action)) as Action), true);
    assert.deepEqual([a.bag, a.memory, b.bag, b.memory, world.events], before);
  });
}

test("WP06 提前 interrupted 退款清算 journal 时刻，不会在可见包制造双份；满包退到未领邮件", async () => {
  const { world, a, b } = fresh();
  a.bag = [item(5, { quality: 5, unitPrice: 99, nonSellable: true })];
  a.bagCapacity = 1;
  const original = structuredClone(a.bag);
  const action = send(world, a, b, { count: 5 });
  assert.ok(addItemsToBag(a, [item(99, { id: "other" })]));
  action.interrupted = true;
  // 模拟中断事件提前送达；保存中的 journal 仍保留原来的未来 effectiveAt。
  world.queue = world.queue.filter((event) => event.type !== "action_done" || event.action !== action);
  action.resourceChanges = structuredClone(action.resourceChanges);
  world.schedule({ type: "action_done", bot: a.id, at: world.time + 0.5, action });
  await through(world, world.time + 0.5);
  assert.deepEqual(visible(world, a), a.bag);
  assert.equal(world.mailbox.length, 1);
  assert.equal(world.mailbox[0]!.claimed, false);
  assert.deepEqual(world.mailbox[0]!.items, original);
  assert.deepEqual(b.bag, []);
  finishResidentExchange(world, a, action);
  assert.equal(world.mailbox.length, 1);
});

test("WP06 成功结算幂等且礼物历史最多保留 50 条", async () => {
  const { world, a, b } = fresh();
  a.bag = [item()];
  world.townLife.residentGifts = Array.from({ length: 50 }, (_, i) =>
    ({ id: `old_${i}`, at: i, fromId: a.id, toId: b.id, items: [item()] }));
  const action = send(world, a, b);
  await through(world, action.until);
  const before = structuredClone([a.bag, b.bag, a.memory, b.memory, world.events]);
  finishResidentExchange(world, a, action);
  finishResidentExchange(world, a, JSON.parse(JSON.stringify(action)) as Action);
  assert.deepEqual([a.bag, b.bag, a.memory, b.memory, world.events], before);
  assert.equal(world.townLife.residentGifts.length, 50);
  assert.equal(world.townLife.residentGifts[0]!.id, "old_1");
});

test("WP06 完成边界后续专注工作不使已完成交接被误退", async () => {
  const { world, a, b } = fresh();
  a.bag = [item()];
  const action = send(world, a, b);
  const next = new ActionPlan(action.until).push({ type: "craft", minutes: 10 });
  next.position = pos();
  world.schedule({ type: "action_done", bot: a.id, at: next.until, action: next });
  await through(world, action.until);
  assert.deepEqual(b.bag, [item()]);
  assert.deepEqual(a.bag, []);
});

test("WP06 规划用本人计划位置和对方 cursor 时位置，而不是双方预留终点", async () => {
  const { world, a, b } = fresh();
  a.bag = [item()];
  a.position = pos(25);
  b.position = { map: "town", x: 20, y: 12 };
  const walk: Action = { type: "go", startedAt: 360, until: 370, energyCost: 0,
    position: pos(20), path: [pos(20), pos(30)] };
  world.schedule({ type: "action_done", bot: b.id, at: walk.until, action: walk });
  const plan = new ActionPlan(365);
  const context = ctx(world, a, plan);
  assert.equal(gift(context, { to: b.id, item: "gift" })?.ok, true);
  queue(context);
  await through(world, plan.end);
  assert.deepEqual(b.bag, [item()]);
});

for (const state of ["sleep", "craft", "far", "other_map", "self_busy", "budget"] as const) {
  test(`WP06 交接距离、接收者状态与发送资格 ${state}`, () => {
    const { world, a, b } = fresh();
    a.bag = [item()];
    const context = ctx(world, a, new ActionPlan(world.time, state === "budget" ? 0 : 180));
    if (state === "sleep") b.asleep = true;
    if (state === "self_busy") a.inConversation = true;
    if (state === "craft") {
      const action = new ActionPlan(world.time).push({ type: "craft", minutes: 10 });
      world.schedule({ type: "action_done", bot: b.id, at: action.until, action });
    }
    if (state === "craft" || state === "sleep") {
      assert.ok(gift(context, { to: b.id, item: "gift" })?.ok);
      finishResidentExchange(world, a, context.plan.actions.at(-1)!);
      assert.equal(b.bag[0]?.id, "gift");
      assert.equal(Boolean(b.asleep), state === "sleep");
      return;
    }
    if (state === "far") b.position = pos(25);
    if (state === "other_map") b.position = { ...pos(), map: "town" };
    assert.equal(gift(context, { to: b.id, item: "gift" })?.ok, false);
    assert.deepEqual(a.bag, [item()]);
    assert.deepEqual(context.plan.actions, []);
  });
}

test("WP06 寻人使用当前物理插值格，不用计划 cursor 预测追踪，也不自行走路", async () => {
  const { world, a, b } = fresh();
  world.time = 365;
  b.position = { map: "town", x: 20, y: 12 };
  const walk: Action = { type: "go", startedAt: 360, until: 380, energyCost: 0,
    position: pos(20), path: [pos(20), pos(30)] };
  world.schedule({ type: "action_done", bot: b.id, at: walk.until, action: walk });
  const context = ctx(world, a, new ActionPlan(375));
  const result = visit(context, { place: b.name });
  assert.deepEqual(result.destination, gridPosition(residentPosition(world, b)));
  assert.deepEqual(result.destination, pos(23));
  assert.deepEqual(context.plan.actions, []);
  assert.deepEqual(a.position, pos());
  assert.equal(a.memory.length, 0);
  const action = seek(world, a, result);
  await through(world, action.until);
  assert.equal(seekEvent(world).type, "resident_seek_found");
  assert.ok(a.memory.some((entry) => entry.text.includes("找到了")));
});

test("WP06 寻人到达后以 path 终点而非后续预留位置判断；对方离开则真实扑空", async () => {
  for (const departed of [false, true]) {
    const { world, a, b } = fresh();
    b.position = pos(24);
    const action = seek(world, a, visit(ctx(world, a), { place: b.id }));
    a.position = { map: "town", x: 20, y: 12 };
    if (departed) b.position = pos(35);
    await through(world, action.until);
    assert.equal(seekEvent(world).type, departed ? "resident_seek_missed" : "resident_seek_found");
    if (departed) assert.match(seekEvent(world).text, /未继续追踪/);
  }
});

for (const wait_minutes of [-1, 121, 0.5, NaN, Infinity, "5", null]) {
  test(`WP06 寻人拒绝非法等待 ${String(wait_minutes)}`, () => {
    const { world, a, b } = fresh();
    const result = residentVisit(ctx(world, a), { place: b.id, wait_minutes: wait_minutes as number });
    assert.equal((result as ToolResult).ok, false);
  });
}

test("WP06 活动访问权限、参与者、状态、时间及地点校验；约定地点优于对方当前位置", () => {
  const { world, a, b, c } = fresh();
  const meeting = activity(a, b);
  world.townLife.sharedActivities = [meeting];
  assert.equal((residentVisit(ctx(world, c), { activity_id: meeting.id }) as ToolResult).ok, false);
  assert.equal((residentVisit(ctx(world, a), { activity_id: "missing" }) as ToolResult).ok, false);
  assert.equal((residentVisit(ctx(world, a), { activity_id: meeting.id, place: c.id }) as ToolResult).ok, false);
  assert.equal((residentVisit(ctx(world, a), { activity_id: meeting.id, place: "不存在" }) as ToolResult).ok, false);
  for (const status of ["proposed", "declined", "cancelled", "completed", "missed"] as const) {
    meeting.status = status;
    assert.equal((residentVisit(ctx(world, a), { activity_id: meeting.id }) as ToolResult).ok, false);
  }
  meeting.status = "scheduled";
  const context = ctx(world, a);
  b.position = { map: "town", x: 20, y: 12 };
  for (const wait_minutes of [0, 120]) {
    const result = visit(context, { activity_id: meeting.id, wait_minutes });
    assert.deepEqual(result.destination, meeting.position);
    assert.equal(result.residentId, b.id);
    assert.equal(result.waitMinutes, wait_minutes);
  }
  const oldPosition = meeting.position;
  meeting.position = { map: "mine", x: 0, y: 0 };
  assert.equal((residentVisit(context, { activity_id: meeting.id }) as ToolResult).ok, false);
  meeting.position = oldPosition;
  meeting.endsAt = meeting.startsAt;
  assert.equal((residentVisit(context, { activity_id: meeting.id }) as ToolResult).ok, false);
  meeting.endsAt = 400;
  assert.equal((residentVisit(ctx(world, a, new ActionPlan(400)), { activity_id: meeting.id }) as ToolResult).ok, false);
  assert.deepEqual(context.plan.actions, []);
});

test("WP06 等候动作结束后再确认 found/missed，不在规划时承诺见面", async () => {
  for (const arrives of [false, true]) {
    const { world, a, b } = fresh();
    const meeting = activity(a, b);
    world.townLife.sharedActivities = [meeting];
    b.position = pos(35);
    const action = seek(world, a, visit(ctx(world, a), { activity_id: meeting.id, wait_minutes: 10 }));
    await through(world, action.startedAt);
    assert.equal(world.events.some((entry) => entry.type.startsWith("resident_seek_")), false);
    if (arrives) b.position = { ...meeting.position };
    await through(world, action.until);
    assert.equal(seekEvent(world).type, arrives ? "resident_seek_found" : "resident_seek_missed");
    if (!arrives) assert.match(seekEvent(world).text, /等候结束/);
    assert.deepEqual(b.memory, []);
  }
});

test("WP06 活动临时换地点不能在旧地点虚报赴约", async () => {
  const { world, a, b } = fresh();
  const meeting = activity(a, b);
  world.townLife.sharedActivities = [meeting];
  b.position = { ...meeting.position };
  const action = seek(world, a, visit(ctx(world, a), { activity_id: meeting.id }));
  meeting.position = pos(35);
  await through(world, action.until);
  assert.equal(seekEvent(world).type, "resident_seek_missed");
  assert.match(seekEvent(world).text, /当前的约定地点/);
});

test("WP06 活动结束才迟到，completed 使用赴约已完成而非虚假扑空", async () => {
  for (const completed of [false, true]) {
    const { world, a, b } = fresh();
    const meeting = activity(a, b, { startsAt: 360, endsAt: 361 });
    world.townLife.sharedActivities = [meeting];
    const action = seek(world, a, visit(ctx(world, a), { activity_id: meeting.id }));
    b.position = pos(35);
    if (completed) meeting.status = "completed";
    await through(world, action.until);
    assert.equal(seekEvent(world).type, completed ? "resident_seek_completed" : "resident_seek_late");
    assert.match(seekEvent(world).text, completed ? /活动已完成/ : /迟到/);
  }
});

test("WP06 队友预约未来取物前，普通上下文与 look 仍按当前时刻显示储物箱有货，尝试同取明确提示已被预约", async () => {
  const { world, a, b } = fresh(async (bot, current, plan) => {
    if (bot.id === a.id) {
      plan.push({ type: "idle", minutes: 45, desc: "先干农活" });
      assert.equal(executeTool(ctx(current, bot, plan), "take", { item: "鲤鱼", count: 1 }).ok, true);
    }
    return { nextWakeIn: 120 };
  });
  a.position = { map: "house", x: 11, y: 3 };
  b.position = { map: "house", x: 12, y: 2 };
  world.farm.chest = [{ id: "fish_carp", name: "鲤鱼", kind: "fish", count: 1 }];
  await world.thinkFor(a.id);

  // 06:00（远早于队友 06:48 实际取鱼）：b 的普通上下文和 look 仍看见鲤鱼×1
  assert.match(buildContext(b, world), /农舍储物箱（1\/\d+）：鲤鱼×1/);
  const looked = executeTool(ctx(world, b), "look", {});
  assert.ok(looked.ok);
  assert.ok((looked.chest as Array<{ name: string; count: number }>).some((it) => it.name === "鲤鱼" && it.count === 1));

  // 若 b 在此刻尝试取走同一条鱼：不能重复取走，也不虚报「储物箱里没有」，而是提示已被队友提前安排取走
  const conflict = executeTool(ctx(world, b), "take", { item: "鲤鱼", count: 1 });
  assert.equal(conflict.ok, false);
  assert.match(String(conflict.error), /已被队友提前安排取走/);
  assert.equal(b.bag.some((it) => it.id === "fish_carp"), false);

  // 到点实际取走后：b 再看上下文与 look 准确变为 0
  const takeDone = world.queue.findLast((ev) => ev.type === "action_done" && ev.bot === a.id)!;
  await through(world, takeDone.at);
  assert.doesNotMatch(buildContext(b, world), /鲤鱼×1/);
  const lookedAfter = executeTool(ctx(world, b), "look", {});
  assert.equal((lookedAfter.chest as Array<{ name: string }>).some((it) => it.name === "鲤鱼"), false);
});

test("WP06 双方已面对面且无前置动作时，当面送礼同轮即返回已送达回执且不重复交付", async () => {
  let giftRes: ToolResult | undefined;
  const { world, a, b } = fresh(async (bot, current, plan) => {
    giftRes = executeTool(ctx(current, bot, plan), "give", { to: b.name, item: "礼物", count: 1 });
    assert.equal(giftRes.ok, true);
    assert.equal(giftRes.delivered, true);
    assert.match(String(giftRes.交接状态), /已当面交给/);
    assert.equal(amount(b.bag), 1);
    return { nextWakeIn: 120 };
  });
  a.bag = [item(2)];
  await world.thinkFor(a.id);
  assert.equal(giftRes?.delivered, true);
  assert.equal(amount(a.bag), 1);
  assert.equal(amount(b.bag), 1);
  const done = world.queue.find((ev) => ev.type === "action_done" && ev.bot === a.id)!;
  await through(world, done.at);
  assert.equal(amount(b.bag), 1);
  assert.equal(world.townLife.residentGifts?.length, 1);
});

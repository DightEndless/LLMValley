import { TOWN_PROJECTS } from "../core/town-projects.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool, type ToolCtx } from "../agent/tools.ts";
import { appendUserChat, consumeUnreadUserMessages } from "../core/comm.ts";
import { applyWardrobeChange } from "../character/wardrobe-catalog.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { GameWorld, type AgentRunner } from "../core/world.ts";
import { cropById } from "../data/game-data.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { toRenderWorld, type RenderWorld } from "../render/export-state.ts";
import { pendingActions } from "../render/action-timeline.ts";
import { getState, startServer } from "../server/web.ts";
import { requestLocal } from "./http.ts";
import type { Action, Item, Plot } from "../types.ts";

// WP04: 只测公开行为，不实现投影、不伪造 resourceChanges、不改生产耗时。
// Node 24 原生运行：node --test src/verify/p4-2-timeline-visibility.ts
// 所有存档仅 serialize -> JSON -> deserialize；不接触真实 config/saves/logs/tmp。
const persona = { name: "时间线验收员", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle: AgentRunner = async () => ({ nextWakeIn: 720 });
const BOT = "bot_1";
const EPS = 0.001;
const seed = (count: number): Item => ({ id: "parsnip", name: cropById("parsnip")!.seedName, kind: "seed", count });
const countItem = (bag: ReadonlyArray<{ id: string; kind: string; count: number }>, id: string, kind: string) =>
  bag.filter((item) => item.id === id && item.kind === kind).reduce((sum, item) => sum + item.count, 0);
const botView = (view: RenderWorld, id = BOT) => view.bots.find((bot) => bot.id === id)!;

function fresh(run?: (ctx: ToolCtx) => void | Promise<void>): GameWorld {
  const data = makeWorld({ botPersona: persona });
  data.queue = []; // 本验收只推进动作，不推进 NPC 日程、换日或模型唤醒。
  data.npcs.clear();
  return new GameWorld(data, {
    agent: run ? async (bot, world, plan) => { await run({ bot, world, plan }); return { nextWakeIn: 720 }; } : idle,
    lookaheadMinutes: 0,
    weatherRoller: () => ({ type: "sunny", temp: 16 }),
  });
}

function use(ctx: ToolCtx, name: string, args: Record<string, unknown>): Action {
  const result = executeTool(ctx, name, args);
  assert.equal(result.ok, true, `${name}: ${JSON.stringify(result)}`);
  const action = ctx.plan.actions.at(-1);
  assert.ok(action, `${name} 应产生真实动作`);
  return action;
}

function field(world: GameWorld, crops: Array<string | undefined>): Plot[] {
  world.farm.plots = crops.map((id, i): Plot => ({
    id: `wp04_${i}`, area: "north_field", x: 20 + i, y: 12, tilled: true, wateredToday: false,
    ...(id ? { crop: { id, plantedAt: 360, stage: 4, daysWatered: cropById(id)!.growDays } } : {}),
  }));
  world.bots.get(BOT)!.position = { map: "farm", x: 21, y: 12 };
  return world.farm.plots;
}

function reserved(world: GameWorld) {
  return structuredClone({
    bots: [...world.bots.values()].map(({ id, wallet, bag, energy, hunger, hp, position }) =>
      ({ id, wallet, bag, energy, hunger, hp, position })),
    plots: world.farm.plots,
  });
}

function view(world: GameWorld): RenderWorld {
  const before = reserved(world);
  const first = toRenderWorld(world);
  const again = toRenderWorld(world);
  assert.deepEqual(reserved(world), before, "render 不能更改预留资源或田地");
  assert.deepEqual(again.bots, first.bots, "重复 render 不能累计资源差量");
  assert.deepEqual(again.plots, first.plots);
  return first;
}

async function at(world: GameWorld, time: number): Promise<RenderWorld> {
  assert.ok(time >= world.time, "只向前推进时间");
  // 同天气事件作为确定性的时钟采样点，让真实 step 同步 currentAction 并结算到期动作。
  world.schedule({ at: time, type: "weather_change", weather: { ...world.weather } });
  let steps = 0;
  while (world.queue[0] && world.queue[0].at <= time) {
    assert.ok(++steps < 200, "采样不应触发无界调度");
    assert.equal(await world.step(), true);
  }
  assert.equal(world.time, time);
  return view(world);
}

function roundtrip(world: GameWorld): GameWorld {
  const payload = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
  return new GameWorld(deserializeWorld(payload), { agent: idle, lookaheadMinutes: 0 });
}

function moneyBag(snapshot: RenderWorld, id = BOT) {
  const bot = botView(snapshot, id);
  return { wallet: bot.wallet, seeds: countItem(bot.bag, "parsnip", "seed") };
}

async function shopping() {
  let go!: Action;
  let buy!: Action;
  const world = fresh((ctx) => {
    go = use(ctx, "go", { place: "麦金百货" });
    buy = use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
  });
  assert.equal(world.time, 360);
  assert.deepEqual(world.bots.get(BOT)!.position, { map: "farm", x: 25, y: 12 });
  await world.thinkFor(BOT);
  // 已用真实 go 探测：默认农场出生点到店内恰为 22 分钟，不需修改任何规则。
  assert.deepEqual([go.startedAt, go.until, buy.startedAt, buy.until], [360, 382, 382, 392]);
  assert.equal(go.path?.[0]?.map, "farm");
  assert.equal(go.path?.at(-1)?.map, "in_shop_general");
  assert.equal(world.bots.get(BOT)!.wallet, 492);
  assert.equal(countItem(world.bots.get(BOT)!.bag, "parsnip", "seed"), 1);
  return { world, go, buy };
}

test("WP04 06:00 农场出发，06:22 到店，06:32 买种完成才展示金币和种子", async () => {
  const { world } = await shopping();
  const snapshots = [];
  for (const time of [365, 382, 392 - EPS, 392]) snapshots.push(moneyBag(await at(world, time)));
  assert.deepEqual(snapshots, [
    { wallet: 500, seeds: 0 }, { wallet: 500, seeds: 0 },
    { wallet: 500, seeds: 0 }, { wallet: 492, seeds: 1 },
  ]);
  assert.equal(botView(view(world)).map, "in_shop_general");
  assert.equal(world.bots.get(BOT)!.wallet, 492, "完成不能再次扣钱");
});

for (const background of [false, true]) {
  test(`WP04 ${background ? "后台" : "前台"}聊天换装提交零耗时资源，不新增或打断物理动作`, async () => {
    const world = fresh((ctx) => {
      consumeUnreadUserMessages(ctx.world, ctx.bot.id);
      const result = executeTool(ctx, "wardrobe", { action: "save", preset: "whale_f" });
      assert.equal(result.ok, true, String(result.error));
    });
    const bot = world.bots.get(BOT)!;
    bot.bag = [itemStack(catalogItem("wool_cloth")!, 5)];
    appendUserChat(world, BOT, { text: "请换上鲸鱼预设" });
    const queue = structuredClone(world.queue);
    await world.chatFor(BOT, { background });
    assert.equal(bot.wallet, 350);
    assert.equal(botView(view(world)).wallet, 350);
    assert.deepEqual(botView(view(world)).bag, []);
    assert.deepEqual(world.queue, queue);
    assert.ok(world.resourceTimeline.every((change) => change.committed));
    assert.equal(botView(view(roundtrip(world))).wallet, 350);
  });
}

test("WP04 矿洞急救即时扣款不会连同尚未完成的购买一起提前显示", async () => {
  let mine!: Action;
  let buy!: Action;
  const world = fresh((ctx) => {
    mine = ctx.plan.push({ type: "mine", minutes: 30, args: { floor: 4 } });
    use(ctx, "go", { place: "麦金百货" });
    buy = use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
  });
  const bot = world.bots.get(BOT)!;
  bot.hp = 1;
  bot.gear = { weaponLevel: 0, armorLevel: 0 };
  bot.position = { map: "mountain", x: 30, y: 11 };
  await world.thinkFor(BOT);
  assert.equal(bot.wallet, 492);
  const snapshot = await at(world, mine.until);
  assert.equal(bot.lastMineReport!.victory, false);
  assert.equal(bot.hp, 15);
  assert.equal(bot.wallet, 442);
  assert.deepEqual(moneyBag(snapshot), { wallet: 450, seeds: 0 });
  const restored = roundtrip(world);
  assert.deepEqual(moneyBag(view(restored)), { wallet: 450, seeds: 0 });
  assert.deepEqual(moneyBag(await at(restored, buy.until)), { wallet: 442, seeds: 1 });
});

test("WP04 界面换装立即显示真实扣费，未来交易仍延迟且失败保存不扣款", async () => {
  const { world, buy } = await shopping();
  const bot = world.bots.get(BOT)!;
  bot.bag.push(itemStack(catalogItem("wool_cloth")!, 5));
  const appearance = applyWardrobeChange(bot.appearance, { preset: "whale_f" });
  assert.ok(appearance.ok);
  const server = await startServer({ port: 0, live: false, startPaused: true, agent: idle });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const state = getState()!;
    state.world = world;
    state.bot = bot;
    const payload = { botId: BOT, appearance: appearance.next, usedPreset: true };
    const preview = await requestLocal(address.port, "/api/appearance", "POST", { ...payload, mode: "preview" });
    assert.equal(preview.status, 200);
    assert.equal(botView(view(world)).wallet, 500);
    const result = await requestLocal(address.port, "/api/appearance", "POST", payload);
    assert.equal(result.status, 200, result.body);
    assert.equal(JSON.parse(result.body).goldSpent, 150);
    assert.equal(bot.wallet, 342);
    const response = await requestLocal(address.port, "/api/state");
    assert.equal(response.status, 200);
    assert.deepEqual(moneyBag(JSON.parse(response.body)), { wallet: 350, seeds: 0 });
    assert.ok(botView(view(world)).bag.every((item) => item.id !== "wool_cloth"));
    const repeat = await requestLocal(address.port, "/api/appearance", "POST", payload);
    assert.equal(repeat.status, 200);
    assert.equal(JSON.parse(repeat.body).goldSpent, 0);
    const another = applyWardrobeChange(bot.appearance, { top: "plaid_shirt" });
    assert.ok(another.ok);
    const failed = await requestLocal(address.port, "/api/appearance", "POST", {
      ...payload, appearance: another.next, usedPreset: false,
    });
    assert.equal(failed.status, 400);
    assert.equal(bot.wallet, 342);
    const restored = roundtrip(world);
    assert.deepEqual(moneyBag(view(restored)), { wallet: 350, seeds: 0 });
    assert.deepEqual(moneyBag(await at(restored, buy.until)), { wallet: 342, seeds: 1 });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("WP04 HTTP 状态使用同一可见投影，公开动作不泄漏内部资源版本", async () => {
  const { world } = await shopping();
  const server = await startServer({ port: 0, live: false, startPaused: true, agent: idle });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const state = getState()!;
    state.world = world;
    state.bot = world.bots.get(BOT)!;
    for (const [time, expected] of [[365, { wallet: 500, seeds: 0 }], [392, { wallet: 492, seeds: 1 }]] as const) {
      await at(world, time);
      const response = await requestLocal(address.port, "/api/state");
      assert.equal(response.status, 200);
      const payload = JSON.parse(response.body);
      assert.deepEqual(moneyBag(payload), expected);
      assert.equal(Object.hasOwn(payload, "resourceTimeline"), false);
      assert.ok(pendingActions(world).every((action) => !Object.hasOwn(action, "resourceChanges")));
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("WP04 executeTool 生成资源差量；动作字段经真实保存 JSON 往返保留", async () => {
  const { world, go, buy } = await shopping();
  const copy = roundtrip(world);
  assert.equal(go.energyCost, 0);
  for (const action of [buy]) {
    const changes = Reflect.get(action, "resourceChanges");
    assert.ok(changes && Object.keys(changes).length > 0, `${action.type} 应由 executeTool 捕获 resourceChanges`);
    const saved = copy.queue.find((event) => event.type === "action_done" && event.action.type === action.type);
    assert.ok(saved?.type === "action_done");
    assert.deepEqual(Reflect.get(saved.action, "resourceChanges"), JSON.parse(JSON.stringify(changes)));
  }
});

test("WP04 连续两次购买立即预留，第三次不得用尚未显示的余额超支", async () => {
  let first!: Action;
  let second!: Action;
  const world = fresh((ctx) => {
    first = use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
    second = use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
    assert.equal(ctx.bot.wallet, 4);
    assert.equal(countItem(ctx.bot.bag, "parsnip", "seed"), 2);
    const before = structuredClone({ resources: reserved(ctx.world), actions: ctx.plan.actions, cursor: ctx.plan.cursor });
    const denied = executeTool(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
    assert.equal(denied.ok, false);
    assert.match(String(denied.error), /钱不够/);
    assert.deepEqual({ resources: reserved(ctx.world), actions: ctx.plan.actions, cursor: ctx.plan.cursor }, before);
  });
  world.bots.get(BOT)!.wallet = 20;
  world.bots.get(BOT)!.position = { map: "in_shop_general", x: 7, y: 7 };
  await world.thinkFor(BOT);
  const actual = [];
  for (const time of [first.until - EPS, first.until, second.until - EPS, second.until]) {
    actual.push(moneyBag(await at(world, time)));
  }
  assert.deepEqual(actual, [{ wallet: 20, seeds: 0 }, { wallet: 12, seeds: 1 },
    { wallet: 12, seeds: 1 }, { wallet: 4, seeds: 2 }]);
});

test("WP04 同轮买后种：最终背包无种子也必须能回退到购买与播种之间", async () => {
  let buy!: Action;
  let plant!: Action;
  const world = fresh((ctx) => {
    use(ctx, "go", { place: "麦金百货" });
    buy = use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
    use(ctx, "go", { place: "北边田" });
    plant = use(ctx, "plant", { area: "north_field", seed: "防风草种子", count: 1 });
  });
  field(world, [undefined]);
  await world.thinkFor(BOT);
  assert.equal(world.bots.get(BOT)!.bag.length, 0);
  assert.equal(world.farm.plots[0]!.crop?.id, "parsnip");
  const snapshots = [];
  for (const time of [360, buy.until, plant.until - EPS, plant.until]) {
    const snap = await at(world, time);
    snapshots.push({ ...moneyBag(snap), crop: snap.plots[0]!.crop?.id ?? null });
  }
  assert.deepEqual(snapshots, [
    { wallet: 500, seeds: 0, crop: null }, { wallet: 492, seeds: 1, crop: null },
    { wallet: 492, seeds: 1, crop: null }, { wallet: 492, seeds: 0, crop: "parsnip" },
  ]);
});

test("WP04 三种成熟作物按格收获：每格完成时入包且田地作物同步消失", async () => {
  const ids = ["parsnip", "carrot", "potato"];
  let harvest!: Action;
  const world = fresh((ctx) => { harvest = use(ctx, "harvest", { area: "north_field", count: 3 }); });
  field(world, ids);
  await world.thinkFor(BOT);
  assert.equal(world.farm.plots.filter((plot) => plot.crop).length, 0, "实际已整批预留");
  assert.deepEqual(ids.map((id) => countItem(world.bots.get(BOT)!.bag, id, "crop")), [1, 1, 1]);
  const actual = [];
  const expected = [];
  const perTile = (harvest.until - harvest.startedAt) / 3;
  for (let i = 1; i <= 3; i++) {
    for (const before of [true, false]) {
      const completed = before ? i - 1 : i;
      const snap = await at(world, harvest.startedAt + i * perTile - (before ? EPS : 0));
      actual.push({ bag: ids.map((id) => countItem(botView(snap).bag, id, "crop")),
        crops: snap.plots.map((plot) => plot.crop?.id ?? null) });
      expected.push({ bag: ids.map((_, index) => index < completed ? 1 : 0),
        crops: ids.map((id, index) => index < completed ? null : id) });
    }
  }
  assert.deepEqual(actual, expected);
});

for (const operation of ["plant", "water", "fertilize"] as const) {
  test(`WP04 ${operation} 批处理逐格完成，不能第一格开始就显示全部副作用`, async () => {
    let work!: Action;
    const world = fresh((ctx) => {
      work = operation === "fertilize"
        ? use(ctx, "craft", { action: "install", item: "基础沃土肥", area: "north_field", count: 3 })
        : use(ctx, operation, { area: "north_field", count: 3, ...(operation === "plant" ? { seed: "防风草种子" } : {}) });
    });
    field(world, operation === "plant" ? [undefined, undefined, undefined] : ["parsnip", "parsnip", "parsnip"]);
    const bot = world.bots.get(BOT)!;
    bot.bag = operation === "plant" ? [seed(3)] : operation === "fertilize" ? [itemStack(catalogItem("fert_quality_basic")!, 3)] : [];
    await world.thinkFor(BOT);
    const actual = [];
    const expected = [];
    const perTile = (work.until - work.startedAt) / 3;
    for (let i = 1; i <= 3; i++) {
      for (const before of [true, false]) {
        const completed = before ? i - 1 : i;
        const snap = await at(world, work.startedAt + i * perTile - (before ? EPS : 0));
        const flags = snap.plots.map((plot) => operation === "plant" ? !!plot.crop
          : operation === "water" ? plot.watered : plot.fertilizer === "fert_quality_basic");
        const remaining = operation === "water" ? 0 : countItem(botView(snap).bag,
          operation === "plant" ? "parsnip" : "fert_quality_basic", operation === "plant" ? "seed" : "material");
        actual.push({ flags, remaining });
        expected.push({ flags: [0, 1, 2].map((index) => index < completed), remaining: operation === "water" ? 0 : 3 - completed });
      }
    }
    assert.deepEqual(actual, expected);
  });
}

test("WP04 同一格先播种再浇水再施肥，后续整格回退不能覆盖前序已生效字段", async () => {
  const actions: Action[] = [];
  const world = fresh((ctx) => {
    actions.push(use(ctx, "plant", { area: "north_field", seed: "防风草种子", count: 1 }));
    actions.push(use(ctx, "water", { area: "north_field", count: 1 }));
    actions.push(use(ctx, "craft", { action: "install", item: "基础沃土肥", area: "north_field", count: 1 }));
  });
  field(world, [undefined]);
  world.bots.get(BOT)!.bag = [seed(1), itemStack(catalogItem("fert_quality_basic")!, 1)];
  await world.thinkFor(BOT);
  const actual = [];
  for (const time of [360, ...actions.map((action) => action.until)]) {
    const snap = await at(world, time);
    const plot = snap.plots[0]!;
    actual.push({ crop: plot.crop?.id ?? null, watered: plot.watered, fertilizer: plot.fertilizer ?? null });
  }
  assert.deepEqual(actual, [
    { crop: null, watered: false, fertilizer: null },
    { crop: "parsnip", watered: false, fertilizer: null },
    { crop: "parsnip", watered: true, fertilizer: null },
    { crop: "parsnip", watered: true, fertilizer: "fert_quality_basic" },
  ]);
});

test("WP04 生效前和生效后保存 JSON 往返，隐藏状态与预留状态各自连续", async () => {
  const { world } = await shopping();
  const before = await at(world, 365);
  const restoredBefore = roundtrip(world);
  assert.deepEqual(reserved(restoredBefore), reserved(world));
  const loadedBefore = view(restoredBefore);
  const after = await at(world, 392);
  const loadedAfter = await at(restoredBefore, 392);
  const restoredAfter = roundtrip(restoredBefore);
  const reloadedAfter = view(restoredAfter);
  assert.deepEqual([before, loadedBefore, after, loadedAfter, reloadedAfter].map((snap) => moneyBag(snap)), [
    { wallet: 500, seeds: 0 }, { wallet: 500, seeds: 0 },
    { wallet: 492, seeds: 1 }, { wallet: 492, seeds: 1 }, { wallet: 492, seeds: 1 },
  ]);
  assert.deepEqual(reserved(restoredAfter), reserved(world));
});

test("WP04 收获一半时保存 JSON 往返：余下两格仍逐格生效，不丢田地差量", async () => {
  let harvest!: Action;
  const ids = ["parsnip", "carrot", "potato"];
  const world = fresh((ctx) => { harvest = use(ctx, "harvest", { area: "north_field", count: 3 }); });
  field(world, ids);
  await world.thinkFor(BOT);
  const perTile = (harvest.until - harvest.startedAt) / 3;
  await at(world, harvest.startedAt + perTile);
  const restored = roundtrip(world);
  const summary = (snap: RenderWorld) => ({ crops: snap.plots.map((plot) => plot.crop?.id ?? null),
    bag: ids.map((id) => countItem(botView(snap).bag, id, "crop")) });
  const actual = [summary(view(restored))];
  for (let i = 2; i <= 3; i++) actual.push(summary(await at(restored, harvest.startedAt + i * perTile)));
  assert.deepEqual(actual, [
    { crops: [null, "carrot", "potato"], bag: [1, 0, 0] },
    { crops: [null, null, "potato"], bag: [1, 1, 0] },
    { crops: [null, null, null], bag: [1, 1, 1] },
  ]);
});

test("WP04 旧 Action 缺 resourceChanges 仍按旧字段读取，不凭 energyCost/args 猜测回退", async () => {
  const { world, go } = await shopping();
  const payload = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
  Reflect.deleteProperty(payload.world, "resourceTimeline");
  for (const event of payload.world.queue) if (event.type === "action_done") Reflect.deleteProperty(event.action, "resourceChanges");
  for (const bot of payload.world.bots) if (bot.currentAction) Reflect.deleteProperty(bot.currentAction, "resourceChanges");
  const restored = new GameWorld(deserializeWorld(payload), { agent: idle });
  const snap = await at(restored, 365);
  assert.deepEqual(moneyBag(snap), { wallet: 492, seeds: 1 });
  assert.equal(botView(snap).energy, Math.round(restored.bots.get(BOT)!.energy));
  const savedGo = restored.queue.find((event) => event.type === "action_done" && event.action.type === "go");
  assert.ok(savedGo?.type === "action_done");
  assert.equal(Object.hasOwn(savedGo.action, "resourceChanges"), false);
  assert.deepEqual(savedGo.action.path, go.path);
  assert.deepEqual([savedGo.action.startedAt, savedGo.action.until, savedGo.action.energyCost], [360, 382, 0]);
  assert.deepEqual(botView(snap).timeline?.map(({ type, startedAt, until }) => ({ type, startedAt, until })), [
    { type: "go", startedAt: 360, until: 382 }, { type: "shop", startedAt: 382, until: 392 },
  ]);
});

test("WP04 go 能量与随后进食的体力/饱腹/HP 线性显示，未来恢复不能提前抵扣走路消耗", async () => {
  let go!: Action;
  let eat!: Action;
  const world = fresh((ctx) => {
    go = use(ctx, "go", { place: "麦金百货" });
    eat = use(ctx, "eat", { item: "dried_fern" });
  });
  const bot = world.bots.get(BOT)!;
  Object.assign(bot, { energy: 50, hunger: 30, hp: 10, bag: [itemStack(catalogItem("dried_fern")!, 1)] });
  await world.thinkFor(BOT);
  const steps = botView(view(world)).timeline!;
  assert.equal(steps.find(s => s.type === "go")?.itemId, undefined);
  assert.equal(steps.find(s => s.type === "eat")?.itemId, "dried_fern");
  assert.deepEqual([bot.energy, bot.hunger, bot.hp, bot.bag.length], [78, 54, 70, 0]);
  const reservation = reserved(world);
  const actual = [];
  for (const time of [go.startedAt, (go.startedAt + go.until) / 2, go.until, (eat.startedAt + eat.until) / 2, eat.until]) {
    const shown = botView(await at(world, time));
    actual.push([shown.energy, shown.hunger, shown.hp, countItem(shown.bag, "dried_fern", "food")]);
    reservation.bots[0]!.hunger = 54 - Math.floor((world.time - go.startedAt) / 10);
    assert.deepEqual(reserved(world), reservation, "显示进度与动作完成不得重复消耗或恢复资源");
  }
  assert.deepEqual(actual, [[50, 30, 10, 1], [50, 29, 10, 1], [50, 28, 10, 1], [64, 40, 40, 1], [78, 52, 70, 0]]);
});

test("WP04 进食恢复碰到上限时只插值真实增量，而非食物标称恢复值", async () => {
  let eat!: Action;
  const world = fresh((ctx) => { eat = use(ctx, "eat", { item: "dried_fern" }); });
  Object.assign(world.bots.get(BOT)!, { energy: 96, hunger: 90, hp: 90, bag: [itemStack(catalogItem("dried_fern")!, 1)] });
  await world.thinkFor(BOT);
  const actual = [];
  for (const time of [eat.startedAt, (eat.startedAt + eat.until) / 2, eat.until]) {
    const shown = botView(await at(world, time));
    actual.push([shown.energy, shown.hunger, shown.hp]);
  }
  assert.deepEqual(actual, [[96, 90, 90], [98, 95, 95], [100, 100, 100]]);
});

test("WP04 多居民购买错峰生效，不能把一个居民的背包和金币差量套给另一个", async () => {
  const world = fresh((ctx) => {
    if (ctx.bot.id === "bot_2") ctx.plan.push({ type: "idle", minutes: 5, desc: "等待前一位顾客" });
    use(ctx, "shop", { action: "buy", item: "防风草种子", count: ctx.bot.id === BOT ? 1 : 2 });
  });
  world.bots.set("bot_2", makeBot({ id: "bot_2", persona: { ...persona, name: "另一位顾客" } }));
  for (const bot of world.bots.values()) {
    bot.wallet = bot.id === BOT ? 100 : 300;
    bot.position = { map: "in_shop_general", x: 7, y: 7 };
  }
  await world.thinkFor(BOT);
  await world.thinkFor("bot_2");
  assert.deepEqual([...world.bots.values()].map((bot) => bot.wallet), [92, 284]);
  const actual = [];
  for (const time of [365, 370, 375]) {
    const snap = await at(world, time);
    actual.push([moneyBag(snap), moneyBag(snap, "bot_2")]);
  }
  assert.deepEqual(actual, [
    [{ wallet: 100, seeds: 0 }, { wallet: 300, seeds: 0 }],
    [{ wallet: 92, seeds: 1 }, { wallet: 300, seeds: 0 }],
    [{ wallet: 92, seeds: 1 }, { wallet: 284, seeds: 2 }],
  ]);
});

test("WP04 两位居民接力同一地块，第二位的未来浇水不能覆盖第一位已完成的播种", async () => {
  let plantedAt!: number;
  let wateredAt!: number;
  const world = fresh((ctx) => {
    if (ctx.bot.id === BOT) {
      plantedAt = use(ctx, "plant", { area: "north_field", seed: "防风草种子", count: 1 }).until;
    } else {
      ctx.plan.push({ type: "idle", minutes: plantedAt - ctx.plan.cursor, desc: "等同伴播种完成" });
      wateredAt = use(ctx, "water", { area: "north_field", count: 1 }).until;
    }
  });
  field(world, [undefined]);
  world.bots.get(BOT)!.bag = [seed(1)];
  const helper = makeBot({ id: "bot_2", persona: { ...persona, name: "浇水同伴" }, startX: 21, startY: 12 });
  helper.bag = [itemStack(catalogItem("wood")!, 7)];
  world.bots.set(helper.id, helper);
  await world.thinkFor(BOT);
  await world.thinkFor(helper.id);
  const actual = [];
  for (const time of [360, plantedAt, wateredAt]) {
    const snap = await at(world, time);
    actual.push({ crop: snap.plots[0]!.crop?.id ?? null, watered: snap.plots[0]!.watered,
      seeds: countItem(botView(snap).bag, "parsnip", "seed"),
      helperWood: countItem(botView(snap, helper.id).bag, "wood", "material") });
  }
  assert.deepEqual(actual, [
    { crop: null, watered: false, seeds: 1, helperWood: 7 },
    { crop: "parsnip", watered: false, seeds: 0, helperWood: 7 },
    { crop: "parsnip", watered: true, seeds: 0, helperWood: 7 },
  ]);
});

for (const nodeId of ["fern_glade", "copper_ledge"]) {
  test(`WP04 地表 ${nodeId} 计划期预入包供同轮衔接，投影仍到 action_done 才显示且不重复发奖`, async () => {
    const node = RESOURCE_NODES.find((candidate) => candidate.id === nodeId)!;
    let work!: Action;
    const world = fresh((ctx) => { work = use(ctx, node.action, { node: node.id }); });
    world.bots.get(BOT)!.position = { map: node.map, x: node.x, y: node.y };
    await world.thinkFor(BOT);
    assert.equal(world.usedResourceNodes.has(node.id), true, "资源点已预留");
    assert.ok(countItem(world.bots.get(BOT)!.bag, node.item.id, node.item.kind) > 0, "规划背包已预入包");
    assert.deepEqual(botView(await at(world, work.until - EPS)).bag, []);
    const restored = roundtrip(world);
    assert.deepEqual(botView(view(restored)).bag, []);
    const finished = botView(await at(restored, work.until));
    assert.equal(countItem(finished.bag, node.item.id, node.item.kind), node.item.count);
    const bag = structuredClone(restored.bots.get(BOT)!.bag);
    assert.deepEqual(botView(await at(restored, work.until + 1)).bag, finished.bag);
    assert.deepEqual(restored.bots.get(BOT)!.bag, bag);
  });
}

test("WP04 同轮森林伐木后顺路交料给镇建工程：全链可执行且完成前不泄露产物", async () => {
  let gather!: Action;
  let contrib!: Action;
  const world = fresh((ctx) => {
    (ctx.world.townProjects.discoveredProjects ??= []).push("rebuild_pier");
    const prog = ctx.world.townProjects.projects.rebuild_pier;
    for (const req of TOWN_PROJECTS.find(p=>p.id==="rebuild_pier")!.requirements)
      prog.contributed[req.id] = req.need - (req.id === "wood" ? 15 : 0);
    prog.goldContributed = 10000;
    gather = use(ctx, "forage", { node: "fallen_timber" });
    contrib = use(ctx, "visit", { place: "公告栏", action: "contribute", notice_id: "旧码头" });
  });
  world.bots.get(BOT)!.position = { map: "forest", x: 10, y: 22 };
  await world.thinkFor(BOT);
  assert.equal(countItem(world.bots.get(BOT)!.bag, "wood", "material"), 15, "到场前不扣料");
  assert.deepEqual(botView(await at(world, gather.until - EPS)).bag, [], "伐木完成前画面无木材");
  assert.equal(countItem(botView(await at(world, gather.until)).bag, "wood", "material"), 15, "伐木完成瞬间可见 15 木材");
  assert.equal(countItem(botView(await at(world, contrib.until - EPS)).bag, "wood", "material"), 15, "交料完成前仍持有 15 木材");
  assert.equal(countItem(botView(await at(world, contrib.until)).bag, "wood", "material"), 0, "交料完成后扣除 15 木材");
  assert.equal(world.townProjects.projects.rebuild_pier.contributed.wood, 150);
});

test("WP04 延迟钓鱼仍收竿才入包，固定随机数并跨保存恢复结算", async (t) => {
  t.mock.method(Math, "random", () => 0);
  const spot = FISHING_SPOTS.find((candidate) => candidate.id === "lake_pier")!;
  let fish!: Action;
  const world = fresh((ctx) => { fish = use(ctx, "fish", { spot: spot.id }); });
  world.bots.get(BOT)!.position = { map: spot.map, x: spot.x, y: spot.y };
  await world.thinkFor(BOT);
  assert.deepEqual(world.bots.get(BOT)!.bag, []);
  assert.deepEqual(botView(await at(world, fish.until - EPS)).bag, []);
  const restored = roundtrip(world);
  assert.deepEqual(botView(view(restored)).bag, []);
  const finished = botView(await at(restored, fish.until));
  assert.equal(finished.bag.filter((item) => item.kind === "fish").reduce((sum, item) => sum + item.count, 0), 1);
  assert.deepEqual(botView(await at(restored, fish.until + 1)).bag, finished.bag);
});

test("WP04 野浆果作饵在抛竿时扣一份，不是采集物分类就拖到收竿", async (t) => {
  t.mock.method(Math, "random", () => 0);
  const spot = FISHING_SPOTS.find((candidate) => candidate.id === "lake_pier")!;
  let fish!: Action;
  const world = fresh((ctx) => {
    ctx.plan.push({ type: "idle", minutes: 5, desc: "整理钓具" });
    fish = use(ctx, "fish", { spot: spot.id, bait: "wild_berry" });
  });
  const bot = world.bots.get(BOT)!;
  bot.position = { map: spot.map, x: spot.x, y: spot.y };
  bot.bag = [itemStack(catalogItem("wild_berry")!, 2)];
  await world.thinkFor(BOT);
  assert.equal(countItem(bot.bag, "wild_berry", "forage"), 1);
  assert.equal(countItem(botView(await at(world, fish.startedAt - EPS)).bag, "wild_berry", "forage"), 2);
  assert.equal(countItem(botView(await at(world, fish.startedAt)).bag, "wild_berry", "forage"), 1);
  const restored = roundtrip(world);
  assert.equal(countItem(botView(await at(restored, fish.until)).bag, "wild_berry", "forage"), 1);
});

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test("WP04 await agent 期间 activePlan 两次变化均不可提前泄露，提交后按原时刻显示", async () => {
  const first = gate();
  const second = gate();
  const continueFirst = gate();
  const finish = gate();
  const world = fresh(async (ctx) => {
    use(ctx, "go", { place: "麦金百货" });
    use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
    first.resolve();
    await continueFirst.promise;
    use(ctx, "shop", { action: "buy", item: "防风草种子", count: 1 });
    second.resolve();
    await finish.promise;
  });
  const thinking = world.thinkFor(BOT);
  const snapshots: RenderWorld[] = [];
  try {
    await Promise.race([first.promise, thinking]);
    assert.ok(world.plan);
    assert.equal(world.bots.get(BOT)!.wallet, 492);
    snapshots.push(view(world));
    continueFirst.resolve();
    await Promise.race([second.promise, thinking]);
    assert.ok(world.plan);
    assert.equal(world.bots.get(BOT)!.wallet, 484);
    assert.equal(countItem(world.bots.get(BOT)!.bag, "parsnip", "seed"), 2);
    snapshots.push(view(world));
  } finally {
    continueFirst.resolve();
    finish.resolve();
    await thinking;
  }
  assert.equal(world.plan, null);
  const committed = await at(world, 365);
  const boughtOnce = await at(world, 392);
  const boughtTwice = await at(world, 402);
  assert.deepEqual(snapshots.map((snap) => ({ ...moneyBag(snap), map: botView(snap).map,
    energy: botView(snap).energy, timeline: botView(snap).timeline ?? [] })), [
    { wallet: 500, seeds: 0, map: "farm", energy: 100, timeline: [] },
    { wallet: 500, seeds: 0, map: "farm", energy: 100, timeline: [] },
  ]);
  assert.deepEqual([committed, boughtOnce, boughtTwice].map((snap) => moneyBag(snap)), [
    { wallet: 500, seeds: 0 }, { wallet: 492, seeds: 1 }, { wallet: 484, seeds: 2 },
  ]);
});

test("批量清障：围观逐个移除树石，站在相邻格，预留不回滚",async()=>{
  for(const kind of ["tree","rock"] as const){
    let job!:Action;
    const world=fresh(ctx=>{
      job=use(ctx,kind==="tree"?"forage":"mine",{node:"farm_"+kind,count:2});
    });
    world.farm.obstacles=[12,14].map(x=>({id:"test"+x,kind,x,y:15}));
    world.bots.get(BOT)!.position={map:"farm",x:12,y:16};
    await world.thinkFor(BOT);
    assert.equal(world.farm.obstacles.length,0);
    for(const [t,n] of [[job.startedAt,2],[(job.startedAt+job.until)/2,1],[job.until,0]] as const){
      const v=await at(world,t);
      assert.equal(v.farmObstacles.length,n);
      const ob=v.farmObstacles[0],b=botView(v);
      if(ob)assert.equal(Math.abs(b.x-ob.x)+Math.abs(b.y-ob.y),1);
    }
  }
});

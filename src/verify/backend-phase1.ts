import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool, toolGo, toolHarvest, toolPlant } from "../agent/tools.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { seasonForDay } from "../core/time.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { cropById, cropByName, cropBySeedName, crops } from "../data/game-data.ts";
import { makeWorld } from "../data/init-world.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { getState, startServer } from "../server/web.ts";
import { MINUTES_PER_DAY } from "../types.ts";
import { requestLocal } from "./http.ts";

const persona = { name: "测试农夫", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 120 });
function latch() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

test("当前动作随计划开始、切换、结束，且能从存档恢复", async () => {
  const agent = async (_bot: unknown, world: GameWorld, plan: ActionPlan) => {
    assert.equal(toRenderWorld(world).bots[0]!.activity, "");
    plan.push({ type: "till", minutes: 7, target: "north_field" });
    plan.push({ type: "water", minutes: 3, target: "north_field" });
    return idle();
  };
  const world = new GameWorld(makeWorld({ botPersona: persona }), { agent });
  await world.step();
  const bot = world.bots.get("bot_1")!;
  assert.equal(bot.currentAction?.type, "till");
  assert.match(buildContext(bot, world), /正在开垦/);
  assert.equal(toRenderWorld(world).bots[0]!.activity, "开垦");

  const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
  assert.equal(toRenderWorld(restored).bots[0]!.activity, "开垦");
  while ((restored.nextStepAt ?? Infinity) <= 367) assert.ok(await restored.step());
  assert.equal(restored.time, 367);
  assert.equal(toRenderWorld(restored).bots[0]!.activity, "浇水");
  while ((restored.nextStepAt ?? Infinity) <= 370) assert.ok(await restored.step());
  assert.equal(restored.time, 370);
  assert.equal(toRenderWorld(restored).bots[0]!.activity, "");
});

test("中文播种示例和旧英文名都消耗同一背包种子", () => {
  const world = new GameWorld(makeWorld({ botPersona: persona }), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const ctx = { bot, world, plan: new ActionPlan(world.time) };
  const plant = TOOL_SCHEMAS.find((schema) => schema.function.name === "plant")!.function;
  const example = plant.parameters.properties.seed!.description!.match(/「(.+?)」/)![1]!;
  assert.equal(example, "防风草种子");
  const seed = { id: "parsnip", name: "Parsnip Seeds", count: 2, kind: "seed" as const };
  bot.bag = [seed];
  world.farm.plots = [
    { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false },
    { id: "nf_1", area: "north_field", x: 21, y: 12, tilled: false, wateredToday: false },
  ];
  const [first, second] = world.farm.plots;
  first!.tilled = true;
  assert.ok(toolPlant(ctx, { area: "north_field", seed: example }).ok);
  assert.equal(seed.count, 1);
  second!.tilled = true;
  assert.ok(toolPlant(ctx, { area: "north_field", seed: "Parsnip Seeds" }).ok);
  assert.deepEqual([first!.crop!.id, second!.crop!.id], ["parsnip", "parsnip"]);
  assert.equal(bot.bag.length, 0);
});

test("模型在农场能发现小镇和麦金百货，路程与 go 一致", () => {
  const world = new GameWorld(makeWorld({ botPersona: persona }), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time);
  const routes = () => buildContext(bot, world).match(/【能去哪】([^\n]+)/)![1]!;
  assert.match(routes(), /小镇.*go\(town\).*麦金百货/);
  assert.doesNotMatch(routes(), /农场|河边|矿洞/);
  const minutes = Number(routes().match(/小镇（[^）]* · (\d+)分）/)![1]);
  assert.ok(toolGo({ bot, world, plan }, { place: "town" }).ok);
  assert.equal(plan.elapsed, minutes);
  assert.match(routes(), /农场/);
  assert.doesNotMatch(routes(), /小镇/);
});

test("旧名字作物与规范 carrot 读档后一起成熟，种子和收成分开", async () => {
  const source = makeWorld({ botPersona: persona });
  source.day = 27;
  source.time = 27 * MINUTES_PER_DAY - 1;
  source.queue = [];
  const parsnip = cropById("parsnip")!;
  const carrot = cropById("carrot")!;
  source.farm.plots = [
    { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false },
    { id: "nf_1", area: "north_field", x: 21, y: 12, tilled: false, wateredToday: false },
  ];
  for (const [i, def] of [parsnip, carrot].entries()) {
    const plot = source.farm.plots[i]!;
    plot.tilled = plot.wateredToday = true;
    plot.crop = { id: def.legacyName, plantedAt: source.time - 7200, stage: 3, daysWatered: def.growDays - 1 };
  }
  const sleepingBot = source.bots.get("bot_1")!;
  sleepingBot.asleep = true;
  sleepingBot.bag = [{ id: "parsnip", name: "Parsnip Seeds", kind: "seed", count: 2 }];
  source.farm.storage = [{ id: "parsnip", name: "Parsnip", kind: "crop", count: 3 }];
  const restored = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(source))));
  assert.deepEqual(restored.farm.plots.slice(0, 2).map((p) => p.crop?.id), ["parsnip", "carrot"]);
  assert.deepEqual(restored.farm.storage, [{ id: "parsnip", name: "防风草", kind: "crop", count: 3 }]);
  const world = new GameWorld(restored, { agent: idle });
  await world.step();
  assert.equal(world.day, 28);
  assert.equal(world.season, "spring");
  assert.deepEqual(toRenderWorld(world).plots.slice(0, 2).map((p) => p.crop?.ready), [true, true]);
  const bot = world.bots.get("bot_1")!;
  assert.deepEqual(world.farm.storage, []);
  assert.equal(bot.wallet, 500 + parsnip.cropSellPrice * 3);
  assert.ok(toolHarvest({ bot, world, plan: new ActionPlan(world.time) }, { area: "north_field" }).ok);
  assert.deepEqual(bot.bag.map((item) => [item.name, item.kind, item.count]), [
    [parsnip.seedName, "seed", 2], [parsnip.name, "crop", 1], [carrot.name, "crop", 1],
  ]);

  const stale = serializeWorld(world);
  stale.world.season = "summer";
  assert.equal(deserializeWorld(stale).season, "spring");
  assert.deepEqual([84, 85, 112, 113].map((day) => seasonForDay(day)), ["autumn", "winter", "winter", "spring"]);
});

test("所有作物都有唯一的中文显示名、可用的旧名及精简数据字段", () => {
  const catalog = crops();
  assert.equal(catalog.length, 39);
  assert.equal(new Set(catalog.map((crop) => crop.id)).size, catalog.length);
  assert.equal(new Set(catalog.flatMap((crop) => [crop.name, crop.seedName])).size, 2 * catalog.length);
  for (const crop of catalog) {
    assert.match(crop.name, /^\p{Script=Han}+$/u);
    assert.match(crop.seedName, /^\p{Script=Han}+$/u);
    assert.equal(cropByName(crop.name), crop);
    assert.equal(cropByName(crop.legacyName), crop);
    assert.equal(cropBySeedName(crop.seedName), crop);
    assert.equal(cropBySeedName(crop.legacySeedName), crop);
    assert.deepEqual(Object.keys(crop).sort(), [
      "category", "cropSellPrice", "growDays", "harvestQuantity", "id", "legacyName",
      "legacySeedName", "name", "regrowDays", "seasons", "seedBuyPrice", "seedName",
    ]);
  }
});

test("背包、买卖、进食与动作描述使用中文，旧名不会混用种子和收成", () => {
  const source = makeWorld({ botPersona: persona });
  source.bots.get("bot_1")!.bag = [
    { id: "parsnip", name: "Parsnip Seeds", kind: "seed", count: 2 },
    { id: "parsnip", name: "Parsnip", kind: "crop", count: 3 },
    { id: "bread", name: "Bread", kind: "food", count: 1 },
    { id: "custom", name: "Custom item", kind: "forage", count: 1 },
  ];
  const world = new GameWorld(deserializeWorld(serializeWorld(source)), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const ctx = { bot, world, plan: new ActionPlan(world.time) };
  assert.match(buildContext(bot, world), /防风草种子×2 · 防风草×3 · 面包×1 · Custom item×1/);
  assert.equal(executeTool(ctx, "shop", { action: "sell", item: "Parsnip", count: 2 }).卖了, "防风草×2");
  assert.equal(bot.wallet, 550);
  assert.equal(executeTool(ctx, "eat", { item: "Bread" }).吃了, "面包");
  assert.equal(executeTool(ctx, "shop", { action: "buy", item: "面包" }).买了, "面包×1");
  assert.equal(bot.wallet, 530);
  assert.equal(toRenderWorld(world).bots[0]!.bag.find((item) => item.kind === "crop")?.count, 3);
  world.time = ctx.plan.end;
  const rendered=toRenderWorld(world).bots[0]!.bag;
  assert.deepEqual(rendered.map(i=>i.subtotal),[8,25,10,10]);
  assert.deepEqual(rendered.map(({subtotal,...item})=>item), [
    { id: "parsnip", name: "防风草种子", count: 2, kind: "seed" },
    { id: "parsnip", name: "防风草", count: 1, kind: "crop" },
    { id: "custom", name: "Custom item", count: 1, kind: "forage" },
    { id: "bread", name: "面包", count: 1, kind: "food" },
  ]);
  assert.equal(bot.bag.find((item) => item.name === "面包")?.id, "bread");
  world.farm.plots = [
    { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false },
    { id: "nf_1", area: "north_field", x: 21, y: 12, tilled: false, wateredToday: false },
  ];
  const plot = world.farm.plots[0]!;
  plot.tilled = true;
  assert.equal(toolPlant(ctx, { area: "north_field", seed: "防风草种子" }).种下了, "防风草 ×1");
  assert.deepEqual(ctx.plan.actions.map((action) => action.desc), [
    "卖了 防风草×2（50G）", "吃了面包", "买了 面包×1（20G）", "走到北边田", "在北边田种下 1 颗防风草",
  ]);
  assert.equal(toRenderWorld(world).plots[0]!.crop?.name, "防风草");
  bot.bag = bot.bag.filter((item) => item.kind !== "seed");
  world.farm.plots[1]!.tilled = true;
  assert.equal(toolPlant(ctx, { area: "north_field", seed: "防风草种子" }).ok, false);
  assert.equal(bot.bag.find((item) => item.kind === "crop")?.count, 1);
});

test("21G、饱腹归零、无种子时，农夫仍会回田浇水并靠收成恢复", async () => {
  const source = makeWorld({ botPersona: persona });
  const bot = source.bots.get("bot_1")!;
  bot.wallet = 21;
  bot.hunger = 0;
  bot.position = { map: "town", x: 23, y: 1 };
  source.farm.plots = Array.from({ length: 19 }, (_, idx) => ({
    id: `nf_${idx}`, area: "north_field" as const, x: 18 + (idx % 10), y: 11 + Math.floor(idx / 10),
    tilled: true, wateredToday: false,
    crop: { id: "parsnip", plantedAt: source.time, stage: 0, daysWatered: 0 },
  }));
  const actions: string[] = [];
  const world = new GameWorld(source, {
    agent: makeAgentRunner({ llm: makeFarmerLLM() }),
    maxDay: 7,
    onEvent: (ev) => {
      if (ev.type === "action_done") actions.push(ev.action.type);
    },
  });
  await world.run();
  assert.ok(actions.indexOf("water") >= 0 && actions.indexOf("harvest") > actions.indexOf("water"));
  assert.ok(bot.hunger > 0);
  assert.ok(bot.wallet > 21);
  assert.ok(actions.includes("plant"), "收获后应补种，而不是靠一次销售收尾");
});

test("重复继续与快速暂停/继续不会启动第二个世界循环", { timeout: 8000 }, async () => {
  const server = await startServer({ port: 0, live: false, speed: 80 });
  const state = getState()!;
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const gate = latch();
  const entered = latch();
  let stepped = 0;
  const step = state.world.step.bind(state.world);
  state.world.step = async () => {
    stepped++;
    entered.release();
    await gate.promise;
    return step();
  };
  const request = async (path: string) => {
    const response = await requestLocal(address.port, path, path === "/api/state" ? "GET" : "POST");
    assert.equal(response.status, 200);
    return JSON.parse(response.body);
  };

  try {
    await Promise.race([entered.promise, delay(2000, undefined, { ref: false }).then(() => {
      assert.fail("世界未进入 step");
    })]);
    const before = await request("/api/state");
    assert.ok(before.bots[0].activity, "HTTP 应返回第一段活动");
    assert.ok(before.bots[0].bag.length > 0);
    assert.ok(before.bots[0].bag.every((item: { name: string }) => /\p{Script=Han}/u.test(item.name)));
    assert.equal((await request("/api/resume")).running, true);
    assert.equal((await request("/api/pause")).running, false);
    assert.equal((await request("/api/resume")).running, true);
    await request("/api/resume");
    assert.equal((await request("/api/state")).time, before.time);
    assert.equal(stepped, 1, "旧 step 未结束，继续请求不能再进入 step");
    await request("/api/pause");
    gate.release();
    const waitFor = async (ready: () => boolean) => {
      for (let i = 0; i < 100 && !ready(); i++) await delay(20);
      assert.ok(ready(), "世界循环没有进入预期状态");
    };
    await waitFor(() => !state.loopActive);
    assert.equal(stepped, 1);
    await request("/api/resume");
    await waitFor(() => stepped > 1);
  } finally {
    state.running = false;
    gate.release();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

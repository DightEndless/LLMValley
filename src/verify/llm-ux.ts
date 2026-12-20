import { sampleNotices } from "./sample-notices.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAgentRunner } from "../agent/loop.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool, TIME_COST, type ToolCtx } from "../agent/tools.ts";
import { makeOpenAICaller } from "../ai/llm.ts";
import { MAP_LANDING, route, routeMinutes } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { formatClock } from "../core/time.ts";
import { ActionPlan, DAY_END, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS, interiorGuest } from "../data/interiors.ts";
import { LANDMARKS } from "../data/town-life.ts";
import type { Plot, Position } from "../types.ts";

const persona = { name: "小满", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const fresh = () => makeWorld({ botPersona: persona });
const idle = async () => ({ nextWakeIn: 120 });
const outside = ["beach", "lake", "forest", "mountain"] as const;
const generalStore = interiorGuest(INTERIORS.in_shop_general);
const buyBread = { place: "面包房", action: "buy", item: "面包" };
const farmArgs = { area: "north_field", count: 1 };

function setup(position: Position, budget = 180) {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  bot.position = position;
  return { world, bot, plan: new ActionPlan(world.time, budget) };
}

function checkWalk(ctx: ToolCtx, from: Position, to: Position, action: string, minutes: number) {
  const [walk, work] = ctx.plan.actions;
  assert.equal(ctx.plan.actions.length, 2);
  assert.equal(walk!.type, "go");
  assert.deepEqual(walk!.path, route(from, to));
  assert.equal(walk!.until - walk!.startedAt, routeMinutes(walk!.path!));
  assert.deepEqual(ctx.bot.position, to);
  assert.equal(work!.type, action);
  assert.equal(work!.startedAt, walk!.until);
  assert.equal(work!.until - work!.startedAt, minutes);
  assert.equal(ctx.bot.energy, 100 - walk!.energyCost - work!.energyCost);
}

test("visit 从五个室外区域穿门到店内；零体力可步行，商品或预算错误时不动", () => {
  const description = TOOL_SCHEMAS.find((schema) => schema.function.name === "visit")!.function.description;
  assert.match(description, /自动跨地图/);
  assert.doesNotMatch(description, /先 go/);
  for (const map of ["farm", ...outside] as const) {
    const from = MAP_LANDING[map];
    const walk = routeMinutes(route(from, generalStore)!);
    const ctx = setup(from, walk + TIME_COST.shop);
    const purchase = executeTool(ctx, "visit", buyBread);
    assert.equal(purchase.买了, "面包×1", map);
    checkWalk(ctx, from, generalStore, "shop", TIME_COST.shop);
    assert.equal(purchase.time_cost_minutes, walk + TIME_COST.shop);
  }
  const from = MAP_LANDING.forest;
  const tired = setup(from, 180);
  tired.bot.energy = 0;
  assert.ok(executeTool(tired, "visit", buyBread).ok);
  assert.equal(tired.bot.energy, 0);
  const walk = routeMinutes(route(from, generalStore)!);
  for (const [budget, energy, item, error] of [
    [walk + TIME_COST.shop - 1, 100, "面包", /本轮只剩/],

    [180, 100, "铁矿石", /不卖/],
  ] as const) {
    const ctx = setup(from, budget);
    ctx.bot.energy = energy;
    const result = executeTool(ctx, "visit", { ...buyBread, item });
    assert.equal(result.ok, false);
    assert.match(String(result.error), error);
    assert.equal(result.time_cost_minutes, 0);
    assert.deepEqual(ctx.bot.position, from);
    assert.equal(ctx.bot.energy, energy);
    assert.equal(ctx.bot.wallet, 500);
    assert.deepEqual(ctx.bot.bag, []);
    assert.deepEqual(ctx.plan.actions, []);
  }
});

test("四个农活工具从五个外区走到目标作业格；失败不走路也不处理地块", () => {
  for (const map of ["town", ...outside] as const) {
    for (const action of ["till", "plant", "water", "harvest"] as const) {
      const from = MAP_LANDING[map];
      const ctx = setup(from);
      const plot: Plot = { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false };
      ctx.world.farm.plots = [plot];
      if (action !== "till") plot.tilled = true;
      if (action === "plant") ctx.bot.bag = [{ id: "parsnip", name: "防风草种子", count: 1, kind: "seed" }];
      if (action === "water" || action === "harvest") plot.crop = {
        id: "parsnip", plantedAt: 0, stage: action === "harvest" ? 4 : 0, daysWatered: 0,
      };
      const result = executeTool(ctx, action, { ...farmArgs, seed: "防风草种子" });
      assert.ok(result.ok, `${map}/${action}: ${result.error}`);
      checkWalk(ctx, from, { map: "farm", x: plot.x, y: plot.y }, action, TIME_COST[action]);
      if (action === "till") assert.equal(plot.tilled, true);
      if (action === "plant") assert.equal(plot.crop?.id, "parsnip");
      if (action === "water") assert.equal(plot.wateredToday, true);
      if (action === "harvest") assert.equal(ctx.bot.bag[0]?.name, "防风草");
    }
  }
  const from = MAP_LANDING.lake;
  const walk = routeMinutes(route(from, { map: "farm", x: 10, y: 11 })!);
  // 跨图步行免费，但锄地仍需体力。
  for (const [budget, energy, error] of [
    [walk + TIME_COST.till - 1, 100, /本轮只剩/],
    [180, 0, /需要.*体力/],
  ] as const) {
    const ctx = setup(from, budget);
    ctx.bot.energy = energy;
    const result = executeTool(ctx, "till", farmArgs);
    assert.equal(result.ok, false);
    assert.match(String(result.error), error);
    assert.equal(result.time_cost_minutes, 0);
    assert.deepEqual(ctx.bot.position, from);
    assert.equal(ctx.bot.energy, energy);
    assert.deepEqual(ctx.plan.actions, []);
    assert.ok(ctx.world.farm.plots.every((plot) => !plot.tilled));
  }
});

test("公告栏首日可读、可逐项交付；旧空公告栏存档仍保持原状", async () => {
  const [board] = LANDMARKS;
  const readCtx = setup(MAP_LANDING.forest);
  const read = executeTool(readCtx, "visit", { place: board.id, action: "read" });
  assert.ok(read.ok);
  checkWalk(readCtx, MAP_LANDING.forest, board.position, "landmark", 5);
  assert.deepEqual(read.notices, readCtx.world.townLife.notices);
  assert.equal(readCtx.world.townLife.notices.length, 0);
  const legacy = fresh();
  const [a,b] = sampleNotices();
  legacy.townLife.notices = [
    {...a!, id:"restore_lighthouse_steps"},
    {...b!, id:"spring_plaza_tea"},
    {...a!, authorId:"bot_1", text:"修缮海滩灯塔阶梯"},
  ];
  assert.deepEqual(deserializeWorld(serializeWorld(legacy)).townLife.notices.map(n=>n.authorId), ["bot_1"]);
  const old = serializeWorld(fresh());
  delete old.world.townLife;
  assert.deepEqual(deserializeWorld(old).townLife.notices, []);
  old.world.townLife = { threads: [], notices: [], completedNotices: 0 };
  assert.deepEqual(deserializeWorld(old).townLife.notices, []);

  const source = fresh();
  const bot = source.bots.get("bot_1")!;
  source.townLife.notices = sampleNotices();
  const project = source.townLife.notices[1]!;
  bot.position = board.position;
  bot.bag = [
    { id: "wild_berry", name: "野浆果", kind: "forage", count: 5 },
    { id: "fish_crucian", name: "鲫鱼", kind: "fish", count: 2 },
  ];
  const args = { place: board.id, action: "contribute", notice_id: project.id };
  const world = new GameWorld(source, { agent: async (resident, w, plan) => {
    const ctx = { bot: resident, world: w, plan };
    assert.equal(executeTool(ctx, "visit", args).ok, false);
    assert.ok(executeTool(ctx, "visit", { ...args, item: "野浆果", count: 5 }).ok);
    assert.ok(executeTool(ctx, "visit", { ...args, item: "fish_crucian", count: 2 }).ok);
    return idle();
  } });
  await world.step();
  assert.deepEqual(project.requirements!.map((req) => req.have), [0, 0]);
  await world.step();
  assert.deepEqual(project.requirements!.map((req) => req.have), [4, 0]);
  assert.equal(project.completedAt, undefined);
  const reopened = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
  const contribution = reopened.queue.find((event) => event.type === "action_done" &&
    event.action.interaction?.kind === "board-contribute");
  assert.ok(contribution);
  // step 推进队列中的一个事件；NPC 到达可能先于待结算交付。
  while ((reopened.nextStepAt ?? Infinity) <= contribution.at) assert.ok(await reopened.step());
  assert.equal(reopened.time, contribution.at);
  const saved = reopened.townLife.notices[1]!;
  assert.equal(saved.completedAt, reopened.time);
  assert.deepEqual(saved.requirements!.map((req) => req.have), [4, 2]);
  assert.equal(reopened.townLife.completedNotices, 1);
  assert.deepEqual(reopened.bots.get(bot.id)!.bag.map(({ count }) => count), [1]);
});

test("思考首轮有真实预算和地标或资源；look 区分世界时间与已排期时刻", async () => {
  let turn = 0;
  let checkedLook = false;
  const world = new GameWorld(fresh(), { agent: makeAgentRunner({
    llm: async ({ messages }) => {
      if (++turn === 1) {
        assert.match(messages[0]!.content!, /缺少.*时再用 look/);
        assert.match(messages[1]!.content!, /本轮预算.*9 游戏分钟.*remainingMinutes/);
        assert.match(messages[1]!.content!, /当地地标.*出货箱/);
        return { content: null, toolCalls: [
          { id: "work", name: "till", arguments: farmArgs },
          { id: "look", name: "look", arguments: {} },
        ] };
      }
      const look = JSON.parse(messages.at(-1)!.content!);
      assert.equal(look.now.time, DAY_END - 9);
      assert.equal(look.time, DAY_END - 7);
      assert.equal(look.scheduledUntil, formatClock(DAY_END - 7));
      assert.equal(look.remainingMinutes, 7);
      assert.equal(look.time_cost_minutes, 0);
      checkedLook = true;
      return { content: "完成", toolCalls: [] };
    },
  }) });
  world.time = DAY_END - 9;
  world.farm.plots = [{ id: "nf_0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false }];
  world.bots.get("bot_1")!.position = { map: "farm", x: 20, y: 12 };
  await world.thinkFor("bot_1");
  assert.equal(turn, 2);
  assert.ok(checkedLook);

  const forest = setup(MAP_LANDING.forest);
  forest.world.usedResourceNodes.add("fern_glade");
  let forestContext: string | null = null;
  const inspect = makeAgentRunner({ llm: async ({ messages }) => {
    forestContext = messages[1]!.content;
    return { content: null, toolCalls: [] };
  } });
  await inspect(forest.bot, forest.world, forest.plan, {});
  assert.match(forestContext!, /可用资源.*浆果灌丛（野浆果）/);
  assert.doesNotMatch(forestContext!, /蕨叶空地/);
});

const caller = makeOpenAICaller({ baseURL: "https://gateway.invalid/v1/", apiKey: "test-key", model: "test-model" });
const messages = [{ role: "user" as const, content: "你好" }];

test("无工具请求省略两个字段；有工具请求保留格式、工具调用和用量", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://gateway.invalid/v1/chat/completions");
    const body = JSON.parse(String(init.body));
    if (!Object.hasOwn(body, "tools")) {
      assert.ok(!Object.hasOwn(body, "tool_choice"));
      return Response.json({ choices: [{ message: { content: "你好" } }] });
    }
    assert.deepEqual(body.tools, [TOOL_SCHEMAS[0]]);
    assert.equal(body.tool_choice, "auto");
    return Response.json({ choices: [{ message: { content: null,
      tool_calls: [{ id: "look", function: { name: "look", arguments: "{}" } }] } }],
    usage: { prompt_tokens: 10, completion_tokens: 4 } });
  });
  assert.equal((await caller({ messages, tools: [] })).content, "你好");
  assert.deepEqual(await caller({ messages, tools: [TOOL_SCHEMAS[0]] }), {
    content: null, toolCalls: [{ id: "look", name: "look", arguments: {} }],
    usage: { promptTokens: 10, completionTokens: 4 },
  });
  assert.equal(fetch.mock.callCount(), 2);
});

test("429、5xx、断网和空 choices 可重试；最多三次并保留诊断，永久错误不重试", async (t) => {
  const good = () => Response.json({ choices: [{ message: { content: "恢复" } }] });
  const replies = [
    () => new Response("rate limit", { status: 429 }),
    () => new Response("upstream down", { status: 503 }),
    good,
    () => { throw new TypeError("socket disconnected"); },
    () => Response.json({ choices: [] }),
    good,
    () => new Response("upstream down", { status: 502 }),
    () => { throw new TypeError("socket disconnected"); },
    () => Response.json({ choices: [], error: { message: "gateway detail" } }),
    () => new Response("unauthorized", { status: 401 }),
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => replies.shift()!());
  for (let i = 0; i < 2; i++) assert.equal((await caller({ messages, tools: [] })).content, "恢复");
  await assert.rejects(caller({ messages, tools: [] }), /test-model.*尝试 3 次.*HTTP 502.*upstream down.*socket disconnected.*空 choices.*gateway detail/);
  assert.equal(fetch.mock.callCount(), 9);
  await assert.rejects(caller({ messages, tools: [] }), /LLM HTTP 401: unauthorized/);
  assert.equal(fetch.mock.callCount(), 10);
});

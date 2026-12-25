import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLiveContext, buildMemoryPrefix, buildSystemPrompt } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { makeLLMCaller, type ChatMessage } from "../ai/llm.ts";
import { MAP_LANDING } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type AgentRunner } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS, interiorGuest } from "../data/interiors.ts";
import { buildLocalTextView } from "../render/text-map.ts";

const idle: AgentRunner = async () => ({ nextWakeIn: 180 });
function setup(agent = idle) {
  const raw = makeWorld({ botPersona: { name: "小满", background: "", speechStyle: "", traits: [], likes: [], dislikes: [] } });
  raw.queue = [];
  const world = new GameWorld(raw, { agent });
  const bot = world.bots.get("bot_1")!;
  return { world, bot, npcs: [...world.npcs.values()] };
}

test("室外 15×9、室内全景、只提示视野外的同图目标；同日缓存前缀逐字不变", () => {
  const { world, bot, npcs: [distant, local, indoors] } = setup();
  const frozen = () => Buffer.from(`${buildSystemPrompt(bot)}\n\n${buildMemoryPrefix(bot, world)}`);
  const prefix = frozen();
  bot.position = { map: "farm", x: 20, y: 14 };
  distant!.position = { map: "farm", x: 28, y: 6 };
  local!.position = { map: "farm", x: 21, y: 14 };
  const outdoor = buildLocalTextView(world, bot);
  const rows = outdoor.split("\n").slice(1, 10);
  assert.equal(rows.length, 9);
  assert.ok(rows.every((row) => row.length === 15));
  assert.equal(rows[4]!.slice(7, 9), "@N");
  const distantBlock = outdoor.split("【远处方位】")[1]!;
  assert.ok(distantBlock.includes(`东北方约 16 步：${distant!.name}`));
  assert.ok(!distantBlock.includes(local!.name) && !distantBlock.includes(indoors!.name));
  assert.ok(distantBlock.length < 300);
  assert.ok(buildLiveContext(bot, world).includes(outdoor));
  assert.deepEqual(frozen(), prefix);

  for (const room of [INTERIORS.house, INTERIORS.in_library]) {
    bot.position = interiorGuest(room);
    indoors!.position = { map: room.id, ...room.door, y: room.door.y - 2 };
    world.time += 15;
    const indoor = buildLocalTextView(world, bot);
    assert.match(indoor, /^【周身视野】/);
    const grid = indoor.split("\n").slice(1, 1 + room.height);
    assert.equal(grid.length, room.height);
    assert.ok(grid.every((row) => [...row].length === room.width));
    assert.match(grid.join(""), /★/);
    assert.match(grid.join(""), /人/);
    assert.match(grid.join(""), /门/);
    assert.match(indoor, /【远处方位】\n视野外暂无同图地标或居民/);
    assert.ok(buildLiveContext(bot, world).includes(indoor));
    assert.deepEqual(frozen(), prefix);
  }
});

test("只回文本时追加一次提示；执行补问后的工具；已经排期则直接结束", async () => {
  const { bot, world } = setup();
  bot.position = MAP_LANDING.farm;
  const requests: ChatMessage[][] = [];
  const runner = makeAgentRunner({ llm: async ({ messages }) => {
    requests.push(structuredClone(messages));
    if (requests.length === 2) return { content: null, toolCalls: [{ id: "g", name: "go", arguments: { place: "house" } }] };
    return { content: "先想想。", toolCalls: [] };
  } });
  const plan = new ActionPlan(world.time);
  const result = await runner(bot, world, plan, {});
  assert.equal(result.summary, "先想想。");
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[1]!.slice(0, 2), requests[0]);
  assert.deepEqual(requests[1]![2], { role: "assistant", content: "先想想。" });
  assert.match(requests[1]![3]!.content!, /请直接调用工具行动.*不要只回复想法/);
  assert.equal(requests[2]!.at(-1)!.role, "tool");
  assert.equal(plan.actions[0]?.type, "go");
  assert.equal(bot.position.map, "house");

  let calls = 0;
  const noTools = makeAgentRunner({ maxTurns: 1, llm: async () => {
    calls++;
    return { content: null, toolCalls: [] };
  } });
  await noTools(bot, world, new ActionPlan(world.time), {});
  assert.equal(calls, 2, "没有排期时只补问一次，即使已经到正常轮数上限");
});

test("NPC 到达触发即时唤醒；同一居民每日一次、全局间隔 45 分钟、工作中不打断", async () => {
  const interrupted: string[] = [];
  const { world, bot, npcs: [first, second, third] } = setup(async (_bot, _world, _plan, ctx) => {
    if (ctx.interrupted) interrupted.push(ctx.interrupted);
    return { nextWakeIn: 180 };
  });
  bot.position = MAP_LANDING.farm;
  for (const npc of [first!, second!, third!]) npc.position = { ...bot.position };
  const start = world.time;
  world.schedule({ at: start + 180, type: "wakeup", bot: bot.id });
  const arrive = async (npc: string, at: number) => {
    world.schedule({ at, type: "npc_arrive", npc });
    await world.step();
    assert.equal(world.time, at);
  };
  const wakeAt = () => world.queue.filter((event) => event.type === "wakeup").map((event) => event.at);
  await arrive(first!.id, start + 1);
  assert.deepEqual(wakeAt(), [start + 1]);
  const saved = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
  assert.deepEqual(saved.bots.get(bot.id)?.encounteredToday, [first!.id]);
  assert.ok(saved.queue.some((event) => event.type === "wakeup" && event.interrupted?.includes(first!.name)));
  await world.step();
  assert.match(interrupted[0]!, new RegExp(first!.name));
  await arrive(second!.id, start + 45);
  assert.deepEqual(wakeAt(), [start + 181]);
  await arrive(first!.id, start + 46);
  assert.deepEqual(wakeAt(), [start + 181]);
  await arrive(second!.id, start + 46);
  assert.deepEqual(wakeAt(), [start + 46]);
  await world.step();
  assert.match(interrupted[1]!, new RegExp(second!.name));

  const work = new ActionPlan(start + 90).push({ type: "water", minutes: 10 });
  world.schedule({ at: work.until, type: "action_done", bot: bot.id, action: work });
  await arrive(third!.id, start + 91);
  assert.equal(bot.currentAction?.type, "water");
  assert.deepEqual(wakeAt(), [start + 226]);
  assert.ok(!bot.encounteredToday?.includes(third!.id));
  await world.step();
  bot.inConversation = true;
  await arrive(third!.id, start + 101);
  bot.inConversation = false;
  bot.asleep = true;
  await arrive(third!.id, start + 102);
  assert.deepEqual(wakeAt(), [start + 226]);
  assert.equal(interrupted.length, 2);

  world.cancelWakeups(bot.id);
  world.schedule({ at: start + 1440, type: "daily_tick", day: 2 });
  await world.step();
  assert.deepEqual(bot.encounteredToday, []);
  await arrive(first!.id, start + 1440);
  while (world.nextStepAt === world.time && interrupted.length < 3) await world.step();
  assert.equal(interrupted.length, 3);
});

test("go 和 visit 按抵达时刻列出室内居民；单独走进房间时触发偶遇", async () => {
  let visited = false;
  let greeted = false;
  const { world, bot, npcs: [keeper] } = setup(async (bot, world, plan, ctx) => {
    if (ctx.interrupted?.includes(keeper!.name)) greeted = true;
    if (!visited) {
      visited = true;
      const result = executeTool({ world, bot, plan }, "go", { place: "麦金百货" });
      assert.ok(result.ok);
      assert.deepEqual(result.附近居民, [{ name: keeper!.name, role: keeper!.role, activity: keeper!.activity }]);
    }
    return { nextWakeIn: 180 };
  });
  const shop = INTERIORS.in_shop_general;
  const library = INTERIORS.in_library;
  for (const npc of world.npcs.values()) npc.position = MAP_LANDING.farm;
  bot.position = shop.outsideDoor;
  keeper!.position = interiorGuest(shop);
  await world.thinkFor(bot.id);
  assert.ok(!greeted, "排期不是抵达");
  await world.step();
  await world.step();
  assert.ok(greeted);
  for (const room of [shop, library]) {
    bot.position = room.outsideDoor;
    keeper!.position = interiorGuest(room);
    const result = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "visit", {
      place: room.name, action: room === shop ? "browse" : "read",
    });
    assert.ok(result.ok);
    assert.deepEqual(result.附近居民, [{ name: keeper!.name, role: keeper!.role, activity: keeper!.activity }]);
  }

  // 居民在本轮开始时还在城镇，只在预计抵达时进入店里。
  bot.position = MAP_LANDING.farm;
  keeper!.position = shop.outsideDoor;
  const start = world.time;
  keeper!.currentAction = {
    type: "go", startedAt: start, until: start + 2, energyCost: 0,
    path: [{ ...shop.outsideDoor, at: start }, { ...interiorGuest(shop), at: start + 2 }],
  };
  const result = executeTool({ world, bot, plan: new ActionPlan(start) }, "visit", { place: shop.name, action: "browse" });
  assert.deepEqual(result.附近居民, [{ name: keeper!.name, role: keeper!.role, activity: keeper!.activity }]);
});

const request = { messages: [{ role: "user", content: "Reply OK" }] satisfies ChatMessage[], tools: [] };
const llm = (reasoningEffort?: "auto") => makeLLMCaller({
  network:{proxy:"",stream:false,first:10,idle:10,total:30},
  baseURL: "http://127.0.0.1:1/v1", apiKey: "test-key", model: "town-test", reasoningEffort,
});
const okReply = () => Response.json({ choices: [{ message: { content: "OK" }, finish_reason: "stop" }] });

test("SDK 调用对 503 和网络故障各重试一次，再成功", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.max_tokens, 16384);
    assert.equal(body.reasoning_effort, "low");
    if (++calls === 1) return Response.json({ error: { message: "busy" } }, { status: 503 });
    if (calls === 2) throw new TypeError("fetch failed", { cause: new Error("connection reset") });
    return okReply();
  });
  assert.equal((await llm()(request)).content, "OK");
  assert.equal(calls, 3);
});

test("兼容网关拒绝 reasoning_effort 时只回退一次；auto 不发送该字段", async (t) => {
  const bodies: Record<string, unknown>[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    bodies.push(body);
    return "reasoning_effort" in body
      ? Response.json({ error: { message: "Unsupported parameter: reasoning_effort" } }, { status: 400 })
      : okReply();
  });
  assert.equal((await llm()(request)).content, "OK");
  assert.equal((await llm("auto")(request)).content, "OK");
  assert.deepEqual(bodies.map((body) => body.reasoning_effort), ["low", undefined, undefined]);
});

test("空 choices 和无文本无工具的响应也使用重试预算", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => {
    const count = mock.mock.callCount();
    if (count === 0) return Response.json({ choices: [] });
    if (count === 1) return Response.json({ choices: [{ message: { content: null }, finish_reason: "stop" }] });
    return okReply();
  });
  assert.equal((await llm("auto")(request)).content, "OK");
  assert.equal(mock.mock.callCount(), 3);
});

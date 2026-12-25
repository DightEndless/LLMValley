import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import { makeAgentRunner } from "../agent/loop.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import type { ChatMessage, LLMCaller, ToolCall } from "../ai/llm.ts";
import { loadConfig } from "../config.ts";
import { draftDiary } from "../core/diary.ts";
import { MAP_LANDING } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type AgentRunner } from "../core/world.ts";
import { cropById } from "../data/game-data.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS, interiorGuest } from "../data/interiors.ts";
import { getState, startServer } from "../server/web.ts";
import type { ToolResult } from "../types.ts";

const idle: AgentRunner = async () => ({});
const reply = (content: string) => ({ content, toolCalls: [] });
const call = (name: string, args: Record<string, unknown> = {}, id = name): ToolCall => ({ id, name, arguments: args });
const script = (...calls: ToolCall[]): LLMCaller => async () => ({ content: null, toolCalls: calls });
const persona = { name: "小满", background: "", speechStyle: "", traits: [], likes: [], dislikes: [] };

function setup(agent = idle) {
  const raw = makeWorld({ botPersona: persona });
  raw.queue = [];
  const world = new GameWorld(raw, { agent });
  const bot = world.bots.get("bot_1")!;
  return { world, bot, npc: world.npcs.get("npc_01")! };
}

async function through(world: GameWorld, at: number) {
  while (world.nextStepAt !== undefined && world.nextStepAt <= at) await world.step();
}

test("done 默认 5 分钟，上限 30；直接运行器仍按原合同 60 分钟", async () => {
  const done = TOOL_SCHEMAS.find((schema) => schema.function.name === "done")!;
  assert.equal(done.function.parameters.properties.next_wake_in?.default, 5);
  for (const [args, expected] of [[{}, 5], [{ next_wake_in: 1 }, 1], [{ next_wake_in: 30 }, 30], [{ next_wake_in: 90 }, 30], [{ next_wake_in: 120 }, 30]] as const) {
    const { world, bot } = setup(makeAgentRunner({ llm: script(call("done", args)) }));
    await world.thinkFor(bot.id);
    assert.equal(bot.nextWakeAt, world.time + expected);
  }
  const { world, bot } = setup();
  await world.thinkFor(bot.id);
  assert.equal(bot.nextWakeAt, world.time + 60);
});

test("同次唤醒逛麦金百货、交谈、送礼再买东西；按排期时钟记录对白", async () => {
  const args = { place: "麦金百货" };
  const results: Array<{ name: string; result: ToolResult }> = [];
  const agent = makeAgentRunner({
    llm: script(call("visit", { ...args, action: "browse" }, "browse"),
      call("talk", { to: ["金斯利"], text: "早安" }), call("give", { to: "金斯利", item: "面包" }),
      call("visit", { ...args, action: "buy", item: "防风草种子" }, "buy"), call("done")),
    onTurn: (turn) => results.push(...turn.results),
  });
  const { world, bot, npc } = setup(agent);
  bot.position = MAP_LANDING.farm;
  bot.bag = [{ id: "bread", name: "面包", count: 1, kind: "food" }];
  // 规划时掌柜还在门外；走进店后才在实际交谈范围内。
  const room = INTERIORS.in_shop_general;
  npc.position = room.outsideDoor;
  const shopSlot = npc.schedule.default.find((s) => s.zone === "counter")!;
  world.schedule({ type: "npc_schedule", at: world.time + 1, npc: npc.id, slot: shopSlot });
  await world.thinkFor(bot.id);
  assert.deepEqual(results.map(({ name, result }) => [name, result.ok]), [
    ["visit", true], ["talk", true], ["give", true], ["visit", true],
  ]);
  const talk = results[1]!.result;
  assert.equal(talk.time_cost_minutes, 0);
  assert.match(String(talk.line), /金斯利/);
  assert.equal(results[2]!.result.time_cost_minutes, 0);
  assert.ok(bot.bag.some((item) => item.id === "parsnip"));
  assert.ok(!bot.bag.some((item) => item.id === "bread"));
  assert.equal(world.recentDialogues.length, 0, "规划期不提前发布对白");
  assert.deepEqual(world.queue.flatMap((event) => event.type === "action_done" ? [event.action.type] : []),
    ["go", "shop", "talk", "talk", "shop"]);
  const arrival = world.queue.find(ev => ev.type === "action_done" && ev.action.type === "go")!;
  await through(world, arrival.at);
  assert.equal(world.recentDialogues.length, 1);
  assert.equal(world.recentDialogues[0]?.fromId, npc.id);
  const end = Number(results[3]!.result.planned_until);
  assert.equal(bot.nextWakeAt, end + 5);
  await through(world, end);
  assert.deepEqual(world.recentDialogues.map(({ at, map }) => [at, map]), [
    [arrival.at, room.id],
    [talk.planned_until, room.id], [talk.planned_until, room.id], [talk.planned_until, room.id], [talk.planned_until, room.id],
  ]);
  assert.match(bot.todayLog!.find((line) => line.includes("交谈"))!, /早安/);
});

test("go 后按预计位置交谈；NPC 已经离开时不记拜访，也不送出礼物", () => {
  const { world, bot, npc } = setup();
  const room = INTERIORS.in_shop_general;
  npc.position = { map: room.id, ...room.semanticSpots.counter![0]! };
  bot.position = room.outsideDoor;
  const ctx = { world, bot, plan: new ActionPlan(world.time) };
  assert.ok(executeTool(ctx, "go", { place: "麦金百货" }).ok);
  assert.ok(executeTool(ctx, "talk", { to: [npc.id] }).ok);
  const far = interiorGuest(INTERIORS.in_shop_tavern);
  npc.currentAction = {
    type: "go", energyCost: 0, startedAt: world.time, until: ctx.plan.cursor,
    path: [{ ...npc.position, at: world.time }, { ...far, at: ctx.plan.cursor }],
  };
  const bread = { id: "bread", name: "面包", kind: "food" as const, count: 1 };
  bot.bag = [bread];
  assert.match(String(executeTool(ctx, "talk", { to: [npc.id] }).error), /不在附近|不在你身边/);
  assert.match(String(executeTool(ctx, "give", { to: npc.id, item: bread.name }).error), /不在附近|不在你身边/);
  assert.equal(npc.memoryCounters[bot.id]!.visitCount, 1);
  assert.equal(bread.count, 1);
});

test("北边田连续播种三种种子只走一次，日常记录和日记不重复", async () => {
  const ids = ["parsnip", "potato", "cauliflower"];
  const walkLine = "走到北边田";
  const { world, bot } = setup(async (bot, world, plan) => {
    for (const id of ids) {
      const crop = cropById(id)!;
      assert.ok(executeTool({ world, bot, plan }, "plant", { area: "north_field", seed: crop.seedName, count: 1 }).ok);
    }
    assert.deepEqual(plan.actions.map(({ type }) => type), ["go", "plant", "plant", "plant"]);
    assert.deepEqual(plan.actions.slice(1).map(({ startedAt, until }) => until - startedAt), [1, 1, 1]);
    return {};
  });
  bot.position = MAP_LANDING.town;
  bot.bag = ids.map((id) => ({ id, name: cropById(id)!.seedName, count: 1, kind: "seed" }));
  world.farm.plots = [
    { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: false },
    { id: "nf_1", area: "north_field", x: 21, y: 12, tilled: true, wateredToday: false },
    { id: "nf_2", area: "north_field", x: 22, y: 12, tilled: true, wateredToday: false },
  ];
  const plots = world.farm.plots;
  await world.thinkFor(bot.id);
  await through(world, bot.nextWakeAt! - 1);
  assert.deepEqual(plots.map(({ crop }) => crop?.id), ids);
  assert.deepEqual(bot.todayLog!.filter((line) => line.includes(walkLine)).map((line) => line.slice(6)), [walkLine]);
  assert.equal(draftDiary(world, bot).events?.filter((line) => line.includes(walkLine)).length, 1);
});

test("AI 对白不带工具、排除锁定秘密、保留对话上下文并封顶三轮", async () => {
  const { world, bot } = setup();
  const npc = world.npcs.get("npc_04")!;
  assert.ok(npc.secrets.length);
  bot.position = npc.position;
  const requests: Array<Parameters<LLMCaller>[0]> = [];
  const llm: LLMCaller = async (request) => {
    requests.push(request);
    return reply("早呀，园子里的花开了。");
  };
  const talk = (text: string) => executeTool({ world, bot, plan: new ActionPlan(world.time) }, "talk",
    { to: [npc.id], text }, undefined, llm);
  assert.equal((await talk("第一句招呼")).line, "早呀，园子里的花开了。");
  assert.equal((await talk("第二句招呼")).turnNumber, 2);
  assert.equal((await talk("第三句招呼")).line, "早呀，园子里的花开了。");
  const closed = await talk("第四句招呼");
  assert.equal(closed.conversationClosed, true);
  assert.match(String(closed.line), /改天再聊/);
  assert.equal(requests.length, 3);
  assert.equal(npc.memoryCounters[bot.id]!.visitCount, 3);
  assert.equal(world.recentDialogues.length, 6);
  for (const [i, { messages, tools }] of requests.entries()) {
    assert.deepEqual(tools, []);
    assert.deepEqual(messages.map((message) => message.role), ["system", "user"]);
    assert.equal(messages[0]!.content, requests[0]!.messages[0]!.content);
    assert.match(messages[0]!.content!, /严禁越权承诺.*物品或金币.*打折.*免材料建造.*提前解锁温室.*更改规则/);
    assert.match(messages[0]!.content!, /必须自然告别/);
    assert.match(messages[1]!.content!, new RegExp(`stranger.*${i + 1}/3`));
    for (const { summary, lines } of npc.secrets) {
      for (const secret of [summary, ...lines]) assert.ok(!JSON.stringify(messages).includes(secret));
    }
  }
  assert.match(requests[2]!.messages[1]!.content!, /第一句招呼[\s\S]*第二句招呼/);
  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), { agent: idle });
  const restoredBot = restored.bots.get(bot.id)!;
  assert.equal(executeTool({ world: restored, bot: restoredBot, plan: new ActionPlan(restored.time) }, "talk",
    { to: [npc.id] }).conversationClosed, true);
  world.time += 60;
  assert.equal((await talk("一个小时后再聊")).turnNumber, 1);
  assert.equal(requests.length, 4);
});

test("禁用、空回复或模型抛错都走相同的 roster 台词", async () => {
  const run = async (npcDialogueLlm?: LLMCaller) => {
    const spoken: unknown[] = [];
    const agent = makeAgentRunner({
      llm: script(call("talk", { to: ["金斯利"], text: "早安" }), call("done")), npcDialogueLlm,
      onTurn: ({ results }) => spoken.push(...results.map(({ result }) => result.line)),
    });
    const { world, bot, npc } = setup(agent);
    bot.position = npc.position;
    const staticLine = npc.dialogue.special.find(({ condition }) => condition === "first_visit")!.line;
    await world.thinkFor(bot.id);
    assert.deepEqual(spoken, [staticLine]);
    assert.equal(world.recentDialogues.at(-1)?.text, staticLine);
  };
  await run();
  await run(async () => reply("   "));
  await run(async () => { throw new Error("offline"); });
});

function base(server: Server) {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

test("配置 API 不重启世界即可开关 NPC 模型，fake 始终不请求模型", async () => {
  const env = process.env.LLM_NPC_DIALOGUE;
  const requests: Array<{ tools?: unknown[]; messages: ChatMessage[]; max_tokens: number; reasoning_effort?: string }> = [];
  const model = createServer(async (req, res) => {
    req.setEncoding("utf8");
    let body = "";
    for await (const chunk of req) body += chunk;
    const request: (typeof requests)[number] = JSON.parse(body);
    requests.push(request);
    const toolCalls = request.tools?.length ? [
      call("talk", { to: ["金斯利"], text: "早安" }), call("done", { summary: "逛完了" }),
    ].map(({ id, name, arguments: args }) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } })) : [];
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      choices: [{ finish_reason: toolCalls.length ? "tool_calls" : "stop",
        message: toolCalls.length ? { content: null, tool_calls: toolCalls } : { content: "账刚算完，早啊。" } }],
    }));
  });
  model.listen(0, "127.0.0.1");
  await once(model, "listening");
  let server: Server | undefined;
  try {
    for (const truthy of ["1", "true"]) {
      process.env.LLM_NPC_DIALOGUE = truthy;
      assert.equal(loadConfig().llm.npcAiDialogue, true);
    }
    process.env.LLM_NPC_DIALOGUE = "0";
    const token = "npc-dialogue-test";
    server = await startServer({ port: 0, live: false, token });
    const url = base(server);
    const api = async (path: string, body?: object) => {
      const res = await fetch(url + path, { method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify({ ...body, persist: false }) : undefined });
      return { status: res.status, body: await res.json() };
    };
    await api("/api/pause", {});
    const { world, bot } = getState()!;
    const npc = world.npcs.get("npc_01")!;
    const endpoint = "/api/config/llm";
    assert.equal((await api(endpoint)).body.npcAiDialogue, false);
    assert.equal((await api(endpoint, { npcAiDialogue: "true" })).status, 400);
    assert.equal((await api(endpoint, { npcAiDialogue: true })).body.mode, "fake");
    await world.thinkFor(bot.id);
    assert.equal(requests.length, 0);
    assert.equal((await api(endpoint, {
      protocol: "openai-compatible", mode: "live", baseURL: base(model) + "/v1", apiKey: "local-only",
      model: "town-test", maxTokens: 8192, reasoningEffort: "high",
      network:{proxy:"",stream:false,first:10,idle:10,total:30},
    })).status, 200);
    bot.position = npc.position;
    bot.asleep = false;
    for (const enabled of [false, true, false]) {
      const update = await api(endpoint, { npcAiDialogue: enabled });
      assert.equal(update.status, 200);
      assert.equal(update.body.npcAiDialogue, enabled);
      assert.equal((await api(endpoint)).body.npcAiDialogue, enabled);
      assert.equal(getState()!.world, world);
      const before: number = requests.length;
      await world.thinkFor(bot.id);
      assert.equal(requests.length - before, enabled ? 2 : 1);
      const last = requests.at(-1)!;
      if (enabled) {
        assert.equal(last.tools, undefined);
        assert.equal(last.max_tokens, 384);
        assert.equal(last.reasoning_effort, "low");
        assert.equal(world.recentDialogues.at(-1)?.text, "账刚算完，早啊。");
      } else {
        assert.ok(last.tools?.length);
        assert.equal(last.max_tokens, 8192);
        assert.notEqual(world.recentDialogues.at(-1)?.text, "账刚算完，早啊。");
      }
    }
  } finally {
    if (env === undefined) delete process.env.LLM_NPC_DIALOGUE;
    else process.env.LLM_NPC_DIALOGUE = env;
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await new Promise<void>((resolve) => model.close(() => resolve()));
  }
});

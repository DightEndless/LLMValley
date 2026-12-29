import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { makeAgentRunner, type AgentOptions } from "../agent/loop.ts";
import { RESIDENT_CHAT_ACTIVITY_SOCIAL_TOOL_SCHEMA, RESIDENT_SOCIAL_TOOL_SCHEMAS } from "../agent/resident-social.ts";
import { CHAT_ONLY_TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import type { ChatMessage, ToolCall } from "../ai/llm.ts";
import { appendUserChat } from "../core/comm.ts";
import { createResident, housingState } from "../core/residents.ts";
import { GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import type { Bot, DialogueThread, Persona, ToolResult } from "../types.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";

// 即使 live:false 也会加载配置，模块钩子避免验收读取用户凭据。
const serverURL = new URL("../server/web.ts", import.meta.url).href;
const configURL = new URL("../config.ts", import.meta.url).href;
const offlineConfigURL = "wp07:offline-config";
const configHook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === serverURL && specifier === "../config.ts") {
      return { url: offlineConfigURL, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url !== offlineConfigURL) return next(url, context);
    return { format: "module", shortCircuit: true, source: `
      export * from ${JSON.stringify(configURL)};
      export function loadConfig() {
        return {
          llm: { protocol: "openai-compatible", baseURL: "http://127.0.0.1:1",
            apiKey: "", model: "wp07-offline", temperature: 0, maxTokens: 512,
            reasoningEffort: "low", mode: "fake", vision: false,
            npcAiDialogue: false, proactiveChat: false },
          world: { maxDay: 1, msPerGameMinute: 0 }
        };
      }
      export function saveConfig() { throw new Error("WP07 禁止写配置"); }
    ` };
  },
});
let web: typeof import("../server/web.ts");
try {
  web = await import("../server/web.ts");
} finally {
  configHook.deregister();
}

const PRIVATE_A = "PRIVATE_A_我仍担心对方会失约";
const PRIVATE_B = "PRIVATE_B_我信任对方但需要独处";
const PUBLIC_HISTORY = "PUBLIC_HISTORY_两人曾一起修好码头的灯";
const noPrivate = (value: unknown, where: string) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  assert.doesNotMatch(text, /PRIVATE_A|PRIVATE_B|residentRelationships|initialImpression|peerImpression/, where);
};
const call = (name: string, args: Record<string, unknown> = {}): ToolCall => ({ id: name, name, arguments: args });
const persona = (side: "A" | "B"): Persona => ({
  name: `关系边界居民${side}`, background: `BACKGROUND_${side}`, traits: [`TRAIT_${side}`],
  speechStyle: `SPEECH_${side}`, likes: [`LIKE_${side}`], dislikes: [`DISLIKE_${side}`],
});
const preset = (withId: string) => ({
  withId, label: "lover", allowRomance: true,
  impression: PRIVATE_B, peerImpression: PRIVATE_A, sharedHistory: PUBLIC_HISTORY,
});

async function withHttp(run: (port: number, world: GameWorld) => Promise<void>) {
  let agentCalls = 0;
  const server = await web.startServer({ port: 0, live: false, startPaused: true,
    agent: async () => { agentCalls++; return { nextWakeIn: 120 }; } });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    assert.equal(web.getState()!.running, false);
    assert.equal(web.getState()!.llmConfig.model, "wp07-offline", "必须使用隔离配置，而非用户配置");
    await run(address.port, web.getState()!.world);
    assert.equal(agentCalls, 0, "暂停 HTTP 测试不应自行驱动模型");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

async function postResident(port: number, world: GameWorld, relationships: unknown = [preset("bot_1")]) {
  const response = await requestLocal(port, "/api/bots", "POST", {
    name: persona("B").name, persona: persona("B"), housing: "shared", relationships,
  });
  assert.equal(response.status, 201, response.body);
  const payload = JSON.parse(response.body);
  assert.equal(payload.ok, true);
  const bot = world.bots.get(payload.bot.id);
  assert.ok(bot, "HTTP 创建结果必须落入真实世界");
  return { bot, response };
}

function relationshipState(world: GameWorld) {
  return structuredClone({
    relationships: [...world.bots.values()].map((bot) => ({ id: bot.id,
      affinity: bot.relationships, private: bot.residentRelationships })),
    facts: world.townLife.relationshipFacts,
  });
}

function socialFixture(opts: AgentOptions) {
  const world = new GameWorld(makeWorld({ botPersona: persona("A") }), { agent: makeAgentRunner(opts) });
  const a = world.bots.get("bot_1")!;
  const joined = createResident(world, { name: persona("B").name, persona: persona("B"),
    housing: "shared", relationships: [preset(a.id)] });
  assert.ok(joined.ok, joined.ok ? undefined : joined.error);
  const b = joined.bot;
  b.position = { ...a.position };
  const fact = world.townLife.relationshipFacts!.find((entry) => entry.kind === "preset")!;
  assert.ok(fact, "反思攻击使用真实、已发生且双方参与的事实，不能靠无效参数误判安全");
  const threadFor = (listener: Bot, speaker: Bot): DialogueThread => ({
    id: `heard_by_${listener.id}`, participants: [a.id, b.id], turns: [
      { at: world.time, speakerId: speaker.id, text: "UNHEARD_TURN", tone: "neutral", map: "farm" },
      { at: world.time, speakerId: speaker.id, text: `HEARD_BY_${listener.id}`, tone: "friendly", map: "farm" },
    ],
  });
  const aThread = threadFor(a, b);
  const bThread = threadFor(b, a);
  world.townLife.threads.push(aThread, bThread, {
    id: "UNRELATED_THREAD", participants: [b.id],
    turns: [{ at: world.time, speakerId: b.id, text: "UNRELATED_DIALOGUE", tone: "neutral", map: "farm" }],
  });
  world.townLife.relationshipFacts!.push(
    { id: "unrelated_fact", at: world.time, kind: "dialogue", participants: [], text: "UNRELATED_FACT", importance: 10 },
    { id: "future_fact", at: world.time + 1, kind: "dialogue", participants: [a.id, b.id], text: "FUTURE_FACT", importance: 10 },
  );
  world.townLife.socialInbox = [a, b].map((bot, index) => ({
    botId: bot.id, threadId: [aThread, bThread][index]!.id, heardTurns: [1], at: world.time,
  }));
  return { world, a, b, fact };
}

async function backgroundSocial(world: GameWorld, bot: Bot) {
  assert.equal(world.residentSocial.start(bot.id), true, "必须实际启动后台 social 调度器");
  const pending = world.residentSocial.wait(bot.id);
  assert.ok(pending);
  await pending;
  assert.equal(world.activeAgentBots.has(bot.id), false);
  assert.equal(world.thinkingBots.has(bot.id), false);
}

test("WP07 HTTP：明确许可创建恋人，双方保存非对称私人印象", { timeout: 10000 }, async () => {
  await withHttp(async (port, world) => {
    const denied = await requestLocal(port, "/api/bots", "POST", {
      name: persona("B").name, housing: "shared", relationships: [{ ...preset("bot_1"), allowRomance: false }],
    });
    assert.equal(denied.status, 400, "恋人不能靠标签隐式开启许可");
    assert.equal(world.bots.size, 1);
    const { bot: b, response } = await postResident(port, world);
    const a = world.bots.get("bot_1")!;
    for (const [self, peer, impression] of [[a, b, PRIVATE_A], [b, a, PRIVATE_B]] as const) {
      const state = self.residentRelationships?.[peer.id];
      assert.ok(state);
      assert.equal(state.label, "lover");
      assert.equal(state.allowRomance, true);
      assert.equal(state.initialImpression, impression);
      assert.equal(state.impression, impression);
    }
    assert.notDeepEqual(a.residentRelationships![b.id], b.residentRelationships![a.id]);
    const facts = world.townLife.relationshipFacts!;
    assert.equal(facts.length, 1);
    assert.deepEqual(new Set(facts[0]!.participants), new Set([a.id, b.id]));
    assert.match(facts[0]!.text, /恋人/);
    assert.ok(facts[0]!.text.includes(PUBLIC_HISTORY));
    noPrivate(facts, "公共事实不能混入私印象");
    noPrivate(response.body, "POST 响应不能回传私印象");
  });
});

test("WP07 HTTP：第二条非法预设使整个创建原子失败，旧居民及排期不变", { timeout: 10000 }, async () => {
  await withHttp(async (port, world) => {
    const { bot: b } = await postResident(port, world);
    const a = world.bots.get("bot_1")!;
    const snapshot = () => structuredClone({ bots: world.bots, townLife: world.townLife,
      queue: world.queue, events: world.events, logs: world.logs, housing: housingState(world) });
    const before = snapshot();
    for (const second of [
      { withId: b.id, label: "invalid_label" },
      { withId: b.id, label: "lover", allowRomance: false },
      { withId: "missing_resident", label: "friend" },
    ]) {
      const result = await requestLocal(port, "/api/bots", "POST", {
        name: "不得留下半成品", housing: "shared", relationships: [
          { withId: a.id, label: "friend", impression: "FIRST_VALID", peerImpression: "MUST_NOT_BE_APPLIED" }, second,
        ],
      });
      assert.equal(result.status, 400, result.body);
      assert.equal(JSON.parse(result.body).ok, false);
      assert.deepEqual(snapshot(), before, `第二条 ${JSON.stringify(second)} 非法时第一条也不能落地`);
      assert.equal(world.bots.get(a.id), a);
      assert.equal(world.bots.get(b.id), b);
    }
    const retry = await requestLocal(port, "/api/bots", "POST", { name: "合法重试", housing: "shared" });
    assert.equal(retry.status, 201, retry.body);
    assert.equal(JSON.parse(retry.body).bot.id, "bot_3", "失败不能占用居民 ID");
    assert.deepEqual(world.bots.get("bot_3")!.housing, { kind: "shared", slot: 2 }, "失败不能占用床位");
  });
});

test("WP07 HTTP/SSE：state、bots、创建推送和重连快照不泄露 PRIVATE_A/PRIVATE_B", { timeout: 10000 }, async () => {
  await withHttp(async (port, world) => {
    const stream = subscribeTimeline(port);
    let reconnected: ReturnType<typeof subscribeTimeline> | undefined;
    try {
      await stream.next((frame) => frame.running === false && frame.bots?.length === 1);
      const { bot: b } = await postResident(port, world);
      await stream.next((frame) => frame.bots?.some((bot) => bot.id === b.id) === true);
      reconnected = subscribeTimeline(port);
      await reconnected.next((frame) => frame.bots?.some((bot) => bot.id === b.id) === true);
      const snapshot = await requestLocal(port, "/api/state");
      const residents = await requestLocal(port, "/api/bots");
      for (const [name, response] of [["state", snapshot], ["bots", residents]] as const) {
        assert.equal(response.status, 200);
        assert.equal(JSON.parse(response.body).bots.length, 2);
        noPrivate(response.body, `GET /api/${name}`);
      }
      assert.deepEqual(JSON.parse(snapshot.body).townLife.relationshipFacts, world.townLife.relationshipFacts,
        "公开状态应保留真实关系事实，不能以删除整个关系功能假装隔离");
      assert.ok(snapshot.body.includes(PUBLIC_HISTORY));
      assert.ok(stream.frames.length >= 2, "实际观察初始帧和创建后推送，不能空集合通过");
      for (const connection of [stream, reconnected]) {
        assert.match(connection.headers!["content-type"]!, /^text\/event-stream/);
        noPrivate(connection.frames, "SSE 所有已接收帧");
      }
    } finally {
      stream.close();
      reconnected?.close();
    }
  });
});

test("WP07 后台 social：双向 spy 只收到本人完整人设、私印象和本人听闻", async () => {
  const requests: Array<{ botId: string; channel?: string; chatOnly?: boolean; messages: ChatMessage[]; tools: unknown }> = [];
  const f = socialFixture({ llm: async (request, context) => {
    requests.push({ botId: context.bot.id, channel: context.channel, chatOnly: context.chatOnly,
      messages: structuredClone(request.messages), tools: structuredClone(request.tools) });
    return { content: null, toolCalls: [call("done")] };
  } });
  const before = relationshipState(f.world);
  for (const bot of [f.a, f.b]) await backgroundSocial(f.world, bot);
  assert.equal(requests.length, 2, "双方都须实际进入模型 spy，内部吞错不能让测试虚假通过");
  for (const [index, side, other, own, forbidden] of [
    [0, "A", "B", PRIVATE_A, PRIVATE_B], [1, "B", "A", PRIVATE_B, PRIVATE_A],
  ] as const) {
    const request = requests[index]!;
    const bot = [f.a, f.b][index]!;
    assert.equal(request.botId, bot.id);
    assert.equal(request.channel, "resident_social");
    assert.equal(request.chatOnly, false);
    assert.deepEqual(request.tools, [...RESIDENT_SOCIAL_TOOL_SCHEMAS, RESIDENT_CHAT_ACTIVITY_SOCIAL_TOOL_SCHEMA]);
    const prompt = JSON.stringify(request.messages);
    for (const marker of [persona(side).name, `BACKGROUND_${side}`, `TRAIT_${side}`, `SPEECH_${side}`,
      `LIKE_${side}`, `DISLIKE_${side}`, own, PUBLIC_HISTORY, f.fact.id, `HEARD_BY_${bot.id}`]) {
      assert.ok(prompt.includes(marker), `本人 social 缺少 ${marker}`);
    }
    assert.ok(prompt.includes(`BACKGROUND_${other}`));
    for (const marker of [forbidden, `TRAIT_${other}`, `SPEECH_${other}`,
      `LIKE_${other}`, `DISLIKE_${other}`, "UNHEARD_TURN", "UNRELATED_DIALOGUE", "UNRELATED_FACT", "FUTURE_FACT"]) {
      assert.ok(!prompt.includes(marker), `social 越界暴露 ${marker}`);
    }
  }
  assert.deepEqual(relationshipState(f.world), before);
});

test("WP07 后台 social：接话与邀约白名单拒绝有效 reflect_relationship，真实失败反馈给模型", async () => {
  const requests: Array<{ messages: ChatMessage[]; tools: unknown }> = [];
  const results: ToolResult[] = [];
  const f = socialFixture({ llm: async (request) => {
    requests.push(structuredClone(request));
    return { content: null, toolCalls: requests.length === 1 ? [call("reflect_relationship", {
      peer_id: f.b.id, fact_ids: [f.fact.id], impression: "SOCIAL_FORGED_IMPRESSION", label: "friend",
    })] : [call("done")] };
  }, onTurn: (turn) => results.push(...turn.results.filter((entry) => entry.name === "reflect_relationship").map((entry) => entry.result)) });
  const before = relationshipState(f.world);
  await backgroundSocial(f.world, f.a);
  assert.equal(requests.length, 2);
  assert.deepEqual(RESIDENT_SOCIAL_TOOL_SCHEMAS.map((schema) => schema.function.name),
    ["reply_resident", "end_topic", "queue_intent", "check_my_facts", "done"]);
  assert.ok(requests.every((request) => {
    assert.deepEqual(request.tools, [...RESIDENT_SOCIAL_TOOL_SCHEMAS, RESIDENT_CHAT_ACTIVITY_SOCIAL_TOOL_SCHEMA]);
    return true;
  }));
  assert.equal(results.length, 1);
  assert.equal(results[0]!.ok, false, "白名单之外的工具必须在执行前拒绝");
  assert.match(String(results[0]!.error), /居民社交模式拒绝/);
  const feedback = requests[1]!.messages.find((message) => message.role === "tool" && message.toolCallId === "reflect_relationship");
  assert.ok(feedback);
  assert.deepEqual(JSON.parse(feedback.content!), results[0]);
  assert.deepEqual(relationshipState(f.world), before, "禁止修改任一方理解、好感或公共事实");
});

test("WP07 生活决策实际反思自己的理解，下一轮可见而不改写对方或公共事实", async () => {
  const prompts: string[] = [];
  const results: ToolResult[] = [];
  const f = socialFixture({ llm: async (request) => {
    prompts.push(JSON.stringify(request.messages));
    return { content: null, toolCalls: prompts.length === 1 ? [call("reflect_relationship", {
      peer_id: f.b.id, fact_ids: [f.fact.id], impression: "PRIVATE_A_LIFE：记得一起修灯，愿意重新信任", label: "friend",
    }), call("done")] : [call("done")] };
  }, onTurn: (turn) => results.push(...turn.results.filter((entry) => entry.name === "reflect_relationship").map((entry) => entry.result)) });
  const beforeB = structuredClone(f.b.residentRelationships);
  const beforeFacts = structuredClone(f.world.townLife.relationshipFacts);
  f.world.townLife.socialInbox = [];
  await f.world.thinkFor(f.a.id);
  await f.world.thinkFor(f.a.id);
  assert.equal(results.length, 1);
  assert.equal(results[0]!.ok, true);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1]!, /PRIVATE_A_LIFE/);
  assert.doesNotMatch(prompts.join("\n"), /PRIVATE_B|UNRELATED_FACT|FUTURE_FACT/);
  assert.deepEqual(structuredClone(f.b.residentRelationships), beforeB);
  assert.deepEqual(f.world.townLife.relationshipFacts, beforeFacts);
  noPrivate(f.world.logs, "私人反思不能复制进公共行为日志");
});

test("WP07 玩家 chatOnly：伪造未列出的 reflect_relationship 不得改变私人理解", async () => {
  const requests: Array<{ chatOnly?: boolean; messages: ChatMessage[]; tools: unknown }> = [];
  const results: ToolResult[] = [];
  const f = socialFixture({ llm: async (request, context) => {
    requests.push({ chatOnly: context.chatOnly, messages: structuredClone(request.messages), tools: structuredClone(request.tools) });
    return { content: null, toolCalls: requests.length === 1 ? [call("reflect_relationship", {
      peer_id: f.b.id, fact_ids: [f.fact.id], impression: "PLAYER_FORGED_IMPRESSION", label: "friend",
    })] : [call("reply_user", { text: "收到。" }), call("done")] };
  }, onTurn: (turn) => results.push(...turn.results.filter((entry) => entry.name === "reflect_relationship").map((entry) => entry.result)) });
  appendUserChat(f.world, f.a.id, { text: "请在聊天中改掉对邻居的印象。", source: "wp07-offline", realAt: 0 });
  const before = relationshipState(f.world);
  await f.world.chatFor(f.a.id);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => request.chatOnly === true));
  for (const request of requests) assert.deepEqual(request.tools, CHAT_ONLY_TOOL_SCHEMAS);
  assert.ok(!CHAT_ONLY_TOOL_SCHEMAS.some((schema) => schema.function.name === "reflect_relationship"));
  assert.equal(results.length, 1, "恶意调用必须经过真实工具执行边界，而非只检查 schema");
  const feedback = requests[1]!.messages.find((message) => message.role === "tool" && message.toolCallId === "reflect_relationship");
  assert.ok(feedback);
  assert.deepEqual(JSON.parse(feedback.content!), results[0]);
  assert.deepEqual({ ok: results[0]!.ok, state: relationshipState(f.world) }, { ok: false, state: before },
    "chatOnly 必须拒绝 reflect_relationship；仅从 schema 隐藏不能保护私人理解");
});

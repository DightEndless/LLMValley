import { sampleNotices } from "./sample-notices.ts";
import assert from "node:assert/strict";
import { request, type IncomingHttpHeaders, type Server } from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { buildLiveContext } from "../agent/context.ts";
import { makeAgentRunner, type AgentCaller } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { extractLLMUsage, type LLMUsage } from "../ai/llm.ts";
import { appendBotReply, appendUserChat } from "../core/comm.ts";
import { gridPosition } from "../core/navigation.ts";
import { npcPose, projectNpc } from "../core/npcs.ts";
import { archiveSaveToTrash, deserializeWorld, saveExists, serializeWorld } from "../core/save.ts";
import { ActionPlan, DAY_END, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS } from "../data/interiors.ts";
import { resourceItem } from "../data/items.ts";
import { DAY_START, type BotTraceEntry, type UsageTotals, type UserChatMessage } from "../types.ts";
import { requestLocal } from "./http.ts";
import { startServer } from "../server/web.ts";

const persona = {
  name: "小测",
  background: "海湾镇新来的测试居民",
  traits: ["直接", "好沟通"],
  speechStyle: "短句",
  likes: ["钓鱼"],
  dislikes: ["卡顿"],
};

function makeBaseWorld(agent: WorldOptions["agent"], onUserChat?: WorldOptions["onUserChat"]) {
  return new GameWorld(makeWorld({ botPersona: persona }), {
    agent,
    weatherRoller: () => ({ type: "sunny", temp: 18 }),
    ...(onUserChat ? { onUserChat } : {}),
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
}

function subscribeSseEvents(port: number, path: string) {
  const events: Array<{ event: string; id?: string; data: unknown }> = [];
  const rawChunks: string[] = [];
  const req = request({ host: "127.0.0.1", port, path });
  let headers: IncomingHttpHeaders | undefined;
  let failed: unknown;
  req.on("error", (err) => {
    failed = err;
  });
  req.on("response", (res) => {
    if (res.statusCode !== 200 || !/^text\/event-stream/.test(res.headers["content-type"] ?? "")) {
      failed = new Error(`无效 SSE 响应：HTTP ${res.statusCode}`);
      res.destroy();
      return;
    }
    headers = res.headers;
    res.setEncoding("utf8");
    let buffer = "";
    res.on("data", (chunk: string) => {
      rawChunks.push(chunk);
      buffer += chunk;
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 2);
        if (!block || block.startsWith(":")) continue;
        let eventName = "message";
        let id: string | undefined;
        const dataLines: string[] = [];
        for (const line of block.split(/\r?\n/u)) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          else if (line.startsWith("id:")) id = line.slice(3).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length > 0) {
          events.push({ event: eventName, ...(id ? { id } : {}), data: JSON.parse(dataLines.join("\n")) });
        }
      }
    });
  });
  req.end();
  return {
    events,
    rawChunks,
    get headers() {
      return headers;
    },
    close: () => req.destroy(),
    async waitFor(predicate: (item: { event: string; id?: string; data: unknown }) => boolean) {
      for (let i = 0; i < 200; i++) {
        if (failed) throw failed;
        const found = events.find(predicate);
        if (found) return found;
        await delay(20);
      }
      assert.fail(`等待 SSE 事件超时，已收到：${JSON.stringify(events)}`);
    },
  };
}

test("决策心声仅供玩家查看，读档保留，不算来信或回复", async () => {
  const { restoreUserChats, recentUserChatHistory, unreadUserMessages } = await import("../core/comm.ts");
  const chats: UserChatMessage[] = [];
  const world = makeBaseWorld(makeAgentRunner({ llm: async () => ({
    content: "不展示的内容", toolCalls: [{ id: "a", name: "done", arguments: { aside: "雨停了。" } }],
  }) }), msg => chats.push(msg));
  await world.step();
  assert.deepEqual(chats.map(m => [m.role,m.text]), [["aside","雨停了。"]]);
  assert.deepEqual(restoreUserChats(world.userChats), chats);
  assert.deepEqual(recentUserChatHistory(world, "bot_1"), []);
  assert.deepEqual(unreadUserMessages(world, "bot_1"), []);
});

test("进行中动作不中断：走路+钓鱼队列排期期间插队聊天立刻回复且原动作完整完成", async (t) => {
  const chats: UserChatMessage[] = [];
  let world!: GameWorld;
  const caller: AgentCaller = async (req, ctx) => {
    const userText = req.messages.filter((m) => m.role === "user").map((m) => m.content ?? "").join("\n");
    if (ctx.chatOnly && userText.includes("【用户刚刚插队发来消息】")) {
      return {
        content: "边走边回复一下，不影响去湖边。",
        toolCalls: [
          { id: "c1", name: "reply_user", arguments: { text: "我正在去湖边钓鱼呢，马上到！" } },
          { id: "c2", name: "done", arguments: { summary: "边赶路边回复用户" } },
        ],
      };
    }
    return {
      content: "先去湖边钓鱼",
      toolCalls: [
        { id: "a1", name: "go", arguments: { place: "lake_pier" } },
        { id: "a2", name: "fish", arguments: { spot: "lake_pier", depth: "shallow", technique: "steady" } },
        { id: "a3", name: "done", arguments: { summary: "出发去湖区码头钓鱼" } },
      ],
    };
  };

  world = makeBaseWorld(makeAgentRunner({ llm: caller }), (msg) => chats.push(msg));
  // 1) 首轮 06:00 唤醒：排入去湖区走路 + 钓鱼动作
  assert.ok(await world.step());
  assert.ok(world.hasPendingActions("bot_1"));
  const queuedActions = world.queue.filter((ev) => ev.type === "action_done");
  assert.equal(queuedActions.length, 2);
  const fishUntil = queuedActions[1]!.at;

  // 2) 在走路中途（动作尚未完成）插队发消息
  const chatAt = world.time + 10;
  while ((world.nextStepAt ?? Infinity) <= chatAt) assert.ok(await world.step());
  world.time = chatAt;
  assert.ok(world.time < queuedActions[0]!.at);
  world.deliverUserMessage("bot_1", { text: "在忙吗？钓鱼顺不顺利？", sender: "玩家", source: "web" });

  // 队列头应为同刻 user_chat_wake，而非取消原有 action_done
  assert.equal(world.queue.at(0)?.type, "user_chat_wake");
  assert.equal(world.queue.filter((ev) => ev.type === "action_done").length, 2);

  // 3) 执行 user_chat_wake：chatOnly 即时回复，游戏时钟与原动作不被中断
  const timeBeforeChat = world.time;
  assert.ok(await world.step());
  assert.equal(world.time, timeBeforeChat);
  assert.equal(chats.length, 2);
  assert.equal(chats[0]!.role, "user");
  assert.equal(chats[1]!.role, "bot");
  assert.equal(chats[1]!.text, "我正在去湖边钓鱼呢，马上到！");
  assert.equal(world.queue.filter((ev) => ev.type === "action_done" && !ev.action.interrupted).length, 2);

  // 4) 继续推进直到钓鱼完成，确认鱼获正常结算
  const rng = t.mock.method(Math, "random", () => 0);
  try {
    while (world.time < fishUntil) {
      assert.ok(await world.step());
    }
    while (world.queue[0] && world.queue[0].at === fishUntil && world.queue[0].type === "action_done") {
      assert.ok(await world.step());
    }
  } finally {
    rng.mock.restore();
  }
  const bot = world.bots.get("bot_1")!;
  assert.equal(bot.position.map, "lake");
  assert.ok(bot.bag.some((item) => item.kind === "fish"), "钓鱼动作应未被中断并正常入包");
});

test("运行中循环内插队：支持两轮工具间注入与拦截 done 立即回复", async () => {
  // 子场景 A：Turn 1 调 look 期间用户发消息，Turn 2 应看到严格配对的 toolCallId 与插队消息
  {
    const seenMessages: Array<Array<{ role: string; content: string | null; toolCallId?: string }>> = [];
    let world!: GameWorld;
    let turn = 0;
    const caller: AgentCaller = async (req) => {
      turn += 1;
      seenMessages.push(req.messages.map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.toolCallId ? { toolCallId: m.toolCallId } : {}),
      })));
      if (turn === 1) {
        world.deliverUserMessage("bot_1", { text: "顺便看看还有多少体力", sender: "玩家", source: "web" });
        return { content: "先看一眼周围", toolCalls: [{ id: "t1", name: "look", arguments: {} }] };
      }
      return {
        content: "收到了消息，回复一下",
        toolCalls: [
          { id: "t2", name: "reply_user", arguments: { text: "体力满着呢，正准备干活！" } },
          { id: "t3", name: "done", arguments: { summary: "查看状态并回复用户" } },
        ],
      };
    };

    world = makeBaseWorld(makeAgentRunner({ llm: caller }));
    assert.ok(await world.step());
    assert.equal(turn, 2);
    const turn2Tail = seenMessages[1]!.slice(-3);
    assert.equal(turn2Tail[0]!.role, "assistant");
    assert.equal(turn2Tail[1]!.role, "tool");
    assert.equal(turn2Tail[1]!.toolCallId, "t1");
    assert.equal(turn2Tail[2]!.role, "user");
    assert.match(turn2Tail[2]!.content ?? "", /【用户刚刚插队发来消息】/);
    assert.match(turn2Tail[2]!.content ?? "", /顺便看看还有多少体力/);
    assert.equal(world.userChats.at(-1)?.role, "bot");
    assert.equal(world.userChats.at(-1)?.text, "体力满着呢，正准备干活！");
  }

  // 子场景 B：Bot 正要调用 done 结束本轮，用户恰巧插队 -> 拦截 done，配对 tool 错误并迫使进入下一轮回复
  {
    const seenMessages: Array<Array<{ role: string; content: string | null; toolCallId?: string }>> = [];
    let world!: GameWorld;
    let turn = 0;
    const caller: AgentCaller = async (req) => {
      turn += 1;
      seenMessages.push(req.messages.map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.toolCallId ? { toolCallId: m.toolCallId } : {}),
      })));
      if (turn === 1) {
        world.deliverUserMessage("bot_1", { text: "先别睡，回答我一句！", sender: "玩家", source: "web" });
        return { content: "准备结束了", toolCalls: [{ id: "d1", name: "done", arguments: { summary: "原本打算收尾" } }] };
      }
      return {
        content: null,
        toolCalls: [
          { id: "r1", name: "reply_user", arguments: { text: "收到啦，没结束呢！" } },
          { id: "d2", name: "done", arguments: { summary: "补回复后结束" } },
        ],
      };
    };

    world = makeBaseWorld(makeAgentRunner({ llm: caller }));
    assert.ok(await world.step());
    assert.equal(turn, 2);
    const turn2Tail = seenMessages[1]!.slice(-3);
    assert.equal(turn2Tail[0]!.role, "assistant");
    assert.equal(turn2Tail[1]!.role, "tool");
    assert.equal(turn2Tail[1]!.toolCallId, "d1");
    assert.match(turn2Tail[1]!.content ?? "", /结束前收到用户新消息/);
    assert.equal(turn2Tail[2]!.role, "user");
    assert.match(turn2Tail[2]!.content ?? "", /先别睡，回答我一句/);
    assert.equal(world.userChats.at(-1)?.text, "收到啦，没结束呢！");
  }
});

test("空闲清醒立即 full wakeup；夜间入睡仅 chatOnly 回复且保持熟睡状态", async () => {
  // 1) 白天空闲无动作 -> deliverUserMessage 立即安排同刻 full wakeup
  const world = makeBaseWorld(makeAgentRunner({ llm: makeFarmerLLM({ townSocial: true }) }));
  world.cancelWakeups("bot_1");
  world.schedule({ at: world.time + 120, type: "wakeup", bot: "bot_1" });

  world.deliverUserMessage("bot_1", { text: "今天早点忙完", sender: "玩家", source: "web" });
  assert.equal(world.queue[0]?.type, "wakeup");
  assert.equal(world.queue[0]?.at, world.time);
  assert.ok(await world.step());
  assert.ok(world.userChats.some((m) => m.role === "bot"), "空闲唤醒应通过 reply_user 给出正式回复");

  // 2) 夜间入睡状态 -> 只排入 user_chat_wake (chatOnly)，不惊醒居民也不改动 sleep 状态
  const nightWorld = makeBaseWorld(makeAgentRunner({ llm: makeFarmerLLM({ townSocial: true }) }));
  const nightBot = nightWorld.bots.get("bot_1")!;
  nightWorld.cancelWakeups("bot_1");
  nightWorld.time = DAY_START + DAY_END + 30;
  nightWorld.queue = nightWorld.queue.filter((ev) => ev.at >= nightWorld.time);
  nightBot.asleep = true;

  nightWorld.deliverUserMessage("bot_1", { text: "晚安，好好休息", sender: "玩家", source: "web" });
  assert.equal(nightWorld.queue[0]?.type, "user_chat_wake");
  assert.equal(nightWorld.queue[0]?.at, nightWorld.time);
  assert.ok(await nightWorld.step());
  assert.equal(nightBot.asleep, true, "chatOnly 回复后居民应保持入睡状态");
  assert.equal(nightBot.currentAction, undefined);
  assert.ok(nightWorld.userChats.some((m) => m.role === "bot"), "入睡状态下仍能即时回复聊天");
});

test("严格通道隔离与用量统计：碎碎念/工具 I/O/usage 只进 trace，绝不污染 user_chat", async () => {
  const userChannel: UserChatMessage[] = [];
  const traces: Array<Omit<BotTraceEntry, "seq">> = [];
  const usageCalls: LLMUsage[] = [];
  let turn = 0;

  const caller: AgentCaller = async () => {
    turn += 1;
    if (turn === 1) {
      return {
        content: "内心碎碎念：先偷瞄一眼地里的作物状态",
        toolCalls: [{ id: "l1", name: "look", arguments: {} }],
        usage: { promptTokens: 10000, completionTokens: 120, cachedPromptTokens: 6400 },
      };
    }
    return {
      content: "悄悄自言自语：一切正常",
      toolCalls: [
        { id: "r1", name: "reply_user", arguments: { text: "今天风很舒服，我刚看了看农田。" } },
        { id: "d1", name: "done", arguments: { summary: "内部总结：巡视了农田并简短回复玩家" } },
      ],
      usage: { promptTokens: 10400, completionTokens: 80, cachedPromptTokens: 10112, reasoningTokens: 20 },
    };
  };

  const world = makeBaseWorld(
    makeAgentRunner({
      llm: caller,
      onTrace: (entry) => traces.push(entry),
      onUsage: ({ usage }) => usageCalls.push(usage),
    }),
    (msg) => userChannel.push(msg),
  );
  world.cancelWakeups("bot_1");
  world.deliverUserMessage("bot_1", { text: "早上好呀", sender: "玩家", source: "web" });
  assert.ok(await world.step());

  assert.equal(userChannel.length, 2);
  assert.deepEqual(
    userChannel.map((m) => [m.role, m.text]),
    [
      ["user", "早上好呀"],
      ["bot", "今天风很舒服，我刚看了看农田。"],
    ],
  );
  for (const msg of userChannel) {
    assert.ok(!msg.text.includes("内心碎碎念"));
    assert.ok(!msg.text.includes("悄悄自言自语"));
    assert.ok(!msg.text.includes("内部总结"));
  }

  assert.ok(traces.some((t) => t.kind === "wakeup"));
  assert.ok(traces.some((t) => t.kind === "thought" && t.detail?.includes("内心碎碎念")));
  assert.ok(traces.some((t) => t.kind === "tool_call" && t.title.includes("look")));
  assert.ok(traces.some((t) => t.kind === "tool_result" && t.title.includes("look")));
  const summaryEntry = traces.find((t) => t.kind === "summary" && t.detail?.includes("内部总结"));
  assert.ok(summaryEntry);
  assert.equal(usageCalls.length, 2);
  assert.deepEqual(summaryEntry.usage, {
    promptTokens: 20400,
    completionTokens: 200,
    cachedPromptTokens: 16512,
    reasoningTokens: 20,
  });
});

test("extractLLMUsage 兼容 OpenAI / DeepSeek / Anthropic 缓存命中字段", () => {
  assert.deepEqual(
    extractLLMUsage({
      inputTokens: 12531,
      outputTokens: 155,
      inputTokenDetails: { cacheReadTokens: 11776, cacheWriteTokens: 0 },
      outputTokenDetails: { reasoningTokens: 40 },
    }),
    {
      promptTokens: 12531,
      completionTokens: 155,
      cachedPromptTokens: 11776,
      reasoningTokens: 40,
    },
  );

  assert.deepEqual(
    extractLLMUsage({
      inputTokens: 12,
      outputTokens: 3,
      inputTokenDetails: { cacheReadTokens: 0 },
      outputTokenDetails: { reasoningTokens: 0 },
    }),
    {
      promptTokens: 12,
      completionTokens: 3,
    },
  );

  assert.deepEqual(
    extractLLMUsage(
      {
        inputTokens: 10200,
        outputTokens: 90,
        inputTokenDetails: { cacheReadTokens: 0 },
        raw: { prompt_cache_hit_tokens: 8192 },
      },
    ),
    {
      promptTokens: 10200,
      completionTokens: 90,
      cachedPromptTokens: 8192,
    },
  );

  assert.deepEqual(
    extractLLMUsage(
      undefined,
      { usage: { input_tokens: 5000, output_tokens: 60, cache_read_input_tokens: 4096, cache_creation_input_tokens: 904 } },
    ),
    {
      promptTokens: 5000,
      completionTokens: 60,
      cachedPromptTokens: 4096,
      cacheWriteTokens: 904,
    },
  );

  assert.equal(extractLLMUsage(undefined, {}), undefined);
});

test("存档序列化与旧档兼容：userChats 完整往返且旧档缺省不报错", () => {
  const world = makeBaseWorld(async () => ({ nextWakeIn: 120 }));
  const bot = world.bots.get("bot_1")!;
  const u1 = appendUserChat(world, bot.id, { text: "第一句测试消息", sender: "测试员", source: "web" });
  u1.delivered = true;
  const b1 = appendBotReply(world, bot, "收到，一切顺利", { source: "web" });

  const saved = serializeWorld(world, 123456);
  const restored = deserializeWorld(saved);
  assert.equal(restored.userChats?.length, 2);
  assert.deepEqual(restored.userChats, [u1, b1]);

  const u2 = appendUserChat(restored, bot.id, { text: "读档后第二句", sender: "外部平台", source: "qq" });
  assert.equal(u2.seq, 3);

  const legacySaved = serializeWorld(world, 123456);
  delete legacySaved.world.userChats;
  const legacyRestored = deserializeWorld(legacySaved);
  assert.deepEqual(legacyRestored.userChats, []);
});

test("HTTP + 双 SSE 端到端：/api/chat、/v1/chat 与 /api/comm/stream 严密隔离 bot_trace", { timeout: 10000 }, async () => {
  const server = await startServer({ port: 0, host: "127.0.0.1", live: false });
  let commStream: ReturnType<typeof subscribeSseEvents> | undefined;
  let v1Events: ReturnType<typeof subscribeSseEvents> | undefined;
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const { port } = addr;

    // 暂停主循环：验证 pause 状态下 POST /api/chat 与 POST /v1/chat 仍立即处理聊天而不等待时间线
    const pause = await requestLocal(port, "/api/pause", "POST");
    assert.equal(pause.status, 200);

    // 校验输入校验边界
    const emptyChat = await requestLocal(port, "/api/chat", "POST", { text: "   " });
    assert.equal(emptyChat.status, 400);
    const missingBot = await requestLocal(port, "/api/chat", "POST", { botId: "no_such_bot", text: "hi" });
    assert.equal(missingBot.status, 404);

    commStream = subscribeSseEvents(port, "/api/comm/stream");
    await commStream.waitFor((e) => e.event === "ready");
    v1Events = subscribeSseEvents(port, "/v1/events");
    await v1Events.waitFor((e) => e.event === "ready");
    v1Events.close();
    v1Events = undefined;

    // 1) Web UI 通道发消息
    const postWeb = await requestLocal(port, "/api/chat", "POST", {
      botId: "bot_1",
      sender: "玩家",
      source: "web",
      text: "你好，今天农场怎么样？",
    });
    assert.equal(postWeb.status, 202);
    assert.equal(JSON.parse(postWeb.body).ok, true);

    await commStream.waitFor(
      (e) => e.event === "user_chat" && (e.data as UserChatMessage).role === "bot",
    );

    // 2) 未来外部平台统一入口 /v1/chat 发消息
    const postExt = await requestLocal(port, "/v1/chat", "POST", {
      botId: "bot_1",
      sender: "QQ群友",
      source: "qq",
      text: "外部平台也来打个招呼！",
    });
    assert.equal(postExt.status, 202);

    await commStream.waitFor(
      (e) =>
        e.event === "user_chat" &&
        (e.data as UserChatMessage).role === "bot" &&
        (e.data as UserChatMessage).seq >= 4,
    );

    // 验证历史查询与通道隔离
    const historyWeb = JSON.parse((await requestLocal(port, "/api/chat?botId=bot_1")).body) as {
      ok: boolean;
      messages: UserChatMessage[];
    };
    const historyV1 = JSON.parse((await requestLocal(port, "/v1/chat/history?botId=bot_1")).body) as {
      ok: boolean;
      messages: UserChatMessage[];
    };
    assert.equal(historyWeb.ok, true);
    assert.equal(historyWeb.messages.length, 4);
    assert.deepEqual(historyV1.messages, historyWeb.messages);
    assert.equal(historyWeb.messages[2]!.source, "qq");
    assert.equal(historyWeb.messages[2]!.sender, "QQ群友");

    const traceRes = JSON.parse((await requestLocal(port, "/api/trace?botId=bot_1")).body) as {
      ok: boolean;
      traces: BotTraceEntry[];
      usage: UsageTotals;
    };
    assert.equal(traceRes.ok, true);
    assert.ok(traceRes.traces.some((t) => t.kind === "chat_turn"));
    assert.ok(traceRes.traces.some((t) => t.kind === "tool_call" && t.title.includes("reply_user")));
    assert.deepEqual(traceRes.usage, {
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      cachedPromptTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
    });

    const joinedStream = commStream.rawChunks.join("");
    assert.ok(joinedStream.includes("event: user_chat"));
    assert.ok(!joinedStream.includes("event: bot_trace"), "外部/聊天 SSE 通道绝不能泄露 bot_trace");
    assert.ok(!joinedStream.includes("event: usage_stats"), "外部/聊天 SSE 通道绝不能泄露 usage_stats");
    assert.ok(commStream.events.every((e) => e.event === "ready" || e.event === "user_chat"));

    // 验证 GET /api/chat 与 /api/config/llm 支持 proactiveChat 热切换且不影响聊天回复
    assert.equal((JSON.parse((await requestLocal(port, "/api/chat?botId=bot_1")).body) as { proactiveChat?: boolean }).proactiveChat, true);
    const toggleOff = await requestLocal(port, "/api/config/llm", "POST", { proactiveChat: false, persist: false });
    assert.equal(toggleOff.status, 200);
    assert.equal((JSON.parse(toggleOff.body) as { proactiveChat?: boolean }).proactiveChat, false);
    assert.equal((JSON.parse((await requestLocal(port, "/api/config/llm")).body) as { proactiveChat?: boolean }).proactiveChat, false);
    assert.equal((JSON.parse((await requestLocal(port, "/api/chat?botId=bot_1")).body) as { proactiveChat?: boolean }).proactiveChat, false);
  } finally {
    commStream?.close();
    v1Events?.close();
    await closeServer(server);
  }
});

test("主动推送开关 proactiveChat 与夜间入睡 chatOnly 上下文语义", async () => {
  // 1) proactiveChat=true 允许正常唤醒主动调 reply_user
  let proactiveEnabled = true;
  const seenContexts: string[] = [];
  const toolOutcomes: Array<{ name: string; ok: boolean; error?: unknown }> = [];
  const caller: AgentCaller = async (req) => {
    seenContexts.push(req.messages[1]!.content ?? "");
    return {
      content: null,
      toolCalls: [
        { id: "r1", name: "reply_user", arguments: { text: "主动报个平安！" } },
        { id: "d1", name: "done", arguments: { summary: "完成测试" } },
      ],
    };
  };

  const world = makeBaseWorld(makeAgentRunner({
    llm: caller,
    proactiveChat: () => proactiveEnabled,
    onTurn: ({ results }) => {
      for (const r of results) toolOutcomes.push({ name: r.name, ok: r.result.ok, error: r.result.error });
    },
  }));

  await world.step(); // 06:00 wakeup with proactiveChat=true
  assert.equal(toolOutcomes.at(-1)?.ok, true);
  assert.equal(world.userChats.length, 1);

  // 2) 关闭 proactiveChat 后无来信时拦截主动 reply_user，且实时上下文告知已关闭
  proactiveEnabled = false;
  await world.thinkFor("bot_1");
  assert.equal(toolOutcomes.at(-1)?.ok, false);
  assert.match(String(toolOutcomes.at(-1)?.error ?? ""), /关闭了?居民主动推送|已关闭居民主动推送/);
  assert.match(seenContexts.at(-1)!, /用户关闭了居民主动推送消息/);
  assert.equal(world.userChats.length, 1);

  // 3) 关闭 proactiveChat 时若用户发了消息（无论常规还是夜间入睡 chatOnly），仍可正常回复且夜间明确标出入睡状态
  const bot = world.bots.get("bot_1")!;
  world.time = DAY_START + DAY_END + 20;
  world.queue = world.queue.filter((ev) => ev.at >= world.time);
  bot.asleep = true;

  const nightLive = buildLiveContext(bot, world, { chatOnly: true });
  assert.match(nightLive, /已入睡休息中/);
  assert.match(nightLive, /已经上床入睡休息中/);

  world.deliverUserMessage("bot_1", { text: "睡前打扰一下", sender: "玩家", source: "web" });
  await world.step();
  assert.equal(toolOutcomes.at(-1)?.ok, true);
  assert.equal(world.userChats.length, 3);
  assert.equal(bot.asleep, true);
});

test("实测四项修复：公告栏同轮排期反馈防重交、go 广场喷泉与建筑门口解析、送礼周限次提示", () => {
  const world = makeBaseWorld(async () => ({ nextWakeIn: 120 }));
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time, 180, DAY_START + DAY_END);
  const ctx = { world, bot, plan };

  // 1) go 广场喷泉、玛茜与海克家门口、森林巡林员木屋门口
  const fountainRes = executeTool(ctx, "go", { place: "广场喷泉" });
  assert.ok(fountainRes.ok, String(fountainRes.error));
  assert.equal(bot.position.map, "town");

  const westHouseDoor = executeTool(ctx, "go", { place: "玛茜与海克家门口" });
  assert.ok(westHouseDoor.ok, String(westHouseDoor.error));
  assert.deepEqual(bot.position, INTERIORS.in_house_west_2.outsideDoor);

  const cabinDoor = executeTool(ctx, "go", { place: "森林巡林员木屋门口" });
  assert.ok(cabinDoor.ok, String(cabinDoor.error));
  assert.deepEqual(bot.position, INTERIORS.in_forest_cabin.outsideDoor);

  // 2) 公告栏同轮交付反馈、read 待结算透传与同 bot 重复超额提交拦截
  ctx.world.townLife.notices = sampleNotices();
  bot.bag.push(resourceItem("wild_berry", 4).item);
  const contribute1 = executeTool(ctx, "visit", {
    place: "plaza_notice_board",
    action: "contribute",
    notice_id: "sample_picnic",
    item: "野浆果",
    count: 4,
  });
  assert.ok(contribute1.ok, String(contribute1.error));
  assert.match(String(contribute1.已排期交付 ?? ""), /野浆果×4.*4\/4/);
  assert.match(String(contribute1.提示 ?? ""), /调用 done 后按时生效/);

  const boardRead = executeTool(ctx, "visit", { place: "plaza_notice_board", action: "read" });
  assert.ok(boardRead.ok, String(boardRead.error));
  assert.equal((boardRead.本轮待结算交付 as Array<{ count: number }>)[0]?.count, 4);

  const contributeDup = executeTool(ctx, "visit", {
    place: "plaza_notice_board",
    action: "contribute",
    notice_id: "sample_picnic",
    item: "野浆果",
    count: 1,
  });
  assert.equal(contributeDup.ok, false);
  assert.match(String(contributeDup.error), /已排期交齐该项材料/);

  // 3) 给同一 NPC 第 3 次送礼附带下周一重置与聊天建议
  const npc = [...world.npcs.values()][0]!;
  bot.position = gridPosition(npcPose(projectNpc(world, npc, plan.cursor), plan.cursor));
  bot.bag.push(resourceItem("wild_berry", 3).item);
  assert.ok(executeTool(ctx, "give", { to: npc.name, item: "野浆果" }).ok);
  assert.ok(executeTool(ctx, "give", { to: npc.name, item: "野浆果" }).ok);
  const thirdGift = executeTool(ctx, "give", { to: npc.name, item: "野浆果" });
  assert.equal(thirdGift.ok, false);
  assert.match(String(thirdGift.error), /每人每周最多 2 份/);
  assert.match(String(thirdGift.hint ?? ""), /第 8 天周一会重置送礼次数/);
});

test("聊天防未来剧透截断 todayLog、方案 A 播片预规划提交与插队作废、公告栏 browse 与连续失败判定", async () => {
  // 1) chatOnly 仅看见截至当前时刻的 todayLog，不剧透未来排期；公告栏支持 browse；矿洞文案消歧
  const chatWorld = makeBaseWorld(async () => ({ nextWakeIn: 60 }));
  const chatBot = chatWorld.bots.get("bot_1")!;
  chatWorld.time = 830; // 13:50
  chatBot.maxMineFloor = 2;
  assert.ok(chatWorld.townLife.shallow);
  chatBot.todayLog = ["06:10 浇水 6 格", "13:50 去广场", "14:30 送礼 贝儿 野蘑菇"];
  const chatCtx = buildLiveContext(chatBot, chatWorld, { chatOnly: true });
  assert.match(chatCtx, /06:10 浇水 6 格/);
  assert.match(chatCtx, /13:50 去广场/);
  assert.doesNotMatch(chatCtx, /14:30 送礼 贝儿/);
  assert.match(chatCtx, /截至当前时刻 13:50 已发生的经过/);
  assert.match(chatCtx, /浅岩·第\d+天06:00改道（还剩\d+天/);
  assert.ok(chatCtx.includes("mine(zone=shallow) 查路线"));
  assert.doesNotMatch(chatCtx, /当前可下第/);

  const browseRes = executeTool(
    { world: chatWorld, bot: chatBot, plan: new ActionPlan(chatWorld.time, 60, DAY_START + DAY_END) },
    "visit",
    { place: "公告栏", action: "browse" },
  );
  assert.equal(browseRes.ok, true);

  // 2) loop.ts 仅在连续 3 轮全失败时收尾，第 3 轮偶发单步失败后只要成功即可继续
  const loopWorld = makeBaseWorld(async () => ({ nextWakeIn: 60 }));
  const loopBot = loopWorld.bots.get("bot_1")!;
  let loopTurn = 0;
  const traces: BotTraceEntry[] = [];
  const loopRunner = makeAgentRunner({
    onTrace: (e) => traces.push({ ...e, seq: traces.length + 1 }),
    llm: async () => {
      loopTurn++;
      if (loopTurn === 1 || loopTurn === 2) {
        return {
          content: "",
          toolCalls: [{ id: `c${loopTurn}`, name: "look", arguments: {} }],
        };
      }
      if (loopTurn === 3) {
        return {
          content: "",
          toolCalls: [{ id: "c3", name: "visit", arguments: { place: "不存在的店铺" } }],
        };
      }
      return {
        content: "",
        toolCalls: [{ id: "c4", name: "done", arguments: { summary: "第 3 轮偶发失败后恢复收尾" } }],
      };
    },
  });
  await loopRunner(loopBot, loopWorld, new ActionPlan(loopWorld.time, 60, DAY_START + DAY_END), {});
  assert.equal(loopTurn, 4);
  assert.ok(!traces.some((t) => t.title === "连续失败收尾"));

  // 3) 方案 A 播片期后台完整预规划（含工具执行）：命中时到点零重调提交；插队聊天立即作废
  let specCalls = 0;
  let seenLookInFuture = false;
  const runSpeculativeScenario = async (interruptWithChat: boolean) => {
    specCalls = 0;
    seenLookInFuture = false;
    const emittedChats: UserChatMessage[] = [];
    const runner = makeAgentRunner({
      llm: async () => {
        specCalls++;
        if (specCalls === 1) {
          return {
            content: "",
            toolCalls: [{ id: "s1", name: "go", arguments: { place: "town" } }],
          };
        }
        seenLookInFuture = true;
        return {
          content: "",
          toolCalls: [{ id: "s2", name: "done", arguments: { summary: interruptWithChat ? "重算后规划" : "预规划已完成" } }],
        };
      },
    });
    const raw = makeWorld({ botPersona: persona });
    const bot = raw.bots.get("bot_1")!;
    raw.queue = [
      { at: 400, type: "action_done", bot: bot.id, action: { type: "water", startedAt: 360, until: 400, energyCost: 0, desc: "给田里浇水" } },
      { at: 410, type: "wakeup", bot: bot.id },
    ];
    const world = new GameWorld(raw, {
      agent: runner,
      lookaheadMinutes: 15,
      weatherRoller: () => ({ type: "sunny", temp: 18 }),
      onUserChat: (msg) => emittedChats.push(msg),
    });

    // 触发 lookahead（time=395，当前动作 400 完成，下次唤醒 410），后台应跑完多轮完整预规划
    await world.step();
    assert.equal(world.time, 395);
    await delay(30);
    assert.equal(specCalls, 2);
    assert.equal(seenLookInFuture, true);

    if (interruptWithChat) {
      // 播片期间玩家插队，作废后台预规划
      world.deliverUserMessage(bot.id, { text: "先别急着出门", sender: "玩家", source: "web" });
      assert.equal(emittedChats.length, 1);
      await world.step(); // 395 chatOnly 回复（用一次 llm 调用）
      specCalls = 10; // 标定后续重算起点
      await world.step(); // 400 action_done
      await world.step(); // 410 wakeup：应重算而非复用已作废的预规划
      assert.ok(specCalls > 10);
      return;
    }

    await world.step(); // 400 action_done
    const callsBeforeWake = specCalls;
    await world.step(); // 410 wakeup：应直接提交方案 A，不新增模型调用
    assert.equal(specCalls, callsBeforeWake);
    assert.equal(world.logs.at(-1)?.text, "计划：走到小镇");
    assert.equal(bot.position.map, "town");
  };

  await runSpeculativeScenario(false);
  await runSpeculativeScenario(true);
});

test("冷启动门控：startPaused 启动时不偷跑决策，允许无拦截新建/读取存档并可通过 autoStart 或 /api/start 开跑", async () => {
  const slot = `gate_test_${Date.now()}`;
  let agentCalls = 0;
  const server = await startServer({
    port: 0,
    host: "127.0.0.1",
    live: false,
    startPaused: true,
    agent: async () => {
      agentCalls++;
      return { nextWakeIn: 60 };
    },
  });
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const port = addr.port;

    // 1) 等待 80ms，确认在门控未开始前 0 次调用 AI
    await delay(80);
    assert.equal(agentCalls, 0);
    const initialState = JSON.parse((await requestLocal(port, "/api/state")).body);
    assert.equal(initialState.started, false);
    assert.equal(initialState.running, false);

    // 2) 门控态下新建存档（不自动开始）不被 409 拦截
    const created = await requestLocal(port, "/api/saves/new", "POST", {
      slot,
      residentName: "门控测试员",
      autoStart: false,
    });
    assert.equal(created.status, 200);
    const createdBody = JSON.parse(created.body);
    assert.equal(createdBody.ok, true);
    await delay(40);
    assert.equal(agentCalls, 0);

    // 3) 读取该存档并传 autoStart=true：切换存档且立即启动世界、唤醒 AI
    const loaded = await requestLocal(port, "/api/saves/load", "POST", {
      slot,
      autoStart: true,
    });
    assert.equal(loaded.status, 200);
    const loadedBody = JSON.parse(loaded.body);
    assert.equal(loadedBody.started, true);
    assert.equal(loadedBody.running, true);
    await delay(60);
    assert.ok(agentCalls >= 1);

    // 4) 游戏中暂停只停 running，不回退 started（不重新弹出起始页）
    const paused = JSON.parse((await requestLocal(port, "/api/pause", "POST")).body);
    assert.equal(paused.running, false);
    const pausedState = JSON.parse((await requestLocal(port, "/api/state")).body);
    assert.equal(pausedState.started, true);
    assert.equal(pausedState.running, false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (saveExists(slot)) archiveSaveToTrash(slot);
  }

  // 5) 另一实例验证 POST /api/start 从门控态直接进入运行态
  let startCalls = 0;
  const server2 = await startServer({
    port: 0,
    host: "127.0.0.1",
    live: false,
    startPaused: true,
    agent: async () => {
      startCalls++;
      return { nextWakeIn: 60 };
    },
  });
  try {
    const addr = server2.address();
    assert.ok(addr && typeof addr === "object");
    const port = addr.port;
    const wrongMethod = await requestLocal(port, "/api/start", "GET");
    assert.equal(wrongMethod.status, 405);
    const started = await requestLocal(port, "/api/start", "POST");
    assert.equal(started.status, 200);
    assert.deepEqual(JSON.parse(started.body), { ok: true, running: true, started: true });
    await delay(60);
    assert.ok(startCalls >= 1);
  } finally {
    await new Promise<void>((resolve) => server2.close(() => resolve()));
  }
});

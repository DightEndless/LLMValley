import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAgentRunner, type AgentOptions } from "../agent/loop.ts";
import { MAX_RESIDENT_SOCIAL_TURNS, RESIDENT_SOCIAL_TOOL_SCHEMAS } from "../agent/resident-social.ts";
import { executeResidentSocialTool, socialFacts } from "../core/resident-social.ts";
import { makeFarmerLLM, makeScriptedLLM } from "../ai/fake-llm.ts";
import type { ChatMessage, ToolCall } from "../ai/llm.ts";
import { ActionPlan, GameWorld, type AgentTurnContext } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { nearbyTeammates } from "../core/town-life.ts";
import type { BotTraceEntry, DialogueThread, UserChatMessage } from "../types.ts";

const persona = {
  name: "接话测试居民", background: "只在离线世界生活", traits: ["耐心"],
  speechStyle: "自然短句", likes: ["邻里聊天"], dislikes: ["打断干活"],
};
const call = (name: string, args: Record<string, unknown> = {}): ToolCall => ({ id: name, name, arguments: args });

function fixture(opts: AgentOptions) {
  const runner = makeAgentRunner(opts);
  const world = new GameWorld(makeWorld({ botPersona: persona }), { agent: runner });
  const bot = world.bots.get("bot_1")!;
  const peer = makeBot({ id: "social_peer", persona: { ...persona, name: "邻居阿青", background: "PEER_PUBLIC_BACKGROUND" } });
  peer.memory.push({ at: world.time, text: "PEER_PRIVATE_MEMORY", importance: 8 });
  world.bots.set(peer.id, peer);
  const thread: DialogueThread = {
    id: "heard_thread", participants: [peer.id, bot.id], turns: [
      { at: world.time, speakerId: peer.id, text: "UNHEARD_EARLIER_TURN", tone: "neutral", map: "farm" },
      { at: world.time, speakerId: peer.id, text: "今天浇水辛苦了。", tone: "friendly", map: "farm" },
    ],
  };
  world.townLife.threads.push(thread, {
    id: "OTHER_PRIVATE_THREAD", participants: [peer.id],
    turns: [{ at: world.time, speakerId: peer.id, text: "OTHER_PRIVATE_TEXT", tone: "neutral", map: "farm" }],
  });
  bot.memory.push({ at: world.time, text: "OWN_MEMORY", importance: 5 });
  bot.memory.push({ at: world.time + 60, text: "FUTURE_MEMORY", importance: 5 });
  const ctx: AgentTurnContext = {
    channel: "resident_social",
    socialMessages: [{ botId: bot.id, threadId: thread.id, heardTurns: [1], at: world.time }],
  };
  const plan = new ActionPlan(world.time, 30);
  const action = plan.push({ type: "water", minutes: 10, energyCost: 1, desc: "继续浇水" });
  action.position = { ...bot.position };
  bot.currentAction = action;
  world.queue.push({ type: "action_done", at: action.until, bot: bot.id, action });
  const unread: UserChatMessage = {
    id: "unread_player", seq: 1, botId: bot.id, role: "user", sender: "玩家", source: "test",
    text: "UNREAD_PLAYER_SECRET", at: world.time, realAt: 0, delivered: false,
  };
  world.userChats.push(unread);
  return { runner, world, bot, peer, thread, ctx, plan, unread };
}

type Fixture = ReturnType<typeof fixture>;

test("排满行动后衔接下一轮，同伴能看到正在做的事和睡眠", async () => {
  const f = fixture({llm:async()=>{throw Error("不应再次请求模型");}});
  f.peer.position = {...f.bot.position};
  assert.match(nearbyTeammates(f.world,f.peer,f.world.time)[0]?.visibleCue ?? "",/浇水/);
  f.peer.asleep = true;
  assert.match(nearbyTeammates(f.world,f.bot,f.world.time)[0]?.visibleCue ?? "",/睡着/);
  f.plan.push({type:"idle",minutes:20,energyCost:0});
  const result = await f.runner(f.bot,f.world,f.plan,{});
  assert.equal(result?.nextWakeIn,1);
});

function physicalState({ world, bot, plan }: Fixture) {
  return structuredClone({
    time: world.time, energy: bot.energy, hunger: bot.hunger, hp: bot.hp, wallet: bot.wallet,
    position: bot.position, bag: bot.bag, asleep: bot.asleep, currentAction: bot.currentAction,
    currentPlan: bot.currentPlan, nextWakeAt: bot.nextWakeAt, lastWakeAt: bot.lastWakeAt,
    farm: world.farm, resourceTimeline: world.resourceTimeline, usedResourceNodes: world.usedResourceNodes,
    cursor: plan.cursor, actions: plan.actions, resourceChanges: plan.resourceChanges,
    queuedActions: world.queue.filter((event) => event.type === "action_done"), worldPlan: world.plan,
  });
}

function forbidUserChats(world: GameWorld) {
  const chats = world.userChats;
  let accesses = 0;
  const forbidden = () => { accesses++; throw new Error("resident social must not access userChats"); };
  Object.defineProperty(world, "userChats", { configurable: true, get: forbidden, set: forbidden });
  return {
    verify() {
      assert.equal(accesses, 0, "社交循环不应读写 userChats，即使异常被内部捕获");
      assert.equal(chats.length, 1);
      assert.equal(chats[0]!.delivered, false);
    },
  };
}

function assertClean(f: Fixture) {
  assert.equal(f.world.thinkingBots.has(f.bot.id), false);
  assert.equal(f.world.activeAgentBots.has(f.bot.id), false);
}

test("fake farmer 社交分支只听指定发言、只回复居民，保留真实工具结果和观测钩子", async () => {
  const farmer = makeFarmerLLM();
  const traces: Array<Omit<BotTraceEntry, "seq">> = [];
  const turns: Array<Parameters<NonNullable<AgentOptions["onTurn"]>>[0]> = [];
  const usages: Array<Parameters<NonNullable<AgentOptions["onUsage"]>>[0]> = [];
  const requests: ChatMessage[][] = [];
  const f = fixture({
    llm: async (request, context) => {
      assert.equal(context.channel, "resident_social");
      assert.equal(context.chatOnly, false);
      assert.ok(context.world.activeAgentBots.has(context.bot.id));
      assert.ok(context.world.thinkingBots.has(context.bot.id));
      assert.deepEqual((request.tools as Array<{ function: { name: string } }>).map(t => t.function.name), [...RESIDENT_SOCIAL_TOOL_SCHEMAS.map(t => t.function.name), "shared_activity"]);
      requests.push(structuredClone(request.messages));
      return { ...await farmer(request, context), usage: {
        promptTokens: 10, completionTokens: 5, cachedPromptTokens: 0, cacheWriteTokens: 2, reasoningTokens: 1,
      } };
    },
    onTrace: (entry) => traces.push(entry),
    onUsage: (entry) => usages.push(entry),
    onTurn: (entry) => turns.push(entry),
  });
  f.ctx.chatOnly = true;
  const now=f.world.time;
  for(let i=1;i<=3;i++){
    const action={type:"craft" as const,startedAt:now+i*15,until:now+(i+1)*15,energyCost:0,desc:`在农舍灶台制作了清蒸蛤蜊（${i}/3）`};
    f.world.schedule({type:"action_done",bot:f.bot.id,at:action.until,action});
  }
  f.bot.memory.unshift({ at: f.world.time - 10, text: `我对${f.peer.name}远程说：「明早就能出炉。」`, importance: 6 });
  f.bot.memory.unshift({ at: f.world.time - 10, text: `${f.peer.name} 说：「OLD_HEARD」`, importance: 5 });
  for (let i = 0; i < 7; i++) f.bot.memory.splice(1, 0, { at: f.world.time - 5, text: "更早的农活", importance: 1 });
  f.bot.memory.push({ at: f.world.time, text: `${f.peer.name}（远程传话） 说：「今天浇水辛苦了。」`, importance: 6 });
  f.ctx.socialMessages!.push({ botId: f.peer.id, threadId: "OTHER_PRIVATE_THREAD", heardTurns: [0], at: f.world.time });
  f.bot.hunger = 1;
  const before = physicalState(f);
  const guard = forbidUserChats(f.world);
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  const prompt = requests[0]!.map((message) => message.content).join("\n");
  assert.match(prompt, /【此前对话】.*OLD_HEARD/);
  assert.match(prompt,/后续已排定：.*清蒸蛤蜊（1\/3）.*清蒸蛤蜊（3\/3）/);
  assert.match(prompt,/后续动作尚未完成/);
  assert.match(prompt, /PEER_PUBLIC_BACKGROUND/);
  assert.ok(prompt.includes("明早就能出炉。"));
  assert.equal(prompt.split("今天浇水辛苦了。").length, 2);
  for (const expected of [persona.name, "OWN_MEMORY", f.peer.name, f.thread.id, "今天浇水辛苦了。"]) {
    assert.ok(prompt.includes(expected), expected);
  }
  for (const secret of ["UNREAD_PLAYER_SECRET", "UNHEARD_EARLIER_TURN", "OTHER_PRIVATE", "PEER_PRIVATE", "FUTURE_MEMORY"]) {
    assert.ok(!prompt.includes(secret), secret);
  }
  assert.deepEqual(RESIDENT_SOCIAL_TOOL_SCHEMAS.map((tool) => tool.function.name), ["reply_resident", "end_topic", "queue_intent", "check_my_facts", "done"]);
  assert.equal(requests.length, 2);
  assert.equal(f.thread.turns.length, 3);
  assert.equal(f.thread.turns.at(-1)!.speakerId, f.bot.id);
  assert.equal(f.thread.closedAt, undefined);
  assert.deepEqual(turns.map((turn) => turn.results.map((result) => result.name)), [["reply_resident"], ["done"]]);
  assert.equal(turns[0]!.results[0]!.result.spoken, f.thread.turns.at(-1)!.text);
  assert.deepEqual(JSON.parse(requests[1]!.find((message) => message.role === "tool")!.content!), turns[0]!.results[0]!.result);
  assert.ok(turns.every((turn) => turn.results.every(({ result }) => result.ok)));
  assert.equal(usages.length, 2);
  assert.ok(usages.every((usage) => usage.chatOnly === false));
  assert.deepEqual(traces.at(-1)!.usage, {
    promptTokens: 20, completionTokens: 10, cachedPromptTokens: 0, cacheWriteTokens: 4, reasoningTokens: 2,
  });
  assert.deepEqual(physicalState(f), before);
  guard.verify();
  assertClean(f);
});

test("恶意 shop/reply_user/go/talk/look 均被拒绝，状态不变且最多三次请求", async () => {
  const tools = [call("shop", { action: "buy", item: "面包" }), call("reply_user", { text: "不该发出" }),
    call("go", { place: "town" }), call("talk", { text: "不该发出" }), call("look")];
  const results: boolean[] = [];
  let calls = 0;
  const f = fixture({
    maxTurns: 100,
    llm: async ({ messages }) => {
      calls++;
      for (const message of messages.filter((entry) => entry.role === "tool")) {
        assert.equal(JSON.parse(message.content!).ok, false);
      }
      return { content: "我想买东西，但这不是公开发言", toolCalls: tools };
    },
    onTurn: (turn) => results.push(...turn.results.map(({ result }) => result.ok)),
  });
  const physical = physicalState(f);
  const state = () => structuredClone({ bots: f.world.bots, townLife: f.world.townLife,
    queue: f.world.queue, logs: f.world.logs, events: f.world.events });
  const before = state();
  const guard = forbidUserChats(f.world);
  const result = await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal(calls, MAX_RESIDENT_SOCIAL_TURNS);
  assert.equal(results.length, tools.length * 3);
  assert.ok(results.every((ok) => !ok));
  assert.equal(result.recovery, true);
  assert.deepEqual(state(), before);
  assert.deepEqual(physicalState(f), physical);
  guard.verify();
  assertClean(f);
});

test("纯文本仅提醒一次，不广播想法、不隐式关闭话题", async () => {
  let calls = 0;
  const seen: ChatMessage[][] = [];
  const traces: Array<Omit<BotTraceEntry, "seq">> = [];
  const f = fixture({
    llm: async ({ messages }) => {
      calls++;
      seen.push(structuredClone(messages));
      return { content: "PRIVATE_THOUGHT_NOT_A_REPLY", toolCalls: [] };
    },
    onTrace: (entry) => traces.push(entry),
  });
  const guard = forbidUserChats(f.world);
  const before = physicalState(f);
  const result = await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal(calls, 2);
  assert.equal(seen[1]!.filter((message) => message.role === "user").length, 2);
  assert.ok(seen[1]!.at(-1)!.content!.includes("普通文本不会说出口"));
  assert.ok(traces.some((entry) => entry.kind === "thought" && entry.detail === "PRIVATE_THOUGHT_NOT_A_REPLY"));
  assert.equal(result.summary, undefined);
  assert.equal(f.thread.turns.length, 2);
  assert.equal(f.thread.closedAt, undefined);
  assert.ok(!f.world.logs.some((entry) => entry.text.includes("PRIVATE_THOUGHT_NOT_A_REPLY")));
  assert.deepEqual(physicalState(f), before);
  guard.verify();
  assertClean(f);
});

test("新来话不扩展本轮听闻，第三次纯文本也不触发第四次请求", async () => {
  let calls = 0;
  const f = fixture({ llm: async ({ messages }, context) => {
    calls++;
    assert.deepEqual(context.socialMessages!.map((message) => message.heardTurns), [[1]]);
    assert.ok(!JSON.stringify(messages).includes("LATE_SOCIAL_TEXT"));
    f.thread.turns.push({ at: f.world.time, speakerId: f.peer.id, text: "LATE_SOCIAL_TEXT", tone: "neutral", map: "farm" });
    f.ctx.socialMessages![0]!.heardTurns.push(f.thread.turns.length - 1);
    f.ctx.socialMessages!.push({ botId: f.bot.id, threadId: "late_thread", heardTurns: [0], at: f.world.time });
    return calls < 3 ? { content: null, toolCalls: [call("shop")] } : { content: "只想一想", toolCalls: [] };
  } });
  const guard = forbidUserChats(f.world);
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal(calls, 3);
  guard.verify();
  assertClean(f);
});

test("done 立即终止并忽略同批后续工具，不等新消息也不关闭话题", async () => {
  const script = makeScriptedLLM([{ toolCalls: [call("done"), call("end_topic", { thread_id: "heard_thread" }),
    call("reply_user", { text: "不应发送" })] }]);
  let calls = 0;
  const f = fixture({ llm: async (request) => { calls++; return script(request); } });
  const guard = forbidUserChats(f.world);
  const before = physicalState(f);
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal(calls, 1);
  assert.equal(f.thread.closedAt, undefined);
  assert.equal(f.thread.turns.length, 2);
  assert.deepEqual(physicalState(f), before);
  guard.verify();
  assertClean(f);
});

test("接话约明早浇水生成双方分工，不提前结算", async () => {
  const f = fixture({ llm: makeScriptedLLM([{ toolCalls: [
    call("shared_activity", { action:"propose", when:"明天08:00", thread_id:"heard_thread", kind:"labor", task:"water" }),
    call("done"),
  ] }]) });
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.deepEqual(f.world.townLife.sharedActivities![0]!.objectives.map(o => [o.botId,o.action,o.count,o.done]),
    [f.bot.id,f.peer.id].map(id => [id,"water",1,0]));
});

test("浇水中只邀请本轮发言人，不替对方同意，重复提议合并", async () => {
  const proposal = { action: "propose", when: "明天08:00", place: "农舍", thread_id: "heard_thread" };
  const f = fixture({ llm: makeScriptedLLM([{ toolCalls: [
    call("shared_activity", { ...proposal, thread_id: "OTHER_PRIVATE_THREAD", when: "明天09:00" }),
    call("shared_activity", proposal), call("shared_activity", proposal), call("done"),
  ] }]) });
  const before = f.bot.currentAction;
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  const activities = f.world.townLife.sharedActivities!;
  assert.equal(activities.length, 1);
  assert.equal(activities[0]!.startsAt, 1440 + 480);
  assert.equal(activities[0]!.responses[f.peer.id]?.status, "pending");
  assert.equal(f.bot.currentAction, before);
});

test("queue_intent 只记意图，end_topic 显式关闭，不改资源和动作排期", async () => {
  const turns: Array<Parameters<NonNullable<AgentOptions["onTurn"]>>[0]> = [];
  const f = fixture({
    llm: makeScriptedLLM([{ toolCalls: [
      call("queue_intent", { thread_id: "heard_thread", text: "稍后去镇上买种子" }),
      call("end_topic", { thread_id: "heard_thread" }), call("done"),
    ] }]),
    onTurn: (turn) => turns.push(turn),
  });
  const guard = forbidUserChats(f.world);
  const before = physicalState(f);
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal(f.world.townLife.socialIntents?.[0]?.text, "稍后去镇上买种子");
  assert.equal(f.thread.closedAt, f.world.time);
  assert.equal(f.thread.turns.length, 2);
  assert.equal(turns[0]!.results[0]!.result.deferred, true);
  assert.equal(turns[0]!.results[1]!.result.ended, true);
  assert.deepEqual(physicalState(f), before);
  guard.verify();
  assertClean(f);
});

test("core 返回的真实失败传回下一轮和 onTurn，不伪造接话成功", async () => {
  let firstResult: unknown;
  const script = makeScriptedLLM([
    { toolCalls: [call("reply_resident", { thread_id: "heard_thread", text: "字".repeat(241) })] },
    { toolCalls: [call("done")] },
  ]);
  let calls = 0;
  const f = fixture({
    llm: async (request) => {
      calls++;
      if (calls === 2) assert.deepEqual(JSON.parse(request.messages.find((message) => message.role === "tool")!.content!), firstResult);
      return script(request);
    },
    onTurn: (turn) => { if (turn.turn === 1) firstResult = turn.results[0]!.result; },
  });
  const guard = forbidUserChats(f.world);
  await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal((firstResult as { ok: boolean }).ok, false);
  assert.equal(f.thread.turns.length, 2);
  assert.equal(calls, 2);
  guard.verify();
  assertClean(f);
});

test("零生活时间预算仍可接话，社交 prepare 不调用模型且不读取玩家聊天", async () => {
  let calls = 0;
  const farmer = makeFarmerLLM();
  const f = fixture({ llm: async (request, context) => { calls++; return farmer(request, context); } });
  const guard = forbidUserChats(f.world);
  const plan = new ActionPlan(f.world.time, 0, f.world.time);
  assert.equal(await f.runner.prepare!(f.bot, f.world, plan, f.ctx), undefined);
  assert.equal(calls, 0);
  await f.runner(f.bot, f.world, plan, f.ctx);
  assert.equal(calls, 2);
  assert.deepEqual(plan.actions, []);
  assert.deepEqual(plan.resourceChanges, []);
  assert.equal(plan.cursor, f.world.time);
  guard.verify();
  assertClean(f);
});

test("模型异常清理 activeAgentBots/thinkingBots，不影响其他居民", async () => {
  const f = fixture({ llm: async (_request, context) => {
    assert.ok(context.world.activeAgentBots.has(context.bot.id));
    assert.ok(context.world.thinkingBots.has(context.bot.id));
    throw new Error("offline failure");
  } });
  f.world.activeAgentBots.add(f.peer.id);
  f.world.thinkingBots.add(f.peer.id);
  const guard = forbidUserChats(f.world);
  const before = physicalState(f);
  const result = await f.runner(f.bot, f.world, f.plan, f.ctx);
  assert.equal(result.recovery, true);
  assert.deepEqual(physicalState(f), before);
  assert.ok(f.world.activeAgentBots.has(f.peer.id));
  assert.ok(f.world.thinkingBots.has(f.peer.id));
  guard.verify();
  assertClean(f);
});

test("onTrace/onUsage/onTurn 抛错时也清理运行集合", async () => {
  for (const hook of ["onTrace", "onUsage", "onTurn"] as const) {
    const f = fixture({
      llm: async () => ({ content: null, toolCalls: [call("done")], usage: { promptTokens: 1, completionTokens: 1 } }),
      [hook]: () => { throw new Error(`offline ${hook} failure`); },
    });
    const guard = forbidUserChats(f.world);
    await assert.rejects(f.runner(f.bot, f.world, f.plan, f.ctx), new RegExp(`offline ${hook} failure`));
    guard.verify();
    assertClean(f);
  }
});

test("接话中指定田块和不等分工，只提议不代为确认",async()=>{
  const f=fixture({llm:makeScriptedLLM([{toolCalls:[
    call("shared_activity",{action:"propose",when:"明天08:00",thread_id:"heard_thread",kind:"labor",
      field:"north_field",task:"water",count:3,peer_count:5}),call("done")
  ]}])});
  f.world.farm.plots=Array.from({length:8},(_,i)=>({id:"p"+i,x:21+i,y:12,area:"north_field",tilled:true,
    wateredToday:true,crop:{id:"parsnip",stage:1,plantedAt:0,daysWatered:1}}));
  await f.runner(f.bot,f.world,f.plan,f.ctx);
  const a=f.world.townLife.sharedActivities![0]!;
  assert.equal(a.status,"proposed");
  assert.equal(a.responses[f.peer.id]!.status,"pending");
  assert.deepEqual(a.objectives.map(o=>o.count),[3,5]);
  assert.equal(a.fieldWork!.plotIds.length,8);
});

test("后台核实按此刻而非未来出售后的余额与背包；跨日空包仍可查收成", () => {
  const {world,bot,peer} = fixture({llm:async()=>({content:"",toolCalls:[]})});
  const at=world.time;
  world.pushEvent({type:"day_action:harvest",botId:bot.id,category:"daily",baseScore:5,text:"收成 豌豆苗×24"});
  bot.wallet=492;
  bot.bag=[];
  world.resourceTimeline=[{order:1,botId:bot.id,startedAt:at,effectiveAt:at+10,committed:true,
    values:{wallet:{before:300,after:492,smooth:false,operation:"delta"}},
    bag:[{id:"pea_shoot",kind:"crop",name:"豌豆苗",count:-24}]}];
  const read=()=>executeResidentSocialTool(world,bot,[],"check_my_facts",{keyword:"豌豆苗"});
  assert.equal(read().now.wallet,300);
  assert.deepEqual(socialFacts(world,bot).背包,["豌豆苗×24"]);
  world.time+=10;
  world.pushEvent({type:"day_action:shop",botId:bot.id,category:"daily",baseScore:5,text:"卖了 豌豆苗×24"});
  assert.equal(read().now.wallet,492);
  assert.deepEqual(socialFacts(world,bot).背包,[]);
  world.day++;
  world.time+=1440;
  assert.equal(socialFacts(world,bot,"豌豆苗").本人已完成.length,2);
  assert.deepEqual(socialFacts(world,peer,"豌豆苗").本人已完成,[]);
});

test("豌豆苗案：已收获、随身物品与行程分开；接话可只读核实本人物资", async () => {
  const prompts: string[] = [];
  const f = fixture({ llm: async ({ messages }) => {
    prompts.push(messages.at(-1)!.content!);
    return { content: "", toolCalls: [prompts.length === 1
      ? call("check_my_facts", { keyword: "豌豆苗", botId: "social_peer" }) : call("done")] };
  }});
  const { world, bot, peer } = f;
  bot.bag = [{ id: "pea_shoot", name: "豌豆苗", count: 24, kind: "crop" }];
  peer.bag = [{ id: "pea_shoot", name: "室友私人物品", count: 77, kind: "crop" }];
  f.thread.turns[1]!.text = "豌豆苗是你收的吗？";
  const at = world.time;
  for (const [minutes, field, count] of [[51,1,12],[38,6,6],[22,2,6]] as const) {
    world.time = at - minutes;
    world.pushEvent({ type: "day_action:harvest", botId: bot.id, category: "daily", baseScore: 5,
      text: `收获${field}号田，收成 豌豆苗×${count}` });
  }
  world.time = at;
  for (const [who, text] of [[peer.id,"室友收获豌豆苗"],[bot.id,"收获四季豆"]] as const)
    world.pushEvent({type:"day_action:harvest",botId:who,category:"daily",baseScore:5,text});
  world.time++;
  world.pushEvent({type:"day_action:harvest",botId:bot.id,category:"daily",baseScore:5,text:"未来收获豌豆苗"});
  world.time = at;
  const before = physicalState(f);
  await f.runner(bot, world, f.plan, f.ctx);
  assert.equal(prompts.length, 2);
  for (const prompt of prompts) {
    assert.match(prompt, /豌豆苗×24/);
    assert.match(prompt, /1号田.*豌豆苗×12.*6号田.*豌豆苗×6.*2号田.*豌豆苗×6/);
    assert.doesNotMatch(prompt, /室友私人物品|室友收获|未来收获/);
  }
  assert.doesNotMatch(prompts[1]!, /四季豆/);
  assert.deepEqual(physicalState(f), before);
});

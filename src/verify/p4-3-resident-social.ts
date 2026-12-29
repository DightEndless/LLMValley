import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { buildLiveContext } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { getState, startServer } from "../server/web.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";
import { appendUserChat, consumeUnreadUserMessages } from "../core/comm.ts";
import { executeResidentSocialTool, MAX_AUTO_REPLIES, residentInbox } from "../core/resident-social.ts";
import { residentPosition, residentSocialMode } from "../core/resident-presence.ts";
import { canHear, finishInteraction } from "../core/town-life.ts";
import { finishNpcExchange, talkToNpc } from "../core/npcs.ts";
import { hearLessons, lessonRecall } from "../core/neighbor-lessons.ts";

test("分句讲解可以听懂，否定和追问不当成事实", () => {
  const w = fresh(idle,true), [b] = pair(w);
  const n = w.npcs.get("npc_15")!;
  hearLessons(b,n,1,"野浆果。它不能当鱼饵。钓竿。需要铜锭吗？");
  assert.deepEqual(lessonRecall(w,b),[]);
  hearLessons(b,n,1,"森林里的野浆果，摘一把就行。不过它主要是钓月光锦鲤用的。");
  hearLessons(b,w.npcs.get("npc_05")!,1,"1级到2级，铜制钓竿。1000 G，加3块铜锭。");
  assert.deepEqual(b.neighborLessons?.map(l=>l.key),["bait","rod_mine"]);
  const other = pair(w)[1];
  hearLessons(other,n,1,"森林里有野浆果，月光锦鲤最爱吃那个。");
  hearLessons(other,n,1,"两只鸡配个低矮围栏就够。");
  hearLessons(other,n,1,"铜制那一档，一千金加三块铜锭。","钓竿升级要什么材料？");
  assert.deepEqual(other.neighborLessons?.map(l=>l.key),["bait","pen","rod_mine"]);
});
import { lifestyleLead } from "../core/tutorial-hints.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type AgentRunner, type AgentTurnContext } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { toRenderWorld } from "../render/export-state.ts";
import type { Action, Bot, ResidentSocialMessage } from "../types.ts";

const persona = { name: "阿青", background: "", traits: [], speechStyle: "简短", likes: [], dislikes: [] };
const idle: AgentRunner = async () => ({ nextWakeIn: 120 });
function fresh(agent: AgentRunner = idle, keepNpcs = false) {
  const data = makeWorld({ botPersona: persona });
  data.queue = [];
  if (!keepNpcs) data.npcs.clear();
  const b = makeBot({ id: "bot_2", persona: { ...persona, name: "阿梨" } });
  data.bots.set(b.id, b);
  return new GameWorld(data, { agent, lookaheadMinutes: 0 });
}
function pair(world: GameWorld): [Bot, Bot] {
  return [world.bots.get("bot_1")!, world.bots.get("bot_2")!];
}
function say(world: GameWorld, from: Bot, to: Bot[], text = "忙完一起去酒馆吧", threadId = "thread_1") {
  const thread = world.townLife.threads.find((entry) => entry.id === threadId);
  finishInteraction(world, from, {
    type: "talk", startedAt: world.time, until: world.time, energyCost: 0,
    position: residentPosition(world, from),
    interaction: { kind: "talk", threadId, recipients: to.map((bot) => bot.id), text, tone: "friendly",
      ...(thread ? { replyAt: thread.turns.length } : {}) },
  });
}
test("经验只随说出口的内容传递，读档保留讲述者，原镇民隔日回访一次", async () => {
  const w = fresh(idle,true), [a,b] = pair(w), finn = w.npcs.get("npc_15")!;
  a.wallet = 500;
  const reply = await talkToNpc(w,finn,a,w.time,"鱼饵哪里找？");
  assert.deepEqual(lessonRecall(w,a),[]);
  finishNpcExchange(w,a,{kind:"npc-exchange",npcId:finn.id,line:reply.line,diary:"聊了鱼饵"});
  assert.deepEqual(lessonRecall(w,a),["芬恩说过：野浆果能当鱼饵"]);
  assert.deepEqual(lessonRecall(w,b),[]);
  say(w,a,[b],"野浆果能当鱼饵吗？","question");
  say(w,a,[b],"野浆果不能当鱼饵。","negative");
  assert.deepEqual(lessonRecall(w,b),[]);
  b.position = {...b.position,map:"town"};
  say(w,a,[b],"野浆果能当鱼饵。铜锭能做洒水器。","share");
  const saved = new GameWorld(deserializeWorld(serializeWorld(w)),{agent:idle});
  const [first,second] = pair(saved);
  assert.deepEqual(lessonRecall(saved,second),[a.name+"说过：野浆果能当鱼饵"]);
  saved.day++;
  saved.time+=1440;
  const n = saved.npcs.get("npc_15")!;
  assert.equal(lifestyleLead(saved,n,second,"你好"),undefined);
  const follow = await talkToNpc(saved,n,first,saved.time,"你好");
  assert.match(follow.line!,/野浆果/);
  saved.day++;
  assert.equal(lifestyleLead(saved,n,first,"你好"),undefined);
});

function action(world: GameWorld, bot: Bot, type: Action["type"], minutes = 20): Action {
  const value = new ActionPlan(world.time).push({ type, minutes });
  value.position = { ...bot.position };
  world.schedule({ at: value.until, bot: bot.id, type: "action_done", action: value });
  return value;
}
async function through(world: GameWorld, at: number) {
  let count = 0;
  while (world.queue[0] && world.queue[0].at <= at) {
    assert.ok(++count < 100, "社交不能产生无界同刻循环");
    await world.step();
    await Promise.all([...world.bots.keys()].map((id) => world.residentSocial.wait(id)));
  }
}
function reply(bot: Bot, world: GameWorld, ctx: AgentTurnContext, name = "reply_resident", text = "好呀，忙完再一起去") {
  const messages = ctx.socialMessages!;
  return executeResidentSocialTool(world, bot, messages, name, { thread_id: messages[0]!.threadId, text, tone: "friendly" });
}
function latch() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

test("外部接管不空转后台社交，切回内置后未读只递送一次", async () => {
  let calls = 0;
  const w = fresh(async (bot, world, _plan, ctx) => {
    if (ctx.channel === "resident_social") {
      calls++;
      assert.ok(reply(bot,world,ctx).ok);
    }
    return {nextWakeIn:120};
  });
  const [a,b] = pair(w);
  const queued = () => w.queue.filter(e=>e.type==="resident_social" && e.bot===b.id).length;
  say(w,a,[b]);
  assert.equal(queued(),1);
  w.setAssistantWaiting(b.id,true);
  w.residentSocial.schedule(b.id);
  assert.equal(queued(),0);
  assert.equal(w.townLife.socialInbox?.length,1);
  assert.equal(w.residentSocial.start(b.id),false);
  w.setAssistantWaiting(b.id,false);
  assert.equal(queued(),1);
  await through(w,w.time+1);
  await w.residentSocial.wait(b.id);
  assert.equal(calls,1);
  assert.equal(w.townLife.threads[0]?.turns[1]?.speakerId,b.id);
});

test("WP05 真实 talk 完成才投递独立收件箱，后台接话不等待两小时生活唤醒", async () => {
  let calls = 0;
  const world = fresh(async (bot, world, _plan, ctx) => {
    if (ctx.channel === "resident_social") {
      calls++;
      assert.ok(reply(bot, world, ctx).ok);
    }
    return { nextWakeIn: 120 };
  });
  const [a, b] = pair(world);
  const plan = new ActionPlan(world.time);
  const result = executeTool({ world, bot: a, plan }, "talk", { to: [b.id], text: "你好，邻居" });
  assert.ok(result.ok);
  for (const value of plan.actions) {
    value.position = { ...a.position };
    world.schedule({ type: "action_done", bot: a.id, at: value.until, action: value });
  }
  world.schedule({ type: "wakeup", bot: b.id, at: 480 });
  assert.equal(world.townLife.socialInbox, undefined);
  await through(world, plan.end);
  assert.equal(calls, 0);
  assert.equal(world.townLife.socialInbox!.length, 1);
  await through(world, plan.end + 1);
  assert.equal(calls, 1);
  assert.deepEqual(world.townLife.threads[0]!.turns.map((turn) => turn.speakerId), [a.id, b.id]);
  assert.ok(world.queue.some((event) => event.type === "wakeup" && event.bot === b.id && event.at === 480));
  assert.deepEqual(world.userChats, []);
});

test("WP05 居民支持跨图远程投递，canHear 仍准确区分同场听觉范围与行走中的真实位置", () => {
  const world = fresh();
  const [a, b] = pair(world);
  b.position = { map: "town", x: a.position.x, y: a.position.y };
  say(world, a, [b]);
  assert.equal(world.townLife.threads.length, 1);
  assert.equal(world.townLife.socialInbox?.length, 1);
  b.position = { map: "farm", x: 35, y: 12 };
  assert.equal(canHear(world, a.position, b, world.time), false);
  a.position = { map: "house", x: 1, y: 1 };
  b.position = { map: "house", x: 10, y: 8 };
  assert.equal(canHear(world, a.position, b, world.time), true);
  a.position = { map: "farm", x: 20, y: 12 };
  b.position = {map:"farm", x:28, y:12};
  assert.equal(canHear(world,a.position,b,world.time),true);
  say(world,a,[b],"隔田喊话","eight");
  assert.equal(world.townLife.threads.at(-1)?.id,"eight");
  assert.ok(!world.townLife.threads.at(-1)?.turns.at(-1)?.remote);
  b.position.x = 29;
  assert.equal(canHear(world,a.position,b,world.time),false);
  say(world,a,[b],"远一点","nine");
  assert.equal(world.townLife.threads.at(-1)?.turns.at(-1)?.remote,true);
  b.position = { map: "town", x: 25, y: 12 };
  const walk: Action = { type: "go", startedAt: 360, until: 370, energyCost: 1,
    position: { ...a.position }, path: [{ ...a.position }, { map: "farm", x: 30, y: 12 }] };
  world.schedule({ type: "action_done", bot: b.id, at: 370, action: walk });
  assert.equal(canHear(world, a.position, b, 361), true);
  assert.equal(canHear(world, a.position, b, 369), false);
  assert.deepEqual(residentPosition(world, b, 365), { map: "farm", x: 25, y: 12 });
});

test("WP05 浇水期间后台接话，行动队列、资源、生活唤醒原样保留", async () => {
  const world = fresh(async (bot, world, plan, ctx) => {
    assert.equal(ctx.channel, "resident_social");
    assert.equal(plan.remaining(), 0);
    assert.ok(reply(bot, world, ctx).ok);
    assert.deepEqual(plan.actions, []);
    return {};
  });
  const [a, b] = pair(world);
  const water = action(world, b, "water");
  world.schedule({ type: "wakeup", bot: b.id, at: 500 });
  const physical = () => world.queue.filter((event) => event.type !== "resident_social");
  const before = structuredClone(physical());
  const resources = [b.wallet, b.energy, b.hunger, b.hp, structuredClone(b.bag)];
  say(world, a, [b]);
  await through(world, 361);
  assert.deepEqual(physical(), before);
  assert.deepEqual([b.wallet, b.energy, b.hunger, b.hp, b.bag], resources);
  assert.equal(b.currentAction, water);
  assert.deepEqual(world.userChats, []);
});

test("散步途中只因来信接话，回复后沿原路继续", async () => {
  let calls=0;
  const world=fresh(async(bot,w,plan,ctx)=>{
    calls++;
    assert.equal(ctx.channel,"resident_social");
    assert.ok(reply(bot,w,ctx).ok);
    assert.deepEqual(plan.actions,[]);
    return {};
  });
  const [a,b]=pair(world);
  const walk=action(world,b,"leisure",60);
  walk.target="散步";
  const origin={...b.position};
  walk.path=[origin,{...origin,x:origin.x+3},origin];
  const before=structuredClone(walk);
  say(world,a,[b]);
  await through(world,361);
  assert.equal(calls,1);
  assert.deepEqual(b.currentAction,before);
  assert.deepEqual(residentPosition(world,b,390),walk.path[1]);
  assert.ok(!world.queue.some(e=>e.type==="resident_social"&&e.bot===b.id));
});

test("上一段活动收到的消息不打断新休闲",()=>{
  const w=fresh(idle),[a,b]=pair(w);
  say(w,a,[b]);
  const messages=structuredClone(residentInbox(w,b.id));
  w.time++;
  const rest=action(w,b,"leisure",30);
  rest.target="翻书";
  const end=rest.until;
  assert.ok(executeResidentSocialTool(w,b,messages,"queue_intent",
    {thread_id:"thread_1",text:"去酒馆",leave_leisure:true}).ok);
  assert.equal(rest.until,end);
  assert.equal(w.townLife.socialIntents?.length,1);
});

for(const busy of [false,true]) test("散步改道读档，后续已有安排="+busy,async()=>{
  const w=fresh(idle),[a,b]=pair(w);
  const walk=action(w,b,"leisure",60);
  walk.target="散步";
  walk.path=[0,1,2,1,0].map(dx=>({...b.position,x:b.position.x+dx}));
  const dest=walk.path[2]!;
  if(busy){
    const later=new ActionPlan(walk.until).push({type:"idle",minutes:15});
    w.schedule({type:"action_done",bot:b.id,at:later.until,action:later});
  }
  w.schedule({type:"wakeup",bot:b.id,at:450});
  w.time=380;
  say(w,a,[b]);
  const messages=residentInbox(w,b.id);
  for(let i=0;i<2;i++)assert.ok(executeResidentSocialTool(w,b,messages,"queue_intent",
    {thread_id:"thread_1",text:"去酒馆",leave_leisure:true}).ok);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),{agent:idle,lookaheadMinutes:0});
  assert.deepEqual(copy.queue.filter(e=>e.type==="wakeup"&&e.bot===b.id).map(e=>e.at),[busy?450:390]);
  assert.equal(copy.townLife.socialIntents?.length,1);
  assert.deepEqual(residentPosition(copy,pair(copy)[1],390),dest);
  await through(copy,391);
  if(!busy)assert.deepEqual(pair(copy)[1].position,dest);
  else assert.equal(pair(copy)[1].currentAction?.until,420);
});

test("WP05 专注锻造积压同线程消息合并，工作结束后才回应", async () => {
  let received: ResidentSocialMessage[] = [];
  const world = fresh(async (bot, world, _plan, ctx) => {
    assert.equal(ctx.channel, "resident_social");
    received = ctx.socialMessages!;
    assert.ok(reply(bot, world, ctx, "end_topic").ok);
    return {};
  });
  const [a, b] = pair(world);
  const c = makeBot({ id: "bot_3", persona: { ...persona, name: "阿岚" } });
  world.bots.set(c.id, c);
  const work = action(world, b, "craft");
  say(world, a, [b, c], "一起去吗");
  say(world, c, [a, b], "先让阿梨忙完");
  world.queue = world.queue.filter((event) => event.type !== "resident_social" || event.bot === b.id);
  assert.deepEqual(residentInbox(world, b.id)[0]!.heardTurns, [0, 1]);
  await through(world, work.until - 1);
  assert.equal(received.length, 0);
  await through(world, work.until + 1);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0]!.heardTurns, [0, 1]);
  assert.ok(world.townLife.threads[0]!.closedAt! >= work.until);
});

test("WP05 睡眠只留信不唤醒，真实次日醒来与存档恢复后处理", async () => {
  let calls = 0;
  const agent: AgentRunner = async (bot, world, _plan, ctx) => {
    if (ctx.channel === "resident_social") {
      calls++;
      assert.ok(reply(bot, world, ctx, "end_topic").ok);
    }
    return { nextWakeIn: 120 };
  };
  let world = fresh(agent);
  const [a, b] = pair(world);
  world.time = 1320;
  a.position = { map: "house", x: 1, y: 1 };
  b.position = { map: "house", x: 5, y: 5 };
  b.asleep = true;
  say(world, a, [b]);
  assert.equal(world.townLife.socialInbox!.length, 1);
  assert.ok(!world.queue.some((event) => event.type === "resident_social"));
  assert.equal(world.residentSocial.start(b.id), false);
  world = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world, 0)))), { agent });
  assert.equal(world.bots.get(b.id)!.asleep, true);
  assert.equal(world.townLife.socialInbox!.length, 1);
  world.queue = [];
  world.schedule({ type: "daily_tick", at: 1800, day: 2 });
  await world.step();
  assert.equal(calls, 0);
  assert.equal(world.bots.get(b.id)!.asleep, false);
  await world.thinkFor(b.id);
  assert.equal(calls, 1);
  assert.deepEqual(world.userChats, []);
});

test("WP05 自动往返最多四次后冷却，显式结束话题不再唤醒", async () => {
  let calls = 0;
  const world = fresh(async (bot, world, _plan, ctx) => {
    calls++;
    assert.ok(reply(bot, world, ctx).ok);
    return {};
  });
  const [a, b] = pair(world);
  say(world, a, [b]);
  await through(world, 400);
  const thread = world.townLife.threads[0]!;
  assert.equal(calls, MAX_AUTO_REPLIES);
  assert.equal(thread.turns.length, 1 + MAX_AUTO_REPLIES);
  assert.ok(thread.cooldownUntil! > world.time);
  assert.equal(world.queue.length, 0);
  const copy = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world, 0)))), { agent: idle });
  assert.equal(copy.townLife.threads[0]!.cooldownUntil, thread.cooldownUntil);
  assert.ok(!copy.queue.some((event) => event.type === "resident_social"));
  const receipt = world.townLife.socialInbox!.find((entry) => entry.botId === b.id)!;
  assert.ok(executeResidentSocialTool(world, b, [receipt], "end_topic", { thread_id: thread.id }).ok);
  assert.equal(thread.closedAt, world.time);
  assert.deepEqual(world.townLife.socialInbox, []);
  assert.equal(world.residentSocial.start(b.id), false);
});

test("WP05 待处理意图到安全生活边界才交给 Agent，公开状态不暴露收件箱与意图", async () => {
  let context: AgentTurnContext | undefined;
  const world = fresh(async (bot, world, _plan, ctx) => {
    if (ctx.channel === "resident_social") assert.ok(reply(bot, world, ctx, "queue_intent", "浇完这两格再赴约").ok);
    else context = ctx;
    return { nextWakeIn: 120 };
  });
  const [a, b] = pair(world);
  const water = action(world, b, "water");
  say(world, a, [b]);
  await through(world, 361);
  assert.equal(world.townLife.socialIntents!.length, 1);
  assert.equal(context, undefined);
  assert.equal(world.queue.find((event) => event.type === "action_done")?.at, water.until);
  const rendered = toRenderWorld(world).townLife;
  assert.ok(!("socialInbox" in rendered) && !("socialIntents" in rendered));
  await through(world, water.until);
  await world.thinkFor(b.id);
  assert.ok(context);
  assert.match(buildLiveContext(b, world), /浇完这两格再赴约/);
  const id = world.townLife.socialIntents![0]!.id;
  assert.equal(executeTool({world,bot:a,plan:new ActionPlan(world.time)}, "resolve_intent", {action:"drop",id}).ok,false);
  assert.ok(executeTool({world,bot:b,plan:new ActionPlan(world.time)}, "resolve_intent", {action:"finish",id}).ok);
  assert.deepEqual(world.townLife.socialIntents, []);
});

test("结束话题后独立留两项，去重、读档、逐项放下与次日后过期", () => {
  const w = fresh(idle);
  const [a,b] = pair(w);
  say(w,a,[b]);
  const receipts = residentInbox(w,b.id);
  const use = (name:string,text?:string) => executeResidentSocialTool(w,b,receipts,name,{thread_id:receipts[0]!.threadId,text});
  assert.ok(use("end_topic").ok);
  for (const text of ["去查书","回田浇水","去查书"]) assert.ok(use("queue_intent",text).ok);
  assert.equal(use("reply_resident","再聊").ok,false);
  const world = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w,0)))), {agent:idle});
  const bot = world.bots.get(b.id)!;
  const items = world.townLife.socialIntents!;
  assert.equal(items.length,2);
  assert.ok(executeTool({world,bot,plan:new ActionPlan(world.time)},"resolve_intent",{action:"drop",id:items[0]!.id}).ok);
  world.time += 1440;
  assert.match(buildLiveContext(bot,world),/回田浇水/);
  world.time += 1440;
  assert.doesNotMatch(buildLiveContext(bot,world),/回田浇水/);
});

test("WP05 后台等待模型不阻塞世界时钟，与玩家聊天同居民串行且不串信", async () => {
  const entered = latch();
  const release = latch();
  const order: string[] = [];
  let running = 0;
  let maximum = 0;
  const world = fresh(async (bot, world, _plan, ctx) => {
    maximum = Math.max(maximum, ++running);
    try {
      if (ctx.channel === "resident_social") {
        order.push("resident_social");
        entered.release();
        await release.promise;
        assert.ok(reply(bot, world, ctx, "end_topic").ok);
      } else {
        assert.equal(ctx.chatOnly, true);
        order.push("user_chat");
        assert.equal(consumeUnreadUserMessages(world, bot.id).length, 1);
      }
      return {};
    } finally { running--; }
  });
  const [a, b] = pair(world);
  action(world, b, "water", 50);
  say(world, a, [b]);
  await world.step();
  await entered.promise;
  appendUserChat(world, b.id, { text: "玩家私信，不要转给邻居" });
  assert.equal(world.startBackgroundChat(b.id), true);
  assert.equal(world.residentSocial.start(b.id), false);
  world.schedule({ type: "weather_change", at: 365, weather: { ...world.weather } });
  await world.step();
  assert.equal(world.time, 365);
  assert.equal(world.userChats[0]!.delivered, false);
  release.release();
  await world.processUserChatNow(b.id);
  assert.deepEqual(order, ["resident_social", "user_chat"]);
  assert.equal(maximum, 1);
  assert.equal(world.townLife.threads[0]!.turns.length, 1);
  assert.equal(world.userChats.length, 1);
});

test("WP05 模型等待期间后来消息不会被旧回合确认吞掉，保存等待中的收件箱可恢复", async () => {
  const entered = latch();
  const release = latch();
  const world = fresh(async (_bot, _world, _plan, ctx) => {
    assert.equal(ctx.channel, "resident_social");
    entered.release();
    await release.promise;
    return {};
  });
  const [a, b] = pair(world);
  const c = makeBot({ id: "bot_3", persona: { ...persona, name: "阿岚" } });
  world.bots.set(c.id, c);
  say(world, a, [b, c]);
  world.queue = world.queue.filter((event) => event.type !== "resident_social" || event.bot === b.id);
  await world.step();
  await entered.promise;
  say(world, c, [a, b], "再带一把伞");
  const copy = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world, 0)))), { agent: idle });
  assert.deepEqual(residentInbox(copy, b.id)[0]!.heardTurns, [0, 1]);
  assert.ok(copy.queue.some((event) => event.type === "resident_social" && event.bot === b.id));
  release.release();
  await world.residentSocial.wait(b.id);
  assert.deepEqual(residentInbox(world, b.id)[0]!.heardTurns, [1]);
});

test("WP05 旧接话请求不能结束新来话，回复成功后可结束自己刚说完的话题", async () => {
  const entered = latch();
  const release = latch();
  let ended: boolean | undefined;
  const world = fresh(async (bot, world, _plan, ctx) => {
    entered.release();
    await release.promise;
    ended = reply(bot, world, ctx, "end_topic").ok;
    return {};
  });
  const [a, b] = pair(world);
  const c = makeBot({ id: "bot_3", persona: { ...persona, name: "阿岚" } });
  world.bots.set(c.id, c);
  say(world, a, [b, c]);
  world.residentSocial.start(b.id);
  await entered.promise;
  say(world, c, [a, b], "还有一件新事情");
  release.release();
  await world.residentSocial.wait(b.id);
  assert.equal(ended, false);
  assert.equal(world.townLife.threads[0]!.closedAt, undefined);
  assert.deepEqual(residentInbox(world, b.id)[0]!.heardTurns, [1]);
  const messages = structuredClone(residentInbox(world, b.id));
  assert.ok(executeResidentSocialTool(world, b, messages, "reply_resident", { thread_id: "thread_1", text: "好的，下次再聊" }).ok);
  assert.ok(executeResidentSocialTool(world, b, messages, "end_topic", { thread_id: "thread_1" }).ok);
});

test("WP05 回复已发出但本轮未结束时读档，不残留回执阻塞下一次预规划", async () => {
  const replied = latch();
  const release = latch();
  let turns = 0;
  const runner = makeAgentRunner({ llm: async (_request, ctx) => {
    if (++turns === 1) return { content: null, toolCalls: [{ id: "reply", name: "reply_resident",
      arguments: { thread_id: ctx.socialMessages![0]!.threadId, text: "听到了" } }] };
    replied.release();
    await release.promise;
    return { content: null, toolCalls: [{ id: "done", name: "done", arguments: {} }] };
  } });
  const world = fresh(runner);
  const [a, b] = pair(world);
  action(world, b, "water", 35);
  world.schedule({ type: "wakeup", bot: b.id, at: 400 });
  say(world, a, [b]);
  world.residentSocial.start(b.id);
  await replied.promise;
  try {
    assert.equal(world.townLife.threads[0]!.turns.at(-1)!.speakerId, b.id);
    const saved = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
    const copy = new GameWorld(deserializeWorld(saved), { agent: runner, lookaheadMinutes: 15 });
    copy.queue = copy.queue.filter((event) => (event.type === "action_done" || event.type === "wakeup") && event.bot === b.id);
    assert.ok(!copy.townLife.socialInbox!.some((message) => message.botId === b.id));
    assert.equal(copy.nextStepAt, 385);
  } finally {
    release.release();
    await world.residentSocial.wait(b.id);
  }
});

test("WP05 HTTP 与 SSE 接话等待时继续播放，暂停期间玩家来信不滞留", { timeout: 9000 }, async () => {
  const entered = latch();
  const release = latch();
  let calls = 0;
  let chatCalls = 0;
  const runner = makeAgentRunner({ llm: async (_request, ctx) => {
    if (ctx.chatOnly) {
      return { content: null, toolCalls: [++chatCalls === 1
        ? { id: "user-reply", name: "reply_user", arguments: { text: "收到了，暂停时也能回复你。" } }
        : { id: "user-done", name: "done", arguments: {} }] };
    }
    assert.equal(ctx.channel, "resident_social");
    if (++calls === 1) {
      entered.release();
      await release.promise;
      return { content: null, toolCalls: [{ id: "end", name: "end_topic", arguments: { thread_id: "thread_1" } }] };
    }
    return { content: null, toolCalls: [{ id: "done", name: "done", arguments: {} }] };
  } });
  const server = await startServer({ port: 0, live: false, startPaused: true, speed: 200, agent: runner });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const stream = subscribeTimeline(address.port);
  const world = getState()!.world;
  const a = world.bots.get("bot_1")!;
  const b = makeBot({ id: "bot_2", persona: { ...persona, name: "阿梨" } });
  b.position = { ...a.position };
  world.bots.set(b.id, b);
  world.queue = [];
  world.npcs.clear();
  const water = action(world, b, "water", 120);
  say(world, a, [b]);
  world.schedule({ type: "weather_change", at: 365, weather: { ...world.weather } });
  try {
    assert.equal((await requestLocal(address.port, "/api/start", "POST")).status, 200);
    await entered.promise;
    const frame = await stream.next((frame) => frame.time >= 365 && frame.thinking === false);
    assert.ok(frame.time < water.until);
    await requestLocal(address.port, "/api/pause", "POST");
    const state = JSON.parse((await requestLocal(address.port, "/api/state")).body);
    assert.equal(state.thinking, false);
    assert.ok(state.thinkingBots.includes(b.id));
    assert.equal(state.bots.find((entry: { id: string }) => entry.id === b.id).activity, "浇水");
    assert.ok(!("socialInbox" in state.townLife) && !("socialIntents" in state.townLife));
    assert.equal(world.userChats.length, 0);
    assert.ok(world.queue.some((event) => event.type === "action_done" && event.action === water));
    assert.equal((await requestLocal(address.port, "/api/chat", "POST", { botId: b.id, text: "暂停时的玩家来信" })).status, 202);
    assert.equal(chatCalls, 0);
    release.release();
    await world.residentSocial.wait(b.id);
    const chat = JSON.parse((await requestLocal(address.port, `/api/chat?botId=${b.id}`)).body);
    assert.equal(chat.messages.length, 2);
    assert.equal(chat.messages[0].delivered, true);
    assert.equal(chat.messages[1].text, "收到了，暂停时也能回复你。");
    assert.equal(getState()!.running, false);
    assert.equal(chatCalls, 2);
    assert.equal(calls, 2);
    assert.equal(world.activeAgentBots.size, 0);
    assert.equal(world.thinkingBots.size, 0);
    assert.ok(world.townLife.threads[0]!.closedAt !== undefined);
  } finally {
    release.release();
    await world.residentSocial.wait(b.id);
    stream.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("WP05 模型等待后对方走远仍可远程回话，本人入睡时不发话；旧档缺少社交字段正常运行", async () => {
  const world = fresh();
  const [a, b] = pair(world);
  say(world, a, [b]);
  const messages = structuredClone(residentInbox(world, b.id));
  a.position = { map: "town", x: 25, y: 12 };
  b.asleep = true;
  assert.equal(residentSocialMode(world, b), "sleep");
  assert.equal(executeResidentSocialTool(world, b, messages, "reply_resident", { thread_id: "thread_1", text: "等我" }).ok, false);
  assert.equal(world.townLife.threads[0]!.turns.length, 1);
  b.asleep = false;
  assert.equal(executeResidentSocialTool(world, b, messages, "reply_resident", { thread_id: "thread_1", text: "等我" }).ok, true);
  assert.equal(world.townLife.threads[0]!.turns.length, 2);
  const saved = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
  delete saved.world.townLife.socialInbox;
  delete saved.world.townLife.socialIntents;
  saved.world.queue = [];
  const old = new GameWorld(deserializeWorld(saved), { agent: idle });
  assert.deepEqual(residentInbox(old, b.id), []);
  assert.deepEqual(old.userChats, []);
});

test("同场对话与跨地图传话按交付位置标记，换图不改历史", () => {
  const w = fresh();
  const [a,b] = pair(w);
  a.position = { map:"farm",x:22,y:16 };
  b.position = { map:"lake",x:28,y:19 };
  say(w,a,[b],"湖边见","remote1");
  b.position = { ...a.position };
  say(w,b,[a],"到了！","local1");
  const lines = toRenderWorld(w).recentDialogues;
  assert.equal(lines.find(l => l.text==="湖边见")?.remote,true);
  const nearby = lines.find(l => l.text==="到了！");
  assert.ok(nearby && !nearby.remote);
});

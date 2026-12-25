import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as flush, setTimeout as delay } from "node:timers/promises";
import { buildContext } from "../agent/context.ts";
import { makeAgentRunner, type AgentCaller } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { makeHybridLLM } from "../ai/hybrid-llm.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, DAY_END, GameWorld, type AgentRunner } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { toRenderWorld, type RenderWorld } from "../render/export-state.ts";
import { getState, startServer } from "../server/web.ts";
import type { LLMResponse } from "../ai/llm.ts";
import type { Action } from "../types.ts";
import { requestLocal } from "./http.ts";

const persona = { name: "小满", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const fresh = () => makeWorld({ botPersona: persona });
const idle = async () => ({ nextWakeIn: 120 });
const roundTrip = (world: GameWorld) => deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
const response = (name: string, args: Record<string, unknown> = {}): LLMResponse => ({
  content: null, toolCalls: [{ id: "test", name, arguments: args }],
});

test("22:00 日记含同刻收成与对话；双人约定可完成，读档和 HTTP HUD 均可用", async () => {
  const raw = fresh();
  const a = raw.bots.get("bot_1")!;
  const b = makeBot({ id: "bot_2", persona: { ...persona, name: "阿梨" } });
  raw.bots.set(b.id, b);
  raw.queue = [{ type: "day_end", at: DAY_END, day: 1 }];
  const phrase = "一起去河湾钓鱼";
  const world = new GameWorld(raw, {
    agent: async (bot, w, plan) => {
      const ctx = { bot, world: w, plan };
      assert.equal(executeTool(ctx, "talk", { to: [b.id], text: phrase, commitment: phrase, due_days: 1.5 }).ok, false);
      assert.equal(executeTool(ctx, "talk", { to: [b.id], text: phrase, commitment: phrase }).ok, true);
      return idle();
    },
  });
  await world.thinkFor(a.id);
  assert.deepEqual(a.commitments.slice(), []); // 检查此刻快照；说出口才成立，而不是排期时。
  await world.step();
  assert.deepEqual(a.commitments[0], {
    id: b.commitments[0]!.id, withId: b.id, withName: b.name, text: phrase, createdDay: 1, dueDay: 3, done: false,
  });
  assert.equal(b.commitments[0]!.withId, a.id);
  const liveCommitments = () => executeTool({ bot: a, world, plan: new ActionPlan(world.time) }, "look", {}).openCommitments;
  assert.match(String(liveCommitments()), /一起去河湾钓鱼/);
  assert.doesNotMatch(a.dayFrozenPrefix!.text, /一起去河湾钓鱼/);
  world.cancelWakeups(a.id);
  world.schedule({ at: DAY_END, type: "action_done", bot: a.id, action: {
    type: "harvest", startedAt: DAY_END - 1, until: DAY_END, energyCost: 0, desc: "收获北边田 1 格",
    args: { gained: { 防风草: 2 } },
  } });
  while (a.diary.length === 0) assert.ok(await world.step());
  assert.equal(world.time, DAY_END);
  assert.equal(a.diary[0]!.text, `收获北边田 1 格，收成 防风草×2；我说：「${phrase}」。`);
  assert.match(a.diary[0]!.events!.at(-1)!, /^23:59 .*防风草×2/);
  assert.match(b.diary[0]!.text, /小满说/);
  await world.step();
  assert.equal(world.day, 2);
  assert.match(buildContext(a, world), /【本周日记】[\s\S]*防风草×2/);
  assert.match(a.dayFrozenPrefix!.text, /【未完约定】[\s\S]*一起去河湾钓鱼/);

  const copy = roundTrip(world);
  assert.deepEqual(copy.bots.get(a.id)!.diary, a.diary);
  assert.deepEqual(copy.bots.get(b.id)!.commitments, b.commitments);
  world.day = a.commitments[0]!.dueDay;
  assert.doesNotMatch(String(liveCommitments()), /已逾期/);
  world.day++;
  assert.match(String(liveCommitments()), /\[已逾期\]/);
  const ctx = { bot: a, world, plan: new ActionPlan(world.time) };
  const id = a.commitments[0]!.id;
  const done = executeTool(ctx, "complete_commitment", { id });
  assert.equal(done.ok, true);
  assert.equal(done.time_cost_minutes, 0);
  assert.equal(executeTool(ctx, "complete_commitment", { id }).ok, false);
  assert.match(a.memory.at(-1)!.text, /完成了与阿梨的约定/);
  assert.equal(world.logs.at(-1)!.text, a.memory.at(-1)!.text);
  assert.deepEqual(liveCommitments(), []);
  assert.equal(roundTrip(world).bots.get(a.id)!.commitments[0]!.done, true);

  const gate = Promise.withResolvers<void>();
  const server = await startServer({ port: 0, live: false, speed: 24, agent: async () => {
    await gate.promise;
    return idle();
  } });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await requestLocal(address.port, "/api/pause", "POST");
    getState()!.world = world;
    const result = await requestLocal(address.port, "/api/state");
    assert.equal(result.status, 200);
    const state: RenderWorld & { speed: number } = JSON.parse(result.body);
    assert.equal(state.speed, 24);
    assert.deepEqual(state.bots[0]!.diary, [{ day: 1, text: a.diary[0]!.text }]);
    assert.deepEqual(state.bots[0]!.commitments, [{ id, withName: b.name, text: phrase, dueDay: 3, done: true }]);
    assert.deepEqual(state.thinkingBots, []);
  } finally {
    gate.resolve();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("旧存档补齐记忆字段；日记回调在收工使用，完整归档、上下文保留本周、HUD 5 篇", async () => {
  const payload = serializeWorld(fresh());
  delete payload.world.bots[0]!.diary;
  delete payload.world.bots[0]!.commitments;
  const raw = deserializeWorld(payload);
  const bot = raw.bots.get("bot_1")!;
  assert.deepEqual(bot.diary, []);
  assert.deepEqual(bot.commitments, []);
  bot.diary = Array.from({ length: 30 }, (_, i) => ({ day: i + 1, season: "spring", text: `往事 #${i + 1}。` }));
  raw.day = 31;
  raw.time = 30 * 1440 + DAY_END - 1;
  raw.queue = [{ at: raw.time + 1, type: "day_end", day: raw.day }];
  const world = new GameWorld(raw, { agent: idle, diaryWriter: async (draft, resident) => {
    assert.equal(draft.day, 31);
    assert.equal(resident.id, bot.id);
    return "今天的风很柔和。";
  } });
  await world.step();
  assert.equal(bot.diary.length, 31);
  assert.equal(bot.diary[0]!.day, 1);
  assert.equal(bot.diary.at(-1)!.text, "今天的风很柔和。");
  const prompt = buildContext(bot, world);
  assert.match(prompt, /往事 #29。/);
  assert.doesNotMatch(prompt, /往事 #28。/);
  assert.deepEqual(toRenderWorld(world).bots[0]!.diary.map((entry) => entry.day), [27, 28, 29, 30, 31]);
});

test("正式唤醒保留同批剩余调用，含出行和收尾，不额外问模型",async()=>{
  let requests=0;
  const agent=makeAgentRunner({llm:async()=>{
    assert.equal(++requests,1);
    return {content:null,toolCalls:[response("see"),response("go",{place:"town"}),response("done",{next_wake_in:17})]
      .map((r,i)=>({...r.toolCalls[0]!,id:String(i)}))};
  }});
  const world=new GameWorld(fresh(),{agent});
  const copy=world.decisionView(), bot=world.bots.get("bot_1")!;
  const intent=await agent.draft!(copy.bots.get(bot.id)!,copy,new ActionPlan(world.time,240),{},()=>false);
  assert.ok(intent);
  assert.equal(bot.position.map,"farm");
  const plan=new ActionPlan(world.time,240);
  assert.equal((await intent(world,bot,plan)).nextWakeIn,17);
  assert.equal(bot.position.map,"town");
  assert.equal(requests,1);
});

test("付款草稿取消不扣钱，正式转账不打断井下队友",async()=>{
  const {survey,settle}=await import("../core/shallow.ts");
  const raw=fresh();
  const peer=makeBot({id:"bot_2",persona:{...persona,name:"阿梨"}});
  raw.bots.set(peer.id,peer);
  const transfer=response("transfer_gold",{target:peer.id,amount:460,operation_id:"布款"});
  const calls=[transfer,transfer,response("done")];
  const agent=makeAgentRunner({llm:async()=>calls.shift()??response("done")});
  const w=new GameWorld(raw,{agent});
  const bot=w.bots.get("bot_1")!;
  const zone=w.townLife.shallow!;
  const {cycle,revision}=survey(zone,peer);
  assert.ok(settle(zone,peer,{choice:"enter",cycle,revision},w.time).summary);
  const miner=structuredClone(zone.miners[peer.id]);
  const start=peer.wallet;
  bot.wallet=500;
  for(const cancel of [true,false]){
    let cancelled=false;
    const copy=w.decisionView();
    const intent=await agent.draft!(copy.bots.get(bot.id)!,copy,new ActionPlan(w.time,240),{},()=>cancelled);
    assert.ok(intent);
    assert.equal(bot.wallet,500);
    assert.equal(w.townLife.goldReceipts?.length??0,0);
    cancelled=cancel;
    await intent(w,bot,new ActionPlan(w.time,240));
    assert.equal(bot.wallet,cancel?500:40);
    assert.equal(peer.wallet,start+(cancel?0:460));
    assert.deepEqual(zone.miners[peer.id],miner);
  }
});

test("两人争收：另一人已收走时保留独立钓鱼步骤",async()=>{
  const raw=fresh();
  const peer=makeBot({id:"bot_2",persona:{...persona,name:"阿梨"}});
  raw.bots.set(peer.id,peer);
  raw.farm.plots=[{id:"p0",x:20,y:12,area:"north_field",tilled:true,wateredToday:false,
    crop:{id:"parsnip",stage:4,daysWatered:5,plantedAt:0}}];
  const harvest={area:"north_field",count:1};
  const calls=[response("harvest",harvest),response("fish",{spot:"lake_pier"}),response("done")];
  const agent=makeAgentRunner({llm:async()=>calls.shift()??response("done")});
  const world=new GameWorld(raw,{agent});
  const bot=world.bots.get("bot_1")!;
  const copy=world.decisionView();
  const intent=await agent.draft!(copy.bots.get(bot.id)!,copy,new ActionPlan(world.time,480),{},()=>false);
  assert.ok(intent);
  assert.ok(executeTool({world,bot:peer,plan:new ActionPlan(world.time,480)},"harvest",harvest).ok);
  const plan=new ActionPlan(world.time,480);
  await intent(world,bot,plan);
  assert.equal(plan.actions.filter(a=>a.type==="harvest").length,0);
  assert.equal(plan.actions.filter(a=>a.type==="fish").length,1);
});

test("草稿采购预算不足仍按原意出行，余额充足只扣一次",async()=>{
  for(const funds of [0,500]){
    const calls=[response("shop",{action:"buy",item:"面包",count:1}),response("go",{place:"town"}),response("done")];
    const agent=makeAgentRunner({llm:async()=>calls.shift()!});
    const world=new GameWorld(fresh(),{agent});
    const bot=world.bots.get("bot_1")!;
    const copy=world.decisionView();
    const intent=await agent.draft!(copy.bots.get(bot.id)!,copy,new ActionPlan(world.time,240),{},()=>false);
    assert.ok(intent);
    assert.equal(copy.bots.get(bot.id)!.wallet,bot.wallet-20);
    bot.wallet=funds;
    const plan=new ActionPlan(world.time,240);
    const result=await intent(world,bot,plan);
    await intent(world,bot,plan);
    assert.equal(bot.position.map,"town");
    assert.equal(!!result.recovery,!funds);
    assert.equal(bot.wallet,funds?480:0);
    assert.equal(plan.actions.filter(a=>a.type==="shop").length,funds?1:0);
  }
});

test("投料草稿锁定预演那台炉，队友抢先投料不换炉",async()=>{
  const raw=fresh();
  const bot=raw.bots.get("bot_1")!;
  bot.position={map:"farm",x:22,y:12};
  bot.bag=[{id:"copper_ore",name:"铜矿石",kind:"mineral",count:60},
    {id:"stone",name:"石头",kind:"material",count:60},{id:"coal",name:"煤炭",kind:"material",count:30}];
  const load={action:"load",target:"熔炉",item:"铜矿石"};
  let calls=0;
  const agent=makeAgentRunner({llm:async()=>++calls===1?response("craft",load):response("done")});
  const world=new GameWorld(raw,{agent});
  const plan=new ActionPlan(world.time,480);
  for(let i=0;i<2;i++){
    const made=executeTool({world,bot,plan},"craft",{action:"make",item:"熔炉"});
    assert.ok(made.ok,String(made.error));
  }
  const copy=world.decisionView();
  const intent=await agent.draft!(copy.bots.get(bot.id)!,copy,new ActionPlan(world.time,240),{},()=>false);
  assert.ok(intent);
  assert.ok(executeTool({world,bot,plan},"craft",load).ok);
  const bag=structuredClone(bot.bag);
  const outcome=await intent(world,bot,new ActionPlan(world.time,240));
  assert.equal(outcome.recovery,true);
  assert.deepEqual(bot.bag,bag);
  assert.equal(world.farm.machines!.filter(m=>m.job).length,1);
});

test("行动草稿只补原格，重复提交、切档与跨日均不二次结算",async()=>{
  for(const mode of ["partial","cancel","day","batch"]){
    const raw=fresh();
    raw.bots.set("other",makeBot({id:"other",persona:{...persona,name:"阿梨"}}));
    const bot=raw.bots.get("bot_1")!;
    bot.position={map:"farm",x:22,y:12};
    bot.bag=[{id:"parsnip",name:"防风草种子",count:3,kind:"seed"}];
    raw.farm.plots=Array.from({length:3},(_,i)=>({id:"p"+i,x:20+i,y:12,area:"north_field",tilled:true,wateredToday:false}));
    let calls=0,cancel=false;
    const sow={area:"north_field",seed:"防风草种子",count:2};
    const agent=makeAgentRunner({llm:async()=>++calls===1?(mode==="batch"?response("farm",{steps:[{action:"plant",...sow}]}):response("plant",sow)):response("done")});
    const w=new GameWorld(raw,{agent});
    const copy=w.decisionView();
    const intent=await agent.draft!(copy.bots.get(bot.id)!,copy,new ActionPlan(w.time,240),{},()=>cancel);
    assert.ok(intent);
    assert.equal(bot.bag[0]!.count,3);
    assert.equal(w.farm.plots.filter(p=>p.crop).length,0);
    const chosen=copy.farm.plots.filter(p=>p.crop);
    assert.equal(chosen.length,2);
    w.farm.plots.find(p=>p.id===chosen[0]!.id)!.crop={...chosen[0]!.crop!,id:"potato"};
    w.farm.publicTreasury=321;
    if(mode==="cancel")cancel=true;
    if(mode==="day")w.day++;
    await intent(w,bot,new ActionPlan(w.time,240));
    const saved=JSON.stringify(serializeWorld(w).world);
    await intent(w,bot,new ActionPlan(w.time,240));
    assert.equal(JSON.stringify(serializeWorld(w).world),saved);
    assert.equal(w.farm.publicTreasury,321);
    const committed=mode==="partial"||mode==="batch";
    assert.equal(bot.bag[0]!.count,committed?2:3);
    assert.deepEqual(w.farm.plots.filter(p=>p.crop?.id==="parsnip").map(p=>p.id),committed?[chosen[1]!.id]:[]);
  }
});

test("明确取消的旧任务不阻塞正式唤醒，迟交不清新任务状态",async()=>{
  const raw=fresh();
  raw.queue=[{type:"wakeup",bot:"bot_1",at:400}];
  const old=Promise.withResolvers<string>(),live=Promise.withResolvers<void>();
  let started=false;
  const agent:AgentRunner=async (bot,w)=>{
    started=true;
    w.thinkingBots.add(bot.id);
    await live.promise;
    w.thinkingBots.delete(bot.id);
    return {nextWakeIn:20};
  };
  agent.prepare=async()=>old.promise;
  agent.draft=async()=>{await old.promise;return undefined;};
  const w=new GameWorld(raw,{agent,lookaheadMinutes:20});
  await w.step();
  const turn=w.step();
  await flush();
  w.discardPrefetch("bot_1");
  await flush();
  assert.ok(started);
  old.resolve("late");
  await flush();
  assert.ok(w.thinkingBots.has("bot_1"));
  live.resolve();
  await turn;
  assert.equal(w.time,400);
});

test("双人空闲同时预想，迟交停表，按人仅执行一次",async()=>{
  const raw=fresh();
  raw.bots.set("bot_2",makeBot({id:"bot_2",persona:{...persona,name:"阿梨"}}));
  raw.queue=[...raw.bots.keys()].map(bot=>({type:"wakeup" as const,bot,at:400}));
  const gate=Promise.withResolvers<void>();
  const started:string[]=[],used:string[]=[];
  const agent:AgentRunner=async(bot,w,p,ctx)=>{
    assert.equal(ctx.prepared,bot.id);
    used.push(bot.id);
    return {nextWakeIn:90};
  };
  agent.prepare=async bot=>{started.push(bot.id);await gate.promise;return bot.id};
  const w=new GameWorld(raw,{agent,lookaheadMinutes:20});
  await w.step();
  await flush();
  assert.equal(w.time,380);
  assert.deepEqual(started.sort(),["bot_1","bot_2"]);
  const step=w.step();
  await flush();
  assert.equal(w.time,400);
  assert.deepEqual(used,[]);
  gate.resolve();
  await step;
  assert.deepEqual(used.sort(),started);
  assert.equal(w.time,400);
});

for (const timing of ["ready", "late", "interrupted"] as const) {
  test(`15 分钟预想：${timing}，行动与模型并行，唤醒串行应用`, async () => {
    const raw = fresh();
    const bot = raw.bots.get("bot_1")!;
    const action: Action = { type: "water", startedAt: 360, until: 395, energyCost: 0, desc: "给北边田浇水" };
    raw.queue = [{ at: 395, type: "action_done", bot: bot.id, action }, { at: 400, type: "wakeup", bot: bot.id }];
    if (timing === "interrupted") raw.queue.push({ at: 390, type: "crisis", bot: bot.id, reason: "下冰雹" });
    const gate = Promise.withResolvers<LLMResponse>();
    let calls = 0, concurrent = 0, maxConcurrent = 0;
    const world = new GameWorld(raw, { lookaheadMinutes: 15, agent: makeAgentRunner({
      llm: async (_request, ctx) => {
        calls++;
        maxConcurrent = Math.max(maxConcurrent, ++concurrent);
        try {
          if (calls === 1) {
            assert.notEqual(ctx.bot, bot);
            assert.equal(ctx.world.time, 400);
            return await gate.promise;
          }
          assert.equal(ctx.bot, bot);
          return response("done", { summary: "重新想过了", next_wake_in: 23 });
        } finally {
          concurrent--;
        }
      },
    }) });
    await world.step();
    assert.equal(world.time, 385);
    assert.equal(bot.currentAction, action);
    assert.equal(world.plan, null);
    assert.deepEqual(toRenderWorld(world).thinkingBots, [bot.id]);
    if (timing === "interrupted") await world.step();
    await world.step();
    assert.equal(world.time, 395);
    assert.equal(bot.currentAction, undefined);
    assert.equal(calls, 1);
    if (timing === "ready") {
      gate.resolve(response("done", { summary: "已经想好了", next_wake_in: 17 }));
      await flush();
      assert.deepEqual(toRenderWorld(world).thinkingBots, []);
    }
    const wake = world.step();
    if (timing !== "ready") {
      await flush();
      assert.equal(world.time, 400);
      assert.ok(world.plan);
      assert.equal(calls, 1);
      gate.resolve(response("done", { summary: "已经想好了", next_wake_in: 17 }));
    }
    await wake;
    assert.equal(world.time, 400);
    assert.equal(maxConcurrent, 1);
    assert.equal(calls, timing === "interrupted" ? 2 : 1);
    assert.equal(bot.nextWakeAt, timing === "interrupted" ? 423 : 417);
    assert.ok(!world.logs.some(entry => /重新想过了|已经想好了/.test(entry.text)));
    assert.deepEqual(toRenderWorld(world).thinkingBots, []);
  });
}

test("Live Web 按配置节奏推进已提交动作，超时才在唤醒点冻结", { timeout: 6000 }, async () => {
  const gate = Promise.withResolvers<LLMResponse>();
  let prefetchAt: number | undefined;
  const model = makeAgentRunner({ llm: async () => {
    prefetchAt ??= getState()!.world.time;
    return gate.promise;
  } });
  const agent: AgentRunner = async (bot, world, plan, ctx) => {
    if (world.time === 360) {
      plan.push({ type: "water", minutes: 35, desc: "给北边田浇水" });
      return { nextWakeIn: 5 };
    }
    return model(bot, world, plan, ctx);
  };
  agent.prepare = model.prepare;
  const server = await startServer({ port: 0, live: true, speed: 20, agent });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const port = address.port;
    const snapshot = async (): Promise<RenderWorld & { speed: number }> =>
      JSON.parse((await requestLocal(port, "/api/state")).body);
    const seek = async (predicate: (state: RenderWorld) => boolean) => {
      for (let i = 0; i < 160; i++) {
        const state = await snapshot();
        if (predicate(state)) return state;
        await delay(20);
      }
      assert.fail("没有观察到预期的游戏时钟状态");
    };
    const active = await seek((state) => state.thinkingBots.length > 0 && state.time < 395);
    assert.equal(active.speed, 20);
    assert.equal(active.bots[0]!.activity, "浇水");
    assert.equal(prefetchAt, 360); // 20 倍速提前 120 分钟，最早从首轮排完动作开始。
    assert.ok(active.time >= prefetchAt);
    const deadline = await seek((state) => state.time === 400);
    assert.deepEqual(deadline.thinkingBots, ["bot_1"]);
    await delay(80);
    assert.equal((await snapshot()).time, deadline.time);
    await requestLocal(port, "/api/pause", "POST");
    gate.resolve(response("done"));
    assert.deepEqual((await seek((state) => state.thinkingBots.length === 0)).thinkingBots, []);
  } finally {
    gate.resolve(response("done"));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Hybrid 只把独处的常规农活交给规则；晨间、附近居民/NPC、逾期、出门和错误恢复走真实模型", async () => {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const field = { id: "nf_0", area: "north_field" as const, x: 20, y: 12, tilled: true, wateredToday: false, crop: { id: "parsnip", stage: 0, daysWatered: 0, plantedAt: 0 } };
  world.farm.plots = [field];
  const real: AgentCaller = async () => response("done");
  const fallback = makeFarmerLLM();
  const hybrid = makeHybridLLM({ llm: real, fallback });
  const choose = async (recovery = false) => (await hybrid({ messages: [], tools: [] },
    { world, bot, plan: new ActionPlan(world.time), recovery })).toolCalls[0]!.name;
  assert.equal(await choose(), "done");
  world.time += 60;
  assert.equal(await choose(), "water");
  assert.equal(await choose(true), "done");
  const peer = makeBot({ id: "peer", persona: { ...persona, name: "邻居" } });
  world.bots.set(peer.id, peer);
  assert.equal(await choose(), "done");
  world.bots.delete(peer.id);
  const npc = [...world.npcs.values()][0]!;
  npc.position = { ...bot.position };
  npc.currentAction = undefined;
  assert.equal(await choose(), "done");
  world.npcs.delete(npc.id);
  bot.commitments.push({ id: "c", withId: peer.id, withName: peer.name, text: "一起钓鱼", dueDay: 1, createdDay: 1, done: false });
  world.day = 2;
  assert.equal(await choose(), "done");
  bot.commitments[0]!.done = true;
  bot.position.map = "town";
  assert.equal(await choose(), "done");
  bot.position.map = "farm";
  field.wateredToday = true;
  assert.equal(await choose(), "done"); // 没种子，规则下一步要离开农场买种子。
});

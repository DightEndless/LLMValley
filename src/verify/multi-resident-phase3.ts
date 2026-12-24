import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLiveContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { observeSharedActivityAction, sharedActivitiesFor } from "../core/shared-activities.ts";
import { bagCapacity } from "../core/inventory.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { WENDY_MEDICINES, buildMedicineStack } from "../core/culinary.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import type { Bot, SharedActivity } from "../types.ts";

const makePersona = (name: string) => ({
  name,
  background: `${name}住在拉拉米山谷`,
  traits: ["温和"],
  speechStyle: "简短",
  likes: ["面包"],
  dislikes: [],
});

const silentOpts: WorldOptions = {
  agent: async () => ({ nextWakeIn: 720 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
  lookaheadMinutes: 0,
};

function freshTwo(): [GameWorld, Bot, Bot] {
  const data = makeWorld({ botPersona: makePersona("甲") });
  data.queue = [];
  data.npcs.clear();
  const b2 = makeBot({ id: "bot_2", persona: makePersona("乙") });
  data.bots.set(b2.id, b2);
  for (const bot of data.bots.values()) {
    bot.position = { map: "farm", x: 22, y: 12 };
    bot.bag = [];
  }
  const world = new GameWorld(data, silentOpts);
  return [world, world.bots.get("bot_1")!, world.bots.get("bot_2")!];
}

test("批购按整单预算，超限或数量无效不截断、不花钱",()=>{
  const [world,bot]=freshTwo();
  const plan=new ActionPlan(world.time,240), wallet=bot.wallet;
  const buy=(max_gold:number,items=[{item:"面包",count:2}])=>executeTool({world,bot,plan},"visit",{place:"shop_general",action:"buy",items,max_gold});
  assert.equal(buy(39).ok,false);
  assert.equal(buy(500,[{item:"面包",count:0}]).ok,false);
  assert.equal(buy(500,Array(13).fill({item:"面包",count:1})).ok,false);
  assert.equal(bot.wallet,wallet);
  assert.equal(plan.cursor,world.time);
  const r=buy(40);
  assert.ok(r.ok,JSON.stringify(r));
  assert.equal(bot.wallet,wallet-40);
});

test("混种清单逐步结算与单步相同，缺种保留前缀",()=>{
  function run(batch:boolean,short:boolean){
    const [world,bot]=freshTwo();
    world.farm.plots=Array.from({length:4},(_,i)=>({id:"fn"+i,x:20+i,y:12,area:"north_field",tilled:true,wateredToday:false}));
    bot.bag=[{id:"parsnip",name:"防风草种子",kind:"seed",count:2},{id:"potato",name:"土豆种子",kind:"seed",count:short?1:2}];
    const plan=new ActionPlan(world.time,240);
    const ctx={world,bot,plan};
    const area="north_field";
    const steps=[{action:"plant",area,count:2,seed:"防风草种子"},{action:"plant",area,count:2,seed:"土豆种子"},{action:"water",area,count:4}];
    if(batch){
      const r=executeTool(ctx,"farm",{steps});
      assert.equal(r.ok,!short,JSON.stringify(r));
      if(short)assert.equal(r.failedStep,2);
    }else for(const {action,...args} of steps.slice(0,short?2:3))assert.ok(executeTool(ctx,action,args).ok);
    return {energy:bot.energy,cash:bot.wallet,bag:bot.bag,plots:world.farm.plots,cursor:plan.cursor};
  }
  for(const short of [false,true])assert.deepEqual(run(true,short),run(false,short));
});

function cmd(world: GameWorld, bot: Bot, args: Record<string, unknown>, expectOk = true) {
  const res = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "shared_activity", args);
  assert.equal(res.ok, expectOk, JSON.stringify(res));
  return res;
}

function agree(world: GameWorld, activity: SharedActivity): void {
  for (const id of activity.participants) {
    if (activity.responses[id]?.status !== "accepted") {
      cmd(world, world.bots.get(id)!, { action: "accept", id: activity.id, revision: activity.revision });
    }
  }
  assert.equal(activity.status, "accepted");
  cmd(world, world.bots.get(activity.proposerId)!, { action: "schedule", id: activity.id, revision: activity.revision });
  assert.equal(activity.status, "scheduled");
}

function runAction(world: GameWorld, bot: Bot, tool: string, args: Record<string, unknown>) {
  const plan = new ActionPlan(world.time, 720);
  const res = executeTool({ world, bot, plan }, tool, args);
  assert.equal(res.ok, true, `${tool}: ${JSON.stringify(res)}`);
  for (const action of plan.actions) {
    action.position ??= { ...bot.position };
    world.schedule({ type: "action_done", bot: bot.id, at: action.until, action });
  }
  return plan.actions.at(-1)!;
}

async function through(world: GameWorld, targetTime: number): Promise<void> {
  world.schedule({ type: "weather_change", at: targetTime, weather: { ...world.weather } });
  let steps = 0;
  while (world.queue[0] && world.queue[0].at <= targetTime) {
    assert.ok(++steps < 3000, "事件循环超限");
    await world.step();
  }
}

test("预约为双方提前唤醒并预留路程，取消后恢复计划窗口", () => {
  const [w,a,b] = freshTwo();
  const t = w.time;
  for (const bot of [a,b]) w.schedule({type:"wakeup",bot:bot.id,at:t+180});
  const {map,x,y} = FISHING_SPOTS.find(s => s.id === "lake_pier")!;
  cmd(w,a,{action:"propose",kind:"fishing",title:"赴约",participants:[b.id],position:{map,x,y},starts_at:t+120,ends_at:t+240});
  const act = w.townLife.sharedActivities![0]!;
  agree(w,act);
  for (const bot of [a,b]) {
    assert.ok(bot.nextWakeAt > t && bot.nextWakeAt < t+115);
    assert.equal(w.decisionPlan(t,bot).hardEnd, bot.nextWakeAt);
  }
  cmd(w,a,{action:"cancel",id:act.id,revision:act.revision});
  assert.ok(w.decisionPlan(t,a).hardEnd > t+120);
});

for (const kind of ["meal", "fishing"] as const) {
  test(`错峰到场不能拼成共同经历：${kind}`, async () => {
    const [w, a, b] = freshTwo();
    const { map, x, y } = FISHING_SPOTS.find(s => s.id === "lake_pier")!;
    const [here, away] = kind === "meal" ? [a.position, {map,x,y}] : [{map,x,y}, a.position];
    a.position = b.position = here;
    for (const bot of [a,b]) bot.bag = [itemStack(catalogItem("bread")!, 1)];
    const t = w.time;
    cmd(w,a,{ action:"propose", kind, title:"错峰", participants:[b.id], position:here, starts_at:t+5, ends_at:t+305 });
    const act = w.townLife.sharedActivities![0]!;
    agree(w,act);
    b.position = away;
    await through(w,t+10);
    const perform = (bot: Bot) => kind === "meal" ? runAction(w,bot,"eat",{item:"面包"})
      : runAction(w,bot,"fish",{spot:"lake_pier",depth:"shallow",technique:"steady"});
    perform(a);
    await through(w,t+150);
    a.position = away;
    await through(w,t+155);
    b.position = here;
    perform(b);
    await through(w,t+305);
    assert.equal(act.status,"missed");
  });
}

test("阶段三-1：共餐须在约定地点各自实际进食；仅送饭、仅一人吃、异地进食、满包拒收、婉拒均按实记录", async () => {
  // 1A：甲带两份面包，送乙一份后两人在约定地各自吃下 -> 共同用餐完成
  const [world, a, b] = freshTwo();
  a.bag = [itemStack(catalogItem("bread")!, 2)];
  cmd(world, a, {
    action: "propose",
    kind: "meal",
    title: "农院午饭",
    participants: [a.id, b.id],
    position: a.position,
    starts_at: world.time,
    ends_at: world.time + 60,
  });
  const meal = world.townLife.sharedActivities!.at(-1)!;
  assert.deepEqual(meal.objectives.map((o) => [o.botId, o.action, o.count]), [[a.id, "eat", 1], [b.id, "eat", 1]]);
  agree(world, meal);
  await through(world, world.time);
  assert.equal(meal.status, "active");

  // 仅赠送不进食：不完工
  const giftAct = runAction(world, a, "give", { to: b.id, item: "面包", count: 1 });
  await through(world, giftAct.until);
  assert.equal(b.bag.find((i) => i.id === "bread")?.count, 1);
  assert.equal(meal.status, "active");
  assert.deepEqual(meal.objectives.map((o) => o.done), [0, 0]);

  // 甲先吃，乙还没吃：不完工
  const eatA = runAction(world, a, "eat", { item: "面包" });
  await through(world, eatA.until);
  assert.equal(meal.status, "active");
  assert.deepEqual(meal.objectives.map((o) => o.done), [1, 0]);

  // 乙在约定地吃下自己收到的面包 -> 正式完成
  const eatB = runAction(world, b, "eat", { item: "面包" });
  await through(world, eatB.until);
  assert.equal(meal.status, "completed");
  assert.deepEqual(meal.objectives.map((o) => o.done), [1, 1]);
  assert.ok(meal.outcomeDetails?.some((d) => d.botId === a.id && d.action === "eat"));
  assert.ok(meal.outcomeDetails?.some((d) => d.botId === b.id && d.action === "eat"));
  assert.ok(
    a.residentRelationships?.[b.id]?.experiences.some((e) => e.observation.includes("各自实际进食")),
    "甲关系记录应记住真实共餐",
  );

  // 1B：仅一人吃 + 另一人在异地吃 + 吃药均不算约定地点共餐；到期按实记录谁吃了谁没吃，绝不替对方消耗食物
  const [w2, a2, b2] = freshTwo();
  const medDef = WENDY_MEDICINES[0]!;
  a2.bag = [itemStack(catalogItem("bread")!, 2)];
  b2.bag = [itemStack(catalogItem("bread")!, 1), buildMedicineStack(medDef, 1)];
  cmd(w2, a2, {
    action: "propose",
    kind: "meal",
    title: "傍晚小聚吃饭",
    participants: [a2.id, b2.id],
    position: a2.position,
    starts_at: w2.time,
    ends_at: w2.time + 40,
  });
  const m2 = w2.townLife.sharedActivities!.at(-1)!;
  agree(w2, m2);
  await through(w2, w2.time);

  // 乙服药不算进食
  const medAct = runAction(w2, b2, "eat", { item: medDef.name });
  await through(w2, medAct.until);
  assert.equal(m2.objectives[1]!.done, 0, "服用药剂不得算作共餐进食");

  // 乙走到远处独自吃面包也不算在约定地点共餐
  b2.position = { map: "town", x: 12, y: 12 };
  const farEat = runAction(w2, b2, "eat", { item: "面包" });
  await through(w2, farEat.until);
  assert.equal(m2.objectives[1]!.done, 0, "异地进食不得计入约定地点共餐");

  // 甲在约定地点吃了 1 份，还剩 1 份（未被替乙消耗）
  const eatA2 = runAction(w2, a2, "eat", { item: "面包" });
  await through(w2, eatA2.until);
  await through(w2, m2.endsAt);
  assert.equal(m2.status, "missed");
  assert.equal(a2.bag.find((i) => i.id === "bread")?.count, 1, "未替乙消耗甲的另一份食物");
  const obsA2 = a2.residentRelationships?.[b2.id]?.experiences.at(-1)?.observation ?? "";
  assert.match(obsA2, /我已实际进食/);
  assert.match(obsA2, /乙未进食/);

  // 1C：乙背包满导致送饭被拒 + 乙婉拒共餐不转 missed
  const [w3, a3, b3] = freshTwo();
  a3.bag = [itemStack(catalogItem("bread")!, 2)];
  for (let i = 0; i < bagCapacity(b3); i++) b3.bag.push({ id: `junk_${i}`, name: `杂物${i}`, kind: "forage", count: 1 });
  const giveFail = executeTool({ world: w3, bot: a3, plan: new ActionPlan(w3.time, 60) }, "give", { to: b3.id, item: "面包", count: 1 });
  assert.equal(giveFail.ok, false);
  assert.equal(a3.bag[0]!.count, 2);

  cmd(w3, a3, {
    action: "propose",
    kind: "meal",
    title: "婉拒的饭局",
    participants: [a3.id, b3.id],
    position: a3.position,
    starts_at: w3.time,
    ends_at: w3.time + 20,
  });
  const m3 = w3.townLife.sharedActivities!.at(-1)!;
  cmd(w3, b3, { action: "decline", id: m3.id, revision: 1, reason: "刚吃饱了" });
  await through(w3, m3.endsAt + 5);
  assert.equal(m3.status, "declined");
});

test("阶段三-2：共同劳动支持播种、采集、加工不同工序分工，且单次物理产出跨目标与跨活动不重复记账", async () => {
  // 2A：甲播种 3 格防风草 + 乙浇水 3 格（不同工序协作）
  const [world, a, b] = freshTwo();
  world.farm.plots = [0, 1, 2].map((i) => ({
    id: `p3_plot_${i}`,
    x: 21 + i,
    y: 12,
    area: "north_field",
    tilled: true,
    wateredToday: false,
  }));
  a.bag = [{ id: "parsnip", name: "防风草种子", kind: "seed", count: 3 }];

  cmd(world, a, {
    action: "propose",
    kind: "labor",
    title: "春耕播种与浇水",
    participants: [a.id, b.id],
    position: a.position,
    starts_at: world.time,
    ends_at: world.time + 120,
    objectives: [
      { bot_id: a.id, action: "plant", item: "parsnip", count: 3 },
      { bot_id: b.id, action: "water", item: "parsnip", count: 3 },
    ],
  });
  const farmLabor = world.townLife.sharedActivities!.at(-1)!;
  agree(world, farmLabor);
  await through(world, world.time);

  // 额外手工注入一个并发 active 活动索取同一播种结果 -> 验证全局池防止跨活动重复记账
  const shadow: SharedActivity = {
    ...structuredClone(farmLabor),
    id: "shadow_labor_no_double_count",
    status: "active",
    objectives: [{ botId: a.id, action: "plant", item: "parsnip", count: 3, done: 0, evidence: [] }],
    observed: [],
  };
  world.townLife.sharedActivities!.push(shadow);

  const plantAct = runAction(world, a, "plant", { area: "north_field", seed: "防风草种子", count: 3 });
  await through(world, plantAct.until);
  assert.equal(farmLabor.objectives[0]!.done, 3);
  assert.equal(shadow.objectives[0]!.done, 0, "同一次播种结果不能在两个活动间重复记账");
  observeSharedActivityAction(world, a, plantAct);
  assert.equal(farmLabor.objectives[0]!.done, 3);

  const waterAct = runAction(world, b, "water", { area: "north_field", count: 3 });
  await through(world, waterAct.until);
  assert.equal(farmLabor.status, "completed");

  // 2B：甲去森林采集 + 乙往熔炉投料加工（forage + craft）
  const [w2, fa, fb] = freshTwo();
  const berryNode = RESOURCE_NODES.find((n) => n.action === "forage" && n.id === "berry_thicket")!;
  w2.farm.machines = [{ id: "furnace_1", kind: "furnace", location: "house" }];
  fb.bag = [itemStack(catalogItem("copper_ore")!, 5), itemStack(catalogItem("wood")!, 2)];

  cmd(w2, fa, {
    action: "propose",
    kind: "labor",
    title: "林间采果与熔炉炼铜",
    participants: [fa.id, fb.id],
    position: fa.position,
    starts_at: w2.time,
    ends_at: w2.time + 180,
    objectives: [
      { bot_id: fa.id, action: "forage", item: berryNode.item.id, count: 1 },
      { bot_id: fb.id, action: "craft", item: "copper_ore", count: 1 },
    ],
  });
  const mixLabor = w2.townLife.sharedActivities!.at(-1)!;
  agree(w2, mixLabor);
  await through(w2, w2.time);

  // 甲在森林完成真实采集（产物在 action_done 时由 finishGathering 入包）
  fa.position = { map: berryNode.map, x: berryNode.x, y: berryNode.y };
  const forageAct = runAction(w2, fa, "forage", { node: berryNode.id });
  await through(w2, forageAct.until);
  assert.equal(mixLabor.objectives[0]!.done, 1, "森林采集完成后应真实入账");
  assert.equal(mixLabor.status, "active");

  // 乙在农舍向熔炉投料（craft action="load"）
  const loadAct = runAction(w2, fb, "craft", { action: "load", item: "铜矿石", target: "furnace_1" });
  await through(w2, loadAct.until);
  assert.equal(mixLabor.objectives[1]!.done, 1, "机器投料加工完成后应真实入账");
  assert.equal(mixLabor.status, "completed");
});

test("阶段三-3：结伴垂钓区分到场、各自垂钓与各自收获；没钓到鱼不算爽约，未下竿则按失约处理", async () => {
  const [world, a, b] = freshTwo();
  const pier = FISHING_SPOTS.find((s) => s.id === "lake_pier")!;
  a.position = { map: pier.map, x: pier.x, y: pier.y };
  b.position = { map: pier.map, x: pier.x, y: pier.y };

  cmd(world, a, {
    action: "propose",
    kind: "fishing",
    title: "林荫栈桥结伴钓鱼",
    participants: [a.id, b.id],
    position: { map: pier.map, x: pier.x, y: pier.y },
    starts_at: world.time,
    ends_at: world.time + 180,
  });
  const trip = world.townLife.sharedActivities!.at(-1)!;
  assert.deepEqual(trip.objectives.map((o) => [o.botId, o.action, o.count]), [[a.id, "fish", 1], [b.id, "fish", 1]]);
  agree(world, trip);
  await through(world, world.time);

  // 甲、乙各自真实抛竿；即使随机结果出现空手收竿或脱钩，都属于真实履约完成
  const fishA = runAction(world, a, "fish", { spot: "lake_pier", depth: "shallow", technique: "steady" });
  const fishB = runAction(world, b, "fish", { spot: "lake_pier", depth: "deep", technique: "quick" });
  await through(world, Math.max(fishA.until, fishB.until));

  assert.equal(trip.status, "completed", "双方真实下竿垂钓后应完工，不因未钓到鱼判爽约");
  assert.ok(trip.arrivedAt[a.id] !== undefined && trip.arrivedAt[b.id] !== undefined);
  assert.equal(trip.outcomeDetails?.filter((d) => d.action === "fish").length, 2);
  assert.ok(
    a.residentRelationships?.[b.id]?.experiences.some((e) => e.observation.includes("没钓到鱼也不算爽约")),
  );

  // 对比：仅一人下竿、另一人只到场不抛竿 -> 不能判完成，到期记为 missed
  const [w2, a2, b2] = freshTwo();
  a2.position = { map: pier.map, x: pier.x, y: pier.y };
  b2.position = { map: pier.map, x: pier.x, y: pier.y };
  cmd(w2, a2, {
    action: "propose",
    kind: "fishing",
    title: "只来了一半的垂钓",
    participants: [a2.id, b2.id],
    position: { map: pier.map, x: pier.x, y: pier.y },
    starts_at: w2.time,
    ends_at: w2.time + 90,
  });
  const trip2 = w2.townLife.sharedActivities!.at(-1)!;
  agree(w2, trip2);
  await through(w2, w2.time);
  const onlyA = runAction(w2, a2, "fish", { spot: "lake_pier" });
  await through(w2, onlyA.until);
  assert.equal(trip2.status, "active");
  await through(w2, trip2.endsAt);
  assert.equal(trip2.status, "missed");
});

test("阶段三-4：居民关怀基于现场观察或今日告知，不开放远程偷看私人数值，保留拒绝权并支持存读档", async () => {
  const [world, a, b] = freshTwo();
  b.hp = 30;
  b.position = { map: "house", x: 10, y: 10 }; // 与甲在不同地图

  // 4A：异图/远距看不到乙的私人状态，也不能凭空远程提关怀
  const farCtx = buildLiveContext(a, world);
  assert.doesNotMatch(farCtx, /受伤|气色|现场观察/);
  assert.match(farCtx, /【附近的人】暂时没有/);
  const farLook = executeTool({ world, bot: a, plan: new ActionPlan(world.time, 60) }, "look", {});
  assert.equal(JSON.stringify(farLook.social).includes("visibleCue"), false);
  cmd(world, a, {
    action: "propose",
    kind: "care",
    title: "凭空远程关怀",
    participants: [a.id, b.id],
    position: b.position,
    starts_at: world.time,
    ends_at: world.time + 40,
  }, false);

  // 4B：走进同一现场 -> 仅露出粗粒度定性观察，不泄露精确数值 30；可据此发起送餐关怀，且乙有拒绝权
  b.position = { map: "farm", x: 23, y: 12 };
  const nearCtx = buildLiveContext(a, world);
  assert.match(nearCtx, /现场观察：看起来气色不太好、有些受伤/);
  assert.doesNotMatch(nearCtx, /乙.*30/);

  // 关怀拒绝：乙婉拒探望 -> 停在 declined，尊重界限，不覆写 missed
  cmd(world, a, {
    action: "propose",
    kind: "care",
    title: "想陪你休息一会儿",
    participants: [a.id, b.id],
    position: a.position,
    starts_at: world.time,
    ends_at: world.time + 30,
  });
  const declinedCare = world.townLife.sharedActivities!.at(-1)!;
  cmd(world, b, { action: "decline", id: declinedCare.id, revision: 1, reason: "我想自己静一静" });
  await through(world, declinedCare.endsAt + 5);
  assert.equal(declinedCare.status, "declined");
  assert.ok(
    a.residentRelationships?.[b.id]?.experiences.some((e) => e.observation.includes("尊重对方婉拒关怀")),
  );

  // 4C：今日对话主动告知后，即使乙回了农舍，甲仍可提出送餐关怀并真实送达（不替乙进食/治疗）
  world.townLife.threads.push({
    id: "thread_help_today",
    participants: [a.id, b.id],
    turns: [{ at: world.time, speakerId: b.id, text: "我刚从矿洞出来有点受伤，先回屋歇会儿", tone: "neutral", map: "farm" }],
  });
  b.position = { map: "house", x: 10, y: 10 };
  a.bag = [itemStack(catalogItem("bread")!, 1)];
  cmd(world, a, {
    action: "propose",
    kind: "care",
    title: "给乙送一份热面包",
    participants: [a.id, b.id],
    position: b.position,
    starts_at: world.time,
    ends_at: world.time + 60,
    objectives: [
      { bot_id: a.id, action: "give", item: "bread", with_id: b.id, count: 1 },
      { bot_id: b.id, action: "receive", item: "bread", with_id: a.id, count: 1 },
    ],
  });
  const mealCare = world.townLife.sharedActivities!.at(-1)!;
  agree(world, mealCare);
  await through(world, world.time);

  // 存读档往返后继续执行送餐关怀
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), silentOpts);
  const ra = reloaded.bots.get("bot_1")!;
  const rb = reloaded.bots.get("bot_2")!;
  ra.position = { map: "house", x: 10, y: 10 };
  const hpBefore = rb.hp;
  const hungerBefore = rb.hunger;
  const giveCare = runAction(reloaded, ra, "give", { to: rb.id, item: "面包", count: 1 });
  await through(reloaded, giveCare.until);

  const afterCare = sharedActivitiesFor(reloaded, ra.id).find((x) => x.id === mealCare.id)!;
  assert.equal(afterCare.status, "completed");
  assert.equal(rb.bag.find((i) => i.id === "bread")?.count, 1);
  assert.equal(rb.hp, hpBefore, "送餐关怀不得直接替对方治疗或吃药");
  assert.equal(rb.hunger, hungerBefore, "送餐关怀不得直接替对方进食");
});

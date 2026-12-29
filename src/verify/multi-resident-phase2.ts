import assert from "node:assert/strict";
import { test } from "node:test";
import { draftDiary } from "../core/diary.ts";
import { socialFacts } from "../core/resident-social.ts";
import { normalizePantry } from "../core/culinary.ts";
import { harvestForecast } from "../core/crop-forecast.ts";
import { buildLiveContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { ensureAutomation } from "../core/automation.ts";
import { captureDayPrefix } from "../core/day-prefix.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { PUBLIC_TREASURY_OWNER, publicTreasuryBalance } from "../core/public-treasury.ts";
import { projectResources } from "../core/resource-timeline.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { TOWN_PROJECTS, ensureTownProjects, isProjectCompleted } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { cropById } from "../data/game-data.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack, resourceItem } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const makePersona = (name: string) => ({
  name,
  background: `${name}住在拉拉米山谷`,
  traits: ["细心"],
  speechStyle: "简短",
  likes: ["咖啡"],
  dislikes: [],
});

const silentOpts: WorldOptions = {
  agent: async () => ({ nextWakeIn: 300 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
  lookaheadMinutes: 0,
};

function makeTwoResidentWorld(opts: WorldOptions = silentOpts): GameWorld {
  const base = makeWorld({ botPersona: makePersona("甲") });
  const bot2 = makeBot({ id: "bot_2", persona: makePersona("乙"), startX: 28, startY: 12 });
  base.bots.set(bot2.id, bot2);
  base.queue.push({ at: base.time, type: "wakeup", bot: bot2.id });
  return new GameWorld(base, opts);
}

async function advanceUntil(world: GameWorld, targetTime: number): Promise<void> {
  while (world.queue.length && world.queue[0]!.at <= targetTime) {
    assert.ok(await world.step());
  }
}

async function advanceToNextDay(world: GameWorld): Promise<void> {
  const startDay = world.day;
  while (world.day === startDay) {
    assert.ok(await world.step());
  }
  assert.equal(world.day, startDay + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("三人同种出货按个人和公账分堆，读档过夜独立到账", async () => {
  const world = makeTwoResidentWorld();
  world.bots.set("bot_3", makeBot({ id: "bot_3", persona: makePersona("丙"), startX: 29, startY: 12 }));
  for (const [index, bot] of [...world.bots.values()].entries()) {
    bot.wallet = 100;
    bot.bag = [{ id: "parsnip", name: "防风草", kind: "crop", count: index + 1 }];
    const result = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "ship",
      { item: "防风草", account: [undefined, "personal", "public"][index] });
    assert.ok(result.ok, JSON.stringify(result));
    assert.equal(bot.wallet, 100);
  }
  assert.equal(world.farm.storage.length, 3);
  const loaded = new GameWorld(deserializeWorld(serializeWorld(world)), silentOpts);
  await advanceToNextDay(loaded);
  const price = cropById("parsnip")!.cropSellPrice;
  assert.deepEqual([...loaded.bots.values()].map(bot => bot.wallet), [100 + price, 100 + 2 * price, 100]);
  assert.equal(publicTreasuryBalance(loaded), 3 * price);
  for(const bot of loaded.bots.values()){
    const rows=loaded.townLife.walletLedger?.filter(r=>r.botId===bot.id && r.day===loaded.day) ?? [];
    assert.equal(100+rows.reduce((sum,r)=>sum+r.delta,0),bot.wallet);
  }
  assert.equal(loaded.farm.publicLedger?.reduce((sum,r)=>sum+r.amount,0),3*price);
});

test("离线双人连续七天：核对每日资金、预决策与独占停表",async t=>{
  for(const reuse of [false,true]){
    let calls=0, repeated=0, exclusive=0, turns=0, used=0;
    const discarded:Record<string,number>={};
    const agent:WorldOptions["agent"]=async(bot,w,plan,ctx)=>{
      if(ctx.chatOnly)return {nextWakeIn:180};
      turns++;
      if(ctx.prepared)ctx.onPrepared?.(true);
      const pay=executeTool({world:w,bot,plan},"transfer_gold",{
        target:bot.id==="bot_1"?"bot_2":"bot_1",amount:1,operation_id:bot.id+"-"+w.time});
      assert.ok(pay.ok);
      const cook=(p:ActionPlan)=>executeTool({world:w,bot,plan:p},"craft",{action:"cook",item:"清蒸蛤蜊"});
      const first=cook(plan);
      const second=cook(reuse?plan:new ActionPlan(w.time));
      assert.ok(!first.ok && first.error===second.error);
      if(!second.reused)repeated++;
      calls+=3;
      return {nextWakeIn:180};
    };
    agent.prepare=async bot=>bot.id;
    const opts:WorldOptions={...silentOpts,agent,lookaheadMinutes:60,onDecision:e=>{
      if(e.phase==="discard")discarded[String(e.reason)]=(discarded[String(e.reason)]??0)+1;
      if(e.phase==="use")used++;
      if(e.type!=="stop")return;
      const spans=e.spans as {start:number;end:number}[];
      const edges=spans.flatMap(s=>[s.start,s.end]).sort((a,b)=>a-b);
      edges.slice(1).forEach((end,i)=>{
        const start=edges[i]!;
        if(spans.filter(s=>s.start<=start && s.end>=end).length===1)exclusive+=end-start;
      });
    }};
    let world=makeTwoResidentWorld(opts);
    world.farm.pantry=normalizePantry({salt:1});
    for(const b of world.bots.values()){b.wallet=500;b.bag=[resourceItem("clam",1).item];}
    for(let day=1;day<=7;day++){
      const opening=new Map([...world.bots].map(([id,b])=>[id,b.wallet]));
      await advanceToNextDay(world);
      for(const [id,b] of world.bots){
        const rows=world.townLife.walletLedger!.filter(r=>r.botId===id && r.day===day);
        assert.equal(opening.get(id)!+rows.reduce((n,r)=>n+r.delta,0),b.wallet);
      }
      if(day===4)world=new GameWorld(deserializeWorld(serializeWorld(world)),opts);
    }
    t.diagnostic(JSON.stringify({reuse,calls,turns,repeatPer100:repeated*100/calls,used,discarded,exclusiveMs:exclusive}));
    assert.ok(calls>=100);
    assert.equal(repeated,reuse?0:turns);
  }
});

test("异地转账：余额不足、重载重试和同额新付款", () => {
  let world = makeTwoResidentWorld();
  const transfer = (operation_id: string) => executeTool({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 60) },
    "transfer_gold", { target: "bot_2", amount: 460, operation_id });
  const payer = world.bots.get("bot_1")!;
  const receiver = world.bots.get("bot_2")!;
  receiver.asleep = true;
  receiver.wallet = 0;
  payer.wallet = 297;
  assert.match(String(transfer("a").error), /163/);
  assert.equal(payer.wallet, 297);
  assert.deepEqual(socialFacts(world,receiver).今日金币交接,[]);
  assert.match(draftDiary(world,payer).text,/460G未完成/);
  assert.doesNotMatch(draftDiary(world,receiver).text,/460G/);
  payer.wallet = 920;
  assert.equal(transfer("a").ok, false);
  assert.ok(transfer("b").ok);
  assert.equal(receiver.asleep, true);
  world = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), silentOpts);
  assert.ok(transfer("b").ok);
  assert.equal(world.bots.get("bot_2")!.wallet, 460);
  assert.deepEqual(socialFacts(world,world.bots.get("bot_2")!).今日金币交接,["已收到甲的460G"]);
  assert.match(draftDiary(world,world.bots.get("bot_2")!).text,/已收到甲的460G/);
  assert.match(buildLiveContext(world.bots.get("bot_1")!,world),/已付给乙460G/);
  assert.ok(transfer("c").ok);
  assert.equal(world.bots.get("bot_2")!.wallet, 920);
  assert.equal(world.bots.get("bot_1")!.wallet, 0);
});

test("春21每人一信，跨季预测与实际枯萎、温室结算一致", async () => {
  let world = makeTwoResidentWorld();
  while (world.day < 21) await advanceToNextDay(world);
  const letters = () => world.mailbox?.filter(m => m.fromId === "farm_calendar").map(m => m.recipient);
  assert.deepEqual(letters(), [...world.bots.keys()]);
  world = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))),silentOpts);
  while (world.day < 27) await advanceToNextDay(world);
  world.farm.plots = [1,2,3].map(x => ({id:"forecast"+x,area:"free",x,y:8,tilled:true,wateredToday:true}));
  const [last, late, indoor] = world.farm.plots;
  const days = cropById("parsnip")!.growDays;
  for (const p of [last!,late!,indoor!]) {
    delete p.fertilizer;
    p.crop = {id:"parsnip",plantedAt:world.time,stage:3,daysWatered:days-(p===last?1:2)};
    p.wateredToday = true;
  }
  indoor!.map = "farm_greenhouse";
  assert.match(harvestForecast(world,"parsnip",last!),/春28日/);
  assert.match(harvestForecast(world,"parsnip",late!),/来不及成熟/);
  assert.match(harvestForecast(world,"parsnip",indoor!),/夏1日/);
  await advanceToNextDay(world);
  assert.equal(last!.crop?.stage,4);
  late!.wateredToday = indoor!.wateredToday = true;
  const resident = world.bots.get("bot_1")!;
  resident.personalGoal = {title:"第一茬",next:"明早看防风草",startedDay:1,updatedDay:28};
  await advanceToNextDay(world);
  assert.equal(late!.crop,undefined);
  assert.match(buildLiveContext(resident,world),/第一茬.*明早看防风草/);
  assert.equal(resident.personalGoal.updatedDay,28);
  assert.equal(indoor!.crop?.stage,4);
  assert.deepEqual(letters(), [...world.bots.keys()]);
});

test("缺一只蛤蜊时复用失败，取物后同轮恢复", () => {
  const world = makeTwoResidentWorld();
  const bot = world.bots.get("bot_1")!;
  world.farm.pantry = normalizePantry({salt:1});
  bot.bag = [resourceItem("clam",1).item];
  world.farm.chest = [resourceItem("clam",1).item];
  const ctx = {world,bot,plan:new ActionPlan(world.time,300)};
  const cook = () => executeTool(ctx,"craft",{action:"cook",item:"清蒸蛤蜊"});
  const first = cook();
  assert.equal(first.ok,false);
  assert.match(String(first.hint),/储物箱（需先取） 蛤蜊×1/);
  assert.equal(cook().reused,true);
  assert.equal(ctx.plan.actions.length,0);
  assert.ok(executeTool(ctx,"take",{item:"蛤蜊",count:1}).ok);
  const result = cook();
  assert.ok(result.ok,JSON.stringify(result));
});

function prepLighthouseMissingTwoCopper(world: GameWorld): void {
  const state = ensureTownProjects(world);
  const def = TOWN_PROJECTS.find((p) => p.id === "rebuild_lighthouse")!;
  state.discoveredProjects = ["rebuild_lighthouse"];
  const prog = state.projects.rebuild_lighthouse;
  for (const r of def.requirements) {
    prog.contributed[r.id] = r.id === "copper_bar" ? r.need - 2 : r.need;
  }
  prog.goldContributed = 0;
  prog.contributedBy = {};
  prog.goldBy = {};
}

test("阶段二-1：多居民农场公账承载自动化维护费与自动出货结算；不足停机不扣私款，手动/旧档/单人兼容", async () => {
  const world = makeTwoResidentWorld();
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = world.bots.get("bot_2")!;
  bot1.wallet = 0;
  bot2.wallet = 1000;

  // 配置 1 级自动化调度中枢（日维护 25G）+ 自动直出货 + 两台已完成炼制铁锭的熔炉
  const auto = ensureAutomation(world);
  auto.siloBuilt = true;
  auto.siloTier = 1;
  auto.hubLevel = 1;
  auto.outputMode = "shipping_bin";
  world.farm.machines = [
    {
      id: "m_1",
      kind: "furnace",
      location: "workshop",
      job: { inputName: "铁矿石", output: itemStack(catalogItem("iron_bar")!, 1), readyDay: 2 },
    },
    {
      id: "m_2",
      kind: "furnace",
      location: "workshop",
      job: { inputName: "铁矿石", output: itemStack(catalogItem("iron_bar")!, 1), readyDay: 2 },
    },
  ];
  const ironPrice = itemSellPrice(itemStack(catalogItem("iron_bar")!, 1));

  // 1A：公账为 0G 时跨入第 2 天 -> 自动化停机并提示补足公账，绝不扣除乙的 1,000 G 私人钱包
  await advanceToNextDay(world);
  assert.equal(auto.lastReport?.ran, false);
  assert.match(auto.lastReport?.pausedReason ?? "", /公共账户余额不足/);
  assert.match(auto.lastReport?.pausedReason ?? "", /25 G/);
  assert.equal(bot1.wallet, 0, "公账不足不得扣甲私款");
  assert.equal(bot2.wallet, 1000, "公账不足不得扣乙私款");
  assert.equal(publicTreasuryBalance(world), 0);
  assert.equal(world.farm.storage.length, 0);

  // 1B：乙自愿向公共账户捐入 25 G（通过 visit place="公共账户"）
  const donateRes = executeTool(
    { world, bot: bot2, plan: new ActionPlan(world.time, 120) },
    "visit",
    { place: "公共账户", action: "donate", count: 25 },
  );
  assert.equal(donateRes.ok, true, JSON.stringify(donateRes));
  assert.equal(bot2.wallet, 975);
  assert.equal(publicTreasuryBalance(world), 25);

  // 同时验证手动出货（甲投防风草）和旧档在途带个人 ownerId 物品（乙的木材）仍结算给对应个人
  const parsnipPrice = cropById("parsnip")!.cropSellPrice;
  bot1.bag = [{ id: "parsnip", name: "防风草", kind: "crop", count: 1 }];
  assert.equal(
    executeTool({ world, bot: bot1, plan: new ActionPlan(world.time, 120) }, "ship", { item: "防风草", count: 1 }).ok,
    true,
  );
  const legacyWood = { id: "wood", name: "木材", kind: "material" as const, count: 1, ownerId: "bot_2" };
  const woodPrice = itemSellPrice(legacyWood);
  world.farm.storage.push(legacyWood);

  // 跨入第 3 天：
  //  - 06:00 自动化先扣除公账 25 G（25 -> 0），把 2 块铁锭以 PUBLIC_TREASURY_OWNER 自动投进出货箱
  //  - 紧接着 06:00 统一结算：甲的防风草入甲私款、旧档显式乙的木材入乙私款、2 块自动出货铁锭（350 G）入公账
  await advanceToNextDay(world);
  assert.equal(auto.lastReport?.ran, true);
  assert.equal(auto.lastReport?.upkeepPaid, 25);
  assert.equal(publicTreasuryBalance(world), ironPrice * 2, "2 块自动出货铁锭应全部结算入公账（350 G）");
  assert.equal(bot1.wallet, parsnipPrice, "甲仅收到本人手动出货的防风草，不得拿走自动出货铁锭");
  assert.equal(bot2.wallet, 975 + woodPrice, "乙仅收到旧档显式归属自己的木材，私款不受自动出货干扰");
  assert.equal(world.farm.storage.length, 0);
  const autoSettledItem = world.farm.lastShippingReport?.items.find((i) => i.id === "iron_bar");
  assert.equal(autoSettledItem?.ownerId, PUBLIC_TREASURY_OWNER);
  assert.equal(autoSettledItem?.subtotal, ironPrice * 2);
  // 自动出货图鉴收录不错误写进甲的个人记忆
  assert.equal(bot1.memory.some((m) => m.text.includes("图鉴新收录") && m.text.includes("铁锭")), false);

  // 跨入第 4 天：公账充足（350 G >= 25 G），直接从公账扣今日 25 G 维护费，两人私款不变
  const bot1BeforeDay4 = bot1.wallet;
  const bot2BeforeDay4 = bot2.wallet;
  await advanceToNextDay(world);
  assert.equal(bot1.wallet, bot1BeforeDay4, "第 4 天维护不得扣甲私款");
  assert.equal(bot2.wallet, bot2BeforeDay4, "第 4 天维护不得扣乙私款");
  assert.equal(publicTreasuryBalance(world), ironPrice * 2 - 25);
  assert.equal(auto.lastReport?.ran, true);

  // 1C：单居民世界沿用原个人钱包直扣与个人出货归属（兼容单人体验）
  const solo = new GameWorld(makeWorld({ botPersona: makePersona("独行") }), silentOpts);
  const soloBot = solo.bots.get("bot_1")!;
  soloBot.wallet = 100;
  const soloAuto = ensureAutomation(solo);
  soloAuto.siloBuilt = true;
  soloAuto.hubLevel = 1;
  soloAuto.outputMode = "shipping_bin";
  solo.farm.machines = [
    {
      id: "sm_1",
      kind: "furnace",
      location: "workshop",
      job: { inputName: "铁矿石", output: itemStack(catalogItem("iron_bar")!, 1), readyDay: 2 },
    },
  ];
  await advanceToNextDay(solo);
  assert.equal(soloAuto.lastReport?.ran, true);
  assert.equal(soloBot.wallet, 100 - 25 + ironPrice, "单居民自动化维护扣本人钱包且自动出货归本人");
  assert.equal(solo.farm.lastShippingReport?.items[0]?.ownerId, "bot_1");
  assert.equal(publicTreasuryBalance(solo), 0);
});

test("镇建整单：旧进度抵扣，公账明确授权，缺料不扣", () => {
  const world = makeTwoResidentWorld({agent: async () => ({ nextWakeIn: 300 })});
  prepLighthouseMissingTwoCopper(world);
  const bot = world.bots.get("bot_1")!;
  const progress = ensureTownProjects(world).projects.rebuild_lighthouse;
  progress.goldContributed = 3000;
  progress.goldBy = {bot_2:3000};
  world.farm.publicTreasury = 8000;
  bot.wallet = 200;
  bot.bag = [itemStack(catalogItem("copper_bar")!,1)];
  const pay = (item?:string) => executeTool({world,bot,plan:new ActionPlan(world.time,240)}, "visit",{place:"老灯塔",action:"contribute",item});
  assert.equal(pay("公账").ok,false);
  assert.equal(bot.bag[0]?.count,1);
  world.farm.chest = [itemStack(catalogItem("copper_bar")!,1)];
  assert.equal(pay().ok,false);
  assert.equal(pay("铜锭").ok,false);
  assert.equal(publicTreasuryBalance(world),8000);
  assert.ok(pay("公账").ok);
  assert.equal(world.farm.chest.length,0);
  assert.equal(bot.bag.length,0);
  assert.equal(bot.wallet,200);
  assert.equal(publicTreasuryBalance(world),6000);
  assert.equal(progress.goldContributed,10000);
  assert.equal(progress.goldBy.bot_2,3000);
  assert.equal(pay("公账").ok,false);
});

test("阶段二-3：自愿赠金与公账捐款的校验、延迟结算、中断/离开退款与存读档兼容", async () => {
  const world = makeTwoResidentWorld({
    agent: async (bot, w, plan) => {
      if (bot.id === "bot_1") {
        const res = executeTool({ world: w, bot, plan }, "give", { to: "bot_2", gold: 250 });
        assert.equal(res.ok, true, JSON.stringify(res));
      }
      return { nextWakeIn: 300 };
    },
    weatherRoller: () => ({ type: "sunny", temp: 18 }),
    lookaheadMinutes: 0,
  });
  const b1 = world.bots.get("bot_1")!;
  const b2 = world.bots.get("bot_2")!;
  b1.wallet = 500;
  b2.wallet = 100;
  b1.position = { map: "farm", x: 27, y: 12 };
  b2.position = { map: "farm", x: 28, y: 12 };

  // 非法参数与边界拒绝（0/负数/小数/超余额/自己/NPC）
  for (const bad of [
    { to: "bot_2", gold: 0 },
    { to: "bot_2", gold: -10 },
    { to: "bot_2", gold: 12.5 },
    { to: "bot_2", gold: 999 },
    { to: "bot_1", gold: 10 },
    { to: "npc_01", gold: 10 },
    { to: "npc_01", item: "金币", count: 10 },
  ]) {
    const res = executeTool({ world, bot: b1, plan: new ActionPlan(world.time, 60) }, "give", bad);
    assert.equal(res.ok, false, `应拒绝非法赠金: ${JSON.stringify(bad)}`);
  }
  assert.equal(b1.wallet, 500);
  assert.equal(b2.wallet, 100);

  // 首个动作当场开始，双边立即落账。
  await world.thinkFor("bot_1");
  assert.equal(projectResources(world, world.time).bots.get("bot_1")?.wallet, 250);
  assert.equal(b2.wallet, 350);
  await advanceUntil(world, world.time + 2);
  assert.equal(b1.wallet, 250);
  assert.equal(b2.wallet, 350);
  assert.ok(world.townLife.relationshipFacts?.some((f) => f.text.includes("自愿当面赠予") && f.text.includes("250 G")));
  assert.ok(b2.memory.some((m) => m.text.includes("250 G")));

  // 中断退款：赠金排期后被打断，全额原路退还
  const interruptWorld = makeTwoResidentWorld({
    agent: async (bot, w, plan) => {
      if (bot.id === "bot_1") {
        plan.push({type:"idle",minutes:2,desc:"等候"});
        assert.equal(executeTool({ world: w, bot, plan }, "give", { to: "bot_2", item: "金币", count: 100 }).ok, true);
      }
      return { nextWakeIn: 300 };
    },
    weatherRoller: () => ({ type: "sunny", temp: 18 }),
    lookaheadMinutes: 0,
  });
  const ib1 = interruptWorld.bots.get("bot_1")!;
  const ib2 = interruptWorld.bots.get("bot_2")!;
  ib1.wallet = 300;
  ib2.wallet = 50;
  ib1.position = { map: "farm", x: 27, y: 12 };
  ib2.position = { map: "farm", x: 28, y: 12 };
  await interruptWorld.thinkFor("bot_1");
  const giftEv = interruptWorld.queue.find(
    (e) => e.type === "action_done" && e.action.interaction?.kind === "resident-gold-gift",
  )!;
  assert.equal(giftEv.type, "action_done");
  giftEv.action.interrupted = true;
  await advanceUntil(interruptWorld, giftEv.at + 1);
  assert.equal(ib1.wallet, 300, "赠金中断应全额退还");
  assert.equal(ib2.wallet, 50, "赠金中断接收方不应入账");

  // 公账捐款中断退款 + 快捷别名 visit(place="出货箱", action="donate") + 非法捐款拒绝
  assert.equal(
    executeTool({ world, bot: b1, plan: new ActionPlan(world.time, 60) }, "visit", { place: "公共账户", action: "donate", count: -5 }).ok,
    false,
  );
  assert.equal(
    executeTool({ world, bot: b1, plan: new ActionPlan(world.time, 60) }, "visit", { place: "公共账户", action: "donate", count: 9999 }).ok,
    false,
  );
  const donateViaBin = executeTool({ world, bot: b1, plan: new ActionPlan(world.time, 60) }, "visit", {
    place: "出货箱", action: "donate", count: 50,
  });
  assert.equal(donateViaBin.ok, true, JSON.stringify(donateViaBin));
  assert.equal(publicTreasuryBalance(world), 50);
  assert.equal(b1.wallet, 200);

  // 公账捐款在 thinkFor 中断时全额退还
  const cancelDonateWorld = makeTwoResidentWorld({
    agent: async (bot, w, plan) => {
      if (bot.id === "bot_1") {
        assert.equal(executeTool({ world: w, bot, plan }, "visit", { place: "公共账户", action: "donate", count: 80 }).ok, true);
      }
      return { nextWakeIn: 300 };
    },
    weatherRoller: () => ({ type: "sunny", temp: 18 }),
    lookaheadMinutes: 0,
  });
  cancelDonateWorld.bots.get("bot_1")!.wallet = 200;
  await cancelDonateWorld.thinkFor("bot_1");
  const donateEv = cancelDonateWorld.queue.find(
    (e) => e.type === "action_done" && e.action.interaction?.kind === "farm-treasury-donate",
  )!;
  assert.equal(donateEv.type, "action_done");
  donateEv.action.interrupted = true;
  await advanceUntil(cancelDonateWorld, donateEv.at + 1);
  assert.equal(cancelDonateWorld.bots.get("bot_1")!.wallet, 200);
  assert.equal(publicTreasuryBalance(cancelDonateWorld), 0);

  // 存读档往返 + 旧档兼容（缺失 publicTreasury / goldContributed / contributedBy 时不报错、不补猜）
  prepLighthouseMissingTwoCopper(world);
  ensureTownProjects(world).projects.rebuild_lighthouse.goldContributed = 3500;
  ensureTownProjects(world).projects.rebuild_lighthouse.goldBy = { bot_1: 2000, bot_2: 1500 };
  const saved = serializeWorld(world);
  const restored = deserializeWorld(saved);
  assert.equal(restored.farm.publicTreasury, 50);
  assert.ok((restored.farm.publicLedger?.length ?? 0) >= 1);
  assert.equal(restored.townProjects?.projects.rebuild_lighthouse.goldContributed, 3500);
  assert.deepEqual(restored.townProjects?.projects.rebuild_lighthouse.goldBy, { bot_1: 2000, bot_2: 1500 });

  const legacy = structuredClone(saved);
  delete legacy.world.farm.publicTreasury;
  delete legacy.world.farm.publicLedger;
  delete legacy.world.townProjects!.projects.rebuild_lighthouse.goldContributed;
  delete legacy.world.townProjects!.projects.rebuild_lighthouse.goldBy;
  delete legacy.world.townProjects!.projects.rebuild_lighthouse.contributedBy;
  const restoredLegacy = deserializeWorld(legacy);
  assert.equal(restoredLegacy.farm.publicTreasury, 0);
  assert.equal(restoredLegacy.townProjects?.projects.rebuild_lighthouse.goldContributed, undefined);
  assert.equal(restoredLegacy.townProjects?.projects.rebuild_lighthouse.contributedBy, undefined);
});

test("阶段二-4：AI 上下文与前端状态导出清晰展示公账余额、自动化维护缺口与公共工程筹资进度", () => {
  const world = makeTwoResidentWorld();
  const bot1 = world.bots.get("bot_1")!;
  const auto = ensureAutomation(world);
  auto.siloBuilt = true;
  auto.hubLevel = 1; // 日维护 25 G
  world.farm.publicTreasury = 10; // 缺口 15 G
  world.farm.storage.push({ id: "iron_bar", name: "铁锭", kind: "material", count: 2, ownerId: PUBLIC_TREASURY_OWNER });

  prepLighthouseMissingTwoCopper(world);
  ensureTownProjects(world).projects.rebuild_lighthouse.goldContributed = 4000;
  ensureTownProjects(world).projects.rebuild_lighthouse.goldBy = { bot_1: 4000 };

  const live = buildLiveContext(bot1, world);
  assert.match(live, /农场公共账户：10 G/);
  assert.match(live, /缺口 15 G/);
  assert.match(live, /工程款 4000\/10000 G/);

  delete bot1.dayFrozenPrefix;
  captureDayPrefix(bot1, world);
  assert.match(world.bots.get("bot_1")!.dayFrozenPrefix?.text ?? "", /农场公共账户余额提醒/);

  const render = toRenderWorld(world);
  assert.equal(render.publicTreasury, 10);
  assert.equal(render.automation.upkeepShortfall, 15);
  assert.equal(render.shippingBin[0]?.isPublic, true);
  const lh = render.townProjects.projects.find((p) => p.id === "rebuild_lighthouse")!;
  assert.equal(lh.goldHave, 4000);
  assert.equal(lh.goldNeed, 10000);
  assert.equal(lh.goldRemaining, 6000);
  assert.deepEqual(lh.contributors, [{ botId: "bot_1", materials: {}, gold: 4000 }]);
});

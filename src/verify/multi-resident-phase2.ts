import assert from "node:assert/strict";
import { test } from "node:test";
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
import { catalogItem, itemStack } from "../data/items.ts";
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

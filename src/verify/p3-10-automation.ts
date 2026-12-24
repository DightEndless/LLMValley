import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import {
  HUB_BASE_SLOTS,
  HUB_STEP_SLOTS,
  collectorInstallCost,
  computeAutomationUpkeep,
  ensureAutomation,
  hubManagedSlotCap,
} from "../core/automation.ts";
import { LEVEL_THRESHOLDS, grantResearchXp } from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "产线主管",
  background: "热衷研究瓦特工坊产线自动化与工坊料仓调度的工程师",
  traits: ["有条理"],
  speechStyle: "简练",
  likes: ["齿轮"],
  dislikes: ["手忙脚乱"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);
const ctxOf = (world: GameWorld, botId = "bot_1") => ({
  world,
  bot: world.bots.get(botId)!,
  plan: new ActionPlan(world.time, 240),
});

async function advanceDay(world: GameWorld) {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("白石铁艺锻造硬件核心件 + 工程科三阶门槛 + 工坊料仓与等差递增收集器", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 8000;

  // 1. 铁匠铺锻造精工齿轮组与稳压阀芯
  bot.bag.push(
    itemStack(catalogItem("copper_bar")!, 10),
    itemStack(catalogItem("iron_bar")!, 20),
    itemStack(catalogItem("quartz")!, 10),
    itemStack(catalogItem("gold_bar")!, 2),
    itemStack(catalogItem("wood")!, 30),
  );
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "forge", item: "精工齿轮组" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "forge", item: "精工齿轮组" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "forge", item: "稳压阀芯" }).ok);
  assert.equal(bot.bag.filter((i) => i.id === "gear_assembly").reduce((s, i) => s + i.count, 0), 2);
  assert.equal(bot.bag.filter((i) => i.id === "pressure_valve").reduce((s, i) => s + i.count, 0), 1);

  // 2. 工程 0 阶不可建料仓；升到 1 阶后可建料仓、装畜舍/鱼笼收集器
  assert.equal(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "工坊料仓" }).ok, false);
  ensureTownProjects(world).projects.rebuild_library.completedDay = 1;
  grantResearchXp(world, bot, "engineering", LEVEL_THRESHOLDS[1]);

  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "工坊料仓" }).ok);
  assert.equal(ensureAutomation(world).siloBuilt, true);
  assert.equal(ensureAutomation(world).siloTier, 1);

  // 手动存取工坊料仓（store / take）
  bot.bag.push(itemStack(catalogItem("wild_mushroom")!, 3));
  assert.ok(executeTool(ctxOf(world), "visit", { place: "工坊料仓", action: "store", item: "野蘑菇", count: 2 }).ok);
  assert.equal(ensureAutomation(world).inputBin.find((i) => i.id === "wild_mushroom")?.count, 2);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "工坊料仓", action: "take", item: "野蘑菇", count: 1 }).ok);
  assert.equal(ensureAutomation(world).inputBin.find((i) => i.id === "wild_mushroom")?.count, 1);

  // 收集器等差递增校验：第 1 个 600G，第 2 个 780G
  world.farmUpgrades.push("coop");
  ensureTownProjects(world).seaTrapLevel = 2;
  bot.bag.push(itemStack(catalogItem("gear_assembly")!, 4));
  const c0 = collectorInstallCost(0);
  const c1 = collectorInstallCost(1);
  assert.equal(c1.gold - c0.gold, 180);

  const wBeforeCoop = bot.wallet;
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "鸡舍收集器" }).ok);
  assert.equal(wBeforeCoop - bot.wallet, c0.gold);

  const wBeforeTrap = bot.wallet;
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "海洋鱼笼收集器" }).ok);
  assert.equal(wBeforeTrap - bot.wallet, c1.gold);

  // 工程 1 阶尚不可装农田自动收割机（需 3 阶）
  ensureTownProjects(world).farmAnnexLevel = 1;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "北方新田自动收割机" }).ok, false);

  // 跨日清晨自动收集鸡舍蛋与海洋鱼笼鱼进原料仓（自动点亮图鉴并继承星级）
  world.farm.animals = [{
    id: "ch_1",
    kind: "chicken",
    name: "咕咕",
    housing: "coop",
    ageDays: 3,
    health: 100,
    fedToday: true,
    pettedToday: true,
    readyProduce: itemStack(catalogItem("egg")!, 1),
  }];
  await advanceDay(world);
  assert.ok(ensureAutomation(world).inputBin.some((i) => i.id === "egg"));
  assert.ok(ensureAutomation(world).inputBin.some((i) => i.kind === "fish"));
  assert.ok((world.compendium?.discovered.length ?? 0) >= 2);
});

test("产线调度中枢按机器占槽上限托管、农田收割机(不自动播种)、星级直出分流与维护费停机", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 15000;
  ensureTownProjects(world).projects.rebuild_library.completedDay = 1;
  grantResearchXp(world, bot, "engineering", LEVEL_THRESHOLDS[3]);
  grantResearchXp(world, bot, "farming_ranch", LEVEL_THRESHOLDS[3]);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "图书馆", action: "choose", item: "种植精酿" }).ok);

  bot.bag.push(
    itemStack(catalogItem("wood")!, 30),
    itemStack(catalogItem("iron_bar")!, 20),
    itemStack(catalogItem("gold_bar")!, 5),
    itemStack(catalogItem("gear_assembly")!, 10),
    itemStack(catalogItem("pressure_valve")!, 6),
  );
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "工坊料仓" }).ok);
  // 1 级调度中枢：8 槽上限，足以托管中期独立工坊大半数机器
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "产线调度中枢" }).ok);
  const letters = world.mailbox?.filter(m => m.fromId === "npc_06" && m.body.includes("瓦特的工坊手记"));
  assert.equal(letters?.length,1);
  assert.equal(letters?.[0]?.day,world.day+1);
  assert.equal(hubManagedSlotCap(ensureAutomation(world).hubLevel), HUB_BASE_SLOTS);
  assert.equal(hubManagedSlotCap(2), HUB_BASE_SLOTS + HUB_STEP_SLOTS);

  // 安装北方新田自动收割机（工程 3 阶解锁）并配置 >= 4 星直出分流 + 成品出货箱模式
  ensureTownProjects(world).farmAnnexLevel = 1;
  world.farm.plots.push({ id: "annex_test", map: "north_annex", area: "free", x: 5, y: 5, tilled: true, wateredToday: true, crop: { id: "parsnip", plantedAt: 0, stage: 4, daysWatered: 4 } });
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "北方新田自动收割机" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "configure", item: "星级分流", count: 4 }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "configure", item: "出货箱" }).ok);

  // 工坊放 2 台压榨机（共 4 槽）+ 农舍放 4 台压榨机（各 4 槽）：前 5 台共 16 槽吃满 1 级调度上限（16 槽），第 6 台受槽位上限约束暂不启动
  world.farmUpgrades.push("workshop");
  world.farm.machines = [
    { id: "m_w1", kind: "preserves_jar", location: "workshop" },
    { id: "m_w2", kind: "preserves_jar", location: "workshop" },
    { id: "m_h1", kind: "preserves_jar", location: "house" },
    { id: "m_h2", kind: "preserves_jar", location: "house" },
    { id: "m_h3", kind: "preserves_jar", location: "house" },
    { id: "m_h4", kind: "preserves_jar", location: "house" },
  ];

  // 原料仓预放：5 份 1 星防风草（加上北方新田收来的 1 份共 6 份，前 5 台各吃 1 份，第 6 台被 16 槽上限拦下）+ 1 份 4 星银汉鱼（>=4 星直出货）
  const auto = ensureAutomation(world);
  auto.inputBin.push(
    { id: "parsnip", name: "防风草", kind: "crop", count: 5, quality: 1 },
    { ...fishItem(FISH[0]!), quality: 4, count: 1 },
  );

  const walletBeforeDawn = bot.wallet;
  const expectedUpkeep = computeAutomationUpkeep(auto);
  await advanceDay(world);

  // 1) 自动扣除维护费并结算直出货收益，北方新田成熟防风草被收割但没有自动播种
  assert.equal(auto.lastReport?.upkeepPaid, expectedUpkeep);
  assert.equal(bot.wallet, walletBeforeDawn - expectedUpkeep + (world.farm.lastShippingReport?.total ?? 0));
  const annexPlot = world.farm.plots.find((p) => p.id === "annex_test")!;
  assert.equal(annexPlot.crop, undefined);
  // 2) 4 星银汉鱼直出并在清晨结算，防风草进压榨机开工（2 天）并继承星级 + 种植精酿 +2 星 -> 3 星蔬菜汁
  assert.ok(auto.lastReport?.ran);
  assert.ok((world.farm.lastShippingReport?.total ?? 0) > 0);
  const runningJar = world.farm.machines.find((m) => m.id === "m_w1")!;
  assert.equal(runningJar.job?.output.id, "veggie_juice");
  assert.equal(runningJar.job?.output.quality, 1);
  // 3) 农舍第 4 台压榨机（4 槽）因 2+2+4+4+4=16 已满上限被拦下，验证槽位约束生效
  assert.equal(world.farm.machines.find((m) => m.id === "m_h4")?.job, undefined);
  assert.ok(auto.lastReport?.bottlenecks.some((b) => b.includes("调度中枢槽位已满")));

  // 再跨两天（压榨机 2 天周期）：成品入出货箱并结算
  await advanceDay(world);
  await advanceDay(world);
  assert.ok(world.farm.lastShippingReport?.items.some((i) => i.name === "蔬菜汁"));

  // 验证钱包不足维护费时，产线优雅停机不扣成负钱
  bot.wallet = 5;
  await advanceDay(world);
  assert.equal(bot.wallet, 5);
  assert.equal(ensureAutomation(world).lastReport?.ran, false);
  assert.match(buildContext(bot, world), /昨日产线运转报告|自动化产线停机|自动化产线/);

  // 渲染快照与存读档兼容
  assert.equal(toRenderWorld(world).automation.hubLevel, 1);
  const restored = deserializeWorld(serializeWorld(world));
  assert.equal(ensureAutomation(restored).siloBuilt, true);
  assert.equal(ensureAutomation(restored).collectors.includes("field:north_annex"), true);
});

test("工程一阶支持加装鸡舍自动喂食器，优先消耗料仓高星牧草并于次晨产出高星鸡蛋", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  world.farmUpgrades.push("coop");
  world.farm.animals = [
    { id: "hen_1", kind: "chicken", name: "花花", housing: "coop", ageDays: 3, health: 100, fedToday: false, pettedToday: false },
    { id: "hen_2", kind: "chicken", name: "点点", housing: "coop", ageDays: 3, health: 100, fedToday: false, pettedToday: false },
  ];
  world.farm.hay = 1;

  ensureTownProjects(world).projects.rebuild_library.completedDay = 1;
  grantResearchXp(world, bot, "engineering", LEVEL_THRESHOLDS[1]);
  bot.wallet = 5000;
  bot.bag.push(
    itemStack(catalogItem("wood")!, 40),
    itemStack(catalogItem("iron_bar")!, 20),
    itemStack(catalogItem("gear_assembly")!, 6),
  );

  assert.equal(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "工坊料仓" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "install", item: "鸡舍自动喂食器" }).ok, true);

  const auto = ensureAutomation(world);
  assert.ok(auto.collectors.includes("feeder:coop"));

  auto.inputBin.push({ id: "hay", name: "干草", kind: "material", count: 1, quality: 2 });

  await advanceDay(world);
  assert.equal(auto.inputBin.some((i) => i.id === "hay"), false);
  assert.equal(world.farm.hay, 0);
  assert.equal(world.farm.animals[0]!.fedToday, true);
  assert.equal(world.farm.animals[0]!.fedHayQuality, 2);
  assert.equal(world.farm.animals[1]!.fedToday, true);
  assert.equal(world.farm.animals[1]!.fedHayQuality, undefined);
  assert.ok(auto.lastReport?.collected.some((c) => c.includes("自动喂食鸡舍×2")));

  await advanceDay(world);
  assert.equal(world.farm.animals[0]!.readyProduce?.quality, 2);
  assert.equal(world.farm.animals[1]!.readyProduce?.quality, undefined);
  assert.ok(auto.lastReport?.bottlenecks.some((b) => b.includes("自动喂食器缺料")));
});

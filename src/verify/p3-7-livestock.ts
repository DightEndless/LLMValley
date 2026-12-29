import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { MARNIE_NPC_ID, ranchUnitPrice, tickLivestockAtDawn, animalAdultDays, housingCapacity } from "../core/livestock.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { townPlaces } from "../data/town.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";
import { slaughterAnimal } from "../core/livestock.ts";
import { MARNIE_DAILY_DAIRY, marnieDailyDairyPrice } from "../core/culinary.ts";

const persona = {
  name: "牧场主",
  background: "热衷在拉拉米山谷养鸡养牛的居民",
  traits: ["细心"],
  speechStyle: "温和",
  likes: ["牛奶"],
  dislikes: ["饿肚子"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);

test("牧场第十四天仍半价；四种出栏按份结算，容量不足不扣动物", () => {
  for (const day of [14,15]) assert.deepEqual(MARNIE_DAILY_DAIRY.map(d=>marnieDailyDairyPrice(d,day).price),day===14?[22,35]:[45,70]);
  for (const [kind,count,price] of [["chicken",5,100],["goose",7,120],["sheep",10,130],["cow",12,150]] as const) {
    const w = freshWorld(), b = w.bots.get("bot_1")!;
    w.farmUpgrades.push("butcher_table");
    w.farm.animals = [{ id:kind,kind,name:kind,housing:kind==="chicken"||kind==="goose"?"coop":"barn",ageDays:10,fedToday:true,pettedToday:false }];
    b.bag = [];
    assert.equal(slaughterAnimal(w,b,kind,1).ok,false);
    assert.equal(w.farm.animals.length,1);
    assert.equal(b.bag.length,0);
    assert.equal(slaughterAnimal(w,b,kind,16).ok,true);
    assert.equal(w.farm.animals.length,0);
    assert.equal(b.bag[0]!.count,count);
    assert.equal(catalogItem(b.bag[0]!.id)!.sellPrice,price);
  }
});
const ctxOf = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });

async function advanceDay(world: GameWorld) {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("两种围栏限额、隔日产出和带动物原地改建", () => {
  for (const [kind, pet, slots] of [["coop","小母鸡",2],["barn","小奶牛",1]] as const) {
    const world = freshWorld();
    const bot = ctxOf(world).bot;
    bot.wallet = 10000;
    bot.bag = [itemStack(catalogItem("wood")!,200),itemStack(catalogItem("stone")!,80)];
    const build = (item:string) => executeTool(ctxOf(world),"visit",{place:"木木木匠铺",action:"build",item});
    const buy = (count:number) => executeTool(ctxOf(world),"visit",{place:"玛茜牧场",action:"buy",item:pet,count});
    assert.equal(housingCapacity(world,kind),0);
    assert.ok(build(kind+"_pen").ok);
    assert.equal(housingCapacity(world,kind),slots);
    assert.equal(buy(slots+1).ok,false);
    assert.ok(buy(slots).ok);
    const a = world.farm.animals![0]!;
    a.ageDays = animalAdultDays(a.kind)-1;
    for (const expected of [1,0,1]) {
      delete a.readyProduce;
      a.fedToday = true;
      a.fedHayQuality = 3;
      assert.equal(tickLivestockAtDawn(world).produced.length,expected);
    }
    const saved = deserializeWorld(serializeWorld(world));
    assert.equal(saved.farm.livestockBuildings![0]!.level,0);
    assert.equal(saved.farm.animals![0]!.readyProduce?.quality ?? 0,0);
    assert.equal(saved.farm.animals![0]!.readyProduce?.id,kind === "coop" ? "egg" : "milk");
    const before = structuredClone(a);
    assert.ok(build(kind+"_1").ok);
    assert.equal(housingCapacity(world,kind),4);
    assert.deepEqual(world.farm.animals![0],before);
    assert.equal(world.farm.livestockBuildings![0]!.id,a.buildingId);
  }
});

test("木匠铺建造鸡舍/牛棚、玛茜牧场购买与亲友 9 折优惠", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 未建鸡舍时无法买小母鸡
  const noCoop = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小母鸡", count: 1 });
  assert.equal(noCoop.ok, false);
  assert.match(String(noCoop.error), /鸡舍/);

  // 去木木木匠铺建造鸡舍与牛棚
  const carpDoor = townPlaces().find((p) => p.id === "shop_carpenter")!.door;
  bot.position = { map: "town", ...carpDoor };
  bot.wallet = 15000;
  bot.bag = [
    { id: "wood", name: "木材", kind: "material", count: 650 },
    { id: "stone", name: "石头", kind: "material", count: 250 },
  ];
  assert.ok(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "coop" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "barn" }).ok);
  assert.equal(world.farm.hay, 14); // 6 + 8 赠草

  const renderedBuildings = toRenderWorld(world).buildings.map((b) => b.type);
  assert.ok(renderedBuildings.includes("coop"));
  assert.ok(renderedBuildings.includes("barn"));

  // 在玛茜牧场按原价买 1 只鸡与牧草，玛茜好感 +2
  const marnie = world.npcs.get(MARNIE_NPC_ID)!;
  const buyChicken = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小母鸡", count: 1 });
  assert.equal(buyChicken.ok, true, String(buyChicken.error));
  assert.equal(marnie.friendship[bot.id], 2);

  // 好感达 61 时享受 9 折优惠购买奶牛
  marnie.friendship[bot.id] = 61;
  const beforeCowWallet = bot.wallet;
  const buyCow = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小奶牛", count: 1 });
  assert.equal(buyCow.ok, true, String(buyCow.error));
  assert.equal(bot.wallet, beforeCowWallet - ranchUnitPrice(1200, 61));
  assert.equal(ranchUnitPrice(1200, 61), 1080);

  // 上下文与 look 均展示畜牧概况
  const lookRes = executeTool(ctxOf(world), "look", {});
  assert.equal((lookRes.livestock as { coopCount: number; barnCount: number }).coopCount, 1);
  assert.equal((lookRes.livestock as { coopCount: number; barnCount: number }).barnCount, 1);
  const prompt = buildContext(bot, world);
  assert.match(prompt, /鸡舍 1\/4 只/);
  assert.match(prompt, /牛棚 1\/4 头/);
});

test("每日喂食抚摸、4-8 天成长产蛋奶、高健康值特大产出与蛋奶加工烹饪及存档往返", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  world.farmUpgrades.push("coop", "barn", "workshop");
  world.farm.hay = 20;
  world.farm.machines = [
    { id: "m_mayo", kind: "mayo_maker", location: "workshop" },
    { id: "m_cheese", kind: "cheese_press", location: "workshop" },
  ];

  bot.wallet = 5000;
  assert.ok(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小母鸡", count: 1 }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小奶牛", count: 1 }).ok);

  // 连续 4 天喂食后家鸡成年产蛋，第 8 天奶牛成年产奶（每 4 天汇总验证）
  for (let i = 0; i < 4; i++) {
    assert.ok(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "contribute" }).ok);
    assert.ok(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "join" }).ok);
    assert.ok(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "contribute" }).ok);
    assert.ok(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "join" }).ok);
    await advanceDay(world);
  }
  assert.ok(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "gather" }).ok);
  assert.ok(bot.bag.some((item) => item.id === "egg"));
  for (let i = 0; i < 4; i++) {
    assert.ok(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "contribute" }).ok);
    assert.ok(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "contribute" }).ok);
    await advanceDay(world);
  }

  // 存档读档后待收取产物依然完整保留
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), options);
  const rBot = reloaded.bots.get("bot_1")!;
  const gatherEgg = executeTool(ctxOf(reloaded), "visit", { place: "鸡舍", action: "gather" });
  assert.equal(gatherEgg.ok, true, String(gatherEgg.error));
  const gatherMilk = executeTool(ctxOf(reloaded), "visit", { place: "牛棚", action: "gather" });
  assert.equal(gatherMilk.ok, true, String(gatherMilk.error));
  assert.ok(rBot.bag.some((item) => item.id === "egg"));
  assert.ok(rBot.bag.some((item) => item.id === "milk"));

  // 投入蛋黄酱机与奶酪机，次日 06:00 收取成品
  assert.ok(executeTool(ctxOf(reloaded), "craft", { action: "load", item: "农场鸡蛋" }).ok);
  assert.ok(executeTool(ctxOf(reloaded), "craft", { action: "load", item: "鲜牛奶" }).ok);
  await advanceDay(reloaded);
  const collectRes = executeTool(ctxOf(reloaded), "craft", { action: "collect" });
  assert.equal(collectRes.ok, true, String(collectRes.error));
  assert.ok(rBot.bag.some((item) => item.id === "mayonnaise"));
  assert.ok(rBot.bag.some((item) => item.id === "artisan_cheese"));

  // 健康值 >= 120 时喂食跨日产出特大鸡蛋与醇香大瓶奶（无亲密度字段）
  for (const animal of reloaded.farm.animals ?? []) {
    animal.health = 122;
    animal.fedToday = true;
  }
  await advanceDay(reloaded);
  assert.ok(executeTool(ctxOf(reloaded), "visit", { place: "鸡舍", action: "gather" }).ok);
  assert.ok(executeTool(ctxOf(reloaded), "visit", { place: "牛棚", action: "gather" }).ok);
  assert.ok(rBot.bag.some((item) => item.id === "large_egg"));
  assert.ok(rBot.bag.some((item) => item.id === "large_milk"));

  // 灶台烹饪蛋奶料理（支持特大鸡蛋/醇香大瓶奶混用 + 手工奶酪焗时蔬；需先学会对应配方并备好调料槽）
  reloaded.farm.pantry = { salt: 10, sugar: 10, vinegar: 0, oil: { "0": 10 }, soy_sauce: {} };
  rBot.learnedRecipes = ["omelette", "cheese_gratin"];
  rBot.bag.push(
    itemStack(catalogItem("broccoli") ?? { id: "broccoli", name: "西兰花", kind: "crop" }, 1),
    itemStack(catalogItem("tomato") ?? { id: "tomato", name: "番茄", kind: "crop" }, 1),
  );
  const cookOmelette = executeTool(ctxOf(reloaded), "craft", { action: "cook", item: "农家煎蛋卷" });
  assert.equal(cookOmelette.ok, true, String(cookOmelette.error));
  const cookGratin = executeTool(ctxOf(reloaded), "craft", { action: "cook", item: "奶酪焗时蔬" });
  assert.equal(cookGratin.ok, true, String(cookGratin.error));
  assert.ok(rBot.bag.some((item) => item.id === "omelette"));
  assert.ok(rBot.bag.some((item) => item.id === "cheese_gratin"));
});

test("牧草分季阶梯定价（第1季6G、第2季8G、第3季起10G）与畜牧知识按本人所行情境召回", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 5000;
  bot.position = { map: "town", x: 10, y: 10 };

  // 1) 未学过畜牧课时，不透题
  const rawRanch = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "browse" });
  assert.equal(rawRanch.ok, true, String(rawRanch.error));
  assert.equal(rawRanch.学过的畜牧知识, undefined);
  const hayMenu1 = (rawRanch.商品 as Array<{ id: string; 价格: string; 季节阶梯价?: string }>).find((i) => i.id === "hay")!;
  assert.equal(hayMenu1.价格, "6 G");
  assert.match(String(hayMenu1.季节阶梯价), /6 G.*8 G.*10 G/);
  const rawCarp = executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "browse" });
  assert.equal(rawCarp.ok, true, String(rawCarp.error));
  assert.equal(rawCarp.学过的畜牧知识, undefined);
  bot.pocketNote = "想搭低矮围栏养鸡";
  assert.doesNotMatch(buildContext(bot, world), /养鸡的第一天/);

  // 2) 第 1 季买草按 6 G（好感 9 折后 5 G > 4 G 卖价）
  const beforeS1 = bot.wallet;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "牧草饲料", count: 3 }).ok, true);
  assert.equal(bot.wallet, beforeS1 - 18);

  // 3) 第 2 季（day 29）按 8 G；第 3 季（day 57）按 10 G
  world.day = 29;
  world.season = "summer";
  world.time = (world.day - 1) * 1440 + 600;
  const beforeS2 = bot.wallet;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "牧草饲料", count: 2 }).ok, true);
  assert.equal(bot.wallet, beforeS2 - 16);

  world.day = 57;
  world.season = "autumn";
  world.time = (world.day - 1) * 1440 + 600;
  const beforeS3 = bot.wallet;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "牧草饲料", count: 2 }).ok, true);
  assert.equal(bot.wallet, beforeS3 - 20);

  // 4) 本人看过《养鸡的第一天》电视课并听过街坊讲牧草后，上下文和逛牧场/木匠铺均召回
  bot.knowledge.add("tv:animals");
  bot.neighborLessons = [{ key: "hay", source: "玛茜", day: 9 }];
  assert.match(buildContext(bot, world), /养鸡的第一天/);
  const learnedRanch = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "browse" });
  assert.match(String(learnedRanch.学过的畜牧知识), /养鸡的第一天/);
  assert.match(String(learnedRanch.学过的畜牧知识), /牧草种子/);
  const learnedCarp = executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "browse" });
  assert.match(String(learnedCarp.学过的畜牧知识), /低矮围栏/);
});

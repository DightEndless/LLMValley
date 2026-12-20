import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { FERTILIZER_DURATION_DAYS, FODDER_GRASS_DEF, effectiveGrowDays } from "../core/fertilizer.ts";
import { LEVEL_THRESHOLDS, grantResearchXp } from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "农艺师",
  background: "擅长用肥料调理土地并自种高星牧草饲养牲畜的农夫",
  traits: ["细致"],
  speechStyle: "平实",
  likes: ["肥沃土壤"],
  dislikes: ["贫瘠"],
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

test("基础肥料直购 + 怪物掉落合成高级肥料 + 生长中途随时施肥 + 28天跨季不清空与到期清除", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 3000;

  // 1. 麦金百货/语花直购基础沃土肥与基础催熟肥，麦金/玛茜直购牧草种子
  assert.ok(executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "基础沃土肥", count: 2 }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "语花", action: "buy", item: "基础催熟肥", count: 2 }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "牧草种子", count: 2 }).ok);

  // 2. 用基础肥料 + 世界树素材（树根润露/世界树树脂）合成高级肥料（每次出 2 份）
  bot.bag.push(itemStack(catalogItem("root_dew")!, 1), itemStack(catalogItem("world_tree_resin")!, 1));
  assert.ok(executeTool(ctxOf(world), "craft", { action: "make", item: "高级沃土肥" }).ok);
  assert.ok(executeTool(ctxOf(world), "craft", { action: "make", item: "高级催熟肥" }).ok);
  assert.equal(bot.bag.find((i) => i.id === "fert_quality_high")?.count, 2);
  assert.equal(bot.bag.find((i) => i.id === "fert_speed_high")?.count, 2);

  // 3. 播种后再中途施入高级催熟肥（无需在播种前施，随时可施）
  assert.ok(executeTool(ctxOf(world), "till", { area: "北边田", count: 2 }).ok);
  bot.bag.push({ id: "cauliflower", name: "花椰菜种子", kind: "seed", count: 2 });
  assert.ok(executeTool(ctxOf(world), "plant", { area: "北边田", seed: "花椰菜种子", count: 2 }).ok);
  const p0 = world.farm.plots.find((p) => p.crop?.id === "cauliflower")!;
  assert.equal(effectiveGrowDays(12, p0, world.day), 12);

  // 对生长中的田施入高级催熟肥（只对 1 格施）
  assert.ok(executeTool(ctxOf(world), "craft", { action: "install", item: "高级催熟肥", area: "北边田", count: 1 }).ok);
  assert.equal(p0.fertilizer?.kind, "fert_speed_high");
  assert.equal(p0.fertilizer?.expiresDay, world.day + FERTILIZER_DURATION_DAYS);
  assert.ok(effectiveGrowDays(12, p0, world.day) <= 7);

  // 4. 换季（第 28 天 -> 第 29 天夏 1 日）时，28 天有效期的肥料保留不随换季清空；第 30 天（超过第 1+28=29 天）过期清除
  world.day = 28;
  world.time = 27 * 1440 + DAY_START;
  await advanceDay(world); // -> 第 29 天（夏季第 1 天）
  assert.equal(world.day, 29);
  assert.equal(world.season, "summer");
  assert.equal(p0.fertilizer?.kind, "fert_speed_high");

  await advanceDay(world); // -> 第 30 天，expiresDay=29 过期清空
  assert.equal(p0.fertilizer, undefined);
});

test("自种牧草高产快熟 + 高星肥料加成 + 喂高星牧草提高次日蛋奶星级与存读档", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 3000;

  // 开垦南边田 2 格：1 格施基础沃土肥(+1星)，1 格施高级沃土肥(+2星)，并全部种牧草种子
  assert.ok(executeTool(ctxOf(world), "till", { area: "南边田", count: 2 }).ok);
  const southTilled = world.farm.plots.filter((p) => p.area === "south_field" && p.tilled);
  bot.bag.push(itemStack(catalogItem("fert_quality_high")!, 1), itemStack(catalogItem("fodder_grass")!, 2));
  assert.ok(executeTool(ctxOf(world), "plant", { area: "南边田", seed: "牧草种子", count: 2 }).ok);
  assert.ok(executeTool(ctxOf(world), "craft", { action: "install", item: "高级沃土肥", area: "南边田", count: 1 }).ok);
  assert.equal(southTilled[0]!.fertilizer?.kind, "fert_quality_high");
  assert.equal(southTilled[1]!.fertilizer, undefined);

  // 浇水 2 天后牧草成熟，一格收 4 份牧草，且施肥格产出 2 星牧草
  assert.ok(executeTool(ctxOf(world), "water", { area: "南边田", count: 2 }).ok);
  await advanceDay(world);
  assert.ok(executeTool(ctxOf(world), "water", { area: "南边田", count: 2 }).ok);
  await advanceDay(world);

  assert.ok(executeTool(ctxOf(world), "harvest", { area: "南边田", count: 2 }).ok);
  const hay2 = bot.bag.find((i) => i.id === "hay" && i.quality === 2);
  const hay0 = bot.bag.find((i) => i.id === "hay" && !i.quality);
  assert.equal(hay2?.count, FODDER_GRASS_DEF.harvestCount);
  assert.equal(hay0?.count, FODDER_GRASS_DEF.harvestCount);

  // 喂高星牧草给成年鸡：优先消耗背包最高星牧草（2星），次日产出 2 星鸡蛋；耗尽后回退 0 星仓储牧草
  world.farmUpgrades.push("coop");
  world.farm.hay = 5; // 玛茜处买来的 0 星牧草
  world.farm.animals = [
    { id: "c1", kind: "chicken", name: "母鸡1号", housing: "coop", ageDays: 4, health: 100, fedToday: false, pettedToday: false },
    { id: "c2", kind: "chicken", name: "母鸡2号", housing: "coop", ageDays: 4, health: 100, fedToday: false, pettedToday: false },
  ];
  // 留 1 份 2 星牧草和 0 份 0 星背包牧草，测先吃 2 星再兜底仓库 0 星
  bot.bag = [{ id: "hay", name: "牧草饲料", kind: "material", count: 1, quality: 2 }];
  const feedRes = executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "contribute" });
  assert.equal(feedRes.ok, true);
  assert.equal(world.farm.animals[0]!.fedHayQuality, 2);
  assert.equal(world.farm.animals[1]!.fedHayQuality, 0);
  assert.equal(world.farm.hay, 4);

  // 存读档保持 fertilizer 与 fedHayQuality，次日清晨产出 2 星与 0 星鸡蛋，且能再叠加牧场精酿
  ensureTownProjects(world).projects.rebuild_library.completedDay = 1;
  grantResearchXp(world, bot, "farming_ranch", LEVEL_THRESHOLDS[3]);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "图书馆", action: "choose", item: "牧场精酿" }).ok);

  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), options);
  assert.equal(restored.farm.animals![0]!.fedHayQuality, 2);
  await advanceDay(restored);
  assert.equal(restored.farm.animals![0]!.readyProduce?.quality, 2);
  assert.equal(restored.farm.animals![1]!.readyProduce?.quality, undefined);

  assert.ok(executeTool(ctxOf(restored), "visit", { place: "鸡舍", action: "gather" }).ok);
  const bagEggs = restored.bots.get("bot_1")!.bag.filter((i) => i.id === "egg");
  // c1: 2星草 + 牧场精酿(2+1=3) = 5星；c2: 0星草 + 3 = 3星
  assert.ok(bagEggs.some((e) => e.quality === 5));
  assert.ok(bagEggs.some((e) => e.quality === 3));
});

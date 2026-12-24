import { test } from "node:test";
import assert from "node:assert/strict";
import {defaultBotResearch} from "../core/research.ts";
import { createTown } from "../core/new-town.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { executeTool } from "../agent/tools.ts";
import { buildLiveContext } from "../agent/context.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { FISH, FISH_BITE_CHANCE_FLOOR, fishingSpotDecay, landingChance, rollCatch } from "../data/fish.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { gridPosition } from "../core/navigation.ts";
import { townPlaces } from "../data/town.ts";
import {
  DEFAULT_TOOL_LEVELS,
  HOE_DAILY_BYPRODUCT_CAP,
  axeSpec,
  hoeWorkEnergy,
  hoeWorkMinutes,
  pickaxeDelveEnergy,
  pickaxeSpec,
  pickaxeWorkMinutes,
  toolLevel,
  wateringWorkEnergy,
  wateringWorkTime,
} from "../core/tool-levels.ts";
import { mineFloorDef, resolveMineDelve } from "../core/mine.ts";
import { UPGRADE_RECIPES } from "../data/workshop-prices.ts";

const idle = async () => ({ nextWakeIn: 60 });

function fresh(residents: Array<{ name: string }> = [{ name: "小奇" }]) {
  const town = createTown({ residents });
  assert.ok(town.ok);
  return new GameWorld(town.world, { agent: idle });
}

test("钓鱼体力：浅水 10 / 深水 14，deep_angler 保留 ×0.7 折扣", () => {
  const world = fresh();
  const bot = world.bots.get("bot_1")!;
  const spot = FISHING_SPOTS.find((s) => s.id === "lake_pier")!;
  bot.position = gridPosition(spot);
  bot.hunger = 60;

  bot.energy = 9.9;
  assert.equal(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "fish", { spot: spot.id, depth: "shallow" }).ok, false);
  bot.energy = 10;
  assert.equal(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "fish", { spot: spot.id, depth: "shallow" }).ok, true);
  assert.equal(bot.energy, 0);

  bot.energy = 13.9;
  assert.equal(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "fish", { spot: spot.id, depth: "deep" }).ok, false);
  bot.energy = 14;
  assert.equal(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "fish", { spot: spot.id, depth: "deep" }).ok, true);
  assert.equal(bot.energy, 0);

  bot.research = {
    ...defaultBotResearch(),
    fishing: { xp: 1200, level: 4, spec: "deep_angler" },
  };
  bot.energy = 11;
  assert.equal(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "fish", { spot: spot.id, depth: "deep" }).ok, true);
  assert.equal(bot.energy, 0);
});

test("钓点活跃度衰减：按存档人数 x 分梯（1..x 正常 / x+1..2x -24% / 2x+1+ -48% 封顶）、可见提示、跨日重置与读档兼容", async (t) => {
  // 1 人档：1 竿正常，2 竿 -24%，3+ 竿 -48%
  assert.deepEqual([0, 1, 2, 3].map((c) => fishingSpotDecay(c, 1).penalty), [0, 0.24, 0.48, 0.48]);
  // 3 人档：1..3 竿正常（结伴钓鱼首轮零衰减），4..6 竿 -24%，7+ 竿 -48%
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((c) => fishingSpotDecay(c, 3).penalty), [0, 0, 0, 0.24, 0.24, 0.24, 0.48, 0.48]);

  // 咬钩率保底 12%，不会跌到 0
  const rare = FISH.find((f) => f.id === "fish_storm_seabass")!;
  t.mock.method(Math, "random", () => FISH_BITE_CHANCE_FLOOR - 0.01);
  const floored = rollCatch([rare], "sunny", { depth: "deep", technique: "quick", rodLevel: 3, spotPenalty: 0.48 });
  assert.equal(floored.kind, "caught");

  // 3 人档端到端：前 3 竿无衰减，第 4 竿 toolFish 与 context 与结算文案均显式提示 -24%，换点独立，次日归零
  const world = fresh([{ name: "小深" }, { name: "小言" }, { name: "小双" }]);
  const pier = FISHING_SPOTS.find((s) => s.id === "sea_pier")!;
  const rocks = FISHING_SPOTS.find((s) => s.id === "tidal_rocks")!;
  for (const bot of world.bots.values()) {
    bot.position = gridPosition(pier);
    bot.hunger = 60;
    bot.energy = 100;
  }

  for (const bot of world.bots.values()) {
    const plan = new ActionPlan(world.time, 240);
    const res = executeTool({ world, bot, plan }, "fish", { spot: pier.id });
    assert.ok(res.ok);
    assert.equal(res.钓点鱼情, undefined);
    const act = plan.actions.at(-1)!;
    world.schedule({ at: act.until, type: "action_done", bot: bot.id, action: act });
    while (world.time < act.until) assert.ok(await world.step());
  }
  assert.equal(world.fishingSpotCastCount(pier.id), 3);
  assert.equal(world.fishingSpotCastCount(rocks.id), 0);

  const b1 = world.bots.get("bot_1")!;
  const liveCtx = buildLiveContext(b1, world);
  assert.match(liveCtx, /海钓码头（今日已收竿 3 次，鱼口 −24%）/);

  // 第 4 竿在 toolFish 返回里显式提示衰减，换点 tidal_rocks 仍正常
  const fourthPlan = new ActionPlan(world.time, 240);
  const fourth = executeTool({ world, bot: b1, plan: fourthPlan }, "fish", { spot: pier.id });
  assert.ok(fourth.ok);
  assert.match(String(fourth.钓点鱼情), /−24%/);

  const otherSpot = executeTool({ world, bot: b1, plan: new ActionPlan(world.time, 240) }, "fish", { spot: rocks.id });
  assert.ok(otherSpot.ok);
  assert.equal(otherSpot.钓点鱼情, undefined);

  assert.equal(world.decisionView().fishingSpotCastCount(pier.id), 3);
  // 存档 / 读档保留 fishSpotCasts；旧存档缺省该字段兼容为 0
  const saved = JSON.parse(JSON.stringify(serializeWorld(world)));
  const restored = new GameWorld(deserializeWorld(saved), { agent: idle });
  assert.equal(restored.fishingSpotCastCount(pier.id), 3);
  restored.day += 1;
  assert.equal(restored.fishingSpotCastCount(pier.id), 0);

  delete saved.world.fishSpotCasts;
  const legacy = new GameWorld(deserializeWorld(saved), { agent: idle });
  assert.equal(legacy.fishingSpotCastCount(pier.id), 0);
});

test("水壶 1-7 级：无格数上限、蓄水量自动补水耗时、蓄水池全程叠加不废高阶水壶", () => {
  const world = fresh();
  const bot = world.bots.get("bot_1")!;
  bot.position = { map: "farm", x: 16, y: 11 };
  bot.hunger = 60;
  bot.energy = 100;
  world.farm.plots = Array.from({ length: 40 }, (_, i) => ({
    id: `p_${i}`,
    area: "north_field" as const,
    x: 10 + (i % 20),
    y: 11 + Math.floor(i / 20),
    tilled: true,
    wateredToday: false,
    crop: { id: "parsnip", plantedAt: 0, stage: 1, daysWatered: 0 },
  }));

  // 1 级水壶浇 40 格（无上限）：蓄水 10 格需补水 3 次（+18 分），总耗时 40+18=58 分，体力 80
  assert.deepEqual(wateringWorkTime(40, 1, false), { totalMinutes: 58, workMinutes: 40, refills: 3, refillMinutes: 18 });
  assert.equal(wateringWorkEnergy(40, 1, false), 80);
  const plan1 = new ActionPlan(world.time, 240);
  const res1 = executeTool({ world, bot, plan: plan1 }, "water", { area: "north_field" });
  assert.ok(res1.ok, JSON.stringify(res1));
  assert.match(String(res1.中途补水), /自动补水 3 次/);
  assert.equal(world.farm.plots.every((p) => p.wateredToday), true);
  assert.equal(bot.energy, 20);

  // 5 级高压铜水壶（蓄水 50 格）浇 40 格免补水，且建蓄水池后每级继续叠加 -0.25 体力（下限 0.25）
  assert.deepEqual(wateringWorkTime(40, 5, false), { totalMinutes: 22, workMinutes: 22, refills: 0, refillMinutes: 0 });
  assert.deepEqual(wateringWorkTime(40, 1, true), { totalMinutes: 46, workMinutes: 40, refills: 3, refillMinutes: 6 });
  assert.equal(wateringWorkEnergy(40, 1, true), 70);  // 40 * 1.75
  assert.equal(wateringWorkEnergy(40, 3, true), 42);  // 40 * 1.05
  assert.equal(wateringWorkEnergy(40, 7, false), 20); // 40 * 0.50
  assert.equal(wateringWorkEnergy(40, 7, true), 10);  // 40 * 0.25
  assert.equal(wateringWorkTime(80, 7, false).totalMinutes, 20); // 80 格北田 20 分钟浇完

  // 上下文不再提示旧版分批浇水/开垦上限
  assert.doesNotMatch(buildLiveContext(bot, world), /一次最多/);
});

test("锄头 1-7 级：无格数上限、省体提速、翻土副产与每日 10 次上限防刷", (t) => {
  assert.equal(hoeWorkEnergy(10, 1), 20);
  assert.equal(hoeWorkEnergy(10, 2), 14);
  assert.equal(hoeWorkEnergy(10, 7), 5);
  assert.equal(hoeWorkMinutes(10, 1), 20);
  assert.equal(hoeWorkMinutes(10, 3), 13);
  assert.equal(hoeWorkMinutes(10, 7), 5);

  const world = fresh();
  const bot = world.bots.get("bot_1")!;
  bot.position = { map: "farm", x: 14, y: 12 };
  bot.hunger = 60;
  bot.energy = 100;
  bot.tools = { ...DEFAULT_TOOL_LEVELS, hoe: 7 };

  t.mock.method(Math, "random", () => 0);
  const res = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "till", { area: "new", count: 15 });
  assert.ok(res.ok, JSON.stringify(res));
  assert.ok(Array.isArray(res.翻土副产) && res.翻土副产.length > 0);
  assert.equal(bot.hoeByproductDaily?.count, HOE_DAILY_BYPRODUCT_CAP);

  // 同一天继续开垦不再产出（每日 10 次封顶防刷）
  const res2 = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "till", { area: "new", count: 5 });
  assert.ok(res2.ok);
  assert.equal(res2.翻土副产, undefined);
});

test("镐、钓竿、斧头 1-7 级与白石铁艺入口及调价（3000 / 7000）", (t) => {
  assert.deepEqual(UPGRADE_RECIPES.map((r) => r.price), [1000, 3000, 7000, 20000, 40000, 80000]);

  // 镐：矿洞省体、提速与矿石倍率
  const world = fresh();
  const bot = world.bots.get("bot_1")!;
  const def1 = mineFloorDef(1)!;
  assert.equal(pickaxeDelveEnergy(def1.energy, 1), 14);
  assert.equal(pickaxeDelveEnergy(def1.energy, 7), 8);
  assert.equal(pickaxeWorkMinutes(def1.minutes, 7), 31);
  bot.gear = { weaponLevel: 3, armorLevel: 3 };
  bot.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 7 };
  const mineRes = resolveMineDelve(bot, 1, 1, 600, true);
  assert.ok(mineRes.report.victory);
  const copperLoot = mineRes.lootItems.find((i) => i.id === "copper_ore")!.count;
  assert.equal(copperLoot, Math.ceil(6 * pickaxeSpec(7).delveLootMult));

  // 钓竿：防脱钩随等级提升，7 级大鱼尺寸抬升与额外 +1 星
  const tuna = FISH.find((f) => f.id === "fish_bluefin_tuna")!;
  const badTechLv1 = landingChance(tuna, { depth: "deep", technique: "quick", rodLevel: 1, bait: "bait_sea_lure" });
  const badTechLv6 = landingChance(tuna, { depth: "deep", technique: "quick", rodLevel: 6, bait: "bait_sea_lure" });
  assert.ok(badTechLv6 - badTechLv1 >= 0.30);

  const crucian = FISH.find((f) => f.id === "fish_crucian")!;
  t.mock.method(Math, "random", () => 0);
  const lv7Catch = rollCatch([crucian], "sunny", { depth: "shallow", technique: "steady", rodLevel: 7 });
  assert.equal(lv7Catch.kind, "caught");
  assert.ok(lv7Catch.sizeCm > crucian.size[0]);
  assert.equal(lv7Catch.extraStar, 1);

  // 斧头：白石铁艺可查看下级提升并直接升级，旧档缺省 axe 视为 1 级
  const smithDoor = townPlaces().find((p) => p.id === "shop_blacksmith")!.door;
  bot.position = { map: "town", ...smithDoor };
  bot.tools = { wateringCan: 1, hoe: 1, pickaxe: 1, fishingRod: 1 };
  assert.equal(toolLevel(bot, "axe"), 1);
  const browse = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "visit", { place: "白石铁艺", action: "browse" });
  assert.ok(browse.ok);
  const toolsList = browse.工具 as Array<{ id: string; 下级提升?: string }>;
  assert.ok(toolsList.some((x) => x.id === "axe" && Boolean(x.下级提升)));

  bot.wallet = 20000;
  bot.bag = [
    itemStack(catalogItem("copper_bar")!, 3),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 5),
  ];
  assert.ok(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "visit", { place: "白石铁艺", action: "upgrade", item: "斧头" }).ok);
  assert.equal(toolLevel(bot, "axe"), 2);
  assert.ok(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "visit", { place: "白石铁艺", action: "upgrade", item: "axe" }).ok);
  assert.equal(toolLevel(bot, "axe"), 3);
  assert.ok(executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "visit", { place: "白石铁艺", action: "upgrade", item: "斧子" }).ok);
  assert.equal(toolLevel(bot, "axe"), 4);
  assert.equal(bot.wallet, 20000 - 1000 - 3000 - 7000);
  assert.equal(axeSpec(4).farmTreeMinutes, 6);
  assert.equal(axeSpec(7).forestMinutes, 6);
});

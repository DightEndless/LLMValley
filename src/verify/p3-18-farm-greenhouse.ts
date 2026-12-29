import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { ensureAutomation, runAutomationAtDawn } from "../core/automation.ts";
import {
  CLAIRE_NPC_ID,
  GREENHOUSE_BUILD_DAYS,
  GREENHOUSE_CRAFTSMAN_IDS,
  farmGreenhouseEligibility,
  tickFarmGreenhouseAtDawn,
} from "../core/greenhouse.ts";
import { farmProduceStarBonus } from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { cropById } from "../data/game-data.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { MINUTES_PER_DAY } from "../types.ts";

const persona = {
  name: "温室园丁",
  background: "专精四季反季温室栽培与花卉杂交的农场主",
  traits: ["耐心"],
  speechStyle: "温柔",
  likes: ["甜瓜"],
  dislikes: ["霜冻"],
};

const makeOptions = (weatherType: "sunny" | "rain" = "sunny"): WorldOptions => ({
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: weatherType, temp: weatherType === "rain" ? 12 : 16 }),
});

const freshWorld = (weatherType: "sunny" | "rain" = "sunny") =>
  new GameWorld(makeWorld({ botPersona: persona }), makeOptions(weatherType));

const ctxOf = (world: GameWorld) => ({
  world,
  bot: world.bots.get("bot_1")!,
  plan: new ActionPlan(world.time, 240),
});

test("买种前可比较首收、复收、产量和成品基础售价，含反季预订与花种", () => {
  const world = freshWorld();
  world.time = 600;
  ensureTownProjects(world).farmGreenhouse = { tier: 1, inviteMailSent: true };
  const browse = (place: string) => {
    const result = executeTool(ctxOf(world), "visit", { place, action: "browse" });
    assert.equal(result.ok, true, JSON.stringify(result));
    return result;
  };
  const shop = browse("麦金百货");
  const rows = shop.商品 as { 名称: string; 收成: string; 今日露天播种: string }[];
  assert.match(rows.find(r => r.名称 === "豌豆苗种子")!.收成, /首收1天.*一次性.*豌豆苗×1.*售价8 G/);
  const berry = rows.find(r => r.名称 === "草莓种子")!;
  assert.match(berry.收成, /首收7天.*每4天复收.*草莓×1.*售价50 G/);
  assert.match(berry.今日露天播种, /成熟/);
  assert.match(JSON.stringify(shop.反季农作物种子预订), /甜瓜种子[^}]*基础售价/);
  assert.match(JSON.stringify(browse("语花").商品), /种子[^}]*基础售价/);
});

async function advanceDawnToDay(world: GameWorld, targetDay: number) {
  while (world.day < targetDay) {
    const nextDay = world.day + 1;
    const wakeAt = (nextDay - 1) * MINUTES_PER_DAY + 360;
    world.schedule({ at: wakeAt, type: "daily_tick", day: nextDay });
    while (world.day < nextDay) {
      assert.ok(await world.step());
    }
  }
}

test("克莱儿好感 >60 与三工匠/钟楼门槛、3 天联合施工落成、好感奖励与 3D 建筑导出", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 200_000;
  bot.bag.push(
    itemStack(catalogItem("red_brick")!, 99),
    itemStack(catalogItem("wood")!, 99),
    itemStack(catalogItem("pressurized_copper_bar")!, 10),
    itemStack(catalogItem("obsidian_alloy")!, 10),
    itemStack(catalogItem("pressure_valve")!, 5),
    itemStack(catalogItem("gear_assembly")!, 5),
    itemStack(catalogItem("sheepskin")!, 2),
    itemStack(catalogItem("cowhide")!, 3),
  );

  // 未修钟楼、好感不足时拦截
  assert.equal(farmGreenhouseEligibility(world, bot).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "语花", action: "build", item: "农场温室" }).ok, false);

  // 完工钟楼 + 三工匠达 40，但克莱儿仅 60（必须严格大于 60）-> 仍拦截
  ensureTownProjects(world).projects.rebuild_clock_plaza.completedDay = 1;
  for (const id of GREENHOUSE_CRAFTSMAN_IDS) {
    world.npcs.get(id)!.friendship[bot.id] = 40;
  }
  world.npcs.get(CLAIRE_NPC_ID)!.friendship[bot.id] = 60;
  const elig60 = farmGreenhouseEligibility(world, bot);
  assert.equal(elig60.ok, false);
  assert.match(elig60.missing.join("；"), /大于 60/);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "语花", action: "build", item: "农场温室" }).ok, false);

  // 克莱儿升至 61（>60）：清晨触发邀约信，且在语花可发起联合施工
  world.npcs.get(CLAIRE_NPC_ID)!.friendship[bot.id] = 61;
  assert.equal(farmGreenhouseEligibility(world, bot).ok, true);
  await advanceDawnToDay(world, 2);
  assert.ok((world.mailbox ?? []).some((m) => m.fromId === CLAIRE_NPC_ID && m.subject.includes("反季农场玻璃温室邀约")));

  // 未建成前语花不开放购买夏/冬季植物
  assert.equal(executeTool(ctxOf(world), "visit", { place: "语花", action: "buy", item: "甜瓜种子", count: 1 }).ok, false);

  // 启动联合建造（周三前往语花，3 天工期）
  await advanceDawnToDay(world, 3);
  const startRes = executeTool(ctxOf(world), "visit", { place: "语花", action: "build", item: "农场温室" });
  assert.equal(startRes.ok, true);
  assert.equal(world.townProjects?.farmGreenhouse?.buildingUntilDay, 3 + GREENHOUSE_BUILD_DAYS);

  // 第 5 天仍处于施工期
  await advanceDawnToDay(world, 5);
  assert.equal(world.townProjects?.farmGreenhouse?.tier, 0);
  assert.match(buildContext(bot, world), /联合施工中/);

  // 第 6 天清晨落成：48 格温室花床 + 四位 NPC 好感 +10 + 贺信 + 3D 建筑导出
  await advanceDawnToDay(world, 6);
  assert.equal(world.townProjects?.farmGreenhouse?.tier, 1);
  assert.ok(world.farmUpgrades.includes("farm_greenhouse"));
  assert.equal(world.farm.plots.filter((p) => p.map === "farm_greenhouse").length, 48);
  assert.equal(world.npcs.get(CLAIRE_NPC_ID)!.friendship[bot.id], 71);
  assert.equal(world.npcs.get("npc_05")!.friendship[bot.id], 50);
  assert.ok((world.mailbox ?? []).some((m) => m.subject.includes("反季农场温室已完工交付")));

  const render = toRenderWorld(world);
  assert.ok(render.buildings.some((b) => b.id === "farm_greenhouse" && b.type === "greenhouse" && b.level === 1));
  assert.match(buildContext(bot, world), /反季农场温室（1 阶，共 48 格）/);
});

test("反季种植防换季枯萎、2 阶自动滴灌避雨、3 阶提速 + 保底 +1 星、自动收割与存读档", async () => {
  // 从冬季第 28 天（day = 112）下起雨来，验证跨季入春（day = 113）表现
  const world = freshWorld("rain");
  const bot = world.bots.get("bot_1")!;
  world.day = 112;
  world.season = "winter";
  world.time = (world.day - 1) * MINUTES_PER_DAY + 360;
  bot.wallet = 300_000;
  bot.energy = 100;
  bot.bag.push(
    itemStack(catalogItem("red_brick")!, 60),
    itemStack(catalogItem("wood")!, 99),
    itemStack(catalogItem("pressurized_copper_bar")!, 10),
    itemStack(catalogItem("obsidian_alloy")!, 10),
    itemStack(catalogItem("root_dew")!, 10),
    itemStack(catalogItem("pressure_valve")!, 5),
    itemStack(catalogItem("lumen_gold_bar")!, 10),
    itemStack(catalogItem("lumen_feather")!, 10),
    itemStack(catalogItem("gear_assembly")!, 5),
    itemStack(catalogItem("sheepskin")!, 2),
    itemStack(catalogItem("cowhide")!, 3),
  );

  // 先直接激活 1 阶温室并通过语花测试买反季种子
  ensureTownProjects(world).projects.rebuild_clock_plaza.completedDay = 1;
  for (const id of GREENHOUSE_CRAFTSMAN_IDS) world.npcs.get(id)!.friendship[bot.id] = 40;
  world.npcs.get(CLAIRE_NPC_ID)!.friendship[bot.id] = 61;
  const ghState = ensureTownProjects(world);
  ghState.farmGreenhouse = { tier: 1, inviteMailSent: true };
  world.farmUpgrades.push("farm_greenhouse");
  // 语花专营四季花种，不售卖农作物；周六（day=111）在麦金百货按双倍价预订反季「甜瓜种子」，次日（day=112）清晨邮箱寄达
  assert.equal(executeTool(ctxOf(world), "visit", { place: "语花", action: "buy", item: "甜瓜种子", count: 1 }).ok, false);
  world.day = 111;
  world.time = (world.day - 1) * MINUTES_PER_DAY + 600;
  const buyOffSeason = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "甜瓜种子", count: 4 });
  assert.equal(buyOffSeason.ok, true);
  assert.ok((world.mailbox ?? []).some((m) => m.fromId === "npc_01" && m.day === 112 && m.items?.some((it) => it.id === "melon" && it.count === 4)));
  world.day = 112;
  world.time = (world.day - 1) * MINUTES_PER_DAY + 360;
  bot.bag.push({ id: "melon", name: "甜瓜种子", kind: "seed", count: 4 });

  // 用 upgrade 完成一次到 1->? 先补齐 1 阶地块：更真实地用 tick 前置建好或直接 upgrade 到 2 阶再测 1 阶雨水/跨季
  // 先测 1 阶跨季枯萎 + 避雨：补 1 阶地块后在温室内种甜瓜，同时在 north_field 种1格甜瓜作对照
  ghState.farmGreenhouse = { tier: 0, buildingUntilDay: 112, inviteMailSent: true };
  world.farmUpgrades = [];
  tickFarmGreenhouseAtDawn(world);
  assert.equal(ghState.farmGreenhouse.tier, 1);

  assert.equal(executeTool(ctxOf(world), "go", { place: "农场温室" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "plant", { area: "农场温室", seed: "甜瓜种子", count: 4 }).ok, true);
  const outdoorPlot = { id: "nf_0", area: "north_field" as const, x: 20, y: 12, tilled: true, wateredToday: false, crop: { id: "melon", plantedAt: world.time, stage: 0, daysWatered: 0 } };
  world.farm.plots.push(outdoorPlot);

  // 跨季进入春季第 1 天（雨天）：露天甜瓜过季枯萎，温室甜瓜存活且不受露天雨水浇灌
  await advanceDawnToDay(world, 113);
  assert.equal(world.season, "spring");
  assert.equal(outdoorPlot.crop, undefined);
  const ghPlanted = world.farm.plots.filter((p) => p.map === "farm_greenhouse" && p.crop);
  assert.equal(ghPlanted.length, 4);
  assert.equal(ghPlanted[0]!.crop!.id, "melon");
  assert.equal(ghPlanted[0]!.wateredToday, false);

  // 升级至 2 阶：96 格 + 清晨自动滴灌
  const up2 = executeTool(ctxOf(world), "visit", { place: "语花", action: "upgrade", item: "农场温室" });
  assert.equal(up2.ok, true);
  assert.equal(ghState.farmGreenhouse!.tier, 2);
  assert.equal(world.farm.plots.filter((p) => p.map === "farm_greenhouse").length, 96);
  await advanceDawnToDay(world, 114);
  assert.equal(ghPlanted[0]!.wateredToday, true);

  // 升级至 3 阶（避开周二休店，于第 115 天周三升级）：144 格 + 生长提速 25% + 收获保底 +1 星
  await advanceDawnToDay(world, 115);
  const up3 = executeTool(ctxOf(world), "visit", { place: "语花", action: "upgrade", item: "农场温室" });
  assert.equal(up3.ok, true);
  assert.equal(ghState.farmGreenhouse!.tier, 3);
  assert.equal(world.farm.plots.filter((p) => p.map === "farm_greenhouse").length, 144);

  // 甜瓜原 growDays = 6，3 阶 0.75 倍 -> Math.round(6 * 0.75) = 5 天成熟
  const melonDef = cropById("melon")!;
  assert.ok(melonDef.growDays >= 6);
  await advanceDawnToDay(world, 119); // 从 day 114 清晨自动滴灌算起共经过 5 个浇水结算日
  assert.ok(ghPlanted[0]!.crop!.stage >= 4, `预期 3 阶温室甜瓜应已成熟，实际 stage=${ghPlanted[0]!.crop!.stage}`);

  // 收获前 2 株验证保底 +1 星；留 2 株给瓦特自动收割机收取
  const baseCropBonus = farmProduceStarBonus(world, "crop");
  bot.energy = 100;
  const harvestRes = executeTool(ctxOf(world), "harvest", { area: "农场温室", count: 2 });
  assert.equal(harvestRes.ok, true);
  const harvestedMelon = bot.bag.find((i) => i.id === "melon");
  assert.ok(harvestedMelon);
  assert.ok((harvestedMelon.quality ?? 0) >= Math.min(5, baseCropBonus + 1));

  // 安装瓦特自动化「field:farm_greenhouse」收割剩余成熟作物
  const auto = ensureAutomation(world);
  auto.siloBuilt = true;
  auto.siloTier = 1;
  auto.collectors.push("field:farm_greenhouse");
  runAutomationAtDawn(world);
  assert.ok(auto.inputBin.some((i) => i.id === "melon" && (i.quality ?? 0) >= 1));

  // 存读档往返保留 3 阶温室与全部 144 格地块
  const reloaded = deserializeWorld(serializeWorld(world));
  assert.equal(reloaded.townProjects?.farmGreenhouse?.tier, 3);
  assert.ok(reloaded.farmUpgrades);
  assert.ok(reloaded.farmUpgrades.includes("farm_greenhouse"));
  assert.equal(reloaded.farm.plots.filter((p) => p.map === "farm_greenhouse").length, 144);
});

test("金斯利春季首次成功买豆苗按剩余生长期给一次经营闲聊：失败不记、读档不重播、室友独立", () => {
  const data = makeWorld({ botPersona: persona });
  data.bots.set("bot_2", makeBot({ id: "bot_2", persona: { ...persona, name: "小双" } }));
  data.bots.set("bot_3", makeBot({ id: "bot_3", persona: { ...persona, name: "小言" } }));
  const world = new GameWorld(data, makeOptions());
  const [b1, b2, b3] = [...world.bots.values()];
  world.day = 1;
  world.season = "spring";
  world.time = 600;
  for (const b of [b1!, b2!, b3!]) b.position = { map: "in_shop_general", x: 5, y: 5 };

  // 钱不够失败不记
  b1!.wallet = 4;
  const failBuy = executeTool({ world, bot: b1!, plan: new ActionPlan(world.time, 240) }, "visit", { place: "麦金百货", action: "buy", item: "豌豆苗种子", count: 2 });
  assert.equal(failBuy.ok, false);
  assert.equal(failBuy.金斯利顺口说, undefined);

  // 春 1 批购成功：触发早春草莓经营闲聊一次
  b1!.wallet = 500;
  const firstBuy = executeTool({ world, bot: b1!, plan: new ActionPlan(world.time, 240) }, "visit", { place: "麦金百货", action: "buy", item: "豌豆苗种子", count: 4 });
  assert.equal(firstBuy.ok, true);
  assert.match(String(firstBuy.金斯利顺口说), /草莓/);

  // 同一居民再买不再重复
  const secondBuy = executeTool({ world, bot: b1!, plan: new ActionPlan(world.time, 240) }, "visit", { place: "麦金百货", action: "buy", item: "豌豆苗种子", count: 2 });
  assert.equal(secondBuy.ok, true);
  assert.equal(secondBuy.金斯利顺口说, undefined);

  // 存读档后不重播，且室友独立
  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), makeOptions());
  const [r1, r2, r3] = [...restored.bots.values()];
  const afterReload = executeTool({ world: restored, bot: r1!, plan: new ActionPlan(restored.time, 240) }, "visit", { place: "麦金百货", action: "buy", item: "豌豆苗种子", count: 1 });
  assert.equal(afterReload.ok, true);
  assert.equal(afterReload.金斯利顺口说, undefined);

  // 春 19 日（周五，非公休日）：草莓来不及两收、花椰菜来不及收，仍够种土豆
  restored.day = 19;
  restored.season = "spring";
  restored.time = (restored.day - 1) * MINUTES_PER_DAY + 600;
  r2!.wallet = 500;
  const midSpring = executeTool({ world: restored, bot: r2!, plan: new ActionPlan(restored.time, 240) }, "visit", { place: "麦金百货", action: "buy", item: "豌豆苗种子", count: 3 });
  assert.equal(midSpring.ok, true);
  assert.match(String(midSpring.金斯利顺口说), /土豆/);

  // 春 24 日（周三，非公休日）：三种都来不及，不硬推且不记
  restored.day = 24;
  restored.season = "spring";
  restored.time = (restored.day - 1) * MINUTES_PER_DAY + 600;
  r3!.wallet = 500;
  const lateSpring = executeTool({ world: restored, bot: r3!, plan: new ActionPlan(restored.time, 240) }, "visit", { place: "麦金百货", action: "buy", item: "豌豆苗种子", count: 2 });
  assert.equal(lateSpring.ok, true);
  assert.equal(lateSpring.金斯利顺口说, undefined);
});

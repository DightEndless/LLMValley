import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { computeFarmPatches } from "../core/farm-patches.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { activeCommissions, availableMail } from "../core/mailbox.ts";
import { boostNpcFriendship } from "../core/npcs.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import {
  ANNEX_DEEDS,
  allMainProjectsCompleted,
  ensureTownProjects,
  isProjectCompleted,
  trapDailyCatchCount,
  trapUpgradeCost,
} from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { buildLocalTextView } from "../render/text-map.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "镇建队长",
  background: "热衷修复镇上基础设施与开垦北方新田的开拓农夫",
  traits: ["实干"],
  speechStyle: "简明",
  likes: ["工程"],
  dislikes: ["浪费"],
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

test("老灯塔工程解锁海洋鱼笼、无上限线性升级与淡水鱼笼小DLC", async () => {
  const world = freshWorld();
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = makeBot({ id: "bot_2", persona: { ...persona, name: "助手" } });
  world.bots.set(bot2.id, bot2);

  // 未修灯塔前，海洋/淡水鱼笼与淡水蓝图均不可用
  assert.equal(executeTool(ctxOf(world, "bot_1"), "visit", { place: "海洋鱼笼", action: "gather" }).ok, false);
  assert.equal(executeTool(ctxOf(world, "bot_1"), "visit", { place: "瓦特工坊", action: "contribute", item: "淡水鱼笼蓝图" }).ok, false);

  // 两名居民合力交付老灯塔材料与 10000 G 工程款
  bot2.wallet = 15000;
  bot1.bag.push(
    itemStack(catalogItem("copper_bar")!, 10),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 5),
    itemStack(catalogItem("gear_assembly")!, 1),
  );
  bot2.bag.push(
    itemStack(catalogItem("wood")!, 99),
    itemStack(catalogItem("wood")!, 21),
    itemStack(catalogItem("stone")!, 99),
    itemStack(catalogItem("stone")!, 21),
    itemStack(catalogItem("quartz")!, 10),
    itemStack(catalogItem("dried_fish")!, 5),
    itemStack(catalogItem("down_cloth")!, 2),
  );

  world.farm.chest = bot1.bag.splice(0);
  const doneRes = executeTool(ctxOf(world,"bot_2"), "visit", {place:"老灯塔",action:"contribute"});
  assert.equal(doneRes.ok, true);
  assert.equal(doneRes.已完工, true);
  assert.equal(isProjectCompleted(world, "rebuild_lighthouse"), true);
  assert.equal(ensureTownProjects(world).seaTrapLevel, 1);

  // 跨日清晨自动捕获 2 条海鱼，收取时写入全存档图鉴
  await advanceDay(world);
  assert.equal(ensureTownProjects(world).seaTrapCatch.reduce((s, i) => s + i.count, 0), trapDailyCatchCount(1));
  const gatherSea = executeTool(ctxOf(world, "bot_1"), "visit", { place: "海洋鱼笼", action: "gather" });
  assert.equal(gatherSea.ok, true);
  assert.ok((world.compendium?.discovered.length ?? 0) >= 1);

  // 海洋鱼笼分别可在瓦特工坊与白石铁艺无上限线性升级（测试升至 4 级）
  bot1.wallet = 5000;
  bot1.bag.push(itemStack(catalogItem("copper_bar")!, 20), itemStack(catalogItem("iron_bar")!, 20));
  const c1 = trapUpgradeCost(1);
  assert.deepEqual(c1, { nextLevel: 2, gold: 200, materials: { copper_bar: 1, iron_bar: 1 } });
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "瓦特工坊", action: "upgrade", item: "海洋鱼笼" }).ok);
  assert.equal(ensureTownProjects(world).seaTrapLevel, 2);
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "白石铁艺", action: "upgrade", item: "海洋鱼笼" }).ok);
  assert.equal(ensureTownProjects(world).seaTrapLevel, 3);
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "瓦特工坊", action: "upgrade", item: "海洋鱼笼" }).ok);
  assert.equal(ensureTownProjects(world).seaTrapLevel, 4);
  assert.equal(trapDailyCatchCount(4), 5);

  // 淡水鱼笼 DLC：必须先在瓦特工坊研完蓝图，再去白石铁艺打造湖区诱鱼灯柱
  assert.equal(executeTool(ctxOf(world, "bot_1"), "visit", { place: "白石铁艺", action: "upgrade", item: "湖区诱鱼灯柱" }).ok, false);
  bot1.bag.push(
    itemStack(catalogItem("wood")!, 10),
    itemStack(catalogItem("quartz")!, 4),
    { ...fishItem(FISH.find((f) => f.id === "fish_crucian")!), count: 2 },
  );
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "瓦特工坊", action: "contribute", item: "淡水鱼笼蓝图" }).ok);
  assert.equal(ensureTownProjects(world).freshwaterBlueprintDone, true);
  assert.equal(ensureTownProjects(world).lakeTrapLevel, 0);

  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "白石铁艺", action: "upgrade", item: "湖区诱鱼灯柱" }).ok);
  assert.equal(ensureTownProjects(world).lakeBeaconDone, true);
  assert.equal(ensureTownProjects(world).lakeTrapLevel, 1);

  // 跨日后湖区淡水鱼笼自动捕鱼，也可升级与收取
  await advanceDay(world);
  assert.equal(ensureTownProjects(world).lakeTrapCatch.reduce((s, i) => s + i.count, 0), trapDailyCatchCount(1));
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "淡水鱼笼", action: "gather" }).ok);
});

test("旧码头解锁出货箱海产/加工品 +10% 与海克在港远洋稀有补给摊", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 20000;

  // 完成旧码头工程
  bot.bag.push(
    itemStack(catalogItem("copper_bar")!, 5),
    itemStack(catalogItem("iron_bar")!, 10),
    itemStack(catalogItem("gold_bar")!, 5),
    itemStack(catalogItem("pressure_valve")!, 1),
    itemStack(catalogItem("wood")!, 99),
    itemStack(catalogItem("wood")!, 51),
    itemStack(catalogItem("stone")!, 99),
    itemStack(catalogItem("stone")!, 1),
    itemStack(catalogItem("artisan_cheese")!, 3),
    itemStack(catalogItem("pressed_oil")!, 5),
    itemStack(catalogItem("wool_cloth")!, 2),
  );
  assert.ok(executeTool(ctxOf(world), "visit", { place: "旧码头", action: "contribute" }).ok);
  assert.equal(isProjectCompleted(world, "rebuild_pier"), true);

  // 投递银汉鱼（鱼类 +10%）、果酱（加工品 +10%）与防风草（不享码头加成）
  const silver = fishItem(FISH.find((f) => f.id === "fish_silverside")!);
  const jam = itemStack(catalogItem("fruit_jam")!, 1);
  const parsnip = { id: "parsnip", name: "防风草", kind: "crop" as const, count: 1 };
  bot.bag.push(silver, jam, parsnip);
  assert.ok(executeTool(ctxOf(world), "ship", { item: "银汉鱼", count: 1 }).ok);
  assert.ok(executeTool(ctxOf(world), "ship", { item: "果酱", count: 1 }).ok);
  assert.ok(executeTool(ctxOf(world), "ship", { item: "防风草", count: 1 }).ok);

  const expectedSilver = Math.round(itemSellPrice(silver) * 1.1);
  const expectedJam = Math.round(itemSellPrice(jam) * 1.1);
  const expectedParsnip = itemSellPrice(parsnip);
  await advanceDay(world);
  assert.equal(world.farm.lastShippingReport?.total, expectedSilver + expectedJam + expectedParsnip);

  // 第 2 天海克仍在港（第 1–3 天在港）：远洋补给摊可用，每种每航次限购 1 份
  assert.equal(world.npcs.get("npc_09")?.away, undefined);
  const hakeBrowse = executeTool(ctxOf(world), "visit", { place: "海克补给", action: "browse" });
  assert.equal(hakeBrowse.ok, true);
  assert.ok(Array.isArray(hakeBrowse.货品) && hakeBrowse.货品.length === 4);

  const firstDealName = String((hakeBrowse.货品 as Array<{ 名称: string }>)[0]!.名称);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "海克补给", action: "buy", item: firstDealName }).ok);
  // 同航次不可重复购买同一稀缺货品
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海克补给", action: "buy", item: firstDealName }).ok, false);

  // 第 4 天海克出海离港（第 4–9 天出海）：补给摊不可用
  while (world.day < 4) await advanceDay(world);
  assert.ok(world.npcs.get("npc_09")?.away);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海克补给", action: "browse" }).ok, false);

  // 第 10 天海克第 2 航次归港：可再次浏览并采购新航次稀缺货品
  while (world.day < 10) await advanceDay(world);
  assert.equal(world.npcs.get("npc_09")?.away, undefined);
  const cycle2Browse = executeTool(ctxOf(world), "visit", { place: "海克补给", action: "browse" });
  assert.equal(cycle2Browse.ok, true);
  const c2DealName = String((cycle2Browse.货品 as Array<{ 名称: string }>)[0]!.名称);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "海克补给", action: "buy", item: c2DealName }).ok);
});

test("钟楼广场好感只增不减、周一全员 +2、节日奖励翻倍与每日委托 +25%", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const claire = world.npcs.get("npc_01")!;

  // 完工前扣好感会下降
  claire.friendship[bot.id] = 40;
  boostNpcFriendship(world, "npc_01", bot, -5);
  assert.equal(claire.friendship[bot.id], 35);

  // 完工钟楼广场
  bot.wallet = 15000;
  bot.bag.push(
    itemStack(catalogItem("copper_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 10),
    itemStack(catalogItem("gear_assembly")!, 1),
    itemStack(catalogItem("pressure_valve")!, 1),
    itemStack(catalogItem("stone")!, 99),
    itemStack(catalogItem("stone")!, 51),
    itemStack(catalogItem("wood")!, 99),
    itemStack(catalogItem("wood")!, 1),
    itemStack(catalogItem("simmered_fruit_syrup")!, 3),
    itemStack(catalogItem("hearty_feast")!, 2),
    itemStack(catalogItem("wool_cloth")!, 3),
  );
  assert.ok(executeTool(ctxOf(world), "visit", { place: "钟楼广场", action: "contribute" }).ok);
  assert.equal(isProjectCompleted(world, "rebuild_clock_plaza"), true);

  // 完工后负向好感变化被免疫
  const before = claire.friendship[bot.id]!;
  boostNpcFriendship(world, "npc_01", bot, -10);
  assert.equal(claire.friendship[bot.id], before);

  // 跨入第 8 天周一清晨：在镇 NPC 好感 +2，离港中的海克（第 1–6 天出海、第 7–9 天在港，此处第 8 天也在港）均应 +2
  while (world.day < 8) await advanceDay(world);
  assert.equal(claire.friendship[bot.id], before + 2);

  // 第 8 天起的每日委托报酬 +25%
  const comms = activeCommissions(world);
  assert.ok(comms.length >= 1);
  assert.ok(comms[0]!.rewardGold >= 100);

  // 春第 14 天春日茶会（10:00–18:00）：参加庆典与献礼奖励翻倍
  while (world.day < 14) await advanceDay(world);
  world.time = 14 * 1440 + 11 * 60;
  const fBeforeGather = claire.friendship[bot.id]!;
  const gatherRes = executeTool(ctxOf(world), "visit", { place: "春日茶会", action: "gather" });
  assert.equal(gatherRes.ok, true);
  assert.equal(claire.friendship[bot.id]! - fBeforeGather, 10); // 基础 5 * 2

  const walletBefore = bot.wallet;
  bot.bag.push({ id: "parsnip", name: "防风草", kind: "crop" as const, count: 1 });
  const contribRes = executeTool(ctxOf(world), "visit", { place: "春日茶会", action: "contribute", item: "防风草" });
  assert.equal(contribRes.ok, true);
  assert.equal(bot.wallet - walletBefore, 100); // 基础 50 * 2
});

test("四大工程全部完工才触发镇长来信、市政厅购北方新田地契、独立地图耕种与存档读档", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 1_000_000;

  // 未全部完工前禁止去北方新田、禁止买地契
  assert.equal(executeTool(ctxOf(world), "go", { place: "北方新田" }).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "钟楼市政厅", action: "buy" }).ok, false);

  // 一口气交齐前三项工程（尚未完成图书馆）
  bot.bag.push(
    itemStack(catalogItem("copper_bar")!, 25),
    itemStack(catalogItem("iron_bar")!, 20),
    itemStack(catalogItem("gold_bar")!, 25),
    itemStack(catalogItem("gear_assembly")!, 3),
    itemStack(catalogItem("pressure_valve")!, 3),
    { id: "wood", name: "木材", kind: "material" as const, count: 470 },
    { id: "stone", name: "石头", kind: "material" as const, count: 520 },
    itemStack(catalogItem("quartz")!, 25),
    itemStack(catalogItem("dried_fish")!, 5),
    itemStack(catalogItem("artisan_cheese")!, 3),
    itemStack(catalogItem("pressed_oil")!, 10),
    itemStack(catalogItem("simmered_fruit_syrup")!, 3),
    itemStack(catalogItem("hearty_feast")!, 2),
    itemStack(catalogItem("down_cloth")!, 4),
    itemStack(catalogItem("wool_cloth")!, 5),
  );
  for (const place of ["老灯塔","旧码头","钟楼广场"]) assert.ok(executeTool(ctxOf(world), "visit", { place, action: "contribute" }).ok);
  assert.equal(allMainProjectsCompleted(world), true);
  assert.equal(ensureTownProjects(world).bayTownTrophyAwarded, true);
  // 仅前三项完工时尚未开放北方新田地契
  assert.equal(executeTool(ctxOf(world), "visit", { place: "钟楼市政厅", action: "buy" }).ok, false);

  // 补齐第四项工程「翻新石砖图书馆」后才解锁北方新田地契与终身荣誉借阅证
  assert.ok(executeTool(ctxOf(world), "visit", { place: "图书馆翻新", action: "contribute" }).ok);
  assert.equal(ensureTownProjects(world).honoraryLibraryCard, true);
  assert.ok(availableMail(world).some((m) => m.fromId === "npc_11" && m.subject.includes("北方新田")));

  // 在钟楼市政厅连续买下 3 期十万级地契（100,000 / 300,000 / 500,000）
  for (const tier of ANNEX_DEEDS) {
    const buyRes = executeTool(ctxOf(world), "visit", { place: "钟楼市政厅", action: "buy" });
    assert.equal(buyRes.ok, true);
    assert.equal(buyRes.北方新田总格数, tier.level * 80);
  }
  assert.equal(ensureTownProjects(world).farmAnnexLevel, 3);
  assert.equal(world.farm.plots.filter((p) => p.map === "north_annex").length, 240);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "钟楼市政厅", action: "buy" }).ok, false);

  // 原农场编号田块不受北方新田干扰
  assert.equal(computeFarmPatches(world).length, 0);

  // go / till / plant / water / harvest 在北方新田闭环运作
  const goRes = executeTool(ctxOf(world), "go", { place: "北方新田" });
  assert.equal(goRes.ok, true);
  assert.equal(bot.position.map, "north_annex");
  assert.ok(executeTool(ctxOf(world), "till", { area: "北方新田", count: 4 }).ok);
  bot.bag.push({ id: "parsnip", name: "防风草种子", kind: "seed" as const, count: 4 });
  assert.ok(executeTool(ctxOf(world), "plant", { area: "北方新田", seed: "防风草种子", count: 4 }).ok);
  assert.ok(executeTool(ctxOf(world), "water", { area: "北方新田", count: 4 }).ok);
  for (const p of world.farm.plots.filter((pt) => pt.map === "north_annex" && pt.crop)) {
    p.crop!.stage = 4;
  }
  const harv = executeTool(ctxOf(world), "harvest", { area: "北方新田", count: 4 });
  assert.equal(harv.ok, true);
  assert.match(buildLocalTextView(world, bot), /周身视野/);
  assert.match(buildContext(bot, world), /北方新田（第 3 期/);
  assert.equal(toRenderWorld(world).townProjects.farmAnnexLevel, 3);

  // 存档 / 读档完整还原
  const restored = deserializeWorld(serializeWorld(world));
  assert.equal(allMainProjectsCompleted(restored), true);
  assert.equal(ensureTownProjects(restored).farmAnnexLevel, 3);
  assert.equal(restored.farm.plots.filter((p) => p.map === "north_annex").length, 240);
});

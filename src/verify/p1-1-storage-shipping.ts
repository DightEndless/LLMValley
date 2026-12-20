import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildContext, buildSystemPrompt } from "../agent/context.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import { CHEST_CAPACITY, DEFAULT_BAG_CAPACITY, EXPANDED_BAG_CAPACITY, bagCapacity } from "../core/inventory.ts";
import { isWalkableCell, route } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { INTERIORS } from "../data/interiors.ts";
import { cropById } from "../data/game-data.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { townPlaces } from "../data/town.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const persona = { name: "阿田", background: "刚来到拉拉米山谷的农场新手", traits: [], speechStyle: "", likes: [], dislikes: [] };
const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 16 }),
};

function freshWorld() {
  const world = new GameWorld(makeWorld({ botPersona: persona }), options);
  return world;
}

const ctxOf = (world: GameWorld, botId = "bot_1") => ({
  world,
  bot: world.bots.get(botId)!,
  plan: new ActionPlan(world.time, 240),
});

async function advanceToNextDay(world: GameWorld) {
  const startDay = world.day;
  while (world.day === startDay) {
    assert.ok(await world.step());
  }
  assert.equal(world.day, startDay + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("游戏定名：系统提示词与页面标题包含拉拉米山谷且保留海湾镇", () => {
  const world = freshWorld();
  const prompt = buildSystemPrompt(world.bots.get("bot_1")!);
  assert.match(prompt, /拉拉米山谷/);
  assert.match(prompt, /海湾镇/);
  const html = readFileSync(new URL("../../client/index.html", import.meta.url), "utf8");
  assert.match(html, /<title>拉拉米山谷/);
  assert.deepEqual(TOOL_SCHEMAS.slice(0, 3).map((s) => s.function.name), ["look", "search_memory", "expand_memory"]);
});

test("农舍储物箱：位置可达、跨图自动寻路存取、堆叠、36 格上限与满包拒取", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const chestCell = { map: "house" as const, x: 13, y: 2 };
  assert.ok(isWalkableCell(chestCell), "农舍储物箱前格应可行走");
  assert.ok(isWalkableCell({ map: "house", ...INTERIORS.house.door }), "农舍门应可行走");
  assert.ok(route(bot.position, chestCell), "从农场应能寻路到农舍储物箱");

  // 拒绝存放工具
  bot.bag = [{ id: "hoe", name: "锄头", kind: "tool", count: 1 }];
  assert.equal(executeTool(ctxOf(world), "store", { item: "锄头" }).ok, false);

  // 从小镇跨图回农舍存物品并堆叠
  bot.position = { map: "town", x: 10, y: 10 };
  bot.bag = [
    { id: "parsnip", name: "防风草", kind: "crop", count: 5 },
    { id: "wood", name: "木材", kind: "material", count: 3 },
  ];
  const storeRes = executeTool(ctxOf(world), "store", { item: "防风草", count: 3 });
  assert.ok(storeRes.ok, String(storeRes.error));
  assert.equal(bot.position.map, "house");
  assert.deepEqual(bot.position, chestCell);
  assert.equal(bot.bag.find((i) => i.id === "parsnip")?.count, 2);
  assert.equal(world.farm.chest?.find((i) => i.id === "parsnip")?.count, 3);

  // 同类再次存入自动堆叠
  const storeRest = executeTool(ctxOf(world), "store", { item: "防风草" });
  assert.ok(storeRest.ok);
  assert.equal(world.farm.chest?.find((i) => i.id === "parsnip")?.count, 5);
  assert.equal(bot.bag.some((i) => i.id === "parsnip"), false);

  // 塞满 36 格后拒绝新物品种类
  world.farm.chest = Array.from({ length: CHEST_CAPACITY }, (_, idx) => ({
    id: `custom_${idx}`,
    name: `杂物${idx}`,
    kind: "forage" as const,
    count: 1,
  }));
  bot.bag = [{ id: "potato", name: "土豆", kind: "crop", count: 2 }];
  const fullChest = executeTool(ctxOf(world), "store", { item: "土豆" });
  assert.equal(fullChest.ok, false);
  assert.match(String(fullChest.error), /满了/);

  // 背包满时拒绝从储物箱取出
  bot.bag = Array.from({ length: DEFAULT_BAG_CAPACITY }, (_, idx) => ({
    id: `bag_${idx}`,
    name: `包内物${idx}`,
    kind: "forage" as const,
    count: 1,
  }));
  const fullBagTake = executeTool(ctxOf(world), "take", { item: "杂物0", count: 1 });
  assert.equal(fullBagTake.ok, false);
  assert.match(String(fullBagTake.error), /背包满了/);

  // 腾出一格后可取出
  bot.bag.pop();
  const takeOk = executeTool(ctxOf(world), "take", { item: "杂物0", count: 1 });
  assert.ok(takeOk.ok, String(takeOk.error));
  assert.equal(bot.bag.length, DEFAULT_BAG_CAPACITY);
  assert.equal(world.farm.chest.length, CHEST_CAPACITY - 1);
});

test("28 格背包扩容：麦金百货浏览与购买、余额校验、防重复购买、扩容后装满 28 种与渲染同步", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const storeDoor = townPlaces().find((p) => p.id === "shop_general")!.door;
  bot.position = { map: "town", ...storeDoor };

  // browse 保留原商品并展示升级项
  const browse = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "browse" });
  assert.ok(browse.ok);
  const upgrades = browse.升级 as Array<{ id: string; 价格: string; 已拥有: boolean }>;
  assert.equal(upgrades[0]?.id, "backpack_28");
  assert.equal(upgrades[0]?.价格, "1000 G");
  assert.equal(upgrades[0]?.已拥有, false);

  // 余额不足拒绝
  bot.wallet = 999;
  const broke = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "大号帆布背包" });
  assert.equal(broke.ok, false);
  assert.match(String(broke.error), /钱不够/);

  // 1000 G 购买成功，且不占背包格
  bot.wallet = 1500;
  const bought = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "backpack_24" });
  assert.ok(bought.ok, String(bought.error));
  assert.equal(bot.wallet, 500);
  assert.equal(bagCapacity(bot), EXPANDED_BAG_CAPACITY);
  assert.equal(bot.bag.length, 0);

  // 重复购买拒绝
  bot.wallet = 2500;
  const dup = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "backpack_24" });
  assert.equal(dup.ok, false);
  assert.match(String(dup.error), /已经扩容/);

  // 扩容后可装 28 种，第 29 种拒绝
  for (let i = 0; i < EXPANDED_BAG_CAPACITY; i++) {
    bot.bag.push({ id: `item_${i}`, name: `货物${i}`, kind: "forage", count: 1 });
  }
  const fail29 = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "bread", count: 1 });
  assert.equal(fail29.ok, false);
  assert.match(String(fail29.error), /背包满了/);

  // 上下文、look 与渲染快照显示 28 格上限
  const ctxText = buildContext(bot, world);
  assert.match(ctxText, /（28\/28）/);
  const look = executeTool(ctxOf(world), "look", {});
  assert.equal(look.bagCapacity, 28);
  const render = toRenderWorld(world);
  assert.equal(render.bots[0]?.bagCapacity, 28);
});

test("出货箱次日 06:00 真结算：投递不即时加钱、跨日结算入账并生成账单、支持多 Bot 与旧档无 ownerId", async () => {
  const world = freshWorld();
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = makeBot({
    id: "bot_2",
    persona: { name: "阿渔", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] },
    startX: 28,
    startY: 12,
  });
  world.bots.set(bot2.id, bot2);
  world.queue.push({ at: world.time, type: "wakeup", bot: bot2.id });

  const parsnipPrice = cropById("parsnip")!.cropSellPrice;
  bot1.wallet = 100;
  bot1.bag = [{ id: "parsnip", name: "防风草", kind: "crop", count: 2 }];
  bot2.wallet = 50;
  bot2.bag = [{ id: "fish_crucian", name: "鲫鱼", kind: "fish", count: 2 }]; // 单价 24 -> 48 G

  const r1 = executeTool(ctxOf(world, "bot_1"), "ship", { item: "防风草", count: 2 });
  assert.ok(r1.ok, String(r1.error));
  assert.equal(bot1.wallet, 100, "投递当天不应提前加钱");
  assert.equal(bot1.bag.length, 0);

  const r2 = executeTool(ctxOf(world, "bot_2"), "visit", { place: "出货箱", action: "ship", item: "鲫鱼" });
  assert.ok(r2.ok, String(r2.error));
  assert.equal(bot2.wallet, 50, "投递当天不应提前加钱");

  // 模拟旧档遗留无 ownerId 物品：木材×1（单价 6 G），应结算给首位 bot_1
  world.farm.storage.push({ id: "wood", name: "木材", kind: "material", count: 1 });
  assert.equal(world.farm.storage.length, 3);

  await advanceToNextDay(world);

  const expectedTotal = parsnipPrice * 2 + 48 + 6;
  assert.equal(world.farm.storage.length, 0, "次日 06:00 后应清空出货箱");
  assert.equal(bot1.wallet, 100 + parsnipPrice * 2 + 6);
  assert.equal(bot2.wallet, 50 + 48);
  assert.equal(world.farm.lastShippingReport?.day, 2);
  assert.equal(world.farm.lastShippingReport?.total, expectedTotal);
  assert.equal(world.farm.lastShippingReport?.items.length, 3);
  assert.match(bot1.dayFrozenPrefix?.text ?? "", /昨日出货账单/);
  assert.match(bot1.dayFrozenPrefix?.text ?? "", new RegExp(`${expectedTotal} G`));
  assert.ok(world.events.some((ev) => ev.type === "shipping_settled"));
});

test("存档与读档：完整保留扩容背包、储物箱、待结算账单，且兼容缺失新字段的旧档", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.bagCapacity = 24;
  world.farm.chest = [{ id: "copper_ore", name: "铜矿石", kind: "mineral", count: 4 }];
  world.farm.storage = [{ id: "parsnip", name: "防风草", kind: "crop", count: 3, ownerId: "bot_1" }];
  world.farm.lastShippingReport = {
    day: 2,
    total: 70,
    items: [{ id: "parsnip", name: "防风草", kind: "crop", count: 2, unitPrice: 35, subtotal: 70, ownerId: "bot_1" }],
  };

  const saved = serializeWorld(world);
  const restored = deserializeWorld(saved);
  const rbot = restored.bots.get("bot_1")!;
  assert.equal(rbot.bagCapacity, 24);
  assert.equal(restored.farm.chest?.length, 1);
  assert.equal(restored.farm.storage[0]?.ownerId, "bot_1");
  assert.deepEqual(restored.farm.lastShippingReport, world.farm.lastShippingReport);

  // 旧档兼容：删除新字段后仍能正常读取并回退默认 12 格
  const legacy = structuredClone(saved);
  delete legacy.world.bots[0]!.bagCapacity;
  delete legacy.world.farm.chest;
  delete legacy.world.farm.lastShippingReport;
  const restoredLegacy = deserializeWorld(legacy);
  assert.equal(bagCapacity(restoredLegacy.bots.get("bot_1")!), DEFAULT_BAG_CAPACITY);
  assert.deepEqual(restoredLegacy.farm.chest, []);
});

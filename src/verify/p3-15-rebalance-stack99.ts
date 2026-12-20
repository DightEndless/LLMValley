import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { HUB_BASE_SLOTS, HUB_STEP_SLOTS, hubManagedSlotCap } from "../core/automation.ts";
import {
  CHEST_CAPACITY,
  CHEST_TIER2_CAPACITY,
  CHEST_TIER3_CAPACITY,
  DEFAULT_BAG_CAPACITY,
  EXPANDED_BAG_CAPACITY,
  EXPANDED_CHEST_CAPACITY,
  MAX_BAG_CAPACITY,
  MAX_STACK_SIZE,
  addItemStack,
  bagCapacity,
  chestCapacity,
} from "../core/inventory.ts";
import { annexDeedPrice, ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { townPlaces } from "../data/town.ts";

const persona = {
  name: "库管员",
  background: "专精大宗堆叠、工具锻造与梯队扩张的大农场主管",
  traits: ["精算"],
  speechStyle: "干练",
  likes: ["金锭"],
  dislikes: ["零碎"],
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

test("全局 99 堆叠上限、自动拆格与背包 16→28→40 两级扩容", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  assert.equal(MAX_STACK_SIZE, 99);
  assert.equal(bagCapacity(bot), DEFAULT_BAG_CAPACITY);
  assert.equal(DEFAULT_BAG_CAPACITY, 16);

  // 单组 150 个木材拆分为 99 + 51 两格，再加 60 先填满 51->99(用48) 再新开一格 12
  assert.equal(addItemStack(bot.bag, itemStack(catalogItem("wood")!, 150), DEFAULT_BAG_CAPACITY), true);
  assert.equal(bot.bag.length, 2);
  assert.deepEqual(bot.bag.map((i) => i.count), [99, 51]);

  assert.equal(addItemStack(bot.bag, itemStack(catalogItem("wood")!, 60), DEFAULT_BAG_CAPACITY), true);
  assert.deepEqual(bot.bag.map((i) => i.count), [99, 99, 12]);

  // 超出背包上限时原子拒绝不改现有数据
  assert.equal(addItemStack(bot.bag, itemStack(catalogItem("stone")!, 14 * 99 + 1), DEFAULT_BAG_CAPACITY), false);
  assert.equal(bot.bag.length, 3);

  // 麦金百货先买 2000 G 28 格，再买 10000 G 40 格（未买 1 阶前禁止跳买 2 阶）
  const storeDoor = townPlaces().find((p) => p.id === "shop_general")!.door;
  bot.position = { map: "town", ...storeDoor };
  bot.wallet = 20000;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "终极探险背包" }).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "大号帆布背包" }).ok, true);
  assert.equal(bagCapacity(bot), EXPANDED_BAG_CAPACITY);
  assert.equal(bagCapacity(bot), 28);
  assert.equal(bot.wallet, 19000);

  bot.bag.push(itemStack(catalogItem("cowhide")!, 2), itemStack(catalogItem("wool_cloth")!, 2));
  assert.equal(executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "终极探险背包" }).ok, true);
  assert.equal(bagCapacity(bot), MAX_BAG_CAPACITY);
  assert.equal(bagCapacity(bot), 40);
  assert.equal(bot.wallet, 9000);
});

test("储物箱 36→72→108→144 三级扩容、工具 4 级（1k/5k/10k）、十万级地契与调度中枢 16 槽", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  assert.equal(chestCapacity(world), CHEST_CAPACITY);
  assert.equal(CHEST_CAPACITY, 36);

  const carpDoor = townPlaces().find((p) => p.id === "shop_carpenter")!.door;
  bot.position = { map: "town", ...carpDoor };
  bot.wallet = 30000;
  bot.bag = [
    itemStack(catalogItem("wood")!, 180),
    itemStack(catalogItem("copper_bar")!, 5),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 5),
    itemStack(catalogItem("pressurized_copper_bar")!, 5),
    itemStack(catalogItem("lumen_gold_bar")!, 5),
  ];

  // 不能跳级升储物箱
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "chest_upgrade_2" }).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "chest_upgrade" }).ok, true);
  assert.equal(chestCapacity(world), EXPANDED_CHEST_CAPACITY);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "chest_upgrade_2" }).ok, true);
  assert.equal(chestCapacity(world), CHEST_TIER2_CAPACITY);
  assert.equal(chestCapacity(world), 108);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "chest_upgrade_3" }).ok, true);
  assert.equal(chestCapacity(world), CHEST_TIER3_CAPACITY);
  assert.equal(chestCapacity(world), 144);

  // 工具升级 1 -> 4 级
  const smithDoor = townPlaces().find((p) => p.id === "shop_blacksmith")!.door;
  bot.position = { map: "town", ...smithDoor };
  bot.wallet = 20000;
  bot.bag = [
    itemStack(catalogItem("copper_bar")!, 5),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 5),
  ];
  assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "镐" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "镐" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "镐" }).ok, true);
  assert.equal(bot.tools?.pickaxe, 4);
  assert.equal(bot.wallet, 4000);

  // 北方新田十万级地契（无限扩期）& 调度中枢 16 槽起步
  assert.equal(annexDeedPrice(1), 100_000);
  assert.equal(annexDeedPrice(2), 300_000);
  assert.equal(annexDeedPrice(3), 500_000);
  assert.equal(annexDeedPrice(4), 700_000);
  const tp = ensureTownProjects(world);
  for (const id of ["rebuild_lighthouse", "rebuild_pier", "rebuild_clock_plaza", "rebuild_library"] as const) {
    tp.projects[id].completedDay = 1;
  }
  bot.wallet = 1_600_000;
  for (let i = 0; i < 4; i++) {
    assert.equal(executeTool(ctxOf(world), "visit", { place: "钟楼市政厅", action: "buy", item: "北方新田地契" }).ok, true);
  }
  assert.equal(tp.farmAnnexLevel, 4);
  assert.equal(world.farm.plots.filter((p) => p.map === "north_annex").length, 320);
  assert.equal(bot.wallet, 0);
  assert.equal(HUB_BASE_SLOTS, 16);
  assert.equal(HUB_STEP_SLOTS, 8);
  assert.equal(hubManagedSlotCap(1), 16);
  assert.equal(hubManagedSlotCap(2), 24);
});

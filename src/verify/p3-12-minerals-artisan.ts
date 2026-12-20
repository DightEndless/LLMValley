import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { ensureAutomation } from "../core/automation.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { mineFloorDef } from "../core/mine.ts";
import { LEVEL_THRESHOLDS, grantResearchXp } from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "匠作师",
  background: "专精矿石冶炼与三轨手工加工的农场工匠",
  traits: ["细致"],
  speechStyle: "沉稳",
  likes: ["红砖"],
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

test("矿井外围与 1–4 层产出黏土、9–12 层产出深海原矿，熔炉支持烧红砖与复合炼高压铜锭", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 1. 山区外围节点含黏土坑，1–4 层含 clay，9–12 层含 deep_sea_ore
  assert.ok(RESOURCE_NODES.some((n) => n.map === "mountain" && n.id === "clay_bank" && n.item.id === "clay"));
  for (const f of [1, 2, 3, 4]) {
    assert.ok(mineFloorDef(f)!.loot.some((l) => l.id === "clay"));
  }
  for (const f of [9, 10, 11, 12]) {
    assert.ok(mineFloorDef(f)!.loot.some((l) => l.id === "deep_sea_ore"));
  }

  // 2. 熔炉 5 黏土烧红砖；缺铜矿石时禁止冶炼高压铜锭，凑齐 5 深海原矿 + 5 铜矿石可炼高压铜锭
  world.farmUpgrades.push("workshop");
  world.farm.machines = [
    { id: "m_f1", kind: "furnace", location: "workshop" },
    { id: "m_f2", kind: "furnace", location: "workshop" },
  ];
  bot.bag = [
    itemStack(catalogItem("clay")!, 5),
    itemStack(catalogItem("deep_sea_ore")!, 5),
  ];

  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "黏土", target: "m_f1" }).ok, true);
  const lackCopper = executeTool(ctxOf(world), "craft", { action: "load", item: "深海原矿", target: "m_f2" });
  assert.equal(lackCopper.ok, false);
  assert.match(String(lackCopper.error), /铜矿石×5/);

  bot.bag.push(itemStack(catalogItem("copper_ore")!, 5));
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "深海原矿", target: "m_f2" }).ok, true);
  assert.equal(bot.bag.some((i) => i.id === "copper_ore"), false);

  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  assert.ok(bot.bag.some((i) => i.id === "red_brick" && i.count === 1));
  assert.ok(bot.bag.some((i) => i.id === "pressurized_copper_bar" && i.count === 1));

  // 3. T5/T6 预置原矿也可通过熔炉复合熔炼成黑曜合金与辉金锭
  bot.bag = [
    itemStack(catalogItem("obsidian_ore")!, 5),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("lumen_ore")!, 5),
    itemStack(catalogItem("gold_ore")!, 5),
  ];
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "黑曜石", target: "m_f1" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "辉石", target: "m_f2" }).ok, true);
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  assert.ok(bot.bag.some((i) => i.id === "obsidian_alloy" && i.count === 1));
  assert.ok(bot.bag.some((i) => i.id === "lumen_gold_bar" && i.count === 1));

  // 4. 自动化料仓亦支持复合熔炼高压铜锭
  ensureTownProjects(world).projects.rebuild_library.completedDay = 1;
  grantResearchXp(world, bot, "engineering", LEVEL_THRESHOLDS[2]);
  const auto = ensureAutomation(world);
  auto.siloBuilt = true;
  auto.siloTier = 1;
  auto.hubLevel = 1;
  bot.wallet = 1000;
  auto.inputBin.push(
    itemStack(catalogItem("deep_sea_ore")!, 5),
    itemStack(catalogItem("copper_ore")!, 5),
  );
  await advanceDay(world);
  assert.equal(world.farm.machines.find((m) => m.id === "m_f1")?.job?.output.id, "pressurized_copper_bar");
  assert.equal(auto.inputBin.length, 0);
});

test("三轨加工（晾晒架 1 天 / 压榨机 2 天 / 红铜慢熬釜 4-5 天）、动态单价、不混堆与存读档一致", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  world.farmUpgrades.push("workshop");

  // 制作红铜慢熬釜（红砖×20 + 铜锭×5 + 金锭×3 + 稳压阀芯×1）、压榨机（木×35+铁锭×5+齿轮组×1）以及晾晒架（木×35）
  bot.bag = [
    itemStack(catalogItem("red_brick")!, 20),
    itemStack(catalogItem("copper_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 3),
    itemStack(catalogItem("pressure_valve")!, 1),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gear_assembly")!, 1),
    itemStack(catalogItem("wood")!, 70),
  ];
  assert.equal(executeTool(ctxOf(world), "craft", { action: "make", item: "红铜慢熬釜", location: "workshop" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "make", item: "压榨机", location: "workshop" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "make", item: "晾晒架", location: "workshop" }).ok, true);

  // 准备：1) 草莓（72G）与甜瓜（238G）测试同 ID 不同 unitPrice 不混堆；2) 沙丁鱼（22G）晾晒高回血；3) 蓝鳍金枪鱼（185G）压榨鱼油；4) 鲜鱼子（120G）5 天鱼子酱
  const sardine = fishItem(FISH.find((f) => f.id === "fish_sardine")!);
  const tuna = fishItem(FISH.find((f) => f.id === "fish_bluefin_tuna")!);
  bot.bag = [
    { id: "melon", name: "甜瓜", kind: "crop", count: 1 },
    { id: "strawberry", name: "草莓", kind: "crop", count: 2 },
    sardine,
    tuna,
    itemStack(catalogItem("fish_roe")!, 1),
  ];

  // 第 1 轮投料：晾晒架吃沙丁鱼(1天)、压榨机吃金枪鱼(2天)、慢熬釜吃甜瓜(4天)
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "沙丁鱼", target: "晾晒架" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "蓝鳍金枪鱼", target: "压榨机" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "甜瓜", target: "红铜慢熬釜" }).ok, true);

  // 第 2 天（+1 天）：晾晒架熟，军粮 22*1.5+15 = 48 G，且回血 65；压榨机和慢熬釜未熟
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const driedFish = bot.bag.find((i) => i.id === "dried_fish")!;
  assert.equal(itemSellPrice(driedFish), 48);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "草莓", target: "晾晒架" }).ok, true);

  // 第 3 天（+1 天）：压榨机熟（185*2.2+30 = 437 G）；晾晒架出果干（72*1.5+15 = 123 G）；验证蔬菜汁 vs 油料白名单压榨油
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const fishOil = bot.bag.find((i) => i.id === "refined_fish_oil")!;
  assert.equal(fishOil.name, "鱼油");
  assert.equal(itemSellPrice(fishOil), 437);

  bot.bag.push(
    { id: "parsnip", name: "防风草", kind: "crop", count: 1 },
    { id: "sunflower", name: "向日葵", kind: "crop", count: 1 },
  );
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "防风草", target: "压榨机" }).ok, true);
  await advanceDay(world);
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  assert.equal(bot.bag.find((i) => i.id === "veggie_juice")?.name, "蔬菜汁");

  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "向日葵", target: "压榨机" }).ok, true);
  await advanceDay(world);
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const pressedOil = bot.bag.find((i) => i.id === "pressed_oil")!;
  assert.equal(pressedOil.name, "压榨油");
  assert.equal(itemSellPrice(pressedOil), 158); // 58*2.2+30，四舍五入

  // 此前第 1 天投入的甜瓜浓缩果浆已熟（155*3.5+80 ≈ 623 G）
  const melonSyrup = bot.bag.find((i) => i.id === "simmered_fruit_syrup")!;
  assert.equal(melonSyrup.name, "浓缩果浆");
  assert.equal(itemSellPrice(melonSyrup), 623);

  // 用草莓再进慢熬釜产出 255 G（50*3.5+80）蜜炼果浆，验证不同单价不会错误合并成一堆
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "草莓", target: "红铜慢熬釜" }).ok, true);
  for (let i = 0; i < 4; i++) await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const syrups = bot.bag.filter((i) => i.id === "simmered_fruit_syrup");
  assert.equal(syrups.length, 2);
  assert.deepEqual(syrups.map((s) => itemSellPrice(s)).sort((a, b) => a - b), [255, 623]);

  // 鲜鱼子进慢熬釜需 5 天产出 500 G 鱼子酱，且存读档后 unitPrice 完好保留
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "鲜鱼子", target: "红铜慢熬釜" }).ok, true);
  for (let i = 0; i < 4; i++) await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, false);
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const caviar = bot.bag.find((i) => i.id === "caviar")!;
  assert.equal(itemSellPrice(caviar), 500);

  const restored = deserializeWorld(serializeWorld(world));
  const restoredSyrups = restored.bots.get("bot_1")!.bag.filter((i) => i.id === "simmered_fruit_syrup");
  assert.equal(restoredSyrups.length, 2);
  assert.deepEqual(restoredSyrups.map((s) => itemSellPrice(s)).sort((a, b) => a - b), [255, 623]);
});

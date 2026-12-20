import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { healthToStar } from "../core/livestock.ts";
import { treeFruitStar } from "../core/orchard.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "庄园主",
  background: "打理四季果园与健康牧场的庄园主人",
  traits: ["细心"],
  speechStyle: "平和",
  likes: ["杏"],
  dislikes: ["浪费"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 20 }),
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

test("8 种果树：语花购苗、间距>=1格（无3×3死锁）、树肥缩期与跨季钟形产出及摘果进加工", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 3000;

  // 1. 语花购买杏树苗、合成高级树肥（世界树树脂×2 + 树根润露×2）
  assert.equal(executeTool(ctxOf(world), "visit", { place: "语花", action: "buy", item: "杏树苗", count: 2 }).ok, true);
  bot.bag.push(itemStack(catalogItem("world_tree_resin")!, 2), itemStack(catalogItem("root_dew")!, 2));
  assert.equal(executeTool(ctxOf(world), "craft", { action: "make", item: "高级树肥" }).ok, true);

  // 2. 指定坐标种植：禁止贴邻 1 格，允许间距 >=1 格（中心距 >=2 格）
  assert.equal(executeTool(ctxOf(world), "visit", { place: "果园", action: "plant", item: "杏树苗", x: 10, y: 20 }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "果园", action: "plant", item: "杏树苗", x: 11, y: 20 }).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "果园", action: "plant", item: "杏树苗", x: 12, y: 20 }).ok, true);

  // 3. 给第 1 棵杏树施高级树肥：14 天即成树，且保底 +2 星
  assert.equal(executeTool(ctxOf(world), "visit", { place: "果园", action: "fertilize", item: "高级树肥" }).ok, true);
  for (let i = 0; i < 14; i++) await advanceDay(world);
  const trees = world.farm.orchard!;
  assert.equal(trees[0]!.mature, true);
  assert.equal(trees[1]!.mature, false);
  assert.equal(treeFruitStar(trees[0]!), 2);

  // 第 15 天（仍在春季，杏树主产季）每日挂 1 颗杏，摘取可进红铜慢熬釜熬高价浓缩果浆
  await advanceDay(world);
  assert.equal(trees[0]!.readyFruit, 1);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "果园", action: "gather" }).ok, true);
  const apricot = bot.bag.find((i) => i.id === "apricot")!;
  assert.equal(apricot.quality, 2);

  // 切到夏季（相邻季）：每 3 天产 1 果；切到秋季（休眠季）：不产果
  world.season = "summer";
  world.day = 30;
  world.time = 29 * 1440 + DAY_START;
  for (let i = 0; i < 2; i++) await advanceDay(world);
  assert.equal(trees[0]!.readyFruit, 0);
  await advanceDay(world);
  assert.equal(trees[0]!.readyFruit, 1);

  world.season = "autumn";
  world.day = 60;
  world.time = 59 * 1440 + DAY_START;
  trees[0]!.readyFruit = 0;
  for (let i = 0; i < 4; i++) await advanceDay(world);
  assert.equal(trees[0]!.readyFruit, 0);
});

test("鸡舍/牛棚 3 级升级路径（2级解锁鹅羊+扩容）、健康值超频与冷鲜肉品台屠宰加工", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  world.farmUpgrades.push("coop", "barn", "workshop");
  bot.wallet = 100000;

  // 1. 1 级鸡舍/牛棚无法直接买小灰鹅/小绵羊，且不可跳级造 3 级豪华畜舍
  const gooseFail = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小灰鹅", count: 1 });
  const sheepFail = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小绵羊", count: 1 });
  assert.equal(gooseFail.ok, false);
  assert.equal(sheepFail.ok, false);
  assert.match(String(gooseFail.error), /2 级/);
  assert.match(String(sheepFail.error), /2 级/);

  bot.bag.push(
    itemStack(catalogItem("wood")!, 99 * 20),
    itemStack(catalogItem("red_brick")!, 99 * 3),
    itemStack(catalogItem("iron_bar")!, 20),
    itemStack(catalogItem("gold_bar")!, 10),
    itemStack(catalogItem("pressurized_copper_bar")!, 10),
  );
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "coop_3" }).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "barn_3" }).ok, false);

  // 升到 2 级大型鸡舍/大型牛棚：容量 4 -> 8，成功买到小灰鹅与小绵羊
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "coop_2" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "barn_2" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小灰鹅", count: 1 }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "小绵羊", count: 1 }).ok, true);
  assert.ok(world.farm.animals);
  const goose = world.farm.animals.find((a) => a.kind === "goose")!;
  const sheep = world.farm.animals.find((a) => a.kind === "sheep")!;
  assert.equal(goose.health, 100);
  assert.equal((goose as unknown as { happiness?: unknown }).happiness, undefined);

  // 2 级漏喂仅掉 6 点健康（1 级掉 12），抚摸（join）恢复/加健康 +3，随后再升 3 级豪华鸡舍/牛棚扩容到 12 位
  await advanceDay(world);
  assert.equal(goose.health, 94);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "join" }).ok, true);
  assert.equal(goose.health, 97);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "coop_3" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "barn_3" }).ok, true);
  const coopLook = executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "browse" });
  assert.equal(coopLook.等级, 3);
  assert.equal(coopLook.容量, "1/12");

  // 2. 幼年期喂 2 星牧草（健康值每次 +2*6*2 = +24，加上 3 级豪华自动毛刷 +2，两天直接达到 >=136 的 5 星满级超频线！）
  bot.bag.push({ ...catalogItem("hay")!, count: 14, quality: 2 });
  for (let i = 0; i < 5; i++) {
    assert.equal(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "contribute" }).ok, true);
    assert.equal(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "contribute" }).ok, true);
    await advanceDay(world);
  }
  assert.ok((goose.health ?? 0) >= 136);
  assert.equal(healthToStar(goose.health ?? 0), 5);
  assert.equal(goose.readyProduce?.id, "goose_egg");
  assert.equal(goose.readyProduce?.quality, 5);

  // 收取鹅蛋并再喂一天，次日灰鹅交替产出 5 星鹅绒
  assert.equal(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "gather" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "contribute" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "contribute" }).ok, true);
  await advanceDay(world);
  assert.equal(goose.readyProduce?.id, "goose_down");
  assert.equal(goose.readyProduce?.quality, 5);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "鸡舍", action: "gather" }).ok, true);

  // 未成年（绵羊需 7 天，现 6 天）不能屠宰
  bot.bag.push(
    itemStack(catalogItem("stone")!, 20),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("copper_bar")!, 3),
  );
  assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "build", item: "冷鲜肉品台" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "冷鲜肉品台", action: "slaughter", item: "绵羊" }).ok, false);

  // 成年灰鹅在冷鲜肉品台屠宰：得到 5 星鲜鹅肉×7 + 5 星鹅脂×1，动物从畜舍移除
  const butcherRes = executeTool(ctxOf(world), "visit", { place: "冷鲜肉品台", action: "slaughter", item: "灰鹅" });
  assert.equal(butcherRes.ok, true, String(butcherRes.error));
  assert.equal(world.farm.animals.some((a) => a.id === goose.id), false);
  const gooseMeat = bot.bag.find((i) => i.id === "fresh_goose" && i.count === 7)!;
  const gooseFat = bot.bag.find((i) => i.id === "goose_fat" && i.count === 1)!;
  assert.equal(gooseMeat.quality, 5);
  assert.equal(itemSellPrice(gooseMeat), 240);

  // 3. 鲜鹅肉入晾晒架 1 天成 5 星肉干（120*1.5+15 = 195 基础，5 星 ×2 = 390 G）；鹅脂入红铜慢熬釜 4 天成 5 星高汤冻
  world.farm.machines = [
    { id: "m_rack", kind: "drying_rack", location: "workshop" },
    { id: "m_kettle", kind: "simmering_kettle", location: "workshop" },
  ];
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "鲜鹅肉", target: "m_rack" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "鹅脂", target: "m_kettle" }).ok, true);

  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const jerky = bot.bag.find((i) => i.id === "jerky")!;
  assert.equal(jerky.quality, 5);
  assert.equal(itemSellPrice(jerky), 390);
  assert.equal(bot.bag.find(i => i.id === "fresh_goose")?.count, 6);

  for (let i = 0; i < 3; i++) await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const jelly = bot.bag.find((i) => i.id === "simmered_stock_jelly")!;
  assert.equal(jelly.quality, 5);
  assert.equal(itemSellPrice(jelly), 650);

  // 再养满 7 天绵羊：产 5 星羊毛，制作织布机加工羊毛 -> 毛呢布、鹅绒 -> 羽绒布
  assert.equal(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "contribute" }).ok, true);
  await advanceDay(world);
  assert.equal(sheep.readyProduce?.id, "wool");
  assert.equal(sheep.readyProduce?.quality, 5);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "gather" }).ok, true);

  bot.bag.push(
    itemStack(catalogItem("wood")!, 60),
    itemStack(catalogItem("iron_bar")!, 6),
    itemStack(catalogItem("gear_assembly")!, 2),
  );
  assert.equal(executeTool(ctxOf(world), "craft", { action: "make", item: "织布机", location: "workshop" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "make", item: "织布机", location: "workshop" }).ok, true);
  const looms = world.farm.machines.filter((m) => m.kind === "loom");
  assert.equal(looms.length, 2);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "羊毛", target: looms[0]!.id }).ok, true);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "鹅绒", target: looms[1]!.id }).ok, true);
  await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const woolCloth = bot.bag.find((i) => i.id === "wool_cloth")!;
  const downCloth = bot.bag.find((i) => i.id === "down_cloth")!;
  assert.equal(woolCloth.quality, 5);
  assert.equal(downCloth.quality, 5);
  assert.equal(itemSellPrice(woolCloth), 560); // 280 * (1 + 0.2*5) = 560
  assert.equal(itemSellPrice(downCloth), 620); // 310 * (1 + 0.2*5) = 620

  // 3 级豪华牛棚改喂 0 星牧草也不会掉超频健康值
  world.farm.hay = 10;
  bot.bag = bot.bag.filter((i) => i.id !== "hay");
  const hpBeforeZeroHay = sheep.health!;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "牛棚", action: "contribute" }).ok, true);
  await advanceDay(world);
  assert.ok(sheep.health! >= hpBeforeZeroHay);

  // 存读档完整保留果园、畜舍升级与肉品台状态
  const restored = deserializeWorld(serializeWorld(world));
  assert.equal(restored.farmUpgrades?.includes("butcher_table"), true);
  assert.equal(restored.farmUpgrades?.includes("coop_3"), true);
  assert.equal(restored.farmUpgrades?.includes("barn_3"), true);
});

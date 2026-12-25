import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { gridPosition } from "../core/navigation.ts";
import { npcPose } from "../core/npcs.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { FISH, fishItem, fishPool, landingChance, rollFishing, type FishingSetup } from "../data/fish.ts";
import { cropByName, crops, matchesItemName } from "../data/game-data.ts";
import { makeWorld } from "../data/init-world.ts";
import { resourceItem, shopMenu, type ItemShop } from "../data/items.ts";
import { loadNpcRoster } from "../data/npcs.ts";
import { findLandmark } from "../data/town-life.ts";
import { townPlaces } from "../data/town.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import type { Action, Item, Season, WeatherType } from "../types.ts";

const persona = { name: "试吃钓手", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 120 });
function fresh() {
  const world = new GameWorld(makeWorld({ botPersona: persona }), { agent: idle });
  world.queue = [];
  return world;
}
const ctx = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });
const door = (id: string) => gridPosition({ map: "town", ...townPlaces().find((place) => place.id === id)!.door });
const visit = (world: GameWorld, place: string, action?: string, item?: string) =>
  executeTool(ctx(world), "visit", { place, action, item });

async function finish(world: GameWorld, action: Action) {
  world.schedule({ at: action.until, type: "action_done", bot: "bot_1", action });
  assert.ok(await world.step());
}

const menus = {
  shop_general: [
    ["bread", 20, 38, 10], ["salt_croissant", 28, 42, 15], ["garlic_baguette", 32, 46, 16],
    ["berry_scone", 36, 36, 25], ["veggie_pie", 42, 58, 22], ["pumpkin_pie", 55, 50, 32],
    ["strawberry_tart", 60, 40, 40], ["bait_worm", 8], ["bait_sea_lure", 18],
  ],
  shop_tavern: [
    ["malt_drink", 26, 18, 20], ["herb_tea", 30, 8, 28], ["grilled_silverside", 38, 55, 20],
    ["garlic_potato", 40, 60, 18], ["seafood_chowder", 58, 70, 30], ["roast_sea_bream", 72, 80, 40],
  ],
  shop_flower: [["flower_bouquet", 40], ["dried_flowers", 55], ["chamomile_tea", 34, 10, 25]],
} satisfies Record<ItemShop, ReadonlyArray<readonly [string, number, number?, number?]>>;

test("三家商店的商品、价格、恢复量和实际转售价；酒馆默认服务不变", () => {
  const world = fresh();
  const { bot } = ctx(world);
  for (const shop of Object.keys(menus) as ItemShop[]) {
    const place = shop === "shop_tavern" ? "红砖酒馆" : shop;
    bot.position = door(shop);
    const browse = visit(world, place, "browse");
    assert.ok(browse.ok);
    const products = browse.商品 as { id?: string; 价格: string }[];
    assert.deepEqual(products.filter((entry) => entry.id).map((entry) => entry.id), menus[shop].map(([id]) => id));
    for (const [id, cost, hunger, energy = 0] of menus[shop]) {
      const product = shopMenu(shop).find((product) => product.id === id)!;
      assert.equal(products.find((entry) => entry.id === id)?.价格, `${cost} G`);
      bot.wallet = cost * 2;
      bot.hunger = bot.energy = 10;
      const result = executeTool(ctx(world), "visit", { place, action: "buy", item: product.name, count: 2 });
      assert.ok(result.ok, `${id}: ${result.error}`);
      assert.equal(bot.wallet, 0);
      assert.equal(bot.bag[0]?.count, 2);
      const eat = () => executeTool(ctx(world), "eat", { item: id });
      assert.equal(eat().ok, hunger !== undefined, id);
      assert.equal(bot.hunger, 10 + (hunger ?? 0), id);
      assert.equal(bot.energy, 10 + energy, id);
      assert.ok(executeTool(ctx(world), "shop", { action: "sell", item: id, count: hunger === undefined ? 2 : 1 }).ok);
      assert.equal(bot.wallet, product.sellPrice * (hunger === undefined ? 2 : 1));
      assert.ok(product.sellPrice <= cost);
      if (product.kind === "food" || product.kind === "bait") assert.ok(product.sellPrice * 2 <= cost);
      assert.deepEqual(bot.bag, []);
    }
  }
  bot.position = door("shop_tavern");
  bot.wallet = 30;
  bot.hunger = 20;
  assert.ok(visit(world, "红砖酒馆").喝了一杯);
  assert.deepEqual([bot.wallet, bot.hunger], [0, 35]);
  bot.wallet = 72;
  bot.hunger = bot.energy = 99;
  assert.ok(visit(world, "红砖酒馆", "buy", "roast_sea_bream").ok);
  assert.ok(executeTool(ctx(world), "eat", { item: "roast_sea_bream" }).ok);
  assert.deepEqual([bot.hunger, bot.energy], [100, 100]);
});

test("全部种子不能原样转售套利，麦金专营当季农作物种子、语花全年出售四季花种", () => {
  const world = fresh();
  const { bot } = ctx(world);
  for (const crop of crops()) {
    if (crop.category === "flower") {
      bot.position = door("shop_general");
      bot.wallet = crop.seedBuyPrice;
      assert.equal(visit(world, "shop_general", "buy", crop.seedName).ok, false, crop.name);
      bot.position = door("shop_flower");
      assert.ok(visit(world, "shop_flower", "buy", crop.seedName).ok, crop.name);
      assert.equal(bot.wallet, 0);
      assert.ok(executeTool(ctx(world), "shop", { action: "sell", item: crop.seedName }).ok);
      assert.ok(bot.wallet <= crop.seedBuyPrice, crop.name);
      assert.deepEqual(bot.bag, []);
    } else {
      world.season = crop.seasons[0]!;
      bot.position = door("shop_general");
      bot.wallet = crop.seedBuyPrice;
      assert.ok(visit(world, "shop_general", "buy", crop.seedName).ok, crop.name);
      assert.equal(bot.wallet, 0);
      assert.ok(visit(world, "shop_general", "sell", crop.seedName).ok);
      assert.ok(bot.wallet <= crop.seedBuyPrice, crop.name);
      assert.deepEqual(bot.bag, []);
    }
  }
});

function stockedMaterial(id: "wood" | "stone", count: number) {
  return resourceItem(id, count).item;
}

test("三项工程先核对金币与两种材料；buy 和 build 都必须付清", () => {
  for (const [id, gold, wood, stone] of [
    ["water_cistern", 350, 4, 8], ["house_upgrade", 500, 12, 6], ["cottage", 700, 20, 10],
  ] as const) {
    const world = fresh();
    const { bot } = ctx(world);
    bot.position = door("shop_carpenter");
    for (const [money, logs, rocks, error] of [
      [gold, 0, 0, /缺少.*木材|缺少.*石头/], [gold, wood - 1, stone, /木材×1/],
      [gold, wood, stone - 1, /石头×1/], [gold - 1, wood, stone, /钱不够/],
    ] as const) {
      bot.wallet = money;
      bot.bag = [stockedMaterial("wood", logs), stockedMaterial("stone", rocks)].filter((item) => item.count > 0);
      const before = structuredClone([bot.wallet, bot.bag, bot.position, bot.energy, bot.housing, world.farmUpgrades]);
      const failed = visit(world, "shop_carpenter", "buy", id);
      assert.equal(failed.ok, false);
      assert.match(String(failed.error), error);
      if (money >= gold) assert.match(String(failed.hint), /forest.*木材.*mountain.*石头/);
      assert.deepEqual([bot.wallet, bot.bag, bot.position, bot.energy, bot.housing, world.farmUpgrades], before);
    }
    bot.wallet = gold + 7;
    bot.bag = [stockedMaterial("wood", wood + 1), stockedMaterial("stone", stone + 2)];
    const result = visit(world, "shop_carpenter", id === "cottage" ? "buy" : "build", id);
    assert.ok(result.ok, String(result.error));
    assert.equal(bot.wallet, 7);
    assert.deepEqual(bot.bag, [stockedMaterial("wood", 1), stockedMaterial("stone", 2)]);
    assert.ok(id === "cottage" ? bot.housing?.kind === "cottage" : world.farmUpgrades.includes(id));
  }
});

async function gather(world: GameWorld, node: (typeof RESOURCE_NODES)[number]) {
  const turn = ctx(world);
  turn.bot.position = gridPosition(node);
  const result = executeTool(turn, node.action, { node: node.id });
  assert.ok(result.ok, String(result.error));
  await finish(world, turn.plan.actions.at(-1)!);
}

test("冬季能采木材和挖石头；矿石及副产物须全部装下；野菇和浆果可吃", async () => {
  for (const [id, item, count, hunger] of [
    ["fallen_timber", "wood", 15], ["stone_quarry", "stone", 14],
    ["mossy_grove", "wild_mushroom", 2, 12], ["berry_thicket", "wild_berry", 3, 12],
  ] as const) {
    const world = fresh();
    world.season = "winter";
    const { bot } = ctx(world);
    await gather(world, RESOURCE_NODES.find((node) => node.id === id)!);
    assert.deepEqual(bot.bag, [resourceItem(item, count).item]);
    if (hunger !== undefined) {
      bot.hunger = 30;
      assert.ok(executeTool(ctx(world), "eat", { item }).ok);
      assert.equal(bot.hunger, 30 + hunger);
    }
  }
  for (const id of ["copper_ledge", "iron_ridge", "quartz_outcrop"]) {
    const node = RESOURCE_NODES.find((node) => node.id === id)!;
    for (const slots of [0, 15]) {
      const world = fresh();
      const { bot } = ctx(world);
      bot.bag = Array.from({ length: slots }, (_, i) => ({ id: `tool_${i}`, name: "工具", count: 1, kind: "tool" }));
      if (slots === 15) {
        const turn = ctx(world);
        const before = structuredClone({ bag: bot.bag, energy: bot.energy, position: bot.position });
        assert.equal(executeTool(turn, node.action, { node: node.id }).ok, false);
        assert.deepEqual({ bag: bot.bag, energy: bot.energy, position: bot.position }, before);
        assert.equal(turn.plan.actions.length, 0);
        assert.equal(world.usedResourceNodes.has(node.id), false);
        bot.bag.pop();
      }
      await gather(world, node);
      assert.deepEqual(bot.bag.slice(slots === 0 ? 0 : slots - 1), [node.item, stockedMaterial("stone", 3)]);
    }
  }
});

function mockRolls(t: TestContext, draws: number[]) {
  draws.push(0.99); // 收竿后独立判定见闻
  return t.mock.method(Math, "random", () => {
    assert.ok(draws.length, "钓鱼多取了一次随机数");
    return draws.shift()!;
  });
}

async function obtainableGift(name: string, t: TestContext): Promise<Item> {
  const world = fresh();
  const { bot } = ctx(world);
  const crop = cropByName(name);
  const node = RESOURCE_NODES.find((entry) => matchesItemName(entry.item, name));
  const fish = FISH.find((entry) => entry.name === name);
  if (crop) {
    world.season = crop.seasons[0]!;
    assert.ok(executeTool(ctx(world), "shop", { action: "buy", item: crop.seedName }).ok, name);
    const plot = { id: "nf_0", area: "north_field" as const, x: 20, y: 12, tilled: true, wateredToday: false };
    world.farm.plots = [plot];
    bot.position = { map: "farm", x: plot.x, y: plot.y };
    assert.ok(executeTool(ctx(world), "plant", { area: plot.area, seed: crop.seedName, count: 1 }).ok, name);
    const planted = world.farm.plots.find((entry) => entry.crop?.id === crop.id)!;
    Object.assign(planted.crop!, { stage: 4, daysWatered: crop.growDays });
    assert.ok(executeTool(ctx(world), "harvest", { area: plot.area, count: 1 }).ok, name);
  } else if (node) {
    await gather(world, node);
  } else if (fish) {
    const spot = FISHING_SPOTS.find((entry) => entry.map === fish.water)!;
    bot.position = gridPosition(spot);
    const setup = { depth: fish.depth, technique: fish.preferredTechnique, rodLevel: 1 };
    const pool = fishPool(fish.water, world.season, world.weather.type, world.time + 60, setup);
    assert.ok(pool.includes(fish), name);
    const turn = ctx(world);
    assert.ok(executeTool(turn, "fish", { ...setup, spot: spot.id }).ok);
    const rng = mockRolls(t, [(pool.indexOf(fish) + 0.5) / pool.length, 0, 0, 0]);
    try { await finish(world, turn.plan.actions.at(-1)!); } finally { rng.mock.restore(); }
  } else {
    bot.position = door("shop_general");
    assert.ok(visit(world, "shop_general", "buy", name).ok, name);
  }
  const item = bot.bag.find((entry) => matchesItemName(entry, name));
  assert.ok(item, `无法取得礼物：${name}`);
  return { ...item, count: 1 };
}

test("18 位 NPC 的每个喜爱、喜欢、讨厌项均能取得并正确计分", async (t) => {
  const roster = loadNpcRoster();
  assert.equal(roster.length, 18);
  const gifts = new Map<string, Item>();
  for (const { id, giftTastes } of roster) {
    for (const taste of ["loved", "liked", "disliked"] as const) {
      for (const name of giftTastes[taste]) {
        if (!gifts.has(name)) gifts.set(name, await obtainableGift(name, t));
        const world = fresh();
        const turn = ctx(world);
        const npc = world.npcs.get(id)!;
        npc.friendship[turn.bot.id] = 50;
        turn.bot.position = gridPosition(npcPose(npc, world.time));
        turn.bot.bag = [{ ...gifts.get(name)! }];
        const result = executeTool(turn, "give", { to: id, item: name });
        assert.ok(result.ok, `${id} / ${name}: ${result.error}`);
        assert.equal(result.taste, taste, `${id} / ${name}`);
        assert.equal(result.delta, { loved: 15, liked: 8, disliked: -5 }[taste] * (result.birthday ? 3 : 1));
        assert.deepEqual(turn.bot.bag, []);
      }
    }
  }
  assert.ok(matchesItemName({ id: "wild_fern", name: "嫩蕨", kind: "forage", count: 1 }, "蕨菜"));
  assert.ok(matchesItemName(resourceItem("wild_fern", 1).item, "嫩蕨"));
});

test("16 种鱼：浅水不会钩到高阶鱼；通用饵解锁黄颡鱼，拟饵和通用饵增加咬钩", (t) => {
  assert.equal(FISH.length, 16);
  for (const water of ["beach", "lake"] as const) for (const season of ["spring", "summer", "autumn", "winter"] as const) {
    const setup = { depth: "shallow", technique: "steady", rodLevel: 1, bait: "bait_sea_lure" } as const;
    const pool = fishPool(water, season, "rain", 18 * 60, setup);
    assert.ok(pool.every((fish) => fish.minRodLevel === 1 && fish.tier === "common"));
    for (const [index, fish] of pool.entries()) {
      const rng = mockRolls(t, [(index + 0.5) / pool.length, 0, 0, 0]);
      try {
        const result = rollFishing(water, season, "rain", 18 * 60, setup);
        assert.ok(result.kind === "caught");
        assert.deepEqual(result.item, fishItem(fish));
      } finally { rng.mock.restore(); }
    }
  }
  const deep = { depth: "deep", technique: "steady", rodLevel: 1 } as const;
  assert.ok(!fishPool("lake", "spring", "rain", 14 * 60, deep).some((fish) => fish.id === "fish_catfish"));
  assert.ok(fishPool("lake", "spring", "rain", 14 * 60, { ...deep, bait: "bait_worm" }).some((fish) => fish.id === "fish_catfish"));
  assert.ok(!fishPool("beach", "winter", "sunny", 12 * 60, { ...deep, rodLevel: 3, bait: "bait_worm" })
    .some((fish) => fish.tier === "rare"));
  for (const [bait, biteRoll, expected] of [
    [undefined, 0.81, "no_bite"], ["bait_worm", 0.87, "caught"], ["bait_worm", 0.89, "no_bite"],
    ["bait_sea_lure", 0.93, "caught"], ["bait_sea_lure", 0.95, "no_bite"],
  ] as const) {
    const rng = mockRolls(t, expected === "caught" ? [0, biteRoll, 0, 0] : [0, biteRoll]);
    try {
      assert.equal(rollFishing("beach", "winter", "sunny", 12 * 60, { ...deep, depth: "shallow", bait }).kind, expected);
    } finally { rng.mock.restore(); }
  }
});

test("深水配装实钓五种稀有鱼，扣饵一次，选错手法或钓竿过低会脱钩并留下提示", async (t) => {
  const attempt = async (id: string, season: Season, weather: WeatherType, hour: number,
    overrides: Partial<FishingSetup> = {}, reload = false) => {
    const fish = FISH.find((entry) => entry.id === id)!;
    const setup: FishingSetup = { depth: "deep", technique: fish.preferredTechnique, bait: fish.preferredBait,
      rodLevel: fish.minRodLevel, ...overrides };
    let world = fresh();
    world.season = season;
    world.day = { spring: 1, summer: 29, autumn: 57, winter: 85 }[season];
    world.weather = { type: weather, temp: 15 };
    world.time = (world.day - 1) * 1440 + (hour - 1) * 60;
    const { bot, plan } = ctx(world);
    const spot = FISHING_SPOTS.find((entry) => entry.map === fish.water)!;
    const pool = fishPool(fish.water, season, weather, world.time + 60, { ...setup, rodLevel: fish.minRodLevel });
    assert.ok(pool.includes(fish), id);
    bot.position = gridPosition(spot);
    bot.tools!.fishingRod = setup.rodLevel;
    const baitName = { bait_worm: "通用鱼饵", bait_sea_lure: "海钓拟饵", wild_berry: "野浆果" }[setup.bait!];
    bot.bag = [{ name: baitName, id: setup.bait!, kind: setup.bait === "wild_berry" ? "forage" : "bait", count: 2 }];
    assert.equal(executeTool({ world, bot, plan }, "fish", { ...setup, bait: "不存在的鱼饵" }).ok, false);
    assert.deepEqual([bot.energy, bot.bag[0]?.count, plan.actions.length], [100, 2, 0]);
    assert.ok(executeTool({ world, bot, plan }, "fish", { ...setup, bait: baitName, spot: spot.id }).ok);
    assert.deepEqual([bot.energy, bot.bag[0]?.count, bot.bag.length], [87.4, 1, 1]);
    assert.equal(bot.hunger, 77.48);
    const action = plan.actions.at(-1)!;
    world.schedule({ at: action.until, type: "action_done", bot: bot.id, action });
    if (reload) world = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
    const draws = [(pool.indexOf(fish) + 0.5) / pool.length, 0.25,
      ...(setup.rodLevel < fish.minRodLevel ? [] : [0.65, ...(setup.technique === fish.preferredTechnique ? [0] : [])])];
    const rng = mockRolls(t, draws);
    try { assert.ok(await world.step()); } finally { rng.mock.restore(); }
    assert.equal(draws.length, 0, id);
    const resolved = ctx(world).bot;
    assert.equal(resolved.bag[0]?.count, 1);
    return { fish, bot: resolved };
  };
  for (const [id, season, weather, hour] of [
    ["fish_conger", "spring", "cloudy", 16], ["fish_bluefin_tuna", "winter", "sunny", 12],
    ["fish_storm_seabass", "autumn", "rain", 14], ["fish_red_trout", "spring", "sunny", 10],
    ["fish_moon_koi", "summer", "sunny", 18],
  ] as const) {
    const { fish, bot } = await attempt(id, season, weather, hour, {}, id === "fish_moon_koi");
    assert.deepEqual(bot.bag[1], fishItem(fish));
    assert.ok(fish.price >= 125);
  }
  const { fish, bot } = await attempt("fish_bluefin_tuna", "winter", "sunny", 12, { technique: "quick" });
  assert.ok(landingChance(fish, { depth: "deep", technique: "steady", rodLevel: 2, bait: "bait_sea_lure" }) >
    landingChance(fish, { depth: "deep", technique: "quick", rodLevel: 2, bait: "bait_sea_lure" }));
  assert.equal(bot.bag.length, 1);
  assert.ok(bot.todayLog);
  assert.match(bot.todayLog.at(-1)!, /蓝鳍金枪鱼挣脱.*稳收/);
  const underleveled = await attempt("fish_bluefin_tuna", "winter", "sunny", 12, { rodLevel: 1 });
  assert.equal(underleveled.bot.bag.length, 1);
  assert.ok(underleveled.bot.todayLog);
  assert.match(underleveled.bot.todayLog.at(-1)!, /蓝鳍金枪鱼挣脱.*2 级.*钓竿/);
});

test("图书馆展示《海湾垂钓志》，读完后手法和鱼情进入模型上下文", async () => {
  const world = fresh();
  const turn = ctx(world);
  turn.bot.position = findLandmark("library")!.position;
  const read = executeTool(turn, "visit", { place: "图书馆", action: "read", item: "海湾垂钓志" });
  assert.ok(read.ok);
  assert.match(JSON.stringify(read.books), /海湾农事手记.*海湾垂钓志/);
  assert.equal(turn.bot.knowledge.has("book:bay-fishing-guide"), false);
  await finish(world, turn.plan.actions.at(-1)!);
  assert.ok(turn.bot.knowledge.has("book:bay-fishing-guide"));
  assert.match(buildContext(turn.bot, world), /海湾垂钓志.*深水.*海钓拟饵.*深水红鳟.*月光锦鲤.*野浆果/);
});

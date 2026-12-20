import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { gridPosition, route } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { DEFAULT_TOOL_LEVELS } from "../core/tool-levels.ts";
import { rollDailyWeather } from "../core/weather.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { INTERIORS, interiorGuest } from "../data/interiors.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { resolveNpcPlace, loadNpcRoster } from "../data/npcs.ts";
import { COTTAGES, homePosition } from "../data/town-life.ts";
import { buildTownBlueprint, townPlaces, TOWN_ENTRANCE } from "../data/town.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { DAY_START, MINUTES_PER_DAY, type Season } from "../types.ts";

const persona = { name: "海湾农夫", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 120 });
const fresh = (opts: Partial<WorldOptions> = {}) => new GameWorld(makeWorld({ botPersona: persona }), { agent: idle, ...opts });
const ctxFor = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });
const door = (id: string) => gridPosition({ map: "town", ...townPlaces().find((place) => place.id === id)!.door });
const plant = () => ({ id: "parsnip", plantedAt: DAY_START, daysWatered: 0, stage: 0 });
const copper = RESOURCE_NODES.find((node) => node.id === "copper_ledge")!;
const iron = RESOURCE_NODES.find((node) => node.id === "iron_ridge")!;

test("海湾镇九栋建筑定名，旧面包房入口归麦金百货，18 位 NPC 的驻点都可达", () => {
  const bp = buildTownBlueprint();
  const names = Object.fromEntries(bp.buildings.filter((b) => b.name).map((b) => [b.id, b.name]));
  assert.deepEqual(names, {
    town_hall: "钟楼市政厅", library: "图书馆", shop_general: "麦金百货", shop_tavern: "红砖酒馆",
    shop_flower: "语花", shop_clinic: "温蒂诊所", watermill: "瓦特工坊", shop_blacksmith: "白石铁艺",
    shop_carpenter: "木木木匠铺",
  });
  assert.equal(bp.buildings.some((b) => b.id === "shop_bakery"), false);
  for (const [id, type, x, y, w, h, facing, roof] of [
    ["shop_general", "market", 6, 15, 8, 6, "south", "blue"],
    ["shop_flower", "greenhouse", 7, 40, 8, 6, "south", "green"],
    ["shop_clinic", "clinic", 53, 16, 6, 6, "west", "blue"],
  ] as const) {
    const b = bp.buildings.find((entry) => entry.id === id)!;
    assert.deepEqual([b.type, b.x, b.y, b.w, b.h, b.facing, b.roof], [type, x, y, w, h, facing, roof]);
  }
  const world = fresh();
  const ctx = ctxFor(world);
  ctx.bot.position = door("shop_general");
  for (const [place, item] of [["麦金百货", "防风草种子"], ["shop_bakery", "Bread"], ["面包房", "面包"]]) {
    assert.equal(executeTool(ctx, "visit", { place, item, action: "buy" }).在, names.shop_general);
    assert.equal(ctx.plan.actions.at(-1)?.target, "shop_general");
  }
  assert.deepEqual(ctx.bot.bag.map(({ name, count }) => [name, count]), [["防风草种子", 1], ["面包", 2]]);
  const npcs = loadNpcRoster();
  assert.equal(npcs.length, 18);
  for (const npc of npcs) {
    for (const place of [npc.home, npc.workplace, ...npc.schedule.default, ...npc.schedule.rain ?? []]) {
      if (place) assert.ok(route({ map: "town", ...TOWN_ENTRANCE }, resolveNpcPlace(place, npc.id)), `${npc.id}/${place.place}`);
    }
  }
  assert.equal(npcs.find((npc) => npc.id === "npc_04")!.home.place, "shop_flower");
  assert.equal(npcs.find((npc) => npc.id === "npc_18")!.workplace?.place, "shop_clinic");
  assert.ok(executeTool(ctx, "go", { place: "工程工坊" }).ok);
  assert.equal(ctx.plan.actions.at(-1)?.target, "watermill");
});

test("季节天气可复现，按概率阈值出晴、云、雨或雪，温度端点可取", () => {
  for (const [season, sunny, dry, lo, hi, wet] of [
    ["spring", 0.50, 0.70, 13, 19, "rain"],
    ["summer", 0.60, 0.75, 24, 31, "rain"],
    ["autumn", 0.45, 0.70, 10, 17, "rain"],
    ["winter", 0.40, 0.65, -2, 5, "snow"],
  ] as const) {
    for (const [roll, type, tempRoll, temp] of [
      [sunny - 0.001, "sunny", 0, lo], [sunny, "cloudy", 0.999, hi],
      [dry - 0.001, "cloudy", 0, lo], [dry, wet, 0.999, hi],
    ] as const) {
      const draws = [roll, tempRoll];
      assert.deepEqual(rollDailyWeather(season, 4, () => draws.shift()!), { type, temp });
    }
    // 开局前 3 天保护：第 1 天固定晴天，第 2–3 天不出雨/雪
    assert.equal(rollDailyWeather(season, 1, () => 0.99).type, "sunny");
    assert.ok(rollDailyWeather(season, 2, () => 0.99).type !== wet);
    assert.ok(rollDailyWeather(season, 3, () => 0.99).type !== wet);
    const rollDays = () => Array.from({ length: 28 }, (_, i) => rollDailyWeather(season, i + 1));
    const rolls = rollDays();
    assert.deepEqual(rolls, rollDays());
    assert.deepEqual(new Set(rolls.map((weather) => weather.type)), new Set(["sunny", "cloudy", wet]));
    assert.ok(rolls.every(({ temp }) => Number.isInteger(temp) && temp >= lo && temp <= hi));
  }
});

test("06:00 先结算昨天浇水，再按今日雨天浇田、冻结天气及切换 NPC 日程", async () => {
  const calls: Array<[Season, number]> = [];
  const world = fresh({
    maxDay: 3,
    weatherRoller: (season, day) => {
      calls.push([season, day]);
      return day === 2 ? { type: "rain", temp: 14 } : { type: "sunny", temp: 19 };
    },
  });
  const { bot } = ctxFor(world);
  world.farm.plots = [
    { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: false },
    { id: "nf_1", area: "north_field", x: 21, y: 12, tilled: true, wateredToday: false },
    { id: "nf_2", area: "north_field", x: 22, y: 12, tilled: true, wateredToday: false },
  ];
  const [wet, dry, empty] = world.farm.plots;
  wet!.crop = plant();
  wet!.wateredToday = true;
  dry!.crop = plant();
  empty!.wateredToday = true;
  while (world.day < 2) assert.ok(await world.step());
  assert.equal(world.time, MINUTES_PER_DAY + DAY_START);
  assert.deepEqual(world.weather, { type: "rain", temp: 14 });
  assert.match(bot.dayFrozenPrefix!.text, /第 2 天 · 雨 · 14°/);
  assert.deepEqual([wet!.wateredToday, dry!.wateredToday, empty!.wateredToday], [true, true, true]);
  assert.deepEqual([wet!.crop.daysWatered, dry!.crop.daysWatered], [1, 0]);
  assert.ok(world.logs.some((entry) => entry.text === "下雨了，农田自动浇透了水"));
  assert.ok(world.logs.some((entry) => entry.text === "今日天气：雨，14°C"));
  const claire = world.npcs.get("npc_04")!;
  const slots = world.queue.filter((ev) => ev.type === "npc_schedule" && ev.npc === claire.id)
    .map((ev) => ev.type === "npc_schedule" && ev.slot);
  assert.deepEqual(slots, claire.schedule.rain);
  while (world.queue[0]?.at === world.time) assert.ok(await world.step());
  assert.equal(claire.activity, claire.schedule.rain![0]!.activity);
  while (world.day < 3) assert.ok(await world.step());
  assert.deepEqual(calls, [["spring", 2], ["spring", 3]]);
  assert.equal(world.weather.type, "sunny");
  assert.deepEqual([wet!.wateredToday, dry!.wateredToday], [false, false]);
  assert.deepEqual([wet!.crop.daysWatered, dry!.crop.daysWatered], [2, 1]);
});

test("白石铁艺按多级配方扣款和金属锭；水壶、锄头和镐在动作中使用升级属性", async () => {
  const world = fresh();
  const ctx = ctxFor(world);
  const { bot } = ctx;
  bot.position = door("shop_blacksmith");
  const visit = (item?: string, action?: string) => executeTool(ctx, "visit", { place: "白石铁艺", action, item });
  assert.match(JSON.stringify(visit().配方), /1000 G.*铜锭×3.*5000 G.*铁锭×5.*10000 G.*金锭×5/);
  const count = ctx.plan.actions.length;
  bot.wallet = 999;
  assert.match(String(visit("水壶", "upgrade").error), /钱不够/);
  bot.wallet = 15000;
  assert.match(String(visit("水壶", "upgrade").error), /铜锭/);
  assert.equal(ctx.plan.actions.length, count);
  assert.equal(bot.wallet, 15000);
  assert.deepEqual(bot.tools, DEFAULT_TOOL_LEVELS);
  bot.bag = [
    itemStack(catalogItem("copper_bar")!, 9),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 5),
  ];
  for (const [item, action, id] of [["水壶", "upgrade", "wateringCan"], ["hoe", "buy", "hoe"], ["镐", "upgrade", "pickaxe"]] as const) {
    const wallet: number = bot.wallet;
    assert.ok(visit(item, action).ok);
    assert.equal(bot.wallet, wallet - 1000);
    assert.equal(bot.tools![id], 2);
  }
  assert.equal(bot.bag.some((item) => item.id === "copper_bar"), false);

  bot.position = { map: "farm", x: 16, y: 11 };
  world.farm.plots = Array.from({ length: 30 }, (_, idx) => ({
    id: `nf_${idx}`, area: "north_field" as const, x: 18 + (idx % 10), y: 11 + Math.floor(idx / 10),
    tilled: false, wateredToday: false,
  }));
  const plots = world.farm.plots.slice(0, 18);
  for (const plot of plots) { plot.tilled = true; plot.crop = plant(); }
  bot.hunger = 60;
  const farmCtx = ctxFor(world);
  assert.equal(executeTool(farmCtx, "water", { area: "north_field", count: 15 }).ok, false);
  assert.ok(executeTool(farmCtx, "water", { area: "north_field" }).ok);
  assert.equal(plots.filter((plot) => plot.wateredToday).length, 14);
  assert.equal(farmCtx.plan.actions.at(-1)?.energyCost, 21);
  assert.ok(executeTool(farmCtx, "till", { area: "north_field", count: 11 }).ok);
  assert.equal(farmCtx.plan.actions.at(-1)?.energyCost, 17); // 11 × 1.5，按动作汇总后取整
  assert.equal(executeTool(farmCtx, "till", { area: "north_field", count: 13 }).ok, false);

  bot.position = door("shop_blacksmith");
  bot.wallet = 16000;
  assert.ok(visit("wateringCan", "upgrade").ok); // 升 3 级：-5000 -> 11000
  assert.equal(bot.wallet, 11000);
  assert.ok(visit("wateringCan", "upgrade").ok); // 升 4 级：-10000 -> 1000
  assert.equal(bot.wallet, 1000);
  assert.equal(bot.bag.length, 0);
  assert.match(String(visit("水壶", "upgrade").error), /需要 20000 G/);
  bot.position = { map: "farm", x: 16, y: 11 };
  bot.energy = 100;
  for (const plot of plots) plot.wateredToday = false;
  const ironCan = ctxFor(world);
  assert.ok(executeTool(ironCan, "water", { area: "north_field", count: 18 }).ok);
  assert.equal(ironCan.plan.actions.at(-1)?.energyCost, 18);

  bot.position = gridPosition(copper);
  const mineCtx = ctxFor(world);
  assert.ok(executeTool(mineCtx, "mine", { node: copper.id }).ok);
  const mine = mineCtx.plan.actions.at(-1)!;
  assert.equal(mine.energyCost, 6);
  const plannedBag = structuredClone(bot.bag);
  assert.equal(plannedBag.find(item => item.id === copper.item.id)?.count, copper.item.count + 1);
  world.schedule({ at: mine.until, type: "action_done", bot: bot.id, action: mine });
  while (!world.events.some((ev) => ev.type === "mine_result")) assert.ok(await world.step());
  assert.deepEqual(bot.bag, plannedBag);
  assert.deepEqual(bot.bag, [{ ...copper.item, count: copper.item.count + 1 },
    { id: "stone", name: "石头", kind: "material", count: 3 }]);
});

test("钓竿等级加成在收竿时生效", async (t) => {
  const pier = FISHING_SPOTS.find((spot) => spot.id === "lake_pier")!;
  for (const [level, biteRoll, landed] of [[1, 0.85, false], [2, 0.85, true], [2, 0.95, false], [3, 0.95, true]] as const) {
    const world = fresh();
    const ctx = ctxFor(world);
    ctx.bot.position = gridPosition(pier);
    ctx.bot.tools!.fishingRod = level;
    assert.ok(executeTool(ctx, "fish", { spot: pier.id }).ok);
    const action = ctx.plan.actions.at(-1)!;
    const draws = [0, biteRoll, 0];
    const random = t.mock.method(Math, "random", () => draws.shift() ?? 0);
    try {
      world.schedule({ at: action.until, type: "action_done", bot: ctx.bot.id, action });
      while (!world.events.some((event) => event.type === "fishing_result")) assert.ok(await world.step());
      assert.equal(ctx.bot.bag.some((item) => item.id === "fish_crucian"), landed);
    } finally {
      random.mock.restore();
    }
  }
});

test("木匠按空位分配小屋，项目费用、次日恢复、蓄水池和旧／新存档均生效", async () => {
  const world = fresh({ weatherRoller: () => ({ type: "cloudy", temp: 15 }) });
  const ctx = ctxFor(world);
  const { bot } = ctx;
  bot.position = interiorGuest(INTERIORS.in_shop_carpenter);
  bot.wallet = 2500;
  const visit = (item?: string, action?: string) => executeTool(ctx, "visit", { place: "木木木匠铺", action, item });
  assert.match(JSON.stringify(visit().项目), /700 G.*500 G.*350 G/);
  const occupants = COTTAGES.map((slot, i) => {
    const neighbor = makeBot({ id: `neighbor_${i}`, persona });
    neighbor.housing = { kind: "cottage", buildingId: slot.buildingId };
    world.bots.set(neighbor.id, neighbor);
    return neighbor;
  });
  assert.match(String(visit("cottage", "build").error), /没有空余/);
  assert.equal(bot.wallet, 2500);
  world.bots.delete(occupants[1]!.id);
  assert.match(String(visit("cottage", "build").error), /缺少木材×20、石头×10/);
  assert.equal(bot.wallet, 2500);
  bot.bag = [
    { id: "wood", name: "木材", kind: "material", count: 36 },
    { id: "stone", name: "石头", kind: "material", count: 24 },
  ];
  assert.ok(visit("cottage", "build").ok);
  assert.deepEqual(bot.housing, { kind: "cottage", buildingId: COTTAGES[1]!.buildingId });
  assert.deepEqual(homePosition(bot), COTTAGES[1]!.position);
  assert.match(String(visit("独居小屋", "build").error), /已经住在/);
  assert.ok(visit("农舍暖炉扩建", "buy").ok);
  assert.ok(visit("water_cistern", "build").ok);
  assert.match(String(visit("water_cistern", "build").error), /已经建成/);
  assert.equal(bot.wallet, 950);
  assert.deepEqual(bot.bag, []);
  assert.deepEqual(world.farmUpgrades, ["house_upgrade", "water_cistern"]);

  world.farm.plots = [{ id: "nf_0", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: false, crop: plant() }];
  bot.position = { map: "farm", x: world.farm.plots[0]!.x, y: world.farm.plots[0]!.y };
  assert.ok(executeTool(ctxFor(world), "water", { area: "north_field" }).ok);
  assert.equal(bot.energy, 99.1);
  bot.energy = 4;
  bot.hunger = 10;
  occupants[0]!.hunger = 30;
  while (world.day < 2) assert.ok(await world.step());
  assert.equal(bot.energy, 75);
  assert.equal(bot.hunger, 0);
  assert.equal(occupants[0]!.hunger, 0);

  bot.tools = { wateringCan: 3, hoe: 2, pickaxe: 1, fishingRod: 2 };
  const payload = JSON.parse(JSON.stringify(serializeWorld(world)));
  const restored = new GameWorld(deserializeWorld(payload), { agent: idle });
  assert.deepEqual(restored.bots.get(bot.id)!.tools, bot.tools);
  assert.deepEqual(restored.bots.get(bot.id)!.housing, bot.housing);
  assert.deepEqual(restored.farmUpgrades, world.farmUpgrades);
  assert.deepEqual(restored.weather, { type: "cloudy", temp: 15 });
  delete payload.world.bots[0].tools;
  delete payload.world.farmUpgrades;
  const legacy = deserializeWorld(payload);
  assert.deepEqual(legacy.bots.get(bot.id)!.tools, DEFAULT_TOOL_LEVELS);
  assert.deepEqual(legacy.farmUpgrades, []);
});

test("语花全年出售四季花种与 40 G 鲜花束，不售卖农作物种子，花束可作为 NPC 礼物", async () => {
  const world = fresh();
  // 清晨克莱儿仍在内宅；推进真实日程至上午营业后再测试店内送礼。
  while ((world.nextStepAt ?? Infinity) <= 9 * 60) assert.ok(await world.step());
  world.time = 9 * 60;
  const ctx = ctxFor(world);
  ctx.bot.position = door("shop_flower");
  const buy = (item: string) => executeTool(ctx, "visit", { place: "温室花房", action: "buy", item });
  assert.ok(buy("郁金香球根").ok);
  assert.ok(buy("向日葵种子").ok);
  assert.equal(buy("防风草种子").ok, false);
  const before = ctx.bot.wallet;
  assert.ok(buy("鲜花束").ok);
  assert.equal(ctx.bot.wallet, before - 40);
  world.season = "autumn";
  assert.ok(buy("向日葵种子").ok);
  world.season = "winter";
  assert.ok(buy("郁金香球根").ok);
  assert.ok(buy("鲜花束").ok);
  const claire = world.npcs.get("npc_04")!;
  assert.deepEqual(ctx.bot.position, interiorGuest(INTERIORS.in_shop_flower));
  assert.equal(claire.position.map, ctx.bot.position.map);
  const gift = executeTool(ctxFor(world), "give", { to: claire.id, item: "鲜花束" });
  assert.ok(gift.ok, String(gift.error));
  assert.equal(ctx.bot.bag.find((item) => item.id === "flower_bouquet")?.count, 1);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { socialFacts } from "../core/resident-social.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import { EXPANDED_CHEST_CAPACITY, chestCapacity } from "../core/inventory.ts";
import { facilitySlots } from "../core/crafting.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { townPlaces } from "../data/town.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const persona = { name: "阿匠", background: "刚来到拉拉米山谷经营农场的住户", traits: [], speechStyle: "", likes: [], dislikes: [] };
const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 16 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);
const ctxOf = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });

test("香煎鲜鱼：不能默默忽略指定料，自动选料须能在完成后核对", async () => {
  const world = freshWorld();
  const ctx = ctxOf(world);
  const {bot,plan} = ctx;
  bot.position = {map:"house",x:3,y:2};
  bot.bag = [{id:"fish_silverside",name:"银汉鱼",kind:"fish",count:1},
    {id:"fish_sea_bream",name:"海鲷",kind:"fish",count:2}];
  world.farm.pantry = {salt:10,sugar:10,vinegar:0,oil:{"0":10},soy_sauce:{}};
  const args = {action:"cook",item:"香煎鲜鱼"};
  const before = structuredClone([bot.bag,world.farm.pantry]);
  for (const extra of [{ingredient:"海鲷"},{ingredients:["鲫鱼"]},{target:"海鲷"}]) {
    assert.equal(executeTool(ctx,"craft",{...args,...extra}).ok,false);
    assert.deepEqual([bot.bag,world.farm.pantry],before);
    assert.equal(plan.actions.length,0);
  }
  const result = executeTool(ctx,"craft",args);
  assert.ok(result.ok,String(result.error));
  assert.match(String(result.消耗),/银汉鱼×1/);
  assert.equal(bot.bag.find(i=>i.id==="fish_sea_bream")?.count,2);
  const action = plan.actions.at(-1)!;
  assert.deepEqual(socialFacts(world,bot,"银汉鱼").本人已完成,[]);
  world.queue = [];
  world.schedule({type:"action_done",bot:bot.id,at:action.until,action});
  assert.ok(await world.step());
  assert.equal(world.time,action.until);
  assert.match(buildContext(bot,world),/银汉鱼×1/);
  assert.equal(socialFacts(world,bot,"银汉鱼").本人已完成.length,1);
});

test("香煎鲜鱼：可选指定鱼种，缺货或不符配方拒绝且不偷偷换鱼，批量扣料与回执一致", async () => {
  const world = freshWorld();
  const ctx = ctxOf(world);
  const { bot, plan } = ctx;
  bot.position = { map: "house", x: 3, y: 2 };
  bot.bag = [
    { id: "fish_silverside", name: "银汉鱼", kind: "fish", count: 1 },
    { id: "fish_sea_bream", name: "海鲷", kind: "fish", count: 2 },
    { id: "egg", name: "农场鸡蛋", kind: "crop", count: 2 },
  ];
  world.farm.pantry = { salt: 10, sugar: 10, vinegar: 0, oil: { "0": 10 }, soy_sauce: {} };

  // 指定背包里没有的鱼、无效鱼名、或非鲜鱼配方均直接失败，不扣任何材料
  const beforeInvalid = structuredClone([bot.bag, world.farm.pantry]);
  for (const bad of [
    { action: "cook", item: "香煎鲜鱼", fish: "鲫鱼" },
    { action: "cook", item: "香煎鲜鱼", fish: "防风草" },
    { action: "cook", item: "荷包蛋", fish: "海鲷" },
  ]) {
    assert.equal(executeTool(ctx, "craft", bad).ok, false);
    assert.deepEqual([bot.bag, world.farm.pantry], beforeInvalid);
    assert.equal(plan.actions.length, 0);
  }

  // 批量指定海鲷 3 份但只有 2 尾（另有 1 尾银汉鱼）：整批失败，不偷偷用银汉鱼补位
  assert.equal(executeTool(ctx, "craft", { action: "cook", item: "香煎鲜鱼", fish: "海鲷", count: 3 }).ok, false);
  assert.deepEqual([bot.bag, world.farm.pantry], beforeInvalid);
  assert.equal(plan.actions.length, 0);

  // 指定海鲷做 2 份：精准消耗海鲷×2，保留银汉鱼×1，完成回执与本人事实一致
  const res = executeTool(ctx, "craft", { action: "cook", item: "香煎鲜鱼", fish: "海鲷", count: 2 });
  assert.ok(res.ok, String(res.error));
  assert.equal(bot.bag.find((i) => i.id === "fish_silverside")?.count, 1);
  assert.equal(bot.bag.find((i) => i.id === "fish_sea_bream"), undefined);
  assert.equal(plan.actions.length, 2);
  world.queue = [];
  for (const act of plan.actions) world.schedule({ type: "action_done", bot: bot.id, at: act.until, action: act });
  while (world.queue.length) assert.ok(await world.step());
  assert.match(buildContext(bot, world), /海鲷×1/);
  assert.equal(socialFacts(world, bot, "海鲷").本人已完成.length, 2);
  assert.equal(socialFacts(world, bot, "银汉鱼").本人已完成.length, 0);
});

async function advanceDay(world: GameWorld) {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("制作目录、槽位倍率限制、工坊 1× 迁移与 72 格储物箱扩容", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  assert.ok(TOOL_SCHEMAS.some((s) => s.function.name === "craft"));

  // list 免费查看目录与分流指引
  const listRes = executeTool(ctxOf(world), "craft", { action: "list" });
  assert.ok(listRes.ok);
  assert.equal(listRes.time_cost_minutes, 0);
  assert.match(String(listRes.商店分流指引), /白石铁艺.*木木木匠铺/);

  // 农舍 8 槽、机器按 2× 占槽：熔炉 4 槽 + 压榨机 4 槽 = 8/8 满槽
  bot.bag = [
    { id: "copper_ore", name: "铜矿石", kind: "mineral", count: 5 },
    { id: "stone", name: "石头", kind: "material", count: 20 },
    { id: "wood", name: "木材", kind: "material", count: 40 },
    { id: "iron_bar", name: "铁锭", kind: "material", count: 5 },
    { id: "gear_assembly", name: "精工齿轮组", kind: "material", count: 1 },
  ];
  const m1 = executeTool(ctxOf(world), "craft", { action: "make", item: "熔炉" });
  assert.ok(m1.ok, String(m1.error));
  assert.equal(m1.占用槽位, 4);
  const m2 = executeTool(ctxOf(world), "craft", { action: "make", item: "果酱桶" });
  assert.ok(m2.ok, String(m2.error));
  assert.equal(facilitySlots(world, "house").available, 0);

  // 槽满后无法在农舍再建烘干架（需要 1×2=2 槽）
  const blocked = executeTool(ctxOf(world), "craft", { action: "make", item: "烘干架" });
  assert.equal(blocked.ok, false);
  assert.match(String(blocked.error), /槽位不够/);

  // 去木木木匠铺建造独立工坊和储物箱扩容
  const carpDoor = townPlaces().find((p) => p.id === "shop_carpenter")!.door;
  bot.position = { map: "town", ...carpDoor };
  bot.wallet = 2500;
  bot.bag = [
    { id: "wood", name: "木材", kind: "material", count: 50 },
    { id: "stone", name: "石头", kind: "material", count: 20 },
    { id: "copper_bar", name: "铜锭", kind: "material", count: 5 },
    { id: "iron_bar", name: "铁锭", kind: "material", count: 5 },
  ];
  assert.ok(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "workshop" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "木木木匠铺", action: "build", item: "chest_upgrade" }).ok);
  assert.equal(chestCapacity(world), EXPANDED_CHEST_CAPACITY);

  // 储物箱扩容至 72 格：先填 36 格，第 37 种物品可正常存入
  world.farm.chest = Array.from({ length: 36 }, (_, idx) => ({
    id: `old_${idx}`,
    name: `旧物${idx}`,
    kind: "forage" as const,
    count: 1,
  }));
  bot.bag = [{ id: "parsnip", name: "防风草", kind: "crop", count: 2 }];
  const store37 = executeTool(ctxOf(world), "store", { item: "防风草" });
  assert.ok(store37.ok, String(store37.error));
  assert.equal(world.farm.chest.length, 37);

  // 把农舍的熔炉 move 进独立工坊（1× 占槽 2/12），释放农舍 4 槽后可再建晾晒架
  const furnaceId = world.farm.machines!.find((m) => m.kind === "furnace")!.id;
  const moved = executeTool(ctxOf(world), "craft", { action: "move", target: furnaceId, location: "workshop", zone: "东角炉台" });
  assert.ok(moved.ok, String(moved.error));
  assert.equal(facilitySlots(world, "workshop").used, 2);
  assert.equal(facilitySlots(world, "house").used, 4);

  bot.bag = [{ id: "wood", name: "木材", kind: "material", count: 35 }];
  assert.ok(executeTool(ctxOf(world), "craft", { action: "make", item: "烘干架", location: "house" }).ok);
  assert.equal(toRenderWorld(world).chestCapacity, 72);
});

test("加工机器投料与跨日 06:00 收货，及农舍灶台烹饪高回血自制料理", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  world.farmUpgrades.push("workshop");
  world.farm.machines = [
    { id: "m_furnace", kind: "furnace", location: "workshop" },
    { id: "m_jar", kind: "preserves_jar", location: "workshop" },
    { id: "m_rack", kind: "drying_rack", location: "house" },
  ];

  bot.bag = [
    { id: "copper_ore", name: "铜矿石", kind: "mineral", count: 5 },
    { id: "strawberry", name: "草莓", kind: "crop", count: 2 },
    { id: "wild_mushroom", name: "野蘑菇", kind: "forage", count: 3 },
    { id: "wild_fern", name: "蕨菜", kind: "forage", count: 1 },
    { id: "fish_crucian", name: "鲫鱼", kind: "fish", count: 1 },
  ];

  // 投料（熔炉3矿、果酱桶1草莓、烘干架1野菇）
  assert.ok(executeTool(ctxOf(world), "craft", { action: "load", item: "铜矿石" }).ok);
  assert.ok(executeTool(ctxOf(world), "craft", { action: "load", item: "草莓" }).ok);
  assert.ok(executeTool(ctxOf(world), "craft", { action: "load", item: "野蘑菇" }).ok);

  // 当天无法收取
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, false);

  // 农舍灶台烹饪（香煎鲜鱼：任意鱼×1 + 油×1 + 盐×1）
  world.farm.pantry = { salt: 10, sugar: 10, vinegar: 0, oil: { "0": 10 }, soy_sauce: {} };
  const cooked = executeTool(ctxOf(world), "craft", { action: "cook", item: "香煎鲜鱼" });
  assert.ok(cooked.ok, String(cooked.error));
  assert.equal(cooked.标签, "自制料理");
  assert.deepEqual(bot.position, { map: "house", x: 3, y: 2 });

  // 吃自制料理恢复大量生命、饱腹与体力
  bot.hp = 40;
  bot.energy = 30;
  bot.hunger = 20;
  const eaten = executeTool(ctxOf(world), "eat", { item: "香煎鲜鱼" });
  assert.ok(eaten.ok, String(eaten.error));
  assert.equal(eaten.标签, "自制料理");
  assert.equal(eaten.回血, 40);
  assert.deepEqual([bot.hp, bot.energy, bot.hunger], [80, 62, 80]);

  // 跨 1 日 06:00 后先收取熔炉与晾晒架成品；压榨机需要 2 天，第 2 天后再收取冷榨果汁
  await advanceDay(world);
  const collectedDay1 = executeTool(ctxOf(world), "craft", { action: "collect" });
  assert.ok(collectedDay1.ok, String(collectedDay1.error));
  assert.ok(bot.bag.some((i) => i.id === "copper_bar" && i.count === 1));
  assert.ok(bot.bag.some((i) => i.id === "dried_mushroom" && i.count === 1));
  assert.equal(bot.bag.some((i) => i.id === "cold_pressed_juice"), false);

  await advanceDay(world);
  const collectedDay2 = executeTool(ctxOf(world), "craft", { action: "collect" });
  assert.ok(collectedDay2.ok, String(collectedDay2.error));
  assert.ok(bot.bag.some((i) => i.id === "cold_pressed_juice" && i.count === 1));
});

test("洒水器制作、田块安装与晴天清晨按覆盖格数自动浇水；存档与旧档兼容", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.bag = [
    { id: "copper_bar", name: "铜锭", kind: "material", count: 1 },
    { id: "stone", name: "石头", kind: "material", count: 4 },
  ];

  // 制作基础洒水器（覆盖 8 格）
  const made = executeTool(ctxOf(world), "craft", { action: "make", item: "基础洒水器" });
  assert.ok(made.ok, String(made.error));
  assert.ok(bot.bag.some((i) => i.id === "sprinkler_basic"));

  // 在北边田前 10 格种下防风草（未浇水），安装 1 台基础洒水器
  world.farm.plots = Array.from({ length: 10 }, (_, idx) => ({
    id: `nf_${idx}`,
    area: "north_field" as const,
    x: 18 + idx,
    y: 12,
    tilled: true,
    wateredToday: false,
    crop: { id: "parsnip", plantedAt: world.time, stage: 0, daysWatered: 0 },
  }));
  const plots = world.farm.plots;
  const installed = executeTool(ctxOf(world), "craft", { action: "install", item: "基础洒水器", area: "1号田" });
  assert.ok(installed.ok, String(installed.error));
  assert.match(buildContext(bot, world), /自动浇灌 8 格/);

  // 晴天次日 06:00 自动浇灌前 8 格（昨夜未浇水所以 daysWatered 仍为 0，清晨洒水器把今天置为已浇），后 2 格未浇
  await advanceDay(world);
  assert.equal(plots.slice(0, 8).every((p) => p.wateredToday), true);
  assert.equal(plots.slice(8, 10).every((p) => !p.wateredToday), true);

  // 存档读档保留机器与洒水器配置，且旧档缺失新字段不报错
  world.farm.machines = [{ id: "m1", kind: "furnace", location: "house", zone: "炉旁" }];
  const saved = serializeWorld(world);
  const restored = deserializeWorld(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(restored.farm.machines, world.farm.machines);
  assert.deepEqual(restored.farm.sprinklers, world.farm.sprinklers);

  const legacy = structuredClone(saved);
  delete legacy.world.farm.machines;
  delete legacy.world.farm.sprinklers;
  const legacyRestored = deserializeWorld(legacy);
  assert.deepEqual(legacyRestored.farm.machines, []);
  assert.deepEqual(legacyRestored.farm.sprinklers, {});
});

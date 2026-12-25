import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { FODDER_GRASS_DEF } from "../core/fertilizer.ts";
import { claimMailboxAttachments, enqueueMail } from "../core/mailbox.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { cropById } from "../data/game-data.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { ensureBotResearch } from "../core/research.ts";
import { COOP_POS, createFarmAnimal } from "../core/livestock.ts";
import { MINUTES_PER_DAY, type Item, type Plot } from "../types.ts";

const persona = { name: "仓储验收员", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 120 });
const fresh = () => new GameWorld(makeWorld({ botPersona: persona }), { agent: idle });
const context = (world: GameWorld, budget = 240) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, budget) });
const fillers = (count: number): Item[] => Array.from({ length: count }, (_, i) => ({ id: `tool_${i}`, name: `工具${i}`, count: 1, kind: "tool" }));
const cropItem = (id: string, count: number, quality = 0): Item => ({ id, name: cropById(id)!.name, kind: "crop", count, ...(quality ? { quality } : {}) });

function field(world: GameWorld, ids: string[]) {
  world.farm.plots = ids.map((id, i): Plot => ({
    id: `wp03_${i}`, area: "north_field", x: 20 + i, y: 12, tilled: true, wateredToday: true,
    crop: { id, plantedAt: 360, stage: 4, daysWatered: cropById(id)?.growDays ?? 2 },
  }));
  world.bots.get("bot_1")!.position = { map: "farm", x: 21, y: 12 };
  return world.farm.plots;
}

const state = ({ bot, world, plan }: ReturnType<typeof context>) => structuredClone({
  bag: bot.bag, plots: world.farm.plots, position: bot.position, energy: bot.energy,
  wallet: bot.wallet, research: bot.research, cursor: plan.cursor, actions: plan.actions,
});
const harvest = (ctx: ReturnType<typeof context>, count = 3) => executeTool(ctx, "harvest", { area: "north_field", count });

test("16 格满包单株收获拒绝，作物、资源、时间与队列原样保留", () => {
  const world = fresh();
  field(world, ["parsnip"]);
  const ctx = context(world);
  ctx.bot.bag = fillers(16);
  const before = state(ctx);
  const result = harvest(ctx, 1);
  assert.equal(result.ok, false);
  assert.match(String(result.error), /背包.*满.*剩余 1 株未收/);
  assert.deepEqual(state(ctx), before);
});

test("剩一格收三株不同作物，仅收能装下的一株并报告其余两株", () => {
  const world = fresh();
  const plots = field(world, ["parsnip", "carrot", "potato"]);
  const untouched = structuredClone(plots.slice(1));
  const ctx = context(world);
  ctx.bot.bag = fillers(15);
  const result = harvest(ctx);
  assert.equal(result.ok, true);
  assert.deepEqual(result.收到, { [cropById("parsnip")!.name]: 1 });
  assert.match(String(result.hint), /背包已满，剩余 2 株未收/);
  assert.equal(ctx.bot.bag.length, 16);
  assert.deepEqual(ctx.bot.bag.at(-1), cropItem("parsnip", 1));
  assert.equal(plots[0]!.crop, undefined);
  assert.deepEqual(plots.slice(1), untouched);
  assert.equal(ctx.plan.actions.at(-1)!.until - ctx.plan.actions.at(-1)!.startedAt, 1);
  const restored = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
  assert.deepEqual(restored.farm.plots, JSON.parse(JSON.stringify(world.farm.plots)));
  assert.deepEqual(restored.bots.get(ctx.bot.id)!.bag, ctx.bot.bag);
});

test("格数已满仍可叠加；达到 99 后保留未能装下的成熟作物", () => {
  const world = fresh();
  const plots = field(world, ["parsnip", "parsnip", "parsnip"]);
  const ctx = context(world);
  ctx.bot.bag = [...fillers(15), cropItem("parsnip", 98)];
  const result = harvest(ctx);
  assert.equal(result.ok, true);
  assert.equal(ctx.bot.bag.length, 16);
  assert.equal(ctx.bot.bag.at(-1)!.count, 99);
  assert.deepEqual(result.收到, { [cropById("parsnip")!.name]: 1 });
  assert.match(String(result.hint), /剩余 2 株未收/);
  assert.equal(plots.filter((plot) => plot.crop?.stage === 4).length, 2);
});

test("一格可容纳同类三株；满包里不兼容的品质和归属不能冒充可用堆叠", () => {
  const world = fresh();
  field(world, ["parsnip", "parsnip", "parsnip"]);
  const ctx = context(world);
  ctx.bot.bag = fillers(15);
  assert.equal(harvest(ctx).ok, true);
  assert.deepEqual(ctx.bot.bag.at(-1), cropItem("parsnip", 3));
  assert.equal(world.farm.plots.some((plot) => plot.crop), false);
  for (const incompatible of [{ quality: 1 }, { ownerId: "bot_2" }, { nonSellable: true }, { unitPrice: 999 }]) {
    field(world, ["parsnip"]);
    ctx.bot.bag = [...fillers(15), { ...cropItem("parsnip", 1), ...incompatible }];
    const attempt = context(world);
    const before = state(attempt);
    assert.equal(harvest(attempt, 1).ok, false);
    assert.deepEqual(state(attempt), before);
  }
});

test("装不下的再生作物不降阶段，牧草整株四份产物不部分消失", () => {
  const world = fresh();
  const ctx = context(world);
  field(world, ["strawberry", FODDER_GRASS_DEF.id]);
  ctx.bot.bag = fillers(16);
  const before = state(ctx);
  assert.equal(harvest(ctx).ok, false);
  assert.deepEqual(state(ctx), before);
  field(world, [FODDER_GRASS_DEF.id]);
  ctx.bot.bag = [...fillers(15), itemStack(catalogItem("hay")!, 96)];
  const hayBefore = state(ctx);
  assert.equal(harvest(ctx, 1).ok, false);
  assert.deepEqual(state(ctx), hayBefore);
});

test("容量筛选后若时间不足，仍不入包、不清田、不消耗体力", () => {
  const world = fresh();
  field(world, ["parsnip", "carrot"]);
  const ctx = context(world, 0);
  ctx.bot.bag = fillers(15);
  const before = state(ctx);
  assert.equal(harvest(ctx).ok, false);
  assert.deepEqual(state(ctx), before);
});

test("砍树须同时容纳木材与树种，否则原树和资源完全保留", () => {
  const world = fresh();
  const ctx = context(world);
  ctx.bot.bag = fillers(15);
  const before = state(ctx);
  const obstacles = structuredClone(world.farm.obstacles);
  const result = executeTool(ctx, "forage", { node: "农场树木", count: 1 });
  assert.equal(result.ok, false);
  assert.match(String(result.error), /背包/);
  assert.deepEqual(state(ctx), before);
  assert.deepEqual(world.farm.obstacles, obstacles);
});

test("多件邮件附件按整封容量原子领取，失败不丢物也不提前给金币", () => {
  const world = fresh();
  const bot = world.bots.get("bot_1")!;
  bot.bag = fillers(15);
  const mail = enqueueMail(world, {
    day: world.day, fromId: "npc_01", fromName: "镇民", subject: "两件礼物", body: "一并领取", gold: 20,
    items: [itemStack(catalogItem("wood")!, 10), itemStack(catalogItem("stone")!, 10)],
  });
  const wallet = bot.wallet;
  const bag = structuredClone(bot.bag);
  assert.deepEqual(claimMailboxAttachments(world, bot), { claimedCount: 0, gold: 0, items: [], blockedCount: 1 });
  assert.deepEqual(bot.bag, bag);
  assert.equal(bot.wallet, wallet);
  assert.equal(mail.claimed, false);
  bot.bag.pop();
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 1);
  assert.equal(bot.wallet, wallet + 20);
  assert.equal(bot.bag.length, 16);
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 0);
});

test("混合品质作物继续寻找可装的堆叠，未收株肥料与再生状态不变", () => {
  const world = fresh();
  const plots = field(world, ["strawberry", "parsnip", "parsnip"]);
  plots[0]!.fertilizer = { kind: "fert_quality_high", expiresDay: 28 };
  plots[2]!.fertilizer = { kind: "fert_quality_basic", expiresDay: 28 };
  const before = structuredClone([plots[0], plots[2]]);
  const ctx = context(world);
  ctx.bot.bag = [...fillers(15), cropItem("parsnip", 98)];
  const result = harvest(ctx);
  assert.equal(result.ok, true);
  assert.deepEqual(result.收到, { [cropById("parsnip")!.name]: 1 });
  assert.deepEqual([plots[0], plots[2]], before);
  assert.equal(plots[1]!.crop, undefined);
});

test("储物箱来回转移保留各堆品质、价格、归属和禁售属性，并按真实堆数校验", () => {
  const world = fresh();
  const ctx = context(world);
  const items: Item[] = [
    { ...cropItem("parsnip", 1, 1), unitPrice: 47, ownerId: "bot_1", nonSellable: true },
    cropItem("parsnip", 1, 2),
  ];
  ctx.bot.bag = structuredClone(items);
  world.farm.chest = fillers(35);
  const before = state(ctx);
  const chestBefore = structuredClone(world.farm.chest);
  assert.equal(executeTool(ctx, "store", { item: "parsnip", count: 2 }).ok, false);
  assert.deepEqual(state(ctx), before);
  assert.deepEqual(world.farm.chest, chestBefore);
  world.farm.chest.pop();
  assert.equal(executeTool(ctx, "store", { item: "parsnip", count: 2 }).ok, true);
  assert.deepEqual(world.farm.chest.slice(-2), items);
  assert.deepEqual(ctx.bot.bag, []);
  ctx.bot.bag = fillers(15);
  const attempt = ctx;
  const fullBefore = state(attempt);
  const stored = structuredClone(world.farm.chest);
  assert.equal(executeTool(attempt, "take", { item: "parsnip", count: 2 }).ok, false);
  assert.deepEqual(state(attempt), fullBefore);
  assert.deepEqual(world.farm.chest, stored);
  ctx.bot.bag.pop();
  assert.equal(executeTool(ctx, "take", { item: "parsnip", count: 2 }).ok, true);
  assert.deepEqual(ctx.bot.bag.slice(-2), items);
  assert.equal(world.farm.chest.length, 34);
});

test("地表矿点同时预检矿石和石头，工具及研究增产计入容量", () => {
  const world = fresh();
  const ctx = context(world);
  const node = RESOURCE_NODES.find((point) => point.id === "copper_ledge")!;
  ctx.bot.position = { map: node.map, x: node.x, y: node.y };
  ctx.bot.bag = fillers(15);
  const before = state(ctx);
  assert.equal(executeTool(ctx, "mine", { node: node.id }).ok, false);
  assert.deepEqual(state(ctx), before);
  assert.equal(world.usedResourceNodes.size, 0);
  ctx.bot.tools!.pickaxe = 4;
  ensureBotResearch(ctx.bot).mining.level = 2;
  ctx.bot.bag = [...fillers(14), itemStack(catalogItem("copper_ore")!, 92), itemStack(catalogItem("stone")!, 1)];
  const enhancedBefore = state(ctx);
  assert.equal(executeTool(ctx, "mine", { node: node.id }).ok, false);
  assert.deepEqual(state(ctx), enhancedBefore);
});

test("采集与钓鱼满包不扣状态，鱼获星级和最后一份鱼饵释放格位正确计算", () => {
  const world = fresh();
  const ctx = context(world);
  ctx.bot.bag = fillers(16);
  const before = state(ctx);
  assert.equal(executeTool(ctx, "forage", { node: "fern_glade" }).ok, false);
  assert.deepEqual(state(ctx), before);
  const spot = FISHING_SPOTS.find((point) => point.id === "lake_pier")!;
  ctx.bot.position = { map: spot.map, x: spot.x, y: spot.y };
  ctx.bot.bag = [...fillers(15), fishItem(FISH.find((fish) => fish.id === "fish_crucian")!)];
  ensureBotResearch(ctx.bot).fishing.level = 2;
  const fishBefore = state(ctx);
  assert.equal(executeTool(ctx, "fish", { spot: spot.id }).ok, false);
  assert.deepEqual(state(ctx), fishBefore);
  ctx.bot.bag = [...fillers(15), itemStack(catalogItem("bait_worm")!, 1)];
  assert.equal(executeTool(ctx, "fish", { spot: spot.id, bait: "bait_worm" }).ok, true);
  assert.equal(ctx.bot.bag.length, 15);
  assert.equal(ctx.bot.bag.some((item) => item.id === "bait_worm"), false);
});

test("畜牧和加工收取满包保留产物，畜牧预检使用研究加星后的真实物品", () => {
  const world = fresh();
  const ctx = context(world);
  world.farmUpgrades.push("coop");
  const chicken = createFarmAnimal("chicken", 0);
  chicken.readyProduce = itemStack(catalogItem("egg")!, 1);
  world.farm.animals = [chicken];
  ctx.bot.position = { ...COOP_POS };
  ctx.bot.bag = [...fillers(15), itemStack(catalogItem("egg")!, 1)];
  ensureBotResearch(ctx.bot).farming_ranch.level = 2;
  const before = state(ctx);
  const animalBefore = structuredClone(chicken);
  assert.equal(executeTool(ctx, "visit", { place: "鸡舍", action: "gather" }).ok, false);
  assert.deepEqual(state(ctx), before);
  assert.deepEqual(chicken, animalBefore);
  world.farm.machines = [{ id: "wp03_furnace", kind: "furnace", location: "house", job: {
    inputName: "铜矿石", readyDay: world.day, output: itemStack(catalogItem("copper_bar")!, 1),
  } }];
  const machineBefore = structuredClone(world.farm.machines);
  assert.equal(executeTool(ctx, "craft", { action: "collect" }).ok, false);
  assert.deepEqual(world.farm.machines, machineBefore);
  assert.deepEqual(state(ctx), before);
});

test("节庆满包不消耗参与奖励，腾出格位后仍能正常领取且不能重复刷取", () => {
  const world = fresh();
  world.day = 14;
  world.time = 13 * MINUTES_PER_DAY + 11 * 60;
  const ctx = context(world);
  ctx.bot.position = { map: "town", x: 31, y: 24 };
  ctx.bot.bag = fillers(16);
  const before = state(ctx);
  const festivals = structuredClone(world.festivalParticipation);
  assert.equal(executeTool(ctx, "visit", { place: "春日茶会", action: "gather" }).ok, false);
  assert.deepEqual(state(ctx), before);
  assert.deepEqual(world.festivalParticipation, festivals);
  ctx.bot.bag.pop();
  assert.equal(executeTool(ctx, "visit", { place: "春日茶会", action: "gather" }).ok, true);
  assert.equal(ctx.bot.bag.length, 16);
  assert.equal(executeTool(ctx, "visit", { place: "春日茶会", action: "gather" }).ok, false);
});

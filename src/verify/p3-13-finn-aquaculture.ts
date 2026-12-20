import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { FINN_NPC_ID, FINN_UNLOCK_FRIENDSHIP, OLD_WHITE_NPC_ID, ensureAquaculture } from "../core/aquaculture.ts";
import { ensureAutomation } from "../core/automation.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { talkToNpc } from "../core/npcs.ts";
import { LEVEL_THRESHOLDS, grantResearchXp } from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "海湾合伙人",
  background: "热衷水产养殖与工坊产线联动的农场主",
  traits: ["耐心"],
  speechStyle: "平实",
  likes: ["鱼"],
  dislikes: ["污染"],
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

test("芬恩水产养殖 DLC：门槛校验、老怀特来信、T4 施工落成、芬恩日程切换与定向投鱼提速", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 5000;
  bot.bag.push(
    itemStack(catalogItem("wood")!, 60),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("pressurized_copper_bar")!, 4),
    itemStack(catalogItem("gear_assembly")!, 4),
    itemStack(catalogItem("quartz")!, 4),
  );

  // 1. 未达门槛不可启动
  const blocked = executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "start" });
  assert.equal(blocked.ok, false);
  assert.match(String(blocked.error), /老灯塔|旧码头|芬恩/);

  // 达标后次晨收到老怀特介绍信
  const tp = ensureTownProjects(world);
  tp.projects.rebuild_lighthouse.completedDay = 1;
  tp.projects.rebuild_pier.completedDay = 1;
  world.npcs.get(FINN_NPC_ID)!.friendship[bot.id] = FINN_UNLOCK_FRIENDSHIP;
  world.npcs.get("npc_06")!.friendship[bot.id] = 35;

  await advanceDay(world);
  assert.ok(world.mailbox?.some((m) => m.fromId === OLD_WHITE_NPC_ID && m.subject.includes("水产养殖")));

  // 2. 启动创业工程，施工 2 天落成
  const started = executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "start" });
  assert.equal(started.ok, true, String(started.error));
  const aqua = ensureAquaculture(world);
  assert.equal(aqua.tier, 0);
  assert.equal(aqua.buildingUntilDay, world.day + 2);

  await advanceDay(world);
  assert.equal(aqua.tier, 0);
  await advanceDay(world);
  assert.equal(aqua.tier, 1);
  assert.equal(aqua.seaPens.length, 1);
  assert.equal(aqua.lakePens.length, 1);
  assert.ok(world.mailbox?.some((m) => m.fromId === OLD_WHITE_NPC_ID && m.items?.some((i) => i.id === "bait_sea_lure")));

  // 验证芬恩在落成后切到养殖工作日程（早晨去海滩网箱巡查）
  assert.ok(world.queue.some((e) => e.type === "npc_schedule" && e.npc === FINN_NPC_ID && e.slot.activity.includes("网箱")));

  // 3. 跨水域投放校验：淡水鲫鱼不能放海滩网箱，海鲷（2星）可放入海滩网箱
  const crucian = fishItem(FISH.find((f) => f.id === "fish_crucian")!);
  const seaBream = { ...fishItem(FISH.find((f) => f.id === "fish_sea_bream")!), quality: 2 };
  bot.bag.push(crucian, seaBream);

  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "stock", item: "鲫鱼" }).ok, false);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "湖区养殖网箱", action: "stock", item: "鲫鱼" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "stock", item: "海鲷" }).ok, true);

  // 未投喂的湖区网箱第 1 天先攒 1/2 进度不出货；投喂高星牧草的海滩网箱次晨即可起网并保底 3 星
  bot.bag.push({ ...catalogItem("hay")!, count: 1, quality: 3 });
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "feed", item: "牧草饲料" }).ok, true);

  await advanceDay(world);
  assert.equal(aqua.lakeCrate.length, 0);
  assert.ok(aqua.seaCrate.some((i) => i.id === "fish_sea_bream" && i.count === 3 && i.quality === 3));

  // 人工前往海滩鱼箱收取并触发图鉴，再验证清塘换种
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "gather" }).ok, true);
  assert.ok(bot.bag.some((i) => i.id === "fish_sea_bream" && i.count === 3));
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "clean" }).ok, true);
  assert.equal(aqua.seaPens[0]!.lockedFishId, undefined);
});

test("芬恩养殖 2/3 阶扩建（T5/T6）、产鲜鱼子熬鱼子酱与工坊自动收集及存读档", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const tp = ensureTownProjects(world);
  tp.projects.rebuild_lighthouse.completedDay = 1;
  tp.projects.rebuild_pier.completedDay = 1;
  tp.projects.rebuild_library.completedDay = 1;

  const aqua = ensureAquaculture(world);
  aqua.tier = 1;
  aqua.seaPens = [{ id: "sea_1", water: "sea", baseStar: 0, progress: 0 }];
  aqua.lakePens = [{ id: "lake_1", water: "lake", baseStar: 0, progress: 0 }];

  bot.wallet = 10000;
  bot.bag.push(
    itemStack(catalogItem("wood")!, 60),
    itemStack(catalogItem("red_brick")!, 20),
    itemStack(catalogItem("obsidian_alloy")!, 2),
    itemStack(catalogItem("pressure_valve")!, 2),
    itemStack(catalogItem("gear_assembly")!, 4),
    itemStack(catalogItem("iron_bar")!, 10),
    itemStack(catalogItem("lumen_gold_bar")!, 2),
    itemStack(catalogItem("cowhide")!, 2),
    fishItem(FISH.find((f) => f.id === "fish_sardine")!),
    itemStack(catalogItem("bait_sea_lure")!, 1),
  );

  // 升至 2 阶（双联深水围栏）→ 3 阶（高压循环增氧台）
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "upgrade" }).ok, true);
  assert.equal(aqua.tier, 2);
  assert.equal(aqua.seaPens.length, 2);

  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "upgrade" }).ok, true);
  assert.equal(aqua.tier, 3);

  // 投放沙丁鱼并投喂海钓拟饵，挂载工坊自动收集器 fnn_sea_crate
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "stock", item: "沙丁鱼" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "海滩养殖网箱", action: "feed", item: "海钓拟饵" }).ok, true);

  grantResearchXp(world, bot, "engineering", LEVEL_THRESHOLDS[1]);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "build", item: "工坊料仓" }).ok, true);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "瓦特工坊", action: "install", item: "海滩鱼箱收集器" }).ok, true);

  // 清晨网箱产出鲜鱼子并被自动收集器抽进工坊原料仓
  await advanceDay(world);
  const auto = ensureAutomation(world);
  assert.ok(auto.inputBin.some((i) => i.id === "fish_sardine"));
  assert.ok(auto.inputBin.some((i) => i.id === "fish_roe"));

  // 从工坊料仓取出鲜鱼子入红铜慢熬釜 5 天成鱼子酱
  assert.equal(executeTool(ctxOf(world), "visit", { place: "工坊料仓", action: "take", item: "鲜鱼子", count: 1 }).ok, true);
  world.farmUpgrades.push("workshop");
  world.farm.machines = [{ id: "m_kettle", kind: "simmering_kettle", location: "workshop" }];
  assert.equal(executeTool(ctxOf(world), "craft", { action: "load", item: "鲜鱼子", target: "m_kettle" }).ok, true);
  for (let i = 0; i < 5; i++) await advanceDay(world);
  assert.equal(executeTool(ctxOf(world), "craft", { action: "collect" }).ok, true);
  const caviar = bot.bag.find((i) => i.id === "caviar")!;
  assert.ok(itemSellPrice(caviar) >= 500);

  // 存读档完整保留养殖状态，且老怀特/海克/芬恩触发养殖专属近况及 14 天周期信件
  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), options);
  assert.equal(ensureAquaculture(restored).tier, 3);
  assert.equal(ensureAquaculture(restored).seaPens[0]!.lockedFishId, "fish_sardine");

  const rBot = restored.bots.get("bot_1")!;
  const talkFinn = await talkToNpc(restored, restored.npcs.get("npc_15")!, rBot, restored.time, "网箱怎么样？");
  const talkOldWhite = await talkToNpc(restored, restored.npcs.get("npc_14")!, rBot, restored.time, "最近好吗？");
  const talkHake = await talkToNpc(restored, restored.npcs.get("npc_09")!, rBot, restored.time, "码头很热闹");
  assert.ok(!talkFinn.conversationClosed);
  assert.ok(!talkOldWhite.conversationClosed);
  assert.ok(!talkHake.conversationClosed);
  assert.match(String(talkFinn.养殖近况), /合伙人/);
  assert.match(String(talkOldWhite.养殖近况), /磨出茧子/);
  assert.match(String(talkHake.养殖近况), /海洋男儿/);

  restored.day = 13;
  await advanceDay(restored);
  assert.ok((restored.mailbox ?? []).some((m) => m.day === 14 && m.fromId === "npc_14" && (m.items?.length ?? 0) > 0));
});

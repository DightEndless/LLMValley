import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { botCombatStats, botGear } from "../core/mine.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { fieldWorkEnergy, toolLevel } from "../core/tool-levels.ts";
import { ensureTownProjects } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import {
  CATALYST_EXCHANGE_COST,
  WORLD_TREE_MONSTERS,
  WORLD_TREE_POS,
  previewWorldTreeFloor,
  worldTreeFloorDef,
  worldTreeMaxFloorForStage,
  worldTreeNurtureCost,
  worldTreeSkillsForStage,
} from "../core/world-tree.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { townPlaces } from "../data/town.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { type Action } from "../types.ts";

const persona = {
  name: "世界树行者",
  background: "专精植物育成与中空树塔探险的拓荒者",
  traits: ["沉稳"],
  speechStyle: "简练",
  likes: ["辉光晶羽"],
  dislikes: ["半途而废"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);
const ctxOf = (world: GameWorld) => ({
  world,
  bot: world.bots.get("bot_1")!,
  plan: new ActionPlan(world.time, 240),
});

async function finishAction(world: GameWorld, action: Action) {
  world.schedule({ at: action.until, type: "action_done", bot: "bot_1", action });
  while (world.time < action.until) {
    assert.ok(await world.step());
  }
  while (world.queue[0] && world.queue[0].at === action.until && world.queue[0].type === "action_done") {
    assert.ok(await world.step());
  }
}

test("奇异种子鉴定前置、巡林员叶琳培育剂兑换、世界树种植与无限升阶加成", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 100_000;
  bot.energy = 100;

  // 未种植时渲染态不得暴露 stage，避免前端提前画出世界树
  const beforeRender = toRenderWorld(world);
  assert.equal(beforeRender.townProjects.worldTree?.planted, false);
  assert.equal((beforeRender.townProjects.worldTree as { stage?: number }).stage, undefined);

  // 未鉴定奇异种子前：不可向叶琳兑换培育剂，也不可直接种树
  bot.bag.push(itemStack(catalogItem("strange_seed")!, 1));
  bot.bag.push(itemStack(catalogItem("quartz")!, 20));
  bot.bag.push(itemStack(catalogItem("wood")!, 99));

  const buyLocked = executeTool(ctxOf(world), "visit", { place: "叶琳家", action: "buy", count: 1 });
  assert.equal(buyLocked.ok, false);
  assert.match(String(buyLocked.error), /不能调配/);

  const plantLocked = executeTool(ctxOf(world), "visit", { place: "世界树", action: "build" });
  assert.equal(plantLocked.ok, false);
  assert.match(String(plantLocked.error), /鉴定/);

  // 翻新图书馆并鉴定奇异种子
  const tp = ensureTownProjects(world);
  tp.projects.rebuild_library.completedDay = 1;
  const appraiseRes = executeTool(ctxOf(world), "visit", { place: "图书馆", action: "appraise", item: "奇异种子" });
  assert.equal(appraiseRes.ok, true);

  // 到森林巡林员木屋向叶琳浏览并兑换 2 份树灵培育剂
  const browseYelin = executeTool(ctxOf(world), "visit", { place: "叶琳家", action: "browse" });
  assert.equal(browseYelin.ok, true);
  assert.match(String((browseYelin.可兑换素材 as { 解锁前提: string }).解锁前提), /已解锁/);

  const walletBeforeBuy = bot.wallet;
  const buyCatalyst = executeTool(ctxOf(world), "visit", { place: "叶琳家", action: "buy", count: 2 });
  assert.equal(buyCatalyst.ok, true);
  assert.equal(bot.wallet, walletBeforeBuy - CATALYST_EXCHANGE_COST.gold * 2);
  assert.equal(bot.bag.filter((i) => i.id === "world_tree_catalyst").reduce((s, i) => s + i.count, 0), 2);

  // 到森林中心种下奇异种子 -> 世界树 0 阶
  bot.position = { ...WORLD_TREE_POS };
  const plantOk = executeTool(ctxOf(world), "visit", { place: "世界树", action: "plant" });
  assert.equal(plantOk.ok, true);
  assert.equal(bot.bag.filter((i) => i.id === "strange_seed").reduce((s, i) => s + i.count, 0), 0);
  assert.equal(world.townProjects?.worldTree?.planted, true);
  assert.equal(world.townProjects?.worldTree?.stage, 0);
  assert.equal((toRenderWorld(world).townProjects.worldTree as { stage?: number }).stage, 0);
  assert.match(buildContext(bot, world), /森林世界树：0 阶/);

  // 准备培育全阶所需材料（验证 0 -> 1 -> 2 -> 3 -> 4 -> 5 无限升阶）
  bot.bag.push(itemStack(catalogItem("world_tree_catalyst")!, 20));
  bot.bag.push(itemStack(catalogItem("wood")!, 50));
  bot.bag.push(itemStack(catalogItem("pressurized_copper_bar")!, 10));
  bot.bag.push(itemStack(catalogItem("red_brick")!, 30));
  bot.bag.push(itemStack(catalogItem("root_dew")!, 10));
  bot.bag.push(itemStack(catalogItem("obsidian_alloy")!, 10));
  bot.bag.push(itemStack(catalogItem("world_tree_resin")!, 10));
  bot.bag.push(itemStack(catalogItem("lumen_gold_bar")!, 10));
  bot.bag.push(itemStack(catalogItem("lumen_feather")!, 10));

  for (let target = 1; target <= 5; target += 1) {
    bot.energy = 100;
    const expectedCost = worldTreeNurtureCost(target - 1);
    assert.equal(expectedCost.nextStage, target);
    const res = executeTool(ctxOf(world), "visit", { place: "世界树", action: target % 2 === 1 ? "upgrade" : "nurture" });
    assert.equal(res.ok, true);
    assert.equal(world.townProjects?.worldTree?.stage, target);
    if (target === 1) {
      // 1 阶尚不能进入中空树塔
      const gatherBlocked = executeTool(ctxOf(world), "visit", { place: "世界树", action: "gather", floor: 1 });
      assert.equal(gatherBlocked.ok, false);
    }
  }

  // 验证技能阶段与战斗属性线性增幅
  assert.deepEqual(worldTreeSkillsForStage(1), []);
  assert.equal(worldTreeSkillsForStage(2).length, 1);
  assert.equal(worldTreeSkillsForStage(4).length, 2);
  assert.equal(worldTreeSkillsForStage(6).length, 3);

  const baseStats = botCombatStats(bot, world.day, 0);
  const stage5Stats = botCombatStats(bot, world.day, 5);
  assert.equal(stage5Stats.atk - baseStats.atk, 15);
  assert.equal(stage5Stats.def - baseStats.def, 10);
  assert.equal(stage5Stats.agi - baseStats.agi, 5);
  assert.equal(stage5Stats.res - baseStats.res, 15);
  assert.equal((toRenderWorld(world).townProjects.worldTree as { stage?: number }).stage, 5);
});

test("中空塔三段生态、V7 怪物回放与掉落、4–6 阶铁匠工具/装备及存档兼容", async () => {
  // 检查 3 大生态区与 V7 期望的 9 个怪物 ID、BOSS ×3 掉落
  const monsterIds = new Set(WORLD_TREE_MONSTERS.map((m) => m.id));
  for (const id of [
    "root_serpent",
    "bog_mossling",
    "boss_tide_root",
    "obsidian_beetle",
    "spore_moth",
    "boss_ancient_stag",
    "cloud_falcon",
    "lumen_wisp",
    "boss_canopy_spirit",
  ]) {
    assert.ok(monsterIds.has(id), `缺少 V7 世界树怪物 ID: ${id}`);
  }
  assert.equal(worldTreeMaxFloorForStage(2), 4);
  assert.equal(worldTreeMaxFloorForStage(3), 8);
  assert.equal(worldTreeMaxFloorForStage(4), 12);
  assert.equal(worldTreeMaxFloorForStage(5), 15);
  assert.equal(worldTreeFloorDef(4)?.bossId, "boss_tide_root");
  assert.equal(worldTreeFloorDef(8)?.bossId, "boss_ancient_stag");
  assert.equal(worldTreeFloorDef(12)?.bossId, "boss_canopy_spirit");
  assert.equal(worldTreeFloorDef(13)?.zone, "世界树·云端树冠");

  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 500_000;
  bot.energy = 100;
  bot.hp = 100;
  bot.tools = { wateringCan: 4, hoe: 4, pickaxe: 4, fishingRod: 4 };
  bot.gear = { weaponLevel: 3, armorLevel: 3 };

  // 验证白石铁艺 4->7 工具（高压铜/黑曜合金/辉金）与 4->6 武器/护戒锻造
  const smithDoor = townPlaces().find((p) => p.id === "shop_blacksmith")!.door;
  bot.position = { map: "town", ...smithDoor };
  bot.bag = [
    itemStack(catalogItem("pressurized_copper_bar")!, 20),
    itemStack(catalogItem("obsidian_alloy")!, 20),
    itemStack(catalogItem("lumen_gold_bar")!, 20),
    itemStack(catalogItem("obsidian_core")!, 10),
    itemStack(catalogItem("root_dew")!, 10),
    itemStack(catalogItem("world_tree_resin")!, 10),
    itemStack(catalogItem("lumen_feather")!, 10),
    itemStack(catalogItem("cowhide")!, 5),
    itemStack(catalogItem("sheepskin")!, 5),
  ];

  // 镐子升满 7 级（辉金镐）
  for (const expectedLv of [5, 6, 7]) {
    const up = executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "pickaxe" });
    assert.equal(up.ok, true);
    assert.equal(toolLevel(bot, "pickaxe"), expectedLv);
  }
  assert.match(String(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "pickaxe" }).error), /7 级/);
  assert.ok(fieldWorkEnergy(1, 7) <= 1);

  // 武器与护戒升满 6 级（辉金圣剑 / 辉金穹顶戒）
  for (const expectedGear of [4, 5, 6]) {
    assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).ok, true);
    assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "ring" }).ok, true);
    assert.deepEqual(botGear(bot), { weaponLevel: expectedGear, armorLevel: expectedGear });
  }
  assert.match(String(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).error), /6 级/);

  // 激活世界树至第 5 阶（开放 1–15 层）并验证层数门槛与确定性推塔
  const tp = ensureTownProjects(world);
  tp.libraryAppraisals = ["strange_seed"];
  tp.worldTree = { planted: true, stage: 5, plantedDay: 1, totalNurtures: 5 };
  bot.position = { ...WORLD_TREE_POS };

  // 顺序解锁拦截（未通 1 层不可直跳 2 层）
  assert.equal(executeTool(ctxOf(world), "visit", { place: "世界树", action: "gather", floor: 2 }).ok, false);

  // 逐层开放并实测 F1（根窟）、F5（树心）、F12（树冠 BOSS）、F13（无限穹顶）
  for (const [floor, expectedZone] of [
    [1, "世界树·浸水根窟"],
    [5, "世界树·古木树心"],
    [12, "世界树·云端树冠"],
    [13, "世界树·云端树冠"],
  ] as const) {
    bot.hp = 100;
    bot.energy = 100;
    bot.maxTreeFloor = floor - 1;
    const expected = previewWorldTreeFloor(bot, floor, world.day, 5);
    assert.equal(expected.predictedVictory, true);
    const ctx = ctxOf(world);
    const climb = executeTool(ctx, "visit", { place: "世界树", action: "gather", floor });
    assert.equal(climb.ok, true);
    assert.equal(climb.预计扣血, expected.predictedHpLoss);
    const planned = ctx.plan.actions.at(-1)!;
    if (floor === 5) {
      // 旧版攀塔中途存档可能夹带同层矿洞的预演，不能据此发放掉落。
      planned.args!._preResolved = { report: { zone: "矿洞", floor, hpAfter: 1 } };
    }
    await finishAction(world, planned);

    assert.equal(bot.hp, expected.predictedHpAfter);
    assert.equal(bot.maxTreeFloor, floor);
    assert.equal(bot.lastMineReport?.floor, floor);
    assert.equal(bot.lastMineReport?.zone, expectedZone);
    assert.equal(bot.lastMineReport?.totalHpLost, expected.predictedHpLoss);
    assert.ok((bot.lastMineReport?.playback?.length ?? 0) > 0);
  }

  // 检查 F12 BOSS 掉落 3 份辉光晶羽、以及黑曜石/辉石掉落与图鉴解锁
  const f12Boss = previewWorldTreeFloor(bot, 12, world.day, 5).monsters.find((m) => m.isBoss);
  assert.equal(f12Boss?.id, "boss_canopy_spirit");
  assert.equal(f12Boss?.dropId, "lumen_feather");
  assert.equal(f12Boss?.dropCount, 3);
  assert.ok(bot.bag.some((i) => i.id === "obsidian_ore"));
  assert.ok(bot.bag.some((i) => i.id === "lumen_ore"));
  assert.ok(world.compendium?.discovered?.includes("obsidian_ore"));
  assert.ok(world.compendium?.discovered?.includes("lumen_ore"));

  // 镐级不足拦截校验（降回 5 级镐不可打 F9）
  bot.tools.pickaxe = 5;
  bot.hp = 100;
  bot.energy = 100;
  const lowPick = executeTool(ctxOf(world), "visit", { place: "世界树", action: "gather", floor: 9 });
  assert.equal(lowPick.ok, false);
  assert.match(String(lowPick.error), /6 级镐/);

  // 存档序列化/反序列化保留世界树与 maxTreeFloor
  const saved = serializeWorld(world);
  const loaded = deserializeWorld(saved);
  assert.deepEqual(loaded.townProjects?.worldTree, world.townProjects?.worldTree);
  assert.equal(loaded.bots.get("bot_1")?.maxTreeFloor, 13);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import {
  MINE_FLOORS,
  MINE_MONSTERS,
  botCombatStats,
  foodCombatBuff,
  mineFloorDef,
  previewMineFloor,
  simulateTowerBattle,
} from "../core/mine.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START, type Action } from "../types.ts";

const persona = {
  name: "塔战矿工",
  background: "专精装备锻造与料理备战的矿洞探索者",
  traits: ["谨慎"],
  speechStyle: "简练",
  likes: ["矿石"],
  dislikes: ["蛮干"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 16 }),
};

// Legacy floor saves have no generated expedition map.
const freshWorld = () => {
  const raw=makeWorld({botPersona:persona});
  delete raw.townLife.shallow;
  return new GameWorld(raw,options);
};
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

test("12 层 3 大生态区与下井前确定性战况预测完全一致", async () => {
  assert.equal(MINE_FLOORS.length, 12);
  assert.equal(mineFloorDef(4)?.bossId, "boss_crystal_golem");
  assert.equal(mineFloorDef(8)?.bossId, "boss_frost_crab");
  assert.equal(mineFloorDef(12)?.bossId, "boss_core_wyrm");

  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.position = { map: "mountain", x: 30, y: 12 };
  bot.tools!.pickaxe = 3;
  bot.gear = { weaponLevel: 2, armorLevel: 2 };
  bot.maxMineFloor = 4; // 可下第 5 层（幽蓝矿渊区入口）
  bot.hp = 100;
  bot.energy = 100;

  // 第 13 层越界拦截
  assert.equal(executeTool(ctxOf(world), "mine", { floor: 13 }).ok, false);
  // 跳层拦截（当前仅可下到 5 层）
  assert.equal(executeTool(ctxOf(world), "mine", { floor: 6 }).ok, false);

  const expected = previewMineFloor(bot, 5, world.day);
  const ctx = ctxOf(world);
  const res = executeTool(ctx, "mine", { floor: 5 });
  assert.equal(res.ok, true);
  assert.equal(res.预计扣血, expected.predictedHpLoss);
  assert.equal(res.预计出井血量, expected.predictedHpAfter);

  await finishAction(world, ctx.plan.actions.at(-1)!);
  assert.equal(bot.hp, expected.predictedHpAfter);
  assert.equal(bot.maxMineFloor, 5);
  assert.equal(bot.lastMineReport?.floor, 5);
  assert.equal(bot.lastMineReport?.zone, "幽蓝矿渊区");
  assert.equal(bot.lastMineReport?.totalHpLost, expected.predictedHpLoss);

  const f4Preview = previewMineFloor(bot, 4, world.day);
  assert.equal(f4Preview.monsters.find((m) => m.isBoss)?.dropId, "slime_gel");
  assert.equal(f4Preview.monsters.find((m) => m.isBoss)?.dropCount, 3);
  const f8Preview = previewMineFloor(bot, 8, world.day);
  assert.equal(f8Preview.monsters.find((m) => m.isBoss)?.dropId, "crystal_shard");
  assert.equal(f8Preview.monsters.find((m) => m.isBoss)?.dropCount, 3);
  const f12Preview = previewMineFloor(bot, 12, world.day);
  assert.equal(f12Preview.monsters.find((m) => m.isBoss)?.name, "海沟热泉鳗");
  assert.equal(f12Preview.monsters.find((m) => m.isBoss)?.dropId, "obsidian_core");
  assert.equal(f12Preview.monsters.find((m) => m.isBoss)?.dropCount, 3);
});

test("魔塔式确定性战斗机制：攻防敏抗、破甲斩/护戒壁垒/连击/石英回春与元素抗性", () => {
  const elementalMob = MINE_MONSTERS.find((m) => m.id === "azure_jelly")!;
  const bossMob = MINE_MONSTERS.find((m) => m.id === "boss_frost_crab")!;

  const lowStats = botCombatStats({ gear: { weaponLevel: 0, armorLevel: 0 }, maxMineFloor: 0 });
  const midStats = botCombatStats({ gear: { weaponLevel: 2, armorLevel: 2 }, maxMineFloor: 6 });
  const maxStats = botCombatStats({ gear: { weaponLevel: 3, armorLevel: 3 }, maxMineFloor: 11 });

  // 无确定性随机：相同输入重复运算结果完全一致
  const r1 = simulateTowerBattle(midStats, 100, elementalMob);
  const r2 = simulateTowerBattle(midStats, 100, elementalMob);
  assert.deepEqual(r1, r2);
  assert.ok(r1.won);
  assert.ok(r1.skillsTriggered.includes("护戒壁垒"));
  assert.ok(r1.skillsTriggered.includes("破甲斩"));

  // 装备与元素抗性越高，对高危元素怪/BOSS 损血越低且能触发连击与石英回春
  const lowVsBoss = simulateTowerBattle(lowStats, 100, bossMob);
  const maxVsBoss = simulateTowerBattle(maxStats, 100, bossMob);
  assert.equal(lowVsBoss.won, false);
  assert.equal(maxVsBoss.won, true);
  assert.ok(maxVsBoss.hpLost < 60);
  assert.ok(maxVsBoss.skillsTriggered.includes("连击"));
  assert.ok(maxVsBoss.skillsTriggered.includes("石英回春"));
});

test("自制料理赋予当日作战增益，明显降低第 12 层 BOSS 海沟热泉鳗战损", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.position = { map: "mountain", x: 30, y: 12 };
  bot.tools!.pickaxe = 3;
  bot.gear = { weaponLevel: 3, armorLevel: 3 };
  bot.maxMineFloor = 11;
  bot.hp = 100;
  bot.hunger = 50;
  bot.energy = 100;

  // 先测未吃料理前的 12 层预测损血
  const rawPreview = previewMineFloor(bot, 12, world.day);
  assert.ok(rawPreview.predictedVictory);

  // 吃下自制山谷丰收大餐激活当日作战增益
  const feast = itemStack(catalogItem("hearty_feast")!, 1);
  bot.bag.push(feast);
  const expectedBuff = foodCombatBuff("hearty_feast")!;
  const eatRes = executeTool(ctxOf(world), "eat", { item: "山谷丰收大餐" });
  assert.equal(eatRes.ok, true);
  assert.ok(eatRes.今日作战增益);
  assert.equal(bot.combatBuff?.day, world.day);
  assert.equal(bot.combatBuff?.atk, expectedBuff.atk);

  const buffedPreview = previewMineFloor(bot, 12, world.day);
  assert.ok(buffedPreview.predictedHpLoss < rawPreview.predictedHpLoss);
});

test("第 12 层 BOSS 首通掉落奇异种子（不重复掉落）、作战简报、播片快照与存读档", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.position = { map: "mountain", x: 30, y: 12 };
  bot.tools!.pickaxe = 3;
  bot.gear = { weaponLevel: 3, armorLevel: 3 };
  bot.maxMineFloor = 11;
  bot.hp = 100;
  bot.energy = 100;
  bot.bag.push(itemStack(catalogItem("hearty_feast")!, 1));
  assert.ok(executeTool(ctxOf(world), "eat", { item: "山谷丰收大餐" }).ok);

  // 首次通关第 12 层
  const ctx1 = ctxOf(world);
  assert.ok(executeTool(ctx1, "mine", { floor: 12 }).ok);
  await finishAction(world, ctx1.plan.actions.at(-1)!);
  assert.equal(bot.maxMineFloor, 12);
  assert.equal(bot.bag.filter((i) => i.id === "strange_seed").reduce((s, i) => s + i.count, 0), 1);
  assert.ok(bot.lastMineReport?.playback.some((step) => step.kind === "boss" && step.label.includes("海沟热泉鳗")));
  assert.ok(bot.lastMineReport?.playback.some((step) => step.kind === "exit"));

  // 上下文简报与前端解耦渲染快照均包含最新战况与播片步骤
  assert.match(buildContext(bot, world), /上次矿区行动/);
  const renderedBot = toRenderWorld(world).bots[0]!;
  assert.equal(renderedBot.minePlayback?.floor, 12);
  assert.ok((renderedBot.minePlayback?.playback.length ?? 0) >= 4);

  // 二次通关第 12 层不再重复掉落奇异种子
  bot.hp = 100;
  bot.energy = 100;
  const ctx2 = ctxOf(world);
  assert.ok(executeTool(ctx2, "mine", { floor: 12 }).ok);
  await finishAction(world, ctx2.plan.actions.at(-1)!);
  assert.equal(bot.bag.filter((i) => i.id === "strange_seed").reduce((s, i) => s + i.count, 0), 1);

  // 存档 / 读档保留 combatBuff 与 lastMineReport
  const restored = deserializeWorld(serializeWorld(world));
  const restoredBot = restored.bots.get("bot_1")!;
  assert.equal(restoredBot.maxMineFloor, 12);
  assert.equal(restoredBot.combatBuff?.day, world.day);
  assert.equal(restoredBot.lastMineReport?.floor, 12);
  assert.equal(restoredBot.lastMineReport?.playback.length, bot.lastMineReport?.playback.length);
  assert.equal(restored.time % 1440 >= DAY_START, true);
});

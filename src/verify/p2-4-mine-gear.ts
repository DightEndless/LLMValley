import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext, formatFarm, memoryLine } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { FARM_HOUSE_DOOR } from "../data/farm-map.ts";
import { makeWorld } from "../data/init-world.ts";
import { townPlaces } from "../data/town.ts";
import { recordToday } from "../core/memory.ts";
import { botGear, computeMineHpLoss } from "../core/mine.ts";
import { giveToNpc } from "../core/npcs.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, DAY_END, GameWorld, type WorldOptions } from "../core/world.ts";
import { DAY_START, type Action } from "../types.ts";

const persona = { name: "阿矿", background: "刚来到拉拉米山谷探索矿洞的居民", traits: [], speechStyle: "", likes: [], dislikes: [] };
const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 14 }),
};

// Legacy floor saves have no generated expedition map.
const freshWorld = () => {
  const raw=makeWorld({botPersona:persona});
  delete raw.townLife.shallow;
  return new GameWorld(raw,options);
};
const ctxOf = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });

async function finishAction(world: GameWorld, action: Action) {
  world.schedule({ at: action.until, type: "action_done", bot: "bot_1", action });
  while (world.time < action.until) {
    assert.ok(await world.step());
  }
  while (world.queue[0] && world.queue[0].at === action.until && world.queue[0].type === "action_done") {
    assert.ok(await world.step());
  }
}

async function advanceDay(world: GameWorld) {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("白石铁艺武器与护戒锻造、材料余额校验及危险扣血函数单调性", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const smithDoor = townPlaces().find((p) => p.id === "shop_blacksmith")!.door;
  bot.position = { map: "town", ...smithDoor };

  const browse = executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "browse" });
  assert.ok(browse.ok);
  assert.ok(Array.isArray(browse.工具) && Array.isArray(browse.配方));
  assert.equal((browse.装备配方 as unknown[]).length, 2);
  assert.match(String((browse.装备 as { 护戒: string }).护戒), /未佩戴/);

  // 传错 action="build" 时明确引导使用 action="upgrade"
  const wrongAction = executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "build", item: "铜护戒" });
  assert.equal(wrongAction.ok, false);
  assert.match(String(wrongAction.error), /action="upgrade"/);

  // 缺钱 / 缺材料不扣任何状态
  bot.wallet = 100;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).ok, false);
  bot.wallet = 5000;
  assert.equal(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).ok, false);
  assert.deepEqual(botGear(bot), { weaponLevel: 0, armorLevel: 0 });

  // 武器升满 3 级 & 护戒升满 3 级（兼容 ring / forge / legacy armor）
  bot.bag = [
    { id: "copper_bar", name: "铜锭", kind: "material", count: 4 },
    { id: "iron_bar", name: "铁锭", kind: "material", count: 12 },
    { id: "quartz", name: "石英", kind: "mineral", count: 4 },
  ];
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "ring" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "forge", item: "铁护戒" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "weapon" }).ok);
  assert.ok(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "armor" }).ok);
  assert.deepEqual(botGear(bot), { weaponLevel: 3, armorLevel: 3 });
  assert.match(String(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "ring" }).error), /需要 7000 G/);
  bot.wallet += 10000;
  assert.match(String(executeTool(ctxOf(world), "visit", { place: "白石铁艺", action: "upgrade", item: "ring" }).error), /高压铜锭/);
  assert.match(buildContext(bot, world), /精钢长剑（3级） · 护戒：石英护佑戒（3级）/);

  // 危险扣血函数随危险度上升、随装备减伤，最低保底每跳 2
  const nakedD4 = computeMineHpLoss(4, 0, 0, 60);
  const gearedD4 = computeMineHpLoss(4, 3, 3, 60);
  const lowDanger = computeMineHpLoss(1, 3, 3, 45);
  assert.ok(gearedD4.total < nakedD4.total);
  assert.equal(lowDanger.perTick, 2);
});

test("矿洞分层解锁、镐级门槛、安全带矿与昏迷救援、金矿冶炼及存档兼容", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.position = { map: "mountain", x: 18, y: 35 };

  // 兼容旧拒绝分支与逐层解锁/镐级门槛
  assert.equal(executeTool(ctxOf(world), "mine", { target_level: 1 }).ok, false);
  assert.match(String(executeTool(ctxOf(world), "mine", { floor: 2 }).error), /尚未解锁/);

  // 第 1 层安全下井：扣生命、带回铜矿与石头、解锁第 2 层
  bot.hp = 100;
  bot.energy = 100;
  const ctx1 = ctxOf(world);
  const delve1 = executeTool(ctx1, "mine", { floor: 1 });
  assert.ok(delve1.ok, String(delve1.error));
  await finishAction(world, ctx1.plan.actions.at(-1)!);
  assert.equal(bot.maxMineFloor, 1);
  assert.ok(bot.hp < 100 && bot.hp > 50);
  assert.equal(bot.bag.find((i) => i.id === "copper_ore")?.count, 6);
  assert.equal(bot.bag.find((i) => i.id === "stone")?.count, 8);

  // 解锁第 3 层需要 2 级镐
  bot.maxMineFloor = 2;
  assert.match(String(executeTool(ctxOf(world), "mine", { floor: 3 }).error), /2 级镐/);

  // 昏迷救援：低血无装下第 3 层导致 hp <= 0 -> 回农舍门口、扣 50 G、留 15 血、无新矿获、产生 crisis 事件
  bot.tools!.pickaxe = 2;
  bot.hp = 20;
  bot.wallet = 120;
  bot.energy = 100;
  bot.bag = [];
  const ctx3 = ctxOf(world);
  const delve3 = executeTool(ctx3, "mine", { floor: 3 });
  assert.ok(delve3.ok, String(delve3.error));
  await finishAction(world, ctx3.plan.actions.at(-1)!);
  assert.equal(bot.hp, 15);
  assert.equal(bot.wallet, 70);
  assert.deepEqual(bot.position, { map: "farm", ...FARM_HOUSE_DOOR });
  assert.equal(bot.bag.length, 0);
  assert.ok(world.events.some((ev) => ev.type === "mine_faint" && ev.category === "crisis"));

  // 金矿石熔炉冶炼金锭
  world.farm.machines = [{ id: "m_gold", kind: "furnace", location: "house" }];
  bot.bag = [{ id: "gold_ore", name: "金矿石", kind: "mineral", count: 5 }];
  assert.ok(executeTool(ctxOf(world), "craft", { action: "load", item: "金矿石" }).ok);
  await advanceDay(world);
  assert.ok(executeTool(ctxOf(world), "craft", { action: "collect" }).ok);
  assert.ok(bot.bag.some((i) => i.id === "gold_bar" && i.count === 1));

  // 存档读档兼容 gear 与 maxMineFloor
  bot.gear = { weaponLevel: 2, armorLevel: 1 };
  const saved = serializeWorld(world);
  const restored = deserializeWorld(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(restored.bots.get("bot_1")?.gear, { weaponLevel: 2, armorLevel: 1 });
  assert.equal(restored.bots.get("bot_1")?.maxMineFloor, 2);

  const legacy = structuredClone(saved);
  delete legacy.world.bots[0]!.gear;
  delete legacy.world.bots[0]!.maxMineFloor;
  const legacyBot = deserializeWorld(legacy).bots.get("bot_1")!;
  assert.deepEqual(botGear(legacyBot), { weaponLevel: 0, armorLevel: 0 });
  assert.equal(legacyBot.maxMineFloor, undefined);
});

test("实测回归：go 出货箱与储物箱别名、矿洞记忆无 undefined、craft(list) 只读、失败日志取进度时刻、农田无重复口径", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 1. go 支持出货箱、农场出货箱、农舍储物箱
  const goBin = executeTool(ctxOf(world), "go", { place: "出货箱" });
  assert.ok(goBin.ok, String(goBin.error));
  assert.equal(goBin.到达, "农场出货箱");
  const alreadyBin = executeTool(ctxOf(world), "go", { place: "农场出货箱" });
  assert.equal(alreadyBin.ok, true);
  assert.match(String(alreadyBin.提示), /已经在农场出货箱/);
  const goChest = executeTool(ctxOf(world), "go", { place: "农舍储物箱" });
  assert.ok(goChest.ok, String(goChest.error));
  assert.equal(goChest.到达, "农舍储物箱");

  // 2. 矿洞下井 memoryLine 不产生 undefined
  bot.position = { map: "mountain", x: 18, y: 35 };
  const mineCtx = ctxOf(world);
  const delve = executeTool(mineCtx, "mine", { floor: 1 });
  assert.ok(delve.ok, String(delve.error));
  const mLine = memoryLine(world, "mine", { floor: 1 }, delve, mineCtx.plan.cursor);
  assert.doesNotMatch(mLine, /undefined/);
  assert.match(mLine, /第 1 层/);

  // 3. 农田开垦落在北边田与东边田时，formatFarm 与 look 均不重复列出「已开垦 X/120」
  bot.position = { map: "farm", x: 25, y: 12 };
  assert.ok(executeTool(ctxOf(world), "till", { area: "北边田", count: 3 }).ok);
  assert.ok(executeTool(ctxOf(world), "till", { area: "东边田", count: 2 }).ok);
  const farmText = formatFarm(world);
  assert.match(farmText, /已开垦田块共 5 格/);
  assert.match(farmText, /预设区剩余未开垦空地（上方编号田块已包含落在预设区内的已耕格）/);
  assert.doesNotMatch(farmText, /（预设区）：已开垦/);
  assert.doesNotMatch(String(executeTool(ctxOf(world), "look", {}).你看到的), /预设区空地/);
  world.time = Math.max(world.time, ...world.resourceTimeline.map(c => c.effectiveAt));
  const lookRes = executeTool(ctxOf(world), "look", {});
  assert.match(String(lookRes.你看到的), /预设区空地（已含于上方编号田块）/);

  // 4. craft(list) 视作只读不写入记忆；同一轮后续时间点失败时 todayLog 记录 plan.cursor 而非唤醒起点 world.time
  const loopWorld = freshWorld();
  const loopBot = loopWorld.bots.get("bot_1")!;
  let turn = 0;
  const runner = makeAgentRunner({
    llm: async () => {
      turn++;
      if (turn === 1) {
        return {
          content: null,
          toolCalls: [
            { id: "c1", name: "craft", arguments: { action: "list" } },
            { id: "c2", name: "go", arguments: { place: "town" } },
            { id: "c3", name: "go", arguments: { place: "不存在的码头XYZ" } },
          ],
        };
      }
      return { content: "done", toolCalls: [{ id: "c4", name: "done", arguments: { summary: "ok" } }] };
    },
  });
  const plan = new ActionPlan(loopWorld.time, 180);
  await runner(loopBot, loopWorld, plan, {});
  assert.ok(!loopBot.memory.some((m) => m.text.includes("制作与机器操作")));
  assert.ok(plan.cursor > loopWorld.time);
  const failEntry = loopBot.todayLog?.find((line) => line.includes("尝试 go，没成"));
  assert.ok(failEntry, "expected failed go entry in todayLog");
  assert.ok(!failEntry.startsWith("06:00 "), `expected plan.cursor timestamp instead of wakeup world.time, got: ${failEntry}`);
});

test("排程软窗口顺延与跨地图路程透明：101 分钟动作在 100 分钟软余额内可顺延至 22:00 前，look 返回全局路程", async () => {
  // 1. look 从农场即可读取全局设施与跨图资源点路程
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const lookFarm = executeTool(ctxOf(world), "look", {});
  assert.ok(lookFarm.ok);
  assert.equal(typeof lookFarm.remainingUntilDayEnd, "number");
  assert.equal(typeof lookFarm.shipping_bin_minutes, "number");
  assert.equal(typeof lookFarm.house_chest_minutes, "number");
  assert.equal(typeof lookFarm.mine_entrance_minutes, "number");
  const remotes = lookFarm.remote_resources as Array<{ id: string; map: string; walk_minutes: number; work_minutes: number }>;
  assert.ok(Array.isArray(remotes) && remotes.length === 11);
  const copperRemote = remotes.find((r) => r.id === "copper_ledge")!;
  assert.equal(copperRemote.map, "mountain");
  assert.ok(copperRemote.walk_minutes > 0 && copperRemote.work_minutes === 30);

  // 2. 复现「铁匠铺去铜矿台地」剩余软预算刚好少 1 分钟时允许顺延最后一件动作并自然收尾
  const smithDoor = townPlaces().find((p) => p.id === "shop_blacksmith")!.door;
  bot.position = { map: "town", ...smithDoor };
  const totalNeed = (executeTool(ctxOf(world), "look", {}).remote_resources as typeof remotes)
    .find((r) => r.id === "copper_ledge")!.walk_minutes + 30;
  const softRemaining = totalNeed - 1;
  assert.ok(world.time + totalNeed <= DAY_END);

  let turn = 0;
  const runner = makeAgentRunner({
    llm: async () => {
      turn++;
      if (turn === 1) {
        return {
          content: null,
          toolCalls: [
            { id: "m1", name: "mine", arguments: { node: "copper_ledge" } },
            { id: "m2", name: "eat", arguments: { item: "面包" } },
          ],
        };
      }
      return { content: "unreachable", toolCalls: [] };
    },
  });
  const spillPlan = new ActionPlan(world.time, softRemaining, DAY_END);
  await runner(bot, world, spillPlan, {});
  assert.equal(turn, 1);
  assert.equal(spillPlan.actions.at(-1)?.type, "mine");
  assert.equal(spillPlan.cursor, world.time + totalNeed);
  assert.equal(spillPlan.remaining(), 0);
  assert.equal(spillPlan.hasBudget(1), false);
  // 顺延后的同轮第二件非零耗时动作不再被排入
  assert.ok(!spillPlan.actions.some((a) => a.type === "eat"));

  // 3. 距收工仅 50 分钟时，60 分钟长动作仍严格被拒；
  // 跨过软余量且撞上收工硬线时，提示真实剩余时间。
  const lateWorld = freshWorld();
  const lateBot = lateWorld.bots.get("bot_1")!;
  lateWorld.time = DAY_END - 50;
  const latePlan = new ActionPlan(lateWorld.time, 50, DAY_END);
  const lateRes = executeTool({ world: lateWorld, bot: lateBot, plan: latePlan }, "fish", { spot: "sea_pier" });
  assert.equal(lateRes.ok, false);
  assert.match(String(lateRes.error), /本轮只剩 50 分钟/);

  const hardWallWorld = freshWorld();
  const hardWallBot = hardWallWorld.bots.get("bot_1")!;
  const carpenterDoor = townPlaces().find((p) => p.id === "shop_carpenter")!.door;
  hardWallBot.position = { map: "town", ...carpenterDoor };
  const hardStart = DAY_END - 111 - 88;
  hardWallWorld.time = hardStart;
  const hardPlan = new ActionPlan(hardStart, 180, DAY_END);
  hardPlan.push({ type: "idle", minutes: 88, desc: "模拟前序行动" }); // 软余 92, 距收工 111
  const hardRes = executeTool({ world: hardWallWorld, bot: hardWallBot, plan: hardPlan }, "fish", { spot: "林荫栈桥" });
  assert.equal(hardRes.ok, false);
  assert.match(String(hardRes.error), /距 23:59 收工只剩 111 分钟/);
});

test("3天实测细节回归：送礼精准匹配台词、下矿提示先收尾、todayLog按时间保序、go支持资源点与钓点、蕨菜风干成品", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 1. 送叶琳野浆果优先触发野浆果台词而非野蘑菇台词
  const yelin = world.npcs.get("npc_16")!;
  const berry = { id: "wild_berry", name: "野浆果", kind: "forage" as const, count: 1 };
  bot.bag.push(berry);
  const giftRes = giveToNpc(world, yelin, bot, berry);
  assert.ok(giftRes.ok);
  assert.ok(giftRes.line);
  assert.match(giftRes.line, /野浆果/);

  // 2. 下矿洞返回值明确提醒先结束本轮 done 等出井后再解锁下一层
  bot.position = { map: "mountain", x: 18, y: 35 };
  const delveRes = executeTool(ctxOf(world), "mine", { floor: 1 });
  assert.ok(delveRes.ok);
  assert.match(String(delveRes.结果), /先调用 done 结束本轮/);

  // 3. todayLog 按 HH:MM 时钟排序，不因思考期先记失败、action_done 后落盘而倒挂
  recordToday(bot, 9 * 60 + 42, "尝试 visit，没成");
  recordToday(bot, 7 * 60 + 2, "收取了加工成品");
  assert.equal(bot.todayLog?.[0], "07:02 收取了加工成品");
  assert.equal(bot.todayLog?.[1], "09:42 尝试 visit，没成");

  // 4. go 支持资源点与钓点名
  const goTimber = executeTool(ctxOf(world), "go", { place: "倒木林地" });
  assert.ok(goTimber.ok, String(goTimber.error));
  assert.equal(goTimber.到达, "倒木林地");
  const goPier = executeTool(ctxOf(world), "go", { place: "林荫栈桥" });
  assert.ok(goPier.ok, String(goPier.error));
  assert.equal(goPier.到达, "林荫栈桥");

  // 5. 烘干架投入蕨菜产出风干蕨菜而非风干菌菇
  world.farm.machines = [{ id: "m_rack", kind: "drying_rack", location: "house" }];
  bot.position = { map: "house", x: 13, y: 2 };
  bot.bag = [{ id: "wild_fern", name: "蕨菜", kind: "forage", count: 1 }];
  const loadRes = executeTool(ctxOf(world), "craft", { action: "load", item: "蕨菜" });
  assert.ok(loadRes.ok, String(loadRes.error));
  assert.equal(loadRes.预计成品, "风干蕨菜×1");
  await advanceDay(world);
  assert.ok(executeTool(ctxOf(world), "craft", { action: "collect" }).ok);
  assert.ok(bot.bag.some((i) => i.id === "dried_fern" && i.count === 1));
});

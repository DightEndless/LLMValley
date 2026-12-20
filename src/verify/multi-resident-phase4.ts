import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { bagCapacity } from "../core/inventory.ts";
import { MINE_ENTRANCE_POS, mineFloorDef } from "../core/mine.ts";
import { distributePartyLootRoundRobin } from "../core/party-expedition.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { sharedActivitiesFor } from "../core/shared-activities.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { WORLD_TREE_POS, ensureWorldTree, worldTreeFloorDef } from "../core/world-tree.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DEFAULT_TOOL_LEVELS } from "../core/tool-levels.ts";
import type { Bot, SharedActivity } from "../types.ts";

const makePersona = (name: string) => ({
  name,
  background: `${name}住在拉拉米山谷`,
  traits: ["勇敢"],
  speechStyle: "简短",
  likes: ["矿石"],
  dislikes: [],
});

const silentOpts: WorldOptions = {
  agent: async () => ({ nextWakeIn: 720 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
  lookaheadMinutes: 0,
};

function freshParty(count = 2): [GameWorld, Bot[]] {
  const data = makeWorld({ botPersona: makePersona("甲") });
  data.queue = [];
  data.npcs.clear();
  const names = ["甲", "乙", "丙", "丁", "戊"];
  for (let i = 2; i <= count; i++) {
    const bot = makeBot({ id: `bot_${i}`, persona: makePersona(names[i - 1] ?? `居${i}`) });
    data.bots.set(bot.id, bot);
  }
  const world = new GameWorld(data, silentOpts);
  const list = [...world.bots.values()];
  for (const bot of list) {
    bot.position = { ...MINE_ENTRANCE_POS };
    bot.bag = [];
    bot.energy = 100;
    bot.hp = 100;
  }
  return [world, list];
}

function cmd(world: GameWorld, bot: Bot, args: Record<string, unknown>, expectOk = true) {
  const res = executeTool({ world, bot, plan: new ActionPlan(world.time, 240) }, "shared_activity", args);
  assert.equal(res.ok, expectOk, JSON.stringify(res));
  return res;
}

function agree(world: GameWorld, activity: SharedActivity): void {
  for (const id of activity.participants) {
    if (activity.responses[id]?.status !== "accepted") {
      cmd(world, world.bots.get(id)!, { action: "accept", id: activity.id, revision: activity.revision });
    }
  }
  assert.equal(activity.status, "accepted");
  cmd(world, world.bots.get(activity.proposerId)!, { action: "schedule", id: activity.id, revision: activity.revision });
  assert.equal(activity.status, "scheduled");
}

async function through(world: GameWorld, targetTime: number): Promise<void> {
  world.schedule({ type: "weather_change", at: targetTime, weather: { ...world.weather } });
  let steps = 0;
  while (world.queue[0] && world.queue[0].at <= targetTime) {
    assert.ok(++steps < 3000, "事件循环超限");
    await world.step();
  }
}

function schedulePlan(world: GameWorld, bot: Bot, plan: ActionPlan): void {
  for (const action of plan.actions) {
    action.position ??= { ...bot.position };
    world.schedule({ type: "action_done", bot: bot.id, at: action.until, action });
  }
}

function countAllItems(bots: readonly Bot[], world: GameWorld): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (id: string, n: number) => counts.set(id, (counts.get(id) ?? 0) + n);
  for (const b of bots) {
    for (const item of b.bag) add(item.id, item.count);
  }
  for (const mail of world.mailbox) {
    if (mail.claimed || !mail.items) continue;
    for (const item of mail.items) add(item.id, item.count);
  }
  return counts;
}

test("阶段四-1：双人矿洞结伴探险验证入口核验、缺席不扣资源、单人提示、共享遭遇与掉落总量严格守恒", async () => {
  const [world, [a, b]] = freshParty(2);
  a!.gear = { weaponLevel: 2, armorLevel: 2 };
  b!.gear = { weaponLevel: 2, armorLevel: 2 };
  a!.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 2 };
  b!.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 2 };

  cmd(world, a!, {
    action: "propose",
    kind: "expedition",
    site: "mine",
    floor: 1,
    title: "矿洞一层结伴探险",
    participants: [a!.id, b!.id],
    starts_at: world.time,
    ends_at: world.time + 120,
  });
  const exp = world.townLife.sharedActivities!.at(-1)!;
  agree(world, exp);
  await through(world, world.time);
  assert.equal(exp.status, "active");

  // 乙尚未到场时，甲尝试结伴出发：默认拒绝并提示可等待、单走或取消，且绝不扣乙体力
  b!.position = { map: "farm", x: 22, y: 12 };
  const aloneTry = executeTool({ world, bot: a!, plan: new ActionPlan(world.time, 180) }, "mine", {
    floor: 1,
    activity_id: exp.id,
  });
  assert.equal(aloneTry.ok, false);
  assert.match(String(aloneTry.error), /只有你一人/);
  assert.equal(b!.energy, 100, "缺席队员不得扣体力");
  assert.equal(a!.energy, 100, "未出发时不扣体力");

  // 乙赶到入口，甲发起结伴出发
  b!.position = { ...MINE_ENTRANCE_POS };
  b!.hunger = 0;
  const planA = new ActionPlan(world.time, 180);
  const departRes = executeTool({ world, bot: a!, plan: planA }, "mine", { floor: 1, activity_id: exp.id });
  assert.equal(departRes.ok, true, JSON.stringify(departRes));
  assert.equal(departRes.结伴探险, true);
  schedulePlan(world, a!, planA);
  const def1 = mineFloorDef(1)!;
  assert.equal(a!.energy, 100 - def1.energy * 0.9);
  assert.equal(b!.energy, 100 - def1.energy * 1.5);

  await through(world, planA.actions.at(-1)!.until);

  // 两人看到完全相同的遭遇、胜负、共享 expeditionId 和回放时间线
  assert.ok(a!.lastMineReport && b!.lastMineReport);
  assert.equal(a!.lastMineReport.expeditionId, b!.lastMineReport.expeditionId);
  assert.deepEqual(a!.lastMineReport.encounters, b!.lastMineReport.encounters);
  assert.deepEqual(a!.lastMineReport.playback, b!.lastMineReport.playback);
  assert.equal(a!.lastMineReport.partyMembers?.length, 2);
  assert.equal(a!.maxMineFloor, 1);
  assert.equal(b!.maxMineFloor, 1);
  assert.equal(sharedActivitiesFor(world, a!.id).find((x) => x.id === exp.id)?.status, "completed");

  // 严格验证掉落总量守恒：两人分得总计 === 1 份该层基础掉落 + 1 份击败怪物掉落（绝不乘以 2）
  const expected = new Map<string, number>();
  for (const l of def1.loot) expected.set(l.id, (expected.get(l.id) ?? 0) + l.count);
  for (const enc of a!.lastMineReport.encounters) {
    if (!enc.won || !enc.drop) continue;
    const [name, cntStr] = enc.drop.split("×");
    const cnt = Number(cntStr);
    // 匹配掉落物 ID
    const cat = ["slime_gel", "crystal_shard", "obsidian_core"].find((id) => catalogItem(id)?.name === name);
    assert.ok(cat, `未知掉落名: ${name}`);
    expected.set(cat!, (expected.get(cat!) ?? 0) + cnt);
  }
  const actual = countAllItems([a!, b!], world);
  assert.deepEqual([...actual.entries()].sort(), [...expected.entries()].sort(), "双人掉落总量必须严格守恒为 1 份");

  // 前端导出从任意队员视角均可读取完整多人战报
  const render = toRenderWorld(world);
  assert.equal(render.bots[0]?.minePlayback?.expeditionId, render.bots[1]?.minePlayback?.expeditionId);
  assert.equal(render.bots[0]?.minePlayback?.partyMembers?.length, 2);
});

test("阶段四-2：战中昏迷遇存活队友战后以 1 HP 站起、全员团灭才送回急救、满包溢出进邮箱与存读档不重结", async () => {
  const [world, [a, b]] = freshParty(2);
  // 场景 A：甲高配存活、背包装满（测溢箱进个人邮箱），乙低血脆皮在第 8 层战斗中昏迷但战后由甲扶起以 1 HP 站起
  a!.gear = { weaponLevel: 4, armorLevel: 5 };
  a!.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 4 };
  a!.maxMineFloor = 7;
  a!.hp = 100;
  for (let i = 0; i < bagCapacity(a!); i++) {
    a!.bag.push({ id: `filler_${i}`, name: `杂物${i}`, kind: "forage", count: 1 });
  }
  b!.gear = { weaponLevel: 0, armorLevel: 0 };
  b!.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 4 };
  b!.maxMineFloor = 7;
  b!.hp = 10;
  b!.wallet = 100;

  cmd(world, a!, {
    action: "propose",
    kind: "expedition",
    site: "mine",
    floor: 8,
    title: "八层险境协作",
    participants: [a!.id, b!.id],
    starts_at: world.time,
    ends_at: world.time + 150,
  });
  const exp = world.townLife.sharedActivities!.at(-1)!;
  agree(world, exp);
  await through(world, world.time);

  const planA = new ActionPlan(world.time, 200);
  const res = executeTool({ world, bot: a!, plan: planA }, "mine", { floor: 8, activity_id: exp.id });
  assert.equal(res.ok, true, JSON.stringify(res));
  schedulePlan(world, a!, planA);
  const endAt = planA.actions.at(-1)!.until;

  // 在结算前做一次完整存读档，再推进过结束时刻（两人都有 action_done，但只允许结算一次）
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), silentOpts);
  await through(reloaded, endAt + 1);

  const ra = reloaded.bots.get("bot_1")!;
  const rb = reloaded.bots.get("bot_2")!;
  assert.ok(ra.lastMineReport && rb.lastMineReport);
  assert.equal(ra.lastMineReport.expeditionId, rb.lastMineReport.expeditionId);
  assert.equal(ra.lastMineReport.victory, true, "存活队友应通关");
  assert.equal(rb.lastMineReport.victory, true, "战中昏迷队员在存活队友打赢后以 1 HP 站起并随队撤离");
  assert.equal(rb.hp, 1, "有队友存活时战中昏迷者战后应以 1 HP 站起");
  assert.equal(rb.wallet, 100, "由队友扶起不应扣 50G 急救费");
  assert.equal(rb.position.map, "mountain", "由队友扶起不应被送回农舍");
  assert.equal(
    reloaded.mailbox.some((m) => m.recipient === rb.id && m.fromId === "npc_18"),
    false,
    "由队友扶起不应发温蒂晕倒急救信",
  );
  const rbMemberMeta = rb.lastMineReport.partyMembers?.find((m) => m.botId === rb.id);
  assert.equal(rbMemberMeta?.revivedByTeammate, true);
  assert.equal(rbMemberMeta?.fainted, undefined);
  assert.ok(
    rb.lastMineReport.playback.some((s) => s.downedIds?.includes(rb.id)),
    "回放应保留战斗中昏迷倒下瞬间",
  );
  assert.ok(
    rb.lastMineReport.playback.some((s) => s.label === "队友搀扶起身" && s.memberHpDeltas?.[rb.id] === 1),
    "回放应包含战后队友搀扶以 +1 HP 起身步骤",
  );
  assert.ok(reloaded.mailbox.some((m) => m.recipient === ra.id && (m.items?.length ?? 0) > 0), "满包存活队员战利品安全寄存个人邮箱");
  assert.equal(reloaded.events.filter((e) => e.type === "mine_delve").length, 1, "共享探险事件只写一次");

  // 场景 B：全员团灭（无任何存活队友）-> 两人都走昏迷送回农舍与急救扣费流程
  const [wipeWorld, [wa, wb]] = freshParty(2);
  for (const bot of [wa!, wb!]) {
    bot.gear = { weaponLevel: 0, armorLevel: 0 };
    bot.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 4 };
    bot.maxMineFloor = 7;
    bot.hp = 10;
    bot.wallet = 100;
  }
  cmd(wipeWorld, wa!, {
    action: "propose",
    kind: "expedition",
    site: "mine",
    floor: 8,
    title: "八层全员团灭测试",
    participants: [wa!.id, wb!.id],
    starts_at: wipeWorld.time,
    ends_at: wipeWorld.time + 150,
  });
  const wipeExp = wipeWorld.townLife.sharedActivities!.at(-1)!;
  agree(wipeWorld, wipeExp);
  await through(wipeWorld, wipeWorld.time);
  const wipePlan = new ActionPlan(wipeWorld.time, 200);
  assert.equal(executeTool({ world: wipeWorld, bot: wa!, plan: wipePlan }, "mine", { floor: 8, activity_id: wipeExp.id }).ok, true);
  schedulePlan(wipeWorld, wa!, wipePlan);
  await through(wipeWorld, wipePlan.actions.at(-1)!.until + 1);

  for (const bot of [wa!, wb!]) {
    assert.equal(bot.lastMineReport?.victory, false, "全员团灭应判定失败");
    assert.equal(bot.hp, 15, "团灭成员送回农舍恢复至 15 HP");
    assert.equal(bot.wallet, 50, "团灭成员各扣 50 G 救治费");
    assert.equal(bot.position.map, "farm");
    assert.ok(wipeWorld.mailbox.some((m) => m.recipient === bot.id && m.fromId === "npc_18"));
  }
});

test("阶段四-3：12 层唯一奇异种子全镇仅产一颗不复制、5 人超上限被拒、按件轮流分纯函数守恒", async () => {
  // 纯函数验证轮流分配严格守恒
  const split = distributePartyLootRoundRobin(
    [itemStack(catalogItem("copper_ore")!, 5), itemStack(catalogItem("quartz")!, 2)],
    ["bot_1", "bot_2", "bot_3"],
  );
  const totalCopper = [...split.values()].flat().filter((i) => i.id === "copper_ore").reduce((s, i) => s + i.count, 0);
  const totalQuartz = [...split.values()].flat().filter((i) => i.id === "quartz").reduce((s, i) => s + i.count, 0);
  assert.equal(totalCopper, 5);
  assert.equal(totalQuartz, 2);

  // 5 人超过 2–4 人探险上限应拒绝
  const [fiveWorld, fiveBots] = freshParty(5);
  cmd(fiveWorld, fiveBots[0]!, {
    action: "propose",
    kind: "expedition",
    site: "mine",
    floor: 1,
    title: "五人超员探险",
    participants: fiveBots.map((b) => b.id),
    starts_at: fiveWorld.time,
    ends_at: fiveWorld.time + 120,
  }, false);

  // 2 人通关矿洞第 12 层：全镇仅产生 1 颗奇异种子，绝不复制给两人
  const [world, [a, b]] = freshParty(2);
  for (const bot of [a!, b!]) {
    bot.gear = { weaponLevel: 6, armorLevel: 6 };
    bot.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 6 };
    bot.maxMineFloor = 11;
    bot.hp = 100;
  }
  cmd(world, a!, {
    action: "propose",
    kind: "expedition",
    site: "mine",
    floor: 12,
    title: "深海热泉穴双人决战",
    participants: [a!.id, b!.id],
    starts_at: world.time,
    ends_at: world.time + 150,
  });
  const exp = world.townLife.sharedActivities!.at(-1)!;
  agree(world, exp);
  await through(world, world.time);

  const planA = new ActionPlan(world.time, 200);
  const res = executeTool({ world, bot: a!, plan: planA }, "mine", { floor: 12, activity_id: exp.id });
  assert.equal(res.ok, true, JSON.stringify(res));
  schedulePlan(world, a!, planA);
  await through(world, planA.actions.at(-1)!.until);

  const seedCount = countAllItems([a!, b!], world).get("strange_seed") ?? 0;
  assert.equal(seedCount, 1, "12 层唯一物品奇异种子不得因 2 人结伴被复制");
  assert.equal(a!.maxMineFloor, 12);
  assert.equal(b!.maxMineFloor, 12);
});

test("阶段四-4：世界树中空塔结伴攀登（3 人）与单人路径兼容、缺席队友无进度且掉落总量守恒", async () => {
  const [world, [a, b, c]] = freshParty(3);
  const wt = ensureWorldTree(world);
  wt.planted = true;
  wt.stage = 3; // 开放 F1–8
  for (const bot of [a!, b!, c!]) {
    bot.position = { ...WORLD_TREE_POS };
    bot.gear = { weaponLevel: 5, armorLevel: 5 };
    bot.tools = { ...DEFAULT_TOOL_LEVELS, pickaxe: 5 };
    bot.hp = 100;
    bot.energy = 100;
  }
  // 丙缺席（不在世界树入口），甲乙到场出发
  cmd(world, a!, {
    action: "propose",
    kind: "expedition",
    site: "world_tree",
    floor: 1,
    title: "世界树一层三人约定",
    participants: [a!.id, b!.id, c!.id],
    starts_at: world.time,
    ends_at: world.time + 150,
  });
  const exp = world.townLife.sharedActivities!.at(-1)!;
  agree(world, exp);
  await through(world, world.time);

  c!.position = { map: "farm", x: 22, y: 12 }; // 丙缺席
  const planA = new ActionPlan(world.time, 200);
  const res = executeTool({ world, bot: a!, plan: planA }, "visit", {
    place: "世界树",
    action: "gather",
    floor: 1,
    activity_id: exp.id,
  });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal((res.出发队员 as Array<unknown>).length, 2);
  assert.equal((res.未出发队员 as Array<unknown>).length, 1);
  schedulePlan(world, a!, planA);
  await through(world, planA.actions.at(-1)!.until);

  assert.equal(a!.maxTreeFloor, 1);
  assert.equal(b!.maxTreeFloor, 1);
  assert.equal(c!.maxTreeFloor ?? 0, 0, "缺席队员不获得世界树楼层进度");
  assert.equal(c!.energy, 100, "缺席队员不扣体力");
  assert.equal(c!.lastMineReport, undefined, "缺席队员不获得本次探险战报");
  assert.equal(a!.lastMineReport?.expeditionId, b!.lastMineReport?.expeditionId);
  assert.equal(a!.lastMineReport?.site, "world_tree");

  // 验证世界树掉落总量严格守恒
  const wtDef1 = worldTreeFloorDef(1)!;
  const expected = new Map<string, number>();
  for (const l of wtDef1.loot) expected.set(l.id, (expected.get(l.id) ?? 0) + l.count);
  for (const enc of a!.lastMineReport!.encounters) {
    if (!enc.won || !enc.drop) continue;
    const [name, cntStr] = enc.drop.split("×");
    const cat = ["root_dew", "world_tree_resin", "lumen_feather"].find((id) => catalogItem(id)?.name === name);
    assert.ok(cat, `未知树塔掉落名: ${name}`);
    expected.set(cat!, (expected.get(cat!) ?? 0) + Number(cntStr));
  }
  const actual = countAllItems([a!, b!, c!], world);
  assert.deepEqual([...actual.entries()].sort(), [...expected.entries()].sort());

  // 单人矿洞路径依然完整可用（无 expeditionId / partyMembers）
  c!.position = { ...MINE_ENTRANCE_POS };
  const soloPlan = new ActionPlan(world.time, 180);
  const soloRes = executeTool({ world, bot: c!, plan: soloPlan }, "mine", { floor: 1 });
  assert.equal(soloRes.ok, true, JSON.stringify(soloRes));
  schedulePlan(world, c!, soloPlan);
  await through(world, soloPlan.actions.at(-1)!.until);
  const cReport = world.bots.get("bot_3")!.lastMineReport;
  assert.equal(c!.maxMineFloor, 1);
  assert.equal(cReport?.expeditionId, undefined);
  assert.equal(cReport?.partyMembers, undefined);
});

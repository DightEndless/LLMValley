import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { addItemsToBag, canAddItemsToBag, canAddToBag } from "../core/inventory.ts";
import { slaughterAnimal } from "../core/livestock.ts";
import { deliverLoot } from "../core/loot-delivery.ts";
import { claimMailboxAttachments, enqueueMail } from "../core/mailbox.ts";
import { resolveMineDelve } from "../core/mine.ts";
import { giveToNpc } from "../core/npcs.ts";
import { defaultBotResearch } from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { ensureWorldTree, WORLD_TREE_POS } from "../core/world-tree.ts";
import { chooseDream, dreamOptions } from "../core/tree-dream.ts";
import { makeWorld } from "../data/init-world.ts";
import { resourceItem } from "../data/items.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import type { Action, Item } from "../types.ts";

const options: WorldOptions = {
  agent: async () => { throw new Error("边界测试不应调用 Agent"); },
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};
function freshWorld() {
  const world = new GameWorld(makeWorld({ botPersona: {
    name: "边界测试", background: "离线测试", traits: [], speechStyle: "简洁", likes: [], dislikes: [],
  } }), options);
  world.queue = [];
  world.mailbox = [];
  world.bots.get("bot_1")!.bag = [];
  return world;
}
const fillers = (count: number): Item[] => Array.from({ length: count }, (_, i) => ({
  id: `filler_${i}`, name: `占格物${i}`, kind: "material", count: 99,
}));
const item = (id: string, count = 1): Item => resourceItem(id, count).item;
const label = (it: Item) => `${it.name}×${it.count}`;
function roundTrip(world: GameWorld) {
  const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world, 0)))), options);
  // 读档会补唤醒；本组只驱动真实 action_done，不运行无关生活决策。
  for (const bot of restored.bots.values()) restored.cancelWakeups(bot.id);
  return restored;
}
async function finishQueued(world: GameWorld, until: number) {
  while (world.queue[0] && world.queue[0].at <= until) assert.ok(await world.step());
  assert.equal(world.time, until);
}
async function complete(world: GameWorld, action: Action) {
  world.schedule({ type: "action_done", bot: "bot_1", at: action.until, action });
  await finishQueued(world, action.until);
}
function exploreAction(world: GameWorld, floor: number): Action {
  return new ActionPlan(world.time).push({
    type: "mine", minutes: 30, args: { floor },
  });
}
function countItems(items: readonly Item[]) {
  const counts: Record<string, number> = {};
  for (const it of items) counts[it.id] = (counts[it.id] ?? 0) + it.count;
  return counts;
}

test("整批入包：两种产物争同一空格，校验和提交失败都不部分修改", () => {
  const bot = freshWorld().bots.get("bot_1")!;
  bot.bag = fillers(15);
  const outputs = [item("copper_ore"), item("stone")];
  assert.ok(outputs.every((it) => canAddToBag(bot, it)), "独立单项检查均通过但整批不应通过");
  const originalBag = bot.bag;
  const before = structuredClone(bot.bag);
  assert.equal(canAddItemsToBag(bot, outputs), false);
  assert.equal(addItemsToBag(bot, outputs), false);
  assert.equal(bot.bag, originalBag);
  assert.deepEqual(bot.bag, before);

  bot.bag = [item("copper_ore", 98), ...fillers(15)];
  const originalStack = bot.bag[0];
  assert.equal(canAddItemsToBag(bot, outputs), false);
  assert.equal(addItemsToBag(bot, outputs), false);
  assert.equal(bot.bag[0], originalStack);
  assert.equal(originalStack!.count, 98, "模拟阶段已合并的铜矿也必须回滚");
});

test("整批入包精确遵守 99 拆堆、品质、归属和全部堆叠元数据", () => {
  const bot = freshWorld().bots.get("bot_1")!;
  const ore = { ...item("copper_ore", 98), quality: 2, ownerId: bot.id, unitPrice: 7, nonSellable: true };
  bot.bag = [{ ...ore }];
  const outputs = [{ ...ore, count: 2 }, { ...ore, count: 98 }];
  const original = bot.bag;
  const inputs = structuredClone(outputs);
  assert.equal(canAddItemsToBag(bot, outputs, 1), false);
  assert.equal(addItemsToBag(bot, outputs, 1), false);
  assert.equal(canAddItemsToBag(bot, outputs, 2), true);
  assert.equal(bot.bag, original, "预检不能提交");
  assert.equal(addItemsToBag(bot, outputs, 2), true);
  assert.notEqual(bot.bag, original);
  assert.equal(original[0]!.count, 98, "成功提交也不能更改旧堆叠引用");
  assert.deepEqual(bot.bag, [{ ...ore, count: 99 }, { ...ore, count: 99 }]);
  assert.deepEqual(outputs, inputs);

  const mismatches: Partial<Item>[] = [
    { id: "iron_ore" }, { name: "不同名称" }, { kind: "material" }, { quality: 1 },
    { ownerId: "bot_2" }, { ownerId: undefined }, { unitPrice: 8 }, { nonSellable: false },
  ];
  for (const mismatch of mismatches) {
    bot.bag = [{ ...ore }];
    const before = structuredClone(bot.bag);
    assert.equal(canAddItemsToBag(bot, [{ ...ore, ...mismatch, count: 1 }], 1), false);
    assert.equal(addItemsToBag(bot, [{ ...ore, ...mismatch, count: 1 }], 1), false);
    assert.deepEqual(bot.bag, before);
  }
  for (const kind of ["tool", "equipment"] as const) {
    const gear: Item = { id: "test_gear", name: "测试装备", kind, count: 1 };
    bot.bag = [{ ...gear }];
    assert.equal(addItemsToBag(bot, [gear], 1), false, "工具和装备不合堆");
    assert.equal(addItemsToBag(bot, [gear], 2), true);
    assert.equal(bot.bag.length, 2);
  }
  bot.bag = [item("stone", 98)];
  assert.equal(addItemsToBag(bot, [{ ...item("stone"), quality: 0, unitPrice: 0, nonSellable: false }], 1), true);
  assert.equal(bot.bag[0]!.count, 99);
});

for (const container of ["bag", "chest", "storage"] as const) {
  test(`存档往返 ${container}：作物/种子保留元数据、旧名规范化、99 拆堆且超容量不丢物，非作物不变`, () => {
    const world = freshWorld();
    const bot = world.bots.get("bot_1")!;
    bot.bagCapacity = 1;
    // 超过默认箱容量；非作物仍只规范化名称，不合并或拆分旧堆。
    const gear: Item = { id: "test_gear", name: "测试装备", kind: "equipment", count: 1 };
    const inputs: Item[] = [
      ...fillers(36), { ...item("stone", 50), name: "旧石头" }, item("stone", 70),
      item("wood", 198), { ...gear }, { ...gear },
    ];
    const expected: Item[] = [
      ...fillers(36), item("stone", 50), item("stone", 70), item("wood", 198), { ...gear }, { ...gear },
    ];
    for (const kind of ["crop", "seed"] as const) {
      const base: Item = {
        id: "parsnip", name: kind === "crop" ? "防风草" : "防风草种子", kind, count: 98,
        quality: 2, unitPrice: 7, nonSellable: true, ownerId: bot.id,
      };
      const legacyName = kind === "crop" ? "Parsnip" : "Parsnip Seeds";
      const mismatches: Partial<Item>[] = [
        { quality: 1 }, { unitPrice: 8 }, { nonSellable: false }, { ownerId: "bot_2" },
      ];
      const variants = mismatches.map((mismatch) => ({ ...base, ...mismatch, count: 3 }));
      const unowned = { ...base, count: 4 };
      delete unowned.ownerId;
      inputs.push(
        { ...base, id: "24", name: legacyName }, { ...base, count: 2 },
        { ...base, id: "legacy_parsnip", name: legacyName },
        ...variants, unowned,
        { ...base, quality: 5, count: 99 }, { ...base, quality: 5, count: 99 },
        { ...base, quality: 4, count: 199 },
      );
      expected.push(
        { ...base, count: 99 }, { ...base, count: 99 }, ...variants, unowned,
        { ...base, quality: 5, count: 99 }, { ...base, quality: 5, count: 99 },
        { ...base, quality: 4, count: 99 }, { ...base, quality: 4, count: 99 },
        { ...base, quality: 4, count: 1 },
      );
    }
    if (container === "bag") bot.bag = inputs;
    else world.farm[container] = inputs;
    const payload = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
    const before = structuredClone(payload);
    const restored = deserializeWorld(payload);
    const loaded = container === "bag" ? restored.bots.get(bot.id)!.bag : restored.farm[container]!;
    assert.deepEqual(loaded, expected, "逐堆验证元数据、数量及顺序，不能只比较总数");
    assert.deepEqual(payload, before, "读档不能修改传入的存档数据");
    assert.equal(restored.bots.get(bot.id)!.bagCapacity, 1);
    assert.ok(loaded.filter((it) => it.kind === "crop" || it.kind === "seed").every((it) => it.count <= 99));
    const reloaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(restored, 0))));
    assert.deepEqual(container === "bag" ? reloaded.bots.get(bot.id)!.bag : reloaded.farm[container], expected,
      "重复存读档仍保留两个 99 堆、全部元数据与非作物旧堆");
  });
}

test("邮箱整封原子领取：失败不发金币、不标已领、不吞副产物，重试仅领一次", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.bag = fillers(15);
  const attachments = [item("copper_ore"), item("stone")];
  const mail = enqueueMail(world, { day: world.day, fromId: "test", fromName: "测试", subject: "两件附件", body: "测试", items: attachments, gold: 50 });
  const before = structuredClone(bot.bag);
  const wallet = bot.wallet;
  assert.deepEqual(claimMailboxAttachments(world, bot), { claimedCount: 0, gold: 0, items: [], blockedCount: 1 });
  assert.deepEqual(bot.bag, before);
  assert.equal(bot.wallet, wallet);
  assert.equal(mail.claimed, false);
  assert.equal(mail.read, false);
  bot.bag.pop();
  assert.deepEqual(claimMailboxAttachments(world, bot), { claimedCount: 1, gold: 50, items: attachments.map(label), blockedCount: 0 });
  assert.equal(bot.wallet, wallet + 50);
  assert.equal(mail.claimed, true);
  assert.equal(mail.read, true);
  const claimedBag = structuredClone(bot.bag);
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 0);
  assert.deepEqual(bot.bag, claimedBag);
  assert.deepEqual(mail.items, attachments);
});

test("屠宰 99 满堆需要拆堆时，副产物占格不足不能删动物或部分入包", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  world.farmUpgrades.push("butcher_table");
  world.farm.animals = [{ id: "test_chicken", kind: "chicken", name: "测试鸡", housing: "coop", ageDays: 8, health: 100, fedToday: false, pettedToday: false }];
  bot.bag = [item("fresh_chicken", 99), ...fillers(14)];
  const before = structuredClone({ bag: bot.bag, animals: world.farm.animals, compendium: world.compendium });
  assert.equal(slaughterAnimal(world, bot, "test_chicken", 16).ok, false);
  assert.deepEqual({ bag: bot.bag, animals: world.farm.animals, compendium: world.compendium }, before);
  bot.bag.pop();
  assert.equal(slaughterAnimal(world, bot, "test_chicken", 16).ok, true);
  assert.equal(world.farm.animals.length, 0);
  assert.deepEqual(bot.bag.filter((it) => it.id === "fresh_chicken").map((it) => it.count), [99, 5]);
  assert.equal(bot.bag.find((it) => it.id === "chicken_bone")?.count, 1);
});

test("地表矿石与石头全批结算：旧版延迟动作满包回滚保留资源点；新版预入包中断无损回滚并支持别名", async () => {
  let world = freshWorld();
  let bot = world.bots.get("bot_1")!;
  const node = RESOURCE_NODES.find((n) => n.id === "copper_ledge")!;
  bot.position = { map: node.map, x: node.x, y: node.y };
  bot.tools!.pickaxe = 2;
  bot.research = defaultBotResearch();
  bot.research.mining = { level: 1, xp: 120 };
  bot.bag = fillers(14);
  const plan = new ActionPlan(world.time);
  assert.ok(executeTool({ world, bot, plan }, "mine", { target: node.id }).ok);
  const action = plan.actions.at(-1)!;
  assert.equal(action.target, node.id);
  assert.ok(world.usedResourceNodes.has(node.id));
  assert.equal(action.args?.preSettled, true);
  // 模拟旧存档在途动作（无 preSettled），且中途背包被占满
  delete action.args!.preSettled;
  delete action.args!.gatheredItems;
  world.schedule({ type: "action_done", bot: bot.id, action, at: action.until });
  bot.bag = fillers(15);
  world = roundTrip(world);
  bot = world.bots.get("bot_1")!;
  const loadedAction = world.queue.find((ev) => ev.type === "action_done")!;
  assert.equal(loadedAction.type, "action_done");
  const before = structuredClone(bot.bag);
  await finishQueued(world, action.until);
  assert.deepEqual(bot.bag, before);
  assert.equal(world.usedResourceNodes.has(node.id), false);
  assert.equal(bot.research!.mining.xp, 120);
  assert.deepEqual(world.compendium.discovered, []);
  assert.match(loadedAction.action.desc!, /背包已满.*未领取任何产物.*资源点保留/);

  // 重试新版预入包：先验证中断回滚，再验证正常结算不重复入包
  world = roundTrip(world);
  bot = world.bots.get("bot_1")!;
  bot.bag.pop();
  const interruptPlan = new ActionPlan(world.time);
  assert.ok(executeTool({ world, bot, plan: interruptPlan }, "mine", { target: node.id }).ok);
  const interruptedAction = interruptPlan.actions.at(-1)!;
  assert.equal(bot.bag.find((it) => it.id === "copper_ore")?.count, 8);
  interruptedAction.interrupted = true;
  await complete(world, interruptedAction);
  assert.equal(bot.bag.find((it) => it.id === "copper_ore"), undefined, "中断必须撤回预入包产物");
  assert.equal(bot.bag.find((it) => it.id === "stone"), undefined);
  assert.equal(world.usedResourceNodes.has(node.id), false, "中断必须释放资源点");
  assert.equal(bot.research!.mining.xp, 120);

  const retryPlan = new ActionPlan(world.time);
  assert.ok(executeTool({ world, bot, plan: retryPlan }, "mine", { target: node.id }).ok);
  await complete(world, retryPlan.actions.at(-1)!);
  assert.equal(bot.bag.find((it) => it.id === "copper_ore")?.count, 8, "(基础5+铜镐1)×研究1.25向上取整，且不重复入包");
  assert.equal(bot.bag.find((it) => it.id === "stone")?.count, 3);
  assert.equal(world.usedResourceNodes.has(node.id), true);
  assert.equal(bot.research!.mining.xp, 130);
  assert.match(retryPlan.actions.at(-1)!.desc!, /铜矿石×8、石头×3/);

  // 验证 clay_pit 别名与未知 notice_id 错误提示
  const clayNode = RESOURCE_NODES.find((n) => n.id === "clay_bank")!;
  bot.position = { map: clayNode.map, x: clayNode.x, y: clayNode.y };
  bot.bag = [];
  const aliasPlan = new ActionPlan(world.time);
  assert.ok(executeTool({ world, bot, plan: aliasPlan }, "mine", { node: "clay_pit" }).ok);
  assert.equal(aliasPlan.actions.at(-1)?.target, "clay_bank");

  (world.townProjects.discoveredProjects ??= []).push("rebuild_pier");
  const badNotice = executeTool(
    { world, bot, plan: new ActionPlan(world.time) },
    "visit",
    { place: "公告栏", action: "contribute", notice_id: "expand_wharf", item: "木材", count: 5 },
  );
  assert.equal(badNotice.ok, false);
  assert.match(String(badNotice.hint ?? ""), /rebuild_pier/);
});

test("逐项战利品交付混合入包/寄存，一次行动一封邮件并保留元数据", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.bag = [...fillers(15), item("stone", 97)];
  const outputs = [item("stone", 2), { ...item("copper_ore", 100), quality: 3, ownerId: bot.id, unitPrice: 17, nonSellable: true }, item("quartz")];
  const before = structuredClone(outputs);
  const result = deliverLoot(world, bot, outputs, "测试战利品");
  assert.deepEqual(result.bagged, outputs.slice(0, 1));
  assert.deepEqual(result.pending, outputs.slice(1));
  assert.deepEqual(result.gained, [label(outputs[0]!), ...outputs.slice(1).map((it) => `${label(it)}（农舍邮箱待领）`)]);
  assert.equal(world.mailbox.length, 1);
  assert.deepEqual(world.mailbox[0]!.items, outputs.slice(1));
  assert.match(result.message, /背包已满.*已寄存农舍邮箱，整理后领取/);
  assert.deepEqual(outputs, before);
  const restored = roundTrip(world);
  const restoredBot = restored.bots.get(bot.id)!;
  restoredBot.bag = [];
  assert.equal(claimMailboxAttachments(restored, restoredBot).claimedCount, 1);
  assert.deepEqual(restoredBot.bag, [{ ...outputs[1]!, count: 99 }, { ...outputs[1]!, count: 1 }, outputs[2]!]);
});

for (const outcome of ["撤离","复苏","战败"]) {
  test("年轮之梦满包读档领取："+outcome,()=>{
    const world=freshWorld(), bot=world.bots.get("bot_1")!;
    Object.assign(ensureWorldTree(world),{planted:true,stage:4});
    bot.position={...WORLD_TREE_POS};
    bot.bag=outcome==="复苏"?[...fillers(15),item("lumen_revive_elixir",2)]:fillers(16);
    assert.ok(chooseDream(world,bot,world.day+":enter"));
    const run=ensureWorldTree(world).dream!.run!;
    const p=run.players[bot.id]!;
    p.locked={root_dew:4};
    p.cargo={lumen_ore:8};
    if(outcome!=="撤离"){
      bot.hp=1;
      bot.gear={weaponLevel:0,armorLevel:0};
      run.paths[0]=[{name:"天穹之巅",enemy:"boss_canopy_spirit"}];
      const fight=dreamOptions(world,bot).find(o=>o.key.endsWith(":skip:0"));
      assert.ok(fight);
      assert.ok(chooseDream(world,bot,fight.key));
      if(outcome==="复苏"){
        assert.equal(bot.hp,50);
        assert.equal(bot.bag.at(-1)!.count,1);
        assert.equal(world.mailbox.length,0);
      }
    }
    if(outcome!=="战败") assert.ok(chooseDream(world,bot,dreamOptions(world,bot).find(o=>o.key.endsWith(":leave"))!.key));
    const saved=roundTrip(world), resident=saved.bots.get(bot.id)!;
    assert.equal(saved.mailbox.length,1);
    resident.bag=[];
    assert.equal(claimMailboxAttachments(saved,resident).claimedCount,1);
    assert.deepEqual(countItems(resident.bag),{root_dew:4,lumen_ore:outcome==="战败"?6:8});
    assert.equal(claimMailboxAttachments(saved,resident).claimedCount,0);
  });
}
test(`矿洞胜利满包产物全部寄存，可存档领取且稀有种子不重复`, async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const floor = 12;
  bot.gear = { weaponLevel: 6, armorLevel: 6 };
  bot.maxMineFloor = 11;
  const action = exploreAction(world, floor);
  bot.bag = fillers(16); // 已安排探索后背包才填满
  const expected = resolveMineDelve(structuredClone(bot), floor, world.day, action.until, false);
  assert.equal(expected.report.victory, true);
  await complete(world, action);
  assert.deepEqual(bot.bag, fillers(16));
  assert.equal(world.mailbox.length, 1);
  assert.deepEqual(world.mailbox[0]!.items, expected.lootItems);
  assert.deepEqual(bot.lastMineReport!.gained, expected.lootItems.map((it) => `${label(it)}（农舍邮箱待领）`));
  assert.equal(bot.lastMineReport!.playback.at(-1)!.kind, "exit");
  assert.equal(bot.hp, expected.report.hpAfter);
  assert.match(action.desc!, /背包已满.*已寄存农舍邮箱，整理后领取/);
  assert.equal(bot.lastMineReport!.summary, action.desc);
  assert.equal(bot.maxMineFloor, floor);

  const restored = roundTrip(world);
  const restoredBot = restored.bots.get(bot.id)!;
  {
    restoredBot.hp = 100;
    await complete(restored, exploreAction(restored, floor));
    assert.equal(restored.mailbox.length, 2);
    assert.equal(restored.mailbox.flatMap((mail) => mail.items ?? []).filter((it) => it.id === "strange_seed").length, 1);
    assert.ok(!restoredBot.lastMineReport!.gained.some((gain) => gain.includes(item("strange_seed").name)));
  }
  const pending = restored.mailbox.flatMap((mail) => mail.items ?? []);
  restoredBot.bag = [];
  const result = claimMailboxAttachments(restored, restoredBot);
  assert.equal(result.claimedCount, 2);
  assert.deepEqual(countItems(restoredBot.bag), countItems(pending));
  assert.equal(claimMailboxAttachments(restored, restoredBot).claimedCount, 0);
});

test(`矿洞被动复活撤离仍保存已击败敌人的满包掉落，不触发死亡罚金`, async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.hp = 50;
  bot.gear = { weaponLevel: 0, armorLevel: 0 };
  bot.maxMineFloor = 0;
  bot.position = { map: "mountain", x: 30, y: 11 };
  bot.bag = [...fillers(15), item("lumen_revive_elixir", 2)];
  const action = exploreAction(world, 4);
  const expected = resolveMineDelve(structuredClone(bot), 4, world.day, action.until, false);
  assert.equal(expected.report.victory, false);
  assert.equal(expected.revivedByElixir, true);
  assert.ok(expected.lootItems.length > 0);
  const wallet = bot.wallet;
  const position = { ...bot.position };
  await complete(world, action);
  assert.equal(bot.hp, 50);
  assert.equal(bot.wallet, wallet);
  assert.deepEqual(bot.position, position);
  assert.equal(bot.bag.at(-1)!.count, 1);
  assert.equal(world.mailbox.length, 1);
  assert.deepEqual(world.mailbox[0]!.items, expected.lootItems);
  assert.deepEqual(bot.lastMineReport!.gained, expected.lootItems.map((it) => `${label(it)}（农舍邮箱待领）`));
  assert.equal(bot.lastMineReport!.playback.at(-1)!.kind, "exit");
  assert.match(action.desc!, /复苏.*已寄存农舍邮箱/);
  bot.bag = [];
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 1);
  assert.deepEqual(bot.bag, expected.lootItems);
});

test(`矿洞无复活剂死亡仍按原契约救治，不能寄出未获得的产物`, async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.hp = 1;
  bot.bag = fillers(16);
  const wallet = bot.wallet;
  await complete(world, exploreAction(world, 4));
  assert.equal(bot.hp, 15);
  assert.equal(bot.wallet, wallet - 50);
  assert.equal(bot.position.map, "farm");
  assert.deepEqual(bot.bag, fillers(16));
  assert.deepEqual(bot.lastMineReport!.gained, []);
  assert.equal(world.mailbox.length, 1);
  assert.equal(world.mailbox[0]!.items, undefined, "仅有原急救便条");
});

test("生日满包回礼寄存后才记发放日，存档后再赠礼也仅发一次，评分/次数不变", () => {
  let world = freshWorld();
  let bot = world.bots.get("bot_1")!;
  let npc = world.npcs.get("npc_01")!;
  world.day = { spring: 0, summer: 28, autumn: 56, winter: 84 }[npc.birthday.season] + npc.birthday.day;
  world.season = npc.birthday.season;
  world.time = (world.day - 1) * 1440 + 360;
  bot.bag = [{ id: "garlic", name: "大蒜", kind: "crop", count: 3 }, ...fillers(15)];
  npc.friendship[bot.id] = 0;
  const first = giveToNpc(world, npc, bot, bot.bag[0]!);
  assert.equal(first.ok, true);
  assert.equal(first.delta, 45);
  assert.equal(first.giftsThisWeek, 1);
  assert.match(first.生日回礼!, /背包已满.*已寄存农舍邮箱/);
  assert.equal(npc.memoryCounters[bot.id]!.lastBirthdayRewardDay, world.day);
  assert.equal(world.mailbox.length, 1);
  assert.deepEqual(world.mailbox[0]!.items, [item("salt_croissant")]);
  assert.equal(bot.bag[0]!.count, 2);
  world = roundTrip(world);
  bot = world.bots.get("bot_1")!;
  npc = world.npcs.get("npc_01")!;
  const second = giveToNpc(world, npc, bot, bot.bag[0]!);
  assert.equal(second.ok, true);
  assert.equal(second.delta, 45);
  assert.equal(second.giftsThisWeek, 2);
  assert.equal(second.生日回礼, undefined);
  assert.equal(world.mailbox.length, 1);
  assert.equal(giveToNpc(world, npc, bot, bot.bag[0]!).ok, false);
  assert.equal(bot.bag[0]!.count, 1);
  bot.bag = [];
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 1);
  assert.deepEqual(bot.bag, [item("salt_croissant")]);
});

test("邮箱超过 60 封未领取附件不可丢失，软上限只清理已读已领信", () => {
  let world = freshWorld();
  for (let i = 0; i < 65; i++) {
    const mail = enqueueMail(world, { day: world.day, fromId: "test", fromName: "测试", subject: `附件${i}`, body: "保留", items: [item("stone")] });
    mail.read = i % 2 === 0;
  }
  assert.equal(world.mailbox.length, 65);
  assert.deepEqual(world.mailbox.map((mail) => mail.subject), Array.from({ length: 65 }, (_, i) => `附件${i}`));
  const readClaimed = enqueueMail(world, { day: world.day, fromId: "test", fromName: "测试", subject: "可清理", body: "已处理" });
  readClaimed.read = true;
  const unread = enqueueMail(world, { day: world.day, fromId: "test", fromName: "测试", subject: "未读保留", body: "请读" });
  assert.ok(!world.mailbox.includes(readClaimed));
  assert.ok(world.mailbox.includes(unread));
  assert.equal(world.mailbox.length, 66);
  world = roundTrip(world);
  assert.equal(world.mailbox.length, 66);
  const bot = world.bots.get("bot_1")!;
  bot.bag = [];
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 65);
  assert.deepEqual(bot.bag, [item("stone", 65)]);
  assert.equal(claimMailboxAttachments(world, bot).claimedCount, 0);
});

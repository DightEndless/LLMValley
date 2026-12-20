import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { compendiumEntriesByCategory, compendiumSummary } from "../core/compendium.ts";
import { activeCommissions, availableMail } from "../core/mailbox.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "博物手",
  background: "热衷记录《山谷图鉴》并替邻里跑腿的农夫",
  traits: ["热心"],
  speechStyle: "干脆",
  likes: ["图鉴"],
  dislikes: ["拖延"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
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

test("全存档共享《山谷图鉴》：5 大独立分类自动收录、多居民共享、里程碑奖金邮件与场景缺口", () => {
  const world = freshWorld();
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = makeBot({ id: "bot_2", persona: { ...persona, name: "助手" } });
  world.bots.set(bot2.id, bot2);

  // 1. 收获作物（crops）与收集蛋奶（livestock）分别归入独立分类且全存档共享
  const plot = { id: "nf_0", area: "north_field" as const, x: 20, y: 12, tilled: true, wateredToday: false, crop: { id: "parsnip", plantedAt: 0, stage: 4, daysWatered: 4 } };
  world.farm.plots = [plot];
  assert.ok(executeTool(ctxOf(world, "bot_1"), "harvest", { area: "north_field" }).ok);

  world.farmUpgrades.push("coop");
  world.farm.animals = [{
    id: "chicken_1",
    kind: "chicken",
    name: "母鸡1号",
    housing: "coop",
    ageDays: 3,
    health: 100,
    fedToday: false,
    pettedToday: false,
    readyProduce: itemStack(catalogItem("egg")!, 1),
  }];
  assert.ok(executeTool(ctxOf(world, "bot_2"), "visit", { place: "鸡舍", action: "gather" }).ok);

  // 再通过蛋黄酱机收成品（artisan_cooking）
  world.farmUpgrades.push("workshop");
  world.farm.machines = [{
    id: "m_mayo",
    kind: "mayo_maker",
    location: "workshop",
    job: { inputName: "农场鸡蛋", output: itemStack(catalogItem("mayonnaise")!, 1), readyDay: 1 },
  }];
  assert.ok(executeTool(ctxOf(world, "bot_1"), "craft", { action: "collect" }).ok);

  const summary1 = compendiumSummary(world);
  assert.equal(summary1.categories.crops.count, 1);
  assert.equal(summary1.categories.livestock.count, 1);
  assert.equal(summary1.categories.artisan_cooking.count, 1);
  assert.equal(summary1.totalFound, 3);

  // 2. 畜牧蛋奶总共 11 项，收集至 6 项达成 50% 里程碑并自动向农舍邮箱寄送 150 G 祝贺信
  for (const [idx, prodId] of ["large_milk", "milk", "goose_egg", "goose_down", "wool"].entries()) {
    world.farm.animals.push({
      id: `livestock_${idx}`,
      kind: "cow",
      name: `牲畜${idx}号`,
      housing: "coop", // 测试集在同一畜舍收产
      ageDays: 8,
      health: 125,
      fedToday: false,
      pettedToday: false,
      readyProduce: itemStack(catalogItem(prodId)!, 1),
    });
  }
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "鸡舍", action: "gather" }).ok);
  assert.equal(compendiumSummary(world).categories.livestock.total, 11);
  assert.equal(compendiumSummary(world).categories.livestock.count, 6);

  const mails = availableMail(world);
  assert.ok(mails.some((m) => m.id === "letter_day1_welcome"));
  const milestoneMail = mails.find((m) => m.gold === 150);
  assert.ok(milestoneMail);

  // 3. 当地场景缺口提示（海滩显示尚未钓到的当季鱼）
  bot1.position = { map: "beach", x: 32, y: 20 };
  const prompt = buildContext(bot1, world);
  assert.match(prompt, /【山谷图鉴】/);
  assert.match(prompt, /【当地图鉴缺口】/);

  const lookBeach = executeTool(ctxOf(world, "bot_1"), "look", {});
  assert.ok(((lookBeach.compendium as { localMissing: string[] }).localMissing).length > 0);
  assert.equal(compendiumEntriesByCategory("fish").length, 16);
});

test("农舍邮箱领取附件、满 100 好感溢出累计满 25 点次日寄礼、每日随机委托双交付与存档往返", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 推进到第 2 天以触发每日委托刷新
  await advanceDay(world);
  const comms = activeCommissions(world);
  assert.equal(comms.length, 2);

  // 1. 先测试每日委托当面交付（全额好感 +15）与邮箱寄交（减半好感 +7）
  const c1 = comms[0]!;
  const c2 = comms[1]!;
  const npcC1 = world.npcs.get(c1.npcId)!;
  const npcC2 = world.npcs.get(c2.npcId)!;
  npcC1.friendship[bot.id] = 10;
  npcC2.friendship[bot.id] = 10;
  bot.bag.push({ id: c1.itemId, name: c1.itemName, kind: c1.itemKind, count: c1.count });
  bot.bag.push({ id: c2.itemId, name: c2.itemName, kind: c2.itemKind, count: c2.count });

  const beforeWallet = bot.wallet;
  const inPersonRes = executeTool(ctxOf(world), "visit", { place: "每日委托", action: "contribute", notice_id: c1.id });
  assert.equal(inPersonRes.ok, true, String(inPersonRes.error));
  assert.equal(npcC1.friendship[bot.id], 25); // 10 + 15
  assert.equal(bot.wallet, beforeWallet + c1.rewardGold);

  const mailCommRes = executeTool(ctxOf(world), "visit", { place: "邮箱", action: "contribute", notice_id: c2.id });
  assert.equal(mailCommRes.ok, true, String(mailCommRes.error));
  assert.equal(npcC2.friendship[bot.id], 17); // 10 + floor(15/2)=7
  assert.equal(bot.wallet, beforeWallet + c1.rewardGold + c2.rewardGold);

  // 2. 设置 npc_01 好感为 95，连送两次最爱的「大蒜」(+15×2 => 满 100 后累计溢出 25 点) 触发次日清晨回礼邮件
  const npc1 = world.npcs.get("npc_01")!;
  npc1.friendship[bot.id] = 95;
  bot.position = { ...npc1.position };
  bot.bag.push({ id: "garlic", name: "大蒜", kind: "crop", count: 2 });
  const giftRes = executeTool(ctxOf(world), "give", { to: npc1.id, item: "大蒜" });
  assert.equal(giftRes.ok, true);
  assert.equal(npc1.friendship[bot.id], 100);
  assert.equal(npc1.memoryCounters[bot.id]!.overflowPoints, 10);

  // 第 2 份「大蒜」(+15 => 10+15=25 >= 25，触发次日清晨寄出 1 封回礼邮件)
  assert.ok(executeTool(ctxOf(world), "give", { to: npc1.id, item: "大蒜" }).ok);
  assert.equal(npc1.memoryCounters[bot.id]!.overflowPoints, 0);

  // 当天邮箱还未收到这封回礼（day = world.day + 1）
  assert.equal(availableMail(world).some((m) => m.fromId === npc1.id), false);

  // 3. 跨入第 3 天：npc_01 昨日溢出回礼信件送达农舍邮箱，存档往返后可正常读取与领取附件
  await advanceDay(world);
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), options);
  const rBot = reloaded.bots.get("bot_1")!;

  const readRes = executeTool(ctxOf(reloaded), "visit", { place: "邮箱", action: "read" });
  assert.equal(readRes.ok, true, String(readRes.error));
  assert.ok(availableMail(reloaded).some((m) => m.fromId === npc1.id && !m.claimed));

  const bagBeforeClaim = rBot.bag.reduce((sum, i) => sum + i.count, 0);
  const claimRes = executeTool(ctxOf(reloaded), "visit", { place: "邮箱", action: "gather" });
  assert.equal(claimRes.ok, true, String(claimRes.error));
  const bagAfterClaim = rBot.bag.reduce((sum, i) => sum + i.count, 0);
  assert.ok(bagAfterClaim > bagBeforeClaim);

  const rendered = toRenderWorld(reloaded);
  assert.equal(rendered.mailbox.unclaimed, 0);
});

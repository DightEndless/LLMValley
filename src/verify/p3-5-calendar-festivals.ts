import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMemoryPrefix } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import {
  SHOP_CLOSURE_RULES,
  WEEKEND_MARKET_POS,
  calendarSnapshot,
  festivalForDay,
  isShopOpen,
  weekendMarketDeals,
  weekendMarketSellPrice,
} from "../core/calendar.ts";
import { captureDayPrefix } from "../core/day-prefix.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { npcScheduleEvents } from "../core/npcs.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { dayOfSeason, isWeekend, weekdayForDay, weekdayLabel } from "../core/time.ts";
import { ActionPlan, DAY_END, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { itemStack, catalogItem } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";

const persona = {
  name: "节庆旅人",
  background: "热衷小镇集市与四季庆典的农场住民",
  traits: ["外向"],
  speechStyle: "轻快",
  likes: ["茶会"],
  dislikes: ["闭门羹"],
};

function makeSim(day = 1, minuteInDay = DAY_START) {
  const raw = makeWorld({ botPersona: persona });
  const sim = new GameWorld(raw, {
    agent: async () => ({ nextWakeIn: 120 }),
    weatherRoller: () => ({ type: "sunny", temp: 20 }),
  });
  setWorldDayTime(sim, day, minuteInDay);
  return sim;
}

function setWorldDayTime(sim: GameWorld, day: number, minuteInDay: number) {
  (sim as unknown as { runDailyTick(d: number): void }).runDailyTick(day);
  sim.time = (day - 1) * MINUTES_PER_DAY + minuteInDay;
  const bot = sim.bots.get("bot_1")!;
  bot.dayFrozenPrefix = undefined;
  captureDayPrefix(bot, sim);
}

test("星期与季内日期换算及店铺错峰休息机制", () => {
  assert.equal(weekdayForDay(1), 1);
  assert.equal(weekdayLabel(1), "周一");
  assert.equal(isWeekend(5), false);
  assert.equal(isWeekend(6), true);
  assert.equal(isWeekend(7), true);
  assert.equal(dayOfSeason(28), 28);
  assert.equal(dayOfSeason(29), 1);

  // 周一全镇店铺营业
  for (const rule of SHOP_CLOSURE_RULES) {
    assert.equal(isShopOpen(rule.shopId, 1), true, `周一 ${rule.name} 应营业`);
  }

  // 周二~周六按规则错峰休息；休店日 visit 不消耗时间与体力
  for (const rule of SHOP_CLOSURE_RULES) {
    const sim = makeSim(rule.closedWeekday, 10 * 60);
    const bot = sim.bots.get("bot_1")!;
    bot.position = { map: "town", x: 31, y: 24 };
    const plan = new ActionPlan(sim.time, 180, (sim.day - 1) * MINUTES_PER_DAY + DAY_END);
    const beforeEnergy = bot.energy;
    const res = executeTool({ world: sim, bot, plan }, "visit", { place: rule.shopId, action: "browse" });
    assert.equal(res.ok, false, `${rule.name} 在第 ${rule.closedWeekday} 天应休息`);
    assert.match(String(res.error), new RegExp(rule.reason));
    assert.equal(plan.elapsed, 0);
    assert.equal(bot.energy, beforeEnergy);
  }

  // 周日麦金百货休息时，shop 快捷工具同样返回休店提示
  const sunday = makeSim(7, 10 * 60);
  const sundayBot = sunday.bots.get("bot_1")!;
  sundayBot.bag.push(itemStack(catalogItem("parsnip") ?? { id: "parsnip", name: "防风草", kind: "crop" }, 2));
  const sundayRes = executeTool(
    { world: sunday, bot: sundayBot, plan: new ActionPlan(sunday.time, 180, 6 * MINUTES_PER_DAY + DAY_END) },
    "shop",
    { action: "sell", item: "防风草", count: 1 },
  );
  assert.equal(sundayRes.ok, false);
  assert.match(String(sundayRes.error), /麦金百货今日（周日）休息/);

  // 红砖酒馆周二~周六均正常营业
  for (let d = 1; d <= 7; d++) {
    const sim = makeSim(d, 12 * 60);
    const bot = sim.bots.get("bot_1")!;
    bot.position = { map: "town", x: 18, y: 31 };
    const res = executeTool(
      { world: sim, bot, plan: new ActionPlan(sim.time, 180, (d - 1) * MINUTES_PER_DAY + DAY_END) },
      "visit",
      { place: "shop_tavern", action: "browse" },
    );
    assert.equal(res.ok, true, `第 ${d} 天酒馆应正常营业`);
  }
});

test("周末广场集市：非周末/非时段拦截、8 折特惠购买与 +15% 收购溢价", () => {
  // 周一拦截
  const monday = makeSim(1, 10 * 60);
  const monBot = monday.bots.get("bot_1")!;
  monBot.position = { ...WEEKEND_MARKET_POS };
  const monRes = executeTool(
    { world: monday, bot: monBot, plan: new ActionPlan(monday.time, 180, DAY_END) },
    "visit",
    { place: "周末集市", action: "browse" },
  );
  assert.equal(monRes.ok, false);

  // 周六 08:30 尚未开门拦截
  const earlySat = makeSim(6, 8 * 60 + 30);
  const earlyBot = earlySat.bots.get("bot_1")!;
  earlyBot.position = { ...WEEKEND_MARKET_POS };
  const earlyRes = executeTool(
    { world: earlySat, bot: earlyBot, plan: new ActionPlan(earlySat.time, 180, 5 * MINUTES_PER_DAY + DAY_END) },
    "visit",
    { place: "周末集市", action: "browse" },
  );
  assert.equal(earlyRes.ok, false);

  // 周六 10:00 正常逛摊位、买特惠、溢价卖鱼/作物
  const sat = makeSim(6, 10 * 60);
  const bot = sat.bots.get("bot_1")!;
  bot.position = { ...WEEKEND_MARKET_POS };
  bot.wallet = 500;
  const fish = itemStack({ id: "fish_crucian", name: "鲫鱼", kind: "fish" }, 2);
  bot.bag.push(fish);
  const baseFishPrice = itemSellPrice(fish);
  const bonusFishPrice = weekendMarketSellPrice(fish, baseFishPrice);
  assert.equal(bonusFishPrice, Math.ceil(baseFishPrice * 1.15));

  const plan = new ActionPlan(sat.time, 180, 5 * MINUTES_PER_DAY + DAY_END);
  const browseRes = executeTool({ world: sat, bot, plan }, "visit", { place: "周末集市", action: "browse" });
  assert.equal(browseRes.ok, true);

  const deals = weekendMarketDeals(sat.day, sat.season);
  const buyRes = executeTool({ world: sat, bot, plan }, "visit", { place: "周末集市", action: "buy", item: deals[0]!.name, count: 1 });
  assert.equal(buyRes.ok, true);
  assert.equal(bot.wallet, 500 - deals[0]!.price);

  const sellRes = executeTool({ world: sat, bot, plan }, "visit", { place: "周末集市", action: "sell", item: "鲫鱼", count: 2 });
  assert.equal(sellRes.ok, true);
  assert.equal(bot.wallet, 500 - deals[0]!.price + bonusFishPrice * 2);

  // look 与 export-state 均同步暴露日历快照
  const lookRes = executeTool({ world: sat, bot, plan }, "look", {});
  assert.equal(lookRes.ok, true);
  assert.equal((lookRes.calendar as { weekendMarket: { activeNow: boolean } }).weekendMarket.activeNow, true);
  const render = toRenderWorld(sat);
  assert.equal(render.calendar.weekdayLabel, "周六");
  assert.equal(render.calendar.weekendMarket.openToday, true);
});

test("四季小镇节日：预告、NPC 赴会日程、庆典参与、秋日丰收评比与存档防重刷", () => {
  // 第 13 天（周六）触发春日茶会明日预告，前缀包含【今日镇务】
  const eve = makeSim(13, 8 * 60);
  const eveBot = eve.bots.get("bot_1")!;
  const evePrefix = buildMemoryPrefix(eveBot, eve);
  assert.match(evePrefix, /【今日镇务】/);
  assert.match(evePrefix, /春日茶会/);
  assert.ok(eve.events.some((ev) => ev.type === "festival_preview"));

  // 第 14 天：春 14 春日茶会（10:00–18:00）
  const springDay = makeSim(14, 11 * 60);
  assert.equal(festivalForDay(14)?.id, "spring_tea");
  const springSchedules = npcScheduleEvents({
    time: (14 - 1) * MINUTES_PER_DAY + DAY_START,
    day: 14,
    season: springDay.season,
    weather: springDay.weather,
    npcs: springDay.npcs,
  });
  assert.ok(springSchedules.some((ev) => ev.slot.activity === "参加春日茶会"));

  const bot = springDay.bots.get("bot_1")!;
  bot.position = { map: "town", x: 31, y: 24 };
  bot.energy = 60;
  bot.hunger = 50;
  const plan = new ActionPlan(springDay.time, 180, 13 * MINUTES_PER_DAY + DAY_END);

  const browseFest = executeTool({ world: springDay, bot, plan }, "visit", { place: "春日茶会", action: "browse" });
  assert.equal(browseFest.ok, true);

  const gatherFest = executeTool({ world: springDay, bot, plan }, "visit", { place: "节日", action: "gather" });
  assert.equal(gatherFest.ok, true);
  assert.equal(bot.energy, 85);
  assert.equal(bot.hunger, 75);
  assert.ok(bot.bag.some((i) => i.id === "chamomile_tea"));
  assert.ok((springDay.npcs.get("npc_01")?.friendship[bot.id] ?? 0) >= 5);

  // 同届节日不可重复参加领奖
  const dupGather = executeTool({ world: springDay, bot, plan }, "visit", { place: "春日茶会", action: "gather" });
  assert.equal(dupGather.ok, false);

  // 存档读档后仍保留防重复参加标记
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(springDay)), {
    agent: async () => ({ nextWakeIn: 120 }),
  });
  const reloadedBot = reloaded.bots.get("bot_1")!;
  const dupAfterLoad = executeTool(
    { world: reloaded, bot: reloadedBot, plan: new ActionPlan(reloaded.time, 180, 13 * MINUTES_PER_DAY + DAY_END) },
    "visit",
    { place: "春日茶会", action: "gather" },
  );
  assert.equal(dupAfterLoad.ok, false);

  // 第 42 天：夏 14 夏日海滩篝火（17:00–21:30）
  const summerEarly = makeSim(42, 12 * 60);
  const summerBot = summerEarly.bots.get("bot_1")!;
  summerBot.position = { map: "beach", x: 32, y: 24 };
  const tooEarly = executeTool(
    { world: summerEarly, bot: summerBot, plan: new ActionPlan(summerEarly.time, 180, 41 * MINUTES_PER_DAY + DAY_END) },
    "visit",
    { place: "夏日海滩篝火", action: "gather" },
  );
  assert.equal(tooEarly.ok, false);

  const summerEvening = makeSim(42, 18 * 60);
  const sBot = summerEvening.bots.get("bot_1")!;
  sBot.position = { map: "beach", x: 32, y: 24 };
  const bonfireRes = executeTool(
    { world: summerEvening, bot: sBot, plan: new ActionPlan(summerEvening.time, 180, 41 * MINUTES_PER_DAY + DAY_END) },
    "visit",
    { place: "夏日海滩篝火", action: "gather" },
  );
  assert.equal(bonfireRes.ok, true);
  assert.ok(sBot.bag.some((i) => i.id === "grilled_silverside"));

  // 第 70 天：秋 14 秋日丰收展评比（果酱 95 G 获金穗奖 +150 G）
  const autumn = makeSim(70, 11 * 60);
  const aBot = autumn.bots.get("bot_1")!;
  aBot.position = { map: "town", x: 31, y: 24 };
  aBot.wallet = 200;
  aBot.bag.push(itemStack(catalogItem("fruit_jam")!, 1));
  const contestRes = executeTool(
    { world: autumn, bot: aBot, plan: new ActionPlan(autumn.time, 180, 69 * MINUTES_PER_DAY + DAY_END) },
    "visit",
    { place: "秋日丰收展", action: "contribute", item: "果酱" },
  );
  assert.equal(contestRes.ok, true);
  assert.match(String(contestRes.评比结果), /金穗奖/);
  assert.equal(aBot.wallet, 350);

  // 第 98 天：冬 14 冬日暖炉节回血回体力
  const winter = makeSim(98, 12 * 60);
  assert.equal(calendarSnapshot(98, winter.time).festival?.id, "winter_hearth");
  const wBot = winter.bots.get("bot_1")!;
  wBot.position = { map: "town", x: 31, y: 24 };
  wBot.hp = 60;
  wBot.energy = 50;
  const winterRes = executeTool(
    { world: winter, bot: wBot, plan: new ActionPlan(winter.time, 180, 97 * MINUTES_PER_DAY + DAY_END) },
    "visit",
    { place: "冬日暖炉节", action: "gather" },
  );
  assert.equal(winterRes.ok, true);
  assert.equal(wBot.hp, 80);
  assert.equal(wBot.energy, 80);
  assert.ok(wBot.bag.some((i) => i.id === "seafood_chowder"));
});

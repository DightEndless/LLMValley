import assert from "node:assert/strict";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { DAY_END, GameWorld } from "../core/world.ts";
import { cheapestSeedPrice, cropById } from "../data/game-data.ts";
import { makeWorld, starterBag } from "../data/init-world.ts";
import { MINUTES_PER_DAY } from "../types.ts";

const DAYS = 60;
const world = makeWorld({
  botPersona: { name: "长跑农夫", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] },
});
const bot = world.bots.get("bot_1")!;
bot.bag = starterBag().bag; // 与 CLI / Web 一样的开局
const startWallet = bot.wallet;
const seedPrice = cheapestSeedPrice(cropById("parsnip")!);

const days = Array.from({ length: DAYS }, (_, i) => ({
  day: i + 1, season: "", wallet: 0, hunger: 0, planted: 0, watered: 0,
  regrowPlanted: 0, sow: 0, water: 0, harvest: 0, sale: 0, spent: 0, income: 0,
}));
const failures: string[] = [];
const closedDays: number[] = [];
let eventCount = 0;
let lastAt = -1;

const sim: GameWorld = new GameWorld(world, {
  maxDay: DAYS,
  agent: makeAgentRunner({
    llm: makeFarmerLLM(),
    onTurn: ({ results }) => {
      for (const { name, result } of results) {
        if (!result.ok) failures.push(`第 ${sim.day} 天 ${name}: ${result.error}`);
      }
    },
  }),
  onEvent: (ev, current) => {
    eventCount++;
    assert.ok(ev.at >= lastAt, `事件时间倒流：${lastAt} → ${ev.at}`);
    lastAt = ev.at;
    const row = days[current.day - 1]!;
    if (ev.type === "action_done") {
      assert.ok(ev.at % MINUTES_PER_DAY <= DAY_END, `第 ${current.day} 天动作超过收工时间`);
      const a = ev.action;
      if (a.type === "plant") row.sow++;
      if (a.type === "water") row.water++;
      if (a.type === "harvest") row.harvest++;
      if (a.type === "shop" && a.args?.action === "sell") {
        row.sale++;
        row.income += Number(a.args.income);
      }
      if (a.type === "shop" && a.args?.action === "buy") row.spent += Number(a.args.price);
    }
    if (ev.type === "day_end") {
      closedDays.push(ev.day);
      const planted = current.farm.plots.filter((p) => p.crop);
      assert.ok(planted.every((p) => cropById(p.crop!.id)?.id === p.crop!.id), `第 ${ev.day} 天有非规范作物 ID`);
      row.season = current.season;
      row.wallet = bot.wallet;
      row.hunger = bot.hunger;
      row.planted = planted.length;
      row.watered = planted.filter((p) => p.wateredToday).length;
      row.regrowPlanted = planted.filter((p) => (cropById(p.crop!.id)?.regrowDays ?? 0) > 0).length;
    }
  },
});

await sim.run();
console.table(days);
assert.deepEqual(closedDays, days.map((r) => r.day), "应正好收工 60 次");
assert.equal(sim.time, 59 * MINUTES_PER_DAY + DAY_END);
assert.equal(sim.queue.length, 0);
assert.deepEqual(failures, [], "规则农夫不应产生失败调用");

let balance = startWallet;
for (const row of days) {
  const expected = row.day <= 28 ? "spring" : row.day <= 56 ? "summer" : "autumn";
  assert.equal(row.season, expected, `第 ${row.day} 天季节`);
  balance += row.income - row.spent;
  assert.equal(row.wallet, balance, `第 ${row.day} 天的销售、支出与余额不符`);
  assert.ok(row.wallet >= 0 && row.hunger >= 20 && row.planted > 0, `第 ${row.day} 天生存或种植异常`);
}
assert.ok(balance > startWallet, "跑完 60 天应有经营盈余");

// 再生作物会占住耕地；连续一周不播种时，仍须持续照料并收获成规模的再生作物。
for (let start = 0; start <= DAYS - 7; start++) {
  const week = days.slice(start, start + 7);
  assert.ok(week.some((r) => r.sow > 0) || week.every((r) => r.regrowPlanted >= 16),
    `从第 ${start + 1} 天起连续 7 天未播种，也无成规模的再生作物`);
  for (const key of ["water", "harvest", "sale"] as const) {
    assert.ok(week.some((r) => r[key] > 0), `从第 ${start + 1} 天起连续 7 天没有 ${key}`);
  }
  assert.ok(week.some((r) => r.wallet >= seedPrice), `从第 ${start + 1} 天起连续 7 天买不起种子`);
}

const totals = (key: "sow" | "water" | "harvest" | "sale" | "spent" | "income") =>
  days.reduce((sum, row) => sum + row[key], 0);
const end = days.at(-1)!;
console.log(`通过：${DAYS} 个游戏日，${eventCount} 个事件，播种 ${totals("sow")} 次、浇水 ${totals("water")} 次、收获 ${totals("harvest")} 次、销售 ${totals("sale")} 次。`);
console.log(`销售 ${totals("income")} G，支出 ${totals("spent")} G；期末 ${end.wallet} G、饱腹 ${end.hunger}、种植 ${end.planted} 格（已浇 ${end.watered} 格）。`);

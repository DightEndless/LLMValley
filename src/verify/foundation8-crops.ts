import { sampleNotices } from "./sample-notices.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { executeTool, toolHarvest, toolPlant, toolWater } from "../agent/tools.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { contributionStacks } from "../core/town-life.ts";
import { DAYS_PER_SEASON, seasonForDay } from "../core/time.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { cropById, crops, type CropDef } from "../data/game-data.ts";
import { makeWorld, starterBag } from "../data/init-world.ts";
import { DAY_START, MINUTES_PER_DAY, type Season } from "../types.ts";

const persona = { name: "验收农夫", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const seasons: Season[] = ["spring", "summer", "autumn", "winter"];
const area = "north_field";
const source = () => makeWorld({ botPersona: persona });
const ctx = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time) });
const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 14 }),
};

async function nextDay(world: GameWorld) {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
}

function within(value: number, min: number, max: number, label: string) {
  assert.ok(value >= min && value <= max, `${label}: ${value} 不在 ${min}–${max} 内`);
}

test("39 种作物覆盖四季，NPC 礼物与收益公式全部通过", () => {
  const catalog = crops();
  assert.equal(catalog.length, 39);
  assert.equal(new Set(catalog.map((crop) => crop.id)).size, catalog.length);
  const raw = readFileSync(new URL("../../data/crops.json", import.meta.url), "utf8");
  assert.doesNotMatch(raw, /试炼瓜|老藤果|ginger island|"fall"/i);
  const names = new Set(catalog.map(({ name }) => name));
  for (const name of [
    "防风草", "大蒜", "胡萝卜", "土豆", "四季豆", "花椰菜", "草莓", "风信子", "郁金香",
    "甜瓜", "蓝莓", "玉米", "辣椒", "番茄", "向日葵", "南瓜", "蔓越莓",
  ]) assert.ok(names.has(name), `目录缺少 NPC 礼物：${name}`);
  for (const season of seasons) {
    const available = catalog.filter((crop) => crop.seasons.includes(season));
    assert.ok(available.some((crop) => crop.regrowDays === null && crop.growDays <= 5), season);
    if (season === "winter") within(available.length, 3, 4, "冬季作物数");
    else assert.ok(available.some((crop) => crop.regrowDays !== null), season);
  }
  for (const crop of catalog) {
    const { id, growDays, regrowDays, seedBuyPrice, cropSellPrice, harvestQuantity: { min, max } } = crop;
    assert.match(id, /^[a-z]+(?:_[a-z]+)*$/);
    assert.ok(crop.seasons.length > 0 && crop.seasons.every((season) => seasons.includes(season)), id);
    assert.equal(new Set(crop.seasons).size, crop.seasons.length, id);
    assert.ok([growDays, seedBuyPrice, cropSellPrice, min, max].every((n) => Number.isInteger(n) && n > 0), id);
    assert.ok(max >= min, id);
    if (regrowDays === null) {
      const [daysMin, daysMax, seedMin, seedMax, profitMin, profitMax] = ["pea_shoot","water_spinach","lettuce"].includes(id) ? [1,2,5,6,3,3] : growDays <= 5
        ? [4, 5, 6, 13, 3.5, 5]
        : growDays <= 9 ? [6, 9, 15, 35, 5, 9] : [10, 13, 34, 50, 7, 11];
      within(growDays, daysMin!, daysMax!, id);
      within(seedBuyPrice, seedMin!, seedMax!, id);
      for (const quantity of [min, max]) within((quantity * cropSellPrice - seedBuyPrice) / growDays, profitMin!, profitMax!, id);
    } else {
      assert.ok(Number.isInteger(regrowDays) && regrowDays > 0 && regrowDays <= growDays, id);
      within(seedBuyPrice, 35, 50, id);
      assert.ok(max * cropSellPrice / regrowDays <= 18, `${id} 再生收入超过 18 G/天`);
      // 第 1 天播种，当季收尾前最多结算 27 次；跨季作物还能吃到最后一夜的水。
      for (const wateredDays of [DAYS_PER_SEASON - 1, DAYS_PER_SEASON]) {
        const harvests = 1 + Math.floor((wateredDays - growDays) / regrowDays);
        for (const quantity of [min, max]) {
          within((harvests * quantity * cropSellPrice - seedBuyPrice) / DAYS_PER_SEASON, 5, 10, id);
        }
      }
    }
  }
  const { bag: items, spent } = starterBag();
  assert.deepEqual(items.filter(i => i.kind !== "seed").map(i => [i.id, i.count]), [["bread", 2]]);
  const bag = items.filter(i => i.kind === "seed");
  assert.equal(bag.length, 5);
  assert.ok(bag.every((item) => item.kind === "seed" && cropById(item.id)?.seasons.includes("spring")));
  assert.equal(spent, bag.reduce((sum, item) => sum + cropById(item.id)!.seedBuyPrice * item.count, 0));
  assert.ok(spent <= source().bots.get("bot_1")!.wallet);
});

function plant(world: GameWorld, crop: CropDef) {
  const plot = world.farm.plots[0] ?? (() => {
    const p = { id: "nf_0", area: "north_field" as const, x: 20, y: 12, tilled: true, wateredToday: false };
    world.farm.plots.push(p);
    return p;
  })();
  plot.tilled = true;
  const { bot } = ctx(world);
  bot.bag.push({ id: crop.id, name: crop.seedName, kind: "seed", count: 1 });
  assert.ok(toolPlant(ctx(world), { area, seed: crop.seedName }).ok);
  return plot;
}

async function waterDays(world: GameWorld, count: number) {
  for (let day = 0; day < count; day++) {
    assert.ok(toolWater(ctx(world), { area }).ok);
    await nextDay(world);
  }
}

test("四季豆只播一次，继续浇水可二次收获；防风草收后清空", async () => {
  const world = new GameWorld(source(), options);
  const bean = cropById("green_bean")!;
  const plot = plant(world, bean);
  const plantedAt = plot.crop!.plantedAt;
  await waterDays(world, bean.growDays);
  assert.equal(plot.crop!.stage, 4);
  const result = toolHarvest(ctx(world), { area });
  assert.ok(result.ok);
  assert.match(String(result.再生), /留在地里，再浇水 4 天可再次收获/);
  const reset = bean.growDays - bean.regrowDays!;
  assert.deepEqual(plot.crop, { id: bean.id, stage: 3, daysWatered: reset, plantedAt });
  assert.equal(ctx(world).bot.bag.find((item) => item.id === bean.id && item.kind === "crop")?.count, bean.harvestQuantity.min);
  assert.equal(toolHarvest(ctx(world), { area }).ok, false);
  await nextDay(world);
  assert.equal(plot.crop!.daysWatered, reset, "不浇水就不推进再生");
  await waterDays(world, bean.regrowDays! - 1);
  assert.equal(plot.crop!.stage, 3);
  assert.equal(toolHarvest(ctx(world), { area }).ok, false);
  await waterDays(world, 1);
  assert.equal(plot.crop!.stage, 4);
  assert.ok(toolHarvest(ctx(world), { area }).ok);
  assert.equal(ctx(world).bot.bag.find((item) => item.id === bean.id)?.count, bean.harvestQuantity.min * 2);
  assert.equal(plot.crop!.plantedAt, plantedAt);

  const single = new GameWorld(source(), options);
  const parsnip = cropById("parsnip")!;
  const singlePlot = plant(single, parsnip);
  await waterDays(single, parsnip.growDays);
  assert.ok(toolHarvest(ctx(single), { area }).ok);
  assert.equal(singlePlot.crop, undefined);
  assert.equal(singlePlot.tilled, true);
});

function beforeBoundary(day: number, weatherRoller = options.weatherRoller) {
  const state = source();
  state.day = day;
  state.season = seasonForDay(day);
  state.time = (day - 1) * MINUTES_PER_DAY + DAY_START;
  state.queue = [{ type: "daily_tick", day: day + 1, at: state.time + MINUTES_PER_DAY }];
  return new GameWorld(state, { ...options, weatherRoller });
}

test("四次换季都清除过季作物，多季作物继续生长或再生", async () => {
  for (const [day, expired, survivor, label] of [
    [28, "parsnip", "coffee_bean", "夏"],
    [56, "tomato", "corn", "秋"],
    [84, "pumpkin", null, "冬"],
    [112, "winter_turnip", null, "春"],
  ] as const) {
    const world = beforeBoundary(day, () => ({ type: "rain", temp: 14 }));
    world.farm.plots = [
      { id: "nf_0", area: "north_field", x: 20, y: 12, tilled: false, wateredToday: false },
      { id: "nf_1", area: "north_field", x: 21, y: 12, tilled: false, wateredToday: false },
    ];
    const [dying, surviving] = world.farm.plots;
    dying!.tilled = dying!.wateredToday = true;
    dying!.crop = { id: expired, stage: 4, daysWatered: cropById(expired)!.growDays, plantedAt: 100 };
    if (survivor) {
      const def = cropById(survivor)!;
      surviving!.tilled = surviving!.wateredToday = true;
      surviving!.crop = { id: survivor, stage: 3, daysWatered: def.growDays - 1, plantedAt: 200 };
    }
    await nextDay(world);
    assert.deepEqual([dying!.crop, dying!.tilled, dying!.wateredToday], [undefined, true, world.weather.type === "rain"]);
    if (survivor) {
      assert.deepEqual(surviving!.crop, { id: survivor, stage: 4, daysWatered: cropById(survivor)!.growDays, plantedAt: 200 });
      assert.equal(surviving!.wateredToday, true);
    }
    const message = `换季进入${label}季，有 1 格过季露天作物枯萎了`;
    assert.deepEqual(world.events.filter((event) => event.type === "crop_withered").map((event) => event.text), [message]);
    assert.ok(world.logs.some((entry) => entry.text === message));
  }
});

test("冬季可播种和收获耐寒作物，拒绝不适季的露天播种", async () => {
  const world = beforeBoundary(84);
  await nextDay(world);
  const context = ctx(world);
  context.bot.bag = [{ id: "parsnip", name: "防风草种子", kind: "seed", count: 1 }];
  assert.equal(executeTool(context, "plant", { area, seed: "防风草种子" }).ok, false);
  assert.equal(context.bot.bag[0]?.count, 1);
  const turnip = cropById("winter_turnip")!;
  const plot = plant(world, turnip);
  await waterDays(world, turnip.growDays);
  assert.equal(plot.crop?.stage, 4);
  assert.ok(toolHarvest(ctx(world), { area }).ok);
});

test("旧档迁移田地、背包、出货箱与公告交付，写回只保留规范 ID", () => {
  for (const [old, current] of [["24", "parsnip"], ["188", "green_bean"], ["248", "garlic"], ["271", "rice"], ["889", "melon"]]) {
    assert.equal(cropById(old!)?.id, current);
  }
  const state = source();
  state.farm.plots = [{ id: "nf_0", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: false, crop: { id: "24", stage: 2, daysWatered: 2, plantedAt: 360 } }];
  const parsnipSeed = { id: "24", name: "Parsnip Seeds", kind: "seed", count: 2 } as const;
  const parsnipCrop = { id: "24", name: "Parsnip", kind: "crop", count: 3 } as const;
  state.farm.storage = [parsnipCrop];
  state.bots.get("bot_1")!.bag = [parsnipSeed, parsnipCrop, { ...parsnipCrop, id: "parsnip", count: 1 }];
  state.townLife.notices = sampleNotices();
  const notice = state.townLife.notices[0]!;
  notice.requirements![1]!.itemId = "24";
  state.queue.push({ at: DAY_START + 1, type: "action_done", bot: "bot_1", action: {
    type: "landmark", startedAt: DAY_START, until: DAY_START + 1, energyCost: 0,
    interaction: { kind: "board-contribute", noticeId: notice.id, itemId: "24", count: 1 },
  } });
  const world = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(state))));
  assert.deepEqual(world.farm.plots[0]!.crop, { ...state.farm.plots[0]!.crop, id: "parsnip" });
  assert.deepEqual(world.farm.storage, [{ ...parsnipCrop, id: "parsnip", name: "防风草" }]);
  const req = world.townLife.notices[0]!.requirements![1]!;
  assert.equal(req.itemId, "parsnip");
  const saved = serializeWorld(world);
  assert.deepEqual(saved.world.bots[0]!.bag, [
    { ...parsnipSeed, id: "parsnip", name: "防风草种子" },
    { ...parsnipCrop, id: "parsnip", name: "防风草", count: 4 },
  ]);
  assert.equal(contributionStacks(world.bots.get("bot_1")!, req)[0]?.count, 4);
  const pending = saved.world.queue.find((event) => event.type === "action_done")?.action.interaction;
  assert.equal(pending?.kind === "board-contribute" && pending.itemId, "parsnip");
});

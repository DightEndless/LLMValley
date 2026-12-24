import {automationSummary, ensureAutomation, runAutomationAtDawn} from "../core/automation.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { addToBag, baseItemSellPrice, itemSellPrice } from "../core/inventory.ts";
import { botCombatStats } from "../core/mine.ts";
import {
  LEVEL_THRESHOLDS,
  MASTERIES,
  RESEARCH_SPECS,
  RESPEC_COST,
  artisanStarBonus,
  farmProduceStarBonus,
  fishingStarBonus,
  grantResearchXp,
  miningYieldMultiplier,
  researchSummary,
} from "../core/research.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects, isProjectCompleted, tickFishTrapsAtDawn } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { FISH, fishItem } from "../data/fish.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "研究员",
  background: "热衷在图书馆结题专精并打磨农产品星级的农场学者",
  traits: ["严谨"],
  speechStyle: "清晰",
  likes: ["藏书"],
  dislikes: ["草率"],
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

test("星级品质系统：0 星维持原价、1–5 星每星 +20% 售价且按 (id, quality) 独立堆叠", () => {
  const baseCrop = { id: "parsnip", name: "防风草", kind: "crop" as const, count: 1 };
  const star1Crop = { ...baseCrop, quality: 1 };
  const star3Crop = { ...baseCrop, quality: 3 };

  assert.equal(itemSellPrice(baseCrop), baseItemSellPrice(baseCrop));
  assert.equal(itemSellPrice(star1Crop), Math.round(baseItemSellPrice(baseCrop) * 1.2));
  assert.equal(itemSellPrice(star3Crop), Math.round(baseItemSellPrice(baseCrop) * 1.6));

  const bag: Array<typeof baseCrop & { quality?: number }> = [];
  assert.ok(addToBag({ bag } as never, { ...baseCrop }, 12));
  assert.ok(addToBag({ bag } as never, { ...star1Crop }, 12));
  assert.ok(addToBag({ bag } as never, { ...star1Crop }, 12));
  assert.equal(bag.length, 2);
  assert.equal(bag[0]!.count, 1);
  assert.equal(bag[1]!.count, 2);
  assert.equal(bag[1]!.quality, 1);
});

test("图书馆翻新工程前置：翻新前工程科隐藏、不可结题与鉴定；翻新后心得 +25%、可鉴定奇异种子且不吞种子", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.bag.push(itemStack(catalogItem("strange_seed")!, 1));

  // 翻新前工程科隐藏
  const beforeSummary = researchSummary(world, bot);
  assert.equal(beforeSummary.libraryRenovated, false);
  assert.deepEqual(beforeSummary.domains.map((d) => d.id), ["farming_ranch", "fishing", "mining", "nature", "adventure"]);
  assert.equal(grantResearchXp(world, bot, "engineering", 20).gained, 0);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "图书馆", action: "appraise", item: "奇异种子" }).ok, false);

  grantResearchXp(world, bot, "farming_ranch", LEVEL_THRESHOLDS[3]);
  assert.equal(executeTool(ctxOf(world), "visit", { place: "图书馆", action: "choose", item: "种植精酿" }).ok, false);

  // 完成「翻新石砖图书馆」工程
  bot.wallet = 15000;
  bot.bag.push(
    itemStack(catalogItem("copper_bar")!, 5),
    itemStack(catalogItem("iron_bar")!, 5),
    itemStack(catalogItem("gold_bar")!, 5),
    itemStack(catalogItem("pressure_valve")!, 1),
    itemStack(catalogItem("gear_assembly")!, 1),
    { id: "wood", name: "木材", kind: "material", count: 100 },
    { id: "stone", name: "石头", kind: "material", count: 150 },
    itemStack(catalogItem("quartz")!, 15),
    itemStack(catalogItem("pressed_oil")!, 5),
    itemStack(catalogItem("down_cloth")!, 2),
  );
  assert.ok(executeTool(ctxOf(world), "visit", { place:"翻新石砖图书馆",action:"contribute" }).ok);
  assert.equal(isProjectCompleted(world, "rebuild_library"), true);

  // 翻新后：工程科显现、心得获得量 *1.25、奇异种子可鉴定且保留在包内
  const afterSummary = researchSummary(world, bot);
  assert.equal(afterSummary.libraryRenovated, true);
  assert.deepEqual(afterSummary.domains.map((d) => d.id), ["farming_ranch", "fishing", "mining", "nature", "adventure", "engineering"]);
  assert.equal(grantResearchXp(world, bot, "engineering", 20).gained, 25);

  const appraiseRes = executeTool(ctxOf(world), "visit", { place: "图书馆", action: "appraise", item: "奇异种子" });
  assert.equal(appraiseRes.ok, true);
  assert.ok(ensureTownProjects(world).libraryAppraisals?.includes("strange_seed"));
  assert.equal(bot.bag.filter((i) => i.id === "strange_seed").length, 1);
  assert.match(String(appraiseRes.鉴定结论), /叶琳/);
});

test("六科十二专精：所有大师均能选择、保存、付费改选且不串科",()=>{
  assert.equal(RESEARCH_SPECS.length,12);
  assert.equal(new Set(MASTERIES.map(m=>m.id)).size,24);
  for(const spec of RESEARCH_SPECS){
    const world=freshWorld();
    ensureTownProjects(world).projects.rebuild_library.completedDay=1;
    const bot=world.bots.get("bot_1")!;
    grantResearchXp(world,bot,spec.domain,1600);
    const choose=(item:string)=>executeTool(ctxOf(world),"visit",{place:"图书馆",action:"choose",item}).ok;
    bot.wallet=4000;
    const options=MASTERIES.filter(m=>m.spec===spec.id);
    assert.equal(options.length,2);
    assert.ok(choose(spec.name),spec.name);
    for(const opt of options){
      assert.ok(choose(opt.name),opt.name);
      assert.equal(deserializeWorld(serializeWorld(world)).bots.get(bot.id)?.research?.[spec.domain].mastery,opt.id);
    }
    assert.equal(bot.wallet,3000);
    assert.ok(choose(RESEARCH_SPECS.find(s=>s.domain===spec.domain&&s!==spec)!.name));
    assert.equal(bot.wallet,0);
    assert.equal(bot.research?.[spec.domain].mastery,undefined);
    assert.equal(bot.research?.[spec.domain].level,5);
  }
});

test("五阶中枢专家：跨级、先修、读档和清晨结算",()=>{
  const world=freshWorld();
  ensureTownProjects(world).projects.rebuild_library.completedDay=1;
  const b=world.bots.get("bot_1")!;
  b.wallet=5000;
  const choose=(item:string)=>executeTool(ctxOf(world),"visit",{place:"图书馆",action:"choose",item}).ok;
  assert.equal(grantResearchXp(world,b,"engineering",960).newLevel,4);
  assert.equal(choose("中枢专家"),false);
  assert.ok(choose("自动化工程师"));
  assert.equal(choose("中枢专家"),false);
  assert.equal(grantResearchXp(world,b,"engineering",640).newLevel,5);
  ensureAutomation(world).hubLevel=1;
  const fee=automationSummary(world).dailyUpkeep;
  assert.ok(choose("中枢专家"));
  assert.equal(choose("中枢专家"),false);
  assert.equal(b.wallet,5000);
  const saved=new GameWorld(deserializeWorld(serializeWorld(world)),options);
  assert.equal(automationSummary(saved).maxSlots,21);
  const report=runAutomationAtDawn(saved)!;
  assert.equal(report.managedSlotsMax,21);
  assert.equal(report.upkeepPaid,Math.round(fee*0.75));
  assert.equal(saved.bots.get(b.id)!.wallet,5000-report.upkeepPaid);
});

test("多居民独立研究、花钱重选流派与六科星级/效率/鱼笼/战斗/工程配方验证", async () => {
  const world = freshWorld();
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = makeBot({ id: "bot_2", persona: { ...persona, name: "搭档" } });
  world.bots.set(bot2.id, bot2);
  bot1.wallet = 2000;
  bot2.wallet = 2000;

  // 直接完成图书馆翻新
  ensureTownProjects(world).projects.rebuild_library.completedDay = 1;

  // 1. 农牧科：1/2 阶多人不叠加（+1/+2 星），3 阶「种植精酿」多人可叠加（+1 收获/+2 加工）
  grantResearchXp(world, bot1, "farming_ranch", LEVEL_THRESHOLDS[1]);
  grantResearchXp(world, bot2, "farming_ranch", LEVEL_THRESHOLDS[1]);
  assert.equal(farmProduceStarBonus(world, "crop"), 0);

  grantResearchXp(world, bot1, "farming_ranch", LEVEL_THRESHOLDS[3]);
  grantResearchXp(world, bot2, "farming_ranch", LEVEL_THRESHOLDS[3]);
  assert.equal(farmProduceStarBonus(world, "crop"), 1);

  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "图书馆", action: "choose", item: "种植精酿" }).ok);
  assert.ok(executeTool(ctxOf(world, "bot_2"), "visit", { place: "图书馆", action: "choose", item: "种植精酿" }).ok);
  assert.equal(farmProduceStarBonus(world, "crop"), 1);
  assert.equal(artisanStarBonus(world, "fruit_jam"), 0);
  for(const b of [bot1,bot2])grantResearchXp(world,b,"farming_ranch",400);
  assert.equal(farmProduceStarBonus(world,"crop"),2);
  grantResearchXp(world,bot1,"engineering",1600);
  for(const item of ["食品工艺师","精品工艺"])assert.ok(executeTool(ctxOf(world),"visit",{place:"图书馆",action:"choose",item}).ok);
  assert.equal(artisanStarBonus(world,"fruit_jam"),2);

  // 实际收获作物与投料果酱桶验证星级继承与叠加（上限 5 星）
  const p = { id: "nf_0", area: "north_field" as const, x: 20, y: 12, tilled: true, wateredToday: false, crop: { id: "parsnip", plantedAt: 0, stage: 4, daysWatered: 4 } };
  world.farm.plots = [p];
  assert.ok(executeTool(ctxOf(world, "bot_1"), "harvest", { area: "north_field" }).ok);
  const harvestedParsnip = bot1.bag.find((i) => i.id === "parsnip")!;
  assert.equal(harvestedParsnip.quality, 2);

  world.farmUpgrades.push("workshop");
  world.farm.machines = [{ id: "m_jam", kind: "preserves_jar", location: "workshop" }];
  assert.ok(executeTool(ctxOf(world, "bot_1"), "craft", { action: "load", item: "防风草" }).ok);
  await advanceDay(world);
  await advanceDay(world);
  assert.ok(executeTool(ctxOf(world, "bot_1"), "craft", { action: "collect" }).ok);
  assert.equal(bot1.bag.find((i) => i.id === "veggie_juice")?.quality, 4);

  // 改选保留等级
  bot1.wallet = Math.max(bot1.wallet, RESPEC_COST + 1000);
  const walletBeforeRespec = bot1.wallet;
  assert.equal(RESPEC_COST, 3000);
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "图书馆", action: "choose", item: "牧场精酿" }).ok);
  assert.equal(bot1.wallet, walletBeforeRespec - RESPEC_COST);
  assert.equal(bot1.research?.farming_ranch.spec, "ranch_artisan");
  assert.equal(bot2.research?.farming_ranch.spec, "crop_artisan"); // bot2 独立不受影响

  // 2. 渔业科：1/2 阶 + 拟饵 + 深海钓手（省体+加星） vs 渔场管事（每 2 级多捕 1 条）
  grantResearchXp(world, bot1, "fishing", LEVEL_THRESHOLDS[3]);
  assert.equal(fishingStarBonus(bot1, "bait_sea_lure"), 2);
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "图书馆", action: "choose", item: "深海钓手" }).ok);
  assert.equal(fishingStarBonus(bot1, "bait_sea_lure"), 2);

  grantResearchXp(world, bot2, "fishing", LEVEL_THRESHOLDS[3]);
  assert.ok(executeTool(ctxOf(world, "bot_2"), "visit", { place: "图书馆", action: "choose", item: "渔场管事" }).ok);
  ensureTownProjects(world).seaTrapLevel = 4;
  ensureTownProjects(world).seaTrapCatch = [];
  const trapRes = tickFishTrapsAtDawn(world);
  assert.equal(trapRes.seaCaught.length, 5 + 2); // 4 级基础 5 条 + floor(4/2)=2 条

  // 3. 矿脉科 & 工程科（无分支，按阶解锁配方）
  grantResearchXp(world, bot1, "mining", LEVEL_THRESHOLDS[2]);
  assert.equal(miningYieldMultiplier(bot1), 1.2);
  const statsL2 = botCombatStats(bot1, world.day);
  grantResearchXp(world, bot1, "mining", LEVEL_THRESHOLDS[3]);
  assert.ok(executeTool(ctxOf(world, "bot_1"), "visit", { place: "图书馆", action: "choose", item: "矿脉勘探" }).ok);
  assert.equal(miningYieldMultiplier(bot1), 1.2);
  assert.equal(statsL2.atk, botCombatStats({ gear: bot1.gear, maxMineFloor: bot1.maxMineFloor }, world.day).atk);

  grantResearchXp(world, bot1, "engineering", LEVEL_THRESHOLDS[3]);
  assert.equal(researchSummary(world, bot1).domains.find((d) => d.id === "engineering")?.unlockedTechs?.length, 3);

  // 上下文、渲染快照与存读档完整保存
  assert.match(buildContext(bot1, world), /图书馆研究·已翻新/);
  assert.equal(toRenderWorld(world).bots.find((b) => b.id === "bot_1")?.research?.libraryRenovated, true);
  const restored = deserializeWorld(serializeWorld(world));
  assert.equal(isProjectCompleted(restored, "rebuild_library"), true);
  assert.equal(restored.bots.get("bot_1")?.research?.farming_ranch.spec, "ranch_artisan");
  assert.equal(restored.bots.get("bot_2")?.research?.fishing.spec, "trap_master");
  assert.equal(restored.bots.get("bot_1")?.bag.find((i) => i.id === "veggie_juice")?.quality, 4);
  assert.ok(fishItem(FISH[0]!).name.length > 0);
});

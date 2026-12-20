import test from "node:test";
import assert from "node:assert/strict";
import { makeWorld } from "../data/init-world.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { executeTool, type ToolCtx } from "../agent/tools.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { botCombatStats, resolveMineDelve } from "../core/mine.ts";
import { projectResources } from "../core/resource-timeline.ts";
import { activeBotBuffs, pantrySeasoningTotal, normalizePantry, handCookingMinutes, findCulinaryRecipe } from "../core/culinary.ts";
import { DAY_START } from "../types.ts";

const persona = {
  name: "食客",
  background: "热衷研究拉拉米山谷料理、烘焙、特调与草药的居民",
  traits: ["细心"],
  speechStyle: "温和",
  likes: ["美食"],
  dislikes: ["饿肚子"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};

function ctxOf(world: GameWorld): ToolCtx {
  const bot = world.bots.get("bot_1")!;
  bot.energy = 100;
  bot.hunger = 80;
  return { world, bot, plan: new ActionPlan(world.time, 240) };
}

async function advanceDay(world: GameWorld): Promise<void> {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("P3-19: 调料槽、星级油酱、玛茜限购蛋奶、三家学艺双槽增益与温蒂代配药剂", async () => {
  const world = new GameWorld(makeWorld({ botPersona: persona }), options);
  const bot = world.bots.get("bot_1")!;
  bot.wallet = 20000;
  bot.bag = [];

  // 1. 麦金百货按 10 份包装买 5 种调料，不占背包，直接入灶台调料槽
  const bagBefore = bot.bag.length;
  const buySalt = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "盐", count: 1 });
  const buySugar = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "糖", count: 1 });
  const buyOil = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "食用油", count: 1 });
  const buyVinegar = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "醋", count: 1 });
  const buySoy = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "buy", item: "酱", count: 1 });
  for (const r of [buySalt, buySugar, buyOil, buyVinegar, buySoy]) {
    assert.equal(r.ok, true, String(r.error));
  }
  assert.equal(bot.bag.length, bagBefore, "调料不应占用背包格");
  assert.equal(bot.wallet, 20000 - (30 + 30 + 40 + 50 + 50));
  assert.equal(pantrySeasoningTotal(world.farm.pantry, "salt"), 10);
  assert.equal(pantrySeasoningTotal(world.farm.pantry, "sugar"), 10);
  assert.equal(pantrySeasoningTotal(world.farm.pantry, "oil"), 10);
  assert.equal(pantrySeasoningTotal(world.farm.pantry, "vinegar"), 10);
  assert.equal(pantrySeasoningTotal(world.farm.pantry, "soy_sauce"), 10);

  // 2. 自产高星压榨油/菜酱倒入对应星级槽 (+10 份)
  bot.bag.push(
    { ...itemStack(catalogItem("pressed_oil")!, 1), quality: 4 },
    { ...itemStack(catalogItem("simmered_veggie_sauce")!, 1), quality: 3 },
  );
  const refillOil = executeTool(ctxOf(world), "craft", { action: "refill_pantry", item: "压榨油", count: 1 });
  const refillSoy = executeTool(ctxOf(world), "craft", { action: "refill_pantry", item: "菜酱", count: 1 });
  assert.equal(refillOil.ok, true, String(refillOil.error));
  assert.equal(refillSoy.ok, true, String(refillSoy.error));
  assert.equal(world.farm.pantry?.oil["4"], 10);
  assert.equal(world.farm.pantry?.soy_sauce["3"], 10);

  // 3. 玛茜每日限购蛋奶（开局第 1 天五折：蛋 22G、奶 35G；限购 2 份；禁售防套利；可煎蛋）
  const walletBeforeMarnie = bot.wallet;
  const buyEggs = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "鸡蛋", count: 2 });
  const buyMilk = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "牛奶", count: 2 });
  assert.equal(buyEggs.ok, true, String(buyEggs.error));
  assert.equal(buyMilk.ok, true, String(buyMilk.error));
  assert.equal(bot.wallet, walletBeforeMarnie - (22 * 2 + 35 * 2));
  const overEgg = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "鸡蛋", count: 1 });
  assert.equal(overEgg.ok, false, "超出每日限购应拒绝");
  const sellEgg = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "sell", item: "农场鸡蛋", count: 1 });
  assert.equal(sellEgg.ok, false, "玛茜特价蛋奶不可出售");
  const shipEgg = executeTool(ctxOf(world), "visit", { place: "出货箱", action: "ship", item: "农场鸡蛋", count: 1 });
  assert.equal(shipEgg.ok, false, "玛茜特价蛋奶不可投出货箱");

  // 4. 默认 4 道菜：煎蛋（使用特价蛋 + 4星油槽 → 触发提星）、田园蔬菜炖锅（夏季变体）、浆果麦片粥
  const cookEgg = executeTool(ctxOf(world), "craft", { action: "cook", item: "煎蛋" });
  assert.equal(cookEgg.ok, true, String(cookEgg.error));
  const friedEggItem = bot.bag.find((i) => i.id === "fried_egg");
  assert.ok(friedEggItem && (friedEggItem.quality ?? 0) >= 3, "优先消耗 4 星压榨油槽应提升煎蛋星级");
  assert.equal(world.farm.pantry?.oil["4"], 9);

  bot.bag.push(
    { id: "tomato", name: "番茄", kind: "crop", count: 1 },
    { id: "summer_squash", name: "西葫芦", kind: "crop", count: 1 },
    { id: "wild_berry", name: "野浆果", kind: "forage", count: 2 },
    { id: "wheat", name: "小麦", kind: "crop", count: 1 },
  );
  const cookStew = executeTool(ctxOf(world), "craft", { action: "cook", item: "田园蔬菜炖锅" });
  assert.equal(cookStew.ok, true, String(cookStew.error));
  assert.equal(cookStew.配方变体, "夏季时蔬");
  const cookPorridge = executeTool(ctxOf(world), "craft", { action: "cook", item: "浆果麦片粥" });
  assert.equal(cookPorridge.ok, true, String(cookPorridge.error));

  // 5. 未学会的配方不可直接制作；三家学艺两步确认（confirm=false 只询问，confirm=true 扣 1 份底料+学配方+给成品）
  const lockedCook = executeTool(ctxOf(world), "craft", { action: "cook", item: "农家煎蛋卷" });
  assert.equal(lockedCook.ok, false);

  world.npcs.get("npc_02")!.friendship[bot.id] = 6;
  const promptLearn = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "learn", item: "农家煎蛋卷" });
  assert.equal(promptLearn.ok, true, String(promptLearn.error));
  assert.ok(promptLearn.待确认学习 === "农家煎蛋卷");
  assert.equal(bot.learnedRecipes?.includes("omelette") ?? false, false, "未确认不应学会");

  const confirmLearn = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "learn", item: "农家煎蛋卷", confirm: true });
  assert.equal(confirmLearn.ok, true, String(confirmLearn.error));
  assert.ok(bot.learnedRecipes?.includes("omelette"));
  assert.ok(bot.bag.some((i) => i.id === "omelette"), "请教确认后应立即获赠 1 份成品");

  // 巴克高级配方（60 好感 + 升级农舍门槛）
  bot.bag.push(itemStack(catalogItem("simmered_stock_jelly")!, 2));
  const lowF = executeTool(ctxOf(world), "visit", { place: "红砖酒馆", action: "learn", item: "山谷丰收大餐", confirm: true });
  assert.equal(lowF.ok, false, "好感不足 60 不能学高级配方");
  world.npcs.get("npc_12")!.friendship[bot.id] = 65;
  const learnFeast = executeTool(ctxOf(world), "visit", { place: "红砖酒馆", action: "learn", item: "山谷丰收大餐", confirm: true });
  assert.equal(learnFeast.ok, true, String(learnFeast.error));

  bot.bag.push(
    { id: "pumpkin", name: "南瓜", kind: "crop", count: 1 },
    { id: "cauliflower", name: "花椰菜", kind: "crop", count: 1 },
    { id: "fish_crucian", name: "鲫鱼", kind: "fish", count: 1 },
  );
  const failHighTier = executeTool(ctxOf(world), "craft", { action: "cook", item: "山谷丰收大餐" });
  assert.equal(failHighTier.ok, false, "初级农舍不能制作高级配方");
  world.farmUpgrades = [...(world.farmUpgrades ?? []), "house_upgrade"];
  const cookFeast = executeTool(ctxOf(world), "craft", { action: "cook", item: "山谷丰收大餐" });
  assert.equal(cookFeast.ok, true, String(cookFeast.error));

  // 菲娅四季轮换金币直购（春季：花香蜜茶 300G）+ 饮品制作
  const buySeasonal = executeTool(ctxOf(world), "visit", { place: "红砖酒馆", action: "buy_recipe" });
  assert.equal(buySeasonal.ok, true, String(buySeasonal.error));
  assert.ok(bot.learnedRecipes?.includes("spring_floral_tea"));
  bot.bag.push(
    { id: "tulip", name: "郁金香", kind: "crop", count: 1 },
    { id: "wild_berry", name: "野浆果", kind: "forage", count: 1 },
  );
  const cookTea = executeTool(ctxOf(world), "craft", { action: "cook", item: "花香蜜茶" });
  assert.equal(cookTea.ok, true, String(cookTea.error));

  // 6. 食物槽与饮料槽共存、同类覆盖
  assert.ok(executeTool(ctxOf(world), "eat", { item: "山谷丰收大餐" }).ok);
  assert.ok(executeTool(ctxOf(world), "eat", { item: "花香蜜茶" }).ok);
  assert.equal(bot.foodBuff?.source, "山谷丰收大餐");
  assert.equal(bot.drinkBuff?.source, "花香蜜茶");
  const combined = activeBotBuffs(bot, world.day);
  assert.ok(combined.totals.atk >= 8 && combined.totals.socialFriendshipBonus >= 3, "食物与饮料 Buff 应同时生效");
  // 再吃煎蛋覆盖食物槽，但不覆盖饮料槽
  assert.ok(executeTool(ctxOf(world), "eat", { item: "煎蛋" }).ok);
  assert.equal(bot.foodBuff?.source, "煎蛋");
  assert.equal(bot.drinkBuff?.source, "花香蜜茶");

  // 7. 温蒂诊所代配药剂（上限 20 份、次日邮箱寄送、不占饮食槽、辉羽复苏剂被动免晕）
  bot.bag.push(
    itemStack(catalogItem("world_tree_resin")!, 2),
    itemStack(catalogItem("refined_fish_oil")!, 2),
    itemStack(catalogItem("lumen_feather")!, 1),
    itemStack(catalogItem("root_dew")!, 1),
  );
  const wendyBrowse = executeTool(ctxOf(world), "visit", { place: "温蒂诊所", action: "browse" });
  assert.equal(wendyBrowse.ok, true, String(wendyBrowse.error));
  const orderBalm = executeTool(ctxOf(world), "visit", { place: "温蒂诊所", action: "commission", item: "树脂铁壁膏", count: 2 });
  const orderRevive = executeTool(ctxOf(world), "visit", { place: "温蒂诊所", action: "commission", item: "辉羽复苏剂", count: 1 });
  assert.equal(orderBalm.ok, true, String(orderBalm.error));
  assert.equal(orderRevive.ok, true, String(orderRevive.error));
  const overCap = executeTool(ctxOf(world), "visit", { place: "温蒂诊所", action: "commission", item: "凝胶创伤膏", count: 18 });
  assert.equal(overCap.ok, false, "超出每日 20 份上限应拒绝");

  // 跨日后邮箱领取药剂
  await advanceDay(world);
  const claimMail = executeTool(ctxOf(world), "visit", { place: "邮箱", action: "gather" });
  assert.equal(claimMail.ok, true, String(claimMail.error));
  assert.ok(bot.bag.some((i) => i.id === "resin_iron_balm" && i.count === 2));
  assert.ok(bot.bag.some((i) => i.id === "lumen_revive_elixir" && i.count === 1));

  // 服用树脂铁壁膏激活独立药剂槽
  const baseDef = botCombatStats(bot, world.day).def;
  assert.ok(executeTool(ctxOf(world), "eat", { item: "树脂铁壁膏" }).ok);
  assert.equal(bot.medicineBuff?.source, "树脂铁壁膏");
  assert.equal(botCombatStats(bot, world.day).def, baseDef + 8);

  // 辉羽复苏剂不可手动吃，在矿洞濒死时自动消耗免晕并恢复 50 HP
  assert.equal(executeTool(ctxOf(world), "eat", { item: "辉羽复苏剂" }).ok, false);
  bot.hp = 1;
  bot.gear = { weaponLevel: 0, armorLevel: 0 };
  const delve = resolveMineDelve(bot, 12, world.day, world.time, true, 0, true);
  assert.equal(delve.revivedByElixir, true, "濒死时应触发辉羽复苏剂免晕");
  assert.equal(delve.report.hpAfter, 50);
  assert.equal(bot.bag.some((i) => i.id === "lumen_revive_elixir"), false, "触发后应消耗 1 份辉羽复苏剂");

  // 8. 存档/读档保留调料槽、已学配方与增益
  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), options);
  const rBot = restored.bots.get("bot_1")!;
  assert.equal(restored.farm.pantry?.oil["4"], 9);
  assert.ok(rBot.learnedRecipes?.includes("omelette"));
  assert.ok(rBot.learnedRecipes?.includes("spring_floral_tea"));
  assert.equal(rBot.medicineBuff?.source, "树脂铁壁膏");
});

test("两份米饭逐份计时、保留星级，第十分钟只完成第一碗",()=>{
  const world=new GameWorld(makeWorld({botPersona:persona}),options);
  const ctx=ctxOf(world), {bot,plan}=ctx;
  bot.position={map:"house",x:3,y:2};
  bot.learnedRecipes=["steamed_rice"];
  bot.bag=[0,4].map(quality=>({id:"rice",name:"水稻",kind:"crop",count:1,quality}));
  const result=executeTool(ctx,"craft",{action:"cook",item:"白米饭",count:2});
  assert.ok(result.ok,String(result.error));
  assert.equal(result.制作,"白米饭×2");
  assert.equal(plan.elapsed,20);
  assert.deepEqual(plan.actions.map(a=>a.until-world.time),[10,20]);
  assert.deepEqual(bot.bag.map(i=>i.quality??0),[4,0]);
  for(const [minute,expected] of [[9,0],[10,1],[19,1],[20,2]]){
    const items=projectResources(world,world.time+minute,plan).bots.get(bot.id)!.bag;
    const total=(id:string)=>items.filter(i=>i.id===id).reduce((sum,i)=>sum+i.count,0);
    assert.equal(total("steamed_rice"),expected);
    assert.equal(total("rice"),2-expected);
  }
  for(const a of plan.actions)assert.equal(a.resourceChanges?.flatMap(c=>c.bag??[]).filter(i=>i.id==="steamed_rice")[0]?.count,1);
});

test("整批校验，不够两份不动用第一份；走一次路，每份都耗油",()=>{
  const world=new GameWorld(makeWorld({botPersona:persona}),options);
  const ctx=ctxOf(world),{bot,plan}=ctx;
  bot.position={map:"house",x:7,y:3};
  bot.bag=[itemStack(catalogItem("egg")!,2)];
  world.farm.pantry=normalizePantry({oil:{0:1}});
  const cook=(count:number)=>executeTool(ctx,"craft",{action:"cook",item:"煎蛋",count});
  for(const count of [0,-1,1.5,2])assert.equal(cook(count).ok,false);
  assert.equal(plan.elapsed,0);
  assert.equal(bot.bag[0]?.count,2);
  assert.equal(world.farm.pantry.oil[0],1);
  world.farm.pantry=normalizePantry({oil:{0:2}});
  assert.equal(executeTool({...ctx,plan:new ActionPlan(world.time,19)},"craft",{action:"cook",item:"煎蛋",count:2}).ok,false);
  assert.equal(bot.bag[0]?.count,2);
  assert.ok(cook(2).ok);
  assert.equal(plan.actions.filter(a=>a.type==="go").length,1);
  assert.equal(world.farm.pantry.oil[0]??0,0);
  assert.equal(bot.bag[0]?.count,2);
  assert.equal(bot.bag[0]?.id,"fried_egg");
  assert.deepEqual(["白米饭","面包","奶酪焗时蔬","山谷丰收大餐"].map(q=>handCookingMinutes(findCulinaryRecipe(q)!)),[10,15,20,30]);
});

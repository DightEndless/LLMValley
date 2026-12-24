import { catalogItem, itemStack } from "../data/items.ts";
import { FISH, rollCatch, DEFAULT_FISHING } from "../data/fish.ts";
import { prepareHarvest } from "../core/harvest.ts";
import { CULINARY_RECIPES } from "../core/culinary.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTown } from "../core/new-town.ts";
import { GameWorld, ActionPlan } from "../core/world.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { workCost, morningEnergy, digest } from "../core/appetite.ts";
import { executeTool } from "../agent/tools.ts";

const options = { agent: async () => ({ nextWakeIn: 60 }) };
function fresh() {
  const town = createTown({ residents: [{ name: "小奇" }] });
  assert.ok(town.ok);
  return new GameWorld(town.world, options);
}
test("饭前饭后体力预算，失败不扣，空腹仍可钓鱼",()=>{
  const world=fresh(), bot=world.bots.get("bot_1")!;
  for(const [h,c] of [[0,7.5],[1,6.25],[19,6.25],[20,5],[79,5],[80,4.5]] as const){
    bot.hunger=h;
    assert.equal(workCost(bot,5,world.day),c);
  }
  bot.hunger=0;
  const plan=new ActionPlan(world.time,240);
  bot.energy=14.5;
  assert.equal(executeTool({world,bot,plan},"fish",{spot:"lake_pier"}).ok,false);
  assert.equal(bot.energy,14.5);
  bot.energy=15;
  const result=executeTool({world,bot,plan},"fish",{spot:"lake_pier"});
  assert.ok(result.ok,JSON.stringify(result));
  assert.equal(bot.energy,0);
});
test("读档不重复消耗，睡眠不扣，饥饿不致死也不回血",()=>{
  const w=fresh(), b=w.bots.get("bot_1")!;
  b.hunger=1;
  const start=w.time;
  w.advanceClock(start+9);
  const next=new GameWorld(deserializeWorld(serializeWorld(w)),options);
  const bot=next.bots.get(b.id)!;
  next.advanceClock(start+70);
  w.advanceClock(start+70);
  assert.deepEqual([bot.hunger,bot.hp],[0,97]);
  assert.equal(b.hp,bot.hp);
  digest(bot,0,3000);
  assert.equal(bot.hp,20);
  bot.hp=10;
  digest(bot,0,60);
  assert.equal(bot.hp,10);
  bot.hunger=30;bot.asleep=true;
  digest(bot,0,240);
  assert.equal(bot.hunger,30);
  assert.deepEqual([0,10,40].map(h=>morningEnergy(h,false)),[60,80,100]);
  assert.deepEqual([0,10,40].map(h=>morningEnergy(h,true)),[75,95,100]);
});

function meal(...ids: string[]) {
  const world = fresh(), bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time, 480);
  bot.bag = ids.map(id => itemStack(catalogItem(id)!, 1));
  const ctx = { world, bot, plan };
  for (const item of ids) assert.ok(executeTool(ctx, "eat", { item }).ok, item);
  return ctx;
}

test("料理说明与目录一致；鱼菜生食有星级加成，恢复封顶", () => {
  for (const r of CULINARY_RECIPES) {
    const i = catalogItem(r.id)!;
    const hp = i.hpGain === undefined ? "" : "，生命 +" + i.hpGain;
    assert.ok(r.desc.includes("饱腹 +" + i.hungerGain + "，体力 +" + i.energyGain + hp), r.name);
    if (i.hpGain === undefined) assert.doesNotMatch(r.desc, /生命/, r.name);
  }
  const ctx = meal(), { bot } = ctx;
  bot.bag = [{ id:"fish_crucian", kind:"fish", name:"鲫鱼", quality:2, count:1 },
    { id:"carrot", kind:"crop", name:"胡萝卜", count:1 }];
  bot.hunger = bot.energy = 60;
  assert.ok(executeTool(ctx,"eat",{item:"鲫鱼"}).ok);
  assert.deepEqual([bot.hunger,bot.energy],[84,70]);
  assert.ok(executeTool(ctx,"eat",{item:"胡萝卜"}).ok);
  assert.deepEqual([bot.hunger,bot.energy],[100,78]);
});

test("双槽按批省体，先扣增益再算饱腹；次日失效", () => {
  const ctx = meal("fried_egg","fresh_veggie_fruit_drink"), { world, bot } = ctx;
  assert.equal(workCost(bot, 6, world.day, "farm"), 3.6);
  assert.equal(workCost(bot, 6, world.day, "forage"), 4.5);
  assert.equal(workCost(bot, 6, world.day+1, "farm"), 5.4);
  assert.equal(workCost(bot, 1, world.day, "farm"), 0.9);
  bot.energy = 3.6;
  const result = executeTool(ctx, "till", { area:"new", count:3 });
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(bot.energy,0);
  assert.equal(bot.hunger,99.28);
});

test("果粥只省采集体力，换餐不叠加", () => {
  const ctx = meal("fried_egg","berry_porridge"), { bot, world } = ctx;
  assert.equal(workCost(bot, 6, world.day, "farm"),5.4);
  bot.hunger = 50;
  bot.energy = 2;
  const result = executeTool(ctx,"forage",{node:"berry_thicket"});
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(bot.energy,0);
});

test("手收按格升星，背包和收获记录一致", t => {
  const { world, bot } = meal("veggie_stew");
  t.mock.method(Math, "random", () => 0.04);
  const result = prepareHarvest(world,bot,[{id:"a",area:"free",x:1,y:1,tilled:true,wateredToday:false,
    crop:{id:"carrot",plantedAt:0,stage:4,daysWatered:4}}],"farm");
  assert.equal(result.entries[0]!.item.quality,1);
  assert.equal(result.bag[0]!.quality,1);
});

test("特调在抛竿时锁定；咬钩和稀鱼抽取独立，不绕过竿等级", t => {
  const ctx = meal("basil_sea_breeze");
  assert.ok(executeTool(ctx,"fish",{spot:"lake_pier"}).ok);
  const args = ctx.plan.actions.at(-1)!.args!;
  assert.deepEqual([args.fishingBiteBonus,args.rareFishBonus],[0.15,0.12]);
  const common = FISH.find(f => f.id === "fish_crucian")!;
  const rare = FISH.find(f => f.id === "fish_conger")!;
  let rolls = [0,0.85,0,0];
  t.mock.method(Math,"random",()=>rolls.shift() ?? 0);
  assert.equal(rollCatch([common],"sunny",{...DEFAULT_FISHING,fishingBiteBonus:0.15}).kind,"caught");
  const setup = { ...DEFAULT_FISHING, rareFishBonus:0.12 };
  for (const rodLevel of [1,2]) {
    const r = rollCatch([common,rare],"cloudy",{...setup,rodLevel});
    assert.ok(r.kind === "caught");
    assert.equal(r.item.id, rodLevel === 1 ? common.id : rare.id);
  }
});

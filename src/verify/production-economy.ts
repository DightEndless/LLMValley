import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool, toolShop } from "../agent/tools.ts";
import { CULINARY_RECIPES, prepareCookingBatch, normalizePantry } from "../core/culinary.ts";
import { resolveMachineJob } from "../core/crafting.ts";
import { itemSellPrice } from "../core/inventory.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { GameWorld, ActionPlan } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { cropById } from "../data/game-data.ts";
import type { Item } from "../types.ts";

function stack(id: string, count = 1): Item {
  const crop = cropById(id);
  return crop ? { id, kind: "crop", name: crop.name, count } : itemStack(catalogItem(id)!, count);
}
function recipe(id: string) {
  return CULINARY_RECIPES.find(r => r.id === id)!;
}
function fresh() {
  return new GameWorld(makeWorld({ botPersona: {
    name: "小禾", background: "", traits: [], speechStyle: "", likes: [], dislikes: [],
  } }), { agent: async () => ({ nextWakeIn: 120 }), weatherRoller: () => ({ type: "sunny", temp: 16 }) });
}
function ctx(world: GameWorld) {
  return { world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) };
}

test("机器目录按需试算背包第一批作物，保留原目录、不耗时不扣料",()=>{
  const c=ctx(fresh());
  c.bot.bag=[{...stack("pumpkin"),quality:5},stack("pumpkin")];
  const before=structuredClone(c.bot.bag);
  const plain=executeTool(c,"craft",{action:"list"});
  assert.ok(!("作物试算" in plain));
  const quote=executeTool(c,"craft",{action:"list",item:"南瓜"});
  assert.ok(quote.ok && "机器配方" in quote);
  assert.match(JSON.stringify(quote),/"比直售多G":1036/);
  assert.deepEqual(c.bot.bag,before);
  assert.equal(c.plan.actions.length,0);
});

test("同名果酒继承实际果浆基价，提星只结算一次；试算不消耗库存", () => {
  const pantry = normalizePantry({ sugar: 1 });
  for (const [fruit, basis, price] of [["apple", 527, 1001], ["grape", 342, 650]] as const) {
    const job = resolveMachineJob("simmering_kettle", stack(fruit), 1);
    assert.ok(job.ok);
    const bag = [stack("grape", 2), job.job.output];
    const batch = prepareCookingBatch(recipe("red_brick_fruit_wine"), bag, pantry);
    assert.ok(batch.ok);
    assert.equal(batch.basis, basis);
    assert.equal(batch.dish.unitPrice, price);
    assert.equal(batch.quality, 1);
    assert.equal(itemSellPrice(batch.dish), Math.round(price * 1.2));
    assert.equal(bag[0]!.count, 2);
    assert.equal(pantry.sugar, 1);
    assert.equal(batch.pantryTaken.nextPantry.sugar, 0);
  }
});

test("外购法棍与自产批次分开定价，缺料、缺调料不消耗", () => {
  const r = recipe("caviar_butter_toast");
  const pantry = normalizePantry({ oil: { "0": 1 } });
  const bag = [stack("garlic_baguette"), { ...stack("caviar"), unitPrice: 500 }, stack("artisan_cheese")];
  assert.equal(prepareCookingBatch(r, bag, undefined).ok, false);
  assert.equal(prepareCookingBatch(r, bag.slice(1), pantry).ok, false);
  assert.equal(pantry.oil["0"], 1);
  assert.equal(itemSellPrice(bag[0]!), 16);
  for (const [cost, price] of [[undefined, 1514], [95, 1646]] as const) {
    const batch = prepareCookingBatch(r, bag.map(x => x.id === "garlic_baguette" && cost ? { ...x, unitPrice: cost } : x), pantry);
    assert.ok(batch.ok);
    assert.equal(itemSellPrice(batch.dish), price);
  }
});

test("手作焗菜沿用动态售价，混合旧档、星级批次部分出货，存读后次晨按栈到账", async () => {
  const world = fresh();
  const { bot } = ctx(world);
  bot.learnedRecipes = ["cheese_gratin"];
  world.farm.pantry = normalizePantry({ salt: 1 });
  bot.bag = [stack("artisan_cheese"), stack("broccoli"), stack("tomato")];
  const list = executeTool(ctx(world), "craft", { action: "list" });
  assert.match(JSON.stringify(list), /投入约278G，成品473G/);
  const cook = executeTool(ctx(world), "craft", { action: "cook", item: "奶酪焗时蔬" });
  assert.ok(cook.ok, String(cook.error));
  assert.equal(bot.bag[0]?.unitPrice, 473);
  bot.bag.push(stack("cheese_gratin"), { ...stack("cheese_gratin", 2), quality: 2, unitPrice: 500 });
  const ship = executeTool(ctx(world), "ship", { item: "奶酪焗时蔬", count: 3 });
  assert.ok(ship.ok, String(ship.error));
  assert.equal(ship.预估收入, "1318 G");
  assert.equal(bot.bag[0]?.count, 1);
  assert.equal(bot.bag[0]?.unitPrice, 500);
  const restored = deserializeWorld(serializeWorld(world));
  assert.equal(restored.farm.storage.length, 3);
  const resumed = new GameWorld(restored, { agent: async () => ({ nextWakeIn: 120 }) });
  const start = resumed.day;
  while (resumed.day === start) assert.ok(await resumed.step());
  assert.equal(ctx(resumed).bot.wallet, bot.wallet + 1318);
});

test("商店卖出多批次按实际取用数量结算", () => {
  const world = fresh();
  const { bot } = ctx(world);
  bot.bag = [{ ...stack("cheese_gratin"), unitPrice: 473 }, stack("cheese_gratin", 2)];
  const before = bot.wallet;
  const result = toolShop(ctx(world), { action: "sell", item: "奶酪焗时蔬", count: 2 });
  assert.ok(result.ok, String(result.error));
  assert.equal(bot.wallet, before + 618);
  assert.equal(bot.bag[0]?.count, 1);
});

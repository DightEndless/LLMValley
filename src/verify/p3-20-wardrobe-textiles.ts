import test from "node:test";
import assert from "node:assert/strict";
import { makeWorld } from "../data/init-world.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { executeTool, type ToolCtx } from "../agent/tools.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { APPEARANCE_VERSION } from "../character/appearance.ts";

const persona = {
  name: "时尚农夫",
  background: "热衷在拉拉米山谷织布换装和找克莱儿做造型的居民",
  traits: ["爱美"],
  speechStyle: "轻快",
  likes: ["布料"],
  dislikes: ["撞衫"],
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

test("P3-20: 衣柜织物解锁、克莱儿造型理发、玛茜每日限购织物与 40 格背包皮料", () => {
  const world = new GameWorld(makeWorld({ botPersona: persona }), options);
  const bot = world.bots.get("bot_1")!;
  bot.appearance = { __version: APPEARANCE_VERSION, body: "human", gender: "female", outfit: { top: "tshirt", bottom: "pants", shoes: "boots", hairStyle: "short", hairColor: "#333333" } };
  bot.wallet = 20000;
  bot.bag = [];

  // 1. 捏脸/瞳色/体型随时免费可调
  const faceRes = executeTool(ctxOf(world), "wardrobe", { action: "wear", eyeColor: "#2255aa", faceShape: "oval" });
  assert.equal(faceRes.ok, true, String(faceRes.error));

  // 2. 农舍衣柜禁止直接更换发型/发色，提示去语花找克莱儿
  const denyHair = executeTool(ctxOf(world), "wardrobe", { action: "wear", hairStyle: "long" });
  assert.equal(denyHair.ok, false, "农舍衣柜不应允许直接改发型");
  assert.match(String(denyHair.error), /发型/);

  // 3. 前往语花造型区找克莱儿花 150 G 更换发型与发色
  const walletBeforeSalon = bot.wallet;
  const salonRes = executeTool(ctxOf(world), "visit", { place: "语花", action: "hair", hairStyle: "long", hairColor: "#4a2e1f" });
  assert.equal(salonRes.ok, true, String(salonRes.error));
  assert.equal(bot.wallet, walletBeforeSalon - 150);
  assert.equal((bot.appearance.outfit as Record<string, unknown>).hairStyle, "long");
  assert.equal((bot.appearance.outfit as Record<string, unknown>).hairColor, "#4a2e1f");

  // 4. 未拥有新服饰在无织物时无法穿戴
  const origTop = (bot.unlockedWardrobe?.find((k) => k.startsWith("top:")) ?? "top:tshirt").slice(4);
  const newTop = origTop === "maid_dress" ? "plaid_shirt" : "maid_dress";
  const denyCloth = executeTool(ctxOf(world), "wardrobe", { action: "wear", top: newTop });
  assert.equal(denyCloth.ok, false, "无织物时不能穿未解锁上衣");

  // 5. 玛茜牧场每日限购 1 块织物（毛呢布 420G / 羽绒布 460G，合计每日 1 块）
  const buyCloth = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "毛呢布", count: 1 });
  assert.equal(buyCloth.ok, true, String(buyCloth.error));
  assert.ok(bot.bag.some((i) => i.id === "wool_cloth" && i.count === 1));
  const overCloth = executeTool(ctxOf(world), "visit", { place: "玛茜牧场", action: "buy", item: "羽绒布", count: 1 });
  assert.equal(overCloth.ok, false, "每日限购 1 块织物应拦截第 2 块");

  // 6. 先预览新上衣（不扣织物、不改当前外观），再保存消耗 1 块毛呢布永久解锁；之后免费换回旧上衣、再免费穿回新上衣
  const prevTop = executeTool(ctxOf(world), "wardrobe", { action: "preview", top: newTop });
  assert.equal(prevTop.ok, true, String(prevTop.error));
  assert.equal(prevTop.saved, false);
  assert.equal(prevTop.需要织物, 1);
  assert.equal(bot.bag.some((i) => i.id === "wool_cloth" && i.count === 1), true, "预览不应消耗织物");
  assert.equal((bot.appearance.outfit as Record<string, unknown>).top, origTop, "预览不应修改当前外观");

  const unlockTop = executeTool(ctxOf(world), "wardrobe", { action: "save", top: newTop });
  assert.equal(unlockTop.ok, true, String(unlockTop.error));
  assert.equal(bot.bag.some((i) => i.id === "wool_cloth"), false, "应消耗 1 块毛呢布");
  assert.ok(bot.unlockedWardrobe?.includes(`top:${newTop}`));

  const backOrig = executeTool(ctxOf(world), "wardrobe", { action: "wear", top: origTop });
  assert.equal(backOrig.ok, true, String(backOrig.error));
  const freeAgain = executeTool(ctxOf(world), "wardrobe", { action: "wear", top: newTop });
  assert.equal(freeAgain.ok, true, "已解锁服饰应永久免费再穿");

  // 6b. 换整套预设：先预览提示需 5 织物 + 150 G（不扣费），保存后一次性扣 5 织物 + 150 G 并同步换上预设发型
  const prevPreset = executeTool(ctxOf(world), "wardrobe", { action: "preview", preset: "whale_f" });
  assert.equal(prevPreset.ok, true, String(prevPreset.error));
  assert.equal(prevPreset.saved, false);
  assert.equal(prevPreset.需要织物, 5);
  assert.equal(prevPreset.需要金币, "150 G");
  assert.equal(prevPreset.可立即保存, false);
  const failPreset = executeTool(ctxOf(world), "wardrobe", { action: "save", preset: "whale_f" });
  assert.equal(failPreset.ok, false, "织物不足 5 块不能保存整套预设");

  bot.bag.push(itemStack(catalogItem("wool_cloth")!, 3), itemStack(catalogItem("down_cloth")!, 2));
  const walletBeforePreset = bot.wallet;
  const okPreset = executeTool(ctxOf(world), "wardrobe", { action: "save", preset: "whale_f" });
  assert.equal(okPreset.ok, true, String(okPreset.error));
  assert.equal(bot.wallet, walletBeforePreset - 150);
  assert.equal(bot.bag.some((i) => i.id === "wool_cloth" || i.id === "down_cloth"), false, "整套预设应消耗 5 块织物");
  assert.equal((bot.appearance.outfit as Record<string, unknown>).top, "maid_dress");
  assert.equal((bot.appearance.outfit as Record<string, unknown>).hairStyle, "atelier_whale_f");
  assert.equal((bot.appearance.outfit as Record<string, unknown>).hairColor, "#305adc", "整套预设应同步换上预设发型发色");

  // 7. 40 格终极探险背包除金币外需要牛皮×2 + 毛呢布×2
  assert.equal(executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "大号帆布背包" }).ok, true);
  const failBag40 = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "终极探险背包" });
  assert.equal(failBag40.ok, false, "缺牛皮与毛呢布时不能升级 40 格背包");
  bot.bag.push(itemStack(catalogItem("cowhide")!, 2), itemStack(catalogItem("wool_cloth")!, 2));
  const okBag40 = executeTool(ctxOf(world), "visit", { place: "麦金百货", action: "upgrade", item: "终极探险背包" });
  assert.equal(okBag40.ok, true, String(okBag40.error));
  assert.equal(bot.bagCapacity, 40);

  // 8. 存读档保留已解锁衣柜列表
  const restored = new GameWorld(deserializeWorld(serializeWorld(world)), options);
  const rBot = restored.bots.get("bot_1")!;
  assert.ok(rBot.unlockedWardrobe?.includes(`top:${newTop}`));
});

test("自制图纸：试穿、拒绝非法图纸、首次解锁、存档恢复与换色复穿",()=>{
  const world = new GameWorld(makeWorld({botPersona:persona}),options);
  const bot = world.bots.get("bot_1")!;
  bot.bag=[itemStack(catalogItem("wool_cloth")!,1)];
  const piece={slot:"layer",name:"落叶短披肩",color:"#ff9900",boxes:[["base",2,7,3,2,1,1,"mirror"]]};
  const wear=(action:string,pattern:string)=>executeTool(ctxOf(world),"wardrobe",{action,pattern});
  const before=structuredClone(bot.appearance);
  const preview=wear("preview",JSON.stringify(piece));
  assert.equal(preview.需要织物,1);
  assert.equal(preview.saved,false);
  assert.equal(wear("save",JSON.stringify({...piece,script:"bad"})).ok,false);
  assert.deepEqual(bot.appearance,before);
  assert.equal(bot.bag[0]?.count,1);
  assert.equal(wear("save",JSON.stringify(piece)).ok,true);
  assert.equal(bot.bag.length,0);
  const restored=new GameWorld(deserializeWorld(serializeWorld(world)),options);
  const outfit=restored.bots.get("bot_1")!.appearance.outfit as Record<string,unknown>;
  assert.deepEqual(outfit.customParts,{layer:piece});
  assert.equal(wear("save","layer").ok,true);
  assert.equal(wear("save",JSON.stringify({...piece,name:"新款"})).ok,false);
  assert.equal(wear("save",JSON.stringify({...piece,color:"#112233"})).ok,true);
});

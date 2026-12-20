import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { ensureAutomation } from "../core/automation.ts";
import { createFarmAnimal } from "../core/livestock.ts";
import { enqueueMail, refreshDailyCommissions } from "../core/mailbox.ts";
import { resolveNpcAppearance, talkToNpc } from "../core/npcs.ts";
import { plantFruitTree } from "../core/orchard.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ensureTownProjects, townProjectsSummary } from "../core/town-projects.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { loadNpcRoster } from "../data/npcs.ts";
import { toRenderWorld } from "../render/export-state.ts";

const persona = {
  name: "契约校验员",
  background: "专精检查前后端数据契约与镇民换装表现的观察者",
  traits: ["细致"],
  speechStyle: "简练",
  likes: ["苹果"],
  dislikes: ["缺字段"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);
const ctxOf = (world: GameWorld) => ({
  world,
  bot: world.bots.get("bot_1")!,
  plan: new ActionPlan(world.time, 240),
});

function outfitTop(outfit: unknown): unknown {
  assert.ok(outfit && typeof outfit === "object" && "top" in outfit);
  return outfit.top;
}

test("7 位双形态镇民加载、离岗/克莱儿温室动态换装、目击记录与存读档兼容", async () => {
  const roster = loadNpcRoster();
  const dualIds = ["npc_02", "npc_04", "npc_05", "npc_06", "npc_13", "npc_16", "npc_18"] as const;
  for (const id of dualIds) {
    const def = roster.find((n) => n.id === id);
    assert.ok(def?.alternateAppearances && Object.keys(def.alternateAppearances).length > 0, `${id} 缺少 alternateAppearances`);
  }

  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 1) 麦琪在店里穿工作服，去广场后换上常服并由同图目击记入 seenNpcForms
  const maggie = world.npcs.get("npc_02")!;
  assert.equal(resolveNpcAppearance(world, maggie, "in_shop_general").isFormB, false);
  const plazaForm = resolveNpcAppearance(world, maggie, "town");
  assert.equal(plazaForm.isFormB, true);
  assert.equal(outfitTop(plazaForm.appearance.outfit), "npc_baker_casual_dress");

  maggie.position = { map: "town", x: 34, y: 21 };
  maggie.currentAction = undefined;
  bot.position = { map: "town", x: 33, y: 21 };
  const snap = toRenderWorld(world);
  const renderMaggie = snap.npcs.find((n) => n.id === "npc_02")!;
  assert.equal(outfitTop(renderMaggie.appearance.outfit), "npc_baker_casual_dress");
  assert.ok(snap.seenNpcForms.includes("npc_02"));

  // 2) 叶琳：在森林巡护（forest）穿斗篷，进镇（town）换草木染亚麻常服
  const yelin = world.npcs.get("npc_16")!;
  assert.equal(resolveNpcAppearance(world, yelin, "forest").isFormB, false);
  assert.equal(resolveNpcAppearance(world, yelin, "in_forest_cabin").isFormB, false);
  assert.equal(outfitTop(resolveNpcAppearance(world, yelin, "town").appearance.outfit), "npc_ranger_linen");

  // 3) 克莱儿防剧透门控：未解锁好感/秘密时不穿外骨骼；好感>=61且照料花圃或入温室时切换并写入 seenNpcForms
  const claire = world.npcs.get("npc_04")!;
  claire.activity = "照料花圃";
  assert.equal(resolveNpcAppearance(world, claire, "in_shop_flower").isFormB, false);
  claire.friendship[bot.id] = 65;
  const exo = resolveNpcAppearance(world, claire, "in_shop_flower");
  assert.equal(exo.isFormB, true);
  assert.equal(outfitTop(exo.appearance.outfit), "npc_claire_exoskeleton");
  claire.position = { map: "in_shop_flower", x: 5, y: 5 };
  claire.currentAction = undefined;
  bot.position = { map: "in_shop_flower", x: 5, y: 6 };
  await talkToNpc(world, claire, bot, world.time, "花苗长得真好");
  assert.ok(world.seenNpcForms?.includes("npc_04"));

  // 存读档保留 seenNpcForms，旧档缺失时默认为 []
  const saved = serializeWorld(world);
  const loaded = deserializeWorld(saved);
  assert.ok(loaded.seenNpcForms?.includes("npc_02"));
  assert.ok(loaded.seenNpcForms?.includes("npc_04"));
  delete saved.world.seenNpcForms;
  const legacyLoaded = deserializeWorld(saved);
  assert.deepEqual(legacyLoaded.seenNpcForms, []);
});

test("果园 3D 导出、山谷手册 4 处字段对齐、工程渐进揭晓与催化剂图标存在性", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;

  // 1) 真实种下果树后，toRenderWorld().fruitTrees 应导出果园树列表
  const planted = plantFruitTree(world, "桃树", 8, 8);
  assert.equal(planted.ok, true);

  // 2) 工坊自动化解锁与槽位字段对齐
  const auto = ensureAutomation(world);
  auto.siloBuilt = true;
  auto.hubLevel = 1;
  auto.inputBin.push(itemStack(catalogItem("wood")!, 12));
  auto.outputBin.push(itemStack(catalogItem("bread")!, 3));

  // 3) 畜牧 readyProduct 兼容字段对齐
  world.farmUpgrades.push("coop");
  const hen = createFarmAnimal("chicken", 0);
  hen.name = "小芦花";
  hen.ageDays = 5;
  hen.readyProduce = itemStack(catalogItem("egg")!, 1);
  (world.farm.animals ??= []).push(hen);

  // 4) 邮箱与委托字段对齐
  enqueueMail(world, {
    day: world.day,
    fromId: "npc_14",
    fromName: "老怀特",
    subject: "灯塔修缮来信",
    body: "老灯塔正等着铜锭和石头。",
  });
  refreshDailyCommissions(world, world.day);

  // 5) 长期工程：默认 undiscovered -> 满足细化揭晓门槛（结识老怀特+雷恩且天数>5）后灯塔 discovered=true -> 翻新图书馆修复 rebuild_library 判断
  const tp = ensureTownProjects(world);
  assert.equal(townProjectsSummary(world).projects.every((p) => p.discovered === false), true);
  const white = world.npcs.get("npc_14")!;
  const wren = world.npcs.get("npc_05")!;
  await talkToNpc(world, white, bot, world.time, "灯塔近况如何");
  assert.equal(townProjectsSummary(world).projects.find((p) => p.id === "rebuild_lighthouse")?.discovered, false);
  world.day = 6;
  refreshDailyCommissions(world, world.day);
  await talkToNpc(world, wren, bot, world.time, "灯塔铁箍松动了");
  assert.equal(townProjectsSummary(world).projects.find((p) => p.id === "rebuild_lighthouse")?.discovered, true);
  assert.equal(townProjectsSummary(world).projects.find((p) => p.id === "rebuild_pier")?.discovered, false);
  tp.projects.rebuild_library.completedDay = 1;
  // 主动浏览旧码头工程也触发揭晓
  bot.position = { map: "town", x: 34, y: 21 };
  assert.equal(executeTool(ctxOf(world), "visit", { place: "旧码头", action: "browse" }).ok, true);

  const render = toRenderWorld(world) as unknown as {
    fruitTrees: Array<{ kind: string; name: string }>;
    automation: { unlocked?: boolean; usedSlots?: number; maxSlots?: number; rawSiloCount?: number; productSiloCount?: number };
    livestock: { animals: Array<{ readyProduce?: string; readyProduct?: string }> };
    mailbox: { recent: Array<{ title?: string; from?: string }> };
    dailyCommissions: Array<{ title?: string; giver?: string; item?: string; need?: number; reward?: number; completed?: boolean }>;
    townProjects: { libraryRenovated?: boolean; projects: Array<{ id: string; discovered?: boolean }> };
  };

  assert.equal(render.fruitTrees.length, 1);
  assert.equal(render.fruitTrees[0]!.name, "桃树");

  assert.equal(render.automation.unlocked, true);
  assert.equal(render.automation.maxSlots, 16);
  assert.equal(render.automation.rawSiloCount, 12);
  assert.equal(render.automation.productSiloCount, 3);

  assert.equal(render.livestock.animals[0]!.readyProduct, "农场鸡蛋×1");
  assert.equal(render.livestock.animals[0]!.readyProduce, "农场鸡蛋×1");

  const lighthouseMail = render.mailbox.recent.find((m) => m.title === "灯塔修缮来信");
  assert.ok(lighthouseMail);
  assert.equal(lighthouseMail.from, "老怀特");

  assert.ok(render.dailyCommissions.length > 0);
  const c0 = render.dailyCommissions[0]!;
  assert.ok(typeof c0.title === "string" && c0.title.includes("×"));
  assert.ok(typeof c0.giver === "string" && c0.giver.length > 0);
  assert.ok(typeof c0.item === "string" && typeof c0.need === "number" && typeof c0.reward === "number");
  assert.equal(c0.completed, false);

  assert.equal(render.townProjects.libraryRenovated, true);
  assert.equal(render.townProjects.projects.find((p) => p.id === "rebuild_lighthouse")?.discovered, true);
  assert.equal(render.townProjects.projects.find((p) => p.id === "rebuild_pier")?.discovered, true);

  // 6) 存读档保留 discoveredProjects
  const reloaded = deserializeWorld(serializeWorld(world));
  assert.equal(townProjectsSummary(reloaded).projects.find((p) => p.id === "rebuild_lighthouse")?.discovered, true);

  // 7) 树灵培育剂 32x32 PNG 图标存在且维度正确
  const png = readFileSync("assets/items/world_tree_catalyst.png");
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 32);
  assert.equal(png.readUInt32BE(20), 32);
});

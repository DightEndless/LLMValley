import { sampleNotices } from "./sample-notices.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_SEPARATION, computeSeparationTargets } from "../../client/modules/character/separation.ts";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { isWalkableCell, route } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS, interiorGuest } from "../data/interiors.ts";
import { loadNpcRoster, resolveNpcPlace } from "../data/npcs.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START } from "../types.ts";

const persona = { name: "小风", background: "刚来到拉拉米山谷的农场主", traits: [], speechStyle: "", likes: [], dislikes: [] };
const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 16 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);
const ctxOf = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });

async function advanceDay(world: GameWorld) {
  const day = world.day;
  while (world.day === day) assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("室外多点分散与前端软碰撞间距：同地标多人互不重叠且全可行走", () => {
  const roster = loadNpcRoster();
  const plazaUsers = roster.filter((n) =>
    [...n.schedule.default, ...n.schedule.rain ?? []].some((s) => s.map === "town" && s.place === "plaza_notice_board"));
  assert.ok(plazaUsers.length >= 4);
  const plazaCoords = plazaUsers.map((n) => resolveNpcPlace({ map: "town", place: "plaza_notice_board" }, n.id));
  for (const pt of plazaCoords) assert.ok(isWalkableCell(pt));
  assert.equal(new Set(plazaCoords.map((p) => `${p.x},${p.y}`)).size, plazaUsers.length);

  const pierUsers = roster.filter((n) =>
    [...n.schedule.default, ...n.schedule.rain ?? []].some((s) => s.map === "beach" && s.place === "sea_pier"));
  assert.ok(pierUsers.length >= 2);
  const pierCoords = pierUsers.map((n) => resolveNpcPlace({ map: "beach", place: "sea_pier" }, n.id));
  for (const pt of pierCoords) assert.ok(isWalkableCell(pt));
  assert.equal(new Set(pierCoords.map((p) => `${p.x},${p.y}`)).size, pierUsers.length);

  // 未传 npcId 时保持首个可站立位置
  assert.deepEqual(resolveNpcPlace({ map: "town", place: "plaza_notice_board" }), { map: "town", x: 34, y: 22 });

  // 前端软碰撞 MIN_SEPARATION 为 1.05 且同点双人展开间距达到 1.05
  assert.equal(MIN_SEPARATION, 1.05);
  const targets = computeSeparationTargets([
    { id: "a", x: 10, z: 10 },
    { id: "b", x: 10, z: 10 },
  ]);
  const a = targets.get("a")!;
  const b = targets.get("b")!;
  const dist = Math.hypot((10 + b.ox) - (10 + a.ox), (10 + b.oz) - (10 + a.oz));
  assert.ok(dist >= MIN_SEPARATION - 1e-6, `实际间距 ${dist} 应 >= ${MIN_SEPARATION}`);
});

test("海克 9 天周期出海离镇：第 1–3 天在港，第 4–9 天出海并显示倒计时，第 10 天归港且支持存档恢复", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const sailor = world.npcs.get("npc_09")!;
  assert.equal(sailor.away, undefined, "第 1 天海克应在港");

  // 第 1-3 天均在港
  await advanceDay(world);
  await advanceDay(world);
  assert.equal(world.day, 3);
  assert.equal(sailor.away, undefined);

  // 第 4 天 06:00 出海远航（预计 6 天后归港）
  await advanceDay(world);
  assert.equal(world.day, 4);
  assert.deepEqual(sailor.away, { reason: "出海远航", returnDay: 10 });
  assert.match(sailor.activity, /6 天后归港/);
  assert.ok(!world.queue.some((ev) => ev.type === "npc_schedule" && ev.npc === "npc_09"));

  // 出海期间禁止交谈/送礼，上下文、渲染快照均有倒计时
  bot.position = { ...sailor.position };
  bot.bag = [{ id: "bread", name: "面包", kind: "food", count: 1 }];
  const talkRes = executeTool(ctxOf(world), "talk", { to: ["海克"] });
  assert.equal(talkRes.ok, false);
  assert.match(String(talkRes.error), /出海远航.*6 天后归港/);
  const giveRes = executeTool(ctxOf(world), "give", { to: "海克", item: "bread" });
  assert.equal(giveRes.ok, false);
  assert.match(String(giveRes.error), /6 天后归港/);
  assert.match(bot.dayFrozenPrefix?.text ?? "", /海克.*出海远航·预计 6 天后归港/);
  assert.deepEqual(toRenderWorld(world).npcs.find((n) => n.id === "npc_09")?.away, {
    reason: "出海远航",
    returnsInDays: 6,
  });

  // 读档保留 away 状态
  const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), options);
  assert.deepEqual(restored.npcs.get("npc_09")?.away, { reason: "出海远航", returnDay: 10 });

  // 推进到第 9 天时倒计时应为 1 天，第 10 天归港恢复
  while (world.day < 9) await advanceDay(world);
  assert.equal(world.day, 9);
  assert.match(sailor.activity, /1 天后归港/);
  await advanceDay(world);
  assert.equal(world.day, 10);
  assert.equal(sailor.away, undefined);
  assert.ok(world.queue.some((ev) => ev.type === "npc_schedule" && ev.npc === "npc_09"));
  bot.position = { ...sailor.position };
  assert.ok(executeTool(ctxOf(world), "talk", { to: ["海克"] }).ok);
});

test("语花双栋建筑与玻璃温室门禁：仅经前栋花店连通门可达，克莱儿好感 61+ 方可进入", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const claire = world.npcs.get("npc_04")!;
  const shop = INTERIORS.in_shop_flower;
  const greenhouse = INTERIORS.in_shop_flower_greenhouse;

  // 路径必须经过前栋花店连通门 (7, 0)
  const fullPath = route({ map: "farm", x: 25, y: 12 }, interiorGuest(greenhouse));
  assert.ok(fullPath, "应能规划出经花店进入温室的路径");
  assert.ok(fullPath.some((p) => p.map === "in_shop_flower" && p.x === 7 && p.y === 0));
  assert.equal(greenhouse.outsideDoor.map, "in_shop_flower");

  // 好感不足 61 时拒绝进入
  claire.friendship[bot.id] = 60;
  const deniedGo = executeTool(ctxOf(world), "go", { place: "语花玻璃温室" });
  assert.equal(deniedGo.ok, false);
  assert.match(String(deniedGo.error), /61/);
  const deniedVisit = executeTool(ctxOf(world), "visit", { place: "语花玻璃温室" });
  assert.equal(deniedVisit.ok, false);

  // 达到 61 好感后可进入，且「出门」回到前栋语花室内
  claire.friendship[bot.id] = 61;
  const entered = executeTool(ctxOf(world), "go", { place: "语花玻璃温室" });
  assert.ok(entered.ok, String(entered.error));
  assert.deepEqual(bot.position, interiorGuest(greenhouse));
  const exited = executeTool(ctxOf(world), "go", { place: "出门" });
  assert.ok(exited.ok, String(exited.error));
  assert.deepEqual(bot.position, { map: "in_shop_flower", x: 7, y: 0 });
});

test("高好感回赠线索入知识库，生日送出喜爱礼物得 3 倍好感与防重复回礼", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const claire = world.npcs.get("npc_04")!;

  claire.friendship[bot.id] = 45;
  world.townLife.notices = sampleNotices();
  world.townLife.notices[0]!.completedAt = world.time;
  bot.position = { ...claire.position };

  // familiar 好感对话可产生近况提及
  const familiarTalk = executeTool(ctxOf(world), "talk", { to: [claire.id] });
  assert.ok(familiarTalk.ok);
  assert.match(String(familiarTalk.近况提及), /布置花园/);

  // 升到 friend (61+) 后首次触发高好感回赠线索
  claire.friendship[bot.id] = 61;
  const tipTalk = executeTool(ctxOf(world), "talk", { to: [claire.id] });
  assert.ok(tipTalk.ok);
  assert.ok(typeof tipTalk.回赠提示 === "string" && tipTalk.回赠提示.length > 0);
  assert.ok(bot.knowledge.has("tip:npc_04"));
  assert.match(buildContext(bot, world), /【镇民诀窍】.*克莱儿/);

  // 生日送礼（设为克莱儿生日且送出最爱物品）
  const seasonIdx = { spring: 0, summer: 1, autumn: 2, winter: 3 }[claire.birthday.season];
  world.season = claire.birthday.season;
  world.day = seasonIdx * 28 + claire.birthday.day;
  world.time = (world.day - 1) * 1440 + DAY_START;
  claire.friendship[bot.id] = 10;
  claire.giftTastes = { loved: ["鲜花束"], liked: ["面包"], disliked: ["石头"] };
  bot.bag = [
    { id: "flower_bouquet", name: "鲜花束", kind: "forage", count: 1 },
    { id: "bread", name: "面包", kind: "food", count: 1 },
  ];

  const bdayGift = executeTool(ctxOf(world), "give", { to: claire.id, item: "鲜花束" });
  assert.ok(bdayGift.ok, String(bdayGift.error));
  assert.equal(bdayGift.birthday, true);
  assert.equal(bdayGift.delta, 45);
  assert.equal(bdayGift.生日回礼, "洋甘菊花茶×1");
  assert.ok(bot.bag.some((i) => i.id === "chamomile_tea" && i.count === 1));

  // 同一天再送第二份礼物不重复发放生日回礼
  const secondGift = executeTool(ctxOf(world), "give", { to: claire.id, item: "面包" });
  assert.ok(secondGift.ok);
  assert.equal(secondGift.生日回礼, undefined);
});

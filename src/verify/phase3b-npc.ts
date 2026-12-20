import { sampleNotices } from "./sample-notices.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildContext } from "../agent/context.ts";
import { executeTool } from "../agent/tools.ts";
import { MAP_LINKS, route, withinWalkingSteps } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS, isInteriorMap } from "../data/interiors.ts";
import { loadNpcRoster, resolveNpcPlace } from "../data/npcs.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { startServer } from "../server/web.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";
import type { Position } from "../types.ts";
import { requestLocal } from "./http.ts";

const persona = { name: "小满", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 720 });
const fresh = () => new GameWorld(makeWorld({ botPersona: persona }), { agent: idle });
const point = ({ map, x, y }: Position) => ({ map, x, y });
const walkable = (p: Position) => withinWalkingSteps(p, p, 0);
const save = (world: GameWorld): ReturnType<typeof serializeWorld> => JSON.parse(JSON.stringify(serializeWorld(world)));

async function through(world: GameWorld, at: number) {
  while (world.queue[0] && world.queue[0].at <= at) await world.step();
}

test("名单校验、六张地图的语义驻点与年龄外观", () => {
  const raw = JSON.parse(readFileSync(new URL("../../data/npcs/roster.json", import.meta.url), "utf8"));
  const roster = loadNpcRoster();
  const world = fresh();
  assert.equal(world.npcs.size, 18);
  assert.deepEqual([...world.npcs.keys()], raw.map((entry: { id: string }) => entry.id));
  assert.deepEqual(new Set([...world.npcs.values()].map(({ position: { map } }) =>
    isInteriorMap(map) ? INTERIORS[map].parentMap : map)), new Set(["town", "beach", "forest"]));
  for (const npc of world.npcs.values()) {
    assert.ok(walkable(npc.position));
    assert.ok(npc.activity);
    assert.deepEqual(npc.appearance, roster.find((n) => n.id === npc.id)!.appearance);
  }
  assert.equal(world.npcs.get("npc_03")!.appearance.worldHeight, 1.42);
  assert.notEqual(world.npcs.get("npc_01")!.appearance.worldHeight, 1.42);
  assert.notDeepEqual(world.npcs.get("npc_01")!.appearance.outfit, world.npcs.get("npc_03")!.appearance.outfit);
  assert.deepEqual(world.npcs.get("npc_16")!.appearance.exclusiveTags, ["elf_ears"]);
  const places = { farm: "house", town: "library", beach: "coast_light", lake: "lake_pier", forest: "forest_cabin", mountain: "copper_ledge" } as const;
  for (const [map, place] of Object.entries(places)) {
    assert.ok(walkable(resolveNpcPlace({ map: map as keyof typeof places, place })));
  }
  const named = raw.find((entry: { id: string }) => entry.id === "npc_16");
  named.name = "青枝";
  delete named.appearance.worldHeight;
  named.appearance.preset = { worldHeight: 1.7, outfit: { topColor: "#137a69" } };
  const edited = loadNpcRoster(raw).find((n) => n.id === "npc_16")!;
  assert.equal(edited.name, "青枝");
  assert.equal(edited.appearance.worldHeight, 1.7);
  assert.deepEqual(edited.appearance.exclusiveTags, ["elf_ears"]);
  named.home.place = "does_not_exist";
  assert.throws(() => loadNpcRoster(raw), /npc_16\.home/);
});

test("日程使用跨图 A*、按游戏时间插值并在 06:00 选择雨天覆盖", async () => {
  const world = new GameWorld(makeWorld({ botPersona: persona }), {
    agent: idle,
    weatherRoller: () => ({ type: "rain", temp: 13 }),
  });
  const sailor = world.npcs.get("npc_09")!;
  const slot = sailor.schedule.default.find((s) => s.map === "beach")!;
  const destination = resolveNpcPlace(slot, sailor.id);
  await through(world, slot.from - 1);
  assert.equal(sailor.currentAction, undefined);
  const origin = { ...sailor.position };
  await through(world, slot.from);
  assert.equal(world.time, slot.from);
  assert.equal(sailor.activity, slot.activity);
  const action = sailor.currentAction!;
  const path = action.path;
  assert.deepEqual(path.map(point), route(origin, destination));
  assert.deepEqual(point(path.at(-1)!), destination);
  assert.equal(path[0]!.at, action.startedAt);
  assert.equal(path.at(-1)!.at, action.until);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    assert.ok(walkable(b) && b.at > a.at);
    if (a.map === b.map) assert.equal(Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 1);
    else assert.ok(MAP_LINKS.some(([p, q]) =>
      JSON.stringify([p, q].map(point)) === JSON.stringify([a, b].map(point)) ||
      JSON.stringify([q, p].map(point)) === JSON.stringify([a, b].map(point))));
  }
  assert.ok(path.some((p) => p.map === "town") && path.some((p) => p.map === "beach"));
  world.time = (path[0]!.at + path[1]!.at) / 2;
  const mid = toRenderWorld(world).npcs.find((npc) => npc.id === sailor.id)!;
  assert.ok(mid.moving);
  assert.ok(Math.abs(mid.x - (path[0]!.x + path[1]!.x) / 2) < 1e-9);
  assert.ok(Math.abs(mid.y - (path[0]!.y + path[1]!.y) / 2) < 1e-9);
  assert.deepEqual(mid.timeline?.[0]?.path, path);
  const resumed = new GameWorld(deserializeWorld(save(world)), { agent: idle });
  assert.deepEqual(toRenderWorld(resumed).npcs.find((npc) => npc.id === sailor.id), mid);
  await through(resumed, action.until);
  assert.equal(resumed.npcs.get(sailor.id)!.currentAction, undefined);
  assert.deepEqual(resumed.npcs.get(sailor.id)!.position, destination);

  const nextMorning = MINUTES_PER_DAY + DAY_START;
  await through(world, nextMorning);
  assert.equal(world.day, 2);
  const florist = world.npcs.get("npc_04")!;
  assert.equal(florist.activity, florist.schedule.rain![0]!.activity);
  assert.equal(sailor.activity, sailor.schedule.rain![0]!.activity);
  if (florist.schedule.rain!.length > 1) {
    assert.ok(world.queue.some((event) => event.type === "npc_schedule" && event.npc === florist.id &&
      event.at === florist.schedule.rain![1]!.from + MINUTES_PER_DAY));
  }
});

test("NPC 可从 look 和上下文发现，交谈按优先级选句、累计拜访并解锁两级秘密", () => {
  const world = fresh(), bot = world.bots.get("bot_1")!, npc = world.npcs.get("npc_04")!;
  const call = (tool: string, args = {}) => executeTool({ world, bot, plan: new ActionPlan(world.time) }, tool, args);
  assert.equal(call("talk", { to: [npc.id] }).ok, false);
  bot.position = { ...npc.position };
  const look = call("look").social as { nearby: Array<{ npcId?: string; friendshipTier?: string; role?: string; activity?: string }> };
  assert.deepEqual(look.nearby.find((n) => n.npcId === npc.id), {
    npcId: npc.id, name: npc.name, role: npc.role, activity: npc.activity, friendshipTier: "stranger",
  });
  assert.ok(buildContext(bot, world).split("\n").some((line) => line.startsWith("【附近的人】") && line.includes(npc.name) && line.includes(npc.activity)));
  const dawn = (day: number) => { world.day = day; world.time = (day - 1) * MINUTES_PER_DAY + DAY_START; };
  const talk = (target = npc.id) => call("talk", { to: [target] });
  npc.dialogue.context = { rain: [npc.dialogue.context.rain?.[0] ?? "雨天"] };
  npc.dialogue.special = [
    { condition: "first_visit", line: "初次见面" },
    { condition: "absent_5_days", line: "好久不见" },
    { condition: "visit_count_10", line: "见了十次" },
    { condition: "visit_count_30", line: "见了三十次" },
    { condition: "player_broke", line: "先记账吧" },
    { condition: "board_completed", line: "项目完成了" },
  ];
  const opening = talk(npc.name);
  assert.equal(opening.line, "初次见面");
  assert.equal(opening.剩余可聊轮数, 2);
  assert.match(String(opening.对话指引), /接住对方/);
  assert.equal(npc.friendship[bot.id], 2);
  const followup = talk();
  assert.equal(followup.line, npc.dialogue.greeting.stranger[0]);
  assert.match(String(followup.对话指引), /不必另找话题/);
  const last = talk();
  assert.equal(last.line, npc.dialogue.greeting.stranger[1] ?? npc.dialogue.smalltalk[0]);
  assert.equal(last.对话指引, undefined);
  assert.equal(npc.friendship[bot.id], 2);
  assert.equal(npc.memoryCounters[bot.id]!.visitCount, 3);
  dawn(6);
  assert.equal(talk().line, "好久不见");
  npc.friendship[bot.id] = 59;
  dawn(7);
  assert.equal(talk().line, npc.secrets[0]!.lines[0]);
  assert.equal(npc.friendship[bot.id], 61);
  npc.friendship[bot.id] = 79;
  dawn(8);
  assert.equal(talk().line, npc.secrets[1]!.lines[0]);
  assert.equal(npc.friendship[bot.id], 81);
  const notes = npc.memoryCounters[bot.id]!;
  assert.deepEqual(notes.unlockedSecrets, npc.secrets.map((s) => s.id));
  world.weather.type = "rain";
  assert.equal(talk().line, npc.dialogue.context.rain![0]);
  assert.ok(npc.dialogue.greeting.close.includes(String(talk().line)));
  assert.equal(talk().conversationClosed, true);
  world.time += 60; // 下一次相遇继续验证 roster 的条件对白
  talk();
  assert.equal(talk().line, "见了十次");
  notes.visitCount = 29;
  assert.equal(talk().line, "见了三十次");
  world.time += 60;
  bot.wallet = 19;
  assert.equal(talk().line, "先记账吧");
  world.townLife.notices = sampleNotices();
  world.townLife.notices[0]!.completedAt = world.time;
  assert.equal(talk().line, "项目完成了");
  assert.equal(npc.recentLines.length, 5);
  assert.equal(world.recentDialogues.at(-1)?.text, npc.lastSpeech?.text);
  assert.equal(toRenderWorld(world).npcs.find((n) => n.id === npc.id)?.speech?.toName, bot.name);

  const snapshot = save(world);
  const restored = deserializeWorld(snapshot);
  const copy = restored.npcs.get(npc.id)!;
  assert.deepEqual(point(copy.position), point(npc.position));
  assert.deepEqual(copy.friendship, npc.friendship);
  assert.deepEqual(copy.memoryCounters, npc.memoryCounters);
  assert.deepEqual(copy.lastSpeech, npc.lastSpeech);
  assert.deepEqual(copy.recentLines, npc.recentLines);
  assert.deepEqual(restored.recentDialogues, world.recentDialogues);

  const legacy = save(fresh());
  legacy.world.npcs = [];
  delete legacy.world.recentDialogues;
  legacy.world.queue = legacy.world.queue.filter((event) => event.type !== "npc_schedule");
  const upgraded = deserializeWorld(legacy);
  assert.equal(upgraded.npcs.size, 18);
  assert.equal(upgraded.recentDialogues.length, 0);
  assert.ok(upgraded.queue.some((event) => event.type === "npc_schedule"));
});

test("送礼按口味计分、生日三倍，每周每对居民最多两件", () => {
  const world = fresh(), bot = world.bots.get("bot_1")!, npc = world.npcs.get("npc_04")!;
  npc.giftTastes = { loved: ["面包"], liked: ["野浆果"], disliked: ["copper_ore"] };
  bot.bag = [
    { id: "bread", name: "面包", kind: "food", count: 3 },
    { id: "wild_berry", name: "野浆果", kind: "forage", count: 1 },
    { id: "copper_ore", name: "铜矿石", kind: "mineral", count: 1 },
    { id: "quartz", name: "石英", kind: "mineral", count: 1 },
  ];
  const give = (item: string, to = npc.id) => executeTool({ world, bot, plan: new ActionPlan(world.time) }, "give", { to, item });
  assert.equal(give("面包").ok, false);
  bot.position = { ...npc.position };
  assert.equal(give("没带的东西").ok, false);
  const loved = give("bread", npc.name);
  assert.equal(loved.delta, 15);
  assert.equal(loved.line, npc.dialogue.giftReaction.loved[0]);
  assert.equal(give("野浆果").delta, 8);
  assert.equal(give("面包").ok, false);
  assert.equal(bot.bag.find((i) => i.id === "bread")!.count, 2);
  assert.equal(npc.memoryCounters[bot.id]!.giftsThisWeek, 2);
  const nextWeek = 7 * MINUTES_PER_DAY + DAY_START;
  world.day = 8;
  world.time = nextWeek;
  assert.equal(give("石英").delta, 3);
  assert.equal(give("铜矿石").delta, -5);
  assert.equal(npc.memoryCounters[bot.id]!.weekResetDay, 8);
  const seasonOffset = { spring: 0, summer: 28, autumn: 56, winter: 84 }[npc.birthday.season];
  const birthdayAbsDay = seasonOffset + npc.birthday.day;
  world.season = npc.birthday.season;
  world.day = birthdayAbsDay;
  world.time = (birthdayAbsDay - 1) * MINUTES_PER_DAY + DAY_START;
  const birthday = give("面包");
  assert.equal(birthday.birthday, true);
  assert.equal(birthday.delta, 45);
  assert.equal(birthday.line, npc.dialogue.giftReaction.birthday[0]);
  assert.equal(npc.lastSpeech?.text, birthday.line);
  assert.equal(npc.friendship[bot.id], 66);
});

test("GET /api/state 暴露 18 位 NPC 的有效坐标和活动", async () => {
  const gate = Promise.withResolvers<void>();
  const server = await startServer({ port: 0, live: false, agent: async () => {
    await gate.promise;
    return idle();
  } });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const response = await requestLocal(address.port, "/api/state");
    assert.equal(response.status, 200);
    const payload: ReturnType<typeof toRenderWorld> = JSON.parse(response.body);
    assert.equal(payload.npcs.length, 18);
    assert.equal(new Set(payload.npcs.map((npc) => npc.id)).size, 18);
    assert.ok(payload.npcs.every((npc) => walkable(npc) && npc.activity && npc.name && npc.role && npc.appearance));
  } finally {
    gate.resolve();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

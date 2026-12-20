import { homePosition } from "../data/town-life.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLiveContext } from "../agent/context.ts";
import { executeTool, type ToolCtx } from "../agent/tools.ts";
import { MAP_LABEL, MAP_LANDING, route, withinWalkingSteps } from "../core/navigation.ts";
import { npcNearby, startNpcSlot } from "../core/npcs.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { INTERIORS, interiorForBuilding, interiorGuest, isInteriorMap } from "../data/interiors.ts";
import { loadNpcRoster, makeNpcs, resolveNpcPlace } from "../data/npcs.ts";
import { renderPose } from "../render/action-timeline.ts";
import { renderScenePng, renderSceneSvg } from "../render/scene-snapshot.ts";
import { getState, startServer } from "../server/web.ts";
import type { Position, ToolResult } from "../types.ts";
import { requestLocal } from "./http.ts";
import { gates, key, shortestSteps, walkable } from "./map-geometry.ts";

const persona = { name: "小满", background: "", speechStyle: "", traits: [], likes: [], dislikes: [] };
const fresh = () => makeWorld({ botPersona: persona });
const idle = async () => ({ nextWakeIn: 180 });
const pos = ({ map, x, y }: Position) => ({ map, x, y });

function checkPath(from: Position, to: Position) {
  const path = route(from, to);
  assert.ok(path, `${key(from)} → ${key(to)}`);
  assert.deepEqual(path[0], from);
  assert.deepEqual(path.at(-1), to);
  assert.equal(path.length - 1, shortestSteps(from, to));
  for (const [i, p] of path.entries()) {
    assert.ok(walkable(p), key(p));
    if (i === 0) continue;
    const a: Position = path[i - 1]!;
    if (a.map !== p.map) assert.deepEqual(gates.get(key(a)), p);
    else assert.equal(Math.abs(a.x - p.x) + Math.abs(a.y - p.y), 1);
  }
  return path;
}

test("23 间室内地图：不穿家具；门和驻点连通；跨图路径与逐格 BFS 等长", () => {
  assert.equal(Object.keys(INTERIORS).length, 23);
  for (const room of Object.values(INTERIORS)) {
    const door = { map: room.id, ...room.door };
    assert.ok(isInteriorMap(room.id));
    assert.deepEqual(gates.get(key(door)), room.outsideDoor);
    assert.deepEqual(gates.get(key(room.outsideDoor)), door);
    assert.ok(walkable(door) && walkable(room.outsideDoor));
    assert.equal(room.outsideDoor.map, room.parentInterior ?? room.parentMap);
    assert.equal(MAP_LABEL[room.id], `${room.name}（室内）`);
    for (const [id, point] of Object.entries(room.spots)) {
      const spot = { map: room.id, ...point };
      assert.ok(walkable(spot) && route(door, spot), `${room.id}/${id}`);
    }
    for (const furniture of room.furniture) {
      const cell = { map: room.id, x: furniture.x, y: furniture.y };
      assert.equal(withinWalkingSteps(cell, cell, 0), furniture.blocking === false, `${room.id}/${furniture.id}`);
    }
    checkPath(MAP_LANDING.farm, interiorGuest(room));
    checkPath(interiorGuest(room), MAP_LANDING.farm);
  }
  for (const [a, b, maps] of [
    [INTERIORS.in_house_west_2, INTERIORS.in_shop_general, ["in_house_west_2", "town", "in_shop_general"]],
    [INTERIORS.in_coast_light, INTERIORS.in_library, ["in_coast_light", "beach", "town", "in_library"]],
  ] as const) {
    assert.deepEqual([...new Set(checkPath(interiorGuest(a), interiorGuest(b)).map((p) => p.map))], maps);
  }
});

test("18 位 NPC 的住宅、工作和晴雨日程：室内语义到岗不重叠，院落意图留在室外", () => {
  const roster = loadNpcRoster();
  const occupants = new Map<string, string>();
  assert.equal(roster.length, 18);
  for (const npc of roster) {
    assert.ok(isInteriorMap(resolveNpcPlace(npc.home, npc.id).map), npc.id);
    for (const place of [npc.home, npc.workplace, ...npc.schedule.default, ...npc.schedule.rain ?? []]) {
      const room = place.zone === "yard" || place.zone === "entrance" ? undefined : interiorForBuilding(place.place);
      const destination = resolveNpcPlace(place, npc.id);
      assert.ok(walkable(destination), npc.id);
      const innerHome = room ? Object.values(INTERIORS).find((r) => r.parentInterior === room.id && r.theme === "home") : undefined;
      const validMaps = room ? [room.id, ...(innerHome ? [innerHome.id] : [])] : [place.map];
      assert.ok(validMaps.includes(destination.map), `${npc.id}: ${destination.map} not in ${validMaps.join(",")}`);
      if (!room) continue;
      const targetRoom = INTERIORS[destination.map as keyof typeof INTERIORS];
      assert.notDeepEqual(destination, interiorGuest(targetRoom));
      const occupant = occupants.get(key(destination));
      assert.ok(occupant === undefined || occupant === npc.id, `${targetRoom.id}: ${npc.id} / ${occupant}`);
      occupants.set(key(destination), npc.id);
    }
  }
  for (const [map, minCount] of [["in_house_west_2", 3], ["in_shop_general", 3], ["in_shop_tavern", 7]] as const) {
    assert.ok([...occupants.keys()].filter((spot) => spot.startsWith(`${map}:`)).length >= minCount);
  }
  for (const npc of makeNpcs(780, "sunny").values()) {
    const slot = npc.schedule.default.findLast((entry) => entry.from <= 780)!;
    assert.deepEqual(npc.position, resolveNpcPlace(slot, npc.id));
  }
  for (const [map, place] of [
    ["town", "plaza_fountain"], ["town", "plaza_notice_board"],
    ["beach", "sea_pier"], ["lake", "lake_pier"], ["forest", "fern_glade"],
  ] as const) {
    const position = resolveNpcPlace({ map, place });
    assert.equal(position.map, map);
    assert.ok(walkable(position));
  }
});

test("Bot 实际经过百货和酒馆门，抵达后能发现店主、交谈送礼及原门返回", async () => {
  for (const [room, keeper] of [[INTERIORS.in_shop_general, "npc_01"], [INTERIORS.in_shop_tavern, "npc_12"]] as const) {
    let operation: ((ctx: ToolCtx) => ToolResult) | undefined;
    let result: ToolResult | undefined;
    const initial = fresh();
    initial.time = 780;
    initial.npcs = makeNpcs(initial.time, "sunny");
    initial.queue = [];
    const world = new GameWorld(initial, { agent: async (bot, world, plan) => {
      result = operation?.({ bot, world, plan });
      operation = undefined;
      return idle();
    } });
    const bot = world.bots.get("bot_1")!;
    bot.position = MAP_LANDING.farm;
    const npc = world.npcs.get(keeper)!;
    const call = async (tool: string, args: Record<string, unknown>) => {
      operation = (ctx) => executeTool(ctx, tool, args);
      await world.thinkFor(bot.id);
      assert.ok(result?.ok, String(result?.error));
      return result;
    };
    assert.equal(npcNearby(npc, room.outsideDoor, world.time), false);
    const visited = await call("visit", { place: room.name, action: "browse" });
    const until = world.time + visited.time_cost_minutes;
    const walk = world.queue.find((e) => e.type === "action_done" && e.action.type === "go");
    assert.ok(walk && walk.type === "action_done");
    assert.deepEqual(walk.action.path, route(MAP_LANDING.farm, interiorGuest(room)));
    assert.equal(renderPose(world, bot).map, "farm");
    while (world.queue[0] && world.queue[0].at <= until) await world.step();
    assert.deepEqual(pos(renderPose(world, bot)), interiorGuest(room));
    assert.ok(npcNearby(npc, bot.position, world.time));
    const look = await call("look", {});
    assert.ok((look.social as { nearby: { npcId?: string }[] }).nearby.some((peer) => peer.npcId === keeper));
    assert.ok(buildLiveContext(bot, world).includes(`【你在】${room.name}（室内）`));
    assert.match(buildLiveContext(bot, world), /【能去哪】出门回小镇/);
    assert.equal((await call("talk", { to: [keeper] })).visitCount, 1);
    bot.bag.push({ id: "bread", name: "面包", count: 1, kind: "food" });
    assert.equal((await call("give", { to: keeper, item: "bread" })).giftsThisWeek, 1);
    assert.equal(bot.bag.some((item) => item.id === "bread"), false);
    const exited = await call("go", { place: "出门" });
    const exitAt = world.time + exited.time_cost_minutes;
    while (world.queue[0] && world.queue[0].at <= exitAt) await world.step();
    assert.deepEqual(pos(renderPose(world, bot)), room.outsideDoor);
  }
});

test("建筑中文名、农舍和图书馆／市政厅可达；室内可用父地图名或「外面」离开", () => {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const call = (tool: string, place: string) => {
    const result = executeTool({ world, bot, plan: new ActionPlan(world.time) }, tool, { place });
    assert.ok(result.ok, String(result.error));
  };
  for (const room of Object.values(INTERIORS)) {
    bot.position = MAP_LANDING.farm;
    bot.energy = 100;
    if (room.accessGate) world.npcs.get(room.accessGate.npcId)!.friendship[bot.id] = room.accessGate.minFriendship;
    call("go", room.name);
    assert.deepEqual(bot.position, interiorGuest(room));
    call("go", room.parentInterior ? "外面" : room.parentMap === "town" ? "town" : "外面");
    assert.deepEqual(bot.position, room.outsideDoor);
  }
  call("go", "home");
  assert.deepEqual(bot.position, homePosition(bot));
  call("visit", "图书馆");
  assert.deepEqual(bot.position, interiorGuest(INTERIORS.in_library));
  call("visit", "钟楼市政厅");
  assert.deepEqual(bot.position, interiorGuest(INTERIORS.in_town_hall));
});

function assertPng(png: Buffer) {
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 768);
  assert.ok([576, 718].includes(png.readUInt32BE(20)));
}

test("酒馆与农舍生成室内 PNG；HTTP 地图、室内快照受 token 和 CORS 保护", async () => {
  const token = "foundation7-test";
  const origin = "http://town.test";
  const server = await startServer({ port: 0, live: false, agent: idle, token, corsOrigin: origin });
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const request = (path: string, method = "GET") => requestLocal(address.port, path, method, undefined,
      { Authorization: `Bearer ${token}`, Origin: origin });
    assert.equal((await request("/api/pause", "POST")).status, 200);
    const { world, bot } = getState()!;
    const room = INTERIORS.in_shop_tavern;
    const npc = world.npcs.get("npc_12")!;
    npc.position = resolveNpcPlace(npc.home, npc.id);
    npc.currentAction = undefined;
    bot.position = interiorGuest(room);
    world.bots.set("snapshot-guest", { ...bot, id: "snapshot-guest", name: "新邻居" });
    const svg = renderSceneSvg(world, bot);
    assert.match(svg, /data-interior="in_shop_tavern"/);
    assert.match(svg, /data-door="true"/);
    assert.match(svg, /红砖酒馆（室内）/);
    assert.ok(svg.includes(npc.name) && svg.includes(bot.name) && svg.includes("新邻居"));
    assert.doesNotMatch(svg, /data-plot=|data-building=/);
    assertPng(renderScenePng(world, bot));
    const see = executeTool({ bot, world, plan: new ActionPlan(world.time) }, "see", {});
    assert.equal(see.map, room.id);
    assert.match(String(see.overview), /红砖酒馆（室内）.*柜台.*出.*小镇/);
    const snapshot = await request("/api/snapshot?format=svg");
    assert.equal(snapshot.status, 200);
    assert.equal(snapshot.body, svg);
    bot.position = interiorGuest(INTERIORS.house);
    assertPng(renderScenePng(world, bot));
    assert.match(renderSceneSvg(world, bot), /data-interior="house"/);
    const state = await request("/api/state");
    assert.equal(state.status, 200);
    const houseBot = JSON.parse(state.body).bots.find((entry: { id: string }) => entry.id === bot.id);
    assert.deepEqual(pos(houseBot), interiorGuest(INTERIORS.house));

    for (const path of ["/api/interiors", "/api/map/in_shop_tavern"]) {
      assert.equal((await requestLocal(address.port, path)).status, 401);
      const res = await request(path);
      assert.equal(res.status, 200);
      assert.equal(res.headers["access-control-allow-origin"], origin);
      assert.match(res.headers["content-type"]!, /application\/json/);
      assert.deepEqual(JSON.parse(res.body), path === "/api/interiors" ? { ok: true, interiors: INTERIORS } : room);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("读写保留室内坐标；旧档的室外 NPC 和 Bot 通过原建筑门进入", async () => {
  const clone = (world: GameWorld) => JSON.parse(JSON.stringify(serializeWorld(world)));
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const npc = world.npcs.get("npc_01")!;
  const room = INTERIORS.in_shop_general;
  bot.position = interiorGuest(room);
  assert.equal(npc.position.map, "in_shop_general_home");
  const indoor = deserializeWorld(clone(world));
  assert.deepEqual(indoor.bots.get(bot.id)!.position, bot.position);
  assert.deepEqual(indoor.npcs.get(npc.id)!.position, npc.position);

  bot.position = npc.position = room.outsideDoor;
  const legacy = new GameWorld(deserializeWorld(clone(world)), { agent: idle });
  const restoredBot = legacy.bots.get(bot.id)!;
  const restoredNpc = legacy.npcs.get(npc.id)!;
  assert.deepEqual(restoredBot.position, room.outsideDoor);
  assert.deepEqual(restoredNpc.position, room.outsideDoor);
  const slot = restoredNpc.schedule.default.find((s) => s.zone === "counter")!;
  startNpcSlot(legacy, restoredNpc, slot);
  assert.deepEqual(restoredNpc.currentAction?.path.map(pos), route(room.outsideDoor, resolveNpcPlace(slot, npc.id)));
  const plan = new ActionPlan(legacy.time);
  assert.ok(executeTool({ world: legacy, bot: restoredBot, plan }, "go", { place: room.name }).ok);
  assert.deepEqual(plan.actions[0]?.path, route(room.outsideDoor, interiorGuest(room)));
  const arrival = restoredNpc.currentAction!.until;
  while (legacy.queue[0] && legacy.queue[0].at <= arrival) await legacy.step();
  assert.deepEqual(restoredNpc.position, resolveNpcPlace(slot, npc.id));

  const oldHouse = clone(world);
  oldHouse.world.bots[0].position = { map: "house", x: 10, y: 14 };
  assert.deepEqual(deserializeWorld(oldHouse).bots.get(bot.id)!.position, { map: "house", ...INTERIORS.house.door });
});

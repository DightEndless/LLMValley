import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { executeTool } from "../agent/tools.ts";
import { bagCapacity } from "../core/inventory.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { MAP_LINKS, route, routeMinutes } from "../core/navigation.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { fishPool, rollCatch } from "../data/fish.ts";
import { makeWorld } from "../data/init-world.ts";
import { BEACH, LAKE, FISHING_SPOTS } from "../data/waterfront.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { startServer } from "../server/web.ts";
import { DAY_START, type Position } from "../types.ts";
import { requestLocal } from "./http.ts";
import { gates, key, pos, shortestSteps, walkable } from "./map-geometry.ts";

const fresh = () => makeWorld({ botPersona: {
  name: "测试钓手", background: "", traits: [], speechStyle: "", likes: [], dislikes: [],
} });
const idle = async () => ({ nextWakeIn: 120 });
const spotPosition = ({ map, x, y }: typeof FISHING_SPOTS[number]) => ({ map, x, y });

test("海滩与湖区蓝图尺寸、钓点、岸线及出口一致", () => {
  assert.deepEqual([BEACH.width, BEACH.height, LAKE.width, LAKE.height], [68, 34, 44, 36]);
  for (const map of [BEACH, LAKE]) {
    const coords = map.tiles.map(({ x, y }) => y * map.width + x);
    assert.deepEqual(coords, [...new Set(coords)].sort((a, b) => a - b));
    for (const { x, y } of [...map.tiles, ...map.props]) assert.ok(x >= 0 && x < map.width && y >= 0 && y < map.height);
    const ground = (x: number, y: number) => map.tiles.find((t) => t.x === x && t.y === y)?.kind ?? map.defaultGround;
    assert.ok(map.tiles.some((t) => t.kind === "boardwalk"));
    const facing = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
    for (const spot of map.fishingSpots) {
      const [dx, dy] = facing[spot.facing];
      assert.equal(ground(spot.x + dx, spot.y + dy), "water");
      for (const exit of Object.values(map.exits)) {
        const path = route({ map: map.id, ...exit }, pos(map.id, spot.x, spot.y));
        assert.ok(path?.every(walkable), spot.id);
      }
    }
  }
});

test("四区走完环游，双向换图只过真实出口，总步长等于逐格最短路", () => {
  const points = [pos("lake", 25, 18), pos("farm", 25, 20), pos("town", 0, 25),
    pos("beach", 51, 0), pos("farm", 25, 39), pos("lake", 25, 18)];
  const crossed: string[] = [];
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]!, to = points[i]!;
    for (const [a, b] of [[from, to], [to, from]] as const) {
      const path = route(a, b);
      assert.ok(path);
      assert.deepEqual(path[0], a);
      assert.deepEqual(path.at(-1), b);
      assert.equal(path.length - 1, shortestSteps(a, b), `${key(a)} -> ${key(b)}`);
      for (const [j, p] of path.entries()) {
        assert.ok(walkable(p), key(p));
        if (!j) continue;
        const prev: Position = path[j - 1]!;
        if (prev.map === p.map) assert.equal(Math.abs(prev.x - p.x) + Math.abs(prev.y - p.y), 1);
        else {
          assert.deepEqual(gates.get(key(prev)), p);
          if (a === from) crossed.push(`${prev.map}→${p.map}`);
        }
      }
    }
  }
  assert.deepEqual(crossed, ["lake→farm", "farm→town", "town→beach", "beach→farm", "farm→lake"]);
  assert.equal(route(points[0]!, pos("river", 0, 0)), null);
  assert.equal(route(points[0]!, pos("lake", 16, 18)), null);
  assert.equal(route(points[0]!, pos("beach", -1, 9)), null);
});

test("鱼池按水域、季节、时段和天气筛选，雨天提高咬钩率", (t) => {
  const names = (...args: Parameters<typeof fishPool>) => fishPool(...args).map(({ name }) => name);
  const setup = { depth: "deep", technique: "steady", rodLevel: 2, bait: "bait_sea_lure" } as const;
  assert.deepEqual(names("beach", "summer", "rain", 16 * 60, setup), ["海鲷", "星康吉鳗", "蓝鳍金枪鱼"]);
  assert.deepEqual(names("beach", "summer", "sunny", 16 * 60, setup), ["海鲷", "蓝鳍金枪鱼"]);
  assert.deepEqual(names("beach", "summer", "rain", 16 * 60 - 1, setup), ["海鲷", "蓝鳍金枪鱼"]);
  assert.deepEqual(names("beach", "winter", "sunny", 16 * 60), ["银汉鱼", "沙丁鱼"]);
  assert.deepEqual(names("lake", "winter", "cloudy", 14 * 60 + 59), ["鲫鱼", "鲤鱼", "冰湖公鱼"]);
  assert.deepEqual(names("lake", "spring", "rain", 1440 + 14 * 60, { ...setup, bait: "bait_worm" }), ["河鲈", "黄颡鱼", "深水红鳟"]);
  const draws = [0, 0.85, 0, 0.85, 0, 0];
  t.mock.method(Math, "random", () => draws.shift()!);
  const pool = fishPool("lake", "spring", "sunny", 360);
  assert.equal(rollCatch(pool, "sunny").kind, "no_bite");
  const caught = rollCatch(pool, "rain");
  assert.equal(caught.kind === "caught" && caught.item.name, "鲫鱼");
});

test("钓鱼失败不扣状态；合法计划包含跨图走路、用时、体力及钓点", () => {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const start = bot.position;
  const spot = FISHING_SPOTS.find(({ id }) => id === "lake_pier")!;
  const minutes = routeMinutes(route(bot.position, spot)!);
  const ctx = { world, bot, plan: new ActionPlan(world.time, minutes + 59) };
  assert.equal(executeTool(ctx, "fish", { spot: spot.id }).ok, false);
  assert.deepEqual([bot.position, bot.energy, ctx.plan.actions.length], [start, 100, 0]);
  const full = { ...ctx, plan: new ActionPlan(world.time) };
  assert.equal(executeTool(full, "fish", {}).ok, false);
  assert.equal(executeTool(full, "fish", { spot: "river" }).ok, false);
  world.farm.tools.delete("fishing_rod");
  assert.match(String(executeTool(full, "fish", { spot: spot.id }).error), /钓竿/);
  world.farm.tools.set("fishing_rod", 1);
  bot.energy = 4;
  assert.match(String(executeTool(full, "fish", { spot: spot.id }).error), /体力/);
  bot.energy = 100;
  bot.bag = Array.from({ length: bagCapacity(bot) }, (_, i) => ({ id: `tool_${i}`, name: "工具", count: 1, kind: "tool" }));
  assert.match(String(executeTool(full, "fish", { spot: spot.id }).error), /背包/);
  assert.deepEqual([bot.position, bot.energy, full.plan.actions.length], [start, 100, 0]);
  bot.bag = [];
  assert.ok(executeTool(full, "fish", { spot: spot.name }).ok);
  const [walk, fish] = full.plan.actions;
  assert.deepEqual(bot.position, spotPosition(spot));
  assert.equal(fish?.target, spot.id);
  assert.deepEqual([walk?.type, fish?.type, fish?.until], ["go", "fish", world.time + minutes + 60]);
  assert.equal(bot.energy, 100 - walk!.energyCost - 9);
  assert.deepEqual(bot.bag, []);
  assert.deepEqual((executeTool(full, "look", {}).fishing_spots as Array<{ id: string }>).map(({ id }) => id), ["lake_pier", "north_bank"]);
});

test("读档保留抛竿姿态；收竿才结算一次，鱼获入包、堆叠并能卖钱", async (t) => {
  const initial = fresh();
  const rng = t.mock.method(Math, "random", () => 0);
  const world = new GameWorld(initial, {
    agent: async (bot, world, plan) => {
      assert.ok(executeTool({ bot, world, plan }, "fish", { spot: "lake_pier" }).ok);
      assert.ok(executeTool({ bot, world, plan }, "fish", {}).ok);
      return idle();
    },
  });
  await world.step(); // 提交走路及两次钓鱼
  while (world.bots.get("bot_1")!.currentAction?.type !== "fish") assert.ok(await world.step()); // 到达栈桥，开始第一竿
  const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
  const bot = restored.bots.get("bot_1")!;
  const pose = toRenderWorld(restored).bots[0]!;
  assert.deepEqual([pose.map, pose.x, pose.y, pose.facing, pose.activity, pose.bag], ["lake", 25, 18, "left", "钓鱼", []]);
  assert.equal(rng.mock.callCount(), 0);
  while ((bot.bag[0]?.count ?? 0) < 1) assert.ok(await restored.step());
  assert.equal(bot.bag[0]?.count, 1);
  while ((bot.bag[0]?.count ?? 0) < 2) assert.ok(await restored.step());
  assert.deepEqual(bot.bag, [{ id: "fish_crucian", name: "鲫鱼", count: 2, kind: "fish" }]);
  assert.equal(restored.events.filter(({ type }) => type === "fishing_result").length, 2);
  assert.ok(bot.memory.some(m=>/钓到 鲫鱼（12 厘米）/.test(m.text)));
  const ctx = { world: restored, bot, plan: new ActionPlan(restored.time) };
  const wallet = bot.wallet;
  assert.ok(executeTool(ctx, "go", { place: "town" }).ok);
  assert.ok(executeTool(ctx, "visit", { place: "杂货店", action: "sell", item: "鲫鱼", count: 2 }).ok);
  assert.equal(bot.wallet - wallet, 48);
  assert.deepEqual(bot.bag, []);
});

test("静态地图 HTTP / HEAD 和钓鱼进行中、结束后的真实轮询状态", { timeout: 9000 }, async (t) => {
  t.mock.method(Math, "random", () => 0.99);
  const server = await startServer({
    port: 0, live: false,
    agent: async (bot, world, plan) => {
      if (world.time === DAY_START) assert.ok(executeTool({ bot, world, plan }, "fish", { spot: "sea_pier" }).ok);
      return idle();
    },
  });
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const { port } = address;
  const get = (path: string, method = "GET") => requestLocal(port, path, method);
  const manifest = JSON.parse((await get("/api/maps")).body);
  assert.deepEqual(manifest.links, MAP_LINKS);
  for (const map of [BEACH, LAKE]) {
    const endpoint = manifest.blueprints[map.id];
    const response = await get(endpoint);
    assert.equal(response.status, 200);
    assert.match(response.headers["cache-control"]!, /max-age=300/);
    assert.deepEqual(JSON.parse(response.body), map);
    const head = await get(endpoint, "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.body, "");
    assert.equal(head.headers["content-length"], String(Buffer.byteLength(response.body)));
    assert.equal((await get(endpoint, "POST")).status, 405);
  }
  await get("/api/speed?value=80", "POST");
  const until = Date.now() + 5500;
  let fishingAt: number | undefined;
  let finished = false;
  while (!finished && Date.now() < until) {
    const state = JSON.parse((await get("/api/state")).body);
    const bot = state.bots[0];
    if (bot.activity === "钓鱼") {
      fishingAt ??= state.time;
      assert.deepEqual([bot.map, bot.x, bot.y, bot.facing, bot.moving], ["beach", 32, 27, "down", false]);
      assert.equal(bot.bag.some(({ name }: { name: string }) => name === "银汉鱼"), false);
    }
    finished = state.recentActions.some(({ type, desc }: { type: string; desc: string }) => type === "fish" && desc.includes("空手收竿"));
    if (!finished) await delay(25);
  }
  assert.notEqual(fishingAt, undefined);
  assert.ok(finished, "收竿后 recentActions 应显示空手结果");
});

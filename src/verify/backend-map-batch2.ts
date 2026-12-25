import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { buildContext } from "../agent/context.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import { MAP_LANDING, MAP_LINKS, route, routeMinutes } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type AgentRunner } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { FOREST, MOUNTAIN, RESOURCE_NODES } from "../data/uplands.ts";
import { pendingActions } from "../render/action-timeline.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { startServer } from "../server/web.ts";
import { DAY_START, type Position } from "../types.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";
import { gates, key, pos, shortestSteps, walkable } from "./map-geometry.ts";

const persona = { name: "小鱼", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const fresh = () => makeWorld({ botPersona: persona });
const idle: AgentRunner = async () => ({ nextWakeIn: 720 });
const node = (id: string) => RESOURCE_NODES.find((point) => point.id === id)!;
const standing = ({ map, x, y }: (typeof RESOURCE_NODES)[number]) => ({ map, x, y });
const roundTrip = (world: GameWorld) => JSON.parse(JSON.stringify(serializeWorld(world))) as ReturnType<typeof serializeWorld>;

test("森林和山区蓝图提供可走的过溪、翻岭和作业站位", () => {
  assert.deepEqual([FOREST.width, FOREST.height, MOUNTAIN.width, MOUNTAIN.height], [52, 44, 48, 36]);
  assert.deepEqual(gates.get(key(pos("town", 71, 25))), pos("forest", 0, 22));
  assert.deepEqual(gates.get(key(pos("lake", 22, 0))), pos("mountain", 18, 35));
  assert.equal(new Set(RESOURCE_NODES.map(({ id }) => id)).size, 11);
  for (const map of [FOREST, MOUNTAIN]) {
    const order = map.tiles.map(({ x, y }) => y * map.width + x);
    assert.deepEqual(order, [...new Set(order)].sort((a, b) => a - b));
    for (const { x, y } of [...map.tiles, ...map.props, ...map.resourceNodes, ...Object.values(map.exits)]) {
      assert.ok(x >= 0 && x < map.width && y >= 0 && y < map.height);
    }
    assert.ok(walkable({ map: map.id, ...map.entrance }));
    for (const tile of map.tiles) {
      if (tile.kind === "shallow_water" || tile.kind === "cliff_ledge") assert.equal(walkable({ map: map.id, ...tile }), false);
      if (["bridge_wood", "road_dirt", "road_stone"].includes(tile.kind)) assert.ok(walkable({ map: map.id, ...tile }));
    }
  }
  const forestPath = route(MAP_LANDING.forest, node("berry_thicket"))!;
  const bridges = new Set(FOREST.tiles.filter((tile) => tile.kind === "bridge_wood").map(({ x, y }) => key(pos("forest", x, y))));
  assert.ok(forestPath.some((p) => bridges.has(key(p))));
  for (const point of RESOURCE_NODES) assert.ok(route(MAP_LANDING[point.map], point)?.every(walkable), point.id);
  assert.equal(route(MAP_LANDING.mountain, pos("mountain", 30, 7)), null);
});

test("六个室外区域与农舍两两可达，各方向路径和逐格最短路一致", () => {
  const points = [MAP_LANDING.farm, pos("town", 63, 25), pos("beach", 32, 27), pos("lake", 25, 18),
    standing(node("mossy_grove")), standing(node("quartz_outcrop")), MAP_LANDING.house];
  for (const from of points) for (const to of points) {
    if (from === to) continue;
    const path = route(from, to);
    assert.ok(path, `${key(from)} → ${key(to)}`);
    assert.deepEqual([path[0], path.at(-1)], [from, to]);
    assert.equal(path.length - 1, shortestSteps(from, to));
    for (const [i, p] of path.entries()) {
      assert.ok(walkable(p));
      if (!i) continue;
      const a: Position = path[i - 1]!;
      if (p.map !== a.map) assert.deepEqual(p, gates.get(key(a)));
      else assert.equal(Math.abs(p.x - a.x) + Math.abs(p.y - a.y), 1);
    }
  }
  assert.equal(route(MAP_LANDING.mountain, pos("mine", 0, 0)), null);
});

test("模型可发现新区域和作业；无效、缺镐、超时、缺体力、满包均不扣状态", () => {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time);
  const ctx = { world, bot, plan };
  const start = bot.position;
  const ore = node("copper_ledge");
  const quarry = { node: ore.id };
  for (const tool of ["forage", "mine"]) assert.ok(TOOL_SCHEMAS.some((schema) => schema.function.name === tool));
  for (const label of ["森林", "山区"]) assert.match(buildContext(bot, world), new RegExp(label));
  assert.equal(executeTool(ctx, "mine", { target_level: 3 }).ok, false);
  assert.equal(executeTool(ctx, "forage", { node: ore.id }).ok, false);
  world.farm.tools.delete("pickaxe");
  assert.match(String(executeTool(ctx, "mine", quarry).error), /镐子/);
  world.farm.tools.set("pickaxe", 1);
  const minutes = routeMinutes(route(start, ore)!);
  assert.match(String(executeTool({ ...ctx, plan: new ActionPlan(world.time, minutes + 29) }, "mine", quarry).error), /剩/);
  bot.energy = 7; // 一级镐耗 8 点，步行不扣体力。
  assert.match(String(executeTool(ctx, "mine", quarry).error), /体力/);
  assert.equal(bot.energy, 7);
  bot.energy = 100;
  bot.bag = Array.from({ length: 16 }, (_, i) => ({ id: `tool_${i}`, name: "工具", kind: "tool", count: 1 }));
  assert.match(String(executeTool(ctx, "mine", quarry).error), /背包/);
  assert.deepEqual([bot.position, bot.energy, bot.hp, plan.elapsed, world.usedResourceNodes.size, bot.bag.length],
    [start, 100, 100, 0, 0, 16]);
  bot.bag = [{ ...ore.item }];
  bot.bag.push({ id: "pickaxe", name: "镐子", kind: "tool", count: 1 });
  world.farm.tools.delete("pickaxe");
  assert.equal(executeTool(ctx, "look", {}).time_cost_minutes, 0);
  assert.ok(executeTool(ctx, "go", { place: "山区" }).ok);
  const look = executeTool(ctx, "look", {});
  assert.equal(look.has_pickaxe, true);
  assert.equal((look.resource_nodes as unknown[]).length, 5);
  assert.ok(executeTool(ctx, "mine", {}).ok);
  assert.equal(plan.actions.at(-1)?.target, "stone_quarry");
  assert.equal(bot.bag[0]?.count, 5);
  assert.equal(bot.hp, 100);
});

test("两 bot 不会抢到同一资源；进行中读档仍按时结算、叠加、出售并在次日补充", async () => {
  const seed = fresh();
  const fern = node("fern_glade");
  const ore = node("copper_ledge");
  seed.bots.get("bot_1")!.bag.push({ ...ore.item });
  seed.bots.set("bot_2", makeBot({ id: "bot_2", persona: { ...persona, name: "测试二号" } }));
  seed.queue.push({ at: DAY_START, type: "wakeup", bot: "bot_2" });
  const world = new GameWorld(seed, {
    agent: async (bot, world, plan) => {
      const ctx = { bot, world, plan };
      if (bot.id === "bot_1") {
        const result = executeTool(ctx, "mine", { node: ore.name });
        assert.ok(result.ok);
        assert.equal(result.time_cost_minutes, plan.actions[0]!.until - DAY_START + 30);
        assert.equal(bot.energy, 100 - plan.actions[0]!.energyCost - 7.2);
      } else {
        assert.match(String(executeTool(ctx, "mine", { node: ore.id }).error), /已有人安排/);
        assert.ok(executeTool(ctx, "forage", { node: fern.id }).ok);
      }
      return idle(bot, world, plan, {});
    },
  });
  await world.step();
  await world.step();
  assert.equal(world.usedResourceNodes.size, 2);
  while (world.bots.get("bot_1")!.currentAction?.type !== "mine") assert.ok(await world.step());
  assert.equal(world.bots.get("bot_1")!.currentAction?.type, "mine");
  const restored = new GameWorld(deserializeWorld(roundTrip(world)), { agent: idle, maxDay: 2 });
  const bot = restored.bots.get("bot_1")!;
  assert.deepEqual(toRenderWorld(restored).bots[0]!.bag, [{...ore.item,subtotal:90}], "完成前画面投影不提前泄露矿石");
  assert.equal(toRenderWorld(restored).bots[0]!.activity, "挖矿");
  assert.deepEqual(pendingActions(restored).find((a) => a.type === "mine")?.position, standing(ore));
  while (
    !restored.events.some(({ type }) => type === "forage_result") ||
    !restored.events.some(({ type }) => type === "mine_result")
  ) assert.ok(await restored.step());
  const stone = { ...node("stone_quarry").item, count: 3 };
  assert.deepEqual(bot.bag, [{ ...ore.item, count: 10 }, stone]);
  assert.deepEqual(restored.bots.get("bot_2")!.bag, [fern.item]);
  assert.equal(bot.hp, 100);
  const ctx = { world: restored, bot, plan: new ActionPlan(restored.time) };
  assert.equal(executeTool(ctx, "eat", { item: ore.item.name }).ok, false);
  assert.equal(executeTool(ctx, "mine", { node: ore.id }).ok, false);
  const wallet = bot.wallet;
  assert.ok(executeTool(ctx, "go", { place: "town" }).ok);
  assert.ok(executeTool(ctx, "visit", { place: "杂货店", action: "sell", item: ore.item.name, count: 10 }).ok);
  assert.equal(bot.wallet - wallet, 10 * ore.sellPrice);
  assert.deepEqual(bot.bag, [stone]);
  while (restored.day === 1) assert.ok(await restored.step());
  assert.equal(restored.events.filter(({ type }) => type === "mine_result").length, 1);
  assert.equal(restored.events.filter(({ type }) => type === "forage_result").length, 1);
  assert.equal(restored.usedResourceNodes.size, 0);
  assert.ok(toRenderWorld(restored).resourceNodes.every(({ available }) => available));

  const legacy = roundTrip(world);
  delete legacy.world.usedResourceNodes;
  assert.equal(deserializeWorld(legacy).usedResourceNodes.size, 0);
});

test("同一计划满背包时第二次地表采集立即拦截，不占位也不浪费路程", async () => {
  let secondError = "";
  const world = new GameWorld(fresh(), {
    maxDay: 1,
    agent: async (bot, world, plan) => {
      const ctx = { bot, world, plan };
      assert.ok(executeTool(ctx, "forage", { node: "fern_glade" }).ok);
      const second = executeTool(ctx, "forage", { node: "berry_thicket" });
      assert.equal(second.ok, false);
      secondError = String(second.error ?? "");
      return { nextWakeIn: 120 };
    },
  });
  const bot = world.bots.get("bot_1")!;
  bot.bag = Array.from({ length: 15 }, (_, i) => ({ id: `slot_${i}`, name: "工具", kind: "tool", count: 1 }));
  while (world.events.filter(({ type }) => type === "forage_result").length < 1) assert.ok(await world.step());
  assert.equal(bot.bag.length, 16);
  assert.equal(world.usedResourceNodes.has("fern_glade"), true);
  assert.equal(world.usedResourceNodes.has("berry_thicket"), false);
  assert.match(secondError, /背包/);
});

test("HTTP 蓝图、作业期间的 SSE 时钟、耗尽状态与最终产物", { timeout: 9000 }, async (t) => {
  const site = node("iron_ridge");
  const server = await startServer({
    port: 0, live: false,
    agent: async (bot, world, plan) => {
      if (world.time === DAY_START) assert.ok(executeTool({ bot, world, plan }, "mine", { node: site.id }).ok);
      return { nextWakeIn: 720 };
    },
  });
  let stream: ReturnType<typeof subscribeTimeline> | undefined;
  t.after(() => {
    stream?.close();
    return new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  stream = subscribeTimeline(address.port);
  const get = (path: string, method?: string) => requestLocal(address.port, path, method);
  const manifest = JSON.parse((await get("/api/maps")).body);
  assert.deepEqual(manifest.links, MAP_LINKS);
  for (const map of [FOREST, MOUNTAIN]) {
    const path = `/api/${map.id}`;
    assert.equal(manifest.blueprints[map.id], path);
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.match(response.headers["cache-control"]!, /max-age=300/);
    assert.deepEqual(JSON.parse(response.body), map);
    assert.deepEqual(JSON.parse((await get(`/api/map/${map.id}`)).body), map);
    const head = await get(path, "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.body, "");
    assert.equal(head.headers["content-length"], String(Buffer.byteLength(response.body)));
    assert.equal((await get(path, "POST")).status, 405);
  }
  await get("/api/speed?value=40", "POST");
  const first = await stream.next((frame) => frame.actions?.some(({ type }) => type === "mine") === true);
  const mining = first.actions!.find(({ type }) => type === "mine")!;
  assert.deepEqual([mining.position, mining.target, mining.args?.facing], [standing(site), site.id, site.facing]);
  const deadline = Date.now() + 9000;
  let workingAt: number | undefined;
  while (Date.now() < deadline) {
    const state = JSON.parse((await get("/api/state")).body);
    const bot = state.bots[0];
    if (bot.activity === "挖矿") {
      workingAt ??= state.time;
      assert.deepEqual([bot.map, bot.x, bot.y, bot.facing, bot.moving], [site.map, site.x, site.y, site.facing, false]);
      assert.equal(bot.bag.some(({ name }: { name: string }) => name === site.item.name), false);
      assert.equal(state.resourceNodes.find(({ id }: { id: string }) => id === site.id).available, false);
    }
    if (state.recentActions.some(({ type, desc }: { type: string; desc: string }) => type === "mine" && desc.includes("挖到"))) {
      assert.notEqual(workingAt, undefined);
      assert.ok(bot.bag.some(({ name, count }: { name: string; count: number }) => name === site.item.name && count === site.item.count));
      await stream.next((frame, event) => event === "clock" && frame.time > mining.startedAt && frame.time < mining.until);
      return;
    }
    await delay(25);
  }
  assert.fail("未观察到挖矿完成结果");
});

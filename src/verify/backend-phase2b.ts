import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { findPath, route, routeMinutes } from "../core/navigation.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { buildTownBlueprint, TOWN_ENTRANCE, townPlaces } from "../data/town.ts";
import { renderPose } from "../render/action-timeline.ts";
import { startServer } from "../server/web.ts";
import type { Position } from "../types.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";

const persona = { name: "测试农夫", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 120 });
const fresh = () => makeWorld({ botPersona: persona });
const town = (x: number, y: number): Position => ({ map: "town", x, y });

test("A* 绕墙走最短路径，断路或终点越界时返回 null", () => {
  const grid = { width: 5, height: 3, blocked: new Set([2, 7]) };
  const from = { x: 0, y: 1 }, to = { x: 4, y: 1 };
  const path = findPath(grid, from, to)!;
  assert.equal(path.length - 1, 6);
  assert.ok(path.some(({ x, y }) => x === 2 && y === 2));
  grid.blocked.add(12);
  assert.equal(findPath(grid, from, to), null);
  assert.equal(findPath(grid, from, { x: 5, y: 1 }), null);
});

test("小镇各店铺从西口可达且不穿建筑和水，东岸路线经过桥", () => {
  const blueprint = buildTownBlueprint();
  const tiles = new Map(blueprint.tiles.map(({ x, y, kind }) => [`${x},${y}`, kind]));
  for (const place of townPlaces()) {
    const path = route(town(TOWN_ENTRANCE.x, TOWN_ENTRANCE.y), town(place.door.x, place.door.y));
    assert.ok(path, place.id);
    for (const [i, p] of path.entries()) {
      assert.notEqual(tiles.get(`${p.x},${p.y}`), "water");
      assert.equal(blueprint.buildings.some((b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h), false);
      if (i) assert.equal(Math.abs(p.x - path[i - 1]!.x) + Math.abs(p.y - path[i - 1]!.y), 1);
    }
    if (place.id === "shop_clinic") assert.ok(path.some((p) => tiles.get(`${p.x},${p.y}`) === "bridge_stone"));
  }
  const aroundPond = route({ map: "farm", x: 34, y: 32 }, { map: "farm", x: 45, y: 32 })!;
  assert.ok(aroundPond.length > 12);
  assert.ok(aroundPond.every(({ x, y }) => !(x >= 35 && x <= 44 && y >= 29 && y <= 36)));
});

test("田间与店铺工具校验总成本，失败不排期，look 返回无坐标的可执行信息", () => {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const tiny = { world, bot, plan: new ActionPlan(world.time, 1) };
  assert.equal(executeTool(tiny, "till", { area: "南边田", count: 1 }).ok, false);
  assert.equal(tiny.plan.actions.length, 0);
  assert.equal(bot.energy, 100);
  assert.equal(world.farm.plots.some((p) => p.tilled), false);
  const ctx = { world, bot, plan: new ActionPlan(world.time) };
  assert.equal(executeTool(ctx, "till", { area: "南边田", count: 0 }).ok, false);
  const work = executeTool(ctx, "till", { area: "南边田", count: 2 });
  const [walk, till] = ctx.plan.actions;
  assert.equal(work.ok, true);
  assert.equal(till!.until - till!.startedAt, 4);
  assert.equal(work.time_cost_minutes, routeMinutes(walk!.path!) + 4);
  assert.equal(world.farm.plots.filter((p) => p.tilled).length, 2);
  const go = executeTool(ctx, "go", { place: "小镇" });
  const portalPath = ctx.plan.actions.at(-1)!.path!;
  assert.equal(go.time_cost_minutes, routeMinutes(portalPath));
  const portal = portalPath.findIndex((point) => point.map === "town");
  assert.deepEqual(portalPath[portal - 1], { map: "farm", x: 49, y: 10 });
  assert.deepEqual(portalPath[portal], { map: "town", ...TOWN_ENTRANCE });

  const look = executeTool(ctx, "look", {});
  assert.equal(look.time_cost_minutes, 0);
  assert.equal(look.planned_until, ctx.plan.cursor);
  assert.equal(look.remaining_minutes, ctx.plan.remaining());
  assert.match(JSON.stringify(look.shops), /shop_general.*麦金百货.*walk_minutes/s);
  assert.doesNotMatch(JSON.stringify(look.shops), /"x"|"y"/);
  const before = { position: bot.position, energy: bot.energy, wallet: bot.wallet, time: ctx.plan.cursor };
  assert.equal(executeTool(ctx, "visit", { place: "面包房", action: "buy", item: "铁矿石" }).ok, false);
  assert.equal(executeTool(ctx, "visit", { place: "面包房", action: "buy", item: "面包", count: "很多" }).ok, false);
  assert.deepEqual({ position: bot.position, energy: bot.energy, wallet: bot.wallet, time: ctx.plan.cursor }, before);
  assert.equal(executeTool(ctx, "go", { place: "面包房" }).ok, true);
  const visit = executeTool(ctx, "visit", { place: "面包房", action: "buy", item: "面包" });
  assert.equal(visit.time_cost_minutes, 10);
  assert.equal(visit.买了, "面包×1");
});

test("同批模型工具按顺序运行，done 保留前面的动作并忽略后面的调用", async () => {
  const call = (name: string, args: Record<string, unknown> = {}) => ({ id: name, name, arguments: args });
  let turn = 0;
  const agent = makeAgentRunner({
    llm: async ({ messages, tools }) => {
      const names = tools.map((tool) => (tool as { function: { name: string } }).function.name);
      assert.ok(!names.includes("shop") && names.includes("fish"));
      if (++turn === 1) return { content: null, toolCalls: [call("look"), call("go", { place: "town" })] };
      assert.deepEqual(messages.slice(2).map(({ role }) => role), ["assistant", "tool", "tool"]);
      assert.equal(messages[2]!.toolCalls!.length, 2);
      return { content: null, toolCalls: [
        call("visit", { place: "杂货店", action: "buy", item: "防风草种子" }),
        call("done", { summary: "买好了" }),
        call("go", { place: "house" }),
      ] };
    },
  });
  const world = new GameWorld(fresh(), { agent });
  const bot = world.bots.get("bot_1")!;
  await world.step();
  assert.equal(turn, 2);
  assert.equal(bot.position.map, "in_shop_general");
  assert.equal(bot.bag.find((item) => item.id === "parsnip")?.count, 1);
  assert.deepEqual(world.queue.flatMap((e) => e.type === "action_done" ? [e.action.type] : []), ["go", "go", "shop"]);
  const render = renderPose(world, bot);
  assert.deepEqual([render.map, render.x, render.y, render.moving], ["farm", 25, 12, true]);
  const restored = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
  const restoredBot = restored.bots.get(bot.id)!;
  assert.deepEqual(renderPose(restored, restoredBot), render);
  const arrival = restored.queue.find((event) => event.type === "action_done" && event.bot === bot.id);
  assert.ok(arrival);
  while ((restored.nextStepAt ?? Infinity) <= arrival.at) assert.ok(await restored.step());
  assert.equal(restored.time, arrival.at);
  assert.deepEqual(renderPose(restored, restoredBot), { ...town(0, 25), facing: "right", moving: true });
});

test("HTTP 时间线只发布已提交计划，移动走钟，暂停与重连同步", { timeout: 10000 }, async () => {
  const gate = Promise.withResolvers<void>();
  const start = fresh().time;
  const server = await startServer({
    port: 0, live: false,
    agent: async (bot, world, plan) => {
      if (world.time === start) {
        assert.ok(executeTool({ bot, world, plan }, "go", { place: "town" }).ok);
        await gate.promise;
      }
      return idle();
    },
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const { port } = address;
  const stream = subscribeTimeline(port);
  let reconnect: ReturnType<typeof subscribeTimeline> | undefined;
  const state = async () => JSON.parse((await requestLocal(port, "/api/state")).body);
  try {
    const thinking = await stream.next((frame) => frame.thinking === true);
    assert.equal(thinking.time, start);
    assert.deepEqual(thinking.actions, []);
    assert.equal((await state()).bots[0].map, "farm");
    assert.equal((await requestLocal(port, "/api/save", "POST")).status, 409);
    assert.equal((await requestLocal(port, "/api/timeline", "POST")).status, 405);
    gate.resolve();
    const ready = await stream.next((frame) => frame.actions?.some((a) => a.type === "go") === true);
    assert.equal(ready.time, start);
    const end = ready.actions![0]!.until;
    const clock = await stream.next((frame, event) => event === "clock" && frame.time > start && frame.time < end);
    assert.equal(clock.protocolVersion, 1);
    const advancing = (await state()).bots[0];
    assert.ok(advancing.x > 25 && advancing.x < 49);
    await requestLocal(port, "/api/pause", "POST");
    const paused = await stream.next((frame) => frame.running === false);
    await delay(140);
    assert.equal((await state()).time, paused.time);
    reconnect = subscribeTimeline(port);
    assert.deepEqual(await reconnect.next(() => true), paused);
    await requestLocal(port, "/api/speed?value=40", "POST");
    await requestLocal(port, "/api/resume", "POST");
    await reconnect.next((frame, event) => event === "timeline" && frame.time === end && frame.actions?.length === 0);
    assert.equal((await state()).bots[0].map, "town");
  } finally {
    gate.resolve();
    stream.close();
    reconnect?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

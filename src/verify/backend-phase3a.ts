import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool, type ToolCtx } from "../agent/tools.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import { route, MAP_LANDING } from "../core/navigation.ts";
import { createResident, housingState } from "../core/residents.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { ActionPlan, DAY_END, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { BOOKS, COTTAGES, homePosition, LANDMARKS } from "../data/town-life.ts";
import { buildContext } from "../agent/context.ts";
import { pendingActions } from "../render/action-timeline.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { getState, startServer } from "../server/web.ts";
import type { Bot, ToolResult } from "../types.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";

const persona = { name: "小满", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const fresh = () => makeWorld({ botPersona: persona });
const idle = async () => ({ nextWakeIn: 120 });
const cottage = { kind: "cottage" };
const shared = { kind: "shared" };
const [board, library, tavern] = LANDMARKS;

function join(world: GameWorld, name: string, housing = shared): Bot {
  const r = createResident(world, { name, housing });
  assert.ok(r.ok, r.ok ? undefined : r.error);
  return r.bot;
}

function harness() {
  let op: ((ctx: ToolCtx) => ToolResult) | undefined;
  let result: ToolResult | undefined;
  const world = new GameWorld(fresh(), { agent: async (bot, w, plan, ctx) => {
    if (ctx.channel === "resident_social") return idle();
    result = op?.({ bot, world: w, plan });
    op = undefined;
    return idle();
  } });
  return {
    world,
    async plan(bot: Bot, tool: string, args: Record<string, unknown>) {
      op = (ctx) => executeTool(ctx, tool, args);
      await world.thinkFor(bot.id);
      assert.ok(!op && result);
      return result;
    },
  };
}

async function through(world: GameWorld, at: number) {
  while (world.queue[0] && world.queue[0].at <= at) await world.step();
}

function reload(world: GameWorld) {
  return new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
}

test("共享床位和独住小屋互斥分配；明确返回各自住处并可继续唤醒", async () => {
  const world = new GameWorld(fresh(), { agent: idle });
  for (const [index, name] of ["阿梨", "阿雨", "阿青"].entries()) {
    const bot = join(world, name);
    assert.deepEqual(bot.housing, { kind: "shared", slot: index + 1 });
    assert.deepEqual(bot.position, homePosition(bot));
    assert.equal(bot.bag.filter(i => i.kind === "seed").length, 5);
    assert.equal(bot.bag.find(i => i.id === "bread")?.count, 2);
    assert.equal(world.queue.filter((e) => e.type === "wakeup" && e.bot === bot.id).length, 1);
  }
  assert.deepEqual(housingState(world).shared, { capacity: 4, occupied: 4 });
  assert.equal(createResident(world, { name: "超额", housing: shared }).ok, false);
  const bot = join(world, "阿岚", cottage);
  assert.notEqual(join(world, "小葵", cottage).position, bot.position);
  assert.equal(createResident(world, { name: "超额", housing: cottage }).ok, false);
  assert.equal(createResident(world, { name: "阿岚", housing: cottage }).ok, false);
  assert.equal(world.bots.size, 6);
  for (const place of [...LANDMARKS, ...COTTAGES]) assert.ok(route(MAP_LANDING.town, place.position));
  const copy = reload(world);
  assert.deepEqual(housingState(copy), housingState(world));
  const resident = copy.bots.get(bot.id)!;
  resident.position = MAP_LANDING.town;
  const plan = new ActionPlan(copy.time);
  assert.ok(executeTool({ world: copy, bot: resident, plan }, "sleep", {}).ok);
  assert.deepEqual(plan.actions[0]?.path?.at(-1), homePosition(resident));
  assert.equal(resident.asleep, true);
  const night = new GameWorld(fresh(), { agent: idle });
  await through(night, DAY_END);
  const late = join(night, "夜归客", cottage);
  assert.equal(late.asleep, true);
  assert.ok(!night.queue.some((e) => e.type === "wakeup" && e.bot === late.id));
  await through(night, late.nextWakeAt);
  assert.equal(late.asleep, false);
  assert.equal(late.lastWakeAt, 1800);
});

test("三人对话在完成时交付；另一居民自行回复并更新关系，竞答不会吃掉新回合", async () => {
  const { world, plan } = harness();
  const a = world.bots.get("bot_1")!;
  const b = join(world, "阿梨", cottage);
  const c = join(world, "阿雨", cottage);
  const outsider = join(world, "阿青");
  for (const bot of [a, b, c]) bot.position = tavern.position;
  const opening = await plan(a, "talk", { to: [b.id, c.id], text: "明天一起去河湾吗？" });
  assert.ok(opening.ok);
  assert.equal(opening.time_cost_minutes, 1);
  assert.equal(world.townLife.threads.length, 0);
  assert.doesNotMatch(JSON.stringify(pendingActions(world)), /明天一起去河湾/);
  await through(world, 365);
  const thread = world.townLife.threads[0]!;
  assert.deepEqual(thread.participants, [a.id, b.id, c.id]);
  assert.equal(thread.turns.length, 1);
  assert.match(buildContext(c, world), /明天一起去河湾/);
  assert.equal((await plan(outsider, "talk", { thread_id: thread.id, text: "我也去" })).ok, false);
  assert.equal((await plan(b, "talk", { thread_id: thread.id, text: "好，我带钓竿。", tone: "friendly" })).ok, true);
  assert.equal((await plan(c, "talk", { thread_id: thread.id, text: "我也有空" })).ok, true);
  const copy = reload(world);
  await through(copy, 370);
  assert.deepEqual(copy.townLife.threads[0]!.turns.map((turn) => turn.speakerId), [a.id, b.id]);
  assert.equal(copy.bots.get(a.id)!.relationships.get(b.id), 3);
  assert.equal(copy.bots.get(b.id)!.relationships.get(a.id), 3);
  assert.equal(copy.bots.get(c.id)!.relationships.get(b.id), 0);
  assert.ok(copy.bots.get(c.id)!.memory.some((m) => m.text.includes("我带钓竿")));
  assert.ok(copy.events.some((e) => e.type === "interaction_missed"));
  assert.deepEqual(copy.events.map((e) => e.seq), copy.events.map((_, index) => index));
  const hud = toRenderWorld(copy);
  assert.equal(hud.bots.find((p) => p.id === b.id)!.speech?.text, "好，我带钓竿。");
  assert.deepEqual(hud.recentDialogues[0]!.toIds, [b.id, c.id]);
  assert.deepEqual(hud.bots[0]!.relationships.find((p) => p.id === b.id),
    { id: b.id, name: b.name, affinity: 3, familiarity: 2, lastMetAt: thread.turns[0]!.at + 2 });
});

test("对方开始移动后仍可远程联络，交付前不提前写入对白", async () => {
  const { world, plan } = harness();
  const a = world.bots.get("bot_1")!;
  const b = join(world, "阿梨");
  a.position = tavern.position;
  b.position = MAP_LANDING.farm;
  assert.ok((await plan(a, "talk", { to: [b.id], text: "今晚天气真凉快。" })).ok);
  assert.ok((await plan(b, "go", { place: "mountain" })).ok);
  assert.equal(executeTool({ world, bot: a, plan: new ActionPlan(world.time) },
    "talk", { to: [b.id], text: "还在吗？" }).ok, true);
  assert.equal(world.townLife.threads.length, 0);
  await through(world, 365);
  assert.equal(world.townLife.threads[0]?.turns[0]?.text, "今晚天气真凉快。");
  assert.equal(world.townLife.threads[0]?.turns[0]?.remote, true);
});

test("公告可读、报名和结束；读书与聚会在地标结算，酒馆原消费不变", async () => {
  const { world, plan } = harness();
  const author = world.bots.get("bot_1")!;
  const guest = join(world, "阿雨", cottage);
  const starters = [...world.townLife.notices];
  author.position = guest.position = board.position;
  const request = (bot: Bot, action: string, extra = {}) => plan(bot, "visit", { place: board.id, action, ...extra });
  assert.equal((await request(author, "post", { text: " " })).ok, false);
  const post = await request(author, "post", { text: "周末一起去河湾看潮汐" });
  assert.ok(post.ok);
  assert.deepEqual(world.townLife.notices, starters);
  await through(world, 365);
  const notice = world.townLife.notices.at(-1)!;
  assert.equal(notice.id, post.notice_id);
  assert.deepEqual((await request(guest, "read")).notices, [...starters, notice]);
  await through(world, 370);
  assert.equal((await request(guest, "complete", { notice_id: notice.id })).ok, false);
  assert.ok((await request(guest, "join", { notice_id: notice.id })).ok);
  await through(world, 375);
  assert.deepEqual(notice.joinedBy, [guest.id]);
  assert.equal((await request(guest, "join", { notice_id: notice.id })).ok, false);
  assert.ok((await request(author, "complete", { notice_id: notice.id })).ok);
  await through(world, 380);
  assert.equal(notice.completedAt, 380);
  assert.deepEqual(reload(world).townLife.notices, [...starters, notice]);

  guest.position = library.position;
  const read = await plan(guest, "visit", { place: "图书馆", action: "read", item: "河湾与潮汐" });
  assert.equal(read.time_cost_minutes, 25);
  assert.deepEqual(read.book, BOOKS.find(book => book.id === "river-and-tides"));
  assert.equal(guest.knowledge.has("book:river-and-tides"), false);
  await through(world, 405);
  assert.equal(guest.knowledge.has("book:river-and-tides"), true);
  assert.ok(guest.memory.some((m) => m.text.includes("浅水的鱼")));

  author.position = guest.position = tavern.position;
  const money = guest.wallet;
  assert.ok((await plan(author, "visit", { place: "酒馆", action: "gather" })).ok);
  assert.ok((await plan(guest, "visit", { place: "酒馆", action: "gather" })).ok);
  await through(world, 435);
  assert.ok(author.memory.some((m) => m.text.includes("阿雨同桌")));
  assert.ok(guest.memory.some((m) => m.text.includes("小满同桌")));
  assert.equal(guest.wallet, money);
  assert.equal((await plan(guest, "visit", { place: "酒馆" })).time_cost_minutes, 45);
  assert.equal(guest.wallet, money - 30);
});

test("材料公告只消耗剩余缺口，竞态交付不重复扣背包，HUD 显示真实进度", async () => {
  const { world, plan } = harness();
  const author = world.bots.get("bot_1")!;
  const first = join(world, "阿梨");
  const second = join(world, "阿雨");
  const seed = first.bag[0]!;
  author.bag = [{ ...seed }];
  for (const bot of [author, first, second]) bot.position = board.position;
  const post = await plan(author, "visit", { place: board.id, action: "post", text: "给春播保留一份种子", item: seed.name, count: 1 });
  assert.ok(post.ok);
  await through(world, 365);
  const request = (bot: Bot, action: string) => plan(bot, "visit", { place: board.id, action, notice_id: post.notice_id });
  assert.equal((await request(author, "complete")).ok, false);
  assert.equal((await request(first, "contribute")).ok, true);
  assert.equal((await request(second, "contribute")).ok, true);
  await through(world, 370);
  assert.ok(!first.bag.some((i) => i.id === seed.id));
  assert.ok(second.bag.some((i) => i.id === seed.id));
  const hud = toRenderWorld(world);
  assert.equal(hud.board!.requirements[0]!.have, 1);
  assert.deepEqual(world.townLife.notices.find((notice) => notice.id === post.notice_id)!.joinedBy, [first.id]);
  assert.ok((await request(author, "complete")).ok);
  await through(world, 375);
  assert.equal(toRenderWorld(reload(world)).board!.completedCount, 1);
});

test("假模型进镇后会自行赴约、开口和回复，不需要人工扮演 Bot", async () => {
  const world = new GameWorld(fresh(), { agent: makeAgentRunner({ llm: makeFarmerLLM({ townSocial: true }) }), maxDay: 2 });
  join(world, "阿梨", shared);
  join(world, "阿雨", cottage);
  await world.run();
  assert.ok(world.events.some((e) => e.type === "tavern-gather" && e.text.includes("同桌")));
  assert.ok(world.townLife.threads.some((t) => t.participants.length >= 2 && t.turns.length >= 2));
});

test("HTTP 在模型思考时拒绝创建，暂停后创建通过状态和 SSE 生效", { timeout: 9000 }, async () => {
  const gate = Promise.withResolvers<void>();
  const server = await startServer({ port: 0, live: false, agent: async () => {
    await gate.promise;
    return idle();
  } });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const { port } = address;
  const stream = subscribeTimeline(port);
  const create = (data: unknown) => requestLocal(port, "/api/bots", "POST", data);
  try {
    await stream.next((frame) => frame.thinking === true);
    assert.equal((await create({ name: "阿梨", housing: shared })).status, 409);
    assert.equal((await requestLocal(port, "/api/bots", "POST")).status, 415);
    assert.equal((await requestLocal(port, "/api/bots", "DELETE")).status, 405);
    assert.equal((await create({ name: "阿梨", housing: { kind: "cottage", buildingId: "library" } })).status, 400);
    await requestLocal(port, "/api/pause", "POST");
    gate.resolve();
    await stream.next((frame) => frame.thinking === false && frame.running === false);
    const created = await create({ name: "阿梨", housing: "cottage", background: "搬来照料桃树", traits: ["好奇"], gender: "male" });
    assert.equal(created.status, 201);
    const { bot } = JSON.parse(created.body);
    assert.equal(bot.position.map, "farm");
    assert.equal(bot.housing, "cottage");
    assert.equal((await create({ name: "邻居", housing: bot.homeAssignment })).status, 409);
    await stream.next((frame) => frame.bots?.some((p) => p.id === bot.id) === true);
    const residents = JSON.parse((await requestLocal(port, "/api/bots")).body);
    assert.equal(residents.housing.cottages.find((h: { residentId: string }) => h.residentId === bot.id).buildingId,
      bot.homeAssignment.buildingId);
    const snapshot = JSON.parse((await requestLocal(port, "/api/state")).body);
    assert.equal(snapshot.bots.length, 2);
    assert.equal(snapshot.townLife.landmarks.length, 3);
    assert.deepEqual(snapshot.board, undefined);
    assert.ok(snapshot.buildings.some((b: { id: string; type: string }) => b.id === bot.homeAssignment.buildingId && b.type === "cottage"));
    assert.deepEqual(getState()!.world.bots.get(bot.id)!.persona.traits, ["好奇"]);
    assert.equal(getState()!.world.bots.get(bot.id)!.persona.background, "搬来照料桃树");
    assert.equal(snapshot.bots.find((p: { id: string }) => p.id === bot.id).gender, "male");
    assert.equal((await requestLocal(port, "/api/town")).status, 200);
  } finally {
    gate.resolve();
    stream.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

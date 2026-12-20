import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCatchupDigest, catchupCursor, type DigestCursor } from "../core/catchup-digest.ts";
import { recordCompendiumDiscovery } from "../core/compendium.ts";
import { ensureFarmGreenhouse, FARM_GREENHOUSE_POS, tickFarmGreenhouseAtDawn } from "../core/greenhouse.ts";
import { ensureAquaculture, tickAquacultureAtDawn } from "../core/aquaculture.ts";
import { availableMail, enqueueMail, MAILBOX_POS } from "../core/mailbox.ts";
import { finishResidentExchange } from "../core/resident-exchange.ts";
import { applyRelationshipPresets, recordActivityOutcome, recordResidentDialogue } from "../core/resident-relationships.ts";
import { residentPosition } from "../core/resident-presence.ts";
import { advanceSharedActivity, commandSharedActivity, observeSharedActivityAction } from "../core/shared-activities.ts";
import { SEA_TRAP_POS } from "../core/town-projects.ts";
import { GameWorld } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { interiorForBuilding, interiorGuest } from "../data/interiors.ts";
import { findLandmark } from "../data/town-life.ts";
import type { Action, Bot, GameEvent, MailItem, Position, SharedActivity } from "../types.ts";

// Run only: node --test src/verify/wp09-catchup-digest.ts
// In-memory fixtures and core producers only: no server, configuration, save I/O or LLM.
const persona = { name: "阿青", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const pos = (x = 22, y = 12): Position => ({ map: "farm", x, y });
const baseline = (): DigestCursor => ({ time: 360, seq: -1, mailIds: [] });
const event = (seq: number, extra: Partial<GameEvent> = {}): GameEvent => ({
  seq, at: 360 + seq, realAt: 0, type: "compendium_new", category: "milestone", baseScore: 22,
  text: `公开高光${seq}`, focus: { position: pos(), label: "田边" }, ...extra,
});
function mock(events: GameEvent[] = []) {
  return { time: 400, day: 1, events, bots: new Map<string, Bot>() };
}
function fresh() {
  const data = makeWorld({ botPersona: persona });
  data.queue = [];
  data.events = [];
  data.mailbox = [];
  data.npcs.clear();
  data.townLife = { notices: [], threads: [], completedNotices: 0 };
  const a = data.bots.get("bot_1")!;
  const b = makeBot({ id: "bot_2", persona: { ...persona, name: "阿梨" } });
  data.bots.set(b.id, b);
  for (const bot of [a, b]) { bot.position = pos(); bot.bag = []; }
  const world = new GameWorld(data, { agent: async () => { throw new Error("专项禁止启动 Agent"); } });
  world.queue = [];
  return { world, a, b };
}
function propose(world: GameWorld, a: Bot, b: Bot, kind: SharedActivity["kind"] = "gathering") {
  const result = commandSharedActivity(world, a, {
    action: "propose", kind, title: "一起照顾田地", participants: [b.id], position: pos(),
    starts_at: world.time, ends_at: world.time + 30,
    ...(kind === "labor" ? { objectives: [a, b].map((bot) => ({ bot_id: bot.id, action: "water", count: 1 })) } : {}),
  });
  assert.ok(result.ok, result.error);
  return world.townLife.sharedActivities!.at(-1)!;
}
function agree(world: GameWorld, a: Bot, b: Bot, activity: SharedActivity) {
  for (const [bot, action] of [[b, "accept"], [a, "schedule"]] as const) {
    const result = commandSharedActivity(world, bot, { action, id: activity.id, revision: activity.revision });
    assert.ok(result.ok, result.error);
  }
  advanceSharedActivity(world, { type: "shared_activity_start", at: world.time, activityId: activity.id, revision: activity.revision });
}
function state(world: GameWorld) {
  return structuredClone({ time: world.time, day: world.day, bots: world.bots, queue: world.queue,
    events: world.events, townLife: world.townLife, mailbox: world.mailbox });
}

 test("WP09 首访仅基线；空旧档与不足数据不编造故事", () => {
  const old = mock();
  assert.deepEqual(catchupCursor(old), { time: 400, seq: -1, mailIds: [] });
  assert.deepEqual(buildCatchupDigest(old), { cursor: catchupCursor(old), items: [], reset: false, truncated: false });
  assert.deepEqual(buildCatchupDigest(old, baseline()).items, []);
  old.events.push(event(0));
  assert.deepEqual(buildCatchupDigest(old).items, []);
  assert.equal(buildCatchupDigest(old, baseline()).items.length, 1);
});

test("多人加工交接只在完成后进入回顾，定位实际取货者", async () => {
  const {world, a} = fresh();
  const cursor = catchupCursor(world);
  const action: Action = { type:"craft", startedAt:world.time, until:world.time+2, energyCost:0,
    args:{action:"collect", collected:["铜锭×1"]} };
  world.schedule({type:"action_done", bot:a.id, at:action.until, action});
  assert.equal(buildCatchupDigest(world,cursor).items.length,0);
  await world.step();
  const collected = buildCatchupDigest(world,cursor).items.find(i=>i.type==="machine_collection");
  assert.equal(collected?.target.botId,a.id);
  assert.equal(collected?.text,a.name+"取走了加工成品：铜锭×1");
});

test("回顾保留已结算的矿洞与攀塔事件，不提前展示下一次探险", () => {
  const world = mock([
    event(0, { type:"mine_delve", category:"daily" }),
    event(1, { type:"world_tree_climb", category:"daily" }),
    event(2, { type:"mine_delve", category:"daily", at:500 }),
  ]);
  const result = buildCatchupDigest(world, baseline());
  assert.deepEqual(result.items.map(i => i.type), ["mine_delve", "world_tree_climb"]);
  assert.equal(buildCatchupDigest(world, result.cursor).items.length, 0);
});

test("WP09 真实图鉴事件、同刻 seq=0、新游标无重复且不读取未来", () => {
  const { world, a } = fresh();
  const cursor = catchupCursor(world);
  assert.equal(cursor.seq, -1);
  assert.equal(recordCompendiumDiscovery(world, a, "wood").isNew, true);
  assert.equal(recordCompendiumDiscovery(world, a, "stone").isNew, true);
  assert.equal(world.events[0]!.seq, 0);
  assert.equal(world.events[0]!.at, world.events[1]!.at);
  world.events.push(event(999, { at: world.time + 100, text: "FUTURE_STORY" }));
  const result = buildCatchupDigest(world, cursor);
  assert.equal(result.items.length, 2);
  assert.equal(result.cursor.seq, 1);
  assert.equal(result.truncated, false);
  assert.doesNotMatch(JSON.stringify(result), /FUTURE_STORY/);
  assert.deepEqual(result.items.map((item) => item.id), ["event:0", "event:1"]);
  assert.equal(buildCatchupDigest(world, result.cursor).items.length, 0);
  assert.equal(recordCompendiumDiscovery(world, a, "quartz").isNew, true);
  assert.equal(buildCatchupDigest(world, result.cursor).items.length, 1, "同分钟新事件不能被 time 门槛漏掉");
});

test("WP09 pushEvent 不采规划终点，保留真实位置；显式 focus 深拷贝", () => {
  const { world, a, b } = fresh();
  const origin = pos();
  a.position = pos(40, 20); // planning has reserved a future endpoint
  world.queue.push({ type: "action_done", bot: a.id, at: world.time + 20,
    action: { type: "go", startedAt: world.time + 10, until: world.time + 20,
      energyCost: 0, position: origin, path: [origin, a.position] } });
  world.pushEvent({ type: "compendium_new", bot: a.name, category: "milestone", baseScore: 22, text: "真实记录" });
  const stored = world.events.at(-1)!;
  assert.deepEqual(stored.focus, { position: origin, label: a.name, botId: a.id });
  world.time += 15;
  assert.deepEqual(buildCatchupDigest(world, baseline()).items[0]!.target.position, residentPosition(world, a));
  assert.notDeepEqual(stored.focus!.position, residentPosition(world, a));
  const focus = { position: pos(23), label: "约定地点" };
  world.pushEvent({ type: "shared_activity_completed", category: "emotion", baseScore: 55, text: "共同完成", focus });
  focus.position.x = 99;
  focus.label = "已经变了";
  assert.deepEqual(world.events.at(-1)!.focus, { position: pos(23), label: "约定地点" });
  b.name = a.name;
  world.pushEvent({ type: "compendium_new", bot: a.name, category: "milestone", baseScore: 22, text: "重名" });
  assert.equal(world.events.at(-1)!.focus, undefined, "重名不猜居民身份");
});

test("WP09 旧事件唯一姓名定位、真实室内位置、移除居民回退保存场所", () => {
  const { world, a, b } = fresh();
  const room = interiorForBuilding("shop_blacksmith")!;
  a.position = interiorGuest(room);
  const old = mock([event(0, { bot: a.name, focus: undefined })]);
  old.bots.set(a.id, a);
  const target = buildCatchupDigest(old, baseline()).items[0]!.target;
  assert.deepEqual(target, { position: a.position, label: a.name, botId: a.id });
  assert.equal(target.position.map, "in_shop_blacksmith");
  b.name = a.name;
  old.bots.set(b.id, b);
  assert.equal(buildCatchupDigest(old, baseline()).items.length, 0);
  old.bots.clear();
  assert.equal(buildCatchupDigest(old, baseline()).items.length, 0, "无保存场所的旧事件不造坐标");
  world.pushEvent({ type: "compendium_new", bot: a.name, category: "milestone", baseScore: 22, text: "保存场所" });
  // Remove the duplicate name, then capture the actual unique resident.
  world.bots.delete(b.id);
  world.pushEvent({ type: "compendium_new", bot: a.name, category: "milestone", baseScore: 22, text: "保存场所" });
  const saved = structuredClone(world.events.at(-1)!.focus!);
  world.bots.delete(a.id);
  const result = buildCatchupDigest(world, baseline());
  assert.deepEqual(result.items[0]!.target, { position: saved.position, label: saved.label });
  assert.equal(result.items[0]!.target.botId, undefined);
});

test("WP09 真实共同活动只展示结果且同活动去重，不泄露拒绝或观察", () => {
  const { world, a, b } = fresh();
  applyRelationshipPresets(world, b, [{ withId: a.id, label: "friend", impression: "PRIVATE_IMPRESSION",
    peerImpression: "PRIVATE_PEER", sharedHistory: "PRESET_HISTORY" }]);
  const cursor = catchupCursor(world);
  const activity = propose(world, a, b);
  assert.deepEqual(buildCatchupDigest(world, cursor).items, []);
  agree(world, a, b, activity);
  assert.deepEqual(buildCatchupDigest(world, cursor).items.map((item) => item.type), ["shared_activity_active"]);
  world.time += 5;
  advanceSharedActivity(world, { type: "shared_activity_check", at: world.time, activityId: activity.id, revision: 1 });
  assert.equal(activity.status, "completed");
  const result = buildCatchupDigest(world, cursor);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]!.type, "shared_activity_completed");
  assert.deepEqual(result.items[0]!.target, { position: pos(), label: activity.title });
  const transitions = world.events.filter((e) => e.type.startsWith("shared_activity_"));
  assert.ok(transitions.every((e) => e.subjectId === `activity:${activity.id}`));
  const next = propose(world, a, b);
  assert.ok(commandSharedActivity(world, b, { action: "decline", id: next.id, revision: 1, reason: "PRIVATE_REASON" }).ok);
  b.residentRelationships![a.id]!.experiences.push({ factId: "private", at: world.time, observation: "PRIVATE_OBSERVATION", importance: 10 });
  recordResidentDialogue(world, a, [b], { id: "chat", participants: [a.id, b.id], turns: [
    { at: world.time, speakerId: a.id, text: "CHAT_NOT_HIGHLIGHT", tone: "friendly", map: "farm" },
  ] });
  assert.doesNotMatch(JSON.stringify(buildCatchupDigest(world, baseline())), /PRIVATE_|PRESET_HISTORY|CHAT_NOT_HIGHLIGHT/);
  const factEvent = world.events.find((e) => e.subjectId === `relationship:activity:${activity.id}:1:completed`)!;
  assert.deepEqual(factEvent.focus, { position: pos(), label: a.name, botId: a.id });
});

test("WP09 真实交付与已生效劳动优先，关系事实用 actor 定位", () => {
  const { world, a, b } = fresh();
  const cursor = catchupCursor(world);
  const gift: Action = { type: "talk", startedAt: world.time - 1, until: world.time, energyCost: 0, position: pos(),
    interaction: { kind: "resident-gift", id: "real-gift", recipientId: b.id,
      items: [{ id: "wood", name: "木材", kind: "material", count: 1 }] } };
  assert.equal(finishResidentExchange(world, a, gift), true);
  assert.equal(b.bag.find((item) => item.id === "wood")?.count, 1);
  const giftEvent = world.events.find((e) => e.type === "relationship_fact")!;
  assert.equal(giftEvent.subjectId, "relationship:gift:real-gift");
  assert.deepEqual(giftEvent.focus, { position: pos(), label: a.name, botId: a.id });
  const activity = propose(world, a, b, "labor");
  agree(world, a, b, activity);
  world.time++;
  const before = { id: "plot", area: "north_field" as const, x: 22, y: 12, tilled: true, wateredToday: false };
  observeSharedActivityAction(world, b, { type: "water", startedAt: activity.startsAt, until: world.time,
    energyCost: 1, resourceChanges: [{ order: 1, botId: b.id, startedAt: activity.startsAt, effectiveAt: world.time,
      committed: true, plots: [{ id: before.id, before, after: { ...before, wateredToday: true } }] }] });
  const work = world.events.find((e) => e.subjectId?.startsWith("relationship:work:"))!;
  assert.ok(work);
  assert.equal(work.focus!.botId, b.id);
  assert.ok(buildCatchupDigest(world, cursor).items.some((item) => item.id === `event:${work.seq}`));
  // Expired/removed actor is handled by the public producer's participant fallback.
  world.bots.delete(a.id);
  activity.status = "missed";
  recordActivityOutcome(world, activity);
  assert.equal(world.events.at(-1)!.focus!.botId, b.id);
  // Legacy fact events still require structured public evidence; no text regex promotion.
  delete giftEvent.subjectId;
  assert.ok(buildCatchupDigest(world, cursor).items.some((item) => item.id === `event:${giftEvent.seq}`));
});

test("WP09 真实建设事件与确切全局映射包含真实室内 lookup", () => {
  const { world } = fresh();
  const cursor = catchupCursor(world);
  ensureFarmGreenhouse(world).buildingUntilDay = world.day;
  ensureAquaculture(world).buildingUntilDay = world.day;
  assert.equal(tickFarmGreenhouseAtDawn(world).completedNow, true);
  assert.equal(tickAquacultureAtDawn(world).completedNow, true);
  const result = buildCatchupDigest(world, cursor);
  assert.deepEqual(result.items.find((item) => item.type === "farm_greenhouse_built")!.target.position, FARM_GREENHOUSE_POS);
  assert.ok(result.items.some((item) => item.type === "aquaculture_built"));
  const types = ["town_project_done", "farm_greenhouse_built", "aquaculture_built", "lake_trap_unlocked"];
  const old = mock(types.map((type, seq) => event(seq, { type, category: "daily", focus: undefined })));
  const targets = buildCatchupDigest(old, baseline()).items.map((item) => item.target.position);
  assert.deepEqual(targets, [findLandmark("plaza_notice_board")!.position, FARM_GREENHOUSE_POS, SEA_TRAP_POS,
    interiorGuest(interiorForBuilding("shop_blacksmith")!)]);
  assert.equal(targets[3]!.map, "in_shop_blacksmith");
  old.events.push(event(4, { type: "unknown", focus: undefined, text: "图书馆 灯塔 温室 市政厅" }));
  assert.equal(buildCatchupDigest(old, baseline()).items.length, 4, "不凭自由文本猜地点");
});

test("WP09 今日/未来邮件差集、同分钟新信、全部可见 ID 与白名单", () => {
  const { world } = fresh();
  const cursor = catchupCursor(world);
  const draft = { day: world.day, fromId: "npc_11", fromName: "镇长", subject: "公开主题", body: "PRIVATE_MAIL_BODY" };
  const today = enqueueMail(world, { ...draft, items: [{ id: "PRIVATE_ITEM", name: "PRIVATE_ATTACHMENT", kind: "material", count: 1 }] });
  const future = enqueueMail(world, { ...draft, day: world.day + 1, subject: "FUTURE_MAIL" });
  const routine = enqueueMail(world, { ...draft, fromId: "ordinary", fromName: "邻居", subject: "例行委托" });
  assert.equal(world.events.length, 0, "邮件不依赖事件流");
  const result = buildCatchupDigest(world, cursor);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0], { id: `mail:${today.id}`, day: world.day, type: "mail", text: "镇长：公开主题",
    target: { position: MAILBOX_POS, label: "农舍邮箱" } });
  assert.deepEqual(new Set(result.cursor.mailIds), new Set([today.id, routine.id]));
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|FUTURE_MAIL|body|items.*PRIVATE_ITEM/);
  assert.equal(buildCatchupDigest(world, result.cursor).items.length, 0);
  const sameMinute = enqueueMail(world, { ...draft, subject: "同刻奖励", gold: 50 });
  const next = buildCatchupDigest(world, result.cursor);
  assert.deepEqual(next.items.map((item) => item.id), [`mail:${sameMinute.id}`]);
  world.day++;
  world.time += 1440;
  const tomorrow = buildCatchupDigest(world, next.cursor);
  assert.deepEqual(tomorrow.items.map((item) => item.id), [`mail:${future.id}`]);
  assert.equal(Object.hasOwn(tomorrow.items[0]!, "at"), false);
  assert.deepEqual(new Set(tomorrow.cursor.mailIds), new Set(availableMail(world).map((mail) => mail.id)));
});

test("WP09 普通日常、聊天、preset 和未来事实均过滤", () => {
  const old = mock(["day_action:water", "day_action:go", "day_action:forage", "resident_gift_returned",
    "shared_activity_proposed", "shared_activity_accepted", "shared_activity_scheduled", "shared_activity_declined"]
    .map((type, seq) => event(seq, { type, category: "daily", baseScore: 5 })));
  old.events.push(event(8, { type: "relationship_fact", subjectId: "relationship:preset" }),
    event(9, { type: "relationship_fact", subjectId: "relationship:dialogue" }),
    event(10, { type: "relationship_fact", subjectId: "relationship:future" }));
  const world = { ...old, townLife: { relationshipFacts: [
    { id: "preset", at: 360, kind: "preset" as const, participants: [], importance: 10, text: "PRESET" },
    { id: "dialogue", at: 360, kind: "dialogue" as const, participants: [], importance: 10, text: "CHAT" },
    { id: "future", at: 500, kind: "gift" as const, participants: [], importance: 10, text: "FUTURE" },
  ] } };
  assert.equal(buildCatchupDigest(world, baseline()).items.length, 0);
});

test("WP09 同主题最重要且同分最新；选重要性后按时间读序，上限 5–8", () => {
  const old = mock(Array.from({ length: 12 }, (_, i) => event(i, { baseScore: i * 5 })));
  for (const [limit, count] of [[undefined, 8], [999, 8], [6, 6], [1, 5], [NaN, 8]] as const) {
    const result = buildCatchupDigest(old, baseline(), limit);
    assert.equal(result.items.length, count);
    assert.deepEqual(result.items.map((item) => item.id), old.events.slice(-count).map((e) => `event:${e.seq}`));
    assert.equal(result.truncated, false, "展示上限不是留存不足");
  }
  old.events = [event(0, { subjectId: "same", baseScore: 90 }), event(1, { subjectId: "same", baseScore: 20 }),
    event(2, { subjectId: "same", baseScore: 90 }), event(3, { type: "shared_activity_completed", subjectId: "activity:one" }),
    event(4, { type: "shared_activity_active", subjectId: "activity:one" })];
  assert.deepEqual(buildCatchupDigest(old, baseline()).items.map((item) => item.id), ["event:2", "event:3"]);
  old.events = [event(0, { type: "shared_activity_active", subjectId: "activity:one" }),
    event(1, { type: "shared_activity_missed", subjectId: "activity:one" })];
  assert.deepEqual(buildCatchupDigest(old, baseline()).items.map((item) => item.type), ["shared_activity_missed"]);
});

test("WP09 回档 reset 与真实 trim，安静时段不误报", () => {
  const old = mock([event(0), event(1), event(2), event(3)]);
  for (const cursor of [{ ...baseline(), time: 401 }, { ...baseline(), seq: 4 }]) {
    const result = buildCatchupDigest(old, cursor);
    assert.equal(result.reset, true);
    assert.deepEqual(result.items, []);
    assert.equal(result.truncated, false);
  }
  const seenFirst = { time: 360, seq: 0, mailIds: [] };
  old.events = old.events.slice(2);
  assert.equal(buildCatchupDigest(old, seenFirst).truncated, true);
  assert.equal(buildCatchupDigest(old, { ...seenFirst, seq: 1 }).truncated, false);
  assert.equal(buildCatchupDigest(old, catchupCursor(old)).truncated, false);
  assert.equal(buildCatchupDigest(old).truncated, false);
  assert.equal(buildCatchupDigest(mock(), baseline()).truncated, false);
  const gap = mock([event(0), event(2)]);
  assert.equal(buildCatchupDigest(gap, baseline()).truncated, true);
  gap.events.push(event(1, { at: 999 }));
  assert.equal(buildCatchupDigest(gap, baseline()).truncated, false, "尚在流中的未来条目不是被清理");
});

test("WP09 返回字段白名单、深隔离、只读且不访问私人档案", () => {
  const { world, a } = fresh();
  const cursor = catchupCursor(world);
  world.pushEvent({ type: "compendium_new", category: "milestone", baseScore: 22, text: "公开事件", bot: a.name });
  enqueueMail(world, { day: world.day, fromId: "npc_11", fromName: "镇长", subject: "公开信", body: "PRIVATE_BODY", gold: 10 });
  const original = state(world);
  const result = buildCatchupDigest(world, cursor);
  assert.deepEqual(state(world), original);
  assert.deepEqual(Object.keys(result).sort(), ["cursor", "items", "reset", "truncated"]);
  assert.deepEqual(Object.keys(result.cursor).sort(), ["mailIds", "seq", "time"]);
  for (const item of result.items) {
    assert.deepEqual(Object.keys(item).sort(), (item.type === "mail"
      ? ["id", "day", "type", "text", "target"] : ["id", "day", "at", "type", "text", "target"]).sort());
    assert.deepEqual(Object.keys(item.target.position).sort(), ["map", "x", "y"]);
  }
  result.items[0]!.target.position.x = 999;
  result.cursor.mailIds.push("tampered");
  assert.deepEqual(state(world), original);
  Object.defineProperty(a, "residentRelationships", { get() { throw new Error("不应读取私人关系"); } });
  Object.defineProperty(world.mailbox[0]!, "body", { get() { throw new Error("不应读取邮件正文"); } });
  Object.assign(world.events[0]!, { observation: "PRIVATE_OBSERVATION", reason: "PRIVATE_REASON" });
  Object.assign(world.events[0]!.focus!, { secret: "PRIVATE_FOCUS" });
  Object.assign(world.events[0]!.focus!.position, { secret: "PRIVATE_POSITION" });
  const safe = buildCatchupDigest(world, cursor);
  assert.doesNotMatch(JSON.stringify(safe), /PRIVATE_|observation|reason|secret|body/);
  assert.deepEqual(Object.keys(safe.items.find((item) => item.type !== "mail")!.target).sort(), ["botId", "label", "position"]);
});

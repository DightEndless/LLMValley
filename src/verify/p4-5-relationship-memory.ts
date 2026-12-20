import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { buildContext } from "../agent/context.ts";
import { createResident } from "../core/residents.ts";
import { recordActivityOutcome, recordResidentDialogue, residentRelationshipContext } from "../core/resident-relationships.ts";
import { observeSharedActivityAction } from "../core/shared-activities.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import type { Bot, DialogueThread, Item, ResidentRelationshipLabel, SharedActivity } from "../types.ts";

const persona = { name: "阿青", background: "PRIVATE_PERSONA_A", traits: [], speechStyle: "简短", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 720 });
function fresh() {
  const data = makeWorld({ botPersona: persona });
  data.queue = [];
  data.npcs.clear();
  return new GameWorld(data, { agent: idle, lookaheadMinutes: 0 });
}
function join(world: GameWorld, relationships?: unknown, name = "阿梨") {
  const result = createResident(world, { name, housing: "shared", relationships });
  assert.ok(result.ok, JSON.stringify(result));
  const bot = result.bot;
  world.cancelWakeups(bot.id);
  for (const resident of world.bots.values()) resident.position = { map: "farm", x: 22, y: 12 };
  return bot;
}
function pair(label: ResidentRelationshipLabel = "friend", allowRomance = false) {
  const world = fresh();
  const a = world.bots.get("bot_1")!;
  const b = join(world, [{ withId: a.id, label, allowRomance, customLabel: "老同学",
    impression: "PRIVATE_B：觉得对方稳重", peerImpression: "PRIVATE_A：觉得对方好奇", sharedHistory: "共同修过海边的木桥" }]);
  return { world, a, b };
}
async function through(world: GameWorld, at: number) {
  world.schedule({ type: "weather_change", at, weather: { ...world.weather } });
  let steps = 0;
  while (world.queue[0] && world.queue[0].at <= at) {
    assert.ok(++steps < 2000);
    await world.step();
  }
}
function tool(world: GameWorld, bot: Bot, name: string, args: Record<string, unknown>) {
  const plan = new ActionPlan(world.time, 720);
  const result = executeTool({ world, bot, plan }, name, args);
  assert.ok(result.ok, `${name}: ${JSON.stringify(result)}`);
  for (const action of plan.actions) {
    action.position ??= { ...bot.position };
    world.schedule({ type: "action_done", bot: bot.id, at: action.until, action });
  }
  return { result, action: plan.actions.at(-1) };
}
function reflect(world: GameWorld, bot: Bot, peer: Bot, args: Record<string, unknown> = {}) {
  return executeTool({ world, bot, plan: new ActionPlan(world.time) }, "reflect_relationship", {
    peer_id: peer.id, impression: "我记得这段经历，但还需要继续了解对方。",
    fact_ids: [world.townLife.relationshipFacts![0]!.id], ...args,
  });
}
function meeting(world: GameWorld, a: Bot, b: Bot, kind: SharedActivity["kind"] = "gathering", objectives?: unknown, endsAt = world.time + 30) {
  tool(world, a, "shared_activity", { action: "propose", title: "田边的约定", kind,
    participants: [a.id, b.id], position: a.position, starts_at: world.time, ends_at: endsAt, objectives });
  const activity = world.townLife.sharedActivities!.at(-1)!;
  tool(world, b, "shared_activity", { action: "accept", id: activity.id, revision: activity.revision });
  tool(world, a, "shared_activity", { action: "schedule", id: activity.id, revision: activity.revision });
  return activity;
}
const food = (): Item => ({ id: "lunch", name: "热饭", kind: "food", count: 1 });

for (const [label, expected] of Object.entries({ stranger: 0, neighbor: 5, friend: 35, family: 60, business_partner: 30, rival: 10, lover: 70, custom: 15 })) {
  test(`WP07 ${label} 预设立即生效并保存双方独立初始印象`, () => {
    const { world, a, b } = pair(label as ResidentRelationshipLabel, label === "lover");
    assert.equal(a.relationships.get(b.id), expected);
    assert.equal(b.relationships.get(a.id), expected);
    assert.equal(a.residentRelationships![b.id]!.label, label);
    assert.equal(b.residentRelationships![a.id]!.label, label);
    assert.match(a.residentRelationships![b.id]!.impression, /PRIVATE_A/);
    assert.match(b.residentRelationships![a.id]!.impression, /PRIVATE_B/);
    assert.match(world.townLife.relationshipFacts![0]!.text, /共同修过海边的木桥/);
    assert.doesNotMatch(JSON.stringify(world.events), /PRIVATE_[AB]/);
    assert.doesNotMatch(JSON.stringify(world.townLife.relationshipFacts), /PRIVATE_[AB]/);
  });
}

test("WP07 单居民与未设置关系的直接入住不增加门槛或凭空创建关系", () => {
  const world = fresh();
  const a = world.bots.get("bot_1")!;
  assert.equal(a.residentRelationships, undefined);
  assert.match(residentRelationshipContext(world, a), /亲近不自动/);
  const b = join(world);
  assert.equal(a.residentRelationships, undefined);
  assert.equal(b.residentRelationships, undefined);
  assert.equal(a.relationships.size, 0);
  assert.equal(b.relationships.size, 0);
});

for (const invalid of [null, {}, [{ withId: "missing", label: "friend" }],
  [{ withId: "bot_1", label: "lover" }], [{ withId: "bot_1", label: "custom", customLabel: " " }],
  [{ withId: "bot_1", label: "__proto__" }], [{ withId: "bot_1", label: "constructor" }],
  [{ withId: "bot_1", label: "friend", allowRomance: "true" }],
  [{ withId: "bot_1", label: "friend", impression: "长".repeat(501) }],
  [{ withId: "bot_1", label: "friend", sharedHistory: [] }],
  [{ withId: "bot_1", label: "friend" }, { withId: "bot_1", label: "family" }]]) {
  test(`WP07 非法关系设定原子拒绝 ${JSON.stringify(invalid).slice(0, 85)}`, () => {
    const world = fresh();
    const before = JSON.stringify(serializeWorld(world, 0));
    const result = createResident(world, { name: "阿梨", housing: "shared", relationships: invalid });
    assert.equal(result.ok, false);
    assert.equal(JSON.stringify(serializeWorld(world, 0)), before);
  });
}

test("WP07 同一真实迟到在双方留下不同观察，再各自反思而不互相覆写", async () => {
  const { world, a, b } = pair();
  const activity = meeting(world, a, b);
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, 364);
  b.position = { ...a.position };
  await through(world, 365);
  const fact = world.townLife.relationshipFacts!.find((entry) => entry.kind === "arrival" && entry.actorId === b.id)!;
  assert.ok(fact);
  assert.match(fact.text, /晚了[45]分钟/);
  const observationA = a.residentRelationships![b.id]!.experiences.find((entry) => entry.factId === fact.id)!;
  const observationB = b.residentRelationships![a.id]!.experiences.find((entry) => entry.factId === fact.id)!;
  assert.match(observationA.observation, /还不了解原因/);
  assert.match(observationB.observation, /需要说明迟到/);
  const values = [a.relationships.get(b.id), b.relationships.get(a.id)];
  assert.ok(reflect(world, a, b, { fact_ids: [fact.id], impression: "PRIVATE_A_NEW：愿意听听迟到原因" }).ok);
  assert.ok(reflect(world, b, a, { fact_ids: [fact.id], impression: "PRIVATE_B_NEW：我要解释自己的迟到" }).ok);
  assert.deepEqual([a.relationships.get(b.id), b.relationships.get(a.id)], values);
  for (const [self, peer, ownSecret, otherSecret] of [[a, b, "PRIVATE_A_NEW", "PRIVATE_B"], [b, a, "PRIVATE_B_NEW", "PRIVATE_A"]] as const) {
    const context = buildContext(self, world);
    assert.match(context, new RegExp(ownSecret));
    assert.doesNotMatch(context, new RegExp(otherSecret));
    assert.deepEqual(self.residentRelationships![peer.id]!.evidenceIds, [fact.id]);
  }
  assert.equal(activity.status, "active");
});

test("WP07 反思不能引用未来、无关、局外或不存在事实，失败不改私档和数值", () => {
  const { world, a, b } = pair();
  const outsider = join(world, undefined, "小禾");
  world.townLife.relationshipFacts!.push(
    { id: "future", at: world.time + 1, kind: "gift", participants: [a.id, b.id], text: "尚未发生", importance: 9 },
    { id: "unheard", at: world.time, kind: "dialogue", participants: [b.id, outsider.id], text: "A不在场", importance: 2 });
  for (const args of [{ fact_ids: ["missing"] }, { fact_ids: ["future"] }, { fact_ids: ["unheard"] },
    { fact_ids: [] }, { fact_ids: [1] }, { fact_ids: Array(6).fill("future") }, { impression: " " },
    { impression: "字".repeat(601) }, { label: "constructor" }, { label: "custom" }, { peer_id: a.id }]) {
    const before = JSON.stringify(serializeWorld(world, 0));
    assert.equal(reflect(world, a, b, args).ok, false);
    assert.equal(JSON.stringify(serializeWorld(world, 0)), before);
  }
  assert.equal(reflect(world, outsider, a).ok, false);
  assert.equal(outsider.residentRelationships, undefined);
  assert.doesNotMatch(residentRelationshipContext(world, outsider), /PRIVATE_[AB]|共同修过/);
});

test("WP07 高好感不自动恋爱，变更恋人标签需要双方许可", async () => {
  const { world, a, b } = pair("family");
  a.relationships.set(b.id, 99);
  b.relationships.set(a.id, 99);
  a.bag = [food()];
  await through(world, tool(world, a, "give", { to: b.id, item: "lunch" }).action!.until);
  assert.equal(a.relationships.get(b.id), 100);
  assert.equal(a.residentRelationships![b.id]!.label, "family");
  assert.equal(reflect(world, a, b, { label: "lover" }).ok, false);
  a.residentRelationships![b.id]!.allowRomance = true;
  assert.equal(reflect(world, a, b, { label: "lover" }).ok, false);
  b.residentRelationships![a.id]!.allowRomance = true;
  assert.equal(reflect(world, a, b, { label: "lover" }).ok, true);
  assert.equal(a.residentRelationships![b.id]!.label, "lover");
  assert.equal(b.residentRelationships![a.id]!.label, "family");
});

test("WP07 重复友好回复每日最多三点，真实赠食和记得喜好的权重更高", async () => {
  const { world, a, b } = pair("stranger");
  const thread: DialogueThread = { id: "bounded", participants: [a.id, b.id], turns: [] };
  for (let i = 0; i < 12; i++) {
    const speaker = i % 2 ? b : a;
    const other = i % 2 ? a : b;
    const previous = thread.turns.at(-1)?.speakerId;
    thread.turns.push({ at: world.time, speakerId: speaker.id, text: `早安${i}`, tone: "friendly", map: "farm" });
    recordResidentDialogue(world, speaker, [other], thread, previous);
    recordResidentDialogue(world, speaker, [other], thread, previous);
  }
  assert.equal(a.relationships.get(b.id), 3);
  assert.equal(b.relationships.get(a.id), 3);
  assert.equal(world.townLife.relationshipFacts!.filter((entry) => entry.kind === "dialogue").length, 12);
  b.persona.likes = ["热饭"];
  a.bag = [food()];
  const action = tool(world, a, "give", { to: b.id, item: "lunch" }).action!;
  assert.equal(world.townLife.relationshipFacts!.filter((entry) => entry.kind === "gift").length, 0);
  await through(world, action.until);
  assert.equal(a.relationships.get(b.id), 7);
  assert.equal(b.relationships.get(a.id), 13);
  assert.ok(b.residentRelationships![a.id]!.experiences.some((entry) => entry.observation.includes("我喜欢的东西")));
  const giftFact = world.townLife.relationshipFacts!.find((entry) => entry.kind === "gift")!;
  assert.ok(giftFact.importance > world.townLife.relationshipFacts!.find((entry) => entry.kind === "dialogue")!.importance);
  const before = JSON.stringify(serializeWorld(world, 0));
  observeSharedActivityAction(world, a, action);
  assert.equal(JSON.stringify(serializeWorld(world, 0)), before);
});

test("WP07 对方走开导致礼物退款时，不记录赠礼成功或提高关系", async () => {
  const { world, a, b } = pair("neighbor");
  a.bag = [food()];
  const action = tool(world, a, "give", { to: b.id, item: "lunch" }).action!;
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, action.until);
  assert.equal(a.relationships.get(b.id), 5);
  assert.equal(b.relationships.get(a.id), 5);
  assert.ok(a.bag.some((entry) => entry.id === "lunch"));
  assert.ok(!world.townLife.relationshipFacts!.some((entry) => entry.kind === "gift"));
});

test("WP07 分担农活按实际动作记录谁做了什么，而不是仅记活动结束", async () => {
  const { world, a, b } = pair("neighbor");
  world.farm.plots = [0, 1].map((i) => ({ id: `work_${i}`, x: 21 + i, y: 12, area: "north_field", tilled: true,
    wateredToday: false, crop: { id: "parsnip", plantedAt: 0, stage: 4, daysWatered: 4 } }));
  const activity = meeting(world, a, b, "labor", [
    { bot_id: a.id, action: "water", count: 2 }, { bot_id: b.id, action: "harvest", item: "parsnip", count: 2 },
  ]);
  await through(world, world.time);
  const water = tool(world, a, "water", { area: "north_field", count: 2 }).action!;
  assert.ok(!world.townLife.relationshipFacts!.some((entry) => entry.text.includes("浇水")));
  await through(world, water.until);
  assert.equal(activity.status, "active");
  const work = world.townLife.relationshipFacts!.find((entry) => entry.actorId === a.id && entry.text.includes("浇水"));
  assert.ok(work, "实际完成部分分工也必须留下可追溯的事实");
  assert.match(work.text, /阿青.*浇水.*2/);
  assert.ok(a.relationships.get(b.id)! > 5);
  const count = world.townLife.relationshipFacts!.length;
  observeSharedActivityAction(world, a, water);
  assert.equal(world.townLife.relationshipFacts!.length, count);
  const harvest = tool(world, b, "harvest", { area: "north_field", count: 2 }).action!;
  await through(world, harvest.until);
  assert.equal(activity.status, "completed");
  assert.ok(b.residentRelationships![a.id]!.experiences.some((entry) => entry.observation.includes("分担了农活")));
  assert.ok(a.relationships.get(b.id)! <= 17);
});

test("WP07 失约不机械扣分，之后真实履约会记住弥补而非抹平前事", async () => {
  const { world, a, b } = pair("friend");
  const first = meeting(world, a, b, "gathering", undefined, 368);
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, 368);
  assert.equal(first.status, "missed");
  assert.equal(a.relationships.get(b.id), 35);
  b.position = { ...a.position };
  const second = meeting(world, a, b);
  await through(world, 375);
  assert.equal(second.status, "completed");
  assert.equal(a.relationships.get(b.id), 43);
  assert.ok(a.residentRelationships![b.id]!.experiences.some((entry) => entry.observation.includes("重新积累信任")));
  const before = JSON.stringify(serializeWorld(world, 0));
  recordActivityOutcome(world, second);
  assert.equal(JSON.stringify(serializeWorld(world, 0)), before);
});

test("新共同经历只提醒尚未更新印象的当事人", async () => {
  const { world, a, b } = pair();
  const context = (bot: Bot) => residentRelationshipContext(world, bot, { compactFacts: true });
  assert.doesNotMatch(context(a), /reflect_relationship/);
  a.bag = [food()];
  await through(world, tool(world, a, "give", { to: b.id, item: "lunch" }).action!.until);
  const gift = world.townLife.relationshipFacts!.find(f => f.kind === "gift")!;
  assert.ok(context(a).includes(JSON.stringify({peer_id:b.id, fact_ids:[gift.id]})));
  assert.ok(reflect(world, a, b, {fact_ids:[gift.id]}).ok);
  assert.doesNotMatch(context(a), /reflect_relationship/);
  assert.match(context(b), /reflect_relationship/);
  assert.doesNotMatch(context(b), /PRIVATE_A/);
});

test("WP07 高频闲聊不能挤掉重要行动证据，事实和个人观察保持有界", async () => {
  const { world, a, b } = pair("neighbor");
  for (let i = 0; i < 30; i++) {
    a.bag = [food()];
    await through(world, tool(world, a, "give", { to: b.id, item: "lunch" }).action!.until);
  }
  assert.equal(a.relationships.get(b.id), 17);
  assert.equal(b.relationships.get(a.id), 17);
  assert.equal(a.residentRelationships![b.id]!.experiences.length, 24);
  const giftId = world.townLife.relationshipFacts!.find((entry) => entry.kind === "gift")!.id;
  const thread: DialogueThread = { id: "many_threads_fixture", participants: [a.id, b.id], turns: [] };
  for (let i = 0; i < 220; i++) {
    thread.turns.push({ at: world.time, speakerId: a.id, text: `闲聊${i}`, tone: "friendly", map: "farm" });
    recordResidentDialogue(world, a, [b], thread, b.id);
  }
  assert.equal(world.townLife.relationshipFacts!.length, 200);
  assert.ok(world.townLife.relationshipFacts!.some((entry) => entry.id === giftId), "闲聊不应挤掉真实赠食的证据");
  assert.match(residentRelationshipContext(world, b), /热饭/);
  assert.equal(b.relationships.get(a.id), 20);
});

test("WP07 JSON存档保留非对称理解、真实事实、恋爱边界与每日预算，旧档缺省可继续", async () => {
  const { world, a, b } = pair("lover", true);
  a.bag = [food()];
  await through(world, tool(world, a, "give", { to: b.id, item: "lunch" }).action!.until);
  assert.ok(reflect(world, a, b, { impression: "PRIVATE_A_AFTER_SAVE" }).ok);
  const saved = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
  const copy = new GameWorld(deserializeWorld(saved), { agent: idle });
  assert.equal(JSON.stringify(copy.bots.get(a.id)!.residentRelationships), JSON.stringify(a.residentRelationships));
  assert.equal(JSON.stringify(copy.bots.get(b.id)!.residentRelationships), JSON.stringify(b.residentRelationships));
  assert.deepEqual(copy.townLife.relationshipFacts, world.townLife.relationshipFacts);
  assert.deepEqual([...copy.bots.get(a.id)!.relationships], [...a.relationships]);
  const old = JSON.parse(JSON.stringify(serializeWorld(world, 0)));
  for (const bot of old.world.bots) delete bot.residentRelationships;
  delete old.world.townLife.relationshipFacts;
  const legacy = new GameWorld(deserializeWorld(old), { agent: idle });
  const oldA = legacy.bots.get(a.id)!;
  const oldB = legacy.bots.get(b.id)!;
  assert.match(residentRelationshipContext(legacy, oldA), /未设置恋爱倾向/);
  oldA.bag = [food()];
  await through(legacy, tool(legacy, oldA, "give", { to: oldB.id, item: "lunch" }).action!.until);
  assert.equal(oldA.residentRelationships![oldB.id]!.allowRomance, false);
  assert.equal(oldA.residentRelationships![oldB.id]!.label, "friend");
});

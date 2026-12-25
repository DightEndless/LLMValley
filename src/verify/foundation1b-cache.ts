import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLiveContext, buildMemoryPrefix } from "../agent/context.ts";
import { lookProjection, makeAgentRunner } from "../agent/loop.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import { recordToday } from "../core/memory.ts";
import { recordResidentGoldGift } from "../core/resident-relationships.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { formatClock } from "../core/time.ts";
import { ActionPlan, DAY_END, GameWorld } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { DAY_START, MINUTES_PER_DAY, type DiaryEntry, type WeeklyChronicle } from "../types.ts";
import type { LLMCaller } from "../ai/llm.ts";

const persona = { name: "青禾", background: "在山谷种地", traits: ["耐心"], speechStyle: "温和", likes: ["春雨"], dislikes: ["浪费"] };
const fresh = () => makeWorld({ botPersona: persona });
const idle = async () => ({ nextWakeIn: 720 });
const at = (day: number, minute: number) => (day - 1) * MINUTES_PER_DAY + minute;
const payload = (world: GameWorld) => JSON.parse(JSON.stringify(serializeWorld(world)));
const section = (prompt: string, label: string, next: string) =>
  prompt.slice(prompt.indexOf(label) + label.length, prompt.indexOf(next)).trim();

async function stepTo(world: GameWorld, day: number, minute: number): Promise<void> {
  const target = at(day, minute);
  while ((world.nextStepAt ?? Infinity) <= target) assert.ok(await world.step());
  assert.equal(world.time, target);
}

test("look 只省略本轮已知内容，变化和回变都完整发送", () => {
  const world = new GameWorld(fresh(), { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const result = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "look", {});
  const original = structuredClone(result);
  const project = lookProjection(String(result.relationshipUnderstanding));
  assert.deepEqual(project(result).townProjects, result.townProjects);
  assert.equal(project(result).townProjects, undefined);
  const changed = { ...result, relationshipUnderstanding: "新记录", townProjects: { progress: 2 } };
  assert.deepEqual(project(changed), changed);
  assert.deepEqual(project(result), original);
  assert.deepEqual(lookProjection("其他开场")(result), original);
  assert.deepEqual(result, original);
});

test("多人农务落空后提示实时余量，无任务时不引导反复尝试", () => {
  const raw = fresh();
  raw.bots.set("peer", makeBot({ id: "peer", persona }));
  const world = new GameWorld(raw, { agent: idle });
  const bot = world.bots.get("bot_1")!;
  const ctx = { world, bot, plan: new ActionPlan(world.time) };
  for (const name of ["water", "harvest"]) {
    const result = executeTool(ctx, name, { area: "北边田" });
    assert.equal(result.ok, false);
    assert.match(String(result.hint), /当前农场没有/);
  }
});

test("行动开场紧凑事实保留行动者、时序和私人边界，聊天仍用对象", () => {
  const raw = fresh();
  const bot = raw.bots.get("bot_1")!;
  const peer = makeBot({ id: "peer", persona: { ...persona, name: "邻居" } });
  raw.bots.set(peer.id, peer);
  const world = new GameWorld(raw, { agent: idle });
  recordResidentGoldGift(world, bot, peer, "intro", 10);
  const fact = { id: "shared", at: 0, participants: [bot.id, peer.id], kind: "gift" as const, text: "赠礼", importance: 2 };
  world.townLife.relationshipFacts = [
    fact, { ...fact, id: "second", actorId: peer.id, at: 1 },
    { ...fact, id: "future", at: world.time + 1 }, { ...fact, id: "other", participants: [peer.id] },
  ];
  const read = (chatOnly: boolean) => JSON.parse(section(buildLiveContext(bot, world, { chatOnly }),
    "【我经历过的共同事实】", "【我对邻居的私人理解】"));
  const { columns, data } = read(false);
  assert.equal(data.length, 2);
  assert.deepEqual(data.map((row: unknown[]) => row[columns.indexOf("actorId")]), [null, peer.id]);
  assert.deepEqual(read(true), world.townLife.relationshipFacts.slice(0, 2));
});

test("真实 Agent 请求按四层组装：同日 UTF-8 前缀完全一致，每轮只追加消息", async () => {
  const raw = fresh();
  const bot = raw.bots.get("bot_1")!;
  const peer = makeBot({ id: "neighbor", persona: { ...persona, name: "阿梨" } });
  peer.position = { ...bot.position };
  raw.bots.set(peer.id, peer);
  bot.commitments.push({ id: "dawn", withId: peer.id, withName: peer.name, text: "晨间约定甲", dueDay: 1, createdDay: 1, done: false });
  raw.townLife.notices.push({ id: "project", authorId: peer.id, text: "晨间项目甲", joinedBy: [], createdAt: 0 });
  raw.townLife.threads.push({ id: "thread", participants: [bot.id, peer.id], turns: [
    { at: 120, speakerId: peer.id, text: "附近才出现的旧对话", tone: "friendly", map: bot.position.map },
  ] });
  const requests: Array<Parameters<LLMCaller>[0]> = [];
  const world = new GameWorld(raw, { agent: makeAgentRunner({ llm: async (req) => {
    assert.equal(req.tools, TOOL_SCHEMAS);
    requests.push(structuredClone(req));
    const name = req.messages.length === 2 ? "look" : "done";
    return { content: null, toolCalls: [{ id: name, name, arguments: {} }] };
  } }) });
  assert.ok(Object.isFrozen(TOOL_SCHEMAS));
  assert.deepEqual(TOOL_SCHEMAS.slice(0, 3).map((schema) => schema.function.name), ["look", "search_memory", "expand_memory"]);

  for (const hour of [6, 10, 14, 18]) {
    world.time = hour * 60;
    if (hour !== 6) {
      world.weather = { ...world.weather, type: "storm" };
      bot.commitments[0]!.done = true;
      raw.townLife.notices.at(-1)!.text = "醒后已修改的项目";
      peer.position.map = "lake";
      bot.wallet += 17;
      bot.todayLog!.push(`实况 ${hour}`);
    }
    await world.thinkFor(bot.id);
  }

  const first = requests[0]!;
  const system = first.messages[0]!.content!;
  const labels = ["## 你所在的地方", "## 你是谁", "【月记编年】", "【本月周记】", "【本周日记】", "【今日概览】"];
  let prior = -1;
  for (const label of labels) {
    const pos = system.indexOf(label);
    assert.ok(pos > prior, label);
    prior = pos;
  }
  assert.match(system, /晨间约定甲/);
  assert.match(system, /search_memory.*expand_memory/);
  assert.match(system, /晨间项目甲/);
  assert.doesNotMatch(system, /暴雨|醒后已修改的项目|附近才出现的旧对话|实况/);
  assert.equal(requests.length, 8);
  const prefixBytes = (request: typeof first) => Buffer.from(JSON.stringify([request.tools, request.messages[0]]), "utf8");
  for (const [i, hour] of [6, 10, 14, 18].entries()) {
    const initial = requests[i * 2]!;
    const followUp = requests[i * 2 + 1]!;
    assert.deepEqual(prefixBytes(initial), prefixBytes(first));
    assert.deepEqual(followUp.messages.slice(0, initial.messages.length), initial.messages);
    assert.deepEqual(followUp.messages.map((msg) => msg.role), ["system", "user", "assistant", "tool"]);
    const live = initial.messages[1]!.content!;
    assert.match(live, new RegExp(`${String(hour).padStart(2, "0")}:00`));
    assert.match(live, /【本轮预算】.*【今日经过】/s);
    assert.doesNotMatch(live, /【今日概览】|晨间约定甲|醒后已修改的项目/);
    const look = JSON.parse(followUp.messages.at(-1)!.content!);
    assert.equal(look.relationshipUnderstanding, "与本轮最近一次关系信息相同");
    if (hour === 6) {
      assert.doesNotMatch(live, /附近才出现的旧对话/);
      assert.match(JSON.stringify(look.social.threads),/附近才出现的旧对话/);
      assert.equal(look.social.threads.length, 1);
    } else {
      assert.match(live, new RegExp(`实况 ${hour}`));
      // 过期且没有未读标记的对话不再重复注入。
      assert.doesNotMatch(live, /附近才出现的旧对话/);
      assert.equal(look.social.threads.length, 0);
    }
  }
});

test("当天经过不截断：22:00 同刻完成的动作和对话入档，次日 06:00 才清空", async () => {
  const raw = fresh();
  const bot = raw.bots.get("bot_1")!;
  const peer = makeBot({ id: "peer", persona: { ...persona, name: "邻居" } });
  peer.position = { ...bot.position };
  raw.bots.set(peer.id, peer);
  raw.queue = [{ type: "day_end", at: DAY_END, day: 1 }];
  const world = new GameWorld(raw, { agent: idle });
  for (let i = 0; i < 120; i++) {
    const until = DAY_START + i;
    world.schedule({ type: "action_done", at: until, bot: bot.id,
      action: { type: "water", startedAt: until - 1, until, desc: `浇水记录 ${i}`, energyCost: 0 } });
  }
  const speech = "最后一句话也要完整写下来";
  world.schedule({ type: "action_done", at: DAY_END, bot: bot.id, action: {
    type: "talk", startedAt: DAY_END - 5, until: DAY_END, energyCost: 0,
    interaction: { kind: "talk", recipients: [peer.id], threadId: "night", text: speech, tone: "friendly" },
  } });
  await stepTo(world, 1, DAY_START + 119);
  assert.equal(bot.todayLog!.length, 120);
  assert.equal(bot.todayLog![0], "06:00 浇水记录 0");
  assert.deepEqual(bot.diary.slice(), []);
  await stepTo(world, 1, DAY_END);
  assert.equal(bot.todayLog!.length, 121);
  assert.equal(bot.todayLog!.at(-1), `23:59 我对邻居说：「${speech}」`);
  assert.equal(peer.todayLog!.at(-1), `23:59 青禾 说：「${speech}」`);
  assert.deepEqual(bot.diary[0]!.events, bot.todayLog);
  await stepTo(world, 2, DAY_START);
  assert.deepEqual(bot.todayLog, []);
  assert.deepEqual(peer.todayLog, []);
  assert.equal(bot.dayFrozenPrefix!.day, 2);
  assert.match(buildMemoryPrefix(bot, world), /06:00 浇水记录 0/);
  assert.match(buildMemoryPrefix(bot, world), new RegExp(speech));
});

test("61 天记忆按期归并，首日原档仍可搜索、逐层展开和存读档", async () => {
  const dayOneNotes = ["BlueBELL 苗株", "bluebell 耐阴", "bluebell 试种", `Bluebell 试验报告 ${"额外细节".repeat(100)}`];
  const world = new GameWorld(fresh(), { maxDay: 61, agent: async (bot, w, plan) => {
    if (w.time === at(w.day, DAY_START)) {
      if (w.day === 1) for (const note of dayOneNotes) recordToday(bot, w.time, note);
      plan.push({ type: "harvest", minutes: 1, desc: `独立收获记录 #${w.day}` });
    }
    return idle();
  } });
  const bot = world.bots.get("bot_1")!;
  const prompt = () => buildMemoryPrefix(bot, world);
  const daily = () => section(prompt(), "【本周日记】", "【今日概览】");
  const weekly = () => section(prompt(), "【本月周记】", "【本周日记】");
  const monthly = () => section(prompt(), "【月记编年】", "【本月周记】");
  const calls = (w: GameWorld) => {
    const bot = w.bots.get("bot_1")!;
    const ctx = { world: w, bot, plan: new ActionPlan(w.time) };
    const search = (args: Record<string, unknown>) => executeTool(ctx, "search_memory", args);
    const expand = (id: unknown) => executeTool(ctx, "expand_memory", { id });
    return { search, expand };
  };
  const dayOneQuery = { keyword: "  bLuEbElL\t收获记录 ", day_from: 1, day_to: 1, week: 1, month: 1 };
  let month1: string | undefined;
  for (let day = 1; day <= 61; day++) {
    await stepTo(world, day, DAY_START);
    if ([8, 15, 22, 29, 57].includes(day)) assert.equal(daily(), "");
    if (day === 2) assert.match(daily(), /\[D1\] 第 1 天/);
    if (day === 8) assert.match(weekly(), /\[W1\] 第 1 周/);
    if (day === 29) assert.match(monthly(), /\[M1\] 第 1 月/);
    if (day === 29 || day === 57) assert.equal(weekly(), "");
    if (day === 7) {
      for (let i = 1; i <= 6; i++) assert.match(daily(), new RegExp(`独立收获记录 #${i}(?!\\d)`));
      assert.doesNotMatch(daily(), /独立收获记录 #7/);
    }
    if (day === 28) for (let i = 1; i <= 3; i++) assert.match(weekly(), new RegExp(`第 ${i} 周`));
    if (day === 36) {
      assert.doesNotMatch(daily(), /\[D1\]/);
      assert.doesNotMatch(weekly(), /\[W[1-4]\]/);
      assert.match(monthly(), /\[M1\]/);
      const { search } = calls(world);
      const diary = search(dayOneQuery);
      assert.equal(diary.ok, true);
      assert.equal(diary.time_cost_minutes, 0);
      assert.equal(diary.totalMatches, 1);
      assert.equal(diary.returned, 1);
      assert.deepEqual(diary.matches, [{
        id: "D1", level: "diary", day: 1, season: "spring", snippet: bot.diary[0]!.text,
        matchedEvents: dayOneNotes.slice(0, 3).map((line) => `06:00 ${line}`),
      }]);
      assert.deepEqual(search({ scope: "diary", keyword: "bluebell 不存在" }).matches, []);
      const report = search({ keyword: "试验报告" }).matches as Array<{ matchedEvents: string[] }>;
      assert.equal(report.length, 1);
      assert.equal(report[0]!.matchedEvents[0]!.length, 140);
      assert.deepEqual(search({ week: 1, month: 2 }).matches, []);
      const week = search({ scope: "weekly", week: 1, keyword: "收获记录", day_from: 7, day_to: 7 });
      assert.equal(week.totalMatches, 1);
      assert.deepEqual((week.matches as Record<string, unknown>[]).map(({ id }) => id), ["W1"]);
      const weekSnippet = (week.matches as Array<{ snippet: string }>)[0]!.snippet;
      assert.ok(weekSnippet.length <= 140);
      assert.doesNotMatch(weekSnippet, /\n/);
      const month = search({ scope: "monthly", month: 1, keyword: "收获记录", day_from: 28 });
      assert.equal(month.totalMatches, 1);
      assert.deepEqual((month.matches as Record<string, unknown>[]).map(({ id }) => id), ["M1"]);
      assert.equal(search({ scope: "monthly", day_from: 29 }).totalMatches, 0);
      for (const [limit, returned] of [[undefined, 8], [2, 2], [99, 15], [0, 1]]) {
        const result = search({ scope: "diary", limit });
        assert.equal(result.totalMatches, 35);
        assert.equal(result.returned, returned);
        assert.equal((result.matches as unknown[]).length, returned);
        assert.match(String(result.hint), /缩小.*expand_memory/);
      }
    }
    await stepTo(world, day, DAY_END);
    if (day % 7 === 0) assert.equal(daily(), "");
    else assert.match(daily(), new RegExp(`独立收获记录 #${day}(?!\\d)`));
    if (day % 28 === 0) assert.equal(weekly(), "");
    if (day === 28) month1 = monthly();
    if (month1 !== undefined) assert.ok(monthly().startsWith(month1));
    assert.equal(bot.monthlyChronicles!.length, Math.floor(day / 28));
  }
  assert.deepEqual(bot.monthlyChronicles!.map(({ text, ...dates }) => dates), [
    { month: 1, season: "spring", fromDay: 1, toDay: 28 },
    { month: 2, season: "summer", fromDay: 29, toDay: 56 },
  ]);
  assert.match(bot.monthlyChronicles![0]!.text, /第 4 周/);
  assert.match(bot.monthlyChronicles![1]!.text, /独立收获记录 #56/);
  assert.equal(bot.weeklyChronicles!.length, 8);
  assert.deepEqual(bot.diary.map(({ day }) => day), Array.from({ length: 61 }, (_, i) => i + 1));
  const { search, expand } = calls(world);
  const month = expand(" m1 ");
  assert.equal(month.ok, true);
  assert.equal(month.id, "M1");
  assert.equal(month.text, bot.monthlyChronicles![0]!.text);
  assert.deepEqual(month.children, bot.weeklyChronicles!.slice(0, 4).map((entry) => ({
    ...entry, id: `W${entry.week}`, level: "weekly",
  })));
  const week = expand("W1");
  assert.equal(week.ok, true);
  assert.equal(week.id, "W1");
  assert.equal(week.text, bot.weeklyChronicles![0]!.text);
  assert.deepEqual(week.children, bot.diary.slice(0, 7).map(({ day, season, text, events }) => ({
    day, season, text, id: `D${day}`, level: "diary", eventCount: events!.length,
  })));
  const diary = expand("D1");
  assert.equal(diary.ok, true);
  assert.equal(diary.id, "D1");
  assert.equal(diary.text, bot.diary[0]!.text);
  assert.deepEqual(diary.events, [
    ...dayOneNotes.map((line) => `06:00 ${line}`), "06:01 独立收获记录 #1",
  ]);
  for (const id of [undefined, 1, "", "M0", "W-1", "D1.5", "X1", "M99", "W99", "D99"]) {
    const result = expand(id);
    assert.equal(result.ok, false);
    assert.equal(result.time_cost_minutes, 0);
    assert.match(String(result.error), /编号无效|没有找到/);
  }
  const restored = new GameWorld(deserializeWorld(payload(world)), { agent: idle });
  const copy = restored.bots.get(bot.id)!;
  for (const key of ["todayLog", "diary", "weeklyChronicles", "monthlyChronicles", "dayFrozenPrefix"] as const) {
    assert.deepEqual(copy[key], bot[key], key);
  }
  assert.equal(buildMemoryPrefix(copy, restored), prompt());
  const reloaded = calls(restored);
  assert.deepEqual(reloaded.search(dayOneQuery), search(dayOneQuery));
  assert.deepEqual(reloaded.expand("M1"), month);
  assert.deepEqual(reloaded.expand("W1"), week);
  assert.deepEqual(reloaded.expand("D1"), diary);
});

test("记忆工具只读：已有排期、零体力和不同位置都不影响查档", async () => {
  const raw = fresh();
  raw.day = 37;
  raw.time = at(37, DAY_START);
  const world = new GameWorld(raw, { agent: idle });
  const bot = world.bots.get("bot_1")!;
  bot.monthlyChronicles = [{ month: 1, season: "spring", fromDay: 1, toDay: 28, text: "春日月记" }];
  bot.weeklyChronicles = [{ week: 5, season: "summer", fromDay: 29, toDay: 35, text: "初夏周记" }];
  bot.diary = [{ day: 36, season: "summer", text: "初夏日记", events: ["06:00 记下一件小事"] }];
  bot.energy = 0;
  const requests: Array<Parameters<LLMCaller>[0]> = [];
  const runner = makeAgentRunner({ llm: async (req) => {
    requests.push(structuredClone(req));
    if (req.messages.length === 2) {
      return { content: null, toolCalls: [
        { id: "s", name: "search_memory", arguments: { scope: "diary" } },
        { id: "d", name: "expand_memory", arguments: { id: "D36" } },
        { id: "missing", name: "expand_memory", arguments: {} },
        { id: "look", name: "look", arguments: {} },
      ] };
    }
    return { content: null, toolCalls: [{ id: "done", name: "done", arguments: {} }] };
  } });
  const before = structuredClone({ today: bot.todayLog, memory: bot.memory, logs: world.logs });
  for (const [map, minute] of [["lake", DAY_START], ["forest", DAY_END - 10]] as const) {
    bot.position = { map, x: 0, y: 0 };
    world.time = at(37, minute);
    const plan = new ActionPlan(world.time, 10);
    plan.push({ type: "idle", minutes: 7 });
    const actions = structuredClone(plan.actions);
    await runner(bot, world, plan, {});
    const results = requests.at(-1)!.messages.slice(3).map((message) => JSON.parse(message.content!));
    assert.deepEqual(results.map((result) => result.ok), [true, true, false, true]);
    for (const result of results) {
      assert.equal(result.time_cost_minutes, 0);
      assert.equal(result.now.time, world.time);
      assert.equal(result.planned_until, world.time + 7);
      assert.equal(result.remaining_minutes, 3);
    }
    assert.deepEqual(results[1].events, bot.diary[0]!.events);
    assert.equal(results[3].scheduledUntil, formatClock(world.time + 7));
    assert.deepEqual(plan.actions, actions);
    assert.equal(world.time, at(37, minute));
    assert.equal(plan.cursor, world.time + 7);
    assert.equal(bot.energy, 0);
    assert.deepEqual(bot.position, { map, x: 0, y: 0 });
  }
  assert.equal(requests.length, 4);
  const bytes = (req: typeof requests[number]) => Buffer.from(JSON.stringify([req.tools, req.messages[0]]), "utf8");
  assert.match(requests[0]!.messages[0]!.content!, /\[M1\].*\[W5\].*\[D36\]/s);
  for (const req of requests.slice(1)) assert.deepEqual(bytes(req), bytes(requests[0]!));
  assert.deepEqual({ today: bot.todayLog, memory: bot.memory, logs: world.logs }, before);
});

test("异步周/月写入收到全量输入；高层完成前，低层仍在提示词中", async () => {
  const raw = fresh();
  const bot = raw.bots.get("bot_1")!;
  raw.day = 28;
  raw.time = at(28, DAY_START);
  raw.queue = [{ type: "day_end", at: at(28, DAY_END), day: 28 }];
  bot.diary = Array.from({ length: 6 }, (_, i) => ({ day: 22 + i, season: "spring", text: `旧日记 ${i}` }));
  bot.weeklyChronicles = Array.from({ length: 3 }, (_, i) => ({
    week: i + 1, fromDay: i * 7 + 1, toDay: (i + 1) * 7, season: "spring", text: `旧周记 ${i}`,
  }));
  bot.todayLog = ["06:00 本季最后一天的完整经过"];
  const diaryData: DiaryEntry[] = [];
  const weeklyData: WeeklyChronicle[] = [];
  let beforeWeekly = "", beforeMonthly = "";
  const world = new GameWorld(raw, { agent: idle,
    weeklyWriter: async (diaries) => {
      diaryData.push(...diaries);
      beforeWeekly = buildMemoryPrefix(bot, world);
      return "第四周定制摘要";
    },
    monthlyWriter: async (weeks) => {
      weeklyData.push(...weeks);
      beforeMonthly = buildMemoryPrefix(bot, world);
      return "第一季定制摘要";
    },
  });
  await stepTo(world, 28, DAY_END);
  assert.deepEqual(diaryData.map((entry) => entry.day), [22, 23, 24, 25, 26, 27, 28]);
  assert.deepEqual(diaryData.at(-1)!.events, bot.todayLog);
  assert.match(section(beforeWeekly, "【本周日记】", "【今日概览】"), /第 22 天.*第 28 天/s);
  assert.deepEqual(weeklyData.map((entry) => entry.week), [1, 2, 3, 4]);
  assert.equal(weeklyData.at(-1)!.text, "第四周定制摘要");
  assert.match(section(beforeMonthly, "【本月周记】", "【本周日记】"), /第 1 周.*第四周定制摘要/s);
  assert.equal(bot.monthlyChronicles![0]!.text, "第一季定制摘要");
  assert.equal(section(buildMemoryPrefix(bot, world), "【本月周记】", "【本周日记】"), "");
});

test("旧存档缺少新字段仍可读，首次加载补齐无历史快照的当日概览", () => {
  const legacy = payload(new GameWorld(fresh(), { agent: idle }));
  for (const key of ["todayLog", "weeklyChronicles", "monthlyChronicles", "dayFrozenPrefix"]) delete legacy.world.bots[0][key];
  const loaded = deserializeWorld(legacy);
  const bot = loaded.bots.get("bot_1")!;
  assert.deepEqual(bot.todayLog, []);
  assert.deepEqual(bot.weeklyChronicles, []);
  assert.deepEqual(bot.monthlyChronicles, []);
  assert.equal(bot.dayFrozenPrefix, undefined);
  const world = new GameWorld(loaded, { agent: idle });
  assert.equal(bot.dayFrozenPrefix!.day, 1);
  assert.match(buildMemoryPrefix(bot, world), /【今日概览】\n春 · 第 1 天/);
});

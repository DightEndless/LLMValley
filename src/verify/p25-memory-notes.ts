import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLiveContext, buildMemoryPrefix } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool } from "../agent/tools.ts";
import { recordToday } from "../core/memory.ts";
import { activateRelevantLore, consolidateNightlyNotes, formatNoteCatalog, WORLDBOOK_ENTRIES } from "../core/notes.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, DAY_END, GameWorld } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";

const persona = {
  name: "笔记君",
  background: "喜欢记录一切经验的小镇住民",
  traits: ["细心"],
  speechStyle: "简练",
  likes: ["钓鱼"],
  dislikes: ["忘事"],
};

const freshWorld = () =>
  new GameWorld(makeWorld({ botPersona: persona }), {
    agent: async () => ({ nextWakeIn: 120 }),
    weatherRoller: () => ({ type: "sunny", temp: 18 }),
  });

test("write_note / read_note 支持双向 [[链接]]、近似标题提示、0 耗时且接入只读聊天工具集", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time, 120, DAY_START + DAY_END);
  const ctx = { world, bot, plan };

  assert.ok(TOOL_SCHEMAS.some((s) => s.function.name === "read_note"));
  assert.ok(TOOL_SCHEMAS.some((s) => s.function.name === "write_note"));

  const r1 = executeTool(ctx, "write_note", {
    title: "钓鱼笔记",
    keywords: ["月光锦鲤", "深水"],
    summary: "深水鱼要查垂钓志配饵",
    content: "月光锦鲤在夏秋夜晚湖区深水出没，详见 [[书摘与诀窍]]。",
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.time_cost_minutes, 0);

  const r2 = executeTool(ctx, "write_note", {
    title: "书摘与诀窍",
    content: "图书馆四本书含潮流与垂钓秘诀，关联 [[钓鱼笔记]]。",
  });
  assert.equal(r2.ok, true);

  const catalog = executeTool(ctx, "read_note", {});
  assert.equal(catalog.ok, true);
  assert.equal(catalog.mode, "catalog");
  assert.equal(catalog.count, 2);

  const page = executeTool(ctx, "read_note", { title: "[[书摘与诀窍]]" });
  assert.equal(page.ok, true);
  assert.equal(page.mode, "page");
  assert.deepEqual(page.links, ["钓鱼笔记"]);
  assert.deepEqual(page.linkedFrom, ["钓鱼笔记"]);

  const miss = executeTool(ctx, "read_note", { title: "钓鱼" });
  assert.equal(miss.ok, false);
  assert.match(String(miss.hint ?? ""), /钓鱼笔记/);
});

test("世界书与个人笔记关键词自动触发、todayLore 日内只追加去重、聊天防未来剧透与即时触发", () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  executeTool(
    { world, bot, plan: new ActionPlan(world.time, 60, DAY_START + DAY_END) },
    "write_note",
    {
      title: "克莱儿喜好",
      keywords: ["花店", "温室", "克莱儿"],
      content: "克莱儿 61 好感后可进语花玻璃温室。",
    },
  );
  executeTool(
    { world, bot, plan: new ActionPlan(world.time, 60, DAY_START + DAY_END) },
    "write_note",
    {
      title: "山区矿洞备忘",
      keywords: ["山区", "矿洞"],
      content: "下矿前先检查矿镐等级与武器护戒。",
    },
  );
  // 清空因 write_note 立即追加的 todayLore，单独验证个人笔记自动关键词触发
  bot.todayLore = [];
  world.time = 480; // 08:00
  bot.position = { map: "mountain", x: 10, y: 10 };
  const added1 = activateRelevantLore(bot, world);
  assert.ok(added1.some((e) => e.key === "note:山区矿洞备忘"));
  assert.equal(bot.todayLore.filter((e) => e.key === "note:山区矿洞备忘").length, 1);

  // 即使后续离开山区、回到农舍，白天已经载入的 todayLore 依然保持积压，且不重复添加
  world.time = 540; // 09:00
  bot.position = { map: "house", x: 5, y: 5 };
  const beforeLen = bot.todayLore.length;
  const added2 = activateRelevantLore(bot, world);
  assert.equal(added2.length, 0);
  assert.equal(bot.todayLore.length, beforeLen);

  // 未来时刻（14:30 = 870）先写入的今日条目录入，在 09:00 chatOnly 聊天时不泄露；用户聊天触发的即时条目可见
  bot.todayLore.push({ at: 870, key: "future_secret", title: "未来安排", content: "14:30 才能看到的内容" });
  const chatPrompt = buildLiveContext(bot, world, {
    chatOnly: true,
    incomingUserMessages: [
      { id: "c1", seq: 1, botId: bot.id, role: "user", sender: "玩家", source: "web", text: "克莱儿温室怎么进？", at: 540, realAt: 1 },
    ],
  });
  assert.match(chatPrompt, /【今日已激活笔记与世界书】/);
  assert.match(chatPrompt, /克莱儿 61 好感后可进语花玻璃温室/);
  assert.doesNotMatch(chatPrompt, /14:30 才能看到的内容/);
  assert.equal(WORLDBOOK_ENTRIES.length, 0);
});

test("夜间自动沉淀笔记、次日 06:00 清空 todayLore、目录冻结入前缀保持字节一致与存档往返", async () => {
  const world = freshWorld();
  const bot = world.bots.get("bot_1")!;
  bot.knowledge.add("book:bay-fishing-guide");
  bot.knowledge.add("tip:npc_01");
  bot.maxMineFloor = 3;
  recordToday(bot, 720, "送给托比一份野蘑菇，对方说：「谢谢你。」");
  bot.todayLore = [{ at: 400, key: "wb:mine_gear", title: "世界书·矿洞", content: "测试积压" }];

  consolidateNightlyNotes(world, bot);
  assert.ok(bot.notes!.some((n) => n.title === "书摘与诀窍"));
  assert.ok(bot.notes!.some((n) => n.title === "矿洞与世界树记录" && n.summary.includes("3/")));
  assert.ok(bot.notes!.some((n) => n.title === "镇民送礼记录"));

  // 推到第 2 天 06:00（daily_tick）
  world.time = DAY_END;
  world.queue = [
    { at: DAY_END, type: "day_end", day: 1 },
    { at: MINUTES_PER_DAY + DAY_START, type: "daily_tick", day: 2 },
  ];
  await world.step(); // day_end -> writeDiaries
  await world.step(); // daily_tick 第 2 天 06:00
  assert.equal(world.day, 2);
  assert.deepEqual(bot.todayLore, []);
  assert.match(formatNoteCatalog(bot), /【长期笔记目录】/);
  assert.match(buildMemoryPrefix(bot, world), /【长期笔记目录】[\s\S]*\[\[矿洞与世界树记录\]\]/);

  // 同日不同唤醒之间 system 消息（含长期笔记目录）字节完全一致
  const systemFrames: string[] = [];
  const cachedWorld = new GameWorld(serializeWorld(world).world ? deserializeWorld(serializeWorld(world)) : makeWorld({ botPersona: persona }), {
    agent: makeAgentRunner({
      llm: async (req) => {
        systemFrames.push(req.messages[0]!.content ?? "");
        return { content: null, toolCalls: [{ id: "d1", name: "done", arguments: {} }] };
      },
    }),
  });
  const cBot = cachedWorld.bots.get("bot_1")!;
  cachedWorld.time = MINUTES_PER_DAY + 360;
  await cachedWorld.thinkFor(cBot.id);
  cachedWorld.time = MINUTES_PER_DAY + 600;
  activateRelevantLore(cBot, cachedWorld, ["下矿洞"]);
  await cachedWorld.thinkFor(cBot.id);
  assert.equal(systemFrames.length, 2);
  assert.equal(systemFrames[0], systemFrames[1]);
  assert.match(systemFrames[0]!, /【长期笔记目录】/);

  // 存档往返 + 旧档缺省 notes/todayLore 兼容
  const rawSave = serializeWorld(cachedWorld);
  const round = deserializeWorld(rawSave);
  assert.deepEqual(round.bots.get("bot_1")!.notes, cBot.notes);
  assert.deepEqual(round.bots.get("bot_1")!.todayLore, cBot.todayLore);

  const legacySave = serializeWorld(cachedWorld);
  delete legacySave.world.bots[0]!.notes;
  delete legacySave.world.bots[0]!.todayLore;
  const legacyRestored = deserializeWorld(legacySave);
  assert.deepEqual(legacyRestored.bots.get("bot_1")!.notes, []);
  assert.deepEqual(legacyRestored.bots.get("bot_1")!.todayLore, []);
});

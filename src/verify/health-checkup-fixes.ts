import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildLiveContext, buildMemoryPrefix } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { TOOL_SCHEMAS } from "../agent/tool-schemas.ts";
import { executeTool, toolLook } from "../agent/tools.ts";
import { generateNpcReply } from "../ai/npc-dialogue.ts";
import { talkToNpc } from "../core/npcs.ts";
import { kindness } from "../core/npc-kindness.ts";
import { createResidentDiaryWriters } from "../ai/diary-writer.ts";
import { INTERIORS } from "../data/interiors.ts";
import { appendUserChat, unreadUserMessages } from "../core/comm.ts";
import { draftDiary } from "../core/diary.ts";
import { deliverLoot } from "../core/loot-delivery.ts";
import { availableMail, claimMailboxAttachments, recordOverflowFriendship } from "../core/mailbox.ts";
import { activateRelevantLore, consolidateNightlyNotes, formatNoteCatalog, upsertNote } from "../core/notes.ts";
import { captureResources, commitResourcePlan, recordResources } from "../core/resource-timeline.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { validateSaveImport } from "../core/save-import.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { summarizeUsageFromLogs } from "../server/usage-stats.ts";

test("counter quotes require matching confirmation and settle only once", async () => {
  for (const [id, map, item, count] of [
    ["npc_02", "in_shop_general", "海盐可颂", 1],
    ["npc_13", "in_shop_tavern", "海湾热茶", 2],
  ] as const) {
    const world = makeTestWorld();
    const bot = world.bots.get("bot_1")!;
    const npc = world.npcs.get(id)!;
    npc.position = bot.position = { map, x: 7, y: 7 };
    npc.friendship[bot.id] = count === 2 ? 90 : 0;
    bot.wallet = 100;
    const ctx = { world, bot, plan: new ActionPlan(world.time) };
    const reply = await executeTool(ctx, "talk", { to: [id], text: item + "多少钱？" }, undefined,
      async () => ({ content: null, toolCalls: [{ id: "1", name: "quote", arguments: { item, count } }] }));
    const offer = reply.报价 as { visit: Record<string, unknown>; 总价G: number };
    assert.ok(offer, JSON.stringify(reply));
    assert.equal(bot.wallet, 100);
    if (count === 1) assert.equal(offer.总价G, 28);
    else assert.ok(offer.总价G < 60);
    assert.equal(executeTool(ctx, "visit", { ...offer.visit, count: 9 }).ok, false);
    const receipt = executeTool(ctx, "visit", offer.visit);
    assert.ok(receipt.ok, JSON.stringify(receipt));
    assert.equal(executeTool(ctx, "visit", offer.visit).ok, false);
    assert.equal(bot.wallet, 100 - offer.总价G);
    assert.equal(executeTool(ctx, "eat", { item }).ok, true);
  }
});

test("flower and ranch quotes match direct purchases without NPC dialogue", async () => {
  for (const [id, map, item] of [
    ["npc_04", "in_shop_flower", "鲜花束"],
    ["npc_08", "in_house_west_2", "牧草饲料"],
  ] as const) {
    const world = makeTestWorld();
    const bot = world.bots.get("bot_1")!;
    const npc = world.npcs.get(id)!;
    npc.position = bot.position = { map, x: 7, y: 8 };
    npc.friendship[bot.id] = 95;
    bot.wallet = 500;
    const ctx = { world, bot, plan: new ActionPlan(world.time) };
    const ask = (name: string) => executeTool(ctx, "talk", { to: [id], text: name + "多少钱？" }, undefined,
      async () => ({ content: null, toolCalls: [{ id: "1", name: "quote", arguments: { item: name, count: 2 } }] }));
    if (id === "npc_08") assert.match(String((await ask("小母鸡")).line), /鸡舍/);
    const reply = await ask(item);
    const offer = reply.报价 as { visit: { place: string }; 总价G: number };
    assert.ok(offer, JSON.stringify(reply));
    assert.equal(bot.wallet, 500);
    assert.equal(executeTool(ctx, "visit", offer.visit).ok, true);
    assert.equal(bot.wallet, 500 - offer.总价G);
    assert.equal(executeTool(ctx, "visit", { place: offer.visit.place, action: "buy", item, count: 2 }).ok, true);
    assert.equal(bot.wallet, 500 - 2 * offer.总价G);
  }
});

test("service conversations route to working counters without charging", async () => {
  for (const [id, map, clue] of [
    ["npc_05", "in_shop_blacksmith", "工具升级"],
    ["npc_17", "in_shop_carpenter", "工程费用"],
    ["npc_18", "in_shop_clinic", "代配"],
    ["npc_06", "in_watermill", "自动化"],
  ] as const) {
    const world = makeTestWorld();
    const bot = world.bots.get("bot_1")!;
    const npc = world.npcs.get(id)!;
    npc.position = bot.position = { map, x: 7, y: 7 };
    const wallet = bot.wallet;
    const ctx = { world, bot, plan: new ActionPlan(world.time) };
    let prompt = "";
    const reply = await executeTool(ctx, "talk", { to: [id], text: "能给我介绍一下吗？" }, undefined,
      async ({ messages }) => {
        prompt = JSON.stringify(messages);
        return { content: "来柜台看看吧。", toolCalls: [] };
      });
    assert.ok(prompt.includes(clue), id);
    const desk = reply.柜台 as { visit: Record<string, unknown> };
    const browse = executeTool(ctx, "visit", desk.visit);
    assert.ok(browse.ok, id + JSON.stringify(browse));
    assert.equal(bot.wallet, wallet);
  }
});

function makeTestWorld(botCount = 1): GameWorld {
  const mkPersona = (n: number) => ({
    name: `居民${n}`,
    background: "测试",
    traits: ["细心"],
    speechStyle: "简短",
    likes: ["草莓"],
    dislikes: ["下雨"],
  });
  const world = new GameWorld(makeWorld({ botPersona: mkPersona(1) }), {
    maxDay: 99,
    agent: async () => ({ nextWakeIn: 60 }),
  });
  for (let i = 2; i <= botCount; i++) {
    world.bots.set(`bot_${i}`, makeBot({ id: `bot_${i}`, persona: mkPersona(i) }));
  }
  return world;
}

test("十八人固定对白均可送礼，两件纪念品不可出货也不会重复赠送", async () => {
  for (let i = 1; i <= 18; i++) {
    const w = makeTestWorld();
    const b = w.bots.get("bot_1")!;
    const n = w.npcs.get("npc_" + String(i).padStart(2,"0"))!;
    b.wallet = 500;
    b.bag = [];
    n.friendship[b.id] = 90;
    for (let day = 1; day <= 20 && !b.bag.length; day++) {
      w.day = day;
      await talkToNpc(w,n,b,day * 1440 + 480,"早");
    }
    assert.equal(b.bag.length,1,n.name);
    const item = b.bag[0]!;
    if (i === 3 || i === 10) {
      const r = executeTool({world:w,bot:b,plan:new ActionPlan(w.time)},"ship",{item:item.name});
      assert.match(String(r.error),/纪念品/);
      w.day += 8;
      assert.equal(kindness(w,n,b),undefined);
    }
  }
});

test("招待当场吃下，读档后全镇共享每人七天救济冷却", async () => {
  const w = makeTestWorld();
  const b = w.bots.get("bot_1")!;
  const n = w.npcs.get("npc_02")!;
  b.wallet = 20; b.hunger = 10; b.energy = 50; b.bag = [];
  assert.equal(kindness(w,n,b), undefined);
  b.wallet = 0;
  const r = await talkToNpc(w,n,b,w.time,"早");
  assert.match(r.line!, /托比/);
  assert.deepEqual([b.hunger,b.energy],[48,60]);
  assert.equal(b.bag.length,0);
  const saved = deserializeWorld(serializeWorld(w));
  assert.equal(saved.npcs.get(n.id)?.memoryCounters[b.id]?.kindness?.aidDay,w.day);
  assert.match(saved.npcs.get(n.id)!.memoryCounters[b.id]!.dialogueLog![0]!.delivery!,/面包/);
  b.hp = 10;
  w.day += 6;
  const doctor = w.npcs.get("npc_18")!;
  assert.equal(kindness(w,doctor,b),undefined);
  w.day++;
  await talkToNpc(w,doctor,b,w.time,"帮忙看看");
  assert.equal(b.hp,50);
});

test("两人同时触发分享只交付一次，工具不能自选物品或数量", async () => {
  const w = makeTestWorld(2);
  const n = w.npcs.get("npc_02")!;
  await Promise.all([...w.bots.values()].map(b => {
    n.friendship[b.id] = 25;
    b.bag = [];
    return talkToNpc(w,n,b,w.time,"早",(turnNumber,gift) => generateNpcReply({
      world:w,npc:n,bot:b,botText:"早",turnNumber,maxTurns:3,gift,
      llm:async () => ({content:null,toolCalls:[{name:"share",arguments:{count:99},id:"s"}]}),
    }));
  }));
  assert.deepEqual([...w.bots.values()].flatMap(b=>b.bag.map(i=>[i.id,i.count])),[["salt_croissant",1]]);
});

test("金斯利只在农场断种时补种，背包满不占冷却", async () => {
  const w = makeTestWorld();
  const b = w.bots.get("bot_1")!;
  const n = w.npcs.get("npc_01")!;
  w.farm.plots = [];
  b.wallet = 0;
  b.bag = Array.from({length:16},(_,i)=>({id:String(i),name:"工具",kind:"tool",count:1}));
  assert.equal(kindness(w,n,b),undefined);
  b.bag = [];
  await talkToNpc(w,n,b,w.time,"种点什么好？");
  assert.equal(b.bag.at(0)?.count,2);
  w.day += 7;
  assert.equal(kindness(w,n,b),undefined);
});

test("nap refuses a shop and routes to a town bench before resting", () => {
  const world = makeTestWorld();
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time);
  const ctx = { world, bot, plan };
  bot.energy = 70;
  bot.position = {map:"in_shop_general", x:3, y:4};
  assert.equal(executeTool(ctx,"nap",{}).ok,false);
  assert.equal(plan.actions.length,0);
  bot.position = {map:"town", x:28, y:22};
  assert.ok(executeTool(ctx,"nap",{}).ok);
  assert.deepEqual(plan.actions.map(a=>a.target),["bench","nap"]);
  assert.equal(bot.energy,85);
});

test("daytime nap advances the plan without retiring or moving the world clock", () => {
  const world = makeTestWorld();
  const bot = world.bots.get("bot_1")!;
  bot.energy = 91;
  const start = world.time;
  const plan = new ActionPlan(start);
  const ctx = { world, bot, plan };
  assert.equal(executeTool(ctx, "nap", {}).ok, true);
  assert.equal(bot.energy, 100);
  assert.ok(!bot.asleep);
  assert.equal(world.time, start);
  assert.equal(toolLook(ctx).time, start + 45);
  assert.equal(toolLook(ctx).now.time, start + 45);
  assert.equal(executeTool(ctx, "nap", {}).ok, false);
  assert.equal(plan.actions.length, 1);
  const till = executeTool(ctx, "till", { area: "new", count: 9 });
  assert.ok(till.ok,JSON.stringify(till));
  assert.ok(plan.actions.length>1);
});

test("projected look sees the shopkeeper arrive before the actual clock advances", () => {
  const world = makeTestWorld();
  const bot = world.bots.get("bot_1")!;
  const npc = world.npcs.get("npc_01")!;
  npc.position = INTERIORS.in_shop_general.outsideDoor;
  bot.position = { map: "in_shop_general", x: 2, y: 3 };
  const slot = npc.schedule.default.find(s => s.zone === "counter")!;
  world.schedule({ type: "npc_schedule", at: world.time + 1, npc: npc.id, slot });
  const plan = new ActionPlan(world.time);
  const nearby = () => JSON.stringify(toolLook({ world, bot, plan }).social);
  assert.doesNotMatch(nearby(), /金斯利/);
  plan.push({ type: "idle", minutes: 45 });
  assert.match(nearby(), /金斯利/);
  assert.equal(npc.position.map, "town");
});

test("diary input keeps field names and real setbacks, not invalid arguments", async () => {
  const bot = makeTestWorld().bots.get("bot_1")!;
  let facts = "";
  const writer = createResidentDiaryWriters({ caller: () => async ({messages}) => {
    facts = String(messages.at(-1)?.content);
    return {content: "今天种了土豆。", toolCalls: []};
  } });
  await writer.diaryWriter({day:1,season:"spring",text:"",events:[
    "尝试 till，没成（count 必须是 1–8 的整数）", "4号田「春菜畦」种了土豆", "尝试 eat，没成（背包里没有可颂）",
  ]}, bot);
  assert.match(facts, /春菜畦种了土豆/);
  assert.match(facts, /没有可颂/);
  assert.doesNotMatch(facts, /count|till|4号田|eat/);
});

test("tool schemas cover mine routes, field limits and dream journals", () => {
  const byName = new Map(
    TOOL_SCHEMAS.map((s) => [
      s.function.name,
      s.function.parameters as unknown as { properties: Record<string, Record<string, unknown>> },
    ]),
  );

  assert.deepEqual(byName.get("mine")?.properties.zone?.enum,["shallow"]);
  assert.equal(byName.get("mine")?.properties.floor,undefined);
  assert.equal(byName.get("till")?.properties.count?.maximum, 200);
  assert.equal(byName.get("water")?.properties.count?.maximum, 200);

  const visitProps = byName.get("visit")?.properties;
  const actions = (visitProps?.action?.enum ?? []) as string[];
  for (const required of ["slaughter", "stock", "feed", "clean", "start", "plant", "fertilize", "appraise", "choose"]) {
    assert.ok(actions.includes(required), `visit.action missing ${required}`);
  }
  assert.equal(visitProps?.floor,undefined);
  assert.equal(visitProps?.solo_ok,undefined);
  assert.equal(visitProps?.memo?.maxLength,200);
  assert.match(String(visitProps?.text?.description),/journal/);
  assert.ok(visitProps?.x && visitProps?.y, "visit missing x/y properties");
});

test("wardrobe blocks write/cost actions in chatOnly and asleep modes while allowing read-only actions", async () => {
  const world = makeTestWorld(1);
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time, 0, world.time);

  for (const action of ["wear", "save", "approve", "revise", "cancel"]) {
    const res = await executeTool({ world, bot, plan, chatOnly: true }, "wardrobe", { action, preset: "whale_f" });
    assert.equal(res.ok, false, `chatOnly should block wardrobe(${action})`);
    assert.match(String(res.error ?? ""), /只读/);
  }

  const listRes = await executeTool({ world, bot, plan, chatOnly: true }, "wardrobe", { action: "list" });
  assert.equal(listRes.ok, true, "chatOnly should still allow wardrobe(list)");

  bot.asleep = true;
  const asleepRes = await executeTool({ world, bot, plan, chatOnly: false }, "wardrobe", { action: "wear", preset: "whale_f" });
  assert.equal(asleepRes.ok, false, "asleep should block wardrobe(wear)");
});

test("chatOnly context, look, and lore activation project to world.time without future planning spoilers", () => {
  const world = makeTestWorld(1);
  const bot = world.bots.get("bot_1")!;
  const plan = new ActionPlan(world.time, 120, world.time);
  const cap = captureResources(world, bot, plan);

  // Simulate future planned trip to town and seed purchase at +25 min while world.time is still 06:00
  const startPos = { ...bot.position };
  bot.position = { map: "town", x: 10, y: 10 };
  bot.wallet -= 80;
  bot.bag.push({ id: "parsnip_seed", name: "防风草种子", kind: "seed", count: 4 });
  (bot.todayLog ??= []).push("06:25 在麦金百货买了防风草种子×4");
  const goAction = plan.push({
    type: "go",
    minutes: 20,
    target: "town",
    desc: "去城镇",
    path: [startPos, { map: "town", x: 10, y: 10 }],
  });
  bot.currentAction = goAction;
  world.queue.push({ at: goAction.until, type: "action_done", bot: bot.id, action: goAction });
  plan.push({ type: "shop", minutes: 5, target: "shop_general", desc: "买种子" });
  recordResources(world, bot, plan, cap);
  commitResourcePlan(plan);

  const live = buildLiveContext(bot, world, { chatOnly: true });
  assert.match(live, /【你在】农场/);
  assert.match(live, /【钱】500 G/);
  assert.doesNotMatch(live, /防风草种子/);
  assert.doesNotMatch(live, /06:25/);

  const looked = toolLook({ world, bot, plan: new ActionPlan(world.time, 0, world.time), chatOnly: true });
  assert.equal(looked.ok, true);
  assert.equal(looked.map, "farm");
  assert.equal(looked.now.wallet, 500);
  assert.deepEqual(looked.bag, []);

  upsertNote(bot, world.day, { title: "防风草笔记", keywords: ["防风草"], summary: "种防风草", content: "防风草 4 天熟" });
  const activated = activateRelevantLore(bot, world, [], { chatOnly: true, position: { map: "farm", x: 25, y: 12 }, bag: [] });
  assert.equal(activated.length, 0, "future todayLog should not trigger lore in chatOnly");
});

test("all town voices use curated samples after loading a save", async () => {
  const world = new GameWorld(deserializeWorld(serializeWorld(makeTestWorld(1))), {
    agent: async () => ({ nextWakeIn: 60 }),
  });
  const bot = world.bots.get("bot_1")!;
  const voices = new Set<string>();
  for (const npc of world.npcs.values()) {
    for (const [score, tier] of [[20, "stranger"], [21, "known"], [41, "familiar"], [61, "friend"], [81, "close"]] as const) {
      npc.friendship[bot.id] = score;
      await generateNpcReply({
        world, bot, npc, botText: "早安", at: world.time, turnNumber: 1, maxTurns: 3,
        llm: async ({ messages }) => {
          const system = messages.find(m => m.role === "system")!.content ?? "";
          const samples = system.split("【角色原声例句库】")[1].split("【你的本职业务")[0];
          assert.equal(samples.match(/^- /gm)?.length, 3);
          assert.doesNotMatch(samples, /系统提示|爷俩|顶饱|暖暖胃|\*\*/);
          assert.ok(system.includes(npc.personaCard.speechStyle));
          assert.equal(samples.split("\n")[1], "- " + npc.dialogue.greeting[tier][0]);
          voices.add(samples);
          return { content: "你好。", toolCalls: [] };
        },
      });
    }
  }
  assert.equal(voices.size, 90);
});

test("NPC AI dialogue strips private todayLog from system prompt and resolves birthday modulo 28", async () => {
  const world = makeTestWorld(1);
  const bot = world.bots.get("bot_1")!;
  // Day 34 = summer day 6 = Maggie (npc_02) birthday
  world.day = 34;
  world.season = "summer";
  bot.relationships.set("npc_02", 65);
  (bot.todayLog ??= []).push("08:00 回复用户：「这是绝密私聊内容_SECRET_TOKEN」");

  let capturedSystem = "";
  let capturedUser = "";
  const npc = world.npcs.get("npc_02")!;
  npc.friendship[bot.id] = 65;
  await generateNpcReply({
    world,
    bot,
    npc,
    botText: "早安麦琪",
    at: world.time,
    turnNumber: 1,
    maxTurns: 3,
    llm: async ({ messages }) => {
      capturedSystem = messages.find((m) => m.role === "system")?.content ?? "";
      capturedUser = messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");
      return { content: "早安呀！", toolCalls: [] };
    },
  });

  assert.doesNotMatch(capturedSystem, /SECRET_TOKEN/, "todayLog must not leak into NPC system prompt");
  assert.ok(capturedSystem.startsWith("你只进行自然口头交谈"));
  assert.match(capturedSystem, /角色原声例句库[\s\S]*【你的本职业务与小镇常识[\s\S]*当前好感允许透露的秘密/);
  assert.match(capturedUser, /今天是你的生日/, "NPC birthday must still match after day 28 (modulo 28)");
});

test("summarizeUsageFromLogs counts npc_llm_call, chronicle_usage, and designer_call entries", () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-town-usage-check-"));
  try {
    const logPath = join(dir, "session-test.jsonl");
    const rows = [
      { type: "llm_call", botId: "bot_1", botName: "居民1", response: { usage: { promptTokens: 1000, cachedPromptTokens: 800, completionTokens: 100 } } },
      { type: "npc_llm_call", response: { usage: { promptTokens: 500, completionTokens: 60 } } },
      { type: "chronicle_usage", botId: "bot_1", botName: "居民1", usage: { promptTokens: 400, completionTokens: 80 } },
      { type: "designer_call", usage: { promptTokens: 300, completionTokens: 120 } },
    ];
    writeFileSync(logPath, rows.map((r) => JSON.stringify(r)).join("\n"), "utf8");

    const summary = summarizeUsageFromLogs(dir);
    assert.equal(summary.total.calls, 4);
    assert.equal(summary.total.promptTokens, 2200);
    assert.equal(summary.total.completionTokens, 360);
    assert.ok(summary.byResident.some((r) => r.botId === "npc" && r.calls === 1));
    assert.ok(summary.byResident.some((r) => r.botId === "designer" && r.calls === 1));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("unread user messages are restored on LLM failure and re-scheduled after save/load", async () => {
  const world = makeTestWorld(1);
  const bot = world.bots.get("bot_1")!;
  appendUserChat(world, bot.id, { text: "在吗？帮我看下邮箱" });
  assert.equal(unreadUserMessages(world, bot.id).length, 1);

  const runner = makeAgentRunner({
    llm: async () => {
      throw new Error("simulated outage");
    },
  });
  const res = await runner(bot, world, new ActionPlan(world.time, 0, world.time), { chatOnly: true });
  assert.equal(res.recovery, true);
  assert.equal(unreadUserMessages(world, bot.id).length, 1, "failed LLM turn must not swallow user message");

  // Save with stale tailoring prefix + unread user message and reload
  bot.dayFrozenPrefix = { day: world.day, text: "【今日镇务】\n克莱儿捎话：想添件新衣或给朋友送礼？" };
  world.queue = world.queue.filter((ev) => ev.type !== "user_chat_wake");
  const restored = deserializeWorld(serializeWorld(world));
  const restoredBot = restored.bots.get("bot_1")!;
  assert.equal(Object.hasOwn(restoredBot, "tailoring"), false, "absent tailoring should not serialize as explicit undefined key");
  assert.equal(restoredBot.dayFrozenPrefix, undefined, "stale tailoring authorization hint should be cleared on load");
  assert.ok(restored.queue.some((ev) => ev.type === "user_chat_wake" && ev.bot === "bot_1"), "load should re-schedule unread user_chat_wake");
});

test("personal loot and overflow gift mails are recipient-isolated in multi-bot worlds", () => {
  const world = makeTestWorld(2);
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = world.bots.get("bot_2")!;

  const baseBot1 = availableMail(world, bot1.id).length;
  const baseBot2 = availableMail(world, bot2.id).length;
  for (let i = 0; i < 16; i++) {
    bot1.bag.push({ id: `stone_${i}`, name: `石头${i}`, kind: "material", count: 1 });
  }
  deliverLoot(world, bot1, [{ id: "ruby", name: "红宝石", kind: "material", count: 1 }], "矿洞战利品");
  recordOverflowFriendship(world, world.npcs.get("npc_01")!, bot1, 25, "bread");

  world.day += 1;
  assert.equal(availableMail(world, bot1.id).length, baseBot1 + 2);
  assert.equal(availableMail(world, bot2.id).length, baseBot2, "bot2 must not see bot1 personal mails");

  const stolen = claimMailboxAttachments(world, bot2);
  assert.equal(stolen.claimedCount, 0, "bot2 must not claim bot1 personal mail attachments");
});

test("memory prefix bounds monthly chronicles, diary isolates same-named bots, and save-import rejects empty threads", () => {
  const world = makeTestWorld(2);
  const bot1 = world.bots.get("bot_1")!;
  const bot2 = world.bots.get("bot_2")!;
  bot1.name = "同名居民";
  bot2.name = "同名居民";
  bot1.persona.name = "同名居民";
  bot2.persona.name = "同名居民";

  bot1.monthlyChronicles = Array.from({ length: 15 }, (_, i) => ({
    month: i + 1,
    fromDay: i * 28 + 1,
    toDay: (i + 1) * 28,
    season: "spring" as const,
    text: `第 ${i + 1} 月记录`,
  }));
  const prefix = buildMemoryPrefix(bot1, world);
  assert.match(prefix, /更早的 3 个月已归档/);
  assert.doesNotMatch(prefix, /\[M1\]/);
  assert.match(prefix, /\[M15\]/);

  for (let i = 0; i < 20; i++) {
    upsertNote(bot1, world.day, { title: `长期笔记${i}`, keywords: [`kw${i}`], summary: "这是一条较长的摘要用来测试目录截断提示".repeat(2), content: "正文" });
  }
  assert.match(formatNoteCatalog(bot1), /篇笔记已省略/);

  for (const npc of world.npcs.values()) bot1.knowledge.add(`tip:${npc.id}`);
  consolidateNightlyNotes(world, bot1);
  const consolidated = bot1.notes!.find((n) => n.title === "书摘与诀窍")!;
  assert.ok(consolidated.content.length > 800, "nightly book/tip note should no longer clip at 800 chars");

  world.pushEvent({ type: "fishing_result", category: "daily", baseScore: 15, text: "钓到了金枪鱼", bot: bot1.name, botId: bot1.id });
  world.pushEvent({ type: "fishing_result", category: "daily", baseScore: 15, text: "钓到了草鱼", bot: bot2.name, botId: bot2.id });
  const d1 = draftDiary(world, bot1);
  const d2 = draftDiary(world, bot2);
  assert.match(d1.text, /金枪鱼/);
  assert.doesNotMatch(d1.text, /草鱼/);
  assert.match(d2.text, /草鱼/);
  assert.doesNotMatch(d2.text, /金枪鱼/);

  const payload = serializeWorld(world) as unknown as Record<string, unknown>;
  const w = payload.world as Record<string, unknown>;
  w.townLife = { ...(w.townLife as Record<string, unknown>), threads: [{ id: "t1", participants: ["bot_1", "bot_2"], turns: [] }] };
  const invalid = validateSaveImport(payload);
  assert.equal(invalid.ok, false);
});

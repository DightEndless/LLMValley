import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { FINN_NPC_ID, FINN_UNLOCK_FRIENDSHIP, OLD_WHITE_NPC_ID, ensureAquaculture } from "../core/aquaculture.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { sharedActivitiesFor } from "../core/shared-activities.ts";
import { TOWN_PROJECTS, ensureTownProjects, isProjectCompleted } from "../core/town-projects.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START, type Bot } from "../types.ts";

const persona = {
  name: "居民甲",
  background: "热衷一起建设山谷的农夫",
  traits: ["踏实"],
  speechStyle: "简短",
  likes: ["合作"],
  dislikes: ["拖延"],
};

async function advanceUntil(world: GameWorld, time: number): Promise<void> {
  world.schedule({ type: "weather_change", at: time, weather: { ...world.weather } });
  let guard = 0;
  while (world.queue[0] && world.queue[0].at <= time) {
    assert.ok(++guard < 2000, "事件循环步数超限");
    await world.step();
    for (const bot of world.bots.values()) {
      const wait = world.residentSocial.wait(bot.id);
      if (wait) await wait;
    }
  }
}

async function advanceDay(world: GameWorld): Promise<void> {
  const day = world.day;
  while (world.day === day) {
    assert.ok(await world.step());
    for (const bot of world.bots.values()) {
      const wait = world.residentSocial.wait(bot.id);
      if (wait) await wait;
    }
  }
  assert.equal(world.day, day + 1);
  assert.equal(world.time % 1440, DAY_START);
}

test("阶段一-1：06:00 发出 06:10–06:30 邀请，常规唤醒在 08:00，乙可及时回应且甲可及时排期，不打断睡眠与忙碌", async () => {
  const base = makeWorld({ botPersona: { ...persona, name: "甲" } });
  base.queue = [];
  base.npcs.clear();
  const botB = makeBot({ id: "bot_2", persona: { ...persona, name: "乙" } });
  base.bots.set(botB.id, botB);
  for (const b of base.bots.values()) b.position = { map: "farm", x: 22, y: 12 };

  let socialCallsB = 0;
  let socialCallsA = 0;
  const runner = makeAgentRunner({
    llm: async (_req, ctx) => {
      if (ctx.channel === "resident_social" && ctx.socialActivities?.length) {
        const notice = ctx.socialActivities[0]!;
        if (ctx.bot.id === "bot_2" && notice.kind === "invite") {
          socialCallsB++;
          return {
            content: "收到邀请，同意参加",
            toolCalls: [
              { id: "c1", name: "shared_activity", arguments: { action: "accept", id: notice.activityId, revision: notice.revision } },
              { id: "c2", name: "done", arguments: {} },
            ],
          };
        }
        if (ctx.bot.id === "bot_1" && notice.kind === "ready_to_schedule") {
          socialCallsA++;
          return {
            content: "全员已同意，立刻排期",
            toolCalls: [
              { id: "c3", name: "shared_activity", arguments: { action: "schedule", id: notice.activityId, revision: notice.revision } },
              { id: "c4", name: "done", arguments: {} },
            ],
          };
        }
      }
      return { content: null, toolCalls: [{ id: "d", name: "done", arguments: {} }] };
    },
  });

  const world = new GameWorld(base, { agent: runner, lookaheadMinutes: 0 });
  const a = world.bots.get("bot_1")!;
  const b = world.bots.get("bot_2")!;
  // 两人常规唤醒都在 08:00 (480)
  world.schedule({ type: "wakeup", at: 480, bot: a.id });
  world.schedule({ type: "wakeup", at: 480, bot: b.id });

  const proposeRes = executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "propose",
    kind: "gathering",
    title: "晨间小聚",
    participants: [a.id, b.id],
    position: a.position,
    starts_at: 370,
    ends_at: 390,
  });
  assert.equal(proposeRes.ok, true, JSON.stringify(proposeRes));
  const act = world.townLife.sharedActivities!.at(-1)!;
  assert.equal(act.status, "proposed");

  // 推进到 06:10 (370)：乙应在 06:01 及时接受，甲应在 06:02 及时排期，06:10 顺利开始
  await advanceUntil(world, 370);
  assert.equal(socialCallsB, 1);
  assert.equal(socialCallsA, 1);
  assert.equal(act.status, "active");

  // 睡眠中的居民不会被强行唤醒应答
  const b2 = world.bots.get("bot_2")!;
  b2.asleep = true;
  const callsBeforeSleep = socialCallsB;
  const sleepRes = executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "propose",
    kind: "gathering",
    title: "午后小聚",
    participants: [a.id, b2.id],
    position: a.position,
    starts_at: 400,
    ends_at: 430,
  });
  if (sleepRes.ok) {
    assert.equal(world.queue.some((ev) => ev.type === "resident_social" && ev.bot === b2.id), false);
    await advanceUntil(world, 375);
    assert.equal(socialCallsB, callsBeforeSleep);
    // 取消该条睡眠测试活动以免干扰下方忙碌测试
    const sleepAct = world.townLife.sharedActivities!.at(-1)!;
    executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
      action: "cancel", id: sleepAct.id, revision: sleepAct.revision,
    });
  }
  b2.asleep = false;

  // 忙碌（mine 属于 defer 模式）时顺延至动作结束，不打断原计划
  const minePlan = new ActionPlan(world.time, 60);
  const mineAct = minePlan.push({ type: "mine", minutes: 10, energyCost: 2, desc: "专注挖矿" });
  b2.currentAction = mineAct;
  world.schedule({ type: "action_done", at: mineAct.until, bot: b2.id, action: mineAct });
  const busyRes = executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "propose",
    kind: "gathering",
    title: "采矿后小聚",
    participants: [a.id, b2.id],
    position: a.position,
    starts_at: 410,
    ends_at: 440,
  });
  assert.equal(busyRes.ok, true);
  const busyActivity = world.townLife.sharedActivities!.at(-1)!;
  // 采矿中途（until - 1）不提前触发
  await advanceUntil(world, mineAct.until - 1);
  assert.equal(busyActivity.status, "proposed");
  assert.equal(mineAct.interrupted, undefined);
  // 采矿结束后乙获得回应机会
  await advanceUntil(world, mineAct.until + 2);
  assert.equal(busyActivity.responses[b2.id]?.status, "accepted");
  assert.equal(busyActivity.status, "scheduled");
});

test("阶段一-2：区分婉拒、无人确认、已同意未排期与真正失约；婉拒到期不覆写 missed 且存读档保持一致", async () => {
  const base = makeWorld({ botPersona: { ...persona, name: "甲" } });
  base.queue = [];
  base.npcs.clear();
  base.bots.set("bot_2", makeBot({ id: "bot_2", persona: { ...persona, name: "乙" } }));
  for (const b of base.bots.values()) b.position = { map: "farm", x: 22, y: 12 };

  const world = new GameWorld(base, { agent: async () => ({ nextWakeIn: 720 }), lookaheadMinutes: 0 });
  const a = world.bots.get("bot_1")!;
  const b = world.bots.get("bot_2")!;

  // 1) 婉拒到期后仍保持 declined，不生成 missed 和「尚未全部完成」记忆
  executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "propose", kind: "gathering", title: "茶话会", participants: [a.id, b.id],
    position: a.position, starts_at: 370, ends_at: 390,
  });
  const declinedAct = world.townLife.sharedActivities!.at(-1)!;
  executeTool({ world, bot: b, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "decline", id: declinedAct.id, revision: 1, reason: "今天想看书",
  });
  assert.equal(declinedAct.status, "declined");

  // 2) 无人确认的 proposed 到期变为 expired (unconfirmed)，不是 missed
  executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "propose", kind: "gathering", title: "无人回复的聚会", participants: [a.id, b.id],
    position: a.position, starts_at: 370, ends_at: 390,
  });
  const unconfirmedAct = world.townLife.sharedActivities!.at(-1)!;

  // 3) 全员同意但发起人未排期的 accepted 到期变为 expired (unscheduled)，不是 missed
  executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "propose", kind: "gathering", title: "同意但忘了排期", participants: [a.id, b.id],
    position: a.position, starts_at: 370, ends_at: 390,
  });
  const unscheduledAct = world.townLife.sharedActivities!.at(-1)!;
  executeTool({ world, bot: b, plan: new ActionPlan(world.time) }, "shared_activity", {
    action: "accept", id: unscheduledAct.id, revision: 1,
  });
  assert.equal(unscheduledAct.status, "accepted");

  // 存读档后再推进过截止时间 395
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), {
    agent: async () => ({ nextWakeIn: 720 }),
    lookaheadMinutes: 0,
  });
  await advanceUntil(reloaded, 395);

  const dAfter = reloaded.townLife.sharedActivities!.find((x) => x.id === declinedAct.id)!;
  const uAfter = reloaded.townLife.sharedActivities!.find((x) => x.id === unconfirmedAct.id)!;
  const sAfter = reloaded.townLife.sharedActivities!.find((x) => x.id === unscheduledAct.id)!;
  assert.equal(dAfter.status, "declined");
  assert.deepEqual(dAfter.history.map((h) => h.status), ["proposed", "declined"]);
  assert.equal(uAfter.status, "expired");
  assert.equal(uAfter.closeReason, "unconfirmed");
  assert.equal(sAfter.status, "expired");
  assert.equal(sAfter.closeReason, "unscheduled");

  // 以上三类都不应产生「尚未全部完成」失约记忆
  for (const bot of reloaded.bots.values()) {
    assert.equal(bot.memory.some((m) => m.text.includes("尚未全部完成")), false);
    const rel = Object.values(bot.residentRelationships ?? {});
    assert.equal(rel.some((r) => r.experiences.some((e) => e.observation.includes("尚未全部完成"))), false);
  }

  // 4) 只有真正排期成立的约定到期未履约才记为 missed，并区分到场者与缺席者
  const ra = reloaded.bots.get("bot_1")!;
  const rb = reloaded.bots.get("bot_2")!;
  executeTool({ world: reloaded, bot: ra, plan: new ActionPlan(reloaded.time) }, "shared_activity", {
    action: "propose", kind: "gathering", title: "正式约定的晚茶", participants: [ra.id, rb.id],
    position: ra.position, starts_at: 400, ends_at: 410,
  });
  const realAct = reloaded.townLife.sharedActivities!.at(-1)!;
  executeTool({ world: reloaded, bot: rb, plan: new ActionPlan(reloaded.time) }, "shared_activity", {
    action: "accept", id: realAct.id, revision: 1,
  });
  executeTool({ world: reloaded, bot: ra, plan: new ActionPlan(reloaded.time) }, "shared_activity", {
    action: "schedule", id: realAct.id, revision: 1,
  });
  rb.position = { map: "town", x: 12, y: 12 }; // 乙缺席，甲在场
  await advanceUntil(reloaded, 412);
  assert.equal(realAct.status, "missed");
  assert.ok(ra.residentRelationships?.[rb.id]?.experiences.some((e) => e.observation.includes("我已到场") && e.observation.includes("未能到场")));
  assert.ok(rb.residentRelationships?.[ra.id]?.experiences.some((e) => e.observation.includes("已到场") && e.observation.includes("我未能到场")));
  assert.equal(sharedActivitiesFor(reloaded, ra.id).find((x) => x.id === declinedAct.id)?.status, "declined");
});

test("阶段一-3：芬恩养殖场遍历全员资格、落成奖励与署名跟随实际赞助人，旧档缺赞助人走中性记录", async () => {
  for (const sponsorFirst of [false, true]) {
    const base = makeWorld({ botPersona: { ...persona, name: sponsorFirst ? "乙" : "甲" } });
    const second = makeBot({ id: "bot_2", persona: { ...persona, name: sponsorFirst ? "甲" : "乙" } });
    base.bots.set(second.id, second);
    const world = new GameWorld(base, {
      agent: async () => ({ nextWakeIn: 120 }),
      weatherRoller: () => ({ type: "sunny", temp: 20 }),
    });

    const sponsor: Bot = sponsorFirst ? world.bots.get("bot_1")! : world.bots.get("bot_2")!;
    const bystander: Bot = sponsorFirst ? world.bots.get("bot_2")! : world.bots.get("bot_1")!;

    const tp = ensureTownProjects(world);
    tp.projects.rebuild_lighthouse.completedDay = 1;
    tp.projects.rebuild_pier.completedDay = 1;
    world.npcs.get(FINN_NPC_ID)!.friendship[sponsor.id] = FINN_UNLOCK_FRIENDSHIP;
    world.npcs.get("npc_06")!.friendship[sponsor.id] = 35;
    // 旁观者完全不满足条件
    world.npcs.get(FINN_NPC_ID)!.friendship[bystander.id] = 0;
    world.npcs.get("npc_06")!.friendship[bystander.id] = 0;

    // 次晨应正确发出老怀特邀请信（仅一次）
    await advanceDay(world);
    const inviteMails = world.mailbox.filter((m) => m.fromId === OLD_WHITE_NPC_ID && m.subject.includes("水产养殖"));
    assert.equal(inviteMails.length, 1);

    // 由实际合格的 sponsor 出资开工
    sponsor.wallet = 2000;
    sponsor.bag.push(
      itemStack(catalogItem("wood")!, 40),
      itemStack(catalogItem("iron_bar")!, 3),
      itemStack(catalogItem("pressurized_copper_bar")!, 2),
      itemStack(catalogItem("gear_assembly")!, 1),
      itemStack(catalogItem("quartz")!, 2),
    );
    const finnBeforeSponsor = world.npcs.get(FINN_NPC_ID)!.friendship[sponsor.id] ?? 0;
    const whiteBeforeSponsor = world.npcs.get(OLD_WHITE_NPC_ID)!.friendship[sponsor.id] ?? 0;
    const finnBeforeBystander = world.npcs.get(FINN_NPC_ID)!.friendship[bystander.id] ?? 0;
    const whiteBeforeBystander = world.npcs.get(OLD_WHITE_NPC_ID)!.friendship[bystander.id] ?? 0;

    const startRes = executeTool({ world, bot: sponsor, plan: new ActionPlan(world.time, 240) }, "visit", {
      place: "海滩养殖网箱", action: "start",
    });
    assert.equal(startRes.ok, true, JSON.stringify(startRes));
    assert.equal(ensureAquaculture(world).sponsorBotId, sponsor.id);

    // 施工中存读档再跨两天落成
    const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), {
      agent: async () => ({ nextWakeIn: 120 }),
      weatherRoller: () => ({ type: "sunny", temp: 20 }),
    });
    await advanceDay(reloaded);
    assert.equal(ensureAquaculture(reloaded).tier, 0);
    await advanceDay(reloaded);
    assert.equal(ensureAquaculture(reloaded).tier, 1);

    // 奖励、记忆与事件署名必须给实际出资的 sponsor，bystander 增量为 0
    assert.equal((reloaded.npcs.get(FINN_NPC_ID)!.friendship[sponsor.id] ?? 0) - finnBeforeSponsor, 10);
    assert.equal((reloaded.npcs.get(OLD_WHITE_NPC_ID)!.friendship[sponsor.id] ?? 0) - whiteBeforeSponsor, 8);
    assert.equal((reloaded.npcs.get(FINN_NPC_ID)!.friendship[bystander.id] ?? 0) - finnBeforeBystander, 0);
    assert.equal((reloaded.npcs.get(OLD_WHITE_NPC_ID)!.friendship[bystander.id] ?? 0) - whiteBeforeBystander, 0);
    assert.ok(reloaded.bots.get(sponsor.id)!.memory.some((m) => m.text.includes("芬恩水产养殖场")));
    assert.equal(reloaded.bots.get(bystander.id)!.memory.some((m) => m.text.includes("赞助的芬恩水产养殖场")), false);
    const builtEvent = reloaded.events.find((e) => e.type === "aquaculture_built")!;
    assert.equal(builtEvent.bot, sponsor.name);
    assert.equal(builtEvent.botId, sponsor.id);

    // 重复跨日不再重复发奖
    await advanceDay(reloaded);
    assert.equal((reloaded.npcs.get(FINN_NPC_ID)!.friendship[sponsor.id] ?? 0) - finnBeforeSponsor, 10);
  }

  // 旧档缺 sponsorBotId 时落成使用中性记录，不误奖给第一位居民
  const legacyBase = makeWorld({ botPersona: { ...persona, name: "甲" } });
  const legacyWorld = new GameWorld(legacyBase, {
    agent: async () => ({ nextWakeIn: 120 }),
    weatherRoller: () => ({ type: "sunny", temp: 20 }),
  });
  const aqua = ensureAquaculture(legacyWorld);
  aqua.buildingUntilDay = 2;
  delete aqua.sponsorBotId;
  await advanceDay(legacyWorld);
  assert.equal(ensureAquaculture(legacyWorld).tier, 1);
  assert.equal(legacyWorld.npcs.get(FINN_NPC_ID)!.friendship.bot_1 ?? 0, 0);
  const neutralEv = legacyWorld.events.find((e) => e.type === "aquaculture_built")!;
  assert.equal(neutralEv.bot, undefined);
});

test("阶段一-4：公共工程交付在行动完成时刻结算，06:48 不可提前解锁，并发补最后一份与中途打断均安全退款", async () => {
  const prepLighthouseMissingTwoCopper = () => {
    const base = makeWorld({ botPersona: { ...persona, name: "甲" } });
    base.queue = [];
    base.npcs.clear();
    const botB = makeBot({ id: "bot_2", persona: { ...persona, name: "乙" } });
    base.bots.set(botB.id, botB);
    const tp = ensureTownProjects(base);
    const def = TOWN_PROJECTS.find((p) => p.id === "rebuild_lighthouse")!;
    for (const r of def.requirements) {
      tp.projects.rebuild_lighthouse.contributed[r.id] = r.id === "copper_bar" ? r.need - 2 : r.need;
    }
    return base;
  };

  // 共享箱与乙的背包各出一块铜锭。
  const base = prepLighthouseMissingTwoCopper();
  const b0 = base.bots.get("bot_2")!;
  base.farm.chest = [itemStack(catalogItem("copper_bar")!, 1)];
  b0.bag.push(itemStack(catalogItem("copper_bar")!, 1));
  b0.wallet = 12000;

  let bFinishTime = 0;
  const world = new GameWorld(base, {
    agent: async (bot, w, plan) => {
      if (bot.bag.some((i) => i.id === "copper_bar")) {
        const res = executeTool({ world: w, bot, plan }, "visit", {
          place: "老灯塔", action: "contribute",
        });
        assert.equal(res.ok, true, JSON.stringify(res));
        if (bot.id === "bot_2") bFinishTime = plan.end;
      }
      return { nextWakeIn: 300 };
    },
    lookaheadMinutes: 0,
  });

  await world.thinkFor("bot_1");
  await world.thinkFor("bot_2");
  assert.ok(bFinishTime > world.time);

  // 尚未推进世界时钟：工程必须未完工、前端导出未完工、海笼未解锁、奖励未入账
  assert.equal(isProjectCompleted(world, "rebuild_lighthouse"), false);
  assert.equal(ensureTownProjects(world).seaTrapLevel, 0);
  const renderEarly = toRenderWorld(world) as unknown as {
    townProjects: { projects: Array<{ id: string; completed: boolean }> };
  };
  assert.equal(renderEarly.townProjects.projects.find((p) => p.id === "rebuild_lighthouse")?.completed, false);

  // 推进到交付前 1 分钟（bFinishTime - 1）：另一居民仍不能使用海洋鱼笼
  await advanceUntil(world, bFinishTime - 1);
  assert.equal(isProjectCompleted(world, "rebuild_lighthouse"), false);
  assert.equal(executeTool({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 60) }, "visit", {
    place: "海洋鱼笼", action: "browse",
  }).ok, false);

  // 交付前存读档再推进到 bFinishTime：恰好结算一次，正式完工且奖励入账
  const reloaded = new GameWorld(deserializeWorld(serializeWorld(world)), {
    agent: async () => ({ nextWakeIn: 300 }),
    lookaheadMinutes: 0,
  });
  await advanceUntil(reloaded, bFinishTime);
  assert.equal(isProjectCompleted(reloaded, "rebuild_lighthouse"), true);
  assert.equal(ensureTownProjects(reloaded).seaTrapLevel, 1);
  assert.equal(reloaded.bots.get("bot_2")!.wallet, 12000 - 10000);
  assert.equal(reloaded.farm.publicTreasury, 5000);
  assert.equal(reloaded.events.filter((e) => e.type === "town_project_done").length, 1);

  // 场景 B：两人同时补最后 1 块铜锭 -> 先到者完工拿奖，后到者全额退还材料与金币，不重复发奖
  const raceBase = prepLighthouseMissingTwoCopper();
  ensureTownProjects(raceBase).projects.rebuild_lighthouse.contributed.copper_bar = 9; // 仅差 1 块
  raceBase.bots.get("bot_1")!.bag.push(itemStack(catalogItem("copper_bar")!, 1));
  raceBase.bots.get("bot_1")!.wallet = 10000;
  raceBase.bots.get("bot_2")!.bag.push(itemStack(catalogItem("copper_bar")!, 1));
  raceBase.bots.get("bot_2")!.wallet = 10000;
  // 让甲从镇内出发更早到达，乙从农场出发稍后到达
  raceBase.bots.get("bot_1")!.position = { map: "town", x: 18, y: 15 };

  const raceWorld = new GameWorld(raceBase, {
    agent: async (bot, w, plan) => {
      if (bot.bag.some((i) => i.id === "copper_bar")) {
        const res = executeTool({ world: w, bot, plan }, "visit", {
          place: "老灯塔", action: "contribute",
        });
        assert.equal(res.ok, true, JSON.stringify(res));
      }
      return { nextWakeIn: 300 };
    },
    lookaheadMinutes: 0,
  });
  await raceWorld.thinkFor("bot_1");
  await raceWorld.thinkFor("bot_2");
  await advanceUntil(raceWorld, 460);
  assert.equal(isProjectCompleted(raceWorld, "rebuild_lighthouse"), true);
  assert.equal(raceWorld.events.filter((e) => e.type === "town_project_done").length, 1);
  assert.equal(raceWorld.bots.get("bot_1")!.wallet, 0); // 付 10000，多人世界 5000 酬金入公账
  assert.equal(raceWorld.farm.publicTreasury, 5000);
  assert.equal(raceWorld.bots.get("bot_2")!.wallet, 10000); // 退还 10000
  assert.equal(raceWorld.bots.get("bot_2")!.bag.find((i) => i.id === "copper_bar")?.count, 1); // 退还 1 块铜锭

  // 场景 C：交付动作中途被打断 -> 退还预留材料和工程款，工程保持未完工
  const cancelBase = prepLighthouseMissingTwoCopper();
  ensureTownProjects(cancelBase).projects.rebuild_lighthouse.contributed.copper_bar = 9;
  cancelBase.bots.get("bot_1")!.bag.push(itemStack(catalogItem("copper_bar")!, 1));
  cancelBase.bots.get("bot_1")!.wallet = 10000;
  const cancelWorld = new GameWorld(cancelBase, {
    agent: async (bot, w, plan) => {
      const res = executeTool({ world: w, bot, plan }, "visit", {
        place: "老灯塔", action: "contribute",
      });
      assert.equal(res.ok, true);
      return { nextWakeIn: 300 };
    },
    lookaheadMinutes: 0,
  });
  await cancelWorld.thinkFor("bot_1");
  const contribEv = cancelWorld.queue.find(
    (e) => e.type === "action_done" && e.action.interaction?.kind === "town-project-contribute",
  )!;
  assert.equal(contribEv.type, "action_done");
  contribEv.action.interrupted = true;
  await advanceUntil(cancelWorld, contribEv.at + 1);
  assert.equal(isProjectCompleted(cancelWorld, "rebuild_lighthouse"), false);
  assert.equal(cancelWorld.bots.get("bot_1")!.wallet, 10000);
  assert.equal(cancelWorld.bots.get("bot_1")!.bag.find((i) => i.id === "copper_bar")?.count, 1);
});

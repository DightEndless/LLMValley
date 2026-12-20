import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { makeFarmerLLM } from "../ai/fake-llm.ts";
import {
  calendarSnapshot, festivalForDay, festivalNpcSlotOverride, isFestivalActive,
  SEASONAL_FESTIVALS, upcomingFestival,
} from "../core/calendar.ts";
import { captureDayPrefix } from "../core/day-prefix.ts";
import { npcScheduleEvents } from "../core/npcs.ts";
import { deserializeWorld, serializeWorld, type SavePayload } from "../core/save.ts";
import { dayOfSeason, seasonForDay, weekdayForDay } from "../core/time.ts";
import { ActionPlan, DAY_END, GameWorld, type WorldOptions } from "../core/world.ts";
import { cropById } from "../data/game-data.ts";
import { makeWorld } from "../data/init-world.ts";
import { makeNpcs } from "../data/npcs.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { DAY_START, MINUTES_PER_DAY, type Season, type TownProfile } from "../types.ts";

const persona = { name: "季节旅人", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 120 });
const sunny = () => ({ type: "sunny" as const, temp: 20 });
const cases = [
  { initial: "spring", next: "summer", last: "winter", festival: "spring_tea", crop: "parsnip" },
  { initial: "summer", next: "autumn", last: "spring", festival: "summer_bonfire", crop: "tomato" },
  { initial: "autumn", next: "winter", last: "summer", festival: "autumn_harvest", crop: "pumpkin" },
  { initial: "winter", next: "spring", last: "autumn", festival: "winter_hearth", crop: "winter_turnip" },
] as const;

function profile(initialSeason: Season): TownProfile {
  return { name: "四季山谷", initialSeason, economy: "standard", initialCoins: 500,
    initialFields: "wild", driverMode: "fake", npcAiDialogue: false, defaultSpeed: 2 };
}

function rawWorld(initialSeason: Season, day = 1, minute = DAY_START) {
  const raw = makeWorld({ botPersona: persona });
  raw.townProfile = profile(initialSeason);
  raw.day = day;
  raw.time = (day - 1) * MINUTES_PER_DAY + minute;
  raw.season = seasonForDay(day, initialSeason);
  raw.npcs = makeNpcs(raw.time, raw.weather.type, day, raw.season, initialSeason);
  raw.queue = [];
  return raw;
}

function sim(initialSeason: Season, day = 1, minute = DAY_START, opts: Partial<WorldOptions> = {}) {
  return new GameWorld(rawWorld(initialSeason, day, minute), { agent: idle, weatherRoller: sunny, ...opts });
}

function jsonSave(world: Parameters<typeof serializeWorld>[0]): SavePayload {
  return JSON.parse(JSON.stringify(serializeWorld(world, 123456)));
}

async function nextDawn(world: GameWorld) {
  const day = world.day;
  world.schedule({ type: "day_end", day, at: (day - 1) * MINUTES_PER_DAY + DAY_END });
  assert.ok(await world.step());
  assert.equal(world.day, day);
  assert.equal(world.queue[0]?.type, "daily_tick");
  assert.ok(await world.step());
  assert.equal(world.day, day + 1);
  assert.equal(world.time, day * MINUTES_PER_DAY + DAY_START);
}

for (const c of cases) {
  test(`WP08 ${c.initial}: day1/28/29 与年循环不改变日数`, () => {
    const expected = [[1, c.initial], [28, c.initial], [29, c.next], [112, c.last],
      [113, c.initial], [140, c.initial], [141, c.next], [225, c.initial]] as const;
    for (const [day, season] of expected) {
      assert.equal(seasonForDay(day, c.initial), season);
      const cal = calendarSnapshot(day, (day - 1) * MINUTES_PER_DAY + DAY_START, c.initial);
      assert.equal(cal.season, season);
      assert.equal(cal.day, day);
      assert.equal(cal.dayOfSeason, dayOfSeason(day));
      assert.equal(cal.weekday, weekdayForDay(day));
    }
    const raw = rawWorld(c.initial);
    const world = new GameWorld(raw, { agent: idle });
    assert.equal(world.day, 1);
    assert.equal(world.season, c.initial);
    assert.deepEqual(world.townProfile, profile(c.initial));
    assert.notEqual(world.townProfile, raw.townProfile);
    raw.townProfile!.name = "外部副本";
    assert.equal(world.townProfile?.name, "四季山谷");
  });

  test(`WP08 ${c.initial}: 节日、NPC、工具与公开日历一致`, () => {
    const fest = SEASONAL_FESTIVALS.find((f) => f.id === c.festival)!;
    assert.equal(festivalForDay(14, c.initial)?.id, c.festival);
    assert.equal(festivalForDay(126, c.initial)?.id, c.festival);
    assert.equal(festivalForDay(42, c.initial)?.season, c.next);
    assert.equal(festivalForDay(13, c.initial), undefined);
    assert.equal(upcomingFestival(11, 3, c.initial)?.festival.id, c.festival);
    assert.equal(upcomingFestival(14, 28, c.initial)?.festival.season, c.next);
    assert.equal(isFestivalActive(14, fest.from - 1, c.initial), undefined);
    assert.equal(isFestivalActive(14, fest.from, c.initial)?.id, c.festival);
    assert.equal(isFestivalActive(14, fest.to, c.initial), undefined);
    assert.equal(festivalNpcSlotOverride("npc_01", 14, c.initial)?.activity, fest.npcActivity);

    const world = sim(c.initial, 14, fest.from + 30);
    const bot = world.bots.get("bot_1")!;
    bot.position = { ...fest.position };
    const dawn = { ...world, time: 13 * MINUTES_PER_DAY + DAY_START };
    assert.ok(npcScheduleEvents(dawn).some((ev) => ev.slot.activity === fest.npcActivity && ev.slot.map === fest.position.map));
    assert.equal(world.npcs.get("npc_01")?.activity, fest.npcActivity);
    captureDayPrefix(bot, world);
    assert.ok(bot.dayFrozenPrefix?.text.includes(fest.name));
    const plan = new ActionPlan(world.time, 180, 13 * MINUTES_PER_DAY + DAY_END);
    const look = executeTool({ world, bot, plan }, "look", {});
    assert.equal((look.calendar as ReturnType<typeof calendarSnapshot>).festival?.id, c.festival);
    assert.equal(toRenderWorld(world).calendar.festival?.id, c.festival);
    assert.equal(toRenderWorld(world).calendar.festival?.activeNow, true);
    bot.position = { ...fest.position, x: fest.position.x - 1 };
    const go = executeTool({ world, bot, plan }, "go", { place: "节日" });
    assert.ok(go.ok, JSON.stringify(go));
    assert.deepEqual(bot.position, fest.position);
    const visit = executeTool({ world, bot, plan }, "visit", { place: "节日", action: "gather" });
    assert.ok(visit.ok, JSON.stringify(visit));
    assert.ok(bot.bag.some((item) => item.id === fest.attendRewards.giftItemId));
    const restored = new GameWorld(deserializeWorld(jsonSave(world)), { agent: idle });
    assert.equal(restored.season, c.initial);
    const duplicate = executeTool({ world: restored, bot: restored.bots.get(bot.id)!,
      plan: new ActionPlan(restored.time, 180, 13 * MINUTES_PER_DAY + DAY_END) },
    "visit", { place: "节日", action: "gather" });
    assert.equal(duplicate.ok, false);
  });

  test(`WP08 ${c.initial}: JSON 存档字段、NPC 重建与私人关系边界`, () => {
    const fest = SEASONAL_FESTIVALS.find((f) => f.id === c.festival)!;
    const world = sim(c.initial, 14, fest.from + 30);
    world.bots.get("bot_1")!.residentRelationships = { peer: {
      label: "friend", allowRomance: false, initialImpression: "WP08_PRIVATE",
      impression: "WP08_PRIVATE", evidenceIds: [], experiences: [],
    } };
    const publicState = toRenderWorld(world);
    assert.deepEqual(publicState.townProfile, profile(c.initial));
    assert.notEqual(publicState.townProfile, world.townProfile);
    assert.ok(!JSON.stringify(publicState).includes("WP08_PRIVATE"));
    const payload = jsonSave(world);
    assert.deepEqual(payload.world.townProfile, profile(c.initial));
    // season 是冗余快照，读档必须依据 day + initialSeason 重算。
    payload.world.season = c.next;
    payload.world.npcs = [];
    const restored = deserializeWorld(payload);
    assert.equal(restored.season, c.initial);
    assert.deepEqual(restored.townProfile, profile(c.initial));
    assert.notEqual(restored.townProfile, payload.world.townProfile);
    assert.equal(restored.npcs.get("npc_01")?.activity, fest.npcActivity);
    assert.equal(restored.bots.get("bot_1")?.residentRelationships?.peer?.impression, "WP08_PRIVATE");
    // 有运行状态的旧日程也须按所选初季节迁移，而不是春日茶会。
    const outdated = jsonSave(world);
    delete outdated.world.npcScheduleRevision;
    const migrated = deserializeWorld(outdated);
    assert.equal(migrated.npcs.get("npc_01")?.activity, fest.npcActivity);
  });

  test(`WP08 ${c.initial}: 真实 day_end → daily_tick 跨季、天气与露天枯萎`, async () => {
    const observed: Season[] = [];
    const world = sim(c.initial, 28, DAY_END - 1, {
      weatherRoller: (season) => { observed.push(season); return sunny(); },
    });
    const crop = { id: c.crop, plantedAt: world.time, stage: 1, daysWatered: 0 };
    world.farm.plots = [
      { id: "outdoor", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: true, crop: { ...crop } },
      { id: "greenhouse", area: "north_field", map: "farm_greenhouse", x: 5, y: 5,
        tilled: true, wateredToday: true, crop: { ...crop } },
    ];
    await nextDawn(world);
    assert.equal(world.season, c.next);
    assert.deepEqual(observed, [c.next]);
    assert.equal(world.farm.plots[0]?.crop, undefined);
    assert.equal(world.farm.plots[1]?.crop?.id, c.crop);
    assert.ok(world.events.some((ev) => ev.type === "season_change"));
    assert.ok(world.events.some((ev) => ev.type === "crop_withered"));
    assert.equal(toRenderWorld(world).calendar.season, c.next);
    assert.equal(deserializeWorld(jsonSave(world)).season, c.next);
    assert.equal(world.bots.get("bot_1")?.monthlyChronicles?.at(-1)?.season, c.initial);

    const year = sim(c.initial, 112, DAY_END - 1);
    await nextDawn(year);
    assert.equal(year.season, c.initial);
    assert.equal(deserializeWorld(jsonSave(year)).season, c.initial);
  });

  test(`WP08 ${c.initial}: daily_tick 节日前夕来信与次日节庆日程`, async () => {
    const fest = SEASONAL_FESTIVALS.find((f) => f.id === c.festival)!;
    const world = sim(c.initial, 12, DAY_END - 1);
    await nextDawn(world);
    assert.ok(world.events.some((ev) => ev.type === "festival_preview" && ev.text.includes(fest.name)));
    assert.ok(world.mailbox.some((mail) => mail.day === 13));
    assert.ok(world.bots.get("bot_1")?.dayFrozenPrefix?.text.includes(fest.name));
    const payload = jsonSave(world);
    payload.world.queue = [];
    const restored = new GameWorld(deserializeWorld(payload), { agent: idle, weatherRoller: sunny });
    // 单独推进下一个日界事件，不运行居民 agent。
    restored.queue = [];
    await nextDawn(restored);
    assert.ok(restored.events.some((ev) => ev.type === "festival_today" && ev.text.includes(fest.name)));
    assert.ok(restored.queue.some((ev) => ev.type === "npc_schedule" && ev.slot.activity === fest.npcActivity));
  });
}

test("WP08 旧档缺 profile 仍按春季起步且不补造公开字段", async () => {
  const legacy = makeWorld({ botPersona: persona });
  assert.equal(seasonForDay(1), "spring");
  assert.equal(seasonForDay(29), "summer");
  assert.equal(seasonForDay(113), "spring");
  assert.equal(festivalForDay(14)?.id, "spring_tea");
  assert.equal(upcomingFestival(13)?.festival.id, "spring_tea");
  assert.ok(!("townProfile" in serializeWorld(legacy).world));
  legacy.day = 28;
  legacy.time = 27 * MINUTES_PER_DAY + DAY_END - 1;
  legacy.season = "winter";
  legacy.queue = [];
  const restored = deserializeWorld(jsonSave(legacy));
  assert.equal(restored.townProfile, undefined);
  assert.equal(restored.season, "spring");
  const world = new GameWorld(restored, { agent: idle, weatherRoller: sunny });
  assert.ok(!("townProfile" in toRenderWorld(world)));
  world.queue = [];
  await nextDawn(world);
  assert.equal(world.season, "summer");
  assert.equal(toRenderWorld(world).calendar.season, "summer");
});

test("WP08 假 LLM 的跨季播种判断依据初始季节", async () => {
  const examples = [
    { initial: "spring", crop: "coffee_bean", plant: true },
    { initial: "summer", crop: "corn", plant: true },
    { initial: "autumn", crop: "wheat", plant: false },
    { initial: "winter", crop: "winter_turnip", plant: false },
  ] as const;
  for (const sample of examples) {
    const world = sim(sample.initial, 27);
    const bot = world.bots.get("bot_1")!;
    const crop = cropById(sample.crop)!;
    bot.position = { map: "farm", x: 20, y: 12 };
    bot.wallet = 0;
    bot.hunger = 100;
    bot.bag = [{ id: crop.id, name: crop.seedName, kind: "seed", count: 1 }];
    world.farm.plots = [{ id: "nf_0", area: "north_field", x: 20, y: 12, tilled: true, wateredToday: false }];
    const response = await makeFarmerLLM()({ messages: [], tools: [] }, { world, bot, plan: new ActionPlan(world.time) });
    assert.equal(response.toolCalls[0]?.name, sample.plant ? "plant" : "done", sample.initial);
  }
});

test("WP08 提前思考快照保留 townProfile，不回退春季节庆", async () => {
  let prepared: TownProfile | undefined;
  const observe = async (_bot: unknown, snapshot: GameWorld) => {
    prepared = snapshot.townProfile;
    assert.equal(calendarSnapshot(snapshot.day, snapshot.time, prepared?.initialSeason).festival?.id, "summer_bonfire");
    return { nextWakeIn: 120 };
  };
  const agent = Object.assign(observe, { prepare: observe });
  const world = sim("summer", 14, DAY_START, { agent, lookaheadMinutes: 120 });
  world.schedule({ type: "wakeup", bot: "bot_1", at: world.time + 180 });
  assert.ok(await world.step());
  assert.deepEqual(prepared, profile("summer"));
});

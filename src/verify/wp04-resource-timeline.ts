import assert from "node:assert/strict";
import test from "node:test";
import type { Action, Bot, Item, Plot, ResourceChange } from "../types.ts";
import type { ActionPlan, GameWorld } from "../core/world.ts";
import {
  captureImmediateResources, captureResources, commitResourcePlan, projectResources,
  pruneResourceTimeline, recordResources,
} from "../core/resource-timeline.ts";

function item(count: number, extra: Partial<Item> = {}): Item {
  return { id: "turnip", name: "Turnip", kind: "crop", count, ...extra };
}

function plot(id = "p1", extra: Partial<Plot> = {}): Plot {
  return { id, area: "free", map: "farm", x: Number(id.slice(1)) || 1, y: 1, tilled: true, wateredToday: false, ...extra };
}

function fixture() {
  const bot = { id: "a", wallet: 100, energy: 100, hunger: 100, hp: 40, bag: [] as Item[], bagCapacity: 1 } as Bot;
  const other = { ...bot, id: "b", bag: [] as Item[] } as Bot;
  const state = {
    time: 0, bots: new Map([[bot.id, bot], [other.id, other]]),
    farm: { plots: [plot()], chest: [] as Item[], storage: [] as Item[] },
    resourceTimeline: [] as ResourceChange[], plan: null as ActionPlan | null, queue: [] as unknown[],
  };
  Object.defineProperty(state, "isPlanActive", { value: (p: ActionPlan) => state.plan === p });
  return { world: state as unknown as GameWorld, state, bot, other };
}

function plan(cursor = 0): ActionPlan {
  return { actions: [] as Action[], resourceChanges: [] as ResourceChange[], cursor } as ActionPlan;
}

function action(type: Action["type"], startedAt: number, until: number,
  extra: Partial<Action> = {}): Action {
  return { type, startedAt, until, energyCost: 0, ...extra };
}

function tiles(plots: Plot[]) {
  return plots.map(({ id, x, y, map }) => ({ id, x, y, map: map ?? "farm" }));
}

function reserve(world: GameWorld, bot: Bot, p: ActionPlan, actions: Action[], mutate: () => void): void {
  const capture = captureResources(world, bot, p);
  p.actions.push(...actions);
  p.cursor = actions.at(-1)?.until ?? p.cursor;
  mutate();
  recordResources(world, bot, p, capture);
}

function count(items: Item[], matches: (item: Item) => boolean = () => true): number {
  return items.filter(matches).reduce((sum, item) => sum + item.count, 0);
}

function view(world: GameWorld, time: number, id = "a") {
  world.time = time;
  return projectResources(world).bots.get(id)!;
}

test("await baseline hides unregistered bot/farm writes, then uncommitted records stay hidden", async () => {
  const { world, state, bot } = fixture();
  bot.bag = [item(4)];
  const first = plan();
  reserve(world, bot, first, [action("shop", 0, 100)], () => { bot.wallet -= 20; });
  const p = plan(100);
  state.plan = p;
  const capture = captureResources(world, bot, p);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const running = (async () => {
    bot.wallet -= 10;
    bot.energy -= 20;
    bot.bag = [item(1)];
    state.farm.plots[0]!.wateredToday = true;
    state.farm.chest = [item(2)];
    state.farm.storage = [item(1, { ownerId: bot.id })];
    await gate;
    p.actions.push(action("shop", 100, 120));
    p.cursor = 120;
    recordResources(world, bot, p, capture);
  })();
  await Promise.resolve();
  world.time = 150;
  const waiting = projectResources(world);
  assert.equal(waiting.bots.get(bot.id)!.wallet, 80);
  assert.equal(waiting.bots.get(bot.id)!.energy, 100);
  assert.equal(count(waiting.bots.get(bot.id)!.bag), 4);
  assert.equal(waiting.plots[0]!.wateredToday, false);
  assert.deepEqual(waiting.chest, []);
  assert.deepEqual(waiting.storage, []);
  release();
  await running;
  assert.equal(projectResources(world).bots.get(bot.id)!.wallet, 80);
  assert.equal(projectResources(world).plots[0]!.wateredToday, false);
  assert.ok(p.resourceChanges.every((change) => !change.committed));
  assert.ok(p.resourceChanges.every((change) => world.resourceTimeline.includes(change)));
  assert.ok(p.resourceChanges.every((change) => p.actions[0]!.resourceChanges!.includes(change)));
  commitResourcePlan(p);
  const committed = projectResources(world);
  assert.equal(committed.bots.get(bot.id)!.wallet, 70);
  assert.equal(committed.bots.get(bot.id)!.energy, 80);
  assert.equal(count(committed.chest), 2);
  assert.equal(count(committed.storage), 1);
  assert.equal(committed.plots[0]!.wateredToday, true);
});

test("two bots' out-of-order plot effects survive queue removal and prefix pruning", () => {
  const { world, state, bot, other } = fixture();
  state.farm.plots[0]!.crop = { id: "turnip", plantedAt: 0, stage: 0, daysWatered: 0 };
  reserve(world, bot, plan(), [action("water", 100, 120, { args: { workTiles: tiles(state.farm.plots) } })], () => {
    state.farm.plots[0]!.wateredToday = true;
    state.farm.plots[0]!.crop!.stage = 1;
  });
  reserve(world, other, plan(), [action("plant", 20, 30, { args: { workTiles: tiles(state.farm.plots) } })], () => {
    state.farm.plots[0]!.crop!.stage = 2;
    state.farm.plots[0]!.fertilizer = { kind: "fert_speed_basic", expiresDay: 28 };
  });
  world.time = 30;
  state.queue = [];
  pruneResourceTimeline(world);
  assert.equal(world.resourceTimeline.length, 2);
  let projected = projectResources(world).plots[0]!;
  assert.equal(projected.crop!.stage, 2);
  assert.equal(projected.wateredToday, false);
  assert.equal(projected.fertilizer!.kind, "fert_speed_basic");
  world.time = 120;
  projected = projectResources(world).plots[0]!;
  assert.equal(projected.crop!.stage, 2);
  assert.equal(projected.wateredToday, true);
  pruneResourceTimeline(world);
  assert.equal(world.resourceTimeline.length, 0);
  assert.deepEqual(projectResources(world).plots, state.farm.plots);
});

test("clearcrop deletion survives JSON and does not overwrite another resident's fields", () => {
  const { world, state, bot, other } = fixture();
  const crop = { id: "turnip", plantedAt: 0, stage: 4, daysWatered: 4 };
  state.farm.plots[0]!.crop = crop;
  reserve(world, bot, plan(), [action("craft", 90, 100)], () => {
    state.farm.plots[0]!.crop = undefined;
  });
  reserve(world, other, plan(), [action("water", 10, 20)], () => {
    state.farm.plots[0]!.wateredToday = true;
  });
  state.resourceTimeline = JSON.parse(JSON.stringify(state.resourceTimeline));
  state.farm.plots = JSON.parse(JSON.stringify(state.farm.plots));
  state.farm.plots[0]!.x = 50;
  world.time = 25;
  let projected = projectResources(world).plots[0]!;
  assert.deepEqual(projected.crop, crop);
  assert.equal(projected.wateredToday, true);
  assert.equal(projected.x, 50);
  world.time = 100;
  projected = projectResources(world).plots[0]!;
  assert.equal(Object.hasOwn(projected, "crop"), false);
  assert.equal(projected.wateredToday, true);
  assert.equal(projected.x, 50);
});

test("plot insertion and deletion use explicit null versions", () => {
  const { world, state, bot } = fixture();
  reserve(world, bot, plan(), [action("till", 10, 20)], () => {
    state.farm.plots = [plot("p2")];
  });
  const changes = world.resourceTimeline.flatMap((change) => change.plots ?? []);
  assert.equal(changes.find((change) => change.id === "p1")!.after, null);
  assert.equal(changes.find((change) => change.id === "p2")!.before, null);
  assert.deepEqual(projectResources(world).plots.map((p) => p.id), ["p1"]);
  world.time = 20;
  assert.deepEqual(projectResources(world).plots.map((p) => p.id), ["p2"]);
});

test("immediate scalar set overrides future healing and preserves immediate plot/loot settlement", () => {
  const { world, state, bot } = fixture();
  reserve(world, bot, plan(), [action("eat", 100, 200)], () => {
    bot.hp = 90;
    bot.bag = [item(1)];
    state.farm.plots[0]!.crop = { id: "turnip", plantedAt: 100, stage: 1, daysWatered: 0 };
  });
  assert.equal(view(world, 150).hp, 65);
  world.time = 50;
  const settle = captureImmediateResources(world, bot);
  bot.hp = 15;
  bot.bag.push(item(1, { id: "loot", name: "Loot", quality: 3 }));
  state.farm.plots[0]!.crop!.stage = 3;
  settle();
  settle();
  const immediate = world.resourceTimeline.at(-1)!;
  assert.equal(immediate.values!.hp!.operation, "set");
  assert.equal(immediate.committed, true);
  assert.equal(immediate.bag, undefined);
  assert.equal(view(world, 50).hp, 15);
  assert.equal(view(world, 175).hp, 15);
  assert.equal(count(view(world, 50).bag, (i) => i.id === "loot"), 1);
  assert.equal(count(view(world, 50).bag, (i) => i.id === "turnip"), 0);
  assert.equal(projectResources(world).plots[0]!.crop!.stage, 3);
  reserve(world, bot, plan(), [action("eat", 60, 80)], () => { bot.hp += 10; });
  assert.equal(view(world, 75).hp, 22.5);
  assert.equal(view(world, 201).hp, 25);
  const noChange = captureImmediateResources(world, bot);
  const length = world.resourceTimeline.length;
  noChange();
  assert.equal(world.resourceTimeline.length, length);
  pruneResourceTimeline(world);
  assert.equal(world.resourceTimeline.length, 0);
  assert.equal(projectResources(world).bots.get(bot.id)!.hp, 25);
});

test("signed bags preserve every identity field, 99 stacks and unstacked tools without capacity loss", () => {
  const { world, bot } = fixture();
  const original = [
    item(99), item(21), item(3, { quality: 2 }), item(4, { ownerId: "a" }),
    item(5, { unitPrice: 12 }), item(6, { nonSellable: true }),
    item(7, { name: "Other name" }), item(8, { kind: "seed" }), item(9, { id: "other" }),
    item(1, { kind: "tool" }), item(1, { kind: "tool" }), item(1, { kind: "equipment" }),
  ];
  bot.bag = structuredClone(original);
  reserve(world, bot, plan(), [action("shop", 10, 20)], () => { bot.bag = []; });
  const shown = projectResources(world).bots.get(bot.id)!.bag;
  assert.deepEqual(shown, original);
  assert.ok(shown.length > bot.bagCapacity!);
  assert.ok(shown.every((i) => i.count <= (i.kind === "tool" || i.kind === "equipment" ? 1 : 99)));
  assert.equal(count(shown), count(original));
  assert.deepEqual(bot.bag, []);
  shown[0]!.count = 1;
  assert.equal(count(projectResources(world).bots.get(bot.id)!.bag), count(original));
  assert.deepEqual(view(world, 20).bag, []);
});

test("signed bags restore earlier reservations consumed by later uncommitted changes", () => {
  const { world, state, bot } = fixture();
  const p = plan();
  state.plan = p;
  reserve(world, bot, p, [action("shop", 0, 20)], () => { bot.bag = [item(99), item(99), item(5)]; });
  reserve(world, bot, p, [action("shop", 20, 30)], () => { bot.bag = []; });
  assert.deepEqual(view(world, 100).bag, []);
  commitResourcePlan(p);
  const shown = view(world, 25).bag;
  assert.deepEqual(shown.map((i) => i.count), [99, 99, 5]);
  assert.deepEqual(view(world, 30).bag, []);
});

test("each new go gets actual energyCost; remaining scalars interpolate only over final work", () => {
  const { world, bot } = fixture();
  const p = plan();
  reserve(world, bot, p, [
    action("go", 0, 10, { energyCost: 10 }), action("go", 10, 20, { energyCost: 5 }),
    action("craft", 20, 40, { energyCost: 20 }),
  ], () => { bot.energy = 65; bot.hunger = 80; bot.hp = 60; bot.wallet = 90; });
  assert.equal(view(world, 5).energy, 95);
  assert.equal(view(world, 15).energy, 87.5);
  assert.equal(view(world, 25).energy, 80);
  assert.equal(view(world, 25).hunger, 95);
  assert.equal(view(world, 25).hp, 45);
  assert.equal(view(world, 39).wallet, 100);
  assert.equal(view(world, 40).wallet, 90);
  assert.equal(view(world, 40).energy, 65);
  assert.deepEqual(p.actions.map((a) => a.resourceChanges![0]!.values!.energy!.after -
    a.resourceChanges![0]!.values!.energy!.before), [-10, -5, -20]);
});

test("zero-new-action resources attach to the last action; actionless plans use cursor and commit gate", () => {
  const { world, state, bot } = fixture();
  const p = plan(50);
  state.plan = p;
  reserve(world, bot, p, [], () => { bot.wallet = 90; bot.bag = [item(1)]; });
  assert.equal(p.actions.length, 0);
  assert.equal(p.resourceChanges[0]!.effectiveAt, 50);
  assert.equal(view(world, 100).wallet, 100);
  assert.equal(count(view(world, 100).bag), 0);
  commitResourcePlan(p);
  assert.equal(view(world, 100).wallet, 90);
  assert.equal(count(view(world, 100).bag), 1);

  world.time = 100;
  const followup = plan(200);
  state.plan = followup;
  followup.actions.push(action("shop", 100, 200));
  reserve(world, bot, followup, [], () => { bot.wallet = 80; });
  assert.equal(followup.actions[0]!.resourceChanges![0], followup.resourceChanges[0]);
  assert.equal(followup.resourceChanges[0]!.effectiveAt, 200);
  assert.equal(view(world, 250).wallet, 90);
  commitResourcePlan(followup);
  assert.equal(view(world, 250).wallet, 80);
  const empty = plan(300);
  const capture = captureResources(world, bot, empty);
  recordResources(world, bot, empty, capture);
  assert.deepEqual(empty.resourceChanges, []);
});

test("planting consumes metadata-preserving seeds on the explicit tile playback schedule", () => {
  const { world, state, bot } = fixture();
  state.farm.plots = [plot("p1"), plot("p2"), plot("p3")];
  bot.bag = [item(2, { kind: "seed", quality: 2, nonSellable: true }), item(1, { kind: "seed", quality: 3 })];
  reserve(world, bot, plan(), [action("plant", 10, 40, { args: { workTiles: tiles(state.farm.plots) } })], () => {
    bot.bag = [];
    for (const p of state.farm.plots) p.crop = { id: "turnip", plantedAt: 10, stage: 0, daysWatered: 0 };
  });
  for (const [time, expected] of [[19.999, 3], [20, 2], [29.999, 2], [30, 1], [40, 0]]) {
    assert.equal(count(view(world, time!).bag), expected);
    assert.equal(projectResources(world).plots.filter((p) => p.crop).length, 3 - expected!);
  }
  assert.deepEqual(world.resourceTimeline.map((change) => change.effectiveAt), [20, 30, 40]);
  assert.deepEqual(world.resourceTimeline.flatMap((change) => change.bag ?? []).map((i) => [i.count, i.quality, i.nonSellable]),
    [[-1, 2, true], [-1, 2, true], [-1, 3, undefined]]);
});

test("harvest assigns each actual item to its tile and leaves unrelated loot until completion", () => {
  const { world, state, bot } = fixture();
  state.farm.plots = [plot("p1"), plot("p2"), plot("p3")].map((p) => ({ ...p,
    crop: { id: "turnip", plantedAt: 0, stage: 4, daysWatered: 4 } }));
  const harvested = [item(1, { quality: 2 }), item(1, { quality: 1 }), item(2, { quality: 2 })];
  reserve(world, bot, plan(), [action("harvest", 10, 40,
    { args: { workTiles: tiles(state.farm.plots), harvestItems: harvested } })], () => {
    for (const p of state.farm.plots) delete p.crop;
    bot.bag = [item(3, { quality: 2 }), item(1, { quality: 1 }), item(1, { id: "stone", kind: "material" })];
  });
  assert.equal(count(view(world, 19.999).bag), 0);
  assert.equal(count(view(world, 20).bag, (i) => i.quality === 2), 1);
  assert.equal(count(view(world, 30).bag, (i) => i.quality === 1), 1);
  assert.equal(projectResources(world).plots.filter((p) => p.crop).length, 1);
  assert.equal(count(view(world, 39.999).bag, (i) => i.id === "stone"), 0);
  assert.equal(count(view(world, 40).bag, (i) => i.quality === 2), 3);
  assert.equal(count(view(world, 40).bag, (i) => i.id === "stone"), 1);
});

test("reapplying identical fertilizer still consumes one item per explicit tile without plot diffs", () => {
  const { world, state, bot } = fixture();
  state.farm.plots = [plot("p1"), plot("p2"), plot("p3")].map((p) => ({ ...p,
    fertilizer: { kind: "fert_quality_basic", expiresDay: 28 } }));
  bot.bag = [item(3, { id: "fert_quality_basic", kind: "material", quality: 2 })];
  reserve(world, bot, plan(), [action("craft", 10, 40, { args: { workTiles: tiles(state.farm.plots) } })], () => {
    bot.bag = [];
  });
  assert.equal(world.resourceTimeline.length, 3);
  assert.ok(world.resourceTimeline.every((change) => !change.plots));
  assert.equal(count(view(world, 19.999).bag), 3);
  assert.equal(count(view(world, 20).bag), 2);
  assert.equal(count(view(world, 30).bag), 1);
  assert.equal(count(view(world, 40).bag), 0);
  assert.deepEqual(projectResources(world).plots, state.farm.plots);
});

test("fish bait is spent at start; bag, chest and storage transfers wait until completion", () => {
  const { world, state, bot } = fixture();
  const bait = item(2, { id: "bait", kind: "bait", quality: 2, nonSellable: true });
  bot.bag = [bait, item(3)];
  state.farm.chest = [item(99)];
  reserve(world, bot, plan(), [action("fish", 20, 60)], () => {
    bot.bag = [{ ...bait, count: 1 }, item(1, { id: "fish", kind: "fish", quality: 3 })];
    state.farm.chest.push(item(2));
    state.farm.storage.push(item(1, { ownerId: bot.id }));
  });
  assert.equal(count(view(world, 19).bag, (i) => i.kind === "bait"), 2);
  assert.equal(count(view(world, 20).bag, (i) => i.kind === "bait"), 1);
  assert.equal(count(view(world, 59).bag, (i) => i.id === "turnip"), 3);
  assert.equal(count(projectResources(world).chest), 99);
  assert.deepEqual(projectResources(world).storage, []);
  assert.equal(count(view(world, 60).bag, (i) => i.kind === "fish"), 1);
  assert.equal(count(projectResources(world).chest), 101);
  assert.equal(projectResources(world).storage[0]!.ownerId, bot.id);
});

test("legacy worlds without a timeline remain unchanged and projection is a detached, read-only view", () => {
  const { world, state, bot } = fixture();
  Reflect.deleteProperty(state, "resourceTimeline");
  bot.bag = [item(3)];
  const before = structuredClone(state);
  const result = projectResources(world);
  assert.deepEqual(result.bots.get(bot.id), { wallet: 100, energy: 100, hunger: 100, hp: 40, bag: bot.bag });
  result.bots.get(bot.id)!.bag[0]!.count = 99;
  result.plots[0]!.wateredToday = true;
  assert.deepEqual(state, before);
  const neverRead = new Proxy(bot, { get() { throw new Error("empty timelines must not capture resources"); } });
  captureImmediateResources(world, neverRead)();
  pruneResourceTimeline(world);
  assert.equal(Object.hasOwn(state, "resourceTimeline"), false);
});

test("projection does not prune or mutate retained timeline records", () => {
  const { world, state, bot } = fixture();
  reserve(world, bot, plan(), [action("shop", 0, 20)], () => { bot.wallet -= 10; bot.bag = [item(1)]; });
  world.time = 100;
  const before = structuredClone(state);
  for (let i = 0; i < 3; i++) projectResources(world);
  assert.deepEqual(state, before);
  assert.equal(world.resourceTimeline.length, 1);
});

test("pruning removes only completed prefixes, respects uncommitted changes and stays bounded", () => {
  const { world, state, bot } = fixture();
  let previousOrder = 0;
  for (let i = 0; i < 100; i++) {
    world.time = i * 10;
    const p = plan();
    reserve(world, bot, p, [action("shop", world.time, world.time + 1)], () => { bot.wallet--; });
    assert.equal(world.resourceTimeline.length, 1);
    assert.ok(p.resourceChanges[0]!.order > previousOrder);
    previousOrder = p.resourceChanges[0]!.order;
  }
  world.time = 1000;
  const blocked = plan(1000);
  state.plan = blocked;
  reserve(world, bot, blocked, [], () => { bot.wallet--; });
  state.plan = null;
  reserve(world, bot, plan(), [action("shop", 1000, 1001)], () => { bot.wallet--; });
  world.time = 2000;
  pruneResourceTimeline(world);
  assert.equal(world.resourceTimeline.length, 2);
  assert.equal(projectResources(world).bots.get(bot.id)!.wallet, -1);
  commitResourcePlan(blocked);
  pruneResourceTimeline(world);
  assert.equal(world.resourceTimeline.length, 0);
  assert.equal(projectResources(world).bots.get(bot.id)!.wallet, -2);

  state.resourceTimeline = [{ order: previousOrder + 100, botId: bot.id, startedAt: 3000, effectiveAt: 4000, committed: true }];
  reserve(world, bot, plan(), [action("shop", 2000, 3000)], () => { bot.wallet--; });
  assert.ok(world.resourceTimeline.at(-1)!.order > previousOrder + 100);

  const loaded = fixture();
  loaded.state.resourceTimeline = [{ order: 999, botId: loaded.bot.id, startedAt: 0, effectiveAt: 0, committed: true }];
  reserve(loaded.world, loaded.bot, plan(), [action("shop", 0, 10)], () => { loaded.bot.wallet--; });
  assert.equal(loaded.world.resourceTimeline.length, 1);
  assert.equal(loaded.world.resourceTimeline[0]!.order, 1000);
});

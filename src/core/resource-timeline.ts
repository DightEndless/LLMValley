import type { Action, Bot, Item, Plot, ResourceChange, ResourceStat } from "../types.ts";
import type { ActionPlan, GameWorld } from "./world.ts";

type BotResources = Pick<Bot, ResourceStat | "bag">;
type PlotChange = NonNullable<ResourceChange["plots"]>[number];
type ChangeBody = Pick<ResourceChange, "values" | "bag" | "plots" | "chest" | "storage">;

export interface ResourceCapture {
  botId: string;
  bot: BotResources;
  plots: Plot[];
  chest: Item[];
  storage: Item[];
  actionCount: number;
  committed: boolean;
}

const stats: ResourceStat[] = ["wallet", "energy", "hunger", "hp"];
const activeCaptures = new WeakMap<GameWorld, Map<string, ResourceCapture>>();
const lastOrders = new WeakMap<GameWorld, number>();

function botResources(bot: Bot): BotResources {
  return { wallet: bot.wallet, energy: bot.energy, hunger: bot.hunger, hp: bot.hp, bag: structuredClone(bot.bag) };
}

function snapshot(world: GameWorld, bot: Bot): Omit<ResourceCapture, "actionCount" | "committed"> {
  return {
    botId: bot.id,
    bot: botResources(bot),
    plots: structuredClone(world.farm.plots),
    chest: structuredClone(world.farm.chest ?? []),
    storage: structuredClone(world.farm.storage),
  };
}

function nextOrder(world: GameWorld): number {
  let order = lastOrders.get(world) ?? 0;
  for (const change of world.resourceTimeline ?? []) order = Math.max(order, change.order);
  lastOrders.set(world, ++order);
  return order;
}

export function resourceItemKey(item: Item): string {
  return JSON.stringify([item.id, item.kind, item.name, item.quality ?? 0,
    item.ownerId ?? null, item.unitPrice ?? 0, Boolean(item.nonSellable)]);
}

function itemDifference(before: Item[], after: Item[]): Item[] {
  const totals = new Map<string, Item>();
  for (const [items, sign] of [[before, -1], [after, 1]] as const) {
    for (const item of items) {
      const key = resourceItemKey(item);
      const existing = totals.get(key);
      if (existing) existing.count += sign * item.count;
      else totals.set(key, { ...item, count: sign * item.count });
    }
  }
  return [...totals.values()].filter((item) => item.count !== 0);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function plotDifference(before: Plot[], after: Plot[]): PlotChange[] {
  const old = new Map(before.map((plot) => [plot.id, plot]));
  const current = new Map(after.map((plot) => [plot.id, plot]));
  const changes: PlotChange[] = [];
  for (const id of new Set([...old.keys(), ...current.keys()])) {
    const previous = old.get(id) ?? null;
    const next = current.get(id) ?? null;
    if (!same(previous, next)) changes.push({ id, before: structuredClone(previous), after: structuredClone(next) });
  }
  return changes;
}

export function pruneResourceTimeline(world: GameWorld): void {
  const timeline = world.resourceTimeline;
  if (!timeline?.length) return;
  lastOrders.set(world, timeline.reduce((order, change) => Math.max(order, change.order), lastOrders.get(world) ?? 0));
  const pending = timeline.findIndex((change) => !change.committed || change.effectiveAt > world.time);
  // Later completed writes are still needed to override earlier reservations.
  timeline.splice(0, pending < 0 ? timeline.length : pending);
}

// A social handoff must not become part of another tool's pending resource diff.
export function capturingResources(world: GameWorld): boolean {
  return !!activeCaptures.get(world)?.size;
}

export function captureResources(world: GameWorld, bot: Bot, plan: ActionPlan): ResourceCapture {
  pruneResourceTimeline(world);
  const capture = { ...snapshot(world, bot), actionCount: plan.actions.length, committed: !world.isPlanActive(plan) };
  let map = activeCaptures.get(world);
  if (!map) {
    map = new Map<string, ResourceCapture>();
    activeCaptures.set(world, map);
  }
  map.set(bot.id, capture);
  return capture;
}

function hasBody(body: ChangeBody): boolean {
  return Boolean(Object.keys(body.values ?? {}).length || body.bag?.length || body.plots?.length ||
    body.chest?.length || body.storage?.length);
}

function append(world: GameWorld, botId: string, startedAt: number, effectiveAt: number,
  committed: boolean, body: ChangeBody, plan?: ActionPlan, action?: Action): void {
  if (!hasBody(body)) return;
  const change: ResourceChange = { order: nextOrder(world), botId, startedAt, effectiveAt, committed, ...body };
  (world.resourceTimeline ??= []).push(change);
  if (plan) (plan.resourceChanges ??= []).push(change);
  if (action) (action.resourceChanges ??= []).push(change);
}

function takeDifference(items: Item[], count: number, matches: (item: Item) => boolean, sign: 1 | -1): Item[] {
  const taken: Item[] = [];
  for (const item of items) {
    if (count <= 0) break;
    if (item.count * sign <= 0 || !matches(item)) continue;
    const amount = Math.min(count, item.count * sign);
    taken.push({ ...item, count: amount * sign });
    item.count -= amount * sign;
    count -= amount;
  }
  return taken;
}

function workTiles(action: Action): Array<{ id: string }> {
  const tiles = action.args?.workTiles;
  if (!["till", "plant", "water", "harvest", "craft"].includes(action.type) || !Array.isArray(tiles)) return [];
  return tiles.filter((tile): tile is { id: string } => tile !== null && typeof tile === "object" && typeof tile.id === "string");
}

export function recordResources(world: GameWorld, bot: Bot, plan: ActionPlan, capture: ResourceCapture): void {
  const map = activeCaptures.get(world);
  if (map?.get(bot.id) === capture) {
    map.delete(bot.id);
    if (map.size === 0) activeCaptures.delete(world);
  }
  const bag = itemDifference(capture.bot.bag, bot.bag);
  const chest = itemDifference(capture.chest, world.farm.chest ?? []);
  const storage = itemDifference(capture.storage, world.farm.storage);
  const plots = new Map(plotDifference(capture.plots, world.farm.plots).map((change) => [change.id, change]));
  if (!bag.length && !chest.length && !storage.length && !plots.size &&
    stats.every((stat) => capture.bot[stat] === bot[stat])) return;

  const actions = plan.actions.slice(capture.actionCount);
  const final = actions.find(action=>action.type==="eat" && action.args?.broadcast) ?? actions.findLast((action) => action.type !== "go") ?? actions.at(-1) ?? plan.actions.at(-1);
  const startedAt = final?.startedAt ?? plan.cursor;
  const until = final?.until ?? plan.cursor;
  const record = (body: ChangeBody, action = final, at = action?.until ?? plan.cursor) =>
    append(world, bot.id, action?.startedAt ?? plan.cursor, at, capture.committed, body, plan, action);

  let energy = capture.bot.energy;
  for (const action of actions) {
    if (action.type !== "go" || !action.energyCost) continue;
    const after = energy - action.energyCost;
    record({ values: { energy: { before: energy, after, smooth: true, operation: "delta" } } }, action);
    energy = after;
  }

  for (const action of actions) {
    // Each finished serving has its own inventory change and joint-plan evidence.
    if (action.type === "craft" && action.args?.servingItems) {
      const {consumed,dish} = action.args.servingItems as {consumed:Item[]; dish:Item};
      const portion = (item:Item, sign:1|-1) =>
        takeDifference(bag, item.count, i=>resourceItemKey(i)===resourceItemKey(item), sign);
      record({bag:[...consumed.flatMap(i=>portion(i,-1)), ...portion(dish,1)]}, action);
    }
    const tiles = workTiles(action);
    const span = (action.until - action.startedAt) / tiles.length;
    for (const [index, tile] of tiles.entries()) {
      const change = plots.get(tile.id);
      plots.delete(tile.id);
      let items: Item[] = [];
      if (action.type === "plant" || action.type === "craft") {
        items = takeDifference(bag, 1, () => true, -1);
      } else if (action.type === "harvest" && Array.isArray(action.args?.harvestItems)) {
        const harvested = action.args.harvestItems[index] as Item | undefined;
        if (harvested) items = takeDifference(bag, harvested.count, (item) => resourceItemKey(item) === resourceItemKey(harvested), 1);
      }
      record({ ...(change ? { plots: [change] } : {}), ...(items.length ? { bag: items } : {}) },
        action, action.startedAt + (index + 1) * span);
    }
    if (action.type === "fish") {
      const bait = takeDifference(bag, 1, (item) => item.kind === "bait" || item.id === action.args?.bait, -1);
      if (bait.length) record({ bag: bait }, action, action.startedAt);
    }
  }

  const values: NonNullable<ResourceChange["values"]> = {};
  for (const stat of stats) {
    const before = stat === "energy" ? energy : capture.bot[stat];
    if (before !== bot[stat]) values[stat] = { before, after: bot[stat], smooth: stat !== "wallet", operation: "delta" };
  }
  const remainingBag = bag.filter((item) => item.count !== 0);
  append(world, bot.id, startedAt, until, capture.committed, {
    ...(Object.keys(values).length ? { values } : {}),
    ...(remainingBag.length ? { bag: remainingBag } : {}),
    ...(plots.size ? { plots: [...plots.values()] } : {}),
    ...(chest.length ? { chest } : {}),
    ...(storage.length ? { storage } : {}),
  }, plan, final);
}

export function commitResourcePlan(plan: ActionPlan): void {
  for (const change of plan.resourceChanges ?? []) change.committed = true;
}

function effective(change: ResourceChange, time: number): boolean {
  return change.committed && time >= change.effectiveAt;
}

function progress(change: ResourceChange, smooth: boolean, time: number): number {
  if (!change.committed) return 0;
  if (!smooth || change.effectiveAt <= change.startedAt) return effective(change, time) ? 1 : 0;
  return Math.max(0, Math.min(1, (time - change.startedAt) / (change.effectiveAt - change.startedAt)));
}

function undoItems(current: Item[], changes: Item[][]): Item[] {
  if (!changes.length) return structuredClone(current);
  const totals = new Map<string, Item>();
  for (const item of current) {
    const key = resourceItemKey(item);
    const existing = totals.get(key);
    if (existing) existing.count += item.count;
    else totals.set(key, { ...item });
  }
  // Keep signed intermediate totals: a later reservation may consume an earlier gain.
  for (const items of changes) for (const item of items) {
    const key = resourceItemKey(item);
    const existing = totals.get(key);
    if (existing) existing.count -= item.count;
    else totals.set(key, { ...item, count: -item.count });
  }
  const result: Item[] = [];
  for (const item of totals.values()) {
    let count = item.count;
    const max = item.kind === "tool" || item.kind === "equipment" ? 1 : 99;
    while (count > 0) {
      const chunk = Math.min(max, count);
      result.push({ ...item, count: chunk });
      count -= chunk;
    }
  }
  return result;
}

function applyPlot(plots: Map<string, Plot>, change: PlotChange, reverse: boolean): void {
  const from = reverse ? change.after : change.before;
  const to = reverse ? change.before : change.after;
  if (to === null) {
    plots.delete(change.id);
    return;
  }
  if (from === null) {
    plots.set(change.id, structuredClone(to));
    return;
  }
  const result = structuredClone(plots.get(change.id) ?? from);
  const target = result as unknown as Record<string, unknown>;
  const old = from as unknown as Record<string, unknown>;
  const next = to as unknown as Record<string, unknown>;
  // The key union preserves deletions after JSON drops undefined properties.
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (same(old[key], next[key])) continue;
    if (next[key] === undefined) delete target[key];
    else target[key] = structuredClone(next[key]);
  }
  plots.set(change.id, result);
}

export function projectResources(world: GameWorld, at = world.time, plan?: ActionPlan): {
  bots: Map<string, BotResources>; plots: Plot[]; chest: Item[]; storage: Item[];
} {
  const activeMap = activeCaptures.get(world);
  const firstActive = activeMap?.values().next().value as ResourceCapture | undefined;
  const planned = new Set(plan?.resourceChanges.map((change) => change.order));
  const timeline = (world.resourceTimeline ?? [])
    .map((change) => planned.has(change.order) ? { ...change, committed: true } : change)
    .sort((a, b) => a.order - b.order);
  const bots = new Map<string, BotResources>();
  for (const [id, bot] of world.bots) bots.set(id, botResources(bot));
  if (activeMap) {
    for (const active of activeMap.values()) bots.set(active.botId, structuredClone(active.bot));
  }
  const plots = new Map((firstActive?.plots ?? world.farm.plots).map((plot) => [plot.id, structuredClone(plot)]));
  const pending = timeline.filter((change) => !effective(change, at)).reverse();
  const byBot = new Map<string, ResourceChange[]>();
  for (const change of timeline) {
    const changes = byBot.get(change.botId) ?? [];
    changes.push(change);
    byBot.set(change.botId, changes);
  }
  for (const [id, bot] of bots) {
    const changes = byBot.get(id) ?? [];
    // Clock-driven digestion continues while reserved actions are playing.
    const lastMeal = changes.findLast(c => c.values?.hunger)?.values?.hunger;
    const digestion = lastMeal ? Math.max(0, lastMeal.after - bot.hunger) : 0;
    for (const stat of stats) {
      let initialized = false;
      for (const change of changes) {
        const value = change.values?.[stat];
        if (!value) continue;
        if (!initialized) {
          bot[stat] = value.before;
          initialized = true;
        }
        const amount = progress(change, value.smooth, at);
        if (amount <= 0) continue;
        const delta = (value.after - value.before) * amount;
        bot[stat] = value.operation === "set" ? value.before + delta : bot[stat] + delta;
      }
    }
    if (digestion) bot.hunger = Math.max(0, bot.hunger - digestion);
    bot.bag = undoItems(bot.bag, pending.flatMap((change) => change.botId === id && change.bag ? [change.bag] : []));
  }
  for (let index = timeline.length - 1; index >= 0; index--) {
    const changes = timeline[index]!.plots ?? [];
    for (let p = changes.length - 1; p >= 0; p--) applyPlot(plots, changes[p]!, true);
  }
  for (const change of timeline) {
    if (effective(change, at)) for (const plot of change.plots ?? []) applyPlot(plots, plot, false);
  }
  return {
    bots,
    plots: [...plots.values()],
    chest: undoItems(firstActive?.chest ?? world.farm.chest ?? [], pending.flatMap((change) => change.chest ? [change.chest] : [])),
    storage: undoItems(firstActive?.storage ?? world.farm.storage, pending.flatMap((change) => change.storage ? [change.storage] : [])),
  };
}

export function captureImmediateResources(world: GameWorld, bot: Bot): () => void {
  if (!world.resourceTimeline?.length) return () => {};
  const before = botResources(bot);
  const plots = structuredClone(world.farm.plots);
  let settled = false;
  return () => {
    if (settled) return;
    settled = true;
    const values: NonNullable<ResourceChange["values"]> = {};
    for (const stat of stats) {
      if (before[stat] !== bot[stat]) values[stat] = {
        before: before[stat], after: bot[stat], smooth: false, operation: stat === "wallet" ? "delta" : "set",
      };
    }
    const changes = plotDifference(plots, world.farm.plots);
    append(world, bot.id, world.time, world.time, true, {
      ...(Object.keys(values).length ? { values } : {}),
      ...(changes.length ? { plots: changes } : {}),
    });
  };
}

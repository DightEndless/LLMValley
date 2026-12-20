import type { GameWorld } from "./world.ts";
import type { Action, Bot, Plot, SharedActivity } from "../types.ts";
import { formatClock } from "./time.ts";
import { capturingResources, projectResources } from "./resource-timeline.ts";
import { remember } from "./memory.ts";

export function waterIds(action: Action): string[] {
  const tiles = action.args?.workTiles;
  return Array.isArray(tiles) ? tiles.flatMap(t => typeof t?.id === "string" ? [t.id] : []) : [];
}

function batches(world: GameWorld) {
  return [...world.bots.values()].flatMap(bot => {
    const queued = world.queue.flatMap(e => e.type === "action_done" && e.bot === bot.id ? [e.action] : []);
    return [...new Set([...queued, ...(world.planFor(bot.id)?.actions ?? [])])]
      .filter(a => a.type === "water" && !a.interrupted && a.until > world.time)
      .map(action => ({ bot, action, ids: waterIds(action), committed: queued.includes(action) }));
  }).sort((a,b) => a.action.until - b.action.until);
}

export function wateringSchedule(world: GameWorld, viewer: string) {
  return batches(world).filter(b => b.bot.id !== viewer).map(({bot,action,ids}) => {
    const label = action.desc?.match(/\d+号田/)?.[0] ?? action.target ?? "农田";
    return bot.name + "已安排浇水：" + label + (ids.length ? ids.length + "格" : "") +
      "，" + formatClock(action.startedAt) + "–" + formatClock(action.until) + "。";
  }).join("");
}

export function waterStatus(world: GameWorld, ids: string[], viewer?: string, date?: SharedActivity, current?: Plot[]) {
  const scope = new Set(ids);
  const crops = (current ?? projectResources(world).plots).filter(p => scope.has(p.id) && p.crop);
  const dry = new Set(crops.filter(p => !p.wateredToday).map(p => p.id));
  const free = new Set(world.farm.plots.filter(p => dry.has(p.id) && p.crop && !p.wateredToday).map(p => p.id));
  const plans: string[] = [];
  for (const {bot,action,ids:tiles,committed} of batches(world)) {
    const n = tiles.filter(id => dry.has(id)).length;
    if (!n) continue;
    for (const id of tiles) free.delete(id);
    const late = date && action.until > date.endsAt;
    const early = date && action.startedAt < date.startsAt;
    const offer = date && ["active","scheduled"].includes(date.status) && committed && bot.id === viewer && action.startedAt > world.time &&
      tiles.every(id => scope.has(id)) ? "，可自愿让出整批 batch=" + action.startedAt : "";
    plans.push(bot.name + " " + formatClock(action.startedAt) + "–" + formatClock(action.until) +
      " 尚余" + n + "格" + (late ? "（超过截止）" : early ? "（早于约定）" : "") + offer);
  }
  return { dry: dry.size, free: free.size, reserved: dry.size - free.size,
    text: "当前已湿" + (crops.length - dry.size) + "格，仍干" + dry.size + "格，其中未预占、当前可做" + free.size +
      "格" + (plans.length ? "；已排未完：" + plans.join("；") : "") };
}

// Only the owner can release a whole future batch. Keep travel and the occupied time
// slot so no later movement, message or scheduled action is pulled forward.
export function yieldWater(world: GameWorld, bot: Bot, date: SharedActivity, batch: unknown): string | undefined {
  const f = date.fieldWork;
  if (!f || f.task !== "water" || !date.participants.includes(bot.id) ||
      !["scheduled","active"].includes(date.status) || world.time >= date.endsAt) return "这不是你当前的浇水约定";
  const job = batches(world).find(j => j.bot.id === bot.id && j.committed && j.action.startedAt === batch);
  if (!job || job.action.startedAt <= world.time || !job.ids.length || !job.ids.every(id => f.plotIds.includes(id)))
    return "只能让出本人尚未开始、全部属于约定田块的一批浇水";
  const { action, ids } = job;
  const own = new Set(action.resourceChanges?.map(c => c.order));
  if (capturingResources(world) || world.planFor(bot.id)?.actions.length) return "当前仍在编排行动，稍后再让出已确认的批次";
  const timeline = world.resourceTimeline;
  const changes = timeline.filter(c => own.has(c.order));
  const updates = changes.flatMap(c => c.plots ?? []);
  if (changes.some(c => !c.committed || c.botId !== bot.id || c.bag?.length || c.storage?.length || c.chest?.length) ||
      changes.length !== own.size || updates.length !== ids.length ||
      !ids.every(id => updates.some(p => p.id === id && p.before?.crop && !p.before.wateredToday && p.after?.wateredToday)) ||
      timeline.some(c => !own.has(c.order) && c.plots?.some(p => ids.includes(p.id))) ||
      !ids.every(id => world.farm.plots.some(p => p.id === id && p.crop && p.wateredToday)))
    return "田块还有其他变化，不能单独让出；请协商改期";
  // Undo only this work's cost. Rebase later deltas, including capped meals/rest.
  const copies = world.queue.flatMap(e => e.type === "action_done" && e.bot === bot.id ? e.action.resourceChanges ?? [] : []);
  for (const stat of ["energy","hunger"] as const) {
    let refund = 0;
    for (const c of timeline) {
      const v = c.values?.[stat];
      if (!v || c.botId !== bot.id) continue;
      if (own.has(c.order)) refund += v.before - v.after;
      else if (refund) {
        const before = Math.min(100, v.before + refund);
        const after = v.operation === "set" ? v.after : Math.min(100, v.after + refund);
        refund = after - v.after;
        Object.assign(v, {before,after});
        for (const copy of copies) if (copy.order === c.order && copy.values?.[stat])
          Object.assign(copy.values[stat]!, {before,after});
      }
    }
    if (refund) bot[stat] = Math.min(100,bot[stat] + refund);
  }
  for (let i = timeline.length - 1; i >= 0; i--) {
    if (own.has(timeline[i]!.order)) timeline.splice(i,1);
  }
  for (const p of world.farm.plots) if (ids.includes(p.id)) p.wateredToday = false;
  action.type = "idle";
  action.energyCost = 0;
  action.desc = "让出浇水，原地等候";
  delete action.args;
  delete action.target;
  delete action.resourceChanges;
  const text = bot.name + "让出了" + f.label + " " + formatClock(action.startedAt) + "的" + ids.length + "格浇水，尚未完成，需另行安排。";
  for (const id of date.participants) remember(world.bots.get(id)!, world.time, text, 7);
  world.discardAllPrefetches();
}

import { waterStatus } from "./watering-schedule.ts";
import { resolveFieldPlots } from "./farm-patches.ts";
import { projectResources } from "./resource-timeline.ts";
import { FARM_GREENHOUSE_POS } from "./greenhouse.ts";
import { formatClock } from "./time.ts";
import type { Plot } from "../types.ts";
import { randomUUID } from "node:crypto";
import { INTERIORS } from "../data/interiors.ts";
import type { Action, Bot, Item, Position, SharedActivity, SharedActivityStatus, SimEvent } from "../types.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { canHear } from "./town-life.ts";
import { isWalkableCell, withinWalkingSteps, route, routeMinutes } from "./navigation.ts";
import { residentAction, residentPosition, residentSocialMode } from "./resident-presence.ts";
import { remember } from "./memory.ts";
import { recordActivityArrival, recordActivityOutcome, recordActivityWork } from "./resident-relationships.ts";
import { clearActivityNotices, deliverActivityNotice } from "./resident-social.ts";
import { cropById } from "../data/game-data.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { MINE_ENTRANCE_POS } from "./mine.ts";
import type { PartyExpeditionResolution } from "./party-expedition.ts";

import { playing as currentBroadcast } from "./television.ts";
type Objective = SharedActivity["objectives"][number];
type Boundary = Extract<SimEvent, { activityId: string }>;
const closed = new Set<SharedActivityStatus>(["completed", "cancelled", "missed", "expired"]);
const label: Record<SharedActivityStatus, string> = {
  proposed: "提出邀请", accepted: "全员接受", declined: "有人婉拒", scheduled: "约定已排期",
  active: "约定开始", completed: "共同完成", cancelled: "约定取消", missed: "约定到期，尚未全部完成",
  expired: "邀约逾期未成立",
};

type Field = NonNullable<SharedActivity["fieldWork"]>;
const verbs = { water: "浇水", plant: "播种", harvest: "收获" };

function available(plots: Plot[], task: Field["task"], future: boolean, item?: string) {
  return plots.filter(p => {
    if (task === "plant") return p.tilled && !p.crop;
    if (!p.crop || !matchesCropOrItem(p.crop.id, item)) return false;
    return task === "water" ? future || !p.wateredToday : p.crop.stage >= 4;
  });
}

function progress(world: GameWorld, a: SharedActivity) {
  return a.objectives.map(o => {
    const actual = a.fieldWork?.contributions[o.botId] ?? o.done;
    return (world.bots.get(o.botId)?.name ?? o.botId) + " " + actual + "/" + o.count;
  }).join("、");
}

function freeAfter(world: GameWorld, id: string) {
  return world.queue.reduce((t,e) => e.type === "action_done" && e.bot === id && !e.action.interrupted
    ? Math.max(t,e.at) : t,world.time);
}

function atMeeting(world: GameWorld, activity: SharedActivity, id: string) {
  const bot = world.bots.get(id);
  return !!bot && residentSocialMode(world, bot) !== "sleep" && residentAction(world, bot)?.type !== "go" &&
    withinWalkingSteps(residentPosition(world, bot), activity.position, 3);
}

export function gatheredMealHint(world: GameWorld, id: string, peer: string, activityId?: string) {
  for (const a of world.townLife.sharedActivities ?? []) {
    if (a.kind !== "meal" || a.status !== "active" || !a.participants.includes(id) || !a.participants.includes(peer) ||
        (activityId && a.id !== activityId)) continue;
    if (a.participants.every(p => atMeeting(world, a, p))) return mealAtTable(world, a, id);
  }
}

function mealAtTable(world: GameWorld, a: SharedActivity, id: string) {
  if (a.kind !== "meal" || a.status !== "active" || !a.participants.includes(id) || !atMeeting(world, a, id)) return;
  const missing = a.participants.filter(p => !atMeeting(world, a, p));
  const present = missing.length ? "当前不在场：" + missing.map(p => world.bots.get(p)?.name ?? p).join("、") : "大家已到齐";
  const needsFood = a.objectives.some(o => o.botId === id && o.action === "eat" && o.done < o.count);
  const next = !needsFood ? "你的进食已记入，不必重复吃" :
    missing.length && a.sharedMealAt == null ? "可联系对方或改期，不要反复寻人" :
    "还需实际进食，用 eat(item=背包里的约定食物或合适的食物)，聊天不算进食";
  return "你已在共餐地点，无需再赶路；" + present + "；" + next;
}

function guidance(world: GameWorld, a: SharedActivity, viewer?: string) {
  if (closed.has(a.status) || a.status === "declined") return;
  const bot = viewer && world.bots.get(viewer);
  const field = a.fieldWork;
  const parts = ["第" + (Math.floor(a.startsAt / 1440) + 1) + "天 " + formatClock(a.startsAt) + "–" + formatClock(a.endsAt) + " v" + a.revision];
  if (a.revision > 1 && a.status === "proposed") {
    const previous = a.history.findLast(h => h.startsAt !== a.startsAt);
    if (previous?.startsAt !== undefined) parts.push("原定第" + (Math.floor(previous.startsAt / 1440) + 1) + "天" + formatClock(previous.startsAt));
    parts.push("改期后需重新确认，旧版同意不沿用");
  }
  if (field) {
    const plots = projectResources(world).plots.filter(p => field.plotIds.includes(p.id));
    const future = Math.floor(a.startsAt / 1440) > Math.floor(world.time / 1440);
    const item = a.objectives[0]?.item;
    const left = available(plots, field.task, future, item).length;
    const water = field.task === "water" && !future ? waterStatus(world,field.plotIds,viewer,a,plots.filter(p => matchesCropOrItem(p.crop?.id ?? "",item))) : undefined;
    const work = water ? water.text
      : (future ? "预计可做" : "当前可做") + left + "格";
    parts.push(field.label + verbs[field.task] + work + "，实际/约定：" + progress(world,a),
      "可分头做，只计时段内开始且完成的动作；留意搭档份额，也可代劳");
  }
  if (bot && (field || a.kind !== "labor" && a.kind !== "handoff")) {
    const meal = mealAtTable(world, a, bot.id);
    if (meal) return [...parts, meal].join("；");
    const free = freeAfter(world, bot.id);
    if (free > world.time) parts.push("已安排动作到" + formatClock(free) + (free > (field ? a.endsAt : a.startsAt) ? "，时间冲突，可协商改期" : ""));
    const path = route(residentPosition(world, bot), a.position,{heritage:world.townProjects.heritage});
    if (path) {
      const walk = routeMinutes(path);
      const arrival = Math.max(world.time, free) + walk;
      parts.push("距结束还有" + Math.max(0,a.endsAt-world.time) + "分钟，按现有安排预计" + formatClock(arrival) + "到达");
      if (arrival >= a.endsAt && (a.status === "proposed" || a.status === "accepted"))
        parts.push("预计赶不上，可用 shared_activity(action=reschedule,id=" + a.id + ",revision=" + a.revision + ",when=新时间) 另约");
      const depart = a.startsAt - walk - 5;
      parts.push("从现在的位置步行约" + walk + "分钟，" + (depart > world.time ? "建议" + formatClock(depart) + "出发" : "已到建议出发时间"));
    } else parts.push("当前找不到路线，可协商改地点");
  }
  return parts.join("；");
}

function outcome(world: GameWorld, a: SharedActivity, status: SharedActivityStatus) {
  if (status !== "completed" && status !== "missed" && status !== "cancelled") return;
  const f = a.fieldWork;
  if (f) {
    if (status === "cancelled" && !a.history.some(h => h.status === "active")) return;
    const total = a.objectives.reduce((n,o) => n + o.count, 0);
    const actual = Object.values(f.contributions).reduce((n,v) => n + v, 0);
    const helpers = a.objectives.filter(o => (f.contributions[o.botId] ?? 0) > o.count)
      .map(o => world.bots.get(o.botId)?.name ?? o.botId);
    const plots = projectResources(world).plots.filter(p => f.plotIds.includes(p.id) && p.crop && matchesCropOrItem(p.crop.id,a.objectives[0]?.item));
    const rain = f.task === "water" && world.weather.type === "rain" && plots.length &&
      plots.every(p => p.map !== "farm_greenhouse" && p.wateredToday);
    const fact = status === "completed" ? (a.togetherAt === undefined ? "分头完成（未记录同场）" : "共同完成")
      : actual >= total ? "约定工作量已完成，" + helpers.join("、") + "代劳，未按原分工完成"
      : rain ? "雨天田地已湿，无需再浇" : actual ? "部分完成" : "未记录有效劳动";
    return (status === "cancelled" ? "已取消，" : "") + f.label + verbs[f.task] + "：" + fact + "；" + progress(world,a);
  }
  if (status !== "missed" || a.kind === "expedition") return;
  const names = a.participants.filter(id => a.arrivedAt[id] !== undefined).map(id => world.bots.get(id)?.name ?? id);
  if (a.kind === "labor") return a.objectives.some(o => o.done) ? "部分完成：" + progress(world,a) : undefined;
  if (a.togetherAt !== undefined) return "曾同场，未全部完成";
  if (names.length) return names.join("、") + "曾到场，未记录全员碰面";
}

function statusText(activity: SharedActivity, status: SharedActivityStatus): string {
  if (activity.outcomeSummary) return `「${activity.title}」${activity.outcomeSummary}`;
  if (status === "expired") {
    return activity.closeReason === "unscheduled"
      ? `「${activity.title}」全员已同意但逾期未排期`
      : `「${activity.title}」邀约到期，无人确认`;
  }
  return `「${activity.title}」${label[status]}`;
}

export function sharedActivitiesFor(world: GameWorld, viewerId?: string) {
  return (world.townLife.sharedActivities ?? []).filter((activity) => !viewerId || activity.participants.includes(viewerId))
    .map((activity) => ({
      id: activity.id, revision: activity.revision, title: activity.title, kind: activity.kind, proposerId: activity.proposerId,
      ...(activity.watchTogether ? {watch_together:true} : {}),
      guidance: guidance(world, activity, viewerId), outcomeSummary: activity.outcomeSummary,
      participants: [...activity.participants], status: activity.status,
      ...(activity.closeReason ? { closeReason: activity.closeReason } : {}),
      position: { ...activity.position },
      startsAt: activity.startsAt, endsAt: activity.endsAt, arrivedAt: { ...activity.arrivedAt }, objectives: structuredClone(activity.objectives),
      ...(activity.expedition ? { expedition: structuredClone(activity.expedition) } : {}),
      ...(activity.outcomeDetails?.length ? { outcomeDetails: structuredClone(activity.outcomeDetails) } : {}),
      responses: Object.fromEntries(Object.entries(activity.responses).map(([id, response]) => [id,
        { status: response.status, at: response.at, ...(id === viewerId && response.reason ? { reason: response.reason } : {}) }])),
      history: activity.history.map(({ reason, ...entry }) => ({ ...entry,
        ...(entry.byId === viewerId && reason ? { reason } : {}) })),
    }));
}

function transition(world: GameWorld, activity: SharedActivity, status: SharedActivityStatus, byId?: string, reason?: string) {
  activity.status = status;
  if (status==="completed" || status==="cancelled" || status==="declined") releaseSeek(world,activity);
  if (status === "declined") activity.closeReason = "declined";
  else if (status === "cancelled") activity.closeReason = "cancelled";
  else if (status === "missed") activity.closeReason = "missed";
  else if (status === "proposed" || status === "accepted" || status === "scheduled" || status === "active" || status === "completed") {
    delete activity.closeReason;
  }
  activity.history.push({ at: world.time, status, byId, ...(reason ? { reason } : {}),
    startsAt: activity.startsAt, endsAt: activity.endsAt });
  const summary = outcome(world, activity, status);
  if (summary) activity.outcomeSummary = summary;
  recordActivityOutcome(world, activity);
  const text = statusText(activity, status);
  world.pushEvent({ type: `shared_activity_${status}`, category: "emotion", baseScore: status === "completed" ? 55 : 25, text,
    focus: { position: { ...activity.position }, label: activity.title }, subjectId: `activity:${activity.id}` });
  for (const id of activity.participants) {
    const bot = world.bots.get(id);
    if (bot) remember(bot, world.time, `${text}${id === byId && reason ? `：${reason}` : ""}`, status === "completed" ? 8 : 5);
    if (bot && activity.autoSchedule) {
      const key = "activity:" + activity.id;
      const entry = bot.commitments.find(c => c.id === key);
      if (status === "scheduled" && !entry) {
        const others = activity.participants.filter(peer => peer !== id);
        bot.commitments.push({ id: key, withId: others[0]!, withName: others.map(peer => world.bots.get(peer)?.name).join("、"),
          createdDay: world.day, done: false, text: activity.title,
          dueDay: world.day + Math.floor((activity.startsAt - world.time + (world.time % MINUTES_PER_DAY) - DAY_START) / MINUTES_PER_DAY) });
      } else if (entry && status === "completed") entry.done = true;
      else if (entry && status !== "active" && status !== "scheduled") bot.commitments.splice(bot.commitments.indexOf(entry), 1);
    }
  }
  if (status === "proposed") {
    clearActivityNotices(world, activity.id);
    for (const id of activity.participants) {
      if (activity.responses[id]?.status === "pending") {
        deliverActivityNotice(world, activity, id, "invite");
      }
    }
  } else if (status === "accepted") {
    clearActivityNotices(world, activity.id);
    if (!activity.autoSchedule) deliverActivityNotice(world, activity, activity.proposerId, "ready_to_schedule");
  } else {
    clearActivityNotices(world, activity.id);
  }
  world.discardAllPrefetches();
  scheduleActivity(world, activity);
}

function offsite(o: Objective) {
  return ["store","take"].includes(o.action) || (o.item === "金币" && o.target !== "hand");
}

export function meetingDeparture(world: GameWorld, bot: Bot, at: number) {
  const meeting = world.townLife.sharedActivities?.filter(a =>
    a.status === "scheduled" && a.startsAt > at && a.participants.includes(bot.id) &&
    (a.kind !== "labor" || a.fieldWork !== undefined) && !(a.kind === "handoff" && a.objectives.every(offsite)))
    .sort((a,b) => a.startsAt - b.startsAt)[0];
  if (!meeting) return Infinity;
  const path = route(bot.position, meeting.position,{heritage:world.townProjects.heritage});
  return meeting.startsAt - (path ? routeMinutes(path) : 0) - 5;
}

function hasMeetObjective(activity: SharedActivity): boolean {
  return !activity.watchTogether && (activity.kind === "gathering" || activity.objectives.some((o) => o.action === "meet"));
}

// Allow a cast already in progress to finish after walking onto the pier.
// Keep the promised time unchanged; no credit for new casts after closing.
function finishingCast(activity: SharedActivity, id: string, a: Action) {
  return activity.kind === "fishing" && activity.participants.includes(id) &&
    a.type === "fish" && !a.interrupted && a.startedAt >= activity.startsAt &&
    a.startedAt < activity.endsAt && a.until > activity.endsAt && a.until <= activity.endsAt + 5;
}

function scheduleActivity(world: GameWorld, activity: SharedActivity) {
  world.queue = world.queue.filter((event) => !("activityId" in event && event.activityId === activity.id));
  if (closed.has(activity.status) || activity.status === "declined") return;
  world.schedule({ type: "shared_activity_end", at: Math.max(world.time, activity.endsAt), activityId: activity.id, revision: activity.revision });
  if (activity.status === "scheduled") {
    world.schedule({ type: "shared_activity_start", at: Math.max(world.time, activity.startsAt), activityId: activity.id, revision: activity.revision });
  }
  if (activity.status === "active" && hasMeetObjective(activity) && world.time < activity.endsAt) {
    world.schedule({ type: "shared_activity_check", at: Math.min(activity.endsAt, world.time + 1), activityId: activity.id, revision: activity.revision });
  }
}

export function restoreSharedActivities(world: GameWorld): void {
  for (const activity of world.townLife.sharedActivities ?? []) scheduleActivity(world, activity);
  for (const notice of world.townLife.activityInbox ?? []) world.residentSocial.schedule(notice.botId);
}

function place(world:GameWorld,value: unknown): Position | undefined {
  if (!value || typeof value !== "object") return;
  const p = value as Position;
  if (typeof p.map !== "string" || !Number.isSafeInteger(p.x) || !Number.isSafeInteger(p.y) || !isWalkableCell(p,{heritage:world.townProjects.heritage})) return;
  return { map: p.map, x: p.x, y: p.y };
}

function times(world: GameWorld, start: unknown, end: unknown): start is number {
  return typeof start === "number" && typeof end === "number" && Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start >= world.time && end - start >= 5 && end - start <= 1440 && start <= world.time + 28 * 1440;
}

const VALID_KINDS = new Set<SharedActivity["kind"]>(["labor", "handoff", "gathering", "meal", "fishing", "care", "expedition"]);
const ALLOWED_ACTIONS: Record<SharedActivity["kind"], readonly Objective["action"][]> = {
  labor: ["buy", "water", "harvest", "plant", "forage", "craft"],
  handoff: ["give", "receive", "store", "take"],
  gathering: ["meet"],
  meal: ["eat", "give", "receive"],
  fishing: ["fish"],
  care: ["meet", "give", "receive"],
  expedition: ["delve"],
};

function hasRecentDisclosure(world: GameWorld, proposerId: string, peerId: string): boolean {
  const dayStart = (world.day - 1) * MINUTES_PER_DAY + DAY_START;
  return world.townLife.threads.some(
    (thread) =>
      thread.participants.includes(proposerId) &&
      thread.participants.includes(peerId) &&
      thread.turns.some((turn) => turn.speakerId === peerId && turn.at >= dayStart && turn.at <= world.time),
  );
}

function objectives(
  value: unknown,
  kind: SharedActivity["kind"],
  participants: string[],
  expedition?: { site: "mine" | "world_tree"; floor: number },
): Objective[] | undefined {
  if (kind === "gathering") return participants.map((botId) => ({ botId, action: "meet", count: 1, done: 0, evidence: [] }));
  if (value === undefined) {
    if (kind === "meal") return participants.map((botId) => ({ botId, action: "eat", count: 1, done: 0, evidence: [] }));
    if (kind === "fishing") return participants.map((botId) => ({ botId, action: "fish", count: 1, done: 0, evidence: [] }));
    if (kind === "care") return participants.map((botId) => ({ botId, action: "meet", count: 1, done: 0, evidence: [] }));
    if (kind === "expedition" && expedition) {
      const target = expedition.site === "mine" ? `mine_floor_${expedition.floor}` : `world_tree_floor_${expedition.floor}`;
      return participants.map((botId) => ({ botId, action: "delve", target, count: 1, done: 0, evidence: [] }));
    }
    return undefined;
  }
  if (!Array.isArray(value) || !value.length || value.length > 24) return;
  const allowed = ALLOWED_ACTIONS[kind];
  const result: Objective[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return;
    const o = raw as Record<string, unknown>;
    if (typeof o.bot_id !== "string" || !participants.includes(o.bot_id) || typeof o.action !== "string" ||
      !allowed.includes(o.action as Objective["action"]) ||
      !Number.isSafeInteger(o.count) || (o.count as number) < 1 || (o.count as number) > 999) return;
    if (o.item !== undefined && (typeof o.item !== "string" || !o.item.trim() || o.item.length > 80)) return;
    if (o.target !== undefined && (typeof o.target !== "string" || !o.target.trim() || o.target.length > 80)) return;
    const isTransfer = ["give", "receive", "store", "take"].includes(o.action);
    if (isTransfer && (typeof o.item !== "string" || typeof o.with_id !== "string" ||
      !participants.includes(o.with_id) || o.with_id === o.bot_id)) return;
    result.push({ botId: o.bot_id, action: o.action as Objective["action"], count: o.count as number, done: 0, evidence: [],
      ...(typeof o.item === "string" ? { item: o.item.trim() } : {}),
      ...(typeof o.target === "string" ? { target: o.target.trim() } : {}),
      ...(typeof o.with_id === "string" ? { withId: o.with_id } : {}) });
  }
  if (participants.some((id) => !result.some((o) => o.botId === id))) return;
  if (kind === "meal" && participants.some((id) => !result.some((o) => o.botId === id && o.action === "eat"))) return;
  if (kind === "fishing" && participants.some((id) => !result.some((o) => o.botId === id && o.action === "fish"))) return;
  if (kind === "expedition" && participants.some((id) => !result.some((o) => o.botId === id && o.action === "delve"))) return;
  const signatures = result.map((o) => JSON.stringify([o.botId, o.action, o.item, o.target, o.withId]));
  if (new Set(signatures).size !== signatures.length) return;
  const pairAction: Record<string, string> = { give: "receive", receive: "give", store: "take", take: "store" };
  if (result.some((o) => pairAction[o.action] && !result.some((other) => other.botId === o.withId && other.withId === o.botId &&
    other.item === o.item && other.count === o.count && other.action === pairAction[o.action]))) return;
  return result;
}

export function commandSharedActivity(world: GameWorld, bot: Bot, args: Record<string, unknown>, deferred = false): { ok: boolean; error?: string; activities?: ReturnType<typeof sharedActivitiesFor> } {
  const fail = (error: string) => ({ ok: false, error });
  if(args.action==="propose"&&args.kind==="expedition"){
    if(args.site==="world_tree"||args.site==="世界树")return fail("世界树已改为共享的年轮之梦，请到树下入梦");
    if(args.floor!==undefined)return fail("矿洞已改为入口集合，请省略 floor，碰面后用 mine(zone='shallow') 查看路线");
    args={...args,kind:"gathering",position:{...MINE_ENTRANCE_POS},place:undefined,
      title:args.title??"矿洞入口集合",objectives:undefined};
  }
  const simple = deferred || args.when !== undefined || args.with !== undefined || args.place !== undefined ||
    (args.action === "propose" && args.starts_at === undefined);
  if (simple && (args.action === "propose" || args.action === "reschedule")) {
    args = { ...args };
    if (args.when !== undefined) {
      const m = /^(今天|明天)([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(args.when));
      if (!m) return fail("时间请写今天12:00或明天08:00");
      args.starts_at = world.time - (world.time % MINUTES_PER_DAY) + (m[1] === "明天" ? 1440 : 0) + Number(m[2])*60 + Number(m[3]);
    }
    args.starts_at ??= world.time + 30;
    const prior = args.action === "reschedule" ? world.townLife.sharedActivities?.find(a => a.id === args.id) : undefined;
    if (prior && typeof args.starts_at === "number") args.ends_at ??= args.starts_at + (prior.endsAt - prior.startsAt);
    if (typeof args.starts_at === "number") args.ends_at ??= args.starts_at + (args.kind === "gathering" ? 30 : 60);
    if (args.place !== undefined) {
      const room = Object.values(INTERIORS).find(r => r.name === args.place || r.id === args.place);
      const spot = FISHING_SPOTS.find(s => s.name === args.place || s.id === args.place);
      const field = typeof args.place === "string" ? resolveFieldPlots(world, bot, args.place) : null;
      if (room) args.position = { map: room.id, ...room.spots.guest };
      else if (spot) args.position = { map: spot.map, x: spot.x, y: spot.y };
      else if (field?.plots.length) {
        const first = field.plots[0]!;
        args.position = first.map === "farm_greenhouse" ? { ...FARM_GREENHOUSE_POS } : { map: first.map ?? "farm", x: first.x, y: first.y };
      }
      else return fail("请填写室内地点、钓点全名或田号/田名；其他地点留空默认当前位置，或用 position 指定英文地图 ID 与整数坐标（如 map:'farm'）");
    }
    if (args.action === "propose") {
      args.title ??= String(args.reason || "一起碰面").slice(0,80);
      const peers = args.participants ?? args.with ?? (world.bots.size === 2 ? [...world.bots.keys()] : []);
      if (Array.isArray(peers)) args.participants = peers.map(key => {
        if (world.bots.has(key)) return key;
        const matches = [...world.bots.values()].filter(b => b.name === key);
        return matches.length === 1 ? matches[0].id : undefined;
      });
      args.position ??= residentPosition(world, bot);
    }
  }
  if (args.action === "list") return { ok: true, activities: sharedActivitiesFor(world, bot.id) };
  const reason = args.reason;
  if (reason !== undefined && (typeof reason !== "string" || reason.length > 240)) return fail("原因须是 240 字以内的文字");
  if (args.action === "propose") {
    const all = world.townLife.sharedActivities ?? [];
    if (all.filter((a) => !closed.has(a.status)).length >= 24) return fail("尚未结束的共同活动过多，请先处理已有约定");
    if (typeof args.title !== "string" || !args.title.trim() || args.title.length > 80) return fail("请给活动写一个 1–80 字标题");
    if (!VALID_KINDS.has(args.kind as SharedActivity["kind"])) return fail("活动类型须为 labor、handoff、gathering、meal、fishing、care 或 expedition");
    if (!Array.isArray(args.participants) || args.participants.some((id) => typeof id !== "string" || !world.bots.has(id))) return fail("参与者须使用真实居民 ID");
    const participants = [...new Set([bot.id, ...args.participants as string[]])];
    if (participants.length < 2) return fail("共同活动至少需要两位居民");
    let title = args.title.trim();
    const kind = args.kind as SharedActivity["kind"];
    if (kind === "expedition" && participants.length > 4) return fail("结伴探险小队人数须为 2–4 人");
    const source = residentPosition(world, bot);
    if (residentSocialMode(world, bot) === "sleep") return fail("请在清醒时提出邀请");
    const unreachable = participants.some((id) => {
      if (id === bot.id) return false;
      const peer = world.bots.get(id)!;
      if (canHear(world, source, peer, world.time)) return false;
      if (kind === "care" && hasRecentDisclosure(world, bot.id, id)) return false;
      return true;
    });
    if (unreachable && (!simple || kind === "care")) {
      return fail(kind === "care" ? "提出关怀请基于现场观察，或对方今日曾向你求助/告知" : "请在参与者都能听见的现场提出邀请");
    }
    let rawPos = args.position;
    if (args.watch_together === true) {
      if (kind !== "gathering" || participants.length > 3) return fail("共看电视请约两到三人的小聚");
      rawPos = {map:"house",x:7,y:3};
      if (title === "一起碰面") title = "一起看电视";
    }
    if(kind==="gathering"){
      rawPos ??= bot.position;
      const start = args.starts_at ?? world.time+30;
      args = {...args, starts_at:start, ends_at:args.ends_at ?? (typeof start==="number"?start+30:undefined)};
    }
    let fieldWork: Field | undefined;
    if (args.field !== undefined) {
      const task = args.task;
      if (kind !== "labor" || typeof task !== "string" || !["water","plant","harvest"].includes(task) || args.objectives !== undefined)
        return fail("field 须配 labor 和 task=water/plant/harvest，不与 objectives 混用");
      if (typeof args.field !== "string" || !args.field.trim()) return fail("请填写田号或田名");
      const field = resolveFieldPlots(world, bot, args.field);
      if (!field?.plots.length) return fail("请用田号或完整田名指定合作田块");
      fieldWork = { label: field.label, task: task as Field["task"], plotIds: field.plots.map(p => p.id), contributions: {} };
      const future = Number(args.starts_at) >= (Math.floor(world.time / 1440) + 1) * 1440;
      const todo = available(field.plots, fieldWork.task, future, typeof args.item === "string" ? args.item : undefined);
      if (args.peer_count !== undefined && args.count === undefined) return fail("请同时指定自己 count 与搭档 peer_count");
      if (args.count === undefined && todo.length < participants.length)
        return fail(field.label + "预计只有" + todo.length + "格可做，不够均分；可另选田块或明确未来分工");
      const n = participants.length;
      const split = participants.map((bot_id,i) => ({ bot_id, action: task, item: args.item,
        count: (i ? args.peer_count ?? args.count : args.count) ?? Math.floor(todo.length/n) + Number(i < todo.length % n) }));
      if (!future && split.reduce<number>((sum,o) => sum + Number(o.count),0) > todo.length)
        return fail(field.label + "当前仅有" + todo.length + "格可做，请减少数量或省略数量均分");
      args = { ...args, objectives: split };
      const first = todo[0] ?? field.plots[0]!;
      rawPos = first.map === "farm_greenhouse" ? FARM_GREENHOUSE_POS : { map:first.map ?? "farm", x:first.x, y:first.y };
      if (title === "一起碰面") title = field.label + "一起" + verbs[fieldWork.task];
    } else if (kind === "labor" && args.task && !args.objectives) return fail("请指定 field 或逐人填写 objectives");
    const position = place(world,rawPos);
    if (!position) return fail("约定地点须是开放地图上的可行走整数坐标（map 用英文 ID 如 farm/town/beach/mountain/forest，或省略位置默认当前所在处）");
    if (!times(world, args.starts_at, args.ends_at)) return fail("开始不得早于现在，结束须在开始后 5–1440 分钟内，且只能预约未来 28 天");
    const tasks = objectives(args.objectives, kind, participants);
    if (!tasks) return fail("每位参与者须有有效分工；共餐须每人含进食、结伴垂钓须每人含垂钓、探险须每人含下井、交接须配对");
    const activity: SharedActivity = { id: randomUUID(), revision: 1, title, kind, proposerId: bot.id, participants, autoSchedule: simple,
      responses: Object.fromEntries(participants.map((id) => [id, { status: id === bot.id ? "accepted" : "pending", ...(id === bot.id ? { at: world.time } : {}) }])),
      status: "proposed", position, startsAt: args.starts_at, endsAt: args.ends_at as number, arrivedAt: {}, objectives: tasks, history: [],
      ...(fieldWork ? { fieldWork } : {}),
      ...(args.watch_together === true ? {watchTogether:true} : {}),
    };
    if (simple && all.some(a => a.autoSchedule && a.status === "proposed" && a.proposerId === bot.id &&
        a.title === title && a.kind === kind && a.startsAt === activity.startsAt && a.endsAt === activity.endsAt &&
        a.position.map === position.map && a.position.x === position.x && a.position.y === position.y &&
        a.participants.length === participants.length && participants.every(id => a.participants.includes(id)) &&
        JSON.stringify(a.objectives) === JSON.stringify(tasks))) {
      return { ok: true, activities: sharedActivitiesFor(world, bot.id) };
    }
    const list = (world.townLife.sharedActivities ??= []);
    list.push(activity);
    // 定期裁剪已结束的历史共同活动，保留全部未结束活动及最近 24 条历史归档
    const closedItems = list.filter((a) => closed.has(a.status));
    if (closedItems.length > 24) {
      const drop = new Set(closedItems.slice(0, closedItems.length - 24).map((a) => a.id));
      world.townLife.sharedActivities = list.filter((a) => !drop.has(a.id));
    }
    transition(world, activity, "proposed", bot.id);
    return { ok: true, activities: sharedActivitiesFor(world, bot.id) };
  }
  const activity = world.townLife.sharedActivities?.find((entry) => entry.id === args.id);
  if (!activity || !activity.participants.includes(bot.id)) return fail("没有你参与的这项活动");
  if (args.revision !== activity.revision) return fail("约定已经变化，请 list 后按当前 revision 重新表态");
  if (closed.has(activity.status) || world.time >= activity.endsAt) return fail("这项约定已经结束，请用 propose 另发新邀请");
  if (args.action === "accept" || args.action === "decline") {
    if (!["proposed", "accepted", "declined"].includes(activity.status)) return fail("已排期的活动须先改期或取消，不能覆盖原确认");
    if (activity.status === "declined") return fail("该版约定已被婉拒，如需重新协商请先改期（reschedule）开启新修订");
    activity.responses[bot.id] = { status: args.action === "accept" ? "accepted" : "declined", at: world.time,
      ...(reason ? { reason: reason as string } : {}) };
    clearActivityNotices(world, activity.id, bot.id);
    const responses = Object.values(activity.responses);
    const nextStatus: SharedActivityStatus = responses.some((r) => r.status === "declined")
      ? "declined"
      : responses.every((r) => r.status === "accepted")
        ? "accepted"
        : "proposed";
    transition(world, activity, nextStatus, bot.id, reason as string | undefined);
    if (nextStatus === "accepted" && activity.autoSchedule) {
      const result = commandSharedActivity(world, world.bots.get(activity.proposerId)!,
        { action: "schedule", id: activity.id, revision: activity.revision });
      if (!result.ok) {
        for (const id of activity.participants) remember(world.bots.get(id)!, world.time,
          activity.title + "已同意但未排期：" + result.error, 7);
        deliverActivityNotice(world, activity, activity.proposerId, "ready_to_schedule");
      }
      return result;
    }
  } else if (args.action === "cancel") {
    transition(world, activity, "cancelled", bot.id, reason as string | undefined);
  } else if (args.action === "reschedule") {
    if (activity.status === "active") return fail("活动已经开始，请取消后另发邀请，不能把旧进度转进新约定");
    const position = args.position === undefined ? activity.position : place(world,args.position);
    if (!position || !times(world, args.starts_at, args.ends_at)) return fail("新的时间地点无效");
    if (activity.fieldWork && (args.position !== undefined || args.field !== undefined || args.task !== undefined || args.count !== undefined || args.peer_count !== undefined)) return fail("换田请取消后重新约定分工，改时间只填 when");
    activity.revision++;
    activity.startsAt = args.starts_at as number;
    activity.endsAt = args.ends_at as number;
    activity.position = position;
    activity.arrivedAt = {};
    delete activity.leisureSpans;
    activity.responses = Object.fromEntries(activity.participants.map((id) => [id,
      { status: id === bot.id ? "accepted" : "pending", ...(id === bot.id ? { at: world.time } : {}) }]));
    transition(world, activity, "proposed", bot.id, reason as string | undefined);
  } else if (args.action === "schedule") {
    if (bot.id !== activity.proposerId) return fail("由发起人落实排期");
    if (activity.autoSchedule && activity.status === "scheduled") return { ok: true, activities: sharedActivitiesFor(world, bot.id) };
    if (activity.status !== "accepted") return fail("须全员确认同一版约定才能排期");
    if (activity.autoSchedule && activity.kind !== "labor" && !(activity.kind === "handoff" &&
        activity.objectives.every(offsite))) {
      for (const id of activity.participants) {
        const member = world.bots.get(id)!;
        const free = freeAfter(world,id);
        const path = route(member.position, activity.position,{heritage:world.townProjects.heritage});
        if (!path || free + routeMinutes(path) > activity.startsAt) return fail(member.name + "按现有行动和路程无法准时到场，请改期");
      }
    }
    if (activity.fieldWork) {
      const field = activity.fieldWork;
      for (const id of activity.participants) {
        const free = freeAfter(world,id);
        if (free >= activity.endsAt) return fail(world.bots.get(id)!.name + "已安排到" + formatClock(free) + "，没有时间完成" + field.label + "分工，请改期");
      }
    }
    const conflict = world.townLife.sharedActivities?.find((a) => a.id !== activity.id && ["scheduled", "active"].includes(a.status) &&
      a.startsAt < activity.endsAt && activity.startsAt < a.endsAt && a.participants.some((id) => activity.participants.includes(id)));
    if (conflict) return fail("有参与者在同一时段已有约定，请先协调改期");
    transition(world, activity, "scheduled", bot.id);
    for (const id of activity.participants) {
      const member = world.bots.get(id)!;
      const wake = world.queue.find(e => e.type === "wakeup" && e.bot === id);
      if (wake?.type !== "wakeup" || member.asleep) continue;
      const departure = meetingDeparture(world, member, world.time);
      const safeAt = world.queue.reduce((at, e) => e.type === "action_done" && e.bot === id
        ? Math.max(at, e.at) : at, Math.max(world.time + 1, departure));
      if (safeAt >= wake.at) continue;
      world.cancelWakeups(id);
      member.nextWakeAt = safeAt;
      world.schedule({ ...wake, at: safeAt });
    }
  } else return fail("可用 action：list、propose、accept、decline、schedule、reschedule、cancel");
  return { ok: true, activities: sharedActivitiesFor(world, bot.id) };
}

function credit(objective: Objective, key: string, at: number, count: number) {
  if (count <= 0 || objective.evidence.some((e) => e.key === key)) return;
  const actual = Math.min(count, objective.count - objective.done);
  if (actual <= 0) return;
  objective.done += actual;
  objective.evidence.push({ key, at, count: actual });
}

function complete(world: GameWorld, activity: SharedActivity) {
  if (activity.status !== "active" || !activity.objectives.every(o => o.done >= o.count)) return;
  if (activity.kind === "meal" && activity.sharedMealAt === undefined) return;
  if (activity.kind === "fishing") {
    const spans = activity.fishingSpans ?? [];
    if (!spans.some(({start}) => activity.participants.every(id =>
      spans.some(s => s.botId === id && s.start <= start && start < s.end)))) return;
  }
  transition(world, activity, "completed");
}

function arrival(world: GameWorld, activity: SharedActivity): boolean {
  let together = true;
  for (const id of activity.participants) {
    const here = atMeeting(world, activity, id);
    if (here && activity.arrivedAt[id] === undefined) {
      activity.arrivedAt[id] = world.time;
      if (!activity.fieldWork) recordActivityArrival(world, activity, id);
    } else if (!here) together = false;
  }
  if (together) activity.togetherAt ??= world.time;
  if (together) releaseSeek(world,activity);
  return together;
}

function releaseSeek(world:GameWorld, activity?:SharedActivity, pair?:Set<string>) {
  for (const event of [...world.queue]) {
    if (event.type!=="action_done" || event.action.type!=="idle" || event.action.interrupted ||
        event.action.startedAt>world.time || event.at<=world.time) continue;
    const seek=event.action.interaction;
    if (seek?.kind!=="resident-seek" || !seek.waiting || seek.activityId!==activity?.id ||
        (seek.revision!==undefined && seek.revision!==activity?.revision)) continue;
    const participants=pair ?? new Set(activity?.participants);
    if (!participants.has(event.bot) || !participants.has(seek.residentId)) continue;
    if (!activity || !["completed","cancelled","declined","missed"].includes(activity.status)) seek.foundAt=world.time;
    event.action.until=world.time;
    world.queue=world.queue.filter(e=>e!==event);
    world.schedule({...event,at:world.time});
    const member=world.bots.get(event.bot);
    if (!member || world.queue.some(e=>e.type==="action_done" && e.bot===event.bot && e.at>world.time)) continue;
    const wake=world.queue.find(e=>e.type==="wakeup" && e.bot===event.bot);
    if (wake?.type!=="wakeup" || wake.at<=world.time) continue;
    world.cancelWakeups(event.bot);
    member.nextWakeAt=world.time;
    world.schedule({...wake,at:world.time});
  }
}

export function observeBroadcast(world: GameWorld, from: number) {
  for (const a of world.townLife.sharedActivities ?? []) {
    if (!a.watchTogether || a.status !== "active") continue;
    const start = Math.max(from,a.startsAt);
    if (Math.min(world.time,a.endsAt) < start+1) continue;
    const episodes = a.participants.map(id=>{
      const action = world.bots.get(id)?.currentAction;
      if (!action || Math.min(action.until,Number(action.args?.tvUntil)) < start+1) return;
      return currentBroadcast(action,start)?.id;
    });
    if (!episodes[0] || !episodes.every(id=>id===episodes[0])) continue;
    a.togetherAt ??= start;
    for (const o of a.objectives) credit(o,"tv:"+episodes[0]+":"+start,start+1,1);
    complete(world,a);
  }
}

export function creditPayment(world: GameWorld, from: Bot, to: Bot, amount: number, id: string,
  method: "hand" | "remote", activityId?: string, revision?: number) {
  if (!activityId || !revision) return;
  const a = world.townLife.sharedActivities?.find(x => x.id === activityId && x.revision === revision);
  if (!a || a.kind !== "handoff" || a.status !== "active" || world.time < a.startsAt || world.time >= a.endsAt) return;
  const debit = a.objectives.find(o => o.action === "give" && o.item === "金币" &&
    o.botId === from.id && o.withId === to.id && o.count === amount && !o.done);
  const creditTo = a.objectives.find(o => o.action === "receive" && o.item === "金币" &&
    o.botId === to.id && o.withId === from.id && o.count === amount && !o.done);
  if (!debit || !creditTo) return;
  if ([debit,creditTo].some(o => o.target === "hand") &&
      (method !== "hand" || !atMeeting(world,a,from.id) || !atMeeting(world,a,to.id))) return;
  if (method === "hand") arrival(world,a);
  for (const o of [debit,creditTo]) credit(o, "payment:" + from.id + ":" + id, world.time, amount);
  complete(world,a);
}

export function recordInPersonExchange(world: GameWorld, sender: Bot, recipient: Bot, id: string) {
  const pair = new Set([sender.id, recipient.id]);
  const meeting = world.townLife.sharedActivities?.find(a => a.status === "active" && hasMeetObjective(a) &&
    a.startsAt <= world.time && world.time < a.endsAt && a.participants.length === 2 &&
    a.participants.every(member => pair.has(member) && atMeeting(world, a, member)));
  releaseSeek(world,undefined,pair);
  if (!meeting || !hasMeetObjective(meeting)) return;
  arrival(world, meeting);
  for (const objective of meeting.objectives) {
    if (objective.action === "meet") credit(objective, "exchange:" + id, world.time, 1);
  }
  complete(world, meeting);
}

export function advanceSharedActivity(world: GameWorld, event: Boundary): void {
  const activity = world.townLife.sharedActivities?.find((a) => a.id === event.activityId);
  if (!activity || activity.revision !== event.revision || closed.has(activity.status)) return;
  if (activity.status === "declined") {
    world.queue = world.queue.filter((ev) => !("activityId" in ev && ev.activityId === activity.id));
    return;
  }
  if (event.type === "shared_activity_start" && activity.status === "scheduled") transition(world, activity, "active");
  if (activity.status === "active") {
    const together = arrival(world, activity);
    if (hasMeetObjective(activity)) {
      if (!together) delete activity.gatherSince;
      else {
        activity.gatherSince ??= world.time;
        if (world.time - activity.gatherSince >= 5) {
          for (const o of activity.objectives) {
            if (o.action === "meet") credit(o, `meet:${activity.revision}:${activity.gatherSince}`, world.time, 1);
          }
          complete(world, activity);
        }
      }
    }
  }
  if (event.type === "shared_activity_end" && !closed.has(activity.status)) {
    if (activity.status === "active" && activity.kind === "fishing") {
      let finish = world.time;
      for (const e of world.queue) {
        if (e.type === "action_done" && finishingCast(activity, e.bot, e.action)) finish = Math.max(finish, e.at);
      }
      if (finish > world.time) {
        world.schedule({ ...event, at: finish });
        return;
      }
    }
    if (activity.status === "proposed") {
      activity.closeReason = "unconfirmed";
      transition(world, activity, "expired");
    } else if (activity.status === "accepted") {
      activity.closeReason = "unscheduled";
      transition(world, activity, "expired");
    } else {
      activity.closeReason = "missed";
      transition(world, activity, "missed");
    }
  } else scheduleActivity(world, activity);
}

function itemKey(item: Item) {
  return JSON.stringify([item.id, item.kind, item.name, item.quality ?? 0, item.ownerId ?? null, item.unitPrice ?? 0, !!item.nonSellable]);
}
function matches(item: Item, name?: string) { return !name || name === item.id || name === item.name; }

// Pools are private copies of the evidence; each physical unit can serve only one objective per role.
function allocateItems(pool: Item[], objective: Objective, need = objective.count - objective.done): Item[] {
  const allocated: Item[] = [];
  for (const item of pool) {
    if (need <= 0) break;
    if (item.count <= 0 || !matches(item, objective.item)) continue;
    const count = Math.min(need, item.count);
    allocated.push({ ...item, count });
    item.count -= count;
    need -= count;
  }
  return allocated;
}

function batchTakeIndex(activity: SharedActivity, batch: NonNullable<SharedActivity["chestBatches"]>[number]): number {
  // Legacy batches lost the objective's item spelling. Bind one stable match, never all aliases.
  return batch.takeObjectiveIndex ??= activity.objectives.findIndex((o) => o.action === "take" &&
    o.botId === batch.toId && o.withId === batch.fromId && matches(batch.item, o.item));
}

function matchesCropOrItem(cropId: string, query?: string): boolean {
  if (!query) return true;
  if (cropId === query) return true;
  const def = cropById(cropId);
  return def?.name === query || def?.seedName === query;
}

function recordOutcomeDetail(activity: SharedActivity, botId: string, at: number, action: string, summary: string): void {
  const details = (activity.outcomeDetails ??= []);
  details.push({ botId, at, action, summary });
  if (details.length > 32) details.splice(0, details.length - 32);
}

function recordSharedLeisure(world:GameWorld, bot:Bot, action:Action) {
  const a=world.townLife.sharedActivities?.find(entry=>entry.id===action.args?.gatheringId);
  if(!a || a.kind!=="gathering" || a.revision!==action.args?.revision ||
    !a.participants.includes(bot.id) || !action.position || !withinWalkingSteps(action.position,a.position,3) ||
    !["active","completed","missed"].includes(a.status)) return;
  const start=Math.max(action.startedAt,a.startsAt);
  const end=Math.min(world.time,action.until,a.endsAt);
  const label=action.args?.label;
  if(end<=start || typeof label!=="string")return;
  const change=typeof action.args?.changedAt==="number"?Math.max(start,Math.min(end,action.args.changedAt)):end;
  // 中断缩短同行时间，不改变已经走过的路段。
  const walkUntil=typeof action.args?.walkMinutes==="number"?action.startedAt+action.args.walkMinutes:action.until;
  const walk=action.path && {from:action.startedAt,until:walkUntil,path:action.path};
  recordLeisureSpan(world,a,bot,action.position,label,start,change,walk);
  if(change<end && action.target) recordLeisureSpan(world,a,bot,action.position,action.target,change,end);
}

type LeisureSpan=NonNullable<SharedActivity["leisureSpans"]>[number];

function leisurePoint(s:LeisureSpan,t:number){
  if(!s.walk)return s.position;
  const {from,until,path}=s.walk;
  return path[Math.floor((t-from)/(until-from)*(path.length-1))]??s.position;
}

function recordLeisureSpan(world:GameWorld,a:SharedActivity,bot:Bot,position:Position,activity:string,start:number,end:number,walk?:LeisureSpan["walk"]){
  if(end<=start)return;
  const spans=a.leisureSpans??=[];
  if(spans.some(s=>s.botId===bot.id && s.start===start))return;
  const span={botId:bot.id,start,end,activity,position,walk};
  for(const other of spans){
    if(other.botId===bot.id || other.activity!==activity)continue;
    const partner=world.bots.get(other.botId);
    if(!partner)continue;
    const from=Math.max(start,other.start), until=Math.min(end,other.end);
    let minutes=0;
    for(let t=from;t<until;t++)
      if(withinWalkingSteps(leisurePoint(span,t),leisurePoint(other,t),3))minutes++;
    if(minutes<1)continue;
    for(const [self,peer] of [[bot,partner],[partner,bot]] as const)
      remember(self,world.time,"和"+peer.name+"一起"+activity+"，共"+minutes+"分钟。",6);
  }
  spans.push(span);
}

export function observeSharedActivityAction(world: GameWorld, bot: Bot, action: Action): void {
  if(action.type==="leisure")recordSharedLeisure(world,bot,action);
  if (action.interrupted) return;
  const changes = (action.resourceChanges ?? []).filter((c) => c.committed && c.effectiveAt <= world.time);
  const key = JSON.stringify([bot.id, action.type, action.startedAt, action.until, action.target, changes.map((c) => c.order),
    action.interaction?.kind === "resident-gift" ? action.interaction.id : null]);

  // 全局证据池在活动循环外初始化一次，保证同一次物理动作结果在跨目标、跨活动间都不会重复记账。
  const gift = action.interaction?.kind === "resident-gift" && action.interaction.delivered ? action.interaction : undefined;
  const given = (gift?.items ?? []).map((i) => ({ ...i }));
  const received = given.map((i) => ({ ...i }));
  const gained = changes.flatMap((c) => c.bag ?? []).filter((i) => i.count > 0).map((i) => ({ ...i }));
  const gatheredItemsRaw = Array.isArray(action.args?.gatheredItems) ? (action.args!.gatheredItems as Item[]) : [];
  const foragedPool = action.type === "forage"
    ? (gatheredItemsRaw.length > 0 ? gatheredItemsRaw.map((i) => ({ ...i })) : gained.map((i) => ({ ...i })))
    : [];
  const consumed = changes.flatMap((c) => c.bag ?? []).filter((i) => i.count < 0).map((i) => ({ ...i, count: -i.count }));
  const stored = changes.flatMap((c) => c.chest ?? []).filter((i) => i.count > 0).map((i) => ({ ...i }));
  const watered = new Set(changes.flatMap((c) => c.plots ?? []).filter((p) => !p.before?.wateredToday && p.after?.wateredToday));
  const plantedPlots = new Set(changes.flatMap((c) => c.plots ?? []).filter((p) => !p.before?.crop && Boolean(p.after?.crop)));
  const timberSeedsUsed = action.type === "plant" && action.target === "plant_timber"
    ? consumed.map((i) => ({ ...i }))
    : [];
  const eatenPool = action.type === "eat" && !action.args?.isMedicine
    ? consumed.map((i) => ({ ...i }))
    : [];
  let craftLoadRemaining = action.type === "craft" && action.args?.action === "load" && consumed.length > 0 ? 1 : 0;
  let craftBuildRemaining = action.type === "craft" && action.args?.action === "make" && gained.length === 0 && consumed.length > 0 ? 1 : 0;
  let fishUnitsRemaining = action.type === "fish" ? 1 : 0;
  const actionPos = action.position ?? residentPosition(world, bot);

  for (const activity of world.townLife.sharedActivities ?? []) {
    if (activity.status !== "active" || (action.until > activity.endsAt && !finishingCast(activity, bot.id, action))) continue;
    if (activity.observed?.includes(key)) continue;
    (activity.observed ??= []).push(key);
    const together = arrival(world, activity);
    const before = activity.objectives.map((objective) => objective.done);
    const field = activity.fieldWork;
    let worked = 0;
    if (field && field.task === action.type && activity.participants.includes(bot.id) && action.startedAt >= activity.startsAt) {
      const own = activity.objectives.find(o => o.botId === bot.id)!;
      const ids = new Set<string>();
      for (const change of changes) for (const p of change.plots ?? []) {
        if (!field.plotIds.includes(p.id)) continue;
        const crop = field.task === "harvest" ? p.before?.crop : p.after?.crop;
        if (!crop || !matchesCropOrItem(crop.id, own.item)) continue;
        if (field.task === "water" && watered.delete(p)) ids.add(p.id);
        if (field.task === "plant" && plantedPlots.delete(p)) ids.add(p.id);
        if (field.task === "harvest" && crop.stage >= 4 && (!p.after?.crop || p.after.crop.stage < 4)) {
          // A harvest can yield multiple items but contributes one worked tile.
          const produce = change.bag?.find(i => i.count > 0);
          if (produce && allocateItems(gained, { ...own, item:produce.id }, produce.count).length) ids.add(p.id);
        }
      }
      if (ids.size) {
        worked = ids.size;
        field.contributions[bot.id] = (field.contributions[bot.id] ?? 0) + ids.size;
        credit(own,key,world.time,ids.size);
      }
    }
    const detailsAdded: Record<number, string> = {};

    if (gift && (activity.kind === "meal" || activity.kind === "care") &&
      activity.participants.includes(bot.id) && activity.participants.includes(gift.recipientId)) {
      const peerName = world.bots.get(gift.recipientId)?.name ?? gift.recipientId;
      const giftLabel = gift.items.map((i) => `${i.name}×${i.count}`).join("、");
      recordOutcomeDetail(activity, bot.id, world.time, "give", `当面送给${peerName}${giftLabel}`);
    }

    for (let idx = 0; idx < activity.objectives.length; idx++) {
      const o = activity.objectives[idx]!;
      if (field || action.startedAt < activity.startsAt || o.target && o.target !== action.target) continue;
      if (o.action === "receive" && gift && o.botId === gift.recipientId && o.withId === bot.id) {
        credit(o, key, world.time, allocateItems(received, o).reduce((n, i) => n + i.count, 0));
      }
      if (o.botId !== bot.id) continue;
      if (o.action === "give" && gift && o.withId === gift.recipientId) {
        credit(o, key, world.time, allocateItems(given, o).reduce((n, i) => n + i.count, 0));
      }
      if (
        (o.action === "buy" && action.type === "shop" && action.args?.action === "buy") ||
        (o.action === "harvest" && action.type === "harvest")
      ) {
        credit(o, key, world.time, allocateItems(gained, o).reduce((n, i) => n + i.count, 0));
      }
      if (o.action === "forage" && action.type === "forage") {
        credit(o, key, world.time, allocateItems(foragedPool, o).reduce((n, i) => n + i.count, 0));
      }
      if (o.action === "water" && action.type === "water") {
        let count = 0;
        for (const plot of watered) {
          if (count >= o.count - o.done) break;
          if (!matchesCropOrItem(plot.after?.crop?.id ?? "", o.item)) continue;
          watered.delete(plot);
          count++;
        }
        credit(o, key, world.time, count);
      }
      if (o.action === "plant" && action.type === "plant") {
        let count = 0;
        if (action.target === "plant_timber") {
          count = allocateItems(timberSeedsUsed, o).reduce((n, i) => n + i.count, 0);
        } else {
          for (const plot of plantedPlots) {
            if (count >= o.count - o.done) break;
            if (!matchesCropOrItem(plot.after?.crop?.id ?? "", o.item)) continue;
            plantedPlots.delete(plot);
            count++;
          }
        }
        credit(o, key, world.time, count);
      }
      if (o.action === "craft" && action.type === "craft") {
        const craftKind = String(action.args?.action ?? "");
        if (craftKind === "load") {
          const loadCandidates = [
            action.args?.inputId,
            action.args?.item,
            action.args?.outputId,
            action.args?.output,
            action.target,
          ].filter((v): v is string => typeof v === "string");
          const itemMatches = !o.item || loadCandidates.includes(o.item);
          if (craftLoadRemaining > 0 && itemMatches && o.done < o.count) {
            craftLoadRemaining -= 1;
            credit(o, key, world.time, 1);
          }
        } else if (craftKind === "make" && gained.length === 0) {
          const buildCandidates = [action.target, action.args?.item, action.desc]
            .filter((v): v is string => typeof v === "string");
          const itemMatches = !o.item || buildCandidates.some((v) => v === o.item || v.includes(o.item!));
          if (craftBuildRemaining > 0 && itemMatches && o.done < o.count) {
            craftBuildRemaining -= 1;
            credit(o, key, world.time, 1);
          }
        } else {
          credit(o, key, world.time, allocateItems(gained, o).reduce((n, i) => n + i.count, 0));
        }
      }
      if (o.action === "eat" && action.type === "eat" && !action.args?.isMedicine) {
        if (withinWalkingSteps(actionPos, activity.position, 3)) {
          if (together && consumed.some(i => matches(i, o.item))) activity.sharedMealAt ??= world.time;
          const used = allocateItems(eatenPool, o, Math.min(1, o.count - o.done));
          const eatenCount = used.reduce((n, i) => n + i.count, 0);
          if (eatenCount > 0) {
            credit(o, key, world.time, eatenCount);
            const foodName = used[0]?.name ?? String(action.args?.itemName ?? action.target ?? "食物");
            const summary = `实际进食了${foodName}`;
            detailsAdded[idx] = summary;
            recordOutcomeDetail(activity, bot.id, world.time, "eat", summary);
          }
        }
      }
      if (o.action === "fish" && action.type === "fish" && fishUnitsRemaining > 0) {
        const spot = FISHING_SPOTS.find((point) => point.id === action.target);
        const atAgreedSpot =
          withinWalkingSteps(actionPos, activity.position, 3) ||
          (spot !== undefined && withinWalkingSteps(spot, activity.position, 3));
        if (atAgreedSpot) {
          fishUnitsRemaining -= 1;
          (activity.fishingSpans ??= []).push({botId: bot.id, start: Math.max(activity.startsAt, action.startedAt), end: Math.min(action.until, activity.endsAt)});
          credit(o, key, world.time, 1);
          const outcome = String(action.args?.fishingOutcome ?? "none");
          const landed = Boolean(action.args?.landed);
          const caughtName = typeof action.args?.caughtItemName === "string" ? action.args.caughtItemName : undefined;
          const escapedName = typeof action.args?.escapedFishName === "string" ? action.args.escapedFishName : undefined;
          const summary = outcome === "caught"
            ? (landed ? `钓到${caughtName ?? "鱼"}` : `钓到${caughtName ?? "鱼"}（背包满放回）`)
            : outcome === "escaped"
              ? `让${escapedName ?? "鱼"}挣脱了`
              : "空手收竿";
          detailsAdded[idx] = summary;
          recordOutcomeDetail(activity, bot.id, world.time, "fish", summary);
        }
      }
      if (o.action === "store" && action.type === "store" && o.withId) {
        const takeObjectiveIndex = activity.objectives.findIndex((other) => other.action === "take" && other.botId === o.withId &&
          other.withId === bot.id && other.item === o.item && other.count === o.count);
        const receiver = activity.objectives[takeObjectiveIndex];
        if (!receiver) continue;
        const covered = (activity.chestBatches ?? []).filter((batch) => batchTakeIndex(activity, batch) === takeObjectiveIndex)
          .reduce((n, batch) => n + batch.remaining, 0);
        // A third-party withdrawal removes coverage, so the sender can replenish even when store.done is full.
        const items = allocateItems(stored, o, receiver.count - receiver.done - covered);
        credit(o, key, world.time, items.reduce((n, i) => n + i.count, 0));
        for (const item of items) (activity.chestBatches ??= []).push({ key, fromId: bot.id, toId: o.withId,
          item, remaining: item.count, takeObjectiveIndex });
      }
    }
    // Any withdrawal consumes earmarked lots, including one by an uninvolved resident.
    const taken = new Map<Objective, number>();
    if (action.type === "take") for (const item of changes.flatMap((c) => c.chest ?? []).filter((i) => i.count < 0)) {
      let remaining = -item.count;
      for (const batch of activity.chestBatches ?? []) {
        if (remaining <= 0) break;
        if (itemKey(item) !== itemKey(batch.item)) continue;
        const count = Math.min(remaining, batch.remaining);
        batch.remaining -= count;
        remaining -= count;
        const o = activity.objectives[batchTakeIndex(activity, batch)];
        if (batch.toId === bot.id && o?.action === "take" && o.botId === bot.id && o.withId === batch.fromId &&
          matches(item, o.item) && (!o.target || o.target === action.target) && action.startedAt >= activity.startsAt) {
          taken.set(o, (taken.get(o) ?? 0) + count);
        }
      }
    }
    for (const [objective, count] of taken) credit(objective, key, world.time, count);
    const workActions = new Set(["buy", "water", "harvest", "plant", "forage", "craft", "eat", "fish"]);
    recordActivityWork(world, activity, bot, key, activity.objectives.flatMap((objective, index) =>
      objective.botId === bot.id && (worked > 0 || objective.done > before[index]!) && workActions.has(objective.action)
        ? [{
            action: objective.action as "buy" | "water" | "harvest" | "plant" | "forage" | "craft" | "eat" | "fish",
            item: objective.item,
            count: worked || objective.done - before[index]!,
            ...(detailsAdded[index] ? { detail: detailsAdded[index] } : {}),
          }]
        : []));
    complete(world, activity);
  }
}

/** 结伴探险结算后回填共同活动进度：仅记录实际出发队员，缺席者不获得进度。 */
export function settleExpeditionActivity(
  world: GameWorld,
  activityId: string,
  runId: string,
  departedIds: readonly string[],
  resolved: PartyExpeditionResolution,
): void {
  const activity = world.townLife.sharedActivities?.find((a) => a.id === activityId);
  if (!activity || activity.kind !== "expedition") return;
  if (activity.expedition) {
    activity.expedition.runId = runId;
    activity.expedition.departedIds = [...departedIds];
    activity.expedition.settled = true;
  }
  const key = `expedition:${runId}`;
  for (const botId of departedIds) {
    if (activity.arrivedAt[botId] === undefined) {
      activity.arrivedAt[botId] = world.time;
    }
    const outcome = resolved.memberOutcomes.get(botId);
    const summary = outcome
      ? outcome.victory
        ? `${outcome.revivedByTeammate ? "战中昏迷后由队友扶起（1 HP）并" : "安全"}通关（剩 ${outcome.hpAfter} HP${outcome.lootItems.length ? `，分得 ${outcome.lootItems.map((i) => `${i.name}×${i.count}`).join("、")}` : ""}）`
        : outcome.revivedByElixir
          ? "触发辉羽复苏剂撤离（剩 50 HP）"
          : outcome.revivedByTeammate
            ? "战中昏迷后由队友搀扶撤离（剩 1 HP）"
            : "重伤倒下"
      : "参与探险";
    recordOutcomeDetail(activity, botId, world.time, "delve", summary);
    for (const o of activity.objectives) {
      if (o.botId === botId && o.action === "delve") {
        credit(o, key, world.time, 1);
      }
    }
  }
  complete(world, activity);
}

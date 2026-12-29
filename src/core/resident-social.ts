import type { Bot, DialogueThread, ResidentSocialMessage, SharedActivity, SharedActivityNotice, ToolResult } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { canHear, canReply, finishInteraction } from "./town-life.ts";
import { residentAction, residentPosition, residentSocialMode } from "./resident-presence.ts";
import { remember } from "./memory.ts";
import { MINUTES_PER_DAY } from "../types.ts";
import { formatClock } from "./time.ts";
import { yieldWater } from "./watering-schedule.ts";
import { projectResources } from "./resource-timeline.ts";
import { paymentFacts } from "./wallet-ledger.ts";
import { commandSharedActivity } from "./shared-activities.ts";

export const MAX_AUTO_REPLIES = 2;
export const SOCIAL_COOLDOWN_MINUTES = 60;

export function deliverResidentSocial(world: GameWorld, thread: DialogueThread, recipient: Bot): void {
  const turn = thread.turns.at(-1);
  const speaker = turn && world.bots.get(turn.speakerId);
  if (!speaker || !world.bots.has(recipient.id)) return;
  const validThreads = new Set(world.townLife.threads.map((entry) => entry.id));
  const inbox = world.townLife.socialInbox = (world.townLife.socialInbox ?? []).filter((entry) => validThreads.has(entry.threadId));
  let message = inbox.find((entry) => entry.botId === recipient.id && entry.threadId === thread.id);
  if (!message) {
    message = { botId: recipient.id, threadId: thread.id, heardTurns: [], at: world.time };
    inbox.push(message);
  }
  const index = thread.turns.length - 1;
  if (!message.heardTurns.includes(index)) message.heardTurns.push(index);
  message.at = world.time;
  world.socialUpdate(recipient.id);
  world.residentSocial.schedule(recipient.id);
}

export function isActivityNoticeValid(world: GameWorld, notice: SharedActivityNotice): boolean {
  const activity = world.townLife.sharedActivities?.find((entry) => entry.id === notice.activityId);
  if (!activity || activity.revision !== notice.revision || world.time >= activity.endsAt) return false;
  if (!activity.participants.includes(notice.botId)) return false;
  if (notice.kind === "invite") {
    return activity.status === "proposed" && activity.responses[notice.botId]?.status === "pending";
  }
  return activity.status === "accepted" && activity.proposerId === notice.botId;
}

export function deliverActivityNotice(
  world: GameWorld,
  activity: SharedActivity,
  botId: string,
  kind: SharedActivityNotice["kind"],
): void {
  if (!world.bots.has(botId) || !activity.participants.includes(botId)) return;
  const inbox = world.townLife.activityInbox = (world.townLife.activityInbox ?? []).filter(
    (entry) => isActivityNoticeValid(world, entry) && !(entry.botId === botId && entry.activityId === activity.id),
  );
  const candidate: SharedActivityNotice = {
    botId,
    activityId: activity.id,
    revision: activity.revision,
    kind,
    at: world.time,
  };
  if (!isActivityNoticeValid(world, candidate)) return;
  inbox.push(candidate);
  world.discardPrefetch(botId,"activity-notice");
  world.residentSocial.schedule(botId);
}

export function clearActivityNotices(world: GameWorld, activityId: string, botId?: string): void {
  if (!world.townLife.activityInbox?.length) return;
  world.townLife.activityInbox = world.townLife.activityInbox.filter(
    (entry) => entry.activityId !== activityId || (botId !== undefined && entry.botId !== botId),
  );
}

export function residentActivityInbox(world: GameWorld, botId: string): SharedActivityNotice[] {
  return (world.townLife.activityInbox ?? []).filter(
    (entry) => entry.botId === botId && isActivityNoticeValid(world, entry),
  );
}

export function residentInbox(world: GameWorld, botId: string): ResidentSocialMessage[] {
  return (world.townLife.socialInbox ?? []).filter((entry) => {
    const thread = world.townLife.threads.find((thread) => thread.id === entry.threadId);
    return entry.botId === botId && thread && canReply(thread, botId) &&
      (thread.cooldownUntil ?? 0) <= world.time;
  });
}

function leaveLeisure(world: GameWorld, bot: Bot, receivedAt: number) {
  const action = residentAction(world, bot);
  if (action?.type !== "leisure" || action.startedAt > receivedAt || action.args?.leavingEarly) return false;
  // Later actions may already have reserved resources and assume the original endpoint.
  const pending = world.queue.filter(e => e.type === "action_done" && e.bot === bot.id);
  const event = pending[0];
  if (pending.length !== 1 || event?.type !== "action_done" || event.action !== action) return false;
  const path = action.path;
  let until = world.time + 1;
  if (path && path.length > 1) {
    const duration = action.until - action.startedAt;
    const last = path.length - 1;
    const next = Math.floor((world.time - action.startedAt) * last / duration) + 1;
    until = action.startedAt + Math.ceil(next * duration / last);
    if (until >= action.until) return false;
    action.path = path.slice(0, next + 1);
    bot.position = { ...path[next]! };
  }
  if (until >= action.until) return false;
  action.until = until;
  action.args = { ...action.args, leavingEarly:true, walkMinutes:until-action.startedAt };
  action.desc = (action.desc?.split(" · ")[0] ?? action.target) + " · " + (until-action.startedAt) + "分钟";
  world.queue = world.queue.filter(e => e !== event);
  world.cancelWakeups(bot.id);
  world.schedule({ ...event, at:until });
  bot.nextWakeAt = until;
  world.schedule({ type:"wakeup", bot:bot.id, at:until, interrupted:"提前结束休闲，按当前地点重新安排行程。" });
  return true;
}

// Only settled, attributable actions. Plans, conversation and other residents' logs
// are not evidence about what this resident actually did.
const factualEvents = new Set([
  "day_action:harvest", "day_action:plant", "day_action:till", "day_action:water",
  "day_action:take", "day_action:store", "day_action:ship", "day_action:shop",
  "day_action:craft", "day_action:eat", "machine_collection", "fishing_result",
  "forage_result", "mine_result", "resident_gift", "resident_gold_gift",
]);

// A social turn can run in the middle of a reserved shopping or farm plan.
function present(world: GameWorld, bot: Bot) {
  return projectResources(world).bots.get(bot.id) ?? bot;
}

export function socialSnapshot(world: GameWorld, bot: Bot) {
  return world.snapshot({...bot,...present(world,bot)});
}

export function socialFacts(world: GameWorld, bot: Bot, keyword = "", limit = 8) {
  const current = present(world,bot);
  const completed = (world.townLife.sharedActivities ?? []).flatMap(a => {
    const last = a.history.at(-1);
    if (!a.participants.includes(bot.id) || a.status !== "completed" || last?.status !== "completed" ||
        last.at > world.time || last.at < world.time - 3 * MINUTES_PER_DAY) return [];
    const peers = a.participants.filter(id => id !== bot.id).map(id => world.bots.get(id)?.name ?? "室友");
    const text = `第${Math.floor(last.at / MINUTES_PER_DAY)+1}天 ${formatClock(last.at)} 和${peers.join("、")}完成「${a.title}」`;
    return text.includes(keyword) ? [{at:last.at,text}] : [];
  });
  const actions: string[] = [];
  for (let i = world.events.length - 1; i >= 0 && actions.length < limit; i--) {
    const e = world.events[i]!;
    if (e.botId !== bot.id || e.at > world.time || !factualEvents.has(e.type)) continue;
    if (e.at < world.time - 3 * MINUTES_PER_DAY || !e.text.includes(keyword)) continue;
    actions.push(`第${Math.floor(e.at / MINUTES_PER_DAY) + 1}天 ${formatClock(e.at)} ${e.text.slice(0, 140)}`);
  }
  return {
    钱包G: current.wallet,
    背包: current.bag.map(item => `${item.name}×${item.count}`),
    今日金币交接: paymentFacts(world,bot.id).filter(text=>text.includes(keyword)).slice(-limit),
    已结束的合作记录: completed.sort((a,b)=>a.at-b.at).slice(-limit).map(x=>x.text),
    本人已完成: actions.reverse(),
  };
}

export function executeResidentSocialTool(world: GameWorld, bot: Bot, messages: readonly ResidentSocialMessage[],
  name: string, args: Record<string, unknown>, activityNotices: readonly SharedActivityNotice[] = []): ToolResult {
  const result = (extra: Record<string, unknown>): ToolResult => ({ ok: true, time_cost_minutes: 0, now: socialSnapshot(world,bot), ...extra });
  if (name === "check_my_facts") {
    const keyword = typeof args.keyword === "string" ? args.keyword.trim() : "";
    return result({ facts: socialFacts(world, bot, keyword, 20) });
  }
  if (name === "shared_activity" && (args.action === "propose" || args.action === "yield_water")) {
    if (residentSocialMode(world, bot) !== "chat_while_working") {
      return result({ ok: false, error: "现在需要专注或休息，稍后再邀请" });
    }
    const receipt = messages.find(m => m.botId === bot.id && m.threadId === args.thread_id);
    const thread = receipt && world.townLife.threads.find(t => t.id === receipt.threadId);
    const turn = receipt && thread?.turns[Math.max(...receipt.heardTurns)];
    if (!thread || !thread.participants.includes(bot.id) || !turn || turn.at > world.time ||
        turn.speakerId === bot.id || !thread.participants.includes(turn.speakerId)) {
      return result({ ok: false, error: "只能邀请本轮听到的来话人，请填写 thread_id" });
    }
    if (args.action === "yield_water") {
      const date = world.townLife.sharedActivities?.find(a => a.id === args.id && a.revision === args.revision &&
        a.participants.includes(bot.id) && a.participants.includes(turn.speakerId));
      if (!date) return result({ok:false,error:"只能和本轮来话人协调当前版本的共同浇水"});
      const error = yieldWater(world,bot,date,args.batch);
      return error ? result({ok:false,error}) : result({已让出:"保留行程，原时段改等候。请告诉搭档重新查看并自行决定是否接手。"});
    }
    if (typeof args.when !== "string") return result({ ok: false, error: "请指定今天或明天的碰面时间" });
    const pair = [bot.id, turn.speakerId];
    const targets = args.kind === "labor" || args.kind === "handoff" ? pair.map((bot_id, index) => ({
      bot_id, count: args.count ?? 1, item: args.item,
      action: args.kind === "labor" || !index ? args.task : args.task === "store" ? "take" : "receive",
      with_id: args.kind === "handoff" ? pair[1 - index] : undefined,
    })) : undefined;
    return result(commandSharedActivity(world, bot, {
      objectives: args.field === undefined ? targets : undefined,
      field: args.field, task: args.task, count: args.count, peer_count: args.peer_count, item: args.item,
      action: "propose", with: [turn.speakerId], when: args.when,
      kind: args.kind ?? "gathering", place: args.place, position: args.position, reason: args.reason,
    }));
  }
  if (name === "shared_activity" && args.action === "list") {
    return result(commandSharedActivity(world, bot, { action: "list" }));
  }
  if (name === "shared_activity" && activityNotices.length === 0) {
    return result({ ok: false, error: "本轮没有待回应的活动通知，只能用 propose 发起、yield_water 协商让出或 list 查看" });
  }
  if (name === "shared_activity" && activityNotices.length > 0) {
    if (residentSocialMode(world, bot) !== "chat_while_working") {
      return result({ ok: false, error: "现在需要专注或休息，稍后再回应约定" });
    }
    const action = typeof args.action === "string" ? args.action : "";
    if (!["list", "accept", "decline", "schedule", "reschedule", "cancel"].includes(action)) {
      return result({ ok: false, error: "居民社交短轮中 shared_activity 仅支持 list、accept、decline、schedule、reschedule、cancel" });
    }
    if (action !== "list") {
      const targetId = typeof args.id === "string" ? args.id : "";
      const matched = activityNotices.find((n) => n.botId === bot.id && n.activityId === targetId);
      if (!matched) {
        return result({ ok: false, error: "只能回应本轮通知涉及的共同活动" });
      }
      if (args.revision !== undefined && args.revision !== matched.revision) {
        return result({ ok: false, error: "约定已经变化，请按最新 revision 重新确认" });
      }
      args = { ...args, revision: matched.revision };
    }
    const out = commandSharedActivity(world, bot, args);
    return result(out);
  }
  if (!["reply_resident", "end_topic", "queue_intent"].includes(name)) {
    return result({ ok: false, error: "居民后台社交仅允许接话、结束话题或记下待办，不能调用生活或玩家聊天工具" });
  }
  const receipt = messages.find((message) => message.threadId === args.thread_id && message.botId === bot.id);
  const thread = receipt && world.townLife.threads.find((entry) => entry.id === receipt.threadId);
  if (!thread || !thread.participants.includes(bot.id)) {
    return result({ ok: false, error: "这不是本次收到的话题，或话题不存在" });
  }
  if (thread.closedAt !== undefined && name !== "queue_intent") {
    if (name === "end_topic") {
      world.townLife.socialInbox = (world.townLife.socialInbox ?? []).filter((entry) => entry.threadId !== thread.id);
      return result({ ended: true, alreadyClosed: true });
    }
    return result({ ok: false, error: "这段话题已经结束" });
  }
  if (name === "end_topic") {
    if (thread.turns.slice(Math.max(...receipt.heardTurns) + 1).some((turn) => turn.speakerId !== bot.id)) {
      return result({ ok: false, error: "还有新来话未处理，请等下一次合并的来话再结束话题" });
    }
    thread.closedAt = world.time;
    world.townLife.socialInbox = (world.townLife.socialInbox ?? []).filter((entry) => entry.threadId !== thread.id);
    world.log("talk", "点头结束了这段话题", bot.name);
    remember(bot, world.time, "点头结束了与邻居的这段话题", 3);
    world.socialUpdate(bot.id);
    return result({ ended: true });
  }
  if (residentSocialMode(world, bot) !== "chat_while_working") {
    return result({ ok: false, error: "现在需要专注或休息，稍后再回应" });
  }
  const text = typeof args.text === "string" ? args.text.replace(/\s+/gu, " ").trim() : "";
  if (!text || text.length > 240) {
    return result({
      ok: false,
      error: text.length > 240 ? `请填写 1–240 字的内容（当前 ${text.length} 字，请精简）` : "请填写 1–240 字的内容",
    });
  }
  if (name === "queue_intent") {
    const intents = world.townLife.socialIntents ??= [];
    const existing = intents.find(entry => entry.botId === bot.id && entry.threadId === thread.id && entry.text === text);
    if (!existing) intents.push({ id: crypto.randomUUID(), botId: bot.id, threadId: thread.id, text, at: world.time });
    world.discardPrefetch(bot.id,"social-intent");
    const leaving = args.leave_leisure === true && !existing && leaveLeisure(world,bot,receipt.at);
    return result({ deferred: true, text, ...(args.leave_leisure === true && {
      行程: leaving ? "已缩短休闲，到停步处重新规划。" : "待办已记下，维持现有行程。",
    }) });
  }
  if (!canReply(thread, bot.id) || Math.max(...receipt.heardTurns) !== thread.turns.length - 1) {
    return result({ ok: false, error: "话题已有新进展，请等下一次合并的来话" });
  }
  if ((thread.cooldownUntil ?? 0) > world.time) return result({ ok: false, error: "话题正在冷却，请先继续生活" });
  const recipients = thread.participants.filter((id) => id !== bot.id);
  const position = residentPosition(world, bot);
  if (recipients.some((id) => !world.bots.has(id))) {
    return result({ ok: false, error: "对方居民不存在，这句话没有说出口" });
  }
  const tone = args.tone ?? "neutral";
  if (tone !== "friendly" && tone !== "neutral" && tone !== "tense") return result({ ok: false, error: "不支持这种语气" });
  if ((thread.cooldownUntil ?? Infinity) <= world.time) {
    thread.autoReplies = 0;
    delete thread.cooldownUntil;
  }
  thread.autoReplies = (thread.autoReplies ?? 0) + 1;
  if (thread.autoReplies >= MAX_AUTO_REPLIES) thread.cooldownUntil = world.time + SOCIAL_COOLDOWN_MINUTES;
  finishInteraction(world, bot, {
    type: "talk", startedAt: world.time, until: world.time, energyCost: 0, position,
    interaction: { kind: "talk", threadId: thread.id, recipients, text, tone, replyAt: thread.turns.length },
  });
  return result({ spoken: text, thread_id: thread.id, coolingDown: thread.autoReplies >= MAX_AUTO_REPLIES });
}

export class ResidentSocialScheduler {
  private pending = new Map<string, Promise<void>>();
  private world: GameWorld;
  private run: (bot: Bot, messages: ResidentSocialMessage[], activities: SharedActivityNotice[]) => Promise<void>;
  private blocked: (botId: string) => boolean;
  private onDone: (botId: string) => void;

  constructor(world: GameWorld, run: (bot: Bot, messages: ResidentSocialMessage[], activities: SharedActivityNotice[]) => Promise<void>,
    blocked: (botId: string) => boolean, onDone: (botId: string) => void) {
    this.world = world;
    this.run = run;
    this.blocked = blocked;
    this.onDone = onDone;
  }

  wait(botId: string): Promise<void> | undefined {
    return this.pending.get(botId);
  }

  schedule(botId: string): void {
    const world = this.world;
    if (world.townLife.socialInbox) {
      world.townLife.socialInbox = world.townLife.socialInbox.filter((message) => {
        const thread = world.townLife.threads.find((entry) => entry.id === message.threadId);
        return thread && canReply(thread, message.botId) && message.heardTurns.length > 0;
      });
    }
    if (world.townLife.activityInbox) {
      world.townLife.activityInbox = world.townLife.activityInbox.filter((notice) => isActivityNoticeValid(world, notice));
    }
    const bot = world.bots.get(botId);
    const hasDialogue = residentInbox(world, botId).length > 0;
    const hasActivity = residentActivityInbox(world, botId).length > 0;
    // External assistants read the inbox on their own turn. start() cannot
    // run the internal social agent while waiting for them.
    if (!bot || bot.waitForAssistant || (!hasDialogue && !hasActivity) || this.pending.has(botId)) return;
    const mode = residentSocialMode(world, bot);
    if (mode === "sleep") return;
    const at = mode === "defer" ? residentAction(world, bot)!.until : world.time + 1;
    const existing = world.queue.find((event) => event.type === "resident_social" && event.bot === botId);
    if (existing && existing.at <= at) return;
    world.queue = world.queue.filter((event) => !(event.type === "resident_social" && event.bot === botId));
    world.schedule({ type: "resident_social", bot: botId, at });
  }

  start(botId: string): boolean {
    const world = this.world;
    const bot = world.bots.get(botId);
    if (!bot || this.pending.has(botId) || this.blocked(botId)) return false;
    if (residentSocialMode(world, bot) !== "chat_while_working") {
      this.schedule(botId);
      return false;
    }
    const messages = structuredClone(residentInbox(world, botId));
    const activities = structuredClone(residentActivityInbox(world, botId));
    if (!messages.length && !activities.length) return false;
    world.queue = world.queue.filter((event) => !(event.type === "resident_social" && event.bot === botId));
    if (activities.length) world.discardPrefetch(botId,"activity-notice");
    else world.socialUpdate(botId);
    const pending = Promise.resolve().then(() => this.run(bot, messages, activities))
      .catch((error: unknown) => { world.log("narration", `接话暂时中断（${String(error).slice(0, 100)}）`, bot.name); })
      .finally(() => {
        const held = residentSocialMode(world, bot) !== "chat_while_working";
        if (!held) {
          world.townLife.socialInbox = (world.townLife.socialInbox ?? []).flatMap((entry) => {
            const handled = messages.find((message) => message.botId === entry.botId && message.threadId === entry.threadId);
            if (!handled) return [entry];
            const heardTurns = entry.heardTurns.filter((turn) => !handled.heardTurns.includes(turn));
            return heardTurns.length ? [{ ...entry, heardTurns }] : [];
          });
          if (activities.length && world.townLife.activityInbox?.length) {
            world.townLife.activityInbox = world.townLife.activityInbox.filter((entry) => {
              const handled = activities.some(
                (n) => n.botId === entry.botId && n.activityId === entry.activityId && n.revision === entry.revision && n.kind === entry.kind,
              );
              return !handled && isActivityNoticeValid(world, entry);
            });
          }
        }
        this.pending.delete(botId);
        this.onDone(botId);
        this.schedule(botId);
      });
    this.pending.set(botId, pending);
    return true;
  }
}

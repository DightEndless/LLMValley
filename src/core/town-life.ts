import { BOOKS, LANDMARKS, TOWN_PROJECT_AUTHOR } from "../data/town-life.ts";
import type { Action, Bot, DialogueThread, Item, NoticeRequirement, Position, TownNotice } from "../types.ts";
import { withinWalkingSteps } from "./navigation.ts";
import { isInteriorMap } from "../data/interiors.ts";
import { residentAction, residentPosition } from "./resident-presence.ts";
import { projectResources } from "./resource-timeline.ts";
import { deliverResidentSocial } from "./resident-social.ts";
import { hearLessons } from "./neighbor-lessons.ts";
import { finishResidentExchange } from "./resident-exchange.ts";
import { finishHeritage } from "./heritage.ts";
import { finishTownProjectContribute } from "./town-projects.ts";
import { finishFarmTreasuryDonate } from "./public-treasury.ts";
import { finishNpcExchange, nearbyNpcs, npcNearby } from "./npcs.ts";
import { appendBotReply } from "./comm.ts";
import type { GameWorld } from "./world.ts";
import { recordCommitment } from "./commitments.ts";
import { remember } from "./memory.ts";
import { recordResidentDialogue } from "./resident-relationships.ts";

export const MAX_TURNS_PER_THREAD = 12;
const MAX_THREADS = 100;
export const MAX_NOTICES = 50;
const MAX_TEAMMATE_FEED = 16;
// Residents can call across the valley, but nearby conversation should remain
// practical across a small field instead of turning into a remote call.
const TALK_RANGE = 8;

/** 记录高信号队友大事（矿洞/世界树、上床休息、共同活动、里程碑、公账/工程），供其他居民在上下文中感知并自然搭话 */
export function recordTeammateBroadcast(
  world: GameWorld,
  actor: Pick<Bot, "id" | "name">,
  text: string,
  at = world.time,
): void {
  if (world.bots.size < 2) return;
  const cleaned = text.trim();
  if (!cleaned) return;
  const feed = (world.townLife.teammateFeed ??= []);
  const dup = feed.at(-1);
  if (dup && dup.botId === actor.id && dup.text === cleaned && Math.abs(at - dup.at) <= 2) return;
  feed.push({ at, day: world.day, botId: actor.id, botName: actor.name, text: cleaned });
  if (feed.length > MAX_TEAMMATE_FEED) feed.splice(0, feed.length - MAX_TEAMMATE_FEED);
}

function committedActions(world: GameWorld, id: string): Action[] {
  return world.queue.flatMap((ev) => ev.type === "action_done" && ev.bot === id && !ev.action.interrupted ? [ev.action] : []);
}

export function canHear(world: GameWorld, source: Position, target: Bot, at: number): boolean {
  const position = residentPosition(world, target, at);
  return source.map === position.map && (isInteriorMap(source.map) || withinWalkingSteps(source, position, TALK_RANGE));
}

/** 仅面向同场（canHear 范围内）居民的粗粒度可观察表征，不暴露任何精确数值或远距私人状态。 */
export function observableResidentCue(world: GameWorld, peer: Bot, at = world.time): string | undefined {
  const projected = projectResources(world, at).bots.get(peer.id);
  const hp = projected?.hp ?? peer.hp;
  const energy = projected?.energy ?? peer.energy;
  const hunger = projected?.hunger ?? peer.hunger;
  if (hp <= 40) return "看起来气色不太好、有些受伤";
  if (energy <= 20) return "看起来十分疲惫";
  if (hunger <= 20) return "看起来饿坏了";
  return undefined;
}

const visibleActions: Record<Action["type"], string> = {
  till:"在翻土", plant:"在播种", water:"在浇水", harvest:"在收菜", fish:"在钓鱼",
  forage:"在采集", mine:"在采矿", craft:"在制作东西", livestock:"在照料动物",
  store:"在收拾东西", take:"在取东西", ship:"在出货", go:"在赶路", talk:"在说话",
    landmark:"在附近活动", shop:"在买东西", eat:"在吃东西", sleep:"睡着了", idle:"在休息", leisure:"在享受独处",
};

export function nearbyTeammates(world: GameWorld, bot: Bot, at: number) {
  return [...world.bots.values()].filter(p => p.id !== bot.id && canHear(world, bot.position, p, at)).map(p => {
    const action = residentAction(world, p, at);
    const activity = action ? visibleActions[action.type] : world.viewOrigin(p).asleep ? "睡着了" : undefined;
    const visibleCue = [activity, observableResidentCue(world, p, at)].filter(Boolean).join("，");
    return { botId:p.id, name:p.name, relationship:bot.relationships.get(p.id) ?? 0,
      ...(visibleCue ? { visibleCue } : {}) };
  });
}

export function socialContext(world: GameWorld, bot: Bot, at = world.time, opts: { nearbyOnly?: boolean } = {}) {
  const nearby = nearbyTeammates(world, bot, at);
  const nearbyIds = new Set(nearby.map((peer) => peer.botId));
  return {
    nearby: [
      ...nearby,
      ...nearbyNpcs(world, bot, at),
    ],
    threads: world.townLife.threads.filter((thread) => thread.closedAt === undefined &&
      thread.turns.length < MAX_TURNS_PER_THREAD && thread.participants.includes(bot.id) &&
      (!opts.nearbyOnly || thread.participants.every((id) => id === bot.id || nearbyIds.has(id))))
      .sort((a, b) => b.turns.at(-1)!.at - a.turns.at(-1)!.at).slice(0, 4)
      .map((thread) => ({ ...thread, turns: thread.turns.slice(-4), canReply: canReply(thread, bot.id) })),
  };
}

export function canReply(thread: DialogueThread, id: string): boolean {
  return thread.closedAt === undefined && thread.participants.includes(id) && thread.turns.length < MAX_TURNS_PER_THREAD &&
    thread.turns.at(-1)?.speakerId !== id;
}

function record(world: GameWorld, bot: Bot, type: string, text: string, social = false): void {
  world.log(social ? "talk" : "action", text, bot.name);
  world.pushEvent({ type, bot: bot.name, text, category: social ? "emotion" : "daily", baseScore: social ? 35 : 15 });
}

export function noticeError(world: GameWorld, bot: Bot, kind: "board-join" | "board-complete" | "board-contribute", noticeId: string): string | undefined {
  const notice = world.townLife.notices.find((n) => n.id === noticeId);
  if (!notice || notice.completedAt !== undefined) return "这条公告不存在或已结束";
  if (kind === "board-join" && (notice.authorId === bot.id || notice.joinedBy.includes(bot.id))) return "你已经参与这条公告了";
  if (kind === "board-complete" && notice.authorId === TOWN_PROJECT_AUTHOR) return "这是广场公共项目，材料收齐后自动完成";
  if (kind === "board-complete" && notice.authorId !== bot.id) return "只有发起人可以结束公告";
  if (kind === "board-complete" && noticeRequirements(notice).some((req) => req.have < req.need)) {
    return "材料还未收齐";
  }
  if (kind === "board-contribute" && !noticeRequirements(notice).some((req) => req.have < req.need)) {
    return "这条公告不再需要材料";
  }
}

export function noticeRequirements(notice: TownNotice): NoticeRequirement[] {
  return notice.requirements ?? (notice.requirement ? [notice.requirement] : []);
}

export function contributionStacks(bot: Bot, requirement: NoticeRequirement): Item[] {
  return bot.bag.filter((item) => item.kind === requirement.itemKind && item.id === requirement.itemId && item.count > 0);
}

export function boardFull(world: GameWorld): boolean {
  return world.townLife.notices.filter((n) => n.completedAt === undefined).length >= MAX_NOTICES;
}

export function finishInteraction(world: GameWorld, bot: Bot, action: Action): void {
  if(finishHeritage(world,bot,action))return;
  if (finishResidentExchange(world, bot, action)) return;
  if (finishTownProjectContribute(world, bot, action)) return;
  if (finishFarmTreasuryDonate(world, bot, action)) return;
  const data = action.interaction;
  if (!data || action.interrupted) return;
  const fail = (reason: string) => {
    action.desc = reason;
    remember(bot, world.time, reason, 3);
    record(world, bot, "interaction_missed", reason);
  };
  switch (data.kind) {
    case "npc-exchange":
      if (data.casual && action.position) {
        const npc=world.npcs.get(data.npcId);
        if (!npc || !npcNearby(npc,action.position,world.time)) return fail("到达时对方已离开，没能打上招呼");
      }
      finishNpcExchange(world, bot, data);
      if (data.casual) action.desc=data.diary;
      return;
    case "reply-user": {
      const msg = appendBotReply(world, bot, data.text, { at: world.time });
      const completed = bot.commitments.find(c=>c.withId==="user" && c.id===data.completedId);
      if (completed) completed.done = true;
      world.emitUserChat?.(msg);
      world.log("talk", `→ 用户：${data.text}`, bot.name);
      return;
    }
    case "talk": {
      const existing = world.townLife.threads.find((thread) => thread.id === data.threadId);
      if (data.replyAt !== undefined && (!existing || !canReply(existing, bot.id) || existing.turns.length !== data.replyAt)) {
        return fail("对话已经有了新进展，这句没有说出口");
      }
      const recipients = data.recipients.map((id) => world.bots.get(id));
      if (recipients.some((p) => !p)) {
        return fail("对方居民不存在，没聊成");
      }
      const inPerson = recipients.every((p) => p && canHear(world, action.position ?? bot.position, p, world.time));
      let thread = existing;
      if (!thread) {
        thread = { id: data.threadId, participants: [bot.id, ...data.recipients], turns: [] };
        world.townLife.threads.push(thread);
        if (world.townLife.threads.length > MAX_THREADS) world.townLife.threads.shift();
      }
      const previous = thread.turns.at(-1)?.speakerId;
      thread.turns.push({ at: world.time, speakerId: bot.id, text: data.text, tone: data.tone,
        map: (action.position ?? bot.position).map, ...(!inPerson && { remote: true }) });
      if (thread.turns.length >= MAX_TURNS_PER_THREAD) thread.closedAt = world.time;
      recordResidentDialogue(world, bot, recipients as Bot[], thread, previous);
      for (const peer of recipients as Bot[]) {
        remember(peer, world.time, `${bot.name}${inPerson ? "" : "（远程传话）"} 说：「${data.text}」`, 6);
        if (data.commitment) recordCommitment(world, bot, peer, data.commitment, peer);
        hearLessons(peer, bot, world.day, data.text);
        deliverResidentSocial(world, thread, peer);
      }
      action.desc = `${bot.name}${inPerson ? "" : "（远程）"}：${data.text}`;
      remember(bot, world.time, `我对${(recipients as Bot[]).map((peer) => peer.name).join("、")}${inPerson ? "" : "远程"}说：「${data.text}」`, 6);
      record(world, bot, "dialogue_turn", action.desc, true);
      return;
    }
    case "board-read": {
      const open = world.townLife.notices.filter((n) => n.completedAt === undefined);
      action.desc = open.length ? `看了公告栏：${open.slice(-3).map((n) => n.text).join("；")}` : "看了公告栏，暂无开放的公告";
      break;
    }
    case "board-post":
      if (boardFull(world)) return fail("公告栏满了，没能贴上公告");
      if (world.townLife.notices.length >= MAX_NOTICES) {
        world.townLife.notices.splice(world.townLife.notices.findIndex((n) => n.completedAt !== undefined), 1);
      }
      world.townLife.notices.push({ id: action.target!, authorId: bot.id, text: data.text, createdAt: world.time, joinedBy: [],
        ...(data.requirement ? { requirement: { ...data.requirement } } : {}) });
      action.desc = `贴了公告：「${data.text}」`;
      break;
    case "board-join":
    case "board-complete": {
      const error = noticeError(world, bot, data.kind, data.noticeId);
      if (error) return fail(error);
      const notice = world.townLife.notices.find((n) => n.id === data.noticeId)!;
      if (data.kind === "board-join") notice.joinedBy.push(bot.id);
      else {
        notice.completedAt = world.time;
        world.townLife.completedNotices++;
      }
      action.desc = `${data.kind === "board-join" ? "加入" : "结束"}了公告：「${notice.text}」`;
      break;
    }
    case "board-contribute": {
      const error = noticeError(world, bot, data.kind, data.noticeId);
      if (error) return fail(error);
      const notice = world.townLife.notices.find((n) => n.id === data.noticeId)!;
      const requirements = noticeRequirements(notice);
      // 旧存档中的待结算交付没有 itemId，但只可能对应一种材料。
      const requirement = data.itemId === undefined ? notice.requirement : requirements.find((req) => req.itemId === data.itemId);
      if (!requirement || requirement.have >= requirement.need) return fail("这条公告不再需要这项材料");
      const count = Math.min(data.count, requirement.need - requirement.have);
      const stacks = contributionStacks(bot, requirement);
      if (stacks.reduce((sum, item) => sum + item.count, 0) < count) return fail("交付时背包里的材料不足");
      let remaining = count;
      for (const item of stacks) {
        const take = Math.min(item.count, remaining);
        item.count -= take;
        remaining -= take;
      }
      bot.bag = bot.bag.filter((item) => item.count > 0);
      requirement.have += count;
      if (notice.authorId !== bot.id && !notice.joinedBy.includes(bot.id)) notice.joinedBy.push(bot.id);
      action.desc = `给「${notice.text}」交了 ${requirement.item}×${count}（${requirement.have}/${requirement.need}）`;
      if (notice.authorId === TOWN_PROJECT_AUTHOR && requirements.every((req) => req.have >= req.need)) {
        notice.completedAt = world.time;
        world.townLife.completedNotices++;
        action.desc += "，公共项目已完成";
      }
      break;
    }
    case "library-read": {
      const book = BOOKS.find((b) => b.id === data.bookId);
      if (book) bot.knowledge.add(`book:${book.id}`);
      action.desc = book ? `读了《${book.title}》：${book.excerpt}` : "在图书馆翻了翻书目";
      break;
    }
    case "tavern-gather": {
      // Each overlapping pair is recorded at the first finisher, even at equal end times.
      const company = new Set(data.met);
      for (const peer of world.bots.values()) {
        if (peer.id === bot.id) continue;
        for (const other of committedActions(world, peer.id)) {
          if (other.interaction?.kind !== "tavern-gather" ||
            Math.min(other.until, action.until) - Math.max(other.startedAt, action.startedAt) < 5) continue;
          company.add(peer.id);
          (other.interaction.met ??= []).push(bot.id);
        }
      }
      action.desc = company.size ? `在酒馆和${[...company].map((id) => world.bots.get(id)?.name ?? id).join("、")}同桌小聚` : "在酒馆歇了会儿";
      break;
    }
  }
  remember(bot, world.time, action.desc!);
  record(world, bot, data.kind, action.desc!);
}

export const landmarkCatalog = LANDMARKS.map(({ id, name, position, actions }) => ({ id, name, position, actions }));

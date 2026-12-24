import { itemDisplayName, matchesItemName } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { awayActivity, npcAwayForDay, npcSlotsForDay, resolveNpcPlace, resolveNpcStation } from "../data/npcs.ts";
import { interiorForBuilding, isInteriorMap } from "../data/interiors.ts";
import { TOWN_PROJECT_AUTHOR } from "../data/town-life.ts";
import { MINUTES_PER_DAY } from "../types.ts";
import type { Bot, Facing, FriendshipTier, GiftTaste, Item, MapId, NpcMemory, NpcScheduleSlot, NpcSpecialCondition, NpcState, Position, TownInteraction, World } from "../types.ts";
import { deliverLoot } from "./loot-delivery.ts";
import { routeNpc, routeMinutes, withinWalkingSteps } from "./navigation.ts";
import { dayStart } from "./time.ts";
import { recordCommitment } from "./commitments.ts";
import { enqueueMail, recordOverflowFriendship } from "./mailbox.ts";
import { activeBotBuffs } from "./culinary.ts";
import { discoverProjectFromNpc, ensureTownProjects, isProjectCompleted } from "./town-projects.ts";
import { lifestyleLead } from "./tutorial-hints.ts";
import { hearLessons } from "./neighbor-lessons.ts";
import { aquacultureNpcFlavor } from "./aquaculture.ts";
import { projectSpecificCongrats, resolveDynamicGreetingOverrides } from "../data/story-copy.ts";
import { recordToday, remember } from "./memory.ts";
import type { GameWorld } from "./world.ts";

export const NPC_HIGH_AFFINITY_TIPS: Readonly<Record<string, string>> = {
  npc_01: "麦金百货每天收购作物和鱼获，等 28 格帆布大背包攒够钱尽早换，跑一趟外地能省好多路程。",
  npc_02: "多轮收作物（如草莓、番茄、玉米）摘完第一次后留在地里继续浇水，隔几天就能反复收。",
  npc_03: "森林浆果灌丛每天都会重新结野浆果，拿来垫饥或当湖钓锦鲤的鱼饵都很省钱。",
  npc_04: "语花玻璃温室里常年留着当季花苗，好感够深的朋友我随时欢迎来后栋坐坐。",
  npc_05: "把水壶和锄头升到铜制后每次能一次浇灌或开垦更多格子，早起种田省时不少。想去幽蓝？镐子得升到三级，晶簇魔像也得你亲自打过才行。",
  npc_06: "木木木匠铺能造农田蓄水池，浇水每格最多省 0.25 点体力，中途补水也快得多。",
  npc_07: "图书馆里的《海湾垂钓志》记着几种深水稀鱼的出没时段、天气和对应收线手法，动手前先翻一翻最省鱼饵。",
  npc_08: "如果不想每天回农场走太远，攒够木材和石头可以在农场空地建一间独居小屋。",
  npc_09: "海风吹向深海的时候我每隔九天会出海六天、在港停留三天，想找我带信最好趁我在港的时候。",
  npc_10: "海滩和森林的采集点每天早晨 06:00 会刷新一次，路过顺手摸一趟比空跑划算。",
  npc_11: "广场公告栏的镇上共同项目凑齐材料提交后，全镇居民都能跟着沾光，大家也更容易对你印象深刻。",
  npc_12: "晚上去山区或海滩下大力气前，酒馆外带的海湾海鲜浓汤和热茶能同时补饱腹和体力。",
  npc_13: "雨天海滩和湖区浅水鱼更愿意靠岸咬钩，不用跑深水也能稳稳有收获。",
  npc_14: "星康吉鳗偏爱阴雨天的下午四点以后，记得带上 2 级以上钓竿、海钓拟饵和稳收手法。",
  npc_15: "湖区的月光锦鲤只爱夏秋傍晚 18:00 到 23:00，用 3 级钓竿配野浆果稳收，早点下竿别拖到收工。",
  npc_16: "森林深处的野蘑菇和倒木林地每天都会补充，木匠建屋需要的木材靠它们攒最快。",
  npc_17: "屋里有了暖炉，哪怕晚饭吃得少，第二天起来也能多些力气。",
  npc_18: "要是体力或健康掉太多，回农舍早点睡能回 20 血，紧急时直接来温蒂诊所花 50 G 就能回 40 血。",
};

const NPC_BIRTHDAY_REWARDS: Readonly<Record<string, string>> = {
  npc_01: "salt_croissant",
  npc_02: "berry_scone",
  npc_03: "wild_berry",
  npc_04: "chamomile_tea",
  npc_05: "copper_ore",
  npc_06: "quartz",
  npc_07: "herb_tea",
  npc_08: "bread",
  npc_09: "bait_sea_lure",
  npc_10: "wild_berry",
  npc_11: "garlic_baguette",
  npc_12: "malt_drink",
  npc_13: "herb_tea",
  npc_14: "bait_sea_lure",
  npc_15: "bait_worm",
  npc_16: "wild_mushroom",
  npc_17: "wood",
  npc_18: "chamomile_tea",
};

export function npcTipText(npcId: string): string | undefined {
  return NPC_HIGH_AFFINITY_TIPS[npcId];
}

function unlockHighAffinityTip(npc: NpcState, bot: Bot, score: number, at: number): string | undefined {
  if (score < 61) return undefined;
  const key = `tip:${npc.id}`;
  const tip = NPC_HIGH_AFFINITY_TIPS[npc.id];
  if (!tip || bot.knowledge.has(key)) return undefined;
  bot.knowledge.add(key);
  remember(bot, at, `${npc.name}分享了诀窍：${tip}`, 6);
  return tip;
}

function buildRecentPeerMention(world: GameWorld, npc: NpcState, bot: Bot, score: number): string | undefined {
  if (score < 41) return undefined;
  const completedNotice = world.townLife.notices.findLast((n) => n.completedAt !== undefined);
  if (completedNotice) {
    return `${npc.name}顺口提到：「前阵子大家一起完成了『${completedNotice.text}』，镇上气氛热乎了不少。」`;
  }
  const peer = [...world.npcs.values()].find((other) => other.id !== npc.id && (other.friendship[bot.id] ?? 0) >= 21);
  if (peer) {
    return `${npc.name}笑着说起：「前几天听${peer.name}提起你最近在镇上忙前忙后的，挺踏实的。」`;
  }
  return undefined;
}

export function syncNpcAwayStates(world: GameWorld): void {
  const minute = world.time % MINUTES_PER_DAY;
  const aquaActive = (ensureTownProjects(world).finnAquaculture?.tier ?? 0) >= 1;
  for (const npc of world.npcs.values()) {
    const nextAway = npcAwayForDay(npc.id, world.day);
    if (nextAway) {
      const justLeft = !npc.away;
      npc.away = nextAway;
      npc.currentAction = undefined;
      npc.activity = awayActivity(nextAway, world.day);
      if (justLeft) {
        const days = Math.max(1, nextAway.returnDay - world.day);
        world.log("narration", `${npc.name}已启程${nextAway.reason}，预计 ${days} 天后归港`);
      }
    } else if (npc.away) {
      const reason = npc.away.reason;
      delete npc.away;
      npc.currentAction = undefined;
      const slot = npcSlotsForDay(npc, world.weather.type, world.day, aquaActive, world.season, world.townProfile?.initialSeason).findLast((s) => s.from <= minute);
      const station = resolveNpcStation(slot ?? npc.home, npc.id);
      npc.position = {map:station.map,x:station.x,y:station.y};
      npc.facing = station.facing;
      npc.activity = slot?.activity ?? "在家休息";
      world.log("narration", `${npc.name}结束${reason}，已回到海湾镇`);
    }
  }
}

export function npcScheduleEvents(world: Pick<World, "time" | "day" | "season" | "weather" | "npcs" | "townProjects" | "townProfile">) {
  const start = dayStart(world.time);
  const aquaActive = (world.townProjects?.finnAquaculture?.tier ?? 0) >= 1;
  return [...world.npcs.values()].flatMap((npc) => {
    if (npc.away) return [];
    return npcSlotsForDay(npc, world.weather.type, world.day, aquaActive, world.season, world.townProfile?.initialSeason)
      .filter((slot) => start + slot.from >= world.time)
      .map((slot) => ({ type: "npc_schedule" as const, at: start + slot.from, npc: npc.id, slot }));
  });
}

function direction(a: Position, b: Position): Facing | undefined {
  if (a.map !== b.map) return undefined;
  return b.x > a.x ? "right" : b.x < a.x ? "left" : b.y > a.y ? "down" : b.y < a.y ? "up" : undefined;
}

export function npcPose(npc: NpcState, time: number): Position & { facing: Facing; moving: boolean } {
  const path = npc.currentAction?.path;
  if (!path || time < path[0]!.at) return { ...npc.position, facing: npc.facing, moving: false };
  const i = path.findLastIndex((point) => point.at <= time);
  const a = path[i]!, b = path[i + 1];
  const arrivalFacing = npc.currentAction?.args?.arrivalFacing;
  const facing = (!b && (arrivalFacing === "up" || arrivalFacing === "down" || arrivalFacing === "left" || arrivalFacing === "right") ? arrivalFacing : undefined) ?? (b && direction(a, b)) ??
    (i > 0 ? direction(path[i - 1]!, a) : undefined) ?? npc.facing;
  if (!b || a.map !== b.map) return { map: a.map, x: a.x, y: a.y, facing, moving: false };
  const elapsed = (time - a.at) / (b.at - a.at);
  return { map: a.map, x: a.x + (b.x - a.x) * elapsed, y: a.y + (b.y - a.y) * elapsed, facing, moving: true };
}

export function settleNpcWalk(npc: NpcState, time: number): void {
  if (!npc.currentAction || npc.currentAction.until > time) return;
  const { map, x, y, facing } = npcPose(npc, time);
  npc.position = { map, x, y };
  npc.facing = facing;
  npc.currentAction = undefined;
}

function planNpcSlot(world:GameWorld,npc: NpcState, slot: NpcScheduleSlot, at: number): boolean {
  const oldWalk = npc.currentAction;
  if (oldWalk) {
    const point = oldWalk.path.findLast((p) => p.at <= at) ?? oldWalk.path[0]!;
    npc.position = { map: point.map, x: point.x, y: point.y };
    npc.facing = npcPose(npc, at).facing;
    npc.currentAction = undefined;
  }
  const station = resolveNpcStation(slot, npc.id);
  const destination:Position = {map:station.map,x:station.x,y:station.y};
  const path = routeNpc(npc.position, destination,{heritage:world.townProjects.heritage});
  if (!path) return false;
  npc.activity = slot.activity;
  if (path.length < 2) { npc.facing = station.facing; return true; }
  const minutes = routeMinutes(path);
  npc.currentAction = {
    type: "go", position: npc.position, target: slot.place, desc: slot.activity, energyCost: 0,
    args: {arrivalFacing:station.facing},
    startedAt: at, until: at + minutes,
    path: path.map((point, i) => ({ ...point, at: at + minutes * (i / (path.length - 1)) })),
  };
  npc.facing = npcPose(npc, at).facing;
  return true;
}

export function startNpcSlot(world: GameWorld, npc: NpcState, slot: NpcScheduleSlot): void {
  if (npc.currentAction) {
    world.queue = world.queue.filter((event) => event.type !== "npc_arrive" || event.npc !== npc.id);
  }
  if (!planNpcSlot(world,npc, slot, world.time)) {
    world.log("narration", `无法前往 ${slot.map}:${slot.place}`, npc.name);
  } else if (npc.currentAction) {
    world.schedule({ at: npc.currentAction.until, type: "npc_arrive", npc: npc.id });
  }
}

/** 本轮排期不会跨日；沿当天队列预测其间切换的日程，不改实际 NPC。 */
export function projectNpc(world: GameWorld, npc: NpcState, at: number): NpcState {
  if (at <= world.time) return npc;
  let projected = npc;
  for (const event of world.queue) {
    if (event.at > at) break;
    if (event.type !== "npc_schedule" || event.npc !== npc.id) continue;
    if (projected === npc) projected = { ...npc };
    settleNpcWalk(projected, event.at);
    planNpcSlot(world,projected, event.slot, event.at);
  }
  return projected;
}

export function friendshipTier(score: number): FriendshipTier {
  return score >= 81 ? "close" : score >= 61 ? "friend" : score >= 41 ? "familiar" : score >= 21 ? "known" : "stranger";
}

const NPC_RANGE = 4;
export function npcNearby(npc: NpcState, position: Position, at: number): boolean {
  if (npc.away) return false;
  const pose = npcPose(npc, at);
  if (isInteriorMap(position.map) && pose.map === position.map) return true;
  return withinWalkingSteps(position, pose, NPC_RANGE);
}

export function nearbyNpcs(world: GameWorld, bot: Bot, at = world.time) {
  return [...world.npcs.values()].map(npc => projectNpc(world, npc, at)).filter((npc) => npcNearby(npc, bot.position, at)).map((npc) => ({
    npcId: npc.id, name: npc.name, role: npc.role, activity: npc.activity,
    friendshipTier: friendshipTier(npc.friendship[bot.id] ?? 0),
  }));
}

export function findNpc(world: GameWorld, target: string): NpcState | undefined {
  const key = target.trim().toLowerCase();
  const byId = world.npcs.get(target.trim()) ?? world.npcs.get(key);
  if (byId) return byId;
  const matches = [...world.npcs.values()].filter((npc) => npc.name.toLowerCase() === key);
  return matches.length === 1 ? matches[0] : undefined;
}

function memory(npc: NpcState, bot: Bot, day: number) {
  return npc.memoryCounters[bot.id] ??= {
    visitCount: 0, giftsThisWeek: 0, weekResetDay: weekStart(day), seenSpecial: [], unlockedSecrets: [],
  };
}

function weekStart(day: number): number {
  return day - (day - 1) % 7;
}

function resetGiftWeek(notes: NpcMemory, day: number): void {
  const start = weekStart(day);
  if (notes.weekResetDay === start) return;
  notes.giftsThisWeek = 0;
  notes.weekResetDay = start;
}

export function rollNpcGiftWeek(npcs: World["npcs"], day: number): void {
  if (day !== weekStart(day)) return;
  for (const npc of npcs.values()) {
    for (const notes of Object.values(npc.memoryCounters)) resetGiftWeek(notes, day);
  }
}

function changeFriendship(npc: NpcState, bot: Bot, delta: number, world?: GameWorld): number {
  const before = npc.friendship[bot.id] ?? 0;
  if (world && delta < 0 && isProjectCompleted(world, "rebuild_clock_plaza")) {
    return before;
  }
  const socialBonus = world && delta > 0 ? activeBotBuffs(bot, world.day).totals.socialFriendshipBonus : 0;
  const raw = before + delta + socialBonus;
  if (world && delta > 0 && raw > 100) {
    const overflow = raw - Math.max(100, before);
    if (overflow > 0) {
      recordOverflowFriendship(world, npc, bot, overflow, NPC_BIRTHDAY_REWARDS[npc.id] ?? "bread");
    }
  }
  const next = npc.friendship[bot.id] = Math.min(100, Math.max(0, raw));
  if (world && npc.id === "npc_04") {
    maybeSendClaireInvitation(world, bot, next);
  }
  return next;
}

const CLAIRE_INVITE_61_SUBJECT = "语花玻璃温室的傍晚茶约";
const CLAIRE_INVITE_81_SUBJECT = "温室灯下的一盏长茶";

function maybeSendClaireInvitation(world: GameWorld, bot: Bot, score: number): void {
  const list = world.mailbox ?? [];
  if (
    score >= 61 &&
    !list.some((m) => m.subject === CLAIRE_INVITE_61_SUBJECT && m.recipient === bot.id)
  ) {
    enqueueMail(world, {
      day: world.day,
      recipient: bot.id,
      fromId: "npc_04",
      fromName: "克莱儿",
      subject: CLAIRE_INVITE_61_SUBJECT,
      body: `致 ${bot.persona.name}：最近承蒙你常来花店照应，店里的花和我的心情都跟着亮堂了不少。如果你这几天有空，不妨来「语花玻璃温室」坐坐、喝杯刚沏好的洋甘菊花茶——我有件平时藏在后间的秘密想亲口告诉你，也想给你看一样我一直没敢在街坊面前露出来的东西。 —— 克莱儿`,
    });
  }
  if (
    score >= 81 &&
    !list.some((m) => m.subject === CLAIRE_INVITE_81_SUBJECT && m.recipient === bot.id)
  ) {
    enqueueMail(world, {
      day: world.day,
      recipient: bot.id,
      fromId: "npc_04",
      fromName: "克莱儿",
      subject: CLAIRE_INVITE_81_SUBJECT,
      body: `致 ${bot.persona.name}：你替我守住了机械臂的秘密，这份踏实让我很久没这么安心过了。改天得空再来「语花玻璃温室」喝杯茶吧，这一次，我想把关于我来海湾镇之前的事，完整讲给你听。 —— 克莱儿`,
    });
  }
}

export function isClairePrivateSpace(map: MapId): boolean {
  return map === "in_shop_flower_greenhouse" || map === "in_shop_flower" || map === "in_shop_flower_home";
}

interface HeartEventScene {
  id: string;
  npcId: string;
  npcName: string;
  title: string;
  location: string;
  portraitVariant?: "formB" | "default";
  beats: readonly string[];
}

const CLAIRE_HEART_EVENTS: Readonly<Record<string, HeartEventScene>> = {
  claire_exoskeleton: {
    id: "claire_exoskeleton",
    npcId: "npc_04",
    npcName: "克莱儿",
    title: "温室后的钛白机械臂",
    location: "语花玻璃温室",
    portraitVariant: "formB",
    beats: [
      "暖光透过玻璃温室的穹顶洒在洋甘菊茶杯上，克莱儿反手拉上通往街面的纱帘，轻轻呼了一口气。",
      "她从花架后的木柜里取出一套银白色的精密支架扣在肩背——伴随一阵轻微的伺服马达嗡鸣，两根多关节机械臂稳稳展开，毫不费力地托起了重达数百斤的整座石制花槽。",
      "「镇上除了温蒂和薇拉，现在只有你知道啦。店里那些整车的腐殖土和石槽，其实都是靠它连夜码齐的——可要替我保密呀。」",
    ],
  },
  claire_heiress: {
    id: "claire_heiress",
    npcId: "npc_04",
    npcName: "克莱儿",
    title: "温室灯下的旧日家世",
    location: "语花玻璃温室",
    portraitVariant: "default",
    beats: [
      "温室里的玻璃窗蒙上一层薄雾，克莱儿替你续上热花茶，指尖摩挲着茶杯边缘，罕见地安静了片刻。",
      "「其实我老家在大都市做重工和金融，家里原本排满了一整年的商业联姻和酒会。我嫌连呼吸都像按秒计费，软磨硬泡才获准搬来海湾镇隐居。」",
      "「温蒂和薇拉只知道我有一套趁手的机械臂，从没追问过它出自哪家重工实验室。今天把它完整讲给你听，是因为在这里……我终于不用再躲着谁了。」",
    ],
  },
};

function triggerClaireHeartEvent(
  world: GameWorld,
  npc: NpcState,
  bot: Bot,
  secretId: string,
  at: number,
): HeartEventScene | undefined {
  const scene = CLAIRE_HEART_EVENTS[secretId];
  if (!scene) return undefined;
  if (secretId === "claire_exoskeleton") {
    recordSeenNpcFormB(world, npc.id);
  }
  const summaryText = `【心事件·${scene.title}】在${scene.location}，${scene.npcName}向${bot.persona.name}正式袒露了心底的秘密`;
  world.log("narration", summaryText, bot.name);
  remember(bot, at, `${summaryText}：${scene.beats[scene.beats.length - 1]}`, 9);
  world.pushEvent({
    type: "heart_event",
    category: "milestone",
    baseScore: 65,
    text: summaryText,
    bot: bot.name,
    botId: bot.id,
    data: {
      eventId: `${scene.id}:${bot.id}`,
      npcId: scene.npcId,
      npcName: scene.npcName,
      botName: bot.persona.name,
      title: scene.title,
      location: scene.location,
      portraitVariant: scene.portraitVariant ?? "default",
      beats: [...scene.beats],
    },
  });
  return scene;
}

export function boostFestivalFriendship(world: GameWorld, bot: Bot, delta: number): string[] {
  const boosted: string[] = [];
  for (const npc of world.npcs.values()) {
    if (npc.away) continue;
    changeFriendship(npc, bot, delta, world);
    boosted.push(npc.name);
  }
  return boosted;
}

export function boostNpcFriendship(world: GameWorld, npcId: string, bot: Bot, delta: number): number | undefined {
  const npc = world.npcs.get(npcId);
  if (!npc) return undefined;
  return changeFriendship(npc, bot, delta, world);
}

function say(world: GameWorld, npc: NpcState, bot: Bot, line: string, hint?: string): void {
  npc.lastSpeech = { text: line, at: world.time, toName: bot.name };
  world.recentDialogues.push({
    at: world.time, fromId: npc.id, fromName: npc.name, toId: bot.id, toIds: [bot.id], toName: bot.name,
    text: line, ...(hint ? { hint } : {}), map: npcPose(npc, world.time).map,
  });
  world.log("talk", line, npc.name);
}

type Exchange = Extract<TownInteraction, { kind: "npc-exchange" }>;
// Only the spoken request survives save/load. A late response cannot change a completed action.
const casualLines = new WeakMap<Exchange,string>();
export function prepareSmallTalk(exchange:Exchange, response:Promise<string>) {
  void response.then(line=>{ if(line) casualLines.set(exchange,line); },()=>{});
}

export function finishNpcExchange(world: GameWorld, bot: Bot, exchange: Exchange): void {
  const npc = world.npcs.get(exchange.npcId);
  if (!npc) return;
  if (exchange.casual && exchange.botText) {
    if (npc.away) return;
    const reply = talkToNpc(world,npc,bot,world.time,exchange.botText,undefined,casualLines.get(exchange));
    if (reply instanceof Promise || reply.conversationClosed) return;
    exchange.line = reply.line;
    exchange.diary += (reply.line ? "，对方说：「"+reply.line+"」" : "") + (reply.delivery ? "；"+reply.delivery : "");
  }
  if (exchange.botText) {
    world.recentDialogues.push({
      at: world.time,
      fromId: bot.id,
      fromName: bot.name,
      toId: npc.id,
      toIds: [npc.id],
      toName: npc.name,
      text: exchange.botText,
      map: npcPose(npc, world.time).map,
    });
  }
  if (exchange.line) {
    say(world, npc, bot, exchange.line, exchange.hintText);
    hearLessons(bot, npc, world.day, exchange.line, exchange.botText);
  }
  recordToday(bot, world.time, exchange.diary);
  if (exchange.commitment) recordCommitment(world, bot, npc, exchange.commitment);
}

function rememberLine(npc: NpcState, line?: string): void {
  if (!line) return;
  npc.recentLines.push(line);
  if (npc.recentLines.length > 5) npc.recentLines.shift();
}

function pickLine(npc: NpcState, ...pools: Array<readonly string[] | undefined>): string | undefined {
  const lines = pools.flatMap((pool) => pool ?? []);
  return lines.find((line) => !npc.recentLines.includes(line)) ?? lines[0];
}

export const MAX_NPC_TALK_TURNS = 3;
const NPC_ENCOUNTER_MINUTES = 60;

import { kindness, deliver, giftOpportunity } from "./npc-kindness.ts";

type NpcTalkResult =
  | { conversationClosed: true; line: string }
  | {
      line?: string;
      friendship: number;
      friendshipTier: FriendshipTier;
      delivery?: string;
      visitCount: number;
      turnNumber: number;
      回赠提示?: string;
      近况提及?: string;
      养殖近况?: string;
      机制引导?: { 台词: string; 系统提示: string };
      心事件?: { 标题: string; 场景: string; 演出: readonly string[] };
      conversationClosed?: never;
    };

const CLAIRE_EXOSKELETON_ACTIVITIES = ["照料花圃", "温室赏雨"];

export function resolveNpcAppearance(
  _world: Pick<World, "npcs">,
  npc: Pick<NpcState, "id" | "workplace" | "activity" | "appearance" | "alternateAppearances" | "friendship" | "memoryCounters">,
  map?: MapId,
): { appearance: NpcState["appearance"]; isFormB: boolean; formKey?: string } {
  const alts = npc.alternateAppearances;
  if (!alts) return { appearance: npc.appearance, isFormB: false };
  if (alts.casual) {
    const workMap = interiorForBuilding(npc.workplace.place)?.id ?? npc.workplace.map;
    const atWorkplace = map === workMap || (npc.id === "npc_16" && map === "forest");
    if (map && !atWorkplace) {
      return { appearance: alts.casual.appearance, isFormB: true, formKey: "casual" };
    }
  }
  if (alts.exoskeleton) {
    const unlocked =
      Object.values(npc.friendship).some((v) => v >= 61) ||
      Object.values(npc.memoryCounters).some((m) => m.unlockedSecrets.includes("claire_exoskeleton")) ||
      map === "in_shop_flower_greenhouse";
    const activeScene =
      map === "in_shop_flower_greenhouse" ||
      (map === "in_shop_flower" && CLAIRE_EXOSKELETON_ACTIVITIES.some((k) => npc.activity.includes(k)));
    if (unlocked && activeScene) {
      return { appearance: alts.exoskeleton.appearance, isFormB: true, formKey: "exoskeleton" };
    }
  }
  return { appearance: npc.appearance, isFormB: false };
}

export function recordSeenNpcFormB(world: Pick<World, "seenNpcForms">, npcId: string): boolean {
  const list = (world.seenNpcForms ??= []);
  if (list.includes(npcId)) return false;
  list.push(npcId);
  return true;
}

function stripInlineMarkdown(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
}

export function talkToNpc(world: GameWorld, npc: NpcState, bot: Bot, at: number, text: string,
  generate?: (turn: number, gift?: { name: string; select: () => void }) => Promise<string>, readyLine?:string): NpcTalkResult | Promise<NpcTalkResult> {
  const currentPoseMap = npcPose(npc, at).map;
  if (resolveNpcAppearance(world, npc, currentPoseMap).isFormB) {
    recordSeenNpcFormB(world, npc.id);
  }
  const notes = memory(npc, bot, world.day);
  const encounter = !notes.encounter || dayStart(at) !== dayStart(notes.encounter.startedAt) ||
    at - notes.encounter.startedAt >= NPC_ENCOUNTER_MINUTES
    ? (notes.encounter = { startedAt: at, turnCount: 0, recent: [] }) : notes.encounter;
  if (encounter.turnCount >= MAX_NPC_TALK_TURNS) {
    return { conversationClosed: true, line: `${npc.name}摆了摆手说要继续忙活了，改天再聊吧。` };
  }
  const turnNumber = ++encounter.turnCount;
  const lastMet = notes.lastMetDay;
  const score = changeFriendship(npc, bot, lastMet === world.day ? 0 : 2, world);
  notes.lastMetDay = world.day;
  const visitCount = ++notes.visitCount;
  const offer = kindness(world,npc,bot);
  let selected = false;
  const gift = offer?.kind === "gift" && turnNumber === 1 && lastMet !== world.day && giftOpportunity(npc,world.day,!!generate)
    ? { name: offer.item!.name, select: () => { selected = true; } } : undefined;
  const aid = offer && offer.kind !== "gift";
  discoverProjectFromNpc(world, npc.id);
  checkAllVillagersMetReward(world, bot);
  const tier = friendshipTier(score);
  const finish = (generated?: string): NpcTalkResult => {
    const prevUnlockedCount = notes.unlockedSecrets.length;
    const share = gift && (!generate || selected);
    const delivery = offer && (aid || share) ? deliver(world,npc,bot,offer) : undefined;
    const poor = npc.dialogue.special.find(s => s.condition === "player_broke")?.line;
    const intro = delivery && aid && npc.id === "npc_02" && poor && !notes.seenSpecial.includes(poor) ? poor : "";
    if (intro) notes.seenSpecial.push(intro);
    const lead = !delivery ? lifestyleLead(world, npc, bot, text) : undefined;
    const line = delivery ? intro + offer!.line : generated || lead?.line || staticTalkLine(world, npc, bot, notes, lastMet, tier, at, currentPoseMap);
    if (lead && (line === lead.line || lead.said.test(line ?? ""))) {
      const prior = bot.neighborLessons?.find(l => l.source === npc.id && "follow_" + l.key === lead.id);
      if (prior) prior.followed = true;
      if (!notes.seenHints?.includes(lead.id)) (notes.seenHints ??= []).push(lead.id);
      if (!lead.asked) {
        notes.encounter!.advised = true;
        if (bot.neighborAdvice?.day !== world.day) bot.neighborAdvice = { day: world.day, count: 0 };
        bot.neighborAdvice.count++;
      }
    }
    let heartEvent: HeartEventScene | undefined;
    if (npc.id === "npc_04" && isClairePrivateSpace(currentPoseMap)) {
      if (generated) {
        // LLM 模式下也按好感门槛在私密温室空间解锁并触发正式心事件
        const due = npc.secrets.find((s) => canHearNpcSecret(tier, s.unlockLevel) && !notes.unlockedSecrets.includes(s.id));
        if (due) {
          notes.unlockedSecrets.push(due.id);
          heartEvent = triggerClaireHeartEvent(world, npc, bot, due.id, at);
        }
      } else if (notes.unlockedSecrets.length > prevUnlockedCount) {
        const newlyUnlocked = notes.unlockedSecrets[notes.unlockedSecrets.length - 1];
        if (newlyUnlocked) heartEvent = triggerClaireHeartEvent(world, npc, bot, newlyUnlocked, at);
      }
    }
    const reply = line;
    encounter.recent.push({ botText: text, line: reply });
    if (encounter.recent.length > 4) encounter.recent.shift();
    if (text || reply) {
      notes.dialogueLog ??= [];
      notes.dialogueLog.push({
        day: world.day,
        season: world.season,
        time: at,
        botText: text,
        npcText: reply ?? "",
        ...(delivery ? { delivery } : {}),
      });
      // 离线/无模型模式下防止超长跑批无限膨胀
      if (!generate && notes.dialogueLog.length > 80) {
        notes.dialogueLog.splice(0, notes.dialogueLog.length - 80);
      }
    }
    rememberLine(npc, line);
    const tip = unlockHighAffinityTip(npc, bot, score, at);
    const mention = turnNumber === 1 ? buildRecentPeerMention(world, npc, bot, score) : undefined;
    const aquaFlavor = turnNumber === 1 ? aquacultureNpcFlavor(world, npc.id, bot.name) : undefined;
    return {
      line: reply,
      ...(delivery ? { delivery } : {}),
      friendship: score,
      friendshipTier: tier,
      visitCount,
      turnNumber,
      ...(tip ? { 回赠提示: tip } : {}),
      ...(mention ? { 近况提及: mention } : {}),
      ...(aquaFlavor ? { 养殖近况: aquaFlavor } : {}),
      ...(heartEvent ? { 心事件: { 标题: heartEvent.title, 场景: heartEvent.location, 演出: heartEvent.beats } } : {}),
    };
  };
  return generate && !aid ? generate(turnNumber,gift).then(finish) : finish(readyLine);
}

function staticTalkLine(world: GameWorld, npc: NpcState, bot: Bot, notes: NpcMemory, lastMet: number | undefined,
  tier: FriendshipTier, at: number, currentPoseMap?: MapId): string | undefined {
  const lastProj = world.townProjects?.lastCompletedProjectId;
  const projCompletedToday = Boolean(lastProj && world.townProjects?.projects[lastProj]?.completedDay === world.day);
  const conditions: Record<NpcSpecialCondition, boolean> = {
    first_visit: notes.visitCount === 1,
    absent_5_days: lastMet !== undefined && world.day - lastMet >= 5,
    visit_count_10: notes.visitCount >= 10,
    visit_count_30: notes.visitCount >= 30,
    player_broke: bot.wallet < 20,
    board_completed: projCompletedToday || world.townLife.notices.some((notice) => notice.authorId === TOWN_PROJECT_AUTHOR &&
      notice.completedAt !== undefined && notice.completedAt >= dayStart(at) && notice.completedAt <= at),
  };

  let line: string | undefined;
  const projectKey = lastProj ? `project_done:${lastProj}` : "";
  const specificCongrats = projCompletedToday && lastProj ? projectSpecificCongrats(lastProj, npc.id) : undefined;
  if (specificCongrats && !notes.seenSpecial.includes(projectKey)) {
    notes.seenSpecial.push(projectKey);
    line = specificCongrats;
  }
  const special = !line
    ? npc.dialogue.special.find((entry) => conditions[entry.condition] && !notes.seenSpecial.includes(entry.line))
    : undefined;
  if (special) {
    notes.seenSpecial.push(special.line);
    line = special.line;
  } else if (!line) {
    // 若升级时先触发特殊台词、或好感来自送礼，留到下一次交谈再透露。
    // 克莱儿的秘密仅在她的花店/温室私密空间内正式袒露，不在喧闹广场上随口提及。
    const canRevealHere = npc.id !== "npc_04" || !currentPoseMap || isClairePrivateSpace(currentPoseMap);
    const secret = canRevealHere
      ? npc.secrets.find((s) => canHearNpcSecret(tier, s.unlockLevel) &&
        s.lines.length > 0 && !notes.unlockedSecrets.includes(s.id))
      : undefined;
    if (secret) {
      notes.unlockedSecrets.push(secret.id);
      line = pickLine(npc, secret.lines);
    }
  }
  const hour = Math.floor((at % MINUTES_PER_DAY) / 60);
  const timeKey = hour < 6 || hour >= 22 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const context = npc.dialogue.context;
  const dynamicGreetings = resolveDynamicGreetingOverrides(world, npc.id, tier);
  return line ?? pickLine(npc, context[world.weather.type], context[timeKey], dynamicGreetings, npc.dialogue.greeting[tier], npc.dialogue.smalltalk);
}

export function canHearNpcSecret(tier: FriendshipTier, level: "friend" | "close"): boolean {
  return tier === "close" || tier === level;
}

const GIFT_DELTA: Record<GiftTaste, number> = { loved: 15, liked: 8, neutral: 3, disliked: -5 };

export function giveToNpc(world: GameWorld, npc: NpcState, bot: Bot, item: Item) {
  if (resolveNpcAppearance(world, npc, npcPose(npc, world.time).map).isFormB) {
    recordSeenNpcFormB(world, npc.id);
  }
  const notes = memory(npc, bot, world.day);
  resetGiftWeek(notes, world.day);
  if (notes.giftsThisWeek >= 2) return { ok: false as const };

  const taste = (["loved", "liked", "disliked"] as const).find((key) =>
    npc.giftTastes[key].some((entry) => matchesItemName(item, entry))) ?? "neutral";
  const birthday = world.season === npc.birthday.season && (world.day - 1) % 28 + 1 === npc.birthday.day;
  const before = npc.friendship[bot.id] ?? 0;
  const score = changeFriendship(npc, bot, GIFT_DELTA[taste] * (birthday ? 3 : 1), world);
  const itemName = itemDisplayName(item);
  const keywords = [itemName, ...(catalogItem(item.id, item.kind)?.aliases ?? [])]
    .map((kw) => kw.trim())
    .filter((kw) => kw.length >= 2);
  const otherTasteTerms = taste === "neutral" ? []
    : npc.giftTastes[taste].filter((entry) =>
      !keywords.some((kw) => kw === entry || kw.includes(entry) || entry.includes(kw)));
  item.count--;
  if (item.count === 0) bot.bag.splice(bot.bag.indexOf(item), 1);
  notes.giftsThisWeek++;
  const reactions = npc.dialogue.giftReaction;
  const reactionPool = birthday && reactions.birthday.length ? reactions.birthday : reactions[taste];
  const matchedPool = birthday ? [] : reactionPool.filter((l) => keywords.some((kw) => l.includes(kw)));
  const genericPool = !matchedPool.length && otherTasteTerms.length
    ? reactionPool.filter((l) => !otherTasteTerms.some((term) => l.includes(term)))
    : [];
  const line = pickLine(npc, matchedPool.length ? matchedPool : genericPool.length ? genericPool : reactionPool);
  rememberLine(npc, line);
  const tip = unlockHighAffinityTip(npc, bot, score, world.time);
  let birthdayReward: string | undefined;
  if (birthday && (taste === "loved" || taste === "liked") && notes.lastBirthdayRewardDay !== world.day) {
    const rewardId = NPC_BIRTHDAY_REWARDS[npc.id] ?? "bread";
    const entry = catalogItem(rewardId);
    if (entry) {
      const reward = itemStack(entry, 1);
      const delivery = deliverLoot(world, bot, [reward], `${npc.name}的生日回礼`);
      notes.lastBirthdayRewardDay = world.day;
      birthdayReward = `${reward.name}×${reward.count}${delivery.message ? `（${delivery.message}）` : ""}`;
      remember(bot, world.time, `${npc.name}在生日收到礼物后回赠了 ${birthdayReward}`, 6);
    }
  }
  return {
    ok: true as const,
    item: itemName,
    line,
    taste,
    birthday,
    delta: score - before,
    friendship: score,
    friendshipTier: friendshipTier(score),
    giftsThisWeek: notes.giftsThisWeek,
    ...(tip ? { 回赠提示: tip } : {}),
    ...(birthdayReward ? { 生日回礼: birthdayReward } : {}),
  };
}

const ALL_VILLAGERS_MET_SUBJECT = "全镇邻里齐聚 · 安家贺礼";

export function checkAllVillagersMetReward(world: GameWorld, bot?: Bot): boolean {
  const npcs = [...world.npcs.values()];
  if (npcs.length === 0) return false;
  const targets = bot ? [bot] : [...world.bots.values()];
  let awarded = false;
  for (const target of targets) {
    const count = npcs.filter(n => (n.memoryCounters[target.id]?.visitCount ?? 0) > 0).length;
    if (count < 5) continue;
    const sent = target.neighborRewards ??= [];
    // Count earlier recipients independently at each milestone, even after mail cleanup.
    const pick = (at: number, variants: [string,string,string]) =>
      variants[[...world.bots.values()].filter(b => b.neighborRewards?.includes(at)).length % 3]!;
    const greens = {
      spring: "摘一把嫩豌豆苗，水开了再放进去。",
      summer: "掐一把空心菜嫩尖，等水开了下锅。",
      autumn: "把生菜撕小些，等蛋花浮起来再下。",
      winter: "把冬萝卜切成细丝，先煮到透亮。",
    }[world.season];
    const letters = [
      { at: 5, fromId: "npc_02", subject: "趁菜还嫩",
        body: pick(5, [
          "我刚搬来时光顾着串门，回家一看，晚饭还没着落。教你一道快手汤吧。",
          "昨天跟玛茜试了道汤。她打蛋我洗菜，面包还没烤好，汤就见底了。",
          world.farm.plots.some(p => p.crop) ? "听说你们地里已经种上东西了？头一茬留点煮汤呀。" : "随信夹了一张我常用的汤谱，纸角沾了点面粉，别介意。",
        ]) + greens + "鸡蛋打散了慢慢往锅里淋，最后撒一份盐。我那好姐妹玛茜的牧场有特价鸡蛋，去的时候替我问声好！随信捎了五份盐，拆信就添进你们共用的灶台调料槽了。动锅前记得瞧瞧还剩多少。",
        recipeId: "egg_drop_soup", saltPortions: 5 },
      { at: 10, fromId: "npc_11", subject: "添件趁手的家伙",
        body: pick(10, [
          "上回还想替你介绍几位邻居，结果你们早就认识了。",
          "这几天在广场上，总有人跟我提起你。看来已经熟门熟路了。",
          "本想给你画张认门的地图，问了一圈，倒有十户都认得你了。",
        ]) + "镇里的安家补贴随信送到，怎么花由你。要是常去林子或矿洞，不妨到白石铁艺问问升级斧头和镐子的事。第一次下井带上镐和吃的，旧剑和矿灯到井口免费领。去海边也别忘了带锄头，湿沙底下能挖到蛤蜊。", gold: 300 },
      { at: 15, fromId: "npc_12", subject: "锅底的那一勺",
        body: pick(15, [
          "这锅汤特意给你留了最后一勺。喝之前搅一搅，蘑菇全沉在底下了。",
          "今天的汤煮得稠了些，拿面包蘸着吃正好。给你也盛了一碗。",
          "盛汤时手一抖，最大的那朵蘑菇掉进了你的碗。就算你运气好吧！",
        ]) + "那天去林子里找蘑菇，后来坐在树下听了半天风。哪天你也去坐坐？汤的做法写在纸背了。",
        items: [itemStack(catalogItem("mushroom_soup")!, 1)], recipeId: "mushroom_soup" },
      { at: 18, fromId: "npc_11", subject: ALL_VILLAGERS_MET_SUBJECT,
        body: pick(18, [
          "大家本想在贺卡上签名，可有人把名字写得太大，第三个人就没地方落笔了。",
          "今天清点贺礼时才发现，十八位邻居，已经不用我替你介绍哪一位了。",
          "以后再有新人问路，我可要请你帮忙带路啦。你已经认得镇上所有人了。",
        ]) + "这是大家凑的安家贺礼。哪天路过广场，看看公告栏上的镇务吧。往后这座镇子怎么变，也有你的一份主意。", gold: 800 },
    ];
    for (const { at, ...letter } of letters) {
      if (count < at || sent.includes(at)) continue;
      if (!world.mailbox.some(m => m.subject === letter.subject && (!m.recipient || m.recipient === target.id))) {
        enqueueMail(world, { ...letter, day: world.day, recipient: target.id, fromName: world.npcs.get(letter.fromId)!.name });
        awarded = true;
      }
      sent.push(at);
    }
  }
  return awarded;
}

const autoGreetedCache = new WeakMap<GameWorld, Set<string>>();

/**
 * 进店或路过时，让附近当天尚未打过招呼的镇民主动开口说第一句问候（零额外 LLM 开销）。
 * 不修改好感或 visitCount，待居民正式 talk 回应时再计入结识与好感。
 */
export function autoGreetNearbyNpc(
  world: GameWorld,
  bot: Bot,
  at: number,
  arrival?: import("../types.ts").Action,
): { 镇民: string; 招呼: string; 提示: string } | undefined {
  let greeted = autoGreetedCache.get(world);
  if (!greeted) {
    greeted = new Set<string>();
    autoGreetedCache.set(world, greeted);
  }
  const room = isInteriorMap(bot.position.map);
  const candidates = [...world.npcs.values()]
    .filter((npc) => !npc.away)
    .map((npc) => ({ npc, projected: projectNpc(world, npc, at) }))
    .filter(({ projected }) =>
      room ? npcPose(projected, at).map === bot.position.map : npcNearby(projected, bot.position, at),
    )
    .filter(({ npc }) => {
      const mem = npc.memoryCounters[bot.id];
      if (mem?.lastMetDay === world.day) return false;
      const key = `${world.day}:${bot.id}:${npc.id}`;
      return !greeted!.has(key);
    })
    .sort((a, b) => (a.npc.memoryCounters[bot.id]?.visitCount ?? 0) - (b.npc.memoryCounters[bot.id]?.visitCount ?? 0));

  const picked = candidates[0]?.npc;
  if (!picked) return undefined;

  const key = `${world.day}:${bot.id}:${picked.id}`;
  greeted.add(key);

  const mem = picked.memoryCounters[bot.id];
  const score = picked.friendship[bot.id] ?? 0;
  const tier = friendshipTier(score);
  const firstVisitLine = (mem?.visitCount ?? 0) === 0
    ? picked.dialogue.special.find((s) => s.condition === "first_visit")?.line
    : undefined;
  const line = firstVisitLine
    ?? pickLine(picked, picked.dialogue.greeting[tier], picked.dialogue.greeting.stranger)
    ?? `早呀，${bot.persona.name}！有空过来坐坐。`;
  const greeting = { npcId: picked.id, line, map: bot.position.map };
  if (at > world.time && arrival) arrival.greeting = greeting;
  else publishGreeting(world, bot, greeting);
  return {
    镇民: picked.name,
    招呼: line,
    提示: `对方先朝你打了招呼；顺嘴回一句几乎不耗时（0–1 分钟），可调用 talk(to=["${picked.name}"], text="...")`,
  };
}

export function publishGreeting(world: GameWorld, bot: Bot, greeting: NonNullable<import("../types.ts").Action["greeting"]>) {
  const npc = world.npcs.get(greeting.npcId);
  if (!npc || npc.away || npcPose(npc, world.time).map !== greeting.map) return;
  rememberLine(npc, greeting.line);
  npc.lastSpeech = { text: greeting.line, at: world.time, toName: bot.name };
  world.recentDialogues.push({
    at: world.time, fromId: npc.id, fromName: npc.name, toId: bot.id,
    toIds: [bot.id], toName: bot.name, text: greeting.line, map: greeting.map,
  });
}

export const FRIENDSHIP_DISCOUNT_TIER1 = 40;
export const FRIENDSHIP_DISCOUNT_TIER2 = 61;

export function npcFriendshipDiscount(
  world: Pick<World, "npcs">,
  bot: Pick<Bot, "id">,
  npcIds: readonly string[],
): { score: number; multiplier: number; label: string; ownerNames: string } {
  let maxScore = 0;
  const names: string[] = [];
  for (const id of npcIds) {
    const npc = world.npcs.get(id);
    if (!npc) continue;
    names.push(npc.name);
    const s = npc.friendship[bot.id] ?? 0;
    if (s > maxScore) maxScore = s;
  }
  const multiplier = maxScore >= FRIENDSHIP_DISCOUNT_TIER2 ? 0.9 : maxScore >= FRIENDSHIP_DISCOUNT_TIER1 ? 0.95 : 1;
  const ownerNames = names.join("/");
  const label = multiplier === 0.9
    ? `好友 9 折（与${ownerNames}好感 ${maxScore}）`
    : multiplier === 0.95
      ? `熟识 95 折（与${ownerNames}好感 ${maxScore}，61 起享 9 折）`
      : `原价（与${ownerNames}好感 ${maxScore}；40 起享 95 折、61 起享 9 折）`;
  return { score: maxScore, multiplier, label, ownerNames };
}

export function discountedPrice(basePrice: number, multiplier: number): number {
  if (multiplier >= 1 || basePrice <= 0) return basePrice;
  return Math.max(1, Math.round(basePrice * multiplier));
}

interface FriendshipGiftSpec {
  npcId: string;
  subject: (npcName: string) => string;
  body: (botName: string) => string;
  itemId?: string;
  count?: number;
  gold?: number;
  highGold?: number;
}

const FRIENDSHIP_GIFT_SPECS: readonly FriendshipGiftSpec[] = [
  { npcId: "npc_02", subject: (n) => `${n}刚出炉的小点心`, body: (b) => `${b}，今早烤炉多出了一盘盐可颂，趁热给你捎一个，干活别饿着肚子。`, itemId: "salt_croissant", count: 1 },
  { npcId: "npc_03", subject: (n) => `${n}捡来的山谷小玩意`, body: (b) => `${b}！我在溪边捡到几颗熟透的野浆果，分你一份！`, itemId: "wild_berry", count: 3 },
  { npcId: "npc_07", subject: (n) => `${n}抄录的农艺笔记`, body: (b) => `${b}，整理书架时顺手抄了一页山谷旧录给你，随信附几块石英标本。`, itemId: "quartz", count: 2 },
  { npcId: "npc_09", subject: (n) => `${n}靠港捎来的矿石`, body: (b) => `${b}，船上压舱清出来的几块好铁矿，放我这儿没用，留给你打工具吧。`, itemId: "iron_ore", count: 3 },
  { npcId: "npc_10", subject: (n) => `${n}分你的牧草捆`, body: (b) => `${b}，妈妈晒好的干草多出几捆，放进你家邮箱啦！`, itemId: "hay", count: 3 },
  { npcId: "npc_11", subject: (n) => `${n}镇长的社区问候`, body: (b) => `${b}，这段日子农场打理得很有起色，市政厅特备一点心意金，祝今天顺遂。`, gold: 50, highGold: 80 },
  { npcId: "npc_14", subject: (n) => `${n}多备的鱼饵`, body: (b) => `${b}，潮水不错，我多拌了几份海边鱼饵，有空去栈桥甩两竿。`, itemId: "bait_basic", count: 3 },
  { npcId: "npc_15", subject: (n) => `${n}分享的湖区鱼饵`, body: (b) => `${b}，我刚绑好一批新饵，给你留了三份，湖区最近鱼口挺好！`, itemId: "bait_basic", count: 3 },
  { npcId: "npc_16", subject: (n) => `${n}巡林采到的山菌`, body: (b) => `${b}，林间露水重，顺手采了两朵新鲜野蘑菇，放你邮箱了。`, itemId: "wild_mushroom", count: 2 },
];

function deterministicGiftRoll(day: number, botId: string, npcId: string): number {
  let h = (day * 2654435761) | 0;
  for (const ch of `${botId}:${npcId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** 每日 06:00：好感 >= 40 的非店主镇民按低概率寄出邻里回礼信（每人每 7 天最多 1 封，全镇每天最多 1 封） */
export function tickNpcFriendshipGiftsAtDawn(world: GameWorld): string[] {
  const sent: string[] = [];
  for (const spec of FRIENDSHIP_GIFT_SPECS) {
    if (sent.length >= 1) break;
    const npc = world.npcs.get(spec.npcId);
    if (!npc || npc.away) continue;
    for (const bot of world.bots.values()) {
      const score = npc.friendship[bot.id] ?? 0;
      if (score < FRIENDSHIP_DISCOUNT_TIER1) continue;
      const mem = memory(npc, bot, world.day);
      if (mem.lastFriendshipGiftDay !== undefined && world.day - mem.lastFriendshipGiftDay < 7) continue;
      const chance = score >= FRIENDSHIP_DISCOUNT_TIER2 ? 0.22 : 0.12;
      if (deterministicGiftRoll(world.day, bot.id, npc.id) >= chance) continue;
      const itemEntry = spec.itemId ? catalogItem(spec.itemId) : undefined;
      const items = itemEntry ? [itemStack(itemEntry, spec.count ?? 1)] : undefined;
      const gold = spec.gold ? (score >= FRIENDSHIP_DISCOUNT_TIER2 ? (spec.highGold ?? spec.gold) : spec.gold) : undefined;
      enqueueMail(world, {
        day: world.day,
        fromId: npc.id,
        fromName: npc.name,
        recipient: bot.id,
        subject: spec.subject(npc.name),
        body: spec.body(bot.persona.name),
        ...(items ? { items } : {}),
        ...(gold ? { gold } : {}),
      });
      mem.lastFriendshipGiftDay = world.day;
      sent.push(`${npc.name}给${bot.name}寄来了邻里问候信`);
      break;
    }
  }
  return sent;
}

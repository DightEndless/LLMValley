import { appetiteCue } from "../core/appetite.ts";
// ============================================================
// 提示词按变动频率排列：世界规则 → 人设 → 记忆前缀 → 实时状态。
// ============================================================

import { voiceCue } from "../ai/voice.ts";
import { roomTelevision, recallTV } from "../core/television.ts";
import { plansFor } from "../core/joint-plans.ts";
import { waterStatus, wateringSchedule } from "../core/watering-schedule.ts";
import { fishingBait } from "../data/items.ts";
import { recall } from "../core/growth.ts";
import type { Bot, AreaId, Item, Plot, Position, UserChatMessage } from "../types.ts";
import { formatClock, formatTimeOfDay, periodForDay, seasonForDay, DAYS_PER_SEASON, DAYS_PER_WEEK } from "../core/time.ts";
import { recentUserChatHistory, formatIncomingUserMessages } from "../core/comm.ts";
import { activateRelevantLore } from "../core/notes.ts";
import { SEASON_LABEL, formatOpenCommitments } from "../core/day-prefix.ts";
import { recallMoments } from "../core/memory.ts";
import {fieldMemory} from "../core/valley-notes.ts";
import { bagUsage, bagCapacity, chestCapacity, formatStarTag, itemSellPrice } from "../core/inventory.ts";
import { facilitySlots, machineLabel, patchSprinklerCount } from "../core/crafting.ts";
import { contextualCompendiumHints } from "../core/compendium.ts";
import { mailPreview, unclaimedMailCount, unreadMailCount } from "../core/mailbox.ts";
import { familiarExperts } from "../core/tutorial-hints.ts";
import { lessonRecall } from "../core/neighbor-lessons.ts";
import { livestockSummary } from "../core/livestock.ts";
import { researchSummary } from "../core/research.ts";
import { CULINARY_RECIPES, canCookAtFarmhouse, formatCulinaryIngredients, formatPantrySummary, isRecipeUnlocked } from "../core/culinary.ts";
import { automationSummary } from "../core/automation.ts";
import { ensureTownProjects, goalProjectGapText, townProjectsSummary, trapForecast } from "../core/town-projects.ts";
import { isMultiResidentWorld, publicTreasuryBalance } from "../core/public-treasury.ts";
import { cropByName, itemDisplayName } from "../data/game-data.ts";
import type { GameWorld } from "../core/world.ts";
import {survey,deadline,sackHints,mineNotebook} from "../core/shallow.ts";
import { computeFarmPatches } from "../core/farm-patches.ts";
import { farmObstacleSummary } from "../core/farm-obstacles.ts";
import { describeDestinations, MAP_LABEL } from "./tools.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { fishingSpotDecay } from "../data/fish.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { socialContext } from "../core/town-life.ts";
import { sharedActivitiesFor } from "../core/shared-activities.ts";
import { residentRelationshipContext } from "../core/resident-relationships.ts";
import { BOOKS } from "../data/town-life.ts";
import { npcTipText } from "../core/npcs.ts";
import { ARMOR_TIERS, WEAPON_TIERS, botCombatStats, botGear } from "../core/mine.ts";
import { describeAppearance } from "../character/wardrobe-catalog.ts";
import { publicResidents } from "../core/public-residents.ts";
import { buildLocalTextView } from "../render/text-map.ts";
import { paymentFacts } from "../core/wallet-ledger.ts";
import { projectResources } from "../core/resource-timeline.ts";
import { residentPosition } from "../core/resident-presence.ts";

const AREA_LABEL: Record<AreaId, string> = {
  north_field: "北边田",
  east_field: "东边田",
  south_field: "南边田",
};

const WORLD_RULES = `## 你所在的地方
拉拉米山谷临海一侧的「海湾镇」。你有一座农场，正在学着把它经营起来。

## 你怎么做事
- 你可以连着做很多件事，不用每做一件就停下来汇报
- 已确定的连续动作可一次返回多个工具调用，按顺序执行。翻地、播种、浇水优先合用一次 farm 的 steps；需要看结果再决定的事留到下一轮。只向镇民打招呼、无需等答复时用 talk 的 casual=true。
- 每做完一件事，你会看到结果（成功了还是失败、花了多少时间）
- 事情做不成的时候，你会收到原因，可以换个做法
- 当你觉得这一轮差不多了，调用 done 收尾

## 注意
- 根据本轮上下文直接行动；缺少具体地标、距离或最新状态时再用 look。
- 想看当前地图的俯视标注图时用 see，不消耗时间或体力。
- 今日概览是早上 06:00 的记录；查最新天气、约定请用 look，查公告请去公告栏。
- 用 search_memory 搜索已归档的日记、周记和月记；用 expand_memory 按 M1、W2、D14 这样的编号查看详情。
- 遇到熟人，想想上回相处得怎样，再决定要不要搭话、帮忙或留点空间。愿望可以慢慢来。想长久记住的感受可用 reflect_self 留下。
- 一瞬间的期待、犹豫、懊恼，或忽然想起某个人，都可以在 done 或 sleep 的 aside 里用自己的口吻写一句。那是你没说出口的心声，不用总结任务或评价自己像不像某种人。平淡时留空。
- 用 read_note / write_note 查阅或记录长期主题笔记（玩法规律、镇民喜好、长期计划），相关个人笔记也会按关键词自动载入今日积压记忆。
- 只选地点和要做的事，不用报坐标。田间工具和 visit 会自动跨地图走到作业格、店门口或地标。
- 日常采购直接 visit(place=店名, action="buy", item=商品名, count=数量)，不清楚货品或服务就先 browse，不必找店主。想听推荐才聊天；报价不等于买到，付款成功后再使用。别同时确认报价和另下同一单。
- 同一次回复中可以连续发出多个确定性的工具调用（例如同轮直接连排 go + visit/craft/store + done），能明显减少停表等待，不必每做一步都单发一次请求。
- 传话排队后，反复 look 不会等来回复；先做其他事或 done。
- 世界时间在本轮思考中不动；用工具返回的 remaining_minutes 看还能安排多久，look 的 scheduledUntil 是已排到的时刻。临近收工可少做几格（count）。
- 体力用完会做不动事；走路本身不消耗体力；天黑了、累了就该睡觉
- 你住在山谷里。安排生活时可以精确计算；跟居民和镇民说话时，讲你经历了什么、在意什么。把工具结果理解成眼下的事情，如“明早能出炉”。需要商量数量、时间或价钱就说准。
- 找附近镇民闲聊，可用 talk(to=["NPC名字"]) 听对方开场；已有招呼就直接接话，有事直说。先听完再接下一句，不预排多轮对白。
- 和镇民说话时，想想以你的性格会留意什么。初识留点距离，熟了可提确实一起经历过的事。用自己的语气说简短的现代中文，不靠方言、套近乎或江湖称呼装熟。闲聊只挑一件事，没被问到就不报库存、行程和收支。
- 多人同住时，用 talk(to=["搭档ID"], text="...") 远程传话。看到【队友近期动态】不必逐条回应。想分享就挑最想让对方知道的一件事；商量分工说清自己接哪件事、还需要什么，也可约共同活动。转交物品优先用 store 放进农舍共享储物箱让搭档用 take 取走。
- 按自己的性格和语速接话，不必沿用对方的口头禅。聊天里提到的事只代表谁说过什么。购买不等于吃喝，口头赌约不等于转账，猜测外观不等于亲眼看见。日记也按这个区别写。
- 合作农活用 shared_activity(action="propose", kind="labor", field="3号田", task="water", when="明天08:00")，可自定 count 和 peer_count。先看剩余工作；只算约定时段内开始且完成的动作，可分头干、代劳或协商改期。
- 想碰面时先用 shared_activity 提议 gathering，约好地点和时间窗；只说“等我”不会排期。临时有变就改期或取消并传话。
- 你是一个在过日子的人，不是任务执行器。有自己的节奏。`;

export function buildSystemPrompt(bot: Bot, opts?: { multiResident?: boolean; asSelf?: boolean }): string {
  const p = bot.persona;
  const multi = opts?.multiResident !== false;
  const rules = multi
    ? WORLD_RULES
    : WORLD_RULES.split(/\r?\n/u).filter((line) => !line.startsWith("- 多人同住时")).join("\n");
  const bond = p.userBond || (multi ? "远方的朋友" : "用户与 AI");
  const description = new Map([
    ["用户与 AI", "你知道自己是生活在虚拟山谷的 AI，对方是屏幕另一端的用户。你可以和对方聊两个世界的生活，按自己的意愿做决定。"],
    ["远方的朋友", "你和对方是住在两地的朋友，平时靠消息联系。"],
    ["家人", "对方是住在谷外的家人，彼此熟悉。"],
    ["初次相识", "你们从通信开始认识，熟悉程度随实际往来变化。"],
  ]).get(bond) ?? JSON.stringify(bond);
  const connection = "\n\n## 与你通信的人（用户）\n" + description + " 这是你们之间的关系，不适用于同住居民或镇民。按真实往来接话，不用定时汇报。";
  if (opts?.asSelf) return rules + "\n\n保留助手原身份，在山谷里使用入住时的名字。" + connection;
  return `${rules}${connection}

## 你是谁
你是 ${p.name}。
${p.background}
性格：${p.traits.join("、") || "随经历慢慢形成"}。说话方式：${p.speechStyle || "自然简短"}。
喜欢：${p.likes.join("、") || "未设定"}；不喜欢：${p.dislikes.join("、") || "未设定"}。`;
}

export function dailyEntries(log:readonly string[]){
  const out:string[]=[];
  let last="",total=0;
  for(const line of log){
    const dig=/^(\d\d:\d\d) ([^：]+：采得[^×]+×)(\d+)$/.exec(line);
    if(!dig){last="";out.push(line);continue;}
    if(last===dig[2]){
      total+=Number(dig[3]);
      out[out.length-1]=dig[1]+" "+last+total;
    }else{
      last=dig[2]!;
      total=Number(dig[3]);
      out.push(line);
    }
  }
  return out;
}
export function buildMemoryPrefix(bot: Bot, world: GameWorld): string {
  const week = periodForDay(world.day, DAYS_PER_WEEK);
  const month = periodForDay(world.day, DAYS_PER_SEASON);
  const allMonthly = bot.monthlyChronicles ?? [];
  const MAX_PROMPT_MONTHS = 12;
  const archivedMonthlyCount = Math.max(0, allMonthly.length - MAX_PROMPT_MONTHS);
  const monthly = archivedMonthlyCount > 0 ? allMonthly.slice(-MAX_PROMPT_MONTHS) : allMonthly;
  const weekly = bot.weeklyChronicles ?? [];
  const weeklies = monthly.some((entry) => entry.month === month.number) ? []
    : weekly.filter((entry) => entry.fromDay >= month.fromDay && entry.toDay <= month.toDay);
  const diaries = weekly.some((entry) => entry.week === week.number) ? []
    : bot.diary.filter((entry) => entry.day >= week.fromDay && entry.day <= world.day);
  const season = (entry: { season: string }) => SEASON_LABEL[entry.season] ?? entry.season;
  return [
    "【月记编年】",
    ...(archivedMonthlyCount > 0 ? [`- （更早的 ${archivedMonthlyCount} 个月已归档，可用 search_memory / expand_memory 查阅）`] : []),
    ...monthly.map((entry) => `- [M${entry.month}] 第 ${entry.month} 月（${season(entry)}，第 ${entry.fromDay}–${entry.toDay} 天）：\n${entry.text}`),
    "",
    "【本月周记】",
    ...weeklies.map((entry) => `- [W${entry.week}] 第 ${entry.week} 周（${season(entry)}，第 ${entry.fromDay}–${entry.toDay} 天）：\n${entry.text}`),
    "",
    "【本周日记】",
    ...diaries.flatMap((entry) => [
      `- [D${entry.day}] 第 ${entry.day} 天（${season(entry)}）：${entry.text}`,
      ...(entry.events ?? []).map((event) => `  - ${event}`),
    ]),
    "",
    bot.dayFrozenPrefix?.day === world.day ? bot.dayFrozenPrefix.text : "【今日概览】",
  ].join("\n");
}

type ContextOptions = {
  interrupted?: string;
  remainingMinutes?: number;
  chatOnly?: boolean;
  proactiveChat?: boolean;
  incomingUserMessages?: readonly UserChatMessage[];
};

export function townUpdates(world: GameWorld, bot: Bot) {
  const lines: string[] = [];
  const open = world.dailyCommissions.filter(c => c.completedAt === undefined && c.expiresDay >= world.day);
  for (const c of world.dailyCommissions) {
    if (c.completedAt === undefined) continue;
    const actor = world.bots.get(c.completedBy ?? "")?.name ?? "农场";
    lines.push(`${actor}${c.completedAt > world.time ? "已安排交付" : "已交付"}：${c.npcName}的${c.itemName}×${c.count}，无需重复交单`);
  }
  if (/委托|交单|交货/.test(bot.pocketNote ?? "")) {
    lines.push("核对旧便笺，只以当前委托为准：" + (open.map(c => c.npcName+"·"+c.itemName+"×"+c.count).join("、") || "暂无"));
  }
  for (const e of (world.farm.publicLedger ?? []).filter(e => e.day >= world.day-1 && e.at <= world.time && e.amount <= -100).slice(-2))
    lines.push(`第${e.day}天公账支出${-e.amount}G：${e.reason}`);
  for (const p of townProjectsSummary(world).projects)
    if (p.completedDay !== undefined && p.completedDay >= world.day-1) lines.push(p.name+"已完成");
  const labels: Record<string,string> = {cancelled:"取消",missed:"错过",expired:"过期",completed:"完成",declined:"婉拒",scheduled:"已定时间"};
  for (const a of (world.townLife.sharedActivities ?? []).filter(a => a.participants.includes(bot.id) && a.endsAt >= world.time-1440).slice(-3)){
    if (labels[a.status]) lines.push(a.title+"："+(a.outcomeSummary ?? labels[a.status])+"（"+formatClock(a.startsAt)+"）");
  }
  return lines.length ? "【农场播报】"+lines.join("；") : "";
}

export function buildContext(
  bot: Bot,
  world: GameWorld,
  extra: ContextOptions = {},
): string {
  return `${buildMemoryPrefix(bot, world)}\n\n${buildLiveContext(bot, world, extra)}`;
}

export function buildLiveContext(
  bot: Bot,
  world: GameWorld,
  extra: ContextOptions = {},
): string {
  const parts: string[] = [];

  parts.push("共享农田和库存只说明现状，队友动态和转述不是你的亲历。回顾时按本人记录核对谁做了什么；不确定就说农场发生了什么。排期不等于成功，交接以实际收发记录为准。");
  if (!extra.chatOnly && !bot.personalGoal) {
    parts.push("有自己想跨天推进的事，可用 personal_goal(action=start) 记下目标和下一步。明确答应别人的事用 commitment 登记，日常琐事不必立项。");
  }
  // 现在
  if (bot.pocketNote) parts.push("【随身便笺·上次留给自己的念头，以眼下情况为准】" + JSON.stringify(bot.pocketNote));
  if (bot.personalGoal) {
    const goal = bot.personalGoal;
    const initial = world.townProfile?.initialSeason;
    const startedSeason = seasonForDay(goal.startedDay, initial);
    const updatedSeason = seasonForDay(goal.updatedDay, initial);
    const seasonNote = updatedSeason !== world.season
      ? `（本目标立于${SEASON_LABEL[startedSeason]}季第${goal.startedDay}天、上次更新于${SEASON_LABEL[updatedSeason]}季，现已进入${SEASON_LABEL[world.season]}季，可按眼下情况继续、改名或放下）`
      : "";
    const goalView = extra.chatOnly ? projectResources(world, world.time) : undefined;
    const goalBot: Bot = goalView?.bots.get(bot.id) ? { ...bot, wallet: goalView.bots.get(bot.id)!.wallet, bag: goalView.bots.get(bot.id)!.bag } : bot;
    const goalWorld: GameWorld = goalView
      ? Object.assign(Object.create(world) as GameWorld, { farm: { ...world.farm, chest: goalView.chest } })
      : world;
    const projectGap = goalProjectGapText(goalWorld, goalBot, `${goal.title} ${goal.next}`);
    parts.push(
      "【我的长期目标】" + JSON.stringify(goal) +
      "。这是自己的打算，不能据此推断答应过别人。有进展再用 personal_goal 更新。" +
      seasonNote +
      (projectGap ? " " + projectGap : ""),
    );
  }
  const open = formatOpenCommitments(bot,world.day);
  const morning = bot.dayFrozenPrefix?.text.split("【未完约定】\n")[1]?.split("\n【")[0];
  if (bot.commitments.length && (!open.length || morning !== open.join("\n")))
    parts.push("【当前未完约定·以此为准，替代晨间记录】",...(open.length ? open : ["无"]));
  const updates = townUpdates(world, bot);
  if (updates) parts.push(updates);
  parts.push(
    `【现在】${formatTimeOfDay(world.time)} ${formatClock(world.time)}`,
  );
  if (extra.chatOnly) {
    parts.push(
      bot.asleep
        ? "【本轮模式】边玩边聊（你现在已经上床入睡休息中；收到消息只用 reply_user 迷糊或轻声回一句即可，不会起床也不算中断睡眠，回复完调用 done）。"
        : "【本轮模式】边玩边聊（仅可用 reply_user 回复用户与只读查看工具；当前正在进行的动作不会被中断，回复完请调用 done 结束本轮）。",
    );
  }
  if (!extra.chatOnly && extra.proactiveChat === false && !(extra.incomingUserMessages?.length)) {
    parts.push("【聊天设置】用户关闭了居民主动推送消息；本轮没有用户来信，请勿调用 reply_user（仅在收到用户新消息时再回复）。");
  }
  const remainingMinutes = extra.remainingMinutes ?? world.planFor(bot.id)?.remaining() ?? world.plan?.remaining();
  if (!extra.chatOnly && remainingMinutes !== undefined) {
    parts.push(`【本轮预算】还可安排 ${remainingMinutes} 游戏分钟（remainingMinutes；本轮最后一件跨图或长耗时动作可顺延完成，但须在 24:00（23:59）收工前结束；最后一道回家 go(home) 或睡觉 sleep 指令不受此上限拦截）。`);
  }

  // 你在哪
  const doing = bot.asleep ? " · 已入睡休息中" : bot.currentAction ? ` · 正在${actionLabel(bot.currentAction.type)}` : "";
  const projected = extra.chatOnly ? projectResources(world, world.time) : undefined;
  const projBotRes = projected?.bots.get(bot.id);
  const viewPos = extra.chatOnly ? residentPosition(world, bot) : bot.position;
  const viewBot: Bot = extra.chatOnly
    ? {
        ...bot,
        position: viewPos,
        energy: projBotRes?.energy ?? bot.energy,
        hunger: projBotRes?.hunger ?? bot.hunger,
        hp: projBotRes?.hp ?? bot.hp,
        wallet: projBotRes?.wallet ?? bot.wallet,
        bag: projBotRes?.bag ?? bot.bag,
      }
    : bot;
  const viewWorld: GameWorld = extra.chatOnly && projected
    ? Object.assign(Object.create(world) as GameWorld, {
        farm: {
          ...world.farm,
          plots: projected.plots,
          chest: projected.chest,
          storage: projected.storage,
        },
      })
    : world;
  parts.push(`【你在】${MAP_LABEL[viewBot.position.map] ?? viewBot.position.map}${doing}`);
  if (!extra.chatOnly && viewPos.map === "house") parts.push(roomTelevision(world, bot));
  parts.push(buildLocalTextView(viewWorld, viewBot));
  const missingHints = contextualCompendiumHints(viewWorld, viewBot.position.map);
  if (missingHints.length > 0) {
    parts.push(`【当地图鉴缺口】尚未收录：${missingHints.join("、")}`);
  }

  // 状态
  parts.push(
    `【状态】体力 ${Math.round(viewBot.energy)} · 饱腹 ${Math.round(viewBot.hunger)} · 健康 ${Math.round(viewBot.hp)} ${appetiteCue(viewBot.hunger)}`,
  );
  const gear = botGear(bot);
  const stats = botCombatStats(bot, world.day);
  const z=world.townLife.shallow;
  const mineText = z ? deadline(z,z.miners[bot.id]?.at)+(z.miners[bot.id]?.at?
    "；井下可远程 talk、进食、查阅和回复消息；每步用 mine(zone=shallow,choice=选项id,cycle,revision)，排好一步就 done，下一轮再看结果；留言只是居民原话。"+JSON.stringify(survey(z,bot,world.time)):
    "；mine(zone=shallow) 查路线，入井参数 "+JSON.stringify({zone:"shallow",choice:"enter",cycle:z.start,revision:survey(z,bot,world.time).revision})+"，首次免费领灯并用 weapon 自选长剑、双刃、战锤、长枪。"+(sackHints(z,world.time)??"")+(Object.values(z.rooms).some(r=>r.event?.left)?"井下有人受困，查现场救援方向，可先 talk 联系。":"")) : "带镐到矿口，mine(zone=shallow) 查当前路线。";
  if (z && !z.miners[bot.id]?.at && z.miners[bot.id]?.seen.length)
    parts.push("【矿区手记】"+mineNotebook(z,bot).join("；"));
  const statText = `攻 ${stats.atk}/防 ${stats.def}/敏 ${stats.agi}/抗 ${stats.res}${stats.buffLabel ? `[${stats.buffLabel}]` : ""}`;
  parts.push(`【装备】${WEAPON_TIERS[gear.weaponLevel]}（${gear.weaponLevel}级） · 护戒：${ARMOR_TIERS[gear.armorLevel]}（${gear.armorLevel}级） · 战力（${statText}） · ${mineText}`);
  parts.push(`【当前穿搭】${describeAppearance(bot.appearance)}`);
  const peers = publicResidents(world.bots.values(), bot.id);
  if (peers) parts.push(peers);
  if (bot.lastMineReport && bot.lastMineReport.day >= world.day - 1) {
    parts.push(`【上次矿区行动】第 ${bot.lastMineReport.day} 天·${bot.lastMineReport.summary}`);
  }
  const walletTag = isMultiResidentWorld(world) ? "【个人钱包（与搭档各自独立，公共支出走农场公账）】" : "【钱】";
  parts.push(`${walletTag}${Math.round(viewBot.wallet)} G`);
  if (isMultiResidentWorld(world)) {
    const payments = paymentFacts(world,bot.id).slice(-5);
    parts.push("交易以实际回执为准，对话和计划不代表交付。今日金币交接："+(payments.join("；") || "暂无记录"));
    const balances = (projected ?? projectResources(world, world.time)).bots;
    const peers = [...world.bots.values()].filter(peer => peer.id !== bot.id)
      .map(peer => `${peer.name} ${balances.get(peer.id)?.wallet ?? peer.wallet}G`);
    parts.push(`家庭资金：公共 ${publicTreasuryBalance(world)}G｜${peers.join("｜")}`);
  }
  const allNpcs = [...world.npcs.values()];
  const familiar = familiarExperts(world, bot);
  const lessons = lessonRecall(world, bot);
  if (lessons.length) parts.push("【街坊教过的事】" + lessons.join("；") + "。同伴碰到相似的难处时，可以聊聊。");
  parts.push("遇到不熟悉的事，可以问问懂行的街坊，他们也能介绍别人。" + (familiar.length ? "你认识的有：" + familiar.join("、") : ""));
  if (allNpcs.length > 0) {
    const unmet = allNpcs.filter((n) => (n.memoryCounters[bot.id]?.visitCount ?? 0) === 0);
    if (unmet.length > 0) {
      parts.push(
        `【邻里结识】已结识 ${allNpcs.length - unmet.length}/${allNpcs.length} 位镇民`,
      );
    }
  }
  parts.push(`【背包】${formatBag(viewBot.bag, bagCapacity(bot),bot.materialPouch)}`);
  if(!extra.chatOnly){
    const bait=viewBot.bag.filter(i=>i.count>0 && fishingBait(i.id)).map(i=>i.id+"×"+i.count);
    parts.push("吃东西只用背包现有食物，箱中物品先取。"+(bait.length?"可用鱼饵："+bait.join("、")+"，每竿耗一份，用完省略 bait。":"没有鱼饵，fish 省略 bait 即可空钩钓。"));
    parts.push("给居民传话：talk({to:居民ID列表,text:台词})；续聊用 thread_id 替换 to，仍须写 text。只有向附近镇民首次打招呼可省略台词。");
  }
  const recipes = CULINARY_RECIPES.filter(r => isRecipeUnlocked(bot,r));
  parts.push("【我会的食谱】" + recipes.map(r=>r.name).join("、") +
    "。图鉴是全镇收集记录。用 look(topic=recipes) 查材料和灶台条件，workshop 查两仓，chat 查玩家原话，knowledge 查已读书摘和看过的课程。");
  for (const c of bot.commitments.filter(c=>c.withId === "user" && !c.done)) {
    parts.push(`【对玩家的约定】${c.text}（第${c.dueDay}天到期，id=${c.id}）。` +
      (c.playerRequest ? "当时来信：" + JSON.stringify(c.playerRequest) : "") +
      "按约定时间重新核实。办妥后汇报用 reply_user(text=结果, completed_id=" + c.id + ")，不要重复登记。无需汇报才单用 complete_commitment。");
  }
  const resView = researchSummary(world, bot);
  const resText = resView.domains.map(d => `${d.name}${d.level}阶${d.spec ? `[${d.spec.name}${d.mastery ? "·"+d.mastery.name : d.level===5 ? "·待选大师" : ""}]` : d.level>=3 ? "[待选专精]" : ""}`).join(" · ");
  parts.push(`【图书馆研究${resView.libraryRenovated ? "·已翻新" : ""}】${resText}`);

  // 在镇上也要知道田里缺什么，才能决定买种子还是回田。
  parts.push("");
  parts.push("【农场】");
  const needsFarmProj = !extra.chatOnly && world.resourceTimeline.some((c) => c.plots?.length || c.chest?.length);
  const projFarm = needsFarmProj ? projectResources(world, world.time) : undefined;
  const actualFarm = projFarm
    ? Object.assign(Object.create(world) as GameWorld, { farm: { ...world.farm, plots: projFarm.plots, chest: projFarm.chest } })
    : viewWorld;
  parts.push(formatFarm(actualFarm, viewBot, (extra.incomingUserMessages ?? []).map(m=>m.text).join(" ")));

  // 能去哪
  parts.push("");
  parts.push(`【能去哪】${formatPlaces(viewBot.position)}`);
  if (viewBot.position.map === "farm") {
    const obs = farmObstacleSummary(world);
    const obsHint = obs.total > 0
      ? `；荒地尚有 ${obs.matureTrees} 棵成树、${obs.growingTrees} 株幼树、${obs.rocks} 块石头（需要木材或石头时，可就地调用 forage(node="farm_tree", count=5) 砍树获木材与树种、mine(node="farm_rock", count=5) 清石获石头，比跑森林/山区更省时；也可 till(area="new") 自由开垦）`
      : "；可用 till(area=\"new\") 自由开垦";
    parts.push(`【当地地标】农舍、出货箱、池塘${obsHint}。`);
  }
  if (viewBot.position.map === "town") {
    parts.push("【当地地标】麦金百货买种子、食品和鱼饵；红砖酒馆聚会或买外带餐点；语花买花种、花礼和花茶。温蒂诊所治疗、白石铁艺升级工具、瓦特工坊、木木木匠铺建造、钟楼市政厅、公告栏、图书馆。");
  }
  if (!bot.asleep) {
    if (world.time < 1080) parts.push("白天累了可以吃东西或小憩（nap）；就寝会睡到明早，想想今天还有什么想做的事。");
  }
  const social = socialContext(viewWorld, viewBot, world.time);
  const nearby = social.nearby.map((peer) => "npcId" in peer
    ? `${peer.name}（${peer.npcId}，${peer.role}，${peer.activity}，${world.npcs.get(peer.npcId)?.memoryCounters[bot.id]?.visitCount ? "好感 " + peer.friendshipTier : "还没打过招呼"}）`
    : `${peer.name}（${peer.botId}，关系 ${peer.relationship}${peer.visibleCue ? `，现场观察：${peer.visibleCue}` : ""}）`);
  parts.push(`【附近的人】${nearby.join("、") || "暂时没有"}`);
  const mentioned = [...world.bots.values(), ...world.npcs.values()]
    .filter(person => person.id !== bot.id && extra.incomingUserMessages?.some(msg => msg.text.includes(person.name)))
    .map(person => person.name);
  const recalled = recallMoments(bot,world.time,[
    ...mentioned,
    MAP_LABEL[viewBot.position.map] ?? "", ...social.nearby.map(p=>p.name),
    ...viewBot.bag.map(i=>i.name), ...bot.commitments.filter(c=>!c.done).map(c=>c.withName),
  ]);
  if (recalled.length) parts.push("【想起的往事·不是现况】"+JSON.stringify(recalled));
  const scene=fieldMemory(bot,world.time,(extra.incomingUserMessages??[]).map(m=>m.text).join(" "),recalled.map(m=>m.text));
  if(scene&&!bot.todayLog?.some(entry=>entry.endsWith(scene)))parts.push("【自己经历过的往事】"+scene);
  if (social.nearby.some(p => "botId" in p))
    parts.push("见面也可以各自忙。想说话时，按你和这个人的熟悉程度自然开口，不必交代行程。对方睡着了就让人安心睡。");
  const teammateBroadcasts = (world.townLife.teammateFeed ?? [])
    .filter((entry) => entry.day === world.day && entry.botId !== bot.id && entry.at <= world.time)
    .slice(-6);
  if (teammateBroadcasts.length) {
    parts.push(
      `【队友近期动态（自动播报，不是来信）】\n` +
      teammateBroadcasts.map((entry) => `- ${formatClock(entry.at)} ${entry.botName}：${entry.text}`).join("\n"),
    );
  }
  const unread = new Set(world.townLife.socialInbox?.filter(m=>m.botId===bot.id).map(m=>m.threadId));
  const current = social.threads.filter(t => unread.has(t.id) || (t.turns.at(-1)?.at ?? 0) >= world.time-30)
    .map(t => ({...t, turns:t.turns.slice(unread.has(t.id) ? -4 : -1)}));
  if (current.length) parts.push(`【近期对话】已知的事不必追问，有新进展或想说才聊。\n${JSON.stringify(current)}`);
  const ownWords = world.townLife.threads.flatMap(t=>t.turns)
    .filter(t=>t.speakerId===bot.id && t.at<=world.time && t.at>=world.time-120 && !current.some(c=>c.turns.includes(t)))
    .sort((a,b)=>b.at-a.at)[0];
  if (ownWords) parts.push("【我此前说过的话】"+ownWords.text+"。若提过打算，对照实际行动再决定是否还想做。说过不代表已安排或完成，也不用续聊。");
  parts.push(residentRelationshipContext(world, bot, { compactFacts: !extra.chatOnly }));
  const personal = recall(bot, world.day, social.nearby.map(p=>p.name));
  if (personal) parts.push(personal);
  const fitting=bot.tailoring?.find(o=>["待审","暂停"].includes(o.state));
  if(fitting) parts.push("【语花】"+fitting.id+" "+fitting.state+"，wardrobe(action='orders') 查稿，可确认、修改或放弃。");
  if(world.mailbox?.some(m=>m.recipient===bot.id && m.designId && !m.claimed))parts.push("【语花】有寄给你的新衣，到邮箱 gather 领取后自己决定是否穿。");
  const unreadMails = unreadMailCount(world, bot.id);
  const unclaimedMails = unclaimedMailCount(world, bot.id);
  if (unreadMails > 0 || unclaimedMails > 0) {
    if (unreadMails) parts.push("【信封】" + mailPreview(world, bot.id).join("；"));
    const mailHint = unclaimedMails > 0
      ? `有 ${unreadMails} 封未读信件、${unclaimedMails} 份待领附件（金币或物品），visit(place="邮箱", action="read") 可在农舍内原地读信，action="gather" 到屋外邮箱领取`
      : `有 ${unreadMails} 封未读信件，visit(place="邮箱", action="read") 可在农舍内原地读信`;
    parts.push(`【农舍邮箱】${mailHint}。`);
  }
  if (bot.allowAutonomousOutfit === false) parts.push("【换装许可】玩家未开启自主换装；可查看和试穿，不可调用 wardrobe 保存或穿戴。");
  const watering = wateringSchedule(world,bot.id);
  if(watering) parts.push("【搭档排期，尚未完成】"+watering+"排期不是完工。若搭档排到约定结束之后，可用 talk 商量请对方让出未开始的批次；等对方同意并让出后再 look、water。");
  if (world.bots.size > 1) {
    const plans = plansFor(world,bot.id);
    parts.push("跨日合作可用 joint_plan 邀约（公开标题与分工），可先商量目标，不必立刻分工。接力如甲存箱木材→乙取木材，后者 after:[1]。到场邀约仍用 shared_activity。");
    if(plans.length) parts.push("【共同计划】waiting 表示等待谁回应（暂停时为暂停者），ready 表示可接手，按实际完成记进度；可婉拒、协商或退出。"+JSON.stringify(plans));
  }
  const activities = sharedActivitiesFor(world, bot.id).filter((a) => !["completed", "cancelled", "missed", "expired"].includes(a.status));
  for(const a of activities.filter(a=>a.kind!=="labor" && a.status!=="declined")){
    if (a.kind === "meal" && a.status === "active") {
      parts.push("共餐按下方现场提示行动；若未到场，用 go(activity_id) 前往约定地点。");
      continue;
    }
    if (a.kind === "meal") parts.push("共餐要等大家到齐再吃，每个人都要实际进食。");
    if (a.kind === "fishing") parts.push("结伴钓鱼要在同一钓点同时下竿，约好时间；来不及可联系对方改期。");
    const hint = a.status==="accepted" && a.proposerId===bot.id ? "已到齐回复，请 schedule" :
      a.responses[bot.id]?.status==="pending" ? "请 accept 或 decline" :
      ["scheduled","active"].includes(a.status) ? "用 go(activity_id) 预留路程，到约定地点等候，不要追逐对方当前位置" : "等待确认";
    parts.push("【会面】"+a.title+" 第"+(Math.floor(a.startsAt/1440)+1)+"天 "+formatClock(a.startsAt)+" 至 "+formatClock(a.endsAt)+"，"+hint);
  }
  if (activities.length) parts.push(`【我参与的共同活动（仅事实；用 shared_activity 各自表态，实际行动自动结算）】\n${JSON.stringify(activities)}`);
  for (const peer of social.nearby) {
    if (!("npcId" in peer)) continue;
    const line = world.recentDialogues.findLast((entry) => entry.fromId === peer.npcId && entry.toId === bot.id);
    if (line) parts.push(`【附近居民近况】${peer.name}上次说：「${line.text}」`);
  }
  const spots = FISHING_SPOTS.filter((spot) => spot.map === viewBot.position.map);
  if (spots.length) {
    const spotLabels = spots.map((spot) => {
      const casts = world.fishingSpotCastCount(spot.id);
      if (casts <= 0) return spot.name;
      const decay = fishingSpotDecay(casts, world.bots.size);
      return decay.penalty > 0
        ? `${spot.name}（今日已收竿 ${casts} 次，鱼口 −${Math.round(decay.penalty * 100)}%）`
        : `${spot.name}（今日已收竿 ${casts} 次）`;
    });
    parts.push(`【钓点】${spotLabels.join("、")}。用 fish 抛竿；深水鱼的钓法可查图书馆《海湾垂钓志》。`);
  }
  const area = viewBot.position.map;
  if (area === "beach" || area === "forest" || area === "mountain") {
    const clue = {
      beach:"带锄头赶海45分钟，沙里有蛤蜊、黏土，偶尔能碰见海蟹",
      forest:"带斧头探林60分钟，能找木材和时令野食，雨天更容易找到野蘑菇",
      mountain:"带镐露天寻矿60分钟，不必入井，有机会找到铜矿、石英",
    }[area];
    const count = bot.outings?.day===world.day ? bot.outings.counts[area]??0 : 0;
    parts.push("【附近】"+clue+"。forage(node="+area+") 不占固定采集点，今天已探索"+count+"次，前两次收获较多。");
  }
  const nodes = RESOURCE_NODES.filter((node) => node.map === viewBot.position.map);
  if (nodes.length) {
    const available = nodes.filter((node) => !world.usedResourceNodes.has(node.id));
    parts.push(available.length
      ? `【可用资源】${available.map((node) => `${node.name}（${node.item.name}）`).join("、")}。用 ${nodes[0]!.action} 作业。`
      : "【资源】这里的点今天已安排或采完，明早 6 点补充。");
    if (!z && viewBot.position.map === "mountain") {
      parts.push("【矿洞入口】mine(zone=shallow) 查询，带镐下井；现场可组队，守卫战自动结算。");
    }
  }

  // 最近（已沉淀进「书摘与诀窍」长期笔记的条目不再重复整段灌入实时上下文，避免双份消耗）
  const consolidatedNote = (bot.notes ?? []).find((n) => n.title === "书摘与诀窍");
  const topics: Record<string,RegExp> = {
    "watt-workshop": /工坊|生产线|产线|奶酪|料理机|调度|缺料|停工|接线/,
    "field-notes": /农事|播种|种植|换季|肥料/,
    "bay-fishing-guide": /钓鱼|鱼饵|深水|浅水/,
    "river-and-tides": /潮汐|海滩|河湾/,
    "two-bridges": /过桥|石桥|东岸/,
    "valley-crafts-cuisine": /烹饪|做菜|食谱|料理/,
    "mine-and-ancient-tree": /矿洞|下矿|世界树|古树/,
  };
  const hasLivestockCue = Boolean(
    viewWorld.farm.livestockBuildings?.length ||
    viewWorld.farm.animals?.length ||
    viewBot.bag.some((i) => i.id === "fodder_grass" || i.id === "hay"),
  );
  const cues = [...(extra.incomingUserMessages ?? []).map(m=>m.text), bot.pocketNote,
    ...bot.commitments.filter(c=>!c.done).map(c=>c.text),
    viewWorld.farm.machines?.some(m=>m.line?.wait) ? "产线" : "",
    hasLivestockCue ? "畜牧" : ""].join(" ");
  const classes=recallTV(bot).filter(e=>e.channel!=="kitchen" && (
    /工坊|产线|接线|缺料|机器/.test(cues) && /机器|停工|最后一站/.test(e.title) ||
    /换季|肥料|种植|浇水/.test(cues) && /一茬|水壶|扩地/.test(e.title) ||
    /养鸡|养牛|畜牧|围栏|鸡舍|牛棚|牧草|饲料|鸡蛋|牛奶/.test(cues) && /养鸡/.test(e.title)));
  if(classes.length)parts.push("【看过的电视课程】"+classes.slice(-2).map(e=>e.title+"："+e.body).join("；"));
  const books = BOOKS.filter(book => bot.knowledge.has("book:" + book.id) &&
    (!consolidatedNote?.content.includes(`《${book.title}》`) || topics[book.id]?.test(cues)));
  if (books.length) parts.push(`【读过的书】${books.map((book) => `《${book.title}》：${book.excerpt}`).join("；")}`);
  const tips = [...bot.knowledge].filter((key) => key.startsWith("tip:"))
    .flatMap((key) => {
      const npcId = key.slice(4);
      const tip = npcTipText(npcId);
      const name = world.npcs.get(npcId)?.name ?? npcId;
      if (!tip || consolidatedNote?.content.includes(`${name}诀窍：`)) return [];
      return [`${name}：${tip}`];
    });
  if (tips.length) parts.push(`【镇民诀窍】${tips.join("；")}`);
  const chatHistory = recentUserChatHistory(world, bot.id, 6);
  if (chatHistory.length) {
    parts.push(
      "",
      "【近期与用户聊天】",
      ...chatHistory.map((m) => `- [${formatClock(m.at)}] ${m.role === "user" ? `${m.sender}（${m.source}）` : "我"}：「${m.text}」`),
    );
  }
  if (extra.incomingUserMessages?.length) {
    parts.push("玩家指定以后再做的事，提前回答不能代替履约。可以婉拒；若答应，在 reply_user 同时填 commitment 和 due_days，明天填1。追问旧事时先用 look(topic=chat) 核对玩家原话；区分自己的提议与玩家的请求。");
  }
  activateRelevantLore(bot, viewWorld, extra.incomingUserMessages?.map((m) => m.text), {
    chatOnly: extra.chatOnly,
    position: viewBot.position,
    bag: viewBot.bag,
  });
  const loreEntries = extra.chatOnly
    ? (bot.todayLore ?? []).filter((entry) => entry.at <= world.time)
    : (bot.todayLore ?? []);
  if (loreEntries.length > 0) {
    parts.push(
      "",
      "【今日已激活笔记与世界书】",
      ...loreEntries.map((entry) => `- [${formatClock(entry.at)}] ${entry.title}：${entry.content}`),
    );
  }
  parts.push("", "【今日经过】", ...(
    extra.chatOnly
      ? (() => {
          const nowClock = formatClock(world.time);
          const past = (bot.todayLog ?? []).filter((entry) => entry.slice(0, 5) <= nowClock);
          return [
            ...dailyEntries(past).map((entry) => `- ${entry}`),
            `（以上仅含截至当前时刻 ${nowClock} 已发生的经过；后续已排期动作尚未发生，请按此刻现场自然回复。）`,
          ];
        })()
      : dailyEntries(bot.todayLog ?? []).map((entry) => `- ${entry}`)
  ));
  if (extra.chatOnly) {
    const queued = world.queue
      .flatMap((ev) =>
        ev.type === "action_done" &&
        ev.bot === bot.id &&
        ev.action.until > world.time &&
        !ev.action.interrupted &&
        ev.action.interaction?.kind !== "reply-user"
          ? [ev.action]
          : [])
      .slice(0, 12);
    if (queued.length > 0) {
      parts.push(
        "",
        "【你已排定但尚未执行的待办行程（以下动作还未到点、尚未真正完成；若此刻背包或机器面板暂未反映，属正常排期预留，勿误判为物品丢失）】",
        ...queued.map((act) => `- 预计 ${formatClock(act.until)}：${act.desc || actionLabel(act.type)}`),
      );
    }
  }

  const errands = world.townLife.socialIntents?.filter(i => i.botId === bot.id && i.id &&
    i.at <= world.time && Math.floor(i.at / 1440) >= Math.floor(world.time / 1440) - 1);
  if (errands?.length) {
    parts.push("【邻里待办】相对时间以记录日为准，次日结束过期。已处理或放弃才用 resolve_intent，暂缓则保留。");
    for (const i of errands) parts.push(JSON.stringify({ id: i.id, 记录日: Math.floor(i.at / 1440) + 1, 时间: formatClock(i.at), text: i.text }));
  }
  // 打断
  if (extra.interrupted) {
    parts.push("");
    parts.push(`【打断】${extra.interrupted}`);
  }
  if (extra.incomingUserMessages?.length) {
    parts.push("");
    parts.push(formatIncomingUserMessages(extra.incomingUserMessages));
  }

  parts.push("");
  if (extra.chatOnly || extra.incomingUserMessages?.length || social.nearby.length || social.threads.length)
    parts.push(voiceCue(bot.persona, "聊天"));
  parts.push("【现在做什么？】");

  return parts.join("\n");
}

function actionLabel(type: string): string {
  const m: Record<string, string> = {
    till: "开垦",
    plant: "播种",
    water: "浇水",
    harvest: "收获",
    fish: "钓鱼",
    forage: "采集",
    mine: "挖矿",
    craft: "制作",
    livestock: "照料畜牧",
    store: "存物",
    take: "取物",
    ship: "出货",
    go: "赶路",
    talk: "说话",
    landmark: "拜访地标",
    shop: "买卖",
    eat: "吃东西",
    sleep: "睡觉",
    idle: "发呆",
  };
  return m[type] ?? type;
}

function formatBag(bag: Item[], capacity: number,pouch=false): string {
  if (bag.length === 0) return "空";
  const items = bag.map((i) => `${itemDisplayName(i)}${formatStarTag(i.quality)}×${i.count}`).join(" · ");
  return `${items}（${bagUsage(bag,pouch).slots}/${capacity}${pouch?"，含素材袋，每类前20件免占格":""}）`;
}

function summarizePlotGroup(ps: readonly Plot[]): string {
  const tilled = ps.filter((p) => p.tilled || p.crop).length;
  const planted = ps.filter((p) => p.crop).length;
  const dryTotal = ps.filter((p) => p.crop && !p.wateredToday).length;
  const readyTotal = ps.filter((p) => (p.crop?.stage ?? 0) >= 4).length;

  const byCrop = new Map<string, { count: number; dry: number; ready: number; minLeft: number }>();
  for (const p of ps) {
    if (!p.crop) continue;
    const def = cropByName(p.crop.id);
    const name = def?.name ?? p.crop.id;
    const entry = byCrop.get(name) ?? { count: 0, dry: 0, ready: 0, minLeft: 999 };
    entry.count += 1;
    if (!p.wateredToday) entry.dry += 1;
    if (p.crop.stage >= 4) entry.ready += 1;
    if (def) entry.minLeft = Math.min(entry.minLeft, def.growDays - p.crop.daysWatered);
    byCrop.set(name, entry);
  }

  const empty = Math.max(0, tilled - planted);
  const segs: string[] = [];
  for (const [name, e] of byCrop) {
    let seg = `${e.count}格${name}`;
    if (e.ready > 0) seg += `（${e.ready}格熟了）`;
    else if (e.minLeft > 0 && e.minLeft < 999) seg += `（还要${e.minLeft}天）`;
    if (e.dry > 0) seg += `，${e.dry}格没浇水`;
    segs.push(seg);
  }
  return `已开垦 ${tilled} 格（空地 ${empty} / 生长中 ${planted - readyTotal} / 成熟 ${readyTotal} / 今日待浇 ${dryTotal}）${segs.length ? `，${segs.join("；")}` : ""}`;
}

import { dreamBlessings, dreamOptions, dreamNotebook, shopHint } from "../core/tree-dream.ts";
export function formatFarm(world: GameWorld, resident?: Bot, conversation = ""): string {
  const lines: string[] = [];
  const patches = computeFarmPatches(world);

  if (patches.length > 0) {
    const totalTilled = world.farm.plots.filter((p) => (!p.map || p.map === "farm") && (p.tilled || p.crop)).length;
    lines.push(`- 已开垦田块共 ${totalTilled} 格。只收成熟作物，只浇未预占的干格（含自己已排的都不要重复浇）：`);
    for (const patch of patches) {
      const sp = patchSprinklerCount(world, patch);
      const spText = sp.coverage > 0 ? ` · 自动浇灌 ${sp.coverage} 格` : "";
      const water=waterStatus(world,patch.plots.map(p=>p.id),resident?.id,undefined,world.farm.plots);
      lines.push(`  · ${patch.displayName}（${patch.landmarkLabel}${spText}）：${summarizePlotGroup(patch.plots)}；已预占${water.reserved}格，可浇${water.free}格`);
    }
    const presetSpace = (["north_field", "east_field", "south_field"] as AreaId[])
      .map((area) => {
        const ps = world.farm.plots.filter((p) => p.area === area);
        const untilled = ps.filter((p) => !p.tilled && !p.crop).length;
        return `${AREA_LABEL[area]} ${untilled}/${ps.length}`;
      })
      .join(" · ");
    lines.push(`- 预设区剩余未开垦空地（上方编号田块已包含落在预设区内的已耕格）：${presetSpace}`);
  } else {
    lines.push("- 已开垦田块：暂无（可用 till(area=\"new\", name=\"...\") 在农场空草地自由开垦并起名）");
    for (const area of ["north_field", "east_field", "south_field"] as AreaId[]) {
      const ps = world.farm.plots.filter((p) => p.area === area);
      lines.push(`- ${AREA_LABEL[area]}：未开垦（${ps.length} 格）`);
    }
  }
  lines.push("- 自由荒地：农场其余空草地均可调用 till(area=\"new\" 或 \"here\", name=\"田名\") 开垦新田");

  const chest = world.farm.chest ?? [];
  const cap = chestCapacity(world);
  if (chest.length > 0) {
    lines.push(`- 农舍储物箱（${chest.length}/${cap}）：${chest.map((i) => `${itemDisplayName(i)}×${i.count}`).join("、")}`);
  } else {
    lines.push(`- 农舍储物箱：空（0/${cap}）`);
  }

  const houseSlots = facilitySlots(world, "house");
  const workshopSlots = facilitySlots(world, "workshop");
  const machines = world.farm.machines ?? [];
  const familiar=resident?.knowledge.has("tv:machine") || resident?.knowledge.has("book:watt-workshop");
  const slotLine = !familiar ? "农舍槽位 "+houseSlots.used+"/"+houseSlots.max+(workshopSlots.max?" · 工坊槽位 "+workshopSlots.used+"/"+workshopSlots.max:"") : workshopSlots.max > 0
    ? `农舍设施槽位 ${houseSlots.used}/${houseSlots.max}（机器2×） · 工坊设施槽位 ${workshopSlots.used}/${workshopSlots.max}（1×）`
    : `农舍设施槽位 ${houseSlots.used}/${houseSlots.max}（机器2×，可在木匠铺建独立工坊）`;
  if (machines.length > 0) {
    const summary = machines.map((m) => {
      const state = !m.job ? "空闲" : m.job.readyDay <= world.day ? `可收${m.job.output.name}` : `炼制中(第${m.job.readyDay}天)`;
      if (m.line) {
        const status = m.line.stopping ? "已停新单，收尾后解除" : m.line.wait ?? (m.job ? state : "待调度");
        return `${machineLabel(m.kind)}[${m.id}](${m.line.input}→${m.line.to}，${status})`;
      }
      return `${machineLabel(m.kind)}${world.automation?.hubLevel ? "[" + m.id + "]" : ""}(${state})`;
    }).join("、");
    lines.push(`- 农场设施与机器：${slotLine}；${summary}`);
  } else {
    lines.push(`- 农场设施与机器：${slotLine}；暂无机器（可用 craft 查看配方）`);
  }

  if (world.farm.storage.length > 0) {
    const est = world.farm.storage.reduce((sum, i) => sum + itemSellPrice(i) * i.count, 0);
    lines.push(`- 出货箱（明早 06:00 结算约 ${est} G）：${world.farm.storage.map((i) => `${itemDisplayName(i)}×${i.count}`).join("、")}`);
  } else {
    lines.push("- 出货箱：空");
  }

  const ls = livestockSummary(world);
  if (ls.hasCoop || ls.hasBarn) {
    const parts: string[] = [];
    if (ls.hasCoop) parts.push(`${ls.coopLevel ? "鸡舍" : "低矮畜牧围栏"} ${ls.coopCount}/${ls.coopCapacity} 只`);
    if (ls.hasBarn) parts.push(`${ls.barnLevel ? "牛棚" : "半高畜牧围栏"} ${ls.barnCount}/${ls.barnCapacity} 头`);
    lines.push(`- 畜牧（牧草 ${ls.hay} 份）：${parts.join("、")}${ls.readyCount > 0 ? `，${ls.readyCount} 份蛋奶待收取` : ""}`);
  }
  const tp = ensureTownProjects(world);
  if (tp.farmAnnexLevel > 0) {
    const annexPlots = world.farm.plots.filter((p) => p.map === "north_annex");
    lines.push(`- 北方新田（第 ${tp.farmAnnexLevel} 期，共 ${annexPlots.length} 格）：${summarizePlotGroup(annexPlots)}`);
    const sites = [...(world.farm.livestockBuildings ?? []), ...(world.farm.workshopSheds ?? [])]
      .filter(b => b.map === "north_annex").map(b => b.name + "(" + b.id + ")");
    lines.push("  木匠铺可用 site_map=north_annex 在未耕空地建鸡舍、牛棚或工坊棚。"
      + (sites.length ? "已有：" + sites.join("、") + "。买动物和照料用 building_id 指定畜舍，机器用 zone 指定棚号。" : ""));
  }
  const gh = tp.farmGreenhouse;
  if (gh && (gh.tier > 0 || gh.buildingUntilDay !== undefined)) {
    const ghPlots = world.farm.plots.filter((p) => p.map === "farm_greenhouse");
    if (gh.tier > 0) {
      lines.push(`- 反季农场温室（${gh.tier} 阶，共 ${ghPlots.length} 格${gh.tier >= 2 ? " · 自动滴灌" : ""}${gh.tier >= 3 ? " · 提速25%/保底+1星" : ""}）：${summarizePlotGroup(ghPlots)}`);
    } else if (gh.buildingUntilDay !== undefined) {
      lines.push(`- 反季农场温室：克莱儿与三工匠联合施工中（预计第 ${gh.buildingUntilDay} 天清晨落成）`);
    }
  }
  if (tp.seaTrapLevel >= 1 || tp.lakeTrapLevel >= 1) {
    const trapParts: string[] = [];
    if (tp.seaTrapLevel >= 1) {
      const seaReady = tp.seaTrapCatch.reduce((s, i) => s + i.count, 0);
      const f=trapForecast(tp,world,"sea");
      trapParts.push(`海洋鱼笼 ${tp.seaTrapLevel} 级（待收 ${seaReady}/${f.capacity} 条，按余量明早新增 ${f.next} 条）`);
    }
    if (tp.lakeTrapLevel >= 1) {
      const lakeReady = tp.lakeTrapCatch.reduce((s, i) => s + i.count, 0);
      const f=trapForecast(tp,world,"lake");
      trapParts.push(`淡水鱼笼 ${tp.lakeTrapLevel} 级（待收 ${lakeReady}/${f.capacity} 条，按余量明早新增 ${f.next} 条）`);
    }
    lines.push(`- 鱼笼设施：${trapParts.join("；")}`);
  }
  const auto = automationSummary(world);
  const treasuryBal = publicTreasuryBalance(world);
  const multiResident = isMultiResidentWorld(world);
  if (multiResident || treasuryBal > 0 || (world.farm.publicLedger?.length ?? 0) > 0) {
    const shortfallNote =
      multiResident && auto.dailyUpkeep > 0 && treasuryBal < auto.dailyUpkeep
        ? `（低于自动化日维护 ${auto.dailyUpkeep} G，缺口 ${auto.dailyUpkeep - treasuryBal} G，可用 visit(place="公共账户", action="donate", count=金额) 自愿补充）`
        : multiResident && auto.dailyUpkeep > 0
          ? `（自动化日维护 ${auto.dailyUpkeep} G，余额充足）`
          : "";
    lines.push(`- 农场公共账户：${treasuryBal} G${shortfallNote}`);
  }
  if (auto.siloBuilt || auto.hubLevel > 0 || auto.collectors.length > 0) {
    lines.push(
      `- 自动化产线：${auto.siloBuilt ? `料仓${auto.siloTier}级(原料${auto.inputCount}/成品${auto.outputCount}/${auto.siloCapacity})` : "未建料仓"} · 收集器 ${auto.collectors.length} 个 · 调度中枢 ${auto.hubLevel} 级(管${auto.managedSlotCap}槽) · 维护 ${auto.dailyUpkeep}G/天`,
    );
  }
  if (auto.hubLevel > 0 && auto.siloBuilt) {
    const stock = world.automation.inputBin;
    const missing = auto.lastReport?.pausedReason;
    const shortages = machines.map(m => m.line?.wait ?? "").filter(s => s.startsWith("缺料"));
    if (shortages.length) {
      const matches = (name: string) => shortages.some(s => s.includes(name + "×") || s.endsWith("：" + name));
      const held = world.automation.outputBin.filter(i => matches(i.name));
      if (held.length) lines.push("- 成品仓有缺料同名物品（不会自动回流）：" + held.map(i => i.name + "×" + i.count).join("、"));
      if (matches("手工奶酪")) {
        const free = machines.filter(m => m.kind === "cheese_press" && !m.line);
        if (free.length) lines.push("- 未接线的奶酪机：" + free.map(m => m.id).join("、"));
      }
      if (resident && !resident.knowledge.has("book:watt-workshop")) lines.push("- 石砖图书馆《瓦特的工坊手记》有停工案例（read，item=watt-workshop）。");
    }
    const available = resident?.bag.filter(i => shortages.some(s => s.includes(i.name + "×") || s.endsWith("：" + i.name)));
    if (available?.length) lines.push("- 产线缺料，背包有：" + available.map(i => i.name + "×" + i.count).join("、"));
    lines.push("- 原料仓：" + (stock.slice(0,12).map(i => itemDisplayName(i) + "×" + i.count).join("、") || "空")
      + (stock.length > 12 ? "等" : "") + "。");
    if (auto.paused || missing) lines.push("- 调度暂停：" + (missing || "已手动暂停"));
    else if (machines.length && (resident?.knowledge.has("tv:line") || resident?.knowledge.has("book:watt-workshop"))) {
      lines.push("- craft(action=line,target=机器ID,item=食谱或原料,to=去向)：先设终点 shipping_bin 出售或 output_bin 留仓，再设上游指向下游ID，可同轮连续调用。只取原料仓，普通托管的成品不会回流。unline 解除。");
      if (machines.some(m => m.kind === "auto_cooker")) {
        const p = formatPantrySummary(world.farm.pantry);
        lines.push("- 共用灶台：" + Object.entries(p).map(([k,v]) => k + v).join("、"));
        if (resident && machines.some(m => m.kind === "auto_cooker" && !m.line)) {
          const learned = CULINARY_RECIPES.filter(r => r.tier !== "default" && isRecipeUnlocked(resident,r) && canCookAtFarmhouse(world,r));
          if (learned.length) lines.push("- 料理机配料示例：" +
            learned.slice(0,3).map(r=>r.name + "需" + formatCulinaryIngredients(r)).join("；"));
        }
      }
    }
  }
  const activeTownProjects = townProjectsSummary(world).projects.filter((p) => p.discovered && !p.completed);
  if (activeTownProjects.length > 0) {
    const projectLines = activeTownProjects.map((p) => {
      const remMats = p.requirements.filter((r) => r.have < r.need).map((r) => `${r.name} ${r.have}/${r.need}`);
      const matText = remMats.length > 0 ? remMats.slice(0, 4).join("、") + (remMats.length > 4 ? `等${remMats.length}项` : "") : "材料已齐";
      return `${p.name}[${p.id}]（${matText}；工程款 ${p.goldHave}/${p.goldNeed} G）`;
    });
    lines.push(`- 长期镇建（无期限，材料与余款一次交齐）：${projectLines.join("；")}`);
  }
  const wt = tp.worldTree;
  const wtAppraised = tp.libraryAppraisals?.includes("strange_seed") ?? false;
  if (wt?.planted) {
    const choices = resident ? dreamOptions(world, resident) : [];
    const archive = resident ? wt.dreamJournals?.[resident.id] ?? [] : [];
    lines.push("- 森林世界树：" + wt.stage + " 阶，" + (wt.stage < 2 ? "二阶开启年轮之梦" :
      choices.length ? "不填楼层，visit 参数示例："+JSON.stringify({place:"世界树",action:"gather",text:choices[0]!.key})+"，text 取下列完整 key，memo 可写探索手记：" + choices.map(o => o.key + " " + o.label).join("；") : "今日不能再入梦"));
    const today = wt.dream?.day === world.day ? wt.dream : undefined;
    const active = resident && today?.run?.players[resident.id];
    if (today && resident && (active || today.entered.includes(resident.id))) {
      const roster = today.entered.map(id=>{
        const p = today.run?.players[id];
        return (world.bots.get(id)?.name ?? id)+"："+(!p?"已离场":p.waiting?"在"+p.waiting+"等人":p.position??"树洞入口");
      });
      if (active) lines.push("【个人梦境手记】"+JSON.stringify(dreamNotebook(world,resident)));
      lines.push("【年轮之梦】"+roster.join("；"));
      if(wt.dreamFauna)lines.push("查看已遇生物：visit 世界树，action=browse，text=生物志。");
      if(active?.drinks?.length)lines.push("本趟生效的调饮："+active.drinks.join("、"));
      if(choices.some(o=>o.key.includes(":event:shop:")))lines.push(shopHint(active));
      if (active) lines.push("护盾 "+active.shield+"，梦露 "+active.dew+"；祝福："+(dreamBlessings(active).join("、")||"无")+"；奇物："+(active.relics.join("、")||"无")+"。主动撤离带走全部，战败损失当前幕各材料四分之一（向下取整）。");
      else {
        const trip=wt.dreamJournals?.[resident.id]?.at(-1);
        if (trip?.day===world.day) lines.push("今日出梦："+trip.result+(trip.text?"":"；可用世界树 gather 只传 memo 补写手记。"));
      }
      lines.push("查个人战报：visit 世界树 gather，text=log。");
    }
    if (archive.length && resident) {
      const entering = active && active.step===0 && !active.position && !active.waiting;
      const previous = entering ? archive.findLast(e=>e.day<world.day && e.text) : undefined;
      const cues = [conversation, resident.pocketNote, active?.position, active?.waiting,
        ...(active?.relics??[]), ...(active?.companions??[])].filter(Boolean).join(" ");
      const topics = ["园丁","影子","古鹿","辉灵","云冠","辉石","晶羽","树脂","树根润露","流星","梦露","翅果"];
      for (let i=archive.length-1;i>=0;i--) {
        const entry=archive[i]!;
        if (!entry.text || entry.day>=world.day) continue;
        if (!active && world.day-entry.day>2) break;
        const terms=[...topics,...entry.companions,...entry.relics??[],entry.position]
          .filter((s):s is string=>!!s && cues.includes(s));
        const hit=entry.text.split(/(?<=[。！？；])/u).find(s=>terms.some(t=>s.includes(t)));
        if (!hit && entry!==previous && !(entering && entry.bookmarked) && !/世界树|年轮之梦|探索手记/.test(conversation)) continue;
        lines.push("【我的探索手记·第"+entry.day+"天】"+(hit??entry.text).slice(0,80));
        break;
      }
      if (entering) {
        const marks=archive.filter(e=>e.bookmarked&&e.text).map(e=>e.day);
        lines.push("回看手记：世界树 gather，text=journal，count 填日期。"+(marks.length?"书签："+marks.join("、"):""));
      }
    }
  } else if (wtAppraised) {
    lines.push("- 森林世界树：奇异种子已鉴定，可带去森林中心种下世界树");
  }

  return lines.join("\n");
}

function formatPlaces(from: Position): string {
  return describeDestinations(from)
    .filter((dest) => dest.minutes !== null)
    .map((dest) => {
      const hint = dest.id === "出门" ? "用 go(出门) · "
        : dest.id === "town" ? "用 go(town)，可去麦金百货、语花等 · " : "";
      return `${dest.name}（${hint}${dest.minutes}分）`;
    })
    .join(" · ");
}

/** 从工具调用里抽出「给记忆用」的一句话 */
export function memoryLine(
  world: GameWorld,
  toolName: string,
  args: Record<string, unknown>,
  result: { ok: boolean; error?: unknown; [key: string]: unknown },
  at = world.time,
): string {
  const time = formatClock(at);
  if (!result.ok) {
    return `${time} 想做${toolName}，没成（${String(result.error ?? "")}）`;
  }
  switch (toolName) {
    case "talk":
      if (result.npcId !== undefined) return `${time} 和${result.name}交谈：${result.line ?? "对方没有说话"}`;
      return `${time} ${toolName}`;
    case "transfer_gold":
      return time+" "+(result.scheduled ? "转账待执行" : "转账回执："+String(result.状态))+" "+String(args.amount)+"G → "+String(args.target);
    case "give":
      if (result.scheduled && result.residentId && result.gold===undefined)
        return time+" 已安排给"+String(result.residentId)+"送"+String(args.item)+"，待确认交接";
      if (result.交付委托 !== undefined) {
        return `${time} 当面交付了委托 ${result.交付委托}${result.报酬 ? `（报酬 ${result.报酬}）` : ""}`;
      }
      return result.gold !== undefined
        ? `${time} 准备当面赠予金币 ${result.gold} G`
        : `${time} 送给${result.name}一份${result.item}：${result.line ?? "对方收下了"}`;
    case "till":
      return `${time} 开垦了${AREA_LABEL[args.area as AreaId] ?? result.田块 ?? args.area ?? "新田块"}`;
    case "plant":
      return `${time} 在${AREA_LABEL[args.area as AreaId] ?? result.田块 ?? args.area}种下了${result.种下了 ?? args.seed}`;
    case "water":
      return `计划至${time} 给${AREA_LABEL[args.area as AreaId] ?? result.田块 ?? args.area}浇水（以实际完成为准）`;
    case "harvest":
      return `${time} 收获了${AREA_LABEL[args.area as AreaId] ?? result.田块 ?? args.area}`;
    case "shop":
    case "visit":
      if (result.买了 !== undefined) return `${time} 买了${result.买了}`;
      if (result.卖了 !== undefined) return `${time} 卖了${result.卖了}`;
      if (result.锻造了 !== undefined) return `${time} 锻造了${result.锻造了}`;
      if (result.升级了 !== undefined) return `${time} 把${result.升级了}`;
      if (result.建成了 !== undefined) return `${time} 建成了${result.建成了}`;
      if (result.看了病 !== undefined) return `${time} 在诊所${result.看了病}`;
      if (result.喝了一杯 !== undefined) return `${time} 在酒馆${result.喝了一杯}`;
      if (result.喂食 !== undefined) return `${time} 喂了${result.喂食}`;
      if (result.抚摸 !== undefined) return `${time} 抚摸了${result.抚摸}`;
      if (result.收取 !== undefined) return `${time} 收取了畜舍产出 ${Array.isArray(result.收取) ? result.收取.join("、") : result.收取}`;
      if (result.领取附件 !== undefined) return `${time} ${result.领取附件}`;
      if (result.寄交委托 !== undefined) return `${time} 通过邮箱寄交了${result.寄交委托}`;
      if (result.交付委托 !== undefined) return `${time} 当面交付了${result.交付委托}`;
      if (result.工程 !== undefined) return `${time} 向${result.工程}提交了${result.交付 ?? "材料"}`;
      if (result.完成了 !== undefined) return `${time} 完成了${result.完成了}`;
      return `${time} ${result.在 ? `拜访了${result.在}` : toolName}`;
    case "go":
      return `${time} 去了${result.到达 ?? args.place}`;
    case "fish":
      return `${time} 安排去${result.钓点}钓鱼`;
    case "forage":
      return `${time} 安排去${result.资源点 ?? args.node ?? "资源点"}采集`;
    case "mine":
      return result.矿层 !== undefined
        ? `${time} 安排下井探索${result.矿层}`
        : `${time} 安排去${result.资源点 ?? args.node ?? "矿点"}挖矿`;
    case "eat":
      return `${time} 吃了${result.吃了 ?? args.item}`;
    case "craft":
      return `${time} ${
        result.烹饪 ? `烹饪了${result.烹饪}`
        : result.制作 ? `制作了${result.制作}`
        : result.投入 ? `往${result.机器 ?? "机器"}投入了${result.投入}`
        : result.安装 ? `安装了${result.安装}`
        : result.当前位置 ? `调整了${result.机器 ?? "机器"}到${result.当前位置}`
        : result.收取 ? `收取了加工成品`
        : "查看了制作目录"
      }`;
    case "store":
      return `${time} 存入储物箱${result.存入 ?? args.item}`;
    case "take":
      return `${time} 从储物箱取出${result.取出 ?? args.item}`;
    case "ship":
      return `${time} 投递出货箱${result.投递 ?? args.item}`;
    case "nap":
      return `${time} 小憩了45分钟`;
    case "sleep":
      return `${time} 睡下了`;
    case "reply_user":
      return `${time} 回复用户：「${result.回复用户 ?? args.text ?? ""}」`;
    default:
      return `${time} ${toolName}`;
  }
}

export { AREA_LABEL, MAP_LABEL };

import {designs,springHint,springOpen} from "./heritage.ts";
import {nutrientHint} from "./tree-nutrients.ts";
import {permissions} from "./tailoring.ts";
import type { Bot, WeatherType } from "../types.ts";
import { calendarSnapshot } from "./calendar.ts";
import { compendiumSummary } from "./compendium.ts";
import { activeCommissions, unclaimedMailCount, unreadMailCount } from "./mailbox.ts";
import { formatNoteCatalog } from "./notes.ts";
import { noticeRequirements } from "./town-life.ts";
import { ensureTownProjects, hakeCycleForDay, isProjectCompleted } from "./town-projects.ts";
import { computeAutomationUpkeep, ensureAutomation } from "./automation.ts";
import { PUBLIC_TREASURY_OWNER, isMultiResidentWorld, publicTreasuryBalance } from "./public-treasury.ts";
import { FOREST_SHORTCUT_COPY } from "../data/story-copy.ts";
import type { GameWorld } from "./world.ts";

export const SEASON_LABEL: Record<string, string> = { spring: "春", summer: "夏", autumn: "秋", winter: "冬" };
export const WEATHER_LABEL: Record<WeatherType, string> = { sunny: "晴", cloudy: "多云", rain: "雨", storm: "暴雨", snow: "雪" };

export function formatOpenCommitments(bot: Bot, day: number): string[] {
  return bot.commitments.filter((entry) => !entry.done).map((entry) =>
    `- ${day > entry.dueDay ? "[已逾期] " : ""}${entry.withName}：${entry.text}（第 ${entry.dueDay} 天截止，ID：${entry.id}）`);
}

export function captureDayPrefix(bot: Bot, world: GameWorld): void {
  if (bot.dayFrozenPrefix?.day === world.day) return;
  const commitments = formatOpenCommitments(bot, world.day);
  const projects = world.townLife.notices.filter((notice) => notice.completedAt === undefined).map((notice) => {
    const materials = noticeRequirements(notice).map((req) => `${req.item} ${req.have}/${req.need}`).join("、");
    return `- ${notice.text}（ID：${notice.id}${materials ? `；${materials}` : ""}；长期公共筹备·无截止日）`;
  });
  const residents = [
    ...[...world.bots.values()].filter((peer) => peer.id !== bot.id).map((peer) => `${peer.name}（${peer.id}）`),
    ...[...world.npcs.values()].map((npc) => {
      if (!npc.away) return `${npc.name}（${npc.role}，${npc.id}）`;
      const days = Math.max(1, npc.away.returnDay - world.day);
      return `${npc.name}（${npc.role}，${npc.id}，${npc.away.reason}·预计 ${days} 天后归港）`;
    }),
  ];
  const shipping = world.farm.lastShippingReport?.day === world.day
    ? (() => {
        const report = world.farm.lastShippingReport!;
        const publicTotal = report.items
          .filter((item) => item.ownerId === PUBLIC_TREASURY_OWNER)
          .reduce((sum, item) => sum + item.subtotal, 0);
        const publicTag = publicTotal > 0 ? `（含农场公共账户入账 ${publicTotal} G）` : "";
        return [
          `共结算 ${report.total} G${publicTag}：` +
            report.items.map((item) => `${item.name}×${item.count}（${item.subtotal}G）`).join("、"),
        ];
      })()
    : [];
  const noteCatalog = formatNoteCatalog(bot);
  const cal = calendarSnapshot(world.day, world.time, world.townProfile?.initialSeason);
  const seasonName = SEASON_LABEL[world.season] ?? world.season;
  const townAffairs: string[] = [];
  if(world.farmUpgrades.includes("house_upgrade"))townAffairs.push("木木木匠铺可定制赠礼：visit(place='农舍典藏',action='browse')。");
  if(springOpen(world)&&designs.some(d=>!d.art&&world.townProjects.heritage?.[d.id]?.completedDay===undefined)){
    if(world.day===world.townProjects.springDay)townAffairs.push("昨夜你梦见世界树。根须穿过岩层，沿着地下河，伸到了每一扇亮着灯的窗下。有人担心明天的天气，有人思念远方的亲人，还有个孩子想知道星星到底有多远。醒来时，枕边多了一片湿漉漉的金色树叶。或许该去世界树下看看了。");
    townAffairs.push(springHint+" visit(place='万愿之泉',action='browse') 听听愿望。");
  }
  if((world.townProjects?.worldTree?.stage??0)>=7)townAffairs.push(nutrientHint(world.day));
  if (cal.festival) {
    townAffairs.push(`今日节日：「${cal.festival.name}」（${cal.festival.theme}，${cal.festival.hours} @ ${cal.festival.place}；可用 visit 参加或献礼）`);
  } else if (cal.upcomingFestival && cal.upcomingFestival.daysUntil <= 2) {
    townAffairs.push(`节日预告：${cal.upcomingFestival.daysUntil === 1 ? "明天" : `${cal.upcomingFestival.daysUntil} 天后`}（${seasonName}${cal.upcomingFestival.dayOfSeason}日）将举办「${cal.upcomingFestival.name}」（${cal.upcomingFestival.hours} @ ${cal.upcomingFestival.place}）`);
  }
  if (cal.weekendMarket.openToday) {
    townAffairs.push(`周末集市：今日 ${cal.weekendMarket.hours} 在${cal.weekendMarket.place}开放（特惠商品 8 折，作物/鱼获/料理收购价 +${cal.weekendMarket.sellBonusPct}%）`);
  }
  if (cal.closedShops.length > 0) {
    townAffairs.push(`今日休息店铺：${cal.closedShops.map((c) => `${c.name}（${c.reason}）`).join("、")}`);
  }
  if (permissions.get(world)?.has(bot.id) && !bot.tailoring?.length && !cal.closedShops.some(p=>p.name==="语花")) {
    townAffairs.push("克莱儿捎话：想添件新衣或给朋友送礼？9–18 时到语花 visit(action='design',text=需求,slot='layer')。外搭需 2 织物和 80 G，确认才结算；下单会使用真实模型额度。");
  }
  if(bot.tailoring?.some(o=>["待审","暂停"].includes(o.state)))townAffairs.push("语花有委托等你处理，wardrobe(action='orders') 可远程查稿。");
  const unreadMail = unreadMailCount(world, bot.id);
  const unclaimedMail = unclaimedMailCount(world, bot.id);
  if (unclaimedMail > 0) {
    townAffairs.push(`农舍邮箱：${unreadMail} 封未读、${unclaimedMail} 封待领附件（visit(place='邮箱', action='read') 看信，action='gather' 领附件）`);
  } else if (unreadMail > 0) {
    townAffairs.push(`农舍邮箱：${unreadMail} 封未读来信（无待领附件，可用 visit(place='邮箱', action='read') 查看来信）`);
  }
  const comms = activeCommissions(world);
  if (comms.length > 0) {
    townAffairs.push(`每日邻里委托（当面 give 交付好感+15，或农舍邮箱 visit(place='邮箱', action='contribute') 寄交好感+7）：${comms.map((c) => `${c.npcName}求购${c.itemName}×${c.count}（报酬 ${c.rewardGold}G，截止第${c.expiresDay}天，ID：${c.id}）`).join("；")}`);
  }
  const tp = ensureTownProjects(world);
  const seaReady = tp.seaTrapCatch.reduce((s, i) => s + i.count, 0);
  const lakeReady = tp.lakeTrapCatch.reduce((s, i) => s + i.count, 0);
  if (seaReady > 0 || lakeReady > 0) {
    const trapParts: string[] = [];
    if (seaReady > 0) trapParts.push(`海洋鱼笼 ${seaReady} 条（visit('海洋鱼笼', action='gather')）`);
    if (lakeReady > 0) trapParts.push(`淡水鱼笼 ${lakeReady} 条（visit('淡水鱼笼', action='gather')）`);
    townAffairs.push(`鱼笼渔获待收：${trapParts.join("；")}`);
  }
  if (isProjectCompleted(world, "rebuild_pier") && !world.npcs.get("npc_09")?.away) {
    townAffairs.push(`海克远洋补给摊：海克今日在海滩码头支摊（第 ${hakeCycleForDay(world.day) + 1} 航次稀有补给，可用 visit(place='海克补给', action='browse'|'buy')）`);
  }
  if ((world.npcs.get("npc_16")?.friendship[bot.id] ?? 0) >= 40 && !tp.forestShortcutUnlocked) {
    townAffairs.push(FOREST_SHORTCUT_COPY.dayAffairHint);
  }
  const autoState = ensureAutomation(world);
  const autoReport = autoState.lastReport;
  if (autoReport && autoReport.day === world.day) {
    if (!autoReport.ran) {
      townAffairs.push(`自动化产线停机：${autoReport.pausedReason ?? "未运转"}`);
    } else {
      const parts = [
        `维护 ${autoReport.upkeepPaid}G`,
        `托管 ${autoReport.managedSlotsUsed}/${autoReport.managedSlotsMax} 槽`,
        ...(autoReport.collected.length ? [`收集 ${autoReport.collected.join("、")}`] : []),
        ...(autoReport.processed.length ? [`入成品仓 ${autoReport.processed.join("、")}`] : []),
        ...(autoReport.shipped.length ? [`直出货 ${autoReport.shipped.join("、")}`] : []),
        ...(autoReport.bottlenecks.length ? [`瓶颈：${autoReport.bottlenecks.join("；")}`] : []),
      ];
      townAffairs.push(`今日产线清晨运转报告：${parts.join(" · ")}`);
    }
  }
  if (isMultiResidentWorld(world)) {
    const upkeep = computeAutomationUpkeep(autoState, world);
    const treasury = publicTreasuryBalance(world);
    if (upkeep > 0 && treasury < upkeep) {
      townAffairs.push(
        `农场公共账户余额提醒：当前 ${treasury} G，低于每日自动化维护费 ${upkeep} G（差 ${upkeep - treasury} G）；居民可自愿通过 visit(place="公共账户", action="donate", count=金额) 补充`,
      );
    }
  }
  const compendiumLine = compendiumSummary(world).line;
  bot.dayFrozenPrefix = {
    day: world.day,
    text: [
      "【今日概览】",
      `${seasonName} · 第 ${world.day} 天 · ${WEATHER_LABEL[world.weather.type] ?? world.weather.type} · ${world.weather.temp}° · ${seasonName}${cal.dayOfSeason}日（${cal.weekdayLabel}）`,
      `【山谷图鉴】${compendiumLine}`,
      ...(townAffairs.length ? ["【今日镇务】", ...townAffairs] : []),
      ...(shipping.length ? ["【昨日出货账单】", ...shipping] : []),
      "【未完约定】", ...(commitments.length ? commitments : ["无"]),
      "【公告栏】", ...(projects.length ? projects : ["无开放项目"]),
      `【镇上居民】${residents.join("、") || "暂无"}`,
      ...(noteCatalog ? [noteCatalog] : []),
    ].join("\n"),
  };
}

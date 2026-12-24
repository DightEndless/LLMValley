// ============================================================
// 长期主题笔记（轻量 Wiki）+ 世界书关键词自动触发 + 今日只追加积压层
//
// 设计原则：
//   1. 主题笔记持久存在 bot.notes，白天目录冻结入 dayFrozenPrefix，不破 KV 缓存；
//   2. 世界书与个人笔记按当前地点/NPC/背包/近况/用户聊天关键词自动触发；
//   3. 已触发条目按时间戳只追加至 bot.todayLore（日内永不回改前文），次日 06:00 清空；
//   4. 夜间写日记时自动沉淀当天确认的书摘、诀窍、矿洞进度与送礼口味。
// ============================================================

import type { ActivatedLoreEntry, Bot, BotNote, Item, Position } from "../types.ts";
import { formatClock } from "./time.ts";
import { BOOKS } from "../data/town-life.ts";
import { itemDisplayName } from "../data/game-data.ts";
import { MAP_LABEL } from "./navigation.ts";
import { ARMOR_TIERS, MINE_FLOORS, WEAPON_TIERS, botGear } from "./mine.ts";
import { nearbyNpcs, npcTipText } from "./npcs.ts";
import { TOWN_PROJECTS, isProjectCompleted } from "./town-projects.ts";
import type { GameWorld } from "./world.ts";

const MAX_NOTES = 40;
const MAX_DAILY_LORE = 12;
const CATALOG_CHAR_CAP = 1200;

export interface WorldbookEntry {
  id: string;
  title: string;
  keywords: string[];
  content: string;
}

/**
 * 硬编码剧透型世界书已清空：通用课程由农舍电视提供，镇民经验、
 * 图书馆藏书、信件与工具失败提示渐进揭示；todayLore 关键词自动激活通道专供 Bot 个人笔记使用。
 */
export const WORLDBOOK_ENTRIES: readonly WorldbookEntry[] = [];

function stripBrackets(title: string): string {
  return title.trim().replace(/^\[\[|\]\]$/g, "").replace(/\.(md|txt)$/i, "").trim();
}

function noteKey(title: string): string {
  return `note:${stripBrackets(title).toLowerCase()}`;
}

/** 从正文中提取 `[[标题]]` 双向链接，保持顺序去重 */
export function extractNoteLinks(content: string): string[] {
  const seen = new Set<string>();
  const links: string[] = [];
  for (const match of content.matchAll(/\[\[([^[\]\r\n]{1,24})\]\]/g)) {
    const clean = stripBrackets(match[1]!);
    if (!clean) continue;
    const k = clean.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    links.push(clean);
    if (links.length >= 20) break;
  }
  return links;
}

function normalizeKeywords(title: string, raw?: unknown): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  const push = (kw: string) => {
    const clean = kw.trim().slice(0, 20);
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) return;
    seen.add(lower);
    list.push(clean);
  };
  push(title);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") push(item);
      if (list.length >= 8) break;
    }
  } else if (typeof raw === "string") {
    for (const part of raw.split(/[,，、\s]+/u)) {
      push(part);
      if (list.length >= 8) break;
    }
  }
  return list;
}

/** 新增或更新长期主题笔记 */
export function upsertNote(
  bot: Bot,
  day: number,
  input: { title: unknown; content: unknown; keywords?: unknown; summary?: unknown },
): { ok: true; note: BotNote; created: boolean } | { ok: false; error: string } {
  const rawTitle = typeof input.title === "string" ? stripBrackets(input.title) : "";
  if (!rawTitle || rawTitle.length > 24) {
    return { ok: false, error: "笔记标题须为 1–24 字（例如「钓鱼笔记」「矿洞记录」）" };
  }
  const rawContent = typeof input.content === "string" ? input.content.trim() : "";
  if (!rawContent || rawContent.length > 4000) {
    return { ok: false, error: "笔记正文须为 1–4000 字" };
  }
  const notes = (bot.notes ??= []);
  const existingIdx = notes.findIndex((n) => n.title.toLowerCase() === rawTitle.toLowerCase());
  if (existingIdx < 0 && notes.length >= MAX_NOTES) {
    return { ok: false, error: `长期笔记最多保存 ${MAX_NOTES} 篇，可更新已有笔记代替新建` };
  }
  const rawSummary = typeof input.summary === "string" ? input.summary.trim() : "";
  const firstLine = rawContent.split(/[\r\n。！？]+/u)[0]?.trim() || rawContent;
  const summary = (rawSummary || firstLine).slice(0, 60);
  const existing = existingIdx >= 0 ? notes[existingIdx] : undefined;
  const keywords = input.keywords !== undefined
    ? normalizeKeywords(rawTitle, input.keywords)
    : existing
      ? normalizeKeywords(rawTitle, existing.keywords)
      : [rawTitle];

  const note: BotNote = {
    title: rawTitle,
    keywords,
    summary,
    content: rawContent,
    updatedDay: day,
  };
  if (existingIdx >= 0) {
    notes[existingIdx] = note;
    return { ok: true, note, created: false };
  }
  notes.push(note);
  return { ok: true, note, created: true };
}

export function nearNoteTitles(notes: readonly BotNote[], rawTitle: string, limit = 6): string[] {
  const wanted = stripBrackets(rawTitle).toLowerCase();
  const near = notes.filter((n) => {
    const name = n.title.toLowerCase();
    return name.includes(wanted) || wanted.includes(name);
  });
  const pool = near.length ? near : [...notes].sort((a, b) => b.updatedDay - a.updatedDay);
  return pool.slice(0, limit).map((n) => n.title);
}

/** 查询目录或读取单篇笔记（含正反向 [[标题]] 互链） */
export function readNote(bot: Bot, rawTitle?: unknown):
  | { ok: true; mode: "catalog"; count: number; notes: Array<Pick<BotNote, "title" | "summary" | "keywords" | "updatedDay">> }
  | { ok: true; mode: "page"; note: BotNote; links: string[]; linkedFrom: string[] }
  | { ok: false; error: string; nearTitles?: string[] } {
  const notes = bot.notes ?? [];
  if (typeof rawTitle !== "string" || !stripBrackets(rawTitle)) {
    return {
      ok: true,
      mode: "catalog",
      count: notes.length,
      notes: notes.map(({ title, summary, keywords, updatedDay }) => ({ title, summary, keywords, updatedDay })),
    };
  }
  const wanted = stripBrackets(rawTitle);
  const found = notes.find((n) => n.title.toLowerCase() === wanted.toLowerCase());
  if (!found) {
    const near = nearNoteTitles(notes, wanted);
    return {
      ok: false,
      error: `没有找到名为「${wanted}」的长期笔记`,
      ...(near.length ? { nearTitles: near } : {}),
    };
  }
  const links = extractNoteLinks(found.content);
  const targetLower = found.title.toLowerCase();
  const linkedFrom = notes
    .filter((other) => other !== found && extractNoteLinks(other.content).some((l) => l.toLowerCase() === targetLower))
    .map((other) => other.title);
  return { ok: true, mode: "page", note: found, links, linkedFrom };
}

/** 格式化放入每日冻结前缀的长期笔记目录；0 篇笔记时返回空串以保持初始前缀兼容 */
export function formatNoteCatalog(bot: Bot): string {
  const notes = bot.notes ?? [];
  if (notes.length === 0) return "";
  const lines: string[] = ["【长期笔记目录】（用 read_note 读正文，命中关键词也会自动载入今日记忆）"];
  let used = lines[0]!.length;
  let shown = 0;
  for (const n of notes) {
    const kwText = n.keywords.length ? `｜关键词：${n.keywords.join("、")}` : "";
    const line = `- [[${n.title}]]（第${n.updatedDay}天更新）：${n.summary}${kwText}`;
    if (used + line.length + 1 > CATALOG_CHAR_CAP) break;
    lines.push(line);
    used += line.length + 1;
    shown++;
  }
  const omitted = notes.length - shown;
  if (omitted > 0) {
    lines.push(`- （其余 ${omitted} 篇笔记已省略，可用 read_note(mode="list") 查看全部）`);
  }
  return lines.join("\n");
}

/** 向今日只追加积压层写入一条记录（同 key 不重复新增；允许仅刷新非空正文但保持追加顺序） */
export function pushTodayLore(bot: Bot, at: number, key: string, title: string, content: string): boolean {
  const lore = (bot.todayLore ??= []);
  const existing = lore.find((entry) => entry.key === key);
  if (existing) {
    existing.content = content;
    return false;
  }
  if (lore.length >= MAX_DAILY_LORE) return false;
  lore.push({ at, key, title, content });
  return true;
}

/** 世界书式关键词触发：按地点/附近居民/背包/近期经历/用户来信自动激活尚未载入的笔记与世界书 */
export function activateRelevantLore(
  bot: Bot,
  world: GameWorld,
  extraTexts?: readonly string[],
  opts?: { chatOnly?: boolean; position?: Position; bag?: readonly Item[] },
): ActivatedLoreEntry[] {
  const lore = (bot.todayLore ??= []);
  if (lore.length >= MAX_DAILY_LORE) return [];

  const pos = opts?.position ?? bot.position;
  const bag = opts?.bag ?? bot.bag;
  const viewBot = opts?.position ? { ...bot, position: pos } : bot;
  const rawLogs = bot.todayLog ?? [];
  const visibleLogs = opts?.chatOnly
    ? (() => {
        const nowClock = formatClock(world.time);
        return rawLogs.filter((entry) => entry.slice(0, 5) <= nowClock);
      })()
    : rawLogs;

  const haystackParts: string[] = [
    MAP_LABEL[pos.map] ?? pos.map,
    ...nearbyNpcs(world, viewBot, world.time).map((n) => `${n.name} ${n.role}`),
    ...bag.map((item) => itemDisplayName(item)),
    ...visibleLogs.slice(-5),
    ...(extraTexts ?? []),
  ];
  const haystack = haystackParts.join("\n").toLowerCase();
  const seenKeys = new Set(lore.map((entry) => entry.key));
  const newlyActivated: ActivatedLoreEntry[] = [];

  for (const note of bot.notes ?? []) {
    if (lore.length >= MAX_DAILY_LORE) break;
    const key = noteKey(note.title);
    if (seenKeys.has(key)) continue;
    const matched = [note.title, ...note.keywords].some((kw) => kw.length >= 2 && haystack.includes(kw.toLowerCase()));
    if (!matched) continue;
    const entry: ActivatedLoreEntry = { at: world.time, key, title: `笔记·${note.title}`, content: note.content };
    lore.push(entry);
    seenKeys.add(key);
    newlyActivated.push(entry);
  }

  for (const wb of WORLDBOOK_ENTRIES) {
    if (lore.length >= MAX_DAILY_LORE) break;
    if (seenKeys.has(wb.id)) continue;
    const matched = wb.keywords.some((kw) => haystack.includes(kw.toLowerCase()));
    if (!matched) continue;
    const entry: ActivatedLoreEntry = { at: world.time, key: wb.id, title: `世界书·${wb.title}`, content: wb.content };
    lore.push(entry);
    seenKeys.add(wb.id);
    newlyActivated.push(entry);
  }

  return newlyActivated;
}

/** 夜间日记结算时自动把当天已确认的结构化长期知识沉淀到 bot.notes */
export function consolidateNightlyNotes(world: GameWorld, bot: Bot): void {
  const bookFacts = BOOKS
    .filter((b) => bot.knowledge.has(`book:${b.id}`))
    .map((b) => `《${b.title}》：${b.excerpt}`);
  const tipFacts = [...bot.knowledge]
    .filter((k) => k.startsWith("tip:"))
    .flatMap((k) => {
      const npcId = k.slice(4);
      const tip = npcTipText(npcId);
      const name = world.npcs.get(npcId)?.name ?? npcId;
      return tip ? [`${name}诀窍：${tip}`] : [];
    });
  if (bookFacts.length || tipFacts.length) {
    const MAX_BOOK_TIP_CHARS = 2400;
    const keptLines: string[] = [];
    let usedChars = 0;
    for (const line of [...bookFacts, ...tipFacts]) {
      const addLen = keptLines.length ? line.length + 1 : line.length;
      if (usedChars + addLen > MAX_BOOK_TIP_CHARS) break;
      keptLines.push(line);
      usedChars += addLen;
    }
    const content = keptLines.join("\n");
    upsertNote(bot, world.day, {
      title: "书摘与诀窍",
      keywords: ["读书", "书摘", "诀窍", "垂钓志", "海湾", "图书馆"],
      summary: `已收集 ${bookFacts.length} 本书摘、${tipFacts.length} 条镇民诀窍`,
      content,
    });
  }

  const maxFloor = bot.maxMineFloor ?? 0;
  const tree = world.townProjects?.worldTree;
  const miner=world.townLife.shallow?.miners[bot.id];
  if (miner?.kit || maxFloor > 0 || tree?.planted) {
    const gear = botGear(bot);
    const mineNext = Math.min(MINE_FLOORS.length, maxFloor + 1);
    const parts: string[] = [];
    if (miner?.kit) {
      parts.push(miner.ventCleared?"三区守卫均已战胜":miner.blueCleared?"已胜深渊晶蟹，三级镐可换乘热泉":miner.cleared?"已胜晶簇魔像，三级镐可换乘幽蓝":"从浅岩岔口找铜，三级镐和本人战胜魔像后可换乘幽蓝");
      parts.push("各区五天改道，击败守卫后该区次晨改道；出发前查看值班牌");
    } else if (maxFloor > 0) {
      parts.push(`矿洞已通关 ${maxFloor}/${MINE_FLOORS.length} 层${maxFloor < MINE_FLOORS.length ? `（下次可下第 ${mineNext} 层）` : "（已全通）"}`);
    }
    if (tree?.planted) parts.push(`世界树已培育至 ${tree.stage} 阶${tree.stage >= 4 ? "（树内与云冠已开放）" : tree.stage >= 2 ? "（年轮之梦已开放）" : ""}`);
    upsertNote(bot, world.day, {
      title: tree?.planted && !miner?.kit && maxFloor === 0 ? "世界树记录" : "矿洞与世界树记录",
      keywords: ["矿洞", "挖矿", "护戒", "武器", "矿镐", "下井", "世界树", "年轮之梦", "云冠", "树塔"],
      summary: `${parts.join("；")}；${WEAPON_TIERS[gear.weaponLevel]} / ${ARMOR_TIERS[gear.armorLevel]}`,
      content: `截至第 ${world.day} 天：${parts.join("；")}；当前武器 ${WEAPON_TIERS[gear.weaponLevel]}（${gear.weaponLevel}级），护戒 ${ARMOR_TIERS[gear.armorLevel]}（${gear.armorLevel}级）。详见 [[书摘与诀窍]]。`,
    });
  }

  // 高密度「山谷进展与人情总览」索引：仅在已有实际进展或熟人关系时生成
  const doneProjects = TOWN_PROJECTS.filter((p) => isProjectCompleted(world, p.id)).map((p) => p.name);
  const tp = world.townProjects;
  const milestones: string[] = [];
  if (doneProjects.length) milestones.push(`已完工工程：${doneProjects.join("、")}`);
  if ((tp?.finnAquaculture?.tier ?? 0) >= 1) milestones.push(`水产养殖 ${tp!.finnAquaculture!.tier} 阶`);
  if ((tp?.farmGreenhouse?.tier ?? 0) >= 1) milestones.push(`反季温室 ${tp!.farmGreenhouse!.tier} 阶`);
  if (tp?.worldTree?.planted) milestones.push(`世界树 ${tp.worldTree.stage} 阶`);
  if ((tp?.farmAnnexLevel ?? 0) >= 1) milestones.push(`北方新田第 ${tp!.farmAnnexLevel} 期`);
  if ((world.automation?.hubLevel ?? 0) >= 1) milestones.push(`产线调度中枢 ${world.automation!.hubLevel} 级`);
  const closeNpcs = [...world.npcs.values()]
    .map((n) => ({ name: n.name, score: n.friendship[bot.id] ?? 0 }))
    .filter((n) => n.score >= 41)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((n) => `${n.name}(${n.score})`);
  if (milestones.length || closeNpcs.length) {
    const summaryParts = [
      ...(milestones.length ? [milestones.slice(0, 3).join(" / ")] : []),
      ...(closeNpcs.length ? [`熟识：${closeNpcs.slice(0, 4).join("、")}`] : []),
    ];
    const bodyLines = [
      ...(milestones.length ? [`当前进度：${milestones.join("；")}`] : []),
      ...(closeNpcs.length ? [`高好感镇民：${closeNpcs.join("、")}`] : []),
    ];
    upsertNote(bot, world.day, {
      title: "山谷进展与人情总览",
      keywords: ["进展", "工程", "好感", "镇民", "目标", "计划"],
      summary: summaryParts.join("｜").slice(0, 60),
      content: bodyLines.join("\n").slice(0, 800),
    });
  }

  const giftLines = (bot.todayLog ?? [])
    .filter((line) => /送给.+一份/u.test(line));
  if (giftLines.length > 0) {
    const existing = (bot.notes ?? []).find((n) => n.title === "镇民送礼记录");
    const prevLines = existing ? existing.content.split("\n").filter(Boolean) : [];
    const merged = new Set(prevLines);
    for (const line of giftLines) merged.add(`第${world.day}天 ${line.replace(/^\d{2}:\d{2}\s*/, "")}`);
    const content = [...merged].slice(-12).join("\n").slice(0, 800);
    upsertNote(bot, world.day, {
      title: "镇民送礼记录",
      keywords: ["送礼", "礼物", "好感", "口味", "喜欢", "讨厌"],
      summary: `累计记录 ${merged.size} 条送礼反应`,
      content,
    });
  }
}

import type { Bot, DiaryEntry, MonthlyChronicle, WeeklyChronicle } from "../types.ts";
import { DAYS_PER_SEASON, DAYS_PER_WEEK } from "../core/time.ts";

const archivedMonth = (entry: MonthlyChronicle) => ({ ...entry, id: `M${entry.month}`, level: "monthly" as const });
const archivedWeek = (entry: WeeklyChronicle) => ({ ...entry, id: `W${entry.week}`, level: "weekly" as const });
const archivedDiary = (entry: DiaryEntry) => ({ ...entry, id: `D${entry.day}`, level: "diary" as const });

type ArchiveEntry = (ReturnType<typeof archivedMonth | typeof archivedWeek> & { events?: never })
  | ReturnType<typeof archivedDiary>;
type SearchMatch = Omit<ReturnType<typeof archivedMonth>, "text">
  | Omit<ReturnType<typeof archivedWeek>, "text">
  | Omit<ReturnType<typeof archivedDiary>, "text" | "events">;

function span(entry: ArchiveEntry): [number, number] {
  return entry.level === "diary" ? [entry.day, entry.day] : [entry.fromDay, entry.toDay];
}

function excerpt(text: string): string {
  const line = text.replace(/\s+/gu, " ").trim();
  const chars = Array.from(line);
  return chars.length <= 140 ? line : chars.slice(0, 139).join("") + "…";
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

export function searchMemory(bot: Bot, args: Record<string, unknown>) {
  const scope = args.scope ?? "all";
  if (scope !== "all" && scope !== "diary" && scope !== "weekly" && scope !== "monthly") {
    return { ok: false as const, error: "搜索范围须为 all、diary、weekly 或 monthly。" };
  }
  const { day_from, day_to, week, month, keyword, limit } = args;
  for (const [name, value] of Object.entries({ day_from, day_to, week, month })) {
    if (value !== undefined && !positiveInteger(value)) {
      return { ok: false as const, error: `${name} 须为大于等于 1 的整数。` };
    }
  }
  if (positiveInteger(day_from) && positiveInteger(day_to) && day_from > day_to) {
    return { ok: false as const, error: "起始天数不能晚于结束天数。" };
  }

  // 多个时间筛选取交集，再匹配覆盖该时段的档案。
  let from = positiveInteger(day_from) ? day_from : 1;
  let to = positiveInteger(day_to) ? day_to : Infinity;
  for (const [period, days] of [[week, DAYS_PER_WEEK], [month, DAYS_PER_SEASON]] as const) {
    if (positiveInteger(period)) {
      from = Math.max(from, (period - 1) * days + 1);
      to = Math.min(to, period * days);
    }
  }
  const terms = typeof keyword === "string" ? keyword.toLowerCase().trim().split(/\s+/u).filter(Boolean) : [];
  const cap = typeof limit === "number" && Number.isInteger(limit) ? Math.min(15, Math.max(1, limit)) : 8;
  const entries: ArchiveEntry[] = [
    ...(scope === "all" || scope === "monthly" ? (bot.monthlyChronicles ?? []).map(archivedMonth) : []),
    ...(scope === "all" || scope === "weekly" ? (bot.weeklyChronicles ?? []).map(archivedWeek) : []),
    ...(scope === "all" || scope === "diary" ? bot.diary.map(archivedDiary) : []),
  ];
  entries.sort((a, b) => {
    const [aStart, aEnd] = span(a);
    const [bStart, bEnd] = span(b);
    return bEnd - aEnd || aStart - bStart;
  });

  let totalMatches = 0;
  const matches: Array<SearchMatch & { snippet: string; matchedEvents?: string[] }> = [];
  for (const entry of entries) {
    const [start, end] = span(entry);
    if (from > to || start > to || end < from) continue;
    const { text, events, ...metadata } = entry;
    const summary = text.toLowerCase();
    const lines = terms.length ? (events ?? []).map((event) => event.toLowerCase()) : [];
    if (!terms.every((term) => summary.includes(term) || lines.some((line) => line.includes(term)))) continue;
    totalMatches++;
    if (matches.length === cap) continue;
    const matchedEvents: string[] = [];
    for (const [i, line] of lines.entries()) {
      if (terms.some((term) => line.includes(term))) matchedEvents.push(excerpt(events![i]!));
      if (matchedEvents.length === 3) break;
    }
    matches.push({ ...metadata, snippet: excerpt(text), ...(matchedEvents.length ? { matchedEvents } : {}) });
  }
  return {
    ok: true as const, totalMatches, returned: matches.length, matches,
    ...(totalMatches > matches.length ? { hint: "可缩小搜索范围，或用 expand_memory 按编号查看详情。" } : {}),
  };
}

export function expandMemory(bot: Bot, rawId: unknown) {
  const id = typeof rawId === "string" ? rawId.trim().toUpperCase() : "";
  if (!/^[MWD][1-9]\d*$/u.test(id)) {
    return { ok: false as const, error: "记忆编号无效，请填写 M1、W2 或 D14 这样的编号。" };
  }
  if (id.startsWith("M")) {
    const entry = bot.monthlyChronicles?.find((month) => `M${month.month}` === id);
    if (entry) {
      const children = (bot.weeklyChronicles ?? []).filter((week) => week.fromDay >= entry.fromDay && week.toDay <= entry.toDay)
        .map(archivedWeek);
      return { ok: true as const, ...archivedMonth(entry), children };
    }
  } else if (id.startsWith("W")) {
    const entry = bot.weeklyChronicles?.find((week) => `W${week.week}` === id);
    if (entry) {
      const children = bot.diary.filter((diary) => diary.day >= entry.fromDay && diary.day <= entry.toDay)
        .map(({ events, ...diary }) => ({ ...archivedDiary(diary), eventCount: events?.length ?? 0 }));
      return { ok: true as const, ...archivedWeek(entry), children };
    }
  } else {
    const entry = bot.diary.find((diary) => `D${diary.day}` === id);
    if (entry) return { ok: true as const, ...archivedDiary(entry), events: [...(entry.events ?? [])] };
  }
  return { ok: false as const, error: `没有找到记忆 ${id}，可用 search_memory 查找已归档的编号。` };
}

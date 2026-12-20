import type { Bot } from "../types.ts";
import { formatClock } from "./time.ts";

export function recordToday(bot: Bot, at: number, text: string): void {
  const clock = formatClock(at);
  const entry = `${clock} ${text}`;
  const log = (bot.todayLog ??= []);
  if (log.includes(entry)) return;
  const insertAt = log.findLastIndex((line) => line.slice(0, 5) <= clock);
  log.splice(insertAt + 1, 0, entry);
}

export function remember(bot: Bot, at: number, text: string, importance = 5): void {
  recordToday(bot, at, text);
  bot.memory.push({ at, text, importance });
  trimMemory(bot);
}

export function trimMemory(bot: Bot): void {
  if (bot.memory.length <= 100) return;
  const older = bot.memory.slice(0,-80);
  const keep = new Set(older.reverse().sort((a,b)=>b.importance-a.importance).slice(0,20));
  bot.memory = bot.memory.filter((entry,i) => i >= older.length || keep.has(entry));
}

export function recallMoments(bot: Bot, now: number, cues: string[]) {
  const words = new Set(cues.map(s=>s.trim()).filter(s=>s.length >= 2));
  const seen = new Set<string>();
  return bot.memory.filter(m => m.at <= now && m.importance >= 6 &&
    [...words].some(word=>m.text.includes(word)))
    .sort((a,b)=>b.importance-a.importance || b.at-a.at)
    .filter(m=>!seen.has(m.text) && seen.add(m.text))
    .slice(0,3).map(m=>({at:m.at, text:m.text.slice(0,220)}));
}


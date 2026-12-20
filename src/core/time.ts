// ============================================================
// 时间工具：游戏分钟 ↔ 人类可读
// 游戏分钟从第 1 天 00:00 起算
// ============================================================

import { MINUTES_PER_DAY, DAY_START } from "../types.ts";
import type { Season } from "../types.ts";

const SEASONS: readonly Season[] = ["spring", "summer", "autumn", "winter"];
export const DAYS_PER_WEEK = 7;
export const DAYS_PER_SEASON = DAYS_PER_WEEK * 4;
export const WEEKDAY_LABELS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;

export function periodForDay(day: number, length: number) {
  const number = Math.floor((day - 1) / length) + 1;
  return { number, fromDay: (number - 1) * length + 1, toDay: number * length };
}

/** 起始季节只偏移季节轮转，不改变第 1 天或季内日期。 */
export function seasonForDay(day: number, initialSeason: Season = "spring"): Season {
  return SEASONS[(SEASONS.indexOf(initialSeason) + periodForDay(day, DAYS_PER_SEASON).number - 1) % SEASONS.length]!;
}

/** 季节内日期（1–28） */
export function dayOfSeason(day: number): number {
  return ((day - 1) % DAYS_PER_SEASON) + 1;
}

/** 星期几（1=周一 … 7=周日，与 NPC 周礼物重置周期对齐） */
export function weekdayForDay(day: number): number {
  return ((day - 1) % DAYS_PER_WEEK) + 1;
}

export function weekdayLabel(day: number): string {
  return WEEKDAY_LABELS[weekdayForDay(day)]!;
}

export function isWeekend(day: number): boolean {
  const wd = weekdayForDay(day);
  return wd === 6 || wd === 7;
}

/** 360 → "第1天 06:00" */
export function formatTime(gameMinutes: number): string {
  const day = Math.floor(gameMinutes / MINUTES_PER_DAY) + 1;
  const inDay = gameMinutes % MINUTES_PER_DAY;
  const h = Math.floor(inDay / 60);
  const m = inDay % 60;
  return `第${day}天 ${pad(h)}:${pad(m)}`;
}

/** 360 → "06:00"（不显示天数） */
export function formatClock(gameMinutes: number): string {
  const inDay = ((gameMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(inDay / 60);
  const m = inDay % 60;
  return `${pad(h)}:${pad(m)}`;
}

/** 390 → "早上 06:30" */
export function formatTimeOfDay(gameMinutes: number): string {
  const h = Math.floor((gameMinutes % MINUTES_PER_DAY) / 60);
  if (h < 6) return "深夜";
  if (h < 9) return "早上";
  if (h < 12) return "上午";
  if (h < 14) return "中午";
  if (h < 18) return "下午";
  if (h < 22) return "晚上";
  return "深夜";
}

/** 今天第几天的 0 点 */
export function dayStart(gameMinutes: number): number {
  return Math.floor(gameMinutes / MINUTES_PER_DAY) * MINUTES_PER_DAY;
}

/** 下一天 06:00 的时间戳 */
export function nextDayStart(gameMinutes: number): number {
  return dayStart(gameMinutes) + MINUTES_PER_DAY + DAY_START;
}

/** 120 → "2小时" 或 "45分钟" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}分钟`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}小时` : `${h}小时${m}分钟`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

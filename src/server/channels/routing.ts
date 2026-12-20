import type { ChannelsConfig, QuietHoursConfig } from "./types.ts";

export interface RouteResidentCandidate {
  id: string;
  name: string;
}

export interface ResidentRouteResult {
  botId: string;
  botName: string;
  text: string;
  explicit: boolean;
}

/**
 * 解析外部社交软件入站消息的目标居民：
 * 1. 支持 `/to 居民名 内容`、`/to bot_1 内容`
 * 2. 支持 `@居民名 内容`、`@bot_1 内容`
 * 3. 支持 `居民名：内容` / `居民名: 内容`
 * 4. 单居民世界省略前缀时直达唯一居民；多居民世界优先使用该会话最近绑定居民，否则回落首位居民。
 */
export function parseResidentRoute(
  rawText: string,
  residents: readonly RouteResidentCandidate[],
  lastBotId?: string,
): ResidentRouteResult | null {
  if (residents.length === 0) return null;
  const trimmed = rawText.replace(/\r\n?/gu, "\n").trim();
  if (!trimmed) return null;

  const findResident = (token: string): RouteResidentCandidate | undefined => {
    const key = token.trim().toLowerCase();
    if (!key) return undefined;
    return residents.find((r) => r.id.toLowerCase() === key || r.name.toLowerCase() === key);
  };

  // Pattern 1: /to <target> <body...>
  const slashMatch = /^\/to\s+(\S+)\s+([\s\S]+)$/i.exec(trimmed);
  if (slashMatch) {
    const target = findResident(slashMatch[1]!);
    if (target) {
      return { botId: target.id, botName: target.name, text: slashMatch[2]!.trim(), explicit: true };
    }
  }

  // Pattern 2: @<target> <body...> (also allow punctuation after name)
  const atMatch = /^@([^\s:：,，]+)[\s:：,，]+([\s\S]+)$/.exec(trimmed);
  if (atMatch) {
    const target = findResident(atMatch[1]!);
    if (target) {
      return { botId: target.id, botName: target.name, text: atMatch[2]!.trim(), explicit: true };
    }
  }

  // Pattern 3: <name>：<body> or <name>: <body>
  const colonMatch = /^([^\s:：]{1,24})\s*[:：]\s*([\s\S]+)$/.exec(trimmed);
  if (colonMatch) {
    const target = findResident(colonMatch[1]!);
    if (target) {
      return { botId: target.id, botName: target.name, text: colonMatch[2]!.trim(), explicit: true };
    }
  }

  const fallback = (lastBotId ? residents.find((r) => r.id === lastBotId) : undefined) ?? residents[0]!;
  return {
    botId: fallback.id,
    botName: fallback.name,
    text: trimmed,
    explicit: residents.length === 1,
  };
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h! * 60 + m!;
}

/** 判断现实时间是否落在免打扰时段内（支持跨午夜如 23:00–08:00 与日间如 12:00–14:00） */
export function isInQuietHours(now: Date, quiet: QuietHoursConfig): boolean {
  if (!quiet.enabled) return false;
  const start = parseMinutes(quiet.start);
  const end = parseMinutes(quiet.end);
  if (start === end) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    return cur >= start && cur < end;
  }
  // 跨午夜时段：例如 23:00 -> 08:00
  return cur >= start || cur < end;
}

export function localDateKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export class ProactiveRateLimiter {
  private dayKey = "";
  private count = 0;

  checkAndConsume(
    config: Pick<ChannelsConfig, "quietHours" | "residentEnabled">,
    botId: string | undefined,
    now: Date = new Date(),
  ): { allowed: boolean; reason?: string } {
    if (botId && config.residentEnabled[botId] === false) {
      return { allowed: false, reason: "resident_disabled" };
    }
    if (isInQuietHours(now, config.quietHours)) {
      return { allowed: false, reason: "quiet_hours" };
    }
    const key = localDateKey(now);
    if (key !== this.dayKey) {
      this.dayKey = key;
      this.count = 0;
    }
    this.count += 1;
    return { allowed: true };
  }

  getTodayCount(now: Date = new Date()): number {
    return localDateKey(now) === this.dayKey ? this.count : 0;
  }

  reset(): void {
    this.dayKey = "";
    this.count = 0;
  }
}

// ============================================================
// 用户 ↔ Bot 统一通信总线（user_chat）
//
// 用户来信、正式回复与仅供玩家阅读的角色心声。
// 内部思考/碎碎念与工具 I/O 走独立 trace 通道，严禁混入此总线。
// ============================================================

import { randomUUID } from "node:crypto";
import type { Bot, UserChatMessage, World } from "../types.ts";
import { recordToday } from "./memory.ts";
import { formatClock } from "./time.ts";

export const MAX_USER_CHATS = 200;
export const MAX_USER_CHAT_TEXT_LENGTH = 4000;

function nextChatSeq(chats: readonly UserChatMessage[]): number {
  return chats.reduce((max, entry) => Math.max(max, entry.seq), 0) + 1;
}

export function cleanChatText(raw: unknown, max = MAX_USER_CHAT_TEXT_LENGTH): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\r\n?/gu, "\n").trim();
  return text.length > 0 && text.length <= max ? text : null;
}

export function appendUserChat(
  world: Pick<World, "time" | "userChats">,
  botId: string,
  opts: { text: string; sender?: string; source?: string; realAt?: number },
): UserChatMessage {
  const chats = (world.userChats ??= []);
  const msg: UserChatMessage = {
    id: `chat_${randomUUID().slice(0, 8)}`,
    seq: nextChatSeq(chats),
    botId,
    role: "user",
    sender: opts.sender?.trim() || "用户",
    source: opts.source?.trim() || "web",
    text: opts.text,
    at: world.time,
    realAt: opts.realAt ?? Date.now(),
    delivered: false,
  };
  chats.push(msg);
  if (chats.length > MAX_USER_CHATS) chats.splice(0, chats.length - MAX_USER_CHATS);
  return msg;
}

export function appendBotReply(
  world: Pick<World, "time" | "userChats">,
  bot: Bot,
  text: string,
  opts: { at?: number; source?: string; realAt?: number; replyToId?: string } = {},
): UserChatMessage {
  const chats = (world.userChats ??= []);
  const at = opts.at ?? world.time;
  const msg: UserChatMessage = {
    id: `chat_${randomUUID().slice(0, 8)}`,
    seq: nextChatSeq(chats),
    botId: bot.id,
    role: "bot",
    ...(opts.replyToId ? { replyToId: opts.replyToId } : {}),
    sender: bot.name,
    source: opts.source?.trim() || "web",
    text,
    at,
    realAt: opts.realAt ?? Date.now(),
  };
  chats.push(msg);
  if (chats.length > MAX_USER_CHATS) chats.splice(0, chats.length - MAX_USER_CHATS);
  recordToday(bot, at, `回复用户：「${text}」`);
  return msg;
}

export function appendAside(world: Pick<World, "time" | "userChats">, bot: Bot, raw: string): UserChatMessage | undefined {
  const text = cleanChatText(raw, 120)?.replace(/\s+/gu, " ");
  if (!text || Array.from(text).length > 60) return;
  const chats = (world.userChats ??= []);
  const last = chats.findLast(m => m.botId === bot.id && m.role === "aside");
  if (last?.text === text && world.time - last.at < 180) return;
  const msg: UserChatMessage = {
    id: "aside_" + randomUUID(), seq: nextChatSeq(chats), botId: bot.id,
    role: "aside", sender: bot.name, source: "web", text, at: world.time, realAt: Date.now(),
  };
  chats.push(msg);
  if (chats.length > MAX_USER_CHATS) {
    const index = chats.findIndex(m => m.role === "aside" || m.role === "bot" || m.delivered);
    if (index === chats.length - 1) {
      chats.pop();
      return;
    }
    chats.splice(index, 1);
  }
  return msg;
}

export function unreadUserMessages(world: Pick<World, "userChats">, botId: string): UserChatMessage[] {
  return (world.userChats ?? []).filter((m) => m.botId === botId && m.role === "user" && !m.delivered);
}

export function consumeUnreadUserMessages(world: Pick<World, "userChats">, botId: string): UserChatMessage[] {
  const list = unreadUserMessages(world, botId);
  for (const m of list) m.delivered = true;
  return list;
}

export function recentUserChatHistory(world: Pick<World, "userChats">, botId: string, limit = 8): UserChatMessage[] {
  return (world.userChats ?? []).filter((m) => m.botId === botId && m.role !== "aside").slice(-limit);
}

export function formatIncomingUserMessages(msgs: readonly UserChatMessage[]): string {
  const lines = msgs.map((m) => `- [${formatClock(m.at)} · ${m.source}] ${m.sender}：「${m.text}」`);
  return [
    "【用户刚刚插队发来消息】",
    ...lines,
    "请立即调用 reply_user 工具用自然口吻回复用户；当前正在进行中的游戏动作不会被中断，你回复完后可调用 done 结束本轮（非只读聊天模式下也可继续安排动作）。",
  ].join("\n");
}

export function restoreUserChats(raw: unknown): UserChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const restored: UserChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<UserChatMessage>;
    if (typeof rec.id !== "string" || typeof rec.botId !== "string" || typeof rec.text !== "string") continue;
    if (rec.role !== "user" && rec.role !== "bot" && rec.role !== "aside") continue;
    restored.push({
      id: rec.id,
      seq: typeof rec.seq === "number" && Number.isFinite(rec.seq) ? rec.seq : restored.length + 1,
      botId: rec.botId,
      role: rec.role,
      sender: typeof rec.sender === "string" ? rec.sender : rec.role === "user" ? "用户" : "居民",
      source: typeof rec.source === "string" ? rec.source : "web",
      text: rec.text,
      at: typeof rec.at === "number" && Number.isFinite(rec.at) ? rec.at : 0,
      realAt: typeof rec.realAt === "number" && Number.isFinite(rec.realAt) ? rec.realAt : 0,
      ...(rec.role === "user" ? { delivered: rec.delivered !== false } : {}),
    });
  }
  return restored.slice(-MAX_USER_CHATS);
}

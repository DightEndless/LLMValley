import { randomUUID } from "node:crypto";
import type { Bot, CommitmentDraft } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { recordToday } from "./memory.ts";

export function recordCommitment(
  world: GameWorld,
  bot: Bot,
  peer: { id: string; name: string },
  draft: CommitmentDraft,
  peerBot?: Bot,
): void {
  const entry = { ...draft, id: randomUUID(), done: false };
  bot.commitments.push({ ...entry, withId: peer.id, withName: peer.name });
  peerBot?.commitments.push({ ...entry, withId: bot.id, withName: bot.name });
  recordToday(bot, world.time, `与${peer.name}约定：「${draft.text}」（第 ${draft.dueDay} 天截止）`);
  if (peerBot) recordToday(peerBot, world.time, `与${bot.name}约定：「${draft.text}」（第 ${draft.dueDay} 天截止）`);
}

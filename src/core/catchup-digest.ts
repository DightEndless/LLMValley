import type { Bot, GameEvent, Position, RelationshipFact, World } from "../types.ts";
import { interiorForBuilding, interiorGuest } from "../data/interiors.ts";
import { findLandmark } from "../data/town-life.ts";
import { FARM_GREENHOUSE_POS } from "./greenhouse.ts";
import { availableMail, MAILBOX_POS } from "./mailbox.ts";
import { residentPosition } from "./resident-presence.ts";
import { SEA_TRAP_POS } from "./town-projects.ts";
import type { GameWorld } from "./world.ts";

export interface DigestCursor { time: number; seq: number; mailIds: string[] }
export interface DigestTarget { position: Position; label: string; botId?: string }
export interface DigestItem {
  id: string;
  day: number;
  at?: number;
  type: string;
  text: string;
  target: DigestTarget;
}

// Accept saved/plain worlds as well as GameWorld; never instantiate an engine or load a save.
type DigestWorld = Pick<World, "time" | "day" | "bots" | "events"> &
  Partial<Pick<World, "queue" | "mailbox">> & {
    townLife?: Pick<World["townLife"], "relationshipFacts">;
    viewOrigin?: GameWorld["viewOrigin"];
  };
type Candidate = { item: DigestItem; score: number; seq: number; subject: string };

function happened(world: DigestWorld): GameEvent[] {
  return world.events.filter((event) => Number.isSafeInteger(event.seq) && event.seq >= 0 &&
    Number.isFinite(event.at) && event.at <= world.time);
}

export function catchupCursor(world: DigestWorld): DigestCursor {
  return {
    time: world.time,
    seq: happened(world).reduce((max, event) => Math.max(max, event.seq), -1),
    mailIds: [...new Set(availableMail({ day: world.day, mailbox: world.mailbox ?? [] }).map((mail) => mail.id))],
  };
}

function positionCopy(position: Position | undefined): Position | undefined {
  if (!position || typeof position.map !== "string" || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return;
  return { map: position.map, x: position.x, y: position.y };
}

function currentPosition(world: DigestWorld, bot: Bot): Position | undefined {
  // residentPosition only needs this read-only surface. The adapter preserves GameWorld's
  // thinking origin, while plain old worlds need neither methods nor an initialized queue.
  const presence = {
    time: world.time,
    queue: world.queue ?? [],
    viewOrigin: (resident: Bot) => world.viewOrigin?.(resident) ?? resident,
  } as GameWorld;
  return positionCopy(residentPosition(presence, bot));
}

function place(position: Position | undefined, label: string): DigestTarget | undefined {
  const copy = positionCopy(position);
  return copy ? { position: copy, label } : undefined;
}

function globalTarget(type: string): DigestTarget | undefined {
  // Exact producer contracts, never a building guessed from event.text.
  switch (type) {
    case "town_project_done":
      return place(findLandmark("plaza_notice_board")?.position, "镇建工程公示处");
    case "farm_greenhouse_built":
      return place(FARM_GREENHOUSE_POS, "农场温室");
    case "aquaculture_built":
      return place(SEA_TRAP_POS, "海滩养殖网箱");
    case "lake_trap_unlocked": {
      const room = interiorForBuilding("shop_blacksmith");
      return room ? place(interiorGuest(room), "白石铁艺 · 诱鱼灯柱办理处") : undefined;
    }
  }
}

function eventTarget(world: DigestWorld, event: GameEvent): DigestTarget | undefined {
  if (event.focus) {
    const focus = event.focus;
    if (typeof focus.label !== "string") return;
    const bot = focus.botId ? world.bots.get(focus.botId) : undefined;
    if (bot) {
      const position = currentPosition(world, bot);
      if (position) return { position, label: focus.label, botId: bot.id };
    }
    // Removed residents retain a truthful place, not an invalid resident link.
    return place(focus.position, focus.label);
  }
  if (event.bot) {
    const matches = [...world.bots.values()].filter((bot) => bot.name === event.bot);
    if (matches.length === 1) {
      const bot = matches[0]!;
      const position = currentPosition(world, bot);
      if (position) return { position, label: bot.name, botId: bot.id };
    }
  }
  return globalTarget(event.type);
}

const importantTypes = new Map<string, number>([
  ["machine_collection", 72], ["mine_delve", 56], ["world_tree_climb", 66],
  ["compendium_new", 65], ["town_project_done", 90], ["farm_greenhouse_built", 90],
  ["aquaculture_built", 90], ["lake_trap_unlocked", 85],
]);
const activityScores = new Map<string, number>([
  ["shared_activity_active", 45], ["shared_activity_completed", 85],
  ["shared_activity_missed", 55], ["shared_activity_cancelled", 40],
]);

function relationshipFact(world: DigestWorld, event: GameEvent): RelationshipFact | undefined {
  const facts = world.townLife?.relationshipFacts ?? [];
  if (event.subjectId) {
    return facts.find((fact) => `relationship:${fact.id}` === event.subjectId && fact.at <= world.time);
  }
  // Legacy events have no fact ID. Only an exact, unique public fact match is evidence.
  const matches = facts.filter((fact) => fact.at === event.at && fact.at <= world.time && fact.text === event.text);
  return matches.length === 1 ? matches[0] : undefined;
}

function eventScore(world: DigestWorld, event: GameEvent): number | undefined {
  if (event.type.startsWith("shared_activity_")) return activityScores.get(event.type);
  if (event.type === "relationship_fact") {
    const fact = relationshipFact(world, event);
    if (fact?.kind === "gift") return 85;
    // Actor-bearing activity facts are actual work. Outcome-only facts duplicate the
    // shared-activity transition; arrivals, presets and conversations are not highlights.
    if (fact?.kind === "activity" && fact.actorId) return 80;
    return;
  }
  const important = importantTypes.get(event.type);
  if (important !== undefined) return important;
  if (event.category === "milestone") return 60;
  return;
}

function importance(a: Candidate, b: Candidate): number {
  return b.score - a.score || b.item.day - a.item.day ||
    (b.item.at ?? -1) - (a.item.at ?? -1) || b.seq - a.seq;
}

export function buildCatchupDigest(world: DigestWorld, previous?: DigestCursor, limit = 8): {
  cursor: DigestCursor; items: DigestItem[]; truncated: boolean; reset: boolean;
} {
  const cursor = catchupCursor(world);
  const empty = { cursor, items: [] as DigestItem[], truncated: false, reset: false };
  if (!previous) return empty;
  if (previous.time > cursor.time || previous.seq > cursor.seq) return { ...empty, reset: true };

  const events = happened(world).filter((event) => event.seq > previous.seq).sort((a, b) => a.seq - b.seq);
  // Retention loss is provable from sequence gaps, not from a quiet period or a full page.
  // Future records still present in the stream are not mistaken for trimmed records.
  const retained = new Set(world.events.map((event) => event.seq));
  let last = previous.seq;
  let truncated = false;
  for (const event of events) {
    if (event.seq > last + 1) {
      const presentInGap = [...retained].filter((seq) => seq > last && seq < event.seq).length;
      if (presentInGap < event.seq - last - 1) truncated = true;
    }
    last = event.seq;
  }

  const candidates: Candidate[] = [];
  for (const event of events) {
    const score = eventScore(world, event);
    if (score === undefined) continue;
    const target = eventTarget(world, event);
    if (!target) continue;
    const id = `event:${event.seq}`;
    const base = Number.isFinite(event.baseScore) ? Math.max(0, Math.min(100, event.baseScore)) / 100 : 0;
    candidates.push({ score: score + base, seq: event.seq, subject: event.subjectId ?? id,
      item: { id, day: Math.floor(event.at / 1440) + 1, at: event.at, type: event.type, text: event.text, target } });
  }

  const seenMail = new Set(previous.mailIds);
  for (const mail of availableMail({ day: world.day, mailbox: world.mailbox ?? [] })) {
    if (seenMail.has(mail.id)) continue;
    // Reward mail and mayor/system notices are useful, but routine letters are not
    // invented into major stories. Attachment metadata is used only for ranking.
    const reward = (mail.gold ?? 0) > 0 || mail.items?.some((item) => item.count > 0);
    const score = reward ? 70 : mail.fromId === "npc_11" ? 60 : undefined;
    if (score === undefined) continue;
    const id = `mail:${mail.id}`;
    candidates.push({ score, seq: -1, subject: id,
      item: { id, day: mail.day, type: "mail", text: `${mail.fromName}：${mail.subject}`,
        target: { position: { map: MAILBOX_POS.map, x: MAILBOX_POS.x, y: MAILBOX_POS.y }, label: "农舍邮箱" } } });
  }

  const unique = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const existing = unique.get(candidate.subject);
    if (!existing || importance(candidate, existing) < 0) unique.set(candidate.subject, candidate);
  }
  const cap = Number.isFinite(limit) ? Math.max(5, Math.min(8, Math.floor(limit))) : 8;
  const items = [...unique.values()].sort(importance).slice(0, cap)
    // Day-only mail is grouped before timed events on that day, without inventing an at.
    .sort((a, b) => a.item.day - b.item.day || (a.item.at ?? -1) - (b.item.at ?? -1) || a.seq - b.seq)
    .map((candidate) => candidate.item);
  return { cursor, items, truncated, reset: false };
}

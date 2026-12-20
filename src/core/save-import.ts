import {validate,slots} from "../../client/modules/character/pattern.ts";
import { deserializeWorld, serializeWorld, type SavePayload } from "./save.ts";
import { toRenderWorld } from "../render/export-state.ts";
import type { World } from "../types.ts";
import { GameWorld } from "./world.ts";
import { arrivalInput } from "./new-town.ts";
import { reserveArrival } from "./residents.ts";

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const text = (v: unknown): v is string => typeof v === "string";
const array = (v: unknown, test: (value: unknown) => boolean): boolean => Array.isArray(v) && v.every(test);
const position = (v: unknown): boolean => object(v) && text(v.map) && number(v.x) && number(v.y);
const items = (v: unknown): boolean => array(v, (item) => object(item) && text(item.id) && text(item.name) &&
  text(item.kind) && Number.isInteger(item.count) && (item.count as number) > 0);
const pairs = (v: unknown): boolean => array(v, (pair) => Array.isArray(pair) && pair.length === 2 && text(pair[0]) && number(pair[1]));
const weather = (v: unknown): boolean => object(v) && ["sunny", "cloudy", "rain", "storm", "snow"].includes(String(v.type)) && number(v.temp);
const action = (v: unknown): boolean => object(v) && text(v.type) && number(v.startedAt) && number(v.until) &&
  v.until >= v.startedAt && number(v.energyCost) && (v.position === undefined || position(v.position)) &&
  (v.path === undefined || array(v.path, position));

function event(v: unknown): boolean {
  if (!object(v) || !number(v.at) || v.at < 0) return false;
  switch (v.type) {
    case "wakeup": case "user_chat_wake": case "resident_social": return text(v.bot);
    case "crisis": return text(v.bot) && text(v.reason);
    case "action_done": return text(v.bot) && action(v.action);
    case "shared_activity_start": case "shared_activity_check": case "shared_activity_end":
      return text(v.activityId) && Number.isInteger(v.revision) && (v.revision as number) > 0;
    case "day_end": case "daily_tick": return Number.isInteger(v.day) && (v.day as number) > 0;
    case "encounter": return text(v.a) && text(v.b);
    case "crop_ready": return text(v.plot);
    case "weather_change": return weather(v.weather);
    case "npc_arrive": return text(v.npc);
    case "npc_schedule": return text(v.npc) && object(v.slot) &&
      (position(v.slot) || (text(v.slot.map) && text(v.slot.place))) && number(v.slot.from) && number(v.slot.to) && text(v.slot.activity);
    default: return false;
  }
}

function jsonTree(value: unknown, depth = 0, budget = { left: 250_000 }): boolean {
  if (depth > 64 || --budget.left < 0) return false;
  if (value === null || text(value) || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((v) => jsonTree(v, depth + 1, budget));
  return object(value) && Object.entries(value).every(([key, v]) =>
    key !== "__proto__" && key !== "constructor" && key !== "prototype" && jsonTree(v, depth + 1, budget));
}

export function validateSaveImport(input: unknown):
  { ok: true; payload: SavePayload; world: World } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false, error } as const);
  if (!jsonTree(input) || !object(input) || input.version !== 1 || !number(input.savedAt) || !object(input.world)) {
    return fail("仅支持结构完整的 version 1 JSON 存档（最多 64 层）");
  }
  const w = input.world;
  if (!Number.isInteger(w.day) || (w.day as number) < 1 || !number(w.time) || w.time < 0 ||
      !["spring", "summer", "autumn", "winter"].includes(String(w.season)) ||
      !weather(w.weather)) {
    return fail("存档的日期、季节或天气无效");
  }
  if (!Array.isArray(w.bots) || !w.bots.length || w.bots.length > 100 || new Set(w.bots.map((b) => object(b) ? b.id : null)).size !== w.bots.length) {
    return fail("存档必须包含 1–100 位 ID 唯一的居民");
  }
  for (const bot of w.bots) {
    if (!object(bot) || !text(bot.id) || !bot.id || !text(bot.name) || !bot.name || !object(bot.persona) ||
        !text(bot.persona.name) || !text(bot.persona.background) || !text(bot.persona.speechStyle) ||
        ![bot.persona.traits, bot.persona.likes, bot.persona.dislikes].every((v) => array(v, text)) ||
        !position(bot.position) || ![bot.energy, bot.hunger, bot.hp, bot.wallet, bot.lastWakeAt, bot.nextWakeAt].every(number) ||
        !items(bot.bag) || !pairs(bot.relationships) || !array(bot.knowledge, text) ||
        !array(bot.memory, (m) => object(m) && text(m.text) && number(m.at) && number(m.importance)) ||
        (bot.currentAction !== undefined && !action(bot.currentAction)) ||
        (bot.diary !== undefined && !Array.isArray(bot.diary)) ||
        (bot.notes !== undefined && !array(bot.notes, (n) => object(n) && text(n.title) && text(n.content))) ||
        (bot.todayLore !== undefined && !array(bot.todayLore, (e) => object(e) && number(e.at) && text(e.key) && text(e.title) && text(e.content))) ||
        (bot.commitments !== undefined && !array(bot.commitments, (c) => object(c) && text(c.id) && text(c.text))) ||
        (bot.allowAutonomousOutfit !== undefined && typeof bot.allowAutonomousOutfit !== "boolean") ||
        (bot.assistantModel !== undefined && (!bot.assistantDriver || typeof bot.assistantModel !== "string" || !/^[a-zA-Z0-9][\w./:-]{0,127}$/.test(bot.assistantModel))) ||
        (bot.assistantDriver !== undefined && ((bot.assistantDriver !== "agy" && bot.assistantDriver !== "codex") || bot.waitForAssistant !== true)) ||
        (bot.assistantDiary !== undefined && (!bot.assistantDiary || typeof bot.assistantDiary !== "object" ||
          !("text" in bot.assistantDiary) || typeof bot.assistantDiary.text !== "string" || bot.assistantDiary.text.length > 600 ||
          !("day" in bot.assistantDiary) || !Number.isInteger(bot.assistantDiary.day))) ||
        (bot.modelPresetId !== undefined && typeof bot.modelPresetId !== "string")) {
      return fail("居民资料、背包或记忆结构无效");
    }
    try {
      if(bot.garments!==undefined){
        if(!object(bot.garments))return fail("成衣图册无效");
        Object.values(bot.garments).forEach(validate);
      }
      if(bot.tailoring!==undefined && !array(bot.tailoring,o=>object(o)&&text(o.id)&&text(o.recipient)&&text(o.idea)&&
        text(o.slot)&&Object.hasOwn(slots,o.slot)&&number(o.day)&&number(o.ready)&&number(o.version)&&object(o.fit)&&
        text(o.state)&&["赴约","排队","搭建","缝制","暂停","待审","寄出","已领","取消"].includes(o.state)&&
        (!o.piece||validate(o.piece).slot===o.slot)))return fail("语花委托无效");
    }catch{return fail("服装图纸无效")}
  }
  if (!object(w.farm) || !pairs(w.farm.tools) || !items(w.farm.storage) ||
      (w.farm.chest !== undefined && !items(w.farm.chest)) ||
      !array(w.farm.plots, (p) => object(p) && text(p.id) && number(p.x) && number(p.y)) ||
      !array(w.npcs, (npc) => object(npc) && text(npc.id) && position(npc.position)) || !Array.isArray(w.events) ||
      (w.queue !== undefined && !array(w.queue, event))) {
    return fail("农场、居民日程或事件结构无效");
  }
  if (w.townLife !== undefined) {
    if (!object(w.townLife)) return fail("社交记录结构无效");
    const tl = w.townLife as Record<string, unknown>;
    if (
      tl.threads !== undefined &&
      !array(
        tl.threads,
        (t) =>
          object(t) &&
          text(t.id) &&
          array(t.participants, text) &&
          Array.isArray(t.turns) &&
          t.turns.length > 0 &&
          t.turns.every((turn) => object(turn) && number(turn.at) && text(turn.speakerId) && text(turn.text)),
      )
    ) {
      return fail("居民对话线程结构无效");
    }
  }
  if (w.townProfile !== undefined) {
    const p = w.townProfile;
    if (!object(p) || !text(p.name) || !p.name.trim() || p.name.length > 32 ||
        !["spring", "summer", "autumn", "winter"].includes(String(p.initialSeason)) ||
        !["cozy", "standard", "hard"].includes(String(p.economy)) || !Number.isInteger(p.initialCoins) ||
        (p.initialCoins as number) < 0 || (p.initialCoins as number) > 100000 ||
        !["wild", "tilled", "planted"].includes(String(p.initialFields)) ||
        !["fake", "live", "hybrid"].includes(String(p.driverMode)) || typeof p.npcAiDialogue !== "boolean" ||
        (p.vision !== undefined && typeof p.vision !== "boolean") ||
        (p.remainingDays !== undefined && (typeof p.remainingDays !== "number" || !Number.isSafeInteger(p.remainingDays) || p.remainingDays < 1)) ||
        (p.npcPresetId!==undefined && (typeof p.npcPresetId!=="string" || !/^[A-Za-z0-9_-]{0,48}$/.test(p.npcPresetId))) ||
        !number(p.defaultSpeed) || p.defaultSpeed < 0.25 || p.defaultSpeed > 60) return fail("小镇规则无效");
  }
  try {
    const world = deserializeWorld(structuredClone(input) as unknown as SavePayload);
    const game = new GameWorld(world, { agent: async () => ({ nextWakeIn: 60 }) });
    if (w.pendingArrival !== undefined) {
      const arrival = arrivalInput(w.pendingArrival);
      game.pendingArrival = undefined;
      if (!arrival.ok || !reserveArrival(game, arrival.prepared).ok) return fail("存档中的入住预约无效");
      world.pendingArrival = game.pendingArrival;
    }
    toRenderWorld(game);
    const payload = serializeWorld(world, input.savedAt);
    return { ok: true, payload, world };
  } catch {
    return fail("存档无法完整还原，请检查文件是否损坏或来自更高版本");
  }
}

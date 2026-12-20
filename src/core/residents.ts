import { archiveWorn, normalizeAppearance, genderFromAppearance, validateAppearance, defaultAppearance } from "../character/appearance.ts";
import { makeBot, starterBag } from "../data/init-world.ts";
import { botHousing, COTTAGES, homePosition, SHARED_BEDS } from "../data/town-life.ts";
import { MINUTES_PER_DAY, DAY_START } from "../types.ts";
import type { Bot, Housing, Persona } from "../types.ts";
import { DAY_END, type GameWorld } from "./world.ts";
import { applyRelationshipPresets, validateRelationshipPresets } from "./resident-relationships.ts";

export function housingState(world: GameWorld) {
  const homes = [...world.bots.values()].map((bot) => ({ botId: bot.id, housing: botHousing(bot) }));
  return {
    shared: { capacity: SHARED_BEDS.length, occupied: new Set(homes.flatMap(({ housing }) =>
      housing.kind === "shared" ? [housing.slot] : [])).size },
    cottages: COTTAGES.map((cottage) => ({
      ...cottage,
      residentId: homes.find(({ housing }) => housing.kind === "cottage" && housing.buildingId === cottage.buildingId)?.botId ?? null,
    })),
  };
}

function prepareResident(world: GameWorld, input: unknown) {
  const invalid = (error: string) => ({ ok: false, status: 400, error } as const);
  const conflict = (error: string) => ({ ok: false, status: 409, error } as const);
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalid("请求体必须是对象");
  const { name, housing, persona, appearance, gender, background, traits, relationships } = input as Record<string, unknown>;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 32) return invalid("name 必须为 1–32 字");
  if (!housing || (typeof housing !== "string" && typeof housing !== "object") || Array.isArray(housing)) {
    return invalid("请指定合住或独居方式");
  }
  const { kind, buildingId } = (typeof housing === "string" ? { kind: housing } : housing) as Record<string, unknown>;
  if (kind !== "shared" && kind !== "cottage") return invalid("housing.kind 只能是 shared 或 cottage");
  if (kind === "shared" && buildingId !== undefined) return invalid("共享农舍无需指定 buildingId");
  if (kind === "cottage" && buildingId !== undefined && !COTTAGES.some((c) => c.buildingId === buildingId)) {
    return invalid("buildingId 不是可入住的小屋");
  }
  if (persona !== undefined && (!persona || typeof persona !== "object" || Array.isArray(persona))) {
    return invalid("persona 必须是对象");
  }
  const p: Record<string, unknown> = { background, traits, ...(persona as Record<string, unknown> | undefined) };
  const shortString = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
  const shortList = (v: unknown): v is string[] =>
    Array.isArray(v) && v.length <= 8 && v.every((s) => shortString(s, 80));
  for (const [key, maxLen] of [["userBond", 200], ["wish", 60], ["background", 2000], ["speechStyle", 500]] as const) {
    if (p[key] !== undefined && !shortString(p[key], maxLen)) return invalid(`persona.${key} 最多 ${maxLen} 字`);
  }
  for (const key of ["traits", "likes", "dislikes"] as const) {
    if (p[key] !== undefined && !shortList(p[key])) return invalid(`persona.${key} 最多 8 项，每项最多 80 字`);
  }
  if (appearance !== undefined && !validateAppearance(appearance).ok) return invalid("appearance 不符合外观协议");
  if (gender !== undefined && gender !== "male" && gender !== "female" && gender !== "machine") {
    return invalid("gender 只能是 male、female 或 machine");
  }
  const checkedRelationships = validateRelationshipPresets(world, relationships);
  if (!checkedRelationships.ok) return invalid(checkedRelationships.error);
  if ([...world.bots.values()].some((bot) => bot.name === name.trim())) return conflict("已有同名居民");

  let assigned: Housing;
  if (kind === "shared") {
    const occupied = new Set([...world.bots.values()].map(botHousing)
      .flatMap((h) => h.kind === "shared" ? [h.slot] : []));
    const slot = SHARED_BEDS.findIndex((_, index) => !occupied.has(index));
    if (slot < 0) return conflict("共享农舍已满");
    assigned = { kind, slot };
  } else {
    const cottage = housingState(world).cottages.find((c) => !c.residentId &&
      (buildingId === undefined || c.buildingId === buildingId));
    if (!cottage) return conflict("没有空置的指定小屋");
    assigned = { kind, buildingId: cottage.buildingId };
  }

  let number = 1;
  while (world.bots.has(`bot_${number}`)) number++;
  const profile: Persona = {
    name: name.trim(),
    userBond: typeof p.userBond === "string" && p.userBond.trim() || undefined,
    background: (p.background as string | undefined) ?? "喜欢散步时换条路回家。",
    speechStyle: (p.speechStyle as string | undefined) ?? "自然简短",
    traits: (p.traits as string[] | undefined)?.slice() ?? [],
    likes: (p.likes as string[] | undefined)?.slice() ?? [],
    dislikes: (p.dislikes as string[] | undefined)?.slice() ?? [],
  };
  const app = appearance === undefined ? defaultAppearance() : normalizeAppearance(appearance);
  if (gender !== undefined) app.gender = gender;
  const bot = makeBot({ id: `bot_${number}`, persona: profile, appearance: app });
  archiveWorn(bot);
  if (typeof p.wish === "string" && p.wish.trim()) bot.growth = [{
    kind:"愿望", topic:"最初的愿望", text:p.wish.trim(), day:world.day, source:"建档", motive:"初心",
  }];
  bot.persona.gender = genderFromAppearance(bot.appearance);
  bot.housing = assigned;
  bot.position = { ...homePosition(bot) };
  bot.bag = starterBag().bag;
  const minute = world.time % MINUTES_PER_DAY;
  bot.asleep = minute >= DAY_END;
  bot.lastWakeAt = world.time;
  bot.nextWakeAt = bot.asleep ? world.time - minute + MINUTES_PER_DAY + DAY_START : world.time;
  return { ok: true, bot, presets: checkedRelationships.presets } as const;
}

export function reserveArrival(world: GameWorld, input: Record<string, unknown>) {
  if (world.pendingArrival || world.bots.size >= 4)
    return { ok: false, status: 409, error: world.pendingArrival ? "明早已有居民入住。" : "小镇已有四位居民。" } as const;
  const result = prepareResident(world, input);
  if (!result.ok) return result;
  world.pendingArrival = structuredClone(input);
  return { ok: true, name: result.bot.name, day: world.day + 1 } as const;
}

export function createResident(world: GameWorld, input: unknown) {
  const result = prepareResident(world, input);
  if (!result.ok) return result;
  if (world.pendingArrival || world.plan)
    return { ok: false, status: 409, error: world.pendingArrival ? "明早已有居民入住。" : "这一轮还在安排动作，请稍后再创建" } as const;
  const { bot } = result;
  world.bots.set(bot.id, bot);
  applyRelationshipPresets(world, bot, result.presets);
  if (!bot.asleep) world.schedule({ at: world.time, type: "wakeup", bot: bot.id });
  world.pushEvent({ type: "resident_arrived", bot: bot.name, category: "milestone", baseScore: 50,
    text: `${bot.name} 搬进了${bot.housing?.kind === "shared" ? "共享农舍" : "自己的小屋"}` });
  return { ok: true, bot } as const;
}

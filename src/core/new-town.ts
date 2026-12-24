import type { Item, Season, TownProfile, World } from "../types.ts";
import { defaultAppearance, normalizeAppearance, validateAppearance } from "../character/appearance.ts";
import { applyWardrobeChange } from "../character/wardrobe-catalog.ts";
import { buildPlots, makeWorld, starterFood } from "../data/init-world.ts";
import { crops, type CropDef } from "../data/game-data.ts";
import { makeNpcs } from "../data/npcs.ts";
import { isFarmTillable } from "./farm-patches.ts";
import { npcScheduleEvents } from "./npcs.ts";
import { createResident } from "./residents.ts";
import { rollDailyWeather } from "./weather.ts";
import { GameWorld } from "./world.ts";

const ECONOMIES = {
  cozy: { initialCoins: 2000, initialFields: "tilled" },
  standard: { initialCoins: 500, initialFields: "wild" },
  hard: { initialCoins: 100, initialFields: "wild" },
} satisfies Record<TownProfile["economy"], Pick<TownProfile, "initialCoins" | "initialFields">>;
const TOWN_KEYS = ["townName", "initialSeason", "economy", "initialCoins", "initialFields",
  "driverMode", "npcAiDialogue", "npcPresetId", "vision", "defaultSpeed", "residents"];
const RESIDENT_KEYS = ["name", "persona", "appearance", "outfitPreset", "housing", "allowAutonomousOutfit", "assistantDriver", "assistantModel", "modelPresetId", "relationships"];
const RELATIONSHIP_KEYS = ["withId", "label", "customLabel", "allowRomance", "impression", "peerImpression", "sharedHistory"];

class TownInputError extends Error {}
function requireInput(condition: unknown, error: string): asserts condition {
  if (!condition) throw new TownInputError(error);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function record(value: unknown, path: string, keys?: readonly string[]): Record<string, unknown> {
  requireInput(isRecord(value), `${path} 必须是对象`);
  if (keys) for (const key of Object.keys(value)) {
    requireInput(keys.includes(key), `${path}.${key} 不受支持`);
  }
  return value;
}

/** 只接收无访问器的 JSON 数据；在克隆/读取属性前阻断原型键、继承字段与循环引用。 */
function checkData(value: unknown, path = "input", parents = new Set<object>()): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    requireInput(Number.isFinite(value), `${path} 必须是有限数字`);
    return;
  }
  requireInput(typeof value === "object" && value !== null, `${path} 必须是 JSON 数据，已给字段不可为 undefined`);
  requireInput(!parents.has(value) && parents.size < 32, `${path} 不能循环引用或嵌套过深`);
  const array = Array.isArray(value);
  requireInput(array ? Object.getPrototypeOf(value) === Array.prototype
    : [Object.prototype, null].includes(Object.getPrototypeOf(value)), `${path} 不允许自定义原型`);
  parents.add(value);
  for (const key of Reflect.ownKeys(value)) {
    if (array && key === "length") continue;
    requireInput(typeof key === "string" && !["__proto__", "prototype", "constructor"].includes(key), `${path} 含非法原型键`);
    if (array) requireInput(/^(0|[1-9]\d*)$/.test(key), `${path} 含非法数组字段`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    requireInput("value" in descriptor && descriptor.enumerable, `${path}.${key} 必须是普通数据字段`);
    checkData(descriptor.value, `${path}.${key}`, parents);
  }
  if (array) requireInput(Object.keys(value).length === value.length, `${path} 不允许稀疏数组`);
  parents.delete(value);
}
function choice<T extends string>(value: unknown, values: readonly T[], path: string): T {
  const match = values.find((entry) => entry === value);
  requireInput(match !== undefined, `${path} 只能是 ${values.join(" / ")}`);
  return match;
}
function numberIn(value: unknown, min: number, max: number, path: string, integer = false): number {
  requireInput(typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isInteger(value)), `${path} 必须为 ${min}–${max} 的${integer ? "整数" : "数字"}`);
  return value;
}
function boolean(value: unknown, path: string): boolean {
  requireInput(typeof value === "boolean", `${path} 必须是布尔值`);
  return value;
}
function name(value: unknown, path: string): string {
  requireInput(typeof value === "string" && value.trim().length >= 1 && value.trim().length <= 32,
    `${path} 必须为 1–32 字`);
  return value.trim();
}
function profile(input: Record<string, unknown>): TownProfile {
  const economy = choice(input.economy ?? "standard", ["cozy", "standard", "hard"], "economy");
  const preset = ECONOMIES[economy];
  return {
    name: name(input.townName ?? "海湾镇", "townName"),
    initialSeason: choice(input.initialSeason ?? "spring", ["spring", "summer", "autumn", "winter"], "initialSeason"),
    economy,
    initialCoins: numberIn(input.initialCoins ?? preset.initialCoins, 0, 100000, "initialCoins", true),
    initialFields: choice(input.initialFields ?? preset.initialFields, ["wild", "tilled", "planted"], "initialFields"),
    driverMode: choice(input.driverMode ?? "fake", ["fake", "live", "hybrid"], "driverMode"),
    npcAiDialogue: boolean(input.npcAiDialogue ?? false, "npcAiDialogue"),
    defaultSpeed: numberIn(input.defaultSpeed ?? 6, 0.25, 60, "defaultSpeed"),
  };
}

/** 复用外观归一化，但拒绝会被静默丢弃/回退的显式值，仍允许前向兼容的扩展字段。 */
function checkPreserved(raw: unknown, normalized: unknown, path: string): void {
  if (isRecord(raw)) {
    requireInput(isRecord(normalized), `${path} 不符合外观协议`);
    for (const [key, value] of Object.entries(raw)) checkPreserved(value, normalized[key], `${path}.${key}`);
  } else if (Array.isArray(raw)) {
    requireInput(Array.isArray(normalized) && raw.length === normalized.length, `${path} 不符合外观协议`);
    raw.forEach((value, index) => checkPreserved(value, normalized[index], `${path}.${index}`));
  } else requireInput(raw === normalized, `${path} 不符合外观协议（不能静默回退）`);
}
export function arrivalInput(value: unknown) {
  try {
    checkData(value);
    const raw = record(value, "resident");
    name(raw.name, "姓名");
    const prepared = residentInput(raw, 0);
    delete prepared.outfitPreset;
    return { ok: true, prepared } as const;
  } catch (error) {
    return { ok: false, error: error instanceof TownInputError ? error.message : "入住资料无效" } as const;
  }
}

function residentInput(value: unknown, index: number): Record<string, unknown> {
  const path = `residents[${index}]`;
  const resident = record(value, path, RESIDENT_KEYS);
  const result = { ...resident, name: name(resident.name ?? (index === 0 ? "小满" : `居民${index + 1}`), `${path}.name`),
    housing: resident.housing ?? "shared" };
  if (resident.persona !== undefined) record(resident.persona, `${path}.persona`, ["userBond", "background", "wish", "traits", "speechStyle", "likes", "dislikes"]);
  if (isRecord(result.housing)) record(result.housing, `${path}.housing`, ["kind", "buildingId"]);
  if (resident.allowAutonomousOutfit !== undefined) boolean(resident.allowAutonomousOutfit, `${path}.allowAutonomousOutfit`);
  requireInput(resident.assistantDriver === undefined || resident.assistantDriver === "agy" || resident.assistantDriver === "codex", "请选择有效的居民驱动方式");
  if (resident.modelPresetId !== undefined) {
    requireInput(typeof resident.modelPresetId === "string" && /^[A-Za-z0-9_-]{0,48}$/.test(resident.modelPresetId.trim()), `${path}.modelPresetId 须为有效预设 ID`);
  }
  if (resident.relationships !== undefined) {
    requireInput(Array.isArray(resident.relationships), `${path}.relationships 必须是数组`);
    resident.relationships.forEach((entry, n) => record(entry, `${path}.relationships[${n}]`, RELATIONSHIP_KEYS));
  }
  requireInput(!(resident.appearance !== undefined && resident.outfitPreset !== undefined),
    `${path}: appearance 与 outfitPreset 不能同时提供，请选择完整外观或整套预设`);
  if (resident.appearance !== undefined) {
    const appearance = record(resident.appearance, `${path}.appearance`);
    for (const key of ["stretch", "outfit", "features"]) {
      if (appearance[key] !== undefined) record(appearance[key], `${path}.appearance.${key}`);
    }
    requireInput(validateAppearance(appearance).ok, `${path}.appearance 不符合外观协议`);
    checkPreserved(appearance, normalizeAppearance(appearance), `${path}.appearance`);
  }
  if (resident.outfitPreset !== undefined) {
    requireInput(typeof resident.outfitPreset === "string", `${path}.outfitPreset 必须是字符串`);
    const changed = applyWardrobeChange(defaultAppearance(), { preset: resident.outfitPreset });
    requireInput(changed.ok, changed.ok ? "" : `${path}.outfitPreset: ${changed.error}`);
    return { ...result, appearance: changed.next };
  }
  return result;
}

function seasonalStarters(season: Season): CropDef[] {
  // 和旧 starterBag 相同的入门价位/成熟期，只将春季限定改为所选初季节。
  return crops().filter((crop) => crop.seasons.includes(season) && crop.growDays <= 8 &&
    (crop.category === "vegetable" || crop.category === "fruit") && crop.seedBuyPrice > 0 && crop.seedBuyPrice <= 100)
    .sort((a, b) => a.seedBuyPrice - b.seedBuyPrice).slice(0, 5);
}
function initialFarm(world: World, fields: TownProfile["initialFields"], starters: readonly CropDef[]): void {
  if (fields === "wild") return; // 原始 plots=[] 与荒地树石原封不动，不制造未耕的占位田。
  requireInput(fields !== "planted" || starters.length > 0, "本季没有合法入门作物，请选择 wild 或 tilled");
  // 只挑真实无障碍且可耕的合法格子；不清空整片荒地、更不覆盖门口/建筑。
  world.farm.plots = buildPlots().filter((plot) => isFarmTillable(world, plot.x, plot.y)).slice(0, 6);
  requireInput(world.farm.plots.length > 0, "农场没有合法的起步耕地");
  for (const [index, plot] of world.farm.plots.entries()) {
    plot.tilled = true;
    if (fields === "planted") {
      plot.crop = { id: starters[index % starters.length]!.id, plantedAt: world.time, stage: 0, daysWatered: 0 };
    }
  }
}

export function createTown(input: unknown): { ok: true; world: World } | { ok: false; error: string } {
  try {
    const raw = input === undefined ? {} : input;
    checkData(raw);
    const request = record(structuredClone(raw), "input", TOWN_KEYS);
    // null 是显式非法值，不能被下面的缺省合并吞掉。
    for (const [key, value] of Object.entries(request)) requireInput(value !== null, `${key} 不能为 null`);
    const townProfile = profile(request);
    if (request.vision !== undefined) townProfile.vision = boolean(request.vision, "vision");
    if(request.npcPresetId!==undefined){
      requireInput(typeof request.npcPresetId==="string" && /^[A-Za-z0-9_-]{1,48}$/.test(request.npcPresetId),"镇民模型预设无效");
      townProfile.npcPresetId=request.npcPresetId;
    }
    const residents = request.residents === undefined ? [{}] : request.residents;
    requireInput(Array.isArray(residents) && residents.length >= 1 && residents.length <= 4, "residents 必须是 1–4 位居民的数组");
    const prepared = residents.map((value, index) => {
      const resident = record(value, `residents[${index}]`);
      for (const [key, field] of Object.entries(resident)) requireInput(field !== null, `residents[${index}].${key} 不能为 null`);
      return residentInput(resident, index);
    });
    const state = makeWorld({ initialResidents: prepared.length, botPersona: { name: "小满", background: "", traits: [], speechStyle: "", likes: [], dislikes: [] } });
    state.townProfile = townProfile;
    state.season = townProfile.initialSeason;
    state.weather = rollDailyWeather(state.season, state.day);
    state.bots.clear();
    state.npcs = makeNpcs(state.time, state.weather.type, state.day, state.season, townProfile.initialSeason);
    state.queue = state.queue.filter((event) => event.type !== "wakeup" && event.type !== "npc_schedule");
    state.queue.push(...npcScheduleEvents(state).filter((event) => event.at > state.time));
    const starters = seasonalStarters(state.season);
    const seedId = { spring: "parsnip", summer: "radish", autumn: "bok_choy", winter: "winter_turnip" }[state.season];
    const seed = starters.find(c => c.id === seedId);
    const quickId = { spring: "pea_shoot", summer: "water_spinach", autumn: "lettuce", winter: null }[state.season];
    const quick = starters.find(c => c.id === quickId);
    requireInput(seed !== undefined, "缺少当季起步种子");
    initialFarm(state, townProfile.initialFields, starters);
    const game = new GameWorld(state, { agent: async () => ({}), lookaheadMinutes: 0 });
    for (const [index, resident] of prepared.entries()) {
      const created = createResident(game, resident);
      requireInput(created.ok, created.ok ? "" : `residents[${index}]: ${created.error}`);
      created.bot.persona.userBond ??= prepared.length > 1 ? "远方的朋友" : "用户与 AI";
      created.bot.wallet = townProfile.initialCoins;
      if (resident.assistantDriver === "agy" || resident.assistantDriver === "codex") {
        created.bot.assistantDriver = resident.assistantDriver;
        if (resident.assistantModel !== undefined) {
          requireInput(typeof resident.assistantModel === "string" && /^[a-zA-Z0-9][\w./:-]{0,127}$/.test(resident.assistantModel), "无效的客户端模型");
          created.bot.assistantModel = resident.assistantModel;
        }
        created.bot.waitForAssistant = true;
      }
      created.bot.allowAutonomousOutfit = boolean(resident.allowAutonomousOutfit ?? true, `residents[${index}].allowAutonomousOutfit`);
      if (typeof resident.modelPresetId === "string" && resident.modelPresetId.trim()) {
        created.bot.modelPresetId = resident.modelPresetId.trim();
      }
      created.bot.bag = [{ id: seed.id, name: seed.seedName, kind: "seed", count: 6 }, starterFood()];
      if (quick) created.bot.bag.push({ id: quick.id, name: quick.seedName, kind: "seed", count: 6 });
    }
    // 只返回数据，不把 GameWorld 的调度器、闭包或模型入口交给调用者；深拷贝也隔离 catalog/输入引用。
    return { ok: true, world: structuredClone({ ...state, bots: game.bots, farm: game.farm, townLife: game.townLife,
      queue: game.queue, events: game.events, logs: game.logs }) };
  } catch (error) {
    return { ok: false, error: error instanceof TownInputError ? error.message : "新建小镇失败，未创建存档" };
  }
}

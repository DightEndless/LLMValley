// ============================================================
// 存档 / 读档
//
// 原则：只在 thinkFor 结束后存档（此时状态一致）。
// Map / Set 要转成数组，读回来再转回去。
// ============================================================

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, renameSync, copyFileSync, unlinkSync, constants } from "node:fs";
import { join } from "node:path";
import type { World, Bot, NpcRuntime, Farm, Item, Position, Action, NoticeRequirement } from "../types.ts";
import { MINUTES_PER_DAY, DAY_START } from "../types.ts";
import { DAY_END } from "./world.ts";
import { seasonForDay } from "./time.ts";
import { cropByName, cropBySeedName, itemDisplayName } from "../data/game-data.ts";
import { migrateAppearance } from "../character/appearance.ts";
import { restoreUserChats } from "./comm.ts";
import { normalizeBotResearch } from "./research.ts";
import { normalizeAutomationState } from "./automation.ts";
import { normalizeTownProjectsState } from "./town-projects.ts";
import { normalizePublicLedger } from "./public-treasury.ts";
import { makeNpcs, npcSlotsForDay, resolveNpcStation, NPC_SCHEDULE_REVISION } from "../data/npcs.ts";
import { INTERIORS } from "../data/interiors.ts";
import { homePosition, isRetiredNotice } from "../data/town-life.ts";
import { thinLegacyDenseObstacles } from "./farm-obstacles.ts";
import { npcScheduleEvents } from "./npcs.ts";
import { DEFAULT_TOOL_LEVELS } from "./tool-levels.ts";
import { normalizePantry } from "./culinary.ts";
import { addItemStack } from "./inventory.ts";

import { userData as ROOT_DIR } from "../user-data.ts";
const SAVE_DIR = join(ROOT_DIR, "saves");
export function historyDir(slot: string) {
  if (!validateSlotName(slot)) throw new RangeError("无效存档");
  return join(SAVE_DIR, ".history", slot);
}

export function historyOnlySlots(saves: { slot: string }[]): string[] {
  const root = join(SAVE_DIR, ".history");
  if (!existsSync(root)) return [];
  const listed = new Set(saves.map(s => s.slot));
  return readdirSync(root, { withFileTypes: true })
    .filter(e => e.isDirectory() && validateSlotName(e.name) && !listed.has(e.name)
      && existsSync(join(historyDir(e.name), "index.json")))
    .map(e => e.name);
}

export function hasHistory(slot: string): boolean {
  return existsSync(join(historyDir(slot), "index.json"));
}

// ---------- 序列化 ----------

export interface SerializedBot extends Omit<Bot, "relationships" | "knowledge" | "diary" | "commitments"> {
  relationships: Array<[string, number]>;
  knowledge: string[];
  diary?: Bot["diary"];
  commitments?: Bot["commitments"];
}

export type SerializedNPC = { id: string } & NpcRuntime;

export interface SerializedFarm extends Omit<Farm, "tools"> {
  tools: Array<[string, number]>;
}

export interface SavePayload {
  version: 1;
  savedAt: number;
  world: {
    townProfile?: World["townProfile"];
    pendingArrival?: World["pendingArrival"];
    time: number;
    day: number;
    season: World["season"];
    weather: World["weather"];
    bots: SerializedBot[];
    npcs: SerializedNPC[];
    npcScheduleRevision?: number;
    farm: SerializedFarm;
    farmUpgrades?: World["farmUpgrades"];
    events: World["events"];
    queue: World["queue"];
    resourceTimeline?: World["resourceTimeline"];
    usedResourceNodes?: string[];
    townLife?: World["townLife"];
    festivalParticipation?: World["festivalParticipation"];
    compendium?: World["compendium"];
    mailbox?: World["mailbox"];
    dailyCommissions?: World["dailyCommissions"];
    townProjects?: World["townProjects"];
    automation?: World["automation"];
    recentDialogues?: World["recentDialogues"];
    userChats?: World["userChats"];
    seenNpcForms?: string[];
    marnieDailyStock?: World["marnieDailyStock"];
    wendyDailyOrders?: World["wendyDailyOrders"];
    fishSpotCasts?: World["fishSpotCasts"];
  };
}

export function serializeWorld(world: World, savedAt = Date.now()): SavePayload {
  return {
    version: 1,
    savedAt,
    world: {
      ...(world.townProfile ? { townProfile: { ...world.townProfile } } : {}),
      ...(world.pendingArrival ? { pendingArrival: structuredClone(world.pendingArrival) } : {}),
      time: world.time,
      day: world.day,
      season: world.season,
      weather: world.weather,
      farmUpgrades: world.farmUpgrades ?? [],
      bots: [...world.bots.values()].map((b) => ({
        ...b,
        relationships: [...b.relationships.entries()],
        knowledge: [...b.knowledge],
      })),
      npcScheduleRevision: NPC_SCHEDULE_REVISION,
      // 名字、台词等总是从当前 roster 读取；存档只保存运行状态。
      npcs: [...world.npcs.values()].map(({ id, position, facing, activity, away, currentAction, lastSpeech, friendship, memoryCounters, recentLines }) =>
        ({ id, position, facing, activity, ...(away ? { away } : {}), currentAction, lastSpeech, friendship, memoryCounters, recentLines })),
      farm: {
        ...world.farm,
        tools: [...world.farm.tools.entries()],
      },
      events: world.events.slice(-500),
      // 动作起点和路径跟随 action_done 存储；旧存档可不含这两个字段。
      queue: world.queue,
      resourceTimeline: world.resourceTimeline ?? [],
      usedResourceNodes: [...world.usedResourceNodes],
      townLife: world.townLife,
      festivalParticipation: world.festivalParticipation ?? {},
      compendium: world.compendium ?? { discovered: [], milestonesClaimed: [] },
      mailbox: world.mailbox ?? [],
      dailyCommissions: world.dailyCommissions ?? [],
      townProjects: world.townProjects ?? normalizeTownProjectsState(undefined),
      automation: world.automation ?? normalizeAutomationState(undefined),
      recentDialogues: world.recentDialogues,
      userChats: world.userChats ?? [],
      seenNpcForms: [...(world.seenNpcForms ?? [])],
      ...(world.marnieDailyStock ? { marnieDailyStock: { ...world.marnieDailyStock } } : {}),
      ...(world.wendyDailyOrders ? { wendyDailyOrders: { ...world.wendyDailyOrders } } : {}),
      ...(world.fishSpotCasts ? { fishSpotCasts: structuredClone(world.fishSpotCasts) } : {}),
    },
  };
}

function restoreCropItem<T extends { id: string; name: string; kind: Item["kind"] }>(item: T): T {
  const lookup = item.kind === "seed" ? cropBySeedName : item.kind === "crop" ? cropByName : undefined;
  const crop = lookup && (cropByName(item.id) ?? lookup(item.name));
  if (!crop) return item;
  return { ...item, id: crop.id, name: item.kind === "seed" ? crop.seedName : crop.name };
}

function restoreItems(items: Item[]): Item[] {
  const result: Item[] = [];
  for (const item of items) {
    const restored = restoreCropItem(item);
    const name = itemDisplayName(restored);
    if (restored.kind === "crop" || restored.kind === "seed") {
      // 按完整元数据兼容性合并并拆成 99 堆；旧档超容量也不能丢物品。
      addItemStack(result, { ...restored, name }, Infinity);
    } else {
      result.push({ ...restored, name });
    }
  }
  return result;
}

function restoreRequirement(req: NoticeRequirement): NoticeRequirement {
  const { id, name } = restoreCropItem({ id: req.itemId, name: req.item, kind: req.itemKind });
  return { ...req, itemId: id, item: name };
}

/** 旧农舍为 20×15；共享床位不动，只收拢新房间范围之外的旧坐标。 */
function fitOldFarmhouse<P extends Position>(p: P,expanded=false): P {
  const { width, height, door } = expanded ? INTERIORS.house.expanded! : INTERIORS.house;
  if (p.map !== "house" || (p.x < width && p.y < height)) return p;
  if (p.x === door.x && p.y >= height) return { ...p, ...door };
  return { ...p, x: Math.min(p.x, width - 2), y: Math.min(p.y, height - 2) };
}

function restoreAction<A extends { position?: Position; path?: Position[]; interaction?: Action["interaction"] }>(action: A,expanded=false): A {
  const i = action.interaction;
  const interaction = i?.kind === "board-post" && i.requirement
    ? { ...i, requirement: restoreRequirement(i.requirement) }
    : i?.kind === "board-contribute" && i.itemId !== undefined
      ? { ...i, itemId: cropByName(i.itemId)?.id ?? i.itemId }
      : i;
  return {
    ...action,
    ...(action.position && { position: fitOldFarmhouse(action.position,expanded) }),
    ...(action.path && { path: action.path.map(p=>fitOldFarmhouse(p,expanded)) }),
    ...(interaction && { interaction }),
  };
}

const LEGACY_LIVING_ROOM_X = new Set([6, 8, 10, 12]);

function restoreBotPosition(worldTime: number, b: SerializedBot,expanded=false): Position {
  const fitted = fitOldFarmhouse(b.position,expanded);
  if (
    worldTime % MINUTES_PER_DAY === DAY_START &&
    !b.currentAction &&
    (b.housing?.kind ?? "shared") === "shared" &&
    fitted.map === "house" &&
    fitted.y === 7 &&
    LEGACY_LIVING_ROOM_X.has(fitted.x)
  ) {
    return { ...homePosition(b as unknown as Bot) };
  }
  return fitted;
}

export function deserializeWorld(payload: SavePayload): World {
  const w = payload.world;
  if(w.npcScheduleRevision !== undefined && w.npcScheduleRevision > NPC_SCHEDULE_REVISION)throw new Error("存档 NPC 日程版本高于当前程序");
  const migrateNpcSchedules = w.npcScheduleRevision !== NPC_SCHEDULE_REVISION;
  const initialSeason = w.townProfile?.initialSeason;
  const season = seasonForDay(w.day, initialSeason);
  const npcs = makeNpcs(w.time, w.weather.type, w.day, season, initialSeason);
  const restored = new Set<string>();
  for (const saved of w.npcs ?? []) {
    const npc = npcs.get(saved.id);
    if (!npc) continue;
    if (!saved.away) delete npc.away;
    Object.assign(npc, saved, {
      position: fitOldFarmhouse(saved.position),
      currentAction: saved.currentAction && restoreAction(saved.currentAction),
    });
    restored.add(saved.id);
  }
  const world: World = {
    ...(w.townProfile ? { townProfile: { ...w.townProfile } } : {}),
    ...(w.pendingArrival ? { pendingArrival: structuredClone(w.pendingArrival) } : {}),
    time: w.time,
    day: w.day,
    season,
    weather: w.weather,
    farmUpgrades: w.farmUpgrades ?? [],
    bots: new Map(
      w.bots.map((b) => [
        b.id,
        {
          ...b,
          ...(Array.isArray(b.tailoring)
            ? {
                tailoring: b.tailoring.map((o) =>
                  ["排队", "搭建"].includes(o.state)
                    ? { ...o, state: "暂停" as const, reason: "读档后请确认是否返修，避免重复请求" }
                    : { ...o, reviews: 0 },
                ),
              }
            : {}),
          position: restoreBotPosition(w.time, b,w.farmUpgrades?.includes("house_upgrade")),
          currentAction: b.currentAction && restoreAction(b.currentAction,w.farmUpgrades?.includes("house_upgrade")),
          bag: restoreItems(b.bag),
          ...(typeof b.bagCapacity === "number" && Number.isInteger(b.bagCapacity) && b.bagCapacity > 0
            ? { bagCapacity: b.bagCapacity }
            : {}),
          tools: { ...DEFAULT_TOOL_LEVELS, ...b.tools },
          ...(b.gear && typeof b.gear === "object"
            ? {
                gear: {
                  weaponLevel: typeof b.gear.weaponLevel === "number" && Number.isInteger(b.gear.weaponLevel)
                    ? Math.max(0, b.gear.weaponLevel) : 0,
                  armorLevel: typeof b.gear.armorLevel === "number" && Number.isInteger(b.gear.armorLevel)
                    ? Math.max(0, b.gear.armorLevel) : 0,
                },
              }
            : {}),
          ...(typeof b.maxMineFloor === "number" && Number.isInteger(b.maxMineFloor) && b.maxMineFloor >= 0
            ? { maxMineFloor: b.maxMineFloor }
            : {}),
          ...(typeof b.maxTreeFloor === "number" && Number.isInteger(b.maxTreeFloor) && b.maxTreeFloor >= 0
            ? { maxTreeFloor: b.maxTreeFloor }
            : {}),
          ...(b.combatBuff && typeof b.combatBuff === "object" ? { combatBuff: { ...b.combatBuff } } : {}),
          ...(b.foodBuff && typeof b.foodBuff === "object" ? { foodBuff: { ...b.foodBuff } } : {}),
          ...(b.drinkBuff && typeof b.drinkBuff === "object" ? { drinkBuff: { ...b.drinkBuff } } : {}),
          ...(b.medicineBuff && typeof b.medicineBuff === "object" ? { medicineBuff: { ...b.medicineBuff } } : {}),
          ...(Array.isArray(b.learnedRecipes) ? { learnedRecipes: [...new Set(b.learnedRecipes.filter((r): r is string => typeof r === "string"))] } : {}),
          ...(Array.isArray(b.unlockedWardrobe) ? { unlockedWardrobe: [...new Set(b.unlockedWardrobe.filter((k): k is string => typeof k === "string"))] } : {}),
          ...(b.hoeByproductDaily && typeof b.hoeByproductDaily === "object" &&
            typeof b.hoeByproductDaily.day === "number" && typeof b.hoeByproductDaily.count === "number"
            ? { hoeByproductDaily: { day: b.hoeByproductDaily.day, count: Math.max(0, Math.floor(b.hoeByproductDaily.count)) } }
            : {}),
          ...(b.lastMineReport && typeof b.lastMineReport === "object" ? { lastMineReport: structuredClone(b.lastMineReport) } : {}),
          ...(Array.isArray(b.dreamRoute)?{dreamRoute:structuredClone(b.dreamRoute)}:{}),
          ...(b.research && typeof b.research === "object" ? { research: normalizeBotResearch(b.research) } : {}),
          // ★ 旧存档没有 appearance，这里补默认值并迁移版本
          appearance: migrateAppearance(b.appearance),
          relationships: new Map(b.relationships),
          knowledge: new Set(b.knowledge),
          diary: b.diary ?? [],
          weeklyChronicles: b.weeklyChronicles ?? [],
          monthlyChronicles: b.monthlyChronicles ?? [],
          todayLog: b.todayLog ?? [],
          notes: Array.isArray(b.notes) ? b.notes : [],
          todayLore: Array.isArray(b.todayLore) ? b.todayLore : [],
          dayFrozenPrefix: b.dayFrozenPrefix?.text?.includes("克莱儿捎话：想添件新衣")
            ? undefined
            : b.dayFrozenPrefix,
          commitments: b.commitments ?? [],
        } as Bot,
      ]),
    ),
    npcs,
    farm: {
      ...w.farm,
      storage: restoreItems(w.farm.storage),
      publicTreasury: typeof w.farm.publicTreasury === "number" && Number.isFinite(w.farm.publicTreasury)
        ? Math.max(0, Math.floor(w.farm.publicTreasury))
        : 0,
      ...(Array.isArray(w.farm.publicLedger) ? { publicLedger: normalizePublicLedger(w.farm.publicLedger) } : {}),
      chest: restoreItems(w.farm.chest ?? []),
      machines: Array.isArray(w.farm.machines) ? w.farm.machines : [],
      ...(Array.isArray(w.farm.workshopSheds) ? { workshopSheds: w.farm.workshopSheds } : {}),
      ...(Array.isArray(w.farm.livestockBuildings) ? { livestockBuildings: w.farm.livestockBuildings } : {}),
      ...(Array.isArray(w.farm.obstacles)
        ? { obstacles: thinLegacyDenseObstacles(w.farm.obstacles) }
        : {}),
      ...(w.farm.pantry ? { pantry: normalizePantry(w.farm.pantry) } : {}),
      animals: Array.isArray(w.farm.animals)
        ? w.farm.animals.map((a) => {
            const { happiness: _legacy, ...rest } = a as typeof a & { happiness?: unknown };
            return rest;
          })
        : [],
      hay: typeof w.farm.hay === "number" && Number.isFinite(w.farm.hay) ? Math.max(0, w.farm.hay) : 0,
      sprinklers: w.farm.sprinklers && typeof w.farm.sprinklers === "object" && !Array.isArray(w.farm.sprinklers)
        ? w.farm.sprinklers
        : {},
      ...(w.farm.lastShippingReport ? { lastShippingReport: w.farm.lastShippingReport } : {}),
      plots: w.farm.plots.map((plot) => {
        if (!plot.crop) return plot;
        const id = cropByName(plot.crop.id)?.id;
        return id && id !== plot.crop.id ? { ...plot, crop: { ...plot.crop, id } } : plot;
      }),
      tools: new Map(w.farm.tools),
      ...(w.farm.fieldNames && typeof w.farm.fieldNames === "object" && !Array.isArray(w.farm.fieldNames)
        ? {
            fieldNames: Object.fromEntries(
              Object.entries(w.farm.fieldNames).filter(
                ([k, v]) => typeof k === "string" && typeof v === "string" && v.trim().length > 0,
              ),
            ),
          }
        : {}),
    },
    town: null,
    river: null,
    usedResourceNodes: new Set(w.usedResourceNodes),
    townLife: w.townLife ? {
      ...w.townLife,
      notices: w.townLife.notices.filter(n => !isRetiredNotice(n)).map((notice) => ({
        ...notice,
        ...(notice.requirement && { requirement: restoreRequirement(notice.requirement) }),
        ...(notice.requirements && { requirements: notice.requirements.map(restoreRequirement) }),
      })),
    } : { threads: [], notices: [], completedNotices: 0 },
    festivalParticipation: w.festivalParticipation && typeof w.festivalParticipation === "object" && !Array.isArray(w.festivalParticipation)
      ? w.festivalParticipation
      : {},
    compendium: w.compendium && typeof w.compendium === "object"
      ? {
          discovered: Array.isArray(w.compendium.discovered) ? w.compendium.discovered : [],
          milestonesClaimed: Array.isArray(w.compendium.milestonesClaimed) ? w.compendium.milestonesClaimed : [],
        }
      : { discovered: [], milestonesClaimed: [] },
    mailbox: Array.isArray(w.mailbox) ? w.mailbox : [],
    dailyCommissions: Array.isArray(w.dailyCommissions) ? w.dailyCommissions : [],
    townProjects: normalizeTownProjectsState(w.townProjects),
    automation: normalizeAutomationState(w.automation),
    recentDialogues: w.recentDialogues ?? [],
    userChats: restoreUserChats(w.userChats),
    seenNpcForms: Array.isArray(w.seenNpcForms)
      ? [...new Set(w.seenNpcForms.filter((id): id is string => typeof id === "string"))]
      : [],
    ...(w.marnieDailyStock && typeof w.marnieDailyStock === "object" ? { marnieDailyStock: { ...w.marnieDailyStock } } : {}),
    ...(w.wendyDailyOrders && typeof w.wendyDailyOrders === "object" ? { wendyDailyOrders: { ...w.wendyDailyOrders } } : {}),
    ...(w.fishSpotCasts && typeof w.fishSpotCasts === "object" && !Array.isArray(w.fishSpotCasts)
      ? {
          fishSpotCasts: Object.fromEntries(
            Object.entries(w.fishSpotCasts).flatMap(([spotId, entry]) =>
              entry && typeof entry === "object" && typeof entry.day === "number" && typeof entry.casts === "number"
                ? [[spotId, { day: entry.day, casts: Math.max(0, Math.floor(entry.casts)) }]]
                : [],
            ),
          ),
        }
      : {}),
    queue: (w.queue ?? [])
      .filter((event) => (event.type !== "npc_schedule" && event.type !== "npc_arrive") || restored.has(event.npc))
      .map((event) => event.type === "action_done" ? { ...event, action: restoreAction(event.action,w.farmUpgrades?.includes("house_upgrade")) } : event),
    events: w.events,
    resourceTimeline: w.resourceTimeline ?? [],
    logs: [],
  };

  // ★ 关键：日程循环靠事件自转（day_end → daily_tick），
  //   而 day_end 在触发时就被消费掉了。读档后必须把下一步补回去，
  //   否则世界会永远停在存档那一刻（这是实测出来的 bug）。
  if(migrateNpcSchedules){
    // Known pre-semantic saves contain old wall coordinates and obsolete scheduled captions.
    // Migrate only NPC choreography; player actions, inventory and NPC relationships remain intact.
    const minute=world.time % MINUTES_PER_DAY;
    for(const npc of world.npcs.values()){
      if(npc.away)continue;
      const slot=npcSlotsForDay(npc,world.weather.type,world.day,(world.townProjects?.finnAquaculture?.tier ?? 0)>=1,world.season,world.townProfile?.initialSeason).findLast(s=>s.from<=minute);
      const station=resolveNpcStation(slot ?? npc.home,npc.id);
      npc.position={map:station.map,x:station.x,y:station.y};npc.facing=station.facing;
      npc.activity=slot?.activity ?? "在家休息";npc.currentAction=undefined;
    }
    world.queue=world.queue.filter(e=>e.type!=="npc_schedule"&&e.type!=="npc_arrive");
  }
  rebuildSchedule(world);
  world.queue.push(...npcScheduleEvents(world).filter((event) => event.at > world.time && (migrateNpcSchedules || !restored.has(event.npc))));

  return world;
}

/** 读档后重建日程循环 + 唤醒 */
function rebuildSchedule(world: World): void {
  const inDay = world.time % MINUTES_PER_DAY;
  const todayStart = world.time - inDay;

  // 队列里已经有的，别重复加
  const hasDayEnd = world.queue.some((ev) => ev.type === "day_end");

  if (inDay < DAY_END) {
    // 还没到收工时间：补今天的 day_end
    if (!hasDayEnd) {
      world.queue.push({ at: todayStart + DAY_END, type: "day_end", day: world.day });
    }
  } else {
    // 已经过了收工时间：直接排明天的 daily_tick 和 day_end
    const nextDayStart = todayStart + MINUTES_PER_DAY + DAY_START;
    const hasTick = world.queue.some((ev) => ev.type === "daily_tick");
    if (!hasTick) {
      world.queue.push({ at: nextDayStart, type: "daily_tick", day: world.day + 1 });
    }
  }

  // 每个 bot 至少要有一个待唤醒事件，否则它就彻底睡着了
  for (const bot of world.bots.values()) {
    const hasUnreadChat = (world.userChats ?? []).some((m) => m.botId === bot.id && m.role === "user" && !m.delivered);
    const hasChatWake = world.queue.some((ev) => ev.type === "user_chat_wake" && ev.bot === bot.id);
    if (hasUnreadChat && !hasChatWake) {
      world.queue.push({ at: world.time, type: "user_chat_wake", bot: bot.id });
    }
    const hasWake = world.queue.some((ev) => ev.type === "wakeup" && ev.bot === bot.id);
    if (!hasWake && !bot.asleep) {
      const pendingUntil = world.queue.reduce((at, ev) =>
        ev.type === "action_done" && ev.bot === bot.id ? Math.max(at, ev.at) : at, world.time);
      world.queue.push({ at: Math.max(pendingUntil, bot.nextWakeAt), type: "wakeup", bot: bot.id });
    }
  }
}

// ---------- 文件读写 ----------

export function validateSlotName(slot: string): string | null {
  return /^[a-zA-Z0-9_\-\u4e00-\u9fa5]{1,32}$/.test(slot) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(slot) ? slot : null;
}

function slotPath(slot: string): string {
  if (validateSlotName(slot) === null) throw new RangeError("无效的存档槽名称");
  return join(SAVE_DIR, `${slot}.json`);
}

export function listSaves(): Array<{ slot: string; day: number; season: string; savedAt: number; bots: string[]; weather?: string; townName: string; residents: Array<{ name: string; appearance: Bot["appearance"] }> }> {
  if (!existsSync(SAVE_DIR)) return [];
  return readdirSync(SAVE_DIR, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isFile() || !entry.name.endsWith(".json")) return [];
    const slot = entry.name.slice(0, -5);
    if (validateSlotName(slot) === null) return [];
    try {
      const { version, savedAt, world } = JSON.parse(readFileSync(slotPath(slot), "utf8")) as SavePayload;
      if (version !== 1 || !Number.isFinite(savedAt) || !Number.isInteger(world.day) ||
        typeof world.season !== "string" || !world.bots.length ||
        !world.bots.every((bot) => typeof bot.name === "string") || !world.farm) return [];
      return [{ slot, day: world.day, season: world.season, savedAt, bots: world.bots.map((bot) => bot.name),
        weather: world.weather?.type, townName: world.townProfile?.name ?? slot,
        residents: world.bots.map((bot) => ({ name: bot.name, appearance: migrateAppearance(bot.appearance) })) }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.savedAt - a.savedAt || a.slot.localeCompare(b.slot));
}

export function archiveSaveToTrash(slot: string): string {
  const path = slotPath(slot);
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const dir = join(ROOT_DIR, "废纸篓", `${date}-save-delete`);
  mkdirSync(dir, { recursive: true });
  let timestamp = now.getTime();
  while (existsSync(join(dir, `${slot}-${timestamp}.json`))) timestamp++;
  const archivedTo = join(dir, `${slot}-${timestamp}.json`);
  const history = historyDir(slot);
  const moved = existsSync(history);
  if (moved) renameSync(history, archivedTo + ".history");
  try { renameSync(path, archivedTo); }
  catch (error) {
    if (moved) renameSync(archivedTo + ".history", history);
    throw error;
  }
  return archivedTo;
}

export function saveToFile(world: World, name = "autosave", savedAt = Date.now()): string {
  return replaceSavePayload(serializeWorld(world, savedAt), name);
}

export function replaceSavePayload(payload: SavePayload, name: string): string {
  const path = slotPath(name);
  if (!existsSync(SAVE_DIR)) mkdirSync(SAVE_DIR, { recursive: true });
  // Keep the last good save if writing the replacement fails (e.g. a full disk).
  const temp = path + "." + process.pid + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(payload, null, 2), { encoding: "utf8", flush: true });
    renameSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  return path;
}

export function loadFromFile(name = "autosave"): World {
  const path = slotPath(name);
  const raw = readFileSync(path, "utf8");
  return deserializeWorld(JSON.parse(raw) as SavePayload);
}

export function saveExists(name = "autosave"): boolean {
  return existsSync(slotPath(name));
}

export function readSavePayload(slot: string): SavePayload {
  return JSON.parse(readFileSync(slotPath(slot), "utf8")) as SavePayload;
}

export function createSaveFile(payload: SavePayload, slot: string): void {
  const path = slotPath(slot);
  if (hasHistory(slot)) throw Object.assign(new Error("存档历史已存在"), { code: "EEXIST" });
  if (!existsSync(SAVE_DIR)) mkdirSync(SAVE_DIR, { recursive: true });
  writeFileSync(path, JSON.stringify(payload, null, 2), { encoding: "utf8", flag: "wx" });
}

export function renameSaveFile(slot: string, newSlot: string): void {
  if (hasHistory(newSlot)) throw Object.assign(new Error("存档历史已存在"), { code: "EEXIST" });
  const source = slotPath(slot);
  const target = slotPath(newSlot);
  copyFileSync(source, target, constants.COPYFILE_EXCL);
  let moved = false;
  try {
    if (existsSync(historyDir(slot))) {
      renameSync(historyDir(slot), historyDir(newSlot));
      moved = true;
    }
    unlinkSync(source);
  } catch (error) {
    if (moved) renameSync(historyDir(newSlot), historyDir(slot));
    unlinkSync(target);
    throw error;
  }
}

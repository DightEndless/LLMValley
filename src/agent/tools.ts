import { processBatch } from "../core/talent-effects.ts";
import { residentSocialMode } from "../core/resident-presence.ts";
import { annexSites } from "../core/annex-sites.ts";
import { firstDelivery, planLine, cookingGate, cookerJob } from "../core/production-line.ts";
import { workCost, spendWork } from "../core/appetite.ts";
import { schedule as tvSchedule, showsFor, episode, tvNotice, playing, recallTV, channels, liveTV, roomTelevision } from "../core/television.ts";
import { commandJointPlan, plansFor } from "../core/joint-plans.ts";
import { waterStatus, wateringSchedule, waterIds } from "../core/watering-schedule.ts";
import { reflectSelf } from "../core/growth.ts";
import { proofs, permissions, placeOrder, status, quote, decide } from "../core/tailoring.ts";
// ============================================================
// 工具集 —— bot 与世界的唯一接口
//
// 设计原则：
//   1. 每个工具都返回 ok / time_cost_minutes / now（硬性规范）
//   2. AI 说「地方」，不说坐标；寻路归程序
//   3. 思考串行，排期时扣除体力、占用资源点；钓获和采矿成果在动作完成时入包
//      （两个 bot 抢同一块地，后到的直接失败）
//   4. 失败要说人话 + 给 hint
// ============================================================

import { harvestForecast, outdoorHarvestCountInSeason } from "../core/crop-forecast.ts";
import { livestockKnowledgeRecall } from "../core/tutorial-hints.ts";
import { randomUUID } from "node:crypto";
import { genderFromAppearance } from "../character/appearance.ts";
import {
  applyWardrobeChange,
  CATEGORY_LABELS,
  describeAppearance,
  extractWardrobeKeys,
  isWardrobeCategory,
  listWardrobeCategoriesSummary,
  renderMirrorPortraitPng,
  renderWardrobeSheetPng,
  WARDROBE_CATEGORIES,
} from "../character/wardrobe-catalog.ts";
import type { Bot, FarmLivestockBuilding, FarmMachine, Item, ToolResult, Plot, AreaId, MapId, Position, TownInteraction, ToolLevels, MachineLocation, WorkshopShed } from "../types.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";
import { type GameWorld, ActionPlan } from "../core/world.ts";
import type { Action } from "../types.ts";
import { captureResources, projectResources, recordResources, resourceItemKey } from "../core/resource-timeline.ts";
import { residentPosition } from "../core/resident-presence.ts";
import { formatClock, isWeekend } from "../core/time.ts";
import { crops, cropById, cropByName, cropBySeedName, cheapestSeedPrice, itemDisplayName, itemNameKey, matchesItemName } from "../data/game-data.ts";
import { catalogItem, fishingBait, itemStack, resourceItem, shopMenu, type ItemShop } from "../data/items.ts";
import { FOREST_SHORTCUT_COPY, PROJECT_COMPLETION_MAILS, WORLD_TREE_STAGE_DIALOGUES } from "../data/story-copy.ts";
import {
  CLAIRE_HAIRCUT_FEEDBACK,
  DELIVERY_NOTES,
  FESTIVAL_ATTEND_COPY,
  RANCH_FEEDBACK,
  WARDROBE_EQUIP_FEEDBACK,
  WEEKEND_MARKET_STALL_BARKERS,
} from "../data/atmosphere-copy.ts";
import { FARM_H, FARM_HOUSE_DOOR, FIELD_BOUNDS } from "../data/farm-map.ts";
import {
  WORKSHOP_SHED_H,
  WORKSHOP_SHED_SLOTS,
  WORKSHOP_SHED_W,
  canPlaceWorkshopShed,
  describeFarmSite,
  findNearestValidWorkshopShedSite,
  pickWorkshopShedForMachine,
  repackAllWorkshopSheds,
  suggestWorkshopShedSites,
  workshopShedUsedSlots,
} from "../core/workshop-sheds.ts";
import {
  farmObstacleSummary,
  isFarmCorridorOrYard,
  plantTimberTree,
  timberSeedIdForSpecies,
  timberSpeciesFromSeedId,
} from "../core/farm-obstacles.ts";
import { buildingDoorPoint, buildTownBlueprint, townPlaces, type ServiceKind, type TownPlace } from "../data/town.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { INTERIORS, interiorForBuilding, interiorGuest, isInteriorMap } from "../data/interiors.ts";
import { fishItem, fishPool, fishingSpotDecay, type FishingSetup } from "../data/fish.ts";
import {
  addItemStack,
  addItemsToBag,
  addToBag,
  bagCapacity, bagUsage,
  canAddItemStack,
  canAddItemsToBag,
  canAddToBag,
  CHEST_TIER2_CAPACITY,
  CHEST_TIER3_CAPACITY,
  chestCapacity,
  DEFAULT_BAG_CAPACITY,
  EXPANDED_BAG_CAPACITY,
  itemSellPrice,
  MAX_BAG_CAPACITY,
} from "../core/inventory.ts";
import {
  COOKING_RECIPES,
  MACHINE_RECIPES,
  SPRINKLER_RECIPES,
  facilitySlots,
  findCookingRecipe,
  findMachineRecipe,
  findSprinklerRecipe,
  formatIngredients,
  machineLabel,
  machineSlotCost,
  millInput,
  patchSprinklerCount,
  resolveMachineJob,
  takeRecipeIngredients,
} from "../core/crafting.ts";
import {
  CULINARY_RECIPES,
  MARNIE_DAILY_CLOTHS,
  MARNIE_DAILY_CLOTH_LIMIT,
  MARNIE_DAILY_DAIRY,
  MARNIE_DAILY_DAIRY_LIMIT,
  MARNIE_DAIRY_DISCOUNT_DAYS,
  PANTRY_PACKS,
  REFILL_PORTIONS_PER_BOTTLE,
  WENDY_DAILY_ORDER_CAP,
  WENDY_MEDICINES,
  activeBotBuffs,
  addPantrySeasoning,
  buildMedicineStack,
  canCookAtFarmhouse,
  commitWardrobeAppearance,
  prepareCookingBatch, handCookingMinutes,
  evaluateWardrobeCommit,
  fiaSeasonalRecipe,
  findCulinaryRecipe,
  findMarnieDailyCloth,
  findMarnieDailyDairy,
  findPantryPack,
  findWendyMedicine,
  formatBuffLabel,
  formatCulinaryIngredients,
  formatMedicineIngredients,
  formatPantrySummary,
  isRecipeUnlocked,
  marnieDailyClothRemaining,
  marnieDailyDairyPrice,
  marnieDailyRemaining,
  recipesByTeacher,
  recordMarnieDailyClothPurchase,
  recordMarnieDailyPurchase,
  recordWendyOrder,
  refillableSeasoningForItem,
  scaleBuffByQuality,
  findFishDef,
  recipeAcceptsFish,
  recipeHasFish,
  scaleRecoveryByQuality,
  takeCulinaryIngredients,
  wendyDailyRemaining,
  type CulinaryTeacherId,
} from "../core/culinary.ts";
import {
  ARMOR_TIERS,
  GEAR_UPGRADES,
  MINE_ENTRANCE_POS,
  MINE_FLOORS,
  WEAPON_TIERS,
  botCombatStats,
  botGear,
  computeMineHpLoss,
  foodCombatBuff,
  gearCostText,
  mineFloorDef,
  previewMineFloor,
} from "../core/mine.ts";
import {
  DEFAULT_TOOL_LEVELS,
  HOE_DAILY_BYPRODUCT_CAP,
  axeSpec,
  hoeSpec,
  hoeWorkEnergy,
  hoeWorkMinutes,
  pickaxeDelveEnergy,
  pickaxeSpec,
  pickaxeWorkMinutes,
  toolLevel,
  toolUpgradeHighlight,
  wateringCanSpec,
  wateringWorkEnergy,
  wateringWorkTime,
  type ToolTier,
} from "../core/tool-levels.ts";
import { prepareHarvest, commitHarvest } from "../core/harvest.ts";
import { gatheringItems, gatheringToolBonus } from "../core/gathering.ts";
import {routes, outingCost, searchArea, type Area} from "../core/outings.ts";
import {kitRecipes,mineBench} from "../core/mine-kit.ts";
import {fieldGuide,dreamGuide} from "../core/mine-fauna.ts";
import {mineNotebook,survey,validate,weapons} from "../core/shallow.ts";
import {busy as mineConflict} from "../core/shallow-turn.ts";
import { prepareItemTransfer } from "../core/inventory-transfer.ts";
import { BOOKS, WORKSHOP_BOOK, botHousing, COTTAGES, findLandmark, homePosition } from "../data/town-life.ts";
import { boardFull, canHear, canReply, contributionStacks, landmarkCatalog, nearbyTeammates, noticeError, noticeRequirements, recordTeammateBroadcast, socialContext } from "../core/town-life.ts";
import { autoGreetNearbyNpc, discountedPrice, findNpc, finishNpcExchange, giveToNpc, MAX_NPC_TALK_TURNS, npcFriendshipDiscount, npcNearby, npcPose, projectNpc, talkToNpc, boostFestivalFriendship, boostNpcFriendship } from "../core/npcs.ts";
import {
  BARN_POS,
  BUTCHER_TABLE_COST,
  BUTCHER_TABLE_POS,
  COOP_POS,
  MARNIE_NPC_ID,
  MAX_ANIMAL_HEALTH,
  RANCH_CATALOG,
  RANCH_PRICE_DISCOUNT_FRIENDSHIP,
  animalAdultDays,
  animalHealth,
  animalsInHousing,
  canPlaceLivestockBuilding,
  createFarmAnimal,
  findNearestValidLivestockSite,
  hasButcherTable,
  hasHousing,
  housingCapacity,
  housingDoorPos,
  housingLabel,
  housingLevel,
  livestockBuildingsOf,
  livestockFootprint,
  livestockSummary,
  pickLivestockBuildingForAnimal,
  ranchCatalogBasePrice,
  ranchUnitPrice,
  requiredHousingLevel,
  slaughterAnimal,
  suggestLivestockSites,
} from "../core/livestock.ts";
import {
  FRUIT_TREE_DEFS,
  TREE_FERTILIZER_RECIPES,
  applyTreeFertilizer,
  findFruitTreeDef,
  findTreeFertilizerRecipe,
  harvestOrchard,
  plantFruitTree,
  treeFruitStar,
} from "../core/orchard.ts";
import { compendiumSummary, contextualCompendiumHints, recordCompendiumDiscovery } from "../core/compendium.ts";
import {
  MAILBOX_POS,
  activeCommissions,
  claimMailboxAttachments,
  enqueueMail,
  readMailbox,
  unclaimedMailCount,
  unreadMailCount,
} from "../core/mailbox.ts";
import {
  AQUACULTURE_BUILD_DAYS,
  AQUACULTURE_START_COST,
  AQUACULTURE_UPGRADE_COSTS,
  aquacultureEligibility,
  aquacultureSummary,
  cleanAquaculturePen,
  ensureAquaculture,
  ensureAquaculturePenCount,
  feedAquaculturePen,
  stockAquaculturePen,
} from "../core/aquaculture.ts";
import {
  ANNEX_DEEDS,
  FRESHWATER_BLUEPRINT_COST,
  LAKE_BEACON_COST,
  LAKE_TRAP_POS,
  SEA_TRAP_POS,
  TOWN_PROJECTS,
  allFourProjectsCompleted,
  allMainProjectsCompleted,
  annexDeedForLevel,
  buildAnnexPlotsForTier,
  ensureTownProjects,
  finishTownProjectContribute,
  hakeCycleForDay,
  hakeSupplyDeals,
  isProjectCompleted,
  markProjectDiscovered,
  projectBill,
  townProjectsSummary,
  trapForecast,
  trapUpgradeCost,
} from "../core/town-projects.ts";
import {
  CATALYST_EXCHANGE_COST,
  WORLD_TREE_POS,
  ensureWorldTree,
  worldTreeCombatBonuses,
  worldTreeNurtureCost,
  worldTreeSkillsForStage,
  worldTreeSummary,
} from "../core/world-tree.ts";
import {
  CLAIRE_GREENHOUSE_FRIENDSHIP,
  CRAFTSMAN_GREENHOUSE_FRIENDSHIP,
  FARM_GREENHOUSE_POS,
  GREENHOUSE_BUILD_COST,
  GREENHOUSE_BUILD_DAYS,
  GREENHOUSE_UPGRADE_COSTS,
  ensureFarmGreenhouse,
  ensureGreenhousePlots,
  farmGreenhouseEligibility,
  farmGreenhouseSummary,
} from "../core/greenhouse.ts";
import {
  BLACKSMITH_AUTO_RECIPES,
  SILO_MAX_TIER,
  automationSummary,
  collectorInstallCost,
  computeAutomationUpkeep,
  describeCollectorCost,
  ensureAutomation,
  hubManagedSlotCap,
  hubUpgradeCost,
  maxEngineeringLevel,
  siloCapacity,
  siloUpgradeCost,
} from "../core/automation.ts";
import {
  FERTILIZER_DEFS,
  FERTILIZER_DURATION_DAYS,
  FODDER_GRASS_DEF,
  findFertilizerDef,
  isFodderSeedQuery,
} from "../core/fertilizer.ts";
import {
  LEVEL_THRESHOLDS,
  RESEARCH_DOMAINS,
  RESEARCH_SPECS,
  RESPEC_COST, MASTERIES, MASTERY_COST,
  artisanStarBonus,
  ensureBotResearch,
  farmProduceStarBonus,
  fishingStarBonus,
  miningYieldMultiplier,
  findResearchSpec,
  grantResearchXp,
  isArtisanOutputId,
  researchSummary,
} from "../core/research.ts";
import {
  WEEKEND_MARKET_ALIASES,
  WEEKEND_MARKET_HOURS,
  WEEKEND_MARKET_POS,
  WEEKEND_MARKET_SELL_BONUS,
  calendarSeasonLabel,
  calendarSnapshot,
  ensureFestivalParticipation,
  festivalForDay,
  festivalGiftItem,
  festivalStallDeals,
  findFestivalByQuery,
  getFestivalParticipation,
  isFestivalActive,
  isGenericFestivalQuery,
  isShopOpen,
  isWeekendMarketOpen,
  judgeHarvestExhibit,
  shopClosedInfo,
  upcomingFestival,
  weekendMarketDeals,
  weekendMarketSellPrice,
  type FestivalDef,
  type MarketDealItem,
} from "../core/calendar.ts";
import { generateNpcReply, maybeCompressNpcDialogueMemory } from "../ai/npc-dialogue.ts";
import { prepareSmallTalk } from "../core/npcs.ts";
import type { LLMCaller } from "../ai/llm.ts";
import { formatOpenCommitments } from "../core/day-prefix.ts";
import { recordCommitment } from "../core/commitments.ts";
import { recordToday, remember } from "../core/memory.ts";
import { expandMemory, searchMemory } from "./archive.ts";
import { pushTodayLore, readNote, upsertNote } from "../core/notes.ts";
import { appendBotReply, cleanChatText } from "../core/comm.ts";

import { OPEN_MAPS, MAP_LABEL, MAP_LANDING, NORTH_ANNEX_LANDING, gridPosition, isWalkableCell, route, routeMinutes, withinWalkingSteps } from "../core/navigation.ts";
import {
  computeFarmPatches,
  coordKey,
  ensurePlotsAt,
  isFarmTillable,
  normalizeFieldNames,
  resolveFieldPlots,
  resolvePresetArea,
  sanitizePatchName,
  selectNewPatchCoords,
  selectPatchExpansionCoords,
  setPatchName,
} from "../core/farm-patches.ts";
import { renderPose } from "../render/action-timeline.ts";
import { describeSceneOverview, renderSceneSnapshot } from "../render/scene-snapshot.ts";
import { expeditionView } from "../render/expedition-vision.ts";
export { MAP_LABEL, OPEN_MAPS } from "../core/navigation.ts";

// ---------- 店铺功能的对外说法 ----------
const SERVICE_LABEL: Record<ServiceKind, string> = {
  seeds: "买种子、烘焙食品和鱼饵／回收物品",
  flower: "买当季花种、花礼和洋甘菊花茶",
  heal: "看病",
  tools: "升级工具",
  build: "造建筑",
  social: "聚会、喝一杯或买外带餐点",
};

// ---------- 时间消耗表（对齐 spec/04-agent.md） ----------
export const TIME_COST = {
  look: 0,
  see: 0,
  till: 2, // 每格
  plant: 1,
  water: 1,
  harvest: 1,
  fish: 60,
  forage: 15,
  mine: 30,
  craft: 15,
  storage: 2,
  ship: 2,
  talk: 1,
  shop: 10,
  eat: 5,
} as const;

const HOUSE_CHEST_POS: Position = { map: "house", x: 13, y: 2 };
const HOUSE_STOVE_POS: Position = { map: "house", x: 3, y: 2 };
const SHIPPING_BIN_POS: Position = { map: "farm", x: 32, y: 9 };

const BACKPACK_UPGRADES = [
  {
    id: "backpack_28",
    name: "大号帆布背包",
    price: 1000,
    capacity: EXPANDED_BAG_CAPACITY,
    aliases: ["backpack_24", "背包扩容", "24格背包", "24格大背包", "28格背包", "大背包", "背包"],
  },
  {
    id: "backpack_40",
    name: "终极探险背包",
    price: 10000,
    capacity: MAX_BAG_CAPACITY,
    aliases: ["40格背包", "终极背包", "终极探险背包"],
  },
] as const;

function findBackpackUpgradeQuery(input: string) {
  const key = itemNameKey(input);
  if (!key) return undefined;
  return BACKPACK_UPGRADES.find((u) =>
    u.id === key || itemNameKey(u.name) === key || u.aliases.some((alias) => itemNameKey(alias) === key));
}

function isBackpackUpgradeQuery(input: string): boolean {
  return findBackpackUpgradeQuery(input) !== undefined;
}

const AREA_LABEL: Record<AreaId, string> = {
  north_field: "北边田",
  east_field: "东边田",
  south_field: "南边田",
};

const MAP_ALIASES = new Map<string, MapId>([
  ...Object.entries(MAP_LABEL).flatMap(([id, label]) => [[id, id as MapId], [label, id as MapId]] as const),
  ...Object.values(INTERIORS).flatMap(({ id, name, buildingId }) => [[name, id], [buildingId, id]] as const),
  ["forest_cabin", "in_forest_cabin"],
  ["巡林员木屋", "in_forest_cabin"],
  ["林间木屋", "in_forest_cabin"],
  ["叶琳家", "in_forest_cabin"],
  ["玛茜家", "in_house_west_2"],
  ["海克家", "in_house_west_2"],
  ["海克与玛茜家", "in_house_west_2"],
  ["温蒂家", "in_house_east_1"],
  ["老怀特家", "in_coast_light"],
  ["灯塔", "in_coast_light"],
  ["海岸灯塔", "in_coast_light"],
  ["芬恩家", "in_beach_hut"],
  ["渔夫小屋", "in_beach_hut"],
  ["海滩小屋", "in_beach_hut"],
  ["语花玻璃温室", "in_shop_flower_greenhouse"],
  ["玻璃温室", "in_shop_flower_greenhouse"],
  ["语花温室", "in_shop_flower_greenhouse"],
  ["海湾镇", "town"],
  ["海滩区", "beach"],
  ["湖边", "lake"],
]);
const TOWN_BLUEPRINT = buildTownBlueprint();
const TOWN_PLACES = townPlaces();
const TOWN_WAYPOINTS = TOWN_BLUEPRINT.buildings.filter((building) =>
  building.name && !TOWN_PLACES.some((place) => place.id === building.id));
const FOUNTAIN_PROP = TOWN_BLUEPRINT.props.find((prop) => prop.id === "plaza_fountain");
const PLAZA_FOUNTAIN_POS: Position = gridPosition({
  map: "town",
  x: FOUNTAIN_PROP?.x ?? 28,
  y: (FOUNTAIN_PROP?.y ?? 21) + 1,
});

let activeRouteWorld: Pick<GameWorld, "townProjects"> | undefined;

function worldRouteOpts(world?: Pick<GameWorld, "townProjects">) {
  const target = world ?? activeRouteWorld;
  return {heritage:target?.townProjects?.heritage,forestShortcut:!!target?.townProjects?.forestShortcutUnlocked,
    expandedHouse:!!(target as Partial<GameWorld>)?.farmUpgrades?.includes("house_upgrade")};
}

export function travelMinutes(from: Position, to: Position, world?: Pick<GameWorld, "townProjects">): number | null {
  const path = route(from, to, worldRouteOpts(world));
  return path ? routeMinutes(path) : null;
}

function shopGuest(place: TownPlace): Position {
  return interiorGuest(interiorForBuilding(place.id)!);
}

function fieldCenter(world: GameWorld, area: AreaId): Position | null {
  const plots = plotsInArea(world, area);
  if (!plots.length) return null;
  return gridPosition({
    map: "farm",
    x: plots.reduce((sum, p) => sum + p.x, 0) / plots.length,
    y: plots.reduce((sum, p) => sum + p.y, 0) / plots.length,
  });
}

type Walk = { path: Position[]; minutes: number; energy: number };
function prepareWalk(from: Position, to: Position, world?: Pick<GameWorld, "townProjects">): Walk | null {
  const path = route(from, to, worldRouteOpts(world));
  if (!path) return null;
  const minutes = routeMinutes(path);
  return { path, minutes, energy: 0 };
}

function occupiedCellsOnMap(
  world: GameWorld,
  map: MapId,
  at: number,
  excludeBotId?: string,
): Set<string> {
  const occupied = new Set<string>();
  for (const other of world.bots.values()) {
    if (other.id === excludeBotId) continue;
    if (other.position.map === map) {
      occupied.add(`${other.position.x},${other.position.y}`);
    }
  }
  for (const npc of world.npcs.values()) {
    if (npc.away) continue;
    const pose = npcPose(projectNpc(world, npc, at), at);
    if (pose.map === map) {
      occupied.add(`${pose.x},${pose.y}`);
    }
  }
  return occupied;
}

function fishingStandOffsets(facing: "down" | "up" | "left" | "right"): ReadonlyArray<readonly [number, number]> {
  return facing === "down" || facing === "up"
    ? [[1, 0], [-1, 0], [2, 0], [-2, 0], [0, -1], [0, 1], [1, -1], [-1, -1]]
    : [[0, -1], [0, 1], [0, -2], [0, 2], [1, 0], [-1, 0], [1, -1], [1, 1]];
}

/** 目标格已被其他居民或 NPC 占用时，优先避让到相邻可站位（钓点优先沿岸/栈桥并排），避免 3D 模型重叠。 */
function resolveUnoccupiedTarget(
  ctx: ToolCtx,
  target: Position,
  preferredOffsets?: ReadonlyArray<readonly [number, number]>,
): Position {
  const occupied = occupiedCellsOnMap(ctx.world, target.map, ctx.plan.cursor, ctx.bot.id);
  const key = (x: number, y: number) => `${x},${y}`;
  if (!occupied.has(key(target.x, target.y))) return target;
  const ringOffsets: Array<readonly [number, number]> = [
    ...(preferredOffsets ?? []),
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [2, 0], [-2, 0], [0, 2], [0, -2],
  ];
  // 若本人已经在目标相邻的合法空位（如连续钓鱼），保持原地不再左右挪步。
  if (
    ctx.bot.position.map === target.map &&
    !occupied.has(key(ctx.bot.position.x, ctx.bot.position.y)) &&
    ringOffsets.some(([dx, dy]) => target.x + dx === ctx.bot.position.x && target.y + dy === ctx.bot.position.y)
  ) {
    return ctx.bot.position;
  }
  const seen = new Set<string>([key(target.x, target.y)]);
  for (const [dx, dy] of ringOffsets) {
    const x = target.x + dx;
    const y = target.y + dy;
    const k = key(x, y);
    if (seen.has(k) || occupied.has(k)) continue;
    seen.add(k);
    const candidate: Position = { map: target.map, x, y };
    if (!isWalkableCell(candidate)) continue;
    if (prepareWalk(ctx.bot.position, candidate, ctx.world)) return candidate;
  }
  return target;
}

function commitWalk(ctx: ToolCtx, walk: Walk, target: string, desc: string): void {
  if (!walk.minutes) return;
  const { bot, plan, world } = ctx;
  const buffs = activeBotBuffs(bot, world.day).totals;
  const minutes = buffs.moveSpeedPct > 0
    ? Math.max(1, Math.round(walk.minutes * (1 - buffs.moveSpeedPct)))
    : walk.minutes;
  const energy = Math.max(0, walk.energy - buffs.allEnergySave);
  bot.energy -= energy;
  bot.position = walk.path.at(-1)!;
  plan.push({ type: "go", minutes, energyCost: energy, target, path: walk.path, desc });
}

// ============================================================
// 工具上下文
// ============================================================

import { commandSharedActivity, gatheredMealHint, sharedActivitiesFor } from "../core/shared-activities.ts";
import { reflectResidentRelationship, residentRelationshipContext } from "../core/resident-relationships.ts";
import { findResident, planResidentGift, isGoldGiftQuery, residentVisit } from "./resident-exchange-tools.ts";
import { settleGold } from "../core/resident-exchange.ts";
import {
  PUBLIC_TREASURY_OWNER,
  finishFarmTreasuryDonate,
  isMultiResidentWorld,
  publicTreasuryBalance,
} from "../core/public-treasury.ts";

export interface ToolCtx {
  casualCaller?: LLMCaller;
  casualPreview?: boolean;
  farmPreview?: {before:(action:string,args:Record<string,unknown>)=>void;after:(result:ToolResult)=>void};
  /** Only a replay may constrain field work to the tiles it rehearsed. */
  replayPlots?: ReadonlySet<string>;
  agenda?: { name: string; proceed: boolean; attending?:string };
  incoming?: readonly {id:string}[];
  world: GameWorld;
  bot: Bot;
  plan: ActionPlan;
  chatOnly?: boolean;
  confirmSleepAtHome?: boolean;
}

function snapshotForCtx(ctx: ToolCtx) {
  if (!ctx.chatOnly) return { ...ctx.world.snapshot(ctx.bot), time: ctx.plan.cursor };
  const proj = projectResources(ctx.world, ctx.world.time).bots.get(ctx.bot.id);
  if (!proj) return ctx.world.snapshot(ctx.bot);
  return ctx.world.snapshot({ ...ctx.bot, ...proj });
}

function ok(ctx: ToolCtx, extra: Record<string, unknown> = {}): ToolResult {
  return {
    ok: true,
    time_cost_minutes: ctx.plan.elapsed,
    now: snapshotForCtx(ctx),
    ...extra,
  };
}

function arrivalResidents({ world, bot }: ToolCtx, at: number) {
  const room = isInteriorMap(bot.position.map);
  const locals = [...world.npcs.values()]
    .filter((npc) => !npc.away)
    .map((npc) => projectNpc(world, npc, at))
    .filter((npc) => room ? npcPose(npc, at).map === bot.position.map : npcNearby(npc, bot.position, at))
    .map(({ name, role, activity }) => ({ name, role, activity }));
  return [...locals, ...nearbyTeammates(world, bot, at)];
}

type ToolFailure = Pick<ToolResult, "time_cost_minutes" | "now"> & {
  ok: false;
  error: string;
  hint?: string;
};

function fail(ctx: ToolCtx, error: string, hint?: string): ToolFailure {
  return {
    ok: false,
    error,
    ...(hint ? { hint } : {}),
    time_cost_minutes: 0,
    now: snapshotForCtx(ctx),
  };
}

// ---------- 背包与容器 ----------

function stacksIn(list: readonly Item[], name: string): Item[] {
  const item = list.find((i) => i.count > 0 && matchesItemName(i, name))
    ?? list.find((i) => i.count > 0 && i.id === name.trim());
  return item ? list.filter((i) => i.id === item.id && i.kind === item.kind) : [];
}

function bagStacks(bot: Bot, name: string): Item[] {
  return stacksIn(bot.bag, name);
}

function stackCount(items: Item[]): number {
  return items.reduce((sum, item) => sum + item.count, 0);
}

function removeStacks(list: Item[], items: Item[], count: number): Item[] {
  let left = count;
  for (const item of items) {
    if (left <= 0) break;
    const take = Math.min(item.count, left);
    item.count -= take;
    left -= take;
  }
  return list.filter((i) => i.count > 0);
}

function removeFromBag(bot: Bot, items: Item[], count: number): void {
  bot.bag = removeStacks(bot.bag, items, count);
}

function saleTotal(items: Item[], count: number, market = false): number {
  return prepareItemTransfer(items, count, [], Infinity)!.reduce((sum, item) => {
    const price = itemSellPrice(item);
    return sum + item.count * (market ? weekendMarketSellPrice(item, price) : price);
  }, 0);
}

// ---------- 农田查找 ----------

function plotsInArea(world: GameWorld, area: AreaId): Plot[] {
  return world.farm.plots.filter((p) => p.area === area);
}

function resolveArea(raw: unknown): AreaId | null {
  return resolvePresetArea(raw);
}

function remainingFarmWork(world: GameWorld, kind: "water" | "harvest"): string {
  const task = kind === "water" ? "待浇" : "可收";
  const options = computeFarmPatches(world).flatMap(patch => {
    const count = patch.plots.filter(p => p.crop &&
      (kind === "water" ? !p.wateredToday : p.crop.stage >= 4)).length;
    return count ? [`${patch.idLabel} ${count}格`] : [];
  });
  return options.length ? `当前${task}：${options.slice(0, 6).join("、")}` : `当前农场没有${task}作物，可安排其他工作`;
}

function fieldHint(world: GameWorld, forTill = false): string {
  const patches = computeFarmPatches(world).map((p) => p.displayName);
  const parts = [
    ...(forTill ? ["new / here / 原地（自由开垦）"] : []),
    ...(patches.length ? [patches.join("、")] : []),
    "北边田、东边田、南边田",
  ];
  return `可选：${parts.join("；")}`;
}

// ============================================================
// look —— 不消耗时间，看清环境
// ============================================================

export function toolLook(ctx: ToolCtx, args: Record<string, unknown> = {}): ToolResult {
  const rawBot = ctx.bot;
  const rawWorld = ctx.world;
  const projected = ctx.chatOnly ? projectResources(rawWorld, rawWorld.time) : undefined;
  const projBotRes = projected?.bots.get(rawBot.id);
  const bot: Bot = ctx.chatOnly
    ? {
        ...rawBot,
        position: residentPosition(rawWorld, rawBot),
        energy: projBotRes?.energy ?? rawBot.energy,
        hunger: projBotRes?.hunger ?? rawBot.hunger,
        hp: projBotRes?.hp ?? rawBot.hp,
        wallet: projBotRes?.wallet ?? rawBot.wallet,
        bag: projBotRes?.bag ?? rawBot.bag,
      }
    : rawBot;
  const world: GameWorld = ctx.chatOnly && projected
    ? Object.assign(Object.create(rawWorld) as GameWorld, {
        farm: {
          ...rawWorld.farm,
          plots: projected.plots,
          chest: projected.chest,
          storage: projected.storage,
        },
      })
    : rawWorld;
  if (args.topic === "chat") {
    const keyword = String(args.keyword ?? "").trim().toLowerCase();
    const before = typeof args.before === "number" ? args.before : Infinity;
    const hits = world.userChats.filter(m => m.botId === bot.id && m.role !== "aside" &&
      m.at <= world.time && m.seq < before && m.text.toLowerCase().includes(keyword));
    const page = hits.slice(-8);
    return ok(ctx, {
      历史对话: page.map(({seq,at,role,text}) => ({seq,at,role,text})),
      ...(hits.length > page.length ? {nextBefore: page[0]!.seq} : {}),
    });
  }
  if (args.topic === "knowledge") return ok(ctx, {
    看过的课程: recallTV(bot),
    书摘: BOOKS.filter(b => bot.knowledge.has("book:" + b.id)).map(({title, excerpt}) => ({title, excerpt})),
  });
  if (args.topic === "recipes") return ok(ctx, {
    已掌握: CULINARY_RECIPES.filter(r => isRecipeUnlocked(bot,r)).map(r => ({
      名称:r.name, 每份分钟:handCookingMinutes(r), 材料:formatCulinaryIngredients(r), 灶台条件满足:canCookAtFarmhouse(world,r),
      背包和调料齐备:prepareCookingBatch(r,structuredClone(bot.bag),structuredClone(world.farm.pantry)).ok,
    })),
  });
  if (args.topic === "workshop") {
    const auto = ensureAutomation(world);
    return ok(ctx, {
      调度:automationSummary(world), 原料仓:auto.inputBin, 成品仓:auto.outputBin,
      共用调料:formatPantrySummary(world.farm.pantry),
      机器:(world.farm.machines ?? []).map(m => ({
        id:m.id, 名称:machineLabel(m.kind), 状态:machineStatusText(world,m), 线路:m.line,
      })),
    });
  }
  const here = bot.position.map;
  const visibleChest = projected?.chest ?? (rawWorld.resourceTimeline.some((c) => c.chest?.length) ? projectResources(rawWorld, rawWorld.time).chest : (world.farm.chest ?? []));
  const actual = projected?.plots ?? (rawWorld.resourceTimeline.some(c=>c.plots?.length) ? projectResources(rawWorld).plots : rawWorld.farm.plots);
  const farmView = Object.assign(Object.create(rawWorld) as GameWorld, {farm:{...rawWorld.farm,plots:actual}});
  const activePatches = computeFarmPatches(farmView);
  const waterCounts = (plots: Plot[]) => {
    const state = waterStatus(rawWorld,plots.map(p => p.id),bot.id,undefined,actual);
    return {dry:state.dry, reservedDry:state.reserved, availableDry:state.free};
  };

  const lines: string[] = [];
  lines.push(`你在${MAP_LABEL[here]}`);

  if (here === "farm") {
    for (const patch of activePatches) {
      const planted = patch.plots.filter((p) => p.crop).length;
      const dryPlanted = patch.plots.filter((p) => p.crop && !p.wateredToday).length;
      lines.push(
        `${patch.displayName}（${patch.landmarkLabel}）：${patch.plots.length}格已耕，${planted}格有作物` +
          (dryPlanted > 0 ? `，${dryPlanted}格今天没浇水` : ""),
      );
    }
    if (activePatches.length > 0) {
      const presetSpace = (["north_field", "east_field", "south_field"] as AreaId[])
        .map((area) => {
          const ps = plotsInArea(world, area);
          const untilled = ps.filter((p) => !p.tilled && !p.crop).length;
          return `${AREA_LABEL[area]}剩余 ${untilled}/${ps.length} 格`;
        })
        .join("、");
      lines.push(`预设区空地（已含于上方编号田块）：${presetSpace}`);
    } else {
      for (const area of ["north_field", "east_field", "south_field"] as AreaId[]) {
        const ps = plotsInArea(world, area);
        lines.push(`${AREA_LABEL[area]}：未开垦（${ps.length}格）`);
      }
    }
    const ready = world.farm.plots.filter(
      (p) => p.crop && cropByName(p.crop.id) && p.crop.stage >= 4,
    ).length;
    if (ready > 0) lines.push(`★ ${ready} 格作物已成熟，可以收`);
    const forecasts = new Set(world.farm.plots.flatMap(p => p.crop && p.crop.stage < 4
      ? [(p.map === "farm_greenhouse" ? "温室" : "露天") + (cropByName(p.crop.id)?.name ?? p.crop.id) + "：" + harvestForecast(world,p.crop.id,p)] : []));
    lines.push(...forecasts);
    if (world.farm.storage.length > 0) {
      const est = world.farm.storage.reduce((sum, item) => sum + itemSellPrice(item) * item.count, 0);
      lines.push(`出货箱：${world.farm.storage.map((i) => `${itemDisplayName(i)}×${i.count}`).join("、")}（明早 06:00 结算约 ${est} G）`);
    }
    if (visibleChest.length > 0) {
      lines.push(`农舍储物箱：存有 ${visibleChest.length}/${chestCapacity(world)} 格物品`);
    }
    if (world.farm.lastShippingReport?.day === world.day) {
      lines.push(`今早出货到账：${world.farm.lastShippingReport.total} G`);
    }
    const ls = livestockSummary(world);
    if (ls.hasCoop || ls.hasBarn) {
      const parts: string[] = [];
      if (ls.hasCoop) parts.push(`鸡舍 ${ls.coopCount}/${ls.coopCapacity} 只`);
      if (ls.hasBarn) parts.push(`牛棚 ${ls.barnCount}/${ls.barnCapacity} 头`);
      lines.push(`畜牧：${parts.join("、")}，牧草 ${ls.hay} 份${ls.readyCount > 0 ? `，${ls.readyCount} 份蛋奶待收取` : ""}`);
    }
    const annexLevel = ensureTownProjects(world).farmAnnexLevel;
    if (annexLevel > 0) {
      const annexPlots = world.farm.plots.filter((p) => p.map === "north_annex");
      const annexTilled = annexPlots.filter((p) => p.tilled || p.crop).length;
      const annexReady = annexPlots.filter((p) => (p.crop?.stage ?? 0) >= 4).length;
      lines.push(`北方新田（第 ${annexLevel} 期，共 ${annexPlots.length} 格）：已耕 ${annexTilled} 格${annexReady > 0 ? `，${annexReady} 格可收` : ""}（可用 go("北方新田") 前往）`);
    }
    const gh = farmGreenhouseSummary(world);
    if (gh.tier > 0) {
      const ghPlots = world.farm.plots.filter((p) => p.map === "farm_greenhouse");
      const ghReady = ghPlots.filter((p) => (p.crop?.stage ?? 0) >= 4).length;
      lines.push(`反季农场温室（${gh.tier} 阶，共 ${ghPlots.length} 格）：${ghReady > 0 ? `${ghReady} 格可收` : "恒温运行中"}（用 area="农场温室" 播种/浇水/收获）`);
    } else if (gh.underConstruction) {
      lines.push(`反季农场温室：克莱儿与三工匠联合施工中（预计第 ${gh.buildingUntilDay} 天清晨落成）`);
    }
  }
  if (here === "north_annex") {
    const annexPlots = actual.filter((p) => p.map === "north_annex");
    const tilled = annexPlots.filter((p) => p.tilled || p.crop).length;
    const planted = annexPlots.filter((p) => p.crop).length;
    const dry = annexPlots.filter((p) => p.crop && !p.wateredToday).length;
    const ready = annexPlots.filter((p) => (p.crop?.stage ?? 0) >= 4).length;
    lines.push(`北方新田（第 ${ensureTownProjects(world).farmAnnexLevel} 期，共 ${annexPlots.length} 格）：已耕 ${tilled} 格，种植 ${planted} 格${dry > 0 ? `，${dry} 格待浇水` : ""}${ready > 0 ? `，${ready} 格已成熟` : ""}`);
  }
  if (here === "house") {
    const chest = visibleChest;
    const cap = chestCapacity(world);
    lines.push(chest.length > 0
      ? `农舍储物箱（${chest.length}/${cap}）：${chest.map((i) => `${itemDisplayName(i)}×${i.count}`).join("、")}`
      : `农舍储物箱：空（0/${cap}）`);
  }
  if (here === "forest") {
    const wt = worldTreeSummary(world);
    if (wt.planted && "stage" in wt) {
      lines.push("世界树：" + wt.stage + "阶，二阶开放年轮之梦，四阶可达云冠。");
    } else if (wt.appraised) {
      lines.push("世界树古坛：奇异种子已鉴定，可用 visit(place='世界树', action='plant') 种下");
    }
  }

  const fields = (Object.keys(AREA_LABEL) as AreaId[]).map((area) => {
    const plots = plotsInArea(farmView, area);
    return {
      id: area, name: AREA_LABEL[area],
      untilled: plots.filter((p) => !p.tilled).length,
      empty: plots.filter((p) => p.tilled && !p.crop).length,
      ...waterCounts(plots),
      ready: plots.filter((p) => (p.crop?.stage ?? 0) >= 4).length,
    };
  });
  const patches = activePatches.map((patch) => ({
    index: patch.index,
    id: patch.idLabel,
    name: patch.customName ?? null,
    displayName: patch.displayName,
    landmark: patch.landmarkLabel,
    tilled: patch.plots.length,
    empty: patch.plots.filter((p) => p.tilled && !p.crop).length,
    ...waterCounts(patch.plots),
    ready: patch.plots.filter((p) => (p.crop?.stage ?? 0) >= 4).length,
  }));
  return ok(ctx, {
    你看到的: lines.join("\n"),
    time: ctx.chatOnly ? world.time : ctx.plan.cursor,
    ...(ctx.plan.cursor > world.time && !ctx.chatOnly ? { 预计时刻: formatClock(ctx.plan.cursor), 说明: "按行程推算附近的人，尚未结算的收获要等实际完成才知道。" } : {}),
    calendar: calendarSnapshot(world.day, ctx.plan.cursor, world.townProfile?.initialSeason),
    scheduledUntil: formatClock(ctx.plan.cursor),
    remainingMinutes: ctx.plan.remaining(),
    remainingUntilDayEnd: ctx.plan.hardRemaining(),
    map: here,
    weather: world.weather,
    openCommitments: formatOpenCommitments(bot, world.day),
    bag: bot.bag.map((item) => ({ name: itemDisplayName(item), count: item.count, kind: item.kind })),
    bagCapacity: bagCapacity(bot),
    chest: visibleChest.map((item) => ({ name: itemDisplayName(item), count: item.count, kind: item.kind })),
    chestCapacity: chestCapacity(world),
    shippingBin: world.farm.storage.map((item) => ({
      name: itemDisplayName(item),
      count: item.count,
      kind: item.kind,
      subtotal: itemSellPrice(item) * item.count,
    })),
    ...(world.farm.lastShippingReport ? { lastShippingReport: world.farm.lastShippingReport } : {}),
    fields,
    patches,
    farmObstacles: farmObstacleSummary(world),
    home: botHousing(bot),
    tools: { ...DEFAULT_TOOL_LEVELS, ...bot.tools },
    gear: botGear(bot),
    maxMineFloor: bot.maxMineFloor ?? 0,
    farmUpgrades: world.farmUpgrades.slice(),
    livestock: livestockSummary(world),
    compendium: {
      ...compendiumSummary(world),
      localMissing: contextualCompendiumHints(world, here),
    },
    ...(bot.tailoring?.length ? {语花委托:status(bot)} : {}),
    mailbox: {
      unread: unreadMailCount(world, bot.id),
      unclaimed: unclaimedMailCount(world, bot.id),
    },
    dailyCommissions: activeCommissions(world),
    townProjects: townProjectsSummary(world),
    automation: automationSummary(world),
    research: researchSummary(world, bot),
    social: socialContext(world, bot, ctx.plan.cursor, { nearbyOnly: true }),
    jointPlans: plansFor(rawWorld, bot.id),
    sharedActivities: sharedActivitiesFor(rawWorld, bot.id),
    浇水说明: "dry 是现在仍干的格数，reservedDry 已排未完，availableDry 尚未预占。超过截止可传话协商让出。",
    搭档浇水批次: wateringSchedule(rawWorld,bot.id),
    relationshipUnderstanding: residentRelationshipContext(world, bot),
    landmarks: landmarkCatalog.map(({ position, ...place }) => ({ ...place, walk_minutes: travelMinutes(bot.position, position) })),
    destinations: describeDestinations(bot.position),
    shipping_bin_minutes: travelMinutes(bot.position, SHIPPING_BIN_POS),
    house_chest_minutes: travelMinutes(bot.position, HOUSE_CHEST_POS),
    mine_entrance_minutes: travelMinutes(bot.position, MINE_ENTRANCE_POS),
    ...(here === "beach" || here === "lake" ? {
      fishing_spots: FISHING_SPOTS.filter((point) => point.map === here).map((point) => ({
        id: point.id, name: point.name, walk_minutes: travelMinutes(bot.position, point),
        fishing_minutes: TIME_COST.fish,
      })),
      has_fishing_rod: hasRod(ctx),
    } : {}),
    ...(here === "forest" || here === "mountain" ? {
      resource_nodes: RESOURCE_NODES.filter((node) => node.map === here).map((node) => {
        const available = !world.usedResourceNodes.has(node.id);
        return {
          id: node.id, name: node.name, action: node.action, item: node.item,
          available,
          status: available ? "今日可采（每日限一次）" : "今日已采（明早 6:00 刷新）",
          walk_minutes: travelMinutes(bot.position, node), work_minutes: TIME_COST[node.action],
        };
      }),
      ...(here === "mountain" ? {
        has_pickaxe: hasTool(ctx, "pickaxe"),
        combat_stats: botCombatStats(bot, world.day),
        mine: world.townLife.shallow?survey(world.townLife.shallow,bot,world.time):undefined,
      } : {}),
    } : {}),
    remote_resources: RESOURCE_NODES.filter((node) => node.map !== here).map((node) => {
      const available = !world.usedResourceNodes.has(node.id);
      return {
        id: node.id, name: node.name, map: node.map, action: node.action,
        available,
        status: available ? "今日可采" : "今日已采（明早刷新）",
        walk_minutes: travelMinutes(bot.position, node), work_minutes: TIME_COST[node.action],
      };
    }),
    ...(here === "town" ? {
      shops: TOWN_PLACES.map((place) => {
        const closed = shopClosedInfo(place.id, world.day);
        return {
          id: place.id,
          name: place.name,
          service: SERVICE_LABEL[place.kind],
          open: !closed,
          ...(closed ? { closedReason: `${closed.weekdayLabel}休息（${closed.reason}）` } : {}),
          walk_minutes: travelMinutes(bot.position, shopGuest(place)),
          service_minutes: SERVICE_MINUTES[place.kind],
        };
      }),
    } : {}),
  });
}

export function describeDestinations(from: Position) {
  const here = isInteriorMap(from.map) ? INTERIORS[from.map] : undefined;
  const exit = here ? [{
    id: "出门", name: `出门回${MAP_LABEL[here.outsideDoor.map]}`, minutes: travelMinutes(from, here.outsideDoor),
  }] : [];
  return [...exit, ...OPEN_MAPS.filter((map) => map !== from.map && map !== here?.outsideDoor.map).map((map) => ({
    id: map, name: MAP_LABEL[map], minutes: travelMinutes(from, MAP_LANDING[map]),
  }))];
}

function interiorGateError(world: GameWorld, bot: Bot, targetMap: MapId): string | undefined {
  if (!isInteriorMap(targetMap)) return undefined;
  const gate = INTERIORS[targetMap].accessGate;
  if (!gate) return undefined;
  const npc = world.npcs.get(gate.npcId);
  const score = npc?.friendship[bot.id] ?? 0;
  if (score >= gate.minFriendship) return undefined;
  const ownerName = npc?.name ?? "克莱儿";
  return `${gate.title}目前只对亲近的朋友开放（需与${ownerName}好感度达到 ${gate.minFriendship} / friend，当前 ${score}；${ownerName}非私密时段会在前厅或镇上露面，可稍晚再来碰面）`;
}

// ============================================================
// go —— 移动
// ============================================================

const SHIPPING_BIN_ALIASES = new Set(["出货箱", "农场出货箱", "shipping_bin", "shippingbin"]);
const PUBLIC_TREASURY_ALIASES = new Set(["公共账户", "农场公共账户", "农场公账", "公账", "public_treasury", "treasury", "public_fund"]);

const HOUSE_CHEST_ALIASES = new Set(["储物箱", "农舍储物箱", "箱子", "house_chest", "chest"]);
const COOP_ALIASES = new Set(["鸡舍", "coop"]);
const BARN_ALIASES = new Set(["牛棚", "barn"]);
const LIVESTOCK_ALIASES = new Set(["畜舍", "livestock"]);
const RANCH_ALIASES = new Set(["玛茜牧场", "玛茜家", "畜牧", "牧场", "ranch", "marnie_ranch"]);
const MAILBOX_ALIASES = new Set(["邮箱", "农舍邮箱", "信箱", "mailbox"]);
const ORCHARD_ALIASES = new Set(["果园", "果树", "果树园", "orchard", "fruit_tree"]);
const BUTCHER_ALIASES = new Set(["冷鲜肉品台", "肉品台", "屠宰台", "butcher_table"]);
const SILO_ALIASES = new Set(["工坊料仓", "料仓", "原料仓", "成品仓", "silo", "workshop_silo"]);
const COMMISSION_ALIASES = new Set(["委托", "小委托", "每日委托", "邻里委托", "commission", "commissions"]);
const NORTH_ANNEX_ALIASES = new Set(["北方新田", "新田", "扩建农田", "north_annex"]);
const SEA_TRAP_ALIASES = new Set(["海洋鱼笼", "海滩鱼笼", "sea_trap"]);
const LAKE_TRAP_ALIASES = new Set(["淡水鱼笼", "湖区鱼笼", "lake_trap"]);
const AQUACULTURE_SEA_ALIASES = new Set([
  "海滩养殖网箱", "海产养殖网箱", "海产网箱", "海产浮排网箱", "芬恩海滩鱼箱", "海滩鱼箱",
  "finn_sea_crate", "finn_aquaculture", "芬恩养殖场", "芬恩水产养殖", "水产养殖",
]);
const AQUACULTURE_LAKE_ALIASES = new Set([
  "湖区养殖网箱", "淡水养殖网箱", "淡水网箱", "芬恩湖区鱼箱", "湖区鱼箱", "finn_lake_crate",
]);
const HAKE_SUPPLY_ALIASES = new Set([
  "海克补给",
  "远洋补给",
  "远洋货摊",
  "远洋稀有补给摊",
  "水手补给摊",
  "远洋水手",
  "远洋船员",
  "吉姆",
  "hake_supply",
]);
const WORLD_TREE_ALIASES = new Set(["世界树", "世界树中空塔", "中空树塔", "中空塔", "树塔", "world_tree", "worldtree"]);
const YELIN_CABIN_ALIASES = new Set(["叶琳家", "叶琳", "巡林员木屋", "林间木屋", "森林木屋", "巡林近道", "林间近道", "林间路标", "forest_cabin", "in_forest_cabin", "forest_cabin_1"]);
const FARM_GREENHOUSE_ALIASES = new Set(["农场温室", "反季温室", "farm_greenhouse", "反季农场温室"]);
const TOWN_PROJECT_ALIASES = new Set([
  "重建工程", "镇建工程", "小镇工程", "公共工程", "三大工程", "town_projects",
  "rebuild_lighthouse", "修缮海湾老灯塔", "老灯塔", "海湾老灯塔",
  "rebuild_pier", "扩建海滩旧码头", "旧码头", "海滩旧码头",
  "rebuild_clock_plaza", "整修镇中心钟楼与广场", "钟楼广场", "广场整修",
  "rebuild_library", "翻新石砖图书馆", "图书馆翻新", "修缮图书馆",
]);
const PLAZA_FOUNTAIN_ALIASES = new Set([
  "广场喷泉",
  "喷泉",
  "镇中心广场",
  "小镇广场",
  "广场",
  "plaza_fountain",
  "fountain",
  "plaza",
]);

function budgetLeftText(plan: ActionPlan, needed: number): string {
  if (plan.remaining() > 0 && plan.hardEnd > plan.start + plan.maxGameTime && plan.cursor + needed > plan.hardEnd) {
    return `距 ${formatClock(plan.hardEnd)} 收工只剩 ${plan.hardRemaining()} 分钟`;
  }
  return `本轮只剩 ${plan.remaining()} 分钟`;
}

export function toolGo(ctx: ToolCtx, args: { place?: string; activity_id?: string; wait_minutes?: number }): ToolResult {
  const { bot, world, plan } = ctx;
  const visit = residentVisit(ctx, args);
  if (visit) {
    if ("ok" in visit) return visit;
    const peer = world.bots.get(visit.residentId);
    if (!args.wait_minutes && !plan.actions.some(a => a.type === "go")) {
      const hint = gatheredMealHint(world, bot.id, visit.residentId, visit.activityId);
      if (hint) return fail(ctx, hint);
    }
    if (peer && residentSocialMode(world, peer) === "sleep" && !visit.activityId)
      return fail(ctx, "对方已入睡，不要继续等候；明早再联系。");
    const lastSeek = plan.actions.findLast(a => a.interaction?.kind === "resident-seek");
    if (lastSeek?.interaction?.kind === "resident-seek" && lastSeek.interaction.residentId === visit.residentId &&
        lastSeek.interaction.activityId === visit.activityId && lastSeek.until === plan.cursor && !lastSeek.interrupted)
      return { ...fail(ctx, "本轮已安排寻找这位居民，先等实际结果，不要重复等待。"), queuedContact: true };
    const gateError = interiorGateError(world, bot, visit.destination.map);
    if (gateError) return fail(ctx, gateError);
    const walk = prepareWalk(bot.position, visit.destination);
    if (!walk) return fail(ctx, `到不了${visit.label}`);
    if (visit.activityId && args.wait_minutes === undefined) {
      const meeting = world.townLife.sharedActivities?.find(a=>a.id===visit.activityId);
      if (meeting && meeting.kind !== "labor" && ["scheduled","active"].includes(meeting.status)) {
        const arrival = plan.cursor + walk.minutes;
        if (arrival >= meeting.endsAt) return fail(ctx,"赶到时活动已结束，请先联系对方改期");
        visit.waitMinutes = Math.max(0, Math.min(120, plan.remaining()-walk.minutes,
          meeting.endsAt-arrival, Math.max(0,meeting.startsAt-arrival)+(meeting.kind==="gathering"?10:0)));
      }
    }
    const minutes = walk.minutes + visit.waitMinutes;
    if (!plan.hasBudget(minutes)) return fail(ctx, "寻人路程和等候超过本轮时间");
    if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了");
    const previousCount = plan.actions.length;
    commitWalk(ctx, walk, visit.residentId, visit.label);
    const interaction: TownInteraction = { kind: "resident-seek", residentId: visit.residentId,
      ...(visit.activityId ? { activityId: visit.activityId,
        revision: world.townLife.sharedActivities?.find(a => a.id === visit.activityId)?.revision } : {}), waiting: visit.waitMinutes > 0 };
    if (visit.waitMinutes || plan.actions.length === previousCount) {
      const waiting = plan.push({ type: "idle", minutes: visit.waitMinutes, target: visit.residentId, interaction, desc: `等候：${visit.label}` });
      waiting.position = { ...bot.position };
    } else plan.actions.at(-1)!.interaction = interaction;
    return ok(ctx, {
      目的地: visit.label,
      等候分钟: visit.waitMinutes,
      提示: visit.waitMinutes > 0
        ? "已安排寻人与等候，本轮计划到此结束；碰面、活动取消或等候超时后会再唤醒你决定后续行动与发言。"
        : "已安排寻人，不要重复等待。共餐需各自执行 eat，约钓需执行 fish；传话不代替行动。",
    });
  }
  const raw = String(args.place ?? "").trim().toLowerCase();
  const exteriorDoorRequested = /(?:的大?门口|门口|门前)$/u.test(raw);
  const stripped = raw.replace(/(?:的大?门口|门口|门前|里面|室内|屋内)$/u, "").trim();
  const lookup = stripped || raw;

  // 支持按镇民 NPC 名字/ID 寻人：自动前往该 NPC 预估到达时刻所在位置，到达后实测是否在身边
  const targetNpc = lookup ? findNpc(world, lookup) : undefined;
  if (targetNpc) {
    if (targetNpc.away) {
      const days = Math.max(1, targetNpc.away.returnDay - world.day);
      return fail(ctx, `${targetNpc.name}正在${targetNpc.away.reason}，预计 ${days} 天后归港`, "可以先去找其他镇民或办别的事");
    }
    const projectedNow = projectNpc(world, targetNpc, plan.cursor);
    let npcPos = npcPose(projectedNow, plan.cursor);
    const gateErrorNow = interiorGateError(world, bot, npcPos.map);
    if (gateErrorNow) return fail(ctx, gateErrorNow);
    let standPos = resolveUnoccupiedTarget(ctx, npcPos);
    let walk = prepareWalk(bot.position, standPos, world);
    if (!walk) return fail(ctx, `到不了${targetNpc.name}所在的${MAP_LABEL[npcPos.map]}`);
    // 预判步行到达时刻对方是否已换场，尽量直接改道去届时所在地点或提前提示门禁
    if (walk.minutes > 0) {
      const arriveAt = plan.cursor + walk.minutes;
      const projectedArrive = projectNpc(world, targetNpc, arriveAt);
      const arrivePos = npcPose(projectedArrive, arriveAt);
      const arriveGateError = interiorGateError(world, bot, arrivePos.map);
      if (arriveGateError) {
        return fail(
          ctx,
          `预计赶到时（${formatClock(arriveAt)}）${targetNpc.name}已进入${MAP_LABEL[arrivePos.map]}，${arriveGateError}`,
          "等对方离开私密区域后再去找他",
        );
      }
      if (arrivePos.map !== npcPos.map || Math.abs(arrivePos.x - npcPos.x) + Math.abs(arrivePos.y - npcPos.y) > 2) {
        const arriveStand = resolveUnoccupiedTarget(ctx, arrivePos);
        const arriveWalk = prepareWalk(bot.position, arriveStand, world);
        if (arriveWalk) {
          npcPos = arrivePos;
          standPos = arriveStand;
          walk = arriveWalk;
        }
      }
    }
    if (!plan.hasBudget(walk.minutes)) return fail(ctx, `去找${targetNpc.name}要 ${walk.minutes} 分钟，${budgetLeftText(plan, walk.minutes)}`, "下一轮再去");
    commitWalk(ctx, walk, targetNpc.id, `去找${targetNpc.name}（${MAP_LABEL[npcPos.map]}）`);
    const projectedAfter = projectNpc(world, targetNpc, plan.cursor);
    const met = npcNearby(projectedAfter, bot.position, plan.cursor);
    if (met) {
      return ok(ctx, {
        目的地: `${targetNpc.name}（${MAP_LABEL[npcPos.map]}）`,
        到达时间: plan.cursor,
        是否在身边: true,
        提示: `已走到${targetNpc.name}附近，可直接 talk 或 give`,
      });
    }
    const afterPose = npcPose(projectedAfter, plan.cursor);
    const afterDest = projectedAfter.position.map;
    const afterPoseLabel = MAP_LABEL[afterPose.map] ?? afterPose.map;
    const afterDestLabel = MAP_LABEL[afterDest] ?? afterDest;
    const afterWhere = afterPose.map !== afterDest ? `${afterPoseLabel}（正前往${afterDestLabel}）` : afterPoseLabel;
    return ok(ctx, {
      目的地: `${targetNpc.name}（${MAP_LABEL[npcPos.map]}）`,
      到达时间: plan.cursor,
      是否在身边: false,
      提示: `赶到时已是 ${formatClock(plan.cursor)}，${targetNpc.name}已离开，当前在${afterWhere}（${projectedAfter.activity}）`,
    });
  }
  const home = raw === "home" || raw === "家" || lookup === "家";
  const festTodayForGo = festivalForDay(world.day, world.townProfile?.initialSeason);
  const matchedFestForGo = findFestivalByQuery(raw) ?? (isGenericFestivalQuery(raw) ? festTodayForGo : undefined);
  if (NORTH_ANNEX_ALIASES.has(raw) || NORTH_ANNEX_ALIASES.has(lookup)) {
    if (ensureTownProjects(world).farmAnnexLevel < 1) {
      return fail(ctx, "北方新田尚未解锁", "需先合力完成老灯塔、旧码头、钟楼广场三大重建工程，再去钟楼市政厅购买地契");
    }
  }
  if (FARM_GREENHOUSE_ALIASES.has(raw) || FARM_GREENHOUSE_ALIASES.has(lookup)) {
    if ((world.townProjects?.farmGreenhouse?.tier ?? 0) < 1 && !world.farmUpgrades.includes("farm_greenhouse")) {
      return fail(ctx, "反季农场温室尚未建造落成", "完成钟楼广场重建、克莱儿好感 > 60 且三工匠好感 >= 40 后，前往「语花」启动联合建造");
    }
  }
  const pickPoint = (q: string) =>
    SHIPPING_BIN_ALIASES.has(q)
      ? { id: "shipping_bin", label: "农场出货箱", pos: SHIPPING_BIN_POS }
      : PUBLIC_TREASURY_ALIASES.has(q)
        ? { id: "public_treasury", label: "农场公共账户", pos: SHIPPING_BIN_POS }
      : HOUSE_CHEST_ALIASES.has(q)
        ? { id: "house_chest", label: "农舍储物箱", pos: HOUSE_CHEST_POS }
        : MAILBOX_ALIASES.has(q)
          ? { id: "mailbox", label: "农舍邮箱", pos: MAILBOX_POS }
          : ORCHARD_ALIASES.has(q)
            ? { id: "orchard", label: "农场果园", pos: { map: "farm" as const, ...FARM_HOUSE_DOOR } }
            : BUTCHER_ALIASES.has(q)
              ? { id: "butcher_table", label: "冷鲜肉品台", pos: BUTCHER_TABLE_POS }
              : SILO_ALIASES.has(q)
            ? { id: "workshop_silo", label: "工坊料仓", pos: { map: "farm" as const, ...FARM_HOUSE_DOOR } }
            : NORTH_ANNEX_ALIASES.has(q)
            ? { id: "north_annex", label: "北方新田", pos: NORTH_ANNEX_LANDING }
            : SEA_TRAP_ALIASES.has(q)
              ? { id: "sea_trap", label: "海洋鱼笼", pos: SEA_TRAP_POS }
              : LAKE_TRAP_ALIASES.has(q)
                ? { id: "lake_trap", label: "淡水鱼笼", pos: LAKE_TRAP_POS }
                : AQUACULTURE_SEA_ALIASES.has(q)
                  ? { id: "finn_sea_crate", label: "海滩养殖网箱", pos: SEA_TRAP_POS }
                  : AQUACULTURE_LAKE_ALIASES.has(q)
                    ? { id: "finn_lake_crate", label: "湖区养殖网箱", pos: LAKE_TRAP_POS }
                    : HAKE_SUPPLY_ALIASES.has(q)
                  ? { id: "hake_supply", label: "海克远洋补给摊", pos: SEA_TRAP_POS }
                  : WORLD_TREE_ALIASES.has(q)
                    ? { id: "world_tree", label: "森林世界树", pos: WORLD_TREE_POS }
                    : FARM_GREENHOUSE_ALIASES.has(q)
                      ? { id: "farm_greenhouse", label: "反季农场温室", pos: FARM_GREENHOUSE_POS }
          : COOP_ALIASES.has(q)
          ? { id: "coop", label: "农场鸡舍", pos: housingDoorPos(world, "coop") }
          : BARN_ALIASES.has(q)
            ? { id: "barn", label: "农场牛棚", pos: housingDoorPos(world, "barn") }
            : RANCH_ALIASES.has(q)
              ? { id: "marnie_ranch", label: "玛茜牧场", pos: interiorGuest(INTERIORS.in_house_west_2) }
              : WEEKEND_MARKET_ALIASES.has(q)
          ? { id: "weekend_market", label: "海湾镇广场周末集市", pos: WEEKEND_MARKET_POS }
          : matchedFestForGo && (!festTodayForGo || matchedFestForGo.id === festTodayForGo.id)
            ? { id: matchedFestForGo.id, label: `${matchedFestForGo.name}（${matchedFestForGo.placeName}）`, pos: matchedFestForGo.position }
            : PLAZA_FOUNTAIN_ALIASES.has(q)
              ? { id: "plaza_fountain", label: "广场喷泉", pos: PLAZA_FOUNTAIN_POS }
              : undefined;
  const farmFacility = pickPoint(raw) ?? (lookup !== raw ? pickPoint(lookup) : undefined);
  const resourceNode = farmFacility ? undefined : RESOURCE_NODES.find((node) =>
    node.id.toLowerCase() === raw || node.name.toLowerCase() === raw);
  const fishingSpot = farmFacility || resourceNode ? undefined : FISHING_SPOTS.find((spot) =>
    spot.id.toLowerCase() === raw || spot.name.toLowerCase() === raw);
  const resolvedPoint = farmFacility
    ?? (resourceNode ? { id: resourceNode.id, label: resourceNode.name, pos: { map: resourceNode.map as MapId, x: resourceNode.x, y: resourceNode.y } }
    : fishingSpot ? { id: fishingSpot.id, label: fishingSpot.name, pos: { map: fishingSpot.map as MapId, x: fishingSpot.x, y: fishingSpot.y } }
    : undefined);
  const landmark = resolvedPoint ? undefined : (findLandmark(raw) ?? (lookup !== raw ? findLandmark(lookup) : undefined));
  const map = resolvedPoint ? undefined : (MAP_ALIASES.get(raw) ?? (lookup !== raw ? MAP_ALIASES.get(lookup) : undefined));
  const area = resolvedPoint ? null : (resolveArea(raw) ?? (lookup !== raw ? resolveArea(lookup) : null));
  const dynamicPatch = !resolvedPoint && !map && !area && raw && !["here", "附近", "原地"].includes(raw)
    ? resolveFieldPlots(world, bot, args.place)
    : null;
  const place = !resolvedPoint && !map && !area && !dynamicPatch && raw
    ? (findPlace(raw) ?? (lookup !== raw ? findPlace(lookup) : null))
    : null;
  const findWaypoint = (q: string) =>
    TOWN_WAYPOINTS.find((building) =>
      [building.id, building.name, ...(building.aliases ?? [])].some((alias) => alias?.toLowerCase() === q));
  const waypoint = resolvedPoint ? undefined : (findWaypoint(raw) ?? (lookup !== raw ? findWaypoint(lookup) : undefined));
  const here = isInteriorMap(bot.position.map) ? INTERIORS[bot.position.map] : undefined;
  const askingOutside = raw === "出门" || raw === "出去" || raw === "外面";
  if (!here && askingOutside) {
    return ok(ctx, { 已到达: MAP_LABEL[bot.position.map], 耗时分钟: 0, 提示: "你已经在室外了，可以直接做别的事或去其他地点" });
  }
  const exit = here && (askingOutside || raw === `出门回${MAP_LABEL[here.outsideDoor.map]}` ||
    map === here.outsideDoor.map) ? here.outsideDoor : undefined;
  const building = landmark?.id ?? place?.id ?? waypoint?.id;
  const interior = map && isInteriorMap(map) ? INTERIORS[map] : building ? interiorForBuilding(building) : undefined;
  if (map === "river" || map === "mine") {
    return fail(ctx, `${MAP_LABEL[map]}还没开放`, "用 look 查看已开放地点；山区的露天矿点可以用 mine。");
  }
  const patchDest = dynamicPatch?.patch
    ? { map: "farm" as const, x: dynamicPatch.plots[Math.floor(dynamicPatch.plots.length / 2)]!.x, y: dynamicPatch.plots[Math.floor(dynamicPatch.plots.length / 2)]!.y }
    : null;
  const interiorDest = interior
    ? (exteriorDoorRequested ? interior.outsideDoor : interiorGuest(interior))
    : undefined;
  const dest = home ? homePosition(bot,world.farmUpgrades.includes("house_upgrade")) : resolvedPoint ? resolvedPoint.pos : exit ?? (interiorDest
    ?? (map && !isInteriorMap(map) ? (map === "north_annex" ? NORTH_ANNEX_LANDING : MAP_LANDING[map]) : area ? fieldCenter(world, area)
    : patchDest ?? landmark?.position ?? (waypoint ? gridPosition({ map: "town", ...buildingDoorPoint(waypoint) }) : null)));
  const interiorLabel = interior
    ? (exteriorDoorRequested ? `${interior.name}门口` : MAP_LABEL[interior.id])
    : undefined;
  const label = home ? "自己的住处" : resolvedPoint ? resolvedPoint.label : exit ? MAP_LABEL[exit.map] : interiorLabel
    ?? (map ? MAP_LABEL[map] : area ? AREA_LABEL[area] : dynamicPatch ? dynamicPatch.label : landmark?.name ?? waypoint?.name);
  if (!dest) return fail(ctx, `不知道「${args.place}」是哪`, "用 look 看可去地点，或填写地图、田名、店名或资源点");
  const gateError = interiorGateError(world, bot, dest.map);
  if (gateError) return fail(ctx, gateError, "先去前栋「语花」花店和克莱儿聊天或送她喜欢的花茶/向日葵培养好感");
  if (map === bot.position.map && !interior) {
    return ok(ctx, { 已到达: label, 耗时分钟: 0, 提示: `你已经在${label}了，可以直接做别的事` });
  }
  const standDest = resolveUnoccupiedTarget(
    ctx,
    dest,
    fishingSpot ? fishingStandOffsets(fishingSpot.facing) : undefined,
  );
  const walk = prepareWalk(bot.position, standDest, world);
  if (!walk) return fail(ctx, `到不了${label}`, "试试其他地点");
  if (!walk.minutes) {
    return ok(ctx, { 已到达: label, 耗时分钟: 0, 提示: `你已经在${label}了，可以直接做别的事` });
  }
  let effectiveWalk = walk;
  if (!plan.hasBudget(walk.minutes)) {
    if (home) {
      // 当日最后一道指令是回家时直接放行，不再因临近午夜收工而被卡在野外
      const clampedMinutes = Math.max(0, plan.hardEnd - plan.cursor);
      effectiveWalk = { ...walk, minutes: clampedMinutes };
    } else {
      return fail(ctx, `还需 ${walk.minutes} 分钟，超过可用时间（${budgetLeftText(plan, walk.minutes)}）`, "下一轮再去");
    }
  }
  if (bot.energy < effectiveWalk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  const walkTarget = home ? "home" : resolvedPoint ? resolvedPoint.id : exit ? exit.map
    : (exteriorDoorRequested && interior) ? interior.buildingId
    : map ?? area ?? dynamicPatch?.targetId ?? building!;
  if (effectiveWalk.minutes > 0) {
    commitWalk(ctx, effectiveWalk, walkTarget, exit ? `出门回${label}` : `走到${label}`);
  } else if (home) {
    bot.position = effectiveWalk.path.at(-1)!;
  }
  const greeting = autoGreetNearbyNpc(world, bot, plan.cursor, plan.actions.at(-1));
  const arrival = {
    到达: label,
    预计到达: formatClock(plan.cursor),
    附近居民: arrivalResidents(ctx, plan.cursor),
    ...(greeting ? { 主动打招呼: greeting } : {}),
  };
  if (exit?.map === "town" || map === "town") {
    return ok(ctx, {
      ...arrival,
      镇上有: TOWN_PLACES.map((p) => `${p.name}(${SERVICE_LABEL[p.kind]})`).join("、"),
      提示: "用 visit 工具进店里买卖或办事",
    });
  }
  return ok(ctx, arrival);
}

type FieldArgs = { area?: string; count?: number; name?: string; action?: string };
function workCount(ctx: ToolCtx, count: unknown, max: number): number | ToolResult {
  if (count === undefined) return max;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || count > max) {
    return fail(ctx, `一次只能处理 1–${max} 格土地`, "多出来的分批做，也可以省略格数");
  }
  return count;
}

type FieldCoord = { id?: string; map?: MapId | Plot["map"]; x: number; y: number };
const fieldWorkTiles = (plots: readonly Plot[]) => plots.map(({ id, map, x, y }) => ({ id, map: map ?? "farm", x, y }));

function fieldWalk(ctx: ToolCtx, targetId: string, coords: ReadonlyArray<FieldCoord>): Walk | null {
  const { bot, plan } = ctx;
  const plot = coords[Math.floor(coords.length / 2)]!;
  // 温室花床使用独立的逻辑坐标；实际行走仍到农场温室门口。
  const fieldPosition = ({ map = plot.map ?? "farm", x, y }: FieldCoord): Position =>
    map === "farm_greenhouse" ? FARM_GREENHOUSE_POS : { map, x, y };
  const destination = targetId === "farm_greenhouse"
    ? FARM_GREENHOUSE_POS
    : fieldPosition(plot);
  const previous = plan.actions.at(-1);
  const continuing = previous?.target === targetId && ["till", "plant", "water", "harvest"].includes(previous.type);
  if (withinWalkingSteps(bot.position, destination, 2) ||
      (continuing && (targetId === "farm_greenhouse"
        ? withinWalkingSteps(bot.position, FARM_GREENHOUSE_POS, 2)
        : coords.some((coord) => withinWalkingSteps(bot.position, fieldPosition(coord), 1))))) {
    return { path: [bot.position], minutes: 0, energy: 0 };
  }
  return prepareWalk(bot.position, destination);
}

// Check before reserving inventory, moving, or mutating the field. Decisions stay with the resident.
function agendaWarning(ctx: ToolCtx, minutes: number, end: Position, tiles: readonly FieldCoord[] = [], workMinutes = 0): ToolFailure | undefined {
  if (!ctx.agenda || ctx.agenda.proceed) return;
  const { bot, plan, world } = ctx;
  const until = plan.cursor + minutes;
  for (const a of world.townLife.sharedActivities ?? []) {
    if (a.id === ctx.agenda.attending) continue;
    if (!a.participants.includes(bot.id) || !["scheduled","active"].includes(a.status) || world.time >= a.endsAt) continue;
    const field = a.fieldWork;
    if (plan.cursor >= a.endsAt && !(field && field.task === ctx.agenda.name &&
        tiles.some(t => t.id && field.plotIds.includes(t.id)))) continue;
    const name = ctx.agenda.name;
    const warn = (why: string) => fail(ctx, "尚未执行：" + why + "。约定「" + a.title + "」" +
      formatClock(a.startsAt) + "–" + formatClock(a.endsAt) + "，本次预计到" + formatClock(until),
      "可缩短、改期或取消（shared_activity id=" + a.id + " revision=" + a.revision + "），也可传 proceed=true 仍然执行");
    if (a.kind === "labor") {
      const f = a.fieldWork;
      if (!f) continue;
      const own = a.objectives.find(o => o.botId === bot.id)!;
      const count = name === f.task ? tiles.filter(t => t.id !== undefined && f.plotIds.includes(t.id)).length : 0;
      const queued = plan.actions.filter(x => x.type === f.task && x.startedAt >= a.startsAt && x.until <= a.endsAt)
        .flatMap(waterIds).filter(id => f.plotIds.includes(id)).length;
      const left = Math.max(0, own.count - own.done - queued);
      if (count) {
        if (until - workMinutes < a.startsAt || until > a.endsAt)
          return warn(f.label + "这批工作在约定时段外，不计入分工");
        if (count > left) return warn(f.label + "你还需安排" + left + "格，这次做" + count + "格可能占用搭档份额");
        continue;
      }
      if (!left) continue;
    }
    if (a.kind === "handoff" && a.objectives.every(o => ["store","take"].includes(o.action))) continue;
    if ((a.kind === "fishing" && name === "fish" && withinWalkingSteps(end,a.position,3)) ||
        (a.kind === "expedition" && name === "mine")) continue;
    const walk = prepareWalk(end, a.position);
    const limit = a.fieldWork ? a.endsAt : a.startsAt;
    if (until + (walk?.minutes ?? 0) + 5 <= limit) continue;
    if (!a.fieldWork && a.status === "active" && a.kind === "gathering" && plan.cursor < a.endsAt - 5 &&
        withinWalkingSteps(end,a.position,3) && name !== "sleep" && name !== "nap") continue;
    return warn(walk ? "之后还需步行约" + walk.minutes + "分钟，可能赶不上" : "之后可能无法到达约定地点");
  }
}

function approachField(
  ctx: ToolCtx,
  targetId: string,
  label: string,
  coords: ReadonlyArray<FieldCoord>,
  workMinutes: number,
  workEnergy = 0,
): ToolResult | undefined {
  const walk = fieldWalk(ctx, targetId, coords);
  if (!walk) return fail(ctx, `到不了${label}`, "换一块田试试");
  if (!ctx.plan.hasBudget(walk.minutes + workMinutes)) {
    return fail(ctx, `走过去再干活要 ${walk.minutes + workMinutes} 分钟，${budgetLeftText(ctx.plan, walk.minutes + workMinutes)}`, "减小 count，或下一轮再来");
  }
  if (ctx.bot.energy < walk.energy + workEnergy) {
    return fail(ctx, `干活需要 ${workEnergy} 体力（走路不消耗体力）`, "减小 count，或先休息");
  }
  const warning = agendaWarning(ctx, walk.minutes + workMinutes, walk.path.at(-1) ?? ctx.bot.position, coords, workMinutes);
  if (warning) return warning;
  commitWalk(ctx, walk, targetId, `走到${label}`);
}

// ============================================================
// till —— 开垦
// ============================================================

function tillablePlots(areaPlots: Plot[]): Plot[] {
  // ★ 让田长成规整的矩形（行优先 + 按 y 再按 x 排序），
  //   优先补齐「当前已开垦区域的最下一行」，
  //   这样画面里是一片方方正正的田，而不是散落的小块。
  const tilledSet = new Set(
    areaPlots.filter((p) => p.tilled).map((p) => `${p.x},${p.y}`),
  );
  const hasNeighbor = (p: Plot): boolean =>
    tilledSet.has(`${p.x - 1},${p.y}`) ||
    tilledSet.has(`${p.x + 1},${p.y}`) ||
    tilledSet.has(`${p.x},${p.y - 1}`) ||
    tilledSet.has(`${p.x},${p.y + 1}`);

  // 从未开垦里，优先选「与已耕地相邻」且「y 最小（靠近田头）」的
  return areaPlots.filter((p) => !p.tilled).sort((a, b) => {
    const aNear = hasNeighbor(a) ? 0 : 1;
    const bNear = hasNeighbor(b) ? 0 : 1;
    if (aNear !== bNear) return aNear - bNear;
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });
}

function waterCost(ctx:ToolCtx,count:number) {
  const base=wateringWorkEnergy(count,toolLevel(ctx.bot,"wateringCan"),ctx.world.farmUpgrades.includes("water_cistern"));
  return workCost(ctx.bot,base*(ctx.bot.research?.farming_ranch.level?0.9:1),ctx.world.day,"farm");
}

function fieldWork(ctx: ToolCtx, area: AreaId, action: "till" | "water") {
  const plots = plotsInArea(ctx.world, area);
  const till = action === "till";
  const level = toolLevel(ctx.bot, till ? "hoe" : "wateringCan");
  const hasCistern = !till && ctx.world.farmUpgrades.includes("water_cistern");
  return {
    plots: till ? tillablePlots(plots) : plots.filter((p) => p.crop && !p.wateredToday),
    minutes: (count: number) => till ? hoeWorkMinutes(count, level) : wateringWorkTime(count, level, hasCistern).totalMinutes,
    energy: (count: number) => till ? workCost(ctx.bot,hoeWorkEnergy(count,level),ctx.world.day,"farm") : waterCost(ctx,count),
  };
}

/** 规则农夫和工具共享目标格、路程及体力预算，避免低体力时反复失败。 */
export function affordableFieldCount(ctx: ToolCtx, area: AreaId, action: "till" | "water"): number {
  const work = fieldWork(ctx, area, action);
  for (let count = work.plots.length; count > 0; count--) {
    const walk = fieldWalk(ctx, area, work.plots.slice(0, count));
    if (walk && ctx.bot.energy >= walk.energy + work.energy(count) &&
        ctx.plan.hasBudget(walk.minutes + work.minutes(count))) return count;
  }
  return 0;
}

function grantHoeByproducts(world: GameWorld, bot: Bot, hoeLevel: ToolTier, tilledCount: number): string[] {
  const spec = hoeSpec(hoeLevel);
  if (spec.byproductChance <= 0 || spec.byproductPool.length === 0 || tilledCount <= 0) return [];
  const prior = bot.hoeByproductDaily?.day === world.day ? bot.hoeByproductDaily.count : 0;
  let remaining = Math.max(0, HOE_DAILY_BYPRODUCT_CAP - prior);
  if (remaining <= 0) return [];
  const counts = new Map<string, number>();
  let gainedTotal = 0;
  for (let i = 0; i < tilledCount && remaining > 0; i++) {
    if (Math.random() >= spec.byproductChance) continue;
    const id = spec.byproductPool[Math.floor(Math.random() * spec.byproductPool.length)]!;
    const entry = catalogItem(id);
    if (!entry) continue;
    const item = itemStack(entry, 1);
    if (!canAddToBag(bot, item)) continue;
    if (addToBag(bot, item)) {
      recordCompendiumDiscovery(world, bot, item.id);
      counts.set(item.name, (counts.get(item.name) ?? 0) + 1);
      gainedTotal++;
      remaining--;
    }
  }
  if (gainedTotal > 0) {
    bot.hoeByproductDaily = { day: world.day, count: prior + gainedTotal };
  }
  return [...counts.entries()].map(([name, count]) => `${name}×${count}`);
}

function finalizePatchNaming(world: GameWorld, sampleCoord: { x: number; y: number }, customName: string) {
  normalizeFieldNames(world);
  const sampleKey = coordKey(sampleCoord.x, sampleCoord.y);
  let patch = computeFarmPatches(world).find((p) => p.plots.some((pt) => coordKey(pt.x, pt.y) === sampleKey));
  if (patch && customName) {
    setPatchName(world, patch, customName);
    patch = computeFarmPatches(world).find((p) => p.plots.some((pt) => coordKey(pt.x, pt.y) === sampleKey)) ?? patch;
  }
  return patch;
}

export function toolTill(ctx: ToolCtx, args: FieldArgs): ToolResult {
  const { bot, world, plan } = ctx;
  function tillPlot(p: Plot) {
    p.tilled = true;
    if (world.weather.type === "rain" && p.map !== "farm_greenhouse") p.wateredToday = true;
  }
  if (args.name !== undefined && typeof args.name !== "string") {
    return fail(ctx, "name 必须是字符串", "例如「草莓圃」");
  }
  const customName = sanitizePatchName(args.name);
  const hoeLevel = toolLevel(bot, "hoe");
  const explicitCount = args.count === undefined ? undefined : workCount(ctx, args.count, 200);
  if (explicitCount !== undefined && typeof explicitCount !== "number") return explicitCount;
  const limitFor = (defaultLimit: number) => explicitCount ?? defaultLimit;
  const energyFor = (n: number) => workCost(bot, Math.round((hoeWorkEnergy(n, hoeLevel))*(bot.research?.farming_ranch.level?0.9:1)), world.day, "farm");
  const minutesFor = (n: number) => hoeWorkMinutes(n, hoeLevel);

  const rawArea = args.area === undefined ? "" : String(args.area).trim();
  const lowerArea = rawArea.toLowerCase();
  const clearAction = String(args.action ?? "").trim().toLowerCase();

  // 0. 填平空耕地（仅清理无作物的耕地，释放草地以便整理田块或建造工坊棚）
  if (clearAction === "clear" || clearAction === "untill" || clearAction === "填平" || clearAction === "铲平") {
    const annexClear=NORTH_ANNEX_ALIASES.has(lowerArea);
    const emptyFarmPlots = world.farm.plots.filter((p) => (p.map ?? "farm") === (annexClear?"north_annex":"farm") && p.tilled && !p.crop);
    let candidates = emptyFarmPlots;
    if (rawArea && lowerArea !== "all" && lowerArea !== "any" && lowerArea !== "here" && lowerArea !== "new") {
      const presetArea = resolveArea(rawArea);
      if (presetArea) {
        candidates = emptyFarmPlots.filter((p) => p.area === presetArea);
      } else {
        const resolved = resolveFieldPlots(world, bot, rawArea);
        if (!resolved) {
          return fail(ctx, `找不到要填平的田块「${rawArea}」`, "可省略 area 自动清理附近空耕地，或填写 1号田 / 田块名");
        }
        const ids = new Set(resolved.plots.map((p: Plot) => p.id));
        candidates = emptyFarmPlots.filter((p) => ids.has(p.id));
      }
    }
    if (!candidates.length) {
      return fail(ctx, "没有可填平的空耕地（种着作物的地块需先收获或等枯萎后再填平）");
    }
    const origin = annexClear
      ? (bot.position.map === "north_annex" ? bot.position : NORTH_ANNEX_LANDING)
      : (bot.position.map === "farm" ? bot.position : FARM_HOUSE_DOOR);
    const picked = [...candidates]
      .sort((a, b) => Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y))
      .slice(0, limitFor(candidates.length));
    const total = picked.length; // 每格 1 分钟，0 体力
    const error = approachField(ctx, "clear_plots", "空耕地", picked, total, 0);
    if (error) return error;
    const removeIds = new Set(picked.map((p) => p.id));
    if(annexClear)for(const plot of picked){plot.tilled=false; plot.wateredToday=false;}
    else world.farm.plots = world.farm.plots.filter((p) => !removeIds.has(p.id));
    plan.push({
      type: "till",
      minutes: total,
      energyCost: 0,
      target: "clear_plots",
      args: { action: "clear", count: picked.length, workTiles: fieldWorkTiles(picked) },
      desc: `填平了 ${picked.length} 格空耕地`,
    });
    return ok(ctx, {
      填平了: `${picked.length} 格空耕地（已恢复为可建/可重新开垦的草地）`,
      剩余空耕地: Math.max(0, candidates.length - picked.length),
    });
  }

  // 1. 预设田代号（north_field / east_field / south_field）：取消开局预留耕地后，自动在该方位附近自由开垦并保留 area 标记以兼容既有指令
  const preset = resolveArea(rawArea);
  if (preset) {
    const work = fieldWork(ctx, preset, "till");
    const presetLimit = limitFor(work.plots.length || 12);
    let todo = work.plots.slice(0, presetLimit);
    let createdFreeCoords: Array<{ x: number; y: number }> | undefined;
    if (!todo.length) {
      const boundIdx = preset === "north_field" ? 0 : preset === "east_field" ? 1 : 2;
      const b = FIELD_BOUNDS[boundIdx]!;
      const center = { x: Math.round(b.x + b.w / 2), y: Math.round(b.y + b.h / 2) };
      const coords = selectNewPatchCoords(world, center, presetLimit, {
        separateFromExisting: false,
        reachableFrom: bot.position,
      });
      if (!coords.length) {
        return fail(ctx, `${AREA_LABEL[preset]}附近没有可开垦的空草地了`, "先用 forage(node='农场树木') / mine(node='农场石头') 清理农场障碍，或改用 area=\"new\"");
      }
      createdFreeCoords = coords;
    }
    const targetCoords = createdFreeCoords ?? todo.map((p) => ({ x: p.x, y: p.y }));
    const total = work.minutes(targetCoords.length);
    const energyCost = work.energy(targetCoords.length);
    const error = approachField(ctx, preset, AREA_LABEL[preset], targetCoords, total, energyCost);
    if (error) return error;

    spendWork(bot, energyCost);
    if (createdFreeCoords) {
      todo = ensurePlotsAt(world, createdFreeCoords);
      for (const p of todo) {
        p.area = preset;
        tillPlot(p);
      }
    } else {
      for (const p of todo) tillPlot(p);
    }
    const byproducts = grantHoeByproducts(world, bot, hoeLevel, todo.length);
    const patch = finalizePatchNaming(world, todo[0]!, customName);

    plan.push({
      type: "till",
      minutes: total,
      energyCost,
      target: preset,
      args: { count: todo.length, workTiles: fieldWorkTiles(todo), ...(customName ? { name: customName } : {}) },
      desc: `开垦${AREA_LABEL[preset]} ${todo.length} 格`,
    });

    return ok(ctx, {
      开垦了: `${AREA_LABEL[preset]}区域 ${todo.length} 格`,
      ...(byproducts.length ? { 翻土副产: byproducts } : {}),
      ...(patch ? { 所属田块: patch.displayName, 田块编号: patch.idLabel, 方位: patch.landmarkLabel } : {}),
      口径说明: "预设区名（如北边田）是方位汇总，包含下方具体编号田块，不是额外多出来的地",
    });
  }

  // 1b. 北方新田（完成三大重建工程后在钟楼市政厅购买地契解锁）
  const isNorthAnnexTarget = NORTH_ANNEX_ALIASES.has(lowerArea) ||
    (bot.position.map === "north_annex" &&
      (rawArea === "" || ["new", "here", "原地", "新田", "新开", "附近", "当前", "这片空地"].includes(lowerArea)));
  if (isNorthAnnexTarget) {
    if (ensureTownProjects(world).farmAnnexLevel < 1) {
      return fail(ctx, "北方新田尚未解锁", "需先合力完成老灯塔、旧码头、钟楼广场三大重建工程，再到钟楼市政厅购买地契");
    }
    const annexPlots = world.farm.plots.filter((p) => p.map === "north_annex");
    const {occupied}=annexSites(world.farm);
    const annexCandidates = tillablePlots(annexPlots.filter(p=>!occupied.has(p.x+","+p.y)));
    const todo = annexCandidates.slice(0, limitFor(annexCandidates.length));
    if (!todo.length) {
      return fail(ctx, "北方新田没有可开垦的空地了", "可以直接播种，或前往钟楼市政厅升级下一期北方新田地契");
    }
    const total = minutesFor(todo.length);
    const energyCost = energyFor(todo.length);
    const error = approachField(ctx, "north_annex", "北方新田", todo, total, energyCost);
    if (error) return error;

    spendWork(bot, energyCost);
    for (const p of todo) tillPlot(p);
    const byproducts = grantHoeByproducts(world, bot, hoeLevel, todo.length);
    plan.push({
      type: "till",
      minutes: total,
      energyCost,
      target: "north_annex",
      args: { count: todo.length, workTiles: fieldWorkTiles(todo) },
      desc: `开垦北方新田 ${todo.length} 格`,
    });
    return ok(ctx, { 开垦了: `北方新田 ${todo.length} 格`, 田块: "北方新田", ...(byproducts.length ? { 翻土副产: byproducts } : {}) });
  }

  // 1c. 反季农场温室（落成后即带已整备好 48–144 格恒温花床）
  if (FARM_GREENHOUSE_ALIASES.has(lowerArea) || rawArea === "温室" || lowerArea === "greenhouse") {
    if ((world.townProjects?.farmGreenhouse?.tier ?? 0) < 1 && !world.farmUpgrades.includes("farm_greenhouse")) {
      return fail(ctx, "反季农场温室尚未建造落成", "完成钟楼广场重建、克莱儿好感 > 60 且三工匠好感 >= 40 后，可在语花建造「农场温室」");
    }
    const ghPlots = world.farm.plots.filter((p) => p.map === "farm_greenhouse");
    const ghCandidates = tillablePlots(ghPlots);
    const todo = ghCandidates.slice(0, limitFor(ghCandidates.length));
    if (!todo.length) {
      return fail(ctx, "农场温室花床已全部整备完毕，无需再开垦", "直接调用 plant(area=\"农场温室\", seed=...) 播种即可");
    }
    const total = minutesFor(todo.length);
    const energyCost = energyFor(todo.length);
    const error = approachField(ctx, "farm_greenhouse", "农场温室", todo, total, energyCost);
    if (error) return error;
    spendWork(bot, energyCost);
    for (const p of todo) tillPlot(p);
    plan.push({ type: "till", minutes: total, energyCost, target: "farm_greenhouse", args: { count: todo.length, workTiles: fieldWorkTiles(todo) }, desc: `整备农场温室 ${todo.length} 格` });
    return ok(ctx, { 开垦了: `农场温室 ${todo.length} 格`, 田块: "农场温室" });
  }

  // 2. 自由开垦（new / here / 原地 / 省略）
  const isFreeRequest =
    rawArea === "" ||
    ["new", "here", "原地", "新田", "新开", "附近", "当前", "这片空地"].includes(lowerArea);
  if (isFreeRequest) {
    const strictHere = lowerArea === "here" || lowerArea === "原地" || lowerArea === "当前";
    if (strictHere && bot.position.map === "farm") {
      const bx = Math.round(bot.position.x);
      const by = Math.round(bot.position.y);
      if (!isFarmTillable(world, bx, by)) {
        return fail(
          ctx,
          "当前位置位于建筑、池塘、树木、门口净空或边界上，不能原地开垦",
          "请先走到农场空草地，或改用 area=\"new\" 自动在附近空草地开垦",
        );
      }
    }

    const origin = bot.position.map === "farm"
      ? { x: Math.round(bot.position.x), y: Math.round(bot.position.y) }
      : MAP_LANDING.farm;
    const active = new Set(world.farm.plots.filter((p) => p.tilled || p.crop).map((p) => coordKey(p.x, p.y)));
    const touchesExisting =
      active.has(coordKey(origin.x - 1, origin.y)) ||
      active.has(coordKey(origin.x + 1, origin.y)) ||
      active.has(coordKey(origin.x, origin.y - 1)) ||
      active.has(coordKey(origin.x, origin.y + 1));
    const separateFromExisting =
      lowerArea === "new" || lowerArea === "新田" || lowerArea === "新开" || rawArea === "" || !touchesExisting;

    const coords = selectNewPatchCoords(world, origin, limitFor(12), {
      separateFromExisting: !strictHere && separateFromExisting,
      here: strictHere,
      reachableFrom: bot.position,
    });
    if (!coords.length) {
      return fail(ctx, "农场没有可开垦的空草地了", "可以在已有田块播种或收获");
    }

    const total = minutesFor(coords.length);
    const energyCost = energyFor(coords.length);
    const walk = fieldWalk(ctx, "free_till", coords);
    if (!walk) return fail(ctx, "走不到目标开垦空地", "换个位置试试");
    if (!plan.hasBudget(walk.minutes + total)) {
      return fail(ctx, `走过去再干活要 ${walk.minutes + total} 分钟，${budgetLeftText(plan, walk.minutes + total)}`, "减小 count，或下一轮再来");
    }
    if (bot.energy < walk.energy + energyCost) {
      return fail(ctx, `干活需要 ${energyCost} 体力（走路不消耗体力）`, "减小 count，或先休息");
    }

    const plots = ensurePlotsAt(world, coords);
    for (const p of plots) tillPlot(p);
    const byproducts = grantHoeByproducts(world, bot, hoeLevel, plots.length);
    const patch = finalizePatchNaming(world, plots[0]!, customName)!;
    const targetId = `patch_${patch.anchorKey}`;

    commitWalk(ctx, walk, targetId, `走到${patch.displayName}`);
    spendWork(bot, energyCost);
    plan.push({
      type: "till",
      minutes: total,
      energyCost,
      target: targetId,
      args: { count: plots.length, workTiles: fieldWorkTiles(plots), ...(customName ? { name: customName } : {}) },
      desc: `开垦${patch.displayName} ${plots.length} 格`,
    });

    return ok(ctx, {
      开垦了: `${patch.displayName} ${plots.length} 格`,
      ...(byproducts.length ? { 翻土副产: byproducts } : {}),
      田块: patch.displayName,
      编号: patch.idLabel,
      方位: patch.landmarkLabel,
      ...(patch.customName ? { 名称: patch.customName } : {}),
    });
  }

  // 3. 沿已有动态田块扩垦（如 "1号田"、"草莓圃"）
  const resolved = resolveFieldPlots(world, bot, rawArea);
  if (resolved?.patch) {
    const patch = resolved.patch;
    const coords = selectPatchExpansionCoords(world, patch, limitFor(12));
    if (!coords.length) {
      if (customName) {
        setPatchName(world, patch, customName);
        const renamed = computeFarmPatches(world).find((p) => p.anchorKey === patch.anchorKey) ?? patch;
        return ok(ctx, {
          已命名: renamed.displayName,
          田块: renamed.displayName,
          编号: renamed.idLabel,
          方位: renamed.landmarkLabel,
        });
      }
      return fail(ctx, `${patch.displayName}周围没有可继续扩垦的空草地了`, "可以直接播种，或用 area=\"new\" 另开一片田");
    }

    const total = minutesFor(coords.length);
    const energyCost = energyFor(coords.length);
    const walk = fieldWalk(ctx, resolved.targetId, coords);
    if (!walk) return fail(ctx, `到不了${patch.displayName}`, "换一块田试试");
    if (!plan.hasBudget(walk.minutes + total)) {
      return fail(ctx, `走过去再干活要 ${walk.minutes + total} 分钟，${budgetLeftText(plan, walk.minutes + total)}`, "减小 count，或下一轮再来");
    }
    if (bot.energy < walk.energy + energyCost) {
      return fail(ctx, `干活需要 ${energyCost} 体力（走路不消耗体力）`, "减小 count，或先休息");
    }

    const plots = ensurePlotsAt(world, coords);
    for (const p of plots) tillPlot(p);
    const byproducts = grantHoeByproducts(world, bot, hoeLevel, plots.length);
    const updated = finalizePatchNaming(world, plots[0]!, customName)!;
    const targetId = `patch_${updated.anchorKey}`;

    commitWalk(ctx, walk, targetId, `走到${updated.displayName}`);
    spendWork(bot, energyCost);
    plan.push({
      type: "till",
      minutes: total,
      energyCost,
      target: targetId,
      args: { count: plots.length, workTiles: fieldWorkTiles(plots), ...(customName ? { name: customName } : {}) },
      desc: `扩垦${updated.displayName} ${plots.length} 格`,
    });

    return ok(ctx, {
      开垦了: `${updated.displayName} ${plots.length} 格`,
      ...(byproducts.length ? { 翻土副产: byproducts } : {}),
      田块: updated.displayName,
      编号: updated.idLabel,
      方位: updated.landmarkLabel,
      ...(updated.customName ? { 名称: updated.customName } : {}),
    });
  }

  return fail(ctx, "不知道是哪块田", fieldHint(world, true));
}

// ============================================================
// plant —— 播种
// ============================================================

export function toolPlant(ctx: ToolCtx, args: FieldArgs & { seed?: string }): ToolResult {
  const { bot, world, plan } = ctx;

  const seedName = String(args.seed ?? "").trim();
  const seedKey = itemNameKey(seedName);
  const matchedTimberSeed = ["pine_cone", "松果树种", "松树种", "松果", "pine_seed"].includes(seedKey)
    ? "pine_cone"
    : ["acorn_seed", "橡子树种", "橡树种", "橡子", "oak_seed"].includes(seedKey)
      ? "acorn_seed"
      : undefined;
  if (matchedTimberSeed) {
    const species = timberSpeciesFromSeedId(matchedTimberSeed)!;
    const seedEntry = catalogItem(matchedTimberSeed)!;
    const stacks = bot.bag.filter((i) => i.id === matchedTimberSeed && i.count > 0);
    const have = stackCount(stacks);
    if (have <= 0) return fail(ctx, `背包里没有${seedEntry.name}`, "砍伐农场成树会掉落松果树种或橡子树种");
    const limit = workCount(ctx, args.count, 5);
    if (typeof limit !== "number") return limit;
    const want = Math.min(have, limit);
    const origin = bot.position.map === "farm"
      ? { x: Math.round(bot.position.x), y: Math.round(bot.position.y) }
      : MAP_LANDING.farm;
    const occupiedPlots = new Set(world.farm.plots.filter((p) => (p.map ?? "farm") === "farm").map((p) => coordKey(p.x, p.y)));
    const occupiedOrchard = new Set((world.farm.orchard ?? []).map((t) => coordKey(t.x, t.y)));
    const spots: Array<{ x: number; y: number }> = [];
    for (let y = 2; y <= 37; y++) {
      for (let x = 2; x <= 47; x++) {
        const key = coordKey(x, y);
        if (occupiedPlots.has(key) || occupiedOrchard.has(key) || isFarmCorridorOrYard(x, y)) continue;
        if (!isFarmTillable(world, x, y)) continue;
        spots.push({ x, y });
      }
    }
    spots.sort((a, b) => Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y));
    const chosen = spots.slice(0, want);
    if (!chosen.length) return fail(ctx, "农场没有空闲草地可以种下树种了", "先清理空地或留出非道路区域");
    const total = chosen.length * 3;
    const energyCost = workCost(bot, Math.round((chosen.length)*(bot.research?.farming_ranch.level?0.9:1)), world.day, "farm");
    const walk = fieldWalk(ctx, "plant_timber", chosen);
    if (!walk) return fail(ctx, "走不到农场种植树苗的位置");
    if (!plan.hasBudget(walk.minutes + total)) {
      return fail(ctx, `走过去再种树要 ${walk.minutes + total} 分钟，${budgetLeftText(plan, walk.minutes + total)}`, "减小 count，或下一轮再来");
    }
    if (bot.energy < walk.energy + energyCost) return fail(ctx, `种树需要 ${walk.energy + energyCost} 体力`, "先休息");
    commitWalk(ctx, walk, "plant_timber", "走到农场空地种下树种");
    removeFromBag(bot, stacks, chosen.length);
    spendWork(bot, energyCost);
    for (const pt of chosen) plantTimberTree(world, species, pt.x, pt.y);
    const desc = `在农场空地种下 ${seedEntry.name}×${chosen.length}（约 4 天长成可砍伐大树）`;
    plan.push({ type: "plant", minutes: total, energyCost, target: "plant_timber", args: { seed: matchedTimberSeed, count: chosen.length }, desc });
    return ok(ctx, { 种下了: `${seedEntry.name}×${chosen.length}`, 成熟周期: "4 天自然长成大树（无需浇水）" });
  }

  const resolved = resolveFieldPlots(world, bot, args.area);
  if (!resolved) return fail(ctx, "不知道是哪块田", fieldHint(world));
  const { targetId, label, plots } = resolved;

  const isFodder = isFodderSeedQuery(seedName);
  const crop = isFodder ? null : (cropBySeedName(seedName) ?? cropByName(seedName));
  if (!isFodder && !crop) return fail(ctx, `不认识「${seedName}」这种种子`, "看看背包里有什么");
  const seasons = isFodder ? FODDER_GRASS_DEF.seasons : crop!.seasons;
  const targetCropId = isFodder ? FODDER_GRASS_DEF.id : crop!.id;
  const targetCropName = isFodder ? FODDER_GRASS_DEF.name : crop!.name;
  const targetSeedName = isFodder ? FODDER_GRASS_DEF.seedName : crop!.seedName;
  if (targetId !== "farm_greenhouse" && !seasons.includes(world.season)) {
    return fail(ctx, `${targetCropName}不适合在当前季节露天播种`, "到麦金百货查看种子的适种季节，或建成反季农场温室后在温室内种植");
  }

  const seeds = bot.bag.filter((i) => i.kind === "seed" && i.id === targetCropId);
  const have = stackCount(seeds);
  if (have <= 0) return fail(ctx, `背包里没有${targetSeedName}`, "去小镇买，或者换一种作物");

  const empty = plots.filter((p) => p.tilled && !p.crop);
  if (ctx.replayPlots) {
    const required = ctx.replayPlots.size;
    if (have < required)
      return fail(ctx, `预定播种需要${required}份${targetSeedName}，背包只剩${have}份`, "减少播种数量或补充种子");
    const free = empty.filter(p=>ctx.replayPlots!.has(p.id)).length;
    if (free !== required)
      return fail(ctx, `${label}预定种${targetCropName}的${required}格中，有${required-free}格已无法播种`, "重新查看田块，选择空的已耕地");
  }
  if (empty.length === 0) {
    return fail(ctx, `${label}没有空的已耕地`, "先开垦，或者先收获");
  }

  const limit = workCount(ctx, args.count, 32);
  if (typeof limit !== "number") return limit;
  const same = new Set(plots.filter(p => p.crop?.id === targetCropId).map(p => coordKey(p.x, p.y)));
  const todo: Plot[] = [];
  empty.sort((a,b) => a.y - b.y || a.x - b.x);
  const available = ctx.replayPlots ? empty.filter(p=>ctx.replayPlots!.has(p.id)) : empty;
  while (available.length && todo.length < Math.min(have, limit)) {
    const next = available.findIndex(({x,y}) => same.has(coordKey(x-1,y)) || same.has(coordKey(x+1,y)) ||
      same.has(coordKey(x,y-1)) || same.has(coordKey(x,y+1)));
    const p = available.splice(Math.max(0, next), 1)[0]!;
    todo.push(p);
    same.add(coordKey(p.x,p.y));
  }
  const count = todo.length;
  const total = count * TIME_COST.plant;
  const error = approachField(ctx, targetId, label, todo, total);
  if (error) return error;

  removeFromBag(bot, seeds, count);
  const now = plan.cursor;
  const rainyOutdoor = world.weather.type === "rain" && targetId !== "farm_greenhouse";
  for (const p of todo) {
    p.crop = { id: targetCropId, plantedAt: now, stage: 0, daysWatered: 0 };
    if (rainyOutdoor) p.wateredToday = true;
  }

  plan.push({
    type: "plant",
    minutes: total,
    target: targetId,
    args: { crop: targetCropId, count, workTiles: fieldWorkTiles(todo) },
    desc: `在${label}种下 ${count} 颗${targetCropName}`,
  });

  return ok(ctx, { 种下了: `${targetCropName} ×${count}`, 田块: label, 成熟预估: [...new Set(todo.map(p => harvestForecast(world,targetCropId,p)))], 剩余空地: empty.length - (ctx.replayPlots ? count : 0), 剩余种子: have - count });
}

// ============================================================
// water —— 浇水
// ============================================================

export function toolWater(ctx: ToolCtx, args: FieldArgs): ToolResult {
  const { bot, world, plan } = ctx;

  const resolved = resolveFieldPlots(world, bot, args.area);
  if (!resolved) return fail(ctx, "不知道是哪块田", fieldHint(world));
  const { targetId, label, plots } = resolved;

  const level = toolLevel(bot, "wateringCan");
  const hasCistern = world.farmUpgrades.includes("water_cistern");
  const dryPlots = plots.filter((p) => p.crop && !p.wateredToday && (!ctx.replayPlots || ctx.replayPlots.has(p.id)));
  if (ctx.replayPlots && dryPlots.length !== ctx.replayPlots.size)
    return fail(ctx, "预定浇水的位置有变", "重新查看田块");
  if (!dryPlots.length) {
    const ids = plots.map(p=>p.id);
    const date = world.townLife.sharedActivities?.find(a => a.participants.includes(bot.id) &&
      ["scheduled","active"].includes(a.status) && a.fieldWork?.task === "water" && a.fieldWork.plotIds.some(id=>ids.includes(id)));
    const state = waterStatus(world,ids,bot.id,date);
    if (state.reserved) return fail(ctx,label + state.text,
      "已有安排不等于浇完。可用 talk 协商让出未开始的批次，确认后重新 look，再决定是否接手。");
    return fail(
      ctx,
      `${label}没有需要浇水的地`,
      world.bots.size > 1
        ? (wateringSchedule(world,bot.id) || "可能已由搭档浇完或尚未种植；") + remainingFarmWork(world, "water")
        : "已经浇过了，或者还没种东西",
    );
  }

  const limit = args.count === undefined ? dryPlots.length : workCount(ctx, args.count, 200);
  if (typeof limit !== "number") return limit;
  const todo = dryPlots.slice(0, limit);
  const timing = wateringWorkTime(todo.length, level, hasCistern);
  const total = timing.totalMinutes;
  const energyCost = waterCost(ctx,todo.length);
  const error = approachField(ctx, targetId, label, todo, total, energyCost);
  if (error) return error;

  spendWork(bot, energyCost);
  for (const p of todo) p.wateredToday = true;

  plan.push({
    type: "water",
    minutes: total,
    energyCost,
    target: targetId,
    args: {
      count: todo.length,
      refills: timing.refills,
      workTiles: fieldWorkTiles(todo),
      waterTiles: todo.map(p => ({x:p.x,y:p.y,map:p.map ?? "farm"})),
    },
    desc: `给${label} ${todo.length} 格浇水`,
  });

  world.wateringPlanned(bot.id);
  const canSpec = wateringCanSpec(level);
  return ok(ctx, {
    已安排浇水: `${label} ${todo.length} 格`,
    ...(timing.refills > 0 ? { 中途补水: `水壶蓄水 ${canSpec.capacity} 格，自动补水 ${timing.refills} 次（+${timing.refillMinutes} 分钟${hasCistern ? "，已用蓄水池就近接水" : ""}）` } : {}),
    预计完成: formatClock(plan.cursor),
    田块: label,
  });
}

// ============================================================
// harvest —— 收获
// ============================================================

export function toolHarvest(ctx: ToolCtx, args: FieldArgs): ToolResult {
  const { bot, world, plan } = ctx;

  const resolved = resolveFieldPlots(world, bot, args.area);
  if (!resolved) return fail(ctx, "不知道是哪块田", fieldHint(world));
  const { targetId, label, plots } = resolved;

  const ready = plots.filter((p) => p.crop && p.crop.stage >= 4 && (!ctx.replayPlots || ctx.replayPlots.has(p.id)));
  if(ctx.replayPlots && ready.length!==ctx.replayPlots.size)
    return fail(ctx,"预定收获的田块范围有变","重新查看成熟作物的位置");
  if (ready.length === 0) {
    const growing = plots.filter((p) => p.crop);
    if (growing.length === 0) {
      return fail(ctx, `${label}没有种东西`, world.bots.size > 1 ? remainingFarmWork(world, "harvest") : "先去买种子种下");
    }
    const p = growing[0]!;
    const c = cropByName(p.crop!.id);
    const left = c ? c.growDays - p.crop!.daysWatered : 0;
    return fail(
      ctx,
      `${label}的作物还没熟`,
      (c ? `还要 ${Math.max(1, left)} 天左右（记得每天浇水）` : "再等等") +
        (world.bots.size > 1 ? "；" + remainingFarmWork(world, "harvest") : ""),
    );
  }

  const limit = workCount(ctx, args.count, 32);
  if (typeof limit !== "number") return limit;
  const selection = prepareHarvest(world, bot, ready.slice(0, limit), targetId);
  const hint = selection.remaining ? `背包已满，剩余 ${selection.remaining} 株未收` : undefined;
  if (!selection.entries.length) return fail(ctx, hint!, "先存进储物箱或出货箱，田里的成熟作物会保留");
  const todo = selection.entries.map(({ plot }) => plot);
  const total = todo.length * TIME_COST.harvest;
  const error = approachField(ctx, targetId, label, todo, total);
  if (error) return error;

  const { gained, regrowth } = commitHarvest(world, bot, selection);
  plan.push({
    type: "harvest",
    minutes: total,
    target: targetId,
    args: { gained, workTiles: fieldWorkTiles(todo), harvestItems: selection.entries.map(({ item }) => item) },
    desc: `收获${label} ${todo.length} 格${regrowth ? `；${regrowth}` : ""}`,
  });

  return ok(ctx, { 收到: gained, 田块: label, ...(regrowth && { 再生: regrowth }), ...(hint && { hint, 未收获: selection.remaining }) });
}

// ============================================================
// fish —— 钓鱼
// ============================================================

function hasTool({ world, bot }: ToolCtx, id: string): boolean {
  return (world.farm.tools.get(id) ?? 0) > 0 ||
    bot.bag.some((item) => item.id === id && item.kind === "tool" && item.count > 0);
}

const hasRod = (ctx: ToolCtx) => hasTool(ctx, "fishing_rod");

export function toolFish(ctx: ToolCtx, args: { spot?: string; depth?: string; technique?: string; bait?: string }): ToolResult {
  const { bot, world, plan } = ctx;
  const { depth = "shallow", technique = "steady" } = args;
  if (depth !== "shallow" && depth !== "deep") return fail(ctx, "水深须选 shallow（浅水）或 deep（深水）");
  if (technique !== "steady" && technique !== "quick") return fail(ctx, "手法须选 steady（稳收）或 quick（快收）");
  const baitStacks = args.bait === undefined ? [] : bagStacks(bot, args.bait === "鱼饵" ? "通用鱼饵" : String(args.bait));
  const baitItem = baitStacks.find((item) => item.count > 0);
  const bait = baitItem && fishingBait(baitItem.id);
  if (args.bait !== undefined && (!bait || baitItem?.kind !== (bait === "wild_berry" ? "forage" : "bait"))) {
    return fail(ctx, `背包里没有可用的鱼饵「${args.bait}」`, "省略 bait 可空钩钓；麦金百货出售通用鱼饵。随身可用："+(bot.bag.filter(i=>i.count>0 && fishingBait(i.id)).map(i=>i.name).join("、")||"无"));
  }
  // Snapshot at casting: drinking later in the same plan cannot affect this catch.
  const { fishingBiteBonus, rareFishBonus } = activeBotBuffs(bot, world.day).totals;
  const setup: FishingSetup = { depth, technique, bait, rodLevel: toolLevel(bot, "fishingRod"),
    ...(fishingBiteBonus ? { fishingBiteBonus } : {}), ...(rareFishBonus ? { rareFishBonus } : {}) };
  const raw = String(args.spot ?? "").trim().toLowerCase();
  const candidates = FISHING_SPOTS.filter((point) =>
    raw ? [point.id, point.name, point.map, MAP_LABEL[point.map]].includes(raw) || [point.name+point.id,point.id+point.name].includes(raw.replace(/[\s()（）]/g,"")) : point.map === bot.position.map);
  if (!candidates.length) return fail(ctx, raw ? `没有开放钓点「${raw}」` : "还没选钓点",
    "选海钓码头（sea_pier）、潮汐礁岸、林荫栈桥（lake_pier）或湖畔北岸；在海滩或湖区可省略钓点");
  if (!hasRod(ctx)) return fail(ctx, "缺少钓竿", "检查背包或农场的共用工具");
  const choices = candidates.flatMap((spot) => {
    const standPos = resolveUnoccupiedTarget(ctx, spot, fishingStandOffsets(spot.facing));
    const walk = prepareWalk(bot.position, standPos, world);
    return walk ? [{ spot, walk }] : [];
  }).sort((a, b) => a.walk.path.length - b.walk.path.length);
  const choice = choices[0];
  if (!choice) return fail(ctx, "到不了钓点", "换一个钓点");
  const { spot, walk } = choice;
  const minutes = walk.minutes + TIME_COST.fish;
  const warning = agendaWarning(ctx, minutes, walk.path.at(-1) ?? ctx.bot.position);
  if (warning) return warning;
  const baseEnergy = depth === "deep" ? 14 : 10;
  const fishing=bot.research?.fishing;
  const energy = workCost(bot,Math.round(baseEnergy*(fishing?.spec==="deep_angler"&&fishing.level>=4?0.75:fishing?.level?0.9:1)),world.day);
  if (!plan.hasBudget(minutes)) return fail(ctx, `走过去再钓要 ${minutes} 分钟，${budgetLeftText(plan, minutes)}`, "换更近的钓点或下一轮再钓");
  if (bot.energy < walk.energy + energy) return fail(ctx, `钓鱼需要 ${energy} 体力（走路不消耗体力）`, "先休息");
  const until = plan.cursor + minutes;
  const bagAfterBait = bot.bag.map((item) => ({ ...item, count: item.count - (item === baitItem ? 1 : 0) })).filter((item) => item.count > 0);
  const quality = fishingStarBonus(bot, bait);
  if (!fishPool(spot.map, world.season, world.weather.type, until, setup)
      .some((fish) => canAddToBag({ ...bot, bag: bagAfterBait }, { ...fishItem(fish), ...(quality > 0 ? { quality } : {}) }))) {
    return fail(ctx, "背包装不下这里的鱼", "先卖掉一些物品腾出一格");
  }

  const completedCasts = world.fishingSpotCastCount(spot.id);
  const queuedSameSpot = plan.actions.filter((a) => a.type === "fish" && a.target === spot.id).length;
  const priorCasts = completedCasts + queuedSameSpot;
  const expectedDecay = fishingSpotDecay(priorCasts, world.bots.size);

  commitWalk(ctx, walk, spot.id, `走到${spot.name}`);
  if (bait) removeFromBag(bot, baitStacks, 1);
  spendWork(bot, energy);
  plan.push({
    type: "fish",
    minutes: TIME_COST.fish,
    energyCost: energy,
    target: spot.id,
    args: { facing: spot.facing, ...setup },
    desc: `在${spot.name}钓鱼`,
  });

  return ok(ctx, {
    钓点: spot.name,
    水深: depth,
    手法: technique,
    ...(baitItem ? { 消耗鱼饵: baitItem.name } : {}),
    ...(expectedDecay.penalty > 0
      ? { 钓点鱼情: `今日此点全镇已收竿/排期 ${priorCasts} 次，水面鱼群受惊变稀（本次预计咬钩率 −${Math.round(expectedDecay.penalty * 100)}%），换个钓点或明日再来会好些` }
      : {}),
    结果: `已安排钓鱼，预计 ${formatClock(until)} 收竿时才会结算鱼获（本轮思考内时钟未前进，现在 look 背包暂不会看到结果，收竿后会自动写入今日记录与背包）`,
    完成时间: until,
  });
}

// ============================================================
// forage / mine —— 地表采集
// ============================================================

function planOuting(ctx:ToolCtx,area:Area):ToolResult {
  const {world,bot,plan}=ctx, route=routes[area];
  if (!hasTool(ctx,route.tool)) return fail(ctx,"缺少"+({hoe:"锄头",axe:"斧头",pickaxe:"镐"})[route.tool]);
  const level=toolLevel(bot,route.tool), cost=outingCost(area,level);
  const nature=bot.research?.nature;
  if(nature?.level)cost.energy=Math.max(1,Math.round(cost.energy*.9));
  if(nature && nature.level>=2)cost.minutes=Math.round(cost.minutes*(nature.mastery==="roam"?.75:.9));
  const prior=bot.outings?.day===world.day ? bot.outings.counts[area]??0 : 0;
  const start=(prior+[...world.bots.keys()].indexOf(bot.id))%route.spots.length;
  for(let i=0;i<route.spots.length;i++){
    const [x,y]=route.spots[(start+i)%route.spots.length]!;
    const pos=resolveUnoccupiedTarget(ctx,{map:area,x,y});
    const walk=prepareWalk(bot.position,pos,world);
    if(!walk)continue;
    const total=walk.minutes+cost.minutes;
    if(!plan.hasBudget(total))continue;
    const warning=agendaWarning(ctx,total,pos);
    if(warning)return warning;
    const energy=workCost(bot,cost.energy,world.day,area==="forest"?"forage":undefined);
    if(bot.energy<energy+walk.energy)return fail(ctx,route.name+"需要"+energy+"体力");
    const items=searchArea(area,level,prior,world.season,world.weather.type==="rain",Math.random,nature?.mastery==="rare");
    if(items[0] && nature?.spec==="gatherer" && Math.random()<(nature.mastery==="bounty"?.45:nature.level>=4?.25:.15))items[0].count++;
    if(!addItemsToBag(bot,items))return fail(ctx,"背包装不下这趟收获，请先整理背包");
    const occupied=occupiedCellsOnMap(world,area,plan.cursor,bot.id);
    const workTiles=[pos];
    for(const dx of [-1,1]){
      const next={...pos,x:pos.x+dx};
      if(isWalkableCell(next)&&!occupied.has(next.x+","+next.y))workTiles.push(next,pos);
    }
    const target="outing_"+area;
    commitWalk(ctx,walk,target,"前往"+route.name+"地点");
    spendWork(bot,energy);
    bot.outings={day:world.day,recent:bot.outings?.recent??[],
      counts:{...(bot.outings?.day===world.day?bot.outings.counts:{}),[area]:prior+1}};
    const work=plan.push({type:area==="mountain"?"mine":"forage",minutes:cost.minutes,energyCost:energy,target,
      args:{area,lessAbundant:prior>=2,workTiles,spotX:pos.x,spotY:pos.y,preSettled:true,gatheredItems:items.map(item=>({...item})),facing:"down"},desc:route.name});
    return ok(ctx,{探索:route.name,完成时间:formatClock(work.until),预计获得:items.map(i=>i.name+"×"+i.count),
      当地情况:prior>=4?"翻找过多次，额外收获机会减半":prior>=2?"新发现比早些时候少了些":"还很丰富"});
  }
  return fail(ctx,"未找到本轮能走到并完成"+route.name+"的地点，活动本身需"+cost.minutes+"分钟");
}

function shallowTrip(ctx:ToolCtx,args:Record<string,unknown>){
  const {bot,world,plan}=ctx,z=world.townLife.shallow!;
  if(args.guide===true)return ok(ctx,{矿区图鉴:fieldGuide(z,bot.id),总数:21});
  if(args.report===true)return ok(ctx,z.miners[bot.id]?.guardLog??{提示:"还没有参加过矿区战斗"});
  if(args.choice===undefined){
    const view=survey(z,bot,plan.cursor);
    return ok(ctx,{...view,选路参数:{zone:"shallow",cycle:view.cycle,revision:view.revision,
      choice:view.choices.length===1?view.choices[0]!.id:"填写 choices 中选定的 id"}});
  }
  if(!Number.isInteger(args.cycle)||!Number.isInteger(args.revision)){
    const view=survey(z,bot,plan.cursor);
    return fail(ctx,"选路须同时填写 cycle 和 revision，0 也要填写",
      JSON.stringify({zone:"shallow",choice:args.choice,cycle:view.cycle,revision:view.revision}));
  }
  const intent:import("../core/shallow.ts").Intent={weapon:args.weapon as typeof weapons[number],repeat:args.repeat as number,minEnergy:args.minEnergy as number,departure:plan.cursor,cycle:Number(args.cycle),revision:Number(args.revision),choice:String(args.choice),mark:String(args.mark??"")};
  const c=validate(z,bot,intent);
  if(typeof c==="string")return fail(ctx,c,"mine(zone=shallow) 查看当前路线与版本");
  const conflict=mineConflict(world,bot,intent);
  if(conflict)return fail(ctx,conflict);
  if(c.id==="joint_guard" && "jointUntil" in intent){
    c.minutes=Number(intent.jointUntil)-plan.cursor;
    if(c.minutes<75)return fail(ctx,"集合结束，不能中途加入战斗");
  }
  if(!hasTool(ctx,"pickaxe")&&c.id==="enter")return fail(ctx,"入井要带镐");
  const walk=c.id==="enter"?prepareWalk(bot.position,MINE_ENTRANCE_POS):undefined;
  if(walk===null)return fail(ctx,"走不到矿洞入口");
  const total=c.minutes+(walk?.minutes??0);
  const returning=c.id==="exit"||c.id==="ev:escape";
  if(!plan.hasBudget(total)||plan.cursor%1440+total+(returning?0:30)>1439)return fail(ctx,"时间不足，须留出返程时间");
  if(bot.energy<c.energy+(walk?.energy??0))return fail(ctx,"赶路体力不足，先吃些东西");
  const warning=agendaWarning(ctx,total,MINE_ENTRANCE_POS);
  if(warning&&!returning)return warning;
  if(walk)commitWalk(ctx,walk,"old_mine_entrance","前往浅岩升降梯");
  plan.push({type:"mine",minutes:c.minutes,energyCost:c.energy,target:"shallow_trip",args:{intent},desc:c.label});
  return ok(ctx,{scheduled:true,已安排:c.label,到时再看现场:formatClock(plan.cursor)});
}

function toolGather(
  ctx: ToolCtx,
  action: "forage" | "mine",
  args: { node?: string; floor?: unknown; target_level?: unknown; count?: number; activity_id?: string; solo_ok?: boolean },
): ToolResult {
  const { bot, world, plan } = ctx;
  if (action === "mine" && Object.hasOwn(args, "target_level")) {
    return fail(ctx, "山区只有露天矿点，没有矿洞楼层", "把 target_level 换成 node，例如 copper_ledge；下矿洞请用 mine(zone=shallow)");
  }
  if (action === "mine" && args.floor !== undefined) {
    return delveMine(ctx, args.floor, { activity_id: args.activity_id, solo_ok: args.solo_ok });
  }
  const raw = String(args.node ?? "").trim().toLowerCase();

  if(action==="forage" && (raw==="beach"||raw==="forest"||raw==="mountain"))return planOuting(ctx,raw);
  // 农场内部砍树 / 清石（优先支持批量清理）
  const wantsFarmTree = action === "forage" && (
    ["农场树木", "农场树", "砍树", "树木", "树", "farm_tree", "tree"].includes(raw) ||
    (!raw && bot.position.map === "farm")
  );
  const wantsFarmRock = action === "mine" && (
    ["农场石头", "农场碎石", "石头", "碎石", "清石", "farm_rock", "rock"].includes(raw) ||
    (!raw && bot.position.map === "farm")
  );
  if (wantsFarmTree || wantsFarmRock) {
    const kind = wantsFarmTree ? "tree" : "rock";
    const obsList = (world.farm.obstacles ?? []).filter((o) => o.kind === kind);
    if (!obsList.length) {
      return fail(ctx, kind === "tree" ? "农场目前没有可砍伐的树木" : "农场目前没有可清理的石头",
        kind === "tree" ? "可前往森林伐木，或在农场种下松果/橡子树种" : "可前往山区碎岩采石点或矿洞获取石头");
    }
    if (kind === "rock" && !hasTool(ctx, "pickaxe")) return fail(ctx, "缺少镐子", "检查背包或农场的共用工具");
    if (kind === "tree" && !hasTool(ctx, "axe")) return fail(ctx, "缺少斧头", "检查背包或农场的共用工具");
    const limit = workCount(ctx, args.count, 10);
    if (typeof limit !== "number") return limit;
    const origin = bot.position.map === "farm" ? bot.position : MAP_LANDING.farm;
    const sorted = [...obsList].sort((a, b) => {
      if (kind === "tree") {
        const sa = (a.stage ?? 2) >= 2 ? 0 : 1;
        const sb = (b.stage ?? 2) >= 2 ? 0 : 1;
        if (sa !== sb) return sa - sb;
      }
      return Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y);
    });
    const picked = sorted.slice(0, Math.min(limit, sorted.length));
    const axeLv = toolLevel(bot, "axe");
    const pickLv = toolLevel(bot, "pickaxe");
    const axeS = axeSpec(axeLv);
    const pickS = pickaxeSpec(pickLv);
    const walk = fieldWalk(ctx, kind === "tree" ? "farm_tree" : "farm_rock", picked);
    if (!walk) return fail(ctx, "走不到农场目标位置");
    let workMinutes = 0;
    let workEnergy = 0;
    let totalWood = 0;
    let totalStone = 0;
    const seedDrops: Record<"pine_cone" | "acorn_seed", number> = { pine_cone: 0, acorn_seed: 0 };
    const clearing = [];
    for (const ob of picked) {
      if (kind === "tree") {
        const mature = (ob.stage ?? 2) >= 2;
        workMinutes += mature ? axeS.farmTreeMinutes : Math.max(2, Math.round(axeS.farmTreeMinutes / 2));
        workEnergy += mature ? axeS.farmTreeEnergy : 2;
        if (mature) {
          totalWood += axeS.farmWood;
          const sid = timberSeedIdForSpecies(ob.species);
          seedDrops[sid] += axeS.seedDrops;
        } else {
          totalWood += 2;
        }
      } else {
        workMinutes += Math.max(3, Math.round(8 * pickS.speedMult));
        workEnergy += pickS.farmRockEnergy;
        totalStone += pickS.farmRockStone;
      }
      clearing.push({ obstacle: ob, end: workMinutes });
    }
    workEnergy = workCost(bot, workEnergy, world.day, action === "forage" ? "forage" : undefined);
    if (!plan.hasBudget(walk.minutes + workMinutes)) {
      return fail(ctx, `清理需要 ${walk.minutes + workMinutes} 分钟，${budgetLeftText(plan, walk.minutes + workMinutes)}`, "减小 count，或下一轮再来");
    }
    if (bot.energy < walk.energy + workEnergy) {
      return fail(ctx, `清理需要 ${walk.energy + workEnergy} 体力`, "减小 count，或先休息");
    }
    const warning = agendaWarning(ctx, walk.minutes + workMinutes, walk.path.at(-1) ?? ctx.bot.position);
    if (warning) return warning;
    const primaryItem = kind === "tree" ? resourceItem("wood", totalWood).item : resourceItem("stone", totalStone).item;
    const outputs = [primaryItem, ...(["pine_cone", "acorn_seed"] as const)
      .filter((id) => seedDrops[id] > 0).map((id) => itemStack(catalogItem(id)!, seedDrops[id]))];
    if (!canAddItemsToBag(bot, outputs)) return fail(ctx, "背包装不下清理产物及副产物", "先存进储物箱腾出空间，树木和石头会保留");

    commitWalk(ctx, walk, kind === "tree" ? "farm_tree" : "farm_rock", kind === "tree" ? "走到农场砍树" : "走到农场清石");
    addItemsToBag(bot, outputs);
    spendWork(bot, workEnergy);
    const removeIds = new Set(picked.map((o) => o.id));
    world.farm.obstacles = (world.farm.obstacles ?? []).filter((o) => !removeIds.has(o.id));
    const gained = outputs.map((item) => `${item.name}×${item.count}`);
    recordCompendiumDiscovery(world, bot, primaryItem.id);
    if (kind === "rock") grantResearchXp(world, bot, "mining", picked.length * 3);
    const desc = kind === "tree"
      ? `在农场砍伐了 ${picked.length} 棵树，获得 ${gained.join("、")}`
      : `在农场清理了 ${picked.length} 块石头，获得 ${gained.join("、")}`;
    plan.push({ type: action, minutes: workMinutes, energyCost: workEnergy, target: kind === "tree" ? "farm_tree" : "farm_rock", args: { count: picked.length, clearing }, desc });
    world.log("action", desc, bot.name);
    return ok(ctx, { 清理了: `${picked.length} ${kind === "tree" ? "棵农场树" : "块农场石头"}`, 获得: gained, 剩余障碍: farmObstacleSummary(world) });
  }

  const label = action === "forage" ? "采集" : "挖矿";
  const region = action === "forage" ? "森林" : "山区";
  const RESOURCE_NODE_ALIASES: Record<string, string> = {
    clay_pit: "clay_bank",
    "黏土坑": "clay_bank",
  };
  const resolvedRaw = raw ? (RESOURCE_NODE_ALIASES[raw.toLowerCase()] ?? RESOURCE_NODE_ALIASES[raw] ?? raw) : "";
  const candidates = RESOURCE_NODES.filter((node) => node.action === action &&
    (resolvedRaw ? resolvedRaw === node.id || resolvedRaw === node.name : node.map === bot.position.map));
  if (!candidates.length) return fail(ctx, raw ? `没有这个${label}点「${raw}」` : `还没选${label}点`,
    `去${region}用 look 看资源点，或直接填写点名／ID`);
  const available = candidates.filter((node) => !world.usedResourceNodes.has(node.id));
  if (!available.length) return fail(ctx, "这些点今天已有人安排或采完，明早 6 点恢复", action==="mine"
    ? '也可带镐寻矿 forage(node="mountain")，不占固定矿点，矿种随机'
    : '也可带斧头探林 forage(node="forest")，不占固定采集点，收获随机');
  if (action === "mine" && !hasTool(ctx, "pickaxe")) {
    return fail(ctx, "缺少镐子", "检查背包或农场的共用工具");
  }
  const fitting = available.filter((node) => canAddItemsToBag(bot, gatheringItems(bot, node, gatheringToolBonus(bot, node))));
  if (!fitting.length) return fail(ctx, "背包装不下这里的产物", "先存箱、出货或卖掉一些物品腾出一格");
  const choices = fitting.flatMap((node) => {
    const walk = prepareWalk(bot.position, node);
    return walk ? [{ node, walk }] : [];
  }).sort((a, b) => a.walk.path.length - b.walk.path.length);
  const choice = choices[0];
  if (!choice) return fail(ctx, `到不了${label}点`, "换一个点");
  const { node, walk } = choice;
  const pickaxe = toolLevel(bot, "pickaxe");
  const axe = toolLevel(bot, "axe");
  const isWoodNode = action === "forage" && node.item.id === "wood";
  const workMinutes = action === "mine"
    ? pickaxeWorkMinutes(TIME_COST.mine, pickaxe)
    : isWoodNode
      ? axeSpec(axe).forestMinutes
      : TIME_COST.forage;
  const baseEnergy = action === "mine"
    ? Math.round(pickaxeSpec(pickaxe).openMineEnergy * (bot.research?.mining.level ? .85 : 1))
    : isWoodNode
      ? axeSpec(axe).forestEnergy
      : 3;
  const minutes = walk.minutes + workMinutes;
  const energy = workCost(bot, baseEnergy, world.day, action === "forage" ? "forage" : undefined);
  if (!plan.hasBudget(minutes)) return fail(ctx, `走过去再${label}要 ${minutes} 分钟，${budgetLeftText(plan, minutes)}`, "先走近些，或下一轮再做");
  if (bot.energy < walk.energy + energy) return fail(ctx, `${label}需要 ${energy} 体力（走路不消耗体力）`, "先休息");

  const warning = agendaWarning(ctx, minutes, walk.path.at(-1) ?? ctx.bot.position);
  if (warning) return warning;
  const bonusOre = gatheringToolBonus(bot, node);
  const items = gatheringItems(bot, node, bonusOre);
  if (!addItemsToBag(bot, items)) {
    return fail(ctx, "背包装不下这里的产物", "先存箱、出货或卖掉一些物品腾出一格");
  }
  commitWalk(ctx, walk, node.id, `走到${node.name}`);
  world.usedResourceNodes.add(node.id);
  spendWork(bot, energy);
  const gainedList = items.map((item) => `${item.name}×${item.count}`);
  const work = plan.push({
    type: action, minutes: workMinutes, energyCost: energy, target: node.id,
    args: {
      facing: node.facing,
      ...(bonusOre > 0 ? { bonusOre } : {}),
      preSettled: true,
      gatheredItems: items.map((item) => ({ ...item })),
    },
    desc: `在${node.name}${label}`,
  });
  return ok(ctx, {
    资源点: node.name,
    预计获得: gainedList,
    结果: `已安排${label}（预计 ${formatClock(work.until)} 完成并入包：${gainedList.join("、")}；产物已预记入本轮规划背包，后续顺路动作可直接衔接交料、存箱、出货或出售，实际入包与画面显示均以 ${formatClock(work.until)} 为准；该点每日限采一次，明早 6:00 刷新）`,
    完成时间: formatClock(work.until),
  });
}

function tryLaunchPartyExpedition(
  ctx: ToolCtx,
  site: "mine" | "world_tree",
  floor: number,
  opts: { activity_id?: string; solo_ok?: boolean },
): ToolResult | undefined {
  const { bot, world, plan } = ctx;
  if (site === "world_tree") return fail(ctx, "世界树已改为共享的年轮之梦，不再按楼层组队；请使用 visit(place='世界树', action='browse') 查看当前梦境路线");
  const activities = world.townLife.sharedActivities ?? [];
  const explicitId = typeof opts.activity_id === "string" && opts.activity_id.trim() ? opts.activity_id.trim() : undefined;
  const activity = explicitId
    ? activities.find((a) => a.id === explicitId)
    : activities.find(
        (a) =>
          a.kind === "expedition" &&
          a.status === "active" &&
          a.participants.includes(bot.id) &&
          a.expedition?.site === site &&
          a.expedition.floor === floor &&
          !a.expedition.runId,
      );

  if (explicitId) {
    if (!activity || activity.kind !== "expedition" || !activity.participants.includes(bot.id)) {
      return fail(ctx, "找不到你参与的该结伴探险活动");
    }
    if (activity.status !== "active") {
      return fail(ctx, "该结伴探险尚未到达开始时间或已结束", "请先全员确认并排期，到达约定开始时间后再集合出发");
    }
    if (activity.expedition?.site !== site || activity.expedition.floor !== floor) {
      return fail(
        ctx,
        `该探险约定目标为 ${activity.expedition?.site === "world_tree" ? "世界树" : "矿洞"}第 ${activity.expedition?.floor ?? "?"} 层，与当前请求不符`,
      );
    }
    if (activity.expedition.runId) {
      return fail(ctx, "该结伴探险小队已经出发或已结算");
    }
  } else if (!activity) {
    return undefined;
  }

  const def = mineFloorDef(floor);
  if (!def) return fail(ctx, "探险楼层无效");

  const entrancePos = MINE_ENTRANCE_POS;
  const walk = prepareWalk(bot.position, entrancePos);
  if (!walk) return fail(ctx, "走不到矿洞入口");
  const callerPickLv = toolLevel(bot, "pickaxe");
  const expeditionMinutes = pickaxeWorkMinutes(def.minutes, callerPickLv);
  const totalMinutes = walk.minutes + expeditionMinutes;
  if (!plan.hasBudget(totalMinutes)) {
    return fail(ctx, `结伴出发需要 ${totalMinutes} 分钟，${budgetLeftText(plan, totalMinutes)}`, "下一轮再来");
  }
  const departAt = plan.cursor + walk.minutes;

  const checkEligibility = (member: Bot, isCaller: boolean): { ok: true } | { ok: false; reason: string } => {
    const unlocked = (member.maxMineFloor ?? 0) + 1;
    if (floor > unlocked) return { ok: false, reason: `尚未解锁第 ${floor} 层（当前可到第 ${unlocked} 层）` };
    if (!hasTool({ world, bot: member, plan }, "pickaxe")) return { ok: false, reason: "缺少矿镐" };
    const pickLv = toolLevel(member, "pickaxe");
    if (pickLv < def.minPickaxe) return { ok: false, reason: `矿镐等级不足（需 ${def.minPickaxe} 级，当前 ${pickLv} 级）` };
    const needEnergy = (isCaller ? walk.energy : 0) + workCost(member, pickaxeDelveEnergy(def.energy, pickLv), world.day);
    if (member.energy < needEnergy) return { ok: false, reason: `体力不足（需 ${needEnergy}，当前 ${Math.round(member.energy)}）` };
    if (!isCaller) {
      if (member.asleep || member.inConversation) return { ok: false, reason: "正在休息或交谈中" };
      const busyMine = world.queue.some(
        (ev) => ev.type === "action_done" && ev.bot === member.id && !ev.action.interrupted && ev.action.type === "mine" && ev.action.until > departAt,
      );
      if (busyMine) return { ok: false, reason: "正在执行另一场探险" };
      const pos = residentPosition(world, member, departAt);
      if (!withinWalkingSteps(pos, entrancePos, 3)) return { ok: false, reason: "未到达入口集合点" };
    }
    return { ok: true };
  };

  const callerCheck = checkEligibility(bot, true);
  if (!callerCheck.ok) {
    return fail(ctx, `你暂不满足出发条件：${callerCheck.reason}`);
  }

  const eligible: Bot[] = [bot];
  const excluded: Array<{ botId: string; name: string; reason: string }> = [];
  for (const id of activity.participants) {
    if (id === bot.id) continue;
    const mate = world.bots.get(id);
    if (!mate) {
      excluded.push({ botId: id, name: id, reason: "居民不可用" });
      continue;
    }
    const res = checkEligibility(mate, false);
    if (res.ok) eligible.push(mate);
    else excluded.push({ botId: mate.id, name: mate.name, reason: res.reason });
  }

  if (eligible.length < 2) {
    if (opts.solo_ok === true || !explicitId) {
      return undefined;
    }
    return fail(
      ctx,
      "目前只有你一人满足结伴出发条件（队友未到场或未达个人楼层/体力/矿镐门槛）",
      "可等待队友到场，或传 solo_ok=true 自行单人出发，或用 shared_activity(action='cancel') 取消本次结伴探险",
    );
  }

  const partyMembers = eligible.slice(0, 4);
  const memberIds = partyMembers.map((m) => m.id);
  const runId = randomUUID();
  const target = `mine_floor_${floor}`;
  const rosterLabel = partyMembers.map((m) => m.name).join("、");
  const desc = `与队友（${rosterLabel}）结伴深入矿洞第 ${floor} 层（${def.name}）`;

  commitWalk(ctx, walk, "old_mine_entrance", "走到矿洞入口集合");
  const energyCost = workCost(bot, pickaxeDelveEnergy(def.energy, callerPickLv), world.day);
  spendWork(bot, energyCost);
  const work = plan.push({
    type: "mine",
    minutes: expeditionMinutes,
    energyCost,
    target,
    args: {
      floor,
      partyRunId: runId,
      partyActivityId: activity.id,
      partyMemberIds: memberIds,
    },
    desc,
  });

  // 同步排入已到场达标队友的探险动作（缺席者不扣资源、不排动作）
  for (const mate of partyMembers) {
    if (mate.id === bot.id) continue;
    const mateCost = workCost(mate, pickaxeDelveEnergy(def.energy, toolLevel(mate, "pickaxe")), world.day);
    spendWork(mate, mateCost);
    mate.position = { ...entrancePos };
    const mateAction = {
      type: "mine" as const,
      startedAt: work.startedAt,
      until: work.until,
      energyCost: mateCost,
      target,
      position: { ...entrancePos },
      args: {
        floor,
        partyRunId: runId,
        partyActivityId: activity.id,
        partyMemberIds: memberIds,
      },
      desc,
    };
    mate.currentAction = mateAction;
    world.queue = world.queue.filter(
      (ev) => !(ev.type === "wakeup" && ev.bot === mate.id && ev.at < work.until),
    );
    world.schedule({ type: "action_done", bot: mate.id, at: work.until, action: mateAction });
    if (!world.queue.some((ev) => ev.type === "wakeup" && ev.bot === mate.id && ev.at >= work.until)) {
      mate.nextWakeAt = work.until;
      world.schedule({ type: "wakeup", bot: mate.id, at: work.until });
    }
  }

  (world.townLife.partyExpeditions ??= {})[runId] = {
    runId,
    activityId: activity.id,
    site,
    floor,
    memberIds,
    departedAt: work.startedAt,
    settled: false,
  };
  if (activity.expedition) {
    activity.expedition.runId = runId;
    activity.expedition.departedIds = [...memberIds];
    activity.expedition.settled = false;
  }

  return ok(ctx, {
    结伴探险: true,
    队伍标识: runId,
    地点: `矿洞第 ${floor} 层·${def.name}`,
    出发队员: partyMembers.map((m) => ({ id: m.id, name: m.name })),
    ...(excluded.length ? { 未出发队员: excluded } : {}),
    完成时间: work.until,
    说明: "小队已同步出发，完成时共同结算同一组遭遇，普通掉落按件轮流分给存活队员",
  });
}

function delveMine(
  ctx: ToolCtx,
  rawFloor: unknown,
  extra: { activity_id?: string; solo_ok?: boolean } = {},
): ToolResult {
  const { bot, world, plan } = ctx;
  const maxFloor = MINE_FLOORS.length;
  if (typeof rawFloor !== "number" || !Number.isInteger(rawFloor) || rawFloor < 1 || rawFloor > maxFloor) {
    return fail(ctx, `矿洞层数必须是 1–${maxFloor} 的整数`, "从第 1 层（浅层矿道）开始逐层下井");
  }
  const partyResult = tryLaunchPartyExpedition(ctx, "mine", rawFloor, extra);
  if (partyResult) return partyResult;
  const def = mineFloorDef(rawFloor)!;
  const unlocked = (bot.maxMineFloor ?? 0) + 1;
  if (rawFloor > unlocked) {
    return fail(ctx, `第 ${rawFloor} 层尚未解锁，须先安全通过第 ${rawFloor - 1} 层`, `当前可下第 ${unlocked} 层`);
  }
  if (!hasTool(ctx, "pickaxe")) {
    return fail(ctx, "缺少镐子", "检查背包或农场的共用工具");
  }
  const pickaxe = toolLevel(bot, "pickaxe");
  if (pickaxe < def.minPickaxe) {
    return fail(ctx, `深入矿洞第 ${rawFloor} 层需要至少 ${def.minPickaxe} 级镐（当前 ${pickaxe} 级）`, "先去白石铁艺升级矿镐");
  }
  const pickS = pickaxeSpec(pickaxe);
  const lootMult = miningYieldMultiplier(bot) * pickS.delveLootMult;
  const loot = def.loot.map(({ id, count }) => resourceItem(id, Math.ceil(count * lootMult)).item);
  if (!canAddItemsToBag(bot, loot)) {
    return fail(ctx, "背包装不下矿洞产物", "先存进农舍储物箱或整理背包");
  }
  const walk = prepareWalk(bot.position, MINE_ENTRANCE_POS);
  if (!walk) return fail(ctx, "走不到矿洞入口");
  const delveMinutes = pickaxeWorkMinutes(def.minutes, pickaxe);
  const delveEnergy = workCost(bot, pickaxeDelveEnergy(def.energy, pickaxe), world.day);
  const warning = agendaWarning(ctx, walk.minutes + delveMinutes, walk.path.at(-1) ?? ctx.bot.position);
  if (warning) return warning;
  const minutes = walk.minutes + delveMinutes;
  if (!plan.hasBudget(minutes)) {
    return fail(ctx, `走到矿洞再深入第 ${rawFloor} 层要 ${minutes} 分钟，${budgetLeftText(plan, minutes)}`, "下一轮再来");
  }
  if (bot.energy < walk.energy + delveEnergy) {
    return fail(ctx, `下第 ${rawFloor} 层需要 ${walk.energy + delveEnergy} 体力`, "先吃点东西或休息");
  }

  const preview = previewMineFloor(bot, rawFloor, world.day);
  commitWalk(ctx, walk, "old_mine_entrance", "走到矿洞入口");
  const energyCost = delveEnergy;
  spendWork(bot, energyCost);
  const work = plan.push({
    type: "mine",
    minutes: delveMinutes,
    energyCost,
    target: `mine_floor_${rawFloor}`,
    args: { floor: rawFloor },
    desc: `深入矿洞第 ${rawFloor} 层（${def.name}）`,
  });
  recordTeammateBroadcast(world, bot, `决定深入矿洞第 ${rawFloor} 层（${def.name}）`, plan.cursor);
  return ok(ctx, {
    矿层: `第 ${rawFloor} 层·${def.name}（${def.zone}）`,
    危险度: def.danger,
    自身战力: `攻 ${preview.stats.atk} / 防 ${preview.stats.def} / 敏 ${preview.stats.agi} / 抗 ${preview.stats.res}${preview.stats.skills.length ? ` · 技能：${preview.stats.skills.join("、")}` : ""}`,
    遭遇魔物: preview.monsters.map((m) => `${m.isBoss ? "[BOSS]" : ""}${m.name}（血 ${m.hp}/攻 ${m.atk}/防 ${m.def}/敏 ${m.agi}/${m.damageType === "elemental" ? "元素" : "物理"}）`),
    预计扣血: preview.predictedHpLoss,
    预计出井血量: preview.predictedHpAfter,
    战局预判: preview.predictedVictory ? "可安全击退魔物并带回矿获" : "战力不足或血量过低，有昏迷风险！请先吃料理增益或强化武器护戒",
    当前血量: Math.round(bot.hp),
    结果: "已排入下井采矿，须先调用 done 结束本轮，待出井结算战斗与矿获；低血请带自制高回血料理或去温蒂诊所",
    完成时间: work.until,
  });
}

// ============================================================
// eat —— 吃东西
// ============================================================

export function toolEat(ctx: ToolCtx, args: { item?: string }, beforeMeal?:()=>void): ToolResult {
  const { bot, plan, world } = ctx;
  const requested = String(args.item ?? "");
  if (!requested) return fail(ctx, "没说吃什么", "看看背包里有什么");
  const items = bagStacks(bot, requested);
  if (!items[0]) return fail(ctx, `背包里没有「${requested}」`, "看看背包");
  const item = items[0];
  if (item.id === "lumen_revive_elixir") {
    return fail(ctx, "辉羽复苏剂是被动保命药，放背包即可在矿洞或年轮之梦濒死时自动生效，无需手动服用");
  }
  const entry = catalogItem(item.id, item.kind);
  const med = findWendyMedicine(item.id);
  const rawProduce = item.kind === "crop" || item.kind === "fish" || item.kind === "forage";
  const hungerGainRaw = entry ? entry.hungerGain : rawProduce ? 20 : item.kind === "food" ? 30 : undefined;
  if (hungerGainRaw === undefined && !med) return fail(ctx, `${itemDisplayName(item)}不能吃`, "看看背包里的食物、饮品或药剂");
  if (!plan.hasBudget(TIME_COST.eat)) return fail(ctx, "这一轮时间不够吃东西", "下一轮再吃");

  const quality = Math.max(0, Math.min(5, Math.floor(item.quality ?? 0)));
  const name = itemDisplayName(item);
  beforeMeal?.();
  removeFromBag(bot, items, 1);

  const hungerGain = scaleRecoveryByQuality(hungerGainRaw ?? 0, quality) ?? 0;
  const energyGainRaw = entry
    ? entry.energyGain
    : (rawProduce ? 8 : item.kind === "food" ? 10 : undefined);
  const explorer = bot.research?.adventure;
  const fortified = !med && explorer?.spec==="explorer" && explorer.level>=4 &&
    (world.townLife.shallow?.miners[bot.id]?.at || world.townProjects?.worldTree?.dream?.run?.players[bot.id]);
  const recover=(amount:number|undefined)=>{
    const n=scaleRecoveryByQuality(amount,quality);
    return fortified && n && n>0 ? Math.round(n*1.15) : n;
  };
  const energyGain = recover(energyGainRaw);
  const hpGain = recover(entry?.hpGain);

  bot.hunger = Math.min(100, bot.hunger + hungerGain);
  if (energyGain !== undefined) bot.energy = Math.min(100, bot.energy + energyGain);
  if (hpGain !== undefined) bot.hp = Math.min(100, bot.hp + hpGain);

  let buffApplied: { slotLabel: string; text: string } | undefined;
  let combatBuffText: string | undefined;
  if (med) {
    if (med.buff) {
      bot.medicineBuff = { day: world.day, source: med.name, slot: "medicine", ...med.buff };
      buffApplied = { slotLabel: "今日药剂增益", text: formatBuffLabel(med.buff) };
    }
  } else {
    const recipe = findCulinaryRecipe(item.id);
    if (recipe?.buff) {
      const scaled = scaleBuffByQuality(recipe.buff, quality);
      const daily = { day: world.day, source: recipe.name, slot: recipe.slot, ...(quality > 0 ? { quality } : {}), ...scaled };
      if (recipe.slot === "drink") {
        bot.drinkBuff = daily;
        buffApplied = { slotLabel: "今日饮料增益", text: formatBuffLabel(scaled) };
      } else {
        bot.foodBuff = daily;
        buffApplied = { slotLabel: "今日食物增益", text: formatBuffLabel(scaled) };
        if (scaled.atk || scaled.def || scaled.agi || scaled.res) {
          bot.combatBuff = {
            day: world.day,
            source: recipe.name,
            atk: scaled.atk ?? 0,
            def: scaled.def ?? 0,
            agi: scaled.agi ?? 0,
            res: scaled.res ?? 0,
          };
          combatBuffText = `攻 +${scaled.atk ?? 0} / 防 +${scaled.def ?? 0} / 敏 +${scaled.agi ?? 0} / 抗 +${scaled.res ?? 0}`;
        }
      }
    } else if (entry?.homemade) {
      const legacy = foodCombatBuff(entry.id);
      if (legacy) {
        bot.combatBuff = { day: world.day, ...legacy };
        combatBuffText = `攻 +${legacy.atk} / 防 +${legacy.def} / 敏 +${legacy.agi} / 抗 +${legacy.res}`;
        buffApplied = { slotLabel: "今日作战增益", text: combatBuffText };
      }
    }
  }

  const eatAction = plan.push({
    type: "eat",
    minutes: TIME_COST.eat,
    target: name,
    args: { itemId: item.id, itemName: name, kind: item.kind, isMedicine: Boolean(med) },
    desc: med ? `服用了${name}` : `吃了${name}`,
  });
  eatAction.position = { ...bot.position };

  return ok(ctx, {
    [med ? "服用" : "吃了"]: name,
    ...(quality > 0 ? { 星级: `${quality}星` } : {}),
    ...(hpGain !== undefined && hpGain > 0 ? { 回血: hpGain } : {}),
    ...(energyGain !== undefined && energyGain > 0 ? { 回体力: energyGain } : {}),
    ...(entry?.homemade || (item.unitPrice && findCulinaryRecipe(item.id)) ? { 标签: findCulinaryRecipe(item.id)?.slot === "drink" ? "自制饮品" : "自制料理" } : {}),
    ...(med ? { 标签: "温蒂诊所药剂" } : {}),
    ...(buffApplied ? { [buffApplied.slotLabel]: buffApplied.text } : {}),
    ...(combatBuffText && buffApplied?.slotLabel !== "今日作战增益" ? { 今日作战增益: combatBuffText } : {}),
  });
}

function watchTV(ctx:ToolCtx,args:Record<string,unknown>):ToolResult{
  const {world,bot,plan}=ctx;
  if(ctx.chatOnly)return fail(ctx,"生活决策时再看电视");
  const live=liveTV(world,bot);
  if(args.action==="list")return ok(ctx,{正在播放:live?.hint,今日:tvSchedule(world,bot),
    回看:showsFor(world).map(e=>({episode:e.id,栏目:channels[e.channel],标题:e.title,简介:e.preview,已看:bot.knowledge.has("tv:"+e.id)}))});
  if(args.action!==undefined && !["watch","replay","join"].includes(String(args.action)))return fail(ctx,"请选择 list、watch 、replay 或 join");
  const join=args.action==="join";
  if(join&&!live)return fail(ctx,"现在没人看电视，可自行选台");
  const show=join?live?.show:episode(world,bot,args);
  if(!show)return fail(ctx,"尚未播出或找不到节目","watch_tv(action=list) 查看今日节目和回看编号");
  const fullDuration=join?1:show.channel==="weather"?1:show.channel==="nature"?Number(args.minutes??30):10;
  if(!Number.isSafeInteger(fullDuration)||fullDuration<1||fullDuration>120)return fail(ctx,"自然放映室可选1–120分钟");
  const meal=args.food??args.item;
  if(meal!==undefined && (typeof meal!=="string"||!meal.trim()||findWendyMedicine(meal)))return fail(ctx,"请填要边看边吃的食物或饮品");

  const bookings=[...world.bots.values()].flatMap(b=>[
    ...world.queue.flatMap(e=>e.type==="action_done"&&e.bot===b.id?[e.action]:[]),
    ...(world.planFor(b.id)?.actions??[]) ]).filter(a=>playing(a));
  const choices=[7,6,8].flatMap(x=>{
    const end:Position={map:"house",x,y:3};
    const walk=prepareWalk(bot.position,end,world);
    if(!walk)return [];
    const speed=activeBotBuffs(bot,world.day).totals.moveSpeedPct;
    const start=plan.cursor+(walk.minutes && speed>0 ? Math.max(1,Math.round(walk.minutes*(1-speed))):walk.minutes);
    const duration=join?live!.until-start:fullDuration;
    if(duration<1)return [];
    const minutes=Math.max(duration,meal?TIME_COST.eat:0);
    if(bookings.some(a=>a.startedAt<start+minutes && a.until>start &&
       (a.args?.seatX===x|| (start<Number(a.args?.tvUntil)&&a.startedAt<start+duration&&playing(a)?.id!==show.id))))return [];
    return [{x,walk,start,end,minutes,duration}];
  });
  if(join)choices.sort((a,b)=>a.start-b.start);
  if(!choices.length)return fail(ctx,join?"沙发已满或赶不上本期节目了":"电视或沙发正在使用，暂时不能换台，稍后再试");
  const {x,walk,start,end,minutes,duration}=choices[0]!;
  const total=start-plan.cursor+minutes;
  if(!plan.hasBudget(total))return fail(ctx,"走到农舍再看电视需要"+total+"分钟，本轮时间不足");
  const warning=agendaWarning(ctx,total,end);
  if(warning)return warning;
  // Validate and reserve a real meal before committing the walk. Food costs and buffs
  // are identical to eat; the first five minutes overlap the programme.
  const takeSeat=()=>commitWalk(ctx,walk,"tv_sofa","走到农舍电视前");
  let eat:Action|undefined;
  if(typeof meal==="string"){
    const dining=new ActionPlan(start,TIME_COST.eat);
    const result=toolEat({...ctx,plan:dining},{item:meal},takeSeat);
    if(!result.ok)return result;
    eat=dining.actions[0]!;
  }else takeSeat();
  const tv={broadcast:show,tvStart:start,tvUntil:start+duration,seatX:x,tvJoin:join?live!.names:undefined};
  if(eat){
    const action=plan.push({type:"eat",minutes:TIME_COST.eat,target:eat.target,args:{...eat.args,...tv},
      desc:"边看《"+show.title+"》边吃"+eat.target});
    action.position={...end};
  }
  if(plan.cursor<start+duration){
    const action=plan.push({type:"idle",target:"television",minutes:start+duration-plan.cursor,args:tv,desc:join?"和"+live!.names+"一起看《"+show.title+"》":"看电视 · "+show.title});
    action.position={...end};
  }
  return ok(ctx,{scheduled:true,节目:show.title,观看分钟:duration,同时进食:eat?.target,播完:formatClock(start+duration),说明:"看完后再回想节目内容"});
}

function shopProduct(shop: ItemShop, name: string) {
  if (shop === "shop_general" && name.trim() === "鱼饵") name = "通用鱼饵";
  return shopMenu(shop).find((entry) => matchesItemName(itemStack(entry, 1), name));
}

function seedHarvestInfo(crop: import("../data/game-data.ts").CropDef) {
  const repeat = crop.regrowDays ? `此后每${crop.regrowDays}天复收` : "一次性收获";
  return `基础首收${crop.growDays}天，${repeat}；每格每茬基础产量${crop.name}×${crop.harvestQuantity.min}，基础售价${crop.cropSellPrice} G/个`;
}

function productMenu(shop: ItemShop) {
  return shopMenu(shop).map(({ id, name, buyPrice, hungerGain, energyGain }) => ({
    id, 名称: name, 价格: `${buyPrice} G`, ...(hungerGain === undefined ? {} : { 饱腹: hungerGain }),
    ...(energyGain === undefined ? {} : { 体力: energyGain }),
  }));
}

// ============================================================
// shop —— 买卖
// ============================================================

export function toolShop(
  ctx: ToolCtx,
  args: { action?: string; item?: string; count?: number },
): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "").toLowerCase();
  const itemName = String(args.item ?? "");
  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count)) return fail(ctx, "数量无效", "填一个正常的商品数量");

  if (action !== "buy" && action !== "sell") {
    return fail(ctx, "action 只能是 buy 或 sell", "买东西写 buy，卖东西写 sell");
  }
  if (!itemName) return fail(ctx, "没说买/卖什么", "举个例子：土豆种子");

  const closed = shopClosedInfo("shop_general", world.day);
  if (closed) {
    return fail(
      ctx,
      `${closed.name}今日（${closed.weekdayLabel}）休息：${closed.reason}`,
      `明天${closed.nextOpenWeekdayLabel}恢复营业${isWeekend(world.day) ? "；周末可去广场「周末集市」" : ""}`,
    );
  }

  if (!plan.hasBudget(TIME_COST.shop)) return fail(ctx, "时间不够做这笔买卖", "下一轮再来");

  if (action === "buy") {
    if (isBackpackUpgradeQuery(itemName)) {
      return buyBackpackUpgrade(ctx, undefined, () => undefined, itemName);
    }
    const pantryPack = findPantryPack(itemName);
    if (pantryPack) {
      const price = pantryPack.packPrice * count;
      if (bot.wallet < price) {
        return fail(ctx, `钱不够：${pantryPack.packName}×${count} 要 ${price} G，你只有 ${bot.wallet} G`);
      }
      bot.wallet -= price;
      const portions = pantryPack.packPortions * count;
      addPantrySeasoning(world.farm, pantryPack.id, portions, 0);
      plan.push({
        type: "shop",
        minutes: TIME_COST.shop,
        args: { action: "buy", item: pantryPack.packName, count, price },
        desc: `买了 ${pantryPack.packName}×${count}（+${portions}份入灶台，${price}G）`,
      });
      return ok(ctx, {
        买了: `${pantryPack.packName}×${count}`,
        入了灶台调料槽: `${pantryPack.name} +${portions} 份`,
        花了: `${price} G`,
        当前调料槽: formatPantrySummary(world.farm.pantry),
      });
    }
    const product = shopProduct("shop_general", itemName);
    if (product) {
      const price = product.buyPrice * count;
      if (bot.wallet < price) {
        return fail(
          ctx,
          `钱不够：${product.name}×${count} 要 ${price} G，你只有 ${bot.wallet} G`,
          "少买几个，或者先卖点东西",
        );
      }
      if (!addToBag(bot, itemStack(product, count))) {
        return fail(ctx, "背包满了", "先卖点东西腾地方");
      }
      bot.wallet -= price;
      plan.push({
        type: "shop",
        minutes: TIME_COST.shop,
        args: { action: "buy", item: product.name, count, price },
        desc: `买了 ${product.name}×${count}（${price}G）`,
      });
      return ok(ctx, { 买了: `${product.name}×${count}`, 花了: `${price} G` });
    }

    // 不是食物就是种子
    const crop = cropBySeedName(itemName) ?? cropByName(itemName);
    if (!crop) {
      return fail(ctx, `店里没有卖「${itemName}」`, "用 visit 到麦金百货 browse 查看种子、食品和鱼饵");
    }
    const price = cheapestSeedPrice(crop) * count;
    if (bot.wallet < price) {
      return fail(
        ctx,
        `钱不够：${crop.seedName}×${count} 要 ${price} G，你只有 ${bot.wallet} G`,
        "少买几个，或者先卖点东西",
      );
    }
    if (!addToBag(bot, { id: crop.id, name: crop.seedName, count, kind: "seed" })) {
      return fail(ctx, "背包满了", "先卖点东西腾地方");
    }
    bot.wallet -= price;
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      args: { action: "buy", item: crop.seedName, count, price },
      desc: `买了 ${crop.seedName}×${count}（${price}G）`,
    });
    return ok(ctx, { 买了: `${crop.seedName}×${count}`, 花了: `${price} G`, 今日露天播种: harvestForecast(world,crop.id) });
  }

  // sell
  const allItems = bagStacks(bot, itemName);
  const items = allItems.filter((it) => !it.nonSellable);
  if (!items[0] && allItems[0]?.nonSellable) {
    if (allItems[0].id.startsWith("keepsake_")) return fail(ctx, "这是朋友送的纪念品，不能出售");
    return fail(ctx, `「${itemDisplayName(allItems[0])}」带有玛茜特价自用标记，不可出售`, "可用于食用、送礼或农舍烹饪");
  }
  if (!items[0] || stackCount(items) < count) {
    return fail(ctx, `背包里可出售的「${itemName}」不够 ${count} 个`, "看看背包数量");
  }
  const income = saleTotal(items, count);

  const name = itemDisplayName(items[0]);
  removeFromBag(bot, items, count);
  bot.wallet += income;

  plan.push({
    type: "shop",
    minutes: TIME_COST.shop,
    args: { action: "sell", item: name, count, income },
    desc: `卖了 ${name}×${count}（${income}G）`,
  });

  return ok(ctx, { 卖了: `${name}×${count}`, 收入: `${income} G` });
}

// ============================================================
// visit —— 进店办事
//
// 这是城镇的核心交互。模型说「去杂货店买种子」，
// 走到门口，再按店铺功能分派。
//
// 为什么要单独一个工具而不是让 shop 自动找最近的店：
//   模型需要知道「我进了哪家店」，这样它能学到「这家是面包房」。
//   城镇的存在感来自这种具体的空间记忆。
// ============================================================

type VisitArgs = { max_gold?: number; memo?: string; site_map?:string; building_id?:string; recipient?:string; slot?:string; place?: string; action?: string; item?: string; count?: number; items?: Array<{ item: string; count?: number }>; gold?: number; floor?: number; text?: string; notice_id?: string; activity_id?: string; solo_ok?: boolean; confirm?: boolean; teacher?: string; hairStyle?: string; hairColor?: string; x?: number; y?: number };

type CounterOffer = {
  id: string; bot: Bot; at: number; shop: ItemShop | "marnie_ranch"; seller: string;
  item: string; count: number; total: number;
};
// Quotes belong to one resident's current plan, never to the shared shop or save.
const counterOffers = new WeakMap<ActionPlan, CounterOffer>();
// Each rehearsal step clones both the plan and its resident. Preserve only their own live offer.
export function copyCounterOffer(from: ToolCtx, to: ToolCtx) {
  const failure = cookFailures.get(from.plan);
  if (failure) cookFailures.set(to.plan,failure);
  const offer = counterOffers.get(from.plan);
  if (offer?.bot === from.bot && from.bot.id === to.bot.id)
    counterOffers.set(to.plan, {...offer, bot:to.bot});
}

export function currentCounterOffer(plan: ActionPlan) {
  const offer = counterOffers.get(plan);
  if (!offer) return;
  const {bot, id, ...terms} = offer;
  return {id, terms};
}

function merchantDesk({ world, bot }: ToolCtx, seller: string) {
  const place = seller === MARNIE_NPC_ID ? "marnie_ranch" :
    Object.keys(SHOP_OWNER_NPCS).find(id => id !== "shop_watermill" && SHOP_OWNER_NPCS[id].includes(seller));
  if (!place) return;
  const closed = shopClosedInfo(place, world.day);
  if (closed) return { place, info: closed.name + "今日休息，改天再来。", closed: true };
  const price = (base: number) => discountedPrice(base, npcFriendshipDiscount(world, bot, [seller]).multiplier);
  let info = "普通商品可以直接选购。";
  switch (place) {
    case "shop_blacksmith":
      info = "工具升级：" + TOOL_IDS.map(id => {
        const r = UPGRADE_RECIPES.find(r => r.from === toolLevel(bot, id));
        return TOOL_NAMES[id] + (r ? "升至" + r.to + "级需" + r.price + "G及" + r.ore + "×" + r.count : "已满级");
      }).join("；") + "。装备锻造另查柜台配方。" + nextToolNeeds(world, bot).join("；");
      break;
    case "shop_carpenter":
      info = "选址与升级条件到柜台确认。工程费用：" + FARM_PROJECTS.map(p =>
        p.name + " " + projectCost({ ...p, price: price(p.price) })).join("；");
      break;
    case "shop_clinic":
      info = "看诊" + price(50) + "G恢复40健康。代配明早寄到，今日还能配" + wendyDailyRemaining(world) + "份：" +
        WENDY_MEDICINES.map(m => m.name + " " + m.desc + " 每份" + price(m.fee) + "G及" + formatMedicineIngredients(m)).join("；");
      break;
    case "shop_flower": info = "四季花种和果树苗常备。换发型、委托做衣服请到语花办理。"; break;
    case "marnie_ranch":
      info = RANCH_CATALOG.map(e => e.name + (e.id !== "hay" && e.housing ? "需" + requiredHousingLevel(e.id) + "级" + housingLabel(e.housing) : "存入料仓")).join("；");
      break;
    case "watermill": info = "鱼笼改造与自动化产线可在瓦特工坊查条件。"; break;
  }
  return { place, info, closed: false };
}

function counterMenu(ctx: ToolCtx, seller: string) {
  const { world, bot, plan } = ctx;
  const shop = seller === MARNIE_NPC_ID ? "marnie_ranch" :
    (["shop_general", "shop_tavern", "shop_flower"] as const).find(id => SHOP_OWNER_NPCS[id].includes(seller));
  if (!shop || bot.position.map !== (shop === "marnie_ranch" ? "in_house_west_2" : "in_" + shop) || shopClosedInfo(shop, world.day)) return;
  const npc = world.npcs.get(seller);
  if (!npc || npc.away || npcPose(projectNpc(world, npc, plan.cursor), plan.cursor).map !== bot.position.map) return;
  if (shop === "marnie_ranch") {
    const products = [...RANCH_CATALOG.map(p => ({ name: p.name, basePrice: ranchCatalogBasePrice(p, world.day) })), { name: FODDER_GRASS_DEF.seedName, basePrice: FODDER_GRASS_DEF.buyPrice }]
      .map(p => ({ name: p.name, price: ranchUnitPrice(p.basePrice, npc.friendship[bot.id] ?? 0) }));
    return { shop, products, multiplier: 1 } as const;
  }
  const products = shopMenu(shop).map(p => ({ name: p.name, price: p.buyPrice }));
  if (shop === "shop_flower") {
    for (const c of crops()) if (c.category === "flower") products.push({ name: c.seedName, price: cheapestSeedPrice(c) });
    for (const t of FRUIT_TREE_DEFS) products.push({ name: t.saplingName, price: t.saplingPrice });
  }
  if (seller === "npc_01") {
    for (const crop of crops()) {
      if (crop.category !== "flower" && crop.seasons.includes(world.season))
        products.push({ name: crop.seedName, price: cheapestSeedPrice(crop) });
    }
  }
  const { multiplier } = npcFriendshipDiscount(world, bot, SHOP_OWNER_NPCS[shop]);
  return { shop, products, multiplier };
}

import { designs, quoteHeritage, finishHeritage, heritageList, springHint, springOpen, type HeritageOrder } from "../core/heritage.ts";
export function toolVisit(ctx: ToolCtx, args: VisitArgs & { quote?: string }): ToolResult {
  if(args.max_gold!==undefined && (!Number.isSafeInteger(args.max_gold)||args.max_gold<0||args.action!=="buy"||
      !Array.isArray(args.items)||!args.items.length||args.quote))
    return fail(ctx,"max_gold 仅用于批量采购，填非负整数金币");
  if(args.action==="buy" && Array.isArray(args.items) && (args.items.length>12||
    args.items.some(i=>!i?.item?.trim?.()||!Number.isSafeInteger(i.count??1)||(i.count??1)<1)))
    return fail(ctx,"采购清单最多 12 项，每项需要商品名和正整数数量；整单未购买");
  if (args.quote !== undefined) {
    const offer = counterOffers.get(ctx.plan);
    if (!offer || offer.bot !== ctx.bot || offer.id !== args.quote || offer.at !== ctx.plan.cursor ||
        args.action !== "buy" || args.place !== offer.shop || args.items !== undefined ||
        (args.item !== undefined && args.item !== offer.item) || (args.count !== undefined && args.count !== offer.count))
      return fail(ctx, "这份报价已失效或与购买内容不符，请重新询价。");
    const menu = counterMenu(ctx, offer.seller);
    const product = menu?.products.find(p => p.name === offer.item);
    if (!menu || !product || discountedPrice(product.price * offer.count, menu.multiplier) !== offer.total)
      return fail(ctx, "店员不在柜台或价格已变，请重新询价。");
    args = { place: offer.shop, action: "buy", item: offer.item, count: offer.count };
  }
  const { cursor, actions } = ctx.plan;
  const firstAction = actions.length;
  const result = visit(ctx, args);
  if (result.ok) counterOffers.delete(ctx.plan);
  if (result.ok && !("附近居民" in result)) {
    const arrival = actions[firstAction];
    const at = arrival?.type === "go" ? arrival.until : cursor;
    result.附近居民 = arrivalResidents(ctx, at);
    const greeting = autoGreetNearbyNpc(ctx.world, ctx.bot, at, arrival?.type === "go" ? arrival : actions[firstAction - 1]);
    if (greeting) result.主动打招呼 = greeting;
  }
  return result;
}

function matchDealItem(deals: readonly MarketDealItem[], query: string): MarketDealItem | undefined {
  const key = itemNameKey(query);
  if (!key) return undefined;
  return deals.find((d) =>
    itemNameKey(d.id) === key ||
    itemNameKey(d.name) === key ||
    (d.aliases?.some((a) => itemNameKey(a) === key) ?? false));
}

function visitWeekendMarket(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  if (!isWeekend(world.day)) {
    return fail(ctx, "周末广场集市仅在每周六、周日 09:00–17:00 开放", "平时请到各常驻商店购物或出货");
  }
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "browse" ? 5 : TIME_COST.shop;
  const walk = prepareWalk(bot.position, WEEKEND_MARKET_POS);
  if (!walk) return fail(ctx, "走不到海湾镇广场周末集市");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `走过去再逛集市要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  const arriveMinute = (plan.cursor + walk.minutes) % MINUTES_PER_DAY;
  if (!isWeekendMarketOpen(world.day, arriveMinute)) {
    return fail(
      ctx,
      `周末广场集市营业时间为 ${formatClock(WEEKEND_MARKET_HOURS.from)}–${formatClock(WEEKEND_MARKET_HOURS.to)}（预计到达 ${formatClock(arriveMinute)} 不在营业时段）`,
      "请在周六、周日 09:00–17:00 前往",
    );
  }
  const arrive = () => commitWalk(ctx, walk, "weekend_market", "走到海湾镇广场周末集市");
  const deals = weekendMarketDeals(world.day, world.season);

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "weekend_market",
      args: { action: "browse" },
      desc: "在周末广场集市查看特惠摊位",
    });
    return ok(ctx, {
      在: "周末广场集市",
      营业时间: `${formatClock(WEEKEND_MARKET_HOURS.from)}–${formatClock(WEEKEND_MARKET_HOURS.to)}`,
      摊主吆喝: WEEKEND_MARKET_STALL_BARKERS,
      特惠商品: deals.map((d) => ({
        名称: d.name,
        特惠价: `${d.price} G`,
        ...(d.originalPrice ? { 原价: `${d.originalPrice} G` } : {}),
        说明: d.tag,
      })),
      收购加成: `作物、鱼获与食品/加工品按 ${Math.round((WEEKEND_MARKET_SELL_BONUS - 1) * 100)}% 溢价收购`,
    });
  }

  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count)) return fail(ctx, "数量无效", "填一个正常的商品数量");
  const itemName = String(args.item ?? "").trim();

  if (action === "sell") {
    if (!itemName) return fail(ctx, "没说卖什么", "看看背包里的作物、鱼获或加工食品");
    const stacks = bagStacks(bot, itemName);
    const items = stacks.filter(i => !i.nonSellable);
    if (!items.length && stacks.length) return fail(ctx, "这件物品不能在集市出售");
    if (!items[0] || stackCount(items) < count) {
      return fail(ctx, `背包里「${itemName}」不够 ${count} 个`, "看看背包数量");
    }
    const baseTotal = saleTotal(items, count);
    const income = saleTotal(items, count, true);
    const name = itemDisplayName(items[0]);
    arrive();
    removeFromBag(bot, items, count);
    bot.wallet += income;
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "weekend_market",
      args: { action: "sell", item: name, count, income },
      desc: `在周末集市卖了 ${name}×${count}（${income}G）`,
    });
    return ok(ctx, {
      在: "周末广场集市",
      卖了: `${name}×${count}`,
      收入: `${income} G`,
      ...(income > baseTotal ? { 集市溢价: `总价 ${baseTotal} → ${income} G（+15%）` } : {}),
    });
  }

  if (action === "buy") {
    const batch = Array.isArray(args.items) && args.items.length > 0
      ? args.items
      : itemName
        ? [{ item: itemName, count }]
        : [];
    if (!batch.length) return fail(ctx, "没说买什么", "先用 browse 看周末集市特惠商品");
    const planned: Array<{ deal: typeof deals[number]; count: number; item: Item; price: number }> = [];
    let totalPrice = 0;
    for (const req of batch) {
      const reqName = String(req?.item ?? "").trim();
      const reqCount = Math.max(1, Math.floor(Number(req?.count ?? 1)));
      if (!reqName || !Number.isSafeInteger(reqCount)) {
        return fail(ctx, "商品名称或数量无效", "先用 browse 看周末集市特惠商品");
      }
      const deal = matchDealItem(deals, reqName);
      if (!deal) return fail(ctx, `本周集市没有「${reqName}」`, `本周特惠：${deals.map((d) => d.name).join("、")}`);
      const item: Item = { id: deal.id, name: deal.name, kind: deal.kind, count: reqCount };
      const price = deal.price * reqCount;
      totalPrice += price;
      planned.push({ deal, count: reqCount, item, price });
    }
    if(args.max_gold!==undefined && totalPrice>args.max_gold)return fail(ctx,`合计 ${totalPrice} G，超出预算 ${args.max_gold} G，整单未购买`);
    if (bot.wallet < totalPrice) {
      return fail(ctx, `钱不够：本次采购共需 ${totalPrice} G，你只有 ${bot.wallet} G`);
    }
    if (!canAddItemsToBag(bot, planned.map((p) => p.item))) {
      return fail(ctx, "背包满了", "先卖点东西或存进储物箱腾出空间");
    }
    arrive();
    for (const p of planned) addToBag(bot, p.item);
    bot.wallet -= totalPrice;
    const summary = planned.map((p) => `${p.deal.name}×${p.count}`).join("、");
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "weekend_market",
      args: { action: "buy", item: summary, count: planned.reduce((s, p) => s + p.count, 0), price: totalPrice },
      desc: `在周末集市买了 ${summary}（${totalPrice}G）`,
    });
    return ok(ctx, { 在: "周末广场集市", 买了: summary, 花了: `${totalPrice} G` });
  }

  return fail(ctx, "周末广场集市支持 browse 查看、buy 买特惠品、sell 溢价出售");
}

function visitFestival(
  ctx: ToolCtx,
  matchedFest: FestivalDef | undefined,
  genericFest: boolean,
  args: VisitArgs,
): ToolResult {
  const { bot, world, plan } = ctx;
  const festToday = festivalForDay(world.day, world.townProfile?.initialSeason);
  if (matchedFest && festToday?.id !== matchedFest.id) {
    return fail(
      ctx,
      `今天不是${matchedFest.name}举办日（${calendarSeasonLabel(matchedFest.season)}季第 ${matchedFest.dayInSeason} 天举办）`,
      festToday ? `今天正在举办「${festToday.name}」` : "可在临近每季第 14 天时再来参加",
    );
  }
  if (!festToday) {
    const up = upcomingFestival(world.day, 28, world.townProfile?.initialSeason);
    return fail(
      ctx,
      "今天小镇没有节日庆典",
      up ? `下一个节日是 ${up.daysUntil} 天后的「${up.festival.name}」（${calendarSeasonLabel(up.festival.season)}季第 ${up.festival.dayInSeason} 天）` : undefined,
    );
  }

  const fest = festToday;
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "gather" || action === "join"
    ? 30
    : action === "contribute"
      ? 15
      : action === "browse" || action === "read"
        ? 5
        : TIME_COST.shop;

  const walk = prepareWalk(bot.position, fest.position);
  if (!walk) return fail(ctx, `走不到${fest.name}会场（${fest.placeName}）`);
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `前往${fest.name}再参与要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  const arriveMinute = (plan.cursor + walk.minutes) % MINUTES_PER_DAY;
  if (!isFestivalActive(world.day, arriveMinute, world.townProfile?.initialSeason)) {
    const timing = arriveMinute < fest.from ? "尚未开始" : "已经结束";
    return fail(
      ctx,
      `${fest.name}${timing}（活动时段 ${formatClock(fest.from)}–${formatClock(fest.to)} @ ${fest.placeName}）`,
    );
  }

  const arrive = () => commitWalk(ctx, walk, fest.id, `前往${fest.name}（${fest.placeName}）`);
  const deals = festivalStallDeals(fest);
  const partView = getFestivalParticipation(world.festivalParticipation, world.day, fest.id);

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({
      type: "landmark",
      minutes: workMinutes,
      target: fest.id,
      args: { action: "browse" },
      desc: `参观了${fest.name}`,
    });
    return ok(ctx, {
      节日: fest.name,
      主题: fest.theme,
      会场: fest.placeName,
      活动时段: `${formatClock(fest.from)}–${formatClock(fest.to)}`,
      已参加庆典: partView.attended.includes(bot.id),
      已献礼参展: partView.contributed.includes(bot.id),
      限定摊位: deals.map((d) => ({ 名称: d.name, 价格: `${d.price} G`, 说明: d.tag })),
      可提交献礼: fest.acceptedHint,
      提示: "可用 action='gather' 参加庆典，action='buy' 买限定摊位，action='contribute' 提交节日献礼/丰收评比",
    });
  }

  if (action === "buy") {
    const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
    if (!Number.isSafeInteger(count)) return fail(ctx, "数量无效", "填一个正常的商品数量");
    const itemName = String(args.item ?? "").trim();
    if (!itemName) return fail(ctx, "没说买什么", `摊位商品：${deals.map((d) => d.name).join("、")}`);
    const deal = matchDealItem(deals, itemName);
    if (!deal) return fail(ctx, `${fest.name}摊位没有「${itemName}」`, `可选：${deals.map((d) => d.name).join("、")}`);
    const item = { id: deal.id, name: deal.name, kind: deal.kind, count };
    const price = deal.price * count;
    if (bot.wallet < price) return fail(ctx, `钱不够：${deal.name}×${count} 要 ${price} G，你只有 ${bot.wallet} G`);
    if (!canAddToBag(bot, item)) return fail(ctx, "背包满了", "先腾出一格空间");
    arrive();
    addToBag(bot, item);
    bot.wallet -= price;
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: fest.id,
      args: { action: "buy", item: deal.name, count, price },
      desc: `在${fest.name}摊位买了 ${deal.name}×${count}（${price}G）`,
    });
    return ok(ctx, { 在: fest.name, 买了: `${deal.name}×${count}`, 花了: `${price} G` });
  }

  if (action === "gather" || action === "join") {
    if (partView.attended.includes(bot.id)) {
      return fail(ctx, `你今天已经参加过${fest.name}了`, "每位居民同一届节日只能领取一次庆典参与奖励");
    }
    const gift = festivalGiftItem(fest.attendRewards.giftItemId);
    if (gift && !canAddToBag(bot, gift)) return fail(ctx, "背包装不下节日赠礼", "先整理背包再来，参与奖励仍会保留");
    const part = ensureFestivalParticipation(world.festivalParticipation, world.day, fest.id);
    arrive();
    part.attended.push(bot.id);
    bot.energy = Math.min(100, bot.energy + fest.attendRewards.energy);
    bot.hunger = Math.min(100, bot.hunger + fest.attendRewards.hunger);
    if (fest.attendRewards.hp > 0) bot.hp = Math.min(100, bot.hp + fest.attendRewards.hp);
    const festMult = isProjectCompleted(world, "rebuild_clock_plaza") ? 2 : 1;
    const friendGain = fest.attendRewards.friendshipBonus * festMult;
    const boosted = boostFestivalFriendship(world, bot, friendGain);
    const giftText = gift ? `${gift.name}×${gift.count}` : "";
    if (gift) addToBag(bot, gift);
    const text = `参加了${fest.name}：${fest.attendRewards.desc}${giftText ? `，获赠 ${giftText}` : ""}`;
    remember(bot, plan.cursor + workMinutes, text, 7);
    world.log("narration", text, bot.name);
    world.pushEvent({ type: "festival_attend", category: "emotion", baseScore: 30, bot: bot.name, text });
    plan.push({
      type: "landmark",
      minutes: workMinutes,
      target: fest.id,
      args: { action: "gather" },
      desc: `在${fest.name}参加庆典`,
    });
    const festCopy = FESTIVAL_ATTEND_COPY[fest.id];
    return ok(ctx, {
      节日: fest.name,
      经历: fest.attendRewards.desc,
      ...(festCopy ? { 现场氛围: festCopy.atmosphere, 镇民欢呼: festCopy.cheer } : {}),
      状态恢复: `体力 +${fest.attendRewards.energy}、饱腹 +${fest.attendRewards.hunger}${fest.attendRewards.hp > 0 ? `、生命 +${fest.attendRewards.hp}` : ""}`,
      镇民好感: `${boosted.length} 位在镇居民好感 +${friendGain}`,
      ...(giftText ? { 节日赠礼: giftText } : {}),
    });
  }

  if (action === "contribute") {
    const part = ensureFestivalParticipation(world.festivalParticipation, world.day, fest.id);
    if (part.contributed.includes(bot.id)) {
      return fail(ctx, `你今天已经在${fest.name}献礼/参展过了`, "每届节日只能提交一次");
    }
    const itemName = String(args.item ?? "").trim();
    if (!itemName) return fail(ctx, "请指定要提交的物品", `可提交：${fest.acceptedHint}`);
    const stacks = bagStacks(bot, itemName);
    if (!stacks[0] || stackCount(stacks) < 1) return fail(ctx, `背包里没有「${itemName}」`);
    const sample = stacks[0];
    if (!fest.acceptedKinds.includes(sample.kind)) {
      return fail(ctx, `${fest.name}不接收「${itemDisplayName(sample)}」`, `可提交：${fest.acceptedHint}`);
    }
    arrive();
    part.contributed.push(bot.id);
    const displayName = itemDisplayName(sample);
    const submittedItem: Item = { ...sample, name: displayName, count: 1 };
    removeFromBag(bot, stacks, 1);
    const festMult = isProjectCompleted(world, "rebuild_clock_plaza") ? 2 : 1;

    if (fest.isHarvestContest) {
      const judge = judgeHarvestExhibit(submittedItem, itemSellPrice(submittedItem));
      const prizeGold = judge.prizeGold * festMult;
      const friendGain = judge.friendshipBonus * festMult;
      bot.wallet += prizeGold;
      const boosted = boostFestivalFriendship(world, bot, friendGain);
      const text = `在${fest.name}提交 ${displayName} 参展，获得${judge.tierName}与奖金 ${prizeGold} G`;
      remember(bot, plan.cursor + workMinutes, text, 8);
      world.log("narration", text, bot.name);
      world.pushEvent({ type: "festival_contest", category: "milestone", baseScore: 35, bot: bot.name, text });
      plan.push({
        type: "landmark",
        minutes: workMinutes,
        target: fest.id,
        args: { action: "contribute", item: displayName, prize: prizeGold },
        desc: text,
      });
      return ok(ctx, {
        节日: fest.name,
        参展品: displayName,
        评比结果: judge.tierName,
        奖金: `${prizeGold} G`,
        镇民好感: `${boosted.length} 位在镇居民好感 +${friendGain}`,
      });
    }

    const rewardGold = 50 * festMult;
    const friendGain = 6 * festMult;
    bot.wallet += rewardGold;
    const boosted = boostFestivalFriendship(world, bot, friendGain);
    const text = `向${fest.name}献上了 ${displayName}，获颁谢礼 ${rewardGold} G 并与大家相谈甚欢`;
    remember(bot, plan.cursor + workMinutes, text, 7);
    world.log("narration", text, bot.name);
    world.pushEvent({ type: "festival_contribute", category: "emotion", baseScore: 28, bot: bot.name, text });
    plan.push({
      type: "landmark",
      minutes: workMinutes,
      target: fest.id,
      args: { action: "contribute", item: displayName, rewardGold },
      desc: `向${fest.name}献上 ${displayName}`,
    });
    return ok(ctx, {
      节日: fest.name,
      献礼: displayName,
      谢礼: `${rewardGold} G`,
      镇民好感: `${boosted.length} 位在镇居民好感 +${friendGain}`,
    });
  }

  return fail(ctx, `${fest.name}支持 browse、buy、gather 或 contribute`, genericFest ? "先用 browse 查看节日介绍与摊位" : undefined);
}

function visitMarnieRanch(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "browse" || action === "read" ? 5 : TIME_COST.shop;
  const walk = prepareWalk(bot.position, interiorGuest(INTERIORS.in_house_west_2));
  if (!walk) return fail(ctx, "走不到玛茜牧场");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `走到玛茜牧场再办事要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  const marnie = world.npcs.get(MARNIE_NPC_ID);
  const friendship = marnie?.friendship[bot.id] ?? 0;
  const discounted = friendship >= RANCH_PRICE_DISCOUNT_FRIENDSHIP;
  const arrive = () => commitWalk(ctx, walk, "marnie_ranch", "走到玛茜牧场");

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "marnie_ranch",
      args: { action: "browse" },
      desc: "在玛茜牧场查看牧草与幼崽价格",
    });
    const recalled = livestockKnowledgeRecall(world, bot);
    return ok(ctx, {
      在: "玛茜牧场（海克与玛茜家）",
      玛茜好感: friendship,
      好感折扣: discounted ? "已享亲友 9 折优惠" : `好感达 ${RANCH_PRICE_DISCOUNT_FRIENDSHIP} 可享 9 折`,
      商品: RANCH_CATALOG.map((item) => {
        const basePrice = ranchCatalogBasePrice(item, world.day);
        return {
          id: item.id,
          名称: item.name,
          价格: `${ranchUnitPrice(basePrice, friendship)} G`,
          ...(discounted ? { 原价: `${basePrice} G` } : {}),
          ...(item.id === "hay" && world.day <= 56 ? { 季节阶梯价: "第 1 季 6 G、第 2 季 8 G、第 3 季起 10 G" } : {}),
          说明: item.desc,
        };
      }),
      自种牧草: {
        id: FODDER_GRASS_DEF.id,
        名称: FODDER_GRASS_DEF.seedName,
        价格: `${ranchUnitPrice(FODDER_GRASS_DEF.buyPrice, friendship)} G`,
        说明: "种在农田 2 天长成，一格收 4 份牧草（可吃肥料和研究星级）",
      },
      每日鲜蛋奶: MARNIE_DAILY_DAIRY.map((d) => {
        const { price, discounted: halfOff } = marnieDailyDairyPrice(d, world.day);
        return {
          id: d.id,
          名称: d.name,
          价格: `${price} G`,
          ...(halfOff ? { 新手特惠: `开局前 ${MARNIE_DAIRY_DISCOUNT_DAYS} 天五折（原价 ${d.basePrice} G）` } : {}),
          今日剩余: `${marnieDailyRemaining(world, d.id)}/${MARNIE_DAILY_DAIRY_LIMIT}`,
          说明: "每日限购，带自用标记不可出售，可用于食用、送礼或烹饪",
        };
      }),
      每日限量织物: {
        今日剩余总限额: `${marnieDailyClothRemaining(world)}/${MARNIE_DAILY_CLOTH_LIMIT} 块`,
        可选布料: MARNIE_DAILY_CLOTHS.map((c) => ({
          id: c.id,
          名称: c.name,
          价格: `${c.price} G`,
          说明: "可用于衣柜永久解锁新服饰或投入大工程",
        })),
      },
      农场畜牧: livestockSummary(world),
      ...(recalled.length ? { 学过的畜牧知识: recalled.join("；") } : {}),
    });
  }

  if (action !== "buy") {
    return fail(ctx, "玛茜牧场支持 browse 查看与 buy 购买牧草、小母鸡、小奶牛、牧草种子");
  }

  const rawItem = itemNameKey(String(args.item ?? ""));
  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count) || count < 1) return fail(ctx, "数量无效", "填正整数数量");

  if (["牧草种子", "fodder_grass", "fodder_seed", "grass_seed"].includes(rawItem)) {
    const seedPrice = ranchUnitPrice(FODDER_GRASS_DEF.buyPrice, friendship) * count;
    if (bot.wallet < seedPrice) {
      return fail(ctx, `钱不够：${FODDER_GRASS_DEF.seedName}×${count} 需要 ${seedPrice} G，你只有 ${bot.wallet} G`);
    }
    const seedItem = itemStack(catalogItem("fodder_grass")!, count);
    if (!canAddToBag(bot, seedItem)) return fail(ctx, "背包满了，放不下牧草种子");
    arrive();
    bot.wallet -= seedPrice;
    addToBag(bot, seedItem);
    boostNpcFriendship(world, MARNIE_NPC_ID, bot, 2);
    plan.push({ type: "shop", minutes: workMinutes, target: "marnie_ranch", args: { action: "buy", item: "fodder_grass", count, price: seedPrice }, desc: `向玛茜买了 ${FODDER_GRASS_DEF.seedName}×${count}（${seedPrice}G）` });
    return ok(ctx, { 在: "玛茜牧场", 买了: `${FODDER_GRASS_DEF.seedName}×${count}`, 花了: `${seedPrice} G` });
  }

  const dairyDef = findMarnieDailyDairy(rawItem);
  if (dairyDef) {
    const left = marnieDailyRemaining(world, dairyDef.id);
    if (left <= 0) {
      return fail(ctx, `今天的${dairyDef.name}已经卖完啦（每日限购 ${MARNIE_DAILY_DAIRY_LIMIT} 份）`, "明天再来或自己养鸡/奶牛产蛋奶");
    }
    if (count > left) {
      return fail(ctx, `今天${dairyDef.name}只剩 ${left} 份可买（每日限购 ${MARNIE_DAILY_DAIRY_LIMIT} 份）`);
    }
    const { price: unitDairyPrice, discounted: halfOff } = marnieDailyDairyPrice(dairyDef, world.day);
    const totalDairyPrice = unitDairyPrice * count;
    if (bot.wallet < totalDairyPrice) {
      return fail(ctx, `钱不够：${dairyDef.name}×${count} 需要 ${totalDairyPrice} G，你只有 ${bot.wallet} G`);
    }
    const dairyItem: Item = { ...itemStack(catalogItem(dairyDef.id)!, count), nonSellable: true };
    if (!canAddToBag(bot, dairyItem)) return fail(ctx, "背包满了，放不下蛋奶");
    arrive();
    bot.wallet -= totalDairyPrice;
    addToBag(bot, dairyItem);
    recordMarnieDailyPurchase(world, dairyDef.id, count);
    boostNpcFriendship(world, MARNIE_NPC_ID, bot, 2);
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "marnie_ranch",
      args: { action: "buy", item: dairyDef.id, count, price: totalDairyPrice, nonSellable: true },
      desc: `向玛茜买了${halfOff ? "特价" : ""}${dairyDef.name}×${count}（${totalDairyPrice}G，自用不可出售）`,
    });
    return ok(ctx, {
      在: "玛茜牧场",
      买了: `${dairyDef.name}×${count}`,
      花了: `${totalDairyPrice} G`,
      ...(halfOff ? { 优惠: `开局前 ${MARNIE_DAIRY_DISCOUNT_DAYS} 天五折` } : {}),
      标签: "自用不可出售（可食用/送礼/烹饪）",
      今日剩余限额: `${marnieDailyRemaining(world, dairyDef.id)}/${MARNIE_DAILY_DAIRY_LIMIT}`,
    });
  }

  const clothDef = findMarnieDailyCloth(rawItem);
  if (clothDef) {
    const left = marnieDailyClothRemaining(world);
    if (left <= 0) {
      return fail(ctx, `今天的限量织物已经卖完啦（每日限购 ${MARNIE_DAILY_CLOTH_LIMIT} 块）`, "明天再来，或用织布机自己织毛呢布/羽绒布");
    }
    if (count > left) {
      return fail(ctx, `今天最多只能再买 ${left} 块织物（每日限购 ${MARNIE_DAILY_CLOTH_LIMIT} 块）`);
    }
    const clothPrice = clothDef.price * count;
    if (bot.wallet < clothPrice) {
      return fail(ctx, `钱不够：${clothDef.name}×${count} 需要 ${clothPrice} G，你只有 ${bot.wallet} G`);
    }
    const clothItem = itemStack(catalogItem(clothDef.id)!, count);
    if (!canAddToBag(bot, clothItem)) return fail(ctx, "背包满了，放不下织物");
    arrive();
    bot.wallet -= clothPrice;
    addToBag(bot, clothItem);
    recordMarnieDailyClothPurchase(world, count);
    boostNpcFriendship(world, MARNIE_NPC_ID, bot, 2);
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "marnie_ranch",
      args: { action: "buy", item: clothDef.id, count, price: clothPrice },
      desc: `向玛茜买了 ${clothDef.name}×${count}（${clothPrice}G）`,
    });
    return ok(ctx, {
      在: "玛茜牧场",
      买了: `${clothDef.name}×${count}`,
      花了: `${clothPrice} G`,
      今日剩余织物限额: `${marnieDailyClothRemaining(world)}/${MARNIE_DAILY_CLOTH_LIMIT}`,
    });
  }

  const entry = RANCH_CATALOG.find((item) =>
    item.id === rawItem || itemNameKey(item.name) === rawItem || item.aliases.some((a) => itemNameKey(a) === rawItem));
  if (!entry) {
    return fail(ctx, "请指定要购买的畜牧商品", `可选：${RANCH_CATALOG.map((e) => e.name).join("、")}、牧草种子`);
  }

  const unitPrice = ranchUnitPrice(ranchCatalogBasePrice(entry, world.day), friendship);
  const price = unitPrice * count;
  if (bot.wallet < price) {
    return fail(ctx, `钱不够：${entry.name}×${count} 需要 ${price} G，你只有 ${bot.wallet} G`);
  }

  if (entry.id === "hay") {
    arrive();
    bot.wallet -= price;
    world.farm.hay = (world.farm.hay ?? 0) + count;
    boostNpcFriendship(world, MARNIE_NPC_ID, bot, 2);
    plan.push({
      type: "shop",
      minutes: workMinutes,
      target: "marnie_ranch",
      args: { action: "buy", item: entry.id, count, price },
      desc: `向玛茜买了 ${entry.name}×${count}（${price}G）`,
    });
    return ok(ctx, {
      在: "玛茜牧场",
      买了: `${entry.name}×${count}`,
      花了: `${price} G`,
      当前牧草: world.farm.hay,
    });
  }

  const housing = entry.housing!;
  const label = housingLabel(housing);
  const curLevel = housingLevel(world, housing);
  const reqLevel = requiredHousingLevel(entry.id);
  if (!hasHousing(world, housing)) {
    return fail(ctx, `农场还没有建造${label}，暂时无法饲养${entry.name}`, `先去木木木匠铺建造${label}`);
  }
  if (reqLevel > 1 && curLevel < reqLevel) {
    return fail(ctx, `饲养${entry.name}需要将${label}升级至 ${reqLevel} 级（大型${label}）`, `先去木木木匠铺升级${label}`);
  }
  const existing = animalsInHousing(world, housing);
  const buildings = livestockBuildingsOf(world, housing);
  const eligibleSlots = buildings.filter(b => (!args.building_id || args.building_id===b.id) && (reqLevel === 1 || b.level >= reqLevel))
    .reduce((sum,b) => sum + (b.level ? b.level * 4 : housing === "coop" ? 2 : 1)
      - existing.filter(a => (a.buildingId ?? buildings[0]?.id) === b.id).length, 0);
  if (eligibleSlots < count) return fail(ctx, `${label}容量不足：适合${entry.name}的空位只有 ${eligibleSlots} 个`);

  arrive();
  bot.wallet -= price;
  const animals = (world.farm.animals ??= []);
  const kind = entry.id;
  let sameKindCount = animals.filter((a) => a.kind === kind).length;
  const addedNames: string[] = [];
  for (let i = 0; i < count; i++) {
    const targetBuilding = pickLivestockBuildingForAnimal(world, kind, args.building_id);
    if (!targetBuilding && livestockBuildingsOf(world, housing).length > 0) {
      if (i === 0) {
        return fail(ctx, `符合 ${reqLevel} 级要求的${label}目前空位不足，放不下 ${count} 只${entry.name}`, `先升级现有${label}或再建一座${label}`);
      }
      break;
    }
    const animal = createFarmAnimal(kind, sameKindCount++, targetBuilding?.id);
    animals.push(animal);
    addedNames.push(animal.name);
  }
  boostNpcFriendship(world, MARNIE_NPC_ID, bot, 2);
  remember(bot, plan.cursor + workMinutes, `从玛茜处领回 ${addedNames.join("、")} 入住${label}`, 6);
  plan.push({
    type: "shop",
    minutes: workMinutes,
    target: "marnie_ranch",
    args: { action: "buy", item: entry.id, count, price },
    desc: `向玛茜买了 ${entry.name}×${count}（${price}G）`,
  });
  return ok(ctx, {
    在: "玛茜牧场",
    买了: `${entry.name}×${count}`,
    入住: `${label}（${addedNames.join("、")}）`,
    牧场提示: RANCH_FEEDBACK.newAnimal,
    花了: `${price} G`,
    玛茜好感: (marnie?.friendship[bot.id] ?? friendship),
  });
}

function visitAnimalHousing(ctx: ToolCtx, rawName: string, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const lower = rawName.toLowerCase();
  const housing: "coop" | "barn" | undefined = COOP_ALIASES.has(lower)
    ? "coop"
    : BARN_ALIASES.has(lower)
      ? "barn"
      : hasHousing(world, "coop")
        ? "coop"
        : hasHousing(world, "barn")
          ? "barn"
          : undefined;
  if (!housing) {
    return fail(ctx, "农场还没有建造鸡舍或牛棚", "先去木木木匠铺建造鸡舍或牛棚");
  }
  const label = housingLabel(housing);
  if (!hasHousing(world, housing)) {
    return fail(ctx, `农场还没有建造${label}`, `先去木木木匠铺建造${label}`);
  }

  const houses = livestockBuildingsOf(world,housing);
  const selected = args.building_id ? houses.find(b=>b.id===args.building_id)
    : houses.find(b => (b.map ?? "farm") === bot.position.map) ?? houses[0];
  if(!selected)return fail(ctx,"找不到对应畜舍",houses.map(b=>b.id).join("、"));
  const pos = housingDoorPos(world, housing, selected.id);
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = 5;
  const walk = prepareWalk(bot.position, pos);
  if (!walk) return fail(ctx, `走不到农场${label}`);
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `走到${label}再照料要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  const arrive = () => commitWalk(ctx, walk, housing, `走到农场${label}`);
  const local = houses.filter(b=>(b.map??"farm")===pos.map && (!args.building_id || b.id===selected.id));
  const list = animalsInHousing(world,housing).filter(a=>local.some(b=>b.id===(a.buildingId??houses[0]?.id)));

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({
      type: "livestock",
      minutes: workMinutes,
      target: housing,
      args: { action: "browse" },
      desc: `查看了农场${label}`,
    });
    const recalled = livestockKnowledgeRecall(world, bot);
    return ok(ctx, {
      在: pos.map==="north_annex"?"北方新田":"主农场",
      畜舍: houses.map(b=>({building_id:b.id,名称:b.name,地图:b.map??"farm",等级:b.level})),
      等级: Math.max(...local.map(b=>b.level)),
      容量: `${list.length}/${local.reduce((n,b)=>n+(b.level?b.level*4:housing==="coop"?2:1),0)}`,
      牧草库存: world.farm.hay ?? 0,
      动物: list.map((a) => ({
        id: a.id,
        name: a.name,
        成年: a.ageDays >= animalAdultDays(a.kind),
        健康值: animalHealth(a),
        今日已喂: a.fedToday,
        今日已抚摸: a.pettedToday,
        ...(a.readyProduce ? { 待收取: `${a.readyProduce.name}×${a.readyProduce.count}` } : {}),
      })),
      ...(recalled.length ? { 学过的畜牧知识: recalled.join("；") } : {}),
    });
  }

  if (!list.length) {
    return fail(ctx, `${label}里还没有动物`, "去「玛茜牧场」购买小母鸡或小奶牛");
  }

  if (action === "contribute") {
    const unfed = list.filter((a) => !a.fedToday);
    if (!unfed.length) return fail(ctx, `${label}的动物今天都已经喂饱了`);
    const bagHay = bot.bag
      .filter((i) => i.id === "hay" && i.count > 0)
      .sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
    const bagHayCount = stackCount(bagHay);
    const farmHay = world.farm.hay ?? 0;
    if (bagHayCount + farmHay <= 0) {
      return fail(ctx, "牧草饲料库存为空", "去「玛茜牧场」购买牧草，或自种牧草种子收获高星牧草");
    }
    const fed = unfed.slice(0, bagHayCount + farmHay);
    arrive();
    const fedNotes: string[] = [];
    for (const animal of fed) {
      const topBag = bagHay.find((s) => s.count > 0);
      if (topBag) {
        const star = topBag.quality ?? 0;
        topBag.count -= 1;
        animal.fedHayQuality = star;
        fedNotes.push(star > 0 ? `${animal.name}(${star}星牧草)` : animal.name);
      } else {
        world.farm.hay = Math.max(0, (world.farm.hay ?? 0) - 1);
        animal.fedHayQuality = 0;
        fedNotes.push(animal.name);
      }
      animal.fedToday = true;
    }
    bot.bag = bot.bag.filter((i) => i.count > 0);
    plan.push({
      type: "livestock",
      minutes: workMinutes,
      target: housing,
      args: { action: "feed", count: fed.length },
      desc: `给${label}的 ${fed.length} 只动物喂了牧草`,
    });
    return ok(ctx, {
      在: `农场${label}`,
      喂食: fedNotes.join("、"),
      剩余仓库牧草: world.farm.hay ?? 0,
    });
  }

  if (action === "join") {
    const unpetted = list.filter((a) => !a.pettedToday);
    if (!unpetted.length) return fail(ctx, `${label}的动物今天都已经抚摸过了`);
    arrive();
    for (const animal of unpetted) {
      animal.pettedToday = true;
      animal.health = Math.min(MAX_ANIMAL_HEALTH, animalHealth(animal) + 3);
    }
    plan.push({
      type: "livestock",
      minutes: workMinutes,
      target: housing,
      args: { action: "pet", count: unpetted.length },
      desc: `抚摸了${label}的 ${unpetted.length} 只动物`,
    });
    return ok(ctx, {
      在: `农场${label}`,
      抚摸: `${unpetted.map((a) => a.name).join("、")}（健康值 +3）`,
    });
  }

  if (action === "gather") {
    const ready = list.filter((a) => a.readyProduce !== undefined);
    if (!ready.length) return fail(ctx, `${label}目前没有可收取的蛋奶产出`, "每天喂养成年动物后会在次日 06:00 产出");
    const livestockStar = farmProduceStarBonus(world, "livestock");
    const firstProduce = ready[0]!.readyProduce!;
    const firstStar = Math.min(5, (firstProduce.quality ?? 0) + livestockStar);
    if (!canAddToBag(bot, { ...firstProduce, quality: firstStar })) {
      return fail(ctx, "背包满了，装不下蛋奶产出", "先存进储物箱或整理背包");
    }
    arrive();
    const collected: string[] = [];
    for (const animal of ready) {
      const produce = animal.readyProduce!;
      const finalStar = Math.min(5, (produce.quality ?? 0) + livestockStar);
      const itemToAdd = finalStar > 0 ? { ...produce, quality: finalStar } : { ...produce };
      if (!addToBag(bot, itemToAdd)) break;
      collected.push(`${produce.name}${finalStar > 0 ? `（${finalStar}星）` : ""}×${produce.count}`);
      recordCompendiumDiscovery(world, bot, produce.id);
      animal.readyProduce = undefined;
    }
    if (collected.length > 0) grantResearchXp(world, bot, "farming_ranch", 10);
    plan.push({
      type: "livestock",
      minutes: workMinutes,
      target: housing,
      args: { action: "gather", collected },
      desc: `在${label}收取了 ${collected.join("、")}`,
    });
    return ok(ctx, {
      在: `农场${label}`,
      收取: collected,
    });
  }

  if (action === "slaughter") {
    const target = String(args.item ?? args.text ?? "").trim();
    const res = slaughterAnimal(world, bot, target, bagCapacity(bot));
    if (!res.ok) return fail(ctx, res.error);
    arrive();
    const desc = `在冷鲜肉品台屠宰出栏 ${res.animalName}，获得 ${res.items.join("、")}`;
    remember(bot, plan.cursor + workMinutes, desc, 6);
    world.log("action", desc, bot.name);
    plan.push({ type: "livestock", minutes: workMinutes, target: "butcher_table", args: { action: "slaughter", animal: res.animalName }, desc });
    return ok(ctx, { 出栏: res.animalName, 品质星级: res.star, 获得: res.items, 出栏说明: RANCH_FEEDBACK.butcherSlaughter });
  }

  return fail(ctx, `${label}支持 browse 查看、contribute 喂食、join 抚摸、gather 收取、slaughter 出栏`);
}

function visitOrchard(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const orchard = (world.farm.orchard ??= []);
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "browse" || action === "read" ? 5 : 10;
  const walk = prepareWalk(bot.position, { map: "farm", ...FARM_HOUSE_DOOR });
  if (!walk) return fail(ctx, "走不到农场果园");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去果园忙活要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "orchard", "走到农场果园");

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "landmark", minutes: workMinutes, target: "orchard", args: { action: "browse" }, desc: "查看了农场果园" });
    return ok(ctx, {
      在: "农场果园",
      果树数量: orchard.length,
      果树列表: orchard.map((t) => ({
        id: t.id,
        品种: t.name,
        坐标: `(${t.x}, ${t.y})`,
        阶段: t.mature ? "成林结果" : `幼树生长中（${Math.floor(t.growthDays)}/28）`,
        树肥: t.fertilizer ?? "无",
        果实星级: treeFruitStar(t, world),
        待摘果: t.readyFruit,
      })),
    });
  }

  if (action === "plant" || action === "build") {
    const query = String(args.item ?? args.text ?? "").trim();
    if (!query) return fail(ctx, "请指定要种下的果树苗（如杏树苗、樱桃树苗等）");
    const def = findFruitTreeDef(query);
    if (!def) return fail(ctx, `找不到果树苗「${query}」`);
    const stacks = bagStacks(bot, def.saplingId);
    const saplingStack = stacks[0] ?? bagStacks(bot, def.saplingName)[0];
    if (!saplingStack) return fail(ctx, `背包里没有「${def.saplingName}」`, "先去语花购买果树苗");
    const x = typeof args.x === "number" ? args.x : undefined;
    const y = typeof args.y === "number" ? args.y : undefined;
    const res = plantFruitTree(world, def.id, x, y);
    if (!res.ok) return fail(ctx, res.error);
    arrive();
    removeFromBag(bot, [saplingStack], 1);
    const desc = `在农场（${res.tree.x}, ${res.tree.y}）种下了一棵${def.name}`;
    remember(bot, plan.cursor + workMinutes, desc, 6);
    world.log("action", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: res.tree.id, args: { action: "plant", kind: def.id }, desc });
    return ok(ctx, { 种植: def.name, ID: res.tree.id, 坐标: `(${res.tree.x}, ${res.tree.y})` });
  }

  if (action === "fertilize" || action === "install" || action === "apply") {
    const fertQuery = String(args.item ?? "").trim();
    const fert = findTreeFertilizerRecipe(fertQuery);
    if (!fert) return fail(ctx, "请指定要施加的树肥（初级树肥 / 高级树肥）");
    const stacks = bagStacks(bot, fert.id);
    if (!stacks[0]) return fail(ctx, `背包里没有「${fert.name}」`, "可用矿洞素材在工作台合成树肥");
    const target = String(args.text ?? args.notice_id ?? "").trim();
    const tree = target
      ? orchard.find((t) => t.id === target || t.name === target || t.kind === target)
      : orchard.find((t) => t.fertilizer !== fert.id) ?? orchard[0];
    if (!tree) return fail(ctx, "农场还没有种下果树");
    const res = applyTreeFertilizer(tree, fert.id);
    if (!res.ok) return fail(ctx, res.error);
    arrive();
    removeFromBag(bot, [stacks[0]], 1);
    const desc = `给${tree.name}（${tree.id}）施加了${fert.name}`;
    world.log("action", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: tree.id, args: { action: "fertilize", fert: fert.id }, desc });
    return ok(ctx, { 施肥: tree.name, 树肥: fert.name });
  }

  if (action === "gather" || action === "harvest" || action === "collect") {
    const target = String(args.item ?? args.text ?? "").trim() || undefined;
    const res = harvestOrchard(world, bot, target);
    if (!res.harvested.length) {
      return fail(ctx, res.blockedByBag ? "背包满了，摘不下树上的果子" : "果园里目前没有成熟可摘的果子");
    }
    arrive();
    const desc = `在果园采摘了 ${res.harvested.join("、")}`;
    remember(bot, plan.cursor + workMinutes, desc, 6);
    world.log("action", desc, bot.name);
    plan.push({ type: "harvest", minutes: workMinutes, target: "orchard", args: { harvested: res.harvested }, desc });
    return ok(ctx, { 在: "农场果园", 采摘: res.harvested });
  }

  return fail(ctx, "果园支持 browse 查看、plant 种植、fertilize 施树肥、gather 采摘");
}

function visitButcherTable(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  if (!hasButcherTable(world)) {
    return fail(ctx, "农场尚未建造「冷鲜肉品台」", "可前往白石铁艺打造冷鲜肉品台");
  }
  const action = String(args.action ?? "slaughter").toLowerCase();
  const workMinutes = 8;
  const walk = prepareWalk(bot.position, BUTCHER_TABLE_POS);
  if (!walk) return fail(ctx, "走不到冷鲜肉品台");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去冷鲜肉品台操作要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "butcher_table", "走到冷鲜肉品台");

  if (action === "browse" || action === "read") {
    arrive();
    const sum = livestockSummary(world);
    return ok(ctx, { 在: "冷鲜肉品台", 可查看动物: sum.animals });
  }

  const target = String(args.item ?? args.text ?? "").trim();
  const res = slaughterAnimal(world, bot, target, bagCapacity(bot));
  if (!res.ok) return fail(ctx, res.error);
  arrive();
  const desc = `在冷鲜肉品台屠宰出栏 ${res.animalName}，获得 ${res.items.join("、")}`;
  remember(bot, plan.cursor + workMinutes, desc, 6);
  world.log("action", desc, bot.name);
  plan.push({ type: "livestock", minutes: workMinutes, target: "butcher_table", args: { action: "slaughter", animal: res.animalName }, desc });
  return ok(ctx, { 出栏: res.animalName, 品质星级: res.star, 获得: res.items, 出栏说明: RANCH_FEEDBACK.butcherSlaughter });
}

function resolveCommissionMatch(ctx: ToolCtx, args: VisitArgs) {
  const { bot, world } = ctx;
  const open = activeCommissions(world);
  if (!open.length) return { ok: false as const, error: "目前没有开放的每日小委托", hint: "明早 06:00 会刷新新的邻里委托" };
  const byId = typeof args.notice_id === "string" && args.notice_id.trim()
    ? open.find((c) => c.id === args.notice_id!.trim())
    : undefined;
  if (args.notice_id !== undefined && !byId) {
    return { ok: false as const, error: `找不到编号为「${args.notice_id}」的开放委托`, hint: `当前开放：${open.map((c) => `${c.id}(${c.npcName}:${c.itemName}×${c.count})`).join("、")}` };
  }
  const byItem = !byId && typeof args.item === "string" && args.item.trim()
    ? open.find((c) => itemNameKey(c.itemName) === itemNameKey(args.item!) || c.itemId === args.item!.trim())
    : undefined;
  const comm = byId ?? byItem ?? open.find((c) => stackCount(bagStacks(bot, c.itemName)) >= c.count);
  if (!comm) {
    return { ok: false as const, error: "背包里的物品还不够完成任何一条当前委托", hint: `当前需要：${open.map((c) => `${c.npcName}求购${c.itemName}×${c.count}`).join("；")}` };
  }
  const stacks = bagStacks(bot, comm.itemName);
  if (!stacks[0] || stackCount(stacks) < comm.count) {
    return { ok: false as const, error: `完成${comm.npcName}的委托需要 ${comm.itemName}×${comm.count}，背包数量不足` };
  }
  return { ok: true as const, comm, stacks };
}

function visitMailbox(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "read").toLowerCase();
  const workMinutes = 2;
  const reading = action === "read" || action === "browse";
  const indoors = reading && bot.position.map === "house";
  const walk = indoors ? { path: [], minutes: 0, energy: 0 } : prepareWalk(bot.position, MAILBOX_POS);
  if (!walk) return fail(ctx, "走不到农舍邮箱");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `${indoors ? "在屋内读信" : "前往并使用农舍邮箱"}要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  const arrive = () => commitWalk(ctx, walk, "mailbox", "走到农舍邮箱");

  if (reading) {
    arrive();
    const mails = readMailbox(world, bot.id, 8);
    plan.push({ type: "landmark", minutes: workMinutes, target: "mailbox", args: { action: "read" }, desc: indoors ? "在农舍里读了信" : "查看了农舍邮箱" });
    return ok(ctx, {
      在: indoors ? "农舍（室内）" : "农舍邮箱",
      信件数: mails.length,
      未领附件数: unclaimedMailCount(world, bot.id),
      信件: mails.map((m) => ({
        ...(m.recipeId ? { 食谱附件: catalogItem(m.recipeId)?.name } : {}),
        ...(m.saltPortions ? { 已存入共用调料槽: `盐×${m.saltPortions}` } : {}),
        id: m.id,
        第几天: m.day,
        寄件人: m.fromName,
        标题: m.subject,
        正文: m.body,
        ...(m.gold ? { 金币附件: `${m.gold} G` } : {}),
        ...(m.items?.length ? { 物品附件: m.items.map((i) => `${i.name}×${i.count}`).join("、") } : {}),
        已领取: m.claimed,
      })),
      开放委托: activeCommissions(world),
    });
  }

  if (action === "gather" || action === "collect" || action === "claim") {
    const unclaimed = unclaimedMailCount(world, bot.id);
    if (!unclaimed) return fail(ctx, "邮箱里没有待领取的附件");
    arrive();
    const res = claimMailboxAttachments(world, bot);
    if (res.claimedCount === 0 && res.blockedCount > 0) {
      return fail(ctx, "背包满了，无法领取邮件里的物品附件", "先存进储物箱或卖掉一些物品腾出空格");
    }
    plan.push({
      type: "landmark",
      minutes: workMinutes,
      target: "mailbox",
      args: { action: "claim", gold: res.gold, items: res.items },
      desc: `从农舍邮箱领取了 ${res.claimedCount} 封信的附件`,
    });
    return ok(ctx, {
      在: "农舍邮箱",
      领取附件: `成功领取 ${res.claimedCount} 封信件${res.gold > 0 ? `，到账 ${res.gold} G` : ""}${res.items.length ? `，物品：${res.items.join("、")}` : ""}`,
      ...(res.blockedCount > 0 ? { 提示: `仍有 ${res.blockedCount} 封含物品附件因背包满未领取` } : {}),
    });
  }

  if (action === "contribute") {
    const matched = resolveCommissionMatch(ctx, args);
    if (!matched.ok) return fail(ctx, matched.error, matched.hint);
    const { comm, stacks } = matched;
    arrive();
    removeFromBag(bot, stacks, comm.count);
    comm.completedBy = bot.id;
    comm.completedAt = plan.cursor + workMinutes;
    comm.deliveryMode = "mail";
    bot.wallet += comm.rewardGold;
    const mailFriendship = Math.floor(comm.rewardFriendship / 2);
    boostNpcFriendship(world, comm.npcId, bot, mailFriendship);
    const desc = `通过邮箱寄交${comm.npcName}的委托（${comm.itemName}×${comm.count}），获酬 ${comm.rewardGold} G，好感 +${mailFriendship}`;
    remember(bot, comm.completedAt, desc, 6);
    world.log("action", desc, bot.name);
    world.pushEvent({ type: "commission_done", category: "daily", baseScore: 20, bot: bot.name, text: desc });
    plan.push({ type: "landmark", minutes: workMinutes, target: comm.id, args: { action: "mail_commission" }, desc });
    return ok(ctx, {
      在: "农舍邮箱",
      寄交委托: `${comm.npcName}：${comm.itemName}×${comm.count}`,
      报酬: `${comm.rewardGold} G`,
      好感变化: `+${mailFriendship}（邮箱寄交好感减半；当面交付可获 +${comm.rewardFriendship}）`,
    });
  }

  return fail(ctx, "农舍邮箱支持 read 看信、gather 领附件、contribute 寄交每日委托");
}

function visitCommission(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  if (action === "browse" || action === "read") {
    return ok(ctx, {
      开放委托: activeCommissions(world),
      说明: "可用 visit(place='每日委托', action='contribute', notice_id=...) 找本人当面交付（全额好感 +15），或 visit(place='邮箱', action='contribute', notice_id=...) 邮箱寄交（好感减半）",
    });
  }
  if (action !== "contribute") {
    return fail(ctx, "每日委托支持 browse 查看或 contribute 当面交付");
  }
  const matched = resolveCommissionMatch(ctx, args);
  if (!matched.ok) return fail(ctx, matched.error, matched.hint);
  const { comm, stacks } = matched;
  const npc = world.npcs.get(comm.npcId);
  if (!npc) return fail(ctx, `找不到委托人 ${comm.npcName}`);
  if (npc.away) {
    return fail(ctx, `${npc.name}正在${npc.away.reason}，无法当面交付`, "可改用 visit(place='邮箱', action='contribute', notice_id=...) 通过邮箱寄交");
  }

  const dest = npcPose(npc, plan.cursor);
  const walk = prepareWalk(bot.position, dest);
  if (!walk) return fail(ctx, `走不到${npc.name}所在的位置`, "可改用农舍邮箱寄交");
  const workMinutes = 5;
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去找${npc.name}交付要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再去或用邮箱寄交");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  commitWalk(ctx, walk, npc.id, `去找${npc.name}交付委托`);
  removeFromBag(bot, stacks, comm.count);
  comm.completedBy = bot.id;
  comm.completedAt = plan.cursor + workMinutes;
  comm.deliveryMode = "in_person";
  bot.wallet += comm.rewardGold;
  boostNpcFriendship(world, npc.id, bot, comm.rewardFriendship);
  const desc = `当面交付了${npc.name}的委托（${comm.itemName}×${comm.count}），获酬 ${comm.rewardGold} G，好感 +${comm.rewardFriendship}`;
  remember(bot, comm.completedAt, desc, 7);
  world.log("action", desc, bot.name);
  world.pushEvent({ type: "commission_done", category: "emotion", baseScore: 24, bot: bot.name, text: desc });
  plan.push({ type: "landmark", minutes: workMinutes, target: comm.id, args: { action: "in_person_commission" }, desc });

  return ok(ctx, {
    交付委托: `${npc.name}：${comm.itemName}×${comm.count}`,
    方式: "当面交付",
    报酬: `${comm.rewardGold} G`,
    好感变化: `+${comm.rewardFriendship}`,
  });
}

function visit(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, plan } = ctx;
  if(args.place==="农舍典藏"||args.place==="小镇奇观"||args.place==="万愿之泉"){
    const {world}=ctx;
    const art=args.place==="农舍典藏";
    if(art?!world.farmUpgrades.includes("house_upgrade"):!springOpen(world))
      return fail(ctx,art?"升级农舍后开放":"世界树七阶次日开放万愿之泉");
    if(!args.action||args.action==="browse")return ok(ctx,{
      地点:art?"木木木匠铺":springHint,
      登记册:heritageList(world.townProjects,art),
      办理:"visit 同地点 action=contribute，item 填全名。个人金币、背包和农舍箱材料一次交齐，缺一不扣。"+(art?"recipient 填居民姓名，默认自己；text 可题词80字。":"省略 gold 即付全款。")
    });
    const d=designs.find(x=>x.art===art&&(x.name===args.item||x.id===args.item));
    if(args.action!=="contribute"||!d)return fail(ctx,"请 browse 查看登记册，再用 contribute 和 item 指定名称");
    const recipient=args.recipient?[...world.bots.values()].find(b=>b.id===args.recipient||b.name===args.recipient):bot;
    if(!recipient)return fail(ctx,"找不到受赠居民");
    const order:HeritageOrder={kind:"heritage",design:d.id,gold:args.gold,recipient:recipient.id,text:args.text};
    const bill=quoteHeritage(world,bot,order);
    if(typeof bill==="string")return fail(ctx,bill);
    const destination=art?"木木木匠铺":"万愿之泉";
    const walk=prepareWalk(bot.position,art?{map:"town",...findPlace("shop_carpenter")!.door}:{map:"forest",x:38,y:31});
    if(!walk||!plan.hasBudget(walk.minutes+15)||bot.energy<walk.energy)return fail(ctx,"暂时无法前往"+destination);
    commitWalk(ctx,walk,d.id,"前往"+destination);
    const a=plan.push({type:"landmark",minutes:15,target:d.id,args:{action:"contribute"},desc:destination+" · "+d.name,interaction:order});
    const deferred=world.isPlanActive(plan);
    if(!deferred)finishHeritage(world,bot,a);
    return ok(ctx,{项目:d.name,个人款:bill.gold,材料:bill.takes.map(t=>t.stack.name+"×"+t.count),状态:deferred?"抵达再核算":a.desc});
  }

  const rawName = String(args.place ?? "").trim();
  const cleanName = rawName.replace(/（室内）$|门口$/u, "").trim();
  const lowerRaw = cleanName.toLowerCase();
  if (PUBLIC_TREASURY_ALIASES.has(lowerRaw)) {
    return visitPublicTreasury(ctx, args);
  }
  if (rawName === "出货箱" || rawName === "农场出货箱" || lowerRaw === "shipping_bin") {
    return visitShippingBin(ctx, args);
  }
  if (MAILBOX_ALIASES.has(lowerRaw)) {
    return visitMailbox(ctx, args);
  }
  if (ORCHARD_ALIASES.has(lowerRaw)) {
    return visitOrchard(ctx, args);
  }
  if (BUTCHER_ALIASES.has(lowerRaw)) {
    return visitButcherTable(ctx, args);
  }
  if (SILO_ALIASES.has(lowerRaw)) {
    return visitWorkshopSilo(ctx, args);
  }
  if (COMMISSION_ALIASES.has(lowerRaw)) {
    return visitCommission(ctx, args);
  }
  if (SEA_TRAP_ALIASES.has(lowerRaw)) {
    return visitFishTrap(ctx, "sea", args);
  }
  if (LAKE_TRAP_ALIASES.has(lowerRaw)) {
    return visitFishTrap(ctx, "lake", args);
  }
  if (AQUACULTURE_SEA_ALIASES.has(lowerRaw)) {
    return visitAquaculture(ctx, "sea", args);
  }
  if (AQUACULTURE_LAKE_ALIASES.has(lowerRaw)) {
    return visitAquaculture(ctx, "lake", args);
  }
  if (HAKE_SUPPLY_ALIASES.has(lowerRaw)) {
    return visitHakeSupply(ctx, args);
  }
  if (WORLD_TREE_ALIASES.has(lowerRaw)) {
    return visitWorldTree(ctx, args);
  }
  if (YELIN_CABIN_ALIASES.has(lowerRaw)) {
    return visitYelinCabin(ctx, args);
  }
  if (FARM_GREENHOUSE_ALIASES.has(lowerRaw)) {
    return visitFarmGreenhouse(ctx, args);
  }
  if (TOWN_PROJECT_ALIASES.has(lowerRaw)) {
    return visitTownProjects(ctx, rawName, args);
  }
  if (RANCH_ALIASES.has(lowerRaw)) {
    return visitMarnieRanch(ctx, args);
  }
  if (COOP_ALIASES.has(lowerRaw) || BARN_ALIASES.has(lowerRaw) || LIVESTOCK_ALIASES.has(lowerRaw)) {
    return visitAnimalHousing(ctx, rawName, args);
  }
  if (WEEKEND_MARKET_ALIASES.has(lowerRaw)) {
    return visitWeekendMarket(ctx, args);
  }
  const matchedFest = findFestivalByQuery(cleanName);
  const genericFest = isGenericFestivalQuery(cleanName);
  if (matchedFest || genericFest) {
    return visitFestival(ctx, matchedFest, genericFest, args);
  }
  if (MAP_ALIASES.get(lowerRaw) === "in_shop_flower_greenhouse") {
    return toolGo(ctx, { place: cleanName });
  }
  const landmark = findLandmark(cleanName);
  const action = args.action === undefined ? undefined : String(args.action).toLowerCase();
  const waypoint = TOWN_WAYPOINTS.find((b) => [b.id, b.name, ...(b.aliases ?? [])].some((a) => a?.toLowerCase() === lowerRaw));
  if (!landmark && waypoint && interiorForBuilding(waypoint.id) && action === undefined) {
    return toolGo(ctx, { place: waypoint.id });
  }
  if (waypoint?.id === "watermill") {
    return visitWatermill(ctx, args);
  }
  if (waypoint?.id === "town_hall") {
    return visitTownHall(ctx, args);
  }
  const tavernMenu = action === "browse" || action === "buy" || action === "recipes" || action === "learn" || action === "buy_recipe";
  const landmarkAction = landmark?.id !== "shop_tavern" ||
    (action !== undefined && !tavernMenu);
  if (landmark && landmarkAction) return visitLandmark(ctx, landmark, args);
  if (!cleanName) {
    const list = townPlaces()
      .map((p) => `${p.name}（${SERVICE_LABEL[p.kind]}）`)
      .join("\n");
    return fail(ctx, `没说进哪家店`, `镇上这些店：\n${list}`);
  }

  // 按 id 或名字模糊匹配
  const place = findPlace(cleanName);
  if (!place) {
    const list = townPlaces().map((p) => p.name).join("、");
    return fail(ctx, `镇上没有「${rawName}」`, `有的店：${list}`);
  }
  const closed = shopClosedInfo(place.id, ctx.world.day);
  if (closed) {
    return fail(
      ctx,
      `${closed.name}今日（${closed.weekdayLabel}）休息：${closed.reason}`,
      `明天${closed.nextOpenWeekdayLabel}恢复营业${isWeekend(ctx.world.day) ? "；周末可去广场「周末集市」" : ""}`,
    );
  }

  const walk = prepareWalk(bot.position, shopGuest(place));
  if (!walk) return fail(ctx, `到不了${place.name}`, "试试其他店");
  const total = walk.minutes + (place.kind === "social" && tavernMenu ? TIME_COST.shop : SERVICE_MINUTES[place.kind]);
  if (!plan.hasBudget(total)) return fail(ctx, `走过去再办事要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再去");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");

  // 服务校验成功后才走过去；错误的买卖参数不会扣体力或排入移动。
  const arrive = () => commitWalk(ctx, walk, place.id, `走进${place.name}`);
  switch (place.kind) {
    case "seeds":
      return visitShop(ctx, place, args, arrive);
    case "flower":
      return visitFlowerShop(ctx, place, args, arrive, plan.cursor+walk.minutes);
    case "heal":
      return visitClinic(ctx, place, args, arrive);
    case "tools":
      return visitBlacksmith(ctx, place, args, arrive);
    case "build":
      return visitCarpenter(ctx, place, args, arrive);
    case "social":
      if (tavernMenu) return visitTavernMenu(ctx, place, args, arrive);
      return visitTavern(ctx, place, arrive);
  }
}

function pendingBoardContributions(world: GameWorld, plan: ActionPlan, botId: string) {
  const fromQueue = world.queue.flatMap((ev) =>
    ev.type === "action_done" && ev.bot === botId && !ev.action.interrupted && ev.action.until > world.time &&
    ev.action.interaction?.kind === "board-contribute"
      ? [{ ...ev.action.interaction, until: ev.action.until }]
      : []);
  const fromPlan = plan.actions.flatMap((act) =>
    !act.interrupted && act.interaction?.kind === "board-contribute"
      ? [{ ...act.interaction, until: act.until }]
      : []);
  return [...fromQueue, ...fromPlan];
}

function visitLibraryService(
  ctx: ToolCtx,
  place: NonNullable<ReturnType<typeof findLandmark>>,
  args: { action?: string; item?: string },
): ToolResult {
  const { bot, world, plan } = ctx;
  const verb = String(args.action ?? "browse").toLowerCase();
  const libDone = isProjectCompleted(world, "rebuild_library");

  if (verb === "browse") {
    const walk = prepareWalk(bot.position, place.position);
    if (!walk) return fail(ctx, `到不了${place.name}`);
    const total = walk.minutes + 5;
    if (!plan.hasBudget(total)) return fail(ctx, `走过去再办事要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
    if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
    commitWalk(ctx, walk, place.id, `走到${place.name}`);
    plan.push({ type: "landmark", minutes: 5, target: place.id, interaction: { kind: "library-read" }, desc: `在${place.name}查看研究与馆藏` });
    return ok(ctx, {
      books: BOOKS.map(({ id, title }) => ({ id, title, 已读: bot.knowledge.has(`book:${id}`) })),
      选书参数: `使用 visit(place="${place.name}", action="read", item="书名或书目 id") 指定阅读；不填 item 查看书目`,
      research: researchSummary(world, bot),
      大师能力: MASTERIES.filter(m=>RESEARCH_SPECS.some(s=>s.id===m.spec && bot.research?.[s.domain].spec===s.id)),
      可选流派: RESEARCH_SPECS.map((s) => ({ id: s.id, 学科: s.domain, 名称: s.name, 效果: s.desc })),
      提示: libDone
        ? `choose 指定流派或大师名称，首次免费，改流派 ${RESPEC_COST} G 并清除大师，改大师 ${MASTERY_COST} G；appraise 鉴定古物`
        : "完成「翻新石砖图书馆」重建工程后，可结题选流派、重选流派、鉴定古物并显现工程科",
      scheduled: true,
    });
  }

  if (verb === "appraise" || verb === "contribute") {
    const query = String(args.item ?? "").trim().toLowerCase();
    if (!query || !["奇异种子", "strange_seed", "种子"].includes(query)) {
      return fail(ctx, "请指定要鉴定的古物", "目前可鉴定：奇异种子（strange_seed）");
    }
    const seed = bot.bag.find((i) => i.id === "strange_seed" && i.count > 0);
    if (!seed) {
      return fail(ctx, "背包里没有「奇异种子」", "击败海沟根室的 海沟热泉鳗后可首次获得");
    }
    if (!libDone) {
      return fail(ctx, "图书馆藏书尚残缺，薇拉暂时查不出奇异种子的来历（须先完成「翻新石砖图书馆」工程）");
    }
    const walk = prepareWalk(bot.position, place.position);
    if (!walk) return fail(ctx, `到不了${place.name}`);
    const total = walk.minutes + 15;
    if (!plan.hasBudget(total)) return fail(ctx, `走过去再鉴定要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
    if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
    commitWalk(ctx, walk, place.id, `走到${place.name}`);
    const tp = ensureTownProjects(world);
    const list = (tp.libraryAppraisals ??= []);
    if (!list.includes("strange_seed")) list.push("strange_seed");
    const desc = "薇拉翻阅古籍后叫来森林巡林员叶琳共同鉴定了奇异种子，确认其为可于森林中心培育世界树的古种";
    remember(bot, plan.cursor + 15, desc, 8);
    world.log("narration", desc, bot.name);
    world.pushEvent({ type: "library_appraisal", category: "milestone", baseScore: 30, bot: bot.name, text: desc });
    plan.push({ type: "landmark", minutes: 15, target: place.id, interaction: { kind: "library-read" }, desc: "在图书馆鉴定奇异种子" });
    return ok(ctx, {
      在: place.name,
      鉴定物品: "奇异种子",
      鉴定结论: desc,
      已留档: true,
      scheduled: true,
    });
  }

  if (["choose", "select", "spec", "complete"].includes(verb)) {
    if (!libDone) {
      return fail(ctx, "石砖图书馆尚未翻新，薇拉的结题档案室暂未开放", "先完成三大工程旁的「翻新石砖图书馆」");
    }
    const specQuery = String(args.item ?? "").trim();
    const mastery = MASTERIES.find(m=>m.id===specQuery || m.name===specQuery);
    const spec = mastery ? RESEARCH_SPECS.find(s=>s.id===mastery.spec) : findResearchSpec(specQuery);
    if (!spec) {
      return fail(ctx, "请指定要结题选定的流派名称或 ID", `可选：${RESEARCH_SPECS.map((s) => `${s.name}(${s.id})`).join("、")}`);
    }
    const prog = ensureBotResearch(bot)[spec.domain];
    const domainName = RESEARCH_DOMAINS.find((d) => d.id === spec.domain)!.name;
    if (prog.level < 3) {
      return fail(ctx, `你的「${domainName}」尚未达到 3 阶（当前 ${prog.level} 阶，心得 ${prog.xp}/${LEVEL_THRESHOLDS[3]}），暂不能结题`);
    }
    if (mastery && (prog.level < 5 || prog.spec !== spec.id)) return fail(ctx, `需先达到五阶并选择「${spec.name}」`);
    if (mastery && prog.mastery === mastery.id) return fail(ctx,"已经掌握该大师能力");
    if (!mastery && prog.spec === spec.id) {
      return fail(ctx, `你在「${domainName}」已经选定了「${spec.name}」`);
    }
    const isRespec = mastery ? !!prog.mastery : !!prog.spec;
    const fee = mastery ? MASTERY_COST : RESPEC_COST;
    if (isRespec && bot.wallet < fee) {
      return fail(ctx, `改选需要 ${fee} G 档案重构费，你只有 ${bot.wallet} G`);
    }
    const walk = prepareWalk(bot.position, place.position);
    if (!walk) return fail(ctx, `到不了${place.name}`);
    const total = walk.minutes + 15;
    if (!plan.hasBudget(total)) return fail(ctx, `走过去办理结题要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
    if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
    commitWalk(ctx, walk, place.id, `走到${place.name}`);
    if (isRespec) bot.wallet -= fee;
    if (mastery) prog.mastery = mastery.id;
    else delete prog.mastery;
    prog.spec = spec.id;
    const desc = mastery ? `在图书馆选定「${mastery.name}」${isRespec ? "，花费"+fee+" G" : ""}` : isRespec
      ? `花费 ${RESPEC_COST} G 在图书馆把「${domainName}」流派改选为「${spec.name}」`
      : `在图书馆完成「${domainName}」3 阶结题，选定流派「${spec.name}」`;
    remember(bot, plan.cursor + 15, desc, 8);
    world.log("narration", desc, bot.name);
    plan.push({ type: "landmark", minutes: 15, target: place.id, interaction: { kind: "library-read" }, desc });
    return ok(ctx, {
      在: place.name,
      学科: domainName,
      流派: spec.name,
      效果: mastery?.desc ?? spec.desc,
      ...(mastery ? {大师:mastery.name} : {}),
      ...(isRespec ? { [mastery?"改大师费用":"改流派费用"]: `${fee} G` } : {}),
      scheduled: true,
    });
  }

  return fail(ctx, "图书馆支持 read 读书、browse 查研究进度、choose 三阶选专精、五阶选大师或改选、appraise 鉴定奇异种子");
}

function visitLandmark(ctx: ToolCtx, place: NonNullable<ReturnType<typeof findLandmark>>,
  args: { action?: string; item?: string; count?: number; text?: string; notice_id?: string }): ToolResult {
  const { bot, world, plan } = ctx;
  const verb = args.action ?? "read";
  if (place.id === "library" && verb !== "read") {
    return visitLibraryService(ctx, place, args);
  }
  let data: TownInteraction;
  let target: string = place.id;
  let minutes = 5;
  let extra: Record<string, unknown> = {};
  let pendingContributeInfo: { itemName: string; count: number; futureHave: number; need: number } | undefined;
  if (place.id === "plaza_notice_board" && (verb === "read" || verb === "browse")) {
    data = { kind: "board-read" };
    const pending = pendingBoardContributions(world, plan, bot.id);
    extra = {
      notices: world.townLife.notices.filter((n) => n.completedAt === undefined),
      dailyCommissions: activeCommissions(world),
      townProjects: townProjectsSummary(world),
      ...(pending.length > 0
        ? {
            本轮待结算交付: pending.map((p) => ({
              notice_id: p.noticeId,
              item_id: p.itemId,
              count: p.count,
              settle_at: formatClock(p.until),
            })),
          }
        : {}),
    };
  } else if (place.id === "plaza_notice_board" && verb === "post") {
    const text = cleanLine(args.text, 280);
    if (!text) return fail(ctx, "公告正文须为 1–280 字");
    if (boardFull(world)) return fail(ctx, "公告栏满了");
    data = { kind: "board-post", text };
    if (args.item !== undefined || args.count !== undefined) {
      const item = typeof args.item === "string" ? bagStacks(bot, args.item)[0] : undefined;
      const need = args.count;
      if (!item || item.kind === "tool" || item.kind === "equipment" ||
        typeof need !== "number" || !Number.isSafeInteger(need) || need < 1 || need > 99) {
        return fail(ctx, "材料公告须指定背包里已有的消耗品或资源，数量填 1–99");
      }
      data.requirement = { item: itemDisplayName(item), itemId: item.id, itemKind: item.kind, need, have: 0 };
    }
    target = randomUUID();
    extra = { notice_id: target };
  } else if (place.id === "plaza_notice_board" && (verb === "join" || verb === "complete" || verb === "contribute")) {
    let id = typeof args.notice_id === "string" ? args.notice_id.trim() : undefined;
    const buildOpenTargetHint = () => {
      const openNotices = world.townLife.notices
        .filter((n) => n.completedAt === undefined)
        .map((n) => `${n.id}(${n.text.slice(0, 16)})`);
      const openProjects = townProjectsSummary(world).projects
        .filter((p) => p.discovered && !p.completed)
        .map((p) => `${p.name}[${p.id}]`);
      const hintParts: string[] = [];
      if (openNotices.length) hintParts.push(`当前开放公告：${openNotices.join("、")}`);
      if (openProjects.length) hintParts.push(`进行中镇建工程（notice_id 或 place 可直接填 ID 或名称）：${openProjects.join("、")}`);
      return hintParts.length ? hintParts.join("；") : "先读公告栏或用 look 查看当前工程";
    };
    if (!id && verb === "contribute" && typeof args.item === "string" && args.item.trim()) {
      const itemRaw = args.item.trim();
      const itemKey = itemNameKey(itemRaw);
      const matchingNotices = world.townLife.notices.filter(
        (n) =>
          n.completedAt === undefined &&
          noticeRequirements(n).some((r) => r.have < r.need && (r.itemId === itemKey || r.item === itemRaw || r.itemId === itemRaw)),
      );
      const matchingProjects = townProjectsSummary(world).projects.filter(
        (p) =>
          p.discovered &&
          !p.completed &&
          p.requirements.some((r) => r.have < r.need && (r.id === itemKey || r.name === itemRaw || r.id === itemRaw)),
      );
      if (matchingNotices.length + matchingProjects.length === 1) {
        if (matchingProjects.length === 1) {
          return visitTownProjects(ctx, matchingProjects[0]!.id, args);
        }
        id = matchingNotices[0]!.id;
      } else if (matchingNotices.length + matchingProjects.length > 1) {
        const candidates = [
          ...matchingNotices.map((n) => `${n.text.slice(0, 14)}[${n.id}]`),
          ...matchingProjects.map((p) => `${p.name}[${p.id}]`),
        ];
        return fail(ctx, `有多项公告/工程都需要「${itemRaw}」，请指定 notice_id`, `可选：${candidates.join("、")}`);
      }
    }
    if (!id) return fail(ctx, "请填写 notice_id", buildOpenTargetHint());
    const matchedProject = verb === "contribute" ? matchTownProject(id) : undefined;
    if (matchedProject) {
      return visitTownProjects(ctx, matchedProject.id, args);
    }
    const kind = verb === "join" ? "board-join" : verb === "contribute" ? "board-contribute" : "board-complete";
    const error = noticeError(world, bot, kind, id);
    if (error) {
      if (error === "这条公告不存在或已结束") {
        return fail(ctx, error, buildOpenTargetHint());
      }
      return fail(ctx, error);
    }
    if (kind === "board-contribute") {
      const count = args.count ?? 1;
      if (!Number.isSafeInteger(count) || count < 1 || count > 99) return fail(ctx, "交付数量必须为 1–99");
      const notice = world.townLife.notices.find((n) => n.id === id)!;
      const needed = noticeRequirements(notice).filter((req) => req.have < req.need);
      const item = typeof args.item === "string" ? args.item.trim() : undefined;
      const req = notice.requirement ?? (item === undefined
        ? (needed.length === 1 ? needed[0] : undefined)
        : needed.find((req) => req.itemId === item || req.item === item));
      if (!req) return fail(ctx, "请指定仍需交付的材料", `item 可填：${needed.map((req) => req.item).join("、")}`);
      const pending = pendingBoardContributions(world, plan, bot.id);
      const alreadyPlannedForReq = pending
        .filter((p) => p.noticeId === id && (p.itemId === undefined || p.itemId === req.itemId))
        .reduce((sum, p) => sum + p.count, 0);
      const alreadyPlannedBagUsed = pending
        .filter((p) => p.itemId === req.itemId)
        .reduce((sum, p) => sum + p.count, 0);
      const remainingNeed = req.need - req.have - alreadyPlannedForReq;
      if (remainingNeed <= 0) {
        return fail(
          ctx,
          "本轮已排期交齐该项材料，无需重复提交",
          "公告栏交付会在到点后自动扣包并刷新进度，调用 done 即可生效",
        );
      }
      const actualCount = Math.min(count, remainingNeed);
      const availableInBag = stackCount(contributionStacks(bot, req)) - alreadyPlannedBagUsed;
      if (availableInBag < actualCount) {
        return fail(
          ctx,
          alreadyPlannedBagUsed > 0
            ? "背包里剩余可交付材料不足（含本轮已排期交付的数量）"
            : "背包里的材料不足",
        );
      }
      data = { kind, noticeId: id, count: actualCount, itemId: req.itemId };
      pendingContributeInfo = {
        itemName: req.item,
        count: actualCount,
        futureHave: req.have + alreadyPlannedForReq + actualCount,
        need: req.need,
      };
    } else data = { kind, noticeId: id };
    target = id;
  } else if (place.id === "library" && verb === "read") {
    const title = typeof args.item === "string" ? args.item.trim() : undefined;
    const book = BOOKS.find((b) => b.id === title || b.title === title ||
      (b === WORKSHOP_BOOK && title === "瓦特的工坊手记") ||
      (b.id === "field-notes" && title === "山谷农事手记"));
    if (args.item !== undefined && !book) return fail(ctx, "没有这本书", "不填 item 可查书目");
    data = { kind: "library-read", bookId: book?.id };
    minutes = book ? 25 : 5;
    extra = { books: BOOKS.map(({ id, title }) => ({ id, title, 已读: bot.knowledge.has(`book:${id}`) })), ...(book ? { book } : {}), 选书参数: `使用 visit(place="${place.name}", action="read", item="书名或书目 id") 指定阅读；不填 item 查看书目`, research: researchSummary(world, bot) };
  } else if (place.id === "shop_tavern" && verb === "gather") {
    data = { kind: "tavern-gather" };
    minutes = 30;
  } else {
    return fail(ctx, `${place.name}不支持这个动作`, `可用动作：${place.actions.join("、")}`);
  }
  const walk = prepareWalk(bot.position, place.position);
  if (!walk) return fail(ctx, `到不了${place.name}`);
  const total = walk.minutes + minutes;
  if (!plan.hasBudget(total)) return fail(ctx, `走过去再办事要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再去");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  commitWalk(ctx, walk, place.id, `走到${place.name}`);
  plan.push({ type: "landmark", minutes, target, interaction: data, desc: `在${place.name}${verb === "gather" ? "等人小聚" : "办事"}` });
  if (pendingContributeInfo) {
    extra = {
      ...extra,
      已排期交付: `${pendingContributeInfo.itemName}×${pendingContributeInfo.count}（预计 ${formatClock(plan.cursor)} 到点结算，届时预计进度 ${pendingContributeInfo.futureHave}/${pendingContributeInfo.need}）`,
      提示: "材料将在到达执行时刻自动扣除并刷新公告栏进度，无需同轮重复交付或立即重查公告栏；调用 done 后按时生效。",
    };
  }
  return ok(ctx, { ...extra, scheduled: true });
}

function cleanLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\s+/gu, " ").trim();
  return text.length > 0 && text.length <= max ? text : null;
}

type NpcExchange = Extract<TownInteraction, { kind: "npc-exchange" }>;

function recordNpcExchange(ctx: ToolCtx, exchange: NpcExchange): void {
  if (ctx.plan.cursor === ctx.world.time) {
    finishNpcExchange(ctx.world, ctx.bot, exchange);
  } else {
    ctx.plan.push({ type: "talk", target: exchange.npcId, minutes: 0, desc: exchange.diary, interaction: exchange });
  }
}

export function toolTalk(ctx: ToolCtx, args: Record<string, unknown>): ToolResult;
export function toolTalk(ctx: ToolCtx, args: Record<string, unknown>, npcLlm: LLMCaller | undefined): ToolResult | Promise<ToolResult>;
export function toolTalk(ctx: ToolCtx, args: Record<string, unknown>, npcLlm?: LLMCaller): ToolResult | Promise<ToolResult> {
  const { bot, world, plan } = ctx;
  const commitment = args.commitment === undefined ? undefined : cleanLine(args.commitment, 240);
  if (commitment === null) return fail(ctx, "约定应为 1–240 字");
  const dueDays = args.due_days === undefined ? 2 : args.due_days;
  if (typeof dueDays !== "number" || !Number.isInteger(dueDays) || dueDays < 1 || dueDays > 14) {
    return fail(ctx, "约定期限须为 1–14 天的整数");
  }
  const draft = commitment ? { text: commitment, dueDay: world.day + dueDays, createdDay: world.day } : undefined;
  const resolveBotRecipient = (raw: string): string => {
    if (world.bots.has(raw)) return raw;
    const trimmed = raw.trim();
    const byName = [...world.bots.values()].find((b) => b.name === trimmed || b.persona.name === trimmed);
    return byName ? byName.id : raw;
  };
  if (args.thread_id === undefined && Array.isArray(args.to) &&
    args.to.length === 1 && typeof args.to[0] === "string" && !world.bots.has(resolveBotRecipient(args.to[0]))) {
      if(world.townLife.shallow?.miners[bot.id]?.at)return fail(ctx,"井下只能远程联系同住居民");
    const npc = findNpc(world, args.to[0]);
    if (npc) {
      if (npc.away) {
        const days = Math.max(1, npc.away.returnDay - world.day);
        return fail(ctx, `${npc.name}正在${npc.away.reason}，预计 ${days} 天后归港`, "可以先找镇上的其他居民聊聊");
      }
      const at = plan.cursor;
      const projectedNpc = projectNpc(world, npc, at);
      if (!npcNearby(projectedNpc, bot.position, at)) {
        const pose = npcPose(projectedNpc, at);
        const destMap = projectedNpc.position.map;
        const poseLabel = MAP_LABEL[pose.map] ?? pose.map;
        const destLabel = MAP_LABEL[destMap] ?? destMap;
        const where = pose.map !== destMap ? `${poseLabel}（正前往${destLabel}）` : poseLabel;
        return fail(
          ctx,
          `${npc.name}不在你身边（预计 ${formatClock(at)} 时他在${where}，当前活动：${projectedNpc.activity}）`,
          `可用 go(place="${npc.name}") 去找他，或用 look 看此刻身边的居民`,
        );
      }
      const rawNpcText = typeof args.text === "string" ? args.text.replace(/\s+/gu, " ").trim() : "";
      const text = cleanLine(args.text, 400);
      if (args.text !== undefined && !text) {
        return fail(ctx, rawNpcText.length > 400 ? `台词应为 1–400 字（当前 ${rawNpcText.length} 字，请精简）` : "台词应为 1–400 字");
      }
      // 未传 text 触发第一句开场白时优先使用手写原声台词（staticTalkLine），既原汁原味又可作为后续 LLM 续聊的 1-shot 语气示范
      let offer: CounterOffer | undefined;
      let desk: ReturnType<typeof merchantDesk>;
      if ((ctx.casualCaller || ctx.casualPreview) && args.casual===true && text && !draft && at>world.time &&
          !currentCounterOffer(plan) && !/[?？]/u.test(text)) {
        const exchange:NpcExchange={kind:"npc-exchange",casual:true,npcId:npc.id,botText:text,
          diary:"与"+npc.name+"交谈，我说：「"+text+"」"};
        const encounter=npc.memoryCounters[bot.id]?.encounter;
        const turnNumber=encounter && at-encounter.startedAt<60 ? encounter.turnCount+1 : 1;
        if (turnNumber>MAX_NPC_TALK_TURNS || plan.actions.some(a=>a.interaction?.kind==="npc-exchange" && a.interaction.npcId===npc.id))
          return fail(ctx,"本次相遇已有对话，请稍后再聊");
        recordNpcExchange(ctx,exchange);
        if (ctx.casualCaller) prepareSmallTalk(exchange,generateNpcReply({world,npc:projectedNpc,bot,botText:text,turnNumber,
          maxTurns:MAX_NPC_TALK_TURNS,llm:ctx.casualCaller,at}));
        return ok(ctx,{scheduled:true,提示:"到场再听回应。只安排不依赖答复的行动。"});
      }
      counterOffers.delete(plan);
      const pending = talkToNpc(world, npc, bot, at, text ?? "", npcLlm && text
        ? (turnNumber, gift) => {
          const menu = counterMenu(ctx, npc.id);
          desk = merchantDesk(ctx, npc.id);
          const counter = menu && {
            names: menu.products.map(p => p.name),
            quote(item: unknown, count: unknown = 1) {
              const product = menu.products.find(p => p.name === item);
              if (!product || typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || count > 99)
                return "你想要哪一种、要多少？我再核一下。";
              if (menu.shop === "marnie_ranch") {
                const entry = RANCH_CATALOG.find(e => e.name === product.name);
                if (entry?.housing && entry.id !== "hay") {
                  const h = entry.housing;
                  const level = requiredHousingLevel(entry.id);
                  if (!hasHousing(world, h) || (level > 1 && housingLevel(world, h) < level)) {
                    if (level === 1) return h === "coop"
                      ? "伍德那儿有低矮畜牧围栏，养两只鸡够了。想多养几只，可以直接盖鸡舍。"
                      : "养一头牛，找伍德搭个半高畜牧围栏就行。以后想多养，还能原地改成牛棚。";
                    return "先找伍德把" + housingLabel(h) + "修到" + level + "级，再来接它吧。";
                  }
                  if (animalsInHousing(world, h).length + count > housingCapacity(world, h))
                    return "你家的" + housingLabel(h) + "没有那么多空位了。";
                }
              }
              const total = discountedPrice(product.price * count, menu.multiplier);
              offer = { id: crypto.randomUUID(), bot, at, shop: menu.shop, seller: npc.id, item: product.name, count, total };
              const label = product.name + (count > 1 ? "×" + count : "");
              switch (npc.id) {
                case "npc_02": return label + "，" + total + "G。要给你包起来吗？";
                case "npc_04": return label + "，" + total + "G。要带回去吗？";
                case MARNIE_NPC_ID: return label + "，一共" + total + "G。就要这些吗？";
                case "npc_12": return label + "，一共" + total + "G。现在就做？";
                case "npc_13": return label + "，" + total + "G。就选这个？";
                default: return label + "，合计" + total + "G。数量对吗？";
              }
            },
          };
          return generateNpcReply({ world, npc: projectedNpc, bot, botText: text, turnNumber, gift, counter,
            business: desk?.info, maxTurns: MAX_NPC_TALK_TURNS, llm: npcLlm, at });
        }
        : undefined);
      const finishSync = (result: Awaited<typeof pending>): ToolResult => {
        if (text && !desk) desk = merchantDesk(ctx, npc.id);
        if (result.conversationClosed || result.delivery) offer = undefined;
        if (offer) counterOffers.set(plan, offer);
        if (!result.conversationClosed) {
          const diary = `与${npc.name}交谈${text ? `，我说：「${text}」` : ""}${result.line ? `，对方说：「${result.line}」` : ""}${result.delivery ? `；${result.delivery}` : ""}`;
          const hintText = result.机制引导
            ? `💡 ${result.机制引导.台词}（${result.机制引导.系统提示}）`
            : undefined;
          recordNpcExchange(ctx, { kind: "npc-exchange", npcId: npc.id, ...(text ? { botText: text } : {}), line: result.line, ...(hintText ? { hintText } : {}), diary, commitment: draft });
        }
        const remainingTurns = result.conversationClosed ? 0 : Math.max(0, MAX_NPC_TALK_TURNS - result.turnNumber);
        const phaseNote = result.conversationClosed
          ? undefined
          : !text && result.turnNumber === 1
            ? {
                阶段: "NPC 开场白（第 1 句）",
                剩余可聊轮数: remainingTurns,
                对话指引: remainingTurns > 0
                  ? `想回应就用 talk(to=["${npc.name}"], text="...") 接住对方刚说的一点。只打个招呼也可以。`
                  : "本次相遇对话已告一段落",
              }
            : {
                剩余可聊轮数: remainingTurns,
                ...(remainingTurns > 0
                  ? { 对话指引: `话说完就去忙，不必另找话题。还有想说的再用 talk(to=["${npc.name}"], text="...")。` }
                  : {}),
              };
        return ok(ctx, { npcId: npc.id, name: npc.name, ...result, ...(phaseNote ?? {}),
          ...(desk && !offer && !result.conversationClosed && !result.delivery ? {
            柜台: desk.closed ? desk.info : { 说明: "需要时直接到店查看价格、材料与办理条件，无需再问店主。", visit: { place: desk.place, action: "browse" } },
          } : {}),
          ...(offer ? { 报价: { 商品: offer.item, 数量: offer.count, 总价G: offer.total,
            状态: "尚未付款或入包。决定购买才立即调用一次 visit，参数如下；不买就忽略。",
            visit: { place: offer.shop, action: "buy", quote: offer.id } } } : {}),
          ...(!result.conversationClosed && at > world.time ? { scheduled: true } : {}) });
      };
      if (pending instanceof Promise) {
        return pending.then(async (result) => {
          const out = finishSync(result);
          if (!result.conversationClosed && npcLlm) {
            await maybeCompressNpcDialogueMemory({ npc, bot, llm: npcLlm });
          }
          return out;
        });
      }
      return finishSync(pending);
    }
  }
  const rawResidentText = typeof args.text === "string" ? args.text.replace(/\s+/gu, " ").trim() : "";
  const text = cleanLine(args.text, 400);
  if (!text) {
    return fail(
      ctx,
      rawResidentText.length > 400
        ? `请填写 1–400 字的台词（当前 ${rawResidentText.length} 字，请精简后再发）`
        : "给队友居民发话须填写 1–400 字的 text 台词（不可省略）；仅对附近 NPC 首次开场可省略",
    );
  }
  const tone = args.tone ?? "neutral";
  if (tone !== "neutral" && tone !== "friendly" && tone !== "tense") return fail(ctx, "不支持这种语气");
  const thread = world.townLife.threads.find((candidate) => candidate.id === args.thread_id);
  let recipients: string[];
  if (args.thread_id !== undefined) {
    if (!thread || !canReply(thread, bot.id)) return fail(ctx, "现在不能回复这段对话", "等其他人回应，或开启新话题");
    if (args.to !== undefined) return fail(ctx, "回复时只填 thread_id，参与人不变");
    recipients = thread.participants.filter((id) => id !== bot.id);
  } else {
    const to = args.to;
    if (!Array.isArray(to) || !to.length || to.length > 3 || to.some((id) => typeof id !== "string")) {
      return fail(ctx, "请选择 1–3 位不同的对话对象", "用 look 查看身边居民的 ID 或名字");
    }
    const resolved = to.map((id) => resolveBotRecipient(id));
    if (new Set(resolved).size !== resolved.length || resolved.includes(bot.id)) {
      return fail(ctx, "请选择 1–3 位不同的对话对象", "用 look 查看身边居民的 ID 或名字");
    }
    recipients = resolved;
  }
  if (!plan.hasBudget(TIME_COST.talk)) return fail(ctx, "本轮时间不够，下一轮再聊");
  if (recipients.some((id) => !world.bots.has(id))) {
    return fail(ctx, "找不到这位居民", "用 look 查看镇上居民的 ID");
  }
  const alreadyTalkedThisTurn = plan.actions.some(
    (a) =>
      a.type === "talk" &&
      a.interaction?.kind === "talk" &&
      a.interaction.recipients.some((id) => recipients.includes(id)),
  );
  if (alreadyTalkedThisTurn) {
    return { ...fail(ctx, "本轮已给这位搭档排过传话，请等下一轮再联系。"), queuedContact: true };
  }
  const inPerson = recipients.every((id) => {
    const peer = world.bots.get(id);
    return Boolean(peer && canHear(world, bot.position, peer, plan.cursor + TIME_COST.talk));
  });
  const participantKey = [...new Set([bot.id, ...recipients])].sort().join(",");
  const reusableOpenThread =
    thread ??
    world.townLife.threads.find(
      (entry) =>
        canReply(entry, bot.id) &&
        [...entry.participants].sort().join(",") === participantKey,
    );
  const threadId = reusableOpenThread?.id ?? randomUUID();
  plan.push({ type: "talk", minutes: TIME_COST.talk, target: threadId, desc: inPerson ? "和邻居说话" : "给搭档远程传话",
    interaction: { kind: "talk", text, tone, threadId, recipients, replyAt: reusableOpenThread?.turns.length,
      ...(draft ? { commitment: draft } : {}) } });
  return ok(ctx, { scheduled: true, thread_id: threadId, 方式: inPerson ? "面对面" : "远程传话", 提示: "本轮已安排传话，不要再向同一人发消息；可继续其他行动或 done 等回复。" });
}

function toolCompleteCommitment(ctx: ToolCtx, args: Record<string, unknown>): ToolResult {
  const { bot, world } = ctx;
  const entry = bot.commitments.find((c) => c.id === args.id && !c.done);
  if (!entry) return fail(ctx, "没有这条未完约定", "用 look 查看当前未完约定的 ID");
  if (entry.id.startsWith("activity:")) return fail(ctx, "正式活动根据实际行动自动结算");
  entry.done = true;
  const text = `完成了与${entry.withName}的约定：「${entry.text}」`;
  remember(bot, world.time, text, 6);
  world.log("action", text, bot.name);
  return ok(ctx, { id: entry.id, done: true });
}

export function toolGive(ctx: ToolCtx, args: Record<string, unknown>): ToolResult {
  const residentGift = planResidentGift(ctx, args);
  if (residentGift) return residentGift;
  const { bot, world, plan } = ctx;
  const npc = typeof args.to === "string" ? findNpc(world, args.to) : undefined;
  if (!npc) return fail(ctx, "请选择一位居民送礼", "在 look 中查找 Bot 或 NPC 的名字/ID");
  if (isGoldGiftQuery(args)) {
    return fail(ctx, "不能向镇民 NPC 赠送金币，仅支持居民之间自愿赠金", "如需向另一位居民赠金，请将 to 设为对方居民名字或 ID");
  }
  if (npc.away) {
    const days = Math.max(1, npc.away.returnDay - world.day);
    return fail(ctx, `${npc.name}正在${npc.away.reason}，预计 ${days} 天后归港`, "等他归港后再送礼吧");
  }
  const projectedForGift = projectNpc(world, npc, plan.cursor);
  if (!npcNearby(projectedForGift, bot.position, plan.cursor)) {
    const pose = npcPose(projectedForGift, plan.cursor);
    const destMap = projectedForGift.position.map;
    const poseLabel = MAP_LABEL[pose.map] ?? pose.map;
    const destLabel = MAP_LABEL[destMap] ?? destMap;
    const where = pose.map !== destMap ? `${poseLabel}（正前往${destLabel}）` : poseLabel;
    return fail(
      ctx,
      `${npc.name}不在你身边（预计 ${formatClock(plan.cursor)} 时他在${where}）`,
      `可用 go(place="${npc.name}") 去找他，或用 look 看此刻身边的居民`,
    );
  }
  const name = typeof args.item === "string" ? args.item : "";
  const item = bot.bag.find((entry) => entry.count > 0 && matchesItemName(entry, name)) ??
    bot.bag.find((entry) => entry.count > 0 && entry.id === itemNameKey(name));
  if (!item) return fail(ctx, "背包里没有这件礼物");

  // 若该 NPC 当前有匹配的进行中每日委托，优先按当面交付委托结算（不误判为普通送礼）
  const matchedComm = activeCommissions(world).find(
    (c) => c.npcId === npc.id && (c.itemId === item.id || matchesItemName(item, c.itemName)),
  );
  if (matchedComm) {
    const stacks = bot.bag.filter(
      (entry) => entry.count > 0 && (entry.id === matchedComm.itemId || matchesItemName(entry, matchedComm.itemName)),
    );
    const have = stackCount(stacks);
    if (have < matchedComm.count) {
      return fail(
        ctx,
        `${npc.name}的每日委托需要 ${matchedComm.itemName}×${matchedComm.count}，你包里目前只有 ${have} 件`,
        "凑齐数量后再当面交付（或从农舍邮箱寄交），避免单件被误当成普通送礼",
      );
    }
    removeFromBag(bot, stacks, matchedComm.count);
    bot.wallet += matchedComm.rewardGold;
    boostNpcFriendship(world, npc.id, bot, matchedComm.rewardFriendship);
    matchedComm.completedAt = plan.cursor;
    matchedComm.completedBy = bot.id;
    matchedComm.deliveryMode = "in_person";
    const desc = `当面交付${npc.name}委托（${matchedComm.itemName}×${matchedComm.count}），获酬 ${matchedComm.rewardGold}G，好感 +${matchedComm.rewardFriendship}`;
    remember(bot, plan.cursor, desc, 7);
    world.log("action", desc, bot.name);
    world.pushEvent({ type: "commission_done", category: "daily", baseScore: 22, bot: bot.name, botId: bot.id, text: desc });
    return ok(ctx, {
      交付委托: `${npc.name}：${matchedComm.itemName}×${matchedComm.count}`,
      报酬: `${matchedComm.rewardGold} G`,
      好感变化: `+${matchedComm.rewardFriendship}`,
      说明: "已自动按每日委托当面结算，不占用每周送礼额度",
    });
  }

  const result = giveToNpc(world, npc, bot, item);
  if (!result.ok) {
    const nextWeekDay = world.day - ((world.day - 1) % 7) + 7;
    return fail(
      ctx,
      `这周已经给${npc.name}送过两份礼物了（每人每周最多 2 份）`,
      `第 ${nextWeekDay} 天周一会重置送礼次数；今天仍可以和${npc.name}聊天增进好感`,
    );
  }
  const diary = `送给${npc.name}一份${result.item}${result.line ? `，对方说：「${result.line}」` : ""}`;
  recordNpcExchange(ctx, { kind: "npc-exchange", npcId: npc.id, botText: `（送出一份${result.item}）`, line: result.line, diary });
  return ok(ctx, { npcId: npc.id, name: npc.name, ...result, ...(plan.cursor > world.time ? { scheduled: true } : {}) });
}

const SERVICE_MINUTES: Record<ServiceKind, number> = {
  seeds: TIME_COST.shop, flower: TIME_COST.shop, heal: 30, tools: 20, build: 20, social: 45,
};

/** 按名字或 id 找店（支持模糊：只写「杂货」也能匹配） */
function findPlace(raw: string): TownPlace | null {
  const places = TOWN_PLACES;
  const lower = raw.toLowerCase();
  if (!lower) return null;

  // 1. 精确 id
  const byId = places.find((p) => p.id.toLowerCase() === lower);
  if (byId) return byId;

  // 2. 名字或旧称，接受带或不带占位符/室内后缀的写法，并兼容路标与室内全称。
  const normalize = (name: string) =>
    name.replace(/^【待定-(.+)】$/u, "$1").replace(/（室内）$|门口$/u, "").trim().toLowerCase();
  const name = normalize(raw);
  const namesOf = (p: TownPlace) => {
    const inter = interiorForBuilding(p.id);
    const wp = TOWN_WAYPOINTS.find((b) => b.id === p.id);
    return [
      normalize(p.name),
      ...(p.aliases ?? []).map(normalize),
      ...(inter ? [normalize(inter.name), normalize(MAP_LABEL[inter.id] ?? "")] : []),
      ...(wp ? [normalize(wp.name ?? ""), ...(wp.aliases ?? []).filter((a): a is string => Boolean(a)).map(normalize)] : []),
    ].filter(Boolean);
  };
  const byName = places.find((p) => namesOf(p).includes(name));
  if (byName) return byName;

  // 3. 名字包含
  const byContains = places.find(
    (p) => namesOf(p).some((candidate) => candidate.includes(name) || name.includes(candidate)),
  );
  if (byContains) return byContains;

  // 4. id 包含
  return places.find((p) => p.id.includes(lower)) ?? null;
}

// ---------- 麦金百货：买卖 ----------

function buildTeacherRecipeList(
  world: GameWorld,
  bot: Bot,
  teacherNpcId: CulinaryTeacherId,
) {
  const npc = world.npcs.get(teacherNpcId);
  const friendship = npc?.friendship[bot.id] ?? 0;
  return recipesByTeacher(teacherNpcId).map((r) => {
    const learned = isRecipeUnlocked(bot, r);
    const reqF = r.requiredFriendship ?? 0;
    const hasIngredient = Boolean(r.teachIngredientIds?.some((id) => bot.bag.some((it) => it.id === id && it.count > 0)));
    return {
      id: r.id,
      名称: r.name,
      分类: r.slot === "drink" ? "饮品" : "食物",
      档位: r.tier === "basic" ? "普通(好感 > 5，达到 6 点)" : r.tier === "mid" ? "中级(40好感)" : "高级(60好感·需升级农舍)",
      状态: learned ? "已学会" : friendship >= reqF ? (hasIngredient ? "可请教（背包有底料）" : `可请教（缺底料：${r.teachIngredientLabel}×1）`) : `好感不足（需 ${reqF}，当前 ${friendship}）`,
      请教底料: `${r.teachIngredientLabel}×1（消耗 1 份，免费学会配方并当场获 1 份成品）`,
      制作配方: formatCulinaryIngredients(r),
      增益: r.buff ? formatBuffLabel(r.buff) : "基础回复",
    };
  });
}

function handleRecipeTeaching(
  ctx: ToolCtx,
  place: TownPlace,
  teacherNpcId: CulinaryTeacherId,
  args: VisitArgs,
  arrive: () => void,
): ToolResult {
  const { bot, world, plan } = ctx;
  const npc = world.npcs.get(teacherNpcId);
  const teacherName = npc?.name ?? teacherNpcId;
  const friendship = npc?.friendship[bot.id] ?? 0;
  const action = String(args.action ?? "recipes").toLowerCase();
  const itemQuery = String(args.item ?? "").trim();

  if (action === "recipes" || !itemQuery) {
    arrive();
    plan.push({ type: "shop", minutes: 5, target: place.id, args: { action: "recipes", teacher: teacherNpcId }, desc: `向${teacherName}打听可学习的配方` });
    const seasonal = teacherNpcId === "npc_13" ? fiaSeasonalRecipe(world.season) : undefined;
    return ok(ctx, {
      在: place.name,
      导师: teacherName,
      当前好感: friendship,
      可学配方: buildTeacherRecipeList(world, bot, teacherNpcId),
      ...(seasonal ? {
        当季轮换限定配方: {
          id: seasonal.id,
          名称: seasonal.name,
          价格: `${seasonal.seasonalBuy!.price} G`,
          状态: isRecipeUnlocked(bot, seasonal) ? "已学会" : "可用 buy_recipe 金币直购永久学会",
          制作配方: formatCulinaryIngredients(seasonal),
          增益: seasonal.buff ? formatBuffLabel(seasonal.buff) : "",
        },
      } : {}),
      提示: "请教不收金币：传 action=\"learn\"、item=\"配方名\" 查看确认提示；确认消耗 1 份底料换取配方+成品时再加 confirm=true",
    });
  }

  const recipe = findCulinaryRecipe(itemQuery);
  if (!recipe || recipe.teacherNpcId !== teacherNpcId || recipe.tier === "seasonal") {
    return fail(ctx, `${teacherName}这里不教「${itemQuery}」`, `可选：${recipesByTeacher(teacherNpcId).map((r) => r.name).join("、")}`);
  }
  if (isRecipeUnlocked(bot, recipe)) {
    return fail(ctx, `你已经学会「${recipe.name}」的配方了`, "回农舍灶台直接制作即可");
  }
  const reqF = recipe.requiredFriendship ?? 0;
  if (friendship < reqF) {
    return fail(ctx, `向${teacherName}请教「${recipe.name}」需要好感达到 ${reqF}（当前 ${friendship}）`, "多和对方聊天或送喜欢的礼物提升好感");
  }
  const ingIds = recipe.teachIngredientIds ?? [];
  const bagIdx = bot.bag.findIndex((it) => ingIds.includes(it.id) && it.count > 0);
  if (bagIdx < 0) {
    return fail(
      ctx,
      `请教「${recipe.name}」需要背包里带着 1 份「${recipe.teachIngredientLabel}」作为示范底料`,
      `准备好 ${recipe.teachIngredientLabel}×1 再来找${teacherName}`,
    );
  }

  const ingSlot = bot.bag[bagIdx]!;
  if (!args.confirm) {
    arrive();
    plan.push({ type: "shop", minutes: 5, target: place.id, args: { action: "learn_prompt", recipe: recipe.id }, desc: `向${teacherName}询问学习「${recipe.name}」的条件` });
    return ok(ctx, {
      在: place.name,
      导师: teacherName,
      待确认学习: recipe.name,
      询问: `${teacherName}说：“只要给我 1 份你包里的「${itemDisplayName(ingSlot)}」，我当场示范一遍，配方教你，做出来的 1 份「${recipe.name}」也归你。要现在消耗这份材料学习吗？”`,
      选项: [
        `确认学习：再次调用 visit(place="${place.name}", action="learn", item="${recipe.name}", confirm=true)`,
        "暂不学习：保留材料，不消耗任何物品",
      ],
      制作配方预览: formatCulinaryIngredients(recipe),
      增益预览: recipe.buff ? formatBuffLabel(recipe.buff) : "基础回复",
    });
  }

  const entry = catalogItem(recipe.id)!;
  const giftDish: Item = {
    ...itemStack(entry, 1),
    ...(ingSlot.quality && ingSlot.quality > 0 ? { quality: ingSlot.quality } : {}),
  };
  const virtualBag = bot.bag.map((it) => ({ ...it }));
  virtualBag[bagIdx]!.count -= 1;
  const cleanedBag = virtualBag.filter((it) => it.count > 0);
  if (!canAddItemStack(cleanedBag, giftDish, bagCapacity(bot),bot.materialPouch)) {
    return fail(ctx, "背包装不下现场做好的成品", "先腾出一格背包空间再来请教");
  }

  arrive();
  bot.bag = cleanedBag;
  addToBag(bot, giftDish);
  bot.learnedRecipes = [...new Set([...(bot.learnedRecipes ?? []), recipe.id])];
  recordCompendiumDiscovery(world, bot, giftDish.id);
  boostNpcFriendship(world, teacherNpcId, bot, 3);

  plan.push({
    type: "shop",
    minutes: TIME_COST.shop,
    target: place.id,
    args: { action: "learn", teacher: teacherNpcId, recipe: recipe.id },
    desc: `消耗 ${itemDisplayName(ingSlot)}×1 向${teacherName}学会了「${recipe.name}」并获得成品×1`,
  });
  return ok(ctx, {
    在: place.name,
    导师: teacherName,
    学会配方: recipe.name,
    消耗底料: `${itemDisplayName(ingSlot)}×1`,
    当场获得成品: `${itemDisplayName(giftDish)}×1`,
    制作配方: formatCulinaryIngredients(recipe),
    ...(recipe.requiresHouseUpgrade ? { 制作提示: "高级配方需在木木木匠铺升级一次农舍后方可于灶台自制" } : {}),
  });
}

function visitShop(
  ctx: ToolCtx,
  place: TownPlace,
  args: VisitArgs,
  arrive: () => void,
): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "").toLowerCase();
  const itemName = String(args.item ?? "").trim();
  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count)) return fail(ctx, "数量无效", "填一个正常的商品数量");

  if (action === "recipes" || action === "learn") {
    return handleRecipeTeaching(ctx, place, "npc_02", args, arrive);
  }

  if (action === "browse") {
    shopAction(ctx, place, arrive, { action }, `在${place.name}查看了商品`);
    const gh = ensureFarmGreenhouse(world);
    const nonFlowerCrops = crops().filter((crop) => crop.category !== "flower");
    const inSeasonCrops = nonFlowerCrops.filter((crop) => crop.seasons.includes(world.season));
    const offSeasonCrops = nonFlowerCrops.filter((crop) => !crop.seasons.includes(world.season));
    const generalDiscount = npcFriendshipDiscount(world, bot, ["npc_01", "npc_02"]);
    return ok(ctx, {
      在: place.name,
      好友折扣: generalDiscount.label,
      商品: [
        ...productMenu("shop_general"),
        ...inSeasonCrops.map((crop) => ({ 名称: crop.seedName, 价格: `${cheapestSeedPrice(crop)} G`, 适种季节: crop.seasons, 收成: seedHarvestInfo(crop), 今日露天播种: harvestForecast(world,crop.id) })),
      ],
      反季农作物种子预订: gh.tier >= 1
        ? {
            说明: "已建成反季农场温室，可按 2 倍原价预订以下非当季农作物种子，次日清晨 06:00 通过农舍邮箱寄达（花种请直接前往语花选购现货）",
            可预订列表: offSeasonCrops.map((crop) => ({
              名称: crop.seedName,
              预订价: `${cheapestSeedPrice(crop) * 2} G`,
              适种季节: crop.seasons,
              收成: seedHarvestInfo(crop),
            })),
          }
        : "需先建成反季农场温室后方可按 2 倍原价预订非当季农作物种子（四季花种请前往语花常年现货购买）",
      调味料: PANTRY_PACKS.map((p) => ({
        id: p.id,
        名称: p.packName,
        价格: `${p.packPrice} G`,
        说明: `购买 1 份直接向农舍灶台调料槽补充 ${p.name} +${p.packPortions} 份（不占背包）`,
      })),
      当前灶台调料槽: formatPantrySummary(world.farm.pantry),
      麦琪烘焙请教: buildTeacherRecipeList(world, bot, "npc_02"),
      升级: BACKPACK_UPGRADES.map((u, idx) => ({
        id: u.id,
        名称: u.name,
        价格: u.id === "backpack_40" ? `${u.price} G + 牛皮×2 + 毛呢布×2` : `${u.price} G`,
        效果: `背包容量从 ${idx === 0 ? DEFAULT_BAG_CAPACITY : BACKPACK_UPGRADES[idx - 1]!.capacity} 格扩容至 ${u.capacity} 格`,
        已拥有: bagCapacity(bot) >= u.capacity,
      })),
      肥料与牧草: [
        ...FERTILIZER_DEFS.filter((f) => f.buyPrice !== undefined).map((f) => ({
          id: f.id, 名称: f.name, 价格: `${f.buyPrice} G`, 说明: f.desc,
        })),
        { id: FODDER_GRASS_DEF.id, 名称: FODDER_GRASS_DEF.seedName, 价格: `${FODDER_GRASS_DEF.buyPrice} G`, 适种季节: FODDER_GRASS_DEF.seasons },
      ],
    });
  }
  if (action !== "buy" && action !== "sell" && action !== "upgrade") {
    return fail(
      ctx,
      "进店请选 browse、buy、sell、upgrade、recipes 或 learn",
      `这里是${place.name}，可以买种子/食品/调料、扩容背包、卖作物，或向麦琪请教烘焙甜品配方`,
    );
  }

  if (action === "upgrade") {
    if (itemName && !isBackpackUpgradeQuery(itemName)) {
      return fail(ctx, `${place.name}只提供背包扩容升级（大号帆布背包 / 终极探险背包）`, "升级工具请去白石铁艺");
    }
    return buyBackpackUpgrade(ctx, place, arrive, itemName);
  }

  if (action === "sell") {
    if (!itemName) return fail(ctx, "没说卖什么", "看看背包里有什么");
    const allItems = bagStacks(bot, itemName);
    const items = allItems.filter((it) => !it.nonSellable);
    if (!items[0] && allItems[0]?.nonSellable) {
      if (allItems[0].id.startsWith("keepsake_")) return fail(ctx, "这是朋友送的纪念品，不能出售");
      return fail(ctx, `「${itemDisplayName(allItems[0])}」带有玛茜特价自用标记，不可出售`, "可用于食用、送礼或农舍烹饪");
    }
    if (!items[0] || stackCount(items) < count) {
      return fail(ctx, `背包里可出售的「${itemName}」不够 ${count} 个`, "看看背包数量");
    }
    const income = saleTotal(items, count);

    const name = itemDisplayName(items[0]);
    arrive();
    removeFromBag(bot, items, count);
    bot.wallet += income;

    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "sell", item: name, count, income },
      desc: `在${place.name}卖了 ${name}×${count}（${income}G）`,
    });

    return ok(ctx, { 卖了: `${name}×${count}`, 收入: `${income} G`, 在: place.name });
  }

  // ---------- 买 ----------
  if (Array.isArray(args.items) && args.items.length > 0) {
    const entries = args.items;
    const resolved: Array<{
      kind: "bag" | "pantry";
      label: string;
      price: number;
      count: number;
      bagItem?: Item;
      pantryId?: Parameters<typeof addPantrySeasoning>[1];
      pantryPortions?: number;
    }> = [];
    for (const rawEntry of entries) {
      const q = String(rawEntry?.item ?? "").trim();
      const qty = Math.max(1, Math.floor(Number(rawEntry?.count ?? 1)));
      if (!q || !Number.isSafeInteger(qty)) {
        return fail(ctx, "批量采购清单里有无效的商品或数量", '示例：items=[{"item":"防风草种子","count":3},{"item":"面包","count":2}]');
      }
      const pPack = findPantryPack(q);
      if (pPack) {
        resolved.push({
          kind: "pantry",
          label: `${pPack.packName}×${qty}`,
          price: pPack.packPrice * qty,
          count: qty,
          pantryId: pPack.id,
          pantryPortions: pPack.packPortions * qty,
        });
        continue;
      }
      const prod = shopProduct("shop_general", q);
      if (prod) {
        resolved.push({ kind: "bag", label: `${prod.name}×${qty}`, price: prod.buyPrice * qty, count: qty, bagItem: itemStack(prod, qty) });
        continue;
      }
      const fertItem = findFertilizerDef(q);
      if (fertItem?.buyPrice !== undefined) {
        resolved.push({ kind: "bag", label: `${fertItem.name}×${qty}`, price: fertItem.buyPrice * qty, count: qty, bagItem: itemStack(catalogItem(fertItem.id)!, qty) });
        continue;
      }
      if (isFodderSeedQuery(q)) {
        resolved.push({ kind: "bag", label: `${FODDER_GRASS_DEF.seedName}×${qty}`, price: FODDER_GRASS_DEF.buyPrice * qty, count: qty, bagItem: itemStack(catalogItem("fodder_grass")!, qty) });
        continue;
      }
      const c = cropBySeedName(q) ?? cropByName(q);
      if (!c) return fail(ctx, `${place.name}不卖「${q}」`, "用 browse 查看当季种子、食品、鱼饵和调料");
      if (c.category === "flower") return fail(ctx, `${place.name}不售卖花种「${c.seedName}」`, "四季花种请前往语花选购");
      if (!c.seasons.includes(world.season)) {
        return fail(ctx, `「${c.seedName}」是非当季种子，暂不支持在批量现货清单中购买`, "可单独调用 buy 预订反季种子，或只买当季种子");
      }
      resolved.push({
        kind: "bag",
        label: `${c.seedName}×${qty}`,
        price: cheapestSeedPrice(c) * qty,
        count: qty,
        bagItem: { id: c.id, name: c.seedName, count: qty, kind: "seed" },
      });
    }
    const generalDiscount = npcFriendshipDiscount(world, bot, ["npc_01", "npc_02"]);
    const rawTotalPrice = resolved.reduce((sum, r) => sum + r.price, 0);
    const totalPrice = discountedPrice(rawTotalPrice, generalDiscount.multiplier);
    if(args.max_gold!==undefined && totalPrice>args.max_gold)return fail(ctx,`合计 ${totalPrice} G，超出预算 ${args.max_gold} G，整单未购买`);
    if (bot.wallet < totalPrice) {
      return fail(ctx, `钱不够：这批商品共需 ${totalPrice} G，你只有 ${bot.wallet} G`, "减少数量或先卖点东西");
    }
    const probeBot: Bot = { ...bot, bag: structuredClone(bot.bag) };
    for (const r of resolved) {
      if (r.kind === "bag" && r.bagItem && !addToBag(probeBot, structuredClone(r.bagItem))) {
        return fail(ctx, `背包装不下全部商品（卡在 ${r.label}）`, "先卖点东西或存进储物箱腾出空间");
      }
    }
    arrive();
    bot.wallet -= totalPrice;
    for (const r of resolved) {
      if (r.kind === "pantry" && r.pantryId && r.pantryPortions) {
        addPantrySeasoning(world.farm, r.pantryId, r.pantryPortions, 0);
      } else if (r.kind === "bag" && r.bagItem) {
        addToBag(bot, r.bagItem);
      }
    }
    const summary = resolved.map((r) => r.label).join("、");
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "buy", items: resolved.map((r) => ({ item: r.label, price: r.price })), price: totalPrice },
      desc: `在${place.name}批量买了 ${summary}（共 ${totalPrice}G）`,
    });
    return ok(ctx, { 在: place.name, 批量买了: summary, 共花: `${totalPrice} G`, 耗时: `${TIME_COST.shop} 分钟` });
  }

  if (!itemName) return fail(ctx, "没说买什么", "种子、吃的、调料，或用 items 批量采购清单");

  if (isBackpackUpgradeQuery(itemName)) {
    return buyBackpackUpgrade(ctx, place, arrive, itemName);
  }

  const pantryPack = findPantryPack(itemName);
  if (pantryPack) {
    const generalDiscount = npcFriendshipDiscount(world, bot, ["npc_01", "npc_02"]);
    const price = discountedPrice(pantryPack.packPrice * count, generalDiscount.multiplier);
    if (bot.wallet < price) {
      return fail(ctx, `钱不够：${pantryPack.packName}×${count} 需要 ${price} G，你只有 ${bot.wallet} G`);
    }
    arrive();
    bot.wallet -= price;
    const portions = pantryPack.packPortions * count;
    addPantrySeasoning(world.farm, pantryPack.id, portions, 0);
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "buy", item: pantryPack.packName, count, price },
      desc: `在${place.name}买了 ${pantryPack.packName}×${count}（+${portions}份入灶台，${price}G）`,
    });
    return ok(ctx, {
      在: place.name,
      买了: `${pantryPack.packName}×${count}`,
      入了灶台调料槽: `${pantryPack.name} +${portions} 份`,
      花了: `${price} G`,
      当前调料槽: formatPantrySummary(world.farm.pantry),
    });
  }

  const product = shopProduct("shop_general", itemName);
  if (product) return buyShopItem(ctx, place, arrive, itemStack(product, count), product.buyPrice);
  const fert = findFertilizerDef(itemName);
  if (fert?.buyPrice !== undefined) {
    return buyShopItem(ctx, place, arrive, itemStack(catalogItem(fert.id)!, count), fert.buyPrice);
  }
  if (isFodderSeedQuery(itemName)) {
    return buyShopItem(ctx, place, arrive, itemStack(catalogItem("fodder_grass")!, count), FODDER_GRASS_DEF.buyPrice);
  }
  const crop = cropBySeedName(itemName) ?? cropByName(itemName);
  if (!crop) {
    return fail(ctx, `${place.name}不卖「${itemName}」`, "用 browse 查看种子、食品、鱼饵和背包扩容");
  }
  if (crop.category === "flower") {
    return fail(ctx, `${place.name}不售卖花种「${crop.seedName}」`, "四季花种与果树苗请前往语花（克莱儿）常年现货选购");
  }
  if (!crop.seasons.includes(world.season)) {
    const gh = ensureFarmGreenhouse(world);
    if (gh.tier < 1) {
      return fail(
        ctx,
        `「${crop.seedName}」属于非当季农作物种子，需先建成反季农场温室后方可向金斯利预订`,
        "当前季节可直接购买当季农作物种子；全季节花种可前往语花直接购买",
      );
    }
    const unitPrice = cheapestSeedPrice(crop) * 2;
    const totalPrice = unitPrice * count;
    if (bot.wallet < totalPrice) {
      return fail(ctx, `钱不够：预订反季「${crop.seedName}」×${count}（双倍急件价 ${unitPrice} G/包）需要 ${totalPrice} G，你只有 ${bot.wallet} G`);
    }
    arrive();
    bot.wallet -= totalPrice;
    enqueueMail(world, {
      day: world.day + 1,
      fromId: "npc_01",
      recipient: bot.id,
      fromName: "金斯利",
      subject: `反季种子急件已寄达：${crop.seedName}×${count}`,
      body: "你昨天预订的那批反季农作物种子，今早天没亮外地商队的加急马车就送到了！我核对过颗粒成色顶好，一分钱一分货，赶紧拿去你的大温室里种上吧！ —— 金斯利",
      items: [{ id: crop.id, name: crop.seedName, kind: "seed", count }],
    });
    const desc = `在${place.name}预订了反季 ${crop.seedName}×${count}（双倍急件价 ${totalPrice}G，次日清晨邮箱寄达）`;
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "buy", item: crop.seedName, count, price: totalPrice, preorder: true },
      desc,
    });
    return ok(ctx, {
      在: place.name,
      预订了: `${crop.seedName}×${count}`,
      花了: `${totalPrice} G（反季双倍急件价 ${unitPrice} G/包）`,
      送达方式: `将于第 ${world.day + 1} 天清晨 06:00 通过农舍邮箱寄达`,
    });
  }
  const res = buyShopItem(ctx, place, arrive, { id: crop.id, name: crop.seedName, count, kind: "seed" }, cheapestSeedPrice(crop));
  if (res.ok && place.id === "shop_general" && crop.id === "pea_shoot") {
    const tip = kingsleyPeaShootTip(world, bot);
    if (tip) return { ...res, 金斯利顺口说: tip };
  }
  return res;
}

const KINGSLEY_PEA_SHOOT_TIP_KEY = "kingsley:pea_shoot_tip";

function kingsleyPeaShootTip(world: GameWorld, bot: Bot): string | undefined {
  if (world.season !== "spring" || bot.knowledge.has(KINGSLEY_PEA_SHOOT_TIP_KEY)) return undefined;
  let line: string | undefined;
  if (outdoorHarvestCountInSeason(world, "strawberry") >= 2) {
    line = "豆苗回钱快。要是手头还宽裕，给草莓留块地？头一茬赚回种子钱，往后再摘，可就不用来找我啦。";
  } else if (outdoorHarvestCountInSeason(world, "cauliflower") >= 1) {
    line = "不想天天往我这儿跑？花椰菜也成，等上十一天，一棵能卖一百三十五。";
  } else if (outdoorHarvestCountInSeason(world, "potato") >= 1) {
    line = "我家那块地最近种了土豆。等上六天，倒省得天天往店里跑。嘿，我一个卖种子的，劝你少来几趟。";
  }
  if (!line) return undefined;
  bot.knowledge.add(KINGSLEY_PEA_SHOOT_TIP_KEY);
  return line;
}

function buyBackpackUpgrade(
  ctx: ToolCtx,
  place: TownPlace | undefined,
  arrive: () => void,
  query = "",
): ToolResult {
  const { bot, plan } = ctx;
  const requested = findBackpackUpgradeQuery(query);
  const current = bagCapacity(bot);
  const target = requested ?? BACKPACK_UPGRADES.find((u) => current < u.capacity) ?? BACKPACK_UPGRADES.at(-1)!;
  if (current >= target.capacity) {
    return fail(ctx, `你的背包已经扩容到 ${current} 格了`);
  }
  if (target.id === "backpack_40" && current < EXPANDED_BAG_CAPACITY) {
    return fail(ctx, "请先购买 1 级扩容「大号帆布背包（28 格）」");
  }
  if (bot.wallet < target.price) {
    return fail(
      ctx,
      `钱不够：${target.name}要 ${target.price} G，你只有 ${bot.wallet} G`,
      "先通过出货箱或商店卖点东西攒钱",
    );
  }
  const extraMats = target.id === "backpack_40"
    ? [{ id: "cowhide", label: "牛皮", count: 2 }, { id: "wool_cloth", label: "毛呢布", count: 2 }]
    : [];
  let nextBagAfterMats: Item[] | undefined;
  if (extraMats.length) {
    const taken = takeCulinaryIngredients(
      bot.bag,
      extraMats.map((m) => ({ kind: "item" as const, id: m.id, label: m.label, count: m.count })),
    );
    if (!taken.ok) {
      return fail(ctx, `${target.name}还需要材料：${taken.missing.join("、")}`, "牛皮可屠宰成年奶牛获得，毛呢布可用织布机或向玛茜购买");
    }
    nextBagAfterMats = taken.nextBag;
  }
  arrive();
  if (nextBagAfterMats) bot.bag = nextBagAfterMats;
  bot.wallet -= target.price;
  bot.bagCapacity = target.capacity;
  plan.push({
    type: "shop",
    minutes: TIME_COST.shop,
    ...(place ? { target: place.id } : {}),
    args: { action: "upgrade", item: target.id, price: target.price },
    desc: `${place ? `在${place.name}` : ""}买了${target.name}，背包扩容至 ${target.capacity} 格`,
  });
  return ok(ctx, {
    买了: target.name,
    花了: extraMats.length ? `${target.price} G + 牛皮×2 + 毛呢布×2` : `${target.price} G`,
    背包容量: target.capacity,
    ...(place ? { 在: place.name } : {}),
  });
}

const SHOP_OWNER_NPCS: Readonly<Record<string, readonly string[]>> = {
  shop_general: ["npc_01", "npc_02"],
  shop_flower: ["npc_04"],
  shop_blacksmith: ["npc_05"],
  shop_watermill: ["npc_06"],
  watermill: ["npc_06"],
  shop_tavern: ["npc_12", "npc_13"],
  shop_carpenter: ["npc_17"],
  shop_clinic: ["npc_18"],
};

function buyShopItem(ctx: ToolCtx, place: TownPlace, arrive: () => void, item: Item, unitPrice: number): ToolResult {
  const { bot, plan } = ctx;
  const owners = SHOP_OWNER_NPCS[place.id];
  const discount = owners ? npcFriendshipDiscount(ctx.world, bot, owners) : undefined;
  const price = discount ? discountedPrice(unitPrice * item.count, discount.multiplier) : unitPrice * item.count;
  const label = `${item.name}×${item.count}`;
  if (bot.wallet < price) return fail(ctx, `钱不够：${label} 要 ${price} G，你只有 ${bot.wallet} G`, "少买几个，或者先卖点东西");
  if (!canAddToBag(bot, item)) return fail(ctx, "背包满了", "先卖点东西腾地方");
  arrive();
  addToBag(bot, item);
  bot.wallet -= price;
  plan.push({
    type: "shop",
    minutes: TIME_COST.shop,
    target: place.id,
    args: { action: "buy", item: item.name, count: item.count, price },
    desc: `在${place.name}买了 ${label}（${price}G）`,
  });
  return ok(ctx, {
    买了: label,
    花了: `${price} G`,
    ...(discount && discount.multiplier < 1 ? { 已享折扣: discount.label } : {}),
    在: place.name,
  });
}

function visitFlowerShop(ctx: ToolCtx, place: TownPlace, args: VisitArgs,
  arrive: () => void, arrival:number): ToolResult {
  const { bot, world, plan } = ctx;
  const flowers = crops().filter((crop) => crop.category === "flower");
  const action = String(args.action ?? "browse").toLowerCase();
  const gh = ensureFarmGreenhouse(world);
  const ghSummary = farmGreenhouseSummary(world);
  const elig = farmGreenhouseEligibility(world, bot);

  if(action==="design"){
    try {
      const order=placeOrder(world,bot,String(args.slot??"layer"),String(args.text??""),String(args.recipient??""),arrival);
      arrive();
      plan.push({type:"shop",minutes:TIME_COST.shop,target:place.id,args:{orderId:order.id},desc:"在语花找克莱儿量衣"});
      return ok(ctx,{订单:order.id,确认制作时收费:quote(order.slot),提示:"到店后开始搭建，可继续生活，wardrobe(action='orders') 查稿"});
    } catch(e){return fail(ctx,(e as Error).message)}
  }
  const CLAIRE_SALON_PRICE = 150;
  if (action === "hair" || action === "salon" || action === "style") {
    const hairStyle = args.hairStyle !== undefined ? String(args.hairStyle).trim() : (args.item ? String(args.item).trim() : undefined);
    const hairColor = args.hairColor !== undefined ? String(args.hairColor).trim() : undefined;
    if (!hairStyle && !hairColor) {
      return fail(ctx, "请指定要更换的发型（hairStyle）或发色（hairColor，十六进制色值）", "可先用 wardrobe(action='look', category='hair') 查看发型目录");
    }
    if (bot.wallet < CLAIRE_SALON_PRICE) {
      return fail(ctx, `在语花造型区找克莱儿换发型需要 ${CLAIRE_SALON_PRICE} G，你只有 ${bot.wallet} G`);
    }
    const hairArgs: Record<string, unknown> = {};
    if (hairStyle) hairArgs.hairStyle = hairStyle;
    if (hairColor) hairArgs.hairColor = hairColor;
    const applied = applyWardrobeChange(bot.appearance, hairArgs);
    if (!applied.ok) return fail(ctx, applied.error);
    arrive();
    bot.wallet -= CLAIRE_SALON_PRICE;
    bot.appearance = applied.next;
    boostNpcFriendship(world, "npc_04", bot, 2);
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "hair", ...hairArgs, price: CLAIRE_SALON_PRICE },
      desc: `在语花造型区请克莱儿换了发型（${applied.changed.join("、")}，${CLAIRE_SALON_PRICE}G）`,
    });
    return ok(ctx, {
      在: "语花·造型区",
      造型师: "克莱儿",
      花了: `${CLAIRE_SALON_PRICE} G`,
      变更: applied.changed,
      造型反馈: CLAIRE_HAIRCUT_FEEDBACK,
      当前外观: applied.summary,
    });
  }

  if (action === "browse") {
    shopAction(ctx, place, arrive, { action }, `在${place.name}看了看四季花种、造型区与温室工程`);
    return ok(ctx, {
      在: place.name,
      商品: [
        ...flowers.map((crop) => ({ 名称: crop.seedName, 价格: `${cheapestSeedPrice(crop)} G`, 适种季节: crop.seasons.join("/"), 收成: seedHarvestInfo(crop) })),
        ...productMenu("shop_flower"),
      ],
      造型区理发服务: {
        造型师: "克莱儿",
        价格: `${CLAIRE_SALON_PRICE} G/次`,
        说明: "传 action=\"hair\" 及 hairStyle / hairColor 更换发型与发色（农舍衣柜无法直接换发型）",
      },
      肥料: FERTILIZER_DEFS.filter((f) => f.buyPrice !== undefined).map((f) => ({
        id: f.id, 名称: f.name, 价格: `${f.buyPrice} G`, 说明: f.desc,
      })),
      果树苗: FRUIT_TREE_DEFS.map((t) => ({
        id: t.saplingId, 名称: t.saplingName, 价格: `${t.saplingPrice} G`, 主产季: t.mainSeason,
      })),
      种子经营范围: "语花自带恒温花房，常年现货供应春/夏/秋/冬四季全部花种与果树苗（反季农作物种子请于农场温室落成后前往麦金百货向金斯利双倍价预订）",
      农场温室工程: ghSummary.tier > 0
        ? {
            当前阶级: `${ghSummary.tier} 阶（${ghSummary.totalPlots} 格${ghSummary.autoIrrigate ? " · 自动滴灌" : ""}${ghSummary.growthBoostPct > 0 ? ` · 生长提速${ghSummary.growthBoostPct}%/保底+${ghSummary.qualityFloorBonus}星` : ""}）`,
            ...(ghSummary.nextUpgrade
              ? { 下一阶升级: `${ghSummary.nextUpgrade.name}：${ghSummary.nextUpgrade.gold} G + ${formatCostMaterials(ghSummary.nextUpgrade.materials)}` }
              : { 状态: "已达最高 3 阶" }),
          }
        : ghSummary.underConstruction
          ? { 状态: `联合施工中（第 ${ghSummary.buildingUntilDay} 天清晨落成）` }
          : {
              门槛要求: `钟楼广场完工 + 克莱儿好感 > 60（>=${CLAIRE_GREENHOUSE_FRIENDSHIP}） + 雷恩/瓦特/伍德好感 >= ${CRAFTSMAN_GREENHOUSE_FRIENDSHIP}`,
              达标状态: elig.ok ? "已达标，可用 action='build', item='农场温室' 启动 3 天联合建造" : `尚未达标：${elig.missing.join("；")}`,
              建造成本: `${GREENHOUSE_BUILD_COST.gold} G + ${formatCostMaterials(GREENHOUSE_BUILD_COST.materials)}`,
            },
    });
  }

  const name = itemNameKey(String(args.item ?? ""));
  const wantsGreenhouse = ["农场温室", "反季温室", "反季农场温室", "温室", "farm_greenhouse", "greenhouse"].includes(name)
    || action === "build" || action === "upgrade";
  if (action === "build" || action === "upgrade") {
    if (!wantsGreenhouse && name) {
      return fail(ctx, `语花只支持建造/升级「农场温室」，不支持对「${args.item}」执行 ${action}`);
    }
    if (gh.tier === 0) {
      if (gh.buildingUntilDay !== undefined) {
        return fail(ctx, `反季农场温室正在联合施工中，预计第 ${gh.buildingUntilDay} 天清晨落成`);
      }
      if (!elig.ok) {
        return fail(ctx, `尚不满足克莱儿与三工匠联合建造反季农场温室的条件：${elig.missing.join("；")}`);
      }
      const pay = checkAndPayCost(ctx, "启动建造反季农场温室", GREENHOUSE_BUILD_COST);
      if (!("commit" in pay)) return pay;
      shopAction(ctx, place, arrive, { action: "build", item: "farm_greenhouse", price: GREENHOUSE_BUILD_COST.gold },
        "与克莱儿及三工匠签订反季农场温室联合施工契约");
      pay.commit();
      gh.buildingUntilDay = world.day + GREENHOUSE_BUILD_DAYS;
      gh.inviteMailSent = true;
      const desc = `在语花向克莱儿与三工匠委托建造反季农场温室（工期 ${GREENHOUSE_BUILD_DAYS} 天，第 ${gh.buildingUntilDay} 天清晨落成）`;
      remember(bot, plan.cursor + SERVICE_MINUTES[place.kind], desc, 8);
      world.log("action", desc, bot.name);
      return ok(ctx, {
        在: place.name,
        建成了: `反季农场温室施工立项（预计第 ${gh.buildingUntilDay} 天清晨落成 48 格 1 阶温室）`,
        花费: `${GREENHOUSE_BUILD_COST.gold} G + ${formatCostMaterials(GREENHOUSE_BUILD_COST.materials)}`,
      });
    }
    if (gh.tier >= 3) {
      return fail(ctx, "反季农场温室已经升至最高 3 阶（辉金日光穹顶 · 144 格）");
    }
    const nextTier = (gh.tier + 1) as 2 | 3;
    const cost = GREENHOUSE_UPGRADE_COSTS[nextTier];
    const pay = checkAndPayCost(ctx, `升级反季农场温室至 ${nextTier} 阶`, cost);
    if (!("commit" in pay)) return pay;
    shopAction(ctx, place, arrive, { action: "upgrade", item: "farm_greenhouse", tier: nextTier, price: cost.gold },
      `在语花敲定反季农场温室 ${nextTier} 阶扩建`);
    pay.commit();
    gh.tier = nextTier;
    ensureGreenhousePlots(world, nextTier);
    const desc = `将反季农场温室升级至第 ${nextTier} 阶：${cost.name}`;
    remember(bot, plan.cursor + SERVICE_MINUTES[place.kind], desc, 8);
    world.log("narration", desc, bot.name);
    world.pushEvent({ type: "farm_greenhouse_upgraded", category: "milestone", baseScore: 42, text: desc });
    const claireLine = nextTier === 2
      ? "克莱儿：「二阶的玻璃扩棚和自动滴灌管线已经调通了，往后每天早上六点全棚自动润土，省心多了。」"
      : "克莱儿：「辉金日光穹顶落成了！全棚 144 格享受 +25% 生长提速与保底 +1 星加成，整个海湾镇最漂亮的温室就在你农场里了。」";
    return ok(ctx, {
      在: place.name,
      升级了: `反季农场温室至 ${nextTier} 阶（${cost.name}）`,
      花费: `${cost.gold} G + ${formatCostMaterials(cost.materials)}`,
      剧情: claireLine,
      当前温室: farmGreenhouseSummary(world),
    });
  }

  if (action !== "buy") return fail(ctx, "语花只出售花种、花礼、花茶、果树苗与基础肥料（温室建成后可购四季种子，并支持 build/upgrade 农场温室）", "用 browse 看当季商品与温室工程");
  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count)) return fail(ctx, "数量无效", "填一个正常的商品数量");
  const product = shopProduct("shop_flower", name);
  if (product) return buyShopItem(ctx, place, arrive, itemStack(product, count), product.buyPrice);
  const fert = findFertilizerDef(name);
  if (fert?.buyPrice !== undefined) {
    return buyShopItem(ctx, place, arrive, itemStack(catalogItem(fert.id)!, count), fert.buyPrice);
  }
  const treeDef = findFruitTreeDef(name);
  if (treeDef) {
    return buyShopItem(ctx, place, arrive, itemStack(catalogItem(treeDef.saplingId)!, count), treeDef.saplingPrice);
  }
  const crop = cropBySeedName(name) ?? cropByName(name);
  if (crop && crop.category !== "flower") {
    return fail(ctx, `语花专营四季花种与果树苗，不售卖农作物种子「${crop.seedName}」`, "农作物种子（含温室落成后的反季农作物双倍价预订）请前往麦金百货");
  }
  if (!crop || !flowers.includes(crop)) return fail(ctx, "语花没有这种花种", "用 browse 查看四季花种与果树苗");
  return buyShopItem(ctx, place, arrive, { id: crop.id, name: crop.seedName, count, kind: "seed" }, cheapestSeedPrice(crop));
}

function visitFarmGreenhouse(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const ghSummary = farmGreenhouseSummary(world);
  if (ghSummary.tier < 1) {
    const elig = farmGreenhouseEligibility(world, bot);
    if (ghSummary.underConstruction) {
      return ok(ctx, { 在: "农场温室工地", 状态: `克莱儿与三工匠联合施工中，预计第 ${ghSummary.buildingUntilDay} 天清晨落成` });
    }
    return fail(
      ctx,
      "反季农场温室尚未建造落成",
      elig.ok
        ? "已满足全部门槛，请调用 visit(place=\"语花\", action=\"build\", item=\"农场温室\") 启动建造"
        : `未满足门槛：${elig.missing.join("；")}`,
    );
  }
  const walk = prepareWalk(bot.position, FARM_GREENHOUSE_POS);
  if (!walk) return fail(ctx, "走不到农场温室");
  const workMinutes = 5;
  if (!plan.hasBudget(walk.minutes + workMinutes)) {
    return fail(ctx, `走到农场温室查看要 ${walk.minutes + workMinutes} 分钟，${budgetLeftText(plan, walk.minutes + workMinutes)}`, "下一轮再来");
  }
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  commitWalk(ctx, walk, "farm_greenhouse", "走到反季农场温室门口");
  plan.push({ type: "landmark", minutes: workMinutes, target: "farm_greenhouse", args: { action: "browse" }, desc: "查看反季农场温室种植状况" });
  const ghPlots = world.farm.plots.filter((p) => p.map === "farm_greenhouse");
  return ok(ctx, {
    在: "反季农场温室",
    ...ghSummary,
    已种植格数: ghPlots.filter((p) => p.crop).length,
    待浇水格数: ghPlots.filter((p) => p.crop && !p.wateredToday).length,
    可收获格数: ghPlots.filter((p) => (p.crop?.stage ?? 0) >= 4).length,
    提示: action === "upgrade" || action === "build"
      ? "如需升级温室至 2/3 阶，请前往「语花」找克莱儿办理；平时可直接用 plant/water/harvest(area=\"农场温室\") 耕作"
      : "可用 plant/water/harvest(area=\"农场温室\") 全季无休耕作",
  });
}

// ---------- 诊所：回血 ----------

function visitClinic(ctx: ToolCtx, place: TownPlace, args: VisitArgs, arrive: () => void): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "heal").toLowerCase();

  const clinicDiscount = npcFriendshipDiscount(world, bot, ["npc_18"]);
  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "shop", minutes: 5, target: place.id, args: { action: "browse" }, desc: `在${place.name}查看代配药剂清单` });
    return ok(ctx, {
      在: place.name,
      好友折扣: clinicDiscount.label,
      基础看病: `action="heal"（或省略 action）花费 ${discountedPrice(50, clinicDiscount.multiplier)} G 恢复 40 血`,
      今日代配剩余额度: `${wendyDailyRemaining(world)}/${WENDY_DAILY_ORDER_CAP} 份`,
      代配药剂清单: WENDY_MEDICINES.map((m) => ({
        id: m.id,
        名称: m.name,
        手工费: `${m.fee} G/份`,
        所需材料: formatMedicineIngredients(m),
        效果: m.desc,
      })),
      说明: "交付材料与手工费委托温蒂配制，次日清晨经农舍邮箱寄送成品（传 action=\"commission\", item=\"药剂名\", count=数量）",
    });
  }

  if (action === "commission" || action === "order" || action === "craft") {
    const itemName = String(args.item ?? "").trim();
    if (!itemName) return fail(ctx, "没说要委托温蒂配哪种药剂", "用 browse 查看代配药剂清单");
    const med = findWendyMedicine(itemName);
    if (!med) return fail(ctx, `温蒂诊所不配「${itemName}」`, `可选：${WENDY_MEDICINES.map((m) => m.name).join("、")}`);
    const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
    if (!Number.isSafeInteger(count) || count < 1) return fail(ctx, "委托数量无效", "填正整数数量");
    const remaining = wendyDailyRemaining(world);
    if (remaining <= 0) {
      return fail(ctx, `温蒂今天的配药台已经排满啦（每日上限 ${WENDY_DAILY_ORDER_CAP} 份）`, "明天再来委托配药");
    }
    if (count > remaining) {
      return fail(ctx, `今天最多还能委托 ${remaining} 份药剂（每日上限 ${WENDY_DAILY_ORDER_CAP} 份）`);
    }
    const totalFee = discountedPrice(med.fee * count, clinicDiscount.multiplier);
    if (bot.wallet < totalFee) {
      return fail(ctx, `手工费不够：配制 ${med.name}×${count} 需要 ${totalFee} G，你只有 ${bot.wallet} G`);
    }
    const scaledSpecs = med.ingredients.map((r) => ({ ...r, count: r.count * count }));
    const taken = takeCulinaryIngredients(bot.bag, scaledSpecs);
    if (!taken.ok) {
      return fail(ctx, `配制 ${med.name}×${count} 材料不足，还缺：${taken.missing.join("、")}`);
    }
    arrive();
    bot.bag = taken.nextBag;
    bot.wallet -= totalFee;
    recordWendyOrder(world, count);
    const finished = buildMedicineStack(med, count);
    enqueueMail(world, {
      day: world.day + 1,
      fromId: "npc_18",
      recipient: bot.id,
      fromName: "温蒂",
      subject: `温蒂诊所寄来的 ${med.name}×${count}`,
      body: DELIVERY_NOTES.wendyPotion,
      items: [finished],
    });
    boostNpcFriendship(world, "npc_18", bot, 2);
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "commission", item: med.id, count, fee: totalFee },
      desc: `委托温蒂配制 ${med.name}×${count}（手工费 ${totalFee}G，次日邮箱寄送）`,
    });
    return ok(ctx, {
      在: place.name,
      委托配制: `${med.name}×${count}`,
      消耗材料: taken.used.join("、"),
      手工费: `${totalFee} G`,
      寄送时间: `第 ${world.day + 1} 天清晨送达农舍邮箱`,
      今日剩余额度: `${wendyDailyRemaining(world)}/${WENDY_DAILY_ORDER_CAP} 份`,
    });
  }

  const HEAL_COST = discountedPrice(50, clinicDiscount.multiplier);
  const HEAL_AMOUNT = 40;

  if (bot.hp >= 100) {
    return fail(ctx, "你很健康，不用看病", "别浪费钱；委托配药请传 action=\"browse\" 或 \"commission\"");
  }
  if (bot.wallet < HEAL_COST) {
    return fail(ctx, `看病要 ${HEAL_COST} G，你只有 ${bot.wallet} G`, "先卖点东西攒钱");
  }
  arrive();
  bot.wallet -= HEAL_COST;
  const healed = Math.min(100 - bot.hp, HEAL_AMOUNT);
  bot.hp += healed;

  plan.push({
    type: "shop",
    minutes: SERVICE_MINUTES[place.kind],
    target: place.id,
    args: { heal: healed },
    desc: `在${place.name}看了病（${HEAL_COST}G，回血 ${healed}）`,
  });

  return ok(ctx, { 看了病: `花了 ${HEAL_COST} G，回了 ${healed} 血`, 在: place.name });
}

function shopAction(ctx: ToolCtx, place: TownPlace, arrive: () => void, args: Record<string, unknown>, desc: string,
  minutes = SERVICE_MINUTES[place.kind]): void {
  arrive();
  ctx.plan.push({ type: "shop", minutes, target: place.id, args, desc });
}

const TOOL_NAMES = {
  wateringCan: "水壶", hoe: "锄头", pickaxe: "镐", fishingRod: "钓竿", axe: "斧头",
} satisfies Record<keyof ToolLevels, string>;
const TOOL_IDS = Object.keys(TOOL_NAMES) as Array<keyof typeof TOOL_NAMES>;
import { UPGRADE_RECIPES, PEN_QUOTES } from "../data/workshop-prices.ts";

export function toolNeeds(world: GameWorld, bot: Bot, r: typeof UPGRADE_RECIPES[number]) {
  const count = (items: Item[], id: string) => stackCount(items.filter(i => i.id === id && i.count > 0));
  const bag = count(bot.bag, r.oreId);
  const chest = count(world.farm.chest ?? [], r.oreId);
  const take = Math.min(chest, Math.max(0, r.count - bag));
  const short = r.count - bag - take;
  const parts = [`升${r.to}级：${bot.wallet >= r.price ? "钱够了" : "还差" + (r.price - bot.wallet) + " G"}，${r.ore}背包${bag}、共享箱${chest}`];
  if (take) parts.push(`先取${take}块带去`);
  if (short > 0) {
    parts.push(`还缺${r.ore}×${short}`);
    if (r.oreId === "copper_bar") {
      const build = !world.farm.machines?.some(m => m.kind === "furnace");
      if (build) parts.push("造熔炉需铜矿石×2、石头×10");
      const lack = (id: string, need: number) => Math.max(0, need - count(bot.bag, id) - count(world.farm.chest ?? [], id));
      const ore = lack("copper_ore", short * 5 + (build ? 2 : 0));
      const stone = lack("stone", build ? 10 : 0);
      parts.push("熔炉每5块铜矿石炼1块铜锭");
      if (ore || stone) parts.push("自己炼还缺" + [ore && "铜矿石×" + ore, stone && "石头×" + stone].filter(Boolean).join("、") + "，可去北山矿洞采集");
    } else parts.push("可用熔炉冶炼");
  }
  return parts.join("，");
}

function nextToolNeeds(world: GameWorld, bot: Bot) {
  return UPGRADE_RECIPES.filter(r => TOOL_IDS.some(id => toolLevel(bot, id) === r.from))
    .map(r => toolNeeds(world, bot, r));
}

function visitBlacksmith(ctx: ToolCtx, place: TownPlace, args: { action?: string; item?: string }, arrive: () => void): ToolResult {
  const { bot, world } = ctx;
  const gear = botGear(bot);
  const action = String(args.action ?? "browse").toLowerCase();
  const state = ensureTownProjects(world);
  const smithDiscount = npcFriendshipDiscount(world, bot, ["npc_05"]);
  if (action === "browse") {
    shopAction(ctx, place, arrive, { action }, `在${place.name}查了工具升级与装备锻造配方`);
    const nextGear = GEAR_UPGRADES.filter((g) => g.from === (g.slot === "weapon" ? gear.weaponLevel : gear.armorLevel));
    const seaCost = state.seaTrapLevel >= 1 ? trapUpgradeCost(state.seaTrapLevel) : undefined;
    const lakeCost = state.lakeTrapLevel >= 1 ? trapUpgradeCost(state.lakeTrapLevel) : undefined;
    return ok(ctx, {
      在: place.name,
      好友折扣: smithDiscount.label,
      工具: TOOL_IDS.map((id) => {
        const lv = toolLevel(bot, id);
        const next = lv < 7 ? (lv + 1) as ToolTier : undefined;
        return {
          id,
          名称: TOOL_NAMES[id],
          等级: lv,
          下级提升: next ? toolUpgradeHighlight(id, next) : "已满级",
        };
      }),
      配方: UPGRADE_RECIPES.map((r) => `${r.from} → ${r.to} 级（${r.material}）：${r.price} G + ${r.ore}×${r.count}`),
      备料: nextToolNeeds(world, bot),
      装备: {
        武器: `${WEAPON_TIERS[gear.weaponLevel]}（${gear.weaponLevel} 级）`,
        护戒: `${ARMOR_TIERS[gear.armorLevel]}（${gear.armorLevel} 级）`,
      },
      装备配方: nextGear.map((g) => ({
        类别: g.slot === "weapon" ? "武器(weapon)" : "护戒(ring)",
        目标: g.name,
        等级: `${g.from} → ${g.to} 级`,
        配方: gearCostText(g),
      })),
      ...(world.townLife.shallow?{远征装备:kitRecipes.map(r=>({
        名称:r.name,价格:discountedPrice(r.price,smithDiscount.multiplier),材料:formatCostMaterials(r.materials),用途:r.effect,图纸:r.plan
      }))}:{}),
      ...(world.townLife.shallow?{浅岩武器:{已解锁:world.townLife.shallow.miners[bot.id]?.unlocked??(world.townLife.shallow.miners[bot.id]?.kit?["长剑"]:[]),
        锻造:"upgrade 填写未解锁的长剑、双刃、战锤或长枪，每种铜锭1、"+discountedPrice(150,smithDiscount.multiplier)+"G。共享武器等级，值班室或修好的营地换装。"}}:{}),
      鱼笼与湖区构件: {
        海洋鱼笼: seaCost
          ? `当前 ${state.seaTrapLevel} 级 → ${seaCost.nextLevel} 级：${seaCost.gold} G + ${formatCostMaterials(seaCost.materials)}`
          : "尚未解锁（须先完成「修缮海湾老灯塔」）",
        湖区诱鱼灯柱: state.lakeBeaconDone
          ? "已打造"
          : !isProjectCompleted(world, "rebuild_lighthouse")
            ? "未解锁（须先修缮海湾老灯塔）"
            : !state.freshwaterBlueprintDone
              ? "待瓦特工坊先研究「淡水鱼笼蓝图」"
              : `${LAKE_BEACON_COST.gold} G + ${formatCostMaterials(LAKE_BEACON_COST.materials)}`,
        淡水鱼笼: lakeCost
          ? `当前 ${state.lakeTrapLevel} 级 → ${lakeCost.nextLevel} 级：${lakeCost.gold} G + ${formatCostMaterials(lakeCost.materials)}`
          : "未安放（须先完成淡水鱼笼蓝图与湖区诱鱼灯柱）",
      },
      自动化硬件核心件: BLACKSMITH_AUTO_RECIPES.map((r) => ({
        id: r.id,
        名称: r.name,
        价格: `${r.price} G + ${formatCostMaterials(r.materials)}`,
        用途: r.desc,
      })),
      冷鲜肉品台: hasButcherTable(world)
        ? "已建造"
        : `${BUTCHER_TABLE_COST.gold} G + ${formatCostMaterials(BUTCHER_TABLE_COST.materials)}`,
    });
  }
  const name = itemNameKey(String(args.item ?? ""));
  const isButcherTarget = ["冷鲜肉品台", "肉品台", "屠宰台", "butcher_table", "butchertable"].includes(name);
  if (action !== "upgrade" && action !== "buy" && action !== "forge" && !(action === "build" && isButcherTarget)) {
    return fail(ctx, "白石铁艺支持 browse 查看配方，或用 action=\"upgrade\" 升级工具、锻造武器与护戒",
      "例如 action=\"upgrade\", item=\"weapon\" 或 item=\"ring\"（或直接填武器/护戒/鱼笼/湖区诱鱼灯柱/精工齿轮组/稳压阀芯/冷鲜肉品台）");
  }

  // 优先检查武器 / 护戒锻造
  const zone=world.townLife.shallow;
  const style=weapons.find(x=>x===name);
  const kit=kitRecipes.find(r=>r.name===name);
  if(zone&&kit){
    const recipe=kit;
    const m=zone.miners[bot.id];
    if(!m?.kit)return fail(ctx,"先到浅岩升降梯免费领矿灯和素材袋");
    if(m.collection?.includes(name)||name==="矿工徽章"&&m.badgeOwned)return fail(ctx,"已经收藏"+name);
    if(recipe.plan&&!m.plans?.includes(recipe.plan)&&!(name==="矿工徽章"&&m.badgePlan)&&
      !(name==="守望者徽记"&&m.cleared)&&name!=="萤光矿灯")return fail(ctx,"需要先"+recipe.plan);
    const price=discountedPrice(recipe.price,smithDiscount.multiplier);
    const costs=Object.entries(recipe.materials).map(([id,n])=>({n,stacks:bot.bag.filter(x=>x.id===id)}));
    if(bot.wallet<price||costs.some(x=>stackCount(x.stacks)<x.n))
      return fail(ctx,"需要"+formatCostMaterials(recipe.materials)+" "+price+"G");
    const item=recipe.consumable?itemStack(catalogItem(recipe.consumable)!,1):undefined;
    if(item&&!canAddToBag(bot,item))return fail(ctx,"背包装不下"+name);
    shopAction(ctx,place,arrive,{action:"upgrade",item:name,price},"在白石铁艺取得"+name);
    for(const x of costs)removeFromBag(bot,x.stacks,x.n);
    bot.wallet-=price;
    if(item)addToBag(bot,item);
    else if(name==="矿工徽章")m.badgeOwned=true;
    else (m.collection??=[]).push(name);
    return ok(ctx,{取得:name,花费:price,用途:recipe.effect,提示:"饰品在家、值班室或修好的营地佩戴；工具随身生效"});
  }
  if(zone&&style){
    const owner=zone.miners[bot.id];
    if(!owner?.kit&&style==="长剑")return fail(ctx,"首次入井可免费领长剑");
    const price=discountedPrice(150,smithDiscount.multiplier);
    const bars=bot.bag.filter(x=>x.id==="copper_bar"&&x.count>0);
    if((owner?.unlocked??(owner?.kit?["长剑"]:[])).includes(style))return fail(ctx,"已解锁，去值班室或修好的营地换装");
    if(bot.wallet<price||!bars.length)return fail(ctx,"需要铜锭1和"+price+"G");
    shopAction(ctx,place,arrive,{action:"upgrade",item:style,price},"在白石铁艺锻造了"+style);
    const miner=zone.miners[bot.id]??={rev:0,kit:false,seen:[],tips:[]};
    (miner.unlocked??=miner.kit?["长剑"]:[]).push(style);
    bot.wallet-=price;
    removeFromBag(bot,bars,1);
    return ok(ctx,{永久解锁:style,花费:price,提示:"前往浅岩值班室换装，武器共享等级"});
  }
  const gearSlot: "weapon" | "armor" | undefined =
    ["weapon", "武器", "剑", "铜剑", "铁剑", "精钢长剑", "高压铜巨剑", "黑曜战刃", "辉金圣剑"].includes(name) ? "weapon"
    : ["ring", "戒指", "护戒", "铜护戒", "铁护戒", "石英护佑戒", "高压铜护戒", "黑曜壁垒戒", "辉金穹顶戒", "armor", "防具", "护甲", "皮甲", "铜鳞甲", "铁板甲"].includes(name) ? "armor"
    : undefined;
  if (gearSlot) {
    const level = gearSlot === "weapon" ? gear.weaponLevel : gear.armorLevel;
    const recipe = GEAR_UPGRADES.find((g) => g.slot === gearSlot && g.from === level);
    if (!recipe) return fail(ctx, `${gearSlot === "weapon" ? "武器" : "护戒"}已经是最高等级（6 级）`);
    const actualGearPrice = discountedPrice(recipe.price, smithDiscount.multiplier);
    if (bot.wallet < actualGearPrice) return fail(ctx, `钱不够：锻造${recipe.name}需要 ${actualGearPrice} G，你只有 ${bot.wallet} G`);
    const matChecks = Object.entries(recipe.materials).map(([id, count]) => ({
      id,
      count,
      stacks: bot.bag.filter((item) => item.id === id && item.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, count, stacks }) => {
      const short = count - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) return fail(ctx, `锻造${recipe.name}缺少${missing.join("、")}`, "去熔炉炼锭或采集矿石石英");
    shopAction(ctx, place, arrive, { action: "upgrade", item: gearSlot, level: recipe.to, price: actualGearPrice },
      `在${place.name}锻造了${recipe.name}`);
    bot.wallet -= actualGearPrice;
    for (const { stacks, count } of matChecks) removeFromBag(bot, stacks, count);
    bot.gear = { ...gear, [gearSlot === "weapon" ? "weaponLevel" : "armorLevel"]: recipe.to };
    return ok(ctx, { 在: place.name, 锻造了: `${recipe.name}（${recipe.to} 级）`, 花了: gearCostText(recipe) });
  }

  // 检查鱼笼升级与湖区诱鱼灯柱打造
  const trapKind = matchTrapKind(name);
  if (trapKind) {
    return handleTrapUpgrade(ctx, place.name, place.id, arrive, trapKind);
  }
  if (["湖区诱鱼灯柱", "诱鱼灯柱", "湖区灯柱", "lake_beacon", "lakebeacon"].includes(name)) {
    return forgeLakeBeacon(ctx, place.name, place.id, arrive);
  }
  if (["冷鲜肉品台", "肉品台", "屠宰台", "butcher_table", "butchertable"].includes(name)) {
    if (hasButcherTable(world)) return fail(ctx, "农场已经建造过「冷鲜肉品台」了");
    const pay = checkAndPayCost(ctx, "建造冷鲜肉品台", BUTCHER_TABLE_COST);
    if (!("commit" in pay)) return pay;
    shopAction(ctx, place, arrive, { action: "build", item: "butcher_table", price: BUTCHER_TABLE_COST.gold },
      `在${place.name}建造了冷鲜肉品台`);
    pay.commit();
    (world.farmUpgrades ??= []).push("butcher_table");
    remember(bot, ctx.plan.cursor + SERVICE_MINUTES[place.kind], "在白石铁艺打造了「冷鲜肉品台」，农场成年禽畜可规范出栏", 7);
    return ok(ctx, {
      在: place.name,
      建造了: "冷鲜肉品台",
      花费: `${BUTCHER_TABLE_COST.gold} G + ${formatCostMaterials(BUTCHER_TABLE_COST.materials)}`,
    });
  }

  // 检查自动化硬件核心件锻造（精工齿轮组 / 稳压阀芯）
  const autoRecipe = BLACKSMITH_AUTO_RECIPES.find((r) =>
    r.id === name || r.name === name || itemNameKey(r.name) === name);
  if (autoRecipe) {
    if (bot.wallet < autoRecipe.price) {
      return fail(ctx, `钱不够：锻造${autoRecipe.name}需要 ${autoRecipe.price} G，你只有 ${bot.wallet} G`);
    }
    const matChecks = Object.entries(autoRecipe.materials).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((item) => item.id === id && item.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) {
      return fail(ctx, `锻造${autoRecipe.name}缺少${missing.join("、")}`);
    }
    const out = itemStack(catalogItem(autoRecipe.id)!, 1);
    if (!canAddToBag(bot, out)) {
      return fail(ctx, "背包满了，放不下锻造出来的硬件核心件");
    }
    const costText = `${autoRecipe.price} G + ${formatCostMaterials(autoRecipe.materials)}`;
    shopAction(ctx, place, arrive, { action: "forge", item: autoRecipe.id, price: autoRecipe.price },
      `在${place.name}锻造了${autoRecipe.name}`);
    bot.wallet -= autoRecipe.price;
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    addToBag(bot, out);
    return ok(ctx, { 在: place.name, 锻造了: `${autoRecipe.name}×1`, 花了: costText });
  }

  const tool = name === "镐子"
    ? "pickaxe"
    : name === "斧" || name === "斧子"
      ? "axe"
      : TOOL_IDS.find((id) => id.toLowerCase() === name || TOOL_NAMES[id] === name);
  if (!tool) return fail(ctx, "请指定要升级的工具、装备或鱼笼", "可选：水壶、锄头、镐、钓竿、斧头、武器(weapon)、护戒(ring)、海洋鱼笼、淡水鱼笼、湖区诱鱼灯柱");
  const level = toolLevel(bot, tool);
  const recipe = UPGRADE_RECIPES.find((entry) => entry.from === level);
  if (!recipe) return fail(ctx, `${TOOL_NAMES[tool]}已经是最高等级（7 级）`);
  if (bot.wallet < recipe.price) return fail(ctx, `钱不够：升级需要 ${recipe.price} G，你只有 ${bot.wallet} G`, toolNeeds(world, bot, recipe));
  const ore = bot.bag.filter((item) => item.id === recipe.oreId && item.count > 0);
  if (stackCount(ore) < recipe.count) return fail(ctx, `升级需要 ${recipe.price} G，背包里有${recipe.ore}×${recipe.count}`, toolNeeds(world, bot, recipe));
  const label = `${TOOL_NAMES[tool]}升到 ${recipe.to} 级（${recipe.material}）`;
  shopAction(ctx, place, arrive, { action: "upgrade", item: tool, level: recipe.to, price: recipe.price },
    `在${place.name}把${label}`);
  removeFromBag(bot, ore, recipe.count);
  bot.wallet -= recipe.price;
  bot.tools = { ...DEFAULT_TOOL_LEVELS, ...bot.tools, [tool]: recipe.to };
  return ok(ctx, {
    在: place.name,
    升级了: label,
    提升: toolUpgradeHighlight(tool, recipe.to),
    花了: `${recipe.price} G + ${recipe.ore}×${recipe.count}`,
  });
}

const FARM_PROJECTS: ReadonlyArray<{
  id: string;
  name: string;
  price: number;
  materials: Readonly<Record<string, number>>;
  effect: string;
}> = [
  { id: "cottage", name: "独居小屋", price: 700, materials: { wood: 20, stone: 10 }, effect: "从共享农舍搬入独居小屋" },
  { id: "house_upgrade", name: "农舍暖炉扩建", price: 500, materials: { wood: 12, stone: 6 }, effect: "饥饿入睡时次晨多恢复 15 点体力，最多 100；农舍槽位 +4" },
  { id: "water_cistern", name: "农田蓄水池", price: 350, materials: { stone: 8, wood: 4 }, effect: "田边就近补水（水壶中途补水由 6 分缩至 2 分），且浇水每格额外省 0.25 体力（最低 0.25，与高阶水壶叠加）" },
  { id: "workshop", name: "工坊棚", price: 650, materials: { wood: 18, stone: 12 }, effect: "在农场自选一块 6×4 空地铺设半透明工坊棚（24 格 = 12 槽，1 槽机占 1×2、2 槽机占 2×2 自动重排，可建多座）" },
  { id: "chest_upgrade", name: "1 级铁木加固储物箱", price: 1000, materials: { wood: 30, copper_bar: 5, iron_bar: 5 }, effect: "农舍储物箱从 36 格扩容至 72 格" },
  { id: "chest_upgrade_2", name: "2 级精铸金库储物箱", price: 3000, materials: { wood: 50, gold_bar: 5, pressurized_copper_bar: 5 }, effect: `农舍储物箱从 72 格扩容至 ${CHEST_TIER2_CAPACITY} 格` },
  { id: "chest_upgrade_3", name: "3 级虚空宝库储物箱", price: 10000, materials: { wood: 100, lumen_gold_bar: 5 }, effect: `农舍储物箱从 ${CHEST_TIER2_CAPACITY} 格扩容至 ${CHEST_TIER3_CAPACITY} 格` },
  ...PEN_QUOTES,
  { id: "coop_1", name: "围栏改建鸡舍", price: 1550, materials: { wood: 80, stone: 30 }, effect: "低矮围栏原地改为4位鸡舍，补4份牧草，保留动物和产物" },
  { id: "barn_1", name: "围栏改建牛棚", price: 2500, materials: { wood: 115, stone: 40 }, effect: "半高围栏原地改为4位牛棚，补6份牧草，保留动物和产物" },
  { id: "coop", name: "鸡舍", price: 1800, materials: { wood: 100, stone: 35 }, effect: "在农场自选一块 4×5 空地（含南侧围栏）建造 1 级鸡舍（4 位，可养家鸡，附赠 6 份牧草，可建多座）" },
  { id: "coop_2", name: "大型鸡舍", price: 10000, materials: { wood: 400, red_brick: 40, iron_bar: 5 }, effect: "将一座 1 级鸡舍升级至 2 级大型鸡舍（容量扩至 8 位，解锁灰鹅，漏喂健康流失减半且减缓超频回落）" },
  { id: "coop_3", name: "豪华鸡舍", price: 20000, materials: { wood: 500, red_brick: 80, gold_bar: 5 }, effect: "将一座 2 级大型鸡舍升级至 3 级豪华鸡舍（容量扩至 12 位，自动毛刷每日喂食额外健康值 +2 且超频不回落）" },
  { id: "barn", name: "牛棚", price: 3000, materials: { wood: 150, stone: 50 }, effect: "在农场自选一块 5×6 空地（含南侧围栏）建造 1 级牛棚（4 位，可养奶牛，附赠 8 份牧草，可建多座）" },
  { id: "barn_2", name: "大型牛棚", price: 12000, materials: { wood: 450, red_brick: 50, iron_bar: 8 }, effect: "将一座 1 级牛棚升级至 2 级大型牛棚（容量扩至 8 位，解锁绵羊，漏喂健康流失减半且减缓超频回落）" },
  { id: "barn_3", name: "豪华牛棚", price: 25000, materials: { wood: 550, red_brick: 100, pressurized_copper_bar: 5 }, effect: "将一座 2 级大型牛棚升级至 3 级豪华牛棚（容量扩至 12 位，自动毛刷每日喂食额外健康值 +2 且超频不回落）" },
];

function projectCost(project: typeof FARM_PROJECTS[number]): string {
  const materials = Object.entries(project.materials).map(([id, count]) => `${catalogItem(id)!.name}×${count}`);
  return [`${project.price} G`, ...materials].join(" + ");
}

function visitCarpenter(ctx: ToolCtx, place: TownPlace, args: VisitArgs, arrive: () => void): ToolResult {
  const { bot, world } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const occupied = new Set([...world.bots.values()].map(botHousing).flatMap((home) => home.kind === "cottage" ? [home.buildingId] : []));
  const cottage = COTTAGES.find((slot) => !occupied.has(slot.buildingId));
  const cottageError = botHousing(bot).kind !== "shared" ? "你已经住在独居小屋" : !cottage ? "农场没有空余的小屋位置" : undefined;
  const shedCount = world.farm.workshopSheds?.length ?? 0;
  const coops = livestockBuildingsOf(world, "coop");
  const barns = livestockBuildingsOf(world, "barn");
  const carpDiscount = npcFriendshipDiscount(world, bot, ["npc_17"]);
  if (action === "browse") {
    shopAction(ctx, place, arrive, { action }, `在${place.name}查看了农场施工项目`);
    const candidateSites = suggestWorkshopShedSites(world, 5);
    const coopSites = suggestLivestockSites(world, "coop", 4);
    const barnSites = suggestLivestockSites(world, "barn", 4);
    const projectStatus = (projectId: string): string => {
      if (projectId === "workshop") return `可建造（当前已建 ${shedCount} 座，可继续多座扩建）`;
      if (projectId === "coop_1" || projectId === "barn_1") return (projectId === "coop_1" ? coops : barns).some(b => !b.level) ? "可原地改建" : "尚无对应围栏";
      if (projectId === "coop") return `可建造（当前已建 ${coops.length} 座，可继续多座自选址）`;
      if (projectId === "barn") return `可建造（当前已建 ${barns.length} 座，可继续多座自选址）`;
      if (projectId === "coop_2") return coops.some((b) => b.level === 1) ? `可升级（有 ${coops.filter((b) => b.level === 1).length} 座 1 级鸡舍）` : coops.length ? "已全部升级" : "需先建 1 级鸡舍";
      if (projectId === "coop_3") return coops.some((b) => b.level === 2) ? `可升级（有 ${coops.filter((b) => b.level === 2).length} 座 2 级鸡舍）` : coops.length ? "暂无 2 级鸡舍" : "需先建 2 级鸡舍";
      if (projectId === "barn_2") return barns.some((b) => b.level === 1) ? `可升级（有 ${barns.filter((b) => b.level === 1).length} 座 1 级牛棚）` : barns.length ? "已全部升级" : "需先建 1 级牛棚";
      if (projectId === "barn_3") return barns.some((b) => b.level === 2) ? `可升级（有 ${barns.filter((b) => b.level === 2).length} 座 2 级牛棚）` : barns.length ? "暂无 2 级牛棚" : "需先建 2 级牛棚";
      if (projectId === "cottage") return cottageError ?? "可建造";
      return world.farmUpgrades.includes(projectId) ? "已建成" : "可建造";
    };
    return ok(ctx, {
      在: place.name,
      好友折扣: carpDiscount.label,
      农舍典藏:world.farmUpgrades.includes("house_upgrade")?"visit(place='农舍典藏',action='browse') 可定制艺术品，自藏或赠给同伴，附80字以内题词。":"扩建农舍可增设床位、升级灶台并开放典藏柜与艺术品定制。",
      项目: FARM_PROJECTS.map((project) => ({
        id: project.id, 名称: project.name, 价格: projectCost(project), 效果: project.effect,
        状态: projectStatus(project.id),
      })),
      ...(world.townProjects?.farmAnnexLevel ? {北方新田:(()=>{
        const sites=annexSites(world.farm);
        return {建造:"传 site_map=north_annex，可省略坐标自动选址",鸡舍:sites.find(4,5)??"无空地",牛棚:sites.find(5,6)??"无空地",工坊棚:sites.find(6,4)??"无空地"};
      })()} : {}),
      工坊棚可选空位: candidateSites.length
        ? candidateSites.map((s) => `${s.label}（建造传 x=${s.x}, y=${s.y}，省略则自动选首个空位）`)
        : ["当前没有现成的 6×4 连续空地，请先清理农场树石或用 till(action='clear') 填平空耕地"],
      鸡舍可选空位: coopSites.length
        ? coopSites.map((s) => `${s.label}（建造传 x=${s.x}, y=${s.y}）`)
        : ["当前没有现成的 4×5 空地（含南侧围栏），可先清障或填平空耕地"],
      牛棚可选空位: barnSites.length
        ? barnSites.map((s) => `${s.label}（建造传 x=${s.x}, y=${s.y}）`)
        : ["当前没有现成的 5×6 空地（含南侧围栏），可先清障或填平空耕地"],
      ...(livestockKnowledgeRecall(world, bot).length ? { 学过的畜牧知识: livestockKnowledgeRecall(world, bot).join("；") } : {}),
    });
  }
  if (action !== "build" && action !== "buy") return fail(ctx, "木木木匠铺提供农场建造服务", "用 browse 看项目");
  const rawItem = String(args.item ?? "").trim();
  const name = itemNameKey(rawItem);
  const isWorkshopQuery = ["workshop", "工坊", "独立工坊", "工坊棚", "加工棚"].includes(rawItem.toLowerCase()) ||
    ["workshop", "工坊", "独立工坊", "工坊棚"].includes(name);
  const project = isWorkshopQuery
    ? FARM_PROJECTS.find((entry) => entry.id === "workshop")
    : FARM_PROJECTS.find((entry) => entry.id === name || entry.name === name);
  if (!project) return fail(ctx, "没有这个施工项目", "用 browse 看项目");
  let shedSite: { x: number; y: number } | undefined;
  let livestockSite: { kind: "coop" | "barn"; x: number; y: number } | undefined;
  let livestockUpgradeTarget: { kind: "coop" | "barn"; fromLevel: 0 | 1 | 2; toLevel: 1 | 2 | 3; targetQuery: string } | undefined;
  const siteMap=args.site_map??"farm";
  if(siteMap!=="farm" && siteMap!=="north_annex")return fail(ctx,"建造地图仅支持 farm 或 north_annex");
  if(siteMap==="north_annex"){
    if(!["workshop","coop","barn","coop_pen","barn_pen"].includes(project.id))return fail(ctx,"新田仅支持新建畜舍、围栏、工坊棚；升级请按建筑编号办理");
    if(!world.townProjects?.farmAnnexLevel)return fail(ctx,"请先在市政厅购买北方新田地契");
    const sites=annexSites(world.farm);
    const kind=project.id.startsWith("coop")?"coop":"barn";
    const fp=project.id==="workshop"?{w:WORKSHOP_SHED_W,totalH:WORKSHOP_SHED_H}:livestockFootprint(kind);
    const site=args.x===undefined&&args.y===undefined?sites.find(fp.w,fp.totalH):{x:Number(args.x),y:Number(args.y)};
    if(!site||!sites.fits(site.x,site.y,fp.w,fp.totalH))return fail(ctx,`北方新田需要已购、未耕且未占用的连续 ${fp.w}×${fp.totalH} 格`,"可省略 x/y 自动选址，或用 till(action='clear',area='北方新田') 填平空地");
    if(project.id==="workshop")shedSite=site;
    else livestockSite={kind,...site};
  } else if (project.id === "workshop") {
    if (args.x !== undefined || args.y !== undefined) {
      const tx = Number(args.x);
      const ty = Number(args.y);
      const check = canPlaceWorkshopShed(world, tx, ty);
      if (!check.ok) {
        const nearest = Number.isFinite(tx) && Number.isFinite(ty)
          ? findNearestValidWorkshopShedSite(world, tx, ty)
          : suggestWorkshopShedSites(world, 1)[0];
        return fail(
          ctx,
          `无法在 (${args.x},${args.y}) 建造 6×4 工坊棚：${check.reason}`,
          nearest
            ? `附近可用空位：${nearest.label}（可传 x=${nearest.x}, y=${nearest.y}）`
            : "请先清理农场树石障碍或用 till(action='clear') 填平空耕地",
        );
      }
      shedSite = { x: tx, y: ty };
    } else {
      const picked = suggestWorkshopShedSites(world, 1)[0];
      if (!picked) {
        return fail(ctx, "农场暂时找不到一整块 6×4 的连续空地建造工坊棚", "先用 forage(node='farm_tree') / mine(node='farm_rock') 清出空地，或用 till(action='clear') 填平空耕地");
      }
      shedSite = { x: picked.x, y: picked.y };
    }
  } else if (project.id === "coop" || project.id === "barn" || project.id.endsWith("_pen")) {
    const kind = project.id.startsWith("coop") ? "coop" : "barn";
    const fp = livestockFootprint(kind);
    if (args.x !== undefined || args.y !== undefined) {
      const tx = Number(args.x);
      const ty = Number(args.y);
      const check = canPlaceLivestockBuilding(world, kind, tx, ty);
      if (!check.ok) {
        const nearest = Number.isFinite(tx) && Number.isFinite(ty)
          ? findNearestValidLivestockSite(world, kind, tx, ty)
          : suggestLivestockSites(world, kind, 1)[0];
        return fail(
          ctx,
          `无法在 (${args.x},${args.y}) 建造${project.name}（含围栏 ${fp.w}×${fp.totalH}）：${check.reason}`,
          nearest
            ? `附近可用空位：${nearest.label}（可传 x=${nearest.x}, y=${nearest.y}）`
            : "请先清理农场树石障碍或用 till(action='clear') 填平空耕地",
        );
      }
      livestockSite = { kind, x: tx, y: ty };
    } else {
      const picked = suggestLivestockSites(world, kind, 1)[0];
      if (!picked) {
        return fail(ctx, `农场暂时找不到一整块 ${fp.w}×${fp.totalH} 空地建造${project.name}`, "先清理农场树石障碍或用 till(action='clear') 填平空耕地");
      }
      livestockSite = { kind, x: picked.x, y: picked.y };
    }
  } else if (project.id === "coop_1" || project.id === "barn_1" || project.id === "coop_2" || project.id === "coop_3" || project.id === "barn_2" || project.id === "barn_3") {
    const kind: "coop" | "barn" = project.id.startsWith("coop") ? "coop" : "barn";
    const toLevel = project.id.endsWith("_3") ? 3 : project.id.endsWith("_2") ? 2 : 1;
    const fromLevel = toLevel === 3 ? 2 : toLevel === 2 ? 1 : 0;
    const list = kind === "coop" ? coops : barns;
    if (!list.length) {
      return fail(ctx, `请先建造「${kind === "coop" ? "鸡舍" : "牛棚"}」`);
    }
    const targetQuery = String(args.text ?? args.notice_id ?? "").trim();
    const eligible = list.filter((b) => b.level === fromLevel);
    if (!eligible.length) {
      return fail(ctx, `当前没有可升级的 ${fromLevel} 级${housingLabel(kind)}（已有${housingLabel(kind)}等级：${list.map((b) => `${b.name}${b.level}级`).join("、")}）`);
    }
    if (targetQuery && !eligible.some((b) => b.id === targetQuery || b.name === targetQuery)) {
      return fail(ctx, `找不到可升级的 ${fromLevel} 级${housingLabel(kind)}「${targetQuery}」`, `可升级：${eligible.map((b) => `${b.name}(${b.id})`).join("、")}`);
    }
    livestockUpgradeTarget = { kind, fromLevel, toLevel, targetQuery };
  } else if (project.id === "cottage") {
    if (cottageError) return fail(ctx, cottageError);
  } else if (world.farmUpgrades.includes(project.id)) {
    return fail(ctx, `${project.name}已经建成`);
  }
  if (project.id === "chest_upgrade_2" && !world.farmUpgrades.includes("chest_upgrade")) {
    return fail(ctx, "请先建造「1 级铁木加固储物箱（72 格）」");
  }
  if (project.id === "chest_upgrade_3" && !world.farmUpgrades.includes("chest_upgrade_2")) {
    return fail(ctx, "请先建造「2 级精铸金库储物箱（108 格）」");
  }
  const actualProjectPrice = discountedPrice(project.price, carpDiscount.multiplier);
  if (bot.wallet < actualProjectPrice) return fail(ctx, `钱不够：${project.name}需要 ${actualProjectPrice} G，你只有 ${bot.wallet} G`);
  const materials = Object.entries(project.materials).map(([id, count]) => ({
    id, count, stacks: bot.bag.filter((item) => item.kind === "material" && item.id === id),
  }));
  const missing = materials.flatMap(({ id, count, stacks }) => {
    const shortfall = count - stackCount(stacks);
    return shortfall > 0 ? [`${catalogItem(id)!.name}×${shortfall}`] : [];
  });
  if (missing.length) return fail(ctx, `${project.name}缺少${missing.join("、")}`,
    "去森林（forest）的倒木林地采木材，或到山区（mountain）的碎岩采石点挖石头");
  shopAction(ctx, place, arrive, { action: "build", item: project.id, price: actualProjectPrice, materials: project.materials },
    `请${place.name}建好了${project.name}`);
  bot.wallet -= actualProjectPrice;
  for (const { stacks, count } of materials) removeFromBag(bot, stacks, count);
  if (project.id === "cottage") {
    bot.housing = { kind: "cottage", buildingId: cottage!.buildingId };
  } else if (project.id === "workshop" && shedSite) {
    const sheds = (world.farm.workshopSheds ??= []);
    const nextIdx = sheds.length + 1;
    const shed: WorkshopShed = {
      id: `shed_${nextIdx}`,
      name: `${nextIdx}号工坊棚`,
      map:siteMap,
      x: shedSite.x,
      y: shedSite.y,
      w: WORKSHOP_SHED_W,
      h: WORKSHOP_SHED_H,
    };
    sheds.push(shed);
    if (!world.farmUpgrades.includes("workshop")) world.farmUpgrades.push("workshop");
    repackAllWorkshopSheds(world);
    return ok(ctx, {
      在: place.name,
      zone: shed.id,
      建成了: `${shed.name}（${siteMap==="north_annex"?"北方新田":describeFarmSite(shed.x, shed.y)} (${shed.x},${shed.y})，${shed.w}×${shed.h}）`,
      花了: projectCost(project),
      效果: project.effect,
      当前工坊总槽位: facilitySlots(world, "workshop").max,
    });
  } else if (livestockSite) {
    const list = (world.farm.livestockBuildings ??= livestockBuildingsOf(world));
    const sameKindCount = list.filter((b) => b.kind === livestockSite!.kind).length;
    const fp = livestockFootprint(livestockSite.kind);
    const building: FarmLivestockBuilding = {
      id: `${livestockSite.kind}_${sameKindCount + 1}`,
      kind: livestockSite.kind,
      name: `${sameKindCount + 1}号${project.name}`,
      level: project.id.endsWith("_pen") ? 0 : 1,
      map:siteMap,
      x: livestockSite.x,
      y: livestockSite.y,
      w: fp.w,
      h: fp.h,
    };
    list.push(building);
    if (building.level && !world.farmUpgrades.includes(livestockSite.kind)) world.farmUpgrades.push(livestockSite.kind);
    if (!building.level) world.farm.hay = (world.farm.hay ?? 0) + 2;
    else if (livestockSite.kind === "coop") world.farm.hay = (world.farm.hay ?? 0) + 6;
    else if (livestockSite.kind === "barn") world.farm.hay = (world.farm.hay ?? 0) + 8;
    return ok(ctx, {
      在: place.name,
      building_id: building.id,
      建成了: `${siteMap==="north_annex"?"北方新田":""}${building.name}（(${building.x},${building.y})，${building.level ? "1 级" : "围栏"}）`,
      花了: projectCost(project),
      效果: project.effect,
      当前总容量: housingCapacity(world, livestockSite.kind),
    });
  } else if (livestockUpgradeTarget) {
    const list = (world.farm.livestockBuildings ??= livestockBuildingsOf(world));
    const { kind, fromLevel, toLevel, targetQuery } = livestockUpgradeTarget;
    const target = list.find(
      (b) => b.kind === kind && b.level === fromLevel && (!targetQuery || b.id === targetQuery || b.name === targetQuery),
    )!;
    target.level = toLevel;
    if (!fromLevel) {
      target.name = target.name.replace(/号.*$/, "号" + housingLabel(kind));
      world.farm.hay = (world.farm.hay ?? 0) + (kind === "coop" ? 4 : 6);
      if (!world.farmUpgrades.includes(kind)) world.farmUpgrades.push(kind);
    }
    if (fromLevel && !world.farmUpgrades.includes(project.id)) world.farmUpgrades.push(project.id);
    return ok(ctx, {
      在: place.name,
      升级了: `${target.name} → ${toLevel} 级（${project.name}）`,
      花了: projectCost(project),
      效果: project.effect,
      当前总容量: housingCapacity(world, kind),
    });
  } else {
    world.farmUpgrades.push(project.id);
    if (project.id === "coop") world.farm.hay = (world.farm.hay ?? 0) + 6;
    if (project.id === "barn") world.farm.hay = (world.farm.hay ?? 0) + 8;
  }
  return ok(ctx, { 在: place.name, 建成了: project.name, 花了: projectCost(project), 效果: project.effect });
}

// ---------- 酒馆：社交（恢复精神） ----------

function visitTavernMenu(ctx: ToolCtx, place: TownPlace, args: VisitArgs,
  arrive: () => void): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();

  if (action === "recipes" || action === "learn") {
    const rawTeacher = String(args.teacher ?? "").trim();
    const rawItem = String(args.item ?? "").trim();
    const matched = rawItem ? findCulinaryRecipe(rawItem) : undefined;
    let teacherId: CulinaryTeacherId = "npc_12";
    if (rawTeacher.includes("菲娅") || rawTeacher.toLowerCase() === "npc_13" || rawTeacher.toLowerCase() === "fia") {
      teacherId = "npc_13";
    } else if (rawTeacher.includes("巴克") || rawTeacher.toLowerCase() === "npc_12" || rawTeacher.toLowerCase() === "buck") {
      teacherId = "npc_12";
    } else if (matched?.teacherNpcId === "npc_13" || matched?.teacherNpcId === "npc_12") {
      teacherId = matched.teacherNpcId;
    }
    return handleRecipeTeaching(ctx, place, teacherId, args, arrive);
  }

  const buySeasonalRecipe = (): ToolResult => {
    const seasonal = fiaSeasonalRecipe(world.season);
    if (!seasonal?.seasonalBuy) return fail(ctx, "菲娅本季没有限定配方出售");
    if (isRecipeUnlocked(bot, seasonal)) {
      return fail(ctx, `你已经买过本季限定配方「${seasonal.name}」了`, "回农舍灶台直接调制即可");
    }
    const price = seasonal.seasonalBuy.price;
    if (bot.wallet < price) {
      return fail(ctx, `钱不够：向菲娅购买「${seasonal.name}」配方需要 ${price} G，你只有 ${bot.wallet} G`);
    }
    arrive();
    bot.wallet -= price;
    bot.learnedRecipes = [...new Set([...(bot.learnedRecipes ?? []), seasonal.id])];
    boostNpcFriendship(world, "npc_13", bot, 2);
    plan.push({
      type: "shop",
      minutes: TIME_COST.shop,
      target: place.id,
      args: { action: "buy_recipe", recipe: seasonal.id, price },
      desc: `花 ${price} G 向菲娅买下了本季限定配方「${seasonal.name}」`,
    });
    return ok(ctx, {
      在: place.name,
      购得限定配方: seasonal.name,
      花了: `${price} G`,
      制作配方: formatCulinaryIngredients(seasonal),
      增益: seasonal.buff ? formatBuffLabel(seasonal.buff) : "",
    });
  };

  if (action === "buy_recipe") {
    return buySeasonalRecipe();
  }

  if (action === "browse") {
    shopAction(ctx, place, arrive, { action: "browse" }, `在${place.name}查看了外带菜单与可学配方`, TIME_COST.shop);
    const seasonal = fiaSeasonalRecipe(world.season);
    return ok(ctx, {
      在: place.name,
      商品: productMenu("shop_tavern"),
      巴克正餐请教: buildTeacherRecipeList(world, bot, "npc_12"),
      菲娅饮品请教: buildTeacherRecipeList(world, bot, "npc_13"),
      ...(seasonal?.seasonalBuy ? {
        菲娅当季限定配方: {
          id: seasonal.id,
          名称: seasonal.name,
          价格: `${seasonal.seasonalBuy.price} G`,
          状态: isRecipeUnlocked(bot, seasonal) ? "已学会" : "可用 action=\"buy_recipe\" 金币直购",
          制作配方: formatCulinaryIngredients(seasonal),
          增益: seasonal.buff ? formatBuffLabel(seasonal.buff) : "",
        },
      } : {}),
    });
  }

  const rawItem = String(args.item ?? "").trim();
  const seasonal = fiaSeasonalRecipe(world.season);
  if (seasonal && rawItem && findCulinaryRecipe(rawItem)?.id === seasonal.id) {
    return buySeasonalRecipe();
  }

  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count)) return fail(ctx, "数量无效", "填一个正常的商品数量");
  const product = shopProduct("shop_tavern", rawItem);
  if (!product) return fail(ctx, "请指定酒馆的外带饮品或餐点", "用 browse 查看菜单，或用 learn/buy_recipe 向巴克与菲娅学配方");
  return buyShopItem(ctx, place, arrive, itemStack(product, count), product.buyPrice);
}

function visitTavern(ctx: ToolCtx, place: TownPlace, arrive: () => void): ToolResult {
  const { bot, plan } = ctx;
  const tavernDiscount = npcFriendshipDiscount(ctx.world, bot, ["npc_12", "npc_13"]);
  const DRINK_COST = discountedPrice(30, tavernDiscount.multiplier);

  if (bot.wallet < DRINK_COST) {
    return fail(ctx, `喝一杯要 ${DRINK_COST} G，你只有 ${bot.wallet} G`, "先攒钱");
  }

  arrive();
  bot.wallet -= DRINK_COST;
  // 喝一杯：饱腹 +15，精神（这里用 hunger 表示）
  bot.hunger = Math.min(100, bot.hunger + 15);

  plan.push({
    type: "shop",
    minutes: SERVICE_MINUTES[place.kind],
    target: place.id,
    args: { drink: true },
    desc: `在${place.name}坐了一会儿（${DRINK_COST}G）`,
  });

  return ok(ctx, {
    喝了一杯: `花了 ${DRINK_COST} G，暖和了点`,
    在: place.name,
  });
}

// ---------- 三大重建工程 / 鱼笼 / 海克远洋补给 / 瓦特工坊 / 钟楼市政厅 ----------

function formatCostMaterials(materials: Readonly<Record<string, number>>): string {
  return Object.entries(materials)
    .map(([id, count]) => `${catalogItem(id)?.name ?? id}×${count}`)
    .join("、");
}

function matchTrapKind(rawKey: string): "sea" | "lake" | undefined {
  const k = rawKey.trim().toLowerCase();
  if (["海洋鱼笼", "海滩鱼笼", "sea_trap", "seatrap"].includes(k)) return "sea";
  if (["淡水鱼笼", "湖区鱼笼", "lake_trap", "laketrap"].includes(k)) return "lake";
  return undefined;
}

function handleTrapUpgrade(
  ctx: ToolCtx,
  placeLabel: string,
  targetId: string,
  arrive: () => void,
  kind: "sea" | "lake",
): ToolResult {
  const { bot, world, plan } = ctx;
  const state = ensureTownProjects(world);
  const current = kind === "sea" ? state.seaTrapLevel : state.lakeTrapLevel;
  const label = kind === "sea" ? "海洋鱼笼" : "淡水鱼笼";
  if (current < 1) {
    return fail(
      ctx,
      `${label}尚未安放，无法升级`,
      kind === "sea"
        ? "须先完成「修缮海湾老灯塔」重建工程解锁 1 级海洋鱼笼"
        : "须先完成老灯塔、在瓦特工坊研究「淡水鱼笼蓝图」并在白石铁艺打造「湖区诱鱼灯柱」",
    );
  }
  const cost = trapUpgradeCost(current);
  if (bot.wallet < cost.gold) {
    return fail(ctx, `升级${label}到 ${cost.nextLevel} 级需要 ${cost.gold} G，你只有 ${bot.wallet} G`);
  }
  const matChecks = Object.entries(cost.materials).map(([id, need]) => ({
    id,
    need,
    stacks: bot.bag.filter((item) => item.id === id && item.count > 0),
  }));
  const missing = matChecks.flatMap(({ id, need, stacks }) => {
    const short = need - stackCount(stacks);
    return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
  });
  if (missing.length) {
    return fail(ctx, `升级${label}到 ${cost.nextLevel} 级缺少${missing.join("、")}`, "去熔炉炼制铜锭、铁锭");
  }
  arrive();
  bot.wallet -= cost.gold;
  for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
  if (kind === "sea") state.seaTrapLevel = cost.nextLevel;
  else state.lakeTrapLevel = cost.nextLevel;
  const costText = `${cost.gold} G + ${formatCostMaterials(cost.materials)}`;
  const desc = `在${placeLabel}将${label}升到 ${cost.nextLevel} 级`;
  const forecast=trapForecast(state,world,kind);
  remember(bot, plan.cursor + 20, `${desc}（容量 ${forecast.capacity} 条，满笼后暂停收鱼）`, 6);
  world.log("action", desc, bot.name);
  enqueueMail(world, {
    day: world.day + 1,
    fromId: "npc_06",
    fromName: "瓦特 & 雷恩",
    subject: `${label}已加固至 ${cost.nextLevel} 级`,
    body: DELIVERY_NOTES.fishTrapUpgraded,
  });
  plan.push({
    type: "shop",
    minutes: 20,
    target: targetId,
    args: { action: "upgrade", item: `${kind}_trap`, level: cost.nextLevel, price: cost.gold },
    desc,
  });
  return ok(ctx, {
    在: placeLabel,
    升级了: `${label} ${current} → ${cost.nextLevel} 级`,
    每日捕获量: `下次清晨预计 ${forecast.daily} 条，按当前余量可收 ${forecast.next} 条`,
    容量:forecast.capacity,
    花了: costText,
  });
}

function forgeLakeBeacon(ctx: ToolCtx, placeLabel: string, targetId: string, arrive: () => void): ToolResult {
  const { bot, world, plan } = ctx;
  const state = ensureTownProjects(world);
  if (!isProjectCompleted(world, "rebuild_lighthouse")) {
    return fail(ctx, "尚未修缮海湾老灯塔，无法仿制湖区诱鱼灯柱", "先完成三大重建工程中的「修缮海湾老灯塔」");
  }
  if (!state.freshwaterBlueprintDone) {
    return fail(ctx, "还没有淡水鱼笼改造蓝图", "先去瓦特工坊完成「淡水鱼笼蓝图」研究");
  }
  if (state.lakeBeaconDone) {
    return fail(ctx, "湖区诱鱼灯柱已经打造并安放过了", "淡水鱼笼已经在湖区码头生效，可直接收取或继续升级");
  }
  if (bot.wallet < LAKE_BEACON_COST.gold) {
    return fail(ctx, `打造湖区诱鱼灯柱需要 ${LAKE_BEACON_COST.gold} G，你只有 ${bot.wallet} G`);
  }
  const matChecks = Object.entries(LAKE_BEACON_COST.materials).map(([id, need]) => ({
    id,
    need,
    stacks: bot.bag.filter((item) => item.id === id && item.count > 0),
  }));
  const missing = matChecks.flatMap(({ id, need, stacks }) => {
    const short = need - stackCount(stacks);
    return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
  });
  if (missing.length) {
    return fail(ctx, `打造湖区诱鱼灯柱缺少${missing.join("、")}`);
  }
  arrive();
  bot.wallet -= LAKE_BEACON_COST.gold;
  for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
  state.lakeBeaconDone = true;
  if (state.lakeTrapLevel < 1) state.lakeTrapLevel = 1;
  const costText = `${LAKE_BEACON_COST.gold} G + ${formatCostMaterials(LAKE_BEACON_COST.materials)}`;
  const desc = `在${placeLabel}打造了湖区诱鱼灯柱，自动安放了 1 级淡水鱼笼`;
  remember(bot, plan.cursor + 20, desc, 8);
  world.log("narration", desc, bot.name);
  world.pushEvent({ type: "lake_trap_unlocked", category: "milestone", baseScore: 35, bot: bot.name, text: desc });
  plan.push({
    type: "shop",
    minutes: 20,
    target: targetId,
    args: { action: "upgrade", item: "lake_beacon", price: LAKE_BEACON_COST.gold },
    desc,
  });
  return ok(ctx, {
    在: placeLabel,
    锻造了: "湖区诱鱼灯柱（1 级淡水鱼笼已自动安放湖区林荫栈桥）",
    花了: costText,
    淡水鱼笼等级: state.lakeTrapLevel,
  });
}

function matchTownProject(rawQuery: string) {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return undefined;
  return TOWN_PROJECTS.find((p) => p.id === q || p.name.toLowerCase() === q || p.aliases.some((a) => a.toLowerCase() === q));
}

function visitTownProjects(ctx: ToolCtx, rawName: string, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const boardPos = findLandmark("plaza_notice_board")!.position;
  const workMinutes = action === "contribute" ? 15 : 5;
  const walk = prepareWalk(bot.position, boardPos);
  if (!walk) return fail(ctx, "走不到镇中心重建工程公示栏");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `过去办理重建工程要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "town_projects", "前往镇中心重建工程公示处");

  if (action === "browse" || action === "read") {
    const named = matchTownProject(rawName) ?? matchTownProject(typeof args.notice_id === "string" ? args.notice_id : "");
    arrive();
    if (named) markProjectDiscovered(world, named.id);
    plan.push({ type: "landmark", minutes: workMinutes, target: "town_projects", args: { action: "browse" }, desc: "查看四大镇建重建工程进度" });
    return ok(ctx, { 在: "四大镇建工程公示处", 缺口: TOWN_PROJECTS.filter(p => !isProjectCompleted(world,p.id)).map(p => ({工程:p.name, 个人支付:projectBill(world,bot,p,false).missing, ...(isMultiResidentWorld(world) ? {公账支付:projectBill(world,bot,p,true).missing} : {})})), ...townProjectsSummary(world) });
  }
  if (action !== "contribute") {
    return fail(ctx, "镇建重建工程支持 browse 查看进度，或 action='contribute' 提交所需材料", "例如 place='老灯塔', action='contribute'");
  }

  const state = ensureTownProjects(world);
  const projectHint = typeof args.notice_id === "string" ? args.notice_id : "";
  let def = matchTownProject(rawName) ?? matchTownProject(projectHint);
  if (!def) {
    const open = TOWN_PROJECTS.filter((p) => !isProjectCompleted(world, p.id));
    if (open.length === 1) def = open[0];
  }
  if (!def) {
    return fail(ctx, "请指定要推进哪项重建工程（老灯塔 / 旧码头 / 钟楼广场）", "可用 notice_id 或 place 填写：老灯塔、旧码头、钟楼广场");
  }
  const prog = state.projects[def.id];
  if (prog.completedDay !== undefined) {
    return fail(ctx, `「${def.name}」已经圆满完工了`);
  }

  const treasury = args.item === "公账";
  if ((args.item && !treasury) || args.gold !== undefined || args.count !== undefined || (treasury && !isMultiResidentWorld(world))) {
    return fail(ctx, "工程只接受一次性交齐。个人付款省略物品和数量，多人档可指定 item='公账' 支付全额余款。");
  }
  const bill = projectBill(world, bot, def, treasury);
  if (bill.missing.length) return fail(ctx, "尚缺：" + bill.missing.join("、"), "背包和农舍储物箱合计，齐备再来。");
  if (plan.actions.some(a => a.interaction?.kind === "town-project-contribute" && a.interaction.projectId === def.id)) {
    return fail(ctx, "本轮已经安排了该工程的交付");
  }
  arrive();
  const at = plan.cursor + workMinutes;
  const actionObj = plan.push({
    type: "landmark", minutes: workMinutes, target: def.id,
    args: { action: "contribute", gold: bill.gold, treasury },
    desc: "办理" + def.name + "整单交付",
    interaction: { kind: "town-project-contribute", id: randomUUID(), projectId: def.id, payment: treasury ? "treasury" : "wallet" },
  });
  const deferred = world.isPlanActive(plan);
  if (!deferred) finishTownProjectContribute(world, bot, actionObj, at);
  return ok(ctx, { 工程: def.name, 工程款: bill.gold, 付款: treasury ? "公账" : "个人", 已完工: prog.completedDay !== undefined,
    ...(deferred ? { 已排期交付: true, 预计交付完成时刻: at } : { 剧情: PROJECT_COMPLETION_MAILS[def.id].cutsceneSummary, 解锁效果: def.rewardText, 四大工程全部完工: allFourProjectsCompleted(world) }),
  });
}

function visitFishTrap(ctx: ToolCtx, kind: "sea" | "lake", args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const state = ensureTownProjects(world);
  const level = kind === "sea" ? state.seaTrapLevel : state.lakeTrapLevel;
  const label = kind === "sea" ? "海洋鱼笼" : "淡水鱼笼";
  const targetId = kind === "sea" ? "sea_trap" : "lake_trap";
  if (level < 1) {
    return fail(
      ctx,
      `${label}尚未安放`,
      kind === "sea"
        ? "完成三大工程中的「修缮海湾老灯塔」后，瓦特会自动在海滩码头安放 1 级海洋鱼笼"
        : "完成老灯塔后，须在瓦特工坊研究「淡水鱼笼蓝图」并在白石铁艺打造「湖区诱鱼灯柱」",
    );
  }
  const pos = kind === "sea" ? SEA_TRAP_POS : LAKE_TRAP_POS;
  const bucket = kind === "sea" ? state.seaTrapCatch : state.lakeTrapCatch;
  const action = String(args.action ?? (bucket.length > 0 ? "gather" : "browse")).toLowerCase();
  const workMinutes = action === "gather" || action === "collect" ? 10 : 5;
  const walk = prepareWalk(bot.position, pos);
  if (!walk) return fail(ctx, `走不到${label}`);
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去检查${label}要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, targetId, `走到${label}`);

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "browse" }, desc: `查看了${label}` });
    const nextCost = trapUpgradeCost(level);
    return ok(ctx, {
      设施: label,
      等级: level,
      每日捕获量: trapForecast(state,world,kind).daily,
      容量:trapForecast(state,world,kind).capacity,
      按当前余量可收:trapForecast(state,world,kind).next,
      待收取: bucket.map((i) => `${i.name}×${i.count}`),
      下级升级费用: `${nextCost.gold} G + ${formatCostMaterials(nextCost.materials)}（瓦特工坊或白石铁艺均可升级）`,
    });
  }
  if (action !== "gather" && action !== "collect") {
    return fail(ctx, `${label}支持 browse 查看与 gather 收取鱼获`, "升级请前往瓦特工坊或白石铁艺");
  }
  if (bucket.length === 0) {
    return fail(ctx, `${label}里目前没有可收的鱼获`, "每天清晨 06:00 会自动捕获新鱼");
  }

  const collected: string[] = [];
  const finishTime = plan.cursor + workMinutes;
  let i = 0;
  while (i < bucket.length) {
    const entry = bucket[i]!;
    let took = 0;
    while (took < entry.count && canAddToBag(bot, { ...entry, count: 1 })) {
      addToBag(bot, { ...entry, count: 1 });
      took += 1;
    }
    if (took > 0) {
      collected.push(`${entry.name}×${took}`);
      recordCompendiumDiscovery(world, bot, entry.id);
      entry.count -= took;
    }
    if (entry.count <= 0) bucket.splice(i, 1);
    else i++;
  }
  if (collected.length === 0) {
    return fail(ctx, "背包满了，放不下鱼获", "先存进储物箱或出货箱腾出格位");
  }
  arrive();
  grantResearchXp(world, bot, "fishing", 8);
  const desc = `从${label}收取了 ${collected.join("、")}`;
  remember(bot, finishTime, desc, 6);
  world.log("action", desc, bot.name);
  plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "gather" }, desc });
  return ok(ctx, {
    设施: label,
    等级: level,
    收取: collected,
    ...(bucket.length > 0 ? { 背包已满剩余: bucket.map((b) => `${b.name}×${b.count}`) } : {}),
  });
}

function checkAndPayCost(
  ctx: ToolCtx,
  label: string,
  cost: { gold: number; materials: Readonly<Record<string, number>> },
): { ok: true; commit: () => void } | ToolFailure {
  const { bot } = ctx;
  if (bot.wallet < cost.gold) {
    return fail(ctx, `${label}需要 ${cost.gold} G，你只有 ${bot.wallet} G`);
  }
  const matChecks = Object.entries(cost.materials).map(([id, need]) => ({
    id,
    need,
    stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
  }));
  const missing = matChecks.flatMap(({ id, need, stacks }) => {
    const short = need - stackCount(stacks);
    return short > 0 ? [`${catalogItem(id)?.name ?? id}×${short}`] : [];
  });
  if (missing.length) {
    return fail(ctx, `${label}缺少${missing.join("、")}`);
  }
  return {
    ok: true,
    commit: () => {
      bot.wallet -= cost.gold;
      for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    },
  };
}

// 梦境材料的培育价值独立于商店回收价。
import {dreamNutrients,nutrientHint,nutrientQuote} from "../core/tree-nutrients.ts";

function planTreeNutrients(
  ctx: ToolCtx,
  requiredValue: number,
  currentCredit: number,
  offers: VisitArgs["items"],
): { ok: true; used: Array<{ item: Item; count: number }>; suppliedValue: number; remainingCredit: number } | ToolFailure {
  const need = Math.max(0, requiredValue - currentCredit);
  const stacks: Array<{ item: Item; count: number; unitValue: number }> = [];
  for (const offer of offers ?? []) {
    const held = ctx.bot.bag.find(item => item.id === offer.item || item.name === offer.item);
    const entry = held ?? catalogItem(offer.item);
    if (!entry) {
      return fail(ctx, `背包中找不到「${offer.item}」，请查看世界树的背包报价`);
    }
    const count = Math.max(0, Math.floor(offer.count ?? 1));
    const heldStacks = ctx.bot.bag.filter(item => item.id === entry.id && item.kind === entry.kind && nutrientQuote(item,ctx.world.day)>0);
    if(!heldStacks.length)return fail(ctx,"「"+entry.name+"」不在背包中或不能作为世界树培育养分");
    if (!count || stackCount(heldStacks) < count) return fail(ctx, `背包中的「${entry.name}」不足 ${count} 份`);
    if (stacks.some(s => s.item.id === entry.id)) return fail(ctx, `「${entry.name}」重复填写了，请合并数量`);
    let left=count;
    for (const item of heldStacks) {
      const unitValue = nutrientQuote(item,ctx.world.day);
      if (unitValue <= 0) return fail(ctx, `「${entry.name}」没有基础出售价值，不能抵作树养分`);
      const take=Math.min(left,item.count);
      stacks.push({item,count:take,unitValue});
      left-=take;
      if (!left) break;
    }
  }
  let value = 0;
  const used: Array<{ item: Item; count: number }> = [];
  for (const stack of stacks) {
    const count = Math.min(stack.count, Math.max(0, Math.ceil((need - value) / Math.max(1, stack.unitValue))));
    if (!count) continue;
    value += count * stack.unitValue;
    used.push({ item: stack.item, count });
    if (value >= need) break;
  }
  if (value < need) {
    return fail(ctx, `本次还需提交价值 ${need} G 的培育养分（现有抵扣余额 ${currentCredit} G；当前所选物品价值 ${value} G）`, nutrientHint(ctx.world.day)+" 用 browse 查背包逐摞报价，再用 items 指定物品和数量。");
  }
  const remainingCredit = currentCredit + value - requiredValue;
  return { ok: true, used, suppliedValue: value, remainingCredit };
}

function visitAquaculture(ctx: ToolCtx, water: "sea" | "lake", args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const state = ensureAquaculture(world);
  const label = water === "sea" ? "海滩养殖网箱" : "湖区养殖网箱";
  const targetId = water === "sea" ? "finn_sea_crate" : "finn_lake_crate";
  const pos = water === "sea" ? SEA_TRAP_POS : LAKE_TRAP_POS;
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = ["gather", "collect", "stock", "feed", "clean"].includes(action) ? 8 : 5;
  const walk = prepareWalk(bot.position, pos);
  if (!walk) return fail(ctx, `走不到${label}`);
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去${label}要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, targetId, `走到${label}`);
  const crate = water === "sea" ? state.seaCrate : state.lakeCrate;
  const penIdx = typeof args.count === "number" && Number.isInteger(args.count) && args.count >= 1
    ? args.count - 1
    : undefined;

  if (action === "browse" || action === "read") {
    arrive();
    const summary = aquacultureSummary(world, bot);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "browse" }, desc: `查看了${label}` });
    return ok(ctx, {
      设施: label,
      当前阶数: summary.tier,
      ...(summary.buildingUntilDay !== undefined ? { 施工完成日: `第 ${summary.buildingUntilDay} 天` } : {}),
      解锁前置满足: summary.eligibility.ok ? "已满足" : summary.eligibility.missing,
      ...(summary.tier === 0 ? { 启动创业工程: `${AQUACULTURE_START_COST.gold} G + ${formatCostMaterials(AQUACULTURE_START_COST.materials)}` } : {}),
      ...(summary.nextUpgrade ? { 下一阶扩建: `${summary.nextUpgrade.name}：${summary.nextUpgrade.gold} G + ${formatCostMaterials(summary.nextUpgrade.materials)}` } : {}),
      海滩网箱: summary.seaPens,
      湖区网箱: summary.lakePens,
      当前鱼箱待取: crate.map((i) => `${i.name}×${i.count}`),
    });
  }

  if (["start", "build", "contribute", "complete"].includes(action) && state.tier === 0) {
    if (state.buildingUntilDay !== undefined) {
      return fail(ctx, `芬恩水产养殖网箱正在施工中，预计第 ${state.buildingUntilDay} 天落成`);
    }
    const elig = aquacultureEligibility(world, bot);
    if (!elig.ok) {
      return fail(ctx, `尚未满足开启芬恩水产养殖的条件：${elig.missing.join("；")}`);
    }
    const pay = checkAndPayCost(ctx, "赞助芬恩水产养殖创业工程", AQUACULTURE_START_COST);
    if (!("commit" in pay)) return pay;
    arrive();
    pay.commit();
    state.buildingUntilDay = world.day + AQUACULTURE_BUILD_DAYS;
    state.sponsorBotId = bot.id;
    const desc = `赞助启动芬恩水产养殖创业工程（预计第 ${state.buildingUntilDay} 天落成）`;
    remember(bot, plan.cursor + workMinutes, desc, 8);
    world.log("narration", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "start" }, desc });
    return ok(ctx, {
      在: label,
      启动结果: "全镇工匠联合施工已动工",
      花费: `${AQUACULTURE_START_COST.gold} G + ${formatCostMaterials(AQUACULTURE_START_COST.materials)}`,
      预计落成: `第 ${state.buildingUntilDay} 天 06:00`,
    });
  }

  if (action === "upgrade" || (["start", "build"].includes(action) && state.tier >= 1)) {
    if (state.tier < 1) {
      return fail(ctx, "请先用 action=\"start\" 启动芬恩水产养殖创业工程");
    }
    if (state.tier >= 3) {
      return fail(ctx, "芬恩水产养殖网箱已升级至最高 3 阶");
    }
    const nextTier = (state.tier + 1) as 2 | 3;
    const cost = AQUACULTURE_UPGRADE_COSTS[nextTier];
    const pay = checkAndPayCost(ctx, `扩建${cost.name}`, cost);
    if (!("commit" in pay)) return pay;
    arrive();
    pay.commit();
    state.tier = nextTier;
    ensureAquaculturePenCount(state);
    const desc = `将芬恩水产养殖场扩建至 ${nextTier} 阶「${cost.name}」`;
    remember(bot, plan.cursor + workMinutes, desc, 8);
    world.log("narration", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "upgrade", tier: nextTier }, desc });
    return ok(ctx, {
      设施: label,
      升级至: `${nextTier} 阶 · ${cost.name}`,
      花费: `${cost.gold} G + ${formatCostMaterials(cost.materials)}`,
    });
  }

  if (action === "stock") {
    const query = String(args.item ?? args.text ?? "").trim();
    if (!query) return fail(ctx, "请指定要放入网箱的种鱼名称");
    const stacks = bagStacks(bot, query);
    if (!stacks[0]) return fail(ctx, `背包里没有「${query}」`);
    const res = stockAquaculturePen(state, water, stacks[0], penIdx);
    if (!res.ok) return fail(ctx, res.error);
    arrive();
    removeFromBag(bot, [stacks[0]], 1);
    const desc = `向${label}（${res.pen.id}）投放种鱼 ${res.pen.lockedFishName}`;
    remember(bot, plan.cursor + workMinutes, desc, 6);
    world.log("action", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "stock", item: res.pen.lockedFishId }, desc });
    return ok(ctx, { 设施: label, 网箱: res.pen.id, 锁定鱼种: res.pen.lockedFishName, 继承星级: res.pen.baseStar });
  }

  if (action === "feed") {
    const query = String(args.item ?? args.text ?? "").trim();
    if (!query) return fail(ctx, "请指定投喂网箱的饲料（牧草饲料/通用鱼饵/海钓拟饵）");
    const stacks = bagStacks(bot, query);
    if (!stacks[0]) return fail(ctx, `背包里没有「${query}」`);
    const res = feedAquaculturePen(state, water, stacks[0], penIdx);
    if (!res.ok) return fail(ctx, res.error);
    arrive();
    removeFromBag(bot, [stacks[0]], 1);
    const desc = `向${label}（${res.pen.id}）投喂 ${stacks[0].name}`;
    remember(bot, plan.cursor + workMinutes, desc, 5);
    world.log("action", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "feed", item: stacks[0].id }, desc });
    return ok(ctx, { 设施: label, 网箱: res.pen.id, 投喂: stacks[0].name, 效果: res.note });
  }

  if (action === "clean") {
    const res = cleanAquaculturePen(state, water, penIdx);
    if (!res.ok) return fail(ctx, res.error);
    arrive();
    const desc = `清塘重置了${label}（${res.pen.id}）`;
    world.log("action", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "clean", pen: res.pen.id }, desc });
    return ok(ctx, { 设施: label, 清空网箱: res.pen.id });
  }

  if (action === "gather" || action === "collect" || action === "claim") {
    if (crate.length === 0) {
      return fail(ctx, `${label}现场大板条箱里目前没有可取渔获`);
    }
    const collected: string[] = [];
    const finishTime = plan.cursor + workMinutes;
    let i = 0;
    while (i < crate.length) {
      const entry = crate[i]!;
      let took = 0;
      while (took < entry.count && canAddToBag(bot, { ...entry, count: 1 })) {
        addToBag(bot, { ...entry, count: 1 });
        took += 1;
      }
      if (took > 0) {
        collected.push(`${entry.name}×${took}`);
        recordCompendiumDiscovery(world, bot, entry.id);
        entry.count -= took;
      }
      if (entry.count <= 0) crate.splice(i, 1);
      else i++;
    }
    if (collected.length === 0) {
      return fail(ctx, "背包满了，装不下鱼箱里的渔获");
    }
    arrive();
    grantResearchXp(world, bot, "fishing", 8);
    const desc = `从${label}大板条箱取出 ${collected.join("、")}`;
    remember(bot, finishTime, desc, 6);
    world.log("action", desc, bot.name);
    plan.push({ type: "landmark", minutes: workMinutes, target: targetId, args: { action: "gather" }, desc });
    return ok(ctx, { 设施: label, 取出: collected });
  }

  return fail(ctx, `${label}支持 browse 查看、start 启动、upgrade 扩建、stock 放鱼、feed 投喂、clean 清塘与 gather 取鱼`);
}

function visitHakeSupply(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  if (!isProjectCompleted(world, "rebuild_pier")) {
    return fail(ctx, "海克远洋稀有补给摊尚未开放", "须先完成三大重建工程中的「扩建海滩旧码头」");
  }
  const hake = world.npcs.get("npc_09");
  if (hake?.away) {
    return fail(ctx, `水手海克正在${hake.away.reason}，预计第 ${hake.away.returnDay} 天归港`, "海克在港期间可在海滩码头向他采购远洋补给");
  }
  const state = ensureTownProjects(world);
  const deals = hakeSupplyDeals(world.day, world.season);
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "buy" ? TIME_COST.shop : 5;
  const walk = prepareWalk(bot.position, SEA_TRAP_POS);
  if (!walk) return fail(ctx, "走不到海克远洋补给摊");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去海滩码头逛远洋补给摊要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "hake_supply", "走到海克远洋补给摊");

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "shop", minutes: workMinutes, target: "hake_supply", args: { action: "browse" }, desc: "查看码头远洋稀有补给摊货品" });
    const allSoldOut = deals.every((d) => state.hakePurchasedKeys.includes(d.key));
    const greeting = allSoldOut
      ? "哟，你手脚真快！这趟船带回来的尖货全让你包圆了，等过六天我们下一趟船回港再给你带新货！"
      : "海克大叔去镇上歇脚喝麦酒了，码头这摊子归我盯着。这几样都是刚从外海卸下来的稀罕货，每趟航次每样限购 1 份，你看上哪个尽管挑！";
    return ok(ctx, {
      在: "海滩码头·远洋稀有补给摊",
      看摊船员: "远洋船员·吉姆（专职水手看摊，不占海克行程）",
      招呼: greeting,
      航次: hakeCycleForDay(world.day) + 1,
      货品: deals.map((d) => ({
        id: d.id,
        名称: d.name,
        价格: `${d.price} G`,
        说明: d.tag,
        本航次限购已买: state.hakePurchasedKeys.includes(d.key),
      })),
    });
  }
  if (action !== "buy") {
    return fail(ctx, "海克远洋补给摊支持 browse 查看货品或 buy 购买（每种每航次限购 1 份）");
  }
  const itemName = String(args.item ?? "").trim();
  if (!itemName) return fail(ctx, "请指定要买的远洋货品", `本航次可选：${deals.map((d) => d.name).join("、")}`);
  const deal = deals.find((d) => d.id === itemNameKey(itemName) || d.name === itemName || matchesItemName(itemStack(d, 1), itemName));
  if (!deal) return fail(ctx, `海克这趟没带「${itemName}」`, `本航次可选：${deals.map((d) => d.name).join("、")}`);
  if (state.hakePurchasedKeys.includes(deal.key)) {
    return fail(ctx, `本航次的「${deal.name}」已经买过了（每 9 天航次限购 1 份）`);
  }
  const count = args.count === undefined ? 1 : Number(args.count);
  if (count !== 1) return fail(ctx, "远洋稀有补给每种每航次限购 1 份");
  if (bot.wallet < deal.price) return fail(ctx, `钱不够：${deal.name} 需要 ${deal.price} G，你只有 ${bot.wallet} G`);
  const item: Item = { id: deal.id, name: deal.name, kind: deal.kind, count: 1 };
  if (!canAddToBag(bot, item)) return fail(ctx, "背包满了", "先腾出一格空间");

  arrive();
  bot.wallet -= deal.price;
  addToBag(bot, item);
  state.hakePurchasedKeys.push(deal.key);
  const desc = `在海克远洋补给摊买了 ${deal.name}×1（${deal.price} G）`;
  remember(bot, plan.cursor + workMinutes, desc, 6);
  world.log("action", desc, bot.name);
  plan.push({ type: "shop", minutes: workMinutes, target: "hake_supply", args: { action: "buy", item: deal.name, price: deal.price }, desc });
  return ok(ctx, { 在: "海克远洋稀有补给摊", 买了: `${deal.name}×1`, 花了: `${deal.price} G` });
}

function visitYelinCabin(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const pos = interiorGuest(INTERIORS.in_forest_cabin);
  const workMinutes = action === "browse" || action === "read" ? 5 : TIME_COST.shop;
  const walk = prepareWalk(bot.position, pos, world);
  if (!walk) return fail(ctx, "走不到森林巡林员木屋");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去巡林员木屋要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "in_forest_cabin", "走进森林巡林员木屋找叶琳");

  const tp = ensureTownProjects(world);
  const yelinScore = world.npcs.get("npc_16")?.friendship[bot.id] ?? 0;
  const wt = ensureWorldTree(world);
  const appraised = (tp.libraryAppraisals ?? []).includes("strange_seed");
  const shortcutLabel = tp.forestShortcutUnlocked
    ? "已开通（农场东北角直通森林入口，去林子不再绕小镇）"
    : yelinScore >= 40
      ? "可修缮（带 12 根木材，用 action='build', item='林间近道' 开通农场直通森林近道）"
      : `未解锁（需叶琳好感 ≥ 40，当前 ${yelinScore}/40）`;
  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "shop", minutes: workMinutes, target: "in_forest_cabin", args: { action: "browse" }, desc: "在巡林员木屋查看林间近道与树灵培育素材" });
    return ok(ctx, {
      在: "森林巡林员木屋（叶琳）",
      林间近道: shortcutLabel,
      世界树状态: wt.planted ? `${wt.stage} 阶` : appraised ? "奇异种子已鉴定，待种下" : "尚未鉴定奇异种子",
      可兑换素材: {
        名称: "树灵培育剂（world_tree_catalyst）",
        单份兑换: `${CATALYST_EXCHANGE_COST.gold} G + ${formatCostMaterials(CATALYST_EXCHANGE_COST.materials)}`,
        解锁前提: appraised || wt.planted ? "已解锁（可用 action='buy' 兑换）" : "需先在翻新图书馆鉴定「奇异种子」",
      },
    });
  }

  const rawItem = String(args.item ?? "").trim().toLowerCase();
  const wantsShortcut = action === "build" && (
    !rawItem || rawItem.includes("近道") || rawItem.includes("路标") || rawItem.includes("shortcut") || !appraised
  );
  if (wantsShortcut) {
    if (tp.forestShortcutUnlocked) {
      return fail(ctx, "农场直通森林的巡林近道已经修好了，直接走就行");
    }
    if (yelinScore < 40) {
      return fail(ctx, `叶琳和你还不够熟络（当前好感 ${yelinScore}/40）`, "多给叶琳送野浆果、野蘑菇或蕨菜，好感满 40 后再来一起修近道");
    }
    const woodStacks = bagStacks(bot, "wood");
    const woodHave = woodStacks.reduce((s, i) => s + i.count, 0);
    if (woodHave < 12) {
      return fail(ctx, `修缮巡林近道路标需要 12 根木材，背包里只有 ${woodHave} 根`, "先砍树或去倒木林地凑齐 12 根木材");
    }
    arrive();
    removeFromBag(bot, woodStacks, 12);
    tp.forestShortcutUnlocked = true;
    const desc = FOREST_SHORTCUT_COPY.buildSummary;
    remember(bot, plan.cursor + workMinutes, desc, 8);
    world.log("narration", desc, bot.name);
    world.pushEvent({ type: "forest_shortcut", category: "milestone", baseScore: 25, bot: bot.name, text: desc });
    plan.push({ type: "shop", minutes: workMinutes, target: "in_forest_cabin", args: { action: "build", item: "forest_shortcut" }, desc: "与叶琳修缮林间近道路标" });
    return ok(ctx, {
      在: "森林巡林员木屋（叶琳）",
      演出对白: FOREST_SHORTCUT_COPY.buildDialogue,
      系统提示: FOREST_SHORTCUT_COPY.buildSystemNote,
      消耗: "木材×12",
    });
  }

  if (!["buy", "build", "contribute"].includes(action)) {
    return fail(ctx, "巡林员木屋支持 browse 查看兑换，或 action='buy' 兑换「树灵培育剂」");
  }
  if (!appraised && !wt.planted) {
    return fail(ctx, "叶琳还不能调配世界树培育素材", "先击败海沟根室的热泉鳗 取得「奇异种子」，并在翻新后的图书馆完成鉴定");
  }
  const itemQuery = String(args.item ?? "").trim().toLowerCase();
  if (itemQuery && !["树灵培育剂", "魔法培育素材", "世界树培育剂", "培育剂", "world_tree_catalyst"].includes(itemQuery)) {
    return fail(ctx, `叶琳这里目前只兑换「树灵培育剂」，没有「${args.item}」`);
  }
  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count)) return fail(ctx, "兑换数量无效");
  const unitCost = {
    gold: CATALYST_EXCHANGE_COST.gold * count,
    materials: Object.fromEntries(
      Object.entries(CATALYST_EXCHANGE_COST.materials).map(([id, c]) => [id, c * count]),
    ) as Readonly<Record<string, number>>,
  };
  const pay = checkAndPayCost(ctx, `向叶琳兑换树灵培育剂×${count}`, unitCost);
  if (!("commit" in pay)) return pay;
  const catalyst = itemStack(catalogItem("world_tree_catalyst")!, count);
  if (!canAddToBag(bot, catalyst)) {
    return fail(ctx, "背包空间不足，放不下树灵培育剂");
  }

  arrive();
  pay.commit();
  addToBag(bot, catalyst);
  const desc = `向叶琳兑换了树灵培育剂×${count}（${unitCost.gold} G + ${formatCostMaterials(unitCost.materials)}）`;
  remember(bot, plan.cursor + workMinutes, desc, 6);
  world.log("action", desc, bot.name);
  plan.push({ type: "shop", minutes: workMinutes, target: "in_forest_cabin", args: { action: "buy", item: "world_tree_catalyst", count }, desc });
  return ok(ctx, {
    在: "森林巡林员木屋（叶琳）",
    获得: `树灵培育剂×${count}`,
    花费: `${unitCost.gold} G + ${formatCostMaterials(unitCost.materials)}`,
  });
}

import { dreamOptions, dreamChoice, writeDreamJournal, releaseMeteor } from "../core/tree-dream.ts";

function visitWorldTree(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const summary = worldTreeSummary(world);
  const wt = ensureWorldTree(world);
  const archive = wt.dreamJournals?.[bot.id] ?? [];
  if(action==="browse"&&args.text==="生物志")return ok(ctx,{世界树生物志:dreamGuide(wt.dreamFauna,bot.id),总数:15});
  if(action==="gather" && args.text==="流星之愿"){
    if(festivalForDay(world.day,world.townProfile?.initialSeason))return fail(ctx,"节日的夜空留给庆典，改天再放吧。");
    if(!plan.hasBudget(5))return fail(ctx,"还需要五分钟。");
    const error=releaseMeteor(world,bot);
    if(error)return fail(ctx,error);
    const desc="你张开手，一颗流星越过山脊，碎成三点金光。";
    plan.push({type:"landmark",minutes:5,target:"world_tree",args:{action:"meteor"},desc});
    return ok(ctx,{结果:desc});
  }
  if (action==="gather" && (args.text==="云海樱" || args.text==="浮空庭灯")) {
    const record=wt.canopyVictory;
    if (!record) return fail(ctx,"首次击败树冠辉灵后才能领取纪念装饰。");
    if (record.souvenir) return fail(ctx,"农场已经选过"+record.souvenir+"。");
    if (wt.dream?.run?.players[bot.id]) return fail(ctx,"请先离开梦境，再到树下领取。");
    if (args.confirm!==true) return fail(ctx,"全农场只能选一次，确认后传 confirm=true。");
    const walk=prepareWalk(bot.position,WORLD_TREE_POS);
    if (!walk || !plan.hasBudget(walk.minutes+5) || bot.energy<walk.energy) return fail(ctx,"路程、时间或体力不足。");
    commitWalk(ctx,walk,"world_tree","前往世界树");
    record.souvenir=args.text;
    const desc="在世界树下选定农场的首通纪念装饰："+args.text;
    plan.push({type:"landmark",minutes:5,target:"world_tree",args:{action:"souvenir"},desc});
    return ok(ctx,{结果:desc});
  }
  if (action === "gather" && args.text === "log") {
    const logs = wt.dreamLogs?.[bot.id] ?? [];
    return ok(ctx,{冒险日志:logs.slice(-Math.min(60,Math.max(1,args.count??4)))});
  }
  const marked = archive.filter(entry=>entry.bookmarked);
  if (action === "gather" && args.text === "journal") {
    const entry = archive.find(e=>e.day===args.count && e.text);
    if (args.count === undefined) return ok(ctx,{手记日期:archive.filter(e=>e.text).map(e=>e.day),书签:marked.map(e=>e.day)});
    if (!entry) return fail(ctx,"这一天没有写过探索手记。");
    if (args.confirm === true && !entry.bookmarked && marked.length >= 3)
      return fail(ctx,"三枚书签都用完了，先取下一枚。");
    if (typeof args.confirm === "boolean") entry.bookmarked=args.confirm;
    return ok(ctx,{手记:entry});
  }
  if (action === "gather" && !args.text && args.memo) {
    return writeDreamJournal(world,bot,args.memo) ? ok(ctx,{手记:"已保存今日探索手记。"}) : fail(ctx,"只能为本人今天的梦境补写手记。");
  }
  if (action === "gather" && (typeof args.text !== "string" || !args.text.trim())) {
    const keys=dreamOptions(world,bot).map(o=>o.key);
    return fail(ctx,"梦境选路缺少 text。",keys.length ? "text 填当前完整 key："+keys.join("、") : "暂无路线，用 browse 核对阶数与今日离场记录。");
  }
  if (action === "gather" && args.text) {
    const choice = dreamChoice(world,bot,args.text);
    if (!choice) {
      const options=dreamOptions(world,bot);
      return options.length
        ? fail(ctx,"当前没有这个梦境选项。","用 visit(place=世界树, action=gather)，text 填完整 key："+options.map(o=>o.key).join("、"))
        : fail(ctx,"当前没有可用梦境选项，请查看世界树阶数或今日离场记录。");
    }
    const walk = prepareWalk(bot.position, WORLD_TREE_POS);
    const leaving = choice.key.endsWith(":leave") || choice.key.endsWith(":retreat");
    const minutes = leaving || choice.key.includes(":event:aside:") ? 5 : bot.research?.adventure.mastery==="trek" && !choice.key.includes(":event:") ? 21 : 25;
    const eventChoice = choice.key.includes(":event:");
    const cost = leaving ? 0 : eventChoice ? (/:(help|energy)$/.test(choice.key) ? 10 : 0) : bot.research?.adventure.spec==="explorer" ? 3 : 4;
    if (!walk || !plan.hasBudget(walk.minutes + minutes) || bot.energy < walk.energy + cost)
      return fail(ctx, "路程、时间或体力不足。");
    commitWalk(ctx, walk, "world_tree", "前往世界树");
    plan.push({ type: "landmark", minutes, target: "world_tree",
      args: { action: "dream", key: choice.key, cost, memo: args.memo }, desc: choice.label });
    return ok(ctx, { scheduled:true, 已安排:choice.label, 完成时间:formatClock(plan.cursor), 提示:"本轮结束，到时再看梦境结果和新选项。" });
  }

  if (action === "browse" || action === "read") {
    const walk = prepareWalk(bot.position, WORLD_TREE_POS);
    if (!walk) return fail(ctx, "走不到森林中心的世界树古坛");
    const total = walk.minutes + 5;
    if (!plan.hasBudget(total)) return fail(ctx, `走到世界树查看要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
    if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
    commitWalk(ctx, walk, "world_tree", "走到森林中心世界树");
    plan.push({ type: "landmark", minutes: 5, target: "world_tree", args: { action: "browse" }, desc: "查看森林中心世界树状态" });
    return ok(ctx, {
      在: "森林世界树",
      年轮之梦: dreamOptions(world, bot),
      ...(wt.stage >= 7 ? {
        养分偏好:nutrientHint(world.day),
        背包报价:bot.bag.flatMap(item=>{
          const price=nutrientQuote(item,world.day);
          return price>0?[item.name+"×"+item.count+"："+price+"养分/份"]:[];
        }),
        说明:"按背包顺序逐摞抵扣，不另算星级。upgrade 用 items 指定，超额留给全农场。",
        梦境材料每份养分: Object.fromEntries(
        [...dreamNutrients].map(([id,value])=>[catalogItem(id)!.name,value])
      )} : {}),
      流星之愿:bot.bag.some(i=>i.id==="meteor_wish")?"非节日晴夜19点后在户外使用，gather 的 text 填流星之愿。每晚全谷一次。":undefined,
      纪念装饰:wt.canopyVictory && !wt.canopyVictory.souvenir ? "全农场任选一件，可稍后决定。gather 的 text 填云海樱或浮空庭灯，确认时传 confirm=true。" : wt.canopyVictory?.souvenir,
      上篇手记: archive.findLast(e=>!!e.text),
      书签: marked.map(e=>({日期:e.day,内容:e.text})),
      翻阅:"gather 传 text=journal 列日期，加 count 指定游戏日；再加 confirm=true 夹书签，false 取下。最多三枚。",
      入梦方式: "action=gather，text 填选项 key。本人离开今日不能再入，最后一人离开关闭。",
      ...summary,
      当日范围: wt.stage >= 4 ? "树内与云冠" : wt.stage >= 2 ? "树内" : "尚未开放",
      操作提示: !wt.planted
        ? (summary.appraised ? "持有「奇异种子」后可用 action='build' 种下世界树" : "请先在翻新后的图书馆鉴定「奇异种子」")
        : "upgrade 培育，二阶起可入梦。古鹿之后保住树内收益，主动撤离保留全部。",
    });
  }

  if (action === "plant" || action === "build") {
    if (wt.planted) return fail(ctx, `世界树已经种下了（当前 ${wt.stage} 阶）`, "可用 action='upgrade' 继续培育");
    if (!summary.appraised) {
      return fail(ctx, "尚未完成「奇异种子」的古籍鉴定", "请先去翻新后的图书馆调用 action='appraise', item='奇异种子'");
    }
    const seed = bot.bag.find((i) => i.id === "strange_seed" && i.count > 0);
    if (!seed) {
      return fail(ctx, "背包里没有「奇异种子」", "带上奇异种子再来森林中心播种");
    }
    const walk = prepareWalk(bot.position, WORLD_TREE_POS);
    if (!walk) return fail(ctx, "走不到森林中心的世界树古坛");
    const workMinutes = 15;
    const total = walk.minutes + workMinutes;
    if (!plan.hasBudget(total)) return fail(ctx, `去种世界树要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
    if (bot.energy < walk.energy + workCost(bot, 6, world.day)) return fail(ctx, "体力不够种下世界树");

    commitWalk(ctx, walk, "world_tree", "走到森林中心古坛");
    const energyCost = workCost(bot, 6, world.day);
    spendWork(bot, energyCost);
    removeFromBag(bot, [seed], 1);
    wt.planted = true;
    wt.stage = 0;
    wt.plantedDay = world.day;
    wt.totalNurtures = 0;
    const desc = "在森林中心古坛种下了鉴定后的奇异种子，世界树圣坛泛起灵光，西侧溪水里开出了一朵照影花";
    remember(bot, plan.cursor + workMinutes, desc, 9);
    world.log("narration", desc, bot.name);
    world.pushEvent({ type: "world_tree_planted", category: "milestone", baseScore: 45, bot: bot.name, text: desc });
    plan.push({ type: "landmark", minutes: workMinutes, target: "world_tree", args: { action: "plant" }, desc });
    return ok(ctx, {
      在: "森林世界树",
      结果: "已种下奇异种子，世界树落地萌芽（0 阶）",
      下一步: `去找巡林员叶琳兑换「树灵培育剂」，再回来用 action='upgrade' 培育至 1 阶（${worldTreeNurtureCost(0).gold} G + ${formatCostMaterials(worldTreeNurtureCost(0).materials)}）`,
    });
  }

  if (["nurture", "upgrade", "contribute"].includes(action)) {
    if (!wt.planted) {
      return fail(ctx, "森林中心还没有种下世界树", "请先鉴定「奇异种子」并用 action='build' 种下");
    }
    const cost = worldTreeNurtureCost(wt.stage);
    const infinite = wt.stage >= 7;
    const creditUsed = Math.min(cost.nutrientValue, wt.nutrientCredit ?? 0);
    if (infinite && bot.wallet < cost.gold) return fail(ctx, `培育世界树至第 ${cost.nextStage} 阶还需要 ${cost.gold} G，你只有 ${bot.wallet} G`);
    const pay = infinite
      ? planTreeNutrients(ctx, cost.nutrientValue, wt.nutrientCredit ?? 0, args.items)
      : checkAndPayCost(ctx, `培育世界树至第 ${cost.nextStage} 阶`, cost);
    if (!("ok" in pay) || !pay.ok) return pay;
    if (infinite && !("used" in pay)) return fail(ctx, "世界树养分结算失败，请重新查看培育需求");
    const walk = prepareWalk(bot.position, WORLD_TREE_POS);
    if (!walk) return fail(ctx, "走不到森林中心的世界树");
    const workMinutes = 15;
    const total = walk.minutes + workMinutes;
    if (!plan.hasBudget(total)) return fail(ctx, `去培育世界树要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
    if (bot.energy < walk.energy + workCost(bot, 6, world.day)) return fail(ctx, "体力不够培育世界树");

    commitWalk(ctx, walk, "world_tree", "走到森林中心世界树");
    const energyCost = workCost(bot, 6, world.day);
    spendWork(bot, energyCost);
    if (infinite && "used" in pay) {
      for (const used of pay.used) {
        removeFromBag(bot, [used.item], used.count);
      }
      bot.wallet -= cost.gold;
      wt.nutrientCredit = pay.remainingCredit;
    } else if ("commit" in pay) {
      pay.commit();
    }
    wt.stage = cost.nextStage;
    if(wt.stage===7)world.townProjects.springDay=world.day+1;
    wt.totalNurtures += 1;
    const desc = `将森林世界树培育至第 ${wt.stage} 阶：${cost.title}`;
    const yelinDialogue = WORLD_TREE_STAGE_DIALOGUES[wt.stage];
    remember(bot, plan.cursor + workMinutes, desc, 9);
    world.log("narration", desc, bot.name);
    if (yelinDialogue) world.log("narration", yelinDialogue, "叶琳");
    world.pushEvent({ type: "world_tree_nurtured", category: "milestone", baseScore: 42, bot: bot.name, text: desc });
    plan.push({ type: "landmark", minutes: workMinutes, target: "world_tree", args: { action: "nurture", stage: wt.stage }, desc });
    return ok(ctx, {
      在: "森林世界树",
      培育至: `第 ${wt.stage} 阶（${cost.title}）`,
      花费: infinite ? `${cost.gold} G + 树养分价值 ${cost.nutrientValue} G（本次抵扣 ${creditUsed} G）` : `${cost.gold} G + ${formatCostMaterials(cost.materials)}`,
      ...(infinite && "suppliedValue" in pay ? { 养分: `提交价值 ${pay.suppliedValue} G，剩余树养分抵扣余额 ${wt.nutrientCredit ?? 0} G` } : {}),
      ...(yelinDialogue ? { 剧情: yelinDialogue } : {}),
      下一局: wt.stage >= 4 ? "树内与云冠" : wt.stage >= 2 ? "树内" : "二阶开放树内",
      战斗常驻加成: (() => { const b = worldTreeCombatBonuses(wt.stage); return `攻 +${b.atk} / 防 +${b.def} / 敏 +${b.agi} / 抗 +${b.res}${b.temporaryHp ? ` / 梦境临时生命 +${b.temporaryHp}` : ""}`; })(),
      解锁技能: worldTreeSkillsForStage(wt.stage),
    });
  }

  return fail(ctx, "世界树没有固定楼层。用 browse 查看路线，再用 gather 的 text 提交当前选项 key。");
}

function visitWorkshopSilo(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const state = ensureAutomation(world);
  if (!state.siloBuilt) {
    return fail(ctx, "农场尚未建造「工坊料仓」", "工程科达 1 阶后可在瓦特工坊安装工坊料仓");
  }
  const cap = siloCapacity(state,world);
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "browse" || action === "read" ? 5 : 4;
  const walk = prepareWalk(bot.position, { map: "farm", ...FARM_HOUSE_DOOR });
  if (!walk) return fail(ctx, "走不到工坊料仓");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去工坊料仓要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "workshop_silo", "走到工坊料仓");

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "shop", minutes: workMinutes, target: "workshop_silo", args: { action: "browse" }, desc: "查看工坊料仓存取情况" });
    return ok(ctx, {
      在: "工坊料仓",
      等级: `${state.siloTier}/${SILO_MAX_TIER} 级（容量各 ${cap} 格）`,
      原料仓: state.inputBin.map((i) => `${i.name}${i.quality ? `（${i.quality}星）` : ""}×${i.count}`),
      成品仓: state.outputBin.map((i) => `${i.name}${i.quality ? `（${i.quality}星）` : ""}×${i.count}`),
      ...(state.lastReport ? { 最近运转报告: state.lastReport } : {}),
    });
  }

  if (action === "contribute" || action === "store" || action === "load") {
    const itemName = String(args.item ?? "").trim();
    if (!itemName) return fail(ctx, "请指定要存入原料仓的物品", "例如 item='草莓' 或 item='铜矿石'");
    const stacks = bagStacks(bot, itemName);
    if (!stacks[0]) return fail(ctx, `背包里没有「${itemName}」`);
    if (stacks[0].kind === "tool" || stacks[0].kind === "equipment") {
      return fail(ctx, "工具和装备不能放进工坊原料仓");
    }
    const sample = stacks[0];
    const want = args.count === undefined ? sample.count : Math.floor(Number(args.count));
    if (!Number.isSafeInteger(want) || want < 1 || want > sample.count) {
      return fail(ctx, `数量无效（背包当前这格有 ${sample.count} 个）`);
    }
    const incoming: Item = { ...sample, count: want };
    if (!canAddItemStack(state.inputBin, incoming, cap)) {
      return fail(ctx, `工坊原料仓已满（${state.inputBin.length}/${cap}）`, "先去瓦特工坊扩容料仓或清理成品");
    }
    arrive();
    removeFromBag(bot, [sample], want);
    addItemStack(state.inputBin, incoming, cap);
    plan.push({ type: "store", minutes: workMinutes, target: "workshop_silo", args: { item: sample.name, count: want }, desc: `往工坊原料仓存入 ${sample.name}×${want}` });
    return ok(ctx, { 在: "工坊料仓", 存入原料仓: `${sample.name}×${want}` });
  }

  if (action === "gather" || action === "take" || action === "collect") {
    const bin = state.outputBin.length > 0 ? state.outputBin : state.inputBin;
    const binLabel = state.outputBin.length > 0 ? "成品仓" : "原料仓";
    if (!bin.length) return fail(ctx, "工坊料仓里目前没有物品可取");
    const itemName = String(args.item ?? "").trim();
    const targetIdx = itemName
      ? bin.findIndex((i) => matchesItemName(i, itemName) || i.id === itemNameKey(itemName))
      : 0;
    if (targetIdx < 0) return fail(ctx, `${binLabel}里没有「${itemName}」`);
    const entry = bin[targetIdx]!;
    const want = args.count === undefined ? entry.count : Math.floor(Number(args.count));
    if (!Number.isSafeInteger(want) || want < 1 || want > entry.count) {
      return fail(ctx, `数量无效（${binLabel}只有 ${entry.count} 个）`);
    }
    const takeItem: Item = { ...entry, count: want };
    if (!canAddToBag(bot, takeItem)) {
      return fail(ctx, "背包满了，装不下取出的物品");
    }
    arrive();
    addToBag(bot, takeItem);
    entry.count -= want;
    if (entry.count <= 0) bin.splice(targetIdx, 1);
    plan.push({ type: "take", minutes: workMinutes, target: "workshop_silo", args: { item: entry.name, count: want }, desc: `从工坊${binLabel}取出 ${entry.name}×${want}` });
    return ok(ctx, { 在: "工坊料仓", 取出: `${entry.name}×${want}`, 来源: binLabel });
  }

  return fail(ctx, "工坊料仓支持 browse 查看、store/contribute 存入原料仓、gather/take 取出物品");
}

function resolveCollectorTarget(world: GameWorld, rawTarget: string, isFeeder = false): { key: string; label: string; isField: boolean } | string {
  const q = rawTarget.trim().toLowerCase();
  if (q === "feeder:coop" || q === "feeder_coop" || (isFeeder && ["coop", "鸡舍"].includes(q))) {
    return hasHousing(world, "coop") ? { key: "feeder:coop", label: "鸡舍自动喂食器", isField: false } : "农场尚未建造鸡舍";
  }
  if (q === "feeder:barn" || q === "feeder_barn" || (isFeeder && ["barn", "牛棚"].includes(q))) {
    return hasHousing(world, "barn") ? { key: "feeder:barn", label: "牛棚自动喂食器", isField: false } : "农场尚未建造牛棚";
  }
  if (isFeeder) {
    return "自动喂食器仅支持安装在鸡舍(coop)或牛棚(barn)";
  }
  if (["coop", "鸡舍"].includes(q)) {
    return hasHousing(world, "coop") ? { key: "coop", label: "鸡舍收集器", isField: false } : "农场尚未建造鸡舍";
  }
  if (["barn", "牛棚"].includes(q)) {
    return hasHousing(world, "barn") ? { key: "barn", label: "牛棚收集器", isField: false } : "农场尚未建造牛棚";
  }
  if (["sea_trap", "海洋鱼笼", "海滩鱼笼"].includes(q)) {
    return ensureTownProjects(world).seaTrapLevel >= 1
      ? { key: "sea_trap", label: "海洋鱼笼收集器", isField: false }
      : "海洋鱼笼尚未解锁（须先完成修缮海湾老灯塔）";
  }
  if (["lake_trap", "淡水鱼笼", "湖区鱼笼"].includes(q)) {
    return ensureTownProjects(world).lakeTrapLevel >= 1
      ? { key: "lake_trap", label: "淡水鱼笼收集器", isField: false }
      : "淡水鱼笼尚未解锁";
  }
  if (["finn_sea_crate", "海滩鱼箱", "海产鱼箱", "芬恩海滩鱼箱"].includes(q)) {
    return ensureAquaculture(world).tier >= 1
      ? { key: "finn_sea_crate", label: "芬恩海滩鱼箱收集器", isField: false }
      : "芬恩水产养殖网箱尚未落成";
  }
  if (["finn_lake_crate", "湖区鱼箱", "淡水鱼箱", "芬恩湖区鱼箱"].includes(q)) {
    return ensureAquaculture(world).tier >= 1
      ? { key: "finn_lake_crate", label: "芬恩湖区鱼箱收集器", isField: false }
      : "芬恩水产养殖网箱尚未落成";
  }
  if (["north_annex", "北方新田", "新田"].includes(q)) {
    return ensureTownProjects(world).farmAnnexLevel >= 1
      ? { key: "field:north_annex", label: "北方新田自动收割机", isField: true }
      : "北方新田尚未解锁";
  }
  if (["farm_greenhouse", "农场温室", "反季温室", "反季农场温室", "温室", "greenhouse"].includes(q)) {
    return ensureFarmGreenhouse(world).tier >= 1
      ? { key: "field:farm_greenhouse", label: "农场温室自动收割机", isField: true }
      : "反季农场温室尚未建造落成";
  }
  const patch = computeFarmPatches(world).find((p) =>
    p.anchorKey.toLowerCase() === q || p.idLabel.toLowerCase() === q || p.displayName.toLowerCase() === q || p.customName?.toLowerCase() === q);
  if (patch) {
    return { key: `field:${patch.anchorKey}`, label: `${patch.displayName}自动收割机`, isField: true };
  }
  return "请指定收集器挂载点：鸡舍(coop)、牛棚(barn)、海洋鱼笼(sea_trap)、淡水鱼笼(lake_trap)、北方新田(north_annex)或已有田块名(如 1号田)";
}

function visitWatermill(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "browse" || action === "read" ? 5 : 20;
  const walk = prepareWalk(bot.position, interiorGuest(INTERIORS.in_watermill));
  if (!walk) return fail(ctx, "走不到瓦特工坊");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去瓦特工坊办事要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "watermill", "走进瓦特工坊");
  const state = ensureTownProjects(world);
  const auto = ensureAutomation(world);
  const engLevel = maxEngineeringLevel(world);

  const wattDiscount = npcFriendshipDiscount(world, bot, ["npc_06"]);
  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "browse" }, desc: "在瓦特工坊查看鱼笼改造与自动化产线" });
    const nextSilo = siloUpgradeCost(auto.siloTier);
    const nextHub = hubUpgradeCost(auto.hubLevel, world);
    return ok(ctx, {
      在: "瓦特工坊",
      好友折扣: wattDiscount.label,
      海洋鱼笼: state.seaTrapLevel >= 1
        ? `当前 ${state.seaTrapLevel} 级（下次预计 ${trapForecast(state,world,'sea').daily} 条），下一级：${trapUpgradeCost(state.seaTrapLevel).gold} G + ${formatCostMaterials(trapUpgradeCost(state.seaTrapLevel).materials)}`
        : "需先完成「修缮海湾老灯塔」",
      淡水鱼笼蓝图研究: state.freshwaterBlueprintDone
        ? "已完成（下一步请前往白石铁艺打造「湖区诱鱼灯柱」）"
        : isProjectCompleted(world, "rebuild_lighthouse")
          ? `可研究：${FRESHWATER_BLUEPRINT_COST.gold} G + ${formatCostMaterials(FRESHWATER_BLUEPRINT_COST.materials)}`
          : "需先完成「修缮海湾老灯塔」后方可研究",
      淡水鱼笼: state.lakeTrapLevel >= 1
        ? `当前 ${state.lakeTrapLevel} 级（下次预计 ${trapForecast(state,world,'lake').daily} 条），下一级：${trapUpgradeCost(state.lakeTrapLevel).gold} G + ${formatCostMaterials(trapUpgradeCost(state.lakeTrapLevel).materials)}`
        : "未安放（需先研究蓝图并打造湖区诱鱼灯柱）",
      自动化系统: {
        当前最高工程科阶数: engLevel,
        工坊料仓: auto.siloBuilt
          ? `${auto.siloTier}/${SILO_MAX_TIER} 级（容量 ${siloCapacity(auto,world)} 格）${nextSilo ? `，下级：${nextSilo.gold} G + ${formatCostMaterials(nextSilo.materials)}` : "（已满级）"}`
          : `未建造（需工程科 1 阶）：${nextSilo!.gold} G + ${formatCostMaterials(nextSilo!.materials)}`,
        自动收集与喂食挂点: `已安装 ${auto.collectors.length} 个（${auto.collectors.join("、") || "无"}）；支持收集器/鸡舍或牛棚自动喂食器（工程 1 阶）及田间收割机（工程 3 阶），下个造价：${describeCollectorCost(auto.collectors.length)}`,
        工坊藏书: "石砖图书馆可读《" + WORKSHOP_BOOK.title + "》，讲接线、停工和经营。",
        产线调度中枢: auto.hubLevel >= 1
          ? `${auto.hubLevel} 级（托管上限 ${hubManagedSlotCap(auto.hubLevel, world)} 槽，当前出货模式 ${auto.outputMode}），下级（${nextHub.nextSlots}槽）：${nextHub.gold} G + ${formatCostMaterials(nextHub.materials)}`
          : `未安装（需工程科 2 阶，1 级即可管 ${hubManagedSlotCap(1, world)} 槽）：${nextHub.gold} G + ${formatCostMaterials(nextHub.materials)}`,
        每日自动维护费: `${computeAutomationUpkeep(auto, world)} G/天`,
      },
    });
  }

  const itemKey = itemNameKey(String(args.item ?? ""));
  const trapKind = matchTrapKind(itemKey);
  if (action === "upgrade" && trapKind) {
    return handleTrapUpgrade(ctx, "瓦特工坊", "watermill", arrive, trapKind);
  }

  // 配置产线输出去向 / 星级直出货 / 暂停恢复
  if (["configure", "set", "complete"].includes(action)) {
    if (auto.hubLevel < 1) {
      return fail(ctx, "尚未安装「产线调度中枢」，无法配置产线规则");
    }
    if (["shipping_bin", "出货箱", "直出"].includes(itemKey)) {
      arrive();
      auto.outputMode = "shipping_bin";
      plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "configure", outputMode: "shipping_bin" }, desc: "设置调度中枢成品直入出货箱" });
      return ok(ctx, { 在: "瓦特工坊", 产线配置: "机器成品将直接送入农场出货箱" });
    }
    if (["output_bin", "成品仓", "料仓"].includes(itemKey)) {
      arrive();
      auto.outputMode = "output_bin";
      plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "configure", outputMode: "output_bin" }, desc: "设置调度中枢成品存入工坊成品仓" });
      return ok(ctx, { 在: "瓦特工坊", 产线配置: "机器成品将存入工坊成品仓" });
    }
    if (["star_route", "星级分流", "分流"].includes(itemKey)) {
      if (engLevel < 3) {
        return fail(ctx, "星级直出货分流规则需要至少 1 名居民工程科达到 3 阶");
      }
      const threshold = args.count === undefined ? 3 : Math.floor(Number(args.count));
      if (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > 5) {
        return fail(ctx, "星级阈值需填 1–5（填 0 取消直出分流）");
      }
      arrive();
      if (threshold === 0) delete auto.minQualityForDirectShip;
      else auto.minQualityForDirectShip = threshold;
      plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "configure", starThreshold: threshold }, desc: `配置星级分流阈值 ${threshold}` });
      return ok(ctx, {
        在: "瓦特工坊",
        星级分流: threshold === 0 ? "已取消高星直出货" : `>= ${threshold} 星原料清晨自动直入出货箱`,
      });
    }
    if (["pause", "暂停"].includes(itemKey) || ["resume", "恢复"].includes(itemKey)) {
      arrive();
      auto.paused = ["pause", "暂停"].includes(itemKey);
      plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "configure", paused: auto.paused }, desc: auto.paused ? "暂停自动化产线" : "恢复自动化产线" });
      return ok(ctx, { 在: "瓦特工坊", 产线状态: auto.paused ? "已暂停（不扣每日维护费）" : "已恢复运转" });
    }
    return fail(ctx, "支持配置：出货箱(shipping_bin)、成品仓(output_bin)、星级分流(star_route, count=1..5)、暂停(pause)/恢复(resume)");
  }

  // 建造/升级工坊料仓（工程 1 阶）
  if (["build", "buy", "upgrade"].includes(action) && ["工坊料仓", "料仓", "silo", "workshop_silo"].includes(itemKey)) {
    if (engLevel < 1) {
      return fail(ctx, "建造「工坊料仓」需要任意居民工程科达到 1 阶（翻新图书馆后制作机器/收集加工品即可升阶）");
    }
    const next = siloUpgradeCost(auto.siloTier);
    if (!next) return fail(ctx, `工坊料仓已升至最高 ${SILO_MAX_TIER} 级`);
    if (bot.wallet < next.gold) return fail(ctx, `升级工坊料仓需要 ${next.gold} G，你只有 ${bot.wallet} G`);
    const matChecks = Object.entries(next.materials).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) return fail(ctx, `建造/升级工坊料仓缺少${missing.join("、")}`);
    arrive();
    bot.wallet -= next.gold;
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    auto.siloBuilt = true;
    auto.siloTier = next.nextTier;
    const costText = `${next.gold} G + ${formatCostMaterials(next.materials)}`;
    const desc = `在瓦特工坊将工坊料仓建至 ${next.nextTier} 级`;
    remember(bot, plan.cursor + workMinutes, desc, 7);
    world.log("narration", desc, bot.name);
    plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "upgrade", item: "silo", tier: next.nextTier }, desc });
    return ok(ctx, { 在: "瓦特工坊", 建成了: `工坊料仓 ${next.nextTier} 级（容量 ${siloCapacity(auto,world)} 格）`, 花了: costText });
  }

  // 安装自动收集器 / 自动喂食器 / 田间自动收割机（等差递增造价）
  const isFeederCmd = ["自动喂食器", "喂食器", "feeder"].some((k) => itemKey.includes(k));
  const isCollectorCmd = isFeederCmd || ["自动收集器", "收集器", "collector", "自动收割机", "收割机", "harvester"].some((k) => itemKey.includes(k));
  if (["build", "buy", "upgrade", "install"].includes(action) && isCollectorCmd) {
    if (!auto.siloBuilt) return fail(ctx, "请先建造「工坊料仓」，收集到的物资与牧草才有存放容器");
    const targetRaw = String(args.notice_id ?? args.text ?? "").trim() ||
      itemKey.replace(/自动收集器|收集器|自动喂食器|喂食器|自动收割机|收割机|collector|feeder|harvester|[:：\s]/gu, "").trim();
    const resolved = resolveCollectorTarget(world, targetRaw, isFeederCmd);
    if (typeof resolved === "string") return fail(ctx, resolved);
    const needEng = resolved.isField ? 3 : 1;
    if (engLevel < needEng) {
      return fail(ctx, `安装「${resolved.label}」需要工程科达到 ${needEng} 阶`);
    }
    if (auto.collectors.includes(resolved.key)) {
      return fail(ctx, `「${resolved.label}」已经安装过了`);
    }
    const cost = collectorInstallCost(auto.collectors.length);
    if (bot.wallet < cost.gold) return fail(ctx, `安装${resolved.label}需要 ${cost.gold} G，你只有 ${bot.wallet} G`);
    const matChecks = Object.entries(cost.materials).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) return fail(ctx, `安装${resolved.label}缺少${missing.join("、")}`);
    arrive();
    bot.wallet -= cost.gold;
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    auto.collectors.push(resolved.key);
    const costText = `${cost.gold} G + ${formatCostMaterials(cost.materials)}`;
    const desc = `在瓦特工坊安装并接入了「${resolved.label}」`;
    remember(bot, plan.cursor + workMinutes, desc, 8);
    world.log("narration", desc, bot.name);
    plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "install", item: resolved.key }, desc });
    return ok(ctx, {
      在: "瓦特工坊",
      建成了: resolved.label,
      花了: costText,
      已装收集器总数: auto.collectors.length,
      每日维护费: `${computeAutomationUpkeep(auto, world)} G/天`,
    });
  }

  // 建造/升级产线调度中枢（工程 2 阶）
  if (["build", "buy", "upgrade"].includes(action) && ["产线调度中枢", "调度中枢", "调度中心", "中枢", "hub"].includes(itemKey)) {
    if (engLevel < 2) {
      return fail(ctx, "建造「产线调度中枢」需要任意居民工程科达到 2 阶");
    }
    if (!auto.siloBuilt) {
      return fail(ctx, "请先建造「工坊料仓」，调度中枢才能从中取料并存放成品");
    }
    const cost = hubUpgradeCost(auto.hubLevel, world);
    if (bot.wallet < cost.gold) return fail(ctx, `升级产线调度中枢到 ${cost.nextLevel} 级需要 ${cost.gold} G，你只有 ${bot.wallet} G`);
    const matChecks = Object.entries(cost.materials).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) return fail(ctx, `建造/升级产线调度中枢缺少${missing.join("、")}`);
    arrive();
    bot.wallet -= cost.gold;
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    auto.hubLevel = cost.nextLevel;
    if (cost.nextLevel === 1) enqueueMail(world, {
      day: world.day + 1, fromId: "npc_06", fromName: "瓦特",
      subject: "接第一条线，先想想最后一站",
      body: "中枢装好了！你猜我头一回做焗菜，奶酪都跑哪儿去了？成品仓。锅空着，架子倒摆满了。\n\n先想好成菜送去哪儿，再让奶酪机把货交给那口锅。我把接线图和那笔算错的账都留在石砖图书馆了，找《" + WORKSHOP_BOOK.title + "》。书角那圈咖啡印是我的。\n\n瓦特",
    });
    const costText = `${cost.gold} G + ${formatCostMaterials(cost.materials)}`;
    const desc = `在瓦特工坊将产线调度中枢升至 ${cost.nextLevel} 级（托管上限 ${cost.nextSlots} 槽）`;
    remember(bot, plan.cursor + workMinutes, desc, 8);
    world.log("narration", desc, bot.name);
    plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "upgrade", item: "hub", level: cost.nextLevel }, desc });
    return ok(ctx, {
      在: "瓦特工坊",
      升级了: `产线调度中枢 ${cost.nextLevel} 级`,
      托管槽位上限: cost.nextSlots,
      花了: costText,
      每日维护费: `${computeAutomationUpkeep(auto, world)} G/天`,
    });
  }

  if (["contribute", "buy", "build", "craft", "upgrade"].includes(action) &&
      ["淡水鱼笼蓝图", "淡水鱼笼", "蓝图", "freshwater_blueprint", "freshwaterblueprint", "lake_blueprint", ""].includes(itemKey) &&
      !trapKind) {
    if (!isProjectCompleted(world, "rebuild_lighthouse")) {
      return fail(ctx, "尚未修缮海湾老灯塔，瓦特还拿不到海洋鱼笼原版图纸", "先完成三大工程中的「修缮海湾老灯塔」");
    }
    if (state.freshwaterBlueprintDone) {
      return fail(ctx, "淡水鱼笼蓝图已经研究完毕", state.lakeBeaconDone ? "淡水鱼笼已启用" : "下一步请去白石铁艺打造「湖区诱鱼灯柱」");
    }
    if (bot.wallet < FRESHWATER_BLUEPRINT_COST.gold) {
      return fail(ctx, `研究淡水鱼笼蓝图需要 ${FRESHWATER_BLUEPRINT_COST.gold} G，你只有 ${bot.wallet} G`);
    }
    const matChecks = Object.entries(FRESHWATER_BLUEPRINT_COST.materials).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) {
      return fail(ctx, `研究淡水鱼笼蓝图缺少${missing.join("、")}`);
    }
    arrive();
    bot.wallet -= FRESHWATER_BLUEPRINT_COST.gold;
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    state.freshwaterBlueprintDone = true;
    if (state.lakeBeaconDone && state.lakeTrapLevel < 1) state.lakeTrapLevel = 1;
    const costText = `${FRESHWATER_BLUEPRINT_COST.gold} G + ${formatCostMaterials(FRESHWATER_BLUEPRINT_COST.materials)}`;
    const desc = "在瓦特工坊完成了淡水鱼笼蓝图研究";
    remember(bot, plan.cursor + workMinutes, desc, 7);
    world.log("narration", desc, bot.name);
    plan.push({ type: "shop", minutes: workMinutes, target: "watermill", args: { action: "contribute", item: "淡水鱼笼蓝图" }, desc });
    return ok(ctx, {
      在: "瓦特工坊",
      完成了: "淡水鱼笼蓝图研究",
      花了: costText,
      下一步: state.lakeBeaconDone ? "淡水鱼笼已在湖区启用" : "去白石铁艺打造「湖区诱鱼灯柱」即可启用湖区淡水鱼笼",
    });
  }

  return fail(ctx, "瓦特工坊支持 browse、contribute(item='淡水鱼笼蓝图') 或 upgrade(item='海洋鱼笼'|'淡水鱼笼')");
}

function visitTownHall(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? "browse").toLowerCase();
  const workMinutes = action === "buy" ? 20 : 5;
  const walk = prepareWalk(bot.position, interiorGuest(INTERIORS.in_town_hall));
  if (!walk) return fail(ctx, "走不到钟楼市政厅");
  const total = walk.minutes + workMinutes;
  if (!plan.hasBudget(total)) return fail(ctx, `去钟楼市政厅办事要 ${total} 分钟，${budgetLeftText(plan, total)}`, "下一轮再来");
  if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
  const arrive = () => commitWalk(ctx, walk, "town_hall", "走进钟楼市政厅");
  const state = ensureTownProjects(world);
  const allDone = allFourProjectsCompleted(world);
  const nextDeed = annexDeedForLevel(state.farmAnnexLevel + 1);

  if (action === "browse" || action === "read") {
    arrive();
    plan.push({ type: "shop", minutes: workMinutes, target: "town_hall", args: { action: "browse" }, desc: "在钟楼市政厅查阅扩建地契与镇建档案" });
    return ok(ctx, {
      在: "钟楼市政厅",
      四大工程全部完工: allDone,
      北方新田已解锁期数: `第 ${state.farmAnnexLevel} 期（共 ${state.farmAnnexLevel * 80} 格，可线性无限扩期）`,
      可认购地契: {
        名称: nextDeed.name,
        价格: `${nextDeed.price} G`,
        状态: allDone ? "可购买（用 action='buy'）" : "需先完成四大重建工程",
      },
    });
  }
  if (action !== "buy") {
    return fail(ctx, "钟楼市政厅支持 browse 查看地契，或 action='buy' 购买「北方新田地契」");
  }
  const itemQuery = String(args.item ?? "").trim().toLowerCase();
  if (itemQuery && !["北方新田地契", "地契", "北方新田", "annex", "annex_deed", "north_annex"].some((k) => itemQuery.includes(k))) {
    return fail(ctx, `钟楼市政厅目前仅办理「北方新田地契」认购`, "留空 item 或填「北方新田地契」即可购买下一期");
  }
  if (!allDone) {
    return fail(ctx, "四大重建工程尚未全部完工，市政厅暂未批准北方新田地契", "请先合力完成老灯塔、旧码头、钟楼广场与图书馆四项重建工程");
  }
  if (bot.wallet < nextDeed.price) {
    return fail(ctx, `钱不够：${nextDeed.name}需要 ${nextDeed.price} G，你只有 ${bot.wallet} G`);
  }

  arrive();
  bot.wallet -= nextDeed.price;
  state.farmAnnexLevel = nextDeed.level;
  world.farm.plots.push(...buildAnnexPlotsForTier(nextDeed));
  const desc = `在钟楼市政厅购得「${nextDeed.name}」（${nextDeed.price} G），北方新田已扩至 ${state.farmAnnexLevel * 80} 格`;
  remember(bot, plan.cursor + workMinutes, desc, 9);
  world.log("narration", desc, bot.name);
  world.pushEvent({ type: "annex_deed_bought", category: "milestone", baseScore: 45, bot: bot.name, text: desc });
  plan.push({ type: "shop", minutes: workMinutes, target: "town_hall", args: { action: "buy", item: nextDeed.name, price: nextDeed.price }, desc });
  return ok(ctx, {
    在: "钟楼市政厅",
    买了: nextDeed.name,
    花了: `${nextDeed.price} G`,
    北方新田期数: `第 ${state.farmAnnexLevel} 期`,
    北方新田总格数: state.farmAnnexLevel * 80,
  });
}

// ============================================================
// store / take / ship —— 农舍储物箱与出货箱
// ============================================================

function parseTransferCount(rawCount: unknown, max: number, fallback: number): number | string {
  if (rawCount === undefined) return Math.min(max, fallback);
  if (typeof rawCount !== "number" || !Number.isSafeInteger(rawCount) || rawCount < 1) {
    return "数量必须是大于 0 的整数";
  }
  if (rawCount > max) return `数量不够，只有 ${max} 个`;
  return rawCount;
}

function approachFacility(
  ctx: ToolCtx,
  pos: Position,
  workMinutes: number,
  placeName: string,
): Walk | ToolFailure {
  const walk = prepareWalk(ctx.bot.position, pos);
  if (!walk) return fail(ctx, `走不到${placeName}`);
  const total = walk.minutes + workMinutes;
  const warning = agendaWarning(ctx, total, walk.path.at(-1) ?? ctx.bot.position);
  if (warning) return warning;
  if (!ctx.plan.hasBudget(total)) {
    return fail(ctx, `走到${placeName}再操作要 ${total} 分钟，${budgetLeftText(ctx.plan, total)}`, "下一轮再来");
  }
  if (ctx.bot.energy < walk.energy) {
    return fail(ctx, `体力不够走到${placeName}`, "先吃点东西或休息");
  }
  return walk;
}

export function toolStore(ctx: ToolCtx, args: { item?: string; count?: number }): ToolResult {
  const { bot, world, plan } = ctx;
  const itemName = String(args.item ?? "").trim();
  if (!itemName) return fail(ctx, "没说要存什么物品", "填写背包里的物品名");
  const stacks = bagStacks(bot, itemName);
  if (!stacks[0]) return fail(ctx, `背包里没有「${itemName}」`, "用 look 查看背包");
  if (stacks[0].kind === "tool" || stacks[0].kind === "equipment") {
    return fail(ctx, "工具和装备随身带着就好，不用存进储物箱");
  }
  const totalHave = stackCount(stacks);
  const count = parseTransferCount(args.count, totalHave, totalHave);
  if (typeof count === "string") return fail(ctx, count, "看看背包里的数量");

  const chest = (world.farm.chest ??= []);
  const cap = chestCapacity(world);
  const name = itemDisplayName(stacks[0]);
  const nextChest = prepareItemTransfer(stacks, count, chest, cap);
  if (!nextChest) {
    return fail(ctx, `农舍储物箱满了（${chest.length}/${cap}）`, "先取出、通过出货箱卖出，或去木木木匠铺扩容储物箱");
  }

  const walk = approachFacility(ctx, HOUSE_CHEST_POS, TIME_COST.storage, "农舍储物箱");
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, "house_chest", "走到农舍储物箱");
  removeFromBag(bot, stacks, count);
  world.farm.chest = nextChest;
  plan.push({
    type: "store",
    minutes: TIME_COST.storage,
    target: "house_chest",
    args: { item: name, count },
    desc: `把 ${name}×${count} 存进农舍储物箱`,
  });
  return ok(ctx, {
    存入: `${name}×${count}`,
    储物箱已用: `${nextChest.length}/${cap}`,
    背包: `${bagUsage(bot.bag,bot.materialPouch).slots}/${bagCapacity(bot)}`,
  });
}

export function toolTake(ctx: ToolCtx, args: { item?: string; count?: number }): ToolResult {
  const { bot, world, plan } = ctx;
  const chest = (world.farm.chest ??= []);
  const cap = chestCapacity(world);
  const itemName = String(args.item ?? "").trim();
  const chestHint = chest.length
    ? `箱里有：${chest.map((i) => `${itemDisplayName(i)}×${i.count}`).join("、")}`
    : "储物箱现在是空的";
  if (!itemName) return fail(ctx, "没说要取什么物品", chestHint);
  const stacks = stacksIn(chest, itemName);
  if (!stacks[0]) {
    const visibleAtNow = projectResources(world, world.time, plan).chest;
    if (stacksIn(visibleAtNow, itemName).length > 0) {
      return fail(ctx, `储物箱里当前虽有「${itemName}」，但已被队友提前安排取走`, "可先和队友沟通，或等对方行程有变后再查看");
    }
    return fail(ctx, `储物箱里没有「${itemName}」`, chestHint);
  }
  const totalHave = stackCount(stacks);
  const count = parseTransferCount(args.count, totalHave, 1);
  if (typeof count === "string") return fail(ctx, count, chestHint);

  const name = itemDisplayName(stacks[0]);
  const nextBag = prepareItemTransfer(stacks, count, bot.bag, bagCapacity(bot),bot.materialPouch);
  if (!nextBag) {
    return fail(ctx, `背包满了（${bagUsage(bot.bag,bot.materialPouch).slots}/${bagCapacity(bot)}）`, "先存点东西或去麦金百货扩容 28 格或 40 格背包");
  }

  const walk = approachFacility(ctx, HOUSE_CHEST_POS, TIME_COST.storage, "农舍储物箱");
  if (!("path" in walk)) return walk;
  const available = new Map<string, number>();
  for (const item of projectResources(world, plan.cursor + walk.minutes + TIME_COST.storage, plan).chest) {
    const key = resourceItemKey(item);
    available.set(key, (available.get(key) ?? 0) + item.count);
  }
  for (const item of prepareItemTransfer(stacks, count, [], Infinity)!) {
    const key = resourceItemKey(item);
    const left = (available.get(key) ?? 0) - item.count;
    if (left < 0) return fail(ctx, "取物时这些物品尚未实际存入储物箱", "等存入动作完成后再取，或先安排等待");
    available.set(key, left);
  }
  commitWalk(ctx, walk, "house_chest", "走到农舍储物箱");
  world.farm.chest = removeStacks(chest, stacks, count);
  bot.bag = nextBag;
  plan.push({
    type: "take",
    minutes: TIME_COST.storage,
    target: "house_chest",
    args: { item: name, count },
    desc: `从农舍储物箱取出 ${name}×${count}`,
  });
  return ok(ctx, {
    取出: `${name}×${count}`,
    背包: `${bagUsage(bot.bag,bot.materialPouch).slots}/${bagCapacity(bot)}`,
    储物箱已用: `${world.farm.chest.length}/${cap}`,
  });
}

export function toolShip(ctx: ToolCtx, args: { item?: string; count?: number; account?: string }): ToolResult {
  const { bot, world, plan } = ctx;
  const account = args.account ?? "personal";
  if (account !== "personal" && account !== "public") return fail(ctx, "出货账户应为 personal 或 public");
  if (account === "public" && !isMultiResidentWorld(world)) return fail(ctx, "单人农场仅支持个人出货");
  const ownerId = account === "public" ? PUBLIC_TREASURY_OWNER : bot.id;
  const destination = account === "public" ? "农场公共账户" : bot.name + "的个人钱包";
  const itemName = String(args.item ?? "").trim();
  if (!itemName) return fail(ctx, "没说要投递什么物品", "填写背包里的作物、鱼、矿石等物品名");
  const allStacks = bagStacks(bot, itemName);
  const stacks = allStacks.filter((it) => !it.nonSellable);
  if (!stacks[0] && allStacks[0]?.nonSellable) {
    if (allStacks[0].id.startsWith("keepsake_")) return fail(ctx, "这是朋友送的纪念品，不能出货", "可以放进农舍储物箱收藏");
    return fail(ctx, `「${itemDisplayName(allStacks[0])}」带有玛茜特价自用标记，不可放进出货箱`, "可用于食用、送礼或农舍烹饪");
  }
  if (!stacks[0]) return fail(ctx, `背包里没有「${itemName}」`, "用 look 查看背包");
  if (stacks[0].kind === "tool" || stacks[0].kind === "equipment") {
    return fail(ctx, "工具和装备不能放进出货箱");
  }
  const totalHave = stackCount(stacks);
  const count = parseTransferCount(args.count, totalHave, totalHave);
  if (typeof count === "string") return fail(ctx, count, "看看背包里的数量");

  const walk = approachFacility(ctx, SHIPPING_BIN_POS, TIME_COST.ship, "农场出货箱");
  if (!("path" in walk)) return walk;

  const name = itemDisplayName(stacks[0]);
  const shipped = prepareItemTransfer(stacks, count, [], Infinity)!;
  const est = shipped.reduce((sum, item) => sum + itemSellPrice(item) * item.count, 0);
  commitWalk(ctx, walk, "shipping_bin", "走到农场出货箱");
  removeFromBag(bot, stacks, count);
  for (const item of shipped) addItemStack(world.farm.storage, { ...item, ownerId }, Number.MAX_SAFE_INTEGER);
  plan.push({
    type: "ship",
    minutes: TIME_COST.ship,
    target: "shipping_bin",
    args: { item: name, count, est, account },
    desc: `把 ${name}×${count} 放进出货箱（估 ${est}G，待结算至${destination}）`,
  });
  return ok(ctx, {
    投递: `${name}×${count}`,
    待结算至: destination,
    预估收入: `${est} G`,
    说明: "将于明早 06:00 统一结算到账",
  });
}

function visitPublicTreasury(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const action = String(args.action ?? (args.gold !== undefined || args.count !== undefined ? "donate" : "browse")).toLowerCase();
  const walk = approachFacility(ctx, SHIPPING_BIN_POS, TIME_COST.ship, "农场公共账户");
  if (!("path" in walk)) return walk;
  const bal = publicTreasuryBalance(world);
  const autoUpkeep = computeAutomationUpkeep(ensureAutomation(world), world);
  const multiResident = isMultiResidentWorld(world);
  const shortfall = multiResident && autoUpkeep > 0 ? Math.max(0, autoUpkeep - bal) : 0;

  if (action === "browse" || action === "read") {
    commitWalk(ctx, walk, "public_treasury", "走到农场公共账户");
    plan.push({ type: "landmark", minutes: TIME_COST.ship, target: "public_treasury", desc: "查看了农场公共账户" });
    return ok(ctx, {
      在: "农场公共账户",
      余额: `${bal} G`,
      多居民公账启用: multiResident,
      今日自动化维护费: `${autoUpkeep} G`,
      维护缺口: `${shortfall} G`,
      最近流水: (world.farm.publicLedger ?? []).slice(-10),
      提示: "可用 action='donate', count=金额 自愿向农场公共账户捐款，用于支付自动化产线每日维护费",
    });
  }

  if (action === "donate" || action === "contribute") {
    const rawAmount = args.gold !== undefined ? args.gold : args.count;
    if (typeof rawAmount !== "number" || !Number.isSafeInteger(rawAmount) || rawAmount < 1) {
      return fail(ctx, "捐款金额必须是大于 0 的整数");
    }
    if (bot.wallet < rawAmount) {
      return fail(ctx, `金币不足：要捐入 ${rawAmount} G，你只有 ${bot.wallet} G`);
    }
    commitWalk(ctx, walk, "public_treasury", "走到农场公共账户");
    bot.wallet -= rawAmount;
    const deferCommit = world.isPlanActive(plan);
    const finishTime = plan.cursor + TIME_COST.ship;
    const actionObj = plan.push({
      type: "landmark",
      minutes: TIME_COST.ship,
      target: "public_treasury",
      args: { action: "donate", amount: rawAmount },
      desc: `向农场公共账户捐入 ${rawAmount} G`,
      interaction: {
        kind: "farm-treasury-donate",
        id: randomUUID(),
        amount: rawAmount,
      },
    });
    if (!deferCommit) {
      finishFarmTreasuryDonate(world, bot, actionObj, finishTime);
    }
    return ok(ctx, {
      在: "农场公共账户",
      捐入: `${rawAmount} G`,
      ...(deferCommit
        ? { 已排期入账: true, 预计公账余额: `${bal + rawAmount} G`, 预计入账时刻: finishTime }
        : { 当前公账余额: `${publicTreasuryBalance(world)} G` }),
    });
  }

  return fail(ctx, "农场公共账户支持 browse 查看余额流水，或 action='donate' 自愿捐入金币");
}

function visitShippingBin(ctx: ToolCtx, args: VisitArgs): ToolResult {
  const { world, plan } = ctx;
  const action = String(args.action ?? (args.item !== undefined ? "ship" : "browse")).toLowerCase();
  if (action === "donate") {
    return visitPublicTreasury(ctx, args);
  }
  if (action === "ship" || action === "sell") {
    return toolShip(ctx, { item: args.item, count: args.count });
  }
  if (action === "browse" || action === "read") {
    const walk = approachFacility(ctx, SHIPPING_BIN_POS, TIME_COST.ship, "农场出货箱");
    if (!("path" in walk)) return walk;
    commitWalk(ctx, walk, "shipping_bin", "走到农场出货箱");
    plan.push({ type: "landmark", minutes: TIME_COST.ship, target: "shipping_bin", desc: "查看了农场出货箱" });
    const estTotal = world.farm.storage.reduce((sum, entry) => sum + itemSellPrice(entry) * entry.count, 0);
    const bal = publicTreasuryBalance(world);
    return ok(ctx, {
      在: "出货箱",
      待结算: world.farm.storage.map((entry) => ({
        名称: itemDisplayName(entry),
        数量: entry.count,
        预估小计: `${itemSellPrice(entry) * entry.count} G`,
        ...(entry.ownerId === PUBLIC_TREASURY_OWNER ? { 归属: "农场公共账户" } : {}),
      })),
      预估总额: `${estTotal} G`,
      ...(isMultiResidentWorld(world) || bal > 0 ? { 农场公共账户余额: `${bal} G` } : {}),
      ...(world.farm.lastShippingReport ? { 上次账单: world.farm.lastShippingReport } : {}),
    });
  }
  return fail(ctx, "出货箱支持 browse 查看、ship 投递物品或 donate 向农场公共账户捐款");
}

// ============================================================
// craft —— 制作机器、灶台烹饪、机器加工与田块洒水器
// ============================================================

type CraftArgs = {
  to?: string;
  action?: string;
  item?: string;
  fish?: string;
  target?: string;
  location?: string;
  zone?: string;
  area?: string;
  count?: number;
};

function parseMachineLocation(raw?: string): MachineLocation | null {
  const key = String(raw ?? "").trim().toLowerCase();
  if (!key) return null;
  if (key === "house" || key === "农舍" || key === "屋内") return "house";
  if (key === "workshop" || key === "工坊" || key === "独立工坊") return "workshop";
  return null;
}

/** 与前端 farm-facilities.ts 对齐：农舍侧院台架（x≈31.7–34, z≈5.3–6.3）与独立工坊台架（x≈21.3–24.7, z≈8.2–8.7）前的交互点 */
const HOUSE_MACHINE_PATIO_POS: Position = { map: "farm", x: 31, y: 7 };
const WORKSHOP_MACHINE_PATIO_POS: Position = { map: "farm", x: 23, y: 9 };

function machinePos(world: GameWorld, location: MachineLocation, shedId?: string): Position {
  if (location === "house") return HOUSE_MACHINE_PATIO_POS;
  const sheds = world.farm.workshopSheds ?? [];
  const shed = (shedId ? sheds.find((s) => s.id === shedId) : undefined) ?? sheds[0];
  if (shed) {
    return { map: shed.map??"farm", x: Math.round(shed.x + shed.w / 2), y: Math.min(FARM_H - 3, shed.y + shed.h) };
  }
  return WORKSHOP_MACHINE_PATIO_POS;
}

function machineStatusText(world: GameWorld, m: FarmMachine): string {
  if (m.line) return m.line.wait ?? (m.job ? "自动交接：" + m.job.output.name + "，第" + m.job.readyDay + "天完成" : "待调度");
  if (!m.job) return "空闲";
  if (m.job.readyDay <= world.day) return `可收取 ${m.job.output.name}×${m.job.output.count}`;
  return `加工中（投入 ${m.job.inputName}，第 ${m.job.readyDay} 天可收）`;
}

function finishArtisanQuality(world: GameWorld, output: Item, baseStar: number) {
  if (!isArtisanOutputId(output.id)) return output;
  const quality = Math.min(5, baseStar + artisanStarBonus(world, output.id));
  return quality > 0 ? { ...output, quality } : output;
}

function kitchenStock(recipe: (typeof CULINARY_RECIPES)[number], bag: Item[], chest: Item[]) {
  const needs = [...recipe.ingredients,...(recipe.variants ?? []).flatMap(v=>v.ingredients)];
  const list = (items: Item[]) => items.filter(i=>needs.some(n=>n.kind==="item" ? n.id===i.id :
    n.kind==="anyOf" ? n.ids.includes(i.id) : n.itemKind===i.kind)).map(i=>i.name+"×"+i.count).join("、") || "无";
  return "相关食材：背包 "+list(bag)+"；储物箱（需先取） "+list(chest);
}

function craftList(ctx: ToolCtx, query?: string): ToolResult {
  const { world } = ctx;
  const machines = world.farm.machines ?? [];
  const input = query && bagStacks(ctx.bot, query)[0];
  const quote = input && input.kind === "crop" ? {
    原料: itemDisplayName(input), 单件直售G: itemSellPrice(input),
    方案: (["drying_rack","preserves_jar","simmering_kettle"] as const).map(kind => {
      const res = resolveMachineJob(kind,input,world.day);
      const 机器 = machineLabel(kind);
      if (!res.ok) return {机器, 限制:res.error};
      const output = finishArtisanQuality(world,res.job.output,input.quality ?? 0);
      const sale = itemSellPrice(output)*output.count;
      return {机器, 空闲台数:machines.filter(m=>m.kind===kind&&!m.job&&!m.line).length,
        成品:itemDisplayName(output), 占机天数:res.job.readyDay-world.day, 普通售价G:sale,
        比直售多G:sale-itemSellPrice(input)*res.consume};
    }),
  } : undefined;
  return ok(ctx, {
    ...(quote && {作物试算:quote}),
    机器配方: MACHINE_RECIPES.map((r) => ({
      id: r.kind,
      名称: r.name,
      消耗: formatIngredients(r.ingredients),
      基础占槽: r.baseSlots,
      农舍实际占槽: r.kind === "auto_cooker" ? "仅工坊" : r.baseSlots * 2,
      说明: r.desc,
    })),
    洒水器配方: SPRINKLER_RECIPES.map((r) => ({
      id: r.id,
      名称: r.name,
      消耗: formatIngredients(r.ingredients),
      覆盖格数: r.coverage,
      说明: r.desc,
    })),
    灶台调料槽: formatPantrySummary(world.farm.pantry),
    农舍烹饪等级: world.farmUpgrades?.includes("house_upgrade") ? "已升级（可做全部含高级配方）" : "初级农舍（可做默认/普通/中级配方，升级农舍后开放高级）",
    灶台烹饪: CULINARY_RECIPES.filter((r) => isRecipeUnlocked(ctx.bot, r)).map((r) => {
      const available = canCookAtFarmhouse(world, r);
      const batch = available && prepareCookingBatch(r, ctx.bot.bag, world.farm.pantry);
      return {
        id: r.id,
        名称: r.name,
        分类: r.slot === "drink" ? "饮品" : "食物",
        档位: r.tier,
        每份分钟: handCookingMinutes(r),
        可制作: !!batch && batch.ok,
        ...(!batch ? {限制:"需升级农舍灶台"} : !batch.ok ? {缺少:batch.missing,库存:kitchenStock(r,ctx.bot.bag,world.farm.chest ?? [])} : {}),
        ...(batch && batch.ok ? { 本批估价: `投入约${batch.inputValue}G，成品${itemSellPrice(batch.dish)}G` } : {}),
        消耗: formatCulinaryIngredients(r),
        增益: r.buff ? formatBuffLabel(r.buff) : "基础回复",
        说明: r.desc,
      };
    }).sort((a,b)=>Number(b.可制作)-Number(a.可制作)),
    待学配方提示: "可去红砖酒馆找巴克（正餐）、菲娅（饮品/四季限定）或去麦金百货找麦琪（烘焙甜品）请教新配方",
    ...(world.townLife.shallow?{矿区配方:mineBench.map(r=>({名称:r.name,消耗:formatCostMaterials(r.ingredients),效果:r.desc}))}:{}),
    高级肥料配方: FERTILIZER_DEFS.filter((f) => f.craftMaterials).map((f) => ({
      id: f.id,
      名称: f.name,
      产出: `${f.name}×${f.craftYield ?? 1}`,
      消耗: formatCostMaterials(f.craftMaterials!),
      说明: f.desc,
    })),
    商店分流指引: "工具升级去白石铁艺；房屋扩建/独立工坊/储物箱扩容去木木木匠铺；28/40 格背包扩容去麦金百货",
    当前槽位: {
      农舍: facilitySlots(world, "house"),
      工坊: facilitySlots(world, "workshop"),
    },
    ...(world.farm.workshopSheds?.length
      ? {
          工坊棚列表: world.farm.workshopSheds.map((s) => ({
            id: s.id,
            名称: s.name,
            位置: `${s.map==="north_annex"?"北方新田":describeFarmSite(s.x, s.y)} (${s.x},${s.y})`,
            已用槽位: `${workshopShedUsedSlots(machines, s.id)}/${WORKSHOP_SHED_SLOTS}`,
          })),
        }
      : {}),
    产线指引: "机器只从原料仓取料，普通托管的成品不会回流。需要自产中间品时，可同一轮按顺序调用多次 craft：先 line 配终点（target=机器ID，item=食谱，to=output_bin或shipping_bin），再为每台供料机调用 line（target=上游ID，item=加工前的原料，to=下游ID）。清晨调度，共用灶台调料。unline 从上游开始解除。",
    现有机器: machines.map((m) => ({
      id: m.id,
      名称: machineLabel(m.kind),
      位置: m.location === "house" ? "农舍" : (world.farm.workshopSheds?.find((s) => s.id === m.shedId)?.name ?? "工坊棚"),
      ...(m.zone ? { 分区: m.zone } : {}),
      状态: machineStatusText(world, m),
      ...(m.line ? { 产线: m.line } : {}),
    })),
  });
}

function materialHint({world,bot}:ToolCtx, missing:string[]) {
  const needs=missing.map(m=>m.split("×")[0]!);
  const chest=world.farm.chest?.filter(i=>needs.includes(i.name)).map(i=>i.name+"×"+i.count);
  const zone=world.townLife.shallow;
  const sources=zone ? mineNotebook(zone,bot).filter(line=>needs.some(name=>
    /^(铜|铁|金)(矿石?|锭)$/.test(name) && line.includes(name[0]+"矿余"))) : [];
  return [chest?.length ? "储物箱（需先取）："+chest.join("、") : "",...sources].filter(Boolean).join("；") || undefined;
}

function craftMake(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const itemQuery = String(args.item ?? "").trim();
  if (!itemQuery) return fail(ctx, "没说要制作什么", "用 craft(action=\"list\") 查看机器和洒水器配方");

  const machineRecipe = findMachineRecipe(itemQuery);
  if (machineRecipe) {
    const requestedLoc = args.location !== undefined ? parseMachineLocation(args.location) : null;
    if (args.location !== undefined && !requestedLoc) {
      return fail(ctx, `位置只能填「农舍(house)」或「独立工坊(workshop)」`);
    }
    const workshopSlots = facilitySlots(world, "workshop");
    const houseSlots = facilitySlots(world, "house");
    const loc: MachineLocation = requestedLoc ??
      (workshopSlots.max > 0 && workshopSlots.available >= machineSlotCost(machineRecipe.kind, "workshop")
        ? "workshop"
        : "house");
    if (loc === "workshop" && workshopSlots.max === 0) {
      return fail(ctx, "农场还没有建造独立工坊", "先去木木木匠铺建造独立工坊，或改放进农舍");
    }
    if (machineRecipe.kind === "stone_mill" && maxEngineeringLevel(world) < 1) return fail(ctx, "石磨坊需要工程一阶");
    if (machineRecipe.kind === "auto_cooker") {
      if (maxEngineeringLevel(world) < 2) return fail(ctx, "自动料理机需要工程二阶");
      if (loc !== "workshop") return fail(ctx, "自动料理机需要独立工坊的3个空槽");
    }
    const cost = machineSlotCost(machineRecipe.kind, loc);
    const targetSlots = loc === "house" ? houseSlots : workshopSlots;
    if (targetSlots.available < cost) {
      const hint = loc === "house"
        ? "农舍放机器按 2× 倍率占槽；可去木木木匠铺扩建农舍或建独立工坊（1× 占槽），再用 craft(action=\"move\") 搬出机器"
        : "独立工坊槽位已满";
      return fail(ctx, `${loc === "house" ? "农舍" : "独立工坊"}槽位不够：需要 ${cost} 槽，剩余 ${targetSlots.available}/${targetSlots.max}`, hint);
    }

    let targetShed: WorkshopShed | undefined;
    if (loc === "workshop" && (world.farm.workshopSheds?.length ?? 0) > 0) {
      targetShed = pickWorkshopShedForMachine(world, cost, typeof args.zone === "string" ? args.zone.trim() : undefined);
      if (!targetShed) {
        return fail(
          ctx,
          `请检查工坊棚编号与空槽，当前选址无法放下 ${machineRecipe.name}（需要 ${cost} 槽）`,
          "可先用 craft(action='move') 把 1 槽小机器腾挪到另一座工坊棚，或在木木木匠铺再建一座 6×4 工坊棚",
        );
      }
    }

    const taken = takeRecipeIngredients(bot.bag, machineRecipe.ingredients);
    if (!taken.ok) {
      return fail(ctx, `制作${machineRecipe.name}材料不足，还缺：${taken.missing.join("、")}`,materialHint(ctx,taken.missing));
    }
    const walk = approachFacility(ctx, machinePos(world, loc, targetShed?.id), TIME_COST.craft, loc === "house" ? "农舍" : (targetShed?.name ?? "工坊棚"));
    if (!("path" in walk)) return walk;

    commitWalk(ctx, walk, `make_${machineRecipe.kind}`, `走到${loc === "house" ? "农舍" : (targetShed?.name ?? "工坊棚")}放置${machineRecipe.name}`);
    bot.bag = taken.nextBag;
    const zone = typeof args.zone === "string" && args.zone.trim() ? args.zone.trim().slice(0, 24) : undefined;
    const machine: FarmMachine = {
      id: `machine_${randomUUID().slice(0, 6)}`,
      kind: machineRecipe.kind,
      location: loc,
      ...(targetShed ? { shedId: targetShed.id } : {}),
      ...(zone ? { zone } : {}),
    };
    (world.farm.machines ??= []).push(machine);
    if (loc === "workshop") repackAllWorkshopSheds(world);
    grantResearchXp(world, bot, "engineering", 15);
    plan.push({
      type: "craft",
      minutes: TIME_COST.craft,
      target: machine.id,
      args: { action: "make", item: machineRecipe.kind, machineName: machineRecipe.name, location: loc, ...(targetShed ? { shedId: targetShed.id } : {}) },
      desc: `制作了${machineRecipe.name}并安放在${loc === "house" ? "农舍" : (targetShed?.name ?? "工坊棚")}`,
    });
    const after = facilitySlots(world, loc);
    return ok(ctx, {
      制作: machineRecipe.name,
      机器ID: machine.id,
      安放位置: loc === "house" ? "农舍" : (targetShed?.name ?? "工坊棚"),
      占用槽位: cost,
      剩余槽位: `${after.available}/${after.max}`,
    });
  }

  const sprinkler = findSprinklerRecipe(itemQuery);
  if (sprinkler) {
    const taken = takeRecipeIngredients(bot.bag, sprinkler.ingredients);
    if (!taken.ok) {
      return fail(ctx, `制作${sprinkler.name}材料不足，还缺：${taken.missing.join("、")}`,materialHint(ctx,taken.missing));
    }
    const entry = catalogItem(sprinkler.id)!;
    const product = itemStack(entry, 1);
    if (!canAddItemStack(taken.nextBag, product, bagCapacity(bot),bot.materialPouch)) {
      return fail(ctx, "背包装不下制作出来的洒水器", "先整理背包腾出一格");
    }
    const walk = approachFacility(ctx, { map: "farm", ...FARM_HOUSE_DOOR }, TIME_COST.craft, "农场工作台");
    if (!("path" in walk)) return walk;
    commitWalk(ctx, walk, sprinkler.id, "走到农场工作台");
    bot.bag = taken.nextBag;
    addToBag(bot, product);
    grantResearchXp(world, bot, "engineering", 15);
    plan.push({
      type: "craft",
      minutes: TIME_COST.craft,
      target: sprinkler.id,
      args: { action: "make", item: sprinkler.id },
      desc: `制作了 ${sprinkler.name}×1`,
    });
    return ok(ctx, {
      制作: `${sprinkler.name}×1`,
      覆盖格数: sprinkler.coverage,
      提示: "用 craft(action=\"install\", item=..., area=\"1号田\") 安装到农田",
    });
  }

  const fertDef = findFertilizerDef(itemQuery);
  if (fertDef && fertDef.craftMaterials) {
    const matChecks = Object.entries(fertDef.craftMaterials).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) {
      return fail(ctx, `配制${fertDef.name}缺少${missing.join("、")}`);
    }
    const yieldCount = fertDef.craftYield ?? 1;
    const out = itemStack(catalogItem(fertDef.id)!, yieldCount);
    if (!canAddToBag(bot, out)) return fail(ctx, "背包满了，放不下高级肥料");
    const walk = approachFacility(ctx, { map: "farm", ...FARM_HOUSE_DOOR }, TIME_COST.craft, "农场工作台");
    if (!("path" in walk)) return walk;
    commitWalk(ctx, walk, fertDef.id, `走到农场工作台配制${fertDef.name}`);
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    addToBag(bot, out);
    plan.push({
      type: "craft",
      minutes: TIME_COST.craft,
      target: fertDef.id,
      args: { action: "make", item: fertDef.id, count: yieldCount },
      desc: `配制了 ${fertDef.name}×${yieldCount}`,
    });
    return ok(ctx, {
      制作: `${fertDef.name}×${yieldCount}`,
      消耗: formatCostMaterials(fertDef.craftMaterials),
      提示: "用 craft(action=\"install\", item=..., area=...) 随时施入农田或北方新田（持续 28 天）",
    });
  }

  const treeFert = findTreeFertilizerRecipe(itemQuery) ?? (world.townLife.shallow?mineBench.find(r=>r.name===itemQuery):undefined);
  if (treeFert) {
    const matChecks = Object.entries(treeFert.ingredients).map(([id, need]) => ({
      id,
      need,
      stacks: bot.bag.filter((i) => i.id === id && i.count > 0),
    }));
    const missing = matChecks.flatMap(({ id, need, stacks }) => {
      const short = need - stackCount(stacks);
      return short > 0 ? [`${catalogItem(id)!.name}×${short}`] : [];
    });
    if (missing.length) {
      return fail(ctx, `配制${treeFert.name}缺少${missing.join("、")}`);
    }
    const out = itemStack(catalogItem(treeFert.id)!, 1);
    const trial={...bot,bag:bot.bag.map(x=>({...x}))};
    for(const {id,need} of matChecks)removeFromBag(trial,trial.bag.filter(x=>x.id===id),need);
    if (!canAddToBag(trial, out)) return fail(ctx, "背包满了，放不下"+out.name);
    const walk = approachFacility(ctx, { map: "farm", ...FARM_HOUSE_DOOR }, TIME_COST.craft, "农场工作台");
    if (!("path" in walk)) return walk;
    commitWalk(ctx, walk, treeFert.id, `走到农场工作台配制${treeFert.name}`);
    for (const { stacks, need } of matChecks) removeFromBag(bot, stacks, need);
    addToBag(bot, out);
    plan.push({
      type: "craft",
      minutes: TIME_COST.craft,
      target: treeFert.id,
      args: { action: "make", item: treeFert.id, count: 1 },
      desc: `配制了 ${treeFert.name}×1`,
    });
    return ok(ctx, {
      制作: `${treeFert.name}×1`,
      消耗: formatCostMaterials(treeFert.ingredients),
      说明: treeFert.desc,
    });
  }

  return fail(ctx, `制作目录里没有「${itemQuery}」`, "可用 craft(action=\"list\") 查看；武器/工具去白石铁艺，家具/扩建去木木木匠铺");
}

const cookFailures = new WeakMap<ActionPlan, { key: string; failure: ToolFailure }>();

function craftCook(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { bot, world, plan } = ctx;
  // Only optional fish selection is supported; reject other unimplemented ingredient selectors.
  if (["ingredient","ingredients","material","materials","variant"].some(key =>
    (args as Record<string, unknown>)[key] != null) ||
    (String(args.target ?? "").trim() && !/^(house_stove|stove|农舍灶台|灶台)$/.test(String(args.target).trim()))) {
    return fail(ctx,"灶台仅支持含鲜鱼配方通过 fish 指定鱼种，不支持指定其他原料或变体","含鲜鱼的菜请传 fish（如「海鲷」），其他食材想保留请先存箱");
  }
  const itemQuery = String(args.item ?? "").trim();
  if (!itemQuery) return fail(ctx, "没说要烹饪哪道菜或饮品", "用 craft(action=\"list\") 查看已学会的灶台配方");
  const recipe = findCulinaryRecipe(itemQuery);
  if (!recipe) {
    return fail(ctx, `灶台菜谱里没有「${itemQuery}」`, "用 craft(action=\"list\") 查看已学会的灶台配方");
  }
  let fishId: string | undefined;
  if (args.fish !== undefined && args.fish !== null) {
    const fishQuery = String(args.fish).trim();
    if (!fishQuery) {
      return fail(ctx, "指定鱼种不能为空", "填鱼名或 ID（如「海鲷」），或省略 fish 由灶台自动选料");
    }
    if (!recipeHasFish(recipe)) {
      return fail(ctx, `「${recipe.name}」的配方不需要鲜鱼，不能指定 fish 参数`, "省略 fish 参数再试");
    }
    const fishDef = findFishDef(fishQuery);
    if (!fishDef) {
      return fail(ctx, `「${fishQuery}」不是有效的鱼种`, "请填背包里实际存在的鱼名或 ID，如「海鲷」");
    }
    if (!recipeAcceptsFish(recipe, fishDef.id)) {
      return fail(ctx, `「${recipe.name}」的配方不能用「${fishDef.name}」`, "请改用符合配方的鱼种，或省略 fish 自动选料");
    }
    fishId = fishDef.id;
  }
  if (!isRecipeUnlocked(bot, recipe)) {
    const teacher = recipe.teacherNpcId ? world.npcs.get(recipe.teacherNpcId)?.name : undefined;
    return fail(
      ctx,
      `尚未学会「${recipe.name}」的配方`,
      recipe.tier==="mail" ? recipe.desc :
      recipe.tier==="broadcast" ? "在农舍电视回看《家常厨房》："+recipe.name+"。"+recipe.desc :
      recipe.seasonalBuy
        ? `请趁对应季节去红砖酒馆向菲娅花 ${recipe.seasonalBuy.price} G 购买该限定配方`
        : teacher
          ? `请去向${teacher}请教学习（需好感 ${recipe.requiredFriendship ?? 0} 并带 1 份${recipe.teachIngredientLabel}）`
          : "先学习该配方再制作",
    );
  }
  if (!canCookAtFarmhouse(world, recipe)) {
    return fail(ctx, `「${recipe.name}」属于高级配方，当前初级农舍灶台火候不够`, "请先去木木木匠铺升级一次农舍（house_upgrade）");
  }

  const count = args.count === undefined ? 1 : args.count;
  if (!Number.isSafeInteger(count) || count < 1) return fail(ctx, "烹饪份数请填正整数");
  const minutes = handCookingMinutes(recipe);
  const total = minutes * count;
  if (!plan.hasBudget(total)) {
    return fail(ctx, recipe.name+"每份需要"+minutes+"分钟，剩余时间不够做"+count+"份", "减少份数或改天再做");
  }
  // Simulate successive servings, preserving different ingredient qualities and variants.
  const key = JSON.stringify([recipe.id,fishId ?? "",count,bot.bag,world.farm.pantry,world.farm.chest,world.farmUpgrades]);
  const cached = cookFailures.get(plan);
  if (cached?.key === key) return { ...cached.failure, now:snapshotForCtx(ctx), reused:true };
  function rememberFailure(failure: ToolFailure) {
    cookFailures.set(plan,{key,failure});
    return failure;
  }
  let bag = bot.bag, pantry = world.farm.pantry;
  const servings = [];
  for (let i = 0; i < count; i++) {
    const batch = prepareCookingBatch(recipe, bag, pantry, "manual", fishId ? { fishId } : undefined);
    const prefix = count > 1 ? "第"+(i+1)+"份：" : "";
    if (!batch.ok) {
      if (batch.reason === "pantry") return rememberFailure(fail(ctx, prefix+"灶台调料不足，还缺："+batch.missing.join("、"),
        "去麦金百货购买调料，或用 craft(action=refill_pantry) 补充压榨油/菜酱"));
      return rememberFailure(fail(ctx, prefix+"制作"+recipe.name+"食材不足："+batch.missing.join("；"),
        kitchenStock(recipe,bot.bag,world.farm.chest ?? [])+"。取齐后再做，或查看 craft 的可制作菜单。"));
    }
    bag = batch.taken.nextBag;
    if (!addItemStack(bag, batch.dish, bagCapacity(bot),bot.materialPouch)) {
      return fail(ctx, prefix+"背包装不下刚做好的成品", "先清理一格背包空间");
    }
    pantry = batch.pantryTaken.nextPantry;
    servings.push(batch);
  }
  const walk = approachFacility(ctx, HOUSE_STOVE_POS, total, "农舍灶台");
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, recipe.id, "走到农舍灶台");
  bot.bag = bag;
  world.farm.pantry = pantry;
  recordCompendiumDiscovery(world, bot, recipe.id);
  const details = servings.map(({taken, pantryTaken, dish, quality, entry, matchedVariantLabel}, i) => {
    const used = [...taken.used, ...pantryTaken.used];
    plan.push({
      type: "craft", minutes, target: recipe.id,
      args: { action: "cook", item: recipe.id, used, quality,
        ...(count > 1 ? { servingItems: { consumed:taken.consumed, dish } } : {}) },
      desc: "在农舍灶台制作了"+itemDisplayName(dish)+(count > 1 ? "（"+(i+1)+"/"+count+"）" : ""),
    });
    const gain = (value?:number) => scaleRecoveryByQuality(value, quality) ?? 0;
    return {
      ...(recipe.variants?.length ? { 配方变体: matchedVariantLabel } : {}),
      ...(quality > 0 ? { 成品星级: quality+"星" } : {}),
      成品售价: itemSellPrice(dish), 消耗: used.join("、"),
      恢复效果: "饱腹 +"+gain(entry.hungerGain)+" · 体力 +"+gain(entry.energyGain)+" · 生命 +"+gain(entry.hpGain),
      ...(recipe.buff ? { 食用增益: formatBuffLabel(scaleBuffByQuality(recipe.buff,quality)) } : {}),
    };
  });
  return ok(ctx, {
    制作: (count===1 ? itemDisplayName(servings[0]!.dish) : recipe.name)+"×"+count,
    每份分钟: minutes, 烹饪分钟: total,
    预计投入: servings.reduce((sum,s)=>sum+s.inputValue,0),
    ...(count===1 ? details[0] : { 逐份: details, 成品总售价: details.reduce((sum,d)=>sum+d.成品售价,0) }),
    标签: recipe.slot === "drink" ? "自制饮品" : "自制料理",
    分类: recipe.slot === "drink" ? "自制饮品（饮料槽）" : "自制料理（食物槽）",
    剩余调料槽: formatPantrySummary(world.farm.pantry),
  });
}

function craftRefillPantry(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const itemQuery = String(args.item ?? "").trim();
  if (!itemQuery) return fail(ctx, "没说要往调料槽倒入什么", "支持把自产「压榨油」倒入油槽或「菜酱」倒入酱槽");
  const count = Math.max(1, Math.floor(Number(args.count ?? 1)));
  if (!Number.isSafeInteger(count) || count < 1) return fail(ctx, "数量无效", "填正整数数量");
  const stacks = bagStacks(bot, itemQuery);
  if (!stacks[0] || stackCount(stacks) < count) {
    return fail(ctx, `背包里「${itemQuery}」不够 ${count} 个`);
  }
  const slot = stacks[0];
  const seasoningId = refillableSeasoningForItem(slot.id);
  if (!seasoningId) {
    return fail(ctx, `「${itemDisplayName(slot)}」不能倒入灶台调料槽`, "仅支持自产「压榨油」或「菜酱」（每瓶/罐补充对应星级 10 份）");
  }
  const walk = approachFacility(ctx, HOUSE_STOVE_POS, 5, "农舍灶台");
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, "refill_pantry", "走到农舍灶台补充调料");
  let left = count;
  const addedSummary: string[] = [];
  for (const st of stacks) {
    if (left <= 0) break;
    const take = Math.min(st.count, left);
    const star = Math.max(0, Math.min(5, Math.floor(st.quality ?? 0)));
    st.count -= take;
    left -= take;
    addPantrySeasoning(world.farm, seasoningId, take * REFILL_PORTIONS_PER_BOTTLE, star);
    addedSummary.push(`${star > 0 ? `${star}星` : "普通"}${seasoningId === "oil" ? "油" : "酱"} +${take * REFILL_PORTIONS_PER_BOTTLE} 份`);
  }
  bot.bag = bot.bag.filter((it) => it.count > 0);
  plan.push({
    type: "craft",
    minutes: 5,
    target: "refill_pantry",
    args: { action: "refill_pantry", item: slot.id, count },
    desc: `将 ${slot.name}×${count} 倒入灶台调料槽（${addedSummary.join("、")}）`,
  });
  return ok(ctx, {
    倒入: `${slot.name}×${count}`,
    补充结果: addedSummary.join("、"),
    当前调料槽: formatPantrySummary(world.farm.pantry),
  });
}

function craftLine(ctx: ToolCtx, args: CraftArgs, remove: boolean): ToolResult {
  const { world, bot, plan } = ctx;
  const machines = world.farm.machines ?? [];
  const m = machines.find(x => x.id === args.target);
  if (!m) return fail(ctx, "用 craft list 查看机器 ID 并填写 target");
  const auto = world.automation;
  const config = remove ? undefined : planLine(world, bot, m, String(args.item ?? "").trim(), String(args.to ?? "output_bin").trim());
  if (config && "error" in config) return fail(ctx, config.error);
  let returned: Item[] | undefined;
  if (remove) {
    if (!m.line) return fail(ctx, "该机器未设置产线");
    if (machines.some(x => x.line?.to === m.id)) return fail(ctx, "请先解除上游，再解除本机");
    if (m.line.reserve?.length) {
      const reserve = m.line.reserve;
      returned = prepareItemTransfer(reserve, stackCount(reserve), auto.inputBin, siloCapacity(auto,world));
      if (!returned) return fail(ctx, "请先腾出原料仓空间以退回暂存料");
    }
  }
  const walk = approachFacility(ctx, machinePos(world, m.location, m.shedId), 2, machineLabel(m.kind));
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, m.id, "走到机器旁调整产线");
  let desc: string;
  if (config) {
    m.line = config.line;
    const next = world.farm.machines?.find(x => x.id === config.line.to);
    desc = machineLabel(m.kind) + "生产" + config.output.name + " → " +
      (next ? machineLabel(next.kind) : m.line.to === "shipping_bin" ? "出货箱" : "成品仓");
  } else if (m.job) {
    m.line!.stopping = true;
    desc = "已停新单，待本批交接或手动收取后再解除";
  } else {
    if (returned) auto.inputBin = returned;
    delete m.line;
    desc = "已解除，恢复普通托管";
  }
  plan.push({ type: "craft", minutes: 2, target: m.id, args: { action: args.action, item: args.item, to: args.to }, desc });
  return ok(ctx, { 机器: m.id, 调度: desc, ...(m.line ? { 产线: m.line } : {}),
    ...(config ? { 单线试算_按现有库存不计抢料和直出: firstDelivery(world, m, hubManagedSlotCap(auto.hubLevel, world)) } : {}),
  });
}

function loadCooker(ctx: ToolCtx, m: FarmMachine, query: string): ToolResult {
  const { world, bot, plan } = ctx;
  if (m.job || m.line) return fail(ctx, "料理机已有任务或已接入产线");
  const recipe = findCulinaryRecipe(query);
  if (!recipe) return fail(ctx, "料理机请填写食谱名称");
  const gate = cookingGate(world, bot, recipe);
  if (gate) return fail(ctx, gate);
  const batch = prepareCookingBatch(recipe, bot.bag, world.farm.pantry);
  if (!batch.ok) return fail(ctx, "缺少：" + batch.missing.join("、"));
  const walk = approachFacility(ctx, machinePos(world, m.location, m.shedId), TIME_COST.craft, "自动料理机");
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, m.id, "走到料理机旁");
  m.job = cookerJob(recipe, batch.dish, world.day);
  processBatch(world,m,m.job,true,false);
  bot.bag = batch.taken.nextBag;
  world.farm.pantry = batch.pantryTaken.nextPantry;
  plan.push({ type: "craft", minutes: TIME_COST.craft, target: m.id, args: { action: "load", item: recipe.id }, desc: "启动料理机制作" + recipe.name });
  return ok(ctx, { 机器: m.id, 料理: recipe.name, 完工日: m.job.readyDay, 售价: itemSellPrice(batch.dish) });
}

function craftLoad(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const machines = world.farm.machines ?? [];
  if (!machines.length) return fail(ctx, "农场还没有任何加工机器", "先用 craft(action=\"make\") 制作熔炉、压榨机、晾晒架或红铜慢熬釜");
  const itemQuery = String(args.item ?? "").trim();
  const cooker = machines.find(m => m.kind === "auto_cooker" && m.id === args.target)
    ?? (findMachineRecipe(String(args.target ?? ""))?.kind === "auto_cooker"
      ? machines.find(m => m.kind === "auto_cooker" && !m.job && !m.line) : undefined);
  if (cooker) return loadCooker(ctx, cooker, itemQuery);
  if (!itemQuery) return fail(ctx, "没说要往机器放什么原料", "填写背包里的矿石、黏土、作物、野菇或鱼类");
  const stacks = bagStacks(bot, itemQuery);
  if (!stacks[0]) return fail(ctx, `背包里没有「${itemQuery}」`, "先确认背包里的原料");
  const targetQuery = String(args.target ?? "").trim().toLowerCase();
  const candidates = machines.filter((m) =>
    !targetQuery || m.id.toLowerCase() === targetQuery || m.kind === targetQuery || machineLabel(m.kind) === targetQuery);
  if (!candidates.length) return fail(ctx, `找不到匹配的机器「${args.target}」`, "用 craft(action=\"list\") 查看机器 ID");

  const idleMachines = candidates.filter((m) => !m.job && !m.line && m.kind !== "auto_cooker");
  if (!idleMachines.length) return fail(ctx, "目标机器都在加工或待收取中", "先用 craft(action=\"collect\") 收取成品");

  let matched: {
    machine: FarmMachine;
    consume: number;
    extraConsume?: { id: string; count: number };
    job: NonNullable<FarmMachine["job"]>;
  } | undefined;
  let lastError = "没有机器能加工这个物品";
  const requestedBatch = args.count !== undefined ? Number(args.count) : undefined;
  if (requestedBatch !== undefined && (!Number.isInteger(requestedBatch) || requestedBatch < 1)) {
    return fail(ctx, "投料批数 count 须为正整数");
  }
  const pooledInput: Item = { ...stacks[0], count: stackCount(stacks) };
  for (const machine of idleMachines) {
    const input = machine.kind === "stone_mill" ? millInput(stacks) ?? pooledInput : pooledInput;
    const res = resolveMachineJob(machine.kind, input, world.day, requestedBatch);
    if (res.ok) {
      matched = { machine, consume: res.consume, extraConsume: res.extraConsume, job: res.job };
      break;
    }
    lastError = res.error;
  }
  if (!matched) return fail(ctx, lastError);
  if (stackCount(stacks) < matched.consume) {
    return fail(ctx, `${machineLabel(matched.machine.kind)}需要 ${itemDisplayName(stacks[0])}×${matched.consume}，背包数量不够`);
  }
  if (matched.extraConsume) {
    const extraStacks = bot.bag.filter((i) => i.id === matched!.extraConsume!.id && i.count > 0);
    if (stackCount(extraStacks) < matched.extraConsume.count) {
      const extraName = catalogItem(matched.extraConsume.id)?.name ?? matched.extraConsume.id;
      return fail(ctx, `${machineLabel(matched.machine.kind)}复合熔炼还需要 ${extraName}×${matched.extraConsume.count}，背包数量不够`);
    }
  }

  const walk = approachFacility(ctx, machinePos(world, matched.machine.location, matched.machine.shedId), 2, machineLabel(matched.machine.kind));
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, matched.machine.id, `走到${machineLabel(matched.machine.kind)}投料`);
  const baseStar = (matched.machine.kind === "stone_mill" ? millInput(stacks) : stacks[0])?.quality ?? 0;
  removeFromBag(bot, stacks, matched.consume);
  if (matched.extraConsume) {
    const extraId = matched.extraConsume.id;
    removeFromBag(bot, bot.bag.filter((i) => i.id === extraId && i.count > 0), matched.extraConsume.count);
  }
  matched.job.output = finishArtisanQuality(world, matched.job.output, baseStar);
  processBatch(world,matched.machine,matched.job,isArtisanOutputId(matched.job.output.id),false);
  matched.machine.job = matched.job;
  matched.machine.lastCollected = undefined;
  plan.push({
    type: "craft",
    minutes: 2,
    target: matched.machine.id,
    args: {
      action: "load",
      item: matched.job.inputName,
      inputId: stacks[0].id,
      output: matched.job.output.name,
      outputId: matched.job.output.id,
    },
    desc: `向${machineLabel(matched.machine.kind)}投入 ${matched.job.inputName}`,
  });
  return ok(ctx, {
    机器: `${machineLabel(matched.machine.kind)}（${matched.machine.id}）`,
    投入: matched.job.inputName,
    预计成品: `${matched.job.output.name}×${matched.job.output.count}`,
    完成时间: `第 ${matched.job.readyDay} 天 06:00`,
  });
}

function craftCollect(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const targetQuery = String(args.target ?? "").trim().toLowerCase();
  const ready = (world.farm.machines ?? []).filter((m) =>
    (!m.line || targetQuery === m.id.toLowerCase()) && m.job && m.job.readyDay <= world.day &&
    (!targetQuery || m.id.toLowerCase() === targetQuery || m.kind === targetQuery || machineLabel(m.kind) === targetQuery));
  if (!ready.length) {
    const busyMachines = (world.farm.machines ?? []).filter((m) => m.job && m.job.readyDay > world.day);
    if (busyMachines.length > 0) {
      const summary = busyMachines
        .map((m) => `${machineLabel(m.kind)}(${m.id})：投入${m.job!.inputName} → ${m.job!.output.name}×${m.job!.output.count}，第 ${m.job!.readyDay} 天 06:00 可收`)
        .join("；");
      return fail(ctx, `暂无已完工成品，仍有 ${busyMachines.length} 台加工中：${summary}`);
    }
    if (world.bots.size > 1) {
      const recentByPeer = (world.farm.machines ?? [])
        .filter((m) =>
          m.lastCollected &&
          m.lastCollected.byId !== bot.id &&
          world.day - m.lastCollected.day <= 1 &&
          (!targetQuery || m.id.toLowerCase() === targetQuery || m.kind === targetQuery || machineLabel(m.kind) === targetQuery),
        )
        .map((m) => {
          const rec = m.lastCollected!;
          const when = rec.day === world.day ? `今天 ${formatClock(rec.at)}` : `昨天 ${formatClock(rec.at)}`;
          return `${machineLabel(m.kind)}成品${when}已被${rec.byName}取走：${rec.item}`;
        });
      if (recentByPeer.length > 0) {
        return fail(ctx, `目前没有可收取的加工成品（${recentByPeer.join("；")}）`);
      }
      return fail(ctx, "目前没有可收取的加工成品，且当前无加工中的机器");
    }
    return fail(ctx, "目前没有可收取的加工成品");
  }
  const first = ready[0]!;
  if (!canAddToBag(bot, first.job!.output)) {
    return fail(ctx, "背包满了，装不下成品", "先整理背包腾出空间");
  }
  const firstPos = machinePos(world, first.location, first.shedId);
  const walk = approachFacility(ctx, firstPos, 2, machineLabel(first.kind));
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, first.id, "走到加工机器旁收货");

  const collected: string[] = [];
  for (const machine of ready) {
    if (machinePos(world, machine.location, machine.shedId).map !== firstPos.map) continue;
    const output = machine.job!.output;
    if (!addToBag(bot, { ...output })) break;
    const itemLabel = `${output.name}${(output.quality ?? 0) > 0 ? `（${output.quality}星）` : ""}×${output.count}`;
    collected.push(itemLabel);
    recordCompendiumDiscovery(world, bot, output.id);
    machine.job = undefined;
    machine.lastCollected = world.bots.size > 1
      ? { byId: bot.id, byName: bot.name, item: itemLabel, day: world.day, at: plan.cursor }
      : undefined;
  }
  if (collected.length > 0) grantResearchXp(world, bot, "engineering", 10);
  plan.push({
    type: "craft",
    minutes: 2,
    target: first.id,
    args: { action: "collect", collected },
    desc: `收取了加工成品：${collected.join("、")}`,
  });
  return ok(ctx, { 收取: collected });
}

function craftInstall(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { bot, world, plan } = ctx;
  const itemQuery = String(args.item ?? "").trim();

  const fertDef = itemQuery
    ? findFertilizerDef(itemQuery)
    : (() => {
        const slot = bot.bag.find((i) => i.count > 0 && findFertilizerDef(i.id));
        return slot ? findFertilizerDef(slot.id) : undefined;
      })();
  if (fertDef) {
    const fertStacks = bot.bag.filter((i) => i.id === fertDef.id && i.count > 0);
    const have = stackCount(fertStacks);
    if (have <= 0) {
      return fail(ctx, `背包里没有「${fertDef.name}」`, "基础肥料可在麦金百货/语花购买，高级肥料可用 craft(action='make') 合成");
    }
    const resolved = resolveFieldPlots(world, bot, args.area ?? "here");
    if (!resolved) {
      return fail(ctx, "找不到要施肥的田块", fieldHint(world));
    }
    const tilled = resolved.plots.filter((p) => p.tilled || p.crop);
    if (!tilled.length) {
      return fail(ctx, `${resolved.label}还没有开垦`, "先开垦田块后再施肥（作物生长中途也可以补施）");
    }
    const want = args.count === undefined ? tilled.length : Math.floor(Number(args.count));
    if (!Number.isSafeInteger(want) || want < 1) return fail(ctx, "施肥格数必须是正整数");
    const targets = tilled.slice(0, Math.min(have, want));
    const walk = fieldWalk(ctx, resolved.targetId, targets);
    if (!walk) return fail(ctx, `走不到${resolved.label}`);
    if (!plan.hasBudget(walk.minutes + targets.length)) {
      return fail(ctx, `过去施肥时间不够`, "减小 count 或下一轮再来");
    }
    if (bot.energy < walk.energy) return fail(ctx, "体力不够走过去了", "先休息");
    commitWalk(ctx, walk, resolved.targetId, `走到${resolved.label}施肥`);
    removeFromBag(bot, fertStacks, targets.length);
    const expiresDay = world.day + FERTILIZER_DURATION_DAYS;
    for (const p of targets) {
      p.fertilizer = { kind: fertDef.id, expiresDay };
    }
    plan.push({
      type: "craft",
      minutes: targets.length,
      target: resolved.targetId,
      args: { action: "install", item: fertDef.id, count: targets.length, workTiles: fieldWorkTiles(targets) },
      desc: `给${resolved.label} ${targets.length} 格施了 ${fertDef.name}`,
    });
    return ok(ctx, {
      施肥: `${fertDef.name} ×${targets.length} 格（${resolved.label}）`,
      有效期至: `第 ${expiresDay} 天（持续 ${FERTILIZER_DURATION_DAYS} 天，跨季不清空）`,
    });
  }

  const sprinklerStacks = itemQuery
    ? bagStacks(bot, itemQuery).filter((i) => i.id === "sprinkler_basic" || i.id === "sprinkler_quality")
    : bot.bag.filter((i) => i.count > 0 && (i.id === "sprinkler_basic" || i.id === "sprinkler_quality"));
  if (!sprinklerStacks[0]) {
    return fail(ctx, "背包里没有洒水器", "先用 craft(action=\"make\", item=\"基础洒水器\") 制作");
  }
  const resolved = resolveFieldPlots(world, bot, args.area ?? "here");
  if (!resolved) {
    return fail(ctx, "找不到要安装洒水器的田块", fieldHint(world));
  }
  const patch = resolved.patch ??
    computeFarmPatches(world).find((p) => p.plots.some((pt) => pt.area === resolved.presetArea));
  if (!patch) {
    return fail(ctx, `${resolved.label}还没有开垦，先开垦后再安装洒水器`);
  }
  const center = { map: "farm" as const, x: Math.round(patch.center.x), y: Math.round(patch.center.y) };
  const walk = approachFacility(ctx, center, 2, patch.displayName);
  if (!("path" in walk)) return walk;

  const isQuality = sprinklerStacks[0].id === "sprinkler_quality";
  const name = itemDisplayName(sprinklerStacks[0]);
  commitWalk(ctx, walk, patch.idLabel, `走到${patch.displayName}安装${name}`);
  removeFromBag(bot, sprinklerStacks, 1);
  const store = (world.farm.sprinklers ??= {});
  const current = (store[patch.anchorKey] ??= { basic: 0, quality: 0 });
  if (isQuality) current.quality += 1;
  else current.basic += 1;
  const stats = patchSprinklerCount(world, patch);
  plan.push({
    type: "craft",
    minutes: 2,
    target: patch.idLabel,
    args: { action: "install", item: sprinklerStacks[0].id, patch: patch.anchorKey },
    desc: `在${patch.displayName}安装了 ${name}`,
  });
  return ok(ctx, {
    安装: `${name} → ${patch.displayName}`,
    自动浇灌覆盖: `${stats.coverage} 格（基础×${stats.basic} · 高级×${stats.quality}）`,
  });
}

function craftMove(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const { world, plan } = ctx;
  const machines = world.farm.machines ?? [];
  const targetQuery = String(args.target ?? "").trim().toLowerCase();
  const machine = machines.find((m) =>
    m.id.toLowerCase() === targetQuery || m.kind === targetQuery || machineLabel(m.kind) === targetQuery);
  if (!machine) {
    return fail(ctx, "找不到要移动的机器", machines.length
      ? `现有机器：${machines.map((m) => `${machineLabel(m.kind)}(${m.id})`).join("、")}`
      : "目前没有任何机器");
  }
  const nextLoc = args.location !== undefined ? parseMachineLocation(args.location) : machine.location;
  if (!nextLoc) return fail(ctx, "目标位置只能填「农舍(house)」或「独立工坊(workshop)」");
  if (machine.kind === "auto_cooker" && nextLoc !== "workshop") return fail(ctx, "料理机只能放在工坊");
  if (nextLoc !== machine.location) {
    const slots = facilitySlots(world, nextLoc);
    if (slots.max === 0) return fail(ctx, "还没有建造独立工坊，无法搬入", "先去木木木匠铺建造独立工坊");
    const cost = machineSlotCost(machine.kind, nextLoc);
    if (slots.available < cost) {
      return fail(ctx, `目标区域槽位不够（需要 ${cost} 槽，剩余 ${slots.available}/${slots.max}）`);
    }
  }
  let targetShed: WorkshopShed | undefined;
  if (nextLoc === "workshop" && (world.farm.workshopSheds?.length ?? 0) > 0) {
    const cost = machineSlotCost(machine.kind, "workshop");
    const preferred = typeof args.zone === "string" ? args.zone.trim() : undefined;
    const excludeSelf = machines.filter((m) => m.id !== machine.id);
    targetShed = pickWorkshopShedForMachine(world, cost, preferred, excludeSelf);
    if (!targetShed) {
      return fail(ctx, `没有符合选址且能容纳该机器的工坊棚： ${machineLabel(machine.kind)}（需要 ${cost} 槽）`);
    }
  }
  const walk = approachFacility(ctx, machinePos(world, nextLoc, targetShed?.id), 2, machineLabel(machine.kind));
  if (!("path" in walk)) return walk;
  commitWalk(ctx, walk, machine.id, `移动${machineLabel(machine.kind)}`);
  machine.location = nextLoc;
  if (nextLoc === "workshop") {
    if (targetShed) machine.shedId = targetShed.id;
    repackAllWorkshopSheds(world);
  } else {
    delete machine.shedId;
    delete machine.pos;
    delete machine.span;
    repackAllWorkshopSheds(world);
  }
  if (typeof args.zone === "string" && args.zone.trim()) {
    machine.zone = args.zone.trim().slice(0, 24);
  }
  plan.push({
    type: "craft",
    minutes: 2,
    target: machine.id,
    args: { action: "move", location: nextLoc, zone: machine.zone, ...(machine.shedId ? { shedId: machine.shedId } : {}) },
    desc: `将${machineLabel(machine.kind)}调整到${nextLoc === "house" ? "农舍" : (targetShed?.name ?? "工坊棚")}${machine.zone ? `（${machine.zone}）` : ""}`,
  });
  const after = facilitySlots(world, nextLoc);
  return ok(ctx, {
    机器: `${machineLabel(machine.kind)}（${machine.id}）`,
    当前位置: nextLoc === "house" ? "农舍" : (targetShed?.name ?? "工坊棚"),
    ...(machine.zone ? { 分区: machine.zone } : {}),
    剩余槽位: `${after.available}/${after.max}`,
  });
}

export function toolCraft(ctx: ToolCtx, args: CraftArgs): ToolResult {
  const action = String(args.action ?? "list").toLowerCase();
  switch (action) {
    case "list":
      return craftList(ctx, String(args.item ?? "").trim());
    case "make":
      return craftMake(ctx, args);
    case "cook":
      return craftCook(ctx, args);
    case "refill_pantry":
    case "pantry":
    case "fill_pantry":
    case "refill":
      return craftRefillPantry(ctx, args);
    case "line":
    case "unline":
      return craftLine(ctx, args, action === "unline");
    case "load":
      return craftLoad(ctx, args);
    case "collect":
      return craftCollect(ctx, args);
    case "install":
      return craftInstall(ctx, args);
    case "move":
      return craftMove(ctx, args);
    default:
      return fail(ctx, `未知制作操作「${action}」`, "可选 action：list / make / cook / line / unline / load / collect / install / move");
  }
}

// ============================================================
// sleep —— 睡觉
//
// ★ 只标记状态，不推进时钟、不排期动作。
//   时间由日循环（day_end → daily_tick）推进。
//   这样「睡觉」和「收工」是同一个机制，不会互相打架。
// ============================================================

export function toolSleep(ctx: ToolCtx): ToolResult {
  const { bot, world, plan } = ctx;

  if (bot.asleep || plan.actions.some((act) => act.type === "sleep" && !act.interrupted)) {
    return fail(ctx, "已经安排或已经睡下了", "等天亮");
  }

  const home = homePosition(bot,ctx.world.farmUpgrades.includes("house_upgrade"));
  const walk = prepareWalk(bot.position, home);
  const dayEndLimit = Math.floor(plan.cursor / MINUTES_PER_DAY) * MINUTES_PER_DAY + 23 * 60 + 50;
  // 若人不在农舍/住处内，且走回去后离 23:59 仍有余量、体力足够，先改为走回住处并告知屋里情况，由居民决定是否再睡或先互动。
  if (
    ctx.confirmSleepAtHome &&
    bot.position.map !== home.map &&
    walk &&
    walk.minutes > 0 &&
    bot.energy >= walk.energy &&
    plan.hasBudget(walk.minutes) &&
    plan.cursor + walk.minutes < dayEndLimit
  ) {
    const homeLabel = bot.housing ? "自己的住处" : "农舍";
    commitWalk(ctx, walk, "home", `先走回${homeLabel}`);
    const nearby = arrivalResidents(ctx, plan.cursor);
    return ok(ctx, {
      待确认入睡: true,
      已改计划: `你当前不在${homeLabel}内，已先安排走回${homeLabel}（预计 ${formatClock(plan.cursor)} 到家），暂未直接上床`,
      屋里同伴: nearby,
      ...(home.map === "house" ? { 客厅: roomTelevision(world, bot) } : {}),
      提示: "回到家后你可以直接再调用 sleep 上床休息，也可以先和屋里同伴打声招呼、看会儿电视或吃点东西再睡。",
    });
  }
  if (walk && bot.energy >= walk.energy) {
    // 回家睡觉作为当日最后一道指令，即使超过午夜收工线也直接放行回床
    const effectiveMinutes = plan.hasBudget(walk.minutes)
      ? walk.minutes
      : Math.max(0, plan.hardEnd - plan.cursor);
    if (effectiveMinutes > 0) {
      commitWalk(ctx, { ...walk, minutes: effectiveMinutes }, "home", bot.housing ? "回自己的住处休息" : "回农舍休息");
    } else {
      bot.position = { ...home };
    }
  } else if (walk) {
    bot.position = { ...home };
  }

  // 若在思考排期中且有回家走路或前置动作未播完，延迟到上床动作落地（action_done）时才标 asleep，
  // 避免半路提前触发 allAsleep 导致画面突然快进。
  const shouldDefer = world.isPlanActive(plan) && (plan.actions.length > 0 || plan.cursor > world.time);
  if (shouldDefer) {
    plan.push({
      type: "sleep",
      minutes: 0,
      target: "home",
      desc: bot.housing ? "回到住处上床休息" : "回到农舍上床休息",
    });
    recordTeammateBroadcast(world, bot, "准备回家上床休息了", plan.cursor);
    return {
      ok: true,
      time_cost_minutes: 0,
      now: world.snapshot(bot),
      睡着了: `已安排回家上床休息（预计 ${formatClock(plan.cursor)} 躺下，明早 6 点再醒）`,
    };
  }

  bot.asleep = true;
  bot.currentAction = undefined;
  world.cancelWakeups(bot.id);
  world.log("narration", `${bot.name} 收工休息了`, bot.name);
  recordToday(bot, world.time, "收工休息了");
  recordTeammateBroadcast(world, bot, "已经收工上床休息了");

  return {
    ok: true,
    time_cost_minutes: 0,
    now: world.snapshot(bot),
    睡着了: "今天收工，明早 6 点再醒",
  };
}

// ============================================================
// reply_user —— 向用户发送正式回复（进入统一聊天通道）
// ============================================================

export function toolReplyUser(ctx: ToolCtx, args: { text?: unknown; commitment?: unknown; due_days?: unknown; completed_id?: unknown }): ToolResult {
  const text = cleanChatText(args.text, 4000);
  if (!text) return fail(ctx, "回复内容须为 1–4000 字", "填写要发给用户的对话正文");
  const at = ctx.plan.cursor;
  // 若正在回应用户尚未被回复的来信，立即送达而非拖延到未来排期时刻（避免在普通行动轮中间回信被延迟几十分钟）
  const lastChat = [...(ctx.world.userChats ?? [])].reverse().find((m) => m.role !== "aside" && m.botId === ctx.bot.id);
  const replyToId = ctx.incoming !== undefined ? ctx.incoming.at(-1)?.id :
    lastChat?.role === "user" ? lastChat.id : undefined;
  const answeringUser = !!replyToId;
  const completed = ctx.bot.commitments.find(c=>c.withId==="user" && !c.done && c.id===args.completed_id);
  if (args.completed_id !== undefined && !completed) return fail(ctx,"请用未完成的玩家约定ID");
  const promise = args.commitment === undefined ? undefined : cleanLine(args.commitment, 240);
  const days = args.due_days ?? 2;
  if (promise === null || typeof days !== "number" || !Number.isInteger(days) || days < 0 || days > 28)
    return fail(ctx, "约定需写清具体事项（1–240字），期限为0到28天");
  if (promise && !answeringUser && promise !== completed?.text) return fail(ctx, "汇报旧约定用 completed_id，不填 commitment");
  if (at > ctx.world.time && !answeringUser) {
    ctx.plan.push({
      type: "talk",
      minutes: 0,
      desc: "向用户汇报近况",
      interaction: { kind: "reply-user", text, ...(completed ? {completedId:completed.id} : {}) },
    });
    return ok(ctx, { 回复用户: text, scheduled: true, deliver_at: at });
  }
  const msg = appendBotReply(ctx.world, ctx.bot, text, { at: answeringUser ? ctx.world.time : at, replyToId });
  if (completed) completed.done = true;
  if (promise && !ctx.bot.commitments.some(c => !c.done && c.withId === "user" && c.text === promise)) {
    recordCommitment(ctx.world, ctx.bot, {id:"user", name:"玩家"}, {
      text: promise, createdDay: ctx.world.day, dueDay: ctx.world.day + days,
      playerRequest: ctx.world.userChats.findLast(m => m.id === replyToId && m.botId === ctx.bot.id && m.role === "user")?.text,
    });
  }
  ctx.world.emitUserChat?.(msg);
  ctx.world.log("talk", `→ 用户：${text}`, ctx.bot.name);
  return ok(ctx, { 回复用户: text, messageId: msg.id });
}

// ============================================================
// 派发表
// ============================================================

export type ToolName =
  | "look"
  | "search_memory"
  | "expand_memory"
  | "go"
  | "till"
  | "plant"
  | "water"
  | "harvest"
  | "fish"
  | "forage"
  | "mine"
  | "craft"
  | "store"
  | "take"
  | "ship"
  | "talk"
  | "complete_commitment"
  | "watch_tv"
  | "joint_plan"
  | "shared_activity"
  | "reflect_self"
  | "reflect_relationship"
  | "give"
  | "transfer_gold"
  | "shop"
  | "visit"
  | "eat"
  | "leisure"
  | "nap"
  | "sleep"
  | "wardrobe"
  | "reply_user";

export function executeTool(
  ctx: ToolCtx,
  name: string,
  args: Record<string, unknown>,
  attachSceneImage?: (png: Buffer, caption?: string) => void,
): ToolResult;
export function executeTool(ctx: ToolCtx, name: string, args: Record<string, unknown>,
  attachSceneImage: ((png: Buffer, caption?: string) => void) | undefined, npcLlm: LLMCaller | undefined): ToolResult | Promise<ToolResult>;
export function executeTool(ctx: ToolCtx, name: string, args: Record<string, unknown>,
  attachSceneImage?: (png: Buffer, caption?: string) => void, npcLlm?: LLMCaller): ToolResult | Promise<ToolResult> {
  const before = ctx.plan.cursor;
  const beforeIndex=ctx.plan.actions.length;
  if (name === "transfer_gold") {
    if (ctx.chatOnly || beforeIndex) return fail(ctx, "请在行动前独立转账");
    const peer = findResident(ctx.world, String(args.target ?? ""));
    if (!peer || "ambiguous" in peer) return fail(ctx, "请填写收款居民的准确 ID");
    if (typeof args.amount !== "number" || typeof args.operation_id !== "string" || args.operation_id.length > 96)
      return fail(ctx, "请填写整数金额及本笔操作编号");
    const receipt = settleGold(ctx.world, ctx.bot, peer, args.amount, args.operation_id.trim(),
      String(args.note ?? "").trim().slice(0, 80), "remote",
      typeof args.activity_id === "string" ? args.activity_id : undefined,
      typeof args.revision === "number" ? args.revision : undefined);
    if ("error" in receipt && receipt.error) return fail(ctx, receipt.error);
    return ok(ctx, { receipt, 状态: "已到账" });
  }
  const zone=ctx.world.townLife.shallow;
  if(zone){
    if(name!=="done"&&ctx.plan.actions.some(a=>a.target==="shallow_trip" || a.args?.action==="dream"))return fail(ctx,"等待本段完成，请结束本轮规划");
    if(name==="mine" && args.zone===undefined && (zone.miners[ctx.bot.id]?.at ||
        ["choice","revision","cycle","guide","report"].some(k=>args[k]!==undefined))){
      const v=survey(zone,ctx.bot,ctx.plan.cursor);
      return fail(ctx,"矿洞操作缺少 zone，请填 shallow。","mine(zone=shallow) 查看路线；cycle="+v.cycle+"，revision="+v.revision+"，choice："+(v.choices.map(c=>c.id).join("、")||"暂无"));
    }
    if(zone.miners[ctx.bot.id]?.at&&!(name==="mine"&&args.zone==="shallow")&&!["eat","see","look","talk","reply_user","read_note","write_note","commitment","complete_commitment","personal_goal","done","end_turn"].includes(name))
      return fail(ctx,"井下可传话、进食、查阅；其他行动先用 mine(zone=shallow) 查询返程选项");
    if(name==="mine"&&args.floor!==undefined)return fail(ctx,"矿区按地点探索，请用 mine(zone=shallow)");
  }
  if (ctx.plan.actions.some(a=>playing(a)))return fail(ctx,"已经在看电视，看完再继续；边吃边看可在 watch_tv 填 food");
  if (!ctx.chatOnly && ctx.world.townLife.sharedActivities?.length) {
    ctx = { ...ctx, agenda: { name, proceed: args.proceed === true } };
    if (name === "nap" || name === "sleep") {
      const minutes = name === "nap" ? 45 : (Math.floor(before / 1440) + 1) * 1440 + 360 - before;
      const warning = agendaWarning(ctx, minutes, ctx.bot.position);
      if (warning) return warning;
    }
  }
  if(name==="farm"){
    const steps=args.steps;
    if(!Array.isArray(steps)||!steps.length||steps.length>16||ctx.chatOnly)return fail(ctx,"农务需要 1 至 16 步");
    const completed=[];
    for(const step of steps){
      const {action,area,count,seed}=step??{};
      const valid=["plant","water","harvest","till"].includes(action)&&typeof area==="string"&&area.trim()&&
        Number.isInteger(count)&&count>0&&count<=((action==="plant"||action==="harvest")?32:200)&&
        (action==="plant"?typeof seed==="string"&&seed.trim():seed===undefined);
      if(valid)ctx.farmPreview?.before(action,{area,count,seed});
      const result=valid?executeTool(ctx,action,{area,count,seed}):fail(ctx,"核对 action、area 和 count；仅 plant 必填 seed");
      if(valid)ctx.farmPreview?.after(result);
      const last=ctx.plan.actions.at(-1);
      const tiles=last?.args?.workTiles;
      const done=result.ok&&last?.type===action?Array.isArray(tiles)?tiles.length:Number(last?.args?.count??0):0;
      const remaining=valid?count-done:undefined;
      completed.push({action,area,seed,done,remaining,minutes:result.time_cost_minutes});
      if(!result.ok||remaining)return {...fail(ctx,String(result.error??"可处理格数不足"),String(result.hint??"仅补剩余部分")),
        completed,failedStep:completed.length,time_cost_minutes:ctx.plan.cursor-before,remaining_minutes:ctx.plan.remaining(),planned_until:ctx.plan.cursor};
    }
    return ok(ctx,{completed,time_cost_minutes:ctx.plan.cursor-before,remaining_minutes:ctx.plan.remaining(),planned_until:ctx.plan.cursor});
  }
  const capture = captureResources(ctx.world, ctx.bot, ctx.plan);
  const prevRouteWorld = activeRouteWorld;
  activeRouteWorld = ctx.world;
  let result: ToolResult | Promise<ToolResult>;
  const record = () => recordResources(ctx.world, ctx.bot, ctx.plan, capture);
  try {
    result = name === "see" ? toolSee(ctx, args, attachSceneImage)
      : name === "wardrobe" ? toolWardrobe(ctx, args, attachSceneImage)
      : name === "talk" ? toolTalk(ctx, args, npcLlm) : dispatchTool(ctx, name, args);
  } catch (error) {
    record();
    throw error;
  } finally {
    activeRouteWorld = prevRouteWorld;
  }
  const finish = (value: ToolResult): ToolResult => {
    record();
    if(value.ok && !ctx.chatOnly && ctx.bot.lastTvNoticeDay!==ctx.world.day &&
       ctx.plan.actions.slice(beforeIndex).some(a=>a.path?.some(point=>point.map==="house"))){
      const hint=tvNotice(ctx.world,ctx.bot);
      if(hint){ctx.bot.lastTvNoticeDay=ctx.world.day;value={...value,电视节目:hint};}
    }
    // The executor reports world time; look.time and planned_until describe the projected scene.
    return { ...value, now: { ...value.now, time: ctx.world.time }, time_cost_minutes: ctx.plan.cursor - before,
      planned_until: ctx.plan.cursor, remaining_minutes: ctx.plan.remaining() };
  };
  return result instanceof Promise ? result.then(finish, (error) => { record(); throw error; }) : finish(result);
}

function toolSee(
  ctx: ToolCtx,
  args: Record<string, unknown>,
  attachSceneImage?: (png: Buffer, caption?: string) => void,
): ToolResult {
  const { world, bot } = ctx;
  const realPose = renderPose(world, bot);
  const plannedPose = bot.position;
  const previewPlanned =
    ctx.plan.elapsed > 0 &&
    (plannedPose.map !== realPose.map ||
      plannedPose.x !== realPose.x ||
      plannedPose.y !== realPose.y ||
      ctx.plan.actions.some((a) => a.type === "go"));
  const targetPose = previewPlanned ? plannedPose : realPose;
  const map = targetPose.map;
  const plannedNote = previewPlanned
    ? `这是你计划前往的「${MAP_LABEL[map] ?? map}」当前布局图（预计 ${formatClock(ctx.plan.cursor)} 走到，届时人影与农活以实际到达为准，无需重复走）。`
    : undefined;
  const overview = (plannedNote ?? "") + describeSceneOverview(world, bot, targetPose);
  const rawMode = typeof args.mode === "string" ? args.mode.trim().toLowerCase() : "2d";
  if (rawMode !== "" && rawMode !== "2d" && rawMode !== "3d") {
    return fail(ctx, `不支持的视角模式「${String(args.mode)}」`, 'mode 只能是 "2d"（标注俯视图）或 "3d"（3D 实景图）');
  }
  const requestedMode = rawMode === "3d" ? "3d" : "2d";
  const expedition=expeditionView(world,bot);
  if(expedition){
    const {map,overview}=expedition;
    if(!attachSceneImage)return ok(ctx,{map,requestedMode,attachedImage:false,overview});
    attachSceneImage(expedition.render(requestedMode),"刚才 see 拍到的"+(requestedMode==="3d"?"当前房间 3D 实景":"个人探索图")+"。"+overview);
    return ok(ctx,{map,requestedMode,actualMode:requestedMode,attachedImage:true,fallbackTo2d:false,caption:overview});
  }
  if (!attachSceneImage) {
    return ok(ctx, { map, requestedMode, attachedImage: false, note: "当前模型未开启视觉看图，已提供文字概览", overview });
  }
  const snap = renderSceneSnapshot(world, bot, requestedMode, targetPose);
  if (snap.fallbackTo2d) {
    attachSceneImage(snap.png, `[回退提示] 刚才 see(mode="3d") 未命中 3D 缓存：${snap.warning}`);
    return ok(ctx, {
      map,
      requestedMode: "3d",
      actualMode: "2d_fallback",
      fallbackTo2d: true,
      warning: snap.warning,
      attachedImage: true,
      caption: overview,
    });
  }
  if (snap.actualMode === "3d") {
    attachSceneImage(snap.png, `刚才 see(mode="3d") 拍到的当前场景 3D 实景风景图。${overview}`);
  } else {
    attachSceneImage(snap.png);
  }
  return ok(ctx, {
    map,
    requestedMode,
    actualMode: snap.actualMode,
    fallbackTo2d: false,
    attachedImage: true,
    caption: overview,
  });
}

function ensureBotUnlockedWardrobe(bot: Bot): Set<string> {
  if (!bot.unlockedWardrobe) {
    bot.unlockedWardrobe = extractWardrobeKeys(bot.appearance);
  }
  return new Set(bot.unlockedWardrobe);
}

function toolWardrobe(
  ctx: ToolCtx,
  args: Record<string, unknown>,
  attachImage?: (png: Buffer, caption?: string) => void,
): ToolResult {
  const { bot } = ctx;
  const action = String(args.action ?? "list").toLowerCase();
  const isWardrobeWrite = ["wear", "save", "approve", "revise", "cancel"].includes(action);
  if (isWardrobeWrite && (ctx.chatOnly || bot.asleep)) {
    return fail(
      ctx,
      "当前处于边玩边聊或休息模式，衣柜仅允许只读操作（list、look、mirror、preview、orders）；正式换装或确认/返修委托请等正常行动轮次再进行",
    );
  }
  if (bot.allowAutonomousOutfit === false && (action === "wear" || action === "save")) {
    return fail(ctx, "此居民未开启自主换装；可查看或试穿，正式修改请由玩家在角色工坊完成");
  }
  const id=String(args.designId??"");
  if(action==="orders"){
    const o=bot.tailoring?.find(x=>x.state==="待审" && (!id || x.id===id));
    const image=o&&proofs.get(o);
    if(image)attachImage?.(Buffer.from(image,"base64"),"语花试样 "+o!.id+" 第 "+o!.version+" 版");
    return ok(ctx,{委托:status(bot),成衣:Object.entries(bot.garments??{}).map(([id,g])=>({id,name:g.name,slot:g.slot})),说明:"待审时传 designId，approve 扣费寄出、revise 写 text 返修、cancel 取消。",试样:image&&attachImage?"已附当前版本多角度试穿图":"仅数据校验，暂无试穿图"});
  }
  if(["approve","revise","cancel"].includes(action)){
    try{return ok(ctx,{结果:decide(ctx.world,bot,id,action,String(args.text??""))})}
    catch(e){return fail(ctx,(e as Error).message)}
  }
  if(id){
    if(!bot.garments || !Object.hasOwn(bot.garments,id))return fail(ctx,"请先到邮箱领取成衣");
    args={pattern:JSON.stringify(bot.garments[id])};
  }
  const owned = ensureBotUnlockedWardrobe(bot);
  if (action === "list") {
    return ok(ctx, {
      action: "list",
      语花:permissions.get(ctx.world)?.has(bot.id)?"克莱儿：想做新衣？来语花 visit design 吧。":"自主定制未授权",
      currentOutfit: describeAppearance(bot.appearance),
      unlockedClothingCount: owned.size,
      unlockedClothing: [...owned],
      categories: listWardrobeCategoriesSummary(),
      rules: "体型/脸型/眼型/瞳色/嘴型免费可调；已拥有服饰免费穿脱；单件未解锁服饰消耗任意 1 块织物（毛呢布/羽绒布）永久解锁；换整套预设消耗 5 块任意织物 + 150 G 打包解锁（含预设发型）；单独换发型请去「语花」找克莱儿（150 G）。支持先用 action='preview' 免费试穿预览，满意后再用 action='wear'（或 'save'）正式保存扣费。",
      hint: "用 wardrobe(action='look', category='presets'|'hair'|'top'|'bottom'|'shoes'|'headwear'|'accessories') 查看图鉴；先用 action='preview' 试穿，再用 action='wear' 或 'save' 保存。",
    });
  }
  if (action === "look") {
    const rawCat = String(args.category ?? "presets").trim().toLowerCase();
    if (!isWardrobeCategory(rawCat)) {
      return fail(ctx, `未知衣柜分类「${rawCat}」，可选：${WARDROBE_CATEGORIES.join("、")}`);
    }
    const sheet = renderWardrobeSheetPng(rawCat);
    if (attachImage) {
      attachImage(
        sheet.png,
        `这是衣柜「${CATEGORY_LABELS[rawCat]}」图鉴（来源：${sheet.source === "3d_mannequin" ? "3D灰模实拍" : "色卡目录"}），请结合画面选择编号并用 wardrobe(action='preview', ...) 试穿或 action='save' 保存。`,
      );
      return ok(ctx, {
        action: "look",
        category: rawCat,
        label: CATEGORY_LABELS[rawCat],
        source: sheet.source,
        attachedImage: true,
        currentOutfit: describeAppearance(bot.appearance),
        items: sheet.textSummary,
      });
    }
    return ok(ctx, {
      action: "look",
      category: rawCat,
      label: CATEGORY_LABELS[rawCat],
      attachedImage: false,
      note: "当前模型未开启视觉看图，已提供文字编号目录",
      currentOutfit: describeAppearance(bot.appearance),
      items: sheet.textSummary,
    });
  }
  if (action === "preview") {
    const applied = applyWardrobeChange(bot.appearance, args);
    if (!applied.ok) return fail(ctx, applied.error);
    const usedPreset = args.preset !== undefined;
    const evaluation = evaluateWardrobeCommit(bot, applied.next, usedPreset);
    // The cached portrait predates this dye/pattern; report the candidate colors instead.
    const mirror = args.pattern===undefined && args.topColor===undefined && args.bottomColor===undefined
      ? renderMirrorPortraitPng(bot.id, bot.name, applied.next) : null;
    if (attachImage && mirror) {
      attachImage(
        mirror.png,
        `这是试穿预览图（未保存、未扣费）：${applied.summary}。预计保存消耗：${evaluation.costLabel}。`,
      );
    }
    return ok(ctx, {
      action: "preview",
      saved: false,
      changed: applied.changed,
      previewOutfit: applied.summary,
      保存预计消耗: evaluation.costLabel,
      需要织物: evaluation.clothCost,
      需要金币: `${evaluation.goldCost} G`,
      当前背包织物: evaluation.haveCloth,
      当前金币: `${evaluation.haveGold} G`,
      可立即保存: evaluation.canAfford,
      ...(evaluation.reason ? { 提示: evaluation.reason } : { 提示: "预览不消耗材料，确认满意请传相同参数并将 action 改为 'save' 或 'wear' 保存" }),
      ...(attachImage && mirror ? { attachedImage: true } : {}),
    });
  }
  if (action === "wear" || action === "save") {
    const applied = applyWardrobeChange(bot.appearance, args);
    if (!applied.ok) return fail(ctx, applied.error);
    const usedPreset = args.preset !== undefined;
    const committed = commitWardrobeAppearance(bot, applied.next, usedPreset);
    if (!committed.ok) {
      return fail(ctx, committed.error, "可先用 wardrobe(action='preview', ...) 免费试穿，或在玛茜牧场每日限购 1 块织物 / 语花找克莱儿理发");
    }
    bot.persona.gender = genderFromAppearance(bot.appearance);
    return ok(ctx, {
      action: "save",
      saved: true,
      changed: applied.changed,
      ...(committed.clothUsed.length ? { 消耗织物: committed.clothUsed.join("、") } : {}),
      ...(committed.goldSpent > 0 ? { 消耗金币: `${committed.goldSpent} G` } : {}),
      ...(committed.unlockedNow.length ? { 永久解锁服饰: committed.unlockedNow } : {}),
      镜前反馈: WARDROBE_EQUIP_FEEDBACK,
      currentOutfit: describeAppearance(bot.appearance),
    });
  }
  if (action === "mirror") {
    const mirror = renderMirrorPortraitPng(ctx.bot.id, ctx.bot.name, ctx.bot.appearance);
    if (attachImage) {
      attachImage(
        mirror.png,
        `这是你此刻镜前的外观预览图（来源：${mirror.source === "3d_portrait" ? "3D正反全身实拍" : "穿搭卡片"}），请结合画面确认或继续调整穿搭。`,
      );
      return ok(ctx, {
        action: "mirror",
        source: mirror.source,
        attachedImage: true,
        currentOutfit: mirror.summary,
      });
    }
    return ok(ctx, {
      action: "mirror",
      attachedImage: false,
      note: "当前模型未开启视觉看图，已提供当前穿搭文字描述",
      currentOutfit: mirror.summary,
    });
  }
  return fail(ctx, `未知衣柜操作「${action}」，可选：list、look、mirror、preview、wear、save、orders、approve、revise、cancel`);
}

function dispatchTool(ctx: ToolCtx, name: string, args: Record<string, unknown>): ToolResult {
  switch (name) {
    case "look":
      return toolLook(ctx, args);
    case "search_memory": {
      const result = searchMemory(ctx.bot, args);
      return result.ok ? ok(ctx, result) : fail(ctx, result.error);
    }
    case "expand_memory": {
      const result = expandMemory(ctx.bot, args.id);
      return result.ok ? ok(ctx, result) : fail(ctx, result.error);
    }
    case "go":
      return toolGo(ctx, args);
    case "till":
      return toolTill(ctx, args);
    case "plant":
      return toolPlant(ctx, args);
    case "water":
      return toolWater(ctx, args);
    case "harvest":
      return toolHarvest(ctx, args);
    case "fish":
      return toolFish(ctx, args);
    case "forage":
    case "mine":
      if(name==="mine"&&args.zone!==undefined){
        if(!ctx.world.townLife.shallow||args.zone!=="shallow")return fail(ctx,"请用 mine(zone=shallow) 查询矿区路线");
        return shallowTrip(ctx,args);
      }
      return toolGather(ctx, name, args);
    case "shop":
      return toolShop(ctx, args);
    case "visit":
      return toolVisit(ctx, args);
    case "eat":
      if(args.channel!==undefined || args.episode!==undefined){
        if(typeof args.item!=="string" || !args.item.trim())return fail(ctx,"边吃边看需要指定背包食物");
        if(args.channel!==undefined && args.episode!==undefined)return fail(ctx,"直播频道和回放节目只选一个");
        return watchTV(ctx,{action:args.episode!==undefined?"replay":"watch",channel:args.channel,
          episode:args.episode,food:args.item,minutes:args.minutes});
      }
      return toolEat(ctx, args);
    case "store":
      return toolStore(ctx, args);
    case "take":
      return toolTake(ctx, args);
    case "ship":
      return toolShip(ctx, args);
    case "leisure": {
      const { bot, plan } = ctx;
      if (ctx.chatOnly || bot.asleep) return fail(ctx, "现在不能安排独处活动");
      const activity = typeof args.activity === "string" ? args.activity.trim() : "";
      const allowed = new Set(["看海","看日落","晒太阳","听雨","散步","看星星","发呆","翻书","窗边小坐"]);
      if (!allowed.has(activity)) return fail(ctx, "请选择一个可识别的独处活动");
      const minutes = args.minutes === undefined ? 30 : args.minutes;
      if(typeof minutes!=="number" || !Number.isInteger(minutes) || minutes<10 || minutes>120)
        return fail(ctx,"休闲时长请填10至120之间的整数分钟");
      const {map,x,y}=bot.position;
      const hour=(plan.cursor%1440)/60;
      const sky=ctx.world.weather.type;
      const indoors=map==="house" || map.startsWith("in_");
      if(map==="mine" || plan.actions.some(a=>a.type==="sleep")) return fail(ctx,"请先离开矿洞或等睡醒再安排");
      if(activity==="看海" && map!=="beach") return fail(ctx,"先用 go 前往海滩，再看海。");
      if(["听雨","窗边小坐"].includes(activity) && map!=="house") return fail(ctx,"先回农舍，再到窗边坐坐。");
      if(activity==="听雨" && sky!=="rain" && sky!=="storm") return fail(ctx,"没有下雨，可以改为窗边小坐。");
      if(indoors && ["晒太阳","看星星","散步","看日落"].includes(activity)) return fail(ctx,"请先到室外。");
      if(activity==="看星星" && (hour<19 || sky!=="sunny")) return fail(ctx,"晴夜19点后再观星。");
      if(activity==="晒太阳" && (hour>=17 || sky!=="sunny")) return fail(ctx,"晴天17点前才适合晒太阳。");
      if(activity==="看日落" && hour<17) return fail(ctx,"17点后再来等日落吧。");
      const late=activity==="看日落" && hour>=19;
      const gathering=ctx.world.townLife.sharedActivities?.find(a=>a.id===args.activity_id);
      if(args.activity_id!==undefined){
        if(!gathering || gathering.kind!=="gathering" || !gathering.participants.includes(bot.id) ||
          !["scheduled","active","completed"].includes(gathering.status))
          return fail(ctx,"请使用自己已排期的小聚编号；想独处可省略 activity_id。");
        if(plan.cursor<gathering.startsAt || plan.cursor>=gathering.endsAt)
          return fail(ctx,"不在约定时间内，可以等候或独自休闲。");
        if(!withinWalkingSteps(bot.position,gathering.position,3))
          return fail(ctx,"先用 go(activity_id) 到约定地点。");
      }
      let approach: Walk | undefined;
      if(activity==="听雨" || activity==="窗边小坐"){
        const occupied=occupiedCellsOnMap(ctx.world,map,plan.cursor,bot.id);
        // 农舍西窗、卧室北窗和厨房北窗前的空格。
        const seats:Position[]=[[1,3],[2,4],[12,2],[12,1],[3,2],[4,2]].map(([x,y])=>({map,x,y}));
        approach=seats.filter(p=>!occupied.has(p.x+","+p.y) &&
          (!gathering || withinWalkingSteps(p,gathering.position,3)))
          .map(p=>prepareWalk(bot.position,p,ctx.world)).filter((w):w is Walk=>!!w)
          .sort((a,b)=>a.minutes-b.minutes)[0];
        if(!approach)return fail(ctx,"附近的窗边没有空位，稍后再来吧。");
        if(gathering && plan.cursor+approach.minutes>=gathering.endsAt)
          return fail(ctx,"走到窗边时小聚就结束了，可以另约时间。");
      }
      const total=minutes+(approach?.minutes??0);
      if(ctx.agenda && gathering)ctx.agenda.attending=gathering.id;
      const warning=agendaWarning(ctx,total,approach?.path.at(-1)??bot.position);
      if(warning)return warning;
      if (!plan.hasBudget(total)) return fail(ctx, "今天剩余时间不够安排这段独处活动");
      let path: Position[]|undefined;
      if(activity==="散步"){
        for(const [dx,dy] of [[4,0],[0,4],[-4,0],[0,-4],[2,0],[-2,0]] as const){
          const walk=prepareWalk(bot.position,{map,x:x+dx,y:y+dy},ctx.world);
          if(!walk || walk.path.length<2 || walk.minutes*2>minutes || walk.path.some(p=>p.map!==map))continue;
          path=[...walk.path,...walk.path.slice(0,-1).reverse()];
          break;
        }
        if(!path)return fail(ctx,"附近没有合适的往返小路，换个地方或多留几分钟。");
      }
      const label=late?"看夜景":activity;
      if(approach)commitWalk(ctx,approach,"窗边","走到窗边");
      const action = plan.push({ type: "leisure", target: late?"发呆":activity, minutes, path, desc: label+" · "+minutes+"分钟" });
      if(gathering) action.args={gatheringId:gathering.id,revision:gathering.revision,label,...(path?{walkMinutes:minutes}:{})};
      action.position = { ...bot.position };
      return ok(ctx, { 已安排: label, 时长: minutes, 结束:formatClock(plan.cursor) });
    }
    case "nap": {
      const { bot, plan } = ctx;
      if (ctx.chatOnly || bot.asleep || plan.actions.some(a => a.type === "sleep" && !a.interrupted))
        return fail(ctx, "现在不能安排小憩");
      if (plan.cursor >= 18 * 60 || !plan.hasBudget(45)) return fail(ctx, "小憩需要白天留出45分钟，晚了可以直接就寝");
      if (bot.energy >= 100) return fail(ctx, "现在精力充沛，不需要小憩");
      if (bot.position.map === "mine") return fail(ctx, "矿洞里不适合睡觉，先出去吧");
      const map = bot.position.map;
      if (isInteriorMap(map) && INTERIORS[map].theme !== "farmhouse")
        return fail(ctx, "这里不方便小憩，先出门或回家吧");
      if (map === "town") {
        const walk = TOWN_BLUEPRINT.props.filter(p => p.type === "bench")
          .flatMap(p => [[0,1],[0,-1],[1,0],[-1,0]].map(([dx,dy]): Position => ({map, x:p.x+dx, y:p.y+dy})))
          .filter(p => isWalkableCell(p))
          .map(p => prepareWalk(bot.position, p, ctx.world))
          .filter((w): w is Walk => !!w).sort((a,b) => a.minutes-b.minutes)[0];
        if (!walk || !plan.hasBudget(walk.minutes + 45) || plan.cursor + walk.minutes >= 1080)
          return fail(ctx, "来不及走到长椅旁小憩了");
        const warning = agendaWarning(ctx, walk.minutes + 45, walk.path.at(-1)!);
        if (warning) return warning;
        commitWalk(ctx, walk, "bench", "走到长椅旁");
      }
      const desc = map === "town" ? "在长椅旁歇脚" : isInteriorMap(map) ? "小憩片刻" : "坐下歇脚";
      const gain = Math.min(15, 100 - bot.energy);
      const rest = plan.push({ type: "idle", minutes: 45, desc, target: "nap" });
      rest.position = { ...bot.position };
      bot.energy += gain;
      return ok(ctx, { 小憩: desc + "（45分钟）", 恢复体力: gain, 醒来: formatClock(plan.cursor) });
    }
    case "sleep":
      return toolSleep(ctx);
    case "craft":
      return toolCraft(ctx, args);
    case "reflect_self":
      return { time_cost_minutes: 0, now: ctx.world.snapshot(ctx.bot), ...reflectSelf(ctx.bot,ctx.world.day,ctx.world.time,args) };
    case "reflect_relationship":
      return { time_cost_minutes: 0, now: ctx.world.snapshot(ctx.bot), ...reflectResidentRelationship(ctx.world, ctx.bot, args) };
    case "watch_tv": return watchTV(ctx,args);
    case "joint_plan": {
      if(ctx.chatOnly) return fail(ctx,"请在生活决策时协调共同计划");
      if(ctx.plan.elapsed && args.action!=="list" && args.action!=="finish")return fail(ctx,"请在下一轮行动前协商，已经排定的动作不追溯记功");
      return {time_cost_minutes:0,now:ctx.world.snapshot(ctx.bot),...commandJointPlan(ctx.world,ctx.bot,args)};
    }
    case "shared_activity": {
      if (args.action !== "list" && ctx.plan.cursor !== ctx.world.time) {
        const last = ctx.plan.actions.at(-1);
        if (!last || last.type === "sleep") return fail(ctx, "请在清醒的动作结束时协商");
        (last.afterSocial ??= []).push(structuredClone(args));
        return ok(ctx, { 已安排协商: last.until, 提醒: "届时才发送，尚未确认。请勿重复提交" });
      }
      return { time_cost_minutes: 0, now: ctx.world.snapshot(ctx.bot), ...commandSharedActivity(ctx.world, ctx.bot, args) };
    }
    case "complete_commitment":
      return toolCompleteCommitment(ctx, args);
    case "give":
      return toolGive(ctx, args);
    case "reply_user":
      return toolReplyUser(ctx, args);
    case "read_note": {
      const result = readNote(ctx.bot, args.title);
      if (!result.ok) return fail(ctx, result.error, result.nearTitles?.length ? `相近笔记：${result.nearTitles.join("、")}` : "可不传 title 先查目录");
      if (result.mode === "page") {
        pushTodayLore(
          ctx.bot,
          ctx.plan.cursor,
          `note:${result.note.title.toLowerCase()}`,
          `笔记·${result.note.title}`,
          result.note.content,
        );
      }
      return ok(ctx, result);
    }
    case "resolve_intent": {
      if (ctx.chatOnly || !["finish", "drop"].includes(String(args.action)) || typeof args.id !== "string")
        return fail(ctx, "请在生活决策中指定待办 id 和 finish 或 drop");
      const intents = ctx.world.townLife.socialIntents ?? [];
      const index = intents.findIndex(i => i.botId === ctx.bot.id && i.id === args.id);
      if (index < 0) return fail(ctx, "没有这条待办");
      intents.splice(index, 1);
      return ok(ctx, { resolved: args.action });
    }
    case "personal_goal": {
      const {bot,world}=ctx;
      const old=bot.personalGoal;
      if (ctx.chatOnly) return fail(ctx,"生活决策时再调整目标");
      if (args.action==="start" && old) return fail(ctx,"已有目标，请更新或先结束");
      if (args.action!=="start" && !old) return fail(ctx,"目前没有个人目标");
      if (old && (args.action==="finish" || args.action==="drop")) {
        remember(bot,world.time,(args.action==="finish"?"完成":"放下")+"个人目标："+old.title,8);
        delete bot.personalGoal;
        return ok(ctx,{已结束:old.title});
      }
      if (args.action!=="start" && args.action!=="update") return fail(ctx,"未知目标操作");
      const title=cleanLine(args.title ?? old?.title,60);
      const next=cleanLine(args.next,120);
      if (!title || !next) return fail(ctx,"请填写目标（60字内）和下一步（120字内）");
      bot.personalGoal={title,next,startedDay:old?.startedDay ?? world.day,updatedDay:world.day};
      remember(bot,world.time,"个人目标："+title+"，下一步："+next,6);
      return ok(ctx,{个人目标:bot.personalGoal});
    }
    case "write_note": {
      const result = upsertNote(ctx.bot, ctx.world.day, {
        title: args.title,
        content: args.content,
        keywords: args.keywords,
        summary: args.summary,
      });
      if (!result.ok) return fail(ctx, result.error);
      pushTodayLore(
        ctx.bot,
        ctx.plan.cursor,
        `note:${result.note.title.toLowerCase()}`,
        `笔记·${result.note.title}`,
        result.note.content,
      );
      return ok(ctx, {
        已保存: result.note.title,
        操作: result.created ? "新建笔记" : "更新笔记",
        关键词: result.note.keywords,
        摘要: result.note.summary,
      });
    }
    default:
      return fail(ctx, `没有叫「${name}」的工具`, "可用的工具在外面的列表里");
  }
}

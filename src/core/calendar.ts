import { cheapestSeedPrice, crops } from "../data/game-data.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { MINUTES_PER_DAY } from "../types.ts";
import type { FestivalParticipation, Item, ItemKind, NpcPlace, NpcScheduleSlot, Position, Season } from "../types.ts";
import {
  DAYS_PER_SEASON,
  WEEKDAY_LABELS,
  dayOfSeason,
  formatClock,
  isWeekend,
  periodForDay,
  seasonForDay,
  weekdayForDay,
  weekdayLabel,
} from "./time.ts";

// ============================================================
// 星期循环（店铺错峰休息 + 周末广场集市）与四季小镇节日
// ============================================================

export interface ShopClosureRule {
  shopId: string;
  name: string;
  closedWeekday: number; // 1=周一 … 7=周日
  reason: string;
}

export const SHOP_CLOSURE_RULES: readonly ShopClosureRule[] = [
  { shopId: "shop_flower", name: "语花", closedWeekday: 2, reason: "整理温室花苗" },
  { shopId: "shop_blacksmith", name: "白石铁艺", closedWeekday: 3, reason: "检修熔炉与进山选矿" },
  { shopId: "shop_carpenter", name: "木木木匠铺", closedWeekday: 4, reason: "进山采木与备料" },
  { shopId: "shop_clinic", name: "温蒂诊所", closedWeekday: 6, reason: "整理草药与外访巡诊" },
  { shopId: "shop_general", name: "麦金百货", closedWeekday: 7, reason: "周日休整与盘点库存" },
];

export interface ShopClosedInfo {
  shopId: string;
  name: string;
  weekday: number;
  weekdayLabel: string;
  nextOpenWeekdayLabel: string;
  reason: string;
}

export function shopClosedInfo(shopId: string, day: number): ShopClosedInfo | undefined {
  const rule = SHOP_CLOSURE_RULES.find((entry) => entry.shopId === shopId);
  if (!rule) return undefined;
  const weekday = weekdayForDay(day);
  if (weekday !== rule.closedWeekday) return undefined;
  const nextWd = (weekday % 7) + 1;
  return {
    shopId: rule.shopId,
    name: rule.name,
    weekday,
    weekdayLabel: WEEKDAY_LABELS[weekday]!,
    nextOpenWeekdayLabel: WEEKDAY_LABELS[nextWd]!,
    reason: rule.reason,
  };
}

export function isShopOpen(shopId: string, day: number): boolean {
  return shopClosedInfo(shopId, day) === undefined;
}

export function closedShopsForDay(day: number): ShopClosedInfo[] {
  return SHOP_CLOSURE_RULES.flatMap((rule) => {
    const info = shopClosedInfo(rule.shopId, day);
    return info ? [info] : [];
  });
}

// ---------- 周末广场集市 ----------

export const WEEKEND_MARKET_HOURS = { from: 9 * 60, to: 17 * 60 } as const;
export const WEEKEND_MARKET_POS: Position = { map: "town", x: 31, y: 24 };
export const WEEKEND_MARKET_SELL_BONUS = 1.15;
export const WEEKEND_MARKET_ALIASES = new Set([
  "周末集市",
  "广场集市",
  "周末广场集市",
  "海湾镇广场周末集市",
  "海湾镇周末集市",
  "集市",
  "plaza_market",
  "weekend_market",
]);

export function isWeekendMarketOpen(day: number, minuteInDay: number): boolean {
  return isWeekend(day) && minuteInDay >= WEEKEND_MARKET_HOURS.from && minuteInDay < WEEKEND_MARKET_HOURS.to;
}

export interface MarketDealItem {
  id: string;
  name: string;
  kind: ItemKind;
  price: number;
  originalPrice?: number;
  tag: string;
  aliases?: readonly string[];
}

export function weekendMarketDeals(day: number, season: Season): MarketDealItem[] {
  const weekIdx = Math.max(0, periodForDay(day, 7).number - 1);
  const seasonalCrops = crops()
    .filter((crop) => crop.seasons.includes(season))
    .sort((a, b) => cheapestSeedPrice(b) - cheapestSeedPrice(a));
  const featuredCrop = seasonalCrops[weekIdx % seasonalCrops.length]!;
  const seedBase = cheapestSeedPrice(featuredCrop);
  const seedDealPrice = Math.max(1, Math.round(seedBase * 0.8));

  const baitId = weekIdx % 2 === 0 ? "bait_sea_lure" : "bait_worm";
  const baitEntry = catalogItem(baitId)!;
  const baitPrice = Math.max(1, Math.round((baitEntry.buyPrice ?? 10) * 0.8));

  const flowerIds = ["chamomile_tea", "flower_bouquet", "dried_flowers"] as const;
  const flowerEntry = catalogItem(flowerIds[weekIdx % flowerIds.length]!)!;
  const flowerPrice = Math.max(1, Math.round((flowerEntry.buyPrice ?? 40) * 0.8));

  const extraSpecs = [
    { id: "salt_croissant", base: 28, tag: "集市烘焙特惠" },
    { id: "berry_scone", base: 36, tag: "集市烘焙特惠" },
    { id: "copper_ore", base: 48, tag: "山谷矿商特供" },
    { id: "iron_ore", base: 72, tag: "山谷矿商特供" },
  ] as const;
  const extraSpec = extraSpecs[weekIdx % extraSpecs.length]!;
  const extraEntry = catalogItem(extraSpec.id)!;
  const extraPrice = extraEntry.buyPrice !== undefined
    ? Math.max(1, Math.round(extraEntry.buyPrice * 0.8))
    : Math.max(1, Math.round(extraSpec.base * 0.8));

  return [
    {
      id: featuredCrop.id,
      name: featuredCrop.seedName,
      kind: "seed",
      price: seedDealPrice,
      originalPrice: seedBase,
      tag: "集市8折良种",
      aliases: [featuredCrop.name, featuredCrop.seedName],
    },
    {
      id: baitEntry.id,
      name: baitEntry.name,
      kind: baitEntry.kind,
      price: baitPrice,
      ...(baitEntry.buyPrice !== undefined ? { originalPrice: baitEntry.buyPrice } : {}),
      tag: "集市8折渔具",
      aliases: baitEntry.aliases,
    },
    {
      id: flowerEntry.id,
      name: flowerEntry.name,
      kind: flowerEntry.kind,
      price: flowerPrice,
      ...(flowerEntry.buyPrice !== undefined ? { originalPrice: flowerEntry.buyPrice } : {}),
      tag: "集市8折花礼",
      aliases: flowerEntry.aliases,
    },
    {
      id: extraEntry.id,
      name: extraEntry.name,
      kind: extraEntry.kind,
      price: extraPrice,
      ...(extraEntry.buyPrice !== undefined ? { originalPrice: extraEntry.buyPrice } : {}),
      tag: extraSpec.tag,
      aliases: extraEntry.aliases,
    },
  ];
}

export function weekendMarketSellPrice(item: Item, basePrice: number): number {
  if (item.kind === "crop" || item.kind === "fish" || item.kind === "food") {
    return Math.ceil(basePrice * WEEKEND_MARKET_SELL_BONUS);
  }
  return basePrice;
}

// ---------- 四季小镇节日（每季第 14 天周日） ----------

export type FestivalId = "spring_tea" | "summer_bonfire" | "autumn_harvest" | "winter_hearth";

export interface FestivalDef {
  id: FestivalId;
  season: Season;
  dayInSeason: number;
  name: string;
  aliases: readonly string[];
  theme: string;
  from: number;
  to: number;
  placeName: string;
  position: Position;
  npcPlace: NpcPlace;
  npcActivity: string;
  attendRewards: {
    energy: number;
    hunger: number;
    hp: number;
    friendshipBonus: number;
    giftItemId: string;
    desc: string;
  };
  acceptedKinds: readonly ItemKind[];
  acceptedHint: string;
  isHarvestContest?: boolean;
  stallItems: ReadonlyArray<{ id: string; price: number; tag: string }>;
}

export const SEASONAL_FESTIVALS: readonly FestivalDef[] = [
  {
    id: "spring_tea",
    season: "spring",
    dayInSeason: 14,
    name: "春日茶会",
    aliases: ["spring_tea", "春日茶会", "茶会"],
    theme: "花茶与春日烘焙分享",
    from: 10 * 60,
    to: 18 * 60,
    placeName: "海湾镇广场",
    position: { map: "town", x: 31, y: 24 },
    npcPlace: { map: "town", place: "plaza_fountain" },
    npcActivity: "参加春日茶会",
    attendRewards: {
      energy: 25,
      hunger: 25,
      hp: 0,
      friendshipBonus: 5,
      giftItemId: "chamomile_tea",
      desc: "品尝花茶点心并与镇民围桌闲聊",
    },
    acceptedKinds: ["crop", "forage", "food", "fish"],
    acceptedHint: "作物、鲜花/采集物、烘焙料理或鱼获",
    stallItems: [
      { id: "flower_bouquet", price: 32, tag: "茶会花礼特惠" },
      { id: "chamomile_tea", price: 26, tag: "茶会现泡热饮" },
      { id: "strawberry_tart", price: 48, tag: "茶会限定甜点" },
    ],
  },
  {
    id: "summer_bonfire",
    season: "summer",
    dayInSeason: 14,
    name: "夏日海滩篝火",
    aliases: ["summer_bonfire", "夏日海滩篝火", "海滩篝火", "篝火晚会"],
    theme: "海风烤鱼与夏夜篝火",
    from: 17 * 60,
    to: 21 * 60 + 30,
    placeName: "海滩栈桥篝火点",
    position: { map: "beach", x: 32, y: 24 },
    npcPlace: { map: "beach", place: "sea_pier" },
    npcActivity: "参加夏日海滩篝火",
    attendRewards: {
      energy: 25,
      hunger: 30,
      hp: 0,
      friendshipBonus: 5,
      giftItemId: "grilled_silverside",
      desc: "围在海滩篝火旁享用烤鱼与麦芽饮",
    },
    acceptedKinds: ["fish", "crop", "food", "forage"],
    acceptedHint: "海鱼、夏作物、熟食或采集物",
    stallItems: [
      { id: "roast_sea_bream", price: 56, tag: "篝火现烤" },
      { id: "bait_sea_lure", price: 14, tag: "夏夜渔具特惠" },
      { id: "malt_drink", price: 20, tag: "篝火冰镇饮品" },
    ],
  },
  {
    id: "autumn_harvest",
    season: "autumn",
    dayInSeason: 14,
    name: "秋日丰收展",
    aliases: ["autumn_harvest", "秋日丰收展", "丰收展", "丰收节"],
    theme: "作物与手工加工品评比",
    from: 10 * 60,
    to: 18 * 60,
    placeName: "海湾镇广场",
    position: { map: "town", x: 31, y: 24 },
    npcPlace: { map: "town", place: "plaza_fountain" },
    npcActivity: "逛秋日丰收展",
    attendRewards: {
      energy: 20,
      hunger: 30,
      hp: 0,
      friendshipBonus: 5,
      giftItemId: "pumpkin_pie",
      desc: "巡览丰收长桌、品尝南瓜派并交流农事手艺",
    },
    acceptedKinds: ["crop", "food", "fish", "forage"],
    acceptedHint: "农作物、果酱/腌菜/风干/自制料理或鱼获（按售价评金穗/银穗奖）",
    isHarvestContest: true,
    stallItems: [
      { id: "fruit_jam", price: 105, tag: "丰收展匠心果酱" },
      { id: "pickled_veggie", price: 88, tag: "丰收展腌菜罐" },
      { id: "pumpkin_pie", price: 44, tag: "丰收展时令派" },
    ],
  },
  {
    id: "winter_hearth",
    season: "winter",
    dayInSeason: 14,
    name: "冬日暖炉节",
    aliases: ["winter_hearth", "冬日暖炉节", "暖炉节"],
    theme: "暖炉热汤与冬日互赠",
    from: 10 * 60,
    to: 18 * 60,
    placeName: "海湾镇广场",
    position: { map: "town", x: 31, y: 24 },
    npcPlace: { map: "town", place: "plaza_fountain" },
    npcActivity: "参加冬日暖炉节",
    attendRewards: {
      energy: 30,
      hunger: 30,
      hp: 20,
      friendshipBonus: 6,
      giftItemId: "seafood_chowder",
      desc: "围炉喝海鲜浓汤驱散冬寒并互赠问候",
    },
    acceptedKinds: ["material", "food", "forage", "crop", "fish"],
    acceptedHint: "木材/暖冬热食/干花花茶/冬作物或鱼获",
    stallItems: [
      { id: "herb_tea", price: 24, tag: "暖炉热茶" },
      { id: "seafood_chowder", price: 46, tag: "暖炉浓汤" },
      { id: "dried_flowers", price: 44, tag: "冬日干花礼" },
    ],
  },
];

const GENERIC_FESTIVAL_ALIASES = new Set(["节日", "庆典", "小镇节日", "节庆", "festival"]);

export function festivalForDay(day: number, initialSeason: Season = "spring"): FestivalDef | undefined {
  const season = seasonForDay(day, initialSeason);
  const d = dayOfSeason(day);
  return SEASONAL_FESTIVALS.find((f) => f.season === season && f.dayInSeason === d);
}

export function isFestivalActive(day: number, minuteInDay: number, initialSeason: Season = "spring"): FestivalDef | undefined {
  const fest = festivalForDay(day, initialSeason);
  if (!fest) return undefined;
  return minuteInDay >= fest.from && minuteInDay < fest.to ? fest : undefined;
}

export function findFestivalByQuery(query: string): FestivalDef | undefined {
  const key = query.trim().toLowerCase();
  if (!key) return undefined;
  return SEASONAL_FESTIVALS.find((f) => f.aliases.some((alias) => alias.toLowerCase() === key));
}

export function isGenericFestivalQuery(query: string): boolean {
  return GENERIC_FESTIVAL_ALIASES.has(query.trim().toLowerCase());
}

export function festivalStallDeals(fest: FestivalDef): MarketDealItem[] {
  return fest.stallItems.flatMap((spec) => {
    const entry = catalogItem(spec.id);
    if (!entry) return [];
    return [{
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      price: spec.price,
      ...(entry.buyPrice !== undefined ? { originalPrice: entry.buyPrice } : {}),
      tag: spec.tag,
      aliases: entry.aliases,
    }];
  });
}

export function upcomingFestival(day: number, maxDays = 3, initialSeason: Season = "spring"): { festival: FestivalDef; daysUntil: number } | undefined {
  for (let delta = 1; delta <= maxDays; delta++) {
    const fest = festivalForDay(day + delta, initialSeason);
    if (fest) return { festival: fest, daysUntil: delta };
  }
  return undefined;
}

export function festivalParticipationKey(day: number, festivalId: FestivalId): string {
  return `day:${day}:${festivalId}`;
}

export function getFestivalParticipation(
  store: Record<string, FestivalParticipation> | undefined,
  day: number,
  festivalId: FestivalId,
): FestivalParticipation {
  const key = festivalParticipationKey(day, festivalId);
  return store?.[key] ?? { attended: [], contributed: [] };
}

export function ensureFestivalParticipation(
  store: Record<string, FestivalParticipation>,
  day: number,
  festivalId: FestivalId,
): FestivalParticipation {
  const key = festivalParticipationKey(day, festivalId);
  return (store[key] ??= { attended: [], contributed: [] });
}

export function festivalGiftItem(giftItemId: string): Item | undefined {
  const entry = catalogItem(giftItemId);
  return entry ? itemStack(entry, 1) : undefined;
}

export function judgeHarvestExhibit(item: Item, sellPrice: number): {
  tierName: string;
  prizeGold: number;
  friendshipBonus: number;
} {
  if (sellPrice >= 80) {
    return { tierName: `金穗奖（${item.name}）`, prizeGold: 150, friendshipBonus: 8 };
  }
  if (sellPrice >= 35) {
    return { tierName: `银穗奖（${item.name}）`, prizeGold: 90, friendshipBonus: 5 };
  }
  return { tierName: `丰收参与奖（${item.name}）`, prizeGold: 40, friendshipBonus: 3 };
}

// ---------- NPC 节庆与周末日程覆盖 ----------

const WEEKEND_PLAZA_VISITORS = new Set(["npc_01", "npc_04", "npc_06", "npc_11", "npc_12"]);

export function festivalNpcSlotOverride(npcId: string, day: number, initialSeason: Season = "spring"): NpcScheduleSlot | undefined {
  const fest = festivalForDay(day, initialSeason);
  if (fest) {
    return {
      ...fest.npcPlace,
      from: fest.from,
      to: fest.to,
      activity: fest.npcActivity,
    };
  }
  if (isWeekend(day) && WEEKEND_PLAZA_VISITORS.has(npcId)) {
    return {
      map: "town",
      place: "plaza_fountain",
      from: 10 * 60,
      to: 15 * 60,
      activity: "逛周末广场集市",
    };
  }
  return undefined;
}

// ---------- 日历聚合快照（供 look / export-state / 前端 HUD 共用） ----------

export interface CalendarSnapshot {
  day: number;
  season: Season;
  dayOfSeason: number;
  weekday: number;
  weekdayLabel: string;
  isWeekend: boolean;
  closedShops: Array<{ shopId: string; name: string; reason: string }>;
  weekendMarket: {
    openToday: boolean;
    activeNow: boolean;
    hours: string;
    place: string;
    sellBonusPct: number;
  };
  festival: {
    id: FestivalId;
    name: string;
    theme: string;
    activeNow: boolean;
    hours: string;
    place: string;
    map: Position["map"];
  } | null;
  upcomingFestival: {
    id: FestivalId;
    name: string;
    daysUntil: number;
    dayOfSeason: number;
    hours: string;
    place: string;
  } | null;
}

export function calendarSnapshot(day: number, time: number, initialSeason: Season = "spring"): CalendarSnapshot {
  const minuteInDay = ((Math.floor(time) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const fest = festivalForDay(day, initialSeason);
  const upcoming = fest ? undefined : upcomingFestival(day, 3, initialSeason);
  const weekend = isWeekend(day);
  return {
    day,
    season: seasonForDay(day, initialSeason),
    dayOfSeason: dayOfSeason(day),
    weekday: weekdayForDay(day),
    weekdayLabel: weekdayLabel(day),
    isWeekend: weekend,
    closedShops: closedShopsForDay(day).map(({ shopId, name, reason }) => ({ shopId, name, reason })),
    weekendMarket: {
      openToday: weekend,
      activeNow: isWeekendMarketOpen(day, minuteInDay),
      hours: `${formatClock(WEEKEND_MARKET_HOURS.from)}–${formatClock(WEEKEND_MARKET_HOURS.to)}`,
      place: "海湾镇广场",
      sellBonusPct: Math.round((WEEKEND_MARKET_SELL_BONUS - 1) * 100),
    },
    festival: fest
      ? {
          id: fest.id,
          name: fest.name,
          theme: fest.theme,
          activeNow: isFestivalActive(day, minuteInDay, initialSeason) !== undefined,
          hours: `${formatClock(fest.from)}–${formatClock(fest.to)}`,
          place: fest.placeName,
          map: fest.position.map,
        }
      : null,
    upcomingFestival: upcoming
      ? {
          id: upcoming.festival.id,
          name: upcoming.festival.name,
          daysUntil: upcoming.daysUntil,
          dayOfSeason: upcoming.festival.dayInSeason,
          hours: `${formatClock(upcoming.festival.from)}–${formatClock(upcoming.festival.to)}`,
          place: upcoming.festival.placeName,
        }
      : null,
  };
}

export function calendarSeasonLabel(season: Season): string {
  const map: Record<Season, string> = { spring: "春", summer: "夏", autumn: "秋", winter: "冬" };
  return map[season];
}

export function festivalDayCountForSeason(): number {
  return DAYS_PER_SEASON;
}

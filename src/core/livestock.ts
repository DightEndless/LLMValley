import { trained, extra } from "./talent-effects.ts";
import { randomUUID } from "node:crypto";
import {
  FARM_BUILDINGS,
  FARM_EXITS,
  FARM_H,
  FARM_HOUSE_DOOR,
  FARM_POND,
  FARM_W,
  TREES,
  isFarmPublicRoad,
} from "../data/farm-map.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { COTTAGES } from "../data/town-life.ts";
import type { AnimalHousingKind, AnimalKind, Bot, FarmAnimal, FarmLivestockBuilding, Item, Position, World } from "../types.ts";
import { recordCompendiumDiscovery } from "./compendium.ts";
import { FARM_GREENHOUSE_BUILDING, FARM_GREENHOUSE_POS } from "./greenhouse.ts";
import { addItemsToBag } from "./inventory.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 畜牧系统 —— 鸡舍 / 牛棚、动态健康值超频、四大禽畜与冷鲜肉品台屠宰
// ============================================================

export const COOP_CAPACITY = 4;
export const BARN_CAPACITY = 4;
export const COOP_CAPACITIES = [2, 4, 8, 12] as const;
export const BARN_CAPACITIES = [1, 4, 8, 12] as const;
export const ANIMAL_ADULT_DAYS = 4;
export const BASE_ANIMAL_HEALTH = 100;
export const LARGE_PRODUCE_HEALTH = 120;
export const MAX_ANIMAL_HEALTH = 160;

export const COOP_POS: Position = { map: "farm", x: 13, y: 8 };
export const BARN_POS: Position = { map: "farm", x: 18, y: 8 };
export const BUTCHER_TABLE_POS: Position = { map: "farm", x: 15, y: 9 };

export const COOP_BUILDING = { id: "coop", type: "coop", x: 11, y: 5, w: 4, h: 3 } as const;
export const BARN_BUILDING = { id: "barn", type: "barn", x: 16, y: 4, w: 5, h: 4 } as const;
/** 畜舍南侧木围栏深度（占 2 格，选址与耕地校验时一并保留净空） */
export const LIVESTOCK_PEN_DEPTH = 2;

const LIVESTOCK_PERIMETER_TREES = new Set(TREES.map((t) => `${t.x},${t.y}`));
const LIVESTOCK_EXIT_POINTS = Object.values(FARM_EXITS);
const LIVESTOCK_DOOR_POINTS = [
  FARM_HOUSE_DOOR,
  ...COTTAGES.map((c) => ({ x: c.position.x, y: c.position.y })),
];

export function livestockFootprint(kind: AnimalHousingKind): { w: number; h: number; totalH: number } {
  const w = kind === "coop" ? COOP_BUILDING.w : BARN_BUILDING.w;
  const h = kind === "coop" ? COOP_BUILDING.h : BARN_BUILDING.h;
  return { w, h, totalH: h + LIVESTOCK_PEN_DEPTH };
}

/** 返回世界内所有鸡舍/牛棚建筑实例（兼容仅写入 farmUpgrades 的旧单测世界） */
export function livestockBuildingsOf(
  world: Pick<World, "farmUpgrades"> & { farm?: Pick<World["farm"], "livestockBuildings"> },
  kind?: AnimalHousingKind,
): FarmLivestockBuilding[] {
  const explicit = world.farm?.livestockBuildings;
  if (explicit && explicit.length > 0) {
    return kind ? explicit.filter((b) => b.kind === kind) : [...explicit];
  }
  const upgrades = world.farmUpgrades ?? [];
  const legacy: FarmLivestockBuilding[] = [];
  for (const k of ["coop", "barn"] as const) {
    if (kind && k !== kind) continue;
    const lv = upgrades.includes(`${k}_3`) ? 3 : upgrades.includes(`${k}_2`) ? 2 : upgrades.includes(k) ? 1 : 0;
    if (lv !== 0) {
      const base = k === "coop" ? COOP_BUILDING : BARN_BUILDING;
      legacy.push({
        id: base.id,
        kind: k,
        name: k === "coop" ? "1号鸡舍" : "1号牛棚",
        level: lv,
        x: base.x,
        y: base.y,
        w: base.w,
        h: base.h,
      });
    }
  }
  return legacy;
}

/** 判断坐标 (x, y) 是否落在任一畜舍建筑本体或南侧木围栏内 */
export function isLivestockBuildingTile(
  world: Pick<World, "farmUpgrades"> & { farm?: Pick<World["farm"], "livestockBuildings"> },
  x: number,
  y: number,
): boolean {
  for (const b of livestockBuildingsOf(world)) {
    if (b.map !== "north_annex" && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h + LIVESTOCK_PEN_DEPTH) {
      return true;
    }
  }
  return false;
}

/** 返回畜舍门前交互坐标 */
export function housingDoorPos(
  world: Pick<World, "farmUpgrades"> & { farm?: Pick<World["farm"], "livestockBuildings"> },
  housing: AnimalHousingKind,
  buildingId?: string,
): Position {
  const list = livestockBuildingsOf(world, housing);
  const b = (buildingId ? list.find((item) => item.id === buildingId) : undefined) ?? list[0];
  if (b) {
    return {
      map: b.map ?? "farm",
      x: Math.round(b.x + b.w / 2),
      y: Math.min(FARM_H - 3, b.y + b.h + 1),
    };
  }
  return housing === "coop" ? COOP_POS : BARN_POS;
}

function describeLivestockSite(x: number, y: number, w: number, h: number): string {
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (Math.hypot(cx - 40, cy - 33) <= 10) return "池塘附近";
  const dx = cx - 28;
  const dy = cy - 7;
  const ns = dy < -2 ? "北" : dy > 6 ? "南" : "";
  const ew = dx < -4 ? "西" : dx > 4 ? "东" : "";
  return `农舍${ew}${ns || "侧"}`;
}

/** 校验在农场 (x, y) 放置一座鸡舍（含南侧围栏 4×5）或牛棚（含南侧围栏 5×6）是否合法 */
export function canPlaceLivestockBuilding(
  world: Pick<World, "farm" | "farmUpgrades" | "townProjects">,
  kind: AnimalHousingKind,
  x: number,
  y: number,
): { ok: true } | { ok: false; reason: string } {
  const { w, totalH } = livestockFootprint(kind);
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return { ok: false, reason: "坐标必须是整数" };
  }
  if (x < 2 || y < 2 || x + w > FARM_W - 2 || y + totalH > FARM_H - 2) {
    return { ok: false, reason: `超出农场可建边界（含南侧围栏共 ${w}×${totalH}，范围 x: 2..${FARM_W - 2 - w}, y: 2..${FARM_H - 2 - totalH}）` };
  }
  const hasGh = world.farmUpgrades?.includes("farm_greenhouse") || (world.townProjects?.farmGreenhouse?.tier ?? 0) >= 1;
  const buildings = hasGh ? [...FARM_BUILDINGS, FARM_GREENHOUSE_BUILDING] : FARM_BUILDINGS;
  const occupiedPlots = new Set(
    world.farm.plots
      .filter((p) => (p.map ?? "farm") === "farm" && (p.tilled || Boolean(p.crop)))
      .map((p) => `${p.x},${p.y}`),
  );
  const occupiedObstacles = new Set((world.farm.obstacles ?? []).map((o) => `${o.x},${o.y}`));
  const occupiedOrchard = new Set((world.farm.orchard ?? []).map((t) => `${t.x},${t.y}`));
  const sheds = world.farm.workshopSheds ?? [];

  for (let ty = y; ty < y + totalH; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      for (const b of buildings) {
        if (tx >= Math.floor(b.x) && tx < Math.ceil(b.x + b.w) && ty >= Math.floor(b.y) && ty < Math.ceil(b.y + b.h)) {
          return { ok: false, reason: `与现有建筑重叠（${tx},${ty}）` };
        }
      }
      if (hasGh && Math.abs(tx - FARM_GREENHOUSE_POS.x) <= 1 && Math.abs(ty - FARM_GREENHOUSE_POS.y) <= 1) {
        return { ok: false, reason: `占用了农场温室门口净空（${tx},${ty}）` };
      }
      for (const door of LIVESTOCK_DOOR_POINTS) {
        if (Math.abs(tx - door.x) <= 1 && Math.abs(ty - door.y) <= 1) {
          return { ok: false, reason: `占用了屋门口净空（${tx},${ty}）` };
        }
      }
      if (tx >= FARM_POND.x && tx < FARM_POND.x + FARM_POND.w && ty >= FARM_POND.y && ty < FARM_POND.y + FARM_POND.h) {
        return { ok: false, reason: `与农场池塘重叠（${tx},${ty}）` };
      }
      for (const exit of LIVESTOCK_EXIT_POINTS) {
        if (Math.abs(tx - exit.x) <= 1 && Math.abs(ty - exit.y) <= 1) {
          return { ok: false, reason: `挡住了农场出入口（${tx},${ty}）` };
        }
      }
      if (isFarmPublicRoad(tx, ty)) {
        return { ok: false, reason: `挡住了农场主路（${tx},${ty}）` };
      }
      if (LIVESTOCK_PERIMETER_TREES.has(`${tx},${ty}`)) {
        return { ok: false, reason: `与农场围边树木重叠（${tx},${ty}）` };
      }
      if (sheds.some((s) => s.map !== "north_annex" && tx >= s.x && tx < s.x + s.w && ty >= s.y && ty < s.y + s.h)) {
        return { ok: false, reason: `与工坊棚重叠（${tx},${ty}）` };
      }
      if (isLivestockBuildingTile(world, tx, ty)) {
        return { ok: false, reason: `与已有鸡舍/牛棚或围栏重叠（${tx},${ty}）` };
      }
      if (occupiedPlots.has(`${tx},${ty}`)) {
        return { ok: false, reason: `与已开垦耕地重叠（${tx},${ty}）；可先用 till(action="clear") 填平空耕地或换个空位` };
      }
      if (occupiedOrchard.has(`${tx},${ty}`)) {
        return { ok: false, reason: `与果园果树重叠（${tx},${ty}）` };
      }
      if (occupiedObstacles.has(`${tx},${ty}`)) {
        return { ok: false, reason: `范围内还有荒地树石（${tx},${ty}）；先清理障碍或改选无障碍候选位` };
      }
    }
  }
  return { ok: true };
}

export function suggestLivestockSites(
  world: Pick<World, "farm" | "farmUpgrades" | "townProjects">,
  kind: AnimalHousingKind,
  maxCount = 4,
): Array<{ x: number; y: number; w: number; h: number; label: string }> {
  const { w, h, totalH } = livestockFootprint(kind);
  const results: Array<{ x: number; y: number; w: number; h: number; label: string }> = [];
  const tryAdd = (x: number, y: number): boolean => {
    if (results.length >= maxCount) return false;
    if (results.some((r) => Math.hypot(r.x - x, r.y - y) < 7)) return false;
    if (!canPlaceLivestockBuilding(world, kind, x, y).ok) return false;
    results.push({ x, y, w, h, label: `${describeLivestockSite(x, y, w, h)} (${x},${y})` });
    return true;
  };
  const preferred: Array<[number, number]> = kind === "coop"
    ? [[11, 5], [11, 12], [18, 12], [33, 12], [12, 23], [28, 22]]
    : [[11, 4], [12, 12], [32, 12], [13, 23], [27, 22]];
  for (const [x, y] of preferred) tryAdd(x, y);
  if (results.length < maxCount) {
    for (let y = 4; y <= FARM_H - 2 - totalH && results.length < maxCount; y += 2) {
      for (let x = 6; x <= FARM_W - 2 - w && results.length < maxCount; x += 2) {
        tryAdd(x, y);
      }
    }
  }
  return results;
}

export function findNearestValidLivestockSite(
  world: Pick<World, "farm" | "farmUpgrades" | "townProjects">,
  kind: AnimalHousingKind,
  targetX: number,
  targetY: number,
): { x: number; y: number; label: string } | undefined {
  const { w, h, totalH } = livestockFootprint(kind);
  let best: { x: number; y: number; dist: number } | undefined;
  for (let y = 2; y <= FARM_H - 2 - totalH; y++) {
    for (let x = 2; x <= FARM_W - 2 - w; x++) {
      const dist = Math.hypot(x - targetX, y - targetY);
      if (best && dist >= best.dist) continue;
      if (canPlaceLivestockBuilding(world, kind, x, y).ok) {
        best = { x, y, dist };
      }
    }
  }
  return best ? { x: best.x, y: best.y, label: `${describeLivestockSite(best.x, best.y, w, h)} (${best.x},${best.y})` } : undefined;
}

/** 为新购入的禽畜挑一座满足等级门槛且有空位的畜舍 */
export function pickLivestockBuildingForAnimal(
  world: Pick<World, "farm" | "farmUpgrades">,
  kind: AnimalKind,
  buildingId?: string,
): FarmLivestockBuilding | undefined {
  const housing: AnimalHousingKind = kind === "chicken" || kind === "goose" ? "coop" : "barn";
  const reqLv = requiredHousingLevel(kind);
  const buildings = livestockBuildingsOf(world, housing);
  const animals = animalsInHousing(world, housing);
  const caps = housing === "coop" ? COOP_CAPACITIES : BARN_CAPACITIES;
  for (const b of buildings) {
    if (buildingId && b.id !== buildingId) continue;
    if (reqLv > 1 && b.level < reqLv) continue;
    const used = animals.filter((a) => (a.buildingId ?? buildings[0]?.id) === b.id).length;
    if (used < caps[b.level]) return b;
  }
  return undefined;
}

export const MARNIE_NPC_ID = "npc_08";
export const RANCH_PRICE_DISCOUNT_FRIENDSHIP = 61;

export const ANIMAL_ADULT_DAYS_BY_KIND: Readonly<Record<AnimalKind, number>> = {
  chicken: 4,
  goose: 5,
  sheep: 7,
  cow: 8,
};

export function animalAdultDays(kind: AnimalKind): number {
  return ANIMAL_ADULT_DAYS_BY_KIND[kind] ?? ANIMAL_ADULT_DAYS;
}

export function animalHealth(animal: Pick<FarmAnimal, "health">): number {
  return typeof animal.health === "number" ? animal.health : BASE_ANIMAL_HEALTH;
}

export function healthToStar(health: number): number {
  if (health >= 136) return 5;
  if (health >= 128) return 4;
  if (health >= 121) return 3;
  if (health >= 115) return 2;
  if (health >= 110) return 1;
  return 0;
}

export const BUTCHER_TABLE_COST = {
  gold: 800,
  materials: { stone: 20, iron_bar: 5, copper_bar: 3 } as Readonly<Record<string, number>>,
};

export interface RanchCatalogEntry {
  id: "hay" | AnimalKind;
  name: string;
  aliases: readonly string[];
  basePrice: number;
  desc: string;
  housing?: AnimalHousingKind;
  requiredLevel?: 1 | 2;
}

export const RANCH_CATALOG: readonly RanchCatalogEntry[] = [
  {
    id: "hay",
    name: "牧草饲料",
    aliases: ["hay", "牧草", "干草", "饲料"],
    basePrice: 10,
    desc: "存入畜舍料仓，每天喂养 1 只禽畜消耗 1 份（0 星修复健康至 100，高星牧草突破超频升星）",
  },
  {
    id: "chicken",
    name: "小母鸡",
    aliases: ["chicken", "鸡", "母鸡", "小鸡", "家鸡"],
    basePrice: 300,
    housing: "coop",
    requiredLevel: 1,
    desc: "喂养 4 天成年。低矮畜牧围栏隔天产普通蛋，正式鸡舍每日产蛋（健康值 ≥120 产特大鸡蛋）；出栏屠宰得鲜鸡肉×5 + 鸡骨料×1",
  },
  {
    id: "goose",
    name: "小灰鹅",
    aliases: ["goose", "鹅", "灰鹅", "大鹅"],
    basePrice: 600,
    housing: "coop",
    requiredLevel: 2,
    desc: "需 2 级大型鸡舍解锁，喂养 5 天成年后隔天交替产鹅蛋与鹅绒；出栏屠宰得鲜鹅肉×7 + 鹅脂×1",
  },
  {
    id: "sheep",
    name: "小绵羊",
    aliases: ["sheep", "羊", "绵羊"],
    basePrice: 900,
    housing: "barn",
    requiredLevel: 2,
    desc: "需 2 级大型牛棚解锁，喂养 7 天成年后每日产羊毛；出栏屠宰得鲜羊肉×10 + 羊皮×1",
  },
  {
    id: "cow",
    name: "小奶牛",
    aliases: ["cow", "牛", "奶牛"],
    basePrice: 1200,
    housing: "barn",
    requiredLevel: 1,
    desc: "喂养 8 天成年。半高畜牧围栏隔天产普通奶，正式牛棚每日产奶（健康值 ≥120 产醇香大瓶奶）；出栏屠宰得鲜牛肉×12 + 牛皮×1 + 牛骨料×1",
  },
];

export function hayBasePriceForDay(day: number): number {
  if (day <= 28) return 6;
  if (day <= 56) return 8;
  return 10;
}

export function ranchCatalogBasePrice(entry: Pick<RanchCatalogEntry, "id" | "basePrice">, day: number): number {
  return entry.id === "hay" ? hayBasePriceForDay(day) : entry.basePrice;
}

export function ranchUnitPrice(basePrice: number, marnieFriendship: number): number {
  if (marnieFriendship >= RANCH_PRICE_DISCOUNT_FRIENDSHIP) return Math.round(basePrice * 0.9);
  if (marnieFriendship >= 40) return Math.round(basePrice * 0.95);
  return basePrice;
}

export function housingLevel(
  world: Pick<World, "farmUpgrades"> & { farm?: Pick<World["farm"], "livestockBuildings"> },
  housing: AnimalHousingKind,
): 0 | 1 | 2 | 3 {
  const buildings = livestockBuildingsOf(world, housing);
  if (buildings.length > 0) {
    return buildings.reduce<0 | 1 | 2 | 3>((max, b) => (b.level > max ? b.level : max), 0);
  }
  const upgrades = world.farmUpgrades ?? [];
  if (upgrades.includes(`${housing}_3`)) return 3;
  if (upgrades.includes(`${housing}_2`)) return 2;
  if (upgrades.includes(housing)) return 1;
  return 0;
}

export function hasHousing(
  world: Pick<World, "farmUpgrades"> & { farm?: Pick<World["farm"], "livestockBuildings"> },
  housing: AnimalHousingKind,
): boolean {
  return livestockBuildingsOf(world, housing).length > 0;
}

export function requiredHousingLevel(kind: AnimalKind): 1 | 2 {
  return kind === "goose" || kind === "sheep" ? 2 : 1;
}

export function hasButcherTable(world: Pick<World, "farmUpgrades">): boolean {
  return world.farmUpgrades?.includes("butcher_table") ?? false;
}

export function housingLabel(housing: AnimalHousingKind): string {
  return housing === "coop" ? "鸡舍" : "牛棚";
}

export function housingCapacity(
  world: Pick<World, "farmUpgrades"> & { farm?: Pick<World["farm"], "livestockBuildings"> },
  housing: AnimalHousingKind,
): number {
  const buildings = livestockBuildingsOf(world, housing);
  const caps = housing === "coop" ? COOP_CAPACITIES : BARN_CAPACITIES;
  if (buildings.length > 0) {
    return buildings.reduce((sum, b) => sum + caps[b.level], 0);
  }
  const level = housingLevel(world, housing);
  return level ? caps[level] : 0;
}

export function animalsInHousing(world: Pick<World, "farm">, housing?: AnimalHousingKind): FarmAnimal[] {
  const list = world.farm.animals ?? [];
  return housing ? list.filter((a) => a.housing === housing) : list;
}

export function createFarmAnimal(kind: AnimalKind, existingOfKind: number, buildingId?: string): FarmAnimal {
  const housing: AnimalHousingKind = kind === "chicken" || kind === "goose" ? "coop" : "barn";
  const label = kind === "chicken" ? "家鸡" : kind === "goose" ? "灰鹅" : kind === "sheep" ? "绵羊" : "奶牛";
  return {
    id: `${kind}_${randomUUID().slice(0, 6)}`,
    kind,
    name: `${label}${existingOfKind + 1}号`,
    housing,
    ...(buildingId ? { buildingId } : {}),
    ageDays: 0,
    health: BASE_ANIMAL_HEALTH,
    fedToday: false,
    pettedToday: false,
  };
}

export function tickLivestockAtDawn(world: Pick<World, "farm" | "farmUpgrades"> & Partial<Pick<World,"bots">>): { produced: string[] } {
  const animals = world.farm.animals ?? [];
  const produced: string[] = [];
  const allBuildings = livestockBuildingsOf(world);
  for (const animal of animals) {
    const adultDays = animalAdultDays(animal.kind);
    const ownedBuilding = animal.buildingId ? allBuildings.find((b) => b.id === animal.buildingId) : undefined;
    const level = ownedBuilding ? ownedBuilding.level : housingLevel(world, animal.housing);
    let hp = animalHealth(animal);

    if (animal.fedToday) {
      const isJuvenile = animal.ageDays < adultDays;
      const hayQuality = Math.max(0, Math.floor(animal.fedHayQuality ?? 0));
      if (hayQuality > 0) {
        hp = Math.min(MAX_ANIMAL_HEALTH, hp + hayQuality * 6 * (isJuvenile ? 2 : 1));
      } else if (hp < BASE_ANIMAL_HEALTH) {
        hp = Math.min(BASE_ANIMAL_HEALTH, hp + 8);
      } else if (hp > BASE_ANIMAL_HEALTH) {
        // 仅喂 0 星牧草时：1 级缓步回落 -2，2 级砖墙保温减缓为 -1，3 级豪华畜舍不回落
        const decay = level >= 3 ? 0 : level >= 2 ? 1 : 2;
        hp = Math.max(BASE_ANIMAL_HEALTH, hp - decay);
      }
      if (level >= 3) {
        hp = Math.min(MAX_ANIMAL_HEALTH, hp + 2);
      }
      const gain = hp-animalHealth(animal);
      if(gain>0 && trained(world,"farming_ranch","ranch_artisan"))hp=Math.min(MAX_ANIMAL_HEALTH,hp+Math.round(gain/4));
      animal.health = hp;
      animal.ageDays += 1;
      if(animal.ageDays<adultDays && trained(world,"farming_ranch","ranch_artisan",4)){
        const credit=(animal.growthCredit??0)+(trained(world,"farming_ranch","breeder")?5:2);
        animal.ageDays+=Math.floor(credit/10);
        animal.growthCredit=credit%10;
      }

      if (animal.ageDays >= adultDays && !animal.readyProduce && (level !== 0 || (animal.ageDays - adultDays) % 2 === 0)) {
        const highQuality = level > 0 && hp >= LARGE_PRODUCE_HEALTH;
        const prodId = animal.kind === "chicken"
          ? (highQuality ? "large_egg" : "egg")
          : animal.kind === "goose"
            ? ((animal.ageDays - adultDays) % 2 === 0 ? "goose_egg" : "goose_down")
            : animal.kind === "sheep"
              ? "wool"
              : (highQuality ? "large_milk" : "milk");
        const entry = catalogItem(prodId)!;
        const star = level === 0 ? 0 : Math.min(5, Math.max(healthToStar(hp), hayQuality));
        const produce = itemStack(entry, 1);
        if (star > 0) produce.quality = star;
        if(trained(world,"farming_ranch","pasture"))produce.count+=extra(world.farm,"pasture:"+produce.id,produce.count,4);
        animal.readyProduce = produce;
        produced.push(`${animal.name}（${entry.name}${star > 0 ? `·${star}星` : ""}）`);
      }
    } else {
      const drop = level >= 2 ? 6 : 12;
      animal.health = Math.max(0, hp - drop);
    }

    animal.fedToday = false;
    animal.pettedToday = false;
    animal.fedHayQuality = undefined;
  }
  return { produced };
}

const SLAUGHTER_YIELDS: Readonly<Record<AnimalKind, ReadonlyArray<{ id: string; count: number }>>> = {
  chicken: [{ id: "fresh_chicken", count: 5 }, { id: "chicken_bone", count: 1 }],
  goose: [{ id: "fresh_goose", count: 7 }, { id: "goose_fat", count: 1 }],
  sheep: [{ id: "fresh_mutton", count: 10 }, { id: "sheepskin", count: 1 }],
  cow: [{ id: "fresh_beef", count: 12 }, { id: "cowhide", count: 1 }, { id: "beef_bone", count: 1 }],
};

export function slaughterAnimal(
  world: GameWorld,
  bot: Bot,
  query: string,
  capacity: number,
): { ok: true; animalName: string; star: number; items: string[] } | { ok: false; error: string } {
  if (!hasButcherTable(world)) {
    return { ok: false, error: "尚未在白石铁艺打造「冷鲜肉品台」，无法执行出栏屠宰" };
  }
  const animals = world.farm.animals ?? [];
  const q = query.trim().toLowerCase();
  const idx = animals.findIndex((a) =>
    !q || a.id.toLowerCase() === q || a.name.toLowerCase() === q || a.kind === q ||
    (a.kind === "chicken" && ["鸡", "家鸡", "小母鸡", "母鸡"].includes(q)) ||
    (a.kind === "goose" && ["鹅", "灰鹅", "小灰鹅"].includes(q)) ||
    (a.kind === "sheep" && ["羊", "绵羊", "小绵羊"].includes(q)) ||
    (a.kind === "cow" && ["牛", "奶牛", "小奶牛"].includes(q)));
  if (idx < 0) {
    return { ok: false, error: q ? `找不到可出栏的动物「${query}」` : "农场里目前没有动物" };
  }
  const animal = animals[idx]!;
  const adultDays = animalAdultDays(animal.kind);
  if (animal.ageDays < adultDays) {
    return { ok: false, error: `${animal.name}还未成年（${animal.ageDays}/${adultDays} 天），成年后才能出栏` };
  }
  const star = healthToStar(animalHealth(animal));
  const drops = SLAUGHTER_YIELDS[animal.kind].map(({ id, count },index) => {
    if(index===0 && trained(world,"farming_ranch","breeder")) count=Math.round(count*1.2);
    const entry = catalogItem(id)!;
    const item: Item = itemStack(entry, count);
    if (star > 0) item.quality = star;
    return item;
  });

  if (!addItemsToBag(bot, drops, capacity)) {
    return { ok: false, error: "背包空间不足，装不下所有冷鲜肉品与副产物，请先整理背包" };
  }

  for (const drop of drops) {
    recordCompendiumDiscovery(world, bot, drop.id);
  }
  animals.splice(idx, 1);
  return {
    ok: true,
    animalName: animal.name,
    star,
    items: drops.map((d) => `${d.name}${star > 0 ? `（${star}星）` : ""}×${d.count}`),
  };
}

export function livestockSummary(world: Pick<World, "farm" | "farmUpgrades">) {
  const coopLevel = housingLevel(world, "coop");
  const barnLevel = housingLevel(world, "barn");
  const hasCoop = hasHousing(world, "coop");
  const hasBarn = hasHousing(world, "barn");
  const buildings = livestockBuildingsOf(world);
  const animals = world.farm.animals ?? [];
  const coopAnimals = animals.filter((a) => a.housing === "coop");
  const barnAnimals = animals.filter((a) => a.housing === "barn");
  const readyCount = animals.filter((a) => a.readyProduce).length;
  return {
    hasCoop,
    hasBarn,
    coopLevel,
    barnLevel,
    hasButcherTable: hasButcherTable(world),
    hay: world.farm.hay ?? 0,
    coopCount: coopAnimals.length,
    coopCapacity: housingCapacity(world, "coop"),
    barnCount: barnAnimals.length,
    barnCapacity: housingCapacity(world, "barn"),
    readyCount,
    buildings: buildings.map((b) => ({
      map: b.map ?? "farm",
      id: b.id,
      kind: b.kind,
      name: b.name,
      level: b.level,
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
    })),
    animals: animals.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind,
      housing: a.housing,
      ...(a.buildingId ? { buildingId: a.buildingId } : {}),
      adult: a.ageDays >= animalAdultDays(a.kind),
      ageDays: a.ageDays,
      health: animalHealth(a),
      fedToday: a.fedToday,
      pettedToday: a.pettedToday,
      ...(a.readyProduce ? { readyProduce: `${a.readyProduce.name}×${a.readyProduce.count}`, readyProduct: `${a.readyProduce.name}×${a.readyProduce.count}` } : {}),
    })),
  };
}

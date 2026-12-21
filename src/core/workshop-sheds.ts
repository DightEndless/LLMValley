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
import { COTTAGES } from "../data/town-life.ts";
import type { FarmMachine, WorkshopShed, World } from "../types.ts";
import { BASE_MACHINE_SLOTS } from "./crafting.ts";
import { FARM_GREENHOUSE_BUILDING, FARM_GREENHOUSE_POS } from "./greenhouse.ts";
import { isLivestockBuildingTile } from "./livestock.ts";

// ============================================================
// 可自选址半透明工坊棚（每块 6×4 = 24 格 = 12 槽）
//   - 2 槽大机器占 2×2（4 格）居中
//   - 1 槽小机器占 1×2（2 格）居中
//   - 增删机器时在 6×4 的 6 个 2×2 单元内确定性重排，保证总槽数 ≤ 12 必能摆下
// ============================================================

export const WORKSHOP_SHED_W = 6;
export const WORKSHOP_SHED_H = 4;
export const WORKSHOP_SHED_SLOTS = 12;

const PERIMETER_TREE_SET = new Set(TREES.map((t) => `${t.x},${t.y}`));
const EXIT_POINTS = Object.values(FARM_EXITS);
const DOOR_POINTS = [
  FARM_HOUSE_DOOR,
  ...COTTAGES.map((c) => ({ x: c.position.x, y: c.position.y })),
];

/** 判断农场坐标 (x, y) 是否位于任一工坊棚地坪内 */
export function isWorkshopShedTile(
  world: Pick<World, "farm">,
  x: number,
  y: number,
): boolean {
  for (const shed of world.farm.workshopSheds ?? []) {
    if (shed.map !== "north_annex" && x >= shed.x && x < shed.x + shed.w && y >= shed.y && y < shed.y + shed.h) {
      return true;
    }
  }
  return false;
}

/** 根据农场坐标生成易读的方位标签，供候选空位推荐展示 */
export function describeFarmSite(x: number, y: number, w = WORKSHOP_SHED_W, h = WORKSHOP_SHED_H): string {
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (x === 18 && y === 5) return "农舍西侧";
  const dx = cx - 28;
  const dy = cy - 7;
  if (Math.hypot(cx - 40, cy - 33) <= 10) return "池塘附近";
  const ns = dy < -2 ? "北" : dy > 6 ? "南" : "";
  const ew = dx < -4 ? "西" : dx > 4 ? "东" : "";
  return `农舍${ew}${ns || "侧"}`;
}

/** 校验在农场 (x, y) 放置 w×h 工坊棚是否合法 */
export function canPlaceWorkshopShed(
  world: Pick<World, "farm" | "farmUpgrades" | "townProjects">,
  x: number,
  y: number,
  w = WORKSHOP_SHED_W,
  h = WORKSHOP_SHED_H,
): { ok: true } | { ok: false; reason: string } {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return { ok: false, reason: "坐标必须是整数" };
  }
  if (x < 2 || y < 2 || x + w > FARM_W - 2 || y + h > FARM_H - 2) {
    return { ok: false, reason: `超出农场可建边界（范围 x: 2..${FARM_W - 2 - w}, y: 2..${FARM_H - 2 - h}）` };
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

  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      for (const b of buildings) {
        if (tx >= Math.floor(b.x) && tx < Math.ceil(b.x + b.w) && ty >= Math.floor(b.y) && ty < Math.ceil(b.y + b.h)) {
          return { ok: false, reason: `与现有建筑重叠（${tx},${ty}）` };
        }
      }
      if (hasGh && Math.abs(tx - FARM_GREENHOUSE_POS.x) <= 1 && Math.abs(ty - FARM_GREENHOUSE_POS.y) <= 1) {
        return { ok: false, reason: `占用了农场温室门口净空（${tx},${ty}）` };
      }
      for (const door of DOOR_POINTS) {
        if (Math.abs(tx - door.x) <= 1 && Math.abs(ty - door.y) <= 1) {
          return { ok: false, reason: `占用了屋门口净空（${tx},${ty}）` };
        }
      }
      if (
        tx >= FARM_POND.x && tx < FARM_POND.x + FARM_POND.w &&
        ty >= FARM_POND.y && ty < FARM_POND.y + FARM_POND.h
      ) {
        return { ok: false, reason: `与农场池塘重叠（${tx},${ty}）` };
      }
      for (const exit of EXIT_POINTS) {
        if (Math.abs(tx - exit.x) <= 1 && Math.abs(ty - exit.y) <= 1) {
          return { ok: false, reason: `挡住了农场出入口（${tx},${ty}）` };
        }
      }
      if (isFarmPublicRoad(tx, ty)) {
        return { ok: false, reason: `挡住了农场主路（${tx},${ty}）` };
      }
      if (PERIMETER_TREE_SET.has(`${tx},${ty}`)) {
        return { ok: false, reason: `与农场围边树木重叠（${tx},${ty}）` };
      }
      if (isWorkshopShedTile(world, tx, ty)) {
        return { ok: false, reason: `与已有工坊棚重叠（${tx},${ty}）` };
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

/** 推荐最多 maxCount 个当前无障碍、不挡路的 6×4 工坊棚候选坐标 */
export function suggestWorkshopShedSites(
  world: Pick<World, "farm" | "farmUpgrades" | "townProjects">,
  maxCount = 5,
): Array<{ x: number; y: number; w: number; h: number; label: string }> {
  const results: Array<{ x: number; y: number; w: number; h: number; label: string }> = [];
  const tryAdd = (x: number, y: number): boolean => {
    if (results.length >= maxCount) return false;
    if (results.some((r) => Math.hypot(r.x - x, r.y - y) < 7)) return false;
    if (!canPlaceWorkshopShed(world, x, y).ok) return false;
    results.push({ x, y, w: WORKSHOP_SHED_W, h: WORKSHOP_SHED_H, label: `${describeFarmSite(x, y)} (${x},${y})` });
    return true;
  };

  // 优先推荐农舍西侧经典位、门前院旁、东侧草地等视觉规整的候选点
  const preferred: Array<[number, number]> = [
    [18, 5],
    [18, 12],
    [27, 12],
    [12, 12],
    [34, 13],
    [14, 24],
    [28, 22],
    [14, 30],
  ];
  for (const [x, y] of preferred) tryAdd(x, y);

  if (results.length < maxCount) {
    for (let y = 4; y <= FARM_H - 2 - WORKSHOP_SHED_H && results.length < maxCount; y += 2) {
      for (let x = 6; x <= FARM_W - 2 - WORKSHOP_SHED_W && results.length < maxCount; x += 2) {
        tryAdd(x, y);
      }
    }
  }
  return results;
}

/** 查找离目标 (targetX, targetY) 最近的合法 6×4 工坊棚坐标 */
export function findNearestValidWorkshopShedSite(
  world: Pick<World, "farm" | "farmUpgrades" | "townProjects">,
  targetX: number,
  targetY: number,
): { x: number; y: number; label: string } | undefined {
  let best: { x: number; y: number; dist: number } | undefined;
  for (let y = 2; y <= FARM_H - 2 - WORKSHOP_SHED_H; y++) {
    for (let x = 2; x <= FARM_W - 2 - WORKSHOP_SHED_W; x++) {
      const dist = Math.hypot(x - targetX, y - targetY);
      if (best && dist >= best.dist) continue;
      if (canPlaceWorkshopShed(world, x, y).ok) {
        best = { x, y, dist };
      }
    }
  }
  return best ? { x: best.x, y: best.y, label: `${describeFarmSite(best.x, best.y)} (${best.x},${best.y})` } : undefined;
}

/** 计算单个工坊棚已用槽位 */
export function workshopShedUsedSlots(machines: readonly FarmMachine[], shedId: string): number {
  return machines
    .filter((m) => m.location === "workshop" && m.shedId === shedId)
    .reduce((sum, m) => sum + BASE_MACHINE_SLOTS[m.kind], 0);
}

/** 6×4 棚分两排，每排6槽。按3、2、1降序首个可放位置装箱，旧机器保持原布局。 */
export function repackWorkshopShed(shed: WorkshopShed, machines: FarmMachine[]): void {
  const rows = Array<number>(Math.floor(shed.h / 2)).fill(0);
  const members = machines.filter(m => m.location === "workshop" && m.shedId === shed.id)
    .sort((a,b) => BASE_MACHINE_SLOTS[b.kind] - BASE_MACHINE_SLOTS[a.kind]);
  for (const m of members) {
    const width = BASE_MACHINE_SLOTS[m.kind];
    const row = rows.findIndex(x => x + width <= shed.w);
    if (row < 0) continue;
    m.pos = { x: shed.x + rows[row]! + (width - 1) / 2, y: shed.y + row * 2 + 0.5 };
    m.span = { w: width, h: 2 };
    rows[row]! += width;
  }
}

/** 为所有工坊机器分配有余量的工坊棚并全部重排 */
export function repackAllWorkshopSheds(world: Pick<World, "farm">): void {
  const sheds = world.farm.workshopSheds ?? [];
  const machines = world.farm.machines ?? [];
  if (!sheds.length) return;
  const shedIds = new Set(sheds.map((s) => s.id));
  for (const m of machines) {
    if (m.location !== "workshop") continue;
    if (m.shedId && shedIds.has(m.shedId)) continue;
    const cost = BASE_MACHINE_SLOTS[m.kind];
    const target = sheds.find((s) => WORKSHOP_SHED_SLOTS - workshopShedUsedSlots(machines, s.id) >= cost) ?? sheds[0]!;
    m.shedId = target.id;
  }
  for (const shed of sheds) {
    repackWorkshopShed(shed, machines);
  }
}

/** 为单台准备放入工坊的机器挑一个有足够空槽的工坊棚 */
export function pickWorkshopShedForMachine(
  world: Pick<World, "farm">,
  slotCost: number,
  preferredShedId?: string,
  machines = world.farm.machines ?? [],
): WorkshopShed | undefined {
  const sheds = world.farm.workshopSheds ?? [];
  // 精确编号不能回退到另一座棚；普通方位标签仍允许自动分配。
  const fits = (shed: WorkshopShed) => WORKSHOP_SHED_SLOTS - workshopShedUsedSlots(machines, shed.id) >= slotCost;
  if (preferredShedId) {
    const exact = sheds.find((s) => s.id === preferredShedId || s.name === preferredShedId);
    if (exact) return fits(exact) ? exact : undefined;
    if (/^shed_\d+$/.test(preferredShedId)) return undefined;
  }
  return sheds.find(fits);
}

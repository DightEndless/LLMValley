import { randomUUID } from "node:crypto";
import { FARM_BUILDINGS, FARM_EXITS, FARM_H, FARM_HOUSE_DOOR, FARM_POND, FARM_W, TREES } from "../data/farm-map.ts";
import { COTTAGES } from "../data/town-life.ts";
import type { FarmObstacle, FarmTreeSpecies, World } from "../types.ts";

// ============================================================
// 农场荒地树石、用材树种生长（4 天成熟）与每日自然刷新
// ============================================================

export const TIMBER_MATURE_DAYS = 4;
export const TIMBER_YOUNG_DAYS = 2;
const DAILY_SPAWN_CHANCE = 0.002;
const DAILY_SPAWN_CAP = 2;
export const MAX_NATURAL_TREES = 180;
export const MAX_NATURAL_ROCKS = 120;

const PERIMETER_TREE_SET = new Set(TREES.map((t) => `${t.x},${t.y}`));
const EXIT_POINTS = Object.values(FARM_EXITS);
const DOOR_POINTS = [
  FARM_HOUSE_DOOR,
  ...COTTAGES.map((c) => ({ x: c.position.x, y: c.position.y })),
];

function hash2d(x: number, y: number, salt: number): number {
  let h = (x * 374761393 + y * 668265263 + salt * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

export function isMachinePatioTile(x: number, y: number): boolean {
  // 农舍东侧机台坪（x=31..34, y=5..8）与工坊前坪（x=20..25, y=7..9）禁止刷新荒地树石，防止穿模压住熔炉
  return (x >= 31 && x <= 34 && y >= 5 && y <= 8) || (x >= 20 && x <= 25 && y >= 7 && y <= 9);
}

/** 保持农舍门前小院与通往小镇/湖区/海滩/北新田的主通道畅通，不刷开局障碍 */
export function isFarmCorridorOrYard(x: number, y: number): boolean {
  if (isMachinePatioTile(x, y)) return true;
  // 农舍门前小院（留出开局可直接开垦与活动的平整草地）
  if (x >= 18 && x <= 33 && y >= 10 && y <= 15) return true;
  // 东向通往海湾镇土路
  if (y >= 9 && y <= 11 && x >= 25) return true;
  // 西向通往湖区土路
  if (y >= 19 && y <= 21 && x <= 26) return true;
  // 南向通往海滩土路
  if (x >= 24 && x <= 26 && y >= 10) return true;
  // 北向北方新田预留通道
  if (x >= 34 && x <= 37 && y <= 11) return true;
  return false;
}

function isStaticFarmEmptySlot(x: number, y: number): boolean {
  if (x < 2 || x > FARM_W - 3 || y < 2 || y > FARM_H - 3) return false;
  for (const b of FARM_BUILDINGS) {
    if (x >= Math.floor(b.x) && x < Math.ceil(b.x + b.w) && y >= Math.floor(b.y) && y < Math.ceil(b.y + b.h)) {
      return false;
    }
  }
  for (const door of DOOR_POINTS) {
    if (Math.abs(x - door.x) <= 1 && Math.abs(y - door.y) <= 1) return false;
  }
  if (x >= FARM_POND.x && x < FARM_POND.x + FARM_POND.w && y >= FARM_POND.y && y < FARM_POND.y + FARM_POND.h) {
    return false;
  }
  if (PERIMETER_TREE_SET.has(`${x},${y}`)) return false;
  for (const exit of EXIT_POINTS) {
    if (Math.abs(x - exit.x) <= 1 && Math.abs(y - exit.y) <= 1) return false;
  }
  return true;
}

/**
 * 生成新存档农场初始荒地障碍：
 * 在全农场可开垦空槽位上，树木占约 15%（~160 棵）、石头占约 10%（~110 块），
 * 门前小院、机台坪与四向主路保持净空。
 */
export function buildInitialFarmObstacles(): FarmObstacle[] {
  const obstacles: FarmObstacle[] = [];
  let idx = 0;
  for (let y = 2; y <= FARM_H - 3; y++) {
    for (let x = 2; x <= FARM_W - 3; x++) {
      if (!isStaticFarmEmptySlot(x, y)) continue;
      if (isFarmCorridorOrYard(x, y)) continue;
      const r = hash2d(x, y, 2026);
      if (r < 0.15) {
        const species: FarmTreeSpecies = hash2d(x, y, 77) < 0.55 ? "pine" : "oak";
        const isYoung = hash2d(x, y, 91) < 0.18;
        obstacles.push({
          id: `ftree_${++idx}`,
          kind: "tree",
          x,
          y,
          species,
          stage: isYoung ? 1 : 2,
          ageDays: isYoung ? TIMBER_YOUNG_DAYS : TIMBER_MATURE_DAYS,
          seed: Math.floor(hash2d(x, y, 131) * 10000),
        });
      } else if (r < 0.25) {
        obstacles.push({
          id: `frock_${++idx}`,
          kind: "rock",
          x,
          y,
          seed: Math.floor(hash2d(x, y, 197) * 10000),
        });
      }
    }
  }
  return obstacles;
}

/**
 * 兼容旧版高密度荒地存档：清理机台坪障碍，并在野生树/石仍为旧版密林规模（树>220 或 石>150）时
 * 按确定性哈希一次性稀疏裁减到与新档一致的密度；保留玩家手动种下的用材树苗。
 */
export function thinLegacyDenseObstacles(raw: readonly FarmObstacle[]): FarmObstacle[] {
  const cleaned = raw.filter((o) => !isMachinePatioTile(o.x, o.y));
  let treeCount = 0;
  let rockCount = 0;
  for (const o of cleaned) {
    if (o.kind === "tree") treeCount += 1;
    else rockCount += 1;
  }
  if (treeCount <= 220 && rockCount <= 150) return cleaned;
  const thinTrees = treeCount > 220;
  const thinRocks = rockCount > 150;
  return cleaned.filter((o) => {
    if (o.kind === "tree") {
      if (!thinTrees) return true;
      // 保留玩家手动种下的树苗（ftree_<uuid6>，非开局 ftree_<数字> 且非每日刷新 ftree_d<天>_<x>_<y>）
      const isWild = /^ftree_(?:\d+|d\d+_\d+_\d+)$/.test(o.id);
      if (!isWild) return true;
      return hash2d(o.x, o.y, 2026) < 0.15;
    }
    if (!thinRocks) return true;
    return hash2d(o.x, o.y, 2026) < 0.6;
  });
}

export function farmObstacleAt(world: Pick<World, "farm">, x: number, y: number): FarmObstacle | undefined {
  return (world.farm.obstacles ?? []).find((o) => o.x === x && o.y === y);
}

export function timberSpeciesFromSeedId(seedId: string): FarmTreeSpecies | undefined {
  if (seedId === "pine_cone") return "pine";
  if (seedId === "acorn_seed") return "oak";
  return undefined;
}

export function timberSeedIdForSpecies(species: FarmTreeSpecies | undefined): "pine_cone" | "acorn_seed" {
  return species === "oak" ? "acorn_seed" : "pine_cone";
}

export function plantTimberTree(
  world: Pick<World, "farm">,
  species: FarmTreeSpecies,
  x: number,
  y: number,
): FarmObstacle {
  const list = (world.farm.obstacles ??= []);
  const tree: FarmObstacle = {
    id: `ftree_${randomUUID().slice(0, 6)}`,
    kind: "tree",
    x,
    y,
    species,
    stage: 0,
    ageDays: 0,
    seed: Math.floor(hash2d(x, y, list.length + 17) * 10000),
  };
  list.push(tree);
  return tree;
}

/** 每日 06:00：推进未成熟用材树生长（4 天成熟），并在空闲槽位小概率自然刷出树苗或石头 */
export function tickFarmObstaclesAtDawn(
  world: Pick<World, "day" | "farm" | "farmUpgrades" | "townProjects">,
  canSpawnAt: (x: number, y: number) => boolean,
): { matured: number; spawnedTrees: number; spawnedRocks: number } {
  const list = (world.farm.obstacles ??= []);
  let matured = 0;
  for (const ob of list) {
    if (ob.kind !== "tree") continue;
    const prevStage = ob.stage ?? 2;
    if (prevStage >= 2) continue;
    const age = (ob.ageDays ?? 0) + 1;
    ob.ageDays = age;
    const nextStage = age >= TIMBER_MATURE_DAYS ? 2 : age >= TIMBER_YOUNG_DAYS ? 1 : 0;
    ob.stage = nextStage;
    if (nextStage >= 2 && prevStage < 2) matured += 1;
  }

  const occupiedPlots = new Set(
    world.farm.plots.filter((p) => (p.map ?? "farm") === "farm").map((p) => `${p.x},${p.y}`),
  );
  const occupiedOrchard = new Set((world.farm.orchard ?? []).map((t) => `${t.x},${t.y}`));
  const occupiedObs = new Set(list.map((o) => `${o.x},${o.y}`));

  let treeCount = 0;
  let rockCount = 0;
  for (const ob of list) {
    if (ob.kind === "tree") treeCount += 1;
    else rockCount += 1;
  }

  let spawnedTrees = 0;
  let spawnedRocks = 0;
  for (let y = 2; y <= FARM_H - 3 && spawnedTrees + spawnedRocks < DAILY_SPAWN_CAP; y++) {
    for (let x = 2; x <= FARM_W - 3 && spawnedTrees + spawnedRocks < DAILY_SPAWN_CAP; x++) {
      if (treeCount >= MAX_NATURAL_TREES && rockCount >= MAX_NATURAL_ROCKS) break;
      const key = `${x},${y}`;
      if (occupiedPlots.has(key) || occupiedOrchard.has(key) || occupiedObs.has(key)) continue;
      if (isFarmCorridorOrYard(x, y)) continue;
      if (!canSpawnAt(x, y)) continue;
      const roll = hash2d(x, y, world.day * 997 + 41);
      if (roll >= DAILY_SPAWN_CHANCE) continue;
      const isTree = hash2d(x, y, world.day * 521 + 13) < 0.65;
      if (isTree && treeCount < MAX_NATURAL_TREES) {
        const species: FarmTreeSpecies = hash2d(x, y, world.day * 313 + 7) < 0.55 ? "pine" : "oak";
        list.push({
          id: `ftree_d${world.day}_${x}_${y}`,
          kind: "tree",
          x,
          y,
          species,
          stage: 0,
          ageDays: 0,
          seed: Math.floor(hash2d(x, y, world.day + 5) * 10000),
        });
        spawnedTrees += 1;
        treeCount += 1;
      } else if (!isTree && rockCount < MAX_NATURAL_ROCKS) {
        list.push({
          id: `frock_d${world.day}_${x}_${y}`,
          kind: "rock",
          x,
          y,
          seed: Math.floor(hash2d(x, y, world.day + 19) * 10000),
        });
        spawnedRocks += 1;
        rockCount += 1;
      }
      occupiedObs.add(key);
    }
  }
  return { matured, spawnedTrees, spawnedRocks };
}

export function farmObstacleSummary(world: Pick<World, "farm">) {
  const list = world.farm.obstacles ?? [];
  let matureTrees = 0;
  let growingTrees = 0;
  let rocks = 0;
  for (const ob of list) {
    if (ob.kind === "tree") {
      if ((ob.stage ?? 2) >= 2) matureTrees += 1;
      else growingTrees += 1;
    } else {
      rocks += 1;
    }
  }
  return { total: list.length, matureTrees, growingTrees, rocks };
}

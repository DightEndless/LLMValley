// ============================================================
// 自由开垦与动态四连通农田分块
//
// 设计原则：
//   1. 保留原有北/东/南三片预设农田（330 格）的完整兼容；
//   2. 允许在农场空草地上自由开垦，动态生成 Plot（area: "free"）；
//   3. 对所有已开垦或有作物的格子做 4-连通分量聚类，稳定排序编号为
//      1号田、2号田……，自动生成相对地标方位标签，并挂载自定义田名。
// ============================================================

import { FARM_BUILDINGS, FARM_EXITS, FARM_H, FARM_HOUSE_DOOR, FARM_POND, FARM_W, TREES } from "../data/farm-map.ts";
import { COTTAGES } from "../data/town-life.ts";
import { FARM_GREENHOUSE_BUILDING, FARM_GREENHOUSE_POS } from "./greenhouse.ts";
import { farmObstacleAt } from "./farm-obstacles.ts";
import { isLivestockBuildingTile } from "./livestock.ts";
import { isWorkshopShedTile } from "./workshop-sheds.ts";
import { isWalkableCell, MAP_LANDING, route } from "./navigation.ts";
import type { AreaId, Bot, Plot, Position, World } from "../types.ts";

export const PRESET_AREA_LABEL: Record<AreaId, string> = {
  north_field: "北边田",
  east_field: "东边田",
  south_field: "南边田",
};

const PRESET_ALIASES: Record<string, AreaId> = {
  north_field: "north_field",
  east_field: "east_field",
  south_field: "south_field",
  北边田: "north_field",
  东边田: "east_field",
  南边田: "south_field",
  北田: "north_field",
  东田: "east_field",
  南田: "south_field",
};

const TREE_SET = new Set(TREES.map((t) => `${t.x},${t.y}`));
const EXIT_POINTS = Object.values(FARM_EXITS);
const DOOR_POINTS = [
  FARM_HOUSE_DOOR,
  ...COTTAGES.map((c) => ({ x: c.position.x, y: c.position.y })),
];

const DIRS_4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const COMPASS_8 = ["东", "东南", "南", "西南", "西", "西北", "北", "东北"] as const;

const FARM_LANDMARKS = [
  { name: "农舍", x: 28, y: 7 },
  { name: "北侧小屋", x: 40, y: 6 },
  { name: "西侧小屋", x: 9, y: 25 },
  { name: "池塘", x: 40, y: 33 },
] as const;

export interface FarmPatch {
  /** 顺序编号（从 1 开始） */
  index: number;
  /** 编号标签，如 "1号田" */
  idLabel: string;
  /** 自定义田名，如 "草莓圃" */
  customName?: string;
  /** 组合展示名，如 "1号田「草莓圃」" 或 "1号田" */
  displayName: string;
  /** 相对地标方位描述，如 "农舍南"、"池塘西"、"北坡"、"西侧空地" */
  landmarkLabel: string;
  /** 连通块左上锚点坐标 "x,y" */
  anchorKey: string;
  /** 几何中心坐标 */
  center: { x: number; y: number };
  /** 包围盒 */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** 连通块内的全部已开垦/有作物地块（按 y、x 升序） */
  plots: Plot[];
}

export interface ResolvedField {
  kind: "preset" | "patch";
  /** 用于动作 target 与连续作业判断的稳定标识 */
  targetId: string;
  /** 面向日志与提示词的名称 */
  label: string;
  /** 目标地块集合 */
  plots: Plot[];
  presetArea?: AreaId;
  patch?: FarmPatch;
}

export const coordKey = (x: number, y: number): string => `${x},${y}`;

/** 解析预设农田代号或中文名 */
export function resolvePresetArea(raw: unknown): AreaId | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return Object.hasOwn(PRESET_ALIASES, s) ? PRESET_ALIASES[s]! : null;
}

/** 清理用户或模型传入的田块名称（去除外层书名号/引号与多余空白） */
export function sanitizePatchName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/^[「『"“']+|[」』"”']+$/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 24);
}

/**
 * 判断农场整数坐标 (x, y) 是否允许开垦：
 * 须位于 [2..FARM_W-3, 2..FARM_H-3] 内，且不与建筑、农舍/小屋门口 1 格净空、
 * 池塘、树木或地图出入口重叠。
 */
export function isFarmTillable(world: World, x: number, y: number): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (x < 2 || x > FARM_W - 3 || y < 2 || y > FARM_H - 3) return false;

  // 建筑占地（含带小数宽高的出货箱，及建成后的反季农场温室）
  const hasGh = world.farmUpgrades?.includes("farm_greenhouse") || (world.townProjects?.farmGreenhouse?.tier ?? 0) >= 1;
  const buildings = hasGh ? [...FARM_BUILDINGS, FARM_GREENHOUSE_BUILDING] : FARM_BUILDINGS;
  for (const b of buildings) {
    if (
      x >= Math.floor(b.x) &&
      x < Math.ceil(b.x + b.w) &&
      y >= Math.floor(b.y) &&
      y < Math.ceil(b.y + b.h)
    ) {
      return false;
    }
  }
  if (hasGh && Math.abs(x - FARM_GREENHOUSE_POS.x) <= 1 && Math.abs(y - FARM_GREENHOUSE_POS.y) <= 1) {
    return false;
  }

  // 农舍门口与独居小屋门口周围 1 格净空
  for (const door of DOOR_POINTS) {
    if (Math.abs(x - door.x) <= 1 && Math.abs(y - door.y) <= 1) {
      return false;
    }
  }

  // 池塘水域
  if (
    x >= FARM_POND.x &&
    x < FARM_POND.x + FARM_POND.w &&
    y >= FARM_POND.y &&
    y < FARM_POND.y + FARM_POND.h
  ) {
    return false;
  }

  // 固定树木、农场荒地树石、工坊棚地坪、畜舍及围栏与农场出入口
  if (TREE_SET.has(coordKey(x, y))) return false;
  if (farmObstacleAt(world, x, y)) return false;
  if (isWorkshopShedTile(world, x, y)) return false;
  if (isLivestockBuildingTile(world, x, y)) return false;
  for (const exit of EXIT_POINTS) {
    if (Math.abs(x - exit.x) <= 1 && Math.abs(y - exit.y) <= 1) return false;
  }

  return isWalkableCell({ map: "farm", x, y });
}

function baseLandmarkLabel(cx: number, cy: number): string {
  if (cy <= 8 && cx >= 12 && cx <= 23) return "北坡";
  if (cy <= 9 && cx < 12) return "西北坡";
  if (cx <= 9 && cy >= 10 && cy <= 20) return "西侧空地";
  if (cx <= 11 && cy >= 31) return "西南空地";
  if (cx >= 43 && cy >= 11 && cy <= 18) return "东路口南";

  let nearest: typeof FARM_LANDMARKS[number] = FARM_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of FARM_LANDMARKS) {
    const d = Math.hypot(cx - lm.x, cy - lm.y);
    if (d < bestDist) {
      bestDist = d;
      nearest = lm;
    }
  }

  if (bestDist > 16) {
    if (cy < 18) return cx < 25 ? "中北草地" : "东北空地";
    if (cy > 28) return cx < 25 ? "南侧草地" : "东南空地";
    return cx < 25 ? "中部西侧" : "中部东侧";
  }

  const dx = cx - nearest.x;
  const dy = cy - nearest.y;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return `${nearest.name}旁`;
  const sector = (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) + 8) % 8;
  return `${nearest.name}${COMPASS_8[sector]}`;
}

function disambiguateLabels(patches: FarmPatch[]): void {
  const groups = new Map<string, FarmPatch[]>();
  for (const p of patches) {
    const list = groups.get(p.landmarkLabel);
    if (list) list.push(p);
    else groups.set(p.landmarkLabel, [p]);
  }
  for (const [base, list] of groups) {
    if (list.length <= 1) continue;
    const xs = list.map((p) => p.center.x);
    const ys = list.map((p) => p.center.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    if (spanX >= spanY) {
      const sorted = [...list].sort((a, b) => a.center.x - b.center.x || a.index - b.index);
      if (sorted.length === 2) {
        sorted[0]!.landmarkLabel = `${base}偏西`;
        sorted[1]!.landmarkLabel = `${base}偏东`;
      } else {
        sorted.forEach((p, idx) => {
          const tag = idx === 0 ? "西段" : idx === sorted.length - 1 ? "东段" : `中段${idx}`;
          p.landmarkLabel = `${base}${tag}`;
        });
      }
    } else {
      const sorted = [...list].sort((a, b) => a.center.y - b.center.y || a.index - b.index);
      if (sorted.length === 2) {
        sorted[0]!.landmarkLabel = `${base}偏北`;
        sorted[1]!.landmarkLabel = `${base}偏南`;
      } else {
        sorted.forEach((p, idx) => {
          const tag = idx === 0 ? "北段" : idx === sorted.length - 1 ? "南段" : `中段${idx}`;
          p.landmarkLabel = `${base}${tag}`;
        });
      }
    }
  }
}

/**
 * 计算当前农场所有已开垦或种有作物的 4-连通田块，
 * 按从上到下、从左到右确定性编号为 1号田、2号田……，并关联地标方位与自定义名称。
 */
export function computeFarmPatches(world: World): FarmPatch[] {
  const activeByKey = new Map<string, Plot>();
  for (const plot of world.farm.plots) {
    if ((!plot.map || plot.map === "farm") && (plot.tilled || plot.crop)) {
      activeByKey.set(coordKey(plot.x, plot.y), plot);
    }
  }
  if (activeByKey.size === 0) return [];

  const visited = new Set<string>();
  const components: Plot[][] = [];

  for (const [startKey, startPlot] of activeByKey) {
    if (visited.has(startKey)) continue;
    visited.add(startKey);
    const comp: Plot[] = [startPlot];
    for (let head = 0; head < comp.length; head++) {
      const cur = comp[head]!;
      for (const [dx, dy] of DIRS_4) {
        const nk = coordKey(cur.x + dx, cur.y + dy);
        if (visited.has(nk)) continue;
        const neighbor = activeByKey.get(nk);
        if (!neighbor) continue;
        visited.add(nk);
        comp.push(neighbor);
      }
    }
    comp.sort((a, b) => a.y - b.y || a.x - b.x);
    components.push(comp);
  }

  // 按连通块最上行 y、最左列 x 确定性排序
  components.sort((a, b) => a[0]!.y - b[0]!.y || a[0]!.x - b[0]!.x);

  const fieldNames = world.farm.fieldNames;
  const nameEntries = fieldNames ? Object.entries(fieldNames) : [];

  const patches: FarmPatch[] = components.map((plots, idx) => {
    const index = idx + 1;
    const idLabel = `${index}号田`;
    const anchorKey = coordKey(plots[0]!.x, plots[0]!.y);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let sumX = 0;
    let sumY = 0;
    const memberKeys = new Set<string>();
    for (const p of plots) {
      memberKeys.add(coordKey(p.x, p.y));
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
      sumX += p.x;
      sumY += p.y;
    }
    const center = { x: sumX / plots.length, y: sumY / plots.length };
    const landmarkLabel = baseLandmarkLabel(center.x, center.y);

    // 关联属于该连通块的自定义田名（若两块命名田合并，取最后写入的有效名称）
    let customName: string | undefined;
    for (const [anchor, rawName] of nameEntries) {
      if (memberKeys.has(anchor)) {
        const cleaned = sanitizePatchName(rawName);
        if (cleaned) customName = cleaned;
      }
    }

    const displayName = customName && !/^\d+号田$/u.test(customName) ? `${idLabel}「${customName}」` : idLabel;
    return {
      index,
      idLabel,
      ...(customName ? { customName } : {}),
      displayName,
      landmarkLabel,
      anchorKey,
      center,
      bounds: { minX, minY, maxX, maxY },
      plots,
    };
  });

  disambiguateLabels(patches);
  return patches;
}

/**
 * 为指定连通田块设置或更新自定义名称，并将锚点收敛到该连通块的左上角格子（两田合并时自动清理旧锚点）。
 */
export function setPatchName(world: World, patch: Pick<FarmPatch, "plots">, name: string): void {
  const sorted = [...patch.plots].sort((a, b) => a.y - b.y || a.x - b.x);
  if (!sorted.length) return;
  const cleaned = sanitizePatchName(name);
  const memberKeys = new Set(sorted.map((p) => coordKey(p.x, p.y)));
  const fieldNames = { ...(world.farm.fieldNames ?? {}) };
  for (const key of Object.keys(fieldNames)) {
    if (memberKeys.has(key)) delete fieldNames[key];
  }
  if (cleaned) {
    const anchor = coordKey(sorted[0]!.x, sorted[0]!.y);
    fieldNames[anchor] = cleaned;
  }
  if (Object.keys(fieldNames).length > 0) {
    world.farm.fieldNames = fieldNames;
  } else {
    delete world.farm.fieldNames;
  }
}

/** 合并或扩垦后，把已有自定义田名的锚点归一到各自连通块的规范左上角格 */
export function normalizeFieldNames(world: World): void {
  if (!world.farm.fieldNames) return;
  const patches = computeFarmPatches(world);
  const next: Record<string, string> = {};
  for (const patch of patches) {
    if (patch.customName) {
      next[patch.anchorKey] = patch.customName;
    }
  }
  if (Object.keys(next).length > 0) {
    world.farm.fieldNames = next;
  } else {
    delete world.farm.fieldNames;
  }
}

function patchDistanceToPoint(patch: FarmPatch, pt: { x: number; y: number }): number {
  let best = Infinity;
  for (const p of patch.plots) {
    const d = Math.abs(p.x - pt.x) + Math.abs(p.y - pt.y);
    if (d < best) best = d;
  }
  return best;
}

/**
 * 解析农事目标田块：
 * 支持预设区域（north_field / 北边田等）、动态编号（"1号田" / "1"）、
 * 自定义田名（"草莓圃"）、方位标签，以及 "here" / "附近" / "原地"（最近已耕田块）。
 */
export function resolveFieldPlots(world: World, bot: Bot, areaInput: unknown): ResolvedField | null {
  const raw = String(areaInput ?? "").trim();
  if (!raw) return null;

  const preset = resolvePresetArea(raw);
  if (preset) {
    return {
      kind: "preset",
      presetArea: preset,
      targetId: preset,
      label: PRESET_AREA_LABEL[preset],
      plots: world.farm.plots.filter((p) => p.area === preset),
    };
  }
  if (raw.toLowerCase() === "north_annex" || raw === "北方新田" || raw === "新田") {
    const annexPlots = world.farm.plots.filter((p) => p.map === "north_annex");
    if (!annexPlots.length) return null;
    return {
      kind: "preset",
      targetId: "north_annex",
      label: "北方新田",
      plots: annexPlots,
    };
  }
  if (["farm_greenhouse", "农场温室", "反季温室", "温室", "greenhouse"].includes(raw.toLowerCase())) {
    const ghPlots = world.farm.plots.filter((p) => p.map === "farm_greenhouse");
    if (!ghPlots.length) return null;
    return {
      kind: "preset",
      targetId: "farm_greenhouse",
      label: "农场温室",
      plots: ghPlots,
    };
  }

  const patches = computeFarmPatches(world);
  if (!patches.length) return null;

  const lower = raw.toLowerCase();
  const cleaned = sanitizePatchName(raw);
  const cleanedLower = cleaned.toLowerCase();

  // 1. "here" / "附近" / "原地" → 距离当前位置最近的已开垦田块
  if (["here", "附近", "原地", "身边", "当前", "这片田", "这里"].includes(lower)) {
    const ref = bot.position.map === "farm" ? bot.position : MAP_LANDING.farm;
    const nearest = [...patches].sort(
      (a, b) => patchDistanceToPoint(a, ref) - patchDistanceToPoint(b, ref) || a.index - b.index,
    )[0]!;
    return {
      kind: "patch",
      patch: nearest,
      targetId: `patch_${nearest.anchorKey}`,
      label: nearest.displayName,
      plots: nearest.plots,
    };
  }

  // 2. 编号匹配："1号田"、"2号田"、"1"、"第1块田"、"patch_1"
  const numMatch =
    /^(?:第\s*)?(\d+)\s*(?:号田|号地|块田|片田|号)?$/u.exec(cleaned) ??
    /^patch_(\d+)$/i.exec(cleaned);
  if (numMatch) {
    const idx = Number(numMatch[1]);
    const found = patches.find((p) => p.index === idx);
    if (found) {
      return {
        kind: "patch",
        patch: found,
        targetId: `patch_${found.anchorKey}`,
        label: found.displayName,
        plots: found.plots,
      };
    }
  }

  // 3. 自定义名称或组合展示名匹配（如 "草莓圃"、"1号田「草莓圃」"）
  const byCustom = patches.find(
    (p) =>
      (p.customName && p.customName.toLowerCase() === cleanedLower) ||
      p.displayName.toLowerCase() === lower ||
      p.idLabel === cleaned,
  );
  if (byCustom) {
    return {
      kind: "patch",
      patch: byCustom,
      targetId: `patch_${byCustom.anchorKey}`,
      label: byCustom.displayName,
      plots: byCustom.plots,
    };
  }

  // 4. 相对地标方位标签匹配（如 "池塘西"、"农舍南"）
  const byLandmark = patches.find((p) => p.landmarkLabel === cleaned);
  if (byLandmark) {
    return {
      kind: "patch",
      patch: byLandmark,
      targetId: `patch_${byLandmark.anchorKey}`,
      label: byLandmark.displayName,
      plots: byLandmark.plots,
    };
  }

  return null;
}

// ---------- 自由开垦与邻接扩垦选格 ----------

function activeCoordSet(world: World): Set<string> {
  const set = new Set<string>();
  for (const p of world.farm.plots) {
    if (p.tilled || p.crop) set.add(coordKey(p.x, p.y));
  }
  return set;
}

function touchesActive(active: Set<string>, x: number, y: number): boolean {
  for (const [dx, dy] of DIRS_4) {
    if (active.has(coordKey(x + dx, y + dy))) return true;
  }
  return false;
}

/**
 * 在 origin 附近挑选至多 count 格彼此 4-连通、紧凑成片的未耕草地坐标。
 * separateFromExisting 为 true 时优先与已有田块保持至少 1 格间隔，方便开出独立新田。
 */
export function selectNewPatchCoords(
  world: World,
  origin: { x: number; y: number },
  count: number,
  options: { separateFromExisting?: boolean; reachableFrom?: Position; here?: boolean } = {},
): Array<{ x: number; y: number }> {
  if (count <= 0) return [];
  const active = activeCoordSet(world);
  const canUse = (x: number, y: number, strictSeparate: boolean): boolean => {
    if (!isFarmTillable(world, x, y)) return false;
    if (active.has(coordKey(x, y))) return false;
    if (strictSeparate && touchesActive(active, x, y)) return false;
    return true;
  };

  const trySelect = (strictSeparate: boolean): Array<{ x: number; y: number }> => {
    const ox = Math.round(origin.x);
    const oy = Math.round(origin.y);
    const candidates: Array<{ x: number; y: number; dist: number }> = [];
    for (let y = 2; y <= FARM_H - 3; y++) {
      for (let x = 2; x <= FARM_W - 3; x++) {
        if (!canUse(x, y, strictSeparate)) continue;
        candidates.push({ x, y, dist: Math.abs(x - ox) + Math.abs(y - oy) });
      }
    }
    if (!candidates.length) return [];
    candidates.sort((a, b) => a.dist - b.dist || a.y - b.y || a.x - b.x);

    // 先试最接近方形的整畦；质数和狭窄空地仍用连通扩张。
    const available = new Set(candidates.map(p => coordKey(p.x, p.y)));
    let h = Math.floor(Math.sqrt(count));
    while (h > 1 && count % h) h--;
    if (h > 1 || count <= 4) {
      const w = count / h;
      for (const { x, y } of candidates) {
        for (const [width, height] of [[w, h], [h, w]] as const) {
          if (options.here && (ox < x || oy < y || ox >= x + width || oy >= y + height)) continue;
          const row = Array.from({ length: count }, (_, i) => ({
            x: x + i % width, y: y + Math.floor(i / width),
          }));
          if (!row.every(p => available.has(coordKey(p.x, p.y)))) continue;
          if (options.reachableFrom && !route(options.reachableFrom, { map: "farm", x, y })) continue;
          return row;
        }
      }
    }

    // 找到一个连通可用区足够大且可走到的起点（若没有够 count 的，退而求其次选最大的）
    let bestCluster: Array<{ x: number; y: number }> = [];
    const checkedSeeds = new Set<string>();

    for (const seed of candidates) {
      const sk = coordKey(seed.x, seed.y);
      if (checkedSeeds.has(sk)) continue;
      if (options.reachableFrom && !route(options.reachableFrom, { map: "farm", x: seed.x, y: seed.y })) {
        checkedSeeds.add(sk);
        continue;
      }
      const grown = growCompactCluster(seed, count, (x, y) => canUse(x, y, strictSeparate));
      if (grown.length >= count) return grown;
      if (grown.length > bestCluster.length) bestCluster = grown;
      for (const c of grown) checkedSeeds.add(coordKey(c.x, c.y));
    }
    return bestCluster;
  };

  if (options.separateFromExisting) {
    const separated = trySelect(true);
    if (separated.length > 0) return separated;
  }
  return trySelect(false);
}

function growCompactCluster(
  seed: { x: number; y: number },
  count: number,
  allowed: (x: number, y: number) => boolean,
): Array<{ x: number; y: number }> {
  const idealW = Math.ceil(Math.sqrt(count));
  const idealH = Math.ceil(count / idealW);
  const selected: Array<{ x: number; y: number }> = [{ x: seed.x, y: seed.y }];
  const selectedSet = new Set<string>([coordKey(seed.x, seed.y)]);
  let minX = seed.x;
  let maxX = seed.x;
  let minY = seed.y;
  let maxY = seed.y;

  while (selected.length < count) {
    const frontierMap = new Map<string, { x: number; y: number }>();
    for (const cur of selected) {
      for (const [dx, dy] of DIRS_4) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nk = coordKey(nx, ny);
        if (selectedSet.has(nk) || frontierMap.has(nk) || !allowed(nx, ny)) continue;
        frontierMap.set(nk, { x: nx, y: ny });
      }
    }
    if (frontierMap.size === 0) break;

    const frontier = [...frontierMap.values()];
    frontier.sort((a, b) => {
      const aInBox = a.x >= seed.x && a.x < seed.x + idealW && a.y >= seed.y && a.y < seed.y + idealH ? 0 : 1;
      const bInBox = b.x >= seed.x && b.x < seed.x + idealW && b.y >= seed.y && b.y < seed.y + idealH ? 0 : 1;
      if (aInBox !== bInBox) return aInBox - bInBox;

      const aNeighbors = DIRS_4.reduce((n, [dx, dy]) => n + (selectedSet.has(coordKey(a.x + dx, a.y + dy)) ? 1 : 0), 0);
      const bNeighbors = DIRS_4.reduce((n, [dx, dy]) => n + (selectedSet.has(coordKey(b.x + dx, b.y + dy)) ? 1 : 0), 0);
      if (aNeighbors !== bNeighbors) return bNeighbors - aNeighbors;

      const aArea = (Math.max(maxX, a.x) - Math.min(minX, a.x) + 1) * (Math.max(maxY, a.y) - Math.min(minY, a.y) + 1);
      const bArea = (Math.max(maxX, b.x) - Math.min(minX, b.x) + 1) * (Math.max(maxY, b.y) - Math.min(minY, b.y) + 1);
      if (aArea !== bArea) return aArea - bArea;

      return a.y - b.y || a.x - b.x;
    });

    const pick = frontier[0]!;
    selected.push(pick);
    selectedSet.add(coordKey(pick.x, pick.y));
    if (pick.x < minX) minX = pick.x;
    if (pick.x > maxX) maxX = pick.x;
    if (pick.y < minY) minY = pick.y;
    if (pick.y > maxY) maxY = pick.y;
  }

  return selected;
}

/**
 * 沿已有连通田块四邻接向外扩垦至多 count 格可耕空草地，优先补齐规整矩形边缘。
 */
export function selectPatchExpansionCoords(
  world: World,
  patch: Pick<FarmPatch, "plots">,
  count: number,
): Array<{ x: number; y: number }> {
  if (count <= 0 || !patch.plots.length) return [];
  const active = activeCoordSet(world);
  const memberSet = new Set(patch.plots.map((p) => coordKey(p.x, p.y)));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of patch.plots) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const selected: Array<{ x: number; y: number }> = [];
  const canExpand = (x: number, y: number): boolean => {
    const k = coordKey(x, y);
    return !active.has(k) && !memberSet.has(k) && isFarmTillable(world, x, y);
  };

  const otherFields = new Set([...active].filter(k => !memberSet.has(k)));

  while (selected.length < count) {
    const frontierMap = new Map<string, { x: number; y: number }>();
    for (const key of memberSet) {
      const [xs, ys] = key.split(",");
      const cx = Number(xs);
      const cy = Number(ys);
      for (const [dx, dy] of DIRS_4) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nk = coordKey(nx, ny);
        if (frontierMap.has(nk) || !canExpand(nx, ny)) continue;
        frontierMap.set(nk, { x: nx, y: ny });
      }
    }
    if (frontierMap.size === 0) break;

    const frontier = [...frontierMap.values()];
    frontier.sort((a, b) => {
      const aInside = a.x >= minX && a.x <= maxX && a.y >= minY && a.y <= maxY ? 0 : 1;
      const bInside = b.x >= minX && b.x <= maxX && b.y >= minY && b.y <= maxY ? 0 : 1;
      if (aInside !== bInside) return aInside - bInside;

      const gap = Number(touchesActive(otherFields, a.x, a.y)) - Number(touchesActive(otherFields, b.x, b.y));
      if (gap) return gap;
      if (aInside) {
        const area = (p: typeof a) => (Math.max(maxX,p.x)-Math.min(minX,p.x)+1) *
          (Math.max(maxY,p.y)-Math.min(minY,p.y)+1);
        if (area(a) !== area(b)) return area(a) - area(b);
      }

      const aNeighbors = DIRS_4.reduce((n, [dx, dy]) => n + (memberSet.has(coordKey(a.x + dx, a.y + dy)) ? 1 : 0), 0);
      const bNeighbors = DIRS_4.reduce((n, [dx, dy]) => n + (memberSet.has(coordKey(b.x + dx, b.y + dy)) ? 1 : 0), 0);
      if (aNeighbors !== bNeighbors) return bNeighbors - aNeighbors;

      const aArea = (Math.max(maxX, a.x) - Math.min(minX, a.x) + 1) * (Math.max(maxY, a.y) - Math.min(minY, a.y) + 1);
      const bArea = (Math.max(maxX, b.x) - Math.min(minX, b.x) + 1) * (Math.max(maxY, b.y) - Math.min(minY, b.y) + 1);
      if (aArea !== bArea) return aArea - bArea;

      return a.y - b.y || a.x - b.x;
    });

    const pick = frontier[0]!;
    selected.push(pick);
    memberSet.add(coordKey(pick.x, pick.y));
    if (pick.x < minX) minX = pick.x;
    if (pick.x > maxX) maxX = pick.x;
    if (pick.y < minY) minY = pick.y;
    if (pick.y > maxY) maxY = pick.y;
  }

  return selected;
}

/**
 * 确保坐标对应的 Plot 对象存在于 world.farm.plots 中：
 * 若已有预设格或自由格则直接复用，否则动态创建 area="free" 的新 Plot。
 */
export function ensurePlotsAt(world: World, coords: ReadonlyArray<{ x: number; y: number }>): Plot[] {
  const byKey = new Map<string, Plot>();
  for (const p of world.farm.plots) {
    byKey.set(coordKey(p.x, p.y), p);
  }
  return coords.map(({ x, y }) => {
    const key = coordKey(x, y);
    const existing = byKey.get(key);
    if (existing) return existing;
    const created: Plot = {
      id: `free_${x}_${y}`,
      area: "free",
      x,
      y,
      tilled: false,
      wateredToday: false,
    };
    world.farm.plots.push(created);
    byKey.set(key, created);
    return created;
  });
}

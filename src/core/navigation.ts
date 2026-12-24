import { interiorVisualBlockedCells } from "../../client/shared/interior-geometry.ts";
import { FARM_BUILDINGS, FARM_EXITS, FARM_H, FARM_POND, FARM_W, TREES, isFarmPublicRoad } from "../data/farm-map.ts";
import { GREAT_HOUSE, INTERIORS, interiorGuest, interiorWalls } from "../data/interiors.ts";
import { buildTownBlueprint, TOWN_ENTRANCE } from "../data/town.ts";
import { BEACH, LAKE, WATERFRONTS } from "../data/waterfront.ts";
import { FOREST, MOUNTAIN, UPLANDS } from "../data/uplands.ts";
import type { MapId, Position } from "../types.ts";

type Cell = Pick<Position, "x" | "y">;
export interface Grid {
  width: number;
  height: number;
  blocked: Set<number>;
  /** 道路/小径/桥梁等优先格：等长最短路中优先走道路，不增加额外步数 */
  preferred?: Set<number>;
}

const ROAD_STEP_COST = 0.999;
const ROAD_TILE_KINDS = new Set([
  "road_stone", "road_dirt", "road_cobble", "stairs_stone",
  "bridge_wood", "bridge_stone", "path", "boardwalk", "plaza", "cobble",
]);

const neighbors = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const distance = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const index = (g: Grid, p: Cell) => p.y * g.width + p.x;
const inside = (g: Grid, { x, y }: Cell) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < g.width && y >= 0 && y < g.height;

/** 四邻接 A*：保持严格最短步数，等长路径优先走道路与主通道。 */
export function findPath(grid: Grid, from: Cell, to: Cell): Cell[] | null {
  if (!inside(grid, from) || !inside(grid, to)) return null;
  const start = index(grid, from);
  const end = index(grid, to);
  if (grid.blocked.has(end)) return null;
  const costs = new Float64Array(grid.width * grid.height).fill(Infinity);
  const previous = new Int32Array(costs.length).fill(-1);
  const cell = (id: number): Cell => ({ x: id % grid.width, y: Math.floor(id / grid.width) });
  const open = new Set([start]);
  costs[start] = 0;

  // 允许旧存档从已变成障碍的起始格走出来；不允许走进障碍。
  while (open.size > 0) {
    let best = -1, bestF = Infinity, bestH = Infinity;
    for (const id of open) {
      const h = distance(cell(id), to) * ROAD_STEP_COST;
      const f = costs[id]! + h;
      if (f < bestF || (f === bestF && h < bestH)) {
        best = id; bestF = f; bestH = h;
      }
    }
    if (best === end) {
      const path: Cell[] = [];
      for (let id = end; id !== -1; id = previous[id]!) path.push(cell(id));
      return path.reverse();
    }
    open.delete(best);
    const p = cell(best);
    for (const [dx, dy] of neighbors) {
      const next = { x: p.x + dx, y: p.y + dy };
      if (!inside(grid, next)) continue;
      const id = index(grid, next);
      const step = grid.preferred?.has(id) ? ROAD_STEP_COST : 1;
      const cost = costs[best]! + step;
      if (grid.blocked.has(id) || cost >= costs[id]!) continue;
      previous[id] = best;
      costs[id] = cost;
      open.add(id);
    }
  }
  return null;
}

function makeGrid(
  width: number,
  height: number,
  points: readonly Cell[],
  rectangles: readonly (Cell & { w: number; h: number })[],
  preferredPoints?: readonly Cell[],
): Grid {
  const grid: Grid = { width, height, blocked: new Set() };
  for (const p of points) grid.blocked.add(index(grid, p));
  for (const { x, y, w, h } of rectangles) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) grid.blocked.add(index(grid, { x: col, y: row }));
    }
  }
  if (preferredPoints?.length) {
    const pref = new Set<number>();
    for (const p of preferredPoints) {
      if (inside(grid, p)) pref.add(index(grid, p));
    }
    grid.preferred = pref;
  }
  return grid;
}

const farmCorridors: Cell[] = [];
for (let x = 0; x < FARM_W; x++) {
  for (let y = 18; y <= 21; y++) farmCorridors.push({ x, y });
}
for (let y = 0; y < FARM_H; y++) {
  for (let x = 24; x <= 26; x++) farmCorridors.push({ x, y });
}

const town = buildTownBlueprint();
const grids: Partial<Record<MapId, Grid>> = {
  farm: makeGrid(FARM_W, FARM_H, TREES, [...FARM_BUILDINGS, FARM_POND], farmCorridors),
  north_annex: makeGrid(40, 26, [], []),
  town: makeGrid(town.width, town.height, [
    ...town.tiles.filter((tile) => tile.kind === "water"),
    ...town.props.filter((prop) => prop.type !== "arch_gate"),
  ], town.buildings, town.tiles.filter((tile) => ROAD_TILE_KINDS.has(tile.kind))),
};
const greatGrid=makeGrid(GREAT_HOUSE.width,GREAT_HOUSE.height,[],[
  ...interiorVisualBlockedCells(GREAT_HOUSE),...interiorWalls(GREAT_HOUSE),...GREAT_HOUSE.furniture.filter(f=>f.blocking!==false)
]);
for (const interior of Object.values(INTERIORS)) {
  grids[interior.id] = makeGrid(interior.width, interior.height, [], [
    ...interiorVisualBlockedCells(interior), ...interiorWalls(interior), ...interior.furniture.filter((f) => f.blocking !== false),
  ]);
}
for (const map of Object.values(WATERFRONTS)) {
  grids[map.id] = makeGrid(map.width, map.height, [
    ...map.tiles.filter((tile) => tile.kind === "water"),
    ...map.props.filter((prop) => prop.blocking),
  ], map.buildings, map.tiles.filter((tile) => ROAD_TILE_KINDS.has(tile.kind)));
}
for (const map of Object.values(UPLANDS)) {
  grids[map.id] = makeGrid(map.width, map.height, [
    ...map.tiles.filter((tile) => tile.kind === "shallow_water" || tile.kind === "cliff_ledge"),
    ...map.props.filter((prop) => prop.blocking),
  ], map.buildings, map.tiles.filter((tile) => ROAD_TILE_KINDS.has(tile.kind)));
}

export const OPEN_MAPS = ["farm", "house", "town", "beach", "lake", "forest", "mountain"] as const;
const OUTDOOR_LABELS = {
  farm: "农场", north_annex: "北方新田", town: "小镇", beach: "海滩", lake: "湖区",
  forest: "森林", mountain: "山区", river: "河边", mine: "矿洞",
};
export const MAP_LABEL = Object.assign({}, OUTDOOR_LABELS, Object.fromEntries(
  Object.values(INTERIORS).map(({ id, name }) => [id, `${name}（室内）`]),
)) as Record<MapId, string>;
export const NORTH_ANNEX_LANDING: Position = { map: "north_annex", x: 20, y: 24 };
export const MAP_LANDING = {
  farm: { map: "farm", x: 25, y: 20 },
  town: { map: "town", ...TOWN_ENTRANCE },
  house: interiorGuest(INTERIORS.house),
  beach: { map: "beach", ...BEACH.entrance },
  lake: { map: "lake", ...LAKE.entrance },
  forest: { map: "forest", ...FOREST.entrance },
  mountain: { map: "mountain", ...MOUNTAIN.entrance },
} satisfies Record<(typeof OPEN_MAPS)[number], Position>;

export const MAP_LINKS = [
  [{ map: "farm", ...FARM_EXITS.east }, MAP_LANDING.town],
  [{ map: "farm", ...FARM_EXITS.south }, { map: "beach", ...BEACH.exits.northwest }],
  [{ map: "town", ...town.exits.south }, { map: "beach", ...BEACH.exits.northeast }],
  [{ map: "farm", ...FARM_EXITS.west }, { map: "lake", ...LAKE.exits.east }],
  [{ map: "town", ...town.exits.east }, MAP_LANDING.forest],
  [{ map: "lake", ...LAKE.exits.north }, MAP_LANDING.mountain],
  [{ map: "farm", x: 35, y: 0 }, { map: "north_annex", x: 20, y: 25 }],
  ...Object.values(INTERIORS).map((interior) => [
    interior.outsideDoor, { map: interior.id, ...interior.door },
  ] as const),
] as const satisfies readonly (readonly [Position, Position])[];

export function gridPosition(p: Position): Position {
  return { map: p.map, x: Math.round(p.x), y: Math.round(p.y) };
}

/** 未开放地图或图外坐标不属于可行走格（北方新田支持向北无限扩建，允许 y <= 25 的任意整数行）。 */
export function isWalkableCell(p: Position,opts?:RouteOptions): boolean {
  if (p.map === "north_annex") {
    return Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.x < 40 && p.y <= 25;
  }
  const grid = gridFor(p.map,opts);
  return !!grid && inside(grid, p) && !grid.blocked.has(index(grid, p));
}

// Ground-level obstacles only; suspended spans leave the paths below open.
const footprints: Partial<Record<MapId, [string, (x:number,y:number)=>boolean][]>> = {
  town:[["hospital",(x,y)=>x>=51&&x<=60&&y<=4]],
  mountain:[["academy",(x,y)=>Math.hypot(x+.5-8,y+.5-2)<6.7 || (x>=6&&x<=9&&y<=9)]],
  lake:[["aqueduct",(x,y)=>x>=12&&x<=14&&y<=7]],
  forest:[["skywalk",(x,y)=>x>=30&&x<=32&&y>=26&&y<=31]],
  beach:[["museum",(x,y)=>x>=28&&x<=45&&y===0],
    ["breakwater",(x,y)=>x>=55&&x<=68&&y>=16&&y<=28&&Math.abs(Math.hypot(x+.5-57.6,y+.5-17.5)-9)<2]]
};
const builtGrids = new Map<string,Grid>();
function gridFor(map:MapId,opts?:RouteOptions){
  if(map==="house"&&opts?.expandedHouse)return greatGrid;
  const base=grids[map], projects=footprints[map];
  if(!base||!projects||!opts?.heritage)return base;
  const active=projects.filter(([id])=>opts.heritage?.[id]?.completedDay!==undefined);
  if(!active.length)return base;
  const key=active.map(([id])=>id).join(",");
  let grid=builtGrids.get(key);
  if(!grid){
    grid={...base,blocked:new Set(base.blocked)};
    for(let y=0;y<base.height;y++)for(let x=0;x<base.width;x++){
      if(active.some(([,covers])=>covers(x,y)))grid.blocked.add(y*base.width+x);
    }
    builtGrids.set(key,grid);
  }
  return grid;
}

function localPath(a: Position, b: Position, opts?:RouteOptions): Position[] | null {
  if (a.map === "north_annex") {
    const start = gridPosition(a);
    const end = gridPosition(b);
    if (!isWalkableCell(start) || !isWalkableCell(end)) return null;
    const path: Position[] = [{ map: "north_annex", x: start.x, y: start.y }];
    let cx = start.x;
    let cy = start.y;
    while (cx !== end.x) {
      cx += cx < end.x ? 1 : -1;
      path.push({ map: "north_annex", x: cx, y: cy });
    }
    while (cy !== end.y) {
      cy += cy < end.y ? 1 : -1;
      path.push({ map: "north_annex", x: cx, y: cy });
    }
    return path;
  }
  const grid = gridFor(a.map,opts);
  if (!grid) return null;
  const cells = findPath(grid, gridPosition(a), gridPosition(b));
  return cells?.map(({ x, y }) => ({ map: a.map, x, y })) ?? null;
}

/** 同图、沿可行走格的距离；不会隔着建筑或河面搭话。 */
export function withinWalkingSteps(a: Position, b: Position, steps: number): boolean {
  if (a.map !== b.map || distance(gridPosition(a), gridPosition(b)) > steps) return false;
  const path = localPath(a, b);
  return path !== null && path.length - 1 <= steps;
}

export const FOREST_SHORTCUT_LINK: readonly [Position, Position] = [
  { map: "farm", x: 47, y: 12 },
  MAP_LANDING.forest,
];

const gates = MAP_LINKS.flat();
const gatePaths = gates.map((a) => gates.map((b) => a.map === b.map ? localPath(a, b) : null));

const gatesWithForestShortcut = [...MAP_LINKS, FOREST_SHORTCUT_LINK].flat();
let cachedShortcutGatePaths: Array<Array<Position[] | null>> | null = null;
function getShortcutGatePaths(): Array<Array<Position[] | null>> {
  if (!cachedShortcutGatePaths) {
    cachedShortcutGatePaths = gatesWithForestShortcut.map((a) =>
      gatesWithForestShortcut.map((b) => a.map === b.map ? localPath(a, b) : null),
    );
  }
  return cachedShortcutGatePaths;
}

export interface RouteOptions {
  heritage?: Record<string,{completedDay?:number}>;
  expandedHouse?: boolean;
  forestShortcut?: boolean;
}

/** 图内用 A* 求精确距离；连接点图按总步数选路径，而非按经过几张图。 */
export function route(from: Position, to: Position, opts?: RouteOptions): Position[] | null {
  if (!grids[from.map] || !grids[to.map]) return null;
  const activeGates = opts?.forestShortcut ? gatesWithForestShortcut : gates;
  const activeGatePaths = opts?.forestShortcut ? getShortcutGatePaths() : gatePaths;
  const start = activeGates.length, end = start + 1;
  const nodes: Position[] = [...activeGates, gridPosition(from), gridPosition(to)];
  if(opts?.expandedHouse) for(let i=0;i<start;i++){
    if(nodes[i]!.map==="house") nodes[i]={map:"house",...GREAT_HOUSE.door};
  }
  const cost = nodes.map(() => Infinity);
  const legs: Array<{ via: number; path: Position[] } | undefined> = [];
  const open = new Set(nodes.keys());
  cost[start] = 0;

  while (open.size) {
    let at = -1, cheapest = Infinity;
    for (const i of open) {
      if (cost[i]! < cheapest) { at = i; cheapest = cost[i]!; }
    }
    if (at < 0) return null;
    if (at === end) {
      const parts: Position[][] = [];
      for (let i = end; i !== start;) {
        const leg = legs[i]!;
        parts.push(leg.path.slice(1));
        i = leg.via;
      }
      return [nodes[start]!, ...parts.reverse().flat()];
    }
    open.delete(at);
    const a = nodes[at]!;
    for (const i of open) {
      const b = nodes[i]!;
      const bothGates = at < start && i < start;
      const path = bothGates && (at ^ 1) === i ? [a, b] : a.map !== b.map ? null
        : bothGates && gridFor(a.map,opts)===grids[a.map] ? activeGatePaths[at]![i] : localPath(a,b,opts);
      if (!path || cheapest + path.length - 1 >= cost[i]!) continue;
      cost[i] = cheapest + path.length - 1;
      legs[i] = { via: at, path };
    }
  }
  return null;
}

// 门口换图也占一个步长；全程用同一个步速，向上取整为游戏分钟。
export function routeMinutes(path: readonly Position[]): number {
  return Math.ceil((path.length - 1) / 2);
}

/** NPC inter-map transit uses the public perimeter; local farm destinations retain normal access. */
export function routeNpc(from: Position, to: Position, opts?:RouteOptions): Position[] | null {
  const path = route(from, to,opts);
  if (!path) return null;
  const result: Position[] = [];
  for (let i = 0; i < path.length;) {
    if (path[i]!.map !== "farm") { result.push(path[i++]!); continue; }
    let end = i;
    while (end + 1 < path.length && path[end + 1]!.map === "farm") end++;
    const a = path[i]!, b = path[end]!;
    if (isFarmPublicRoad(a.x,a.y) && isFarmPublicRoad(b.x,b.y)) {
      const roadGrid: Grid = {width: FARM_W,height: FARM_H,blocked: new Set()};
      for (let y = 0; y < FARM_H; y++) for (let x = 0; x < FARM_W; x++) {
        if (!isFarmPublicRoad(x,y)) roadGrid.blocked.add(y * FARM_W + x);
      }
      const detour = findPath(roadGrid,a,b);
      if (!detour) throw new Error("农场公共道路不连通");
      result.push(...detour.map(p => ({...p,map:"farm" as const})));
    } else result.push(...path.slice(i,end + 1));
    i = end + 1;
  }
  return result;
}

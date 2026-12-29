import type { GameWorld } from "../core/world.ts";
import { gridPosition, isWalkableCell, MAP_LABEL, MAP_LINKS } from "../core/navigation.ts";
import { npcPose } from "../core/npcs.ts";
import { FARM_BUILDINGS, FARM_H, FARM_POND, FARM_W, TREES } from "../data/farm-map.ts";
import { INTERIORS, isInteriorMap } from "../data/interiors.ts";
import { buildTownBlueprint, buildingDoorPoint, type TownBuildingSpec } from "../data/town.ts";
import { RESOURCE_NODES, UPLANDS } from "../data/uplands.ts";
import { FISHING_SPOTS, WATERFRONTS } from "../data/waterfront.ts";
import type { Bot, Position } from "../types.ts";
import { renderPose } from "./action-timeline.ts";

type Cell = Pick<Position, "x" | "y">;
type Rect = Cell & { w: number; h: number };
type Point = Cell & { name: string; symbol: string };
const maps = {
  farm: { width: FARM_W, height: FARM_H, tiles: [], props: [], buildings: FARM_BUILDINGS },
  north_annex: { width: 40, height: 26, tiles: [], props: [], buildings: [] },
  town: buildTownBlueprint(),
  ...WATERFRONTS,
  ...UPLANDS,
};
const buildingNames: Record<string, string> = {
  shipping_bin: "出货箱", cottage_north: "北侧小屋", cottage_west: "西侧小屋",
  lighthouse: "灯塔", lake_boathouse: "湖边废屋（不可进入）", fish_hut: "渔夫小屋", forest_cabin: "森林木屋", mine_entrance: "矿洞入口",
};
const directions = ["正东", "东南", "正南", "西南", "正西", "西北", "正北", "东北"] as const;
const contains = ({ x, y, w, h }: Rect, p: Cell) => p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
const key = ({ x, y }: Cell) => `${x},${y}`;
const byCell = <T extends Cell>(points: readonly T[]) => new Map(points.map((point) => [key(point), point]));

function compass(origin: Cell, bounds: Rect, people: Point[], landmarks: Point[]): string {
  const nearest = (points: Point[]) => points.filter((p) => !contains(bounds, p)).map((p) => {
    const dx = p.x - origin.x, dy = p.y - origin.y;
    const sector = (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8;
    return { ...p, direction: directions[sector], steps: Math.abs(dx) + Math.abs(dy) };
  }).sort((a, b) => a.steps - b.steps).slice(0, 6);
  const groups = new Map<string, string>();
  const header = "【远处方位】";
  let length = header.length;
  for (const { direction, steps, name } of [...nearest(people), ...nearest(landmarks)]) {
    const label = `${direction}方约 ${steps} 步`;
    const chars = [...name];
    const shortName = chars.length > 24 ? chars.slice(0, 23).join("") + "…" : name;
    const previous = groups.get(label);
    const extra = shortName.length + (previous ? 1 : label.length + 2);
    if (length + extra > 290) continue;
    groups.set(label, previous ? `${previous}、${shortName}` : `${label}：${shortName}`);
    length += extra;
  }
  return [header, ...(groups.size ? groups.values() : ["视野外暂无同图地标或居民。"])].join("\n");
}

export function buildLocalTextView(world: GameWorld, bot: Bot): string {
  const origin = gridPosition(bot.position);
  const { map } = origin;
  const room = isInteriorMap(map) ? INTERIORS[map] : undefined;
  const outdoor = map in maps ? maps[map as keyof typeof maps] : undefined;
  const bounds = room ? { x: 0, y: 0, w: room.width, h: room.height }
    : { x: origin.x - 7, y: origin.y - 4, w: 15, h: 9 };
  const people = [
    ...[...world.bots.values()].filter((other) => other.id !== bot.id)
      .map((other) => ({ ...gridPosition(renderPose(world, other)), name: other.name, symbol: "B" })),
    ...[...world.npcs.values()].map((npc) => ({
      ...gridPosition(npcPose(npc, world.time)), name: `${npc.name}（${npc.role}）`, symbol: "N",
    })),
  ].filter((person) => person.map === map);
  const portals = MAP_LINKS.flatMap<{ point: Position; dest: Position }>(([a, b]) => a.map === map ? [{ point: a, dest: b }]
    : b.map === map ? [{ point: b, dest: a }] : []);
  const landmarks: Point[] = portals.map(({ point, dest }) => ({
    ...point, name: isInteriorMap(dest.map) ? `${INTERIORS[dest.map].name}门口` : `通往${MAP_LABEL[dest.map]}的出口`, symbol: "D",
  }));
  const portalCells = byCell(landmarks);
  const mapBuildings: readonly (Rect & { id: string; type: string; name?: string; facing?: TownBuildingSpec["facing"] })[] = outdoor?.buildings ?? [];
  for (const building of mapBuildings) {
    const point = building.facing ? gridPosition({ map, ...buildingDoorPoint({ ...building, facing: building.facing }) })
      : { x: Math.round(building.x + building.w / 2), y: Math.ceil(building.y + building.h) };
    if (portalCells.has(key(point)) || portals.some(({ dest }) =>
      isInteriorMap(dest.map) && INTERIORS[dest.map].buildingId === building.id)) continue;
    const name = ("name" in building && typeof building.name === "string" && building.name) || buildingNames[building.id] || buildingNames[building.type];
    if (name) landmarks.push({ ...point, name, symbol: (building.id === "shipping_bin" || building.id === "lake_boathouse") ? "." : "D" });
  }
  landmarks.push(
    ...FISHING_SPOTS.filter((spot) => spot.map === map).map((spot) => ({ ...spot, name: `${spot.name}（可钓）`, symbol: "*" })),
    ...RESOURCE_NODES.filter((node) => node.map === map && !world.usedResourceNodes.has(node.id))
      .map((node) => ({ ...node, name: `${node.name}（可采）`, symbol: "*" })),
  );
  const features = byCell(landmarks.filter((p) => p.symbol !== "."));
  const actors = byCell(people);
  const plots = map === "farm" || map === "north_annex"
    ? byCell(world.farm.plots.filter((p) => (p.map ?? "farm") === map))
    : undefined;
  const ground = byCell<Cell & { kind: string }>(outdoor?.tiles ?? []);
  const trees = byCell<Cell>(map === "farm" ? TREES : (outdoor?.props ?? [])
    .filter(({ type }) => /tree|pine/.test(type)));
  const cell = (p: Position): string => {
    const cursor = key(p);
    if (cursor === key(origin)) return room ? "★" : "@";
    const person = actors.get(cursor);
    if (person) return room ? "人" : person.symbol;
    if (room) {
      if (cursor === key(room.door)) return "门";
      return !isWalkableCell(p) || room.furniture.some((f) => f.type !== "rug" && contains(f, p)) ? "#" : ".";
    }
    if (!outdoor) return "X";
    if (map === "north_annex") {
      if (p.x < 0 || p.x >= outdoor.width || p.y >= outdoor.height) return "X";
    } else if (!contains({ x: 0, y: 0, w: outdoor.width, h: outdoor.height }, p)) {
      return "X";
    }
    const feature = features.get(cursor);
    if (feature) return feature.symbol;
    const plot = plots?.get(cursor);
    if (plot?.crop) return plot.crop.stage >= 4 ? "!" : plot.wateredToday ? "w" : "d";
    if (plot?.tilled) return ",";
    const tile = ground.get(cursor)?.kind ?? "";
    if (tile.includes("water") || (map === "farm" && contains(FARM_POND, p))) return "~";
    if (trees.has(cursor)) return "T";
    if (!isWalkableCell(p)) return "#";
    return /road|bridge|boardwalk|path|stairs|cobble|wood_deck/.test(tile) ? "=" : ".";
  };
  const rows = Array.from({ length: bounds.h }, (_, dy) => Array.from({ length: bounds.w }, (_, dx) =>
    cell({ map, x: bounds.x + dx, y: bounds.y + dy })).join(""));
  const legend = room ? "图例：★自己 人居民/其他住户 门出口 #墙/家具 .地板"
    : "图例：@自己 N居民 B其他住户 ~水 #障碍 T树 .地面 =路/桥/栈道 d待浇 w已浇 !成熟 ,空耕地 *可采/钓 D门/出口 X图外";
  return ["【周身视野】（上北下南，左西右东）", ...rows, legend, compass(origin, bounds, people, landmarks)].join("\n");
}

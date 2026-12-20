import { interiorVisualBlockedCells } from "../../client/shared/interior-geometry.ts";
import { MAP_LINKS } from "../core/navigation.ts";
import { FARM_BUILDINGS, FARM_H, FARM_W, TREES } from "../data/farm-map.ts";
import { INTERIORS, interiorWalls } from "../data/interiors.ts";
import { buildTownBlueprint } from "../data/town.ts";
import { FOREST, MOUNTAIN } from "../data/uplands.ts";
import { BEACH, LAKE } from "../data/waterfront.ts";
import type { Position } from "../types.ts";

const maps = {
  farm: { width: FARM_W, height: FARM_H, tiles: [], props: TREES,
    buildings: [...FARM_BUILDINGS, { x: 35, y: 29, w: 10, h: 8 }] },
  town: buildTownBlueprint(), beach: BEACH, lake: LAKE,
  forest: FOREST, mountain: MOUNTAIN,
};
export const key = ({ map, x, y }: Position) => `${map}:${x}:${y}`;
export const pos = (map: Position["map"], x: number, y: number): Position => ({ map, x, y });
export const gates = new Map<string, Position>(MAP_LINKS.flatMap(([a, b]) => [[key(a), b], [key(b), a]] as const));

const walkableCells = new Set<string>();
for (const [id, map] of Object.entries(maps)) {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles.some((t) => t.x === x && t.y === y && ["water", "shallow_water", "cliff_ledge"].includes(t.kind)) ||
          map.props.some((p) => p.x === x && p.y === y && !("blocking" in p && !p.blocking) && !("type" in p && p.type === "arch_gate")) ||
          map.buildings.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)) continue;
      walkableCells.add(key(pos(id as Position["map"], x, y)));
    }
  }
}
for (const interior of Object.values(INTERIORS)) {
  const obstacles = [...interiorVisualBlockedCells(interior), ...interiorWalls(interior), ...interior.furniture.filter((f) => f.blocking !== false)];
  for (let y = 0; y < interior.height; y++) {
    for (let x = 0; x < interior.width; x++) {
      if (!obstacles.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)) {
        walkableCells.add(key(pos(interior.id, x, y)));
      }
    }
  }
}

export const walkable = (p: Position) => walkableCells.has(key(p));

// 独立的逐格 BFS 基准，不复用运行时的 A* 或连接点图。
export function shortestSteps(from: Position, to: Position) {
  const queue: Array<[Position, number]> = [[from, 0]];
  const seen = new Set([key(from)]);
  for (let i = 0; i < queue.length; i++) {
    const [a, d] = queue[i]!;
    if (key(a) === key(to)) return d;
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => pos(a.map, a.x + dx!, a.y + dy!));
    const gate = gates.get(key(a));
    if (gate) next.push(gate);
    for (const b of next) {
      if (seen.has(key(b)) || !walkable(b)) continue;
      seen.add(key(b));
      queue.push([b, d + 1]);
    }
  }
  return Infinity;
}

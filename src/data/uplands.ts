import type { Item } from "../types.ts";
import { resourceItem } from "./items.ts";

type Point = { x: number; y: number };
type Ground = "grass" | "forest_floor" | "rock_floor" | "road_dirt" | "road_stone" |
  "shallow_water" | "bridge_wood" | "cliff_ledge";
type Facing = "up" | "right" | "down" | "left";
export interface ResourceNode extends Point {
  id: string;
  name: string;
  action: "forage" | "mine";
  facing: Facing;
  item: Item;
  sellPrice: number;
}

interface Upland {
  id: "forest" | "mountain";
  width: number;
  height: number;
  defaultGround: Ground;
  entrance: Point;
  exits: Record<string, Point>;
  tiles: Array<Point & { kind: Ground }>;
  buildings: Array<Point & { id: string; type: "forest_cabin" | "mine_entrance"; w: number; h: number; facing: "south" }>;
  props: Array<Point & { id?: string; type: "wild_tree" | "rock" | "reeds" | "berry_bush" | "stump_log" | "ore_node"; blocking: boolean; variant?: string }>;
  resourceNodes: ResourceNode[];
}

function tiles(width: number, height: number, base: Ground, groundAt: (x: number, y: number) => Ground): Upland["tiles"] {
  const result: Upland["tiles"] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const kind = groundAt(x, y);
      if (kind !== base) result.push({ x, y, kind });
    }
  }
  return result;
}

function props(type: "wild_tree" | "rock", points: ReadonlyArray<readonly [number, number]>, variant?: string) {
  return points.map(([x, y]) => ({ x, y, type, blocking: true, ...(variant ? { variant } : {}) }));
}

function resourceProps(nodes: readonly ResourceNode[], models: ReadonlyArray<{
  type: "reeds" | "berry_bush" | "stump_log" | "ore_node"; variant?: string;
}>): Upland["props"] {
  const offsets = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] } as const;
  return nodes.map((node, i) => {
    const [dx, dy] = offsets[node.facing];
    return { ...models[i]!, id: node.id, x: node.x + dx, y: node.y + dy, blocking: true };
  });
}

// 溪流将森林分为两片林地，只能从两条小径上的木桥过溪。
const creekX = (y: number) => 24 + Math.floor((y + 3) / 8);
const forestWest = { x: 0, y: 22 };
const forestNodes = [
  { id: "fern_glade", name: "蕨叶空地", action: "forage", x: 13, y: 23, facing: "right",
    ...resourceItem("wild_fern", 3) },
  { id: "berry_thicket", name: "浆果灌丛", action: "forage", x: 33, y: 14, facing: "right",
    ...resourceItem("wild_berry", 3) },
  { id: "mossy_grove", name: "苔藓林地", action: "forage", x: 41, y: 34, facing: "up",
    ...resourceItem("wild_mushroom", 2) },
  { id: "fallen_timber", name: "倒木林地", action: "forage", x: 10, y: 22, facing: "up",
    ...resourceItem("wood", 15) },
  { id: "pine_grove", name: "松林伐木点", action: "forage", x: 21, y: 14, facing: "right",
    ...resourceItem("wood", 15) },
  { id: "cedar_hollow", name: "雪松林地", action: "forage", x: 35, y: 22, facing: "up",
    ...resourceItem("wood", 15) },
] satisfies ResourceNode[];
export const FOREST = {
  id: "forest",
  width: 52,
  height: 44,
  defaultGround: "forest_floor",
  entrance: forestWest,
  exits: { west: forestWest },
  tiles: tiles(52, 44, "forest_floor", (x, y) => {
    const main = y === 22 && x <= 43;
    const loop = (y === 34 && x >= 13 && x <= 43) || ((x === 13 || x === 43) && y >= 22 && y <= 34);
    const spur = (x === 33 && y >= 12 && y <= 22) || (x === 21 && y >= 10 && y <= 22);
    if (x === creekX(y) || x === creekX(y) + 1) return main || loop ? "bridge_wood" : "shallow_water";
    return main || loop || spur ? "road_dirt" : "forest_floor";
  }),
  // 木屋在溪流西侧，避开溪水、树木与现有采集路线。
  buildings: [{ id: "forest_cabin_1", type: "forest_cabin", x: 18, y: 5, w: 6, h: 5, facing: "south" }],
  props: [
    ...props("wild_tree", [[4, 19], [8, 24], [10, 16], [12, 29], [16, 18], [18, 28], [19, 32],
      [22, 19], [22, 25], [24, 36], [31, 27], [33, 35], [36, 19], [36, 31], [40, 26], [47, 24]], "broadleaf"),
    ...props("wild_tree", [[5, 10], [9, 34], [13, 38], [17, 11], [20, 12], [22, 39], [29, 38],
      [30, 11], [34, 8], [37, 12], [39, 35], [43, 17], [45, 30], [46, 38], [48, 13]], "pine"),
    ...resourceProps(forestNodes, [
      { type: "reeds" },
      { type: "berry_bush", variant: "red" },
      { type: "stump_log" },
      { type: "stump_log" },
      { type: "stump_log" },
      { type: "stump_log" },
    ]),
  ],
  resourceNodes: forestNodes,
} satisfies Upland;

// 山脊上的两个垭口通往同一段步道；洞口只作地标，矿点都在露天。
const ridgeY = (x: number) => 16 + Math.floor((x - 9) / 9);
const mountainSouth = { x: 18, y: 35 };
const mountainNodes = [
  { id: "copper_ledge", name: "铜矿台地", action: "mine", x: 12, y: 27, facing: "up",
    ...resourceItem("copper_ore", 5) },
  { id: "iron_ridge", name: "铁矿山脊", action: "mine", x: 36, y: 15, facing: "right",
    ...resourceItem("iron_ore", 5) },
  { id: "quartz_outcrop", name: "石英露头", action: "mine", x: 26, y: 12, facing: "down",
    ...resourceItem("quartz", 3) },
  { id: "stone_quarry", name: "碎岩采石点", action: "mine", x: 18, y: 28, facing: "right",
    ...resourceItem("stone", 14) },
  { id: "clay_bank", name: "矿井外围黏土坑", action: "mine", x: 20, y: 27, facing: "up",
    ...resourceItem("clay", 6) },
] satisfies ResourceNode[];
export const MOUNTAIN = {
  id: "mountain",
  width: 48,
  height: 36,
  defaultGround: "rock_floor",
  entrance: mountainSouth,
  exits: { south: mountainSouth },
  tiles: tiles(48, 36, "rock_floor", (x, y) => {
    const trail = (x === 18 && y >= 12) || (y === 12 && x >= 18 && x <= 36) ||
      (x === 36 && y >= 12 && y <= 27) || (y === 27 && x >= 10 && x <= 36);
    if (trail) return "road_stone";
    if (y === ridgeY(x) || y === ridgeY(x) + 1 || (y < 5 && x >= 14)) return "cliff_ledge";
    if (y > 29 && x < 23) return "grass";
    return "rock_floor";
  }),
  buildings: [{ id: "old_mine_entrance", type: "mine_entrance", x: 27, y: 6, w: 7, h: 5, facing: "south" }],
  props: [
    ...props("rock", [[8, 24], [14, 28], [16, 23], [21, 29], [24, 24],
      [31, 23], [34, 25], [38, 15], [39, 22], [42, 27], [42, 12]]),
    ...props("wild_tree", [[8, 31], [12, 34], [15, 32], [21, 34], [23, 31], [27, 33]], "pine"),
    ...resourceProps(mountainNodes, ["copper", "iron", "crystal", "stone", "stone"].map((variant) => ({ type: "ore_node", variant }))),
  ],
  resourceNodes: mountainNodes,
} satisfies Upland;

export const UPLANDS = { forest: FOREST, mountain: MOUNTAIN };
export const RESOURCE_NODES = Object.values(UPLANDS).flatMap((map) =>
  map.resourceNodes.map((node) => ({ ...node, map: map.id })));

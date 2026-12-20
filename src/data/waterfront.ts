type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
type Ground = "grass" | "sand" | "path" | "water" | "boardwalk";
export type WaterfrontId = "beach" | "lake";
export interface FishingSpot extends Point {
  id: string;
  name: string;
  facing: "down" | "up" | "left" | "right";
}

interface Waterfront {
  id: WaterfrontId;
  width: number;
  height: number;
  defaultGround: Ground;
  entrance: Point;
  tiles: Array<Point & { kind: Ground }>;
  exits: Record<string, Point>;
  fishingSpots: FishingSpot[];
  buildings: Array<Rect & { id: string; type: "lighthouse" | "fish_hut"; facing: "south" }>;
  props: Array<Point & { type: "rock" | "pine" | "orca" | "crab" | "boat" | "reeds" | "shell"; blocking: boolean; rot?: number }>;
}

function tiles(width: number, height: number, base: Ground, groundAt: (x: number, y: number) => Ground) {
  const result: Waterfront["tiles"] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const kind = groundAt(x, y);
      if (kind !== base) result.push({ x, y, kind });
    }
  }
  return result;
}

const BEACH_EXITS = { northwest: { x: 13, y: 0 }, northeast: { x: 51, y: 0 } } as const;
const LAKE_EXITS = { east: { x: 43, y: 18 }, north: { x: 22, y: 0 } } as const;
const COAST: readonly [number, number][] = [
  [0, 16], [5, 17], [12, 18], [19, 19], [25, 20], [31, 19], [35, 19],
  [41, 20], [48, 18], [54, 16], [59, 16], [63, 17], [67, 17],
];
function shoreY(x: number): number {
  const i = COAST.findIndex(([east]) => x <= east);
  if (i <= 0) return COAST[0]![1];
  const [west, a] = COAST[i - 1]!;
  const [east, b] = COAST[i]!;
  return Math.round(a + (b - a) * (x - west) / (east - west));
}

// 从北岸到南岸逐行刻出水湾；每行是包含两端的水面范围。
const LAKE_BANKS: readonly [number, number][] = [
  [15, 18], [12, 21], [10, 23], [9, 24], [8, 25], [6, 26],
  [5, 27], [4, 28], [4, 29], [3, 30], [3, 31], [3, 31],
  [3, 31], [3, 30], [4, 29], [4, 28], [4, 27], [5, 26],
  [6, 25], [6, 24], [7, 24], [8, 23], [10, 21], [13, 19], [15, 17],
];

export const BEACH = {
  id: "beach",
  width: 68,
  height: 34,
  defaultGround: "sand",
  entrance: BEACH_EXITS.northwest,
  exits: BEACH_EXITS,
  tiles: tiles(68, 34, "sand", (x, y) => {
    if (y >= 13 && y <= 27 && x >= 31 && x <= 34) return "boardwalk";
    if (y >= shoreY(x)) return "water";
    if (y < 5 && (x < 9 || x > 56)) return "grass";
    if (
      (y <= 12 && (x === 13 || x === 51)) ||
      (y === 12 && x >= 13 && x <= 59) ||
      (x === 59 && y >= 7 && y <= 14) ||
      (x === 21 && y >= 9 && y <= 12)
    )
      return "path";
    return "sand";
  }),
  fishingSpots: [
    { id: "sea_pier", name: "海钓码头", x: 32, y: 27, facing: "down" },
    { id: "tidal_rocks", name: "潮汐礁岸", x: 57, y: 15, facing: "down" },
  ],
  buildings: [
    { id: "coast_light", type: "lighthouse", x: 57, y: 3, w: 5, h: 4, facing: "south" },
    { id: "beach_hut", type: "fish_hut", x: 18, y: 5, w: 6, h: 4, facing: "south" },
  ],
  props: [
    ...[[2, 15], [4, 16], [7, 14], [55, 15], [60, 15], [63, 14], [66, 15]].map(([x, y]) =>
      ({ x: x!, y: y!, type: "rock" as const, blocking: true })),
    ...[[10, 14], [16, 15], [27, 16], [42, 16], [46, 14]].map(([x, y]) =>
      ({ x: x!, y: y!, type: "shell" as const, blocking: false })),
    { x: 28, y: 21, type: "boat", blocking: false, rot: 0 },
    { x: 54, y: 28, type: "orca", blocking: false },
    { x: 43, y: 15, type: "crab", blocking: false },
  ],
} satisfies Waterfront;

export const LAKE = {
  id: "lake",
  width: 44,
  height: 36,
  defaultGround: "grass",
  entrance: LAKE_EXITS.east,
  exits: LAKE_EXITS,
  tiles: tiles(44, 36, "grass", (x, y) => {
    if (x >= 25 && x <= 32 && y >= 17 && y <= 19) return "boardwalk";
    const bank = LAKE_BANKS[y - 6];
    if (bank && x >= bank[0] && x <= bank[1]) return "water";
    if ((x === 33 && y >= 5 && y <= 29) || (y === 18 && x >= 33) ||
        (y === 5 && x >= 15 && x <= 33) || ((x === 22 || x === 23) && y >= 0 && y <= 5) ||
        (y === 29 && x >= 26 && x <= 33) ||
        (y === 16 && x >= 33 && x <= 38)) return "path";
    return "grass";
  }),
  fishingSpots: [
    { id: "lake_pier", name: "林荫栈桥", x: 25, y: 18, facing: "left" },
    { id: "north_bank", name: "湖畔北岸", x: 16, y: 5, facing: "down" },
  ],
  buildings: [
    { id: "lake_boathouse", type: "fish_hut", x: 35, y: 12, w: 5, h: 4, facing: "south" },
  ],
  props: [
    ...[[4, 5], [7, 8], [11, 4], [20, 3], [27, 7], [35, 7], [40, 14], [36, 21],
      [37, 25], [36, 31], [24, 32], [14, 33], [8, 29], [3, 27]].map(([x, y]) =>
      ({ x: x!, y: y!, type: "pine" as const, blocking: true })),
    ...[[12, 6], [22, 6], [29, 13], [28, 23], [21, 28], [10, 26]].map(([x, y]) =>
      ({ x: x!, y: y!, type: "reeds" as const, blocking: false })),
    { x: 27, y: 15, type: "boat", blocking: false, rot: 1 },
  ],
} satisfies Waterfront;

export const WATERFRONTS = { beach: BEACH, lake: LAKE };
export const FISHING_SPOTS = Object.values(WATERFRONTS).flatMap((map) =>
  map.fishingSpots.map((spot) => ({ ...spot, map: map.id })));

import { isFarmPublicRoad } from "../../client/shared/farm-public-road.ts";
export { FARM_PUBLIC_ROAD, isFarmPublicRoad } from "../../client/shared/farm-public-road.ts";

// ---------- 地图尺寸（对齐 spec/05-world.md） ----------
export const FARM_W = 50;
export const FARM_H = 40;
export const FARM_HOUSE_DOOR = { x: 28, y: 9 };
export const FARM_POND = { x: 35, y: 29, w: 10, h: 8 };
export const FARM_EXITS = {
  east: { x: FARM_W - 1, y: 10 },
  south: { x: 25, y: FARM_H - 1 },
  west: { x: 0, y: 20 },
} as const;

/** 树的固定位置（确定性生成，不用存盘） */
function makeTrees(): Array<{ x: number; y: number; seed: number }> {
  const trees: Array<{ x: number; y: number; seed: number }> = [];

  // 农场四周的树林（避开农田、房子以及东/西/南/北新田四向通道）
  const fieldOccupied = (x: number, y: number): boolean =>
    // 北边田 10..33 / 11..15
    (x >= 9 && x <= 34 && y >= 10 && y <= 16) ||
    // 东边田 24..47 / 20..24
    (x >= 23 && x <= 48 && y >= 19 && y <= 25) ||
    // 南边田 12..29 / 30..34
    (x >= 11 && x <= 30 && y >= 29 && y <= 35) ||
    // 房子 25..31 / 5..9 及门前小院
    (x >= 21 && x <= 35 && y >= 3 && y <= 10) ||
    // 西侧通往湖区土路通道（y: 19..23, x: 0..14）
    (x <= 14 && y >= 18 && y <= 23) ||
    // 南侧通往海滩土路通道（x: 23..27, y: 29..39）
    (x >= 22 && x <= 28 && y >= 29) ||
    // 东侧通往小镇土路通道（y: 8..12, x: 44..49）
    (x >= 44 && y >= 8 && y <= 12) ||
    // 北侧预留北方新田通道（x: 34..37, y: 0..9）
    (x >= 34 && x <= 37 && y <= 9);

  // 左边一排树
  for (let y = 4; y < FARM_H - 2; y += 3) {
    if (!fieldOccupied(4, y)) trees.push({ x: 4, y, seed: y * 7 });
    if (!fieldOccupied(6, y + 1)) trees.push({ x: 6, y: y + 1, seed: y * 13 + 1 });
  }

  // 右边一排
  for (let y = 4; y < FARM_H - 2; y += 4) {
    if (!fieldOccupied(FARM_W - 3, y)) trees.push({ x: FARM_W - 3, y, seed: y * 11 });
  }

  // 顶部一排
  for (let x = 8; x < FARM_W - 4; x += 4) {
    if (!fieldOccupied(x, 2)) trees.push({ x, y: 2, seed: x * 17 });
  }

  // 底部零散几棵
  for (let x = 6; x < FARM_W - 6; x += 7) {
    if (!fieldOccupied(x, FARM_H - 3)) trees.push({ x, y: FARM_H - 3, seed: x * 23 });
  }

  return trees.filter(p => !isFarmPublicRoad(p.x,p.y));
}

export const TREES = makeTrees();

/** 三块田的边界（给画面一个淡淡的区域提示） */
export const FIELD_BOUNDS = [
  { x: 10, y: 11, w: 24, h: 5 }, // 北边田
  { x: 24, y: 20, w: 24, h: 5 }, // 东边田
  { x: 12, y: 30, w: 18, h: 5 }, // 南边田
];


// 农场渲染和寻路共用这些建筑占地。
export const FARM_COTTAGES = [
  { id: "cottage_north", type: "cottage", x: 38, y: 4, w: 4, h: 4 },
  { id: "cottage_west", type: "cottage", x: 7, y: 23, w: 4, h: 4 },
] as const;

export const FARM_BUILDINGS = [
  { id: "house", type: "house", x: 25, y: 5, w: 6, h: 4 },
  { id: "shipping_bin", type: "shipping_bin", x: 32, y: 7, w: 1.4, h: 1.2 },
  ...FARM_COTTAGES,
];

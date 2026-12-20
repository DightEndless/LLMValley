import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import type { GroundBlockType, RoadBlockType, TownPropSpec } from "./blocks.ts";

type Surface = GroundBlockType | RoadBlockType;
export type GroundAt = (x: number, z: number) => Surface | undefined;
const iron = 0x314350, brass = 0xe4ad57, cream = 0xffefd3, stone = 0xded4bc;
const slate = 0x57697a, teal = 0x378683, timber = 0x70412c, oak = 0xb77944, snow = 0xf6fbff;
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

// 用相邻格判断收边；道路与石阶交会处不横穿路缘石。
export function paveStreet(v: VoxelBuilder, x: number, z: number, kind: Surface, at: GroundAt) {
  const terrace = kind === "terrace", square = kind === "plaza";
  const cobble = kind === "road_cobble" || kind === "cobble";
  if (!square && !terrace && !cobble && kind !== "road_stone") return false;
  const rand = seededRand((x * 73856093) ^ (z * 19349663));
  const y = terrace ? .68 : square ? .08 : cobble ? .09 : .10;
  if (cobble) {
    v.block(x, 0, z, 1, .04, 1, 0x918776, { topOnly: true });
    for (let i = 0; i < 4; i++) {
      const u = x + (i % 2) * .5 + .25, w = z + Math.floor(i / 2) * .5 + .25;
      v.box(u, .065, w, .45, .05, .45, pick([0xbdb2a0, 0xcac1ae, 0xb2a897, 0xd4c9b3], rand()), { skipBottom: true });
    }
    return true;
  }
  const tones = terrace ? [0xe2dccf, 0xdcd6c8, 0xd7d1c5] : square
    ? [0xddd2bc, 0xd6cbb8, 0xe2d8c7, 0xd9cebf] : [0xb9b7af, 0xc5bfb1, 0xc0bcae];
  v.block(x, -.05, z, 1, y - .01, 1, terrace ? 0x978f81 : 0xa09888, { topOnly: !terrace, skipBottom: true });
  const split = (x + z) % 3 === 0;
  const along = (x + z) % 2 === 0;
  for (let i = 0; i < 2; i++) {
    const n = split && i === z % 2 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const a = (j + .5) / n, b = .25 + i * .5;
      const w = 1 / n - .032;
      v.box(x + (along ? a : b), y - .03, z + (along ? b : a), along ? w : .468, .06,
        along ? .468 : w, pick(tones, rand()), { skipBottom: true });
    }
  }
  for (const [dx, dz] of directions) {
    const next = at(x + dx, z + dz);
    if (next === kind || next === "stairs_stone" || next?.startsWith("bridge_")) continue;
    if (kind === "road_stone" && dx) continue;
    const edge = (inset: number, h: number, t: number, col: number) =>
      v.box(x + .5 + dx * (.5 - inset), y + h / 2, z + .5 + dz * (.5 - inset),
        dx ? t : .99, h, dz ? t : .99, col, { skipBottom: true });
    edge(.09, .022, .18, terrace ? 0xb3a38c : square ? 0x819597 : 0x907e69);
    if (square && next !== "brick") edge(.235, .016, .07, 0xf7e1af);
    if (terrace && dz === 1) {
      v.box(x + .5, .32, z + 1, .96, .52, .10, 0xbfb4a0);
      v.box(x + .5, .60, z + 1, .99, .12, .17, stone);
    }
  }
  return true;
}

// 找喷泉以南、主路另一侧的整块开放铺地。小型蓝图没有足够留白时不铺纹章。
export function plazaRose(v: VoxelBuilder, fountain: TownPropSpec, at: GroundAt) {
  let x = Math.floor(fountain.x + 1.5), z = Math.floor(fountain.y + 1.5);
  for (let i = 0; i < 6 && at(x, z) !== "road_stone"; i++) z++;
  if (at(x, z) !== "road_stone") return;
  while (at(x, z) === "road_stone") z++;
  if (at(x, z) !== "plaza") return;
  let left = x, right = x, end = z;
  while (at(left - 1, z) === "plaza") left--;
  while (at(right + 1, z) === "plaza") right++;
  while (at(x, end + 1) === "plaza") end++;
  if (right - left < 9 || end - z < 4) return;
  const cx = (left + right + 1) / 2, cz = (z + end + 1) / 2;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    if (at(Math.floor(cx + i), Math.floor(cz + j)) !== "plaza") return;
  }
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
    const a = Math.abs(i), b = Math.abs(j), r = Math.hypot(i, j);
    let color: number;
    if (a + b <= 2) color = brass;
    else if (Math.max(a, b) + 3 * Math.min(a, b) <= 10) color = i * j > 0 || (!i && j < 0) ? teal : slate;
    else if (a === b && a <= 5) color = 0xb8894d;
    else if (r >= 9.4 && r < 10.4) color = 0x719394;
    else if (r >= 8.4 && r < 9.4) color = 0xe7bf78;
    else continue;
    v.box(cx + i * .20, .089, cz + j * .20, .19, .018, .19, color, { topOnly: true });
  }
}

// 双层泉池和工程共用中心、四角灯座与顶端铜冠接口。
export function appendFountain(v: VoxelBuilder, x: number, z: number, winter: boolean) {
  const water = winter ? 0x96d4e7 : 0x4ac1cf;
  const box = (y: number, w: number, h: number, color: number) => v.box(x, y, z, w, h, w, color);
  box(.16, 3, .24, slate);
  box(.30, 2.92, .13, teal);
  box(.39, 2.84, .12, stone);
  box(.46, 2.53, .08, water);
  box(.67, .93, .38, slate);
  box(.87, 1.03, .12, brass);
  box(1.07, .62, .32, teal);
  box(1.25, 1.24, .15, slate);
  box(1.38, 1.53, .14, stone);
  box(1.48, 1.27, .11, water);
  box(1.63, .53, .2, brass);
  box(1.85, .34, .32, teal);
  box(2.04, .4, .10, brass);
  for (const [dx, dz] of directions) {
    const radial = (r: number, y: number, side: number, w: number, h: number, d: number, col: number) =>
      v.box(x + r * dx - side * dz, y, z + r * dz + side * dx, dx ? d : w, h, dz ? d : w, col);
    for (let k = -2; k <= 2; k++) radial(1.37, .49, k * .49, .48, .17, .25, winter ? snow : 0xf2e4c9);
    radial(1.32, .48, 1.32, .34, .19, .34, stone);
    radial(.71, 1.49, 0, 1.54, .13, .19, cream);
    radial(.82, 1.55, 0, .27, .10, .53, 0x8deafa);
    for (let i = 0; i < 5; i++) radial(1.03 + i * .04, 1.43 - i * .20, 0, .21, .24, .14, i % 2 ? 0x76ddeb : water);
    radial(1.16, .55, 0, .46, .10, .22, 0xdbfcff);
    for (const s of [-1, 1]) {
      radial(1.08, .513, .38 * s, .17, .035, .10, 0x8ce8ee);
      radial(.64, .516, .86 * s, .29, .04, .09, 0xb9eff5);
    }
  }
}

// 每座喷泉只加一批移动的碎浪，竖直运动不改变工程层及碰撞占地。
export function fountainSpray(x: number, z: number) {
  const foam = new VoxelBuilder();
  for (const [dx, dz] of directions) {
    for (let i = 0; i < 3; i++) {
      const r = 1.12 + i * .058;
      foam.box(r * dx, 1.36 - i * .34, r * dz, .12, .095, .12, 0xd7faff);
    }
    for (const s of [-1, 1]) foam.box(1.14 * dx + s * .17 * dz, .66, 1.14 * dz + s * .17 * dx, .08, .11, .08, 0xf1ffff);
  }
  const mesh = foam.toMesh({ castShadow: false, receiveShadow: false });
  mesh.name = "fountain-spray";
  mesh.position.set(x, 0, z);
  return mesh;
}

export function streetLamp(v: VoxelBuilder, glow: VoxelBuilder, x: number, z: number, base: number, winter: boolean) {
  const part = (y: number, w: number, h: number, c: number) => v.box(x, base + y, z, w, h, w, c);
  part(.13, .42, .26, slate);
  part(.32, .29, .14, iron);
  part(1.20, .13, 1.66, iron);
  for (const y of [.43, 1.79]) part(y, .21, .09, brass);
  part(1.97, .39, .11, iron);
  glow.box(x, base + 2.24, z, .34, .46, .34, 0xffde8c);
  for (const s of [-1, 1]) for (const t of [-1, 1]) v.box(x + s * .18, base + 2.24, z + t * .18, .045, .48, .045, iron);
  part(2.51, .55, .10, iron);
  part(2.61, .38, .12, winter ? snow : teal);
  part(2.73, .16, .15, brass);
}

export function parkBench(v: VoxelBuilder, x: number, z: number, winter: boolean) {
  for (const s of [-1, 1]) {
    const u = x + .75 + s * .59;
    for (const dz of [.24, .65]) v.box(u, .30, z + dz, .10, .47, .11, iron);
    v.box(u, .69, z + .20, .09, .62, .09, iron);
    v.box(u, .64, z + .63, .08, .27, .08, iron);
    v.box(u, .78, z + .43, .10, .08, .54, brass);
  }
  for (let i = 0; i < 3; i++) v.box(x + .75, .54, z + .28 + i * .18, 1.5, .10, .16, i === 1 ? 0xcb9156 : oak);
  for (let i = 0; i < 2; i++) v.box(x + .75, .76 + i * .20, z + .23, 1.48, .16, .09, i ? oak : timber);
  if (winter) v.box(x + .75, 1.06, z + .23, 1.5, .05, .14, snow);
}

export type Wares = "books" | "produce" | "tea" | "flowers" | "bread" | "supplies";

export function marketStall(v: VoxelBuilder, glow: VoxelBuilder, x: number, z: number,
  awning: number, winter: boolean, wares: Wares, stripe = cream) {
  v.box(x, .44, z + .70, 1.85, .74, .93, timber);
  for (let i = 0; i < 7; i++) v.box(x + (i - 3) * .25, .45, z + 1.17, .23, .57, .055, i % 2 ? oak : 0x985838);
  v.box(x, .83, z + .78, 2, .11, 1.15, 0xd4a066);
  for (const s of [-1, 1]) {
    v.box(x + s * .87, 1.51, z + .32, .12, 1.45, .13, timber);
    v.box(x + s * .87, 1.48, z + 1.10, .11, 1.24, .11, timber);
    glow.box(x + s * .87, 1.81, z + 1.18, .13, .18, .13, 0xffdfa2);
    v.box(x + s * .87, 1.94, z + 1.18, .18, .09, .18, brass);
  }
  for (let i = -3; i <= 3; i++) {
    const col = i % 2 ? awning : stripe, u = x + i * .30;
    for (let j = 0; j < 3; j++) v.box(u, 2.28 - j * .10, z + .30 + j * .44, .30, .16, .47, winter && !j ? snow : col);
    v.box(u, 1.97, z + 1.39, .29, .16, .085, col);
    v.box(u, 1.87, z + 1.39, .21, .08, .085, col);
  }
  if (wares === "books") {
    const covers = [0xa84c3a, teal, 0x39517c, 0xb37833, 0x674678];
    v.box(x, 1.12, z + .46, 1.64, .50, .21, timber);
    for (let i = 0; i < 10; i++) {
      const u = x - .68 + i * .15, h = .36 + i % 3 * .065;
      v.box(u, 1.37 + h / 2, z + .43, .13, h, .30, covers[i % 5]!);
      v.box(u, 1.49, z + .59, .11, .035, .02, brass);
    }
    v.box(x, 1.36, z + .45, 1.65, .07, .45, oak);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const u = x + s * (.52 + .035 * (i % 2));
      v.box(u, .93 + i * .12, z + 1.03, .43, .115, .47, covers[i + (s + 1)]!);
      v.box(u, .93 + i * .12, z + 1.27, .36, .064, .012, cream);
    }
    for (const s of [-1, 1]) {
      v.box(x + s * .13, 1.14, z + 1.22, .25, .35, .07, cream);
      for (let i = 0; i < 3; i++)v.box(x + s * .13, 1.23 - i * .07, z + 1.26, .14, .018, .018, oak);
    }
  } else if (wares === "tea" || wares === "supplies") {
    for (let i = -1; i <= 1; i++) {
      const u = x + .5 * i, c = i === 0 ? teal : wares === "tea" ? 0xd98193 : 0x5791b0;
      v.box(u, 1.06, z + .73, .34, .42, .31, c);
      v.box(u, 1.29, z + .73, .37, .08, .34, brass);
      v.box(u, 1.08, z + .9, .19, .16, .04, cream);
      v.box(u, .96, z + 1.16, .19, .17, .18, cream);
      v.box(u, 1.05, z + 1.16, .13, .02, .12, timber);
    }
  } else if (wares === "flowers") {
    for (let i = -1; i <= 1; i++) {
      const u = x + .51 * i;
      v.box(u, 1.02, z + .94, .33, .27, .35, 0xaa5b3c);
      v.box(u, 1.22, z + .94, .43, .23, .38, 0x58834b);
      for (const s of [-1, 0, 1]) v.box(u + .14 * s, 1.34 + (s === 0 ? .11 : 0), z + 1, .15, .15, .14, [0xffd041, 0xf58892, cream][i + 1]!);
    }
  } else if (wares === "bread") {
    for (let i = -2; i <= 2; i++) {
      const u = x + i * .30;
      v.box(u, .98, z + .93, .26, .20, .56, 0xc77a35);
      for (const d of [-.15, 0, .15]) v.box(u, 1.09, z + .93 + d, .17, .04, .07, 0xf9d07b);
    }
  } else {
    for (let i = -1; i <= 1; i++) {
      const u = x + .51 * i;
      v.box(u, .97, z + .90, .49, .18, .69, oak);
      for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {
        const h = 1.12 + (a + b) % 2 * .05;
        v.box(u + .20 * a - .10, h, z + .68 + b * .21, .18, .18, .18, [0xee5948, 0xfac345, 0x87b74e][i + 1]!);
        v.box(u + .20 * a - .08, h + .1, z + .68 + b * .21, .08, .065, .07, 0x528045);
      }
    }
  }
}

export function cafeTable(v: VoxelBuilder, x: number, z: number, col: number, winter: boolean) {
  v.box(x, .48, z, .17, .8, .17, iron);
  v.box(x, .83, z, 1, .13, .88, oak);
  v.box(x, 1.56, z, .09, 1.42, .09, timber);
  for (const s of [-1, 1]) {
    const u = x + s * .75;
    for (const t of [-1, 1]) v.box(u, .31, z + t * .16, .29, .48, .07, iron);
    v.box(u, .56, z, .4, .09, .45, oak);
    for (const y of [.71, .89]) v.box(u + s * .16, y, z, .08, .18, .44, timber);
    v.box(x + s * .29, .93, z + .21, .23, .045, .22, cream);
    v.box(x + s * .29, 1.04, z + .21, .14, .18, .14, s === 1 ? brass : cream);
    v.box(x + s * .29, 1.14, z + .21, .10, .018, .10, timber);
  }
  // 四对双色伞面分片，逐层缩进，边缘垂下短穗。
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const a = Math.abs(i), b = Math.abs(j), r = Math.max(a, b);
    if (a + b > 6) continue;
    const y = 2.58 - r * .105;
    const tint = winter && r < 2 ? snow : Math.min(a, b) * 2 > r ? cream : col;
    v.box(x + i * .205, y, z + j * .205, .205, .13, .205, tint);
    if (r === 4 || a + b === 6) v.box(x + i * .205, y - .09, z + j * .205, .194, .12, .194, tint);
  }
  v.box(x, 2.71, z, .14, .16, .14, brass);
}

export function townGate(v: VoxelBuilder, glow: VoxelBuilder, p: TownPropSpec, winter: boolean) {
  const side = p.rot === 1 || p.rot === 3;
  const x = p.x + .5, z = p.y + .5;
  function part(u: number, y: number, d: number, w: number, h: number, t: number, col: number, target = v) {
    if (side) target.box(x + d, y, z + u, t, h, w, col);
    else target.box(x + u, y, z + d, w, h, t, col);
  }
  const cap = winter ? snow : slate;
  for (const s of [-1, 1]) {
    const u = s * 1.65;
    part(u, .26, 0, .92, .52, .92, slate);
    for (let i = 0; i < 7; i++) part(u, .71 + i * .36, 0, .75, .35, .76, i % 2 ? stone : 0xc7baa3);
    part(u, 3.09, 0, .91, .21, .91, slate);
    part(u, 3.24, 0, .95, .11, .96, brass);
    for (let i = 0; i < 3; i++) part(s * (1.18 - i * .21), 2.98 + i * .12, 0, .24, .36, .78, stone);
    part(u, 3.86, 0, .51, .15, .51, iron);
    part(u, 4.14, 0, .37, .43, .37, brass, glow);
    part(u, 4.39, 0, .54, .12, .54, iron);
    part(u, 4.51, 0, .32, .14, .32, cap);
    part(u, 4.63, 0, .12, .13, .12, brass);
    for (const t of [-1, 1]) {
      part(u, 2.26, t * .40, .48, 1.36, .09, teal);
      part(u, 2.28, t * .46, .26, .25, .045, brass);
      part(u, 1.58, t * .46, .49, .10, .065, brass);
    }
  }
  part(0, 3.47, 0, 3.98, .46, .81, stone);
  part(0, 3.77, 0, 4.16, .17, .97, cap);
  for (let i = 0; i < 3; i++) part(0, 3.91 + i * .14, 0, 2.54 - i * .65, .15, .85, cap);
  for (const s of [-1, 1]) {
    part(0, 3.61, .46 * s, .84, .78, .14, iron);
    for (let i = -2; i <= 2; i++) part(i * .134, 3.61, .55 * s, .14, .61 - .21 * Math.abs(i), .08, brass);
  }
}

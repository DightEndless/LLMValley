import { VoxelBuilder, seededRand } from "../../engine/voxel-builder.ts";
import type { InteriorBlueprint, InteriorFurniture } from "./scene.ts";

const walnut = 0x563124, oak = 0x996039, gilt = 0xe3aa4d, linen = 0xffedca;
const pine = 0x266450, berry = 0xac4247, ink = 0x2d4252, copper = 0xb86634;

// 原有灶台与操作台内嵌升级，不占新地格；切换存档时能独立隐藏。
export function kitchenUpgrade(bp: InteriorBlueprint) {
  const stove = bp.furniture.find(f => f.type === "tea_stove");
  const counter = bp.furniture.find(f => f.type === "counter" && f.w >= 2);
  if (!stove || !counter) return;
  const v = new VoxelBuilder();
  const x = stove.x + stove.w / 2, z = stove.y + stove.h / 2;
  v.box(x, 3.02, z, .57, 1.16, .52, copper);
  v.box(x, 3.52, z * .5, .58, .14, z + .51, walnut);
  for (let i = 0; i < 4; i++) {
    v.box(x, 2.10 + i * .14, z, 1.41 - i * .22, .15, .94 - i * .13, i ? copper : pine);
  }
  v.box(x, 2.17, z + .47, 1.38, .065, .06, gilt);
  const u = counter.x + counter.w / 2, front = counter.y + counter.h;
  v.box(u, .47, front, 1.07, .79, .10, ink);
  v.box(u, .36, front + .06, .87, .43, .045, copper);
  v.box(u, .36, front + .09, .75, .31, .035, walnut);
  v.box(u, .62, front + .09, .86, .06, .10, gilt);
  for (const s of [-1, 0, 1]) v.box(u + .29 * s, .76, front + .07, .11, .11, .09, gilt);
  const mesh = v.toMesh({ castShadow: true, receiveShadow: true });
  mesh.name = "farmhouse-kitchen-upgrade";
  mesh.visible = false;
  return mesh;
}

// 地面板缝压在零高度以下，不和地毯、人物脚底或分区地台抢深度。
export function floorTile(v: VoxelBuilder, x: number, z: number, color: number, wood: boolean) {
  v.block(x, -.35, z, 1, .323, 1, wood ? 0x69442d : 0xa29a8f, { skipBottom: true });
  if (!wood) {
    v.block(x + .013, -.027, z + .013, .974, .027, .974, color, { skipBottom: true });
    return;
  }
  for (let row = 0; row < 2; row++) {
    const offset = (z * 2 + row) % 3;
    const start = (x + offset) % 3 === 0 ? .028 : 0;
    v.block(x + start, -.027, z + row * .5 + .016, 1 - start, .027, .47, color,
      { shade: row ? .94 : 1.04, skipBottom: true });
  }
}

export function weave(v: VoxelBuilder, f: InteriorFurniture, theme: InteriorBlueprint["theme"], border: number, fill: number, motif: number) {
  const { w, h } = f, x = f.x + w / 2, z = f.y + h / 2;
  if (w < 1.5 || h < 1.5) return;
  const step = Math.min(.18, (h - .55) / 9, (w - .55) / 9);
  const stitch = (u: number, t: number, col: number) =>
    v.box(x + u, .055, z + t, step, .018, step, col, { topOnly: true });
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const a = Math.abs(i), b = Math.abs(j), r = a + b;
      if (theme === "greenhouse") {
        if (r < 2 || ((a === 2 || b === 2) && r < 5)) stitch(i * step, j * step, r < 2 ? gilt : border);
      } else if (theme === "tavern") {
        if (r <= 4 || a === b) stitch(i * step, j * step, a === b ? gilt : motif);
      } else if (theme === "library") {
        if (b <= 3 && a < 4) stitch(i * step, j * step, a === 3 || b === 3 || !a ? border : j % 2 ? gilt : fill);
      } else if (theme === "clinic") {
        if (Math.min(a, b) <= 1) stitch(i * step, j * step, motif);
      } else if (r <= 4) stitch(i * step, j * step, r === 4 ? border : r === 3 ? fill : r === 0 ? gilt : motif);
    }
  }
  for (const s of [-1, 1]) {
    v.box(x, .038, z + s * (h / 2 - .13), w - .23, .015, .045, linen);
    v.box(x + s * (w / 2 - .13), .038, z, .045, .015, h - .23, linen);
    for (const t of [-1, 1]) {
      stitch(s * (w / 2 - .37), t * (h / 2 - .37), motif);
      if (w >= 3 && h >= 3) {
        stitch(s * (w / 2 - .55), t * (h / 2 - .37), gilt);
        stitch(s * (w / 2 - .37), t * (h / 2 - .55), gilt);
      }
    }
    if (w >= 4) for (let j = -1; j <= 1; j++) stitch(s * (w * .30), j * step, j ? motif : border);
    for (let i = 0; i < h * 4; i++) {
      v.box(x + s * (w / 2 - .03), .023, f.y + .12 + i * .25, .06, .022, .10, linen);
    }
  }
}

function bouquet(v: VoxelBuilder, x: number, y: number, z: number, c: number, scale = 1) {
  v.box(x, y + scale * .19, z, .30 * scale, .38 * scale, .28 * scale, 0x4f8e80);
  v.box(x, y + .39 * scale, z, .25 * scale, .07 * scale, .24 * scale, gilt);
  for (const s of [-1, 0, 1]) {
    const h = scale * (s ? .21 : .38);
    v.box(x + s * .10 * scale, y + scale * .42 + h / 2, z, .13 * scale, h, .16 * scale, pine);
    v.box(x + s * .16 * scale, y + scale * .45 + h, z, .20 * scale, .21 * scale, .22 * scale, s ? c : linen);
  }
}

function openBook(v: VoxelBuilder, x: number, y: number, z: number, cover: number) {
  v.box(x, y + .03, z, .61, .06, .43, cover);
  for (const s of [-1, 1]) {
    v.box(x + .14 * s, y + .075, z, .265, .05, .37, linen);
    for (let i = -1; i <= 1; i++) v.box(x + .14 * s, y + .106, z + i * .08, .17, .013, .025, oak);
  }
  v.box(x, y + .089, z + .14, .035, .026, .23, berry);
}

// 家具的所有摆件都由实际台面位置派生，保留展示物品和座位的空位。
export function furnish(v: VoxelBuilder, bp: InteriorBlueprint, f: InteriorFurniture) {
  const { x, y: z, w, h: d } = f;
  const cx = x + w / 2, cz = z + d / 2, front = z + d;
  const accent = bp.theme === "tavern" ? berry : bp.theme === "clinic" ? 0x5ca298 :
    bp.theme === "greenhouse" || bp.theme === "farmhouse" ? pine : bp.theme === "hall" ? 0x3e5880 : oak;
  switch (f.type) {
    case "workbench":
      if (bp.id === "in_shop_carpenter" || bp.id === "in_forest_cabin") {
        for (let i = 0; i < 3; i++) {
          v.box(cx, .98 + i * .10, cz - .36, w * .67 - .22 * i, .11, .34, i % 2 ? oak : 0xdeab66);
        }
        v.box(cx, .94, cz + .35, 1.35, .045, .62, 0x46748b);
        for (const s of [-1, 1]) {
          v.box(cx + s * .42, .97, cz + .35, .035, .02, .43, linen);
          v.box(cx, .97, cz + .35 + s * .18, .86, .02, .035, linen);
        }
      }
      break;
    case "counter":
      for (let i = 0; i < w; i++) {
        const u = x + i + .5;
        v.box(u, .47, front - .05, .85, .62, .045, accent);
        v.box(u, .47, front - .022, .70, .46, .025, bp.theme === "clinic" ? 0xe0f0ed : 0x804626);
        v.box(u, .63, front - .006, .15, .06, .025, gilt);
      }
      v.box(cx, .84, front - .03, w - .09, .075, .055, gilt);
      if (w >= 3 && bp.theme === "greenhouse") {
        bouquet(v, x + .85, .96, cz, 0xee6b8c, .87);
        bouquet(v, x + w - .87, .96, cz, 0xffbf4f, .73);
      }
      if (bp.theme === "tavern" && w > 3) {
        for (let i = 0; i < 3; i++) {
          const u = x + w - 1.85 + i * .39;
          v.box(u, 1.16, cz, .095, .40, .10, gilt);
          v.box(u, 1.36, cz + .09, .12, .095, .28, copper);
          v.box(u, 1.5, cz, .10, .23, .11, i === 1 ? pine : berry);
        }
      }
      break;
    case "table":
      if (bp.theme === "market" || w < 1.8) break;
      if (bp.theme === "library" || bp.theme === "hall") {
        openBook(v, cx - .35, .79, cz + .25, berry);
        for (let i = 0; i < 3; i++) {
          v.box(cx + .49, .84 + i * .095, cz + .38, .47 - i * .045, .09, .34, [pine, berry, ink][i]!);
          v.box(cx + .49, .84 + i * .095, cz + .555, .31, .046, .015, linen);
        }
        break;
      }
      if (bp.theme === "greenhouse") {
        bouquet(v, x + .48, .79, cz, 0xc890de);
        for (let i = 0; i < 3; i++) v.box(x + w - .45 - i * .26, .87, cz, .21, .16, .24, [gilt, pine, berry][i]!);
        break;
      }
      for (const s of [-1, 1]) {
        const u = cx + s * (w * .5 - .49);
        v.box(u, .813, cz, .53, .045, .41, linen);
        v.box(u, .85, cz, .39, .04, .30, 0xe3c592);
        v.box(u, .91, cz, .25, .095, .21, s === 1 ? 0xe2a139 : 0xad552e);
        v.box(u - s * .19, .97, cz - .24, .15, .25, .15, bp.theme === "tavern" ? gilt : pine);
        v.box(u - s * .19, 1.10, cz - .24, .17, .06, .17, linen);
      }
      break;
    case "bed":
      for (const side of [-1, 1]) {
        const u = cx + side * (w / 2 - .13);
        v.box(u, .86, z + .12, .18, .58, .20, walnut);
        v.box(u, 1.16, z + .12, .20, .10, .21, gilt);
        v.box(u, .61, front - .45, .065, .034, .42, linen);
      }
      for (const t of [.22, .34]) v.box(cx, .61, front - t, w - .19, .025, .055, linen);
      if (d >= 2) for (let i = -1; i <= 1; i++) v.box(cx + i * .11, .62, front - .72, .11, .026, i ? .11 : .31, linen);
      break;
    case "sofa":
      if(bp.id==="house")break;
      for (let i = 0; i < w; i++) {
        v.box(x + i + .5, .78, z + .29, .07, .07, .045, gilt);
        if (i > 0) v.box(x + i, .51, cz + .10, .028, .022, d - .40, walnut);
      }
      break;
    case "desk":
      if (w >= 2) {
        openBook(v, x + .46, .82, cz, pine);
        v.box(x + w - .25, 1.26, z + .23, .34, .07, .31, accent);
        v.box(x + w - .25, 1.32, z + .23, .11, .08, .11, gilt);
      }
      break;
    case "potted_plant":
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        v.box(cx + .25 * Math.sin(a), .81 + i * .064, cz + .25 * Math.cos(a), .20, .18, .22, i % 2 ? pine : 0x79aa47);
      }
      v.box(cx, 1.34, cz, .22, .17, .20, bp.theme === "clinic" ? linen : 0xf69773);
      break;
    case "fireplace": {
      const face = front - .18;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) v.box(cx + s * (w / 2 - .35), .14 + i * .265, front - .04,
          i % 2 ? .48 : .55, .232, .105, bp.theme === "tavern" ? 0x86402c : 0x6c6861);
        v.box(cx + s * (w / 2 - .35), 2.28, face, .11, 1.59, .14, walnut);
      }
      v.box(cx, 3.07, face, w - .42, .14, .18, walnut);
      v.box(cx, 2.28, face + .03, 1.25, 1.1, .13, walnut);
      v.box(cx, 2.28, face + .11, 1.09, .93, .06, accent);
      if (bp.id === "in_house_west_2") {
        for (let i = 0; i < 12; i++) {
          const a = Math.PI * i / 6;
          v.box(cx + .33 * Math.sin(a), 2.28 + .33 * Math.cos(a), face + .16, .17, .17, .07, i % 3 ? linen : berry);
        }
      } else if (bp.theme === "tavern") {
        v.box(cx - .08, 2.23, face + .16, .43, .53, .07, gilt);
        v.box(cx - .08, 2.53, face + .17, .51, .15, .08, linen);
        for (const s of [-1, 1]) v.box(cx + .25, 2.24 + s * .15, face + .17, .22, .07, .06, linen);
        v.box(cx + .36, 2.24, face + .17, .07, .36, .06, linen);
      } else {
        for (let i = -2; i <= 2; i++) v.box(cx + i * .15, 2.28, face + .16, .15, .76 - Math.abs(i) * .29, .055, gilt);
        v.box(cx, 2.28, face + .20, .17, .17, .04, linen);
      }
      break;
    }
  }
}

export function flowerBed(v: VoxelBuilder, f: InteriorFurniture) {
  const rand = seededRand(f.x * 137 + f.y * 41);
  const { x, y: z, w, h } = f;
  const colors = [0xea6080, 0xffb84c, 0xb685ee, 0xf68eae, 0xffefc7, 0x78cdef];
  const cols = Math.max(1, Math.floor(w * 2)), rows = Math.max(1, Math.floor(h * 2));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const u = x + (i + .5) * w / cols, t = z + (j + .5) * h / rows;
    const height = .28 + rand() * .34 + (j % 3 === 0 ? .23 : 0);
    const col = colors[(Math.floor(j / 3) + x + z + Math.floor(i / 2)) % colors.length]!;
    const top = .62 + height;
    v.box(u, .74, t, .37, .24, .36, pine);
    v.box(u, .62 + height / 2, t, .085, height, .09, 0x548844);
    v.box(u - .12, top - .17, t, .23, .12, .18, 0x76ae4e);
    v.box(u + .12, top - .12, t, .22, .14, .20, 0x589242);
    v.box(u, top, t, .32, .17, .18, col);
    v.box(u, top, t, .17, .16, .32, col);
    v.box(u, top + .09, t, .12, .085, .12, 0xffd977);
  }
  for (let i = 0; i < w; i++) v.box(x + i + .5, .30, z + h - .05, .88, .31, .06, 0xaf784b);
}

// 贴墙陈设用室内局部坐标，主通道上不增设落地家具。
export function roomCharacter(v: VoxelBuilder, glow: VoxelBuilder, bp: InteriorBlueprint, wallH: number) {
  const W = bp.width;
  const pale = bp.theme === "clinic" || bp.theme === "greenhouse";
  const frame = pale ? 0x437565 : walnut;
  function sconce(x: number, y: number, z: number) {
    v.box(x, y + .19, z - .12, .08, .09, .34, frame);
    v.box(x, y + .14, z, .31, .09, .28, gilt);
    glow.box(x, y, z, .22, .25, .22, 0xffcd77);
    v.box(x, y - .16, z, .26, .07, .25, frame);
  }
  function vine(x: number, y: number, z: number, length: number) {
    for (let i = 0; i < length; i++) {
      v.box(x + (i % 2 ? .058 : -.058), y - i * .17, z, .25, .22, .18, i % 2 ? 0x609849 : pine);
      if (i % 3 === 1) v.box(x + .08, y - i * .17, z + .09, .14, .15, .14, 0xf38d99);
    }
  }
  if (bp.id === "in_shop_flower_greenhouse") {
    for (let i = 0; i < 6; i++) {
      const x = .15 + i * 2.33;
      v.box(x + 1, 2.19, -.06, 2.26, .065, .09, 0xa7cdb6);
      vine(x, 3.25, .04, 4 + i % 3);
      vine(x + .27, 3.26, .06, 2 + i % 2);
    }
    return;
  }
  if (bp.id === "in_coast_light") return;
  v.box(W / 2, wallH - .13, -.005, W, .11, .13, frame);
  for (let i = 0; i <= W - 1; i++) {
    if (bp.innerDoors?.some(d => d.y === 0 && d.x === i)) continue;
    v.box(i + .5, .48, .018, .065, .78, .06, frame);
  }
  for (const d of bp.innerDoors ?? []) {
    if (d.y !== 0) continue;
    const x = d.x + .5;
    for (const s of [-1, 1]) {
      v.box(x + s * .53, .19, .04, .21, .38, .26, frame);
      v.box(x + s * .53, 2.23, .09, .24, .11, .25, gilt);
    }
    glow.box(x, 2.46, .17, .71, .12, .04, 0xffdc8b);
    v.box(x, 2.86, .15, .35, .35, .10, gilt);
    v.box(x, 2.86, .21, .19, .19, .06, frame);
  }
  if (bp.theme === "home" || bp.id === "in_forest_cabin") {
    const bed = bp.furniture.find(f => f.type === "bed" && f.y === 1 && f.w >= 2);
    if (bed) {
      const x = bed.x + bed.w / 2;
      const garden = bp.id === "in_shop_flower_home" || bp.id === "in_house_east_1";
      if (garden) {
        v.box(x, 1.95, .15, 1.88, .10, .35, oak);
        for (const s of [-1, 0, 1]) bouquet(v, x + s * .61, 2, .17, s ? 0xe87899 : 0x957acc, .75);
        vine(x - .78, 1.88, .22, 3);
      } else {
        const dusk = bp.id === "in_shop_tavern_home" || bp.id === "in_house_west_2";
        v.box(x, 2.06, .05, 1.78, 1.16, .14, walnut);
        v.box(x, 2.06, .14, 1.59, .97, .06, dusk ? 0xe38f6e : 0x87bec5);
        v.box(x + .38, 2.25, .19, .26, .26, .06, linen);
        for (let i = -3; i <= 3; i++) {
          const h = .18 + .14 * (3 - Math.abs(i + 1));
          v.box(x + i * .22, 1.64 + h / 2, .20, .22, h, .06, dusk ? ink : pine);
        }
        v.box(x, 1.68, .23, 1.56, .20, .07, dusk ? 0x5e819f : 0x539aae);
      }
    }
  }
  switch (bp.id) {
    case "in_beach_hut":
      for (let i = 0; i < 7; i++) {
        const x = 1.45 + i * .32;
        v.box(x, 2.1, .13, .035, 1, .045, linen);
        v.box(x, 2.55, .17, .15, .17, .14, i % 2 ? linen : berry);
      }
      for (let i = 0; i < 4; i++) v.box(2.41, 1.69 + i * .23, .15, 2.08, .035, .04, linen);
      sconce(4, 2.28, .21);
      break;
    case "house":
      // 厨房墙砖、挂锅与窗边香草。
      for (let i = 0; i < 10; i++) {
        v.box(1.02 + i * .45, 1.14, .025, .43, .33, .10, i % 2 ? 0x7ca7a0 : 0xeadcc0);
      }
      v.box(1.72, 2.58, .15, 2.30, .13, .33, walnut);
      for (let i = 0; i < 3; i++) {
        const x = 1 + i * .69;
        v.box(x, 2.27, .22, .075, .50, .08, gilt);
        v.box(x, 1.96, .22, .45, .38, .17, i === 1 ? ink : copper);
        v.box(x, 1.96, .31, .31, .26, .07, i === 1 ? 0x536878 : 0xe29a55);
      }
      sconce(5.39, 2.32, .2);
      sconce(10.35, 2.32, .2);
      // 床头海湾风景。
      v.box(12.61, 2.36, .15, .24, .23, .05, 0xffdc7e);
      for (let i = 0; i < 5; i++) v.box(11.72 + i * .17, 2.11, .17, .18, .50 - .08 * i, .06, pine);
      v.box(12.28, 1.91, .19, 1.5, .19, .04, 0x5599aa);
      break;
    case "in_shop_tavern":
      v.box(7.95, 2.24, .26, 4.28, .12, .58, walnut);
      for (let i = 0; i < 6; i++) {
        const x = 6.20 + i * .70;
        v.box(x, 2.69, .20, .50, .77, .31, i % 2 ? 0x91442c : oak);
        for (const y of [2.46, 2.90]) v.box(x, y, .23, .55, .08, .35, ink);
        v.box(x, 2.62, .41, .13, .14, .13, gilt);
      }
      for (const x of [5.42, 8.08, 10.72]) {
        v.box(x, 3.76, 1.71, .105, .14, 3.56, walnut);
        v.box(x, 3.29, 3.42, .06, .98, .06, ink);
        v.box(x, 2.91, 3.42, .32, .16, .31, pine);
        v.box(x, 2.78, 3.42, .62, .15, .55, copper);
        glow.box(x, 2.64, 3.42, .41, .16, .36, 0xffc563);
      }
      v.box(18.95, 2.45, .17, 2.68, 1.14, .19, walnut);
      v.box(18.95, 2.45, .29, 2.50, .98, .08, 0x29493f);
      for (let i = 0; i < 4; i++) {
        v.box(18.38, 2.14 + .20 * i, .34, 1.06 + (i % 2) * .19, .05, .055, linen);
        v.box(19.81, 2.14 + .20 * i, .34, .33, .065, .055, gilt);
      }
      break;
    case "in_shop_flower":
      for (const x of [.74, 5.90, 9.53, 12.89]) {
        v.box(x, 2.54, .12, 1.17, .12, .41, pine);
        bouquet(v, x, 2.60, .18, 0xf97aa7, .77);
        vine(x - .32, 2.46, .20, 5);
        vine(x + .27, 2.45, .19, 3);
      }
      for (const x of [1.77, 5.17, 8.40, 12.35]) sconce(x, 2.08, .23);
      for (let i = 0; i < 7; i++) {
        const u = 3.33 + .24 * (i - 3);
        v.box(u, 3, .11, .25, .24, .24, i % 2 ? pine : 0x71983b);
        v.box(u, 3, .24, .16, .15, .13, i % 2 ? 0xf78ca3 : linen);
      }
      break;
    case "in_library":
      // 二层连廊黄铜托架、壁灯和藏书分区标识。
      v.box(W / 2, 2.75, 1.62, W - .3, .08, .07, gilt);
      for (const x of [2.1, 5.7, 9.3, 12.9]) {
        v.box(x, 2.51, 1.41, .23, .33, .35, walnut);
        v.box(x, 2.52, 1.62, .34, .16, .09, gilt);
        sconce(x, 3.30, 1.73);
      }
      for (const f of bp.furniture) {
        if (f.type !== "bookshelf") continue;
        const n = Math.max(1, Math.round(f.w / 1.8));
        for (let i = 0; i < n; i++) {
          const u = f.x + (i + .5) * f.w / n;
          v.box(u, 2.01, f.y + f.h - .04, .43, .14, .095, gilt);
          v.box(u, 2.01, f.y + f.h + .01, .28, .065, .02, walnut);
        }
        if (f.h > 1) {
          for (let i = 0; i < 4; i++) v.box(f.x + .32 + .45 * i, 2.062, f.y + f.h / 2, .415, .04, f.h - .16, i % 2 ? oak : 0x86532c);
          bouquet(v, f.x + f.w / 2, 2.08, f.y + .57, 0xf0bb65, .78);
        }
      }
      break;
    case "in_town_hall":
      for (const s of [-1, 1]) {
        const u = 8 + s * 2;
        v.box(u, 2.65, .14, 1.04, 2.27, .16, 0x304f75);
        v.box(u, 3.81, .18, 1.25, .11, .22, gilt);
        for (let i = -2; i <= 2; i++) v.box(u + .20 * i, 1.6 + Math.abs(i) * .14, .23, .20, .37, .06, gilt);
      }
      for (let i = -3; i <= 3; i++) v.box(8 + i * .18, 2.93, .18, .18, 1.03 - Math.abs(i) * .30, .10, 0x304f75);
      break;
    case "in_shop_general":
      for (let i = 0; i < 5; i++) {
        const x = 2.56 + i * 1.35;
        v.box(x, 2.65, .16, 1.22, .76, .16, i % 2 ? pine : berry);
        for (let j = -1; j <= 1; j++) v.box(x + j * .17, 2.65, .28, .17, .48 - Math.abs(j) * .22, .12, gilt);
      }
      break;
    case "in_shop_clinic":
      for (const x of [2.53, 5.92, 10.12, 13.52]) {
        v.box(x, 2.03, .08, 1.17, 1.38, .13, 0x478c80);
        v.box(x, 2.03, .17, 1.02, 1.22, .09, linen);
        v.box(x, 2, .24, .06, .87, .05, pine);
        for (let i = 0; i < 3; i++) v.box(x + (i % 2 ? .13 : -.13), 1.85 + i * .2, .26, .23, .15, .07, 0x70a577);
      }
      break;
  }
}

import { craftFixture } from "./workshops.ts";
import { pantry, grocerCounter } from "../grocery.ts";
import {picture,type Broadcast} from "../ui/television.ts";
import { chairYaw } from "../character/life-motion.ts";
import {partitionDoorGaps} from "../../shared/interior-geometry.ts";
import { partitionLimits, interiorVisualFootprints, usableWidth } from "../../shared/interior-geometry.ts";
// ============================================================
// 3D 剖面体素室内场景构建器（Interior Cutaway Diorama）
//
// 依据后端下发的 InteriorBlueprint 拼装温暖精致的微缩体素剖面房间：
// - 厚实木/石/瓷砖格纹地板与深色底座裙边
// - 北墙 + 西墙剖面高墙（木护墙板 + 暖色抹灰 + 主题风格发光窗框 + 木顶梁）
// - 东/南侧低矮收边条（不遮挡 3/4 等距镜头，并在门口留出木门槛与迎宾地垫）
// - 完整覆盖 15 类体素家具（柜台、餐桌、木椅、木床、书架、炉灶、铁砧、工作台、
//   花槽、病床、木箱、地毯、壁炉、书桌、橡木桶），严格避免共面 Z-fighting
// - 室内自带暖色点光源与柔和补光，昼夜均有温馨居家氛围
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { homeColors, floorTile, flowerBed, furnish, kitchenUpgrade, roomCharacter, weave } from "./details.ts";
import { appendOrganicDioramaBase, buildBespokeShell } from "./architecture.ts";

export type InteriorParentMap = "farm" | "town" | "beach" | "forest";

export type InteriorTheme =
  | "farmhouse"
  | "market"
  | "tavern"
  | "greenhouse"
  | "clinic"
  | "library"
  | "hall"
  | "workshop"
  | "home"
  | "cabin";

export type InteriorFloorType = "wood" | "stone" | "tile" | "planks";

export type InteriorFurnitureType =
  | "counter"
  | "table"
  | "chair"
  | "bed"
  | "bookshelf"
  | "stove"
  | "anvil"
  | "workbench"
  | "planter"
  | "clinic_bed"
  | "crate"
  | "rug"
  | "tv_wall"
  | "fireplace"
  | "desk"
  | "barrel"
  | "partition"
  | "washstand"
  | "tea_stove"
  | "toilet"
  | "shower"
  | "wardrobe"
  | "sofa"
  | "potted_plant";

export interface InteriorFurniture {
  id: string;
  type: InteriorFurnitureType;
  x: number;
  y: number;
  w: number;
  h: number;
  blocking?: boolean;
}

export interface InteriorBlueprint {
  expanded?: InteriorBlueprint;
  id: string;
  name: string;
  parentMap: InteriorParentMap;
  buildingId: string;
  theme: InteriorTheme;
  width: number;
  height: number;
  door: { x: number; y: number };
  outsideDoor: { map: InteriorParentMap | "house" | `in_${string}`; x: number; y: number };
  parentInterior?: "house" | `in_${string}`;
  innerDoors?: ReadonlyArray<{ x: number; y: number; targetMap?: "house" | `in_${string}` }>;
  floor: InteriorFloorType;
  wallColor: string;
  furniture: readonly InteriorFurniture[];
  spots?: Record<string, { x: number; y: number; facing?: "up" | "down" | "left" | "right" }>;
}

export interface InteriorSceneHandle {
  group: THREE.Group;
  bounds: THREE.Box3;
  screen?: THREE.Mesh;
  broadcast?: (show?:Broadcast)=>void;
  setHouseLevel?: (level: number, exhibits?:string[]) => void;
  update?: (elapsedSec: number) => void;
  dispose: () => void;
}

/** 判断地图 ID 是否属于室内场景（主农舍 house 或 in_* 建筑内部） */
export function isInteriorMapId(id: string | undefined | null): id is "house" | `in_${string}` {
  return typeof id === "string" && (id === "house" || id.startsWith("in_"));
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 解析 #rrggbb 十六进制颜色字符串 */
function parseHexColor(raw: string | undefined, fallback: number): number {
  if (!raw || typeof raw !== "string") return fallback;
  const cleaned = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return parseInt(cleaned, 16);
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0]!;
    const g = cleaned[1]!;
    const b = cleaned[2]!;
    return parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
  }
  return fallback;
}

/** 根据主题返回护墙板、木框与窗户发光配色 */
function getThemePalette(theme: InteriorTheme): {
  wainscot: number;
  woodTrim: number;
  windowGlow: number;
  windowFrame: number;
  archedWindow: boolean;
  greenhouseGlass: boolean;
  ambientWarmth: number;
} {
  switch (theme) {
    case "greenhouse":
      return {
        wainscot: 0x6c8a6b,
        woodTrim: 0x526b51,
        windowGlow: 0xd6f7ec,
        windowFrame: 0xedf4ee,
        archedWindow: false,
        greenhouseGlass: true,
        ambientWarmth: 0xfff8e8,
      };
    case "clinic":
      return {
        wainscot: 0xc2d6cf,
        woodTrim: 0x94b0a7,
        windowGlow: 0xe6f7ff,
        windowFrame: 0xf4f7f6,
        archedWindow: false,
        greenhouseGlass: false,
        ambientWarmth: 0xfffaf2,
      };
    case "tavern":
      return {
        wainscot: 0x6b452d,
        woodTrim: 0x4e301d,
        windowGlow: 0xffc76e,
        windowFrame: 0x523420,
        archedWindow: true,
        greenhouseGlass: false,
        ambientWarmth: 0xffd79e,
      };
    case "library":
    case "hall":
      return {
        wainscot: 0x7a5438,
        woodTrim: 0x573a24,
        windowGlow: 0xffe9bd,
        windowFrame: 0x61412a,
        archedWindow: true,
        greenhouseGlass: false,
        ambientWarmth: 0xffe8c2,
      };
    case "workshop":
      return {
        wainscot: 0x6f5b4a,
        woodTrim: 0x4c3f34,
        windowGlow: 0xffdfa8,
        windowFrame: 0x484a50,
        archedWindow: false,
        greenhouseGlass: false,
        ambientWarmth: 0xffe0b0,
      };
    case "cabin":
      return {
        wainscot: 0x7e5434,
        woodTrim: 0x5c3b22,
        windowGlow: 0xffe2a3,
        windowFrame: 0x5e3c22,
        archedWindow: false,
        greenhouseGlass: false,
        ambientWarmth: 0xffdfa6,
      };
    case "market":
      return {
        wainscot: 0x8e633d,
        woodTrim: 0x684628,
        windowGlow: 0xfff0c9,
        windowFrame: 0x724e2d,
        archedWindow: false,
        greenhouseGlass: false,
        ambientWarmth: 0xffecc7,
      };
    case "farmhouse":
    case "home":
    default:
      return {
        wainscot: 0x8d6340,
        woodTrim: 0x65452b,
        windowGlow: 0xffe9b5,
        windowFrame: 0x6e4a2d,
        archedWindow: false,
        greenhouseGlass: false,
        ambientWarmth: 0xffe5b8,
      };
  }
}

/** 绘制地板网格与不规则自然地景托盘 */
function appendFloorAndFoundation(
  vb: VoxelBuilder,
  bp: InteriorBlueprint,
  rand: () => number,
): void {
  const W = bp.width;
  const H = bp.height;

  // 1. 按室外生态拼接不规则自然托盘（替换矩形黑块底座）
  appendOrganicDioramaBase(vb, bp, rand);

  // 以马桶和淋浴为起点，划定湿区铺装范围。
  const bathFixtures = (bp.furniture ?? []).filter(
    (f) => f.type === "toilet" || f.type === "shower",
  );
  let bathBox: { x0: number; y0: number; x1: number; y1: number } | null = null;
  if (bathFixtures.length > 0) {
    const nearWash = (bp.furniture ?? []).filter(
      (f) =>
        f.type === "washstand" &&
        bathFixtures.some((b) => Math.abs(b.x - f.x) + Math.abs(b.y - f.y) <= 3),
    );
    const allBath = [...bathFixtures, ...nearWash];
    const fx0 = Math.min(...allBath.map((f) => f.x));
    const fy0 = Math.min(...allBath.map((f) => f.y));
    const fx1 = Math.max(...allBath.map((f) => f.x + f.w));
    const fy1 = Math.max(...allBath.map((f) => f.y + f.h));
    const parts = (bp.furniture ?? []).filter((f) => f.type === "partition");
    let x0 = 1, x1 = W - 1, y0 = 1, y1 = H - 1;
    for (const p of parts) {
      if (p.h > p.w && p.y <= fy1 + 2 && p.y + p.h >= fy0 - 1) {
        if (p.x + p.w <= fx0) x0 = Math.max(x0, p.x + p.w);
        if (p.x >= fx1) x1 = Math.min(x1, p.x);
      } else if (p.w >= p.h && p.x <= fx1 + 1 && p.x + p.w >= fx0 - 1) {
        if (p.y + p.h <= fy0) y0 = Math.max(y0, p.y + p.h);
        if (p.y >= fy1) y1 = Math.min(y1, p.y);
      }
    }
    if (x1 - x0 <= 6 && y1 - y0 <= 6) {
      bathBox = {
        x0: x0 === 1 ? 0 : x0,
        y0: y0 === 1 ? 0 : y0,
        x1: x1 === W - 1 ? W : x1,
        y1: y1 === H - 1 ? H : y1,
      };
    } else if (fx1 - fx0 <= 5 && fy1 - fy0 <= 4) {
      bathBox = { x0: fx0, y0: fy0, x1: fx1, y1: Math.max(fy0 + 2, fy1) };
    }
  }

  // 2. 格纹/条纹地板砖（严格 y: -0.35 .. 0.0）
  for (let gx = 0; gx < W; gx++) {
    for (let gz = 0; gz < H; gz++) {
      const checker = (gx + gz) % 2 === 0;
      let col = 0xc29263;
      if (bathBox && gx >= bathBox.x0 && gx < bathBox.x1 && gz >= bathBox.y0 && gz < bathBox.y1) {
        col = homeColors[bp.id] ? homeColors[bp.id]![1] - (checker ? 0 : 0x090907)
          : bp.id==="house" ? (checker?0x85aaa2:0x799f99)
          : bp.id==="in_watermill" ? (checker?0x497d7c:0x568986)
          : bp.id==="in_shop_blacksmith" ? (checker?0x656164:0x746e69)
          : bp.id==="in_shop_carpenter" ? (checker?0xa87547:0xb9814a)
          : bp.id==="in_forest_cabin" ? (checker?0x595953:0x65615b) : bp.id==="in_beach_hut"
          ? [0x78958d,0x708e88,0x849e92,0x799991][(gx*7+gz*3+gx*gz)%4]!
          : checker ? 0xf7f8f8 : 0xe9eeee;
      } else if (bp.id === "house" && gx < 6 && gz < 8) {
        // 农舍西北厨餐区：暖米陶砖格纹地板，自然区分生活区
        col = checker ? 0xe5d7be : 0xd3c2a6;
      } else if (bp.id === "house" && (W===26 ? gx>=18 && gz<11 : gx>=10 && gz<5)) {
        // 农舍东北独立卧室：深暖木板
        col = gz % 2 === 0 ? (checker ? 0xab7c4e : 0xa17246) : checker ? 0x996b40 : 0xa27448;
      } else if (bp.floor === "wood") {
        col = checker ? 0xc79563 : 0xb88554;
        if (rand() > 0.78) col = 0xbe8c5b;
      } else if (bp.floor === "planks") {
        const rowAlt = gz % 2 === 0;
        col = rowAlt ? (checker ? 0x9f7248 : 0x956941) : checker ? 0x8b603b : 0x946840;
      } else if (bp.floor === "stone") {
        col = checker ? 0x989691 : 0x8b8984;
        if (rand() > 0.8) col = 0xa29f98;
      } else {
        // tile：诊所/温室微调色调，其余用暖米瓷砖格纹
        if (bp.theme === "clinic") {
          col = checker ? 0xeef5f2 : 0xd6e6df;
        } else if (bp.theme === "greenhouse") {
          col = checker ? 0xe5dfd0 : 0xcad6c3;
        } else {
          col = checker ? 0xebe2d0 : 0xd6cab4;
        }
      }
      const bath = bathBox && gx >= bathBox.x0 && gx < bathBox.x1 && gz >= bathBox.y0 && gz < bathBox.y1;
      const kitchen = bp.id === "house" && gx < 6 && gz < 8;
      if(bp.id==="in_shop_blacksmith" && gx<12){
        const distance=Math.hypot(gx-3.5,gz-2);
        col=distance<2.7?(checker?0x53494a:0x5d5050):distance<4.6?(checker?0x756661:0x786e68):col;
      }
      if(bp.id==="in_watermill" && gx<12) col=checker?0x946440:0x8b6042;
      floorTile(vb, gx, gz, col, !bath && !kitchen && (bp.floor === "wood" || bp.floor === "planks"));
    }
  }
}

/** 在北墙或西墙绘制一扇带木框、窗棂与暖色发光玻璃的体素窗 */
function appendWallWindow(
  vb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  wall: "north" | "west",
  pos: number,
  winW: number,
  themePal: ReturnType<typeof getThemePalette>,
): void {
  const y0 = themePal.greenhouseGlass ? 1.02 : 1.24;
  const winH = themePal.greenhouseGlass ? 1.85 : themePal.archedWindow ? 1.56 : 1.32;
  const frameT = 0.10;
  const glassColor = themePal.windowGlow;
  const frameColor = themePal.windowFrame;

  if (wall === "north") {
    const x0 = pos - winW * 0.5;
    // 发光窗面（略微凸出抹灰面 z=-0.06，放置在 z: -0.055 .. -0.005）
    emissiveVb.block(x0 + frameT, y0 + frameT, -0.055, winW - frameT * 2, winH - frameT * 2, 0.05, glassColor);
    if (themePal.archedWindow) {
      // 拱顶台阶式上沿发光块
      const archW = Math.max(0.4, winW - frameT * 4);
      emissiveVb.block(pos - archW * 0.5, y0 + winH - frameT, -0.055, archW, 0.16, 0.05, glassColor);
      vb.block(pos - archW * 0.5 - frameT, y0 + winH - frameT, -0.04, archW + frameT * 2, 0.10, 0.11, frameColor);
      vb.block(pos - archW * 0.5, y0 + winH + 0.06, -0.04, archW, 0.10, 0.11, frameColor);
    }
    // 窗台（突出至 z=0.10）
    vb.block(x0 - 0.08, y0 - 0.06, -0.04, winW + 0.16, 0.12, 0.15, frameColor);
    // 上下左右窗框
    vb.block(x0, y0 + winH - frameT, -0.04, winW, frameT, 0.11, frameColor);
    vb.block(x0, y0 + 0.06, -0.04, frameT, winH - frameT - 0.06, 0.11, frameColor);
    vb.block(x0 + winW - frameT, y0 + 0.06, -0.04, frameT, winH - frameT - 0.06, 0.11, frameColor);
    // 十字窗棂
    vb.block(pos - 0.035, y0 + 0.06, -0.02, 0.07, winH - frameT - 0.06, 0.07, frameColor);
    vb.block(x0 + frameT, y0 + winH * 0.52, -0.02, winW - frameT * 2, 0.07, 0.07, frameColor);
    if (themePal.greenhouseGlass && winW >= 2.0) {
      // 温室增加额外竖棂
      vb.block(x0 + winW * 0.27, y0 + 0.06, -0.02, 0.06, winH - frameT - 0.06, 0.06, frameColor);
      vb.block(x0 + winW * 0.73, y0 + 0.06, -0.02, 0.06, winH - frameT - 0.06, 0.06, frameColor);
    }
  } else {
    const z0 = pos - winW * 0.5;
    emissiveVb.block(-0.055, y0 + frameT, z0 + frameT, 0.05, winH - frameT * 2, winW - frameT * 2, glassColor);
    if (themePal.archedWindow) {
      const archW = Math.max(0.4, winW - frameT * 4);
      emissiveVb.block(-0.055, y0 + winH - frameT, pos - archW * 0.5, 0.05, 0.16, archW, glassColor);
      vb.block(-0.04, y0 + winH - frameT, pos - archW * 0.5 - frameT, 0.11, 0.10, archW + frameT * 2, frameColor);
      vb.block(-0.04, y0 + winH + 0.06, pos - archW * 0.5, 0.11, 0.10, archW, frameColor);
    }
    vb.block(-0.04, y0 - 0.06, z0 - 0.08, 0.15, 0.12, winW + 0.16, frameColor);
    vb.block(-0.04, y0 + winH - frameT, z0, 0.11, frameT, winW, frameColor);
    vb.block(-0.04, y0 + 0.06, z0, 0.11, winH - frameT - 0.06, frameT, frameColor);
    vb.block(-0.04, y0 + 0.06, z0 + winW - frameT, 0.11, winH - frameT - 0.06, frameT, frameColor);
    vb.block(-0.02, y0 + 0.06, pos - 0.035, 0.07, winH - frameT - 0.06, 0.07, frameColor);
    vb.block(-0.02, y0 + winH * 0.52, z0 + frameT, 0.07, 0.07, winW - frameT * 2, frameColor);
  }
}

/** 绘制北/西剖面墙体、木护墙板、顶梁、窗框、以及东/南低矮收边与门口地垫 */
function appendCutawayWallsAndDoor(
  vb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  bp: InteriorBlueprint,
  themePal: ReturnType<typeof getThemePalette>,
  wallH = 3.2,
): void {
  const W = bp.width;
  const H = bp.height;
  const wallCol = parseHexColor(bp.wallColor, 0xf2e4cc);
  const wainscotCol = themePal.wainscot;
  const trimCol = themePal.woodTrim;

  // 北墙若有内部连通门（y=0），分段留出拱门通道
  const northDoorXs = (bp.innerDoors ?? []).filter((d) => d.y === 0).map((d) => d.x).sort((a, b) => a - b);
  let nx = 0;
  for (const dx of northDoorXs) {
    if (dx > nx) {
      vb.block(nx === 0 ? -0.38 : nx, 0, -0.38, (nx === 0 ? 0.38 : 0) + (dx - nx), wallH, 0.32, wallCol);
      vb.block(nx, 0, -0.06, dx - nx, 0.90, 0.06, wainscotCol);
      vb.block(nx, 0, 0, dx - nx, 0.15, 0.04, trimCol, { skipBottom: true });
      vb.block(nx, 0.88, -0.06, dx - nx, 0.08, 0.10, trimCol);
    }
    // 门洞上方过梁墙段
    vb.block(dx, 2.55, -0.38, 1.0, Math.max(0.2, wallH - 2.55), 0.32, wallCol);
    nx = dx + 1;
  }
  if (nx < W) {
    const startX = nx === 0 ? -0.38 : nx;
    vb.block(startX, 0, -0.38, (W + 0.24) - startX, wallH, 0.32, wallCol);
    vb.block(nx, 0, -0.06, W - nx, 0.90, 0.06, wainscotCol);
    vb.block(nx, 0, 0, W - nx, 0.15, 0.04, trimCol, { skipBottom: true });
    vb.block(nx, 0.88, -0.06, W - nx, 0.08, 0.10, trimCol);
  }
  // 北墙顶面收口木梁（y: wallH .. wallH + 0.16）
  vb.block(-0.40, wallH, -0.40, W + 0.66, 0.16, 0.44, trimCol);

  // --- 西墙（近西南端按阶梯落差收低，去掉直棱盒子感）---
  const westMainZ = Math.max(2, H - 2.2);
  vb.block(-0.38, 0, 0, 0.32, wallH, westMainZ, wallCol);
  vb.block(-0.38, 0, westMainZ, 0.32, Math.max(1.8, wallH - 0.9), H + 0.24 - westMainZ, wallCol);
  // 西墙木护墙板（x: -0.06 .. 0.0）
  vb.block(-0.06, 0, 0, 0.06, 0.90, H, wainscotCol);
  // 西墙踢脚线与护墙压条
  vb.block(0, 0, 0.04, 0.04, 0.15, H - 0.04, trimCol, { skipBottom: true });
  vb.block(-0.06, 0.88, 0.04, 0.10, 0.08, H - 0.04, trimCol);
  // 西墙顶面收口木梁（跟随阶梯高度）
  vb.block(-0.40, wallH, 0.04, 0.44, 0.16, westMainZ, trimCol);
  vb.block(-0.40, Math.max(1.8, wallH - 0.9), westMainZ, 0.44, 0.16, H + 0.26 - westMainZ, trimCol);

  // --- 装饰竖向立柱（增强木构屋架节奏感）---
  vb.block(0, 0, 0, 0.16, wallH, 0.16, trimCol, { skipBottom: true });
  vb.block(W - 0.12, 0, -0.06, 0.16, wallH, 0.16, trimCol, { skipBottom: true });
  vb.block(-0.06, 0, H - 0.12, 0.16, Math.max(1.8, wallH - 0.9), 0.16, trimCol, { skipBottom: true });

  // --- 东侧 & 南侧低矮剖面收边条（高仅 0.22，完全不遮挡相机视野）---
  const curbH = 0.22;
  const doorX = bp.door.x;
  const doorY = bp.door.y;

  // 东侧收边（x: W .. W + 0.24）
  if (doorX >= W - 1 && doorY > 0 && doorY < H - 1) {
    if (doorY > 0) vb.block(W, 0, 0, 0.24, curbH, doorY, trimCol);
    if (doorY + 1 < H) vb.block(W, 0, doorY + 1, 0.24, curbH, H - doorY - 1, trimCol);
  } else {
    vb.block(W, 0, 0, 0.24, curbH, H + 0.24, trimCol);
  }

  // 南侧收边（z: H .. H + 0.24，在门口位置留出干净通道口）
  const southDoor = doorY >= H - 1;
  if (southDoor) {
    const gapStart = Math.max(0, doorX - 0.15);
    const gapEnd = Math.min(W, doorX + 1.15);
    if (gapStart > 0) vb.block(0, 0, H, gapStart, curbH, 0.24, trimCol);
    if (gapEnd < W) vb.block(gapEnd, 0, H, W - gapEnd, curbH, 0.24, trimCol);
    // 门框小立柱提示出口位置
    vb.block(Math.max(0, gapStart - 0.12), 0, H - 0.02, 0.14, 0.52, 0.28, 0x7b5434);
    vb.block(Math.min(W - 0.14, gapEnd - 0.02), 0, H - 0.02, 0.14, 0.52, 0.28, 0x7b5434);
    // 木门槛
    vb.block(gapStart, 0, H, gapEnd - gapStart, 0.06, 0.24, 0x9c6d42, { skipBottom: true });
  } else {
    vb.block(0, 0, H, W, curbH, 0.24, trimCol);
  }

  // --- 门口迎宾地垫（放置在 blueprint.door 格内）---
  const matX = Math.max(0.1, Math.min(W - 0.9, doorX + 0.08));
  const matZ = Math.max(0.1, Math.min(H - 0.9, doorY + 0.14));
  vb.block(matX, 0, matZ, 0.84, 0.036, 0.66, 0xb85c42, { skipBottom: true });
  vb.block(matX + 0.10, 0.036, matZ + 0.09, 0.64, 0.014, 0.48, 0xe8c78a, { skipBottom: true });

  // 若门在北墙（doorY === 0），在北墙画一扇实木门框
  if (doorY === 0) {
    vb.block(doorX - 0.08, 0, -0.05, 1.16, 2.25, 0.12, trimCol, { skipBottom: true });
    vb.block(doorX + 0.04, 0.04, -0.02, 0.92, 2.10, 0.08, 0x8f5f38);
    vb.block(doorX + 0.78, 1.02, 0.06, 0.09, 0.12, 0.06, 0xe8c258);
  }

  // --- 避开壁炉、高书架、衣柜、淋浴、隔断墙与北墙内门区域，在北墙和西墙布置发光窗户 ---
  const tallNorthTypes = new Set<InteriorFurnitureType>(["tv_wall", "fireplace", "bookshelf", "partition", "wardrobe", "shower"]);
  // 给北墙挂毯、价目板和工具架让位。
  const displays: Record<string, [number, number]> = {
    in_town_hall: [5.4, 10.6], in_shop_general: [11.6, 14.2],
    in_shop_carpenter: [7.2, 10], in_shop_blacksmith: [8.2, 10.8],
    in_beach_hut: [1.2, 3.6], in_watermill: [5.4, 9.2],
  };
  const display = displays[bp.id];
  const northBlocked = (cx: number, halfW: number): boolean => {
    if (display && cx + halfW > display[0] && cx - halfW < display[1]) return true;
    if (doorY === 0 && Math.abs(cx - (doorX + 0.5)) < halfW + 0.85) return true;
    for (const dx of northDoorXs) {
      if (Math.abs(cx - (dx + 0.5)) < halfW + 0.85) return true;
    }
    for (const f of bp.furniture) {
      if (f.y <= 1.2 && tallNorthTypes.has(f.type)) {
        const pad = f.type === "partition" ? 0.45 : 0.25;
        if (cx + halfW > f.x - pad && cx - halfW < f.x + f.w + pad) return true;
      }
    }
    return false;
  };
  const westBlocked = (cz: number, halfW: number): boolean => {
    for (const f of bp.furniture) {
      if (f.x <= 1.2 && tallNorthTypes.has(f.type)) {
        const pad = f.type === "partition" ? 0.45 : 0.25;
        if (cz + halfW > f.y - pad && cz - halfW < f.y + f.h + pad) return true;
      }
    }
    return false;
  };

  const winW = themePal.greenhouseGlass ? 2.1 : 1.36;
  const northSlots =
    bp.id === "house" ? (W === 26 ? [15.98,21.5] : []) :
    W >= 12 ? [W * 0.24, W * 0.5, W * 0.76] : W >= 8 ? [W * 0.3, W * 0.7] : [W * 0.5];
  for (const cx of northSlots) {
    if (cx - winW * 0.5 < 0.7 || cx + winW * 0.5 > W - 0.7) continue;
    if (!northBlocked(cx, winW * 0.5)) {
      appendWallWindow(vb, emissiveVb, "north", cx, winW, themePal);
      if (bp.theme === "home" || bp.theme === "cabin") {
        const drape = pick([0x426c64, 0xa45143, 0x4b6c8c, 0xc5844b], seededRand(hashString(bp.id))());
        vb.box(cx, 2.71, .12, winW + .53, .075, .08, trimCol);
        for (const side of [-1, 1]) {
          const u = cx + side * (winW / 2 + .05);
          vb.box(u, 1.99, .12, .23, 1.39, .13, drape);
          vb.box(u, 1.71, .19, .25, .08, .05, 0xe6b65c);
          vb.box(u + side * .14, 2.71, .12, .12, .13, .13, 0xdba45e);
        }
      }
    }
  }

  if (H >= 6) {
    const westWinW = themePal.greenhouseGlass ? 1.9 : 1.28;
    const westSlots = H >= 10 ? [H * 0.32, H * 0.68] : [H * 0.5];
    for (const cz of westSlots) {
      if (cz - westWinW * 0.5 < 0.7 || cz + westWinW * 0.5 > H - 0.7) continue;
      if (!westBlocked(cz, westWinW * 0.5)) {
        appendWallWindow(vb, emissiveVb, "west", cz, westWinW, themePal);
      }
    }
  }
}

/** 绘制单个体素家具（完整支持全部 15 种类型，严格对齐 { x, y, w, h }） */
export function appendFurniture(
  vb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  ghostVb: VoxelBuilder,
  f: InteriorFurniture,
  bp: InteriorBlueprint,
  rand: () => number,
): void {
  const x = f.x;
  const z = f.y;
  const w = Math.max(0.5, f.w);
  const d = Math.max(0.5, f.h);
  const cx = x + w * 0.5;
  const cz = z + d * 0.5;

  switch (f.type) {
    case "counter": {
      const baseCol = bp.theme === "clinic" ? 0xdde5e2 : bp.theme === "tavern" ? 0x6b4328 : 0x8d5e37;
      const topCol = bp.theme === "clinic" ? 0xf5f8f7 : 0xd2a470;
      const trimCol = bp.theme === "clinic" ? 0x9bb5ad : 0x5c3a20;
      // 底座与台面
      vb.block(x + 0.06, 0, z + 0.06, w - 0.12, 0.84, d - 0.12, baseCol, { skipBottom: true });
      vb.block(x + 0.02, 0.84, z + 0.02, w - 0.04, 0.12, d - 0.04, topCol);
      // 正面装饰踢脚与木条
      vb.block(x + 0.04, 0, z + d - 0.06, w - 0.08, 0.12, 0.05, trimCol, { skipBottom: true });
      if (bp.id === "in_shop_general" && w >= 5) {
        grocerCounter(vb, x, cz);
        break;
      }
      if (bp.id === "in_shop_flower") break;
      vb.block(x + 0.20, 0.96, cz - 0.14, 0.28, 0.24, 0.24, 0x4b4e57);
      vb.block(x + 0.24, 1.20, cz - 0.10, 0.20, 0.08, 0.16, 0xe8c45e);
      if (w >= 2.0) {
        vb.block(x + w - 0.48, 0.96, cz - 0.12, 0.22, 0.26, 0.22, 0xe8d9b8);
        vb.block(x + w - 0.45, 1.22, cz - 0.09, 0.16, 0.06, 0.16, 0xb85a3a);
      }
      break;
    }

    case "table": {
      const legCol = 0x6c482b;
      const topCol = bp.theme === "tavern" ? 0x9c6a3e : 0xba8857;
      const pad = 0.08;
      const legW = 0.12;
      // 四条桌腿
      vb.block(x + pad, 0, z + pad, legW, 0.68, legW, legCol, { skipBottom: true });
      vb.block(x + w - pad - legW, 0, z + pad, legW, 0.68, legW, legCol, { skipBottom: true });
      vb.block(x + pad, 0, z + d - pad - legW, legW, 0.68, legW, legCol, { skipBottom: true });
      vb.block(x + w - pad - legW, 0, z + d - pad - legW, legW, 0.68, legW, legCol, { skipBottom: true });
      // 桌面
      vb.block(x + 0.04, 0.68, z + 0.04, w - 0.08, 0.11, d - 0.08, topCol);
      // 桌上小物（麦金百货自动渲染为面包烘焙展示台，其余房间放桌旗蜡烛）
      if (homeColors[bp.id] || bp.theme === "clinic" || bp.id === "in_shop_tavern" || bp.id === "in_shop_flower") break;
      if (bp.theme === "market") {
        // 格纹烘焙布 + 烤盘上的金黄圆面包、法棍、可颂与浆果司康
        vb.block(x + 0.14, 0.795, z + 0.14, w - 0.28, 0.025, d - 0.28, 0xf2e6d0, { skipBottom: true });
        vb.block(x + 0.22, 0.825, z + 0.22, w - 0.44, 0.04, d - 0.44, 0x5c4636, { skipBottom: true }); // 烘烤托盘
        if (w >= 3) {
          // 后排垫高，前排留出价签。商品使用 architecture 的原生物品网格。
          vb.box(cx, .965, cz - .37, w - .49, .20, .73, 0x975335);
          for (const row of [-1, 1]) {
            const top = row < 0 ? 1.065 : .865;
            for (const dx of [-.82, 0, .82]) {
              vb.box(cx + dx, top + .013, cz + row * .37, .765, .026, .64, 0xffe4ac);
              vb.box(cx + dx, top + .03, cz + row * .37 + .33, .78, .06, .045, 0xc58546);
            }
          }
          for (let i = 0; i < 13; i++) {
            vb.box(cx + (i - 6) * .21, .73, z + d - .04, .21, .19, .045, i % 2 ? 0xb74136 : 0xffedcb);
          }
          for (const dx of [-.82, 0, .82]) {
            vb.box(cx + dx, .84, cz + .79, .36, .18, .05, 0x543424);
            vb.box(cx + dx, .84, cz + .82, .30, .13, .02, 0xffefbf);
            vb.box(cx + dx, .84, cz + .836, .16, .03, .015, 0x995335);
          }
        } else {
          vb.box(cx, .945, cz - .38, 1, .16, .16, 0xd39556);
          for (const s of [-1, 1]) vb.box(cx + s * .57, .945, cz - .38, .14, .07, .07, 0x713a22);
        }
      } else if (bp.theme !== "library" && bp.theme !== "hall") {
        if (w >= 1.5) {
          vb.block(cx - 0.22, 0.795, z + 0.10, 0.44, 0.025, d - 0.20, 0xd9c7a3, { skipBottom: true });
        }
        const candleZ = d >= 2 ? cz + .43 : cz;
        vb.block(cx - 0.09, 0.825, candleZ - 0.09, 0.18, 0.18, 0.18, 0xf2ede2);
        emissiveVb.block(cx - 0.04, 1.005, candleZ - 0.04, 0.08, 0.09, 0.08, 0xffcc66);
      }
      break;
    }

    case "chair": {
      const wood = 0x7e5332;
      const cushion = bp.theme==="hall" ? 0x365677 : bp.theme==="library" ? 0x476447 : pick([0xc96c52, 0x6f9672, 0xd8a852, 0x6d8aa8], rand());
      const cw = Math.min(0.62, w - 0.14);
      const cd = Math.min(0.62, d - 0.14);
      const sx = cx - cw * 0.5;
      const sz = cz - cd * 0.5;
      const lw = 0.09;
      vb.block(sx, 0, sz, lw, 0.42, lw, wood, { skipBottom: true });
      vb.block(sx + cw - lw, 0, sz, lw, 0.42, lw, wood, { skipBottom: true });
      vb.block(sx, 0, sz + cd - lw, lw, 0.42, lw, wood, { skipBottom: true });
      vb.block(sx + cw - lw, 0, sz + cd - lw, lw, 0.42, lw, wood, { skipBottom: true });
      vb.block(sx, 0.42, sz, cw, 0.09, cd, wood);
      vb.block(sx + 0.05, 0.51, sz + 0.05, cw - 0.10, 0.06, cd - 0.10, cushion, { skipBottom: true });

      // 自动检测邻近桌/书桌/柜台，让椅背背向桌子、座位面向桌子（不再统一面朝屏幕）
      const yaw = chairYaw(f, bp.furniture);
      const faceDir = yaw === Math.PI ? "north" : yaw > 0 ? "east" : yaw < 0 ? "west" : "south";
      if (faceDir === "east") {
        vb.block(sx, 0.51, sz, 0.09, 0.48, cd, wood);
      } else if (faceDir === "west") {
        vb.block(sx + cw - 0.09, 0.51, sz, 0.09, 0.48, cd, wood);
      } else if (faceDir === "north") {
        vb.block(sx, 0.51, sz + cd - 0.09, cw, 0.48, 0.09, wood);
      } else {
        vb.block(sx, 0.51, sz, cw, 0.48, 0.09, wood);
      }
      break;
    }

    case "bed": {
      const frame = 0x734b2c;
      const blanket = homeColors[bp.id] ? homeColors[bp.id]![w === 1 ? 1 : 0] : bp.id==="house" ? (x>21?0xb55040:0x327976) :
        bp.id==="in_watermill"?0x26757b:bp.id==="in_shop_blacksmith"?0x983935:bp.id==="in_shop_carpenter"?0x53764a:
        bp.id==="in_beach_hut" ? 0x367b89 : pick([0xc85c4d, 0x5c85a6, 0x729c68, 0xc98b44, 0x8f6aa8], rand());
      const pillow = 0xf7f3eb;
      const sheet = 0xede6d8;
      // 床架与床头板
      vb.block(x + 0.06, 0, z + 0.06, w - 0.12, 0.34, d - 0.12, frame, { skipBottom: true });
      vb.block(x + 0.04, 0.34, z + 0.04, w - 0.08, 0.72, 0.14, 0x5c3a20);
      vb.block(x + 0.04, 0.34, z + d - 0.16, w - 0.08, 0.28, 0.12, 0x5c3a20);
      // 床垫与被子
      vb.block(x + 0.10, 0.34, z + 0.18, w - 0.20, 0.20, d - 0.34, sheet);
      const quiltStart = z + 0.18 + (d - 0.34) * 0.34;
      const quiltLen = Math.max(0.3, (d - 0.34) * 0.66);
      vb.block(x + 0.08, 0.46, quiltStart, w - 0.16, 0.14, quiltLen, blanket);
      // 枕头（宽床自动呈现并排双枕头，单人床单枕）
      const pillowD = Math.min(0.42, d * 0.24);
      if (w >= 1.8) {
        const pw = (w - 0.46) * 0.5;
        vb.block(x + 0.16, 0.54, z + 0.22, pw, 0.13, pillowD, pillow, { skipBottom: true });
        vb.block(x + 0.30 + pw, 0.54, z + 0.22, pw, 0.13, pillowD, pillow, { skipBottom: true });
      } else {
        vb.block(x + 0.18, 0.54, z + 0.22, w - 0.36, 0.13, pillowD, pillow, { skipBottom: true });
      }
      break;
    }

    case "bookshelf": {
      if(bp.id==="in_library" && d>w){
        // 长书架两端保留木封板，书脊沿长边朝向阅览区。
        const dir = cx<8 ? 1 : -1;
        const face = cx+dir*(w/2-.08);
        vb.box(cx,1.02,cz,w-.22,2.04,d-.16,0x523325);
        for(const end of [z+.1,z+d-.1]){
          vb.box(cx,1.02,end,w-.08,2.04,.16,0x744729);
          for(const y of [.32,1,1.68]) vb.box(cx,y,end+.086,w-.44,.56,.038,0x915e35);
        }
        for(let i=0;i<=4;i++) vb.box(cx,.06+i*.486,cz,w-.07,.083,d-.11,0x976339);
        for(let i=0;i<3;i++){
          const start=z+.2+i*1.2;
          if(i)vb.box(face,1,start-.045,.18,2,.09,0xb88448);
          for(let row=0;row<4;row++)for(let j=0;j<8;j++){
            const u=start+.07+j*.137,y=.102+row*.486,h=.26+rand()*.126;
            vb.box(face,y+h/2,u,.15,h,.123,pick([0x7c3731,0x38565c,0x4c673f,0xac763c,0x573638],rand()));
            vb.box(face+dir*.08,y+.09,u,.02,.027,.1,0xe0b971);
          }
        }
        break;
      }
      const wood = bp.theme === "clinic" ? 0xdbe5e2 : 0x6f492c;
      const backCol = bp.theme === "clinic" ? 0xc2d4ce : 0x4f331e;
      const sh = 2.05;
      // 背板与两侧立板
      vb.block(x + 0.04, 0, z + 0.04, w - 0.08, sh, 0.14, backCol, { skipBottom: true });
      vb.block(x + 0.04, 0, z + 0.04, 0.12, sh, d - 0.08, wood, { skipBottom: true });
      vb.block(x + w - 0.16, 0, z + 0.04, 0.12, sh, d - 0.08, wood, { skipBottom: true });
      const levels = [0.06, 0.56, 1.06, 1.56, sh - 0.10];
      for (const ly of levels) {
        vb.block(x + 0.16, ly, z + 0.08, w - 0.32, 0.08, d - 0.14, wood);
      }
      const innerW = Math.max(0.2, w - 0.36);
      // 货品贴前沿陈列，避免被上层搁板遮住。
      const lip = z + d - .09;
      for (const side of [-1, 1]) {
        const u = cx + side * (w * .5 - .11);
        for (const y of [.14, 1.95]) vb.box(u, y, lip + .025, .17, .10, .13, 0xc0924a);
      }
      if (bp.theme === "tavern") {
        // 酒馆专属：发光木质酒瓶陈列背架 + 橡木酒杯
        const bottleCols = [0x4c9e59, 0xd48d3b, 0xb8433b, 0x5d8eb8, 0xe8c456];
        emissiveVb.block(x + 0.16, 0.64, z + 0.18, innerW, 1.24, 0.04, 0xffd894);
        for (let row = 0; row < 4; row++) {
          const baseY = levels[row]! + 0.08;
          for (let bx = x + 0.24; bx + 0.16 < x + 0.16 + innerW; bx += 0.28) {
            if (rand() > 0.18) {
              const col = pick(bottleCols, rand());
              vb.block(bx, baseY, lip - .17, .17, .24, .17, col, { skipBottom: true });
              vb.block(bx + .045, baseY + .24, lip - .12, .08, row === 3 ? .06 : .095, .08, col);
              vb.box(bx + .085, baseY + .12, lip, .11, .085, .025, 0xffdeb0);
            }
          }
        }
      } else if (bp.id === "in_town_hall") {
        for(let row=0;row<4;row++){
          const y=levels[row]!+.08;
          const count = row<2 ? w+1 : w*4;
          const pitch=innerW/count;
          for(let i=0;i<count;i++){
            const u=cx+(i+.5-count/2)*pitch;
            const drawer=row<2;
            const col=drawer?0x344961:[0x486478,0x824434,0x977948][Math.floor(i/3)%3]!;
            vb.box(u,y+.19,lip-.17,pitch-.022,.38,.36,col);
            vb.box(u,y+.24,lip+.02,drawer?.31:.12,.12,.03,drawer?0xc29b58:0xf2e4bf);
            vb.box(u,y+.24,lip+.04,drawer?.22:.065,.043,.02,drawer?0xffecc3:0x37404c);
            if(drawer)vb.box(u,y+.10,lip+.04,.19,.035,.08,0xe3be78);
          }
        }
      } else if (bp.theme === "clinic") {
        // 下层分药抽屉，上层按剂型分组。
        for (let row = 0; row < 4; row++) {
          const base = levels[row]! + .08;
          const count = row < 2 ? 6 : 12;
          const pitch = innerW / count;
          for (let i = 0; i < count; i++) {
            const u = cx + (i + .5 - count / 2) * pitch;
            if (row < 2) {
              vb.box(u, base+.2, lip-.15, pitch-.024,.39,.32, (i+row)%2 ? 0x397974 : 0x427f77);
              vb.box(u, base+.24, lip+.024,.25,.13,.035,0xd3a761);
              vb.box(u, base+.24, lip+.047,.18,.068,.02,0xffefd2);
              vb.box(u, base+.11, lip+.042,.14,.044,.07,0x203e42);
            } else {
              const amber = (Math.floor(i/3)+row)%2 === 0;
              const h = amber ? .245 : .19;
              vb.box(u,base+h/2,lip-.12,.19,h,.19,amber ? 0x97532c : 0x387f78);
              vb.box(u,base+h+.036,lip-.12,.12,.072,.12,amber ? 0xd79d52 : 0xf6edd7);
              vb.box(u,base+h*.5,lip-.019,.16,.099,.02,0xf9edcf);
              vb.box(u,base+h*.5,lip-.005,.08,.026,.014,0x825e45);
            }
          }
        }
      } else if (bp.theme === "market") {
        pantry(vb, x, lip, w, levels);
      } else {
        const bookCols = [0xc95248, 0x4f7da8, 0x64945e, 0xdba448, 0x8d639e, 0xc77746, 0x4f8c87];
        for (let row = 0; row < 4; row++) {
          const baseY = levels[row]! + 0.08;
          let bx = x + 0.18;
          while (bx + 0.12 < x + 0.18 + innerW) {
            const bw = 0.10 + (rand() > 0.65 ? 0.05 : 0);
            const bh = 0.25 + rand() * (row === 3 ? 0.05 : 0.14);
            if (rand() > 0.14) {
              vb.block(bx, baseY, z + 0.18, Math.min(bw, x + 0.18 + innerW - bx), bh, Math.max(0.18, d - 0.28), pick(bookCols, rand()), {
                skipBottom: true,
              });
            }
            bx += bw + 0.02;
          }
        }
      }
      break;
    }

    case "tea_stove": {
      // Pale oak cupboard, white ceramic hob and brass kettle; no industrial chimney.
      vb.block(x+.08,0,z+.08,w-.16,.68,d-.16,0xcaa77b,{skipBottom:true});
      vb.block(x+.04,.68,z+.04,w-.08,.10,d-.08,0xeee8d8);
      vb.block(x+.17,.15,z+d-.07,w-.34,.43,.04,0xe4d6bb);
      vb.block(cx-.13,.78,cz-.13,.26,.04,.26,0x7c7568);
      vb.block(cx-.14,.82,cz-.12,.28,.22,.24,0xe7dfca);
      vb.block(cx-.10,1.04,cz-.08,.20,.04,.16,0xb79a55);
      vb.block(cx-.025,1.08,cz-.025,.05,.05,.05,0x8d7042);
      vb.block(cx+.14,.91,cz-.04,.12,.07,.08,0xb79a55);
      vb.block(cx-.22,.89,cz-.09,.06,.18,.18,0x8d7042);
      break;
    }

    case "stove": {
      // 铸铁灶台 + 炉膛暖火 + 烟囱 + 铜锅
      vb.block(x + 0.06, 0, z + 0.06, w - 0.12, 0.88, d - 0.12, 0x3b3d42, { skipBottom: true });
      vb.block(x + 0.04, 0.88, z + 0.04, w - 0.08, 0.08, d - 0.08, 0x2a2c30);
      // 炉门火光
      emissiveVb.block(cx - 0.20, 0.24, z + d - 0.07, 0.40, 0.26, 0.04, 0xff8a30);
      // 烟囱管
      vb.block(cx - 0.14, 0.96, z + 0.10, 0.28, 2.05, 0.28, 0x45484f, { skipBottom: true });
      // 灶上铜锅
      vb.block(cx - 0.16, 0.96, cz + 0.02, 0.34, 0.22, 0.34, 0xc47b43, { skipBottom: true });
      vb.block(cx - 0.12, 1.18, cz + 0.06, 0.26, 0.06, 0.26, 0x9c5e2e);
      break;
    }

    case "anvil": {
      // 粗木桩底座 + 黑铁双角铁砧
      const stumpW = Math.min(0.64, w - 0.16);
      const stumpD = Math.min(0.64, d - 0.16);
      vb.block(cx - stumpW * 0.5, 0, cz - stumpD * 0.5, stumpW, 0.46, stumpD, 0x704b2e, { skipBottom: true });
      // 铁砧脚、腰、顶面与铁角
      vb.block(cx - 0.26, 0.46, cz - 0.18, 0.52, 0.12, 0.36, 0x3a3e45);
      vb.block(cx - 0.16, 0.58, cz - 0.12, 0.32, 0.18, 0.24, 0x33373d);
      vb.block(cx - 0.32, 0.76, cz - 0.16, 0.64, 0.16, 0.32, 0x494e57);
      vb.block(cx + 0.32, 0.80, cz - 0.09, 0.18, 0.10, 0.18, 0x565c66);
      break;
    }

    case "workbench": {
      const legCol = 0x6b462a;
      const topCol = 0xb58453;
      vb.block(x + 0.06, 0, z + 0.06, 0.14, 0.78, 0.14, legCol, { skipBottom: true });
      vb.block(x + w - 0.20, 0, z + 0.06, 0.14, 0.78, 0.14, legCol, { skipBottom: true });
      vb.block(x + 0.06, 0, z + d - 0.20, 0.14, 0.78, 0.14, legCol, { skipBottom: true });
      vb.block(x + w - 0.20, 0, z + d - 0.20, 0.14, 0.78, 0.14, legCol, { skipBottom: true });
      // 下层工具隔板与厚木工作台面
      vb.block(x + 0.14, 0.24, z + 0.14, w - 0.28, 0.08, d - 0.28, 0x875c38);
      vb.block(x + 0.03, 0.78, z + 0.03, w - 0.06, 0.14, d - 0.06, topCol);
      if (bp.id === "in_shop_flower_greenhouse" || bp.id === "in_shop_tavern") break;
      // 台钳与木料工具
      if(bp.id==="in_beach_hut" || bp.id==="in_forest_cabin") break;
      vb.block(x + 0.14, 0.74, z + d - 0.05, 0.24, 0.16, 0.12, 0x535a66);
      vb.block(x + 0.20, 0.92, cz - 0.12, Math.min(0.65, w * 0.4), 0.08, 0.20, 0xd8b482, { skipBottom: true });
      vb.block(x + w - 0.42, 0.92, cz - 0.10, 0.24, 0.10, 0.14, 0x6e7580, { skipBottom: true });
      break;
    }

    case "planter": {
      // 抬高木花槽 + 深色种植土 + 高密度错落绿植、藤架与彩花群落
      vb.block(x + 0.05, 0, z + 0.05, w - 0.10, 0.54, d - 0.10, 0x8a5e3b, { skipBottom: true });
      vb.block(x + 0.02, 0.50, z + 0.02, w - 0.04, 0.08, d - 0.04, 0xa8784e);
      vb.block(x + 0.12, 0.52, z + 0.12, w - 0.24, 0.10, d - 0.24, 0x4f3828, { skipBottom: true });
      flowerBed(vb, f, bp.id === "in_shop_flower_greenhouse");
      break;
    }

    case "clinic_bed": {
      // 白色医用病床 + 浅薄荷床单 + 枕头 + 病历小柜
      vb.block(x + 0.06, 0, z + 0.06, 0.10, 0.46, 0.10, 0xdde3e6, { skipBottom: true });
      vb.block(x + w - 0.16, 0, z + 0.06, 0.10, 0.46, 0.10, 0xdde3e6, { skipBottom: true });
      vb.block(x + 0.06, 0, z + d - 0.16, 0.10, 0.46, 0.10, 0xdde3e6, { skipBottom: true });
      vb.block(x + w - 0.16, 0, z + d - 0.16, 0.10, 0.46, 0.10, 0xdde3e6, { skipBottom: true });
      vb.block(x + 0.05, 0.38, z + 0.05, w - 0.10, 0.12, d - 0.10, 0xeef3f5);
      vb.block(x + 0.06, 0.48, z + 0.05, w - 0.12, 0.52, 0.09, 0xd8e2e6);
      vb.block(x + 0.09, 0.50, z + 0.14, w - 0.18, 0.18, d - 0.24, 0xf7faf9);
      vb.block(x + 0.08, 0.60, z + 0.14 + (d - 0.24) * 0.35, w - 0.16, 0.12, (d - 0.24) * 0.64, 0x9bd1c4);
      vb.block(x + 0.16, 0.68, z + 0.18, w - 0.32, 0.11, Math.min(0.36, d * 0.22), 0xffffff, { skipBottom: true });
      break;
    }

    case "crate": {
      if(bp.id==="in_beach_hut") break;
      // 按占地格数平铺储物木箱（严格垂直分层杜绝顶面/底面 Z-fighting，宽格额外叠放小箱）
      const cols = Math.max(1, Math.round(w));
      const rows = Math.max(1, Math.round(d));
      const cellW = w / cols;
      const cellD = d / rows;
      for (let ry = 0; ry < rows; ry++) {
        for (let rx = 0; rx < cols; rx++) {
          const bx = x + rx * cellW + cellW * 0.5;
          const bz = z + ry * cellD + cellD * 0.5;
          const boxW = Math.min(0.78, cellW - 0.12);
          const boxD = Math.min(0.78, cellD - 0.12);
          const boxH = 0.68 + ((rx + ry) % 2) * 0.08;
          const sx = bx - boxW * 0.5;
          const sz = bz - boxD * 0.5;
          for (const s of [-1, 1]) {
            vb.box(bx + s * boxW * .35, boxH, bz, .075, .025, boxD, 0x5d3922);
            vb.box(bx + s * boxW * .35, boxH * .5, sz + boxD, .075, boxH, .05, 0x5d3922);
          }
          vb.box(bx, boxH * .66, sz + boxD + .02, .15, .14, .07, 0xd5a251);
          // 底框 -> 箱身 -> 顶框：三段垂直错开，零共面
          vb.block(sx - 0.02, 0, sz - 0.02, boxW + 0.04, 0.10, boxD + 0.04, 0x875c32, { skipBottom: true });
          vb.block(sx, 0.10, sz, boxW, boxH - 0.20, boxD, 0xb5834e, { skipBottom: true });
          vb.block(sx - 0.02, boxH - 0.10, sz - 0.02, boxW + 0.04, 0.10, boxD + 0.04, 0x875c32);
          if ((rx + ry) % 2 === 0 && (cols > 1 || rows > 1)) {
            const topS = Math.min(0.46, boxW * 0.65);
            vb.block(bx - topS * 0.5, boxH, bz - topS * 0.5, topS, 0.36, topS, 0xa87643, { skipBottom: true });
          }
        }
      }
      break;
    }

    case "rug": {
      // 平铺织纹地毯（按主题与房间 ID 区分色系与纹样，不再全镇千篇一律）
      const palettes: Record<string, [number, number, number]> = {
        farmhouse: [0x30675c, 0xf2deb3, 0xad573c],
        clinic: [0x7fb5a8, 0xe2f2ed, 0x99c9bd],
        library: [0x7d363b, 0xdfd0b5, 0x9e5348],
        hall: [0x3d5475, 0xe2d8c5, 0xb8964e],
        tavern: [0x8c3b32, 0xd9bfa0, 0x6b322b],
        greenhouse: [0x6c946e, 0xe8edd8, 0x9cb886],
        workshop: [0x6e6257, 0xc7bba8, 0x8f7a63],
        market: [0xb0583f, 0xf0dfbf, 0xd48f4a],
        cabin: [0x587268, 0xded3be, 0x8c6d4e],
      };
      const homePalettes: Array<[number, number, number]> = [
        [0x5c806a, 0xebe1cc, 0xc97b4b],
        [0x547299, 0xe6e2d8, 0x8ba3ba],
        [0xa85848, 0xefe0c9, 0xd4965b],
        [0x856a8c, 0xebe4e8, 0xb591a8],
        [0x9c7b46, 0xefe5cc, 0x6b8768],
      ];
      const [borderCol, innerCol, centerCol] =
        bp.id==="in_beach_hut" ? [0x255663,0x87b6ae,0xffdaa1] as const :
        palettes[bp.theme] ?? homePalettes[hashString(bp.id) % homePalettes.length]!;
      vb.block(x + 0.04, 0, z + 0.04, w - 0.08, 0.032, d - 0.08, borderCol, { skipBottom: true });
      if (w > 0.6 && d > 0.6) {
        vb.block(x + 0.22, 0.032, z + 0.22, w - 0.44, 0.014, d - 0.44, innerCol, { skipBottom: true });
      }
      weave(vb, f, bp.theme, borderCol, innerCol, centerCol);
      break;
    }

    case "tv_wall": {
      // Walnut cabinet, fluted speakers and brass tuning knobs.
      vb.block(x+.06,0,z+.15,w-.12,.56,.72,0x69402a);
      vb.block(x,.55,z+.10,w,.10,.82,0xd59754);
      for(const sx of [x+.16,x+1.56]){
        vb.block(sx,.09,z+.87,1.28,.38,.04,0x99613b);
        vb.block(sx+.51,.32,z+.91,.26,.06,.05,0xefd088);
      }
      vb.block(x+.09,.65,z+.2,w-.18,1.63,.55,0x553126);
      vb.block(x+.15,.71,z+.75,w-.30,1.51,.055,0xb6743e);
      vb.block(x+.22,.77,z+.81,2.17,1.38,.04,0x241d24);
      for(let i=0;i<6;i++)vb.block(x+2.48,.9+i*.08,z+.82,.26,.035,.04,0x51342a);
      for(const yy of [1.55,1.88]){
        vb.block(x+2.48,yy,z+.81,.24,.24,.08,0x382629);
        vb.block(x+2.51,yy+.03,z+.89,.18,.18,.04,0xf4c977);
      }
      break;
    }
    case "fireplace": {
      // 凹陷拱形砖石壁炉膛（正面敞开露出柴火与动态火焰，不再用灰块封死）
      const mainCol = bp.theme === "tavern" ? 0x9b503b : 0x8b867e;
      const trimBrick = bp.theme === "tavern" ? 0x7a3b2a : 0x6e6961;
      const mantel = 0x623d23;
      const sideW = Math.max(0.32, (w - Math.max(0.9, w * 0.46)) * 0.5);
      // 背墙与左右石柱（中间留出敞开炉膛）
      vb.block(x + 0.04, 0, z + 0.04, w - 0.08, 1.32, 0.28, trimBrick, { skipBottom: true });
      vb.block(x + 0.04, 0, z + 0.30, sideW, 1.32, d - 0.34, mainCol, { skipBottom: true });
      vb.block(x + w - 0.04 - sideW, 0, z + 0.30, sideW, 1.32, d - 0.34, mainCol, { skipBottom: true });
      // 炉膛上方过梁与木质壁炉台
      vb.block(x + 0.04, 0.92, z + 0.30, w - 0.08, 0.40, d - 0.34, mainCol);
      vb.block(x - 0.04, 1.32, z + 0.02, w + 0.08, 0.15, d + 0.08, mantel);
      // 上部烟道（收窄有层次）
      vb.block(cx - (w - 0.48) * 0.5, 1.47, z + 0.06, Math.max(0.7, w - 0.48), 1.65, Math.max(0.45, d - 0.24), mainCol);
      // 炉膛底板与柴火木头
      const fireW = Math.max(0.6, w - sideW * 2 - 0.12);
      vb.block(cx - fireW * 0.5, 0, z + 0.30, fireW, 0.10, d - 0.32, 0x36322f, { skipBottom: true });
      vb.block(cx - fireW * 0.36, 0.10, z + d - 0.32, fireW * 0.72, 0.12, 0.18, 0x5c3720);
      emissiveVb.block(cx - fireW * 0.28, 0.14, z + d - 0.28, fireW * 0.56, 0.10, 0.14, 0xff7020);
      // 壁炉台上蜡烛与装饰瓶
      vb.block(x + 0.22, 1.47, z + d - 0.24, 0.16, 0.24, 0.16, 0xc87d44, { skipBottom: true });
      vb.block(x + w - 0.38, 1.47, z + d - 0.24, 0.12, 0.20, 0.12, 0xf2e8cf, { skipBottom: true });
      emissiveVb.block(x + w - 0.36, 1.67, z + d - 0.22, 0.08, 0.10, 0.08, 0xffdc68);
      break;
    }

    case "partition": {
      if(bp.id==="in_coast_light"){
        // A fitted backboard against the curved tower, within the partition footprint.
        for(let i=0;i<8;i++){
          const u=x+(i+.5)*w/8;
          vb.box(u,1.02,z+.52,w/8-.005,2.04,1.04,i%2?0x785438:0x815d40);
          vb.box(u,1.52,z+1.048,w/8-.018,.76,.034,i%2?0x326267:0x376c71);
        }
        for(const h of [1.1,1.97])vb.box(cx,h,z+1.06,w,.082,.075,0xc69752);
        vb.box(cx,2.055,z+.55,w+.04,.09,1.06,0x593b29);
        break;
      }
      // 真正的室内房间隔墙：自动延伸接牢外墙与 L 型拐角，严格分层堆叠杜绝共面闪烁
      const wallCol = parseHexColor(bp.wallColor, 0xe8d8be);
      const wainscot = bp.theme === "clinic" ? 0x89aea5 : bp.theme === "tavern" ? 0x6b452d : bp.theme === "workshop" ? 0x665445 : 0x8a603e;
      const trim = bp.theme === "clinic" ? 0x386760 : bp.theme === "tavern" ? 0x4b2e1b : 0x5c3d24;
      const partH = 3.05;
      const thick = 0.36;
      const isHoriz = w >= d;
      const otherParts = bp.furniture.filter((other) => other.type === "partition" && other.id !== f.id);

      if (isHoriz) {
        const {lo:x0,hi:x1} = partitionLimits(f,bp);
        const len = Math.max(0.4, x1 - x0);
        const pz = cz - thick * 0.5;
        // 面向屏幕的横向内墙：下半段实心低矮剖切墙（0..0.96）+ 上半段半透明虚化墙体（0.96..3.05），有墙感又不挡屋里家具与角色
        vb.block(x0, 0, pz - 0.02, len, 0.16, thick + 0.04, trim, { skipBottom: true });
        vb.block(x0, 0.16, pz, len, 0.74, thick, wainscot, { skipBottom: true });
        vb.block(x0, 0.90, pz - 0.02, len, 0.08, thick + 0.04, trim); // 低矮剖切木压顶
        ghostVb.block(x0, 0.98, pz + 0.02, len, partH - 1.14, thick - 0.04, wallCol);
        ghostVb.block(x0, partH - 0.16, pz - 0.015, len, 0.16, thick + 0.03, trim);

        // 若水平隔墙端点与相邻纵向隔墙之间刚好留出 1 格门洞，补上门框柱 + 半透明门头上墙 + 半开木门
        const drawHorizDoorway = (doorX0: number, doorX1: number) => {
          const dx0 = doorX0 + 0.025;
          const dx1 = doorX1 - 0.025;
          const dw = dx1 - dx0;
          if (dw < 0.65 || dw > 1.7) return;
          const doorH = 2.16;
          // 实心低矮门框脚柱（0..0.98）+ 半透明上半门框与过梁墙，既标明门洞又不遮挡视线
          vb.block(dx0, 0, pz - 0.03, 0.11, 0.98, thick + 0.06, trim, { skipBottom: true });
          vb.block(dx1 - 0.11, 0, pz - 0.03, 0.11, 0.98, thick + 0.06, trim, { skipBottom: true });
          ghostVb.block(dx0, 0.98, pz - 0.025, 0.11, doorH - 0.98, thick + 0.05, trim);
          ghostVb.block(dx1 - 0.11, 0.98, pz - 0.025, 0.11, doorH - 0.98, thick + 0.05, trim);
          ghostVb.block(dx0, doorH, pz - 0.025, dw, 0.12, thick + 0.05, trim);
          ghostVb.block(dx0, doorH + 0.12, pz + 0.02, dw, partH - doorH - 0.28, thick - 0.04, wallCol);
          ghostVb.block(dx0, partH - 0.16, pz - 0.015, dw, 0.16, thick + 0.03, trim);
          // 向室内微开的半矮木门扇（实体下半 + 虚化上半，一眼看出是门且不遮床）
          const leafCol = bp.theme === "clinic" ? 0xeef4f2 : 0x8f5b34;
          const panelCol = bp.theme === "clinic" ? 0xd5e3df : 0x734626;
          const leafLen = Math.min(0.84, dw - 0.24);
          vb.block(dx0 - 0.12, 0.02, pz - leafLen, 0.08, 0.96, leafLen, leafCol, { skipBottom: true });
          vb.block(dx0 - 0.135, 0.24, pz - leafLen + 0.10, 0.11, 0.56, leafLen - 0.20, panelCol);
          vb.block(dx0 - 0.16, 0.88, pz - leafLen + 0.12, 0.16, 0.08, 0.08, 0xd9a844);
          ghostVb.block(dx0 - 0.12, 0.98, pz - leafLen, 0.08, doorH - 1.00, leafLen, leafCol);
        };
        for (const op of otherParts) {
          if (op.h <= op.w) continue;
          const inZ = cz >= op.y - 0.6 && cz <= op.y + op.h + 0.6;
          if (!inZ) continue;
          const opCenter = op.x + op.w * 0.5;
          const gapRight = opCenter - thick * 0.5 - x1;
          const gapLeft = x0 - (opCenter + thick * 0.5);
          if (gapRight >= 0.75 && gapRight <= 1.65) {
            drawHorizDoorway(x1, opCenter - thick * 0.5);
          } else if (gapLeft >= 0.75 && gapLeft <= 1.65) {
            drawHorizDoorway(opCenter + thick * 0.5, x0);
          }
        }
      } else {
        const {lo:z0,hi:z1} = partitionLimits(f,bp);
        const len = Math.max(0.4, z1 - z0);
        const px = cx - thick * 0.5;
        vb.block(px - 0.02, 0, z0, thick + 0.04, 0.16, len, trim, { skipBottom: true });
        vb.block(px, 0.16, z0, thick, 0.80, len, wainscot, { skipBottom: true });
        vb.block(px + 0.015, 0.96, z0, thick - 0.03, partH - 1.12, len, wallCol);
        vb.block(px - 0.02, partH - 0.16, z0, thick + 0.04, 0.16, len, trim);
      }
      break;
    }

    case "washstand": {
      // Compact country washstand: oak cabinet, ceramic bowl, water jug, mirror and linen towel.
      const wood=0x845833,trim=0x5e3d25,ceramic=0xf1ebd8;
      for(const lx of [.08,.80])for(const lz of [.08,.80])vb.block(x+lx,0,z+lz,.12,.62,.12,trim,{skipBottom:true});
      vb.block(x+.10,.16,z+.12,.80,.40,.72,wood,{skipBottom:true});
      vb.block(x+.07,.56,z+.06,.86,.10,.86,0xb38351);
      vb.block(x+.16,.35,z+.86,.66,.16,.025,0x9c6d42);
      vb.block(x+.46,.41,z+.89,.08,.05,.045,0xd5b263);
      // Ceramic rim encloses a recessed blue water surface (no coplanar faces).
      vb.block(x+.18,.66,z+.28,.52,.06,.48,ceramic);
      vb.block(x+.16,.72,z+.26,.56,.10,.07,ceramic);
      vb.block(x+.16,.72,z+.69,.56,.10,.07,ceramic);
      vb.block(x+.16,.72,z+.33,.07,.10,.36,ceramic);
      vb.block(x+.65,.72,z+.33,.07,.10,.36,ceramic);
      emissiveVb.block(x+.24,.735,z+.34,.40,.015,.34,0x91c9ce);
      // Jug and handle sit beside the bowl, within the declared 1 x 1 footprint.
      vb.block(x+.77,.66,z+.48,.15,.24,.17,ceramic);
      vb.block(x+.79,.90,z+.51,.10,.07,.10,0xe1d6bd);
      vb.block(x+.91,.74,z+.52,.04,.12,.04,0xcbbda5);
      // Freestanding framed mirror and a small wooden towel rail.
      vb.block(x+.12,.65,z+.08,.06,1.02,.06,trim);
      vb.block(x+.74,.65,z+.08,.06,1.02,.06,trim);
      vb.block(x+.13,1.01,z+.09,.66,.66,.07,wood);
      vb.block(x+.20,1.08,z+.17,.52,.51,.018,0xa8c4c0);
      vb.block(x+.25,1.13,z+.192,.05,.36,.012,0xe2eee4);
      vb.block(x+.83,.90,z+.12,.05,.22,.05,trim);
      vb.block(x+.74,1.10,z+.12,.20,.04,.06,wood);
      vb.block(x+.77,.80,z+.185,.15,.30,.025,0xddd1b8);
      break;
    }

    case "toilet": {
      // 白瓷抽水马桶：小地垫 + 底座 + 瓷缸 + 暖木/白瓷座盖 + 后置水箱与黄铜冲水阀
      const ceramic = 0xf4f2ea;
      const ceramicShade = 0xe3e0d5;
      const brass = 0xd6b05c;
      const lidWood = 0x9e7147;
      // 卫生间防滑小垫
      vb.block(x + 0.16, 0, z + 0.62, 0.68, 0.025, 0.30, 0x89b3b8, { skipBottom: true });
      // 马桶底座与瓷身
      vb.block(x + 0.28, 0, z + 0.30, 0.44, 0.22, 0.44, ceramicShade, { skipBottom: true });
      vb.block(x + 0.22, 0.22, z + 0.28, 0.56, 0.26, 0.52, ceramic);
      // 座圈与翻盖
      vb.block(x + 0.24, 0.48, z + 0.30, 0.52, 0.06, 0.48, lidWood);
      // 后置水箱
      vb.block(x + 0.20, 0.36, z + 0.08, 0.60, 0.60, 0.22, ceramic);
      vb.block(x + 0.18, 0.96, z + 0.06, 0.64, 0.06, 0.26, ceramicShade);
      // 黄铜冲水拨杆
      vb.block(x + 0.80, 0.84, z + 0.16, 0.08, 0.05, 0.06, brass);
      // 侧边卷纸架
      vb.block(x + 0.06, 0.54, z + 0.42, 0.08, 0.14, 0.14, 0xf7f5ef);
      vb.block(x + 0.04, 0.59, z + 0.47, 0.12, 0.04, 0.04, brass);
      break;
    }

    case "shower": {
      if(bp.id==="in_forest_cabin" || bp.id==="in_shop_carpenter"){
        for(let i=0;i<9;i++){
          const width=i===0||i===8?.53:i===1||i===7?.78:.95;
          const depth=z+.06+i*.11;
          vb.box(cx,.28,depth,width,.56,.112,0x824b2e);
          for(const side of [-1,1]){
            const u=cx+side*(width-.095)/2;
            vb.box(u,.34,depth,.1,.68,.106,i%2?0xba7942:0xd69a55);
            for(const y of [.15,.48])vb.box(u,y,depth,.12,.055,.12,0x4c4643);
          }
          if(i===0||i===8)vb.box(cx,.61,depth,width,.14,.105,0xc3864f);
          else vb.box(cx,.56,depth,width-.17,.035,.11,0x659a91);
        }
        vb.box(cx,1.19,z-.08,.94,1.28,.14,0x71472e);
        vb.box(cx,1.07,z+.03,.09,.8,.09,0xce9957);
        vb.box(cx,1.43,z+.15,.1,.09,.31,0xce9957);
        for(let i=0;i<6;i++)vb.box(cx-.08,.045,z+1.11+i*.13,1,.085,.11,i%2?0x925f37:0xb88454);
        break;
      }
      // 1×1 淋浴间：瓷砖防滑底盘 + 地漏 + 后背瓷砖板 + 铜管花洒与冷热龙头 + 半透明磨砂玻璃隔板
      const seaside = bp.id==="in_beach_hut";
      const tray = seaside ? 0x35484b : 0xedf2f2;
      const trayRim = seaside ? 0x62422d : 0xcfdcde;
      const tileBack = homeColors[bp.id]?.[1] ?? (seaside ? 0x513822 : bp.id==="in_watermill"?0x336867:bp.id==="in_shop_blacksmith"?0x514548:0xdceaea);
      if(seaside){
        for(let i=0;i<6;i++){
          vb.box(x+.14+i*.144,1.18,z+.115,.132,2.2,.026,i%2?0x9a613d:0xb37b50);
          vb.box(x+.174+i*.13,.158,cz+.04,.106,.064,.69,i%2?0xb87944:0xd49961);
          vb.box(cx-.18,.032,z+1.14+i*.118,.93,.056,.098,i%2?0xaa7044:0xc18a51);
        }
        vb.box(cx,2.27,z+.094,.94,.08,.15,0x583729);
        for(const y of [.18,1.92])vb.box(x+.07,y,cz,.09,.095,.84,0x684328);
        for(let i=0;i<5;i++)vb.box(x+.07,1.05,z+.18+i*.15,.065,1.72,.085,0x99653c);
        for(const offset of [1.1,2.02]){
          vb.box(x+.9,.8,z+offset,.085,1.6,.08,0x6e452c);
          vb.box(x+.81,.064,z+offset,.34,.11,.12,0x774a31);
        }
        vb.box(x+.86,1.55,z+1.56,.12,.065,1.02,0xc29048);
        for(let i=0;i<2;i++){
          vb.box(x+.8,1.19,z+1.32+i*.43,.09,.8-i*.17,.36,i?0xffdb98:0x2c686e);
          vb.box(x+.74,.88+i*.09,z+1.32+i*.43,.044,.058,.36,0xffe9bf);
        }
      }
      const brass = 0xd4ad5a;
      const pipe = 0xb89448;
      // 淋浴底盘与地漏
      vb.block(x + 0.04, 0, z + 0.04, 0.92, 0.10, 0.92, trayRim, { skipBottom: true });
      vb.block(x + 0.10, 0.10, z + 0.10, 0.80, 0.025, 0.80, tray, { skipBottom: true });
      vb.block(cx - 0.08, 0.125, cz - 0.04, 0.16, 0.012, 0.16, 0x6f7a7d, { skipBottom: true });
      // 后背防水瓷砖立板（贴北侧）
      vb.block(x + 0.06, 0.10, z + 0.04, 0.88, 1.95, 0.08, tileBack);
      // 竖向黄铜淋浴管 + 混水阀 + 顶喷花洒
      vb.block(cx - 0.03, 0.85, z + 0.13, 0.06, 1.15, 0.06, pipe);
      vb.block(cx - 0.14, 0.92, z + 0.13, 0.28, 0.10, 0.09, brass);
      vb.block(cx - 0.03, 1.96, z + 0.13, 0.06, 0.06, 0.34, pipe);
      vb.block(cx - 0.13, 1.88, z + 0.36, 0.26, 0.08, 0.26, brass);
      emissiveVb.block(cx - 0.09, 1.855, z + 0.40, 0.18, 0.02, 0.18, 0xbfe8f2);
      // 侧边半透明玻璃屏风（放在 ghostVb，既显淋浴隔间又不遮挡视角）
      if(!seaside){
        ghostVb.block(x + 0.04, 0.10, z + 0.08, 0.06, 1.88, 0.86, 0xcce8ee);
        vb.block(x + 0.04, 1.96, z + 0.08, 0.07, 0.05, 0.86, 0x8ea6ad);
      }
      // 沐浴露小瓶架
      vb.block(x + 0.66, 1.04, z + 0.12, 0.24, 0.04, 0.12, 0x9cb3b8);
      vb.block(x + 0.69, 1.08, z + 0.14, 0.08, 0.16, 0.08, 0x76b89c);
      vb.block(x + 0.79, 1.08, z + 0.14, 0.08, 0.14, 0.08, 0xe8c47a);
      break;
    }

    case "wardrobe": {
      // 乡村实木衣柜：底座 + 双开面板门 + 铜拉手 + 顶冠线
      const body = bp.theme === "cabin" || bp.theme === "workshop" ? 0x704a2d : 0x8a5c38;
      const doorPanel = bp.theme === "cabin" || bp.theme === "workshop" ? 0x825737 : 0x9e6c45;
      const trim = 0x573720;
      const brass = 0xdcb964;
      vb.block(x + 0.04, 0, z + 0.06, w - 0.08, 0.12, d - 0.12, trim, { skipBottom: true });
      vb.block(x + 0.06, 0.12, z + 0.08, w - 0.12, 1.82, d - 0.16, body, { skipBottom: true });
      vb.block(x + 0.02, 1.94, z + 0.04, w - 0.04, 0.12, d - 0.08, trim);
      const doors = Math.max(1, Math.round(w));
      const dw = (w - 0.18) / doors;
      for (let i = 0; i < doors; i++) {
        const dx0 = x + 0.09 + i * dw;
        vb.block(dx0 + 0.03, 0.22, z + d - 0.08, dw - 0.06, 1.60, 0.035, doorPanel);
        const hx = i % 2 === 0 ? dx0 + dw - 0.12 : dx0 + 0.07;
        vb.block(hx, 0.96, z + d - 0.045, 0.05, 0.16, 0.04, brass);
      }
      break;
    }

    case "sofa": {
      if(bp.id==="house"||bp.id==="in_forest_cabin"){
        vb.block(x+.04,0,z+.07,w-.08,.28,.86,0x664027);
        for(let i=0;i<3;i++)vb.block(x+.13+i*.92,.28,z+.05,.88,.22,.65,0x5c9084);
        vb.block(x+.06,.27,z+.7,w-.12,.69,.23,0x39655f);
        vb.block(x+.07,.94,z+.69,w-.14,.05,.25,0x81ad92);
        for(const xx of [x+.03,x+w-.23])vb.block(xx,.26,z+.06,.20,.4,.78,0x45776b);
        break;
      }
      // 软包布艺沙发：木脚 + 扶手 + 坐垫 + 靠背 + 撞色抱枕
      const sofaColors: Record<string, [number, number]> = {
        tavern: [0x8c3c34, 0xe0be82],
        hall: [0x3f5878, 0xdbc597],
        library: [0x597358, 0xe6d3aa],
        clinic: [0x7eb0a5, 0xf2f7f5],
        greenhouse: [0x7a9e74, 0xf5e5b8],
      };
      const [fabric, pillow] = homeColors[bp.id] ?? (bp.id==="in_beach_hut" ? [0x315369,0xfac56c] as const : sofaColors[bp.theme] ?? [0xa66350, 0xebd7b2]);
      const fabricDark = 0x5c382c;
      const wood = 0x5e3c23;
      const pad = 0.06;
      // 四角木脚
      vb.block(x + pad, 0, z + pad, 0.10, 0.16, 0.10, wood, { skipBottom: true });
      vb.block(x + w - pad - 0.10, 0, z + pad, 0.10, 0.16, 0.10, wood, { skipBottom: true });
      vb.block(x + pad, 0, z + d - pad - 0.10, 0.10, 0.16, 0.10, wood, { skipBottom: true });
      vb.block(x + w - pad - 0.10, 0, z + d - pad - 0.10, 0.10, 0.16, 0.10, wood, { skipBottom: true });
      // 木底框 + 坐垫
      vb.block(x + 0.05, 0.16, z + 0.06, w - 0.10, 0.12, d - 0.12, wood);
      vb.block(x + 0.18, 0.28, z + 0.24, w - 0.36, 0.22, d - 0.30, fabric);
      // 靠背与左右扶手
      vb.block(x + 0.06, 0.28, z + 0.06, w - 0.12, 0.62, 0.22, fabric);
      vb.block(x + 0.05, 0.28, z + 0.08, 0.16, 0.42, d - 0.14, fabricDark);
      vb.block(x + w - 0.21, 0.28, z + 0.08, 0.16, 0.42, d - 0.14, fabricDark);
      // 两侧抱枕
      vb.block(x + 0.24, 0.50, z + 0.26, 0.24, 0.24, 0.18, pillow);
      if (w >= 1.8) {
        vb.block(x + w - 0.48, 0.50, z + 0.26, 0.24, 0.24, 0.18, pillow);
      }
      break;
    }

    case "potted_plant": {
      // 室内陶盆绿植：托盘 + 陶盆 + 种植土 + 错落阔叶与小花
      vb.block(cx - 0.24, 0, cz - 0.24, 0.48, 0.06, 0.48, 0x9c5a3c, { skipBottom: true });
      vb.block(cx - 0.22, 0.06, cz - 0.22, 0.44, 0.38, 0.44, 0xb86d49, { skipBottom: true });
      vb.block(cx - 0.25, 0.40, cz - 0.25, 0.50, 0.08, 0.50, 0xc77b56);
      vb.block(cx - 0.18, 0.44, cz - 0.18, 0.36, 0.06, 0.36, 0x4d3728, { skipBottom: true });
      // 枝干与多层绿叶
      vb.block(cx - 0.05, 0.50, cz - 0.05, 0.10, 0.42, 0.10, 0x5c7d42, { skipBottom: true });
      vb.block(cx - 0.26, 0.62, cz - 0.22, 0.52, 0.26, 0.44, 0x4e944b);
      vb.block(cx - 0.20, 0.86, cz - 0.24, 0.40, 0.28, 0.48, 0x62ab56);
      vb.block(cx - 0.14, 1.12, cz - 0.14, 0.28, 0.22, 0.28, 0x78bf64);
      break;
    }

    case "desk": {
      const wood = bp.theme === "clinic" ? 0x326964 : 0x7b5130;
      const top = 0xa87648;
      // 左侧抽屉柜 + 右侧桌腿 + 桌面
      vb.block(x + 0.06, 0, z + 0.08, Math.min(0.48, w * 0.36), 0.72, d - 0.16, wood, { skipBottom: true });
      vb.block(x + w - 0.20, 0, z + 0.08, 0.12, 0.72, 0.12, wood, { skipBottom: true });
      vb.block(x + w - 0.20, 0, z + d - 0.20, 0.12, 0.72, 0.12, wood, { skipBottom: true });
      vb.block(x + 0.03, 0.72, z + 0.04, w - 0.06, 0.10, d - 0.08, top);
      // 摊开的书本与暖色小台灯
      vb.block(cx - 0.18, 0.82, cz - 0.10, 0.36, 0.05, 0.24, 0xf5efe2, { skipBottom: true });
      vb.block(x + w - 0.32, 0.82, z + 0.16, 0.14, 0.24, 0.14, 0x545963, { skipBottom: true });
      emissiveVb.block(x + w - 0.36, 1.06, z + 0.12, 0.22, 0.18, 0.22, 0xffdf8e);
      break;
    }

    case "barrel": {
      if(bp.id==="in_beach_hut") break;
      // 按占地格数排满橡木酒桶（严格垂直分段，零共面闪烁）
      const cols = Math.max(1, Math.round(w));
      const rows = Math.max(1, Math.round(d));
      const cellW = w / cols;
      const cellD = d / rows;
      for (let ry = 0; ry < rows; ry++) {
        for (let rx = 0; rx < cols; rx++) {
          const bx = x + rx * cellW + cellW * 0.5;
          const bz = z + ry * cellD + cellD * 0.5;
          const bw = Math.min(0.68, cellW - 0.14);
          const bd = Math.min(0.68, cellD - 0.14);
          vb.block(bx - bw * 0.44, 0, bz - bd * 0.44, bw * 0.88, 0.16, bd * 0.88, 0x875630, { skipBottom: true });
          vb.block(bx - bw * 0.52, 0.16, bz - bd * 0.52, bw * 1.04, 0.08, bd * 1.04, 0x3d424a); // 下铁箍
          vb.block(bx - bw * 0.48, 0.24, bz - bd * 0.48, bw * 0.96, 0.34, bd * 0.96, 0x99643a); // 桶腹
          vb.block(bx - bw * 0.52, 0.58, bz - bd * 0.52, bw * 1.04, 0.08, bd * 1.04, 0x3d424a); // 上铁箍
          vb.block(bx - bw * 0.44, 0.66, bz - bd * 0.44, bw * 0.88, 0.16, bd * 0.88, 0x875630); // 桶顶
        }
      }
      break;
    }
  }
}

/** 构建完整的 3D 剖面室内场景，返回 THREE.Group 与资源释放函数 */
// One floor mask per shop. Max blending keeps adjoining cabinets from doubling the shade.
function addShopShade(group: THREE.Group, bp: InteriorBlueprint) {
  const density = 20, width = bp.width * density, height = bp.height * density;
  const pixels = new Uint8Array(width * height * 4);
  function stamp(x:number, z:number, w:number, d:number, radius:number, strength:number) {
    const right = Math.min(width, Math.ceil((x+w+radius)*density));
    const end = Math.min(height, Math.ceil((z+d+radius)*density));
    for (let j=Math.max(0, Math.floor((z-radius)*density)); j<end; j++) {
      for (let i=Math.max(0, Math.floor((x-radius)*density)); i<right; i++) {
        const u=(i+.5)/density, v=(j+.5)/density;
        const distance=Math.hypot(Math.max(x-u,0,u-x-w), Math.max(z-v,0,v-z-d));
        const index=((height-1-j)*width+i)*4+3;
        const falloff=Math.max(0,1-distance/radius);
        pixels[index]=Math.max(pixels[index]!, strength*falloff*falloff);
      }
    }
  }
  stamp(0,0,bp.width,.12,.68,105);
  for (const x of [0,bp.width-.12]) stamp(x,0,.12,bp.height,.62,96);
  for (const {type,x,y:z,w,h} of bp.furniture) {
    if (type==="table") {
      stamp(x+.19,z+.19,w-.38,h-.38,.58,65);
      for (const u of [x+.08,x+w-.20]) for (const v of [z+.08,z+h-.20])
        stamp(u,v,.12,.12,.26,144);
    } else if (["counter","bookshelf","partition","stove","crate","wardrobe"].includes(type)) {
      stamp(x+.06,z+.06,w-.12,h-.12,.48,125);
    }
  }
  const map=new THREE.DataTexture(pixels,width,height);
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  material.addEventListener("dispose",()=>map.dispose());
  const shade=new THREE.Mesh(new THREE.PlaneGeometry(bp.width,bp.height),material);
  shade.rotation.x=-Math.PI/2;
  shade.position.set(bp.width/2,.004,bp.height/2);
  group.add(shade);
}

export function buildInteriorScene(blueprint: InteriorBlueprint): InteriorSceneHandle {
  const rand = seededRand(hashString(`${blueprint.id}:${blueprint.theme}:${blueprint.width}x${blueprint.height}`));
  // The east boundary column is reserved for collision, not usable floor.
  blueprint = { ...blueprint, width: usableWidth(blueprint) };
  const group = new THREE.Group();
  group.name = `interior:${blueprint.id}`;
  group.userData.npcCollisionFootprints = interiorVisualFootprints(blueprint);

  const themePal = getThemePalette(blueprint.theme);

  const solidVb = new VoxelBuilder();
  const emissiveVb = new VoxelBuilder();
  const ghostVb = new VoxelBuilder();

  // 1. 地板与不规则自然地景托盘
  appendFloorAndFoundation(solidVb, blueprint, rand);

  // 2. 异形旗舰壳体 + 通用动态细节（水车/灯塔/温室玻璃/火光等）
  const shell = buildBespokeShell(blueprint, solidVb, emissiveVb, group, rand);

  // 3. 北/西剖面墙体、窗框、低矮收边与门口迎宾地垫
  if (!shell.handledWalls) {
    appendCutawayWallsAndDoor(solidVb, emissiveVb, blueprint, themePal, shell.wallH);
  }

  // 4. 全部家具（面向镜头的横向内墙上半段进入半透明幽灵层，既交代房间隔断又不遮挡视线）
  const mansion=blueprint.id==="house"&&blueprint.width===26;
  for (const f of blueprint.furniture ?? []) {
    if(mansion && ((f.type==="bookshelf"&&f.y===10)||(f.type==="counter"&&f.y===13)||(f.type==="table"&&f.y===12)))continue;
    if(blueprint.theme==="workshop" && craftFixture(solidVb,emissiveVb,blueprint,f))continue;
    // 北墙一格用于嵌入式储物，保留原床位与洗漱交互点。
    const placed = homeColors[blueprint.id] && f.y > 1 && ["shower","washstand","toilet"].includes(f.type)
      ? { ...f, y: f.y - .34 } : f;
    appendFurniture(solidVb, emissiveVb, ghostVb, placed, blueprint, rand);
    furnish(solidVb, blueprint, placed);
  }

  if (blueprint.id.startsWith("in_shop_") || blueprint.id==="in_watermill") addShopShade(group, blueprint);
  roomCharacter(solidVb, emissiveVb, blueprint, shell.wallH);
  let screen:THREE.Mesh|undefined, broadcast:InteriorSceneHandle["broadcast"];
  let tvMap:THREE.CanvasTexture|undefined;
  if(blueprint.id==="house" && typeof document!=="undefined"){
    const panel=document.createElement("canvas");
    const texture=tvMap=new THREE.CanvasTexture(panel);
    texture.magFilter=THREE.NearestFilter;
    texture.minFilter=THREE.NearestFilter;
    texture.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});
    screen=new THREE.Mesh(new THREE.PlaneGeometry(2.03,1.25),mat);
    screen.position.set(7.305,1.46,1.865);
    screen.name="farm-television";
    group.add(screen);
    const glow=new THREE.PointLight(0x8bccff,0,4,1.8);
    glow.position.set(7.3,1.7,2.25);
    group.add(glow);
    let last:string|undefined;
    broadcast=(show)=>{
      const key=show?.body??"";
      if(key===last)return;
      last=key;
      picture(panel,show,()=>{texture.needsUpdate=true});
      texture.needsUpdate=true;
      glow.intensity=show?1.25:0;
    };
    broadcast();
  }
  const kitchen = blueprint.id === "house" ? kitchenUpgrade(blueprint) : undefined;
  if (kitchen) group.add(kitchen);
  const gallery=mansion?installGallery(group,solidVb,emissiveVb):undefined;
  gallery?.(false,[]);

  // Framed private-wing entrances: full architectural separation, cutaway upper trim.
  for(const g of partitionDoorGaps(blueprint)) {
    const trim=0x765135;
    if(g.vertical) {
      for(const z of [g.y,g.y+g.h-.10])solidVb.block(g.x-.22,0,z,.44,.98,.10,trim);
      for(const z of [g.y,g.y+g.h-.10])ghostVb.block(g.x-.22,.98,z,.44,1.22,.10,trim);
      ghostVb.block(g.x-.22,2.20,g.y,.44,.18,g.h,trim);
    }else{
      for(const x of [g.x,g.x+g.w-.10])solidVb.block(x,0,g.y-.22,.10,.98,.44,trim);
      for(const x of [g.x,g.x+g.w-.10])ghostVb.block(x,.98,g.y-.22,.10,1.22,.44,trim);
      ghostVb.block(g.x,2.20,g.y-.22,g.w,.18,.44,trim);
    }
  }

  // 5. 合并网格
  if (!solidVb.isEmpty) {
    const solidMesh = solidVb.toMesh({
      castShadow: true,
      receiveShadow: true,
      roughness: 0.86,
    });
    solidMesh.name = `interior-solid:${blueprint.id}`;
    group.add(solidMesh);
  }

  if (!emissiveVb.isEmpty) {
    const glowMesh = emissiveVb.toMesh({
      castShadow: false,
      receiveShadow: false,
      roughness: 0.35,
      emissive: 0xffd79a,
      emissiveIntensity: 0.55,
    });
    glowMesh.name = `interior-glow:${blueprint.id}`;
    group.add(glowMesh);
  }

  if (!ghostVb.isEmpty) {
    const ghostMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      roughness: 0.55,
      metalness: 0.02,
    });
    const ghostMesh = new THREE.Mesh(ghostVb.toGeometry(), ghostMat);
    ghostMesh.castShadow = false;
    ghostMesh.receiveShadow = false;
    ghostMesh.renderOrder = 5;
    ghostMesh.name = `interior-ghost:${blueprint.id}`;
    group.add(ghostMesh);
  }

  // 5. 室内常驻暖色灯光（确保白天黑夜都有温馨的居家质感）
  const cx = blueprint.width * 0.5;
  const cz = blueprint.height * 0.5;

  const mainLight = new THREE.PointLight(themePal.ambientWarmth, 1.55, Math.max(blueprint.width, blueprint.height) * 2.8, 1.35);
  mainLight.position.set(cx, 4.1, cz);
  group.add(mainLight);

  const warmFill = new THREE.HemisphereLight(themePal.ambientWarmth, 0x5e4736, 0.58);
  group.add(warmFill);

  // 吧台吊灯与阅览区台灯共用局部补光，不为每只灯泡增加光源。
  if (blueprint.id === "in_shop_tavern" || blueprint.id === "in_library") {
    const bar = blueprint.id === "in_shop_tavern";
    for (const x of bar ? [6.4, 9.7] : [4.2, 12.2]) {
      const light = new THREE.PointLight(bar ? 0xffad54 : 0xffd98c, bar ? 2.6 : 1.4, 5, 1.6);
      light.position.set(x, bar ? 2.32 : 1.63, bar ? 3.24 : 8.88);
      group.add(light);
    }
  }

  if (blueprint.theme === "greenhouse") {
    const nursery = blueprint.id === "in_shop_flower_greenhouse";
    const taskLight = new THREE.PointLight(nursery ? 0xffefbf : 0xffce93, 2.5, 6, 1.55);
    taskLight.position.set(7, 2.58, 4.55);
    group.add(taskLight);
  }
  const update = (elapsedSec: number): void => {
    for (const cb of shell.animCallbacks) {
      cb(elapsedSec);
    }
  };

  const dispose = (): void => {
    tvMap?.dispose();
    const cancelShowcase = group.userData.__cancelShowcase as (() => void) | undefined;
    cancelShowcase?.();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  };

  // 只在拼装时量一次；台阶、水车引水渠等会伸出蓝图的寻路边界。
  const bounds = new THREE.Box3().setFromObject(group);
  return { group, bounds, update, dispose, screen, broadcast, setHouseLevel: kitchen ? (level,ids=[]) => { kitchen.visible = level >= 2; gallery?.(level>=2,ids); } : undefined };
}
import {installGallery} from "./gallery.ts";

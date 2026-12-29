// ============================================================
// 农场建筑蓝图注册表（天然支持未来在农场动态建造新建筑）
//
// 新增一种建筑（如畜棚 barn、鸡舍 coop、筒仓 silo、温室 greenhouse）：
// 只需要写一个 buildXxx() 返回 BuildingInstance，再在此注册即可。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import type { AtmosphereSystem } from "../../engine/lighting.ts";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { COMMON_COLORS } from "../../engine/palette.ts";
import { buildFarmhouse } from "./farmhouse.ts";
import { buildShippingBin } from "./shipping-bin.ts";
import { buildTownHouseBlock, type RoofTheme } from "../town/blocks.ts";

export interface BuildingSpec {
  map?: "farm" | "north_annex";
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  level?: number;
  residents?: Array<{ kind: string; name: string }>;
  roof?: RoofTheme;
  accent?: RoofTheme;
}

export interface BuildingBuildContext {
  atmosphere: AtmosphereSystem;
  season: string;
}

export interface BuildingInstance {
  group: THREE.Group;
  /** 可选：烟囱顶世界坐标（供粒子系统吐炊烟） */
  chimneyPos?: THREE.Vector3;
}

export type BuildingBuilder = (
  spec: BuildingSpec,
  ctx: BuildingBuildContext,
) => BuildingInstance;

const REGISTRY = new Map<string, BuildingBuilder>();

export function registerBuilding(type: string, builder: BuildingBuilder): void {
  REGISTRY.set(type, builder);
}

export function createBuilding(
  spec: BuildingSpec,
  ctx: BuildingBuildContext,
): BuildingInstance | null {
  const builder = REGISTRY.get(spec.type);
  if (!builder) return null;
  const inst = builder(spec, ctx);
  inst.group.name = `building:${spec.id}`;
  return inst;
}

// ---------- 农场独居小石木屋（cottage） ----------
// 自适应 spec.w × spec.h：石砌矮墙基 + 暖木墙壁 + 砖红/蓝灰坡屋顶 + 暖光小窗 + 小烟囱（零 Z-fighting）
function hashSpecSeed(spec: BuildingSpec): number {
  let h = (Math.floor(spec.x) * 73856093) ^ (Math.floor(spec.y) * 19349663) ^ 4219;
  for (let i = 0; i < spec.id.length; i++) {
    h = (h * 31 + spec.id.charCodeAt(i)) | 0;
  }
  return Math.abs(h) || 1024;
}

const COTTAGE_SLATE_ROOF = [0x596d82, 0x677c91, 0x4e6073];
const COTTAGE_SLATE_TRIM = 0x3f4f61;
const COTTAGE_WOOD_WALL = [0xd6a56e, 0xc9965f, 0xdeb07b];

function buildCottage(
  spec: BuildingSpec,
  ctx: BuildingBuildContext,
): BuildingInstance {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const glowVb = new VoxelBuilder();
  const seed = hashSpecSeed(spec);
  const rand = seededRand(seed);

  const W = Math.max(3, spec.w);
  const D = Math.max(3, spec.h);
  const u = 0.25;
  const porchD = D >= 3.5 ? 0.72 : 0.45;
  const houseD = D - porchD;

  // 按建筑 ID 或指定色系在砖红与蓝灰坡屋顶之间切换，使多栋独居小屋各具韵味
  const useSlate =
    spec.roof === "slate" ||
    spec.roof === "blue" ||
    (spec.roof === undefined && seed % 2 === 1);
  const roofPalette = useSlate ? COTTAGE_SLATE_ROOF : COMMON_COLORS.roofMain;
  const roofTrim = useSlate ? COTTAGE_SLATE_TRIM : COMMON_COLORS.roofTrim;
  const isWinter = ctx.season === "winter";

  // 1. 石砌矮墙基（外圈错色石块 + 内核略缩，零共面）
  const baseH = 0.44;
  for (let gx = 0; gx < W - 0.05; gx += 0.5) {
    const sw = Math.min(0.5, W - gx);
    for (let gz = 0; gz < houseD - 0.05; gz += 0.5) {
      const sd = Math.min(0.5, houseD - gz);
      const isEdge = gx < 0.25 || gx + sw > W - 0.25 || gz < 0.25 || gz + sd > houseD - 0.25;
      if (!isEdge) continue;
      vb.block(gx, 0, gz, sw, baseH, sd, pick(COMMON_COLORS.stoneBase, rand()), {
        skipBottom: true,
      });
    }
  }
  vb.block(0.18, 0, 0.18, W - 0.36, baseH - 0.02, houseD - 0.36, COMMON_COLORS.stoneBase[1]!, {
    skipBottom: true,
  });

  // 2. 暖木墙壁（分层横木纹理 + 四角深木立柱与檐梁）
  const wallY = baseH;
  const wallH = 1.84;
  const wallInset = 0.18;
  const logStep = 0.46;
  let logIdx = 0;
  for (let ly = wallY; ly < wallY + wallH - 0.02; ly += logStep) {
    const lh = Math.min(logStep, wallY + wallH - ly);
    const col = COTTAGE_WOOD_WALL[logIdx % COTTAGE_WOOD_WALL.length]!;
    vb.block(wallInset, ly, wallInset, W - wallInset * 2, lh, houseD - wallInset * 2, col);
    logIdx++;
  }

  // 四角立柱与上下横梁（略凸出于木墙，完全避免共面）
  const postW = 0.24;
  const postCoords: [number, number][] = [
    [0.12, 0.12],
    [W - 0.12 - postW, 0.12],
    [0.12, houseD - 0.12 - postW],
    [W - 0.12 - postW, houseD - 0.12 - postW],
  ];
  for (const [px, pz] of postCoords) {
    vb.block(px, wallY, pz, postW, wallH + 0.04, postW, COMMON_COLORS.timberDark);
  }
  vb.block(0.12, wallY + wallH - 0.16, 0.12, W - 0.24, 0.18, houseD - 0.24, COMMON_COLORS.timberDark);
  vb.block(0.14, wallY, 0.14, W - 0.28, 0.12, houseD - 0.28, COMMON_COLORS.timberMid);

  // 3. 门廊小踏步与正门
  const doorW = 0.84;
  const doorH = 1.46;
  const doorCx = W >= 4.5 ? W * 0.36 : W * 0.5;
  const doorX = doorCx - doorW * 0.5;
  const frontZ = houseD - wallInset;

  // 门前石木小踏步
  vb.block(doorCx - 0.62, 0, houseD, 1.24, 0.22, porchD, COMMON_COLORS.timberMid, {
    skipBottom: true,
  });
  vb.block(doorCx - 0.54, 0.22, houseD + 0.04, 1.08, 0.08, porchD - 0.1, COMMON_COLORS.timberLight, {
    skipBottom: true,
  });
  vb.block(doorCx - 0.52, 0, houseD + porchD, 1.04, 0.12, 0.24, COMMON_COLORS.stoneBase[0]!, {
    skipBottom: true,
  });

  // 门框、木门、门把、上方小遮雨棚（Z 方向逐层外推，零共面）
  vb.block(doorX - 0.09, wallY, frontZ, doorW + 0.18, doorH + 0.1, 0.08, COMMON_COLORS.timberDark);
  vb.block(doorX, wallY, frontZ + 0.05, doorW, doorH, 0.06, 0x8b522f);
  vb.block(doorX + 0.12, wallY + 0.86, frontZ + 0.1, doorW - 0.24, 0.38, 0.04, 0x6f3f21);
  vb.block(doorX + doorW - 0.18, wallY + 0.66, frontZ + 0.11, 0.09, 0.12, 0.05, 0xf2c94c);
  // 门顶小雨檐
  vb.block(doorX - 0.24, wallY + doorH + 0.12, frontZ + 0.02, doorW + 0.48, 0.14, 0.56, roofTrim);
  vb.block(doorX - 0.2, wallY + doorH + 0.26, frontZ + 0.02, doorW + 0.4, 0.12, 0.42, roofPalette[0]!);

  // 4. 暖光小窗（正面 + 侧面，夜间自发光）
  const addFrontWindow = (wx: number, wy: number, ww: number, wh: number) => {
    vb.block(wx - 0.08, wy - 0.08, frontZ, ww + 0.16, wh + 0.16, 0.08, COMMON_COLORS.timberDark);
    vb.block(wx - 0.12, wy - 0.16, frontZ + 0.04, ww + 0.24, 0.12, 0.18, COMMON_COLORS.timberMid);
    // 窗台小花丛
    vb.block(wx + 0.04, wy - 0.04, frontZ + 0.1, ww - 0.08, 0.1, 0.1, 0x5da842);
    vb.block(wx + 0.12, wy + 0.04, frontZ + 0.12, 0.14, 0.1, 0.08, 0xf5a3b0);
    // 发光玻璃与十字窗棂
    glowVb.block(wx, wy, frontZ + 0.05, ww, wh, 0.05, COMMON_COLORS.windowNight);
    vb.block(wx + ww * 0.5 - 0.04, wy, frontZ + 0.1, 0.08, wh, 0.04, COMMON_COLORS.timberDark);
    vb.block(wx, wy + wh * 0.5 - 0.04, frontZ + 0.1, ww, 0.08, 0.04, COMMON_COLORS.timberDark);
  };

  if (W >= 4.5) {
    addFrontWindow(W - 1.65, wallY + 0.58, 0.96, 0.78);
  }
  // 左侧暖光小窗
  const sideWinW = Math.min(0.86, Math.max(0.56, houseD - 1.4));
  const sideWinZ = houseD * 0.5 - sideWinW * 0.5;
  vb.block(wallInset - 0.06, wallY + 0.58 - 0.08, sideWinZ - 0.08, 0.08, 0.76 + 0.16, sideWinW + 0.16, COMMON_COLORS.timberDark);
  glowVb.block(wallInset - 0.09, wallY + 0.58, sideWinZ, 0.05, 0.76, sideWinW, COMMON_COLORS.windowNight);
  vb.block(wallInset - 0.11, wallY + 0.58 + 0.34, sideWinZ, 0.03, 0.08, sideWinW, COMMON_COLORS.timberDark);

  // 5. 阶梯式人字坡屋顶（零 Z-fighting）
  const roofBaseY = wallY + wallH;
  const layers = 6;
  const overhangX = 0.36;
  const overhangZ = 0.32;
  const tileD = 0.38;

  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const layerD = (houseD + overhangZ * 2) * (1 - t * 0.8);
    const z0 = houseD * 0.5 - layerD * 0.5;
    const ly = roofBaseY + i * u;

    // 两侧山墙封口（严格缩在瓦片内侧，绝不共面）
    const innerD = layerD - tileD * 2 - 0.04;
    if (i < layers - 1 && innerD > 0.08) {
      vb.block(wallInset + 0.02, ly + 0.01, z0 + tileD + 0.02, W - (wallInset + 0.02) * 2, u - 0.03, innerD, COTTAGE_WOOD_WALL[1]!);
    }

    const roofStart = -overhangX;
    const roofW = W + overhangX * 2;
    const seg = 0.56;
    const singleStrip = layerD <= tileD * 2 + 0.04;
    for (let rx = roofStart; rx < roofStart + roofW - 0.04; rx += seg) {
      const sw = Math.min(seg, roofStart + roofW - rx);
      const col = isWinter && i >= 3 && rand() > 0.35 ? 0xeef5fa : pick(roofPalette, rand());
      if (singleStrip) {
        vb.block(rx, ly, z0, sw, u, layerD, col);
      } else {
        vb.block(rx, ly, z0, sw, u, tileD, col);
        vb.block(rx, ly, z0 + layerD - tileD, sw, u, tileD, col);
      }
    }

    if (i === layers - 1) {
      vb.block(
        roofStart - 0.04,
        ly + u,
        houseD * 0.5 - 0.24,
        roofW + 0.08,
        0.2,
        0.48,
        isWinter ? 0xf2f7fa : roofTrim,
      );
    }
  }

  // 6. 精致砖石小烟囱（位于右后屋顶）
  const chimX = W - 1.08;
  const chimZ = 0.45;
  const chimTopY = roofBaseY + layers * u + 0.85;
  for (let cy = roofBaseY + 0.15; cy < chimTopY; cy += 0.32) {
    vb.block(chimX, cy, chimZ, 0.58, 0.33, 0.58, pick(COMMON_COLORS.chimneyBrick, rand()));
  }
  vb.block(chimX - 0.06, chimTopY, chimZ - 0.06, 0.7, 0.16, 0.7, COMMON_COLORS.stoneBase[0]!);

  // 组装主体与夜间发光窗户
  const bodyMesh = vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 });
  group.add(bodyMesh);

  const windowMat = new THREE.MeshStandardMaterial({
    color: COMMON_COLORS.windowDay,
    emissive: new THREE.Color(COMMON_COLORS.windowNight),
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.1,
  });
  group.add(new THREE.Mesh(glowVb.toGeometry(), windowMat));

  const doorLight = new THREE.PointLight(0xffbe6b, 0, 8.5, 1.8);
  doorLight.position.set(doorCx, 1.85, houseD + porchD + 0.45);
  group.add(doorLight);

  ctx.atmosphere.registerNightTarget({
    emissiveMaterial: windowMat,
    baseIntensity: 1.75,
  });
  ctx.atmosphere.registerNightTarget({
    pointLight: doorLight,
    baseIntensity: 2.1,
  });

  group.position.set(spec.x, 0, spec.y);
  return { group };
}

// ---------- 农场鸡舍（coop）与牛棚（barn） ----------

// ---------- 畜舍外墙动物居民小相框画板（CanvasTexture） ----------

function buildResidentPhotoBoard(
  residents: Array<{ kind: string; name: string }>,
  capacity: number,
  widthWorld: number,
  heightWorld: number,
): THREE.Mesh {
  const slots = Math.min(12, Math.max(4, capacity));
  const cols = 4;
  const rows = slots > 8 ? 3 : slots > 4 ? 2 : 1;

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = rows === 3 ? 192 : rows === 2 ? 136 : 96;
  const ctx = canvas.getContext("2d")!;

  // 暖木相框底板
  ctx.fillStyle = "#5c3b20";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#8a5d36";
  ctx.fillRect(6, 6, canvas.width - 12, canvas.height - 12);

  const padX = 14;
  const padY = 12;
  const gap = 7;
  const cellW = (canvas.width - padX * 2 - (cols - 1) * gap) / cols;
  const cellH = (canvas.height - padY * 2 - (rows - 1) * gap) / rows;

  for (let i = 0; i < slots; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (cellW + gap);
    const y = padY + row * (cellH + gap);
    const res = residents[i];

    // 小相框白边 + 暖底
    ctx.fillStyle = "#f4ebd9";
    ctx.fillRect(x, y, cellW, cellH);
    ctx.fillStyle = res ? "#d6e6d0" : "#cfc5b2";
    ctx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

    if (!res) continue;
    const cx = x + cellW * 0.5;
    const cy = y + cellH * 0.54;
    const r = Math.min(cellW, cellH) * 0.28;

    if (res.kind === "chicken") {
      ctx.fillStyle = "#fff8e8";
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d93838";
      ctx.fillRect(cx - r * 0.35, cy - r * 1.25, r * 0.7, r * 0.45);
      ctx.fillStyle = "#e89c2e";
      ctx.fillRect(cx - r * 0.25, cy + r * 0.1, r * 0.5, r * 0.35);
    } else if (res.kind === "goose") {
      ctx.fillStyle = "#c8d0da";
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#e88a28";
      ctx.fillRect(cx - r * 0.3, cy + r * 0.1, r * 0.6, r * 0.35);
    } else if (res.kind === "sheep") {
      ctx.fillStyle = "#faf6ec";
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#4a433e";
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.1, r * 0.72, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = "#f7f6f2";
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2f3238";
      ctx.fillRect(cx - r * 0.9, cy - r * 0.8, r * 0.65, r * 0.65);
      ctx.fillStyle = "#edb4b8";
      ctx.fillRect(cx - r * 0.6, cy + r * 0.15, r * 1.2, r * 0.55);
    }
    ctx.fillStyle = "#1b1d22";
    ctx.fillRect(cx - r * 0.5, cy - r * 0.22, 3.0, 3.4);
    ctx.fillRect(cx + r * 0.22, cy - r * 0.22, 3.0, 3.4);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx - r * 0.45, cy - r * 0.20, 1.2, 1.2);
    ctx.fillRect(cx + r * 0.27, cy - r * 0.20, 1.2, 1.2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(widthWorld, heightWorld * (rows === 3 ? 1.26 : rows === 2 ? 1.0 : 0.74)),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }),
  );
  return mesh;
}

/** 绘制附属于畜舍南侧的精致木围栏小牧场（含铺草垫、饮水槽与栅栏门） */
function addAttachedPaddock(
  vb: VoxelBuilder,
  W: number,
  houseD: number,
  paddockD: number,
  isWinter: boolean,
): void {
  const postCol = COMMON_COLORS.timberDark;
  const railCol = COMMON_COLORS.timberLight;
  const z0 = houseD;
  const z1 = houseD + paddockD;

  // 铺地：压实泥土围场底面 + 独立高度的金黄稻草垫（严格分层零 Z-fighting）
  vb.block(0.18, 0.01, z0 + 0.05, W - 0.36, 0.062, paddockD - 0.22, isWinter ? 0xdde5ec : 0xb89c6c, { skipBottom: true });
  vb.block(0.45, 0.045, z0 + 0.25, W * 0.36, 0.035, paddockD * 0.42, 0xe0c168, { skipBottom: true });
  for(let i=0;i<23;i++){
    const x=.54+((i*7)%23)/23*(W*.36-.14);
    const z=z0+.3+((i*11)%23)/23*(paddockD*.42-.09);
    vb.box(x,.085,z,i%2?.14:.04,.02,i%2?.04:.12,i%3?0xf4d886:0xbc8a40);
  }

  // 饮水木槽（右侧）
  vb.block(W - 1.18, 0.045, z0 + 0.32, 0.78, 0.28, 0.42, 0x734c2c, { skipBottom: true });
  vb.block(W - 1.10, 0.33, z0 + 0.38, 0.62, 0.04, 0.30, isWinter ? 0xb4dae8 : 0x4fa8cc);
  for(const x of [W-1.08,W-.5])vb.box(x,.19,z0+.53,.062,.29,.46,0x505455);
  for(const z of [z0+.35,z0+.71])vb.box(W-.79,.36,z,.8,.092,.064,0xbb854f);

  // 左右两侧栅栏
  const sidePosts = [z0 + 0.15, z0 + paddockD * 0.5, z1 - 0.12];
  for (const px of [0.12, W - 0.24]) {
    for (const pz of sidePosts) {
      vb.block(px, 0, pz, 0.14, 0.76, 0.14, postCol, { skipBottom: true });
    }
    vb.block(px + 0.03, 0.28, z0 + 0.15, 0.08, 0.09, paddockD - 0.22, railCol);
    vb.block(px + 0.03, 0.56, z0 + 0.15, 0.08, 0.09, paddockD - 0.22, railCol);
  }

  // 南侧正门栅栏（中间留 1.1 格双开矮门）
  const gateL = W * 0.5 - 0.55;
  const gateR = W * 0.5 + 0.55;
  vb.block(gateL - 0.14, 0, z1 - 0.12, 0.14, 0.82, 0.14, postCol, { skipBottom: true });
  vb.block(gateR, 0, z1 - 0.12, 0.14, 0.82, 0.14, postCol, { skipBottom: true });
  if (gateL > 0.28) {
    vb.block(0.24, 0.28, z1 - 0.09, gateL - 0.36, 0.09, 0.08, railCol);
    vb.block(0.24, 0.56, z1 - 0.09, gateL - 0.36, 0.09, 0.08, railCol);
  }
  if (W - 0.24 - gateR > 0.16) {
    vb.block(gateR + 0.12, 0.28, z1 - 0.09, W - 0.36 - gateR, 0.09, 0.08, railCol);
    vb.block(gateR + 0.12, 0.56, z1 - 0.09, W - 0.36 - gateR, 0.09, 0.08, railCol);
  }
  // 矮木门横条
  vb.block(gateL, 0.24, z1 - 0.09, 1.10, 0.08, 0.07, 0x996b3d);
  vb.block(gateL, 0.50, z1 - 0.09, 1.10, 0.08, 0.07, 0x996b3d);
}

// ---------- 农场鸡舍（小房子 + 木围栏牧场 + 外墙动物小相框） ----------

function buildStarterPen(spec: BuildingSpec, ctx: BuildingBuildContext): BuildingInstance {
  const vb = new VoxelBuilder();
  const cow = spec.type === "barn";
  const W = spec.w, D = spec.h + 2;
  const post = cow ? 0.94 : 0.58;
  const timber = cow ? 0x855238 : 0xa86b38;
  const winter = ctx.season === "winter";
  const cap = winter ? 0xf2f8ff : 0xe6b975;
  const heights = cow ? [0.28, 0.66] : [0.29];
  for (const x of [0.1, W - 0.26]) {
    for (let i = 0; i <= 4; i++) {
      const z = 0.1 + i * (D - 0.36) / 4;
      vb.block(x,0,z,0.16,post,0.16,timber);
      vb.block(x-0.02,post,z-0.02,0.2,0.06,0.2,cap);
    }
    for (const y of heights) vb.block(x+0.04,y,0.18,0.08,0.12,D-0.36,0xd59958);
  }
  for (const z of [0.1,D-0.26]) {
    for (const y of heights) vb.block(0.18,y,z+0.04,W-0.36,0.12,0.08,0xd59958);
    for (const x of [W/2-0.64,W/2+0.48]) vb.block(x,0,z,0.16,post,0.16,timber);
  }
  for (let i=0;i<5;i++) vb.block(W/2-0.46+i*0.2,0.09,D-0.2,0.13,post-0.08,0.12,0xbd8046);
  const roof = cow ? 1.88 : 1.34;
  const dark = COMMON_COLORS.timberDark;
  const span = W - 1.46;
  for (const x of [W/2-0.68,W/2+0.44]) {
    vb.block(x,0,D-0.31,0.24,0.2,0.26,COMMON_COLORS.stoneBase[0]!);
    vb.block(x,post,D-0.3,0.24,0.08,0.24,cap);
    vb.block(x+0.06,post-0.14,D-0.105,0.12,0.1,0.07,0x514038);
  }
  vb.block(W/2-0.47,post-0.15,D-0.08,0.94,0.08,0.06,dark);
  vb.block(W/2+0.28,post-0.18,D-0.03,0.13,0.12,0.03,0xe7ad42);
  for (const x of [0.48,W-1.68]) for (const z of [0.42,1.6])
    vb.block(x,0,z,0.14,roof,0.14,timber);
  const tiles = cow ? [0x386662,0x497d72,0x568878] : COMMON_COLORS.roofMain;
  const cols = cow ? 8 : 6;
  for (let i=0;i<8;i++) {
    const y = roof + (cow ? (7-i)*0.07 : Math.min(i,7-i)*0.16);
    const z = 0.12+i*0.25;
    vb.block(0.21,y,z,span,0.17,0.25,dark);
    for (let j=0;j<cols;j++) {
      const color = winter && i!==7 ? cap : tiles[(i+j*2+Math.floor(j/2))%tiles.length]!;
      vb.block(0.21+j*span/cols,y+0.16,z,span/cols,0.09,0.25,color);
    }
    for (const x of [0.16,0.21+span]) vb.block(x,y-0.03,z,0.08,0.27,0.25,0x704333);
  }
  if (!cow) vb.block(0.13,roof+0.73,0.99,span+0.18,0.11,0.26,COMMON_COLORS.roofTrim);
  vb.block(0.36,roof-0.14,1.58,span-0.3,0.16,0.2,dark);
  for (let j=0;j<cols;j++) vb.block(0.45+j*(W-1.91)/cols,0,0.38,(W-1.91)/cols,roof+(cow?0.45:0.16),0.15,j%2?0xb57a46:0xca9258);
  if (cow) {
    vb.block(1.89,roof-0.36,1.69,0.07,0.24,0.08,dark);
    vb.block(1.81,roof-0.55,1.6,0.23,0.22,0.24,0xd8942b);
    vb.block(1.76,roof-0.61,1.56,0.33,0.08,0.32,0xffcf60);
    vb.block(1.88,roof-0.7,1.66,0.1,0.1,0.1,dark);
  } else {
    vb.block(0.48,0.29,0.52,1.98,0.14,1.32,dark);
    for (let j=0;j<6;j++) vb.block(0.49+j*0.32,0.43,1.5,0.32,0.78,0.15,j%2?0xe9bc75:0xdca261);
    vb.block(0.77,0.43,1.65,0.62,0.65,0.04,0x513429);
    for (let j=0;j<4;j++) vb.block(0.76,0.32-j*0.1,1.8+j*0.21,0.64,0.11,0.23,j%2?timber:cap);
    vb.block(1.66,0.64,1.65,0.51,0.46,0.08,dark);
    for (const x of [1.72,1.94]) vb.block(x,0.7,1.73,0.16,0.34,0.03,0xffdc85);
  }
  for (let i=0;i<2;i++) {
    const x = cow ? 0.7+i*1.15 : 1.73;
    if (!cow && i) break;
    const z = cow ? 0.74 : 1.86;
    vb.block(x,0,z,0.76,0.2,0.66,0xbd8731);
    for (let j=0;j<5;j++) vb.block(x+0.03+j*0.14,0.2,z+0.03,0.14,0.09+j%2*0.04,0.6,j%2?0xeab341:0xffd969);
    if (cow) for (const dx of [0.14,0.55]) vb.block(x+dx,0,z-0.01,0.06,0.35,0.68,dark);
  }
  vb.block(W-1.1,0,1,0.6,0.32,1.44,timber);
  vb.block(W-1.03,0.32,1.08,0.46,0.03,1.28,0x79bed0);
  for (const x of [W-1.12,W-0.57]) vb.block(x,0.29,0.98,0.09,0.12,1.48,cap);
  for (const z of [1,2.32]) vb.block(W-1.13,0.06,z,0.66,0.34,0.08,0x565052);
  vb.block(W-0.95,0.35,1.29,0.07,0.01,0.47,0xd2f6ed);
  for (const x of [0.36,W-0.82]) {
    for (let i=0;i<5;i++) {
      const z = D-0.6-(i%2)*0.19;
      vb.block(x+i*0.09,0,z,0.12,0.12+0.06*(i%3),0.14,winter ? cap : i%2 ? 0x779137 : 0x527c3d);
      if (!winter && i%3===2) vb.block(x+i*0.09,0.24,z,0.12,0.09,0.12,0xffdb68);
    }
  }
  const group = new THREE.Group();
  group.add(vb.toMesh({ castShadow:true, receiveShadow:true, roughness:0.9 }));
  group.position.set(spec.x,0,spec.y);
  return { group };
}

function livestockRoof(v:VoxelBuilder,w:number,d:number,y:number,barn:boolean,winter:boolean){
  const rise=barn ? .24 : .20, pitch=barn ? .21 : .16;
  const tiles=barn?[0x455870,0x536883,0x485e78,0x566981]:[0xb24730,0xcb5939,0xb95037,0xd4613f];
  const n=Math.ceil(w/.38);
  for(let row=0;row<5;row++){
    const z=row*pitch-.15, h=y+row*rise;
    v.block(-.17,h,z,w+.34,rise,d-2*z,barn?0x324054:0x853829);
    const count=n+row%2, step=(w+.36)/count;
    for(let i=0;i<count;i++){
      const tone=winter&&row>=3?0xf1f6fc:tiles[(i*7+row*3+i*row)%4]!;
      const x=-.18+step*(i+.5);
      for(const edge of [z,d-z])v.box(x,h+rise*.56,edge,step-.012,rise,.065,tone);
      v.box(x,h+rise+.01,d/2,step-.012,.032,d-2*z,tone);
    }
  }
  v.box(w/2,y-.025,d+.105,w+.3,.11,.095,barn?0xe8dbc2:0x71432b);
  for(let j=0;j<2;j++)for(let i=0;i<n;i++){
    v.box(.15+(i+.5)*(w-.3)/n,.08+j*.155,d-.14,(w-.3)/n-.014,.143,.045,
      [0x908172,0xa89983,0x82776c][(i+j)%3]!);
  }
}

function buildCoop(spec: BuildingSpec, ctx: BuildingBuildContext): BuildingInstance {
  if (spec.level === 0) return buildStarterPen(spec, ctx);
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const W = Math.max(3.6, spec.w);
  const D = Math.max(2.6, spec.h);
  const level = Math.max(1, spec.level ?? 1);
  const isWinter = ctx.season === "winter";

  // 1. 精致小房子主体（石砖基座 + 暖木竖条墙 + 边角立柱 + 窗框）
  const baseCol = level >= 2 ? 0x964b3d : COMMON_COLORS.stoneBase[0]!;
  vb.block(0.14, 0, 0.14, W - 0.28, 0.32, D - 0.28, baseCol, { skipBottom: true });
  const wallH = level >= 2 ? 1.56 : 1.38;
  vb.block(0.20, 0.32, 0.20, W - 0.40, wallH, D - 0.40, level >= 3 ? 0xe6c38d : 0xdcb074);
  for (const [px, pz] of [[0.14, 0.14], [W - 0.34, 0.14], [0.14, D - 0.34], [W - 0.34, D - 0.34]] as const) {
    vb.block(px, 0.32, pz, 0.20, wallH + 0.04, 0.20, COMMON_COLORS.timberDark);
  }

  // 2. 正面荷兰半开门 + 小木梯 + 外墙相框背板
  for(let i=0;i<12;i++){
    const a=(W-.7)/12;
    vb.box(.35+(i+.5)*a,.32+wallH/2,D-.198,a-.018,wallH-.02,.029,[0xe9bb80,0xd9a66c,0xe1b479][i%3]!);
  }
  const doorX = 0.56;
  vb.block(doorX - 0.06, 0.32, D - 0.21, 0.86, 1.04, 0.09, COMMON_COLORS.timberDark);
  vb.block(doorX, 0.32, D - 0.15, 0.74, 0.96, 0.06, 0x8a522d);
  vb.box(doorX + 0.37, 0.83, D - 0.07, 0.76, 0.08, 0.08, 0xf4cc89);
  for (const y of [0.52, 1.15]) vb.box(doorX + 0.12, y, D - 0.07, 0.24, 0.07, 0.08, 0x48382c);
  vb.box(doorX + 0.60, 0.95, D - 0.04, 0.10, 0.11, 0.10, 0xe9ad45);
  vb.block(doorX + 0.08, 0.02, D - 0.08, 0.58, 0.26, 0.34, COMMON_COLORS.timberLight, { skipBottom: true });

  // 3. 阶梯人字红瓦坡屋顶 + 山墙木饰
  const roofBase = 0.32 + wallH;
  livestockRoof(vb,W,D,roofBase,false,isWinter);
  for(let i=0;i<7;i++)vb.box(.93+(i-3)*.167,1.43,D+.035,.164,.094,.52,i%2?0x397775:0xefe0b2);
  for(const x of [.49,1.37])vb.box(x,1.33,D+.02,.073,.14,.41,0x603c24);
  for(let i=0;i<3;i++)vb.box(.93,.275-i*.094,D+.21+i*.135,.61,.095,.15,0xad7942);
  vb.block(-0.18, roofBase + 0.98, D * 0.5 - 0.10, W + 0.36, 0.12, 0.20, COMMON_COLORS.roofTrim);

  // 2 级以上：屋顶小天窗；3 级：黄铜风向标 + 侧边自动毛刷机
  if (level >= 2) {
    vb.block(W * 0.5 - 0.32, roofBase + 0.22, D - 0.34, 0.64, 0.52, 0.36, COMMON_COLORS.timberDark);
    vb.box(W/2,roofBase+.78,D-.16,.87,.11,.62,isWinter?0xe6ebef:0x78402f);
    vb.box(W/2,roofBase+.47,D+.05,.04,.36,.04,0x663b26);
    vb.box(W/2,roofBase+.47,D+.05,.47,.04,.04,0x663b26);
    vb.block(W * 0.5 - 0.22, roofBase + 0.30, D - 0.02, 0.44, 0.34, 0.06, 0xffe6a3);
  }
  if (level >= 3) {
    vb.block(W * 0.5 - 0.05, roofBase + 1.10, D * 0.5 - 0.05, 0.10, 0.54, 0.10, 0xc9923a);
    vb.block(W * 0.5 - 0.28, roofBase + 1.44, D * 0.5 - 0.04, 0.56, 0.09, 0.08, 0xe8b84b);
    vb.box(W/2,roofBase+1.61,D/2,.29,.22,.095,0xe3a533);
    vb.box(W/2+.13,roofBase+1.75,D/2,.15,.19,.1,0xffcd53);
    vb.box(W/2+.13,roofBase+1.87,D/2,.11,.07,.09,0xc5482d);
    vb.box(W/2+.24,roofBase+1.74,D/2,.09,.053,.06,0xf58c25);
    vb.box(W/2-.19,roofBase+1.72,D/2,.14,.19,.08,0xbf7628);
    vb.block(W - 0.22, 0.32, 0.60, 0.34, 0.64, 0.46, 0x556270, { skipBottom: true });
    vb.block(W + 0.08, 0.52, 0.70, 0.14, 0.26, 0.26, 0xe8b84b);
  }

  // 4. 附属南侧木围栏牧场（2.1 格深）
  addAttachedPaddock(vb, W, D, 2.1, isWinter);

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.86 }));

  // 5. 外墙右侧挂上「动物居民小相框」（严格前凸 0.05 杜绝与墙面闪烁）
  const board = buildResidentPhotoBoard(
    spec.residents ?? [{ kind: "chicken", name: "小鸡" }, { kind: "goose", name: "灰鹅" }],
    level * 4,
    1.52,
    0.76,
  );
  board.position.set(W - 1.14, level >= 3 ? 1.06 : 0.98, D - 0.14);
  group.add(board);

  group.position.set(spec.x, 0, spec.y);
  return { group };
}

// ---------- 农场牛棚（经典红木小谷仓 + 木围栏牧场 + 外墙动物小相框） ----------

function buildBarn(spec: BuildingSpec, ctx: BuildingBuildContext): BuildingInstance {
  if (spec.level === 0) return buildStarterPen(spec, ctx);
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const W = Math.max(4.4, spec.w);
  const D = Math.max(3.2, spec.h);
  const level = Math.max(1, spec.level ?? 1);
  const isWinter = ctx.season === "winter";

  // 1. 石砖厚基 + 经典红木牛棚墙体 + 白色交叉谷仓木框
  vb.block(0.14, 0, 0.14, W - 0.28, 0.38, D - 0.28, level >= 2 ? 0x8f473a : COMMON_COLORS.stoneBase[1]!, { skipBottom: true });
  const wallH = level >= 2 ? 2.18 : 1.98;
  vb.block(0.20, 0.38, 0.20, W - 0.40, wallH, D - 0.40, level >= 3 ? 0x99342c : 0xa84136);
  for (const [px, pz] of [[0.14, 0.14], [W - 0.36, 0.14], [0.14, D - 0.36], [W - 0.36, D - 0.36]] as const) {
    vb.block(px, 0.38, pz, 0.22, wallH + 0.04, 0.22, 0xede6da);
  }
  // 墙面水平白腰线
  for(let i=0;i<10;i++){
    const y=.38+(i+.5)*wallH/10;
    const tone=[0x9c372d,0xa33d31,0xb04736,0xa03c2a][i%4]!;
    vb.box(W/2,y,D-.196,W-.71,wallH/10-.012,.025,tone);
    for(const x of [.196,W-.196]) vb.box(x,y,D/2,.025,wallH/10-.012,D-.71,tone);
  }
  vb.block(0.16, 0.38 + wallH - 0.14, D - 0.22, W - 0.32, 0.12, 0.08, 0xede6da);

  // 2. 左侧双扇谷仓大门 + 上层干草阁楼窗
  const doorW = 1.38;
  const doorX = 0.64;
  vb.block(doorX - 0.08, 0.38, D - 0.22, doorW + 0.16, 1.44, 0.09, 0xede6da);
  vb.block(doorX, 0.38, D - 0.15, doorW, 1.36, 0.06, 0x7c2d25);
  for (let i = 0; i < 11; i++) {
    const x = doorX + (i + 0.5) * doorW / 11;
    for (const s of [-1, 1]) {
      vb.box(x, 1.06 + s * (i - 5) * 0.115, D - 0.055, doorW / 11, 0.18, 0.09, 0xf3dfbc);
      if (i === 5) break;
    }
  }
  vb.block(doorX + doorW * 0.5 - 0.04, 0.38, D - 0.10, 0.08, 1.36, 0.04, 0xede6da);
  vb.block(W * 0.5 - 0.34, 1.92, D - 0.19, 0.68, 0.38, 0.08, 0xede6da);
  vb.block(W * 0.5 - 0.24, 1.98, D - 0.13, 0.48, 0.26, 0.06, 0xd8b15a);

  // 3. 阶梯深石板高坡屋顶
  const roofBase = 0.38 + wallH;
  livestockRoof(vb,W,D,roofBase,true,isWinter);
  for(let j=-3;j<=3;j++)vb.box(W/2+j*.062,2.08,D-.06,.05,.16+(j*j%3)*.08,.13,j%2?0xffcf64:0xe5a943);
  vb.box(W/2,1.93,D-.02,.83,.07,.3,0x653b29);
  for(const x of [doorX+.09,doorX+doorW-.09])for(const y of [.74,1.38])
    vb.box(x,y,D-.015,.23,.065,.065,0x413832);

  // 2 级：侧边干草雨棚；3 级：屋顶透气天窗阁楼（Cupola）+ 侧边自动毛刷机
  if (level >= 2) {
    vb.block(-0.18, 0.38, 0.55, 0.42, 0.72, D - 1.1, 0xd8b15a, { skipBottom: true });
    vb.block(-0.26, 1.38, 0.42, 0.58, 0.16, D - 0.84, COMMON_COLORS.timberDark);
  }
  if (level >= 3) {
    const cupY = roofBase + 5 * 0.24;
    for(let i=0;i<3;i++)for(const s of [-1,1]){
      vb.box(W/2,cupY+.14+i*.12,D/2+s*.47,.69,.075,.06,0x35455a);
      vb.box(W/2+s*.47,cupY+.14+i*.12,D/2,.06,.075,.69,0x35455a);
    }
    vb.block(W * 0.5 - 0.46, cupY, D * 0.5 - 0.46, 0.92, 0.54, 0.92, 0xede6da);
    vb.block(W * 0.5 - 0.58, cupY + 0.54, D * 0.5 - 0.58, 1.16, 0.22, 1.16, 0x4e6073);
    vb.block(W * 0.5 - 0.28, cupY + 0.76, D * 0.5 - 0.28, 0.56, 0.22, 0.56, 0xd4a348);
    vb.block(W - 0.20, 0.38, D - 0.92, 0.42, 0.84, 0.54, 0x556270, { skipBottom: true });
    vb.block(W + 0.14, 0.70, D - 0.78, 0.16, 0.30, 0.30, 0xe8b84b);
  }

  // 4. 附属南侧木围栏牧场（2.3 格深）
  addAttachedPaddock(vb, W, D, 2.3, isWinter);

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.86 }));

  // 5. 外墙右侧挂上「动物居民小相框」（严格前凸杜绝闪烁）
  const board = buildResidentPhotoBoard(
    spec.residents ?? [{ kind: "cow", name: "奶牛" }, { kind: "sheep", name: "绵羊" }],
    level * 4,
    1.80,
    0.86,
  );
  board.position.set(W - 1.36, level >= 3 ? 1.24 : 1.14, D - 0.14);
  group.add(board);

  group.position.set(spec.x, 0, spec.y);
  return { group };
}

// ---------- 农场独立工坊（workshop） ----------
function buildWorkshop(spec: BuildingSpec, ctx: BuildingBuildContext): BuildingInstance {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const glowVb = new VoxelBuilder();
  const W = Math.max(3.5, spec.w);
  const D = Math.max(2.8, spec.h);
  const isWinter = ctx.season === "winter";

  // 1. 石砌厚底座 + 暖木工坊墙体 + 铁艺框架
  vb.block(0.10, 0, 0.10, W - 0.20, 0.42, D - 0.20, COMMON_COLORS.stoneBase[1]!, { skipBottom: true });
  vb.block(0.18, 0.42, 0.18, W - 0.36, 1.72, D - 0.36, 0xb88b5e);
  for (const [px, pz] of [[0.14, 0.14], [W - 0.34, 0.14], [0.14, D - 0.34], [W - 0.34, D - 0.34]] as const) {
    vb.block(px, 0.42, pz, 0.20, 1.76, 0.20, 0x474a52);
  }

  // 2. 工坊大门 + 齿轮招牌 + 暖光工坊窗
  const doorX = W * 0.5 - 0.42;
  vb.block(doorX - 0.06, 0.42, D - 0.20, 0.96, 1.24, 0.08, 0x474a52);
  vb.block(doorX, 0.42, D - 0.14, 0.84, 1.18, 0.06, 0x6e4a2e);
  vb.box(W / 2, 1.91, D - 0.07, 0.88, 0.45, 0.12, 0x36424a);
  for (const s of [-1, 1]) {
    vb.box(W / 2 + s * 0.15, 1.91, D + 0.02, 0.15, 0.26, 0.10, 0xe4a448);
    vb.box(W / 2, 1.91 + s * 0.15, D + 0.02, 0.26, 0.15, 0.10, 0xffc860);
  }
  for (const x of [0.79, W - 0.79]) {
    vb.box(x, 1.21, D - 0.06, 0.055, 0.52, 0.06, 0x443931);
    vb.box(x, 1.21, D - 0.06, 0.56, 0.055, 0.06, 0x443931);
    vb.box(x, 0.93, D - 0.08, 0.66, 0.09, 0.2, 0x714832);
  }
  vb.box(W / 2, 0.18, D - 0.02, 1, 0.36, 0.32, 0x957561);
  vb.box(W / 2 + 0.28, 1.05, D - 0.04, 0.09, 0.10, 0.09, 0xe2a44a);
  glowVb.block(0.52, 0.96, D - 0.15, 0.54, 0.50, 0.06, 0xffe4a0);
  glowVb.block(W - 1.06, 0.96, D - 0.15, 0.54, 0.50, 0.06, 0xffe4a0);

  // 3. 石板坡屋顶 + 粗红砖烟囱
  const roofBase = 2.14;
  for (let i = 0; i < 4; i++) {
    const shrink = i * 0.36;
    const col = isWinter && i >= 2 ? 0xeef5fa : COTTAGE_SLATE_ROOF[i % COTTAGE_SLATE_ROOF.length]!;
    vb.block(-0.16, roofBase + i * 0.24, -0.14 + shrink * 0.5, W + 0.32, 0.24, D + 0.28 - shrink, col);
  }
  vb.block(W - 0.96, roofBase + 0.2, 0.36, 0.62, 1.48, 0.62, 0x8f4638);
  vb.box(W - 0.65, roofBase + 1.36, 0.67, 0.68, 0.10, 0.68, 0xbd7746);
  vb.box(W - 0.65, roofBase + 1.85, 0.67, 0.44, 0.04, 0.44, 0x302928);
  vb.block(W - 1.02, roofBase + 1.68, 0.30, 0.74, 0.16, 0.74, COMMON_COLORS.stoneBase[0]!);

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));
  const windowMat = new THREE.MeshStandardMaterial({
    color: COMMON_COLORS.windowDay,
    emissive: new THREE.Color(COMMON_COLORS.windowNight),
    emissiveIntensity: 0,
    roughness: 0.25,
  });
  group.add(new THREE.Mesh(glowVb.toGeometry(), windowMat));
  ctx.atmosphere.registerNightTarget({ emissiveMaterial: windowMat, baseIntensity: 1.6 });

  group.position.set(spec.x, 0, spec.y);
  return { group };
}

// ---------- 农田蓄水池（water_cistern） ----------
function buildWaterCistern(spec: BuildingSpec, ctx: BuildingBuildContext): BuildingInstance {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const isWinter = ctx.season === "winter";

  // 1. 阶梯石砌池壁 + 蓄水池水面
  vb.block(0.10, 0, 0.10, 1.80, 0.32, 1.80, COMMON_COLORS.stoneBase[1]!, { skipBottom: true });
  vb.block(0.20, 0.32, 0.20, 1.60, 0.56, 0.24, COMMON_COLORS.stoneBase[0]!);
  vb.block(0.20, 0.32, 1.56, 1.60, 0.56, 0.24, COMMON_COLORS.stoneBase[0]!);
  vb.block(0.20, 0.32, 0.44, 0.24, 0.56, 1.12, COMMON_COLORS.stoneBase[2]!);
  vb.block(1.56, 0.32, 0.44, 0.24, 0.56, 1.12, COMMON_COLORS.stoneBase[2]!);
  vb.block(0.42, 0.32, 0.42, 1.16, 0.46, 1.16, isWinter ? 0xa9d4e8 : 0x4ca6c8);

  // 2. 木质井架 + 遮雨小檐 + 吊桶
  for(const x of [.32,1.68]){
    for(let i=0;i<3;i++)vb.box(x,.91,.665+i*.335,.33,.1,.32,isWinter?0xeef5fa:COMMON_COLORS.stoneBase[i]!);
    for(const y of [1.08,1.64])vb.box(x,y,1,.20,.07,.27,0xa57842);
  }
  vb.box(1.8,1.64,1,.21,.12,.12,0xb27b40);
  vb.box(1.91,1.5,1,.08,.34,.08,0x4e4946);
  vb.box(1.91,1.36,1.1,.11,.11,.25,0xd6964a);
  vb.block(0.24, 0.88, 0.88, 0.16, 1.16, 0.24, COMMON_COLORS.timberDark);
  vb.block(1.60, 0.88, 0.88, 0.16, 1.16, 0.24, COMMON_COLORS.timberDark);
  vb.block(0.36, 1.58, 0.94, 1.28, 0.12, 0.12, COMMON_COLORS.timberLight);
  vb.box(1, 1.64, 1, 0.34, 0.22, 0.22, 0xb8894e);
  vb.box(1, 1.48, 1, 0.05, 0.22, 0.05, 0x91653c);
  for (const y of [1.11, 1.35]) vb.box(1, y, 1, 0.35, 0.055, 0.35, 0x434957);
  for (const z of [0.32, 1.68]) {
    for (let i = 0; i < 5; i++) {
      vb.box(0.33 + i * 0.335, 0.91, z, 0.32, 0.10, 0.33, isWinter ? 0xeef5fa : COMMON_COLORS.stoneBase[i % 3]!);
    }
  }
  vb.block(0.84, 1.06, 0.84, 0.32, 0.34, 0.32, 0x8f623a); // 吊桶
  vb.block(0.08, 2.00, 0.42, 1.84, 0.18, 1.16, isWinter ? 0xeef5fa : COMMON_COLORS.roofMain[0]!);
  vb.block(0.18, 2.18, 0.62, 1.64, 0.16, 0.76, isWinter ? 0xeef5fa : COMMON_COLORS.roofMain[1]!);

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.85 }));
  group.position.set(spec.x, 0, spec.y);
  return { group };
}

// 注册内置农场建筑与城镇基础房屋积木
registerBuilding("house", buildFarmhouse);
registerBuilding("cottage", buildCottage);
registerBuilding("coop", buildCoop);
registerBuilding("barn", buildBarn);
registerBuilding("workshop", buildWorkshop);
registerBuilding("water_cistern", buildWaterCistern);
registerBuilding("greenhouse", (spec, ctx) => {
  const group = buildTownHouseBlock(
    { ...spec, type: "greenhouse", facing: "south", roof: "green" },
    ctx.season,
    ctx.atmosphere,
  );
  if (spec.id === "farm_greenhouse" && (spec.level ?? 1) >= 2) {
    const vb = new VoxelBuilder();
    const z = spec.h - 0.60;
    vb.box(spec.w / 2, 2.53, z, spec.w, 0.15, 0.19, 0x3c827e);
    for (const x of [0.18, spec.w - 0.18]) {
      vb.box(x, 1.35, z, 0.14, 2.34, 0.14, 0x438983);
      for (const y of [0.73, 2.29]) vb.box(x, y, z, 0.20, 0.12, 0.20, 0xd59b45);
    }
    if (spec.level === 3) {
      const x = spec.w / 2;
      vb.box(x, 2.54, z + 0.09, 0.92, 0.64, 0.14, 0x285e5c);
      vb.box(x, 2.54, z + 0.2, 0.26, 0.26, 0.10, 0xffc13f);
      for (let i = 0; i < 8; i++) {
        const t = i * Math.PI / 4;
        vb.box(x + Math.cos(t) * 0.25, 2.54 + Math.sin(t) * 0.25, z + 0.2, 0.08, 0.08, 0.08, 0xffe28f);
      }
      for (const dx of [-1.6, 1.6]) {
        vb.box(x + dx, 3.98, spec.h / 2 - 0.28, 0.74, 0.32, 0.48, 0x376963);
        vb.box(x + dx, 4.18, spec.h / 2 - 0.28, 0.88, 0.13, 0.60, ctx.season === "winter" ? 0xf6fbff : 0x56a098);
      }
    }
    group.add(vb.toMesh({ castShadow: true, receiveShadow: true }));
  }
  return { group };
});
registerBuilding("shipping_bin", buildShippingBin);
registerBuilding("town_house", (spec, ctx) => ({
  group: buildTownHouseBlock(
    { ...spec, type: "town_house" },
    ctx.season,
    ctx.atmosphere,
  ),
}));
registerBuilding("town_shop", (spec, ctx) => ({
  group: buildTownHouseBlock(
    { ...spec, type: "town_shop" },
    ctx.season,
    ctx.atmosphere,
  ),
}));

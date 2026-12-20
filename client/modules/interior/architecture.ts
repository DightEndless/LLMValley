import {tavernBarStools} from "../../shared/interior-geometry.ts";
// ============================================================
// 室内非方盒异形建筑结构、干净建筑地基托盘与动态动画层
//
// 根据实景评审优化 6 间旗舰建筑：
// 1. 彻底移除建筑外缘散落的杂色方块，保留干净利落的建筑收边与入口石阶
// 2. 海滩灯塔：保留八角弧形石塔轮廓，螺旋木梯紧贴西侧内弧实心连续盘旋，不穿家具
// 3. 语花玻璃温室：移除怪异的天花板拱梁与浮空吊篮，保留通透玻璃幕墙 + 沿墙高密度育苗花架
// 4. 图书馆：补齐西侧二层书架、阅览台灯/书本/地球仪与墙面挂画壁灯
// 5. 瓦特工坊：保留水车与联动齿轮，补齐机械传动横轴、铜质蒸汽管道、工具挂墙与蓝图细节
// 6. 红砖酒馆：配合室内隔断墙与 L 型吧台，去掉遮挡镜头的门廊雨棚，补吧台高脚凳/壁挂/餐具
// 7. 农舍：配合厨餐/客厅/卧室真实隔断，补厨房挂架/铜锅/卧室壁画与台灯
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import type { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { apiUrl } from "../api-client.ts";
import { createExtrudedItemMesh } from "../items/voxel-item.ts";
import type { InteriorBlueprint } from "./scene.ts";

export const BESPOKE_INTERIOR_IDS = new Set<string>([
  "in_coast_light",
  "in_shop_flower_greenhouse",
  "in_library",
  "in_shop_tavern",
  "in_watermill",
  "house",
]);

export interface BespokeShellResult {
  handledWalls: boolean;
  wallH: number;
  animCallbacks: Array<(elapsedSec: number) => void>;
}

/** 干净利落的建筑底座托盘与贴门石阶（无建筑外散落漂浮杂块） */
export function appendOrganicDioramaBase(
  vb: VoxelBuilder,
  bp: InteriorBlueprint,
  _rand: () => number,
): void {
  const W = bp.width;
  const H = bp.height;
  const doorX = bp.door.x;
  const doorY = bp.door.y;

  // 紧贴室内轮廓的暗木/青石双层底座（不外溢成杂乱方块）
  const baseCol = bp.floor === "stone" || bp.theme === "greenhouse" ? 0x45433e : 0x382a20;
  const lipCol = bp.floor === "stone" || bp.theme === "greenhouse" ? 0x625f58 : 0x523c2c;
  vb.block(-0.26, -0.56, -0.26, W + 0.52, 0.24, H + 0.52, baseCol, { skipBottom: true });
  vb.block(-0.22, -0.32, -0.22, W + 0.44, 0.28, H + 0.44, lipCol, { skipBottom: true });

  // 门口简洁踏步台阶（与门洞齐宽）
  if (doorY >= H - 1) {
    const stepCol = bp.parentMap === "beach" ? 0x9b7048 : 0x9c9589;
    const stepDark = bp.parentMap === "beach" ? 0x7d5734 : 0x827c72;
    vb.block(doorX - 0.15, -0.24, H + 0.22, 1.30, 0.22, 0.52, stepCol, { skipBottom: true });
    vb.block(doorX - 0.08, -0.34, H + 0.74, 1.16, 0.14, 0.42, stepDark, { skipBottom: true });
  }
}

/** 通用北墙连通门拱门（如语花花店 -> 语花玻璃温室） */
function appendInnerArchway(
  vb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  dx: number,
  wallH: number,
  frameCol: number,
): void {
  const x0 = dx - 0.12;
  vb.block(x0, 0, -0.12, 0.18, 2.35, 0.26, frameCol, { skipBottom: true });
  vb.block(dx + 0.94, 0, -0.12, 0.18, 2.35, 0.26, frameCol, { skipBottom: true });
  vb.block(x0, 2.35, -0.14, 1.24, 0.24, 0.30, frameCol);
  vb.block(dx + 0.08, 2.59, -0.12, 0.84, Math.max(0.2, wallH - 2.59), 0.24, frameCol);
  emissiveVb.block(dx + 0.14, 2.40, -0.06, 0.72, 0.16, 0.10, 0xd8f8eb);
}

/** 根据房间内壁炉位置挂接清晰可见的动态火焰与呼吸暖光源 */
function attachAnimatedFireplaces(
  bp: InteriorBlueprint,
  group: THREE.Group,
  animCallbacks: Array<(t: number) => void>,
): void {
  const fireplaces = (bp.furniture ?? []).filter((f) => f.type === "fireplace");
  for (let i = 0; i < fireplaces.length; i++) {
    const f = fireplaces[i]!;
    const fx = f.x + f.w * 0.5;
    const fz = f.y + f.h - 0.24;

    const flameGroup = new THREE.Group();
    flameGroup.position.set(fx, 0.24, fz);

    const flameMat1 = new THREE.MeshStandardMaterial({
      color: 0xff7b28,
      emissive: 0xff6214,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const flameMat2 = new THREE.MeshStandardMaterial({
      color: 0xffdc64,
      emissive: 0xffc43a,
      emissiveIntensity: 1.7,
      roughness: 0.2,
    });
    const tongueA = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.20), flameMat1);
    tongueA.position.set(-0.16, 0.18, 0.04);
    const tongueB = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.46, 0.20), flameMat2);
    tongueB.position.set(0.0, 0.23, 0.06);
    const tongueC = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.20), flameMat1);
    tongueC.position.set(0.18, 0.16, 0.03);

    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe484 });
    const spark1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), sparkMat);
    const spark2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), sparkMat);

    flameGroup.add(tongueA, tongueB, tongueC, spark1, spark2);
    group.add(flameGroup);

    const fireLight = new THREE.PointLight(0xff8e3c, 1.25, 10.5, 1.5);
    fireLight.position.set(fx, 0.9, fz + 0.75);
    group.add(fireLight);

    const phase = i * 1.7;
    animCallbacks.push((t) => {
      const flicker = Math.sin(t * 7.4 + phase) * 0.12 + Math.sin(t * 13.1 + phase) * 0.06;
      tongueA.scale.y = 0.85 + Math.sin(t * 8.5 + phase) * 0.24;
      tongueB.scale.y = 0.90 + Math.cos(t * 10.2 + phase) * 0.26;
      tongueC.scale.y = 0.84 + Math.sin(t * 9.3 + 1.1 + phase) * 0.22;
      fireLight.intensity = 1.2 + flicker * 1.3;

      const s1 = (t * 0.9 + phase) % 1;
      spark1.position.set(Math.sin(t * 5 + phase) * 0.16, 0.28 + s1 * 0.56, 0.08);
      spark1.scale.setScalar(1 - s1 * 0.7);
      const s2 = (t * 0.9 + 0.5 + phase) % 1;
      spark2.position.set(Math.cos(t * 4.5 + phase) * 0.18, 0.24 + s2 * 0.52, 0.04);
      spark2.scale.setScalar(1 - s2 * 0.7);
    });
  }
}

/** 异步点缀少量 3D 挤出物品摆件到柜台/桌面上 */
function placeShowcaseItems(
  group: THREE.Group,
  // y 是支撑面高度。物品像素轮廓高矮不同，按实际网格底边落面。
  placements: Array<{ id: string; x: number; y: number; z: number; scale?: number; rotY?: number }>,
): void {
  let alive = true;
  const prevCleanup = group.userData.__cancelShowcase as (() => void) | undefined;
  group.userData.__cancelShowcase = () => {
    alive = false;
    prevCleanup?.();
  };

  for (const p of placements) {
    const url = apiUrl(`/assets/items/${encodeURIComponent(p.id)}.png`);
    void createExtrudedItemMesh(url, p.scale ?? 0.52)
      .then((mesh) => {
        if (!alive) {
          (mesh.material as THREE.Material).dispose();
          return;
        }
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        mesh.position.set(p.x, p.y - mesh.geometry.boundingBox!.min.y * mesh.scale.y, p.z);
        mesh.name = "interior-item:" + p.id;
        if (p.rotY !== undefined) mesh.rotation.y = p.rotY;
        group.add(mesh);
      })
      .catch(() => {
        // 忽略偶发加载失败
      });
  }
}

/** 1. 海滩灯塔：八角弧形石塔剖面 + 西弧紧凑连续实心木梯 + 灯室平台与望远镜 */
function buildLighthouseShell(
  bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
  animCallbacks: Array<(t: number) => void>,
): BespokeShellResult {
  const W = bp.width;
  const H = bp.height;
  const wallH = 4.6;
  const stoneMain = 0xc9bfa8;
  const stoneDark = 0x8e8677;
  const trimWood = 0x6f4b2c;

  // 八角弧形石塔剖面
  const cx = W * 0.52;
  const cz = H * 0.56;
  const rx = W * 0.56;
  const rz = H * 0.60;
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = Math.PI * 0.92 - t * Math.PI * 1.04;
    const px = cx - Math.cos(ang) * rx;
    const pz = cz - Math.sin(ang) * rz;
    const segH = 2.5 + Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.72) * 2.1;
    const clampedX = Math.min(W - 0.1, Math.max(-0.55, px));
    const clampedZ = Math.min(H - 0.1, Math.max(-0.55, pz));
    const brickCol = i % 3 === 0 ? 0xbdb29a : stoneMain;
    solidVb.block(clampedX - 0.42, 0, clampedZ - 0.42, 0.84, segH, 0.84, brickCol, { skipBottom: true });
    solidVb.block(clampedX - 0.48, 0, clampedZ - 0.48, 0.96, 0.45, 0.96, stoneDark, { skipBottom: true });

    if (i % 6 === 2 && segH > 3.2) {
      const ox = clampedX - Math.cos(ang) * 0.40;
      const oz = clampedZ - Math.sin(ang) * 0.40;
      solidVb.block(ox - 0.24, 0, oz - 0.24, 0.48, segH + 0.22, 0.48, stoneDark, { skipBottom: true });
    }
    if ((i === 8 || i === 18) && segH > 3.6) {
      solidVb.block(clampedX - 0.38, 1.95, clampedZ - 0.38, 0.88, 0.88, 0.88, 0x5c4329);
      // 朝圆塔内侧凸出窗格，原有光面完全埋在窗框内。
      const side = clampedX > cx ? -1 : 1;
      emissiveVb.box(clampedX + side * .26, 2.39, clampedZ + .36, .61, .62, .32, 0xffe4a0);
      solidVb.box(clampedX + side * .26, 2.39, clampedZ + .53, .06, .65, .055, trimWood);
      solidVb.box(clampedX + side * .26, 2.39, clampedZ + .53, .63, .06, .055, trimWood);
    }
  }

  // 紧贴西侧内弧的紧凑实心木楼梯（严格控制在 x=1.2..3.6, z=1.5..6.4，不碰书架和床！）
  const stairCount = 11;
  for (let s = 0; s < stairCount; s++) {
    const st = s / (stairCount - 1);
    const sx = 1.25 + Math.sin(st * Math.PI * 0.65) * 1.45;
    const sz = 6.0 - st * 4.4;
    const sy = 0.26 + s * 0.31;
    // 实心踏步与下方连续阶梯木箱体（杜绝悬浮高脚凳感）
    solidVb.block(sx, 0, sz - 0.34, 1.05, sy, 0.68, 0x764f2e, { skipBottom: true });
    solidVb.block(sx - 0.04, sy, sz - 0.36, 1.12, 0.10, 0.72, 0xa87646);
    if (s % 2 === 0) {
      solidVb.block(sx + 0.96, sy + 0.10, sz, 0.08, 0.62, 0.08, trimWood);
    }
  }
  // 楼梯外侧扶手斜梁
  for (let s = 0; s < stairCount - 1; s++) {
    const st = s / (stairCount - 1);
    const sx = 1.25 + Math.sin(st * Math.PI * 0.65) * 1.45 + 0.96;
    const sz = 6.0 - st * 4.4;
    const sy = 0.92 + s * 0.31;
    solidVb.block(sx, sy, sz - 0.25, 0.10, 0.09, 0.52, 0x54361d);
  }

  // 顶部灯室铁艺观景平台（精准接在楼梯顶端的北偏西侧）
  solidVb.block(2.6, 3.62, 0.2, 5.4, 0.22, 1.85, 0x4f5560);
  for (let rxPos = 2.8; rxPos <= 7.8; rxPos += 0.62) {
    solidVb.block(rxPos, 3.84, 1.92, 0.08, 0.54, 0.08, 0x333740);
  }
  solidVb.block(2.6, 4.36, 1.88, 5.4, 0.08, 0.12, 0x333740);
  solidVb.box(5.3, 3.74, 2.07, 5.42, .095, .09, 0xd7a547);
  for (const x of [2.8, 5.28, 7.76]) {
    solidVb.box(x, 4.47, 1.94, .15, .13, .16, 0xd7a547);
  }

  // 旋转灯塔光束
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(5.3, 4.25, 1.0);
  const lensCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.46, 8),
    new THREE.MeshStandardMaterial({
      color: 0xfff2a8,
      emissive: 0xffd15c,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  const beamCone = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 4.2, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe89e, transparent: true, opacity: 0.20, depthWrite: false }),
  );
  beamCone.rotation.z = -Math.PI * 0.44;
  beamCone.position.set(2.1, -0.25, 0);
  beaconGroup.add(lensCore, beamCone);
  group.add(beaconGroup);
  animCallbacks.push((t) => {
    beaconGroup.rotation.y = t * 0.9;
  });

  // 右下窗边黄铜望远镜 + 三脚架（增加灯塔守望人生活细节）
  solidVb.block(12.2, 0, 7.2, 0.10, 0.95, 0.10, 0x5e4229, { skipBottom: true });
  solidVb.block(12.0, 0.95, 7.1, 0.56, 0.18, 0.18, 0xc89b44);
  solidVb.block(12.48, 0.92, 7.07, 0.16, 0.24, 0.24, 0xdfb458);

  // 南侧石门槛收边
  const doorX = bp.door.x;
  solidVb.block(0, 0, H, Math.max(0, doorX - 0.15), 0.24, 0.24, stoneDark);
  solidVb.block(doorX + 1.15, 0, H, Math.max(0, W - doorX - 1.15), 0.24, 0.24, stoneDark);
  solidVb.block(doorX + 0.08, 0.005, H - 0.85, 0.84, 0.036, 0.66, 0x3a648c, { skipBottom: true });

  placeShowcaseItems(group, [
    { id: "ancient_vase", x: 7.29, y: 0.82, z: 3.60, scale: 0.48 },
    { id: "fish_bluefin_tuna", x: 2.5, y: 0.82, z: 7.5, scale: 0.46 },
  ]);

  return { handledWalls: true, wallH, animCallbacks };
}

/** 2. 语花玻璃温室：去天花板与浮空吊篮，保留通透玻璃幕墙 + 沿墙高密度育苗阶梯花架 */
function buildGreenhouseShell(
  bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
  animCallbacks: Array<(t: number) => void>,
): BespokeShellResult {
  const W = bp.width;
  const H = bp.height;
  const wallH = 3.2;
  const stoneCol = 0x8f9687;
  const ironCol = 0x526b54;
  const creamIron = 0xe8efe4;

  // 北侧与西侧矮石护墙（y = 0 .. 0.72）
  solidVb.block(-0.30, 0, -0.30, W + 0.48, 0.72, 0.30, stoneCol, { skipBottom: true });
  solidVb.block(-0.30, 0, 0, 0.30, 0.72, H + 0.16, stoneCol, { skipBottom: true });
  solidVb.block(-0.32, 0.72, -0.32, W + 0.52, 0.10, 0.34, 0xb6bfa9);
  solidVb.block(-0.32, 0.72, 0, 0.34, 0.10, H + 0.18, 0xb6bfa9);

  // 通透玻璃幕墙（无天花板拱梁、无浮空球体吊篮）
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xd4f7e7,
    transparent: true,
    opacity: 0.24,
    roughness: 0.16,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const northGlass = new THREE.Mesh(new THREE.BoxGeometry(W, 2.35, 0.06), glassMat);
  northGlass.position.set(W * 0.5, 2.00, -0.14);
  const westGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.20, H), glassMat);
  westGlass.position.set(-0.14, 1.92, H * 0.5);
  group.add(northGlass, westGlass);

  // 奶油白细铁艺立柱与顶沿框条
  for (let x = 0; x <= W; x += 2.33) {
    solidVb.block(x - 0.05, 0.82, -0.20, 0.10, 2.38, 0.14, creamIron);
  }
  solidVb.block(-0.22, 3.18, -0.22, W + 0.44, 0.10, 0.18, creamIron);
  for (let z = 0; z <= H; z += 2.2) {
    solidVb.block(-0.20, 0.82, z - 0.05, 0.14, 2.22, 0.10, creamIron);
  }
  solidVb.block(-0.22, 3.04, -0.04, 0.18, 0.10, H + 0.24, creamIron);

  // 沿北墙与西墙内侧补满高密度阶梯育苗花架与盆栽（贴墙 0..0.75 绝不挡走道）
  const flowerCols = [0xff8fb1, 0xffd966, 0x9bd7ff, 0xc996f5, 0xffa45b, 0xfff5e4];
  const leafCols = [0x4c9449, 0x5fae54, 0x73c460, 0x3d7f3e];
  // 北墙内侧双层花苗架
  for (let gx = 0.6; gx < W - 0.8; gx += 1.2) {
    solidVb.block(gx, 0, 0.04, 1.06, 0.68, 0.58, 0x8f623d, { skipBottom: true });
    solidVb.block(gx + 0.08, 0.68, 0.08, 0.90, 0.12, 0.46, 0x4f3828);
    for (let k = 0; k < 3; k++) {
      const px = gx + 0.22 + k * 0.30;
      const lh = 0.28 + ((k + Math.floor(gx)) % 3) * 0.12;
      solidVb.block(px - 0.12, 0.78, 0.16, 0.24, lh, 0.24, leafCols[(k + Math.floor(gx)) % leafCols.length]!);
      solidVb.block(px - 0.06, 0.78 + lh, 0.20, 0.13, 0.13, 0.13, flowerCols[(k * 2 + Math.floor(gx)) % flowerCols.length]!);
    }
  }
  // 西墙内侧阶梯盆栽架
  for (let gz = 1.4; gz < H - 1.2; gz += 1.35) {
    solidVb.block(0.04, 0, gz, 0.62, 0.54, 1.12, 0x8f623d, { skipBottom: true });
    solidVb.block(0.08, 0.54, gz + 0.08, 0.46, 0.10, 0.96, 0x4f3828);
    for (let k = 0; k < 3; k++) {
      const pz = gz + 0.20 + k * 0.32;
      const lh = 0.26 + (k % 2) * 0.16;
      solidVb.block(0.16, 0.64, pz - 0.11, 0.26, lh, 0.24, leafCols[(k + Math.floor(gz)) % leafCols.length]!);
      solidVb.block(0.21, 0.64 + lh, pz - 0.06, 0.14, 0.14, 0.14, flowerCols[(k + Math.floor(gz)) % flowerCols.length]!);
    }
  }
  // 东侧角落添两盆高大陶盆观叶树
  for (const tz of [1.2, H - 1.6]) {
    solidVb.block(W - 0.85, 0, tz, 0.62, 0.52, 0.62, 0xb56945, { skipBottom: true });
    solidVb.block(W - 0.66, 0.52, tz + 0.19, 0.24, 0.55, 0.24, 0x734d30);
    solidVb.block(W - 0.96, 0.95, tz - 0.08, 0.84, 0.68, 0.84, 0x4f994a);
    solidVb.block(W - 0.84, 1.55, tz + 0.04, 0.60, 0.42, 0.60, 0x6ec05c);
  }

  // 南侧矮收边与入口地垫
  const doorX = bp.door.x;
  solidVb.block(0, 0, H, Math.max(0, doorX - 0.15), 0.22, 0.22, ironCol);
  solidVb.block(doorX + 1.15, 0, H, Math.max(0, W - doorX - 1.15), 0.22, 0.22, ironCol);
  solidVb.block(doorX + 0.08, 0.005, H - 0.85, 0.84, 0.036, 0.66, 0x628c52, { skipBottom: true });

  // 轻柔阳光尘埃微粒
  const motes: Array<{ mesh: THREE.Mesh; bx: number; by: number; bz: number; ph: number }> = [];
  const moteMat = new THREE.MeshBasicMaterial({ color: 0xfff8c9, transparent: true, opacity: 0.55 });
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), moteMat);
    const bx = 2.0 + (i * 1.1) % (W - 3.5);
    const by = 1.4 + (i % 3) * 0.55;
    const bz = 1.8 + ((i * 2.1) % (H - 3.5));
    m.position.set(bx, by, bz);
    group.add(m);
    motes.push({ mesh: m, bx, by, bz, ph: i * 0.9 });
  }
  animCallbacks.push((t) => {
    for (const m of motes) {
      m.mesh.position.y = m.by + Math.sin(t * 1.2 + m.ph) * 0.16;
      m.mesh.position.x = m.bx + Math.cos(t * 0.8 + m.ph) * 0.12;
    }
  });

  placeShowcaseItems(group, [
    { id: "tulip", x: 6.1, y: 0.92, z: 4.4, scale: 0.52 },
    { id: "hyacinth", x: 8.1, y: 0.92, z: 4.4, scale: 0.52 },
    { id: "strawberry", x: 7.0, y: 0.92, z: 4.4, scale: 0.48 },
  ]);

  return { handledWalls: true, wallH, animCallbacks };
}

/** 3. 图书馆：补齐西侧二层书架、阅览台灯/书本/地球仪与墙面挂画壁灯 */
function appendLibraryArchitecture(
  bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
): void {
  const W = bp.width;
  const H = bp.height;
  const mezzY = 2.65;
  const woodDark = 0x573a24;
  const woodMid = 0x7b5333;
  const bookColors = [0xa84b3e, 0x3f6b8e, 0xc89a3e, 0x4c7c4e, 0x7a5188];

  // 北向与西向二层木回廊
  solidVb.block(0.05, mezzY, 0.05, W - 0.25, 0.16, 1.55, woodMid);
  solidVb.block(0.05, mezzY, 1.60, 1.48, 0.16, H - 2.30, woodMid);

  // 回廊栏杆
  for (let x = 0.4; x < W - 0.3; x += 0.95) {
    solidVb.block(x, mezzY + 0.16, 1.48, 0.09, 0.68, 0.09, woodDark);
  }
  solidVb.block(1.40, mezzY + 0.84, 1.46, W - 1.65, 0.09, 0.14, woodDark);
  for (let z = 1.8; z < H - 0.8; z += 0.95) {
    solidVb.block(1.40, mezzY + 0.16, z, 0.09, 0.68, 0.09, woodDark);
  }
  solidVb.block(1.38, mezzY + 0.84, 1.48, 0.14, 0.09, H - 2.20, woodDark);

  // 北墙二层藏书架
  for (let x = 1.6; x < W - 1.2; x += 1.4) {
    solidVb.block(x, mezzY + 0.16, 0.08, 1.22, 1.55, 0.42, woodDark);
    for (let b = 0; b < 4; b++) {
      solidVb.block(x + 0.12 + b * 0.26, mezzY + 0.32, 0.46, 0.20, 0.34, 0.06, bookColors[(b + Math.floor(x)) % bookColors.length]!);
      solidVb.block(x + 0.12 + b * 0.26, mezzY + 0.92, 0.46, 0.20, 0.34, 0.06, bookColors[(b + 2) % bookColors.length]!);
    }
  }
  // 西墙二层藏书架（补齐之前空板问题）
  for (let z = 1.9; z < H - 1.8; z += 1.45) {
    solidVb.block(0.08, mezzY + 0.16, z, 0.42, 1.45, 1.22, woodDark);
    for (let b = 0; b < 4; b++) {
      solidVb.block(0.46, mezzY + 0.32, z + 0.12 + b * 0.26, 0.06, 0.34, 0.20, bookColors[(b + Math.floor(z)) % bookColors.length]!);
      solidVb.block(0.46, mezzY + 0.90, z + 0.12 + b * 0.26, 0.06, 0.34, 0.20, bookColors[(b + 3) % bookColors.length]!);
    }
  }

  // 滑动木梯
  const ladX = W * 0.72;
  for (let s = 0; s < 8; s++) {
    solidVb.block(ladX, 0.32 + s * 0.42, 2.02, 0.56, 0.07, 0.08, 0x9b6c41);
  }
  solidVb.block(ladX - 0.05, 0, 1.98, 0.08, 3.6, 0.08, woodDark, { skipBottom: true });
  solidVb.block(ladX + 0.54, 0, 1.98, 0.08, 3.6, 0.08, woodDark, { skipBottom: true });

  // 两张阅览桌上的暖光绿罩阅读台灯
  for (const tx of [3.8, 11.8]) {
    solidVb.box(tx + .40, .82, 8.65, .34, .06, .27, 0xc39449);
    solidVb.block(tx + 0.35, 0.78, 8.6, 0.10, 0.34, 0.10, 0xb88c42);
    solidVb.box(tx + .4, 1.23, 8.65, .55, .18, .32, 0x2f6d4a);
    solidVb.box(tx + .4, 1.35, 8.65, .39, .07, .27, 0x43855a);
    emissiveVb.block(tx + 0.30, 1.04, 8.54, 0.20, 0.09, 0.20, 0xffe89e);
  }

  // 馆长台旁的立式黄铜地球仪与入口盆栽
  solidVb.block(10.35, 0, 3.3, 0.36, 0.75, 0.36, woodDark, { skipBottom: true });
  solidVb.box(10.53, .82, 3.48, .52, .14, .52, 0xc48f45);
  for (let i = -2; i <= 2; i++) {
    const w = .69 - Math.abs(i) ** 2 * .08;
    solidVb.box(10.53, 1.25 + .14 * i, 3.48, w, .14, w, 0x4c8ab8);
    solidVb.box(10.52 + .065 * i, 1.25 + .14 * i, 3.48 + w / 2, .17, .13, .04, 0x87aa58);
  }
  for (const x of [10.15, 10.91]) solidVb.box(x, 1.25, 3.48, .045, .59, .08, 0xc48f45);
  for (const px of [5.8, 10.2]) {
    solidVb.block(px, 0, H - 1.1, 0.48, 0.42, 0.48, 0x9e5f3e, { skipBottom: true });
    solidVb.block(px - 0.06, 0.42, H - 1.16, 0.60, 0.56, 0.60, 0x4f8e4a);
  }

  placeShowcaseItems(group, [
    { id: "strange_seed", x: 9.18, y: 0.82, z: 3.5, scale: 0.48 },
  ]);
}

/** 4. 红砖酒馆：外凸砖石大烟囱 + 飘窗卡座 + 吧台高脚凳 + 墙面飞镖盘/壁灯（去遮挡镜头的门雨棚） */
function appendTavernArchitecture(
  bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
): void {
  const brickA = 0x9b4f3a;
  const brickB = 0x864230;
  const oakDark = 0x4f321e;

  // 北墙壁炉后外凸砖石烟囱（对齐新壁炉位置 x=12..15）
  solidVb.block(11.8, 0, -1.25, 3.4, 3.9, 0.92, brickA, { skipBottom: true });
  solidVb.block(12.35, 3.9, -1.18, 2.3, 1.25, 0.78, brickB);
  solidVb.block(12.15, 5.15, -1.25, 2.7, 0.20, 0.92, 0x6f6c66);

  // 西墙外凸暖光飘窗卡座
  solidVb.block(-1.12, 0, 6.2, 0.80, 0.92, 3.2, brickA, { skipBottom: true });
  solidVb.block(-1.12, 2.75, 6.2, 0.80, 0.30, 3.2, oakDark);
  emissiveVb.block(-1.06, 0.96, 6.45, 0.10, 1.72, 2.7, 0xffd082);
  solidVb.block(-1.10, 1.78, 6.45, 0.14, 0.08, 2.7, oakDark);

  // Stools follow the actual bar, including the expanded six-tile counter.
  for (const seat of tavernBarStools(bp)) {
    solidVb.block(seat.x+.14,0,seat.y+.14,.14,.56,.14,oakDark,{skipBottom:true});
    solidVb.block(seat.x,.56,seat.y,seat.w,.10,seat.h,0x9e4838);
  }

  // 北墙暖光壁灯 + 西北墙飞镖靶与装饰木牌
  for (const lx of [1.8, 10.6]) {
    solidVb.block(lx, 2.15, 0.0, 0.18, 0.32, 0.14, 0x3f434a);
    emissiveVb.block(lx + 0.02, 2.22, 0.08, 0.14, 0.22, 0.14, 0xffd47a);
  }
  // 墙面飞镖靶（西墙靠近南卡座）
  solidVb.block(0.02, 1.65, 9.2, 0.08, 0.72, 0.72, 0x2a2420);
  solidVb.block(0.08, 1.77, 9.32, 0.06, 0.48, 0.48, 0xc94b3e);
  solidVb.block(0.11, 1.91, 9.46, 0.05, 0.20, 0.20, 0xf2e4c2);

  placeShowcaseItems(group, [
    { id: "malt_drink", x: 6.2, y: 0.96, z: 3.5, scale: 0.48 },
    { id: "roast_sea_bream", x: 8.6, y: 0.96, z: 3.5, scale: 0.52 },
    { id: "seafood_chowder", x: 3.4, y: 0.82, z: 7.4, scale: 0.46 },
  ]);
}

/** 5. 瓦特工坊：保留水车+联动齿轮，大幅补齐传动横轴、铜蒸汽管道、工具墙与蓝图工坊细节 */
function appendWatermillArchitecture(
  bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
  animCallbacks: Array<(t: number) => void>,
): void {
  const W = bp.width;
  const woodDark = 0x5c3e26;
  const woodMid = 0x875c38;
  const stoneCol = 0x7f7d76;
  const copper = 0xc27742;
  const iron = 0x4b515c;

  // 1. 保留：西墙外石砌引水渠与旋转大木水车
  solidVb.block(-2.05, -0.45, 1.4, 1.68, 0.85, 6.8, stoneCol, { skipBottom: true });
  const waterMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.14, 6.6),
    new THREE.MeshStandardMaterial({
      color: 0x4ca4cf,
      transparent: true,
      opacity: 0.78,
      roughness: 0.15,
      metalness: 0.1,
    }),
  );
  waterMesh.position.set(-1.22, 0.42, 4.8);
  group.add(waterMesh);

  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(-1.18, 1.75, 4.8);
  const rimMat = new THREE.MeshStandardMaterial({ color: woodMid, roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: iron, roughness: 0.5, metalness: 0.4 });
  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 8, 16), rimMat);
  outerRim.rotation.y = Math.PI * 0.5;
  wheelGroup.add(outerRim);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.85, 0.14), rimMat);
    spoke.rotation.x = ang;
    wheelGroup.add(spoke);
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.10, 0.34), ironMat);
    paddle.position.set(0, Math.cos(ang) * 1.48, Math.sin(ang) * 1.48);
    paddle.rotation.x = ang;
    wheelGroup.add(paddle);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.6, 10), rimMat);
  axle.rotation.z = Math.PI * 0.5;
  axle.position.set(1.15, 0, 0);
  wheelGroup.add(axle);
  group.add(wheelGroup);

  const buildGearMesh = (radius: number, teeth: number, col: number): THREE.Group => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.55, metalness: 0.35 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.18, 14), mat);
    disc.rotation.z = Math.PI * 0.5;
    g.add(disc);
    for (let k = 0; k < teeth; k++) {
      const a = (k / teeth) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.18), mat);
      tooth.position.set(0, Math.cos(a) * (radius + 0.08), Math.sin(a) * (radius + 0.08));
      tooth.rotation.x = a;
      g.add(tooth);
    }
    return g;
  };
  const gearA = buildGearMesh(0.75, 10, 0xb88c46);
  gearA.position.set(0.32, 1.75, 4.8);
  const gearB = buildGearMesh(0.48, 8, 0x6c727d);
  gearB.position.set(0.32, 2.75, 5.75);
  group.add(gearA, gearB);

  // 2. 重做室内机械工坊细节：北墙贯通铜质蒸汽管线 + 压力表盘 + 工具挂板 + 蓝图板
  solidVb.block(0.02, 1.5, 4.65, 0.65, 0.22, 0.30, woodDark);
  // 沿北墙高处贯通的铜管与支架
  solidVb.block(0.4, 2.85, 0.08, W - 1.2, 0.18, 0.18, copper);
  for (let px = 1.5; px < W - 1; px += 3.2) {
    solidVb.block(px, 2.76, 0.02, 0.18, 0.36, 0.28, iron);
  }
  // 蒸汽压力表与红铜立柱罐（西北机械区）
  solidVb.block(0.45, 0, 0.45, 0.85, 2.4, 0.85, copper, { skipBottom: true });
  solidVb.block(0.55, 2.4, 0.55, 0.65, 0.45, 0.65, iron);
  emissiveVb.block(0.72, 1.65, 1.28, 0.32, 0.32, 0.06, 0xfff0c2);

  // 北墙工具挂板（扳手/卡尺/锯子剪影）
  solidVb.block(5.8, 1.55, 0.02, 2.6, 1.05, 0.08, 0x66482e);
  for (let t = 0; t < 5; t++) {
    solidVb.block(6.1 + t * 0.48, 1.72, 0.10, 0.12, 0.68, 0.06, t % 2 === 0 ? 0x9aa4b2 : copper);
  }

  // 东北绘图桌上的蓝图卷轴 + 暖光工作台灯
  solidVb.block(11.3, 0.82, 1.3, 1.9, 0.04, 1.15, 0x2f5f9e);
  solidVb.block(11.5, 0.86, 1.48, 1.4, 0.02, 0.08, 0xd8ecff);
  solidVb.block(11.5, 0.86, 1.82, 1.1, 0.02, 0.08, 0xd8ecff);
  emissiveVb.block(13.3, 1.10, 1.25, 0.24, 0.22, 0.24, 0xffe494);

  // 东侧角落堆叠铜锭/铁锭架
  solidVb.block(14.0, 0, 3.8, 0.85, 1.4, 1.6, woodDark, { skipBottom: true });
  solidVb.block(14.1, 0.55, 4.0, 0.55, 0.22, 0.45, copper);
  solidVb.block(14.1, 0.55, 4.6, 0.55, 0.22, 0.45, 0x9ea5b0);
  solidVb.block(14.1, 1.10, 4.2, 0.55, 0.22, 0.55, 0xe8b948);

  animCallbacks.push((t) => {
    const speed = 0.95;
    wheelGroup.rotation.x = t * speed;
    gearA.rotation.x = t * speed;
    gearB.rotation.x = -t * speed * 1.25;
    waterMesh.position.y = 0.42 + Math.sin(t * 3.5) * 0.02;
  });

  placeShowcaseItems(group, [
    { id: "gear_assembly", x: 7.2, y: 0.92, z: 3.45, scale: 0.55 },
    { id: "pressure_valve", x: 6.1, y: 0.92, z: 3.45, scale: 0.55 },
    { id: "pressurized_copper_bar", x: 2.8, y: 0.92, z: 2.45, scale: 0.5 },
  ]);
}

/** 6. 农舍：外凸石烟囱 + 厨房吊架铜锅 + 独立卧室壁画与台灯（无外缘绿块、无遮镜头门廊） */
function appendFarmhouseArchitecture(
  _bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
): void {
  const oakDark = 0x624227;
  const copper = 0xc87c42;

  // 北墙壁炉后外凸石砌烟囱（对齐新壁炉位置 x=6..9）
  solidVb.block(5.9, 0, -1.20, 3.2, 3.7, 0.88, 0x8b8479, { skipBottom: true });
  solidVb.block(6.4, 3.7, -1.14, 2.2, 1.15, 0.76, 0x777066);
  solidVb.block(6.2, 4.85, -1.20, 2.6, 0.18, 0.88, 0x5c574f);

  // 西北厨房墙面木吊架与铜锅碗碟
  solidVb.block(2.8, 1.65, 0.02, 2.2, 0.12, 0.34, oakDark);
  solidVb.block(3.1, 1.77, 0.08, 0.28, 0.24, 0.24, copper);
  solidVb.block(3.6, 1.77, 0.08, 0.26, 0.28, 0.24, 0xebe3d2);
  solidVb.block(4.2, 1.77, 0.08, 0.30, 0.22, 0.24, 0x5c8c58);

  // 独立东北卧室床头小木柜、暖光床头灯与墙面风景挂画
  solidVb.block(12.15, 0, 1.05, 0.70, 0.58, 0.65, oakDark, { skipBottom: true });
  solidVb.block(12.38, 0.58, 1.28, 0.22, 0.24, 0.22, 0xb88b48);
  emissiveVb.block(12.34, 0.82, 1.24, 0.30, 0.24, 0.30, 0xffe494);
  // 卧室北墙画框
  solidVb.block(11.4, 1.65, 0.02, 1.8, 1.10, 0.08, oakDark);
  solidVb.block(11.52, 1.77, 0.08, 1.56, 0.86, 0.05, 0x7cb0d8);
  solidVb.block(11.52, 1.77, 0.10, 1.56, 0.36, 0.04, 0x6ca358);

  placeShowcaseItems(group, [
    { id: "hearty_feast", x: 3.5, y: 0.82, z: 6.50, scale: 0.56 },
    { id: "bread", x: 4.0, y: 0.96, z: 1.45, scale: 0.45 },
  ]);
}

/** 统一分发 6 间旗舰建筑的异形壳体与所有室内的通用动态层 */
export function buildBespokeShell(
  bp: InteriorBlueprint,
  solidVb: VoxelBuilder,
  emissiveVb: VoxelBuilder,
  group: THREE.Group,
  _rand: () => number,
): BespokeShellResult {
  const animCallbacks: Array<(t: number) => void> = [];

  attachAnimatedFireplaces(bp, group, animCallbacks);

  for (const d of bp.innerDoors ?? []) {
    if (d.y === 0) {
      const archCol = bp.theme === "greenhouse" ? 0x5c765a : bp.theme === "tavern" ? 0x5e3a24 : 0x6b4a2e;
      appendInnerArchway(solidVb, emissiveVb, d.x, 3.2, archCol);
    }
  }

  switch (bp.id) {
    case "in_coast_light":
      return buildLighthouseShell(bp, solidVb, emissiveVb, group, animCallbacks);
    case "in_shop_flower_greenhouse":
      return buildGreenhouseShell(bp, solidVb, emissiveVb, group, animCallbacks);
    case "in_library":
      appendLibraryArchitecture(bp, solidVb, emissiveVb, group);
      return { handledWalls: false, wallH: 4.6, animCallbacks };
    case "in_shop_tavern":
      appendTavernArchitecture(bp, solidVb, emissiveVb, group);
      return { handledWalls: false, wallH: 3.8, animCallbacks };
    case "in_watermill":
      appendWatermillArchitecture(bp, solidVb, emissiveVb, group, animCallbacks);
      return { handledWalls: false, wallH: 3.6, animCallbacks };
    case "house":
      appendFarmhouseArchitecture(bp, solidVb, emissiveVb, group);
      return { handledWalls: false, wallH: 3.6, animCallbacks };
    case "in_shop_general":
      // 麦金百货：烘焙价目黑板、暖光壁灯与柜台/面包桌 3D 烘培展示
      solidVb.block(11.6, 1.55, 0.02, 2.6, 1.05, 0.08, 0x2d3330);
      solidVb.block(11.75, 2.20, 0.10, 1.8, 0.08, 0.03, 0xf2e2b6);
      solidVb.block(11.75, 1.92, 0.10, 1.4, 0.08, 0.03, 0xf2e2b6);
      placeShowcaseItems(group, [
        { id: "bread", x: 6.2, y: 0.96, z: 3.45, scale: 0.48 },
        { id: "salt_croissant", x: 7.5, y: 0.96, z: 3.45, scale: 0.46 },
        { id: "strawberry_tart", x: 13.0, y: 0.865, z: 4.1, scale: 0.50 },
      ]);
      return { handledWalls: false, wallH: 3.5, animCallbacks };
    case "in_shop_flower":
      // 语花花店：柜台陈列，门洞上方装饰由 roomCharacter 处理。
      placeShowcaseItems(group, [
        { id: "flower_bouquet", x: 6.43, y: 0.96, z: 4.45, scale: 0.52 },
        { id: "chamomile_tea", x: 7.55, y: 0.96, z: 4.45, scale: 0.46 },
        { id: "dried_flowers", x: 6.2, y: 0.79, z: 7.45, scale: 0.48 },
      ]);
      return { handledWalls: false, wallH: 3.4, animCallbacks };
    case "in_shop_clinic":
      // 温蒂诊所：北墙医疗十字标牌 + 暖白顶灯
      solidVb.block(7.4, 2.25, 0.02, 1.2, 0.88, 0.08, 0xf2f7f5);
      solidVb.block(7.88, 2.38, 0.10, 0.24, 0.62, 0.04, 0x4ca68a);
      solidVb.block(7.69, 2.57, 0.10, 0.62, 0.24, 0.04, 0x4ca68a);
      placeShowcaseItems(group, [
        { id: "herb_tea", x: 7.26, y: 0.82, z: 3.45, scale: 0.45 },
      ]);
      return { handledWalls: false, wallH: 3.3, animCallbacks };
    case "in_shop_blacksmith":
      // 白石铁艺：外凸锻炉大烟囱 + 北墙兵器挂架 + 柜台矿锭展示
      solidVb.block(1.8, 0, -1.25, 4.4, 3.8, 0.92, 0x6f6c66, { skipBottom: true });
      solidVb.block(2.6, 3.8, -1.16, 2.8, 1.25, 0.78, 0x5d5a55);
      solidVb.block(8.2, 1.65, 0.02, 2.6, 1.0, 0.08, 0x573b24);
      for (let i = 0; i < 4; i++) {
        solidVb.block(8.55 + i * 0.58, 1.78, 0.10, 0.14, 0.74, 0.06, i % 2 === 0 ? 0xa3acb8 : 0xd48b48);
      }
      placeShowcaseItems(group, [
        { id: "gold_bar", x: 9.0, y: 0.96, z: 3.45, scale: 0.48 },
        { id: "pressurized_copper_bar", x: 10.2, y: 0.96, z: 3.45, scale: 0.48 },
      ]);
      return { handledWalls: false, wallH: 3.8, animCallbacks };
    case "in_shop_carpenter":
      // 木木木匠铺：北墙木工工具挂板 + 柜台展示原木与红砖
      solidVb.block(7.2, 1.55, 0.02, 2.8, 1.05, 0.08, 0x765031);
      for (let i = 0; i < 5; i++) {
        solidVb.block(7.45 + i * 0.50, 1.72, 0.10, 0.14, 0.68, 0.06, 0x8e95a0);
      }
      placeShowcaseItems(group, [
        { id: "wood", x: 11.2, y: 0.96, z: 4.45, scale: 0.48 },
        { id: "red_brick", x: 12.6, y: 0.96, z: 4.45, scale: 0.48 },
      ]);
      return { handledWalls: false, wallH: 3.5, animCallbacks };
    case "in_town_hall":
      // 钟楼市政厅：4.2 格挑高 + 镇长席抬高石阶 + 北墙海湾镇徽章挂毯
      solidVb.block(5.4, 0, 1.6, 5.2, 0.12, 2.8, 0xb5ad9e, { skipBottom: true });
      solidVb.block(7.0, 2.1, 0.02, 2.0, 1.65, 0.08, 0x8f3a36);
      solidVb.block(7.25, 2.35, 0.10, 1.5, 1.15, 0.04, 0xe8c468);
      return { handledWalls: false, wallH: 4.2, animCallbacks };
    case "in_house_west_2":
      // 玛茜与海克家：北墙外凸石烟囱 + 航海舵轮壁饰
      solidVb.block(7.2, 0, -1.15, 3.6, 3.6, 0.85, 0x8b8479, { skipBottom: true });
      solidVb.block(7.8, 3.6, -1.08, 2.4, 1.0, 0.72, 0x767066);
      solidVb.block(8.5, 1.85, 0.02, 1.0, 1.0, 0.08, 0x6b4728);
      return { handledWalls: false, wallH: 3.5, animCallbacks };
    case "in_beach_hut":
      // 海滩渔夫小屋：墙面渔网木架 + 桌上海产 3D 展示
      solidVb.block(1.2, 1.55, 0.02, 2.4, 1.1, 0.08, 0x8d6e4c);
      placeShowcaseItems(group, [
        { id: "bait_sea_lure", x: 5.8, y: 0.79, z: 3.9, scale: 0.46 },
        { id: "dried_fish", x: 7.0, y: 0.79, z: 3.9, scale: 0.46 },
      ]);
      return { handledWalls: false, wallH: 3.2, animCallbacks };
    case "in_forest_cabin":
      // 森林巡林员木屋：外凸石烟囱 + 桌上野蘑菇与蕨菜 3D 展示
      solidVb.block(4.8, 0, -1.15, 3.4, 3.5, 0.85, 0x7c7870, { skipBottom: true });
      solidVb.block(5.4, 3.5, -1.08, 2.2, 1.0, 0.72, 0x6b6760);
      placeShowcaseItems(group, [
        { id: "wild_mushroom", x: 5.8, y: 0.79, z: 4.9, scale: 0.46 },
        { id: "wild_fern", x: 7.0, y: 0.79, z: 4.9, scale: 0.46 },
      ]);
      return { handledWalls: false, wallH: 3.4, animCallbacks };
    default:
      return { handledWalls: false, wallH: 3.2, animCallbacks };
  }
}

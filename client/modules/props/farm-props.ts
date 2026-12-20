// ============================================================
// 农场内星露谷风细节道具模块（水井、木栅栏、稻草人、路灯、野花、路标）
// 全部以精细体素拼接，可独立插拔。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";
import type { AtmosphereSystem } from "../../engine/lighting.ts";

function addScarecrow(vb: VoxelBuilder, season: string, sx: number, sz: number, shirt = 0x457b9d) {
  vb.block(sx, 0, sz, 0.18, 1.45, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
  // 横臂
  vb.block(sx - 0.55, 1.0, sz, 1.28, 0.16, 0.16, COMMON_COLORS.timberMid);
  // 蓝色农夫小衫
  vb.block(sx - 0.22, 0.62, sz - 0.12, 0.62, 0.62, 0.42, shirt);
  // 稻草头 + 笑脸感
  vb.block(sx - 0.16, 1.26, sz - 0.14, 0.5, 0.46, 0.46, COMMON_COLORS.straw[0]!);
  // 宽檐草帽
  vb.block(sx - 0.38, 1.72, sz - 0.34, 0.94, 0.12, 0.86, COMMON_COLORS.straw[1]!);
  vb.block(sx - 0.18, 1.84, sz - 0.16, 0.54, 0.26, 0.5, 0x8c5c38);
  const x = sx + 0.09;
  for (const s of [-1, 1]) {
    vb.box(x + s * 0.11, 1.54, sz + 0.33, 0.065, 0.08, 0.035, 0x35281f);
    vb.box(x + s * 0.40, 1.08, sz + 0.08, 0.24, 0.24, 0.28, shirt);
    vb.box(x + s * 0.59, 1.05, sz + 0.08, 0.09, 0.24, 0.22, 0xe6af47);
    vb.box(x + s * 0.18, 1.02, sz + 0.3, 0.08, 0.36, 0.05, 0x294866);
    vb.box(x + s * 0.18, 0.91, sz + 0.33, 0.06, 0.06, 0.04, 0xffd26c);
  }
  vb.box(x, 1.43, sz + 0.36, 0.085, 0.08, 0.10, 0xd8702b);
  vb.box(x, 1.245, sz + 0.09, 0.62, 0.13, 0.50, 0xcd4734);
  vb.box(x + 0.27, 1.13, sz + 0.36, 0.15, 0.22, 0.06, 0xe56833);
  vb.box(x, 1.87, sz + 0.09, 0.58, 0.09, 0.54, 0xc94533);
  if (season === "winter") vb.box(x, 2.13, sz + 0.09, 0.58, 0.08, 0.56, 0xf5fcff);
}

function fenceBuilder(vb: VoxelBuilder, rand: () => number, season: string) {
  return (x1: number, z1: number, x2: number, z2: number) => {
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(z2 - z1));
    for (let i = 0; i <= steps; i++) {
      const px = x1 + ((x2 - x1) * i) / Math.max(1, steps);
      const pz = z1 + ((z2 - z1) * i) / Math.max(1, steps);
      vb.block(px + 0.38, 0, pz + 0.38, 0.22, 0.78, 0.22, pick(COMMON_COLORS.woodFence, rand()), {
        skipBottom: true,
      });
      const x = px + 0.49, z = pz + 0.49;
      vb.box(x, 0.10, z, 0.29, 0.20, 0.29, 0x78675a, { skipBottom: true });
      vb.box(x, 0.81, z, 0.28, 0.08, 0.28, season === "winter" ? 0xf6fbff : 0xc48d54);
      vb.box(x, 0.61, z + 0.115, 0.07, 0.07, 0.04, 0xecbd67);
      if (i < steps) {
        const nx = x1 + ((x2 - x1) * (i + 1)) / Math.max(1, steps);
        const nz = z1 + ((z2 - z1) * (i + 1)) / Math.max(1, steps);
        const minX = Math.min(px, nx) + 0.44;
        const minZ = Math.min(pz, nz) + 0.44;
        const lenX = Math.abs(nx - px) + 0.12;
        const lenZ = Math.abs(nz - pz) + 0.12;
        vb.block(minX, 0.24, minZ, lenX, 0.12, lenZ, COMMON_COLORS.timberMid);
        vb.block(minX, 0.54, minZ, lenX, 0.12, lenZ, COMMON_COLORS.timberLight);
      }
    }
  };
}

export function buildFarmProps(
  season: string,
  atmosphere: AtmosphereSystem,
  northAnnexUnlocked = false,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "module:farm-props";

  const pal = getSeasonPalette(season);
  const rand = seededRand(54321);
  const vb = new VoxelBuilder();
  const lanternGlowVb = new VoxelBuilder();

  // ---------- 1. 留空原静态水井位（改由木木木匠铺建造农田蓄水池后动态出现） ----------
  const wx = 11.2;
  const wz = 21.2;

  // ---------- 2. 经典星露谷稻草人（守卫北田与东田交界处） ----------
  addScarecrow(vb, season, 9.0, 13.0);
  addScarecrow(vb, season, 23.0, 22.0);
  addScarecrow(vb, season, 11.0, 32.0);

  // ---------- 3. 温室旁柴火堆与出货箱旁木桶 ----------
  const fx = 18.4;
  const fz = 18.3;
  for (let row = 0; row < 3; row++) {
    const count = 4 - row;
    for (let i = 0; i < count; i++) {
      vb.block(
        fx + i * 0.32 + row * 0.16,
        row * 0.24,
        fz,
        0.28,
        0.24,
        0.85,
        pick(COMMON_COLORS.woodFence, rand()),
        { skipBottom: row === 0 },
      );
    }
  }
  // 小木桶
  vb.block(33.7, 0, 7.2, 0.68, 0.82, 0.68, COMMON_COLORS.timberMid, { skipBottom: true });
  vb.block(33.66, 0.18, 7.16, 0.76, 0.1, 0.76, COMMON_COLORS.iron);
  vb.block(33.66, 0.58, 7.16, 0.76, 0.1, 0.76, COMMON_COLORS.iron);

  // ---------- 4. 田间矮木栅栏（星露谷韵味） ----------
  const addFenceRow = fenceBuilder(vb, rand, season);

  // 北田南沿，避开畜舍围场和工坊台架。
  addFenceRow(10, 16, 17, 16);
  // 北侧小屋正门在 x=40，北方新田解锁后再让出 x=35..36 通道。
  addFenceRow(northAnnexUnlocked ? 37 : 35, 8, 38, 8);
  addFenceRow(41, 8, 43, 8);
  // 东侧小镇入口木牌坊栅栏
  addFenceRow(44, 11, 48, 11);
  // 南田西侧装饰围栏
  addFenceRow(10, 28, 18, 28);

  // ---------- 5. 东侧“通往小镇”、西侧“通往湖区”、南侧“通往海滩”及解锁后的“北方新田”木路标与拱门 ----------
  const signX = 46.2;
  const signZ = 8.4;
  vb.block(signX, 0, signZ, 0.2, 1.5, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(signX - 0.15, 1.05, signZ - 0.04, 1.15, 0.38, 0.14, COMMON_COLORS.timberLight);
  vb.block(signX + 0.95, 1.12, signZ - 0.04, 0.2, 0.24, 0.14, COMMON_COLORS.timberLight);

  // 东侧小镇通道木拱门（跨 y=8.6 .. 11.4）
  vb.block(48.2, 0, 8.5, 0.28, 2.6, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(48.2, 0, 11.2, 0.28, 2.6, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(48.12, 2.55, 8.3, 0.44, 0.28, 3.4, COMMON_COLORS.timberMid);
  vb.block(48.18, 2.83, 8.6, 0.32, 0.18, 2.8, COMMON_COLORS.roofTrim);

  // 西侧湖区通道木拱门（跨 y=19.5 .. 22.3）与木路标
  vb.block(1.2, 0, 19.4, 0.28, 2.5, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(1.2, 0, 22.2, 0.28, 2.5, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(1.12, 2.45, 19.2, 0.44, 0.26, 3.45, COMMON_COLORS.timberMid);
  vb.block(1.18, 2.71, 19.5, 0.32, 0.16, 2.85, COMMON_COLORS.roofTrim);
  vb.block(3.2, 0, 19.3, 0.2, 1.45, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(2.35, 1.02, 19.26, 1.10, 0.36, 0.14, COMMON_COLORS.timberLight);

  // 南侧海滩通道木拱门（跨 x=23.4 .. 26.2）与木路标
  vb.block(23.4, 0, 38.2, 0.28, 2.5, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(26.2, 0, 38.2, 0.28, 2.5, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(23.2, 2.45, 38.12, 3.45, 0.26, 0.44, COMMON_COLORS.timberMid);
  vb.block(23.5, 2.71, 38.18, 2.85, 0.16, 0.32, COMMON_COLORS.roofTrim);
  vb.block(26.8, 0, 36.4, 0.2, 1.45, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(26.65, 1.02, 36.36, 1.05, 0.36, 0.14, COMMON_COLORS.timberLight);

  // 北方新田解锁后，在北山口架设木拱门与路标
  if (northAnnexUnlocked) {
    vb.block(34.4, 0, 1.2, 0.28, 2.5, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
    vb.block(37.2, 0, 1.2, 0.28, 2.5, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
    vb.block(34.2, 2.45, 1.12, 3.45, 0.26, 0.44, COMMON_COLORS.timberMid);
    vb.block(34.5, 2.71, 1.18, 2.85, 0.16, 0.32, COMMON_COLORS.roofTrim);
    vb.block(37.6, 0, 2.8, 0.2, 1.45, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
    vb.block(37.45, 1.02, 2.76, 1.05, 0.36, 0.14, COMMON_COLORS.timberLight);
  }

  // 池塘西畔休闲石凳（移除重复静态邮箱与占用北田边缘的黄色草捆堆）
  vb.block(33.2, 0, 31.2, 0.48, 0.42, 1.45, COMMON_COLORS.stoneBase[0]!, { skipBottom: true });
  vb.block(33.14, 0.42, 31.12, 0.60, 0.12, 1.60, COMMON_COLORS.timberLight);

  // ---------- 6. 夜间暖光木质路灯（入夜自动亮起，拉满氛围！） ----------
  const lanternSpots: [number, number][] = [
    [15.65, 8.45],
    [34.2, 9.2],
    [20.4, 18.2],
    [20.4, 27.6],
    [34.2, 28.5],
    [43.5, 9.2],
  ];
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0,
    roughness: 0.3,
  });

  for (const [lx, lz] of lanternSpots) {
    // 底座 + 灯柱 + 小屋檐
    vb.block(lx - 0.18, 0, lz - 0.18, 0.36, 0.22, 0.36, COMMON_COLORS.stoneBase[0]!, {
      skipBottom: true,
    });
    vb.block(lx - 0.1, 0.22, lz - 0.1, 0.2, 1.55, 0.2, COMMON_COLORS.timberDark);
    vb.block(lx - 0.26, 1.74, lz - 0.26, 0.52, 0.14, 0.52, COMMON_COLORS.timberDark);
    vb.block(lx - 0.18, 1.88, lz - 0.18, 0.36, 0.14, 0.36, COMMON_COLORS.roofTrim);
    // 暖黄灯芯体素
    lanternGlowVb.block(lx - 0.14, 1.38, lz - 0.14, 0.28, 0.36, 0.28, 0xffe08a);

    // 路灯实时暖光点光源
    const light = new THREE.PointLight(0xffb44d, 0, 9.5, 1.8);
    light.position.set(lx, 1.65, lz);
    group.add(light);
    atmosphere.registerNightTarget({ pointLight: light, baseIntensity: 2.1 });
  }

  atmosphere.registerNightTarget({ emissiveMaterial: lanternMat, baseIntensity: 2.2 });

  // ---------- 7. 草地野花丛与自然小石块 ----------
  const flowerAreas: [number, number, number, number][] = [
    [9, 17, 19, 27],
    [35, 12, 46, 18],
    [32, 26, 46, 28],
    [8, 30, 11, 36],
  ];
  for (const [ax1, az1, ax2, az2] of flowerAreas) {
    for (let i = 0; i < 18; i++) {
      const fx2 = ax1 + rand() * (ax2 - ax1);
      const fz2 = az1 + rand() * (az2 - az1);
      if (Math.hypot(fx2 - wx - 1, fz2 - wz - 1) < 2.2) continue;
      // 绿叶底座 + 彩色小花
      vb.block(fx2, 0, fz2, 0.24, 0.12, 0.24, pal.foliageLight[0]!, { skipBottom: true });
      vb.block(fx2 + 0.04, 0.12, fz2 + 0.04, 0.16, 0.14, 0.16, pick(pal.flower, rand()));
    }
  }

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.9 }));
  group.add(new THREE.Mesh(lanternGlowVb.toGeometry(), lanternMat));

  return group;
}

/**
 * 北方新田（north_annex，40×26 基准 + 支持向北动态无限扩建）专属外围景致模块
 * 严格避让全部可扩建耕作区 x: 4..35, z: (minZ+4)..20，并对齐南侧入口 (20, 24)：
 * - 四周矮木栅栏围挡（北栅栏随 northShift 自动推移，东西两侧栅栏自动向北延长）
 * - 南侧中央入口木牌坊与踏脚石（固定在 x=17..23, z=22）
 * - 东北角开放式农具小棚 + 储水木桶 + 柴火垛（随北界动态推移）
 * - 西北角守田稻草人 + 蓄水木桶（随北界动态推移）
 * - 夜间暖光田间木灯柱（四角 + 入口 + 扩建长边自动补灯）
 * - 北侧与东西两侧四季体素乔木 + 南侧低矮灌木野花（不遮挡南向俯视视野）
 */
export function buildNorthAnnexProps(
  season: string,
  atmosphere: AtmosphereSystem,
  northShift = 0,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "module:north-annex-props";

  const shift = Math.max(0, Math.floor(northShift));
  const minZ = -shift;
  const fenceN = minZ + 2;
  const fenceS = 22;
  const fenceW = 2;
  const fenceE = 37;

  const pal = getSeasonPalette(season);
  const rand = seededRand(82419 + shift * 17);
  const vb = new VoxelBuilder();
  const lanternGlowVb = new VoxelBuilder();

  // ---------- 1. 四周环绕式矮木栅栏（南侧中央 x=17..23 留出入口通道，对齐 (20, 24)） ----------
  const addFenceRow = fenceBuilder(vb, rand, season);

  addFenceRow(fenceW, fenceN, fenceE, fenceN);
  addFenceRow(fenceW, fenceN, fenceW, fenceS);
  addFenceRow(fenceE, fenceN, fenceE, fenceS);
  addFenceRow(fenceW, fenceS, 16, fenceS);
  addFenceRow(23, fenceS, fenceE, fenceS);

  // ---------- 2. 南侧中央入口木牌坊与高地木路标（固定对齐 x=20, z=22..24） ----------
  for (let i = 0; i < 4; i++) {
    const sx = 18.0 + i * 1.15;
    vb.block(sx, 0.01, 22.35, 0.85, 0.08, 0.72, pick(COMMON_COLORS.stoneBase, rand()), {
      skipBottom: true,
    });
    vb.block(sx + 0.12, 0.01, 23.35, 0.78, 0.08, 0.68, pick(COMMON_COLORS.stoneBase, rand()), {
      skipBottom: true,
    });
  }
  vb.block(17.25, 0, 22.25, 0.28, 2.15, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(22.55, 0, 22.25, 0.28, 2.15, 0.28, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(17.10, 2.08, 22.18, 5.88, 0.24, 0.42, COMMON_COLORS.timberMid);
  vb.block(17.40, 2.32, 22.24, 5.28, 0.16, 0.30, COMMON_COLORS.roofTrim);
  vb.block(24.3, 0, 23.1, 0.18, 1.25, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(23.85, 0.86, 23.05, 1.08, 0.36, 0.12, COMMON_COLORS.timberLight);

  // ---------- 3. 东北角开放式农具棚 + 储水木桶 + 柴火垛（随北边界 minZ 动态推移） ----------
  const sx = 31.2;
  const sz = minZ + 0.45;
  vb.block(sx, 0, sz, 3.6, 0.14, 1.55, COMMON_COLORS.timberMid, { skipBottom: true });
  vb.block(sx + 0.08, 0.14, sz + 0.08, 0.22, 1.95, 0.22, COMMON_COLORS.timberDark);
  vb.block(sx + 3.30, 0.14, sz + 0.08, 0.22, 1.95, 0.22, COMMON_COLORS.timberDark);
  vb.block(sx + 0.08, 0.14, sz + 1.26, 0.22, 1.65, 0.22, COMMON_COLORS.timberDark);
  vb.block(sx + 3.30, 0.14, sz + 1.26, 0.22, 1.65, 0.22, COMMON_COLORS.timberDark);
  vb.block(sx + 0.24, 0.14, sz + 0.10, 3.12, 1.75, 0.14, COMMON_COLORS.timberLight);
  vb.block(sx - 0.18, 1.78, sz + 0.96, 3.96, 0.18, 0.78, COMMON_COLORS.roofTrim);
  vb.block(sx - 0.18, 1.96, sz + 0.42, 3.96, 0.18, 0.68, COMMON_COLORS.roofTrim);
  vb.block(sx - 0.18, 2.12, sz - 0.08, 3.96, 0.20, 0.64, COMMON_COLORS.timberDark);
  vb.block(sx + 0.45, 0.14, sz + 0.36, 0.92, 0.62, 0.68, COMMON_COLORS.timberMid);
  vb.block(sx + 0.40, 0.74, sz + 0.32, 1.02, 0.10, 0.76, COMMON_COLORS.timberLight);
  for (const bx of [sx + 1.68, sx + 2.48]) {
    vb.block(bx, 0.14, sz + 0.40, 0.66, 0.80, 0.66, COMMON_COLORS.timberMid);
    vb.block(bx - 0.03, 0.32, sz + 0.37, 0.72, 0.09, 0.72, COMMON_COLORS.iron);
    vb.block(bx - 0.03, 0.68, sz + 0.37, 0.72, 0.09, 0.72, COMMON_COLORS.iron);
    vb.block(bx + 0.06, 0.90, sz + 0.46, 0.54, 0.06, 0.54, 0x5ba8d6);
  }
  for (let row = 0; row < 3; row++) {
    const count = 3 - row;
    for (let i = 0; i < count; i++) {
      vb.block(
        sx - 1.55 + i * 0.32 + row * 0.16,
        row * 0.22,
        sz + 0.35,
        0.28,
        0.22,
        0.82,
        pick(COMMON_COLORS.woodFence, rand()),
        { skipBottom: row === 0 },
      );
    }
  }

  // ---------- 4. 西北角守田稻草人 + 补水木桶（随北边界 minZ 动态推移） ----------
  const scX = 1.15;
  const scZ = minZ + 3.2;
  addScarecrow(vb, season, scX, scZ, 0x5c8a58);
  vb.block(0.95, 0, minZ + 5.2, 0.66, 0.78, 0.66, COMMON_COLORS.timberMid, { skipBottom: true });
  vb.block(0.92, 0.18, minZ + 5.17, 0.72, 0.09, 0.72, COMMON_COLORS.iron);
  vb.block(0.92, 0.54, minZ + 5.17, 0.72, 0.09, 0.72, COMMON_COLORS.iron);

  // ---------- 5. 入夜自动亮起暖光田间木灯柱（四角 + 入口 + 向北扩建长边自动补灯） ----------
  const lanternSpots: [number, number][] = [
    [2.5, fenceN + 0.5],
    [20.0, fenceN + 0.5],
    [37.5, fenceN + 0.5],
    [2.5, fenceS + 0.5],
    [37.5, fenceS + 0.5],
    [16.9, fenceS + 0.5],
    [23.1, fenceS + 0.5],
  ];
  for (let lz = fenceN + 10; lz <= fenceS - 8; lz += 11) {
    lanternSpots.push([2.5, lz], [37.5, lz]);
  }
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0,
    roughness: 0.3,
  });

  for (const [lx, lz] of lanternSpots) {
    vb.block(lx - 0.18, 0, lz - 0.18, 0.36, 0.22, 0.36, COMMON_COLORS.stoneBase[0]!, {
      skipBottom: true,
    });
    vb.block(lx - 0.1, 0.22, lz - 0.1, 0.2, 1.52, 0.2, COMMON_COLORS.timberDark);
    vb.block(lx - 0.26, 1.72, lz - 0.26, 0.52, 0.14, 0.52, COMMON_COLORS.timberDark);
    vb.block(lx - 0.18, 1.86, lz - 0.18, 0.36, 0.14, 0.36, COMMON_COLORS.roofTrim);
    lanternGlowVb.block(lx - 0.14, 1.36, lz - 0.14, 0.28, 0.36, 0.28, 0xffe08a);

    const light = new THREE.PointLight(0xffb44d, 0, 9.2, 1.8);
    light.position.set(lx, 1.62, lz);
    group.add(light);
    atmosphere.registerNightTarget({ pointLight: light, baseIntensity: 2.0 });
  }
  atmosphere.registerNightTarget({ emissiveMaterial: lanternMat, baseIntensity: 2.2 });

  // ---------- 6. 外圈四季体素树（北侧随 minZ 推移，东西两侧随扩建自动向北延续） ----------
  const addBorderTree = (tx: number, tz: number, scale: number) => {
    const trunkH = 1.45 * scale;
    vb.block(tx - 0.22 * scale, 0, tz - 0.22 * scale, 0.44 * scale, trunkH, 0.44 * scale, 0x6b482c, {
      skipBottom: true,
    });
    const c1 = pick(pal.foliageDark, rand());
    const c2 = pick(pal.foliageLight, rand());
    vb.block(
      tx - 0.95 * scale,
      trunkH - 0.15,
      tz - 0.95 * scale,
      1.9 * scale,
      0.85 * scale,
      1.9 * scale,
      c1,
    );
    vb.block(
      tx - 0.72 * scale,
      trunkH + 0.62 * scale,
      tz - 0.72 * scale,
      1.44 * scale,
      0.72 * scale,
      1.44 * scale,
      c2,
    );
    vb.block(
      tx - 0.42 * scale,
      trunkH + 1.24 * scale,
      tz - 0.42 * scale,
      0.84 * scale,
      0.46 * scale,
      0.84 * scale,
      c2,
    );
  };

  // 北排乔木（避开东北角农具棚 x: 29.5..35.5）
  const northTreeXs = [1.0, 6.4, 12.2, 18.0, 23.8, 28.4, 38.8];
  for (let i = 0; i < northTreeXs.length; i++) {
    addBorderTree(northTreeXs[i]!, minZ + 0.95, 0.96 + (i % 2) * 0.12);
  }
  // 东西两侧行道乔木（从北向南每 ~7.5 格自动排布）
  for (let tz = minZ + 8.5; tz <= 18.5; tz += 7.5) {
    addBorderTree(0.95, tz, 0.96 + (Math.abs(Math.round(tz)) % 2) * 0.08);
    addBorderTree(38.9, tz - 1.2, 0.98 + (Math.abs(Math.round(tz)) % 2) * 0.08);
  }

  // ---------- 7. 四周低矮灌木与田埂野花 ----------
  const bushSpots: [number, number][] = [
    [1.0, 22.8],
    [5.6, 24.0],
    [11.4, 24.1],
    [28.2, 24.0],
    [34.4, 24.1],
    [38.9, 22.8],
    [9.2, minZ + 1.0],
    [15.2, minZ + 1.0],
    [21.0, minZ + 1.0],
  ];
  for (let bz = minZ + 5.2; bz <= 19.5; bz += 7.5) {
    bushSpots.push([1.0, bz], [38.9, bz + 1.5]);
  }
  for (const [bx, bz] of bushSpots) {
    vb.block(bx - 0.42, 0, bz - 0.42, 0.84, 0.48, 0.84, pick(pal.foliageDark, rand()), {
      skipBottom: true,
    });
    vb.block(bx - 0.28, 0.42, bz - 0.28, 0.56, 0.30, 0.56, pick(pal.foliageLight, rand()));
    if (rand() > 0.35) {
      vb.block(bx - 0.08, 0.70, bz - 0.08, 0.18, 0.14, 0.18, pick(pal.flower, rand()));
    }
  }

  const sideCount = Math.max(12, Math.round((fenceS - fenceN) * 0.75));
  const flowerStrips: [number, number, number, number, number][] = [
    [2.5, 23.2, 16.4, 25.2, 14],
    [23.8, 23.2, 37.6, 25.2, 14],
    [0.5, fenceN + 0.5, 1.8, fenceS, sideCount],
    [38.0, fenceN + 0.5, 39.4, fenceS, sideCount],
    [2.6, minZ + 0.4, 29.0, minZ + 1.8, 16],
  ];
  for (const [ax1, az1, ax2, az2, cnt] of flowerStrips) {
    for (let i = 0; i < cnt; i++) {
      const fx = ax1 + rand() * (ax2 - ax1);
      const fz = az1 + rand() * (az2 - az1);
      vb.block(fx, 0, fz, 0.22, 0.10, 0.22, pal.foliageLight[0]!, { skipBottom: true });
      vb.block(fx + 0.04, 0.10, fz + 0.04, 0.14, 0.14, 0.14, pick(pal.flower, rand()));
    }
  }

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.9 }));
  group.add(new THREE.Mesh(lanternGlowVb.toGeometry(), lanternMat));

  return group;
}

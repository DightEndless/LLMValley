// ============================================================
// 农场主地形模块（50×40 星露谷草地 + 夯土小路 + 青石板院落）
// 独立可拆分，支持四季自动换色
// ============================================================

import { isFarmPublicRoad } from "../shared/farm-public-road.ts";
import { appendTuft } from "./props/understory.ts";
import { appendVerge } from "./environment/verge.ts";
import * as THREE from "../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../engine/palette.ts";

export interface FieldBound {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 判断某格是否是农场小路（连接农舍、出货箱、三块田、东小镇/西湖区/南海滩出口，以及解锁后的北方新田） */
export function isRoadTile(x: number, y: number, northAnnexUnlocked = false): boolean {
  if (isFarmPublicRoad(x, y)) return true;
  // 农舍门前东西向主路（y: 9..10, x: 19..49 直通东侧小镇出口）
  if ((y === 9 || y === 10) && x >= 19 && x <= 49) return true;
  // 农舍南下主干道（x: 21..22, y: 10..29 串联北田、东田、南田）
  if ((x === 21 || x === 22) && y >= 10 && y <= 29) return true;
  // 通往东田支路（y: 17..18, x: 21..36）
  if ((y === 17 || y === 18) && x >= 21 && x <= 36) return true;
  // 通往水井与西侧湖区出口小径（y: 22..23, x: 13..21；再衔接 y: 20..21, x: 0..14 直通湖区）
  if ((y === 22 || y === 23) && x >= 13 && x <= 21) return true;
  if ((x === 13 || x === 14) && y >= 20 && y <= 23) return true;
  if ((y === 20 || y === 21) && x >= 0 && x <= 14) return true;
  // 通往池塘木栈桥小径（y: 28..29, x: 21..35）
  if ((y === 28 || y === 29) && x >= 21 && x <= 35) return true;
  // 南侧通往海滩出口小路（x: 24..25, y: 29..39）
  if ((x === 24 || x === 25) && y >= 29 && y <= 39) return true;
  // 北方新田解锁后，打通北向垭口土路（x: 35..36, y: 0..9）
  if (northAnnexUnlocked && (x === 35 || x === 36) && y >= 0 && y <= 9) return true;
  return false;
}

/** 判断某格是否在农舍门前青石板小院 */
function isCourtyardTile(x: number, y: number): boolean {
  return x >= 24 && x <= 33 && y >= 8 && y <= 10;
}

/** 判断某格是否在右下角池塘区域内（留给池塘模块挖坑） */
export function isPondArea(x: number, y: number): boolean {
  return x >= 35 && x <= 44 && y >= 29 && y <= 36;
}

export function buildFarmTerrain(
  mapW: number,
  mapH: number,
  fieldBounds: FieldBound[],
  season: string,
  northAnnexUnlocked = false,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "module:terrain";

  const pal = getSeasonPalette(season);
  const rand = seededRand(10086);
  const vb = new VoxelBuilder();

  const inField = (x: number, y: number): boolean =>
    fieldBounds.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);

  // 1. 农场外延草地大底板（低于池塘底面 -0.8，避免遮挡池塘水面）
  vb.block(-26, -1.5, -16, mapW + 52, 0.68, mapH + 42, pal.grass[3]!, { skipBottom: true });
  // 农场四周（50×40 以外）的齐平外围草坪，无缝衔接外围森林
  // 标题全景仅保留 12 格林带，外侧交给湖区与小镇。
  const wings = new VoxelBuilder();
  for (const x of [-12, mapW]) {
    vb.block(x, -0.06, -16, 12, 0.08, mapH + 42, pal.grass[3]!, { topOnly: true });
    wings.block(x < 0 ? -26 : mapW + 12, -0.06, -16, 14, 0.08, mapH + 42, pal.grass[3]!, { topOnly: true });
  }
  const outer = wings.toMesh({ castShadow: false });
  outer.name = "farm:outer-wings";
  group.add(outer);
  vb.block(0, -0.06, -16, mapW, 0.08, 16, pal.grass[3]!, { topOnly: true }); // 北
  vb.block(0, -0.06, mapH, mapW, 0.08, 26, pal.grass[3]!, { topOnly: true }); // 南

  // 1b. 四周 4 格宽有机羽化过渡带（打破 50×40 矩形直线接缝）
  for (let z = -3; z < mapH + 4; z++) {
    for (let dx = 1; dx <= 4; dx++) {
      if (rand() < 0.78 - dx * 0.14) {
        vb.block(-dx, -0.055, z, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
      if (rand() < 0.78 - dx * 0.14) {
        vb.block(mapW - 1 + dx, -0.055, z, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
    }
  }
  for (let x = -2; x < mapW + 2; x++) {
    for (let dz = 1; dz <= 4; dz++) {
      if (rand() < 0.75 - dz * 0.14) {
        vb.block(x, -0.055, mapH - 1 + dz, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
    }
  }
  // 东侧小镇、西侧湖区、南侧海滩（及解锁后的北方新田）出口土路自然延伸至外围（避免边界戛然而止）
  for (let ex = mapW; ex < mapW + 12; ex++) {
    vb.block(ex, -0.05, 9, 1.0, 0.08, 2.0, pick(pal.dirt, rand()), { topOnly: true });
  }
  for (let wx = -12; wx < 0; wx++) {
    vb.block(wx, -0.05, 20, 1.0, 0.08, 2.0, pick(pal.dirt, rand()), { topOnly: true });
  }
  for (let sz = mapH; sz < mapH + 12; sz++) {
    vb.block(24, -0.05, sz, 2.0, 0.08, 1.0, pick(pal.dirt, rand()), { topOnly: true });
  }
  if (northAnnexUnlocked) {
    for (let nz = -12; nz < 0; nz++) {
      vb.block(35, -0.05, nz, 2.0, 0.08, 1.0, pick(pal.dirt, rand()), { topOnly: true });
    }
  }

  // 2. 50×40 逐格精细地表（带柔和微起伏与色彩层次）
  for (let y = 0; y < mapH; y++) {
    for (let x = 0; x < mapW; x++) {
      if (isPondArea(x, y)) continue;

      const r = rand();
      if (isCourtyardTile(x, y)) {
        // 农舍门前青石板小院
        vb.block(x, -0.08, y, 1.0, 0.1, 1.0, pick(pal.dirt, r), { topOnly: true });
        // 拼 2×2 精致石板
        for (let sx = 0; sx < 2; sx++) {
          for (let sz = 0; sz < 2; sz++) {
            vb.block(
              x + sx * 0.5 + 0.04,
              0.02,
              y + sz * 0.5 + 0.04,
              0.42,
              0.06,
              0.42,
              pick(COMMON_COLORS.cobble, rand()),
              { skipBottom: true },
            );
          }
        }
      } else if (isRoadTile(x, y, northAnnexUnlocked)) {
        appendVerge(vb,x,y,season,"path",(u,v)=>u>=0&&v>=0&&u<mapW&&v<mapH&&
          !isRoadTile(u,v,northAnnexUnlocked)&&!isPondArea(u,v)&&!isCourtyardTile(u,v)&&!inField(u,v));
        // 暖黄夯土路 + 错落踏脚石 + 柔和路缘小石子（去掉生硬笔直马路感）
        vb.block(x, -0.06, y, 1.0, 0.08, 1.0, pick(pal.dirt, r), { topOnly: true });
        if (rand() < 0.34) {
          vb.block(
            x + 0.14 + rand() * 0.30,
            0.02,
            y + 0.14 + rand() * 0.30,
            0.34 + rand() * 0.12,
            0.05,
            0.28 + rand() * 0.12,
            pick(COMMON_COLORS.cobble, rand()),
            { skipBottom: true },
          );
        }
        // 路缘贴草侧随机伸出零星碎草簇柔化直边
        if (
          (!isRoadTile(x, y - 1, northAnnexUnlocked) ||
            !isRoadTile(x, y + 1, northAnnexUnlocked) ||
            !isRoadTile(x - 1, y, northAnnexUnlocked) ||
            !isRoadTile(x + 1, y, northAnnexUnlocked)) &&
          rand() < 0.28
        ) {
          vb.block(x + rand() * 0.72, 0.02, y + rand() * 0.72, 0.22, 0.06, 0.22, pick(pal.grass, rand()), {
            skipBottom: true,
          });
        }
      } else if (inField(x, y)) {
        // 规划好的农田区域：略偏清新的浅草地（未开垦时自然融入，又隐约看出区域边界）
        const col = (x + y) % 2 === 0 ? pal.grass[0]! : pal.grass[2]!;
        vb.block(x, -0.06, y, 1.0, 0.08, 1.0, col, { topOnly: true });
      } else {
        // 自然草地（轻微棋盘格 + 有机草丛色差）
        const col = pick(pal.grass, r);
        vb.block(x, -0.06, y, 1.0, 0.08, 1.0, col, { topOnly: true });

        // 零星体素小草簇（增加手工微缩质感）
        if (r > 0.72 && x > 2 && x < mapW - 2 && y > 2 && y < mapH - 2) {
          const tx = x + 0.2 + rand() * 0.5;
          const tz = y + 0.2 + rand() * 0.5;
          const color = pick(pal.grassAccent, rand());
          const inPen = y >= 8 && y < 10 && ((x >= 11 && x < 15) || (x >= 16 && x < 21));
          if (!inPen) appendTuft(vb, tx+.07, tz+.07, color, season);
        }
      }
    }
  }

  // 3. 给三块农田四角打上矮木界桩（经典星露谷田地边界提示，不遮挡视野）
  for (const b of fieldBounds) {
    const corners: [number, number][] = [
      [b.x - 0.15, b.y - 0.15],
      [b.x + b.w - 0.05, b.y - 0.15],
      [b.x - 0.15, b.y + b.h - 0.05],
      [b.x + b.w - 0.05, b.y + b.h - 0.05],
    ];
    for (const [cx, cz] of corners) {
      vb.block(cx, 0, cz, 0.2, 0.42, 0.2, COMMON_COLORS.woodDark[0]!, { skipBottom: true });
      vb.block(cx - 0.02, 0.42, cz - 0.02, 0.24, 0.08, 0.24, COMMON_COLORS.woodFence[0]!);
    }
  }

  const mesh = vb.toMesh({ castShadow: false, receiveShadow: true, roughness: 0.94 });
  group.add(mesh);

  return group;
}

/**
 * 根据北方新田现有地块坐标计算向北动态延伸格数（0 = 1~6 期 40×26 基准；7~9 期 = 9；10~12 期 = 18…）
 */
export function computeAnnexNorthShift(plots: ReadonlyArray<{ map?: string; y: number }>): number {
  let minY = 4;
  for (let i = 0; i < plots.length; i++) {
    const p = plots[i]!;
    if (p.map === "north_annex" && p.y < minY) minY = p.y;
  }
  if (minY >= 4) return 0;
  return Math.ceil((4 - minY) / 9) * 9;
}

/**
 * 北方新田专属干净草地地形（宽固定 40，南界固定 z=26，北界随扩建动态向负 Z 延伸至 -northShift）
 * 不含主农场的青石板小院与东向主干道，仅在南侧入口 (x=19..21, z=22..26) 铺设清爽入口小径
 */
export function buildNorthAnnexTerrain(season: string, northShift = 0): THREE.Group {
  const group = new THREE.Group();
  group.name = "module:north-annex-terrain";

  const mapW = 40;
  const minZ = -Math.max(0, Math.floor(northShift));
  const maxZ = 26;
  const spanZ = maxZ - minZ;

  const pal = getSeasonPalette(season);
  const rand = seededRand(20408 + Math.abs(minZ) * 31);
  const vb = new VoxelBuilder();

  // 1. 外围大底板与四周齐平草坪
  vb.block(-26, -1.5, minZ - 18, mapW + 52, 0.68, spanZ + 44, pal.grass[3]!, { skipBottom: true });
  vb.block(-26, -0.06, minZ - 18, 26, 0.08, spanZ + 44, pal.grass[3]!, { topOnly: true });
  vb.block(mapW, -0.06, minZ - 18, 26, 0.08, spanZ + 44, pal.grass[3]!, { topOnly: true });
  vb.block(0, -0.06, minZ - 18, mapW, 0.08, 18, pal.grass[3]!, { topOnly: true });
  vb.block(0, -0.06, maxZ, mapW, 0.08, 26, pal.grass[3]!, { topOnly: true });

  // 2. 四周 4 格有机羽化边缘
  for (let z = minZ - 3; z < maxZ + 4; z++) {
    for (let dx = 1; dx <= 4; dx++) {
      if (rand() < 0.78 - dx * 0.14) {
        vb.block(-dx, -0.055, z, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
      if (rand() < 0.78 - dx * 0.14) {
        vb.block(mapW - 1 + dx, -0.055, z, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
    }
  }
  for (let x = -2; x < mapW + 2; x++) {
    for (let dz = 1; dz <= 4; dz++) {
      if (rand() < 0.75 - dz * 0.14) {
        vb.block(x, -0.055, maxZ - 1 + dz, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
      if (rand() < 0.75 - dz * 0.14) {
        vb.block(x, -0.055, minZ - dz, 1.0, 0.08, 1.0, pick(pal.grass, rand()), { topOnly: true });
      }
    }
  }

  // 3. 逐格精细地表（x: 0..39, z: minZ..25）
  for (let z = minZ; z < maxZ; z++) {
    for (let x = 0; x < mapW; x++) {
      const r = rand();
      const isSouthEntry = x >= 19 && x <= 21 && z >= 22 && z <= 25;
      const inPlotZone = x >= 4 && x <= 35 && z >= minZ + 4 && z <= 20;

      // Leave every 10x8 deed clear. Channels share the 1-tile paths.
      const cross = (21-z)%9 === 0;
      if (x>=3 && x<=36 && z>=minZ+3 && z<=21 && (cross || x===14 || x===25 || x===3 || x===36)) {
        const water = x===3 || x===25;
        vb.block(x,-.06,z,1,.08,1,water ? 0x70645a : pick(pal.dirt,r),{topOnly:true});
        if(water){
          vb.block(x+.13,.021,z,.74,.015,1,season==="winter"?0xb1deee:0x3babb4);
          for(const dx of [.06,.94])vb.box(x+dx,.052,z+.5,.119,.068,.97,0x938879);
          if(cross){
            for(let k=0;k<5;k++)vb.box(x+.5,.087,z+.1+k*.2,.98,.078,.186,k%2?0xb17944:0xda9e5c);
          }else vb.box(x+.25+r*.42,.04,z+.5,.09,.009,.39,0xb9ffff);
        }else {
          vb.box(x+.32+r*.31,.033,z+.45,.29+r*.25,.023,.26,pick(COMMON_COLORS.cobble,r));
        }
      } else if (isSouthEntry) {
        appendVerge(vb,x,z,season,"path",(u,v)=>v>=22&&(u<19||u>21));
        vb.block(x, -0.06, z, 1.0, 0.08, 1.0, pick(pal.dirt, r), { topOnly: true });
        if (rand() < 0.32) {
          vb.block(
            x + 0.18 + rand() * 0.30,
            0.02,
            z + 0.18 + rand() * 0.30,
            0.32,
            0.05,
            0.28,
            pick(COMMON_COLORS.cobble, rand()),
            { skipBottom: true },
          );
        }
      } else if (inPlotZone) {
        const col = (x + z) % 2 === 0 ? pal.grass[0]! : pal.grass[2]!;
        vb.block(x, -0.06, z, 1.0, 0.08, 1.0, col, { topOnly: true });
      } else {
        vb.block(x, -0.06, z, 1.0, 0.08, 1.0, pick(pal.grass, r), { topOnly: true });
        if (r > 0.78 && x > 1 && x < mapW - 2 && z > minZ + 2 && z < maxZ - 2) {
          appendTuft(vb,x+.27+rand()*.5,z+.27+rand()*.5,pick(pal.grassAccent,rand()),season);
        }
      }
    }
  }

  // 南侧入口小径向外延续 4 格
  for (let ez = maxZ; ez < maxZ + 4; ez++) {
    for (let ex = 19; ex <= 21; ex++) {
      vb.block(ex, -0.055, ez, 1.0, 0.08, 1.0, pick(pal.dirt, rand()), { topOnly: true });
    }
  }

  group.add(vb.toMesh({ castShadow: false, receiveShadow: true, roughness: 0.94 }));
  return group;
}

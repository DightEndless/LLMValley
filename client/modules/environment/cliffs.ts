// ============================================================
// 农场外场景模块 1：北面星露谷式阶梯岩壁 + 小瀑布（独立可拆分）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";
import { appendPineTree, appendBroadleafTree } from "../props/trees.ts";
import { addFalls } from "./water.ts";

export interface CliffModule {
  group: THREE.Group;
  update(elapsedSec: number): void;
}

export function buildNorthCliffs(
  mapW: number,
  season: string,
  northAnnexUnlocked = false,
): CliffModule {
  const group = new THREE.Group();
  group.name = "env:north-cliffs";

  const pal = getSeasonPalette(season);
  const rand = seededRand(9001);
  const vb = new VoxelBuilder();

  // 北侧东西横贯的阶梯岩石峭壁（从 x=-16 延伸到 x=mapW+16，确保全屏无边缘穿帮）
  const waterfallX = 14; // 西北角一处清爽小瀑布

  for (let x = -16; x < mapW + 16; x += 2) {
    // 北方新田解锁后，在 x=34..37 开辟通往新田的北向山口通道
    if (northAnnexUnlocked && x >= 34 && x <= 37) continue;
    const isFall = x >= waterfallX && x <= waterfallX + 2;
    const wave = Math.sin(x * 0.11) * 1.15 + Math.cos(x * 0.23) * 0.55;
    const baseH = isFall ? 4.4 : 4.0 + Math.floor(rand() * 3) * 0.85 + Math.sin(x * 0.15) * 0.45;
    const zFront = isFall ? -0.9 : -1.1 - Math.abs(wave) * 0.75 + (rand() - 0.5) * 0.4;

    // 岩壁前层岩石块（上下两段色差 + 蜿蜒自然轮廓）
    vb.block(x, -0.2, zFront - 4.8, 2.08, baseH, 4.9, pick(COMMON_COLORS.cliffRock, rand()), {
      skipBottom: true,
    });
    // 崖脚散落过渡乱石与苔藓坡脚，柔化崖壁与草地直角接缝
    if (!isFall && rand() < 0.62) {
      const bw = 0.8 + rand() * 0.9;
      const bh = 0.55 + rand() * 0.85;
      vb.block(x + rand() * 0.6, -0.05, zFront - 0.15, bw, bh, 0.9 + rand() * 0.6, pick(COMMON_COLORS.cliffRock, rand()), {
        skipBottom: true,
      });
      if (rand() < 0.5) {
        vb.block(x + 0.1, bh - 0.12, zFront - 0.1, bw * 0.85, 0.18, 0.75, pick(pal.cliffGrass, rand()), {
          skipBottom: true,
        });
      }
    }
    // 突出岩层肌理
    if (!isFall && rand() < 0.65) {
      vb.block(
        x + 0.2,
        0.5 + rand() * 1.5,
        zFront - 0.3,
        1.5,
        1.4,
        0.75,
        pick(COMMON_COLORS.cliffRock, rand()),
      );
    }

    // 崖顶草皮盖层
    if (!isFall) {
      vb.block(x - 0.05, baseH - 0.25, zFront - 4.7, 2.12, 0.55, 4.95, pick(pal.cliffGrass, rand()));
    } else {
      // 瀑布溪口
      vb.block(x, baseH - 0.4, zFront - 4.6, 2.04, 0.42, 4.6, pal.waterSurface);
    }

    // 第二阶更高的后山台地
    const upperH = baseH + 2.4 + rand() * 2.2;
    vb.block(x, -0.2, zFront - 12.0, 2.08, upperH, 7.8, pick(COMMON_COLORS.cliffRock, rand()), {
      skipBottom: true,
    });
    vb.block(x - 0.05, upperH - 0.25, zFront - 12.2, 2.15, 0.6, 8.1, pick(pal.cliffGrass, rand()));

    // 崖顶与后山台地错落种满松树与阔叶树
    if (!isFall && rand() < 0.55) {
      const sc = 0.9 + rand() * 0.45;
      if (rand() < 0.72) {
        appendPineTree(vb, x + 1.0, baseH + 0.25, zFront - 2.3, sc, rand, season);
      } else {
        appendBroadleafTree(vb, x + 1.0, baseH + 0.25, zFront - 2.4, sc * 0.9, rand, season);
      }
    }
    if (rand() < 0.65) {
      const sc = 1.05 + rand() * 0.5;
      appendPineTree(vb, x + 1.0, upperH + 0.3, zFront - 7.8 - rand() * 2.5, sc, rand, season);
    }
  }

  // 瀑布底部的鹅卵石水潭
  vb.block(waterfallX - 0.6, -0.05, -0.9, 5.2, 0.22, 2.4, COMMON_COLORS.stoneBase[0]!, {
    skipBottom: true,
  });

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.92 }));

  return {group,update:addFalls(group,waterfallX+.6,-.28,.22,4.42,season)};
}

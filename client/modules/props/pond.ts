// ============================================================
// 星露谷风农场池塘模块（可独立拆分）
// 位于东南侧空地 (x: 35..44, y: 29..36)，含池岸、动态水波、
// 体素荷叶、粉白莲花、芦苇丛与小木栈桥。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { buildWater } from "../environment/water.ts";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";

export interface PondModule {
  group: THREE.Group;
  update(elapsedSec: number): void;
}

export function buildFarmPond(season: string): PondModule {
  const group = new THREE.Group();
  group.name = "module:pond";

  const pal = getSeasonPalette(season);
  const rand = seededRand(8848);
  const vb = new VoxelBuilder();

  const x0 = 35;
  const z0 = 29;
  const w = 10;
  const d = 8;

  // 1. 池底深水盆地
  vb.block(x0, -0.75, z0, w, 0.25, d, pal.waterDeep, { skipBottom: true });

  // 2. 四周阶梯状鹅卵石与泥土池岸（圆润不规则感）
  for (let gx = x0; gx < x0 + w; gx++) {
    for (let gz = z0; gz < z0 + d; gz++) {
      const edgeX = gx === x0 || gx === x0 + w - 1;
      const edgeZ = gz === z0 || gz === z0 + d - 1;
      const corner =
        (gx === x0 || gx === x0 + w - 1) && (gz === z0 || gz === z0 + d - 1);

      if (corner) {
        // 四角填充自然草地+大石头，让池塘更圆润
        vb.block(gx, -0.5, gz, 1.0, 0.56, 1.0, pal.grass[1]!, { skipBottom: true });
        vb.block(gx + 0.15, 0.05, gz + 0.15, 0.58, 0.34, 0.55, pick(COMMON_COLORS.cobble, rand()), {
          skipBottom: true,
        });
      } else if (edgeX || edgeZ) {
        // 池岸斜坡泥土 + 鹅卵石点缀
        vb.block(gx, -0.55, gz, 1.0, 0.56, 1.0, pick(pal.dirt, rand()), { skipBottom: true });
        if (rand() < 0.6) {
          vb.block(
            gx + 0.15 + rand() * 0.3,
            -0.1,
            gz + 0.15 + rand() * 0.3,
            0.38,
            0.22,
            0.34,
            pick(COMMON_COLORS.cobble, rand()),
            { skipBottom: true },
          );
        }
      }
    }
  }

  // 3. 西岸小木栈桥（正好接上通往池塘的小土路 y=32）
  const pierZ = z0 + 3.0;
  // 木桩
  for (const px of [x0 + 0.3, x0 + 1.4, x0 + 2.5]) {
    vb.block(px, -0.6, pierZ + 0.1, 0.2, 0.85, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
    vb.block(px, -0.6, pierZ + 1.5, 0.2, 0.85, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  }
  // 桥面木板条
  for (let px = x0 - 0.15; px <= x0 + 2.65; px += 0.38) {
    vb.block(px, 0.14, pierZ, 0.32, 0.1, 1.8, pick(COMMON_COLORS.woodFence, rand()));
  }
  // 桥头小拴绳柱
  vb.block(x0 + 2.5, 0.24, pierZ + 0.1, 0.22, 0.45, 0.22, COMMON_COLORS.timberDark);

  // 4. 荷叶与莲花（冬季不画荷叶）
  if (season !== "winter") {
    const pads: [number, number, boolean][] = [
      [x0 + 4.8, z0 + 2.3, true],
      [x0 + 6.4, z0 + 4.9, false],
      [x0 + 7.2, z0 + 2.8, false],
      [x0 + 4.2, z0 + 5.6, true],
      [x0 + 5.6, z0 + 3.4, false],
    ];
    for (const [lx, lz, hasFlower] of pads) {
      vb.block(lx, -.18, lz+.11, .73,.10,.46,0x459645);
      vb.block(lx+.11,-.175,lz,.49,.11,.68,0x62b958);
      vb.block(lx+.12,-.075,lz+.28,.37,.026,.065,0x94d462);
      if (hasFlower) {
        vb.box(lx+.34,.01,lz+.32,.43,.13,.2,0xf491b4);
        vb.box(lx+.34,.026,lz+.32,.2,.16,.41,0xffb7cd);
        vb.box(lx+.34,.107,lz+.32,.25,.09,.25,0xffe4e7);
        vb.box(lx+.34,.159,lz+.32,.11,.063,.11,0xffce52);
      }
    }
  }

  // 5. 池边芦苇丛
  const reeds: [number, number][] = [
    [x0 + 1.3, z0 + 0.9],
    [x0 + 2.1, z0 + 0.7],
    [x0 + 8.3, z0 + 1.2],
    [x0 + 8.5, z0 + 5.8],
    [x0 + 7.7, z0 + 6.4],
    [x0 + 1.5, z0 + 6.2],
  ];
  for (const [rx, rz] of reeds) {
    const h = 0.9 + rand() * 0.5;
    vb.block(rx, -0.15, rz, 0.12, h, 0.12, 0x5c8f3d, { skipBottom: true });
    vb.block(rx + 0.14, -0.15, rz + 0.08, 0.1, h * 0.8, 0.1, 0x6ea34b, { skipBottom: true });
    // 香蒲绒棒
    vb.block(rx - 0.02, h - 0.35, rz - 0.02, 0.16, 0.28, 0.16, 0x6e472b);
  }

  const cells:[number,number][]=[];
  for(let x=x0+1;x<x0+w-1;x++)for(let z=z0+1;z<z0+d-1;z++)cells.push([x,z]);
  const water=buildWater(cells,"pond",season,vb);
  group.add(vb.toMesh({ castShadow:true, receiveShadow:true, roughness:.9 }),water.mesh);
  return {group,update:water.update};
}

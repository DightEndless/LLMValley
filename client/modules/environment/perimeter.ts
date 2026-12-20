// ============================================================
// 农场外场景模块 2：四周有机外围森林边界（去网格化团簇林 + 灌木苔石）
// 填满西、东、南侧镜头视野，东侧为“通往小镇”留出宽敞道路通道
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";
import { appendPineTree, appendBroadleafTree } from "../props/trees.ts";

export function buildPerimeterForest(
  mapW: number,
  mapH: number,
  season: string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "env:perimeter-forest";

  const pal = getSeasonPalette(season);
  const vb = new VoxelBuilder();
  const rand = seededRand(31415);

  const placeTree = (x: number, z: number, scaleBias = 1) => {
    const scale = (0.78 + rand() * 0.58) * scaleBias;
    if (rand() < 0.58) {
      appendPineTree(vb, x, 0, z, scale, rand, season);
    } else {
      appendBroadleafTree(vb, x, 0, z, scale, rand, season);
    }
  };

  const placeUndergrowth = (x: number, z: number) => {
    const s = 0.65 + rand() * 0.55;
    vb.box(x, s * 0.38, z, s * 1.1, s * 0.72, s * 1.0, pick(pal.foliageDark, rand()), { skipBottom: true });
    vb.box(x + 0.14, s * 0.62, z - 0.10, s * 0.74, s * 0.48, s * 0.74, pick(pal.foliageLight, rand()));
    if (rand() < 0.35) {
      vb.box(x - 0.65, 0.22, z + 0.45, 0.62, 0.44, 0.56, pick(COMMON_COLORS.stoneBase, rand()), { skipBottom: true });
    }
  };

  const isExitClearance = (tx: number, tz: number): boolean => {
    // 东侧小镇出口通道（y: 6.8..13.2）
    if (tx >= mapW - 1.5 && tz >= 6.8 && tz <= 13.2) return true;
    // 西侧湖区出口通道（y: 17.5..24.0）
    if (tx <= 1.5 && tz >= 17.5 && tz <= 24.0) return true;
    // 南侧海滩出口通道（x: 21.5..28.5）
    if (tz >= mapH - 1.5 && tx >= 21.5 && tx <= 28.5) return true;
    return false;
  };

  const placeGrove = (cx: number, cz: number, count: number, radius: number, scaleBias = 1) => {
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * radius;
      const tx = cx + Math.cos(ang) * dist;
      const tz = cz + Math.sin(ang) * dist;
      if (isExitClearance(tx, tz)) continue;
      placeTree(tx, tz, scaleBias);
      const ux = tx + (rand() - 0.5) * 2.4;
      const uz = tz + (rand() - 0.5) * 2.4;
      if (rand() < 0.55 && !isExitClearance(ux, uz)) {
        placeUndergrowth(ux, uz);
      }
    }
  };

  // 西侧有机林带（留出通往湖区的土路通道）
  for (let z = 2; z < mapH + 8; z += 5.2) {
    if (z >= 17.5 && z <= 24.0) continue;
    placeGrove(-5.5 - rand() * 5.0, z + (rand() - 0.5) * 2.6, 5, 4.4);
    const uz = z + (rand() - 0.5) * 2.2;
    if (rand() < 0.75 && !isExitClearance(-1.0, uz)) {
      placeUndergrowth(-0.4 - rand() * 1.6, uz);
    }
  }

  // 东侧有机林带（留出通往小镇的土路通道）
  for (let z = 2; z < mapH + 8; z += 5.2) {
    if (z >= 6.5 && z <= 13.2) continue;
    placeGrove(mapW + 5.5 + rand() * 5.0, z + (rand() - 0.5) * 2.6, 5, 4.4);
    const uz = z + (rand() - 0.5) * 2.2;
    if (rand() < 0.75 && !isExitClearance(mapW + 1.0, uz)) {
      placeUndergrowth(mapW + 0.4 + rand() * 1.6, uz);
    }
  }

  // 南侧边界柔和低林与灌木带（留出通往海滩的土路通道）
  for (let x = -4; x < mapW + 6; x += 6.2) {
    if (x >= 21.0 && x <= 29.0) continue;
    placeGrove(x + (rand() - 0.5) * 2.5, mapH + 3.4 + rand() * 3.2, 3, 3.0, 0.92);
    const ux = x + (rand() - 0.5) * 2.8;
    if (rand() < 0.65 && !isExitClearance(ux, mapH + 1.2)) {
      placeUndergrowth(ux, mapH + 0.7 + rand() * 1.6);
    }
  }

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.92 }));
  return group;
}

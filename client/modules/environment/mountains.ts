// ============================================================
// 农场外场景模块 3：层叠远山云雾背景（独立可拆分）
// 借鉴《方寸营造》的远山阶梯体素剪影，与指数雾自然融合，
// 在清晨、夕照与月夜下呈现极佳的纵深画卷感。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand } from "../../engine/voxel-builder.ts";

export function buildDistantMountains(mapW: number, season: string): THREE.Group {
  const group = new THREE.Group();
  group.name = "env:distant-mountains";

  const vb = new VoxelBuilder();
  const rand = seededRand(7788);

  const isWinter = season === "winter";
  const nearCol = isWinter ? 0x7c95a6 : season === "autumn" ? 0x6b7c68 : 0x567d6a;
  const farCol = isWinter ? 0x668094 : 0x4b6e68;
  const snowCol = 0xe8f1f7;

  // 生成阶梯状体素山峰
  const addVoxelPeak = (
    cx: number,
    cz: number,
    baseRadius: number,
    height: number,
    color: number,
    snowCap: boolean,
  ) => {
    const layers = Math.max(5, Math.floor(height / 1.8));
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const w = baseRadius * 2 * (1 - t * 0.85);
      const d = baseRadius * 1.5 * (1 - t * 0.82);
      const h = height / layers + 0.1;
      const ly = i * (height / layers);
      const col = snowCap && t > 0.72 ? snowCol : color;
      vb.box(
        cx + (rand() - 0.5) * 1.2 * (1 - t),
        ly + h * 0.5,
        cz,
        w,
        h,
        d,
        col,
        { skipBottom: i === 0 },
      );
    }
  };

  // 中景山脉（z ≈ -28..-34）
  const nearPeaks: [number, number, number, number][] = [
    [-10, -28, 16, 15],
    [10, -32, 18, 18],
    [32, -30, 17, 16],
    [mapW + 6, -28, 19, 19],
    [mapW + 26, -32, 16, 15],
  ];
  for (const [px, pz, r, h] of nearPeaks) {
    addVoxelPeak(px, pz, r, h, nearCol, isWinter);
  }

  // 远景高耸雪顶群山（z ≈ -52..-62，融在大气雾气里）
  const farPeaks: [number, number, number, number][] = [
    [-22, -54, 24, 28],
    [4, -58, 26, 33],
    [28, -56, 25, 30],
    [54, -58, 28, 35],
    [78, -52, 24, 26],
  ];
  for (const [px, pz, r, h] of farPeaks) {
    addVoxelPeak(px, pz, r, h, farCol, true);
  }

  group.add(vb.toMesh({ castShadow: false, receiveShadow: false, roughness: 1.0 }));
  return group;
}

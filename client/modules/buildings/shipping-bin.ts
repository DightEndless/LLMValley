// ============================================================
// 星露谷经典木质出货箱（Shipping Bin Blueprint）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { COMMON_COLORS } from "../../engine/palette.ts";
import type { BuildingSpec, BuildingBuildContext, BuildingInstance } from "./registry.ts";

export function buildShippingBin(
  spec: BuildingSpec,
  _ctx: BuildingBuildContext,
): BuildingInstance {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();

  const w = Math.max(1.2, spec.w);
  const d = Math.max(1.0, spec.h);

  // 底座四角支撑脚
  vb.block(0.08, 0, 0.08, 0.2, 0.16, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(w - 0.28, 0, 0.08, 0.2, 0.16, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(0.08, 0, d - 0.28, 0.2, 0.16, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });
  vb.block(w - 0.28, 0, d - 0.28, 0.2, 0.16, 0.2, COMMON_COLORS.timberDark, { skipBottom: true });

  // 木箱主体（木板拼缝）
  vb.block(0.06, 0.16, 0.06, w - 0.12, 0.78, d - 0.12, COMMON_COLORS.timberMid);
  vb.block(0.04, 0.24, 0.04, w - 0.08, 0.12, d - 0.08, COMMON_COLORS.timberDark);
  vb.block(0.04, 0.72, 0.04, w - 0.08, 0.12, d - 0.08, COMMON_COLORS.timberDark);

  // 略微倾斜感盖子（阶梯木盖）
  vb.block(0, 0.94, 0, w, 0.18, d, COMMON_COLORS.timberLight);
  vb.block(0.04, 1.1, 0.04, w - 0.08, 0.1, d * 0.65, COMMON_COLORS.timberMid);
  for (let i = 0; i < 6; i++) {
    vb.box((i + .5) * w / 6, 1.21, d * .36, w / 6 - .015, .06, d * .69, i % 2 ? 0xb07948 : 0xc38750);
  }
  for (const x of [.17, w - .17]) {
    vb.box(x, .6, d - .025, .11, .82, .10, 0x425456);
    vb.box(x, 1.24, d * .36, .11, .07, d * .72, 0x425456);
    for (const y of [.30, .83]) vb.box(x, y, d + .038, .07, .07, .04, 0xf2bd54);
  }
  // A stamped golden shipping arrow below the lid; keep the display volume free.
  vb.box(w / 2, .52, d, .72, .43, .085, 0x255e57);
  vb.box(w / 2, .52, d + .055, .48, .075, .045, 0xffdc80);
  for (let i = 0; i < 3; i++)vb.box(w / 2 + .09 + i * .07, .52, d + .063, .073, .28 - i * .09, .045, 0xffdc80);

  // 正面铁锁扣与铁铰链
  vb.block(w * 0.5 - 0.12, 0.76, d - 0.04, 0.24, 0.22, 0.08, COMMON_COLORS.iron);
  vb.block(0.22, 0.9, d - 0.03, 0.14, 0.24, 0.06, COMMON_COLORS.iron);
  vb.block(w - 0.36, 0.9, d - 0.03, 0.14, 0.24, 0.06, COMMON_COLORS.iron);

  group.add(vb.toMesh({ castShadow: true, receiveShadow: true }));
  group.position.set(spec.x, 0, spec.y);

  return { group };
}

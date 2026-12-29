// ============================================================
// 星露谷风精细体素农舍（Farmhouse Blueprint）
// 占格参考：w=6, h=4（以 spec.x, spec.y 为西北角定位）
// 包含：石基、木桁架墙面、阶梯砖红瓦顶、门廊台阶、木门、
//       夜间自发光暖窗、砖砌烟囱、经典红旗邮箱。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { COMMON_COLORS } from "../../engine/palette.ts";
import type { BuildingSpec, BuildingBuildContext, BuildingInstance } from "./registry.ts";

export function buildFarmhouse(
  spec: BuildingSpec,
  ctx: BuildingBuildContext,
): BuildingInstance {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const glowVb = new VoxelBuilder();
  const rand = seededRand(2026);

  const W = spec.w; // 6
  const D = spec.h; // 4
  const u = 0.25; // 微体素基准单元 = 0.25 格（1 格 = 4×4 微体素）

  const houseD = D - 1.0; // 主体进深 3.0 格，前面留 1.0 格做门廊

  // 1. 底部石砌台基（带石块色彩微差）
  for (let gx = 0; gx < W; gx += 0.5) {
    for (let gz = 0; gz < houseD; gz += 0.5) {
      if (gx > 0.2 && gx < W - 0.7 && gz > 0.2 && gz < houseD - 0.7) continue;
      vb.block(gx, 0, gz, 0.5, 0.45, 0.5, pick(COMMON_COLORS.stoneBase, rand()), {
        skipBottom: true,
      });
    }
  }
  vb.block(0.1, 0, 0.1, W - 0.2, 0.45, houseD - 0.2, COMMON_COLORS.stoneBase[1]!, {
    skipBottom: true,
  });

  // 2. 主体奶油色墙面
  const wallY = 0.45;
  const expanded = (spec.level ?? 1) >= 2;
  const wallH = expanded ? 2.78 : 2.35;
  const frost = ctx.season === "winter";
  const brass = 0xf3bf52, cream = 0xffedc7, pine = 0x2d675d, trim = 0x633c30;
  const tile = frost ? 0xe8f2fc : 0xc65436;
  vb.block(0.2, wallY, 0.2, W - 0.4, wallH, houseD - 0.4, COMMON_COLORS.wallCream[0]!);

  // 3. 木质转角立柱与横梁（经典半木结构）
  const beam = 0.26;
  const corners: [number, number][] = [
    [0.14, 0.14],
    [W - 0.14 - beam, 0.14],
    [0.14, houseD - 0.14 - beam],
    [W - 0.14 - beam, houseD - 0.14 - beam],
  ];
  for (const [cx, cz] of corners) {
    vb.block(cx, wallY, cz, beam, wallH + 0.05, beam, COMMON_COLORS.timberDark);
  }
  // 水平腰线木梁 & 檐下横梁
  vb.block(0.14, wallY + wallH - 0.18, 0.14, W - 0.28, 0.2, houseD - 0.28, COMMON_COLORS.timberDark);
  vb.block(0.16, wallY + 0.02, 0.16, W - 0.32, 0.14, houseD - 0.32, COMMON_COLORS.timberMid);

  // 4. 门廊（前凸 1 格木质甲板 + 栏杆 + 两级台阶）
  const porchZ = houseD;
  vb.block(0.25, 0, porchZ, W - 0.5, 0.32, 0.95, COMMON_COLORS.timberMid, { skipBottom: true });
  // 甲板木板缝细节
  for (let px = 0.35; px < W - 0.5; px += 0.45) {
    vb.block(px, 0.32, porchZ + 0.04, 0.36, 0.05, 0.88, COMMON_COLORS.timberLight);
  }
  // 台阶（正对门）
  const doorCx = W * 0.52;
  vb.block(doorCx - 0.65, 0, porchZ + 0.92, 1.3, 0.18, 0.38, COMMON_COLORS.timberLight, {
    skipBottom: true,
  });
  vb.block(doorCx - 0.55, 0.18, porchZ + 0.78, 1.1, 0.15, 0.25, COMMON_COLORS.timberLight, {
    skipBottom: true,
  });

  // 门廊立柱与左右木栏杆
  const postXs = [0.35, doorCx - 0.8, doorCx + 0.8, W - 0.55];
  for (const px of postXs) {
    vb.block(px, 0.35, porchZ + 0.72, 0.2, wallH - .1, 0.2, COMMON_COLORS.timberDark);
    for (const h of [.42, 1.05, wallH + .09]) vb.box(px + .1, h, porchZ + .82, .26, .10, .26, cream);
  }
  // 左侧栏杆
  vb.block(0.42, 0.95, porchZ + 0.76, doorCx - 1.2, 0.12, 0.12, COMMON_COLORS.timberLight);
  for (let rx = 0.75; rx < doorCx - 0.95; rx += 0.35) {
    vb.block(rx, 0.36, porchZ + 0.78, 0.1, 0.6, 0.08, COMMON_COLORS.timberMid);
  }
  // 右侧栏杆
  vb.block(doorCx + 0.88, 0.95, porchZ + 0.76, W - 1.35 - doorCx, 0.12, 0.12, COMMON_COLORS.timberLight);
  for (let rx = doorCx + 1.15; rx < W - 0.65; rx += 0.35) {
    vb.block(rx, 0.36, porchZ + 0.78, 0.1, 0.6, 0.08, COMMON_COLORS.timberMid);
  }
  // 门廊前檐雨棚
  vb.block(0.18, wallY + wallH - 0.25, porchZ - 0.05, W - 0.36, 0.22, 1.15, COMMON_COLORS.roofTrim);
  for (let i = 0; i < 3; i++) {
    vb.block(.08, wallH + .39 + i * .115, porchZ + .74 - i * .36, W - .16, .13, .41,
      frost ? 0xf6faff : i === 1 ? 0xb04832 : tile);
  }
  vb.box(W / 2, wallH + .35, porchZ + 1.12, W - .22, .08, .095, cream);
  for (const side of [-1, 1]) {
    const px = doorCx + side * .79;
    vb.box(px, wallH - .03, porchZ + 1.03, .31, .10, .29, trim);
    glowVb.box(px, wallH - .21, porchZ + 1.03, .21, .29, .21, 0xffdc84);
    vb.box(px, wallH - .39, porchZ + 1.03, .26, .09, .24, brass);
  }

  // 5. 正门（拱顶感木门 + 铜把手）
  const doorW = 0.95;
  const doorH = 1.68;
  const doorX = doorCx - doorW / 2;
  vb.block(doorX - 0.1, wallY, houseD - 0.24, doorW + 0.2, doorH + 0.12, 0.14, COMMON_COLORS.timberDark);
  vb.block(doorX, wallY, houseD - 0.2, doorW, doorH, 0.12, 0x8f5633);
  vb.block(doorX + 0.12, wallY + 0.95, houseD - 0.15, doorW - 0.24, 0.45, 0.06, 0x734224);
  vb.block(doorX + doorW - 0.22, wallY + 0.78, houseD - 0.11, 0.1, 0.14, 0.08, 0xf2c94c);
  vb.box(doorCx, .384, porchZ + .52, 1.06, .036, .55, pine);
  for (const s of [-1, 1]) vb.box(doorCx + s * .43, .408, porchZ + .52, .055, .016, .53, cream);
  for (const s of [-1, 1]) glowVb.box(doorCx + s * .145, 1.62, houseD - .058, .235, .38, .06, 0xffcb66);
  vb.box(doorCx, .94, houseD - .056, .67, .52, .06, 0x764328);

  // 6. 窗户（正面 2 扇大窗 + 左侧 1 扇，夜晚发出暖黄光）
  const addWindow = (wx: number, wy: number, wz: number, ww: number, wh: number, onSide = false) => {
    if (!onSide) {
      for (const s of [-1, 1]) {
        const cx = wx + ww / 2 + s * (ww / 2 + .19);
        vb.box(cx, wy + wh / 2, wz + .05, .20, wh + .06, .13, pine);
        for (let j = 0; j < 4; j++)vb.box(cx, wy + .13 + j * .22, wz + .13, .19, .055, .045, 0x518572);
      }
      // 木窗框 + 窗台花槽
      vb.block(wx - 0.1, wy - 0.1, wz - 0.02, ww + 0.2, wh + 0.2, 0.12, COMMON_COLORS.timberDark);
      vb.block(wx - 0.14, wy - 0.18, wz + 0.04, ww + 0.28, 0.14, 0.22, COMMON_COLORS.timberMid);
      // 窗台小花
      vb.block(wx, wy - 0.05, wz + 0.1, ww, 0.14, 0.20, frost ? 0xf4f8ff : 0x53863b);
      if (!frost) for (let i = 0; i < 5; i++) {
        vb.box(wx + .12 + i * .225, wy + .13 + .04 * (i % 2), wz + .24, .15, .15, .15,
          ctx.season === "autumn" ? (i % 2 ? 0xff9a39 : 0xcf4232) : [0xf37879, 0xffdc64, 0xfff4d6][i % 3]);
      }
      // 发光玻璃体素
      glowVb.block(wx, wy, wz + 0.04, ww, wh, 0.08, COMMON_COLORS.windowNight);
      // 十字窗棂
      vb.block(wx + ww / 2 - 0.05, wy, wz + 0.09, 0.1, wh, 0.05, COMMON_COLORS.timberDark);
      vb.block(wx, wy + wh / 2 - 0.05, wz + 0.09, ww, 0.1, 0.05, COMMON_COLORS.timberDark);
    } else {
      vb.block(wx - 0.06, wy - 0.1, wz - 0.1, 0.12, wh + 0.2, ww + 0.2, COMMON_COLORS.timberDark);
      glowVb.block(wx - 0.08, wy, wz, 0.08, wh, ww, COMMON_COLORS.windowNight);
    }
  };

  addWindow(0.85, wallY + 0.72, houseD - 0.2, 1.15, 0.95);
  addWindow(W - 2.0, wallY + 0.72, houseD - 0.2, 1.15, 0.95);
  addWindow(0.18, wallY + 0.85, houseD * 0.5 - 0.45, 0.9, 0.85, true);

  // 7. 阶梯式精细砖红瓦顶（人字坡屋顶，冬季带薄雪点缀）
  const roofBaseY = wallY + wallH;
  const layers = expanded ? 9 : 7;
  const overhangX = 0.42;
  const overhangZ = 0.35;
  const isWinter = ctx.season === "winter";

  const tileD = 0.42;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const layerD = (houseD + overhangZ * 2) * (1 - t * 0.82);
    const z0 = houseD * 0.5 - layerD * 0.5;
    const ly = roofBaseY + i * u;

    // 两侧山墙封口（严格缩在瓦片内侧与下方，彻底避免与瓦片顶面/侧面共面 Z-fighting）
    const innerD = layerD - tileD * 2 - 0.04;
    if (i < layers - 1 && innerD > 0.08) {
      vb.block(0.22, ly + 0.01, z0 + tileD + 0.02, W - 0.44, u - 0.03, innerD, COMMON_COLORS.wallCream[1]!);
    }

    // 瓦片层（顶部收窄后合并为单条，避免前后两条瓦片共面重叠闪烁）
    const roofStart = -overhangX;
    const roofW = W + overhangX * 2;
    const seg = 0.6;
    const singleStrip = layerD <= tileD * 2 + 0.04;
    for (let rx = roofStart; rx < roofStart + roofW - 0.05; rx += seg) {
      const sw = Math.min(seg, roofStart + roofW - rx);
      const col = isWinter && i >= 3 && rand() > 0.35 ? 0xeef5fa : pick(COMMON_COLORS.roofMain, rand());
      if (singleStrip) {
        vb.block(rx, ly, z0, sw, u, layerD, col);
      } else {
        vb.block(rx, ly, z0, sw, u, tileD, col);
        vb.block(rx, ly, z0 + layerD - tileD, sw, u, tileD, col);
      }
    }
    // 屋脊顶盖（严格置于顶层瓦片正上方且略凸出，零共面重叠）
    if (i === layers - 1) {
      vb.block(
        roofStart - 0.05,
        ly + u,
        houseD * 0.5 - 0.28,
        roofW + 0.1,
        0.24,
        0.56,
        isWinter ? 0xf2f7fa : COMMON_COLORS.roofTrim,
      );
    }
  }

  // The extension gets a full kitchen loft; both gables meet the existing roof pitch.
  const span = expanded ? 2.58 : 1.65, rise = expanded ? 1.29 : .91;
  const y = roofBaseY + .27, z = houseD + (expanded ? .69 : .42), mid = W * .5;
  vb.box(mid, y + rise * .5, z - .65, span, rise, 1.30, cream);
  for (const s of [-1, 1]) {
    vb.box(mid + s * (span / 2 - .07), y + rise * .5, z + .02, .14, rise, .12, trim);
    if (expanded) vb.box(mid + s * .98, y + .62, z + .09, .25, .93, .14, pine);
  }
  vb.box(mid, y + rise * .5, z + .04, span * .63, rise * .88, .13, trim);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    glowVb.box(mid + s * span * .136, y + rise * (.5 + t * .188), z + .13, span * .228, rise * .31, .06, 0xffedac);
  }
  vb.box(mid, y + .025, z + .11, span + .14, .135, .28, trim);
  const steps = expanded ? 6 : 4;
  for (let i = 0; i < steps; i++) {
    const w = span * (1 - i / steps);
    vb.box(mid, y + rise + .084 + i * .17, z - .68, w, .17, 1.36, cream);
    for (const s of [-1, 1]) {
      vb.box(mid + s * w * .5, y + rise + .09 + i * .17, z - .62, span / steps + .06, .18, 1.78, i % 2 && !frost ? 0x9c3829 : tile);
      vb.box(mid + s * w * .5, y + rise + .06 + i * .17, z + .29, span / steps + .04, .14, .095, trim);
    }
  }
  vb.box(mid, y + rise + .09 + steps * .17, z - .64, .53, .18, 1.85, frost ? 0xffffff : 0x8e3a2d);
  vb.box(mid, y + rise + .19, z + .08, .26, .25, .15, brass);
  if (expanded) {
    // Herb box below the new window and scalloped awning edge.
    vb.box(mid, y - .05, z + .25, 1.87, .20, .32, pine);
    for (let i = -4; i <= 4; i++) {
      vb.box(mid + i * .20, y + .09, z + .26, .21, .16, .26, frost ? 0xfbffff : i % 2 ? 0x709b47 : 0x4b7738);
      if (!frost && i % 2) vb.box(mid + i * .20, y + .19, z + .32, .14, .14, .16, i < 0 ? 0xffb946 : 0xed6b6c);
    }
    for (let i = 0; i < 18; i++)vb.box(.31 + i * .317, wallH + .25, porchZ + 1.12, .308, .16, .095, i % 2 ? cream : pine);
  }

  // 8. 砖砌烟囱（位于右侧屋顶）
  const chimX = W - 1.35;
  const chimZ = 0.55;
  const chimTopY = roofBaseY + layers * u + 1.05;
  for (let cy = roofBaseY + 0.2; cy < chimTopY; cy += 0.35) {
    vb.block(chimX, cy, chimZ, 0.78, 0.36, 0.78, pick(COMMON_COLORS.chimneyBrick, rand()));
  }
  vb.block(chimX - 0.08, chimTopY, chimZ - 0.08, 0.94, 0.2, 0.94, COMMON_COLORS.stoneBase[0]!);
  vb.box(chimX + .39, chimTopY + .21, chimZ + .39, .53, .04, .53, 0x3b2a2c);
  for (let i = 0; i < 3; i++)vb.box(chimX + (i % 2 ? .51 : .23), chimTopY - .24 - i * .34, chimZ + .789, .32, .17, .035, 0xb35d40);

  // 门廊栏板、手工铜钉和悬吊花篮，保持门口两侧通道原宽。
  for(const side of [-1,1]){
    const center=side<0?1.34:4.78;
    for(let j=-3;j<=3;j++){
      const x=center+j*.215;
      vb.box(x,.65,porchZ+.81,.195,.46,.083,j%2?0x306555:0x3c7560);
      vb.box(x,.80,porchZ+.866,.035,.035,.033,brass);
    }
    vb.box(center,.44,porchZ+.86,1.57,.074,.075,cream);
    const x=side<0?.9:5.1;
    vb.box(x,wallH+.16,porchZ+.89,.043,.52,.044,trim);
    for(const dx of [-.14,.14]) vb.box(x+dx,wallH-.19,porchZ+.89,.032,.3,.035,brass);
    vb.box(x,wallH-.43,porchZ+.89,.39,.22,.34,0x99533a);
    vb.box(x,wallH-.32,porchZ+.89,.46,.07,.4,0xc2784b);
    for(let i=-2;i<=2;i++){
      const leafX=x+i*.11;
      vb.box(leafX,wallH-.27,porchZ+.98,.117,.18,.22,frost?cream:i%2?0x4a793c:0x739548);
      if(i%2)vb.box(leafX,wallH-.18,porchZ+1.05,.098,.098,.09,frost?0xfffaff:side>0?0xffc852:0xf09a83);
    }
  }
  // 组装主体网格
  const bodyMesh = vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 });
  group.add(bodyMesh);

  // 组装夜间发光窗户网格
  const windowMat = new THREE.MeshStandardMaterial({
    color: COMMON_COLORS.windowDay,
    emissive: new THREE.Color(COMMON_COLORS.windowNight),
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.1,
  });
  const windowMesh = new THREE.Mesh(glowVb.toGeometry(), windowMat);
  group.add(windowMesh);

  // 门前夜间暖光点光源（照亮门廊与小院）
  const porchLight = new THREE.PointLight(0xffb85c, 0, 11, 1.7);
  porchLight.position.set(doorCx, 2.2, porchZ + 1.2);
  group.add(porchLight);

  ctx.atmosphere.registerNightTarget({
    emissiveMaterial: windowMat,
    baseIntensity: 1.85,
  });
  ctx.atmosphere.registerNightTarget({
    pointLight: porchLight,
    baseIntensity: 2.8,
  });

  group.position.set(spec.x, 0, spec.y);

  const chimneyPos = new THREE.Vector3(
    spec.x + chimX + 0.39,
    chimTopY + 0.25,
    spec.y + chimZ + 0.39,
  );

  return { group, chimneyPos };
}

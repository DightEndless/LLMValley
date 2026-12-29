// ============================================================
// 伪 2D（一格厚立体体素牌）吉祥物：深海 小虎鲸 & 暖橘 小螃蟹
// + 3D 体素农具 + 悬浮情绪小标
//
// 严格对齐参考图与原 2D 形象：
// 1. 深海 小虎鲸：钴蓝 (#3b59f6) + 纯白肚皮与豆形眼斑 + 深海蓝描边 (#0e1354)，
//    一格厚伪 2D 立体像素牌，正面带表情差分，背面为纯蓝鲸背。
// 2. 暖橘 小螃蟹（Clawd）：经典红陶色 (#d47551) 10×5 横长方形像素方块 + 两侧小短手 +
//    4 条交替迈步小短腿，一格厚伪 2D 立体像素牌，还原参考图全部表情差分。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { OutlinedVoxelPart } from "./voxel-human.ts";
import type { Appearance, ExpressionId, VoxelStyleId } from "./skeleton.ts";

export interface VoxelMascotRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  /** 虎鲸可动尾鳍与胸鳍 */
  orcaTail?: THREE.Group;
  orcaFin?: THREE.Group;
  /** 螃蟹小短腿两组（走路交替小碎步） */
  legsA?: THREE.Group;
  legsB?: THREE.Group;
  /** 螃蟹左右小短手（均可独立摆动/举手） */
  armL?: THREE.Group;
  armR?: THREE.Group;
  /** 虎鲸是否为左右非对称侧颜（供系统自动镜像朝向） */
  isSideProfile?: boolean;
  toolAnchor: THREE.Group;
  emotionAnchor: THREE.Group;
  totalHeightVoxels: number;
}

// ============================================================
// 1. 深海 小虎鲸（26×18 精确像素阵 · 1 格厚伪 2D 体素牌）
//    忠实还原 assets/characters/orca/front.png 与漫画参考图
// ============================================================

const ORCA_FRONT_GRID: readonly string[] = [
  "..................OO......",
  "..........OOOO...OBBO.....",
  "........OOBBBBO.OBBBBO....",
  ".....OOOOOBBBBO.OBBBBBO.OO",
  "...OOBLLBBBBBBBOOBBBBBBOOB",
  "..OBLLBBBBBBBBBBOBBBBBBBBO",
  ".OBLBBBOOOOBBBBBBBBBBBBBBO",
  ".OBBBBOWWWOBBBBBBBBBBBBBO.",
  "OOBBBBOOWWOBBBBBBBBBBBOO..",
  "OBBBBOBOWWOBBBBBBBBBBO....",
  "OOOOOBBOOOOBBBBBBBBBBO....",
  "OWWWOOBBBBBBBBBBBBBBO.....",
  "OWWOWWOBBBOOBBBBBBWBO.....",
  "OWWWWWWOBOBBOOBBWWWO......",
  ".OWWWWWWWOBBBOOWWWOO......",
  ".OBOWWWWWOBBBOOOO.........",
  "..OOOWWWWOBBO.............",
  "....OOOOOO.OO.............",
];

const ORCA_COLORS: Record<string, number> = {
  O: 0x0e1354, // 深海蓝漫画描边
  B: 0x3b59f6, // 深海 经典钴蓝
  L: 0x5c78ff, // 头顶柔和亮蓝高光
  W: 0xffffff, // 纯白肚皮与眼斑
};

export function createVoxelOrcaRig(app: Appearance): VoxelMascotRig {
  const root = new THREE.Group();
  root.name = "voxel-orca-pseudo2d";

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 2.6;
  root.add(bodyPivot);

  const bodyVb = new VoxelBuilder();
  const tailVb = new VoxelBuilder();
  const finVb = new VoxelBuilder();

  const rows = ORCA_FRONT_GRID.length;
  const cols = ORCA_FRONT_GRID[0]!.length;
  const u = 0.85; // 单像素体素尺寸
  const slabD = 1.05; // 经典一格厚伪 2D 厚度！
  const cxOff = (cols - 1) * 0.5;

  // 尾鳍关节轴心（尾柄连接处 col=17.2, row=6.5）
  const tailPivotX = (17.2 - cxOff) * u;
  const tailPivotY = (rows - 1 - 6.5) * u;

  // 胸鳍关节轴心（鳍根部 col=10.8, row=12.6）
  const finPivotX = (10.8 - cxOff) * u;
  const finPivotY = (rows - 1 - 12.6) * u;

  const isTailPixel = (r: number, c: number): boolean =>
    (c >= 17 && r <= 7) || (c === 16 && r >= 1 && r <= 4);

  const isFinPixel = (r: number, c: number): boolean =>
    (r === 13 && c >= 9 && c <= 12) ||
    (r === 14 && c >= 9 && c <= 13) ||
    (r === 15 && c >= 9 && c <= 13) ||
    (r === 16 && c >= 9 && c <= 12) ||
    (r === 17 && c >= 10 && c <= 12);

  for (let r = 0; r < rows; r++) {
    const line = ORCA_FRONT_GRID[r]!;
    const y = (rows - 1 - r) * u;
    for (let c = 0; c < cols; c++) {
      const ch = line[c]!;
      if (ch === ".") continue;
      const x = (c - cxOff) * u;

      if (isTailPixel(r, c)) {
        const col = ORCA_COLORS[ch] ?? 0x3b59f6;
        tailVb.box(x - tailPivotX, y - tailPivotY, 0, u, u, slabD, col);
        continue;
      }

      if (isFinPixel(r, c)) {
        const col = ORCA_COLORS[ch] ?? 0x3b59f6;
        // 胸鳍单独作为一个前贴层（微凸 +0.12），摆动时露出后面完整白肚皮不穿帮
        finVb.box(x - finPivotX, y - finPivotY, 0.14, u, u, slabD * 0.92, col);
        // 在主体对应位置补齐白肚皮与底部描边，避免胸鳍抬起时留空洞
        if (r <= 15 && c <= 12) {
          bodyVb.box(x, y, 0, u, u, slabD * 0.94, 0xffffff);
        } else if (r === 16 && c <= 11) {
          bodyVb.box(x, y, 0, u, u, slabD * 0.94, 0x0e1354);
        }
        continue;
      }

      // 判断是否为正面五官区域（左眼/白眼斑/嘴部），背面用钴蓝或白肚替代，防止背面透出眼睛
      const isEyeArea = r >= 6 && r <= 10 && c >= 4 && c <= 10;
      const isSmilePixel = r === 12 && c === 3;

      const frontCol = ORCA_COLORS[ch] ?? 0x3b59f6;
      let backCol = frontCol;
      if (isEyeArea) {
        backCol = 0x3b59f6;
      } else if (isSmilePixel) {
        backCol = 0xffffff;
      }

      if (frontCol === backCol) {
        bodyVb.box(x, y, 0, u, u, slabD, frontCol);
      } else {
        // 前半格用正面色，后半格用背面色，总厚度依然严格等于 1 格 (slabD)
        bodyVb.box(x, y, slabD * 0.25, u, u, slabD * 0.5, frontCol);
        bodyVb.box(x, y, -slabD * 0.25, u, u, slabD * 0.5, backCol);
      }
    }
  }

  // 尾柄衔接暗桥（摇尾时不露缝）
  bodyVb.box(tailPivotX + 0.1 * u, tailPivotY, 0, u * 1.4, u * 1.8, slabD * 0.84, 0x3b59f6);

  // 正面表情差分叠加层（微凸 0.06，精准贴合在脸颊/眼位）
  const expr = app.expression;
  const eyeX = (5.2 - cxOff) * u;
  const eyeY = (rows - 1 - 9.0) * u;
  const fz = slabD * 0.5 + 0.08;

  if (expr === "happy") {
    bodyVb.box(eyeX, eyeY, fz - 0.02, u * 1.4, u * 1.4, 0.14, 0x3b59f6);
    bodyVb.box(eyeX, eyeY + u * 0.25, fz + 0.05, u * 1.3, u * 0.45, 0.16, 0x0e1354);
    bodyVb.box(eyeX - u * 0.5, eyeY - u * 0.15, fz + 0.05, u * 0.45, u * 0.55, 0.16, 0x0e1354);
    bodyVb.box(eyeX + u * 0.5, eyeY - u * 0.15, fz + 0.05, u * 0.45, u * 0.55, 0.16, 0x0e1354);
    bodyVb.box(eyeX + u * 0.7, eyeY - u * 1.2, fz + 0.04, u * 1.3, u * 0.7, 0.14, 0xff9eb5);
  } else if (expr === "sleepy") {
    bodyVb.box(eyeX, eyeY, fz - 0.02, u * 1.4, u * 1.4, 0.14, 0x3b59f6);
    bodyVb.box(eyeX, eyeY, fz + 0.05, u * 1.4, u * 0.45, 0.16, 0x0e1354);
  } else if (expr === "sad") {
    bodyVb.box(eyeX - u * 0.1, eyeY - u * 1.0, fz + 0.05, u * 0.65, u * 1.1, 0.16, 0x7ad6ff);
  } else if (expr === "angry") {
    bodyVb.box(eyeX, eyeY + u * 0.85, fz + 0.05, u * 1.45, u * 0.42, 0.16, 0x0e1354);
  } else if (expr === "shy") {
    bodyVb.box(eyeX + u * 0.6, eyeY - u * 1.2, fz + 0.04, u * 1.5, u * 0.8, 0.14, 0xff7b9c);
  } else {
    bodyVb.box(eyeX - u * 0.15, eyeY + u * 0.15, fz + 0.04, u * 0.42, u * 0.42, 0.14, 0xffffff);
  }

  bodyPivot.add(bodyVb.toMesh({ roughness: 0.76, castShadow: true, receiveShadow: true }));

  // 独立可动尾鳍组
  const orcaTail = new THREE.Group();
  orcaTail.position.set(tailPivotX, tailPivotY, 0);
  orcaTail.add(tailVb.toMesh({ roughness: 0.76, castShadow: true, receiveShadow: true }));
  bodyPivot.add(orcaTail);

  // 独立可动胸鳍组
  const orcaFin = new THREE.Group();
  orcaFin.position.set(finPivotX, finPivotY, 0);
  orcaFin.add(finVb.toMesh({ roughness: 0.76, castShadow: true, receiveShadow: true }));
  bodyPivot.add(orcaFin);

  // 意念悬浮工具挂点（浮在小虎鲸嘴前方/侧上方，不挡脸）
  const toolAnchor = new THREE.Group();
  toolAnchor.position.set(-cols * u * 0.5 - 3.6, rows * u * 0.52, 0.4);
  bodyPivot.add(toolAnchor);

  // 头顶情绪符号挂点
  const emotionAnchor = new THREE.Group();
  emotionAnchor.position.set(-2.2, rows * u + 1.4, 0.4);
  bodyPivot.add(emotionAnchor);

  return {
    root,
    bodyPivot,
    orcaTail,
    orcaFin,
    isSideProfile: true,
    toolAnchor,
    emotionAnchor,
    totalHeightVoxels: rows * u + 4.0,
  };
}

// ============================================================
// 2. 暖橘 小螃蟹（Clawd · 1 格厚伪 2D 像素体素牌）
//    严格还原用户提供的 18 表情像素参考图与原 mascots.ts 比例
// ============================================================

export function createVoxelCrabRig(app: Appearance): VoxelMascotRig {
  const root = new THREE.Group();
  root.name = "voxel-crab-pseudo2d";

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const u = 1.25; // 单像素格大小
  const slabD = 1.35; // 经典一格厚伪 2D 厚度！
  const bodyCol = 0xd47551; // 暖橘 标志红陶橘
  const bodyShade = 0xc06341; // 底部微暗一格增加立体感
  const dark = 0x1d1a1a;

  // 1. 主身体：经典 10×5 横长方形像素块（底部在 y = 2*u，脚底在 y = 0）
  const bodyVb = new VoxelBuilder();
  // 主体 10×4.2
  bodyVb.box(0, 4.9 * u, 0, 10 * u, 4.2 * u, slabD, bodyCol);
  // 底部 10×0.8 阴影收边
  bodyVb.box(0, 2.4 * u, 0, 10 * u, 0.8 * u, slabD, bodyShade);

  // 正面像素表情（仅画在正面 +Z，背面保持干净红陶像素背！）
  const fz = slabD * 0.5 + 0.08;
  const eyeY = 5.1 * u;
  const expr = app.expression;

  const px = (gx: number, gy: number, gw: number, gh: number, col: number) => {
    bodyVb.box(gx * u, gy * u, fz, gw * u, gh * u, 0.16, col);
  };

  if (expr === "happy") {
    // ^ ^ 开心笑眼 + 粉红腮红（对应参考图第一行第 2/6 个）
    px(-2.5, 5.45, 1.7, 0.55, dark);
    px(-3.1, 4.95, 0.55, 0.9, dark);
    px(-1.9, 4.95, 0.55, 0.9, dark);
    px(2.5, 5.45, 1.7, 0.55, dark);
    px(1.9, 4.95, 0.55, 0.9, dark);
    px(3.1, 4.95, 0.55, 0.9, dark);
    px(-3.9, 4.2, 1.0, 0.65, 0xf6a3a6);
    px(3.9, 4.2, 1.0, 0.65, 0xf6a3a6);
  } else if (expr === "angry") {
    // > < 紧闭眼（对应参考图第二行第 1/2 个）
    px(-2.6, 5.65, 1.3, 0.52, dark);
    px(-2.0, 5.1, 0.85, 0.55, dark);
    px(-2.6, 4.55, 1.3, 0.52, dark);
    px(2.6, 5.65, 1.3, 0.52, dark);
    px(2.0, 5.1, 0.85, 0.55, dark);
    px(2.6, 4.55, 1.3, 0.52, dark);
  } else if (expr === "sad") {
    // 委屈横眼 + 蓝色像素小泪滴（对应参考图第二行第 4 个）
    px(-2.5, 5.05, 1.5, 0.55, dark);
    px(2.5, 5.05, 1.5, 0.55, dark);
    px(-2.7, 4.2, 0.75, 1.1, 0x72c5ff);
    px(2.7, 4.2, 0.75, 1.1, 0x72c5ff);
  } else if (expr === "sleepy") {
    // - - 困困横线眼（对应参考图第二行第 5 个）
    px(-2.5, 5.0, 1.8, 0.58, dark);
    px(2.5, 5.0, 1.8, 0.58, dark);
  } else if (expr === "shy") {
    // 经典竖条眼 + 害羞大腮红
    px(-2.5, 5.15, 0.85, 1.65, dark);
    px(2.5, 5.15, 0.85, 1.65, dark);
    px(-3.9, 4.15, 1.2, 0.75, 0xf58e98);
    px(3.9, 4.15, 1.2, 0.75, 0xf58e98);
  } else {
    // 经典 暖橘 竖条像素眼（对应参考图第一行第 1 个）
    px(-2.5, 5.2, 0.85, 1.75, dark);
    px(2.5, 5.2, 0.85, 1.75, dark);
  }

  bodyPivot.add(bodyVb.toMesh({ roughness: 0.78, castShadow: true, receiveShadow: true }));

  // 2. 左右小短手（均可独立挥动；开心/干活时右小手高举！）
  const armL = new THREE.Group();
  armL.position.set(-5.0 * u, 4.2 * u, 0);
  const armLVb = new VoxelBuilder();
  armLVb.box(-0.75 * u, 0, 0, 1.5 * u, 1.4 * u, slabD * 0.92, bodyCol);
  armL.add(armLVb.toMesh({ roughness: 0.78, castShadow: true, receiveShadow: true }));
  bodyPivot.add(armL);

  const armR = new THREE.Group();
  armR.position.set(5.0 * u, 4.2 * u, 0);
  const armVb = new VoxelBuilder();
  if (expr === "happy" || expr === "working") {
    armVb.box(0.75 * u, 0.85 * u, 0, 1.5 * u, 3.1 * u, slabD * 0.92, bodyCol);
  } else {
    armVb.box(0.75 * u, 0, 0, 1.5 * u, 1.4 * u, slabD * 0.92, bodyCol);
  }
  armR.add(armVb.toMesh({ roughness: 0.78, castShadow: true, receiveShadow: true }));
  bodyPivot.add(armR);

  // 3. 四条经典短腿（分 A / B 两组交替迈小碎步，脚底严丝合缝踩在 y = 0）
  const legsA = new THREE.Group();
  const legsAVb = new VoxelBuilder();
  legsAVb.box(-3.6 * u, 1.0 * u, 0, 1.0 * u, 2.0 * u, slabD * 0.86, bodyShade);
  legsAVb.box(1.6 * u, 1.0 * u, 0, 1.0 * u, 2.0 * u, slabD * 0.86, bodyCol);
  legsA.add(legsAVb.toMesh({ roughness: 0.8, castShadow: true, receiveShadow: true }));
  bodyPivot.add(legsA);

  const legsB = new THREE.Group();
  const legsBVb = new VoxelBuilder();
  legsBVb.box(-1.6 * u, 1.0 * u, 0, 1.0 * u, 2.0 * u, slabD * 0.86, bodyCol);
  legsBVb.box(3.6 * u, 1.0 * u, 0, 1.0 * u, 2.0 * u, slabD * 0.86, bodyShade);
  legsB.add(legsBVb.toMesh({ roughness: 0.8, castShadow: true, receiveShadow: true }));
  bodyPivot.add(legsB);

  // 意念悬浮工具挂点（浮在身侧右上方，绝不挡本体与气泡）
  const toolAnchor = new THREE.Group();
  toolAnchor.position.set(8.6 * u, 5.4 * u, 0.4);
  bodyPivot.add(toolAnchor);

  // 头顶情绪小标挂点
  const emotionAnchor = new THREE.Group();
  emotionAnchor.position.set(4.5 * u, 8.2 * u, 0.3);
  bodyPivot.add(emotionAnchor);

  return {
    root,
    bodyPivot,
    legsA,
    legsB,
    armL,
    armR,
    toolAnchor,
    emotionAnchor,
    totalHeightVoxels: 11.5 * u,
  };
}

// ============================================================
// 3. 3D 体素农具（开垦锄头 / 浇水水壶 / 播种种子袋 / 收获镰刀）
// ============================================================

export function createVoxelTool(activity: string, style: VoxelStyleId, dynamicLine = false): THREE.Group | null {
  const act = activity.trim();
  if (!act) return null;

  const p = new OutlinedVoxelPart(0.3);
  if(act==="探林"||act==="砍树"){
    p.box(0,3,0,1,9,1,0x895332);
    p.box(0,6.4,0,1.6,2,2.6,0x48576b);
    p.box(0,6.3,2,1.1,2.6,2,0x8296ab);
    p.box(0,6.2,3.35,.8,3.5,1,0xd5e7ec);
    p.box(0,4.7,0,1.2,.8,1.2,0xe2a452);
  } else if (act.includes("开垦") || act.includes("耕") || act.includes("锄")) {
    // 木柄小锄头
    p.box(0, 4.5, 0, 1.0, 12.0, 1.0, 0x8f5b38);
    p.box(0, 10.2, 1.6, 2.8, 1.4, 3.8, 0x9aa4b2);
    p.box(0, 9.2, 3.1, 2.8, 1.4, 1.0, 0x7c8694);
  } else if (act.includes("浇水") || act.includes("水")) {
    // 蓝色铁皮小水壶
    p.box(0, 1.6, 0.8, 3.6, 3.4, 3.6, 0x4c9ad8);
    p.box(0, 3.5, 0.8, 2.4, 0.8, 2.4, 0x3b7eb5);
    // 壶嘴 + 莲蓬头
    p.box(0, 2.0, 3.4, 1.0, 1.0, 2.6, 0x4c9ad8);
    p.box(0, 2.4, 4.8, 1.8, 1.8, 1.0, 0xf2c94c);
    // 提手
    p.box(0, 2.2, -1.4, 0.9, 2.6, 1.0, 0x3b7eb5);
  } else if (act.includes("播种") || act.includes("种")) {
    // 麻布种子袋
    p.box(0, 1.4, 0.6, 3.4, 3.8, 2.6, 0xd8b478);
    p.box(0, 3.6, 0.6, 2.0, 1.0, 1.8, 0xb68d52);
    p.box(0, 1.5, 2.0, 1.4, 1.4, 0.3, 0x67b357, false);
  } else if (act.includes("收获") || act.includes("割") || act.includes("采收")) {
    // 弯月小镰刀
    p.box(0, 2.2, 0, 1.0, 6.0, 1.0, 0x8f5b38);
    p.box(0, 5.4, 1.4, 0.7, 1.2, 3.6, 0xcbd5e1);
    p.box(0, 4.2, 3.2, 0.7, 2.6, 1.2, 0xb0bccb);
  } else if (act.includes("钓鱼") || act.includes("钓") || act.toLowerCase().includes("fish")) {
    // 海滩/湖畔 3D 体素钓鱼竿（木握柄 + 修长竹竿 + 细钓线 + 红白浮漂）
    p.box(0, 1.4, 0, 1.0, 3.2, 1.0, 0x7a4c2a);
    p.box(0, 2.8, 0.8, 1.1, 1.1, 1.1, 0x4b5563); // 绕线轮
    p.box(0, 6.8, 0.2, 0.65, 8.8, 0.65, 0xc99c55);
    p.box(0, 11.4, 0.6, 0.45, 2.2, 0.45, 0xdcb46c);
    // 静态图鉴保留钓线，实机在竿梢另挂垂直收放的线组。
    if (dynamicLine) return p.toGroup(style);
    p.box(0, 8.2, 2.6, 0.22, 6.4, 0.22, 0xe8f1f8, false);
    p.box(0, 4.8, 2.6, 0.9, 0.7, 0.9, 0xe63946, false);
    p.box(0, 4.1, 2.6, 0.9, 0.6, 0.9, 0xfafcff, false);
  } else if (act.includes("挖矿") || act.includes("采矿") || act.includes("镐") || act.toLowerCase().includes("mine")) {
    // 山区 3D 体素铁镐（长木柄 + 双头弧形钢镐头）
    p.box(0, 3.2, 0, 1.0, 9.2, 1.0, 0x8f5b38);
    p.box(0, 7.6, 0, 1.5, 1.5, 4.6, 0x64748b);
    p.box(0, 6.7, 2.6, 1.2, 1.3, 1.6, 0x94a3b8);
    p.box(0, 6.7, -2.6, 1.2, 1.3, 1.6, 0x94a3b8);
  } else if (act.includes("采集") || act.includes("摘") || act.toLowerCase().includes("forage")) {
    // 森林 3D 体素小采集篮（编织木篮 + 提手 + 野果与药草）
    p.box(0, 1.0, 0.8, 3.6, 2.4, 3.0, 0xb8864c);
    p.box(0, 2.2, 0.8, 3.8, 0.5, 3.2, 0x966734);
    p.box(0, 3.6, 0.8, 0.6, 2.4, 3.0, 0x8a5d2e);
    p.box(-0.7, 2.6, 0.6, 1.1, 0.9, 1.1, 0xe63946, false);
    p.box(0.7, 2.6, 1.0, 1.2, 1.0, 1.1, 0x52a847, false);
  } else {
    return null;
  }

  return p.toGroup(style);
}

// ============================================================
// 4. 头顶悬浮像素情绪符号（? / 💢 四瓣怒筋 / zZ 困困 / ♥）
//    直接采用清晰像素块（不加厚描边壳），保证细小笔画绝不糊成一团
// ============================================================

export function createVoxelEmotionMark(
  expr: ExpressionId,
  _style: VoxelStyleId,
): THREE.Group | null {
  const vb = new VoxelBuilder();
  const d = 0.65;

  if (expr === "question") {
    const col = 0xffcf48;
    const s = 0.72;
    // 清晰问号 ?
    vb.box(0, 4.2 * s, 0, 2.8 * s, 0.9 * s, d, col);
    vb.box(-1.0 * s, 3.5 * s, 0, 0.9 * s, 0.9 * s, d, col);
    vb.box(1.0 * s, 3.2 * s, 0, 0.9 * s, 1.5 * s, d, col);
    vb.box(0.2 * s, 2.2 * s, 0, 1.5 * s, 0.9 * s, d, col);
    vb.box(0, 1.4 * s, 0, 0.9 * s, 0.9 * s, d, col);
    vb.box(0, 0.1 * s, 0, 0.95 * s, 0.95 * s, d, col);
  } else if (expr === "angry") {
    // 标准漫画四瓣井字怒筋 💢（中间留出清晰十字空隙，绝不糊成圆！）
    const col = 0xe83b3b;
    const s = 0.62;
    // 左上角 ┘
    vb.box(-1.6 * s, 2.4 * s, 0, 1.5 * s, 0.75 * s, d, col);
    vb.box(-1.2 * s, 3.2 * s, 0, 0.75 * s, 1.5 * s, d, col);
    // 右上角 └
    vb.box(1.6 * s, 2.4 * s, 0, 1.5 * s, 0.75 * s, d, col);
    vb.box(1.2 * s, 3.2 * s, 0, 0.75 * s, 1.5 * s, d, col);
    // 左下角 ┐
    vb.box(-1.6 * s, 0.8 * s, 0, 1.5 * s, 0.75 * s, d, col);
    vb.box(-1.2 * s, 0.0 * s, 0, 0.75 * s, 1.5 * s, d, col);
    // 右下角 ┌
    vb.box(1.6 * s, 0.8 * s, 0, 1.5 * s, 0.75 * s, d, col);
    vb.box(1.2 * s, 0.0 * s, 0, 0.75 * s, 1.5 * s, d, col);
  } else if (expr === "sleepy") {
    // 清晰斜杠像素 Z + 右上方小 z（绝不再像字母 I！）
    const col = 0x72beff;
    const drawZ = (ox: number, oy: number, s: number) => {
      // 顶横
      vb.box(ox, oy + 3.0 * s, 0, 3.2 * s, 0.8 * s, d, col);
      // 右上 -> 中 -> 左下 对角斜杠
      vb.box(ox + 0.85 * s, oy + 2.2 * s, 0, 0.95 * s, 0.85 * s, d, col);
      vb.box(ox, oy + 1.5 * s, 0, 0.95 * s, 0.85 * s, d, col);
      vb.box(ox - 0.85 * s, oy + 0.8 * s, 0, 0.95 * s, 0.85 * s, d, col);
      // 底横
      vb.box(ox, oy, 0, 3.2 * s, 0.8 * s, d, col);
    };
    drawZ(-0.6, 0.2, 0.68);
    drawZ(1.9, 2.5, 0.48);
  } else if (expr === "sad") {
    // 哭哭小乌云 + 像素小雨滴（人形 / 虎鲸 / 螃蟹通用！）
    const s = 0.72;
    vb.box(0, 2.5 * s, 0, 4.4 * s, 1.45 * s, d, 0xd8e0ec);
    vb.box(-0.2 * s, 3.55 * s, 0, 2.7 * s, 1.0 * s, d, 0xe9eef6);
    vb.box(-1.1 * s, 1.15 * s, 0.08, 0.52 * s, 0.78 * s, d * 0.7, 0x6dc2ff);
    vb.box(0.25 * s, 0.55 * s, 0.08, 0.52 * s, 0.78 * s, d * 0.7, 0x6dc2ff);
    vb.box(1.35 * s, 1.25 * s, 0.08, 0.52 * s, 0.78 * s, d * 0.7, 0x6dc2ff);
  } else if (expr === "shy") {
    // 像素小爱心 ♥
    const col = 0xff6b93;
    const s = 0.65;
    vb.box(-1.0 * s, 2.4 * s, 0, 1.4 * s, 1.3 * s, d, col);
    vb.box(1.0 * s, 2.4 * s, 0, 1.4 * s, 1.3 * s, d, col);
    vb.box(0, 1.4 * s, 0, 3.2 * s, 1.2 * s, d, col);
    vb.box(0, 0.5 * s, 0, 1.8 * s, 0.9 * s, d, col);
    vb.box(0, -0.2 * s, 0, 0.9 * s, 0.7 * s, d, col);
  } else {
    return null;
  }

  const g = new THREE.Group();
  g.add(vb.toMesh({ roughness: 0.5, castShadow: false, receiveShadow: false }));
  return g;
}

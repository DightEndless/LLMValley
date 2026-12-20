// ============================================================
// 海湾镇 18 位 NPC 专属 3D 体素服装 / 头饰 / 配饰 / 道具库
//
// 规范：
// - 所有新增部件统一使用 `npc_` 前缀，与玩家默认衣柜隔离
// - 严格遵守 LAYER_PAD 分层（BASE_CLOTH=0.56, OUTER=0.90, 过腰下摆外扩 tailPad=OUTER+0.55）
// - 主体结构方块 outlined=true，贴面微细节（扣子/胸针/链条/发光条/镜片）outlined=false 且沿法线外凸 0.06~0.16
// - 肩部组件顶面严禁落在 y=0（中心抬高至 y=-0.58，顶面落在 y=+0.20 左右防 Z-fighting）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import {
  LAYER_PAD,
  OutlinedVoxelPart,
  hexFromCss,
  shadeHex,
} from "./voxel-human.ts";
import { slotHas, type Appearance, type VoxelStyleId } from "./skeleton.ts";
import type {
  HeadMetrics,
  TorsoMetrics,
  LimbMetrics,
} from "./voxel-wardrobe.ts";

// ============================================================
// 1. 头饰 / 帽子（headwear）+ 面部配饰（faceAcc）
// ============================================================

export function addNpcHeadwearAndFaceAcc(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: HeadMetrics,
): void {
  const hw = app.outfit.headwear;
  const face = app.outfit.faceAcc;

  // --- [npc_01 金斯利] 侧分梳理短发顶层（减少方形头盔感） ---
  if (slotHas(hw, "npc_kingsley_hair")) {
    const hair = hexFromCss(app.outfit.hairColor, 0x69442a);
    const hairHi = shadeHex(hair, 1.16);
    const hairDk = shadeHex(hair, 0.84);
    part.box(1.15, m.topY + 1.05, 0.35, m.hw * 0.62, 0.92, m.hd * 0.78, hair);
    part.box(-2.85, m.topY + 0.72, 0.25, m.hw * 0.28, 0.62, m.hd * 0.70, hairDk);
    part.box(1.85, m.topY + 1.48, 0.75, 3.2, 0.42, 2.2, hairHi, false);
  }

  // --- [npc_03 托比] 浅栗色活泼翘发梢 + 左脸颊小创可贴 ---
  if (slotHas(hw, "npc_toby_hair_tuft")) {
    const hair = hexFromCss(app.outfit.hairColor, 0xa8663a);
    const hairHi = shadeHex(hair, 1.16);
    part.box(-0.6, m.topY + 1.12, 0.25, 1.15, 1.35, 0.95, hair);
    part.box(-1.35, m.topY + 1.88, 0.20, 1.35, 0.78, 0.82, hairHi);
    part.box(2.6, m.topY + 0.98, -0.3, 1.45, 0.92, 1.15, hair);
  }
  if (slotHas(face, "npc_toby_bandaid")) {
    // 严格位于角色左脸颊（-X 眼下偏外），不再放鼻梁中央
    const bx = -m.eyeX - 0.55;
    const by = m.eyeY - 1.45;
    const bz = m.fz + 0.14;
    part.box(bx, by, bz, 1.55, 0.58, 0.16, 0xf7e3cf, false);
    part.box(bx, by, bz + 0.06, 0.54, 0.44, 0.12, 0xe8c7a9, false);
  }

  // --- [npc_01 金斯利] 半框金丝算账眼镜（中间镂空不遮瞳孔！） ---
  if (slotHas(face, "npc_half_gold_glasses")) {
    const gold = 0xe8c468;
    const goldDark = 0xc49c3f;
    const zFrame = m.fz + 0.16;
    const yEye = m.eyeY;
    // 半框金丝：仅上沿细金横梁 + 外侧半框 + 内侧小托脚 + 鼻梁金桥（中间完全镂空露眼睛）
    part.box(-m.eyeX, yEye + 0.78, zFrame, 2.55, 0.24, 0.20, gold, false);
    part.box(m.eyeX, yEye + 0.78, zFrame, 2.55, 0.24, 0.20, gold, false);
    part.box(0, yEye + 0.56, zFrame, 1.30, 0.22, 0.18, gold, false);
    // 外侧细竖框（向下包到眼眶中下部）
    part.box(-m.eyeX - 1.20, yEye + 0.14, zFrame, 0.22, 1.35, 0.20, gold, false);
    part.box(m.eyeX + 1.20, yEye + 0.14, zFrame, 0.22, 1.35, 0.20, gold, false);
    // 内侧鼻托小段
    part.box(-m.eyeX + 1.15, yEye + 0.42, zFrame, 0.20, 0.62, 0.18, goldDark, false);
    part.box(m.eyeX - 1.15, yEye + 0.42, zFrame, 0.20, 0.62, 0.18, goldDark, false);
    // 两侧细镜腿
    part.box(-m.hw * 0.5 - 0.14, yEye + 0.56, m.hd * 0.18, 0.20, 0.24, m.hd * 0.65, gold, false);
    part.box(m.hw * 0.5 + 0.14, yEye + 0.56, m.hd * 0.18, 0.20, 0.24, m.hd * 0.65, gold, false);
  }

  // --- [npc_02 麦琪 · 形态A] 奶油白红白格纹滚边烘焙软帽（阶梯蓬松隆起） ---
  if (slotHas(hw, "npc_baker_beret")) {
    const cream = 0xfffcf4;
    const creamShade = 0xefe5d4;
    const redTrim = 0xc94943;
    // 贴合帽箍
    part.box(0, m.topY + 0.88, -0.08, m.hw + 2.3, 0.96, m.hd + 2.3, creamShade);
    // 红白交替格纹滚边（绕前/后/左/右一圈，告别单一红横线）
    const frontZ = m.hd * 0.5 + 1.22;
    const segW = (m.hw + 2.2) / 7;
    for (let i = 0; i < 7; i++) {
      const sx = -(m.hw + 2.2) * 0.5 + (i + 0.5) * segW;
      const col = i % 2 === 0 ? redTrim : cream;
      part.box(sx, m.topY + 0.86, frontZ, segW + 0.04, 0.64, 0.24, col, false);
      part.box(sx, m.topY + 0.86, -frontZ - 0.08, segW + 0.04, 0.64, 0.24, col, false);
    }
    const sideX = m.hw * 0.5 + 1.22;
    const segD = (m.hd + 2.2) / 5;
    for (let i = 0; i < 5; i++) {
      const sz = -(m.hd + 2.2) * 0.5 + (i + 0.5) * segD - 0.08;
      const col = i % 2 === 0 ? redTrim : cream;
      part.box(-sideX, m.topY + 0.86, sz, 0.24, 0.64, segD + 0.04, col, false);
      part.box(sideX, m.topY + 0.86, sz, 0.24, 0.64, segD + 0.04, col, false);
    }
    for (const x of [-5,-2.6,0,2.6,5]){
      part.box(x,m.topY+2.09,5.94,1.94,1.72,1.35,cream);
      part.box(x,m.topY+2.97,5.68,1.39,.93,.97,cream);
    }
    for(const s of [-1,1])part.box(4+s*.82,m.topY+1.32,6.61,1.46,1.34,.68,redTrim);
    part.box(4,m.topY+1.22,6.98,.81,.92,.52,0xffd49a);
    // 三层阶梯式蓬松隆起柔软布帽身
    part.box(0, m.topY + 2.22, -0.22, m.hw + 3.6, 1.85, m.hd + 3.4, cream);
    part.box(0, m.topY + 3.52, -0.28, m.hw + 1.8, 1.15, m.hd + 1.6, cream);
    part.box(0, m.topY + 4.30, -0.28, m.hw * 0.72, 0.68, m.hd * 0.68, creamShade);
  }

  // --- [npc_04 克莱儿 · 形态A] 阶梯式圆形宽檐草编花房遮阳帽 + 鼠尾草绿飘带 + 蓝花簇 ---
  if (slotHas(hw, "npc_florist_hat")) {
    const straw = 0xe3c898;
    const strawDark = 0xc5a56e;
    const ribbon = 0x769478; // 柔和鼠尾草绿帽带与飘带
    const blueFlower = 0x7ea7e0;
    const blueFlowerLight = 0xa9c8f4;
    const flowerCenter = 0xfff2ba;
    const leaf = 0x7ba372;
    // 1. 阶梯式近似圆形宽檐（十字交错两片，告别直角方板草帽）
    part.box(0, m.topY + 0.88, 0.08, m.hw + 7.2, 0.58, m.hd + 4.8, straw);
    part.box(0, m.topY + 0.88, 0.08, m.hw + 4.8, 0.58, m.hd + 7.2, straw);
    part.box(0, m.topY + 0.62, 0.08, m.hw + 5.6, 0.36, m.hd + 5.6, strawDark);
    // 2. 柔和收顶帽冠 + 鼠尾草绿丝带
    part.box(0, m.topY + 2.18, 0, m.hw + 0.95, 2.05, m.hd + 0.85, straw);
    part.box(0, m.topY + 3.28, 0, m.hw - 1.1, 0.52, m.hd - 1.1, strawDark);
    part.box(0, m.topY + 1.48, 0, m.hw + 1.45, 0.66, m.hd + 1.35, ribbon);
    // 帽檐左后侧垂落的两条柔和飘带（-X）
    part.box(-(m.hw * 0.5 + 2.45), m.topY + 0.25, -1.1, 0.82, 1.85, 0.42, ribbon, false);
    part.box(-(m.hw * 0.5 + 2.85), m.topY - 0.55, -1.5, 0.72, 1.45, 0.38, shadeHex(ribbon, 0.88), false);
    // 3. 帽檐左侧（-X）立体天蓝小花簇与嫩叶（outlined=false）
    const fx = -(m.hw * 0.5 + 1.55);
    const fy = m.topY + 1.55;
    const fz = m.hd * 0.26;
    part.box(fx - 0.45, fy - 0.14, fz - 0.72, 1.55, 0.38, 0.92, leaf, false);
    part.box(fx + 0.32, fy - 0.16, fz + 0.85, 1.35, 0.38, 0.92, leaf, false);
    part.box(fx - 0.15, fy + 0.26, fz - 0.08, 1.35, 0.86, 1.35, blueFlower, false);
    part.box(fx - 0.15, fy + 0.50, fz + 0.02, 0.46, 0.46, 0.46, flowerCenter, false);
    part.box(fx + 0.92, fy + 0.18, fz + 0.88, 1.05, 0.72, 1.05, blueFlowerLight, false);
    part.box(fx + 0.92, fy + 0.38, fz + 0.92, 0.36, 0.36, 0.36, flowerCenter, false);
    part.box(fx - 0.95, fy + 0.10, fz + 0.72, 0.88, 0.62, 0.88, blueFlower, false);
  }

  // --- [npc_04 克莱儿 · 形态B] 轻量化单侧镂空战术目镜框（完全露出翡翠绿杏眼） ---
  if (slotHas(face, "npc_exo_visor")) {
    const titanium = 0xdce6eb;
    const cyan = 0x56dce8;
    const cyanDeep = 0x3ba9b8;
    const yEye = m.eyeY;
    const zVisor = m.fz + 0.22;
    // 左眼（-X）细框镂空目镜：极细上框、外框、下框与角落指示灯，不遮挡瞳孔
    part.box(-m.eyeX - 0.08, yEye + 0.96, zVisor, 2.55, 0.18, 0.18, cyan, false);
    part.box(-m.eyeX - 1.32, yEye + 0.10, zVisor, 0.20, 1.62, 0.20, titanium, false);
    part.box(-m.eyeX - 0.08, yEye - 0.68, zVisor, 2.35, 0.16, 0.18, titanium, false);
    part.box(-m.eyeX - 1.18, yEye - 0.66, zVisor + 0.06, 0.46, 0.24, 0.16, cyan, false);
    // 左侧轻薄鬓角耳夹
    part.box(-(m.hw * 0.5 + 0.18), yEye + 0.32, m.hd * 0.16, 0.30, 0.72, m.hd * 0.52, titanium, false);
    part.box(-(m.hw * 0.5 + 0.30), yEye + 0.32, m.hd * 0.26, 0.20, 0.28, 0.46, cyanDeep, false);
  }

  // --- [npc_05 雷恩 · 形态A/B 共用] 炽烈焰红炸毛顶刺（双形态严格共用短发轮廓，取消马尾） ---
  if (slotHas(hw, "npc_blacksmith_bandana") || slotHas(hw, "npc_renn_spikes")) {
    const hair = hexFromCss(app.outfit.hairColor, 0xd93829);
    const hairHi = shadeHex(hair, 1.18);
    const hairDk = shadeHex(hair, 0.82);
    part.box(-3.2, m.topY + 1.45, 0.6, 1.55, 1.85, 1.45, hair);
    part.box(-0.6, m.topY + 1.95, 0.9, 1.65, 2.25, 1.55, hairHi);
    part.box(2.4, m.topY + 1.65, 0.3, 1.60, 1.95, 1.45, hair);
    part.box(-1.6, m.topY + 1.60, -1.6, 1.75, 1.85, 1.55, hairDk);
    part.box(1.8, m.topY + 1.50, -1.8, 1.65, 1.75, 1.55, hairDk);
    // 常服摘掉额带时，前额垂落几缕不羁碎发
    if (slotHas(hw, "npc_renn_spikes")) {
      const bz = m.hd * 0.5 + 1.12;
      part.box(-2.4, m.hh - 2.35, bz, 1.45, 1.55, 0.72, hair);
      part.box(0.5, m.hh - 2.55, bz + 0.08, 1.35, 1.75, 0.72, hairHi);
      part.box(2.9, m.hh - 2.25, bz, 1.45, 1.45, 0.72, hair);
    }
  }

  // --- [npc_05 雷恩 · 形态A] 炭黑暗金铆钉工装束发额带 ---
  if (slotHas(hw, "npc_blacksmith_bandana")) {
    const band = 0x26262b;
    const bandTrim = 0x997336;
    const gold = 0xe8c468;
    const by = m.hh * 0.80;
    part.box(0, by, 0, m.hw + 2.55, 1.35, m.hd + 2.85, band);
    part.box(0, by + 0.52, m.hd * 0.5 + 1.48, m.hw + 2.40, 0.22, 0.16, bandTrim, false);
    part.box(0, by - 0.52, m.hd * 0.5 + 1.48, m.hw + 2.40, 0.22, 0.16, bandTrim, false);
    part.box(0, by, m.hd * 0.5 + 1.54, 1.15, 0.72, 0.24, gold, false);
    part.box(-m.hw * 0.30, by, m.hd * 0.5 + 1.52, 0.42, 0.42, 0.20, gold, false);
    part.box(m.hw * 0.30, by, m.hd * 0.5 + 1.52, 0.42, 0.42, 0.20, gold, false);
    const bz = -(m.hd * 0.5 + 1.55);
    part.box(0, by - 0.1, bz - 0.35, 1.35, 1.05, 0.75, band);
    part.box(-0.75, by - 1.55, bz - 0.55, 0.82, 2.35, 0.45, band);
    part.box(0.85, by - 1.85, bz - 0.55, 0.82, 2.75, 0.45, band);
  }

  // --- [npc_06 瓦特 · 形态A/B 共用] 标志性弯曲呆毛 + 两侧微翘碎发 ---
  if (slotHas(hw, "npc_engineer_goggles") || slotHas(hw, "npc_watt_ahoge")) {
    const hairCol = hexFromCss(app.outfit.hairColor, 0x946239);
    const hairLight = shadeHex(hairCol, 1.15);
    // 头顶标志性弯曲阶梯呆毛（全段实体连通）
    part.box(0.55, m.topY + 1.15, 0.25, 1.05, 1.45, 0.95, hairCol);
    part.box(-0.15, m.topY + 2.05, 0.20, 1.55, 0.92, 0.88, hairLight);
    part.box(-0.95, m.topY + 2.45, 0.15, 0.95, 0.72, 0.78, hairLight);
    // 左右微翘的凌乱发梢（弱化方头感）
    part.box(-(m.hw * 0.5 + 1.05), m.hh * 0.56, 0.15, 0.95, 1.45, 1.35, hairCol);
    part.box(m.hw * 0.5 + 1.05, m.hh * 0.62, -0.15, 0.95, 1.45, 1.35, hairCol);
  }

  // --- [npc_06 瓦特 · 形态A] 推在额头上的加厚黄铜防尘护目镜 ---
  if (slotHas(hw, "npc_engineer_goggles")) {
    const strap = 0x4a2e1b;
    const brass = 0xdba954;
    const brassDark = 0x9e7530;
    const glass = 0x7bcde0;
    const glassHi = 0xdff8ff;
    const gy = m.hh * 0.86;
    // 环绕头壳外扩的深棕皮带
    part.box(0, gy, 0, m.hw + 2.55, 1.08, m.hd + 2.85, strap);
    // 额前左右两个加厚立体黄铜护目镜框（在额头上方，绝不遮挡困倦眉眼）
    const fz = m.hd * 0.5 + 1.66;
    for (const dir of [-1, 1]) {
      const gx = dir * 2.15;
      part.box(gx, gy + 0.12, fz, 2.68, 2.12, 1.05, brass);
      part.box(gx, gy + 0.12, fz + 0.46, 1.88, 1.38, 0.24, glass, false);
      part.box(gx - 0.44, gy + 0.44, fz + 0.56, 0.56, 0.38, 0.12, glassHi, false);
    }
    // 中央皮桥连接扣
    part.box(0, gy + 0.12, fz + 0.12, 1.65, 0.58, 0.62, brassDark);
  }

  // --- [npc_06 瓦特 · 形态B] 细金属方框阅读眼镜（绝不遮挡困倦深蓝眼睛） ---
  if (slotHas(face, "npc_watt_glasses")) {
    const frame = 0x3b424d;
    const yEye = m.eyeY;
    const zG = m.fz + 0.22;
    const wEye = 2.65;
    const hEye = 1.85;
    for (const dir of [-1, 1]) {
      const cx = dir * m.eyeX;
      part.box(cx, yEye + hEye * 0.5, zG, wEye, 0.20, 0.18, frame, false);
      part.box(cx, yEye - hEye * 0.5, zG, wEye, 0.18, 0.18, frame, false);
      part.box(cx - wEye * 0.5, yEye, zG, 0.20, hEye, 0.18, frame, false);
      part.box(cx + wEye * 0.5, yEye, zG, 0.20, hEye, 0.18, frame, false);
    }
    part.box(0, yEye + 0.22, zG, m.eyeX * 2 - wEye + 0.2, 0.20, 0.18, frame, false);
  }

  // --- [npc_07 薇拉] 柔和圆顶 + 两侧内扣紫发梢 + 细枪灰方框眼镜 ---
  if (slotHas(hw, "npc_vera_hair")) {
    const hair = hexFromCss(app.outfit.hairColor, 0x6f38a8);
    const hairHi = shadeHex(hair, 1.22);
    part.box(0, m.topY + 0.92, -0.1, m.hw * 0.76, 0.72, m.hd * 0.76, hair);
    part.box(0, m.topY + 1.32, 0.35, m.hw * 0.56, 0.36, 2.2, hairHi, false);
    // 两侧发尾柔和内扣
    for (const dir of [-1, 1]) {
      part.box(dir * (m.hw * 0.5 + 0.45), 0.25, 0.65, 1.35, 2.25, 2.05, hair);
      part.box(dir * (m.hw * 0.48), -0.95, 1.15, 1.55, 1.15, 1.75, hairHi);
    }
  }
  if (slotHas(face, "npc_vera_glasses")) {
    // 细枪灰方框眼镜（大幅扩大眼睛可见面积，与温蒂银圆框明确区分）
    const frame = 0x454a57;
    const yEye = m.eyeY;
    const zG = m.fz + 0.20;
    const wEye = 2.75;
    const hEye = 1.92;
    for (const dir of [-1, 1]) {
      const cx = dir * m.eyeX;
      part.box(cx, yEye + hEye * 0.5, zG, wEye, 0.18, 0.18, frame, false);
      part.box(cx, yEye - hEye * 0.5, zG, wEye, 0.18, 0.18, frame, false);
      part.box(cx - wEye * 0.5, yEye, zG, 0.18, hEye, 0.18, frame, false);
      part.box(cx + wEye * 0.5, yEye, zG, 0.18, hEye, 0.18, frame, false);
    }
    part.box(0, yEye + 0.22, zG, m.eyeX * 2 - wEye + 0.2, 0.18, 0.18, frame, false);
  }

  // --- [npc_08 玛茜] 浅暖棕蓬松侧分顶发 + 两侧爽朗外翘发尾 ---
  if (slotHas(hw, "npc_marcie_hair")) {
    const hair = hexFromCss(app.outfit.hairColor, 0xb37e4f);
    const hairHi = shadeHex(hair, 1.18);
    part.box(0.65, m.topY + 0.98, 0.15, m.hw * 0.78, 0.85, m.hd * 0.78, hair);
    part.box(1.25, m.topY + 1.42, 0.55, 3.6, 0.38, 2.2, hairHi, false);
    for (const dir of [-1, 1]) {
      part.box(dir * (m.hw * 0.5 + 1.15), -0.35, 0.25, 1.65, 1.85, 2.25, hair);
      part.box(dir * (m.hw * 0.5 + 1.85), -0.95, 0.15, 1.25, 1.15, 1.65, hairHi);
    }
  }

  // --- [npc_09 海克] 阶梯圆形蓝白水手船帽 + 连续自然短络腮胡 ---
  if (slotHas(hw, "npc_sailor_cap")) {
    const capWhite = 0xf4f2eb;
    const navy = 0x223654;
    const visor = 0x162338;
    const gold = 0xdba954;
    // 深藏青帽墙
    part.box(0, m.topY + 1.02, 0, m.hw + 2.0, 1.22, m.hd + 2.0, navy);
    for(const s of [-1,1])part.box(s*2.56,m.topY+1.13,5.57,3.48,.32,.27,gold,false);
    // 向前微伸硬帽檐
    part.box(0, m.topY + 0.54, m.hd * 0.5 + 1.55, m.hw + 0.8, 0.44, 2.05, visor);
    // 阶梯式加厚微圆白帽顶（收窄横向宽度，告别扁方板）
    part.box(0, m.topY + 2.08, -0.08, m.hw + 2.8, 1.15, m.hd + 2.6, capWhite);
    part.box(0, m.topY + 2.88, -0.08, m.hw + 1.1, 0.58, m.hd + 1.0, shadeHex(capWhite, 0.94));
    // 正前方金色船锚徽章
    const az = m.hd * 0.5 + 1.37;
    part.box(0, m.topY + 1.12, az, 0.36, 0.96, 0.20, gold, false);
    part.box(0, m.topY + 1.38, az, 0.94, 0.26, 0.20, gold, false);
    part.box(0, m.topY + 0.74, az, 1.12, 0.28, 0.20, gold, false);
  }
  if (slotHas(face, "npc_sailor_beard")) {
    const beard = 0x4a3220;
    // 连续完整的下颌短络腮胡（连接双鬓与下巴，留出爽朗露齿笑）
    part.box(0, m.hh * 0.08, m.fz + 0.10, m.hw * 0.78, 0.88, 0.28, beard, false);
    part.box(-m.hw * 0.42, m.hh * 0.24, m.fz + 0.08, 0.85, 1.95, 0.26, beard, false);
    part.box(m.hw * 0.42, m.hh * 0.24, m.fz + 0.08, 0.85, 1.95, 0.26, beard, false);
  }

  // --- [npc_10 贝儿] 海滩小草帽 + 大海鸥羽毛 + 外翘高马尾增强 ---
  if (slotHas(hw, "npc_belle_straw_hat")) {
    const straw = 0xe8cb80;
    const strawDark = 0xc7a352;
    const band = 0x2f6aa8;
    const feather = 0xfaf7f0;
    const hair = hexFromCss(app.outfit.hairColor, 0xd96d32);
    const hairHi = shadeHex(hair, 1.16);
    // 阶梯圆檐海滩小草帽
    part.box(0, m.topY + 0.90, 0, m.hw + 4.8, 0.64, m.hd + 3.4, straw);
    part.box(0, m.topY + 0.90, 0, m.hw + 3.4, 0.64, m.hd + 4.8, straw);
    part.box(0, m.topY + 2.15, 0, m.hw + 0.8, 1.95, m.hd + 0.7, straw);
    part.box(0, m.topY + 3.22, 0, m.hw - 0.9, 0.48, m.hd - 0.9, strawDark);
    part.box(0, m.topY + 1.48, 0, m.hw + 1.32, 0.70, m.hd + 1.22, band);
    // 醒目的斜插海鸥长羽毛（-X）
    const fx = -(m.hw * 0.5 + 0.95);
    part.box(fx-.91,m.topY+4.53,.46,.96,2.32,1.29,feather);
    part.box(fx-1.46,m.topY+5.78,.55,.66,1.28,.84,feather);
    part.box(fx, m.topY + 2.55, 0.35, 0.56, 2.35, 1.05, feather, false);
    part.box(fx - 0.55, m.topY + 3.75, 0.45, 0.48, 1.45, 0.76, 0xdfe8f2, false);
    // 双侧外翘高马尾阶梯簇 + 蓝色小发带（打破垂直下挂）
    for (const dir of [-1, 1]) {
      part.box(dir * (m.hw * 0.5 + 1.65), m.hh * 0.56, -0.35, 1.85, 1.65, 1.85, hair);
      part.box(dir * (m.hw * 0.5 + 2.75), m.hh * 0.62, -0.45, 1.55, 1.35, 1.55, hairHi);
      part.box(dir * (m.hw * 0.5 + 0.95), m.hh * 0.58, 0.25, 0.65, 0.85, 0.65, band, false);
    }
  }

  // --- [npc_11 奥古斯] 收窄高筒对称绅士礼帽 + 上翘对称八字胡 ---
  if (slotHas(hw, "npc_mayor_tophat")) {
    const hat = 0x2d292d;
    const hatDark = 0x1e1b1f;
    const ribbon = 0x7d2633;
    const gold = 0xdba954;
    // 收窄帽檐、加高帽筒，保持严格左右对称
    part.box(0, m.topY + 0.92, 0, m.hw + 3.4, 0.58, m.hd + 3.4, hatDark);
    part.box(0, m.topY + 3.05, 0, m.hw + 0.4, 3.85, m.hd + 0.4, hat);
    part.box(0, m.topY + 1.55, 0, m.hw + 0.85, 0.82, m.hd + 0.85, ribbon);
    part.box(0, m.topY + 1.55, m.hd * 0.5 + 0.52, 0.72, 0.62, 0.18, gold, false);
  }
  if (slotHas(face, "npc_mayor_mustache")) {
    const mus = 0x7a7570;
    const my = m.hh * 0.27;
    part.box(-1.05, my, m.fz + 0.12, 1.85, 0.54, 0.24, mus, false);
    part.box(1.05, my, m.fz + 0.12, 1.85, 0.54, 0.24, mus, false);
    // 两端优雅上翘的对称绅士八字胡尖
    part.box(-2.15, my + 0.22, m.fz + 0.12, 0.68, 0.44, 0.22, mus, false);
    part.box(2.15, my + 0.22, m.fz + 0.12, 0.68, 0.44, 0.22, mus, false);
  }

  // --- [npc_12 巴克] 后梳波浪棕发（夹两鬓银丝）+ 浓密连续短络腮胡 ---
  if (slotHas(hw, "npc_buck_hair")) {
    const hair = hexFromCss(app.outfit.hairColor, 0x543b28);
    const silver = 0xb8bec7;
    part.box(0, m.topY + 1.05, -0.25, m.hw * 0.76, 0.92, m.hd * 0.78, hair);
    part.box(-1.8, m.topY + 1.48, 0.25, 2.4, 0.65, 2.2, shadeHex(hair, 1.15));
    part.box(-(m.hw * 0.5 + 0.65), m.hh * 0.48, 0.35, 0.58, 1.35, 1.15, silver, false);
    part.box(m.hw * 0.5 + 0.65, m.hh * 0.48, 0.35, 0.58, 1.35, 1.15, silver, false);
  }
  if (slotHas(face, "npc_buck_beard")) {
    const beard = 0x543b28;
    const silver = 0xa8aeb8;
    part.box(0, m.hh * 0.08, m.fz + 0.12, m.hw * 0.80, 1.05, 0.34, beard, false);
    part.box(-m.hw * 0.42, m.hh * 0.24, m.fz + 0.10, 0.95, 2.05, 0.30, beard, false);
    part.box(m.hw * 0.42, m.hh * 0.24, m.fz + 0.10, 0.95, 2.05, 0.30, beard, false);
    part.box(-1.15, m.hh * 0.27, m.fz + 0.14, 1.75, 0.48, 0.24, beard, false);
    part.box(1.15, m.hh * 0.27, m.fz + 0.14, 1.75, 0.48, 0.24, beard, false);
    part.box(-m.hw * 0.40, m.hh * 0.28, m.fz + 0.18, 0.46, 0.52, 0.16, silver, false);
    part.box(m.hw * 0.40, m.hh * 0.28, m.fz + 0.18, 0.46, 0.52, 0.16, silver, false);
  }

  // --- [npc_14 老怀特] 阶梯削角深藏青八角船长帽 + 立体银白短络腮胡与灰白浓眉 ---
  if (slotHas(hw, "npc_keeper_cap")) {
    const navy = 0x2a4161;
    const navyDark = 0x1c2d45;
    const gold = 0xdba954;
    part.box(0, m.topY + 1.02, 0, m.hw + 2.1, 1.15, m.hd + 2.1, navyDark);
    part.box(0, m.topY + 0.54, m.hd * 0.5 + 1.65, m.hw + 1.1, 0.44, 2.25, 0x151a24);
    // 十字交错阶梯削角八角帽顶（去方板平顶感）
    part.box(0, m.topY + 2.06, -0.10, m.hw + 3.2, 1.15, m.hd + 2.0, navy);
    part.box(0, m.topY + 2.06, -0.10, m.hw + 2.0, 1.15, m.hd + 3.2, navy);
    part.box(0, m.topY + 2.84, -0.10, m.hw + 0.8, 0.56, m.hd + 0.8, shadeHex(navy, 1.10));
    part.box(0, m.topY + 1.02, m.hd * 0.5 + 1.15, m.hw + 2.15, 0.34, 0.22, gold, false);
    part.box(0, m.topY + 1.56, m.hd * 0.5 + 1.18, 0.62, 0.52, 0.20, gold, false);
  }
  if (slotHas(face, "npc_white_beard")) {
    const white = 0xeceff4;
    const grey = 0xc8cfd9;
    // 完整立体短络腮胡（连接双鬓、脸颊、下巴与翘八字胡）
    part.box(0, m.hh * 0.08, m.fz + 0.14, m.hw * 0.80, 1.15, 0.42, white, false);
    part.box(-m.hw * 0.42, m.hh * 0.24, m.fz + 0.10, 0.92, 2.15, 0.34, white, false);
    part.box(m.hw * 0.42, m.hh * 0.24, m.fz + 0.10, 0.92, 2.15, 0.34, white, false);
    part.box(-1.15, m.hh * 0.27, m.fz + 0.18, 1.85, 0.52, 0.30, white, false);
    part.box(1.15, m.hh * 0.27, m.fz + 0.18, 1.85, 0.52, 0.30, white, false);
    // 灰白浓眉（增强长者气质）
    part.box(-m.eyeX, m.eyeY + 1.08, m.fz + 0.14, 2.45, 0.56, 0.22, grey, false);
    part.box(m.eyeX, m.eyeY + 1.08, m.fz + 0.14, 2.45, 0.56, 0.22, grey, false);
  }

  // --- [npc_15 芬恩] 专属海滨灰色帆布渔夫帽（收窄下斜帽檐 + 藏青织带 + 迷你红白浮漂假饵） ---
  if (slotHas(hw, "npc_finn_straw_hat")) {
    const canvas = 0x8e99a4;
    const canvasShade = 0x6f7a85;
    const band = 0x243b55;
    // 1. 渔夫帽收窄下垂斜檐（相比草帽更贴头、斜度更明显）
    part.box(0, m.topY + 0.36, 0, m.hw + 3.8, 0.78, m.hd + 3.8, canvasShade);
    part.box(0, m.topY + 0.98, 0, m.hw + 2.6, 0.56, m.hd + 2.6, canvas);
    // 2. 圆润微收帆布帽冠 + 藏青防风织带
    part.box(0, m.topY + 1.64, 0, m.hw + 1.55, 0.74, m.hd + 1.45, band);
    part.box(0, m.topY + 2.52, 0, m.hw + 1.1, 1.38, m.hd + 1.0, canvas);
    part.box(0, m.topY + 3.38, 0, m.hw - 0.35, 0.52, m.hd - 0.35, canvasShade);
    part.box(-3.89,m.topY+2.03,5.19,1.2,1.32,.51,0xf5efe3);
    part.box(-3.89,m.topY+2.39,5.27,1.18,.72,.52,0xd54734);
    // 帽檐右侧（+X）红白轻木浮漂 + 彩色羽毛假饵（outlined=false）
    const fx = m.hw * 0.5 + 1.1;
    part.box(fx, m.topY + 1.85, 0.65, 0.58, 0.65, 0.58, 0xe63946, false);
    part.box(fx, m.topY + 1.35, 0.65, 0.58, 0.55, 0.58, 0xffffff, false);
    part.box(fx + 0.25, m.topY + 2.45, 0.45, 0.36, 0.95, 0.62, 0x4cc9f0, false);
  }

  // --- [npc_16 叶琳] 右侧发间小金橡树叶发夹（绝不遮挡两侧精灵耳！） ---
  if (slotHas(hw, "npc_oak_leaf_clip")) {
    const goldLeaf = 0xd4a338;
    const leafDark = 0xa6791e;
    const lx = m.hw * 0.36;
    const ly = m.hh * 0.86;
    const lz = m.hd * 0.5 + 1.99;
    part.box(lx+.91,ly+.61,lz-.11,.71,.72,.34,goldLeaf,false);
    part.box(lx-.66,ly-.38,lz-.05,.76,.8,.31,0x42664c,false);
    part.box(lx-.29,ly+.44,lz-.1,.61,.74,.25,0xf7cf6c,false);
    part.box(lx, ly, lz, 1.35, 0.58, 0.22, goldLeaf, false);
    part.box(lx + 0.42, ly + 0.32, lz, 0.72, 0.42, 0.20, goldLeaf, false);
    part.box(lx - 0.58, ly - 0.14, lz, 0.42, 0.22, 0.20, leafDark, false);
  }

  // --- [npc_17 伍德] 蓬松暖棕发簇 + 右耳上方红色木工扁铅笔 ---
  if (slotHas(hw, "npc_carpenter_pencil")) {
    const hair = hexFromCss(app.outfit.hairColor, 0x8c5630);
    const hairHi = shadeHex(hair, 1.18);
    // 顶部不规则蓬松发簇
    part.box(-1.6, m.topY + 1.05, 0.35, 2.4, 0.95, 2.1, hair);
    part.box(1.5, m.topY + 1.25, -0.25, 2.2, 1.05, 2.0, hairHi);
    const red = 0xd93829;
    const wood = 0xe8c99b;
    const lead = 0x26262b;
    const px = m.hw * 0.62 + .52;
    const py = m.hh * 0.58;
    part.box(px, py, 0.45, 0.68, 0.61, 3.35, red, false);
    part.box(px, py, 2.35, 0.40, 0.40, 0.62, wood, false);
    part.box(px, py, 2.78, 0.24, 0.24, 0.32, lead, false);
  }

  // --- [npc_18 温蒂 · 形态A/B 共用] 细银丝圆角知性眼镜（与薇拉枪灰方框明确区分） ---
  if (slotHas(face, "npc_wendy_glasses")) {
    const silver = 0xdce4ee;
    const yEye = m.eyeY;
    const zG = m.fz + 0.20;
    const wEye = 2.65;
    const hEye = 1.80;
    for (const dir of [-1, 1]) {
      const cx = dir * m.eyeX;
      part.box(cx, yEye + hEye * 0.5, zG, wEye - 0.35, 0.16, 0.16, silver, false);
      part.box(cx, yEye - hEye * 0.5, zG, wEye - 0.35, 0.16, 0.16, silver, false);
      part.box(cx - wEye * 0.5, yEye, zG, 0.16, hEye - 0.32, 0.16, silver, false);
      part.box(cx + wEye * 0.5, yEye, zG, 0.16, hEye - 0.32, 0.16, silver, false);
    }
    part.box(0, yEye + 0.20, zG, m.eyeX * 2 - wEye + 0.2, 0.16, 0.16, silver, false);
  }

  // --- [npc_13 菲娅] 多彩分层鸡尾酒调酒师发卡（彻底去 AI 预设散件） ---
  if (slotHas(hw, "npc_fia_cocktail_clip")) {
    const crimson = 0xff4769;
    const citrus = 0xffb833;
    const mint = 0x3de0c8;
    const silver = 0xf0f6ff;
    // 别在右侧鬓角前上方（+X），斜向分层鸡尾酒装饰发卡（outlined=false）
    const cx = m.hw * 0.34;
    const cy = m.hh * 0.85;
    const cz = m.hd * 0.5 + 1.95;
    part.box(cx,cy+.21,cz-.18,2.45,1.1,.41,0x702032,false);
    // 细银发卡底条 + 迷你鸡尾酒搅拌棒
    part.box(cx, cy, cz, 1.85, 0.28, 0.18, silver, false);
    part.box(cx + 0.52, cy + 0.52, cz + 0.04, 0.22, 1.15, 0.16, silver, false);
    // 日落绯红 / 柑橘金 / 冰薄荷青 三色鸡尾酒几何色块
    part.box(cx - 0.52, cy + 0.26, cz + 0.06, 0.58, 0.58, 0.20, crimson, false);
    part.box(cx + 0.02, cy + 0.34, cz + 0.06, 0.56, 0.56, 0.20, citrus, false);
    part.box(cx + 0.50, cy + 0.14, cz + 0.06, 0.52, 0.52, 0.20, mint, false);
  }
}

export function buildNpcTiltedHeadwear(
  _app: Appearance,
  _m: HeadMetrics,
  _style: VoxelStyleId,
): THREE.Group | null {
  return null;
}

// ============================================================
// 2. 躯干上衣（top）+ 下装腰胯（bottom）+ 颈/背/腰配饰
// ============================================================

/** 衣片前缘的小轮廓。以胸宽/躯干高度为参照，裙摆跟随胯深。 */
function finishTownCostume(part:OutlinedVoxelPart, id:string, m:TorsoMetrics) {
  const brass=0xe9b964, linen=0xffefda, leather=0x70432e;
  const front=m.d/2+.81;
  const panel=(x:number,y:number,w:number,h:number,c:number,z=front)=>
    part.box(x*m.w,y*m.h,(z+m.d/2)/2,w,h,z-m.d/2+.38,c,false);
  const collar=(cloth:number,edge:number)=>{
    for(const s of [-1,1]){
      panel(s*.29,.9,1.79,1.09,cloth);
      panel(s*.22,.82,1.42,.89,cloth,front+.08);
      panel(s*.16,.753,.83,.51,edge,front+.13);
    }
  };
  const bow=(cloth:number,knot:number)=>{
    for(const s of [-1,1]){
      panel(s*.115,.8,1.18,.98,cloth,front+.28);
      panel(s*.075,.69,.54,1.21,cloth,front+.19);
    }
    panel(0,.799,.68,.65,knot,front+.46);
  };
  const pocket=(x:number,c:number,flap:number)=>{
    panel(x,.55,1.98,1.72,c);
    panel(x,.627,2.12,.54,flap,front+.18);
    panel(x,.57,.47,.47,brass,front+.33);
  };
  const strap=(s:number,c:number)=>{
    for(let i=0;i<7;i++) panel(s*(.43-i*.14),.94-i*.1,1.17,1.07,c,front+.12);
    panel(s*.14,.75,1.19,1.11,brass,front+.34);
    panel(s*.14,.75,.69,.58,c,front+.51);
  };
  const pleats=(c:number,edge:number)=>{
    for(const s of [-1,1]){
      panel(s*.29,-.17,.64,m.h*.27,c,m.hipD/2+1.03);
      panel(s*.34,-.43,.85,m.h*.28,c,m.hipD/2+1.39);
      for(const x of [.11,.32,.53])panel(s*x,-.561,.8,.46,edge,m.hipD/2+1.51);
    }
  };
  switch(id){
    case "npc_shopkeeper_vest":
      collar(linen,0x451c25); bow(0x2e5143,brass);
      for(let i=0;i<4;i++)panel(.12+i*.09,.43+(i-1.5)**2*.034,.65,.32,brass);
      break;
    case "npc_baker_apron_dress":
      collar(linen,0xc3884c); bow(0xad4136,0xffcc83);
      pleats(0xe8d3bf,linen);
      break;
    case "npc_baker_casual_dress":
      collar(0xfce6bb,linen); pleats(0xcf9041,linen);
      break;
    case "npc_toby_overalls":
      for(const s of [-1,1]){
        panel(s*.37,.81,.78,2.61,leather);
        panel(s*.37,.72,.86,.63,brass,front+.22);
      }
      pocket(0,0x3265aa,0x6899db);
      break;
    case "npc_florist_gown":
      collar(linen,0x73926d); bow(0x44634f,0x85c4da);
      pleats(0x628361,linen);
      break;
    case "npc_claire_exoskeleton":
      collar(0x526c58,0x68f4d9); pocket(-.27,0x45574b,0xaab692);
      break;
    case "npc_blacksmith_bare_apron":
      pocket(.07,0x432a21,0x915231);
      for(const s of [-1,1])panel(s*.33,.66,.68,.68,brass);
      break;
    case "npc_renn_jacket":
      collar(0x581720,0xe2d4cb); panel(-.3,.53,1.34,.31,linen);
      break;
    case "npc_engineer_jacket":
      collar(0x815731,0xd9b585); pocket(-.25,0x876039,0xd59f5f);
      break;
    case "npc_watt_hoodie":
      collar(0x445572,0xa9b5bd); panel(.29,.57,.94,.83,brass);
      break;
    case "npc_librarian_cardigan":
      collar(linen,0x202136); bow(0x982f48,brass);
      for(const s of [-1,1])panel(s*.321,.42,1.56,.31,0x746379);
      break;
    case "npc_ranch_overalls":
      pocket(0,0x2d4664,0x5475a2);
      for(const x of [.24,.33,.41])panel(x,.52+x*.32,.39,1.11,0xe6b356);
      break;
    case "npc_sailor_coat":
      collar(0x3f526d,0xd39d5e);
      for(const s of [-1,1])for(const y of [.38,.56])panel(s*.31,y,.56,.56,brass);
      break;
    case "npc_belle_tshirt":
      collar(linen,0xd75d47); bow(0x315a85,linen);
      break;
    case "npc_mayor_suit":
      collar(0x421628,brass); bow(0xd29049,linen);
      panel(.34,.65,1.35,.52,linen);
      break;
    case "npc_tavern_boss_vest":
      collar(linen,0x393138); bow(0x812727,brass);
      panel(.28,.21,1.48,2.84,linen,front+.17);
      panel(.28,.112,1.52,.34,0xbc6c5c,front+.41);
      break;
    case "npc_bartender_vest_f":
      collar(linen,0x861f3e); bow(0x272235,0xef694f);
      break;
    case "npc_fia_velvet_jacket":
      collar(0x54122e,0xe2a353);
      break;
    case "npc_lighthouse_raincoat":
      for(const s of [-1,1]){
        panel(s*.34,.83,1.6,1.75,0x3e485c);
        for(const y of [.44,.62])panel(s*.31,y,.57,.57,brass);
      }
      break;
    case "npc_fisher_overalls":
      strap(1,0x98633d);
      break;
    case "npc_ranger_cloak":
      for(const s of [-1,1]){
        panel(s*.38,.83,3.1,1.41,0x4b7140,front+.62);
        panel(s*.23,.735,2.51,1.12,0x69824a,front+.67);
        panel(s*.13,.66,1.66,.72,0x9a9c57,front+.71);
        part.box(s*m.w*.68,-.06*m.h,-2.57,1.54,m.h*.88,1.56,0x29452c);
      }
      panel(0,.71,.95,1.11,brass,front+.88);
      break;
    case "npc_ranger_linen":
      collar(0x527252,brass);
      break;
    case "npc_carpenter_apron":
      pocket(-.11,0x8b5533,0xbd8245);
      for (const x of [-.18,-.055])panel(x,.714,.44,1.19,x<-.1?0xefc252:0xb04437);
      break;
    case "npc_doctor_coat":
      collar(0xd8dee5,0x9ca6b5);
      for (const s of [-1,1]) {
        panel(s*.24,.765,.39,2.86,0x344254,front+.23);
        panel(s*.17,.603,.96,.41,0x344254,front+.27);
      }
      panel(0,.56,1.05,1.05,0x768ca0,front+.29);
      panel(0,.56,.57,.57,linen,front+.48);
      break;
    case "npc_wendy_sweater_dress":
      collar(0x455e78,linen); pleats(0xd2b89d,0x926948);
      break;
  }
}

export function addNpcTorsoWardrobe(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: TorsoMetrics,
): void {
  const topId = app.outfit.top ?? "none";
  const bottomId = app.outfit.bottom ?? "none";
  const pBase = LAYER_PAD.BASE_CLOTH;
  const pOuter = LAYER_PAD.OUTER;
  const tailPad = pOuter + 0.55;

  // --- 下装腰胯段（自定义裤子颜色） ---
  if (
    bottomId === "npc_charcoal_trousers" ||
    bottomId === "npc_toby_shorts" ||
    bottomId === "npc_exo_pants" ||
    bottomId === "npc_blacksmith_pants" ||
    bottomId === "npc_iron_cargo_pants" ||
    bottomId === "npc_watt_cargo_pants" ||
    bottomId === "npc_ranch_jeans" ||
    bottomId === "npc_sailor_pants" ||
    bottomId === "npc_belle_shorts" ||
    bottomId === "npc_black_trousers" ||
    bottomId === "npc_navy_rain_pants" ||
    bottomId === "npc_finn_shorts" ||
    bottomId === "npc_ranger_pants" ||
    bottomId === "npc_wood_cargo_pants" ||
    bottomId === "npc_doctor_pants" ||
    bottomId === "npc_fia_bartender_pants"
  ) {
    const col =
      bottomId === "npc_charcoal_trousers"
        ? 0x33363d
        : bottomId === "npc_toby_shorts"
          ? 0x4a89dc
          : bottomId === "npc_blacksmith_pants"
            ? 0x36312d
            : bottomId === "npc_iron_cargo_pants"
              ? 0x3c414a
              : bottomId === "npc_watt_cargo_pants"
                ? 0xc4a476
                : bottomId === "npc_ranch_jeans"
                  ? 0x3d5c85
                  : bottomId === "npc_sailor_pants"
                    ? 0x52657d
                    : bottomId === "npc_belle_shorts"
                  ? 0x6a95c9
                  : bottomId === "npc_black_trousers" || bottomId === "npc_fia_bartender_pants"
                    ? 0x1c1e26
                    : bottomId === "npc_navy_rain_pants"
                      ? 0x1b2e4b
                      : bottomId === "npc_finn_shorts"
                        ? 0x2e6f9e
                        : bottomId === "npc_ranger_pants"
                          ? 0x465441
                          : bottomId === "npc_wood_cargo_pants"
                            ? 0x4a3b30
                            : bottomId === "npc_doctor_pants"
                              ? 0x24334a
                              : 0x222c2a;
    const beltCol =
      bottomId === "npc_charcoal_trousers" ||
      bottomId === "npc_blacksmith_pants" ||
      bottomId === "npc_ranger_pants" ||
      bottomId === "npc_wood_cargo_pants"
        ? 0x4a2518
        : bottomId === "npc_toby_shorts" || bottomId === "npc_finn_shorts"
          ? 0x23557a
          : bottomId === "npc_iron_cargo_pants" || bottomId === "npc_watt_cargo_pants" || bottomId === "npc_ranch_jeans"
            ? 0x593e25
            : bottomId === "npc_belle_shorts"
              ? 0x4e79ad
              : bottomId === "npc_black_trousers" ||
                  bottomId === "npc_navy_rain_pants" ||
                  bottomId === "npc_doctor_pants" ||
                  bottomId === "npc_fia_bartender_pants"
                ? 0x141921
                : 0x434f68;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase, m.h * 0.32, m.hipD + pBase, col);
    part.box(0, m.h * 0.31, 0, m.waistW + pBase + 0.16, 0.72, m.waistD + pBase + 0.16, beltCol);
    // 金属腰带扣
    const buckleCol =
      bottomId === "npc_exo_pants"
        ? 0x00e5ff
        : bottomId === "npc_fia_bartender_pants"
          ? 0x3de0c8
          : 0xe8c468;
    part.box(0, m.h * 0.31, m.waistD * 0.5 + pBase * 0.55 + 0.12, 0.95, 0.62, 0.20, buckleCol, false);
    if (bottomId === "npc_fia_bartender_pants") {
      // 菲娅专属多彩鸡尾酒三色腰带细节
      const bz = m.waistD * 0.5 + pBase * 0.55 + 0.10;
      part.box(-m.waistW * 0.26, m.h * 0.31, bz, 1.35, 0.34, 0.16, 0xff4769, false);
      part.box(m.waistW * 0.26, m.h * 0.31, bz, 1.35, 0.34, 0.16, 0xffb833, false);
    }
  }

  // --- [npc_01 金斯利] 掌柜算账马甲装 ---
  if (topId === "npc_shopkeeper_vest") {
    const shirt = 0xfaf8f5;
    const vest = 0x6e2c2c;
    const trim = 0x4a2518;
    const bowGreen = 0x2d5a4c;
    const gold = 0xe8c468;

    // 1. 内搭象牙白衬衫（BASE_CLOTH）
    part.box(0, m.h * 0.96, 0, m.w * 0.52, 0.75, m.d * 0.66, shirt);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, shirt);

    // 2. 深酒红掌柜修身马甲（OUTER，V领留出白衬衫三角区）
    part.box(-m.w * 0.28, m.h * 0.76, -0.02, m.w * 0.46 + pOuter * 0.45, m.h * 0.42, m.d + pOuter * 0.92, vest);
    part.box(m.w * 0.28, m.h * 0.76, -0.02, m.w * 0.46 + pOuter * 0.45, m.h * 0.42, m.d + pOuter * 0.92, vest);
    part.box(0, m.h * 0.46, 0, m.waistW + pOuter * 0.94, m.h * 0.36, m.waistD + pOuter * 0.94, vest);
    part.box(0, m.h * 0.76, -m.d * 0.22, m.w + pOuter * 0.92, m.h * 0.42, m.d * 0.56 + pOuter * 0.46, vest);
    // 焦糖棕滚边底沿
    part.box(0, m.h * 0.28, 0, m.waistW + pOuter * 0.98, 0.48, m.waistD + pOuter * 0.98, trim);

    // 3. 贴面微细节（outlined=false）
    const fz = m.d * 0.5 + pOuter * 0.52;
    const fzW = m.waistD * 0.5 + pOuter * 0.52;
    // 领口墨绿小领结
    part.box(-0.55, m.h * 0.90, m.d * 0.5 + pBase * 0.52 + 0.14, 0.85, 0.62, 0.26, bowGreen, false);
    part.box(0.55, m.h * 0.90, m.d * 0.5 + pBase * 0.52 + 0.14, 0.85, 0.62, 0.26, bowGreen, false);
    part.box(0, m.h * 0.90, m.d * 0.5 + pBase * 0.52 + 0.18, 0.42, 0.46, 0.28, shadeHex(bowGreen, 0.78), false);
    // 竖排 3 颗亮黄铜纽扣
    for (const yRatio of [0.64, 0.50, 0.37]) {
      part.box(0, m.h * yRatio, fzW + 0.12, 0.46, 0.46, 0.20, gold, false);
    }
    // 左胸（-X）小口袋 + 露出白色进货单纸角
    part.box(-m.w * 0.27, m.h * 0.68, fz + 0.08, 1.55, 0.36, 0.18, trim, false);
    part.box(-m.w * 0.25, m.h * 0.74, fz + 0.10, 0.88, 0.65, 0.16, 0xffffff, false);
    // 右腰（+X）向腹前斜挂的 3 块错位黄铜怀表链
    part.box(m.waistW * 0.34, m.h * 0.40, fzW + 0.14, 0.52, 0.32, 0.18, gold, false);
    part.box(m.waistW * 0.21, m.h * 0.35, fzW + 0.14, 0.56, 0.30, 0.18, gold, false);
    part.box(m.waistW * 0.08, m.h * 0.38, fzW + 0.14, 0.50, 0.30, 0.18, gold, false);
  }

  // --- [npc_02 麦琪 · 形态A] 麦黄连衣裙 + 纯白烘焙大围裙 ---
  else if (topId === "npc_baker_apron_dress") {
    const wheat = 0xf4c96b;
    const wheatShade = 0xdcae4e;
    const apron = 0xffffff;
    const apronShade = 0xedf0f5;
    const redBow = 0xd94e4e;
    const wood = 0xd6a165;
    const flour = 0xe4e7ee;

    // 1. 暖麦黄长裙上身（BASE_CLOTH）
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, wheat);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, wheat);
    // 2. 纯白工字背带围裙上胸（OUTER）
    part.box(0, m.h * 0.68, m.d * 0.26, m.w * 0.72 + pOuter * 0.5, m.h * 0.44, m.d * 0.52 + pOuter * 0.52, apron);
    // 两条肩带越过双肩到后背
    part.box(-m.w * 0.28, m.h * 0.86, 0, 1.05, m.h * 0.28, m.d + pOuter * 0.94, apron);
    part.box(m.w * 0.28, m.h * 0.86, 0, 1.05, m.h * 0.28, m.d + pOuter * 0.94, apron);
    // 后背横带与蝴蝶结腰带
    part.box(0, m.h * 0.40, 0, m.waistW + pOuter * 1.02, 0.85, m.waistD + pOuter * 1.02, apron);
    part.box(0, m.h * 0.40, -(m.waistD * 0.5 + pOuter * 0.65), 2.4, 1.15, 0.55, apronShade, false);

    // 3. 3 层 A 字微蓬阶梯裙摆（自然柔和扩张，麦黄底裙 + 正面立体纯白大围裙）
    part.box(0, m.h * 0.12, 0, m.hipW + tailPad * 0.78, m.h * 0.34, m.hipD + tailPad * 0.78, wheat);
    part.box(0, m.h * 0.12, 0.22, m.hipW * 0.86 + tailPad * 0.68, m.h * 0.32, m.hipD + tailPad * 0.68, apron);
    part.box(0, -m.h * 0.16, 0, m.hipW + tailPad * 1.34, m.h * 0.34, m.hipD + tailPad * 1.24, wheat);
    part.box(0, -m.h * 0.14, 0.28, m.hipW * 0.84 + tailPad * 1.12, m.h * 0.32, m.hipD + tailPad * 1.02, apron);
    part.box(0, -m.h * 0.42, 0, m.hipW + tailPad * 1.82, m.h * 0.28, m.hipD + tailPad * 1.66, wheat);
    part.box(0, -m.h * 0.54, 0, m.hipW + tailPad * 1.88, 0.44, m.hipD + tailPad * 1.72, wheatShade);
    part.box(0, -m.h * 0.34, 0.32, m.hipW * 0.82 + tailPad * 1.36, m.h * 0.24, m.hipD + tailPad * 1.24, apron);

    // 4. 贴面微细节（outlined=false）
    const fzChest = m.d * 0.5 + pOuter * 0.56;
    const fzSkirt = (m.hipD + tailPad * 0.72) * 0.5 + 0.26;
    // 领口草莓红饱满蝴蝶结
    part.box(-0.72, m.h * 0.88, fzChest + 0.14, 1.15, 0.78, 0.32, redBow, false);
    part.box(0.72, m.h * 0.88, fzChest + 0.14, 1.15, 0.78, 0.32, redBow, false);
    part.box(0, m.h * 0.88, fzChest + 0.20, 0.55, 0.55, 0.34, shadeHex(redBow, 0.82), false);
    // 围裙腹部大贴袋
    part.box(0, m.h * 0.12, fzSkirt + 0.10, m.hipW * 0.62, 1.85, 0.24, apronShade, false);
    // 贴袋左角（-X）斜露浅木色小擀面杖头
    part.box(-m.hipW * 0.20, m.h * 0.24, fzSkirt + 0.18, 0.68, 1.15, 0.34, wood, false);
    part.box(-m.hipW * 0.20, m.h * 0.31, fzSkirt + 0.18, 0.42, 0.52, 0.34, shadeHex(wood, 0.82), false);
    // 贴袋右侧两小块浅灰白“面粉印”
    part.box(m.hipW * 0.18, m.h * 0.08, fzSkirt + 0.22, 0.72, 0.52, 0.12, flour, false);
    part.box(m.hipW * 0.28, -m.h * 0.02, fzSkirt + 0.22, 0.52, 0.42, 0.12, flour, false);
  }

  // --- [npc_02 麦琪 · 形态B] 暖麦黄连衣裙 + 米白针织小披肩 ---
  else if (topId === "npc_baker_casual_dress") {
    const wheat = 0xf4c96b;
    const wheatShade = 0xdcae4e;
    const knit = 0xfaf6ee;
    const knitTrim = 0xe8dfd0;
    const berry = 0xd94e4e;
    const leaf = 0x68b85c;

    // 底裙上身
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, wheat);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, wheat);
    // 米白色短款针织小开衫/披肩（OUTER，前敞怀露出暖麦黄内裙）
    part.box(-m.w * 0.30, m.h * 0.76, -0.02, m.w * 0.44 + pOuter * 0.52, m.h * 0.42, m.d + pOuter * 0.96, knit);
    part.box(m.w * 0.30, m.h * 0.76, -0.02, m.w * 0.44 + pOuter * 0.52, m.h * 0.42, m.d + pOuter * 0.96, knit);
    part.box(0, m.h * 0.76, -m.d * 0.22, m.w + pOuter * 0.96, m.h * 0.44, m.d * 0.58 + pOuter * 0.48, knit);
    part.box(0, m.h * 0.55, 0, m.waistW + pOuter * 0.85, 0.48, m.waistD + pOuter * 0.85, knitTrim);

    // 收腰蝴蝶结腰带 + 3 层阶梯扩张 A 字暖麦黄长裙摆
    part.box(0, m.h * 0.36, 0, m.waistW + pBase + 0.30, 0.76, m.waistD + pBase + 0.30, wheatShade);
    part.box(0, m.h * 0.36, m.waistD * 0.5 + pBase * 0.62, 1.65, 0.85, 0.26, wheatShade, false);
    part.box(0, m.h * 0.12, 0, m.hipW + tailPad * 0.78, m.h * 0.34, m.hipD + tailPad * 0.78, wheat);
    part.box(0, -m.h * 0.16, 0, m.hipW + tailPad * 1.36, m.h * 0.34, m.hipD + tailPad * 1.26, wheat);
    part.box(0, -m.h * 0.42, 0, m.hipW + tailPad * 1.88, m.h * 0.28, m.hipD + tailPad * 1.72, wheat);
    part.box(0, -m.h * 0.54, 0, m.hipW + tailPad * 1.94, 0.44, m.hipD + tailPad * 1.78, wheatShade);

    // 醒目放大草莓胸针（红果 + 绿叶 + 顶部小白花，outlined=false）
    const fz = m.d * 0.5 + pOuter * 0.56;
    part.box(m.w * 0.26, m.h * 0.74, fz + 0.14, 0.88, 0.96, 0.28, berry, false);
    part.box(m.w * 0.26, m.h * 0.83, fz + 0.18, 0.78, 0.34, 0.24, leaf, false);
    part.box(m.w * 0.26, m.h * 0.86, fz + 0.22, 0.42, 0.36, 0.20, 0xffffff, false);
  }

  // --- [npc_03 托比] 向日葵亮黄 T 恤 + 天蓝工装背带肚兜 ---
  else if (topId === "npc_toby_overalls") {
    const yellow = 0xffd147;
    const blue = 0x4a89dc;
    const blueDark = 0x3a73bf;
    const shellPink = 0xffd6e0;

    // 1. 亮黄短袖 T 恤（BASE_CLOTH）
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.46, m.d + pBase, yellow);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, yellow);
    // 2. 天蓝工装背带肚兜（OUTER）
    part.box(0, m.h * 0.52, m.d * 0.24, m.w * 0.66 + pOuter * 0.42, m.h * 0.42, m.d * 0.52 + pOuter * 0.48, blue);
    part.box(0, m.h * 0.34, 0, m.waistW + pOuter * 0.90, m.h * 0.26, m.waistD + pOuter * 0.90, blue);
    // 两条背带
    part.box(-m.w * 0.26, m.h * 0.80, 0, 1.05, m.h * 0.38, m.d + pOuter * 0.92, blue);
    part.box(m.w * 0.26, m.h * 0.80, 0, 1.05, m.h * 0.38, m.d + pOuter * 0.92, blue);

    // 3. 贴面微细节（outlined=false）
    const fz = m.d * 0.5 + pOuter * 0.54;
    // 2 颗亮白大圆扣
    part.box(-m.w * 0.26, m.h * 0.68, fz + 0.14, 0.58, 0.58, 0.22, 0xffffff, false);
    part.box(m.w * 0.26, m.h * 0.68, fz + 0.14, 0.58, 0.58, 0.22, 0xffffff, false);
    // 胸口肚兜口袋 + 粉白海螺尖
    part.box(0, m.h * 0.50, fz + 0.10, m.w * 0.48, 1.35, 0.20, blueDark, false);
    part.box(0.35, m.h * 0.60, fz + 0.16, 0.72, 0.68, 0.24, shellPink, false);
    part.box(0.50, m.h * 0.66, fz + 0.18, 0.42, 0.42, 0.22, 0xfff5f8, false);
  }

  // --- [npc_04 克莱儿 · 形态A] 白百合花房田园长裙（三层阶梯 A 字裙摆 + 象牙白蕾丝衬裙 + 蓝宝石吊坠） ---
  else if (topId === "npc_florist_gown") {
    const ivory = 0xf7f1e5;
    const lace = 0xfefbf4;
    const sage = 0x89a67d;
    const sageLight = 0xa7c29b;
    const forestBelt = 0x3b523e;
    const brass = 0xdba954;
    const gemBlue = 0x6ea0db;

    // 1. 象牙白衬衣上身（BASE_CLOTH）
    part.box(0, m.h * 0.95, 0, m.w * 0.50, 0.76, m.d * 0.64, ivory);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.46, m.d + pBase, ivory);
    // 2. 鼠尾草绿背带田园胸衣 + 双肩背带 + 深森绿腰带黄铜扣
    part.box(0, m.h * 0.54, 0, m.w * 0.94 + pOuter * 0.78, m.h * 0.34, m.d + pOuter * 0.78, sage);
    const fz = m.d * 0.5 + pOuter * 0.44;
    part.box(-m.w * 0.26, m.h * 0.80, fz, 0.62, m.h * 0.32, 0.24, sage, false);
    part.box(m.w * 0.26, m.h * 0.80, fz, 0.62, m.h * 0.32, 0.24, sage, false);
    part.box(-m.w * 0.26, m.h * 0.68, fz + 0.08, 0.34, 0.34, 0.16, brass, false);
    part.box(m.w * 0.26, m.h * 0.68, fz + 0.08, 0.34, 0.34, 0.16, brass, false);
    // 颈间小蓝宝石方吊坠
    part.box(0, m.h * 0.84, fz + 0.08, 0.66, 0.76, 0.20, brass, false);
    part.box(0, m.h * 0.84, fz + 0.16, 0.42, 0.50, 0.16, gemBlue, false);
    // 深森绿束腰皮带 + 黄铜方扣 + 右侧轻盈米白飘带
    part.box(0, m.h * 0.36, 0, m.waistW + pOuter * 0.94, 1.05, m.waistD + pOuter * 0.94, forestBelt);
    part.box(0, m.h * 0.36, m.waistD * 0.5 + pOuter * 0.54, 0.95, 0.88, 0.24, brass, false);
    part.box(m.waistW * 0.52 + 0.38, m.h * 0.14, 0.2, 0.62, 2.65, 0.56, ivory, false);

    // 3. 三层阶梯柔和扩张 A 字长裙摆 + 底层象牙白双层蕾丝衬裙
    part.box(0, m.h * 0.12, 0, m.hipW + tailPad * 0.78, m.h * 0.34, m.hipD + tailPad * 0.78, sage);
    part.box(0, -m.h * 0.18, 0, m.hipW + tailPad * 1.38, m.h * 0.34, m.hipD + tailPad * 1.28, sage);
    part.box(0, -m.h * 0.46, 0, m.hipW + tailPad * 1.92, m.h * 0.30, m.hipD + tailPad * 1.76, sage);
    // 鼠尾草浅绿碎花饰边 + 象牙白荷叶蕾丝裙底
    part.box(0, -m.h * 0.56, 0, m.hipW + tailPad * 1.96, 0.28, m.hipD + tailPad * 1.80, sageLight, false);
    part.box(0, -m.h * 0.66, 0, m.hipW + tailPad * 2.08, 0.62, m.hipD + tailPad * 1.92, lace);
  }

  // --- [npc_04 克莱儿 · 形态B] 白绿机能风敞怀短外套（轻盈民用未来科技感 + 极光青工牌挂绳） ---
  else if (topId === "npc_claire_exoskeleton") {
    const innerDark = 0x263530; // 深森林墨绿高领打底衫
    const sage = 0x869e82;      // 鼠尾草绿机能外套主色（与立绘一致）
    const sageDark = 0x5c735a;
    const ivory = 0xf4efe4;     // 温暖象牙白拼色门襟与腰带
    const cyan = 0x4fdce8;      // 极光青挂绳与指示灯
    const brass = 0xd6b06b;

    // 1. 深森林绿高领修身打底衫（BASE_CLOTH）
    part.box(0, m.h * 0.98, 0, m.w * 0.48, 1.05, m.d * 0.62, innerDark);
    part.box(0, m.h * 0.74, 0, m.w + pBase, m.h * 0.46, m.d + pBase, innerDark);
    part.box(0, m.h * 0.36, 0, m.waistW + pBase, m.h * 0.42, m.waistD + pBase, innerDark);

    // 2. 鼠尾草绿拼象牙白宽松敞怀机能短外套（OUTER）
    part.box(-m.w * 0.35, m.h * 0.64, -0.02, m.w * 0.36 + pOuter * 0.54, m.h * 0.66, m.d + pOuter * 1.0, sage);
    part.box(m.w * 0.35, m.h * 0.64, -0.02, m.w * 0.36 + pOuter * 0.54, m.h * 0.66, m.d + pOuter * 1.0, sage);
    // 敞怀象牙白翻边门襟 + 立体小翻领
    part.box(-m.w * 0.16, m.h * 0.64, m.d * 0.5 + pOuter * 0.48, 0.72, m.h * 0.66, 0.38, ivory);
    part.box(m.w * 0.16, m.h * 0.64, m.d * 0.5 + pOuter * 0.48, 0.72, m.h * 0.66, 0.38, ivory);
    // 外套背部 + 象牙白/鼠尾草绿轻型立领兜帽
    part.box(0, m.h * 0.64, -m.d * 0.24, m.w + pOuter * 1.02, m.h * 0.66, m.d * 0.56 + pOuter * 0.48, sage);
    part.box(0, m.h * 0.94, -(m.d * 0.32 + pOuter * 0.38), m.w + pOuter * 1.08, 1.25, 1.55, sageDark);
    part.box(0, m.h * 0.96, -(m.d * 0.26 + pOuter * 0.28), m.w * 0.84, 0.82, 1.15, ivory);

    // 3. 分层微张机能外套下摆（象牙白衬层 + 鼠尾草绿外摆，上松下紧利落剪影）
    part.box(-(m.hipW * 0.40 + tailPad * 0.26), m.h * 0.04, 0.02, m.hipW * 0.42 + tailPad * 0.40, m.h * 0.50, m.hipD + tailPad * 0.82, sage);
    part.box(m.hipW * 0.40 + tailPad * 0.26, m.h * 0.04, 0.02, m.hipW * 0.42 + tailPad * 0.40, m.h * 0.50, m.hipD + tailPad * 0.82, sage);
    part.box(0, m.h * 0.04, -(m.hipD * 0.30 + tailPad * 0.30), m.hipW + tailPad * 1.0, m.h * 0.50, 1.08, sage);
    part.box(-(m.hipW * 0.40 + tailPad * 0.26), -m.h * 0.20, 0.02, m.hipW * 0.44 + tailPad * 0.44, 0.46, m.hipD + tailPad * 0.86, ivory);
    part.box(m.hipW * 0.40 + tailPad * 0.26, -m.h * 0.20, 0.02, m.hipW * 0.44 + tailPad * 0.44, 0.46, m.hipD + tailPad * 0.86, ivory);
    part.box(0, -m.h * 0.20, -(m.hipD * 0.30 + tailPad * 0.30), m.hipW + tailPad * 1.04, 0.46, 1.12, ivory);

    // 4. 温暖象牙白机能腰带 + 极光青挂绳与白色发光工牌（outlined=false）
    const fzBelt = m.waistD * 0.5 + pOuter * 0.56;
    part.box(0, m.h * 0.34, 0, m.waistW + pOuter * 1.12, 0.78, m.waistD + pOuter * 1.12, ivory);
    part.box(0, m.h * 0.34, fzBelt + 0.12, 1.05, 0.82, 0.22, brass, false);
    // 左前（-X）垂落极光青挂绳 + 白色工牌
    part.box(-m.waistW * 0.22, m.h * 0.14, fzBelt + 0.16, 0.36, 2.45, 0.16, cyan, false);
    part.box(-m.waistW * 0.26, -m.h * 0.09, fzBelt + 0.20, 1.32, 1.56, 0.22, ivory, false);
    part.box(-m.waistW * 0.26, -m.h * 0.06, fzBelt + 0.32, 0.84, 0.48, 0.12, cyan, false);
  }

  // --- [npc_05 雷恩 · 形态A] 赤膊炉火锻造工作装（完全裸露肩背胸肌 + 正面焦茶牛皮围裙 + 背面 X 型交叉粗皮带） ---
  else if (topId === "npc_blacksmith_bare_apron") {
    const leather = 0x5c331c;
    const leatherTrim = 0x381e10;
    const strap = 0x452514;
    const gold = 0xe8c468;
    const bandaid = 0xfff5ee;
    const tongs = 0xb4c3de;
    const tongsDark = 0x627085;

    // 注意：绝不画 BASE_CLOTH 衬衣，保持上胸、锁骨、双肩与整个后背完全裸露！
    const fz = m.d * 0.5 + pOuter * 0.45;
    const bz = -(m.d * 0.5 + pBase * 0.35);

    // 1. 裸露的左锁骨（-X）外侧下方贴一块防火星小白创可贴（避开肩带，outlined=false）
    part.box(-m.w * 0.10, m.h * 0.86, m.d * 0.5 + 0.12, 1.35, 0.52, 0.16, bandaid, false);
    part.box(-m.w * 0.10, m.h * 0.86, m.d * 0.5 + 0.16, 0.45, 0.42, 0.14, 0xf2d9c9, false);

    // 2. 正面厚重焦茶牛皮打铁围裙（从胸口中线 y=0.72 垂至膝上，下摆 tailPad 外扩防穿模）
    part.box(0, m.h * 0.52, m.d * 0.34, m.w * 0.78 + pOuter * 0.45, m.h * 0.42, m.d * 0.36 + pOuter * 0.45, leather);
    // 围裙顶边深褐包边
    part.box(0, m.h * 0.73, m.d * 0.34, m.w * 0.80 + pOuter * 0.48, 0.44, m.d * 0.38 + pOuter * 0.48, leatherTrim);
    // 围裙腰带绕过腰际
    part.box(0, m.h * 0.30, 0, m.waistW + pOuter * 0.96, 0.88, m.waistD + pOuter * 0.96, leatherTrim);
    // 过腰下摆（仅遮盖前侧与左右侧，外扩 tailPad 防裤腿穿模）
    part.box(0, -m.h * 0.04, m.hipD * 0.28 + 0.22, m.hipW + tailPad * 0.95, m.h * 0.62, m.hipD * 0.52 + tailPad * 0.52, leather);
    part.box(0, -m.h * 0.35, m.hipD * 0.28 + 0.22, m.hipW + tailPad * 0.98, 0.46, m.hipD * 0.54 + tailPad * 0.54, leatherTrim);

    // 3. 背面核心亮点：贴合肩顶翻越的粗皮带 + 赤裸后背交叉「X」形！
    const strapX = m.w * 0.32;
    // 紧贴肩顶翻越段（y = m.h + 0.16，完整包覆躯干肩顶不陷进去）
    part.box(-strapX, m.h + 0.16, 0, 0.86, 0.46, m.d + pBase * 0.82, strap);
    part.box(strapX, m.h + 0.16, 0, 0.86, 0.46, m.d + pBase * 0.82, strap);
    // 正面从肩顶严密连到围裙胸口顶边
    part.box(-strapX, m.h * 0.87, m.d * 0.5 + 0.22, 0.82, m.h * 0.28 + 0.18, 0.42, strap);
    part.box(strapX, m.h * 0.87, m.d * 0.5 + 0.22, 0.82, m.h * 0.28 + 0.18, 0.42, strap);
    // 背面从肩顶顺延向下，再交叉成 X 形连到腰带
    part.box(-strapX, m.h * 0.94, bz, 0.86, m.h * 0.14 + 0.16, 0.42, strap);
    part.box(strapX, m.h * 0.94, bz, 0.86, m.h * 0.14 + 0.16, 0.42, strap);
    const xSteps: Array<[number, number]> = [
      [-0.30, 0.84],
      [-0.16, 0.71],
      [0.0, 0.58],
      [0.16, 0.45],
      [0.30, 0.34],
    ];
    for (const [xr, yr] of xSteps) {
      part.box(m.w * xr, m.h * yr, bz, 0.95, 1.10, 0.38, strap);
      part.box(-m.w * xr, m.h * yr, bz, 0.95, 1.10, 0.38, strap);
    }
    // 背部 X 交叉中心亮黄铜圆环扣（outlined=false）
    part.box(0, m.h * 0.58, bz - 0.22, 1.15, 1.15, 0.26, gold, false);
    part.box(0, m.h * 0.58, bz - 0.26, 0.52, 0.52, 0.24, strap, false);

    // 4. 正面贴面微细节（outlined=false）：4 颗黄铜铆钉 + 腹部皮环斜插暗银锻造火钳
    for (const [rx, ry] of [
      [-m.w * 0.30, m.h * 0.68],
      [m.w * 0.30, m.h * 0.68],
      [-m.w * 0.30, m.h * 0.38],
      [m.w * 0.30, m.h * 0.38],
    ]) {
      part.box(rx, ry, fz + 0.12, 0.42, 0.42, 0.18, gold, false);
    }
    // 腹部横向工具皮环 + 斜插暗银锻造火钳
    const tz = (m.hipD * 0.52 + tailPad * 0.52) * 0.5 + m.hipD * 0.28 + 0.28;
    part.box(0, m.h * 0.16, tz, m.hipW * 0.68, 0.52, 0.22, leatherTrim, false);
    part.box(m.hipW * 0.16, m.h * 0.24, tz + 0.14, 0.46, 1.35, 0.20, tongs, false);
    part.box(m.hipW * 0.24, m.h * 0.24, tz + 0.14, 0.42, 1.25, 0.20, tongsDark, false);
    part.box(m.hipW * 0.20, m.h * 0.08, tz + 0.12, 0.56, 1.15, 0.20, tongs, false);
  }

  // --- [npc_05 雷恩 · 形态B] 下工 / 酒馆街头机车常服（炭黑修身背心 + 暗酒红高立领短夹克 + 银拉链） ---
  else if (topId === "npc_renn_jacket") {
    const tank = 0x22252a;
    const jacketRed = 0x872729;
    const jacketDark = 0x5c191c;
    const strapCream = 0xddd2c0;
    const silver = 0xd8e0eb;

    // 1. 炭黑微露锁骨修身背心
    part.box(0, m.h * 0.64, 0, m.w + pBase, m.h * 0.42, m.d + pBase, tank);
    part.box(0, m.h * 0.38, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, tank);
    // 2. 暗酒红敞怀机车短夹克（OUTER，提亮酒红避免发黑）
    part.box(-m.w * 0.34, m.h * 0.66, -0.02, m.w * 0.40 + pOuter * 0.54, m.h * 0.64, m.d + pOuter * 0.98, jacketRed);
    part.box(m.w * 0.34, m.h * 0.66, -0.02, m.w * 0.40 + pOuter * 0.54, m.h * 0.64, m.d + pOuter * 0.98, jacketRed);
    part.box(0, m.h * 0.66, -m.d * 0.22, m.w + pOuter * 0.98, m.h * 0.64, m.d * 0.58 + pOuter * 0.48, jacketRed);
    // 标志性外凸高立领（左右敞开 V 口 + 背部挺括立领）
    part.box(0, m.h * 0.98, -(m.d * 0.24 + pOuter * 0.22), m.w * 0.92 + pOuter * 0.88, 1.38, 1.45, jacketRed);
    part.box(-m.w * 0.36, m.h * 0.98, m.d * 0.12, 1.15, 1.32, m.d * 0.72, jacketDark);
    part.box(m.w * 0.36, m.h * 0.98, m.d * 0.12, 1.15, 1.32, m.d * 0.72, jacketDark);
    // 下摆收边 + 门襟银色拉链 + 胸前浅米皮带扣细节（outlined=false）
    part.box(0, m.h * 0.34, -0.04, m.waistW + pOuter * 1.0, 0.52, m.waistD + pOuter * 1.0, jacketDark);
    const fz = m.d * 0.5 + pOuter * 0.55;
    part.box(-m.w * 0.15, m.h * 0.66, fz + 0.08, 0.30, m.h * 0.60, 0.16, silver, false);
    part.box(m.w * 0.15, m.h * 0.66, fz + 0.08, 0.30, m.h * 0.60, 0.16, silver, false);
    part.box(m.w * 0.34, m.h * 0.64, fz + 0.10, 0.52, m.h * 0.44, 0.18, strapCream, false);
  }

  // --- [npc_06 瓦特 · 形态A] 卡其色多口袋磨坊工装夹克（外凸翻领 + 黄铜纽扣 + 笔袋 + 铭牌） ---
  else if (topId === "npc_engineer_jacket") {
    const tee = 0x263447;
    const khaki = 0xc29e68;
    const khakiDark = 0x9c7b4a;
    const collar = 0xa88552;
    const brass = 0xdba954;
    const penBlue = 0x3b8ef5;
    const silver = 0xdbe3ee;

    // 1. 深海蓝圆领薄衫内搭 + 小黄铜吊牌（BASE_CLOTH）
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, tee);
    part.box(0, m.h * 0.42, 0, m.waistW + pBase, m.h * 0.34, m.waistD + pBase, tee);
    part.box(0, m.h * 0.76, m.d * 0.5 + pBase * 0.56, 0.52, 0.72, 0.14, brass, false);
    // 2. 卡其色厚帆布敞怀多袋工装夹克（OUTER）
    part.box(-m.w * 0.33, m.h * 0.60, -0.02, m.w * 0.40 + pOuter * 0.54, m.h * 0.72, m.d + pOuter * 1.0, khaki);
    part.box(m.w * 0.33, m.h * 0.60, -0.02, m.w * 0.40 + pOuter * 0.54, m.h * 0.72, m.d + pOuter * 1.0, khaki);
    part.box(0, m.h * 0.60, -m.d * 0.22, m.w + pOuter * 1.0, m.h * 0.72, m.d * 0.58 + pOuter * 0.50, khaki);
    // 立体外凸卡其翻领
    part.box(0, m.h * 0.94, -m.d * 0.14, m.w * 0.94 + pOuter * 0.94, 1.12, m.d * 0.80 + pOuter * 0.72, collar);

    // 3. 立体胸袋 + 蓝测电笔与金属测量笔 + 门襟黄铜扣（outlined=false）
    const fz = m.d * 0.5 + pOuter * 0.55;
    part.box(m.w * 0.32, m.h * 0.68, fz + 0.12, 1.85, 1.65, 0.32, khakiDark, false);
    part.box(m.w * 0.38, m.h * 0.82, fz + 0.18, 0.32, 0.92, 0.18, penBlue, false);
    part.box(m.w * 0.28, m.h * 0.80, fz + 0.18, 0.34, 0.84, 0.18, silver, false);
    part.box(-m.w * 0.32, m.h * 0.66, fz + 0.12, 1.75, 1.55, 0.28, khakiDark, false);
    // 门襟黄铜纽扣
    for (const yr of [0.76, 0.58, 0.40]) {
      part.box(m.w * 0.15, m.h * yr, fz + 0.10, 0.34, 0.34, 0.14, brass, false);
    }
  }

  // --- [npc_06 瓦特 · 形态B] 深海蓝宽松连帽卫衣（堆叠立体帽兜 + 米白抽绳 + 袋鼠口袋 + 下摆白内搭） ---
  else if (topId === "npc_watt_hoodie") {
    const navy = 0x2c3b55;
    const navyShade = 0x222f45;
    const navyPocket = 0x354766;
    const cream = 0xefe7d6;
    const patchGold = 0xc99c5b;

    // 1. 宽松柔软版型卫衣主体（OUTER 稍厚，区别于硬挺工装）
    part.box(0, m.h * 0.76, 0, m.w + pOuter * 1.02, m.h * 0.48, m.d + pOuter * 1.02, navy);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 1.08, m.h * 0.38, m.waistD + pOuter * 1.08, navy);
    // 2. 后颈堆叠立体帽兜（侧/背面辨识度极高）
    part.box(0, m.h * 0.94, -(m.d * 0.36 + pOuter * 0.48), m.w * 0.98 + pOuter * 0.5, 1.85, 2.35, navyShade);
    part.box(0, m.h * 0.98, -(m.d * 0.24 + pOuter * 0.30), m.w * 0.78, 1.25, 1.35, navyPocket);
    // 3. 罗纹收口 + 露出一角米白内搭衣摆
    part.box(0, m.h * 0.25, 0, m.waistW + pOuter * 1.02, 0.58, m.waistD + pOuter * 1.02, navyShade);
    part.box(0, m.h * 0.17, 0.08, m.waistW + pOuter * 0.88, 0.44, m.waistD + pOuter * 0.88, cream);
    // 4. 腹前立体一体式袋鼠口袋 + 两条米白抽绳 + 左下角小棕布标（outlined=false）
    const fz = m.d * 0.5 + pOuter * 0.56;
    part.box(0, m.h * 0.44, fz + 0.14, m.waistW * 0.78, 2.05, 0.38, navyPocket, false);
    part.box(-0.82, m.h * 0.78, fz + 0.14, 0.30, 1.95, 0.18, cream, false);
    part.box(0.82, m.h * 0.78, fz + 0.14, 0.30, 1.95, 0.18, cream, false);
    part.box(-m.waistW * 0.34, m.h * 0.30, fz + 0.14, 0.62, 0.52, 0.14, patchGold, false);
  }

  // --- [npc_07 薇拉] 学院深蓝长款针织开衫（垂至大腿+立体口袋） + 暗酒红领结 + 三层格纹过膝长裙 ---
  else if (topId === "npc_librarian_cardigan") {
    const shirt = 0xf7f4ec;
    const navy = 0x2c334a;
    const navyPocket = 0x39425e;
    const bowRed = 0x7d2635;
    const gold = 0xdba954;
    const skirtBase = 0x52525c;
    const plaidMid = 0x696873;
    const plaidSoft = 0x7c7880;

    // 1. 象牙白尖领衬衫（BASE_CLOTH）
    part.box(0, m.h * 0.96, 0, m.w * 0.50, 0.80, m.d * 0.64, shirt);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, shirt);

    // 2. 深学院蓝长款针织开衫（左右独立衣片延长至大腿中上部 + 背部延长）
    part.box(-m.w * 0.32, m.h * 0.62, -0.02, m.w * 0.40 + pOuter * 0.48, m.h * 0.70, m.d + pOuter * 0.94, navy);
    part.box(m.w * 0.32, m.h * 0.62, -0.02, m.w * 0.40 + pOuter * 0.48, m.h * 0.70, m.d + pOuter * 0.94, navy);
    part.box(0, m.h * 0.62, -m.d * 0.22, m.w + pOuter * 0.94, m.h * 0.70, m.d * 0.58 + pOuter * 0.46, navy);
    // 开衫延展下摆（左右独立垂落过胯至大腿，露出中间格纹裙）
    part.box(-(m.hipW * 0.38 + tailPad * 0.28), m.h * 0.04, 0.06, m.hipW * 0.38 + tailPad * 0.36, m.h * 0.52, m.hipD + tailPad * 0.94, navy);
    part.box(m.hipW * 0.38 + tailPad * 0.28, m.h * 0.04, 0.06, m.hipW * 0.38 + tailPad * 0.36, m.h * 0.52, m.hipD + tailPad * 0.94, navy);
    part.box(0, m.h * 0.04, -(m.hipD * 0.30 + tailPad * 0.32), m.hipW + tailPad * 1.02, m.h * 0.52, 1.15, navy);

    // 3. 贴面微细节（outlined=false）：暗酒红丝绒领结 + 馆徽胸针 + 开衫双立体大口袋
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-0.62, m.h * 0.88, m.d * 0.5 + pBase * 0.52 + 0.14, 0.92, 0.64, 0.24, bowRed, false);
    part.box(0.62, m.h * 0.88, m.d * 0.5 + pBase * 0.52 + 0.14, 0.92, 0.64, 0.24, bowRed, false);
    part.box(0, m.h * 0.88, m.d * 0.5 + pBase * 0.52 + 0.18, 0.44, 0.44, 0.26, shadeHex(bowRed, 0.78), false);
    // 图书馆馆徽金书本胸针
    part.box(-m.w * 0.30, m.h * 0.74, fz + 0.12, 0.92, 0.72, 0.18, gold, false);
    // 两侧外凸针织口袋
    const pz = (m.hipD + tailPad * 0.94) * 0.5 + 0.14;
    part.box(-(m.hipW * 0.38 + tailPad * 0.26), m.h * 0.08, pz, 1.65, 1.65, 0.34, navyPocket, false);
    part.box(m.hipW * 0.38 + tailPad * 0.26, m.h * 0.08, pz, 1.65, 1.65, 0.34, navyPocket, false);

    // 4. 三层阶梯过膝 A 字低对比灰格纹长裙
    part.box(0, m.h * 0.08, 0, m.hipW + tailPad * 0.76, m.h * 0.36, m.hipD + tailPad * 0.76, skirtBase);
    part.box(0, -m.h * 0.20, 0, m.hipW + tailPad * 1.32, m.h * 0.34, m.hipD + tailPad * 1.22, skirtBase);
    part.box(0, -m.h * 0.46, 0, m.hipW + tailPad * 1.82, m.h * 0.28, m.hipD + tailPad * 1.66, skirtBase);
    const sz2 = (m.hipD + tailPad * 1.22) * 0.5 + 0.10;
    const sz3 = (m.hipD + tailPad * 1.66) * 0.5 + 0.10;
    part.box(0, -m.h * 0.18, sz2, m.hipW + tailPad * 1.26, 0.24, 0.14, plaidSoft, false);
    part.box(0, -m.h * 0.42, sz3, m.hipW + tailPad * 1.76, 0.24, 0.14, plaidSoft, false);
    for (const ox of [-2.4, 0, 2.4]) {
      part.box(ox, -m.h * 0.44, sz3, 0.24, m.h * 0.26, 0.14, plaidMid, false);
    }
  }

  // --- [npc_08 玛茜] 暖砖红完整交错格纹衬衫 + 深靛蓝牛仔背带工装（记事本+干草+腰间擦手巾） ---
  else if (topId === "npc_ranch_overalls") {
    const plaidRed = 0xb84637;
    const plaidCream = 0xf2e4cf;
    const plaidDark = 0x7d2a20;
    const denim = 0x3d5c85;
    const denimDark = 0x2a4263;
    const gold = 0xdba954;
    const hay = 0xebd065;
    const notebook = 0xa87c4f;

    // 1. 暖砖红完整横纵交错格子衬衫（BASE_CLOTH）
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.46, m.d + pBase, plaidRed);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, plaidRed);
    const fzShirt = m.d * 0.5 + pBase * 0.52;
    part.box(0, m.h * 0.80, fzShirt, m.w + pBase * 0.6, 0.28, 0.12, plaidCream, false);
    part.box(0, m.h * 0.62, fzShirt, m.w + pBase * 0.6, 0.28, 0.12, plaidCream, false);
    for (const ox of [-m.w * 0.34, 0, m.w * 0.34]) {
      part.box(ox, m.h * 0.74, fzShirt + 0.02, 0.26, m.h * 0.42, 0.12, plaidDark, false);
    }

    // 2. 提亮牛仔背带肚兜（OUTER）
    part.box(0, m.h * 0.54, m.d * 0.26, m.w * 0.70 + pOuter * 0.44, m.h * 0.42, m.d * 0.50 + pOuter * 0.48, denim);
    part.box(0, m.h * 0.34, 0, m.waistW + pOuter * 0.92, m.h * 0.26, m.waistD + pOuter * 0.92, denim);
    const sx = m.w * 0.28;
    part.box(-sx, m.h + 0.16, 0, 0.95, 0.46, m.d + pOuter * 0.92, denim);
    part.box(sx, m.h + 0.16, 0, 0.95, 0.46, m.d + pOuter * 0.92, denim);
    part.box(-sx, m.h * 0.84, m.d * 0.5 + pBase * 0.62, 0.92, m.h * 0.32, 0.42, denim);
    part.box(sx, m.h * 0.84, m.d * 0.5 + pBase * 0.62, 0.92, m.h * 0.32, 0.42, denim);
    part.box(-sx, m.h * 0.68, -(m.d * 0.5 + pBase * 0.62), 0.92, m.h * 0.66, 0.42, denim);
    part.box(sx, m.h * 0.68, -(m.d * 0.5 + pBase * 0.62), 0.92, m.h * 0.66, 0.42, denim);

    // 3. 立体黄铜扣 + 胸口厚实大口袋（牛皮纸记事本 + 金黄干草）+ 左侧腰间红条纹擦手布
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-sx, m.h * 0.70, fz + 0.14, 0.62, 0.62, 0.28, gold, false);
    part.box(sx, m.h * 0.70, fz + 0.14, 0.62, 0.62, 0.28, gold, false);
    part.box(0, m.h * 0.50, fz + 0.14, m.w * 0.58, 1.78, 0.36, denimDark, false);
    part.box(m.w * 0.14, m.h * 0.64, fz + 0.20, 0.36, 1.05, 0.22, hay, false);
    part.box(m.w * 0.21, m.h * 0.66, fz + 0.20, 0.30, 0.92, 0.20, shadeHex(hay, 0.88), false);
    part.box(-m.w * 0.10, m.h * 0.63, fz + 0.20, 1.05, 0.88, 0.26, notebook, false);
    // 左腰垂挂红条纹牧场毛巾
    part.box(-(m.hipW * 0.5 + pOuter * 0.62), m.h * 0.14, 0.25, 0.68, 2.35, 1.15, plaidCream, false);
    part.box(-(m.hipW * 0.5 + pOuter * 0.86), m.h * 0.04, 0.25, 0.24, 0.34, 1.18, plaidRed, false);
  }

  // --- [npc_09 海克] 蓝白条纹海魂衫 + 深藏青双排扣航海短大衣 + 左肩立体盘绳 ---
  else if (topId === "npc_sailor_coat") {
    const white = 0xf4f2eb;
    const seaBlue = 0x2c5c94;
    const coatNavy = 0x263957;
    const coatLapel = 0x1a2840;
    const gold = 0xdba954;
    const rope = 0xd6bd8d;
    const ropeDark = 0xb59862;

    // 1. 内搭蓝白横条纹海魂衫（BASE_CLOTH）
    const stripeH = (m.h * 0.72) / 8;
    for (let i = 0; i < 8; i++) {
      const sy = m.h * 0.28 + stripeH * (i + 0.5);
      const col = i % 2 === 0 ? seaBlue : white;
      const w = i >= 4 ? m.w + pBase : m.waistW + pBase;
      const d = i >= 4 ? m.d + pBase : m.waistD + pBase;
      part.box(0, sy, 0, w, stripeH + 0.04, d, col);
    }

    // 2. 提亮深藏青双排扣敞怀航海短大衣（OUTER + 过腰下摆 tailPad 外扩）
    part.box(-m.w * 0.35, m.h * 0.64, -0.02, m.w * 0.38 + pOuter * 0.54, m.h * 0.68, m.d + pOuter * 1.04, coatNavy);
    part.box(m.w * 0.35, m.h * 0.64, -0.02, m.w * 0.38 + pOuter * 0.54, m.h * 0.68, m.d + pOuter * 1.04, coatNavy);
    part.box(0, m.h * 0.64, -m.d * 0.24, m.w + pOuter * 1.04, m.h * 0.68, m.d * 0.58 + pOuter * 0.50, coatNavy);
    part.box(0, m.h * 0.94, -m.d * 0.12, m.w * 0.96 + pOuter * 0.98, 1.22, m.d * 0.88 + pOuter * 0.82, coatLapel);
    part.box(-(m.hipW * 0.38 + tailPad * 0.26), m.h * 0.06, -0.04, m.hipW * 0.44 + tailPad * 0.42, m.h * 0.48, m.hipD + tailPad * 0.84, coatNavy);
    part.box(m.hipW * 0.38 + tailPad * 0.26, m.h * 0.06, -0.04, m.hipW * 0.44 + tailPad * 0.42, m.h * 0.48, m.hipD + tailPad * 0.84, coatNavy);
    part.box(0, m.h * 0.06, -(m.hipD * 0.32 + tailPad * 0.30), m.hipW + tailPad * 1.02, m.h * 0.48, 1.15, coatNavy);

    // 3. 双排金色大铜扣 + 左肩多层错落立体盘绳（打破对称轮廓，强化水手身份）
    const fz = m.d * 0.5 + pOuter * 0.58;
    for (const yr of [0.74, 0.54, 0.34]) {
      part.box(-m.w * 0.24, m.h * yr, fz + 0.12, 0.56, 0.56, 0.22, gold, false);
      part.box(m.w * 0.24, m.h * yr, fz + 0.12, 0.56, 0.56, 0.22, gold, false);
    }
    const rx = -m.w * 0.42;
    part.box(rx, m.h + 0.36, 0.08, 1.85, 0.92, m.d + pOuter * 1.25, rope);
    part.box(rx - 0.12, m.h * 0.72, fz + 0.36, 1.65, 3.65, 0.92, rope);
    part.box(rx - 0.12, m.h * 0.72, fz + 0.84, 0.42, 3.55, 0.18, ropeDark, false);
    part.box(rx - 0.12, m.h * 0.72, -(m.d * 0.5 + pOuter * 0.76), 1.65, 3.35, 0.88, rope);
  }

  // --- [npc_10 贝儿] 珊瑚亮橙短袖 T 恤 + 清晰海蓝船锚 + 鼓囊贝壳帆布挎包 ---
  else if (topId === "npc_belle_tshirt") {
    const coral = 0xe86b51;
    const cream = 0xf7efe0;
    const anchorBlue = 0x2c5c94;
    const bagTan = 0xd6ba8d;
    const bagDark = 0xa88a5b;
    const strap = 0x7d5736;
    const shellPink = 0xf5a9b8;

    // 1. 珊瑚亮橙短袖 T 恤（BASE_CLOTH）+ 米白撞色领口
    part.box(0, m.h * 0.95, 0, m.w * 0.58, 0.62, m.d * 0.70, cream);
    part.box(0, m.h * 0.74, 0, m.w + pBase, m.h * 0.46, m.d + pBase, coral);
    part.box(0, m.h * 0.42, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, coral);

    // 2. 清晰深海蓝船锚 + 斜背皮革肩带 + 鼓囊贝壳帆布挎包（outlined=false/true）
    const fz = m.d * 0.5 + pBase * 0.55;
    part.box(0, m.h * 0.66, fz + 0.12, 0.42, 1.55, 0.16, anchorBlue, false);
    part.box(0, m.h * 0.76, fz + 0.12, 1.25, 0.30, 0.16, anchorBlue, false);
    part.box(0, m.h * 0.54, fz + 0.12, 1.55, 0.34, 0.16, anchorBlue, false);
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      part.box(m.w * (0.30 - t * 0.65), m.h * (0.86 - t * 0.56), fz + 0.18, 0.62, 0.92, 0.18, strap, false);
    }
    const bx = -(m.hipW * 0.5 + pOuter * 0.68);
    part.box(bx, m.h * 0.18, 0.35, 1.75, 2.05, 2.05, bagTan);
    part.box(bx - 0.15, m.h * 0.24, 0.35, 1.55, 0.85, 2.12, bagDark, false);
    part.box(bx - 0.15, m.h * 0.38, 0.72, 0.72, 0.78, 0.62, shellPink, false);
    part.box(bx - 0.15, m.h * 0.36, -0.05, 0.68, 0.72, 0.58, 0xfff0f3, false);
  }

  // --- [npc_11 奥古斯] 提亮酒红丝绒双排扣礼服西装 + 暗棕格纹马甲（严格左右对称！） ---
  else if (topId === "npc_mayor_suit") {
    const shirt = 0xfaf7f0;
    const vest = 0x634733;
    const velvet = 0x7d2633;
    const lapel = 0x541822;
    const gold = 0xdba954;

    // 1. 象牙白礼服衬衫 + 暖棕格纹马甲（BASE_CLOTH）
    part.box(0, m.h * 0.96, 0, m.w * 0.50, 0.85, m.d * 0.64, shirt);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(0, m.h * 0.46, 0, m.waistW + pBase, m.h * 0.38, m.waistD + pBase, vest);
    // 2. 提亮酒红丝绒礼服外套（避免游戏光照下发黑）
    part.box(-m.w * 0.35, m.h * 0.64, -0.02, m.w * 0.38 + pOuter * 0.52, m.h * 0.66, m.d + pOuter * 0.98, velvet);
    part.box(m.w * 0.35, m.h * 0.64, -0.02, m.w * 0.38 + pOuter * 0.52, m.h * 0.66, m.d + pOuter * 0.98, velvet);
    part.box(0, m.h * 0.64, -m.d * 0.24, m.w + pOuter * 0.98, m.h * 0.66, m.d * 0.58 + pOuter * 0.48, velvet);
    // 独立立体翻领 + 金细滚边
    part.box(-m.w * 0.20, m.h * 0.82, m.d * 0.5 + pOuter * 0.50, 1.15, m.h * 0.32, 0.42, lapel);
    part.box(m.w * 0.20, m.h * 0.82, m.d * 0.5 + pOuter * 0.50, 1.15, m.h * 0.32, 0.42, lapel);
    // 左右对称过腰礼服燕尾摆
    part.box(-(m.hipW * 0.46 + tailPad * 0.28), -m.h * 0.04, -0.18, 1.15, m.h * 0.58, m.hipD + tailPad * 0.62, velvet);
    part.box(m.hipW * 0.46 + tailPad * 0.28, -m.h * 0.04, -0.18, 1.15, m.h * 0.58, m.hipD + tailPad * 0.62, velvet);
    part.box(0, -m.h * 0.08, -(m.hipD * 0.5 + tailPad * 0.48), m.hipW + tailPad * 0.95, m.h * 0.66, 0.82, velvet);

    // 3. 绝对对称金色细节（宽大鎏金领结 + 双排金扣 + 怀表金链 + 折叠白手帕）
    const fz = m.d * 0.5 + pOuter * 0.58;
    part.box(-0.78, m.h * 0.90, m.d * 0.5 + pBase * 0.54 + 0.14, 1.15, 0.72, 0.28, gold, false);
    part.box(0.78, m.h * 0.90, m.d * 0.5 + pBase * 0.54 + 0.14, 1.15, 0.72, 0.28, gold, false);
    part.box(0, m.h * 0.90, m.d * 0.5 + pBase * 0.54 + 0.18, 0.48, 0.48, 0.30, shadeHex(gold, 0.80), false);
    for (const yr of [0.58, 0.42]) {
      part.box(-m.w * 0.22, m.h * yr, fz + 0.10, 0.48, 0.48, 0.18, gold, false);
      part.box(m.w * 0.22, m.h * yr, fz + 0.10, 0.48, 0.48, 0.18, gold, false);
    }
    part.box(-m.w * 0.12, m.h * 0.36, m.waistD * 0.5 + pBase * 0.55 + 0.14, 0.62, 0.28, 0.18, gold, false);
    part.box(m.w * 0.12, m.h * 0.36, m.waistD * 0.5 + pBase * 0.55 + 0.14, 0.62, 0.28, 0.18, gold, false);
    part.box(0, m.h * 0.40, m.waistD * 0.5 + pBase * 0.55 + 0.14, 0.52, 0.36, 0.18, gold, false);
    part.box(-m.w * 0.34, m.h * 0.72, fz + 0.12, 1.05, 0.58, 0.16, shirt, false);
    part.box(m.w * 0.34, m.h * 0.72, fz + 0.12, 0.86, 0.65, 0.18, gold, false);
  }

  // --- [npc_12 巴克] 提亮炭灰酒保马甲 + 暖棕厚实主厨半身围裙 + 独立垂挂红条白毛巾 ---
  else if (topId === "npc_tavern_boss_vest") {
    const shirt = 0xf5f2eb;
    const vest = 0x383a42;
    const bow = 0x8f292c;
    const brass = 0xdba954;
    const apron = 0x874e2d;
    const apronTrim = 0x5c331c;
    const towel = 0xf7f2e8;

    part.box(0, m.h * 0.96, 0, m.w * 0.52, 0.78, m.d * 0.66, shirt);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(-m.w * 0.28, m.h * 0.72, -0.02, m.w * 0.46 + pOuter * 0.46, m.h * 0.46, m.d + pOuter * 0.94, vest);
    part.box(m.w * 0.28, m.h * 0.72, -0.02, m.w * 0.46 + pOuter * 0.46, m.h * 0.46, m.d + pOuter * 0.94, vest);
    part.box(0, m.h * 0.46, 0, m.waistW + pOuter * 0.96, m.h * 0.30, m.waistD + pOuter * 0.96, vest);
    part.box(0, m.h * 0.72, -m.d * 0.22, m.w + pOuter * 0.94, m.h * 0.46, m.d * 0.56 + pOuter * 0.46, vest);

    // 提亮暖棕厚实主厨半身围裙 + 双前大口袋
    part.box(0, m.h * 0.32, 0, m.waistW + pOuter * 1.06, 0.90, m.waistD + pOuter * 1.06, apronTrim);
    part.box(0, -m.h * 0.04, 0.14, m.hipW + tailPad * 1.04, m.h * 0.64, m.hipD + tailPad * 0.94, apron);
    part.box(0, -m.h * 0.36, 0.14, m.hipW + tailPad * 1.08, 0.46, m.hipD + tailPad * 0.98, apronTrim);

    // 暗红双翼领结 + 3 颗黄铜扣 + 独立立体垂挂红条纹白毛巾 + 双大口袋
    part.box(-0.68, m.h * 0.89, m.d * 0.5 + pBase * 0.54 + 0.14, 1.02, 0.64, 0.26, bow, false);
    part.box(0.68, m.h * 0.89, m.d * 0.5 + pBase * 0.54 + 0.14, 1.02, 0.64, 0.26, bow, false);
    for (const yr of [0.64, 0.52, 0.40]) {
      part.box(0, m.h * yr, m.waistD * 0.5 + pOuter * 0.54 + 0.10, 0.46, 0.46, 0.18, brass, false);
    }
    const az = (m.hipD + tailPad * 0.94) * 0.5 + 0.26;
    // 独立实体垂挂擦杯毛巾（outlined=true，不再是贴片色块）
    part.box(m.hipW * 0.36, m.h * 0.04, az + 0.28, 1.55, 3.45, 0.62, towel);
    part.box(m.hipW * 0.36, -m.h * 0.14, az + 0.60, 1.56, 0.28, 0.12, bow, false);
    part.box(m.hipW * 0.36, -m.h * 0.20, az + 0.60, 1.56, 0.28, 0.12, bow, false);
    // 围裙立体前口袋 + 黄铜挂环
    part.box(-m.hipW * 0.16, m.h * 0.02, az + 0.06, 2.85, 2.05, 0.32, apronTrim, false);
    part.box(-m.hipW * 0.24, m.h * 0.26, az + 0.14, 0.72, 0.72, 0.20, brass, false);
  }

  // --- [npc_13 菲娅 · 形态A] 多彩鸡尾酒调酒师专属短马甲（曜石黑×宝石绯红 + 柑橘金/薄荷青滚边） ---
  else if (topId === "npc_bartender_vest_f") {
    const shirt = 0xffffff;
    const crimson = 0x8c1d2e;
    const black = 0x1c1e26;
    const neonRed = 0xff4769;
    const citrus = 0xffb833;
    const mint = 0x3de0c8;
    const silver = 0xe2e9fb;

    // 1. 立领修身白衬衫（BASE_CLOTH）
    part.box(0, m.h * 0.96, 0, m.w * 0.48, 0.82, m.d * 0.62, shirt);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, shirt);
    // 2. 曜石黑拼宝石绯红女款修身短马甲（OUTER）
    part.box(-m.w * 0.27, m.h * 0.72, -0.02, m.w * 0.46 + pOuter * 0.44, m.h * 0.44, m.d + pOuter * 0.88, black);
    part.box(m.w * 0.27, m.h * 0.72, -0.02, m.w * 0.46 + pOuter * 0.44, m.h * 0.44, m.d + pOuter * 0.88, crimson);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 0.90, m.h * 0.32, m.waistD + pOuter * 0.90, black);
    part.box(0, m.h * 0.72, -m.d * 0.22, m.w + pOuter * 0.88, m.h * 0.44, m.d * 0.56 + pOuter * 0.44, black);
    // 尖尾调酒师短马甲下摆 + 多彩鸡尾酒三色滚边（outlined=false）
    const fz = m.d * 0.5 + pOuter * 0.52;
    part.box(-m.w * 0.18, m.h * 0.80, fz + 0.04, 0.88, m.h * 0.28, 0.28, crimson);
    part.box(m.w * 0.18, m.h * 0.80, fz + 0.04, 0.88, m.h * 0.28, 0.28, black);
    // 下沿多彩鸡尾酒三色丝带条（日落红 + 柑橘金 + 薄荷青）
    part.box(-m.waistW * 0.30, m.h * 0.30, fz + 0.10, m.waistW * 0.34, 0.32, 0.16, neonRed, false);
    part.box(0, m.h * 0.30, fz + 0.10, m.waistW * 0.34, 0.32, 0.16, citrus, false);
    part.box(m.waistW * 0.30, m.h * 0.30, fz + 0.10, m.waistW * 0.34, 0.32, 0.16, mint, false);
    // 3. 贴面微细节（outlined=false）：多彩交叉领结 + 雪克壶彩果徽章 + 右腰开瓶器与彩色搅拌棒
    part.box(0, m.h * 0.86, m.d * 0.5 + pBase * 0.54 + 0.14, 1.48, 0.46, 0.22, neonRed, false);
    part.box(0, m.h * 0.86, m.d * 0.5 + pBase * 0.54 + 0.22, 0.48, 0.48, 0.20, mint, false);
    part.box(0, m.h * 0.78, m.d * 0.5 + pBase * 0.54 + 0.14, 0.52, 0.78, 0.22, black, false);
    // 左胸雪克壶与彩果徽章
    part.box(-m.w * 0.28, m.h * 0.68, fz + 0.14, 0.52, 0.88, 0.18, silver, false);
    part.box(-m.w * 0.21, m.h * 0.72, fz + 0.16, 0.42, 0.42, 0.16, citrus, false);
    part.box(-m.w * 0.21, m.h * 0.64, fz + 0.16, 0.42, 0.42, 0.16, mint, false);
    // 右腰银色开瓶器与彩色鸡尾酒搅拌棒
    part.box(m.waistW * 0.44, m.h * 0.32, fz + 0.12, 0.42, 1.05, 0.20, silver, false);
    part.box(m.waistW * 0.36, m.h * 0.36, fz + 0.12, 0.24, 0.92, 0.16, citrus, false);
  }

  // --- [npc_13 菲娅 · 形态B] 上午广场暗红丝绒敞怀短夹克常服（点缀多彩鸡尾酒细边） ---
  else if (topId === "npc_fia_velvet_jacket") {
    const innerWhite = 0xfaf7f5;
    const velvet = 0x7a1c2b;
    const velvetDark = 0x4d101b;
    const citrus = 0xffb833;
    const mint = 0x3de0c8;

    // 白色露锁骨短打底（留出颈间项圈与锁骨）
    part.box(0, m.h * 0.64, 0, m.w + pBase, m.h * 0.40, m.d + pBase, innerWhite);
    part.box(0, m.h * 0.38, 0, m.waistW + pBase, m.h * 0.28, m.waistD + pBase, innerWhite);
    // 暗红丝绒敞怀短款夹克（OUTER）
    part.box(-m.w * 0.34, m.h * 0.66, -0.02, m.w * 0.38 + pOuter * 0.50, m.h * 0.62, m.d + pOuter * 0.94, velvet);
    part.box(m.w * 0.34, m.h * 0.66, -0.02, m.w * 0.38 + pOuter * 0.50, m.h * 0.62, m.d + pOuter * 0.94, velvet);
    part.box(0, m.h * 0.66, -m.d * 0.22, m.w + pOuter * 0.94, m.h * 0.62, m.d * 0.58 + pOuter * 0.46, velvet);
    part.box(0, m.h * 0.92, -m.d * 0.14, m.w * 0.88 + pOuter * 0.86, 0.85, m.d * 0.78 + pOuter * 0.62, velvetDark);
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-m.w * 0.16, m.h * 0.66, fz + 0.08, 0.28, m.h * 0.54, 0.16, citrus, false);
    part.box(m.w * 0.16, m.h * 0.66, fz + 0.08, 0.28, m.h * 0.54, 0.16, mint, false);
  }

  // --- [npc_14 老怀特] 提亮深海藏青双排扣守塔呢大衣 + 醒目象牙白高领渔夫毛衣 ---
  else if (topId === "npc_lighthouse_raincoat") {
    const sweater = 0xf5efe0;
    const sweaterRib = 0xe3dac5;
    const navy = 0x2a4161;
    const navyDark = 0x1d2f47;
    const leather = 0x6b4226;
    const brass = 0xdba954;

    // 1. 象牙白粗针织高领渔夫毛衣（领口与前胸 V 区更醒目）
    part.box(0, m.h * 0.98, 0, m.w * 0.62, 1.32, m.d * 0.76, sweater);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, sweater);
    part.box(0, m.h * 0.80, m.d * 0.5 + pOuter * 0.56, 1.85, 2.25, 0.22, sweaterRib, false);
    // 2. 提亮深海藏青厚呢守塔双排扣大衣
    part.box(0, m.h * 0.60, 0, m.w + pOuter * 1.08, m.h * 0.70, m.d + pOuter * 1.08, navy);
    const fz = m.d * 0.5 + pOuter * 0.60;
    part.box(-m.w * 0.30, m.h * 0.84, fz + 0.06, 1.48, 1.95, 0.34, navyDark, false);
    part.box(m.w * 0.30, m.h * 0.84, fz + 0.06, 1.48, 1.95, 0.34, navyDark, false);
    part.box(0, -m.h * 0.04, 0, m.hipW + tailPad * 1.15, m.h * 0.62, m.hipD + tailPad * 1.05, navy);
    part.box(0, -m.h * 0.35, 0, m.hipW + tailPad * 1.18, 0.48, m.hipD + tailPad * 1.08, navyDark);
    part.box(0, m.h * 0.30, 0, m.waistW + pOuter * 1.16, 0.78, m.waistD + pOuter * 1.16, leather);
    part.box(0, m.h * 0.30, fz + 0.14, 1.05, 0.88, 0.22, brass, false);
    for (const yr of [0.72, 0.54, 0.40]) {
      part.box(-m.w * 0.19, m.h * yr, fz + 0.12, 0.50, 0.50, 0.18, brass, false);
      part.box(m.w * 0.19, m.h * yr, fz + 0.12, 0.50, 0.50, 0.18, brass, false);
    }
    part.box(-m.w * 0.30, m.h * 0.06, fz + 0.16, 1.55, 1.15, 0.20, navyDark, false);
    part.box(m.w * 0.30, m.h * 0.06, fz + 0.16, 1.55, 1.15, 0.20, navyDark, false);
  }

  // --- [npc_15 芬恩] 浪花白短袖 + 清爽海蓝防水背带马甲 ---
  else if (topId === "npc_fisher_overalls") {
    const shirt = 0xf2f7fa;
    const seaBlue = 0x2e6f9e;
    const seaDark = 0x1f5278;
    const strap = 0xa67346;
    const reel = 0xd8e2f0;
    const stone = 0xe8ecf0;

    // 1. 宽松浪花白短袖（BASE_CLOTH）
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.46, m.d + pBase, shirt);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, shirt);
    // 2. 清爽海蓝防水背带肚兜（OUTER）+ 贴合肩顶背带（y = m.h + 0.16）
    part.box(0, m.h * 0.52, m.d * 0.24, m.w * 0.68 + pOuter * 0.44, m.h * 0.42, m.d * 0.50 + pOuter * 0.48, seaBlue);
    part.box(0, m.h * 0.34, 0, m.waistW + pOuter * 0.90, m.h * 0.26, m.waistD + pOuter * 0.90, seaBlue);
    const sx = m.w * 0.28;
    part.box(-sx, m.h + 0.16, 0, 0.90, 0.46, m.d + pOuter * 0.88, seaBlue);
    part.box(sx, m.h + 0.16, 0, 0.90, 0.46, m.d + pOuter * 0.88, seaBlue);
    part.box(-sx, m.h * 0.84, m.d * 0.5 + pBase * 0.60, 0.88, m.h * 0.32, 0.40, seaBlue);
    part.box(sx, m.h * 0.84, m.d * 0.5 + pBase * 0.60, 0.88, m.h * 0.32, 0.40, seaBlue);
    part.box(-sx, m.h * 0.68, -(m.d * 0.5 + pBase * 0.60), 0.88, m.h * 0.66, 0.40, seaBlue);
    part.box(sx, m.h * 0.68, -(m.d * 0.5 + pBase * 0.60), 0.88, m.h * 0.66, 0.40, seaBlue);

    // 3. 贴面微细节（outlined=false）：斜跨浅棕皮带挂鱼线轮盒 + 右袋扁白打水漂石片
    const fz = m.d * 0.5 + pOuter * 0.55;
    part.box(-m.w * 0.12, m.h * 0.62, fz + 0.14, 1.35, 0.38, 0.18, strap, false);
    part.box(-m.w * 0.24, m.h * 0.54, fz + 0.18, 1.05, 1.05, 0.32, reel, false);
    part.box(-m.w * 0.24, m.h * 0.54, fz + 0.34, 0.45, 0.45, 0.14, seaDark, false);
    part.box(m.w * 0.20, m.h * 0.48, fz + 0.12, 1.35, 1.25, 0.20, seaDark, false);
    part.box(m.w * 0.20, m.h * 0.58, fz + 0.16, 0.78, 0.55, 0.18, stone, false);
  }

  // --- [npc_16 叶琳 · 形态A] 核桃棕猎装 + 大轮廓立体森林巡林斗篷（宽肩披覆 + 3层飘逸后摆！） ---
  else if (topId === "npc_ranger_cloak") {
    const tunic = 0x6e4e32;
    const belt = 0x3d2817;
    const cloak = 0x2c5238;
    const cloakDark = 0x1e3b27;
    const cloakLining = 0x467350;
    const goldTrim = 0xc9a353;
    const acorn = 0xa66f38;
    const brass = 0xe8c468;

    // 1. 核桃木棕草木染修身猎装衬衣（BASE_CLOTH）+ 深棕束腰皮带
    part.box(0, m.h * 0.96, 0, m.w * 0.52, 0.76, m.d * 0.66, tunic);
    part.box(0, m.h * 0.74, 0, m.w + pBase, m.h * 0.46, m.d + pBase, tunic);
    part.box(0, m.h * 0.42, 0, m.waistW + pBase, m.h * 0.34, m.waistD + pBase, tunic);
    part.box(0, m.h * 0.34, 0, m.waistW + pOuter * 0.85, 0.85, m.waistD + pOuter * 0.85, belt);

    // 2. 宽大立体的巡林斗篷肩领与兜帽领（大幅外扩至双肩外侧，彻底告别贴身感！）
    part.box(0, m.h * 0.96, -0.15, m.w + pOuter * 2.45, 1.35, m.d + pOuter * 1.95, cloak);
    // 背后自然垂折的巡林兜帽领
    part.box(0, m.h * 0.94, -(m.d * 0.5 + pOuter * 1.15), m.w + pOuter * 1.45, 1.85, 2.05, cloakDark);
    part.box(0, m.h * 0.92, -(m.d * 0.5 + pOuter * 0.85), m.w + pOuter * 0.85, 1.25, 1.25, cloakLining);

    // 3. 正面敞开式披肩前襟（露出核桃棕猎装前胸与双皮带，避免整个人被深绿覆盖）
    part.box(-m.w * 0.44, m.h * 0.72, 0.08, m.w * 0.46 + pOuter * 1.15, m.h * 0.34, m.d + pOuter * 1.55, cloak);
    part.box(m.w * 0.44, m.h * 0.72, 0.08, m.w * 0.46 + pOuter * 1.15, m.h * 0.34, m.d + pOuter * 1.55, cloak);
    part.box(-m.w * 0.48, m.h * 0.52, 0.14, m.w * 0.38 + pOuter * 0.95, 0.85, m.d * 0.75 + pOuter * 1.15, cloakDark);

    // 4. 背面核心：3 层上窄下宽、向后微扬飘逸的森林长斗篷主摆（侧看/背看/正看皆有大轮廓！）
    const bz0 = -(m.d * 0.5 + pOuter * 0.95);
    // 上段（肩至腰）
    part.box(0, m.h * 0.58, bz0 - 0.35, m.w + pOuter * 2.85, m.h * 0.52, 1.15, cloak);
    part.box(0, m.h * 0.58, bz0 + 0.18, m.w + pOuter * 2.40, m.h * 0.48, 0.42, cloakLining, false);
    // 中段（腰至大腿，向外张开并略向后扬起）
    part.box(0, m.h * 0.12, bz0 - 0.95, m.hipW + tailPad * 2.25, m.h * 0.50, 1.10, cloak);
    part.box(0, m.h * 0.12, bz0 - 0.45, m.hipW + tailPad * 1.85, m.h * 0.46, 0.40, cloakLining, false);
    // 下段（大腿至膝下，更宽阔的飘逸斗篷底摆 + 锯齿叶边与暗金细边）
    part.box(0, -m.h * 0.30, bz0 - 1.55, m.hipW + tailPad * 2.85, m.h * 0.42, 1.05, cloak);
    part.box(0, -m.h * 0.48, bz0 - 1.72, m.hipW + tailPad * 2.95, 0.42, 1.08, cloakDark);
    part.box(0, -m.h * 0.42, bz0 - 2.10, m.hipW + tailPad * 2.75, 0.24, 0.14, goldTrim, false);
    // 锯齿叶尖垂角
    part.box(-(m.hipW * 0.42 + tailPad * 0.95), -m.h * 0.56, bz0 - 1.82, 2.25, 0.72, 0.95, cloakDark);
    part.box(0, -m.h * 0.60, bz0 - 1.88, 2.65, 0.92, 0.95, cloakDark);
    part.box(m.hipW * 0.42 + tailPad * 0.95, -m.h * 0.56, bz0 - 1.82, 2.25, 0.72, 0.95, cloakDark);

    // 5. 贴面微细节（outlined=false）：领口橡果木扣 + 挂绳 + 指北小铜盘与木哨
    const fz = m.d * 0.5 + pOuter * 0.92;
    part.box(m.w * 0.10, m.h * 0.88, fz + 0.16, 0.98, 0.98, 0.30, acorn, false);
    part.box(m.w * 0.10, m.h * 0.92, fz + 0.26, 0.76, 0.34, 0.20, belt, false);
    part.box(-m.w * 0.08, m.h * 0.88, fz + 0.14, 1.25, 0.26, 0.18, goldTrim, false);
    // 指北小铜盘与木哨子
    part.box(m.w * 0.18, m.h * 0.52, m.d * 0.5 + pBase * 0.58 + 0.14, 0.78, 0.78, 0.22, brass, false);
    part.box(m.w * 0.28, m.h * 0.48, m.d * 0.5 + pBase * 0.58 + 0.14, 0.38, 0.78, 0.20, acorn, false);
  }

  // --- [npc_16 叶琳 · 形态B] 进镇补给草木染亚麻常服（提亮浅亚麻衬衣 + 明亮森绿马甲） ---
  else if (topId === "npc_ranger_linen") {
    const linen = 0xf2ead6;
    const vest = 0x54784d;
    const belt = 0x5c3d22;
    const woodBtn = 0xc9964e;

    part.box(0, m.h * 0.96, 0, m.w * 0.50, 0.76, m.d * 0.64, linen);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, linen);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, linen);
    part.box(-m.w * 0.30, m.h * 0.70, -0.02, m.w * 0.42 + pOuter * 0.44, m.h * 0.48, m.d + pOuter * 0.88, vest);
    part.box(m.w * 0.30, m.h * 0.70, -0.02, m.w * 0.42 + pOuter * 0.44, m.h * 0.48, m.d + pOuter * 0.88, vest);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 0.88, m.h * 0.30, m.waistD + pOuter * 0.88, vest);
    part.box(0, m.h * 0.70, -m.d * 0.22, m.w + pOuter * 0.88, m.h * 0.48, m.d * 0.56 + pOuter * 0.44, vest);
    part.box(0, m.h * 0.32, 0, m.waistW + pOuter * 0.94, 0.72, m.waistD + pOuter * 0.94, belt);
    const fz = m.d * 0.5 + pOuter * 0.50;
    part.box(0, m.h * 0.56, fz + 0.10, 0.46, 0.46, 0.18, woodBtn, false);
    part.box(0, m.h * 0.42, fz + 0.10, 0.46, 0.46, 0.18, woodBtn, false);
  }

  // --- [npc_17 伍德] 红棕暖黄完整交错格纹衬衫 + 卡其木工围裙 + 左肩立体垂落红条毛巾 ---
  else if (topId === "npc_carpenter_apron") {
    const plaidRed = 0xa83e2d;
    const plaidGold = 0xe6b655;
    const plaidDark = 0x6e2318;
    const khaki = 0xc9a16b;
    const khakiDark = 0x9c7644;
    const brass = 0xdba954;
    const rulerYellow = 0xffd147;
    const shaving = 0xebd2a9;
    const towel = 0xf7f2e8;

    // 1. 红棕暖黄横纵交错法兰绒格纹衬衫（BASE_CLOTH）
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.46, m.d + pBase, plaidRed);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, plaidRed);
    const fzS = m.d * 0.5 + pBase * 0.52;
    part.box(0, m.h * 0.82, fzS, m.w + pBase * 0.6, 0.28, 0.12, plaidGold, false);
    part.box(0, m.h * 0.64, fzS, m.w + pBase * 0.6, 0.28, 0.12, plaidGold, false);
    for (const ox of [-m.w * 0.34, 0, m.w * 0.34]) {
      part.box(ox, m.h * 0.74, fzS + 0.02, 0.26, m.h * 0.42, 0.12, plaidDark, false);
    }

    // 2. 暖卡其厚帆布木工围裙 + 皮革背带 + 黄铜扣
    part.box(0, m.h * 0.52, m.d * 0.28, m.w * 0.72 + pOuter * 0.44, m.h * 0.38, m.d * 0.48 + pOuter * 0.46, khaki);
    part.box(0, m.h * 0.32, 0, m.waistW + pOuter * 0.96, 0.82, m.waistD + pOuter * 0.96, khakiDark);
    part.box(0, -m.h * 0.02, m.hipD * 0.24 + 0.18, m.hipW + tailPad * 0.96, m.h * 0.58, m.hipD * 0.56 + tailPad * 0.54, khaki);
    const sx = m.w * 0.28;
    part.box(-sx, m.h + 0.16, 0, 0.86, 0.46, m.d + pOuter * 0.88, khakiDark);
    part.box(sx, m.h + 0.16, 0, 0.86, 0.46, m.d + pOuter * 0.88, khakiDark);
    part.box(-sx, m.h * 0.84, m.d * 0.5 + pBase * 0.60, 0.84, m.h * 0.32, 0.38, khakiDark);
    part.box(sx, m.h * 0.84, m.d * 0.5 + pBase * 0.60, 0.84, m.h * 0.32, 0.38, khakiDark);

    // 3. 胸袋明黄折尺与雪松刨花 + 黄铜扣 + 左肩立体垂落红条纹擦汗毛巾
    const fz = m.d * 0.5 + pOuter * 0.56;
    part.box(-sx, m.h * 0.68, fz + 0.12, 0.56, 0.56, 0.22, brass, false);
    part.box(sx, m.h * 0.68, fz + 0.12, 0.56, 0.56, 0.22, brass, false);
    part.box(0, m.h * 0.50, fz + 0.12, m.w * 0.56, 1.55, 0.28, khakiDark, false);
    part.box(-m.w * 0.14, m.h * 0.62, fz + 0.18, 0.52, 1.05, 0.20, rulerYellow, false);
    part.box(m.w * 0.12, m.h * 0.60, fz + 0.18, 0.92, 0.64, 0.22, shaving, false);
    // 围裙表面少量浅木屑点缀
    part.box(-m.hipW * 0.20, -m.h * 0.12, fz + 0.32, 0.42, 0.26, 0.10, shaving, false);
    part.box(m.hipW * 0.18, -m.h * 0.18, fz + 0.32, 0.36, 0.24, 0.10, shaving, false);
    // 左肩（-X）立体搭肩垂落擦汗白毛巾（前后垂坠 + 双红条纹）
    part.box(-m.w * 0.38, m.h + 0.30, 0.08, 1.65, 0.62, m.d + pOuter * 1.10, towel);
    part.box(-m.w * 0.38, m.h * 0.78, fz + 0.24, 1.55, 2.45, 0.52, towel);
    part.box(-m.w * 0.38, m.h * 0.64, fz + 0.52, 1.56, 0.24, 0.12, plaidRed, false);
    part.box(-m.w * 0.38, m.h * 0.80, -(m.d * 0.5 + pOuter * 0.68), 1.55, 2.05, 0.48, towel);
  }

  // --- [npc_18 温蒂 · 形态A] 雾霾蓝衬衫 + 立体翻领与大口袋纯白医生白大褂 ---
  else if (topId === "npc_doctor_coat") {
    const shirt = 0x7ca2bf;
    const tie = 0x2a4263;
    const coat = 0xfaf8f2;
    const coatShade = 0xe3dfd5;
    const tube = 0x333842;
    const silver = 0xe2e9fb;
    const redCross = 0xe03a45;

    part.box(0, m.h * 0.96, 0, m.w * 0.50, 0.80, m.d * 0.64, shirt);
    part.box(0, m.h * 0.76, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, shirt);
    part.box(0, m.h * 0.66, m.d * 0.5 + pBase * 0.54 + 0.08, 0.50, m.h * 0.48, 0.16, tie, false);

    part.box(-m.w * 0.34, m.h * 0.64, -0.02, m.w * 0.38 + pOuter * 0.50, m.h * 0.68, m.d + pOuter * 0.96, coat);
    part.box(m.w * 0.34, m.h * 0.64, -0.02, m.w * 0.38 + pOuter * 0.50, m.h * 0.68, m.d + pOuter * 0.96, coat);
    part.box(0, m.h * 0.64, -m.d * 0.24, m.w + pOuter * 0.96, m.h * 0.68, m.d * 0.58 + pOuter * 0.48, coat);
    // 独立白大褂立体翻领
    const fz = m.d * 0.5 + pOuter * 0.56;
    part.box(-m.w * 0.20, m.h * 0.82, fz - 0.02, 0.95, m.h * 0.28, 0.32, coatShade);
    part.box(m.w * 0.20, m.h * 0.82, fz - 0.02, 0.95, m.h * 0.28, 0.32, coatShade);
    // 过腰白大褂下摆 + 两侧立体大口袋
    part.box(-(m.hipW * 0.38 + tailPad * 0.26), -m.h * 0.06, -0.04, m.hipW * 0.44 + tailPad * 0.42, m.h * 0.66, m.hipD + tailPad * 0.86, coat);
    part.box(m.hipW * 0.38 + tailPad * 0.26, -m.h * 0.06, -0.04, m.hipW * 0.44 + tailPad * 0.42, m.h * 0.66, m.hipD + tailPad * 0.86, coat);
    part.box(0, -m.h * 0.06, -(m.hipD * 0.32 + tailPad * 0.30), m.hipW + tailPad * 1.04, m.h * 0.66, 1.15, coat);
    part.box(0, -m.h * 0.38, -(m.hipD * 0.32 + tailPad * 0.30), m.hipW + tailPad * 1.06, 0.36, 1.18, coatShade);
    const pz = (m.hipD + tailPad * 0.86) * 0.5 + 0.08;
    part.box(-(m.hipW * 0.36 + tailPad * 0.22), m.h * 0.06, pz, 1.55, 1.65, 0.28, coatShade, false);
    part.box(m.hipW * 0.36 + tailPad * 0.22, m.h * 0.06, pz, 1.55, 1.65, 0.28, coatShade, false);
    part.box(m.hipW * 0.36 + tailPad * 0.22, m.h * 0.18, pz + 0.06, 0.28, 0.88, 0.16, tie, false);

    // 听诊器 + 红十字胸牌
    part.box(0, m.h * 0.98, -m.d * 0.38, m.w * 0.64, 0.42, 0.45, tube, false);
    part.box(-m.w * 0.24, m.h * 0.80, fz + 0.14, 0.38, m.h * 0.38, 0.22, tube, false);
    part.box(m.w * 0.24, m.h * 0.78, fz + 0.14, 0.38, m.h * 0.42, 0.22, tube, false);
    part.box(m.w * 0.24, m.h * 0.55, fz + 0.18, 0.98, 0.98, 0.28, silver, false);
    part.box(m.w * 0.24, m.h * 0.55, fz + 0.28, 0.48, 0.48, 0.16, tube, false);
    part.box(-m.w * 0.34, m.h * 0.74, fz + 0.12, 1.25, 1.05, 0.18, coatShade, false);
    part.box(-m.w * 0.34, m.h * 0.74, fz + 0.20, 0.85, 0.28, 0.14, redCross, false);
    part.box(-m.w * 0.34, m.h * 0.74, fz + 0.20, 0.28, 0.85, 0.14, redCross, false);
  }

  // --- [npc_18 温蒂 · 形态B] 雾霾蓝高领针织毛衣 + 三层阶梯米白系带长裙 ---
  else if (topId === "npc_wendy_sweater_dress") {
    const hazeBlue = 0x738fa8;
    const hazeShade = 0x5c768f;
    const cream = 0xf2e9da;
    const creamShade = 0xdfd3be;
    const btnWood = 0xa88254;
    const gold = 0xdba954;

    // 1. 雾霾蓝柔软高领针织毛衣（OUTER）+ 细微纵向针织纹理
    part.box(0, m.h * 0.98, 0, m.w * 0.58, 1.25, m.d * 0.74, hazeBlue);
    part.box(0, m.h * 0.74, 0, m.w + pOuter * 0.80, m.h * 0.46, m.d + pOuter * 0.80, hazeBlue);
    part.box(0, m.h * 0.42, 0, m.waistW + pOuter * 0.82, m.h * 0.34, m.waistD + pOuter * 0.82, hazeBlue);
    part.box(0, m.h * 0.28, 0, m.waistW + pOuter * 0.86, 0.52, m.waistD + pOuter * 0.86, hazeShade);
    const fz = m.d * 0.5 + pOuter * 0.48;
    part.box(-m.w * 0.22, m.h * 0.62, fz + 0.04, 0.36, m.h * 0.48, 0.12, hazeShade, false);
    part.box(m.w * 0.22, m.h * 0.62, fz + 0.04, 0.36, m.h * 0.48, 0.12, hazeShade, false);
    // 金色草本叶片吊坠
    part.box(0, m.h * 0.76, fz + 0.12, 0.32, 0.88, 0.16, gold, false);
    part.box(0, m.h * 0.66, fz + 0.14, 0.86, 0.68, 0.18, gold, false);

    // 2. 三层阶梯 A 字米白过膝长裙 + 腰间系带 + 竖排木纽扣
    part.box(0, m.h * 0.24, m.waistD * 0.5 + pOuter * 0.52, 1.65, 0.72, 0.26, creamShade, false);
    part.box(0, m.h * 0.12, 0, m.hipW + tailPad * 0.78, m.h * 0.34, m.hipD + tailPad * 0.78, cream);
    part.box(0, -m.h * 0.16, 0, m.hipW + tailPad * 1.38, m.h * 0.34, m.hipD + tailPad * 1.26, cream);
    part.box(0, -m.h * 0.44, 0, m.hipW + tailPad * 1.92, m.h * 0.30, m.hipD + tailPad * 1.76, cream);
    part.box(0, -m.h * 0.56, 0, m.hipW + tailPad * 1.98, 0.42, m.hipD + tailPad * 1.82, creamShade);
    // 竖排三枚温润木扣
    part.box(0, m.h * 0.08, (m.hipD + tailPad * 0.78) * 0.5 + 0.10, 0.38, 0.38, 0.14, btnWood, false);
    part.box(0, -m.h * 0.16, (m.hipD + tailPad * 1.26) * 0.5 + 0.10, 0.38, 0.38, 0.14, btnWood, false);
    part.box(0, -m.h * 0.40, (m.hipD + tailPad * 1.76) * 0.5 + 0.10, 0.38, 0.38, 0.14, btnWood, false);
  }

  if (topId.startsWith("npc_")) finishTownCostume(part, topId, m);

  // --- 颈部配饰（neckAcc） ---
  const neck = app.outfit.neckAcc;
  if (slotHas(neck, "npc_ranch_bandana")) {
    // [npc_08 玛茜] 立体鹅黄色防风领巾 + 左侧俏皮蝴蝶结尾端
    const yellow = 0xf2c652;
    const yellowDark = 0xd6a433;
    part.box(0, m.h * 0.99, 0, m.w * 0.68, 0.95, m.d * 0.84 + pBase * 0.6, yellow);
    const fz = m.d * 0.5 + pOuter * 0.52;
    part.box(0, m.h * 0.92, fz + 0.12, 2.35, 0.78, 0.34, yellow);
    // 左侧（-X）立体系结 + 飘出两条领巾尾端
    part.box(-m.w * 0.28, m.h * 0.92, fz + 0.22, 0.85, 0.85, 0.45, yellowDark);
    part.box(-m.w * 0.44, m.h * 0.86, fz + 0.18, 1.35, 0.52, 0.26, yellow, false);
    part.box(-m.w * 0.32, m.h * 0.76, fz + 0.20, 0.68, 1.15, 0.26, yellowDark, false);
  }
  if (slotHas(neck, "npc_keeper_scarf")) {
    // [npc_14 老怀特] 暖砖红拼米白条纹粗针织海风围巾（配深海藏青大衣温暖醒目）
    const rust = 0xb84630;
    const cream = 0xf5e8cf;
    part.box(0, m.h * 0.98, 0, m.w * 0.84, 1.38, m.d * 0.96 + pOuter * 0.72, rust);
    const fz = m.d * 0.5 + pOuter * 0.70;
    part.box(-m.w * 0.24, m.h * 0.70, fz + 0.10, 1.65, 3.25, 0.54, rust);
    part.box(-m.w * 0.24, m.h * 0.78, fz + 0.38, 1.65, 0.40, 0.14, cream, false);
    part.box(-m.w * 0.24, m.h * 0.60, fz + 0.38, 1.65, 0.40, 0.14, cream, false);
  }

  // --- 腰部配饰（waistAcc） ---
  const waist = app.outfit.waistAcc;
  if (slotHas(waist, "npc_coin_pouch")) {
    // [npc_01 金斯利] 右腰（+X）鼓囊棕色皮革零钱袋 + 顶部收束扣 + 黄铜穗
    const px = m.hipW * 0.5 + pOuter * 0.68;
    part.box(px, m.h * 0.24, 0.42, 1.65, 1.95, 1.85, 0x7a4826);
    part.box(px + 0.08, m.h * 0.42, 0.42, 1.25, 0.52, 1.35, 0x5c3419);
    part.box(px + 0.14, m.h * 0.36, 0.42, 1.68, 0.30, 1.88, 0xdba954, false);
    part.box(px + 0.78, m.h * 0.18, 0.88, 0.28, 0.85, 0.34, 0xdba954, false);
  }
  if (slotHas(waist, "npc_engineer_pouch")) {
    // [npc_06 瓦特 · 形态A] 右腰鼓囊棕色皮革工具包 + 扳手卡尺 + 垂挂浅白擦油布
    const px = m.hipW * 0.5 + pOuter * 0.72;
    part.box(px, m.h * 0.22, 0.32, 1.78, 2.05, 2.15, 0x6b4426);
    part.box(px + 0.25, m.h * 0.30, 0.32, 1.45, 0.52, 2.22, 0x4f3018, false);
    // 露出的银色扳手 + 卡尺 + 黄铜螺丝刀柄
    part.box(px + 0.12, m.h * 0.46, 0.65, 0.42, 1.35, 0.58, 0xcfd9e6, false);
    part.box(px + 0.12, m.h * 0.42, -0.05, 0.36, 1.15, 0.42, 0xb8c5d6, false);
    part.box(px + 0.12, m.h * 0.44, -0.62, 0.42, 0.92, 0.42, 0xdba954, false);
    // 袋侧垂挂的擦手白布角
    part.box(px - 0.10, m.h * 0.04, 1.15, 0.72, 1.45, 0.45, 0xe8dfd0, false);
  }
  if (slotHas(waist, "npc_ranger_pouch")) {
    // [npc_16 叶琳] 右侧腰间装野浆果与火种盒的巡林小皮袋
    const px = m.hipW * 0.5 + pOuter * 0.66;
    part.box(px, m.h * 0.26, 0.35, 1.35, 1.65, 1.75, 0x5c3d22);
    part.box(px + 0.16, m.h * 0.38, 0.65, 0.48, 0.48, 0.48, 0x8f2447, false); // 红紫野浆果
    part.box(px + 0.16, m.h * 0.40, 0.15, 0.42, 0.42, 0.42, 0x6b1d3d, false);
  }
  if (slotHas(waist, "npc_carpenter_pouch")) {
    // [npc_17 伍德] 右腰插有小木槌与钢凿子的木工皮袋
    const px = m.hipW * 0.5 + pOuter * 0.70;
    part.box(px, m.h * 0.24, 0.35, 1.55, 1.85, 1.95, 0x6b4423);
    // 小木槌头与手柄
    part.box(px + 0.16, m.h * 0.46, 0.72, 0.92, 0.62, 0.58, 0xd6a165, false);
    part.box(px + 0.16, m.h * 0.34, 0.72, 0.34, 0.75, 0.34, 0xb58146, false);
    // 钢凿子
    part.box(px + 0.16, m.h * 0.42, -0.18, 0.32, 1.15, 0.32, 0xc8d2de, false);
  }

  // --- 背部配饰（backAcc） ---
  const back = app.outfit.backAcc;
  if (slotHas(back, "npc_toby_backpack")) {
    // [npc_03 托比] 装满鹅卵石的鼓囊番茄红小书包（露鹅卵石 + 黄铜扣 + 红色双肩带）
    const red = 0xc94236;
    const redDark = 0x992b22;
    const bz = -(m.d * 0.5 + pOuter * 0.55);
    part.box(0, m.h * 0.60, bz - 1.15, m.w * 0.88, m.h * 0.56, 2.45, red);
    part.box(0, m.h * 0.40, bz - 1.42, m.w * 0.96, m.h * 0.32, 2.85, red);
    part.box(0, m.h * 0.78, bz - 1.25, m.w * 0.90, 0.92, 2.52, redDark);
    part.box(0, m.h * 0.56, bz - 2.48, 0.72, 0.82, 0.24, 0xdba954, false);
    // 书包口露出两颗灰白圆润鹅卵石
    part.box(-1.05, m.h * 0.92, bz - 1.25, 1.15, 0.88, 1.05, 0xa8aeb8, false);
    part.box(0.85, m.h * 0.90, bz - 1.15, 0.98, 0.76, 0.95, 0x89909c, false);
    // 前胸两条红色肩带
    const fz = m.d * 0.5 + pOuter * 0.56;
    part.box(-m.w * 0.30, m.h * 0.76, fz + 0.08, 0.72, m.h * 0.36, 0.22, redDark, false);
    part.box(m.w * 0.30, m.h * 0.76, fz + 0.08, 0.72, m.h * 0.36, 0.22, redDark, false);
  }

  if (slotHas(back, "npc_claire_mech_arms")) {
    // [npc_04 克莱儿 · 形态B] 贴背紧凑型钛白动力基座 + 极光青双能源条
    // 左右外置机械臂由 buildNpcClaireMechArms 独立构建并挂在枢轴上，以支持待机微呼吸/起伏动效
    const titanium = 0xf0ece3;
    const jointDark = 0x4b4640;
    const cyan = 0x4fdce8;
    const bz = -(m.d * 0.5 + pOuter * 0.68);

    part.box(0, m.h * 0.64, bz - 0.95, m.w * 0.84, m.h * 0.52, 1.55, jointDark);
    part.box(0, m.h * 0.66, bz - 1.28, m.w * 0.66, m.h * 0.40, 1.15, titanium);
    part.box(0, m.h * 0.74, bz - 1.92, 1.35, 0.42, 0.18, cyan, false);
    part.box(0, m.h * 0.56, bz - 1.92, 1.35, 0.42, 0.18, cyan, false);
  }

  if (slotHas(back, "npc_fish_creel")) {
    // [npc_15 芬恩] 加大立体竹编鱼篓背包 + 搭在篓边的船锚白毛巾 + 斜插竹钓竿
    const bamboo = 0xd6b46e;
    const bambooDark = 0xa8823c;
    const lid = 0x87622b;
    const cloth = 0xf4efe4;
    const navy = 0x2a4566;
    const bz = -(m.d * 0.5 + pOuter * 0.62);
    part.box(0, m.h * 0.54, bz - 1.45, m.w * 0.88, m.h * 0.62, 2.85, bamboo);
    part.box(0, m.h * 0.86, bz - 1.45, m.w * 0.94, 0.72, 2.98, lid);
    for (const yr of [0.70, 0.54, 0.38]) {
      part.box(0, m.h * yr, bz - 2.92, m.w * 0.86, 0.30, 0.16, bambooDark, false);
    }
    // 搭在鱼篓右侧的白布毛巾
    part.box(m.w * 0.42, m.h * 0.62, bz - 1.35, 0.72, 2.45, 1.35, cloth);
    part.box(m.w * 0.46, m.h * 0.46, bz - 1.35, 0.76, 0.26, 1.38, navy, false);
    // 鱼篓左侧斜插向上伸出的经典竹钓竿
    part.box(-m.w * 0.36, m.h * 1.15, bz - 0.85, 0.46, 5.2, 0.46, lid);
    part.box(-m.w * 0.42, m.h * 1.65, bz - 0.85, 0.34, 3.6, 0.34, bamboo);
  }
}

// ============================================================
// 3. 手臂袖子（top）+ 手腕配饰（wristAcc）
// ============================================================

export function addNpcArmWardrobe(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: LimbMetrics,
  side: "left" | "right",
): void {
  const topId = app.outfit.top ?? "none";
  const pBase = LAYER_PAD.BASE_CLOTH;
  const pOuter = LAYER_PAD.OUTER;

  // --- [npc_01 金斯利] 象牙白挽袖衬衫 ---
  if (topId === "npc_shopkeeper_vest") {
    const sh = m.h * 0.56;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xfaf8f5);
    part.box(0, -sh + 0.42, 0, m.w + pBase + 0.22, 0.72, m.d + pBase + 0.22, 0xeae5dc);
  }

  // --- [npc_02 麦琪 · 形态A] 暖麦黄长袖 + 白蕾丝袖口 ---
  else if (topId === "npc_baker_apron_dress") {
    const sh = m.h * 0.76;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xf4c96b);
    part.box(0, -sh + 0.38, 0, m.w + pBase + 0.28, 0.72, m.d + pBase + 0.28, 0xffffff);
  }

  // --- [npc_02 麦琪 · 形态B] 米白针织中袖 + 麦黄袖口 ---
  else if (topId === "npc_baker_casual_dress") {
    const sh = m.h * 0.72;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.74, sh, m.d + pOuter * 0.74, 0xfaf6ee);
    part.box(0, -sh + 0.36, 0, m.w + pBase + 0.12, 0.65, m.d + pBase + 0.12, 0xf4c96b);
  }

  // --- [npc_03 托比] 向日葵亮黄短袖 ---
  else if (topId === "npc_toby_overalls") {
    const sh = m.h * 0.42;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xffd147);
  }

  // --- [npc_04 克莱儿 · 形态A] 象牙白泡泡轻袖 + 荷叶蕾丝袖口 ---
  else if (topId === "npc_florist_gown") {
    const sh = m.h * 0.54;
    part.box(0, -0.60, 0, m.w + pOuter * 0.94, 1.62, m.d + pOuter * 0.94, 0xf7f1e5);
    part.box(0, -sh * 0.58, 0, m.w + pBase + 0.22, sh * 0.76, m.d + pBase + 0.22, 0xf7f1e5);
    part.box(0, -sh + 0.30, 0, m.w + pOuter * 0.80, 0.52, m.d + pOuter * 0.80, 0xfefbf4);
  }

  // --- [npc_04 克莱儿 · 形态B] 白绿拼色机能宽松袖（去厚黑手套，保留裸手与智能腕环） ---
  else if (topId === "npc_claire_exoskeleton") {
    const sage = 0x869e82;
    const ivory = 0xf4efe4;
    const darkGreen = 0x263530;
    const cyan = 0x4fdce8;
    const outX = side === "right" ? 1 : -1;

    // 1. 象牙白拼色宽肩袖帽
    part.box(0, -0.56, 0, m.w + pOuter * 1.04, 1.56, m.d + pOuter * 1.04, ivory);
    // 2. 鼠尾草绿机能宽松七分袖 + 象牙白卷边袖口
    const sh = m.h * 0.68;
    part.box(0, -sh * 0.55, 0, m.w + pOuter * 0.88, sh * 0.86, m.d + pOuter * 0.88, sage);
    part.box(0, -sh + 0.36, 0, m.w + pOuter * 0.96, 0.68, m.d + pOuter * 0.96, ivory);
    // 3. 右大臂（side==="right"）白色百合花徽标（outlined=false）
    if (side === "right") {
      part.box(outX * (m.w * 0.5 + pOuter * 0.48), -m.h * 0.26, 0, 0.20, 0.95, 0.95, ivory, false);
    }
    // 4. 左大臂（side==="left"）机能袖章（outlined=false）
    if (side === "left") {
      part.box(0, -m.h * 0.34, 0, m.w + pOuter * 1.02, 1.35, m.d + pOuter * 1.02, darkGreen);
      part.box(outX * (m.w * 0.5 + pOuter * 0.56), -m.h * 0.34, 0, 0.22, 0.52, 1.25, cyan, false);
    }
  }

  // --- [npc_05 雷恩 · 形态B] 暗酒红拼炭黑卷袖机车夹克袖（露小麦色小臂） ---
  else if (topId === "npc_renn_jacket") {
    const sh = m.h * 0.54;
    part.box(0, -0.58, 0, m.w + pOuter * 0.96, 1.52, m.d + pOuter * 0.96, 0x22242a);
    part.box(0, -sh * 0.58, 0, m.w + pOuter * 0.86, sh * 0.82, m.d + pOuter * 0.86, 0x5e1d24);
    part.box(0, -sh + 0.36, 0, m.w + pOuter * 0.92, 0.62, m.d + pOuter * 0.92, 0x22242a);
  }

  // --- [npc_06 瓦特 · 形态A] 卡其工装夹克卷袖 + 右大臂齿轮布章 ---
  else if (topId === "npc_engineer_jacket") {
    const sh = m.h * 0.58;
    const outX = side === "right" ? 1 : -1;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.84, sh, m.d + pOuter * 0.84, 0xc29e68);
    part.box(0, -sh + 0.38, 0, m.w + pOuter * 0.96, 0.74, m.d + pOuter * 0.96, 0xdfcaa4);
    if (side === "right") {
      part.box(outX * (m.w * 0.5 + pOuter * 0.44), -m.h * 0.24, 0, 0.20, 1.05, 1.05, 0x3b424d, false);
      part.box(outX * (m.w * 0.5 + pOuter * 0.50), -m.h * 0.24, 0, 0.14, 0.62, 0.62, 0xdba954, false);
    }
  }

  // --- [npc_06 瓦特 · 形态B] 深海蓝宽松卫衣长袖 + 上臂齿轮布章 + 浅金双条纹 ---
  else if (topId === "npc_watt_hoodie") {
    const sh = m.h * 0.72;
    const outX = side === "right" ? 1 : -1;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.92, sh, m.d + pOuter * 0.92, 0x2c3b55);
    part.box(0, -sh + 0.38, 0, m.w + pOuter * 0.96, 0.68, m.d + pOuter * 0.96, 0x222f45);
    // 袖侧浅金双条纹 + 右臂齿轮布章（延续常服立绘）
    part.box(outX * (m.w * 0.5 + pOuter * 0.48), -sh * 0.52, -0.35, 0.16, sh * 0.72, 0.26, 0xd6b57c, false);
    part.box(outX * (m.w * 0.5 + pOuter * 0.48), -sh * 0.52, 0.35, 0.16, sh * 0.72, 0.26, 0xd6b57c, false);
    if (side === "right") {
      part.box(outX * (m.w * 0.5 + pOuter * 0.50), -m.h * 0.24, 0, 0.20, 1.10, 1.10, 0x4f3a27, false);
      part.box(outX * (m.w * 0.5 + pOuter * 0.56), -m.h * 0.24, 0, 0.14, 0.66, 0.66, 0xd6b57c, false);
    }
  }

  // --- [npc_07 薇拉] 深学院蓝针织开衫长袖 + 双浅灰学院横纹 ---
  else if (topId === "npc_librarian_cardigan") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.74, sh, m.d + pOuter * 0.74, 0x22304a);
    part.box(0, -sh + 0.88, 0, m.w + pOuter * 0.80, 0.24, m.d + pOuter * 0.80, 0xd0d7e6, false);
    part.box(0, -sh + 0.48, 0, m.w + pOuter * 0.80, 0.24, m.d + pOuter * 0.80, 0xd0d7e6, false);
  }

  // --- [npc_08 玛茜] 暖砖红高挽袖法兰绒格纹衬衫袖 ---
  else if (topId === "npc_ranch_overalls") {
    const sh = m.h * 0.48;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xb84435);
    part.box(0, -sh + 0.38, 0, m.w + pBase + 0.22, 0.65, m.d + pBase + 0.22, 0xf2e4cf);
  }

  // --- [npc_09 海克] 深藏青航海防风大衣长袖 + 金色航海袖环 ---
  else if (topId === "npc_sailor_coat") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.88, sh, m.d + pOuter * 0.88, 0x16243b);
    part.box(0, -sh + 0.72, 0, m.w + pOuter * 0.94, 0.34, m.d + pOuter * 0.94, 0xe8c468, false);
  }

  // --- [npc_10 贝儿] 珊瑚亮橙运动短袖 + 白撞色袖边 ---
  else if (topId === "npc_belle_tshirt") {
    const sh = m.h * 0.40;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xff6b4a);
    part.box(0, -sh + 0.26, 0, m.w + pBase + 0.14, 0.42, m.d + pBase + 0.14, 0xffffff);
  }

  // --- [npc_11 奥古斯] 深酒红丝绒礼服西装长袖 + 白法式袖口与金袖扣 ---
  else if (topId === "npc_mayor_suit") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.82, sh, m.d + pOuter * 0.82, 0x591c27);
    part.box(0, -sh + 0.36, 0, m.w + pBase + 0.14, 0.62, m.d + pBase + 0.14, 0xffffff);
    part.box(0, -sh + 0.76, m.d * 0.5 + pOuter * 0.44, 0.38, 0.38, 0.18, 0xe8c468, false);
  }

  // --- [npc_12 巴克] 纯白高挽袖衬衫袖（露出敦实小臂） ---
  else if (topId === "npc_tavern_boss_vest") {
    const sh = m.h * 0.48;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xf5f5f5);
    part.box(0, -sh + 0.38, 0, m.w + pBase + 0.22, 0.65, m.d + pBase + 0.22, 0xe2e5ea);
  }

  // --- [npc_13 菲娅 · 形态A] 挽袖白衬衫 + 黑色调酒师袖箍 ---
  else if (topId === "npc_bartender_vest_f") {
    const sh = m.h * 0.56;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xffffff);
    part.box(0, -m.h * 0.32, 0, m.w + pBase + 0.22, 0.52, m.d + pBase + 0.22, 0x1e2024);
  }

  // --- [npc_13 菲娅 · 形态B] 暗红丝绒短夹克微卷袖 ---
  else if (topId === "npc_fia_velvet_jacket") {
    const sh = m.h * 0.66;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.82, sh, m.d + pOuter * 0.82, 0x7a1c2b);
    part.box(0, -sh + 0.36, 0, m.w + pOuter * 0.88, 0.58, m.d + pOuter * 0.88, 0x4d101b);
  }

  // --- [npc_14 老怀特] 深海藏青守塔呢大衣长袖 + 黄铜袖口扣 ---
  else if (topId === "npc_lighthouse_raincoat") {
    const sh = m.h * 0.82;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.92, sh, m.d + pOuter * 0.92, 0x1e3352);
    part.box(0, -sh + 0.45, 0, m.w + pOuter * 0.98, 0.72, m.d + pOuter * 0.98, 0x15253d);
    part.box(0, -sh + 0.52, m.d * 0.5 + pOuter * 0.54, 0.50, 0.44, 0.18, 0xe8c468, false);
  }

  // --- [npc_15 芬恩] 宽松浪花白短袖 ---
  else if (topId === "npc_fisher_overalls") {
    const sh = m.h * 0.42;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xf2f7fa);
  }

  // --- [npc_16 叶琳 · 形态A] 核桃棕猎装长袖 + 森林墨绿斗篷肩垂（与躯干斗篷融为一体！） ---
  else if (topId === "npc_ranger_cloak") {
    const sh = m.h * 0.78;
    const outX = side === "right" ? 1 : -1;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0x6e4e32);
    part.box(0, -m.h * 0.74, 0, m.w + pOuter * 0.72, 1.45, m.d + pOuter * 0.72, 0x3d2817);
    // 斗篷宽肩垂覆层（顶面抬高至 y=+0.22 防闪烁，向外微扩包覆整个大臂上半）
    part.box(outX * 0.22, -0.58, -0.10, m.w + pOuter * 1.42, 1.60, m.d + pOuter * 1.42, 0x2c5238);
    part.box(outX * 0.35, -m.h * 0.26, -0.18, m.w + pOuter * 1.52, m.h * 0.32, m.d + pOuter * 1.32, 0x2c5238);
    part.box(outX * 0.38, -m.h * 0.42, -0.22, m.w + pOuter * 1.58, 0.42, m.d + pOuter * 1.36, 0x1e3b27);
  }

  // --- [npc_16 叶琳 · 形态B] 浅亚麻草木染袖 + 窄皮护腕 ---
  else if (topId === "npc_ranger_linen") {
    const sh = m.h * 0.74;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xe8dfc8);
    part.box(0, -m.h * 0.72, 0, m.w + pBase + 0.22, 0.95, m.d + pBase + 0.22, 0x5c3d22);
  }

  // --- [npc_17 伍德] 红棕暖黄格纹高挽袖 ---
  else if (topId === "npc_carpenter_apron") {
    const sh = m.h * 0.48;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xa83c2b);
    part.box(0, -sh + 0.36, 0, m.w + pBase + 0.22, 0.62, m.d + pBase + 0.22, 0xe6b450);
  }

  // --- [npc_18 温蒂 · 形态A] 纯白医生白大褂长袖 + 雾霾蓝内袖边 ---
  else if (topId === "npc_doctor_coat") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.82, sh, m.d + pOuter * 0.82, 0xffffff);
    part.box(0, -sh + 0.36, 0, m.w + pBase + 0.14, 0.56, m.d + pBase + 0.14, 0x7ca6c4);
  }

  // --- [npc_18 温蒂 · 形态B] 雾霾浅蓝针织毛衣长袖 ---
  else if (topId === "npc_wendy_sweater_dress") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + pOuter * 0.74, sh, m.d + pOuter * 0.74, 0x7ca6c4);
    part.box(0, -sh + 0.42, 0, m.w + pOuter * 0.80, 0.72, m.d + pOuter * 0.80, 0x628ba8);
  }

  // --- 手腕配饰（wristAcc） ---
  const wrist = app.outfit.wristAcc;
  if (slotHas(wrist, "npc_claire_band") && side === "right") {
    // [npc_04 克莱儿 · 形态A] 右手腕银白细腕环 + 1 粒极光青蓝状态指示灯（外骨骼伏笔）
    const wy = -m.h * 0.79;
    part.box(0, wy, 0, m.w + pBase + 0.16, 0.48, m.d + pBase + 0.16, 0xe2e9fb);
    part.box(m.w * 0.5 + pBase * 0.5 + 0.14, wy, 0.12, 0.24, 0.32, 0.32, 0x00e5ff, false);
  }
  if (slotHas(wrist, "npc_watt_watch") && side === "right") {
    // [npc_06 瓦特 · 形态A/B 共用] 棕色表带 + 蓝色表盘工程腕表
    const wy = -m.h * 0.78;
    part.box(0, wy, 0, m.w + pBase + 0.16, 0.52, m.d + pBase + 0.16, 0x5c3c24);
    part.box(m.w * 0.5 + pBase * 0.5 + 0.14, wy, 0.10, 0.24, 0.62, 0.62, 0xdba954, false);
    part.box(m.w * 0.5 + pBase * 0.5 + 0.20, wy, 0.10, 0.14, 0.42, 0.42, 0x3b6e9c, false);
  }
  if (slotHas(wrist, "npc_blacksmith_bracers")) {
    // [npc_05 雷恩 · 形态A] 双臂加厚深棕防烫皮护腕 + 黄铜铆扣
    const wy = -m.h * 0.72;
    const outX = side === "right" ? 1 : -1;
    part.box(0, wy, 0, m.w + pOuter * 0.78, 1.85, m.d + pOuter * 0.78, 0x4a2a18);
    part.box(0, wy + 0.72, 0, m.w + pOuter * 0.84, 0.32, m.d + pOuter * 0.84, 0x331c0f);
    part.box(outX * (m.w * 0.5 + pOuter * 0.44), wy, 0, 0.22, 0.42, 0.42, 0xe8c468, false);
  }
}

// ============================================================
// 4. 左手独立重力平衡手持道具（handAcc）
// ============================================================

export function buildNpcLeftHandProp(
  app: Appearance,
  style: VoxelStyleId,
): THREE.Group | null {
  const hand = app.outfit.handAcc;
  const part = new OutlinedVoxelPart(0.28);
  let hasAny = false;

  // --- [npc_01 金斯利] 厚实硬皮掌柜账本（深棕皮革封面 + 米白书页 + 黄铜包角 + 红书签） ---
  if (slotHas(hand, "npc_kingsley_ledger")) {
    hasAny = true;
    const cover = 0x5c3720;
    const spine = 0x3d2312;
    const pages = 0xf5ecd8;
    const brass = 0xdba954;
    const ribbon = 0xb83737;
    const pz = 1.55;
    part.box(0, 0.25, pz, 2.55, 3.15, 0.95, cover);
    part.box(-1.22, 0.25, pz, 0.36, 3.18, 0.98, spine);
    part.box(0.14, 0.25, pz, 2.15, 2.82, 0.68, pages, false);
    part.box(1.12, 1.62, pz + 0.44, 0.52, 0.52, 0.14, brass, false);
    part.box(1.12, -1.12, pz + 0.44, 0.52, 0.52, 0.14, brass, false);
    part.box(0.35, -1.55, pz + 0.25, 0.36, 0.85, 0.14, ribbon, false);
  }

  // --- [npc_03 托比] 手持圆润灰白鹅卵石 ---
  if (slotHas(hand, "npc_toby_pebble")) {
    hasAny = true;
    const pz = 1.35;
    part.box(0, 0.15, pz, 1.45, 0.92, 1.25, 0x9aa2ad);
    part.box(0.12, 0.48, pz, 0.95, 0.36, 0.85, 0xc3cbd6, false);
  }

  // --- [npc_02 麦琪 · 形态A] 金黄牛角包烘焙木托盘 ---
  if (slotHas(hand, "npc_croissant_tray")) {
    hasAny = true;
    const wood = 0xb8814a;
    const woodRim = 0x8f5d2e;
    const croissant = 0xe8a138;
    const croissantLight = 0xf7c568;
    const pz = 1.65;
    // 木托盘底板与四边围框
    part.box(0, 0.0, pz, 3.6, 0.38, 2.7, wood);
    part.box(0, 0.22, pz + 1.25, 3.7, 0.36, 0.26, woodRim);
    part.box(0, 0.22, pz - 1.25, 3.7, 0.36, 0.26, woodRim);
    part.box(-1.72, 0.22, pz, 0.26, 0.36, 2.6, woodRim);
    part.box(1.72, 0.22, pz, 0.26, 0.36, 2.6, woodRim);
    // 两个刚出炉的金黄牛角包
    for (const ox of [-0.78, 0.78]) {
      part.box(ox, 0.65, pz, 1.15, 0.72, 1.35, croissant);
      part.box(ox, 0.96, pz, 0.72, 0.36, 0.92, croissantLight, false);
      part.box(ox, 0.52, pz + 0.72, 0.72, 0.45, 0.45, shadeHex(croissant, 0.88));
      part.box(ox, 0.52, pz - 0.72, 0.72, 0.45, 0.45, shadeHex(croissant, 0.88));
    }
  }

  // --- [npc_04 克莱儿 · 形态A] 复古雾绿长嘴浇花壶 ---
  if (slotHas(hand, "npc_watering_can")) {
    hasAny = true;
    const canGreen = 0x6b9e84;
    const canDark = 0x4c7862;
    const brass = 0xe8c468;
    const pz = 1.35;
    const cy = -1.75;
    // 顶部提手（自然挂在左手掌心）
    part.box(0, 0.05, pz, 0.36, 0.36, 1.55, canDark);
    part.box(0, -0.55, pz - 0.65, 0.34, 1.15, 0.34, canDark);
    part.box(0, -0.55, pz + 0.65, 0.34, 1.15, 0.34, canDark);
    // 壶身
    part.box(0, cy, pz, 2.25, 2.15, 2.25, canGreen);
    part.box(0, cy + 1.08, pz - 0.25, 2.32, 0.32, 1.65, canDark);
    // 向前上方伸出的长壶嘴 + 黄铜莲蓬头
    part.box(0, cy + 0.05, pz + 1.55, 0.56, 0.56, 1.45, canGreen);
    part.box(0, cy + 0.55, pz + 2.35, 0.48, 0.68, 0.85, canGreen);
    part.box(0, cy + 0.92, pz + 2.85, 0.95, 0.95, 0.42, brass);
    // 壶身小装饰环（outlined=false）
    part.box(0, cy, pz, 2.35, 0.32, 2.35, brass, false);
  }

  // --- [npc_05 雷恩 · 形态A] 独立手持铁匠锻造锤（深灰钢锤头 + 粗木柄） ---
  if (slotHas(hand, "npc_forging_hammer")) {
    hasAny = true;
    const steel = 0x5c6470;
    const steelHi = 0x8d97a6;
    const wood = 0x7c4e2a;
    const pz = 1.45;
    // 粗木锤柄（握在掌心向前伸）
    part.box(0, -0.15, pz, 0.62, 0.62, 3.45, wood);
    // 沉稳厚实的铁匠方锤头
    part.box(0, -0.15, pz + 2.05, 2.35, 1.45, 1.45, steel);
    part.box(0, 0.32, pz + 2.05, 1.95, 0.32, 1.15, steelHi, false);
  }

  // --- [npc_06 瓦特 · 形态A/B 共用] 米白搪瓷杯 + 深蓝杯沿 + 棕色齿轮图案 ---
  if (slotHas(hand, "npc_watt_coffee")) {
    hasAny = true;
    const mug = 0xf2ead9;
    const rim = 0x2a405c;
    const coffee = 0x3b2214;
    const gear = 0xa67c4e;
    const pz = 1.40;
    part.box(0, 0.35, pz, 1.72, 1.75, 1.72, mug);
    part.box(0, 1.18, pz, 1.78, 0.24, 1.78, rim);
    part.box(0, 1.24, pz, 1.38, 0.16, 1.38, coffee, false);
    // 正面小齿轮徽章（outlined=false）
    part.box(0, 0.32, pz + 0.90, 0.88, 0.88, 0.14, gear, false);
    part.box(0, 0.32, pz + 0.94, 0.38, 0.38, 0.12, mug, false);
    // 杯耳
    part.box(1.06, 0.35, pz, 0.48, 0.92, 0.32, mug);
  }

  // --- [npc_07 薇拉] 深酒红硬皮古籍（黄铜包角 + 金书徽 + 垂落红书签） ---
  if (slotHas(hand, "npc_vera_tome")) {
    hasAny = true;
    const cover = 0x6b262a;
    const spine = 0x4a181c;
    const pages = 0xf4ead4;
    const brass = 0xdba954;
    const ribbon = 0xb83037;
    const pz = 1.55;
    part.box(0, 0.30, pz, 2.65, 3.25, 1.05, cover);
    part.box(-1.28, 0.30, pz, 0.38, 3.28, 1.08, spine);
    part.box(0.14, 0.30, pz, 2.22, 2.88, 0.74, pages, false);
    part.box(1.15, 1.72, pz + 0.48, 0.58, 0.58, 0.16, brass, false);
    part.box(1.15, -1.12, pz + 0.48, 0.58, 0.58, 0.16, brass, false);
    part.box(0, 0.38, pz + 0.54, 0.92, 0.92, 0.14, brass, false);
    part.box(0.28, -1.62, pz + 0.28, 0.38, 0.95, 0.14, ribbon, false);
  }

  // --- [npc_11 奥古斯] 白瓷金边托盘咖啡杯 ---
  if (slotHas(hand, "npc_porcelain_coffee")) {
    hasAny = true;
    const porcelain = 0xfcfdff;
    const gold = 0xe8c468;
    const coffee = 0x4a2c18;
    const pz = 1.45;
    // 白瓷金边小托碟
    part.box(0, -0.25, pz, 2.65, 0.30, 2.65, porcelain);
    part.box(0, -0.20, pz, 2.72, 0.14, 2.72, gold, false);
    // 白瓷咖啡杯与金边
    part.box(0, 0.48, pz, 1.55, 1.25, 1.55, porcelain);
    part.box(0, 0.96, pz, 1.62, 0.18, 1.62, gold, false);
    part.box(0, 1.02, pz, 1.25, 0.18, 1.25, coffee, false);
    // 小杯耳
    part.box(0.95, 0.50, pz, 0.45, 0.68, 0.28, porcelain);
  }

  // --- [npc_12 巴克] 木柄黄铜主厨大汤勺 ---
  if (slotHas(hand, "npc_buck_ladle")) {
    hasAny = true;
    const wood = 0x8f5b32;
    const brass = 0xd6b06b;
    const soup = 0xe8a84a;
    const pz = 1.45;
    part.box(0, 0.45, pz, 0.44, 3.25, 0.44, wood);
    part.box(0, -1.05, pz + 0.35, 1.55, 0.92, 1.55, brass);
    part.box(0, -0.62, pz + 0.35, 1.15, 0.18, 1.15, soup, false);
  }

  // --- [npc_13 菲娅 · 形态A] 高脚水晶鸡尾酒杯（纤细杯梗 + 浆果红酒液 + 薄荷叶） ---
  if (slotHas(hand, "npc_fia_cocktail")) {
    hasAny = true;
    const glass = 0xe4eef7;
    const berry = 0xa82334;
    const mint = 0x4ca868;
    const pz = 1.42;
    part.box(0, -0.45, pz, 1.35, 0.24, 1.35, glass);
    part.box(0, 0.25, pz, 0.30, 1.35, 0.30, glass);
    part.box(0, 1.15, pz, 1.85, 0.82, 1.85, glass);
    part.box(0, 1.32, pz, 1.52, 0.36, 1.52, berry, false);
    part.box(0.32, 1.62, pz, 0.56, 0.38, 0.42, mint, false);
  }

  // --- [npc_13 菲娅 · 形态B] 冰镇浆果果茶杯（透明杯身 + 红浆果 + 吸管 + 薄荷叶） ---
  if (slotHas(hand, "npc_fia_berry_tea")) {
    hasAny = true;
    const cup = 0xeaf2f7;
    const tea = 0x9e2438;
    const straw = 0x26282e;
    const mint = 0x4ca868;
    const pz = 1.42;
    part.box(0, 0.35, pz, 1.55, 2.05, 1.55, cup);
    part.box(0, 0.25, pz, 1.32, 1.55, 1.32, tea, false);
    part.box(0.25, 1.85, pz, 0.24, 1.45, 0.24, straw);
    part.box(-0.32, 1.48, pz, 0.52, 0.36, 0.42, mint, false);
  }

  // --- [npc_17 伍德] 手持传统木工大圆木槌 ---
  if (slotHas(hand, "npc_wood_mallet")) {
    hasAny = true;
    const handle = 0x9c6b3b;
    const head = 0xc9965d;
    const headEnd = 0xab7944;
    const pz = 1.45;
    part.box(0, -0.10, pz, 0.52, 0.52, 3.15, handle);
    part.box(0, -0.10, pz + 1.85, 2.35, 1.55, 1.55, head);
    part.box(-1.20, -0.10, pz + 1.85, 0.18, 1.35, 1.35, headEnd, false);
    part.box(1.20, -0.10, pz + 1.85, 0.18, 1.35, 1.35, headEnd, false);
  }

  // --- [npc_18 温蒂 · 形态A] 医用体检写字夹板 ---
  if (slotHas(hand, "npc_clipboard")) {
    hasAny = true;
    const board = 0x8c5a32;
    const clip = 0xd4dde8;
    const paper = 0xfcfdff;
    const redCross = 0xe63946;
    const pz = 1.48;
    part.box(0, 0.35, pz, 2.35, 3.05, 0.34, board);
    part.box(0, 0.30, pz + 0.20, 1.95, 2.55, 0.14, paper, false);
    part.box(0, 1.62, pz + 0.24, 1.05, 0.42, 0.24, clip, false);
    // 体检单顶部迷你红十字与文字线（outlined=false）
    part.box(-0.52, 1.02, pz + 0.30, 0.52, 0.18, 0.10, redCross, false);
    part.box(-0.52, 1.02, pz + 0.30, 0.18, 0.52, 0.10, redCross, false);
    part.box(0.18, 0.42, pz + 0.30, 1.15, 0.16, 0.10, 0x64748b, false);
    part.box(0.0, -0.10, pz + 0.30, 1.45, 0.16, 0.10, 0x64748b, false);
  }

  // --- [npc_18 温蒂 · 形态B] 淡绿色热花草茶杯 ---
  if (slotHas(hand, "npc_herbal_tea")) {
    hasAny = true;
    const cup = 0xbfe0c9;
    const cupRim = 0x9ac4a7;
    const tea = 0xd9e89b;
    const flower = 0xfff2a6;
    const pz = 1.42;
    part.box(0, 0.35, pz, 1.65, 1.45, 1.65, cup);
    part.box(0, -0.35, pz, 1.85, 0.28, 1.85, cupRim);
    part.box(0, 1.02, pz, 1.32, 0.16, 1.32, tea, false);
    part.box(0.12, 1.12, pz, 0.42, 0.14, 0.42, flower, false);
    part.box(0.98, 0.40, pz, 0.46, 0.72, 0.28, cup);
  }

  return hasAny ? part.toGroup(style) : null;
}

/**
 * 构建克莱儿温室形态（npc_claire_mech_arms）的可动外置左右机械臂枢轴组
 * 枢轴位于背部动力基座连接点，便于待机时施加轻微呼吸起伏与微摆动效，且零断节穿模
 */
export function buildNpcClaireMechArms(
  app: Appearance,
  m: TorsoMetrics,
  style: VoxelStyleId,
): { leftArmPivot: THREE.Group; rightArmPivot: THREE.Group; leftBaseY: number; rightBaseY: number } | null {
  if (!slotHas(app.outfit.backAcc, "npc_claire_mech_arms")) return null;

  const pOuter = LAYER_PAD.OUTER;
  const titanium = 0xf0ece3;
  const titanShade = 0xd6cfc2;
  const jointDark = 0x4b4640;
  const cyan = 0x4fdce8;
  const sageAcc = 0x869e82;
  const potClay = 0xb8946e;
  const potRim = 0x9c7852;
  const leafGreen = 0x6f9460;
  const lilyWhite = 0xfffcf4;
  const lilyGold = 0xe8c468;
  const bz = -(m.d * 0.5 + pOuter * 0.68);
  const armZ0 = bz - 0.95;

  // --- 右侧机械臂（+X）：大跨度舒展至头侧外方，末端稳托盛放白百合花盆 ---
  const rBaseX = m.w * 0.36;
  const rMidX = m.w * 0.5 + 4.8;
  const rEndX = m.w * 0.5 + 8.6;
  const rLowY = m.h * 0.76;
  const rHighY = m.h * 1.56;
  const rWristZ = armZ0 + 1.15;

  const rPart = new OutlinedVoxelPart(0.36);
  const rx = (x: number) => x - rBaseX;
  const ry = (y: number) => y - rLowY;
  const rz = (z: number) => z - armZ0;

  rPart.box(rx((rBaseX + rMidX) * 0.5), ry(rLowY), rz(armZ0), (rMidX - rBaseX) + 0.8, 1.24, 1.24, titanium);
  rPart.box(rx(rMidX), ry(rLowY), rz(armZ0), 1.85, 1.85, 1.85, jointDark);
  rPart.box(rx(rMidX), ry(rLowY), rz(armZ0 + 0.96), 0.82, 0.82, 0.20, cyan, false);
  rPart.box(rx(rMidX), ry(rLowY), rz(armZ0 - 0.96), 0.82, 0.82, 0.20, cyan, false);
  rPart.box(rx(rMidX), ry((rLowY + rHighY) * 0.5), rz(armZ0 + 0.25), 1.24, (rHighY - rLowY) + 0.8, 1.28, titanium);
  rPart.box(rx(rMidX + 0.66), ry((rLowY + rHighY) * 0.5), rz(armZ0 + 0.25), 0.18, (rHighY - rLowY) * 0.52, 0.62, sageAcc, false);
  rPart.box(rx(rMidX), ry(rHighY), rz(armZ0 + 0.42), 1.98, 1.98, 1.98, jointDark);
  rPart.box(rx(rMidX), ry(rHighY), rz(armZ0 + 1.44), 0.92, 0.92, 0.20, cyan, false);
  rPart.box(rx(rMidX), ry(rHighY), rz(armZ0 - 0.60), 0.92, 0.92, 0.20, cyan, false);
  rPart.box(rx((rMidX + rEndX) * 0.5), ry(rHighY), rz((armZ0 + 0.42 + rWristZ) * 0.5), (rEndX - rMidX) + 0.8, 1.18, 1.38, titanium);
  rPart.box(rx(rEndX), ry(rHighY), rz(rWristZ), 1.72, 1.72, 1.72, jointDark);
  rPart.box(rx(rEndX), ry(rHighY), rz(rWristZ + 0.90), 0.76, 0.76, 0.20, cyan, false);

  const px = rEndX + 0.65;
  const py = rHighY + 0.82;
  const pz = rWristZ + 0.42;
  rPart.box(rx(px), ry(py - 0.16), rz(pz), 2.85, 0.54, 2.75, titanShade);
  rPart.box(rx(px - 1.38), ry(py + 0.42), rz(pz), 0.44, 1.18, 0.86, titanium);
  rPart.box(rx(px + 1.38), ry(py + 0.42), rz(pz), 0.44, 1.18, 0.86, titanium);
  rPart.box(rx(px), ry(py + 1.22), rz(pz), 2.95, 2.25, 2.95, potClay);
  rPart.box(rx(px), ry(py + 2.38), rz(pz), 3.35, 0.56, 3.35, potRim);
  rPart.box(rx(px), ry(py + 3.25), rz(pz), 2.95, 1.35, 2.95, leafGreen, false);
  rPart.box(rx(px - 0.96), ry(py + 4.15), rz(pz + 0.28), 1.55, 1.15, 1.55, lilyWhite, false);
  rPart.box(rx(px + 0.88), ry(py + 4.28), rz(pz - 0.24), 1.55, 1.15, 1.55, lilyWhite, false);
  rPart.box(rx(px + 0.06), ry(py + 4.82), rz(pz + 0.06), 1.65, 1.22, 1.65, lilyWhite, false);
  rPart.box(rx(px + 0.06), ry(py + 5.10), rz(pz + 0.08), 0.52, 0.52, 0.52, lilyGold, false);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(rBaseX, rLowY, armZ0);
  rightArmPivot.add(rPart.toGroup(style));

  // --- 左侧机械臂（-X）：更高更阔的优雅拱臂（抬升至额际）+ 大尺寸三爪精密夹具 ---
  const lBaseX = -m.w * 0.36;
  const lMidX = -(m.w * 0.5 + 5.0);
  const lEndX = -(m.w * 0.5 + 9.2);
  const lLowY = m.h * 0.76;
  const lHighY = m.h * 1.82;
  const lWristY = m.h * 0.90;
  const lWristZ = armZ0 + 1.15;

  const lPart = new OutlinedVoxelPart(0.36);
  const lx = (x: number) => x - lBaseX;
  const ly = (y: number) => y - lLowY;
  const lz = (z: number) => z - armZ0;

  lPart.box(lx((lBaseX + lMidX) * 0.5), ly(lLowY), lz(armZ0), (lBaseX - lMidX) + 0.8, 1.24, 1.24, titanium);
  lPart.box(lx(lMidX), ly(lLowY), lz(armZ0), 1.85, 1.85, 1.85, jointDark);
  lPart.box(lx(lMidX), ly(lLowY), lz(armZ0 + 0.96), 0.82, 0.82, 0.20, cyan, false);
  lPart.box(lx(lMidX), ly(lLowY), lz(armZ0 - 0.96), 0.82, 0.82, 0.20, cyan, false);
  lPart.box(lx(lMidX), ly((lLowY + lHighY) * 0.5), lz(armZ0 + 0.25), 1.28, (lHighY - lLowY) + 0.8, 1.28, titanium);
  lPart.box(lx(lMidX - 0.68), ly((lLowY + lHighY) * 0.5), lz(armZ0 + 0.25), 0.18, (lHighY - lLowY) * 0.55, 0.62, sageAcc, false);
  lPart.box(lx(lMidX), ly(lHighY), lz(armZ0 + 0.42), 2.08, 2.08, 2.08, jointDark);
  lPart.box(lx(lMidX), ly(lHighY), lz(armZ0 + 1.48), 0.98, 0.98, 0.20, cyan, false);
  lPart.box(lx(lMidX), ly(lHighY), lz(armZ0 - 0.64), 0.98, 0.98, 0.20, cyan, false);
  lPart.box(lx((lMidX + lEndX) * 0.5), ly(lHighY), lz((armZ0 + 0.42 + lWristZ) * 0.5), (lMidX - lEndX) + 0.8, 1.22, 1.40, titanium);
  lPart.box(lx(lEndX), ly(lHighY), lz(lWristZ), 1.82, 1.82, 1.82, jointDark);
  lPart.box(lx(lEndX), ly(lHighY), lz(lWristZ + 0.94), 0.82, 0.82, 0.20, cyan, false);
  lPart.box(lx(lEndX), ly((lHighY + lWristY) * 0.5), lz(lWristZ), 1.16, (lHighY - lWristY) + 0.8, 1.16, titanium);
  lPart.box(lx(lEndX), ly(lWristY), lz(lWristZ), 1.66, 1.66, 1.66, jointDark);
  lPart.box(lx(lEndX), ly(lWristY), lz(lWristZ + 0.86), 0.72, 0.72, 0.20, cyan, false);

  const clawTopY = lWristY - 0.95;
  lPart.box(lx(lEndX), ly(clawTopY), lz(lWristZ), 2.15, 0.62, 1.75, titanShade);
  lPart.box(lx(lEndX - 0.85), ly(clawTopY - 0.78), lz(lWristZ), 0.48, 1.42, 0.54, titanium);
  lPart.box(lx(lEndX + 0.85), ly(clawTopY - 0.78), lz(lWristZ), 0.48, 1.42, 0.54, titanium);
  lPart.box(lx(lEndX), ly(clawTopY - 0.74), lz(lWristZ + 0.72), 0.48, 1.32, 0.52, titanShade);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(lBaseX, lLowY, armZ0);
  leftArmPivot.add(lPart.toGroup(style));

  return {
    leftArmPivot,
    rightArmPivot,
    leftBaseY: lLowY,
    rightBaseY: rLowY,
  };
}

// ============================================================
// 5. 腿部下装裤腿（bottom）+ 鞋子（shoes）
// ============================================================

export function addNpcLegWardrobe(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: LimbMetrics,
): void {
  const bottomId = app.outfit.bottom ?? "none";
  const shoesId = app.outfit.shoes ?? "none";
  const pBase = LAYER_PAD.BASE_CLOTH;
  const pOuter = LAYER_PAD.OUTER;

  // --- [npc_01 金斯利] 深炭灰直筒西裤 ---
  if (bottomId === "npc_charcoal_trousers") {
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x33363d);
  }

  // --- [npc_03 托比] 天蓝工装短裤 ---
  else if (bottomId === "npc_toby_shorts") {
    const legH = m.h * 0.40;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x4a89dc);
    part.box(0, -legH + 0.32, 0, m.w + pBase + 0.16, 0.48, m.d + pBase + 0.16, 0x3a73bf);
  }

  // --- [npc_04 克莱儿 · 形态B] 深森林炭绿修身长袜裤 + 象牙白轻型腿带（上松下紧利落比例） ---
  else if (bottomId === "npc_exo_pants") {
    const legH = m.h * 0.88;
    const tightCol = 0x27302d;
    const ivory = 0xf4efe4;
    const brass = 0xd6b06b;
    part.box(0, -legH * 0.5, 0, m.w + pBase * 0.82, legH, m.d + pBase * 0.82, tightCol);
    // 大腿中段轻型象牙白腿环 + 小黄铜扣（去重装甲感）
    part.box(0, -legH * 0.26, 0, m.w + pBase + 0.12, 0.56, m.d + pBase + 0.12, ivory);
    part.box(0, -legH * 0.26, m.d * 0.5 + pBase * 0.56 + 0.10, 0.46, 0.36, 0.16, brass, false);
  }

  // --- [npc_05 雷恩 · 形态A] 深炭褐耐磨打铁工装裤 ---
  else if (bottomId === "npc_blacksmith_pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.12, legH, m.d + pBase + 0.12, 0x36312d);
    part.box(0, -legH * 0.48, m.d * 0.5 + pBase * 0.56, m.w * 0.74, 1.65, 0.28, 0x26221f, false);
  }

  // --- [npc_06 瓦特 · 形态A] 深铁灰耐磨工程工装裤（膝部补片 + 侧袋） ---
  else if (bottomId === "npc_iron_cargo_pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.12, legH, m.d + pBase + 0.12, 0x3c414a);
    part.box(0, -legH * 0.48, m.d * 0.5 + pBase * 0.56, m.w * 0.76, 1.75, 0.28, 0x4d525c, false);
    part.box(m.w * 0.5 + pBase * 0.56, -legH * 0.34, 0, 0.34, 1.65, m.d * 0.68, 0x31363e, false);
  }

  // --- [npc_06 瓦特 · 形态B] 卡其色宽松休闲工装裤（侧袋 + 浅卡其挽脚） ---
  else if (bottomId === "npc_watt_cargo_pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.16, legH, m.d + pBase + 0.16, 0xc4a476);
    part.box(m.w * 0.5 + pBase * 0.58, -legH * 0.34, 0, 0.36, 1.75, m.d * 0.70, 0xb08e5f, false);
    part.box(0, -legH + 0.46, 0, m.w + pBase + 0.28, 0.82, m.d + pBase + 0.28, 0xdcc39b);
  }

  // --- [npc_07 薇拉] 深灰连裤袜 ---
  else if (bottomId === "npc_vera_tights") {
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase * 0.75, legH, m.d + pBase * 0.75, 0x363a45);
  }

  // --- [npc_08 玛茜] 提亮靛蓝牧场牛仔裤 + 侧袋 + 膝盖磨白 + 浅蓝卷边 ---
  else if (bottomId === "npc_ranch_jeans") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x3d5c85);
    part.box(m.w * 0.5 + pBase * 0.56, -legH * 0.36, 0, 0.34, 1.72, m.d * 0.68, 0x2e4a6e, false);
    part.box(0, -legH * 0.54, m.d * 0.5 + pBase * 0.54, m.w * 0.68, 1.25, 0.14, 0x52749e, false);
    part.box(0, -legH + 0.45, 0, m.w + pBase + 0.22, 0.82, m.d + pBase + 0.22, 0x6c8fb8);
  }

  // --- [npc_09 海克] 提亮灰蓝水手长裤（与藏青大衣拉开色差） ---
  else if (bottomId === "npc_sailor_pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.12, legH, m.d + pBase + 0.12, 0x52657d);
  }

  // --- [npc_10 贝儿] 浅水洗蓝牛仔短裤 + 膝盖爬树创可贴 ---
  else if (bottomId === "npc_belle_shorts") {
    const legH = m.h * 0.40;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x6a95c9);
    part.box(0, -legH + 0.28, 0, m.w + pBase + 0.14, 0.42, m.d + pBase + 0.14, 0x9fc2eb);
    // 膝盖皮肤处贴爬树蹭破的小创可贴（outlined=false）
    part.box(0, -m.h * 0.56, m.d * 0.5 + 0.10, 1.15, 0.52, 0.14, 0xfff2e6, false);
    part.box(0, -m.h * 0.56, m.d * 0.5 + 0.14, 0.42, 0.40, 0.12, 0xf2d1be, false);
  }

  // --- [npc_12 巴克] 深黑直筒西裤 ---
  else if (bottomId === "npc_black_trousers") {
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x1e2024);
  }

  // --- [npc_14 老怀特] 深藏青防水工装裤 ---
  else if (bottomId === "npc_navy_rain_pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.12, legH, m.d + pBase + 0.12, 0x1b2e4b);
  }

  // --- [npc_15 芬恩] 卷腿海蓝防水背带短裤（双道白卷边） ---
  else if (bottomId === "npc_finn_shorts") {
    const legH = m.h * 0.44;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x2e6f9e);
    part.box(0, -legH + 0.36, 0, m.w + pBase + 0.18, 0.56, m.d + pBase + 0.18, 0xf2f7fa);
  }

  // --- [npc_16 叶琳] 深卡其绿修身马裤 ---
  else if (bottomId === "npc_ranger_pants") {
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x465441);
  }

  // --- [npc_17 伍德] 深棕耐磨木工工装长裤 ---
  else if (bottomId === "npc_wood_cargo_pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.12, legH, m.d + pBase + 0.12, 0x4a3b30);
    part.box(0, -legH * 0.48, m.d * 0.5 + pBase * 0.56, m.w * 0.76, 1.75, 0.28, 0x362a21, false);
  }

  // --- [npc_18 温蒂 · 形态A] 深藏青修身长裤 ---
  else if (bottomId === "npc_doctor_pants") {
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x24334a);
  }

  // --- [npc_13 菲娅 · 形态A] 深曜石黑高腰修身调酒师长裤 + 侧缝三色鸡尾酒细织带 ---
  else if (bottomId === "npc_fia_bartender_pants") {
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x1c1e26);
    // 按立绘将膝部横杠改为沿裤腿外侧纵贯的三色鸡尾酒细织带
    const sx = m.w * 0.5 + pBase * 0.54;
    for (const dir of [-1, 1]) {
      part.box(dir * sx, -legH * 0.5, 0.38, 0.14, legH * 0.92, 0.24, 0xff4769, false);
      part.box(dir * sx, -legH * 0.5, 0.08, 0.14, legH * 0.92, 0.24, 0xffb833, false);
      part.box(dir * sx, -legH * 0.5, -0.22, 0.14, legH * 0.92, 0.24, 0x3de0c8, false);
    }
  }

  // --- [npc_04 克莱儿 · 形态B] 温暖象牙白×鼠尾草绿轻型机能短靴（避免重型装甲靴） ---
  if (shoesId === "npc_exo_boots") {
    const bootH = m.h * 0.28;
    const sole = 0x6f7f6c;
    const ivory = 0xf2ebe0;
    const strap = 0xd6cdb9;
    const buckle = 0x869e82;
    part.box(0, -m.h + bootH * 0.5, 0.14, m.w + pOuter * 0.72, bootH, m.d + pOuter * 0.96, ivory);
    part.box(0, -m.h + 0.30, 0.20, m.w + pOuter * 0.82, 0.54, m.d + pOuter * 1.12, sole);
    part.box(0, -m.h + bootH * 0.72, 0.10, m.w + pOuter * 0.78, 0.48, m.d + pOuter * 0.88, strap);
    part.box(0, -m.h + bootH * 0.72, m.d * 0.5 + pOuter * 0.50, 0.52, 0.32, 0.18, buckle, false);
  }
}

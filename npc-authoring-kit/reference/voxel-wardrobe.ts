// ============================================================
// 3D 体素模块化服装与五区小配饰库（VoxelWardrobe）
//
// 严格遵循分层厚度（LAYER_PAD）与骨骼挂载分区：
// - 核心服装：headwear（头饰/帽子）、top（上衣）、bottom（下装）、shoes（鞋子）
// - 五区配饰：faceAcc（面部）、neckAcc（颈部）、backAcc（背部）、
//            waistAcc（腰部）、handAcc（手腕/手持，挂左手不与右手农具冲突）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import {
  LAYER_PAD,
  OutlinedVoxelPart,
  hexFromCss,
  shadeHex,
} from "./voxel-human.ts";
import { slotHas, type Appearance, type VoxelStyleId } from "./skeleton.ts";

export interface HeadMetrics {
  hw: number;
  hh: number;
  hd: number;
  topY: number;
  eyeY: number;
  eyeX: number;
  fz: number;
}

export interface TorsoMetrics {
  w: number;
  h: number;
  d: number;
  waistW: number;
  waistD: number;
  hipW: number;
  hipD: number;
}

export interface LimbMetrics {
  w: number;
  h: number;
  d: number;
}

// ============================================================
// 1. 头饰 / 帽子（headwear）+ 面部配饰（faceAcc）
// ============================================================

export function addHeadwearAndFaceAcc(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: HeadMetrics,
): void {
  const hw = app.outfit.headwear;
  const face = app.outfit.faceAcc;
  const hairCol = hexFromCss(app.outfit.hairColor, 0x42587a);

  // --- 头饰 / 帽子（支持多选叠加，如 鲸鱼耳鳍 + 女仆帽！） ---
  if (slotHas(hw, "straw_hat")) {
    const straw = 0xe9c77b;
    const strawDark = 0xc9a054;
    const band = 0xd65a4f;
    part.box(0, m.topY + 0.95, 0, m.hw + 5.8, 0.9, m.hd + 5.6, straw);
    part.box(0, m.topY + 2.55, 0, m.hw + 0.8, 2.5, m.hd + 0.6, straw);
    part.box(0, m.topY + 3.85, 0, m.hw - 1.0, 0.7, m.hd - 1.0, strawDark);
    part.box(0, m.topY + 1.65, 0, m.hw + 1.2, 0.9, m.hd + 1.0, band);
  }
  if (slotHas(hw, "cat_ears")) {
    // 纯粹立耳猫耳（去掉发箍，同发色 + 粉嫩内耳；若斜戴迷你小礼帽则自动避让左耳不穿帽！）
    const earCol = shadeHex(hairCol, 0.90);
    const innerPink = 0xffa8bc;
    const hatCoversLeft = slotHas(hw, "top_hat");
    for (const dir of [-1, 1]) {
      if (dir === -1 && hatCoversLeft) continue;
      const ex = dir * (m.hw * 0.34);
      part.box(ex, m.topY + 1.85, 0.35, 2.7, 2.1, 1.5, earCol);
      part.box(ex + dir * 0.2, m.topY + 3.1, 0.35, 1.65, 1.2, 1.3, earCol);
      part.box(ex, m.topY + 1.8, 1.08, 1.35, 1.35, 0.35, innerPink, false);
    }
  }
  if (slotHas(hw, "beret")) {
    const beret = 0xb8475a;
    const beretDark = 0x8f3344;
    part.box(0, m.topY + 0.95, 0, m.hw + 1.4, 0.85, m.hd + 1.4, beretDark);
    part.box(0.55, m.topY + 2.15, -0.1, m.hw + 2.6, 1.85, m.hd + 2.2, beret);
    part.box(0.4, m.topY + 3.35, -0.1, 1.0, 0.85, 1.0, beretDark);
  }
  if (slotHas(hw, "maid_cap")) {
    // 深海 鲸鱼娘经典洁白蕾丝褶皱女仆帽/发箍（可与鲸鱼耳鳍完美叠戴！）
    const lace = 0xfafcff;
    const laceShade = 0xdce6f5;
    // 头顶弧形白色褶皱蕾丝发箍
    part.box(0, m.topY + 1.45, 0.85, m.hw + 0.6, 1.45, 1.6, lace);
    part.box(0, m.topY + 2.25, 0.85, m.hw * 0.78, 0.95, 1.35, lace);
    // 顶部蕾丝波浪花边凸起
    for (const ox of [-3.2, -1.6, 0, 1.6, 3.2]) {
      part.box(ox, m.topY + 2.75, 0.9, 1.05, 0.65, 1.1, lace);
    }
    // 两侧垂落到耳上方的白色蕾丝边
    part.box(-m.hw * 0.54 - 0.15, m.hh * 0.86, 0.8, 1.0, 2.2, 1.4, laceShade);
    part.box(m.hw * 0.54 + 0.15, m.hh * 0.86, 0.8, 1.0, 2.2, 1.4, laceShade);
  }
  if (slotHas(hw, "noble_bow")) {
    // 暖橘 贵族大小姐标志性侧边黑金橘星芒蝴蝶结发饰 + 象牙白飘带（参照官方贵族大小姐立绘！）
    const bx = m.hw * 0.46;
    const by = m.hh * 0.88;
    const bz = 1.4;
    // 黑色大蝴蝶结双翼
    part.box(bx - 0.6, by + 0.4, bz, 1.8, 1.35, 1.0, 0x221e24);
    part.box(bx + 1.0, by - 0.1, bz - 0.2, 1.8, 1.45, 1.0, 0x221e24);
    // 中心橘金星芒徽饰
    part.box(bx + 0.2, by + 0.2, bz + 0.35, 1.15, 1.15, 0.45, 0xe28336, false);
    // 垂落的象牙白与黑色双色小飘带
    part.box(bx + 0.7, by - 1.5, bz - 0.1, 0.85, 2.2, 0.55, 0xfaf5eb);
    part.box(bx + 1.35, by - 1.7, bz - 0.25, 0.75, 2.4, 0.55, 0x221e24);
  }
  if (slotHas(hw, "star_clip")) {
    // 真正的 星彩 四色十字四角星发夹 ✦（中白金核 + 上红/右黄/下绿/左蓝四尖，绝不再像微软徽标！）
    const sx = m.hw * 0.35;
    const sy = m.topY + 0.35;
    const sz = m.hd * 0.5 + 0.96;
    part.box(sx, sy, sz + 0.06, 0.85, 0.85, 0.38, 0xfafcff, false);
    part.box(sx, sy + 0.85, sz, 0.58, 0.95, 0.36, 0xea4335, false);
    part.box(sx + 0.85, sy, sz, 0.95, 0.58, 0.36, 0xfbbc05, false);
    part.box(sx, sy - 0.85, sz, 0.58, 0.95, 0.36, 0x34a853, false);
    part.box(sx - 0.85, sy, sz, 0.95, 0.58, 0.36, 0x4285f4, false);
  }
  if (slotHas(hw, "dragon_horns")) {
    // 严格还原白龙娘参考图：从额角两侧长出的超大号、厚实优雅弯月白龙角（象牙白 + 淡银灰角纹！）
    const horn = 0xf7f9fd;
    const hornShade = 0xdce2f0;
    const ridge = 0xc5cde0;
    for (const dir of [-1, 1]) {
      const hx = dir * (m.hw * 0.44);
      const hz = 1.6;
      // 粗壮额角根部（略向外侧伸出）
      part.box(hx, m.topY + 1.1, hz, 2.1, 2.0, 2.1, horn);
      part.box(hx + dir * 0.95, m.topY + 2.45, hz - 0.35, 1.85, 2.0, 1.85, hornShade);
      // 向外上方高高扬起的弯月弧度
      part.box(hx + dir * 1.45, m.topY + 4.0, hz - 0.75, 1.5, 2.1, 1.5, horn);
      // 顶部优雅微向内收拢的弯月角尖
      part.box(hx + dir * 1.05, m.topY + 5.55, hz - 0.95, 1.15, 1.85, 1.15, hornShade);
      part.box(hx + dir * 0.45, m.topY + 6.75, hz - 1.0, 0.82, 1.25, 0.82, horn);
      // 环状角节纹理
      part.box(hx + dir * 0.5, m.topY + 1.85, hz - 0.15, 2.05, 0.42, 2.05, ridge, false);
      part.box(hx + dir * 1.25, m.topY + 3.25, hz - 0.55, 1.75, 0.38, 1.75, ridge, false);
    }
  }
  if (slotHas(hw, "gothic_crown")) {
    // 暗夜 哥特大小姐：头顶黑金迷你小皇冠 + 两侧黑色小蝙蝠翼发饰！
    const black = 0x1f1c24;
    const gold = 0xd4ad5c;
    const ruby = 0xb01e34;
    // 头顶居中黑金小皇冠
    part.box(0, m.topY + 1.15, 1.6, 3.0, 1.1, 1.8, black);
    part.box(-1.05, m.topY + 1.9, 1.6, 0.72, 0.75, 0.9, gold);
    part.box(0, m.topY + 2.15, 1.6, 0.85, 1.0, 0.95, gold);
    part.box(1.05, m.topY + 1.9, 1.6, 0.72, 0.75, 0.9, gold);
    part.box(0, m.topY + 1.2, 2.55, 0.75, 0.75, 0.25, ruby, false);
    // 两侧黑色蝴蝶结 + 展翅小蝙蝠翼发饰
    for (const dir of [-1, 1]) {
      const bx = dir * (m.hw * 0.54 + 0.65);
      const by = m.hh * 0.84;
      part.box(bx, by, 0.2, 1.6, 1.5, 1.2, black);
      part.box(bx + dir * 1.45, by + 0.45, -0.2, 2.0, 1.35, 0.85, black);
      part.box(bx + dir * 2.55, by + 0.15, -0.4, 1.3, 0.95, 0.75, 0x2c2733);
    }
  }
  if (slotHas(hw, "whale_fins")) {
    // 宽根部三角形、向后掠且自然下垂的大鲸鱼耳鳍（跟随发色同步变化 + 浅冰白下沿 + 亮色耳根小结）
    const finMid = hairCol;
    const finDark = shadeHex(hairCol, 0.78);
    const finPale = 0xdfecff;
    const bowBlue = shadeHex(hairCol, 1.32);
    for (const dir of [-1, 1]) {
      const baseX = dir * (m.hw * 0.56 + 1.0);
      const baseY = m.hh * 0.46;
      part.box(baseX, baseY, -0.45, 2.4, 3.6, 2.6, finDark);
      part.box(baseX + dir * 0.15, baseY - 1.85, -0.55, 2.2, 1.05, 2.2, finPale);
      part.box(baseX + dir * 1.75, baseY - 0.75, -1.55, 2.4, 2.7, 2.2, finMid);
      part.box(baseX + dir * 1.85, baseY - 2.2, -1.65, 2.2, 0.95, 1.9, finPale);
      part.box(baseX + dir * 3.35, baseY - 1.55, -2.75, 2.1, 1.85, 1.8, finDark);
      part.box(baseX + dir * 3.35, baseY - 2.55, -2.8, 1.8, 0.75, 1.5, finPale);
      part.box(baseX + dir * 4.55, baseY - 2.15, -3.7, 1.5, 1.15, 1.35, finDark);
      part.box(baseX - dir * 0.25, baseY + 1.75, 0.65, 1.4, 0.95, 0.6, bowBlue, false);
    }
  }
  if (slotHas(hw, "fox_ears")) {
    // 宽大横展大狐耳（跟随发色同步变化 + 雪白蓬松内耳毛，优雅向左右侧上方舒展！）
    const furDark = hairCol;
    const furTip = shadeHex(hairCol, 1.24);
    const furWhite = 0xf4f6fa;
    const accentBlue = 0x4c8df5;
    for (const dir of [-1, 1]) {
      const bx = dir * (m.hw * 0.44 + 0.8);
      const by = m.topY + 1.1;
      // 宽厚耳根 + 白色内耳绒毛
      part.box(bx, by, 0.0, 2.8, 2.6, 1.9, furDark);
      part.box(bx + dir * 0.2, by - 0.1, 0.72, 2.0, 1.7, 0.65, furWhite, false);
      // 外展中段狐耳（略微横向拉宽，与竖直猫耳彻底区分！）
      part.box(bx + dir * 2.0, by + 0.65, -0.25, 2.6, 2.1, 1.6, furDark);
      part.box(bx + dir * 2.0, by + 0.55, 0.45, 1.8, 1.2, 0.55, furWhite, false);
      // 优雅尖锐黑狐耳尖
      part.box(bx + dir * 3.8, by + 1.1, -0.45, 1.8, 1.4, 1.2, furTip);
      part.box(bx + dir * 4.8, by + 1.3, -0.55, 1.1, 0.85, 0.95, furDark);
    }
    // 左侧耳根点缀极光蓝小铃铛/银扣
    part.box(m.hw * 0.46 + 1.1, m.topY + 0.1, 1.0, 0.85, 0.85, 0.55, accentBlue, false);
  }
  if (slotHas(hw, "sleep_mask")) {
    // 黑狐 黑狐标志性：架在头顶额前的黑底蕾丝睡眼眼罩 + 银白「Z」小徽章！
    const black = 0x1d1e26;
    const lace = 0xf5f7fb;
    const silver = 0xdbe2f0;
    const mz = m.hd * 0.5 + 0.55;
    const my = m.topY + 0.85;
    // 白色蕾丝荷叶外边
    part.box(0, my, mz - 0.12, 6.8, 2.5, 0.65, lace);
    // 墨黑眼罩本体
    part.box(0, my, mz + 0.14, 5.8, 1.85, 0.55, black, false);
    // 左右两条可爱弯弯闭眼睫毛线
    part.box(-1.55, my - 0.1, mz + 0.42, 1.45, 0.30, 0.18, lace, false);
    part.box(1.55, my - 0.1, mz + 0.42, 1.45, 0.30, 0.18, lace, false);
    // 眼罩右侧精致黑底银边「Z」小徽标
    part.box(3.55, my - 0.35, mz + 0.15, 1.35, 1.35, 0.55, black);
    part.box(3.55, my - 0.35, mz + 0.42, 0.78, 0.78, 0.18, silver, false);
  }
  if (slotHas(hw, "moon_prism")) {
    // 月影 月之暗面女款标志性头饰：洁白蕾丝发箍 + 头顶前侧银白弯月 + 黑色三棱镜 + 七彩彩虹折射光束 + 藏蓝 K 蝴蝶结！（完整露于发冠外侧，零遮挡！）
    const lace = 0xf7f9ff;
    const navy = 0x20274c;
    const silver = 0xe8eefc;
    const prismBlack = 0x161822;
    // 洁白蕾丝发箍（抬高至发冠上方，清晰不穿发）
    part.box(0, m.topY + 1.55, 0.35, m.hw * 0.92, 1.15, 1.45, lace);
    part.box(-m.hw * 0.48, m.topY + 0.85, 0.35, 1.25, 1.5, 1.35, lace);
    part.box(m.hw * 0.48, m.topY + 0.85, 0.35, 1.25, 1.5, 1.35, lace);
    // 右上额冠：银白弯月 + 黑色三棱镜 + 折射彩虹光束 + 午夜蓝 K 蝴蝶结（大幅前移至额冠前沿，正面清晰耀眼！）
    const px = m.hw * 0.32;
    const py = m.topY + 1.95;
    const pz = m.hd * 0.5 + 0.65;
    // 银白弯月弧
    part.box(px - 1.1, py + 0.35, pz - 0.15, 1.1, 2.3, 0.60, silver);
    part.box(px - 0.45, py + 1.15, pz - 0.15, 1.3, 0.78, 0.60, silver);
    part.box(px - 0.45, py - 0.45, pz - 0.15, 1.3, 0.78, 0.60, silver);
    // 黑色三棱镜（阶梯三角）
    part.box(px + 0.45, py, pz + 0.25, 1.9, 0.85, 0.72, prismBlack);
    part.box(px + 0.45, py + 0.75, pz + 0.25, 1.25, 0.72, 0.72, prismBlack);
    part.box(px + 0.45, py + 1.38, pz + 0.25, 0.68, 0.58, 0.72, prismBlack);
    // 从三棱镜右侧折射出的耀眼彩虹光束！（红橙黄绿蓝紫）
    const rainbow = [0xff4b5c, 0xff9f38, 0xffe047, 0x4cd964, 0x4ca3ff, 0x9b6bff];
    for (let i = 0; i < rainbow.length; i++) {
      part.box(px + 2.55, py + 0.98 - i * 0.32, pz + 0.28, 2.6, 0.30, 0.35, rainbow[i]!, false);
    }
    // 三棱镜下方午夜蓝「K」蝴蝶结
    part.box(px + 0.65, py - 1.35, pz + 0.42, 2.5, 1.4, 0.58, navy);
    part.box(px + 0.65, py - 1.35, pz + 0.75, 0.88, 0.88, 0.24, silver, false);
  }
  if (slotHas(hw, "moon_bandana")) {
    // 月影 月面少年标志性：外扩环绕发壳的午夜星空蓝潮酷额带 + 额前亮银弯月 + 三棱镜彩虹微光（四面均清晰露在头发外！）
    const navy = 0x1e2548;
    const silver = 0xedf2ff;
    const by = m.hh - 0.95;
    part.box(0, by, -0.05, m.hw + 2.55, 1.55, m.hd + 2.85, navy);
    // 额前闪耀银白弯月 + 小星点
    const bz = m.hd * 0.5 + 1.52;
    part.box(1.3, by + 0.05, bz, 1.15, 1.10, 0.28, silver, false);
    part.box(1.62, by + 0.05, bz + 0.08, 0.64, 0.74, 0.22, navy, false);
    part.box(-1.6, by + 0.15, bz, 0.45, 0.45, 0.22, silver, false);
    // 左侧极细三棱镜三色彩光点缀
    part.box(-3.2, by + 0.28, bz, 0.65, 0.26, 0.22, 0xff5a68, false);
    part.box(-3.2, by + 0.0, bz, 0.65, 0.26, 0.22, 0xffe047, false);
    part.box(-3.2, by - 0.28, bz, 0.65, 0.26, 0.22, 0x4ca3ff, false);
  }
  if (slotHas(hw, "porcelain_beret")) {
    // 青花女款标志性：深靛蓝镶白毛边新中式小礼帽/贝雷帽 + 洁白青花花纹徽章 + 垂坠冰蓝流苏！
    const indigo = 0x2f3b7e;
    const white = 0xf5f7fc;
    const sky = 0x769cf5;
    const gold = 0xe8c978;
    // 优雅偏戴的靛蓝小礼帽 + 白毛滚边
    part.box(-1.4, m.topY + 1.25, 0.2, 6.2, 1.65, 6.0, indigo);
    part.box(-1.4, m.topY + 0.45, 0.2, 6.6, 0.75, 6.4, white);
    // 侧边洁白青花六角花纹徽章 + 垂坠冰蓝流苏！
    const fx = -4.6;
    part.box(fx, m.topY + 0.75, 1.35, 1.65, 1.65, 0.65, white);
    part.box(fx, m.topY + 0.75, 1.68, 0.85, 0.85, 0.25, indigo, false);
    part.box(fx - 0.4, m.topY - 0.85, 1.35, 0.55, 1.85, 0.48, sky);
    part.box(fx - 0.4, m.topY + 0.05, 1.45, 0.65, 0.42, 0.52, gold, false);
  }
  if (slotHas(hw, "jade_hairpin")) {
    // 青花温润公子标志性：深靛白玉小发冠 + 横贯青白玉簪 + 冰蓝短流苏！
    const indigo = 0x2f3b7e;
    const jade = 0xe6f0fa;
    const gold = 0xe8c978;
    const sky = 0x769cf5;
    // 发顶高束小玉冠
    part.box(0, m.topY + 1.45, -0.8, 3.2, 2.2, 2.8, indigo);
    part.box(0, m.topY + 1.45, 0.65, 1.8, 1.35, 0.35, gold, false);
    part.box(0, m.topY + 1.45, 0.82, 0.9, 0.9, 0.24, jade, false);
    // 横插青白玉簪
    part.box(0, m.topY + 1.55, -0.8, 7.6, 0.55, 0.55, jade);
    part.box(-3.9, m.topY + 1.55, -0.8, 0.85, 0.85, 0.85, gold);
    part.box(3.9, m.topY + 0.75, -0.8, 0.50, 1.55, 0.50, sky);
  }

  // --- 面部配饰（faceAcc，支持多选） ---
  if (slotHas(face, "glasses")) {
    const frame = 0x3b2c2a;
    const lens = 0xdff4ff;
    const gz = m.fz + 0.32;
    for (const dir of [-1, 1]) {
      const cx = dir * m.eyeX;
      part.box(cx, m.eyeY + 1.35, gz, 2.8, 0.36, 0.3, frame, false);
      part.box(cx, m.eyeY - 1.35, gz, 2.8, 0.36, 0.3, frame, false);
      part.box(cx - 1.3, m.eyeY, gz, 0.36, 2.7, 0.3, frame, false);
      part.box(cx + 1.3, m.eyeY, gz, 0.36, 2.7, 0.3, frame, false);
      part.box(cx + 0.65, m.eyeY + 0.72, gz + 0.04, 0.55, 0.35, 0.16, lens, false);
    }
    part.box(0, m.eyeY + 0.2, gz, 1.5, 0.34, 0.28, frame, false);
  }
  if (slotHas(face, "bandaid")) {
    const tape = 0xf4cfa8;
    const pad = 0xfff3e4;
    const bz = m.fz + 0.22;
    part.box(0, m.eyeY - 0.95, bz, 2.6, 0.82, 0.22, tape, false);
    part.box(0, m.eyeY - 0.95, bz + 0.05, 1.0, 0.72, 0.20, pad, false);
  }
}

// ============================================================
// 1.5 独立倾斜头饰（如缩至 1/3 大小、俏皮斜戴在左耳上的迷你魔术小礼帽！）
// ============================================================

export function buildTiltedHeadwear(
  app: Appearance,
  m: HeadMetrics,
  style: VoxelStyleId,
): THREE.Group | null {
  if (!slotHas(app.outfit.headwear, "top_hat")) return null;

  const part = new OutlinedVoxelPart(0.32);
  const navy = 0x262958;
  const violet = 0x3c3a7a;
  // 迷你 1/3 尺寸小礼帽（帽檐 5.0×0.65×5.0，帽身 3.4×2.6×3.4）
  part.box(0, 0.35, 0, 5.0, 0.65, 5.0, navy);
  part.box(0, 1.9, 0, 3.4, 2.55, 3.4, violet);
  part.box(0, 0.95, 0, 3.6, 0.65, 3.6, 0x6f52e8);
  // 迷你冰青四角星徽
  part.box(0, 1.85, 1.78, 0.48, 1.15, 0.22, 0x6cd0ff, false);
  part.box(0, 1.85, 1.78, 1.15, 0.48, 0.22, 0x6cd0ff, false);
  part.box(0, 1.85, 1.84, 0.44, 0.44, 0.18, 0xffffff, false);

  const hatGroup = part.toGroup(style);
  // 俏皮斜戴在左耳上方（恰好盖住左猫耳，让右猫耳元气露出！）
  hatGroup.position.set(-m.hw * 0.36, m.topY + 1.05, 0.35);
  hatGroup.rotation.z = 0.28;
  hatGroup.rotation.x = 0.08;
  return hatGroup;
}

// ============================================================
// 2. 躯干上衣（top）+ 下装腰胯部分（bottom）+ 颈/背/腰三区配饰
// ============================================================

export function addTorsoWardrobe(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: TorsoMetrics,
): void {
  const topId = app.outfit.top ?? "none";
  const bottomId = app.outfit.bottom ?? "none";
  const topCol = hexFromCss(app.outfit.topColor, 0x5b8e7d);
  const bottomCol = hexFromCss(app.outfit.bottomColor, 0x4b6b94);

  const pBase = LAYER_PAD.BASE_CLOTH;
  const pOuter = LAYER_PAD.OUTER;

  // --- 下装腰胯段（优先画在基础层，方便上衣/裙摆自然叠盖） ---
  if (
    bottomId === "shorts" ||
    bottomId === "pants" ||
    bottomId === "butler_pants" ||
    bottomId === "white_pants" ||
    bottomId === "star_shorts" ||
    bottomId === "gothic_pants" ||
    bottomId === "biker_jeans" ||
    bottomId === "piano_pants" ||
    bottomId === "jeans" ||
    bottomId === "cargo_pants" ||
    bottomId === "sport_shorts"
  ) {
    const col =
      bottomId === "shorts"
        ? 0x4b6b94
        : bottomId === "jeans"
          ? 0x3e6296
          : bottomId === "cargo_pants"
            ? 0xa8926e
            : bottomId === "sport_shorts"
              ? 0x2b3a5c
              : bottomId === "butler_pants"
                ? 0x22335e
                : bottomId === "star_shorts"
                  ? 0x262958
                  : bottomId === "gothic_pants"
                    ? 0x1e1b24
                    : bottomId === "biker_jeans"
                      ? 0x282930
                      : bottomId === "piano_pants"
                        ? 0x1a1f3d
                        : bottomId === "white_pants"
                          ? 0xf3f0ea
                          : 0x465466;
    const beltCol =
      bottomId === "butler_pants"
        ? 0x182138
        : bottomId === "sport_shorts"
          ? 0xf7f9fc
          : bottomId === "cargo_pants"
            ? 0x5c4a32
            : bottomId === "gothic_pants"
              ? 0x8f182a
              : bottomId === "biker_jeans"
                ? 0x19181e
                : bottomId === "piano_pants"
                  ? 0x141830
                  : bottomId === "star_shorts"
                    ? 0x6f52e8
                    : bottomId === "white_pants"
                      ? 0x8f4e24
                      : 0x6c4a32;
    const buckleCol =
      bottomId === "star_shorts"
        ? 0x6cd0ff
        : bottomId === "butler_pants" || bottomId === "biker_jeans" || bottomId === "piano_pants"
          ? 0xdbe6f5
          : 0xd4ad5c;
    part.box(0, m.h * 0.15, 0, m.hipW + pBase, m.h * 0.32, m.hipD + pBase, col);
    // 腰带 + 金属扣
    part.box(0, m.h * 0.31, 0, m.waistW + pBase * 1.12, m.h * 0.08, m.waistD + pBase * 1.12, beltCol);
    part.box(0, m.h * 0.31, m.waistD * 0.5 + pBase * 0.65, 1.1, m.h * 0.09, 0.3, buckleCol, false);
    if (bottomId === "biker_jeans" || bottomId === "piano_pants") {
      // 侧面银色潮酷腰链！
      const cx = m.hipW * 0.5 + pBase * 0.6;
      part.box(cx, m.h * 0.16, 0.5, 0.32, 0.42, 1.9, 0xd8dee8, false);
      part.box(cx + 0.12, m.h * 0.06, 0.5, 0.32, 0.42, 1.4, 0xc4ccd8, false);
    }
  } else if (bottomId === "skirt") {
    // 学院百褶短裙（高腰贴合 + 紧凑外翘 A 字短摆 + 细密百褶竖折 + 白边，露出修长双腿）
    const skirtCol = 0x3b4c70;
    const skirtDark = shadeHex(skirtCol, 0.80);
    const skirtDeep = shadeHex(skirtCol, 0.68);
    part.box(0, m.h * 0.28, 0, m.waistW + pBase * 0.88, m.h * 0.14, m.waistD + pBase * 0.88, skirtDark);
    part.box(0, m.h * 0.08, 0, m.hipW + pOuter + 0.85, m.h * 0.28, m.hipD + pOuter + 0.78, skirtCol);
    part.box(0, -m.h * 0.13, 0, m.hipW + pOuter + 1.65, m.h * 0.22, m.hipD + pOuter + 1.45, skirtCol);
    part.box(0, -m.h * 0.26, 0, m.hipW + pOuter + 1.78, 0.48, m.hipD + pOuter + 1.56, 0xf8f9fc);
    // 前后精致百褶暗影折线（强化百褶短裙剪影与层次辨识度）
    const pleatZ = (m.hipD + pOuter + 1.45) * 0.5 + 0.04;
    for (const px of [-2.4, -0.8, 0.8, 2.4]) {
      part.box(px, -m.h * 0.10, pleatZ, 0.28, m.h * 0.28, 0.18, skirtDeep, false);
      part.box(px, -m.h * 0.10, -pleatZ, 0.28, m.h * 0.28, 0.18, skirtDeep, false);
    }
  }

  // --- 上衣（top） ---
  if (topId === "tshirt") {
    // 清爽纯色 T 恤（盖住上胸和腰部，领口白滚边）
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, topCol);
    part.box(0, m.h * 0.43, 0, m.waistW + pBase * 1.1, m.h * 0.32, m.waistD + pBase * 1.1, topCol);
    part.box(0, m.h * 0.96, 0, m.w * 0.56, 0.6, m.d * 0.72, 0xfaf7f2);
  } else if (topId === "overalls") {
    // 农夫背带装（清爽白T内搭 + 水洗蓝牛仔背带胸兜 + 铜色背带扣，田园干农活绝配！）
    const tee = 0xfaf7f2;
    const denim = 0x3e6296;
    const denimDark = 0x304d78;
    const brass = 0xd9a84e;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, tee);
    part.box(0, m.h * 0.43, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, denim);
    part.box(0, m.h * 0.15, 0, m.hipW + pBase, m.h * 0.32, m.hipD + pBase, denim);
    // 前胸牛仔背带胸片 + 两侧肩带 + 金属铜扣
    const fz = m.d * 0.5 + pOuter * 0.35;
    part.box(0, m.h * 0.64, fz, m.w * 0.64, m.h * 0.36, 0.42, denim);
    part.box(0, m.h * 0.60, fz + 0.22, m.w * 0.36, 1.35, 0.22, denimDark, false);
    for (const dir of [-1, 1]) {
      part.box(dir * m.w * 0.26, m.h * 0.88, fz - 0.05, 0.92, m.h * 0.26, 0.36, denim, false);
      part.box(dir * m.w * 0.26, m.h * 0.88, -m.d * 0.5 - pBase * 0.45, 0.92, m.h * 0.26, 0.36, denim, false);
      part.box(dir * m.w * 0.26, m.h + 0.06, 0, 0.95, 0.32, m.d + pBase * 0.9, denim, false);
      part.box(dir * m.w * 0.26, m.h * 0.78, fz + 0.16, 0.48, 0.48, 0.20, brass, false);
    }
  } else if (topId === "hoodie") {
    // 休闲连帽卫衣（雾蓝灰卫衣 + 立体后帽兜 + 白色抽绳 + 腹部袋鼠兜 + 罗纹下摆）
    const main = 0x5c7394;
    const rib = 0x485c78;
    const white = 0xf5f8fc;
    part.box(0, m.h * 0.78, 0, m.w + pOuter, m.h * 0.44, m.d + pOuter, main);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 1.12, m.h * 0.34, m.waistD + pOuter * 1.12, main);
    part.box(0, m.h * 0.26, 0, m.hipW + pOuter * 0.92, 0.88, m.hipD + pOuter * 0.92, rib);
    // 立体帽兜 + 胸前两条白抽绳 + 袋鼠兜
    part.box(0, m.h * 0.96, -m.d * 0.28, m.w * 0.82, 1.30, m.d * 0.56, rib);
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-0.75, m.h * 0.78, fz, 0.32, 1.85, 0.20, white, false);
    part.box(0.75, m.h * 0.78, fz, 0.32, 1.85, 0.20, white, false);
    part.box(0, m.h * 0.42, fz, m.waistW * 0.68, 1.75, 0.28, rib, false);
  } else if (topId === "denim_jacket") {
    // 水洗牛仔短外套（清爽白T内搭 + 敞怀水洗蓝牛仔外套 + 铜扣双胸袋）
    const tee = 0xfaf7f2;
    const denim = 0x4b74ad;
    const denimDark = 0x395c8c;
    const brass = 0xd9a84e;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, tee);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, tee);
    part.box(-m.w * 0.34, m.h * 0.62, -0.04, m.w * 0.38 + pOuter * 0.48, m.h * 0.72, m.d + pOuter * 0.92, denim);
    part.box(m.w * 0.34, m.h * 0.62, -0.04, m.w * 0.38 + pOuter * 0.48, m.h * 0.72, m.d + pOuter * 0.92, denim);
    part.box(0, m.h * 0.62, -m.d * 0.25, m.w + pOuter * 0.92, m.h * 0.72, m.d * 0.56 + pOuter * 0.46, denim);
    part.box(0, m.h * 0.96, -0.15, m.w * 0.78, 0.90, m.d * 0.78, denimDark);
    const fz = m.d * 0.5 + pOuter * 0.52;
    part.box(-m.w * 0.32, m.h * 0.72, fz, 1.35, 1.25, 0.24, denimDark, false);
    part.box(m.w * 0.32, m.h * 0.72, fz, 1.35, 1.25, 0.24, denimDark, false);
    part.box(-m.w * 0.22, m.h * 0.52, fz, 0.38, 0.38, 0.20, brass, false);
    part.box(m.w * 0.22, m.h * 0.52, fz, 0.38, 0.38, 0.20, brass, false);
  } else if (topId === "plaid_shirt") {
    // 田园格子衬衫（暖红×藏青经典格纹翻领衬衫 + 胸口小袋）
    const red = 0xb84642;
    const navy = 0x2c3c5c;
    const cream = 0xf2e8d8;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, red);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, red);
    part.box(0, m.h * 0.96, 0, m.w * 0.62, 0.80, m.d * 0.74, red);
    // 纵横藏青/米白格纹条
    const fz = m.d * 0.5 + pBase * 0.58;
    part.box(0, m.h * 0.62, fz, 0.68, m.h * 0.68, 0.22, navy, false);
    part.box(-m.w * 0.28, m.h * 0.62, fz, 0.52, m.h * 0.66, 0.20, navy, false);
    part.box(m.w * 0.28, m.h * 0.62, fz, 0.52, m.h * 0.66, 0.20, navy, false);
    part.box(0, m.h * 0.74, fz + 0.04, m.w * 0.92, 0.52, 0.20, navy, false);
    part.box(0, m.h * 0.46, fz + 0.04, m.waistW * 0.92, 0.52, 0.20, navy, false);
    part.box(0, m.h * 0.60, fz + 0.06, m.w * 0.90, 0.26, 0.18, cream, false);
  } else if (topId === "track_jacket") {
    // 校园运动拉链夹克（活力藏青 + 胸口白拼接 + 银拉链）
    const navy = 0x263866;
    const white = 0xf5f8fc;
    const red = 0xd64b4b;
    part.box(0, m.h * 0.78, 0, m.w + pOuter * 0.92, m.h * 0.44, m.d + pOuter * 0.92, navy);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 0.92, m.h * 0.34, m.waistD + pOuter * 0.92, navy);
    part.box(0, m.h * 0.98, 0, m.w * 0.60, 0.95, m.d * 0.76, navy);
    part.box(0, m.h * 0.27, 0, m.hipW + pOuter * 0.85, 0.78, m.hipD + pOuter * 0.85, white);
    const fz = m.d * 0.5 + pOuter * 0.52;
    part.box(0, m.h * 0.72, fz, m.w * 0.92, 0.82, 0.22, white, false);
    part.box(0, m.h * 0.66, fz + 0.04, m.w * 0.92, 0.34, 0.20, red, false);
    part.box(0, m.h * 0.62, fz + 0.08, 0.34, m.h * 0.68, 0.20, 0xd8dee8, false);
  } else if (topId === "casual_suit") {
    // 休闲通勤小西装（浅暖灰修身西装 + 白衬衫 + 精致翻领与单排扣）
    const gray = 0x8d95a3;
    const grayDark = 0x6f7785;
    const white = 0xfafcff;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, white);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, white);
    part.box(-m.w * 0.32, m.h * 0.60, -0.02, m.w * 0.40 + pOuter * 0.46, m.h * 0.72, m.d + pOuter * 0.90, gray);
    part.box(m.w * 0.32, m.h * 0.60, -0.02, m.w * 0.40 + pOuter * 0.46, m.h * 0.72, m.d + pOuter * 0.90, gray);
    part.box(0, m.h * 0.60, -m.d * 0.25, m.w + pOuter * 0.90, m.h * 0.72, m.d * 0.56 + pOuter * 0.46, gray);
    const fz = m.d * 0.5 + pOuter * 0.50;
    part.box(-m.w * 0.24, m.h * 0.78, fz, 0.95, 2.0, 0.24, grayDark, false);
    part.box(m.w * 0.24, m.h * 0.78, fz, 0.95, 2.0, 0.24, grayDark, false);
    part.box(0, m.h * 0.46, fz, 0.46, 0.46, 0.22, grayDark, false);
  } else if (topId === "sweater") {
    // 学院针织毛衣（略厚的外层 + 浅米色翻领/下摆罗纹 + 胸前横条纹）
    const warm = 0xd97b59;
    const cream = 0xf8ebd6;
    part.box(0, m.h * 0.78, 0, m.w + pOuter, m.h * 0.44, m.d + pOuter, warm);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 1.15, m.h * 0.34, m.waistD + pOuter * 1.15, warm);
    part.box(0, m.h * 0.98, 0, m.w * 0.62, 0.85, m.d * 0.82, cream);
    part.box(0, m.h * 0.26, 0, m.hipW + pOuter * 0.9, 0.95, m.hipD + pOuter * 0.9, cream);
    part.box(0, m.h * 0.62, m.d * 0.5 + pOuter * 0.52, m.w * 0.9, 0.95, 0.24, cream, false);
  } else if (topId === "dress") {
    // 甜美中长蓬蓬连衣裙（娃娃领 + 明显收腰蝴蝶结腰带 + 三层渐进 A 字膝上蓬蓬裙摆，与短裙拉开轮廓区分）
    const dressMid = shadeHex(topCol, 0.92);
    const dressDark = shadeHex(topCol, 0.80);
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, topCol);
    part.box(0, m.h * 0.46, 0, m.waistW + pBase * 0.82, m.h * 0.28, m.waistD + pBase * 0.82, topCol);
    part.box(0, m.h * 0.96, m.d * 0.26, m.w * 0.66, 0.95, m.d * 0.62, 0xfffaf0);
    // 贴身收腰束带 + 小蝴蝶结
    part.box(0, m.h * 0.33, 0, m.waistW + pBase * 1.18, 0.88, m.waistD + pBase * 1.18, 0xf7e8c8);
    part.box(0, m.h * 0.33, m.waistD * 0.5 + pBase * 0.72, 1.35, 0.72, 0.30, 0xfffaf0, false);
    // 三层自然 A 字外扩中长裙摆（上收下展，底边收在膝部 -0.47h，完整露出小腿与鞋尖）
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.75, m.h * 0.26, m.hipD + pBase + 0.65, topCol);
    part.box(0, -m.h * 0.10, 0, m.hipW + pOuter + 1.55, m.h * 0.26, m.hipD + pOuter + 1.35, dressMid);
    part.box(0, -m.h * 0.32, 0, m.hipW + pOuter + 2.45, m.h * 0.22, m.hipD + pOuter + 2.05, dressDark);
    part.box(0, -m.h * 0.45, 0, m.hipW + pOuter + 2.60, 0.52, m.hipD + pOuter + 2.18, 0xfffaf0);
  } else if (topId === "maid_dress") {
    // 深海 鲸鱼娘经典蓝白女仆装（收腰蓝裙身 + 荷叶双肩带围裙 + 三层 A 字蓬蓬裙摆 + 贴合式白围裙 + 蕾丝底边）
    const dsBlue = 0x26449e;
    const dsMid = 0x203a8a;
    const dsDark = 0x1b3278;
    const white = 0xfafcff;
    // 上身蓝裙 + 收腰 + 白色圆翻领
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, dsBlue);
    part.box(0, m.h * 0.46, 0, m.waistW + pBase * 0.82, m.h * 0.28, m.waistD + pBase * 0.82, dsBlue);
    part.box(0, m.h * 0.96, m.d * 0.24, m.w * 0.70, 0.95, m.d * 0.68, white);
    // 胸前洁白围裙胸片 + 两侧立体荷叶肩带 + 蓝宝石领结
    const fz = m.d * 0.5 + pBase * 0.62;
    part.box(0, m.h * 0.62, fz, m.w * 0.58, m.h * 0.42, 0.4, white, false);
    part.box(-m.w * 0.32, m.h * 0.78, fz + 0.04, 0.75, m.h * 0.36, 0.32, white, false);
    part.box(m.w * 0.32, m.h * 0.78, fz + 0.04, 0.75, m.h * 0.36, 0.32, white, false);
    part.box(0, m.h * 0.85, m.d * 0.5 + pBase * 0.88, 1.9, 0.90, 0.42, 0x4575ff, false);
    part.box(0, m.h * 0.85, m.d * 0.5 + pBase * 1.02, 0.62, 0.62, 0.22, white, false);
    // 收紧白色腰带（含背后大蝴蝶结）
    part.box(0, m.h * 0.33, 0, m.waistW + pBase * 1.18, 0.90, m.waistD + pBase * 1.18, white);
    part.box(0, m.h * 0.33, -m.waistD * 0.5 - pBase * 0.85, 2.7, 1.45, 0.80, white);
    // 三层递进 A 字蓬蓬蓝女仆中裙摆（底边至 -0.45h，露出白色中筒袜与玛丽珍鞋）
    const d1 = m.hipD + pBase + 0.72;
    const d2 = m.hipD + pOuter + 1.45;
    const d3 = m.hipD + pOuter + 2.20;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.82, m.h * 0.26, d1, dsBlue);
    part.box(0, -m.h * 0.10, 0, m.hipW + pOuter + 1.65, m.h * 0.26, d2, dsMid);
    part.box(0, -m.h * 0.32, 0, m.hipW + pOuter + 2.55, m.h * 0.22, d3, dsDark);
    part.box(0, -m.h * 0.45, 0, m.hipW + pOuter + 2.72, 0.56, d3 + 0.16, white);
    // 顺着 A 字斜率分段贴合裙面的白色围裙覆片 + 双蓝蝴蝶结（彻底消除悬浮平板感）
    part.box(0, m.h * 0.12, d1 * 0.5 + 0.14, m.hipW * 0.66, m.h * 0.26, 0.28, white, false);
    part.box(0, -m.h * 0.12, d2 * 0.5 + 0.14, m.hipW * 0.78, m.h * 0.28, 0.28, white, false);
    part.box(-m.hipW * 0.28, -m.h * 0.16, d2 * 0.5 + 0.32, 1.05, 0.68, 0.24, 0x4575ff, false);
    part.box(m.hipW * 0.28, -m.h * 0.16, d2 * 0.5 + 0.32, 1.05, 0.68, 0.24, 0x4575ff, false);
  } else if (topId === "butler_vest") {
    // 深海 鲸鱼大执事男款（全面华丽升级：雪白蕾丝领巾 + 亮蓝宝石领针 + 深蓝双排银扣燕尾大礼服 + 银怀表链 + 天蓝内衬长燕尾！）
    const coatBlue = 0x1d357d;
    const vestBlue = 0x2c4fb5;
    const skyBlue = 0x4ca3f5;
    const white = 0xfafcff;
    const silver = 0xdbe8ff;
    // 1. 内层雪白高领衬衫 + 深海蓝收腰马甲
    part.box(0, m.h * 0.98, 0, m.w * 0.56, 0.9, m.d * 0.72, white);
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.42, m.d + pBase, white);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, vestBlue);
    // 2. 外层深海蓝贵族燕尾西装（敞怀双襟 + 银边大翻领 + 执事肩章）
    part.box(-m.w * 0.34, m.h * 0.62, -0.04, m.w * 0.38 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, coatBlue);
    part.box(m.w * 0.34, m.h * 0.62, -0.04, m.w * 0.38 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, coatBlue);
    part.box(0, m.h * 0.62, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.74, m.d * 0.56 + pOuter * 0.48, coatBlue);
    // 3. 胸前华丽立体雪白法式蕾丝领巾 (Jabot) + 亮蓝宝石领针！
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(0, m.h * 0.80, fz - 0.12, 1.55, 2.2, 0.34, white, false);
    part.box(0, m.h * 0.86, fz + 0.05, 0.88, 0.88, 0.24, skyBlue, false);
    part.box(0, m.h * 0.86, fz + 0.14, 0.42, 0.42, 0.18, silver, false);
    // 银边西装大翻领 + 胸口鲸鱼银徽章 + 斜挂银色执事怀表链！
    part.box(-m.w * 0.28, m.h * 0.80, fz, 1.05, 2.1, 0.28, silver, false);
    part.box(m.w * 0.28, m.h * 0.80, fz, 1.05, 2.1, 0.28, silver, false);
    part.box(m.w * 0.32, m.h * 0.72, fz + 0.10, 0.95, 0.72, 0.24, skyBlue, false);
    part.box(-0.7, m.h * 0.48, fz - 0.10, 0.44, 0.44, 0.22, silver, false);
    part.box(0.7, m.h * 0.48, fz - 0.10, 0.44, 0.44, 0.22, silver, false);
    // 腹侧弧形银怀表链
    part.box(m.w * 0.20, m.h * 0.36, fz - 0.06, 1.9, 0.32, 0.24, silver, false);
    part.box(m.w * 0.28, m.h * 0.28, fz - 0.06, 0.9, 0.30, 0.24, silver, false);
    // 4. 外扩飘逸深海蓝双燕尾长礼服下摆（内衬天蓝，防穿模！）
    const tailPad = pOuter + 0.55;
    part.box(-(m.hipW * 0.5 + tailPad * 0.45), -m.h * 0.14, -0.35, 0.95, m.h * 0.72, m.hipD + tailPad * 0.70, coatBlue);
    part.box(m.hipW * 0.5 + tailPad * 0.45, -m.h * 0.14, -0.35, 0.95, m.h * 0.72, m.hipD + tailPad * 0.70, coatBlue);
    part.box(-m.hipW * 0.28, -m.h * 0.18, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW * 0.48, m.h * 0.78, 0.76, coatBlue);
    part.box(m.hipW * 0.28, -m.h * 0.18, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW * 0.48, m.h * 0.78, 0.76, coatBlue);
    part.box(0, -m.h * 0.22, -(m.hipD * 0.5 + tailPad * 0.34), m.hipW + tailPad - 0.2, m.h * 0.62, 0.46, skyBlue, false);
  } else if (topId === "cardigan") {
    // 暖橘 贵族大小姐：知性学院焦糖针织开衫 + 奶白衬衫领 + 棕领结
    const camel = 0xc97b4b;
    const camelDark = 0xa86034;
    const shirt = 0xfaf5eb;
    // 内搭白衬衫
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, shirt);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, shirt);
    // 外层焦糖开衫（左右前襟敞开露出白衬衫）
    part.box(-m.w * 0.30, m.h * 0.62, 0, m.w * 0.42 + pOuter * 0.45, m.h * 0.74, m.d + pOuter * 0.85, camel);
    part.box(m.w * 0.30, m.h * 0.62, 0, m.w * 0.42 + pOuter * 0.45, m.h * 0.74, m.d + pOuter * 0.85, camel);
    part.box(0, m.h * 0.62, -m.d * 0.26, m.w + pOuter * 0.85, m.h * 0.74, m.d * 0.56 + pOuter * 0.45, camel);
    // 胸口小领结 + 纽扣
    const fz = m.d * 0.5 + pBase * 0.62;
    part.box(0, m.h * 0.86, fz, 1.7, 0.75, 0.35, 0x6e3a28, false);
    part.box(-m.w * 0.14, m.h * 0.58, fz + 0.18, 0.42, 0.42, 0.22, camelDark, false);
    part.box(-m.w * 0.14, m.h * 0.40, fz + 0.18, 0.42, 0.42, 0.22, camelDark, false);
  } else if (topId === "noble_suit") {
    // 精雕 暖橘 艺术家（十月枫林尽染 AI 狼人杀版）：
    // 白金刺绣大翻领贵族西装 + 焦糖琥珀丝绸深 V 马甲 + 敞领白衬衫 + 潇洒长衣摆！
    const ivory = 0xf7f5f0;
    const ivoryShade = 0xe8e4dc;
    const amber = 0xa8521b;
    const amberDark = 0x803a10;
    const gold = 0xe8b948;
    // 内层雪白敞领衬衫
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, 0xffffff);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, 0xffffff);
    // 中层焦糖琥珀丝绸深 V 马甲（带暗金扣）
    part.box(0, m.h * 0.40, m.d * 0.06, m.waistW + pBase * 1.15, m.h * 0.36, m.waistD + pBase * 1.15, amber);
    part.box(-m.w * 0.22, m.h * 0.72, m.d * 0.08, m.w * 0.38, m.h * 0.34, m.d + pBase * 1.15, amber);
    part.box(m.w * 0.22, m.h * 0.72, m.d * 0.08, m.w * 0.38, m.h * 0.34, m.d + pBase * 1.15, amber);
    part.box(0, m.h * 0.38, m.d * 0.5 + pBase * 0.68, 0.38, 0.38, 0.22, amberDark, false);
    part.box(0, m.h * 0.52, m.d * 0.5 + pBase * 0.68, 0.38, 0.38, 0.22, amberDark, false);
    // 外层象牙白修身贵族西装（左右前襟 + 立体西装大翻领 + 后背 + 外扩防穿模燕尾衣摆）
    part.box(-m.w * 0.36, m.h * 0.62, -0.05, m.w * 0.34 + pOuter * 0.5, m.h * 0.74, m.d + pOuter * 0.96, ivory);
    part.box(m.w * 0.36, m.h * 0.62, -0.05, m.w * 0.34 + pOuter * 0.5, m.h * 0.74, m.d + pOuter * 0.96, ivory);
    part.box(0, m.h * 0.62, -m.d * 0.26, m.w + pOuter * 0.96, m.h * 0.74, m.d * 0.56 + pOuter * 0.5, ivory);
    // 两侧与后背外扩长衣摆（严格在裤子外层，正面敞开露裤腰，任意散搭深色裤子 0 穿模！）
    const tailPad = pOuter + 0.55;
    part.box(
      -(m.hipW * 0.5 + tailPad * 0.45),
      -m.h * 0.04,
      -0.45,
      0.85,
      m.h * 0.54,
      m.hipD + tailPad * 0.7,
      ivoryShade,
    );
    part.box(
      m.hipW * 0.5 + tailPad * 0.45,
      -m.h * 0.04,
      -0.45,
      0.85,
      m.h * 0.54,
      m.hipD + tailPad * 0.7,
      ivoryShade,
    );
    part.box(
      0,
      -m.h * 0.08,
      -(m.hipD * 0.5 + tailPad * 0.55),
      m.hipW + tailPad + 0.4,
      m.h * 0.58,
      0.72,
      ivoryShade,
    );
    // 立体白色大翻领 + 左侧华丽金刺绣胸针 + 右肩金暗纹
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-m.w * 0.30, m.h * 0.84, fz, 1.35, 2.2, 0.35, ivory, false);
    part.box(m.w * 0.30, m.h * 0.84, fz, 1.35, 2.2, 0.35, ivory, false);
    part.box(m.w * 0.32, m.h * 0.72, fz + 0.12, 1.3, 1.4, 0.32, gold, false);
    part.box(-m.w * 0.32, m.h * 0.86, fz + 0.12, 1.1, 0.55, 0.28, gold, false);
  } else if (topId === "noble_gown") {
    // 精雕 暖橘 贵族大小姐（严格还原官方「贵族大小姐」白黑橘欧式宫廷长裙！）
    const ivory = 0xfaf5eb;
    const ivoryShade = 0xede4d3;
    const jetBlack = 0x221e24;
    const orange = 0xd96328;
    const gold = 0xe8b248;

    // 1. 象牙白高领荷叶宫廷上身 + 黑色领结 + 橘金星芒胸针
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, ivory);
    part.box(0, m.h * 0.98, 0, m.w * 0.54, 0.95, m.d * 0.72, ivory);
    const fz = m.d * 0.5 + pBase * 0.66;
    // 黑色领结与橘金胸针
    part.box(0, m.h * 0.82, fz, 1.45, 1.65, 0.38, jetBlack, false);
    part.box(0, m.h * 0.92, fz + 0.14, 1.05, 1.05, 0.32, orange, false);
    part.box(0, m.h * 0.92, fz + 0.24, 0.5, 0.5, 0.2, gold, false);

    // 2. 墨黑色宫廷收腰束腰 + 正面飘逸暖橘色腰结！
    part.box(0, m.h * 0.42, 0, m.waistW + pBase * 0.95, m.h * 0.30, m.waistD + pBase * 0.95, jetBlack);
    part.box(0, m.h * 0.42, m.waistD * 0.5 + pBase * 0.58, 1.30, 1.05, 0.32, orange, false);

    // 3. 象牙白收腰 A 字宫廷百褶长裙（三层递进外扩，底边收于脚踝上方 -0.66h，自然露出复古短靴鞋尖！）
    const d1 = m.hipD + pBase + 0.65;
    const d2 = m.hipD + pOuter + 1.45;
    const d3 = m.hipD + pOuter + 2.15;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.72, m.h * 0.28, d1, ivory);
    part.box(0, -m.h * 0.14, -0.08, m.hipW + pOuter + 1.65, m.h * 0.30, d2, ivory);
    part.box(0, -m.h * 0.44, -0.18, m.hipW + pOuter + 2.65, m.h * 0.32, d3, ivoryShade);
    // 底部象牙白蕾丝花边裙脚（前略短后略垂，迈步可见鞋尖）
    part.box(0, -m.h * 0.62, -0.20, m.hipW + pOuter + 2.85, 0.62, d3 + 0.18, ivory);

    // 4. 左右两侧墨黑 + 暖橘双层斜展宫廷叠裙摆（分上下两段沿 A 字外扩，不再是垂直厚墙！）
    for (const dir of [-1, 1]) {
      const sxTop = dir * (m.hipW * 0.5 + pOuter * 0.5 + 0.42);
      const sxBot = dir * (m.hipW * 0.5 + pOuter * 0.5 + 1.05);
      // 上段侧叠裙（收于腰胯处）
      part.box(sxTop, -m.h * 0.08, -0.10, 1.25, m.h * 0.38, d2 * 0.88, jetBlack);
      // 下段侧叠裙（优雅外扩至裙脚）
      part.box(sxBot, -m.h * 0.42, -0.22, 1.45, m.h * 0.38, d3 * 0.90, jetBlack);
      // 橘色内衬撞色边（贴合下段叠裙前沿）
      part.box(sxBot - dir * 0.48, -m.h * 0.40, d3 * 0.45 - 0.10, 0.85, m.h * 0.36, 0.38, orange, false);
      // 侧腰黑蝴蝶结 + 橘金星芒徽章（紧贴上段裙面）
      part.box(sxTop - dir * 0.20, -m.h * 0.06, d2 * 0.46 + 0.08, 1.35, 1.10, 0.42, jetBlack, false);
      part.box(sxTop - dir * 0.20, -m.h * 0.02, d2 * 0.46 + 0.30, 0.72, 0.72, 0.22, gold, false);
    }

    // 正面飘逸橘色长飘带（分段顺着 A 字裙面贴合垂落，消除悬空感）
    part.box(0.22, m.h * 0.12, d1 * 0.5 + 0.14, 1.28, m.h * 0.26, 0.28, orange, false);
    part.box(0.22, -m.h * 0.14, d2 * 0.5 + 0.06, 1.32, m.h * 0.30, 0.28, orange, false);
    part.box(0.22, -m.h * 0.30, d2 * 0.5 + 0.12, 1.08, 0.50, 0.28, gold, false);
  } else if (topId === "velvet_blazer") {
    // 星彩 猫娘（还原首轮截图）：黑白学院小西装 + 玫红边百褶短裙 + 四色星徽！
    const black = 0x232230;
    const white = 0xfafcff;
    const magenta = 0xe84c90;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, white);
    part.box(-m.w * 0.32, m.h * 0.62, 0, m.w * 0.40 + pOuter * 0.45, m.h * 0.74, m.d + pOuter * 0.85, black);
    part.box(m.w * 0.32, m.h * 0.62, 0, m.w * 0.40 + pOuter * 0.45, m.h * 0.74, m.d + pOuter * 0.85, black);
    part.box(0, m.h * 0.62, -m.d * 0.26, m.w + pOuter * 0.85, m.h * 0.74, m.d * 0.56 + pOuter * 0.45, black);
    // 胸口蓝粉领结 + 黑色百褶裙摆 + 玫红撞色裙边
    part.box(0, m.h * 0.84, m.d * 0.5 + pBase * 0.66, 1.65, 0.78, 0.35, 0x4285f4, false);
    part.box(0, m.h * 0.08, 0, m.hipW + pOuter + 1.1, m.h * 0.36, m.hipD + pOuter + 1.0, black);
    part.box(0, -m.h * 0.16, 0, m.hipW + pOuter + 1.9, m.h * 0.24, m.hipD + pOuter + 1.7, black);
    part.box(0, -m.h * 0.30, 0, m.hipW + pOuter + 2.0, 0.58, m.hipD + pOuter + 1.8, magenta);
  } else if (topId === "magician_coat") {
    // 星彩 猫耳魔术师少年：深黑紫蓝翻领燕尾礼服 + 星彩马甲 + 玫红领结 + 外扩燕尾摆！
    const black = 0x222032;
    const purple = 0x4b55d6;
    const gold = 0xffcf48;
    const magenta = 0xe84c90;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, 0xfafcff);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase * 1.12, m.h * 0.36, m.waistD + pBase * 1.12, purple);
    part.box(-m.w * 0.35, m.h * 0.62, -0.05, m.w * 0.36 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, black);
    part.box(m.w * 0.35, m.h * 0.62, -0.05, m.w * 0.36 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, black);
    part.box(0, m.h * 0.62, -m.d * 0.26, m.w + pOuter * 0.95, m.h * 0.74, m.d * 0.56 + pOuter * 0.48, black);
    // 外扩燕尾双下摆（防穿模）
    const tailPad = pOuter + 0.55;
    part.box(-m.hipW * 0.28, -m.h * 0.10, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW * 0.44, m.h * 0.62, 0.7, black);
    part.box(m.hipW * 0.28, -m.h * 0.10, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW * 0.44, m.h * 0.62, 0.7, black);
    // 玫红魔术领结 + 紫蓝翻领 + 金扣
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(0, m.h * 0.86, fz, 1.85, 0.82, 0.38, magenta, false);
    part.box(-m.w * 0.28, m.h * 0.82, fz, 1.0, 2.0, 0.3, purple, false);
    part.box(m.w * 0.28, m.h * 0.82, fz, 1.0, 2.0, 0.3, purple, false);
    part.box(0, m.h * 0.50, fz - 0.15, 0.45, 0.45, 0.24, gold, false);
  } else if (topId === "white_gown") {
    // 白龙 白龙娘：高贵纯白金边收腰 A 字礼服长裙 + 翡翠绿圣殿徽饰 + 前微开衩层次摆（露出精致鞋尖！）
    const white = 0xfafcff;
    const pearl = 0xe8eef7;
    const emerald = 0x10a37f;
    const gold = 0xe8c468;
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, white);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase * 0.84, m.h * 0.30, m.waistD + pBase * 0.84, white);
    // 胸口翡翠绿宝石 + 贴身金色束腰
    part.box(0, m.h * 0.82, m.d * 0.5 + pBase * 0.66, 1.35, 1.35, 0.35, emerald, false);
    part.box(0, m.h * 0.35, 0, m.waistW + pBase * 1.18, 0.86, m.waistD + pBase * 1.18, gold);
    part.box(0, m.h * 0.35, m.waistD * 0.5 + pBase * 0.72, 1.35, 1.0, 0.32, emerald, false);
    // 三层递进 A 字纯白长裙（上收下展 + 下摆前中轻开衩露出珍珠白内衬与鞋尖，后摆优雅微垂）
    const d1 = m.hipD + pBase + 0.65;
    const d2 = m.hipD + pOuter + 1.45;
    const d3 = m.hipD + pOuter + 2.25;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.72, m.h * 0.28, d1, white);
    part.box(0, -m.h * 0.14, -0.10, m.hipW + pOuter + 1.70, m.h * 0.30, d2, white);
    // 下层左右外扩微开衩外裙 + 中央略收的珍珠白内衬 + 后摆微拖尾
    const splitW = (m.hipW + pOuter + 2.85) * 0.40;
    const splitX = (m.hipW + pOuter + 2.85) * 0.30;
    part.box(-splitX, -m.h * 0.46, -0.16, splitW, m.h * 0.34, d3, white);
    part.box(splitX, -m.h * 0.46, -0.16, splitW, m.h * 0.34, d3, white);
    part.box(0, -m.h * 0.42, -0.35, m.hipW + pOuter + 1.40, m.h * 0.28, d3 * 0.76, pearl);
    part.box(0, -m.h * 0.50, -(d3 * 0.40 + 0.18), m.hipW + pOuter + 2.75, m.h * 0.38, 0.92, pearl);
    // 阶梯金边裙脚（左右前摆收于 -0.64h 露出鞋尖，后摆至 -0.70h）
    part.box(-splitX, -m.h * 0.64, -0.16, splitW + 0.15, 0.55, d3 + 0.14, gold);
    part.box(splitX, -m.h * 0.64, -0.16, splitW + 0.15, 0.55, d3 + 0.14, gold);
    part.box(0, -m.h * 0.70, -(d3 * 0.40 + 0.18), m.hipW + pOuter + 2.85, 0.55, 0.98, gold);
  } else if (topId === "knight_coat") {
    // 白龙 白龙圣殿骑士男款：纯白高领骑士礼服 + 翡翠绿斜肩绶带 + 银金肩章 + 外扩骑士下摆！
    const white = 0xf8faff;
    const silver = 0xdbe4f0;
    const emerald = 0x10a37f;
    const gold = 0xe8c468;
    part.box(0, m.h * 0.78, 0, m.w + pOuter * 0.92, m.h * 0.44, m.d + pOuter * 0.92, white);
    part.box(0, m.h * 0.44, 0, m.waistW + pOuter * 0.92, m.h * 0.32, m.waistD + pOuter * 0.92, white);
    // 高领骑士立领 + 金边
    part.box(0, m.h * 1.0, 0, m.w * 0.56, 0.95, m.d * 0.76, white);
    part.box(0, m.h * 1.02, m.d * 0.38, m.w * 0.58, 0.35, 0.28, gold, false);
    // 标志性翡翠绿斜肩绶带 + 骑士腰带
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-1.6, m.h * 0.84, fz, 1.5, 1.4, 0.32, emerald, false);
    part.box(0, m.h * 0.64, fz, 1.5, 1.5, 0.32, emerald, false);
    part.box(1.6, m.h * 0.46, fz, 1.5, 1.4, 0.32, emerald, false);
    part.box(0, m.h * 0.32, 0, m.waistW + pOuter * 1.05, 0.88, m.waistD + pOuter * 1.05, emerald);
    part.box(0, m.h * 0.32, fz + 0.08, 1.25, 0.95, 0.3, gold, false);
    // 两侧与后背外扩骑士长下摆（防穿模）
    const tailPad = pOuter + 0.55;
    part.box(-(m.hipW * 0.5 + tailPad * 0.45), -m.h * 0.06, -0.35, 0.85, m.h * 0.54, m.hipD + tailPad * 0.7, silver);
    part.box(m.hipW * 0.5 + tailPad * 0.45, -m.h * 0.06, -0.35, 0.85, m.h * 0.54, m.hipD + tailPad * 0.7, silver);
    part.box(0, -m.h * 0.10, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.4, m.h * 0.58, 0.72, silver);
  } else if (topId === "dragon_armor_f") {
    // 白龙 白龙女圣殿轻甲（高质感立体叠片银甲：深钢蓝锁甲底 + 雕花白银胸甲 + 金边护喉 + 叠层腹甲与银金护胯甲片 + 高开衩圣殿战裙！）
    const plate = 0xf4f8ff;
    const steel = 0xb9c7e0;
    const darkSteel = 0x525e78;
    const lilac = 0xa89ee0;
    const gold = 0xe8c468;
    // 1. 深钢蓝贴身内衬（制造强烈金属甲片明暗对比！）
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.34, m.waistD + pBase, darkSteel);
    part.box(0, m.h * 0.14, 0, m.hipW + pBase, m.h * 0.28, m.hipD + pBase, darkSteel);
    // 2. 立体白银胸甲 + 金边护喉领甲（Gorget）
    part.box(0, m.h * 0.78, 0, m.w + pOuter * 0.92, m.h * 0.42, m.d + pOuter * 0.92, plate);
    part.box(0, m.h * 0.98, 0, m.w * 0.62, 0.95, m.d * 0.78, steel);
    part.box(0, m.h * 1.00, m.d * 0.40, m.w * 0.56, 0.38, 0.28, gold, false);
    // 胸甲立体金属浮雕 V 脊 + 淡紫圣晶 + 两侧金铆钉
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(0, m.h * 0.80, fz, m.w * 0.84, 0.46, 0.30, steel, false);
    part.box(0, m.h * 0.76, fz + 0.08, 1.25, 1.65, 0.34, lilac, false);
    part.box(0, m.h * 0.76, fz + 0.18, 0.60, 0.85, 0.22, gold, false);
    part.box(-m.w * 0.30, m.h * 0.86, fz + 0.06, 0.42, 0.42, 0.22, gold, false);
    part.box(m.w * 0.30, m.h * 0.86, fz + 0.06, 0.42, 0.42, 0.22, gold, false);
    // 3. 分层金属腹甲片 + 金边骑士腰带 + 侧腰银金护胯甲片 (Tassets)
    part.box(0, m.h * 0.48, 0, m.waistW + pOuter * 0.72, 0.85, m.waistD + pOuter * 0.72, steel);
    part.box(0, m.h * 0.32, 0, m.waistW + pOuter * 0.96, 0.92, m.waistD + pOuter * 0.96, plate);
    part.box(0, m.h * 0.32, fz + 0.06, 1.35, 0.95, 0.34, gold, false);
    // 4. 优雅高开衩白银轻甲战裙 + 左右立体银金甲裙片！
    const tailPad = pOuter + 0.52;
    part.box(-(m.hipW * 0.5 + tailPad * 0.44), -m.h * 0.02, 0.1, 1.15, m.h * 0.44, m.hipD + tailPad * 0.68, steel);
    part.box(m.hipW * 0.5 + tailPad * 0.44, -m.h * 0.02, 0.1, 1.15, m.h * 0.44, m.hipD + tailPad * 0.68, steel);
    part.box(-(m.hipW * 0.5 + tailPad * 0.48), -m.h * 0.22, 0.1, 1.20, 0.42, m.hipD + tailPad * 0.72, gold);
    part.box(m.hipW * 0.5 + tailPad * 0.48, -m.h * 0.22, 0.1, 1.20, 0.42, m.hipD + tailPad * 0.72, gold);
    // 后背与侧后飘逸白银长战裙摆
    part.box(-(m.hipW * 0.5 + tailPad * 0.40), -m.h * 0.36, -0.45, 0.92, m.h * 0.74, m.hipD * 0.65, plate);
    part.box(m.hipW * 0.5 + tailPad * 0.40, -m.h * 0.36, -0.45, 0.92, m.h * 0.74, m.hipD * 0.65, plate);
    part.box(0, -m.h * 0.28, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.6, m.h * 0.92, 0.80, plate);
    part.box(0, -m.h * 0.68, -(m.hipD * 0.5 + tailPad * 0.58), m.hipW + tailPad + 0.65, 0.55, 0.82, lilac);
  } else if (topId === "dragon_armor_m") {
    // 白龙 白龙男圣殿板甲（重塑高质感盔甲：暗钢锁甲内衬 + 立体斜面双层白银胸甲 + 金边护喉 + 关节分片腹甲 + 银金腿甲片！）
    const plate = 0xf4f8ff;
    const steel = 0xb4c3de;
    const darkSteel = 0x434f68;
    const lilac = 0x9b92db;
    const gold = 0xe8c468;
    // 1. 暗钢蓝锁甲内衬（凸显外层银甲的硬朗立体感！）
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.36, m.waistD + pBase, darkSteel);
    // 2. 立体双层白银圣殿胸甲 + 钢蓝斜甲片 + 金边护喉 (Gorget)
    part.box(0, m.h * 0.78, 0, m.w + pOuter * 1.04, m.h * 0.44, m.d + pOuter * 1.04, plate);
    part.box(0, m.h * 0.92, 0, m.w + pOuter * 1.12, 0.95, m.d + pOuter * 1.12, steel);
    part.box(0, m.h * 1.02, 0, m.w * 0.62, 0.95, m.d * 0.82, steel);
    part.box(0, m.h * 1.04, m.d * 0.42, m.w * 0.60, 0.36, 0.28, gold, false);
    // 胸甲正面立体圣殿淡紫金边十字浮雕 + 四角金铆钉
    const fz = m.d * 0.5 + pOuter * 0.60;
    part.box(0, m.h * 0.76, fz, 1.15, 2.3, 0.34, lilac, false);
    part.box(0, m.h * 0.80, fz, 2.7, 0.90, 0.34, lilac, false);
    part.box(0, m.h * 0.80, fz + 0.12, 0.85, 0.85, 0.24, gold, false);
    part.box(-m.w * 0.34, m.h * 0.84, fz, 0.46, 0.46, 0.24, gold, false);
    part.box(m.w * 0.34, m.h * 0.84, fz, 0.46, 0.46, 0.24, gold, false);
    // 3. 两段式关节叠片腹甲 (Faulds) + 金扣重型骑士腰带
    part.box(0, m.h * 0.52, 0, m.waistW + pOuter * 0.82, 0.78, m.waistD + pOuter * 0.82, steel);
    part.box(0, m.h * 0.38, 0, m.waistW + pOuter * 0.92, 0.78, m.waistD + pOuter * 0.92, plate);
    part.box(0, m.h * 0.28, 0, m.waistW + pOuter * 1.04, 0.82, m.waistD + pOuter * 1.04, darkSteel);
    part.box(0, m.h * 0.28, fz + 0.05, 1.45, 0.95, 0.34, gold, false);
    // 4. 外扩多层银金骑士腿甲裙片 (Tassets) + 后背圣殿战袍摆（防穿模！）
    const tailPad = pOuter + 0.56;
    part.box(-(m.hipW * 0.5 + tailPad * 0.46), -m.h * 0.05, 0.0, 1.15, m.h * 0.54, m.hipD + tailPad * 0.74, plate);
    part.box(m.hipW * 0.5 + tailPad * 0.46, -m.h * 0.05, 0.0, 1.15, m.h * 0.54, m.hipD + tailPad * 0.74, plate);
    part.box(-(m.hipW * 0.5 + tailPad * 0.50), -m.h * 0.28, 0.0, 1.22, 0.46, m.hipD + tailPad * 0.78, gold);
    part.box(m.hipW * 0.5 + tailPad * 0.50, -m.h * 0.28, 0.0, 1.22, 0.46, m.hipD + tailPad * 0.78, gold);
    part.box(0, -m.h * 0.14, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.5, m.h * 0.68, 0.78, steel);
    part.box(0, -m.h * 0.44, -(m.hipD * 0.5 + tailPad * 0.58), m.hipW + tailPad + 0.55, 0.50, 0.80, gold);
  } else if (topId === "star_cat_dress") {
    // 星彩 星彩星彩猫娘装（严格还原图二：深蓝紫露脐星彩短上衣 + 洁白蓬蓬短裙 + 侧飘星彩长披摆！）
    const navy = 0x262958;
    const violet = 0x6f52e8;
    const white = 0xfafcff;
    const cyan = 0x6cd0ff;
    // 上身深蓝紫露脐短小马甲（腰部自然露出皮肤！）
    part.box(0, m.h * 0.80, 0, m.w + pBase, m.h * 0.36, m.d + pBase, navy);
    part.box(0, m.h * 0.64, 0, m.w + pOuter * 0.7, m.h * 0.14, m.d + pOuter * 0.7, violet);
    // 胸口洁白 V 领 + 闪亮四角星
    const fz = m.d * 0.5 + pOuter * 0.42;
    part.box(0, m.h * 0.84, fz, 2.2, 1.25, 0.3, white, false);
    part.box(0, m.h * 0.66, fz + 0.08, 1.0, 1.0, 0.28, cyan, false);
    // 洁白蓬蓬百褶短裙 + 深蓝紫不对称外罩星彩片 + 两侧飘带长披摆
    part.box(0, m.h * 0.16, 0, m.hipW + pBase, m.h * 0.22, m.hipD + pBase, navy);
    part.box(0, -m.h * 0.06, 0, m.hipW + pOuter + 1.5, m.h * 0.32, m.hipD + pOuter + 1.4, white);
    // 左前深蓝紫星彩外片 + 银星装饰
    part.box(-m.hipW * 0.22, -m.h * 0.06, m.hipD * 0.5 + pOuter * 0.75 + 0.35, m.hipW * 0.58, m.h * 0.36, 0.42, navy, false);
    part.box(m.hipW * 0.26, -m.h * 0.04, m.hipD * 0.5 + pOuter * 0.75 + 0.4, 1.0, 1.0, 0.28, cyan, false);
    // 两侧和后方飘逸的紫蓝星彩长披摆
    const tailPad = pOuter + 0.55;
    part.box(-(m.hipW * 0.5 + tailPad * 0.48), -m.h * 0.20, -0.5, 0.9, m.h * 0.72, 2.4, violet);
    part.box(m.hipW * 0.5 + tailPad * 0.48, -m.h * 0.20, -0.5, 0.9, m.h * 0.72, 2.4, violet);
    part.box(0, -m.h * 0.18, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.4, m.h * 0.68, 0.72, navy);
  } else if (topId === "star_magician_coat") {
    // 星彩 星彩魔术猫少年（华丽升级版：正面可见不对称冰青边星彩半斗篷 + 四色宝石星链 + 星云紫大翻领 + 飘逸双燕尾星彩摆！）
    const navy = 0x262958;
    const violet = 0x6f52e8;
    const white = 0xfafcff;
    const cyan = 0x6cd0ff;
    const gold = 0xffcf48;
    // 1. 洁白立领内搭衬衫
    part.box(0, m.h * 0.98, 0, m.w * 0.56, 0.85, m.d * 0.72, white);
    part.box(0, m.h * 0.80, 0, m.w + pBase, m.h * 0.42, m.d + pBase, white);
    part.box(0, m.h * 0.46, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, white);
    // 2. 深蓝紫收腰魔术礼服 + 星云紫翻领 + 星云紫宽腰封
    part.box(-m.w * 0.30, m.h * 0.62, -0.02, m.w * 0.42 + pOuter * 0.46, m.h * 0.58, m.d + pOuter * 0.88, navy);
    part.box(m.w * 0.30, m.h * 0.62, -0.02, m.w * 0.42 + pOuter * 0.46, m.h * 0.58, m.d + pOuter * 0.88, navy);
    part.box(0, m.h * 0.62, -m.d * 0.26, m.w + pOuter * 0.88, m.h * 0.58, m.d * 0.56 + pOuter * 0.46, navy);
    part.box(0, m.h * 0.33, 0, m.waistW + pOuter * 0.96, 1.05, m.waistD + pOuter * 0.96, violet);
    const fz = m.d * 0.5 + pOuter * 0.54;
    // 星云紫大翻领 + 金扣
    part.box(-m.w * 0.28, m.h * 0.76, fz, 1.05, 1.9, 0.28, violet, false);
    part.box(m.w * 0.28, m.h * 0.76, fz, 1.05, 1.9, 0.28, violet, false);
    // 3. 胸前冰青四角星宝石领结 + 飘逸丝带
    part.box(0, m.h * 0.84, fz + 0.04, 1.9, 0.65, 0.32, cyan, false);
    part.box(0, m.h * 0.84, fz + 0.04, 0.65, 1.65, 0.32, cyan, false);
    part.box(0, m.h * 0.84, fz + 0.14, 0.58, 0.58, 0.22, white, false);
    // 4. 腰封斜挂「四色四色宝石星链」（蓝/红/黄/绿四颗魔术星钻！）
    part.box(-1.5, m.h * 0.35, fz + 0.08, 0.62, 0.62, 0.24, 0x4285f4, false);
    part.box(-0.5, m.h * 0.32, fz + 0.08, 0.62, 0.62, 0.24, 0xea4335, false);
    part.box(0.5, m.h * 0.32, fz + 0.08, 0.62, 0.62, 0.24, 0xfbbc05, false);
    part.box(1.5, m.h * 0.35, fz + 0.08, 0.62, 0.62, 0.24, 0x34a853, false);
    // 5. 正面清晰可见的「不对称星彩半斗篷」（包覆右肩至胸前，镶冰青星光滚边 + 金星扣！）
    part.box(m.w * 0.20, m.h * 0.88, -0.05, m.w * 0.70 + pOuter, m.h * 0.26, m.d + pOuter * 1.42, violet);
    part.box(m.w * 0.20, m.h * 0.74, -0.05, m.w * 0.72 + pOuter, 0.42, m.d + pOuter * 1.46, cyan);
    part.box(m.w * 0.32, m.h * 0.86, fz + 0.22, 0.95, 0.95, 0.26, gold, false);
    // 6. 两侧 + 后背不对称飘逸星彩燕尾摆（外扩防穿模，与女款星彩长披摆呼应！）
    const tailPad = pOuter + 0.55;
    part.box(-(m.hipW * 0.5 + tailPad * 0.46), -m.h * 0.12, -0.45, 0.92, m.h * 0.68, 2.5, violet);
    part.box(m.hipW * 0.5 + tailPad * 0.46, -m.h * 0.06, -0.45, 0.92, m.h * 0.52, 2.3, navy);
    part.box(0, -m.h * 0.14, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.5, m.h * 0.74, 0.74, navy);
    part.box(0, -m.h * 0.44, -(m.hipD * 0.5 + tailPad * 0.56), m.hipW + tailPad + 0.55, 0.52, 0.78, cyan);
  } else if (topId === "gothic_dress") {
    // 暗夜 哥特吸血鬼大小姐长裙（严格还原官方图：血红内衬高立领 + 墨黑金边束腰 + 前短后长血红内衬燕尾裙！）
    const black = 0x1f1c24;
    const blackShade = 0x2c2734;
    const crimson = 0x8f182a;
    const gold = 0xd4ad5c;
    // 血红内衬哥特高立领
    part.box(0, m.h * 1.0, -0.35, m.w * 0.86, 1.35, m.d * 0.82, black);
    part.box(0, m.h * 1.0, 0.25, m.w * 0.72, 1.15, 0.6, crimson, false);
    // 修身墨黑哥特胸衣 + 白色蕾丝边 + 收腰金色腰环扣
    part.box(0, m.h * 0.74, 0, m.w + pBase, m.h * 0.40, m.d + pBase, black);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase * 0.84, m.h * 0.30, m.waistD + pBase * 0.84, black);
    const fz = m.d * 0.5 + pBase * 0.64;
    part.box(0, m.h * 0.86, fz, 2.2, 0.55, 0.28, 0xfaf5eb, false);
    part.box(0, m.h * 0.36, fz + 0.04, 1.35, 1.35, 0.32, gold, false);
    part.box(0, m.h * 0.36, fz + 0.16, 0.65, 0.65, 0.20, black, false);
    // 前短后长哥特燕尾长裙（正面利落露出黑丝长腿，侧后两段式上收下展燕尾长摆 + 血红内衬 + 金边！）
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.35, m.h * 0.26, m.hipD + pBase + 0.30, black);
    part.box(0, -m.h * 0.06, 0.12, m.hipW + pOuter + 1.05, m.h * 0.22, m.hipD + pOuter + 0.75, blackShade);
    const tailPad = pOuter + 0.48;
    // 两侧两段式斜展燕尾摆（告别直上直下的硬板墙）
    for (const dir of [-1, 1]) {
      const sxTop = dir * (m.hipW * 0.5 + tailPad * 0.38);
      const sxBot = dir * (m.hipW * 0.5 + tailPad * 0.68);
      part.box(sxTop, -m.h * 0.08, -0.32, 0.95, m.h * 0.44, m.hipD + tailPad * 0.48, black);
      part.box(sxBot, -m.h * 0.44, -0.58, 1.15, m.h * 0.42, m.hipD + tailPad * 0.78, black);
      part.box(sxBot, -m.h * 0.66, -0.58, 1.22, 0.45, m.hipD + tailPad * 0.84, gold);
    }
    // 后背两段外展黑红燕尾长裙摆
    part.box(0, -m.h * 0.10, -(m.hipD * 0.5 + tailPad * 0.45), m.hipW + tailPad + 0.35, m.h * 0.46, 0.78, black);
    part.box(0, -m.h * 0.46, -(m.hipD * 0.5 + tailPad * 0.75), m.hipW + tailPad + 1.45, m.h * 0.46, 0.85, black);
    part.box(0, -m.h * 0.44, -(m.hipD * 0.5 + tailPad * 0.48), m.hipW + tailPad + 0.55, m.h * 0.54, 0.48, crimson, false);
    part.box(0, -m.h * 0.70, -(m.hipD * 0.5 + tailPad * 0.78), m.hipW + tailPad + 1.55, 0.45, 0.90, gold);
  } else if (topId === "gothic_coat") {
    // 暗夜 暗夜伯爵男款（与女款 100% 同世界观：血红内衬高立领 + 墨黑皮大衣 + 血红马甲 + 暗金 X 胸扣 + 外扩黑红燕尾摆！）
    const black = 0x1e1b24;
    const crimson = 0x8f182a;
    const gold = 0xd4ad5c;
    // 血红内衬高立领
    part.box(0, m.h * 1.0, -0.3, m.w * 0.82, 1.3, m.d * 0.8, black);
    part.box(0, m.h * 1.0, 0.25, m.w * 0.68, 1.1, 0.55, crimson, false);
    // 血红内搭背心 + 暗金斜扣
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.42, m.d + pBase, crimson);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, crimson);
    // 墨黑哥特大衣前襟与后背
    part.box(-m.w * 0.34, m.h * 0.62, -0.05, m.w * 0.38 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, black);
    part.box(m.w * 0.34, m.h * 0.62, -0.05, m.w * 0.38 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, black);
    part.box(0, m.h * 0.62, -m.d * 0.26, m.w + pOuter * 0.95, m.h * 0.74, m.d * 0.56 + pOuter * 0.48, black);
    // 暗金 X 徽扣与金属铆钉点缀
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(m.w * 0.28, m.h * 0.76, fz, 1.1, 1.1, 0.3, gold, false);
    part.box(-m.w * 0.28, m.h * 0.76, fz, 1.1, 1.1, 0.3, gold, false);
    part.box(0, m.h * 0.54, fz - 0.14, 1.15, 0.42, 0.24, gold, false);
    // 外扩黑红燕尾长衣摆（防穿模！）
    const tailPad = pOuter + 0.55;
    part.box(-(m.hipW * 0.5 + tailPad * 0.45), -m.h * 0.10, -0.4, 0.9, m.h * 0.62, m.hipD + tailPad * 0.7, black);
    part.box(m.hipW * 0.5 + tailPad * 0.45, -m.h * 0.10, -0.4, 0.9, m.h * 0.62, m.hipD + tailPad * 0.7, black);
    part.box(0, -m.h * 0.14, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.4, m.h * 0.68, 0.72, black);
    part.box(0, -m.h * 0.18, -(m.hipD * 0.5 + tailPad * 0.34), m.hipW + tailPad - 0.1, m.h * 0.58, 0.48, crimson, false);
  } else if (topId === "biker_jacket") {
    // 暗夜 叛逆机车皮夹克（短款敞怀重机黑皮衣 + 银色铆钉翻领 + 绯红内衬 + 内搭紧身墨黑工装背心 + 银色 X 扣皮带！）
    const leather = 0x1d1c22;
    const leatherLight = 0x2e2d36;
    const tank = 0x26252c;
    const crimson = 0x8a1c28;
    const silver = 0xd8dee8;
    // 内搭墨黑修身背心（留出锁骨微露皮肤更有叛逆少年感）
    part.box(0, m.h * 0.70, 0, m.w + pBase, m.h * 0.34, m.d + pBase, tank);
    part.box(0, m.h * 0.42, 0, m.waistW + pBase, m.h * 0.30, m.waistD + pBase, tank);
    // 敞怀短款黑皮衣左右前襟 + 厚实后背
    part.box(-m.w * 0.35, m.h * 0.64, -0.05, m.w * 0.36 + pOuter * 0.5, m.h * 0.68, m.d + pOuter * 0.95, leather);
    part.box(m.w * 0.35, m.h * 0.64, -0.05, m.w * 0.36 + pOuter * 0.5, m.h * 0.68, m.d + pOuter * 0.95, leather);
    part.box(0, m.h * 0.64, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.68, m.d * 0.56 + pOuter * 0.48, leather);
    // 重机大翻领 + 绯红内衬边 + 银色金属铆钉
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-m.w * 0.30, m.h * 0.84, fz, 1.5, 1.8, 0.32, leatherLight, false);
    part.box(m.w * 0.30, m.h * 0.84, fz, 1.5, 1.8, 0.32, leatherLight, false);
    part.box(-m.w * 0.18, m.h * 0.54, fz - 0.12, 0.45, 2.2, 0.24, crimson, false);
    part.box(m.w * 0.18, m.h * 0.54, fz - 0.12, 0.45, 2.2, 0.24, crimson, false);
    // 银色斜拉链 & 铆钉点缀
    part.box(-m.w * 0.32, m.h * 0.88, fz + 0.12, 0.42, 0.42, 0.22, silver, false);
    part.box(m.w * 0.32, m.h * 0.88, fz + 0.12, 0.42, 0.42, 0.22, silver, false);
    part.box(m.w * 0.28, m.h * 0.58, fz + 0.08, 0.36, 1.9, 0.22, silver, false);
    // 黑皮立领连帽兜（机车卫衣叠穿感）
    part.box(0, m.h * 0.96, -m.d * 0.32, m.w * 0.86, 1.25, m.d * 0.55, leatherLight);
    // 腰部重机黑皮带 + 醒目银色「X」金属腰带扣！
    part.box(0, m.h * 0.26, 0, m.hipW + pBase + 0.28, 0.92, m.hipD + pBase + 0.28, leather);
    part.box(0, m.h * 0.26, m.hipD * 0.5 + pBase * 0.65, 1.55, 1.08, 0.34, silver, false);
    part.box(0, m.h * 0.26, m.hipD * 0.5 + pBase * 0.78, 0.72, 0.58, 0.22, leather, false);
  } else if (topId === "fox_scholar_dress") {
    // 黑狐 黑狐黑狐学者长裙（严格还原官方立绘：白复古衬衫 + 黑蓝钻领结 + 黑束腰 + 黑白层叠长裙 + 灰蕾丝裙脚 + 极光蓝 黑银 飘带！）
    const white = 0xf7f9fc;
    const black = 0x1d1f28;
    const grayLace = 0x5c6273;
    const blue = 0x4c8df5;
    const silver = 0xdbe2f0;
    // 1. 洁白复古立领衬衫 + 黑色蓝钻领结
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, white);
    part.box(0, m.h * 0.98, 0, m.w * 0.56, 0.9, m.d * 0.72, black);
    const fz = m.d * 0.5 + pBase * 0.66;
    part.box(0, m.h * 0.84, fz, 1.9, 1.15, 0.36, black, false);
    part.box(0, m.h * 0.84, fz + 0.16, 0.68, 0.68, 0.22, blue, false);
    part.box(-0.55, m.h * 0.66, fz - 0.04, 0.55, 1.25, 0.26, black, false);
    part.box(0.55, m.h * 0.66, fz - 0.04, 0.55, 1.25, 0.26, black, false);
    // 2. 墨黑高腰收腰束腰 + 银白 Z 腰饰
    part.box(0, m.h * 0.42, 0, m.waistW + pBase * 0.95, m.h * 0.32, m.waistD + pBase * 0.95, black);
    part.box(m.waistW * 0.22, m.h * 0.35, m.waistD * 0.5 + pBase * 0.58, 1.10, 1.10, 0.28, silver, false);
    part.box(m.waistW * 0.22, m.h * 0.35, m.waistD * 0.5 + pBase * 0.70, 0.62, 0.62, 0.18, black, false);
    // 3. 洁白收腰 A 字百褶长裙身 + 深灰蕾丝下摆（收于脚踝上方 -0.66h，清晰露出黑白复古短靴！）
    const d1 = m.hipD + pBase + 0.65;
    const d2 = m.hipD + pOuter + 1.45;
    const d3 = m.hipD + pOuter + 2.15;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.72, m.h * 0.28, d1, white);
    part.box(0, -m.h * 0.14, -0.08, m.hipW + pOuter + 1.65, m.h * 0.30, d2, white);
    part.box(0, -m.h * 0.43, -0.18, m.hipW + pOuter + 2.65, m.h * 0.30, d3, white);
    part.box(0, -m.h * 0.61, -0.20, m.hipW + pOuter + 2.85, 0.72, d3 + 0.18, grayLace);
    // 4. 两侧与后背两段式斜展墨黑燕尾外叠裙（沿 A 字自然外扩，告别垂直厚墙！）
    for (const dir of [-1, 1]) {
      const sxTop = dir * (m.hipW * 0.5 + pOuter * 0.5 + 0.42);
      const sxBot = dir * (m.hipW * 0.5 + pOuter * 0.5 + 1.05);
      part.box(sxTop, -m.h * 0.08, -0.20, 1.18, m.h * 0.38, d2 * 0.84, black);
      part.box(sxBot, -m.h * 0.42, -0.34, 1.38, m.h * 0.40, d3 * 0.86, black);
    }
    part.box(0, -m.h * 0.12, -(d2 * 0.5 + 0.28), m.hipW + pOuter + 1.85, m.h * 0.38, 0.74, black);
    part.box(0, -m.h * 0.45, -(d3 * 0.5 + 0.36), m.hipW + pOuter + 2.95, m.h * 0.42, 0.82, black);
    // 贴合裙面分段垂落的黑蓝飘带 + 几何黑银纹饰（零悬浮！）
    part.box(m.hipW * 0.26, -m.h * 0.12, d2 * 0.5 + 0.06, 0.88, m.h * 0.32, 0.24, black, false);
    part.box(m.hipW * 0.26, -m.h * 0.42, d3 * 0.5 - 0.02, 0.90, m.h * 0.32, 0.24, black, false);
    part.box(m.hipW * 0.26, -m.h * 0.44, d3 * 0.5 + 0.08, 0.48, 1.45, 0.20, blue, false);
    part.box(-m.hipW * 0.14, -m.h * 0.42, d3 * 0.5 - 0.02, 1.25, 1.25, 0.22, black, false);
    part.box(-m.hipW * 0.14, -m.h * 0.50, d3 * 0.5 + 0.06, 0.52, 0.52, 0.18, blue, false);
  } else if (topId === "night_cape_coat") {
    // 黑狐 黑狐黑狐学者男款（高丰富度三层叠穿：洁白高领衬衫 + 黑蓝领结 + 不对称黑白学者肩披 + 极光蓝内衬燕尾风衣 + 侧腰银链飘带！）
    const black = 0x1d1f28;
    const charcoal = 0x2b2f3d;
    const white = 0xf5f7fc;
    const blue = 0x4c8df5;
    const silver = 0xdbe2f0;
    // 1. 洁白高领衬衫 + 墨黑马甲底 + 蓝钻黑领结
    part.box(0, m.h * 0.98, 0, m.w * 0.58, 0.95, m.d * 0.74, white);
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.42, m.d + pBase, white);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, charcoal);
    const fz = m.d * 0.5 + pOuter * 0.56;
    part.box(0, m.h * 0.84, fz - 0.12, 1.65, 1.05, 0.32, black, false);
    part.box(0, m.h * 0.84, fz + 0.04, 0.62, 0.62, 0.22, blue, false);
    // 2. 墨黑银边双排扣风衣衣身（左右敞开露白衬衫与蓝钻领结）
    part.box(-m.w * 0.34, m.h * 0.62, -0.05, m.w * 0.38 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, black);
    part.box(m.w * 0.34, m.h * 0.62, -0.05, m.w * 0.38 + pOuter * 0.48, m.h * 0.74, m.d + pOuter * 0.95, black);
    part.box(0, m.h * 0.62, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.74, m.d * 0.56 + pOuter * 0.48, black);
    // 3. 标志性「不对称学者半披肩」（搭在右肩与上背，镶洁白滚边 + 银白 Z 徽章，彻底拉满男装层次！）
    part.box(-m.w * 0.18, m.h * 0.88, -0.1, m.w * 0.72 + pOuter, m.h * 0.28, m.d + pOuter * 1.45, charcoal);
    part.box(-m.w * 0.18, m.h * 0.74, -0.1, m.w * 0.74 + pOuter, 0.42, m.d + pOuter * 1.48, white);
    part.box(-m.w * 0.30, m.h * 0.86, fz + 0.24, 1.1, 1.1, 0.28, silver, false);
    part.box(-m.w * 0.30, m.h * 0.86, fz + 0.34, 0.58, 0.58, 0.18, blue, false);
    // 4. 腰际斜挂银色怀表链 + 极光蓝 黑银 垂坠飘带！
    part.box(0, m.h * 0.30, 0, m.hipW + pOuter * 0.85, 0.72, m.hipD + pOuter * 0.85, black);
    part.box(m.w * 0.24, m.h * 0.22, fz + 0.05, 1.8, 0.32, 0.24, silver, false);
    part.box(m.hipW * 0.32, -m.h * 0.20, m.hipD * 0.5 + pOuter * 0.78, 0.95, m.h * 0.62, 0.32, black, false);
    part.box(m.hipW * 0.32, -m.h * 0.32, m.hipD * 0.5 + pOuter * 0.90, 0.48, 1.4, 0.22, blue, false);
    // 5. 外扩黑银分叉燕尾长风衣摆（内衬露出极光蓝！）
    const tailPad = pOuter + 0.55;
    part.box(-(m.hipW * 0.5 + tailPad * 0.45), -m.h * 0.16, -0.35, 0.95, m.h * 0.76, m.hipD + tailPad * 0.72, black);
    part.box(m.hipW * 0.5 + tailPad * 0.45, -m.h * 0.16, -0.35, 0.95, m.h * 0.76, m.hipD + tailPad * 0.72, black);
    part.box(0, -m.h * 0.20, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.5, m.h * 0.82, 0.78, black);
    part.box(0, -m.h * 0.26, -(m.hipD * 0.5 + tailPad * 0.34), m.hipW + tailPad - 0.1, m.h * 0.68, 0.48, blue, false);
  } else if (topId === "lab_coat") {
    // 黑狐 苦逼熬夜科研研究生：长款敞怀实验室白大褂 + 深灰极客卫衣常服 + 极光蓝挂绳实验室工牌 + 胸袋圆珠笔！
    const coat = 0xf5f8fc;
    const coatShade = 0xe2e8f2;
    const hoodie = 0x383d4c;
    const blue = 0x4c8df5;
    // 1. 内搭深灰休闲常服卫衣（圆领 + 卫衣帽兜从大褂后领微微露出）
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, hoodie);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, hoodie);
    part.box(0, m.h * 0.96, -m.d * 0.28, m.w * 0.78, 1.15, m.d * 0.55, hoodie);
    // 2. 胸前极光蓝挂绳 + 实验室工牌/学生证！
    const bz = m.d * 0.5 + pBase * 0.68;
    part.box(-0.55, m.h * 0.86, bz, 0.28, 1.5, 0.22, blue, false);
    part.box(0.55, m.h * 0.86, bz, 0.28, 1.5, 0.22, blue, false);
    part.box(0, m.h * 0.60, bz + 0.06, 1.55, 1.95, 0.26, 0xffffff, false);
    part.box(0, m.h * 0.64, bz + 0.14, 1.15, 0.55, 0.18, blue, false);
    // 3. 长款敞怀白大褂左右衣襟 + 翻折白大褂领 + 后背
    part.box(-m.w * 0.35, m.h * 0.62, -0.04, m.w * 0.36 + pOuter * 0.5, m.h * 0.74, m.d + pOuter * 0.95, coat);
    part.box(m.w * 0.35, m.h * 0.62, -0.04, m.w * 0.36 + pOuter * 0.5, m.h * 0.74, m.d + pOuter * 0.95, coat);
    part.box(0, m.h * 0.62, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.74, m.d * 0.56 + pOuter * 0.48, coat);
    const fz = m.d * 0.5 + pOuter * 0.54;
    part.box(-m.w * 0.32, m.h * 0.84, fz, 1.35, 2.0, 0.30, coatShade, false);
    part.box(m.w * 0.32, m.h * 0.84, fz, 1.35, 2.0, 0.30, coatShade, false);
    // 胸袋 + 插着的一支蓝色圆珠笔！
    part.box(m.w * 0.34, m.h * 0.66, fz + 0.05, 1.35, 1.25, 0.24, coatShade, false);
    part.box(m.w * 0.30, m.h * 0.78, fz + 0.08, 0.32, 0.95, 0.24, blue, false);
    // 4. 外扩白大褂长衣摆（两侧 + 后背自然垂至膝盖，零穿模，带两个大口袋）
    const tailPad = pOuter + 0.52;
    part.box(-(m.hipW * 0.5 + tailPad * 0.44), -m.h * 0.14, -0.3, 0.95, m.h * 0.72, m.hipD + tailPad * 0.72, coat);
    part.box(m.hipW * 0.5 + tailPad * 0.44, -m.h * 0.14, -0.3, 0.95, m.h * 0.72, m.hipD + tailPad * 0.72, coat);
    part.box(0, -m.h * 0.16, -(m.hipD * 0.5 + tailPad * 0.54), m.hipW + tailPad + 0.4, m.h * 0.76, 0.76, coat);
    // 两侧白大褂大口袋暗纹
    part.box(-(m.hipW * 0.5 + tailPad * 0.52), -m.h * 0.08, 0.4, 0.30, 1.65, 1.75, coatShade, false);
    part.box(m.hipW * 0.5 + tailPad * 0.52, -m.h * 0.08, 0.4, 0.30, 1.65, 1.75, coatShade, false);
  } else if (topId === "moon_piano_dress") {
    // 月影 月之暗面女款长裙（还原立绘：白荷叶衬衫 + 藏蓝 K 领结 + 星空蓝双排扣束腰 + K 铭牌吊坠 + 星空弯月披肩 + 琴键纹前短后长星空裙！）
    const navy = 0x1d2346;
    const starPurple = 0x5c5b9e;
    const white = 0xf7f9ff;
    const silver = 0xe2e9fb;
    const gold = 0xf2d178;
    // 1. 洁白荷叶领复古衬衫 + 藏蓝「K」蝴蝶结
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, white);
    part.box(0, m.h * 0.98, 0, m.w * 0.56, 0.9, m.d * 0.72, white);
    const fz = m.d * 0.5 + pBase * 0.68;
    part.box(0, m.h * 0.85, fz, 2.0, 1.15, 0.36, navy, false);
    part.box(0, m.h * 0.85, fz + 0.14, 0.72, 0.72, 0.22, silver, false);
    // 2. 午夜星空蓝高腰双排银扣收腰束腰 + 垂坠「K」铭牌！
    part.box(0, m.h * 0.44, 0, m.waistW + pBase * 0.96, m.h * 0.34, m.waistD + pBase * 0.96, navy);
    const wz = m.waistD * 0.5 + pBase * 0.56;
    part.box(-0.85, m.h * 0.50, wz, 0.38, 0.38, 0.20, silver, false);
    part.box(0.85, m.h * 0.50, wz, 0.38, 0.38, 0.20, silver, false);
    part.box(-0.85, m.h * 0.38, wz, 0.38, 0.38, 0.20, silver, false);
    part.box(0.85, m.h * 0.38, wz, 0.38, 0.38, 0.20, silver, false);
    // 3. 午夜星空弯月短披肩（覆盖双肩与上背，点缀星点）
    part.box(0, m.h * 0.86, -m.d * 0.22, m.w + pOuter * 1.45, m.h * 0.30, m.d * 0.72 + pOuter, navy);
    part.box(-m.w * 0.42, m.h * 0.84, fz + 0.12, 0.55, 0.55, 0.22, gold, false);
    part.box(m.w * 0.42, m.h * 0.84, fz + 0.12, 0.55, 0.55, 0.22, gold, false);
    // 4. 前短后长雪白褶裙 + 两侧两段式斜展午夜星空外叠裙 + 下摆黑白琴键纹 + 一缕彩虹微光边！
    const d1 = m.hipD + pBase + 0.70;
    const d2 = m.hipD + pOuter + 1.45;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.75, m.h * 0.30, d1, white);
    part.box(0, -m.h * 0.14, 0.10, m.hipW + pOuter + 1.65, m.h * 0.28, d2, white);
    // 正面垂挂「K」黑银铭牌吊坠（紧贴中层裙面）
    part.box(m.hipW * 0.22, -m.h * 0.12, d2 * 0.5 + 0.24, 1.30, 1.65, 0.26, navy, false);
    part.box(m.hipW * 0.22, -m.h * 0.12, d2 * 0.5 + 0.36, 0.68, 0.90, 0.18, silver, false);
    // 两侧与后背两段式外展午夜星空长裙摆（上收下展更飘逸，底边收于 -0.66h 露出过膝袜与玛丽珍鞋！）
    const tailPad = pOuter + 0.52;
    for (const dir of [-1, 1]) {
      const sxTop = dir * (m.hipW * 0.5 + tailPad * 0.38);
      const sxBot = dir * (m.hipW * 0.5 + tailPad * 0.72);
      part.box(sxTop, -m.h * 0.08, -0.32, 1.02, m.h * 0.44, m.hipD + tailPad * 0.52, navy);
      part.box(sxBot, -m.h * 0.42, -0.52, 1.22, m.h * 0.40, m.hipD + tailPad * 0.84, navy);
      // 下摆黑白钢琴键白键底条 + 黑色半音短琴键
      const keyY = -m.h * 0.64;
      const keyH = 0.95;
      part.box(sxBot, keyY, -0.52, 1.26, keyH, m.hipD + tailPad * 0.88, white);
      for (let kz = -2.4; kz <= 1.4; kz += 1.25) {
        part.box(sxBot + dir * 0.42, keyY + 0.16, kz, 0.42, 0.58, 0.52, 0x141624, false);
      }
    }
    part.box(0, -m.h * 0.10, -(m.hipD * 0.5 + tailPad * 0.46), m.hipW + tailPad + 0.40, m.h * 0.46, 0.80, navy);
    part.box(0, -m.h * 0.44, -(m.hipD * 0.5 + tailPad * 0.78), m.hipW + tailPad + 1.55, m.h * 0.42, 0.86, navy);
    part.box(0, -m.h * 0.42, -(m.hipD * 0.5 + tailPad * 0.50), m.hipW + tailPad + 0.60, m.h * 0.52, 0.46, starPurple, false);
    // 后背裙摆黑白琴键
    const backKeyY = -m.h * 0.66;
    part.box(0, backKeyY, -(m.hipD * 0.5 + tailPad * 0.80), m.hipW + tailPad + 1.60, 0.95, 0.90, white);
    for (let kx = -3.2; kx <= 3.2; kx += 1.6) {
      part.box(kx, backKeyY + 0.16, -(m.hipD * 0.5 + tailPad * 0.96), 0.56, 0.58, 0.34, 0x141624, false);
    }
    part.box(m.hipW * 0.5 + tailPad * 0.78, -m.h * 0.40, 0.45, 0.30, 2.0, 0.44, 0x4ca3ff, false);
  } else if (topId === "star_moon_hoodie") {
    // 月影 月面星空潮酷男款（结合狼人杀星空连帽外套 + 月之暗面银白拼接与三棱镜彩虹微光！）
    const navy = 0x1a1f3d;
    const silverJacket = 0xdbe3f5;
    const starBlue = 0x3b4d8c;
    const white = 0xf5f8ff;
    // 1. 午夜星空黑蓝内搭修身卫衣
    part.box(0, m.h * 0.74, 0, m.w + pBase, m.h * 0.40, m.d + pBase, navy);
    part.box(0, m.h * 0.42, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, navy);
    // 2. 银白 × 午夜星空撞色敞怀潮酷连帽夹克（肩部深星蓝 + 下摆月光银白拼接，层次超炸！）
    part.box(-m.w * 0.35, m.h * 0.76, -0.04, m.w * 0.36 + pOuter * 0.52, m.h * 0.42, m.d + pOuter * 0.96, navy);
    part.box(m.w * 0.35, m.h * 0.76, -0.04, m.w * 0.36 + pOuter * 0.52, m.h * 0.42, m.d + pOuter * 0.96, navy);
    part.box(-m.w * 0.35, m.h * 0.42, -0.04, m.w * 0.36 + pOuter * 0.52, m.h * 0.34, m.d + pOuter * 0.96, silverJacket);
    part.box(m.w * 0.35, m.h * 0.42, -0.04, m.w * 0.36 + pOuter * 0.52, m.h * 0.34, m.d + pOuter * 0.96, silverJacket);
    part.box(0, m.h * 0.74, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.44, m.d * 0.56 + pOuter * 0.48, navy);
    part.box(0, m.h * 0.42, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.34, m.d * 0.56 + pOuter * 0.48, silverJacket);
    // 立体大帽兜（午夜蓝 + 星点）
    part.box(0, m.h * 0.96, -m.d * 0.32, m.w * 0.88, 1.35, m.d * 0.58, starBlue);
    // 拉链侧三棱镜极细彩虹光点 + 星光点缀
    const fz = m.d * 0.5 + pOuter * 0.55;
    part.box(-m.w * 0.22, m.h * 0.82, fz, 0.36, 0.42, 0.22, 0xff5a68, false);
    part.box(-m.w * 0.22, m.h * 0.74, fz, 0.36, 0.42, 0.22, 0xffe047, false);
    part.box(-m.w * 0.22, m.h * 0.66, fz, 0.36, 0.42, 0.22, 0x4ca3ff, false);
    part.box(m.w * 0.30, m.h * 0.80, fz, 0.55, 0.55, 0.22, white, false);
    // 腰间午夜黑皮带 + 醒目银白「K」金属腰带扣！
    part.box(0, m.h * 0.25, 0, m.hipW + pBase + 0.30, 0.90, m.hipD + pBase + 0.30, navy);
    part.box(0, m.h * 0.25, m.hipD * 0.5 + pBase * 0.68, 1.55, 1.05, 0.32, white, false);
    part.box(0, m.h * 0.25, m.hipD * 0.5 + pBase * 0.80, 0.65, 0.55, 0.20, navy, false);
  } else if (topId === "porcelain_hanfu") {
    // 青花女款（严格还原立绘：象牙白新中式立领盘扣旗袍上身 + 靛蓝祥云玉带流苏 + 矢车菊蓝紫马面长裙 + 深靛金边宽大披帛！）
    const ivory = 0xfaf7f2;
    const indigo = 0x2d3778;
    const periwinkle = 0x6274d6;
    const sky = 0x90a8f8;
    const gold = 0xe6c878;
    // 1. 象牙白中式立领盘扣上身 + 三颗精致深靛一字盘扣 + 胸口靛蓝宝石结
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, ivory);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, ivory);
    part.box(0, m.h * 0.98, 0, m.w * 0.54, 0.92, m.d * 0.72, ivory);
    const fz = m.d * 0.5 + pBase * 0.66;
    part.box(0, m.h * 0.86, fz, 1.15, 0.95, 0.30, indigo, false);
    part.box(0, m.h * 0.70, fz, 1.45, 0.32, 0.24, indigo, false);
    part.box(0, m.h * 0.58, fz, 1.45, 0.32, 0.24, indigo, false);
    // 2. 靛蓝收腰祥云玉带 + 正中青花白蓝花纹玉佩！
    part.box(0, m.h * 0.36, 0, m.waistW + pBase * 1.12, 0.98, m.waistD + pBase * 1.12, indigo);
    part.box(0, m.h * 0.36, m.waistD * 0.5 + pBase * 0.66, 1.30, 1.20, 0.30, ivory, false);
    part.box(0, m.h * 0.36, m.waistD * 0.5 + pBase * 0.78, 0.65, 0.65, 0.20, periwinkle, false);
    // 3. 矢车菊蓝紫三层渐进 A 字马面长裙（上收下展，底边收于 -0.66h 露出青花绣花鞋与金色踝带！）
    const d1 = m.hipD + pBase + 0.68;
    const d2 = m.hipD + pOuter + 1.48;
    const d3 = m.hipD + pOuter + 2.20;
    part.box(0, m.h * 0.14, 0, m.hipW + pBase + 0.75, m.h * 0.28, d1, periwinkle);
    part.box(0, -m.h * 0.14, -0.08, m.hipW + pOuter + 1.68, m.h * 0.30, d2, periwinkle);
    part.box(0, -m.h * 0.44, -0.18, m.hipW + pOuter + 2.68, m.h * 0.30, d3, indigo);
    part.box(0, -m.h * 0.62, -0.20, m.hipW + pOuter + 2.88, 0.62, d3 + 0.18, ivory);
    // 正面象牙白马面中片（顺着三层阶梯紧密贴合，告别直板悬浮！）+ 冰蓝流苏 + 金色纹饰
    part.box(0, m.h * 0.14, d1 * 0.5 + 0.10, m.hipW * 0.48, m.h * 0.28, 0.24, ivory, false);
    part.box(0, -m.h * 0.14, d2 * 0.5 + 0.04, m.hipW * 0.54, m.h * 0.30, 0.24, ivory, false);
    part.box(0, -m.h * 0.44, d3 * 0.5 - 0.04, m.hipW * 0.60, m.h * 0.30, 0.24, ivory, false);
    part.box(m.hipW * 0.26, -m.h * 0.10, d2 * 0.5 + 0.18, 0.50, 2.2, 0.22, sky, false);
    part.box(0, -m.h * 0.46, d3 * 0.5 + 0.06, 0.80, 0.80, 0.20, gold, false);
    // 4. 两侧与后背两段式斜展深靛金边新中式大披帛（顺着 A 字自然展开，轻盈不笨重！）
    for (const dir of [-1, 1]) {
      const sxTop = dir * (m.hipW * 0.5 + pOuter * 0.5 + 0.45);
      const sxBot = dir * (m.hipW * 0.5 + pOuter * 0.5 + 1.10);
      part.box(sxTop, -m.h * 0.08, -0.26, 1.15, m.h * 0.40, d2 * 0.82, indigo);
      part.box(sxBot, -m.h * 0.42, -0.38, 1.32, m.h * 0.40, d3 * 0.84, indigo);
      part.box(sxBot, -m.h * 0.62, -0.38, 1.38, 0.44, d3 * 0.88, gold);
    }
    part.box(0, -m.h * 0.12, -(d2 * 0.5 + 0.26), m.hipW + pOuter + 1.85, m.h * 0.40, 0.72, indigo);
    part.box(0, -m.h * 0.45, -(d3 * 0.5 + 0.36), m.hipW + pOuter + 2.95, m.h * 0.42, 0.80, indigo);
    part.box(0, -m.h * 0.66, -(d3 * 0.5 + 0.38), m.hipW + pOuter + 3.05, 0.44, 0.84, gold);
  } else if (topId === "porcelain_robe") {
    // 青花温润公子男款（新中式国风三层叠穿：象牙白盘扣立领内衫 + 深靛金边交领广袖外袍 + 青花回纹宽腰封 + 白玉佩冰蓝流苏！）
    const ivory = 0xfaf7f2;
    const indigo = 0x2d3778;
    const periwinkle = 0x5c6ed0;
    const sky = 0x8ea6f8;
    const gold = 0xe6c878;
    // 1. 象牙白中式立领内衫 + 三道深靛一字盘扣
    part.box(0, m.h * 0.98, 0, m.w * 0.56, 0.95, m.d * 0.72, ivory);
    part.box(0, m.h * 0.78, 0, m.w + pBase, m.h * 0.44, m.d + pBase, ivory);
    part.box(0, m.h * 0.44, 0, m.waistW + pBase, m.h * 0.32, m.waistD + pBase, ivory);
    const fz = m.d * 0.5 + pOuter * 0.55;
    part.box(0, m.h * 0.84, fz - 0.14, 1.45, 0.30, 0.22, indigo, false);
    part.box(0, m.h * 0.70, fz - 0.14, 1.45, 0.30, 0.22, indigo, false);
    part.box(0, m.h * 0.56, fz - 0.14, 1.45, 0.30, 0.22, indigo, false);
    // 2. 深靛紫金边交领对襟新中式长袍（左右敞襟露盘扣内衫 + 金线回纹滚边！）
    part.box(-m.w * 0.35, m.h * 0.62, -0.04, m.w * 0.36 + pOuter * 0.50, m.h * 0.74, m.d + pOuter * 0.96, indigo);
    part.box(m.w * 0.35, m.h * 0.62, -0.04, m.w * 0.36 + pOuter * 0.50, m.h * 0.74, m.d + pOuter * 0.96, indigo);
    part.box(0, m.h * 0.62, -m.d * 0.25, m.w + pOuter * 0.96, m.h * 0.74, m.d * 0.56 + pOuter * 0.48, indigo);
    part.box(-m.w * 0.22, m.h * 0.66, fz, 0.42, m.h * 0.58, 0.26, gold, false);
    part.box(m.w * 0.22, m.h * 0.66, fz, 0.42, m.h * 0.58, 0.26, gold, false);
    // 3. 青花靛蓝宽腰封 + 温润白玉佩 + 冰蓝中国结流苏！
    part.box(0, m.h * 0.32, 0, m.waistW + pOuter * 1.02, 1.15, m.waistD + pOuter * 1.02, periwinkle);
    part.box(0, m.h * 0.32, fz + 0.08, 1.35, 1.15, 0.32, ivory, false);
    part.box(0, m.h * 0.32, fz + 0.20, 0.65, 0.65, 0.20, indigo, false);
    part.box(m.hipW * 0.30, -m.h * 0.08, m.hipD * 0.5 + pOuter * 0.75, 0.65, 2.4, 0.28, sky, false);
    // 4. 外扩飘逸前开衩新中式长袍摆（深靛外层 + 月白内衬 + 金色回纹底边，防穿模！）
    const tailPad = pOuter + 0.56;
    part.box(-(m.hipW * 0.5 + tailPad * 0.45), -m.h * 0.22, -0.30, 1.0, m.h * 0.88, m.hipD + tailPad * 0.74, indigo);
    part.box(m.hipW * 0.5 + tailPad * 0.45, -m.h * 0.22, -0.30, 1.0, m.h * 0.88, m.hipD + tailPad * 0.74, indigo);
    part.box(-(m.hipW * 0.5 + tailPad * 0.47), -m.h * 0.62, -0.30, 1.05, 0.45, m.hipD + tailPad * 0.78, gold);
    part.box(m.hipW * 0.5 + tailPad * 0.47, -m.h * 0.62, -0.30, 1.05, 0.45, m.hipD + tailPad * 0.78, gold);
    part.box(0, -m.h * 0.26, -(m.hipD * 0.5 + tailPad * 0.55), m.hipW + tailPad + 0.5, m.h * 0.94, 0.80, indigo);
    part.box(0, -m.h * 0.30, -(m.hipD * 0.5 + tailPad * 0.34), m.hipW + tailPad - 0.1, m.h * 0.80, 0.48, ivory, false);
  }

  // --- 颈部配饰（neckAcc，支持多选） ---
  const neck = app.outfit.neckAcc;
  if (slotHas(neck, "scarf")) {
    const red = 0xd94848;
    const redDark = 0xb03232;
    part.box(0, m.h + 0.15, 0, m.w * 0.72, 1.35, m.d + pOuter + 0.35, red);
    part.box(m.w * 0.16, m.h * 0.64, m.d * 0.5 + pOuter * 0.72, 1.65, 3.2, 0.75, red);
    part.box(m.w * 0.16, m.h * 0.44, m.d * 0.5 + pOuter * 0.72, 1.65, 0.6, 0.75, redDark);
  }
  if (slotHas(neck, "bowtie")) {
    const bow = 0xe04f66;
    const bz = m.d * 0.5 + pOuter * 0.65;
    part.box(0, m.h * 0.88, bz, 0.85, 0.85, 0.55, 0xff8a9d);
    part.box(-1.05, m.h * 0.88, bz, 1.35, 1.15, 0.45, bow);
    part.box(1.05, m.h * 0.88, bz, 1.35, 1.15, 0.45, bow);
  }
  if (slotHas(neck, "choker")) {
    part.box(0, m.h + 0.55, 0, 2.75, 0.42, 2.65, 0x221d24);
    part.box(0, m.h + 0.05, 0, 2.85, 0.42, 2.75, 0x221d24);
    const pz = m.d * 0.5 + pBase * 0.66;
    part.box(0, m.h * 0.82, pz, 0.68, 0.78, 0.28, 0xe8b948, false);
  }
  if (slotHas(neck, "dog_tag")) {
    // 叛逆机车风金属银链 + 胸口军牌挂坠！
    const silver = 0xdce2ec;
    const pz = m.d * 0.5 + pBase * 0.68;
    part.box(0, m.h + 0.25, 0, 2.8, 0.34, 2.7, silver);
    part.box(-0.55, m.h * 0.90, pz, 0.28, 1.1, 0.22, silver, false);
    part.box(0.55, m.h * 0.90, pz, 0.28, 1.1, 0.22, silver, false);
    part.box(0, m.h * 0.75, pz + 0.06, 0.85, 1.15, 0.28, silver, false);
  }
  if (slotHas(neck, "moon_pendant")) {
    // 月影 月面少年标志性：双层银链 + 胸口闪耀银弯月吊坠！
    const silver = 0xe8eefc;
    const dark = 0x1e2548;
    const pz = m.d * 0.5 + pBase * 0.70;
    part.box(0, m.h + 0.28, 0, 2.9, 0.36, 2.8, silver);
    part.box(-0.75, m.h * 0.88, pz, 0.28, 1.4, 0.22, silver, false);
    part.box(0.75, m.h * 0.88, pz, 0.28, 1.4, 0.22, silver, false);
    // 胸口立体银弯月
    part.box(0, m.h * 0.68, pz + 0.06, 1.35, 1.35, 0.28, silver, false);
    part.box(0.32, m.h * 0.70, pz + 0.14, 0.78, 0.88, 0.22, dark, false);
  }

  // --- 背部配饰（backAcc，支持多选） ---
  const back = app.outfit.backAcc;
  if (slotHas(back, "backpack")) {
    const bag = 0xa3643c;
    const flap = 0x874e2c;
    const bz = -m.d * 0.5 - pOuter * 0.5 - 1.35;
    part.box(0, m.h * 0.54, bz, m.w * 0.78, m.h * 0.58, 2.4, bag);
    part.box(0, m.h * 0.76, bz - 0.12, m.w * 0.82, m.h * 0.22, 2.55, flap);
    part.box(0, m.h * 0.64, bz - 1.38, 1.0, 0.9, 0.3, 0xf2c94c, false);
  }
  if (slotHas(back, "wings")) {
    const wing = 0xfafcff;
    const wingShade = 0xdde8f5;
    const bz = -m.d * 0.5 - pOuter * 0.5 - 0.55;
    for (const dir of [-1, 1]) {
      part.box(dir * (m.w * 0.42), m.h * 0.72, bz, 2.4, 2.6, 0.9, wing);
      part.box(dir * (m.w * 0.78), m.h * 0.86, bz - 0.35, 3.0, 2.4, 0.85, wing);
      part.box(dir * (m.w * 0.68), m.h * 0.52, bz - 0.25, 2.2, 1.8, 0.8, wingShade);
    }
  }
  if (slotHas(back, "dragon_wings")) {
    // 白龙 白龙兄妹：霸气舒展的立体洁白龙翼（纯白翼骨 + 淡冰蓝/翡翠光翼膜！）
    const bone = 0xfafcff;
    const membrane = 0xd8eef2;
    const tip = 0xb8e6dc;
    const bz = -m.d * 0.5 - pOuter * 0.5 - 0.65;
    for (const dir of [-1, 1]) {
      // 翼根与上扬翼骨
      part.box(dir * (m.w * 0.38), m.h * 0.74, bz, 2.2, 2.2, 1.0, bone);
      part.box(dir * (m.w * 0.76), m.h * 0.96, bz - 0.55, 3.2, 1.4, 1.0, bone);
      part.box(dir * (m.w * 1.18), m.h * 1.12, bz - 1.1, 2.6, 1.2, 0.9, bone);
      // 舒展翼膜
      part.box(dir * (m.w * 0.72), m.h * 0.62, bz - 0.45, 3.0, 2.8, 0.72, membrane);
      part.box(dir * (m.w * 1.12), m.h * 0.76, bz - 0.95, 2.8, 2.6, 0.68, membrane);
      part.box(dir * (m.w * 1.42), m.h * 0.64, bz - 1.35, 1.6, 1.8, 0.62, tip);
    }
  }

  // --- 腰部配饰（waistAcc，支持多选） ---
  const waist = app.outfit.waistAcc;
  if (slotHas(waist, "pouch")) {
    part.box(m.hipW * 0.5 + pOuter * 0.5 + 0.8, m.h * 0.24, 0.3, 1.5, 2.0, 2.1, 0x8d5b36);
    part.box(m.hipW * 0.5 + pOuter * 0.5 + 1.55, m.h * 0.28, 0.3, 0.25, 0.55, 0.65, 0xf2c94c, false);
  }

  // --- 尾巴（独立槽位 tailAcc，兼容旧存档 waistAcc；动物毛发/体表类尾巴全部跟随发色！） ---
  const tail = app.outfit.tailAcc;
  const hasTail = (id: string) => slotHas(tail, id) || slotHas(waist, id);
  const hairCol = hexFromCss(app.outfit.hairColor, 0x42587a);

  if (hasTail("cat_tail")) {
    const tailTip = shadeHex(hairCol, 1.18);
    const tz = -m.hipD * 0.5 - 0.5;
    part.box(0, m.h * 0.16, tz - 0.9, 1.25, 1.25, 2.0, hairCol);
    part.box(0, m.h * 0.36, tz - 2.2, 1.25, 2.2, 1.25, hairCol);
    part.box(0.55, m.h * 0.58, tz - 2.4, 1.6, 1.25, 1.25, tailTip);
  }
  if (hasTail("whale_tail")) {
    // 巨型鲸鱼尾（跟随发色同步变化 + 冰白肚皮，低胯部甩出避开长发零穿模！）
    const whaleBlue = hairCol;
    const whaleDark = shadeHex(hairCol, 0.78);
    const whaleLight = shadeHex(hairCol, 1.32);
    const whaleBelly = 0xf5f9ff;
    const tz = -m.hipD * 0.5 - 0.3;

    part.box(0.3, -0.2, tz - 1.6, 4.4, 3.6, 3.6, whaleBlue);
    part.box(0.3, -1.6, tz - 1.5, 3.8, 1.3, 3.2, whaleBelly, false);

    part.box(1.6, -2.5, tz - 4.4, 4.2, 3.4, 4.0, whaleBlue);
    part.box(1.6, -3.8, tz - 4.3, 3.5, 1.3, 3.5, whaleBelly, false);

    part.box(3.4, -4.4, tz - 6.8, 3.0, 2.5, 3.2, whaleDark);
    part.box(3.4, -5.3, tz - 6.7, 2.4, 0.9, 2.8, whaleBelly, false);

    part.box(4.8, -5.0, tz - 8.8, 3.2, 1.4, 2.8, whaleBlue);
    part.box(2.0, -5.2, tz - 9.8, 4.2, 1.2, 2.8, whaleBlue);
    part.box(7.4, -4.6, tz - 9.6, 4.2, 1.2, 2.8, whaleBlue);
    part.box(0.4, -5.3, tz - 10.6, 2.2, 1.0, 1.8, whaleLight);
    part.box(9.0, -4.4, tz - 10.2, 2.2, 1.0, 1.8, whaleLight);
  }
  if (hasTail("dragon_tail")) {
    // 修长优雅白龙尾（低位向后微右舒展，绝不穿长发，配翡翠尾尖！）
    const white = 0xf5f8fc;
    const shade = 0xdce6f2;
    const emerald = 0x10a37f;
    const tz = -m.hipD * 0.5 - 0.4;
    part.box(0.2, -0.4, tz - 1.4, 2.6, 2.2, 3.0, white);
    part.box(1.1, -2.0, tz - 3.8, 2.1, 1.8, 3.0, white);
    part.box(2.4, -3.2, tz - 6.0, 1.6, 1.4, 2.6, shade);
    part.box(3.8, -3.4, tz - 7.8, 1.3, 1.2, 2.0, white);
    part.box(5.0, -3.0, tz - 9.2, 2.0, 1.0, 2.2, emerald);
  }
  if (hasTail("fox_tail")) {
    // 超大蓬松大狐狸尾（尾身跟随发色同步变化 + 雪白蓬松大尾尖！）
    const furMain = hairCol;
    const furMid = shadeHex(hairCol, 1.18);
    const furWhite = 0xf5f8fc;
    const tz = -m.hipD * 0.5 - 0.35;
    part.box(0.4, -0.3, tz - 1.5, 3.0, 2.8, 3.0, furMain);
    part.box(2.0, -2.0, tz - 3.8, 4.4, 4.0, 4.2, furMain);
    part.box(3.8, -3.2, tz - 5.6, 4.8, 4.4, 4.4, furMid);
    part.box(5.6, -2.8, tz - 6.8, 4.2, 3.8, 3.8, furWhite);
    part.box(7.2, -1.8, tz - 7.4, 2.8, 2.6, 2.6, furWhite);
    part.box(8.2, -1.0, tz - 7.6, 1.6, 1.6, 1.6, furWhite);
  }

  void bottomCol;
}

// ============================================================
// 3. 手臂袖子（top）+ 左手腕/手持配饰（handAcc）
// ============================================================

export function addArmWardrobe(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: LimbMetrics,
  side: "left" | "right",
): void {
  const topId = app.outfit.top ?? "none";
  const topCol = hexFromCss(app.outfit.topColor, 0x5b8e7d);
  const pBase = LAYER_PAD.BASE_CLOTH;

  // 袖子层
  if (topId === "tshirt" || topId === "dress") {
    const sh = m.h * 0.42;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, topCol);
  } else if (topId === "overalls") {
    const sh = m.h * 0.40;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xfaf7f2);
  } else if (topId === "hoodie") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.82, sh, m.d + LAYER_PAD.OUTER * 0.82, 0x5c7394);
    part.box(0, -sh + 0.45, 0, m.w + LAYER_PAD.OUTER * 0.86, 0.85, m.d + LAYER_PAD.OUTER * 0.86, 0x485c78);
  } else if (topId === "denim_jacket") {
    const sh = m.h * 0.78;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.80, sh, m.d + LAYER_PAD.OUTER * 0.80, 0x4b74ad);
    part.box(0, -sh + 0.42, 0, m.w + LAYER_PAD.OUTER * 0.84, 0.72, m.d + LAYER_PAD.OUTER * 0.84, 0x395c8c);
  } else if (topId === "plaid_shirt") {
    // 格纹卷袖（露小臂）
    const sh = m.h * 0.54;
    part.box(0, -sh * 0.5, 0, m.w + pBase, sh, m.d + pBase, 0xb84642);
    part.box(0, -sh + 0.45, 0, m.w + pBase + 0.18, 0.75, m.d + pBase + 0.18, 0x2c3c5c);
  } else if (topId === "track_jacket") {
    // 运动夹克长袖 + 外侧双白条纹
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.80, sh, m.d + LAYER_PAD.OUTER * 0.80, 0x263866);
    part.box(0, -sh * 0.48, m.d * 0.5 + LAYER_PAD.OUTER * 0.44, 0.55, sh * 0.86, 0.20, 0xf5f8fc, false);
    part.box(0, -sh + 0.42, 0, m.w + LAYER_PAD.OUTER * 0.84, 0.72, m.d + LAYER_PAD.OUTER * 0.84, 0xf5f8fc);
  } else if (topId === "casual_suit") {
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.76, sh, m.d + LAYER_PAD.OUTER * 0.76, 0x8d95a3);
    part.box(0, -sh + 0.35, 0, m.w + pBase, 0.55, m.d + pBase, 0xfafcff);
  } else if (topId === "maid_dress") {
    // 女仆泡泡短袖 + 白色蕾丝袖口
    const sh = m.h * 0.44;
    part.box(0, -sh * 0.46, 0, m.w + LAYER_PAD.OUTER * 0.85, sh * 0.86, m.d + LAYER_PAD.OUTER * 0.85, 0x26449e);
    part.box(0, -sh + 0.35, 0, m.w + LAYER_PAD.OUTER * 0.92, 0.72, m.d + LAYER_PAD.OUTER * 0.92, 0xfafcff);
  } else if (topId === "butler_vest") {
    // 深海 鲸鱼大执事：深海蓝礼服长袖 + 洁白法式双层折袖口 + 银边肩章！
    const sh = m.h * 0.82;
    part.box(0, -0.58, 0, m.w + LAYER_PAD.OUTER * 1.05, 1.35, m.d + LAYER_PAD.OUTER * 1.05, 0x2c4fb5);
    part.box(0, -sh * 0.54, 0, m.w + LAYER_PAD.OUTER * 0.80, sh * 0.90, m.d + LAYER_PAD.OUTER * 0.80, 0x1d357d);
    part.box(0, -sh + 0.52, 0, m.w + LAYER_PAD.OUTER * 0.88, 0.95, m.d + LAYER_PAD.OUTER * 0.88, 0xfafcff);
    part.box(0, -sh + 0.52, m.d * 0.5 + LAYER_PAD.OUTER * 0.50, 0.52, 0.52, 0.22, 0x4ca3f5, false);
  } else if (topId === "cardigan") {
    // 焦糖针织长袖 + 米白袖口
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.72, sh, m.d + LAYER_PAD.OUTER * 0.72, 0xc97b4b);
    part.box(0, -sh + 0.42, 0, m.w + LAYER_PAD.OUTER * 0.76, 0.82, m.d + LAYER_PAD.OUTER * 0.76, 0xfaf5eb);
  } else if (topId === "noble_suit") {
    // 象牙白西装长袖 + 金色袖扣
    const sh = m.h * 0.82;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.78, sh, m.d + LAYER_PAD.OUTER * 0.78, 0xf7f5f0);
    part.box(0, -sh + 0.45, 0, m.w + LAYER_PAD.OUTER * 0.82, 0.65, m.d + LAYER_PAD.OUTER * 0.82, 0xe8b948);
  } else if (topId === "noble_gown") {
    // 贵族大小姐欧式宫廷象牙白泡泡袖 + 橘色肩饰 + 精致蕾丝长袖口
    const puffH = m.h * 0.44;
    part.box(0, -puffH * 0.5, 0, m.w + LAYER_PAD.OUTER * 1.0, puffH, m.d + LAYER_PAD.OUTER * 1.0, 0xfaf5eb);
    part.box(0, -puffH * 0.35, m.d * 0.5 + LAYER_PAD.OUTER * 0.56, 0.75, 0.75, 0.24, 0xd96328, false);
    const foreH = m.h * 0.38;
    part.box(0, -puffH - foreH * 0.5, 0, m.w + pBase, foreH, m.d + pBase, 0xfaf5eb);
    part.box(0, -puffH - foreH + 0.4, 0, m.w + pBase + 0.2, 0.7, m.d + pBase + 0.2, 0x221e24);
  } else if (topId === "velvet_blazer" || topId === "magician_coat") {
    // 黑丝绒长袖 + 紫蓝/玫红袖口
    const sh = m.h * 0.80;
    const cuff = topId === "magician_coat" ? 0xffcf48 : 0xe84c90;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.75, sh, m.d + LAYER_PAD.OUTER * 0.75, 0x232230);
    part.box(0, -sh + 0.42, 0, m.w + LAYER_PAD.OUTER * 0.80, 0.65, m.d + LAYER_PAD.OUTER * 0.80, cuff);
  } else if (topId === "white_gown") {
    // 白龙娘轻盈象牙白泡泡短袖 + 金边
    const sh = m.h * 0.45;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.85, sh, m.d + LAYER_PAD.OUTER * 0.85, 0xfafcff);
    part.box(0, -sh + 0.35, 0, m.w + LAYER_PAD.OUTER * 0.9, 0.55, m.d + LAYER_PAD.OUTER * 0.9, 0xe8c468);
  } else if (topId === "knight_coat") {
    // 翡翠白金礼服长袖
    const sh = m.h * 0.82;
    part.box(0, -sh * 0.14, 0, m.w + LAYER_PAD.OUTER * 1.1, 1.5, m.d + LAYER_PAD.OUTER * 1.1, 0xe8c468);
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.78, sh, m.d + LAYER_PAD.OUTER * 0.78, 0xf8faff);
    part.box(0, -sh + 0.44, 0, m.w + LAYER_PAD.OUTER * 0.82, 0.75, m.d + LAYER_PAD.OUTER * 0.82, 0x10a37f);
  } else if (topId === "dragon_armor_f") {
    // 白龙女轻甲：立体白银金边轻肩甲（无 Z-fighting）+ 仙气白袖 + 银金护腕臂甲！
    const sh = m.h * 0.82;
    part.box(0, -0.58, 0, m.w + LAYER_PAD.OUTER * 1.18, 1.55, m.d + LAYER_PAD.OUTER * 1.18, 0xf4f8ff);
    part.box(0, -1.25, 0, m.w + LAYER_PAD.OUTER * 1.24, 0.42, m.d + LAYER_PAD.OUTER * 1.24, 0xe8c468);
    part.box(0, -sh * 0.46, 0, m.w + pBase, sh * 0.48, m.d + pBase, 0xfafcff);
    part.box(0, -sh * 0.78, 0, m.w + LAYER_PAD.OUTER * 0.88, sh * 0.38, m.d + LAYER_PAD.OUTER * 0.88, 0xb9c7e0);
    part.box(0, -sh + 0.35, 0, m.w + LAYER_PAD.OUTER * 0.94, 0.42, m.d + LAYER_PAD.OUTER * 0.94, 0xe8c468);
  } else if (topId === "dragon_armor_m") {
    // 白龙男圣殿板甲：双层叠片银金重肩甲（顶面抬高彻底零 Z-fighting！）+ 暗钢锁甲内袖 + 立体银金金属护臂！
    const sh = m.h * 0.84;
    part.box(0, -0.60, 0, m.w + LAYER_PAD.OUTER * 1.38, 1.72, m.d + LAYER_PAD.OUTER * 1.38, 0xf4f8ff);
    part.box(0, -1.52, 0, m.w + LAYER_PAD.OUTER * 1.26, 0.85, m.d + LAYER_PAD.OUTER * 1.26, 0xb4c3de);
    part.box(0, -1.92, 0, m.w + LAYER_PAD.OUTER * 1.32, 0.38, m.d + LAYER_PAD.OUTER * 1.32, 0xe8c468);
    part.box(0, -sh * 0.54, 0, m.w + pBase, sh * 0.88, m.d + pBase, 0x434f68);
    part.box(0, -sh * 0.80, 0, m.w + LAYER_PAD.OUTER * 0.95, sh * 0.42, m.d + LAYER_PAD.OUTER * 0.95, 0xdbe4f4);
    part.box(0, -sh + 0.42, 0, m.w + LAYER_PAD.OUTER * 1.02, 0.46, m.d + LAYER_PAD.OUTER * 1.02, 0xe8c468);
  } else if (topId === "star_cat_dress") {
    // 星彩 星彩猫娘：露肩宽大紫蓝白振袖（超还原图二！）
    part.box(0, -m.h * 0.42, 0, m.w + LAYER_PAD.OUTER * 0.95, m.h * 0.36, m.d + LAYER_PAD.OUTER * 0.95, 0x262958);
    part.box(0, -m.h * 0.70, 0, m.w + LAYER_PAD.OUTER * 1.2, m.h * 0.32, m.d + LAYER_PAD.OUTER * 1.2, 0xfafcff);
    part.box(0, -m.h * 0.84, 0, m.w + LAYER_PAD.OUTER * 1.25, 0.55, m.d + LAYER_PAD.OUTER * 1.25, 0x6f52e8);
  } else if (topId === "star_magician_coat") {
    // 星彩 星彩魔术猫少年：白紫拼接星彩长袖 + 冰青袖口星边
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.32, 0, m.w + pBase, sh * 0.64, m.d + pBase, 0xfafcff);
    part.box(0, -sh * 0.76, 0, m.w + LAYER_PAD.OUTER * 0.85, sh * 0.36, m.d + LAYER_PAD.OUTER * 0.85, 0x262958);
    part.box(0, -sh + 0.35, 0, m.w + LAYER_PAD.OUTER * 0.92, 0.55, m.d + LAYER_PAD.OUTER * 0.92, 0x6cd0ff);
  } else if (topId === "gothic_dress") {
    // 暗夜 哥特泡泡长袖 + 洁白荷叶袖口 + 金边
    const sh = m.h * 0.80;
    part.box(0, -m.h * 0.20, 0, m.w + LAYER_PAD.OUTER * 1.0, m.h * 0.32, m.d + LAYER_PAD.OUTER * 1.0, 0x1f1c24);
    part.box(0, -sh * 0.56, 0, m.w + pBase, sh * 0.76, m.d + pBase, 0x1f1c24);
    part.box(0, -sh + 0.4, 0, m.w + LAYER_PAD.OUTER * 0.85, 0.95, m.d + LAYER_PAD.OUTER * 0.85, 0xfaf5eb);
  } else if (topId === "gothic_coat") {
    // 暗夜 暗夜伯爵皮衣长袖 + 暗金铆钉袖口
    const sh = m.h * 0.82;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.78, sh, m.d + LAYER_PAD.OUTER * 0.78, 0x1e1b24);
    part.box(0, -sh + 0.45, 0, m.w + LAYER_PAD.OUTER * 0.84, 0.68, m.d + LAYER_PAD.OUTER * 0.84, 0xd4ad5c);
  } else if (topId === "biker_jacket") {
    // 暗夜 叛逆机车皮夹克：铆钉黑皮卷袖（露小麦色小臂！）+ 露指机车黑皮手套 + 银扣护腕！
    const leather = 0x1d1c22;
    const silver = 0xd8dee8;
    const sh = m.h * 0.48;
    // 卷袖皮衣上袖（包覆肩顶，避免 Z-fighting）
    part.box(0, -sh * 0.48, 0, m.w + LAYER_PAD.OUTER * 0.92, sh + 0.25, m.d + LAYER_PAD.OUTER * 0.92, leather);
    // 肩头两颗银色金属铆钉
    part.box(0, -0.55, m.d * 0.5 + LAYER_PAD.OUTER * 0.52, 0.55, 0.55, 0.24, silver, false);
    part.box(0, -1.45, m.d * 0.5 + LAYER_PAD.OUTER * 0.52, 0.55, 0.55, 0.24, silver, false);
    // 手腕黑皮护腕 + 露指机车手套（最底端留出手指皮肤）
    part.box(0, -m.h * 0.80, 0, m.w + pBase * 0.9, m.h * 0.22, m.d + pBase * 0.9, leather);
    part.box(0, -m.h * 0.72, m.d * 0.5 + pBase * 0.52, 0.7, 0.4, 0.22, silver, false);
  } else if (topId === "fox_scholar_dress") {
    // 黑狐 女款：洁白双层灯笼泡袖 + 黑色蕾丝绑带与袖口
    const sh = m.h * 0.80;
    part.box(0, -m.h * 0.24, 0, m.w + LAYER_PAD.OUTER * 0.95, m.h * 0.36, m.d + LAYER_PAD.OUTER * 0.95, 0xf7f9fc);
    part.box(0, -m.h * 0.44, 0, m.w + LAYER_PAD.OUTER * 1.0, 0.52, m.d + LAYER_PAD.OUTER * 1.0, 0x1d1f28);
    part.box(0, -sh * 0.72, 0, m.w + LAYER_PAD.OUTER * 0.90, sh * 0.44, m.d + LAYER_PAD.OUTER * 0.90, 0xf7f9fc);
    part.box(0, -sh + 0.38, 0, m.w + LAYER_PAD.OUTER * 0.95, 0.62, m.d + LAYER_PAD.OUTER * 0.95, 0x1d1f28);
  } else if (topId === "night_cape_coat") {
    // 黑狐 男款：黑银学者长袖 + 极光蓝银边宽袖口
    const sh = m.h * 0.82;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.80, sh, m.d + LAYER_PAD.OUTER * 0.80, 0x1d1f28);
    part.box(0, -sh + 0.55, 0, m.w + LAYER_PAD.OUTER * 0.88, 0.85, m.d + LAYER_PAD.OUTER * 0.88, 0xf5f7fc);
    part.box(0, -sh + 0.22, 0, m.w + LAYER_PAD.OUTER * 0.92, 0.36, m.d + LAYER_PAD.OUTER * 0.92, 0x4c8df5);
  } else if (topId === "lab_coat") {
    // 实验室白大褂宽松长袖（微卷露出里面深灰卫衣常服袖口！）
    const sh = m.h * 0.72;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.88, sh, m.d + LAYER_PAD.OUTER * 0.88, 0xf5f8fc);
    part.box(0, -m.h * 0.76, 0, m.w + pBase, m.h * 0.16, m.d + pBase, 0x383d4c);
  } else if (topId === "moon_piano_dress") {
    // 月影 女款：午夜星空披肩肩袖 + 洁白灯笼荷叶长袖！
    const sh = m.h * 0.80;
    part.box(0, -0.58, 0, m.w + LAYER_PAD.OUTER * 1.12, 1.55, m.d + LAYER_PAD.OUTER * 1.12, 0x1d2346);
    part.box(0, -sh * 0.54, 0, m.w + LAYER_PAD.OUTER * 0.85, sh * 0.82, m.d + LAYER_PAD.OUTER * 0.85, 0xf7f9ff);
    part.box(0, -sh + 0.35, 0, m.w + LAYER_PAD.OUTER * 0.92, 0.58, m.d + LAYER_PAD.OUTER * 0.92, 0x1d2346);
  } else if (topId === "star_moon_hoodie") {
    // 月影 男款：午夜星空 × 月光银白撞色潮酷连帽夹克长袖 + 黑色露指手套！
    const sh = m.h * 0.76;
    part.box(0, -sh * 0.30, 0, m.w + LAYER_PAD.OUTER * 0.90, sh * 0.58, m.d + LAYER_PAD.OUTER * 0.90, 0x1a1f3d);
    part.box(0, -sh * 0.78, 0, m.w + LAYER_PAD.OUTER * 0.88, sh * 0.44, m.d + LAYER_PAD.OUTER * 0.88, 0xdbe3f5);
    part.box(0, -m.h * 0.84, 0, m.w + pBase, m.h * 0.16, m.d + pBase, 0x1a1f3d);
  } else if (topId === "porcelain_hanfu") {
    // 青花女款：深靛金边新中式飘逸宽披袖 + 象牙白内袖口！
    const sh = m.h * 0.80;
    part.box(0, -sh * 0.48, 0, m.w + LAYER_PAD.OUTER * 1.02, sh * 0.76, m.d + LAYER_PAD.OUTER * 1.02, 0x2d3778);
    part.box(0, -sh * 0.82, 0, m.w + LAYER_PAD.OUTER * 1.08, 0.48, m.d + LAYER_PAD.OUTER * 1.08, 0xe6c878);
    part.box(0, -sh + 0.32, 0, m.w + pBase, m.h * 0.16, m.d + pBase, 0xfaf7f2);
  } else if (topId === "porcelain_robe") {
    // 青花男款：深靛金边国风广袖 + 象牙白内衬折袖！
    const sh = m.h * 0.82;
    part.box(0, -sh * 0.50, 0, m.w + LAYER_PAD.OUTER * 0.92, sh, m.d + LAYER_PAD.OUTER * 0.92, 0x2d3778);
    part.box(0, -sh + 0.52, 0, m.w + LAYER_PAD.OUTER * 0.98, 0.45, m.d + LAYER_PAD.OUTER * 0.98, 0xe6c878);
    part.box(0, -sh + 0.18, 0, m.w + LAYER_PAD.OUTER * 0.95, 0.42, m.d + LAYER_PAD.OUTER * 0.95, 0xfaf7f2);
  } else if (topId === "sweater") {
    const sh = m.h * 0.78;
    part.box(0, -sh * 0.5, 0, m.w + LAYER_PAD.OUTER * 0.78, sh, m.d + LAYER_PAD.OUTER * 0.78, 0xd97b59);
    // 袖口米白罗纹
    part.box(0, -sh + 0.45, 0, m.w + LAYER_PAD.OUTER * 0.82, 0.9, m.d + LAYER_PAD.OUTER * 0.82, 0xf8ebd6);
  }

  // 独立手腕装饰（wristAcc，支持多选叠加，与互斥手持物解耦！）
  const wrist = app.outfit.wristAcc;
  if (side === "left" && (slotHas(wrist, "watch") || slotHas(app.outfit.handAcc, "watch"))) {
    // 复古棕色皮带金盘小腕表（左手腕）
    part.box(0, -m.h * 0.80, 0, m.w + 0.55, 0.76, m.d + 0.55, 0x5c3d28);
    part.box(0, -m.h * 0.80, m.d * 0.5 + 0.34, 0.92, 0.92, 0.28, 0xf2c94c, false);
  }
  if (side === "right" && slotHas(wrist, "jade_bangle")) {
    // 温润青白玉镯（右手腕，国风百搭！）
    part.box(0, -m.h * 0.80, 0, m.w + 0.62, 0.72, m.d + 0.62, 0xdcf4ee);
    part.box(0, -m.h * 0.80, m.d * 0.5 + 0.35, 0.95, 0.45, 0.22, 0x8ad8c4, false);
  }
  if (slotHas(wrist, "studded_band")) {
    // 酷炫黑皮银铆钉护腕（双手腕）
    part.box(0, -m.h * 0.80, 0, m.w + 0.58, 1.05, m.d + 0.58, 0x1d1c22);
    part.box(-0.55, -m.h * 0.80, m.d * 0.5 + 0.36, 0.38, 0.38, 0.24, 0xd8dee8, false);
    part.box(0.55, -m.h * 0.80, m.d * 0.5 + 0.36, 0.38, 0.38, 0.24, 0xd8dee8, false);
  }
  if (slotHas(wrist, "ribbon_cuff")) {
    // 优雅蕾丝蝴蝶结腕带（双手腕）
    part.box(0, -m.h * 0.80, 0, m.w + 0.60, 0.82, m.d + 0.60, 0xfafcff);
    part.box(0, -m.h * 0.80, m.d * 0.5 + 0.38, 1.15, 0.62, 0.28, 0x7aa6f8, false);
  }
}

// ============================================================
// 3.5 左手独立重力平衡手持物（永远保持竖直向上/垂直向下，绝不随抬臂倾倒！）
// ============================================================

export function buildLeftHandProp(
  app: Appearance,
  style: VoxelStyleId,
): THREE.Group | null {
  const hand = app.outfit.handAcc;
  const part = new OutlinedVoxelPart(0.28);
  let hasAny = false;

  if (slotHas(hand, "lantern")) {
    hasAny = true;
    // 垂直向下垂挂的暖黄小提灯（由重力自然竖直垂在手掌正前方下方）
    const lz = 1.45;
    part.box(0, 0.0, lz * 0.5, 0.4, 0.4, lz, 0x4a3b32);
    part.box(0, -0.7, lz, 0.38, 1.35, 0.38, 0x4a3b32);
    const ly = -2.15;
    part.box(0, ly + 0.95, lz, 2.2, 0.5, 2.2, 0x4a3b32);
    part.box(0, ly - 0.05, lz, 1.85, 1.75, 1.85, 0xffdf78);
    part.box(0, ly - 1.05, lz, 2.2, 0.48, 2.2, 0x4a3b32);
  }
  if (slotHas(hand, "rice_bowl")) {
    hasAny = true;
    // 水平端平的白瓷小饭碗 + 冒尖白米饭 + 斜插小木筷
    const rz = 1.45;
    part.box(0, -0.55, rz, 1.8, 0.45, 1.8, 0xd8e2f0);
    part.box(0, 0.05, rz, 2.7, 0.95, 2.7, 0xfafcff);
    part.box(0, 0.45, rz, 2.85, 0.35, 2.85, 0x3b6ef5, false);
    part.box(0, 0.95, rz, 2.2, 0.85, 2.2, 0xffffff);
    part.box(0, 1.45, rz, 1.4, 0.55, 1.4, 0xf7f9fc);
    part.box(0.55, 1.95, rz - 0.2, 0.28, 1.9, 0.28, 0xb8834d, false);
    part.box(0.95, 1.95, rz + 0.1, 0.28, 1.9, 0.28, 0xa06d3b, false);
  }
  if (slotHas(hand, "book")) {
    hasAny = true;
    // 竖直端捧的琥珀棕精装文学厚书
    const bz = 1.35;
    part.box(0, 0.3, bz, 1.25, 3.3, 2.5, 0x6b3220);
    part.box(0, 0.3, bz + 0.15, 0.9, 2.95, 2.35, 0xfaf2e1, false);
    part.box(-0.62, 0.3, bz, 0.25, 3.3, 2.55, 0xe2b04a, false);
  }
  if (slotHas(hand, "wine_glass")) {
    hasAny = true;
    // 绝对竖直向上的贵族红酒高脚杯 🍷（开口杯沿 + 清晰可见的宝石红酒液面！）
    const wz = 1.35;
    // 金色杯座 + 细高脚
    part.box(0, -0.85, wz, 1.4, 0.34, 1.4, 0xe8c468);
    part.box(0, 0.05, wz, 0.42, 1.6, 0.42, 0xe8c468);
    // 下半晶透玻璃杯托
    part.box(0, 1.05, wz, 1.6, 0.65, 1.6, 0xe6f2ff);
    // 清晰可见的宝石红酒液（占据杯身中上段，微微内收于透明杯口内，正视/俯视一眼看到红酒！）
    part.box(0, 1.72, wz, 1.72, 0.88, 1.72, 0x9e1830);
    // 顶部一圈轻薄晶透玻璃杯沿（四角微透，中间红酒液面完全外露！）
    part.box(0, 2.24, wz + 0.82, 1.84, 0.34, 0.2, 0xeef7ff, false);
    part.box(0, 2.24, wz - 0.82, 1.84, 0.34, 0.2, 0xeef7ff, false);
    part.box(-0.82, 2.24, wz, 0.2, 0.34, 1.84, 0xeef7ff, false);
    part.box(0.82, 2.24, wz, 0.2, 0.34, 1.84, 0xeef7ff, false);
  }
  if (slotHas(hand, "magic_cards")) {
    hasAny = true;
    // 星彩 四色四色星芒扑克牌 🃏（4 张扇形展开，印上红/黄/蓝/绿四色与四色星芒纹！）
    const cz = 1.55;
    // 红牌
    part.box(-1.55, 0.85, cz - 0.12, 1.55, 2.35, 0.32, 0xfafcff);
    part.box(-1.55, 0.85, cz + 0.08, 0.72, 0.72, 0.16, 0xea4335, false);
    // 黄牌
    part.box(-0.52, 1.25, cz + 0.04, 1.55, 2.35, 0.32, 0xfafcff);
    part.box(-0.52, 1.25, cz + 0.24, 0.72, 0.72, 0.16, 0xfbbc05, false);
    // 蓝牌（正中印红黄蓝绿四色微星！）
    part.box(0.52, 1.25, cz + 0.20, 1.55, 2.35, 0.32, 0xfafcff);
    part.box(0.52, 1.25, cz + 0.40, 0.72, 0.72, 0.16, 0x4285f4, false);
    // 绿牌
    part.box(1.55, 0.85, cz + 0.36, 1.55, 2.35, 0.32, 0xfafcff);
    part.box(1.55, 0.85, cz + 0.56, 0.72, 0.72, 0.16, 0x34a853, false);
  }
  if (slotHas(hand, "longsword")) {
    hasAny = true;
    // 白龙 白龙骑士专属：银白圣殿长剑 ⚔️（沿 +Z 与手臂垂直向前伸出，随摆臂自然挥动！）
    const sy = -0.35;
    // 剑首与握柄
    part.box(0, sy, -1.2, 1.0, 1.0, 0.75, 0xe8c97a);
    part.box(0, sy, 0.2, 0.65, 0.65, 2.2, 0x3b4860);
    // 华丽十字白金护手 + 淡蓝核心宝石
    part.box(0, sy, 1.55, 3.6, 1.05, 0.75, 0xe8c97a);
    part.box(0, sy + 0.35, 1.55, 0.85, 0.35, 0.85, 0x6cd0ff, false);
    // 修长宽刃银白剑身（沿 +Z 垂直于手臂向前延伸！）
    part.box(0, sy, 5.9, 1.25, 0.45, 8.2, 0xeef4fc);
    part.box(0, sy + 0.16, 5.9, 0.42, 0.24, 7.6, 0xffffff, false);
    part.box(0, sy, 10.6, 0.75, 0.38, 1.4, 0xfafcff);
  }
  if (slotHas(hand, "obsidian_axe")) {
    hasAny = true;
    // 暗夜 标志性巨型黑金 X 形长柄战斧 🪓（参考立绘：竖直长柄立于身侧，巨大黑金双刃与金色 X 徽高耸于肩头！）
    const ax = -0.35;
    const az = 0.75;
    const black = 0x1e1b24;
    const gold = 0xdcb460;
    const darkGold = 0xb38a42;
    // 竖直黑金长柄（握在掌心，底部金锥垂近地面不穿地，顶部矛尖高出头顶）
    part.box(ax, -8.2, az, 0.82, 1.3, 0.82, gold);
    part.box(ax, 1.6, az, 0.68, 18.4, 0.68, black);
    part.box(ax, 5.4, az, 1.05, 0.85, 1.05, gold); // 斧颈金环
    part.box(ax, 11.4, az, 0.9, 1.5, 0.9, gold);   // 斧顶矛尖
    part.box(ax, 12.5, az, 0.55, 0.9, 0.55, gold);
    // 巨型黑金双月牙斧刃（沿 X 左右展开，正面完整展示霸气 X 徽！）
    const by = 8.4;
    part.box(ax, by, az, 6.4, 4.2, 0.65, black);
    // 左右外弧月牙金刃锋（上下尖角）
    part.box(ax - 3.4, by, az, 0.85, 5.0, 0.52, gold);
    part.box(ax + 3.4, by, az, 0.85, 5.0, 0.52, gold);
    part.box(ax - 2.9, by + 2.6, az, 1.1, 0.82, 0.52, gold);
    part.box(ax + 2.9, by + 2.6, az, 1.1, 0.82, 0.52, gold);
    part.box(ax - 2.9, by - 2.6, az, 1.1, 0.82, 0.52, gold);
    part.box(ax + 2.9, by - 2.6, az, 1.1, 0.82, 0.52, gold);
    // 正反双面耀眼金色斜角「X」纹章（5 步斜像素组成真正的 X！）
    for (let s = -2; s <= 2; s++) {
      part.box(ax + s * 0.85, by + s * 0.82, az, 0.82, 0.82, 0.92, s === 0 ? gold : darkGold, false);
      part.box(ax + s * 0.85, by - s * 0.82, az, 0.82, 0.82, 0.92, s === 0 ? gold : darkGold, false);
    }
    part.box(ax, by, az, 1.05, 1.05, 0.98, gold, false);
  }
  if (slotHas(hand, "silver_grimoire")) {
    hasAny = true;
    // 黑狐 黑狐标志性：墨黑银边硬壳「黑银」典籍（竖直端持，封面醒目银白 Z 徽 + 极光蓝书签带！）
    const bz = 1.55;
    const black = 0x1a1c24;
    const silver = 0xe8eef8;
    const blue = 0x4c8df5;
    part.box(0, 1.35, bz, 3.2, 4.2, 1.25, black);
    part.box(0, 1.35, bz - 0.12, 2.8, 3.7, 1.02, 0xf5f7fc, false);
    // 封面银白「Z」像素徽章（上横 + 斜杠 + 下横）
    part.box(0, 2.25, bz + 0.66, 1.55, 0.38, 0.18, silver, false);
    part.box(0.32, 1.75, bz + 0.66, 0.48, 0.48, 0.18, silver, false);
    part.box(0.0, 1.35, bz + 0.66, 0.48, 0.48, 0.18, silver, false);
    part.box(-0.32, 0.95, bz + 0.66, 0.48, 0.48, 0.18, silver, false);
    part.box(0, 0.45, bz + 0.66, 1.55, 0.38, 0.18, silver, false);
    // 垂出书底的极光蓝丝带书签
    part.box(0.65, -1.05, bz + 0.2, 0.42, 1.25, 0.24, blue);
  }
  if (slotHas(hand, "coffee_cup")) {
    hasAny = true;
    // 熬夜研究生续命美式咖啡杯（白纸杯 + 牛皮纸防烫杯套 + 黑色外带防烫盖，竖直稳稳端平！）
    const cz = 1.45;
    part.box(0, 0.1, cz, 1.75, 2.55, 1.75, 0xf7f9fc);
    part.box(0, 0.05, cz, 1.92, 1.15, 1.92, 0xb88658); // 牛皮纸防烫杯套
    part.box(0, 0.05, cz + 0.98, 0.65, 0.55, 0.16, 0x4c8df5, false); // 黑银 蓝小贴纸
    part.box(0, 1.55, cz, 2.08, 0.52, 2.08, 0x22242c); // 黑色外带杯盖
    part.box(0, 1.92, cz, 1.55, 0.28, 1.55, 0x2b2e38);
  }
  if (slotHas(hand, "milk_tea")) {
    hasAny = true;
    // 彩蛋手持物：珍珠奶茶杯 🧋（奶白奶茶 + 底部黑糖珍珠 + 透明穹顶盖 + 标志性斜插粗吸管，竖直端平！）
    const mz = 1.45;
    part.box(0, -0.55, mz, 1.65, 0.85, 1.65, 0x3b261d); // 底部满满黑糖珍珠
    part.box(0, 0.48, mz, 1.80, 1.55, 1.80, 0xf2d9b6);  // 丝滑奶茶本体
    part.box(0, 0.35, mz + 0.94, 0.72, 0.72, 0.16, 0x6274d6, false); // 靛蓝小杯贴
    part.box(0, 1.48, mz, 2.02, 0.55, 2.02, 0xeef5ff);  // 透明密封圆盖
    part.box(0, 1.85, mz, 1.40, 0.36, 1.40, 0xf8fbff);
    part.box(0.22, 2.65, mz, 0.42, 1.85, 0.42, 0x262830); // 粗黑珍珠吸管
  }
  if (slotHas(hand, "blue_takeout")) {
    hasAny = true;
    // 彩蛋手持物：蓝色外卖保温袋 🛍️（重力竖直垂提于手下，经典天蓝保温袋 + 双提手 + 正面白色外卖小票！）
    const tz = 1.35;
    const bagBlue = 0x2688f5;
    const bagDark = 0x1a68cc;
    // 提手环
    part.box(-0.75, -0.45, tz, 0.35, 1.25, 0.35, bagDark);
    part.box(0.75, -0.45, tz, 0.35, 1.25, 0.35, bagDark);
    part.box(0, 0.05, tz, 1.85, 0.35, 0.35, bagDark);
    // 鼓鼓囊囊的蓝色外卖袋本体
    part.box(0, -2.25, tz, 3.0, 2.8, 2.0, bagBlue);
    part.box(0, -0.95, tz, 2.8, 0.45, 1.4, bagDark);
    // 正面白色外卖订单小票 + 条形码暗纹
    part.box(0.45, -2.05, tz + 1.04, 1.15, 1.45, 0.18, 0xfafcff, false);
    part.box(0.45, -1.75, tz + 1.12, 0.78, 0.22, 0.12, 0x3b4252, false);
    part.box(0.45, -2.15, tz + 1.12, 0.78, 0.22, 0.12, 0x3b4252, false);
  }
  if (slotHas(hand, "silver_flute")) {
    hasAny = true;
    // 月影 女款：精致闪亮银月长笛（竖直优雅执握，带细密银键与星月蓝紫流苏！）
    const fz = 1.45;
    const silver = 0xe8eefc;
    const shade = 0xb6c4e4;
    part.box(0, 2.2, fz, 0.58, 9.8, 0.58, silver);
    // 银键排布
    for (let i = 0; i < 5; i++) {
      part.box(0, -0.5 + i * 1.25, fz + 0.34, 0.46, 0.46, 0.24, shade, false);
    }
    // 笛尾弯月金扣 + 星蓝流苏
    part.box(0, -2.8, fz, 0.75, 0.65, 0.75, 0xf2d178);
    part.box(0, -3.9, fz, 0.45, 1.6, 0.45, 0x6b7ce8);
  }
  if (slotHas(hand, "folding_fan")) {
    hasAny = true;
    // 青花男女同源标志性：青花渐变国风展开折扇（顺时针转 90° 水平/微仰扇面展开，随手自然摇扇，告别乒乓球拍感！）
    const fy = -0.25;
    const ivory = 0xfaf7f2;
    const indigo = 0x2d3778;
    const periwinkle = 0x6678dc;
    const bone = 0xe8d5b0;
    // 握在掌心的扇柄 + 垂坠冰蓝流苏
    part.box(0, fy, 0.45, 0.72, 0.58, 1.85, bone);
    part.box(0, fy - 0.95, -0.35, 0.42, 1.35, 0.42, 0x7a9cf8);
    // 水平沿左右 X 展开、朝前 +Z 舒展的立体阶梯折扇扇面（下月白上青花靛蓝渐变！）
    part.box(0, fy + 0.15, 2.05, 2.2, 0.34, 1.30, ivory);
    part.box(0, fy + 0.32, 3.25, 4.0, 0.34, 1.30, periwinkle);
    part.box(0, fy + 0.48, 4.35, 5.4, 0.36, 1.15, indigo);
    // 左右两侧象牙扇骨与扇面青花留白
    part.box(-2.45, fy + 0.32, 3.15, 0.42, 0.42, 3.1, bone);
    part.box(2.45, fy + 0.32, 3.15, 0.42, 0.42, 3.1, bone);
    part.box(0, fy + 0.52, 3.85, 1.15, 0.44, 0.95, ivory, false);
  }
  if (slotHas(hand, "star_guitar")) {
    hasAny = true;
    // 月影 月之暗面男款专属乐器：星月电吉他 🎸（紧贴手掌外侧面握持，彻底消除悬空感！）
    const gx = -1.25;
    const gz = 0.22;
    const navy = 0x1a1f3d;
    const silver = 0xe8eefc;
    const neckCol = 0x2c3354;
    // 竖直吉他琴颈与银色品丝（紧贴手臂外侧）
    part.box(gx, 5.0, gz, 0.90, 9.0, 0.60, neckCol);
    for (let fy = 1.6; fy <= 8.4; fy += 1.35) {
      part.box(gx, fy, gz + 0.32, 0.84, 0.24, 0.16, silver, false);
    }
    // 琴头 + 耀眼银色弯月顶饰！
    part.box(gx + 0.25, 10.2, gz, 1.50, 1.9, 0.60, navy);
    part.box(gx + 0.25, 11.4, gz, 1.50, 0.95, 0.54, silver);
    // 酷炫不对称摇滚双角电吉他琴身（贴在手掌外侧下方，绝不悬空也不穿地）
    const by = -1.2;
    part.box(gx, by, gz, 4.6, 5.4, 0.95, navy);
    part.box(gx - 1.5, by + 2.6, gz, 1.5, 1.7, 0.95, silver); // 左上银色尖角
    part.box(gx + 1.5, by + 2.1, gz, 1.3, 1.3, 0.95, navy);   // 右上尖角
    // 月光银护板 + 三棱镜彩虹三色拾音器光条！
    part.box(gx + 0.42, by - 0.3, gz + 0.52, 2.5, 3.2, 0.22, silver, false);
    part.box(gx, by + 0.48, gz + 0.66, 2.3, 0.34, 0.18, 0xff5a68, false);
    part.box(gx, by - 0.05, gz + 0.66, 2.3, 0.34, 0.18, 0xffe047, false);
    part.box(gx, by - 0.58, gz + 0.66, 2.3, 0.34, 0.18, 0x4ca3ff, false);
  }

  return hasAny ? part.toGroup(style) : null;
}

// ============================================================
// 4. 腿部下装裤腿（bottom）+ 鞋子（shoes）
// ============================================================

export function addLegWardrobe(
  part: OutlinedVoxelPart,
  app: Appearance,
  m: LimbMetrics,
): void {
  const bottomId = app.outfit.bottom ?? "none";
  const shoesId = app.outfit.shoes ?? "none";
  const pBase = LAYER_PAD.BASE_CLOTH;

  // --- 下装裤腿 ---
  if (bottomId === "shorts") {
    const legH = m.h * 0.38;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x4b6b94);
  } else if (bottomId === "sport_shorts") {
    // 清爽运动短裤（藏青底 + 白底滚边）
    const legH = m.h * 0.38;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x2b3a5c);
    part.box(0, -legH + 0.32, 0, m.w + pBase + 0.14, 0.48, m.d + pBase + 0.14, 0xf7f9fc);
  } else if (bottomId === "jeans") {
    // 经典水洗蓝直筒牛仔长裤 + 浅蓝卷边裤脚
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x3e6296);
    part.box(0, -legH + 0.48, 0, m.w + pBase + 0.18, 0.90, m.d + pBase + 0.18, 0x7aa0d4);
  } else if (bottomId === "cargo_pants") {
    // 卡其多口袋工装长裤 + 侧面立体工装大兜
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase + 0.12, legH, m.d + pBase + 0.12, 0xa8926e);
    part.box(0, -legH * 0.48, m.d * 0.5 + pBase * 0.56, m.w * 0.76, 1.85, 0.32, 0x8f7a58, false);
  } else if (bottomId === "star_shorts") {
    // 星彩 星彩魔术短裤（深蓝紫短裤 + 冰青星边）
    const legH = m.h * 0.42;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x262958);
    part.box(0, -legH + 0.32, 0, m.w + pBase + 0.14, 0.52, m.d + pBase + 0.14, 0x6cd0ff);
  } else if (bottomId === "pants") {
    const legH = m.h * 0.86;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x465466);
    part.box(0, -legH + 0.45, 0, m.w + pBase + 0.16, 0.85, m.d + pBase + 0.16, 0x5c6d82);
  } else if (bottomId === "butler_pants") {
    // 笔挺深海蓝执事西装裤
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x22335e);
  } else if (bottomId === "white_pants") {
    // 艺术家纯白修身西装长裤
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0xf3f0ea);
  } else if (bottomId === "gothic_pants") {
    // 暗夜 墨黑修身皮裤
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x1e1b24);
  } else if (bottomId === "biker_jeans") {
    // 暗夜 机车炭黑工装裤（膝盖车线护片 + 银色铆钉细节点缀）
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x282930);
    part.box(0, -legH * 0.50, m.d * 0.5 + pBase * 0.52, m.w * 0.72, 1.35, 0.24, 0x1c1d22, false);
  } else if (bottomId === "piano_pants") {
    // 月影 月面少年专属「星空琴键长裤」（午夜星蓝修身长裤 + 裤腿正面/外侧黑白钢琴键织带 + 三棱镜彩光绑带！）
    const legH = m.h * 0.88;
    part.box(0, -legH * 0.5, 0, m.w + pBase, legH, m.d + pBase, 0x1a1f3d);
    // 腿部三棱镜彩虹微光绑带（一红一黄一蓝三道细光条）
    const lz = m.d * 0.5 + pBase * 0.56;
    part.box(0, -legH * 0.28, lz, m.w + pBase * 0.8, 0.34, 0.22, 0xff5a68, false);
    part.box(0, -legH * 0.34, lz, m.w + pBase * 0.8, 0.34, 0.22, 0xffe047, false);
    part.box(0, -legH * 0.40, lz, m.w + pBase * 0.8, 0.34, 0.22, 0x4ca3ff, false);
    // 小腿正面与外侧「黑白钢琴键」竖向织带！
    part.box(0, -legH * 0.66, lz, 1.15, legH * 0.34, 0.22, 0xf5f8ff, false);
    part.box(0.22, -legH * 0.58, lz + 0.08, 0.58, 0.48, 0.16, 0x141624, false);
    part.box(0.22, -legH * 0.70, lz + 0.08, 0.58, 0.48, 0.16, 0x141624, false);
  }

  // --- 鞋子（shoes） ---
  if (shoesId === "boots") {
    // 棕色小短靴 + 白色短袜露边
    const bootH = Math.min(2.5, m.h * 0.27);
    part.box(0, -m.h + bootH + 0.6, 0, m.w * 0.92 + 0.24, 1.2, m.d * 0.92 + 0.24, 0xfaf7f2);
    part.box(0, -m.h + bootH * 0.5 + 0.35, 0.30, m.w + 0.45, bootH, m.d + 0.92, 0x7b4c32);
    part.box(0, -m.h + 0.32, 0.32, m.w + 0.52, 0.64, m.d + 1.0, 0x3b2820);
  } else if (shoesId === "sneakers") {
    // 清爽小白运动鞋（白底 + 天蓝鞋身撞色）
    const shoeH = Math.min(2.0, m.h * 0.21);
    part.box(0, -m.h + shoeH * 0.5 + 0.35, 0.34, m.w + 0.42, shoeH, m.d + 0.96, 0xf7f9fc);
    part.box(0, -m.h + shoeH * 0.62 + 0.3, 0.15, m.w + 0.48, shoeH * 0.46, m.d * 0.62, 0x4c8dd8);
    part.box(0, -m.h + 0.30, 0.36, m.w + 0.48, 0.60, m.d + 1.02, 0xd8dfe8);
  } else if (shoesId === "canvas_shoes") {
    // 复古高帮帆布鞋（墨黑帆布高帮 + 洁白橡胶鞋头与厚白底）
    const shoeH = Math.min(2.5, m.h * 0.27);
    part.box(0, -m.h + shoeH * 0.5 + 0.34, 0.24, m.w + 0.44, shoeH, m.d + 0.84, 0x262830);
    part.box(0, -m.h + 0.85, 0.84, m.w + 0.46, 0.95, 0.82, 0xf7f9fc);
    part.box(0, -m.h + shoeH * 0.62 + 0.32, m.d * 0.5 + 0.30, 0.72, shoeH * 0.52, 0.22, 0xf7f9fc, false);
    part.box(0, -m.h + 0.32, 0.36, m.w + 0.50, 0.64, m.d + 1.04, 0xf7f9fc);
  } else if (shoesId === "sandals") {
    // 夏日田园棕皮凉鞋（软木平底 + 交叉棕皮带，露出脚背脚趾皮肤！）
    part.box(0, -m.h + 0.28, 0.34, m.w + 0.48, 0.56, m.d + 1.02, 0xb88b5a);
    part.box(0, -m.h + 0.95, 0.48, m.w + 0.46, 0.46, 0.95, 0x784a2a);
    part.box(0, -m.h + 1.65, 0.0, m.w + 0.38, 0.38, m.d + 0.38, 0x784a2a);
  } else if (shoesId === "slippers") {
    // 居家一字拖鞋（厚实防滑白底 + 雾蓝宽面拖鞋带，露脚趾与脚跟！）
    part.box(0, -m.h + 0.30, 0.34, m.w + 0.52, 0.60, m.d + 1.04, 0xf2f4f8);
    part.box(0, -m.h + 0.92, 0.42, m.w + 0.54, 0.68, 1.35, 0x5c8ad6);
  } else if (shoesId === "mary_janes") {
    // 女仆款玛丽珍小皮鞋 + 白色中筒袜！
    const sockH = m.h * 0.46;
    const shoeH = Math.min(1.85, m.h * 0.20);
    part.box(0, -m.h + sockH * 0.5 + shoeH * 0.5, 0, m.w * 0.92 + 0.22, sockH, m.d * 0.92 + 0.22, 0xfafcff);
    part.box(0, -m.h + shoeH * 0.5 + 0.25, 0.32, m.w + 0.42, shoeH, m.d + 0.94, 0x1c2748);
    part.box(0, -m.h + 0.26, 0.34, m.w + 0.48, 0.52, m.d + 1.0, 0x101628);
  } else if (shoesId === "dress_shoes") {
    // 执事款深蓝/黑亮面小皮鞋
    const shoeH = Math.min(2.1, m.h * 0.22);
    part.box(0, -m.h + shoeH * 0.5 + 0.28, 0.36, m.w + 0.44, shoeH, m.d + 1.0, 0x1a2238);
    part.box(0, -m.h + 0.28, 0.38, m.w + 0.50, 0.56, m.d + 1.06, 0x0f1422);
  } else if (shoesId === "laced_heels") {
    // 贵族大小姐象牙白复古系带短靴（带暖棕鞋底与鞋带细节）
    const shoeH = Math.min(2.4, m.h * 0.26);
    part.box(0, -m.h + shoeH * 0.5 + 0.32, 0.32, m.w + 0.42, shoeH, m.d + 0.94, 0xf7f2e8);
    part.box(0, -m.h + shoeH * 0.62 + 0.32, m.d * 0.5 + 0.35, 0.72, shoeH * 0.58, 0.22, 0x8c5c3c, false);
    part.box(0, -m.h + 0.30, 0.34, m.w + 0.48, 0.60, m.d + 1.0, 0x6b422a);
  } else if (shoesId === "legwarmers") {
    // 星彩 猫娘同款：蓬松白色堆堆袜 + 紫蓝厚底松糕鞋（还原图二！）
    const sockH = m.h * 0.44;
    const shoeH = Math.min(2.0, m.h * 0.22);
    part.box(0, -m.h + shoeH + sockH * 0.5, 0, m.w + 0.55, sockH, m.d + 0.55, 0xfafcff);
    part.box(0, -m.h + shoeH * 0.5 + 0.35, 0.32, m.w + 0.48, shoeH, m.d + 0.96, 0x2a2d62);
    part.box(0, -m.h + 0.38, 0.34, m.w + 0.54, 0.76, m.d + 1.04, 0x7a68e8);
  } else if (shoesId === "gothic_heels") {
    // 暗夜 哥特黑丝长袜 + 金扣黑皮玛丽珍高跟鞋！
    const sockH = m.h * 0.64;
    const shoeH = Math.min(1.9, m.h * 0.20);
    part.box(0, -m.h + sockH * 0.5 + shoeH * 0.45, 0, m.w * 0.92 + 0.2, sockH, m.d * 0.92 + 0.2, 0x3b3542);
    part.box(0, -m.h + shoeH * 0.5 + 0.28, 0.32, m.w + 0.42, shoeH, m.d + 0.94, 0x1b1820);
    part.box(0, -m.h + shoeH * 0.85, m.d * 0.5 + 0.38, 0.7, 0.45, 0.24, 0xd4ad5c, false);
    part.box(0, -m.h + 0.26, 0.34, m.w + 0.48, 0.52, m.d + 1.0, 0x121016);
  } else if (shoesId === "biker_boots") {
    // 暗夜 重机厚底马丁靴（硬朗黑皮高帮 + 银色金属扣带 + 加厚防滑靴底）
    const bootH = Math.min(2.8, m.h * 0.30);
    part.box(0, -m.h + bootH * 0.5 + 0.4, 0.34, m.w + 0.52, bootH, m.d + 0.98, 0x1b1a20);
    part.box(0, -m.h + bootH * 0.76 + 0.35, m.d * 0.5 + 0.42, m.w * 0.82, 0.46, 0.26, 0xd8dee8, false);
    part.box(0, -m.h + 0.38, 0.36, m.w + 0.62, 0.76, m.d + 1.1, 0x101014);
  } else if (shoesId === "duo_laced_boots") {
    // 黑狐 黑白拼头复古系带短靴（洁白靴筒 + 墨黑鞋头 + 交叉黑系带，完美还原官方立绘！）
    const bootH = Math.min(2.6, m.h * 0.28);
    part.box(0, -m.h + bootH * 0.5 + 0.32, 0.25, m.w + 0.44, bootH, m.d + 0.84, 0xf6f8fc);
    part.box(0, -m.h + bootH * 0.34 + 0.30, 0.82, m.w + 0.46, bootH * 0.52, 0.85, 0x1d1f28);
    part.box(0, -m.h + bootH * 0.66 + 0.32, m.d * 0.5 + 0.32, 0.76, bootH * 0.55, 0.24, 0x1d1f28, false);
    part.box(0, -m.h + 0.30, 0.34, m.w + 0.50, 0.60, m.d + 1.0, 0x14161e);
  } else if (shoesId === "knight_boots") {
    // 白龙 白龙圣殿白银胫甲战靴（金属护膝 + 银钢胫甲 + 金边装甲铁靴，彻底拉满盔甲质感！）
    const greaveH = m.h * 0.46;
    part.box(0, -m.h + greaveH * 0.5 + 0.35, 0.15, m.w + 0.58, greaveH, m.d + 0.65, 0xb9c7e0);
    // 立体金边护膝 (Poleyn)
    part.box(0, -m.h + greaveH + 0.35, m.d * 0.5 + 0.42, m.w * 0.88, 1.15, 0.48, 0xf4f8ff);
    part.box(0, -m.h + greaveH + 0.35, m.d * 0.5 + 0.58, m.w * 0.64, 0.55, 0.22, 0xe8c468, false);
    // 铁甲足靴 + 暗钢鞋底
    part.box(0, -m.h + 1.15, 0.40, m.w + 0.62, 1.65, m.d + 1.08, 0xf4f8ff);
    part.box(0, -m.h + 0.34, 0.42, m.w + 0.68, 0.68, m.d + 1.16, 0x434f68);
  } else if (shoesId === "moon_heels") {
    // 月影 女款：雪白过膝长袜 + 午夜蓝蝴蝶结玛丽珍鞋！
    const sockH = m.h * 0.68;
    const shoeH = Math.min(1.9, m.h * 0.20);
    part.box(0, -m.h + sockH * 0.5 + shoeH * 0.45, 0, m.w * 0.92 + 0.22, sockH, m.d * 0.92 + 0.22, 0xf7f9ff);
    part.box(0, -m.h + shoeH * 0.5 + 0.28, 0.32, m.w + 0.42, shoeH, m.d + 0.94, 0x1d2346);
    part.box(0, -m.h + shoeH * 0.85, m.d * 0.5 + 0.38, 0.72, 0.42, 0.24, 0xe2e9fb, false);
    part.box(0, -m.h + 0.26, 0.34, m.w + 0.48, 0.52, m.d + 1.0, 0x12162e);
  } else if (shoesId === "porcelain_heels") {
    // 青花女款：深靛蓝绣花玛丽珍鞋 + 金色踝带 + 银白花纹鞋头！
    const shoeH = Math.min(1.9, m.h * 0.20);
    part.box(0, -m.h + shoeH * 0.5 + 0.28, 0.32, m.w + 0.42, shoeH, m.d + 0.94, 0x2d3778);
    part.box(0, -m.h + shoeH + 0.55, 0, m.w + 0.26, 0.36, m.d + 0.26, 0xe6c878);
    part.box(0, -m.h + shoeH * 0.62 + 0.28, m.d * 0.5 + 0.42, 0.75, 0.65, 0.24, 0xfaf7f2, false);
    part.box(0, -m.h + 0.26, 0.34, m.w + 0.48, 0.52, m.d + 1.0, 0x1e2554);
  }
}

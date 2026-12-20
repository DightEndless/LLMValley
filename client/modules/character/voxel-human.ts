import { lampCenter } from "./everyday-accessories.ts";
import { fittedHair } from "./hair-fit.ts";
import { everydayHair } from "./everyday-hair.ts";
import {reflected} from "./reflection.ts";
import {buildDressedRig} from "./atelier.ts";
import type {Grip} from "./atelier-pose.ts";
// ============================================================
// 3D 精细体素人偶构建器（VoxelHumanRig）
//
// 核心特性：
// - 支持 2.5头身 / 3头身 / 4头身 三档比例实时切换
// - 支持「轻描边体素（漫画轮廓）」与「纯净体素（柔和六面光影）」切换
// - 全关节分体（头 / 躯干 / 左臂 / 右臂 / 左腿 / 右腿 / 手持农具槽）
// - 脸型轮廓与五官表情完全解绑，支持 5 种眼型 × 7 种表情
// - 3D 立体发型（波波头 / 双马尾 / 长发 / 短发）+ 换装 + 头饰 + BodyStretch
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import {
  FACE_SHAPES,
  slotHas,
  type Appearance,
  type InnerwearId,
  type ProportionId,
  type VoxelStyleId,
} from "./skeleton.ts";
import {
  addHeadwearAndFaceAcc,
  addTorsoWardrobe,
  addArmWardrobe,
  addLegWardrobe,
  buildLeftHandProp,
  buildTiltedHeadwear,
} from "./voxel-wardrobe.ts";
import { buildNpcClaireMechArms } from "./voxel-npc-wardrobe.ts";

/** 严格分层厚度基准（从里到外绝不 Z-fighting 或穿模） */
export const LAYER_PAD = {
  SKIN: 0,
  INNER: 0.26,      // 内衣 / 泳衣贴身层
  BASE_CLOTH: 0.56, // 常规上衣 / 下装层（下一步接入）
  OUTER: 0.90,      // 外套 / 背带 / 蓬蓬裙层（下一步接入）
} as const;

export interface VoxelAmbientFx {
  /** 手提铜灯动态暖橙微光（老怀特等手持 lantern 的角色） */
  lantern?: {
    coreMesh: THREE.Mesh;
    coreMat: THREE.MeshBasicMaterial;
    haloMesh: THREE.Mesh;
    haloMat: THREE.MeshBasicMaterial;
    light: THREE.PointLight;
  };
  /** 热饮上升蒸汽（瓦特咖啡杯 / 温蒂花草茶 / 奥古斯咖啡杯等） */
  steam?: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
    speed: number;
    driftX: number;
    driftZ: number;
  }>;
  /** 克莱儿外置机械臂独立呼吸/起伏枢轴 */
  mechArms?: {
    leftArmPivot: THREE.Group;
    rightArmPivot: THREE.Group;
    leftBaseY: number;
    rightBaseY: number;
  };
}

export interface VoxelHumanRig {
  atelier?: boolean;
  longSkirt?: boolean;
  tailKind?: "whale"|"fox"|"cat"|"dragon";
  gripLift?: number;
  hold?: Grip;
  cloud?: THREE.Group;
  drapes?: THREE.Group[];
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  /** 独立上眼睑眨眼层（平时隐藏，眨眼时沿上眼眶自上而下自然闭合再弹开） */
  eyelidGroup: THREE.Group | null;
  torsoGroup: THREE.Group;
  armLGroup: THREE.Group;
  armRGroup: THREE.Group;
  legLGroup: THREE.Group;
  legRGroup: THREE.Group;
  /** 左手手持配饰独立挂点（反向抵消手臂旋转，保持绝对竖直） */
  leftPropAnchor: THREE.Group;
  toolAnchor: THREE.Group;
  emotionAnchor: THREE.Group;
  totalHeightVoxels: number;
  hipY: number;
  /** 角色专属场景微动态特效挂点（铜灯夜亮 / 热饮蒸汽 / 机械臂待机呼吸） */
  ambientFx?: VoxelAmbientFx;
}

interface ProportionSpec {
  headH: number;
  neckH: number;
  torsoH: number;
  torsoW: number;
  torsoD: number;
  legH: number;
  legW: number;
  legD: number;
  legGap: number;
  armH: number;
  armW: number;
  armD: number;
}

export const PROPORTIONS: Record<ProportionId, ProportionSpec> = {
  chibi25: {
    headH: 10.0,
    neckH: 0.7,
    torsoH: 7.4,
    torsoW: 7.2,
    torsoD: 4.6,
    legH: 6.9,
    legW: 2.8,
    legD: 3.0,
    legGap: 0.55,
    armH: 6.6,
    armW: 2.2,
    armD: 2.4,
  },
  ratio3: {
    headH: 10.0,
    neckH: 0.9,
    torsoH: 9.2,
    torsoW: 7.0,
    torsoD: 4.4,
    legH: 9.9,
    legW: 2.65,
    legD: 2.85,
    legGap: 0.65,
    armH: 8.8,
    armW: 2.05,
    armD: 2.25,
  },
  ratio4: {
    headH: 10.0,
    neckH: 1.15,
    torsoH: 11.8,
    torsoW: 7.1,
    torsoD: 4.3,
    legH: 15.05,
    legW: 2.55,
    legD: 2.75,
    legGap: 0.7,
    armH: 11.6,
    armW: 1.95,
    armD: 2.15,
  },
};

// ============================================================
// 颜色辅助 & 描边构建封装
// ============================================================

const _c = new THREE.Color();

export function hexFromCss(css: string | undefined, fallback: number): number {
  if (!css) return fallback;
  try {
    _c.set(css);
    return _c.getHex();
  } catch {
    return fallback;
  }
}

export function shadeHex(hex: number, factor: number): number {
  _c.setHex(hex);
  _c.r = Math.min(1, Math.max(0, _c.r * factor));
  _c.g = Math.min(1, Math.max(0, _c.g * factor));
  _c.b = Math.min(1, Math.max(0, _c.b * factor));
  return _c.getHex();
}

/** 同步写入主体与描边壳的体素辅助类 */
export class OutlinedVoxelPart {
  readonly main = new VoxelBuilder();
  readonly outline = new VoxelBuilder();
  private readonly outlinePad: number;
  private readonly placedBoxes: Array<{
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    z0: number;
    z1: number;
    color: number;
  }> = [];

  // Ranges mark parts of the merged mesh; no extra material or draw call.
  private sections: { main:number; outline:number; zone:string }[] = [];
  motionSection(zone:"tail"|"wings"|"tassel"|"") {
    this.sections.push({ main:this.main.vertexCount, outline:this.outline.vertexCount, zone });
  }

  constructor(outlinePad = 0.42) {
    this.outlinePad = outlinePad;
  }

  /** 添加一个体素块；自动检测与既有异色方块的同向共面重叠并外扩微小偏移，消除 Z-fighting 闪烁 */
  box(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    hexColor: number,
    withOutline = true,
  ): this {
    let x0 = cx - sx * 0.5;
    let x1 = cx + sx * 0.5;
    let y0 = cy - sy * 0.5;
    let y1 = cy + sy * 0.5;
    let z0 = cz - sz * 0.5;
    let z1 = cz + sz * 0.5;

    const EPS = 0.035;
    const BIAS = 0.045;
    const MIN_OV = 0.04;
    for (let pass = 0; pass < 3; pass++) {
      let nudged = false;
      for (let i = 0; i < this.placedBoxes.length; i++) {
        const p = this.placedBoxes[i]!;
        if (p.color === hexColor) continue;
        const ovX = Math.min(x1, p.x1) - Math.max(x0, p.x0);
        const ovY = Math.min(y1, p.y1) - Math.max(y0, p.y0);
        const ovZ = Math.min(z1, p.z1) - Math.max(z0, p.z0);
        if (ovX > MIN_OV && ovY > MIN_OV) {
          if (Math.abs(z1 - p.z1) < EPS) { z1 = p.z1 + BIAS; nudged = true; }
          if (Math.abs(z0 - p.z0) < EPS) { z0 = p.z0 - BIAS; nudged = true; }
        }
        if (ovY > MIN_OV && ovZ > MIN_OV) {
          if (Math.abs(x1 - p.x1) < EPS) { x1 = p.x1 + BIAS; nudged = true; }
          if (Math.abs(x0 - p.x0) < EPS) { x0 = p.x0 - BIAS; nudged = true; }
        }
        if (ovX > MIN_OV && ovZ > MIN_OV) {
          if (Math.abs(y1 - p.y1) < EPS) { y1 = p.y1 + BIAS; nudged = true; }
          if (Math.abs(y0 - p.y0) < EPS) { y0 = p.y0 - BIAS; nudged = true; }
        }
      }
      if (!nudged) break;
    }

    this.placedBoxes.push({ x0, x1, y0, y1, z0, z1, color: hexColor });
    const fx = (x0 + x1) * 0.5;
    const fy = (y0 + y1) * 0.5;
    const fz = (z0 + z1) * 0.5;
    const fsx = x1 - x0;
    const fsy = y1 - y0;
    const fsz = z1 - z0;

    this.main.box(fx, fy, fz, fsx, fsy, fsz, hexColor);
    if (withOutline) {
      const p = this.outlinePad;
      this.outline.box(fx, fy, fz, fsx + p, fsy + p, fsz + p, 0x2a1f2d);
    }
    return this;
  }

  toGroup(style: VoxelStyleId, maxDrop = Infinity): THREE.Group {
    const g = new THREE.Group();
    if (!this.main.isEmpty) {
      const mesh = this.main.toMesh({
        roughness: style === "outline" ? 0.72 : 0.85,
        castShadow: true,
        receiveShadow: true,
      });
      if (style === "outline") {
        // Pass 1：角色主体所有像素统一写入模板值 1，形成完整的“角色整体遮罩”
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.stencilWrite = true;
        mat.stencilRef = 1;
        mat.stencilFunc = THREE.AlwaysStencilFunc;
        mat.stencilFail = THREE.KeepStencilOp;
        mat.stencilZFail = THREE.KeepStencilOp;
        mat.stencilZPass = THREE.ReplaceStencilOp;
        mesh.renderOrder = 10;
      }
      if (this.sections.length) mesh.userData.sections = this.sections.map(s=>[s.main,s.zone]);
      g.add(mesh);
    }
    if (style === "outline" && !this.outline.isEmpty) {
      // Pass 2：描边壳只在模板 != 1 的区域绘制，彻底屏蔽身体内部接缝，只画最外圈纯轮廓！
      const outMat = new THREE.MeshBasicMaterial({
        color: 0x2c2030,
        side: THREE.FrontSide,
        depthTest: true,
        depthWrite: false,
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.KeepStencilOp,
        stencilZFail: THREE.KeepStencilOp,
        stencilZPass: THREE.KeepStencilOp,
      });
      const outMesh = new THREE.Mesh(this.outline.toGeometry(), outMat);
      outMesh.castShadow = false;
      outMesh.receiveShadow = false;
      outMesh.renderOrder = 11;
      if (this.sections.length) outMesh.userData.sections = this.sections.map(s=>[s.outline,s.zone]);
      g.add(outMesh);
    }
    // The hip / nape is local Y=0. Only shorten hanging geometry, never the
    // bodice, face or crown. Body and outline must share the same transform.
    if (Number.isFinite(maxDrop)) {
      const drop = this.placedBoxes.reduce((d,b)=>Math.max(d,-b.y0),0) + this.outlinePad/2;
      if (drop > maxDrop) {
        for (const child of g.children) {
          const geometry = (child as THREE.Mesh).geometry;
          const pos = geometry.getAttribute("position");
          for (let i=0;i<pos.count;i++) {
            const y=pos.getY(i);
            if (y<0) pos.setY(i,y*maxDrop/drop);
          }
          geometry.computeBoundingBox();
          geometry.computeBoundingSphere();
        }
      }
    }
    return g;
  }
}

// ============================================================
// 头部构建（脸型 + 独立五官表情 + 3D 立体发型 + 头饰）
// ============================================================

function buildHead(app: Appearance, style: VoxelStyleId, maxDrop:number): THREE.Group {
  const part = new OutlinedVoxelPart(0.46);
  const skin = hexFromCss(app.skin, 0xfde3cf);
  const skinShadow = shadeHex(skin, 0.92);
  const hair = hexFromCss(app.outfit.hairColor, 0x42587a);
  const hairDark = shadeHex(hair, 0.82);

  const eyeHexL = hexFromCss(app.features.eyeColor, 0x3a2e39);
  const eyeHexR = app.features.eyeColorRight
    ? hexFromCss(app.features.eyeColorRight, eyeHexL)
    : eyeHexL;

  const shape = FACE_SHAPES[app.faceShape] ?? FACE_SHAPES.chibi;
  const hw = 10.0 * shape.widthScale;
  const hh = 9.6 * shape.heightScale;
  const hd = 9.0;

  // 1. 基础头颅（底部在 y = 0，中心在 y = hh/2）
  if (shape.chinTaper > 0.35) {
    // 下颌只收两侧；正面与脸颊共面并在同一高度拼合，低机位不会露出一条底面。
    part.box(0, hh * 0.56, 0, hw, hh * 0.84, hd, skin);
    part.box(0, hh * 0.07, hd * 0.07, hw * (1 - shape.chinTaper * 0.24), hh * 0.14, hd * 0.86, skin);
  } else {
    part.box(0, hh * 0.5, 0, hw, hh, hd, skin);
    if (shape.cheekFullness > 0.65) {
      // 肉嘟嘟脸颊微凸
      part.box(-hw * 0.46, hh * 0.34, hd * 0.12, 1.2, 2.8, hd * 0.62, skin);
      part.box(hw * 0.46, hh * 0.34, hd * 0.12, 1.2, 2.8, hd * 0.62, skin);
    }
  }

  // 耳朵（支持专属特征标签 exclusiveTags: ["elf_ears"] 渲染精灵尖耳）
  const hasElfEars =
    Array.isArray(app.exclusiveTags) && app.exclusiveTags.includes("elf_ears");
  if (hasElfEars) {
    const earInner = shadeHex(skin, 0.94);
    for (const side of [-1, 1]) {
      const baseX = side * (hw * 0.5 + 0.55);
      // 耳根段（贴合头部两侧）
      part.box(baseX, hh * 0.48, -0.25, 1.35, 1.9, 1.35, skin);
      // 耳廓内侧微暗阴影点缀（无外描边）
      part.box(baseX + side * 0.45, hh * 0.5, 0.22, 0.9, 1.15, 0.42, earInner, false);
      // 中段斜向外上伸展
      part.box(baseX + side * 1.1, hh * 0.56, -0.5, 1.45, 1.35, 1.05, skin);
      // 细长尖耳上段
      part.box(baseX + side * 2.15, hh * 0.64, -0.78, 1.25, 0.92, 0.82, skin);
      // 精灵耳尖端
      part.box(baseX + side * 3.0, hh * 0.71, -1.02, 0.85, 0.58, 0.62, skinShadow);
    }
  } else {
    part.box(-hw * 0.52, hh * 0.46, -0.2, 1.1, 2.1, 1.6, skinShadow);
    part.box(hw * 0.52, hh * 0.46, -0.2, 1.1, 2.1, 1.6, skinShadow);
  }

  // 2. 五官（位于正面 z = hd/2 + 微凸，不加外描边以免糊脸）
  const fz = hd * 0.5 + 0.14;
  const eyeY = hh * 0.44;
  const eyeX = hw * 0.23;
  const expr = app.expression;
  const eyeStyle = app.features.eyeStyle;

  const drawNormalEye = (sx: number, eyeHex: number) => {
    if (eyeStyle === "dot") {
      part.box(sx, eyeY, fz, 1.25, 1.4, 0.32, eyeHex, false);
      part.box(sx - 0.22, eyeY + 0.35, fz + 0.08, 0.42, 0.42, 0.2, 0xffffff, false);
      return;
    }
    if (eyeStyle === "sharp") {
      // 俊朗狭长细眼（去幼态感，自带清晰眉峰与冷峻眼线，专治“男大姐”！）
      const ew = 2.35;
      const eh = 1.22;
      part.box(sx, eyeY - 0.05, fz - 0.02, ew + 0.35, eh + 0.12, 0.24, 0xfaf7f5, false);
      part.box(sx, eyeY - 0.06, fz + 0.04, 1.38, eh * 0.92, 0.26, eyeHex, false);
      // 利落加粗平直上眼线
      part.box(sx, eyeY + eh * 0.48, fz + 0.08, ew + 0.55, 0.42, 0.26, 0x241a22, false);
      // 微弱冷光高光点（不画大圆萌光）
      part.box(sx - 0.32, eyeY + 0.16, fz + 0.11, 0.42, 0.36, 0.2, 0xfef4e4, false);
      // 英气剑眉（浅色/银白头发自动压暗为清晰冷灰，避免白发时眉毛隐身导致表情违和）
      const browCol =
        _c.setHex(hairDark).getHSL({ h: 0, s: 0, l: 0 }).l > 0.62
          ? 0x6a738a
          : hairDark;
      const browTilt = sx < 0 ? 0.15 : -0.15;
      part.box(sx, eyeY + 1.32, fz + 0.06, 2.2, 0.34, 0.22, browCol, false);
      part.box(sx + browTilt * 4, eyeY + 1.22, fz + 0.06, 0.7, 0.3, 0.22, browCol, false);
      return;
    }
    if (eyeStyle === "almond") {
      // 清冷杏眼 / 女骑士优雅凤眼（比圆眼更修长干练不懵懂，又带微挑外眼睫与纤细柳叶眉，与男款俊朗细眼清晰区分！）
      const ew = 2.25;
      const eh = 1.82;
      const outDir = sx < 0 ? -1 : 1;
      // 眼白底
      part.box(sx, eyeY, fz - 0.02, ew + 0.35, eh + 0.14, 0.25, 0xfaf7f5, false);
      // 瞳孔主体 + 下虹膜通透亮光
      part.box(sx, eyeY - 0.05, fz + 0.04, ew * 0.84, eh * 0.86, 0.27, eyeHex, false);
      part.box(sx, eyeY - eh * 0.24, fz + 0.08, ew * 0.66, eh * 0.28, 0.23, shadeHex(eyeHex, 1.38), false);
      // 精致上睫毛线 + 眼尾微挑小睫毛
      part.box(sx, eyeY + eh * 0.44, fz + 0.08, ew + 0.48, 0.38, 0.27, 0x241a24, false);
      part.box(sx + outDir * (ew * 0.56), eyeY + eh * 0.56, fz + 0.09, 0.55, 0.32, 0.25, 0x241a24, false);
      // 细腻清冷高光点
      part.box(sx - 0.42, eyeY + 0.32, fz + 0.12, 0.52, 0.50, 0.22, 0xffffff, false);
      // 纤细柔和柳叶眉（银/白发自动压暗为清晰冷灰）
      const browCol =
        _c.setHex(hairDark).getHSL({ h: 0, s: 0, l: 0 }).l > 0.62
          ? 0x727a92
          : hairDark;
      part.box(sx, eyeY + 1.46, fz + 0.06, 1.85, 0.22, 0.22, browCol, false);
      part.box(sx + outDir * 0.95, eyeY + 1.38, fz + 0.06, 0.55, 0.20, 0.22, browCol, false);
      return;
    }
    if (eyeStyle === "aqua_m" || eyeStyle === "starry_m") {
      // 男款专属「少年深海眼 / 少年星星眼」：比女款更修长利落（eh 1.62~1.68），带平直清朗少年眉，同时保留深海月牙 / 闪烁金星特征！
      const ew = 2.22;
      const eh = eyeStyle === "aqua_m" ? 1.62 : 1.68;
      part.box(sx, eyeY - 0.04, fz - 0.02, ew + 0.35, eh + 0.12, 0.24, 0xfaf7f5, false);
      part.box(sx, eyeY - 0.06, fz + 0.04, ew * 0.80, eh * 0.88, 0.26, eyeHex, false);
      if (eyeStyle === "aqua_m") {
        // 少年深海眼：下虹膜亮蓝月牙渐变 + 利落冷光点
        const glow = shadeHex(eyeHex, 1.52);
        part.box(sx, eyeY - eh * 0.26, fz + 0.08, ew * 0.64, eh * 0.30, 0.22, glow, false);
        part.box(sx - 0.36, eyeY + 0.26, fz + 0.11, 0.46, 0.42, 0.2, 0xffffff, false);
      } else {
        // 少年星星眼：左上主光点 + 右下闪亮星芒点
        part.box(sx - 0.38, eyeY + 0.28, fz + 0.11, 0.48, 0.44, 0.2, 0xffffff, false);
        part.box(sx + 0.34, eyeY - 0.28, fz + 0.12, 0.44, 0.44, 0.22, 0xfff08a, false);
      }
      // 利落平直上眼线（去萌系圆弧感）
      part.box(sx, eyeY + eh * 0.48, fz + 0.08, ew + 0.50, 0.40, 0.26, 0x241a22, false);
      // 清朗少年眉（浅发自动压暗为清晰冷灰）
      const browCol =
        _c.setHex(hairDark).getHSL({ h: 0, s: 0, l: 0 }).l > 0.62
          ? 0x6a738a
          : hairDark;
      part.box(sx, eyeY + 1.40, fz + 0.06, 2.05, 0.30, 0.22, browCol, false);
      return;
    }
    if (eyeStyle === "sleepy_m") {
      // 男款专属「少年慵懒眼」：半睁微垂眼皮 + 淡淡熬夜困倦感 + 柔和低平少年眉（帅气又困困懒懒的！）
      const ew = 2.25;
      const eh = 1.32;
      part.box(sx, eyeY - 0.14, fz - 0.02, ew + 0.35, eh + 0.10, 0.24, 0xfaf7f5, false);
      part.box(sx, eyeY - 0.18, fz + 0.04, ew * 0.72, eh * 0.86, 0.26, eyeHex, false);
      // 半垂上眼皮（用微暗肤色压住上半眼眶，立刻有困困懒懒的质感）
      part.box(sx, eyeY + 0.44, fz + 0.07, ew + 0.48, 0.56, 0.27, skinShadow, false);
      part.box(sx, eyeY + 0.20, fz + 0.09, ew + 0.52, 0.36, 0.27, 0x241a22, false);
      // 微弱柔和瞳光
      part.box(sx - 0.34, eyeY - 0.02, fz + 0.11, 0.42, 0.36, 0.20, 0xf4f7ff, false);
      // 懒散微平少年眉
      const browCol =
        _c.setHex(hairDark).getHSL({ h: 0, s: 0, l: 0 }).l > 0.62
          ? 0x6a738a
          : hairDark;
      part.box(sx, eyeY + 1.24, fz + 0.06, 2.0, 0.26, 0.22, browCol, false);
      return;
    }
    if (eyeStyle === "round") {
      // 圆眼：上沿收角，保留整块瞳色和单侧小光点。
      const side = Math.sign(sx);
      part.box(sx, eyeY, fz, 2.28, 2.03, .24, 0xfff8f3, false);
      part.box(sx, eyeY, fz+.05, 1.7, 2.07, .26, eyeHex, false);
      part.box(sx, eyeY-.69, fz+.12, 1.32, .61, .19, shadeHex(eyeHex,2.05), false);
      part.box(sx, eyeY+.98, fz+.12, 2.04, .4, .24, 0x342334, false);
      part.box(sx+side*1.01, eyeY+.7, fz+.1, .4, .5, .2, 0x342334, false);
      part.box(sx-.37, eyeY+.39, fz+.18, .61, .58, .18, 0xfffaff, false);
      part.box(sx, eyeY+1.74, fz+.01, 1.54, .22, .23, shadeHex(hairDark,.64), false);
      return;
    }
    const ew = eyeStyle === "aqua" ? 2.15 : 1.95;
    const eh = eyeStyle === "sleepy" ? 1.55 : eyeStyle === "aqua" ? 2.55 : 2.35;
    // 眼白底
    part.box(sx, eyeY, fz - 0.02, ew + 0.35, eh + 0.15, 0.26, 0xfaf7f5, false);
    // 瞳孔主体
    part.box(sx, eyeY - 0.06, fz + 0.04, ew * 0.88, eh * 0.88, 0.28, eyeHex, false);
    if (eyeStyle === "aqua") {
      // 深海星眸：下半虹膜亮天蓝渐变月牙 + 大颗闪亮高光！
      const glow = shadeHex(eyeHex, 1.55);
      part.box(sx, eyeY - eh * 0.26, fz + 0.08, ew * 0.72, eh * 0.34, 0.24, glow, false);
      part.box(sx + 0.42, eyeY - 0.52, fz + 0.12, 0.42, 0.42, 0.22, 0xdcf4ff, false);
    }
    // 上睫毛压暗线
    part.box(sx, eyeY + eh * 0.44, fz + 0.08, ew + 0.45, 0.42, 0.28, 0x261d28, false);
    // 高光点
    part.box(sx - 0.40, eyeY + 0.46, fz + 0.12, 0.68, 0.68, 0.22, 0xffffff, false);
    if (eyeStyle === "starry") {
      part.box(sx + 0.34, eyeY - 0.35, fz + 0.12, 0.46, 0.46, 0.22, 0xfff08a, false);
    }
    if (eyeStyle === "sleepy") {
      // 慵懒半睁眼皮
      part.box(sx, eyeY + eh * 0.34, fz + 0.1, ew + 0.45, 0.65, 0.3, skinShadow, false);
    }
  };

  if (expr === "happy") {
    // 弯弯笑眼 ^_^
    for (const dir of [-1, 1]) {
      const cx = dir * eyeX;
      part.box(cx, eyeY + 0.35, fz, 1.3, 0.48, 0.3, 0x2f232e, false);
      part.box(cx - 0.72, eyeY - 0.05, fz, 0.55, 0.52, 0.3, 0x2f232e, false);
      part.box(cx + 0.72, eyeY - 0.05, fz, 0.55, 0.52, 0.3, 0x2f232e, false);
    }
  } else if (expr === "sleepy") {
    // 闭眼小横线 -_-
    for (const dir of [-1, 1]) {
      part.box(dir * eyeX, eyeY - 0.1, fz, 1.9, 0.48, 0.3, 0x352936, false);
    }
  } else if (expr === "derpy") {
    // 呆萌摸鱼脸（略微斗鸡/放空大圆眼 + 小呆嘴）
    drawNormalEye(-eyeX + 0.25, eyeHexL);
    drawNormalEye(eyeX - 0.25, eyeHexR);
    // 半垂呆萌上眼皮
    part.box(-eyeX + 0.25, eyeY + 0.95, fz + 0.12, 2.3, 0.55, 0.28, skinShadow, false);
    part.box(eyeX - 0.25, eyeY + 0.95, fz + 0.12, 2.3, 0.55, 0.28, skinShadow, false);
  } else if (expr === "sad") {
    for (const dir of [-1, 1]) {
      drawNormalEye(dir * eyeX, dir < 0 ? eyeHexL : eyeHexR);
      // 眼角小泪滴
      part.box(dir * (eyeX + 0.55), eyeY - 1.25, fz + 0.08, 0.65, 0.9, 0.28, 0x6ecbff, false);
      // 委屈八字眉
      part.box(dir * eyeX, eyeY + 1.65, fz + 0.06, 1.6, 0.36, 0.24, hairDark, false);
    }
  } else if (expr === "angry") {
    for (const dir of [-1, 1]) {
      drawNormalEye(dir * eyeX, dir < 0 ? eyeHexL : eyeHexR);
      // 倒八字怒眉
      part.box(dir * (eyeX - 0.3), eyeY + 1.45, fz + 0.1, 1.1, 0.42, 0.28, hairDark, false);
      part.box(dir * (eyeX + 0.55), eyeY + 1.85, fz + 0.1, 1.0, 0.42, 0.28, hairDark, false);
    }
  } else {
    drawNormalEye(-eyeX, eyeHexL);
    drawNormalEye(eyeX, eyeHexR);
  }

  // 腮红
  if (app.features.blush || expr === "shy" || expr === "happy" || expr === "derpy") {
    const blushColor = expr === "shy" ? 0xff7b93 : 0xffa0ad;
    const bw = expr === "shy" ? 1.85 : 1.45;
    part.box(-eyeX - 0.75, eyeY - 1.45, fz, bw, 0.75, 0.24, blushColor, false);
    part.box(eyeX + 0.75, eyeY - 1.45, fz, bw, 0.75, 0.24, blushColor, false);
  }

  // 嘴巴（独立于表情，支持 5 种嘴型自由切换）
  const mouthY = hh * 0.19;
  const mouthStyle = app.features.mouthStyle ?? "smile";
  if (expr === "derpy" || (expr === "neutral" && mouthStyle === "cat")) {
    // 精细 5 点微像素猫猫嘴 ω（左右上翘 -> 左右下弧 -> 中间上尖，清晰呈现 W/ω 轮廓！）
    const mc = 0xb55362;
    part.box(-0.92, mouthY + 0.16, fz, 0.36, 0.30, 0.24, mc, false);
    part.box(-0.48, mouthY - 0.14, fz, 0.44, 0.30, 0.24, mc, false);
    part.box(0.0, mouthY + 0.12, fz, 0.38, 0.32, 0.24, mc, false);
    part.box(0.48, mouthY - 0.14, fz, 0.44, 0.30, 0.24, mc, false);
    part.box(0.92, mouthY + 0.16, fz, 0.36, 0.30, 0.24, mc, false);
  } else if (mouthStyle === "big_smile") {
    // 爽朗开怀大笑（横向舒展的上扬弯月笑弧 + 精致露齿高光，告别呆滞方块嘴）
    const lip = 0x9e4e58;
    // 上扬的左右嘴角与柔和下弧
    part.box(0, mouthY - 0.14, fz, 1.55, 0.28, 0.26, lip, false);
    part.box(-0.92, mouthY + 0.08, fz, 0.44, 0.34, 0.26, lip, false);
    part.box(0.92, mouthY + 0.08, fz, 0.44, 0.34, 0.26, lip, false);
    part.box(-1.14, mouthY + 0.24, fz, 0.34, 0.26, 0.26, lip, false);
    part.box(1.14, mouthY + 0.24, fz, 0.34, 0.26, 0.26, lip, false);
    // 扁宽爽朗露齿笑弧（克制高度，阳光自然）
    part.box(0, mouthY + 0.06, fz + 0.03, 1.48, 0.30, 0.24, 0xfffaf7, false);
  } else if (expr === "happy" || mouthStyle === "open") {
    part.box(0, mouthY, fz, 1.65, 1.0, 0.26, 0xd85a6a, false);
    part.box(0, mouthY + 0.32, fz + 0.04, 1.35, 0.32, 0.24, 0xfff5f5, false);
  } else if (expr === "angry" || expr === "sad") {
    part.box(0, mouthY + 0.15, fz, 1.25, 0.4, 0.26, 0x6b3a3a, false);
    part.box(-0.62, mouthY - 0.15, fz, 0.42, 0.35, 0.26, 0x6b3a3a, false);
    part.box(0.62, mouthY - 0.15, fz, 0.42, 0.35, 0.26, 0x6b3a3a, false);
  } else if (expr === "question") {
    part.box(0, mouthY, fz, 0.85, 0.85, 0.26, 0xc85d6d, false);
  } else if (mouthStyle === "line") {
    // 淡定一字嘴
    part.box(0, mouthY, fz, 1.45, 0.36, 0.26, 0x9e525c, false);
  } else if (mouthStyle === "small") {
    // 乖巧樱桃小嘴
    part.box(0, mouthY, fz, 0.82, 0.44, 0.26, 0xd66b78, false);
  } else if (mouthStyle === "smirk") {
    // 自信单边微扬嘴角（艺术家专属微邪魅艺术笑）
    part.box(-0.15, mouthY - 0.05, fz, 1.15, 0.34, 0.26, 0x9c4c52, false);
    part.box(0.62, mouthY + 0.14, fz, 0.52, 0.32, 0.26, 0x9c4c52, false);
  } else {
    // 默认甜美微笑（微微上扬的精致小笑嘴）
    part.box(0, mouthY - 0.05, fz, 1.25, 0.38, 0.26, 0xc8626e, false);
    part.box(-0.68, mouthY + 0.12, fz, 0.38, 0.32, 0.26, 0xc8626e, false);
    part.box(0.68, mouthY + 0.12, fz, 0.38, 0.32, 0.26, 0xc8626e, false);
  }

  // 3. 3D 立体发型（hairStyle === "none" 时为光头纯素体！）
  const hairStyle = app.outfit.hairStyle ?? "bob";
  const topY = hh + 0.45;

  const headPart = part;
  if (hairStyle !== "none") {
    const part = fittedHair(headPart,app,hw,hh);
    if (["short","bob","long","twintails","spiky","whale_short",
         "art_long","dragon_long","noble_long","wild_spiky","guofeng_long"].includes(hairStyle)) {
      everydayHair(part, app, hw, hh, hair);
    }
  }

  // 4. 头饰 / 帽子 + 面部配饰（眼镜 / 创可贴）
  const headMetrics = { hw, hh, hd, topY, eyeY, eyeX, fz };
  addHeadwearAndFaceAcc(part, app, headMetrics);

  const group = part.toGroup(style,maxDrop);

  // 独立倾斜头饰（如俏皮斜戴在左耳上的迷你魔术小礼帽！）
  const tiltedHat = buildTiltedHeadwear(app, headMetrics, style);
  if (tiltedHat) {
    group.add(tiltedHat);
  }
  return group;
}

/**
 * 构建独立上眼睑眨眼层（挂在 headMesh 上，平时隐藏，眨眼时沿上眼眶自上而下自然闭合再弹开）
 * - 对 happy（弯弯笑眼）和 sleepy（闭眼横线）自动跳过，避免多余遮挡
 */
function buildEyelids(app: Appearance, style: VoxelStyleId): THREE.Group | null {
  if (app.expression === "happy" || app.expression === "sleepy") {
    return null;
  }
  const shape = FACE_SHAPES[app.faceShape] ?? FACE_SHAPES.chibi;
  const hw = 10.0 * shape.widthScale;
  const hh = 9.6 * shape.heightScale;
  const hd = 9.0;
  const fz = hd * 0.5 + 0.30;
  const eyeY = hh * 0.44;
  const eyeX = hw * 0.23;
  const topPivotY = eyeY + 1.38;
  const lidH = 2.75;

  const skin = hexFromCss(app.skin, 0xfde3cf);
  const lidSkin = shadeHex(skin, 0.96);
  const part = new OutlinedVoxelPart(0.2);

  for (const dir of [-1, 1]) {
    const cx = dir * eyeX;
    // 肤色上眼睑遮盖片（枢轴位于 y=0，向下延伸 -lidH）
    part.box(cx, -lidH * 0.5, fz, 2.75, lidH, 0.24, lidSkin, false);
    // 闭合时的柔和睫毛横线
    part.box(cx, -lidH + 0.22, fz + 0.06, 2.55, 0.38, 0.20, 0x2c2030, false);
  }

  const eyelidGroup = part.toGroup(style);
  eyelidGroup.position.set(0, topPivotY, 0);
  eyelidGroup.scale.set(1, 0.001, 1);
  eyelidGroup.visible = false;
  return eyelidGroup;
}

// ============================================================
// 躯干构建（三段式体素素体：肩胸 -> 收腰 -> 柔和胯部 + 内衣/泳衣贴身层）
// ============================================================

function buildTorso(
  app: Appearance,
  longBack: boolean,
  spec: ProportionSpec,
  style: VoxelStyleId,
): THREE.Group {
  const part = new OutlinedVoxelPart(0.40);
  const skin = hexFromCss(app.skin, 0xfde3cf);
  const skinNeck = shadeHex(skin, 0.95);
  const inner: InnerwearId = app.outfit.innerwear ?? "none";
  const innerCol = hexFromCss(app.outfit.innerColor, 0xf3f5f8);
  const innerTrim = shadeHex(innerCol, 0.86);

  const w = spec.torsoW;
  const h = spec.torsoH;
  const d = spec.torsoD;

  // 1. 纯素体三段式躯干（避免生硬柱子，呈现舒展好看的 3 头身人体剪影）
  // 脖子
  part.box(0, h + spec.neckH * 0.45, 0, 2.4, spec.neckH + 0.55, 2.3, skinNeck);
  // 上胸与肩线（y = 0.56h ~ 1.0h）
  part.box(0, h * 0.78, 0, w, h * 0.44, d, skin);
  // 收腰中段（y = 0.28h ~ 0.56h，略微收窄增加修长感）
  const waistW = w * 0.88;
  const waistD = d * 0.90;
  part.box(0, h * 0.42, 0, waistW, h * 0.30, waistD, skin);
  // 柔和胯部/骨盆（y = 0 ~ 0.28h，顺滑衔接双腿）
  const hipW = w * 0.97;
  const hipD = d * 0.96;
  part.box(0, h * 0.14, 0, hipW, h * 0.30, hipD, skin);

  // 2. 内衣 / 泳衣贴身层（严格采用 LAYER_PAD.INNER = 0.26，零穿模）
  const pad = LAYER_PAD.INNER;

  if (inner === "male_trunks") {
    // 男款单件：平角内裤 / 泳裤（仅下身单件，上身保持干净素体）
    const bandCol = shadeHex(innerCol, 0.76);
    part.box(0, h * 0.14, 0, hipW + pad, h * 0.30, hipD + pad, innerCol);
    // 松紧腰带饰边
    part.box(0, h * 0.29, 0, waistW + pad * 1.15, h * 0.08, waistD + pad * 1.15, bandCol);
  } else if (inner === "female_set") {
    // 女款配套两件（默认绑定在同一个 innerwear 槽位：上身小抹胸/运动内衣 + 下身配套短裤）
    // 上件：贴身胸衣 + 双肩带
    part.box(0, h * 0.72, 0, w + pad, h * 0.24, d + pad, innerCol);
    part.box(0, h * 0.60, 0, w + pad * 1.05, h * 0.06, d + pad * 1.05, innerTrim);
    // 前后细肩带
    const strapX = w * 0.30;
    part.box(-strapX, h * 0.90, d * 0.5 + pad * 0.45, 0.85, h * 0.22, 0.26, innerCol, false);
    part.box(strapX, h * 0.90, d * 0.5 + pad * 0.45, 0.85, h * 0.22, 0.26, innerCol, false);
    part.box(-strapX, h * 0.90, -d * 0.5 - pad * 0.45, 0.85, h * 0.22, 0.26, innerCol, false);
    part.box(strapX, h * 0.90, -d * 0.5 - pad * 0.45, 0.85, h * 0.22, 0.26, innerCol, false);
    // 肩顶连接
    part.box(-strapX, h + 0.08, 0, 0.88, 0.24, d + pad * 0.8, innerCol, false);
    part.box(strapX, h + 0.08, 0, 0.88, 0.24, d + pad * 0.8, innerCol, false);

    // 下件：配套低腰小短裤/泳裤
    part.box(0, h * 0.13, 0, hipW + pad, h * 0.27, hipD + pad, innerCol);
    part.box(0, h * 0.27, 0, hipW + pad * 1.05, h * 0.055, hipD + pad * 1.05, innerTrim);
  } else if (inner === "swim_onepiece") {
    // 连体泳衣（顺滑贴合上胸、收腰与胯部 + 白色滚边肩带）
    const trimWhite = 0xfafcff;
    part.box(0, h * 0.72, 0, w + pad, h * 0.28, d + pad, innerCol);
    part.box(0, h * 0.42, 0, waistW + pad, h * 0.32, waistD + pad, innerCol);
    part.box(0, h * 0.14, 0, hipW + pad, h * 0.30, hipD + pad, innerCol);
    // 领口白滚边 + 双肩带
    part.box(0, h * 0.85, d * 0.5 + pad * 0.46, w * 0.72, 0.45, 0.24, trimWhite, false);
    const strapX = w * 0.30;
    part.box(-strapX, h * 0.91, d * 0.5 + pad * 0.45, 0.9, h * 0.20, 0.26, innerCol, false);
    part.box(strapX, h * 0.91, d * 0.5 + pad * 0.45, 0.9, h * 0.20, 0.26, innerCol, false);
    part.box(-strapX, h * 0.91, -d * 0.5 - pad * 0.45, 0.9, h * 0.20, 0.26, innerCol, false);
    part.box(strapX, h * 0.91, -d * 0.5 - pad * 0.45, 0.9, h * 0.20, 0.26, innerCol, false);
    part.box(-strapX, h + 0.08, 0, 0.92, 0.24, d + pad * 0.8, innerCol, false);
    part.box(strapX, h + 0.08, 0, 0.92, 0.24, d + pad * 0.8, innerCol, false);
  } else if (inner === "sport_set") {
    // 运动背心套装（宽肩带运动背心 + 撞色白边运动短裤）
    const trimWhite = 0xfafcff;
    part.box(0, h * 0.72, 0, w + pad, h * 0.30, d + pad, innerCol);
    part.box(0, h * 0.56, 0, w + pad * 1.08, 0.45, d + pad * 1.08, trimWhite);
    const strapX = w * 0.32;
    part.box(-strapX, h * 0.92, 0, 1.35, h * 0.20, d + pad * 0.9, innerCol);
    part.box(strapX, h * 0.92, 0, 1.35, h * 0.20, d + pad * 0.9, innerCol);
    // 下身运动短裤 + 侧边白条
    part.box(0, h * 0.14, 0, hipW + pad, h * 0.30, hipD + pad, innerCol);
    part.box(0, h * 0.28, 0, waistW + pad * 1.12, 0.48, waistD + pad * 1.12, trimWhite);
  } else if (inner === "briefs") {
    // 男款修身三角内裤（高腰收胯三角剪裁 + 撞色松紧腰边）
    const bandCol = shadeHex(innerCol, 0.78);
    part.box(0, h * 0.24, 0, waistW + pad * 1.12, 0.62, waistD + pad * 1.12, bandCol);
    part.box(0, h * 0.16, 0, hipW * 0.88 + pad, h * 0.18, hipD + pad, innerCol);
    part.box(0, h * 0.06, 0, hipW * 0.46 + pad, h * 0.16, hipD + pad * 0.9, innerCol);
  } else if (inner === "bikini" || inner === "bikini_f") {
    // 女款挂脖系带比基尼（双片轻巧胸衣 + 细系带低腰三角泳裤）
    const tieCol = shadeHex(innerCol, 0.80);
    part.box(-w * 0.22, h * 0.72, d * 0.5 + pad * 0.38, w * 0.38, h * 0.20, 0.42, innerCol);
    part.box(w * 0.22, h * 0.72, d * 0.5 + pad * 0.38, w * 0.38, h * 0.20, 0.42, innerCol);
    part.box(0, h * 0.70, 0, w + pad, 0.42, d + pad, tieCol);
    part.box(-w * 0.18, h * 0.92, d * 0.44, 0.42, h * 0.22, 0.30, tieCol, false);
    part.box(w * 0.18, h * 0.92, d * 0.44, 0.42, h * 0.22, 0.30, tieCol, false);
    // 低腰系带三角泳裤
    part.box(0, h * 0.20, 0, hipW + pad * 1.06, 0.38, hipD + pad * 1.06, tieCol);
    part.box(0, h * 0.13, 0, hipW * 0.76 + pad, h * 0.16, hipD + pad, innerCol);
    part.box(0, h * 0.05, 0, hipW * 0.42 + pad, h * 0.14, hipD + pad * 0.9, innerCol);
  } else if (inner === "bikini_m") {
    // 男款低腰系带比基尼泳裤（纯下身低腰三角 + 两侧系带绳结）
    const tieCol = shadeHex(innerCol, 0.78);
    part.box(0, h * 0.20, 0, hipW + pad * 1.08, 0.42, hipD + pad * 1.08, tieCol);
    part.box(-hipW * 0.5 - pad * 0.5, h * 0.16, 0.35, 0.32, 0.95, 0.32, tieCol, false);
    part.box(hipW * 0.5 + pad * 0.5, h * 0.16, 0.35, 0.32, 0.95, 0.32, tieCol, false);
    part.box(0, h * 0.13, 0, hipW * 0.80 + pad, h * 0.16, hipD + pad, innerCol);
    part.box(0, h * 0.05, 0, hipW * 0.46 + pad, h * 0.14, hipD + pad * 0.9, innerCol);
  }

  // 3. 外衣（上衣 / 下装腰胯）+ 颈/背/腰三区配饰
  addTorsoWardrobe(part, app, { w, h, d, waistW, waistD, hipW, hipD }, longBack, spec.legH * app.stretch.legLength / app.stretch.height);

  return part.toGroup(style,(spec.legH*app.stretch.legLength-.65)/app.stretch.height);
}

// ============================================================
// 手臂构建（纯素体：圆润肩头 + 上臂 -> 略收前臂与小手 + 袖子 + 手腕配饰）
// ============================================================

function buildArm(
  app: Appearance,
  spec: ProportionSpec,
  style: VoxelStyleId,
  side: "left" | "right",
): THREE.Group {
  const part = new OutlinedVoxelPart(0.36);
  const skin = hexFromCss(app.skin, 0xfde3cf);
  const handSkin = shadeHex(skin, 0.97);

  const w = spec.armW;
  const h = spec.armH;
  const d = spec.armD;

  // 上臂（y = 0 ~ -0.52h）
  part.box(0, -h * 0.26, 0, w, h * 0.52, d, skin);
  // 前臂微收（y = -0.52h ~ -0.86h）
  part.box(0, -h * 0.69, 0, w * 0.90, h * 0.34, d * 0.90, skin);
  // 可爱小手（y = -0.86h ~ -1.0h）
  part.box(0, -h * 0.93, 0.1, w * 0.86, h * 0.15, d * 0.92, handSkin);

  // 袖子层 + 左手腕/手持配饰
  addArmWardrobe(part, app, { w, h, d }, side);

  return part.toGroup(style);
}

// ============================================================
// 腿部构建（纯素体：大腿 -> 微收小腿 + 可爱光脚 + 内衣/泳裤裤腿边）
// ============================================================

function buildLeg(
  outer: -1 | 1,
  app: Appearance,
  spec: ProportionSpec,
  style: VoxelStyleId,
): THREE.Group {
  const part = new OutlinedVoxelPart(0.36);
  const skin = hexFromCss(app.skin, 0xfde3cf);
  const footSkin = shadeHex(skin, 0.96);
  const inner: InnerwearId = app.outfit.innerwear ?? "none";
  const innerCol = hexFromCss(app.outfit.innerColor, 0xf3f5f8);

  const w = spec.legW;
  const h = spec.legH;
  const d = spec.legD;

  // 1. 纯素体腿（大腿略丰润 -> 小腿纤细 -> 光脚脚掌严丝合缝踩地 y = -h）
  const thighH = h * 0.48;
  const calfH = h * 0.41;
  const footH = h * 0.11;

  part.box(0, -thighH * 0.5, 0, w, thighH, d, skin);
  part.box(0, -thighH - calfH * 0.5, 0, w * 0.88, calfH, d * 0.88, skin);
  part.box(0, -h + footH * 0.5, 0.34, w * 0.92, footH, d * 1.15, footSkin);

  // 2. 内衣 / 泳裤大腿上缘贴身包边
  const pad = LAYER_PAD.INNER;
  if (inner === "male_trunks") {
    // 男款平角裤腿（盖住大腿上段 ~28%）
    const trunkLegH = h * 0.28;
    part.box(0, -trunkLegH * 0.5, 0, w + pad, trunkLegH, d + pad, innerCol);
  } else if (inner === "female_set" || inner === "swim_onepiece") {
    // 女款短裤/泳衣腿口短包边（盖住大腿根 ~14%）
    const hemH = h * 0.14;
    part.box(0, -hemH * 0.5, 0, w + pad, hemH, d + pad, innerCol);
  }

  // 3. 下装裤腿 + 鞋子层
  addLegWardrobe(part, app, { w, h, d }, outer);

  return part.toGroup(style);
}

// ============================================================
// 组装完整 3D 体素人偶（带 BodyStretch 实时同步缩放）
// ============================================================

export function createVoxelHumanRig(app: Appearance): VoxelHumanRig {
  return buildDressedRig(reflected(app),createBaseHumanRig);
}

/** Unadorned rig, also used by the atelier's original-model comparison. */
export function createBaseHumanRig(app: Appearance, longBack = ["long","art_long","noble_long","guofeng_long","dragon_long"].includes(app.outfit.hairStyle??"")): VoxelHumanRig {
  const propId: ProportionId = app.proportion ?? "ratio3";
  const style: VoxelStyleId = app.voxelStyle ?? "outline";
  const spec = PROPORTIONS[propId] ?? PROPORTIONS.ratio3;
  const st = app.stretch;

  const root = new THREE.Group();
  root.name = "voxel-human-rig";

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // 实际缩放后尺寸
  const legH = spec.legH * st.legLength;
  const torsoH = spec.torsoH * st.height;
  const neckH = spec.neckH * st.height;
  const headH = spec.headH * st.headSize;
  const totalHeightVoxels = legH + torsoH + neckH + headH;

  // 1. 躯干组（位于胯部高度 y = legH）
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, legH, 0);
  const torsoMesh = buildTorso(app, longBack, spec, style);
  torsoMesh.scale.set(st.shoulder, st.height, (st.waist + st.hip) * 0.5);
  torsoGroup.add(torsoMesh);
  bodyPivot.add(torsoGroup);

  const ambientFx: VoxelAmbientFx = {};
  let hasAmbientFx = false;

  // 克莱儿外置机械臂独立可动枢轴（挂在 torsoMesh 下共享躯干比例与定位）
  const mechArms = buildNpcClaireMechArms(
    app,
    {
      w: spec.torsoW,
      h: spec.torsoH,
      d: spec.torsoD,
      waistW: spec.torsoW * 0.88,
      waistD: spec.torsoD * 0.90,
      hipW: spec.torsoW * 0.97,
      hipD: spec.torsoD * 0.96,
    },
    style,
  );
  if (mechArms) {
    torsoMesh.add(mechArms.leftArmPivot);
    torsoMesh.add(mechArms.rightArmPivot);
    ambientFx.mechArms = mechArms;
    hasAmbientFx = true;
  }

  // 2. 头部组（挂在躯干顶部）
  const headGroup = new THREE.Group();
  headGroup.position.set(0, torsoH + neckH, 0);
  const headMesh = buildHead(app, style,(legH+torsoH+neckH-1)/st.headSize);
  headMesh.scale.setScalar(st.headSize);
  const eyelidGroup = buildEyelids(app, style);
  if (eyelidGroup) {
    headMesh.add(eyelidGroup);
  }
  headGroup.add(headMesh);
  torsoGroup.add(headGroup);

  // 3. 左右臂（挂在躯干双肩处，略微外放留出舒展空间）
  const shoulderX =
    (spec.torsoW * st.shoulder) * 0.5 + (spec.armW * st.armThick) * 0.58 + 0.25;
  const shoulderY = torsoH - 0.9 * st.height;

  const armLGroup = new THREE.Group();
  armLGroup.position.set(-shoulderX, shoulderY, 0);
  const armLMesh = buildArm(app, spec, style, "left");
  armLMesh.scale.set(st.armThick, st.armLength, st.armThick);
  armLGroup.add(armLMesh);
  torsoGroup.add(armLGroup);

  // 左手手持配饰独立挂点（位于手掌前端，每帧反向抵消 armL 旋转保持绝对竖直！）
  const leftPropAnchor = new THREE.Group();
  leftPropAnchor.position.set(0, -spec.armH * st.armLength * 0.90, 0.95);
  const leftProp = buildLeftHandProp(app, style);
  if (leftProp) {
    leftPropAnchor.add(leftProp);
  }
  armLGroup.add(leftPropAnchor);

  // 老怀特等手持铜灯（lantern）：傍晚/夜晚自动亮起暖橙灯芯、光晕球与真实点光源
  if (slotHas(app.outfit.handAcc, "lantern")) {
    const {y:ly,z:lz} = lampCenter;
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.82, 1.96), coreMat);
    coreMesh.position.set(0, ly, lz);
    coreMesh.visible = false;
    leftPropAnchor.add(coreMesh);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xff9b35,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloMesh = new THREE.Mesh(new THREE.SphereGeometry(2.35, 10, 8), haloMat);
    haloMesh.position.set(0, ly, lz);
    haloMesh.visible = false;
    leftPropAnchor.add(haloMesh);

    const light = new THREE.PointLight(0xffa442, 0, 5.4, 1.8);
    light.position.set(0, ly, lz);
    leftPropAnchor.add(light);

    ambientFx.lantern = { coreMesh, coreMat, haloMesh, haloMat, light };
    hasAmbientFx = true;
  }

  // 瓦特咖啡杯 / 温蒂花草茶 / 奥古斯咖啡杯：杯口上方缓缓上升的轻柔体素热气粒子
  const steamCupPos = slotHas(app.outfit.handAcc, "npc_watt_coffee")
    ? { x: 0, y: 1.38, z: 1.40 }
    : slotHas(app.outfit.handAcc, "npc_herbal_tea")
      ? { x: 0, y: 1.18, z: 1.42 }
      : slotHas(app.outfit.handAcc, "npc_porcelain_coffee")
        ? { x: 0, y: 1.18, z: 1.45 }
        : null;
  if (steamCupPos) {
    const steamGeom = new THREE.BoxGeometry(0.46, 0.46, 0.46);
    const steamParticles: NonNullable<VoxelAmbientFx["steam"]> = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfffaf2,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(steamGeom, mat);
      const baseX = steamCupPos.x + (i % 2 === 0 ? -0.22 : 0.22);
      const baseZ = steamCupPos.z + (i < 2 ? -0.16 : 0.16);
      mesh.position.set(baseX, steamCupPos.y + 0.4, baseZ);
      leftPropAnchor.add(mesh);
      steamParticles.push({
        mesh,
        mat,
        baseX,
        baseY: steamCupPos.y,
        baseZ,
        phase: i * 0.25,
        speed: 0.36 + (i % 2) * 0.06,
        driftX: (i % 2 === 0 ? -1 : 1) * 0.32,
        driftZ: (i < 2 ? -1 : 1) * 0.22,
      });
    }
    ambientFx.steam = steamParticles;
    hasAmbientFx = true;
  }

  const armRGroup = new THREE.Group();
  armRGroup.position.set(shoulderX, shoulderY, 0);
  const armRMesh = buildArm(app, spec, style, "right");
  armRMesh.scale.set(st.armThick, st.armLength, st.armThick);
  armRGroup.add(armRMesh);
  torsoGroup.add(armRGroup);

  // 右手工具挂点
  const toolAnchor = new THREE.Group();
  toolAnchor.position.set(0, -spec.armH * st.armLength + 0.6, 0.8);
  armRGroup.add(toolAnchor);

  // 4. 左右腿（挂在胯部 y = legH）
  const hipX = (spec.legW * st.legThick * 0.5 + spec.legGap * 0.5) * st.hip;

  const legLGroup = new THREE.Group();
  legLGroup.position.set(-hipX, legH, 0);
  const legLMesh = buildLeg(-1, app, spec, style);
  legLMesh.scale.set(st.legThick, st.legLength, st.legThick);
  legLGroup.add(legLMesh);
  bodyPivot.add(legLGroup);

  const legRGroup = new THREE.Group();
  legRGroup.position.set(hipX, legH, 0);
  const legRMesh = buildLeg(1, app, spec, style);
  legRMesh.scale.set(st.legThick, st.legLength, st.legThick);
  legRGroup.add(legRMesh);
  bodyPivot.add(legRGroup);

  // 5. 头顶情绪图标挂点
  const emotionAnchor = new THREE.Group();
  emotionAnchor.position.set(0, headH + 2.8, 0);
  headGroup.add(emotionAnchor);

  return {
    root,
    bodyPivot,
    headGroup,
    eyelidGroup,
    torsoGroup,
    armLGroup,
    armRGroup,
    legLGroup,
    legRGroup,
    leftPropAnchor,
    toolAnchor,
    emotionAnchor,
    totalHeightVoxels,
    hipY: legH,
    tailKind: (["whale","fox","cat","dragon"] as const).find(kind =>
      slotHas(app.outfit.tailAcc,kind+"_tail") || slotHas(app.outfit.waistAcc,kind+"_tail")),
    longSkirt: app.outfit.top === "white_gown",
    ambientFx: hasAmbientFx ? ambientFx : undefined,
  };
}

/**
 * 每帧更新角色专属微动态细节（铜灯夜亮、热饮上升蒸汽、克莱儿外置机械臂待机呼吸）
 * - 主世界传入 AtmosphereSystem.nightGlow（0=白天关闭，0~1=黄昏至夜晚渐亮）
 * - 3D 展示厅可传入固定暖光值以便直接检视铜灯点亮状态
 */
export function updateVoxelHumanAmbientFx(
  rig: VoxelHumanRig,
  elapsedSec: number,
  nightGlow = 0,
): void {
  const fx = rig.ambientFx;
  if (!fx) return;

  // 1. 老怀特手提铜灯：傍晚/夜晚自动亮起暖橙微光并伴随细微烛火摇曳
  if (fx.lantern) {
    const glow = Math.max(0, Math.min(1, nightGlow));
    if (glow > 0.03) {
      const flicker =
        0.90 + Math.sin(elapsedSec * 7.3) * 0.06 + Math.sin(elapsedSec * 13.7) * 0.04;
      fx.lantern.coreMesh.visible = true;
      fx.lantern.haloMesh.visible = true;
      fx.lantern.coreMat.opacity = 0.72 * glow * flicker;
      fx.lantern.haloMat.opacity = 0.26 * glow * flicker;
      fx.lantern.haloMesh.scale.setScalar(0.88 + glow * 0.24 + Math.sin(elapsedSec * 5.2) * 0.045);
      fx.lantern.light.intensity = 1.65 * glow * flicker;
    } else {
      fx.lantern.coreMesh.visible = false;
      fx.lantern.haloMesh.visible = false;
      fx.lantern.light.intensity = 0;
    }
  }

  // 2. 热饮杯口轻柔上升蒸汽（体素小云朵淡入上升飘散）
  if (fx.steam) {
    for (let i = 0; i < fx.steam.length; i++) {
      const p = fx.steam[i]!;
      const u = (elapsedSec * p.speed + p.phase) % 1;
      const env = Math.sin(u * Math.PI);
      p.mesh.position.set(
        p.baseX + Math.sin(u * Math.PI * 2 + p.phase * 6.28) * 0.36 + p.driftX * u,
        p.baseY + 0.32 + u * 3.35,
        p.baseZ + p.driftZ * u,
      );
      const s = 0.52 + env * 0.72;
      p.mesh.scale.setScalar(s);
      p.mesh.rotation.y = elapsedSec * 0.7 + p.phase * 6.28;
      p.mat.opacity = env * 0.44;
    }
  }

  // 3. 克莱儿温室形态外置机械臂：待机轻微呼吸起伏与微幅摆动
  if (fx.mechArms) {
    const rWave = Math.sin(elapsedSec * 1.65);
    const lWave = Math.sin(elapsedSec * 1.65 + 1.05);
    // 右机械臂稳托白百合花盆：柔和垂直微浮 + 极轻外摆
    fx.mechArms.rightArmPivot.position.y = fx.mechArms.rightBaseY + rWave * 0.22;
    fx.mechArms.rightArmPivot.rotation.z = rWave * 0.032;
    fx.mechArms.rightArmPivot.rotation.x = Math.sin(elapsedSec * 1.1) * 0.018;
    // 左机械臂三爪夹具：错拍微呼吸与轻微巡检摆动
    fx.mechArms.leftArmPivot.position.y = fx.mechArms.leftBaseY + lWave * 0.24;
    fx.mechArms.leftArmPivot.rotation.z = lWave * 0.042;
    fx.mechArms.leftArmPivot.rotation.x = Math.sin(elapsedSec * 1.2 + 0.5) * 0.032;
  }
}

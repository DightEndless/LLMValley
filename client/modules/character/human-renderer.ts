// ============================================================
// 真·Spine 风格 6 部件骨骼装配渲染器（HumanRenderer）
//
// 使用切分好的 12 张透明底独立部件 PNG：
//   assets/characters/parts/{front,back}/{head,torso,armFar,armNear,legFar,legNear}.png
//
// 核心能力：
// 1. 真实关节锚点拼装（颈、左/右肩、左/右胯），走路真迈腿摆臂、干活真挥臂；
// 2. 各部位独立 BodyStretch 拉伸（头/肩/腰/胯/臂长粗/腿长粗/身高），关节永不脱节；
// 3. 肤色 multiply 实时染色，保留细腻深棕线稿与赛璐璐暗部阴影；
// 4. 脸型轮廓（faceShape）与五官（features）彻底解绑；
// 5. 预留每部件换装槽位贴图，衣服按同一关节矩阵同步旋转与拉伸。
// ============================================================

import type {
  Appearance,
  Facing4,
  FacingArt,
  SlotId,
  FaceShapeDef,
} from "./skeleton.ts";
import {
  FACE_SHAPES,
  facingMirrored,
  facingToArt,
} from "./skeleton.ts";

type BasePartName = "head" | "torso" | "armFar" | "armNear" | "legFar" | "legNear";

const PART_NAMES: BasePartName[] = [
  "head",
  "torso",
  "armFar",
  "armNear",
  "legFar",
  "legNear",
];

/** 对单个透明底部件 PNG 做肤色 multiply 染色（缓存到离屏 Canvas） */
function makeTintedCanvas(img: HTMLImageElement, skinHex: string): HTMLCanvasElement {
  const w = img.naturalWidth || 128;
  const h = img.naturalHeight || 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;

  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(img, 0, 0, w, h);

  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(img, 0, 0, w, h);

  ctx.globalCompositeOperation = "source-over";
  return c;
}

export class HumanRenderer {
  private rawParts = new Map<string, HTMLImageElement>();
  private tintedParts = new Map<string, HTMLCanvasElement>();
  private cachedSkin = "";
  private slotImages = new Map<string, HTMLImageElement>();
  private onAssetReady?: () => void;

  constructor(onAssetReady?: () => void) {
    this.onAssetReady = onAssetReady;
    for (const art of ["front", "back"] as FacingArt[]) {
      for (const part of PART_NAMES) {
        this.loadPart(art, part, `/assets/characters/parts/${art}/${part}.png`);
      }
    }
  }

  private loadPart(art: FacingArt, part: BasePartName, url: string): void {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      this.rawParts.set(`${art}:${part}`, img);
      this.tintedParts.delete(`${art}:${part}`);
      this.onAssetReady?.();
    };
    img.src = url;
  }

  /** 注册外部换装部件贴图（用于 GPT 整图换装切分后的 PNG） */
  registerOutfitImage(slot: SlotId, art: FacingArt, url: string): void {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      this.slotImages.set(`${slot}:${art}`, img);
      this.onAssetReady?.();
    };
    img.src = url;
  }

  private getPartCanvas(art: FacingArt, part: BasePartName, skinHex: string): HTMLCanvasElement | null {
    if (this.cachedSkin !== skinHex) {
      this.tintedParts.clear();
      this.cachedSkin = skinHex;
    }
    const key = `${art}:${part}`;
    const cached = this.tintedParts.get(key);
    if (cached) return cached;

    const raw = this.rawParts.get(key);
    if (!raw) return null;
    const tinted = makeTintedCanvas(raw, skinHex);
    this.tintedParts.set(key, tinted);
    return tinted;
  }

  /**
   * 在 256×256 画布上按真实关节树拼装 6 部件（脚底对齐 y = 244，完全直立）
   */
  draw(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    appearance: Appearance,
    facing: Facing4,
    opts: { moving: boolean; activity: string; t: number },
  ): void {
    ctx.clearRect(0, 0, w, h);

    const art = facingToArt(facing);
    const isBack = art === "back";
    const mirror = facingMirrored(facing);
    const st = appearance.stretch;
    const skin = appearance.skin || "#fff0e6";
    const faceShape: FaceShapeDef = FACE_SHAPES[appearance.faceShape] ?? FACE_SHAPES.chibi;

    const headC = this.getPartCanvas(art, "head", skin);
    const torsoC = this.getPartCanvas(art, "torso", skin);
    const armFarC = this.getPartCanvas(art, "armFar", skin);
    const armNearC = this.getPartCanvas(art, "armNear", skin);
    const legFarC = this.getPartCanvas(art, "legFar", skin);
    const legNearC = this.getPartCanvas(art, "legNear", skin);
    if (!headC || !torsoC || !armFarC || !armNearC || !legFarC || !legNearC) return;

    // ---------- 1. 关节动画角度（走路真迈腿摆臂 / 干活真挥臂 / 待机呼吸） ----------
    const t = opts.t;
    const isWorking =
      Boolean(opts.activity) &&
      opts.activity !== "空闲漫步" &&
      opts.activity !== "睡着" &&
      opts.activity !== "睡觉";

    const walkCycle = opts.moving ? t * 11 : 0;
    const bob = opts.moving
      ? Math.abs(Math.sin(walkCycle)) * 7
      : Math.sin(t * 2.4) * 2.0;

    const legNearRot = opts.moving ? Math.sin(walkCycle) * 0.34 : 0;
    const legFarRot = opts.moving ? -Math.sin(walkCycle) * 0.34 : 0;

    const armNearRot = opts.moving
      ? -Math.sin(walkCycle) * 0.36
      : isWorking
        ? -0.45 + Math.sin(t * 10) * 0.45
        : Math.sin(t * 2.2) * 0.04;
    const armFarRot = opts.moving
      ? Math.sin(walkCycle) * 0.32
      : isWorking
        ? -0.2 + Math.cos(t * 10) * 0.25
        : -Math.sin(t * 2.2) * 0.03;

    const headNod = opts.moving
      ? Math.sin(walkCycle * 2) * 0.025
      : Math.sin(t * 2.0) * 0.02;

    // ---------- 2. 精确按 2.4 头身 Q 版比例计算各部件尺寸与关节锚点 ----------
    const legH = 74 * st.legLength;
    const legNearW = legH * (legNearC.width / legNearC.height) * st.legThick;
    const legFarW = legH * (legFarC.width / legFarC.height) * st.legThick;

    const torsoH = 74;
    const torsoW = torsoH * (torsoC.width / torsoC.height) * ((st.shoulder + st.waist + st.hip) / 3);

    const armH = 68 * st.armLength;
    const armNearW = armH * (armNearC.width / armNearC.height) * st.armThick;
    const armFarW = armH * (armFarC.width / armFarC.height) * st.armThick;

    const headH = 102 * st.headSize * faceShape.heightScale;
    const headW = headH * (headC.width / headC.height) * faceShape.widthScale;

    // 自脚底 y=0 向上逐个算关节坐标（零叠算误差！）
    const hipY = -(legH * 0.84);
    const hipOffset = torsoW * 0.22 * st.hip;
    const torsoBottomY = hipY + 13;
    const shoulderY = torsoBottomY - torsoH * 0.72;
    const shoulderOffset = torsoW * 0.38 * st.shoulder;
    const neckY = torsoBottomY - torsoH * 0.94;

    ctx.save();
    ctx.translate(w * 0.5, h - 12 - bob);
    if (mirror) ctx.scale(-1, 1);
    ctx.scale(1, st.height);

    // 辅助函数：绕部件顶部圆头关节锚点旋转绘制
    const drawLimb = (
      img: HTMLCanvasElement,
      jx: number,
      jy: number,
      dw: number,
      dh: number,
      pivotRatioX: number,
      pivotRatioY: number,
      rot: number,
    ) => {
      ctx.save();
      ctx.translate(jx, jy);
      ctx.rotate(rot);
      ctx.drawImage(img, -dw * pivotRatioX, -dh * pivotRatioY, dw, dh);
      ctx.restore();
    };

    // ---------- 3. 按 3/4 正确前后层级（Z-Order）拼装 6 个独立部件 ----------

    // (1) 远侧手臂（在躯干后方）
    drawLimb(armFarC, shoulderOffset * 0.86, shoulderY, armFarW, armH, 0.5, 0.14, armFarRot);

    // (2) 远侧腿（含光脚，在躯干后方）
    drawLimb(legFarC, hipOffset * 0.95, hipY, legFarW, legH, 0.44, 0.16, legFarRot);

    // (3) 近侧腿（含光脚）
    drawLimb(legNearC, -hipOffset * 0.82, hipY + 1, legNearW, legH, 0.44, 0.16, legNearRot);

    // (4) 躯干
    ctx.drawImage(torsoC, -torsoW * 0.5, torsoBottomY - torsoH, torsoW, torsoH);

    // (5) 近侧手臂（在躯干前方，露出圆润肩头）
    drawLimb(armNearC, -shoulderOffset * 0.9, shoulderY + 1, armNearW, armH, 0.52, 0.15, armNearRot);

    // (6) 头部（按 faceShape & headSize 独立缩放 + 轻微点头呼吸）
    ctx.save();
    ctx.translate(0, neckY + 10);
    ctx.rotate(headNod);
    const headTopY = -headH * 0.92;
    ctx.drawImage(headC, -headW * 0.5, headTopY, headW, headH);

    // (7) 独立五官层（仅正面绘制，精准对齐 3/4 脸部，与脸型轮廓完全解绑）
    if (!isBack) {
      this.drawFacialFeatures(ctx, headTopY + headH * 0.56, headW, appearance);
    }
    ctx.restore();

    ctx.restore();
  }

  /** 独立五官层（眼型 / 瞳色 / 嘴型 / 腮红 / 表情） */
  private drawFacialFeatures(
    ctx: CanvasRenderingContext2D,
    eyeY: number,
    headW: number,
    appearance: Appearance,
  ): void {
    const f = appearance.features;
    const expr = appearance.expression;
    // 3/4 朝右下，双眼中心略偏右
    const lx = -headW * 0.04;
    const rx = headW * 0.25;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (f.blush || expr === "happy" || expr === "shy") {
      ctx.fillStyle = "rgba(244, 132, 138, 0.44)";
      ctx.beginPath();
      ctx.ellipse(lx - 8, eyeY + 11, 7.5, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(rx + 6, eyeY + 11, 6.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawEye = (ex: number, sx: number) => {
      ctx.save();
      ctx.translate(ex, eyeY);
      ctx.scale(sx, 1);
      if (expr === "happy") {
        ctx.strokeStyle = "#3b241c";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 2, 7, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else if (expr === "sleepy" || f.eyeStyle === "sleepy") {
        ctx.fillStyle = f.eyeColor;
        ctx.beginPath();
        ctx.ellipse(0, 2, 6, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#3b241c";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(-7.5, -1.5);
        ctx.lineTo(7.5, -1.5);
        ctx.stroke();
      } else if (f.eyeStyle === "dot") {
        ctx.fillStyle = f.eyeColor;
        ctx.beginPath();
        ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const eh = f.eyeStyle === "almond" ? 7.8 : 9.6;
        const ew = f.eyeStyle === "almond" ? 7.2 : 6.4;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, 0, ew, eh, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = f.eyeColor;
        ctx.beginPath();
        ctx.ellipse(0.6, 1, ew * 0.78, eh * 0.82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-1.8, -3.2, 2.5, 0, Math.PI * 2);
        ctx.arc(2.2, 3.0, 1.2, 0, Math.PI * 2);
        ctx.fill();
        if (f.eyeStyle === "starry") {
          ctx.fillStyle = "#ffe680";
          ctx.beginPath();
          ctx.arc(0.5, 2.2, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = "#2b1914";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 1, ew + 0.8, Math.PI * 1.12, Math.PI * 1.9);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawEye(lx, 1.0);
    drawEye(rx, 0.86);

    // 嘴巴
    const mx = (lx + rx) * 0.5 + 1;
    const my = eyeY + 17;
    ctx.strokeStyle = "#5c362c";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    if (expr === "angry" || expr === "sad") {
      ctx.arc(mx, my + 4.5, 4.5, Math.PI * 1.15, Math.PI * 1.85);
    } else if (f.mouthStyle === "open" || expr === "happy") {
      ctx.fillStyle = "#e87a7a";
      ctx.arc(mx, my - 1, 5, 0, Math.PI);
      ctx.fill();
    } else if (f.mouthStyle === "cat") {
      ctx.moveTo(mx - 5.5, my);
      ctx.quadraticCurveTo(mx - 2.5, my + 3.5, mx, my);
      ctx.quadraticCurveTo(mx + 2.5, my + 3.5, mx + 5.5, my);
    } else if (f.mouthStyle === "line") {
      ctx.moveTo(mx - 4, my + 1);
      ctx.lineTo(mx + 4, my + 1);
    } else {
      ctx.arc(mx, my - 1.5, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    }
    ctx.stroke();

    ctx.restore();
  }
}

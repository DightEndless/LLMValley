// ============================================================
// 动物吉祥物绘制引擎（虎鲸 Orca & 像素螃蟹 Crab）
//
// 严格遵循用户拍板与参考图：
// 1. 虎鲸：圆滚滚钴蓝白肚皮小虎鲸 + 背鳍 + 侧鳍 + 尾巴 + 白色眼斑
// 2. 螃蟹：红褐横长方形像素方块小螃蟹 + 两只小钳 + 四条短腿 + 丰富表情差分
// 3. 简化动画：蹦跳 / 摆尾 / 夹钳 + 表情切换
// 4. 干活道具：隔空「意念驱动」悬浮工具（不画拿工具的手）
// ============================================================

import type { ExpressionId, Facing4 } from "./skeleton.ts";
import { facingMirrored, facingToArt } from "./skeleton.ts";

/** 绘制隔空「意念驱动」悬浮工具（干活时带淡蓝/暖金灵光浮在吉祥物身侧） */
export function drawTelekineticTool(
  ctx: CanvasRenderingContext2D,
  activity: string,
  t: number,
  cx: number,
  cy: number,
): void {
  const act = activity.trim();
  if (!act || act === "空闲漫步" || act === "睡着" || act === "睡觉") return;

  const hoverY = Math.sin(t * 7.5) * 6;
  const swing = Math.sin(t * 10) * 0.42;

  ctx.save();
  ctx.translate(cx, cy + hoverY);

  // 意念淡蓝微光圈
  const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
  grad.addColorStop(0, "rgba(122, 210, 255, 0.55)");
  grad.addColorStop(1, "rgba(122, 210, 255, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(swing);

  if (act.includes("浇水")) {
    // 悬浮小水壶 + 水滴
    ctx.fillStyle = "#5ba4cf";
    ctx.strokeStyle = "#243b53";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-14, -10, 24, 20, 5);
    ctx.fill();
    ctx.stroke();
    // 壶嘴
    ctx.beginPath();
    ctx.moveTo(10, -2);
    ctx.lineTo(22, -10);
    ctx.lineTo(24, -4);
    ctx.lineTo(10, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 水珠
    ctx.fillStyle = "#8ce0ff";
    const dropY = ((t * 40) % 18);
    ctx.beginPath();
    ctx.arc(26, -2 + dropY, 3, 0, Math.PI * 2);
    ctx.arc(22, 4 + ((dropY + 8) % 18), 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (act.includes("播种")) {
    // 悬浮种子小布袋 + 飘落种子
    ctx.fillStyle = "#d9b47a";
    ctx.strokeStyle = "#5c3d22";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#7cc953";
    ctx.beginPath();
    ctx.arc(4, 18 + Math.sin(t * 9) * 3, 3.5, 0, Math.PI * 2);
    ctx.arc(-4, 22 + Math.cos(t * 9) * 3, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (act.includes("收获")) {
    // 悬浮小镰刀
    ctx.strokeStyle = "#5c3d22";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-6, 16);
    ctx.lineTo(-2, -6);
    ctx.stroke();
    ctx.strokeStyle = "#d8e2ec";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(6, -8, 12, Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();
  } else {
    // 默认：开垦小锄头
    ctx.strokeStyle = "#6e472b";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-8, 18);
    ctx.lineTo(8, -14);
    ctx.stroke();
    ctx.fillStyle = "#9aa5b1";
    ctx.strokeStyle = "#2f3a45";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(2, -20, 18, 9, 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

// ============================================================
// 1. 虎鲸吉祥物（直接使用高清手绘透明底原画 assets/characters/orca/{front,back}.png）
// ============================================================

const orcaSprites: { front: HTMLImageElement | null; back: HTMLImageElement | null } = {
  front: null,
  back: null,
};

function initOrcaSprites(): void {
  if (orcaSprites.front || orcaSprites.back) return;
  const f = new Image();
  f.crossOrigin = "anonymous";
  f.onload = () => { orcaSprites.front = f; };
  f.src = "/assets/characters/orca/front.png";

  const b = new Image();
  b.crossOrigin = "anonymous";
  b.onload = () => { orcaSprites.back = b; };
  b.src = "/assets/characters/orca/back.png";
}
initOrcaSprites();

export function drawOrcaMascot(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    facing: Facing4;
    expression: ExpressionId;
    activity: string;
    moving: boolean;
    t: number;
  },
): void {
  ctx.clearRect(0, 0, w, h);

  const isBack = facingToArt(opts.facing) === "back";
  // 原画小虎鲸默认朝左，因此朝右（frontRight / backRight）需要水平镜像
  const flipToRight = !facingMirrored(opts.facing);
  const t = opts.t;
  const bounce = opts.moving ? Math.abs(Math.sin(t * 10)) * 16 : Math.sin(t * 2.8) * 5;
  const tilt = opts.moving ? Math.sin(t * 10) * 0.08 : Math.sin(t * 2.4) * 0.03;
  const squashY = opts.moving ? 1 + Math.sin(t * 20) * 0.05 : 1 + Math.sin(t * 2.8) * 0.02;
  const squashX = 2 - squashY;

  const sprite = isBack ? orcaSprites.back ?? orcaSprites.front : orcaSprites.front;
  if (!sprite) return;

  ctx.save();
  ctx.translate(w * 0.5, h * 0.74 - bounce);
  if (flipToRight) ctx.scale(-1, 1);
  ctx.rotate(tilt);
  ctx.scale(squashX, squashY);

  const drawW = isBack ? 154 : 178;
  const drawH = drawW * (sprite.naturalHeight / Math.max(1, sprite.naturalWidth));
  ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.62, drawW, drawH);

  // 情绪小符号（头顶问号 / 怒筋 / 下雨乌云 / 开心星光）
  if (!isBack) {
    drawMoodEmblem(ctx, opts.expression, -48, -drawH * 0.62);
  }

  // 干活时意念悬浮工具（浮在虎鲸前方）
  if (opts.activity) {
    drawTelekineticTool(ctx, opts.activity, t, -92, -26);
  }

  ctx.restore();
}

// ============================================================
// 2. 像素方块螃蟹吉祥物（参考用户 15 表情像素蟹图）
// ============================================================

export function drawCrabMascot(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    facing: Facing4;
    expression: ExpressionId;
    activity: string;
    moving: boolean;
    t: number;
  },
): void {
  ctx.clearRect(0, 0, w, h);

  const isBack = facingToArt(opts.facing) === "back";
  const mirror = facingMirrored(opts.facing);
  const t = opts.t;
  const bounce = opts.moving ? Math.abs(Math.sin(t * 11)) * 14 : Math.sin(t * 3) * 3;
  const legStep = opts.moving ? Math.sin(t * 14) * 5 : 0;

  ctx.save();
  ctx.translate(w * 0.5, h * 0.72 - bounce);
  if (mirror) ctx.scale(-1, 1);

  const u = 11; // 像素块基准尺寸（清晰硬朗像素感）
  const bodyCol = "#d47551";
  const bodyShade = "#bf6240";
  const dark = "#1d1a1a";
  const px = (gx: number, gy: number, gw: number, gh: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(gx * u), Math.round(gy * u), Math.round(gw * u), Math.round(gh * u));
  };

  // 1. 四条短腿（移动时交替小碎步）
  const l1 = legStep > 0 ? -0.4 : 0;
  const l2 = legStep < 0 ? -0.4 : 0;
  px(-4, 2 + l1, 1, 2, bodyShade);
  px(-2, 2 + l2, 1, 2, bodyCol);
  px(1, 2 + l1, 1, 2, bodyCol);
  px(3, 2 + l2, 1, 2, bodyShade);

  // 2. 两侧小钳（开心/干活时微微举起）
  const raiseArm = opts.expression === "happy" || opts.expression === "working";
  px(-7, -0.5, 2, 1.5, bodyCol);
  if (raiseArm) {
    px(5, -2.5, 2, 3.5, bodyCol); // 开心举右钳！
  } else {
    px(5, -0.5, 2, 1.5, bodyCol);
  }

  // 3. 横长方形主身体（10×6 经典比例）
  px(-5, -4, 10, 6, bodyCol);
  // 底部一像素暗边增加体积感
  px(-5, 1.2, 10, 0.8, bodyShade);

  // 4. 像素表情差分（背面不画五官）
  if (!isBack) {
    switch (opts.expression) {
      case "happy": {
        // ^ ^ 开心眼 + 腮红
        px(-3.5, -1.5, 2, 0.6, dark);
        px(-3.5, -1.5, 0.6, 1.2, dark);
        px(-2.1, -1.5, 0.6, 1.2, dark);
        px(1.5, -1.5, 2, 0.6, dark);
        px(1.5, -1.5, 0.6, 1.2, dark);
        px(2.9, -1.5, 0.6, 1.2, dark);
        px(-4.4, -0.2, 1.1, 0.7, "#f5a3a3");
        px(3.3, -0.2, 1.1, 0.7, "#f5a3a3");
        break;
      }
      case "angry": {
        // > < 紧闭眼
        px(-3.5, -1.8, 1.6, 0.7, dark);
        px(-2.5, -1.1, 1, 0.7, dark);
        px(-3.5, -0.4, 1.6, 0.7, dark);
        px(1.9, -1.8, 1.6, 0.7, dark);
        px(1.5, -1.1, 1, 0.7, dark);
        px(1.9, -0.4, 1.6, 0.7, dark);
        break;
      }
      case "sad": {
        // 委屈滴泪 + 头顶小乌云
        px(-3.4, -1, 1.6, 0.7, dark);
        px(1.8, -1, 1.6, 0.7, dark);
        px(-3.2, -0.3, 0.8, 1.2, "#7cc4f5");
        px(2.4, -0.3, 0.8, 1.2, "#7cc4f5");
        break;
      }
      case "sleepy": {
        // - - 困困横眼
        px(-3.6, -1.0, 2.0, 0.7, dark);
        px(1.6, -1.0, 2.0, 0.7, dark);
        break;
      }
      case "shy": {
        px(-3.1, -1.8, 0.9, 1.7, dark);
        px(2.2, -1.8, 0.9, 1.7, dark);
        px(-4.5, -0.2, 1.2, 0.8, "#f5989d");
        px(3.3, -0.2, 1.2, 0.8, "#f5989d");
        break;
      }
      default: {
        // 经典竖条像素豆豆眼
        px(-3.1, -1.9, 0.95, 1.9, dark);
        px(2.15, -1.9, 0.95, 1.9, dark);
        break;
      }
    }

    drawMoodEmblem(ctx, opts.expression, 58, -62);
  }

  // 5. 干活时意念悬浮工具
  if (opts.activity) {
    drawTelekineticTool(ctx, opts.activity, t, 80, -24);
  }

  ctx.restore();
}

/** 公共情绪小符号（问号 ? / 红怒筋 / 下雨乌云 / 开心星光） */
function drawMoodEmblem(
  ctx: CanvasRenderingContext2D,
  expr: ExpressionId,
  x: number,
  y: number,
): void {
  if (expr === "question") {
    ctx.fillStyle = "#f2c96b";
    ctx.font = "900 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("?", x, y + 10);
  } else if (expr === "angry") {
    ctx.strokeStyle = "#e04f3d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 4);
    ctx.lineTo(x - 3, y - 4);
    ctx.lineTo(x - 3, y - 11);
    ctx.moveTo(x + 10, y + 4);
    ctx.lineTo(x + 3, y + 4);
    ctx.lineTo(x + 3, y + 11);
    ctx.stroke();
  } else if (expr === "sad") {
    // 像素感小乌云 + 雨滴
    ctx.fillStyle = "#c8d6e5";
    ctx.beginPath();
    ctx.roundRect(x - 48, y - 16, 44, 18, 8);
    ctx.fill();
    ctx.fillStyle = "#68b5e8";
    ctx.fillRect(x - 38, y + 6, 4, 7);
    ctx.fillRect(x - 24, y + 10, 4, 7);
  } else if (expr === "happy") {
    ctx.fillStyle = "#ffe066";
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

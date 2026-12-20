import type {Patterns} from "./pattern.ts";
// ============================================================
// 角色系统 · 数据契约与骨骼/体型/外观模型
//
// 已对齐全部用户拍板决策：
// 1. gender 仅为纯标签（"male" | "female" | "machine"），不影响外观
// 2. 三种身体类型：human（人形通用素体）| orca（虎鲸）| crab（螃蟹）
// 3. 2 张斜偏原图（front / back）镜像得 4 个方向，纸片直立不压扁
// 4. 脸型（FaceShape，纯轮廓形状）与五官（眼睛/嘴/腮红）彻底解绑
// 5. 换装槽位：hairBack / hairFront / top / bottom / shoes / accessory
// 6. 脚归小腿（shinL/R 含脚），shoes 独立层支持光脚
// 7. BodyStretch 拉伸数据同步作用于素体与衣服层
// 8. worldHeight 支持整体角色高度自由微调
// ============================================================

export const CHAR_HEIGHT = 256;
export const DEFAULT_WORLD_HEIGHT = 1.85;

// ============================================================
// 身体类型、标签与朝向
// ============================================================

export type GenderTag = "male" | "female" | "machine";

export type BodyType = "human" | "orca" | "crab";

/** 4 个等距/斜偏方向（由 2 张原图 + 水平镜像组成） */
export type Facing4 = "frontRight" | "frontLeft" | "backRight" | "backLeft";

/** 原画只需 2 张：正面斜偏（朝右下）与背面斜偏（朝右上） */
export type FacingArt = "front" | "back";

export function facingToArt(f: Facing4): FacingArt {
  return f.startsWith("front") ? "front" : "back";
}

export function facingMirrored(f: Facing4): boolean {
  return f === "frontLeft" || f === "backLeft";
}

/** 将后端的上下左右朝向映射到 4 个斜偏方向 */
export function cardinalToFacing4(
  dir: "down" | "up" | "left" | "right",
  prev: Facing4 = "frontRight",
): Facing4 {
  switch (dir) {
    case "right":
      return prev.startsWith("back") ? "backRight" : "frontRight";
    case "left":
      return prev.startsWith("back") ? "backLeft" : "frontLeft";
    case "up":
      return prev.endsWith("Left") ? "backLeft" : "backRight";
    case "down":
    default:
      return prev.endsWith("Left") ? "frontLeft" : "frontRight";
  }
}

// ============================================================
// 换装槽位与拉伸参数
// ============================================================

/** 完整 11 槽位换装体系（核心服装 6 槽 + 五区小配饰 5 槽） */
export type SlotId =
  | "hair"
  | "headwear"
  | "innerwear"
  | "top"
  | "bottom"
  | "shoes"
  | "faceAcc"
  | "neckAcc"
  | "backAcc"
  | "waistAcc"
  | "handAcc";

export interface BodyStretch {
  height: number;     // 整体高矮 (0.8 ~ 1.25)
  shoulder: number;   // 肩宽 (0.8 ~ 1.25)
  waist: number;      // 腰宽 (0.75 ~ 1.25)
  hip: number;        // 胯宽 (0.8 ~ 1.25)
  armLength: number;  // 手臂长度 (0.85 ~ 1.2)
  armThick: number;   // 手臂粗细 (0.8 ~ 1.25)
  legLength: number;  // 腿长 (0.85 ~ 1.2)
  legThick: number;   // 腿粗 (0.8 ~ 1.25)
  headSize: number;   // 头大小 (0.85 ~ 1.2)
}

export const DEFAULT_STRETCH: BodyStretch = {
  height: 1.0,
  shoulder: 1.0,
  waist: 1.0,
  hip: 1.0,
  armLength: 1.0,
  armThick: 1.0,
  legLength: 1.0,
  legThick: 1.0,
  headSize: 1.0,
};

/** 常用体型预设（切体型本质就是切换拉伸数据，与性别标签解绑） */
export const STRETCH_PRESETS: Record<string, BodyStretch> = {
  standard: { ...DEFAULT_STRETCH },
  petite: {
    ...DEFAULT_STRETCH,
    height: 0.9,
    shoulder: 0.9,
    waist: 0.9,
    legLength: 0.92,
    headSize: 1.08,
  },
  tall: {
    ...DEFAULT_STRETCH,
    height: 1.12,
    shoulder: 1.08,
    waist: 0.96,
    legLength: 1.12,
    headSize: 0.94,
  },
  sturdy: {
    ...DEFAULT_STRETCH,
    height: 1.04,
    shoulder: 1.18,
    waist: 1.14,
    hip: 1.12,
    armThick: 1.15,
    legThick: 1.12,
  },
};

// ============================================================
// 脸型轮廓（纯形状，与五官完全解绑！）
// ============================================================

export type FaceShapeId = "round" | "oval" | "pointed" | "softSquare" | "chibi";

export interface FaceShapeDef {
  id: FaceShapeId;
  label: string;
  /** 宽缩放倍率 */
  widthScale: number;
  /** 高缩放倍率 */
  heightScale: number;
  /** 下巴尖锐度：0=圆润，1=尖下巴 */
  chinTaper: number;
  /** 脸颊丰满度：0=利落，1=肉嘟嘟 */
  cheekFullness: number;
}

export const FACE_SHAPES: Record<FaceShapeId, FaceShapeDef> = {
  chibi: {
    id: "chibi",
    label: "幼态肉颊",
    widthScale: 1.06,
    heightScale: 0.96,
    chinTaper: 0.15,
    cheekFullness: 0.92,
  },
  round: {
    id: "round",
    label: "圆脸",
    widthScale: 1.04,
    heightScale: 1.0,
    chinTaper: 0.1,
    cheekFullness: 0.72,
  },
  oval: {
    id: "oval",
    label: "鹅蛋脸",
    widthScale: 0.96,
    heightScale: 1.04,
    chinTaper: 0.42,
    cheekFullness: 0.42,
  },
  pointed: {
    id: "pointed",
    label: "瓜子脸",
    widthScale: 0.93,
    heightScale: 1.06,
    chinTaper: 0.76,
    cheekFullness: 0.25,
  },
  softSquare: {
    id: "softSquare",
    label: "方圆脸",
    widthScale: 1.02,
    heightScale: 0.98,
    chinTaper: 0.05,
    cheekFullness: 0.58,
  },
};

// ============================================================
// 五官（独立于脸型，可任意与任何脸型混搭）
// ============================================================

export type EyeStyleId =
  | "round"
  | "almond"
  | "sleepy"
  | "sleepy_m"
  | "starry"
  | "starry_m"
  | "dot"
  | "aqua"
  | "aqua_m"
  | "sharp";
export type MouthStyleId = "smile" | "line" | "open" | "cat" | "small" | "big_smile" | "smirk";

export interface FacialFeatures {
  eyeStyle: EyeStyleId;
  eyeColor: string;
  /** 可选右眼独立瞳色（支持异色瞳，如 星彩 金×玫红） */
  eyeColorRight?: string;
  mouthStyle: MouthStyleId;
  blush: boolean;
}

/** 情绪表情（人形与虎鲸/螃蟹吉祥物共用） */
export type ExpressionId =
  | "neutral"
  | "happy"
  | "angry"
  | "sad"
  | "question"
  | "sleepy"
  | "working"
  | "shy"
  | "derpy";

/** 角色头身比例 */
export type ProportionId = "chibi25" | "ratio3" | "ratio4";

/** 体素渲染质感 */
export type VoxelStyleId = "outline" | "clean";

/** 3D 立体发型预设（none = 光头纯素体） */
export type HairStyleId =
  | "none"
  | "bob"
  | "twintails"
  | "long"
  | "short"
  // 旧存档及后端 starcat_m 预设使用的基础碎发，保留原渲染分支。
  | "spiky"
  | "whale_short"
  | "art_long"
  | "noble_long"
  | "dragon_long"
  | "wild_spiky"
  | "atelier_whale_f"
  | "atelier_whale_m"
  | "atelier_noble_f"
  | "atelier_noble_m"
  | "atelier_starcat_f"
  | "atelier_starcat_m"
  | "atelier_dragon_f"
  | "atelier_dragon_m"
  | "atelier_night_f"
  | "atelier_night_m"
  | "atelier_fox_f"
  | "atelier_fox_m"
  | "atelier_moon_f"
  | "atelier_moon_m"
  | "atelier_porcelain_f"
  | "atelier_porcelain_m"
  | "guofeng_long";

/** 槽位值支持单选字符串或多选字符串数组（头饰与五区配饰支持自由多选叠加） */
export type MultiSlotValue = string | string[] | undefined;

export function normalizeSlotList(val: MultiSlotValue): string[] {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : [val];
  return arr.filter((v) => v && v !== "none");
}

export function slotHas(val: MultiSlotValue, id: string): boolean {
  return normalizeSlotList(val).includes(id);
}

/** 内衣 / 泳衣槽位（男款平角 / 男款三角 / 女款配套 / 连体泳衣 / 运动套装 / 女款比基尼 / 男款比基尼 / 无） */
export type InnerwearId =
  | "none"
  | "male_trunks"
  | "briefs"
  | "female_set"
  | "swim_onepiece"
  | "sport_set"
  | "bikini"
  | "bikini_f"
  | "bikini_m";

/** 统一体型预设（将头身比例与体型拉伸合并为一个直观入口） */
export type BodyPresetId = "chibi" | "petite" | "standard" | "sturdy" | "tall";

export interface BodyPresetSpec {
  proportion: ProportionId;
  stretch: BodyStretch;
}

export const BODY_PRESETS: Record<BodyPresetId, BodyPresetSpec> = {
  chibi: { proportion: "chibi25", stretch: { ...DEFAULT_STRETCH } },
  petite: { proportion: "ratio3", stretch: { ...STRETCH_PRESETS.petite! } },
  standard: { proportion: "ratio3", stretch: { ...STRETCH_PRESETS.standard! } },
  sturdy: { proportion: "ratio3", stretch: { ...STRETCH_PRESETS.sturdy! } },
  tall: { proportion: "ratio4", stretch: { ...STRETCH_PRESETS.tall! } },
};

// ============================================================
// 完整外观配置（可直接存入后端存档 appearance 字段）
// ============================================================

export interface Appearance {
  reflection?: import("./reflection.ts").Reflection;
  /** 纯标签，不影响外观 */
  gender: GenderTag;
  /** 身体类型：人形 / 虎鲸 / 螃蟹 */
  body: BodyType;
  /** 头身比例：2.5头身 / 3头身 / 4头身 */
  proportion: ProportionId;
  /** 渲染质感：轻描边体素 / 纯净体素 */
  voxelStyle: VoxelStyleId;
  /** 游戏内世界高度（格），默认 1.85，随时可微调 */
  worldHeight: number;
  /** 角色独立迎镜倾角（度，0~25，默认 12° 减小与屏幕夹角以展现更多正面/背部细节） */
  tiltDeg?: number;
  /** 人形拉伸参数（衣服层同步读取） */
  stretch: BodyStretch;
  /** 人形肤色 */
  skin: string;
  /** 纯脸部轮廓形状（与五官解绑） */
  faceShape: FaceShapeId;
  /** 独立五官配置 */
  features: FacialFeatures;
  /** 当前表情 */
  expression: ExpressionId;
  /** NPC 专属体素特征标签（如 ["elf_ears"] 精灵尖耳） */
  exclusiveTags?: string[];
  /** 换装槽位（11 槽位体系：素体 -> 内衣 -> 外衣/鞋 -> 头饰与五区配饰） */
  outfit: {
    customParts?: Patterns;
    hairStyle?: HairStyleId;
    headwear?: MultiSlotValue;
    innerwear?: InnerwearId;
    innerColor?: string;
    top?: string;
    bottom?: string;
    shoes?: string;
    faceAcc?: MultiSlotValue;
    neckAcc?: MultiSlotValue;
    backAcc?: MultiSlotValue;
    waistAcc?: MultiSlotValue;
    tailAcc?: MultiSlotValue;
    wristAcc?: MultiSlotValue;
    handAcc?: MultiSlotValue;
    /** 兼容旧字段 */
    hairBack?: string;
    hairFront?: string;
    accessory?: string;
    hairColor?: string;
    topColor?: string;
    bottomColor?: string;
  };
}

export function defaultAppearance(): Appearance {
  return {
    gender: "female",
    body: "human",
    proportion: "ratio3",
    voxelStyle: "outline",
    worldHeight: DEFAULT_WORLD_HEIGHT,
    tiltDeg: 12,
    stretch: { ...DEFAULT_STRETCH },
    skin: "#fde3cf",
    faceShape: "chibi",
    features: {
      eyeStyle: "round",
      eyeColor: "#3a2e39",
      mouthStyle: "smile",
      blush: true,
    },
    expression: "neutral",
    outfit: {
      hairStyle: "bob",
      headwear: "none",
      innerwear: "female_set",
      innerColor: "#f3f5f8",
      top: "none",
      bottom: "none",
      shoes: "none",
      faceAcc: "none",
      neckAcc: "none",
      backAcc: "none",
      waistAcc: "none",
      tailAcc: "none",
      wristAcc: "none",
      handAcc: "none",
      hairColor: "#42587a",
      topColor: "#5b8e7d",
      bottomColor: "#466e61",
    },
  };
}

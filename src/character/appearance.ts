import {parseReflection} from "../../client/modules/character/reflection.ts";
import type {Bot} from "../types.ts";
import {randomUUID} from "node:crypto";
import {patterns,safePatterns} from "../../client/modules/character/pattern.ts";
// ============================================================
// 角色外观存档 —— 后端侧
//
// ★ 设计决策：后端「不复制」前端的 Appearance 字段定义。
//
// 理由：
//   前端有 11 个槽位、10 种眼型、9 种表情、4 项拉伸……
//   而且还在持续增加（下一步要加多区染色）。
//   如果后端也维护一份完整类型，前端每加一顶帽子就要改后端。
//
// 所以后端的职责只有三件：
//   1. 存下来（JSON 原样保留）
//   2. 版本兼容（未来字段变化时能迁移）
//   3. 校验关键字段（防止损坏数据把存档搞崩）
//
// 字段定义的唯一真相源在 client/modules/character/skeleton.ts。
// ============================================================

/** 当前存档版本。前端改结构但不破坏兼容时不必加，破坏时 +1。 */
export const APPEARANCE_VERSION = 1;

/**
 * 外观存档。
 *
 * 已知字段（v1）：
 *   gender, body, proportion, voxelStyle, worldHeight, tiltDeg,
 *   stretch, skin, faceShape, features, expression, outfit{...}
 *
 * 但这里用宽松类型 —— 前端加字段不用动后端。
 */
export interface StoredAppearance {
  __version: number;
  [key: string]: unknown;
}

// ============================================================
// 默认值
// ============================================================

/**
 * 默认外观。
 * 和后端 persona 的默认名「小鱼」配套。
 *
 * ★ 数值刻意保守：即使前端改了字段名，这些基础字段大概率还在。
 */
export function defaultAppearance(): StoredAppearance {
  return {
    __version: APPEARANCE_VERSION,
    gender: "female",
    body: "human",
    proportion: "ratio3",
    voxelStyle: "outline",
    worldHeight: 1.85,
    tiltDeg: 12,
    stretch: {
      height: 1,
      shoulder: 1,
      waist: 1,
      hip: 1,
      armLength: 1,
      armThick: 1,
      legLength: 1,
      legThick: 1,
      headSize: 1,
    },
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
      hairColor: "#42587a",
    },
  };
}

// ============================================================
// 校验与归一
// ============================================================

export interface AppearanceIssue {
  path: string;
  message: string;
}

/**
 * 校验外观数据。
 *
 * 只查「会导致渲染崩溃」的问题，不查业务规则：
 *   - 必须是对象
 *   - body / gender 必须是已知枚举
 *   - stretch 的每个值必须是有限数且在一定范围内
 *   - skin / 颜色字段必须是合法 hex
 *   - outfit 必须是对象
 *
 * 未知字段一律放行（前向兼容）。
 */
export function validateAppearance(raw: unknown): {
  ok: boolean;
  issues: AppearanceIssue[];
} {
  const issues: AppearanceIssue[] = [];

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, issues: [{ path: "", message: "外观必须是对象" }] };
  }

  const a = raw as Record<string, unknown>;

  // body
  const BODIES = ["human", "orca", "crab"];
  if (a.body !== undefined && !BODIES.includes(String(a.body))) {
    issues.push({ path: "body", message: `未知体型「${String(a.body)}」，可选：${BODIES.join("/")}` });
  }

  // gender
  const GENDERS = ["male", "female", "machine"];
  if (a.gender !== undefined && !GENDERS.includes(String(a.gender))) {
    issues.push({ path: "gender", message: `未知性别标签「${String(a.gender)}」` });
  }

  // stretch：每项必须是合理范围内的有限数
  if (a.stretch !== undefined) {
    const s = a.stretch;
    if (typeof s !== "object" || s === null) {
      issues.push({ path: "stretch", message: "拉伸参数必须是对象" });
    } else {
      for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
        const n = Number(v);
        if (!Number.isFinite(n)) {
          issues.push({ path: `stretch.${k}`, message: "必须是数字" });
        } else if (n < 0.5 || n > 2) {
          issues.push({ path: `stretch.${k}`, message: `超出范围（0.5-2）：${n}` });
        }
      }
    }
  }

  // 颜色字段
  const COLOR_KEYS = ["skin"];
  for (const key of COLOR_KEYS) {
    const v = a[key];
    if (v !== undefined && !isHexColor(String(v))) {
      issues.push({ path: key, message: `不是合法颜色：${String(v)}` });
    }
  }

  // worldHeight
  if (a.worldHeight !== undefined) {
    const n = Number(a.worldHeight);
    if (!Number.isFinite(n) || n < 0.5 || n > 4) {
      issues.push({ path: "worldHeight", message: `超出范围（0.5-4）：${String(a.worldHeight)}` });
    }
  }

  // outfit
  if (a.outfit !== undefined && (typeof a.outfit !== "object" || a.outfit === null)) {
    issues.push({ path: "outfit", message: "换装必须是对象" });
  }

  try { patterns((a.outfit as Record<string,unknown> | undefined)?.customParts); }
  catch(e){issues.push({path:"outfit.customParts",message:String(e)});}
  return { ok: issues.length === 0, issues };
}

function isHexColor(s: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s);
}

/**
 * 归一化：补齐必需字段 + 补版本号。
 *
 * 前端传来的残缺数据（比如只改了 skin）也能安全存下来。
 */
export function normalizeAppearance(raw: unknown): StoredAppearance {
  const base = defaultAppearance();

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return base;
  }

  const a = raw as Record<string, unknown>;

  // 深合并：默认值打底，传入值覆盖（outfit 单独合并，避免把默认发型冲掉）
  const merged: StoredAppearance = {
    ...base,
    ...a,
    __version: APPEARANCE_VERSION,
  };

  if(a.reflection!==undefined){
    try{merged.reflection=parseReflection(a.reflection)}
    catch{delete merged.reflection}
  }

  // ★ 关键字段必须守住 —— 传了垃圾值要退回默认，不能原样存
  const BODIES = ["human", "orca", "crab"];
  if (!BODIES.includes(String(merged.body))) {
    merged.body = base.body;
  }

  const GENDERS = ["male", "female", "machine"];
  if (!GENDERS.includes(String(merged.gender))) {
    merged.gender = base.gender;
  }

  const PROPORTIONS = ["chibi25", "ratio3", "ratio4"];
  if (!PROPORTIONS.includes(String(merged.proportion))) {
    merged.proportion = base.proportion;
  }

  const STYLES = ["outline", "clean"];
  if (!STYLES.includes(String(merged.voxelStyle))) {
    merged.voxelStyle = base.voxelStyle;
  }

  // 颜色字段：非法就退回默认
  if (typeof merged.skin !== "string" || !isHexColor(merged.skin)) {
    merged.skin = base.skin;
  }

  // stretch 也要合并（前端可能只传改动的项）
  const baseStretch = base.stretch as Record<string, number>;
  const inStretch = (a.stretch ?? {}) as Record<string, unknown>;
  const stretch: Record<string, number> = { ...baseStretch };
  for (const k of Object.keys(baseStretch)) {
    const n = Number(inStretch[k]);
    if (Number.isFinite(n)) stretch[k] = clamp(n, 0.5, 2);
  }
  merged.stretch = stretch;

  // outfit 合并
  const baseOutfit = (base.outfit ?? {}) as Record<string, unknown>;
  const inOutfit =
    typeof a.outfit === "object" && a.outfit !== null && !Array.isArray(a.outfit)
      ? (a.outfit as Record<string, unknown>)
      : {};
  merged.outfit = { ...baseOutfit, ...inOutfit, ...(inOutfit.customParts!==undefined?{customParts:safePatterns(inOutfit.customParts)}:{}) };

  // features 合并
  const baseFeatures = (base.features ?? {}) as Record<string, unknown>;
  const inFeatures =
    typeof a.features === "object" && a.features !== null && !Array.isArray(a.features)
      ? (a.features as Record<string, unknown>)
      : {};
  merged.features = { ...baseFeatures, ...inFeatures };

  // worldHeight 夹紧
  const wh = Number(merged.worldHeight);
  merged.worldHeight = Number.isFinite(wh) ? clamp(wh, 0.5, 4) : 1.85;

  return merged;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// ============================================================
// 版本迁移
// ============================================================

/**
 * 把旧版本的外观升级到当前版本。
 *
 * 目前只有 v1，这个函数是为将来留的钩子。
 * 每次破坏性改动时在这里加一个 case。
 */
export function migrateAppearance(raw: unknown): StoredAppearance {
  let a = raw;
  let version = 0;

  if (typeof a === "object" && a !== null) {
    const v = Number((a as Record<string, unknown>).__version);
    if (Number.isFinite(v)) version = v;
  }

  // v0 → v1：老存档没有 appearance，或者没有版本号
  if (version < 1) {
    a = { ...(typeof a === "object" && a !== null ? a : {}), __version: 1 };
    version = 1;
  }

  return normalizeAppearance(a);
}

/** 从 persona 取性别标签（兼容旧存档没有 gender 的情况） */
export function genderFromPersona(persona: unknown): "male" | "female" | "machine" {
  if (typeof persona === "object" && persona !== null) {
    const g = (persona as Record<string, unknown>).gender;
    if (g === "male" || g === "female" || g === "machine") return g;
  }
  return "female";
}

/** 从外观取性别标签（前端把 gender 也存在 appearance 里） */
export function genderFromAppearance(app: unknown): "male" | "female" | "machine" {
  if (typeof app === "object" && app !== null) {
    const g = (app as Record<string, unknown>).gender;
    if (g === "male" || g === "female" || g === "machine") return g;
  }
  return "female";
}

/** Keep the actual patterns, not just their economic unlock keys. */
export function archiveWorn(bot:Bot){
  const worn=safePatterns((bot.appearance.outfit as Record<string,unknown>)?.customParts);
  for(const part of Object.values(worn)){
    const book=bot.garments??={};
    if(!Object.values(book).some(g=>JSON.stringify(g)===JSON.stringify(part)))
      book[randomUUID().slice(0,12)]=structuredClone(part);
  }
}

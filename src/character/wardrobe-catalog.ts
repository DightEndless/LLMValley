import { HAIR_ITEMS, TOP_ITEMS, BOTTOM_ITEMS, SHOES_ITEMS, HEADWEAR_ITEMS, FACE_ACC_ITEMS, NECK_ACC_ITEMS, BACK_ACC_ITEMS, WAIST_ACC_ITEMS, TAIL_ACC_ITEMS, WRIST_ACC_ITEMS, HAND_ACC_ITEMS, type WardrobeCatalogItem } from "../../client/modules/character/wardrobe-items.ts";
export { HAIR_ITEMS, TOP_ITEMS, BOTTOM_ITEMS, SHOES_ITEMS, HEADWEAR_ITEMS, FACE_ACC_ITEMS, NECK_ACC_ITEMS, BACK_ACC_ITEMS, WAIST_ACC_ITEMS, TAIL_ACC_ITEMS, WRIST_ACC_ITEMS, HAND_ACC_ITEMS, type WardrobeCatalogItem };
import {clothDye, originalDye} from "../../client/modules/character/cloth-dye.ts";
import {parsePattern,patterns,safePatterns,slots,type CustomSlot} from "../../client/modules/character/pattern.ts";
import { RESIDENT_PRESETS } from "../../client/modules/character/resident-presets.ts";
// ============================================================
// 衣柜目录、穿搭描述、换装校验与 AI 视觉图鉴（后端侧）
//
// 职责：
//   1. 维护与前端角色工坊对齐的 16 套预设及各部件目录（ID / 中文名 / 代表色）
//   2. 生成简洁的中文【当前穿搭】摘要（注入 Agent 动态上下文）
//   3. 提取角色/NPC 视觉特征色（供 see 顶视快照区分玩家与镇民外观）
//   4. 校验并应用 AI 通过 wardrobe 工具发起的换装请求
//   5. 优先读取前端灰模人偶同步的 3D 图鉴 PNG（assets/wardrobe/<cat>.png），
//      未同步时自动降级生成带色卡与编号的 SVG→PNG 图鉴页
// ============================================================

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { normalizeAppearance, type StoredAppearance } from "./appearance.ts";

import { userData as ROOT_DIR } from "../user-data.ts";
export const WARDROBE_ASSET_DIR = join(ROOT_DIR, "assets", "wardrobe");
export const WARDROBE_PORTRAIT_DIR = join(WARDROBE_ASSET_DIR, "portraits");
const DYNAMIC_CATALOG_PATH = join(WARDROBE_ASSET_DIR, "catalog-ext.json");

export const WARDROBE_CATEGORIES = [
  "presets",
  "body_face",
  "hair",
  "top",
  "bottom",
  "shoes",
  "headwear",
  "accessories",
] as const;

export type WardrobeCategory = (typeof WARDROBE_CATEGORIES)[number];

export interface WardrobePresetSpec {
  id: string;
  name: string;
  color: string;
  tag: string;
  gender: "female" | "male";
  proportion: "chibi25" | "ratio3" | "ratio4";
  skin: string;
  faceShape: string;
  eyeStyle: string;
  eyeColor: string;
  eyeColorRight?: string;
  mouthStyle: string;
  blush: boolean;
  hairStyle: string;
  hairColor: string;
  headwear: string[];
  innerwear: string;
  innerColor: string;
  top: string;
  topColor: string;
  bottomColor: string;
  bottom: string;
  shoes: string;
  faceAcc: string[];
  neckAcc: string[];
  backAcc: string[];
  waistAcc: string[];
  tailAcc: string;
  wristAcc: string;
  handAcc: string;
}

export const CATEGORY_LABELS: Readonly<Record<WardrobeCategory, string>> = {
  presets: "整套预设穿搭（16 套）",
  body_face: "体型比例、脸型、眼型与嘴型",
  hair: "发型与发色",
  top: "上衣与连衣裙",
  bottom: "下装（裤/裙）",
  shoes: "鞋子",
  headwear: "头饰与帽子",
  accessories: "配饰（面部/颈部/背部/腰部/尾巴/手腕/手持）",
};

export const BODY_PRESET_SPECS: Readonly<Record<string, {
  name: string;
  proportion: "chibi25" | "ratio3" | "ratio4";
  stretch: Record<string, number>;
}>> = {
  chibi: {
    name: "萌系2.5头",
    proportion: "chibi25",
    stretch: { height: 1, shoulder: 1, waist: 1, hip: 1, armLength: 1, armThick: 1, legLength: 1, legThick: 1, headSize: 1 },
  },
  petite: {
    name: "娇小3头",
    proportion: "ratio3",
    stretch: { height: 0.90, shoulder: 0.92, waist: 0.92, hip: 0.94, armLength: 0.94, armThick: 0.92, legLength: 0.92, legThick: 0.92, headSize: 1.05 },
  },
  standard: {
    name: "标准3头",
    proportion: "ratio3",
    stretch: { height: 1, shoulder: 1, waist: 1, hip: 1, armLength: 1, armThick: 1, legLength: 1, legThick: 1, headSize: 1 },
  },
  sturdy: {
    name: "健壮3头",
    proportion: "ratio3",
    stretch: { height: 1.04, shoulder: 1.18, waist: 1.14, hip: 1.12, armLength: 1, armThick: 1.15, legLength: 1, legThick: 1.12, headSize: 1 },
  },
  tall: {
    name: "高挑4头",
    proportion: "ratio4",
    stretch: { height: 1.12, shoulder: 1.08, waist: 0.96, hip: 1, armLength: 1, armThick: 1, legLength: 1.12, legThick: 1, headSize: 0.94 },
  },
};

export const BODY_FACE_ITEMS: readonly WardrobeCatalogItem[] = [
  { id: "chibi", name: "萌系2.5头", color: "#9aa4b5", slot: "bodyPreset" },
  { id: "petite", name: "娇小3头", color: "#9aa4b5", slot: "bodyPreset" },
  { id: "standard", name: "标准3头", color: "#9aa4b5", slot: "bodyPreset" },
  { id: "sturdy", name: "健壮3头", color: "#9aa4b5", slot: "bodyPreset" },
  { id: "tall", name: "高挑4头", color: "#9aa4b5", slot: "bodyPreset" },
  { id: "chibi", name: "幼态肉颊", color: "#fde3cf", slot: "faceShape" },
  { id: "round", name: "圆脸", color: "#fde3cf", slot: "faceShape" },
  { id: "oval", name: "鹅蛋脸", color: "#fde3cf", slot: "faceShape" },
  { id: "pointed", name: "瓜子脸", color: "#fde3cf", slot: "faceShape" },
  { id: "softSquare", name: "方圆脸", color: "#fde3cf", slot: "faceShape" },
  { id: "round", name: "圆眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "almond", name: "清冷杏眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "sleepy", name: "慵懒圆眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "sleepy_m", name: "慵懒细眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "starry", name: "星光大眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "starry_m", name: "星光细眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "aqua", name: "深海大眼", color: "#2452e0", slot: "eyeStyle" },
  { id: "aqua_m", name: "深海细眼", color: "#2452e0", slot: "eyeStyle" },
  { id: "dot", name: "豆豆眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "sharp", name: "锐利细眼", color: "#4c5b78", slot: "eyeStyle" },
  { id: "smile", name: "微笑嘴", color: "#d67b7b", slot: "mouthStyle" },
  { id: "line", name: "一字嘴", color: "#d67b7b", slot: "mouthStyle" },
  { id: "cat", name: "猫嘴 ω", color: "#d67b7b", slot: "mouthStyle" },
  { id: "small", name: "小嘴", color: "#d67b7b", slot: "mouthStyle" },
  { id: "smirk", name: "微扬笑", color: "#d67b7b", slot: "mouthStyle" },
  { id: "big_smile", name: "大笑嘴", color: "#d67b7b", slot: "mouthStyle" },
];

export const WARDROBE_PRESETS: readonly WardrobePresetSpec[] = RESIDENT_PRESETS.map(p => ({
  ...p, headwear: [...p.headwear], faceAcc: [...p.faceAcc], neckAcc: [...p.neckAcc],
  backAcc: [...p.backAcc], waistAcc: [...p.waistAcc],
}));

const ACCESSORIES_ALL: readonly WardrobeCatalogItem[] = [
  ...FACE_ACC_ITEMS,
  ...NECK_ACC_ITEMS,
  ...BACK_ACC_ITEMS,
  ...WAIST_ACC_ITEMS,
  ...TAIL_ACC_ITEMS.filter((i) => i.id !== "none"),
  ...WRIST_ACC_ITEMS.filter((i) => i.id !== "none"),
  ...HAND_ACC_ITEMS.filter((i) => i.id !== "none"),
];

const PRESET_BY_ID = new Map(WARDROBE_PRESETS.map((p) => [p.id, p]));
const NAME_LOOKUP = new Map<string, string>([
  ...BODY_FACE_ITEMS.map((i) => [`${i.slot}:${i.id}`, i.name] as const),
  ...HAIR_ITEMS.map((i) => [`hair:${i.id}`, i.name] as const),
  ...TOP_ITEMS.map((i) => [`top:${i.id}`, i.name] as const),
  ...BOTTOM_ITEMS.map((i) => [`bottom:${i.id}`, i.name] as const),
  ...SHOES_ITEMS.map((i) => [`shoes:${i.id}`, i.name] as const),
  ...HEADWEAR_ITEMS.map((i) => [`headwear:${i.id}`, i.name] as const),
  ...ACCESSORIES_ALL.map((i) => [`${i.slot}:${i.id}`, i.name] as const),
]);
const TOP_COLOR_BY_ID = new Map(TOP_ITEMS.map((i) => [i.id, i.color]));

/** 动态扩展目录（由前端同步图鉴或未来游戏内 LLM 生成新装时写入，无需改后端代码） */
const dynamicCatalogByCategory = new Map<string, WardrobeCatalogItem[]>();

function loadDynamicCatalog(): void {
  if (!existsSync(DYNAMIC_CATALOG_PATH)) return;
  try {
    const raw = JSON.parse(readFileSync(DYNAMIC_CATALOG_PATH, "utf8")) as Record<string, WardrobeCatalogItem[]>;
    if (!raw || typeof raw !== "object") return;
    for (const [cat, items] of Object.entries(raw)) {
      if (!Array.isArray(items)) continue;
      dynamicCatalogByCategory.set(cat, items);
      for (const item of items) {
        if (!item?.id || !item?.name) continue;
        const slot = item.slot || cat;
        NAME_LOOKUP.set(`${slot}:${item.id}`, item.name);
        if (slot === "top" && item.color && isHexColor(item.color)) {
          TOP_COLOR_BY_ID.set(item.id, item.color);
        }
      }
    }
  } catch {
    // 动态目录损坏时忽略，不影响内置目录
  }
}
loadDynamicCatalog();

function mergeDynamicCatalog(category: WardrobeCategory, items: WardrobeCatalogItem[]): void {
  const cleaned = items
    .filter((i) => i && typeof i.id === "string" && isSafePartId(i.id) && typeof i.name === "string" && i.name.trim())
    .map((i) => ({
      id: i.id.trim(),
      name: i.name.trim().slice(0, 32),
      color: typeof i.color === "string" && isHexColor(i.color) ? i.color : "#8c96a8",
      ...(i.slot ? { slot: String(i.slot).trim().slice(0, 24) } : {}),
    }));
  if (cleaned.length === 0) return;
  dynamicCatalogByCategory.set(category, cleaned);
  for (const item of cleaned) {
    const slot = item.slot || category;
    NAME_LOOKUP.set(`${slot}:${item.id}`, item.name);
    if (slot === "top" && isHexColor(item.color)) {
      TOP_COLOR_BY_ID.set(item.id, item.color);
    }
  }
  mkdirSync(WARDROBE_ASSET_DIR, { recursive: true });
  const serialized = Object.fromEntries(dynamicCatalogByCategory.entries());
  writeFileSync(DYNAMIC_CATALOG_PATH, JSON.stringify(serialized, null, 2), "utf8");
}

function isSafePartId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,48}$/.test(id);
}

const HAIR_COLOR_LABELS: Readonly<Record<string, string>> = {
  "#42587a": "雾蓝",
  "#26242c": "乌黑",
  "#1f222c": "墨黑",
  "#6e4736": "栗棕",
  "#e5b85c": "蜜金",
  "#e8c068": "金发",
  "#f29eb8": "樱粉",
  "#dce2ec": "银白",
  "#f0f3fa": "雪白",
  "#e6ecf8": "月银",
  "#e2e8f5": "月银",
  "#8c6ec4": "薰紫",
  "#c94a52": "绯红",
  "#2c55d8": "深海蓝",
  "#dc642a": "暖橘",
  "#d9622b": "暖橘",
  "#5a56e8": "星彩紫",
  "#7484e8": "青花蓝",
  "#6e7ee0": "青花蓝",
};

function labelOf(slot: string, id: unknown): string {
  const s = String(id ?? "none");
  if (!s || s === "none") return "";
  return NAME_LOOKUP.get(`${slot}:${s}`) ?? s;
}

function listOf(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String).filter((x) => x && x !== "none");
  if (typeof val === "string" && val && val !== "none") return [val];
  return [];
}

function isHexColor(s: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s);
}

/** 生成简洁的中文穿搭摘要（供提示词【当前穿搭】与 see 文本概览使用） */
export function describeAppearance(app: unknown): string {
  if (typeof app !== "object" || app === null) return "默认人形素体";
  const a = app as Record<string, unknown>;
  const body = String(a.body ?? "human");
  if (body === "orca") return "虎鲸造型";
  if (body === "crab") return "螃蟹造型";

  const genderLabel = a.gender === "male" ? "男" : a.gender === "machine" ? "机械" : "女";
  const propLabel = a.proportion === "chibi25" ? "2.5头身" : a.proportion === "ratio4" ? "4头身" : "3头身";
  const features = (typeof a.features === "object" && a.features !== null ? a.features : {}) as Record<string, unknown>;
  const outfit = (typeof a.outfit === "object" && a.outfit !== null ? a.outfit : {}) as Record<string, unknown>;
  const parts: string[] = [`人形（${genderLabel}·${propLabel}）`];

  const faceLabel = labelOf("faceShape", a.faceShape);
  const eyeLabel = labelOf("eyeStyle", features.eyeStyle);
  const mouthLabel = labelOf("mouthStyle", features.mouthStyle);
  const faceBits = [faceLabel, eyeLabel, mouthLabel].filter(Boolean);
  if (faceBits.length) parts.push(`五官：${faceBits.join("/")}`);

  for(const part of Object.values(safePatterns(outfit.customParts))) parts.push("自制"+slots[part.slot]+"："+part.name);
  const hair = labelOf("hair", outfit.hairStyle);
  const hairCol = typeof outfit.hairColor === "string" ? outfit.hairColor.toLowerCase() : "";
  const hairColName = HAIR_COLOR_LABELS[hairCol] ?? hairCol;
  if (hair) parts.push(`发型：${hair}${hairColName ? `（${hairColName}）` : ""}`);

  const top = labelOf("top", outfit.top);
  const bottom = labelOf("bottom", outfit.bottom);
  const shoes = labelOf("shoes", outfit.shoes);
  const topDye=clothDye("top",outfit.top,outfit.topColor);
  const bottomDye=clothDye("bottom",outfit.bottom,outfit.bottomColor);
  if (top) parts.push(`上衣：${top}${topDye ? " "+topDye : ""}`);
  if (bottom) parts.push(`下装：${bottom}${bottomDye ? " "+bottomDye : ""}`);
  if (shoes) parts.push(`鞋子：${shoes}`);

  const headwear = listOf(outfit.headwear).map((id) => labelOf("headwear", id)).filter(Boolean);
  if (headwear.length) parts.push(`头饰：${headwear.join("、")}`);

  const accPieces: string[] = [
    ...listOf(outfit.faceAcc).map((id) => labelOf("faceAcc", id)),
    ...listOf(outfit.neckAcc).map((id) => labelOf("neckAcc", id)),
    ...listOf(outfit.backAcc).map((id) => labelOf("backAcc", id)),
    ...listOf(outfit.waistAcc).map((id) => labelOf("waistAcc", id)),
    ...listOf(outfit.tailAcc).map((id) => labelOf("tailAcc", id)),
    ...listOf(outfit.wristAcc).map((id) => labelOf("wristAcc", id)),
    ...listOf(outfit.handAcc).map((id) => labelOf("handAcc", id)),
  ].filter(Boolean);
  if (accPieces.length) parts.push(`配饰：${accPieces.join("、")}`);

  if (parts.length === 1) parts.push("日常便服");
  return parts.join(" · ");
}

/** 提取供 see 顶视图绘制 miniature avatar 的视觉色块与体型 */
export function extractVisualAppearance(app: unknown): {
  body: "human" | "orca" | "crab";
  skinColor: string;
  hairColor: string;
  topColor: string;
  hasHeadwear: boolean;
} {
  const a = (typeof app === "object" && app !== null ? app : {}) as Record<string, unknown>;
  const rawBody = String(a.body ?? "human");
  const body = rawBody === "orca" || rawBody === "crab" ? rawBody : "human";
  const skinColor = typeof a.skin === "string" && isHexColor(a.skin) ? a.skin : "#fde3cf";
  const outfit = (typeof a.outfit === "object" && a.outfit !== null ? a.outfit : {}) as Record<string, unknown>;
  const hairColor = typeof outfit.hairColor === "string" && isHexColor(outfit.hairColor) ? outfit.hairColor : "#42587a";
  const topId = String(outfit.top ?? "none");
  const explicitTopColor = typeof outfit.topColor === "string" && isHexColor(outfit.topColor) ? outfit.topColor : undefined;
  const topColor = explicitTopColor ?? originalDye("top",topId) ?? TOP_COLOR_BY_ID.get(topId) ?? "#5b7da6";
  const hasHeadwear = listOf(outfit.headwear).length > 0;
  return { body, skinColor, hairColor, topColor, hasHeadwear };
}

export function isWardrobeCategory(v: string): v is WardrobeCategory {
  return (WARDROBE_CATEGORIES as readonly string[]).includes(v);
}

export function catalogItemsForCategory(category: WardrobeCategory): readonly WardrobeCatalogItem[] {
  const builtin: readonly WardrobeCatalogItem[] = (() => {
    switch (category) {
      case "presets":
        return WARDROBE_PRESETS.map((p) => ({ id: p.id, name: p.name, color: p.color, tag: p.tag }));
      case "body_face":
        return BODY_FACE_ITEMS;
      case "hair":
        return HAIR_ITEMS;
      case "top":
        return TOP_ITEMS;
      case "bottom":
        return BOTTOM_ITEMS;
      case "shoes":
        return SHOES_ITEMS;
      case "headwear":
        return HEADWEAR_ITEMS;
      case "accessories":
        return ACCESSORIES_ALL;
    }
  })();
  const extra = dynamicCatalogByCategory.get(category);
  if (!extra || extra.length === 0) return builtin;
  const seen = new Set(builtin.map((i) => `${i.slot ?? ""}:${i.id}`));
  const merged = [...builtin];
  for (const item of extra) {
    const key = `${item.slot ?? ""}:${item.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

export function listWardrobeCategoriesSummary(): Array<{
  category: WardrobeCategory;
  label: string;
  count: number;
  has3dSheet: boolean;
  examples: string[];
}> {
  return WARDROBE_CATEGORIES.map((cat) => {
    const items = catalogItemsForCategory(cat).filter((i) => i.id !== "none");
    return {
      category: cat,
      label: CATEGORY_LABELS[cat],
      count: items.length,
      has3dSheet: existsSync(join(WARDROBE_ASSET_DIR, `${cat}.png`)),
      examples: items.slice(0, 5).map((i) => `${i.id}(${i.name})`),
    };
  });
}

const VALID_FACE_SHAPES = new Set(["chibi", "round", "oval", "pointed", "softSquare"]);
const VALID_EYE_STYLES = new Set(["round", "almond", "sleepy", "sleepy_m", "starry", "starry_m", "aqua", "aqua_m", "dot", "sharp"]);
const VALID_MOUTH_STYLES = new Set(["smile", "line", "cat", "small", "smirk", "big_smile"]);

function parseMultiSlot(
  raw: unknown,
  label: string,
): { ok: true; value: string[] } | { ok: false; error: string } {
  const arr = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? [raw] : null;
  if (!arr) return { ok: false, error: `${label} 必须是字符串数组（传 [] 清空）` };
  const cleaned = [...new Set(arr.map((x) => x.trim()).filter((x) => x && x !== "none"))];
  for (const id of cleaned) {
    if (!isSafePartId(id)) {
      return { ok: false, error: `${label}编号「${id}」格式非法（仅允许字母/数字/下划线/短横线）` };
    }
  }
  return { ok: true, value: cleaned };
}

const CLOTHING_SINGLE_SLOTS = ["top", "bottom", "shoes", "tailAcc", "wristAcc", "handAcc"] as const;
const CLOTHING_ARRAY_SLOTS = ["headwear", "faceAcc", "neckAcc", "backAcc", "waistAcc"] as const;

/** 提取外观中所有需要解锁的服饰/鞋帽/配饰键（不含发型、发色与捏脸体型参数） */
export function extractWardrobeKeys(appearance: StoredAppearance): string[] {
  const norm = normalizeAppearance(appearance);
  const outfit = (norm.outfit ?? {}) as Record<string, unknown>;
  const keys = new Set<string>();
  for(const part of Object.values(safePatterns(outfit.customParts)))keys.add("custom:"+part.slot+":"+part.name.trim());
  for (const slot of CLOTHING_SINGLE_SLOTS) {
    const val = typeof outfit[slot] === "string" ? outfit[slot].trim() : "";
    if (val && val !== "none") keys.add(`${slot}:${val}`);
  }
  for (const slot of CLOTHING_ARRAY_SLOTS) {
    const arr = Array.isArray(outfit[slot]) ? outfit[slot] : [];
    for (const raw of arr) {
      const val = typeof raw === "string" ? raw.trim() : "";
      if (val && val !== "none") keys.add(`${slot}:${val}`);
    }
  }
  return [...keys];
}

/** 校验并应用换装/捏脸/体型参数（对新服装 ID 开放兼容，无需改后端白名单） */
export function applyWardrobeChange(
  current: StoredAppearance,
  args: Record<string, unknown>,
): { ok: true; next: StoredAppearance; changed: string[]; summary: string } | { ok: false; error: string } {
  const base = normalizeAppearance(current);
  const next: Record<string, unknown> = {
    ...base,
    stretch: { ...((base.stretch as Record<string, number>) ?? {}) },
    features: { ...((base.features as Record<string, unknown>) ?? {}) },
    outfit: { ...((base.outfit as Record<string, unknown>) ?? {}) },
  };
  const stretch = next.stretch as Record<string, number>;
  const outfit = next.outfit as Record<string, unknown>;
  const features = next.features as Record<string, unknown>;
  const changed: string[] = [];

  if (args.preset !== undefined) {
    const pid = String(args.preset).trim();
    const spec = PRESET_BY_ID.get(pid);
    if (!spec) {
      return {
        ok: false,
        error: `未知预设「${pid}」，可选：${WARDROBE_PRESETS.map((p) => `${p.id}(${p.name})`).join("、")}`,
      };
    }
    next.body = "human";
    next.gender = spec.gender;
    next.proportion = spec.proportion;
    next.skin = spec.skin;
    next.faceShape = spec.faceShape;
    features.eyeStyle = spec.eyeStyle;
    features.eyeColor = spec.eyeColor;
    if (spec.eyeColorRight) features.eyeColorRight = spec.eyeColorRight;
    else delete features.eyeColorRight;
    features.mouthStyle = spec.mouthStyle;
    features.blush = spec.blush;
    delete outfit.customParts;
    outfit.hairStyle = spec.hairStyle;
    outfit.hairColor = spec.hairColor;
    outfit.headwear = [...spec.headwear];
    outfit.innerwear = spec.innerwear;
    outfit.innerColor = spec.innerColor;
    outfit.top = spec.top;
    outfit.topColor = spec.topColor;
    outfit.bottomColor = spec.bottomColor;
    outfit.bottom = spec.bottom;
    outfit.shoes = spec.shoes;
    outfit.faceAcc = [...spec.faceAcc];
    outfit.neckAcc = [...spec.neckAcc];
    outfit.backAcc = [...spec.backAcc];
    outfit.waistAcc = [...spec.waistAcc];
    outfit.tailAcc = spec.tailAcc;
    outfit.wristAcc = spec.wristAcc;
    outfit.handAcc = spec.handAcc;
    changed.push(`整套预设：${spec.name}(${spec.id})`);
  }

  if (args.body !== undefined) {
    const b = String(args.body);
    if (b !== "human" && b !== "orca" && b !== "crab") {
      return { ok: false, error: `未知体型「${b}」，可选：human、orca、crab` };
    }
    next.body = b;
    changed.push(`体型：${b}`);
  }
  if (args.bodyPreset !== undefined) {
    const bpId = String(args.bodyPreset).trim();
    const bp = BODY_PRESET_SPECS[bpId];
    if (!bp) {
      return { ok: false, error: `未知体型预设「${bpId}」，可选：${Object.keys(BODY_PRESET_SPECS).join("、")}` };
    }
    next.proportion = bp.proportion;
    Object.assign(stretch, bp.stretch);
    changed.push(`体型比例：${bp.name}(${bpId})`);
  }
  if (args.stretch !== undefined) {
    if (typeof args.stretch !== "object" || args.stretch === null || Array.isArray(args.stretch)) {
      return { ok: false, error: "stretch 必须是对象（如 { height: 1.05, legLength: 1.1 }）" };
    }
    for (const [k, rawV] of Object.entries(args.stretch as Record<string, unknown>)) {
      if (!["height", "shoulder", "waist", "hip", "armLength", "armThick", "legLength", "legThick", "headSize"].includes(k)) {
        continue;
      }
      const n = Number(rawV);
      if (!Number.isFinite(n)) return { ok: false, error: `stretch.${k} 必须是数字` };
      stretch[k] = Math.max(0.8, Math.min(1.25, n));
      changed.push(`拉伸.${k}=${stretch[k].toFixed(2)}`);
    }
  }
  if (args.gender !== undefined) {
    const g = String(args.gender);
    if (g !== "female" && g !== "male" && g !== "machine") {
      return { ok: false, error: `未知性别「${g}」，可选：female、male` };
    }
    next.gender = g;
    changed.push(`性别：${g}`);
  }
  if (args.skin !== undefined) {
    const c = String(args.skin);
    if (!isHexColor(c)) return { ok: false, error: `肤色必须是合法十六进制色值（如 #fde3cf），收到：${c}` };
    next.skin = c;
    changed.push(`肤色：${c}`);
  }
  if (args.faceShape !== undefined) {
    const fs = String(args.faceShape).trim();
    if (!VALID_FACE_SHAPES.has(fs)) {
      return { ok: false, error: `未知脸型「${fs}」，可选：${[...VALID_FACE_SHAPES].join("、")}` };
    }
    next.faceShape = fs;
    changed.push(`脸型：${labelOf("faceShape", fs)}`);
  }
  if (args.eyeStyle !== undefined) {
    const es = String(args.eyeStyle).trim();
    if (!VALID_EYE_STYLES.has(es)) {
      return { ok: false, error: `未知眼型「${es}」，可选：${[...VALID_EYE_STYLES].join("、")}` };
    }
    features.eyeStyle = es;
    changed.push(`眼型：${labelOf("eyeStyle", es)}`);
  }
  if (args.eyeColor !== undefined) {
    const c = String(args.eyeColor).trim();
    if (!isHexColor(c)) return { ok: false, error: `瞳色必须是合法十六进制色值，收到：${c}` };
    features.eyeColor = c;
    changed.push(`瞳色：${c}`);
  }
  if (args.eyeColorRight !== undefined) {
    const c = String(args.eyeColorRight).trim();
    if (c === "" || c === "sync" || c === "none") {
      delete features.eyeColorRight;
      changed.push("双眸同色");
    } else if (!isHexColor(c)) {
      return { ok: false, error: `右眼瞳色必须是合法十六进制色值（或传 sync 恢复同色），收到：${c}` };
    } else {
      features.eyeColorRight = c;
      changed.push(`右眼异色瞳：${c}`);
    }
  }
  if (args.mouthStyle !== undefined) {
    const ms = String(args.mouthStyle).trim();
    if (!VALID_MOUTH_STYLES.has(ms)) {
      return { ok: false, error: `未知嘴型「${ms}」，可选：${[...VALID_MOUTH_STYLES].join("、")}` };
    }
    features.mouthStyle = ms;
    changed.push(`嘴型：${labelOf("mouthStyle", ms)}`);
  }
  if (args.blush !== undefined) {
    features.blush = Boolean(args.blush);
    changed.push(`腮红：${features.blush ? "开启" : "关闭"}`);
  }
  if (args.hairColor !== undefined) {
    const c = String(args.hairColor);
    if (!isHexColor(c)) return { ok: false, error: `发色必须是合法十六进制色值（如 #42587a），收到：${c}` };
    outfit.hairColor = c;
    changed.push(`发色：${c}`);
  }
  if (args.innerColor !== undefined) {
    const c = String(args.innerColor);
    if (!isHexColor(c)) return { ok: false, error: `内衣色必须是合法十六进制色值，收到：${c}` };
    outfit.innerColor = c;
    changed.push(`内衣色：${c}`);
  }

  const singleSlots: Array<[string, string, string]> = [
    ["hairStyle", "hairStyle", "发型"],
    ["top", "top", "上衣"],
    ["bottom", "bottom", "下装"],
    ["shoes", "shoes", "鞋子"],
    ["innerwear", "innerwear", "内衣"],
    ["tailAcc", "tailAcc", "尾巴"],
    ["wristAcc", "wristAcc", "腕饰"],
    ["handAcc", "handAcc", "手持道具"],
  ];
  for (const [argKey, outfitKey, label] of singleSlots) {
    if (args[argKey] === undefined) continue;
    const val = String(args[argKey]).trim();
    if (!isSafePartId(val)) {
      return { ok: false, error: `${label}编号「${val}」格式非法（仅允许字母/数字/下划线/短横线）` };
    }
    if ((outfitKey==="top"||outfitKey==="bottom") && outfit[outfitKey]!==val) {
      outfit[outfitKey+"Color"]=originalDye(outfitKey,val);
    }
    outfit[outfitKey] = val;
    changed.push(`${label}：${val}`);
  }

  for(const slot of ["top","bottom"] as const){
    const key=slot+"Color";
    if(args[key]===undefined)continue;
    const name=slot==="top"?"上衣":"下装";
    if(!originalDye(slot,outfit[slot]))return {ok:false,error:name+"未穿戴或为固定配色"};
    const color=String(args[key]);
    if(!/^#[0-9a-f]{6}$/i.test(color))return {ok:false,error:name+"配色请使用 #RRGGBB"};
    outfit[key]=color;
    changed.push(name+"配色："+color);
  }

  const multiSlots: Array<[string, string, string]> = [
    ["headwear", "headwear", "头饰"],
    ["faceAcc", "faceAcc", "面部配饰"],
    ["neckAcc", "neckAcc", "颈部配饰"],
    ["backAcc", "backAcc", "背部配饰"],
    ["waistAcc", "waistAcc", "腰部配饰"],
  ];
  for (const [argKey, outfitKey, label] of multiSlots) {
    if (args[argKey] === undefined) continue;
    const parsed = parseMultiSlot(args[argKey], label);
    if (!parsed.ok) return parsed;
    outfit[outfitKey] = parsed.value;
    changed.push(`${label}：${parsed.value.join("、") || "清空"}`);
  }

  if(args.pattern!==undefined){
    try{
      const custom=patterns(outfit.customParts);
      if(typeof args.pattern!=="string")return {ok:false,error:"pattern 须为图纸 JSON 字符串或要卸下的槽名"};
      if(Object.hasOwn(slots,args.pattern)){
        const slot=args.pattern as CustomSlot;
        delete custom[slot];
        changed.push("卸下自制"+slots[slot]);
      }else{
        const part=parsePattern(args.pattern);
        custom[part.slot]=part;
        changed.push("自制"+slots[part.slot]+"："+part.name);
      }
      outfit.customParts=patterns(custom);
    }catch(e){return {ok:false,error:String(e)}}
  }
  if (changed.length === 0) {
    return {
      ok: false,
      error: "请至少指定 preset 或一个要更换的外观项（体型/五官/发型/服装/配饰）",
    };
  }

  const normalized = normalizeAppearance(next);
  return {
    ok: true,
    next: normalized,
    changed,
    summary: describeAppearance(normalized),
  };
}

// ============================================================
// AI 视觉图鉴（优先 3D 灰模拼图，缺失时自动降级色卡图鉴）
// ============================================================

const xml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

function renderFallbackContactSheetSvg(category: WardrobeCategory): string {
  const items = catalogItemsForCategory(category).filter((i) => i.id !== "none");
  const cols = 4;
  const cardW = 182;
  const cardH = 82;
  const gap = 10;
  const padX = 16;
  const headerH = 54;
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const width = padX * 2 + cols * cardW + (cols - 1) * gap;
  const height = headerH + rows * cardH + (rows - 1) * gap + 20;
  const fontStack = "Microsoft YaHei, PingFang SC, Noto Sans CJK SC, sans-serif";

  const cards = items.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = headerH + row * (cardH + gap);
    const slotTag = item.slot ? `${item.slot}` : item.tag ?? "";
    return `<g transform="translate(${x} ${y})">
      <rect width="${cardW}" height="${cardH}" rx="8" fill="#fffaf0" stroke="#c9bfa8" stroke-width="1.2"/>
      <rect x="10" y="12" width="44" height="58" rx="6" fill="#ece8dc" stroke="#b8b09c" stroke-width="1"/>
      <circle cx="32" cy="30" r="10" fill="#b8bcc4" stroke="#6d7380" stroke-width="1"/>
      <rect x="20" y="42" width="24" height="22" rx="4" fill="${xml(item.color)}" stroke="#4a4e57" stroke-width="1"/>
      <text x="64" y="30" font-size="13" font-weight="bold" fill="#2b2d30">${xml(item.name)}</text>
      <text x="64" y="49" font-size="11" fill="#596273">${xml(item.id)}</text>
      ${slotTag ? `<text x="64" y="66" font-size="10" fill="#8a7456">${xml(slotTag)}</text>` : ""}
    </g>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <g font-family="${fontStack}">
      <rect width="${width}" height="${height}" fill="#f3efdf"/>
      <rect width="${width}" height="44" fill="#263f38"/>
      <text x="16" y="28" font-size="16" font-weight="bold" fill="#fff9e7">衣柜图鉴 · ${xml(CATEGORY_LABELS[category])}（共 ${items.length} 项）</text>
      ${cards}
    </g>
  </svg>`;
}

export function renderWardrobeSheetPng(category: WardrobeCategory): {
  png: Buffer;
  source: "3d_mannequin" | "catalog_card";
  textSummary: string;
} {
  const items = catalogItemsForCategory(category).filter((i) => i.id !== "none");
  const textSummary = items.map((i) => `${i.id}(${i.name}${i.slot ? `/${i.slot}` : ""})`).join("、");
  const cachedPath = join(WARDROBE_ASSET_DIR, `${category}.png`);
  if (existsSync(cachedPath)) {
    try {
      const buf = readFileSync(cachedPath);
      if (buf.length > 64 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return { png: buf, source: "3d_mannequin", textSummary };
      }
    } catch {
      // 读盘失败则降级生成色卡图鉴
    }
  }
  const svg = renderFallbackContactSheetSvg(category);
  const png = new Resvg(svg, {
    fitTo: { mode: "width", value: 780 },
    font: { loadSystemFonts: true, defaultFontFamily: "Microsoft YaHei" },
  }).render().asPng();
  return { png, source: "catalog_card", textSummary };
}

/** 接收前端灰模人偶生成的 3D 拼图 PNG 并落盘到 assets/wardrobe/<category>.png（可选同步动态部件元数据） */
export function saveWardrobeSheetPng(
  category: string,
  dataUrl: string,
  items?: WardrobeCatalogItem[],
): { ok: true; category: WardrobeCategory; bytes: number } | { ok: false; error: string } {
  if (!isWardrobeCategory(category)) {
    return { ok: false, error: `未知图鉴分类「${category}」，可选：${WARDROBE_CATEGORIES.join("、")}` };
  }
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    return { ok: false, error: "dataUrl 必须是合法的 image/png base64 数据" };
  }
  const buf = Buffer.from(match[1]!, "base64");
  if (buf.length < 64 || buf.length > 2 * 1024 * 1024) {
    return { ok: false, error: `PNG 大小超出允许范围（${buf.length} bytes）` };
  }
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return { ok: false, error: "文件内容不是合法 PNG 头" };
  }
  mkdirSync(WARDROBE_ASSET_DIR, { recursive: true });
  writeFileSync(join(WARDROBE_ASSET_DIR, `${category}.png`), buf);
  if (Array.isArray(items) && items.length > 0) {
    mergeDynamicCatalog(category, items);
  }
  return { ok: true, category, bytes: buf.length };
}

// ============================================================
// 角色 / NPC 3D 全身定妆照缓存（供 mirror 照镜子 & see 同图人物栏使用）
// ============================================================

export function saveActorPortraitPng(
  actorId: string,
  dataUrl: string,
): { ok: true; actorId: string; bytes: number } | { ok: false; error: string } {
  const id = actorId.trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    return { ok: false, error: `非法的角色编号「${actorId}」` };
  }
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    return { ok: false, error: "dataUrl 必须是合法的 image/png base64 数据" };
  }
  const buf = Buffer.from(match[1]!, "base64");
  if (buf.length < 64 || buf.length > 2 * 1024 * 1024) {
    return { ok: false, error: `PNG 大小超出允许范围（${buf.length} bytes）` };
  }
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return { ok: false, error: "文件内容不是合法 PNG 头" };
  }
  mkdirSync(WARDROBE_PORTRAIT_DIR, { recursive: true });
  writeFileSync(join(WARDROBE_PORTRAIT_DIR, `${id}.png`), buf);
  return { ok: true, actorId: id, bytes: buf.length };
}

export function readActorPortraitPng(actorId: string): Buffer | null {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(actorId)) return null;
  const p = join(WARDROBE_PORTRAIT_DIR, `${actorId}.png`);
  if (!existsSync(p)) return null;
  try {
    const buf = readFileSync(p);
    if (buf.length > 64 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return buf;
    }
  } catch {
    return null;
  }
  return null;
}

export function listCachedPortraitIds(): string[] {
  if (!existsSync(WARDROBE_PORTRAIT_DIR)) return [];
  try {
    return readdirSync(WARDROBE_PORTRAIT_DIR)
      .filter((f) => f.endsWith(".png"))
      .map((f) => f.slice(0, -4));
  } catch {
    return [];
  }
}

/** 照镜子：优先返回前端实时拍下的 3D 正反全身照，无头运行时自动生成穿搭卡 PNG */
export function renderMirrorPortraitPng(
  actorId: string,
  name: string,
  appearance: unknown,
): { png: Buffer; source: "3d_portrait" | "outfit_card"; summary: string } {
  const summary = describeAppearance(appearance);
  const cached = readActorPortraitPng(actorId);
  if (cached) {
    return { png: cached, source: "3d_portrait", summary };
  }
  const vis = extractVisualAppearance(appearance);
  const fontStack = "Microsoft YaHei, PingFang SC, Noto Sans CJK SC, sans-serif";
  const lines = summary.split(" · ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="240" viewBox="0 0 460 240">
    <g font-family="${fontStack}">
      <rect width="460" height="240" fill="#f3efdf"/>
      <rect width="460" height="40" fill="#263f38"/>
      <text x="16" y="26" font-size="15" font-weight="bold" fill="#fff9e7">镜前外观预览 · ${xml(name)}</text>
      <rect x="18" y="56" width="116" height="162" rx="10" fill="#2b3240" stroke="#c9bfa8" stroke-width="1.5"/>
      <circle cx="76" cy="100" r="24" fill="${xml(vis.skinColor)}" stroke="#3b3532" stroke-width="1.2"/>
      <path d="M 52 100 A 24 24 0 0 1 100 100 Z" fill="${xml(vis.hairColor)}"/>
      <rect x="46" y="128" width="60" height="72" rx="10" fill="${xml(vis.topColor)}" stroke="#fffaf0" stroke-opacity=".4" stroke-width="1.2"/>
      ${lines.slice(0, 7).map((ln, i) => `<text x="150" y="${78 + i * 21}" font-size="12" fill="#2b2d30">${xml(ln)}</text>`).join("")}
      <text x="150" y="220" font-size="10" fill="#7a7468">提示：打开网页端后会自动同步 3D 正反全身实拍图</text>
    </g>
  </svg>`;
  const png = new Resvg(svg, {
    fitTo: { mode: "width", value: 460 },
    font: { loadSystemFonts: true, defaultFontFamily: "Microsoft YaHei" },
  }).render().asPng();
  return { png, source: "outfit_card", summary };
}

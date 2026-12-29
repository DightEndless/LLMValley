import { createGroundShadowTexture, groundShadow, shadowScale, shadowY, townShadowY } from "./ground-shadow.ts";
import { sceneHeight } from "./scene-height.ts";
import { mascotPose } from "./mascot-motion.ts";
import { leisureKind, sitsFor } from "./leisure-motion.ts";
import { lifeKind, roomSpots, nearestSpot, restMesh, heldMeal, biteAt, type RestSpot, type Snack } from "./life-motion.ts";
import { SocialPlayback, socialPose, type SocialLine } from "./social-motion.ts";
import { phonePose } from "./phone-motion.ts";
import { ActionCues } from "./action-cues.ts";
import { dutyFor, dutyLabel } from "./npc-motion.ts";
import { originalDye } from "./cloth-dye.ts";
import { bindLocomotion, gaitFor } from "./human-motion.ts";
import { isChopping, labels, workKind, workPose, workPhase, toolEffect, type WorkKind } from "./work-motion.ts";
// ============================================================
// 3D 精细体素角色统一驱动器（VoxelCharacterSystem）
//
// 全面替代旧 2D 纸片人方案：
// - 支持 3 套 3D 体素身体：human（2.5/3/4头身全关节人偶）/ orca（虎鲸）/ crab（螃蟹）
// - 真 3D 360° 丝滑转向 + 实时投影 + 脚底柔和光环
// - 60 FPS 程序化骨骼动画（走路摆臂迈腿 / 呼吸微动 / 举起 3D 农具干活 / 转台预览）
// - 完整保留原 PaperCharacterSystem 对外接口，零侵入对接 renderer.ts 与 main.ts
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import {
  defaultAppearance,
  cardinalToFacing4,
  type Appearance,
  type ExpressionId,
  type Facing4,
} from "./skeleton.ts";
import {
  createVoxelHumanRig,
  type VoxelHumanRig,
} from "./voxel-human.ts";
import {
  createVoxelOrcaRig,
  createVoxelCrabRig,
  createVoxelTool,
  createVoxelEmotionMark,
  type VoxelMascotRig,
} from "./voxel-mascots.ts";
import type {
  BotMapId,
  BotMoodId,
  BotRenderState,
  RenderActionStep,
  RenderNpc,
  SpriteSheetConfig,
} from "./billboard.ts";
import { waterRevealAt } from "../../shared/water-playback.ts";
import { CharacterSeparationSolver, type SeparationInput } from "./separation.ts";

export type { BotMapId, BotMoodId, BotRenderState, RenderActionStep, RenderNpc, SpriteSheetConfig };

/** 同步成功后忽略晚到旧轮询包的冷却时间（毫秒） */
const POST_SYNC_COOLDOWN_MS = 1000;

interface VoxelActor {
  id: string;
  /** 是否为原生镇民 NPC（淡青脚底光环，不参与工坊换装编辑） */
  isNpc: boolean;
  servicePlace?: string;
  elder?: boolean;
  root: THREE.Group;
  /** 独立迎镜倾角容器：在 modelHost 外部做 X 轴微仰，无论角色朝哪转都微微面向镜头 */
  tiltHost: THREE.Group;
  modelHost: THREE.Group;
  /** 世界朝向情绪符号容器：直接挂在 root 上，永不随角色转身或左右镜像翻转 */
  emotionHost: THREE.Group;
  hasEmotionMark: boolean;
  shadow: THREE.Mesh;
  footRing: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
  lastBadgeKey: string;

  standingVoxels: number;
  humanRig: VoxelHumanRig | null;
  motion?: ReturnType<typeof bindLocomotion>;
  workFx?: ReturnType<typeof toolEffect>;
  workStart: number;
  rhythm: number;
  mascotRig: VoxelMascotRig | null;
  toolKey: string;
  home?: BotRenderState["homeAssignment"];
  furniture: THREE.Group;
  seat: number;
  still: number;
  spot?: RestSpot;
  builtAppKey: string;

  /** 最近一次后端下发的静态所在地图 */
  map: BotMapId | undefined;
  /** 结合动作时间线实时插值后的有效地图（用于精确控制当前视图可见性） */
  effectiveMap: BotMapId | undefined;
  /** 后端下发的动作时间线 */
  timeline: RenderActionStep[];
  /** LLM 情绪状态 */
  mood: BotMoodId | undefined;
  /** LLM 独白文本与展示计时 */
  lastRawThought: string;
  thoughtText: string;
  thoughtUntilSec: number;
  /** 双人对话发言与展示计时 */
  lastSpeechKey: string;
  relationships?: BotRenderState["relationships"];
  spokenAt?: number;
  speechText: string;
  speechAtGameMin: number;
  speechUntilSec: number;
  currX: number;
  currZ: number;
  targetX: number;
  targetZ: number;
  currYaw: number;
  targetYaw: number;
  facing4: Facing4;
  activity: string;
  appearance: Appearance;
  /** 上次已应用的后端外观 JSON 快照（用于按 bot 增量比对） */
  lastServerAppJson: string | null;
  /** 单调递增的本地编辑版本号，防止并发/防抖期间被旧轮询覆写闪回 */
  localEditVersion: number;
  /** 是否有尚未同步完成（防抖等待或 POST 飞行中）的本地编辑 */
  pendingLocalEdit: boolean;
  /** POST 成功后的短暂冷却截止时间，防止飞行中的旧 /api/state 回包闪回 */
  syncedCooldownUntil: number;
  walkPhase: number;
  /** 自然眨眼与空闲轻微转头张望状态 */
  nextBlinkAt: number;
  blinkStartAt: number;
  nextLookAt: number;
  lookTargetYaw: number;
  lookCurrYaw: number;
}

function cloneAppearance(app: Appearance): Appearance {
  return {
    ...app,
    exclusiveTags: Array.isArray(app.exclusiveTags) ? [...app.exclusiveTags] : undefined,
    stretch: { ...app.stretch },
    features: { ...app.features },
    outfit: { ...app.outfit },
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 当后端 NPC 尚未传完整 appearance 时，按 ageGroup 与 id 哈希生成干净差异化的默认体素穿搭 */
function buildDefaultNpcAppearance(b: BotRenderState): Appearance {
  const h = hashString(b.id || b.name || "npc");
  const base = defaultAppearance();
  const isChild = b.ageGroup === "child";
  const isElder = b.ageGroup === "elder";
  const isMale = b.gender === "male";

  const skins = ["#fff0e5", "#fde3cf", "#f0c9a8", "#d9a579"];
  const hairColors = isElder
    ? ["#dce2ec", "#c4cbd6", "#b2b9c7"]
    : ["#3d322c", "#5b4234", "#42587a", "#784c32", "#a86c3d", "#2c3442", "#6e4e6e", "#3c6252"];
  const maleHairs: Appearance["outfit"]["hairStyle"][] = ["short", "whale_short", "art_long", "guofeng_long"];
  const femaleHairs: Appearance["outfit"]["hairStyle"][] = ["bob", "long", "twintails", "noble_long", "dragon_long"];
  const childHairs: Appearance["outfit"]["hairStyle"][] = isMale ? ["short", "whale_short"] : ["bob", "twintails"];

  const maleTops = ["plaid_shirt", "sweater", "overalls", "cardigan", "hoodie", "denim_jacket", "casual_suit"];
  const femaleTops = ["sweater", "cardigan", "dress", "overalls", "plaid_shirt", "hoodie", "tshirt"];
  const childTops = ["overalls", "hoodie", "tshirt", "sweater"];
  const bottoms = ["jeans", "cargo_pants", "pants", "shorts"];
  const shoesList = ["boots", "sneakers", "canvas_shoes", "mary_janes", "dress_shoes"];
  const eyeCols = ["#3a2e39", "#4a5d7c", "#7a4e2e", "#3b6e5c", "#5d4b7a"];

  const top = isChild
    ? childTops[h % childTops.length]!
    : isMale
      ? maleTops[h % maleTops.length]!
      : femaleTops[h % femaleTops.length]!;
  const isOnePiece = top === "dress" || top === "overalls";
  const bottom = isOnePiece ? "none" : bottoms[(h >>> 4) % bottoms.length]!;
  const hairStyle = isChild
    ? childHairs[(h >>> 2) % childHairs.length]!
    : isMale
      ? maleHairs[(h >>> 2) % maleHairs.length]!
      : femaleHairs[(h >>> 2) % femaleHairs.length]!;

  return {
    ...base,
    gender: b.gender ?? "female",
    body: "human",
    proportion: isChild ? "chibi25" : "ratio3",
    worldHeight: isChild ? 1.42 : isElder ? 1.76 : 1.82 + ((h % 7) - 3) * 0.02,
    skin: skins[(h >>> 6) % skins.length]!,
    faceShape: isChild ? "chibi" : isMale ? "oval" : "round",
    features: {
      ...base.features,
      eyeStyle: isChild ? "round" : isMale ? "sharp" : "almond",
      eyeColor: eyeCols[(h >>> 8) % eyeCols.length]!,
      mouthStyle: isChild ? "smile" : isElder ? "line" : "smile",
      blush: isChild || !isMale,
    },
    outfit: {
      ...base.outfit,
      hairStyle,
      hairColor: hairColors[(h >>> 10) % hairColors.length]!,
      innerwear: isMale ? "male_trunks" : "female_set",
      top,
      bottom,
      shoes: shoesList[(h >>> 12) % shoesList.length]!,
      headwear: isChild && (h % 3 === 0) ? ["straw_hat"] : "none",
      faceAcc: isElder && (h % 2 === 0) ? ["glasses"] : "none",
    },
  };
}

/** 将后端下发的未知结构外观安全合并到默认外观上，防止缺字段报错 */
export function normalizeAppearance(
  raw: unknown,
  fallbackBase?: Appearance,
  ageGroup?: string,
): Appearance | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const base = fallbackBase ? cloneAppearance(fallbackBase) : defaultAppearance();
  const stretch =
    obj.stretch && typeof obj.stretch === "object" && !Array.isArray(obj.stretch)
      ? { ...base.stretch, ...(obj.stretch as Partial<Appearance["stretch"]>) }
      : { ...base.stretch };
  const features =
    obj.features && typeof obj.features === "object" && !Array.isArray(obj.features)
      ? { ...base.features, ...(obj.features as Partial<Appearance["features"]>) }
      : { ...base.features };
  const outfit =
    obj.outfit && typeof obj.outfit === "object" && !Array.isArray(obj.outfit)
      ? { ...base.outfit, ...(obj.outfit as Partial<Appearance["outfit"]>) }
      : { ...base.outfit };
  // Older saves may name a garment without a color. Do not borrow the mannequin's dye.
  const item=obj.outfit as Partial<Appearance["outfit"]>|undefined;
  if(item?.top && !item.topColor)outfit.topColor=originalDye("top",item.top)??outfit.topColor;
  if(item?.bottom && !item.bottomColor)outfit.bottomColor=originalDye("bottom",item.bottom)??outfit.bottomColor;
  const exclusiveTags = Array.isArray(obj.exclusiveTags)
    ? obj.exclusiveTags.filter((t): t is string => typeof t === "string")
    : base.exclusiveTags;
  const merged: Appearance = {
    ...base,
    ...(obj as Partial<Appearance>),
    exclusiveTags,
    stretch,
    features,
    outfit,
  };
  // 童体型兜底：若 ageGroup === "child" 且未显式指定身高/头身比，自动缩放至童体型
  if (ageGroup === "child") {
    if (typeof obj.worldHeight !== "number") merged.worldHeight = 1.42;
    if (typeof obj.proportion !== "string") merged.proportion = "chibi25";
  }
  return merged;
}

export type CharacterViewMode =
  | "farm"
  | "north_annex"
  | "town"
  | "beach"
  | "lake"
  | "forest"
  | "mountain"
  | "mine"
  | "house"
  | `in_${string}`;

function isMapVisibleInView(map: BotMapId | undefined, viewMode: CharacterViewMode): boolean {
  if (viewMode === "mine") return false;
  if (viewMode === "house" || viewMode.startsWith("in_")) {
    return map === viewMode;
  }
  if (viewMode === "north_annex") return map === "north_annex";
  if (viewMode === "town") return map === "town";
  if (viewMode === "beach") return map === "beach";
  if (viewMode === "lake") return map === "lake";
  if (viewMode === "forest") return map === "forest";
  if (viewMode === "mountain") return map === "mountain" || map === "mine";
  return map === undefined || map === "farm";
}

function moodToExpression(mood: BotMoodId): ExpressionId {
  switch (mood) {
    case "happy":
      return "happy";
    case "angry":
      return "angry";
    case "cry":
      return "sad";
    case "question":
      return "question";
    case "sleepy":
      return "sleepy";
    case "shy":
      return "shy";
    case "dizzy":
      return "derpy";
    case "calm":
    default:
      return "neutral";
  }
}

function stepToWorkActivity(step: RenderActionStep): string {
  if (isChopping(step)) return labels.chop;
  const hint = `${step.type ?? ""} ${step.desc ?? ""}`.toLowerCase();
  if (hint.includes("till") || hint.includes("开垦") || hint.includes("锄")) return "开垦";
  if (hint.includes("water") || hint.includes("浇水")) return "浇水";
  if (hint.includes("plant") || hint.includes("sow") || hint.includes("播种")) return "播种";
  if (hint.includes("harvest") || hint.includes("收获") || hint.includes("采收")) return "收获";
  if (hint.includes("fish") || hint.includes("钓鱼") || hint.includes("钓")) return "钓鱼";
  if (hint.includes("mine") || hint.includes("挖矿") || hint.includes("采矿")) return "挖矿";
  if (hint.includes("forage") || hint.includes("采集") || hint.includes("摘")) return "采集";
  return step.desc?.trim() || "";
}

const BUBBLE_LEADING_PREFIX_RE =
  /^(?:换上?常服|穿好[^，、；。]{1,8}|早早|上午|下午|傍晚|正午|清晨|周日|周末|雨天|晴天|冬日|夏日|秋日|春日|下午太阳偏西[，,]?|正午海滩暴晒[，,]?)+/u;
const BUBBLE_LOCATION_PREFIX_RE =
  /^(?:在|去|回|来|到|守在|留在|站在|靠在|坐[在到]?|躲去|下山去|进镇去?|跑去|亲自去|拎着[^，、；。]{1,8}(?:去|回))?(?:海湾镇|中心广场|广场喷泉边|广场边缘|广场|海滩码头|码头栈桥|码头|石灯塔底层|石灯塔|灯塔底层|塔底|塔内|渔夫小屋|林间湖|湖畔北岸|湖边|森林小木屋门前|森林小木屋|东侧森林|森林|林区|山区|矿洞|农舍|牧场小院|温暖的小院里?|小院|麦金百货|红砖酒馆|白石铁艺|木木木匠铺|木匠铺|语花玻璃温室|语花花圃|语花温室|语花|花店|温室|温蒂诊所|诊所|瓦特工坊|水车磨坊|磨坊|石砖图书馆|图书馆|钟楼市政厅|市政厅|河东|前厅|里屋|后厨|吧台|盥洗台|窗边|门口|门前)[的边旁里内上前中]?/u;

function simplifySceneActivity(raw: string): string {
  let text = raw.replace(/\s+/g, "").trim();
  if (!text) return "";
  // 按第一个分句收束，避免长句塞爆头顶气泡
  const clauses = text.split(/[，、；。！!？?]/u).map((c) => c.trim()).filter(Boolean);
  text = clauses[0] ?? text;
  if (text.length <= 2 && clauses[1]) text = clauses[1];
  // 去掉在 3D 场景中已经肉眼可见的地名与冗余时间/换衣前缀
  for (let i = 0; i < 3; i++) {
    const next = text
      .replace(BUBBLE_LEADING_PREFIX_RE, "")
      .replace(BUBBLE_LOCATION_PREFIX_RE, "")
      .replace(/^[的里边旁上前中]+/u, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  if (!text) text = clauses[0] ?? raw.trim();
  return text.length > 10 ? `${text.slice(0, 9)}…` : text;
}

function formatCompactActivity(raw: string, step?: RenderActionStep | null): string {
  if (step && isChopping(step)) return labels.chop;
  const src = `${step?.desc ?? ""} ${step?.type ?? ""} ${raw ?? ""}`.trim();
  if (!src) return "";
  const lower = src.toLowerCase();
  if (lower.includes("开垦") || lower.includes("till")) return "开垦";
  if (lower.includes("浇水") || lower.includes("water")) return "浇水";
  if (lower.includes("播种") || lower.includes("plant") || lower.includes("sow")) return "播种";
  if (lower.includes("收获") || lower.includes("harvest")) return "收获";
  if (lower.includes("钓鱼") || lower.includes("fish")) return "钓鱼";
  if (lower.includes("挖矿") || lower.includes("采矿") || lower.includes("mine")) return "挖矿";
  if (lower.includes("采集") || lower.includes("forage")) return "采集";
  if (lower.includes("买") || lower.includes("购") || lower.includes("buy")) return "采购";
  if (lower.includes("卖") || lower.includes("售") || lower.includes("sell")) return "出货";
  if (lower.includes("吃") || lower.includes("餐") || lower.includes("eat")) return "用餐";
  if (lower.includes("睡") || lower.includes("休息") || lower.includes("sleep") || lower.includes("rest")) {
    return "休息";
  }
  if (lower.includes("集市")) return "逛集市";
  if (
    lower.includes("赶路") ||
    lower.includes("前往") ||
    lower.includes("walk") ||
    lower.includes("move") ||
    lower.includes("travel") ||
    (step?.path && step.path.length >= 2)
  ) {
    return "赶路";
  }
  const clean = (step?.desc?.trim() || raw.trim()).replace(/\s+/g, "");
  if (!clean || clean === "空闲" || clean === "空闲漫步" || clean === "idle") return "";
  return simplifySceneActivity(clean);
}

function truncateThought(raw: string, maxChars = 20): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length > maxChars ? `${clean.slice(0, maxChars - 1)}…` : clean;
}

interface TimelineSample {
  x: number;
  z: number;
  map: BotMapId | undefined;
  vx: number;
  vz: number;
  walking: boolean;
  working: boolean;
  workActivity: string;
  step: RenderActionStep;
  workWindow?: { startedAt: number; until: number };
}

/** 根据平滑游戏时钟（分钟）从动作时间线中采样当前实时位置、地图与动作状态 */
function sampleTimeline(
  timeline: RenderActionStep[],
  gameTimeMin: number,
  fallbackMap: BotMapId | undefined,
): TimelineSample | null {
  if (!timeline || timeline.length === 0) return null;

  let activeStep: RenderActionStep | null = null;
  for (let i = timeline.length - 1; i >= 0; i--) {
    const s = timeline[i]!;
    if (gameTimeMin >= s.startedAt && gameTimeMin <= s.until) {
      activeStep = s;
      break;
    }
  }
  if (!activeStep) return null;

  // 1. 优先按 path 平滑行走插值（支持跨地图在出口消失、目标图入口走入）
  if (activeStep.path && activeStep.path.length >= 2) {
    const pts = activeStep.path;
    if (gameTimeMin <= pts[0]!.at) {
      const p = pts[0]!;
      return {
        x: p.x + 0.5,
        z: p.y + 0.5,
        map: p.map ?? fallbackMap,
        vx: 0,
        vz: 0,
        walking: false,
        working: false,
        workActivity: "",
        step: activeStep,
      };
    }
    const last = pts[pts.length - 1]!;
    if (gameTimeMin >= last.at) {
      return {
        x: last.x + 0.5,
        z: last.y + 0.5,
        map: last.map ?? fallbackMap,
        vx: 0,
        vz: 0,
        walking: false,
        working: false,
        workActivity: "",
        step: activeStep,
      };
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i]!;
      const p1 = pts[i + 1]!;
      if (gameTimeMin >= p0.at && gameTimeMin <= p1.at) {
        const span = p1.at - p0.at;
        const alpha = span > 1e-5 ? Math.max(0, Math.min(1, (gameTimeMin - p0.at) / span)) : 1;
        if (p0.map !== p1.map) {
          // 跨地图过渡段：前半段在旧图出口淡出，后半段直接从新图入口出现
          const useNext = alpha >= 0.5;
          const p = useNext ? p1 : p0;
          return {
            x: p.x + 0.5,
            z: p.y + 0.5,
            map: p.map,
            vx: 0,
            vz: 0,
            walking: true,
            working: false,
            workActivity: "",
            step: activeStep,
          };
        }
        const vx = p1.x - p0.x;
        const vz = p1.y - p0.y;
        return {
          x: p0.x + vx * alpha + 0.5,
          z: p0.y + vz * alpha + 0.5,
          map: p0.map ?? fallbackMap,
          vx,
          vz,
          walking: Math.hypot(vx, vz) > 0.01,
          working: false,
          workActivity: "",
          step: activeStep,
        };
      }
    }
  }

  if (activeStep.tiles?.length) {
    const tiles = activeStep.tiles;
    let index = 0;
    while (index + 1 < tiles.length && gameTimeMin >= tiles[index + 1]!.at) index++;
    const tile = tiles[index]!, previous = tiles[Math.max(0,index - 1)]!;
    const reveal = waterRevealAt(activeStep,index);
    const alpha = index === 0 || reveal <= tile.at ? 1 : Math.min(1,(gameTimeMin - tile.at) / (reveal - tile.at));
    const walking = alpha < 1;
    return {x:previous.x + (tile.x - previous.x) * alpha + 0.5,
      z:previous.y + (tile.y - previous.y) * alpha + 0.5,
      map: (tile.map ?? fallbackMap) as BotMapId, vx:walking ? tile.x - previous.x : 0,
      vz:walking ? tile.y - previous.y : 0, walking,working:!walking,
      workWindow: { startedAt: reveal, until: tiles[index+1]?.at ?? activeStep.until },
      workActivity:stepToWorkActivity(activeStep),step:activeStep};
  }

  return null;
}

function facing4ToYaw(f: Facing4): number {
  switch (f) {
    case "frontRight":
      return 0.42;
    case "frontLeft":
      return -0.42;
    case "backRight":
      return Math.PI - 0.42;
    case "backLeft":
      return -Math.PI + 0.42;
  }
}

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}


function disposeGroup(g: THREE.Group): void {
  g.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
  while (g.children.length > 0) {
    g.remove(g.children[0]!);
  }
}

export class VoxelCharacterSystem {
  readonly group = new THREE.Group();
  readonly actionCues = new ActionCues();
  private actors = new Map<string, VoxelActor>();
  private readonly separation = new CharacterSeparationSolver();
  private readonly shadowTexture: THREE.CanvasTexture;
  private viewMode: CharacterViewMode = "farm";
  /** 角色工坊是否处于打开状态（打开时礼让手动表情预览，不被后端 mood 覆盖） */
  private studioOpen = false;
  /** 最近一帧的累计运行秒数（供独白气泡计时） */
  private lastElapsedSec = 0;
  /** 尚未收到任何 bot 时的默认外观兜底 */
  private fallbackAppearance: Appearance = defaultAppearance();
  /** 当前在工坊中选中的 botId（为空时默认首个 bot） */
  private selectedBotId: string | null = null;
  /** 工坊预览覆盖的目标 botId（为空时默认当前选中/首个 bot） */
  private previewBotId: string | null = null;
  private facingOverride: Facing4 | null = null;
  private activityOverride: string | null = null;
  private stageSpotOverride: { x: number; z: number } | null = null;
  private turntableOverride = false;
  private spots = new Map<string, RestSpot[]>();
  private anvils = new Map<string, {x:number;z:number}>();
  setRoomFurniture(id: string, furniture: Parameters<typeof roomSpots>[0], upgraded=false) {
    this.spots.set(id, roomSpots(furniture, id === "house",upgraded,id==="in_forest_cabin"));
    const anvil = furniture.find(f => f.type === "anvil");
    if (anvil) this.anvils.set(id, {x:anvil.x+anvil.w/2,z:anvil.y+anvil.h/2});
    else this.anvils.delete(id);
  }
  setBenches(id: string, props: { type: string; x:number; y:number }[]) {
    this.spots.set(id, props.filter(p => p.type === "bench").map(p => ({
      bed:false, x:p.x+.75, z:p.y+.53, height:.59, yaw:0,
    })));
  }
  private shopPairs = new Map<string, {partnerId:string; start:number; until:number}>();
  private dialogue = new SocialPlayback();
  syncSocialExchanges(lines: SocialLine[], time: number): void {
    this.dialogue.sync(lines, time, this.lastElapsedSec);
  }

  /** 获得物品时的头顶飘出图标队列 */
  private pickupPopups: Array<{
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    botId: string;
    startSec: number;
    durationSec: number;
    offsetX: number;
    baseY: number;
  }> = [];

  constructor() {
    this.group.name = "module:character-voxel-3d";
    this.shadowTexture = createGroundShadowTexture();
  }

  /** 角色获得物品时，在头顶弹出对应物品图标 + 「+N」轻提示 */
  spawnItemPickup(botId: string, itemId: string, itemName: string, delta: number, slotIndex = 0): void {
    const actor = this.actors.get(botId);
    if (!actor || delta === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 64;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;

    const draw = (iconImg?: HTMLImageElement) => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const pillW = 138;
      const pillH = 48;
      const px = (canvas.width - pillW) * 0.5;
      const py = (canvas.height - pillH) * 0.5;

      // 暖金羊皮纸胶囊背景
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 16);
      const grad = ctx.createLinearGradient(0, py, 0, py + pillH);
      grad.addColorStop(0, "rgba(255, 250, 232, 0.96)");
      grad.addColorStop(1, "rgba(248, 228, 178, 0.95)");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "rgba(168, 114, 42, 0.88)";
      ctx.stroke();

      if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(iconImg, px + 10, py + 6, 36, 36);
      } else {
        ctx.fillStyle = "#c98b32";
        ctx.beginPath();
        ctx.arc(px + 28, py + 24, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff8e7";
        ctx.font = "700 16px system-ui, 'Microsoft YaHei', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((itemName || "物").slice(0, 1), px + 28, py + 25);
      }

      ctx.fillStyle = "#4d2b0d";
      ctx.font = `${delta < 0 ? "700 16px" : "800 24px"} system-ui, 'Microsoft YaHei', sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(delta < 0 ? `送出×${-delta}` : `+${delta}`, px + 54, py + 25);
      ctx.restore();
      texture.needsUpdate = true;
    };

    draw();
    if (itemId) {
      const img = new Image();
      img.onload = () => draw(img);
      img.src = `/assets/items/${encodeURIComponent(itemId)}.png`;
    }

    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.1, 0.84, 1);
    sprite.renderOrder = 100;
    const baseY = Math.max(actor.badgeSprite.position.y, (sceneHeight(actor.effectiveMap, actor.appearance.worldHeight) ?? actor.appearance.worldHeight) + 0.65) + 0.8 + (slotIndex % 3) * 0.55;
    // Offset beside the head: the centered indoor-location HUD otherwise covers high pickups.
    const offsetX = 3.2 + (slotIndex % 3) * 0.25;
    sprite.position.set(actor.root.position.x + offsetX, baseY, actor.root.position.z);
    this.group.add(sprite);

    this.pickupPopups.push({
      sprite,
      texture,
      botId,
      startSec: this.lastElapsedSec + slotIndex * 0.8,
      durationSec: 2.8,
      offsetX,
      baseY,
    });
  }

  /** 通知角色系统工坊抽屉是否打开（避免手动调试表情时被后端 mood 自动覆盖） */
  setStudioOpen(open: boolean): void {
    this.studioOpen = open;
  }

  /** 切换当前渲染视图（farm / town / beach / lake），并立即刷新全部角色可见性 */
  setViewMode(mode: CharacterViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.separation.clear();
    this.refreshAllVisibility();
  }

  getViewMode(): CharacterViewMode {
    return this.viewMode;
  }

  /** 设置当前工坊/界面选中的目标 botId */
  setSelectedBotId(botId: string | null): void {
    this.selectedBotId = botId;
  }

  /** 获取当前目标玩家 botId（优先选中的非 NPC 有效 bot，否则返回首个玩家 bot） */
  getPrimaryBotId(): string | null {
    if (this.selectedBotId) {
      const selected = this.actors.get(this.selectedBotId);
      if (selected && !selected.isNpc) return selected.id;
    }
    for (const actor of this.actors.values()) {
      if (!actor.isNpc) return actor.id;
    }
    return null;
  }

  private resolveActor(botId?: string | null, allowNpc = true): VoxelActor | undefined {
    if (botId) {
      const found = this.actors.get(botId);
      if (found && (allowNpc || !found.isNpc)) return found;
    }
    if (this.selectedBotId) {
      const selected = this.actors.get(this.selectedBotId);
      if (selected && (allowNpc || !selected.isNpc)) return selected;
    }
    for (const actor of this.actors.values()) {
      if (!actor.isNpc) return actor;
    }
    return allowNpc ? (this.actors.values().next().value as VoxelActor | undefined) : undefined;
  }

  private isPreviewTarget(actor: VoxelActor): boolean {
    if (actor.isNpc) return false;
    if (!this.stageSpotOverride && !this.facingOverride && !this.activityOverride && !this.turntableOverride) {
      return false;
    }
    const target = this.resolveActor(this.previewBotId, false);
    return target?.id === actor.id;
  }

  expeditionIds=new Set<string>();
  private isActorVisibleInCurrentView(actor: VoxelActor): boolean {
    // 角色工坊打开并在试衣位预览该角色时，临时在当前视图中显示它
    if (this.stageSpotOverride && this.isPreviewTarget(actor)) {
      return true;
    }
    return (actor.isNpc||!this.expeditionIds.has(actor.id)) && isMapVisibleInView(actor.effectiveMap, this.viewMode);
  }

  private refreshAllVisibility(): void {
    for (const actor of this.actors.values()) {
      actor.root.visible = this.isActorVisibleInCurrentView(actor);
    }
  }

  /** 查询指定 bot（默认主 bot）的位置、所在地图与当前可见状态 */
  getActorState(botId?: string): {
    id: string;
    x: number;
    z: number;
    map: BotMapId | undefined;
    visible: boolean;
  } | null {
    const actor = this.resolveActor(botId);
    if (!actor) return null;
    return {
      id: actor.id,
      x: actor.spot ? actor.root.position.x : actor.currX,
      z: actor.spot ? actor.root.position.z : actor.currZ,
      map: actor.effectiveMap,
      visible: actor.root.visible,
    };
  }

  /** 判断指定 bot（默认主 bot）的真实地图是否属于目标视图 */
  isBotInView(botId?: string, viewMode: CharacterViewMode = this.viewMode): boolean {
    const actor = this.resolveActor(botId);
    if (!actor) return false;
    return isMapVisibleInView(actor.effectiveMap, viewMode);
  }

  /** 读取指定玩家 bot（默认当前选中/首个玩家 bot）的外观（供角色工坊 UI 双向绑定，不误读 NPC） */
  getAppearance(botId?: string): Appearance {
    const actor = this.resolveActor(botId, false);
    return actor ? actor.appearance : this.fallbackAppearance;
  }

  /** 获取指定玩家 bot 的当前本地编辑版本号 */
  getAppearanceEditVersion(botId?: string): number {
    const actor = this.resolveActor(botId, false);
    return actor ? actor.localEditVersion : 0;
  }

  /** 实时更新指定玩家 bot 的外观并立即重建 3D 体素网格（严格跳过 NPC，避免误改） */
  setAppearance(next: Appearance, botId?: string): number {
    const actor = this.resolveActor(botId, false);
    if (!actor || actor.isNpc) {
      this.fallbackAppearance = cloneAppearance(next);
      return 0;
    }
    actor.appearance = cloneAppearance(next);
    actor.localEditVersion += 1;
    actor.pendingLocalEdit = true;
    this.rebuildActorMesh(actor);
    return actor.localEditVersion;
  }

  /** 标记指定 bot 的外观已成功同步至后端（仅当版本号仍匹配最新编辑时解除挂起） */
  markAppearanceSynced(
    botId: string | undefined,
    syncedAppearance: Appearance,
    syncedVersion?: number,
  ): void {
    const actor = this.resolveActor(botId);
    if (!actor) return;
    if (syncedVersion !== undefined && syncedVersion !== actor.localEditVersion) {
      // 在 POST 飞行期间用户又进行了新编辑，继续保持挂起保护，绝不解除
      return;
    }
    try {
      actor.lastServerAppJson = JSON.stringify(syncedAppearance);
    } catch {
      // 忽略序列化异常
    }
    actor.pendingLocalEdit = false;
    actor.syncedCooldownUntil = performance.now() + POST_SYNC_COOLDOWN_MS;
  }

  /** 试衣间预览控制：朝向、干活模拟、试衣站位、360°转台、预览目标 botId */
  setPreviewOverrides(opts: {
    botId?: string | null;
    facing?: Facing4 | null;
    activity?: string | null;
    stageSpot?: { x: number; z: number } | null;
    turntable?: boolean;
  }): void {
    const prevStageSpot = this.stageSpotOverride;
    const prevTarget = this.resolveActor(this.previewBotId);

    if ("botId" in opts) this.previewBotId = opts.botId ?? null;
    if ("facing" in opts) this.facingOverride = opts.facing ?? null;
    if ("activity" in opts) this.activityOverride = opts.activity ?? null;
    if ("stageSpot" in opts) this.stageSpotOverride = opts.stageSpot ?? null;
    if ("turntable" in opts) this.turntableOverride = Boolean(opts.turntable);

    // 退出试衣站位时，立即把预览角色瞬移回其真实地图坐标，避免跨场景滑行或残留幽灵角色
    if (prevStageSpot && !this.stageSpotOverride && prevTarget) {
      prevTarget.currX = prevTarget.targetX;
      prevTarget.currZ = prevTarget.targetZ;
      this.separation.resetId(prevTarget.id);
      prevTarget.root.position.set(prevTarget.currX, 0, prevTarget.currZ);
    }

    this.refreshAllVisibility();

    for (const actor of this.actors.values()) {
      const isPreview = this.isPreviewTarget(actor);
      const badgeLabel =
        isPreview && this.stageSpotOverride && !this.activityOverride
          ? ""
          : isPreview
            ? (this.activityOverride ?? formatCompactActivity(actor.activity))
            : formatCompactActivity(actor.activity);
      this.updateBadge(actor, badgeLabel, "activity");
    }
  }

  /** 兼容旧接口占位 */
  loadSpriteSheet(_config: SpriteSheetConfig): void {
    // 3D 体素角色无需精灵表
  }

  sync(bots: BotRenderState[]): void {
    const now = performance.now();
    const seen = new Set<string>();
    for (const b of bots) {
      seen.add(b.id);
      let actor = this.actors.get(b.id);
      const tx = b.x + 0.5;
      const tz = b.y + 0.5;

      if (!actor) {
        const isNpc = Boolean(b.isNpc);
        const npcBase = isNpc ? buildDefaultNpcAppearance(b) : undefined;
        const parsedApp = normalizeAppearance(b.appearance, npcBase, b.ageGroup);
        const initApp = parsedApp
          ? parsedApp
          : isNpc && npcBase
            ? npcBase
            : this.actors.size === 0
              ? cloneAppearance(this.fallbackAppearance)
              : defaultAppearance();
        let serverJson: string | null = null;
        if (parsedApp && b.appearance) {
          try {
            serverJson = JSON.stringify(b.appearance);
          } catch {
            serverJson = null;
          }
        }
        if (b.mood && !this.studioOpen) {
          initApp.expression = moodToExpression(b.mood);
        }
        actor = this.createActor(b.id, isNpc, tx, tz, b.map, initApp, serverJson, b.ageGroup);
        this.actors.set(b.id, actor);
        this.group.add(actor.root);
      } else {
        // 按 bot 独立同步后端外观：只要本地仍有未同步编辑或处于刚同步冷却期内，一律忽略旧轮询快照
        if (b.appearance && !actor.pendingLocalEdit && now >= actor.syncedCooldownUntil) {
          let serverJson: string | null = null;
          try {
            serverJson = JSON.stringify(b.appearance);
          } catch {
            serverJson = null;
          }
          if (serverJson && serverJson !== actor.lastServerAppJson) {
            const npcBase = actor.isNpc ? buildDefaultNpcAppearance(b) : undefined;
            const parsedApp = normalizeAppearance(b.appearance, npcBase, b.ageGroup);
            if (parsedApp) {
              if (b.mood && !this.studioOpen) {
                parsedApp.expression = moodToExpression(b.mood);
              }
              // 若规范化后与当前本地外观已等价（仅因后端字段顺序/缺省字段差异），只更新基准快照不重建
              const sameAsCurrent = JSON.stringify(parsedApp) === JSON.stringify(actor.appearance);
              actor.lastServerAppJson = serverJson;
              if (!sameAsCurrent) {
                actor.appearance = parsedApp;
                this.rebuildActorMesh(actor);
              }
            }
          }
        }

        // 跨地图切换时立刻瞬移到新坐标，避免跨地图长距离 lerp（无时间线驱动时生效）
        const mapChanged = actor.map !== b.map;
        actor.map = b.map;
        if (mapChanged && (!b.timeline || b.timeline.length === 0)) {
          actor.effectiveMap = b.map;
          actor.currX = tx;
          actor.currZ = tz;
          actor.targetX = tx;
          actor.targetZ = tz;
          actor.root.position.set(tx, 0, tz);
        }
      }

      // 同步动作时间线
      actor.timeline = Array.isArray(b.timeline) ? b.timeline : [];

      // 同步 LLM 情绪表情（仅当工坊未打开且本地无未同步编辑冲突时联动）
      if (b.mood !== actor.mood) {
        actor.mood = b.mood;
        if (b.mood && !this.studioOpen && !actor.pendingLocalEdit) {
          const targetExpr = moodToExpression(b.mood);
          if (actor.appearance.expression !== targetExpr) {
            actor.appearance.expression = targetExpr;
            this.rebuildActorMesh(actor);
          }
        }
      }

      // 同步 LLM 独白（内容变化时触发 5 秒气泡展示，超过 20 字自动截断）
      const rawThought = typeof b.thought === "string" ? b.thought.trim() : "";
      if (rawThought && rawThought !== actor.lastRawThought) {
        actor.lastRawThought = rawThought;
        actor.thoughtText = truncateThought(rawThought, 20);
        actor.thoughtUntilSec = this.lastElapsedSec + 5.0;
      }

      // 同步双人对话发言（新发言触发 6.5 秒强展示，或距当前游戏时间 25 分钟内展示，自动截断至 20 字）
      const rawSpeechText = typeof b.speech?.text === "string" ? b.speech.text.trim() : "";
      if (rawSpeechText && b.speech) {
        const toName = typeof b.speech.toName === "string" ? b.speech.toName.trim() : "";
        const speechAt = typeof b.speech.at === "number" ? b.speech.at : -1;
        const speechKey = `${speechAt}:${toName}:${rawSpeechText}`;
        if (speechKey !== actor.lastSpeechKey) {
          actor.lastSpeechKey = speechKey;
          const composed = toName ? `对${toName}：${rawSpeechText}` : rawSpeechText;
          actor.speechText = truncateThought(composed, 20);
          actor.speechAtGameMin = speechAt;
          actor.speechUntilSec = this.lastElapsedSec + 6.5;
        }
      } else {
        actor.speechText = "";
        actor.speechAtGameMin = -1;
      }

      const dx = tx - actor.targetX;
      const dz = tz - actor.targetZ;
      if ((Math.abs(dx) > 0.04 || Math.abs(dz) > 0.04) && !(b.facing && !b.moving && (b.activity==="砍树"||b.activity==="挖矿"))) {
        actor.targetYaw = Math.atan2(dx, dz);
        const horiz = dx >= 0 ? "Right" : "Left";
        const vert = dz < -0.05 ? "back" : "front";
        actor.facing4 = `${vert}${horiz}` as Facing4;
      } else if (b.facing) {
        actor.facing4 = cardinalToFacing4(b.facing, actor.facing4);
        const job = workKind(b.activity);
        // Fishing spots and upland nodes provide an exact interaction direction.
        // Keep the tool hand on the target rather than turning towards the camera.
        actor.targetYaw = !b.isNpc && (job === "chop" || job === "fish" || job === "mine" || job === "forage")
          ? { up: Math.PI, down: 0, left: -Math.PI/2, right: Math.PI/2 }[b.facing] - (job==="fish" || job==="forage" ? .26 : .04)
          : facing4ToYaw(actor.facing4);
      }

      actor.targetX = tx;
      actor.targetZ = tz;
      actor.servicePlace = b.servicePlace;
      actor.activity = b.activity;
      actor.relationships = b.relationships;
      actor.home = b.homeAssignment;
      if (actor.timeline.length === 0) {
        actor.effectiveMap = b.map;
      }
      actor.root.visible = this.isActorVisibleInCurrentView(actor);
    }

    for (const [id, actor] of this.actors) {
      if (!seen.has(id)) {
        actor.motion?.dispose();
        disposeGroup(actor.furniture);
        disposeGroup(actor.modelHost);
        disposeGroup(actor.emotionHost);
        this.group.remove(actor.root);
        this.actors.delete(id);
        this.separation.resetId(id);
      }
    }
  }

  getPrimaryPosition(botId?: string): { x: number; y: number } | null {
    const target = this.resolveActor(botId);
    if (!target) return null;
    return target.spot ? { x: target.root.position.x, y: target.root.position.z }
      : { x: target.currX, y: target.currZ };
  }

  update(dt: number, elapsedSec: number, gameTimeMin?: number, nightGlow = 0): void {
    this.lastElapsedSec = elapsedSec;
    if (this.pickupPopups.length > 0) {
      for (let i = this.pickupPopups.length - 1; i >= 0; i--) {
        const p = this.pickupPopups[i]!;
        const owner = this.actors.get(p.botId);
        if (owner && !owner.root.visible) { p.startSec += dt; p.sprite.visible = false; continue; }
        const age = elapsedSec - p.startSec;
        if (age < 0) {
          p.sprite.visible = false;
          continue;
        }
        const t = age / p.durationSec;
        if (t >= 1) {
          this.group.remove(p.sprite);
          p.sprite.material.dispose();
          p.texture.dispose();
          this.pickupPopups.splice(i, 1);
          continue;
        }
        const actor = this.actors.get(p.botId);
        if (!actor || !actor.root.visible) {
          p.sprite.visible = false;
          continue;
        }
        p.sprite.visible = true;
        // 柔和缓出上浮 + 末段淡出
        const ease = 1 - Math.pow(1 - t, 3);
        const popScale = t < 0.14 ? 0.72 + (t / 0.14) * 0.34 : 1.0;
        p.sprite.scale.set(2.1 * popScale, 0.84 * popScale, 1);
        p.sprite.position.set(
          actor.root.position.x + p.offsetX,
          p.baseY + ease * 1.25,
          actor.root.position.z,
        );
        p.sprite.material.opacity = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      }
    }
    const lerpSpeed = 1 - Math.exp(-dt * 5.0);
    const timelineLerp = 1 - Math.exp(-dt * 18.0);
    const yawSpeed = 1 - Math.exp(-dt * 10.0);
    const visibleActors: VoxelActor[] = [];
    const occupied = new Set<RestSpot>();
    const separationInputs: SeparationInput[] = [];

    for (const actor of this.actors.values()) {
      const isPreview = this.isPreviewTarget(actor);
      const activeStageSpot = isPreview ? this.stageSpotOverride : null;
      const activeFacingOverride = isPreview ? this.facingOverride : null;
      const activeActivityOverride = isPreview ? this.activityOverride : null;
      const activeTurntable = isPreview ? this.turntableOverride : false;

      // 优先采样动作时间线（60 FPS 平滑走路 + 沿田垄逐格干活）
      const tlSample =
        !activeStageSpot && gameTimeMin !== undefined
          ? sampleTimeline(actor.timeline, gameTimeMin, actor.map)
          : null;

      const prevEffectiveMap = actor.effectiveMap;
      actor.effectiveMap = tlSample ? tlSample.map : actor.map;
      const crossedMap = prevEffectiveMap !== actor.effectiveMap;
      actor.root.visible = this.isActorVisibleInCurrentView(actor);

      const goalX = activeStageSpot
        ? activeStageSpot.x
        : tlSample
          ? tlSample.x
          : actor.targetX;
      const goalZ = activeStageSpot
        ? activeStageSpot.z
        : tlSample
          ? tlSample.z
          : actor.targetZ;
      const dx = goalX - actor.currX;
      const dz = goalZ - actor.currZ;
      const dist = Math.hypot(dx, dz);

      let moved = 0;
      if (crossedMap || dist > 14 || activeStageSpot) {
        actor.currX = goalX;
        actor.currZ = goalZ;
        this.separation.resetId(actor.id);
      } else {
        const speed = tlSample ? timelineLerp : lerpSpeed;
        moved = dist * speed;
        actor.currX += dx * speed;
        actor.currZ += dz * speed;
      }

      // 若时间线给出了当前移动方向，实时驱动平滑转向
      if (tlSample && (Math.abs(tlSample.vx) > 0.01 || Math.abs(tlSample.vz) > 0.01)) {
        actor.targetYaw = Math.atan2(tlSample.vx, tlSample.vz);
        const horiz = tlSample.vx >= 0 ? "Right" : "Left";
        const vert = tlSample.vz < -0.05 ? "back" : "front";
        actor.facing4 = `${vert}${horiz}` as Facing4;
      }

      const step = tlSample?.step ?? (!activeStageSpot && gameTimeMin !== undefined
        ? actor.timeline.findLast(s => s.startedAt <= gameTimeMin && gameTimeMin < s.until) : undefined);
      const scheduledDuty = actor.isNpc && actor.humanRig && !activeStageSpot && !activeTurntable &&
        activeActivityOverride === null && !lifeKind(actor.activity) ? dutyFor(actor.id,actor.activity) : undefined;
      const kind = scheduledDuty ? undefined : activeActivityOverride !== null ? workKind(activeActivityOverride)
        : step?.target?.startsWith("outing_") ? ((elapsedSec+actor.rhythm*3)%8>5.8?"forage":
            step.target==="outing_beach"?"till":step.target==="outing_forest"?"chop":"mine")
        : step && !actor.isNpc ? (isChopping(step)?"chop":workKind(step.type) ?? workKind(tlSample?.workActivity ?? ""))
        : workKind(actor.activity);
      const walking = !activeStageSpot && (tlSample ? tlSample.walking || (!tlSample.working && dist > .08) : dist > .09);
      const isWorking = Boolean(kind && !walking);

      actor.still = walking || isWorking || actor.activity || step ? 0 : actor.still + dt;
      const leisure = actor.isNpc || isWorking || activeStageSpot || activeTurntable ? undefined
        : leisureKind(activeActivityOverride ?? actor.activity, activeActivityOverride ? undefined : step);
      const life = walking || isWorking || activeStageSpot || activeTurntable ? undefined
        : sitsFor(leisure) ? "sit"
        : lifeKind(activeActivityOverride ?? actor.activity, activeActivityOverride || actor.isNpc ? undefined : step);
      const sleeping = life === "sleep";
      const food = life && life !== "sit" && life !== "sleep" ? life : undefined;
      const room = actor.effectiveMap ?? "farm";
      const spots = this.spots.get(room) ?? [];
      const waiting = !actor.isNpc && !activeStageSpot && !activeTurntable && !activeActivityOverride &&
        (actor.still > 1.8 || actor.still > 0 && actor.seat > 0);
      const inCottage = sleeping && room === "farm" && actor.home?.kind === "cottage";
      if (inCottage) actor.root.visible = false;
      const shared = sleeping && room === "house" && actor.home?.kind === "shared";
      const beds = shared ? spots.filter(s => s.bed) : [];
      const slot = actor.home?.slot ?? 0;
      const bed = beds[slot];
      const television=room==="house" && step?.target==="television" && !walking;
      const byWindow=room==="house" && (leisure==="window" || leisure==="rain");
      const chosen = byWindow ? undefined : television ? nearestSpot(spots.filter(s=>!s.bed&&s.yaw===Math.PI&&s.x>=6&&s.x<=9),occupied,false,actor.currX,actor.currZ,3)
        : shared ? bed && !occupied.has(bed) ? bed : undefined
        : life || waiting ? nearestSpot(spots, occupied, sleeping, actor.currX, actor.currZ,
        sleeping ? 3.65 : waiting ? 1.14 : 1.85) : undefined;

      const seated = !sleeping && (!!chosen || life === "sit");
      actor.seat = sleeping || walking || isWorking || activeStageSpot || activeTurntable ? 0 :
        THREE.MathUtils.clamp(actor.seat + (seated ? 1 : -1)*dt*2.25,0,1);
      const seat = THREE.MathUtils.smoothstep(actor.seat,0,1);
      const spot = chosen ?? (seat && actor.spot && !actor.spot.bed && !occupied.has(actor.spot) && spots.includes(actor.spot) ? actor.spot : undefined);
      if (spot) occupied.add(spot);
      actor.spot = spot;
      const turn = this.dialogue.sample(actor.id, elapsedSec);
      const anvil = scheduledDuty === "npc_05" && !walking ? this.anvils.get(room) : undefined;
      const forge = anvil && Math.hypot(actor.currX-anvil.x,actor.currZ-anvil.z)<1.8 ? anvil : undefined;
      // Align the contact frame to the actual anvil, not to the centre of the walkable tile.
      const x = forge ? forge.x-.18 : spot ? THREE.MathUtils.lerp(actor.currX,spot.x,sleeping ? 1 : seat) : actor.currX;
      const z = forge ? forge.z-.38 : spot ? THREE.MathUtils.lerp(actor.currZ,spot.z,sleeping ? 1 : seat) : actor.currZ;
      if (actor.root.visible && !spot && !sleeping && !forge) {
        visibleActors.push(actor);
        separationInputs.push({ id: actor.id, x, z });
      } else actor.root.position.set(x, 0, z);
      if (spot) actor.targetYaw = spot.yaw;
      else if (!walking && byWindow) actor.targetYaw=actor.currX<3 ? Math.atan2(-actor.currX,3.84-actor.currZ) : Math.PI;
      else if (!walking && room==="beach" && leisure==="sea") actor.targetYaw=0;
      else if (!walking && leisure==="sunset") actor.targetYaw=-Math.PI/2;
      if (forge) actor.targetYaw = .42;
      // An upward-facing workstation otherwise hides both hands behind the head.
      if (!walking && (scheduledDuty==="inspectDelivery" || scheduledDuty==="carryDelivery")) {
        actor.targetYaw = scheduledDuty==="carryDelivery" ? Math.PI-.48 : Math.PI;
      } else if (scheduledDuty && !walking && Math.abs(actor.targetYaw)>Math.PI/2) {
        actor.targetYaw = Math.sign(actor.targetYaw)*1.04;
      }
      const furnishing = inCottage ? "" : sleeping ? spot && !spot.roll ? "quilt" : "roll" : seat && !spot ? "stool" : "";
      if (actor.furniture.name !== furnishing) {
        disposeGroup(actor.furniture);
        actor.furniture.name = furnishing;
        if (furnishing) actor.furniture.add(restMesh(furnishing));
      }
      const surface = spot?.height ?? (sleeping ? .19 : .57);
      const breath = Math.sin(elapsedSec*1.6+actor.rhythm);
      actor.furniture.position.y = sleeping ? surface + .018*breath : 0;
      if (sleeping && !inCottage) {
        const dream = actor.furniture.children[0]!.children[0]!;
        const p = ((elapsedSec+actor.rhythm) % 3.8)/3.8;
        dream.position.set(.26+.09*Math.sin(p*5),.63+p*.61,-.57);
        dream.scale.setScalar(1.14*Math.sin(Math.PI*p));
      }
      actor.furniture.scale.y = sleeping ? 1 : seat;
      actor.footRing.visible = !sleeping && !seated && (actor.appearance.voxelStyle ?? "outline") === "outline";
      actor.shadow.visible = !sleeping;
      actor.emotionHost.visible = !sleeping;

      // Trading has no dialogue exchange: pair with the nearest shopkeeper in the same room.
      const shopping = actor.timeline.find(s => s.type === "shop" && gameTimeMin !== undefined && gameTimeMin >= s.startedAt && gameTimeMin < s.until);
      if (!actor.isNpc && shopping?.target) {
        const candidates = [...this.actors.values()].filter(a => a.isNpc && a.effectiveMap === actor.effectiveMap && a.servicePlace === shopping.target);
        candidates.sort((a,b) => Math.hypot(a.currX-actor.currX,a.currZ-actor.currZ) - Math.hypot(b.currX-actor.currX,b.currZ-actor.currZ));
        const partner = candidates[0];
        if (partner && Math.hypot(partner.currX-actor.currX,partner.currZ-actor.currZ) < 12) {
          const prior = this.shopPairs.get(actor.id);
          const start = prior?.partnerId === partner.id && prior.until > elapsedSec ? prior.start : elapsedSec;
          this.shopPairs.set(actor.id,{partnerId:partner.id,start,until:elapsedSec + 0.4});
          this.shopPairs.set(partner.id,{partnerId:actor.id,start,until:elapsedSec + 0.4});
        }
      }
      const shop = this.shopPairs.get(actor.id);
      const partnerId = turn?.partnerId ?? (shop && elapsedSec < shop.until ? shop.partnerId : undefined);
      const partner = partnerId ? this.actors.get(partnerId) : undefined;
      const interacting = !turn?.line.remote && partner && partner.effectiveMap === actor.effectiveMap &&
        (!turn?.line.map || turn.line.map === actor.effectiveMap) &&
        Math.hypot(partner.currX - actor.currX, partner.currZ - actor.currZ) < 12 &&
        !sleeping && !activeStageSpot && !walking && !isWorking && dist < .09;
      if (interacting && partner && !spot) {
        // At a shared tile, face the visible separation offset rather than atan2(0, 0).
        const close = Math.hypot(partner.currX - actor.currX,partner.currZ - actor.currZ) < .1;
        actor.targetYaw = close
          ? Math.atan2(partner.root.position.x - actor.root.position.x,partner.root.position.z - actor.root.position.z)
          : Math.atan2(partner.currX - actor.currX,partner.currZ - actor.currZ);
        // Open the stance slightly on east-west conversations so both faces stay readable.
        actor.targetYaw -= .56 * Math.sin(actor.targetYaw);
        actor.facing4 = `${partner.currZ < actor.currZ ? "back" : "front"}${partner.currX >= actor.currX ? "Right" : "Left"}` as Facing4;
        actor.lookTargetYaw = .15 * Math.sin(actor.targetYaw);
      }

      // 朝向更新（支持 360° 转台 / 固定 4 向 / 跟随运动）
      const oldYaw = actor.currYaw;
      const activeFacing = activeFacingOverride ?? actor.facing4;
      if (activeTurntable) {
        actor.currYaw = wrapAngle(actor.currYaw + dt * 1.15);
        if (actor.mascotRig?.isSideProfile) {
          actor.mascotRig.root.scale.x = 1;
        }
      } else if (actor.mascotRig) {
        // 伪 2D 吉祥物：正面/背面略微斜偏面对镜头（不侧成一条线），左右靠侧颜翻转
        const isBack = activeFacing.startsWith("back");
        const isRight = activeFacing.endsWith("Right");
        const desiredYaw = isBack
          ? isRight
            ? Math.PI - 0.18
            : -Math.PI + 0.18
          : isRight
            ? 0.18
            : -0.18;
        const diff = wrapAngle(desiredYaw - actor.currYaw);
        actor.currYaw = wrapAngle(actor.currYaw + diff * yawSpeed);
        if (actor.mascotRig.isSideProfile) {
          // 虎鲸原图默认朝左；朝右时水平翻转（背面时反向以匹配左右）
          const flipX = isBack ? (isRight ? 1 : -1) : isRight ? -1 : 1;
          actor.mascotRig.root.scale.x = flipX;
        }
      } else {
        const desiredYaw = activeFacingOverride
          ? facing4ToYaw(activeFacingOverride)
          : actor.targetYaw;
        const diff = wrapAngle(desiredYaw - actor.currYaw);
        actor.currYaw = wrapAngle(actor.currYaw + diff * yawSpeed);
      }
      const stature = THREE.MathUtils.clamp(actor.appearance.worldHeight,1.1,2.8);
      const target = sceneHeight(room, stature);
      const height = target ?? stature;
      actor.shadow.scale.setScalar(target === undefined ? 1 : shadowScale(height));
      actor.shadow.position.y = room === "town" ? townShadowY : shadowY;
      const rigHeight = actor.humanRig?.totalHeightVoxels ?? actor.mascotRig!.totalHeightVoxels;
      const scale = sleeping ? Math.min(stature,1.79)/Math.max(10,rigHeight) :
        height / (target === undefined ? Math.max(10,rigHeight) : actor.standingVoxels);
      actor.modelHost.scale.setScalar(scale);
      actor.modelHost.rotation.y = sleeping ? 0 : actor.currYaw;
      const hip = (actor.humanRig?.hipY ?? 0)*scale;
      actor.tiltHost.rotation.x = sleeping ? -Math.PI/2 : forge ? 0 :
        -THREE.MathUtils.degToRad(THREE.MathUtils.clamp(actor.appearance.tiltDeg ?? 12,0,25))*(1-seat);
      actor.tiltHost.position.set(0,sleeping ? surface+.245+.01*breath :
        THREE.MathUtils.lerp(.08,surface+.09-hip*.57,seat),sleeping ? .85 : 0);
      actor.badgeSprite.position.y = height + (actor.hasEmotionMark ? .78 : .55) - .11*seat;

      // A queued walk must not borrow the next field action's tool.
      if (walking && actor.mascotRig) actor.walkPhase += Math.min(moved * 8.5, dt * 12);
      const mealId = food && step?.type === "eat" ? step.itemId : undefined;
      const toolKey = kind ?? mealId ?? food ?? "";
      if (actor.toolKey !== toolKey) actor.workStart = elapsedSec;
      this.syncActorTool(actor, toolKey, kind, food, mealId);
      const delay = actor.isNpc ? .32 + actor.rhythm*.12 : 0;
      const bite = food ? biteAt(Math.max(0, elapsedSec - actor.workStart - delay), step, gameTimeMin) : 0;
      const phase = kind ? workPhase(kind, elapsedSec - actor.workStart, gameTimeMin,
        activeActivityOverride !== null || actor.isNpc ? undefined : tlSample?.workWindow ?? step) : 0;
      const work = kind && isWorking ? workPose(kind, phase, step?.target) : undefined;
      const audible = this.group.visible && actor.root.visible && !this.studioOpen &&
        !activeStageSpot && !activeTurntable && !activeActivityOverride;
      if (!actor.isNpc) {
        this.actionCues.fishing(actor, elapsedSec, isWorking && kind === "fish" ? phase : undefined, audible);
        this.actionCues.work(actor, elapsedSec, gameTimeMin, phase,
          audible && isWorking ? step : undefined, tlSample?.workWindow?.startedAt);
      }

      // 自然待机细节：每 3~5 秒随机眨眼约 0.14 秒 + 空闲站立时偶发轻微转头张望
      if (elapsedSec >= actor.nextBlinkAt) {
        actor.blinkStartAt = elapsedSec;
        actor.nextBlinkAt = elapsedSec + 3.0 + Math.random() * 2.2;
      }
      const blinkAge = elapsedSec - actor.blinkStartAt;
      const blinkProgress =
        actor.blinkStartAt > 0 && blinkAge >= 0 && blinkAge <= 0.14
          ? Math.sin((blinkAge / 0.14) * Math.PI)
          : 0;

      const duty = interacting || seat ? undefined : scheduledDuty==="carryDelivery"
        ? walking || room==="town" ? "carryDelivery" : "stockDelivery"
        : walking ? undefined : scheduledDuty;
      if (!walking && !isWorking && !duty && !interacting && !activeTurntable && !food && !sleeping) {
        if (elapsedSec >= actor.nextLookAt) {
          actor.lookTargetYaw = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 0.52;
          actor.nextLookAt = elapsedSec + 2.6 + Math.random() * 2.6;
        }
      } else if (!interacting) {
        actor.lookTargetYaw = 0;
      }
      actor.lookCurrYaw += (actor.lookTargetYaw - actor.lookCurrYaw) * (1 - Math.exp(-dt * 4.5));

      const relation = interacting && partner && turn?.opening
        ? actor.relationships?.find(r => r.id === partner.id) ?? partner.relationships?.find(r => r.id === actor.id)
        : undefined;
      const familiar = !!relation && relation.familiarity >= 2 && relation.affinity >= 0;
      const gesture = !interacting || food || activeTurntable ? undefined
        : turn ? socialPose(turn.progress, turn.speaking, turn.line.text, actor.mood, familiar, actor.rhythm)
        : shop ? socialPose((elapsedSec - shop.start) / 2.2, actor.isNpc, "", actor.mood, false, actor.rhythm)
        : undefined;
      if (actor.humanRig && actor.motion) {
        const rig = actor.humanRig;
        const turnRate = activeTurntable || activeStageSpot ? 0 :
          THREE.MathUtils.clamp(wrapAngle(actor.currYaw - oldYaw) / Math.max(.001, dt*7), -1, 1);
        actor.motion.advance(dt, elapsedSec + actor.rhythm,
          moved / actor.modelHost.scale.x, turnRate, actor.lookCurrYaw / .29, nightGlow, work, gesture);
        actor.motion.life(elapsedSec + actor.rhythm, seat, sleeping, food, bite);
        actor.motion.profession(duty, elapsedSec + actor.rhythm);
        const activeRemoteTalk =
          step?.type === "talk" &&
          Boolean(step.desc?.includes("远程")) &&
          gameTimeMin !== undefined &&
          step.until > step.startedAt;
        const callTurn = turn?.line.remote
          ? turn
          : activeRemoteTalk
            ? {
                progress: THREE.MathUtils.clamp(
                  (gameTimeMin - step!.startedAt) / Math.max(0.01, step!.until - step!.startedAt),
                  0,
                  1,
                ),
                speaking: true,
              }
            : undefined;
        const calling = Boolean(callTurn) && !actor.isNpc && !walking && !isWorking &&
          !food && !sleeping && !activeStageSpot && !activeTurntable && !activeActivityOverride;
        if (calling && callTurn) {
          this.actionCues.phone(elapsedSec, callTurn.progress, turn?.line.remote ? turn.opening : true, audible);
          // Turn the phone side slightly towards the camera without walking
          // towards the remote participant or changing the saved facing.
          const p = callTurn.progress;
          rig.torsoGroup.rotation.y -= .43 * THREE.MathUtils.smoothstep(Math.min(p,1-p),0,.24);
        }
        phonePose(rig, calling ? callTurn : undefined, actor.appearance);
        const close = leisure && !calling && !interacting && (!walking || leisure === "stroll")
          ? actor.motion.leisure(leisure,elapsedSec+actor.rhythm,seat) : 0;
        const lid = Math.max(close,blinkProgress);
        if (rig.eyelidGroup) {
          rig.eyelidGroup.visible = sleeping || lid > .02;
          rig.eyelidGroup.scale.y = sleeping ? 1 : Math.max(.05, lid);
        }
        rig.emotionAnchor.position.y = 11.8 + Math.sin(elapsedSec*3.6)*.65;
      } else if (actor.mascotRig) {
        const rig = actor.mascotRig;
        const nodes = [rig.bodyPivot, rig.toolAnchor, rig.orcaTail, rig.orcaFin, rig.legsA,
          rig.legsB, rig.armL, rig.armR].filter(n => n !== undefined);
        const previous = nodes.map(n => ({ p: n.position.clone(), q: n.quaternion.clone(), s: n.scale.clone() }));
        mascotPose(rig, walking, isWorking, actor.walkPhase, elapsedSec);
        rig.bodyPivot.rotation.x = gesture?.pitch ?? 0;
        if (gesture) {
          if (rig.armR) rig.armR.rotation.z -= gesture.arm * .72;
          if (rig.orcaFin) rig.orcaFin.rotation.z -= gesture.arm * .51;
        }
        rig.toolAnchor.rotation.x = work?.pitch ?? 0;
        rig.toolAnchor.position.y = (actor.appearance.body === "orca" ? 8 : 6.8) - (work?.lean ?? 0) * 5;
        if (food) {
          rig.toolAnchor.position.y += bite*1.5;
          rig.bodyPivot.rotation.x += bite*.15;
        }
        const retain = Math.exp(-dt/.07);
        nodes.forEach((n, i) => {
          n.position.lerp(previous[i]!.p, retain);
          n.quaternion.slerp(previous[i]!.q, retain);
          n.scale.lerp(previous[i]!.s, retain);
        });
      }
      actor.workFx?.(phase, isWorking && actor.root.visible, actor.root);

      // 动态刷新头顶气泡（优先级：双人对话气泡 > 精简活动气泡 > 空闲独白气泡）
      if (sleeping) {
        this.updateBadge(actor, "");
      } else if (isPreview && this.stageSpotOverride && !this.activityOverride) {
        this.updateBadge(actor, "", "activity");
      } else if (isPreview && this.activityOverride) {
        this.updateBadge(actor, formatCompactActivity(this.activityOverride), "activity");
      } else {
        const speechFreshBySec = elapsedSec < actor.speechUntilSec;
        const speechFreshByGame =
          gameTimeMin !== undefined &&
          actor.speechAtGameMin >= 0 &&
          Math.abs(gameTimeMin - actor.speechAtGameMin) <= 25;
        if (turn && interacting) {
          if (turn.speaking) actor.spokenAt = turn.line.at;
          this.updateBadge(actor, turn.speaking ? truncateThought(turn.line.text, 20) : "", "speech");
        } else if (actor.speechText && actor.speechAtGameMin !== actor.spokenAt && (speechFreshBySec || speechFreshByGame)) {
          this.updateBadge(actor, actor.speechText, "speech");
        } else if (interacting) {
          this.updateBadge(actor, "↔ 正在交流", "speech");
        } else {
          const compactAct = duty ? dutyLabel(duty) : formatCompactActivity(actor.activity, step ?? null);
          if (compactAct) {
            this.updateBadge(actor, compactAct, "activity");
          } else if (actor.thoughtText && elapsedSec < actor.thoughtUntilSec) {
            this.updateBadge(actor, actor.thoughtText, "thought");
          } else {
            this.updateBadge(actor, "", "activity");
          }
        }
      }

      // 世界朝向情绪符号柔和上下浮动（始终正对镜头，永不随转身镜像）
      if (actor.hasEmotionMark) {
        const worldH = height;
        actor.emotionHost.scale.setScalar(.11 * height / 1.85);
        const baseY =
          actor.appearance.body === "crab"
            ? worldH * 0.72
            : actor.appearance.body === "orca"
              ? worldH * 0.94
              : worldH + 0.08;
        actor.emotionHost.position.y = baseY + Math.sin(elapsedSec * 3.6) * 0.05;
      }
    }

    // 统一对当前可见地图上的所有角色（Bot + NPC）执行 2D 软碰撞防重叠分离，
    // 偏移作用于 actor.root，确保模型、阴影、脚底光环、情绪符号与头顶气泡整体同步移动
    const sepOffsets = this.separation.update(separationInputs, dt);
    for (const actor of visibleActors) {
      const off = sepOffsets.get(actor.id);
      actor.root.position.set(
        actor.currX + (off ? off.ox : 0),
        0,
        actor.currZ + (off ? off.oz : 0),
      );
    }
  }

  private syncActorTool(actor: VoxelActor, key: string, kind?: WorkKind, food?: Snack, mealId?: string): void {
    if (key === actor.toolKey) return;
    actor.toolKey = key;
    actor.workFx = undefined;
    const anchor = actor.humanRig?.toolAnchor ?? actor.mascotRig?.toolAnchor;
    if (!anchor) return;
    disposeGroup(anchor);
    if (food) anchor.add(heldMeal(food, mealId));
    if (!kind) return;
    const tool = createVoxelTool(labels[kind], actor.appearance.voxelStyle ?? "outline", true);
    if (tool) {
      // The rod passes beside the head when casting, not through the hair.
      if (actor.humanRig && kind === "fish") tool.rotation.z = -.28;
      anchor.add(tool);
      actor.workFx = toolEffect(tool, kind);
    }
  }

  private rebuildActorMesh(actor: VoxelActor): void {
    const app = actor.appearance;
    actor.motion?.dispose();
    actor.motion = undefined;
    actor.workFx = undefined;
    disposeGroup(actor.modelHost);
    disposeGroup(actor.emotionHost);
    actor.humanRig = null;
    actor.mascotRig = null;
    actor.hasEmotionMark = false;
    actor.toolKey = "";

    let totalVoxels = 30;

    if (app.body === "orca") {
      const rig = createVoxelOrcaRig(app);
      actor.mascotRig = rig;
      totalVoxels = rig.totalHeightVoxels;
    } else if (app.body === "crab") {
      const rig = createVoxelCrabRig(app);
      actor.mascotRig = rig;
      totalVoxels = rig.totalHeightVoxels;
    } else {
      const rig = createVoxelHumanRig(app);
      actor.humanRig = rig;
      actor.motion = bindLocomotion(rig, gaitFor(app,rig,actor.elder));
      totalVoxels = rig.totalHeightVoxels;
    }

    // Measure once in local space, before attaching tools or applying animated poses.
    const model = (actor.humanRig ?? actor.mascotRig!).root;
    const bounds = new THREE.Box3().setFromObject(model);
    actor.modelHost.add(model);
    actor.standingVoxels = bounds.max.y - bounds.min.y || Math.max(10, totalVoxels);
    const stature = Math.max(1.1, Math.min(2.8, app.worldHeight));
    const target = sceneHeight(actor.effectiveMap, stature);
    const worldH = target ?? stature;
    const scale = worldH / (target === undefined ? Math.max(10, totalVoxels) : actor.standingVoxels);
    actor.modelHost.scale.setScalar(scale);

    // 应用角色独立迎镜倾角（向镜头方向微仰，减小与屏幕夹角，露出更多脸/衣领/翅膀细节）
    const tiltDeg = Math.max(0, Math.min(25, app.tiltDeg ?? 12));
    actor.tiltHost.rotation.x = -(tiltDeg * Math.PI) / 180;

    // 情绪小标挂在独立世界朝向容器 emotionHost 上（永不随角色转身或左右镜像翻转！）
    const emoMark = createVoxelEmotionMark(app.expression, app.voxelStyle ?? "outline");
    if (emoMark) {
      actor.emotionHost.add(emoMark);
      actor.emotionHost.scale.setScalar(0.11 * (worldH / 1.85));
      actor.emotionHost.position.set(
        app.expression === "sad" ? 0 : 0.28,
        app.body === "crab" ? worldH * 0.72 : worldH * 0.96,
        0.12,
      );
      actor.hasEmotionMark = true;
    }

    // 脚底光环仅在描边风格下更明显，纯净体素下柔和隐藏
    actor.footRing.visible = (app.voxelStyle ?? "outline") === "outline";
    actor.badgeSprite.position.y = worldH + (actor.hasEmotionMark ? 0.78 : 0.55);
    const activeAct = this.isPreviewTarget(actor)
      ? (this.activityOverride ?? actor.activity)
      : actor.activity;
    const initialKind = workKind(activeAct);
    this.syncActorTool(actor, initialKind ?? "", initialKind);
  }

  private createActor(
    id: string,
    isNpc: boolean,
    x: number,
    z: number,
    map: BotMapId | undefined,
    appearance: Appearance,
    lastServerAppJson: string | null,
    ageGroup?: string,
  ): VoxelActor {
    const root = new THREE.Group();
    root.position.set(x, 0, z);

    // 1. 脚底柔和阴影（抬高至 0.085 对齐小院石板顶面 0.08）
    const shadow = groundShadow(this.shadowTexture);
    root.add(shadow);

    // 2. 脚底轻光环（玩家 bot 暖金光环，NPC 改用更低调柔和的淡青/浅绿光环）
    const ringGeom = new THREE.RingGeometry(isNpc ? 0.41 : 0.46, isNpc ? 0.49 : 0.55, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: isNpc ? 0x8be6c2 : 0xffe49e,
      transparent: true,
      opacity: isNpc ? 0.34 : 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const footRing = new THREE.Mesh(ringGeom, ringMat);
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.09;
    root.add(footRing);

    // 3. 迎镜倾角容器（脚底踩在石板顶面 y = 0.08）+ 3D 体素角色容器 + 独立世界朝向情绪符号容器
    const furniture = new THREE.Group();
    root.add(furniture);
    const tiltHost = new THREE.Group();
    tiltHost.position.y = 0.08;
    root.add(tiltHost);

    const modelHost = new THREE.Group();
    tiltHost.add(modelHost);

    const emotionHost = new THREE.Group();
    root.add(emotionHost);

    // 4. 头顶活动 / 独白 / 双人对话气泡（宽画布以清晰展示 20 字以内中文活动与对话）
    const badgeCanvas = document.createElement("canvas");
    badgeCanvas.width = 540;
    badgeCanvas.height = 76;
    const badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badgeMat = new THREE.SpriteMaterial({
      map: badgeTex,
      transparent: true,
      depthTest: false,
    });
    const badgeSprite = new THREE.Sprite(badgeMat);
    badgeSprite.scale.set(4.12, 0.58, 1);
    badgeSprite.visible = false;
    root.add(badgeSprite);

    const actor: VoxelActor = {
      elder: ageGroup === "elder",
      id,
      isNpc,
      root,
      tiltHost,
      modelHost,
      emotionHost,
      hasEmotionMark: false,
      shadow,
      footRing,
      badgeSprite,
      badgeCanvas,
      badgeTex,
      lastBadgeKey: "",
      standingVoxels: 0,
      humanRig: null,
      mascotRig: null,
      toolKey: "",
      furniture, seat:0, still:0,
      workStart: this.lastElapsedSec,
      rhythm: (hashString(id) % 500) / 100,
      builtAppKey: "",
      map,
      effectiveMap: map,
      timeline: [],
      mood: undefined,
      lastRawThought: "",
      thoughtText: "",
      thoughtUntilSec: 0,
      lastSpeechKey: "",
      speechText: "",
      speechAtGameMin: -1,
      speechUntilSec: 0,
      currX: x,
      currZ: z,
      targetX: x,
      targetZ: z,
      currYaw: facing4ToYaw("frontRight"),
      targetYaw: facing4ToYaw("frontRight"),
      facing4: "frontRight",
      activity: "",
      appearance,
      lastServerAppJson,
      localEditVersion: 0,
      pendingLocalEdit: false,
      syncedCooldownUntil: 0,
      walkPhase: 0,
      nextBlinkAt: this.lastElapsedSec + 2.0 + Math.random() * 2.5,
      blinkStartAt: -1,
      nextLookAt: this.lastElapsedSec + 2.5 + Math.random() * 2.5,
      lookTargetYaw: 0,
      lookCurrYaw: 0,
    };

    actor.root.visible = this.isActorVisibleInCurrentView(actor);
    this.rebuildActorMesh(actor);
    return actor;
  }

  private updateBadge(
    actor: VoxelActor,
    text: string,
    kind: "activity" | "thought" | "speech" = "activity",
  ): void {
    const label = text.trim();
    const key = label ? `${kind}:${label}` : "";
    if (key === actor.lastBadgeKey) return;
    actor.lastBadgeKey = key;

    if (!label) {
      actor.badgeSprite.visible = false;
      return;
    }

    const displayText =
      kind === "speech" ? `💬 ${label}` : kind === "thought" ? `💭 ${label}` : label;
    const ctx = actor.badgeCanvas.getContext("2d")!;
    const cw = actor.badgeCanvas.width;
    const ch = actor.badgeCanvas.height;
    ctx.clearRect(0, 0, cw, ch);

    ctx.font =
      kind === "speech"
        ? "600 20px system-ui, 'Microsoft YaHei', sans-serif"
        : kind === "thought"
          ? "500 20px system-ui, 'Microsoft YaHei', sans-serif"
          : "600 22px system-ui, 'Microsoft YaHei', sans-serif";
    const textW = Math.min(cw - 44, Math.ceil(ctx.measureText(displayText).width));
    const pillW = Math.max(112, textW + 40);
    const pillX = (cw - pillW) * 0.5;
    const pillY = 10;
    const pillH = 44;

    if (kind === "speech") {
      // 温暖米白/淡金渐变气泡 + 下方小尖角，一眼区分双人聊天
      const grad = ctx.createLinearGradient(0, pillY, 0, pillY + pillH);
      grad.addColorStop(0, "rgba(255, 252, 240, 0.97)");
      grad.addColorStop(1, "rgba(254, 240, 200, 0.96)");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#cf9532";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 20);
      ctx.fill();
      ctx.stroke();

      // 气泡底部小尖角
      const cx = cw * 0.5;
      const tipY = pillY + pillH;
      ctx.beginPath();
      ctx.moveTo(cx - 8, tipY - 2);
      ctx.lineTo(cx, tipY + 10);
      ctx.lineTo(cx + 8, tipY - 2);
      ctx.closePath();
      ctx.fillStyle = "rgba(254, 240, 200, 0.96)";
      ctx.fill();
      ctx.strokeStyle = "#cf9532";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 8, tipY - 1);
      ctx.lineTo(cx, tipY + 10);
      ctx.lineTo(cx + 8, tipY - 1);
      ctx.stroke();
    } else if (kind === "thought") {
      ctx.fillStyle = "rgba(244, 249, 255, 0.92)";
      ctx.strokeStyle = "#6c8db8";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 22);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(255, 250, 238, 0.94)";
      ctx.strokeStyle = "#8c5c38";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 22);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = kind === "speech" ? "#4a2f15" : kind === "thought" ? "#2e4463" : "#4a3321";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(displayText, cw * 0.5, pillY + pillH * 0.5 + 1);

    // 根据气泡类型自适应 Sprite 比例，保持短活动紧凑、长对话清晰
    if (kind === "speech") {
      actor.badgeSprite.scale.set(3.65, 0.62, 1);
    } else {
      actor.badgeSprite.scale.set(3.2, 0.56, 1);
    }
    actor.badgeTex.needsUpdate = true;
    actor.badgeSprite.visible = true;
  }
}

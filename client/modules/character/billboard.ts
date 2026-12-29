// ============================================================
// 统一 2D 立体纸片人物驱动器（PaperCharacterSystem）
//
// 支持三种身体：
// - human（人形：2 图斜偏镜像 4 方向 + 脸型/五官解绑 + 拉伸同步衣服）
// - orca（虎鲸吉祥物：圆滚滚蓝白小虎鲸 + 表情 + 意念悬浮工具）
// - crab（螃蟹吉祥物：像素方块小螃蟹 + 表情差分 + 意念悬浮工具）
//
// 严格遵循明日方舟原则：纸片完全直立，不随等距俯角趴倒。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import {
  defaultAppearance,
  cardinalToFacing4,
  type Appearance,
  type Facing4,
} from "./skeleton.ts";
import { drawOrcaMascot, drawCrabMascot } from "./mascots.ts";
import { HumanRenderer } from "./human-renderer.ts";

export type OutdoorMapId =
  | "farm"
  | "north_annex"
  | "town"
  | "river"
  | "mine"
  | "beach"
  | "lake"
  | "forest"
  | "mountain";

export type InteriorMapId = "house" | `in_${string}`;

export type BotMapId = OutdoorMapId | InteriorMapId;

export type BotMoodId =
  | "calm"
  | "happy"
  | "angry"
  | "cry"
  | "question"
  | "sleepy"
  | "shy"
  | "dizzy";

export interface PathPoint {
  map: BotMapId;
  x: number;
  y: number;
  /** 游戏绝对时间（分钟） */
  at: number;
}

export interface RenderActionStep {
  itemId?: string;
  type: string;
  target?: string;
  startedAt: number;
  until: number;
  desc?: string;
  path?: PathPoint[];
  tiles?: Array<{ x: number; y: number; at: number; map?: string }>;
}

export interface BotRenderState {
  wildlife?:{day:number;at:number;kind:"dragon"|"orca"|"clawd"|"crab";x:number;y:number};
  id: string;
  name: string;
  x: number;
  y: number;
  /** bot 当前所在地图（用于农场/城镇视图过滤） */
  map?: BotMapId;
  facing: "down" | "up" | "left" | "right";
  moving: boolean;
  activity: string;
  /** 是否为原生镇民 NPC（淡青脚底光环，不进入角色工坊编辑） */
  isNpc?: boolean;
  /** NPC 职业/角色身份 */
  role?: string;
  servicePlace?: string;
  /** 年龄段（child / youth / adult / middle / elder） */
  ageGroup?: string;
  /** 后端下发的动作时间线（用于 60 FPS 平滑走路与逐格干活） */
  timeline?: RenderActionStep[];
  /** LLM 情绪状态（联动面部表情与情绪符号） */
  mood?: BotMoodId;
  homeAssignment?: { kind: string; slot?: number; buildingId?: string };
  relationships?: { id: string; affinity: number; familiarity: number }[];
  /** LLM 简短独白（空闲或刚收尾时短暂气泡展示） */
  thought?: string;
  /** 双人对话发言（头顶温暖米白/淡金对话气泡） */
  speech?: { text: string; at: number; toName?: string };
  /** 后端下发的角色外观配置（按 bot 独立渲染） */
  appearance?: Record<string, unknown>;
  /** 纯性别标签，不影响外观 */
  gender?: "male" | "female" | "machine";
}

export interface RenderNpc {
  deliveryCollected?: boolean;
  id: string;
  name: string;
  role: string;
  servicePlace?: string;
  map: BotMapId;
  x: number;
  y: number;
  facing: "down" | "up" | "left" | "right";
  moving: boolean;
  activity: string;
  ageGroup?: "child" | "youth" | "adult" | "middle" | "elder";
  gender?: "male" | "female" | "machine";
  appearance?: Record<string, unknown>;
  speech?: { text: string; at: number; toName?: string };
  away?: { reason: string; returnsInDays: number };
  timeline?: RenderActionStep[];
}

export interface SpriteSheetConfig {
  url: string;
  cols: number;
  rows: number;
  worldHeight?: number;
}

interface StandeeActor {
  id: string;
  root: THREE.Group;
  card: THREE.Mesh;
  cardMat: THREE.MeshStandardMaterial;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  shadow: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
  lastBadgeText: string;

  currX: number;
  currZ: number;
  targetX: number;
  targetZ: number;
  facing4: Facing4;
  activity: string;
  appearance: Appearance;
}

function createGroundShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
  grad.addColorStop(0, "rgba(25, 22, 18, 0.44)");
  grad.addColorStop(1, "rgba(25, 22, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class PaperCharacterSystem {
  readonly group = new THREE.Group();
  private actors = new Map<string, StandeeActor>();
  private readonly shadowTexture: THREE.CanvasTexture;
  private readonly humanRenderer: HumanRenderer;
  private activeAppearance: Appearance = defaultAppearance();
  private facingOverride: Facing4 | null = null;
  private activityOverride: string | null = null;
  private stageSpotOverride: { x: number; z: number } | null = null;
  private forceRedraw = true;
  private redrawAccum = 0;

  constructor() {
    this.group.name = "module:character-2d";
    this.shadowTexture = createGroundShadowTexture();
    this.humanRenderer = new HumanRenderer(() => {
      this.forceRedraw = true;
    });
  }

  /** 读取当前主角色外观（供角色工坊 UI 双向绑定） */
  getAppearance(): Appearance {
    return this.activeAppearance;
  }

  /** 实时更新角色外观（切 body=human/orca/crab、脸型、五官、拉伸、身高倍率、换装） */
  setAppearance(next: Appearance): void {
    this.activeAppearance = next;
    for (const actor of this.actors.values()) {
      actor.appearance = next;
      this.applyActorHeight(actor, next.worldHeight);
    }
    this.forceRedraw = true;
  }

  /** 试衣间预览用：临时锁定朝向、模拟干活状态或站到空旷小院试衣位（传 null 恢复跟随真实 AI） */
  setPreviewOverrides(opts: {
    facing?: Facing4 | null;
    activity?: string | null;
    stageSpot?: { x: number; z: number } | null;
  }): void {
    if ("facing" in opts) this.facingOverride = opts.facing ?? null;
    if ("activity" in opts) this.activityOverride = opts.activity ?? null;
    if ("stageSpot" in opts) this.stageSpotOverride = opts.stageSpot ?? null;
    this.forceRedraw = true;
  }

  /** 预留：直接注册外部换装贴图或整张精灵图 */
  loadSpriteSheet(_config: SpriteSheetConfig): void {
    this.forceRedraw = true;
  }

  sync(bots: BotRenderState[]): void {
    const seen = new Set<string>();
    for (const b of bots) {
      seen.add(b.id);
      let actor = this.actors.get(b.id);
      const tx = b.x + 0.5;
      const tz = b.y + 0.5;

      if (!actor) {
        actor = this.createActor(b.id, tx, tz, this.activeAppearance);
        this.actors.set(b.id, actor);
        this.group.add(actor.root);
      }

      const dx = tx - actor.targetX;
      const dz = tz - actor.targetZ;
      if (Math.abs(dx) > 0.05 || Math.abs(dz) > 0.05) {
        const horiz = dx >= 0 ? "Right" : "Left";
        const vert = dz < -0.05 ? "back" : "front";
        actor.facing4 = `${vert}${horiz}` as Facing4;
      } else if (b.facing) {
        actor.facing4 = cardinalToFacing4(b.facing, actor.facing4);
      }

      actor.targetX = tx;
      actor.targetZ = tz;
      actor.activity = b.activity;
      this.updateBadge(actor, this.activityOverride ?? b.activity);
    }

    for (const [id, actor] of this.actors) {
      if (!seen.has(id)) {
        this.group.remove(actor.root);
        this.actors.delete(id);
      }
    }
  }

  getPrimaryPosition(): { x: number; y: number } | null {
    const first = this.actors.values().next().value as StandeeActor | undefined;
    if (!first) return null;
    return { x: first.currX, y: first.currZ };
  }

  update(dt: number, elapsedSec: number): void {
    const lerpSpeed = 1 - Math.exp(-dt * 4.5);

    for (const actor of this.actors.values()) {
      const goalX = this.stageSpotOverride ? this.stageSpotOverride.x : actor.targetX;
      const goalZ = this.stageSpotOverride ? this.stageSpotOverride.z : actor.targetZ;
      const dx = goalX - actor.currX;
      const dz = goalZ - actor.currZ;
      const dist = Math.hypot(dx, dz);

      if (dist > 14 || this.stageSpotOverride) {
        actor.currX = goalX;
        actor.currZ = goalZ;
      } else {
        actor.currX += dx * lerpSpeed;
        actor.currZ += dz * lerpSpeed;
      }

      actor.root.position.set(actor.currX, 0, actor.currZ);

      const walking = dist > 0.12;
      this.redrawAccum += dt;
      if (!this.forceRedraw && this.redrawAccum < 0.065) {
        continue;
      }

      const facing = this.facingOverride ?? actor.facing4;
      const activity = this.activityOverride ?? actor.activity;
      const app = actor.appearance;

      // 在动态 256×256 Canvas 上重绘当前帧（节流至 ~15 FPS，交互时立即重绘）
      const ctx = actor.canvas.getContext("2d")!;
      if (app.body === "orca") {
        drawOrcaMascot(ctx, 256, 256, {
          facing,
          expression: app.expression,
          activity,
          moving: walking,
          t: elapsedSec,
        });
      } else if (app.body === "crab") {
        drawCrabMascot(ctx, 256, 256, {
          facing,
          expression: app.expression,
          activity,
          moving: walking,
          t: elapsedSec,
        });
      } else {
        this.humanRenderer.draw(ctx, 256, 256, app, facing, {
          moving: walking,
          activity,
          t: elapsedSec,
        });
      }
      actor.texture.needsUpdate = true;
    }
    if (this.redrawAccum >= 0.065) this.redrawAccum = 0;
    this.forceRedraw = false;
  }

  private applyActorHeight(actor: StandeeActor, worldH: number): void {
    const h = Math.max(1.1, Math.min(2.8, worldH));
    actor.card.scale.set(h, h, 1);
    actor.card.position.y = h * 0.5 + 0.02;
    actor.badgeSprite.position.y = h + 0.48;
  }

  private createActor(
    id: string,
    x: number,
    z: number,
    appearance: Appearance,
  ): StandeeActor {
    const root = new THREE.Group();
    root.position.set(x, 0, z);

    // 1. 脚底柔和投影
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.9), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);

    // 2. 2D 纸片本体：完全直立（rotation.x = 0，不趴在地上！）
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const cardGeom = new THREE.PlaneGeometry(1, 1);
    const cardMat = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const card = new THREE.Mesh(cardGeom, cardMat);
    card.castShadow = true;
    root.add(card);

    // 3. 头顶活动气泡
    const badgeCanvas = document.createElement("canvas");
    badgeCanvas.width = 192;
    badgeCanvas.height = 64;
    const badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badgeMat = new THREE.SpriteMaterial({
      map: badgeTex,
      transparent: true,
      depthTest: false,
    });
    const badgeSprite = new THREE.Sprite(badgeMat);
    badgeSprite.scale.set(2.0, 0.66, 1);
    badgeSprite.visible = false;
    root.add(badgeSprite);

    const actor: StandeeActor = {
      id,
      root,
      card,
      cardMat,
      canvas,
      texture,
      shadow,
      badgeSprite,
      badgeCanvas,
      badgeTex,
      lastBadgeText: "",
      currX: x,
      currZ: z,
      targetX: x,
      targetZ: z,
      facing4: "frontRight",
      activity: "",
      appearance,
    };
    this.applyActorHeight(actor, appearance.worldHeight);
    return actor;
  }

  private updateBadge(actor: StandeeActor, activity: string): void {
    const label = activity.trim();
    if (label === actor.lastBadgeText) return;
    actor.lastBadgeText = label;

    if (!label) {
      actor.badgeSprite.visible = false;
      return;
    }

    const ctx = actor.badgeCanvas.getContext("2d")!;
    ctx.clearRect(0, 0, 192, 64);

    ctx.fillStyle = "rgba(255, 250, 238, 0.92)";
    ctx.strokeStyle = "#8c5c38";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(24, 10, 144, 42, 21);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#4a3321";
    ctx.font = "600 22px system-ui, 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 96, 32);

    actor.badgeTex.needsUpdate = true;
    actor.badgeSprite.visible = true;
  }
}

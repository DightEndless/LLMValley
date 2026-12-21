// ============================================================
// 农场 3D 畜牧动物、冷鲜肉品台、农舍邮箱 & 瓦特工坊自动化设备
// ============================================================

import { buildAnimalRig } from "./farm-animals.ts";
import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

export interface RenderAnimalState {
  id: string;
  name: string;
  kind: "chicken" | "goose" | "cow" | "sheep" | string;
  housing: "coop" | "barn" | string;
  buildingId?: string;
  adult: boolean;
  health: number;
  readyProduce?: string;
}

export interface RenderLivestockBuildingState {
  map?: "farm" | "north_annex";
  id: string;
  kind: "coop" | "barn" | string;
  name?: string;
  level: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderLivestockState {
  hasCoop: boolean;
  hasBarn: boolean;
  coopLevel?: number;
  barnLevel?: number;
  hasButcherTable?: boolean;
  buildings?: RenderLivestockBuildingState[];
  animals: RenderAnimalState[];
}

export interface RenderMailboxState {
  unread: number;
  unclaimed: number;
}

export interface RenderAutomationState {
  lastReport?: { pausedReason?: string };
  siloBuilt: boolean;
  siloTier: number;
  collectors: Array<{ kind: string; targetId?: string }>;
  hubLevel: number;
  paused: boolean;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// ---------- 3D 体素动物模型（家鸡 / 灰鹅 / 奶牛 / 绵羊 —— 均含清晰眼睛与高光细节） ----------

export function buildAnimalMesh(kind: string, adult: boolean, hasReady: boolean): THREE.Group {
  return buildAnimalRig(kind, adult, hasReady).group;
}

// ---------- 3D 农舍邮箱（有新信时竖起红旗与金光信封） ----------

export function buildMailboxMesh(): { group: THREE.Group; flagMesh: THREE.Mesh; mailGlow: THREE.Mesh } {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  vb.block(-0.07, 0, -0.07, 0.14, 0.86, 0.14, 0x6e4b2c, { skipBottom: true });
  vb.block(-0.18, 0.82, -0.24, 0.36, 0.28, 0.48, 0x4b6a8a);
  vb.block(-0.16, 1.10, -0.22, 0.32, 0.08, 0.44, 0x5c7ea0);
  vb.block(-0.14, 0.86, 0.24, 0.28, 0.20, 0.04, 0x2c3c4f);
  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.82 }));

  const flagMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.26, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xd93a32, roughness: 0.5 }),
  );
  flagMesh.position.set(0.20, 0.96, 0.04);
  group.add(flagMesh);

  const mailGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.18, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xfff4d2,
      emissive: 0xffbe3b,
      emissiveIntensity: 0.75,
      roughness: 0.3,
    }),
  );
  mailGlow.position.set(0, 1.48, 0);
  mailGlow.visible = false;
  group.add(mailGlow);

  return { group, flagMesh, mailGlow };
}

// ---------- 3D 冷鲜肉品台 ----------

export function buildButcherTableMesh(): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  vb.block(-0.46, 0, -0.34, 0.12, 0.68, 0.12, 0x454952, { skipBottom: true });
  vb.block(0.34, 0, -0.34, 0.12, 0.68, 0.12, 0x454952, { skipBottom: true });
  vb.block(-0.46, 0, 0.22, 0.12, 0.68, 0.12, 0x454952, { skipBottom: true });
  vb.block(0.34, 0, 0.22, 0.12, 0.68, 0.12, 0x454952, { skipBottom: true });
  vb.block(-0.52, 0.68, -0.40, 1.04, 0.18, 0.80, 0xd8c09c); // 实木厚砧台
  vb.block(-0.40, 0.86, -0.26, 0.44, 0.06, 0.46, 0xcfe4f0); // 冷鲜冰盘
  vb.block(0.14, 0.86, -0.18, 0.24, 0.04, 0.32, 0x9aa4b2); // 斩骨刀
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.84 }));
  return g;
}

// ---------- 3D 瓦特工坊自动化设备（精修工匠蒸汽细节） ----------

export function buildAutoSiloMesh(tier: number): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  const h = 1.35 + Math.min(3, Math.max(1, tier)) * 0.28;
  // 厚石基座 + 铁轨托盘
  vb.block(-0.76, 0, -0.46, 1.52, 0.20, 0.92, 0x5d6169, { skipBottom: true });
  // 左原料仓（蓝灰铆钉罐 + 玻璃料位窗 + 阶梯黄铜顶盖）
  vb.block(-0.66, 0.20, -0.36, 0.58, h, 0.72, 0x4b627a);
  vb.block(-0.70, 0.46, -0.40, 0.66, 0.08, 0.80, 0x33404f); // 铁箍1
  vb.block(-0.70, 0.20 + h * 0.62, -0.40, 0.66, 0.08, 0.80, 0x33404f); // 铁箍2
  vb.block(-0.46, 0.56, 0.34, 0.18, h * 0.52, 0.05, 0x99d6f0); // 料位观察窗
  vb.block(-0.70, 0.20 + h, -0.40, 0.66, 0.14, 0.80, 0xc9963c);
  vb.block(-0.56, 0.34 + h, -0.26, 0.38, 0.16, 0.52, 0xd9a848);
  // 右成品仓（暖铜铆钉罐 + 玻璃料位窗 + 阶梯顶盖）
  vb.block(0.08, 0.20, -0.36, 0.58, h, 0.72, 0x946238);
  vb.block(0.04, 0.46, -0.40, 0.66, 0.08, 0.80, 0x5c3c22);
  vb.block(0.04, 0.20 + h * 0.62, -0.40, 0.66, 0.08, 0.80, 0x5c3c22);
  vb.block(0.28, 0.56, 0.34, 0.18, h * 0.52, 0.05, 0xffd778);
  vb.block(0.04, 0.20 + h, -0.40, 0.66, 0.14, 0.80, 0xd9a848);
  vb.block(0.18, 0.34 + h, -0.26, 0.38, 0.16, 0.52, 0xe8bc5a);
  // 顶部双联黄铜导料管 + 阀门
  vb.block(-0.22, 0.20 + h - 0.26, -0.10, 0.44, 0.16, 0.20, 0xc9963c);
  vb.block(-0.08, 0.20 + h - 0.10, -0.08, 0.16, 0.16, 0.16, 0xd9483b);
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.68 }));
  return g;
}

export function buildAutoHubMesh(hubLevel: number, paused: boolean): { group: THREE.Group; gear: THREE.Mesh } {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  const topY = 0.94 + Math.min(3, hubLevel) * 0.12;
  // 铸铁底座 + 斜面控制台 + 侧铜管
  vb.block(-0.50, 0, -0.40, 1.00, 0.20, 0.80, 0x3b414c, { skipBottom: true });
  vb.block(-0.44, 0.20, -0.34, 0.88, 0.72, 0.68, 0x4c5766);
  vb.block(-0.48, 0.88, -0.38, 0.96, 0.10, 0.76, 0xc9963c); // 黄铜围边
  vb.block(-0.36, 0.98, -0.28, 0.72, topY - 0.92, 0.56, 0x5c697a);
  // 发光状态仪表盘 + 左侧三色指示灯
  vb.block(-0.32, 0.44, 0.32, 0.46, 0.30, 0.06, 0x222830);
  vb.block(-0.28, 0.48, 0.36, 0.38, 0.22, 0.04, paused ? 0xe68d28 : 0x3fd688);
  vb.block(0.20, 0.64, 0.34, 0.12, 0.10, 0.05, 0xffe066);
  vb.block(0.20, 0.48, 0.34, 0.12, 0.10, 0.05, 0x52a8e8);
  // 两侧铜制蒸汽排管
  vb.block(-0.54, 0.24, -0.08, 0.10, 0.74, 0.16, 0xb87c3c);
  vb.block(0.44, 0.24, -0.08, 0.10, 0.74, 0.16, 0xb87c3c);
  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.62 }));

  // 顶部大型辐条齿轮组
  const gear = new THREE.Mesh(
    new THREE.CylinderGeometry(0.30, 0.30, 0.09, 10),
    new THREE.MeshStandardMaterial({ color: 0xe0ae48, roughness: 0.32, metalness: 0.58 }),
  );
  gear.position.set(0, topY + 0.18, 0);
  group.add(gear);
  return { group, gear };
}

export function buildCollectorMesh(kind: string): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  const accent = kind.includes("feeder") ? 0xd9a848 : kind.includes("harvest") ? 0x5a9e68 : 0x4f86b8;
  // 四脚铁支架 + 漏斗型收料斗 + 黄铜导向滑槽
  for (const [lx, lz] of [[-0.28, -0.24], [0.20, -0.24], [-0.28, 0.16], [0.20, 0.16]] as const) {
    vb.block(lx, 0, lz, 0.08, 0.36, 0.08, 0x3c424d, { skipBottom: true });
  }
  vb.block(-0.32, 0.36, -0.28, 0.64, 0.28, 0.56, 0x525d6b);
  vb.block(-0.38, 0.64, -0.34, 0.76, 0.18, 0.68, accent);
  vb.block(-0.28, 0.82, -0.24, 0.56, 0.06, 0.48, 0x2c323b); // 漏斗内口
  vb.block(-0.14, 0.22, 0.26, 0.28, 0.14, 0.22, 0xc9963c); // 前出料滑槽
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.70 }));
  return g;
}

interface AnimalActor {
  mesh: THREE.Group;
  homeX: number;
  homeZ: number;
  phase: number;
  speed: number;
  pose: ReturnType<typeof buildAnimalRig>["pose"];
  range: number;
  restingYaw: number;
}

export class FarmLivestockAndAutoSystem {
  readonly group = new THREE.Group();
  readonly annexAnimals = new THREE.Group();
  private readonly animalGroup = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly mailboxRig = buildMailboxMesh();

  private animalActors: AnimalActor[] = [];
  private hubGear: THREE.Mesh | null = null;
  private lastAnimalKey = "";
  private lastPropsKey = "";
  private hasUnreadMail = false;

  constructor() {
    this.group.name = "farm_livestock_and_auto";
    this.mailboxRig.group.position.set(31.2, 0, 9.2);
    this.group.add(this.mailboxRig.group);
    this.group.add(this.animalGroup);
    this.group.add(this.propsGroup);
  }

  sync(
    livestock?: RenderLivestockState,
    mailbox?: RenderMailboxState,
    automation?: RenderAutomationState,
    gameTime = 600,
    weather = "sunny",
  ): void {
    // 1. 邮箱未读红旗与金光提示
    this.hasUnreadMail = Boolean(mailbox && (mailbox.unread > 0 || mailbox.unclaimed > 0));
    this.mailboxRig.flagMesh.rotation.x = this.hasUnreadMail ? 0 : Math.PI * 0.46;
    this.mailboxRig.mailGlow.visible = this.hasUnreadMail;

    // 白天（06:00–19:00）且无雨雪时，动物在附带木围栏牧场内活动；夜晚或雨雪天回屋休息
    const minuteInDay = ((gameTime % 1440) + 1440) % 1440;
    const isDaytime = minuteInDay >= 360 && minuteInDay < 1140;
    const isClearWeather = weather !== "rain" && weather !== "storm" && weather !== "snow";
    this.annexAnimals.visible = this.animalGroup.visible = isDaytime && isClearWeather;

    // 2. 3D 畜牧动物同步（落在各自所属畜舍的南侧木围栏内）
    const animals = livestock?.animals ?? [];
    const buildings = livestock?.buildings ?? [];
    const bKey = buildings.map((b) => `${b.id}:${b.map}:${b.x},${b.y}`).join(";");
    const aKey = `${bKey}#` + animals.map((a) => `${a.id}:${a.kind}:${a.housing}:${a.buildingId ?? ""}:${a.adult ? 1 : 0}:${a.readyProduce ? 1 : 0}`).join("|");
    if (aKey !== this.lastAnimalKey) {
      this.lastAnimalKey = aKey;
      this.clearGroup(this.animalGroup);
      this.clearGroup(this.annexAnimals);
      this.animalActors = [];

      const byPen = new Map<string, { b: RenderLivestockBuildingState; list: RenderAnimalState[] }>();
      const fallbackCoop: RenderLivestockBuildingState = buildings.find((b) => b.kind === "coop") ?? { id: "coop", kind: "coop", level: 1, x: 11, y: 5, w: 4, h: 3 };
      const fallbackBarn: RenderLivestockBuildingState = buildings.find((b) => b.kind === "barn") ?? { id: "barn", kind: "barn", level: 1, x: 16, y: 4, w: 5, h: 4 };
      for (const a of animals) {
        const isCoop = a.housing === "coop";
        const b = (a.buildingId ? buildings.find((item) => item.id === a.buildingId) : undefined) ?? (isCoop ? fallbackCoop : fallbackBarn);
        let group = byPen.get(b.id);
        if (!group) {
          group = { b, list: [] };
          byPen.set(b.id, group);
        }
        group.list.push(a);
      }

      for (const { b, list } of byPen.values()) {
        const isCoop = b.kind === "coop";
        const count = list.length;
        const width = b.w;
        const left = b.x;
        const penTop = b.y + b.h;
        for (let idx = 0; idx < list.length; idx++) {
          const a = list[idx]!;
          // The trough occupies the rear right corner. Fill the middle lane first.
          const dense = count > 7;
          const row = idx < 4 ? 0 : idx < 7 ? -1 : 1;
          const slots = row === -1 ? 3 : row === 1 ? count - 7 : Math.min(count, 4);
          const col = idx - (row === 0 ? 0 : row === -1 ? 4 : 7);
          const span = width - (row === -1 ? 1.56 : .62);
          const margin = dense && row === 1 ? .09 : 0;
          const hx = left + .31 + margin + (col + .5) * (span - 2 * margin) / slots;
          const nearTrough = row === 0 && hx > left + width - 1.88;
          const hz = penTop + (isCoop ? 1.045 : 1.12) + row * (isCoop ? .565 : .635)
            + (nearTrough ? dense ? .04 : isCoop ? .18 : .13 : 0);
          const { group: mesh, pose } = buildAnimalRig(a.kind, a.adult, Boolean(a.readyProduce));
          const scale = dense ? .62 : count > 4 ? .79 : count === 4 ? .9 : 1;
          mesh.scale.setScalar(scale);
          mesh.position.set(hx, .065, hz);
          (b.map==="north_annex" ? this.annexAnimals : this.animalGroup).add(mesh);
          this.animalActors.push({
            mesh,
            pose,
            range: Math.min(row === 0 && count <= 4 ? .38 : .04,
              Math.max(.018, (span / slots - scale * (isCoop ? .96 : 1.32)) * .42)),
            restingYaw: (col < slots / 2 ? -1 : 1) * (dense ? 1.34 : .38),
            homeX: hx,
            homeZ: hz,
            phase: (hashStr(a.id) % 628) / 100,
            speed: a.kind === "cow" ? 0.55 : a.kind === "sheep" ? 0.70 : 1.05,
          });
        }
      }
    }

    // 3. 冷鲜肉品台 + 瓦特工坊自动化设备同步
    const pKey = JSON.stringify({
      butcher: Boolean(livestock?.hasButcherTable),
      silo: automation?.siloBuilt ? automation.siloTier : 0,
      hub: automation?.hubLevel ?? 0,
      paused: Boolean(automation?.paused),
      cols: (automation?.collectors ?? []).map((c) => `${c.kind}:${c.targetId ?? ""}`),
    });
    if (pKey !== this.lastPropsKey) {
      this.lastPropsKey = pKey;
      this.clearGroup(this.propsGroup);
      this.hubGear = null;

      if (livestock?.hasButcherTable) {
        const table = buildButcherTableMesh();
        table.position.set(15.2, 0, 9.2);
        this.propsGroup.add(table);
      }

      if (automation?.siloBuilt) {
        const silo = buildAutoSiloMesh(automation.siloTier || 1);
        silo.position.set(8.5, 0, 8.1);
        this.propsGroup.add(silo);
      }

      if ((automation?.hubLevel ?? 0) > 0) {
        const hub = buildAutoHubMesh(automation!.hubLevel, automation!.paused);
        hub.group.position.set(9.85, 0, 8.1);
        this.propsGroup.add(hub.group);
        this.hubGear = automation!.paused ? null : hub.gear;
      }

      const collectors = automation?.collectors ?? [];
      for (let i = 0; i < collectors.length; i++) {
        const c = collectors[i]!;
        const mesh = buildCollectorMesh(c.kind);
        if (c.kind.includes("coop")) {
          mesh.position.set(10.5, 0, 7.6 + (i % 2) * 0.9);
        } else if (c.kind.includes("barn")) {
          mesh.position.set(20.6, 0, 7.6 + (i % 2) * 0.9);
        } else {
          mesh.position.set(22.6 + (i % 4) * 0.95, 0, 10.6 + Math.floor(i / 4) * 0.9);
        }
        this.propsGroup.add(mesh);
      }
    }
  }

  update(elapsedSec: number): void {
    if (this.hasUnreadMail) {
      this.mailboxRig.mailGlow.position.y = 1.44 + Math.sin(elapsedSec * 3.4) * 0.08;
      this.mailboxRig.mailGlow.rotation.y = elapsedSec * 1.4;
    }
    if (this.hubGear) {
      this.hubGear.rotation.y = elapsedSec * 1.6;
    }
    if (!this.animalGroup.visible) return;
    for (const a of this.animalActors) {
      const t = elapsedSec * a.speed + a.phase;
      const angle = t * .93;
      const walk = Math.min(1, Math.abs(Math.cos(angle)) * 1.7) * Math.min(1, a.range * 7);
      const rest = Math.max(0, (Math.abs(Math.sin(angle)) - .76) / .24);
      const feed = rest * (a.speed > 1 ? .68 + .32*Math.cos(t*13) : 1);
      a.mesh.position.x = a.homeX + Math.sin(angle) * a.range;
      a.mesh.position.z = a.homeZ + Math.sin(angle*2) * Math.min(a.range, .035);
      a.mesh.rotation.y = a.range < .09 ? a.restingYaw + Math.sin(t)*.12 : Math.cos(angle)*1.32;
      a.pose(elapsedSec + a.phase, walk, feed);
    }
  }

  private clearGroup(g: THREE.Group): void {
    g.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    });
    g.clear();
  }
}

// ============================================================
// 农田地块、四连通连垄深色田埂、120ms 错峰涟漪动画、肥料与洒水器系统
//
// 兼容设计：
// - 不绑定固定矩形田框，按所有已开垦/有作物地块实时计算四邻接合并连垄；
// - 对比前后状态自动识别新翻耕/新浇水地块，以 120ms 错峰触发土屑/水波涟漪；
// - 按四连通分块 anchorKey 自动在田块内安放对应数量的 3D 体素洒水器。
// ============================================================

import { plant } from "./props/field-plants.ts";
import * as THREE from "../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../engine/voxel-builder.ts";
import { COMMON_COLORS } from "../engine/palette.ts";

export interface PlotState {
  id: string;
  map?: string;
  area: string;
  x: number;
  y: number;
  tilled: boolean;
  watered: boolean;
  fertilizer?: string;
  crop?: {
    id: string;
    name?: string;
    stage: number; // 0..4
    ready: boolean;
    forecast?: string;
  };
}

export type SprinklerMap = Record<string, { basic: number; quality: number }>;

interface RippleAnim {
  kind: "till" | "water";
  x: number;
  z: number;
  delay: number;
  age: number;
  duration: number;
  ringMesh: THREE.Mesh;
  particles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }>;
  started: boolean;
}

function fertilizerColor(kind: string): number {
  if (kind === "fert_quality_high") return 0x76e08b;
  if (kind === "fert_quality_basic") return 0xe8c45e;
  if (kind === "fert_speed_high") return 0xff785a;
  return 0xf29f6b;
}

function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

export class CropFieldSystem {
  readonly group = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private soilMesh: THREE.Mesh | null = null;
  private cropMesh: THREE.Mesh | null = null;
  private sprinklerMesh: THREE.Mesh | null = null;
  private sparklePoints: THREE.Points | null = null;
  private lastSignature = "";
  private prevPlotStates = new Map<string, { tilled: boolean; watered: boolean }>();
  private initialized = false;
  private ripples: RippleAnim[] = [];
  private readonly targetMap: string;

  constructor(targetMap = "farm") {
    this.targetMap = targetMap;
    this.group.name = `module:crops:${targetMap}`;
    this.fxGroup.name = `module:crops-fx:${targetMap}`;
    this.group.add(this.fxGroup);
  }

  /** 按最新地块数组更新（状态未变则跳过几何重建；增量触发 120ms 错峰翻耕/浇水涟漪） */
  sync(
    plots: PlotState[],
    bots?: ReadonlyArray<{ x: number; y: number; map?: string; activity?: string }>,
    sprinklers?: SprinklerMap,
  ): void {
    const farmPlots = plots.filter((p) =>
      this.targetMap === "farm" ? !p.map || p.map === "farm" : p.map === this.targetMap,
    );

    let sig = "";
    for (let i = 0; i < farmPlots.length; i++) {
      const p = farmPlots[i]!;
      if (!p.tilled && !p.crop) continue;
      sig += `${p.x},${p.y}:${p.tilled ? 1 : 0}${p.watered ? 1 : 0}${p.fertilizer ?? ""}${p.crop ? p.crop.id + p.crop.stage : ""}|`;
    }
    if (sprinklers) {
      const sKeys = Object.keys(sprinklers).sort();
      for (const k of sKeys) {
        const s = sprinklers[k]!;
        sig += `S:${k}=${s.basic},${s.quality}|`;
      }
    }
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    // 1. 检测本轮新翻耕/新浇水地块，安排 120ms 错峰涟漪动画
    const newlyTilled: PlotState[] = [];
    const newlyWatered: PlotState[] = [];
    const nextMap = new Map<string, { tilled: boolean; watered: boolean }>();

    for (const p of farmPlots) {
      const k = coordKey(p.x, p.y);
      nextMap.set(k, { tilled: p.tilled, watered: p.watered });
      if (this.initialized) {
        const prev = this.prevPlotStates.get(k);
        if (p.tilled && !prev?.tilled) newlyTilled.push(p);
        if (p.watered && !prev?.watered) newlyWatered.push(p);
      }
    }
    this.prevPlotStates = nextMap;
    this.initialized = true;

    if (newlyTilled.length > 0) {
      this.enqueueRipples("till", newlyTilled, bots);
    }
    if (newlyWatered.length > 0) {
      this.enqueueRipples("water", newlyWatered, bots);
    }

    // 2. 重建合并连垄田埂、肥料、作物与洒水器网格
    this.disposeMeshes();

    const activeMap = new Map<string, PlotState>();
    for (const p of farmPlots) {
      if (p.tilled || p.crop) activeMap.set(coordKey(p.x, p.y), p);
    }

    const soilVb = new VoxelBuilder();
    const cropVb = new VoxelBuilder();
    const sprinklerVb = new VoxelBuilder();
    const sparkleCoords: number[] = [];

    for (const p of activeMap.values()) {
      const rand = seededRand(p.x * 73856093 ^ p.y * 19349663);
      const hasN = activeMap.has(coordKey(p.x, p.y - 1));
      const hasS = activeMap.has(coordKey(p.x, p.y + 1));
      const hasW = activeMap.has(coordKey(p.x - 1, p.y));
      const hasE = activeMap.has(coordKey(p.x + 1, p.y));

      // 连垄主体：相邻边紧贴无缝合并，外露边内缩 0.04 并加厚深色田埂包边
      const baseColors = p.watered ? COMMON_COLORS.soilWet : COMMON_COLORS.soilDry;
      const ridgeColors = p.watered ? COMMON_COLORS.soilWetRidge : COMMON_COLORS.soilDryRidge;
      const bermCol = p.watered ? 0x3b2619 : 0x5c3e28;

      const x0 = hasW ? p.x : p.x + 0.04;
      const x1 = hasE ? p.x + 1 : p.x + 0.96;
      const z0 = hasN ? p.y : p.y + 0.04;
      const z1 = hasS ? p.y + 1 : p.y + 0.96;

      soilVb.block(x0, 0.01, z0, x1 - x0, 0.11, z1 - z0, pick(baseColors, rand()), {
        skipBottom: true,
      });

      // 三条连贯水平土垄（有东西邻格时无缝贯通）
      const rx0 = hasW ? p.x : p.x + 0.09;
      const rx1 = hasE ? p.x + 1 : p.x + 0.91;
      for (let r = 0; r < 3; r++) {
        const rz = p.y + 0.14 + r * 0.27;
        soilVb.block(rx0, 0.11, rz, rx1 - rx0, 0.06, 0.16, pick(ridgeColors, rand()), {
          skipBottom: true,
        });
      }

      // 外露边缘生成深色田埂包边（让连通块视觉上浑然一体）
      // 坐标决定土粒位置，邻田翻耕时不会重新洗牌。
      // 将外缘打散成土块，内格仍保持连续垄线。
      for (const edge of [0,1,2,3]) {
        if(edge===0?hasN:edge===1?hasS:edge===2?hasW:hasE) continue;
        for(let j=0;j<3;j++){
          const n=(p.x*11+p.y*7+edge*13+j*3)%7;
          const t=.17+.31*j+.011*n, u=edge%2?.952:.048;
          soilVb.box(p.x+(edge<2?t:u),.171,p.y+(edge<2?u:t),
            edge<2?.12+.014*n:.085,.017+.003*n,edge<2?.085:.115+.014*n,
            p.watered?0x533b2f:n%2?0xa06741:0x845234,{skipBottom:true});
        }
      }
      const dx = ((p.x * 13 + p.y * 7) % 11) * 0.025;
      soilVb.box(p.x + 0.22 + dx, 0.177, p.y + 0.21, 0.10, 0.03, 0.07, p.watered ? 0x694534 : 0xbe8251, { skipBottom: true });
      if (p.watered) soilVb.box(p.x + 0.80 - dx, 0.126, p.y + 0.62, 0.17, 0.01, 0.05, 0x776a60, { skipBottom: true });
      if (!hasN) soilVb.block(x0, 0.02, p.y + 0.01, x1 - x0, 0.15, 0.07, bermCol, { skipBottom: true });
      if (!hasS) soilVb.block(x0, 0.02, p.y + 0.92, x1 - x0, 0.15, 0.07, bermCol, { skipBottom: true });
      if (!hasW) soilVb.block(p.x + 0.01, 0.02, z0, 0.07, 0.15, z1 - z0, bermCol, { skipBottom: true });
      if (!hasE) soilVb.block(p.x + 0.92, 0.02, z0, 0.07, 0.15, z1 - z0, bermCol, { skipBottom: true });

      // 肥料颗粒点缀
      if (p.fertilizer) {
        const fCol = fertilizerColor(p.fertilizer);
        for (let k = 0; k < 4; k++) {
          const fx = p.x + 0.18 + rand() * 0.64;
          const fz = p.y + 0.18 + rand() * 0.64;
          soilVb.box(fx, 0.19, fz, 0.07, 0.05, 0.07, fCol, { skipBottom: true });
        }
      }

      // 作物 5 个生长阶段（0~4）
      if (p.crop) {
        const cx = p.x + 0.5;
        const cz = p.y + 0.5;
        const stage = Math.max(0, Math.min(4, Math.floor(p.crop.stage)));
        const glint = plant(cropVb, p.crop.id, cx, cz, stage);
        if (stage === 4) sparkleCoords.push(cx, glint, cz);
      }
    }

    // 3. 按连通块 anchorKey 摆放对应的 3D 体素洒水器（不占用作物格中心）
    if (sprinklers && Object.keys(sprinklers).length > 0) {
      this.appendPatchSprinklers(sprinklerVb, activeMap, sprinklers);
    }

    if (!soilVb.isEmpty) {
      this.soilMesh = soilVb.toMesh({ castShadow: false, receiveShadow: true, roughness: 0.95 });
      this.group.add(this.soilMesh);
    }
    if (!cropVb.isEmpty) {
      this.cropMesh = cropVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.86 });
      this.group.add(this.cropMesh);
    }
    if (!sprinklerVb.isEmpty) {
      this.sprinklerMesh = sprinklerVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.45 });
      this.group.add(this.sprinklerMesh);
    }
    if (sparkleCoords.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(sparkleCoords, 3));
      const m = new THREE.PointsMaterial({
        color: 0xffe885,
        size: 4,
        sizeAttenuation: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.85,
      });
      this.sparklePoints = new THREE.Points(g, m);
      this.group.add(this.sparklePoints);
    }
  }

  /** 对四连通田块定位并绘制基础/高级 3D 体素洒水器 */
  private appendPatchSprinklers(
    vb: VoxelBuilder,
    activeMap: Map<string, PlotState>,
    sprinklers: SprinklerMap,
  ): void {
    const visited = new Set<string>();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

    for (const [k, start] of activeMap.entries()) {
      if (visited.has(k)) continue;
      const comp: PlotState[] = [];
      const queue: PlotState[] = [start];
      visited.add(k);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        comp.push(cur);
        for (const [dx, dy] of dirs) {
          const nk = coordKey(cur.x + dx, cur.y + dy);
          if (!visited.has(nk) && activeMap.has(nk)) {
            visited.add(nk);
            queue.push(activeMap.get(nk)!);
          }
        }
      }
      comp.sort((a, b) => (a.y - b.y) || (a.x - b.x));
      const anchorKey = coordKey(comp[0]!.x, comp[0]!.y);
      const cfg = sprinklers[anchorKey];
      if (!cfg) continue;

      const total = Math.min(12, (cfg.basic || 0) + (cfg.quality || 0));
      if (total <= 0) continue;

      for (let i = 0; i < total; i++) {
        const isQuality = i < (cfg.quality || 0);
        const pickIdx = Math.min(comp.length - 1, Math.floor(((i + 0.5) / total) * comp.length));
        const host = comp[pickIdx]!;
        // 放在地块角落交界处，避免遮挡格心作物
        const sx = host.x + 0.88;
        const sz = host.y + 0.88;
        const bodyCol = isQuality ? 0x626b78 : 0x7c828a;
        const accentCol = isQuality ? 0xe8b648 : 0xc87440;
        vb.box(sx, 0.20, sz, 0.20, 0.16, 0.20, bodyCol, { skipBottom: true });
        vb.box(sx, 0.36, sz, 0.10, 0.20, 0.10, bodyCol);
        vb.box(sx, 0.46, sz, 0.32, 0.08, 0.08, accentCol);
        vb.box(sx, 0.46, sz, 0.08, 0.08, 0.32, accentCol);
        vb.box(sx, 0.52, sz, 0.12, 0.08, 0.12, isQuality ? 0x6be0ff : accentCol);
      }
    }
  }

  /** 将新翻耕/新浇水地块按距离排序，以 120ms 间隔错峰入队涟漪动效 */
  private enqueueRipples(
    kind: "till" | "water",
    changed: PlotState[],
    bots?: ReadonlyArray<{ x: number; y: number; map?: string; activity?: string }>,
  ): void {
    // 选择涟漪源点：优先匹配正在开垦/浇水的农场居民，其次取变动地块质心
    let ox = 0;
    let oz = 0;
    const worker = bots?.find(
      (b) =>
        (b.map ?? "farm") === this.targetMap &&
        ((kind === "till" && b.activity === "开垦") || (kind === "water" && b.activity === "浇水")),
    );
    if (worker) {
      ox = worker.x;
      oz = worker.y;
    } else {
      for (const p of changed) {
        ox += p.x + 0.5;
        oz += p.y + 0.5;
      }
      ox /= Math.max(1, changed.length);
      oz /= Math.max(1, changed.length);
    }

    const sorted = [...changed]
      .sort((a, b) => {
        const da = Math.hypot(a.x + 0.5 - ox, a.y + 0.5 - oz);
        const db = Math.hypot(b.x + 0.5 - ox, b.y + 0.5 - oz);
        return da - db;
      })
      .slice(0, 28); // 单波最多 28 个错峰涟漪，防止极端批量操作创建过多网格

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i]!;
      const cx = p.x + 0.5;
      const cz = p.y + 0.5;
      const ringCol = kind === "water" ? 0x6cd4ff : 0xc49562;
      const ringGeo = new THREE.RingGeometry(0.14, 0.24, 16);
      const ringMat = new THREE.MeshBasicMaterial({
        color: ringCol,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI * 0.5;
      ringMesh.position.set(cx, 0.19, cz);
      ringMesh.visible = false;
      this.fxGroup.add(ringMesh);

      const particles: RippleAnim["particles"] = [];
      const pCount = 4;
      const pCol = kind === "water" ? 0x8be2ff : 0x8f623c;
      for (let k = 0; k < pCount; k++) {
        const ang = (k / pCount) * Math.PI * 2 + i * 0.7;
        const pm = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, 0.09, 0.09),
          new THREE.MeshBasicMaterial({ color: pCol, transparent: true, opacity: 0.9 }),
        );
        pm.position.set(cx, 0.20, cz);
        pm.visible = false;
        this.fxGroup.add(pm);
        particles.push({
          mesh: pm,
          vx: Math.cos(ang) * (0.9 + (k % 2) * 0.4),
          vy: kind === "water" ? 1.85 : 1.55,
          vz: Math.sin(ang) * (0.9 + (k % 2) * 0.4),
        });
      }

      this.ripples.push({
        kind,
        x: cx,
        z: cz,
        delay: kind === "water" ? 0 : i * 0.12, // 严格每 120ms 有序错峰
        age: 0,
        duration: 0.62,
        ringMesh,
        particles,
        started: false,
      });
    }
  }

  /** 轻微风吹呼吸、成熟星光与 120ms 错峰涟漪推进 */
  update(dt: number, elapsedSec: number): void {
    if (this.cropMesh) {
      // 改为均匀柔和的微幅垂直呼吸（不再绕世界原点旋转，避免远端田块大幅度悬浮起伏）
      const breathe = 0.5 + 0.5 * Math.sin(elapsedSec * 1.8);
      this.cropMesh.position.y = breathe * 0.032;
      this.cropMesh.rotation.z = 0;
    }
    if (this.sparklePoints) {
      this.sparklePoints.position.y = Math.sin(elapsedSec * 3.0) * 0.06;
      const mat = this.sparklePoints.material as THREE.PointsMaterial;
      mat.opacity = 0.55 + 0.35 * Math.sin(elapsedSec * 3.6);
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i]!;
      if (rp.delay > 0) {
        rp.delay -= dt;
        continue;
      }
      if (!rp.started) {
        rp.started = true;
        rp.ringMesh.visible = true;
        for (const pt of rp.particles) pt.mesh.visible = true;
      }
      rp.age += dt;
      const t = Math.min(1, rp.age / rp.duration);
      const scale = 0.65 + t * 2.25;
      rp.ringMesh.scale.setScalar(scale);
      (rp.ringMesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.78;

      for (const pt of rp.particles) {
        pt.vy -= dt * 6.8;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y = Math.max(0.14, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        (pt.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
      }

      if (rp.age >= rp.duration) {
        this.fxGroup.remove(rp.ringMesh);
        rp.ringMesh.geometry.dispose();
        (rp.ringMesh.material as THREE.Material).dispose();
        for (const pt of rp.particles) {
          this.fxGroup.remove(pt.mesh);
          pt.mesh.geometry.dispose();
          (pt.mesh.material as THREE.Material).dispose();
        }
        this.ripples.splice(i, 1);
      }
    }
  }

  private disposeMeshes(): void {
    for (const obj of [this.soilMesh, this.cropMesh, this.sprinklerMesh, this.sparklePoints]) {
      if (!obj) continue;
      this.group.remove(obj);
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
    this.soilMesh = null;
    this.cropMesh = null;
    this.sprinklerMesh = null;
    this.sparklePoints = null;
  }
}

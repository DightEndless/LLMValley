// ============================================================
// 伪 2D 像素物品 3D 挤出展示模块（VoxelItem）
//
// 将 32×32 物品像素图按行游程合批挤出为立体体素板，用于：
// 1. 物品详情弹窗的 3D 可拖拽转台预览（Item3DShowcase）
// 2. 农场出货箱上方悬浮展示的高价值物品（ShippingBinShowcase）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { resolveItemIconSpec } from "./item-icons.ts";
import type { BuildingSpec } from "../buildings/registry.ts";

const geometryCache = new Map<string, Promise<THREE.BufferGeometry>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load item icon: ${url}`));
    img.src = url;
  });
}

export function loadExtrudedItemGeometry(iconUrl: string): Promise<THREE.BufferGeometry> {
  const cached = geometryCache.get(iconUrl);
  if (cached) return cached;

  const task = (async () => {
    const img = await loadImage(iconUrl);
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 32, 32);
    ctx.drawImage(img, 0, 0, 32, 32);
    const { data } = ctx.getImageData(0, 0, 32, 32);

    let minX = 32;
    let maxX = -1;
    let minY = 32;
    let maxY = -1;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const a = data[(y * 32 + x) * 4 + 3] ?? 0;
        if (a >= 128) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const vb = new VoxelBuilder();
    if (maxX < minX || maxY < minY) {
      vb.box(0, 0, 0, 0.4, 0.4, 0.1, 0xd8b478);
      return vb.toGeometry();
    }

    const u = 1 / 32;
    const slabDepth = 2.2 * u;
    const cxCenter = (minX + maxX) * 0.5;
    const cyCenter = (minY + maxY) * 0.5;

    // 按行游程合批相同颜色像素，显著减少面片数
    for (let y = minY; y <= maxY; y++) {
      let x = minX;
      while (x <= maxX) {
        const idx = (y * 32 + x) * 4;
        const a = data[idx + 3] ?? 0;
        if (a < 128) {
          x++;
          continue;
        }
        const r = data[idx] ?? 0;
        const g = data[idx + 1] ?? 0;
        const b = data[idx + 2] ?? 0;
        const hex = (r << 16) | (g << 8) | b;
        let runEnd = x + 1;
        while (runEnd <= maxX) {
          const nIdx = (y * 32 + runEnd) * 4;
          const na = data[nIdx + 3] ?? 0;
          if (na < 128) break;
          const nHex = ((data[nIdx] ?? 0) << 16) | ((data[nIdx + 1] ?? 0) << 8) | (data[nIdx + 2] ?? 0);
          if (nHex !== hex) break;
          runEnd++;
        }
        const runW = runEnd - x;
        const cx = ((x + runEnd - 1) * 0.5 - cxCenter) * u;
        const cy = (cyCenter - y) * u;
        vb.box(cx, cy, 0, runW * u, u, slabDepth, hex);
        x = runEnd;
      }
    }

    return vb.toGeometry();
  })();

  geometryCache.set(iconUrl, task);
  return task;
}

export async function createExtrudedItemMesh(iconUrl: string, scale = 1): Promise<THREE.Mesh> {
  const geom = await loadExtrudedItemGeometry(iconUrl);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.06,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.scale.setScalar(scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class Item3DShowcase {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly holder = new THREE.Group();
  private rafId: number | null = null;
  private loadSeq = 0;
  private isOpen = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private rotY = 0.45;
  private rotX = 0.18;
  private lastFrameMs = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(220, 220);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    this.camera.position.set(0, 0.15, 2.35);
    this.camera.lookAt(0, 0, 0);

    const ambient = new THREE.AmbientLight(0xfff4e0, 1.35);
    const key = new THREE.DirectionalLight(0xfff1d6, 1.85);
    key.position.set(2.2, 3.0, 2.8);
    const rim = new THREE.DirectionalLight(0x9bc8ff, 0.75);
    rim.position.set(-2.5, 1.2, -2.2);
    this.scene.add(ambient, key, rim, this.holder);

    const dom = this.renderer.domElement;
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      dom.style.cursor = "grabbing";
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.rotY += dx * 0.015;
      this.rotX = Math.max(-0.85, Math.min(0.85, this.rotX + dy * 0.012));
    });
    const endDrag = () => {
      this.dragging = false;
      dom.style.cursor = "grab";
    };
    dom.addEventListener("pointerup", endDrag);
    dom.addEventListener("pointercancel", endDrag);
  }

  open(iconUrl: string): void {
    this.isOpen = true;
    this.rotY = 0.45;
    this.rotX = 0.18;
    const seq = ++this.loadSeq;
    this.clearHolder();

    void createExtrudedItemMesh(iconUrl, 1.12)
      .then((mesh) => {
        if (!this.isOpen || seq !== this.loadSeq) {
          (mesh.material as THREE.Material).dispose();
          return;
        }
        this.clearHolder();
        this.holder.add(mesh);
      })
      .catch(() => {
        // 图标缺失时保持空舞台，左侧仍展示 2D 文本信息
      });

    if (this.rafId === null) {
      this.lastFrameMs = performance.now();
      const tick = (now: number) => {
        if (!this.isOpen) {
          this.rafId = null;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
        this.lastFrameMs = now;
        if (!this.dragging) {
          this.rotY += dt * 0.95;
        }
        this.holder.rotation.set(this.rotX, this.rotY, 0);
        this.holder.position.y = Math.sin(now * 0.0028) * 0.035;
        this.renderer.render(this.scene, this.camera);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  close(): void {
    this.isOpen = false;
    this.dragging = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.clearHolder();
  }

  private clearHolder(): void {
    while (this.holder.children.length > 0) {
      const child = this.holder.children[0]!;
      this.holder.remove(child);
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.dispose();
      }
    }
  }
}

export interface ShippingBinShowcaseItem {
  id?: string;
  name: string;
  count: number;
  kind?: string;
  subtotal?: number;
}

export class ShippingBinShowcase {
  readonly group = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private currentUrl = "";
  private loadSeq = 0;

  constructor() {
    this.group.name = "shipping-bin-showcase";
    this.group.visible = false;
    this.group.add(this.pivot);
  }

  sync(items: readonly ShippingBinShowcaseItem[] | undefined, binSpec: BuildingSpec | undefined): void {
    if (!items || items.length === 0 || !binSpec) {
      this.group.visible = false;
      return;
    }
    let best = items[0]!;
    for (let i = 1; i < items.length; i++) {
      const cur = items[i]!;
      if ((cur.subtotal ?? cur.count) > (best.subtotal ?? best.count)) {
        best = cur;
      }
    }
    const spec = resolveItemIconSpec(best.id, best.kind);
    this.group.position.set(binSpec.x + binSpec.w * 0.5, 1.75, binSpec.y + binSpec.h * 0.5);
    this.group.visible = true;

    if (spec.extrudeUrl === this.currentUrl) return;
    this.currentUrl = spec.extrudeUrl;
    const seq = ++this.loadSeq;

    void createExtrudedItemMesh(spec.extrudeUrl, 0.72)
      .then((mesh) => {
        if (seq !== this.loadSeq) {
          (mesh.material as THREE.Material).dispose();
          return;
        }
        this.clearPivot();
        this.pivot.add(mesh);
      })
      .catch(() => {
        if (seq === this.loadSeq) {
          this.clearPivot();
          this.group.visible = false;
        }
      });
  }

  update(elapsedSec: number): void {
    if (!this.group.visible) return;
    this.pivot.rotation.y = elapsedSec * 1.15;
    this.pivot.position.y = Math.sin(elapsedSec * 2.4) * 0.08;
  }

  private clearPivot(): void {
    while (this.pivot.children.length > 0) {
      const child = this.pivot.children[0]!;
      this.pivot.remove(child);
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.dispose();
      }
    }
  }
}

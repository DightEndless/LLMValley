// ============================================================
// 3/4 正向俯斜 2.5D 固定视角相机控制器
//
// 特点：
// - 默认一打开就是完美的农场全貌构图（零学习成本，适合 B 站录屏）
// - 不旋转视角，始终保持 3/4 星露谷正面朝向（避免背面浪费与晕眩）
// - 支持丝滑有界拖拽平移 + 滚轮缩放 + 一键回全貌
// ============================================================

import * as THREE from "../vendor/three.module.min.js";

export class FarmCameraController {
  readonly camera: THREE.PerspectiveCamera;

  /** 默认观察焦点（可随当前场景农场/城镇动态切换） */
  private readonly homeTarget = new THREE.Vector3(25.5, 0, 20.5);
  private homeZoomScale = 1.0;
  private mineFrame = false;
  private roomSize?: { width: number; depth: number };
  private bounds = { minX: 8, maxX: 42, minZ: 6, maxZ: 34 };
  private target = new THREE.Vector3(25.5, 0, 20.5);
  private desiredTarget = new THREE.Vector3(25.5, 0, 20.5);

  /** 镜头缩放系数：约 1.25 = 完整全貌，0.38 = 近看作物细节，1.65 = 远观山谷 */
  private zoom = 1.24;
  private desiredZoom = 1.24;
  private titleActive = false;
  private titleBlend = 0;
  private titleTime = 0;
  private titleCenterZ = 9;
  private readonly titleTarget = new THREE.Vector3(25.5, 0, -4);
  private readonly titleOffset = new THREE.Vector3();
  private readonly cameraLookAt = new THREE.Vector3();

  setTitleMode(enabled: boolean, centerZ = -4): void {
    this.titleActive = enabled;
    if (enabled) this.titleCenterZ = centerZ;
    this.dragging = false;
    if (!enabled) this.focusAt(25, 12, 0.95);
  }

  /** 3/4 固定仰角：高 38、向南退 46 → 仰角约 39.5°，兼顾平面可读性与立体层次 */
  private readonly baseOffset = new THREE.Vector3(0, 38, 46);

  preserveFrameZoom = false;
  onManualPan?: () => void;
  expeditionBounds?:{minX:number;maxX:number;minZ:number;maxZ:number};
  followAt(x: number, z: number): void {
    if (this.dragging) return;
    this.desiredTarget.set(x, 0, z);
  }

  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private panCancelledFollow = false;

  private readonly domElement: HTMLElement;

  constructor(domElement: HTMLElement) {
    this.domElement = domElement;
    const aspect = Math.max(0.5, domElement.clientWidth / Math.max(1, domElement.clientHeight));
    // 25° 低畸变长焦透视：既像正交 2.5D 一样规整，又能自然呈现远山与天空霞光
    this.camera = new THREE.PerspectiveCamera(25, aspect, 1, 320);

    this.fitHomeZoom();
    this.zoom = this.desiredZoom;
    this.applyCameraImmediate();
    this.bindEvents();
  }

  /** 根据窗口宽高比计算最佳全貌缩放，确保任何分辨率一打开都刚好装下整个场景 */
  private computeHomeZoom(): number {
    if (this.roomSize) {
      // 近端地板比北墙更靠近镜头，按透视锥同时留出门前台阶与烟囱的空间。
      const { width, depth } = this.roomSize;
      const distance = this.baseOffset.length();
      const slope = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * .5));
      const near = depth * .5 + 2.7;
      const vertical = (near * this.baseOffset.y / distance + .54) / slope;
      const horizontal = (width * .5 + 1.20) / (slope * this.camera.aspect);
      return (Math.max(vertical, horizontal) + near * this.baseOffset.z / distance) / distance;
    }
    const aspect = Math.max(0.5, this.domElement.clientWidth / Math.max(1, this.domElement.clientHeight));
    const base = aspect >= 1.65 ? 1.24 : aspect >= 1.3 ? 1.38 : 1.56;
    if(this.mineFrame) return Math.max(.437 * (this.camera.aspect >= 1.65 ? 1.24 : this.camera.aspect >= 1.3 ? 1.38 : 1.56), .502 / this.camera.aspect);
    return base * this.homeZoomScale;
  }

  /** 剖面房间的北墙、烟囱高于南侧门槛，观察中心略偏北。 */
  setInteriorFrame(width: number, depth: number, bounds?: THREE.Box3): void {
    const left = bounds?.min.x ?? 0, right = bounds?.max.x ?? width;
    this.setSceneFrame((left + right) / 2, depth / 2 - 1.5, "cutaway", right - left, depth);
  }

  /** 切换场景（农场 / 户外蓝图 / 室内剖面房间）时更新全貌中心与平移边界 */
  setSceneFrame(cx: number, cz: number, zoomScale: number | "cutaway" | "mine" = 1.0, mapW = 50, mapH = 40): void {
    this.mineFrame = zoomScale === "mine";
    this.roomSize = zoomScale === "cutaway" ? { width: mapW, depth: mapH } : undefined;
    const savedZoom = this.desiredZoom;
    this.homeTarget.set(cx, 0, cz);
    this.homeZoomScale = typeof zoomScale === "number" ? zoomScale : 1;
    const marginX = Math.min(4, mapW * 0.18);
    const marginZ = Math.min(4, mapH * 0.18);
    this.bounds = {
      minX: Math.min(cx, Math.max(marginX, mapW * 0.14)),
      maxX: Math.max(cx, Math.min(mapW - marginX, mapW * 0.86)),
      minZ: Math.min(cz, Math.max(marginZ, mapH * 0.14)),
      maxZ: Math.max(cz, Math.min(mapH - marginZ, mapH * 0.86)),
    };
    this.resetView();
    if (this.preserveFrameZoom) this.desiredZoom = savedZoom;
  }

  private fitHomeZoom(): void {
    this.desiredZoom = this.computeHomeZoom();
  }

  /** 一键回到农场全貌 */
  resetView(): void {
    this.desiredTarget.copy(this.homeTarget);
    this.fitHomeZoom();
  }

  /** 平滑聚焦到指定格子（例如点击 bot 或地块时，自动适配当前场景边界） */
  focusAt(gridX: number, gridY: number, targetZoom = 0.62): void {
    this.desiredTarget.set(
      THREE.MathUtils.clamp(gridX, this.bounds.minX, this.bounds.maxX),
      0,
      THREE.MathUtils.clamp(gridY, this.bounds.minZ, this.bounds.maxZ),
    );
    this.desiredZoom = THREE.MathUtils.clamp(targetZoom, 0.24, 1.35);
  }

  /** 读取当前相机目标位置与缩放，供工坊预览结束后平滑恢复 */
  getViewState(): { x: number; z: number; zoom: number } {
    return {
      x: this.desiredTarget.x,
      z: this.desiredTarget.z,
      zoom: this.desiredZoom,
    };
  }

  /** 平滑恢复之前记录的相机视角 */
  restoreViewState(state: { x: number; z: number; zoom: number }): void {
    this.desiredTarget.set(
      THREE.MathUtils.clamp(state.x, this.bounds.minX, this.bounds.maxX),
      0,
      THREE.MathUtils.clamp(state.z, this.bounds.minZ, this.bounds.maxZ),
    );
    this.desiredZoom = THREE.MathUtils.clamp(state.zoom, 0.24, this.maxZoom());
  }

  /** 放大 / 缩小按钮 */
  zoomBy(factor: number): void {
    this.desiredZoom = THREE.MathUtils.clamp(this.desiredZoom * factor, 0.24, this.maxZoom());
  }

  private maxZoom(): number {
    return this.roomSize ? Math.max(1.7, this.computeHomeZoom()) : 1.7;
  }

  /** 最近一次鼠标交互是否是拖拽（用来区分点击地块 vs 拖动画面） */
  wasDragging(): boolean {
    return this.dragMoved;
  }

  resize(): void {
    const fittingRoom = (this.roomSize || this.mineFrame) && this.desiredZoom === this.computeHomeZoom();
    const w = Math.max(1, this.domElement.clientWidth);
    const h = Math.max(1, this.domElement.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (fittingRoom) this.fitHomeZoom();
  }

  update(dt: number): void {
    const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (this.titleActive && !reducedMotion) this.titleTime += dt;
    this.titleBlend = THREE.MathUtils.lerp(this.titleBlend, this.titleActive ? 1 : 0, reducedMotion ? 1 : 1 - Math.exp(-dt * 1.8));
    if (this.titleBlend < .0001 && !this.titleActive) this.titleBlend = 0;
    const alpha = 1 - Math.exp(-dt * 9.5);
    this.target.lerp(this.desiredTarget, alpha);
    this.zoom = THREE.MathUtils.lerp(this.zoom, this.desiredZoom, alpha);
    this.applyCameraImmediate();
  }

  get titleWeight(): number { return this.titleBlend; }
  get showingValley(): boolean { return this.titleActive || this.titleBlend > .24; }

  private applyCameraImmediate(): void {
    this.camera.position
      .copy(this.target)
      .addScaledVector(this.baseOffset, this.zoom);
    // Track the valley horizontally; keep the town and lake in the open side of the menu.
    const phase = this.titleTime * .032;
    const angle = -.16 * Math.cos(phase);
    const travel = Math.sin(phase);
    this.titleTarget.x = 9 + 69 * travel;
    this.titleTarget.z = this.titleCenterZ - 16 * Math.max(0, -travel) ** 2;
    const scale = Math.min(2.32, 4.85 / this.camera.aspect);
    // Reserve depth precision for distant voxel details, without changing gameplay clipping.
    const near = 1 + 15 * this.titleBlend;
    if (Math.abs(this.camera.near - near) > .001 || (near === 1 && this.camera.near !== 1)) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    this.titleOffset.set(Math.sin(angle) * 46, 38, Math.cos(angle) * 46).multiplyScalar(scale).add(this.titleTarget);
    this.camera.position.lerp(this.titleOffset, this.titleBlend);
    this.cameraLookAt.copy(this.target).lerp(this.titleTarget, this.titleBlend);
    this.camera.lookAt(this.cameraLookAt);
  }

  private bindEvents(): void {
    const el = this.domElement;

    el.addEventListener("pointerdown", (e) => {
      if (this.titleActive || (e.button !== 0 && e.button !== 1)) return;
      this.dragging = true;
      this.dragMoved = false;
      this.panCancelledFollow = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      if (Math.hypot(dx, dy) > 3) {
        this.dragMoved = true;
      }
      if (!this.panCancelledFollow && Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) >= (this.mineFrame?6:120)) {
        this.panCancelledFollow = true;
        this.onManualPan?.();
      }
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      // 拖拽灵敏度随缩放自适应
      const panSpeed = 0.048 * this.zoom;
      const limits=this.mineFrame&&this.expeditionBounds||this.bounds;
      this.desiredTarget.x = THREE.MathUtils.clamp(
        this.desiredTarget.x - dx * panSpeed,
        limits.minX,
        limits.maxX,
      );
      this.desiredTarget.z = THREE.MathUtils.clamp(
        this.desiredTarget.z - dy * panSpeed * 1.35,
        limits.minZ,
        limits.maxZ,
      );
    });

    const endDrag = (e: PointerEvent) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);

    el.addEventListener(
      "wheel",
      (e) => {
        if (this.titleActive) return;
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.09 : 0.91;
        this.zoomBy(factor);
      },
      { passive: false },
    );
  }
}

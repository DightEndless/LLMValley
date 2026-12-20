import * as THREE from "../../vendor/three.module.min.js";
import { BODY_PRESETS, defaultAppearance, type Appearance } from "../character/skeleton.ts";
import {proofLabels} from "../character/design-brief.ts";
import { normalizeAppearance } from "../character/voxel-system.ts";
import { createVoxelHumanRig } from "../character/voxel-human.ts";
import {updateAtelierPose} from "../character/atelier-pose.ts";
import { createVoxelTool, createVoxelOrcaRig, createVoxelCrabRig } from "../character/voxel-mascots.ts";
import { button, el } from "./title-dom.ts";

export function rotatePreview(yaw: number, delta: number): number {
  return ((yaw + delta) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
}
export function proofBuild(app:Appearance,figure:"chibi"|"tall"):Appearance {
  const variant=structuredClone(app);
  if(variant.reflection)delete variant.reflection.figure;
  return Object.assign(variant,structuredClone(BODY_PRESETS[figure]));
}
/** Only dispose objects constructed for this private studio; never world actors. */
export function disposePreviewObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => materials.add(m));
    else if (mesh.material) materials.add(mesh.material);
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  root.removeFromParent();
}
export interface ResidentPreview {
  attach(host: HTMLElement, appearance: Appearance): void;
  setAppearance(appearance: Appearance): void;
  snapshot(appearance: unknown, sheet?:boolean): string | null;
  detach(): void;
  dispose(): void;
}
/** One lazy WebGL context for the entire title screen, including all snapshot portraits. */
export function createResidentPreview(): ResidentPreview {
  const canvas = el("canvas");
  canvas.className = "lv-preview-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "居民实时三维预览；左右拖动或按左右方向键旋转，Home 键复位");
  const shell = el("div", "", "lv-preview");
  const feedback = el("p", "拖动旋转 · ← → 转向 · Home 复位", "lv-hint");
  feedback.setAttribute("role", "status");
  const controls = el("div", "", "lv-actions");
  controls.append(button("向左旋转", () => turn(-0.3)), button("复位", () => { yaw = 0.25; schedule(); }), button("向右旋转", () => turn(0.3)));
  shell.append(canvas, controls, feedback);
  const events = new AbortController();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 1000);
  scene.add(new THREE.HemisphereLight(0xfffcf5, 0xe8dfd0, 1.15));
  const key = new THREE.DirectionalLight(0xfff8ec, 0.95);
  key.position.set(10, 18, 34);
  const fill = new THREE.DirectionalLight(0xd8e6f8, 0.55);
  fill.position.set(-16, 12, 20);
  scene.add(key, fill);
  let renderer: THREE.WebGLRenderer | undefined;
  let rig: THREE.Group | undefined;
  let current = defaultAppearance();
  let host: HTMLElement | undefined;
  let observer: ResizeObserver | undefined;
  let frame = 0;
  let yaw = 0.25;
  let disposed = false;
  let failed = false;
  let pointer: number | undefined;
  let lastX = 0;
  const cache = new Map<string, string>();

  function ensure(): boolean {
    if (disposed || failed) return false;
    if (renderer) return true;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, stencil: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      return true;
    } catch {
      failed = true;
      feedback.textContent = "此设备无法创建 3D 预览。外观选项仍可编辑；请开启浏览器硬件加速后重试。";
      canvas.hidden = true;
      return false;
    }
  }
  function replace(app: Appearance) {
    if (rig) { disposePreviewObject(rig); rig = undefined; }
    const human = app.body==="human" ? createVoxelHumanRig(app) : undefined;
    rig = human?.root ?? (app.body==="orca" ? createVoxelOrcaRig(app).root : createVoxelCrabRig(app).root);
    scene.add(rig);
    return human;
  }
  function render(width: number, height: number, angle = yaw, elevation=26): void {
    if (!renderer || !rig || disposed) return;
    width = Math.max(1, width); height = Math.max(1, height);
    renderer.setSize(width, height, false);
    rig.rotation.y = angle;
    rig.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const aspect = width / height;
    const extent = Math.max(size.y, size.x / aspect, size.z, 1);
    const distance = extent / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.32;
    const pitch = THREE.MathUtils.degToRad(elevation);
    camera.aspect = aspect;
    camera.position.set(
      center.x,
      center.y + Math.sin(pitch) * distance,
      center.z + Math.cos(pitch) * distance,
    );
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function draw(): void {
    frame = 0;
    if (!host || disposed || !ensure()) return;
    if (!rig) replace(current);
    const width = Math.max(180, Math.min(host.clientWidth || 300, 560));
    render(width, Math.min(440, Math.max(280, width * 1.1)));
  }
  function schedule(): void {
    if (!disposed && host && !frame) frame = requestAnimationFrame(draw);
  }
  function turn(delta: number): void { yaw = rotatePreview(yaw, delta); schedule(); }
  function release(): void {
    if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = undefined;
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointer !== undefined) return;
    pointer = event.pointerId; lastX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus(); event.preventDefault();
  }, { signal: events.signal });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    turn((event.clientX - lastX) * 0.012); lastX = event.clientX;
  }, { signal: events.signal });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.addEventListener(name, release, { signal: events.signal });
  canvas.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === "Home") { yaw = 0.25; schedule(); }
    else turn(event.key === "ArrowLeft" ? -0.18 : 0.18);
  }, { signal: events.signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    feedback.textContent = "3D 预览暂时中断，正在等待浏览器恢复；草稿已保留。";
  }, { signal: events.signal });
  canvas.addEventListener("webglcontextrestored", () => {
    feedback.textContent = "拖动旋转 · ← → 转向 · Home 复位";
    schedule();
  }, { signal: events.signal });
  window.addEventListener("resize", schedule, { signal: events.signal });
  function detach(): void {
    release();
    observer?.disconnect(); observer = undefined;
    if (frame) cancelAnimationFrame(frame);
    frame = 0; host = undefined; shell.remove();
  }
  return {
    attach(nextHost, appearance) {
      detach();
      if (disposed) return;
      host = nextHost; host.append(shell);
      current = structuredClone(appearance);
      if (ensure()) replace(current);
      if (typeof ResizeObserver !== "undefined") { observer = new ResizeObserver(schedule); observer.observe(host); }
      schedule();
    },
    setAppearance(appearance) {
      if (disposed) return;
      current = structuredClone(appearance);
      if (renderer) replace(current);
      schedule();
    },
    snapshot(raw,sheet=false) {
      if (disposed) return null;
      const app = normalizeAppearance(raw);
      if (!app) return null;
      const key = JSON.stringify([sheet,app]);
      const cached = cache.get(key);
      if (cached) return cached;
      if (!ensure()) return null;
      try {
        let human=replace(app);
        let url:string;
        if(sheet){
          const strip=document.createElement("canvas");
          strip.width=720;strip.height=840;
          const g=strip.getContext("2d")!;
          g.fillStyle="#eee6d6";g.fillRect(0,0,720,840);
          g.font='bold 14px "Microsoft YaHei",sans-serif';g.textAlign="center";
          for(const [i,angle] of [0,.68,Math.PI/2,Math.PI,-.8,.52,0,.65,2.55].entries()){
            if(i===6)human=replace(app);
            if(i===7||i===8)human=replace(proofBuild(app,i===7?"chibi":"tall"));
            if(human&&(i===4||i===5||i===7)){
              const swing=i===5?0:i===4?.48:-.48;
              human.legLGroup.rotation.x=swing;
              human.legRGroup.rotation.x=-swing;
              human.armLGroup.rotation.x=-swing*.85;
              human.armRGroup.rotation.x=i===5?-.9:swing*.85;
              if(i===5){
                const can=createVoxelTool("浇水",app.voxelStyle);
                if(can){can.rotation.x=Math.PI*.42;human.toolAnchor.add(can)}
              }
              updateAtelierPose(human,-Math.sign(swing));
            }
            render(240,254,angle,i===6?0:26);
            const x=(i%3)*240,y=Math.floor(i/3)*280;
            g.drawImage(canvas,x,y,240,254);
            g.fillStyle=i<7?"#315954":"#735233";g.fillRect(x,y+254,240,26);
            g.fillStyle="#fff";g.fillText(proofLabels[i],x+120,y+272);
          }
          url=strip.toDataURL("image/png");
        }else{
          render(240,280,.25);
          url=canvas.toDataURL("image/png");
        }
        if (cache.size >= 32) cache.delete(cache.keys().next().value!);
        cache.set(key, url);
        return url;
      } catch { return null; }
      finally {
        if (rig) { disposePreviewObject(rig); rig = undefined; }
        if (host) { replace(current); schedule(); }
      }
    },
    detach,
    dispose() {
      if (disposed) return;
      detach(); disposed = true; events.abort();
      if (rig) disposePreviewObject(rig);
      scene.clear();
      renderer?.renderLists.dispose(); renderer?.dispose(); renderer?.forceContextLoss();
      renderer = undefined; rig = undefined; cache.clear();
    },
  };
}

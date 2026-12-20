// ============================================================
// 灰模人偶缩略图渲染器、AI 视觉衣柜图鉴合成器 & 角色/NPC 3D 定妆照同步
//
// 职责：
//   1. 复用单个离屏 WebGLRenderer，把部件穿在中性灰模人偶上按槽位特写拍照
//   2. 支持 16 套预设、体型比例、脸型/眼型/嘴型、发型、服装与全区配饰缩略图
//   3. 合成 4 列图鉴 PNG 并附带部件元数据上传 /api/wardrobe-sheet（支持动态扩展新装）
//   4. 自动为玩家 Bot（正反双面）与 18 位 NPC（正面全身）拍 3D 定妆照上传 /api/wardrobe-portrait
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import {
  BODY_PRESETS,
  defaultAppearance,
  type Appearance,
  type BodyPresetId,
  type EyeStyleId,
  type FaceShapeId,
  type HairStyleId,
  type InnerwearId,
  type MouthStyleId,
} from "./skeleton.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { createVoxelCrabRig, createVoxelOrcaRig } from "./voxel-mascots.ts";
import { normalizeAppearance } from "./voxel-system.ts";

export type ThumbFraming = "full" | "head" | "headwear" | "face_close" | "upper" | "dress" | "lower" | "feet" | "back" | "hand" | "rightWrist" | "hanging";

export interface WardrobeThumbSpec {
  key: string;
  slot: string;
  id: string;
  label: string;
  framing: ThumbFraming;
  appearance: Appearance;
}

interface FramingPose {
  camPos: [number, number, number];
  target: [number, number, number];
  fov: number;
  rotY: number;
}

const FRAMING_POSES: Record<ThumbFraming, FramingPose> = {
  full: { camPos: [6.8, 17.0, 38.5], target: [0, 15.2, 0], fov: 46, rotY: 0.24 },
  head: { camPos: [4.2, 26.2, 23.0], target: [0, 25.4, 0], fov: 42, rotY: 0.26 },
  headwear: { camPos: [5.4, 30.4, 28.0], target: [0, 27.8, 0], fov: 44, rotY: 0.26 },
  face_close: { camPos: [1.5, 24.5, 14.8], target: [0, 24.4, 0], fov: 36, rotY: 0.08 },
  upper: { camPos: [5.2, 16.8, 23.0], target: [0, 15.8, 0], fov: 44, rotY: 0.22 },
  dress: { camPos: [5.2, 14, 28], target: [0, 10.7, 0], fov: 45, rotY: 0.22 },
  lower: { camPos: [4.8, 10.6, 21.5], target: [0, 9.0, 0], fov: 44, rotY: 0.22 },
  feet: { camPos: [4.4, 6.2, 16.5], target: [0, 4.4, 0], fov: 42, rotY: 0.32 },
  back: { camPos: [6.8, 16.8, 33.0], target: [0, 14.8, 0], fov: 46, rotY: Math.PI - 0.42 },
  hand: { camPos: [-6.8, 13.0, 20.5], target: [-4.0, 11.4, 1.2], fov: 42, rotY: 0.34 },
  rightWrist: { camPos: [6.8, 13, 20.5], target: [4, 11.4, 1.2], fov: 42, rotY: -0.34 },
  hanging: { camPos: [-9, 10, 20.5], target: [-6.6, 7.5, 2], fov: 36, rotY: 0.34 },
};

const THUMB_SIZE = 104;

let offRenderer: THREE.WebGLRenderer | null = null;
let offScene: THREE.Scene | null = null;
let offCamera: THREE.PerspectiveCamera | null = null;
let offHost: THREE.Group | null = null;

const thumbCache = new Map<string, string>();
let activeQueueCancel: (() => void) | null = null;

function ensureOffscreenStudio(): boolean {
  if (offRenderer && offScene && offCamera && offHost) return true;
  try {
    offRenderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      stencil: true,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    offRenderer.setPixelRatio(1);
    offRenderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
    offRenderer.outputColorSpace = THREE.SRGBColorSpace;
    offRenderer.setClearColor(0x000000, 0);

    offScene = new THREE.Scene();
    const amb = new THREE.AmbientLight(0xffffff, 1.25);
    offScene.add(amb);

    const keyLight = new THREE.DirectionalLight(0xfff8ec, 1.35);
    keyLight.position.set(16, 28, 22);
    offScene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcfe0ff, 0.55);
    fillLight.position.set(-18, 14, -12);
    offScene.add(fillLight);

    offHost = new THREE.Group();
    offScene.add(offHost);

    offCamera = new THREE.PerspectiveCamera(45, 1, 0.5, 150);
    return true;
  } catch {
    return false;
  }
}

function disposeGroup(obj: THREE.Object3D): void {
  obj.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) m.dispose();
    } else if (mat) {
      mat.dispose();
    }
  });
}

/** 构造中性灰模试穿人偶基础外观 */
export function createGrayMannequinBase(): Appearance {
  const base = defaultAppearance();
  base.body = "human";
  base.gender = "female";
  base.proportion = "ratio3";
  base.voxelStyle = "outline";
  base.skin = "#b8bcc4";
  base.faceShape = "oval";
  base.features = {
    eyeStyle: "dot",
    eyeColor: "#6d7380",
    mouthStyle: "line",
    blush: false,
  };
  base.expression = "neutral";
  base.outfit = {
    hairStyle: "none",
    hairColor: "#505a6e",
    headwear: [],
    innerwear: "female_set",
    innerColor: "#cfd3da",
    top: "none",
    bottom: "none",
    shoes: "none",
    faceAcc: [],
    neckAcc: [],
    backAcc: [],
    waistAcc: [],
    tailAcc: "none",
    wristAcc: "none",
    handAcc: "none",
  };
  return base;
}

/** 根据单个槽位和部件 ID 构造灰模试穿外观与特写机位 */
export function buildPartMannequinSpec(
  slot: string,
  id: string,
  label: string,
): WardrobeThumbSpec {
  const app = createGrayMannequinBase();
  let framing: ThumbFraming = "upper";

  switch (slot) {
    case "bodyPreset": {
      const bp = BODY_PRESETS[id as BodyPresetId];
      if (bp) {
        app.proportion = bp.proportion;
        app.stretch = { ...bp.stretch };
      }
      framing = "full";
      break;
    }
    case "faceShape":
      app.skin = "#d6d9e0";
      app.faceShape = id as FaceShapeId;
      framing = "face_close";
      break;
    case "eyeStyle":
      app.skin = "#dfe2e8";
      app.features.eyeStyle = id as EyeStyleId;
      app.features.eyeColor = "#3452a8";
      framing = "face_close";
      break;
    case "mouthStyle":
      app.skin = "#dfe2e8";
      app.features.mouthStyle = id as MouthStyleId;
      framing = "face_close";
      break;
    case "hair":
      app.outfit.hairStyle = id as HairStyleId;
      app.outfit.hairColor = "#4b6285";
      framing = "head";
      break;
    case "top":
      app.outfit.top = id;
      framing = /dress|gown|hanfu|robe|coat|armor|velvet_blazer/.test(id) ? "dress" : "upper";
      break;
    case "bottom":
      app.outfit.bottom = id;
      framing = "lower";
      break;
    case "shoes":
      app.outfit.shoes = id;
      framing = "feet";
      break;
    case "inner":
      app.outfit.innerwear = id as InnerwearId;
      app.outfit.innerColor = "#5a7ea8";
      framing = "upper";
      break;
    case "headwear":
      app.outfit.hairStyle = "bob";
      app.outfit.hairColor = "#8c929e";
      app.outfit.headwear = id === "none" ? [] : [id];
      framing = "headwear";
      break;
    case "faceacc":
      app.outfit.faceAcc = id === "none" ? [] : [id];
      framing = "head";
      break;
    case "neckacc":
      app.outfit.neckAcc = id === "none" ? [] : [id];
      framing = "upper";
      break;
    case "backacc":
      app.outfit.backAcc = id === "none" ? [] : [id];
      framing = "back";
      break;
    case "waistacc":
      app.outfit.waistAcc = id === "none" ? [] : [id];
      framing = "lower";
      break;
    case "tailacc":
      app.outfit.tailAcc = id;
      framing = "back";
      break;
    case "wristacc":
      app.outfit.wristAcc = id;
      framing = id === "jade_bangle" ? "rightWrist" : "hand";
      break;
    case "handacc":
      app.outfit.handAcc = id;
      framing = id === "lantern" || id === "blue_takeout" ? "hanging" : "hand";
      break;
    default:
      framing = "full";
      break;
  }

  return {
    key: `${slot}:${id}`,
    slot,
    id,
    label,
    framing,
    appearance: app,
  };
}

/** 渲染并缓存单张 3D 灰模/预设缩略图（返回 PNG dataURL） */
export function renderWardrobeThumb(spec: WardrobeThumbSpec): string | null {
  const cached = thumbCache.get(spec.key);
  if (cached) return cached;
  if (!ensureOffscreenStudio() || !offRenderer || !offScene || !offCamera || !offHost) {
    return null;
  }

  offRenderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  offCamera.aspect = 1;

  const rig = createVoxelHumanRig(spec.appearance);
  const pose = FRAMING_POSES[spec.framing];
  rig.root.rotation.y = pose.rotY;
  offHost.add(rig.root);

  offCamera.fov = pose.fov;
  offCamera.position.set(pose.camPos[0], pose.camPos[1], pose.camPos[2]);
  offCamera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  if (spec.framing === "full") {
    // Keep both the crown and the feet inside the square, including tall presets.
    const box = new THREE.Box3().setFromObject(rig.root, true);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const reach = Math.max(size.x, size.y) * .54 / Math.tan(THREE.MathUtils.degToRad(pose.fov / 2));
    offCamera.position.set(center.x, center.y, box.max.z + reach);
    offCamera.lookAt(center);
  }
  offCamera.updateProjectionMatrix();

  offRenderer.render(offScene, offCamera);
  const dataUrl = offRenderer.domElement.toDataURL("image/png");

  offHost.remove(rig.root);
  disposeGroup(rig.root);

  thumbCache.set(spec.key, dataUrl);
  return dataUrl;
}

const SLOT_ATTRS: readonly { attr: string; slot: string }[] = [
  { attr: "data-aipreset", slot: "preset" },
  { attr: "data-bodypreset", slot: "bodyPreset" },
  { attr: "data-faceshape", slot: "faceShape" },
  { attr: "data-eye", slot: "eyeStyle" },
  { attr: "data-mouth", slot: "mouthStyle" },
  { attr: "data-hair", slot: "hair" },
  { attr: "data-top", slot: "top" },
  { attr: "data-bottom", slot: "bottom" },
  { attr: "data-shoes", slot: "shoes" },
  { attr: "data-inner", slot: "inner" },
  { attr: "data-headwear", slot: "headwear" },
  { attr: "data-faceacc", slot: "faceacc" },
  { attr: "data-neckacc", slot: "neckacc" },
  { attr: "data-backacc", slot: "backacc" },
  { attr: "data-waistacc", slot: "waistacc" },
  { attr: "data-tailacc", slot: "tailacc" },
  { attr: "data-wristacc", slot: "wristacc" },
  { attr: "data-handacc", slot: "handacc" },
];

/** 将按钮改造为带灰模缩略图的小卡片，并分帧懒加载渲染（每帧 3 张） */
export function hydratePaneThumbnails(
  paneEl: HTMLElement,
  buildPresetAppearance: (presetId: string) => Appearance | null,
): void {
  if (activeQueueCancel) {
    activeQueueCancel();
    activeQueueCancel = null;
  }

  const tasks: Array<{ img: HTMLImageElement; spec: WardrobeThumbSpec }> = [];

  for (const { attr, slot } of SLOT_ATTRS) {
    const btns = paneEl.querySelectorAll<HTMLButtonElement>(`[${attr}]`);
    if (btns.length === 0) continue;

    const parent = btns[0]!.parentElement;
    if (parent && !parent.classList.contains("wardrobe-thumb-grid")) {
      parent.classList.add("wardrobe-thumb-grid");
      if (slot === "preset") parent.classList.add("wardrobe-preset-grid");
    }

    btns.forEach((btn) => {
      const id = btn.getAttribute(attr) ?? "none";
      const rawText = (btn.dataset.wardrobeLabel ?? btn.textContent ?? "").trim();
      btn.dataset.wardrobeLabel = rawText;

      let img = btn.querySelector<HTMLImageElement>("img.wardrobe-thumb-img");
      if (!img) {
        btn.classList.add("wardrobe-thumb-btn");
        btn.textContent = "";
        img = document.createElement("img");
        img.className = "wardrobe-thumb-img";
        img.alt = rawText;
        img.width = 64;
        img.height = 64;
        const span = document.createElement("span");
        span.className = "wardrobe-thumb-label";
        span.textContent = rawText;
        btn.appendChild(img);
        btn.appendChild(span);
      }

      if (img.dataset.loaded === "1") return;

      let spec: WardrobeThumbSpec | null = null;
      if (slot === "preset") {
        const app = buildPresetAppearance(id);
        if (app) {
          spec = { key: `preset:${id}`, slot: "preset", id, label: rawText, framing: "full", appearance: app };
        }
      } else {
        spec = buildPartMannequinSpec(slot, id, rawText);
      }
      if (!spec) return;

      tasks.push({ img, spec });
    });
  }

  activeQueueCancel = queueWardrobeThumbs(tasks, () => { activeQueueCancel = null; });
}

/** Each gallery owns its pending frames. Only the renderer and finished images are shared. */
export function queueWardrobeThumbs(entries: { img: HTMLImageElement; spec: WardrobeThumbSpec }[], done?:()=>void) {
  const tasks = entries.filter(({img,spec})=>{
    const cached = thumbCache.get(spec.key);
    if (!cached) return true;
    img.src = cached;
    img.dataset.loaded = "1";
    return false;
  });
  if (!tasks.length) return null;

  let cancelled = false;
  let cursor = 0;
  let rafId = 0;

  const step = () => {
    if (cancelled) return;
    const batch = 3;
    for (let i = 0; i < batch && cursor < tasks.length; i++) {
      const task = tasks[cursor++]!;
      if (!task.img.isConnected) continue;
      const url = renderWardrobeThumb(task.spec);
      if (url) {
        task.img.src = url;
        task.img.dataset.loaded = "1";
      }
    }
    if (cursor < tasks.length) {
      rafId = requestAnimationFrame(step);
    } else done?.();
  };

  rafId = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function cleanLabelText(raw: string): string {
  return raw.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, "").trim();
}

/** 将一批 3D 缩略图合成 4 列带编号与中文标签的图鉴 PNG */
async function composeContactSheetPng(
  title: string,
  specs: WardrobeThumbSpec[],
): Promise<string> {
  const cols = 4;
  const cellW = 160;
  const cellH = 148;
  const gap = 10;
  const pad = 16;
  const headerH = 44;
  const rows = Math.max(1, Math.ceil(specs.length / cols));
  const width = pad * 2 + cols * cellW + (cols - 1) * gap;
  const height = headerH + rows * cellH + (rows - 1) * gap + pad;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f3efdf";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#263f38";
  ctx.fillRect(0, 0, width, 36);
  ctx.fillStyle = "#fff9e7";
  ctx.font = "bold 15px 'Microsoft YaHei', sans-serif";
  ctx.fillText(`3D 衣柜图鉴 · ${title}（共 ${specs.length} 项）`, pad, 24);

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + gap);
    const y = headerH + row * (cellH + gap);

    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = "#c9bfa8";
    ctx.lineWidth = 1.2;
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeRect(x, y, cellW, cellH);

    ctx.fillStyle = "#2b3240";
    ctx.fillRect(x + 28, y + 6, 104, 104);

    const url = renderWardrobeThumb(spec);
    if (url) {
      const img = await loadImage(url);
      ctx.drawImage(img, x + 28, y + 6, 104, 104);
    }

    ctx.fillStyle = "#22262e";
    ctx.font = "bold 12px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(cleanLabelText(spec.label).slice(0, 10), x + cellW / 2, y + 126);
    ctx.fillStyle = "#5c6678";
    ctx.font = "10.5px monospace";
    ctx.fillText(spec.id, x + cellW / 2, y + 141);
    ctx.textAlign = "start";
  }

  return canvas.toDataURL("image/png");
}

/** 一键将 8 个分类的 3D 灰模图鉴及部件元数据上传后端，供 AI wardrobe(action='look') 视觉查看 */
export async function syncAllWardrobeSheetsToServer(
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>,
  buildPresetAppearance: (presetId: string) => Appearance | null,
  onProgress?: (msg: string) => void,
): Promise<{ ok: boolean; uploaded: number; error?: string }> {
  const collect = (attr: string, slot: string): WardrobeThumbSpec[] => {
    const out: WardrobeThumbSpec[] = [];
    document.querySelectorAll<HTMLButtonElement>(`[${attr}]`).forEach((btn) => {
      const id = btn.getAttribute(attr) ?? "none";
      if (id === "none") return;
      const label = (btn.dataset.wardrobeLabel ?? btn.textContent ?? id).trim();
      if (slot === "preset") {
        const app = buildPresetAppearance(id);
        if (app) out.push({ key: `preset:${id}`, slot: "preset", id, label, framing: "full", appearance: app });
      } else {
        out.push(buildPartMannequinSpec(slot, id, label));
      }
    });
    return out;
  };

  const sheets: Array<{ category: string; title: string; specs: WardrobeThumbSpec[] }> = [
    { category: "presets", title: "整套预设穿搭", specs: collect("data-aipreset", "preset") },
    {
      category: "body_face",
      title: "体型与五官",
      specs: [
        ...collect("data-bodypreset", "bodyPreset"),
        ...collect("data-faceshape", "faceShape"),
        ...collect("data-eye", "eyeStyle"),
        ...collect("data-mouth", "mouthStyle"),
      ],
    },
    { category: "hair", title: "发型", specs: collect("data-hair", "hair") },
    { category: "top", title: "上衣与连衣裙", specs: collect("data-top", "top") },
    { category: "bottom", title: "下装", specs: collect("data-bottom", "bottom") },
    { category: "shoes", title: "鞋子", specs: collect("data-shoes", "shoes") },
    { category: "headwear", title: "头饰与帽子", specs: collect("data-headwear", "headwear") },
    {
      category: "accessories",
      title: "配饰与手持",
      specs: [
        ...collect("data-faceacc", "faceacc"),
        ...collect("data-neckacc", "neckacc"),
        ...collect("data-backacc", "backacc"),
        ...collect("data-waistacc", "waistacc"),
        ...collect("data-tailacc", "tailacc"),
        ...collect("data-wristacc", "wristacc"),
        ...collect("data-handacc", "handacc"),
      ],
    },
  ];

  let uploaded = 0;
  for (const sheet of sheets) {
    if (sheet.specs.length === 0) continue;
    onProgress?.(`正在拍摄 ${sheet.title}（${uploaded + 1}/${sheets.length}）...`);
    await new Promise((r) => setTimeout(r, 16));
    const dataUrl = await composeContactSheetPng(sheet.title, sheet.specs);
    const items = sheet.specs.map((s) => ({
      id: s.id,
      name: cleanLabelText(s.label),
      slot: s.slot,
      color: "#8c96a8",
    }));
    const res = await apiFetch("/api/wardrobe-sheet", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: sheet.category, dataUrl, items }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, uploaded, error: err.error || `HTTP ${res.status}` };
    }
    uploaded++;
  }
  return { ok: true, uploaded };
}

// ============================================================
// 角色 / NPC 3D 全身定妆照拍摄与自动同步（供 mirror & see 使用）
// ============================================================

const dialogueHeads = new Map<string, { sig:string; url:string }>();
export function dialogueHead(id:string, appearance:unknown):string {
  if (!appearance) return "";
  const sig = JSON.stringify(appearance);
  const cached = dialogueHeads.get(id);
  if (cached?.sig === sig) return cached.url;
  const app = normalizeAppearance(appearance);
  if (!app) return "";
  const url = renderSingleAngleFullBody(app, -0.14, 96, 96, true)?.toDataURL() ?? "";
  if (url) dialogueHeads.set(id,{sig,url});
  return url;
}

function renderSingleAngleFullBody(app: Appearance, rotY: number, width: number, height: number, head = false): HTMLCanvasElement | null {
  if (!ensureOffscreenStudio() || !offRenderer || !offScene || !offCamera || !offHost) return null;
  offRenderer.setSize(width, height, false);
  offCamera.aspect = width / height;

  let rootObj: THREE.Object3D;
  let camPos: [number, number, number];
  let target: [number, number, number];

  if (app.body === "orca") {
    const rig = createVoxelOrcaRig(app);
    rootObj = rig.root;
    camPos = [4.5, 11.0, 26.0];
    target = [0, 9.0, 0];
  } else if (app.body === "crab") {
    const rig = createVoxelCrabRig(app);
    rootObj = rig.root;
    camPos = [4.5, 10.0, 24.0];
    target = [0, 8.0, 0];
  } else {
    const rig = createVoxelHumanRig(app);
    rootObj = rig.root;
    const h = rig.totalHeightVoxels;
    camPos = [6.4, h * 0.56, h * 1.32];
    target = [0, h * 0.50, 0];
    if (head) {
      camPos = [h*0.28,h*0.86,h*0.76];
      target = [0,h*0.76,0];
    }
  }

  rootObj.rotation.y = rotY;
  offHost.add(rootObj);
  offCamera.fov = 44;
  offCamera.position.set(camPos[0], camPos[1], camPos[2]);
  offCamera.lookAt(target[0], target[1], target[2]);
  offCamera.updateProjectionMatrix();

  offRenderer.render(offScene, offCamera);

  const snap = document.createElement("canvas");
  snap.width = width;
  snap.height = height;
  snap.getContext("2d")!.drawImage(offRenderer.domElement, 0, 0);

  offHost.remove(rootObj);
  disposeGroup(rootObj);
  return snap;
}

/** 拍摄单个角色/NPC 的 3D 全身定妆照（dualView=true 时拍正反双面并排，适合照镜子） */
export function renderActorPortraitDataUrl(rawAppearance: unknown, dualView: boolean): string | null {
  const app = normalizeAppearance(rawAppearance);
  if (!app) return null;
  const viewW = 124;
  const viewH = 148;
  const front = renderSingleAngleFullBody(app, 0.28, viewW, viewH);
  if (!front) return null;

  if (!dualView) {
    const canvas = document.createElement("canvas");
    canvas.width = viewW;
    canvas.height = viewH;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#26313d";
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.drawImage(front, 0, 0);
    return canvas.toDataURL("image/png");
  }

  const back = renderSingleAngleFullBody(app, Math.PI - 0.34, viewW, viewH);
  const canvas = document.createElement("canvas");
  canvas.width = viewW * 2 + 8;
  canvas.height = viewH + 18;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#232d38";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(front, 0, 0);
  if (back) ctx.drawImage(back, viewW + 8, 0);

  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(viewW + 3, 12, 2, viewH - 24);

  ctx.fillStyle = "#d8e0ea";
  ctx.font = "11px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("正面", viewW / 2, viewH + 13);
  ctx.fillText("背面", viewW + 8 + viewW / 2, viewH + 13);
  ctx.textAlign = "start";
  return canvas.toDataURL("image/png");
}

const uploadedPortraitSig = new Map<string, string>();
let serverPortraitStatusLoaded = false;
let npcSyncScheduled = false;

/** 静默同步玩家 Bot（外观变化时自动重拍正反双面）与缺失的 NPC 3D 全身照到后端 */
export function scheduleActorPortraitSync(
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>,
  bots: ReadonlyArray<{ id: string; appearance?: unknown }>,
  npcs: ReadonlyArray<{ id: string; appearance?: unknown }>,
  force = false,
): void {
  const uploadOne = async (actorId: string, appearance: unknown, dualView: boolean, sig: string) => {
    const dataUrl = renderActorPortraitDataUrl(appearance, dualView);
    if (!dataUrl) return;
    try {
      const res = await apiFetch("/api/wardrobe-portrait", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actorId, dataUrl }),
      });
      if (res.ok) uploadedPortraitSig.set(actorId, sig);
    } catch {
      // 网络失败时留待下次触发重试
    }
  };

  // 1. 玩家 Bot：外观签名变化即自动重拍正反全身照
  for (const bot of bots) {
    if (!bot.appearance) continue;
    const sig = JSON.stringify(bot.appearance);
    if (!force && uploadedPortraitSig.get(bot.id) === sig) continue;
    uploadedPortraitSig.set(bot.id, "pending:" + sig);
    setTimeout(() => {
      void uploadOne(bot.id, bot.appearance, true, sig);
    }, 80);
  }

  // 2. NPC：首次进入时查一次后端已缓存列表，仅补传缺失的 NPC 3D 全身照
  if (npcs.length === 0) return;
  if (!force && npcSyncScheduled) return;
  npcSyncScheduled = true;

  void (async () => {
    const cachedSet = new Set<string>();
    if (!force && !serverPortraitStatusLoaded) {
      serverPortraitStatusLoaded = true;
      try {
        const res = await apiFetch("/api/wardrobe-portraits/status");
        if (res.ok) {
          const data = (await res.json()) as { ids?: string[] };
          for (const id of data.ids ?? []) cachedSet.add(id);
        }
      } catch {
        // 忽略状态查询失败
      }
    }

    let delayMs = 200;
    for (const npc of npcs) {
      if (!npc.appearance) continue;
      if (!force && (cachedSet.has(npc.id) || uploadedPortraitSig.has(npc.id))) {
        uploadedPortraitSig.set(npc.id, "cached");
        continue;
      }
      const sig = JSON.stringify(npc.appearance);
      setTimeout(() => {
        void uploadOne(npc.id, npc.appearance, false, sig);
      }, delayMs);
      delayMs += 110;
    }
  })();
}

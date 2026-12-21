// ============================================================
// 拉拉米山谷 · 手机触控友好 3D 建模展台（独立运行，不依赖游戏状态）
// ============================================================

import * as THREE from "./vendor/three.module.min.js";
import { AtmosphereSystem } from "./engine/lighting.ts";
import { createBuilding } from "./modules/buildings/registry.ts";
import { buildMachineMesh } from "./modules/props/farm-facilities.ts";
import { buildAnimalRig } from "./modules/props/farm-animals.ts";
import { RESIDENT_PRESETS } from "./modules/character/resident-presets.ts";
import { motionSample, gaitFor } from "./modules/character/human-motion.ts";
import { starterAppearance } from "./modules/ui/title-appearance.ts";
import {
  buildAutoHubMesh,
  buildAutoSiloMesh,
  buildButcherTableMesh,
  buildCollectorMesh,
  buildMailboxMesh,
} from "./modules/props/farm-livestock-auto.ts";
import {
  buildAquaculturePenMesh,
  buildBonfireMesh,
  buildClockPlazaRenovationMesh,
  buildCrateMesh,
  buildFishTrapMesh,
  buildLakeBeaconMesh,
  buildLibraryRenovationMesh,
  buildLighthouseRenovationMesh,
  buildMarketStallMesh,
  buildPierRenovationMesh,
} from "./modules/world-dynamics.ts";
import { buildWorldTreeMesh } from "./modules/props/world-tree.ts";
import { buildFarmTerrain, buildNorthAnnexTerrain } from "./modules/terrain.ts";
import { buildNorthAnnexProps } from "./modules/props/farm-props.ts";
import { CropFieldSystem, type PlotState, type SprinklerMap } from "./modules/crops.ts";
import { buildTownFromBlueprint } from "./modules/town/scene.ts";
import { createDemoForestBlueprint } from "./modules/town/demo-layout.ts";
import { buildInteriorScene, type InteriorBlueprint } from "./modules/interior/scene.ts";
import { DEMO_MINE_REPORTS, MinePlaybackScene } from "./modules/mine/scene.ts";
import {
  createVoxelHumanRig,
  updateVoxelHumanAmbientFx,
} from "./modules/character/voxel-human.ts";
import { normalizeAppearance } from "./modules/character/voxel-system.ts";
import { defaultAppearance, type Appearance } from "./modules/character/skeleton.ts";
import { buildPartMannequinSpec } from "./modules/character/wardrobe-thumbs.ts";
import { createExtrudedItemMesh } from "./modules/items/voxel-item.ts";

function animalPreview(kind: string, adult: boolean, ready: boolean): ShowcaseItem["build"] {
  return () => {
    const rig = buildAnimalRig(kind, adult, ready);
    return {
      object: rig.group,
      update: (_dt, t) => {
        const feed = Math.pow(Math.max(0, Math.sin(t * 1.3)), 4);
        rig.pose(t, 0, feed);
      },
    };
  };
}

interface ShowcaseItem {
  id: string;
  name: string;
  desc: string;
  build: (season: string, atm: AtmosphereSystem) => {
    object: THREE.Object3D;
    update?: (dt: number, elapsed: number) => void;
    dispose?: () => void;
    showPlinth?: boolean;
    focusPoint?: [number, number, number];
    cameraDist?: number;
  };
}

interface ShowcaseCategory {
  id: string;
  label: string;
  items: ShowcaseItem[];
}

const stageEl = document.getElementById("stage")!;
const titleEl = document.getElementById("model-title")!;
const subEl = document.getElementById("model-sub")!;
const catRowEl = document.getElementById("cat-row")!;
const itemGridEl = document.getElementById("item-grid")!;
const btnSpin = document.getElementById("btn-spin")!;
const btnSeason = document.getElementById("btn-season")!;
const btnReset = document.getElementById("btn-reset")!;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x262930);

// 对齐实机主相机 25° 长焦透视（避免 42° 广角近拍导致下巴底面暴露与体素畸变）
const camera = new THREE.PerspectiveCamera(25, window.innerWidth / window.innerHeight, 0.4, 320);
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// 对齐实机 ACESFilmic 色调映射与曝光，避免过曝发灰
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stageEl.appendChild(renderer.domElement);

// 直接复用实机 AtmosphereSystem 正午晴天光照，不再叠加三盏重复补光导致画面泛白
const atmosphere = new AtmosphereSystem(scene);
atmosphere.skyMesh.visible = false;
atmosphere.update(660, "noon", "sunny");
scene.fog = null;

// 仅在背侧补一盏极柔和的轮廓光，让暗部发丝与衣褶保持层次
const rim = new THREE.DirectionalLight(0xdbe8ff, 0.22);
rim.position.set(-14, 12, -16);
scene.add(rim);

const plinth = new THREE.Mesh(
  new THREE.CylinderGeometry(2.8, 3.1, 0.24, 24),
  new THREE.MeshStandardMaterial({ color: 0x383d47, roughness: 0.88, metalness: 0.08 }),
);
plinth.position.y = -0.12;
plinth.receiveShadow = true;
scene.add(plinth);

const host = new THREE.Group();
scene.add(host);

// 轨道相机状态（默认对齐实机微俯视 3/4 视角，截图不露厚下巴底）
let orbitYaw = 0.26;
let orbitPitch = 0.48;
let orbitDist = 9.5;
let defaultDist = 9.5;
let targetY = 1.0;
let autoSpin = false;

const SEASONS = [
  { id: "spring", label: "🌸 春" },
  { id: "summer", label: "☀️ 夏" },
  { id: "autumn", label: "🍁 秋" },
  { id: "winter", label: "❄️ 冬" },
] as const;
let seasonIdx = 0;

let activeUpdate: ((dt: number, elapsed: number) => void) | null = null;
let disposeSample: (() => void) | undefined;

function applyCamera(): void {
  const cp = Math.cos(orbitPitch);
  camera.position.set(
    Math.sin(orbitYaw) * cp * orbitDist,
    targetY + Math.sin(orbitPitch) * orbitDist,
    Math.cos(orbitYaw) * cp * orbitDist,
  );
  camera.lookAt(0, targetY, 0);
}

function centerAndFrame(
  obj: THREE.Object3D,
  showPlinth = true,
  focusPoint?: [number, number, number],
  cameraDist?: number,
): void {
  if (focusPoint) {
    obj.position.set(-focusPoint[0], -focusPoint[1], -focusPoint[2]);
    targetY = 4.0;
    defaultDist = cameraDist ?? 42;
    orbitDist = defaultDist;
  } else {
    const box = new THREE.Box3().setFromObject(obj);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      obj.position.x -= center.x;
      obj.position.z -= center.z;
      obj.position.y -= box.min.y;
      const radius = Math.max(0.8, Math.hypot(size.x, size.y, size.z) * 0.52);
      targetY = size.y * 0.48;
      defaultDist = cameraDist ?? Math.max(4.4, radius * 4.15);
      orbitDist = defaultDist;
      const plinthR = Math.max(1.2, Math.hypot(size.x, size.z) * 0.58);
      plinth.scale.set(plinthR / 2.8, 1, plinthR / 2.8);
    }
  }
  plinth.visible = showPlinth;
  applyCamera();
}

// 触控 + 鼠标旋转缩放
const pointers = new Map<number, { x: number; y: number }>();
let pinchDist0 = 0;
let pinchOrbit0 = 0;

renderer.domElement.addEventListener("pointerdown", (e) => {
  renderer.domElement.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist0 = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    pinchOrbit0 = orbitDist;
  }
});

renderer.domElement.addEventListener("pointermove", (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 1) {
    orbitYaw -= dx * 0.011;
    orbitPitch = Math.max(0.12, Math.min(1.42, orbitPitch + dy * 0.009));
    applyCamera();
  } else if (pointers.size === 2 && pinchDist0 > 10) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    orbitDist = Math.max(1.6, Math.min(120, pinchOrbit0 * (pinchDist0 / Math.max(10, dist))));
    applyCamera();
  }
});

const releasePtr = (e: PointerEvent) => { pointers.delete(e.pointerId); };
renderer.domElement.addEventListener("pointerup", releasePtr);
renderer.domElement.addEventListener("pointercancel", releasePtr);
renderer.domElement.addEventListener("wheel", (e) => {
  e.preventDefault();
  orbitDist = Math.max(1.6, Math.min(120, orbitDist * (1 + e.deltaY * 0.0012)));
  applyCamera();
}, { passive: false });

function buildingItem(
  id: string,
  name: string,
  desc: string,
  type: string,
  w: number,
  h: number,
  level?: number,
  residents?: Array<{ kind: string; name: string }>,
): ShowcaseItem {
  return {
    id,
    name,
    desc,
    build: (season, atm) => {
      const inst = createBuilding({ id, type, x: 0, y: 0, w, h, level, residents }, { atmosphere: atm, season });
      return { object: inst?.group ?? new THREE.Group() };
    },
  };
}

const SAMPLE_COOP_12 = Array.from({ length: 12 }, (_, i) => ({
  kind: i % 2 === 0 ? "chicken" : "goose",
  name: `禽${i + 1}`,
}));
const SAMPLE_BARN_12 = Array.from({ length: 12 }, (_, i) => ({
  kind: i % 2 === 0 ? "cow" : "sheep",
  name: `畜${i + 1}`,
}));

function makeWorldTreeShowcaseItem(stage: number, name: string, desc: string): ShowcaseItem {
  return {
    id: `wt_stage_${stage}`,
    name,
    desc,
    build: (season) => {
      const wt = buildWorldTreeMesh(stage, season);
      return {
        object: wt.group,
        update: (_dt, t) => {
          for (const m of wt.motes) {
            m.mesh.position.y = m.baseY + Math.sin(t * m.speed + m.phase) * 0.32;
            m.mesh.position.x = m.baseX + Math.cos(t * m.speed * 0.6 + m.phase) * 0.16;
            m.mesh.rotation.y = t * 1.1 + m.phase;
          }
        },
      };
    },
  };
}

function makeForestCompareItem(stage: number | null, name: string, desc: string): ShowcaseItem {
  return {
    id: stage === null ? "forest_base" : `forest_wt_${stage}`,
    name,
    desc,
    build: (season, atm) => {
      const root = new THREE.Group();
      const bp = createDemoForestBlueprint();
      const forest = buildTownFromBlueprint(bp, season, atm);
      root.add(forest.group);
      let motes: ReturnType<typeof buildWorldTreeMesh>["motes"] = [];
      if (stage !== null) {
        const wt = buildWorldTreeMesh(stage, season);
        wt.group.position.set(35.5, 0, 27.0);
        root.add(wt.group);
        motes = wt.motes;
      }
      return {
        object: root,
        showPlinth: false,
        focusPoint: [35.5, 0, 27.0],
        cameraDist: 38,
        update: (_dt, t) => {
          forest.update(t);
          for (const m of motes) {
            m.mesh.position.y = m.baseY + Math.sin(t * m.speed + m.phase) * 0.32;
            m.mesh.position.x = m.baseX + Math.cos(t * m.speed * 0.6 + m.phase) * 0.16;
            m.mesh.rotation.y = t * 1.1 + m.phase;
          }
        },
      };
    },
  };
}

function makeNorthAnnexShowcaseItem(
  tierCount: 0 | 6 | 9,
  name: string,
  desc: string,
): ShowcaseItem {
  return {
    id: tierCount === 0 ? "north_annex_base" : tierCount === 6 ? "north_annex_farmed" : "north_annex_t9",
    name,
    desc,
    build: (season, atm) => {
      const northShift = tierCount > 6 ? Math.ceil((tierCount - 6) / 3) * 9 : 0;
      const root = new THREE.Group();
      root.add(buildNorthAnnexTerrain(season, northShift));
      const props = buildNorthAnnexProps(season, atm, northShift);
      root.add(props);

      let crops: CropFieldSystem | null = null;
      if (tierCount > 0) {
        crops = new CropFieldSystem("north_annex");
        const seasonCrops: Record<string, string[]> = {
          spring: ["strawberry", "parsnip", "carrot"],
          summer: ["blueberry", "melon", "sunflower"],
          autumn: ["pumpkin", "eggplant", "corn"],
          winter: ["garlic", "rice", "qi"],
        };
        const ids = seasonCrops[season] ?? seasonCrops.spring!;
        const plots: PlotState[] = [];
        const sprinklers: SprinklerMap = {};
        let idx = 0;
        for (let lvl = 1; lvl <= tierCount; lvl++) {
          const colSlot = (lvl - 1) % 3;
          const band = Math.floor((lvl - 1) / 3);
          const x0 = 4 + colSlot * 11;
          const y0 = band === 0 ? 4 : band === 1 ? 13 : 4 - (band - 1) * 9;
          const cropId = ids[(lvl - 1) % ids.length]!;
          const stage = lvl % 3 === 1 ? 4 : lvl % 3 === 2 ? 3 : 2;
          sprinklers[`${x0},${y0}`] = { basic: 1, quality: lvl % 2 };
          for (let dx = 0; dx < 10; dx++) {
            for (let dy = 0; dy < 8; dy++) {
              plots.push({
                id: `annex_demo_${idx++}`,
                map: "north_annex",
                area: "free",
                x: x0 + dx,
                y: y0 + dy,
                tilled: true,
                watered: stage >= 3,
                crop: { id: cropId, stage, ready: stage >= 4 },
              });
            }
          }
        }
        crops.sync(plots, [], sprinklers);
        root.add(crops.group);
      }

      const focusZ = (26 - northShift) * 0.5;
      return {
        object: root,
        showPlinth: false,
        focusPoint: [20, 0, focusZ],
        cameraDist: northShift > 0 ? 52 : 42,
        update: (dt,t) => { crops?.update(dt,t); props.updateMill(t); },
      };
    },
  };
}

function gaitItem(id: string, name: string, app: Appearance, elder=false): ShowcaseItem {
  return {
    id: "motion_" + id, name, desc: "待机 → 转身 → 行走 → 收步 · 拖动查看侧面和背面",
    build: () => {
      const rig = createVoxelHumanRig(app);
      const gait = gaitFor(app,rig,elder);
      const clip = motionSample(rig,app.worldHeight,gait);
      return {
        ...clip,
        cameraDist: Math.max(gait === "measured" ? 8.6 : 7.55, 8 * window.innerHeight / window.innerWidth),
        dispose() {
          clip.dispose();
          clip.object.traverse(o => {
            if (o instanceof THREE.Mesh) {
              o.geometry.dispose();
              for (const material of [o.material].flat()) material.dispose();
            }
          });
        },
      };
    },
  };
}

const gaitItems = RESIDENT_PRESETS.map(p => gaitItem(p.id,p.name,starterAppearance(p.id)));

const categories: ShowcaseCategory[] = [
  {
    id: "world_tree",
    label: "🌳 世界树与地图",
    items: [
      makeNorthAnnexShowcaseItem(0, "北方新田·原貌", "40×26 基准良田高地（1~6期标准院子）"),
      makeNorthAnnexShowcaseItem(6, "北方新田·6期满载", "40×26 1~6期共480格连垄示例田与洒水器"),
      makeNorthAnnexShowcaseItem(9, "北方新田·北扩9期", "第7~9期向北动态延伸 + 北界农具棚/围栏自动推移"),
      makeWorldTreeShowcaseItem(0, "0阶·古林圣坛", "未播种前：古石环台座与微光古种槽"),
      makeWorldTreeShowcaseItem(1, "1阶·灵木幼树", "播种初期：粗壮灵木幼树与荧光嫩叶"),
      makeWorldTreeShowcaseItem(2, "2阶·成型古木", "中空入塔拱门 + 琥珀树脂纹 + 双层华盖"),
      makeWorldTreeShowcaseItem(3, "3阶·参天世界树", "盘根错节 + 多层华盖 + 荧光垂藤 + 飘浮星粒"),
      makeWorldTreeShowcaseItem(5, "5阶·无限拔高态", "随培育持续拔高的高阶世界树塔身"),
      makeForestCompareItem(null, "森林原貌(无树)", "开局默认森林地图，用于与世界树尺寸对比"),
      makeForestCompareItem(1, "森林+1阶幼树", "1阶世界树在森林中心的实际比例对比"),
      makeForestCompareItem(2, "森林+2阶古木", "2阶世界树在森林中心的实际比例对比"),
      makeForestCompareItem(3, "森林+3阶参天树", "3阶参天世界树在森林中心的实际比例对比"),
      makeForestCompareItem(5, "森林+5阶拔高树", "5阶世界树在森林中心的实际比例对比"),
    ],
  },
  {
    id: "ranch",
    label: "🐾 畜牧与建筑",
    items: [
      { id: "chicken_a", name: "家鸡(成)", desc: "成年家鸡 + 待收蛋金标", build: animalPreview("chicken", true, true) },
      { id: "chicken_y", name: "小鸡(幼)", desc: "幼年鹅黄雏鸡", build: animalPreview("chicken", false, false) },
      { id: "goose_a", name: "灰鹅(成)", desc: "成年灰鹅（交替产鹅蛋/鹅绒）", build: animalPreview("goose", true, true) },
      { id: "goose_y", name: "小灰鹅(幼)", desc: "幼年鹅黄绒毛小灰鹅", build: animalPreview("goose", false, false) },
      { id: "cow_a", name: "奶牛(成)", desc: "成年花斑奶牛", build: animalPreview("cow", true, true) },
      { id: "cow_y", name: "小奶牛(幼)", desc: "幼年无角小花牛", build: animalPreview("cow", false, false) },
      { id: "sheep_a", name: "绵羊(成)", desc: "成年蓬松绵羊", build: animalPreview("sheep", true, true) },
      { id: "sheep_y", name: "小绵羊(幼)", desc: "幼年软萌小羊羔", build: animalPreview("sheep", false, false) },
      buildingItem("coop1", "鸡舍1级", "1级木鸡舍 + 围栏 + 4格相框", "coop", 4, 3, 1, SAMPLE_COOP_12.slice(0, 3)),
      buildingItem("coop2", "鸡舍2级", "2级大型鸡舍 + 围栏 + 8格(2行)相框", "coop", 4, 3, 2, SAMPLE_COOP_12.slice(0, 6)),
      buildingItem("coop3", "鸡舍3级", "3级豪华鸡舍 + 围栏 + 12格(3行)相框", "coop", 4, 3, 3, SAMPLE_COOP_12),
      buildingItem("barn1", "牛棚1级", "1级红木牛棚 + 围栏 + 4格相框", "barn", 5, 4, 1, SAMPLE_BARN_12.slice(0, 3)),
      buildingItem("barn2", "牛棚2级", "2级大型牛棚 + 草料雨棚 + 8格(2行)相框", "barn", 5, 4, 2, SAMPLE_BARN_12.slice(0, 6)),
      buildingItem("barn3", "牛棚3级", "3级豪华牛棚 + 天窗阁楼 + 12格(3行)相框", "barn", 5, 4, 3, SAMPLE_BARN_12),
      buildingItem("workshop", "独立工坊", "石木工坊本体+齿轮招牌+红砖烟囱", "workshop", 4, 3),
      buildingItem("cistern", "蓄水池", "阶梯石砌蓄水池+吊桶井架", "water_cistern", 2, 2),
      { id: "butcher", name: "冷鲜肉品台", desc: "实木厚砧台+冷鲜冰盘+斩骨刀", build: () => ({ object: buildButcherTableMesh() }) },
      {
        id: "mailbox",
        name: "农舍邮箱",
        desc: "有新信件时红旗竖起+金光信封",
        build: () => {
          const rig = buildMailboxMesh();
          rig.mailGlow.visible = true;
          return {
            object: rig.group,
            update: (_dt, t) => {
              rig.mailGlow.position.y = 1.44 + Math.sin(t * 3.4) * 0.08;
              rig.mailGlow.rotation.y = t * 1.6;
            },
          };
        },
      },
    ],
  },
  {
    id: "machines",
    label: "⚙️ 加工与自动化",
    items: [
      { id: "furnace", name: "熔炉", desc: "运转中炉火熔炉", build: () => ({ object: buildMachineMesh("furnace", true) }) },
      { id: "press", name: "压榨机", desc: "螺旋压架+黄铜螺杆+接液罐", build: () => ({ object: buildMachineMesh("press", true) }) },
      { id: "drying_rack", name: "烘干架", desc: "悬挂烘干木架", build: () => ({ object: buildMachineMesh("drying_rack", true) }) },
      { id: "simmering_kettle", name: "红铜慢熬釜", desc: "红铜大釜+炉火", build: () => ({ object: buildMachineMesh("simmering_kettle", true) }) },
      { id: "preserves_jar", name: "果酱桶", desc: "铁箍木桶+压杆", build: () => ({ object: buildMachineMesh("preserves_jar", true) }) },
      { id: "mayo_maker", name: "蛋黄酱机", desc: "白瓷搅拌罐", build: () => ({ object: buildMachineMesh("mayo_maker", true) }) },
      { id: "stone_mill", name: "石磨坊", desc: "花岗岩磨盘与木料斗", build: () => ({ object: buildMachineMesh("stone_mill", true) }) },
      { id: "auto_cooker", name: "瓦特全自动料理机", desc: "铜锅与黄铜搅拌臂", build: () => ({ object: buildMachineMesh("auto_cooker", true) }) },
      { id: "cheese_press", name: "奶酪机", desc: "奶酪压榨木架", build: () => ({ object: buildMachineMesh("cheese_press", true) }) },
      { id: "loom", name: "织布机", desc: "羊毛/鹅绒织布木架", build: () => ({ object: buildMachineMesh("loom", true) }) },
      { id: "silo3", name: "工坊料仓3阶", desc: "蓝灰原料仓 + 暖铜成品仓", build: () => ({ object: buildAutoSiloMesh(3) }) },
      {
        id: "hub3",
        name: "调度中枢",
        desc: "运转中绿灯屏 + 旋转黄铜齿轮",
        build: () => {
          const rig = buildAutoHubMesh(3, false);
          return { object: rig.group, update: (_dt, t) => { rig.gear.rotation.y = t * 1.8; } };
        },
      },
      { id: "collector", name: "自动收集/喂食器", desc: "瓦特工坊产线节点", build: () => ({ object: buildCollectorMesh("feeder") }) },
    ],
  },
  {
    id: "projects",
    label: "🌊 工程与节庆",
    items: [
      { id: "sea_trap", name: "海洋鱼笼", desc: "红白浮标+待收金标", build: () => ({ object: buildFishTrapMesh(true) }) },
      { id: "lake_beacon", name: "湖区诱鱼灯柱", desc: "暖光铁艺诱鱼灯柱", build: () => ({ object: buildLakeBeaconMesh() }) },
      { id: "aqua3", name: "芬恩养殖场3阶", desc: "3联深水浮木围网", build: () => ({ object: buildAquaculturePenMesh(3, true) }) },
      { id: "aqua_crate", name: "36格产出箱", desc: "海湾/湖区大板条产出箱", build: () => ({ object: buildCrateMesh(true) }) },
      { id: "market", name: "周末集市摊", desc: "红白条纹集市货摊", build: () => ({ object: buildMarketStallMesh(0xd9564e, 0xf7f2e6) }) },
      { id: "haik_stall", name: "海克远洋摊", desc: "蓝白条纹海克在港补给摊", build: () => ({ object: buildMarketStallMesh(0x2c60a8, 0xf2f4f8, "supplies") }) },
      {
        id: "reno_lighthouse",
        name: "翻新·老灯塔",
        desc: "石阶双灯柱 + 旋转金色灯塔光束",
        build: () => {
          const lh = buildLighthouseRenovationMesh();
          return { object: lh.group, update: (_dt, t) => { lh.beam.rotation.y = t * 0.65; } };
        },
      },
      { id: "reno_pier", name: "翻新·旧码头", desc: "港口木拱门 + 黄铜系缆桩 + 吊臂货箱", build: () => ({ object: buildPierRenovationMesh() }) },
      { id: "reno_plaza", name: "翻新·钟楼广场", desc: "四角石砌花坛 + 4盏锻铁暖金路灯", build: () => ({ object: buildClockPlazaRenovationMesh() }) },
      { id: "reno_library", name: "翻新·图书馆", desc: "门廊拱顶 + 烫金书本徽章 + 阅读长椅花箱", build: () => ({ object: buildLibraryRenovationMesh() }) },
      {
        id: "bonfire",
        name: "海滩/暖炉篝火",
        desc: "动态跳动火焰篝火",
        build: () => {
          const bf = buildBonfireMesh();
          return {
            object: bf.group,
            update: (_dt, t) => {
              bf.flame.scale.set(1, 0.92 + Math.sin(t * 9.5) * 0.14, 1);
              bf.flame.rotation.y = t * 2.5;
            },
          };
        },
      },
    ],
  },
  {
    id: "wardrobe",
    label: "👗 灰模衣柜",
    items: [
      { id: "m_maid", name: "灰模·女仆装", desc: "中性灰模试穿蓝白女仆装", build: () => ({ object: createVoxelHumanRig(buildPartMannequinSpec("top", "maid_dress", "").appearance).root }) },
      { id: "m_armor", name: "灰模·白银轻甲", desc: "中性灰模试穿白银女轻甲", build: () => ({ object: createVoxelHumanRig(buildPartMannequinSpec("top", "dragon_armor_f", "").appearance).root }) },
      { id: "m_wings", name: "灰模·白龙翼", desc: "转到背面查看白龙翼", build: () => ({ object: createVoxelHumanRig(buildPartMannequinSpec("backacc", "dragon_wings", "").appearance).root }) },
      { id: "m_fox", name: "灰模·大狐尾", desc: "中性灰模试穿蓬松大狐尾", build: () => ({ object: createVoxelHumanRig(buildPartMannequinSpec("tailacc", "fox_tail", "").appearance).root }) },
      { id: "m_hair", name: "灰模·双马尾", desc: "中性灰模试穿双马尾", build: () => ({ object: createVoxelHumanRig(buildPartMannequinSpec("hair", "twintails", "").appearance).root }) },
      { id: "m_tall", name: "灰模·4头高挑", desc: "高挑4头身体型对比", build: () => ({ object: createVoxelHumanRig(buildPartMannequinSpec("bodyPreset", "tall", "").appearance).root }) },
    ],
  },
  {
    id: "mine",
    label: "⚔️ 矿洞与树塔播片",
    items: Object.values(DEMO_MINE_REPORTS).map((rep, idx) => ({
      id: `mine_${idx}`,
      name: `F${rep.floor} ${rep.floorName}`,
      desc: `${rep.zone} · 3D 剖面自动战斗播片`,
      build: () => {
        const ms = new MinePlaybackScene();
        ms.group.visible = true;
        ms.loadReport(rep, undefined, { isDemo: true });
        return {
          object: ms.group,
          showPlinth: false,
          update: (dt, t) => ms.update(dt, t),
        };
      },
    })),
  },
  {
    id: "items3d",
    label: "📦 3D物品",
    items: [
      ["star_fruit", "星露果"],
      ["caviar", "鱼子酱"],
      ["pressurized_copper_bar", "高压铜锭"],
      ["obsidian_alloy", "黑曜合金"],
      ["lumen_gold_bar", "辉金锭"],
      ["sprinkler", "洒水器"],
      ["wool_cloth", "毛呢布"],
      ["goose_down", "鹅绒"],
    ].map(([id, name]) => ({
      id: `item_${id}`,
      name: name!,
      desc: "32×32 像素图实时 3D 伪 2D 挤出",
      build: () => {
        const holder = new THREE.Group();
        const offlineMap = (window as unknown as { __OFFLINE_ITEM_URLS__?: Record<string, string> }).__OFFLINE_ITEM_URLS__;
        const src = offlineMap?.[id!] ?? `/assets/items/${id}.png`;
        void createExtrudedItemMesh(src, 1.4).then((m) => {
          if (m) holder.add(m);
        });
        return { object: holder, update: (_dt, t) => { holder.rotation.y = t * 1.1; } };
      },
    })),
  },
];

categories.splice(1, 0, { id: "motion", label: "👣 动作样板", items: gaitItems });
let currentCatId = categories[0]!.id;
let currentItem: ShowcaseItem = categories[0]!.items[0]!;

function loadItem(item: ShowcaseItem): void {
  currentItem = item;
  disposeSample?.();
  while (host.children.length > 0) host.remove(host.children[0]!);
  activeUpdate = null;

  const built = item.build(SEASONS[seasonIdx]!.id, atmosphere);
  host.add(built.object);
  activeUpdate = built.update ?? null;
  disposeSample = built.dispose;
  centerAndFrame(built.object, built.showPlinth !== false, built.focusPoint, built.cameraDist);

  titleEl.textContent = item.name;
  subEl.textContent = item.desc;
  itemGridEl.querySelectorAll(".chip").forEach((el) => {
    el.classList.toggle("active", el.getAttribute("data-id") === item.id);
  });
}

function renderNav(): void {
  catRowEl.innerHTML = categories
    .map((c) => `<button class="btn${c.id === currentCatId ? " active" : ""}" data-cat="${c.id}">${c.label}</button>`)
    .join("");
  const cat = categories.find((c) => c.id === currentCatId) ?? categories[0]!;
  itemGridEl.innerHTML = cat.items
    .map((it) => `<button class="chip${it.id === currentItem.id ? " active" : ""}" data-id="${it.id}">${it.name}</button>`)
    .join("");
}

catRowEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-cat]");
  if (!btn) return;
  currentCatId = btn.dataset.cat!;
  const cat = categories.find((c) => c.id === currentCatId)!;
  if (cat.items.length > 0) loadItem(cat.items[0]!);
  renderNav();
});

itemGridEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-id]");
  if (!btn) return;
  const cat = categories.find((c) => c.id === currentCatId)!;
  const found = cat.items.find((i) => i.id === btn.dataset.id);
  if (found) loadItem(found);
});

btnSpin.addEventListener("click", () => {
  autoSpin = !autoSpin;
  btnSpin.classList.toggle("active", autoSpin);
});
btnSeason.addEventListener("click", () => {
  seasonIdx = (seasonIdx + 1) % SEASONS.length;
  btnSeason.textContent = SEASONS[seasonIdx]!.label;
  loadItem(currentItem);
});
btnReset.addEventListener("click", () => {
  orbitYaw = 0.26;
  orbitPitch = 0.48;
  orbitDist = defaultDist;
  applyCamera();
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 载入 18 间室内蓝图（离线单文件优先读内嵌数据，在线版走 /api/interiors）
const mountInteriors = (interiors?: Record<string, InteriorBlueprint>) => {
  if (!interiors) return;
  const rooms = Object.values(interiors).map((bp): ShowcaseItem => ({
    id: `room_${bp.id}`,
    name: bp.name,
    desc: `3D 剖面室内 · ${bp.width}×${bp.height}`,
    build: () => {
      const handle = buildInteriorScene(bp);
      return {
        object: handle.group,
        showPlinth: false,
        update: (_dt, t) => handle.update?.(t),
      };
    },
  }));
  categories.splice(3, 0, { id: "interiors", label: "🏠 18间室内", items: rooms });
  renderNav();
};

const offlineInteriors = (window as unknown as { __OFFLINE_INTERIORS__?: Record<string, InteriorBlueprint> }).__OFFLINE_INTERIORS__;
if (offlineInteriors) {
  mountInteriors(offlineInteriors);
} else {
  void fetch("/api/interiors")
    .then((r) => r.json())
    .then((data: { interiors?: Record<string, InteriorBlueprint> }) => mountInteriors(data.interiors))
    .catch(() => {});
}

// 载入 18 位原生镇民 NPC 建模（支持独立单人检视 + 全员两排合影对照）
interface ShowcaseNpcEntry {
  id: string;
  name: string;
  role?: string;
  ageGroup?: string;
  appearanceLabel?: string;
  appearance?: unknown;
  alternateAppearances?: Record<string, { label?: string; appearance?: unknown }>;
}

const mountNpcs = (npcs?: ShowcaseNpcEntry[]) => {
  if (!npcs || npcs.length === 0) return;
  const ageLabel: Record<string, string> = {
    child: "孩童",
    teen: "少年",
    youth: "青年",
    young_adult: "青年",
    adult: "成年",
    middle: "中年",
    middle_aged: "中年",
    elder: "长者",
  };
  const buildNpcRig = (appearance: unknown, ageGroup?: string) => {
    const app: Appearance =
      normalizeAppearance(appearance, defaultAppearance(), ageGroup) ?? defaultAppearance();
    const rig = createVoxelHumanRig(app);
    const worldH = Math.max(1.1, Math.min(2.8, app.worldHeight ?? 1.8));
    const scale = worldH / Math.max(10, rig.totalHeightVoxels || 32);
    rig.root.scale.setScalar(scale);
    return { rig, app };
  };

  const makeSingleNpcItem = (
    id: string,
    name: string,
    desc: string,
    appearance: unknown,
    ageGroup?: string,
  ): ShowcaseItem => ({
    id,
    name,
    desc,
    build: () => {
      const { rig } = buildNpcRig(appearance, ageGroup);
      return {
        object: rig.root,
        update: (_dt, t) => {
          rig.bodyPivot.position.y = Math.sin(t * 2.4) * 0.16;
          rig.headGroup.rotation.y = Math.sin(t * 0.85) * 0.12;
          if (rig.eyelidGroup) {
            const blinkCycle = t % 4.2;
            const blinking = blinkCycle > 4.06;
            rig.eyelidGroup.visible = blinking;
            rig.eyelidGroup.scale.y = blinking ? 1 : 0.001;
          }
          updateVoxelHumanAmbientFx(rig, t, 0.88);
        },
      };
    },
  });

  const singleItems: ShowcaseItem[] = [];
  for (const n of npcs) {
    const ageText = n.ageGroup ? ageLabel[n.ageGroup] ?? n.ageGroup : "";
    const alts = n.alternateAppearances ? Object.entries(n.alternateAppearances) : [];
    const hasAlt = alts.length > 0;
    const base = normalizeAppearance(n.appearance, defaultAppearance(), n.ageGroup);
    if (base) gaitItems.push(gaitItem(n.id,hasAlt ? n.name+"·A" : n.name,base,n.ageGroup==="elder"));
    singleItems.push(
      makeSingleNpcItem(
        `npc_${n.id}`,
        hasAlt ? `${n.name}·形态A` : n.name,
        [n.id, n.role, ageText, n.appearanceLabel].filter(Boolean).join(" · "),
        n.appearance,
        n.ageGroup,
      ),
    );
    for (const [altKey, alt] of alts) {
      if (!alt?.appearance) continue;
      const altApp = normalizeAppearance(alt.appearance,defaultAppearance(),n.ageGroup);
      if (altApp) gaitItems.push(gaitItem(n.id+"_"+altKey,n.name+"·B",altApp,n.ageGroup==="elder"));
      singleItems.push(
        makeSingleNpcItem(
          `npc_${n.id}_${altKey}`,
          `${n.name}·形态B`,
          [n.id, n.role, ageText, alt.label || altKey].filter(Boolean).join(" · "),
          alt.appearance,
          n.ageGroup,
        ),
      );
    }
  }

  const npcItems: ShowcaseItem[] = [
    {
      id: "npc_lineup_all",
      name: `全员${npcs.length}人合影`,
      desc: "两排站位实机身高比例对照，方便排查画风与配色冲突",
      build: () => {
        const group = new THREE.Group();
        const rigs: ReturnType<typeof createVoxelHumanRig>[] = [];
        const cols = Math.ceil(npcs.length / 2);
        const spacingX = 1.65;
        const spacingZ = 2.4;
        npcs.forEach((n, idx) => {
          const row = Math.floor(idx / cols);
          const col = idx % cols;
          const rowCount = row === 0 ? cols : npcs.length - cols;
          const { rig } = buildNpcRig(n.appearance, n.ageGroup);
          rig.root.position.set(
            (col - (rowCount - 1) / 2) * spacingX,
            0,
            (row - 0.5) * spacingZ,
          );
          group.add(rig.root);
          rigs.push(rig);
        });
        return {
          object: group,
          showPlinth: false,
          focusPoint: [0, 0.9, 0],
          cameraDist: 22,
          update: (_dt, t) => {
            for (let i = 0; i < rigs.length; i++) {
              const r = rigs[i]!;
              r.bodyPivot.position.y = Math.sin(t * 2.2 + i * 0.55) * 0.14;
              if (r.eyelidGroup) {
                const blinkCycle = (t + i * 0.73) % 4.6;
                const blinking = blinkCycle > 4.46;
                r.eyelidGroup.visible = blinking;
                r.eyelidGroup.scale.y = blinking ? 1 : 0.001;
              }
              updateVoxelHumanAmbientFx(r, t + i * 0.4, 0.88);
            }
          },
        };
      },
    },
    ...singleItems,
  ];

  categories.splice(1, 0, { id: "npcs", label: `🧑 ${npcs.length}位镇民`, items: npcItems });
  renderNav();
};

const offlineNpcs = (window as unknown as { __OFFLINE_NPCS__?: ShowcaseNpcEntry[] }).__OFFLINE_NPCS__;
if (offlineNpcs) {
  mountNpcs(offlineNpcs);
} else {
  void fetch("/api/npcs/roster")
    .then(async (r) => {
      if (r.ok) {
        const data = (await r.json()) as { npcs?: ShowcaseNpcEntry[] };
        if (data.npcs?.length) return data.npcs;
      }
      const st = await fetch("/api/state");
      if (!st.ok) return undefined;
      const stateData = (await st.json()) as { npcs?: ShowcaseNpcEntry[] };
      return stateData.npcs;
    })
    .then((npcs) => mountNpcs(npcs))
    .catch(() => {});
}

renderNav();
loadItem(currentItem);

let lastTime = performance.now();
function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const elapsed = now / 1000;
  if (autoSpin && pointers.size === 0) {
    orbitYaw += dt * 0.35;
    applyCamera();
  }
  activeUpdate?.(dt, elapsed);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

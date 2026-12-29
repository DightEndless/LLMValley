// ============================================================
// 主渲染引擎调度器 —— 组装所有可拆分模块并驱动 60 FPS 渲染循环
// ============================================================

import * as THREE from "./vendor/three.module.min.js";
import { FarmCameraController } from "./engine/camera.ts";
import { ValleyLight } from "./engine/valley-light.ts";
import { AtmosphereSystem, type LightingPreset } from "./engine/lighting.ts";
import {
  buildFarmTerrain,
  buildNorthAnnexTerrain,
  computeAnnexNorthShift,
  type FieldBound,
} from "./modules/terrain.ts";
import { CropFieldSystem, type PlotState, type SprinklerMap } from "./modules/crops.ts";
import { FarmObstacleSystem, type RenderFarmObstacle } from "./modules/farm-obstacles.ts";
import {
  FarmFacilitiesSystem,
  type RenderFruitTreeState,
  type RenderMachineState,
  type RenderWorkshopShedState,
} from "./modules/props/farm-facilities.ts";
import {
  FarmLivestockAndAutoSystem,
  type RenderAutomationState,
  type RenderLivestockState,
  type RenderMailboxState,
} from "./modules/props/farm-livestock-auto.ts";
import {
  WorldDynamicsSystem,
  type RenderCalendarState,
  type RenderTownProjectsState,
} from "./modules/world-dynamics.ts";
import { createBuilding, type BuildingSpec } from "./modules/buildings/registry.ts";
import { buildFarmPond, type PondModule } from "./modules/props/pond.ts";
import { buildFarmProps, buildNorthAnnexProps } from "./modules/props/farm-props.ts";
import { buildFarmTrees, type TreeSpot, type TreeSystem } from "./modules/props/trees.ts";
import { buildNorthCliffs, type CliffModule } from "./modules/environment/cliffs.ts";
import { buildPerimeterForest } from "./modules/environment/perimeter.ts";
import { buildTitleValley, valleyLayout, valleyMaps } from "./modules/environment/title-valley.ts";
import { buildDistantMountains } from "./modules/environment/mountains.ts";
import type { StoredAppearance } from "../src/character/appearance.ts";
import { syncYields, type ResourceState } from "./modules/environment/resources.ts";
import { WeatherAndParticles } from "./modules/weather.ts";
import { ShippingBinShowcase, type ShippingBinShowcaseItem } from "./modules/items/voxel-item.ts";
import {
  VoxelCharacterSystem,
  type BotRenderState,
  type RenderNpc,
  type SpriteSheetConfig,
} from "./modules/character/voxel-system.ts";
import { buildTownFromBlueprint, type TownSceneHandle } from "./modules/town/scene.ts";
import {
  createDemoTownBlueprint,
  createDemoBeachBlueprint,
  createDemoLakeBlueprint,
  createDemoForestBlueprint,
  createDemoMountainBlueprint,
} from "./modules/town/demo-layout.ts";
import type { TownBlueprint } from "./modules/town/blocks.ts";
import {
  buildInteriorScene,
  isInteriorMapId,
  type InteriorBlueprint,
  type InteriorSceneHandle,
} from "./modules/interior/scene.ts";
import { MinePlaybackScene } from "./modules/mine/scene.ts";

export type OutdoorViewMode = "farm" | "north_annex" | "town" | "beach" | "lake" | "forest" | "mountain";
export type InteriorViewId = "house" | `in_${string}`;
export type ViewMode = OutdoorViewMode | InteriorViewId | "mine";
export type BlueprintMapId = "town" | "beach" | "lake" | "forest" | "mountain";

export interface ExitPortalHit {
  target: OutdoorViewMode;
  label: string;
  direction: "↑" | "↓" | "←" | "→";
}

interface ExitPortalZone extends ExitPortalHit {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const OUTDOOR_EXIT_PORTALS: Record<OutdoorViewMode, readonly ExitPortalZone[]> = {
  farm: [
    { target: "town", label: "小镇", direction: "→", x0: 46.5, x1: 63.0, z0: 7.5, z1: 13.5 },
    { target: "beach", label: "海滩", direction: "↓", x0: 22.5, x1: 28.5, z0: 36.5, z1: 53.0 },
    { target: "lake", label: "湖区", direction: "←", x0: -13.0, x1: 3.5, z0: 18.0, z1: 23.5 },
    { target: "north_annex", label: "北方新田", direction: "↑", x0: 33.5, x1: 38.5, z0: -13.0, z1: 3.5 },
  ],
  town: [
    { target: "farm", label: "农场", direction: "←", x0: -13.0, x1: 6.5, z0: 22.5, z1: 28.5 },
    { target: "forest", label: "森林", direction: "→", x0: 65.5, x1: 85.0, z0: 22.5, z1: 28.5 },
    { target: "beach", label: "海滩", direction: "↓", x0: 31.5, x1: 37.5, z0: 46.0, z1: 67.0 },
  ],
  beach: [
    { target: "farm", label: "农场", direction: "↑", x0: 10.5, x1: 16.5, z0: -15.0, z1: 4.5 },
    { target: "town", label: "小镇", direction: "↑", x0: 48.5, x1: 54.5, z0: -15.0, z1: 4.5 },
  ],
  lake: [
    { target: "farm", label: "农场", direction: "→", x0: 39.5, x1: 57.0, z0: 15.5, z1: 21.5 },
    { target: "mountain", label: "山区", direction: "↑", x0: 19.5, x1: 25.5, z0: -13.0, z1: 4.5 },
  ],
  forest: [
    { target: "town", label: "小镇", direction: "←", x0: -13.0, x1: 4.5, z0: 19.5, z1: 25.5 },
  ],
  mountain: [
    { target: "lake", label: "湖区", direction: "↓", x0: 15.5, x1: 21.5, z0: 31.5, z1: 49.0 },
  ],
  north_annex: [
    { target: "farm", label: "农场", direction: "↓", x0: 16.5, x1: 23.5, z0: 22.5, z1: 39.0 },
  ],
};

const BLUEPRINT_MAP_IDS: readonly BlueprintMapId[] = [
  "town",
  "beach",
  "lake",
  "forest",
  "mountain",
];

import {wildlife} from "./modules/wildlife.ts";
export interface WorldRenderSnapshot {
  television?:import("./modules/ui/television.ts").Broadcast;
  time: number;
  day: number;
  season: string;
  calendar?: RenderCalendarState;
  weather: { type: string; temp: number };
  mapW: number;
  mapH: number;
  plots: PlotState[];
  recentDialogues?: Array<{at:number;fromId:string;toId:string;toIds?:string[];text:string;map:string;remote?:boolean}>;
  bots: BotRenderState[];
  npcs?: RenderNpc[];
  buildings: BuildingSpec[];
  trees: TreeSpot[];
  fieldBounds: FieldBound[];
  shippingBin?: ShippingBinShowcaseItem[];
  sprinklers?: SprinklerMap;
  machines?: RenderMachineState[];
  workshopSheds?: RenderWorkshopShedState[];
  fruitTrees?: RenderFruitTreeState[];
  farmObstacles?: RenderFarmObstacle[];
  resourceNodes?: ResourceState[];
  livestock?: RenderLivestockState;
  mailbox?: RenderMailboxState;
  northAnnex?: { unlocked?: boolean };
  automation?: RenderAutomationState;
  townProjects?: RenderTownProjectsState;
}

export class VoxelFarmRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly cameraCtrl: FarmCameraController;
  readonly atmosphere: AtmosphereSystem;
  readonly crops: CropFieldSystem;
  readonly annexCrops = new CropFieldSystem("north_annex");
  private readonly annexFacilities = new FarmFacilitiesSystem();
  private readonly farmFacilities = new FarmFacilitiesSystem();
  get facilities(){return this.viewMode==="north_annex"?this.annexFacilities:this.farmFacilities;}
  private readonly annexBuildings = new THREE.Group();
  private readonly farmObstacles = new FarmObstacleSystem();
  private readonly livestockAuto = new FarmLivestockAndAutoSystem();
  private readonly worldDynamics = new WorldDynamicsSystem();
  private readonly fauna=new Map<string,ReturnType<typeof wildlife>>();
  readonly weather: WeatherAndParticles;
  readonly characters: VoxelCharacterSystem;
  readonly mineScene = new MinePlaybackScene();
  private readonly shippingShowcase = new ShippingBinShowcase();

  private titleActive = false;
  private readonly farmRoot = new THREE.Group();
  private readonly annexRoot = new THREE.Group();
  private updateMill?: (elapsed:number)=>void;
  private readonly annexTerrainRoot = new THREE.Group();
  private readonly staticWorldRoot = new THREE.Group();
  private readonly buildingsRoot = new THREE.Group();
  private readonly mapRoots: Record<BlueprintMapId, THREE.Group> = {
    town: new THREE.Group(),
    beach: new THREE.Group(),
    lake: new THREE.Group(),
    forest: new THREE.Group(),
    mountain: new THREE.Group(),
  };
  private readonly interiorRoot = new THREE.Group();
  private readonly interiorBgColor = new THREE.Color(0x1b1715);
  private interiorBlueprints = new Map<string, InteriorBlueprint>();
  private currentShow?:WorldRenderSnapshot["television"];
  private interiorHandles = new Map<string, InteriorSceneHandle>();
  private rangerHome?: boolean;
  private builtBuildingIds = new Set<string>();
  private lastFarmBuildings: BuildingSpec[] = [];
  private exhibits:string[]=[];
  private expandedHouse=false;

  private pondModule: PondModule | null = null;
  private treeSystem: TreeSystem | null = null;
  private cliffModule: CliffModule | null = null;
  private mapHandles: Record<BlueprintMapId, TownSceneHandle | null> = {
    town: null,
    beach: null,
    lake: null,
    forest: null,
    mountain: null,
  };
  private mapBlueprints: Record<BlueprintMapId, TownBlueprint> = {
    town: createDemoTownBlueprint(),
    beach: createDemoBeachBlueprint(),
    lake: createDemoLakeBlueprint(),
    forest: createDemoForestBlueprint(),
    mountain: createDemoMountainBlueprint(),
  };
  private viewMode: ViewMode = "farm";

  private builtSeason = "";
  private builtAnnexUnlocked = false;
  private annexNorthShift = 0;
  private lightingPreset: LightingPreset = "auto";
  private valleyLight?: ValleyLight;
  private lastWeather = "sunny";
  private lastSeason = "spring";
  private displayTime = 360;
  private deliveryParcel?: THREE.Object3D;
  private deliveryCollected = false;

  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private snapshotCache = new Map<string, string>();
  private resourceNodes: WorldRenderSnapshot["resourceNodes"];
  private snapshotRt: THREE.WebGLRenderTarget | null = null;
  private snapshotCanvas: HTMLCanvasElement | null = null;
  private scene3dRt: THREE.WebGLRenderTarget | null = null;
  private scene3dCanvas: HTMLCanvasElement | null = null;

  constructor(container: HTMLElement) {
    this.scene = new THREE.Scene();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      stencil: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.cameraCtrl = new FarmCameraController(this.renderer.domElement);
    this.atmosphere = new AtmosphereSystem(this.scene);

    this.farmRoot.name = "root:farm";
    this.staticWorldRoot.name = "root:static-world";
    this.buildingsRoot.name = "root:buildings";
    this.farmRoot.add(this.staticWorldRoot);
    this.farmRoot.add(this.buildingsRoot);

    this.crops = new CropFieldSystem();
    this.annexRoot.add(this.annexBuildings,this.annexFacilities.group,this.livestockAuto.annexAnimals);
    this.farmRoot.add(this.crops.group);
    this.farmRoot.add(this.farmFacilities.group);
    this.farmRoot.add(this.farmObstacles.group);
    this.farmRoot.add(this.livestockAuto.group);
    this.farmRoot.add(this.shippingShowcase.group);

    this.weather = new WeatherAndParticles();
    this.scene.add(this.weather.group);

    // 角色层直接挂到 scene，由 VoxelCharacterSystem 按当前视图与 bot.map 控制可见性，支持农场与城镇双场景渲染
    this.characters = new VoxelCharacterSystem();
    this.scene.add(this.characters.group);

    this.scene.add(this.farmRoot);
    this.annexRoot.name = "root:north_annex";
    this.annexRoot.visible = false;
    this.annexRoot.add(this.annexTerrainRoot);
    this.annexRoot.add(this.annexCrops.group);
    this.scene.add(this.annexRoot);

    for (const id of BLUEPRINT_MAP_IDS) {
      this.mapRoots[id].name = `root:${id}`;
      this.mapRoots[id].visible = false;
      this.scene.add(this.mapRoots[id]);
    }

    this.interiorRoot.name = "root:interiors";
    this.interiorRoot.visible = false;
    this.scene.add(this.interiorRoot);
    this.scene.add(this.mineScene.group);

    window.addEventListener("resize", () => this.onResize(container));
  }

  /** 获取当前场景视图模式 */
  getViewMode(): ViewMode {
    return this.viewMode;
  }

  /** 同步渲染当前帧并导出 3D 画布 PNG DataURL（供明信片摄影模式使用） */
  captureFrameDataUrl(): string | null {
    try {
      this.drawViewport();
      return this.renderer.domElement.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  /** 计算指定视图（室外或室内）的开阔试衣预览站位 */
  getPreviewSpot(mode: ViewMode = this.viewMode): { x: number; z: number } {
    if (mode === "farm") {
      return { x: 26.8, z: 9.8 };
    }
    if (mode === "north_annex") {
      // 南侧入口始终保留，不随新田向北扩建而移动，也不占种植区。
      return { x: 20.5, z: 23.5 };
    }
    if (mode === "mine") {
      return { x: 7.0, z: 5.0 };
    }
    if (isInteriorMapId(mode)) {
      const ibp = this.interiorBlueprints.get(mode);
      if (ibp) {
        return { x: ibp.width * 0.5, z: ibp.height * 0.54 };
      }
      return { x: 5, z: 4 };
    }
    const bp = this.mapBlueprints[mode];
    const cx = bp.width * 0.5;
    const cz = mode === "beach" ? bp.height * 0.36 : bp.height * 0.54;

    const isBlocked = (gx: number, gz: number): boolean => {
      for (const b of bp.buildings) {
        if (gx >= b.x - 0.5 && gx <= b.x + b.w + 0.5 && gz >= b.y - 0.5 && gz <= b.y + b.h + 0.5) {
          return true;
        }
      }
      for (const p of bp.props) {
        if (Math.hypot(gx - p.x, gz - p.y) < 1.8) {
          return true;
        }
      }
      return false;
    };

    const allowedKinds =
      mode === "beach"
        ? new Set(["sand", "pier_wood", "road_dirt", "wood_deck"])
        : mode === "lake" || mode === "forest"
          ? new Set(["forest_floor", "road_dirt", "pier_wood", "grass", "wood_deck"])
          : mode === "mountain"
            ? new Set(["rock_floor", "road_stone", "cliff_ledge", "road_dirt"])
            : new Set(["plaza", "brick", "road_stone", "road_cobble", "cobble"]);

    let best: { x: number; z: number; score: number } | null = null;
    for (const tile of bp.tiles) {
      if (!allowedKinds.has(tile.kind)) continue;
      const tx = tile.x + 0.5;
      const tz = tile.y + 0.5;
      if (isBlocked(tx, tz)) continue;
      const d = Math.hypot(tx - cx, tz - cz);
      const priority = tile.kind === "plaza" || tile.kind === "brick" || tile.kind === "sand" ? 0 : 2.0;
      const score = d + priority;
      if (!best || score < best.score) {
        best = { x: tx, z: tz, score };
      }
    }

    if (best) {
      return { x: best.x, z: best.z };
    }
    return { x: cx, z: cz };
  }

  /** 向后兼容旧名称 */
  getTownPreviewSpot(): { x: number; z: number } {
    return this.getPreviewSpot("town");
  }

  /** 根据蓝图尺寸自适应全貌缩放（兼容 40×30 / 72×54 / 68×26 / 44×36） */
  private computeMapZoomScale(bp: TownBlueprint): number {
    const ratio = Math.max(bp.width / 50, bp.height / 40);
    return Math.max(0.84, Math.min(1.36, ratio * 0.92));
  }

  /** 确保某个室内场景网格已构建并挂入 interiorRoot */
  private ensureInteriorBuilt(id: string): InteriorSceneHandle | null {
    const existing = this.interiorHandles.get(id);
    if (existing) return existing;
    const bp = this.interiorBlueprints.get(id);
    if (!bp) return null;
    const handle = buildInteriorScene(bp);
    handle.broadcast?.(this.currentShow);
    handle.setHouseLevel?.(this.expandedHouse?2:1,this.exhibits);
    handle.group.visible = false;
    this.interiorHandles.set(id, handle);
    this.interiorRoot.add(handle.group);
    return handle;
  }

  /** 注册或更新室内蓝图（支持按需延迟构建，若当前正处于该室内则立即刷新） */
  private houseBase?: InteriorBlueprint;
  applyInteriorBlueprint(id: string, bp: InteriorBlueprint): void {
    if(id==="house"){
      this.houseBase=bp;
      if(this.expandedHouse && bp.expanded) bp=bp.expanded;
    }
    const normalized: InteriorBlueprint = { ...bp, id: bp.id || id };
    this.interiorBlueprints.set(id, normalized);
    this.characters.setRoomFurniture(id, normalized.furniture,this.expandedHouse);
    const old = this.interiorHandles.get(id);
    if (old) {
      this.interiorRoot.remove(old.group);
      old.dispose();
      this.interiorHandles.delete(id);
    }
    if (this.viewMode === id) {
      const handle = this.ensureInteriorBuilt(id);
      if (handle) handle.group.visible = true;
      this.cameraCtrl.setInteriorFrame(normalized.width, normalized.height, handle?.bounds);
    }
  }

  /** 查询已注册的室内蓝图 */
  getInteriorBlueprint(id: string): InteriorBlueprint | undefined {
    return this.interiorBlueprints.get(id);
  }

  setTitleMode(enabled: boolean): void {
    if (this.titleActive === enabled) return;
    this.titleActive = enabled;
    this.setViewMode("farm");
    this.cameraCtrl.setTitleMode(enabled, 10);
  }

  private valley?: ReturnType<typeof buildTitleValley>;
  private titleCast?: VoxelCharacterSystem;
  private hasTitleCast = false;

  // Keep the preview independent from SSE actor updates and local wardrobe edits.
  setTitleResidents(residents: readonly { name: string; appearance: StoredAppearance }[]): void {
    this.hasTitleCast = residents.length > 0;
    if (!this.hasTitleCast) return;
    if (!this.titleCast) {
      this.titleCast = new VoxelCharacterSystem();
      this.titleCast.group.visible = false;
      this.scene.add(this.titleCast.group);
    }
    const porch = [[26, 11.4], [28.5, 10.5], [23.5, 9.7], [31, 11.6]] as const;
    this.titleCast.sync(residents.slice(0, porch.length).map(({ name, appearance }, i) => {
      const [x, y] = porch[i]!;
      return {
        id: `title-${i}`, name, appearance: { ...appearance },
        x, y, map: "farm", facing: "down", activity: "idle", moving: false,
      };
    }));
  }
  private farmWidth = 50;
  private farmHeight = 40;

  private invalidateValley(): void {
    if (!this.valley) return;
    this.valley.removeFromParent();
    this.valley.geometry.dispose();
    const material = this.valley.material;
    if (Array.isArray(material)) material.forEach(m => m.dispose());
    else material.dispose();
    this.valley = undefined;
  }

  // Assemble only for the viewport draw. Map snapshots and gameplay always see local coordinates.
  private drawValley(): void {
    if (!this.valley) {
      for (const id of valleyMaps) {
        if (!this.mapHandles[id]) this.rebuildBlueprintScene(id, this.builtSeason || "spring");
      }
      this.valley = buildTitleValley(this.mapBlueprints, this.farmWidth, this.farmHeight, this.builtSeason || "spring");
      this.scene.add(this.valley);
    }
    const at = valleyLayout(this.mapBlueprints, this.farmWidth);
    const wings = this.staticWorldRoot.getObjectByName("farm:outer-wings");
    const mountains = this.staticWorldRoot.getObjectByName("env:distant-mountains");
    const fog = this.atmosphere.fog;
    const density = fog.density;
    const cast = this.titleActive && this.hasTitleCast ? this.titleCast : undefined;
    const showWorldActors = this.characters.group.visible;
    try {
      if (cast) {
        this.characters.group.visible = false;
        cast.group.visible = true;
      }
      this.valley.visible = true;
      if (wings) wings.visible = false;
      if (mountains) mountains.visible = false;
      fog.density *= .56;
      for (const id of valleyMaps) {
        const root = this.mapRoots[id];
        root.position.set(at[id].x, at[id].y, at[id].z);
        root.visible = true;
        const outer = this.mapHandles[id]?.outerGround;
        if (outer) outer.visible = false;
      }
      this.drawScene();
    } finally {
      fog.density = density;
      if (cast) {
        cast.group.visible = false;
        this.characters.group.visible = showWorldActors;
      }
      this.valley.visible = false;
      if (wings) wings.visible = true;
      if (mountains) mountains.visible = true;
      for (const id of valleyMaps) {
        const root = this.mapRoots[id];
        root.position.set(0, 0, 0);
        root.visible = false;
        const outer = this.mapHandles[id]?.outerGround;
        if (outer) outer.visible = true;
      }
    }
  }

  /** 在室外地图、室内剖面房间与 3D 矿洞播片舞台之间切换 */
  setViewMode(mode: ViewMode): void {
    if (mode !== "farm") this.farmFacilities.selectLine("");
    if (mode !== "north_annex") this.annexFacilities.selectLine("");
    if (this.viewMode === mode) return;
    this.viewMode = mode;

    const indoor = isInteriorMapId(mode);
    const isMine = mode === "mine";

    this.farmRoot.visible = mode === "farm";
    this.annexRoot.visible = mode === "north_annex";
    for (const id of BLUEPRINT_MAP_IDS) {
      this.mapRoots[id].visible = mode === id;
    }
    this.interiorRoot.visible = indoor;
    for (const [id, handle] of this.interiorHandles.entries()) {
      handle.group.visible = indoor && id === mode;
    }
    this.mineScene.group.visible = isMine;
    this.characters.group.visible = !isMine;

    // 室内/矿洞模式：隐藏雨雪天气与室外天空/远雾，切换对应深色背景；切回室外时完整恢复
    this.weather.group.visible = !indoor && !isMine;
    this.atmosphere.skyMesh.visible = !indoor && !isMine;
    if (isMine) {
      this.scene.fog = null;
      this.scene.background = this.mineScene.getBackgroundColor();
    } else if (indoor) {
      this.scene.fog = null;
      this.scene.background = this.interiorBgColor;
    } else {
      this.scene.fog = this.atmosphere.fog;
      this.scene.background = null;
    }

    this.characters.setViewMode(mode);

    if (isMine) {
      this.cameraCtrl.setSceneFrame(7.0, 4.85, "mine", 14, 10);
      return;
    }

    if (indoor) {
      const handle = this.ensureInteriorBuilt(mode);
      if (handle) handle.group.visible = true;
      const bp = this.interiorBlueprints.get(mode);
      if (bp) {
        this.cameraCtrl.setInteriorFrame(bp.width, bp.height, handle?.bounds);
      } else {
        this.cameraCtrl.setSceneFrame(5, 4, 0.38, 10, 8);
      }
      return;
    }

    if (mode === "farm") {
      this.cameraCtrl.setSceneFrame(25.5, 20.5, 1.0, 50, 40);
    } else if (mode === "north_annex") {
      const spanZ = 26 + this.annexNorthShift;
      const cz = (26 - this.annexNorthShift) * 0.5;
      const zoom = this.annexNorthShift > 0 ? Math.min(1.35, 0.95 + this.annexNorthShift * 0.02) : 0.95;
      this.cameraCtrl.setSceneFrame(20.0, cz, zoom, 40, spanZ);
    } else {
      if (!this.mapHandles[mode]) {
        this.rebuildBlueprintScene(mode, this.builtSeason || "spring");
      }
      const bp = this.mapBlueprints[mode];
      this.cameraCtrl.setSceneFrame(
        bp.width * 0.5,
        bp.height * 0.52,
        this.computeMapZoomScale(bp),
        bp.width,
        bp.height,
      );
    }
  }

  /** 注入任意蓝图地图（town / beach / lake）并实时重绘对应场景 */
  setMapBlueprint(mapId: BlueprintMapId, bp: TownBlueprint): void {
    const normalized: TownBlueprint = { ...bp, id: bp.id ?? mapId };
    this.invalidateValley();
    this.mapBlueprints[mapId] = normalized;
    this.characters.setBenches(mapId, normalized.props);
    this.snapshotCache.clear();
    if (this.mapHandles[mapId] || this.viewMode === mapId) {
      this.rebuildBlueprintScene(mapId, this.builtSeason || "spring");
    }
    if (this.viewMode === mapId) {
      this.cameraCtrl.setSceneFrame(
        normalized.width * 0.5,
        normalized.height * 0.52,
        this.computeMapZoomScale(normalized),
        normalized.width,
        normalized.height,
      );
    }
  }

  /** 向后兼容旧接口 */
  setTownBlueprint(bp: TownBlueprint): void {
    this.setMapBlueprint("town", bp);
  }

  setLightingPreset(preset: LightingPreset): void {
    this.lightingPreset = preset;
  }

  setEnhancedLight(enabled: boolean): void {
    if (enabled && ValleyLight.supported(this.renderer)) {
      this.valleyLight ??= new ValleyLight(this.renderer);
    } else {
      this.valleyLight?.dispose();
      this.valleyLight = undefined;
    }
  }

  private drawViewport(): void {
    if (this.viewMode === "farm" && this.cameraCtrl.showingValley) this.drawValley();
    else this.drawScene();
  }

  private drawScene(): void {
    if (!this.valleyLight) {
      this.renderer.render(this.scene, this.cameraCtrl.camera);
      return;
    }
    this.valleyLight.draw(this.renderer, this.scene, this.cameraCtrl.camera,
      isInteriorMapId(this.viewMode), this.viewMode === "mine" ? 1 : this.atmosphere.nightGlow);
  }

  /** 供外部或调试台直接替换 2D 纸片人精灵表 */
  loadCharacterSpriteSheet(config: SpriteSheetConfig): void {
    this.characters.loadSpriteSheet(config);
  }

  /** 同步后端最新状态（按需重建静态场景/建筑，高效刷新作物与角色） */
  syncState(snap: WorldRenderSnapshot, smoothTime: number): void {
    this.displayTime = smoothTime;
    this.deliveryCollected = !!snap.npcs?.some(n=>n.id==="npc_01" && n.deliveryCollected);
    if(this.deliveryParcel) this.deliveryParcel.visible=!this.deliveryCollected;
    this.mapHandles.town?.setClock?.(smoothTime);
    this.lastWeather = snap.weather?.type ?? "sunny";
    this.lastSeason = snap.season ?? "spring";
    this.resourceNodes = snap.resourceNodes;
    this.syncResources("forest");
    this.syncResources("mountain");

    // 首次加载、换季或北方新田解锁状态变化时，重建静态农场地形 + 外围环境模块
    const annexUnlocked = Boolean(snap.northAnnex?.unlocked);
    if (this.builtSeason !== snap.season || this.builtAnnexUnlocked !== annexUnlocked) {
      this.builtAnnexUnlocked = annexUnlocked;
      this.rebuildSeasonalWorld(snap);
    }

    // 动态同步建筑（独居小屋仅在有居民入住时渲染，避免开局农场出现多余空屋）
    const occupiedCottages = new Set(
      snap.bots
        .map((b) => (b as { homeAssignment?: { kind?: string; buildingId?: string } }).homeAssignment)
        .filter((h) => h?.kind === "cottage" && h.buildingId)
        .map((h) => h!.buildingId!),
    );
    const visibleBuildings = snap.buildings.filter(
      (b) => b.type !== "cottage" || occupiedCottages.has(b.id),
    );
    this.currentShow=snap.television;
    this.interiorHandles.get("house")?.broadcast?.(snap.television);
    this.lastFarmBuildings = visibleBuildings.filter(b=>b.map!=="north_annex");
    const level=visibleBuildings.find(b=>b.type==="house")?.level??1;
    if(this.expandedHouse!==(level>=2)){
      this.expandedHouse=level>=2;
      if(this.houseBase)this.applyInteriorBlueprint("house",this.houseBase);
    }
    this.exhibits=snap.townProjects?.heritage?.filter(h=>h.dedication).map(h=>h.id)??[];
    this.interiorHandles.get("house")?.setHouseLevel?.(level,this.exhibits);
    this.syncBuildings(visibleBuildings, snap.season);

    // 同步农田作物、连垄田埂、120ms 涟漪与洒水器（主农场与北方新田分图渲染）
    const farmPlots = snap.plots.filter((p) => !p.map || p.map === "farm");
    const annexPlots = snap.plots.filter((p) => p.map === "north_annex");
    const nextAnnexShift = computeAnnexNorthShift(annexPlots);
    if (nextAnnexShift !== this.annexNorthShift) {
      this.annexNorthShift = nextAnnexShift;
      if (this.builtSeason) {
        this.rebuildAnnexTerrain(this.builtSeason, this.annexNorthShift);
        if (this.viewMode === "north_annex") {
          const spanZ = 26 + this.annexNorthShift;
          const cz = (26 - this.annexNorthShift) * 0.5;
          this.cameraCtrl.setSceneFrame(20.0, cz, Math.min(1.35, 0.95 + this.annexNorthShift * 0.02), 40, spanZ);
        }
      }
    }
    for(const group of this.fauna.values())group.sync(snap.bots);
    this.crops.sync(farmPlots, snap.bots, snap.sprinklers);
    this.annexCrops.sync(annexPlots, snap.bots);

    // 同步半透明工坊棚、加工机器（槽位具象化/坐标优先）与 3D 跨季果树、农场荒地树石
    const sheds=snap.workshopSheds??[];
    const northIds=new Set(sheds.filter(s=>s.map==="north_annex").map(s=>s.id));
    const inAnnex=(m:RenderMachineState)=>m.location==="workshop" && northIds.has(m.shedId??"");
    this.farmFacilities.sync(snap.machines?.filter(m=>!inAnnex(m)),snap.fruitTrees,snap.day,snap.season,sheds.filter(s=>!northIds.has(s.id)));
    this.annexFacilities.sync(snap.machines?.filter(inAnnex),[],snap.day,snap.season,sheds.filter(s=>northIds.has(s.id)));
    this.farmObstacles.sync(snap.farmObstacles, snap.season);

    // 同步 3D 畜牧动物（仅白天非雨雪天在围栏牧场内活动）、冷鲜肉品台、农舍邮箱与瓦特工坊自动化设备
    this.livestockAuto.sync(snap.livestock, snap.mailbox, snap.automation, snap.time, snap.weather?.type);

    // 同步海湾镇 / 海滩 / 湖区动态工程、鱼笼、芬恩养殖与节日集市布景
    const haik = snap.npcs?.find((n) => n.id === "npc_09");
    const haikInPort = Boolean(haik && !haik.away);
    if(this.worldDynamics.sync(snap.townProjects, snap.calendar, haikInPort, snap.season)){
      this.snapshotCache.clear();
    }

    // 同步出货箱上方悬浮展示的高价值 3D 物品
    const binSpec = snap.buildings.find((b) => b.type === "shipping_bin" || b.id === "shipping_bin");
    this.shippingShowcase.sync(snap.shippingBin, binSpec);

    // 同步 3D 体素角色（玩家 bot + 原生镇民 NPC 同屏渲染；出海或离镇 NPC 不在陆地渲染）
    const npcStates: BotRenderState[] = Array.isArray(snap.npcs)
      ? snap.npcs.filter((n) => !n.away).map((n) => ({
          id: n.id,
          name: n.name,
          x: n.x,
          y: n.y,
          map: n.map,
          facing: n.facing,
          moving: n.moving,
          activity: n.activity,
          isNpc: true,
          role: n.role,
          servicePlace: n.servicePlace,
          ageGroup: n.ageGroup,
          gender: n.gender,
          appearance: n.appearance,
          speech: n.speech,
          timeline: n.timeline,
        }))
      : [];
    if (Array.isArray(snap.npcs)) {
      const home = npcStates.some(n => n.id === "npc_16" && n.map === "in_forest_cabin");
      const cabin = this.interiorHandles.get("in_forest_cabin");
      if (home && this.rangerHome === false && cabin && this.viewMode === "in_forest_cabin")
        cabin.group.userData.homecoming = true;
      this.rangerHome = home;
    }
    const actors = [...snap.bots, ...npcStates].map(actor => {
      const line = snap.recentDialogues?.findLast(d => d.fromId === actor.id && d.at <= smoothTime && smoothTime - d.at <= 5);
      return line ? {...actor,speech:{text:line.text,at:line.at}} : actor;
    });
    this.characters.sync(actors);
    this.characters.syncSocialExchanges(snap.recentDialogues ?? [], smoothTime);
  }

  pickTV(x:number,y:number){
    const tv=this.interiorHandles.get("house")?.screen;
    if(this.viewMode!=="house"||!tv)return false;
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),this.cameraCtrl.camera);
    return this.raycaster.intersectObject(tv,false).length>0;
  }

  pickLine(x:number,y:number){
    if (this.viewMode !== "farm" && this.viewMode !== "north_annex") return "";
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(
      2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height
    ),this.cameraCtrl.camera);
    return this.facilities.pickLine(this.raycaster);
  }

  pickReflection(x:number,y:number){
    const flower=this.worldDynamics.flower;
    if(this.viewMode!=="forest"||!flower)return false;
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(
      2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height
    ),this.cameraCtrl.camera);
    return this.raycaster.intersectObject(flower.root,true).length>0;
  }

  /** 屏幕坐标拾取地图格子 (x, y) */
  pickGridCell(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.cameraCtrl.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    return { x: Math.floor(hit.x), y: Math.floor(hit.z) };
  }

  /** 点击室外地图上的房屋，返回对应可进入的室内 ID（若未点中可进房屋则返回 null） */
  pickBuildingInterior(clientX: number, clientY: number): InteriorViewId | null {
    if (isInteriorMapId(this.viewMode) || this.viewMode === "mine" || this.viewMode === "north_annex") {
      return null;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.cameraCtrl.camera);

    const probes: THREE.Vector3[] = [];
    for (const planeY of [1.8, 0.0]) {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, pt)) probes.push(pt);
    }
    if (probes.length === 0) return null;

    const hitBox = (x: number, y: number, w: number, h: number): boolean =>
      probes.some((p) => p.x >= x - 0.35 && p.x <= x + w + 0.35 && p.z >= y - 0.55 && p.z <= y + h + 0.35);

    if (this.viewMode === "farm") {
      for (const b of this.lastFarmBuildings) {
        if ((b.type === "house" || b.id === "house" || b.type === "farmhouse" || b.id === "farmhouse") && hitBox(b.x, b.y, b.w, b.h)) {
          return "house";
        }
      }
      return null;
    }

    const bp = this.mapBlueprints[this.viewMode];
    if (!bp) return null;
    const ENTERABLE_BY_ID: Record<string, InteriorViewId> = {
      shop_general: "in_shop_general",
      shop_tavern: "in_shop_tavern",
      shop_flower: "in_shop_flower",
      shop_clinic: "in_shop_clinic",
      shop_blacksmith: "in_shop_blacksmith",
      watermill: "in_watermill",
      shop_carpenter: "in_shop_carpenter",
      library: "in_library",
      town_hall: "in_town_hall",
      house_west_1: "in_house_west_1",
      house_west_2: "in_house_west_2",
      house_east_1: "in_house_east_1",
      house_east_2: "in_house_east_2",
      coast_light: "in_coast_light",
      lighthouse: "in_coast_light",
      beach_hut: "in_beach_hut",
      forest_cabin_1: "in_forest_cabin",
      forest_cabin: "in_forest_cabin",
    };
    for (const b of bp.buildings) {
      if (!hitBox(b.x, b.y, b.w, b.h)) continue;
      const direct = ENTERABLE_BY_ID[b.id];
      if (direct) return direct;
      if (b.type === "lighthouse") return "in_coast_light";
      if (b.type === "fish_hut" && this.viewMode === "beach") return "in_beach_hut";
      if (b.type === "forest_cabin") return "in_forest_cabin";
    }
    return null;
  }

  /** 点击或悬停在室外地图边界出口小路/石拱门时，返回对应的目标室外地图 */
  pickExitPortal(clientX: number, clientY: number): ExitPortalHit | null {
    if (isInteriorMapId(this.viewMode) || this.viewMode === "mine") {
      return null;
    }
    const portals = OUTDOOR_EXIT_PORTALS[this.viewMode];
    if (!portals || portals.length === 0) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.cameraCtrl.camera);

    const probes: THREE.Vector3[] = [];
    const planeYs = this.viewMode === "town" ? [0.0, 1.5] : [0.0];
    for (const planeY of planeYs) {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, pt)) probes.push(pt);
    }
    if (probes.length === 0) return null;

    for (const zone of portals) {
      if (probes.some((p) => p.x >= zone.x0 && p.x <= zone.x1 && p.z >= zone.z0 && p.z <= zone.z1)) {
        return { target: zone.target, label: zone.label, direction: zone.direction };
      }
    }
    return null;
  }

  /** 离屏拍摄指定室外地图的真实 3D WebGL 缩略实拍图（按季节缓存，不打扰主相机） */
  captureOutdoorSnapshot(mapId: OutdoorViewMode, forceRefresh = false): string {
    const season = this.builtSeason || "spring";
    const cacheKey = `${mapId}:${season}`;
    if (!forceRefresh) {
      const hit = this.snapshotCache.get(cacheKey);
      if (hit) return hit;
    }

    const W = 256;
    const H = 144;
    if (!this.snapshotRt) {
      this.snapshotRt = new THREE.WebGLRenderTarget(W, H, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      });
    }
    if (!this.snapshotCanvas) {
      this.snapshotCanvas = document.createElement("canvas");
      this.snapshotCanvas.width = W;
      this.snapshotCanvas.height = H;
    }

    // 备份当前全部可见性与场景状态
    const saved = {
      farm: this.farmRoot.visible,
      townZ: this.mapRoots.town.position.z,
      annex: this.annexRoot.visible,
      maps: Object.fromEntries(BLUEPRINT_MAP_IDS.map((id) => [id, this.mapRoots[id].visible])) as Record<BlueprintMapId, boolean>,
      interior: this.interiorRoot.visible,
      mine: this.mineScene.group.visible,
      chars: this.characters.group.visible,
      weather: this.weather.group.visible,
      sky: this.atmosphere.skyMesh.visible,
      fog: this.scene.fog,
      bg: this.scene.background,
      rt: this.renderer.getRenderTarget(),
    };

    try {
      this.mapRoots.town.position.z = 0;
      this.farmRoot.visible = mapId === "farm";
      this.annexRoot.visible = mapId === "north_annex";
      for (const id of BLUEPRINT_MAP_IDS) {
        this.mapRoots[id].visible = mapId === id;
      }
      this.interiorRoot.visible = false;
      this.mineScene.group.visible = false;
      this.characters.group.visible = false;
      this.weather.group.visible = false;
      this.atmosphere.skyMesh.visible = true;
      this.scene.fog = this.atmosphere.fog;
      this.scene.background = null;

      let cx = 25;
      let cz = 19;
      let span = 44;
      if (mapId === "north_annex") {
        cx = 20;
        cz = (26 - this.annexNorthShift) * 0.5;
        span = Math.max(38, 26 + this.annexNorthShift + 4);
      } else if (mapId !== "farm") {
        if (!this.mapHandles[mapId]) {
          this.rebuildBlueprintScene(mapId, season);
        }
        const bp = this.mapBlueprints[mapId];
        cx = bp.width * 0.5;
        cz = bp.height * 0.5;
        span = Math.max(bp.width * 0.88, bp.height * 1.15);
      }

      const cam = new THREE.PerspectiveCamera(38, W / H, 0.5, 260);
      cam.position.set(cx, span * 0.68, cz + span * 0.72);
      cam.lookAt(cx, 0.5, cz - 1.0);
      cam.updateProjectionMatrix();

      // 暂时用正午清朗光影拍预览图，避免夜晚黑屏看不清地貌
      const prevTime = this.displayTime;
      const prevPreset = this.lightingPreset;
      this.atmosphere.update(720, "noon", "sunny");
      this.renderer.setRenderTarget(this.snapshotRt);
      this.renderer.clear();
      this.renderer.render(this.scene, cam);
      this.atmosphere.update(prevTime, prevPreset, this.lastWeather);

      const pixels = new Uint8Array(W * H * 4);
      this.renderer.readRenderTargetPixels(this.snapshotRt, 0, 0, W, H, pixels);

      const ctx = this.snapshotCanvas.getContext("2d")!;
      const imgData = ctx.createImageData(W, H);
      const dst = imgData.data;
      // 线性→sRGB 查表 + 垂直翻转（WebGL 像素原点在左下角）
      const lut = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const lin = i / 255;
        const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
        lut[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
      }
      for (let y = 0; y < H; y++) {
        const srcRow = (H - 1 - y) * W * 4;
        const dstRow = y * W * 4;
        for (let x = 0; x < W * 4; x += 4) {
          dst[dstRow + x] = lut[pixels[srcRow + x]!]!;
          dst[dstRow + x + 1] = lut[pixels[srcRow + x + 1]!]!;
          dst[dstRow + x + 2] = lut[pixels[srcRow + x + 2]!]!;
          dst[dstRow + x + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const url = this.snapshotCanvas.toDataURL("image/jpeg", 0.86);
      this.snapshotCache.set(cacheKey, url);
      return url;
    } finally {
      this.renderer.setRenderTarget(saved.rt);
      this.farmRoot.visible = saved.farm;
      this.mapRoots.town.position.z = saved.townZ;
      this.annexRoot.visible = saved.annex;
      for (const id of BLUEPRINT_MAP_IDS) {
        this.mapRoots[id].visible = saved.maps[id];
      }
      this.interiorRoot.visible = saved.interior;
      this.mineScene.group.visible = saved.mine;
      this.characters.group.visible = saved.chars;
      this.weather.group.visible = saved.weather;
      this.atmosphere.skyMesh.visible = saved.sky;
      this.scene.fog = saved.fog;
      this.scene.background = saved.bg;
    }
  }

  /** 离屏拍摄高分辨率 3D 实景 PNG（供后端缓存及 AI see(mode="3d") 使用） */
  captureScene3dPng(mapId: ViewMode, width = 768, height = 432): string | null {
    if (!this.scene3dRt || this.scene3dRt.width !== width || this.scene3dRt.height !== height) {
      this.scene3dRt?.dispose();
      this.scene3dRt = new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      });
    }
    if (!this.scene3dCanvas || this.scene3dCanvas.width !== width || this.scene3dCanvas.height !== height) {
      this.scene3dCanvas = document.createElement("canvas");
      this.scene3dCanvas.width = width;
      this.scene3dCanvas.height = height;
    }

    const indoor = isInteriorMapId(mapId);
    const isMine = mapId === "mine";
    if ((indoor || isMine) && this.viewMode !== mapId) {
      return null;
    }

    const saved = {
      farm: this.farmRoot.visible,
      townZ: this.mapRoots.town.position.z,
      annex: this.annexRoot.visible,
      maps: Object.fromEntries(BLUEPRINT_MAP_IDS.map((id) => [id, this.mapRoots[id].visible])) as Record<BlueprintMapId, boolean>,
      interior: this.interiorRoot.visible,
      mine: this.mineScene.group.visible,
      chars: this.characters.group.visible,
      weather: this.weather.group.visible,
      sky: this.atmosphere.skyMesh.visible,
      fog: this.scene.fog,
      bg: this.scene.background,
      rt: this.renderer.getRenderTarget(),
    };

    try {
      this.mapRoots.town.position.z = 0;
      let cam: THREE.Camera;
      if (indoor || isMine) {
        // Fit the projected room, independent of the spectator's pan, zoom and screen ratio.
        const bounds = indoor ? this.interiorHandles.get(mapId)?.bounds :
          new THREE.Box3(new THREE.Vector3(0,0,0), new THREE.Vector3(14,4,10));
        if (!bounds || bounds.isEmpty()) return null;
        const center = bounds.getCenter(new THREE.Vector3());
        const shot = new THREE.OrthographicCamera(-1,1,1,-1,0.1,200);
        shot.position.copy(center).add(new THREE.Vector3(0,54,56));
        shot.lookAt(center);
        shot.updateMatrixWorld();
        const size = bounds.clone().applyMatrix4(shot.matrixWorldInverse).getSize(new THREE.Vector3());
        const aspect = width/height;
        const half = Math.max(size.y,size.x/aspect)*0.53;
        shot.left = -half*aspect;
        shot.right = half*aspect;
        shot.top = half;
        shot.bottom = -half;
        shot.updateProjectionMatrix();
        cam = shot;
        this.renderer.setRenderTarget(this.scene3dRt);
        this.renderer.clear();
        this.renderer.render(this.scene, cam);
      } else {
        const season = this.builtSeason || "spring";
        if (mapId !== "farm" && mapId !== "north_annex") {
          const bp = this.mapBlueprints[mapId];
          if (!bp) return null;
          if (!this.mapHandles[mapId]) {
            this.rebuildBlueprintScene(mapId, season);
          }
        }
        this.farmRoot.visible = mapId === "farm";
        this.annexRoot.visible = mapId === "north_annex";
        for (const id of BLUEPRINT_MAP_IDS) {
          this.mapRoots[id].visible = mapId === id;
        }
        this.interiorRoot.visible = false;
        this.mineScene.group.visible = false;
        this.characters.group.visible = false;
        this.weather.group.visible = false;
        this.atmosphere.skyMesh.visible = true;
        this.scene.fog = this.atmosphere.fog;
        this.scene.background = null;

        let cx = 25;
        let cz = 19;
        let span = 44;
        if (mapId === "north_annex") {
          cx = 20;
          cz = (26 - this.annexNorthShift) * 0.5;
          span = Math.max(38, 26 + this.annexNorthShift + 4);
        } else if (mapId !== "farm") {
          const bp = this.mapBlueprints[mapId];
          cx = bp.width * 0.5;
          cz = bp.height * 0.5;
          span = Math.max(bp.width * 0.88, bp.height * 1.15);
        }

        const persp = new THREE.PerspectiveCamera(38, width / height, 0.5, 260);
        persp.position.set(cx, span * 0.68, cz + span * 0.72);
        persp.lookAt(cx, 0.5, cz - 1.0);
        persp.updateProjectionMatrix();
        cam = persp;

        const prevTime = this.displayTime;
        const prevPreset = this.lightingPreset;
        this.atmosphere.update(720, "noon", "sunny");
        this.renderer.setRenderTarget(this.scene3dRt);
        this.renderer.clear();
        this.renderer.render(this.scene, cam);
        this.atmosphere.update(prevTime, prevPreset, this.lastWeather);
      }

      const pixels = new Uint8Array(width * height * 4);
      this.renderer.readRenderTargetPixels(this.scene3dRt, 0, 0, width, height, pixels);

      const ctx = this.scene3dCanvas.getContext("2d");
      if (!ctx) return null;
      const imgData = ctx.createImageData(width, height);
      const dst = imgData.data;
      const lut = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const lin = i / 255;
        const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
        lut[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
      }
      for (let y = 0; y < height; y++) {
        const srcRow = (height - 1 - y) * width * 4;
        const dstRow = y * width * 4;
        for (let x = 0; x < width * 4; x += 4) {
          dst[dstRow + x] = lut[pixels[srcRow + x]!]!;
          dst[dstRow + x + 1] = lut[pixels[srcRow + x + 1]!]!;
          dst[dstRow + x + 2] = lut[pixels[srcRow + x + 2]!]!;
          dst[dstRow + x + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      return this.scene3dCanvas.toDataURL("image/png");
    } catch {
      return null;
    } finally {
      this.renderer.setRenderTarget(saved.rt);
      this.farmRoot.visible = saved.farm;
      this.mapRoots.town.position.z = saved.townZ;
      this.annexRoot.visible = saved.annex;
      for (const id of BLUEPRINT_MAP_IDS) {
        this.mapRoots[id].visible = saved.maps[id];
      }
      this.interiorRoot.visible = saved.interior;
      this.mineScene.group.visible = saved.mine;
      this.characters.group.visible = saved.chars;
      this.weather.group.visible = saved.weather;
      this.atmosphere.skyMesh.visible = saved.sky;
      this.scene.fog = saved.fog;
      this.scene.background = saved.bg;
    }
  }

  /** 60 FPS 主渲染步进 */
  render(dt: number, elapsedSec: number): void {
    this.cameraCtrl.update(dt);
    // Blend morning light back to the save's time during the push-in, without advancing its clock.
    const lightTime = this.viewMode === "farm"
      ? THREE.MathUtils.lerp(this.displayTime, 9 * 60, this.cameraCtrl.titleWeight)
      : this.displayTime;
    this.atmosphere.update(lightTime, this.lightingPreset, this.lastWeather);
    const viewMode = this.viewMode;
    if (viewMode === "mine") {
      this.mineScene.update(dt, elapsedSec);
      this.mineScene.frameBay(this.cameraCtrl.camera);
      this.scene.background=this.mineScene.getBackgroundColor();
    } else if (isInteriorMapId(viewMode)) {
      this.interiorHandles.get(this.viewMode)?.update?.(elapsedSec);
    } else {
      this.crops.update(dt, elapsedSec);
      this.annexCrops.update(dt, elapsedSec);
      if (viewMode === "north_annex") this.updateMill?.(elapsedSec);
      this.facilities.update(elapsedSec);
      this.livestockAuto.update(elapsedSec);
      this.worldDynamics.update(elapsedSec,this.atmosphere.nightGlow);
      this.fauna.get(viewMode)?.update(elapsedSec);
      this.pondModule?.update(elapsedSec);
      this.treeSystem?.update(elapsedSec);
      this.cliffModule?.update(elapsedSec);
      if (viewMode !== "farm" && viewMode !== "north_annex") {
        this.mapHandles[viewMode]?.update(elapsedSec);
      }
      const region = this.mapBlueprints[viewMode as BlueprintMapId];
      if(viewMode==="north_annex")this.weather.setPrecipitationBounds(40,26+this.annexNorthShift,this.annexNorthShift);
      else this.weather.setPrecipitationBounds(region?.width??this.farmWidth,region?.height??this.farmHeight);
      this.weather.update(dt, elapsedSec, this.lastWeather, this.atmosphere.nightGlow, this.lastSeason);
      if (this.viewMode === "farm") {
        if (this.cameraCtrl.showingValley) {
          for (const id of valleyMaps) this.mapHandles[id]?.update(elapsedSec);
        }
        this.shippingShowcase.update(elapsedSec);
      }
    }
    this.characters.update(dt, elapsedSec, this.displayTime, this.atmosphere.nightGlow);
    if (this.titleActive && this.hasTitleCast) {
      this.titleCast?.update(dt, elapsedSec, this.displayTime, this.atmosphere.nightGlow);
    }
    this.drawViewport();
  }

  private syncResources(mapId: "forest" | "mountain"): void {
    const handle = this.mapHandles[mapId];
    if (!handle) return;
    if (syncYields(handle.yields, mapId, this.resourceNodes)) {
      for (const key of this.snapshotCache.keys()) {
        if (key.startsWith(mapId + ":")) this.snapshotCache.delete(key);
      }
    }
  }

  private rebuildBlueprintScene(mapId: BlueprintMapId, season: string): void {
    const root = this.mapRoots[mapId];
    for(const old of [this.mapHandles[mapId]?.group,this.fauna.get(mapId)?.root]){
      old?.traverse(node=>{
        if(!(node instanceof THREE.Mesh))return;
        node.geometry.dispose();
        for(const material of [node.material].flat())material.dispose();
      });
    }
    this.clearGroup(root);
    const handle = buildTownFromBlueprint(this.mapBlueprints[mapId], season, this.atmosphere);
    this.mapHandles[mapId] = handle;
    if(mapId==="town"){
      this.deliveryParcel=handle.group.getObjectByName("shop_general:delivery");
      if(this.deliveryParcel) this.deliveryParcel.visible=!this.deliveryCollected;
    }
    if (mapId === "forest" || mapId === "mountain") this.syncResources(mapId);
    handle.setClock?.(this.displayTime);
    this.worldDynamics.bindProjects(mapId,handle.renovations,handle.pier);
    root.add(handle.group);
    if(mapId==="beach"||mapId==="mountain"){
      const animals=wildlife(mapId);
      this.fauna.set(mapId,animals);
      root.add(animals.root);
    }
    if (mapId === "town") root.add(this.worldDynamics.townGroup);
    else if (mapId === "beach") root.add(this.worldDynamics.beachGroup);
    else if (mapId === "lake") root.add(this.worldDynamics.lakeGroup);
    else if (mapId === "forest") root.add(this.worldDynamics.forestGroup);
    else if (mapId === "mountain") root.add(this.worldDynamics.mountainGroup);
  }

  private rebuildAnnexTerrain(season: string, northShift: number): void {
    this.clearGroup(this.annexTerrainRoot);
    this.annexTerrainRoot.add(buildNorthAnnexTerrain(season, northShift));
    const props = buildNorthAnnexProps(season, this.atmosphere, northShift);
    this.updateMill = props.updateMill;
    this.annexTerrainRoot.add(props);
  }

  private rebuildSeasonalWorld(snap: WorldRenderSnapshot): void {
    this.invalidateValley();
    this.farmWidth = snap.mapW;
    this.farmHeight = snap.mapH;
    this.builtSeason = snap.season;
    this.clearGroup(this.staticWorldRoot);
    this.clearGroup(this.buildingsRoot);
    this.clearGroup(this.annexBuildings);
    this.builtBuildingIds.clear();

    // 北方新田独立干净地形与动态外围景致（40×26 基准 + 随扩建自动向北推移）
    this.annexNorthShift = computeAnnexNorthShift(snap.plots);
    this.rebuildAnnexTerrain(snap.season, this.annexNorthShift);

    // 1. 农场草地与道路（北方新田解锁后自动铺出北山口土路）
    this.staticWorldRoot.add(
      buildFarmTerrain(snap.mapW, snap.mapH, [], snap.season, this.builtAnnexUnlocked),
    );

    // 2. 农场内池塘
    this.pondModule = buildFarmPond(snap.season);
    this.staticWorldRoot.add(this.pondModule.group);

    // 3. 农场内星露谷装饰道具（水井、稻草人、木栅栏、路灯、野花、各出口木拱门）
    this.staticWorldRoot.add(buildFarmProps(snap.season, this.atmosphere, this.builtAnnexUnlocked));

    // 4. 农场树木
    this.treeSystem = buildFarmTrees(snap.trees, snap.season);
    this.staticWorldRoot.add(this.treeSystem.group);

    // 5. 可拆分外围环境：北面岩壁瀑布（新田解锁后自动让出山口）+ 四周森林 + 层叠远山
    this.cliffModule = buildNorthCliffs(snap.mapW, snap.season, this.builtAnnexUnlocked);
    this.staticWorldRoot.add(this.cliffModule.group);
    this.staticWorldRoot.add(buildPerimeterForest(snap.mapW, snap.mapH, snap.season));
    this.staticWorldRoot.add(buildDistantMountains(snap.mapW, snap.season));

    // 若蓝图场景（城镇/海滩/湖区/森林/山区）已构建，换季时同步刷新季节配色
    for (const id of BLUEPRINT_MAP_IDS) {
      if (this.mapHandles[id]) {
        this.rebuildBlueprintScene(id, snap.season);
      }
    }
  }

  private syncBuildings(buildings: BuildingSpec[], season: string): void {
    const keyOf = (b: BuildingSpec) =>
      `${b.map??"farm"}:${b.id}@${b.x},${b.y}:${b.type}:L${b.level ?? 1}:R${(b.residents ?? []).map((r) => r.kind).join(",")}`;
    const desiredKeys = new Set(buildings.map(keyOf));
    // 若建筑升级或畜舍居民变动，先移除旧模型再重建
    for (const root of [this.buildingsRoot,this.annexBuildings]) for (const child of [...root.children]) {
      const buildKey = String(child.userData.buildKey ?? "");
      if (buildKey && !desiredKeys.has(buildKey)) {
        root.remove(child);
        this.builtBuildingIds.delete(buildKey);
      }
    }
    for (const b of buildings) {
      const key = keyOf(b);
      if (this.builtBuildingIds.has(key)) continue;
      const inst = createBuilding(b, { atmosphere: this.atmosphere, season });
      if (!inst) continue;
      inst.group.userData.buildKey = key;
      (b.map==="north_annex"?this.annexBuildings:this.buildingsRoot).add(inst.group);
      this.builtBuildingIds.add(key);
      if (inst.chimneyPos) {
        this.weather.setChimneyOrigin(inst.chimneyPos);
      }
    }
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0]!;
      g.remove(child);
    }
  }

  private onResize(container: HTMLElement): void {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    this.cameraCtrl.resize();
  }
}

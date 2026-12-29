// ============================================================
// 统一数据驱动地图拼装器（Town / Beach / Lake / Forest / Mountain）
//
// 输入任意 TownBlueprint（含 id），自动拼成完整的 2.5D 精细体素场景：
// - town    ：北侧起伏石崖绿坡 + 四角有机森林团块 + 三向道路留口
// - beach   ：北侧海岸绿坡与稀疏树丛 + 南侧无限延展深蓝海面（绝不画树墙挡海）
// - lake    ：四周湖畔苔藓林地与有机森林环抱 + 东口留口通往农场
// - forest  ：四周茂密有机林海自然环抱 + 西口留出宽敞林间通道通往城镇
// - mountain：北侧与东西侧层叠高山岩壁与高地松林 + 南口留出山石通道
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";
import type { AtmosphereSystem } from "../../engine/lighting.ts";
import { appendPineTree, appendBroadleafTree } from "../props/trees.ts";
import { addFalls, buildWater } from "../environment/water.ts";
import { appendVerge } from "../environment/verge.ts";
import { dressWilds, forestTrail } from "../environment/wilds.ts";
import { addMeadowDetails } from "../props/understory.ts";
import { placeResources } from "../environment/resources.ts";
import { fountainSpray, paveStreet, plazaRose } from "./public-space.ts";
import { buildClockPlazaRenovationMesh, buildPierRenovationMesh, pierFrame } from "./renovations.ts";
import {
  appendTownTile,
  buildTownBuildingBlock,
  buildTownProps,
  type TownBlueprint,
  type GroundBlockType,
  type RoadBlockType,
} from "./blocks.ts";

export interface TownSceneHandle {
  yields: Map<string, THREE.Mesh>;
  renovations: THREE.Group[];
  pier?: ReturnType<typeof pierFrame>;
  group: THREE.Group;
  outerGround?: THREE.Mesh;
  center: { x: number; z: number };
  update(elapsedSec: number): void;
  setClock?: (minutes: number) => void;
}

function isRoadOrBridge(kind: GroundBlockType | RoadBlockType | undefined): boolean {
  return (
    kind === "road_stone" ||
    kind === "road_dirt" ||
    kind === "road_cobble" ||
    kind === "bridge_wood" ||
    kind === "bridge_stone" ||
    kind === "stairs_stone" ||
    kind === "pier_wood"
  );
}

/** 绘制低矮灌木丛与零星野花，柔化边缘草地过渡 */
function appendBushAndFlowers(
  vb: VoxelBuilder,
  x: number,
  y: number,
  z: number,
  rand: () => number,
  season: string,
): void {
  const pal = getSeasonPalette(season);
  const s = 0.65 + rand() * 0.45;
  vb.box(x, y + s * 0.42, z, s * 1.15, s * 0.78, s * 1.05, pick(pal.foliageDark, rand()));
  vb.box(x + 0.16, y + s * 0.68, z - 0.12, s * 0.8, s * 0.56, s * 0.8, pick(pal.foliageLight, rand()));
  if (season !== "winter" && rand() > 0.38) {
    const fl = pick([0xf28c9f, 0xf7d554, 0xfaf7f0, 0xb388eb], rand());
    vb.box(x - 0.25, y + s * 0.72, z + 0.22, 0.16, 0.16, 0.16, fl);
    vb.box(x + 0.30, y + s * 0.56, z + 0.26, 0.14, 0.14, 0.14, fl);
  }
}


export function buildTownFromBlueprint(
  bp: TownBlueprint,
  season: string,
  atmosphere: AtmosphereSystem,
): TownSceneHandle {
  const mapKind =
    bp.id === "beach"
      ? "beach"
      : bp.id === "lake"
        ? "lake"
        : bp.id === "forest"
          ? "forest"
          : bp.id === "mountain"
            ? "mountain"
            : "town";
  const group = new THREE.Group();
  group.name = `scene:map-${mapKind}`;

  const pal = getSeasonPalette(season);
  const terrainVb = new VoxelBuilder();

  // 用 Map 覆盖同一坐标格（后写覆盖先写，方便后端叠加道路/桥梁/码头/石台）
  const tileMap = new Map<string, GroundBlockType | RoadBlockType>();
  for (let y = 0; y < bp.height; y++) {
    for (let x = 0; x < bp.width; x++) {
      tileMap.set(`${x},${y}`, bp.defaultGround);
    }
  }
  for (const t of bp.tiles) {
    if (t.x >= 0 && t.x < bp.width && t.y >= 0 && t.y < bp.height) {
      tileMap.set(`${t.x},${t.y}`, t.kind);
    }
  }

  // 1. 外围底板与 14 格精细体素外延带（与地图内部地表完全同色同质感，消除硬边割裂）
  let outerGround: THREE.Mesh | undefined;
  const pad = 34;
  const outerRing = 14;
  const outerGroundKind: GroundBlockType =
    mapKind === "beach"
      ? "sand"
      : mapKind === "mountain"
        ? "rock_floor"
        : bp.defaultGround === "forest_floor"
          ? "forest_floor"
          : "grass";
  const outerGroundCol =
    outerGroundKind === "forest_floor"
      ? season === "winter"
        ? 0x7e968b
        : season === "autumn"
          ? 0x6e8549
          : 0x4c7c48
      : outerGroundKind === "rock_floor"
        ? season === "winter"
          ? 0x9aa4ae
          : 0x8e8a82
        : outerGroundKind === "sand"
          ? season === "winter"
            ? 0xd4ccb8
            : 0xe2c98e
          : pal.grass[2]!;

  // 底层托盘（低于最深水底 -0.92）
  // 标题中山区会升高，超出山脚的托盘必须与远景外圈一起隐藏。
  const apron = new VoxelBuilder();
  (mapKind === "mountain" ? apron : terrainVb).block(-pad, -1.65, -pad, bp.width + pad * 2, 0.55, bp.height + pad * 2, 0x184369, {
    skipBottom: true,
  });

  const cells: [number, number][] = [];

  // 收集四条边界上的水体与道路坐标，让外延带无缝续延河流与出口道路（全 5 张室外图通用）
  const isWaterTile = (k?: GroundBlockType | RoadBlockType) =>
    k === "water" || k === "shallow_water" || k === "deep_water";
  const northWaterXs = new Set<number>();
  const southWaterXs = new Set<number>();
  const westWaterYs = new Set<number>();
  const eastWaterYs = new Set<number>();
  const northRoadXs = new Map<number, GroundBlockType | RoadBlockType>();
  const southRoadXs = new Map<number, GroundBlockType | RoadBlockType>();
  const westRoadYs = new Map<number, GroundBlockType | RoadBlockType>();
  const eastRoadYs = new Map<number, GroundBlockType | RoadBlockType>();

  for (let x = 0; x < bp.width; x++) {
    const kn = tileMap.get(`${x},0`);
    if (isWaterTile(kn)) northWaterXs.add(x);
    else if (isRoadOrBridge(kn)) northRoadXs.set(x, kn!);
    const ks = tileMap.get(`${x},${bp.height - 1}`);
    if (isWaterTile(ks)) southWaterXs.add(x);
    else if (isRoadOrBridge(ks)) southRoadXs.set(x, ks!);
  }
  for (let y = 0; y < bp.height; y++) {
    const kw = tileMap.get(`0,${y}`);
    if (isWaterTile(kw)) westWaterYs.add(y);
    else if (isRoadOrBridge(kw)) westRoadYs.set(y, kw!);
    const ke = tileMap.get(`${bp.width - 1},${y}`);
    if (isWaterTile(ke)) eastWaterYs.add(y);
    else if (isRoadOrBridge(ke)) eastRoadYs.set(y, ke!);
  }

  const pickOuterRoadKind = (baseKind: GroundBlockType | RoadBlockType, dist: number): GroundBlockType | RoadBlockType =>
    dist <= 6 ? baseKind : "road_dirt";

  // 海滩左右边界实际海岸线起始行，让外延海岸无缝续接内区海岸
  const findEdgeShoreZ = (edgeX: number): number => {
    for (let y = 0; y < bp.height; y++) {
      const k = tileMap.get(`${edgeX},${y}`);
      if (k === "shallow_water" || k === "deep_water" || k === "water") return y;
    }
    return Math.max(8, Math.round(bp.height * 0.56));
  };
  const beachWestShoreZ = mapKind === "beach" ? findEdgeShoreZ(0) : 0;
  const beachEastShoreZ = mapKind === "beach" ? findEdgeShoreZ(bp.width - 1) : 0;

  if (mapKind === "beach") {
    const sandCol = outerGroundCol;
    const getOuterShoreZ = (x: number): number => {
      if (x < 0) {
        const dx = -x;
        return Math.max(4, Math.min(bp.height - 2, beachWestShoreZ + Math.round(Math.sin(dx * 0.42) * 1.4)));
      }
      const dx = x - (bp.width - 1);
      return Math.max(4, Math.min(bp.height - 2, beachEastShoreZ + Math.round(Math.sin(dx * 0.38 + 0.9) * 1.4)));
    };
    const westFarShoreZ = getOuterShoreZ(-outerRing);
    const eastFarShoreZ = getOuterShoreZ(bp.width + outerRing - 1);
    // Use the same shoreline as the sand apron for the far ocean.
    for(let x=-pad;x<bp.width+pad;x++){
      const start=x < -outerRing ? westFarShoreZ : x>=bp.width+outerRing ? eastFarShoreZ : bp.height+outerRing;
      for(let z=start;z<bp.height+pad+16;z++)cells.push([x,z]);
    }

    // 1a. 近景 14 格完整体素外延（北/西/东全部用同款 sand 地砖，东西岸线平滑延展浅滩+深海）
    for (let y = -outerRing; y < bp.height + outerRing; y++) {
      for (let x = -outerRing; x < bp.width + outerRing; x++) {
        if (x >= 0 && x < bp.width && y >= 0 && y < bp.height) continue;
        if (y < 0) {
          const nRoad = northRoadXs.get(x);
          if (nRoad) {
            appendTownTile(terrainVb, x, y, pickOuterRoadKind(nRoad, -y), season);
          } else {
            appendTownTile(terrainVb, x, y, "sand", season);
          }
        } else if (y >= bp.height) {
          appendTownTile(terrainVb, x, y, "deep_water", season);
          cells.push([x, y]);
        } else {
          const sz = getOuterShoreZ(x);
          if (y < sz) {
            appendTownTile(terrainVb, x, y, "sand", season);
          } else if (y < sz + 2) {
            appendTownTile(terrainVb, x, y, "shallow_water", season);
            cells.push([x, y]);
          } else {
            appendTownTile(terrainVb, x, y, "deep_water", season);
            cells.push([x, y]);
          }
        }
      }
    }

    // 1b. 远景外圈轻量底板（与近景 14 格严格不重叠，避免共面闪烁）
    terrainVb.block(-pad, -0.06, -pad, bp.width + pad * 2, 0.08, pad - outerRing, sandCol, { topOnly: true });
    terrainVb.block(-pad, -0.06, -outerRing, pad - outerRing, 0.08, outerRing + westFarShoreZ, sandCol, { topOnly: true });
    terrainVb.block(bp.width + outerRing, -0.06, -outerRing, pad - outerRing, 0.08, outerRing + eastFarShoreZ, sandCol, { topOnly: true });

    terrainVb.block(-pad, -0.92, westFarShoreZ, pad - outerRing, 0.2, bp.height + pad - westFarShoreZ, 0x1b4c78, { skipBottom: true });
    terrainVb.block(bp.width + outerRing, -0.92, eastFarShoreZ, pad - outerRing, 0.2, bp.height + pad - eastFarShoreZ, 0x1b4c78, { skipBottom: true });
    terrainVb.block(-outerRing, -0.92, bp.height + outerRing, bp.width + outerRing * 2, 0.2, pad - outerRing, 0x1b4c78, { skipBottom: true });
  } else {
    // 1a. 近景 12 格完整体素地砖外延（同时无缝延续四边河流与出口道路，消除边界硬截断）
    const landRing = 12;
    const mountainGrassLine = (mx: number): number =>
      (mx <= 28 ? 30.0 : 31.6) + Math.sin(mx * 0.24) * 1.1 + Math.cos(mx * 0.43) * 0.6;
    const resolveMountainNaturalGround = (mx: number, my: number): GroundBlockType | RoadBlockType => {
      const jitter = (((Math.sin(mx * 12.9898 + my * 78.233) * 43758.5453) % 1) + 1) % 1;
      const gLine = mountainGrassLine(mx) + (jitter - 0.5) * 1.1;
      if (my >= gLine) return "grass";
      const dLine = gLine - 3.6 + Math.sin(mx * 0.31 + 1.4) * 0.9 + (jitter - 0.5) * 0.9;
      if (my >= dLine) return "road_dirt";
      return "rock_floor";
    };
    for (let y = -landRing; y < bp.height + landRing; y++) {
      for (let x = -landRing; x < bp.width + landRing; x++) {
        if (x >= 0 && x < bp.width && y >= 0 && y < bp.height) continue;
        // 河流无缝外延
        if (
          (y < 0 && x >= 0 && x < bp.width && northWaterXs.has(x)) ||
          (y >= bp.height && x >= 0 && x < bp.width && southWaterXs.has(x)) ||
          (x < 0 && y >= 0 && y < bp.height && westWaterYs.has(y)) ||
          (x >= bp.width && y >= 0 && y < bp.height && eastWaterYs.has(y))
        ) {
          appendTownTile(terrainVb, x, y, "water", season);
          cells.push([x, y]);
          continue;
        }
        // 出口道路无缝外延（前 6 格保持原路面，7–12 格柔和过渡为乡间土路）
        if (y < 0 && northRoadXs.has(x)) {
          appendTownTile(terrainVb, x, y, pickOuterRoadKind(northRoadXs.get(x)!, -y), season);
          continue;
        }
        if (y >= bp.height && southRoadXs.has(x)) {
          appendTownTile(terrainVb, x, y, pickOuterRoadKind(southRoadXs.get(x)!, y - (bp.height - 1)), season);
          continue;
        }
        if (x < 0 && westRoadYs.has(y)) {
          appendTownTile(terrainVb, x, y, pickOuterRoadKind(westRoadYs.get(y)!, -x), season);
          continue;
        }
        if (x >= bp.width && eastRoadYs.has(y)) {
          appendTownTile(terrainVb, x, y, pickOuterRoadKind(eastRoadYs.get(y)!, x - (bp.width - 1)), season);
          continue;
        }
        const outerKind =
          mapKind === "mountain" ? resolveMountainNaturalGround(x, y) : outerGroundKind;
        appendTownTile(terrainVb, x, y, outerKind, season);
      }
    }

    // 1b. 远景外圈轻量底板（仅覆盖 12..pad 远端，与内区地砖零重叠；山区南侧远景无缝衔接湖区草地）
    const southOuterCol = mapKind === "mountain" ? pal.grass[2]! : outerGroundCol;
    apron.block(-pad, -0.06, -pad, bp.width + pad * 2, 0.08, pad - landRing, outerGroundCol, { topOnly: true });
    apron.block(-pad, -0.06, bp.height + landRing, bp.width + pad * 2, 0.08, pad - landRing, southOuterCol, { topOnly: true });
    apron.block(-pad, -0.06, -landRing, pad - landRing, 0.08, bp.height + landRing * 2, outerGroundCol, { topOnly: true });
    apron.block(bp.width + landRing, -0.06, -landRing, pad - landRing, 0.08, bp.height + landRing * 2, outerGroundCol, { topOnly: true });
    outerGround = apron.toMesh({ castShadow: false, roughness: 0.92 });
    group.add(outerGround);
  }

  // 2. 拼装地面与道路，桥梁、码头下保留连续水面
  const ground=(x:number,z:number)=>tileMap.get(x+","+z);
  const mountainInnerGrassLine = (mx: number): number =>
    (mx <= 28 ? 30.0 : 31.6) + Math.sin(mx * 0.24) * 1.1 + Math.cos(mx * 0.43) * 0.6;
  for (let y = 0; y < bp.height; y++) {
    for (let x = 0; x < bp.width; x++) {
      const rawKind = tileMap.get(`${x},${y}`) ?? bp.defaultGround;
      let kind: GroundBlockType | RoadBlockType =
        mapKind === "beach" && rawKind === "grass" ? "sand" : rawKind;
      // 山区南缘自然过渡：草地（接湖区）→ 暖黄山土带 → 山区岩石地，消除生硬矩形绿块与岩上长树感
      if (mapKind === "mountain" && (rawKind === "rock_floor" || rawKind === "grass")) {
        const jitter = (((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) + 1) % 1;
        const gLine = mountainInnerGrassLine(x) + (jitter - 0.5) * 1.1;
        const dLine = gLine - 3.6 + Math.sin(x * 0.31 + 1.4) * 0.9 + (jitter - 0.5) * 0.9;
        if (y >= gLine) kind = "grass";
        else if (y >= dLine) kind = "road_dirt";
        else kind = "rock_floor";
      }
      if(mapKind==="town" && kind==="grass"){
        const roadside=[ground(x-1,y),ground(x+1,y),ground(x,y-1),ground(x,y+1)]
          .some(k=>k==="road_cobble"||k==="road_stone");
        const hash=(x*151+y*71+x*y*11)%31;
        if(roadside && hash<12){
          for(let i=0;i<4;i++){
            const u=x+.23+i*.17,t=y+.3+((i*3+hash)%5)*.107;
            terrainVb.box(u,.1,t,.2,.16,.18,season==="winter"?0xe1edf2:season==="autumn"?0xab7943:0x66934a);
            if(i%2 && season!=="winter")terrainVb.box(u,.22,t,.13,.103,.14,hash%2?0xffbc57:0xf4ead2);
          }
        }
      }
      if(mapKind==="forest" && kind==="road_dirt"  && forestTrail(terrainVb,x,y,ground,season))continue;
      if (mapKind !== "town" || !paveStreet(terrainVb, x, y, kind, ground)) {
        appendTownTile(terrainVb, x, y, kind, season, ground);
      }
      if (isWaterTile(kind)||kind==="pier_wood"||kind==="bridge_wood"||kind==="bridge_stone") {
        cells.push([x,y]);
      } else if (kind==="road_dirt"||kind==="road_stone"||kind==="road_cobble"||kind==="plaza") {
        appendVerge(terrainVb,x,y,season,kind==="road_dirt"?(mapKind==="beach"?"sand":"path"):"paving",(u,v)=>{
          const next=tileMap.get(u+","+v);
          return next==="grass"||next==="forest_floor"||next==="sand";
        });
      }
    }
  }
  const fountain = mapKind === "town" && (bp.props.find(p => p.id === "plaza_fountain") ?? bp.props.find(p => p.type === "fountain"));
  if (fountain) plazaRose(terrainVb, fountain, ground);
  const water=cells.length?buildWater(cells,mapKind,season,terrainVb):undefined;
  if(water)group.add(water.mesh);
  group.add(terrainVb.toMesh({ castShadow: false, receiveShadow: true, roughness: 0.92 }));
  addMeadowDetails(group,terrainVb);

  // 4. 拼装所有建筑积木并收集动画更新器（水车磨坊 / 灯塔探照光）
  const buildingUpdaters: Array<(elapsedSec: number) => void> = [];
  let setClock: TownSceneHandle["setClock"];
  const renovations:THREE.Group[]=[];
  for (const b of bp.buildings) {
    const built = buildTownBuildingBlock(b, season, atmosphere);
    if (built.setClock) setClock = built.setClock;
    if(built.renovation)renovations.push(built.renovation);
    if(b.id==="shop_clinic"){
      built.group.userData.replacedBy="hospital";
      renovations.push(built.group);
    }
    group.add(built.group);
    if (built.update) {
      buildingUpdaters.push(built.update);
    }
  }

  // 5. 拼装所有自然与欧式小品积木
  const envVb = new VoxelBuilder();
  const dressed = dressWilds(envVb, bp, ground, season);
  const { props, yields } = placeResources(envVb, dressed, bp.resourceNodes, season);
  for (const mesh of yields.values()) group.add(mesh);
  group.add(buildTownProps(props, season, atmosphere, ground));
  const pier=mapKind==="beach"?pierFrame(bp):undefined;
  if(pier){
    const berth=buildPierRenovationMesh(atmosphere,pier.half);
    berth.position.set(pier.x,0,pier.end);
    berth.visible=false;
    group.add(berth);
    renovations.push(berth);
  }
  if (fountain) {
    const spray = fountainSpray(fountain.x + 1.5, fountain.y + 1.5);
    group.add(spray);
    buildingUpdaters.push(t => { spray.position.y = .075 * Math.sin(t * 5); });
    const plaza=buildClockPlazaRenovationMesh(atmosphere);
    plaza.position.set(fountain.x+1.5,0,fountain.y+1.5);
    plaza.visible=false;
    group.add(plaza);
    renovations.push(plaza);
  }

  // 6. 差异化外围自然收边（自动避开全部道路出口）
  const rand = seededRand(4242 ^ bp.width * 31 ^ bp.height * 17 ^ mapKind.length * 97);

  const isNearNorthExit = (x: number): boolean => {
    if (bp.exits?.north && Math.abs(x - bp.exits.north.x) <= 5.0) return true;
    const xi = Math.max(0, Math.min(bp.width - 1, Math.round(x)));
    for (let dx = -2; dx <= 2; dx++) {
      if (isRoadOrBridge(tileMap.get(`${xi + dx},0`))) return true;
    }
    return false;
  };
  const isNearSouthExit = (x: number): boolean => {
    if (bp.exits?.south && Math.abs(x - bp.exits.south.x) <= 5.0) return true;
    const xi = Math.max(0, Math.min(bp.width - 1, Math.round(x)));
    const lastY = bp.height - 1;
    for (let dx = -2; dx <= 2; dx++) {
      if (isRoadOrBridge(tileMap.get(`${xi + dx},${lastY}`))) return true;
    }
    return false;
  };
  const isNearWestExit = (z: number): boolean => {
    if (bp.exits?.west && Math.abs(z - bp.exits.west.y) <= 5.0) return true;
    const zi = Math.max(0, Math.min(bp.height - 1, Math.round(z)));
    for (let dz = -2; dz <= 2; dz++) {
      if (isRoadOrBridge(tileMap.get(`0,${zi + dz}`))) return true;
    }
    return false;
  };
  const isNearEastExit = (z: number): boolean => {
    if (bp.exits?.east && Math.abs(z - bp.exits.east.y) <= 5.0) return true;
    const zi = Math.max(0, Math.min(bp.height - 1, Math.round(z)));
    const lastX = bp.width - 1;
    for (let dz = -2; dz <= 2; dz++) {
      if (isRoadOrBridge(tileMap.get(`${lastX},${zi + dz}`))) return true;
    }
    return false;
  };

  const isSafeInnerLand = (tx: number, tz: number): boolean => {
    const gx = Math.floor(tx);
    const gz = Math.floor(tz);
    if (gx < 0 || gx >= bp.width || gz < 0 || gz >= bp.height) return false;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const k = tileMap.get(`${gx + dx},${gz + dz}`);
        if (k && k !== "grass" && k !== "forest_floor") return false;
      }
    }
    for (const b of bp.buildings) {
      if (tx >= b.x - 1.8 && tx <= b.x + b.w + 1.8 && tz >= b.y - 1.8 && tz <= b.y + b.h + 1.8) {
        return false;
      }
    }
    for (const p of bp.props) {
      if (Math.hypot(tx - p.x, tz - p.y) < 2.6) return false;
    }
    return true;
  };

  const spawnTreeCluster = (cx: number, cz: number, count: number, radius: number, preferPine: boolean) => {
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * radius;
      const tx = cx + Math.cos(ang) * dist;
      const tz = cz + Math.sin(ang) * dist;
      if (tx < 2 && (isNearWestExit(tz) || westWaterYs.has(Math.round(tz)))) continue;
      if (tx > bp.width - 2 && (isNearEastExit(tz) || eastWaterYs.has(Math.round(tz)))) continue;
      if (tz > bp.height - 2 && (isNearSouthExit(tx) || southWaterXs.has(Math.round(tx)))) continue;
      if (tz < 2 && (isNearNorthExit(tx) || northWaterXs.has(Math.round(tx)))) continue;
      if (tx >= 0 && tx < bp.width && tz >= 0 && tz < bp.height && !isSafeInnerLand(tx, tz)) {
        continue;
      }
      const scale = 0.78 + rand() * 0.55;
      const usePine = preferPine ? rand() > 0.32 : rand() > 0.65;
      if (usePine) {
        appendPineTree(envVb, tx, 0, tz, scale, rand, season);
      } else {
        appendBroadleafTree(envVb, tx, 0, tz, scale, rand, season);
      }
      if (rand() > 0.45) {
        appendBushAndFlowers(envVb, tx + (rand() - 0.5) * 2.2, 0, tz + (rand() - 0.5) * 2.2, rand, season);
      }
    }
  };

  if (mapKind === "beach") {
    // 海滩区：北侧暖沙丘与海岩坡，不再铺绿草皮硬接沙滩；严守西北/东北北口通畅，南侧完全留给大海
    const duneSand = season === "winter" ? [0xd4ccb8, 0xc7bfa9] : [0xe6d098, 0xdac286, 0xebd8a4];
    for (let x = -10; x < bp.width + 10; x += 4.5) {
      if (isNearNorthExit(x + 2.0)) continue;
      const ridgeW = 4.6 + rand() * 1.4;
      const h1 = 0.95 + Math.sin(x * 0.16) * 0.35 + rand() * 0.45;
      const zFront = -2.4 - rand() * 1.6;
      envVb.block(x, 0, zFront - 4.2, ridgeW, h1, 4.4, pick([0xb5a68e, 0xa3957f], rand()), { skipBottom: true });
      envVb.block(x - 0.1, h1, zFront - 4.3, ridgeW + 0.2, 0.24, 4.6, pick(duneSand, rand()), { skipBottom: true });
      if (rand() > 0.45) {
        appendPineTree(envVb, x + ridgeW * 0.45, h1 + 0.18, zFront - 2.2, 0.80 + rand() * 0.32, rand, season);
      }
    }
    spawnTreeCluster(-2.5, -1.5, 5, 6.0, true);
    spawnTreeCluster(bp.width + 2.5, -1.5, 5, 6.0, true);
  } else if (mapKind === "lake") {
    // 湖区：四周柔和湖畔森林环抱，严格保留东口（农场）与北口（山区）通道，并在北口布置山口牌坊与碎石坡
    spawnTreeCluster(0.5, 0.5, 9, 6.8, true);
    spawnTreeCluster(bp.width - 0.5, 0.5, 8, 6.4, true);
    spawnTreeCluster(0.5, bp.height - 0.5, 8, 6.5, false);
    spawnTreeCluster(bp.width - 0.5, bp.height - 0.5, 8, 6.4, false);
    for (let x = 5; x < bp.width - 5; x += 7.2) {
      if (!isNearNorthExit(x)) {
        spawnTreeCluster(x + (rand() - 0.5) * 2.5, -4.5 - rand() * 3.5, 3 + Math.floor(rand() * 3), 3.6, true);
      }
      if (!isNearSouthExit(x)) {
        spawnTreeCluster(x + (rand() - 0.5) * 2.5, bp.height + 4.5 + rand() * 3.2, 2 + Math.floor(rand() * 2), 3.2, false);
      }
    }
    for (let z = 5; z < bp.height - 5; z += 7.0) {
      if (!isNearWestExit(z)) {
        spawnTreeCluster(-4.5 - rand() * 3.5, z + (rand() - 0.5) * 2.5, 3 + Math.floor(rand() * 3), 3.5, true);
      }
      if (!isNearEastExit(z)) {
        spawnTreeCluster(bp.width + 4.5 + rand() * 3.5, z + (rand() - 0.5) * 2.5, 3 + Math.floor(rand() * 2), 3.4, false);
      }
    }
    // 湖区北口通往山区的山口木石牌坊、路标与渐起山脚岩块
    const nx = bp.exits?.north?.x ?? 22;
    envVb.block(nx - 0.85, 0, 0.6, 0.52, 0.65, 0.52, 0x7b766e, { skipBottom: true });
    envVb.block(nx + 2.35, 0, 0.6, 0.52, 0.65, 0.52, 0x7b766e, { skipBottom: true });
    envVb.block(nx - 0.72, 0.65, 0.72, 0.26, 2.05, 0.26, COMMON_COLORS.timberDark);
    envVb.block(nx + 2.48, 0.65, 0.72, 0.26, 2.05, 0.26, COMMON_COLORS.timberDark);
    envVb.block(nx - 1.05, 2.62, 0.58, 4.10, 0.28, 0.54, COMMON_COLORS.timberMid);
    envVb.block(nx - 0.75, 2.90, 0.64, 3.50, 0.16, 0.42, COMMON_COLORS.roofTrim);
    // 北口路标
    envVb.block(nx + 3.15, 0, 2.1, 0.20, 1.45, 0.20, COMMON_COLORS.timberDark, { skipBottom: true });
    envVb.block(nx + 2.95, 1.02, 2.04, 1.05, 0.34, 0.14, COMMON_COLORS.timberLight);
    // 牌坊两侧北山初起岩块（暗示往北即进入山区）
    for (const bx of [nx - 3.6, nx - 2.1, nx + 3.6, nx + 5.2]) {
      const bh = 0.85 + rand() * 1.1;
      envVb.block(bx, 0, -2.6 - rand() * 2.4, 1.6 + rand() * 0.8, bh, 1.8 + rand() * 0.8, 0x7a766f, { skipBottom: true });
    }
  } else if (mapKind === "forest") {
    // 森林：四周茂密有机林海自然环抱，严格保留西口宽敞林间通道通往城镇
    spawnTreeCluster(0.5, 1.0, 11, 7.6, true);
    spawnTreeCluster(bp.width - 0.5, 1.0, 11, 7.6, true);
    spawnTreeCluster(0.5, bp.height - 1.0, 10, 7.4, false);
    spawnTreeCluster(bp.width - 0.5, bp.height - 1.0, 10, 7.4, true);
    for (let x = 4; x < bp.width - 4; x += 6.2) {
      if (!isNearNorthExit(x)) {
        spawnTreeCluster(x + (rand() - 0.5) * 2.2, -4.8 - rand() * 4.5, 4 + Math.floor(rand() * 3), 4.0, true);
      }
      if (!isNearSouthExit(x)) {
        spawnTreeCluster(x + (rand() - 0.5) * 2.2, bp.height + 4.8 + rand() * 3.8, 3 + Math.floor(rand() * 2), 3.6, false);
      }
    }
    for (let z = 4; z < bp.height - 4; z += 6.2) {
      if (!isNearWestExit(z)) {
        spawnTreeCluster(-4.8 - rand() * 4.2, z + (rand() - 0.5) * 2.2, 4 + Math.floor(rand() * 3), 3.8, true);
      }
      if (!isNearEastExit(z)) {
        spawnTreeCluster(bp.width + 4.8 + rand() * 4.2, z + (rand() - 0.5) * 2.2, 4 + Math.floor(rand() * 3), 4.0, true);
      }
    }
  } else if (mapKind === "mountain") {
    // 山区大修：三阶错落高山峰峦 + 矿洞背靠陡峭花岗岩山体 + 西北高山瀑布深潭 + 东西天然错落峡谷坡与远山松林 + 南口山口牌坊
    const rockTones = [0x6e6a64, 0x7e7971, 0x5c5954, 0x8d887f, 0x64615c];
    const darkRock = [0x54514d, 0x4b4844, 0x605d57];
    const mossCap = season === "winter" ? 0xeef5fa : season === "autumn" ? 0x7d8c4d : 0x5d8a4b;
    const snowCap = 0xf2f6fa;
    const fallX = 8;

    // 1) 北侧三阶错落高山群峰（彻底消除齐平砖墙感，远峰带高山雪顶/灰岩峰冠）
    for (let x = -16; x < bp.width + 16; x += 2.8) {
      const rw = 3.1 + rand() * 1.4;
      const isWaterfall = x >= fallX - 1 && x <= fallX + 2.5;
      const nearMine = x >= 24 && x <= 37;
      const wave = Math.sin(x * 0.14) * 1.4 + Math.cos(x * 0.27) * 0.8;

      // 前阶岩坡（矿洞背后自动贴近 z=1..5 并加高，让矿洞自然嵌进山体）
      const zFront = nearMine ? 4.4 - rand() * 1.0 : isWaterfall ? -0.4 : -0.8 - Math.abs(wave) * 0.9 - rand() * 1.2;
      const h1 = nearMine
        ? 4.6 + Math.sin(x * 0.4) * 0.7 + rand() * 0.9
        : isWaterfall
          ? 4.8
          : 2.4 + Math.abs(wave) * 0.9 + rand() * 1.1;
      envVb.block(x, 0, zFront - 4.6, rw, h1, 4.8, pick(rockTones, rand()), { skipBottom: true });
      if (!isWaterfall) {
        envVb.block(x - 0.08, h1, zFront - 4.7, rw + 0.16, 0.24, 5.0, nearMine ? pick(rockTones, rand()) : mossCap, {
          skipBottom: true,
        });
      }
      // 崖脚散落乱石台，打破水平直缝
      if (!isWaterfall && !nearMine && rand() > 0.35) {
        const bh = 0.6 + rand() * 1.1;
        envVb.block(x + rand() * 0.8, 0, zFront - 0.1, 1.2 + rand() * 0.9, bh, 1.1 + rand() * 0.7, pick(darkRock, rand()), {
          skipBottom: true,
        });
      }

      // 中阶花岗岩山脊
      const h2 = h1 + 2.4 + Math.cos(x * 0.13) * 1.2 + rand() * 1.6;
      envVb.block(x - 0.3, 0, zFront - 10.6, rw + 0.7, h2, 6.6, pick(rockTones, rand()), { skipBottom: true });
      envVb.block(x - 0.4, h2, zFront - 10.7, rw + 0.9, 0.28, 6.8, h2 > 7.5 ? snowCap : mossCap, { skipBottom: true });

      // 远阶高耸雪顶主峰
      const h3 = h2 + 2.2 + Math.abs(Math.sin(x * 0.09 + 0.7)) * 3.4 + rand() * 1.5;
      envVb.block(x - 0.5, 0, zFront - 18.0, rw + 1.2, h3, 8.2, pick(darkRock, rand()), { skipBottom: true });
      envVb.block(x - 0.6, h3, zFront - 18.1, rw + 1.4, 0.42, 8.4, snowCap, { skipBottom: true });

      if (!isWaterfall && rand() > 0.32) {
        appendPineTree(envVb, x + rw * 0.45, h1 + 0.22, zFront - 2.2, 0.85 + rand() * 0.42, rand, season);
      }
      if (rand() > 0.28) {
        appendPineTree(envVb, x + rw * 0.5, h2 + 0.24, zFront - 7.4, 1.0 + rand() * 0.48, rand, season);
      }
    }

    // 矿洞两侧护肩岩柱（将矿洞自然收拢在山脚谷凹中）
    envVb.block(24.4, 0, 4.6, 2.7, 3.6, 4.4, 0x67635d, { skipBottom: true });
    envVb.block(25.0, 3.6, 4.2, 2.2, 1.5, 3.8, 0x7b766e);
    envVb.block(33.9, 0, 4.6, 2.8, 3.8, 4.4, 0x67635d, { skipBottom: true });
    envVb.block(33.8, 3.8, 4.2, 2.2, 1.4, 3.8, 0x7b766e);
    appendPineTree(envVb, 25.5, 5.1, 5.6, 1.05, rand, season);
    appendPineTree(envVb, 35.1, 5.2, 5.5, 0.98, rand, season);

    // 2) 西北高山飞瀑与碎石水潭
    buildingUpdaters.push(addFalls(group,fallX-.4,-.4,.32,4.82,season));
    envVb.block(fallX - 1.07, 0, -0.76, 4.14, 0.24, 2.16, 0x5c5954, { skipBottom: true });

    // 3) 东西两侧天然阶梯峡谷坡与外延层叠山体（彻底替代原直挺“拳击台”矮墙与大片裸灰外缘）
    for (let z = -4; z < bp.height + 10; z += 3.4) {
      const waveW = Math.sin(z * 0.19) * 2.2 + Math.cos(z * 0.35) * 0.9;
      const waveE = Math.cos(z * 0.17 + 0.6) * 2.2 + Math.sin(z * 0.31) * 0.9;

      // 西侧内阶岩台 + 外阶高山脊
      const wInnerH = 1.6 + Math.abs(waveW) * 0.65 + rand() * 1.1;
      const wInnerX = -4.2 - Math.abs(waveW) * 0.8;
      envVb.block(wInnerX, 0, z, 4.8 + rand() * 1.2, wInnerH, 3.8, pick(rockTones, rand()), { skipBottom: true });
      envVb.block(wInnerX - 0.1, wInnerH, z - 0.08, 5.0 + rand() * 1.2, 0.22, 4.0, mossCap, { skipBottom: true });
      if (rand() > 0.35) {
        envVb.block(wInnerX + 4.4, 0, z + 0.6, 1.2 + rand() * 0.9, 0.65 + rand() * 0.85, 1.4, pick(darkRock, rand()), {
          skipBottom: true,
        });
      }
      const wOuterH = wInnerH + 2.4 + rand() * 2.2;
      envVb.block(wInnerX - 9.5, 0, z - 0.4, 10.2, wOuterH, 4.4, pick(darkRock, rand()), { skipBottom: true });
      envVb.block(wInnerX - 9.6, wOuterH, z - 0.5, 10.4, 0.30, 4.6, wOuterH > 6.6 ? snowCap : mossCap, {
        skipBottom: true,
      });
      if (rand() > 0.28) {
        appendPineTree(envVb, wInnerX + 2.0, wInnerH + 0.2, z + 1.6, 0.92 + rand() * 0.45, rand, season);
      }
      if (rand() > 0.32) {
        appendPineTree(envVb, wInnerX - 4.2, wOuterH + 0.24, z + 1.8, 1.1 + rand() * 0.5, rand, season);
      }

      // 东侧内阶岩台 + 外阶高山脊
      const eInnerH = 1.6 + Math.abs(waveE) * 0.65 + rand() * 1.1;
      const eInnerX = bp.width - 0.4 + Math.abs(waveE) * 0.8;
      envVb.block(eInnerX, 0, z, 4.8 + rand() * 1.2, eInnerH, 3.8, pick(rockTones, rand()), { skipBottom: true });
      envVb.block(eInnerX - 0.1, eInnerH, z - 0.08, 5.0 + rand() * 1.2, 0.22, 4.0, mossCap, { skipBottom: true });
      if (rand() > 0.35) {
        envVb.block(eInnerX - 1.1, 0, z + 0.7, 1.2 + rand() * 0.9, 0.65 + rand() * 0.85, 1.4, pick(darkRock, rand()), {
          skipBottom: true,
        });
      }
      const eOuterH = eInnerH + 2.4 + rand() * 2.2;
      envVb.block(eInnerX + 4.2, 0, z - 0.4, 10.2, eOuterH, 4.4, pick(darkRock, rand()), { skipBottom: true });
      envVb.block(eInnerX + 4.1, eOuterH, z - 0.5, 10.4, 0.30, 4.6, eOuterH > 6.6 ? snowCap : mossCap, {
        skipBottom: true,
      });
      if (rand() > 0.28) {
        appendPineTree(envVb, eInnerX + 2.2, eInnerH + 0.2, z + 1.6, 0.92 + rand() * 0.45, rand, season);
      }
      if (rand() > 0.32) {
        appendPineTree(envVb, eInnerX + 8.5, eOuterH + 0.24, z + 1.8, 1.1 + rand() * 0.5, rand, season);
      }
    }

    // 4) 南侧通往湖区的山口木石牌坊、路标与松林碎石
    const sx = bp.exits?.south?.x ?? 18;
    envVb.block(sx - 1.3, 0, bp.height - 1.6, 0.56, 0.72, 0.56, 0x67635d, { skipBottom: true });
    envVb.block(sx + 1.7, 0, bp.height - 1.6, 0.56, 0.72, 0.56, 0x67635d, { skipBottom: true });
    envVb.block(sx - 1.15, 0.72, bp.height - 1.45, 0.26, 2.05, 0.26, COMMON_COLORS.timberDark);
    envVb.block(sx + 1.85, 0.72, bp.height - 1.45, 0.26, 2.05, 0.26, COMMON_COLORS.timberDark);
    envVb.block(sx - 1.45, 2.70, bp.height - 1.58, 3.85, 0.28, 0.52, COMMON_COLORS.timberMid);
    envVb.block(sx - 1.15, 2.98, bp.height - 1.52, 3.25, 0.16, 0.40, COMMON_COLORS.roofTrim);
    envVb.block(sx + 2.6, 0, bp.height - 3.2, 0.20, 1.45, 0.20, COMMON_COLORS.timberDark, { skipBottom: true });
    envVb.block(sx + 2.4, 1.02, bp.height - 3.26, 1.05, 0.34, 0.14, COMMON_COLORS.timberLight);

    for (let x = 2; x < bp.width - 2; x += 6.4) {
      if (isNearSouthExit(x)) continue;
      spawnTreeCluster(x + (rand() - 0.5) * 2.4, bp.height + 4.2 + rand() * 3.8, 3 + Math.floor(rand() * 2), 3.6, true);
      if (rand() > 0.4) {
        envVb.block(x + rand() * 1.4, 0, bp.height + 1.4 + rand() * 1.8, 1.3, 0.75 + rand() * 0.7, 1.2, pick(rockTones, rand()), {
          skipBottom: true,
        });
      }
    }

    // 5) 内部安全点缀：矿道沿途木灯柱 + 山谷松树簇与苔藓巨石（避开道路、矿点与建筑）
    const isSafeMountainSpot = (tx: number, tz: number): boolean => {
      const gx = Math.floor(tx);
      const gz = Math.floor(tz);
      if (gx < 2 || gx >= bp.width - 2 || gz < 5 || gz >= bp.height - 2) return false;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const k = tileMap.get(`${gx + dx},${gz + dz}`);
          if (k === "road_stone" || k === "road_dirt" || k === "cliff_ledge") return false;
        }
      }
      for (const b of bp.buildings) {
        if (tx >= b.x - 2.2 && tx <= b.x + b.w + 2.2 && tz >= b.y - 2.2 && tz <= b.y + b.h + 2.2) return false;
      }
      for (const p of bp.props) {
        if (Math.hypot(tx - p.x, tz - p.y) < 2.8) return false;
      }
      return true;
    };
    // 岩石区只摆苔藓巨石，松树只种在南侧草地过渡带上（避免光秃岩石直接长树）
    const decorSpots: Array<[number, number, "pine" | "boulder"]> = [
      [5.5, 9.5, "boulder"],
      [4.5, 13.5, "boulder"],
      [13.5, 8.5, "boulder"],
      [42.5, 7.5, "boulder"],
      [43.5, 18.5, "boulder"],
      [41.5, 34.0, "pine"],
      [35.5, 34.0, "pine"],
      [33.5, 30.5, "boulder"],
      [25.5, 21.5, "boulder"],
      [29.5, 20.5, "boulder"],
    ];
    for (const [dx, dz, kind] of decorSpots) {
      if (!isSafeMountainSpot(dx, dz)) continue;
      if (kind === "pine") {
        appendPineTree(envVb, dx, 0, dz, 0.88 + rand() * 0.35, rand, season);
      } else {
        envVb.block(dx - 0.6, 0, dz - 0.5, 1.35, 0.82, 1.15, pick(rockTones, rand()), { skipBottom: true });
        envVb.block(dx - 0.3, 0.82, dz - 0.3, 0.85, 0.42, 0.75, pick(darkRock, rand()));
        envVb.block(dx - 0.25, 1.22, dz - 0.25, 0.72, 0.14, 0.64, mossCap);
      }
    }
  } else {
    // 城镇：北侧柔和石崖绿坡 + 北端河口石拱涵洞 + 四角有机树林团块 + 东西起伏林带 + 灌木野花
    const rockTones = [0x8c877d, 0x7c776e, 0x999388];
    const northRiverList = [...northWaterXs].sort((a, b) => a - b);
    const northRiverMin = northRiverList.length ? northRiverList[0]! : -999;
    const northRiverMax = northRiverList.length ? northRiverList[northRiverList.length - 1]! : -999;
    if (northRiverList.length > 0) {
      // 北侧石崖河口处架设石拱涵洞，让河水自然从北山流出
      const archX = northRiverMin - 0.8;
      const archW = northRiverMax - northRiverMin + 2.6;
      envVb.block(archX, 0, -4.6, 0.85, 2.0, 2.2, 0x7a756c, { skipBottom: true });
      envVb.block(archX + archW - 0.85, 0, -4.6, 0.85, 2.0, 2.2, 0x7a756c, { skipBottom: true });
      envVb.block(archX - 0.15, 1.85, -4.7, archW + 0.3, 0.55, 2.4, 0x8e8980);
      envVb.block(archX - 0.2, 2.40, -4.8, archW + 0.4, 0.24, 2.6, pick(pal.grass, rand()));
    }
    for (let x = -12; x < bp.width + 12; x += 3.2) {
      if (isNearNorthExit(x + 1.6)) continue;
      if (northRiverList.length > 0 && x + 3.0 >= northRiverMin - 0.6 && x <= northRiverMax + 1.4) continue;
      const ridgeW = 3.5 + rand() * 1.4;
      const h1 = 1.45 + Math.sin(x * 0.14) * 0.45 + rand() * 0.65;
      const h2 = h1 + 1.15 + Math.cos(x * 0.11) * 0.55 + rand() * 0.8;
      const zFront = -3.4 - Math.abs(Math.sin(x * 0.17)) * 2.2 - rand() * 1.2;
      envVb.block(x, 0, zFront - 3.6, ridgeW, h1, 3.8, pick(rockTones, rand()), { skipBottom: true });
      envVb.block(x - 0.1, h1, zFront - 3.7, ridgeW + 0.2, 0.24, 4.0, pick(pal.grass, rand()), { skipBottom: true });
      envVb.block(x - 0.3, 0, zFront - 9.2, ridgeW + 0.6, h2, 6.2, pick(rockTones, rand()), { skipBottom: true });
      envVb.block(x - 0.4, h2, zFront - 9.3, ridgeW + 0.8, 0.28, 6.4, pick(pal.grass, rand()), { skipBottom: true });
      if (rand() > 0.25) {
        appendPineTree(envVb, x + ridgeW * 0.45, h2 + 0.2, zFront - 6.0 - rand() * 2.2, 0.95 + rand() * 0.45, rand, season);
      }
      if (rand() > 0.55) {
        appendBroadleafTree(envVb, x + ridgeW * 0.5, h1 + 0.18, zFront - 1.6, 0.78 + rand() * 0.3, rand, season);
      }
    }

    spawnTreeCluster(1.5, 2.0, 9, 7.5, true);
    spawnTreeCluster(bp.width - 1.5, 2.0, 9, 7.5, true);
    spawnTreeCluster(1.5, bp.height - 1.5, 8, 7.2, false);
    spawnTreeCluster(bp.width - 1.5, bp.height - 1.5, 8, 7.2, false);

    for (let z = 6; z < bp.height - 6; z += 7.5) {
      const jitterZ = z + (rand() - 0.5) * 2.8;
      if (!isNearWestExit(jitterZ)) {
        spawnTreeCluster(-4.8 - rand() * 4.5, jitterZ, 3 + Math.floor(rand() * 3), 3.6, false);
      }
      if (!isNearEastExit(jitterZ)) {
        spawnTreeCluster(bp.width + 4.8 + rand() * 4.5, jitterZ, 3 + Math.floor(rand() * 3), 3.6, true);
      }
    }
    for (let x = 6; x < bp.width - 6; x += 8.5) {
      const jitterX = x + (rand() - 0.5) * 3.2;
      if (isNearSouthExit(jitterX)) continue;
      spawnTreeCluster(jitterX, bp.height + 5.2 + rand() * 3.8, 2 + Math.floor(rand() * 2), 3.2, false);
      appendBushAndFlowers(envVb, jitterX + (rand() - 0.5) * 2.4, 0, bp.height + 1.8 + rand() * 1.6, rand, season);
    }
    for (let i = 0; i < 18; i++) {
      const rx = 2 + rand() * (bp.width - 4);
      const rz = 2 + rand() * (bp.height - 4);
      if (isSafeInnerLand(rx, rz)) {
        appendBushAndFlowers(envVb, rx, 0, rz, rand, season);
        if (rand() > 0.65) {
          envVb.block(rx + 0.7, 0, rz - 0.5, 0.45, 0.28, 0.42, COMMON_COLORS.stoneBase[1]!, { skipBottom: true });
        }
      }
    }
  }

  if (!envVb.isEmpty) {
    group.add(envVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.92 }));
  }

  return {
    group, outerGround,
    renovations,pier,
    yields,
    center: { x: bp.width * 0.5, z: bp.height * 0.5 },
    setClock,
    update(elapsedSec: number) {
      water?.update(elapsedSec);
      for (const fn of buildingUpdaters) {
        fn(elapsedSec);
      }
    },
  };
}

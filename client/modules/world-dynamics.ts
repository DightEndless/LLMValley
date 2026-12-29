import {wishPool} from "./props/wish-pool.ts";
import {wonders} from "./town/wonders.ts";
import {makeReflectionFlower} from "./props/reflection-flower.ts";
// ============================================================
// 海湾镇 / 海滩 / 湖区动态 3D 景观系统（WorldDynamicsSystem）
//
// 驱动内容：
//   - 海滩：海洋鱼笼、芬恩海湾水产养殖围网（1–3 阶）与产出箱、
//           老灯塔修缮光环、旧码头翻新与海克在港远洋补给摊、夏日海滩篝火节
//   - 湖区：淡水鱼笼、湖区诱鱼灯柱、芬恩湖区水产养殖池与产出箱
//   - 海湾镇：钟楼广场翻新花坛与灯柱、图书馆翻新装饰、周末广场集市摊位、
//             春日茶会 / 秋日丰收展 / 冬日暖炉节 3D 节日布景
// ============================================================

import * as THREE from "../vendor/three.module.min.js";
import { VoxelBuilder } from "../engine/voxel-builder.ts";
import { buildWorldTreeMesh, type WorldTreeHandle } from "./props/world-tree.ts";
import { marketStall, type Wares } from "./town/public-space.ts";
import type { PierFrame } from "./town/renovations.ts";

export interface RenderTownProjectsState {
  heritage?:ReturnType<typeof import("../../src/core/heritage.ts").heritageList>;
  projects: Array<{ id: string; completed: boolean }>;
  seaTrap?: { unlocked: boolean; level: number; readyCount: number };
  lakeTrapDlc?: { unlocked: boolean; level: number; lakeBeaconDone: boolean; readyCount: number };
  farmAnnexLevel?: number;
  libraryRenovated?: boolean;
  worldTree?: { stage?: number; level?: number; planted?: boolean; canopyVictory?:{souvenir?:string} };
  finnAquaculture?: {
    tier: number;
    underConstruction: boolean;
    seaCrateCount: number;
    lakeCrateCount: number;
  };
}

export interface RenderCalendarState {
  weekendMarket?: { openToday: boolean; activeNow: boolean };
  festival?: { id: string; name: string; activeNow: boolean; map: string } | null;
}

export function buildFishTrapMesh(hasCatch: boolean): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  vb.block(-0.34, -0.06, -0.26, 0.68, 0.28, 0.52, 0x8a643d);
  vb.block(-0.28, 0.22, -0.20, 0.56, 0.08, 0.40, 0x5c758a); // 网盖
  for(let i=-2;i<=2;i++){
    vb.box(.10*i,.304,0,.024,.021,.42,0xcba77b);
    vb.box(0,.304,.082*i,.57,.021,.018,0x393d42);
  }
  for(const x of [-.23,.23])vb.box(x,.10,0,.055,.26,.54,0x523e32);
  vb.block(0.24, 0.22, 0.16, 0.16, 0.22, 0.16, 0xd9483b); // 红白浮标
  vb.block(0.24, 0.36, 0.16, 0.16, 0.10, 0.16, 0xf2f4f7);
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.85 }));

  if (hasCatch) {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.12, 0),
      new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xd99b26, emissiveIntensity: 0.7 }),
    );
    gem.position.set(0, 0.62, 0);
    gem.name = "bob_badge";
    g.add(gem);
  }
  return g;
}

export function buildAquaculturePenMesh(tier: number, isSea: boolean): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  const count = Math.min(3, Math.max(1, tier));
  const frameCol = tier >= 3 ? 0xc9963c : tier >= 2 ? 0x5c6b7a : 0x8f623a;

  for (let i = 0; i < count; i++) {
    const ox = i * 2.4;
    // 浮木围框
    vb.block(ox, 0.02, 0, 2.2, 0.18, 0.22, frameCol);
    vb.block(ox, 0.02, 1.98, 2.2, 0.18, 0.22, frameCol);
    vb.block(ox, 0.02, 0.22, 0.22, 0.18, 1.76, frameCol);
    vb.block(ox + 1.98, 0.02, 0.22, 0.22, 0.18, 1.76, frameCol);
    // 养殖水网内圈
    vb.block(ox + 0.24, -0.02, 0.24, 1.72, 0.08, 1.72, isSea ? 0x2f7d9c : 0x3b8a82);
    for(let j=1;j<8;j++){
      const p=.24+j*.215;
      vb.box(ox+p,.067,1.1,.022,.02,1.72,0x386364);
      vb.box(ox+1.1,.066,p,1.72,.021,.022,0x527c7d);
    }
    // 四角浮筒
    for (const [bx, bz] of [[ox, 0], [ox + 1.98, 0], [ox, 1.98], [ox + 1.98, 1.98]] as const) {
      vb.block(bx - 0.04, 0.18, bz - 0.04, 0.30, 0.16, 0.30, tier >= 3 ? 0xe8b84b : 0xd95842);
    }
  }
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.8 }));
  return g;
}

export function buildCrateMesh(hasItems: boolean): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  vb.block(-0.42, 0, -0.34, 0.84, 0.64, 0.68, 0x996b3d, { skipBottom: true });
  vb.block(-0.44, 0.14, -0.36, 0.88, 0.08, 0.72, 0x4b5563);
  vb.block(-0.44, 0.44, -0.36, 0.88, 0.08, 0.72, 0x4b5563);
  for(let j=-2;j<=2;j++)vb.box(j*.157,.744,0,.14,.025,.55,hasItems?0x84b4c5:0x9b7543);
  for(const x of [-.34,.34])vb.box(x,.32,0,.072,.65,.706,0xb88852);
  vb.block(-0.36, 0.64, -0.28, 0.72, 0.10, 0.56, hasItems ? 0x5ba3c9 : 0x855a30);
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.85 }));
  return g;
}

export function buildLakeBeaconMesh(): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  vb.block(-0.18, 0, -0.18, 0.36, 0.34, 0.36, 0x5c626b, { skipBottom: true });
  vb.block(-0.08, 0.34, -0.08, 0.16, 1.90, 0.16, 0x3b4048);
  for(const y of [2.24,2.66])vb.box(0,y,0,.5,.09,.5,0x414f55);
  for(const x of [-.18,.18])for(const z of [-.18,.18])vb.box(x,2.45,z,.047,.41,.047,0xc79142);
  vb.box(0,2.76,0,.33,.12,.33,0x337372);
  for(const y of [.49,1.94,2.11])vb.box(0,y,0,.22,.065,.22,0xd5ac67);
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.7 }));

  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.28, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xfff0b3, emissive: 0xffb833, emissiveIntensity: 1.5 }),
  );
  bulb.position.set(0, 2.45, 0);
  g.add(bulb);
  const light = new THREE.PointLight(0xffc966, 1.4, 7.5, 1.8);
  light.position.set(0, 2.5, 0);
  g.add(light);
  return g;
}

export function buildMarketStallMesh(stripeA: number, stripeB: number, wares: Wares = "produce", winter = false): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  marketStall(vb, vb, 0, -.745, stripeA, winter, wares, stripeB);
  const stand = vb.toMesh({ castShadow: true, receiveShadow: true, roughness: .86 });
  // 保持原活动摊位的 1.92 × 1.12 外框和中心锚点。
  stand.scale.set(.91, 1, .80);
  stand.position.y = -.07;
  g.add(stand);
  return g;
}

export function buildBonfireMesh(): { group: THREE.Group; flame: THREE.Mesh } {
  const group = new THREE.Group();
  const vb = new VoxelBuilder();
  // 围石圈 + 交叉木柴
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    vb.block(Math.cos(a) * 0.65 - 0.14, 0, Math.sin(a) * 0.65 - 0.14, 0.28, 0.24, 0.28, 0x7d7a72, { skipBottom: true });
  }
  vb.block(-0.42, 0.08, -0.10, 0.84, 0.16, 0.20, 0x5c3c24);
  vb.block(-0.10, 0.08, -0.42, 0.20, 0.16, 0.84, 0x6b462a);
  group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.9 }));

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 0.95, 5),
    new THREE.MeshStandardMaterial({ color: 0xffa630, emissive: 0xff5a1f, emissiveIntensity: 1.6, roughness: 0.4 }),
  );
  flame.position.set(0, 0.62, 0);
  group.add(flame);

  const light = new THREE.PointLight(0xff8c33, 2.2, 11, 1.6);
  light.position.set(0, 1.1, 0);
  group.add(light);
  return { group, flame };
}

function buildLanternPost(col = 0xffe08a): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  vb.block(-0.12, 0, -0.12, 0.24, 0.26, 0.24, 0x5a5e66, { skipBottom: true });
  vb.block(-0.06, 0.26, -0.06, 0.12, 1.68, 0.12, 0x3b3f47);
  vb.block(-0.16, 1.94, -0.16, 0.32, 0.30, 0.32, col);
  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.6 }));
  return g;
}

// Preserve the showcase entry points; scene-bound projects live in the map hierarchy.
export {buildLighthouseRenovationMesh,buildPierRenovationMesh,buildClockPlazaRenovationMesh,buildLibraryRenovationMesh} from "./town/renovations.ts";

export class WorldDynamicsSystem {
  readonly townGroup = new THREE.Group();
  readonly beachGroup = new THREE.Group();
  readonly lakeGroup = new THREE.Group();
  readonly forestGroup = new THREE.Group();
  readonly mountainGroup = new THREE.Group();
  private animateLandmarks?: (t:number,night:number)=>void;
  private lastOfferings:string[]=[];

  private lastKey = "";
  private bobItems: THREE.Object3D[] = [];
  private flames: THREE.Mesh[] = [];
  private completed=new Set<string>();
  private pier?:PierFrame;
  private lastSync?:[RenderTownProjectsState|undefined,RenderCalendarState|undefined,boolean,string];
  private layers=new Map<string,THREE.Group[]>();

  private showProject(layer:THREE.Group){
    const replacement=layer.userData.replacedBy;
    layer.visible=replacement ? !this.completed.has(replacement) : this.completed.has(layer.name);
    if(layer.name==="rebuild_lighthouse"){
      const shutter=layer.parent?.getObjectByName("boarded-lantern");
      if(shutter)shutter.visible=!layer.visible;
    }
  }

  bindProjects(id:string,layers:THREE.Group[],pier?:PierFrame){
    this.layers.set(id,layers);
    for(const layer of layers)this.showProject(layer);
    if(id==="beach"){
      this.pier=pier;
      this.lastKey="";
      if(this.lastSync)this.sync(...this.lastSync);
    }
  }
  flower?:ReturnType<typeof makeReflectionFlower>;
  private worldTreeMotes: WorldTreeHandle["motes"] = [];
  private updateCrown?: WorldTreeHandle["updateCrown"];

  constructor() {
    this.townGroup.name = "town_dynamics";
    this.beachGroup.name = "beach_dynamics";
    this.lakeGroup.name = "lake_dynamics";
    this.forestGroup.name = "forest_dynamics";
  }

  sync(
    projects?: RenderTownProjectsState,
    calendar?: RenderCalendarState,
    haikInPort = false,
    season = "spring",
  ): boolean {
    this.lastSync=[projects,calendar,haikInPort,season];
    const done = new Set((projects?.projects ?? []).filter((p) => p.completed).map((p) => p.id));
    for(const entry of projects?.heritage??[])if(entry.day!==undefined&&!entry.dedication)done.add(entry.id);
    if(projects?.libraryRenovated||done.has("renovate_library"))done.add("rebuild_library");
    const seaTrap = projects?.seaTrap;
    const lakeTrap = projects?.lakeTrapDlc;
    const aqua = projects?.finnAquaculture;
    const wtStage =
      projects?.worldTree?.stage !== undefined
        ? projects.worldTree.stage
        : projects?.worldTree?.level !== undefined
          ? projects.worldTree.level
          : projects?.worldTree?.planted
            ? 1
            : null;
    const marketOn = Boolean(calendar?.weekendMarket?.activeNow || calendar?.weekendMarket?.openToday);
    const festId = calendar?.festival?.id ?? "";
    const festMap = calendar?.festival?.map ?? "";

    const wishes=projects?.heritage?.filter(e=>!e.art)??[];
    const key = JSON.stringify({
      wishes:wishes.map(e=>[e.id,e.paid,e.materials.map(m=>m.have)]),
      done: [...done].sort(),
      seaTrap: seaTrap ? [seaTrap.level, seaTrap.readyCount > 0] : null,
      lakeTrap: lakeTrap ? [lakeTrap.level, lakeTrap.lakeBeaconDone, lakeTrap.readyCount > 0] : null,
      aqua: aqua ? [aqua.tier, aqua.seaCrateCount > 0, aqua.lakeCrateCount > 0] : null,
      wtStage, planted:projects?.worldTree?.planted,
      victory:projects?.worldTree?.canopyVictory,
      season,
      haikInPort,
      marketOn,
      festId,
      festMap,
    });
    if (key === this.lastKey) return false;
    this.lastKey = key;

    this.clearGroup(this.townGroup);
    this.clearGroup(this.beachGroup);
    this.clearGroup(this.lakeGroup);
    this.flower?.dispose();
    this.flower=undefined;
    this.clearGroup(this.forestGroup);
    this.clearGroup(this.mountainGroup);
    const landmarks=wonders(done,this.townGroup,this.beachGroup,this.lakeGroup,this.forestGroup,this.mountainGroup,season);
    const offerings=wishes.map(e=>[e.paid,...e.materials.map(m=>m.have)].join(":"));
    const changed=offerings.map((s,i)=>this.lastOfferings[i]!==undefined&&this.lastOfferings[i]!==s);
    this.lastOfferings=offerings;
    const spring=wishes.length?wishPool(this.forestGroup,wishes.map(e=>done.has(e.id)),changed):null;
    this.animateLandmarks=(t,n)=>{landmarks(t,n);spring?.(t)};
    if(projects?.worldTree?.planted){
      this.flower=makeReflectionFlower();
      this.forestGroup.add(this.flower.root);
    }
    this.bobItems = [];
    this.flames = [];
    this.completed=done;
    for(const layers of this.layers.values())for(const layer of layers)this.showProject(layer);
    const pier=this.pier;
    const expanded=done.has("rebuild_pier");
    this.worldTreeMotes = [];
    this.updateCrown=undefined;

    // ---------------- 森林中心：世界树（仅在实际播种/解锁后出现，开局默认不显示） ----------------
    if (wtStage !== null && wtStage >= 0) {
      const wt = buildWorldTreeMesh(wtStage, season,projects?.worldTree?.canopyVictory);
      this.updateCrown=wt.updateCrown;
      wt.group.position.set(35.5, 0, 27.0);
      this.forestGroup.add(wt.group);
      this.worldTreeMotes = wt.motes;
    }

    // ---------------- 海滩动态 ----------------
    if (pier && seaTrap?.unlocked) {
      const n = Math.min(4, Math.max(1, seaTrap.level));
      for (let i = 0; i < n; i++) {
        const trap = buildFishTrapMesh(seaTrap.readyCount > 0 && i === 0);
        trap.position.set(pier.x-pier.half-1-i*1.4,-.05,pier.end+.8+(i%2)*1.1);
        this.beachGroup.add(trap);
        this.bobItems.push(trap);
      }
    }
    if (pier && (aqua?.tier ?? 0) >= 1) {
      const pen = buildAquaculturePenMesh(aqua!.tier, true);
      pen.position.set(pier.x+pier.half+(expanded?2.6:.8),-.02,pier.end-3.6);
      this.beachGroup.add(pen);
      this.bobItems.push(pen);

      const crate = buildCrateMesh(aqua!.seaCrateCount > 0);
      crate.position.set(pier.x+pier.half+(expanded?1.16:-.50),.25,pier.end-5.1);
      this.beachGroup.add(crate);
    }
    if(pier && expanded && haikInPort){
      const stall=buildMarketStallMesh(0x2c60a8, 0xf2f4f8, "supplies", season === "winter");
      stall.position.set(pier.x-pier.half-3.5,0,pier.start+4.5);
      this.beachGroup.add(stall);
    }
    if (festId === "summer_bonfire" || festMap === "beach") {
      const bf = buildBonfireMesh();
      bf.group.position.set(24.0, 0, 18.0);
      this.beachGroup.add(bf.group);
      this.flames.push(bf.flame);
      for (const [lx, lz] of [[21.5, 16.5], [26.5, 16.5], [21.5, 19.5], [26.5, 19.5]] as const) {
        const lp = buildLanternPost(0xffb85c);
        lp.position.set(lx, 0, lz);
        this.beachGroup.add(lp);
      }
    }

    // ---------------- 湖区动态 ----------------
    if (lakeTrap?.unlocked) {
      const n = Math.min(4, Math.max(1, lakeTrap.level));
      for (let i = 0; i < n; i++) {
        const trap = buildFishTrapMesh(lakeTrap.readyCount > 0 && i === 0);
        trap.position.set(25.6 + i * 1.18, -0.05, 20.46 + (i % 2) * .48);
        this.lakeGroup.add(trap);
        this.bobItems.push(trap);
      }
    }
    if (lakeTrap?.lakeBeaconDone) {
      const beacon = buildLakeBeaconMesh();
      beacon.position.set(31.6, 0.05, 17.26);
      this.lakeGroup.add(beacon);
    }
    if ((aqua?.tier ?? 0) >= 1) {
      const pen = buildAquaculturePenMesh(aqua!.tier, false);
      pen.position.set(17.4, -0.02, 17.4);
      this.lakeGroup.add(pen);
      this.bobItems.push(pen);

      const crate = buildCrateMesh(aqua!.lakeCrateCount > 0);
      crate.position.set(27.6, 0.06, 17.4);
      this.lakeGroup.add(crate);
    }

    // ---------------- 海湾镇动态 ----------------
    // Market and festival decorations are independent of permanent renovations.
    if (marketOn) {
      // 在公告栏与东西主路之间排摊；西端留出 (31,24) 集市/节庆交互点。
      const s1 = buildMarketStallMesh(0xd9564e, 0xf7f2e6, "produce", season === "winter");
      s1.position.set(33.15, .09, 23.85);
      const s2 = buildMarketStallMesh(0x4a82b5, 0xf7f2e6, "bread", season === "winter");
      s2.position.set(35.65, .09, 23.85);
      const s3 = buildMarketStallMesh(0x5a9e68, 0xf7f2e6, "flowers", season === "winter");
      s3.position.set(38.15, .09, 23.85);
      this.townGroup.add(s1, s2, s3);
    }
    if (festId && festMap === "town") {
      if (festId === "winter_hearth") {
        const bf = buildBonfireMesh();
        bf.group.position.set(29.5, .09, 26.25);
        this.townGroup.add(bf.group);
        this.flames.push(bf.flame);
      } else {
        const colorA = festId === "spring_tea" ? 0xf29eb8 : 0xe39234;
        const f1 = buildMarketStallMesh(colorA, 0xfff8eb, festId === "spring_tea" ? "tea" : "produce");
        f1.position.set(26.05, .09, 23.7);
        const f2 = buildMarketStallMesh(colorA, 0xfff8eb, festId === "spring_tea" ? "flowers" : "bread");
        f2.position.set(23.95, .09, 23.7);
        this.townGroup.add(f1, f2);
      }
    }
    return true;
  }

  update(elapsedSec: number,night=0): void {
    this.animateLandmarks?.(elapsedSec,night);
    this.updateCrown?.(elapsedSec,night);
    this.flower?.update(elapsedSec);
    for (let i = 0; i < this.bobItems.length; i++) {
      const obj = this.bobItems[i]!;
      obj.position.y = -0.03 + Math.sin(elapsedSec * 1.8 + i * 1.3) * 0.035;
      const badge = obj.getObjectByName("bob_badge");
      if (badge) badge.rotation.y = elapsedSec * 2.2;
    }
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i]!;
      const s = 0.92 + Math.sin(elapsedSec * 9.5 + i) * 0.14;
      f.scale.set(1, s, 1);
      f.rotation.y = elapsedSec * 2.5;
    }
    for (const m of this.worldTreeMotes) {
      m.mesh.position.y = m.baseY + Math.sin(elapsedSec * m.speed + m.phase) * 0.32;
      m.mesh.position.x = m.baseX + Math.cos(elapsedSec * m.speed * 0.6 + m.phase) * 0.16;
      m.mesh.rotation.y = elapsedSec * 1.1 + m.phase;
    }
  }

  private clearGroup(g: THREE.Group): void {
    for(const child of g.children){
      if(child===this.flower?.root)continue;
      child.traverse(node=>{
        if(!(node instanceof THREE.Mesh))return;
        node.geometry.dispose();
        for(const material of [node.material].flat())material.dispose();
      });
    }
    g.clear();
  }
}

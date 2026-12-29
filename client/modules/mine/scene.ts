import { MonsterRig } from "./monster-rig.ts";
import { rootMonster } from "./root-monster.ts";
import { bindLocomotion, gaitFor } from "../character/human-motion.ts";
import { mascotPose } from "../character/mascot-motion.ts";
import { battleContacts, contactTime, beats, minePose, pulseTrail, encounterSeconds } from "./motion.ts";
// ============================================================
// 3D 矿洞自动播片场景（Mine Cutaway Playback Stage）
//
// 消费后端 bot.minePlayback（MineCombatReport），在 3D 主画布上构建非方盒有机岩窟剖面舞台，
// 按三大矿区与世界树三层切换地貌，并自动演绎入井、挥镐采矿、遭遇体素魔物/BOSS 交锋、
// 头顶掉血浮字、3D 伪 2D 掉落物弹出与撤离/昏迷结算。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import {isHeadworks} from "./headworks.ts";
import { buildDiorama, vein } from "./diorama.ts";
import { buildFord } from "./ford.ts";
import { buildShallow } from "./shallow-scene.ts";
import {VoxelBuilder as TunnelBuilder} from "../../engine/voxel-builder.ts";
import { buildPassage } from "./passage.ts";
import { buildLake } from "./lake.ts";
import { buildThermal } from "./thermal.ts";
import { buildLeviathan, caldera } from "./leviathan.ts";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { faunaModel } from "./fauna-models.ts";
import {backdrop} from "./backdrop.ts";
import { defaultAppearance, type Appearance } from "../character/skeleton.ts";
import { createVoxelHumanRig, type VoxelHumanRig } from "../character/voxel-human.ts";
import type {MineWeapon} from "../../../src/types.ts";
import {weaponMesh,weaponTrail,swing} from "./weapons.ts";
import { createVoxelTool, createVoxelOrcaRig, createVoxelCrabRig, type VoxelMascotRig } from "../character/voxel-mascots.ts";
import { normalizeAppearance } from "../character/voxel-system.ts";
import { apiUrl } from "../api-client.ts";
import { createExtrudedItemMesh } from "../items/voxel-item.ts";

export interface ApiMinePlaybackStep {
  kind: "enter" | "mine" | "combat" | "boss" | "loot" | "faint" | "exit";
  label: string;
  detail?: string;
  hpDelta?: number;
  memberHpDeltas?: Record<string, number>;
  downedIds?: string[];
}

export interface ApiMineMonsterEncounter {
  id: string;
  name: string;
  isBoss: boolean;
  hp: number;
  rounds: number;
  hpLost: number;
  won: boolean;
  skillsTriggered: string[];
}

export interface ApiPartyExpeditionMemberReport {
  weapon?:MineWeapon;
  botId: string;
  name: string;
  hpBefore: number;
  hpAfter: number;
  totalHpLost: number;
  victory: boolean;
  fainted?: boolean;
  revivedByElixir?: boolean;
  revivedByTeammate?: boolean;
  gained: string[];
  appearance?: Record<string, unknown>;
}

import {trackAt,type Track} from "../../shared/copper-track.ts";
import {copperGallery} from "./copper-gallery.ts";
import {expeditionField} from "./expedition-field.ts";
export interface MineRoom {
  rush?:boolean;
  field?:import("../../../src/core/expedition-map.ts").Field;
  district?:MineRoom[];
  terrainKey?:string;
  gardenerByResident?:Record<string,string>;
  gardenerState?:"returned"|"loan"|"lost";
  layout?:{span:number;seam:number};
  counts?:number[];
  nodes?:number[];
  deposits?:number[][];
  zone?:'blue'|'vent'|'dream';act?:string;drained?:boolean;lowered?:boolean;
  shortcut?:string;surveyNote?:string;site:string;name:string;links:string[];unknown:number;stage:0|1|2;remaining:number;capacity:number;
  cleared:boolean;trapped:boolean;sack?:boolean;
  east?:boolean;
  people:{id:string;journey?:Track;track?:Track;preview?:{started:number;lines:string[]};hp:number;label:string;choice:string;leaving:boolean;arrival?:number;departure?:number;fromCopper?:boolean;toCopper?:boolean;weapon?:MineWeapon}[];
}
function tunnel(group:THREE.Group,side:number){
  const v=new TunnelBuilder(),x=side<0?.88:13.12;
  const box=(dx:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
    v.box(x+side*dx,y,z,w,h,d,color);
  box(0,1.16,5.1,.62,2.4,2.85,0x171424);
  box(0,2.45,5.1,.95,.55,2.3,0x554350);
  box(0,2.83,5.1,.73,.29,1.5,0x72555d);
  for(const s of [-1,1]){
    for(let i=0;i<5;i++)box(-.18,i*.46+.23,5.1+s*1.24,1.04,.47,.57+(i%2)*.19,i%2?0x544356:0x3b344b);
    box(-.69,1,5.1+s*.99,.29,2,.24,0x925039);
    box(-.69,.23,5.1+s*.99,.38,.46,.34,0x48404d);
    box(-.71,1.76,5.1+s*.99,.32,.16,.28,0xd49854);
  }
  box(-.68,2.13,5.1,.4,.3,2.69,0xb46b3c);
  for(let i=0;i<4;i++)box(-.55-i*.4,.04,5.1,.25,.09,1.42,0x714137);
  box(-.98,1.76,4.14,.27,.39,.26,0xffd17d);
  group.add(v.toMesh({castShadow:true,receiveShadow:true}));
  const lamp=new THREE.PointLight(0xffa446,4,3.6);
  lamp.position.set(x-side*1.28,1.75,4.3);
  group.add(lamp);
}
export interface ApiMineCombatReport {
  route?: {travel?:import("../../../src/core/expedition-map.ts").TravelRecord;gallery?:import("../../../src/core/copper-track.ts").GalleryRecord;time:number;day:number;site:string;name:string;action:string;detail:string;hp:number;remaining:number;capacity:number;zone?:'blue'|'vent';stage:0|1|2;enemy?:string;won:boolean;arrival:number;before:number}[];
  hazard?:"surge"|"steam";
  weapon?:MineWeapon;
  day: number;
  time: number;
  floor: number;
  floorName: string;
  leviathan?: boolean;
  thermal?: {site:"vent"|"tide"|"gold"|"steam"|"chimney"|"eel"|"bath"|"ridge"|"arch"|"shelf"|"reef"|"shrimp"|"snail"|"flute"|"drift"|"pearl";rush?:boolean;ore?:number;cleared?:boolean};
  lake?: {site:"ice"|"geode"|"falls"|"crab"|"mirror"|"ledge"|"shoal"|"quay"|"silk"|"bell"|"moth"|"raft"|"reed"|"shell"; ore?:number; cleared?:boolean};
  shallowScene?: {kind:"camp";stage:0|1|2} | {kind:"copper"|"west";remaining:number;capacity:number} | {kind:"nest";cleared:boolean};
  passage?: {site:"station"|"fork"|"bend"|"pool"|"moss"|"wind"|"cart"|"post"|"blue"|"pump"|"wheel"; drained:boolean; lowered:boolean};
  ford?: {stage:number; crossing?: "east"|"west"; chalk:string};
  zone: string;
  expeditionId?: string;
  site?: "mine" | "world_tree";
  partyMembers?: ApiPartyExpeditionMemberReport[];
  victory: boolean;
  hpBefore: number;
  hpAfter: number;
  totalHpLost: number;
  encounters: ApiMineMonsterEncounter[];
  gained: string[];
  summary: string;
  playback: ApiMinePlaybackStep[];
}

export type MineZoneKey = "shallow" | "azure" | "thermal" | "wt_roots" | "wt_heart" | "wt_canopy";

export function isWorldTreeZone(zoneKey: MineZoneKey): boolean {
  return zoneKey === "wt_roots" || zoneKey === "wt_heart" || zoneKey === "wt_canopy";
}

export interface MinePlaybackHudState {
  active: boolean;
  isDemo: boolean;
  demoZone: MineZoneKey;
  report: ApiMineCombatReport | null;
  stepIndex: number;
  totalSteps: number;
  stepLabel: string;
  stepDetail: string;
  currentHp: number;
  maxHp: number;
  partyStatus?: Array<{ botId: string; name: string; hp: number; maxHp: number; downed: boolean }>;
  speedMul: 1 | 2;
  finished: boolean;
}

export const DEMO_MINE_REPORTS: Record<MineZoneKey, ApiMineCombatReport> = {
  shallow: {
    day: 1,
    time: 720,
    floor: 4,
    floorName: "晶簇石厅",
    zone: "浅岩铜脉区",
    victory: true,
    hpBefore: 100,
    hpAfter: 74,
    totalHpLost: 26,
    encounters: [
      { id: "rock_beetle", name: "铜甲岩虫", isBoss: false, hp: 22, rounds: 3, hpLost: 6, won: true, skillsTriggered: ["硬壳顶撞"] },
      { id: "boss_crystal_golem", name: "晶簇魔像", isBoss: true, hp: 58, rounds: 5, hpLost: 16, won: true, skillsTriggered: ["晶刺震击"] },
    ],
    gained: ["铜矿石×4", "铁矿石×2", "矿洞凝胶×3", "石英×1"],
    summary: "攻克第 4 层晶簇石厅",
    playback: [
      { kind: "enter", label: "进入第 4 层·晶簇石厅", detail: "浅岩铜脉区（危险度 4）" },
      { kind: "combat", label: "击败铜甲岩虫", detail: "3 回合 · 触发硬壳顶撞 · 损血 6", hpDelta: -6 },
      { kind: "mine", label: "开采晶簇石厅矿脉", detail: "环境消耗 4 点生命", hpDelta: -4 },
      { kind: "boss", label: "击败首领 晶簇魔像", detail: "5 回合 · 触发晶刺震击 · 损血 16", hpDelta: -16 },
      { kind: "loot", label: "采集与战利品", detail: "铜矿石×4、铁矿石×2、矿洞凝胶×3、石英×1" },
      { kind: "exit", label: "安全撤离第 4 层" },
    ],
  },
  azure: {
    day: 1,
    time: 780,
    floor: 8,
    floorName: "寒渊晶窟",
    zone: "幽蓝矿渊区",
    victory: true,
    hpBefore: 100,
    hpAfter: 62,
    totalHpLost: 38,
    encounters: [
      { id: "azure_jelly", name: "幽蓝水母", isBoss: false, hp: 46, rounds: 4, hpLost: 11, won: true, skillsTriggered: ["蓝晶灼流"] },
      { id: "boss_frost_crab", name: "深渊晶蟹", isBoss: true, hp: 96, rounds: 6, hpLost: 21, won: true, skillsTriggered: ["寒渊潮汐"] },
    ],
    gained: ["金矿石×3", "铁矿石×3", "寒晶碎片×3", "石英×2"],
    summary: "攻克第 8 层寒渊晶窟",
    playback: [
      { kind: "enter", label: "进入第 8 层·寒渊晶窟", detail: "幽蓝矿渊区（危险度 8）" },
      { kind: "combat", label: "击败幽蓝水母", detail: "4 回合 · 触发蓝晶灼流 · 损血 11", hpDelta: -11 },
      { kind: "mine", label: "开采寒渊晶窟矿脉", detail: "环境消耗 6 点生命", hpDelta: -6 },
      { kind: "boss", label: "击败首领 深渊晶蟹", detail: "6 回合 · 触发寒渊潮汐 · 损血 21", hpDelta: -21 },
      { kind: "loot", label: "采集与战利品", detail: "金矿石×3、铁矿石×3、寒晶碎片×3、石英×2" },
      { kind: "exit", label: "安全撤离第 8 层" },
    ],
  },
  thermal: {
    day: 1,
    time: 840,
    floor: 12,
    floorName: "海沟热泉眼",
    zone: "海底热泉区",
    victory: true,
    hpBefore: 100,
    hpAfter: 48,
    totalHpLost: 52,
    encounters: [
      { id: "magma_wisp", name: "炽流海灵", isBoss: false, hp: 68, rounds: 4, hpLost: 15, won: true, skillsTriggered: ["热液灼流"] },
      { id: "boss_core_wyrm", name: "海沟热泉鳗", isBoss: true, hp: 135, rounds: 7, hpLost: 29, won: true, skillsTriggered: ["热泉喷流"] },
    ],
    gained: ["深海原矿×4", "热泉矿核×3", "奇异种子×1"],
    summary: "首通第 12 层海沟热泉眼！",
    playback: [
      { kind: "enter", label: "进入第 12 层·海沟热泉眼", detail: "海底热泉区（危险度 12）" },
      { kind: "combat", label: "击败炽流海灵", detail: "4 回合 · 触发热液灼流 · 损血 15", hpDelta: -15 },
      { kind: "mine", label: "开采海沟热泉矿脉", detail: "环境消耗 8 点生命", hpDelta: -8 },
      { kind: "boss", label: "击败首领 海沟热泉鳗", detail: "7 回合 · 触发热泉喷流 · 损血 29", hpDelta: -29 },
      { kind: "loot", label: "采集与战利品", detail: "深海原矿×4、热泉矿核×3、奇异种子×1" },
      { kind: "exit", label: "安全撤离第 12 层" },
    ],
  },
  wt_roots: {
    day: 1,
    time: 660,
    floor: 3,
    floorName: "浸水根窟",
    zone: "世界树·浸水根窟",
    victory: true,
    hpBefore: 100,
    hpAfter: 68,
    totalHpLost: 32,
    encounters: [
      { id: "root_serpent", name: "根须水蛇", isBoss: false, hp: 52, rounds: 3, hpLost: 9, won: true, skillsTriggered: ["水藤缠绕"] },
      { id: "boss_tide_root", name: "潮根守卫", isBoss: true, hp: 118, rounds: 6, hpLost: 19, won: true, skillsTriggered: ["潮汐根击"] },
    ],
    gained: ["深海原矿×3", "树根润露×3"],
    summary: "攻克世界树浅层·浸水根窟",
    playback: [
      { kind: "enter", label: "踏入世界树浅层·浸水根窟", detail: "水/沼生态（树根盘结）" },
      { kind: "combat", label: "击败根须水蛇", detail: "3 回合 · 触发水藤缠绕 · 损血 9", hpDelta: -9 },
      { kind: "mine", label: "采集根窟伴生深海原矿", detail: "沼气消耗 4 点生命", hpDelta: -4 },
      { kind: "boss", label: "击败守层首领 潮根守卫", detail: "6 回合 · 触发潮汐根击 · 损血 19", hpDelta: -19 },
      { kind: "loot", label: "世界树战利品", detail: "深海原矿×3、树根润露×3" },
      { kind: "exit", label: "沿气根通道攀升撤离" },
    ],
  },
  wt_heart: {
    day: 1,
    time: 740,
    floor: 7,
    floorName: "古木树心",
    zone: "世界树·古木树心",
    victory: true,
    hpBefore: 100,
    hpAfter: 56,
    totalHpLost: 44,
    encounters: [
      { id: "obsidian_beetle", name: "黑曜甲虫", isBoss: false, hp: 78, rounds: 4, hpLost: 13, won: true, skillsTriggered: ["黑曜冲撞"] },
      { id: "boss_ancient_stag", name: "古木岩鹿", isBoss: true, hp: 158, rounds: 6, hpLost: 25, won: true, skillsTriggered: ["琥珀角击"] },
    ],
    gained: ["黑曜石×4", "世界树树脂×3"],
    summary: "攻克世界树中层·古木树心",
    playback: [
      { kind: "enter", label: "踏入世界树中层·古木树心", detail: "林/岩生态（琥珀树心）" },
      { kind: "combat", label: "击败黑曜甲虫", detail: "4 回合 · 触发黑曜冲撞 · 损血 13", hpDelta: -13 },
      { kind: "mine", label: "开采树心黑曜石矿脉", detail: "孢子消耗 6 点生命", hpDelta: -6 },
      { kind: "boss", label: "击败守层首领 古木岩鹿", detail: "6 回合 · 触发琥珀角击 · 损血 25", hpDelta: -25 },
      { kind: "loot", label: "世界树战利品", detail: "黑曜石×4、世界树树脂×3" },
      { kind: "exit", label: "沿中空年轮阶梯撤离" },
    ],
  },
  wt_canopy: {
    day: 1,
    time: 840,
    floor: 12,
    floorName: "云端树冠",
    zone: "世界树·云端树冠",
    victory: true,
    hpBefore: 100,
    hpAfter: 44,
    totalHpLost: 56,
    encounters: [
      { id: "cloud_falcon", name: "云翼风隼", isBoss: false, hp: 96, rounds: 4, hpLost: 17, won: true, skillsTriggered: ["疾风俯冲"] },
      { id: "boss_canopy_spirit", name: "树冠辉灵", isBoss: true, hp: 196, rounds: 7, hpLost: 31, won: true, skillsTriggered: ["辉光裁决"] },
    ],
    gained: ["辉石×4", "辉光晶羽×3"],
    summary: "登顶世界树深层·云端树冠！",
    playback: [
      { kind: "enter", label: "登临世界树深层·云端树冠", detail: "风/光生态（云海之巅）" },
      { kind: "combat", label: "击败云翼风隼", detail: "4 回合 · 触发疾风俯冲 · 损血 17", hpDelta: -17 },
      { kind: "mine", label: "开采云端辉石晶簇", detail: "罡风消耗 8 点生命", hpDelta: -8 },
      { kind: "boss", label: "击败守层首领 树冠辉灵", detail: "7 回合 · 触发辉光裁决 · 损血 31", hpDelta: -31 },
      { kind: "loot", label: "世界树战利品", detail: "辉石×4、辉光晶羽×3" },
      { kind: "exit", label: "乘风道安然返回林地" },
    ],
  },
};

const MINE_LOOT_NAME_TO_ID: Record<string, string> = {
  铜矿石: "copper_ore",
  铁矿石: "iron_ore",
  金矿石: "gold_ore",
  深海原矿: "deep_sea_ore",
  黑曜石: "obsidian_ore",
  辉石: "lumen_ore",
  石英: "quartz",
  黏土: "clay",
  石头: "stone",
  矿洞凝胶: "slime_gel",
  寒晶碎片: "crystal_shard",
  热泉矿核: "obsidian_core",
  奇异种子: "strange_seed",
  树根润露: "root_dew",
  世界树树脂: "world_tree_resin",
  辉光晶羽: "lumen_feather",
};

function zoneToKey(zone: string): MineZoneKey {
  if (zone.includes("根窟")) return "wt_roots";
  if (zone.includes("树心")) return "wt_heart";
  if (zone.includes("树冠")) return "wt_canopy";
  if (zone.includes("幽蓝")) return "azure";
  if (zone.includes("热泉")) return "thermal";
  return "shallow";
}

function getZoneTheme(zoneKey: MineZoneKey): {
  bg: number;
  floorA: number;
  floorB: number;
  rockDark: number;
  rockMid: number;
  rockLight: number;
  oreCol: number;
  glowCol: number;
  lightCol: number;
} {
  if (zoneKey === "wt_roots") {
    return {
      bg: 0x0b1c1b,
      floorA: 0x3a5948,
      floorB: 0x2e4a3d,
      rockDark: 0x2f2318,
      rockMid: 0x473322,
      rockLight: 0x5c432b,
      oreCol: 0x45e8d8,
      glowCol: 0x62f5c8,
      lightCol: 0x8ef2d8,
    };
  }
  if (zoneKey === "wt_heart") {
    return {
      bg: 0x1a120c,
      floorA: 0x734e30,
      floorB: 0x614026,
      rockDark: 0x3b2416,
      rockMid: 0x52341e,
      rockLight: 0x6b4528,
      oreCol: 0x7a4ed4,
      glowCol: 0xffb83b,
      lightCol: 0xffd288,
    };
  }
  if (zoneKey === "wt_canopy") {
    return {
      bg: 0x82b5da,
      floorA: 0x82623c,
      floorB: 0x6e5130,
      rockDark: 0x2c6e3d,
      rockMid: 0x428f4d,
      rockLight: 0x78c768,
      oreCol: 0xfff08a,
      glowCol: 0x9ef5ff,
      lightCol: 0xfff3cf,
    };
  }
  if (zoneKey === "azure") {
    return {
      bg: 0x0e1828,
      floorA: 0x3b4963,
      floorB: 0x313e56,
      rockDark: 0x202a40,
      rockMid: 0x2e3c59,
      rockLight: 0x415375,
      oreCol: 0x5be3ff,
      glowCol: 0x62f2ff,
      lightCol: 0x7fd4ff,
    };
  }
  if (zoneKey === "thermal") {
    return {
      bg: 0x1b0f1c,
      floorA: 0x45303d,
      floorB: 0x382532,
      rockDark: 0x261624,
      rockMid: 0x372133,
      rockLight: 0x4d3145,
      oreCol: 0x3ad4c8,
      glowCol: 0xff7626,
      lightCol: 0xff9b5e,
    };
  }
  return {
    bg: 0x1c1410,
    floorA: 0x6b5a4b,
    floorB: 0x5d4d40,
    rockDark: 0x3d3026,
    rockMid: 0x544234,
    rockLight: 0x6d5846,
    oreCol: 0xd98042,
    glowCol: 0xffb347,
    lightCol: 0xffd08c,
  };
}

// The ford is 14 local units wide. Its central channel and both bridge
// ends are unsuitable for combat, including while the bridge is being built.
export function fordFormation(room:{x:number;z:number;rx:number},count:number){
  const x=room.x-3.55*room.rx/7;
  return {x,z:room.z,angle:(slot:number)=>-1.04-(slot-(count-1)/2)*.79};
}

function arenaAngle(slot:number,count:number){
  return count===1?-1.1:count===3?[-1.55,.43,2.13][slot]??0:(slot/(count-1)-.5)*3.56;
}

export function buildVoxelMonster(enc: Pick<ApiMineMonsterEncounter,"id"|"isBoss"> | undefined, zoneKey: MineZoneKey): THREE.Group {
  if(enc?.id==="root_serpent"||enc?.id==="boss_tide_root")return rootMonster(enc.id);
  const fauna = faunaModel(enc?.id ?? "");
  if (fauna) return fauna;
  const g = new THREE.Group();
  const torso = new VoxelBuilder(), body=new THREE.Group(), rig=new MonsterRig(body);
  let vb=torso;
  const id = enc?.id ?? "";
  const isBoss = Boolean(enc?.isBoss);
  const scale = isBoss ? 1.42 : 1.0;

  const cube=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>vb.block(x-w/2,y,z-d/2,w,h,d,c);
  const dark=0x272038,gold=0xffbc47,cream=0xfff3ce;
  if(id==="lantern_cap"){
    for(const s of [-1,1,0]){
      const x=s*.47,y=s===0?.78:s===1?.36:.46,z=s===0?0:.18,r=s===0?.94:.52;
      vb = rig.part("stem",x,0,z);
      cube(x,0,z,r*.52,y,r*.48,0x367570);
      cube(x,y-.12,z,r*.83,.15,r*.79,0xffdf7a);
      cube(x,y,z,r,.15,r*.9,0xdf5340);
      cube(x,y+.15,z,r*.73,.14,r*.69,0xff8350);
      cube(x,y+.29,z,r*.44,.1,r*.39,cream);
      for(const side of [-1,1]){
        cube(x+side*r*.12,y-.3,z+r*.24,.06,.11,.04,cream);
        cube(x+side*r*.2,y+.16,z+r*.34,.075,.08,.035,cream);
      }
    }
  }else if(id==="twig_mantis"){
    cube(0,.38,-.22,.34,.33,.84,0x67472d);
    cube(0,.56,.12,.23,.54,.26,0x986035);
    cube(0,1,.19,.54,.28,.36,0xbb7d42);
    for(const s of [-1,1]){
      vb = torso;
      cube(s*.23,1.11,.34,.17,.18,.18,0xcafd6c);
      cube(s*.17,1.29,.16,.048,.27,.055,0x573324);
      for(const z of [-.4,-.07]){
        cube(s*.23,.37,z,.44,.09,.11,0x86502f);
        cube(s*.42,0,z,.09,.38,.09,0x533728);
      }
      vb = rig.part("blade",s*.16,.84,.22);
      cube(s*.36,.77,.26,.57,.13,.17,0xb87735);
      cube(s*.61,.82,.34,.15,.52,.15,0xcea552);
      for(let i=0;i<4;i++)cube(s*(.6-i*.075),1.3-i*.088,.46,.13,.12,.14,0xeaf5ab);
    }
  }else if(id==="cloud_wool"){
    cube(0,.26,0,1.18,.81,1,0xc0d6ef);
    for(const x of [-.44,0,.44])for(const z of [-.32,.18])
      cube(x,.49,z,.64,x===0?.86:.65,.66,0xf8fcff);
    vb = rig.part("head",0,.77,.4);
    cube(0,.49,.53,.64,.55,.36,0x545177);
    cube(0,.97,.57,.56,.24,.38,cream);
    for(const s of [-1,1]){
      cube(s*.45,.77,.52,.26,.32,.28,0xd39a68);
      cube(s*.45,.85,.69,.13,.14,.1,cream);
      cube(s*.15,.74,.72,.09,.12,.06,cream);
      for(const z of [-.32,.3])rig.part("leg",s*.38,.32,z).box(s*.38,.16,z,.2,.32,.21,0x565070);
    }
  }else if(id==="prism_butterfly"){
    cube(0,.41,0,.19,.79,.23,dark);
    for(const s of [-1,1]){
      vb = torso;
      cube(s*.1,1.14,0,.05,.28,.06,gold);
      for(let i=0;i<5;i++){
        const x=s*(.19+i*.18),y=.7+i*.14;
        vb = rig.part("fan",s*.1,.8,0);
        cube(x,y,0,.2,.55,.18,0x403d87);
        cube(x,y+.07,.11,.17,.38,.09,[0x7cf4ee,0x61d8ff,0x809aff,0xbc91fa,0xffabeb][i]!);
        cube(x,y+.18,.17,.12,.11,.04,cream);
        cube(x*.8,.45-i*.07,0,.2,.36,.18,0x534c9c);
        cube(x*.8,.54-i*.07,.1,.14,.15,.06,0x71e9e4);
      }
    }
  }else if(id==="hollow_doll"){
    cube(0,.42,0,.65,.68,.5,0x653934);
    cube(0,.53,.26,.42,.47,.06,dark);
    cube(0,.69,.3,.14,.16,.06,gold);
    vb = rig.part("head",0,1.12,0);
    cube(0,1.12,0,.83,.61,.68,0xb77643);
    cube(0,1.24,.35,.66,.33,.04,0x44273a);
    cube(0,1.69,0,.9,.11,.75,0x694232);
    for(const s of [-1,1]){
      cube(s*.17,1.31,.39,.08,.18,.05,gold);
      vb = torso;
      cube(s*.21,0,0,.25,.42,.32,0x754437);
      vb = rig.part("arm",s*.43,1,0);
      cube(s*.5,.87,0,.38,.3,.47,0xd09850);
      cube(s*.56,.36,.1,.29,.54,.34,0x955035);
      cube(s*.56,.31,.1,.33,.11,.38,gold);
      vb = torso;
      cube(s*.52,1.17,0,.023,1,.024,0xffda80);
    }
    vb = torso;
    cube(0,2.14,0,1.25,.07,.11,0x905631);
  }else if(id==="sun_hawk"){
    cube(0,.54,0,.52,.58,.94,0xffeed6);
    vb = rig.part("head",0,.96,.31);
    cube(0,.95,.41,.48,.4,.47,0xfffcf0);
    cube(0,.96,.71,.17,.17,.24,gold);
    cube(0,.88,.79,.13,.1,.09,0xc56829);
    for(const s of [-1,1]){
      vb = rig.part("head",0,.96,.31);
      cube(s*.16,1.1,.65,.11,.08,.06,dark);
      vb = torso;
      cube(s*.15,.44,-.63,.18,.12,1.05,0xd96c34);
      for(let i=0;i<6;i++){
        const x=s*(.31+.18*i),y=.73+.145*i;
        vb = rig.part("wing",s*.24,.84,0);
        cube(x,y,-.09*i,.2,.41,.88-i*.07,0xfffaf0);
        cube(x,y+.32,.31-.13*i,.205,.11,.15,i<4?gold:0xcf5433);
        cube(x,y-.05,-.43-.065*i,.16,.17,.32,0xe58c42);
      }
    }
  } else if (id.includes("bog_mossling")) {
    // 泥沼苔灵：圆润湿苔团躯干 + 头顶荧光嫩芽 + 幽绿双眼
    vb.block(-0.44, 0, -0.40, 0.88, 0.54, 0.80, 0x3b6e44, { skipBottom: true });
    vb.block(-0.34, 0.54, -0.30, 0.68, 0.24, 0.60, 0x569c57);
    vb = rig.part("crest",0,.78,0);
    vb.block(-0.08, 0.78, -0.08, 0.16, 0.32, 0.16, 0x8ef582); // 顶芽
    vb.block(-0.24, 0.96, -0.08, 0.22, 0.12, 0.16, 0xa8ff8a);
    vb.block(0.02, 0.96, -0.08, 0.22, 0.12, 0.16, 0xa8ff8a);
    vb = torso;
    vb.block(-0.20, 0.30, 0.38, 0.12, 0.12, 0.08, 0xb8ffea);
    vb.block(0.08, 0.30, 0.38, 0.12, 0.12, 0.08, 0xb8ffea);
  } else if (id.includes("obsidian_beetle")) {
    // 黑曜甲虫：紫黑黑曜石厚甲 + 金色大颚 + 发光复眼
    vb.block(-0.48, 0.12, -0.46, 0.96, 0.44, 0.92, 0x2a1d38);
    vb.block(-0.38, 0.56, -0.36, 0.76, 0.20, 0.72, 0x4b2f69);
    vb.block(-0.12, 0.62, -0.28, 0.24, 0.18, 0.54, 0x9c62f0); // 紫晶背脊
    vb = rig.part("jaw",-.26,.25,.44);
    vb.block(-0.34, 0.16, 0.44, 0.16, 0.18, 0.32, 0xe8b246); // 左大颚
    vb = rig.part("jaw",.26,.25,.44);
    vb.block(0.18, 0.16, 0.44, 0.16, 0.18, 0.32, 0xe8b246); // 右大颚
    vb = torso;
    vb.block(-0.22, 0.34, 0.44, 0.11, 0.11, 0.08, 0xffcc4d);
    vb.block(0.11, 0.34, 0.44, 0.11, 0.11, 0.08, 0xffcc4d);
  } else if (id.includes("spore_moth")) {
    // 孢子灯蛾：发光琥珀双翼 + 绒毛躯干 + 触角
    vb.block(-0.22, 0.54, -0.34, 0.44, 0.44, 0.68, 0x6b4a30);
    vb = rig.part("wing",-.22,.74,0);
    vb.block(-1.02, 0.68, -0.28, 0.80, 0.12, 0.68, 0xf2b84b); // 左翅
    vb = rig.part("wing",.22,.74,0);
    vb.block(0.22, 0.68, -0.28, 0.80, 0.12, 0.68, 0xf2b84b); // 右翅
    vb = rig.part("wing",-.22,.74,0);
    vb.block(-0.82, 0.80, -0.10, 0.34, 0.06, 0.30, 0xfff099); // 翅斑
    vb = rig.part("wing",.22,.74,0);
    vb.block(0.48, 0.80, -0.10, 0.34, 0.06, 0.30, 0xfff099);
    vb = torso;
    vb.block(-0.16, 0.72, 0.32, 0.10, 0.10, 0.08, 0xffef7a);
    vb.block(0.06, 0.72, 0.32, 0.10, 0.10, 0.08, 0xffef7a);
  } else if (id.includes("ancient_stag")) {
    // 古木岩鹿（BOSS）：四足岩木鹿身 + 青苔背脊 + 分叉琥珀巨角
    for (const [lx, lz] of [[-0.36, -0.44], [0.18, -0.44], [-0.36, 0.24], [0.18, 0.24]] as const) {
      vb = rig.part("leg",lx+.09,.64,lz+.09);
      vb.block(lx, 0, lz, 0.18, 0.64, 0.18, 0x4d3524, { skipBottom: true });
    }
    vb = torso;
    vb.block(-0.42, 0.64, -0.52, 0.84, 0.56, 1.04, 0x66462e);
    vb.block(-0.34, 1.20, -0.42, 0.68, 0.14, 0.76, 0x528f4b); // 背苔
    vb = rig.part("head",0,1.16,.31);
    vb.block(-0.22, 1.12, 0.22, 0.44, 0.52, 0.36, 0x5c3e28); // 脖颈
    vb.block(-0.26, 1.54, 0.20, 0.52, 0.38, 0.56, 0x755238); // 鹿首
    // 分叉发光琥珀巨角
    vb.block(-0.56, 1.90, 0.26, 0.16, 0.56, 0.16, 0xffbe42);
    vb.block(-0.76, 2.22, 0.26, 0.24, 0.34, 0.14, 0xffe07d);
    vb.block(0.40, 1.90, 0.26, 0.16, 0.56, 0.16, 0xffbe42);
    vb.block(0.52, 2.22, 0.26, 0.24, 0.34, 0.14, 0xffe07d);
    vb.block(-0.18, 1.68, 0.74, 0.10, 0.10, 0.08, 0xfff088);
    vb.block(0.08, 1.68, 0.74, 0.10, 0.10, 0.08, 0xfff088);
  } else if (id.includes("cloud_falcon")) {
    // 云翼风隼：青白羽翼 + 金喙 + 灵动黑眼
    vb.block(-0.24, 0.64, -0.34, 0.48, 0.46, 0.68, 0xd8eef7);
    vb = rig.part("wing",-.24,.89,0);
    vb.block(-1.10, 0.82, -0.18, 0.86, 0.14, 0.48, 0x7ac7eb); // 左翼
    vb = rig.part("wing",.24,.89,0);
    vb.block(0.24, 0.82, -0.18, 0.86, 0.14, 0.48, 0x7ac7eb); // 右翼
    vb = rig.part("head",0,1,.24);
    vb.block(-0.18, 1.10, -0.02, 0.36, 0.32, 0.36, 0xf2fbff); // 隼首
    vb.block(-0.08, 1.16, 0.34, 0.16, 0.12, 0.22, 0xf2b838); // 金喙
    vb.block(-0.15, 1.24, 0.30, 0.08, 0.08, 0.08, 0x1a2230);
    vb.block(0.07, 1.24, 0.30, 0.08, 0.08, 0.08, 0x1a2230);
  } else if (id.includes("lumen_wisp")) {
    // 辉光星灵：菱形星核 + 环绕光环块 + 星瞳
    vb.block(-0.28, 0.62, -0.28, 0.56, 0.56, 0.56, 0xfff08a);
    vb = rig.part("orb",-.47,.91,0);
    vb.block(-0.56, 0.82, -0.08, 0.18, 0.18, 0.18, 0x7ef5ff);
    vb = rig.part("orb",.47,.91,0);
    vb.block(0.38, 0.82, -0.08, 0.18, 0.18, 0.18, 0x7ef5ff);
    vb = rig.part("crest",0,1.26,0);
    vb.block(-0.09, 1.26, -0.09, 0.18, 0.22, 0.18, 0xffffff);
    vb = torso;
    vb.block(-0.16, 0.84, 0.26, 0.09, 0.11, 0.08, 0x264b6e);
    vb.block(0.07, 0.84, 0.26, 0.09, 0.11, 0.08, 0x264b6e);
  } else if (id.includes("canopy_spirit")) {
    // 树冠辉灵（BOSS）：双层金青光翼 + 圣洁光躯 + 树冠花环王冠
    vb.block(-0.34, 0.48, -0.30, 0.68, 0.94, 0.60, 0xf2f8ff);
    vb.block(-0.24, 0.72, 0.28, 0.48, 0.44, 0.10, 0x78f5ff); // 星辉胸核
    // 双层展开光翼
    vb = rig.part("wing",-.34,1.13,0);
    vb.block(-1.26, 1.02, -0.18, 0.92, 0.22, 0.34, 0xffe87a);
    vb = rig.part("wing",.34,1.13,0);
    vb.block(0.34, 1.02, -0.18, 0.92, 0.22, 0.34, 0xffe87a);
    vb = rig.part("fan",-.34,.75,0);
    vb.block(-1.04, 0.66, -0.14, 0.70, 0.18, 0.28, 0x8ef5e8);
    vb = rig.part("fan",.34,.75,0);
    vb.block(0.34, 0.66, -0.14, 0.70, 0.18, 0.28, 0x8ef5e8);
    // 头部与树冠花环王冠
    vb = rig.part("head",0,1.42,0);
    vb.block(-0.28, 1.42, -0.24, 0.56, 0.46, 0.48, 0xfff8e6);
    vb.block(-0.36, 1.86, -0.30, 0.72, 0.16, 0.60, 0x72db78);
    vb.block(-0.14, 2.02, -0.14, 0.28, 0.22, 0.28, 0xfff078);
    vb.block(-0.16, 1.58, 0.22, 0.10, 0.10, 0.08, 0x2a668a);
    vb.block(0.06, 1.58, 0.22, 0.10, 0.10, 0.08, 0x2a668a);
  } else if (id.includes("slime") || id.includes("jelly")) {
    const bodyCol = zoneKey === "azure" ? 0x42c5f5 : 0x3fd4a0;
    const coreCol = zoneKey === "azure" ? 0xa3f3ff : 0x9efbe0;
    vb.block(-0.42, 0, -0.38, 0.84, 0.42, 0.76, bodyCol, { skipBottom: true });
    vb.block(-0.34, 0.42, -0.30, 0.68, 0.30, 0.60, bodyCol);
    vb.block(-0.20, 0.72, -0.18, 0.40, 0.16, 0.36, coreCol);
    vb.block(-0.22, 0.28, 0.36, 0.12, 0.14, 0.08, 0x1a1e24);
    vb.block(0.10, 0.28, 0.36, 0.12, 0.14, 0.08, 0x1a1e24);
  } else if (id.includes("crab")) {
    vb.block(-0.55, 0.18, -0.42, 1.10, 0.46, 0.84, 0x3a92d4);
    vb.block(-0.42, 0.64, -0.30, 0.84, 0.22, 0.60, 0x89e2ff);
    // 蟹钳
    vb.block(-0.82, 0.28, 0.15, 0.28, 0.28, 0.36, 0x4eaef0);
    vb.block(0.54, 0.28, 0.15, 0.28, 0.28, 0.36, 0x4eaef0);
    vb.block(-0.24, 0.46, 0.42, 0.12, 0.12, 0.08, 0xffe66b);
    vb.block(0.12, 0.46, 0.42, 0.12, 0.12, 0.08, 0xffe66b);
  } else if (id.includes("eel") || id.includes("wyrm")) {
    vb.block(-0.34, 0, -0.50, 0.68, 0.72, 1.00, 0x562c54, { skipBottom: true });
    vb.block(-0.28, 0.72, -0.34, 0.56, 0.72, 0.68, 0x733a62);
    vb.block(-0.26, 1.44, -0.18, 0.52, 0.48, 0.68, 0xff7728);
    vb.block(-0.18, 1.58, 0.48, 0.12, 0.12, 0.08, 0xfff078);
    vb.block(0.06, 1.58, 0.48, 0.12, 0.12, 0.08, 0xfff078);
  } else if (id.includes("golem")) {
    vb.block(-0.46, 0, -0.32, 0.36, 0.52, 0.64, 0x5c5750, { skipBottom: true });
    vb.block(0.10, 0, -0.32, 0.36, 0.52, 0.64, 0x5c5750, { skipBottom: true });
    vb.block(-0.56, 0.52, -0.38, 1.12, 0.76, 0.76, 0x6f685f);
    vb.block(-0.26, 1.28, -0.24, 0.52, 0.44, 0.48, 0x82796e);
    vb.block(-0.14, 1.44, 0.22, 0.10, 0.10, 0.08, 0xffaa44);
    vb.block(0.04, 1.44, 0.22, 0.10, 0.10, 0.08, 0xffaa44);
    vb.block(-0.42, 1.28, -0.12, 0.18, 0.40, 0.18, 0x6cd8ff);
    vb.block(0.24, 1.28, -0.12, 0.18, 0.40, 0.18, 0x6cd8ff);
  } else if (id.includes("spider")) {
    vb.block(-0.38, 0.22, -0.44, 0.76, 0.36, 0.88, 0x456996);
    vb.block(-0.26, 0.26, 0.42, 0.52, 0.28, 0.24, 0x8ce2ff);
    for (let l = -1; l <= 1; l++) {
      vb.block(-0.74, 0, l * 0.28 - 0.06, 0.36, 0.24, 0.12, 0x324d73, { skipBottom: true });
      vb.block(0.38, 0, l * 0.28 - 0.06, 0.36, 0.24, 0.12, 0x324d73, { skipBottom: true });
    }
  } else {
    // 铜甲岩虫 / 炽流海灵 / 通用岩洞怪
    const mainCol = zoneKey === "thermal" ? 0xff702b : zoneKey === "azure" ? 0x4f90d6 : 0xb36f3c;
    const trimCol = zoneKey === "thermal" ? 0x3e2230 : 0x594230;
    vb.block(-0.44, 0.08, -0.36, 0.88, 0.46, 0.72, mainCol);
    vb.block(-0.34, 0.54, -0.26, 0.68, 0.24, 0.52, trimCol);
    vb.block(-0.20, 0.28, 0.36, 0.10, 0.12, 0.08, 0xffef88);
    vb.block(0.10, 0.28, 0.36, 0.10, 0.12, 0.08, 0xffef88);
  }

  // 固定斜视角下用侧面轮廓识别，特征与主体一起批处理、缩放和退场。
  for (const s of [-1, 1]) {
    switch (id) {
      case "boss_crystal_golem":
        vb.box(s * .65, 1.15, 0, .44, .52, .68, 0x8a7365);
        vb.box(s * .72, .73, .14, .38, .55, .50, 0x514a49);
        vb.box(s * .73, .52, .29, .47, .36, .57, 0x84766b);
        for (let i = 0; i < 3; i++) {
          vb.box(s * (.51 + i * .14), 1.54 - .07 * i, .08, .13, .54 - .1 * i, .20, i % 2 ? 0x41abcd : 0x81efff);
          vb.box(s * .738, .54, .10 + i * .18, .49, .085, .085, 0xbb8250);
        }
        vb.box(s * .17, .96, .40, .26, .27, .09, 0x6addff);
        vb.box(s * .27, .17, .12, .43, .32, .73, 0x746964);
        break;
      case "boss_frost_crab":
        for (let i = 0; i < 3; i++) {
          vb.box(s * .63, .25, -.34 + i * .25, .38, .15, .14, 0x479acb);
          vb.box(s * .80, .14, -.34 + i * .25, .13, .27, .13, 0x8de8fd);
          vb.box(s * (.15 + .14 * i), .83, -.12, .13, .45 - .11 * i, .17, 0xbefaff);
        }
        vb.box(s * .72, .51, .59, .39, .43, .42, 0x53bbf5);
        vb.box(s * .72, .67, .88, .28, .18, .34, 0xa0e9ff);
        vb.box(s * .72, .38, .85, .26, .16, .32, 0x64d5ea);
        vb.box(s * .47, .55, .06, .19, .15, .54, 0xc3f7ff);
        break;
      case "boss_core_wyrm":
        vb.box(s * .25, 1.67, .19, .13, .18, .53, 0xc23f29);
        vb.box(s * .32, 1.39, .04, .24, .44, .15, 0xf79f37);
        vb.box(s * .23, 1.85, .01, .14, .48, .17, 0xffb442);
        vb.box(s * .14, 1.49, .58, .26, .14, .33, 0xffac50);
        if (s === 1) {
          for (let j = 0; j < 6; j++) {
            const h = .55 - .063 * j;
            vb.box(.17 * Math.sin(j), h / 2, -.44 - j * .20, h, h, .29, j % 2 ? 0x842f50 : 0x633250);
            vb.box(.17 * Math.sin(j), h, -.44 - j * .20, .11, .23, .14, 0xff7931);
          }
          for (let j = 0; j < 5; j++) vb.box(0, .54 + .19 * j, -.42, .16, .15, .31, j % 2 ? 0xff7522 : 0xffc34b);
        }
        break;
      case "boss_ancient_stag":
        vb = rig.part("head",0,1.16,.31);
        vb.box(s * .30, 1.91, .33, .42, .15, .14, 0xe89c3e);
        vb.box(s * .30, 1.80, .31, .22, .15, .22, 0x946036);
        vb.box(s * .24, 1.69, .61, .06, .09, .11, 0xffea92);
        vb.box(s * .095, 1.61, .82, .19, .18, .22, 0xc99056);
        vb = torso;
        vb.box(s * .39, 1.11, -.05, .15, .33, .66, 0x8abf4a);
        vb.box(s * .48, 1.11, 0, .05, .19, .17, 0xf4ca52);
        vb = rig.part("head",0,1.16,.31);
        vb.box(s * .71, 2.49, .22, .18, .20, .22, 0xffc34a);
        vb.box(s * .80, 2.63, .17, .12, .24, .14, 0xffdf72);
        vb.box(s * .42, 2.32, .47, .14, .23, .25, 0xffcb4b);
        break;
      case "boss_canopy_spirit":
        for (let j = 0; j < 5; j++) {
          vb = rig.part("wing",s*.34,1.13,0);
          const h = 1.12 + j * .13;
          vb.box(s * (.48 + j * .19), h, .04, .21, .29 + j * .085, .16, j % 2 ? 0xffcf59 : 0xffec95);
          vb = rig.part("fan",s*.34,.75,0);
          vb.box(s * (.48 + j * .19), h - .32, .10, .17, .21, .12, 0x64d6d8);
          vb = rig.part("head",0,1.42,0);
          vb.box(s * (.15 + .065 * j), 1.98 + .08 * j, 0, .13, .17, .15, j % 2 ? 0xfcd658 : 0xfbfaca);
        }
        vb = torso;
        vb.box(s * .23, .49, .08, .22, .29, .42, 0x95ecee);
        vb.box(s * .14, .30, .06, .14, .31, .19, 0xffdd73);
        break;
      case "rock_beetle":
      case "obsidian_beetle":
        for(let i=-1;i<=1;i++)rig.part("leg",s*.44,.30,i*.25).box(s*.44,.16,i*.25,.18,.32,.11,0x38293e);
        vb = torso;
        vb.box(s * .32, .52, 0, .15, .11, .59, 0xdba143);
        break;
      case "azure_jelly":
        for (let j = 0; j < 3; j++) vb.box(s * (.13 + j * .13), .23, .27 - j * .23, .07, .4, .08, 0xbde8ff);
        vb.box(s * .40, .46, 0, .18, .17, .52, 0x61e0ff);
        break;
      case "magma_wisp":
        vb.box(s * .23, .76, -.06, .16, .49, .21, 0xfa6327);
        vb.box(s * .11, .98, -.03, .16, .42, .21, 0xffb348);
        break;
      case "obsidian_guard":
        vb.box(s * .41, .82, 0, .35, .67, .48, 0x3e3049);
        vb.box(s * .37, 1.18, 0, .23, .26, .32, 0x976acf);
        vb.box(s * .22, .86, .08, .45, .27, .41, 0x622e59);
        break;
    }
  }
  if(id!=="lantern_cap")body.add(torso.toMesh({castShadow:true,receiveShadow:true,roughness:.78}));
  body.scale.setScalar(scale);
  g.add(body);
  return rig.bind(g,id);
}

function makeHpPopupSprite(text: string, color = "#ff7c6e"): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 96);
  ctx.font = "800 44px system-ui, 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(18, 12, 10, 0.9)";
  ctx.strokeText(text, 128, 48);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 48);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.75, 0.66, 1);
  return sprite;
}

function samara() {
  const v=new TunnelBuilder();
  v.box(0,0,0,.21,.26,.21,0xbd7434);
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const x=side*(.12+i*.145), y=.055*i, depth=.22+.51*Math.sin(i*Math.PI/8);
      v.box(x,y,0,.16,.085,depth,i<3?0x42936d:i<6?0x83ce78:0xe4dd83);
      v.box(x,y+.05,0,.16,.043,.065,0xffe196);
      v.box(x,y,-depth/2,.16,.08,.046,0xffcc67);
    }
    for(let i=0;i<11;i++)v.box(side*i*.034,-.1-i*.095,0,.055,.12,.055,0xe2ae61);
  }
  const mesh=v.toMesh({castShadow:true,receiveShadow:true});
  mesh.name="dream:samara";
  return mesh;
}

export class MinePlaybackScene {
  readonly group = new THREE.Group();
  private readonly envGroup = new THREE.Group();
  private readonly actorGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly lootGroup = new THREE.Group();

  private bgColor = new THREE.Color(0x1c1410);
  private report: ApiMineCombatReport | null = null;
  private isDemo = false;
  private demoZone: MineZoneKey = "shallow";
  private speedMul: 1 | 2 = 1;

  private stepIdx = 0;
  private stepTimer = 0;
  private finished = false;
  private currentHp = 100;
  private maxHp = 100;
  private encounterCursor = 0;

  private actors: Array<{
    botId: string;
    name: string;
    app: Appearance;
    root: THREE.Group;
    lungeHost: THREE.Group;
    enterDelay?:number;
    glide?:{wing:THREE.Mesh;age:number;start:THREE.Vector3};
    withdrawn?:boolean;
    immersion?:number;
    shock?:{start:number;kind:"surge"|"steam";side:number};
    pos: THREE.Vector3;
    target: THREE.Vector3;
    offset: THREE.Vector3;
    yaw: number;
    targetYaw: number;
    human: VoxelHumanRig | null;
    mascot: VoxelMascotRig | null;
    motion?: ReturnType<typeof bindLocomotion>;
    walkPhase: number;
    scale: number;
    pick: THREE.Group;
    hammer: THREE.Mesh;
    weapon: MineWeapon;
    blade?: THREE.Mesh;
    offhand?: THREE.Mesh;
    trail: THREE.Mesh;
    hp: number;
    maxHp: number;
    downed: boolean;
  }> = [];
  private monsterRoot: THREE.Group | null = null;
  private monsterPos = new THREE.Vector3(11.4, 0, 5.0);
  private monsterTarget = new THREE.Vector3(9.0, 0, 5.0);
  private motionTime = 0;
  private rubbleFall=1;
  private stones:THREE.Mesh[]=[];
  private won = true;
  private animateEnvironment?: (time: number) => void;
  private updateDistrict?:ReturnType<typeof expeditionField>;
  private sparks: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number }> = [];
  private popups: Array<{ sprite: THREE.Sprite; life: number }> = [];
  private lootMeshes: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  private lootSpawned = false;
  private playbackId = 0;
  private activeBotApp: Appearance = defaultAppearance();
  private partyAppearances: Record<string, unknown> = {};

  constructor() {
    this.group.name = "root:mine-playback";
    this.group.visible = false;
    this.group.add(this.envGroup, this.actorGroup, this.fxGroup, this.lootGroup);
  }

  getBackgroundColor(): THREE.Color|THREE.Texture {
    if(this.room?.district&&typeof document!=="undefined"){
      const {zone,act}=this.room;
      return backdrop(zone==="dream"?act==="树冠"?"sky":"wood":zone??"copper");
    }
    return this.bgColor;
  }

  private liveMode = false;
  private livePlaying = true;
  private liveTargetSec = 0;

  setSpeedMul(mul: 1 | 2): void {
    this.speedMul = mul;
  }

  private stepDuration(step: ApiMineCombatReport["playback"][number]): number {
    if(this.report?.leviathan && step.kind==="enter")return this.report.encounters.length?2.6:8;
    return step.kind === "boss" ? 3 : step.kind === "combat" ? 2.4 : 1.7;
  }

  private totalDuration(): number {
    const steps = this.report?.playback ?? [];
    let sum = 0;
    for (const s of steps) sum += this.stepDuration(s);
    return Math.max(0.1, sum);
  }

  private elapsedPlaySec(): number {
    const steps = this.report?.playback ?? [];
    let sum = 0;
    for (let i = 0; i < Math.min(this.stepIdx, steps.length); i++) {
      sum += this.stepDuration(steps[i]!);
    }
    return sum + this.stepTimer;
  }

  syncLiveProgress(progress01: number, running: boolean): void {
    if (!this.liveMode || !this.report) return;
    this.livePlaying = running;
    const total = this.totalDuration();
    this.liveTargetSec = Math.max(0, Math.min(1, progress01)) * total;
    let guard = 0;
    while (!this.finished && this.liveTargetSec - this.elapsedPlaySec() > 0.6 && guard < 120) {
      guard++;
      this.stepAdvance(0.25, this.motionTime + 0.25);
    }
  }

  setLiveMode(live: boolean): void {
    this.liveMode = live;
    if (!live) this.livePlaying = true;
  }

  isLiveMode(): boolean {
    return this.liveMode;
  }

  private room?:MineRoom;
  worldMinute=0;
  private followId?:string;
  private parked?:{x:number;z:number};
  private readonly lead=new THREE.Vector2();
  parkCamera(){
    if(!this.room?.district)return;
    this.parked={x:7-this.group.position.x,z:5-this.group.position.z};
    const x=this.room.district.map(r=>r.field!.room.x-this.parked!.x+7);
    const z=this.room.district.map(r=>r.field!.room.z-this.parked!.z+5);
    return {minX:Math.min(7,...x)-3,maxX:Math.max(7,...x)+3,minZ:Math.min(5,...z)-2,maxZ:Math.max(5,...z)+2};
  }
  resumeCamera(){this.parked=undefined}
  observeDistrict(room:MineRoom,rooms:MineRoom[],bots:{id:string;name:string;appearance?:unknown}[],focus?:string){
    const district=rooms.filter(r=>r.zone===room.zone&&r.field).map(r=>({...r}));
    const people=district.flatMap(r=>r.people.map(p=>({...p,track:p.journey})));
    for(const p of people){
      const landing=p.track?.landing;
      if(landing&&!district.some(r=>r.site===landing.room.id)){
        district.push({site:landing.room.id,field:landing,name:"",zone:room.zone,act:landing.act??room.act,
          links:[],unknown:0,capacity:0,remaining:0,stage:0,cleared:false,trapped:false,people:[]});
      }
      const target=district.find(r=>r.site===p.track?.rush);
      if(target)target.rush=true;
    }
    for(const r of district)if(r.gardenerByResident){
      const state=r.gardenerByResident[focus??r.people[0]?.id??""];
      r.gardenerState=state==="returned"||state==="loan"?state:"lost";
    }
    const terrainKey=JSON.stringify(district.map(r=>[r.field,r.nodes,r.act,r.stage,r.cleared,r.drained,r.lowered,r.remaining,r.rush,r.gardenerState,r.people.map(p=>p.journey?.via)]));
    this.observe({...room,district,terrainKey,layout:undefined,people},bots,focus);
  }
  private slide=0;
  private clash?:{id:string;start:number;result:string;helper?:string;rope:THREE.Mesh};
  hazard(id:string,kind:"surge"|"steam"){
    const actor=this.actors.find(a=>a.botId===id);
    if(!actor)return;
    actor.shock={start:this.motionTime,kind,side:this.room?.people.find(p=>p.id===id)?.arrival??-1};
  }
  private dragonStart?:number;
  private bay?:{root:THREE.Group;animate:(t:number)=>void;start:number;battle:boolean};
  private enterBay(battle:boolean,won=false){
    const root=new THREE.Group(),center=this.room!.field!.room;
    root.position.set(center.x,0,center.z);
    this.group.add(root);
    this.bay={root,animate:caldera(root,battle,won),start:this.motionTime,battle};
  }
  frameBay(camera:THREE.PerspectiveCamera){
    if(!this.bay&&this.arena&&!this.parked&&!this.reduceBattleMotion){
      const age=this.motionTime-this.arena.start;
      const weight=THREE.MathUtils.smoothstep(age,0,.86)*(1-THREE.MathUtils.smoothstep(age,4.05,5.08));
      const reach=this.arena.members.length>1||this.arena.enemy.startsWith("boss_")?5.2:3.9;
      const target=new THREE.Vector3(7,.65,5);
      const distance=camera.position.distanceTo(target);
      const min=reach/(Math.tan(camera.fov*Math.PI/360)*Math.min(1,camera.aspect));
      const push=weight*Math.max(0,Math.min(.34,1-min/distance));
      camera.position.lerp(target,push);
      camera.position.y-=push*2.8;
      const original=camera.quaternion.clone();
      camera.lookAt(target);
      camera.quaternion.slerp(original,1-weight);
      for(const hit of this.arena.hits){
        const t=age-hit.at;
        if(!hit.hold||t<0||t>.18)continue;
        const kick=Math.sin(t*52)*(1-t/.18)**2*(hit.kind==="finish"?.115:.068);
        camera.translateX(hit.kind==="counter"?-kick:kick);
        camera.translateY(-kick*.56);
      }
    }
    if(!this.bay)return;
    const {battle,start}=this.bay,t=this.motionTime-start;
    const pull=THREE.MathUtils.smoothstep(t,0,2.8);
    const zoom=Math.max(1,1.28/camera.aspect)*Math.tan(Math.PI*25/360)/Math.tan(camera.fov*Math.PI/360);
    const target=new THREE.Vector3(7,battle?2:1.7, battle?2:-.5);
    camera.position.set(-7+pull*5,battle?5.6:7,battle?24:26+7*pull).multiplyScalar(zoom).add(target);
    camera.lookAt(target);
  }
  private afterArena?:()=>void;
  private reduceBattleMotion=false;
  private liveScore?:{start:number;seconds:number};
  paceLiveEncounter(rounds=0){
    const battle=this.arena;
    if(!battle)return;
    const seconds=encounterSeconds(battle.enemy,battle.won,battle.members.map(m=>m.totalHpLost),rounds);
    this.liveScore={start:battle.start,seconds};
    return seconds;
  }
  get liveContact(){
    if(!this.liveScore||!this.arena)return;
    return this.motionTime-this.liveScore.start >= (this.arena.enemy==="chimney_wild"?3.55:2.7);
  }
  private battleFx?:THREE.Group;
  private readonly flashMaterials=new Set<THREE.MeshStandardMaterial>();
  private prepareBattleFx(){
    this.monsterRoot?.traverse(obj=>{
      if(obj instanceof THREE.Mesh&&obj.material instanceof THREE.MeshStandardMaterial&&
        obj.material.emissiveIntensity===0)this.flashMaterials.add(obj.material);
    });
    const fx=new THREE.Group();
    const glow=(color:number)=>new THREE.MeshBasicMaterial({
      color,transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false
    });
    const wave=new THREE.Mesh(new THREE.RingGeometry(.91,1,32),glow(0xff995b));
    wave.rotation.x=-Math.PI/2;
    fx.add(wave);
    for(const angle of [.74,-.74]){
      const cut=new THREE.Mesh(new THREE.OctahedronGeometry(1),glow(0xffefaa));
      cut.rotation.z=angle;
      fx.add(cut);
    }
    fx.visible=false;
    this.fxGroup.add(fx);
    this.battleFx=fx;
  }
  private arena?:{age:number;hits:ReturnType<typeof battleContacts>;bank?:ReturnType<typeof fordFormation>;start:number;enemy:string;members:Pick<ApiPartyExpeditionMemberReport,"botId"|"totalHpLost"|"fainted">[];won:boolean};
  surround(enemy:string,members:NonNullable<MinePlaybackScene["arena"]>["members"],won:boolean){
    if(!this.room||!members.length)return;
    this.endIncident();
    this.disposeMonster();
    if(enemy==="chimney_wild"&&this.room.district)this.enterBay(true,won);
    else if(enemy==="chimney_wild")this.dragon(true);
    else{
      const monster=this.room.zone==="dream"
        ? buildVoxelMonster({id:enemy,isBoss:enemy.startsWith("boss_")},this.room.act==="树冠"?"wt_canopy":this.room.act==="树心"?"wt_heart":"wt_roots")
        : faunaModel(enemy);
      if(!monster)return;
      this.monsterRoot=monster;
      this.actorGroup.add(monster);
    }
    if(this.room.district){
      const center=this.room.field!.room;
      for(const a of this.actors){
        const track=this.room.people.find(p=>p.id===a.botId)?.track;
        const point=track?trackAt(track,this.worldMinute):center;
        a.pos.set(point.x,0,point.z);
      }
    }
    this.reduceBattleMotion=typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(this.monsterRoot)this.prepareBattleFx();
    const bank=this.room.district&&this.room.site==="ford"
      ?fordFormation(this.room.field!.room,members.length):undefined;
    const hits=enemy==="chimney_wild"?[]:battleContacts(members,won);
    this.arena={start:this.motionTime,age:0,hits,enemy,members,won,bank};
  }
  private arenaFrame(dt:number){
    const battle=this.arena!;
    const {enemy,members,won}=battle;
    const age=battle.age;
    const dragon=enemy==="chimney_wild",golem=enemy==="boss_crystal_golem",crab=enemy==="boss_frost_crab",wyrm=enemy==="boss_core_wyrm";
    const boss=golem||crab||wyrm;
    const impact=dragon?3.55:2.7;
    const hit=(t:number)=>age>=t&&age-dt<t;
    const pulse=Math.max(0,1-Math.abs(age-impact)/.42);
    const wind=Math.max(0,1-Math.abs(age-impact+.42)/.44);
    const center=this.room?.district&&this.room.field!.room;
    const cx=battle.bank?.x??center?.x??(dragon?8:7),cz=this.bay?center!.z-2:center?.z??(dragon?3.6:4.8);
    const mon=this.monsterRoot;
    if(mon){
      const death=won?THREE.MathUtils.smoothstep(age,3.61+.14*(members.length-1),4.58):0;
      const size=(crab?1.52:golem?1.12:wyrm?1.35:1.22)*Math.min(1,age*3);
      mon.scale.setScalar(size*(won?1-THREE.MathUtils.smoothstep(age,4.58,4.92):1));
      const slot=Math.max(0,members.findIndex(m=>m.totalHpLost>0));
      const angle=battle.bank?.angle(slot)??arenaAngle(slot,members.length);
      mon.position.set(cx,0,cz);
      mon.rotation.set(0,Math.atan2(Math.sin(angle),.81*Math.cos(angle)),0);
      let strike=0,glint=0,direction=angle;
      for(const hit of battle.hits){
        const t=age-hit.at;
        if(hit.kind==="counter"||t<0||t>=.19)continue;
        const strength=(1-t/.19)**2;
        // Keep silhouettes readable through a party volley.
        glint=Math.max(glint,strength*(hit.hold?(hit.kind==="finish"?.78:.6):.18));
        if(strength>strike){
          strike=strength;
          direction=battle.bank?.angle(hit.slot)??arenaAngle(hit.slot,members.length);
        }
      }
      for(const mat of this.flashMaterials){
        mat.emissive.setHex(0xffedd6);
        mat.emissiveIntensity=this.reduceBattleMotion?0:glint;
      }
      mon.userData.attack(age-impact,strike,this.reduceBattleMotion,death);
      const fx=this.battleFx;
      if(fx){
        fx.visible=strike>0||pulse>0||wind>0;
        fx.position.set(cx,0,cz);
        const wave=fx.children[0] as THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>;
        wave.position.y=.12;
        wave.scale.setScalar(age<impact?1.7-.65*wind:1+(1-pulse)*2.4);
        wave.material.opacity=age<impact?.62*wind:.9*pulse;
        for(let i=1;i<=2;i++){
          const cut=fx.children[i] as THREE.Mesh<THREE.OctahedronGeometry,THREE.MeshBasicMaterial>;
          const reach=boss?1.15:.8;
          cut.position.set(Math.sin(direction)*reach,1.08,.81*Math.cos(direction)*reach);
          cut.rotation.y=direction;
          cut.rotation.order="YXZ";
          cut.scale.set((i===1?1.42:.8)*strike,.105*strike,.08*strike);
          cut.material.opacity=this.reduceBattleMotion?.36*strike:strike;
        }
      }
    }
    if(hit(impact)&&dragon){
      for(let i=0;i<14;i++){
        const a=i*Math.PI/7;
        this.spawnSparks(cx+Math.cos(a)*1.52, .74,cz+Math.sin(a)*1.28,0x8eeaff,2);
      }
    }
    if(won&&hit(4.61))this.spawnSparks(cx,.8,cz,0xffde91,15);
  }
  private surroundActor(a:MinePlaybackScene["actors"][number],dt:number,index:number){
    const battle=this.arena!;
    const {enemy,members,won}=battle;
    const age=battle.age;
    const dragon=enemy==="chimney_wild",boss=enemy.startsWith("boss_");
    const slot=members.findIndex(m=>m.botId===a.botId);
    const member=members[slot];
    const center=this.room?.district&&this.room.field!.room;
    const cx=battle.bank?.x??center?.x??(dragon?8:7),cz=this.bay?center!.z-2:center?.z??(dragon?3.6:4.8);
    const radius=boss?2.86:2.13;
    const angle=battle.bank?.angle(slot)??arenaAngle(slot,members.length);
    const end=age>5.1;
    const phase=THREE.MathUtils.clamp((age-(dragon?1.5:.68)-.14*slot)/3.56,0,1);
    const hurt=!!member?.totalHpLost;
    const q=swing(a.weapon,minePose({kind:boss?"boss":"combat",label:"",hpDelta:hurt?-1:0},phase,won),phase);
    const tx=member?(dragon&&!center?7.4:cx+Math.sin(angle)*radius):[3.3,4.8,10.9,11.8][index]!;
    const tz=member?(dragon&&!center?5.38:cz+Math.cos(angle)*radius*.81):dragon?7.5:3.45;
    a.target.set(tx,0,tz);
    if(this.bay){
      a.target.set(cx+(slot-(members.length-1)/2)*1.45,0,center!.z+.7* Math.max(0,1-Math.abs(age-3.55)*3));
      if(age<=dt+.001)a.pos.copy(a.target);
    }else if(center&&age>4.35&&!member?.fainted){
      const track=this.room?.people.find(p=>p.id===a.botId)?.track;
      const back=track?trackAt(track,this.worldMinute):center;
      a.target.set(back.x,0,back.z);
    }
    const d=a.target.clone().sub(a.pos);
    const move=Math.min(dt*5,d.length());
    if(move)a.pos.addScaledVector(d.normalize(),move);
    const yaw=Math.atan2(cx-a.pos.x,cz-a.pos.z);
    const facing=!this.bay&&move&&d.length()>.01?Math.atan2(d.x,d.z):yaw;
    a.yaw+=Math.atan2(Math.sin(facing-a.yaw),Math.cos(facing-a.yaw))*(1-Math.exp(-dt*13));
    const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const active=!!member&&!end&&phase<.99&&!(member.fainted&&age>3);
    a.root.visible=true;
    a.root.rotation.set(0,a.yaw,0);
    a.root.position.copy(a.pos);
    if(active)a.root.position.addScaledVector(forward,q.surge*.65);
    if(member&&!dragon&&age>2.31&&age<3.15&&!this.reduceBattleMotion){
      const dodge=Math.sin(Math.PI*(age-2.31)/.84);
      const recoil=age<2.7?0:Math.max(0,1-Math.abs(age-2.82)/.22);
      if(hurt&&age>=2.7&&age-dt<2.7)
        this.spawnSparks(a.pos.x+forward.x*.32,1,a.pos.z+forward.z*.32,0xff8057,9);
      if(hurt){
        a.root.position.addScaledVector(forward,-.54*recoil);
        a.root.rotation.x=-.26*recoil;
      }else{
        a.root.position.addScaledVector(forward,-.64*dodge);
        a.root.position.y+=.24*dodge;
        a.root.rotation.z=.18*dodge;
      }
    }
    if(member?.fainted)a.root.rotation.z=Math.min(1.22,Math.max(0,(age-3)*3));
    a.pick.visible=a.hammer.visible=false;
    if(a.blade)a.blade.visible=active;
    a.motion?.advance(dt,this.motionTime,move/a.scale,0,0,.7,active&&!move?q.pose:undefined);
    this.holdWeapon(a,q,phase);
    a.trail.visible=active&&q.strike>.08;
    if(a.trail.visible){
      a.trail.position.copy(a.pos).addScaledVector(forward,1.58);
      a.trail.position.y=1;
      a.trail.rotation.set(.38,yaw-Math.PI/2,0,"YXZ");
      a.trail.scale.setScalar(q.strike);
      this.styleTrail(a,q.strike);
    }
    if(active&&dt>0&&!this.reduceBattleMotion){
      for(const beat of won?[beats.first,beats.finish]:[beats.first]){
        const contact=(dragon?1.5:.68)+.14*slot+3.56*beat;
        if(age>=contact&&age-dt<contact)this.spawnSparks(cx-forward.x*.66,1,cz-forward.z*.66,0xffcf76,6);
      }
    }
    if(end){a.root.rotation.z=0;a.enterDelay=0;a.root.visible=!member?.fainted;}
  }
  dragon(battle:boolean){
    if(this.room?.site!=="chimney")return;
    if(this.room.district){
      if(!battle&&!this.arena){
        this.disposeMonster();
        this.enterBay(false);
        this.dragonStart=this.motionTime;
      }
      return;
    }
    this.disposeGroup(this.envGroup);
    this.animateEnvironment=buildLeviathan(this.envGroup,battle);
    this.dragonStart=this.motionTime;
  }
  private endIncident(){
    if(!this.clash)return;
    const {id,rope}=this.clash;
    const actor=this.actors.find(a=>a.botId===id);
    if(actor)actor.root.rotation.z=0;
    this.actorGroup.remove(rope);
    rope.geometry.dispose();
    (rope.material as THREE.Material).dispose();
    this.clash=undefined;
  }
  incident(id:string,enemy:string,result:string,helper?:string,hpLost?:number){
    if(this.room?.district){
      this.surround(enemy,[{botId:id,totalHpLost:hpLost??(result==="win"?0:1),fainted:result==="lose"},
        ...helper?[{botId:helper,totalHpLost:0}]:[]],result==="win");
      return;
    }
    const mon=faunaModel(enemy);
    if(!this.room||!mon)return;
    this.endIncident();
    this.disposeMonster();
    this.monsterRoot=mon;
    const rope=new THREE.Mesh(new THREE.BoxGeometry(1,.06,.06),new THREE.MeshBasicMaterial({color:0xffcd76}));
    rope.visible=false;
    this.actorGroup.add(mon,rope);
    this.clash={id,start:this.motionTime,result,helper,rope};
  }
  observe(room:MineRoom,bots:{id:string;name:string;appearance?:unknown}[],focus?:string){
    this.followId=focus;
    const same=this.room?.site===room.site&&this.room.terrainKey===room.terrainKey&&this.room.layout?.span===room.layout?.span&&this.room.layout?.seam===room.layout?.seam&&this.room.counts?.join()===room.counts?.join()&&this.room.deposits?.join()===room.deposits?.join();
    if(this.arena&&(same||room.district&&this.room?.district&&room.site===this.room.site)){
      this.afterArena=()=>this.observe(room,bots,focus);
      return;
    }
    const old=new Map(same?this.actors.map(a=>[a.botId,a.pos.clone()] as const):[]);
    const ids=room.people.map(p=>p.id);
    const crossing=!same&&this.room&&room.links.includes(this.room.site);
    const flights=new Map(same?this.actors.flatMap(a=>a.glide?[[a.botId,{age:a.glide.age,start:a.glide.start,delay:a.enterDelay}] as const]:[]):[]);
    const arrivals=new Set(room.act==="树冠" ? same ? ids.filter(id=>!old.has(id)) :
      crossing&&focus ? this.room?.people.map(p=>p.id) : [] : []);
    if(same&&this.room?.drained===room.drained&&this.room?.lowered===room.lowered&&this.room?.stage===room.stage&&this.room.remaining===room.remaining&&this.room.cleared===room.cleared&&this.room.trapped===room.trapped&&
       this.actors.length===ids.length&&this.actors.every((a,i)=>a.botId===ids[i]&&a.weapon===(room.people[i]?.weapon??"长剑"))){
      this.room=room;
      return;
    }
    const members=room.people.map(p=>({botId:p.id,weapon:p.weapon,name:bots.find(b=>b.id===p.id)?.name??p.id,hpBefore:p.hp,hpAfter:p.hp,totalHpLost:0,victory:true,gained:[]}));
    const site=room.site;
    const report:ApiMineCombatReport={zone:"浅岩铜脉区",floor:0,floorName:room.name,time:0,day:0,
      partyMembers:members,hpBefore:members[0]?.hpBefore??100,hpAfter:100,totalHpLost:0,summary:room.name,
      victory:true,gained:[],encounters:[],playback:[{kind:"enter",label:room.name}]};
    const ore=room.capacity?room.remaining/room.capacity:undefined;
    if(room.zone==="dream"){
      report.zone="世界树·"+room.act;
    }else if(room.zone==="vent"){
      report.zone="海底热泉区";
      report.thermal={site:site as NonNullable<ApiMineCombatReport["thermal"]>["site"],ore,cleared:site==="eel"&&room.cleared};
    }else if(room.zone==="blue"){
      report.zone="幽蓝矿渊区";
      if(site==="blue"||site==="pump"||site==="wheel")report.passage={site,drained:!!room.drained,lowered:!!room.lowered};
      else report.lake={site:site as NonNullable<ApiMineCombatReport["lake"]>["site"],ore,cleared:site==="crab"&&room.cleared};
    }else if(site==="ford")report.ford={stage:room.stage,chalk:""};
    else if(site==="camp")report.shallowScene={kind:site,stage:room.stage};
    else if(site==="west"||site==="copper")report.shallowScene={kind:site,remaining:room.remaining,capacity:room.capacity};
    else if(site==="nest")report.shallowScene={kind:site,cleared:room.cleared};
    else report.passage={site:site as NonNullable<ApiMineCombatReport["passage"]>["site"],drained:false,lowered:false};
    const fall=same&&room.trapped?(this.room?.trapped?this.rubbleFall:0):1;
    const cleared=same&&this.room?.trapped&&!room.trapped;
    this.loadReport(report,bots.find(b=>b.id===ids[0])?.appearance,{district:!!room.district,partyAppearances:Object.fromEntries(bots.map(b=>[b.id,b.appearance]))});
    this.rubbleFall=fall;
    if(cleared)this.spawnSparks(2.15,.35,5.1,0xb89c88,10);
    if(room.trapped)for(let i=0;i<12;i++){
      const rock=new TunnelBuilder();
      rock.box(0,0,0,.64,.61,.56,[0x73606a,0x51495c,0x89757a][i%3]!);
      const mesh=rock.toMesh({castShadow:true,receiveShadow:true});
      mesh.position.set(1.8+(i%2)*.49,.29+Math.floor(i/5)*.46,4.25+(i%5)*.42);
      mesh.userData.rest=mesh.position.y;
      this.stones.push(mesh);
      this.envGroup.add(mesh);
    }
    this.room=room;
    if(!ids.length)this.clearDynamicGroups();
    else if(room.district&&!room.zone){
      for(const actor of this.actors){
        if(isHeadworks(room.site))this.addContactShadow(actor.root);
        const beam=new THREE.PointLight(0xffbf78,1.85,4.9);
        beam.name="miner-lamp";
        beam.position.set(.42,.92,1.21);
        actor.root.add(beam);
      }
    }
    if(!room.district&&room.capacity && room.remaining){
      const count=Math.min(5,Math.ceil(room.remaining/4));
      const tint=room.zone==="blue"?0x9cd3ed:room.zone==="vent"?0xffd454:0xe98242;
      for(let k=0;k<count;k++){
        const vein=new TunnelBuilder();
        for(let j=0;j<3;j++){
          const h=j===1?.62:.36;
          vein.box((j-1)*.24,h/2,j===1?0:.12,.25,h,.32,j===1?tint:0x756052);
        }
        const cluster=vein.toMesh({castShadow:true,receiveShadow:true});
        cluster.position.set(4.9+k*1.05,.08,3.05);
        this.envGroup.add(cluster);
      }
    }
    if(!room.district&&room.zone!=="dream"){
      tunnel(this.envGroup,-1);
      if(room.east??(site!=="ford"||room.stage===2))tunnel(this.envGroup,1);
    }
    if(room.district){
      this.disposeGroup(this.envGroup);
      this.animateEnvironment=undefined;
      this.updateDistrict=expeditionField(this.envGroup,room.district,getZoneTheme,g=>this.disposeGroup(g));
    }else if(room.layout){
      this.disposeGroup(this.envGroup);
      this.animateEnvironment=undefined;
      this.envGroup.add(copperGallery(room.layout.span,room.layout.seam,room.counts??[],room.deposits));
      this.envGroup.add(new THREE.HemisphereLight(0xffefd4,0xeac1b8,1.55));
    }
    this.slide=!room.layout&&crossing?-(room.people.find(p=>p.id===focus)?.arrival??-1)*1.7:0;
    for(const [index,a] of this.actors.entries()){
      const right=room.people.find(p=>p.id===a.botId)?.arrival===1;
      a.enterDelay=old.has(a.botId)?0:[.42,.86,0,1.28][index]??0;
      if(ids.length<3)a.enterDelay=old.has(a.botId)?0:index*.43;
      const rear=room.people.find(p=>p.id===a.botId)?.fromCopper;
      a.pos.copy(old.get(a.botId)??(rear?new THREE.Vector3(7,0,1.8):new THREE.Vector3(right?12.2:1.8,0,5.1)));
      const continuing=flights.get(a.botId);
      if(room.district){a.enterDelay=0;continue}
      if(room.layout)a.enterDelay=0;
      if(arrivals.has(a.botId)||continuing){
        const wing=samara();
        wing.visible=false;
        this.actorGroup.add(wing);
        if(continuing)a.enterDelay=continuing.delay;
        a.glide={wing,age:continuing?.age??0,start:continuing?.start??new THREE.Vector3(index%2?12:2,2.5,4+index*.7)};
      }else if(room.zone==="dream"&&!same){
        a.enterDelay=0;
        a.pos.set([6.6,4.25,8.5,5.6][index]!,0,[5.7,6.45,3.6,3.2][index]!);
      }
    }
  }
  loadReport(
    report: ApiMineCombatReport,
    rawAppearance: unknown,
    opts?: { isDemo?: boolean; demoZone?: MineZoneKey; partyAppearances?: Record<string, unknown>; live?: boolean; district?:boolean },
  ): void {
    this.room=undefined;
    this.afterArena=undefined;
    this.arena=undefined;
    this.dragonStart=undefined;
    this.stones=[];
    this.clash=undefined;
    this.group.position.set(0,0,0);
    this.slide=0;
    this.report = report;
    this.isDemo = Boolean(opts?.isDemo);
    this.liveMode = Boolean(opts?.live);
    this.livePlaying = true;
    this.liveTargetSec = 0;
    this.demoZone = (this.isDemo && opts?.demoZone) || zoneToKey(report.zone);
    this.activeBotApp = normalizeAppearance(rawAppearance) ?? defaultAppearance();
    this.partyAppearances = opts?.partyAppearances ?? {};
    this.updateDistrict=undefined;
    if(!opts?.district)this.buildEnvironment(this.demoZone);
    this.replay();
  }

  replay(): void {
    if (!this.report) return;
    this.clearDynamicGroups();
    this.stepIdx = 0;
    this.stepTimer = 0;
    this.finished = false;
    this.encounterCursor = 0;
    this.lootSpawned = false;
    this.maxHp = Math.max(100, this.report.hpBefore || 100);
    this.currentHp = this.report.hpBefore ?? 100;
    this.spawnPartyActors();
    this.enterStep(0);
  }

  getHudState(): MinePlaybackHudState {
    const steps = this.report?.playback ?? [];
    const step = steps[Math.min(this.stepIdx, Math.max(0, steps.length - 1))];
    const partyStatus = this.actors.length > 1
      ? this.actors.map((a) => ({
          botId: a.botId,
          name: a.name,
          hp: Math.max(0, Math.round(a.hp)),
          maxHp: a.maxHp,
          downed: a.downed,
        }))
      : undefined;
    return {
      active: Boolean(this.report),
      isDemo: this.isDemo,
      demoZone: this.demoZone,
      report: this.report,
      stepIndex: steps.length ? Math.min(this.stepIdx + 1, steps.length) : 0,
      totalSteps: steps.length,
      stepLabel: step?.label ?? "准备下井",
      stepDetail: (step?.detail || this.report?.summary || "")+(this.report?.ford?.chalk?" · 粉笔字："+this.report.ford.chalk:""),
      currentHp: Math.max(0, Math.round(this.currentHp)),
      maxHp: this.maxHp,
      ...(partyStatus ? { partyStatus } : {}),
      speedMul: this.speedMul,
      finished: this.finished,
    };
  }

  private buildEnvironment(zoneKey: MineZoneKey): void {
    this.disposeGroup(this.envGroup);
    const theme = getZoneTheme(zoneKey);
    this.bgColor.setHex(theme.bg);
    const ford=this.report?.ford;
    const room=this.report?.shallowScene;
    const passage=this.report?.passage;
    if(ford||room||passage)this.bgColor.setHex(0x142030);
    const lake=this.report?.lake;
    if(lake)this.bgColor.setHex(0x101d32);
    const thermal=this.report?.thermal;
    if(thermal)this.bgColor.setHex(0x101e29);
    this.animateEnvironment = ford ? buildFord(this.envGroup,ford.stage,!!ford.chalk)
      : this.report?.leviathan ? buildLeviathan(this.envGroup,!!this.report.encounters.length)
      : thermal ? buildThermal(this.envGroup,thermal)
      : lake ? buildLake(this.envGroup,lake)
      : passage ? buildPassage(this.envGroup,passage)
      : room ? buildShallow(this.envGroup,room) : buildDiorama(this.envGroup, zoneKey, theme);
  }

  private formationOffsets(count: number): THREE.Vector3[] {
    if (count <= 1) return [new THREE.Vector3(0, 0, 0)];
    if (count === 2) return [new THREE.Vector3(0, 0, -0.58), new THREE.Vector3(-0.42, 0, 0.58)];
    if (count === 3) return [new THREE.Vector3(0.12, 0, -0.78), new THREE.Vector3(-0.36, 0, 0), new THREE.Vector3(0.04, 0, 0.78)];
    return [
      new THREE.Vector3(0.15, 0, -0.95),
      new THREE.Vector3(-0.45, 0, -0.32),
      new THREE.Vector3(-0.45, 0, 0.32),
      new THREE.Vector3(0.15, 0, 0.95),
    ];
  }

  private addContactShadow(root:THREE.Group){
    for(const radius of [.54,.37]){
      const shadow=new THREE.Mesh(new THREE.CircleGeometry(radius,16),
        new THREE.MeshBasicMaterial({color:0x180f20,transparent:true,opacity:.29,depthWrite:false}));
      shadow.rotation.x=-Math.PI/2;
      shadow.scale.y=.71;
      shadow.position.y=.024;
      root.add(shadow);
    }
  }

  private createActorRig(
    botId: string,
    name: string,
    app: Appearance,
    offset: THREE.Vector3,
    hpBefore: number,
    weapon:MineWeapon="长剑",
  ) {
    const root = new THREE.Group();
    const lungeHost = new THREE.Group();
    let human: VoxelHumanRig | null = null;
    let mascot: VoxelMascotRig | null = null;
    let motion: ReturnType<typeof bindLocomotion> | undefined;
    const host = new THREE.Group();
    let totalVoxels = 30;
    if (app.body === "orca") {
      const rig = createVoxelOrcaRig(app);
      mascot = rig;
      totalVoxels = rig.totalHeightVoxels;
      host.add(rig.root);
    } else if (app.body === "crab") {
      const rig = createVoxelCrabRig(app);
      mascot = rig;
      totalVoxels = rig.totalHeightVoxels;
      host.add(rig.root);
    } else {
      const rig = createVoxelHumanRig(app);
      human = rig;
      motion = bindLocomotion(rig, gaitFor(app, rig));
      totalVoxels = rig.totalHeightVoxels;
      host.add(rig.root);
    }
    const worldH = Math.max(1.1, Math.min(2.8, app.worldHeight || 1.85));
    const scale = worldH / Math.max(10, totalVoxels);
    host.scale.setScalar(scale);
    const rig = human ?? mascot!;
    const pick = createVoxelTool("采矿", app.voxelStyle ?? "outline")!;
    pick.visible = false;
    rig.toolAnchor.add(pick);
    const mallet=new TunnelBuilder();
    mallet.box(0,0,1.7,.72,.72,5.6,0xaa6434);
    mallet.box(0,0,4.35,2.5,2.1,2,0x687888);
    mallet.box(0,0,4.35,1.4,2.22,2.12,0xe0a458);
    const hammer=mallet.toMesh({castShadow:true,receiveShadow:true});
    hammer.scale.setScalar(1.42);
    hammer.visible=false;
    rig.toolAnchor.add(hammer);
    const blade=human?weaponMesh(weapon):undefined;
    if(blade)rig.toolAnchor.add(blade);
    const offhand=human&&weapon==="双刃"?weaponMesh(weapon):undefined;
    if(human&&offhand){
      offhand.position.copy(human.leftPropAnchor.position);
      human.leftPropAnchor.parent!.add(offhand);
    }
    if (mascot) {
      pick.scale.setScalar(0.61);
      pick.rotation.y = mascot.isSideProfile ? -Math.PI / 2 : Math.PI / 2;
      if (mascot.isSideProfile) mascot.root.scale.x = -1;
    }
    const trail = human?weaponTrail(weapon):pulseTrail(app.body);
    this.fxGroup.add(trail);
    lungeHost.add(host);
    root.add(lungeHost);
    const pos = new THREE.Vector3((this.report?.ford?.crossing==="west"?11.4:1.6) + offset.x, 0, 5.0 + offset.z);
    const target = new THREE.Vector3(5.4 + offset.x, 0, 5.0 + offset.z);
    root.position.copy(pos);
    root.rotation.set(0, Math.PI * 0.5, 0);
    this.actorGroup.add(root);
    return {
      botId,
      name,
      app,
      root,
      lungeHost,
      pos,
      target,
      offset,
      yaw: Math.PI * 0.5,
      targetYaw: Math.PI * 0.5,
      human,
      mascot,
      motion,
      walkPhase: 0,
      scale,
      pick,
      hammer,
      blade,
      weapon,offhand,
      trail,
      hp: hpBefore,
      maxHp: Math.max(100, hpBefore || 100),
      downed: false,
    };
  }

  private spawnPartyActors(): void {
    this.motionTime = 0;
    this.won = true;
    const members = this.report?.partyMembers;
    if (members && members.length > 1) {
      const capped = members.slice(0, 4);
      const offsets = this.formationOffsets(capped.length);
      this.actors = capped.map((m, i) => {
        const rawApp = m.appearance ?? this.partyAppearances[m.botId];
        const app = normalizeAppearance(rawApp) ?? this.activeBotApp;
        return this.createActorRig(m.botId, m.name, app, offsets[i]!, m.hpBefore,m.weapon);
      });
    } else {
      this.actors = [
        this.createActorRig(
          members?.[0]?.botId ?? "solo",
          members?.[0]?.name ?? "居民",
          this.activeBotApp,
          new THREE.Vector3(0, 0, 0),
          this.report?.hpBefore ?? 100,
          members?.[0]?.weapon??this.report?.weapon,
        ),
      ];
    }
  }

  private enterStep(idx: number): void {
    const steps = this.report?.playback ?? [];
    if (idx >= steps.length) {
      this.finished = true;
      return;
    }
    this.stepIdx = idx;
    this.stepTimer = 0;
    for (const actor of this.actors) {
      actor.trail.visible = false;
      actor.pick.visible = false;
      if (actor.blade) actor.blade.visible = false;
      if (!actor.downed) actor.lungeHost.position.set(0, 0, 0);
    }

    const step = steps[idx]!;
    if (step.kind === "enter") {
      for (const actor of this.actors) {
        if(this.report?.leviathan){
          actor.target.set(6+actor.offset.x,0,6.35+actor.offset.z);
          actor.targetYaw=Math.PI;
          continue;
        }
        const ford=this.report?.ford;
        const x=ford?.crossing==="east"?9.45:ford?(this.report?.encounters.length?2:4.55):5.4;
        actor.target.set(x + actor.offset.x, 0, 5.0 + actor.offset.z);
        actor.targetYaw = ford?.crossing==="west"?-Math.PI*.5:Math.PI*.5;
      }
    } else if (step.kind === "combat" || step.kind === "boss") {
      this.disposeMonster();
      const enc = this.report?.encounters[this.encounterCursor];
      this.encounterCursor += 1;
      this.won = enc?.won ?? this.report?.victory ?? true;
      const mon = this.report?.leviathan ? new THREE.Group() : buildVoxelMonster(enc, this.demoZone);
      const bank = !!this.report?.ford;
      this.monsterPos.set(bank ? 4.75 : 11.4, 0, 5.0);
      mon.userData.longBody = enc?.id === "chimney_wild";
      mon.userData.crystalCrab = enc?.id === "boss_frost_crab";
      mon.userData.thermalEel = enc?.id === "boss_core_wyrm";
      this.monsterTarget.set(bank ? 4.25 : mon.userData.crystalCrab ? 9.45 : mon.userData.longBody ? 9.52 : 9, 0, 5.0);
      mon.position.copy(this.monsterPos);
      mon.rotation.y = -Math.PI * (mon.userData.fauna ? 0.21 : 0.33);
      this.monsterRoot = mon;
      this.actorGroup.add(mon);
      for (const actor of this.actors) {
        if (actor.downed) {
          actor.target.copy(actor.pos);
          continue;
        }
        actor.target.set((bank ? 1.85 : 6.4) + actor.offset.x, 0, (this.report?.leviathan?5.65:5.0) + actor.offset.z);
        actor.targetYaw = Math.PI * 0.5;
      }
    } else if (step.kind === "mine") {
      this.disposeMonster();
      for (const actor of this.actors) {
        if (actor.downed) {
          actor.target.copy(actor.pos);
          continue;
        }
        actor.target.set(
          vein.x - (actor.mascot ? 1.48 : 0.95) + actor.offset.x * 0.55,
          0,
          vein.z + (actor.mascot ? 0.46 : 0.75) + actor.offset.z * 0.45,
        );
        actor.targetYaw = Math.PI;
      }
    } else if (step.kind === "loot") {
      this.disposeMonster();
      const isRecoveryStep = (step.hpDelta ?? 0) > 0 ||
        Boolean(step.memberHpDeltas && Object.values(step.memberHpDeltas).some((v) => v > 0));
      for (const actor of this.actors) {
        const myDelta = step.memberHpDeltas?.[actor.botId] ?? step.hpDelta ?? 0;
        if (actor.downed && myDelta <= 0) {
          actor.target.copy(actor.pos);
          continue;
        }
        if (myDelta > 0) actor.target.copy(actor.pos);
        else actor.target.set(5.6 + actor.offset.x, 0, 5.2 + actor.offset.z);
        actor.targetYaw = 0;
      }
      if (!isRecoveryStep) this.spawnLootItems();
    } else if (step.kind === "exit") {
      this.disposeMonster();
      for (const actor of this.actors) {
        if (actor.downed) {
          actor.target.copy(actor.pos);
          continue;
        }
        actor.target.set((this.report?.ford?1.6:11.8) + actor.offset.x * 0.6, 0, 4.8 + actor.offset.z * 0.7);
        actor.targetYaw = Math.PI * 0.5;
      }
    } else if (step.kind === "faint") {
      if (this.won) this.disposeMonster();
      for (const actor of this.actors) {
        actor.target.copy(actor.pos);
        if (!step.downedIds || step.downedIds.includes(actor.botId)) {
          actor.downed = true;
          actor.targetYaw = 0.48;
        }
      }
    }
  }

  private spawnLootItems(): void {
    if (this.lootSpawned || !this.report) return;
    this.lootSpawned = true;
    const gained = this.report.gained.slice(0, 3);
    const playback = this.playbackId;
    for (let i = 0; i < gained.length; i++) {
      const raw = gained[i]!;
      const baseName = raw.split("×")[0]!.trim();
      const itemId = MINE_LOOT_NAME_TO_ID[baseName] ?? "copper_ore";
      const url = apiUrl(`/assets/items/${encodeURIComponent(itemId)}.png`);
      const targetX = 7.7 + (i - (gained.length - 1) / 2) * 1.16;
      void createExtrudedItemMesh(url, 0.8)
        .then((mesh) => {
          if (playback !== this.playbackId) {
            (mesh.material as THREE.Material).dispose();
            return;
          }
          mesh.position.set(targetX, 1.1, 4.95);
          mesh.rotation.x = -0.22;
          const material = mesh.material as THREE.MeshStandardMaterial;
          material.emissive.setHex(0xffe3af);
          material.emissiveIntensity = 0.1;
          this.lootGroup.add(mesh);
          this.lootMeshes.push({ mesh, baseY: 1.1, phase: i * 1.4 });
        })
        .catch(() => {
          // 忽略图标加载异常
        });
    }
  }

  private spawnSparks(x: number, y: number, z: number, col: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.11, 0.11),
        new THREE.MeshBasicMaterial({ color: col }),
      );
      m.position.set(x, y, z);
      this.fxGroup.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.5 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 3.2,
        life: 0.65 + Math.random() * 0.35,
      });
    }
  }

  update(dt: number, elapsedSec: number): void {
    if(this.arena&&this.liveScore)dt*=5.1/this.liveScore.seconds;
    else if(this.room?.district)dt*=this.speedMul;
    if(this.room?.district&&this.dragonStart!==undefined){
      const age=this.motionTime-this.dragonStart;
      if(age>=8){
        this.dragonStart=undefined;
        this.disposeMonster();
      }
    }else if(this.dragonStart!==undefined&&this.motionTime-this.dragonStart>8){
      this.dragonStart=undefined;
      this.buildEnvironment(this.demoZone);
      tunnel(this.envGroup,-1);
      if(this.room?.east)tunnel(this.envGroup,1);
    }
    this.animateEnvironment?.(this.dragonStart!==undefined?this.motionTime-this.dragonStart:this.report?.leviathan?this.motionTime:elapsedSec);
    if(this.room){
      this.motionTime+=dt;
      this.updateSparks(dt);
      this.rubbleFall+=dt;
      this.stones.forEach((rock,i)=>{
        const p=Math.min(1,Math.max(0,(this.rubbleFall-i*.032)/.42));
        rock.position.y=rock.userData.rest+3.5*(1-p*p);
        rock.rotation.z=(1-p)*2+i*.21;
        if(i%4===0&&p===1&&this.rubbleFall-dt<.42+i*.032)
          this.spawnSparks(rock.position.x,.35,rock.position.z,0xb69780,4);
      });
      this.slide*=Math.exp(-dt*5);
      this.group.position.x=this.slide;
      let focusHeight=0;
      if(this.room.district){
        const track=this.room.people.find(p=>p.id===this.followId)?.track;
        const point=this.bay?this.room.field!.room:this.parked??(track?trackAt(track,this.worldMinute):this.room.field!.room);
        if(this.bay)this.bay.animate(this.motionTime-this.bay.start);
        // Frame the next bend without moving the transparency cutout off the resident.
        const follow=track?.landing&&!this.parked&&!this.bay&&!this.arena&&!this.clash;
        if(follow){
          const ahead=trackAt(track,this.worldMinute+(track.end-track.start)*.14);
          const dx=ahead.x-point.x,dz=ahead.z-point.z;
          const gain=Math.min(.68,1.65/Math.max(.001,Math.hypot(dx,dz)));
          const ease=1-Math.exp(-4*dt);
          this.lead.x+=(dx*gain-this.lead.x)*ease;
          this.lead.y+=(dz*gain-this.lead.y)*ease;
        }else this.lead.set(0,0);
        if(this.arena&&!this.parked&&!this.bay&&(this.arena.bank||this.arena.members.length>1)){
          const age=this.motionTime-this.arena.start;
          const blend=THREE.MathUtils.smoothstep(age,0,.82)*(1-THREE.MathUtils.smoothstep(age,4.3,5.1));
          const bank=this.arena.bank,center=this.room.field!.room;
          this.lead.x=((bank?bank.x-.82:center.x)-point.x)*blend;
          this.lead.y=((bank?bank.z:center.z)-point.z)*blend;
        }
        this.group.position.set(7-point.x-this.lead.x,0,5-point.z-this.lead.y);
        this.updateDistrict?.(elapsedSec,point,!!track&&!this.parked&&!this.bay);
        if(this.room.zone==="dream"&&this.updateDistrict)focusHeight=this.updateDistrict.height(point.x,point.z);
      }else if(this.room.layout){
        const focus=this.room.people.find(p=>p.id===this.followId)?.track;
        this.group.position.x=focus?7-trackAt(focus,this.worldMinute).x:this.room.site==="copper"?-this.room.layout.span:0;
      }
      if(this.arena){
        const battle=this.arena,raw=this.motionTime-battle.start;
        const next=this.reduceBattleMotion?raw:contactTime(raw,battle.hits);
        const step=next-battle.age;
        battle.age=next;
        this.arenaFrame(step);
        this.actors.forEach((a,i)=>{
          if(!this.room?.district||this.arena!.members.some(m=>m.botId===a.botId))this.surroundActor(a,step,i);
        });
        if(this.motionTime-this.arena.start>5.1){
          this.disposeMonster();
          this.arena=undefined;
          const restore=this.afterArena;
          this.afterArena=undefined;
          restore?.();
          return;
        }
        if(!this.room.district)return;
      }
      this.actors.forEach((a,i)=>{
        if(this.arena?.members.some(m=>m.botId===a.botId))return;
        if(this.bay){
          const people=this.room!.district!.find(r=>r.site===this.room!.site)!.people;
          const slot=people.findIndex(p=>p.id===a.botId);
          a.root.visible=slot>=0&&!this.bay.battle;
          if(a.root.visible){
            a.root.position.copy(this.bay.root.position);
            a.root.position.x+=(slot-(people.length-1)/2)*1.45;
            a.root.rotation.y=Math.PI;
            a.motion?.advance(dt,this.motionTime,0,0,0,.7);
          }
          return;
        }
        const person=this.room!.people[i]!;
        const fight=this.clash?.id===person.id?this.clash:undefined;
        const progress=fight?Math.min(1,(this.motionTime-fight.start)/3):0;
        const work=!fight&&["dig","bridge","start_bridge","repair","start_repair","camp","start_camp","drain","hoist","smelt","spin","ev:dig"].includes(person.choice);
        const bank=["bridge","start_bridge","repair","start_repair","drain","hoist","smelt"].includes(person.choice)||this.room!.site==="ford";
        const rubble=person.choice==="ev:dig";
        const ore=person.choice==="dig";
        const helper=this.clash?.helper===person.id;
        const x=rubble?3.34:bank?[4.35,2.55,3.25,4.1][i]!:helper?3.15:work?[4.9,8.4,6.4,10][i]!:[6.6,4.25,8.5,5.6][i]!;
        const z=rubble?5.25:bank?[5.2,4.25,6.95,3][i]!:work?3.75:[5.7,6.45,3.6,3.2][i]!;
        if(a.enterDelay&&a.enterDelay>0){
          a.enterDelay-=dt;
          a.root.visible=false;
          return;
        }
        const rear=person.leaving&&person.toCopper;
        const node=Math.max(0,Math.min(5,Math.ceil(this.room!.remaining/4))-1-i);
        const tx=rear?7:person.leaving?(person.departure===1?12.1:1.9):ore?4.9+node*1.05:this.clash&&!fight&&!bank&&i===2?5.55:x;
        const crossing=bank&&this.room!.stage===2&&((a.pos.x<9&&tx>9)||(a.pos.x>5&&tx<5));
        a.target.set(tx,0,rear?1.55:person.leaving||crossing?5.1:ore?3.85:bank&&work&&i===0?4.65:z);
        const soak=person.choice==="soak";
        const watching=this.dragonStart!==undefined;
        if(soak)a.target.set([7,5.4,8.6,6.2][i]!,0,2.7);
        else if(this.room!.site==="bath"&&!person.leaving)a.target.z=Math.max(5.35,a.target.z);
        if(watching)a.target.set([6.8,4.5,9,10.8][i]!,0,5.85+i%2*.55);
        if(a.glide){
          const flight=a.glide;
          const t=Math.min(1,(flight.age+=dt)/1.9);
          const ease=1-(1-t)**2;
          a.pos.lerpVectors(flight.start,a.target,ease);
          a.pos.y=2.5*(1-t)**1.3+.38*Math.sin(t*Math.PI*2);
          a.pos.z+=.68*Math.sin(t*Math.PI);
          flight.wing.visible=true;
          flight.wing.position.copy(a.pos);
          flight.wing.position.y+=2.54;
          flight.wing.rotation.z=.19*Math.sin(t*7+i);
          flight.wing.rotation.y=.35*Math.cos(t*6+i);
          flight.wing.scale.setScalar(Math.min(1,(1-t)*6));
          if(t===1){
            flight.wing.visible=false;
            a.glide=undefined;
            this.spawnSparks(a.pos.x,.12,a.pos.z,0xffda78,5);
          }
        }
        const sample=person.track&&(this.room!.layout||this.room!.district)&&!fight?trackAt(person.track,this.worldMinute):undefined;
        const dir=a.target.clone().sub(a.pos);
        const walking=sample?sample.walking:!a.glide&&dir.length()>=.01;
        const move=walking&&!fight?(sample?dt*2:Math.min(dir.length(),dt*3.8)):0;
        if(sample){
          a.pos.set(sample.x,0,sample.z);
          const turn=sample.yaw-a.yaw;
          a.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-12*dt));
        }else if(move)a.pos.addScaledVector(dir.normalize(),move);
        a.root.position.copy(a.pos);
        if(this.room?.zone==="dream"&&this.updateDistrict){
          const height=this.updateDistrict.height;
          a.root.position.y+=height(a.pos.x,a.pos.z)-focusHeight;
        }
        a.root.visible=!a.withdrawn;
        const yaw=fight?1.35:walking?Math.atan2(dir.x,dir.z):rubble?-1.65:ore?2.95:work?(bank?.81:1.35):this.clash?Math.atan2(6.6-tx,5.7-z):[.25,1.05,-.58,.35][i]!;
        if(!sample)a.yaw+=Math.atan2(Math.sin(yaw-a.yaw),Math.cos(yaw-a.yaw))*Math.min(1,dt*10);
        if(!walking&&(soak||watching))a.yaw=watching?Math.PI:.14;
        a.root.rotation.y=a.yaw;
        const lamp=a.root.getObjectByName("miner-lamp");
        if(lamp instanceof THREE.PointLight){
          lamp.intensity=1.85+.09*Math.sin(this.motionTime*3+i)+.04*Math.sin(this.motionTime*9);
          lamp.visible=Math.hypot(a.pos.x+this.group.position.x-7,a.pos.z+this.group.position.z-5)<15;
        }
        a.immersion=(a.immersion??0)+((soak&&a.pos.z<3.9?1:0)-(a.immersion??0))*(1-Math.exp(-dt*5));
        if(sample&&soak)a.immersion=sample.operating?1:0;
        a.root.position.y-=a.immersion*(.92+.045*Math.sin(this.motionTime*3));
        if(a.shock){
          const {start,kind,side}=a.shock,age=this.motionTime-start;
          const water=kind==="surge",pulse=Math.sin(Math.PI*Math.min(1,age/1.55));
          if(age>=1.55)a.shock=undefined;
          else{
            a.root.position.x+=side*pulse*(water?1.55:.48);
            if(water)a.root.position.z+=1.42*pulse;
            a.root.position.y+=pulse*(water?.16:.35);
            a.root.rotation.z=-side*pulse*(water?.87:.34);
            if(dt>0&&Math.floor(age*14)>Math.floor((age-dt)*14)){
              const first=this.sparks.length;
              this.spawnSparks(a.root.position.x-side*.42,.16,a.root.position.z,water?0x71deff:0xe3f6f2,water?6:5);
              for(const sp of this.sparks.slice(first)){
                sp.mesh.scale.setScalar(water?1.35:2.3);
                if(water)sp.vx+=side*1.8;
                else{
                  sp.vy+=3;
                  const mist=sp.mesh.material as THREE.Material;
                  mist.transparent=true;
                  mist.opacity=.42;
                  sp.life=.52;
                }
              }
            }
          }
        }else if(!fight)a.root.rotation.z=0;
        const phase=(this.motionTime*.8+i*.3)%1;
        const working=work&&!walking&&(!person.track?.station||sample?.operating===true)&&(!rubble||this.rubbleFall>.75);
        a.hammer.visible=working&&bank;
        a.pick.visible=working&&!bank;
        if(a.blade)a.blade.visible=!!fight&&progress<.95;
        const q=fight?swing(a.weapon,minePose({kind:"combat",label:"",hpDelta:-8},progress,fight.result==="win"),progress):undefined;
        const pose=q?.pose??(working?minePose({kind:"mine",label:""},.32+.68*phase,true).pose:undefined);
        if(a.hammer.visible&&pose){
          pose.crouch+=.42;
          pose.lean+=.38;
          pose.arm=.72*pose.arm+.22;
        }
        if(working&&phase>=.535&&phase-.8*dt<.535){
          this.spawnSparks(a.pos.x+Math.sin(a.yaw)*.94,bank?.14:.58,a.pos.z+Math.cos(a.yaw)*.94,bank?0xe6ac63:rubble?0xa48b79:0xffcc69,4);
        }
        let glance=0;
        if(sample&&person.track&&!pose&&!soak&&!watching&&!sample.operating){
          const path=person.track;
          if(sample.walking&&path.landing){
            const ahead=trackAt(path,this.worldMinute+(path.end-path.start)*.065);
            const remaining=Math.hypot(sample.x-path.to.x,sample.z-path.to.z);
            // Look through corners first; scan both sides on entering a chamber.
            const arrival=Math.max(0,1-remaining/5);
            glance=arrival?1.35*Math.sin(arrival*2*Math.PI):
              ahead.walking?Math.sin(ahead.yaw-sample.yaw):0;
          }else if(!walking&&!path.work){
            const phase=(this.motionTime+i*1.7)%7;
            const interest=this.room!.links.length>1||person.preview?1.55:.85;
            if(phase<3.2)glance=interest*Math.sin(phase*Math.PI/1.6)*Math.sin(phase*Math.PI/3.2);
          }
        }
        a.motion?.advance(dt,this.motionTime+i*.2,move/a.scale,0,glance,.7,pose);
        this.holdWeapon(a,q,progress);
        a.trail.visible=false;
        a.lungeHost.position.x=0;
        if(fight&&this.monsterRoot){
          const age=this.motionTime-fight.start;
          if(q){
            a.root.position.x+=q.surge*.64;
            a.trail.visible=q.strike>.08;
            a.trail.position.set(a.pos.x+1.66,.98,a.pos.z+.22);
            a.trail.scale.setScalar(q.strike*(q.finish?1.12:.84));
            a.trail.rotation.x=q.finish?-.54:.42;
            this.styleTrail(a,q.strike);
            const hit=(p:number)=>age-dt<p*3&&age>=p*3;
            if(hit(beats.first)||(fight.result==="win"&&hit(beats.finish)))
              this.spawnSparks(a.pos.x+1.78,a.weapon==="战锤"?.12:1,a.pos.z,a.weapon==="战锤"?0xb09882:0xffd375,a.weapon==="战锤"?15:8);
            if(a.weapon==="战锤")this.group.position.x+=.072*q.impact*Math.sin(age*57);
            if(a.weapon==="双刃"&&(hit(.43)||(fight.result==="win"&&hit(.85))))
              this.spawnSparks(a.pos.x+1.68,.92,a.pos.z,0x83fff7,5);
            if(hit(beats.counter))this.spawnSparks(a.pos.x+.4,.95,a.pos.z,0xff895c,5);
            if(fight.result==="revive"&&hit(1.08))this.spawnSparks(a.pos.x,.55,a.pos.z,0x81ffcf,12);
          }
          const mon=this.monsterRoot,loss=fight.result!=="win";
          mon.position.set(a.pos.x+1.9+3*Math.max(0,1-4*progress),0,a.pos.z);
          mon.userData.attack((progress-beats.counter)*3.56,q?.impact??0,this.reduceBattleMotion,loss?0:THREE.MathUtils.smoothstep(progress,.79,.95));
          mon.rotation.y=-1.36;
          mon.scale.setScalar(loss?1:Math.min(1,(1-progress)*17));
          const pull=Math.max(0,Math.min(1,(age-3)/1.2));
          const mate=this.actors.find(x=>x.botId===fight.helper);
          if(loss){
            a.root.rotation.order="ZXY";
            a.root.rotation.z=Math.min(1,Math.max(0,(progress-.67)*4))*1.22*(fight.result==="lose"?1:1-pull);
            a.root.position.y=.32*Math.sin(a.root.rotation.z);
            if(mate&&progress>.68){
              a.pos.lerp(mate.pos,Math.min(1,dt*.72*pull));
              a.root.position.x=a.pos.x;
              a.root.position.z=a.pos.z;
              const anchor=new THREE.Vector3(0,.78,0).applyQuaternion(a.root.quaternion).add(a.root.position);
              const delta=mate.pos.clone().add(new THREE.Vector3(0,.82,0)).sub(anchor);
              fight.rope.visible=pull<1;
              fight.rope.position.copy(anchor).addScaledVector(delta,.5);
              fight.rope.scale.x=delta.length();
              fight.rope.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),delta.normalize());
            }
          }
          if(age>4.3){
            if(fight.result==="lose"){
              a.withdrawn=true;
              a.root.visible=false;
            }
            a.root.rotation.z=0;
            this.disposeMonster();
            this.endIncident();
          }
        }
      });
      return;
    }
    if (this.liveMode) {
      if (!this.livePlaying) return;
      const gap = this.liveTargetSec - this.elapsedPlaySec();
      if (gap <= 0.001) return;
      dt = Math.min(gap, dt * Math.max(1, gap * 2.5));
    } else {
      dt *= this.speedMul;
    }
    this.stepAdvance(dt, elapsedSec);
  }

  private styleTrail(a:MinePlaybackScene["actors"][number],strike:number){
    if(a.weapon==="战锤"){
      a.trail.position.y=.12;
      a.trail.rotation.x=0;
      a.trail.visible=strike>.58;
    }else if(a.weapon==="长枪"){
      a.trail.rotation.x=0;
      a.trail.position.x+=.35;
    }
  }
  private holdWeapon(a:MinePlaybackScene["actors"][number],q:ReturnType<typeof minePose>|undefined,p:number){
    if(!a.human||!a.blade)return;
    const active=a.blade.visible;
    a.human.leftPropAnchor.visible=!active;
    if(a.offhand)a.offhand.visible=active;
    if(!active||!q)return;
    if(a.offhand){
      const cut=Math.max(0,1-Math.abs(p-(p<.6?.43:.85))/.07);
      a.human.armLGroup.rotation.x=-.65-cut*1.05;
      a.offhand.rotation.x=.4+cut;
    }else if(a.weapon==="战锤"||a.weapon==="长枪"){
      const arm=a.human.armLGroup;
      const point=a.blade.localToWorld(new THREE.Vector3(0,0,a.weapon==="战锤"?2:4));
      arm.parent!.worldToLocal(point);
      point.y-=arm.position.y;
      point.z-=arm.position.z;
      a.motion?.supportHand(point);
    }
  }

  private updateSparks(dt:number){
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]!;
      sp.life -= dt;
      sp.vy -= dt * 7.5;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.05, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      if (sp.life <= 0) {
        this.fxGroup.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        sp.mesh.geometry.dispose();
        this.sparks.splice(i, 1);
      }
    }
  }
  private stepAdvance(dt: number, elapsedSec: number): void {
    this.updateSparks(dt);
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]!;
      p.life -= dt;
      p.sprite.position.y += dt * 0.85;
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, Math.min(1, p.life));
      if (p.life <= 0) {
        this.fxGroup.remove(p.sprite);
        (p.sprite.material as THREE.SpriteMaterial).map?.dispose();
        p.sprite.material.dispose();
        this.popups.splice(i, 1);
      }
    }

    // 3. 3D 掉落物悬停旋转
    for (const l of this.lootMeshes) {
      l.mesh.rotation.y = Math.sin(elapsedSec * 1.7 + l.phase) * 0.55;
      l.mesh.position.y = l.baseY + Math.sin(elapsedSec * 3.0 + l.phase) * 0.14;
    }

    if (!this.report || this.finished) return;
    const steps = this.report.playback;
    const step = steps[this.stepIdx];
    if (!step) {
      this.finished = true;
      return;
    }

    // Integrate scaled seconds, so changing speed does not rewind a hit.
    const duration = this.stepDuration(step);
    const previous = this.stepTimer/duration;
    this.stepTimer += dt;
    this.motionTime += dt;
    const p = Math.min(1,this.stepTimer/duration);
    const crossed = (beat:number) => previous < beat && p >= beat;
    const q = minePose(step, p, this.won);
    const sharedPose=q;
    const isParty = this.actors.length > 1;
    for (let idx = 0; idx < this.actors.length; idx++) {
      const actor = this.actors[idx]!;
      const q=swing(actor.weapon,sharedPose,p);
      const actorDown = actor.downed && !(step.kind === "loot" && (step.memberHpDeltas?.[actor.botId] ?? 0) > 0);
      const destination = actor.target.clone().sub(actor.pos);
      const distance = actorDown ? 0 : destination.length();
      const moved = Math.min(distance, 4.6 * dt);
      const walking = !actorDown && distance > 0.06;
      if (moved > 0) actor.pos.addScaledVector(destination.normalize(), moved);
      actor.root.position.copy(actor.pos);
      const heading = actorDown
        ? 0.48
        : walking
          ? Math.atan2(destination.x, destination.z)
          : q.battle
            ? 1.08
            : step.kind === "mine"
              ? 1.66
              : actor.targetYaw;
      const dyaw = Math.atan2(Math.sin(heading - actor.yaw), Math.cos(heading - actor.yaw));
      actor.yaw += dyaw * (1 - Math.exp(-dt * 15));
      actor.root.rotation.y = actor.mascot ? 0.18 : actor.yaw;

      const phaseShift = isParty ? idx * 0.08 : 0;
      const strike = actorDown ? 0 : Math.max(0, q.strike - phaseShift);
      const launch = actorDown ? 0 : strike + q.celebrate * 0.52;
      const downVal = actorDown ? 1 : q.down;
      const recoilVal = actorDown ? 0 : (step.memberHpDeltas ? ((step.memberHpDeltas[actor.botId] ?? 0) < 0 ? q.recoil : 0) : q.recoil);
      actor.lungeHost.position.set(actorDown ? 0 : q.surge, 0.16 * launch, 0);
      actor.lungeHost.rotation.z = downVal * 0.31 + recoilVal * 0.12;
      actor.pick.visible = !actorDown && step.kind === "mine" && p > 0.31 && p < 0.96;
      if (actor.blade && actor.human) {
        const battle = step.kind === "combat" || step.kind === "boss";
        actor.blade.visible = battle && !actorDown && downVal < .3;
        actor.human.leftPropAnchor.visible = !battle;
      }

      if (actor.motion && actor.human) {
        actor.motion.advance(
          dt,
          this.motionTime + idx * 0.2,
          moved / actor.scale,
          walking ? dyaw * 0.25 : 0,
          0,
          0.7,
          walking ? undefined : actorDown ? undefined : q.pose,
        );
        const lids = actor.human.eyelidGroup;
        if (lids) {
          lids.visible = downVal > 0.38 || recoilVal > 0.62;
          lids.scale.y = 1;
        }
      } else if (actor.mascot) {
        const rig = actor.mascot;
        actor.walkPhase += moved * 6.4;
        mascotPose(
          rig,
          walking,
          !actorDown && !!q.pose,
          actor.walkPhase,
          this.motionTime + idx * 0.2,
          actorDown ? 0 : q.wind,
          launch,
          recoilVal,
          downVal,
        );
        actor.pick.rotation.order = "YXZ";
        actor.pick.rotation.x = actorDown ? 0 : (q.pose?.pitch ?? 0);
      }

      this.holdWeapon(actor,q,p);
      if (q.battle && this.monsterRoot && !actorDown) {
        actor.trail.visible = strike > 0.04;
        actor.trail.position.set(7.16 + 1.37 * strike + actor.offset.x * 0.4, q.boss ? 1.21 : 0.99, 5.25 + actor.offset.z * 0.55);
        actor.trail.scale.setScalar((q.finish ? 1.18 : 0.89) * strike);
        actor.trail.rotation.x = actor.mascot ? 0 : q.finish ? -0.53 : 0.43;
        this.styleTrail(actor,strike);
      } else {
        actor.trail.visible = false;
      }
    }

    if (q.battle && this.monsterRoot) {
      const mon = this.monsterRoot;
      this.monsterPos.lerp(this.monsterTarget, 1 - Math.exp(-dt * 7));
      mon.position.copy(this.monsterPos);
      mon.rotation.y=-1.32;
      mon.userData.attack?.((p-beats.counter)*3.56,q.impact,this.reduceBattleMotion,this.won?THREE.MathUtils.smoothstep(p,.79,.95):0);
      const size = mon.userData.crystalCrab ? 1.35 : mon.userData.thermalEel ? 1.28 : 1;
      mon.scale.setScalar(size*(1-THREE.MathUtils.smoothstep(q.vanish,.72,1)));
      if (crossed(beats.first) || (this.won && crossed(beats.finish))) {
        const lead = this.actors.find((a) => !a.downed) ?? this.actors[0];
        const color = lead?.mascot?.isSideProfile ? 0x6edfff : lead?.mascot ? 0xff9367 : 0xffdf80;
        this.spawnSparks(this.report?.ford ? 3.58 : 8.33, q.boss ? 1.22 : 0.93, 5.12, color, q.boss ? 13 : 8);
      }
    }
    if (step.kind === "mine" && crossed(beats.ore)) this.spawnSparks(vein.x, 0.85, vein.z, 0xffd066, 9);

    if (crossed(q.hpAt)) {
      if (isParty && step.memberHpDeltas) {
        for (const actor of this.actors) {
          const d = step.memberHpDeltas[actor.botId] ?? 0;
          if (d !== 0) {
            actor.hp = Math.max(0, actor.hp + d);
            const heal = d > 0;
            const pop = makeHpPopupSprite(
              `${actor.name} ${heal ? "+" : ""}${d} HP`,
              heal ? "#7ef5bd" : "#ff796b",
            );
            pop.position.set(actor.pos.x, Math.max(1.8, actor.app.worldHeight + 0.26), actor.pos.z);
            this.fxGroup.add(pop);
            this.popups.push({ sprite: pop, life: 1.25 });
            this.spawnSparks(actor.pos.x + 0.28, 0.9, actor.pos.z, heal ? 0x87ffd2 : 0xff8066, heal ? 14 : 6);
            if (heal && actor.hp > 0) actor.downed = false;
          }
          if (step.downedIds?.includes(actor.botId) || actor.hp <= 0) {
            actor.downed = true;
          }
        }
        const focusActor = this.actors[0];
        if (focusActor) this.currentHp = focusActor.hp;
      } else {
        const delta = step.hpDelta ?? 0;
        const hero = this.actors[0];
        if (delta && hero) {
          this.currentHp = Math.max(0, this.currentHp + delta);
          hero.hp = this.currentHp;
          if (hero.hp <= 0) hero.downed = true;
          const heal = delta > 0;
          const pop = makeHpPopupSprite((heal ? "+" : "") + delta + " HP", heal ? "#7ef5bd" : "#ff796b");
          pop.position.set(hero.pos.x, Math.max(1.8, hero.app.worldHeight + 0.26), hero.pos.z);
          this.fxGroup.add(pop);
          this.popups.push({ sprite: pop, life: 1.15 });
          this.spawnSparks(hero.pos.x + 0.28, 0.9, hero.pos.z, heal ? 0x87ffd2 : 0xff8066, heal ? 16 : 6);
        }
      }
    }
    if (p >= 1) this.enterStep(this.stepIdx + 1);
  }

  private disposeMonster(): void {
    this.flashMaterials.clear();
    this.liveScore=undefined;
    if(this.battleFx){
      this.fxGroup.remove(this.battleFx);
      this.disposeGroup(this.battleFx);
      this.battleFx=undefined;
    }
    if(this.bay){
      this.group.remove(this.bay.root);
      this.disposeGroup(this.bay.root);
      this.bay=undefined;
      this.dragonStart=undefined;
      for(const a of this.actors)a.root.visible=!a.withdrawn;
    }
    if (!this.monsterRoot) return;
    this.actorGroup.remove(this.monsterRoot);
    this.disposeGroup(this.monsterRoot);
    this.monsterRoot = null;
  }

  private clearDynamicGroups(): void {
    this.playbackId++;
    for (const actor of this.actors) actor.motion?.dispose();
    this.actors = [];
    this.disposeMonster();
    this.disposeGroup(this.actorGroup);
    this.disposeGroup(this.fxGroup);
    this.disposeGroup(this.lootGroup);
    this.sparks = [];
    this.popups = [];
    this.lootMeshes = [];
  }

  private disposeGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0]!;
      g.remove(child);
      child.traverse((obj) => {
        if(obj instanceof THREE.InstancedMesh)obj.dispose();
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
        if ((obj as THREE.Sprite).isSprite) {
          const sp = obj as THREE.Sprite;
          sp.material.map?.dispose();
          sp.material.dispose();
        }
      });
    }
  }

  dispose(): void {
    this.clearDynamicGroups();
    this.animateEnvironment = undefined;
    this.disposeGroup(this.envGroup);
  }
}

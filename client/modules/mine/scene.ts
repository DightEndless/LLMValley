import { bindLocomotion, gaitFor } from "../character/human-motion.ts";
import { mascotPose } from "../character/mascot-motion.ts";
import { beats, minePose, pulseTrail } from "./motion.ts";
// ============================================================
// 3D 矿洞自动播片场景（Mine Cutaway Playback Stage）
//
// 消费后端 bot.minePlayback（MineCombatReport），在 3D 主画布上构建非方盒有机岩窟剖面舞台，
// 按三大矿区与世界树三层切换地貌，并自动演绎入井、挥镐采矿、遭遇体素魔物/BOSS 交锋、
// 头顶掉血浮字、3D 伪 2D 掉落物弹出与撤离/昏迷结算。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { buildDiorama, vein } from "./diorama.ts";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { defaultAppearance, type Appearance } from "../character/skeleton.ts";
import { createVoxelHumanRig, type VoxelHumanRig } from "../character/voxel-human.ts";
import { buildLeftHandProp } from "../character/voxel-wardrobe.ts";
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

export interface ApiMineCombatReport {
  day: number;
  time: number;
  floor: number;
  floorName: string;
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

function buildVoxelMonster(enc: ApiMineMonsterEncounter | undefined, zoneKey: MineZoneKey): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();
  const id = enc?.id ?? "";
  const isBoss = Boolean(enc?.isBoss);
  const scale = isBoss ? 1.42 : 1.0;

  if (id.includes("root_serpent")) {
    // 根须水蛇：盘曲翠褐藤蔓蛇身 + 叶片颈领 + 琥珀亮眼
    vb.block(-0.48, 0, -0.44, 0.96, 0.28, 0.88, 0x3b6b4c, { skipBottom: true });
    vb.block(-0.34, 0.28, -0.28, 0.68, 0.36, 0.56, 0x4d875c);
    vb.block(-0.24, 0.64, -0.14, 0.48, 0.52, 0.44, 0x5c3e26);
    vb.block(-0.32, 0.88, -0.06, 0.64, 0.14, 0.38, 0x62d98e); // 叶片颈领
    vb.block(-0.26, 1.02, -0.04, 0.52, 0.36, 0.54, 0x447a54);
    vb.block(-0.18, 1.16, 0.48, 0.11, 0.11, 0.08, 0xffe46b);
    vb.block(0.07, 1.16, 0.48, 0.11, 0.11, 0.08, 0xffe46b);
  } else if (id.includes("bog_mossling")) {
    // 泥沼苔灵：圆润湿苔团躯干 + 头顶荧光嫩芽 + 幽绿双眼
    vb.block(-0.44, 0, -0.40, 0.88, 0.54, 0.80, 0x3b6e44, { skipBottom: true });
    vb.block(-0.34, 0.54, -0.30, 0.68, 0.24, 0.60, 0x569c57);
    vb.block(-0.08, 0.78, -0.08, 0.16, 0.32, 0.16, 0x8ef582); // 顶芽
    vb.block(-0.24, 0.96, -0.08, 0.22, 0.12, 0.16, 0xa8ff8a);
    vb.block(0.02, 0.96, -0.08, 0.22, 0.12, 0.16, 0xa8ff8a);
    vb.block(-0.20, 0.30, 0.38, 0.12, 0.12, 0.08, 0xb8ffea);
    vb.block(0.08, 0.30, 0.38, 0.12, 0.12, 0.08, 0xb8ffea);
  } else if (id.includes("tide_root")) {
    // 潮根守卫（BOSS）：盘根巨木守卫 + 胸口潮汐水核 + 青苔双肩
    vb.block(-0.52, 0, -0.34, 0.38, 0.58, 0.68, 0x47301e, { skipBottom: true });
    vb.block(0.14, 0, -0.34, 0.38, 0.58, 0.68, 0x47301e, { skipBottom: true });
    vb.block(-0.62, 0.58, -0.42, 1.24, 0.86, 0.84, 0x5c3e26);
    vb.block(-0.22, 0.82, 0.38, 0.44, 0.38, 0.12, 0x4ce8e0); // 潮汐水核
    vb.block(-0.88, 0.52, -0.22, 0.28, 0.82, 0.44, 0x4b7d48); // 左藤臂
    vb.block(0.60, 0.52, -0.22, 0.28, 0.82, 0.44, 0x4b7d48); // 右藤臂
    vb.block(-0.32, 1.44, -0.28, 0.64, 0.48, 0.56, 0x4d3420);
    vb.block(-0.42, 1.88, -0.34, 0.84, 0.20, 0.68, 0x4a9454); // 苔藓冠顶
    vb.block(-0.18, 1.62, 0.26, 0.12, 0.12, 0.08, 0x7ef7ff);
    vb.block(0.06, 1.62, 0.26, 0.12, 0.12, 0.08, 0x7ef7ff);
  } else if (id.includes("obsidian_beetle")) {
    // 黑曜甲虫：紫黑黑曜石厚甲 + 金色大颚 + 发光复眼
    vb.block(-0.48, 0.12, -0.46, 0.96, 0.44, 0.92, 0x2a1d38);
    vb.block(-0.38, 0.56, -0.36, 0.76, 0.20, 0.72, 0x4b2f69);
    vb.block(-0.12, 0.62, -0.28, 0.24, 0.18, 0.54, 0x9c62f0); // 紫晶背脊
    vb.block(-0.34, 0.16, 0.44, 0.16, 0.18, 0.32, 0xe8b246); // 左大颚
    vb.block(0.18, 0.16, 0.44, 0.16, 0.18, 0.32, 0xe8b246); // 右大颚
    vb.block(-0.22, 0.34, 0.44, 0.11, 0.11, 0.08, 0xffcc4d);
    vb.block(0.11, 0.34, 0.44, 0.11, 0.11, 0.08, 0xffcc4d);
  } else if (id.includes("spore_moth")) {
    // 孢子灯蛾：发光琥珀双翼 + 绒毛躯干 + 触角
    vb.block(-0.22, 0.54, -0.34, 0.44, 0.44, 0.68, 0x6b4a30);
    vb.block(-1.02, 0.68, -0.28, 0.80, 0.12, 0.68, 0xf2b84b); // 左翅
    vb.block(0.22, 0.68, -0.28, 0.80, 0.12, 0.68, 0xf2b84b); // 右翅
    vb.block(-0.82, 0.80, -0.10, 0.34, 0.06, 0.30, 0xfff099); // 翅斑
    vb.block(0.48, 0.80, -0.10, 0.34, 0.06, 0.30, 0xfff099);
    vb.block(-0.16, 0.72, 0.32, 0.10, 0.10, 0.08, 0xffef7a);
    vb.block(0.06, 0.72, 0.32, 0.10, 0.10, 0.08, 0xffef7a);
  } else if (id.includes("ancient_stag")) {
    // 古木岩鹿（BOSS）：四足岩木鹿身 + 青苔背脊 + 分叉琥珀巨角
    for (const [lx, lz] of [[-0.36, -0.44], [0.18, -0.44], [-0.36, 0.24], [0.18, 0.24]] as const) {
      vb.block(lx, 0, lz, 0.18, 0.64, 0.18, 0x4d3524, { skipBottom: true });
    }
    vb.block(-0.42, 0.64, -0.52, 0.84, 0.56, 1.04, 0x66462e);
    vb.block(-0.34, 1.20, -0.42, 0.68, 0.14, 0.76, 0x528f4b); // 背苔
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
    vb.block(-1.10, 0.82, -0.18, 0.86, 0.14, 0.48, 0x7ac7eb); // 左翼
    vb.block(0.24, 0.82, -0.18, 0.86, 0.14, 0.48, 0x7ac7eb); // 右翼
    vb.block(-0.18, 1.10, -0.02, 0.36, 0.32, 0.36, 0xf2fbff); // 隼首
    vb.block(-0.08, 1.16, 0.34, 0.16, 0.12, 0.22, 0xf2b838); // 金喙
    vb.block(-0.15, 1.24, 0.30, 0.08, 0.08, 0.08, 0x1a2230);
    vb.block(0.07, 1.24, 0.30, 0.08, 0.08, 0.08, 0x1a2230);
  } else if (id.includes("lumen_wisp")) {
    // 辉光星灵：菱形星核 + 环绕光环块 + 星瞳
    vb.block(-0.28, 0.62, -0.28, 0.56, 0.56, 0.56, 0xfff08a);
    vb.block(-0.56, 0.82, -0.08, 0.18, 0.18, 0.18, 0x7ef5ff);
    vb.block(0.38, 0.82, -0.08, 0.18, 0.18, 0.18, 0x7ef5ff);
    vb.block(-0.09, 1.26, -0.09, 0.18, 0.22, 0.18, 0xffffff);
    vb.block(-0.16, 0.84, 0.26, 0.09, 0.11, 0.08, 0x264b6e);
    vb.block(0.07, 0.84, 0.26, 0.09, 0.11, 0.08, 0x264b6e);
  } else if (id.includes("canopy_spirit")) {
    // 树冠辉灵（BOSS）：双层金青光翼 + 圣洁光躯 + 树冠花环王冠
    vb.block(-0.34, 0.48, -0.30, 0.68, 0.94, 0.60, 0xf2f8ff);
    vb.block(-0.24, 0.72, 0.28, 0.48, 0.44, 0.10, 0x78f5ff); // 星辉胸核
    // 双层展开光翼
    vb.block(-1.26, 1.02, -0.18, 0.92, 0.22, 0.34, 0xffe87a);
    vb.block(0.34, 1.02, -0.18, 0.92, 0.22, 0.34, 0xffe87a);
    vb.block(-1.04, 0.66, -0.14, 0.70, 0.18, 0.28, 0x8ef5e8);
    vb.block(0.34, 0.66, -0.14, 0.70, 0.18, 0.28, 0x8ef5e8);
    // 头部与树冠花环王冠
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
      case "boss_tide_root":
        vb.box(s * .76, 1.40, 0, .52, .35, .60, 0x59943a);
        vb.box(s * .84, .82, .14, .31, .55, .39, 0x78512b);
        vb.box(s * .84, .60, .25, .40, .30, .45, 0x336449);
        for (let j = 0; j < 3; j++) {
          vb.box(s * (.60 + j * .15), 1.64, 0, .12, j === 1 ? .50 : .32, .18, 0x6aeacb);
          vb.box(s * (.25 + j * .12), 2.10 + .12 * j, 0, .20, .17, .19, 0x72b742);
        }
        vb.box(s * .57, .95, .42, .075, .76, .09, 0x49c8ae);
        break;
      case "boss_ancient_stag":
        vb.box(s * .30, 1.91, .33, .42, .15, .14, 0xe89c3e);
        vb.box(s * .30, 1.80, .31, .22, .15, .22, 0x946036);
        vb.box(s * .24, 1.69, .61, .06, .09, .11, 0xffea92);
        vb.box(s * .095, 1.61, .82, .19, .18, .22, 0xc99056);
        vb.box(s * .39, 1.11, -.05, .15, .33, .66, 0x8abf4a);
        vb.box(s * .48, 1.11, 0, .05, .19, .17, 0xf4ca52);
        vb.box(s * .71, 2.49, .22, .18, .20, .22, 0xffc34a);
        vb.box(s * .80, 2.63, .17, .12, .24, .14, 0xffdf72);
        vb.box(s * .42, 2.32, .47, .14, .23, .25, 0xffcb4b);
        break;
      case "boss_canopy_spirit":
        for (let j = 0; j < 5; j++) {
          const h = 1.12 + j * .13;
          vb.box(s * (.48 + j * .19), h, .04, .21, .29 + j * .085, .16, j % 2 ? 0xffcf59 : 0xffec95);
          vb.box(s * (.48 + j * .19), h - .32, .10, .17, .21, .12, 0x64d6d8);
          vb.box(s * (.15 + .065 * j), 1.98 + .08 * j, 0, .13, .17, .15, j % 2 ? 0xfcd658 : 0xfbfaca);
        }
        vb.box(s * .23, .49, .08, .22, .29, .42, 0x95ecee);
        vb.box(s * .14, .30, .06, .14, .31, .19, 0xffdd73);
        break;
      case "rock_beetle":
      case "obsidian_beetle":
      case "frost_spider":
        for (let i = -1; i <= 1; i++) vb.box(s * .44, .16, i * .25, .18, .32, .11, 0x38293e);
        vb.box(s * .32, .52, 0, .15, .11, .59, id === "frost_spider" ? 0x8ae2ff : 0xdba143);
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
  const mesh = vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.78 });
  mesh.scale.setScalar(scale);
  g.add(mesh);
  return g;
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
    blade?: THREE.Group;
    trail: THREE.Mesh;
    hp: number;
    maxHp: number;
    downed: boolean;
  }> = [];
  private monsterRoot: THREE.Group | null = null;
  private monsterPos = new THREE.Vector3(11.4, 0, 5.0);
  private monsterTarget = new THREE.Vector3(9.0, 0, 5.0);
  private motionTime = 0;
  private won = true;
  private animateEnvironment?: (time: number) => void;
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

  getBackgroundColor(): THREE.Color {
    return this.bgColor;
  }

  private liveMode = false;
  private livePlaying = true;
  private liveTargetSec = 0;

  setSpeedMul(mul: 1 | 2): void {
    this.speedMul = mul;
  }

  private stepDuration(step: ApiMineCombatReport["playback"][number]): number {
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

  loadReport(
    report: ApiMineCombatReport,
    rawAppearance: unknown,
    opts?: { isDemo?: boolean; demoZone?: MineZoneKey; partyAppearances?: Record<string, unknown>; live?: boolean },
  ): void {
    this.report = report;
    this.isDemo = Boolean(opts?.isDemo);
    this.liveMode = Boolean(opts?.live);
    this.livePlaying = true;
    this.liveTargetSec = 0;
    this.demoZone = (this.isDemo && opts?.demoZone) || zoneToKey(report.zone);
    this.activeBotApp = normalizeAppearance(rawAppearance) ?? defaultAppearance();
    this.partyAppearances = opts?.partyAppearances ?? {};
    this.buildEnvironment(this.demoZone);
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
      stepDetail: step?.detail ?? (this.report?.summary || ""),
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
    this.animateEnvironment = buildDiorama(this.envGroup, zoneKey, theme);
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

  private createActorRig(
    botId: string,
    name: string,
    app: Appearance,
    offset: THREE.Vector3,
    hpBefore: number,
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
    // Reuse the wardrobe silhouette for human combat. Mascots retain their own poses.
    const blade = human ? buildLeftHandProp({
      ...app, outfit: { ...app.outfit, handAcc: "longsword" },
    }, app.voxelStyle ?? "outline") ?? undefined : undefined;
    if (blade) {
      blade.name = "mine:blade";
      blade.visible = false;
      blade.scale.setScalar(1.24);
      rig.toolAnchor.add(blade);
    }
    if (mascot) {
      pick.scale.setScalar(0.61);
      pick.rotation.y = mascot.isSideProfile ? -Math.PI / 2 : Math.PI / 2;
      if (mascot.isSideProfile) mascot.root.scale.x = -1;
    }
    const trail = pulseTrail(app.body);
    this.fxGroup.add(trail);
    lungeHost.add(host);
    root.add(lungeHost);
    const pos = new THREE.Vector3(1.6 + offset.x, 0, 5.0 + offset.z);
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
      blade,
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
        return this.createActorRig(m.botId, m.name, app, offsets[i]!, m.hpBefore);
      });
    } else {
      this.actors = [
        this.createActorRig(
          members?.[0]?.botId ?? "solo",
          members?.[0]?.name ?? "居民",
          this.activeBotApp,
          new THREE.Vector3(0, 0, 0),
          this.report?.hpBefore ?? 100,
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
        actor.target.set(5.4 + actor.offset.x, 0, 5.0 + actor.offset.z);
        actor.targetYaw = Math.PI * 0.5;
      }
    } else if (step.kind === "combat" || step.kind === "boss") {
      this.disposeMonster();
      const enc = this.report?.encounters[this.encounterCursor];
      this.encounterCursor += 1;
      this.won = enc?.won ?? this.report?.victory ?? true;
      const mon = buildVoxelMonster(enc, this.demoZone);
      this.monsterPos.set(11.4, 0, 5.0);
      this.monsterTarget.set(9.0, 0, 5.0);
      mon.position.copy(this.monsterPos);
      mon.rotation.y = -Math.PI * 0.33;
      this.monsterRoot = mon;
      this.actorGroup.add(mon);
      for (const actor of this.actors) {
        if (actor.downed) {
          actor.target.copy(actor.pos);
          continue;
        }
        actor.target.set(6.4 + actor.offset.x, 0, 5.0 + actor.offset.z);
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
        actor.target.set(11.8 + actor.offset.x * 0.6, 0, 4.8 + actor.offset.z * 0.7);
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
    this.animateEnvironment?.(elapsedSec);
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

  private stepAdvance(dt: number, elapsedSec: number): void {

    // 2. 粒子与浮字更新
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
    const duration = step.kind==="boss" ? 3 : step.kind==="combat" ? 2.4 : 1.7;
    const previous = this.stepTimer/duration;
    this.stepTimer += dt;
    this.motionTime += dt;
    const p = Math.min(1,this.stepTimer/duration);
    const crossed = (beat:number) => previous < beat && p >= beat;
    const q = minePose(step, p, this.won);
    const isParty = this.actors.length > 1;
    for (let idx = 0; idx < this.actors.length; idx++) {
      const actor = this.actors[idx]!;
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
        actor.blade.rotation.set(-.63 - .72*q.wind + .75*strike, .16, 1.38, "YXZ");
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

      if (q.battle && this.monsterRoot && !actorDown) {
        actor.trail.visible = strike > 0.04;
        actor.trail.position.set(7.16 + 1.37 * strike + actor.offset.x * 0.4, q.boss ? 1.21 : 0.99, 5.25 + actor.offset.z * 0.55);
        actor.trail.scale.setScalar((q.finish ? 1.18 : 0.89) * strike);
        actor.trail.rotation.x = actor.mascot ? 0 : q.finish ? -0.53 : 0.43;
      } else {
        actor.trail.visible = false;
      }
    }

    if (q.battle && this.monsterRoot) {
      const mon = this.monsterRoot;
      this.monsterPos.lerp(this.monsterTarget, 1 - Math.exp(-dt * 7));
      mon.position.set(
        this.monsterPos.x + 0.36 * q.impact - (q.boss ? 1.13 : 1.59) * q.counter,
        0.09 * Math.abs(Math.sin(this.motionTime * 5)) + 0.16 * q.impact,
        this.monsterPos.z,
      );
      mon.rotation.z = -0.22 * q.impact + 0.13 * q.counter;
      const size = 1 - q.vanish;
      mon.scale.set(size * (1 + 0.12 * q.counter), size * (1 - 0.14 * q.counter), size);
      if (crossed(beats.first) || (this.won && crossed(beats.finish))) {
        const lead = this.actors.find((a) => !a.downed) ?? this.actors[0];
        const color = lead?.mascot?.isSideProfile ? 0x6edfff : lead?.mascot ? 0xff9367 : 0xffdf80;
        this.spawnSparks(8.33, q.boss ? 1.22 : 0.93, 5.12, color, q.boss ? 13 : 8);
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

// ============================================================
// 城镇欧式石砖体素积木套件（Town Voxel Kit）
//
// 设计目标：
// 1. 全数据驱动：后端给出蓝图 (tiles / buildings / props / exits)，
//    前端直接拼装出多类差异化欧式石砖建筑 + 欧式小品。
// 2. 风格与农场 100% 统一：同款精细体素颗粒、浅暖灰石砌墙基、
//    半木构/红砖立面、坡屋顶、窗台花箱与共享昼夜暖光系统。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";
import type { AtmosphereSystem } from "../../engine/lighting.ts";
import { appendPineTree, appendBroadleafTree } from "../props/trees.ts";
import { buildLighthouseRenovationMesh, buildLibraryRenovationMesh } from "./renovations.ts";
import { appendRock, appendBerryBush, appendTuft } from "../props/understory.ts";
import { appendFountain, cafeTable, marketStall, parkBench, streetLamp, townGate, type GroundAt } from "./public-space.ts";
import { appendStreetFront, appendTownClock } from "./street-front.ts";

// ---------- 积木类型定义（与后端 /api/town 蓝图契约对齐） ----------

export type GroundBlockType =
  | "grass"         // 草地
  | "plaza"         // 浅灰广场石砖
  | "cobble"        // 暖灰鹅卵石地砖
  | "brick"         // 暖红陶砖地
  | "wood_deck"     // 木质平台/栈道
  | "water"         // 城镇水渠/小河
  | "terrace"       // 北侧市政高地石台（+0.65 抬高 + 石砌挡土墙护边）
  | "sand"          // 暖金海滩细沙
  | "shallow_water" // 清澈浅青蓝浅水/浅滩
  | "deep_water"    // 深蔚蓝远海/深湖水
  | "forest_floor"  // 湖畔/森林苔藓林地
  | "rock_floor"    // 山区浅灰/暖灰岩石地面
  | "cliff_ledge";  // 山区粗犷高地石台/岩阶（+0.65 抬高）

export type RoadBlockType =
  | "road_stone"   // 主干石板大道
  | "road_dirt"    // 乡间暖黄土路
  | "road_cobble"  // 商业街碎石巷
  | "bridge_wood"  // 跨水渠木桥
  | "bridge_stone" // 跨水渠石拱桥
  | "stairs_stone" // 高地石阶（平滑衔接 terrace 与 plaza）
  | "pier_wood";   // 架在水面上的木质钓鱼码头/栈桥

export type RoofTheme = "red" | "blue" | "green" | "ochre" | "slate";

export type TownBuildingType =
  | "clock_hall"    // 钟楼市政厅（全镇制高点）
  | "library"       // 石砖图书馆
  | "tavern"        // 红砖酒馆/旅社
  | "market"        // 集市百货铺（含烘焙坊）
  | "bakery"        // 石炉面包房（向后兼容）
  | "greenhouse"    // 温室花房/花店
  | "clinic"        // 欧式小镇诊所
  | "mill_forge"    // 水车磨坊/工匠工坊
  | "town_house"    // 错落欧式民居
  | "town_shop"     // 通用商铺（向后兼容）
  | "lighthouse"    // 海滨欧式石砌灯塔
  | "fish_hut"      // 海边/湖畔木质渔夫小屋/船屋
  | "mine_entrance" // 山区木框矿洞入口
  | "forest_cabin"; // 林间伐木/采集小木屋

export type TownPropType =
  | "fountain"      // 广场石砌喷泉（占 3×3）
  | "stall"         // 市集木棚摊位（占 2×1.5）
  | "bench"         // 公园木长椅
  | "lamp"          // 铁艺城镇路灯（入夜自动亮暖光）
  | "tree_planter"  // 石砌行道树花坛
  | "signpost"      // 城镇路标
  | "notice_board"  // 木框石基公告栏
  | "outdoor_table" // 欧式露天餐桌 + 双椅/遮阳伞
  | "flower_bed"    // 矮石框多彩花圃
  | "crates"        // 堆叠木箱与蔬果篮
  | "anvil"         // 石台铁砧与原木料堆
  | "stone_wall"    // 欧式矮石砌庭院围墙
  | "arch_gate"     // 镇口欧式石砌拱门（跨主路入口，不挡通行）
  | "rock"          // 海岸礁石/湖畔青石块
  | "boat"          // 停泊在水边的小木船
  | "reeds"         // 湖岸芦苇/香蒲丛
  | "shell"         // 沙滩贝壳/海星点缀
  | "wild_tree"     // 自然野树（无石框底座，长在林地/草地/绿坡）
  | "berry_bush"    // 结满红/蓝野果的灌木丛
  | "stump_log"     // 伐木树桩与卧倒原木
  | "campfire"      // 林间石圈营火（带暖橙火苗微光）
  | "ore_node";     // 山区闪光矿石岩簇

export interface TownTileSpec {
  x: number;
  y: number;
  kind: GroundBlockType | RoadBlockType;
}

export interface TownBuildingSpec {
  id: string;
  type: TownBuildingType;
  x: number;
  y: number;
  w: number;
  h: number;
  roof?: RoofTheme;
  /** 可选：门头招牌/遮阳棚主色 */
  accent?: RoofTheme;
  /** 可选：建筑外观变体（如 cottage / gable / balcony / timber） */
  variant?: string;
  /** 可选：主门朝向（默认 south；east/west 时南侧面向镜头立面仍保留丰富窗饰细节） */
  facing?: "north" | "south" | "east" | "west";
  /** 可选：建筑台地高程档位（1 = 抬高 +0.65 坐落于市政高地 terrace 上） */
  elevation?: number;
}

export interface TownPropSpec {
  id?: string;
  type: TownPropType;
  x: number;
  y: number;
  /** 朝向：0=朝南（正面）, 1=朝东, 2=朝北, 3=朝西 */
  rot?: number;
  variant?: RoofTheme | string;
}

export interface TownBlueprintExits {
  west?: { x: number; y: number };
  east?: { x: number; y: number };
  south?: { x: number; y: number };
  north?: { x: number; y: number };
}

export interface TownBlueprint {
  /** 地图标识（如 "town" / "beach" / "lake"，用于区分外围海面/森林收边策略） */
  id?: string;
  width: number;
  height: number;
  defaultGround: GroundBlockType;
  tiles: TownTileSpec[];
  buildings: TownBuildingSpec[];
  props: TownPropSpec[];
  resourceNodes?: ReadonlyArray<{ id: string; item: { id: string } }>;
  exits?: TownBlueprintExits;
  /** 可选钓鱼点坐标列表 */
  fishingSpots?: Array<{ x: number; y: number }>;
}

export interface TownBuildingHandle {
  renovation?: THREE.Group;
  group: THREE.Group;
  update?: (elapsedSec: number) => void;
  setClock?: (minutes: number) => void;
}

// ---------- 屋顶与欧式石砖色板 ----------

const ROOF_THEMES: Record<RoofTheme, { main: number[]; trim: number; awning: number }> = {
  red:   { main: [0xc4583c, 0xb64d33, 0xd16547], trim: 0x873724, awning: 0xc8503c },
  blue:  { main: [0x4a7396, 0x3f6587, 0x5680a6], trim: 0x2c4a66, awning: 0x3f78a8 },
  green: { main: [0x4c8758, 0x41764c, 0x589664], trim: 0x2c5435, awning: 0x4b9459 },
  ochre: { main: [0xd19842, 0xc38a36, 0xdda550], trim: 0x8c6021, awning: 0xd99b38 },
  slate: { main: [0x586270, 0x4d5663, 0x647080], trim: 0x38404b, awning: 0x5c6b7a },
};

const EURO_STONE = {
  light: 0xd7d3c8,
  mid: 0xbdb8ac,
  dark: 0x999489,
  trim: 0x7f7a70,
  coolLight: 0xcfd4d9,
  coolMid: 0xb1b8c0,
  coolDark: 0x8a929c,
  warmBrick: 0xb66048,
  warmBrickDark: 0x964c38,
  creamWall: 0xf2ead9,
  warmWall: 0xece0c8,
  glassTint: 0xaedde6,
};

function resolveRoofTheme(theme?: string, fallback: RoofTheme = "red"): { main: number[]; trim: number; awning: number } {
  if (theme && theme in ROOF_THEMES) {
    return ROOF_THEMES[theme as RoofTheme];
  }
  return ROOF_THEMES[fallback];
}

// ============================================================
// 1. 地面积木 & 道路积木绘制器
// ============================================================

export function appendTownTile(
  vb: VoxelBuilder,
  x: number,
  y: number,
  kind: GroundBlockType | RoadBlockType,
  season: string,
  ground?: GroundAt,
): void {
  const pal = getSeasonPalette(season);
  const rand = seededRand(x * 73856093 ^ y * 19349663 ^ kind.length * 97);

  switch (kind) {
    case "grass": {
      vb.block(x, -0.06, y, 1, 0.08, 1, pick(pal.grass, rand()), { topOnly: true });
      if (rand() > 0.78) {
        appendTuft(vb,x+.3+rand()*.4,y+.3+rand()*.4,pick(pal.grassAccent,rand()),season);
      }
      break;
    }

    case "plaza": {
      // 浅灰白广场大石砖（2×2 整齐拼接，带石缝立体感）
      vb.block(x, -0.06, y, 1, 0.08, 1, 0x9b978e, { topOnly: true });
      const tones = [0xd6d1c5, 0xccc6b8, 0xded9ce];
      for (let sx = 0; sx < 2; sx++) {
        for (let sz = 0; sz < 2; sz++) {
          vb.block(x + sx * 0.5 + 0.03, 0.02, y + sz * 0.5 + 0.03, 0.44, 0.06, 0.44, pick(tones, rand()), {
            skipBottom: true,
          });
        }
      }
      break;
    }

    case "cobble": {
      vb.block(x, -0.06, y, 1, 0.08, 1, 0x857f75, { topOnly: true });
      for (let sx = 0; sx < 2; sx++) {
        for (let sz = 0; sz < 2; sz++) {
          vb.block(
            x + sx * 0.5 + 0.05,
            0.02,
            y + sz * 0.5 + 0.05,
            0.4,
            0.07,
            0.4,
            pick(COMMON_COLORS.cobble, rand()),
            { skipBottom: true },
          );
        }
      }
      break;
    }

    case "brick": {
      // 暖红陶砖地（错缝排列）
      vb.block(x, -0.06, y, 1, 0.08, 1, 0x7a5649, { topOnly: true });
      const bricks = [0xb56b54, 0xa8604a, 0xc27760];
      vb.block(x + 0.04, 0.02, y + 0.04, 0.44, 0.06, 0.28, pick(bricks, rand()), { skipBottom: true });
      vb.block(x + 0.52, 0.02, y + 0.04, 0.44, 0.06, 0.28, pick(bricks, rand()), { skipBottom: true });
      vb.block(x + 0.24, 0.02, y + 0.36, 0.52, 0.06, 0.28, pick(bricks, rand()), { skipBottom: true });
      vb.block(x + 0.04, 0.02, y + 0.68, 0.44, 0.06, 0.28, pick(bricks, rand()), { skipBottom: true });
      vb.block(x + 0.52, 0.02, y + 0.68, 0.44, 0.06, 0.28, pick(bricks, rand()), { skipBottom: true });
      break;
    }

    case "wood_deck": {
      vb.block(x, -0.04, y, 1, 0.08, 1, COMMON_COLORS.timberDark, { skipBottom: true });
      for (let p = 0; p < 3; p++) {
        vb.block(x + 0.02, 0.04, y + p * 0.33 + 0.02, 0.96, 0.07, 0.29, pick(COMMON_COLORS.woodFence, rand()), {
          skipBottom: true,
        });
      }
      break;
    }

    case "water": {
      // 下沉水渠底部，水面和岸线由 scene.ts 统一生成
      vb.block(x, -0.65, y, 1, 0.2, 1, pal.waterDeep, { skipBottom: true });
      break;
    }

    case "road_stone": {
      // 主干石板大道（明亮平整大石块，适合城镇主路）
      vb.block(x, -0.05, y, 1, 0.08, 1, 0x8f8a80, { topOnly: true });
      const stones = [0xc2bdb2, 0xb8b2a6, 0xcac5ba];
      vb.block(x + 0.04, 0.03, y + 0.04, 0.92, 0.07, 0.44, pick(stones, rand()), { skipBottom: true });
      vb.block(x + 0.04, 0.03, y + 0.52, 0.44, 0.07, 0.44, pick(stones, rand()), { skipBottom: true });
      vb.block(x + 0.52, 0.03, y + 0.52, 0.44, 0.07, 0.44, pick(stones, rand()), { skipBottom: true });
      break;
    }

    case "road_dirt": {
      vb.block(x, -0.05, y, 1, 0.08, 1, pick(pal.dirt, rand()), { topOnly: true });
      if (rand() < 0.26) {
        vb.block(
          x + 0.2 + rand() * 0.3,
          0.03,
          y + 0.2 + rand() * 0.3,
          0.32,
          0.05,
          0.28,
          pick(COMMON_COLORS.cobble, rand()),
          { skipBottom: true },
        );
      }
      break;
    }

    case "road_cobble": {
      vb.block(x, -0.05, y, 1, 0.08, 1, 0x998c7a, { topOnly: true });
      for (let i = 0; i < 4; i++) {
        const sx = (i % 2) * 0.48 + 0.06;
        const sz = Math.floor(i / 2) * 0.48 + 0.06;
        vb.block(x + sx, 0.03, y + sz, 0.4, 0.06, 0.38, pick(COMMON_COLORS.cobble, rand()), {
          skipBottom: true,
        });
      }
      break;
    }

    case "bridge_wood": {
      // 跨水渠木桥（桥墩 + 木板 + 两侧矮木栏）
      vb.block(x, -0.65, y, 1, 0.2, 1, pal.waterDeep, { skipBottom: true });
      vb.block(x + 0.08, -0.45, y + 0.08, 0.16, 0.58, 0.16, COMMON_COLORS.timberDark, { skipBottom: true });
      vb.block(x + 0.76, -0.45, y + 0.76, 0.16, 0.58, 0.16, COMMON_COLORS.timberDark, { skipBottom: true });
      for (let p = 0; p < 3; p++) {
        vb.block(x + p * 0.33 + 0.02, 0.12, y + 0.04, 0.29, 0.1, 0.92, pick(COMMON_COLORS.woodFence, rand()));
      }
      vb.block(x, 0.22, y + 0.02, 1, 0.16, 0.1, COMMON_COLORS.timberDark);
      vb.block(x, 0.22, y + 0.88, 1, 0.16, 0.1, COMMON_COLORS.timberDark);
      break;
    }

    case "bridge_stone": {
      // 欧式石拱桥（水下石墩 + 厚重微拱石板桥面 + 两侧石砌护栏与石垛）
      vb.block(x, -0.65, y, 1, 0.2, 1, pal.waterDeep, { skipBottom: true });
      // 左右水下石拱脚墩
      vb.block(x + 0.04, -0.45, y + 0.06, 0.22, 0.56, 0.22, EURO_STONE.dark, { skipBottom: true });
      vb.block(x + 0.74, -0.45, y + 0.72, 0.22, 0.56, 0.22, EURO_STONE.dark, { skipBottom: true });
      // 微拱厚石桥面（主石层 + 表面错缝石砖）
      vb.block(x, 0.08, y, 1, 0.14, 1, EURO_STONE.mid);
      const slabTones = [EURO_STONE.light, 0xcac4b8, 0xdad5ca];
      vb.block(x + 0.04, 0.22, y + 0.14, 0.44, 0.06, 0.34, pick(slabTones, rand()), { skipBottom: true });
      vb.block(x + 0.52, 0.22, y + 0.14, 0.44, 0.06, 0.34, pick(slabTones, rand()), { skipBottom: true });
      vb.block(x + 0.04, 0.22, y + 0.52, 0.44, 0.06, 0.34, pick(slabTones, rand()), { skipBottom: true });
      vb.block(x + 0.52, 0.22, y + 0.52, 0.44, 0.06, 0.34, pick(slabTones, rand()), { skipBottom: true });
      // 双格桥面只在临水的外缘建护栏，接路处加宽端柱。
      const first = ground?.(x - 1, y) !== "bridge_stone";
      const last = ground?.(x + 1, y) !== "bridge_stone";
      for (const side of [-1, 1]) {
        if (ground?.(x, y + side) === "bridge_stone") continue;
        const edge = y + .5 + side * .43;
        vb.box(x + .5, .36, edge, 1, .28, .14, EURO_STONE.dark);
        vb.box(x + .5, .54, edge, 1, .10, .19, EURO_STONE.light);
        vb.box(x + .5, .39, edge + side * .08, .96, .10, .06, 0x387477);
        const u = x + (first ? .15 : last ? .85 : .5);
        vb.box(u, .54, edge, .20, .31, .23, 0x788289);
        vb.box(u, .71, edge, .26, .09, .27, 0xe5d8bc);
        if (first || last) {
          vb.box(u, .86, edge, .22, .23, .22, 0x365766);
          vb.box(u, 1, edge, .25, .09, .25, 0xe7b758);
        }
      }
      break;
    }

    case "terrace": {
      // 北侧市政高地石台（+0.65 抬高 + 深暖灰石砌挡土墙体 + 浅灰石砖台面）
      vb.block(x, -0.06, y, 1, 0.68, 1, EURO_STONE.dark, { skipBottom: true });
      const topTones = [0xdcd7cb, 0xd2cdc0, 0xe3dfd4];
      for (let sx = 0; sx < 2; sx++) {
        for (let sz = 0; sz < 2; sz++) {
          vb.block(x + sx * 0.5 + 0.03, 0.62, y + sz * 0.5 + 0.03, 0.44, 0.06, 0.44, pick(topTones, rand()), {
            skipBottom: true,
          });
        }
      }
      break;
    }

    case "stairs_stone": {
      // 宽石阶（3 级浅灰石台阶从南侧 y=0 平滑升至北侧 y=0.65 衔接市政高地）
      vb.block(x, -0.05, y, 1, 0.08, 1, EURO_STONE.dark, { topOnly: true });
      vb.block(x + 0.02, 0.02, y + 0.66, 0.96, 0.21, 0.34, EURO_STONE.light, { skipBottom: true });
      vb.block(x + 0.02, 0.02, y + 0.33, 0.96, 0.43, 0.34, 0xd4cfc3, { skipBottom: true });
      vb.block(x + 0.02, 0.02, y + 0.0, 0.96, 0.65, 0.34, EURO_STONE.light, { skipBottom: true });
      break;
    }

    case "sand": {
      // 暖金海滩细沙（微起伏暖沙色块变化 + 零星微沙粒点缀）
      const sandTones =
        season === "winter"
          ? [0xdcd5c2, 0xd4ccb8, 0xe4decb]
          : [0xe9d39c, 0xe2c98e, 0xf0dca8, 0xdcc182];
      vb.block(x, -0.06, y, 1, 0.08, 1, pick(sandTones, rand()), { topOnly: true });
      if (rand() > 0.72) {
        vb.block(x + 0.16 + rand() * 0.45, 0.02, y + 0.16 + rand() * 0.45, 0.34, 0.04, 0.26, pick(sandTones, rand()), {
          skipBottom: true,
        });
      }
      break;
    }

    case "shallow_water": {
      // 清澈浅滩沙底
      vb.block(x, -0.45, y, 1, 0.16, 1, 0xa8c8b8, { skipBottom: true });
      break;
    }

    case "deep_water": {
      // 深蔚蓝远海/深湖底
      vb.block(x, -0.92, y, 1, 0.2, 1, 0x1b4c78, { skipBottom: true });
      break;
    }

    case "pier_wood": {
      // 架在水面上的木质钓鱼码头/栈桥（水下粗木桩 + 抬高木板横条 + 边沿低挡条）
      vb.block(x, -0.58, y, 1, 0.18, 1, 0x3b768f, { skipBottom: true });
      if ((x + y) % 2 === 0) {
        vb.block(x + 0.08, -0.46, y + 0.08, 0.18, 0.62, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(x + 0.74, -0.46, y + 0.74, 0.18, 0.62, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
      }
      for (let p = 0; p < 3; p++) {
        vb.block(x + 0.02, 0.16, y + p * 0.33 + 0.02, 0.96, 0.09, 0.29, pick(COMMON_COLORS.woodFence, rand()));
      }
      break;
    }

    case "forest_floor": {
      // 湖畔苔藓林地（柔和深绿草苔色 + 偶尔浅苔/落叶微粒）
      const mossTones =
        season === "winter"
          ? [0x8ea69a, 0x7e968b, 0x9eb5aa]
          : season === "autumn"
            ? [0x6e8549, 0x7d8c46, 0x5d7442]
            : [0x4c7c48, 0x568a50, 0x437041, 0x629659];
      vb.block(x, -0.06, y, 1, 0.08, 1, pick(mossTones, rand()), { topOnly: true });
      if (rand() > 0.74) {
        appendTuft(vb,x+.25+rand()*.45,y+.25+rand()*.45,pick(pal.grassAccent,rand()),season);
      }
      break;
    }

    case "rock_floor": {
      // 山区浅灰/暖灰岩石地面（带微噪点碎岩块纹理）
      const rockTones = [0x9a968e, 0x8e8a82, 0xa4a097, 0x84817a];
      vb.block(x, -0.06, y, 1, 0.08, 1, pick(rockTones, rand()), { topOnly: true });
      if (rand() > 0.62) {
        vb.block(
          x + 0.14 + rand() * 0.44,
          0.02,
          y + 0.14 + rand() * 0.44,
          0.34,
          0.06,
          0.30,
          pick(rockTones, rand()),
          { skipBottom: true },
        );
      }
      break;
    }

    case "cliff_ledge": {
      // 山区粗犷高地石台/岩阶（抬高 +0.65，粗石立壁 + 顶部碎岩面）
      const cliffWall = [0x6f6c66, 0x7b7770, 0x64625c];
      const cliffTop = season === "winter" ? [0xdce4ec, 0xcbd5df] : [0x9d9990, 0x8f8b83, 0xa6a298];
      vb.block(x, -0.06, y, 1, 0.68, 1, pick(cliffWall, rand()), { skipBottom: true });
      vb.block(x + 0.04, 0.62, y + 0.04, 0.92, 0.06, 0.92, pick(cliffTop, rand()), { skipBottom: true });
      if (rand() > 0.68) {
        vb.block(x + 0.18 + rand() * 0.35, 0.68, y + 0.18 + rand() * 0.35, 0.32, 0.06, 0.28, pick(cliffTop, rand()), {
          skipBottom: true,
        });
      }
      break;
    }
  }
}

// ============================================================
// 2. 欧式建筑通用体素构件辅助函数
// ============================================================

function appendStoneCornerQuoins(
  vb: VoxelBuilder,
  x0: number,
  y0: number,
  z0: number,
  w: number,
  h: number,
  d: number,
  colorA: number,
  colorB: number,
): void {
  const step = 0.42;
  const rows = Math.max(2, Math.floor(h / step));
  for (let i = 0; i < rows; i++) {
    const ry = y0 + i * step;
    const rh = Math.min(step - 0.04, y0 + h - ry);
    if (rh <= 0.06) break;
    const col = i % 2 === 0 ? colorA : colorB;
    const q = i % 2 === 0 ? 0.24 : 0.18;
    vb.block(x0 - 0.04, ry, z0 - 0.04, q, rh, q, col);
    vb.block(x0 + w - q + 0.04, ry, z0 - 0.04, q, rh, q, col);
    vb.block(x0 - 0.04, ry, z0 + d - q + 0.04, q, rh, q, col);
    vb.block(x0 + w - q + 0.04, ry, z0 + d - q + 0.04, q, rh, q, col);
  }
}

function appendWindow(
  vb: VoxelBuilder,
  glowVb: VoxelBuilder,
  wx: number,
  wy: number,
  frontZ: number,
  winW: number,
  winH: number,
  opts?: {
    arched?: boolean;
    flowerBox?: boolean;
    frameCol?: number;
    rand?: () => number;
  },
): void {
  const frameCol = opts?.frameCol ?? COMMON_COLORS.timberDark;
  vb.block(wx - 0.08, wy, frontZ - 0.02, winW + 0.16, winH + 0.16, 0.12, frameCol);
  glowVb.block(wx, wy + 0.08, frontZ + 0.04, winW, winH, 0.08, COMMON_COLORS.windowNight);
  // 十字窗棂
  vb.block(wx + winW * 0.5 - 0.04, wy + 0.08, frontZ + 0.09, 0.08, winH, 0.04, frameCol);
  vb.block(wx, wy + winH * 0.52, frontZ + 0.09, winW, 0.07, 0.04, frameCol);
  // 拱形窗顶装饰
  if (opts?.arched) {
    vb.block(wx + 0.06, wy + winH + 0.12, frontZ - 0.01, winW - 0.12, 0.18, 0.14, EURO_STONE.light);
    glowVb.block(wx + 0.14, wy + winH + 0.06, frontZ + 0.05, winW - 0.28, 0.14, 0.07, COMMON_COLORS.windowNight);
  }
  // 窗台石/木托
  vb.block(wx - 0.11, wy - 0.1, frontZ + 0.03, winW + 0.22, 0.12, 0.2, COMMON_COLORS.timberMid);
  // 可选窗台花箱与多彩小花
  if (opts?.flowerBox) {
    const r = opts.rand ?? (() => 0.5);
    vb.block(wx - 0.06, wy - 0.22, frontZ + 0.06, winW + 0.12, 0.2, 0.22, 0x8f5633);
    vb.block(wx, wy - 0.06, frontZ + 0.09, winW, 0.14, 0.16, 0x4f8c46);
    const flCols = [0xe85a6b, 0xf2c94c, 0xf7f2e8, 0x9b6be8];
    const count = Math.max(2, Math.floor(winW / 0.3));
    for (let i = 0; i < count; i++) {
      const fx = wx + 0.08 + (i + 0.3) * ((winW - 0.16) / count);
      vb.block(fx, wy + 0.05, frontZ + 0.12, 0.12, 0.12, 0.12, pick(flCols, r()));
    }
  }
}

function appendDoor(
  vb: VoxelBuilder,
  doorCx: number,
  wallY: number,
  frontZ: number,
  doorW: number,
  doorH: number,
  opts?: { arched?: boolean; stoneSteps?: number; doorCol?: number },
): void {
  const doorCol = opts?.doorCol ?? 0x7c482a;
  vb.block(
    doorCx - doorW * 0.5 - 0.1,
    wallY,
    frontZ - 0.04,
    doorW + 0.2,
    doorH + 0.12,
    0.14,
    opts?.arched ? EURO_STONE.mid : COMMON_COLORS.timberDark,
  );
  vb.block(doorCx - doorW * 0.5, wallY, frontZ, doorW, doorH, 0.11, doorCol);
  if (opts?.arched) {
    vb.block(
      doorCx - doorW * 0.38,
      wallY + doorH + 0.08,
      frontZ - 0.03,
      doorW * 0.76,
      0.24,
      0.16,
      EURO_STONE.light,
    );
    vb.block(doorCx - doorW * 0.30, wallY + doorH - 0.04, frontZ + 0.02, doorW * 0.60, 0.2, 0.1, doorCol);
  }
  vb.block(doorCx + doorW * 0.24, wallY + doorH * 0.46, frontZ + 0.09, 0.09, 0.12, 0.06, 0xf2c94c);

  // 门口石台阶
  const steps = opts?.stoneSteps ?? 1;
  for (let s = 0; s < steps; s++) {
    const sw = doorW + 0.36 + s * 0.28;
    const sh = Math.max(0.14, wallY * ((steps - s) / steps));
    vb.block(doorCx - sw * 0.5, 0, frontZ + 0.06 + s * 0.28, sw, sh, 0.32, EURO_STONE.light, {
      skipBottom: true,
    });
  }
}

function appendPitchedRoof(
  vb: VoxelBuilder,
  x0: number,
  roofBaseY: number,
  z0: number,
  W: number,
  bodyD: number,
  wallCol: number,
  theme: { main: number[]; trim: number },
  isWinter: boolean,
  rand: () => number,
  opts?: { axis?: "ew" | "ns"; heightScale?: number; overX?: number; overZ?: number },
): number {
  const axis = opts?.axis ?? "ew";
  const u = 0.24 * (opts?.heightScale ?? 1);
  const span = axis === "ew" ? bodyD : W;
  const layers = Math.max(5, Math.min(9, Math.round(span * 1.9)));
  const overX = opts?.overX ?? 0.34;
  const overZ = opts?.overZ ?? 0.28;
  const tileThick = 0.38;

  if (axis === "ew") {
    // 屋脊沿东西（X 轴），南北两面坡（严格消除内墙与瓦片、上下层及屋脊的共面 Z-fighting）
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const layerD = (bodyD + overZ * 2) * (1 - t * 0.85);
      const lz = z0 + bodyD * 0.5 - layerD * 0.5;
      const ly = roofBaseY + i * u;

      const innerD = layerD - tileThick * 2 - 0.04;
      if (i < layers - 1 && innerD > 0.08) {
        vb.block(x0 + 0.2, ly + 0.01, lz + tileThick + 0.02, W - 0.4, u - 0.03, innerD, wallCol);
      }
      const rStart = x0 - overX;
      const rW = W + overX * 2;
      const seg = 0.62;
      const singleStrip = layerD <= tileThick * 2 + 0.04;
      for (let rx = rStart; rx < rStart + rW - 0.04; rx += seg) {
        const sw = Math.min(seg, rStart + rW - rx);
        const col = isWinter && i >= 3 && rand() > 0.35 ? 0xeef5fa : pick(theme.main, rand());
        if (singleStrip) {
          vb.block(rx, ly, lz, sw, u, layerD, col);
        } else {
          vb.block(rx, ly, lz, sw, u, tileThick, col);
          vb.block(rx, ly, lz + layerD - tileThick, sw, u, tileThick, col);
        }
      }
      if (i === layers - 1) {
        vb.block(
          rStart - 0.04,
          ly + u,
          z0 + bodyD * 0.5 - 0.24,
          rW + 0.08,
          0.22,
          0.48,
          isWinter ? 0xf2f7fa : theme.trim,
        );
      }
    }
  } else {
    // 屋脊沿南北（Z 轴），山墙朝前（适合 gable 民居）
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const layerW = (W + overX * 2) * (1 - t * 0.85);
      const lx = x0 + W * 0.5 - layerW * 0.5;
      const ly = roofBaseY + i * u;

      const innerW = layerW - tileThick * 2 - 0.04;
      if (i < layers - 1 && innerW > 0.08) {
        vb.block(lx + tileThick + 0.02, ly + 0.01, z0 + 0.2, innerW, u - 0.03, bodyD - 0.4, wallCol);
      }
      const rStart = z0 - overZ;
      const rD = bodyD + overZ * 2;
      const seg = 0.62;
      const singleStrip = layerW <= tileThick * 2 + 0.04;
      for (let rz = rStart; rz < rStart + rD - 0.04; rz += seg) {
        const sd = Math.min(seg, rStart + rD - rz);
        const col = isWinter && i >= 3 && rand() > 0.35 ? 0xeef5fa : pick(theme.main, rand());
        if (singleStrip) {
          vb.block(lx, ly, rz, layerW, u, sd, col);
        } else {
          vb.block(lx, ly, rz, tileThick, u, sd, col);
          vb.block(lx + layerW - tileThick, ly, rz, tileThick, u, sd, col);
        }
      }
      if (i === layers - 1) {
        vb.block(
          x0 + W * 0.5 - 0.24,
          ly + u,
          rStart - 0.04,
          0.48,
          0.22,
          rD + 0.08,
          isWinter ? 0xf2f7fa : theme.trim,
        );
      }
    }
  }
  return layers * u;
}

/**
 * 为朝东/朝西建筑的「面向镜头南侧立面」补充丰富的欧式窗饰、花箱、木柱/石柱与夜间暖光，
 * 避免固定斜俯视镜头看到一面光秃秃的侧墙。
 */
function appendSouthFacingSideFacade(
  vb: VoxelBuilder,
  glowVb: VoxelBuilder,
  side: "left" | "right",
  W: number,
  bodyD: number,
  wallY: number,
  wallH: number,
  opts: {
    arched?: boolean;
    twoStory?: boolean;
    frameCol?: number;
    rand: () => number;
  },
): void {
  const isLeft = side === "left";
  const wallX = isLeft ? 0.16 : W - 0.16;
  const outSign = isLeft ? -1 : 1;
  const frameCol = opts.frameCol ?? COMMON_COLORS.timberDark;
  const winW = Math.min(0.92, Math.max(0.68, bodyD * 0.24));
  const winH = opts.twoStory ? 0.78 : Math.min(1.15, wallH * 0.45);
  const zPositions =
    bodyD >= 4.2
      ? [bodyD * 0.26 - winW * 0.5, bodyD * 0.72 - winW * 0.5]
      : [bodyD * 0.5 - winW * 0.5];

  const drawSideWindow = (wz: number, wy: number, withFlowerBox: boolean) => {
    const fx = isLeft ? wallX - 0.08 : wallX - 0.04;
    vb.block(fx, wy, wz - 0.08, 0.12, winH + 0.16, winW + 0.16, frameCol);
    glowVb.block(
      isLeft ? wallX - 0.11 : wallX + 0.03,
      wy + 0.08,
      wz,
      0.08,
      winH,
      winW,
      COMMON_COLORS.windowNight,
    );
    // 十字窗棂
    const mullX = isLeft ? wallX - 0.13 : wallX + 0.09;
    vb.block(mullX, wy + 0.08, wz + winW * 0.5 - 0.04, 0.04, winH, 0.08, frameCol);
    vb.block(mullX, wy + winH * 0.52, wz, 0.04, 0.07, winW, frameCol);
    if (opts.arched) {
      vb.block(fx, wy + winH + 0.12, wz + 0.06, 0.14, 0.16, winW - 0.12, EURO_STONE.light);
    }
    // 窗台托板
    vb.block(
      isLeft ? wallX - 0.18 : wallX - 0.02,
      wy - 0.10,
      wz - 0.10,
      0.20,
      0.12,
      winW + 0.20,
      COMMON_COLORS.timberMid,
    );
    if (withFlowerBox) {
      const boxX = isLeft ? wallX - 0.22 : wallX + 0.02;
      vb.block(boxX, wy - 0.22, wz - 0.04, 0.20, 0.18, winW + 0.08, 0x8f5633);
      vb.block(boxX + (isLeft ? -0.02 : 0.02), wy - 0.06, wz, 0.16, 0.14, winW, 0x4f8c46);
      const flCols = [0xe85a6b, 0xf2c94c, 0xf7f2e8, 0x9b6be8];
      vb.block(
        boxX + (isLeft ? -0.03 : 0.05),
        wy + 0.05,
        wz + winW * 0.28,
        0.12,
        0.12,
        0.12,
        pick(flCols, opts.rand()),
      );
      vb.block(
        boxX + (isLeft ? -0.03 : 0.05),
        wy + 0.05,
        wz + winW * 0.68,
        0.12,
        0.12,
        0.12,
        pick(flCols, opts.rand()),
      );
    }
  };

  // 中央装饰竖柱，打破整面侧墙单调感
  vb.block(
    isLeft ? wallX - 0.08 : wallX - 0.04,
    wallY,
    bodyD * 0.5 - 0.09,
    0.12,
    wallH,
    0.18,
    frameCol,
  );
  for (const wz of zPositions) {
    drawSideWindow(wz, wallY + 0.58, true);
    if (opts.twoStory && wallH >= 2.8) {
      drawSideWindow(wz, wallY + wallH * 0.56, false);
    }
  }
  // 侧壁铁艺小壁灯
  const lampZ = bodyD * 0.5;
  vb.block(wallX + outSign * 0.08, wallY + 1.55, lampZ - 0.05, 0.18, 0.10, 0.10, COMMON_COLORS.iron);
  glowVb.block(wallX + outSign * 0.16, wallY + 1.32, lampZ - 0.10, 0.18, 0.24, 0.20, 0xffd578);
}

function appendAwning(
  vb: VoxelBuilder,
  x0: number,
  x1: number,
  awningY: number,
  frontZ: number,
  primaryCol: number,
  depth = 0.72,
): void {
  const stripeW = 0.42;
  let idx = 0;
  for (let ax = x0; ax < x1 - 0.05; ax += stripeW) {
    const sw = Math.min(stripeW, x1 - ax);
    const col = idx % 2 === 0 ? primaryCol : 0xfaf4e6;
    vb.block(ax, awningY + 0.16, frontZ + 0.02, sw, 0.14, depth * 0.62, col);
    vb.block(ax, awningY, frontZ + depth * 0.46, sw, 0.18, depth * 0.52, col);
    idx++;
  }
}

// ============================================================
// 3. 八类欧式石砖城镇建筑构建器（+ 兼容 town_shop）
// ============================================================

export function buildTownBuildingBlock(
  spec: TownBuildingSpec,
  season: string,
  atmosphere: AtmosphereSystem,
): TownBuildingHandle {
  const group = new THREE.Group();
  group.name = `town-building:${spec.id}:${spec.type}`;
  let renovation:THREE.Group|undefined;
  const modelRoot = new THREE.Group();
  group.add(modelRoot);

  const vb = new VoxelBuilder();
  const glowVb = new VoxelBuilder();
  const glassVb = new VoxelBuilder();
  const rand = seededRand(spec.x * 313 ^ spec.y * 977 ^ spec.w * 17 ^ spec.type.length * 53);

  const worldW = Math.max(3, spec.w);
  const worldD = Math.max(3, spec.h);
  const facing = spec.facing === "east" || spec.facing === "west" ? spec.facing : "south";
  const isSideFacing = facing === "east" || facing === "west";
  // 朝东/西时交换局部宽高，确保旋转后严格落在世界 [0, worldW] × [0, worldD] 占格内
  const W = isSideFacing ? worldD : worldW;
  const D = isSideFacing ? worldW : worldD;
  const bodyD = Math.max(2.5, D - 0.55);
  const frontZ = bodyD - 0.16;
  const isWinter = season === "winter";

  let doorCx = W * 0.5;
  let lightY = 2.1;
  let lightRange = 10.5;
  let sideFacadeWallY = 0.38;
  let sideFacadeWallH = 2.25;
  let sideFacadeArched = false;
  let sideFacadeTwoStory = false;
  let sideFacadeFrameCol: number = COMMON_COLORS.timberDark;
  let updater: TownBuildingHandle["update"];
  let setClock: TownBuildingHandle["setClock"];

  switch (spec.type) {
    // --------------------------------------------------------
    // (1) 钟楼市政厅（全镇制高点：石砌大厅 + 尖顶钟楼 + 四面时钟表盘）
    // --------------------------------------------------------
    case "clock_hall": {
      const theme = resolveRoofTheme(spec.roof, "slate");
      const wallY = 0.48;
      const hallH = 3.05;

      // 厚重双阶石基
      vb.block(0.06, 0, 0.06, W - 0.12, wallY, bodyD - 0.12, EURO_STONE.dark, { skipBottom: true });
      vb.block(0.14, wallY, 0.14, W - 0.28, hallH, bodyD - 0.28, EURO_STONE.light);
      appendStoneCornerQuoins(vb, 0.14, wallY, 0.14, W - 0.28, hallH, bodyD - 0.28, EURO_STONE.mid, EURO_STONE.dark);
      // 屋檐石线脚
      vb.block(0.06, wallY + hallH - 0.18, 0.06, W - 0.12, 0.22, bodyD - 0.12, EURO_STONE.mid);

      // 中央石阶拱形大门
      doorCx = W * 0.5;
      appendDoor(vb, doorCx, wallY, frontZ, 1.24, 1.85, { arched: true, stoneSteps: 2, doorCol: 0x623b24 });
      // 门上方徽章石匾
      vb.block(doorCx - 0.85, wallY + 2.22, frontZ + 0.04, 1.7, 0.42, 0.12, EURO_STONE.mid);
      vb.block(doorCx - 0.22, wallY + 2.30, frontZ + 0.12, 0.44, 0.26, 0.08, 0xe8b948);

      // 左右两侧拱形高窗
      const winW = 0.82;
      if (W >= 5.5) {
        appendWindow(vb, glowVb, 0.72, wallY + 0.65, frontZ, winW, 1.45, {
          arched: true,
          frameCol: EURO_STONE.trim,
          flowerBox: true,
          rand,
        });
        appendWindow(vb, glowVb, W - 0.72 - winW, wallY + 0.65, frontZ, winW, 1.45, {
          arched: true,
          frameCol: EURO_STONE.trim,
          flowerBox: true,
          rand,
        });
      }

      // 主厅坡屋顶
      const roofH = appendPitchedRoof(
        vb,
        0,
        wallY + hallH,
        0,
        W,
        bodyD,
        EURO_STONE.light,
        theme,
        isWinter,
        rand,
        { axis: "ew", heightScale: 0.92 },
      );

      // 突出高耸石砌钟楼塔身（居中偏后，拔高成为全镇制高点）
      const towerW = Math.max(2.3, Math.min(3.1, W * 0.42));
      const towerX = W * 0.5 - towerW * 0.5;
      const towerZ = bodyD * 0.5 - towerW * 0.5;
      const towerBaseY = wallY + hallH + roofH * 0.35;
      const towerH = 3.55;
      vb.block(towerX, towerBaseY, towerZ, towerW, towerH, towerW, EURO_STONE.light);
      appendStoneCornerQuoins(vb, towerX, towerBaseY, towerZ, towerW, towerH, towerW, EURO_STONE.mid, EURO_STONE.dark);
      // 钟楼顶部石挑檐
      vb.block(towerX - 0.16, towerBaseY + towerH - 0.16, towerZ - 0.16, towerW + 0.32, 0.24, towerW + 0.32, EURO_STONE.mid);

      // 醒目大时钟表盘（正南面与东西侧面，入夜表盘微发暖光！）
      const dialY = towerBaseY + towerH * 0.56;
      const dialS = Math.min(1.38, towerW * 0.56);
      const dialFrontZ = towerZ + towerW + 0.02;
      setClock = appendTownClock(modelRoot, vb, atmosphere, W / 2, dialY, dialFrontZ, dialS);
      // 东西侧面小表盘
      for (const side of [-1, 1]) {
        const sx = side < 0 ? towerX - 0.08 : towerX + towerW;
        vb.block(sx, dialY - dialS * 0.42, bodyD * 0.5 - dialS * 0.42, 0.08, dialS * 0.84, dialS * 0.84, 0xd4a442);
        glowVb.block(sx + (side < 0 ? -0.02 : 0.03), dialY - dialS * 0.34, bodyD * 0.5 - dialS * 0.34, 0.06, dialS * 0.68, dialS * 0.68, 0xfff3cf);
      }

      // 陡峭四坡尖顶 + 金色风向标（层高与步距严格一致，零共面重叠）
      const spireBaseY = towerBaseY + towerH + 0.08;
      const spireSteps = 7;
      for (let i = 0; i < spireSteps; i++) {
        const t = i / (spireSteps - 1);
        const sw = (towerW + 0.42) * (1 - t * 0.86);
        const col = isWinter && i >= 3 ? 0xeef5fa : pick(theme.main, rand());
        vb.block(W * 0.5 - sw * 0.5, spireBaseY + i * 0.32, bodyD * 0.5 - sw * 0.5, sw, 0.32, sw, col);
      }
      const topY = spireBaseY + spireSteps * 0.32;
      vb.block(W * 0.5 - 0.06, topY, bodyD * 0.5 - 0.06, 0.12, 0.95, 0.12, 0xe8b948);
      vb.block(W * 0.5 - 0.28, topY + 0.65, bodyD * 0.5 - 0.05, 0.56, 0.12, 0.10, 0xe8b948);

      sideFacadeWallY = wallY;
      sideFacadeWallH = hallH;
      sideFacadeArched = true;
      sideFacadeFrameCol = EURO_STONE.trim;
      lightY = 2.6;
      lightRange = 13.0;
      break;
    }

    // --------------------------------------------------------
    // (2) 石砖图书馆（冷灰石墙 + 石扶壁 + 拱形高窗 + 石阶柱廊 + 天窗山墙）
    // --------------------------------------------------------
    case "library": {
      const theme = resolveRoofTheme(spec.roof, "blue");
      const wallY = 0.52;
      const wallH = 3.05;

      // 高石基 + 厚重浅冷灰石砖主墙（平顶古典学术殿堂，彻底区分于双坡民居）
      vb.block(0.08, 0, 0.08, W - 0.16, wallY, bodyD - 0.12, EURO_STONE.coolDark, { skipBottom: true });
      vb.block(0.16, wallY, 0.16, W - 0.32, wallH, bodyD - 0.28, EURO_STONE.coolLight);
      appendStoneCornerQuoins(vb, 0.16, wallY, 0.16, W - 0.32, wallH, bodyD - 0.28, EURO_STONE.coolMid, EURO_STONE.coolDark);

      // 入口三层宽石台阶 + 四柱古典石门廊 + 蓝金书籍门楣
      doorCx = W * 0.5;
      appendDoor(vb, doorCx, wallY, frontZ, 1.06, 1.72, { arched: true, stoneSteps: 3, doorCol: 0x5c3c28 });
      for (const px of [doorCx - 1.25, doorCx - 0.72, doorCx + 0.50, doorCx + 1.03]) {
        vb.block(px, wallY, frontZ + 0.38, 0.22, 2.15, 0.22, EURO_STONE.coolMid);
        vb.block(px - 0.04, wallY + 2.12, frontZ + 0.34, 0.30, 0.14, 0.30, EURO_STONE.light);
      }
      vb.block(doorCx - 1.42, wallY + 2.24, frontZ + 0.02, 2.84, 0.26, 0.78, EURO_STONE.coolDark);
      // 门廊三角古典山花与书徽浮雕
      vb.block(doorCx - 1.15, wallY + 2.50, frontZ + 0.12, 2.30, 0.26, 0.56, EURO_STONE.coolMid);
      vb.block(doorCx - 0.72, wallY + 2.76, frontZ + 0.16, 1.44, 0.24, 0.48, EURO_STONE.coolLight);
      vb.block(doorCx - 0.28, wallY + 2.56, frontZ + 0.64, 0.56, 0.36, 0.08, 0xd4a656);

      renovation=buildLibraryRenovationMesh(atmosphere);
      renovation.position.set(doorCx,0,frontZ);

      // 两侧修长拱形书房高窗
      const winW = 0.72;
      const leftSpan = doorCx - 1.35;
      if (leftSpan >= 0.95) {
        appendWindow(vb, glowVb, 0.45, wallY + 0.55, frontZ, winW, 1.72, {
          arched: true,
          frameCol: EURO_STONE.coolDark,
        });
        appendWindow(vb, glowVb, W - 0.45 - winW, wallY + 0.55, frontZ, winW, 1.72, {
          arched: true,
          frameCol: EURO_STONE.coolDark,
        });
      }

      // 平顶古典石砌女儿墙（四周石垛围合，告别双坡瓦顶）
      const roofY = wallY + wallH;
      vb.block(0.06, roofY - 0.10, 0.06, W - 0.12, 0.22, bodyD - 0.12, EURO_STONE.coolDark);
      vb.block(0.16, roofY + 0.12, 0.16, W - 0.32, 0.16, bodyD - 0.32, isWinter ? 0xe8eff5 : theme.main[0]!);
      // 四周石砌女儿墙护栏与角柱
      const pH = 0.52;
      vb.block(0.10, roofY + 0.12, 0.10, W - 0.20, pH, 0.20, EURO_STONE.coolMid);
      vb.block(0.10, roofY + 0.12, bodyD - 0.30, W - 0.20, pH, 0.20, EURO_STONE.coolMid);
      vb.block(0.10, roofY + 0.12, 0.10, 0.20, pH, bodyD - 0.20, EURO_STONE.coolMid);
      vb.block(W - 0.30, roofY + 0.12, 0.10, 0.20, pH, bodyD - 0.20, EURO_STONE.coolMid);
      for (const cx of [0.06, W - 0.38]) {
        for (const cz of [0.06, bodyD - 0.38]) {
          vb.block(cx, roofY + 0.12, cz, 0.32, pH + 0.24, 0.32, EURO_STONE.coolLight);
        }
      }

      // 屋顶中央八角感蓝青玻璃采光穹顶（极具辨识度的图书馆天窗）
      const domeW = Math.min(3.1, W * 0.54);
      const domeD = Math.min(2.6, bodyD * 0.54);
      const domeX = W * 0.5 - domeW * 0.5;
      const domeZ = bodyD * 0.5 - domeD * 0.5;
      vb.block(domeX, roofY + 0.24, domeZ, domeW, 0.48, domeD, EURO_STONE.coolDark);
      glassVb.block(domeX + 0.14, roofY + 0.72, domeZ + 0.14, domeW - 0.28, 0.72, domeD - 0.28, 0x8cc9e8);
      vb.block(domeX + 0.24, roofY + 1.44, domeZ + 0.24, domeW - 0.48, 0.34, domeD - 0.48, theme.main[0]!);
      vb.block(W * 0.5 - 0.42, roofY + 1.78, bodyD * 0.5 - 0.42, 0.84, 0.26, 0.84, 0xd4a656);
      glowVb.block(W * 0.5 - 0.26, roofY + 0.88, bodyD * 0.5 - 0.26, 0.52, 0.36, 0.52, 0xffe49c);
      lightY = 2.4;
      break;
    }

    // --------------------------------------------------------
    // (3) 红砖酒馆/旅社（二层结构 + 挑出木阳台 + 暖挂灯 + 门口酒桶）
    // --------------------------------------------------------
    case "tavern": {
      const theme = resolveRoofTheme(spec.roof, "red");
      const wallY = 0.36;
      const floor1H = 1.95;
      const floor2H = 1.65;
      const totalH = floor1H + floor2H;

      // 一层红砖石墙
      vb.block(0.1, 0, 0.1, W - 0.2, wallY, bodyD - 0.15, EURO_STONE.dark, { skipBottom: true });
      vb.block(0.16, wallY, 0.16, W - 0.32, floor1H, bodyD - 0.28, EURO_STONE.warmBrick);
      // 层间木梁腰线
      vb.block(0.08, wallY + floor1H - 0.12, 0.08, W - 0.16, 0.2, bodyD - 0.16, COMMON_COLORS.timberDark);

      // 二层略挑出的奶油半木构旅社层
      vb.block(0.10, wallY + floor1H + 0.06, 0.10, W - 0.20, floor2H, bodyD - 0.20, EURO_STONE.creamWall);
      for (const bx of [0.10, W * 0.5 - 0.1, W - 0.30]) {
        vb.block(bx, wallY + floor1H + 0.06, frontZ + 0.02, 0.18, floor2H, 0.1, COMMON_COLORS.timberDark);
      }

      // 一楼正门偏左 + 门口木酒桶（2~3 个）+ 右侧暖窗
      doorCx = Math.max(1.3, W * 0.32);
      appendDoor(vb, doorCx, wallY, frontZ, 0.94, 1.52, { arched: true, stoneSteps: 1, doorCol: 0x6b3b20 });

      // 门口右侧木酒桶堆
      const barrelX = Math.min(W - 0.85, doorCx + 1.05);
      for (let b = 0; b < 2; b++) {
        const bx = barrelX + b * 0.56;
        vb.block(bx, 0, frontZ + 0.12, 0.46, 0.62, 0.46, 0x8d552c, { skipBottom: true });
        vb.block(bx - 0.02, 0.14, frontZ + 0.10, 0.50, 0.08, 0.50, COMMON_COLORS.iron);
        vb.block(bx - 0.02, 0.42, frontZ + 0.10, 0.50, 0.08, 0.50, COMMON_COLORS.iron);
      }

      // 一楼宽酒馆暖窗
      if (W >= 5) {
        appendWindow(vb, glowVb, W - 1.75, wallY + 0.48, frontZ, 1.15, 0.95, { flowerBox: true, rand });
      }

      // 二楼挑出木阳台 + 栏杆 + 暖挂灯 + 阳台门窗
      const balW = Math.min(W - 0.9, Math.max(2.2, W * 0.56));
      const balX = W * 0.5 - balW * 0.5;
      const balY = wallY + floor1H + 0.04;
      vb.block(balX, balY, frontZ + 0.06, balW, 0.16, 0.72, COMMON_COLORS.timberDark);
      // 阳台立柱与横栏
      for (let px = balX + 0.06; px <= balX + balW - 0.12; px += 0.55) {
        vb.block(px, balY + 0.16, frontZ + 0.66, 0.1, 0.54, 0.1, COMMON_COLORS.timberMid);
      }
      vb.block(balX, balY + 0.66, frontZ + 0.64, balW, 0.1, 0.12, COMMON_COLORS.timberDark);
      vb.block(balX, balY + 0.16, frontZ + 0.06, 0.1, 0.58, 0.66, COMMON_COLORS.timberDark);
      vb.block(balX + balW - 0.1, balY + 0.16, frontZ + 0.06, 0.1, 0.58, 0.66, COMMON_COLORS.timberDark);
      // 二楼两扇暖窗
      appendWindow(vb, glowVb, balX + 0.25, balY + 0.35, frontZ + 0.02, 0.78, 0.86);
      if (balW >= 2.6) {
        appendWindow(vb, glowVb, balX + balW - 1.03, balY + 0.35, frontZ + 0.02, 0.78, 0.86);
      }
      // 门口悬挑铁艺酒馆挂灯（入夜亮暖光）
      vb.block(doorCx + 0.62, wallY + 1.62, frontZ + 0.04, 0.1, 0.1, 0.56, COMMON_COLORS.iron);
      glowVb.block(doorCx + 0.54, wallY + 1.32, frontZ + 0.42, 0.26, 0.30, 0.26, 0xffd578);

      // 屋顶 + 侧边烟囱
      const roofH = appendPitchedRoof(
        vb,
        0,
        wallY + totalH,
        0,
        W,
        bodyD,
        EURO_STONE.creamWall,
        theme,
        isWinter,
        rand,
      );
      vb.block(W - 1.0, wallY + totalH + 0.1, 0.45, 0.68, roofH + 0.85, 0.68, EURO_STONE.warmBrickDark);
      vb.block(W - 1.08, wallY + totalH + roofH + 0.92, 0.37, 0.84, 0.16, 0.84, EURO_STONE.light);

      lightY = 2.3;
      lightRange = 11.5;
      break;
    }

    // --------------------------------------------------------
    // (4) 集市杂货铺 / 通用商铺（宽门面 + 条纹遮阳棚 + 门前货架蔬果）
    // --------------------------------------------------------
    case "market":
    case "town_shop": {
      const theme = resolveRoofTheme(spec.roof, "blue");
      const accentTheme = resolveRoofTheme(spec.accent ?? spec.roof, spec.type === "market" ? "ochre" : "red");
      const wallY = 0.36;
      const wallH = 2.55;

      vb.block(0.1, 0, 0.1, W - 0.2, wallY, bodyD - 0.15, EURO_STONE.mid, { skipBottom: true });
      vb.block(0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, 0xf5ebd6);
      // 木柱框架
      const beam = 0.22;
      for (const bx of [0.14, W - 0.14 - beam]) {
        for (const bz of [0.14, bodyD - 0.14 - beam]) {
          vb.block(bx, wallY, bz, beam, wallH + 0.04, beam, COMMON_COLORS.timberDark);
        }
      }
      vb.block(0.14, wallY + wallH - 0.16, 0.14, W - 0.28, 0.18, bodyD - 0.28, COMMON_COLORS.timberDark);

      doorCx = W * 0.30;
      appendDoor(vb, doorCx, wallY, frontZ, 0.92, 1.56, { stoneSteps: 1 });

      // 宽敞玻璃橱窗
      const winX = Math.min(W - 1.55, doorCx + 0.78);
      const winW = Math.max(1.2, W - winX - 0.42);
      vb.block(winX - 0.08, wallY + 0.34, frontZ - 0.02, winW + 0.16, 1.24, 0.12, COMMON_COLORS.timberDark);
      glowVb.block(winX, wallY + 0.42, frontZ + 0.04, winW, 1.08, 0.08, COMMON_COLORS.windowNight);
      vb.block(winX - 0.08, wallY, frontZ, winW + 0.16, 0.35, 0.14, COMMON_COLORS.timberMid);

      // 横贯全宽的条纹斜遮阳棚
      appendAwning(vb, 0.24, W - 0.24, wallY + 1.80, frontZ, accentTheme.awning, 0.84);

      // 门头招牌
      const signW = Math.min(2.4, W * 0.48);
      vb.block(W * 0.5 - signW * 0.5, wallY + wallH - 0.32, frontZ + 0.08, signW, 0.44, 0.12, COMMON_COLORS.timberDark);
      vb.block(W * 0.5 - signW * 0.5 + 0.08, wallY + wallH - 0.26, frontZ + 0.14, signW - 0.16, 0.32, 0.06, 0xf7ecd5);

      // 集市门前木货架与多彩蔬果篮（market 专属强化）
      if (spec.type === "market") {
        const shelfX = winX;
        const shelfW = Math.max(1.1, winW - 0.1);
        vb.block(shelfX, 0, frontZ + 0.18, shelfW, 0.56, 0.52, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(shelfX - 0.04, 0.54, frontZ + 0.14, shelfW + 0.08, 0.1, 0.60, COMMON_COLORS.timberLight);
        const goods = [0xe76f51, 0xe9c46a, 0x6ab547, 0xd95d8f];
        const cnt = Math.max(2, Math.floor(shelfW / 0.45));
        for (let i = 0; i < cnt; i++) {
          vb.block(
            shelfX + 0.1 + i * (shelfW / cnt),
            0.64,
            frontZ + 0.24,
            0.34,
            0.22,
            0.36,
            goods[i % goods.length]!,
          );
        }
      }

      const roofH = appendPitchedRoof(vb, 0, wallY + wallH, 0, W, bodyD, 0xf5ebd6, theme, isWinter, rand);
      if (spec.type === "market") {
        // 麦金百货侧边温馨砖砌烘焙烤炉与暖光通风烟囱（体现杂货铺 + 面包房合一）
        const ovenX = W - 0.36;
        const ovenZ = bodyD * 0.34;
        const ovenW = 0.52;
        const ovenD = 1.16;
        vb.block(ovenX, 0, ovenZ, ovenW, 1.46, ovenD, EURO_STONE.warmBrick, { skipBottom: true });
        vb.block(ovenX + 0.04, 1.46, ovenZ + 0.08, ovenW - 0.08, 0.54, ovenD - 0.16, EURO_STONE.warmBrickDark);
        // 烤炉暖光排气口与铁艺通风栅
        glowVb.block(ovenX + 0.10, 0.58, ovenZ + ovenD, 0.30, 0.32, 0.06, 0xff9442);
        vb.block(ovenX + ovenW, 0.96, ovenZ + 0.34, 0.05, 0.26, 0.48, COMMON_COLORS.iron);
        // 砖砌烘焙烟囱直穿屋顶
        const chimH = wallY + wallH + roofH - 1.32;
        vb.block(ovenX + 0.04, 2.0, ovenZ + 0.28, 0.46, chimH, 0.54, EURO_STONE.warmBrick);
        vb.block(ovenX - 0.02, 2.0 + chimH, ovenZ + 0.22, 0.58, 0.16, 0.66, EURO_STONE.light);
      } else {
        vb.block(W - 1.1, wallY + wallH + 0.15, 0.45, 0.62, roofH + 0.65, 0.62, COMMON_COLORS.chimneyBrick[0]!);
      }
      break;
    }

    // --------------------------------------------------------
    // (5) 石炉面包房（暖石砖立面 + 醒目宽砖炉大烟囱 + 炉火微光 + 窗台花箱）
    // --------------------------------------------------------
    case "bakery": {
      const theme = resolveRoofTheme(spec.roof, "ochre");
      const wallY = 0.42;
      const wallH = 2.35;

      vb.block(0.1, 0, 0.1, W - 0.2, wallY, bodyD - 0.15, EURO_STONE.dark, { skipBottom: true });
      vb.block(0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, EURO_STONE.warmWall);
      appendStoneCornerQuoins(vb, 0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, EURO_STONE.mid, EURO_STONE.light);

      // 正门偏左 + 暖色条纹短棚
      doorCx = Math.max(1.3, W * 0.34);
      appendDoor(vb, doorCx, wallY, frontZ, 0.88, 1.52, { arched: true, stoneSteps: 1 });
      appendAwning(vb, doorCx - 0.72, doorCx + 0.72, wallY + 1.66, frontZ, 0xd99b38, 0.65);

      // 窗台带花箱的面包房橱窗
      const winX = Math.min(W - 1.65, doorCx + 0.85);
      const winW = Math.max(1.05, W - winX - 0.65);
      appendWindow(vb, glowVb, winX, wallY + 0.68, frontZ, winW, 0.96, { flowerBox: true, rand });

      // 坡屋顶
      const roofH = appendPitchedRoof(
        vb,
        0,
        wallY + wallH,
        0,
        W,
        bodyD,
        EURO_STONE.warmWall,
        theme,
        isWinter,
        rand,
      );

      // 醒目外凸宽大砖砌面包炉 + 粗壮阶梯大烟囱（右侧外突，一眼认出面包房！）
      const ovenW = 1.25;
      const ovenD = 1.45;
      const ovenX = W - 0.45;
      const ovenZ = bodyD * 0.34;
      vb.block(ovenX, 0, ovenZ, ovenW, 1.55, ovenD, EURO_STONE.warmBrick, { skipBottom: true });
      vb.block(ovenX + 0.1, 1.55, ovenZ + 0.1, ovenW - 0.2, 0.65, ovenD - 0.2, EURO_STONE.warmBrickDark);
      // 炉口炭火暖光
      glowVb.block(ovenX + 0.28, 0.55, ovenZ + ovenD - 0.04, 0.56, 0.48, 0.12, 0xff8c38);
      // 粗壮大烟囱直穿屋顶
      const chimH = wallY + wallH + roofH - 1.35;
      vb.block(ovenX + 0.18, 2.2, ovenZ + 0.22, 0.82, chimH, 0.82, EURO_STONE.warmBrick);
      vb.block(ovenX + 0.10, 2.2 + chimH, ovenZ + 0.14, 0.98, 0.2, 0.98, EURO_STONE.light);
      break;
    }

    // --------------------------------------------------------
    // (6) 温室花房 / 语花花店（shop_flower 为「前店花坊 + 檐下造型区 + 东侧连体玻璃温室」；其余为纯玻璃温室）
    // --------------------------------------------------------
    case "greenhouse": {
      const pal = getSeasonPalette(season);
      const baseH = 0.72;
      const frameH = 1.85;
      const frameCol = 0xe9eef0;

      if (spec.id === "shop_flower") {
        // 语花复合建筑：西半为奶白绿瓦花店前厅 + 檐下造型区，东半为连体玻璃温室花房
        const shopW = W * 0.52;
        const ghX = shopW - 0.12;
        const ghW = W - ghX;
        const theme = resolveRoofTheme(spec.roof, "green");
        const wallY = 0.42;
        const wallH = 2.45;
        const wallCol = 0xfaf5eb;

        // 1) 西侧花店前厅主体（暖石基座 + 奶白灰泥墙 + 绿瓦人字屋顶 + 拱形木门 + 花艺橱窗）
        vb.block(0.1, 0, 0.1, shopW - 0.16, wallY, bodyD - 0.15, EURO_STONE.mid, { skipBottom: true });
        vb.block(0.18, wallY, 0.18, shopW - 0.32, wallH, bodyD - 0.32, wallCol);
        appendStoneCornerQuoins(vb, 0.18, wallY, 0.18, shopW - 0.32, wallH, bodyD - 0.32, EURO_STONE.light, EURO_STONE.mid);
        doorCx = shopW * 0.38;
        appendDoor(vb, doorCx, wallY, frontZ, 0.88, 1.52, { arched: true, stoneSteps: 1, doorCol: 0x4b7752 });
        // 门右侧花艺展示橱窗 + 绿色条纹遮阳篷
        if (shopW >= 3.4) {
          appendWindow(vb, glowVb, shopW - 1.35, wallY + 0.68, frontZ, 0.96, 0.92);
          vb.block(shopW - 1.48, wallY + 1.66, frontZ + 0.04, 1.22, 0.16, 0.48, 0x4c8d56);
          vb.block(shopW - 1.48, wallY + 1.62, frontZ + 0.46, 1.22, 0.12, 0.08, 0xfaf5eb);
        }
        appendPitchedRoof(vb, 0.04, wallY + wallH, 0.02, shopW - 0.08, bodyD - 0.04, wallCol, theme, isWinter, rand);

        // 门前左阶梯鲜花架
        const standX = 0.24;
        const standW = Math.min(1.05, Math.max(0.72, doorCx - 0.62));
        vb.block(standX, 0, frontZ + 0.20, standW, 0.34, 0.42, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(standX - 0.02, 0.34, frontZ + 0.18, standW + 0.04, 0.06, 0.46, COMMON_COLORS.timberLight);
        const bouquetCols = [0xf26d85, 0xf6c945, 0xb07ee8, 0xff9f68];
        for (let i = 0; i < 3; i++) {
          const bx = standX + 0.08 + i * (standW / 3.2);
          vb.block(bx, 0.40, frontZ + 0.26, 0.20, 0.14, 0.18, 0x4f9247);
          vb.block(bx + 0.02, 0.54, frontZ + 0.28, 0.16, 0.14, 0.14, bouquetCols[i % bouquetCols.length]!);
        }

        // 2) 花店前檐东侧「克莱儿造型区」（全身造型镜 + 梳妆小台 + 木质造型椅 + 暖光吊灯）
        const salonX = shopW - 1.42;
        // 造型木地台
        vb.block(salonX - 0.08, 0, frontZ + 0.12, 1.38, 0.10, 0.78, COMMON_COLORS.timberLight, { skipBottom: true });
        // 靠墙金边全身造型镜
        vb.block(salonX + 0.08, 0.10, frontZ + 0.14, 0.56, 1.38, 0.10, 0xd4a656);
        glassVb.block(salonX + 0.14, 0.18, frontZ + 0.22, 0.44, 1.22, 0.04, 0xdff6ff);
        glowVb.block(salonX + 0.24, 1.50, frontZ + 0.18, 0.24, 0.12, 0.12, 0xffe49c);
        // 造型梳妆台 + 小花瓶
        vb.block(salonX + 0.72, 0.10, frontZ + 0.16, 0.48, 0.52, 0.34, COMMON_COLORS.timberMid);
        vb.block(salonX + 0.70, 0.62, frontZ + 0.14, 0.52, 0.06, 0.38, 0xfaf5eb);
        vb.block(salonX + 0.88, 0.68, frontZ + 0.24, 0.14, 0.18, 0.14, 0xe88ba4);
        // 造型圆凳/座椅
        vb.block(salonX + 0.24, 0.10, frontZ + 0.52, 0.34, 0.34, 0.34, 0x7b4e32);
        vb.block(salonX + 0.22, 0.44, frontZ + 0.50, 0.38, 0.08, 0.38, 0xd97c93);

        // 3) 东侧连体玻璃温室花房（矮石墙基 + 白色铁艺拱顶 + 内部绿植花台）
        vb.block(ghX, 0, 0.14, ghW - 0.10, baseH, bodyD - 0.22, EURO_STONE.mid, { skipBottom: true });
        vb.block(ghX - 0.02, baseH - 0.12, 0.10, ghW - 0.06, 0.14, bodyD - 0.14, EURO_STONE.light);
        vb.block(ghX + 0.32, baseH, 0.55, ghW - 0.72, 0.44, 0.72, COMMON_COLORS.soilDry[0]!);
        vb.block(ghX + 0.32, baseH, bodyD - 1.32, ghW - 0.72, 0.44, 0.60, COMMON_COLORS.soilDry[0]!);
        const plantCols = [0x4c9a45, 0x62b552, 0x3b7d3b, pal.foliageLight[0]!];
        const flowerCols = [0xf26d85, 0xf6c945, 0xa875e8, 0xfff5e4];
        for (let gx = ghX + 0.46; gx < W - 0.65; gx += 0.62) {
          vb.block(gx, baseH + 0.42, 0.62, 0.44, 0.50 + rand() * 0.42, 0.48, pick(plantCols, rand()));
          vb.block(gx + 0.08, baseH + 0.92, 0.70, 0.20, 0.20, 0.20, pick(flowerCols, rand()));
          vb.block(gx, baseH + 0.42, bodyD - 1.24, 0.42, 0.42 + rand() * 0.34, 0.42, pick(plantCols, rand()));
        }
        const cols = Math.max(2, Math.round(ghW / 1.2));
        for (let i = 0; i <= cols; i++) {
          const px = ghX + 0.08 + (i / cols) * (ghW - 0.30);
          vb.block(px, baseH, 0.18, 0.12, frameH, 0.12, frameCol);
          vb.block(px, baseH, bodyD - 0.28, 0.12, frameH, 0.12, frameCol);
        }
        vb.block(ghX + 0.06, baseH + frameH - 0.12, 0.16, ghW - 0.20, 0.14, 0.14, frameCol);
        vb.block(ghX + 0.06, baseH + frameH - 0.12, bodyD - 0.28, ghW - 0.20, 0.14, 0.14, frameCol);
        vb.block(W - 0.26, baseH + frameH - 0.12, 0.16, 0.14, 0.14, bodyD - 0.30, frameCol);
        glassVb.block(ghX + 0.14, baseH, 0.22, ghW - 0.36, frameH - 0.08, 0.08, EURO_STONE.glassTint);
        glassVb.block(ghX + 0.14, baseH, bodyD - 0.30, ghW - 0.36, frameH - 0.08, 0.08, EURO_STONE.glassTint);
        glassVb.block(W - 0.28, baseH, 0.24, 0.08, frameH - 0.08, bodyD - 0.48, EURO_STONE.glassTint);

        const roofBaseY = baseH + frameH;
        const gLayers = 4;
        for (let i = 0; i < gLayers; i++) {
          const t = i / (gLayers - 1);
          const ld = (bodyD - 0.28) * (1 - t * 0.78);
          const lz = bodyD * 0.5 - ld * 0.5;
          const ly = roofBaseY + i * 0.28;
          glassVb.block(ghX + 0.10, ly, lz, ghW - 0.28, 0.26, 0.28, EURO_STONE.glassTint);
          glassVb.block(ghX + 0.10, ly, lz + ld - 0.28, ghW - 0.28, 0.26, 0.28, EURO_STONE.glassTint);
        }
        vb.block(ghX + 0.06, roofBaseY + gLayers * 0.28, bodyD * 0.5 - 0.12, ghW - 0.20, 0.14, 0.22, frameCol);
        glowVb.block(ghX + ghW * 0.5 - 0.22, roofBaseY - 0.22, bodyD * 0.5 - 0.22, 0.44, 0.24, 0.44, 0xffe49c);
        sideFacadeWallY = wallY;
        sideFacadeWallH = wallH;
        break;
      }

      // 矮石砌墙基
      vb.block(0.1, 0, 0.1, W - 0.2, baseH, bodyD - 0.15, EURO_STONE.mid, { skipBottom: true });
      vb.block(0.06, baseH - 0.12, 0.06, W - 0.12, 0.14, bodyD - 0.08, EURO_STONE.light);

      // 内部可见的多彩绿植花台与鲜花架（在透明玻璃内部清晰可见）
      vb.block(0.5, baseH, 0.55, W - 1.0, 0.45, 0.72, COMMON_COLORS.soilDry[0]!);
      vb.block(0.5, baseH, bodyD - 1.35, W - 1.0, 0.45, 0.62, COMMON_COLORS.soilDry[0]!);
      const plantCols = [0x4c9a45, 0x62b552, 0x3b7d3b, pal.foliageLight[0]!];
      const flowerCols = [0xf26d85, 0xf6c945, 0xa875e8, 0xfff5e4];
      for (let gx = 0.65; gx < W - 0.85; gx += 0.65) {
        vb.block(gx, baseH + 0.42, 0.62, 0.48, 0.52 + rand() * 0.45, 0.52, pick(plantCols, rand()));
        vb.block(gx + 0.1, baseH + 0.95, 0.72, 0.22, 0.22, 0.22, pick(flowerCols, rand()));
        if (Math.abs(gx - W * 0.5) > 0.75) {
          vb.block(gx, baseH + 0.42, bodyD - 1.28, 0.46, 0.45 + rand() * 0.35, 0.44, pick(plantCols, rand()));
        }
      }

      // 温室正面居中玻璃门框
      doorCx = W * 0.5;
      vb.block(doorCx - 0.55, 0, frontZ - 0.02, 0.14, baseH + frameH, 0.16, frameCol);
      vb.block(doorCx + 0.41, 0, frontZ - 0.02, 0.14, baseH + frameH, 0.16, frameCol);
      vb.block(doorCx - 0.55, baseH + frameH - 0.14, frontZ - 0.02, 1.1, 0.14, 0.16, frameCol);

      // 背面玻璃温室双开装饰门框（仅外观保留，不可通行）
      vb.block(doorCx - 0.62, 0, 0.02, 0.14, baseH + frameH * 0.92, 0.16, frameCol);
      vb.block(doorCx + 0.48, 0, 0.02, 0.14, baseH + frameH * 0.92, 0.16, frameCol);
      vb.block(doorCx - 0.05, 0.08, 0.04, 0.10, baseH + frameH * 0.92 - 0.20, 0.12, frameCol);
      vb.block(doorCx - 0.62, baseH + frameH * 0.92 - 0.14, 0.02, 1.24, 0.14, 0.16, frameCol);

      // 门前多彩木质鲜花展示架与陶盆花丛（语花花店入口辨识细节）
      const leftSpace = doorCx - 0.72;
      if (leftSpace >= 1.15) {
        const standW = Math.min(1.38, leftSpace - 0.28);
        const standX = Math.max(0.28, doorCx - 0.72 - standW - 0.12);
        // 双层阶梯木花架
        vb.block(standX, 0, frontZ + 0.20, standW, 0.34, 0.44, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(standX - 0.03, 0.34, frontZ + 0.18, standW + 0.06, 0.07, 0.48, COMMON_COLORS.timberLight);
        vb.block(standX + 0.04, 0.41, frontZ + 0.18, standW - 0.08, 0.26, 0.22, COMMON_COLORS.timberMid);
        vb.block(standX, 0.67, frontZ + 0.16, standW, 0.07, 0.26, COMMON_COLORS.timberLight);
        // 上下两层多彩花束与绿叶
        const bouquetCols = [0xf26d85, 0xf6c945, 0xb07ee8, 0xff9f68, 0xfff5e4];
        const slots = Math.max(3, Math.floor(standW / 0.34));
        const step = (standW - 0.14) / slots;
        for (let i = 0; i < slots; i++) {
          const bx = standX + 0.08 + i * step;
          // 下层小花篮
          vb.block(bx, 0.41, frontZ + 0.44, 0.22, 0.14, 0.18, 0x4f9247);
          vb.block(bx + 0.03, 0.55, frontZ + 0.46, 0.16, 0.14, 0.14, bouquetCols[i % bouquetCols.length]!);
          // 上层花束
          vb.block(bx, 0.74, frontZ + 0.20, 0.22, 0.14, 0.18, 0x5ca450);
          vb.block(bx + 0.03, 0.88, frontZ + 0.22, 0.16, 0.15, 0.14, bouquetCols[(i + 2) % bouquetCols.length]!);
        }
      }
      // 门右侧一对陶土花盆与绽放花束
      const rightStart = doorCx + 0.76;
      if (W - rightStart >= 0.85) {
        const potXs = W - rightStart >= 1.45 ? [rightStart, rightStart + 0.62] : [rightStart + 0.12];
        potXs.forEach((px, idx) => {
          vb.block(px, 0, frontZ + 0.22, 0.38, 0.32, 0.38, 0xb9623f, { skipBottom: true });
          vb.block(px - 0.03, 0.32, frontZ + 0.19, 0.44, 0.07, 0.44, 0xc9734e);
          vb.block(px + 0.04, 0.39, frontZ + 0.26, 0.30, 0.26, 0.30, 0x4c9a45);
          vb.block(px + 0.09, 0.65, frontZ + 0.31, 0.20, 0.18, 0.20, idx === 0 ? 0xf26d85 : 0xf6c945);
        });
      }

      // 四周细白色/浅铁艺温室立柱与横肋
      const cols = Math.max(3, Math.round(W / 1.25));
      for (let i = 0; i <= cols; i++) {
        const px = 0.14 + (i / cols) * (W - 0.40);
        vb.block(px, baseH, 0.14, 0.12, frameH, 0.12, frameCol);
        vb.block(px, baseH, bodyD - 0.26, 0.12, frameH, 0.12, frameCol);
      }
      vb.block(0.12, baseH + frameH - 0.12, 0.12, W - 0.24, 0.14, 0.14, frameCol);
      vb.block(0.12, baseH + frameH - 0.12, bodyD - 0.26, W - 0.24, 0.14, 0.14, frameCol);
      vb.block(0.12, baseH + frameH - 0.12, 0.12, 0.14, 0.14, bodyD - 0.24, frameCol);
      vb.block(W - 0.26, baseH + frameH - 0.12, 0.12, 0.14, 0.14, bodyD - 0.24, frameCol);

      // 透明玻璃立面（前后左右四壁）
      glassVb.block(0.22, baseH, 0.20, W - 0.44, frameH - 0.08, 0.08, EURO_STONE.glassTint);
      glassVb.block(0.22, baseH, bodyD - 0.28, W - 0.44, frameH - 0.08, 0.08, EURO_STONE.glassTint);
      glassVb.block(0.20, baseH, 0.22, 0.08, frameH - 0.08, bodyD - 0.44, EURO_STONE.glassTint);
      glassVb.block(W - 0.28, baseH, 0.22, 0.08, frameH - 0.08, bodyD - 0.44, EURO_STONE.glassTint);

      // 玻璃人字拱顶（4 阶透明玻璃坡 + 白色脊梁肋条）
      const roofBaseY = baseH + frameH;
      const gLayers = 4;
      for (let i = 0; i < gLayers; i++) {
        const t = i / (gLayers - 1);
        const ld = (bodyD - 0.2) * (1 - t * 0.78);
        const lz = bodyD * 0.5 - ld * 0.5;
        const ly = roofBaseY + i * 0.30;
        glassVb.block(0.18, ly, lz, W - 0.36, 0.28, 0.30, EURO_STONE.glassTint);
        glassVb.block(0.18, ly, lz + ld - 0.30, W - 0.36, 0.28, 0.30, EURO_STONE.glassTint);
        // 拱肋白框
        for (let r = 0; r <= 2; r++) {
          const rx = 0.18 + (r / 2) * (W - 0.48);
          vb.block(rx, ly, lz, 0.12, 0.30, 0.32, frameCol);
          vb.block(rx, ly, lz + ld - 0.32, 0.12, 0.30, 0.32, frameCol);
        }
      }
      vb.block(0.12, roofBaseY + gLayers * 0.30, bodyD * 0.5 - 0.12, W - 0.24, 0.16, 0.24, frameCol);
      // 温室内部夜间暖灯
      glowVb.block(W * 0.5 - 0.25, roofBaseY - 0.22, bodyD * 0.5 - 0.25, 0.5, 0.26, 0.5, 0xffe49c);
      break;
    }

    // --------------------------------------------------------
    // (6b) 欧式小镇诊所（温蒂诊所：乳白灰泥墙 + 浅石隅石 + 带顶木门廊 + 红十字徽标 + 窗台草药箱）
    // --------------------------------------------------------
    case "clinic": {
      const theme = resolveRoofTheme(spec.roof, "blue");
      const wallY = 0.40;
      const wallH = 2.52;
      const wallCol = 0xf7f4ec;
      const mintAccent = 0x7ec4a8;
      const crossRed = 0xd64545;

      // 浅暖灰石砌墙基 + 压顶石线脚
      vb.block(0.1, 0, 0.1, W - 0.2, wallY, bodyD - 0.15, EURO_STONE.mid, { skipBottom: true });
      vb.block(0.06, wallY - 0.08, 0.06, W - 0.12, 0.08, bodyD - 0.07, EURO_STONE.light);

      // 乳白灰泥主墙 + 四角浅石隅石 + 屋檐线脚
      vb.block(0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, wallCol);
      appendStoneCornerQuoins(vb, 0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, EURO_STONE.light, EURO_STONE.mid);
      vb.block(0.12, wallY + wallH - 0.14, 0.12, W - 0.24, 0.14, bodyD - 0.24, EURO_STONE.light);

      // 居中拱门与石阶
      doorCx = W * 0.5;
      appendDoor(vb, doorCx, wallY, frontZ, 0.90, 1.52, { arched: true, stoneSteps: 2 });

      // 带顶棚木质入口门廊 + 暖灯
      const porchW = Math.min(2.15, W * 0.44);
      const porchX0 = doorCx - porchW * 0.5;
      const porchX1 = doorCx + porchW * 0.5;
      for (const px of [porchX0, porchX1 - 0.14]) {
        vb.block(px - 0.03, 0, frontZ + 0.58, 0.20, 0.28, 0.20, EURO_STONE.light, { skipBottom: true });
        vb.block(px, 0.28, frontZ + 0.61, 0.14, wallY + 1.54, 0.14, COMMON_COLORS.timberMid);
        vb.block(px, wallY + 1.72, frontZ + 0.04, 0.14, 0.12, 0.57, COMMON_COLORS.timberDark);
      }
      vb.block(porchX0 - 0.04, wallY + 1.76, frontZ + 0.58, porchW + 0.08, 0.14, 0.18, COMMON_COLORS.timberDark);
      // 门廊斜坡小雨棚（两阶，避开主墙共面）
      vb.block(porchX0 - 0.12, wallY + 2.00, frontZ + 0.03, porchW + 0.24, 0.15, 0.44, theme.main[0]!);
      vb.block(porchX0 - 0.14, wallY + 1.88, frontZ + 0.45, porchW + 0.28, 0.15, 0.42, theme.trim);
      // 门廊右侧铁艺暖灯笼
      vb.block(porchX1 - 0.02, wallY + 1.66, frontZ + 0.64, 0.22, 0.08, 0.08, COMMON_COLORS.iron);
      glowVb.block(porchX1 + 0.08, wallY + 1.38, frontZ + 0.57, 0.22, 0.28, 0.22, 0xffd982);

      // 正面门廊上方诊所红十字徽标（薄荷绿框 + 洁白底板 + 3 段零重叠红十字）
      vb.block(doorCx - 0.44, wallY + 2.06, frontZ + 0.44, 0.88, 0.58, 0.08, mintAccent);
      vb.block(doorCx - 0.38, wallY + 2.11, frontZ + 0.52, 0.76, 0.48, 0.06, 0xfbfaf6);
      vb.block(doorCx - 0.07, wallY + 2.17, frontZ + 0.58, 0.14, 0.36, 0.06, crossRed);
      vb.block(doorCx - 0.19, wallY + 2.28, frontZ + 0.58, 0.12, 0.14, 0.06, crossRed);
      vb.block(doorCx + 0.07, wallY + 2.28, frontZ + 0.58, 0.12, 0.14, 0.06, crossRed);

      // 正门两侧暖窗 + 窗台草药花箱
      if (W >= 4.8) {
        const winW = Math.min(0.92, Math.max(0.72, (W - porchW - 1.2) * 0.46));
        const leftWinX = 0.44;
        const rightWinX = W - 0.44 - winW;
        for (const wx of [leftWinX, rightWinX]) {
          appendWindow(vb, glowVb, wx, wallY + 0.74, frontZ, winW, 0.90, { flowerBox: true, rand });
          // 花箱上的薄荷绿/薰衣草草药簇点缀
          vb.block(wx + 0.10, wallY + 0.76, frontZ + 0.14, 0.16, 0.18, 0.14, 0x5ab07a);
          vb.block(wx + winW - 0.26, wallY + 0.76, frontZ + 0.14, 0.16, 0.20, 0.14, 0x9b7ed8);
        }
      }

      // 门廊左侧精致小药柜（木架 + 药草瓶罐）
      if (porchX0 >= 1.25) {
        const cabX = Math.max(0.32, porchX0 - 0.96);
        vb.block(cabX, 0, frontZ + 0.08, 0.76, 0.78, 0.34, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(cabX - 0.03, 0.78, frontZ + 0.06, 0.82, 0.07, 0.38, COMMON_COLORS.timberLight);
        vb.block(cabX + 0.08, 0.85, frontZ + 0.14, 0.14, 0.18, 0.14, mintAccent);
        vb.block(cabX + 0.30, 0.85, frontZ + 0.14, 0.14, 0.22, 0.14, 0xd99b38);
        vb.block(cabX + 0.52, 0.85, frontZ + 0.14, 0.14, 0.16, 0.14, 0xf4f1e8);
      }

      // 门廊右侧暖木候诊长椅
      if (W - porchX1 >= 1.25) {
        const benchX = Math.min(W - 1.18, porchX1 + 0.22);
        vb.block(benchX + 0.06, 0, frontZ + 0.16, 0.10, 0.32, 0.30, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(benchX + 0.70, 0, frontZ + 0.16, 0.10, 0.32, 0.30, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(benchX, 0.32, frontZ + 0.12, 0.86, 0.09, 0.38, COMMON_COLORS.timberLight);
        vb.block(benchX + 0.02, 0.41, frontZ + 0.08, 0.82, 0.34, 0.08, COMMON_COLORS.timberMid);
      }

      // 坡屋顶 + 后侧浅石烟囱
      const roofH = appendPitchedRoof(vb, 0, wallY + wallH, 0, W, bodyD, wallCol, theme, isWinter, rand);
      vb.block(0.55, wallY + wallH + 0.15, 0.48, 0.58, roofH + 0.62, 0.58, EURO_STONE.mid);
      vb.block(0.49, wallY + wallH + 0.15 + roofH + 0.62, 0.42, 0.70, 0.14, 0.70, EURO_STONE.light);

      // 左右山墙面外凸诊所红十字徽章（facing="west" 时右侧山墙正对南侧镜头，远近一眼辨识）
      const emblemZ = bodyD * 0.5;
      const emblemY = wallY + wallH + 0.26;
      // 右侧山墙徽章（x = W - 0.20 之外）
      vb.block(W - 0.19, emblemY, emblemZ - 0.42, 0.06, 0.68, 0.84, mintAccent);
      vb.block(W - 0.13, emblemY + 0.06, emblemZ - 0.36, 0.06, 0.56, 0.72, 0xfbfaf6);
      vb.block(W - 0.07, emblemY + 0.14, emblemZ - 0.08, 0.05, 0.40, 0.16, crossRed);
      vb.block(W - 0.07, emblemY + 0.26, emblemZ - 0.22, 0.05, 0.16, 0.14, crossRed);
      vb.block(W - 0.07, emblemY + 0.26, emblemZ + 0.08, 0.05, 0.16, 0.14, crossRed);
      // 左侧山墙徽章（x = 0.20 之外）
      vb.block(0.13, emblemY, emblemZ - 0.42, 0.06, 0.68, 0.84, mintAccent);
      vb.block(0.07, emblemY + 0.06, emblemZ - 0.36, 0.06, 0.56, 0.72, 0xfbfaf6);
      vb.block(0.02, emblemY + 0.14, emblemZ - 0.08, 0.05, 0.40, 0.16, crossRed);
      vb.block(0.02, emblemY + 0.26, emblemZ - 0.22, 0.05, 0.16, 0.14, crossRed);
      vb.block(0.02, emblemY + 0.26, emblemZ + 0.08, 0.05, 0.16, 0.14, crossRed);

      lightY = 2.15;
      lightRange = 11.0;
      break;
    }

    // --------------------------------------------------------
    // (7) 水车工坊 / 白石铁艺 / 木木木匠铺（三栋彻底差异化造型）
    // --------------------------------------------------------
    case "mill_forge": {
      const isTimber = spec.variant === "timber";
      const isBlacksmith = !isTimber && spec.id === "shop_blacksmith";
      const hasWaterwheel = !isTimber && (!spec.id || spec.id === "watermill" || spec.id.includes("mill"));
      const theme = resolveRoofTheme(spec.roof, isTimber ? "ochre" : "slate");
      const wallY = 0.42;
      const wallH = isBlacksmith ? 2.55 : 2.65;

      vb.block(0.1, 0, 0.1, W - 0.2, wallY, bodyD - 0.15, EURO_STONE.dark, { skipBottom: true });
      const wallCol = isTimber ? COMMON_COLORS.timberLight : isBlacksmith ? 0xece8df : EURO_STONE.mid;
      vb.block(0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, wallCol);
      if (isTimber) {
        for (const bx of [0.14, W - 0.36]) {
          for (const bz of [0.14, bodyD - 0.36]) {
            vb.block(bx, wallY, bz, 0.24, wallH, 0.24, COMMON_COLORS.timberDark);
          }
        }
        vb.block(0.16, wallY + wallH * 0.5, 0.16, W - 0.32, 0.16, bodyD - 0.32, COMMON_COLORS.timberMid);
      } else {
        appendStoneCornerQuoins(vb, 0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, EURO_STONE.light, EURO_STONE.dark);
      }

      doorCx = W * 0.42;
      appendDoor(vb, doorCx, wallY, frontZ, 0.96, 1.58, { stoneSteps: 1, doorCol: isBlacksmith ? 0x3b3532 : 0x6b4226 });
      if (W >= 4.5) {
        appendWindow(vb, glowVb, W - 1.5, wallY + 0.72, frontZ, 0.85, 0.86);
      }

      if (isTimber) {
        const roofH = appendPitchedRoof(vb, 0, wallY + wallH, 0, W, bodyD, wallCol, theme, isWinter, rand);
        // 木木木匠铺：小巧铁皮暖炉烟管 + 门前原木堆 + 右侧锯木马与码放松木板
        vb.block(0.46, wallY + wallH + roofH * 0.45, 0.55, 0.36, roofH * 0.65 + 0.65, 0.36, COMMON_COLORS.iron);
        vb.block(0.40, wallY + wallH + roofH + 0.60, 0.49, 0.48, 0.10, 0.48, EURO_STONE.dark);
        for (let i = 0; i < 3; i++) {
          vb.block(0.25 + i * 0.26, 0.04, frontZ + 0.22, 0.22, 0.22, 0.75, COMMON_COLORS.timberDark);
        }
        vb.block(W + 0.02, 0, bodyD * 0.22, 1.05, 0.10, bodyD * 0.58, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(W + 0.88, 0.10, bodyD * 0.24, 0.14, 1.78, 0.14, COMMON_COLORS.timberDark);
        vb.block(W + 0.88, 0.10, bodyD * 0.72, 0.14, 1.78, 0.14, COMMON_COLORS.timberDark);
        vb.block(W - 0.04, 1.88, bodyD * 0.18, 1.18, 0.16, bodyD * 0.66, theme.awning);
        vb.block(W + 0.22, 0.10, bodyD * 0.36, 0.52, 0.56, 0.14, COMMON_COLORS.timberDark);
        vb.block(W + 0.22, 0.10, bodyD * 0.60, 0.52, 0.56, 0.14, COMMON_COLORS.timberDark);
        vb.block(W + 0.16, 0.66, bodyD * 0.28, 0.64, 0.14, bodyD * 0.46, COMMON_COLORS.timberLight);
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < 2 - row; col++) {
            vb.block(W + 0.14 + col * 0.28 + row * 0.14, 0.10 + row * 0.22, bodyD * 0.12, 0.24, 0.22, 0.42, COMMON_COLORS.timberDark);
          }
        }
      } else if (isBlacksmith) {
        // 白石铁艺：带立缝铁肋与高窗排烟天窗的单坡铁皮棚顶 + 左侧石砌明火锻炉 + 前左醒目铁砧与淬火槽 + 右侧兵器架
        const shedY = wallY + wallH;
        const shedLayers = 5;
        for (let i = 0; i < shedLayers; i++) {
          const zStart = 0.04 + (i / shedLayers) * (bodyD - 0.08);
          const zLen = (bodyD - 0.08) / shedLayers + 0.08;
          const yStep = shedY + (shedLayers - 1 - i) * 0.28;
          vb.block(0.0, yStep, zStart, W, 0.30, zLen, i % 2 === 0 ? 0x3b424c : 0x4b5360);
          for (const x of [.61, W - 1.14]) {
            vb.box(x, yStep + .34, zStart + zLen / 2, .18, .13, zLen, 0xb97247);
            vb.box(x, yStep + .19, zStart + zLen, .18, .39, .08, 0x985032);
          }
        }
        // 铁皮屋面立缝钢肋（增强金属工业质感）
        for (let rx = 0.55; rx <= W - 0.55; rx += 1.05) {
          for (let i = 0; i < shedLayers; i++) {
            const zStart = 0.04 + (i / shedLayers) * (bodyD - 0.08);
            const zLen = (bodyD - 0.08) / shedLayers + 0.06;
            const yStep = shedY + (shedLayers - 1 - i) * 0.28 + 0.29;
            vb.block(rx, yStep, zStart, 0.12, 0.09, zLen, 0x2c323b);
          }
        }
        // 屋脊工业排烟天窗（Monitor Skylight + 暖红锻造透光栅）
        const monW = Math.max(2.2, W - 2.3);
        const monX = 1.65;
        const monY = shedY + (shedLayers - 1) * 0.28 + 0.28;
        vb.block(monX, monY, 0.22, monW, 0.42, 0.86, 0x373e48);
        glowVb.block(monX + 0.18, monY + 0.10, 1.06, monW - 0.36, 0.20, 0.06, 0xff9a44);
        vb.block(monX - 0.12, monY + 0.42, 0.14, monW + 0.24, 0.14, 1.02, 0x2a3038);

        // 左侧高大深灰石锻造烟囱 + 铁艺防火星烟帽
        vb.block(0.24, 0, 0.30, 1.02, shedY + 2.45, 1.02, 0x52565e, { skipBottom: true });
        vb.block(0.16, shedY + 1.65, 0.22, 1.18, 0.14, 1.18, 0x3e434b);
        vb.block(0.14, shedY + 2.42, 0.20, 1.22, 0.16, 1.22, COMMON_COLORS.iron);
        for (const cx of [0.22, 1.16]) {
          for (const cz of [0.28, 1.22]) {
            vb.block(cx, shedY + 2.58, cz, 0.10, 0.28, 0.10, COMMON_COLORS.iron);
          }
        }
        vb.block(0.18, shedY + 2.84, 0.24, 1.14, 0.12, 1.14, 0x2c323b);

        // 左墙外突石砌拱形明火锻炉（朝向左侧石路，红彤彤炭火 + 鼓风风箱）
        vb.block(-0.56, 0, bodyD * 0.34, 0.76, 1.28, 1.32, EURO_STONE.dark, { skipBottom: true });
        vb.block(-0.62, 1.28, bodyD * 0.30, 0.84, 0.16, 1.40, 0x454a52);
        vb.block(-0.46, 1.44, bodyD * 0.40, 0.64, 0.56, 0.96, 0x52565e);
        glowVb.block(-0.60, 0.56, bodyD * 0.44, 0.14, 0.42, 0.72, 0xff6e24);
        vb.block(-0.52, 0.16, bodyD * 0.48, 0.12, 0.30, 0.56, 0x23262b);

        // 门口重型木铁雨棚 + 铁艺剑盾立体招牌 + 锻造暖灯
        vb.block(doorCx - 0.68, wallY + 1.68, frontZ + 0.04, 1.36, 0.14, 0.56, 0x3a322d);
        vb.block(doorCx - 0.64, wallY + 1.56, frontZ + 0.04, 0.10, 0.12, 0.48, COMMON_COLORS.iron);
        vb.block(doorCx + 0.54, wallY + 1.56, frontZ + 0.04, 0.10, 0.12, 0.48, COMMON_COLORS.iron);
        // 门楣铁艺剑盾招牌（盾底 + 银剑 + 金护手）
        vb.block(doorCx - 0.44, wallY + 1.84, frontZ + 0.06, 0.88, 0.58, 0.10, COMMON_COLORS.iron);
        vb.block(doorCx - 0.36, wallY + 1.90, frontZ + 0.14, 0.72, 0.46, 0.06, 0x5c6674);
        vb.block(doorCx - 0.06, wallY + 1.92, frontZ + 0.18, 0.12, 0.44, 0.06, 0xe2e8f0);
        vb.block(doorCx - 0.20, wallY + 2.02, frontZ + 0.19, 0.40, 0.08, 0.06, 0xd8a34a);
        // 门旁铁艺壁灯
        vb.block(doorCx + 0.68, wallY + 1.36, frontZ + 0.06, 0.10, 0.10, 0.32, COMMON_COLORS.iron);
        glowVb.block(doorCx + 0.62, wallY + 1.08, frontZ + 0.24, 0.22, 0.28, 0.22, 0xffb357);

        // 前左侧最显眼位置（紧邻门前与石路）：粗橡木墩 + 经典双角铁砧 + 锻锤 + 蓝水淬火木槽
        const anvilX = 0.26;
        const anvilZ = frontZ + 0.24;
        // 粗木砧墩 + 铁箍
        vb.block(anvilX, 0, anvilZ, 0.72, 0.50, 0.64, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(anvilX - 0.02, 0.12, anvilZ - 0.02, 0.76, 0.07, 0.68, COMMON_COLORS.iron);
        vb.block(anvilX - 0.02, 0.36, anvilZ - 0.02, 0.76, 0.07, 0.68, COMMON_COLORS.iron);
        // 经典铁砧造型（宽底座 + 细腰 + 宽砧面 + 左侧尖角）
        vb.block(anvilX + 0.08, 0.50, anvilZ + 0.10, 0.56, 0.12, 0.44, 0x3b4048);
        vb.block(anvilX + 0.20, 0.62, anvilZ + 0.16, 0.34, 0.18, 0.32, 0x2c3037);
        vb.block(anvilX + 0.04, 0.80, anvilZ + 0.12, 0.68, 0.18, 0.40, 0x4b525c);
        vb.block(anvilX - 0.16, 0.84, anvilZ + 0.20, 0.22, 0.12, 0.24, 0x5c6470);
        // 砧面旁斜放铁锤
        vb.block(anvilX + 0.48, 0.98, anvilZ + 0.22, 0.24, 0.12, 0.16, 0x262a30);
        vb.block(anvilX + 0.22, 0.98, anvilZ + 0.28, 0.28, 0.07, 0.07, COMMON_COLORS.timberLight);
        // 紧邻铁砧的木制淬火水槽（铁箍 + 清亮蓝水）
        const troughX = anvilX + 0.88;
        vb.block(troughX, 0, anvilZ + 0.04, 0.72, 0.48, 0.56, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(troughX - 0.02, 0.14, anvilZ + 0.02, 0.76, 0.07, 0.60, COMMON_COLORS.iron);
        glassVb.block(troughX + 0.06, 0.38, anvilZ + 0.10, 0.60, 0.12, 0.44, 0x5ca8d6);

        // 右侧改放兵器工具展示架 + 黑煤铁矿箱
        vb.block(W + 0.08, 0, bodyD * 0.26, 0.54, 0.14, 1.12, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(W + 0.28, 0.14, bodyD * 0.28, 0.12, 1.18, 0.12, COMMON_COLORS.timberDark);
        vb.block(W + 0.28, 0.14, bodyD * 0.26 + 0.98, 0.12, 1.18, 0.12, COMMON_COLORS.timberDark);
        vb.block(W + 0.26, 0.76, bodyD * 0.28, 0.16, 0.10, 1.02, COMMON_COLORS.timberMid);
        vb.block(W + 0.26, 1.24, bodyD * 0.28, 0.16, 0.10, 1.02, COMMON_COLORS.timberMid);
        // 架上插放铁剑与铁镐
        vb.block(W + 0.34, 0.30, bodyD * 0.34, 0.08, 0.92, 0.12, 0xcbd5e1);
        vb.block(W + 0.34, 0.36, bodyD * 0.46, 0.08, 0.86, 0.12, 0xd8a34a);
        // 矿石煤炭木箱
        vb.block(W + 0.10, 0, bodyD * 0.64, 0.68, 0.46, 0.64, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(W + 0.16, 0.46, bodyD * 0.70, 0.26, 0.18, 0.24, 0x262930);
        vb.block(W + 0.44, 0.46, bodyD * 0.74, 0.24, 0.20, 0.24, 0xc8743a);
      } else {
        // 瓦特工坊（水车机械磨坊）：暖灰金属平顶 + 镂空铁艺护栏 + 铜顶机械观象阁 + 屋顶黄铜锅炉齿轮组 + 临河超大木水车
        const roofY = wallY + wallH;
        // 暖石檐口压顶 + 暖灰金属平顶甲板
        vb.block(0.04, roofY - 0.08, 0.04, W - 0.08, 0.14, bodyD - 0.08, EURO_STONE.light);
        vb.block(0.08, roofY + 0.06, 0.08, W - 0.16, 0.16, bodyD - 0.16, 0x5a6875);

        // 屋顶四周镂空铁艺护栏（立柱 + 顶横杆，避免黑厚压抑）
        const railY = roofY + 0.22;
        vb.block(0.12, railY + 0.34, 0.12, W - 0.24, 0.08, 0.10, COMMON_COLORS.iron);
        vb.block(0.12, railY + 0.34, bodyD - 0.22, W - 0.24, 0.08, 0.10, COMMON_COLORS.iron);
        vb.block(0.12, railY + 0.34, 0.12, 0.10, 0.08, bodyD - 0.24, COMMON_COLORS.iron);
        vb.block(W - 0.22, railY + 0.34, 0.12, 0.10, 0.08, bodyD - 0.24, COMMON_COLORS.iron);
        for (let px = 0.14; px <= W - 0.24; px += 0.95) {
          vb.block(px, railY, 0.13, 0.08, 0.36, 0.08, COMMON_COLORS.iron);
          vb.block(px, railY, bodyD - 0.21, 0.08, 0.36, 0.08, COMMON_COLORS.iron);
        }
        for (let pz = 0.20; pz <= bodyD - 0.26; pz += 0.95) {
          vb.block(0.13, railY, pz, 0.08, 0.36, 0.08, COMMON_COLORS.iron);
          vb.block(W - 0.21, railY, pz, 0.08, 0.36, 0.08, COMMON_COLORS.iron);
        }

        // 左侧二层机械观象阁（暖木柱框 + 暖光观测窗 + 阶梯铜绿圆顶塔冠 + 黄铜避雷针）
        const towW = Math.min(2.7, W * 0.45);
        const towD = Math.min(2.6, bodyD * 0.60);
        const towX = 0.34;
        const towZ = 0.42;
        const towH = 1.42;
        vb.block(towX, railY, towZ, towW, towH, towD, 0xe2d8c5);
        for (const cx of [towX - 0.04, towX + towW - 0.12]) {
          for (const cz of [towZ - 0.04, towZ + towD - 0.12]) {
            vb.block(cx, railY, cz, 0.16, towH + 0.04, 0.16, COMMON_COLORS.timberDark);
          }
        }
        // 观象阁正面带窗框暖窗 + 东侧圆形观测窗
        appendWindow(vb, glowVb, towX + 0.48, railY + 0.36, towZ + towD - 0.04, Math.max(0.95, towW - 0.96), 0.72);
        glowVb.block(towX + towW + 0.01, railY + 0.48, towZ + towD * 0.5 - 0.28, 0.07, 0.52, 0.56, 0xffd97d);
        vb.block(towX + towW - 0.02, railY + 0.42, towZ + towD * 0.5 - 0.34, 0.06, 0.64, 0.68, COMMON_COLORS.timberDark);
        // 铜绿阶梯斜顶塔冠 + 黄铜尖顶
        const capY = railY + towH;
        vb.block(towX - 0.16, capY, towZ - 0.16, towW + 0.32, 0.20, towD + 0.32, 0x4c7c73);
        vb.block(towX + 0.14, capY + 0.20, towZ + 0.14, towW - 0.28, 0.26, towD - 0.28, 0x5c9489);
        vb.block(towX + 0.46, capY + 0.46, towZ + 0.44, Math.max(0.6, towW - 0.92), 0.22, Math.max(0.6, towD - 0.88), 0x73afa2);
        vb.block(towX + towW * 0.5 - 0.07, capY + 0.68, towZ + towD * 0.5 - 0.07, 0.14, 0.56, 0.14, 0xd8a34a);

        // 右侧屋顶机械动力组：黄铜蒸汽锅炉 + 水平连管 + 铜烟囱 + 立式黄铜大齿轮
        const boilerX = towX + towW + 0.35;
        const boilerZ = 0.72;
        if (boilerX + 1.45 < W - 0.30) {
          // 卧式黄铜锅炉与支架
          vb.block(boilerX + 0.10, railY, boilerZ + 0.16, 0.20, 0.28, 0.64, COMMON_COLORS.iron);
          vb.block(boilerX + 0.94, railY, boilerZ + 0.16, 0.20, 0.28, 0.64, COMMON_COLORS.iron);
          vb.block(boilerX, railY + 0.26, boilerZ + 0.08, 1.24, 0.72, 0.80, 0xb8743a);
          vb.block(boilerX + 0.18, railY + 0.24, boilerZ + 0.06, 0.12, 0.76, 0.84, 0xd8a34a);
          vb.block(boilerX + 0.92, railY + 0.24, boilerZ + 0.06, 0.12, 0.76, 0.84, 0xd8a34a);
          // 锅炉连通观象阁的水平铜蒸汽管
          vb.block(towX + towW, railY + 0.56, boilerZ + 0.38, 0.38, 0.18, 0.18, 0xd49a52);
          // 锅炉顶暖光压力表
          glowVb.block(boilerX + 0.52, railY + 0.98, boilerZ + 0.38, 0.22, 0.22, 0.22, 0xffd578);
        }
        // 高耸黄铜蒸汽烟囱 + 双铜环 + 烟帽
        const pipeX = W - 1.28;
        vb.block(pipeX, railY, 0.54, 0.44, 1.78, 0.44, 0xb8743a);
        vb.block(pipeX - 0.06, railY + 0.65, 0.48, 0.56, 0.12, 0.56, 0xd8a34a);
        vb.block(pipeX - 0.06, railY + 1.28, 0.48, 0.56, 0.12, 0.56, 0xd8a34a);
        vb.block(pipeX - 0.10, railY + 1.76, 0.44, 0.64, 0.18, 0.64, 0xd8a34a);
        // 屋顶前侧立式黄铜传动齿轮（面向镜头，一眼辨识机械工坊）
        const gearX = Math.max(towX + towW + 0.45, W - 1.95);
        const gearZ = bodyD - 0.95;
        vb.block(gearX, railY, gearZ + 0.16, 0.18, 0.72, 0.18, COMMON_COLORS.iron);
        vb.block(gearX + 0.76, railY, gearZ + 0.16, 0.18, 0.72, 0.18, COMMON_COLORS.iron);
        vb.block(gearX + 0.14, railY + 0.24, gearZ + 0.14, 0.66, 0.66, 0.22, 0xc88d42);
        vb.block(gearX + 0.30, railY + 0.12, gearZ + 0.16, 0.34, 0.90, 0.18, 0xd8a34a);
        vb.block(gearX + 0.04, railY + 0.40, gearZ + 0.16, 0.86, 0.34, 0.18, 0xd8a34a);
        vb.block(gearX + 0.36, railY + 0.46, gearZ + 0.10, 0.22, 0.22, 0.30, COMMON_COLORS.iron);

        // 门口铜边木雨棚 + 立体黄铜齿轮招牌 + 暖光吊灯
        vb.block(doorCx - 0.68, wallY + 1.66, frontZ + 0.04, 1.36, 0.14, 0.54, 0x5c7c75);
        vb.block(doorCx - 0.62, wallY + 1.54, frontZ + 0.04, 0.10, 0.12, 0.44, COMMON_COLORS.timberDark);
        vb.block(doorCx + 0.52, wallY + 1.54, frontZ + 0.04, 0.10, 0.12, 0.44, COMMON_COLORS.timberDark);
        // 门楣立体齿轮徽标（深铁底板 + 十字齿黄铜齿轮 + 轴芯）
        vb.block(doorCx - 0.38, wallY + 1.84, frontZ + 0.06, 0.76, 0.56, 0.08, COMMON_COLORS.iron);
        vb.block(doorCx - 0.20, wallY + 1.94, frontZ + 0.14, 0.40, 0.36, 0.08, 0xc88d42);
        vb.block(doorCx - 0.08, wallY + 1.88, frontZ + 0.15, 0.16, 0.48, 0.06, 0xd8a34a);
        vb.block(doorCx - 0.26, wallY + 2.04, frontZ + 0.15, 0.52, 0.16, 0.06, 0xd8a34a);
        vb.block(doorCx - 0.06, wallY + 2.06, frontZ + 0.19, 0.12, 0.12, 0.06, COMMON_COLORS.iron);
        // 门口黄铜暖灯
        vb.block(doorCx + 0.64, wallY + 1.38, frontZ + 0.06, 0.10, 0.10, 0.34, 0xb8743a);
        glowVb.block(doorCx + 0.58, wallY + 1.10, frontZ + 0.26, 0.22, 0.28, 0.22, 0xffd97d);

        // 门前左侧机械零件木箱 + 铜管架
        vb.block(0.32, 0, frontZ + 0.16, 0.72, 0.52, 0.56, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(0.38, 0.52, frontZ + 0.22, 0.28, 0.18, 0.28, 0xc88d42);
        vb.block(0.70, 0.52, frontZ + 0.26, 0.24, 0.24, 0.24, COMMON_COLORS.iron);

        // 河侧水车青铜轴承支架
        vb.block(W - 0.16, 0, bodyD * 0.52 - 0.36, 0.32, 1.56, 0.72, EURO_STONE.dark, { skipBottom: true });
        vb.block(W - 0.12, 1.32, bodyD * 0.52 - 0.22, 0.42, 0.34, 0.44, 0xb8743a);

        if (hasWaterwheel) {
          const wheelGroup = new THREE.Group();
          const wheelVb = new VoxelBuilder();
          const R = 1.45;
          wheelVb.box(0, 0, 0, 0.62, 0.40, 0.40, COMMON_COLORS.timberDark);
          for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            const cy = Math.sin(ang) * R;
            const cz = Math.cos(ang) * R;
            wheelVb.box(0.08, cy, cz, 0.48, 0.34, 0.34, COMMON_COLORS.timberMid);
            wheelVb.box(0.08, cy * 0.52, cz * 0.52, 0.18, 0.24, 0.24, COMMON_COLORS.timberDark);
          }
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            wheelVb.box(0.08, Math.sin(ang) * (R * 0.84), Math.cos(ang) * (R * 0.84), 0.20, 0.28, 0.28, COMMON_COLORS.timberLight);
          }
          wheelGroup.add(wheelVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));
          wheelGroup.position.set(W + 0.18, 1.48, bodyD * 0.52);
          modelRoot.add(wheelGroup);
          updater = (elapsedSec: number) => {
            wheelGroup.rotation.x = elapsedSec * 0.75;
          };
        }
      }
      sideFacadeWallY = wallY;
      sideFacadeWallH = wallH;
      break;
    }

    // --------------------------------------------------------
    // (8) 海滨欧式石砌灯塔（红白/石灰条纹阶梯高塔 + 玻璃灯室 + 旋转探照暖光）
    // --------------------------------------------------------
    case "lighthouse": {
      const stripeCol = spec.variant === "stone" ? EURO_STONE.mid : 0xc44b3c;
      const whiteCol = 0xf4f1e8;
      const cx = W * 0.5;
      const cz = bodyD * 0.5;
      const baseW = Math.min(W - 0.3, bodyD - 0.3, 3.6);

      // 厚重石砌八角感基座 + 拱形塔门
      vb.block(cx - baseW * 0.52, 0, cz - baseW * 0.52, baseW * 1.04, 0.72, baseW * 1.04, EURO_STONE.dark, {
        skipBottom: true,
      });
      doorCx = cx;
      appendDoor(vb, cx, 0.72, cz + baseW * 0.48, 0.86, 1.48, { arched: true, stoneSteps: 1, doorCol: 0x3f6587 });

      // 5 段渐收红白条纹灯塔身（层高严丝合缝，零 Z-fighting）
      let curY = 0.72;
      const segs = [
        { h: 1.55, s: baseW * 0.96, col: whiteCol },
        { h: 1.40, s: baseW * 0.86, col: stripeCol },
        { h: 1.35, s: baseW * 0.76, col: whiteCol },
        { h: 1.25, s: baseW * 0.68, col: stripeCol },
        { h: 1.15, s: baseW * 0.62, col: whiteCol },
      ];
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i]!;
        vb.block(cx - seg.s * 0.5, curY, cz - seg.s * 0.5, seg.s, seg.h, seg.s, seg.col);
        // 阶梯小圆窗（面向南侧）
        if (i === 1 || i === 3) {
          glowVb.block(cx - 0.22, curY + seg.h * 0.35, cz + seg.s * 0.5 + 0.02, 0.44, 0.56, 0.08, COMMON_COLORS.windowNight);
          vb.block(cx - 0.28, curY + seg.h * 0.30, cz + seg.s * 0.5 - 0.02, 0.56, 0.08, 0.10, COMMON_COLORS.iron);
        }
        curY += seg.h;
      }

      // 悬挑石观景平台 + 铁艺护栏
      const deckS = baseW * 0.88;
      vb.block(cx - deckS * 0.5, curY, cz - deckS * 0.5, deckS, 0.24, deckS, EURO_STONE.dark);
      const railY = curY + 0.24;
      vb.block(cx - deckS * 0.5, railY + 0.42, cz - deckS * 0.5, deckS, 0.08, 0.08, COMMON_COLORS.iron);
      vb.block(cx - deckS * 0.5, railY + 0.42, cz + deckS * 0.5 - 0.08, deckS, 0.08, 0.08, COMMON_COLORS.iron);
      vb.block(cx - deckS * 0.5, railY + 0.42, cz - deckS * 0.5, 0.08, 0.08, deckS, COMMON_COLORS.iron);
      vb.block(cx + deckS * 0.5 - 0.08, railY + 0.42, cz - deckS * 0.5, 0.08, 0.08, deckS, COMMON_COLORS.iron);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          vb.block(cx + sx * (deckS * 0.5 - 0.06) - 0.04, railY, cz + sz * (deckS * 0.5 - 0.06) - 0.04, 0.08, 0.44, 0.08, COMMON_COLORS.iron);
        }
      }

      // 半透明玻璃灯室 + 内部发光灯芯 + 红色穹顶与避雷针
      const lampRoomS = baseW * 0.52;
      const lampRoomH = 1.25;
      glassVb.block(cx - lampRoomS * 0.5, railY, cz - lampRoomS * 0.5, lampRoomS, lampRoomH, lampRoomS, 0xd8f3ff);
      vb.box(cx,railY+.61,cz,.57,.70,.57,0x515d66);
      // 灯室屋顶穹顶
      const domeY = railY + lampRoomH;
      vb.block(cx - lampRoomS * 0.62, domeY, cz - lampRoomS * 0.62, lampRoomS * 1.24, 0.24, lampRoomS * 1.24, stripeCol);
      vb.block(cx - lampRoomS * 0.42, domeY + 0.24, cz - lampRoomS * 0.42, lampRoomS * 0.84, 0.32, lampRoomS * 0.84, stripeCol);
      vb.block(cx - 0.06, domeY + 0.56, cz - 0.06, 0.12, 0.82, 0.12, 0xe8b948);

      const repaired=buildLighthouseRenovationMesh(atmosphere,railY+.61,baseW*.48);
      renovation=repaired.group;
      renovation.position.set(cx,0,cz);
      const boards=new VoxelBuilder();
      for(const i of [-1,1]){
        boards.box(0,.21*i,0,1.84,.21,.10,COMMON_COLORS.timberMid);
        for(const s of [-1,1])boards.box(s*.68,.21*i,.06,.08,.08,.04,COMMON_COLORS.iron);
      }
      const shutter=boards.toMesh({castShadow:true,receiveShadow:true});
      shutter.name="boarded-lantern";
      shutter.position.set(cx,railY+.61,cz+lampRoomS*.5+.07);
      shutter.rotation.z=.19;
      modelRoot.add(shutter);
      updater=(t:number)=>{
        if(!repaired.group.visible)return;
        repaired.beam.rotation.y=t*.65;
        repaired.beam.material.opacity=.055+.29*atmosphere.nightGlow;
      };

      lightY = 2.2;
      lightRange = 12.0;
      break;
    }

    // --------------------------------------------------------
    // (9) 海边/湖畔木质渔夫小屋/船屋（原木墙 + 斜坡瓦顶 + 挂渔网/木桶/鱼篓）
    // --------------------------------------------------------
    case "fish_hut": {
      const theme = resolveRoofTheme(spec.roof, "blue");
      const wallY = 0.42;
      const wallH = 2.15;

      // 低矮粗木桩/石块基座（带滨水高脚感）
      vb.block(0.12, 0, 0.12, W - 0.24, wallY, bodyD - 0.16, COMMON_COLORS.timberDark, { skipBottom: true });
      vb.block(0.06, wallY - 0.12, 0.06, W - 0.12, 0.14, bodyD - 0.08, COMMON_COLORS.timberMid);

      // 温暖原木拼板墙 + 四角粗木柱
      const wallCol = COMMON_COLORS.timberLight;
      vb.block(0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, wallCol);
      for (const bx of [0.14, W - 0.36]) {
        for (const bz of [0.14, bodyD - 0.36]) {
          vb.block(bx, wallY, bz, 0.22, wallH + 0.04, 0.22, COMMON_COLORS.timberDark);
        }
      }
      vb.block(0.14, wallY + wallH - 0.16, 0.14, W - 0.28, 0.18, bodyD - 0.28, COMMON_COLORS.timberDark);

      // 正门偏左 + 暖窗
      doorCx = Math.max(1.2, W * 0.35);
      appendDoor(vb, doorCx, wallY, frontZ, 0.86, 1.48, { stoneSteps: 1, doorCol: 0x5c3c24 });
      if (W >= 4.2) {
        appendWindow(vb, glowVb, W - 1.45, wallY + 0.65, frontZ, 0.84, 0.78);
      }

      // 门口海蓝挂网 + 木鱼桶 + 救生圈点缀
      const netX = Math.min(W - 0.95, doorCx + 0.75);
      vb.block(netX, wallY + 0.15, frontZ + 0.08, 0.76, 0.92, 0.08, 0x6ea8c9);
      vb.block(netX + 0.12, wallY + 0.32, frontZ + 0.12, 0.52, 0.10, 0.06, 0xdbe9f2);
      vb.block(netX + 0.12, wallY + 0.62, frontZ + 0.12, 0.52, 0.10, 0.06, 0xdbe9f2);
      // 门口两只鱼木桶
      vb.block(0.32, 0, frontZ + 0.14, 0.44, 0.58, 0.44, 0x8a542c, { skipBottom: true });
      vb.block(0.30, 0.16, frontZ + 0.12, 0.48, 0.08, 0.48, COMMON_COLORS.iron);
      vb.block(0.30, 0.40, frontZ + 0.12, 0.48, 0.08, 0.48, COMMON_COLORS.iron);
      vb.block(0.82, 0, frontZ + 0.20, 0.40, 0.46, 0.40, 0x9c653a, { skipBottom: true });

      const roofH = appendPitchedRoof(vb, 0, wallY + wallH, 0, W, bodyD, wallCol, theme, isWinter, rand);
      vb.block(W - 1.0, wallY + wallH + 0.15, 0.45, 0.56, roofH + 0.58, 0.56, EURO_STONE.dark);
      sideFacadeWallY = wallY;
      sideFacadeWallH = wallH;
      break;
    }

    // --------------------------------------------------------
    // (10) 山区木框矿洞入口（与后山岩壁自然咬合的崎岖岩崖 + 原木支护门框 + 绞车木架 + 矿轨矿车 + 双矿灯）
    // --------------------------------------------------------
    case "mine_entrance": {
      const rockDark = 0x5a5752;
      const rockMid = 0x706c66;
      const rockLight = 0x88837b;
      const pal = getSeasonPalette(season);

      // 不规则阶梯花岗岩山体（去掉方盒子平顶，改为左右高低错落岩峰无缝接入后山）
      vb.block(0.0, 0, 0.0, W, 2.45, bodyD - 0.10, rockMid, { skipBottom: true });
      vb.block(0.18, 2.45, 0.02, W * 0.56, 1.45, bodyD - 0.36, rockDark);
      vb.block(W * 0.46, 2.45, 0.06, W * 0.50, 1.15, bodyD - 0.44, rockLight);
      vb.block(0.55, 3.90, 0.04, W * 0.42, 1.05, bodyD - 0.85, rockMid);
      vb.block(W * 0.50, 3.60, 0.08, W * 0.38, 0.88, bodyD - 0.90, rockDark);
      // 岩肩零星碎岩块与少量苔藓/冬雪点缀
      vb.block(-0.42, 0, 0.55, 0.72, 1.65, bodyD - 0.95, rockDark, { skipBottom: true });
      vb.block(W - 0.28, 0, 0.60, 0.72, 1.48, bodyD - 1.05, rockDark, { skipBottom: true });
      vb.block(0.62, 4.95, 0.12, W * 0.36, 0.18, bodyD - 1.15, isWinter ? 0xeef5fa : pal.grass[1]!);

      // 粗原木矿洞门框与顶部双层支护横梁
      doorCx = W * 0.5;
      const holeW = Math.min(2.35, W * 0.44);
      const holeH = 2.05;
      // 深邃黑洞口
      vb.block(doorCx - holeW * 0.5, 0.02, frontZ - 0.24, holeW, holeH, 0.34, 0x141216);
      // 左右粗原木立柱 + 顶部加宽挑檐横梁 + 斜撑
      vb.block(doorCx - holeW * 0.5 - 0.30, 0, frontZ - 0.06, 0.30, holeH + 0.28, 0.38, COMMON_COLORS.timberDark, { skipBottom: true });
      vb.block(doorCx + holeW * 0.5, 0, frontZ - 0.06, 0.30, holeH + 0.28, 0.38, COMMON_COLORS.timberDark, { skipBottom: true });
      vb.block(doorCx - holeW * 0.5 - 0.48, holeH + 0.16, frontZ - 0.10, holeW + 0.96, 0.32, 0.52, COMMON_COLORS.timberMid);
      vb.block(doorCx - holeW * 0.5 - 0.26, holeH + 0.48, frontZ - 0.04, holeW + 0.52, 0.18, 0.36, COMMON_COLORS.timberDark);
      // 洞口上方矿井警示木牌
      vb.block(doorCx - 0.52, holeH + 0.24, frontZ + 0.42, 1.04, 0.34, 0.08, COMMON_COLORS.timberLight);
      vb.block(doorCx - 0.38, holeH + 0.32, frontZ + 0.48, 0.76, 0.16, 0.04, COMMON_COLORS.iron);

      // 左侧木制矿井绞车吊架与滑轮（增强矿场辨识度）
      const winchX = 0.32;
      vb.block(winchX, 0, frontZ + 0.14, 0.18, 2.35, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
      vb.block(winchX + 0.88, 0, frontZ + 0.14, 0.18, 2.35, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
      vb.block(winchX - 0.08, 2.32, frontZ + 0.08, 1.22, 0.18, 0.30, COMMON_COLORS.timberMid);
      vb.block(winchX + 0.42, 1.88, frontZ + 0.14, 0.22, 0.44, 0.18, COMMON_COLORS.iron);
      // 吊架下堆放矿井支护原木
      for (let li = 0; li < 3; li++) {
        vb.block(winchX + 0.10 + li * 0.26, 0, frontZ + 0.44, 0.22, 0.22, 0.72, COMMON_COLORS.timberMid, { skipBottom: true });
      }

      // 洞口延伸出来的双铁轨与枕木
      for (let rz = 0; rz < 4; rz++) {
        vb.block(doorCx - 0.66, 0.02, frontZ + 0.16 + rz * 0.32, 1.32, 0.06, 0.12, COMMON_COLORS.timberDark, { skipBottom: true });
      }
      vb.block(doorCx - 0.48, 0.08, frontZ + 0.05, 0.10, 0.07, 1.36, 0x64748b);
      vb.block(doorCx + 0.38, 0.08, frontZ + 0.05, 0.10, 0.07, 1.36, 0x64748b);

      // 洞口右侧停放的小矿车（盛着铜/金/铁矿石）
      const cartX = Math.min(W - 1.15, doorCx + holeW * 0.5 + 0.28);
      vb.block(cartX, 0.14, frontZ + 0.22, 0.94, 0.58, 0.74, 0x4b525e);
      vb.block(cartX + 0.10, 0.70, frontZ + 0.30, 0.34, 0.22, 0.34, 0xd9823b);
      vb.block(cartX + 0.46, 0.70, frontZ + 0.38, 0.30, 0.26, 0.30, 0xf2c94c);
      vb.block(cartX + 0.24, 0.74, frontZ + 0.52, 0.26, 0.20, 0.26, 0x94a3b8);
      vb.block(cartX + 0.12, 0, frontZ + 0.24, 0.18, 0.16, 0.18, 0x262930, { skipBottom: true });
      vb.block(cartX + 0.64, 0, frontZ + 0.24, 0.18, 0.16, 0.18, 0x262930, { skipBottom: true });

      // 洞口左右两侧挂起的暖橙双矿灯（入夜亮暖光）
      for (const side of [-1, 1]) {
        const lx = doorCx + side * (holeW * 0.5 + 0.24);
        vb.block(lx - 0.05, holeH - 0.20, frontZ + 0.24, 0.10, 0.10, 0.28, COMMON_COLORS.iron);
        glowVb.block(lx - 0.13, holeH - 0.50, frontZ + 0.34, 0.26, 0.32, 0.26, 0xffd06e);
      }

      lightY = 1.95;
      lightRange = 13.0;
      break;
    }

    // --------------------------------------------------------
    // (11) 林间伐木/采集小木屋（原木圆木墙 + 深绿/深褐坡屋顶 + 门口木柴堆）
    // --------------------------------------------------------
    case "forest_cabin": {
      const theme = resolveRoofTheme(spec.roof, "green");
      const wallY = 0.36;
      const wallH = 2.20;
      const logA = 0x8f5b34;
      const logB = 0x7c4c2a;

      // 低矮青石基础
      vb.block(0.10, 0, 0.10, W - 0.20, wallY, bodyD - 0.14, EURO_STONE.dark, { skipBottom: true });
      // 原木圆木交错层叠墙体
      const logRows = 5;
      const rowH = wallH / logRows;
      for (let i = 0; i < logRows; i++) {
        const col = i % 2 === 0 ? logA : logB;
        vb.block(0.16, wallY + i * rowH, 0.16, W - 0.32, rowH, bodyD - 0.30, col);
      }
      // 四角凸出圆木榫头
      for (const bx of [0.06, W - 0.26]) {
        for (const bz of [0.06, bodyD - 0.26]) {
          vb.block(bx, wallY, bz, 0.20, wallH, 0.20, COMMON_COLORS.timberDark);
        }
      }

      doorCx = Math.max(1.2, W * 0.36);
      appendDoor(vb, doorCx, wallY, frontZ, 0.86, 1.48, { stoneSteps: 1, doorCol: 0x5c371e });
      if (W >= 4.4) {
        appendWindow(vb, glowVb, W - 1.48, wallY + 0.68, frontZ, 0.84, 0.78, { flowerBox: true, rand });
      }

      // 门口右侧整齐码放的劈柴木柴堆
      const stackX = Math.min(W - 1.25, doorCx + 0.82);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3 - (row === 2 ? 1 : 0); col++) {
          vb.block(
            stackX + col * 0.28 + (row === 2 ? 0.14 : 0),
            row * 0.20,
            frontZ + 0.14,
            0.24,
            0.18,
            0.56,
            (row + col) % 2 === 0 ? COMMON_COLORS.timberLight : COMMON_COLORS.timberMid,
            { skipBottom: row === 0 },
          );
        }
      }

      const roofH = appendPitchedRoof(vb, 0, wallY + wallH, 0, W, bodyD, logB, theme, isWinter, rand);
      // 粗犷石砌壁炉烟囱
      vb.block(W - 1.05, 0, 0.40, 0.76, wallY + wallH + roofH + 0.72, 0.76, EURO_STONE.dark, { skipBottom: true });
      vb.block(W - 1.13, wallY + wallH + roofH + 0.72, 0.32, 0.92, 0.16, 0.92, EURO_STONE.light);
      sideFacadeWallY = wallY;
      sideFacadeWallH = wallH;
      break;
    }

    // --------------------------------------------------------
    // (12) 错落欧式民居（cottage / gable / balcony 三种明显轮廓变体）
    // --------------------------------------------------------
    case "town_house":
    default: {
      const theme = resolveRoofTheme(spec.roof, "red");
      const variants = ["cottage", "gable", "balcony"] as const;
      const v =
        spec.variant === "cottage" || spec.variant === "gable" || spec.variant === "balcony"
          ? spec.variant
          : variants[Math.abs(spec.x * 7 + spec.y * 13) % variants.length]!;

      const wallY = 0.38;
      const wallH = v === "balcony" ? 3.15 : v === "gable" ? 2.35 : 2.05;
      const wallCol =
        v === "balcony"
          ? EURO_STONE.creamWall
          : v === "gable"
            ? 0xf4ece0
            : COMMON_COLORS.wallCream[0]!;

      // 欧式浅灰石砌墙基 + 墙体 + 半木构/石角柱
      vb.block(0.1, 0, 0.1, W - 0.2, wallY, bodyD - 0.15, EURO_STONE.mid, { skipBottom: true });
      vb.block(0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, wallCol);
      if (v === "cottage") {
        appendStoneCornerQuoins(vb, 0.18, wallY, 0.18, W - 0.36, wallH, bodyD - 0.32, EURO_STONE.light, EURO_STONE.dark);
      } else {
        const beam = 0.20;
        for (const bx of [0.14, W - 0.14 - beam]) {
          for (const bz of [0.14, bodyD - 0.14 - beam]) {
            vb.block(bx, wallY, bz, beam, wallH + 0.04, beam, COMMON_COLORS.timberDark);
          }
        }
        vb.block(0.14, wallY + wallH - 0.16, 0.14, W - 0.28, 0.18, bodyD - 0.28, COMMON_COLORS.timberDark);
      }

      doorCx = v === "balcony" ? W * 0.34 : W * 0.5;
      appendDoor(vb, doorCx, wallY, frontZ, 0.86, 1.48, {
        arched: v === "cottage",
        stoneSteps: 1,
      });

      // 一楼窗户（带花箱）
      const winW = W >= 5 ? 0.90 : 0.72;
      if (v === "balcony") {
        // 二层腰线 + 二层小木阳台 + 阳台门窗
        const f2Y = wallY + 1.65;
        vb.block(0.12, f2Y - 0.1, 0.12, W - 0.24, 0.16, bodyD - 0.24, COMMON_COLORS.timberDark);
        appendWindow(vb, glowVb, W - 0.55 - winW, wallY + 0.55, frontZ, winW, 0.82, { flowerBox: true, rand });
        const balW = Math.min(2.2, W - 1.1);
        const balX = W * 0.5 - balW * 0.5;
        vb.block(balX, f2Y, frontZ + 0.04, balW, 0.14, 0.62, COMMON_COLORS.timberDark);
        vb.block(balX, f2Y + 0.52, frontZ + 0.54, balW, 0.09, 0.1, COMMON_COLORS.timberDark);
        for (let px = balX + 0.08; px <= balX + balW - 0.12; px += 0.48) {
          vb.block(px, f2Y + 0.14, frontZ + 0.56, 0.09, 0.40, 0.09, COMMON_COLORS.timberMid);
        }
        appendWindow(vb, glowVb, W * 0.5 - 0.42, f2Y + 0.28, frontZ, 0.84, 0.92, { flowerBox: true, rand });
      } else {
        const winPositions = W >= 4.6 ? [0.52, W - 0.52 - winW] : [W - 0.45 - winW];
        for (const wx of winPositions) {
          if (Math.abs(wx + winW * 0.5 - doorCx) < 0.76) continue;
          appendWindow(vb, glowVb, wx, wallY + 0.62, frontZ, winW, 0.78, { flowerBox: true, rand });
        }
      }

      // 屋顶按变体彻底差异化（告别千篇一律单一双坡顶）
      const roofBaseY = wallY + wallH;
      let roofH = 1.2;
      if (v === "balcony") {
        // 温蒂家/阳台洋房：欧式平顶花园露台 + 屋顶木凉棚 + 花箱（彻底无斜坡顶）
        vb.block(0.08, roofBaseY - 0.08, 0.08, W - 0.16, 0.20, bodyD - 0.16, EURO_STONE.light);
        vb.block(0.16, roofBaseY + 0.12, 0.16, W - 0.32, 0.10, bodyD - 0.32, isWinter ? 0xe8eff5 : 0xc5b8a3);
        const railH = 0.44;
        vb.block(0.12, roofBaseY + 0.12, 0.12, W - 0.24, railH, 0.14, EURO_STONE.mid);
        vb.block(0.12, roofBaseY + 0.12, bodyD - 0.26, W - 0.24, railH, 0.14, EURO_STONE.mid);
        vb.block(0.12, roofBaseY + 0.12, 0.12, 0.14, railH, bodyD - 0.24, EURO_STONE.mid);
        vb.block(W - 0.26, roofBaseY + 0.12, 0.12, 0.14, railH, bodyD - 0.24, EURO_STONE.mid);
        // 屋顶木质花架凉棚（四角立柱 + 南北纵向主承重梁 + 东西搁置横檩，严丝合缝零悬空）
        const postX0 = 0.55;
        const postX1 = W - 0.72;
        const postZ0 = 0.55;
        const postZ1 = bodyD - 0.72;
        for (const px of [postX0, postX1]) {
          for (const pz of [postZ0, postZ1]) {
            vb.block(px, roofBaseY + 0.18, pz, 0.14, 1.00, 0.14, COMMON_COLORS.timberDark);
          }
          // 南北向纵向承重主梁（直接搭在前后两根立柱顶端，承托所有东西横檩）
          vb.block(px - 0.02, roofBaseY + 1.14, postZ0 - 0.08, 0.18, 0.12, postZ1 - postZ0 + 0.30, COMMON_COLORS.timberDark);
        }
        for (let bz = postZ0; bz <= postZ1 + 0.06; bz += 0.68) {
          vb.block(postX0 - 0.12, roofBaseY + 1.26, bz, W - 0.90, 0.10, 0.14, COMMON_COLORS.timberMid);
        }
        // 凉棚顶部攀缘绿藤与花簇
        vb.block(postX0 - 0.08, roofBaseY + 1.36, postZ0 + 0.04, W - 0.96, 0.14, 0.52, 0x5c9b52);
        vb.block(postX0 + 0.35, roofBaseY + 1.48, postZ0 + 0.18, 0.22, 0.10, 0.20, 0xf27d95);
        vb.block(W - 1.55, roofBaseY + 1.48, postZ0 + 0.24, 0.22, 0.10, 0.20, 0xf7d265);
        // 露台茶歇圆桌、两把木椅与角落陶盆花丛
        const tblX = W * 0.48;
        const tblZ = bodyD * 0.54;
        vb.block(tblX - 0.10, roofBaseY + 0.22, tblZ - 0.10, 0.20, 0.42, 0.20, COMMON_COLORS.timberDark);
        vb.block(tblX - 0.42, roofBaseY + 0.62, tblZ - 0.42, 0.84, 0.08, 0.84, COMMON_COLORS.timberLight);
        vb.block(tblX - 0.92, roofBaseY + 0.22, tblZ - 0.18, 0.36, 0.36, 0.36, COMMON_COLORS.timberMid);
        vb.block(tblX + 0.56, roofBaseY + 0.22, tblZ - 0.18, 0.36, 0.36, 0.36, COMMON_COLORS.timberMid);
        // 前角两只陶盆绿植
        for (const fpx of [0.36, W - 0.78]) {
          vb.block(fpx, roofBaseY + 0.22, bodyD - 0.66, 0.36, 0.26, 0.36, 0xb9623f);
          vb.block(fpx + 0.04, roofBaseY + 0.48, bodyD - 0.62, 0.28, 0.24, 0.28, 0x529b4a);
          vb.block(fpx + 0.10, roofBaseY + 0.70, bodyD - 0.56, 0.16, 0.14, 0.16, fpx < 1 ? 0xf26d85 : 0xf6c945);
        }
        roofH = 1.42;
      } else if (v === "cottage" && spec.id !== "house_west_2") {
        // 东坡民居等：四坡歇山顶（四面逐层收拢的庄园小屋顶）
        const hipLayers = 5;
        for (let i = 0; i < hipLayers; i++) {
          const inset = i * 0.42;
          const rw = Math.max(0.8, W - inset * 2);
          const rd = Math.max(0.8, bodyD - inset * 2);
          const col = isWinter && i >= 2 ? 0xeef4f8 : theme.main[i % theme.main.length]!;
          vb.block(inset, roofBaseY + i * 0.34, inset, rw, 0.36, rd, col);
        }
        roofH = hipLayers * 0.34;
      } else {
        // 西北尖顶阁楼（gable）与玛茜海克农庄（house_west_2）
        roofH = appendPitchedRoof(
          vb,
          0,
          roofBaseY,
          0,
          W,
          bodyD,
          wallCol,
          theme,
          isWinter,
          rand,
          { axis: v === "gable" ? "ns" : "ew", heightScale: v === "gable" ? 1.22 : 0.98 },
        );
        if (v === "gable") {
          // 陡坡山墙阁楼圆窗感装饰
          glowVb.block(W * 0.5 - 0.30, roofBaseY + 0.52, frontZ + 0.04, 0.60, 0.60, 0.08, COMMON_COLORS.windowNight);
          vb.block(W * 0.5 - 0.36, roofBaseY + 0.46, frontZ + 0.01, 0.72, 0.08, 0.10, COMMON_COLORS.timberDark);
        }
        if (spec.id === "house_west_2") {
          // 玛茜与海克的家：屋顶老虎窗 + 侧边金黄干草垛 + 门旁蓝白救生圈
          vb.block(W * 0.5 - 0.68, roofBaseY + 0.24, frontZ - 0.75, 1.36, 0.88, 0.82, wallCol);
          glowVb.block(W * 0.5 - 0.28, roofBaseY + 0.42, frontZ + 0.08, 0.56, 0.46, 0.08, COMMON_COLORS.windowNight);
          vb.block(W * 0.5 - 0.78, roofBaseY + 1.10, frontZ - 0.82, 1.56, 0.22, 0.94, theme.main[0]!);
          // 墙挂海克水手蓝白救生圈
          vb.block(doorCx + 0.68, wallY + 0.88, frontZ + 0.04, 0.44, 0.44, 0.10, 0xd64545);
          vb.block(doorCx + 0.76, wallY + 0.96, frontZ + 0.08, 0.28, 0.28, 0.08, 0xfaf7f0);
          // 右侧玛茜牧场干草垛 + 木围栏
          vb.block(W + 0.08, 0, bodyD * 0.38, 0.82, 0.68, 0.96, 0xd9b35b, { skipBottom: true });
          vb.block(W + 0.16, 0.68, bodyD * 0.44, 0.66, 0.42, 0.78, 0xe6c36c);
        }
      }

      // 烟囱
      const chimX = v === "gable" ? 0.55 : W - 1.1;
      vb.block(chimX, roofBaseY + 0.15, 0.45, 0.6, roofH + 0.55, 0.6, COMMON_COLORS.chimneyBrick[0]!);
      vb.block(chimX - 0.06, roofBaseY + 0.15 + roofH + 0.55, 0.39, 0.72, 0.15, 0.72, EURO_STONE.light);
      sideFacadeWallY = wallY;
      sideFacadeWallH = wallH;
      sideFacadeTwoStory = v === "balcony";
      break;
    }
  }

  // 多朝向渲染硬规则：当建筑朝东或朝西时，给面向固定镜头的南侧立面补齐欧式暖窗/花箱/木柱/壁灯
  if (isSideFacing && spec.type !== "greenhouse") {
    const southLocalSide = facing === "east" ? "left" : "right";
    if (spec.type === "library") {
      sideFacadeWallY = 0.52;
      sideFacadeWallH = 2.95;
      sideFacadeArched = true;
      sideFacadeFrameCol = EURO_STONE.coolDark;
    } else if (spec.type === "tavern") {
      sideFacadeWallY = 0.36;
      sideFacadeWallH = 3.60;
      sideFacadeTwoStory = true;
    } else if (spec.type === "market" || spec.type === "town_shop") {
      sideFacadeWallY = 0.36;
      sideFacadeWallH = 2.55;
    } else if (spec.type === "bakery") {
      sideFacadeWallY = 0.42;
      sideFacadeWallH = 2.35;
      sideFacadeArched = true;
    } else if (spec.type === "clinic") {
      sideFacadeWallY = 0.40;
      sideFacadeWallH = 2.52;
      sideFacadeArched = true;
      sideFacadeFrameCol = EURO_STONE.mid;
    }
    appendSouthFacingSideFacade(
      vb,
      glowVb,
      southLocalSide,
      W,
      bodyD,
      sideFacadeWallY,
      sideFacadeWallH,
      {
        arched: sideFacadeArched,
        twoStory: sideFacadeTwoStory,
        frameCol: sideFacadeFrameCol,
        rand,
      },
    );
  }

  appendStreetFront(vb, glowVb, spec, W, bodyD, doorCx, season);
  modelRoot.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));

  if (!glassVb.isEmpty) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: EURO_STONE.glassTint,
      roughness: 0.15,
      metalness: 0.12,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const glassMesh = new THREE.Mesh(glassVb.toGeometry(), glassMat);
    glassMesh.castShadow = false;
    glassMesh.receiveShadow = true;
    modelRoot.add(glassMesh);
  }

  if (!glowVb.isEmpty) {
    const winMat = new THREE.MeshStandardMaterial({
      color: COMMON_COLORS.windowDay,
      emissive: new THREE.Color(COMMON_COLORS.windowNight),
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.1,
    });
    modelRoot.add(new THREE.Mesh(glowVb.toGeometry(), winMat));
    atmosphere.registerNightTarget({ emissiveMaterial: winMat, baseIntensity: 1.9 });
  }

  const frontLight = new THREE.PointLight(0xffbe66, 0, lightRange, 1.75);
  frontLight.position.set(doorCx, lightY, frontZ + 1.1);
  modelRoot.add(frontLight);
  atmosphere.registerNightTarget({ pointLight: frontLight, baseIntensity: 2.3 });

  // 按朝向旋转并严丝合缝对齐到世界占格 [0, worldW] × [0, worldD]
  if (facing === "east") {
    modelRoot.rotation.y = Math.PI / 2;
    modelRoot.position.set(0, 0, worldD);
  } else if (facing === "west") {
    modelRoot.rotation.y = -Math.PI / 2;
    modelRoot.position.set(worldW, 0, 0);
  }

  const baseElevationY = (spec.elevation ?? 0) * 0.65;
  group.position.set(spec.x, baseElevationY, spec.y);
  if(renovation){
    renovation.visible=false;
    modelRoot.add(renovation);
  }
  return { group, update: updater, renovation, setClock };
}

/** 向后兼容旧名称 */
export function buildTownHouseBlock(
  spec: TownBuildingSpec,
  season: string,
  atmosphere: AtmosphereSystem,
): THREE.Group {
  return buildTownBuildingBlock(spec, season, atmosphere).group;
}

// ============================================================
// 4. 城镇欧式小品积木（11 类）
// ============================================================

export function buildTownProps(
  props: TownPropSpec[],
  season: string,
  atmosphere: AtmosphereSystem,
  ground?: GroundAt,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "town:props";

  const pal = getSeasonPalette(season);
  const vb = new VoxelBuilder();
  const lampGlowVb = new VoxelBuilder();

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffe6a3,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0,
    roughness: 0.28,
  });

  for (const p of props) {
    const x = p.x;
    const z = p.y;
    const winter = season === "winter";
    const rand = seededRand(Math.round(x * 131) ^ Math.round(z * 577) ^ p.type.length * 19);

    switch (p.type) {
      case "fountain":
        appendFountain(vb, x + 1.5, z + 1.5, winter);
        break;
      case "stall":
        marketStall(vb, lampGlowVb, x + 1, z, resolveRoofTheme(p.variant, "red").awning, winter,
          p.id === "library_bookstall" ? "books" : "produce");
        break;
      case "bench":
        parkBench(vb, x, z, winter);
        break;
      case "lamp": {
        const cx = x + .5, cz = z + .5;
        const base = ground?.(Math.floor(x), Math.floor(z)) === "terrace" ? .68 : .04;
        streetLamp(vb, lampGlowVb, cx, cz, base, winter);
        const light = new THREE.PointLight(0xffb854, 0, 10.5, 1.75);
        light.position.set(cx, base + 2.24, cz);
        group.add(light);
        atmosphere.registerNightTarget({ pointLight: light, baseIntensity: 2.3 });
        break;
      }

      case "tree_planter": {
        // 石砌行道树花坛（1.6×1.6）
        vb.block(x, 0, z, 1.6, 0.38, 1.6, EURO_STONE.light, { skipBottom: true });
        vb.block(x + 0.16, 0.34, z + 0.16, 1.28, 0.1, 1.28, COMMON_COLORS.soilDry[0]!);
        vb.box(x + .8, .30, z + .8, 1.65, .085, 1.65, 0x809293);
        for (let i = 0; i < 5; i++) {
          vb.box(x + .32 + i * .24, .51, z + 1.28, .24, .20, .28, pal.foliageDark[0]!);
          vb.box(x + .32 + i * .24, .64, z + 1.28, .15, .12, .17, winter ? 0xf3faff : i % 2 ? 0xffbe54 : 0xe77770);
        }
        appendBroadleafTree(vb,x+.8,.43,z+.8,.64,rand,season);
        break;
      }

      case "signpost": {
        vb.block(x + 0.4, 0, z + 0.4, 0.18, 1.5, 0.18, COMMON_COLORS.timberDark, { skipBottom: true });
        for (const s of [-1, 1]) {
          const h = 1.14 + s * .17;
          vb.box(x + .49, h, z + .37, 1, .26, .14, s > 0 ? 0x327875 : 0xbb7541);
          vb.box(x + .49 + s * .56, h, z + .37, .14, .14, .14, s > 0 ? 0x327875 : 0xbb7541);
          vb.box(x + .49, h, z + .46, .09, .09, .05, 0xe2b265);
        }
        vb.box(x + .49, 1.54, z + .49, .29, .10, .29, 0x674531);
        break;
      }

      case "notice_board": {
        // 木框石基公告栏 + 4 张彩色公告纸条
        vb.block(x + 0.08, 0, z + 0.32, 0.34, 0.34, 0.34, EURO_STONE.dark, { skipBottom: true });
        vb.block(x + 1.38, 0, z + 0.32, 0.34, 0.34, 0.34, EURO_STONE.dark, { skipBottom: true });
        vb.block(x + 0.16, 0.32, z + 0.40, 0.18, 1.48, 0.18, COMMON_COLORS.timberDark);
        vb.block(x + 1.46, 0.32, z + 0.40, 0.18, 1.48, 0.18, COMMON_COLORS.timberDark);
        // 公告木板背板与小雨檐
        vb.block(x + 0.26, 0.72, z + 0.42, 1.28, 0.92, 0.14, COMMON_COLORS.timberLight);
        vb.block(x + 0.04, 1.72, z + 0.24, 1.72, 0.16, 0.52, COMMON_COLORS.timberDark);
        vb.block(x + 0.10, 1.86, z + 0.32, 1.60, 0.12, 0.36, ROOF_THEMES.slate.main[0]!);
        vb.box(x + .9, .70, z + .51, 1.68, .11, .28, 0x754129);
        vb.box(x + .9, 2, z + .5, 1.92, .09, .44, winter ? 0xeef4fa : 0x37797a);
        for (const [dx, dy] of [[.52, 1.50], [.91, 1.50], [1.3, 1.48], [.73, 1.06]] as const) {
          vb.box(x + dx, dy, z + .62, .065, .06, .04, 0xba4537);
          for (const offset of [.10, .17]) vb.box(x + dx, dy - offset, z + .62, .17, .025, .02, 0x986644);
        }
        vb.box(x + 1.26, .94, z + .595, .26, .20, .065, 0xc66641);
        vb.box(x + 1.26, .94, z + .64, .09, .09, .04, 0xffcf73);
        // 贴在公告板上的彩色便签纸条
        vb.block(x + 0.36, 1.20, z + 0.56, 0.32, 0.34, 0.05, 0xfaf4e6);
        vb.block(x + 0.76, 1.24, z + 0.56, 0.34, 0.30, 0.05, 0xfce18d);
        vb.block(x + 1.16, 1.16, z + 0.56, 0.28, 0.36, 0.05, 0xd4ecff);
        vb.block(x + 0.54, 0.82, z + 0.56, 0.38, 0.28, 0.05, 0xffd1d6);
        break;
      }

      case "outdoor_table":
        cafeTable(vb, x + .9, z + .7, resolveRoofTheme(p.variant, "red").awning, winter);
        break;

      case "flower_bed": {
        // 矮石砌花圃 + 多彩花卉体素
        vb.block(x, 0, z, 2.0, 0.28, 1.2, EURO_STONE.light, { skipBottom: true });
        vb.block(x + 0.14, 0.22, z + 0.14, 1.72, 0.10, 0.92, COMMON_COLORS.soilDry[0]!);
        const flowerCols =
          season === "winter"
            ? [0xe4edf5, 0xbfd4e8, 0xf5f9fc]
            : [0xe85a6b, 0xf5c842, 0xa86ee8, 0xff8c5a, 0xfaf7f0];
        for (let fx = 0.24; fx < 1.72; fx += 0.38) {
          for (let fz = 0.24; fz < 0.90; fz += 0.36) {
            const cx=x+fx+.12, cz=z+fz+.12, h=.53+rand()*.16;
            vb.box(cx,.43,cz,.30,.23,.28,pick(pal.foliageDark,rand()));
            vb.box(cx-.055,.53,cz+.04,.22,.15,.18,pick(pal.foliageLight,rand()));
            vb.box(cx,.32+(h-.32)/2,cz,.065,h-.32,.065,pal.foliageDark[0]!);
            vb.box(cx,h,cz,.21,.13,.21,pick(flowerCols,rand()));
            vb.box(cx,h+.073,cz,.09,.055,.09,season==="winter"?0xffffff:0xffdf84);
          }
        }
        break;
      }

      case "crates": {
        // 错落堆叠的木箱与蔬果篮
        vb.block(x + 0.06, 0, z + 0.12, 0.68, 0.64, 0.68, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(x + 0.04, 0.56, z + 0.10, 0.72, 0.10, 0.72, COMMON_COLORS.timberDark);
        vb.block(x + 0.78, 0, z + 0.18, 0.62, 0.56, 0.62, COMMON_COLORS.timberLight, { skipBottom: true });
        vb.block(x + 0.32, 0.66, z + 0.18, 0.56, 0.52, 0.56, COMMON_COLORS.timberLight);
        // 旁边装满果蔬的小木篮
        vb.block(x + 0.86, 0.56, z + 0.26, 0.44, 0.20, 0.44, 0x9c653a);
        vb.block(x + 0.92, 0.72, z + 0.32, 0.32, 0.16, 0.32, 0xe76f51);
        break;
      }

      case "anvil": {
        // 石台铁砧 + 原木料堆（工匠工坊配套）
        // 石台座 + 木墩
        vb.block(x + 0.1, 0, z + 0.15, 0.76, 0.50, 0.76, EURO_STONE.dark, { skipBottom: true });
        // 深铁色 T 形铁砧
        vb.block(x + 0.28, 0.50, z + 0.34, 0.40, 0.28, 0.38, COMMON_COLORS.iron);
        vb.block(x + 0.10, 0.78, z + 0.26, 0.78, 0.24, 0.52, 0x3b3e46);
        vb.block(x + 0.84, 0.82, z + 0.36, 0.26, 0.18, 0.30, 0x4c505a);
        // 旁侧原木料堆
        vb.block(x + 1.08, 0, z + 0.12, 0.24, 0.24, 0.88, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(x + 1.34, 0, z + 0.12, 0.24, 0.24, 0.88, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(x + 1.20, 0.24, z + 0.14, 0.24, 0.24, 0.84, COMMON_COLORS.timberLight);
        break;
      }

      case "stone_wall": {
        // 欧式矮石砌庭院围墙（支持 rot=0/2 东西走向，rot=1/3 南北走向）
        const vertical = p.rot === 1 || p.rot === 3;
        if (vertical) {
          vb.block(x + 0.26, 0, z, 0.48, 0.24, 2.0, EURO_STONE.dark, { skipBottom: true });
          vb.block(x + 0.30, 0.24, z + 0.04, 0.40, 0.56, 1.92, EURO_STONE.mid);
          vb.block(x + 0.24, 0.80, z - 0.02, 0.52, 0.12, 2.04, EURO_STONE.light);
          // 两端石垛
          vb.block(x + 0.20, 0, z - 0.06, 0.60, 1.04, 0.46, EURO_STONE.mid, { skipBottom: true });
          vb.block(x + 0.16, 1.04, z - 0.10, 0.68, 0.12, 0.54, EURO_STONE.light);
        } else {
          vb.block(x, 0, z + 0.26, 2.0, 0.24, 0.48, EURO_STONE.dark, { skipBottom: true });
          vb.block(x + 0.04, 0.24, z + 0.30, 1.92, 0.56, 0.40, EURO_STONE.mid);
          vb.block(x - 0.02, 0.80, z + 0.24, 2.04, 0.12, 0.52, EURO_STONE.light);
          // 端头石垛
          vb.block(x - 0.06, 0, z + 0.20, 0.46, 1.04, 0.60, EURO_STONE.mid, { skipBottom: true });
          vb.block(x - 0.10, 1.04, z + 0.16, 0.54, 0.12, 0.68, EURO_STONE.light);
        }
        break;
      }

      case "arch_gate": {
        townGate(vb, lampGlowVb, p, winter);
        const gateLight = new THREE.PointLight(0xffb854, 0, 12.0, 1.75);
        gateLight.position.set(x + .5, 3.75, z + .5);
        group.add(gateLight);
        atmosphere.registerNightTarget({ pointLight: gateLight, baseIntensity: 2.4 });
        break;
      }

      case "rock": {
        appendRock(vb,x+.56,z+.53,1.08+rand()*.18,season,Math.floor(rand()*65536));
        break;
      }

      case "boat": {
        // 停泊在水边的小木船（带船首微翘 + 座板 + 斜放木桨 + 拴船缆桩）
        const vertical = p.rot === 1 || p.rot === 3;
        const hull = 0x8f5832;
        const hullDark = 0x6e4122;
        const seat = 0xb87e4b;
        if (vertical) {
          vb.block(x + 0.22, -0.18, z + 0.12, 1.08, 0.38, 2.25, hullDark);
          vb.block(x + 0.18, 0.18, z + 0.10, 0.16, 0.28, 2.30, hull);
          vb.block(x + 1.18, 0.18, z + 0.10, 0.16, 0.28, 2.30, hull);
          vb.block(x + 0.26, 0.18, z + 0.04, 1.00, 0.32, 0.24, hull);
          vb.block(x + 0.26, 0.18, z + 2.22, 1.00, 0.28, 0.22, hull);
          vb.block(x + 0.32, 0.24, z + 0.85, 0.88, 0.08, 0.26, seat);
          vb.block(x + 0.32, 0.24, z + 1.55, 0.88, 0.08, 0.26, seat);
          // 木桨 + 岸边缆桩
          vb.block(x + 0.44, 0.34, z + 0.55, 0.10, 0.08, 1.45, COMMON_COLORS.timberLight);
          vb.block(x - 0.20, -0.22, z + 0.35, 0.22, 0.80, 0.22, COMMON_COLORS.timberDark, { skipBottom: true });
        } else {
          vb.block(x + 0.12, -0.18, z + 0.22, 2.25, 0.38, 1.08, hullDark);
          vb.block(x + 0.10, 0.18, z + 0.18, 2.30, 0.28, 0.16, hull);
          vb.block(x + 0.10, 0.18, z + 1.18, 2.30, 0.28, 0.16, hull);
          vb.block(x + 0.04, 0.18, z + 0.26, 0.24, 0.32, 1.00, hull);
          vb.block(x + 2.22, 0.18, z + 0.26, 0.22, 0.28, 1.00, hull);
          vb.block(x + 0.85, 0.24, z + 0.32, 0.26, 0.08, 0.88, seat);
          vb.block(x + 1.55, 0.24, z + 0.32, 0.26, 0.08, 0.88, seat);
          vb.block(x + 0.55, 0.34, z + 0.44, 1.45, 0.08, 0.10, COMMON_COLORS.timberLight);
          vb.block(x + 0.35, -0.22, z - 0.20, 0.22, 0.80, 0.22, COMMON_COLORS.timberDark, { skipBottom: true });
        }
        break;
      }

      case "reeds": {
        // 湖岸芦苇 / 香蒲丛
        const stemCol = season === "autumn" ? 0x9aa352 : 0x528f48;
        const headCol = 0x6b4428;
        const offsets = [
          [0.18, 0.22, 1.05],
          [0.44, 0.56, 1.28],
          [0.72, 0.28, 0.96],
          [0.32, 0.78, 1.12],
          [0.68, 0.74, 1.22],
        ];
        for (const [ox, oz, h] of offsets) {
          vb.block(x + ox!, 0, z + oz!, 0.10, h!, 0.10, stemCol, { skipBottom: true });
          vb.block(x + ox! - 0.03, h! - 0.28, z + oz! - 0.03, 0.16, 0.26, 0.16, headCol);
        }
        break;
      }

      case "shell": {
        // 沙滩贝壳 / 海星微体素点缀
        if (rand() > 0.48) {
          // 粉橙五角小海星
          const star = 0xf07a60;
          vb.block(x + 0.36, 0.02, z + 0.36, 0.28, 0.08, 0.28, star, { skipBottom: true });
          vb.block(x + 0.24, 0.02, z + 0.44, 0.52, 0.07, 0.12, star, { skipBottom: true });
          vb.block(x + 0.44, 0.02, z + 0.24, 0.12, 0.07, 0.52, star, { skipBottom: true });
        } else {
          // 象牙白扇贝壳
          vb.block(x + 0.34, 0.02, z + 0.36, 0.34, 0.10, 0.28, 0xf7efe0, { skipBottom: true });
          vb.block(x + 0.40, 0.10, z + 0.40, 0.22, 0.06, 0.18, 0xe8d4bd, { skipBottom: true });
        }
        break;
      }

      case "wild_tree": {
        // 直接长在草地/林地上的自然野树（无石框花坛底座！用于湖区、森林、海滩绿坡）
        const scale = 0.88 + rand() * 0.38;
        const isPine = p.variant === "pine" || (p.variant !== "broadleaf" && rand() > 0.46);
        if (isPine) {
          appendPineTree(vb, x + 0.5, 0, z + 0.5, scale, rand, season);
        } else {
          appendBroadleafTree(vb, x + 0.5, 0, z + 0.5, scale, rand, season);
        }
        break;
      }

      case "berry_bush": {
        // 结满红/蓝野果的茂密灌木丛
        const berryCol = p.variant === "blue" || (p.variant !== "red" && rand() > 0.55) ? 0x4b74d6 : 0xe64553;
        appendBerryBush(vb,x+.5,z+.5,season,berryCol);
        break;
      }

      case "stump_log": {
        // 伐木年轮树桩 + 卧倒原木（林间采集点）
        vb.block(x + 0.18, 0, z + 0.22, 0.68, 0.56, 0.68, COMMON_COLORS.timberDark, { skipBottom: true });
        vb.block(x + 0.24, 0.56, z + 0.28, 0.56, 0.06, 0.56, 0xd8ba8c, { skipBottom: true });
        // 旁侧卧倒原木
        vb.block(x + 0.96, 0, z + 0.14, 0.44, 0.40, 1.48, COMMON_COLORS.timberMid, { skipBottom: true });
        vb.block(x + 1.02, 0.06, z + 1.60, 0.32, 0.28, 0.06, 0xd8ba8c);
        break;
      }

      case "campfire": {
        // 林间石圈营火（6 块小石圈 + 交叉木柴 + 发光暖橙火苗 + 夜间暖光）
        const cx = x + 0.55;
        const cz = z + 0.55;
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          vb.box(cx + Math.cos(ang) * 0.48, 0.14, cz + Math.sin(ang) * 0.48, 0.26, 0.24, 0.26, EURO_STONE.dark);
        }
        // 交叉柴火
        vb.box(cx, 0.18, cz, 0.72, 0.16, 0.20, COMMON_COLORS.timberDark);
        vb.box(cx, 0.26, cz, 0.20, 0.16, 0.72, COMMON_COLORS.timberMid);
        // 暖橙与金黄火苗体素
        lampGlowVb.box(cx, 0.46, cz, 0.38, 0.42, 0.38, 0xff7b29);
        lampGlowVb.box(cx + 0.04, 0.74, cz - 0.02, 0.22, 0.34, 0.22, 0xffd15c);

        const fireLight = new THREE.PointLight(0xff9438, 0, 10.0, 1.7);
        fireLight.position.set(cx, 1.05, cz);
        group.add(fireLight);
        atmosphere.registerNightTarget({ pointLight: fireLight, baseIntensity: 2.5 });
        break;
      }

      case "ore_node": {
        // 山区矿石岩簇（暗灰岩基 + 铜/铁/水晶闪光矿晶）
        const oreCol =
          p.variant === "crystal"
            ? 0x5cc8ff
            : p.variant === "iron"
              ? 0xcbd5e1
              : p.variant === "copper"
                ? 0xe07a3c
                : pick([0xe07a3c, 0xcbd5e1, 0x5cc8ff], rand());
        appendRock(vb,x+.5,z+.5,.96,season,Math.floor(rand()*65536));
        for(const [dx,dz,height] of [[.32,.61,1.01],[.59,.4,1.30],[.76,.74,.87]] as const){
          vb.block(x+dx-.125,.38,z+dz-.125,.25,height-.38,.25,oreCol);
          vb.box(x+dx,height+.035,z+dz,.17,.09,.17,oreCol,{shade:1.45});
        }
        break;
      }
    }
  }

  atmosphere.registerNightTarget({ emissiveMaterial: lampMat, baseIntensity: 2.3 });

  if (!vb.isEmpty) {
    group.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.9 }));
  }
  if (!lampGlowVb.isEmpty) {
    group.add(new THREE.Mesh(lampGlowVb.toGeometry(), lampMat));
  }

  return group;
}

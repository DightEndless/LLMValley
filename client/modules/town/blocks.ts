import { millDrive, joinery, hearth, workLamp } from "./crafts.ts";
import { marketFront } from "../grocery.ts";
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
import { appendRock, appendBerryBush, grassTile } from "../props/understory.ts";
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
  | "hedgerow" | "picket" | "vine_post" | "crop_bed" | "garden_lantern"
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
      grassTile(vb,x,y,season);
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
        // 以两端为拱脚，桥心留出水线；朝外压一层浅色拱石。
        for (let j=0;j<4;j++) {
          const h=(first ? 3-j : last ? j : -1)*.08+.145;
          const a=x+.124+j*.25;
          vb.box(a,.18-h/2,edge,.251,h,.27,EURO_STONE.dark);
          vb.box(a,.21-h,edge+side*.14,.241,.124,.075,j%2?0xb3a78e:0xc8bca5);
        }
        vb.box(u,.45,edge+side*.129,.086,.086,.05,0xe1ae55);
        if (first || last) {
          vb.box(u,.86,edge+side*.12,.12,.13,.03,0xffd67a);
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
      // 榫钉沿外侧承重梁分布，内侧不加围栏。
      for (const s of [-1,1]) {
        if (ground?.(x+s,y)==="pier_wood") continue;
        const a=x+.5+s*.387;
        vb.box(a,.102,y+.5,.19,.14,1,0x633f2a);
        for (let j=0;j<3;j++) {
          const t=y+.165+j*.33;
          vb.box(a,.258,t,.055,.019,.055,0x465158);
          vb.box(a-s*.23,.253,t+.073,.26,.008,.019,0x926038);
        }
      }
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
      grassTile(vb,x,y,season,"moss");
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

// 局部坐标随房屋转向，远处淡出细纹，避免俯视缩放时闪烁。
function windowFinish(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial) {
  // VoxelBuilder 为每个面连续写入四个顶点。只给竖直的宽窗面分配局部坐标。
  const pos=geometry.getAttribute("position"), normal=geometry.getAttribute("normal");
  const pane=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i+=4){
    if(normal.getY(i)!==0)continue;
    const side=normal.getX(i)!==0;
    const u=(k:number)=>side?pos.getZ(k):pos.getX(k);
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(let k=i;k<i+4;k++){
      left=Math.min(left,u(k));right=Math.max(right,u(k));
      bottom=Math.min(bottom,pos.getY(k));top=Math.max(top,pos.getY(k));
    }
    if(right-left<.4||top-bottom<.4)continue;
    for(let k=i;k<i+4;k++){
      pane[k*3]=u(k)-left;
      pane[k*3+1]=(pos.getY(k)-bottom)/(top-bottom);
      pane[k*3+2]=right-left;
    }
  }
  geometry.setAttribute("pane",new THREE.BufferAttribute(pane,3));
  material.onBeforeCompile=shader=>{
    shader.vertexShader="attribute vec3 pane; varying vec3 glassUV;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nglassUV=pane;");
    shader.fragmentShader="varying vec3 glassUV;\n"+shader.fragmentShader.replace(
      "#include <color_fragment>",`#include <color_fragment>
      float visibility=1.-smoothstep(.022,.08,fwidth(glassUV.x));
      if(glassUV.z>0.){
        vec2 cell=floor(glassUV.xy*26.)/26.;
        float d=fract((cell.x-.62*cell.y+.38)/1.19);
        float sheen=.32*(1.-step(.098,d))+.17*step(.15,d)*(1.-step(.19,d));
        float edge=min(min(glassUV.x,glassUV.z-glassUV.x),min(glassUV.y,1.-glassUV.y));
        float light=1.-smoothstep(.01,.55,emissive.r);
        diffuseColor.rgb*=1.+visibility*light*(cell.y*.56-.23+sheen);
        diffuseColor.rgb+=visibility*light*sheen*vec3(.19,.16,.1);
        float bevel=mix(.72,1.,smoothstep(.0,.052,edge));
        diffuseColor.rgb*=mix(1.,bevel,visibility);
        totalEmissiveRadiance*=mix(1.,bevel*(1.04-.21*cell.y),visibility);
      }`);
  };
}

function facadeFinish(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = "varying vec3 facadePos; varying vec3 facadeN;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nfacadePos=position; facadeN=normal;"
    );
    shader.fragmentShader = `
      varying vec3 facadePos;
      varying vec3 facadeN;
      float grain(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z)-.5;
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 face=vec2(abs(facadeN.x)>.5?facadePos.z:facadePos.x,facadePos.y);
      float detail=1.-smoothstep(.024,.085,length(fwidth(face)));
      if(abs(facadeN.y)<.5){
        vec2 p=floor(face*24.);
        float tone=grain(floor(p/vec2(4.,2.)))*.085+grain(p)*.072;
        if(facadePos.y<.37){
          vec2 tiles=face/vec2(.62,.185);
          tiles.x+=.5*mod(floor(tiles.y),2.);
          tone+=grain(floor(tiles))*.26;
          if(fract(tiles.x)<.027||fract(tiles.y)<.082)tone-=.23;
        }else if(diffuseColor.r>diffuseColor.b*1.8 && diffuseColor.g<.34){
          tone+=grain(floor(p/vec2(8.,1.)))*.18;
        }else{
          tone+=grain(floor((p+vec2(mod(floor(p.y/4.),2.)*5.,0.))/vec2(10.,4.)))*.105;
        }
        diffuseColor.rgb*=1.+detail*tone*vec3(.9,1.,1.12);
      }
    `);
  };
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
  const plank=doorW/6;
  for(let i=0;i<6;i++){
    const x=doorCx+(i-2.5)*plank;
    const col=new THREE.Color(doorCol).multiplyScalar([1.23,1.6,1.35,1.52,1.22,1.44][i]!);
    vb.box(x,wallY+doorH/2,frontZ+.117,plank-.013,doorH-.042,.021,col.getHex());
    vb.box(x+.032,wallY+doorH*(.23+.11*(i%5)),frontZ+.129,.016,.28,.005,doorCol);
  }
  for(const h of [.16,.84]){
    vb.box(doorCx,wallY+doorH*h,frontZ+.139,doorW-.032,.093,.027,doorCol);
    vb.box(doorCx-doorW*.35,wallY+doorH*h,frontZ+.16,doorW*.3,.058,.022,0x373437);
  }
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
// 温蒂家：西面正门与朝南长廊共用转角柱。上层逐层退台，给紫藤留出垂挂空间。
function residentialGardens(v:VoxelBuilder,id:string,depth:number,winter:boolean){
  // 局部坐标：外墙距建筑边缘约 .7 格。门阶和公共道路留空。
  const z=depth-.31, wood=0x875132, honey=0xb87943, cream=0xffedbd;
  function tuft(x:number,y:number,d:number,h:number,color:number){
    for(let j=-1;j<=1;j++){
      const height=h*(j===0?1:.61+.1*j);
      v.box(x+j*.072,y+height/2,d+.034*j,.092,height,.124,
        winter?0x57796b:j===0?0x548044:0x799847);
    }
    v.box(x,y+h,d,.132,.097,.138,winter?0xf3f7ff:color);
  }
  function border(x:number,w:number,stone:boolean,colors:number[]){
    v.box(x,.108,z,w,.216,.45,0x583725);
    const n=Math.ceil(w/.33);
    for(let i=0;i<n;i++){
      const u=x-w/2+w*(i+.5)/n;
      v.box(u,.12,z+.23,w/n-.009,.24,.084,stone?(i%2?0xbaab90:0xd4c7a6):i%2?wood:honey);
      tuft(u,.21,z+.045,.255+.112*Math.sin(i*2+x),colors[i%colors.length]!);
      tuft(u+.044,.21,z-.107,.325+.086*Math.cos(i*3),colors[(i+1)%colors.length]!);
    }
    for(const s of [-1,1])v.box(x+s*w/2,.135,z,.072,.27,.53,stone?0xaea284:wood);
  }
  function pot(x:number,d:number,y:number,r:number){
    for(let i=0;i<4;i++){
      const w=r*(1.32+i*.23);
      v.box(x,y+r*(.25+.5*i),d,w,r*.51,w,[0x984827,0xbc5b32,0xd27e45,0xea945e][i]!);
    }
    v.box(x,y+r*2,d,r*1.65,.03,r*1.65,0x513223);
  }
  switch(id){
    case "house_west_1":
      border(1.03,1.66,true,[0xe36c80,cream,0xd24b63]);
      border(4.95,1.59,true,[cream,0xf48892]);
      // 窗边攀花格架，另一侧放绿顶信箱
      for(const x of [.24,.53])v.box(x,1.08,z-.228,.045,1.86,.044,wood);
      for(let i=0;i<10;i++){
        v.box(.385,.48+i*.162,z-.219,.39,.039,.05,honey);
        tuft(.365+.115*Math.sin(i),.38+i*.162,z-.14,.139,i%3?0x729146:0xea6380);
      }
      v.box(4.04,.43,z,.125,.86,.125,wood);
      v.box(4.04,.94,z,.421,.33,.31,0x38715a);
      v.box(4.04,1.132,z,.49,.065,.39,0x204c43);
      v.box(4.04,1,z+.16,.275,.052,.021,0x252c2d);
      v.box(4.04,.89,z+.16,.137,.081,.021,cream);
      break;
    case "house_west_2":
      // 靠墙放置箍桶与装着当季收成的板条筐
      for(let i=0;i<5;i++){
        const w=i===0||i===4?.442:.51;
        v.box(.43,.073+.146*i,z,w,.146,w,i===1||i===3?0x474343:honey);
      }
      for(const x of [1.12,1.93]){
        v.box(x,.17,z,.72,.33,.46,0x613920);
        for(let i=0;i<3;i++)v.box(x,.074+i*.116,z+.238,.73,.091,.042,i%2?0xc28751:0xa0673a);
        for(const s of [-1,1])v.box(x+s*.313,.207,z+.265,.063,.407,.04,wood);
        for(let j=0;j<8;j++){
          const u=x-.249+j%4*.166,d=z-.098+Math.floor(j/4)*.18;
          v.box(u,.369,d,.146,.147,.153,winter?0xd7ae69:x<1.5?0xe49a30:0xaf4833);
          v.box(u+.03,.456,d,.07,.04,.058,0x537635);
        }
      }
      border(5.01,1.56,false,[0xe89d21,0xfdd652,cream]);
      break;
    case "house_east_1":
      // 柑橘陶盆与拱廊之间留出空隙
      for(const x of [.72,5.28]){
        pot(x,z,0,.235);
        v.box(x,.808,z,.089,.76,.097,wood);
        for(let i=0;i<9;i++){
          const a=i*2.4,u=x+.24*Math.sin(a),d=z+.119*Math.cos(a);
          const y=1.05+i*.052;
          v.box(u,y,d,.315,.306,.27,winter?0x627965:i%2?0x437447:0x668f45);
          if(i%2===0)v.box(u,y,d+.144,.123,.117,.112,winter?0xeff4fb:0xffad28);
        }
      }
      for(const x of [1.27,4.7]){
        pot(x,z,0,.154);
        tuft(x,.31,z,.27,0xa67cd9);
      }
      break;
    case "house_east_2":
      // 陶缸接雨，旁边错落种一排香草。
      border(3.93,1.65,true,[0x9e83c3,0x6f9450,cream]);
      for(let i=0;i<8;i++){
        const w=[.32,.42,.51,.55,.53,.46,.358,.413][i]!;
        v.box(.43,.055+i*.103,z,w,.105,w,i===4||i===7?0x66a49a:0x326661);
      }
      v.box(.43,.832,z,.31,.018,.31,winter?0xcde5ef:0x25404b);
      pot(1.03,z,0,.18);
      tuft(1.03,.36,z,.23,cream);
      break;
  }
}

function wendyVilla(v:VoxelBuilder, lights:VoxelBuilder, winter:boolean, door:number) {
  const plaster=0xfff4dc, rim=0xfff9ea, blue=0x227681, clay=0xbd5938, sand=0xd6b88a;
  v.block(.09,0,.09,5.82,.32,5.38,sand);
  v.block(.16,.32,.16,4.95,2.1,4.63,plaster);
  v.block(.04,2.35,.04,5.96,.18,5.52,rim);
  v.block(.16,2.53,.16,4.03,1.78,3.46,plaster);
  v.block(.07,4.27,.07,4.21,.16,3.64,rim);
  // 小阁楼的赤陶瓦顶
  v.block(.32,4.43,.34,1.97,1.09,2.27,plaster);
  for(let i=0;i<6;i++){
    const w=2.36-i*.35,d=2.65-i*.35;
    v.box(1.31,5.51+i*.126,1.47,w,.14,d,winter?0xf5f8ff:clay);
    for(const s of [-1,1]) for(let j=0;j<11;j++)
      v.box(1.31+w*((j+.5)/11-.5),5.59+i*.126,1.47+s*(d/2-.08),.056,.05,.2,winter?0xffffff:0xe47e4a);
  }
  appendDoor(v,door,.32,4.79,.94,1.57,{doorCol:blue,arched:true,stoneSteps:1});
  for(const side of [false,true]){
    // u 为沿墙位置，z 为从屋内向街道方向的距离。
    function box(u:number,y:number,z:number,w:number,h:number,d:number,c:number,b=v){
      if(side)b.box(z,y,u,d,h,w,c);
      else b.box(u,y,z,w,h,d,c);
    }
    const edge=side?5.84:5.4, span=side?1.73:1.89;
    for(let i=0;i<=3;i++){
      const u=.17+i*span;
      if(!side||i!==3){
        box(u,1.24,edge,.23,2.22,.23,plaster);
        for(const y of [.39,1.67])box(u,y,edge,.34,.16,.34,rim);
      }
      if(i===3)break;
      const center=u+span/2;
      for(let j=-9;j<=9;j++){
        const h=.17+.6*(1-Math.sqrt(1-(j/9.5)**2));
        box(center+j*span/19,2.4-h/2,edge,span/19+.001,h,.25,plaster);
      }
      if(side||i!==1)windowBay(center,1.21,side?5.11:4.79,.7);
    }
    function windowBay(u:number,y:number,z:number,w:number){
      box(u,y,z+.04,w+.1,.97,.11,blue);
      box(u,y,z+.1,w,.86,.05,0x86bdcd,lights);
      box(u,y,z+.14,.055,.89,.04,blue);
      box(u,y+.12,z+.14,w,.055,.04,blue);
      box(u,y-.5,z+.1,w+.29,.09,.33,sand);
      for(const s of [-1,1])for(let j=0;j<7;j++)
        box(u+s*(w/2+.15),y-.39+j*.13,z+.08,.19,.122,.082,j%2?0x358d91:blue);
    }
    for(const u of [1.1,2.92])windowBay(u,3.42,side?4.19:3.62,.73);
    windowBay(1.39,4.98,side?2.29:2.61,.46);
    for(const upper of [false,true]){
      const length=upper?(side?3.66:4.2):(side?5.44:5.92);
      const y=upper?4.43:2.53,z=upper?(side?4.15:3.57):edge;
      box(length/2,y+.17,z,length,.34,.15,plaster);
      box(length/2,y+.37,z,length,.08,.24,sand);
      for(let i=0;i<Math.floor(length/.17);i++){
        const u=.16+i*.17;
        if(u>1.25 && u<length-1.06)continue;
        const drop=2+Math.floor(5*(1+Math.sin(i*1.74)));
        const top=y+.47+.068*Math.sin(i*2.4);
        box(u,top,z,.23,.24,.39,i%2?0x396e45:0x60944b);
        if(winter)box(u,y+.61,z,.23,.07,.39,0xf7faff);
        else for(let j=0;j<drop;j++)
          box(u+.032*Math.sin(j+i),top-j*.103,z+.22+.031*Math.cos(i+j),.164-.009*j,.12,.13,j<2?0x477b41:j<drop*.68?0x9560b5:0xc492e2);
      }
    }
  }
  // 蓝木遮阳架与露台茶桌
  for(const x of [2.61,3.93])for(const z of [.42,3.16])
    v.box(x,5.02,z,.105,1.2,.105,blue);
  for(const x of [2.61,3.93])v.box(x,5.63,1.79,.13,.13,3.12,blue);
  for(let i=0;i<10;i++)v.box(3.27,5.75,.29+i*.33,1.74,.12,.16,winter?0xffffff:0x469a9b);
  v.box(3,2.8,4.54,.14,.55,.14,blue);
  for(let j=-4;j<=4;j++){
    const w=.86*Math.sqrt(1-(j/4.65)**2);
    v.box(3,3.09,4.54+j*.09,w,.08,.088,j%2?0xbd743f:0xd69254);
  }
  for(const s of [-1,1]){
    const x=3+s*.69;
    for(const a of [-1,1])for(const b of [-1,1])
      v.box(x+a*.16,2.69,4.54+b*.17,.054,.33,.054,blue);
    v.box(x,2.87,4.54,.43,.072,.46,blue);
    v.box(x,2.925,4.54,.38,.058,.4,0xffc35b);
    for(let j=-1;j<=1;j++)v.box(x+s*.196,3.08,4.54+j*.16,.061,.45,.065,blue);
    v.box(x+s*.196,3.32,4.54,.08,.08,.47,0x379893);
    v.box(3+s*.25,3.15,4.6,.18,.03,.18,rim);
    v.box(3+s*.25,3.214,4.6,.105,.101,.105,rim);
    v.box(3+s*.25,3.266,4.6,.085,.008,.085,0x72381f);
  }
  for(const [x,z] of [[.68,4.63],[5.2,.65],[5.06,3.96]] as const){
    for(let j=0;j<5;j++){
      const d=.31+j*.052;
      v.box(x,2.58+j*.092,z,d,.094,d,j===4?0xe48553:j===2?sand:clay);
    }
    v.box(x,3,z,.44,.035,.44,0x523224);
    for(let i=0;i<11;i++){
      const a=i*2.4,dx=x+.083*Math.sqrt(i)*Math.sin(a),dz=z+.083*Math.sqrt(i)*Math.cos(a);
      const h=.49-i*.023+.086*Math.sin(i*4);
      v.box(dx,3+h/2,dz,.082,h,.091,i%2?0x467d41:0x77a850);
      v.box(dx+.07*Math.sin(a),3+h*.69,dz+.07*Math.cos(a),.15,.105,.15,0x589245);
      if(i%3!==1){
        v.box(dx,3+h,dz,.139,.113,.138,winter?rim:i%2?0xffbc44:0xef624c);
        v.box(dx,3+h+.063,dz,.064,.03,.064,rim);
      }
    }
  }
  v.box(3,3.22,4.54,.15,.21,.15,clay);
  v.box(3,3.37,4.54,.24,.17,.24,0x548744);
  for(const x of [door-.78,door+.78]){
    v.box(x,1.79,4.92,.25,.07,.29,blue);
    lights.box(x,1.62,4.92,.18,.27,.17,0xffbc5b);
    v.box(x,1.46,4.92,.22,.06,.21,blue);
  }
}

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

  const derelict = spec.id === "lake_boathouse";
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
      const towerH = 4.35;
      vb.block(towerX, towerBaseY, towerZ, towerW, towerH, towerW, EURO_STONE.light);
      appendStoneCornerQuoins(vb, towerX, towerBaseY, towerZ, towerW, towerH, towerW, EURO_STONE.mid, EURO_STONE.dark);
      // 钟楼顶部石挑檐
      vb.block(towerX - 0.16, towerBaseY + towerH - 0.16, towerZ - 0.16, towerW + 0.32, 0.24, towerW + 0.32, EURO_STONE.mid);

      // 醒目大时钟表盘（正南面与东西侧面，入夜表盘微发暖光！）
      const dialY = towerBaseY + towerH * 0.56;
      const dialS = towerW * .56;
      const dialFrontZ = towerZ + towerW + 0.02;
      setClock = appendTownClock(modelRoot, vb, atmosphere, W / 2, dialY, dialFrontZ, dialS);
      const frontClock = setClock;
      const sideClocks: Array<(minutes:number)=>void> = [];
      for (const side of [-1, 1]) {
        const frame=new THREE.Group(), trim=new VoxelBuilder();
        frame.position.set(W/2+side*(towerW/2+.02),dialY,bodyD/2);
        frame.rotation.y=side*Math.PI/2;
        sideClocks.push(appendTownClock(frame,trim,atmosphere,0,0,0,dialS));
        frame.add(trim.toMesh());
        modelRoot.add(frame);
      }
      setClock=minutes=>{frontClock(minutes);for(const clock of sideClocks)clock(minutes);};

      // 陡峭四坡尖顶 + 金色风向标（层高与步距严格一致，零共面重叠）
      const sill=towerBaseY+towerH+.08;
      const tier=(y:number,w:number,h:number,c:number)=>vb.box(W/2,y,bodyD/2,w,h,w,c);
      tier(sill-.27,towerW+.18,.08,0xbb8b44);
      tier(dialY-1.22,towerW+.12,.12,0x786658);
      tier(sill+.05,towerW+.44,.1,0x274057);
      for(const s of [-1,1])for(const t of [-1,1]){
        const x=W/2+s*1.08,z=bodyD/2+t*1.08;
        vb.box(x,sill+.82,z,.26,1.5,.26,0x344554);
        for(const h of [.19,1.43])vb.box(x,sill+h,z,.41,.18,.41,0xd6ba84);
      }
      tier(sill+.34,.18,.22,0x714524);
      for(const [i,w] of [1.22,1.06,.91,.82,.8,.67,.36].entries())
        tier(sill+.52+i*.142,w,.146,i===0||i===4?0xffc960:0xbe7632);
      tier(sill+1.49,2.81,.16,0x273c50);
      const spireBaseY = sill+1.57;
      const spireSteps = 12;
      for (let i = 0; i < spireSteps; i++) {
        const t = i / (spireSteps - 1);
        const sw=.32+2.8*(1-t)**1.48;
        tier(spireBaseY+.108+i*.216,sw,.216,isWinter&&i>=2?0xeef5fa:i%2?0x355570:0x29445a);
      }
      const topY = spireBaseY + spireSteps * .216;
      tier(topY+.1,.32,.24,0xd59232);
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
      // 酒馆正面与临街山墙共用错缝砖皮，灰缝直接露出底墙。
      const brick = [0xb4553d, 0xab503a, 0xc26448, 0xb95940, 0xc16a50];
      for (const side of [false, true]) {
        const end = side ? bodyD - .12 : W - .16;
        for (let row = 0; row < 9; row++) {
          for (let i = 0; ; i++) {
            const start = .16 + (i - (row % 2) * .5) * .49;
            const u = Math.max(.16, start);
            if (u >= end - .03) break;
            const len = Math.min(end, start + .49) - u - .017;
            const color = brick[(row * 7 + i * 3 + row * i) % brick.length]!;
            vb.block(side ? .132 : u, wallY + .012 + row * .202, side ? u : frontZ + .035,
              side ? .03 : len, .186, side ? len : .028, color);
          }
        }
      }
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
      for (const s of [-1, 1]) {
        const post = W / 2 + s * (balW / 2 - .12);
        for (let j = 0; j < 5; j++)
          vb.block(post - .08, balY - .45 + j * .09, frontZ + .04, .16, .095, .13 + j * .115, 0x633824);
        vb.block(post - .1, balY + .16, frontZ + .61, .2, .67, .2, 0x613522);
        vb.block(post - .12, balY + .83, frontZ + .59, .24, .06, .24, 0xd79b49);
        for (let j = 0; j < 6; j++)
          vb.block(W / 2 + s * (1.88 + j * .17) - .1, balY + .27 + j * .21, frontZ + .04, .21, .25, .11, 0x633824);
      }
      // 檐下灯串，中央略低。
      for (let j = 0; j <= 16; j++) {
        const u = balX + j * balW / 16;
        const y = balY - .17 + .0024 * (j - 8) ** 2;
        vb.box(u, y, frontZ + .72, balW / 16 + .01, .044, .045, COMMON_COLORS.iron);
        if (j % 2) {
          vb.box(u, y - .06, frontZ + .72, .085, .09, .085, 0x73442a);
          glowVb.box(u, y - .15, frontZ + .72, .13, .14, .13, 0xffc45d);
        }
      }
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
      // 横向主脊前伸成一座覆住阳台的尖山墙，留出两侧低檐。
      const ridgeX = W / 2, sill = wallY + totalH, face = frontZ + .74;
      const beam = COMMON_COLORS.timberDark;
      vb.box(ridgeX, sill - .08, face, balW + .26, .19, .24, beam);
      for (const side of [-1, 1]) {
        vb.box(ridgeX + side * (balW / 2 - .12), (sill + balY + .89) / 2, face,
          .13, sill - balY - .89, .14, beam);
      }
      for (let i = 0; i < 10; i++) {
        const y = sill + .275 * i, half = (10 - i) * .218;
        const back = bodyD * .49;
        vb.block(ridgeX - half, y, back, half * 2, .275, face - back, 0xffe2ac);
        for (const s of [-1, 1]) {
          const x = ridgeX + s * half;
          vb.block(x - .15, y, back, .3, .276, face + .32 - back,
            isWinter && i > 2 ? 0xeff5f7 : theme.main[i % theme.main.length]!);
          vb.box(x, y + .137, face + .34, .29, .28, .11, beam);
          if (i < 5) vb.box(ridgeX + s * (.84 + i * .13), y + .137, face + .05, .16, .275, .11, beam);
        }
      }
      vb.box(ridgeX, sill + 2.81, (bodyD * .49 + face + .42) / 2, .48, .18, face + .42 - bodyD * .49, isWinter ? 0xffffff : theme.trim);
      vb.box(ridgeX, sill + 2.16, face + .05, .14, 1.14, .12, beam);
      vb.box(ridgeX, sill + 1.52, face + .06, 2.24, .13, .15, beam);
      for (const s of [-1, 1]) {
        const x = ridgeX + s * .33;
        vb.box(x, sill + .75, face + .07, .66, 1.13, .16, beam);
        glowVb.box(x, sill + .75, face + .16, .48, .93, .055, 0xffd689);
        vb.box(x, sill + .79, face + .2, .51, .068, .06, beam);
      }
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
        marketFront(vb, doorCx, frontZ, winX, winW - .1);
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
          const tall = .78 + rand() * .45, leaf = pick(plantCols, rand());
          const petal = pick(flowerCols, rand());
          const low = .45 + rand() * .32, sprout = pick(plantCols, rand());
          for (const [z, height, green] of [[.86, tall, leaf], [bodyD - 1, low, sprout]] as const) {
            const x = gx + .2, y = baseH + .44;
            vb.box(x, y + height / 2, z, .06, height, .06, 0x41733b);
            for (let j = 0; j < 4; j++)
              vb.box(x + (j % 2 ? .1 : -.1), y + height * (.16 + j * .17), z, .24, .11, .21, j < 2 ? 0x357546 : green);
            vb.box(x, y + height, z, .31, .16, .16, petal);
            vb.box(x, y + height, z, .16, .18, .31, petal);
            vb.box(x, y + height + .08, z + .12, .105, .11, .10, 0xffcf60);
          }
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
        vb.block(ghX + .08, roofBaseY - .55, bodyD - .22, ghW - .2, .055, .08, frameCol);
        for (let j = 1; j <= 3; j++) {
          const z = .15 + j * (bodyD - .3) / 4;
          vb.block(W - .27, baseH, z, .11, frameH, .09, frameCol);
        }
        for (let j = 0; j < cols; j++) {
          const x = ghX + .14 + (j + .5) * (ghW - .3) / cols;
          const y = roofBaseY - (j % 2 ? .44 : .28);
          vb.box(x, (roofBaseY + y) / 2, bodyD - .64, .035, roofBaseY - y, .035, 0x664831);
          vb.box(x, y, bodyD - .64, .32, .19, .31, 0xb86944);
          vb.box(x, y + .09, bodyD - .64, .39, .07, .38, 0xe7a672);
          for (let i = 0; i < 5; i++) {
            vb.box(x + .09 * (i - 2), y + .16 - .04 * (i % 2), bodyD - .58, .13, .14, .22, plantCols[i % 3]!);
            if (i % 2 === 0) vb.box(x + .09 * (i - 2), y + .18, bodyD - .45, .11, .1, .11, flowerCols[j % 4]!);
          }
        }
        // 纵向玻璃拱廊：同一条椭圆截线控制玻璃、拱肋和前后封窗。
        const lampX = ghX + ghW / 2 - .01, lampZ = bodyD / 2;
        const radius = (ghW - .30) / 2, rise = 2.04, length = bodyD - .44;
        const mint = 0x457962;
        for (let i = 0; i < 10; i++) {
          const y = roofBaseY + i * rise / 10;
          const outer = radius * Math.sqrt(1 - (i / 10) ** 2);
          const inner = radius * Math.sqrt(1 - ((i + 1) / 10) ** 2);
          for (const s of [-1, 1]) {
            const x = lampX + s * (inner + outer) / 2;
            glassVb.box(x, y + .102, lampZ, outer - inner + .035, .204, length, EURO_STONE.glassTint);
            for (let j = 0; j <= 4; j++)
              vb.box(x, y + .102, .22 + length * j / 4, outer - inner + .105, .21, .11, j % 4 ? frameCol : mint);
          }
          if (inner > 0) for (const z of [.22, bodyD - .22])
            glassVb.box(lampX, y + .102, z, inner * 2, .204, .045, EURO_STONE.glassTint);
        }
        for (const s of [-1, 0, 1]) {
          const h = s ? 1.63 : rise;
          vb.box(lampX + s * .96, roofBaseY + h / 2, frontZ, .073, h, .09, frameCol);
        }
        vb.box(lampX, roofBaseY + rise, lampZ, .23, .14, length + .32, mint);
        for (const z of [.22, bodyD - .22]) {
          vb.box(lampX, roofBaseY + rise + .17, z, .11, .42, .11, mint);
          vb.box(lampX, roofBaseY + rise + .39, z, .17, .17, .17, 0xe4b558);
        }
        vb.box(lampX, roofBaseY + rise / 2, lampZ, .05, rise, .05, COMMON_COLORS.iron);
        vb.box(lampX, roofBaseY, lampZ, .55, .09, .55, 0x386655);
        glowVb.box(lampX, roofBaseY - .16, lampZ, .35, .24, .35, 0xffe49c);
        const growLight = new THREE.PointLight(0xffe7a8, 0, 4.6, 1.65);
        growLight.position.set(lampX, roofBaseY - .36, lampZ + .45);
        modelRoot.add(growLight);
        atmosphere.registerNightTarget({ pointLight: growLight, baseIntensity: 3 });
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
      const carpenter = spec.id === "shop_carpenter";
      // Recess the work bay into the existing footprint rather than extending into the lane.
      const bay = carpenter ? 2.5 : isBlacksmith ? 2.12 : 0;
      const inset = carpenter ? 2.48 : isBlacksmith ? 1.9 : 0;
      vb.block(.18, wallY, .18, W-.36, wallH, bodyD-.32-inset, wallCol);
      if (bay) {
        vb.block(.18+(isBlacksmith?bay:0),wallY,bodyD-.14-inset,W-.36-bay,wallH,inset,wallCol);
        vb.block(.08,wallY+wallH-.18,.1,W-.16,.18,bodyD-.16,COMMON_COLORS.timberDark);
      } else if (isTimber) {
        for (const bx of [.14,W-.36]) for (const bz of [.14,bodyD-.36])
          vb.block(bx,wallY,bz,.24,wallH,.24,COMMON_COLORS.timberDark);
        vb.block(.16,wallY+wallH*.5,.16,W-.32,.16,bodyD-.32,COMMON_COLORS.timberMid);
      } else {
        appendStoneCornerQuoins(vb, .18, wallY, .18, W-.36, wallH, bodyD-.32, EURO_STONE.light, EURO_STONE.dark);
      }
      if (isBlacksmith) updater = hearth(modelRoot, vb, bodyD);

      doorCx = W * 0.42;
      appendDoor(vb, doorCx, wallY, frontZ, 0.96, 1.58, { stoneSteps: 1, doorCol: isBlacksmith ? 0x3b3532 : 0x6b4226 });
      if (!carpenter && W >= 4.5) {
        appendWindow(vb, glowVb, W - 1.5, wallY + 0.72, frontZ, 0.85, 0.86);
      }

      if (carpenter) {
        joinery(vb, bodyD, isWinter);
        workLamp(modelRoot, atmosphere, vb, glowVb, 4.48, 2.2, bodyD-.94, false);
        appendWindow(vb, glowVb, .49, 1.17, frontZ+.09, .86, .94);
        appendWindow(vb, glowVb, 2.33, 3.24, bodyD-.09, .86, .42);
        vb.box(2.5,2.31,frontZ+.23,1.53,.13,.63,0x633420);
        glowVb.box(2.5,2.12,frontZ+.43,.17,.25,.17,0xffc66a);
      } else if (isTimber) {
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

        for (let row=0;row<6;row++) {
          const y = shedY + 1.23 + row*.195;
          vb.box(.75,y,.81,1.07,.176,1.07,row%2 ? 0x56545a : 0x646066);
        }
        for (let i=0;i<5;i++) {
          const h = .06 + (4-i)*.28;
          vb.block(.08,shedY,.04+i*(bodyD-.08)/5,W-.16,h,(bodyD-.08)/5,0x494148);
        }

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
      } else if (spec.id === "watermill") {
        const loft = wallY + wallH;
        // Raised timber granary with a lower transverse machine shed.
        vb.block(.08,loft,.09,3.75,1.36,bodyD-.16,0xc18b59);
        for (let i=0;i<6;i++) {
          vb.box(1.955,loft+.116+i*.218,bodyD-.064,3.74,.205,.06,i%2?0xb47a4e:0xad7244);
          vb.box(.08,loft+.116+i*.218,bodyD/2,.05,.205,bodyD-.17,0xb47a4e);
        }
        for (const x of [.22,1.96,3.69]) vb.box(x,loft+.68,bodyD,.16,1.4,.17,0x523421);
        for (const x of [.63,2.40]) appendWindow(vb,glowVb,x,loft+.27,bodyD,.88,.81);
        vb.box(1.95,loft+1.34,bodyD,3.93,.16,.2,0x523421);
        appendPitchedRoof(vb,0,loft+1.36,0,3.93,bodyD,0xd3a469,theme,isWinter,rand,{axis:"ns",heightScale:1.12});
        appendPitchedRoof(vb,3.63,loft,0,W-3.63,bodyD,0xbb905b,theme,isWinter,rand,{heightScale:.69,overX:.16});
        for(let j=0;j<10;j++){
          for(let i=0;i<10;i++){
            const z=.18+i*.51+(j%2)*.255;
            if(z+.49<bodyD-.1) vb.block(W-.185,.435+.26*j,z,.04,.243,.49,[0xa49a87,0xaaa092,0xb4a995][(i*3+j+i*j)%3]!);
          }
        }
        vb.box(W-.06,1.57,bodyD*.49,.47,.57,.6,0x47382e);
        vb.box(doorCx,2.29,frontZ+.23,1.64,.14,.64,0x45746a);
        updater=millDrive(modelRoot,vb,W,bodyD);
        workLamp(modelRoot, atmosphere, vb, glowVb, W+1.18, 2.17, bodyD-.79, true);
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

        if (hasWaterwheel) updater=millDrive(modelRoot,vb,W,bodyD);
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
        // 迎海的四面都有错缝石皮；门窗洞口留空。
        for (const sign of [-1,1]) {
          const n=Math.round(seg.s/.55);
          for(let row=0;row<4;row++)for(let j=0;j<n;j++){
            const u=(j+.5-n/2)*seg.s/n, t=sign*(seg.s/2+.007);
            const h=curY+(row+.5)*seg.h/4;
            const tone=(j*7+row*3+i)%5;
            const c=i%2 ? [0xb94738,0xc84e3e,0xbf483b,0xc44938,0xd35846][tone]!
              : [0xe6e1d5,0xebe8e0,0xf0ebdf,0xece6db,0xf7f2e5][tone]!;
            vb.box(cx+t,h,cz+u,.024,seg.h/4-.021,seg.s/n-.017,c);
            if(sign<0 || i>0 && i%2===0 || Math.abs(u)>.65)
              vb.box(cx+u,h,cz+t,seg.s/n-.017,seg.h/4-.021,.024,c);
          }
          vb.box(cx,curY+.045,cz+sign*(seg.s/2+.036),seg.s+.14,.09,.112,i%2?0x9b3d30:0xcbbfa8);
          vb.box(cx+sign*(seg.s/2+.036),curY+.045,cz,.112,.09,seg.s,i%2?0x9b3d30:0xcbbfa8);
        }
        // 阶梯小圆窗（面向南侧）
        if (i === 1 || i === 3) {
          const face=cz+seg.s/2+.084;
          for(const side of [-1,1]){
            vb.box(cx+side*.26,curY+seg.h*.35+.28,face,.083,.66,.14,0x324854);
            vb.box(cx,curY+seg.h*.35+.28+side*.31,face,.66,.1,.18,0xffe4ab);
          }
          vb.box(cx,curY+seg.h*.35+.28,face+.049,.041,.53,.054,0x425963);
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
      for(const s of [-1,1]){
        for(const t of [-1,1]){
          vb.box(cx+s*lampRoomS/2,railY+.62,cz+t*lampRoomS/2,.12,1.25,.12,0x384957);
        }
        for(let i=-2;i<=2;i++){
          vb.box(cx+i*.49,railY+.22,cz+s*(deckS*.5-.04),.047,.44,.047,0x384957);
          vb.box(cx+s*(deckS*.5-.04),railY+.22,cz+i*.49,.047,.44,.047,0x384957);
        }
      }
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
      if (derelict) {
        // Collapsed west roof bay; the rafters remain visible between missing shingles.
        const boards=[0x665443,0x75614f,0x887461,0x5a4d41,0x756b59];
        const moss=isWinter?0xd5dddb:0x68704a;
        vb.block(.18,0,.15,4.64,.32,3.46,0x534c42);
        vb.block(.34,.28,.26,4.32,1.19,3.1,0x292421);
        for(let i=0;i<22;i++){
          const x=.22+.207*i, h=i<7?1.14+.4*rand():1.95+.12*rand();
          for(const z of [.2,3.4]){
            const gap=z>3 && (i>=8&&i<=12 || i>=15&&i<=18);
            vb.block(x,.26,z,.197,gap?.59:h,.13,pick(boards,rand()));
            if(gap) vb.block(x,1.73,z,.197,.52,.13,pick(boards,rand()));
          }
          if(i%5===0)vb.block(x,.12,3.53,.12,h+.18,.12,0x483c30);
        }
        for(const x of [.16,4.69])for(let j=0;j<15;j++)
          vb.block(x,.22,.2+.22*j,.15,(x<1?1.27:2)+Math.min(j,14-j)*.135,.211,pick(boards,rand()));
        for(let i=0;i<15;i++){
          const x=.07+i*.324, sag=i<7?(7-i)*.131:0;
          for(let j=0;j<13;j++){
            const z=.09+j*.28,y=2.24+Math.min(j,12-j)*.17-sag;
            if(i%3===0)vb.block(x,y-.19,z,.13,.21,.33,0x483929);
            if((i<6&&j>5&&j<11)||(i<9&&rand()<.2)||rand()<.055)continue;
            vb.block(x,y,z,.321,.197,.319,rand()<.15?moss:pick([0x434747,0x555653,0x5d615e,0x434b4b],rand()));
          }
        }
        for(let i=0;i<4;i++){
          vb.block(1.92+i*.195,.28+i*.07,3.55,.183,1.3,.09,pick(boards,rand()));
          vb.block(3.24+i*.22,1.45-i*.084,3.59,.24,.145,.08,0x907455);
        }
        for(let i=0;i<38;i++){
          const x=.09+rand()*4.76,z=3.66+rand()*.21;
          vb.block(x,0,z,.09,.08+rand()*.51,.09,rand()<.5?moss:0x817644);
          if(i%3===0) vb.block(x,.06,z,.21,.11,.12,pick(boards,rand()));
        }
        break;
      }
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
      if(spec.id==="beach_hut"){
        const z=frontZ, oak=0x75432b, cream=0xffedbc, red=0xe45835;
        // Weatherboards stop at the jambs and window frame.
        for(let i=0;i<10;i++){
          const y=.53+i*.19, c=[0xb27348,0xad6840,0xa8623e,0xb7754d][i%4]!;
          for(const [a,b] of [[.36,1.55],[2.65,3.98],[5.12,5.64]] as const)
            vb.block(a,y-.09,z+.022,b-a,.178,.036,c);
        }
        for(const x of [1.53,2.66,3.98,5.12])vb.box(x,1.41,z+.083,.105,1.96,.115,oak);
        vb.box(doorCx,2.06,z+.14,1.43,.14,.34,0x306365);
        vb.box(doorCx,2.14,z+.16,1.5,.055,.4,cream);
        vb.box(doorCx+.26,1.14,z+.18,.087,.088,.083,0xf2b553);
        vb.box(4.55,1.01,z+.16,1.36,.11,.35,0x3e7977);
        for(const x of [3.89,5.21])for(let i=0;i<6;i++)
          vb.box(x,1.15+i*.14,z+.16,.25,.124,.09,i%2?0x397675:0x488783);
        // Net sags between pegs. Floats repeat the colours on Finn's cap.
        vb.box(3.31,2.17,z+.18,1.42,.09,.13,oak);
        for(let i=0;i<=8;i++){
          const x=2.77+i*.135, y=2.12-.19*Math.sin(i*Math.PI/8);
          vb.box(x,y-.51,z+.22,.028,1.06,.035,0x78bdb1);
          for(let j=0;j<7;j++)vb.box(x,y-.14*j,z+.23,.14,.032,.03,0x99cabb);
          if(i%2===0){
            vb.box(x,y,z+.27,.113,.19,.12,cream);
            vb.box(x,y+.054,z+.27,.117,.092,.124,i%4?red:0xeaa440);
            vb.box(x,y-1.05,z+.22,.064,.09,.07,0x364b57);
          }
        }
        for(let i=0;i<3;i++){
          const x=.56+i*.26,h=2.16-i*.19;
          vb.box(x,h/2,z+.18,.046,h,.052,0x372f29);
          vb.box(x,h-.19,z+.18,.055,.19,.06,cream);
          vb.box(x,h-.08,z+.18,.061,.09,.063,red);
          vb.box(x+.05,.85,z+.23,.14,.13,.09,0xbf9658);
        }
        // Slatted fish box and a low mending stool, both inside the facade strip.
        vb.box(.87,.2,z+.38,1.14,.38,.51,oak);
        for(let i=0;i<3;i++)vb.box(.87,.13+i*.14,z+.65,1.16,.115,.05,i===1?0xb77948:0xd59860);
        for(const x of [.4,1.34])vb.box(x,.26,z+.68,.085,.49,.05,oak);
        for(let i=0;i<3;i++){
          const x=.56+i*.29;
          vb.box(x,.46,z+.42,.19,.14,.39,0x6597a6);
          vb.box(x,.47,z+.57,.195,.08,.12,0xdfe9d5);
          vb.box(x,.55,z+.54,.055,.035,.046,0x233236);
        }
        for(const x of [3.02,3.59])for(const d of [.2,.55])vb.box(x,.24,z+d,.09,.45,.1,oak);
        vb.box(3.3,.47,z+.38,.79,.11,.52,0xd69552);
        for(let i=0;i<3;i++)vb.box(3.18,.55+i*.056,z+.36,.32,.06,.29,i===1?0x398685:0x77b2a3);
        // Painted lifebuoy on the corner post.
        for(let i=0;i<16;i++){
          const a=i*Math.PI/8;
          vb.box(5.51+.29*Math.cos(a),1.44+.29*Math.sin(a),z+.28,.147,.147,.13,i%4===0?cream:red);
        }
      }else{
      const netX = Math.min(W - 0.95, doorCx + 0.75);
      vb.block(netX, wallY + 0.15, frontZ + 0.08, 0.76, 0.92, 0.08, 0x6ea8c9);
      vb.block(netX + 0.12, wallY + 0.32, frontZ + 0.12, 0.52, 0.10, 0.06, 0xdbe9f2);
      vb.block(netX + 0.12, wallY + 0.62, frontZ + 0.12, 0.52, 0.10, 0.06, 0xdbe9f2);
      // 门口两只鱼木桶
      vb.block(0.32, 0, frontZ + 0.14, 0.44, 0.58, 0.44, 0x8a542c, { skipBottom: true });
      vb.block(0.30, 0.16, frontZ + 0.12, 0.48, 0.08, 0.48, COMMON_COLORS.iron);
      vb.block(0.30, 0.40, frontZ + 0.12, 0.48, 0.08, 0.48, COMMON_COLORS.iron);
      vb.block(0.82, 0, frontZ + 0.20, 0.40, 0.46, 0.40, 0x9c653a, { skipBottom: true });

      }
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

      // Iron-rich bands exposed in the cut above the entrance.
      for(let row=0;row<6;row++)for(let i=0;i<14;i++){
        const x=.28+i*.48,y=2.57+row*.295+.12*Math.sin(i*.73+row);
        if(y>3.54&&x>3.2||y>3.84&&x<.63)continue;
        const z=bodyD-(y<3.9?(x<3.22?.34:.40):.81);
        vb.box(x,y,z,.46,.11+rand()*.16,.23,pick([0x67625b,0x817568,0x706962,0x887b69],rand()));
        if(row===1||row===3)vb.box(x,y-.08,z+.105,.47,.056,.065,0xb49069);
      }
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
      const wallY = 0.36;
      const wallH = 2.20;
      const logA = 0x8f5b34;
      const logB = 0x7c4c2a;

      // 低矮青石基础
      vb.block(0.10, 0, 0.10, W - 0.20, wallY, bodyD - 0.14, EURO_STONE.dark, { skipBottom: true });
      // 原木圆木交错层叠墙体
      const logRows = 10;
      const rowH = wallH / logRows;
      for (let i = 0; i < logRows; i++) {
        const col = i % 2 === 0 ? logA : logB;
        vb.block(0.16, wallY + i * rowH, 0.16, W - 0.32, rowH, bodyD - 0.30, col);
        for(const x of [.22,W-.22]){
          vb.box(x,wallY+(i+.5)*rowH,frontZ+.09,.29,.206,.29,i%2?0xb67746:0xd39155);
          vb.box(x,wallY+(i+.5)*rowH,frontZ+.24,.14,.11,.024,logA);
        }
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
      const face=frontZ+.34;
      for(const x of [1.52,2.8]){
        vb.box(x,1.16,face,.145,1.98,.16,0x583221);
        vb.box(x,.23,face,.25,.42,.27,0x776857);
        for(let j=0;j<4;j++)vb.box(x,1.72+j*.105,face+j*.08,.16,.15,.13,0x97603d);
      }
      for(let i=0;i<4;i++)vb.box(2.16,2.36-i*.076,frontZ+.1+i*.19,1.99,.13,.22,isWinter?0xf2f2ed:i%2?0x345c49:0x47725a);
      vb.box(2.16,2.01,face+.31,2.04,.12,.12,0x643820);
      vb.box(.91,1.95,face-.14,1.08,.09,.12,logA);
      for(let i=0;i<3;i++){
        const x=.56+i*.34;
        vb.box(x,1.76,face-.14,.035,.37,.035,0xeec88e);
        for(let j=0;j<3;j++)vb.box(x,1.57-j*.112,face-.14,.105+j*.075,.14,.13,i===1?0x78834a:0x577843);
        vb.box(x,1.28,face-.14,.13,.12,.12,i===1?0x986595:0xe3ac52);
      }
      vb.box(.91,.26,face+.06,.56,.53,.52,logB);
      vb.box(.91,.55,face+.06,.59,.07,.54,0xe6ae6d);
      vb.box(.86,.66,face+.06,.32,.21,.1,0x72858c);
      for(let i=0;i<6;i++)vb.box(.94+i*.065,.74+i*.065,face+.06,.117,.113,.095,0xc98039);
      for(let i=0;i<3;i++){
        const x=3.15+i*.25;
        vb.box(x,1.73,face-.09,.026,.79,.026,0xf4d199);
        vb.box(x,1.42+i*.1,face-.09,.14,.2,.14,0xb37739);
        vb.box(x,1.16+i*.1,face-.09,.08,.28,.06,i===1?0x86b2be:0xf7e2bd);
      }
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

      // 山墙朝林道。偏置的屋脊与西侧低坡柴棚共用一面承重墙。
      const timber=0x553422, plaster=0xf3d499, ridge=3.88;
      const tiles=[0x32534a,0x41634e,0x486b50,0x39594b,0x567449];
      const roofRand=seededRand(392);
      const shingles=(x:number,y:number,z:number,w:number,d:number)=>{
        vb.box(x,y,z,w,.21,d,timber);
        for(let j=0;j<8;j++){
          vb.box(x,y+.124,z+d*((j+.5)/8-.5),w+.012,.065,d/8-.009,
            isWinter?0xf1f5ee:tiles[Math.floor(roofRand()*tiles.length)]!);
        }
      };
      vb.block(1.86,2.53,.12,4.04,.72,bodyD-.15,plaster);
      for(let i=0;i<16;i++){
        const y=3.24+i*.169,half=2.04-i*.129;
        vb.box(ridge,y,bodyD/2,2*half,.18,bodyD-.14,plaster);
        for(const sign of [-1,1]){
          const x=ridge+sign*(half+.145);
          shingles(x,y,bodyD/2,.26,bodyD+.72);
          vb.box(x,y,bodyD+.38,.255,.245,.13,timber);
          if(i<7)vb.box(ridge+sign*(1.61-i*.14),y,bodyD,.19,.21,.16,timber);
        }
      }
      vb.box(ridge,5.97,bodyD/2,.31,.21,bodyD+.95,0x314438);
      for(const y of [2.6,3.19,4.48])vb.box(ridge,y,bodyD,y>4?2.11:4.18,.14,.2,timber);
      for(const x of [1.94,3.21,4.55,5.82])vb.box(x,2.86,bodyD,.14,.65,.17,timber);
      vb.box(ridge,5.06,bodyD,.125,1.15,.17,timber);
      appendWindow(vb,glowVb,ridge,3.44,bodyD+.06,.94,.86,{flowerBox:true,rand});
      for(let i=0;i<11;i++)shingles(-.1+i*.2,2.73+i*.121,bodyD/2,.25,bodyD+.52);
      for(let i=0;i<10;i++){
        const x=.19+i*.17,h=.27+i*.103;
        vb.box(x,2.54+h/2,bodyD/2,.171,h,bodyD-.16,plaster);
        vb.box(x,2.54+h,bodyD,.19,.145,.18,timber);
      }
      vb.box(.98,2.56,bodyD,1.84,.14,.18,timber);
      vb.box(1.82,3.24,bodyD,.19,1.39,.19,timber);
      for(let i=0;i<5;i++){
        vb.box(doorCx,1.83+i*.066,frontZ+.094,.86-i*.127,.07,.1,0x744126);
        for(const s of [-1,1])vb.box(doorCx+s*(.47-i*.058),1.83+i*.066,frontZ+.13,.105,.09,.11,0xb49061);
      }
      vb.box(1.34,1.86,face,.29,.06,.36,timber);
      glowVb.box(1.34,1.67,face+.08,.195,.285,.18,0xffc454);
      vb.box(1.34,1.5,face+.08,.25,.06,.24,0x382921);
      for(let i=0;i<16;i++){
        const x=5.69+.08*Math.sin(i),y=.53+.157*i;
        vb.box(x,y,frontZ+.21,.1,.21,.085,0x395436);
        vb.box(x+(i%2?.108:-.108),y,frontZ+.23,.19,.145,.12,i%3?0x64843e:0x92a448);
      }
      // 粗犷石砌壁炉烟囱
      const chimney=4.85;
      for(let i=0;i<12;i++)for(let j=0;j<2;j++)
        vb.block(1+j*.39,chimney*i/12,1.66,.38,chimney/12-.006,.78,[0x877c6d,0xa09886,0x716b61][(i+j)%3]!);
      vb.block(.91,chimney,1.58,.95,.18,.95,EURO_STONE.light);
      vb.box(1.39,chimney+.18,2.05,.62,.02,.62,0x38332e);
      sideFacadeWallY = wallY;
      sideFacadeWallH = wallH;
      break;
    }

    // --------------------------------------------------------
    // (12) 错落欧式民居（cottage / gable / balcony 三种明显轮廓变体）
    // --------------------------------------------------------
    case "town_house":
    default: {
      if(spec.id==="house_east_1"){
        doorCx=W*.34;
        wendyVilla(vb,glowVb,isWinter,doorCx);
        break;
      }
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
        // 温蒂的紫藤沿棚架两边下垂，中间留出采光带。
        for(const x of [postX0+.1,postX1+.04]){
          for(let i=0;i<16;i++){
            const z=postZ0+.13+i*(postZ1-postZ0)/16;
            const y=roofBaseY+1.39+.046*Math.sin(i*2);
            vb.box(x,y,z,.84+.18*Math.cos(i),.23,.34,i%3?0x447857:0x689651);
            if(isWinter)vb.box(x,y+.14,z,.82,.09,.33,0xf2f6f8);
            else for(let j=0;j<2+i%4;j++){
              vb.box(x+(x<W/2?-.39:.39),y-.1*j,z,.19-.022*j,.12,.16,j<2?0x9564bc:0xc792da);
            }
          }
        }
        for(let i=0;i<21;i++){
          if(i>7&&i<14)continue;
          const x=.58+i*(W-1.16)/20,z=postZ1+.15;
          const y=roofBaseY+1.39+.055*Math.cos(i*4);
          vb.box(x,y,z,.27,.21,.59,i%3?0x477b48:0x699b57);
          if(isWinter)vb.box(x,y+.145,z,.27,.09,.57,0xffffff);
          else for(let j=0;j<3+(i*3)%5;j++)
            vb.box(x,y-.09*j,z+.25,.162-.012*j,.1,.14,j<3?0x9060ad:0xd3a6f4);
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
      } else if (spec.id==="house_east_2") {
        // 东坡：宽檐陶瓦、四角脊瓦与一座通风采光亭。
        const cx=W/2,cz=bodyD/2;
        for(let i=0;i<10;i++){
          const w=W+.45-i*.38,d=bodyD+.45-i*.38,y=roofBaseY+i*.115;
          vb.box(cx,y,cz,w,.16,d,i?0xa3462d:0x583322);
          for(const side of [-1,1]){
            for(let j=0;j<16;j++){
              const c=isWinter?0xf5f5ef:[0xce633b,0xc45832,0xb94d2a,0xda7447][(i*3+j*7+j%3)%4]!;
              vb.box(cx+w*((j+.5)/16-.5),y+.082,cz+side*(d/2-.107),w/16-.007,.055,.222,c);
              vb.box(cx+side*(w/2-.107),y+.082,cz+d*((j+.5)/16-.5),.222,.055,d/16-.007,c);
            }
            for(const s of [-1,1])vb.box(cx+side*(w/2-.09),y+.12,cz+s*(d/2-.09),.235,.14,.235,isWinter?0xffffff:0x863921);
          }
        }
        const y=roofBaseY+1.16;
        glowVb.box(cx,y+.32,cz,1.13,.73,1.13,COMMON_COLORS.windowNight);
        for(const s of [-1,1])for(const t of [-.56,0,.56]){
          vb.box(cx+t,y+.32,cz+s*.58,.094,.78,.1,0x653820);
          vb.box(cx+s*.58,y+.32,cz+t,.1,.78,.094,0x653820);
        }
        for(let i=0;i<6;i++)vb.box(cx,y+.72+i*.13,cz,1.89-.31*i,.15,1.89-.31*i,isWinter?0xf7f6ef:i%2?0x39756d:0x265d59);
        vb.box(cx,y+1.51,cz,.15,.22,.15,0xe3a042);
        // 青釉瓦脊下的铜铃与格栅门廊
        for(const s of [-1,1]){
          for(const t of [-1,1]){
            const x=cx+s*.84,z=cz+t*.84;
            vb.box(x,y+.55,z,.038,.31,.038,0x613920);
            vb.box(x,y+.37,z,.117,.124,.117,0xf7b442);
            vb.box(x,y+.225,z,.047,.17,.047,0xbc3b23);
          }
          const x=doorCx+s*.75;
          vb.box(x,1.13,frontZ+.47,.117,2.23,.123,0x683422);
          vb.box(x,.22,frontZ+.47,.225,.41,.22,0xb29775);
          vb.box(x,2.04,frontZ+.47,.27,.12,.21,0xbd6a38);
          glowVb.box(x,1.68,frontZ+.595,.173,.29,.15,0xffaf49);
          for(const h of [1.51,1.85])vb.box(x,h,frontZ+.59,.215,.058,.19,0x633323);
          vb.box(x,1.95,frontZ+.56,.044,.18,.06,0x633323);
        }
        for(let i=0;i<5;i++)vb.box(cx,2.36-.041*i,frontZ+.08+i*.15,2.04,.087,.173,isWinter?0xffffff:i%2?0x265d59:0x39756d);
        roofH=1.22;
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
        if(spec.id==="house_west_2"){
          // 农庄折线屋面：低处陡，上半部平缓，留出储草阁楼。
          for(let i=0;i<14;i++){
            const inset=i<7?i*.094:.658+(i-7)*.236;
            const y=roofBaseY+(i<7?i*.176:1.232+(i-7)*.107);
            const d=bodyD+.35-2*inset;
            vb.box(W/2,y,bodyD/2,W-.15,.19,d-.25,wallCol);
            for(const s of [-1,1]){
              const z=bodyD/2+s*(d/2-.105);
              vb.box(W/2,y, z,W+.38,.19,.295,0x842f22);
              for(let j=0;j<19;j++)vb.box((W+.38)*(j+.5)/19-.19,y+.09,z,(W+.38)/19-.007,.07,.31,
                isWinter?0xfafafa:[0xad3929,0xc25035,0xb74630][(i+j*7+Math.floor(j/4))%3]!);
            }
          }
          roofH=2.05;
          vb.box(W/2,roofBaseY+1.99,bodyD/2,W+.45,.16,.35,isWinter?0xffffff:0x882b20);
          const x=1.1,y=roofBaseY+2.06,z=bodyD/2;
          vb.box(x,y+.4,z,.067,.87,.067,0x372a26);
          vb.box(x,y+.61,z,1.04,.067,.07,0xf6bc44);
          for(let i=0;i<3;i++)vb.box(x+.38+i*.08,y+.61,z,.09,.33-.115*i,.076,0xe59934);
          vb.box(x-.4,y+.61,z,.2,.24,.08,0xd88e37);
        }else{
          roofH=appendPitchedRoof(vb,0,roofBaseY,0,W,bodyD,wallCol,theme,isWinter,rand,{axis:"ns",heightScale:1.22});
        }
        if (v === "gable" && spec.id!=="house_west_1") {
          // 陡坡山墙阁楼圆窗感装饰
          glowVb.block(W * 0.5 - 0.30, roofBaseY + 0.52, frontZ + 0.04, 0.60, 0.60, 0.08, COMMON_COLORS.windowNight);
          vb.block(W * 0.5 - 0.36, roofBaseY + 0.46, frontZ + 0.01, 0.72, 0.08, 0.10, COMMON_COLORS.timberDark);
        }
        if (spec.id === "house_west_2") {
          // 玛茜与海克的家：屋顶老虎窗 + 侧边金黄干草垛 + 门旁蓝白救生圈
          vb.block(W*.5-.68,roofBaseY+.17,frontZ-.75,1.36,1.14,1.13,wallCol);
          glowVb.box(W*.5,3.18,frontZ+.395,.85,.67,.065,COMMON_COLORS.windowNight);
          for(const dx of [-.46,0,.46])vb.box(W*.5+dx,3.18,frontZ+.44,.075,.74,.09,0x573423);
          for(const y of [2.8,3.55])vb.box(W*.5,y,frontZ+.44,1.12,.09,.15,0x573423);
          for(let i=0;i<4;i++)vb.box(W*.5,3.74+i*.14,frontZ-.15,1.7-i*.36,.15,1.52,isWinter?0xffffff:0x344f65);
          // 阁楼百叶、晾晒绳与扎好的草捆
          for(const s of [-1,1]){
            for(let j=0;j<6;j++)vb.box(doorCx+s*.59,2.88+j*.116,frontZ+.447,.18,.105,.095,j%2?0x345573:0x446783);
            vb.box(doorCx+s*.54,2.77,frontZ+.57,.067,.27,.067,0x65432c);
          }
          for(let i=-6;i<=6;i++){
            const x=doorCx+i*.085,h=2.82+.07*(i/6)**2;
            vb.box(x,h,frontZ+.58,.092,.03,.04,0xe6c796);
            if(i%4===0)vb.box(x,h-.129,frontZ+.58,.19,.24,.045,i===0?0xf0c059:0xffefdb);
          }
          for(let i=0;i<3;i++){
            const x=W+.49,y=i===2?.73:i*.36;
            for(let j=0;j<5;j++)vb.box(x,y+.038+j*.072,bodyD*.49,.8-i*.072,.073,.99-i*.105,j%2?0xe7b95c:0xd99b42);
            for(const s of [-1,1])vb.box(x,y+.18,bodyD*.49+s*.243,.816-i*.072,.375,.061,0x946337);
          }
        }
      }

      if(spec.id==="house_west_1"){
        // 西街：以八角角楼打破正面山墙的对称轮廓。
        const x=.79,z=1.12;
        const oct=(y:number,r:number,h:number,col:number)=>{
          for(let j=-2;j<=2;j++)vb.box(x,y,z+r*j*.4,2*r*(Math.abs(j)===2?.56:Math.abs(j)===1?.86:1),h,r*.4,col);
        };
        oct(2.37,.88,4.72,0xdfcbae);
        // 尖顶下的黄铜饰带和山墙玫瑰窗
        for(const h of [3.78,4.57])oct(h,.91,.053,0xd89c45);
        for(let j=-7;j<=7;j++){
          const w=Math.sqrt(1-(j/7.55)**2);
          vb.box(W/2,3.62+j*.078,frontZ+.2,1.17*w,.08,.12,0x593521);
          vb.box(W/2,3.62+j*.063,frontZ+.28,.954*w,.065,.061,0xd4a362);
          glowVb.box(W/2,3.62+j*.053,frontZ+.323,.807*w,.055,.04,0x78c7cf);
        }
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          for(let j=1;j<=5;j++)vb.box(W/2+j*.074*Math.cos(a),3.62+j*.074*Math.sin(a),frontZ+.36,.069,.07,.042,0x633b27);
        }
        vb.box(W/2,3.62,frontZ+.39,.183,.18,.08,0xffc753);
        for(const y of [3.66,4.69])oct(y,.95,.155,0x533226);
        for(const s of [-1,1]){
          glowVb.box(x+s*.89,4.19,z,.06,.71,.32,COMMON_COLORS.windowNight);
          glowVb.box(x,4.19,z+s*.89,.32,.71,.06,COMMON_COLORS.windowNight);
          vb.box(x,4.19,z+s*.93,.055,.78,.045,0x573b2b);
        }
        for(let i=0;i<11;i++)oct(4.86+i*.163,1.11-i*.095,.17,isWinter?0xf1f6fa:i%2?0x384d62:0x455e72);
        vb.box(x,6.67,z,.136,.34,.136,0xf5b749);
      }else{
        const chimX = v==="gable"?.55:W-1.1;
        vb.block(chimX,roofBaseY+.15,.45,.6,roofH+.55,.6,COMMON_COLORS.chimneyBrick[0]!);
        vb.block(chimX-.06,roofBaseY+roofH+.7,.39,.72,.15,.72,EURO_STONE.light);
        if(spec.id==="house_west_2"||spec.id==="house_east_2"){
          const top=roofBaseY+roofH+.85;
          vb.box(chimX+.3,top+.015,.75,.46,.035,.46,0x402b26);
          for(let j=0;j<8;j++){
            const y=top-.24-j*.168;
            for(let k=0;k<3;k++){
              const c=[0x95422f,0xb35a41,0xa5482f,0x87382a][(j*3+k*2+Math.floor(j/3))%4]!;
              vb.box(chimX+.1+k*.2,y,1.056,.192,.159,.028,c);
              vb.box(chimX-.006,y,.55+k*.2,.028,.159,.192,c);
            }
          }
        }
      }
      sideFacadeWallY = wallY;
      sideFacadeWallH = wallH;
      sideFacadeTwoStory = v === "balcony";
      break;
    }
  }

  // 多朝向渲染硬规则：当建筑朝东或朝西时，给面向固定镜头的南侧立面补齐欧式暖窗/花箱/木柱/壁灯
  if (isSideFacing && spec.id !== "shop_carpenter" && spec.type !== "greenhouse" && spec.id!=="house_east_1") {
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

  if(spec.type==="town_house")residentialGardens(vb,spec.id,D,isWinter);
  if(!derelict && spec.id!=="house_east_1") appendStreetFront(vb, glowVb, spec, W, bodyD, doorCx, season);
  const solid=vb.toMesh({castShadow:true,receiveShadow:true,roughness:.88});
  if(["town_house","forest_cabin","fish_hut","market","clock_hall"].includes(spec.type))
    facadeFinish(solid.material as THREE.MeshStandardMaterial);
  modelRoot.add(solid);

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
    const windows=glowVb.toGeometry();
    windowFinish(windows,winMat);
    modelRoot.add(new THREE.Mesh(windows, winMat));
    atmosphere.registerNightTarget({ emissiveMaterial: winMat, baseIntensity: 1.9 });
  }

  if (!derelict) {
  const frontLight = new THREE.PointLight(0xffbe66, 0, lightRange, 1.75);
  frontLight.position.set(doorCx, lightY, frontZ + 1.1);
  modelRoot.add(frontLight);
  atmosphere.registerNightTarget({ pointLight: frontLight, baseIntensity: 2.3 });
  }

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
  // 踏石只铺在院内草地上，不增加行走障碍。
  function steppingStones(points:number[][]){
    points.forEach(([x,z],i)=>{
      const w=i%2?.58:.69;
      vb.box(x!, .018,z!,w,.058,.39,i%2?0xc2b597:0xd6caad);
      vb.box(x!+.03,.017,z!-.231,w-.14,.055,.083,0xb7aa92);
      for(const s of [-1,1])vb.box(x!+s*.39,.042,z!+.12*s,.105,.092,.113,season==="winter"?0xe1efee:0x749848);
    });
  }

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
      case "hedgerow":
      case "picket":
      case "vine_post":
      case "crop_bed":
      case "garden_lantern": {
        if(p.type==="garden_lantern"&&x===11)
          steppingStones([[12.47,9.59],[12.69,8.9],[12.49,8.17],[12.72,7.47],[13.14,6.82],[13.04,6.13],[12.68,5.46]]);
        if(p.type==="garden_lantern"&&x===64)
          steppingStones([[63.52,16.9],[64.31,16.63],[65.19,16.77],[65.94,17.13],[66.83,17.26]]);
        if(p.type==="vine_post"&&x===55)
          steppingStones([[56.5,23.63],[56.69,22.96],[57.48,22.62],[58.32,22.69]]);
        const box=(u:number,h:number,d:number,w:number,t:number,l:number,color:number)=>{
          if(p.rot)vb.box(x+.5+d,h,z+.5+u,l,t,w,color);
          else vb.box(x+.5+u,h,z+.5+d,w,t,l,color);
        };
        const snow=0xf1f6f8, cream=0xeedab0, wood=0x85502f;
        const leaf=season==="autumn"?0xaa6634:winter?0x406355:0x437337;
        if(p.type==="hedgerow"){
          for(let i=0;i<4;i++){
            const u=i*.25-.375,h=.48+rand()*.21;
            box(u,h/2,0,.25,h,.58,leaf);
            box(u,h,.025,.249,.16,.51,winter?snow:season==="autumn"?0xe3a23f:0x749e45);
            for(const s of [-1,1]){
              box(u,h*.55,.3*s,.219,.22,.121,leaf);
              if(!winter&&rand()<.53)box(u,h*.76,.338*s,.115,.125,.103,x<16?0xf78c99:x<62?0xc1a0df:cream);
            }
          }
        }else if(p.type==="picket"){
          const farm=z>30;
          for(const h of [.21,.49])box(0,h,0,1,.095,.104,farm?wood:0xbfa07b);
          for(let j=0;j<(farm?1:4);j++){
            const u=farm?0:j*.25-.375;
            box(u,.334,.069,.155,.668,.132,farm?0xb47644:cream);
            box(u,.7,.069,.103,.08,.12,winter?snow:farm?0xd29458:0xffedce);
          }
        }else if(p.type==="crop_bed"){
          box(0,.108,0,1,.216,.88,0x68402b);
          for(const s of [-1,1])box(0,.17,s*.43,1,.16,.08,0xb47842);
          for(const u of [-.26,.24])for(const d of [-.19,.19]){
            box(u,.32,d,.27,.23,.26,winter?snow:z===39?0xea9031:0x548945);
            for(const s of [-1,1])box(u+s*.094,.445,d,.123,.15,.16,winter?snow:z===39?0x547e35:0x86af52);
          }
        }else if(p.type==="vine_post"){
          box(0,.94,0,.14,1.88,.16,wood);
          box(0,.23,0,.32,.46,.32,cream);
          for(const d of [-.22,.22])box(0,1.83,d,1,.126,.107,wood);
          for(let i=0;i<4;i++){
            const u=i*.25-.375;
            box(u,1.76,0,.13,.112,.77,0x99623a);
            box(u,1.95+rand()*.083,0,.25,.219,.58+rand()*.18,winter?snow:i%2?leaf:0x60944f);
            if(!winter&&i%2)box(u,2.112,.113,.132,.088,.186,0xb087ce);
            if(!winter)for(const s of [-1,1]){
              const n=2+Math.floor(rand()*5);
              for(let j=0;j<n;j++)box(u,1.94-j*.109,.37*s,.18-j*.014,.125,.13,j<3?0x935bb4:0xcaa0df);
            }
          }
        }else{
          box(0,.1,0,.62,.2,.62,0x958975);
          box(0,.45,0,.24,.61,.24,0xb8af95);
          box(0,.76,0,.53,.106,.53,0x756e5e);
          lampGlowVb.box(x+.5,.98,z+.5,.34,.34,.34,0xffdb85);
          for(let j=0;j<4;j++)box(0,1.19+j*.09,0,.7-j*.16,.107,.7-j*.16,winter?snow:0x52605c);
        }
        break;
      }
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
        vb.box(x + .9, 1.963, z + .5, 1.84, .048, .46, 0x274544);
        for(let i=0;i<9;i++){
          vb.box(x+.34+i*.14,1.18,z+.568,.137,.917,.015,i%3===0?0x935631:0xab6a3e);
          vb.box(x+.1+i*.2,2.012,z+.50,.197,.09,.576,winter?0xf3f8fe:i%2?0x336262:0x428785);
        }
        for(const u of [.25,1.55]){
          vb.box(x+u,.36,z+.49,.365,.079,.36,0xbaad95);
          for(const y of [.77,1.58])vb.box(x+u,y,z+.592,.059,.059,.04,0xe1ad58);
        }
        // 像素图钉、招贴画和短笺
        for(const [dx,dy] of [[.52,1.50],[.91,1.50],[1.3,1.48],[.73,1.06]] as const){
          vb.box(x+dx,dy,z+.625,.036,.042,.032,0xb64235);
          vb.box(x+dx-.006,dy+.008,z+.643,.012,.013,.008,0xffb98b);
        }
        for(const [u,y,rows] of [[.52,1.423,4],[.73,.986,3]] as const)
          for(let j=0;j<rows;j++)vb.box(x+u-.013*(j%2),y-j*.047,z+.62,.21-.034*(j%2),.016,.015,j?0x996345:0x5c3930);
        for(let j=0;j<5;j++){
          vb.box(x+.86+j*.023,1.314+j*.027,z+.622,.094-j*.006,.031,.017,0xdb7027);
          vb.box(x+1.30,1.254+j*.033,z+.622,.186-.033*j,.034,.017,0x32745b);
        }
        vb.box(x+.967,1.446,z+.625,.085,.04,.017,0x578444);
        vb.box(x+1.3,1.217,z+.622,.034,.053,.018,0x895131);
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
        for (const [u,h] of [[x+.4,.59],[x+1.085,.39]] as const) {
          vb.box(u,h/2,z+.46,.57,h,.57,0x603627);
          for (let j=0;j<3;j++) {
            vb.box(u,(j+.5)*h/3,z+.46,.62,h/3-.024,.62,j===1?0xb9723f:0xc88648);
          }
          for (const s of [-1,1]) for (const t of [-1,1]) {
            vb.box(u+s*.274,h/2,z+.46+t*.274,.102,h+.035,.102,0x90512c);
            vb.box(u+s*.274,h-.05,z+.46+t*.274,.108,.055,.108,0x494344);
          }
          vb.box(u,h-.08,z+.778,.19,.054,.024,0x492b1d);
        }
        vb.box(x+.4,.615,z+.46,.65,.054,.65,0xe0a862);
        const parcel=x===15 && z===20 ? new VoxelBuilder() : vb;
        parcel.box(x+.43,.814,z+.45,.53,.344,.48,0xc89462);
        parcel.box(x+.43,.814,z+.45,.055,.356,.49,0xffe4ad);
        parcel.box(x+.43,.814,z+.45,.54,.36,.052,0xffe4ad);
        parcel.box(x+.57,.83,z+.695,.144,.116,.015,0xfff1ca);
        parcel.box(x+.57,.84,z+.705,.09,.026,.012,0xb44529);
        if(parcel!==vb){
          const mesh=parcel.toMesh({castShadow:true,receiveShadow:true,roughness:.9});
          mesh.name="shop_general:delivery";
          mesh.scale.setScalar(.68);
          mesh.position.set((x+.43)*.32,.642*.32,(z+.45)*.32+.21);
          group.add(mesh);
        }
        for (let i=0;i<9;i++) {
          const u=x+.91+i%3*.174, d=z+.29+Math.floor(i/3)*.174;
          const top=.54+(i===4?.075:0);
          vb.box(u,top-.08,d,.162,.16,.16,i%3===1?0xe35427:0xbd3625);
          vb.box(u,top,d,.123,.048,.118,0xf37738);
          vb.box(u+.028,top+.046,d,.082,.046,.049,0x53813b);
        }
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
          if(x===28 && z===21){
            vb.box(31.1,.25,z+.79,.16,1.06,.16,hullDark);
            for(let i=0;i<=16;i++){
              const t=i/16;
              vb.box(x+2.27+.83*t,.49+.17*t-.16*Math.sin(Math.PI*t),z+.79,.065,.047,.047,0xe6bf7f);
            }
            for(const h of [.59,.66])vb.box(31.1,h,z+.79,.21,.052,.21,0xe6bf7f);
          }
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

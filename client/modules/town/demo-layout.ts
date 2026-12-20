// ============================================================
// 欧式石砖城镇兜底样板蓝图（当后端 /api/town 未返回时使用）
//
// 展示海湾镇多类欧式建筑（钟楼市政厅 / 图书馆 / 酒馆 / 集市百货 / 诊所 / 温室花房 /
// 水车工坊 / 错落民居）、石拱桥与欧式小品的拼装效果。
// ============================================================

import type { TownBlueprint, TownTileSpec } from "./blocks.ts";

function rectTiles(
  x0: number,
  y0: number,
  w: number,
  h: number,
  kind: TownTileSpec["kind"],
): TownTileSpec[] {
  const out: TownTileSpec[] = [];
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      out.push({ x, y, kind });
    }
  }
  return out;
}

export function createDemoTownBlueprint(): TownBlueprint {
  const W = 40;
  const H = 30;
  const tiles: TownTileSpec[] = [
    // 0. 北侧市政高地石台 + 宽石阶下接广场
    ...rectTiles(13, 1, 14, 9, "terrace"),
    ...rectTiles(18, 10, 4, 1, "stairs_stone"),

    // 1. 中心广场（浅灰石砖 + 内圈陶砖装饰）
    ...rectTiles(14, 11, 12, 8, "plaza"),
    ...rectTiles(17, 13, 6, 4, "brick"),

    // 2. 十字主干石板大道（东西向 + 南北向）
    ...rectTiles(0, 14, 14, 2, "road_stone"),
    ...rectTiles(26, 14, 14, 2, "road_stone"),
    ...rectTiles(19, 0, 2, 11, "road_stone"),
    ...rectTiles(19, 19, 2, 11, "road_stone"),

    // 3. 商业街鹅卵石小巷 & 民居前院
    ...rectTiles(5, 9, 8, 5, "cobble"),
    ...rectTiles(27, 9, 8, 5, "cobble"),
    ...rectTiles(6, 17, 7, 4, "road_cobble"),

    // 4. 穿城小水渠（x: 31..32）+ 石拱桥 + 木桥 + 水边木栈台
    ...rectTiles(31, 0, 2, 30, "water"),
    ...rectTiles(31, 14, 2, 2, "bridge_stone"),
    ...rectTiles(31, 22, 2, 2, "bridge_wood"),
    ...rectTiles(28, 20, 3, 5, "wood_deck"),

    // 5. 东侧民居连接土路
    ...rectTiles(33, 22, 6, 2, "road_dirt"),
  ];

  return {
    id: "town",
    width: W,
    height: H,
    defaultGround: "grass",
    tiles,
    exits: {
      west: { x: 0, y: 15 },
      east: { x: 39, y: 15 },
      south: { x: 20, y: 29 },
    },
    buildings: [
      // 北侧高地核心地标：钟楼市政厅（抬高坐落于 terrace 上）+ 集市百货 + 诊所
      { id: "clock_hall_1", type: "clock_hall", x: 16, y: 2, w: 7, h: 6, roof: "slate", elevation: 1 },
      { id: "market_1", type: "market", x: 6, y: 4, w: 7, h: 5, roof: "blue", accent: "ochre" },
      { id: "clinic_1", type: "clinic", x: 24, y: 4, w: 6, h: 5, roof: "blue", facing: "west" },

      // 西南酒馆（朝东面向广场）+ 错落民居
      { id: "tavern_1", type: "tavern", x: 5, y: 19, w: 6, h: 5, roof: "red", facing: "east" },
      { id: "house_west_2", type: "town_house", x: 12, y: 21, w: 5, h: 4, roof: "green", variant: "gable" },

      // 河东水车磨坊 + 温室花房
      { id: "mill_forge_1", type: "mill_forge", x: 33, y: 17, w: 5, h: 4, roof: "slate" },
      { id: "greenhouse_1", type: "greenhouse", x: 34, y: 7, w: 5, h: 4, roof: "green" },
    ],
    props: [
      // 镇口欧式石砌拱门（跨在西/东/南主路入口上）
      { type: "arch_gate", x: 1, y: 14.5, rot: 1 },
      { type: "arch_gate", x: 38, y: 14.5, rot: 1 },
      { type: "arch_gate", x: 19.5, y: 28, rot: 0 },

      // 庭院矮石围墙
      { type: "stone_wall", x: 13.5, y: 9.2, rot: 0 },
      { type: "stone_wall", x: 24.5, y: 9.2, rot: 0 },

      // 广场中心喷泉
      { type: "fountain", x: 18.5, y: 13.5 },

      // 广场市集摊位与公告栏
      { type: "stall", x: 14.5, y: 11.4, variant: "red" },
      { type: "stall", x: 23.2, y: 11.4, variant: "green" },
      { type: "notice_board", x: 14.2, y: 9.2 },

      // 露天餐桌、花圃、木箱与铁砧
      { type: "outdoor_table", x: 7.2, y: 24.4, variant: "red" },
      { type: "flower_bed", x: 22.8, y: 18.0 },
      { type: "crates", x: 11.6, y: 9.4 },
      { type: "anvil", x: 34.0, y: 21.2 },

      // 广场长椅
      { type: "bench", x: 15.2, y: 17.6 },
      { type: "bench", x: 28.6, y: 20.6 },

      // 铁艺路灯（入夜亮暖光）
      { type: "lamp", x: 13.5, y: 13.0 },
      { type: "lamp", x: 25.5, y: 13.0 },
      { type: "lamp", x: 13.5, y: 16.5 },
      { type: "lamp", x: 25.5, y: 16.5 },
      { type: "lamp", x: 7.5, y: 13.0 },
      { type: "lamp", x: 30.0, y: 13.0 },
      { type: "lamp", x: 18.0, y: 22.0 },

      // 行道树花坛
      { type: "tree_planter", x: 14.2, y: 15.8 },
      { type: "tree_planter", x: 24.0, y: 15.8 },

      // 西侧“通往农场”路标
      { type: "signpost", x: 2.2, y: 13.0 },
    ],
  };
}

/** 海滩区兜底蓝图（68×26，当后端 /api/map/beach 未就绪时使用） */
export function createDemoBeachBlueprint(): TownBlueprint {
  const W = 68;
  const H = 26;
  const tiles: TownTileSpec[] = [
    ...rectTiles(0, 0, W, 14, "sand"),
    ...rectTiles(0, 14, W, 4, "shallow_water"),
    ...rectTiles(0, 18, W, 8, "deep_water"),
    // 西北与东北双北口入海木栈道/土路
    ...rectTiles(14, 0, 3, 6, "road_dirt"),
    ...rectTiles(50, 0, 3, 6, "road_dirt"),
    // 中央与东侧钓鱼木码头
    ...rectTiles(24, 11, 4, 10, "pier_wood"),
    ...rectTiles(48, 12, 3, 8, "pier_wood"),
  ];
  return {
    id: "beach",
    width: W,
    height: H,
    defaultGround: "sand",
    tiles,
    exits: { north: { x: 15, y: 0 } },
    buildings: [
      { id: "beach_lighthouse", type: "lighthouse", x: 5, y: 4, w: 5, h: 5 },
      { id: "beach_fish_hut", type: "fish_hut", x: 34, y: 5, w: 6, h: 4, roof: "blue" },
    ],
    props: [
      { type: "rock", x: 3, y: 12 },
      { type: "rock", x: 60, y: 11 },
      { type: "boat", x: 29, y: 14, rot: 0 },
      { type: "boat", x: 44, y: 14, rot: 0 },
      { type: "shell", x: 19, y: 10 },
      { type: "shell", x: 41, y: 11 },
      { type: "shell", x: 55, y: 9 },
      { type: "lamp", x: 23.5, y: 11.5 },
      { type: "lamp", x: 27.5, y: 19.5 },
    ],
  };
}

/** 湖区兜底蓝图（44×36，当后端 /api/map/lake 未就绪时使用） */
export function createDemoLakeBlueprint(): TownBlueprint {
  const W = 44;
  const H = 36;
  const tiles: TownTileSpec[] = [
    ...rectTiles(0, 0, W, H, "forest_floor"),
    ...rectTiles(10, 8, 22, 18, "shallow_water"),
    ...rectTiles(13, 11, 16, 12, "deep_water"),
    // 东口通往农场的土路 + 湖畔钓鱼码头
    ...rectTiles(32, 16, 12, 3, "road_dirt"),
    ...rectTiles(28, 16, 5, 3, "pier_wood"),
  ];
  return {
    id: "lake",
    width: W,
    height: H,
    defaultGround: "forest_floor",
    tiles,
    exits: { east: { x: 43, y: 17 } },
    buildings: [
      { id: "lake_fish_hut", type: "fish_hut", x: 33, y: 10, w: 6, h: 4, roof: "green" },
    ],
    props: [
      { type: "rock", x: 9, y: 12 },
      { type: "rock", x: 26, y: 25 },
      { type: "boat", x: 28, y: 20, rot: 1 },
      { type: "reeds", x: 10, y: 24 },
      { type: "reeds", x: 12, y: 25 },
      { type: "reeds", x: 30, y: 9 },
      { type: "bench", x: 34, y: 20 },
      { type: "lamp", x: 32.5, y: 15.5 },
    ],
  };
}

/** 森林区兜底蓝图（52×44，当后端 /api/map/forest 未就绪时使用） */
export function createDemoForestBlueprint(): TownBlueprint {
  const W = 52;
  const H = 44;
  const tiles: TownTileSpec[] = [
    ...rectTiles(0, 0, W, H, "forest_floor"),
    // 西口进入森林的蜿蜒林间泥土小径
    ...rectTiles(0, 20, 22, 3, "road_dirt"),
    ...rectTiles(20, 14, 3, 18, "road_dirt"),
    ...rectTiles(22, 14, 16, 3, "road_dirt"),
    // 林中清澈小溪
    ...rectTiles(34, 24, 10, 8, "shallow_water"),
    ...rectTiles(36, 26, 6, 4, "deep_water"),
  ];
  return {
    id: "forest",
    width: W,
    height: H,
    defaultGround: "forest_floor",
    tiles,
    exits: { west: { x: 0, y: 21 } },
    buildings: [
      { id: "forest_cabin_1", type: "forest_cabin", x: 24, y: 8, w: 6, h: 5, roof: "green" },
    ],
    props: [
      { type: "campfire", x: 25.5, y: 18.5 },
      { type: "stump_log", x: 14, y: 16 },
      { type: "stump_log", x: 30, y: 20 },
      { type: "berry_bush", x: 12, y: 25, variant: "red" },
      { type: "berry_bush", x: 16, y: 26, variant: "blue" },
      { type: "berry_bush", x: 28, y: 28, variant: "red" },
      { type: "wild_tree", x: 8, y: 10, variant: "pine" },
      { type: "wild_tree", x: 15, y: 8, variant: "broadleaf" },
      { type: "wild_tree", x: 38, y: 10, variant: "pine" },
      { type: "wild_tree", x: 10, y: 32, variant: "broadleaf" },
      { type: "wild_tree", x: 42, y: 34, variant: "pine" },
      { type: "reeds", x: 34, y: 31 },
    ],
  };
}

/** 山区兜底蓝图（48×36，当后端 /api/map/mountain 未就绪时使用） */
export function createDemoMountainBlueprint(): TownBlueprint {
  const W = 48;
  const H = 36;
  const tiles: TownTileSpec[] = [
    ...rectTiles(0, 0, W, H, "rock_floor"),
    // 北侧粗犷矿山高地石台 + 石阶
    ...rectTiles(10, 2, 28, 10, "cliff_ledge"),
    ...rectTiles(22, 12, 4, 2, "stairs_stone"),
    // 南口通往农场/城镇的山石主径
    ...rectTiles(22, 14, 4, 22, "road_stone"),
    ...rectTiles(12, 20, 24, 3, "road_stone"),
  ];
  return {
    id: "mountain",
    width: W,
    height: H,
    defaultGround: "rock_floor",
    tiles,
    exits: { south: { x: 24, y: 35 } },
    buildings: [
      { id: "mountain_mine_1", type: "mine_entrance", x: 20, y: 4, w: 8, h: 6, elevation: 1 },
      { id: "mountain_forge_1", type: "mill_forge", x: 32, y: 14, w: 6, h: 5, roof: "slate" },
    ],
    props: [
      { type: "ore_node", x: 13, y: 15, variant: "copper" },
      { type: "ore_node", x: 16, y: 16, variant: "iron" },
      { type: "ore_node", x: 34, y: 24, variant: "crystal" },
      { type: "ore_node", x: 10, y: 26, variant: "copper" },
      { type: "rock", x: 8, y: 18 },
      { type: "rock", x: 38, y: 18 },
      { type: "campfire", x: 18, y: 24 },
      { type: "anvil", x: 30, y: 19 },
      { type: "wild_tree", x: 6, y: 8, variant: "pine" },
      { type: "wild_tree", x: 40, y: 8, variant: "pine" },
      { type: "lamp", x: 21.5, y: 15 },
      { type: "lamp", x: 26.5, y: 15 },
    ],
  };
}

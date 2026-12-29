/** 欧式石砖小镇蓝图（72×54，五片区 + 北高地石台 + S形河湾 + 多朝向围合）。x 向东、y 向南。 */
export type GroundBlockType =
  | "grass"
  | "plaza"
  | "cobble"
  | "brick"
  | "wood_deck"
  | "water"
  | "terrace";
export type RoadBlockType =
  | "road_stone"
  | "road_dirt"
  | "road_cobble"
  | "bridge_wood"
  | "bridge_stone"
  | "stairs_stone";
export type RoofTheme = "red" | "blue" | "green" | "ochre" | "slate";
export type TownBuildingType =
  | "clock_hall"
  | "library"
  | "tavern"
  | "market"
  | "bakery"
  | "clinic"
  | "greenhouse"
  | "mill_forge"
  | "town_house"
  | "town_shop";
export type TownPropType =
  | "hedgerow" | "picket" | "vine_post" | "crop_bed" | "garden_lantern"
  | "fountain"
  | "stall"
  | "bench"
  | "lamp"
  | "tree_planter"
  | "signpost"
  | "notice_board"
  | "outdoor_table"
  | "flower_bed"
  | "crates"
  | "anvil"
  | "stone_wall"
  | "arch_gate";

type Point = { x: number; y: number };
type Footprint = Point & { w: number; h: number };
type Facing = "north" | "south" | "east" | "west";

export interface TownTileSpec extends Point {
  kind: GroundBlockType | RoadBlockType;
}

export interface TownBuildingSpec extends Footprint {
  id: string;
  name?: string;
  aliases?: readonly string[];
  /** 前端按 type 选择建筑模型；variant 用于同类型子款。 */
  type: TownBuildingType;
  variant?: "cottage" | "gable" | "balcony" | "timber";
  facing: Facing;
  roof: RoofTheme;
  accent?: RoofTheme;
  /** 台地高程（1 = 坐落于北侧市政高地 terrace 上） */
  elevation?: number;
}

export interface TownPropSpec extends Point {
  id?: string;
  type: TownPropType;
  rot?: number;
  variant?: RoofTheme;
}

export interface TownBridgeSpec extends Footprint {
  id: string;
  variant: "stone_arch";
}

export interface TownBlueprint {
  width: number;
  height: number;
  defaultGround: GroundBlockType;
  entrance: Point;
  exits: { west: Point; east: Point; south: Point };
  tiles: TownTileSpec[];
  buildings: TownBuildingSpec[];
  props: TownPropSpec[];
  bridges: TownBridgeSpec[];
}

export type ServiceKind = "seeds" | "flower" | "heal" | "tools" | "build" | "social";

export interface TownPlace {
  id: string;
  name: string;
  kind: ServiceKind;
  aliases?: readonly string[];
  /** 正门外的世界坐标（支持 south / east / west 多朝向）。 */
  door: Point;
  facing: Facing;
}

export const TOWN_W = 72;
export const TOWN_H = 54;
export const TOWN_ENTRANCE = { x: 0, y: 25 };
const EXITS = { west: TOWN_ENTRANCE, east: { x: 71, y: 25 }, south: { x: 34, y: 53 } };
/** 北侧市政高地石台 */
export const TERRACE = { x: 21, y: 4, w: 20, h: 12 };
/** 中心钟楼喷泉广场 */
export const PLAZA = { x: 22, y: 17, w: 18, h: 15 };
export const TOWN_CENTER = { x: 31, y: 25 };

/**
 * 五片区错落建筑排布（总计 13 栋，建筑之间保留 4+ 格院落与路网，消除东挤西空）：
 * ① 北高地石台：钟楼市政厅、图书馆
 * ② 中央广场与西商业街：麦金百货、红砖酒馆
 * ③ 西南花苑与林荫民居：语花、两栋民居
 * ④ 河畔与东岸工坊：温蒂诊所、瓦特工坊、白石铁艺、木木木匠铺
 * ⑤ 东北坡静谧民居：2 栋错落欧式民居（阳台/小屋变体）
 */
const BUILDINGS: readonly TownBuildingSpec[] = [
  // ① 北高地石台（elevation: 1，坐落在 terrace 上）
  { id: "town_hall", type: "clock_hall", x: 23, y: 6, w: 9, h: 7, roof: "slate", facing: "south", elevation: 1 },
  { id: "library", type: "library", x: 34, y: 8, w: 6, h: 5, roof: "blue", facing: "south", elevation: 1 },

  // ② 西商业街与中心广场围合
  { id: "shop_general", type: "market", x: 6, y: 15, w: 8, h: 6, roof: "blue", accent: "ochre", facing: "south" },
  { id: "shop_tavern", type: "tavern", x: 11, y: 28, w: 6, h: 7, roof: "red", accent: "ochre", facing: "east" },

  // ③ 西南花苑与林荫住宅区（填补原西南大片裸草）
  { id: "shop_flower", type: "greenhouse", x: 7, y: 40, w: 8, h: 6, roof: "green", accent: "green", facing: "south" },
  { id: "house_west_1", type: "town_house", variant: "gable", x: 5, y: 5, w: 6, h: 5, roof: "slate", facing: "south" },
  { id: "house_west_2", type: "town_house", variant: "cottage", x: 22, y: 39, w: 6, h: 5, roof: "red", facing: "south" },

  // ④ 河畔诊所、水车磨坊与东岸工匠区
  { id: "shop_clinic", type: "clinic", x: 53, y: 5, w: 6, h: 5, roof: "blue", facing: "south" },
  // 水车在模型东侧，磨坊贴西岸内弯，水车轮直接探入河水
  { id: "watermill", type: "mill_forge", x: 38, y: 34, w: 7, h: 6, roof: "slate", facing: "south" },
  { id: "shop_blacksmith", type: "mill_forge", x: 54, y: 40, w: 7, h: 6, roof: "slate", accent: "slate", facing: "south" },
  { id: "shop_carpenter", type: "mill_forge", variant: "timber", x: 63, y: 29, w: 6, h: 6, roof: "ochre", accent: "red", facing: "west" },

  // ⑤ 东北坡静谧民居区
  { id: "house_east_1", type: "town_house", variant: "balcony", x: 53, y: 16, w: 6, h: 6, roof: "blue", facing: "west" },
  { id: "house_east_2", type: "town_house", variant: "cottage", x: 63, y: 11, w: 6, h: 5, roof: "red", facing: "west" },
];

const BUILDING_NAMES: Readonly<Record<string, { name: string; aliases: readonly string[] }>> = {
  shop_general: { name: "麦金百货", aliases: ["杂货店", "杂货铺", "面包房", "杂货面包房", "麦金", "shop_bakery"] },
  shop_tavern: { name: "红砖酒馆", aliases: ["酒馆"] },
  shop_flower: { name: "语花", aliases: ["花店", "温室", "温室花房", "花圃"] },
  shop_clinic: { name: "温蒂诊所", aliases: ["诊所", "草药屋", "医院"] },
  shop_blacksmith: { name: "白石铁艺", aliases: ["铁匠铺", "铁匠"] },
  watermill: { name: "瓦特工坊", aliases: ["水车磨坊", "磨坊", "工程工坊"] },
  shop_carpenter: { name: "木木木匠铺", aliases: ["木匠铺", "木匠"] },
  library: { name: "图书馆", aliases: ["石砖图书馆"] },
  town_hall: { name: "钟楼市政厅", aliases: ["市政厅", "镇政厅"] },
};

/** offset 为正门沿立面方向的中心比例 */
const SERVICES = {
  shop_general: { kind: "seeds", offset: 0.35 },
  shop_tavern: { kind: "social", offset: 0.5 },
  shop_blacksmith: { kind: "tools", offset: 0.42 },
  shop_carpenter: { kind: "build", offset: 0.5 },
  shop_flower: { kind: "flower", offset: 0.5 },
  shop_clinic: { kind: "heal", offset: 0.5 },
} satisfies Record<string, { kind: ServiceKind; offset: number }>;

const BRIDGES: readonly TownBridgeSpec[] = [
  { id: "main_bridge", variant: "stone_arch", x: 43, y: 25, w: 4, h: 2 },
  { id: "mill_bridge", variant: "stone_arch", x: 47, y: 42, w: 4, h: 2 },
];

/** S 形弯曲河道西岸折线（宽度 4 格） */
const RIVER_BENDS: readonly Point[] = [
  { x: 47, y: 0 },
  { x: 46, y: 10 },
  { x: 43, y: 21 },
  { x: 43, y: 28 },
  { x: 45, y: 34 },
  { x: 45, y: 38 },
  { x: 47, y: 41 },
  { x: 47, y: 45 },
  { x: 46, y: TOWN_H - 1 },
];
const RIVER_W = 4;

function riverX(y: number): number {
  const next = RIVER_BENDS.findIndex((p) => p.y > y);
  if (next < 0) return RIVER_BENDS.at(-1)!.x;
  const a = RIVER_BENDS[next - 1]!;
  const b = RIVER_BENDS[next]!;
  return Math.round(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
}

function townProps(): TownPropSpec[] {
  const yards: TownPropSpec[] = [];
  // 每个构件占一格；断开的篱笆段留作出入口。
  function row(type: TownPropType,x:number,y:number,count=1,rot=0){
    for(let i=0;i<count;i++)yards.push({type,x:x+(rot?0:i),y:y+(rot?i:0),rot});
  }
  row("hedgerow",5,3,5);
  row("hedgerow",12,3,3);
  row("picket",14,4,5,1);
  row("hedgerow",13,9,2);
  row("hedgerow",11,5,2,1);
  row("garden_lantern",11,9);
  row("picket",19,38,5);
  row("picket",26,38,2);
  row("picket",19,39,5,1);
  row("crop_bed",20,39,2);
  row("crop_bed",20,41,2);
  row("hedgerow",53,14,4);
  row("hedgerow",59,15,3,1);
  row("vine_post",53,23,3);
  row("hedgerow",58,23,2);
  row("vine_post",59,22);
  row("picket",64,9,5);
  row("hedgerow",69,9,4,1);
  row("hedgerow",69,15,4,1);
  row("hedgerow",66,18,3);
  row("garden_lantern",64,17);
  return [
    ...yards,
    // 镇口三座欧式石砌拱门（跨在主路入口上，不挡通行）
    { id: "gate_west", type: "arch_gate", x: 1, y: 25, rot: 1 },
    { id: "gate_east", type: "arch_gate", x: 69, y: 25, rot: 1 },
    { id: "gate_south", type: "arch_gate", x: 34, y: 51, rot: 0 },

    // 中心广场核心景观
    { id: "plaza_fountain", type: "fountain", x: 28, y: 21 },
    { id: "plaza_notice_board", type: "notice_board", x: 34, y: 20 },
    { id: "library_bookstall", type: "stall", x: 37, y: 20, variant: "blue" },
    { type: "bench", x: 25, y: 21 },
    { type: "bench", x: 35, y: 29 },
    { type: "flower_bed", x: 23, y: 29 },
    { type: "flower_bed", x: 37, y: 29 },
    { type: "tree_planter", x: 23, y: 18 },
    { type: "tree_planter", x: 38, y: 18 },

    // 西商业街 & 酒馆东向露天啤酒花座
    { type: "stall", x: 6, y: 28, variant: "blue" },
    { type: "crates", x: 15, y: 20 },
    { type: "outdoor_table", x: 19, y: 29, variant: "red" },
    { type: "outdoor_table", x: 19, y: 33, variant: "ochre" },

    // 西南花苑与小院围墙
    { type: "flower_bed", x: 4, y: 42 },
    { type: "flower_bed", x: 16, y: 42 },
    { type: "tree_planter", x: 16, y: 39 },
    { type: "bench", x: 16, y: 46 },
    { type: "stone_wall", x: 20, y: 45, rot: 0 },
    { type: "stone_wall", x: 28, y: 45, rot: 0 },
    { type: "flower_bed", x: 29, y: 41 },

    // 临河诊所木露台 & 东岸工坊道具
    { type: "outdoor_table", x: 49, y: 17, variant: "ochre" },
    { type: "outdoor_table", x: 49, y: 21, variant: "blue" },
    { type: "flower_bed", x: 60, y: 21 },
    { type: "anvil", x: 62, y: 43 },
    { type: "crates", x: 60, y: 35 },
    { type: "bench", x: 52, y: 31 },
    { type: "tree_planter", x: 59, y: 13 },
    { type: "stone_wall", x: 51, y: 11, rot: 0 },
    { type: "flower_bed", x: 60, y: 8 },
    { type: "signpost", x: 3, y: 23 },

    // 沿街铁艺路灯
    ...[
      [5, 24],
      [15, 24],
      [22, 24],
      [27, 15],
      [34, 15],
      [41, 24],
      [48, 24],
      [60, 24],
      [67, 24],
      [32, 36],
      [36, 42],
      [45, 41],
      [52, 41],
      [32, 48],
    ].map(([x, y]) => ({ type: "lamp" as const, x: x!, y: y! })),
  ];
}

export function buildTownBlueprint(): TownBlueprint {
  const tiles = new Map<number, TownTileSpec>();
  function paint(x: number, y: number, w: number, h: number, kind: TownTileSpec["kind"]) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        if (col < 0 || col >= TOWN_W || row < 0 || row >= TOWN_H) continue;
        tiles.set(row * TOWN_W + col, { x: col, y: row, kind });
      }
    }
  }

  // 1. ① 北侧市政高地石台 + 宽石阶下接中心广场
  paint(TERRACE.x, TERRACE.y, TERRACE.w, TERRACE.h, "terrace");
  paint(28, 16, 6, 1, "stairs_stone");

  // 2. ② 中心喷泉广场 + 东西主干石板大道
  paint(PLAZA.x, PLAZA.y, PLAZA.w, PLAZA.h, "plaza");
  paint(27, 20, 6, 5, "brick");
  paint(0, 25, 43, 2, "road_stone");
  paint(47, 25, TOWN_W - 47, 2, "road_stone");

  // 3. 西商业街、酒馆东向露天砖庭、西北民居巷
  paint(5, 21, 10, 4, "cobble");
  paint(5, 10, 8, 2, "road_cobble");
  paint(4, 10, 2, 15, "road_cobble");
  paint(17, 27, 5, 8, "brick"); // 酒馆东侧露天啤酒花庭院，紧接广场

  // 4. ③ 西南花苑与林荫小径（串起温室花房、西南民居与南海岸道）
  paint(8, 27, 2, 12, "road_dirt");
  paint(6, 46, 14, 2, "road_dirt");
  paint(15, 36, 4, 11, "road_dirt");
  paint(17, 35, 6, 2, "road_dirt");
  paint(19, 44, 15, 2, "road_cobble");

  // 5. 广场南海岸大道（直通海滩南口）+ 水车磨坊南院
  paint(33, 32, 3, TOWN_H - 32, "road_cobble");
  paint(36, 40, 11, 4, "cobble");
  paint(44, 40, 3, 1, "wood_deck"); // 磨坊河畔木栈台

  // 6. ④ 诊所木露台 + 工匠区石板路
  paint(48, 16, 5, 9, "wood_deck");
  paint(51, 27, 2, 21, "road_cobble"); // 东岸南北主道，串起北桥、南桥与铁匠铺南庭
  paint(51, 37, 12, 2, "road_cobble"); // 工坊横巷（位于铁匠铺北侧，连接木匠工坊）
  paint(53, 46, 11, 2, "cobble"); // 铁匠铺正门庭院
  paint(60, 27, 3, 12, "road_cobble"); // 通向朝西木匠工坊正门

  // 7. ⑤ 东北坡住宅石板巷
  paint(51, 10, 11, 2, "road_cobble");
  paint(60, 11, 3, 14, "road_cobble"); // 朝西 house_east_2 正门外巷道
  paint(51, 10, 2, 7, "road_cobble");

  // 8. 切出 S 形河道 + 架设两座 2 格宽石拱桥
  for (let y = 0; y < TOWN_H; y++) paint(riverX(y), y, RIVER_W, 1, "water");
  for (const { x, y, w, h } of BRIDGES) paint(x, y, w, h, "bridge_stone");

  return {
    width: TOWN_W,
    height: TOWN_H,
    defaultGround: "grass",
    entrance: { ...TOWN_ENTRANCE },
    exits: { west: { ...EXITS.west }, east: { ...EXITS.east }, south: { ...EXITS.south } },
    tiles: [...tiles.values()].sort((a, b) => a.y - b.y || a.x - b.x),
    buildings: BUILDINGS.map((b) => ({ ...b, ...BUILDING_NAMES[b.id] })),
    props: townProps(),
    bridges: BRIDGES.map((bridge) => ({ ...bridge })),
  };
}

/** 按建筑朝向计算正门外落脚点 */
export function buildingDoorPoint(b: Pick<TownBuildingSpec, "x" | "y" | "w" | "h" | "facing">, offset = 0.5): Point {
  if (b.facing === "east") return { x: b.x + b.w, y: b.y + b.h * offset };
  if (b.facing === "west") return { x: b.x - 1, y: b.y + b.h * offset };
  return { x: b.x + b.w * offset, y: b.y + b.h };
}

export function townPlaces(): TownPlace[] {
  return Object.entries(SERVICES).map(([id, { offset, ...service }]) => {
    const b = BUILDINGS.find((building) => building.id === id)!;
    return { id, ...BUILDING_NAMES[id]!, ...service, facing: b.facing, door: buildingDoorPoint(b, offset) };
  });
}

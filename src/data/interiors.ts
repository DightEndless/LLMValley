import { interiorVisualBlockedCells, interiorDoorwayCells } from "../../client/shared/interior-geometry.ts";
import type { InteriorMapId, MapId, Position, Facing } from "../types.ts";
import { FARM_HOUSE_DOOR } from "./farm-map.ts";
import { buildTownBlueprint, buildingDoorPoint, townPlaces } from "./town.ts";
import { FOREST } from "./uplands.ts";
import { BEACH } from "./waterfront.ts";

export type { InteriorMapId } from "../types.ts";
export type InteriorFurnitureType =
  | "counter" | "table" | "chair" | "bed" | "bookshelf" | "stove"
  | "anvil" | "workbench" | "planter" | "clinic_bed" | "crate" | "rug"
  | "tv_wall" | "fireplace" | "desk" | "barrel" | "partition" | "washstand" | "tea_stove"
  | "toilet" | "shower" | "wardrobe" | "sofa" | "potted_plant";

type Area = { x: number; y: number; w: number; h: number };
type Point = Pick<Position, "x" | "y">;
export interface SemanticSpot extends Point { id: string; zone: string; facing: Facing; fixtureId: string }
type Parent = "farm" | "town" | "beach" | "forest";
type Furniture = Point & { id: string; type: InteriorFurnitureType; w: number; h: number; blocking?: boolean };

export interface InteriorDoor {
  x: number;
  y: number;
  targetMap: InteriorMapId;
  targetPoint: Point;
}

export interface InteriorAccessGate {
  npcId: string;
  minFriendship: number;
  title: string;
}

export interface InteriorBlueprint {
  expanded?: InteriorBlueprint;
  id: InteriorMapId;
  name: string;
  parentMap: Parent;
  parentInterior?: InteriorMapId;
  buildingId: string;
  theme: "farmhouse" | "market" | "tavern" | "greenhouse" | "clinic" | "library" | "hall" | "workshop" | "home" | "cabin";
  privateArea?: Area;
  livingArea?: Area;
  width: number;
  height: number;
  door: Point;
  outsideDoor: Point & { map: Parent | InteriorMapId };
  innerDoors?: readonly InteriorDoor[];
  accessGate?: InteriorAccessGate;
  floor: "wood" | "stone" | "tile" | "planks";
  wallColor: string;
  furniture: readonly Furniture[];
  spots: Readonly<Record<string, Point> & { guest: Point }>;
  semanticSpots: Readonly<Record<string, readonly SemanticSpot[]>>;
}

const town = buildTownBlueprint();
const serviceDoors = new Map(townPlaces().map((p) => [p.id, p.door]));
const exteriorBuildings = { town: town.buildings, beach: BEACH.buildings, forest: FOREST.buildings };
const point = (x: number, y: number): Point => ({ x, y });
type Fixture = [InteriorFurnitureType, x: number, y: number, w: number, h: number];
type Room = Pick<InteriorBlueprint, "name" | "theme" | "floor" | "wallColor" | "parentInterior" | "innerDoors" | "accessGate"> & {
  door?: Point; privateArea?: Area; livingArea?: Area;
  size: [number, number]; fixtures: Fixture[]; stations: [number, number][]; guest?: [number, number];
  outsideDoor?: Point & { map: Parent | InteriorMapId };
};

function room(id: InteriorMapId, parentMap: Parent, buildingId: string, layout: Room): InteriorBlueprint {
  const { name, theme, floor, wallColor, size: [width, height], fixtures, stations, guest,
    parentInterior, innerDoors, accessGate, outsideDoor } = layout;
  const door = layout.door ?? point(id === "house" ? 8 : Math.floor(width / 2), height - 1);
  const resolvedOutside: Point & { map: Parent | InteriorMapId } = outsideDoor ?? (() => {
    const outside = parentMap === "farm" ? FARM_HOUSE_DOOR
      : (parentMap === "town" ? serviceDoors.get(buildingId) : undefined) ??
        buildingDoorPoint(exteriorBuildings[parentMap].find((b) => b.id === buildingId)!);
    return { map: parentMap, x: Math.round(outside.x), y: Math.round(outside.y) };
  })();
  const prefix = theme === "home" || theme === "cabin" || theme === "farmhouse" ? "home" : "work";
  const result = {
    id, name, parentMap, ...(parentInterior ? { parentInterior } : {}), buildingId, theme, width, height, door,
    outsideDoor: resolvedOutside,
    ...(layout.privateArea ? { privateArea: layout.privateArea, livingArea: layout.livingArea ?? layout.privateArea } : {}),
    ...(innerDoors ? { innerDoors } : {}),
    ...(accessGate ? { accessGate } : {}),
    floor, wallColor,
    furniture: fixtures.map(([type, x, y, w, h], i) => ({
      id: `${type}_${i + 1}`, type, x, y, w, h, ...(type === "rug" ? { blocking: false } : {}),
    })),
    spots: {
      guest: point(...(guest ?? [door.x, Math.min(height - 3, 6)])),
      ...Object.fromEntries(stations.map(([x, y], i) => [`${prefix}_${i + 1}`, point(x, y)])),
    },
  };
  return { ...result, semanticSpots: buildSemanticSpots(result) };
}

export const GREAT_HOUSE = room("house","farm","house",{
  name:"农舍",theme:"farmhouse",floor:"wood",wallColor:"#ecd4ad",size:[26,18],door:point(10,17),guest:[10,7],
  fixtures:[
    ["tea_stove",1,1,1,1],["counter",2,1,3,1],["tv_wall",6,1,3,1],["sofa",6,4,3,1],
    ["table",2,6,3,2],["chair",1,6,1,1],["chair",1,7,1,1],["chair",5,6,1,1],["chair",5,7,1,1],
    ["rug",6,6,4,3],["wardrobe",13,1,2,1],["potted_plant",15,1,1,1],
    ["fireplace",10,1,2,1],["sofa",11,5,3,1],["rug",10,3,5,2],["potted_plant",15,5,1,1],
    ["partition",17,1,1,3],["partition",17,5,1,3],["partition",17,9,1,6],["partition",17,16,1,2],
    ["partition",18,11,7,1],
    ["bed",19,1,2,2],["bed",22,1,2,2],["crate",21,1,1,1],
    ["rug",18,3,7,4],["potted_plant",18,1,1,1],["potted_plant",24,1,1,1],
    ["bookshelf",18,7,2,1],["sofa",20,8,3,1],["desk",23,7,2,1],["chair",24,8,1,1],
    ["washstand",18,12,1,1],["toilet",20,12,1,1],["shower",24,12,1,1],["counter",21,13,3,2],
    ["rug",18,15,3,2],["potted_plant",24,16,1,1],
    ["partition",1,9,7,1],["partition",12,9,5,1],
    ["bookshelf",1,10,6,1],["bookshelf",12,10,5,1],["table",8,12,2,2],
    ["rug",4,11,10,5],["sofa",2,14,3,1],["potted_plant",1,14,1,1],["potted_plant",15,14,1,1],
    ["desk",13,14,2,1],["chair",14,15,1,1],["bookshelf",1,16,3,1],
  ], stations:[[7,7],[10,4],[4,5],[19,3],[22,3],[10,13]]
});

export const INTERIORS: Readonly<Record<InteriorMapId, InteriorBlueprint>> = {
  // ============================================================
  // 1. 主角农舍（16×12：左上厨餐 + 中央壁炉沙发客厅 + 右上主卧 + 右下独立卫生间）
  // ============================================================
  house: {expanded:GREAT_HOUSE,...room("house", "farm", "house", {
    name: "农舍", theme: "farmhouse", floor: "wood", wallColor: "#e6cfa8", size: [16, 12], door: point(10, 11), guest: [10, 7],
    fixtures: [
      // 右上主卧隔断（门洞 x=10,y=5）
      ["partition", 9, 1, 1, 4], ["partition", 11, 5, 4, 1],
      // 右下独立卫生间（门洞 x=11,y=8）
      ["partition", 11, 6, 1, 2], ["partition", 11, 9, 1, 2],
      // 左上厨餐区
      ["tea_stove", 1, 1, 1, 1], ["counter", 2, 1, 3, 1],
      ["table", 2, 6, 3, 2], ["chair", 1, 6, 1, 1], ["chair", 1, 7, 1, 1], ["chair", 5, 6, 1, 1], ["chair", 5, 7, 1, 1],
      // 北墙电视柜，沙发北侧留一排可达的落座点
      ["tv_wall", 6, 1, 3, 1], ["sofa", 6, 4, 3, 1], ["rug", 6, 6, 4, 3],
      ["bookshelf", 1, 10, 3, 1], ["potted_plant", 1, 9, 1, 1], ["potted_plant", 4, 10, 1, 1],
      // 右上主卧（双人床靠北墙 + 衣柜）
      ["bed", 10, 1, 2, 2], ["wardrobe", 13, 1, 2, 1],
      // 右下独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴，南侧留空通道）
      ["washstand", 12, 6, 1, 1], ["toilet", 13, 6, 1, 1], ["shower", 14, 6, 1, 1],
    ],
    stations: [[7, 7], [10, 4], [4, 5]],
  })},

  // ============================================================
  // 2. 麦金百货（1F 营业厅与烘焙后厨 + 内门通往麦金家二楼）
  // ============================================================
  in_shop_general: room("in_shop_general", "town", "shop_general", {
    name: "麦金百货", theme: "market", floor: "wood", wallColor: "#e6cfa7", size: [16, 11], door: point(7, 10), guest: [7, 7],
    innerDoors: [{ x: 10, y: 0, targetMap: "in_shop_general_home", targetPoint: { x: 8, y: 10 } }],
    fixtures: [
      // 右侧独立烘焙后厨（门洞 x=12,y=6）
      ["partition", 11, 1, 1, 5], ["partition", 13, 6, 2, 1],
      // 营业区货架、收银柜台、面包展示台与仓储
      ["bookshelf", 2, 1, 7, 1], ["counter", 5, 3, 5, 1],
      ["bookshelf", 1, 2, 1, 2],
      ["table", 1, 5, 3, 2], ["crate", 1, 8, 2, 2], ["barrel", 4, 8, 1, 2],
      ["potted_plant", 1, 1, 1, 1], ["potted_plant", 9, 9, 1, 1],
      ["rug", 5, 5, 5, 3],
      // 烘焙后厨（烤炉、揉面台、后厨洗手台、原料桶箱）
      ["stove", 12, 1, 2, 1], ["washstand", 14, 1, 1, 1],
      ["table", 12, 3, 2, 2],
      ["barrel", 14, 7, 1, 2], ["crate", 12, 8, 2, 2],
    ],
    stations: [[7, 2], [4, 5], [12, 5], [10, 9], [2, 7]],
  }),
  in_shop_general_home: room("in_shop_general_home", "town", "shop_general_home", {
    name: "麦金家二楼", theme: "home", floor: "wood", wallColor: "#ebd7b7", size: [16, 11], door: point(8, 10), guest: [8, 7],
    parentInterior: "in_shop_general",
    outsideDoor: { map: "in_shop_general", x: 10, y: 0 },
    fixtures: [
      // 左上夫妻主卧（门洞 x=4,y=5）
      ["partition", 5, 1, 1, 4], ["partition", 1, 5, 3, 1],
      // 右上托比儿童房（门洞 x=12,y=5）
      ["partition", 11, 1, 1, 4], ["partition", 13, 5, 2, 1],
      // 右下独立卫生间（门洞 x=11,y=9，竖墙 h=2，与托比卧室间留出 y=6 走廊）
      ["partition", 12, 7, 3, 1], ["partition", 11, 7, 1, 2],
      // 主卧（双人床靠北墙 + 双门衣柜）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 托比儿童房（单人床靠东墙 + 小书架 + 侧边书桌）
      ["bed", 14, 1, 1, 2], ["bookshelf", 12, 1, 2, 1], ["desk", 12, 3, 1, 1],
      // 中央家庭餐厨区
      ["tea_stove", 6, 1, 1, 1], ["counter", 7, 1, 3, 1],
      ["table", 7, 3, 3, 2], ["chair", 6, 3, 1, 1], ["chair", 6, 4, 1, 1], ["chair", 10, 3, 1, 1],
      // 左下家庭起居区（书架贴隔墙在后，沙发在前不遮挡）
      ["bookshelf", 1, 6, 3, 1], ["sofa", 1, 8, 3, 1], ["potted_plant", 4, 9, 1, 1],
      ["rug", 5, 6, 5, 3],
      // 右下独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 12, 8, 1, 1], ["toilet", 13, 8, 1, 1], ["shower", 14, 8, 1, 1],
    ],
    stations: [[5, 7], [4, 4], [12, 4]],
  }),

  // ============================================================
  // 3. 红砖酒馆（1F 22×14 完整酒馆大厅与热厨 + 内门通往酒馆二楼宿舍）
  // ============================================================
  in_shop_tavern: room("in_shop_tavern", "town", "shop_tavern", {
    name: "红砖酒馆", theme: "tavern", floor: "planks", wallColor: "#cb9678", size: [22, 14], door: point(9, 13), guest: [9, 9],
    innerDoors: [{ x: 15, y: 0, targetMap: "in_shop_tavern_home", targetPoint: { x: 8, y: 10 } }],
    fixtures: [
      // 左侧酒窖储藏间（门洞 x=3,y=5）
      ["partition", 4, 1, 1, 5], ["partition", 1, 5, 2, 1],
      ["bookshelf", 1, 1, 3, 1], ["barrel", 1, 2, 1, 3], ["crate", 2, 2, 1, 2],
      // 中央 L 型长吧台与酒柜
      ["counter", 5, 3, 6, 1], ["counter", 5, 1, 1, 2], ["bookshelf", 6, 1, 4, 1],
      // 壁炉暖炉卡座区
      ["fireplace", 12, 1, 3, 1], ["sofa", 12, 4, 3, 1],
      // 右侧独立酒馆热厨（门洞 x=16,y=5 与 x=16,y=10）
      ["partition", 16, 1, 1, 4], ["partition", 16, 6, 1, 4], ["partition", 16, 11, 1, 2],
      ["stove", 18, 1, 2, 1], ["washstand", 20, 1, 1, 1],
      ["workbench", 18, 4, 2, 1], ["counter", 18, 7, 2, 1],
      ["barrel", 20, 4, 1, 3], ["crate", 18, 10, 2, 2], ["barrel", 20, 10, 1, 2],
      // 大厅宽敞客座区（6 张酒桌 + 成套座椅，容纳 10+ 客人）
      ["table", 2, 7, 3, 2], ["chair", 1, 7, 1, 1], ["chair", 1, 8, 1, 1], ["chair", 5, 7, 1, 1], ["chair", 5, 8, 1, 1],
      ["table", 11, 7, 3, 2], ["chair", 10, 7, 1, 1], ["chair", 10, 8, 1, 1], ["chair", 14, 7, 1, 1], ["chair", 14, 8, 1, 1],
      ["table", 2, 11, 3, 1], ["chair", 1, 11, 1, 1], ["chair", 5, 11, 1, 1],
      ["table", 12, 11, 3, 1], ["chair", 11, 11, 1, 1], ["chair", 15, 11, 1, 1],
      ["table", 7, 10, 2, 1], ["chair", 6, 10, 1, 1], ["chair", 9, 10, 1, 1],
      ["potted_plant", 1, 12, 1, 1], ["potted_plant", 15, 12, 1, 1],
      ["rug", 6, 5, 4, 4],
    ],
    stations: [[6, 2], [9, 2], [6, 6], [11, 6], [18, 2]],
  }),
  in_shop_tavern_home: room("in_shop_tavern_home", "town", "shop_tavern_home", {
    name: "酒馆二楼", theme: "home", floor: "planks", wallColor: "#d6ad8e", size: [16, 11], door: point(8, 10), guest: [8, 7],
    parentInterior: "in_shop_tavern",
    outsideDoor: { map: "in_shop_tavern", x: 15, y: 0 },
    fixtures: [
      // 左上巴克卧室（门洞 x=4,y=5）
      ["partition", 5, 1, 1, 4], ["partition", 1, 5, 3, 1],
      // 右上菲娅卧室（门洞 x=12,y=5）
      ["partition", 11, 1, 1, 4], ["partition", 13, 5, 2, 1],
      // 左下独立卫生间（门洞 x=4,y=9，竖墙 h=2，与卧室间留出 y=6 走廊）
      ["partition", 1, 7, 3, 1], ["partition", 4, 7, 1, 2],
      // 巴克房（靠墙单人床 + 衣柜）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 菲娅房（靠东墙单人床 + 衣柜 + 侧边梳妆书桌，不顶床尾）
      ["bed", 14, 1, 1, 2], ["wardrobe", 12, 1, 2, 1], ["desk", 12, 3, 1, 1], ["chair", 13, 3, 1, 1],
      // 中央父女公共餐茶区
      ["tea_stove", 6, 1, 1, 1], ["counter", 7, 1, 3, 1],
      ["table", 7, 3, 3, 2], ["chair", 6, 3, 1, 1], ["chair", 10, 3, 1, 1],
      // 右下起居角（书架靠后、沙发在前，避开卧室门口 x=12）
      ["bookshelf", 13, 6, 2, 1], ["sofa", 12, 8, 3, 1], ["potted_plant", 11, 9, 1, 1],
      ["rug", 6, 6, 5, 3],
      // 左下独立卫生间（北墙一字并排：淋浴 + 洗手台 + 马桶，南侧留出白砖走道）
      ["shower", 1, 8, 1, 1], ["washstand", 2, 8, 1, 1], ["toilet", 3, 8, 1, 1],
    ],
    stations: [[4, 4], [12, 4]],
  }),

  // ============================================================
  // 4. 语花花店（1F 对称花店 + 北中进玻璃温室 + 北右进克莱儿起居室）
  // ============================================================
  in_shop_flower: room("in_shop_flower", "town", "shop_flower", {
    name: "语花", theme: "greenhouse", floor: "tile", wallColor: "#cbd4a4", size: [14, 11], door: point(7, 10), guest: [7, 8],
    innerDoors: [
      { x: 7, y: 0, targetMap: "in_shop_flower_greenhouse", targetPoint: { x: 7, y: 10 } },
      { x: 11, y: 0, targetMap: "in_shop_flower_home", targetPoint: { x: 7, y: 9 } },
    ],
    fixtures: [
      // 对称花架与中央花艺柜台
      ["planter", 1, 2, 2, 6], ["planter", 11, 2, 2, 6],
      ["planter", 3, 1, 3, 1], ["planter", 8, 1, 2, 1],
      ["counter", 5, 4, 4, 1],
      ["table", 5, 7, 4, 1], ["chair", 4, 7, 1, 1], ["chair", 9, 7, 1, 1],
      ["potted_plant", 1, 9, 1, 1], ["potted_plant", 12, 9, 1, 1],
      ["rug", 5, 5, 4, 2],
    ],
    stations: [[7, 3], [9, 6], [4, 6]],
  }),
  in_shop_flower_home: room("in_shop_flower_home", "town", "shop_flower_home", {
    name: "克莱儿起居室", theme: "home", floor: "wood", wallColor: "#dfe6c8", size: [14, 10], door: point(7, 9), guest: [7, 7],
    parentInterior: "in_shop_flower",
    outsideDoor: { map: "in_shop_flower", x: 11, y: 0 },
    fixtures: [
      // 左上静谧卧室（门洞 x=4,y=4）
      ["partition", 5, 1, 1, 3], ["partition", 1, 4, 3, 1],
      // 右上独立卫生间（门洞 x=9,y=3）
      ["partition", 9, 1, 1, 2], ["partition", 10, 4, 3, 1],
      // 卧室（床与衣柜北墙并排，床尾清空）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 10, 1, 1, 1], ["toilet", 11, 1, 1, 1], ["shower", 12, 1, 1, 1],
      // 中央花茶餐厨角
      ["tea_stove", 6, 1, 1, 1], ["counter", 7, 1, 2, 1],
      ["table", 6, 3, 2, 2], ["chair", 8, 3, 1, 1],
      // 左下阅读区（书架贴隔墙在后，沙发在前不遮挡）
      ["bookshelf", 1, 5, 3, 1], ["sofa", 1, 7, 3, 1],
      ["desk", 10, 6, 3, 1], ["chair", 11, 7, 1, 1], ["potted_plant", 12, 8, 1, 1],
      ["rug", 5, 6, 4, 2],
    ],
    stations: [[4, 5], [10, 5]],
  }),
  in_shop_flower_greenhouse: room("in_shop_flower_greenhouse", "town", "shop_flower_greenhouse", {
    name: "语花玻璃温室", theme: "greenhouse", floor: "tile", wallColor: "#cbe0b8", size: [14, 11],
    parentInterior: "in_shop_flower",
    outsideDoor: { map: "in_shop_flower", x: 7, y: 0 },
    accessGate: { npcId: "npc_04", minFriendship: 61, title: "语花玻璃温室" },
    guest: [7, 7],
    fixtures: [
      ["planter", 2, 2, 2, 6], ["planter", 10, 2, 2, 6], ["planter", 5, 1, 4, 1],
      ["workbench", 5, 4, 4, 1], ["potted_plant", 1, 9, 1, 1], ["potted_plant", 12, 9, 1, 1],
      ["rug", 6, 7, 2, 2],
    ],
    stations: [[7, 3], [4, 6], [10, 8]],
  }),

  // ============================================================
  // 5. 温蒂诊所（纯医疗公共空间：两间独立病房 + 挂号诊疗厅 + 独立洗手间，无卧室）
  // ============================================================
  in_shop_clinic: room("in_shop_clinic", "town", "shop_clinic", {
    name: "温蒂诊所", theme: "clinic", floor: "tile", wallColor: "#e6efe8", size: [16, 11], door: point(8, 10), guest: [8, 8],
    fixtures: [
      // 左右两间独立病房（左门洞 x=3,y=5；右门洞 x=12,y=5）
      ["partition", 4, 1, 1, 5], ["partition", 1, 5, 2, 1],
      ["partition", 11, 1, 1, 5], ["partition", 13, 5, 2, 1],
      ["clinic_bed", 1, 1, 2, 3], ["clinic_bed", 13, 1, 2, 3],
      // 左下独立诊所洗手间（门洞 x=4,y=8..9，竖墙 h=2，洗手台与马桶贴隔墙并排）
      ["partition", 4, 6, 1, 2], ["partition", 1, 9, 3, 1],
      ["washstand", 1, 6, 1, 1], ["toilet", 2, 6, 1, 1],
      // 中央诊疗挂号区（药柜、诊桌、医生椅、煎药茶水角）
      ["bookshelf", 6, 1, 4, 1], ["tea_stove", 5, 1, 1, 1], ["potted_plant", 10, 1, 1, 1],
      ["desk", 6, 3, 4, 1], ["chair", 7, 2, 1, 1], ["chair", 8, 4, 1, 1],
      // 候诊阅读角：边柜与沙发并排，前方留出通道
      ["table", 11, 7, 1, 1], ["rug", 11, 8, 3, 2],
      ["sofa", 12, 7, 3, 1], ["potted_plant", 14, 9, 1, 1],
      ["rug", 6, 6, 4, 3],
    ],
    stations: [[8, 2], [6, 5]],
  }),

  // ============================================================
  // 6. 白石铁艺（18×12：左半炽热锻造工坊 + 右后雷恩起居间与独立卫生间）
  // ============================================================
  in_shop_blacksmith: room("in_shop_blacksmith", "town", "shop_blacksmith", {
    name: "白石铁艺", theme: "workshop", floor: "stone", wallColor: "#c3b5a5", size: [18, 12], door: point(6, 11), guest: [6, 8],
    privateArea: { x: 13, y: 1, w: 4, h: 10 },
    livingArea: { x: 13, y: 1, w: 4, h: 10 },
    fixtures: [
      // 右侧生活区隔断（门洞 x=12,y=5..6）
      ["partition", 12, 1, 1, 4], ["partition", 12, 7, 1, 4],
      // 卫生间内隔断（右上 x:13..16, y:1..3，门洞 x=13,y=4）
      ["partition", 14, 4, 3, 1],
      // 左侧锻造工坊（大锻炉、铁砧、淬火桶、工具工作台、接待柜台、矿料木箱）
      ["fireplace", 2, 1, 4, 2], ["anvil", 3, 4, 2, 1], ["barrel", 1, 4, 1, 2],
      ["workbench", 8, 1, 3, 1], ["counter", 8, 3, 3, 1],
      ["crate", 1, 8, 2, 2], ["crate", 9, 8, 2, 2], ["rug", 15, 7, 2, 1],
      // 右上独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 14, 1, 1, 1], ["toilet", 15, 1, 1, 1], ["shower", 16, 1, 1, 1],
      // 右下铁匠卧室与餐角（单人床与衣柜并排贴北侧隔墙，不遮挡床尾）
      ["wardrobe", 15, 5, 1, 1], ["bed", 16, 5, 1, 2],
      ["tea_stove", 13, 10, 1, 1], ["table", 14, 9, 2, 1], ["chair", 14, 8, 1, 1],
      ["chair", 10, 5, 1, 1],
    ],
    stations: [[6, 3], [8, 5]],
  }),

  // ============================================================
  // 7. 瓦特工坊（18×12：左半水车齿轮机械工坊 + 右侧工程师生活区与卫生间）
  // ============================================================
  in_watermill: room("in_watermill", "town", "watermill", {
    name: "瓦特工坊", theme: "workshop", floor: "planks", wallColor: "#c6b094", size: [18, 12], door: point(6, 11), guest: [6, 8],
    privateArea: { x: 13, y: 1, w: 4, h: 10 },
    livingArea: { x: 13, y: 1, w: 4, h: 10 },
    fixtures: [
      // 右侧生活区隔断（门洞 x=12,y=5..6）
      ["partition", 12, 1, 1, 4], ["partition", 12, 7, 1, 4],
      // 右下独立卫生间（门洞 x=13,y=7）
      ["partition", 14, 7, 3, 1],
      // 左侧机械工坊（水车角落留空、铁砧、精密工作台、蓝图桌、书架、零件箱桶）
      ["anvil", 2, 2, 2, 1], ["bookshelf", 5, 1, 3, 1], ["desk", 9, 1, 2, 2], ["chair", 10, 3, 1, 1],
      ["workbench", 4, 3, 4, 1], ["barrel", 1, 7, 2, 2], ["crate", 9, 8, 2, 2], ["rug", 15, 3, 2, 1],
      // 右上工程师卧室与茶餐区（单人床靠东墙 + 衣柜 + 茶炉餐桌）
      ["bed", 15, 1, 2, 2], ["wardrobe", 13, 1, 1, 1],
      ["tea_stove", 16, 5, 1, 1], ["table", 14, 5, 2, 1], ["chair", 14, 4, 1, 1],
      // 右下独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 14, 8, 1, 1], ["toilet", 15, 8, 1, 1], ["shower", 16, 8, 1, 1],
    ],
    stations: [[6, 4], [9, 4]],
  }),

  // ============================================================
  // 8. 木木木匠铺（18×12：左侧生活套间与卫生间 + 右侧锯木工坊与木料展示，方位与前两家错开）
  // ============================================================
  in_shop_carpenter: room("in_shop_carpenter", "town", "shop_carpenter", {
    name: "木木木匠铺", theme: "workshop", floor: "planks", wallColor: "#d4b48c", size: [18, 12], door: point(11, 11), guest: [11, 8],
    privateArea: { x: 1, y: 1, w: 4, h: 10 },
    livingArea: { x: 1, y: 1, w: 4, h: 10 },
    fixtures: [
      // 左侧生活区隔断（门洞 x=5,y=5..6）
      ["partition", 5, 1, 1, 4], ["partition", 5, 7, 1, 4],
      // 左上独立卫生间（门洞 x=4,y=4）
      ["partition", 1, 4, 3, 1],
      // 左上独立卫生间（北墙一字并排：淋浴 + 马桶 + 洗手台）
      ["shower", 1, 1, 1, 1], ["toilet", 2, 1, 1, 1], ["washstand", 3, 1, 1, 1],
      // 左下木匠卧室与餐茶角（床与衣柜并排，不放床尾）
      ["bed", 1, 5, 2, 2], ["wardrobe", 3, 5, 1, 1],
      ["tea_stove", 1, 10, 1, 1], ["table", 2, 9, 2, 1], ["chair", 3, 8, 1, 1],
      // 右侧木工坊（锯木台、图纸柜台、书架、绘图桌、木料箱桶）
      ["workbench", 7, 1, 3, 2], ["bookshelf", 11, 1, 3, 1], ["desk", 14, 1, 3, 2], ["chair", 15, 3, 1, 1],
      ["counter", 10, 4, 4, 1], ["workbench", 6, 7, 5, 2],
      ["crate", 14, 6, 2, 2], ["barrel", 15, 8, 2, 2], ["potted_plant", 7, 10, 1, 1],
      ["rug", 1, 7, 2, 1],
    ],
    stations: [[11, 3], [9, 5]],
  }),

  // ============================================================
  // 9. 图书馆（1F 完整石砖图书馆 + 北右内门通往馆长起居阁楼）
  // ============================================================
  in_library: room("in_library", "town", "library", {
    name: "图书馆", theme: "library", floor: "wood", wallColor: "#ddc5a9", size: [16, 12], door: point(8, 11), guest: [8, 8],
    innerDoors: [{ x: 14, y: 0, targetMap: "in_library_home", targetPoint: { x: 7, y: 9 } }],
    fixtures: [
      ["bookshelf", 2, 1, 11, 1], ["bookshelf", 1, 3, 2, 4], ["bookshelf", 13, 3, 2, 4],
      ["desk", 7, 3, 3, 1], ["chair", 8, 2, 1, 1],
      ["table", 3, 8, 2, 2], ["chair", 2, 8, 1, 1], ["chair", 5, 8, 1, 1],
      ["table", 11, 8, 2, 2], ["chair", 10, 8, 1, 1], ["chair", 13, 8, 1, 1],
      ["sofa", 7, 6, 2, 1], ["potted_plant", 1, 10, 1, 1], ["potted_plant", 14, 10, 1, 1],
      ["rug", 6, 6, 4, 4],
    ],
    stations: [[6, 4], [5, 7], [11, 6]],
  }),
  in_library_home: room("in_library_home", "town", "library_home", {
    name: "馆长起居阁楼", theme: "home", floor: "wood", wallColor: "#e3cfb4", size: [14, 10], door: point(7, 9), guest: [7, 7],
    parentInterior: "in_library",
    outsideDoor: { map: "in_library", x: 14, y: 0 },
    fixtures: [
      // 左上单人卧室（门洞 x=4,y=4）
      ["partition", 5, 1, 1, 3], ["partition", 1, 4, 3, 1],
      // 右上独立卫生间（门洞 x=9,y=3）
      ["partition", 9, 1, 1, 2], ["partition", 10, 4, 3, 1],
      // 卧室（床与衣柜北墙并排）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 10, 1, 1, 1], ["toilet", 11, 1, 1, 1], ["shower", 12, 1, 1, 1],
      // 中央书香茶台与餐桌
      ["tea_stove", 6, 1, 1, 1], ["bookshelf", 7, 1, 2, 1],
      ["table", 6, 3, 2, 2], ["chair", 8, 3, 1, 1],
      // 南部私人书房与阅读区（书架在后、沙发在前）
      ["bookshelf", 10, 5, 3, 1], ["sofa", 10, 7, 3, 1],
      ["desk", 1, 6, 3, 1], ["chair", 2, 7, 1, 1], ["potted_plant", 1, 8, 1, 1],
      ["rug", 5, 6, 4, 2],
    ],
    stations: [[4, 5], [9, 6]],
  }),

  // ============================================================
  // 10. 钟楼市政厅（1F 庄重对称政务大厅 + 北右内门通往镇长套间）
  // ============================================================
  in_town_hall: room("in_town_hall", "town", "town_hall", {
    name: "钟楼市政厅", theme: "hall", floor: "stone", wallColor: "#e0cbb0", size: [16, 12], door: point(8, 11), guest: [8, 8],
    innerDoors: [{ x: 14, y: 0, targetMap: "in_town_hall_home", targetPoint: { x: 7, y: 9 } }],
    fixtures: [
      // 中央镇长办公台与两侧档案书柜
      ["bookshelf", 2, 1, 3, 1], ["desk", 6, 2, 4, 2], ["chair", 7, 1, 1, 1], ["bookshelf", 11, 1, 2, 1],
      // 两侧对称议事桌与接待沙发（彻底去掉截窗隔墙）
      ["table", 2, 6, 2, 2], ["chair", 1, 6, 1, 1], ["chair", 4, 6, 1, 1],
      ["table", 12, 6, 2, 2], ["chair", 11, 6, 1, 1], ["chair", 14, 6, 1, 1],
      ["sofa", 2, 9, 3, 1], ["sofa", 11, 9, 3, 1],
      ["potted_plant", 1, 1, 1, 1], ["potted_plant", 1, 10, 1, 1], ["potted_plant", 14, 10, 1, 1],
      ["rug", 6, 5, 4, 5],
    ],
    stations: [[7, 4], [5, 7], [11, 7]],
  }),
  in_town_hall_home: room("in_town_hall_home", "town", "town_hall_home", {
    name: "镇长套间", theme: "home", floor: "wood", wallColor: "#e6d5bc", size: [15, 10], door: point(7, 9), guest: [7, 7],
    parentInterior: "in_town_hall",
    outsideDoor: { map: "in_town_hall", x: 14, y: 0 },
    fixtures: [
      // 左上镇长卧室（门洞 x=4,y=4）
      ["partition", 5, 1, 1, 3], ["partition", 1, 4, 3, 1],
      // 右上独立卫生间（门洞 x=10,y=3）
      ["partition", 10, 1, 1, 2], ["partition", 11, 4, 3, 1],
      // 卧室（双人床靠北墙 + 大衣柜）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 11, 1, 1, 1], ["toilet", 12, 1, 1, 1], ["shower", 13, 1, 1, 1],
      // 中央壁炉与书房茶餐区
      ["fireplace", 6, 1, 3, 1], ["tea_stove", 9, 1, 1, 1],
      ["table", 6, 4, 3, 1], ["chair", 7, 3, 1, 1], ["chair", 7, 5, 1, 1],
      // 南部会客区（书架在后、沙发在前）
      ["bookshelf", 1, 5, 3, 1], ["sofa", 1, 7, 3, 1],
      ["desk", 11, 6, 3, 1], ["chair", 12, 7, 1, 1], ["potted_plant", 13, 8, 1, 1],
      ["rug", 5, 6, 5, 2],
    ],
    stations: [[4, 5], [10, 5]],
  }),

  // ============================================================
  // 11. 西街民居（16×11：温馨一室一厅暖木户型，去掉客厅裸床）
  // ============================================================
  in_house_west_1: room("in_house_west_1", "town", "house_west_1", {
    name: "西街民居", theme: "home", floor: "wood", wallColor: "#e6d2ae", size: [16, 11], door: point(8, 10), guest: [8, 8],
    fixtures: [
      // 左上主卧（门洞 x=4,y=5）
      ["partition", 5, 1, 1, 4], ["partition", 1, 5, 3, 1],
      // 右上独立卫生间（门洞 x=11,y=3）
      ["partition", 11, 1, 1, 2], ["partition", 12, 4, 3, 1],
      // 主卧（双人床靠北墙 + 衣柜）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 12, 1, 1, 1], ["toilet", 13, 1, 1, 1], ["shower", 14, 1, 1, 1],
      // 中央开放餐厨区
      ["tea_stove", 6, 1, 1, 1], ["counter", 7, 1, 3, 1],
      ["table", 7, 3, 3, 2], ["chair", 6, 3, 1, 1], ["chair", 10, 3, 1, 1],
      // 前厅会客区（沙发、书架、绿植、地毯）
      ["sofa", 1, 7, 3, 1], ["potted_plant", 1, 9, 1, 1],
      ["bookshelf", 12, 7, 3, 1], ["potted_plant", 14, 9, 1, 1],
      ["rug", 5, 6, 6, 3],
    ],
    stations: [[6, 6]],
  }),

  // ============================================================
  // 12. 玛茜与海克家（18×12：三口之家双独立卧室 + 壁炉客厅 + 餐厨 + 独立卫生间）
  // ============================================================
  in_house_west_2: room("in_house_west_2", "town", "house_west_2", {
    name: "玛茜与海克家", theme: "home", floor: "wood", wallColor: "#e3bc9f", size: [18, 12], door: point(9, 11), guest: [9, 8],
    fixtures: [
      // 左上父母主卧（门洞 x=4,y=5）
      ["partition", 5, 1, 1, 4], ["partition", 1, 5, 3, 1],
      // 右上贝儿女儿房（门洞 x=13,y=5）
      ["partition", 12, 1, 1, 4], ["partition", 14, 5, 3, 1],
      // 右下家庭独立卫生间（门洞 x=13,y=9..10 开在走道排，竖墙 h=2 遮挡器具排）
      ["partition", 14, 7, 3, 1], ["partition", 13, 7, 1, 2],
      // 父母主卧（双人床靠北墙 + 大衣柜）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 女儿房（单人床靠东墙 + 书架北墙 + 书桌移至左侧，不顶床尾）
      ["bed", 16, 1, 1, 2], ["bookshelf", 13, 1, 2, 1], ["desk", 13, 3, 2, 1], ["chair", 14, 4, 1, 1],
      // 中央壁炉起居厅
      ["fireplace", 7, 1, 4, 1], ["sofa", 7, 4, 4, 1], ["rug", 6, 6, 6, 3],
      // 左下家庭餐厨区
      ["tea_stove", 1, 7, 1, 1], ["counter", 2, 7, 2, 1],
      ["table", 2, 9, 3, 2], ["chair", 1, 9, 1, 1], ["chair", 1, 10, 1, 1], ["chair", 5, 9, 1, 1],
      ["potted_plant", 6, 10, 1, 1],
      // 右下家庭独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 14, 8, 1, 1], ["toilet", 15, 8, 1, 1], ["shower", 16, 8, 1, 1],
    ],
    stations: [[8, 5], [11, 6], [5, 7]],
  }),

  // ============================================================
  // 13. 东坡温蒂家（16×11：独居医生雅致一居室 + 草药书房 + 独立卫生间）
  // ============================================================
  in_house_east_1: room("in_house_east_1", "town", "house_east_1", {
    name: "东坡温蒂家", theme: "home", floor: "tile", wallColor: "#e8dfc2", size: [16, 11], door: point(8, 10), guest: [8, 8],
    fixtures: [
      // 左上单人卧室（门洞 x=4,y=5）
      ["partition", 5, 1, 1, 4], ["partition", 1, 5, 3, 1],
      // 左下独立卫生间（门洞 x=4,y=9，竖墙 h=2，与卧室间留出 y=6 走廊）
      ["partition", 1, 7, 3, 1], ["partition", 4, 7, 1, 2],
      // 单人卧室（单人床靠北墙 + 衣柜）
      ["bed", 1, 1, 2, 2], ["wardrobe", 3, 1, 2, 1],
      // 左下独立卫生间（北墙一字并排：淋浴 + 洗手台 + 马桶）
      ["shower", 1, 8, 1, 1], ["washstand", 2, 8, 1, 1], ["toilet", 3, 8, 1, 1],
      // 中央草药医书房（书架 + 书桌配正向椅子）
      ["bookshelf", 6, 1, 5, 1], ["desk", 7, 3, 3, 1], ["chair", 8, 4, 1, 1],
      // 右侧室内药草花槽与盆栽
      ["planter", 13, 1, 2, 4], ["potted_plant", 14, 9, 1, 1],
      // 右下精致小餐厨与休息沙发
      ["tea_stove", 12, 6, 1, 1], ["table", 13, 6, 2, 2], ["chair", 12, 7, 1, 1],
      ["sofa", 6, 7, 3, 1], ["rug", 6, 5, 5, 4],
    ],
    stations: [[9, 5]],
  }),

  // ============================================================
  // 14. 东坡小屋（15×11：右卧左厨反差布局，偏原木灰蓝配色）
  // ============================================================
  in_house_east_2: room("in_house_east_2", "town", "house_east_2", {
    name: "东坡小屋", theme: "home", floor: "planks", wallColor: "#d4c3aa", size: [15, 11], door: point(7, 10), guest: [7, 8],
    fixtures: [
      // 右上卧室（门洞 x=10,y=5）
      ["partition", 9, 1, 1, 4], ["partition", 11, 5, 3, 1],
      // 右下独立卫生间（门洞 x=10,y=9，竖墙 h=2，与卧室间留出 y=6 走廊）
      ["partition", 11, 7, 3, 1], ["partition", 10, 7, 1, 2],
      // 右上卧室（单人床靠东墙 + 衣柜）
      ["bed", 12, 1, 2, 2], ["wardrobe", 10, 1, 2, 1],
      // 右下卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 11, 8, 1, 1], ["toilet", 12, 8, 1, 1], ["shower", 13, 8, 1, 1],
      // 左上开放式餐厨区
      ["tea_stove", 1, 1, 1, 1], ["counter", 2, 1, 3, 1],
      ["table", 2, 3, 3, 2], ["chair", 1, 3, 1, 1], ["chair", 5, 3, 1, 1],
      // 左下会客阅读区（书架靠后、沙发在前）
      ["bookshelf", 1, 6, 3, 1], ["sofa", 1, 8, 3, 1], ["potted_plant", 5, 9, 1, 1],
      ["rug", 5, 6, 4, 3],
    ],
    stations: [[6, 5]],
  }),

  // ============================================================
  // 15. 海滩石灯塔（14×10：保留八角石塔与西侧螺旋木梯，不塞卫生间，仅留靠边洗手台）
  // ============================================================
  in_coast_light: room("in_coast_light", "beach", "coast_light", {
    name: "海滩灯塔", theme: "cabin", floor: "stone", wallColor: "#dfd2b6", size: [14, 10], door: point(7, 9), guest: [7, 7],
    fixtures: [
      ["washstand", 4, 1, 1, 1], ["bookshelf", 5, 1, 4, 1],
      ["desk", 5, 3, 3, 1], ["chair", 6, 4, 1, 1],
      ["partition", 10, 1, 2, 1], ["bed", 10, 2, 2, 2], ["crate", 10, 6, 2, 1],
      ["tea_stove", 4, 7, 1, 1], ["barrel", 2, 7, 1, 2],
      ["rug", 5, 5, 4, 3],
    ],
    stations: [[8, 3]],
  }),

  // ============================================================
  // 16. 海滩渔夫小屋（16×11：简朴渔屋，无书架，北墙一字卫生间，床铺无前景遮挡）
  // ============================================================
  in_beach_hut: room("in_beach_hut", "beach", "beach_hut", {
    name: "海滩渔夫小屋", theme: "cabin", floor: "planks", wallColor: "#d4ba9c", size: [16, 11], door: point(7, 10), guest: [7, 8],
    fixtures: [
      // 右上独立卫生间（门洞 x=11,y=3）
      ["partition", 11, 1, 1, 2], ["partition", 12, 4, 3, 1],
      // 右下渔夫卧室半隔断（门洞 x=11,y=7）
      ["partition", 11, 5, 1, 2], ["partition", 11, 8, 1, 2],
      // 西侧渔具储藏与作业角
      ["crate", 1, 1, 2, 2], ["workbench", 1, 4, 2, 2], ["barrel", 1, 7, 2, 2],
      // 中央简朴炉灶餐桌与休息长椅
      ["tea_stove", 4, 1, 1, 1], ["counter", 5, 1, 2, 1],
      ["table", 5, 3, 3, 2], ["chair", 4, 3, 1, 1], ["chair", 8, 3, 1, 1],
      // 靠西休息角，正门向北留出通往餐桌和卧室的过道
      ["sofa", 4, 6, 3, 1], ["rug", 3, 7, 4, 2],
      ["crate", 3, 6, 1, 1], ["potted_plant", 10, 5, 1, 1],
      // 右上卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 12, 1, 1, 1], ["toilet", 13, 1, 1, 1], ["shower", 14, 1, 1, 1],
      // 右下简朴单人卧（单人床与小衣柜并排贴北隔墙，去掉书架，视野通透）
      ["wardrobe", 12, 5, 1, 1], ["bed", 14, 5, 1, 2], ["crate", 14, 9, 1, 1],
    ],
    stations: [[6, 5]],
  }),

  // ============================================================
  // 17. 森林巡林员木屋（16×11：原木壁炉厅 + 巡林工作区 + 独立卧室与卫生间）
  // ============================================================
  in_forest_cabin: room("in_forest_cabin", "forest", "forest_cabin_1", {
    name: "森林巡林员木屋", theme: "cabin", floor: "planks", wallColor: "#c8b38d", size: [16, 11], door: point(7, 10), guest: [7, 8],
    fixtures: [
      // 右上卧室（门洞 x=11,y=4）
      ["partition", 10, 1, 1, 3], ["partition", 12, 4, 3, 1],
      // 右下独立卫生间（门洞 x=11,y=8..9 开在走道排，竖墙 h=2 遮挡器具排）
      ["partition", 12, 6, 3, 1], ["partition", 11, 6, 1, 2],
      // 西侧巡林工作区（书架、工作台、补给木箱）
      ["workbench", 1, 1, 3, 2], ["crate", 1, 8, 2, 1], ["potted_plant", 4, 8, 1, 1],
      // 中央壁炉餐厨区
      ["fireplace", 5, 1, 3, 1], ["tea_stove", 8, 1, 1, 1],
      ["table", 1, 5, 2, 2], ["chair", 3, 5, 1, 1],
      ["sofa", 5, 5, 3, 1], ["rug", 4, 2, 5, 4],
      // 右上卧室（单人床靠东墙 + 衣柜并排）
      ["bed", 13, 1, 2, 2], ["wardrobe", 11, 1, 2, 1],
      // 右下独立卫生间（北墙一字并排：洗手台 + 马桶 + 淋浴）
      ["washstand", 12, 7, 1, 1], ["toilet", 13, 7, 1, 1], ["shower", 14, 7, 1, 1],
    ],
    stations: [[6, 3]],
  }),
};

const byBuilding = new Map(Object.values(INTERIORS).map((interior) => [interior.buildingId, interior]));
// The roster predates the forest blueprint's numbered building ID.
byBuilding.set("forest_cabin", INTERIORS.in_forest_cabin);

export function interiorForBuilding(buildingId: string): InteriorBlueprint | undefined {
  return byBuilding.get(buildingId);
}

export function isInteriorMap(map: MapId): map is InteriorMapId {
  return Object.hasOwn(INTERIORS, map);
}

export function interiorGuest(interior: InteriorBlueprint): Position {
  return { map: interior.id, ...interior.spots.guest };
}

/** 一格厚的外墙；底边在正门留出通道，北墙按内部连通门留出通道。 */
export function interiorWalls({ width, height, door, innerDoors }: Pick<InteriorBlueprint, "width" | "height" | "door" | "innerDoors">): readonly (Point & { w: number; h: number })[] {
  const topDoors = (innerDoors ?? []).filter((d) => d.y === 0).map((d) => d.x).sort((a, b) => a - b);
  const topSegments: Array<Point & { w: number; h: number }> = [];
  let startX = 0;
  for (const dx of topDoors) {
    if (dx > startX) topSegments.push({ x: startX, y: 0, w: dx - startX, h: 1 });
    startX = dx + 1;
  }
  if (startX < width) topSegments.push({ x: startX, y: 0, w: width - startX, h: 1 });
  return [
    ...topSegments,
    { x: 0, y: 1, w: 1, h: height - 2 },
    { x: width - 1, y: 1, w: 1, h: height - 2 },
    { x: 0, y: height - 1, w: door.x, h: 1 },
    { x: door.x + 1, y: height - 1, w: width - door.x - 1, h: 1 },
  ];
}

export function isSafeInteriorStation(room: Omit<InteriorBlueprint, "semanticSpots">, p: Point): boolean {
  if (p.x < 1 || p.y < 1 || p.x >= room.width - 1 || p.y >= room.height - 1) return false;
  return !interiorVisualBlockedCells(room).some((c) => c.x === p.x && c.y === p.y)
    && !interiorDoorwayCells(room).some((c) => c.x === p.x && c.y === p.y);
}

function buildSemanticSpots(room: Omit<InteriorBlueprint, "semanticSpots">): Record<string, SemanticSpot[]> {
  const blocks = [...interiorWalls(room), ...interiorVisualBlockedCells(room)];
  const blocked = (p: Point) => blocks.some((b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h);
  const connected = new Set<string>(), queue = [room.door];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!, k = `${p.x},${p.y}`;
    if (connected.has(k) || blocked(p)) continue;
    connected.add(k);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = { x: p.x + dx!, y: p.y + dy! };
      if (q.x >= 0 && q.y >= 0 && q.x < room.width && q.y < room.height && !connected.has(`${q.x},${q.y}`)) queue.push(q);
    }
  }
  const safe: Point[] = [];
  for (let y = 1; y < room.height - 1; y++) {
    for (let x = 1; x < room.width - 1; x++) {
      const p = { x, y };
      if (connected.has(`${x},${y}`) && isSafeInteriorStation(room, p) && !(x === room.spots.guest.x && y === room.spots.guest.y)) {
        safe.push(p);
      }
    }
  }
  const selectors: Record<string, string[]> = {
    wash: ["washstand"],
    counter: ["counter", "desk"],
    kitchen: ["stove", "tea_stove", "fireplace"],
    dining: ["table", "desk", "counter", "workbench"],
    bed: ["bed", "clinic_bed"],
    rest: ["bed", "sofa", "chair", "rug"],
    work: ["anvil", "workbench", "desk", "table"],
    display: ["bookshelf", "planter", "crate", "barrel", "table"],
    seating: ["table", "sofa", "chair", "rug"],
    hearth: ["fireplace"],
  };
  const result: Record<string, SemanticSpot[]> = {};
  for (const [zone, types] of Object.entries(selectors)) {
    const inside = (p: Point, a: Area) => p.x >= a.x && p.y >= a.y && p.x < a.x + a.w && p.y < a.y + a.h;
    const domestic = ["bed", "wash", "rest", "dining"].includes(zone) && room.livingArea;
    const publicZone = ["counter", "work", "display", "seating", "hearth"].includes(zone) && room.privateArea;
    const eligible = room.furniture.filter((f) => (!domestic || inside(f, room.livingArea!)) && (!publicZone || !inside(f, room.privateArea!)));
    const firstType = types.find((type) => eligible.some((f) => f.type === type));
    if (!firstType) continue;
    let fixtures = eligible.filter((f) => f.type === firstType);
    if (zone === "counter" && fixtures.some((f) => f.w > f.h)) fixtures = fixtures.filter((f) => f.w > f.h);
    const options = safe.filter((p) => (!domestic || inside(p, room.livingArea!)) && (!publicZone || !inside(p, room.privateArea!))).flatMap((p) => fixtures.filter((f) => {
      for (let t = 0.05; t < 1; t += 0.05) {
        const x = p.x + 0.5 + (f.x + f.w / 2 - p.x - 0.5) * t;
        const y = p.y + 0.5 + (f.y + f.h / 2 - p.y - 0.5) * t;
        if (room.furniture.some((w) => w.id !== f.id && w.blocking !== false && (w.type === "partition" || zone === "wash") && x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h)) {
          return false;
        }
      }
      return true;
    }).map((f) => {
      const dx = f.x + f.w / 2 - (p.x + 0.5);
      const dy = f.y + f.h / 2 - (p.y + 0.5);
      const facing: Facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
      const distance = Math.hypot(dx, dy);
      const penalty = zone === "counter" && f.y > 1 && p.y >= f.y ? 20 : 0;
      return { ...p, id: `${zone}_${p.x}_${p.y}`, zone, facing, fixtureId: f.id, score: distance + penalty };
    }));
    options.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    const unique = new Map<string, (typeof options)[number]>();
    for (const p of options) {
      if (!unique.has(`${p.x},${p.y}`) && p.score < (zone === "wash" ? 2.6 : zone === "bed" ? 3.6 : 6)) {
        unique.set(`${p.x},${p.y}`, p);
      }
    }
    result[zone] = [...unique.values()].map(({ score, ...p }) => p);
    if (!result[zone]!.length) throw new Error(`${room.id}/${zone}没有可达的安全站位`);
  }
  return result;
}

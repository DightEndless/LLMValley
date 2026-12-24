import { buildTownBlueprint, townPlaces } from "./town.ts";
import { gridPosition } from "../core/navigation.ts";
import { FARM_COTTAGES } from "./farm-map.ts";
import { INTERIORS, interiorGuest } from "./interiors.ts";
import { type Bot, type Housing, type Position, type TownNotice } from "../types.ts";

const town = buildTownBlueprint();
const board = town.props.find((prop) => prop.id === "plaza_notice_board")!;
const library = town.buildings.find((building) => building.id === "library")!;
const tavern = townPlaces().find((place) => place.id === "shop_tavern")!;
const townPoint = (p: { x: number; y: number }) => gridPosition({ map: "town", ...p });

export const LANDMARKS = [
  { id: "plaza_notice_board", name: "公告栏", aliases: ["notice_board"], position: townPoint({ x: board.x, y: board.y + 1 }),
    actions: ["read", "post", "join", "contribute", "complete"] },
  { id: "library", name: library.name!, aliases: library.aliases!, position: interiorGuest(INTERIORS.in_library), actions: ["read"] },
  { id: "shop_tavern", name: tavern.name, aliases: [...tavern.aliases!, "tavern"], position: interiorGuest(INTERIORS.in_shop_tavern), actions: ["gather", "browse", "buy"] },
] as const;

export function findLandmark(name: string) {
  return LANDMARKS.find((p) => [p.id, p.name, ...p.aliases].some((alias) => alias === name.toLowerCase()));
}

export const WORKSHOP_BOOK = {
  id: "watt-workshop",
  title: "瓦特的工坊手记：从一桶牛奶开始",
  excerpt: "先给终点定去向，再把供料机接到下游。成品仓不回流。停工查原料仓、共用调料、槽位和维护费；算账别忘了原料直卖也值钱。",
  chapters: [
    "一、十二块奶酪｜成品仓堆了十二块，锅却一直喊缺料。我把奶酪机的出口直接接到锅上，备好西兰花、番茄和盐。第一晨压奶酪，第二晨交给锅，第三晨出菜。那十二块一块也没少。",
    "二、早餐账本｜吐司要等鱼子酱熬足五天，多磨面粉可催不快它。邻居说，法棍卖得不贵，添磨坊却占地方。那天的咖啡是我请的。",
  ],
} as const;

export const BOOKS = [
  WORKSHOP_BOOK,
  { id: "river-and-tides", title: "河湾与潮汐", excerpt: "顺着镇南的路走能到海滩。下雨时，浅水的鱼反而更敢靠岸。" },
  { id: "field-notes", title: "海湾农事手记", excerpt:
    "春末留一行草莓，记下每次采摘的日期。连结果实摘完不要急着翻地，照常给留下的植株浇水。换季前再对照剩余天数，看看还能收几回。" },
  { id: "two-bridges", title: "石桥旧事", excerpt: "上游石桥通往温蒂诊所；沿广场南路，能经下游石桥去东岸工坊。" },
  { id: "bay-fishing-guide", title: "海湾垂钓志", excerpt:
    "拉拉米山谷分海水、淡水两系鱼情，深水（deep，8 体力）以收竿时的季节、天气和时刻为准。海滩配海钓拟饵：" +
    "星康吉鳗用 2 级以上钓竿稳收（steady），阴雨天 16:00 后；蓝鳍金枪鱼用 2 级以上钓竿稳收，夏冬可钓；" +
    "风暴海鲈用 3 级钓竿快收（quick），春秋雨天。湖区：深水红鳟春秋可钓，用 2 级以上钓竿、通用鱼饵、快收；" +
    "月光锦鲤夏秋 18:00–23:00 出没，用 3 级钓竿、野浆果、稳收，留足一小时，在小镇 24:00 收工前收竿。" },
  { id: "valley-crafts-cuisine", title: "山谷百工与膳食考", excerpt:
    "同一锅汤，换成自榨的高星油，成色也不同。骨料和鹅脂可慢熬成高汤冻，菜酱却要用蔬菜。把副产物另记一栏，才知道一桌菜究竟花了多少。" },
  { id: "mine-and-ancient-tree", title: "后山矿脉与古树手札", excerpt:
    "浅岩的木桥横跨暗河，幽蓝的水轮牵动吊桥。海底热泉站旁有暖石汤池，穿过硫金花园，才到热泉鳗盘踞的海沟根室。" +
    "百年前山谷母树『拉拉米世界树』枯寂之时，曾有一枚母树灵种顺根脉沉入热泉眼保温休眠。" },
] as const;

export const TOWN_PROJECT_AUTHOR = "town_plaza";

export function starterNotices(): TownNotice[] {
  return [];
}

export function isRetiredNotice(notice: TownNotice): boolean {
  return notice.authorId === TOWN_PROJECT_AUTHOR &&
    ["restore_lighthouse_steps", "spring_plaza_tea"].includes(notice.id);
}

// 农舍主卧床畔坐标（床位于 x=10..11, y=1..2，隔断门洞位于 x=10, y=5）
export const SHARED_BEDS: Position[] = [
  { map: "house", x: 10, y: 3 },
  { map: "house", x: 11, y: 3 },
  { map: "house", x: 12, y: 2 },
  { map: "house", x: 12, y: 3 },
];
export const COTTAGES = FARM_COTTAGES.map((b) => ({
  buildingId: b.id,
  position: { map: "farm", x: b.x + Math.floor(b.w / 2), y: b.y + b.h } satisfies Position,
}));

export function botHousing(bot: Bot): Housing {
  return bot.housing ?? { kind: "shared", slot: 0 };
}

export function homePosition(bot: Bot,expanded=false): Position {
  const home = botHousing(bot);
  if(expanded && home.kind==="shared")return {map:"house",x:(home.slot<2?19:22)+home.slot%2,y:3};
  return home.kind === "shared" ? SHARED_BEDS[home.slot]! :
    COTTAGES.find((cottage) => cottage.buildingId === home.buildingId)!.position;
}

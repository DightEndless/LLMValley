import { createShallow } from "../core/shallow.ts";
// ============================================================
// 初始世界构建
//
// 第一版只开「农场 + 农舍」，但地块是全尺寸的 330 格——
// 小地图会让 bot 无事可做，大地图才有选择空间。
// ============================================================

import type {
  World,
  Bot,
  Plot,
  Farm,
  Persona,
  AreaId,
  Item,
} from "../types.ts";
import { DAY_START } from "../types.ts";
import { DAY_END } from "../core/world.ts";
import { starterCrops, cheapestSeedPrice, itemNameKey, type CropDef } from "./game-data.ts";
import { starterNotices } from "./town-life.ts";
import { catalogItem, itemStack } from "./items.ts";
import { DAY1_WELCOME_MAIL } from "./atmosphere-copy.ts";
import { makeNpcs } from "./npcs.ts";
import { npcScheduleEvents } from "../core/npcs.ts";
import { defaultTownProjectsState } from "../core/town-projects.ts";
import { defaultAutomationState } from "../core/automation.ts";
import { DEFAULT_TOOL_LEVELS } from "../core/tool-levels.ts";
import { buildInitialFarmObstacles } from "../core/farm-obstacles.ts";
import {
  defaultAppearance,
  normalizeAppearance,
  genderFromAppearance,
  type StoredAppearance,
} from "../character/appearance.ts";

// ---------- 地块布局 ----------

/** 每块田的格子数与排布 */
const AREA_LAYOUT: Record<AreaId, { w: number; h: number; ox: number; oy: number }> = {
  // 农场地图 50×40；北边田 24 列 × 5 行 = 120（留出农舍门前小院与土路）
  north_field: { w: 24, h: 5, ox: 10, oy: 11 },
  // 东边田 24×5
  east_field: { w: 24, h: 5, ox: 24, oy: 20 },
  // 南边田 18×5
  south_field: { w: 18, h: 5, ox: 12, oy: 30 },
};

export function buildPlots(): Plot[] {
  const plots: Plot[] = [];
  for (const area of Object.keys(AREA_LAYOUT) as AreaId[]) {
    const { w, h, ox, oy } = AREA_LAYOUT[area];
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        plots.push({
          id: `${area}_${row}_${col}`,
          area,
          x: ox + col,
          y: oy + row,
          tilled: false,
          wateredToday: false,
        });
      }
    }
  }
  return plots;
}

export function buildFarm(): Farm {
  return {
    plots: [],
    buildings: [
      { id: "house", type: "house", map: "farm", x: 25, y: 5 },
      { id: "shipping_bin", type: "barn", map: "farm", x: 20, y: 6 },
    ],
    storage: [],
    publicTreasury: 0,
    chest: [],
    machines: [],
    animals: [],
    obstacles: buildInitialFarmObstacles(),
    hay: 0,
    sprinklers: {},
    tools: new Map([
      ["hoe", 1],
      ["watering_can", 1],
      ["pickaxe", 1],
      ["fishing_rod", 1],
      ["axe", 1],
    ]),
  };
}

// ---------- Bot ----------

export function makeBot(opts: {
  id: string;
  persona: Persona;
  /** 外观配置。不传则用默认外观。 */
  appearance?: StoredAppearance;
  startX?: number;
  startY?: number;
}): Bot {
  return {
    id: opts.id,
    name: opts.persona.name,
    persona: opts.persona,
    appearance: opts.appearance ?? defaultAppearance(),
    position: { map: "farm", x: opts.startX ?? 25, y: opts.startY ?? 12 },
    energy: 100,
    hunger: 80,
    hp: 100,
    wallet: 500,
    bag: [],
    tools: { ...DEFAULT_TOOL_LEVELS },
    currentPlan: undefined,
    lastWakeAt: DAY_START,
    nextWakeAt: DAY_START,
    inConversation: false,
    memory: [],
    diary: [],
    weeklyChronicles: [],
    monthlyChronicles: [],
    todayLog: [],
    notes: [],
    todayLore: [],
    commitments: [],
    relationships: new Map(),
    knowledge: new Set(),
    asleep: false,
  };
}

export function starterFood(): Item {
  return itemStack(catalogItem("bread")!, 2);
}

/** 种子计入 spent，口粮免费。 */
export function starterBag(): { bag: Item[]; spent: number } {
  const starters = starterCrops().slice(0, 5);
  const bag: Item[] = [];
  let spent = 0;

  for (const c of starters) {
    const price = cheapestSeedPrice(c);
    bag.push({ id: c.id, name: c.seedName, count: 1, kind: "seed" });
    spent += price;
  }

  bag.push(starterFood());
  return { bag, spent };
}

/** 找到可种的作物定义（按种子名） */
export function findStarterBySeed(seedName: string): CropDef | undefined {
  const key = itemNameKey(seedName);
  return starterCrops().find(
    (c) => c.seedName === key || itemNameKey(c.legacySeedName) === key,
  );
}

// ---------- 世界 ----------

export interface MakeWorldOptions {
  botPersona: Persona;
  initialResidents?: number;
  botName?: string;
  /** 自定义外观（不传用默认） */
  botAppearance?: StoredAppearance;
}

export function makeWorld(opts: MakeWorldOptions): World {
  const persona: Persona = {
    ...opts.botPersona,
    name: opts.botName ?? opts.botPersona.name,
  };

  // ★ 性别标签从 appearance 里同步（前端的唯一真相源）
  //   persona.gender 是后端侧镜像，方便 Agent 上下文用。
  const app = opts.botAppearance ? normalizeAppearance(opts.botAppearance) : defaultAppearance();
  persona.gender = genderFromAppearance(app);

  const bot = makeBot({
    id: "bot_1",
    persona,
    appearance: app,
  });

  const world: World = {
    time: DAY_START,
    day: 1,
    season: "spring",
    weather: { type: "sunny", temp: 16 },
    bots: new Map([[bot.id, bot]]),
    npcs: makeNpcs(DAY_START, "sunny"),
    farm: buildFarm(),
    farmUpgrades: [],
    town: null,
    river: null,
    usedResourceNodes: new Set(),
    townLife: { shallow:createShallow(Math.floor(Math.random()*4294967296),1,opts.initialResidents), threads: [], notices: starterNotices(), completedNotices: 0 },
    festivalParticipation: {},
    compendium: { discovered: [], milestonesClaimed: [] },
    mailbox: [{ ...DAY1_WELCOME_MAIL, read: false, claimed: true }],
    dailyCommissions: [],
    townProjects: defaultTownProjectsState(),
    automation: defaultAutomationState(),
    recentDialogues: [],
    userChats: [],
    queue: [],
    events: [],
    logs: [],
  };

  // ★ 开局必须有人被叫醒，否则世界是死的
  for (const b of world.bots.values()) {
    world.queue.push({ at: DAY_START, type: "wakeup", bot: b.id });
  }

  // ★ 排入第一天的收工事件，让「日循环」自转起来
  world.queue.push({ at: DAY_END, type: "day_end", day: 1 });
  // 当前时段已经用于生成 NPC，队列只需要后续切换。
  world.queue.push(...npcScheduleEvents(world).filter((event) => event.at > world.time));

  return world;
}

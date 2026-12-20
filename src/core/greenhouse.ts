import type { Bot, FarmGreenhouseState, Plot, Position, World } from "../types.ts";
import { enqueueMail } from "./mailbox.ts";
import { remember } from "./memory.ts";
import { boostNpcFriendship } from "./npcs.ts";
import { ensureTownProjects, isProjectCompleted } from "./town-projects.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 钟楼广场拓展 DLC：三工匠 + 克莱儿联合建造反季农场温室
// ============================================================

export const CLAIRE_NPC_ID = "npc_04";
export const GREENHOUSE_CRAFTSMAN_IDS = ["npc_05", "npc_06", "npc_17"] as const;
/** 按策划确认：克莱儿好感度需严格大于 60（即 >= 61），三工匠均 >= 40 */
export const CLAIRE_GREENHOUSE_FRIENDSHIP = 61;
export const CRAFTSMAN_GREENHOUSE_FRIENDSHIP = 40;

export const GREENHOUSE_BUILD_DAYS = 3;
export const GREENHOUSE_COLS = 8;
export const GREENHOUSE_ROWS_PER_TIER = 6;
export const GREENHOUSE_PLOTS_PER_TIER = GREENHOUSE_COLS * GREENHOUSE_ROWS_PER_TIER;

export const FARM_GREENHOUSE_BUILDING = {
  id: "farm_greenhouse",
  type: "greenhouse",
  x: 12,
  y: 18,
  w: 6,
  h: 4,
} as const;

export const FARM_GREENHOUSE_POS: Position = {
  map: "farm",
  x: 15,
  y: 22,
};

export const GREENHOUSE_BUILD_COST = {
  gold: 15000,
  materials: {
    red_brick: 40,
    wood: 80,
    pressurized_copper_bar: 4,
    obsidian_alloy: 2,
    pressure_valve: 1,
    gear_assembly: 1,
  } as Readonly<Record<string, number>>,
};

export const GREENHOUSE_UPGRADE_COSTS: Readonly<Record<2 | 3, {
  nextTier: 2 | 3;
  name: string;
  gold: number;
  materials: Readonly<Record<string, number>>;
}>> = {
  2: {
    nextTier: 2,
    name: "黑曜恒温微雾扩建（96 格 + 清晨自动滴灌）",
    gold: 25000,
    materials: {
      red_brick: 40,
      obsidian_alloy: 5,
      root_dew: 4,
      pressure_valve: 1,
      sheepskin: 1,
    },
  },
  3: {
    nextTier: 3,
    name: "辉金日光穹顶（144 格 + 生长提速 25% + 收获保底 +1 星）",
    gold: 50000,
    materials: {
      lumen_gold_bar: 5,
      lumen_feather: 4,
      gear_assembly: 2,
      cowhide: 2,
    },
  },
};

export function defaultFarmGreenhouseState(): FarmGreenhouseState {
  return { tier: 0 };
}

export function normalizeFarmGreenhouseState(raw: unknown): FarmGreenhouseState {
  if (!raw || typeof raw !== "object") return defaultFarmGreenhouseState();
  const r = raw as Partial<FarmGreenhouseState>;
  const tier = r.tier === 1 || r.tier === 2 || r.tier === 3 ? r.tier : 0;
  return {
    tier,
    ...(typeof r.buildingUntilDay === "number" ? { buildingUntilDay: r.buildingUntilDay } : {}),
    ...(r.inviteMailSent ? { inviteMailSent: true } : {}),
  };
}

export function ensureFarmGreenhouse(world: { townProjects?: World["townProjects"] }): FarmGreenhouseState {
  const tp = ensureTownProjects(world);
  return (tp.farmGreenhouse ??= defaultFarmGreenhouseState());
}

export function farmGreenhouseEligibility(
  world: Pick<World, "townProjects" | "npcs">,
  bot: Pick<Bot, "id">,
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!isProjectCompleted(world, "rebuild_clock_plaza")) {
    missing.push("尚未完成「整修镇中心钟楼与广场」");
  }
  const claire = world.npcs.get(CLAIRE_NPC_ID);
  const claireScore = claire?.friendship[bot.id] ?? 0;
  if (claireScore < CLAIRE_GREENHOUSE_FRIENDSHIP) {
    missing.push(`克莱儿好感度需大于 60（当前 ${claireScore}）`);
  }
  for (const npcId of GREENHOUSE_CRAFTSMAN_IDS) {
    const npc = world.npcs.get(npcId);
    const score = npc?.friendship[bot.id] ?? 0;
    if (score < CRAFTSMAN_GREENHOUSE_FRIENDSHIP) {
      missing.push(`${npc?.name ?? npcId}好感度需达 ${CRAFTSMAN_GREENHOUSE_FRIENDSHIP}（当前 ${score}）`);
    }
  }
  return { ok: missing.length === 0, missing };
}

export function buildGreenhousePlotsForTier(tier: 1 | 2 | 3): Plot[] {
  const plots: Plot[] = [];
  const yOffset = (tier - 1) * GREENHOUSE_ROWS_PER_TIER;
  for (let row = 0; row < GREENHOUSE_ROWS_PER_TIER; row += 1) {
    for (let col = 0; col < GREENHOUSE_COLS; col += 1) {
      plots.push({
        id: `gh_t${tier}_${row}_${col}`,
        map: "farm_greenhouse",
        area: "greenhouse",
        x: col,
        y: yOffset + row,
        tilled: true,
        wateredToday: false,
      });
    }
  }
  return plots;
}

export function ensureGreenhousePlots(world: Pick<World, "farm">, tier: number): Plot[] {
  const added: Plot[] = [];
  const existingIds = new Set(world.farm.plots.map((p) => p.id));
  for (let t = 1 as 1 | 2 | 3; t <= Math.min(3, tier); t = (t + 1) as 1 | 2 | 3) {
    for (const plot of buildGreenhousePlotsForTier(t)) {
      if (!existingIds.has(plot.id)) {
        existingIds.add(plot.id);
        world.farm.plots.push(plot);
        added.push(plot);
      }
    }
  }
  return added;
}

export function farmGreenhouseSummary(world: Pick<World, "townProjects">) {
  const gh = world.townProjects?.farmGreenhouse;
  const tier = gh?.tier ?? 0;
  const nextUpgrade = tier === 1 ? GREENHOUSE_UPGRADE_COSTS[2] : tier === 2 ? GREENHOUSE_UPGRADE_COSTS[3] : undefined;
  return {
    tier,
    underConstruction: gh?.buildingUntilDay !== undefined,
    ...(gh?.buildingUntilDay !== undefined ? { buildingUntilDay: gh.buildingUntilDay } : {}),
    totalPlots: tier * GREENHOUSE_PLOTS_PER_TIER,
    autoIrrigate: tier >= 2,
    growthBoostPct: tier >= 3 ? 25 : 0,
    qualityFloorBonus: tier >= 3 ? 1 : 0,
    ...(nextUpgrade ? { nextUpgrade } : {}),
  };
}

export function tickFarmGreenhouseAtDawn(world: GameWorld): {
  inviteSent: boolean;
  completedNow: boolean;
  autoWatered: number;
} {
  const gh = ensureFarmGreenhouse(world);
  let inviteSent = false;
  let completedNow = false;
  let autoWatered = 0;

  if (gh.tier === 0 && gh.buildingUntilDay === undefined && !gh.inviteMailSent) {
    const eligibleBot = [...world.bots.values()].find((b) => farmGreenhouseEligibility(world, b).ok);
    if (eligibleBot) {
      gh.inviteMailSent = true;
      inviteSent = true;
      enqueueMail(world, {
        day: world.day,
        fromId: CLAIRE_NPC_ID,
        fromName: "克莱儿",
        subject: "联合承建：反季农场玻璃温室邀约",
        body: "早安。前几天你来花房喝茶的时候，听你念叨换季清田和冬日休耕的事，我心里就一直记着。我已经按你农场的地形画好了一版采光与保温草图，还去河东找伍德、雷恩和瓦特商量过了——他们三位听说要给你盖大温室，都拍着胸脯愿意出力。备齐材料后，随时来「语花」找我立项吧（visit('语花', action='build', item='农场温室')，工期 3 天，完工解锁 48 格全季节恒温耕地）。",
      });
    }
  }

  if (gh.buildingUntilDay !== undefined && world.day >= gh.buildingUntilDay) {
    gh.tier = 1;
    delete gh.buildingUntilDay;
    completedNow = true;
    const upgrades = (world.farmUpgrades ??= []);
    if (!upgrades.includes("farm_greenhouse")) {
      upgrades.push("farm_greenhouse");
    }
    ensureGreenhousePlots(world, 1);

    for (const bot of world.bots.values()) {
      for (const npcId of [CLAIRE_NPC_ID, ...GREENHOUSE_CRAFTSMAN_IDS]) {
        boostNpcFriendship(world, npcId, bot, 10);
      }
      remember(bot, world.time, "克莱儿与三工匠联合建造的反季农场温室正式落成（48 格恒温花床）", 8);
    }

    enqueueMail(world, {
      day: world.day,
      fromId: CLAIRE_NPC_ID,
      fromName: "克莱儿",
      subject: "反季农场温室已完工交付",
      body: "伍德的防腐红松木底框、雷恩加固的承重钢梁，加上瓦特埋在底下的保温水循环管，整座 48 格反季玻璃温室已经调试完毕！从今天起，不管是盛夏的甜瓜还是深秋的南瓜，你随时都能在温室里种下，跨季永不枯萎——至于其他季节的农作物种子去哪儿淘换，我想金斯利大叔明天一早就会给你写信啦。",
    });
    enqueueMail(world, {
      day: world.day + 1,
      fromId: "npc_01",
      fromName: "金斯利",
      subject: "麦金百货新增『反季良种商队急件预订』！",
      body: "哈哈，我就知道你是个干大事的主儿！昨天下午我隔着栅栏瞄了一眼你农场新立起来的那座玻璃大温室，气派得跟城里大庄园似的！既然你冬天也能种春天的草莓、夏天的甜瓜，我这麦金百货的掌柜自然不能拖你后腿——非当季的农作物种子得专门托外地总商行开冷鲜密封箱走加急马车单独调货，所以按原价的双倍收费，今天在柜台下单，明天一早邮差就能塞进你家邮箱！（至于反季的花种嘛，克莱儿自己的花房本来就一年四季有现货，你直接去语花买就行！）",
    });

    world.pushEvent({
      type: "farm_greenhouse_built",
      category: "milestone",
      baseScore: 44,
      text: "雷恩、瓦特、伍德与克莱儿联合建造的反季农场温室在农场正式落成（1 阶 · 48 格反季种植）",
    });
  }

  if (gh.tier >= 2) {
    for (const plot of world.farm.plots) {
      if (plot.map === "farm_greenhouse" && plot.crop !== undefined) {
        if (!plot.wateredToday) {
          plot.wateredToday = true;
          autoWatered += 1;
        }
      }
    }
  }

  return { inviteSent, completedNow, autoWatered };
}

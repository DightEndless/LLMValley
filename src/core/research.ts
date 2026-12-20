import type {
  Bot,
  BotResearchState,
  ResearchDomain,
  ResearchProgress,
  ResearchSpecId,
  World,
} from "../types.ts";
import { remember } from "./memory.ts";
import { enqueueMail } from "./mailbox.ts";
import { isProjectCompleted } from "./town-projects.ts";
import { WATT_ENGINEERING_MAILS } from "../data/story-copy.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 图书馆四科 3 阶研究体系、星级品质增益与流派重选
// ============================================================

export interface ResearchDomainMeta {
  id: ResearchDomain;
  name: string;
  requiresLibrary: boolean;
  hasBranches: boolean;
  desc: string;
}

export const RESEARCH_DOMAINS: readonly ResearchDomainMeta[] = [
  {
    id: "farming_ranch",
    name: "农牧科",
    requiresLibrary: false,
    hasBranches: true,
    desc: "耕作、收获与照料鸡牛攒进度；1/2 阶提升农牧原生星级，3 阶结题选农产精酿或牧场精酿",
  },
  {
    id: "fishing",
    name: "渔业科",
    requiresLibrary: false,
    hasBranches: true,
    desc: "手钓与收鱼笼攒进度；1/2 阶提升渔获星级，3 阶结题选深海钓手或渔场管事",
  },
  {
    id: "mining",
    name: "矿脉科",
    requiresLibrary: false,
    hasBranches: true,
    desc: "露天挖矿与下井战斗攒进度；1/2 阶各 +25% 挖掘效率并补强战斗四维，3 阶选矿脉勘探或地窟行者",
  },
  {
    id: "engineering",
    name: "工程科",
    requiresLibrary: true,
    hasBranches: false,
    desc: "翻新图书馆后显现；做机器、洒水器与收成品攒进度，按 1/2/3 阶解锁不同等级科技配方",
  },
];

export const LEVEL_THRESHOLDS = [0, 120, 320, 650] as const;
export const RESPEC_COST = 5000;

export interface ResearchSpecDef {
  id: ResearchSpecId;
  domain: Exclude<ResearchDomain, "engineering">;
  name: string;
  aliases: readonly string[];
  desc: string;
}

export const RESEARCH_SPECS: readonly ResearchSpecDef[] = [
  {
    id: "crop_artisan",
    domain: "farming_ranch",
    name: "种植精酿",
    aliases: ["crop_artisan", "农牧a", "种植精酿", "丰产农法"],
    desc: "全农场收获作物 +1 星，作物加工品（果酱/腌菜/风干菌菇/风干蕨菜）+2 星（多人可叠加）",
  },
  {
    id: "ranch_artisan",
    domain: "farming_ranch",
    name: "牧场精酿",
    aliases: ["ranch_artisan", "农牧b", "牧场精酿", "牧场巧手"],
    desc: "全农场蛋奶收获 +1 星，牧产品加工品（蛋黄酱/手工奶酪）+2 星（多人可叠加）",
  },
  {
    id: "deep_angler",
    domain: "fishing",
    name: "深海钓手",
    aliases: ["deep_angler", "渔业a", "深海钓手"],
    desc: "手钓省 30% 体力、稀有鱼咬钩提升，手钓鱼获再 +1 星、风干海鱼 +1 星",
  },
  {
    id: "trap_master",
    domain: "fishing",
    name: "渔场管事",
    aliases: ["trap_master", "渔业b", "渔场管事"],
    desc: "海洋/淡水鱼笼每 2 级额外多捕 1 条鱼（纯走量）",
  },
  {
    id: "ore_prospector",
    domain: "mining",
    name: "矿脉勘探",
    aliases: ["ore_prospector", "矿脉a", "矿脉勘探"],
    desc: "露天挖矿与矿洞矿石产出效率额外 +50%",
  },
  {
    id: "delve_warden",
    domain: "mining",
    name: "地窟行者",
    aliases: ["delve_warden", "矿脉b", "地窟行者"],
    desc: "常驻攻+4 / 防+3 / 敏+2 / 抗+5，且魔塔战斗每战胜 1 只魔物额外回血 +4",
  },
];

export const ENGINEERING_TECH_TIERS = [
  { level: 1, id: "precision_slot_module", name: "工坊料仓、自动收集与喂食器", desc: "解锁石磨坊、瓦特工坊料仓容器、畜舍/鱼笼自动收集器与鸡舍/牛棚自动喂食器" },
  { level: 2, id: "efficiency_press_module", name: "产线调度中枢与硬件组装", desc: "解锁产线调度中枢、自动料理机与机器间接料" },
  { level: 3, id: "automation_hub_blueprint", name: "田间自动收割机与星级分流", desc: "解锁农田自动收割挂点与高星直出货分流规则" },
] as const;

export function defaultBotResearch(): BotResearchState {
  return {
    farming_ranch: { xp: 0, level: 0 },
    fishing: { xp: 0, level: 0 },
    mining: { xp: 0, level: 0 },
    engineering: { xp: 0, level: 0 },
  };
}

export function levelForXp(xp: number): 0 | 1 | 2 | 3 {
  if (xp >= LEVEL_THRESHOLDS[3]) return 3;
  if (xp >= LEVEL_THRESHOLDS[2]) return 2;
  if (xp >= LEVEL_THRESHOLDS[1]) return 1;
  return 0;
}

export function normalizeBotResearch(raw: unknown): BotResearchState {
  const base = defaultBotResearch();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Record<ResearchDomain, Partial<ResearchProgress>>>;
  for (const domain of ["farming_ranch", "fishing", "mining", "engineering"] as const) {
    const entry = r[domain];
    if (!entry || typeof entry !== "object") continue;
    const xp = typeof entry.xp === "number" && Number.isFinite(entry.xp) && entry.xp >= 0 ? Math.floor(entry.xp) : 0;
    const computedLevel = levelForXp(xp);
    const savedLevel = typeof entry.level === "number" && entry.level >= 0 && entry.level <= 3 ? (Math.floor(entry.level) as 0 | 1 | 2 | 3) : 0;
    const level = Math.max(computedLevel, savedLevel) as 0 | 1 | 2 | 3;
    const spec = typeof entry.spec === "string" && RESEARCH_SPECS.some((s) => s.id === entry.spec && s.domain === domain)
      ? (entry.spec as ResearchSpecId)
      : undefined;
    base[domain] = { xp, level, ...(spec ? { spec } : {}) };
  }
  return base;
}

export function ensureBotResearch(bot: Pick<Bot, "research">): BotResearchState {
  return (bot.research ??= defaultBotResearch());
}

export function grantResearchXp(
  world: GameWorld,
  bot: Bot,
  domain: ResearchDomain,
  baseAmount: number,
  at = world.time,
): { gained: number; leveledUp: boolean; newLevel: 0 | 1 | 2 | 3 } {
  const libDone = isProjectCompleted(world, "rebuild_library");
  if (domain === "engineering" && !libDone) {
    const st = ensureBotResearch(bot)[domain];
    return { gained: 0, leveledUp: false, newLevel: st.level };
  }
  const st = ensureBotResearch(bot)[domain];
  const gained = Math.max(1, Math.round(baseAmount * (libDone ? 1.25 : 1)));
  const prev = st.level;
  st.xp += gained;
  st.level = Math.max(st.level, levelForXp(st.xp)) as 0 | 1 | 2 | 3;
  const leveledUp = st.level > prev;
  if (leveledUp) {
    const meta = RESEARCH_DOMAINS.find((d) => d.id === domain)!;
    const hint = st.level === 3
      ? (meta.hasBranches
          ? (libDone ? "已达满阶，可前往图书馆找薇拉结题选定流派！" : "已达满阶，待图书馆翻新后即可找薇拉结题选流派")
          : "已解锁全部 3 阶工程科技配方！")
      : `当前可享 ${st.level} 阶研究加成`;
    const msg = `${meta.name}研究升至 ${st.level} 阶（${hint}）`;
    remember(bot, at, msg, 7);
    world.log("narration", msg, bot.name);
    if (domain === "engineering") {
      for (let lv = prev + 1; lv <= st.level; lv++) {
        if (lv === 1 || lv === 2 || lv === 3) {
          const mail = WATT_ENGINEERING_MAILS[lv];
          const alreadyQueued = (world.mailbox ?? []).some((m) => m.fromId === "npc_06" && m.subject === mail.subject);
          if (!alreadyQueued) {
            enqueueMail(world, {
              day: world.day + 1,
              fromId: "npc_06",
              fromName: "瓦特",
              subject: mail.subject,
              body: mail.body,
            });
          }
        }
      }
    }
  }
  return { gained, leveledUp, newLevel: st.level };
}

export function findResearchSpec(query: string): ResearchSpecDef | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return RESEARCH_SPECS.find((s) =>
    s.id === q || s.name.toLowerCase() === q || s.aliases.some((a) => a.toLowerCase() === q));
}

export function farmProduceStarBonus(
  world: Pick<World, "bots">,
  category: "crop" | "livestock",
): number {
  const bots = [...world.bots.values()];
  // 1/2 阶：多人不叠加，取最高阶段（1 阶 +1 星，2 阶+ +2 星）
  const maxLevel = bots.reduce((mx, b) => Math.max(mx, b.research?.farming_ranch.level ?? 0), 0);
  const tierBonus = Math.min(2, maxLevel);
  // 3 阶：多人可叠加 +1 星
  const targetSpec: ResearchSpecId = category === "crop" ? "crop_artisan" : "ranch_artisan";
  const specCount = bots.filter((b) => b.research?.farming_ranch.spec === targetSpec).length;
  return Math.min(5, tierBonus + specCount);
}

const CROP_ARTISAN_IDS = new Set([
  "flour",
  "fruit_jam",
  "pickled_veggie",
  "dried_mushroom",
  "dried_fern",
  "dried_fruit",
  "dried_veggie",
  "cold_pressed_juice",
  "veggie_juice",
  "pressed_oil",
  "floral_oil",
  "dried_flowers",
  "simmered_fruit_syrup",
  "simmered_veggie_sauce",
]);
const RANCH_ARTISAN_IDS = new Set(["mayonnaise", "artisan_cheese", "jerky", "wool_cloth", "down_cloth"]);
const FISH_ARTISAN_IDS = new Set([
  "dried_fish",
  "refined_fish_oil",
  "simmered_stock_jelly",
  "caviar",
]);

export function isArtisanOutputId(outputId: string): boolean {
  return CROP_ARTISAN_IDS.has(outputId) || RANCH_ARTISAN_IDS.has(outputId) || FISH_ARTISAN_IDS.has(outputId);
}

export function artisanStarBonus(world: Pick<World, "bots">, outputId: string): number {
  const bots = [...world.bots.values()];
  if (CROP_ARTISAN_IDS.has(outputId)) {
    const count = bots.filter((b) => b.research?.farming_ranch.spec === "crop_artisan").length;
    return Math.min(5, count * 2);
  }
  if (RANCH_ARTISAN_IDS.has(outputId)) {
    const count = bots.filter((b) => b.research?.farming_ranch.spec === "ranch_artisan").length;
    return Math.min(5, count * 2);
  }
  if (FISH_ARTISAN_IDS.has(outputId)) {
    const count = bots.filter((b) => b.research?.fishing.spec === "deep_angler").length;
    return Math.min(5, count);
  }
  return 0;
}

export function fishingStarBonus(bot: Pick<Bot, "research">, baitId?: string): number {
  const f = bot.research?.fishing;
  const level = f?.level ?? 0;
  const tier = Math.min(2, level);
  const spec = f?.spec === "deep_angler" ? 1 : 0;
  const bait = level >= 1 && baitId === "bait_sea_lure" ? 1 : 0;
  return Math.min(5, tier + spec + bait);
}

export function trapBonusCount(world: Pick<World, "bots">, trapLevel: number): number {
  if (trapLevel < 2) return 0;
  const hasMaster = [...world.bots.values()].some((b) => b.research?.fishing.spec === "trap_master");
  return hasMaster ? Math.floor(trapLevel / 2) : 0;
}

export function miningYieldMultiplier(bot: Pick<Bot, "research">): number {
  const m = bot.research?.mining;
  const tier = Math.min(2, m?.level ?? 0);
  const spec = m?.spec === "ore_prospector" ? 0.5 : 0;
  return 1 + tier * 0.25 + spec;
}

export function miningCombatBonus(bot: Pick<Bot, "research">): {
  atk: number;
  def: number;
  agi: number;
  res: number;
  healOnWin: number;
} {
  const m = bot.research?.mining;
  const tier = Math.min(2, m?.level ?? 0);
  const base = tier === 0
    ? { atk: 0, def: 0, agi: 0, res: 0, healOnWin: 0 }
    : tier === 1
      ? { atk: 2, def: 1, agi: 1, res: 2, healOnWin: 0 }
      : { atk: 4, def: 2, agi: 2, res: 4, healOnWin: 0 };
  if (m?.spec === "delve_warden") {
    return {
      atk: base.atk + 4,
      def: base.def + 3,
      agi: base.agi + 2,
      res: base.res + 5,
      healOnWin: 4,
    };
  }
  return base;
}

export function engineeringTechUnlocked(bot: Pick<Bot, "research">) {
  const lvl = bot.research?.engineering.level ?? 0;
  return ENGINEERING_TECH_TIERS.filter((t) => lvl >= t.level);
}

export function researchSummary(world: Pick<World, "townProjects">, bot: Pick<Bot, "research">) {
  const libDone = isProjectCompleted(world, "rebuild_library");
  const res = bot.research ?? defaultBotResearch();
  return {
    libraryRenovated: libDone,
    domains: RESEARCH_DOMAINS
      .filter((d) => !d.requiresLibrary || libDone)
      .map((d) => {
        const p = res[d.id];
        const nextThreshold = p.level < 3 ? LEVEL_THRESHOLDS[p.level + 1] : undefined;
        const specDef = p.spec ? RESEARCH_SPECS.find((s) => s.id === p.spec) : undefined;
        return {
          id: d.id,
          name: d.name,
          level: p.level,
          xp: p.xp,
          ...(nextThreshold !== undefined ? { nextLevelXp: nextThreshold } : {}),
          ...(specDef ? { spec: { id: specDef.id, name: specDef.name, desc: specDef.desc } } : {}),
          ...(d.id === "engineering" ? { unlockedTechs: engineeringTechUnlocked(bot).map((t) => t.name) } : {}),
        };
      }),
    appraisals: [...(world.townProjects?.libraryAppraisals ?? [])],
  };
}

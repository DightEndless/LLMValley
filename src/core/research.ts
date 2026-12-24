import type {
  Bot,
  BotResearchState,
  ResearchDomain,
  ResearchProgress,
  ResearchSpecId,
  World,
} from "../types.ts";
import { trained } from "./talent-effects.ts";
import { remember } from "./memory.ts";
import { enqueueMail } from "./mailbox.ts";
import { isProjectCompleted } from "./town-projects.ts";
import { WATT_ENGINEERING_MAILS } from "../data/story-copy.ts";
import type { GameWorld } from "./world.ts";

// ============================================================
// 图书馆研究：三级选流派，五级选大师。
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
    desc: "耕作与畜牧，1阶省体力，2阶原产品升星",
  },
  {
    id: "fishing",
    name: "渔业科",
    requiresLibrary: false,
    hasBranches: true,
    desc: "手钓与养殖，1阶省体力，2阶鱼获升星",
  },
  {
    id: "mining",
    name: "矿脉科",
    requiresLibrary: false,
    hasBranches: true,
    desc: "采矿与施工，1阶省体力，2阶采矿增产20%",
  },
  {
    id: "nature", name: "博物学", requiresLibrary: false, hasBranches: true,
    desc: "赶海、巡林和山区探索积累心得",
  },
  {
    id: "adventure", name: "冒险学", requiresLibrary: false, hasBranches: true,
    desc: "冒险战斗与奇遇积累心得",
  },
  {
    id: "engineering",
    name: "工程科",
    requiresLibrary: true,
    hasBranches: true,
    desc: "翻新图书馆后显现；做机器、洒水器与收成品攒进度，按 1/2/3 阶解锁不同等级科技配方",
  },
];

export const LEVEL_THRESHOLDS = [0, 120, 320, 650, 1200, 2000] as const;
export const RESPEC_COST = 3000;
export const MASTERY_COST = 1000;
export const MASTERIES = [
  {id: "harvest",spec: "crop_artisan",name: "丰收之手",desc: "额外概率升至25%"},
  {id: "sprout",spec: "crop_artisan",name: "催青育苗",desc: "生长周期缩短20%，至少一天"},
  {id: "breeder",spec: "ranch_artisan",name: "育肥专家",desc: "幼年成长+50%、出栏肉+20%"},
  {id: "pasture",spec: "ranch_artisan",name: "四季牧歌",desc: "同种日常产品每4赠1"},
  {id: "wave",spec: "deep_angler",name: "逐浪者",desc: "更容易钓到稀有鱼"},
  {id: "fresh",spec: "deep_angler",name: "鲜鱼鉴赏家",desc: "手钓固定加一星"},
  {id: "aqua",spec: "trap_master",name: "水产专家",desc: "养殖进度加成升至0.5、出栏升一星"},
  {id: "catch",spec: "trap_master",name: "捕捞专家",desc: "笼捕另加等级的20%，余数跨日"},
  {id: "bounty",spec: "gatherer",name: "满载而归",desc: "额外概率升至45%"},
  {id: "rare",spec: "gatherer",name: "慧眼识珍",desc: "提升稀有发现权重"},
  {id: "roam",spec: "observer",name: "山谷漫游者",desc: "探索耗时减免升至25%"},
  {id: "surprise",spec: "observer",name: "柳暗花明",desc: "更多惊喜和新见闻，不影响彩蛋"},
  {id: "vein",spec: "ore_prospector",name: "寻脉人",desc: "每区每轮发现一次隐藏矿量"},
  {id: "echo",spec: "ore_prospector",name: "大地之耳",desc: "岔路听到未探支路的环境线索"},
  {id: "tunnel",spec: "delve_warden",name: "矿道开拓者",desc: "每区每轮修一条共享近路"},
  {id: "forge",spec: "delve_warden",name: "井下工坊",desc: "营地冶炼或制作补给"},
  {id: "breaker",spec: "slayer",name: "破敌",desc: "对首领额外增伤15%"},
  {id: "pursue",spec: "slayer",name: "乘胜追击",desc: "胜利回4健康3体力"},
  {id: "survive",spec: "explorer",name: "绝境求生",desc: "战败损失减少30%，仍撤离"},
  {id: "trek",spec: "explorer",name: "长途跋涉",desc: "探索移动耗时减少15%"},
  {id: "premium",spec: "food_engineer",name: "精品工艺",desc: "加工固定加两星"},
  {id: "batch",spec: "food_engineer",name: "批量生产",desc: "同类加工每五份多一份"},
  {id: "speed",spec: "automation_engineer",name: "高速流水线",desc: "自动加工耗时减免升至25%"},
  {id: "hub_expert",spec: "automation_engineer",name: "中枢专家",desc: "全场托管槽位增加30%，维护费降低25%"},
] as const;

export interface ResearchSpecDef {
  id: ResearchSpecId;
  domain: ResearchDomain;
  name: string;
  aliases: readonly string[];
  desc: string;
}

export const RESEARCH_SPECS: readonly ResearchSpecDef[] = [
  {id: "crop_artisan",domain: "farming_ranch",name: "种植师",desc: "收获额外一份概率10%，四阶作物再升一星",aliases: ["crop_artisan","种植师","农牧a","种植精酿","丰产农法"]},
  {id: "ranch_artisan",domain: "farming_ranch",name: "畜牧师",desc: "喂养恢复+25%，四阶幼年成长+20%、畜产品再升一星",aliases: ["ranch_artisan","畜牧师","农牧b","牧场精酿","牧场巧手"]},
  {id: "deep_angler",domain: "fishing",name: "深海钓手",desc: "提高咬钩率，四阶手钓省25%体力",aliases: ["deep_angler","深海钓手","渔业a"]},
  {id: "trap_master",domain: "fishing",name: "渔场管事",desc: "鱼笼每两级多一条，四阶养殖进度每日+0.25",aliases: ["trap_master","渔场管事","渔业b"]},
  {id: "gatherer",domain: "nature",name: "采集者",desc: "普通收获额外一份概率15%，四阶25%",aliases: ["gatherer","采集者"]},
  {id: "observer",domain: "nature",name: "自然观察家",desc: "提高惊喜概率，四阶优先近期未读见闻",aliases: ["observer","自然观察家"]},
  {id: "ore_prospector",domain: "mining",name: "地质勘探师",desc: "察看相邻矿量，四阶共享带日期的勘察记录",aliases: ["ore_prospector","地质勘探师","矿脉a","矿脉勘探"]},
  {id: "delve_warden",domain: "mining",name: "矿务工程师",desc: "施工省30%时间和25%体力，四阶增强营地休整",aliases: ["delve_warden","矿务工程师","矿脉b","地窟行者"]},
  {id: "slayer",domain: "adventure",name: "讨伐者",desc: "最终伤害加成升至10%，四阶胜利回血2",aliases: ["slayer","讨伐者"]},
  {id: "explorer",domain: "adventure",name: "探险家",desc: "非战斗行动省15%体力，四阶冒险进食恢复+15%",aliases: ["explorer","探险家"]},
  {id: "food_engineer",domain: "engineering",name: "食品工艺师",desc: "食品加工固定加一星，四阶加工耗时减15%",aliases: ["food_engineer","食品工艺师"]},
  {id: "automation_engineer",domain: "engineering",name: "自动化工程师",desc: "自动加工耗时减10%，四阶料仓扩容25%",aliases: ["automation_engineer","自动化工程师"]},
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
    nature: { xp: 0, level: 0 },
    adventure: { xp: 0, level: 0 },
    engineering: { xp: 0, level: 0 },
  };
}

export function levelForXp(xp: number): ResearchProgress["level"] {
  if (xp >= LEVEL_THRESHOLDS[5]) return 5;
  if (xp >= LEVEL_THRESHOLDS[4]) return 4;
  if (xp >= LEVEL_THRESHOLDS[3]) return 3;
  if (xp >= LEVEL_THRESHOLDS[2]) return 2;
  if (xp >= LEVEL_THRESHOLDS[1]) return 1;
  return 0;
}

export function normalizeBotResearch(raw: unknown): BotResearchState {
  const base = defaultBotResearch();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Record<ResearchDomain, Partial<ResearchProgress>>>;
  for (const {id:domain} of RESEARCH_DOMAINS) {
    const entry = r[domain];
    if (!entry || typeof entry !== "object") continue;
    const xp = typeof entry.xp === "number" && Number.isFinite(entry.xp) && entry.xp >= 0 ? Math.floor(entry.xp) : 0;
    const computedLevel = levelForXp(xp);
    const savedLevel = typeof entry.level === "number" && entry.level >= 0 && entry.level <= 5 ? Math.floor(entry.level) : 0;
    const level = Math.max(computedLevel, savedLevel) as ResearchProgress["level"];
    const spec = level >= 3 && RESEARCH_SPECS.some((s) => s.id === entry.spec && s.domain === domain)
      ? (entry.spec as ResearchSpecId)
      : undefined;
    base[domain] = { xp, level, ...(spec ? { spec } : {}) };
    if(level===5 && MASTERIES.some(m=>m.spec===spec && m.id===entry.mastery)) base[domain].mastery=entry.mastery;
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
): { gained: number; leveledUp: boolean; newLevel: ResearchProgress["level"] } {
  const libDone = isProjectCompleted(world, "rebuild_library");
  if (domain === "engineering" && !libDone) {
    const st = ensureBotResearch(bot)[domain];
    return { gained: 0, leveledUp: false, newLevel: st.level };
  }
  const st = ensureBotResearch(bot)[domain];
  const gained = Math.max(1, Math.round(baseAmount * (libDone ? 1.25 : 1)));
  const prev = st.level;
  st.xp += gained;
  st.level = Math.max(st.level, levelForXp(st.xp)) as ResearchProgress["level"];
  const leveledUp = st.level > prev;
  if (leveledUp) {
    const meta = RESEARCH_DOMAINS.find((d) => d.id === domain)!;
    const hint = st.level >= 3 && !st.spec && RESEARCH_SPECS.some(s=>s.domain===domain)
      ? (libDone ? "可到图书馆找薇拉选流派" : "翻新图书馆后可选流派")
      : st.level===5 && MASTERIES.some(m=>m.spec===st.spec) ? "可到图书馆选大师能力" : "已记录新的研究心得";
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
  const target = category==="crop"?"crop_artisan":"ranch_artisan";
  const base=[...world.bots.values()].some(b=>(b.research?.farming_ranch.level??0)>=2);
  return Number(base)+Number(trained(world,"farming_ranch",target,4));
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
  if(!isArtisanOutputId(outputId))return 0;
  return trained(world,"engineering","premium")?2:Number(trained(world,"engineering","food_engineer"));
}

export function fishingStarBonus(bot: Pick<Bot, "research">, baitId?: string): number {
  const f = bot.research?.fishing;
  const level = f?.level ?? 0;
  const tier = Number(level>=2);
  const spec = f?.mastery === "fresh" ? 1 : 0;
  const bait = level >= 1 && baitId === "bait_sea_lure" ? 1 : 0;
  return Math.min(5, tier + spec + bait);
}

export function trapBonusCount(world: Pick<World, "bots">, trapLevel: number): number {
  if (trapLevel < 2) return 0;
  const hasMaster = [...world.bots.values()].some((b) => b.research?.fishing.spec === "trap_master");
  return hasMaster ? Math.floor(trapLevel / 2) : 0;
}

export function miningYieldMultiplier(bot: Pick<Bot, "research">): number {
  return (bot.research?.mining.level??0)>=2 ? 1.2 : 1;
}

export function miningCombatBonus(bot: Pick<Bot, "research">): {
  atk: number;
  def: number;
  agi: number;
  res: number;
  healOnWin: number;
} {
  const a=bot.research?.adventure;
  return {atk:0,def:0,agi:0,res:0,healOnWin:a?.mastery==="pursue"?4:a?.spec==="slayer"&&a.level>=4?2:0};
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
        const nextThreshold = LEVEL_THRESHOLDS[p.level + 1];
        const mastery = MASTERIES.find(m=>m.id===p.mastery && m.spec===p.spec);
        const specDef = p.spec ? RESEARCH_SPECS.find((s) => s.id === p.spec) : undefined;
        return {
          id: d.id,
          name: d.name,
          level: p.level,
          xp: p.xp,
          ...(mastery ? {mastery} : {}),
          ...(nextThreshold !== undefined ? { nextLevelXp: nextThreshold } : {}),
          ...(specDef ? { spec: { id: specDef.id, name: specDef.name, desc: specDef.desc } } : {}),
          ...(d.id === "engineering" ? { unlockedTechs: engineeringTechUnlocked(bot).map((t) => t.name) } : {}),
        };
      }),
    appraisals: [...(world.townProjects?.libraryAppraisals ?? [])],
  };
}

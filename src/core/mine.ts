import { catalogItem, resourceItem } from "../data/items.ts";
import { miningCombatBonus, miningYieldMultiplier } from "./research.ts";
import { pickaxeSpec, toolLevel } from "./tool-levels.ts";
import { activeBotBuffs, findCulinaryRecipe, tryConsumeReviveElixir } from "./culinary.ts";
import type {
  Bot,
  GearState,
  Item,
  MineCombatReport,
  MineMonsterEncounter,
  MinePlaybackStep,
  Position,
} from "../types.ts";

export const MINE_ENTRANCE_POS: Position = { map: "mountain", x: 30, y: 11 };

export const WEAPON_TIERS = ["徒手防身", "铜剑", "铁剑", "精钢长剑", "高压铜巨剑", "黑曜战刃", "辉金圣剑"] as const;
export const RING_TIERS = ["未佩戴", "铜护戒", "铁护戒", "石英护佑戒", "高压铜护戒", "黑曜壁垒戒", "辉金穹顶戒"] as const;
/** 保留兼容导出别名；底层仍沿用 gear.armorLevel 存档字段 */
export const ARMOR_TIERS = RING_TIERS;

export interface GearUpgradeRecipe {
  slot: "weapon" | "armor";
  from: number;
  to: number;
  name: string;
  price: number;
  materials: Readonly<Record<string, number>>;
}

export const GEAR_UPGRADES: readonly GearUpgradeRecipe[] = [
  { slot: "weapon", from: 0, to: 1, name: "铜剑", price: 250, materials: { copper_bar: 2 } },
  { slot: "weapon", from: 1, to: 2, name: "铁剑", price: 550, materials: { iron_bar: 3 } },
  { slot: "weapon", from: 2, to: 3, name: "精钢长剑", price: 1100, materials: { iron_bar: 4, quartz: 2 } },
  { slot: "weapon", from: 3, to: 4, name: "高压铜巨剑", price: 8000, materials: { pressurized_copper_bar: 5, obsidian_core: 3 } },
  { slot: "weapon", from: 4, to: 5, name: "黑曜战刃", price: 18000, materials: { obsidian_alloy: 5, world_tree_resin: 3 } },
  { slot: "weapon", from: 5, to: 6, name: "辉金圣剑", price: 40000, materials: { lumen_gold_bar: 5, lumen_feather: 4 } },
  { slot: "armor", from: 0, to: 1, name: "铜护戒", price: 200, materials: { copper_bar: 2 } },
  { slot: "armor", from: 1, to: 2, name: "铁护戒", price: 500, materials: { iron_bar: 2 } },
  { slot: "armor", from: 2, to: 3, name: "石英护佑戒", price: 1000, materials: { iron_bar: 3, quartz: 2 } },
  { slot: "armor", from: 3, to: 4, name: "高压铜护戒", price: 7000, materials: { pressurized_copper_bar: 5, root_dew: 3, cowhide: 1 } },
  { slot: "armor", from: 4, to: 5, name: "黑曜壁垒戒", price: 16000, materials: { obsidian_alloy: 5, world_tree_resin: 3, sheepskin: 1 } },
  { slot: "armor", from: 5, to: 6, name: "辉金穹顶戒", price: 36000, materials: { lumen_gold_bar: 5, lumen_feather: 4, cowhide: 1, sheepskin: 1 } },
];

export function botGear(bot: Pick<Bot, "gear">): GearState {
  return {
    weaponLevel: bot.gear?.weaponLevel ?? 0,
    armorLevel: bot.gear?.armorLevel ?? 0,
  };
}

export function gearCostText(recipe: GearUpgradeRecipe): string {
  const mats = Object.entries(recipe.materials).map(([id, count]) => `${catalogItem(id)!.name}×${count}`);
  return [`${recipe.price} G`, ...mats].join(" + ");
}

export type MineZone = "浅岩铜脉区" | "幽蓝矿渊区" | "海底热泉区";

export interface MineFloorDef {
  floor: number;
  name: string;
  zone: MineZone;
  danger: number;
  minPickaxe: 1 | 2 | 3;
  minutes: number;
  energy: number;
  bossId?: string;
  loot: ReadonlyArray<{ id: string; count: number }>;
}

export const MINE_FLOORS: readonly MineFloorDef[] = [
  {
    floor: 1,
    name: "浅层矿道",
    zone: "浅岩铜脉区",
    danger: 1,
    minPickaxe: 1,
    minutes: 45,
    energy: 14,
    loot: [{ id: "copper_ore", count: 6 }, { id: "stone", count: 8 }, { id: "clay", count: 4 }],
  },
  {
    floor: 2,
    name: "铜脉矿坑",
    zone: "浅岩铜脉区",
    danger: 2,
    minPickaxe: 1,
    minutes: 48,
    energy: 15,
    loot: [{ id: "copper_ore", count: 8 }, { id: "iron_ore", count: 2 }, { id: "stone", count: 6 }, { id: "clay", count: 4 }],
  },
  {
    floor: 3,
    name: "暗岩深廊",
    zone: "浅岩铜脉区",
    danger: 3,
    minPickaxe: 2,
    minutes: 52,
    energy: 17,
    loot: [{ id: "iron_ore", count: 6 }, { id: "copper_ore", count: 4 }, { id: "quartz", count: 2 }, { id: "stone", count: 5 }, { id: "clay", count: 4 }],
  },
  {
    floor: 4,
    name: "晶簇石厅",
    zone: "浅岩铜脉区",
    danger: 4,
    minPickaxe: 2,
    minutes: 55,
    energy: 18,
    bossId: "boss_crystal_golem",
    loot: [{ id: "iron_ore", count: 8 }, { id: "quartz", count: 4 }, { id: "copper_ore", count: 4 }, { id: "stone", count: 4 }, { id: "clay", count: 4 }],
  },
  {
    floor: 5,
    name: "蓝晶初渊",
    zone: "幽蓝矿渊区",
    danger: 5,
    minPickaxe: 3,
    minutes: 58,
    energy: 20,
    loot: [{ id: "iron_ore", count: 4 }, { id: "quartz", count: 2 }, { id: "gold_ore", count: 1 }],
  },
  {
    floor: 6,
    name: "寒脉斜井",
    zone: "幽蓝矿渊区",
    danger: 6,
    minPickaxe: 3,
    minutes: 60,
    energy: 21,
    loot: [{ id: "iron_ore", count: 4 }, { id: "quartz", count: 3 }, { id: "gold_ore", count: 1 }],
  },
  {
    floor: 7,
    name: "幽光溶洞",
    zone: "幽蓝矿渊区",
    danger: 7,
    minPickaxe: 3,
    minutes: 62,
    energy: 22,
    loot: [{ id: "iron_ore", count: 5 }, { id: "gold_ore", count: 2 }, { id: "quartz", count: 2 }],
  },
  {
    floor: 8,
    name: "冰渊蟹巢",
    zone: "幽蓝矿渊区",
    danger: 8,
    minPickaxe: 3,
    minutes: 65,
    energy: 24,
    bossId: "boss_frost_crab",
    loot: [{ id: "gold_ore", count: 2 }, { id: "iron_ore", count: 5 }, { id: "quartz", count: 3 }],
  },
  {
    floor: 9,
    name: "热泉阶梯",
    zone: "海底热泉区",
    danger: 9,
    minPickaxe: 3,
    minutes: 68,
    energy: 25,
    loot: [{ id: "gold_ore", count: 3 }, { id: "iron_ore", count: 4 }, { id: "quartz", count: 3 }, { id: "deep_sea_ore", count: 1 }],
  },
  {
    floor: 10,
    name: "暗潮矿廊",
    zone: "海底热泉区",
    danger: 10,
    minPickaxe: 3,
    minutes: 70,
    energy: 26,
    loot: [{ id: "gold_ore", count: 3 }, { id: "iron_ore", count: 5 }, { id: "quartz", count: 4 }, { id: "deep_sea_ore", count: 1 }],
  },
  {
    floor: 11,
    name: "热液裂谷",
    zone: "海底热泉区",
    danger: 11,
    minPickaxe: 3,
    minutes: 72,
    energy: 28,
    loot: [{ id: "gold_ore", count: 4 }, { id: "iron_ore", count: 5 }, { id: "quartz", count: 4 }, { id: "deep_sea_ore", count: 1 }],
  },
  {
    floor: 12,
    name: "深海热泉穴",
    zone: "海底热泉区",
    danger: 12,
    minPickaxe: 3,
    minutes: 75,
    energy: 30,
    bossId: "boss_core_wyrm",
    loot: [{ id: "gold_ore", count: 5 }, { id: "iron_ore", count: 6 }, { id: "quartz", count: 5 }, { id: "deep_sea_ore", count: 2 }],
  },
];

export function mineFloorDef(floor: number): MineFloorDef | undefined {
  return MINE_FLOORS.find((entry) => entry.floor === floor);
}

/**
 * 保留基础函数给旧测试或简易估算使用。
 */
export function computeMineHpLoss(
  danger: number,
  weaponLevel: number,
  armorLevel: number,
  minutes: number,
): { ticks: number; perTick: number; total: number } {
  const ticks = Math.max(1, Math.ceil(minutes / 15));
  const perTick = Math.max(2, Math.round(danger * 7 - weaponLevel * 2.5 - armorLevel * 3.0));
  return { ticks, perTick, total: ticks * perTick };
}

export interface MineMonsterDef {
  id: string;
  name: string;
  zone: MineZone;
  isBoss: boolean;
  hp: number;
  atk: number;
  def: number;
  agi: number;
  damageType: "physical" | "elemental";
  skillName: string;
  skillDesc: string;
  dropId: string;
  dropCount: number;
}

export const MINE_MONSTERS: readonly MineMonsterDef[] = [
  {
    id: "cave_slime",
    name: "岩穴史莱姆",
    zone: "浅岩铜脉区",
    isBoss: false,
    hp: 20,
    atk: 7,
    def: 1,
    agi: 6,
    damageType: "physical",
    skillName: "粘液撞击",
    skillDesc: "以黏腻躯体冲击对手",
    dropId: "slime_gel",
    dropCount: 1,
  },
  {
    id: "rock_beetle",
    name: "铜甲岩虫",
    zone: "浅岩铜脉区",
    isBoss: false,
    hp: 22,
    atk: 8,
    def: 2,
    agi: 7,
    damageType: "physical",
    skillName: "硬壳顶撞",
    skillDesc: "倚仗硬壳进行钝击",
    dropId: "slime_gel",
    dropCount: 1,
  },
  {
    id: "boss_crystal_golem",
    name: "晶簇魔像",
    zone: "浅岩铜脉区",
    isBoss: true,
    hp: 58,
    atk: 16,
    def: 6,
    agi: 7,
    damageType: "physical",
    skillName: "晶刺震击",
    skillDesc: "每 3 回合震碎地面附带额外冲击",
    dropId: "slime_gel",
    dropCount: 3,
  },
  {
    id: "azure_jelly",
    name: "幽蓝水母",
    zone: "幽蓝矿渊区",
    isBoss: false,
    hp: 46,
    atk: 18,
    def: 5,
    agi: 11,
    damageType: "elemental",
    skillName: "蓝晶灼流",
    skillDesc: "释放低温元素脉冲（受抗性抵御）",
    dropId: "crystal_shard",
    dropCount: 1,
  },
  {
    id: "frost_spider",
    name: "霜甲洞蛛",
    zone: "幽蓝矿渊区",
    isBoss: false,
    hp: 52,
    atk: 20,
    def: 7,
    agi: 13,
    damageType: "physical",
    skillName: "冰丝突刺",
    skillDesc: "高速突袭掠过防线",
    dropId: "crystal_shard",
    dropCount: 1,
  },
  {
    id: "boss_frost_crab",
    name: "深渊晶蟹",
    zone: "幽蓝矿渊区",
    isBoss: true,
    hp: 96,
    atk: 25,
    def: 10,
    agi: 12,
    damageType: "elemental",
    skillName: "寒渊潮汐",
    skillDesc: "爆发深渊寒潮（受抗性显著减伤）",
    dropId: "crystal_shard",
    dropCount: 3,
  },
  {
    id: "magma_wisp",
    name: "炽流海灵",
    zone: "海底热泉区",
    isBoss: false,
    hp: 68,
    atk: 27,
    def: 8,
    agi: 15,
    damageType: "elemental",
    skillName: "热液灼流",
    skillDesc: "释放高温热液元素冲击（受抗性抵御）",
    dropId: "obsidian_core",
    dropCount: 1,
  },
  {
    id: "obsidian_guard",
    name: "热泉管虫",
    zone: "海底热泉区",
    isBoss: false,
    hp: 82,
    atk: 29,
    def: 13,
    agi: 13,
    damageType: "physical",
    skillName: "矿壳重撞",
    skillDesc: "以厚重矿化管壳进行近身撞击",
    dropId: "obsidian_core",
    dropCount: 1,
  },
  {
    id: "boss_core_wyrm",
    name: "海沟热泉鳗",
    zone: "海底热泉区",
    isBoss: true,
    hp: 135,
    atk: 34,
    def: 14,
    agi: 16,
    damageType: "elemental",
    skillName: "热泉喷流",
    skillDesc: "周期喷吐高温海底热泉（高抗性+料理增益大幅降损）",
    dropId: "obsidian_core",
    dropCount: 3,
  },
];

export function adventureDamage(stats:PlayerCombatStats, damage:number,boss:boolean){
  const amount=damage*(stats.outgoing??1)*(boss && stats.breaker?1.15:1);
  return Math.round(amount);
}
export interface PlayerCombatStats {
  outgoing?:number;
  incoming?:number;
  breaker?:boolean;
  style?: "双刃"|"战锤"|"长枪"|"旧长枪";
  atk: number;
  def: number;
  agi: number;
  res: number;
  healOnWin: number;
  mineShield: number;
  skills: string[];
  buffLabel?: string;
}

export function foodCombatBuff(itemId: string): { source: string; atk: number; def: number; agi: number; res: number } | undefined {
  const recipe = findCulinaryRecipe(itemId);
  const buff = recipe?.buff;
  if (!buff || (!buff.atk && !buff.def && !buff.agi && !buff.res)) return undefined;
  const name = catalogItem(itemId)?.name ?? recipe?.name ?? itemId;
  return {
    source: name,
    atk: buff.atk ?? 0,
    def: buff.def ?? 0,
    agi: buff.agi ?? 0,
    res: buff.res ?? 0,
  };
}

export function botCombatStats(
  bot: Pick<Bot, "gear" | "maxMineFloor" | "combatBuff" | "research"> & Partial<Pick<Bot, "foodBuff" | "drinkBuff" | "medicineBuff">>,
  day?: number,
  worldTreeStage = 0,
): PlayerCombatStats {
  const gear = botGear(bot);
  const cleared = Math.max(0, bot.maxMineFloor ?? 0);
  const treeTier = Math.max(0, Math.floor(worldTreeStage));
  const buffs = activeBotBuffs(bot, day);
  const miningBonus = miningCombatBonus(bot);

  const atk = 8 + gear.weaponLevel * 6 + Math.floor(cleared / 2) + treeTier * 3 + buffs.totals.atk + miningBonus.atk;
  const def = 3 + gear.armorLevel * 5 + Math.floor(cleared / 3) + treeTier * 2 + buffs.totals.def + miningBonus.def;
  const agi = 8 + gear.weaponLevel * 2 + Math.floor(cleared / 2) + treeTier * 1 + buffs.totals.agi + miningBonus.agi;
  const res = 2 + gear.armorLevel * 6 + Math.floor(cleared / 3) + treeTier * 3 + buffs.totals.res + miningBonus.res;

  const skills: string[] = [];
  if (gear.weaponLevel >= 1) skills.push("破甲斩");
  if (gear.armorLevel >= 1) skills.push("护戒壁垒");
  if (agi >= 12 || gear.weaponLevel >= 2) skills.push("连击");
  if (gear.armorLevel >= 3) skills.push("石英回春");
  if (miningBonus.healOnWin > 0) skills.push("地窟疗愈");
  if (treeTier >= 2) skills.push("根系汲取");
  if (treeTier >= 4) skills.push("树心重击");
  if (treeTier >= 6) skills.push("穹顶辉佑");
  if (buffs.totals.mineShield > 0) skills.push("热泉护盾");
  if (buffs.sources.length) skills.push(`增益(${buffs.sources.join("+")})`);

  const treeHeal = (treeTier >= 2 ? 2 + Math.floor(treeTier / 2) : 0) + (treeTier >= 6 ? 6 : 0);

  return {
    atk,
    def,
    agi,
    res,
    incoming:bot.research?.adventure.level?0.95:1,
    outgoing:bot.research?.adventure.spec==="slayer"?1.10:(bot.research?.adventure.level??0)>=2?1.05:1,
    breaker:bot.research?.adventure.mastery==="breaker",
    healOnWin: miningBonus.healOnWin + treeHeal + buffs.totals.healOnWin,
    mineShield: buffs.totals.mineShield,
    skills,
    ...(buffs.sources.length ? { buffLabel: buffs.sources.join("+") } : {}),
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function scaleMonsterForFloor(base: MineMonsterDef, floor: number): MineMonsterDef {
  // 同区略作阶梯递增，保持 1-3 层校验口径同时让每层有区分度
  const zoneStart = base.zone === "浅岩铜脉区" ? 1 : base.zone === "幽蓝矿渊区" ? 5 : 9;
  const offset = Math.max(0, floor - zoneStart);
  if (base.isBoss || offset === 0) return base;
  return {
    ...base,
    hp: base.hp + offset * 4,
    atk: base.atk + offset * 1,
    def: base.def + Math.floor(offset / 2),
    agi: base.agi + Math.floor(offset / 2),
  };
}

export function rollFloorMonsters(floor: number, day: number, botId: string): MineMonsterDef[] {
  const def = mineFloorDef(floor);
  if (!def) return [];
  const regulars = MINE_MONSTERS.filter((m) => m.zone === def.zone && !m.isBoss);
  const seed = hashSeed(`${day}:${floor}:${botId}`);
  const first = scaleMonsterForFloor(regulars[seed % regulars.length]!, floor);

  if (def.bossId) {
    const boss = MINE_MONSTERS.find((m) => m.id === def.bossId)!;
    return [first, boss];
  }
  if (floor === 1) {
    return [first];
  }
  const second = scaleMonsterForFloor(regulars[(seed >>> 3) % regulars.length]!, floor);
  return [first, second];
}

export function armedCombatStats(b:Bot,day:number,stage:number,weapon:import("../types.ts").MineWeapon){
  const stats=botCombatStats(b,day,stage);
  if(!b.gear?.weaponLevel){
    stats.atk+=weapon==="长剑"?2:weapon==="战锤"?4:1;
    stats.agi+=weapon==="双刃"?2:weapon==="长枪"?1:weapon==="战锤"?-2:0;
    if(weapon==="长枪")stats.style="旧长枪";
  }else if(weapon!=="长剑"){
    stats.style=weapon;
    stats.skills=stats.skills.filter(s=>s!=="破甲斩"&&s!=="连击");
    if(weapon==="双刃"){
      stats.agi+=3;
      stats.skills.push("连击");
    }
    if(weapon==="战锤")stats.agi-=3;
  }
  return stats;
}

export function strikeDamage(stats:PlayerCombatStats,def:number,round:number){
  const armor=stats.style==="战锤"?Math.floor(def*.45):def;
  const scale=stats.style==="双刃"?.95:stats.style==="长枪"?(round===1?1.6:.95):stats.style==="旧长枪"&&round===1?1.3:1;
  return Math.max(1,Math.round((stats.atk-armor)*scale));
}
export function encounterTraits(id:string|undefined,log:string[]){
  let last=0, shell=20, spores=false, exposed=false;
  return {
    first:(round:number,normal:boolean)=>id==="sun_hawk"&&round===1?false:normal,
    incoming(round:number,damage:number){
      if(id==="hollow_doll"){
        if(exposed){exposed=false;log.push("木偶露出的空心被击中。");return damage+10;}
        if(shell>0){
          const blocked=Math.min(shell,damage);
          shell-=blocked;
          exposed=shell===0;
          log.push(exposed?"木偶的空壳裂开了。":"木壳挡住了攻击。");
          return damage-blocked;
        }
      }
      if(last!==round){
        last=round;
        if(id==="lantern_cap"){spores=true;log.push("灯笼菌团抖出一蓬孢雾。");}
        if(id==="prism_butterfly"&&round%2===1){log.push("蝶翼折光，挡下部分攻击。");return Math.max(0,damage-12);}
      }
      return damage;
    },
    outgoing(round:number){
      if(spores){spores=false;return 3;}
      if(round===1){
        if(id==="sun_hawk")log.push("逐日白隼追日俯冲，抢先出击。");
        if(id==="twig_mantis")log.push("枯枝螳螂挥出折枝快斩。");
        if(id==="cloud_wool")log.push("云绵兽裹着厚云推挤过来。");
      }
      return 0;
    },
  };
}

export function simulateTowerBattle(
  stats: PlayerCombatStats,
  startHp: number,
  monster: Pick<MineMonsterDef, "name" | "isBoss" | "hp" | "atk" | "def" | "agi" | "damageType"> & {id?:string},
  actor?:string,
): { won: boolean; rounds: number; hpLost: number; hpAfter: number; skillsTriggered: string[]; roundLog?:string[] } {
  const roundLog:string[]=[];
  let playerHp = startHp;
  let monsterHp = monster.hp;
  let rounds = 0;
  const triggered = new Set<string>();
  const playerFirst = stats.agi >= monster.agi;
  const traits=encounterTraits(monster.id,roundLog);
  const hasArmorBreak = stats.skills.includes("破甲斩");
  const hasBarrier = stats.skills.includes("护戒壁垒");
  const hasDoubleStrike = stats.skills.includes("连击") && stats.agi >= monster.agi + (stats.style==="双刃"?1:3);
  const hasHeal = stats.skills.includes("石英回春");
  const hasRootDrain = stats.skills.includes("根系汲取");
  const hasHeartStrike = stats.skills.includes("树心重击");
  const hasCanopyBlessing = stats.skills.includes("穹顶辉佑");
  const hasGaleFollowUp = stats.skills.includes("疾风追击");
  const hasThunderBreak = stats.skills.includes("雷鸣破势");
  const hasThornCounter = stats.skills.includes("荆棘反刺");

  const playerStrike = (round: number) => {
    let dmg = strikeDamage(stats,monster.def,round);
    if (hasArmorBreak && round % 2 === 0) {
      dmg += Math.max(3, Math.floor(stats.atk * 0.35));
      triggered.add("破甲斩");
    }
    if (hasDoubleStrike && round % 2 === 1) {
      dmg += Math.max(2, Math.floor(dmg * 0.6));
      triggered.add("连击");
    }
    if (hasHeartStrike && round % 3 === 0) {
      dmg += Math.max(5, Math.floor(stats.atk * 0.5));
      triggered.add("树心重击");
    }
    if (hasGaleFollowUp && round % 3 === 0) {
      dmg += Math.max(2, Math.floor(dmg * 0.35));
      triggered.add("疾风追击");
    }
    if (hasThunderBreak && round === 2) {
      dmg += Math.max(4, Math.floor(stats.atk * 0.5));
      triggered.add("雷鸣破势");
    }
    monsterHp -= adventureDamage(stats,traits.incoming(round,dmg),monster.isBoss);
    if(actor){
      const moves=[hasArmorBreak&&round%2===0?"破甲斩":"",hasDoubleStrike&&round%2===1?"连击":"",hasHeartStrike&&round%3===0?"树心重击":""].filter(Boolean);
      if (hasGaleFollowUp && round % 3 === 0) moves.push("疾风追击");
      if (hasThunderBreak && round === 2) moves.push("雷鸣破势");
      roundLog.push("第"+round+"回合："+actor+(moves.length?"使出"+moves.join("、")+"，击中":"攻击")+monster.name+(monsterHp<=0?"，将其击倒":"")+"。");
    }
  };

  let shieldLeft = Math.max(0, stats.mineShield ?? 0);

  const monsterStrike = (round: number) => {
    const shieldBefore=shieldLeft;
    const mitigation = monster.damageType === "elemental" ? stats.res : stats.def;
    let dmg = Math.max(1, monster.atk - mitigation)+traits.outgoing(round);
    if (monster.isBoss && round % 3 === 0) {
      dmg += 3;
    }
    if(stats.style==="长枪"&&round===1)dmg=Math.max(1,Math.round(dmg*.8));
    if (hasBarrier && round === 1) {
      const mult = hasCanopyBlessing ? 0.85 : 0.45;
      const blocked = Math.max(3, Math.floor(mitigation * mult));
      dmg = Math.max(1, dmg - blocked);
      triggered.add("护戒壁垒");
      if (hasCanopyBlessing) triggered.add("穹顶辉佑");
    }
    if (shieldLeft > 0) {
      const absorbed = Math.min(shieldLeft, dmg);
      shieldLeft -= absorbed;
      dmg -= absorbed;
      triggered.add("热泉护盾");
    }
    playerHp -= Math.round(dmg*(stats.incoming??1));
    if (hasThornCounter && playerHp > 0 && monsterHp > 0) {
      const reflected = Math.max(1, Math.floor(stats.def * 0.3));
      monsterHp -= reflected;
      triggered.add("荆棘反刺");
    }
    if(actor)roundLog.push("第"+round+"回合："+monster.name+(monster.isBoss&&round%3===0?"发动震击，击中":"攻击")+actor+
      (hasBarrier&&round===1?"，护戒壁垒挡下部分攻击":"")+(shieldBefore>shieldLeft?"，热泉护盾吸收冲击":"")+
      (hasThornCounter&&playerHp>0?(monsterHp<=0?"，荆棘反刺将其击倒":"，荆棘反刺回敬"):"")+(playerHp<=0?"，"+actor+"倒下了":"")+"。");
    if (hasRootDrain && playerHp > 0 && playerHp < startHp) {
      playerHp = Math.min(startHp, playerHp + 2);
      if(actor)roundLog.push("第"+round+"回合："+actor+"触发根系汲取。");
      triggered.add("根系汲取");
    }
  };

  while (playerHp > 0 && monsterHp > 0 && rounds < 30) {
    rounds++;
    if (traits.first(rounds,playerFirst)) {
      playerStrike(rounds);
      if (monsterHp <= 0) break;
      monsterStrike(rounds);
    } else {
      monsterStrike(rounds);
      if (playerHp <= 0 || monsterHp <= 0) break;
      playerStrike(rounds);
    }
  }

  const won = monsterHp <= 0 && playerHp > 0;
  if (won && hasHeal && playerHp < startHp) {
    playerHp = Math.min(startHp, playerHp + 4);
    triggered.add("石英回春");
  }
  if (won && stats.healOnWin > 0 && playerHp < startHp) {
    playerHp = Math.min(startHp, playerHp + stats.healOnWin);
    triggered.add("地窟疗愈");
  }
  const hpAfter = Math.max(0, playerHp);
  if(actor&& !won)roundLog.push(actor+"撤退。");
  if(actor)for(const skill of ["石英回春","地窟疗愈"])if(triggered.has(skill))roundLog.push("战后："+actor+"触发"+skill+"。");
  return {
    ...(actor?{roundLog}:{}),
    won,
    rounds,
    hpLost: Math.max(0, startHp - hpAfter),
    hpAfter,
    skillsTriggered: [...triggered],
  };
}

export interface MineDelveResolution {
  report: MineCombatReport;
  lootItems: Item[];
  droppedStrangeSeed: boolean;
  revivedByElixir?: boolean;
}

export function resolveMineDelve(
  bot: Pick<Bot, "id" | "gear" | "maxMineFloor" | "combatBuff" | "hp" | "research"> & Partial<Pick<Bot, "bag" | "tools" | "foodBuff" | "drinkBuff" | "medicineBuff">>,
  floor: number,
  day: number,
  time: number,
  alreadyHasStrangeSeed: boolean,
  worldTreeStage = 0,
  allowPassiveRevive = true,
): MineDelveResolution {
  const def = mineFloorDef(floor)!;
  const gear = botGear(bot);
  const stats = botCombatStats(bot, day, worldTreeStage);
  const monsters = rollFloorMonsters(floor, day, bot.id);

  const hpBefore = Math.round(bot.hp);
  let curHp = hpBefore;
  const encounters: MineMonsterEncounter[] = [];
  const playback: MinePlaybackStep[] = [
    { kind: "enter", label: `进入第 ${floor} 层·${def.name}`, detail: `${def.zone}（危险度 ${def.danger}）` },
  ];
  const dropCounts = new Map<string, number>();

  for (const mon of monsters) {
    if (curHp <= 0) break;
    const res = simulateTowerBattle(stats, curHp, mon);
    curHp = res.hpAfter;
    const dropLabel = res.won ? `${catalogItem(mon.dropId)?.name ?? mon.dropId}×${mon.dropCount}` : undefined;
    if (res.won) {
      dropCounts.set(mon.dropId, (dropCounts.get(mon.dropId) ?? 0) + mon.dropCount);
    }
    encounters.push({
      id: mon.id,
      name: mon.name,
      isBoss: mon.isBoss,
      hp: mon.hp,
      atk: mon.atk,
      def: mon.def,
      agi: mon.agi,
      damageType: mon.damageType,
      skillName: mon.skillName,
      rounds: res.rounds,
      hpLost: res.hpLost,
      won: res.won,
      skillsTriggered: res.skillsTriggered,
      ...(dropLabel ? { drop: dropLabel } : {}),
    });
    playback.push({
      kind: mon.isBoss ? "boss" : "combat",
      label: `${res.won ? "击败" : "不敌"}${mon.isBoss ? "首领 " : ""}${mon.name}`,
      detail: `${res.rounds} 回合${res.skillsTriggered.length ? ` · 触发${res.skillsTriggered.join("、")}` : ""} · 损血 ${res.hpLost}`,
      hpDelta: -res.hpLost,
    });
  }

  // 环境损耗（落石/余热）保持轻微确定性扣血
  if (curHp > 0) {
    const hazard = Math.max(1, Math.floor(floor / 2) + 2 - gear.armorLevel);
    const hazardLoss = Math.min(curHp, Math.max(1, hazard));
    curHp = Math.max(0, curHp - hazardLoss);
    playback.push({
      kind: "mine",
      label: `开采${def.name}矿脉`,
      detail: `环境消耗 ${hazardLoss} 点生命`,
      hpDelta: -hazardLoss,
    });
  }

  let revivedByElixir = false;
  if (curHp <= 0 && allowPassiveRevive && bot.bag && tryConsumeReviveElixir({ bag: bot.bag })) {
    revivedByElixir = true;
    curHp = 50;
    playback.push({
      kind: "loot",
      label: "辉羽复苏剂自动生效",
      detail: "濒死免晕，恢复 50 点生命并护送撤离",
      hpDelta: 50,
    });
  }

  const victory = curHp > 0 && encounters.every((e) => e.won);
  const lootItems: Item[] = [];
  let droppedStrangeSeed = false;

  if (victory) {
    const yieldMult = miningYieldMultiplier(bot) * pickaxeSpec(toolLevel(bot, "pickaxe")).delveLootMult;
    for (const entry of def.loot) {
      const count = yieldMult > 1 ? Math.ceil(entry.count * yieldMult) : entry.count;
      lootItems.push(resourceItem(entry.id, count).item);
    }
    for (const [id, count] of dropCounts) {
      lootItems.push(resourceItem(id, count).item);
    }
    if (floor === 12 && !alreadyHasStrangeSeed) {
      lootItems.push(resourceItem("strange_seed", 1).item);
      droppedStrangeSeed = true;
    }
    const lootSummary = lootItems.map((i) => `${i.name}×${i.count}`).join("、");
    playback.push({ kind: "loot", label: "采集与战利品", detail: lootSummary });
    playback.push({ kind: "exit", label: `安全撤离第 ${floor} 层` });
  } else if (revivedByElixir) {
    for (const [id, count] of dropCounts) {
      lootItems.push(resourceItem(id, count).item);
    }
    playback.push({ kind: "exit", label: `凭辉羽复苏剂免晕撤离第 ${floor} 层（剩余 50 HP）` });
  } else {
    playback.push({ kind: "faint", label: "重伤昏迷，被紧急救援回农舍" });
  }

  const totalHpLost = Math.max(0, hpBefore - curHp);
  const monsterText = encounters.map((e) => `${e.name}(${e.won ? `胜/-${e.hpLost}HP` : "败"})`).join("、");
  const gained = (victory || revivedByElixir) ? lootItems.map((i) => `${i.name}×${i.count}`) : [];
  const summary = victory
    ? `通关第 ${floor} 层（${def.name}）：遭遇 ${monsterText}，共损血 ${totalHpLost}（剩余 ${curHp} HP），带回 ${gained.join("、")}`
    : revivedByElixir
      ? `在矿洞第 ${floor} 层（${def.name}）濒死时触发辉羽复苏剂免晕撤离（剩余 50 HP）`
      : `在矿洞第 ${floor} 层（${def.name}）遭遇 ${monsterText} 时重伤昏迷`;

  return {
    report: {
      day,
      time,
      floor,
      floorName: def.name,
      zone: def.zone,
      victory,
      hpBefore,
      hpAfter: curHp,
      totalHpLost,
      encounters,
      gained,
      summary,
      playback,
    },
    lootItems,
    droppedStrangeSeed,
    ...(revivedByElixir ? { revivedByElixir } : {}),
  };
}

export function previewMineFloor(
  bot: Pick<Bot, "id" | "gear" | "maxMineFloor" | "combatBuff" | "hp" | "research"> & Partial<Pick<Bot, "tools" | "foodBuff" | "drinkBuff" | "medicineBuff">>,
  floor: number,
  day: number,
  worldTreeStage = 0,
) {
  const stats = botCombatStats(bot, day, worldTreeStage);
  const resolved = resolveMineDelve(bot, floor, day, 0, true, worldTreeStage, false);
  return {
    stats,
    monsters: rollFloorMonsters(floor, day, bot.id),
    predictedHpLoss: resolved.report.totalHpLost,
    predictedHpAfter: resolved.report.hpAfter,
    predictedVictory: resolved.report.victory,
    encounters: resolved.report.encounters,
  };
}

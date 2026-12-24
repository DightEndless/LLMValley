import type {
  Position,
  TownProjectsState,
  World,
  WorldTreeState,
} from "../types.ts";
// 二阶开启树内，四阶开放云冠。梦境路线与结算由 tree-dream 管理。

export const WORLD_TREE_POS: Position = { map: "forest", x: 35, y: 29 };
export const YELIN_NPC_ID = "npc_16";

export const CATALYST_EXCHANGE_COST = {
  gold: 2000,
  materials: { quartz: 3, wood: 20 } as Readonly<Record<string, number>>,
};

export type WorldTreeZone = "世界树·浸水根窟" | "世界树·古木树心" | "世界树·云端树冠";

export interface WorldTreeMonsterDef {
  id: string;
  name: string;
  zone: WorldTreeZone;
  isBoss: boolean;
  hp: number;
  atk: number;
  def: number;
  agi: number;
  damageType: "physical" | "elemental";
  skillName: string;
  skillDesc: string;
  dropId: "root_dew" | "world_tree_resin" | "lumen_feather";
  dropCount: number;
}

export const WORLD_TREE_MONSTERS: readonly WorldTreeMonsterDef[] = [
  {id:"lantern_cap",name:"灯笼菌团",zone:"世界树·浸水根窟",isBoss:false,hp:78,atk:27,def:8,agi:10,damageType:"elemental",skillName:"孢雾",skillDesc:"每轮首次受击后散出孢子，下一击增强",dropId:"root_dew",dropCount:2},
  {id:"twig_mantis",name:"枯枝螳螂",zone:"世界树·古木树心",isBoss:false,hp:87,atk:37,def:6,agi:28,damageType:"physical",skillName:"折枝快斩",skillDesc:"高敏捷，薄甲，擅长抢先出刀",dropId:"world_tree_resin",dropCount:1},
  {id:"cloud_wool",name:"云绵兽",zone:"世界树·云端树冠",isBoss:false,hp:158,atk:37,def:12,agi:10,damageType:"physical",skillName:"绵云推挤",skillDesc:"动作慢，绵厚的云层能撑过多轮攻击",dropId:"lumen_feather",dropCount:1},
  {id:"prism_butterfly",name:"折光蝶",zone:"世界树·云端树冠",isBoss:false,hp:98,atk:44,def:12,agi:20,damageType:"elemental",skillName:"折光",skillDesc:"奇数回合首次受击时抵消至多12伤害",dropId:"lumen_feather",dropCount:1},
  {id:"hollow_doll",name:"空心木偶",zone:"世界树·古木树心",isBoss:false,hp:106,atk:38,def:14,agi:15,damageType:"physical",skillName:"空壳",skillDesc:"木壳吸收20伤害，破裂后下一击承受额外伤害",dropId:"world_tree_resin",dropCount:1},
  {id:"sun_hawk",name:"逐日白隼",zone:"世界树·云端树冠",isBoss:false,hp:135,atk:46,def:16,agi:23,damageType:"physical",skillName:"追日",skillDesc:"首轮抢先俯冲，之后按敏捷行动",dropId:"lumen_feather",dropCount:2},
  {
    id: "root_serpent",
    name: "根须水蛇",
    zone: "世界树·浸水根窟",
    isBoss: false,
    hp: 62,
    atk: 26,
    def: 8,
    agi: 15,
    damageType: "physical",
    skillName: "水藤缠绕",
    skillDesc: "高速掠水缠击（考验身法与物理护甲）",
    dropId: "root_dew",
    dropCount: 1,
  },
  {
    id: "bog_mossling",
    name: "泥沼苔灵",
    zone: "世界树·浸水根窟",
    isBoss: false,
    hp: 68,
    atk: 27,
    def: 7,
    agi: 12,
    damageType: "elemental",
    skillName: "泥沼侵蚀",
    skillDesc: "释放水系沼泽元素冲击（受抗性抵御）",
    dropId: "root_dew",
    dropCount: 1,
  },
  {
    id: "boss_tide_root",
    name: "潮根守卫",
    zone: "世界树·浸水根窟",
    isBoss: true,
    hp: 138,
    atk: 34,
    def: 12,
    agi: 15,
    damageType: "elemental",
    skillName: "潮汐根击",
    skillDesc: "每 3 回合召唤地下潮涌重击（护戒抗性与世界树增益大幅降损）",
    dropId: "root_dew",
    dropCount: 3,
  },
  {
    id: "obsidian_beetle",
    name: "黑曜甲虫",
    zone: "世界树·古木树心",
    isBoss: false,
    hp: 94,
    atk: 36,
    def: 15,
    agi: 15,
    damageType: "physical",
    skillName: "黑曜冲撞",
    skillDesc: "依托黑曜甲壳发动沉重物理撞击",
    dropId: "world_tree_resin",
    dropCount: 1,
  },
  {
    id: "spore_moth",
    name: "孢子灯蛾",
    zone: "世界树·古木树心",
    isBoss: false,
    hp: 86,
    atk: 37,
    def: 11,
    agi: 18,
    damageType: "elemental",
    skillName: "荧光孢粉",
    skillDesc: "高速洒出灼亮孢粉脉冲",
    dropId: "world_tree_resin",
    dropCount: 1,
  },
  {
    id: "boss_ancient_stag",
    name: "古木岩鹿",
    zone: "世界树·古木树心",
    isBoss: true,
    hp: 185,
    atk: 43,
    def: 17,
    agi: 17,
    damageType: "physical",
    skillName: "琥珀角击",
    skillDesc: "古木枝角猛烈突刺（高防御与连击破甲克制）",
    dropId: "world_tree_resin",
    dropCount: 3,
  },
  {
    id: "cloud_falcon",
    name: "云翼风隼",
    zone: "世界树·云端树冠",
    isBoss: false,
    hp: 118,
    atk: 45,
    def: 15,
    agi: 22,
    damageType: "physical",
    skillName: "疾风俯冲",
    skillDesc: "极高敏捷的高空突袭",
    dropId: "lumen_feather",
    dropCount: 1,
  },
  {
    id: "lumen_wisp",
    name: "辉光星灵",
    zone: "世界树·云端树冠",
    isBoss: false,
    hp: 112,
    atk: 47,
    def: 14,
    agi: 20,
    damageType: "elemental",
    skillName: "星辉射线",
    skillDesc: "穿透性星辉元素光束",
    dropId: "lumen_feather",
    dropCount: 1,
  },
  {
    id: "boss_canopy_spirit",
    name: "树冠辉灵",
    zone: "世界树·云端树冠",
    isBoss: true,
    hp: 235,
    atk: 53,
    def: 19,
    agi: 21,
    damageType: "elemental",
    skillName: "辉光裁决",
    skillDesc: "周期降下云巅辉光裁决（需黑曜/辉金装备与世界树高阶培育）",
    dropId: "lumen_feather",
    dropCount: 3,
  },
];

export function defaultWorldTreeState(): WorldTreeState {
  return {
    planted: false,
    stage: 0,
    totalNurtures: 0,
  };
}

export function normalizeWorldTreeState(raw: unknown): WorldTreeState {
  if (!raw || typeof raw !== "object") return defaultWorldTreeState();
  const r = raw as Partial<WorldTreeState>;
  const planted = Boolean(r.planted);
  const stage = typeof r.stage === "number" && Number.isInteger(r.stage) && r.stage >= 0 ? r.stage : 0;
  const totalNurtures = typeof r.totalNurtures === "number" && Number.isInteger(r.totalNurtures) && r.totalNurtures >= 0
    ? r.totalNurtures : 0;
  return {
    planted,
    stage: planted ? stage : 0,
    ...(planted && r.dream ? { dream: r.dream } : {}),
    ...(r.dreamLogs && typeof r.dreamLogs === "object" ? { dreamLogs: r.dreamLogs } : {}),
    ...(r.dreamLetters && typeof r.dreamLetters === "object" ? { dreamLetters:r.dreamLetters } : {}),
    ...(r.dreamJournals && typeof r.dreamJournals === "object" ? { dreamJournals: r.dreamJournals } : {}),
    ...(r.dreamFacts && typeof r.dreamFacts === "object" ? { dreamFacts: r.dreamFacts } : {}),
    ...(r.dreamFauna && typeof r.dreamFauna === "object" ? { dreamFauna:r.dreamFauna } : {}),
    ...(typeof r.dreamSeed === "number" ? {dreamSeed:r.dreamSeed} : {}),
    ...(r.meteor ? {meteor:{...r.meteor}} : {}),
    ...(r.canopyVictory ? {canopyVictory:{...r.canopyVictory}} : {}),
    ...(typeof r.nutrientCredit === "number" && Number.isFinite(r.nutrientCredit) && r.nutrientCredit > 0
      ? { nutrientCredit: Math.floor(r.nutrientCredit) } : {}),
    ...(typeof r.plantedDay === "number" ? { plantedDay: r.plantedDay } : {}),
    totalNurtures,
  };
}

export function ensureWorldTree(world: { townProjects?: TownProjectsState }): WorldTreeState {
  const tp = (world.townProjects ??= {
    projects: {
      rebuild_lighthouse: { contributed: {} },
      rebuild_pier: { contributed: {} },
      rebuild_clock_plaza: { contributed: {} },
      rebuild_library: { contributed: {} },
    },
    seaTrapLevel: 0,
    seaTrapCatch: [],
    freshwaterBlueprintDone: false,
    lakeBeaconDone: false,
    lakeTrapLevel: 0,
    lakeTrapCatch: [],
    hakePurchasedKeys: [],
    farmAnnexLevel: 0,
    libraryAppraisals: [],
  });
  return (tp.worldTree ??= defaultWorldTreeState());
}

export interface WorldTreeNurtureCost {
  nextStage: number;
  title: string;
  gold: number;
  nutrientValue: number;
  materials: Readonly<Record<string, number>>;
}

export function worldTreeNurtureCost(currentStage: number): WorldTreeNurtureCost {
  const stage = Math.max(0, Math.floor(currentStage));
  const fixed: WorldTreeNurtureCost[] = [
    { nextStage:1, title:"初生灵木（世界树破土成形）", gold:2000, nutrientValue:0, materials:{world_tree_catalyst:1,wood:30} },
    { nextStage:2, title:"成型古木（开启树内年轮之梦 + 技能「根系汲取」）", gold:5000, nutrientValue:0, materials:{world_tree_catalyst:2,pressurized_copper_bar:2,red_brick:20} },
    { nextStage:3, title:"参天世界树（强化树内路线与稀有节点）", gold:10000, nutrientValue:0, materials:{world_tree_catalyst:3,pressurized_copper_bar:3,root_dew:4} },
    { nextStage:4, title:"云端通天（开启云冠浮岛 + 技能「树心重击」）", gold:20000, nutrientValue:0, materials:{world_tree_catalyst:4,obsidian_alloy:3,world_tree_resin:4} },
    { nextStage:5, title:"繁叶之阶（扩展云冠路线）", gold:30000, nutrientValue:0, materials:{world_tree_catalyst:4,lumen_gold_bar:2,lumen_feather:3} },
    { nextStage:6, title:"星冠之阶（解锁技能「穹顶辉佑」）", gold:40000, nutrientValue:0, materials:{world_tree_catalyst:5,lumen_gold_bar:2,lumen_feather:4} },
    { nextStage:7, title:"完全成熟（全部成长内容解锁）", gold:50000, nutrientValue:0, materials:{world_tree_catalyst:6,lumen_gold_bar:2,lumen_feather:5} },
  ];
  if (stage < fixed.length) return fixed[stage]!;
  const nextStage = stage + 1;
  const k = nextStage - 8;
  return {
    nextStage,
    title: `高枝培育·第 ${nextStage} 阶（年轮之梦战斗数值成长）`,
    gold: 20000 + 5000 * k,
    nutrientValue: 40000 + 5000 * k,
    materials: {},
  };
}

export function worldTreeSkillsForStage(stage: number): string[] {
  const skills: string[] = [];
  if (stage >= 2) skills.push("根系汲取（每回合受到伤害后回复 +2 HP）");
  if (stage >= 4) skills.push("树心重击（每 3 回合额外造成 50% 攻击穿透伤害）");
  if (stage >= 6) skills.push("穹顶辉佑（首回合壁垒减伤翻倍，胜利额外回复 +6 HP）");
  return skills;
}

export function worldTreeCombatBonuses(stage: number) {
  const s = Math.max(0, Math.floor(stage));
  const base = Math.min(7, s);
  const infinite = Math.max(0, s - 7);
  return {
    atk: base * 3 + infinite * 2,
    def: base * 2 + infinite,
    agi: base,
    res: base * 3,
    temporaryHp: infinite * 5,
  };
}

export function worldTreeSummary(world: Pick<World, "townProjects">) {
  const appraised = world.townProjects?.libraryAppraisals?.includes("strange_seed") ?? false;
  const wt = world.townProjects?.worldTree;
  if (!wt?.planted) {
    return {
      planted: false,
      appraised,
    };
  }
  const nextNurture = worldTreeNurtureCost(wt.stage);
  return {
    planted: true,
    appraised: true,
    stage: wt.stage,
    ...(wt.plantedDay !== undefined ? { plantedDay: wt.plantedDay } : {}),
    totalNurtures: wt.totalNurtures,
    ...(wt.nutrientCredit ? { nutrientCredit: wt.nutrientCredit } : {}),
    canopyVictory: wt.canopyVictory,
    bonuses: { ...worldTreeCombatBonuses(wt.stage), skills: worldTreeSkillsForStage(wt.stage) },
    nextNurture,
    dream: wt.dream ? {
      day: wt.dream.day,
      active: Boolean(wt.dream.run && Object.keys(wt.dream.run.players).length),
      entered: wt.dream.entered.length,
      cleared: wt.dream.run?.cleared ?? [],
      stage: wt.dream.run?.stage ?? wt.stage,
    } : undefined,
  };
}

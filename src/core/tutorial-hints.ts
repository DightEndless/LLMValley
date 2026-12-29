import type { Bot, NpcState, NpcTutorialHint } from "../types.ts";
import { weekdayForDay } from "./time.ts";
import { bagCapacity } from "./inventory.ts";
import { allFourProjectsCompleted, ensureTownProjects, isProjectCompleted } from "./town-projects.ts";
import type { GameWorld } from "./world.ts";
import { toolLevel } from "./tool-levels.ts";

import { FISH } from "../data/fish.ts";
import { introduce, neighborLine } from "../data/neighbor-voices.ts";
import { neighborFollowup } from "./neighbor-lessons.ts";
import { PEN_QUOTES, UPGRADE_RECIPES } from "../data/workshop-prices.ts";
import { SPRINKLER_COVERAGE } from "./crafting.ts";

const expertise: Record<string,string> = {
  npc_01:"种子与杂货", npc_02:"烘焙", npc_03:"野莓", npc_04:"花卉与衣装",
  npc_05:"工具锻造", npc_06:"农场机械", npc_07:"藏书与研究", npc_08:"畜牧",
  npc_09:"航海", npc_10:"海滩拾贝", npc_11:"镇务", npc_12:"料理",
  npc_13:"饮品", npc_14:"灯塔", npc_15:"垂钓", npc_16:"林地采集",
  npc_17:"木工与扩建", npc_18:"诊疗",
};

export function familiarExperts(world: GameWorld, bot: Bot) {
  return [...world.npcs.values()].filter(n => n.memoryCounters[bot.id]?.visitCount && expertise[n.id])
    .map(n => n.name + "·" + expertise[n.id]);
}

export function livestockKnowledgeRecall(world: GameWorld, bot: Bot): string[] {
  const seenLesson = (id: string) =>
    Boolean(bot.neighborLessons?.some((l) => l.key === id)) ||
    [...world.npcs.values()].some((n) => n.memoryCounters[bot.id]?.seenHints?.includes(id));
  const out: string[] = [];
  if (bot.knowledge.has("tv:animals")) {
    out.push("电视《养鸡的第一天》：鸡用低矮围栏、牛要半高围栏；先给牧草留块地；围栏成年隔天产蛋奶，正式鸡舍牛棚天天收");
  }
  if (seenLesson("pen")) {
    out.push("街坊提过：低矮围栏能养两只鸡，每天喂食，成年后隔天捡蛋");
  }
  if (seenLesson("hay")) {
    out.push("街坊提过：牧草种子在麦金百货和牧场都有，自己种比总买饲料省钱");
  }
  if (bot.knowledge.has("book:watt-workshop")) {
    out.push("《瓦特工坊手记》：蛋奶可进蛋黄酱机、奶酪机加工增值");
  }
  return out;
}

type Topic = [string, RegExp, number[], RegExp, string];
function topics(): Topic[] {
  const koi = FISH.find(f => f.id === "fish_moon_koi")!;
  return [
    ["koi", /月光锦鲤/, [15], /野浆果|稳收/, `夏秋两季去林间湖，从${koi.hours?.[0]}点到${koi.hours?.[1]}点。带上至少${koi.minRodLevel}级的钓竿，挂野浆果，慢慢稳收。`],
    ["bait", /鱼饵|没饵/, [15,3,16], /野浆果/, "森林里能摘到野浆果。我会留几颗，湖里的月光锦鲤就喜欢这个。"],
    ["oil", /鱼.*(吃不完|太多|加工)|鱼油/, [6,9,12], /压榨机/, "鱼吃不完的话，留几条给压榨机吧。鱼也能榨油。"],
    ["sprinkle", /洒水器|铜锭.*(多|剩)|浇水.*(累|不完|费)/, [6], /洒水器/, `一块铜锭配四块石头，能做一台基础洒水器。每天清早，最多能替你浇${SPRINKLER_COVERAGE.basic}格地。`],
    ["juice", /蔬果|果子.*(多|卖|吃不完)|丰收.*加工/, [6,13], /压榨机/, "留点水果试试压榨机吧。等果汁出来，再尝尝和鲜果有什么不同。"],
    ["hay", /牧草|饲料/, [8,1], /牧草种子/, "买点牧草种子自己种吧，麦金百货和牧场都有。这样就不用总买饲料了。"],
    ["eggs", /鸡蛋.*(多|加工|吃不完)|蛋黄酱/, [8,2,6], /蛋黄酱机/, "鸡蛋多的时候，我会给早餐留两个。剩下的放进蛋黄酱机，第二天就有鲜蛋黄酱了。"],
    ["milk", /牛奶.*(多|加工|喝不完)|奶酪/, [8,2,6], /奶酪机/, "喝不完的鲜牛奶可以放进奶酪机，明早就能切一块奶酪配面包了。"],
    ["pen", /养鸡|鸡舍|木材.*(多|剩)|低矮围栏/, [17,8,16], /围栏/, "两只鸡有个低矮围栏就够了。每天得喂，等长大了，隔天能捡一次蛋。"],
    ["mine_food", /下矿.*(吃|饿|累|体力)|蘑菇汤/, [12,18,16], /蘑菇浓汤/, "下矿前喝碗林地蘑菇浓汤吧。要自己煮的话，可以先去森林找找蘑菇。"],
    ["garden", /缺鸡蛋|鸡蛋.*哪|烘焙.*材料/, [2,12,8], /牧场/, "偶尔烤一次，去牧场买鸡蛋就够了。要是天天开炉，我倒想自己养两只鸡。"],
    ["gift", /送礼|生日礼物/, [4,13], /花|点心/, "我会先想想那个人喜欢什么。亲手种的花，或是刚烤好的点心，你觉得哪样更像他会喜欢的？"],
    ["books", /自动化|工程科/, [7,6], /图书馆/, "图书馆翻修后，工程科的书架上有农场自动化的资料。"],
    ["town", /镇务|工程捐|重建/, [11], /公告栏/, "广场公告栏上写着还缺什么。等钱和材料都备齐了再交，平时用得着的先留在家里吧。"],
    ["shore", /贝壳|海滩.*捡/, [10,9], /海滩/, "我喜欢在海滩捡贝壳。两片颜色差不多的放在一起，就像一本小书。"],
    ["tower", /灯塔.*修|修.*灯塔/, [14,11], /广场/, "想看看灯塔要修哪些地方？去广场看看告示吧。"],
    ["clinic", /受伤|伤口|看病/, [18], /诊所/, "受了伤就先回镇上，到河东诊所看看。矿石明天再挖也来得及。"],
  ];
}

export function lifestyleLead(world: GameWorld, npc: NpcState, bot: Bot, text: string) {
  const asked = /怎么|如何|哪里|哪儿|请教|请问|多少|谁懂|什么|吗|[?？]/.test(text);
  const mem = npc.memoryCounters[bot.id];
  const budget = bot.neighborAdvice;
  if (!asked && (mem?.encounter?.advised || (budget?.day === world.day && budget.count >= 2))) return;
  const follow = neighborFollowup(world, npc, bot, text);
  if (follow) return follow;
  const seen = (id: string) => !asked && (bot.neighborLessons?.some(l => l.key === id) ||
    [...world.npcs.values()].some(n => n.memoryCounters[bot.id]?.seenHints?.includes(id)));
  const person = Number(npc.id.slice(4));
  if (asked && /攒了|存了|怎么花|买点什么/.test(text)) {
    const views: Record<number,string> = {
      1:"我会给下季的种子留一笔。换季头一天，柜台前总有人把钱数了又数。",
      8:"我会养两只鸡。早上捡到一枚蛋，就觉得今天已经有点收获了。",
      6:"我会先想想，每天哪件事最占时间。要是浇水，就做台洒水器。",
      13:"攒了这么久，有没有什么一直想买给自己的东西？",
    };
    const line = views[person];
    if (line) return { id:"outlook_"+person, asked, line, said:/种子|养|洒水器|自己/ };
  }
  if (asked && /围栏|养鸡|养牛/.test(text) && /多少钱|多少木|材料|造价|成本|贵|价格|几块|多少石|多少金/.test(text) && [8,17].includes(person)) {
    const p = PEN_QUOTES[/半高|养牛/.test(text) ? 1 : 0];
    const quote = `${p.name}要${p.price} G，另备${p.materials.wood}份木材和${p.materials.stone}块石头。`;
    return { id:p.id, asked, said:/围栏/, line: person === 8 ? "伍德那儿的" + quote + "记得给牧草也留点钱。" : quote + "往后想扩建，原地就能改。" };
  }
  if (asked && /养牛|半高围栏/.test(text) && [8,17].includes(person))
    return { id:"cow_care", asked, said:/围栏/, line: person === 8 ? "半高围栏里养一头牛就好。奶是成年后隔天才有，草可得天天喂。" : "先搭个半高围栏，够住一头牛。以后要盖牛棚，从这里接着做就行。" };
  if (asked && /钓竿|鱼竿|水壶/.test(text) && /升级|改造|多少钱|材料|几块/.test(text) && person === 5) {
    const r = UPGRADE_RECIPES.find(x => x.from === toolLevel(bot,/水壶/.test(text) ? "wateringCan" : "fishingRod"));
    if (r) return { id:"upgrade_"+r.to, asked, said:/锭|合金/, line:`升到${r.to}级，原价${r.price} G，得备${r.count}块${r.ore}。` };
  }
  const topic = topics().find(([,pattern]) => pattern.test(text));
  if (topic) {
    const [id,, experts, said, line] = topic;
    if (!experts.includes(person)) {
      const first = id === "pen" && /养鸡/.test(text) && !/围栏|鸡舍|盖|搭|材料|成本|多少钱/.test(text) ? 8 : experts[0];
      const expert = world.npcs.get("npc_" + String(first).padStart(2,"0"));
      if (!asked || !expert) return;
      return { id: "refer_"+id, asked, said: new RegExp(expert.name), line: id === "koi" && person === 18
        ? "月光锦鲤？我只在书里见过。芬恩倒是给我看过他画的鱼，你可以去问问他。"
        : introduce(person, expert.name) };
    }
    if (!seen(id) && (asked || /太多|吃不完|喝不完|缺|没饵|累|不完|费|想|打算|剩|不够|受伤/.test(text)))
      return {id, asked, said, line: neighborLine(id, person, line)};
  }
  const lead = personalLead(world, npc, bot, text, seen);
  if (lead) return {...lead, asked};
}

function personalLead(world: GameWorld, npc: NpcState, bot: Bot, text: string, seen: (id:string) => boolean | undefined) {
  const often = (pattern: RegExp) => (bot.todayLog ?? []).filter(s => pattern.test(s)).length >= 2;
  const smith = npc.id === "npc_05";
  if ((smith || npc.id === "npc_15") && toolLevel(bot, "fishingRod") === 1 &&
      /钓|鱼竿|断线/.test(text) && (/竿|断线|经常|天天|最近|这几天/.test(text) || often(/钓到/)) && !seen("rod_mine")) {
    return { id: "rod_mine", said: /铜矿|铜锭/,
      line: smith ? "换铜钓竿得用三块铜锭。北山矿洞里能挖到铜矿，带回来用熔炉炼就行。"
        : "我头一回下矿，也是为了钓鱼。北山挖的铜矿炼成锭，雷恩就能帮忙换根铜钓竿。" };
  }
  if (!/种地|种菜|菜地|庄稼|田里|浇水|肥料|施肥/.test(text)) return;
  const tree = world.townProjects?.worldTree;
  if (["npc_04", "npc_16"].includes(npc.id) && tree?.planted && tree.stage >= 2 &&
      !seen("root_soil") && !bot.bag.some(i => i.id === "fert_quality_high") &&
      (/肥|经常|天天|最近|这几天/.test(text) || often(/播种|浇水|种下/))) {
    return { id: "root_soil", said: /树根润露/,
      line: npc.id === "npc_04" ? "我给花圃配的高级沃土肥，用的是基础沃土肥和树根润露。树根润露在世界树的年轮之梦里能找到。"
        : "二阶后的世界树会开启年轮之梦，树根润露就是那里的收获之一，掺进基础沃土肥里能做高级沃土肥。" };
  }
  if ((smith || npc.id === "npc_06") && /浇水/.test(text) && /累|忙|费|天天|每天|不完/.test(text) &&
      toolLevel(bot, "wateringCan") === 1 && !seen("can_mine")) {
    return { id: "can_mine", said: /铜锭|铜矿/,
      line: smith ? "我能把水壶改成铜制的。北山矿洞里有铜矿，炼出三块铜锭就够用了。"
        : "田一多，浇水就得花好长时间。去北山挖点铜矿炼成锭，雷恩能帮你改改水壶。" };
  }
}

// ============================================================
// 独立机制引导语料引擎（tutorialHints）
// - 全好感阶段生效，严格按玩家实时存档状态动态匹配
// - 已满足条件的条目自动静默下线
// - 与 src/ai/npc-dialogue.ts 完全隔离，绝不混入 LLM 语气参考池
// ============================================================

function isHintRelevant(world: GameWorld, npc: NpcState, bot: Bot, hint: NpcTutorialHint): boolean {
  const c = hint.condition;
  const tp = ensureTownProjects(world);
  const ghTier = tp.farmGreenhouse?.tier ?? 0;
  const wtStage = tp.worldTree?.stage ?? 0;
  const wtPlanted = Boolean(tp.worldTree?.planted);
  const aquaTier = tp.finnAquaculture?.tier ?? 0;
  const auto = world.automation;
  const score = npc.friendship[bot.id] ?? 0;
  const cap = bagCapacity(bot);
  const wd = weekdayForDay(world.day);
  const tomorrowWd = weekdayForDay(world.day + 1);
  const dayInSeason = ((world.day - 1) % 28) + 1;
  const learnedCount = (bot.learnedRecipes ?? []).length;

  // 复合条件中的“尚未”并不指未种树。
  if (hint.id === "npc_07_hint_5" || hint.id === "npc_16_hint_2") {
    const appraised = tp.libraryAppraisals?.includes("strange_seed") ?? false;
    return !wtPlanted && appraised === (hint.id === "npc_16_hint_2") &&
      bot.bag.some(item=>item.id==="strange_seed" && item.count>0);
  }
  if (hint.id === "npc_16_hint_3") return wtPlanted && wtStage<7;
  if (hint.id === "npc_18_hint_3") return wtPlanted && wtStage>=2 &&
    bot.bag.some(item=>item.count>0 && ["root_dew","world_tree_resin","lumen_feather"].includes(item.id));

  // 1) 明日公休 / 周末集市
  if (c.includes("明天") || c.includes("次日")) {
    if (npc.schedule.dayOffWeekday && tomorrowWd === npc.schedule.dayOffWeekday) return true;
    if (c.includes("周六") && wd === 6) return true;
    return false;
  }
  if (c.includes("周六或周日") || c.includes("周末广场集市")) {
    return wd === 6 || wd === 7;
  }

  // 2) 背包容量 16 -> 28 -> 40
  if (c.includes("bagCapacity === 16") || c.includes("初始 16 格")) return cap === 16;
  if (c.includes("bagCapacity === 28") || c.includes("28 格背包")) return cap === 28;

  // 3) 灶台调料槽余量为 0
  if (c.includes("调料槽")) {
    const p = world.farm.pantry;
    if (!p) return true;
    return p.salt <= 0 || p.sugar <= 0 || p.vinegar <= 0 ||
      Object.values(p.oil).every((v) => v <= 0) || Object.values(p.soy_sauce).every((v) => v <= 0);
  }

  // 4) 肥料 / 换季初
  if (c.includes("施用过肥料") || c.includes("每季前 5 天")) {
    return dayInSeason <= 5 || !world.farm.plots.some((p) => Boolean(p.fertilizer));
  }

  // 5) 反季农场温室
  if (c.includes("gh.tier >= 1") || c.includes("已建成反季农场温室")) return ghTier >= 1;
  if (c.includes("温室") && (c.includes("尚未") || c.includes("未建成") || c.includes("tier === 0"))) return ghTier === 0;

  // 6) 芬恩水产养殖 & 鱼笼支线（须先于“老灯塔/旧码头”通用条件，避免“老灯塔已完工，但尚未…”被误判为未完工）
  if (c.includes("水产养殖")) {
    const unlockedProjects = isProjectCompleted(world, "rebuild_lighthouse") && isProjectCompleted(world, "rebuild_pier");
    if (c.includes("tier >= 1") || c.includes("已开启") || c.includes("已解锁")) {
      return unlockedProjects && aquaTier >= 1 && aquaTier < 3;
    }
    return unlockedProjects && aquaTier === 0;
  }
  if (c.includes("淡水鱼笼") || c.includes("诱鱼灯柱") || c.includes("海洋/淡水鱼笼")) {
    if (!isProjectCompleted(world, "rebuild_lighthouse")) return false;
    if (c.includes("尚未") && c.includes("蓝图")) return !tp.freshwaterBlueprintDone;
    return true;
  }

  // 7) 四大重建工程与北方新田（先判“已完工”再判“未”，防止复合句误命中）
  if (c.includes("四大") && c.includes("未")) return !allFourProjectsCompleted(world);
  if (c.includes("北方新田") && c.includes("已")) return allFourProjectsCompleted(world) && tp.farmAnnexLevel === 0;
  if (c.includes("老灯塔") && c.includes("已完工")) return isProjectCompleted(world, "rebuild_lighthouse");
  if (c.includes("老灯塔") && c.includes("未")) return !isProjectCompleted(world, "rebuild_lighthouse");
  if (c.includes("旧码头") && c.includes("已")) return isProjectCompleted(world, "rebuild_pier") && !world.npcs.get("npc_09")?.away;
  if (c.includes("旧码头") && c.includes("未")) return !isProjectCompleted(world, "rebuild_pier");
  if (c.includes("钟楼") && c.includes("未")) return !isProjectCompleted(world, "rebuild_clock_plaza");
  if (c.includes("图书馆") && c.includes("未")) return !isProjectCompleted(world, "rebuild_library");

  if (c.includes("世界树") && c.includes("未")) return !wtPlanted;
  if (c.includes("世界树") && (c.includes("已") || c.includes("树塔"))) return wtPlanted && wtStage < 7;

  // 9) 自动化与工程科
  if (c.includes("料仓") && c.includes("未")) return isProjectCompleted(world, "rebuild_library") && !auto?.siloBuilt;
  if (c.includes("调度中枢") && c.includes("未")) return (bot.research?.engineering.level ?? 0) >= 2 && (auto?.hubLevel ?? 0) === 0;

  // 10) 诊所血量 / 药剂
  if (c.includes("HP") || c.includes("气血") || c.includes("体力偏低")) {
    return bot.hp < 75 || bot.energy < 40;
  }

  // 11) 工具等级（1级基础工具）
  if (c.includes("工具") && (c.includes("1 级") || c.includes("基础"))) {
    const tools = bot.tools;
    return !tools || tools.hoe <= 1 || tools.wateringCan <= 1 || tools.pickaxe <= 1;
  }

  // 12) 农舍扩建 / 储物箱 / 畜舍
  if (c.includes("农舍暖炉") || c.includes("厨房扩建")) {
    return !world.farmUpgrades.includes("house_upgrade");
  }
  if (c.includes("蓄水池")) {
    return !world.farmUpgrades.includes("water_cistern");
  }

  // 13) 厨艺 / 烘焙 / 调酒配方学习门槛
  if (c.includes("好感 ≥ 60") || c.includes("60 好感")) return score >= 60;
  if (c.includes("好感 ≥ 40") || c.includes("40 好感")) return score >= 40;
  if (c.includes("好感 < 40")) return score < 40 && learnedCount > 0;
  if (c.includes("尚未学会")) return learnedCount < 12;

  // 14) 林间近道（叶琳好感 ≥ 40 且未修通）
  if (c.includes("林间近道")) {
    return score >= 40 && !tp.forestShortcutUnlocked;
  }

  // 15) 钱包偏低 / 森林采集
  if (c.includes("钱包 < 50")) return bot.wallet < 50 || bot.hunger < 45;

  // 默认：未明确标注已满足条件的一般性常识提示，在早期/中期（前 28 天或尚未全部通关）保持有效
  return !allFourProjectsCompleted(world);
}

/** 列出该 NPC 当前存档状态下全部仍有效的机制引导条目（供注入 NPC 本职业务知识） */
export function listRelevantTutorialHints(
  world: GameWorld,
  npc: NpcState,
  bot: Bot,
): NpcTutorialHint[] {
  const pool = npc.tutorialHints;
  if (!pool || pool.length === 0) return [];
  return pool.filter((hint) => isHintRelevant(world, npc, bot, hint));
}

/**
 * 按当前存档实时状态为该 NPC 匹配一条机制引导语料：
 * - 未说过的有效新引导优先，首次碰面必出并记入 seenHints；
 * - 全部有效引导都说过后，改为约 25% 频率轮换提醒，避免每次碰面僵硬复读同一句。
 */
export function matchTutorialHint(
  world: GameWorld,
  npc: NpcState,
  bot: Bot,
  opts?: { record?: boolean },
): NpcTutorialHint | undefined {
  const relevant = listRelevantTutorialHints(world, npc, bot);
  if (relevant.length === 0) return undefined;
  const mem = npc.memoryCounters[bot.id];
  const seen = new Set(mem?.seenHints ?? []);
  const unseen = relevant.find((h) => !seen.has(h.id));
  if (unseen) {
    if (opts?.record && mem) {
      (mem.seenHints ??= []).push(unseen.id);
    }
    return unseen;
  }
  // 已全部提过：按天数 + 拜访次数做确定性 25% 轮换，避免每次都重复念叨
  const visit = mem?.visitCount ?? 0;
  if ((world.day + visit) % 4 !== 0) return undefined;
  return relevant[Math.floor((world.day + visit) / 4) % relevant.length];
}

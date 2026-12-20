import type { NpcDossierStage, TownProjectId } from "../types.ts";
import type { GameWorld } from "../core/world.ts";

// ============================================================
// 阶段 3 统一剧情、信件与动态覆盖文案库
// 覆盖：四大重建工程 + 北方新田、芬恩水产养殖、反季温室、森林世界树、瓦特工程科 1-3 阶
// 所有道具名与技能名均已对齐 src/ 正式定义（无 B 组错名）
// ============================================================

export const PROJECT_COMPLETION_MAILS: Readonly<Record<TownProjectId, {
  fromId: string;
  fromName: string;
  subject: string;
  body: string;
  cutsceneSummary: string;
}>> = {
  rebuild_lighthouse: {
    fromId: "npc_14",
    fromName: "老怀特",
    subject: "灯塔的灯光比往年更亮了",
    body: "昨晚我登塔点亮航标灯的时候，海风吹在雷恩新打的窗框上一点杂音都没有，透镜射出去的光柱能照到外海好几里远。还有昨天修塔时从塔底翻出来的那卷鱼笼图纸，瓦特动作快，昨晚已经在海滩码头帮你把海洋鱼笼安下水了。你路过海边时记得去看看鱼笼里的收获，要是想加固扩容，找瓦特或雷恩就能办。",
    cutsceneSummary: "雷恩加固了灯室铜箍与塔基，老怀特兑现了修塔酬金；清理塔底隔板时意外翻出古图纸，瓦特已在海滩码头安下 1 级海洋鱼笼。",
  },
  rebuild_pier: {
    fromId: "npc_09",
    fromName: "海克",
    subject: "船队的补给摊在码头支起来了！",
    body: "新码头的深水栈桥稳当极了！我们船队的水手伙计吉姆已经在码头边把『远洋补给摊』的棚子支起来了。以后每逢我在镇上休整的那三天，摊子上都会摆出当趟航次从外海带回来的反季良种、金矿、拟饵和特产，你直接找看摊的水手伙计挑就行。替我们全船的水手谢谢你，有空晚上来红砖酒馆，老哥请你喝酒！",
    cutsceneSummary: "伍德打下防腐铁木桩扩通深水泊位，金斯利谈妥水路直供（鱼类与加工品永久 +10%），船队在港期间由专职水手吉姆看管远洋补给摊。",
  },
  rebuild_clock_plaza: {
    fromId: "npc_11",
    fromName: "奥古斯",
    subject: "钟声准点，全镇感念",
    body: "今早六点整，我站在市政厅窗前听着重修后的晨钟响彻山谷，音准分毫不差，中心广场的石砖在晨光下更是规整得令人心旷神怡。街坊们对你的付出有目共睹，往后大家与你的情分只会日益深厚、绝不生疏。市政厅也已调高了日常邻里委托的补贴与四季节庆的贺礼规格，愿那座『海湾镇荣誉奖杯』在你的农舍中熠熠生辉。",
    cutsceneSummary: "瓦特换新钟楼主擒纵轮、伍德校准对称石砖广场，奥古斯颁授唯一室内纪念家具『海湾镇荣誉奖杯』，全镇好感与节庆福利永久生效。",
  },
  rebuild_library: {
    fromId: "npc_07",
    fromName: "薇拉",
    subject: "北翼藏书室已向你全面开放",
    body: "昨晚我在翻新后的北翼藏书室整理到半夜，新换的防风高窗严实安静，连翻动羊皮卷的声音都格外清晰。谢谢你为这座老图书馆做的一切。瓦特的『工程科』图册和馆藏的各科专精典籍都已经按编号上架，你的『终身荣誉借阅证』也已登记生效。靠窗那张采光最好的预留书桌永远为你留着，有空常来看看书吧 —— 只要记得别像瓦特那样端着黑咖啡进门就行。",
    cutsceneSummary: "伍德修好北翼防潮樟木书架与高窗，薇拉登记了编号 001『终身荣誉借阅证』，全面开放工程科、3 阶结题与《拉拉米古树考》鉴定。",
  },
};

const PROJECT_CONGRATS_GROUPS: Readonly<Record<Exclude<TownProjectId, "rebuild_clock_plaza">, ReadonlyArray<{
  npcs: readonly string[];
  line: string;
}>>> = {
  rebuild_lighthouse: [
    { npcs: ["npc_01", "npc_02", "npc_03"], line: "灯塔修好了。以后夜里有船进港，从店门口就能看见灯光扫过去。" },
    { npcs: ["npc_04", "npc_18"], line: "雾天从河东望过去，最先找的总是灯塔。现在那道光又亮起来了。" },
    { npcs: ["npc_05", "npc_06", "npc_17"], line: "灯塔顶上换了铜箍，码头还装了 1 级海洋鱼笼。明早去看看收成吧。" },
    { npcs: ["npc_08", "npc_09", "npc_10"], line: "老怀特守了三十年的灯塔修好了。海洋鱼笼的图纸也是他给的。" },
    { npcs: ["npc_12", "npc_13"], line: "灯塔修好了，码头还添了海洋鱼笼。今晚酒馆里有新话题了。" },
    { npcs: ["npc_07", "npc_11", "npc_14", "npc_15", "npc_16"], line: "从塔基到顶上的铜箍都修好了。下次起风，我能睡得安稳些了。" },
  ],
  rebuild_pier: [
    { npcs: ["npc_01", "npc_02", "npc_03"], line: "冷鲜船能直接靠岸了。以后卖鱼和加工品，价钱都能高一成。" },
    { npcs: ["npc_04", "npc_18"], line: "新码头宽了不少。等海克回来摆补给摊，两边总算都能过人了。" },
    { npcs: ["npc_05", "npc_06", "npc_17"], line: "深水码头那排木桩，得两个人才能合抱。大船现在也能靠岸了。" },
    { npcs: ["npc_08", "npc_09", "npc_10"], line: "家里的船能直接靠新码头了。回港就能摆补给摊，加工品也能多卖一成。" },
    { npcs: ["npc_12", "npc_13"], line: "码头扩建好了。等海克下次回港，得早点去看看补给摊上有什么新东西。" },
    { npcs: ["npc_07", "npc_11", "npc_14", "npc_15", "npc_16"], line: "新栈桥宽了，两个人抬着网箱走也不用侧身了。" },
  ],
  rebuild_library: [
    { npcs: ["npc_01", "npc_02", "npc_03"], line: "图书馆翻新了。以后下雨天，绘本的角总算不会全卷起来了。" },
    { npcs: ["npc_04", "npc_18"], line: "北高地的古籍室不漏风了。查植物图鉴时，终于不用拿胳膊压着书了。" },
    { npcs: ["npc_05", "npc_06", "npc_17"], line: "图书馆北翼有工程书架了。想让农场自己运转起来，可以先去翻翻，再去磨坊。" },
    { npcs: ["npc_08", "npc_09", "npc_10"], line: "图书馆比以前亮多了。这回要是有寄居蟹混进去，肯定藏不住。" },
    { npcs: ["npc_12", "npc_13"], line: "图书馆一翻新，瓦特就有了新想法。酒馆的餐巾纸上已经画满了齿轮。" },
    { npcs: ["npc_07", "npc_11", "npc_14", "npc_15", "npc_16"], line: "古籍室重新开放了。那本《拉拉米古树考》，现在总算能翻开看看了。" },
  ],
};

export function projectSpecificCongrats(projectId: TownProjectId, npcId: string): string | undefined {
  if (projectId === "rebuild_clock_plaza") return undefined;
  const group = PROJECT_CONGRATS_GROUPS[projectId]?.find((g) => g.npcs.includes(npcId));
  return group?.line;
}

export const WATT_ENGINEERING_MAILS: Readonly<Record<1 | 2 | 3, {
  subject: string;
  body: string;
}>> = {
  1: {
    subject: "我昨晚喝了三杯黑咖啡画出了自动收集器！",
    body: "薇拉说你工程科到一阶了。我把料仓和自动收集器的图纸留在水车磨坊了。来时带杯咖啡，好吗？",
  },
  2: {
    subject: "重磅发明：全自动『产线调度中枢』搞定啦！",
    body: "工程科二阶了！产线调度中枢终于能装了。来工坊看看尺寸吧，我在图书馆留了本手记。",
  },
  3: {
    subject: "工程科满级！连庄稼都能自动收割分流啦！",
    body: "三阶啦！现在能装田间自动收割机，也能给中枢加上星级分流。你来时我给你看看新阀门。",
  },
};

export const WORLD_TREE_STAGE_DIALOGUES: Readonly<Record<number, string>> = {
  1: "叶琳走上古坛石阶：「刚才在木屋那边，我就听见林子里的风声和鸟鸣全都朝着古坛汇聚过来。沉睡了这么多年的世界树，真的在你手里重新抽芽了。往后只要备齐材料，随时来森林小木屋找我调配『树灵培育剂』吧。」",
  2: "叶琳：「世界树长到第二阶了！粗壮的新根把古坛下方封尘百年的第一段中空树塔——『浸水根窟』（1至4层）撑开了，里面孕育着『深海原矿』与『树根润露』。古树还赐了你一道『根系汲取』之力，下去探查前记得备好装备与药剂。」",
  3: "叶琳：「第三阶的主干彻底挺立起来了！巨木主干内部的中空回廊——『古木树心』（5至8层）已经贯通，木质壁上凝结着坚韧的『世界树树脂』和地脉带上来的『黑曜石』。」",
  4: "叶琳：「第四阶的树冠已经探入山谷云层了。古树赐予了你『树心重击』之力，同时上层『云端树冠』（9至12层）也已架通藤梯，枝叶间结着璀璨的『辉石』与飘落的『辉光晶羽』。」",
  5: "叶琳：「第五阶……百年前《拉拉米古树考》里记载的遮天巨木，终于完完整整地重现了。云端树冠第十二层之上通往天际的『无限穹顶』（13层及以上）已经彻底敞开，你随时可以继续培育古树。」",
  6: "叶琳：「古树的生机与你已经完全融为一体了，它赐给你的第三道守护『穹顶辉佑』，能在你激战力竭时源源不断地为你回涌生机。」",
};

/** 按当前存档进度动态覆盖 4 档渐进档案（防止未开启时剧透，开启后自动升级） */
export function resolveDynamicDossierStages(
  world: Pick<GameWorld, "townProjects"> | undefined,
  npcId: string,
  baseStages: readonly NpcDossierStage[] | undefined,
): NpcDossierStage[] | undefined {
  if (!baseStages?.length) return undefined;
  const stages = baseStages.map((s) => ({ ...s }));
  const tp = world?.townProjects;
  const aquaTier = tp?.finnAquaculture?.tier ?? 0;
  const wtPlanted = Boolean(tp?.worldTree?.planted);

  if (npcId === "npc_15" && aquaTier >= 1) {
    const s80 = stages.find((s) => s.minAffinity >= 80);
    if (s80 && !s80.body.includes("网箱水产养殖")) {
      s80.body = s80.body.replace(
        "把自己用轻木和羽毛削的独门浮漂送给了你。",
        "把自己用轻木和羽毛削的独门浮漂送给了你，还将海滩与湖区的网箱水产养殖托付给你合伙操持。",
      );
    }
  }
  if (npcId === "npc_16" && wtPlanted) {
    const s80 = stages.find((s) => s.minAffinity >= 80);
    if (s80 && !s80.body.includes("拉拉米世界树")) {
      s80.body = `${s80.body} 如今更与你一同调配树灵培育剂，在深林中并肩守护重新苏醒的拉拉米世界树。`;
    }
  }
  return stages;
}

/** 按当前存档进度动态拼接 NPC AI 提示词卡的进展上下文 */
export function resolveDynamicPersonaSuffix(
  world: Pick<GameWorld, "townProjects" | "automation">,
  npcId: string,
): string {
  const tp = world.townProjects;
  const parts: string[] = [];
  const aquaTier = tp?.finnAquaculture?.tier ?? 0;
  const ghTier = tp?.farmGreenhouse?.tier ?? 0;
  const wtPlanted = Boolean(tp?.worldTree?.planted);
  const wtStage = tp?.worldTree?.stage ?? 0;
  const hubLevel = world.automation?.hubLevel ?? 0;

  if (npcId === "npc_15" && aquaTier >= 1) {
    parts.push(`你已与玩家合伙建成了海滩码头与林间湖北岸的水产养殖网箱（当前 ${aquaTier} 阶），每天上午巡查海滩网箱、中午去广场喷泉午休、下午巡查湖区北岸淡水网箱，干劲十足。`);
  }
  if (npcId === "npc_16" && wtPlanted) {
    parts.push(`玩家已在森林中心古坛种下并唤醒了拉拉米世界树（当前 ${wtStage} 阶），你负责在森林小木屋调配树灵培育剂，并叮嘱玩家探索中空树塔时注意安全（仍严守精灵耳身世留白，不把世界树与精灵种族扯上关系）。`);
  }
  if (npcId === "npc_04" && ghTier >= 1) {
    parts.push(`你与三工匠已为玩家建成了 ${ghTier} 阶反季农场温室，闲聊时可自然关心温室通风与采光。`);
  }
  if (npcId === "npc_06" && hubLevel >= 1) {
    parts.push(`玩家农场已安装你设计的产线调度中枢（${hubLevel} 级）与自动化套件，你对这套工业自动化杰作非常自豪。`);
  }
  return parts.length ? `【当前进展：${parts.join(" ")}】` : "";
}

/** 按当前存档进度返回 DLC / 自动化达成后的专属动态问候候选句 */
export function resolveDynamicGreetingOverrides(
  world: Pick<GameWorld, "townProjects" | "automation">,
  npcId: string,
  tier: "stranger" | "known" | "familiar" | "friend" | "close",
): string[] {
  const tp = world.townProjects;
  const aquaTier = tp?.finnAquaculture?.tier ?? 0;
  const ghTier = tp?.farmGreenhouse?.tier ?? 0;
  const wtPlanted = Boolean(tp?.worldTree?.planted);
  const wtStage = tp?.worldTree?.stage ?? 0;
  const hubLevel = world.automation?.hubLevel ?? 0;
  const lines: string[] = [];

  if (aquaTier >= 1) {
    if (npcId === "npc_15") {
      if (tier === "known") lines.push("撒鱼食的时候，网箱里的水面像下了一阵雨。");
      if (tier === "familiar") lines.push("上午去海边看浮排，下午去湖边量水温。现在我口袋里常装着两本湿漉漉的笔记。");
      if (tier === "friend") lines.push("以前醒来先看看天上的云。现在也看，不过是在收鱼箱的水面上看。");
      if (tier === "close") lines.push("我来喂鱼、照看网箱。鱼和鲜鱼子放在岸边的收鱼箱里，你随时可以去取。");
    } else if (npcId === "npc_14" && (tier === "familiar" || tier === "friend" || tier === "close")) {
      lines.push("芬恩给我看了他记水温的本子。以前画满鱼的那几页，他还留着。");
    } else if (npcId === "npc_09" && (tier === "friend" || tier === "close")) {
      lines.push("现在回港，先看见浮排，再看见芬恩。他一弯腰喂海鲷，人就不见了。");
    } else if (npcId === "npc_12" && (tier === "friend" || tier === "close")) {
      lines.push("芬恩的网箱里出了鲜鱼子。我想试试配烤鱼，盐得少放一点。");
    } else if (npcId === "npc_02" && (tier === "friend" || tier === "close")) {
      lines.push("网箱里的鲜鱼子能做鱼子酱。带 1 份鱼子酱来后厨，我教你烤『鱼子酱黄油脆吐司』。");
    } else if (npcId === "npc_10" && tier === "familiar") {
      lines.push("副船长，我在网箱边撒了一把鱼食。整支舰队都掉头了！");
    } else if (npcId === "npc_03" && tier === "familiar") {
      lines.push("芬恩哥哥中午来广场吃饭。我终于可以问问他，鱼在网箱里怎么睡觉。");
    }
  }

  if (ghTier >= 1) {
    if (npcId === "npc_04" && (tier === "friend" || tier === "close")) {
      lines.push("温室的天窗用着顺手吗？我最喜欢早上推开它的时候，玻璃上的水珠会排着队往下跑。");
    } else if (npcId === "npc_01" && (tier === "familiar" || tier === "friend")) {
      lines.push("温室里打算种哪一季的菜？反季种子在柜台订，价钱翻倍，第二天早上寄到邮箱。");
    } else if (npcId === "npc_06" && tier === "friend") {
      lines.push("温室底下那圈水管，我算了一整晚。下雪的时候，最靠窗的那株苗也该暖和了。");
    }
  }

  if (wtPlanted) {
    if (npcId === "npc_16") {
      if (tier === "known") lines.push("中心古坛那边，世界树醒了。我巡林时会多走一段，去看看它。");
      if (tier === "familiar") lines.push("夜里在木屋里，偶尔能听见世界树的叶子响。附近的松枝倒是一动不动。");
      if (tier === "friend" && wtStage >= 2) lines.push("浸水根窟脚下滑，云端树冠风大。进中空树塔前，记得检查武器，带上温蒂配的药。");
      if (tier === "close") lines.push("巡林笔记里，古坛那一页空了很久。我一直以为，世界树醒来的那天，会由下一任巡林员来写。");
    } else if (wtStage >= 2) {
      if (npcId === "npc_07" && tier === "friend") {
        lines.push("《拉拉米古树考》有一页插图。现在把书举到图书馆东窗前，树冠的轮廓正好能对上。");
      } else if (npcId === "npc_18" && tier === "friend") {
        lines.push("树根润露、世界树树脂、辉光晶羽，这几个名字我都写在药柜上了。去树塔深处，记得带一瓶辉羽复苏剂。");
      } else if (npcId === "npc_05" && tier === "friend") {
        lines.push("深海原矿、黑曜石、辉石。用树塔里的材料试了几次，第一块辉金就磨钝了我两把锉刀。");
      }
    }
  }

  if (hubLevel >= 1 && npcId === "npc_06" && (tier === "friend" || tier === "close")) {
    lines.push("早上六点，产线调度中枢一启动，我就想去听听自动收集器的声音。收鸡蛋和收奶酪，听起来一样吗？");
  }

  if (tp?.forestShortcutUnlocked) {
    if (npcId === "npc_16") {
      if (tier === "known") lines.push(FOREST_SHORTCUT_COPY.greetings.yelinKnown);
      if (tier === "familiar" || tier === "friend") lines.push(FOREST_SHORTCUT_COPY.greetings.yelinFamiliar);
    } else if (npcId === "npc_17" && tier === "familiar") {
      lines.push(FOREST_SHORTCUT_COPY.greetings.woodFamiliar);
    }
  }

  return lines;
}

/** 叶琳「林间近道」完整文案包（清晨来信、修通演出、常态差分台词） */
export const FOREST_SHORTCUT_COPY = {
  inviteMail: {
    id: "letter_eileen_forest_shortcut_unlock",
    fromId: "npc_16",
    fromName: "叶琳",
    subject: "关于农场后山那条旧巡林小径的事",
    body: [
      "早。前几天在林子里巡查时，常看见你背着沉甸甸的木料和山货，从森林西口一路绕过整座海湾镇回农场，一趟下来在路上就要耽搁小一个钟头。",
      "其实在你农场东北角沿着山脚的溪涧过来，有一条历代巡林员走惯的林间旧径，能绕开镇街直通森林。以前为了防人乱闯深林惊扰幼苗，我用荆棘把路口拦住了；不过你一向懂林子里的规矩，这条路可以向你敞开。",
      "只是小径中间跨溪的踏脚木栈板去年被秋雨冲散了，你要是手头有 12 根木材，随时带到森林小木屋来找我，我们一起把栈板和指路桩钉好，往后你进出林子就能省下大半工夫了。",
      "",
      "【新基建解锁 · 林间近道】与叶琳好感度已达 40！携带 木材×12 前往 森林小木屋 找叶琳（调用 visit(place='叶琳家', action='build', item='林间近道')），即可修通农场东北角直通森林的近道（单程耗时由 54 分钟缩短至 16 分钟）。",
    ].join("\n"),
  },
  dayAffairHint:
    "【可修筑 · 林间近道】巡林员叶琳愿向你开放后山旧巡林小径。带 木材×12 去 森林小木屋 找她钉好跨溪栈板（visit(place='叶琳家', action='build', item='林间近道')），即可打通农场东北角直达森林的近道（省时 70%）。",
  buildDialogue: [
    "(叶琳接过木材，利落地用巡林短斧劈出榫口，带你来到后山溪涧边，三两下将厚实的松木栈板架在青石上钉紧，又在路口立起一枚刻着橡叶记号的木路标)",
    "叶琳：「……好了，跨溪的踏脚木板已经楔死在石槽里，拦路的荆棘我也挪开了。你看这根木桩上的橡叶刻痕——顺着它往西走，一刻钟就能直接跨进你农场的东北角。」",
    "叶琳：「这条巡林小径平时只有我和林子里的鹿群会走，既清静又近便。往后你不管是来林子里捡蘑菇、砍木料，还是来木屋找我，都不用再绕镇中心那条远路了。」",
  ].join("\n"),
  buildSystemNote:
    "【林间近道 · 已修通】农场东北角至东侧森林的直达捷径已永久开启！往返农场与森林的单程耗时已由 54 分钟大幅缩短至 16 分钟。",
  buildSummary:
    "与巡林员叶琳用 12 根木材修好了后山溪涧的跨溪栈板与橡叶木路标，永久打通农场东北角直达森林的巡林近道",
  greetings: {
    replacedYelinKnown: "林子里湿气重，走累了可以在前面那块干净的树桩上歇会儿。",
    yelinKnown:
      "走后山的近道，过溪时踩木板中间。两边容易长青苔。",
    yelinFamiliar:
      "沿着近道走，闻见松脂里混了一点庄稼的香气，就快到农场东北角了。",
    woodFamiliar:
      "以前只有周四去间伐，叶琳才让我走那条小径。现在从后山回农场，肩上的木头都像轻了一半。",
  },
} as const;

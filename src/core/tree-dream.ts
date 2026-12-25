import {grantResearchXp} from "./research.ts";
import type { Bot } from "../types.ts";
import { dreamSight } from "./dream-sights.ts";
import { recordToday } from "./memory.ts";
import type { GameWorld } from "./world.ts";
import { ensureWorldTree, WORLD_TREE_MONSTERS } from "./world-tree.ts";
import { armedCombatStats, simulateTowerBattle } from "./mine.ts";
import { scalePartyMonster, simulatePartyEncounter } from "./party-expedition.ts";
import { resourceItem } from "../data/items.ts";
import { addItemsToBag } from "./inventory.ts";
import { enqueueMail } from "./mailbox.ts";
import { recordCompendiumDiscovery } from "./compendium.ts";
import { tryConsumeReviveElixir } from "./culinary.ts";

type Loot = Record<string, number>;
type DreamEvent = "shadow_gardener" | "root_snare" | "shop";
const wares = [
  { id:"mirror", name:"昨日的倒影", cost:3, effect:"照出园丁遗失的影子" },
  { id:"twig", name:"逆生树枝", cost:3, effect:"休憩时将溢出的治疗转为护盾" },
  { id:"map", name:"空白地图", cost:2, effect:"提前看见隔一站的去处与守卫" },
  { id:"tea", name:"松针茶", cost:1, effect:"立即恢复 15 点健康", drink:true },
  { id:"juice", name:"赤霞果汁", cost:2, effect:"攻击+3", drink:true, bonus:{atk:3} },
  { id:"soup", name:"树皮浓汤", cost:2, effect:"防御+2", drink:true, bonus:{def:2} },
  { id:"mist", name:"晨雾花露", cost:2, effect:"元素抗性+2", drink:true, bonus:{res:2} },
  { id:"bell", name:"风铃花茶", cost:2, effect:"敏捷+3", drink:true, bonus:{agi:3} },
  { id:"honey", name:"琥珀蜜", cost:2, effect:"立即获得15点护盾", drink:true },
  { id:"stars", name:"星光特调", cost:5, effect:"攻防抗敏各+2", drink:true, bonus:{atk:2,def:2,res:2,agi:2} },
];
type Room = { name: string; enemy?: string; reward?: Loot; rest?: boolean; event?: DreamEvent; relic?: string };
interface Traveller {
  trail?: string[];
  weapon: import("../types.ts").MineWeapon;
  step: number;
  position?: string;
  locked: Loot;
  cargo: Loot;
  shield: number;
  blessings: string[];
  ranks?: Record<string,number>;
  relics: string[];
  drinks?:string[];
  teaStallUsed?:boolean;
  rangBell?:boolean;
  stops?:string[];
  dew: number;
  waiting?: string;
  companions?: string[];
  revision?: number;
  pendingBlessing?: string[];
  pendingEvent?: DreamEvent;
}

export interface DreamDay {
  day: number;
  battles?: DreamBattle[];
  entered: string[];
  run?: {
    stage: number;
    paths: Room[][];
    cleared: string[];
    visited?: string[];
    remainder?: Loot;
    cursor?: number;
    players: Record<string, Traveller>;
  };
}

export function routes(day: number, stage: number, seed:number, weather:GameWorld["weather"]["type"]): Room[][] {
  const roll = (salt:number) => {
    let x = seed ^ Math.imul(day, 2654435761) ^ salt;
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return (x ^ (x >>> 16)) >>> 0;
  };
  const roots: Room[][] = [
    [{ name: "盘根大厅", enemy: day % 2 ? "root_serpent" : "bog_mossling" }],
    [{ name: "树液瀑布", reward: { root_dew: 1, deep_sea_ore: 1 } }, { name: "荧菌花园", rest: true }, {name:"松针小铺",event:"shop"}],
    [{ name: "潮根王庭", enemy: "boss_tide_root", reward: { obsidian_ore: 2, deep_sea_ore: 3 } }, { name: "蜂巢小径", reward: { root_dew: 1 } }],
    [{ name: "年轮圣堂", rest: true }, { name: "无影园丁", event: "shadow_gardener" }],
    [{ name: "古鹿圣坛", enemy: "boss_ancient_stag", reward: { deep_sea_ore: 6, root_dew: 3, obsidian_ore: 3, world_tree_resin: 1 } }],
  ];
  if (stage >= 4) roots.push(
    [{ name: "初晴台", rest: true }],
    [{ name: "雨庭", enemy: "lumen_wisp", reward: { obsidian_ore: 4 } }, { name: "雷鸣岛", enemy: "cloud_falcon", reward: { world_tree_resin: 2 } }],
    [{ name: "星落岛", reward: { obsidian_ore: 8, world_tree_resin: 4, lumen_ore: 2, lumen_feather: 1 }, relic: "空白地图" }],
    [{ name: "风铃岛", rest: true }, { name: "漂流遗迹", reward: { lumen_ore: 2 } }, { name: "倒悬风道", event: "root_snare" }],
    [{ name: "天穹之巅", enemy: "boss_canopy_spirit", reward: { lumen_ore: 3, lumen_feather: 2 } }],
  );
  if (stage >= 3) {
    const rare:Room[] = [
      {name:"提灯浅湾",enemy:"lantern_cap"},{name:"断枝长桥",enemy:"twig_mantis"},{name:"空壳剧院",enemy:"hollow_doll"},
      {name:"琥珀回廊",enemy:"obsidian_beetle",reward:{deep_sea_ore:3}},
      {name:"灯蛾巢",enemy:"spore_moth",reward:{obsidian_ore:1}},
      {name:"滴翠石床",rest:true},
    ];
    roots[2]!.push(rare[roll(1)%rare.length]!);
  }
  if (weather==="rain" || weather==="storm") roots[3]!.push({name:"听雨根廊",reward:{root_dew:2}});
  if (weather==="snow") roots[1]!.push({name:"雪下暖穴",rest:true});
  if (stage>=5) {
    const islands:Room[] = [
      {name:"眠云牧场",enemy:"cloud_wool"},{name:"虹镜回廊",enemy:"prism_butterfly"},{name:"追日峰",enemy:"sun_hawk"},
      {name:"花粉浮洲",reward:{world_tree_resin:2}},
      {name:"星砂浅滩",reward:{lumen_ore:1,lumen_feather:1}},
      {name:"镜湖悬庭",rest:true},
    ];
    roots[6]!.push(islands[roll(2)%islands.length]!);
    if (weather==="sunny") roots[8]!.push({name:"向阳花市",event:"shop"});
  }
  return roots;
}

function merge(into: Loot, items: Loot) {
  for (const [id, n] of Object.entries(items)) into[id] = (into[id] ?? 0) + n;
}
function logDream(world: GameWorld, bot: Bot, text: string) {
  const tree = ensureWorldTree(world);
  const entries = (tree.dreamLogs ??= {})[bot.id] ??= [];
  entries.push({ day: world.day, text });
  if (entries.length > 60) entries.splice(0, entries.length - 60);
}
export function writeDreamJournal(world: GameWorld, bot: Bot, text: string) {
  const body = text.trim().slice(0, 200);
  if (!body) return false;
  const tree = ensureWorldTree(world);
  const entries = (tree.dreamJournals ??= {})[bot.id] ??= [];
  if (tree.dream?.day !== world.day || !tree.dream.entered.includes(bot.id)) return false;
  const companions = tree.dream.run?.players[bot.id]?.companions ?? [];
  const existing = entries.findLastIndex(entry => entry.day === world.day);
  if (existing >= 0) entries[existing]!.text = body;
  else entries.push({ day: world.day, text: body, companions });
  const logs = (tree.dreamLogs ??= {})[bot.id] ??= [];
  const logIndex = logs.findLastIndex(entry => entry.day === world.day && entry.text.startsWith("探索手记："));
  if (logIndex >= 0) logs[logIndex] = { day: world.day, text: "探索手记：" + body };
  else logDream(world, bot, "探索手记：" + body);
  return true;
}
const BLESSINGS = [
  ["新芽", "战后恢复 5 点健康"], ["荆棘", "防御与元素抗性 +2；受击时反刺"],
  ["疾风", "攻击力 +4，敏捷 +3；每三回合追击"], ["雷鸣", "攻击力 +8；第二回合破势"],
  ["繁花", "每场战斗开始获得 6 点护盾"], ["星辉", "所有战斗属性 +2"],
  ["新芽·含露","战后恢复3点健康，溢出治疗转盾"],
  ["荆棘·木甲","开战时有护盾则防御与抗性各+4"],
  ["疾风·轻羽","敏捷+6，无盾时再加4攻击"],
  ["雷鸣·引雷","每滴梦露增加2攻击，最多计4滴"],
  ["繁花·花环","每种祝福提供2点开战护盾"],
  ["星辉·聚光","普通战额外获得1滴梦露"],
] as const;
function blessingLabel(id: string) { return BLESSINGS.find(x => x[0] === id)?.[1] ?? id; }
export function dreamBlessings(p:Traveller) {
  return p.blessings.map(id=>p.ranks?.[id] ? id+"×"+p.ranks[id] : id);
}
function victoryEffects(p:Traveller,bot:Bot,boss:boolean,standing:boolean,enemy:string) {
  const level = (id:string)=>p.blessings.includes(id) ? p.ranks?.[id] ?? 1 : 0;
  let text = "";
  if (!boss) {
    const bonus = level("星辉·聚光");
    p.dew += 3 + bonus;
    if(enemy==="hollow_doll"){p.dew+=2;text+="木偶的空壳里另藏了两滴梦露。";}
    if(enemy==="sun_hawk")text+="逐日白隼留下第四个祝福候选。";
    text += "拾得三滴梦露。" + (bonus ? "星辉·聚光另凝出"+bonus+"滴。" : "");
  }
  if (!standing) return text;
  const dew = level("新芽·含露");
  const healing = 5*level("新芽")+3*dew;
  const restored = Math.min(100-bot.hp,healing);
  bot.hp += restored;
  if (restored) text += "新芽恢复"+restored+"点健康。";
  if (dew && healing>restored) {
    p.shield += healing-restored;
    text += "含露将余下的治疗化为"+(healing-restored)+"点护盾。";
  }
  return text;
}

function lightningRate(p:Traveller){
  return p.blessings.includes("雷鸣·引雷")?2*(p.ranks?.["雷鸣·引雷"]??1):0;
}

function shopQuote(p:Traveller,basket:typeof wares){
  const cost=basket.reduce((sum,w)=>sum+w.cost,0);
  const left=p.dew-cost;
  const rate=lightningRate(p);
  const loss=(Math.min(4,p.dew)-Math.min(4,left))*rate;
  return {left,detail:"共"+cost+" 梦露，余"+left+(loss?"，引雷攻击-"+loss:"")};
}

function shopOptions(world:GameWorld,bot:Bot,p:Traveller){
  // 货架只随日期和店铺轮换，松针小铺始终保留园丁支线的倒影。
  const absent = p.position==="松针小铺"
    ? ["twig","map",null][world.day%3]
    : ["mirror","twig","map",null][(world.day+(p.position==="初晴台"?1:2))%4];
  const prefix=world.day+":"+p.step+":"+encodeURIComponent(bot.id)+":"+p.dew+":"+(p.revision??0)+":event:shop:";
  return wares.filter(w=>w.id!==absent && p.dew>=w.cost && (w.drink
    ? w.id==="tea"?bot.hp<100:!p.drinks?.includes(w.name)
    : p.relics.length<3&&!p.relics.includes(w.name))).map(w=>{
      return {key:prefix+w.id,label:w.name+"（"+shopQuote(p,[w]).detail+"）"+w.effect};
    });
}

const smallStops:Record<string,[string,string,string]>={
  树液瀑布:["falls","往倒流的瀑布里放片叶子","叶子升到树梢，又接回了原来的枝头。"],
  荧菌花园:["table","在无人茶会上坐一会儿","对面的椅子自己往前挪了挪。茶凉以前，谁也没有说话。"],
  蜂巢小径:["name","把名字说给路旁的老树听","老树试着念了一遍你的名字。树洞里传出一阵含糊的笑。"],
  星落岛:["lost","翻翻云海失物招领簿","失物：一小段午后。拾得地点：午睡醒来的枕边。尚无人认领。"],
  听雨根廊:["rain","用指尖接住檐下的雨","雨点在掌心滚了半圈，露出里面小得几乎看不清的彩虹。"],
  漂流遗迹:["glide","回头找滑翔时留下的尾迹","风把那道白线打成了结，挂在断桥尽头。"],
};

function encounters(world:GameWorld,bot:Bot,p:Traveller):[string,string,string][]{
  const tree=ensureWorldTree(world),facts=tree.dreamFacts?.[bot.id]??[];
  const stop=smallStops[p.position??""];
  if(stop)return [stop];
  if(p.position==="初晴台"&&!facts.includes("cloudHome")){
    const start=facts.find(f=>f.startsWith("cloud:"));
    if(!start)return [["cloud","替迷路的小云指向山谷","小云蹭了蹭你的袖口，一步三回头地飘走了。"]];
    if(start!=="cloud:"+world.day)return [["cloudHome","朝带着一大家子回来的小云招手","一阵细雨只下在你的掌心。小云把家人一朵朵介绍给你。"]];
  }
  if(p.position==="年轮圣堂"&&!facts.includes("echoEnd")){
    const start=facts.find(f=>f.startsWith("echo:"));
    if(start)return start==="echo:"+world.day?[]:[["echoEnd","沿着上次的脚印走一遍","脚印走到岔路便停了。这一回，轮到你选方向。"]];
    const past=tree.dreamLogs?.[bot.id]?.findLast(h=>h.day===world.day-1&&Object.hasOwn(smallStops,h.text.split("：")[0]!));
    if(past)return [["echo","和年轮里昨天的自己打个招呼","你认出了昨天经过的"+past.text.split("：")[0]+"。那时的你停了一下，像是也看到了这边。"]];
  }
  return [];
}

export function dreamNotebook(world:GameWorld,bot:Bot) {
  const today = world.townProjects?.worldTree?.dream;
  const p = today?.day === world.day ? today.run?.players[bot.id] : undefined;
  if (!p) return;
  return { 本人路线:p.trail ?? (p.position ? [p.position] : []), 武器:p.weapon,
    当前健康:bot.hp, 当前体力:bot.energy, 梦露:p.dew, 携带素材:p.cargo, 刷新:"次日路线重排" };
}

export function dreamOptions(world: GameWorld, bot: Bot) {
  const tree = ensureWorldTree(world);
  const today = tree.dream?.day === world.day ? tree.dream : undefined;
  const run = today?.run;
  const p = run?.players[bot.id];
  if (!p || !run) {
    const available = tree.planted && tree.stage >= 2 && (!today || (!!run && !today.entered.includes(bot.id)));
    return available ? [{ key: world.day + ":enter", label: "入梦" }] : [];
  }
  if (p.step >= run.paths.length) return [{ key: world.day + ":finish:leave", label: "整理手记并带着收获离开" }];
  if (p.pendingEvent === "shop") {
    const prefix = world.day + ":" + p.step + ":event:shop:";
    return [
      ...shopOptions(world,bot,p),
      {key:prefix+"pass",label:"不买，继续前行"},
      {key:prefix+"retreat",label:"携带收获离开"}
    ];
  }
  if (p.pendingEvent === "shadow_gardener") {
    const facts = tree.dreamFacts?.[bot.id] ?? [];
    const returned = facts.includes("shadow_returned");
    const borrowed = facts.some(f=>f.startsWith("shadow_loan:"));
    return [
      { key: world.day + ":event:shadow_gardener:ask", label: returned ? "看看她的影子还在不在" : borrowed ? "请她让两道影子各走一步" : "问问她的影子去了哪里" },
      ...(!returned && !borrowed ? [{key:world.day+":event:shadow_gardener:lend",label:"把影子借给她，约好下次来取"}] : []),
      ...(!returned && !borrowed && p.relics.includes("昨日的倒影") ? [{key:world.day+":event:shadow_gardener:mirror",label:"用昨日的倒影照一照树根"}] : []),
      ...(!returned && !borrowed && bot.energy >= 10 ? [{ key: world.day + ":event:shadow_gardener:help", label: "留下十点体力，帮她把影子引回树下" }] : []),
      { key: world.day + ":event:shadow_gardener:continue", label: "不打扰她，继续前行" },
      { key: world.day + ":event:shadow_gardener:retreat", label: "携带收获离开" },
    ];
  }
  if (p.pendingEvent === "root_snare") return [
    { key: world.day + ":event:root_snare:brace", label: "抓紧枝条硬撑过去（损失 15 点健康）" },
    ...(bot.energy >= 10 ? [{ key: world.day + ":event:root_snare:energy", label: "花十点体力稳住身形" }] : []),
    ...(bot.bag.some(item => item.id === "climbing_rope" && item.count > 0)
      ? [{ key: world.day + ":event:root_snare:rope", label: "消耗攀爬绳安全越过" }] : []),
    { key: world.day + ":event:root_snare:retreat", label: "携带收获离开" },
  ];
  const ahead = p.relics.includes("空白地图") ? run.paths[p.step + 1]?.map(r =>
    r.name + (run.cleared.includes(r.name) ? "（已清）" : r.enemy ? "·" + WORLD_TREE_MONSTERS.find(m => m.id === r.enemy)!.name : "")
  ).join("、") : undefined;
  const token = world.day + ":" + p.step + ":" + (p.revision ? "v"+p.revision+":" : "");
  const rally = run.paths[p.step]!.flatMap((room,i) => {
    if (!room.enemy || run.cleared.includes(room.name) || (p.waiting && p.waiting!==room.name)) return [];
    const allies = Object.entries(run.players).filter(([id,t])=>id!==bot.id && t.waiting===room.name && t.step===p.step);
    const actions = p.waiting ? [{key:token+"cancel",label:"取消等待"}] :
      [{key:token+"wait:"+i,label:"在"+room.name+"等候并同意同行"}];
    if (allies.length) actions.push({
      key:token+"join:"+allies.map(([id,t])=>encodeURIComponent(id)+"-"+t.revision).join(",")+":"+i,
      label:"与"+allies.map(([id])=>world.bots.get(id)?.name).join("、")+"共同迎战 "+room.name
    });
    if (!p.pendingBlessing) return actions;
    return actions.flatMap(action=>[
      ...p.pendingBlessing!.flatMap((id,index)=>p.blessings.length<6 || p.blessings.includes(id)
        ? [{key:action.key+":take:"+index,label:"取「"+id+"」并"+action.label}] : []),
      {key:action.key+":pass",label:"跳过祝福并"+action.label},
    ]);
  });
  const paths = run.paths[p.step]!.map((room, i) => ({
    key: token + i,
    label: room.name + (run.cleared.includes(room.name) ? "（已清，可通过）" :
      room.enemy==="sun_hawk" ? "（迎战逐日白隼，祝福多一项候选）" :
      room.enemy==="hollow_doll" ? "（迎战空心木偶，额外两滴梦露）" :
      room.enemy ? "（迎战）" : room.rest ? "（恢复12点健康）" : room.event === "root_snare" ? "（危险奇遇）" : room.event ? "（奇遇）" : room.relic ? "（奇物）" : "（采集）")
      + (ahead ? "；地图远望：" + ahead : ""),
  }));
  const blessings = p.pendingBlessing?.flatMap((id, i) => paths.flatMap((path, destination) =>
    p.blessings.includes(id)
      ? [{key:token+"blessing:"+i+":"+destination,label:"强化「"+id+"」至 "+((p.ranks?.[id]??1)+1)+" 级，前往 "+path.label}]
      : p.blessings.length < 6
      ? [{ key: token + "blessing:" + i + ":" + destination, label: "取「" + id + "」"+blessingLabel(id)+"，前往 " + path.label }]
      : p.blessings.map((old, replaceIndex) => ({
        key: token + "blessing:" + i + ":" + destination + ":" + replaceIndex,
        label: "用「" + id + "」替换「" + old + "」后前往 " + path.label,
      })))) ?? [];
  const skipBlessing = p.pendingBlessing?.length
    ? paths.map((path, destination) => ({ key: token + "skip:" + destination, label: "暂不选祝福，前往 " + path.label }))
    : [];
  const travel = p.pendingBlessing?.length ? [...blessings, ...skipBlessing] : paths;
  const training = travel.flatMap(option => {
    const parts = option.key.slice(token.length).split(":");
    const room = run.paths[p.step]![Number(parts[0] === "blessing" ? parts[2] : parts.at(-1))]!;
    if (!room.rest) return [];
    const slots = [...p.blessings];
    if (parts[0] === "blessing") {
      const chosen = p.pendingBlessing![Number(parts[1])]!;
      if (!slots.includes(chosen)) slots[Number(parts[3] ?? slots.length)] = chosen;
    }
    return slots.map((id, index) => ({
      key: option.key + ":train:" + index,
      label: option.label.replace("恢复12点健康", "不回血，强化「" + id + "」一级"),
    }));
  });
  const stall=p.position==="初晴台"&&!p.teaStallUsed&&!p.waiting?shopOptions(world,bot,p):[];
  const optional=[];
  const prefix=token+"event:aside:"+encodeURIComponent(bot.id)+":";
  if(!p.waiting)for(const [id,label] of encounters(world,bot,p))
    if(!p.stops?.includes(id))optional.push({key:prefix+id,label:label+"（5分钟）"});
  if(!p.waiting&&p.position==="盘根大厅"){
    const letter=tree.dreamLetters?.[bot.id];
    if(!letter)optional.push({key:prefix+"post",label:"替睡着的邮差把信塞进小门（5分钟）"});
    else if(!letter.delivered&&letter.day<world.day)optional.push({key:prefix+"reply",label:"拆开门底下写给你的回信（5分钟）"});
  }
  if(!p.waiting&&p.position==="风铃岛"&&!p.rangBell)
    optional.push({key:prefix+"bell",label:"敲响枝头的铜钟（同岛可听见，5分钟）"});
  return [...travel, ...training, ...rally, { key: token + "leave", label: "携带收获离开" },...stall,...optional];
}

export function dreamChoice(world:GameWorld,bot:Bot,key:string){
  const choices=dreamOptions(world,bot);
  const direct=choices.find(o=>o.key===key);
  if(direct||!key.includes(":event:shop:"))return direct;
  const prefix=key.slice(0,key.lastIndexOf(":")+1);
  const ids=key.slice(prefix.length).split("+");
  if(ids.length>wares.length||new Set(ids).size!==ids.length)return;
  const basket=wares.filter(w=>ids.includes(w.id)&&choices.some(o=>o.key===prefix+w.id));
  if(basket.length!==ids.length||basket.filter(w=>!w.drink).length>1)return;
  const p=ensureWorldTree(world).dream?.run?.players[bot.id];
  if(!p)return;
  const quote=shopQuote(p,basket);
  if(quote.left<0)return;
  return {key,label:basket.map(w=>w.name).join("、")+"（"+quote.detail+"）"};
}

type DreamRun = NonNullable<DreamDay["run"]>;
function clearRoom(world:GameWorld,run:DreamRun, room:Room) {
  if (room.enemy==="boss_canopy_spirit") {
    const tree=ensureWorldTree(world);
    const record=tree.canopyVictory;
    if (!record) tree.canopyVictory={firstDay:world.day,lastDay:world.day,clears:1};
    else if (record.lastDay!==world.day) {
      record.lastDay=world.day;
      record.clears++;
    }
  }
  run.cleared.push(room.name);
  for (const player of Object.values(run.players)) {
    if (player.waiting !== room.name) continue;
    player.waiting = undefined;
    player.revision = (player.revision ?? 0) + 1;
  }
}
export function personalStats(world:GameWorld,bot:Bot,p:Traveller,run:DreamRun) {
  const stats = armedCombatStats(bot, world.day, Math.min(7, run.stage),p.weapon);
  for(const w of wares)if(w.bonus&&p.drinks?.includes(w.name)){
    for(const k of ["atk","def","res","agi"] as const)stats[k]+=w.bonus[k]??0;
  }
  const extra = Math.max(0, run!.stage - 7);
  stats.atk += 2 * extra; stats.def += extra;
  const shielded = p.shield > 0;
  for (const blessing of p.blessings) {
    const rank=p.ranks?.[blessing]??1;
    if (blessing === "疾风") { stats.atk += 4*rank; stats.agi += 3*rank; }
    if (blessing === "疾风" && !stats.skills.includes("疾风追击")) stats.skills.push("疾风追击");
    if (blessing === "雷鸣") {
      stats.atk += 8*rank;
      if (!stats.skills.includes("雷鸣破势")) stats.skills.push("雷鸣破势");
    }
    if (blessing === "荆棘") {
      stats.def += 2*rank; stats.res += 2*rank;
      if (!stats.skills.includes("荆棘反刺")) stats.skills.push("荆棘反刺");
    }
    if (blessing === "星辉") { stats.atk += 2*rank; stats.def += 2*rank; stats.agi += 2*rank; stats.res += 2*rank; }
    if (blessing === "繁花") p.shield += 6*rank;
    if (blessing === "荆棘·木甲" && shielded) { stats.def += 4*rank; stats.res += 4*rank; }
    if (blessing === "疾风·轻羽") { stats.agi += 6*rank; if (!shielded) stats.atk += 4*rank; }
    if (blessing === "雷鸣·引雷") stats.atk += Math.min(4,p.dew)*2*rank;
    if (blessing === "繁花·花环") p.shield += p.blessings.length*2*rank;
  }
  return stats;
}

function offerBlessings(world:GameWorld,bot:Bot,p:Traveller,enemy:string) {
  const pool = BLESSINGS.map(([id]) => id);
  const seed = String(world.day) + ":" + bot.id + ":" + p.step;
  const first = [...seed].reduce((n,c)=>n+c.charCodeAt(0),0)%pool.length;
  p.pendingBlessing = [...pool.slice(first),...pool.slice(0,first)].slice(0,enemy==="sun_hawk"?4:3);
}

export interface DreamBattle {
  seq:number;
  site:string;
  name:string;
  act:string;
  enemy:string;
  won:boolean;
  members:{botId:string;weapon:Traveller["weapon"];hpBefore:number;totalHpLost:number;fainted:boolean}[];
}

function recordBattle(world:GameWorld,room:Room,won:boolean,members:DreamBattle["members"]) {
  const book=ensureWorldTree(world).dreamFauna??={};
  const entry=book[room.enemy!]??={first:world.bots.get(members[0]!.botId)!.name,day:world.day,level:2,visits:{} as Record<string,number>,wins:0};
  if(won){entry.wins++;entry.level=3;}
  for(const {botId} of members)entry.visits[botId]=(entry.visits[botId]??0)+1;
  const day=ensureWorldTree(world).dream!;
  const battles=day.battles??=[];
  const step=day.run!.players[members[0]!.botId]!.step;
  battles.push({seq:(battles.at(-1)?.seq??0)+1,site:"dream:"+day.day+":"+room.name,
    name:room.name,act:step>=5?"树冠":step>=2?"树心":"根窟",enemy:room.enemy!,won,members});
  if(battles.length>8)battles.shift();
}

function joinBattle(world:GameWorld,bot:Bot,room:Room,run:DreamRun) {
  const leader = run.players[bot.id]!;
  const roster = [bot,...Object.entries(run.players)
    .filter(([id,t])=>id!==bot.id && t.waiting===room.name && t.step===leader.step)
    .map(([id])=>world.bots.get(id)!)];
  const fighters = roster.map(member=>{
    const p = run.players[member.id]!;
    p.companions = [...new Set([...(p.companions??[]),...roster.filter(b=>b.id!==member.id).map(b=>b.name)])];
    p.waiting = undefined;
    p.position = room.name;
    if (p.trail?.at(-1) !== room.name) (p.trail ??= []).push(room.name);
    const stats = personalStats(world,member,p,run);
    return {bot:member,stats,armorLevel:member.gear?.armorLevel??0,hpBefore:member.hp,
      hp:member.hp,shieldLeft:p.shield+stats.mineShield,alive:member.hp>0,
      revivedByElixir:false,revivedByTeammate:false};
  });
  const enemy = WORLD_TREE_MONSTERS.find(m=>m.id===room.enemy)!;
  const battle = simulatePartyEncounter(fighters,enemy.isBoss ? scalePartyMonster(enemy,fighters.length) : enemy);
  const lines = [room.name+"："+roster.map(b=>b.name).join("、")+"共同迎战"+enemy.name+"。",...battle.roundLog];
  for (const f of fighters) {
    const p = run.players[f.bot.id]!;
    p.shield = Math.min(p.shield,f.shieldLeft);
    grantResearchXp(world,f.bot,"adventure",battle.won?20:6);
    if(battle.won && f.alive && f.bot.research?.adventure.mastery==="pursue")f.bot.energy=Math.min(100,f.bot.energy+3);
    f.bot.hp = Math.max(1,f.hp);
    if (!f.alive && tryConsumeReviveElixir(f.bot)) {
      f.bot.hp = 50;
      f.revivedByElixir = true;
      f.alive = true;
      lines.push(f.bot.name+"使用辉羽复苏剂醒来。");
    }
  }
  const helpers = fighters.filter(f=>f.alive);
  for (const f of fighters) {
    if (battle.won && !f.alive && helpers.length) {
      f.alive = true;
      lines.push(helpers.shift()!.bot.name+"扶起了"+f.bot.name+"。");
    }
  }
  const winners = fighters.filter(f=>battle.won && f.alive);
  recordBattle(world,room,battle.won,fighters.map(f=>({
    botId:f.bot.id,weapon:run.players[f.bot.id]!.weapon,hpBefore:f.hpBefore,
    totalHpLost:Math.max(0,f.hpBefore-Math.max(0,f.hp)),fainted:!f.alive
  })));
  if (winners.length) {
    clearRoom(world,run,room);
    const remainder = run.remainder ??= {};
    let cursor = run.cursor ?? 0;
    const loot = {...room.reward};
    if (!enemy.isBoss) merge(loot,{[enemy.dropId]:enemy.dropCount});
    for (const [id,count] of Object.entries(loot)) {
      const tenths = count*(10+3*(fighters.length-1))+(remainder[id]??0);
      remainder[id] = tenths%10;
      for (let n=0;n<Math.floor(tenths/10);n++) {
        const owner = winners[cursor++%winners.length]!.bot;
        merge(run.players[owner.id]!.cargo,{[id]:1});
      }
    }
    run.cursor = cursor;
  }
  let result = "";
  for (const f of fighters) {
    const p = run.players[f.bot.id]!;
    let text = dreamSight(room.name,world.day,world.weather.type,true,ensureWorldTree(world).dreamLogs?.[f.bot.id]??[])+lines.join(" ");
    if (!battle.won && f.revivedByElixir) {
      p.revision = (p.revision ?? 0) + 1;
      text += "恢复至 50 点健康，敌人仍在。";
    } else if (!winners.includes(f)) text += settle(world,f.bot,"战败");
    else {
      p.step++;
      text += victoryEffects(p,f.bot,enemy.isBoss===true,f.hp>0,enemy.id);
      if (!enemy.isBoss) offerBlessings(world,f.bot,p,enemy.id);
      if (room.enemy==="boss_ancient_stag") {
        merge(p.locked,p.cargo);
        p.cargo={};
        text+="树内收获已保住。";
      }
      if (p.step===run.paths.length) text+=settle(world,f.bot,"通关",room.enemy==="boss_canopy_spirit"?winners.length:0);
    }
    logDream(world,f.bot,text);
    if (f.bot===bot) result=text;
  }
  return result;
}

function arrive(world: GameWorld, bot: Bot, room: Room, p: Traveller, run: NonNullable<ReturnType<typeof ensureWorldTree>["dream"]>["run"], training?: string) {
  p.relics ??= [];
  p.position = room.name;
  if (p.trail?.at(-1) !== room.name) (p.trail ??= []).push(room.name);
  const cleared = run!.cleared.includes(room.name);
  const visited = run!.visited ??= [];
  if (!visited.includes(room.name)) visited.push(room.name);
  let text = room.name + "：" + dreamSight(room.name,world.day,world.weather.type,false,ensureWorldTree(world).dreamLogs?.[bot.id]??[]);
  if (cleared) text += "同伴已经走通了这里。";
  else if (room.event) {
    p.pendingEvent = room.event;
    if (room.event === "shop") return {text:text+"杯底刻着一行小字：奇物限一件，调饮各限一杯。你有 "+p.dew+" 滴梦露。"+shopHint(p),failed:false};
    if (room.event === "root_snare") return { text: text + "风把枝桥掀了个面。脚下是云海，头顶垂着几根还没断的藤。", failed: false };
    const facts = ensureWorldTree(world).dreamFacts?.[bot.id] ?? [];
    const scene = facts.includes("shadow_returned") ? "园丁在给薄荷浇水，叶片上落着她的影子。"
      : facts.some(f=>f.startsWith("shadow_loan:")) ? "园丁向你招手，脚边分明有两道影子。"
      : "一位没有影子的园丁正蹲在年轮旁，似乎在找什么。";
    return { text: text + scene, failed: false };
  }
  else if (room.rest && training) {
    const ranks = p.ranks ??= {};
    ranks[training] = (ranks[training] ?? 1) + 1;
    text += "你沿年轮描了一圈，「" + training + "」升至 " + ranks[training] + " 级。";
  } else if (room.rest) {
    if (p.relics.includes("逆生树枝") && bot.hp > 88) {
      p.shield += bot.hp - 88;
      text += "逆生树枝将溢出的治疗织成了护盾。";
    }
    bot.hp = Math.min(100, bot.hp + 12);
    text += "倚着树干歇了一会儿。";
  } else {
    if (room.enemy) {
      const enemy = WORLD_TREE_MONSTERS.find(m => m.id === room.enemy)!;
      const stats = personalStats(world,bot,p,run!);
      const battle = simulateTowerBattle(stats, bot.hp + p.shield, enemy, bot.name);
      const roundLog = battle.roundLog?.join(" ") ?? "";
      const remainingShield = Math.max(0, p.shield - battle.hpLost);
      recordBattle(world,room,battle.won,[{botId:bot.id,weapon:p.weapon,hpBefore:bot.hp,
        totalHpLost:Math.min(bot.hp,Math.max(0,battle.hpLost-p.shield)),fainted:battle.hpAfter<=0}]);
      grantResearchXp(world,bot,"adventure",battle.won?20:6);
      if(battle.won && bot.research?.adventure.mastery==="pursue")bot.energy=Math.min(100,bot.energy+3);
      bot.hp = Math.max(1, battle.hpAfter - remainingShield);
      p.shield = remainingShield;
      if (!battle.won) {
        if (battle.hpAfter <= 0 && tryConsumeReviveElixir(bot)) {
          bot.hp = 50;
          p.revision = (p.revision ?? 0) + 1;
          return { text: text + roundLog + "辉羽复苏剂生效，恢复至 50 点健康，守卫仍在。", failed: true };
        }
        return { text: text + roundLog + " " + settle(world, bot, "战败"), failed: true };
      }
      text += roundLog + " 战胜" + enemy.name + "。";
      text += victoryEffects(p,bot,enemy.isBoss===true,true,enemy.id);
      if (!enemy.isBoss) {
        merge(p.cargo, { [enemy.dropId]: enemy.dropCount });
      }
    }
    // 已清节点只提供通行权；公共宝箱和首领奖励由首次结算者领取一次。
    if (!cleared && room.reward) merge(p.cargo, room.reward);
    if (!cleared && room.relic && p.relics.length < 3 && !p.relics.includes(room.relic)) {
      p.relics.push(room.relic);
      text += ` 获得奇物「${room.relic}」：沿途节点会提前显露。`;
    }
    clearRoom(world,run!,room);
  }
  if(room.name==="初晴台")text+="叶伞下的小茶摊还开着。可以直接赶路，也可以停下来喝一杯。"+shopHint(p);
  p.step++;
  if (room.enemy === "boss_ancient_stag") {
    merge(p.locked, p.cargo); p.cargo = {}; text += "树内收获已保住。";
  }
  if (p.step === run!.paths.length) {
    text += settle(world, bot, cleared ? "通过" : "通关",!cleared&&room.enemy==="boss_canopy_spirit"?1:0);
  }
  return { text, failed: false };
}

export function releaseMeteor(world:GameWorld,bot:Bot) {
  const tree=ensureWorldTree(world);
  const visible=(b:Bot)=>!b.asleep && !tree.dream?.run?.players[b.id] &&
    !world.townLife.shallow?.miners[b.id]?.at &&
    ["farm","north_annex","town","beach","lake","forest","mountain","river"].includes(b.position.map);
  if(!visible(bot))return "请先来到户外。";
  if(world.time<1140||world.weather.type!=="sunny")return "等晴夜十九点以后再放吧。";
  if(tree.meteor?.day===world.day)return "今夜已经放过流星了。";
  const slot=bot.bag.findIndex(x=>x.id==="meteor_wish"&&x.count>0);
  if(slot<0)return "背包里没有流星之愿。";
  if(--bot.bag[slot]!.count===0)bot.bag.splice(slot,1);
  tree.meteor={day:world.day,time:world.time};
  for(const b of world.bots.values())if(visible(b)){
    logDream(world,b,"一颗金色的星星滑过山脊，快要熄灭时，又分成了三颗。");
  }
  return undefined;
}

function settle(world: GameWorld, bot: Bot, reason: "撤离" | "战败" | "通关" | "日终" | "通过", canopyWinners=0) {
  const run = ensureWorldTree(world).dream!.run!;
  const p = run.players[bot.id]!;
  if (reason === "战败") {
    for (const [id, n] of Object.entries(p.cargo)) p.cargo[id] = n - Math.round(Math.floor(n / 4)*(bot.research?.adventure.mastery==="survive"?.7:1));
  }
  merge(p.locked, p.cargo);
  if(reason==="通关" && p.position==="天穹之巅" && (ensureWorldTree(world).canopyVictory?.clears??0)>1)
    merge(p.locked,{meteor_wish:1});
  const items = Object.entries(p.locked).map(([id, n]) => resourceItem(id, n).item);
  const mail = items.length > 0 && !addItemsToBag(bot, items);
  if (!mail) for (const item of items) recordCompendiumDiscovery(world, bot, item.id);
  if (mail) enqueueMail(world, {
    day: world.day, recipient: bot.id, fromId: "npc_16", fromName: "叶琳",
    subject: "树下的行囊", body: "从树洞出来时你背包已经满了，收获都放在信里了。", items,
  });
  let result = reason + "：" + (items.map(x => x.name + "×" + x.count).join("、") || "空手而归") + (mail ? "（已寄回）" : "");
  if(canopyWinners){
    const pool=2000+1500*Math.max(0,Math.min(7,run.stage)-4)+100*Math.max(0,run.stage-7);
    const bonus=Math.floor(pool*(10+3*(canopyWinners-1))/(10*canopyWinners));
    bot.wallet+=bonus;
    result+="。云冠馈赠："+bonus+" G 已入账。";
  }
  const entries = (ensureWorldTree(world).dreamJournals ??= {})[bot.id] ??= [];
  const draft = entries.findLast(entry=>entry.day===world.day);
  const snapshot = {day:world.day,position:p.position??"树洞入口",companions:p.companions??[],
    blessings:dreamBlessings(p),relics:[...p.relics],drinks:p.drinks?.slice(),result};
  if (draft) Object.assign(draft,snapshot);
  else entries.push({...snapshot,text:""});
  delete run.players[bot.id];
  if (!Object.keys(run.players).length) delete ensureWorldTree(world).dream!.run;
  return result;
}

import {district,itinerary,field} from "./expedition-map.ts";
function dreamStep(world:GameWorld,run:DreamRun,bot:Bot,from:string,name:string,detail:string,start:number){
  const site=(s:string)=>"dream:"+world.day+":"+s;
  const rows=[["树洞入口"],...run.paths.map(row=>row.map(r=>r.name))];
  const names=rows.flat();
  const valid=names.includes(from)&&names.includes(name)&&new Set(names).size===names.length;
  const map=valid?district(ensureWorldTree(world).dreamSeed??0,world.day,site("树洞入口"),
    rows.flatMap((row,i)=>row.map(n=>({id:site(n),links:(rows[i+1]??[]).map(site)})))):undefined;
  const visited=new Set([site(from),site(name)]);
  const travel=map?{track:itinerary(map,site(from),bot.id,start,world.time,site(name)),
    rooms:[...visited].map(id=>{
      const chamber=field(map,id,visited);
      const depth=rows.findIndex(row=>row.some(n=>site(n)===id));
      chamber.act=depth>5?"树冠":depth>2?"树心":"根窟";
      return {field:chamber,nodes:[]};
    }),after:[]}:undefined;
  (bot.dreamRoute??=[]).push({travel,time:world.time,day:world.day,site:site(name),name,action:"dream",
    hp:bot.hp,detail,remaining:0,capacity:0,stage:0,won:!detail.includes("战败"),before:0,arrival:0});
}
export function closeDream(world: GameWorld) {
  const dream = world.townProjects?.worldTree?.dream;
  if (!dream) return;
  for (const id of Object.keys(dream.run?.players ?? {})) {
    const bot = world.bots.get(id);
    if (bot){
      const run=dream.run!,p=run.players[id]!,name=p.waiting??p.position??"树洞入口";
      const result=settle(world,bot,"日终");
      logDream(world,bot,result);
      dreamStep(world,run,bot,name,name,result,world.time);
    }
  }
  delete world.townProjects.worldTree!.dream;
}

export function shopHint(p?:Traveller){
  const rate=p?lightningRate(p):0;
  const hint="属性持续到醒来，同款不叠加。一次结账，多选时保留一个选项前缀，末尾商品代号用 + 连接（如 juice+tea）。";
  return rate?hint+"引雷按整单余额算，每滴加"+rate+"攻击，最多计4滴。":hint;
}

// The public choice token includes both day and position; a repeated click cannot advance twice.
export function chooseDream(world: GameWorld, bot: Bot, key: string,start=world.time) {
  const previous=world.townProjects?.worldTree?.dream?.run;
  const before=new Map(Object.entries(previous?.players??{}).map(([id,p])=>[id,{p,from:p.waiting??p.position??"树洞入口"}]));
  const priorBattle=world.townProjects?.worldTree?.dream?.battles?.at(-1);
  const result=resolveDream(world,bot,key);
  if(result===undefined)return;
  const tree=ensureWorldTree(world);
  const run=tree.dream?.run??previous;
  if(run){
    if(key.endsWith(":enter"))bot.dreamRoute=[];
    const latest=tree.dream?.battles?.at(-1);
    const battle=latest!==priorBattle?latest:undefined;
    const ids=new Set([bot.id,...battle?.members.map(m=>m.botId)??[]]);
    for(const id of ids){
      const actor=world.bots.get(id),prior=before.get(id),p=run.players[id]??prior?.p;
      if(!actor||!p)continue;
      const name=battle?.name??p.waiting??p.position??"树洞入口";
      dreamStep(world,run,actor,prior?.from??name,name,id===bot.id?result:tree.dreamLogs?.[id]?.at(-1)?.text??result,start);
      if(battle)Object.assign(actor.dreamRoute!.at(-1)!,{enemy:battle.enemy,won:battle.won});
    }
  }
  return result;
}
function resolveDream(world: GameWorld, bot: Bot, key: string) {
  if (!dreamChoice(world,bot,key)) return undefined;
  const tree = ensureWorldTree(world);
  if (key.endsWith(":enter")) {
    if (tree.dream?.day !== world.day) {
      tree.dream = { day: world.day, entered: [], run: {
        stage: tree.stage, paths: routes(world.day, tree.stage, tree.dreamSeed ??= Math.floor(Math.random()*0x100000000), world.weather.type), cleared: [], players: {},
      }};
    }
    const run = tree.dream.run!;
    tree.dream.entered.push(bot.id);
    run.players[bot.id] = {
      weapon:world.townLife.shallow?.miners[bot.id]?.weapon??"长剑",
      step: 0, locked: {}, cargo: {}, shield: Math.max(0, run.stage - 7) * 5,
      blessings: [], relics: [], dew:0, pendingBlessing: run.stage >= 3 ? ["新芽", "疾风", "星辉","荆棘"] : ["新芽", "疾风", "星辉"],
    };
    const intro = "进入年轮之梦。每人每天一次，最后一人离开后梦境关闭。";
    if (tree.dreamJournals?.[bot.id]?.length) return intro;
    return intro + "途中可主动撤离，带走全部材料。战败时已保住的材料不损失，其余每种每满四件损失一件。梦露、祝福和奇物会在醒来时消散。" +
      (run.stage >= 4 ? "通过古鹿圣坛可前往云冠。" : "世界树长到四阶才会通往云冠。");
  }
  const run = tree.dream!.run!;
  const p = run.players[bot.id]!;
  if(key.includes(":event:aside:")){
    let text:string;
    const stop=encounters(world,bot,p).find(([id])=>key.endsWith(":"+id));
    if(stop){
      const [id,,reply]=stop;
      (p.stops??=[]).push(id);
      const facts=(tree.dreamFacts??={})[bot.id]??=[];
      if(id==="cloud"||id==="echo")facts.push(id+":"+world.day);
      if(id==="cloudHome"||id==="echoEnd")facts.push(id);
      text=reply;
    }else if(key.endsWith(":bell")){
      p.rangBell=true;
      text="你轻轻撞了一下铜钟。余音沿着手心一直震到手肘。";
      for(const [id,other] of Object.entries(run.players)){
        const listener=world.bots.get(id);
        if(listener&&id!==bot.id&&other.position===p.position&&!other.waiting){
          const heard="风铃岛的树梢传来一声低低的钟响，细小的铃声跟着停了一拍。";
          logDream(world,listener,heard);
          recordToday(listener,world.time,heard);
        }
      }
    }else{
      const delivered=key.endsWith(":reply");
      (tree.dreamLetters??={})[bot.id]={day:world.day,delivered};
      text=delivered?"信纸上歪歪扭扭地写着：谢谢你。邮差好久没睡过整觉了。落款是一枚小小的指印。":"信刚塞过门缝，就有一双手接住了。邮差翻了个身，抱紧了空邮袋。";
    }
    logDream(world,bot,text);
    return text;
  }
  if (key.includes(":event:shop:")) {
    const action = key.split(":").at(-1);
    if (action === "retreat") {
      const text = settle(world,bot,"撤离");
      logDream(world,bot,text);
      return text;
    }
    const basket=wares.filter(w=>action?.split("+").includes(w.id));
    const quote=shopQuote(p,basket);
    p.dew=quote.left;
    for(const ware of basket){
      if (ware.id === "tea") bot.hp = Math.min(100,bot.hp+15);
      else if(ware.id==="honey")p.shield+=15;
      else if(ware.bonus)(p.drinks??=[]).push(ware.name);
      else p.relics.push(ware.name);
    }
    if(p.pendingEvent==="shop"){p.pendingEvent=undefined;p.step++;}
    else p.teaStallUsed=true;
    const text = basket.length ? "换得「"+basket.map(w=>w.name).join("、")+"」，"+quote.detail+"。" : "离开小铺时，空茶杯轻轻响了一声。";
    logDream(world,bot,text);
    return text;
  }
  if (key.includes(":event:shadow_gardener:")) {
    const action = key.split(":").at(-1);
    p.pendingEvent = undefined;
    let text = "无影园丁：";
    if (action === "retreat") {
      logDream(world, bot, "在无影园丁处提前撤离。");
      return settle(world, bot, "撤离");
    }
    const story = (tree.dreamFacts ??= {})[bot.id] ??= [];
    if (action === "lend") {
      story.push("shadow_loan:"+world.day);
      text += "你往灯后退了一步。她把你的影子像披肩一样搭在肩上，说下次见面一定还你。";
    } else if (action === "mirror") {
      const facts = (tree.dreamFacts ??= {})[bot.id] ??= [];
      if (!facts.includes("shadow_gardener")) facts.push("shadow_gardener");
      if (!facts.includes("shadow_returned")) facts.push("shadow_returned");
      text += "镜里还是昨天。你把镜面向上一翻，一道沾着泥的影子从树根底下钻出来，牵住了她的手。";
      merge(p.cargo,{world_tree_resin:2});
    } else if (action === "ask") {
      const known = story.includes("shadow_gardener");
      if (story.includes("shadow_returned")) text += "她正修剪一盆薄荷。脚边的影子比她早一拍放下剪刀，偷偷向你招了招手。";
      else if (story.some(f=>f.startsWith("shadow_loan:"))) {
        story.push("shadow_returned");
        text += "一道影子跟着她走，另一道却朝你跑来。她笑了：原来我的一直藏在你的背后。你终于又有了自己的影子。";
      } else text += "她说影子追着一片倒转的叶子，藏进了昨天的树根里。";
      merge(p.cargo, { root_dew: known ? 1 : 2 });
      if (!known) ((tree.dreamFacts ??= {})[bot.id] ??= []).push("shadow_gardener");
    } else if (action === "help") {
      if (bot.energy < 10) return undefined;
      bot.energy -= 10;
      const known = (tree.dreamFacts?.[bot.id] ?? []).includes("shadow_gardener");
      if (!known) ((tree.dreamFacts ??= {})[bot.id] ??= []).push("shadow_gardener");
      merge(p.cargo, { world_tree_resin: known ? 1 : 2 });
      text += "你把灯移到年轮旁，一道影子闪了闪，又缩回树根里。她把树脂塞进你手里，谢谢你替她找到了藏身处。";
    } else if (action !== "continue") return undefined;
    else text += "你轻轻点头告别。";
    p.step++;
    logDream(world, bot, text);
    return text;
  }
  if (key.includes(":event:root_snare:")) {
    const action = key.split(":").at(-1);
    p.pendingEvent = undefined;
    if (action === "retreat") return settle(world, bot, "撤离");
    if (action === "brace") bot.hp = Math.max(1, bot.hp - 15);
    else if (action === "energy") {
      if (bot.energy < 10) return undefined;
      bot.energy -= 10;
    } else if (action === "rope") {
      const rope = bot.bag.find(item => item.id === "climbing_rope" && item.count > 0);
      if (!rope) return undefined;
      rope.count--;
      if (rope.count <= 0) bot.bag.splice(bot.bag.indexOf(rope), 1);
    } else return undefined;
    p.step++;
    const text = action === "brace" ? "倒悬风道：你抓住枝条硬撑，擦伤着地。" : action === "energy" ? "倒悬风道：你稳住呼吸，借树液流向安全处。" : "倒悬风道：攀爬绳咬住枝桥，你无伤越过。";
    logDream(world, bot, text);
    return text;
  }
  if (key.endsWith(":leave")) {
    const end = p.step >= run.paths.length;
    const reward = end ? settle(world, bot, run.cleared.includes("天穹之巅") ? "通关" : "通过") : settle(world, bot, "撤离");
    logDream(world, bot, reward);
    return reward;
  }
  const parts = key.split(":");
  const train = parts.at(-2) === "train" ? Number(parts.splice(-2)[1]) : undefined;
  const take = parts.indexOf("take");
  if (take>=0) {
    const id = p.pendingBlessing![Number(parts[take+1])]!;
    if (p.blessings.includes(id)) {
      const ranks=p.ranks??={};
      ranks[id]=(ranks[id]??1)+1;
    } else p.blessings.push(id);
    p.pendingBlessing=undefined;
    parts.splice(take);
  } else if (parts.at(-1)==="pass") {
    parts.pop();
    p.pendingBlessing=undefined;
  }
  if (parts.includes("wait") || parts.includes("cancel")) {
    p.revision = (p.revision??0)+1;
    p.waiting = parts.includes("wait") ? run.paths[p.step]![Number(parts.at(-1))]!.name : undefined;
    if (p.waiting && !(run.visited ??= []).includes(p.waiting)) run.visited.push(p.waiting);
    const text = p.waiting ? "在"+p.waiting+"等待同伴。也可以独自前进或撤离。" : "已取消等待。";
    logDream(world,bot,text);
    return text;
  }
  if (parts.includes("join")) return joinBattle(world,bot,run.paths[p.step]![Number(parts.at(-1))]!,run);
  p.waiting = undefined;
  const blessingAt = parts.indexOf("blessing");
  const skipAt = parts.indexOf("skip");
  const blessingIndex = blessingAt >= 0 ? Number(parts[blessingAt + 1]) : -1;
  let roomIndex = -1;
  if (blessingIndex >= 0) {
    const chosen = p.pendingBlessing?.[blessingIndex];
    if (!chosen) return undefined;
    const destination = Number(parts[blessingAt + 2]);
    if (!Number.isInteger(destination) || !run.paths[p.step]?.[destination]) return undefined;
    if (p.blessings.includes(chosen)) {
      const ranks=p.ranks??={};
      ranks[chosen]=(ranks[chosen]??1)+1;
    } else if (p.blessings.length < 6) p.blessings.push(chosen);
    else {
      const replaceIndex = Number(parts[blessingAt + 3]);
      if (!Number.isInteger(replaceIndex) || replaceIndex < 0 || replaceIndex >= p.blessings.length) return undefined;
      if (p.ranks) delete p.ranks[p.blessings[replaceIndex]!];
      p.blessings[replaceIndex] = chosen;
    }
    p.pendingBlessing = undefined;
    roomIndex = destination;
  } else if (skipAt >= 0) {
    const destination = Number(parts[skipAt + 1]);
    if (!Number.isInteger(destination) || !run.paths[p.step]?.[destination]) return undefined;
    p.pendingBlessing = undefined;
    roomIndex = destination;
  }
  if (roomIndex < 0) roomIndex = Number(parts.at(-1));
  const room = run.paths[p.step]![roomIndex]!;
  const wasCleared = run.cleared.includes(room.name);
  const result = arrive(world, bot, room, p, run, train === undefined ? undefined : p.blessings[train]);
  if(room.name==="盘根大厅"&&tree.dreamLetters?.[bot.id]?.delivered)
    result.text+="小门旁多了一只枕头，正好够邮差枕着。";
  const facts=tree.dreamFacts?.[bot.id];
  if(room.name==="初晴台"&&facts?.includes("cloudHome"))result.text+="熟悉的小云远远朝你翻了个跟头。";
  if(room.name==="年轮圣堂"&&facts?.includes("echoEnd"))result.text+="那串脚印已经长成了新的年轮。";
  logDream(world, bot, result.text);
  if (result.failed || room.enemy === "boss_ancient_stag" || room.enemy === "boss_canopy_spirit") return result.text;
  if (room.enemy && !room.enemy.startsWith("boss_")) {
    if (!wasCleared) offerBlessings(world,bot,p,room.enemy);
    else if (p.step===1 || p.step===7) p.pendingBlessing=["新芽","疾风"];
  }
  return result.text;
}

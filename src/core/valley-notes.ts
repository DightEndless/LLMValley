import type { Action, Bot, Item } from "../types.ts";
import { remember } from "./memory.ts";

const details = {
  till: ["锄头刚提起来，一条蚯蚓又钻回了松土里。","土块碎开，露出一截打了结的细根。","新翻的土比表面深了好几层颜色。"],
  harvest: ["落在菜叶上的小甲虫一路搭便车到了田边。","收完这一垄，田埂显得宽了不少。","袖口里掉出一粒土，滚进了鞋里。"],
  livestock: ["刚转过身，背后就响起了一串小碎步。","一根干草粘在袖口，怎么拍都不掉。","栏杆上有一小段被蹭得发亮。"],
  fish: ["一只蜻蜓在浮漂上停了好久。","收线时带起的水珠在竿尖上排成了一串。","鱼线在水面划了个弯，倒影也跟着弯了。"],
  cook: ["灶台边的窗户蒙了层薄雾。","收拾灶台时，才发现围裙的带子打了个死结。","锅边轻轻响了一下，接着满屋都是香气。"],
  rain: ["雨滴沿着衣角落下来，鞋尖先湿了一块。","水洼里的屋顶被雨点敲得七零八落。","雨声忽然密了，路边的叶子齐齐低下头。"],
  town: ["风把告示板上的纸角翻起来，又轻轻压了回去。","一阵面包香从街角飘过来，拐个弯又闻不见了。","两扇窗户里传来同一段曲子，错开了半拍。"],
};

export function notice(bot:Bot, action:Action, day:number, now:number, rain:boolean, random=Math.random) {
  if (action.interrupted) return;
  const args=action.args;
  const loot=args?.harvestItems ?? args?.gatheredItems;
  const items:Item[]=Array.isArray(loot)?loot:[];
  const has=(id:string)=>items.some(i=>i.id===id);
  const greens=items.reduce((n,i)=>n+(["pea_shoot","water_spinach","lettuce"].includes(i.id)?i.count:0),0);
  const hints:[boolean,string,string,string?][]=[
    [action.target==="shallow_trip"&&args?.intent!==undefined&&!!bot.lastMineReport,"mine_visit","井下可以留粉笔字。想回去接着修桥，先看这一带哪天改道。","out_pair"],
    [greens>=2,"greens","两把速生菜就能在农舍做清炒时蔬，不用调料。"],
    [has("sea_crab"),"crab","海蟹不能生吃，一只加一份盐就能清蒸。"],
    [items.some(i=>i.id==="clam"&&i.count>=2),"clam","两枚蛤蜊加一份盐就能清蒸，盐看共用灶台的余量。"],
    [rain&&has("wild_mushroom"),"rain","下雨时带斧头探林，更容易找到野蘑菇。","out_rain"],
    [!!args?.lessAbundant,"repeat","同一区域每人每天前两趟额外收获机会最高，明早恢复。","out_twice"],
    [has("wild_fern")||has("wild_mushroom"),"dry","蕨菜和野蘑菇可以用风干架加工。","preserve"],
    [has("copper_ore"),"copper","铜矿石可以放进熔炉炼铜锭。","sprinkler"],
  ];
  for(const [matches,id,line,show] of hints){
    if(!matches||bot.knowledge.has("field:"+id)||(show&&bot.knowledge.has("tv:"+show)))continue;
    bot.knowledge.add("field:"+id);
    remember(bot,now,"生活诀窍："+line,4);
    return;
  }
  const place=action.path?.at(-1)?.map;
  const kind=action.type==="craft"&&args?.action==="cook"?"cook":
    action.type==="livestock"&&["gather","pet","feed"].includes(String(args?.action))?"livestock":
    action.type==="go"&&rain&&["town","forest","mountain","beach","farm","lake"].includes(place??"")?"rain":
    action.type==="go"&&place==="town"?"town":
    action.type==="till"||action.type==="harvest"||action.type==="fish"?action.type:undefined;
  if(!kind||random()>=.18)return;
  const log=bot.todayLog?.filter(s=>s.includes("【见闻】"))??[];
  if(log.length>=2)return;
  const options=details[kind].filter(s=>!bot.memory.some(m=>m.text.endsWith(s)));
  if(!options.length)return;
  const where={cook:"农舍",fish:"钓鱼时",town:"小镇",rain:"雨中",livestock:"牧场",till:"翻土时",harvest:"收获时"}[kind];
  remember(bot,now,"【见闻】第"+day+"天·"+where+"："+options[Math.floor(random()*options.length)],6);
}

const topics = [
  /浅岩|矿洞|暗河|断桥|矿灯|井下|魔像|铜脉/,
  /上山|山区|山上|山野|寻矿|矿石|石英|白龙|小缇/,
  /赶海|海边|海滩|蛤蜊|螃蟹|海蟹|虎鲸/,
  /森林|林子|探林|蘑菇|蕨菜|野浆果/,
  /钓鱼|鱼竿|浮漂/, /农舍|厨房|做饭|下厨/, /牧场|鸡舍|牛棚/,
  /翻土|种地|收获/, /雨中|下雨|雨天/, /小镇|镇上/,
];
export function fieldMemory(bot:Bot,now:number,query:string,exclude:string[]){
  const relevant=topics.filter(t=>t.test(query));
  if(!relevant.length)return;
  return bot.memory.findLast(m=>m.at<=now && m.importance>=6 &&
    /^(【见闻】|第\d+天·(?:海滩|森林|山区)·)/.test(m.text) &&
    relevant.some(t=>t.test(m.text))&&!exclude.some(s=>m.text.startsWith(s)))?.text;
}

import {grantResearchXp} from "./research.ts";
import {tryConsumeReviveElixir} from "./culinary.ts";
import {visit, emergency, rescueHints, eventOptions, type Incident} from "./mine-events.ts";
import {animal,logAnimal,type Journal} from "./mine-fauna.ts";
import { charms, kitRecipes, type Charm } from "./mine-kit.ts";
import { homePosition } from "../data/town-life.ts";
import { deliverLoot } from "./loot-delivery.ts";
import type { GameWorld } from "./world.ts";
import type { Bot, MineCombatReport } from "../types.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { addToBag,canAddItemsToBag } from "./inventory.ts";
import { distributePartyLootRoundRobin,scalePartyMonster,simulatePartyEncounter } from "./party-expedition.ts";
import { armedCombatStats, MINE_MONSTERS, simulateTowerBattle } from "./mine.ts";
import { workCost, spendWork } from "./appetite.ts";
import {
  pickaxeWorkMinutes,
  pickaxeDelveEnergy,
  pickaxeSpec,
  toolLevel,
} from "./tool-levels.ts";

import {seedIssued} from "./mine-seed.ts";
const river = {
  pump:["沉井泵房","泵柄上缠了半截围巾，握上去倒不冰。","水尺上刻着几个小名，最高的那个只比我矮一点。"],
  wheel:["西岸水轮","轮叶每转一圈，就有一条鱼被送回上游。","一只小靴子套在轮轴上。"],
  ledge:["霜白栈道","木板背面全是倒挂的冰铃。","鞋底的霜印比脚步慢了半拍。"],
  geode:["蓝晶富脉","晶簇里映出十几盏矿灯。","冰里封着半截还没烧完的蜡烛。"],
  quay:["旧渡口","系船的绳子还在，另一头拴着一块冰。","摆渡人留下的小碗里结了圆圆的冰。"],
  falls:["帘后长廊","隔着水帘，连咳嗽都像在唱歌。","水声一停，才听见有人留下的风铃。"],
  shoal:["浅滩石阶","石阶上每隔三级就有一个小脚窝。","浅水把靴尖染成蓝色。"],
  mirror:["镜湖","湖底有棵倒长的大树，抬头却只有岩顶。","一片叶子从湖底飘向天空。"],
  silk:["银丝洞","蛛丝上结的霜一碰就碎。","霜甲洞蛛在网角给自己留了条退路。"],
  bell:["空钟窟","敲一下岩壁，回音绕了很久才回来。","风在钟乳石间试音。"],
  moth:["冰灯坡","晶翼蛾把矿灯当成了小月亮。","一阵微光从袖口飞走了。"],
  raft:["搁浅木排","木排上刻着一行字：下次带桨。","船缝里长了一排透明的小蘑菇。"],
  reed:["冰芦湾","芦苇下藏着寒潭螈的脚印。","芦花在没有风的地方摇。"],
  shell:["白螺滩","一枚空壳悄悄挪了半寸。","冰壳寄居蟹换了个大一号的家。"],
};
const trench = {
  bath:["暖石汤池","石缝里放着一块晒不干的肥皂。","池边石头被坐得发亮。"],
  tide:["潮汐闸","两道盐线之间，有人画了条小船。","潮水退去，露出一串向海的脚印。"],
  steam:["白汽喷口","喷口像一把忘了关火的水壶。","蒸汽蜥蜴在热石头上翻了个身。"],
  ridge:["背风岩脊","这里连海潮声都轻了。","岩脊上晾着一双石头似的手套。"],
  chimney:["黑烟富脉","烟柱里偶尔闪过金屑。","金线在岩石里打了个结。"],
  arch:["鲸骨拱门","水流穿过骨缝，声音比风琴还低。","骨头上新长出几朵白花。"],
  shelf:["高岸盐阶","石阶像撒了糖霜的面包。","指尖一碰，全是细盐。"],
  reef:["热泉礁盘","管虫齐刷刷缩了回去。","礁盘上有几圈新长的白边。"],
  shrimp:["盲虾湾","脚一停，虾群也跟着停。","盲虾在沙上写满了逗号。"],
  snail:["熔痕坡","一条亮线慢慢爬上坡顶。","蜗牛身后，石头像刚上过釉。"],
  flute:["鸣管林","这里每次涨潮都换一首曲子。","管虫从岩管里探出半个脑袋。"],
  drift:["浮木龛","木头里居然还嵌着一枚铁钉。","谁把船名磨掉了半截？"],
  pearl:["月白沙洲","脚印里亮起一点磷光。","沙洲上有半轮贝壳拼的月亮。"],
};
const places = {
  ...river,...trench,
  blue:["幽蓝河站","水下的站牌比岸上那块多写了一站。","废票夹里冻着一朵小花。"],
  ice:["冰湖矿床","冰下有一串气泡，像谁走到一半忘了换气。","敲一下铁矿，对岸就响两下。"],
  crab:["水帘石庭","水帘背后一排钳印，越往里越深。","碎冰沿着石阶一级一级往上爬。"],
  vent:["海底热泉站","从这里往上看，海面像一张揉皱的锡纸。","站台的长椅是暖的。"],
  gold:["硫金花园","金色的矿脉旁，白色管虫开合如花。","水里飘着一片绿叶。这里离树很远。"],
  eel:["海沟根室","一道细根从岩顶垂下来，末端还有一点嫩绿。","泉眼每起伏一次，石缝里的根须也跟着轻轻一颤。"],
  station: [
    "升降梯值班室",
    "墙上挂着一串钥匙，最小的那把系着一颗褪色的玻璃珠。",
    "交班簿最后一栏画了只歪歪扭扭的饭盒。",
  ],
  fork: [
    "旧铁轨岔口",
    "两条铁轨分开了，枕木上的猫脚印也分成了两路。",
    "矿灯扫过去，铁轨上的水珠一盏盏亮起来。",
  ],
  copper: [
    "赤纹铜脉",
    "绿锈顺着石纹长出了一棵小树。",
    "铜色的细线穿过整面石壁，在脚边打了个结。",
  ],
  ford: [
    "暗河断口",
    "半截桥板还拴在绳上，一下一下敲着桥墩。",
    "水里那座桥倒是完整的。再一看，是两岸的倒影接在了一起。",
  ],
  camp: [
    "旧营地",
    "锅底熏得漆黑，锅把上却仔细缠了三圈布。",
    "石头围成的灶台边，整整齐齐摆着两只搪瓷杯。",
  ],
  bend: [
    "盘山石廊",
    "脚步声从身后绕了半圈，抢先在前面响了。",
    "石壁上有一排高矮不齐的刻度，最上头写着「穿鞋不算」。",
  ],
  west: [
    "西岸富脉",
    "河水把一块方石头磨得像一小块肥皂。",
    "岩缝里伸出两片白叶子，朝着灯光的方向。",
  ],
  nest: [
    "晶簇石厅",
    "抬起矿灯，头顶也有几百盏小灯跟着晃。",
    "晶柱里夹着一片叶子，连叶脉都看得清。",
  ],
  pool: [
    "滴水潭",
    "水滴正好落在倒影的鼻尖上。",
    "潭边有一圈白线，比今天的水面高出半掌。",
  ],
  cart: [
    "翻斗车",
    "一辆矿车仰面朝天，车底写着「这面朝下」。",
    "车斗里攒了浅浅一汪水，漂着一根羽毛。",
  ],
  moss: [
    "夜光苔坡",
    "把灯捂住，脚下才慢慢浮出一条星河。",
    "苔藓只长在脚印里，像有人穿着发光的鞋走过。",
  ],
  post: [
    "支撑木林",
    "每根木柱都刻了名字，最细的一根叫大力士。",
    "木头上的年轮让一颗铁钉截住了。",
  ],
  wind: [
    "风眼",
    "风吹过石孔，吹了三次都没吹准同一个音。",
    "一根线头被风托着，笔直地指向洞里。",
  ],
} as const;
function isTrench(site:Site):site is keyof typeof trench{return Object.hasOwn(trench,site);}
export type Site = keyof typeof places;
type Mark = { id: string; author: string; day: number; text: string };
type Room = {
  nodes?:number[];
  surveyNote?:string;
  shortcut?:Site;
  rich?:boolean;
  improved?:boolean; hazard?:{author:string;until:number;end?:string}; thread?:{author:string; ending?:string}; quiet?:boolean; event?:Incident; links: Site[]; marks: Mark[]; capacity: number; fifths: number; cursor?: number };

const hazards:Partial<Record<Site,{start:string;warning:string;grab:string;late:string;ore:string}>>={
  cart:{start:"翻正倒扣的矿车",warning:"刹车销断了。车轮一格一格往坡下转。",grab:"跳上车把铜矿推下来",late:"坡底只剩一道车辙。最后一块铜矿卡在了枕木里。",ore:"copper_ore"},
  ice:{start:"挑开冰下兜着铁矿的渔网",warning:"冰纹绕着靴子合成了一个圈。网兜正往下沉。",grab:"趴在裂冰上拖起渔网",late:"浮冰推着一块挂了网线的铁矿靠了岸。",ore:"iron_ore"},
  reef:{start:"扒开堵住泉眼的白色硬壳",warning:"泉眼开始咳嗽。每咳一声，都有金粒从缝里跳出来。",grab:"迎着热汽刮下金粒",late:"喷口已经冷了。礁石上凝着一滴金。",ore:"gold_ore"}
};

const echoes = {
  camp:{at:"station",take:"升降梯旁多了一只空饭盒。盖上那行「敲门再拿」底下，添了两个小字：「洗过」。",listen:"升降梯还没停稳，井壁里就有人敲了四下。等了等，又很客气地清了清嗓子。"},
  mirror:{at:"blue",take:"水下的站牌多写了一站。那一小片晶屑恰好补齐了最后一笔。现在能读清了：「月亮湾」。",listen:"一群水母挤在水下的候车长椅上。最小的那只独占一盏路灯，亮得像一颗落单的星星。"},
  arch:{at:"bath",take:"汤池的出水口开始吹口哨了。每逢潮水涌上来，就吹一声，和鲸骨漏气时一模一样。",listen:"池水缓缓漫过第一级石阶，又退了回去。隔着整片礁盘，鲸骨的呼吸传到了这里。"}
} as const;

const threads:Partial<Record<Site,[string,string,string,string,string,string,string]>>={
  camp:["朝墙里传来的敲击声回敲三下","墙后也敲了三下。一块松砖往外挪了半寸。","抽出松砖","砖后是旧矿工的午饭格。饭盒盖上写着「敲门再拿」。","bread","再敲四下","里面一口气敲了十几下。最后两下，明显是在学你清嗓子。"],
  mirror:["用矿灯照照水里的第二轮月亮","光一照过去，月亮散成了一群小水母。湖底只剩一点白。","用长柄捞起白点","一片晶屑，离开水面就不发光了。","crystal_shard","熄灯等一会儿","水母一只接一只游回来。最后一只挤不进去，成了月亮旁边的星星。"],
  arch:["对着鲸骨的空腔吹一口气","拱门另一头传来一声很低的长鸣。骨缝里的金砂在跳。","拨出骨缝里的金块","金块一松，长鸣就漏了气，变成了一声短短的哨响。","gold_ore","把耳朵贴在骨头上","潮水在另一头吸气。整座拱门缓缓地，替海呼了一口气。"]
};

const diversions:Partial<Record<Site,[string,string]>>={
  camp:["把火堆旁的小石头摆成一圈","最后一块怎么也挤不进去。只好让它坐在圈外，当老师。"],
  ford:["挑一块薄石片打水漂","跳了一下，两下。第三下从对岸传来，原来是滴水。"],
  pool:["蹲下来和倒影对视","平局。水滴先眨了眼。"],
  ice:["隔着手套擦一小块冰面","冰下也有一枚手印，比你的略小，拇指朝着另一边。"],
  wheel:["试着跟水轮哼个调子","唱到换气的地方，水轮独自唱完了那一句。"],
  ledge:["用指甲轻弹一枚冰铃","没响。走开两步，身后很轻地叮了一声。"],
  bath:["给浮在汤面上的叶子翻个身","叶子打着转漂走了。绕了半圈，又把原先那面翻了回来。"],
  tide:["给盐线上的小船添一面帆","浪花擦掉了船身。帆还在，像一座很远的岛。"],
  steam:["在雾里用手指画一扇窗","风把窗户推开了。"]
};

function ambush(z:Shallow,site:Site,smoke:boolean){
  const rate=depth(site)==="vent"?50:depth(site)==="blue"?35:20;
  let n=z.seed^Math.imul(clockAt(z,site).start??z.start,2654435761);
  for(const ch of site)n=Math.imul(n^ch.charCodeAt(0),16777619);
  return ((n^(n>>>16))>>>0)%100 < (smoke?rate/5:rate);
}
export const weapons=["长剑","双刃","战锤","长枪"] as const;
type Weapon=typeof weapons[number];
import {copperLayout,oreNodes,type Point} from "./copper-track.ts";
type Miner = {
  lastNode?:number;
  footing?:Point;
  rescue?:{time:number;helper:string};
  arrivedFrom?:Site;
  log?:{day:number;time:number;summary:string;note?:string;rounds?:string[]}[];
  cover?:Site;
  readings?:string[];
  weapon?:Weapon;
  badgePlan?:boolean;
  badgeOwned?:boolean;
  accessory?:Charm;
  collection?:string[];
  discoveries?:string[];
  plans?:string[];
  incense?:number;
  hinted?:boolean;
  remainder?:number;
  unlocked?:Weapon[];
  trip?:{loot:Record<string,number>;lost:number;events:string[];initial?:number[];mined?:number[]};
  homecoming?:string;
  guardLog?:{day:number;summary:string;rounds:string[]};
  trail?: {from:Site;to:Site;revision:number};
  name?: string;
  team?: string;
  teamInvite?: string;
  request?: {
    preview?:{started:number;lines:string[]};
    until: number;
    revision: number;
    cycle: number;
    reply?: Pick<Intent, "choice" | "mark">;
  };
  waited?: boolean;
  feedback?: string;
  last?: string;
  at?: Site;
  rev: number;
  seen: string[];
  bathDay?:number;
  restDay?: number;
  kit: boolean;
  cleared?: boolean;
  blueCleared?: boolean;
  ventCleared?: boolean;
  tips: string[];
};
export interface Shallow {
  journal?:Journal;
  depths?:Record<"blue"|"vent",{reset:number;defeated:boolean;start?:number;drained?:boolean;wheel?:boolean}>;
  seed: number;
  start: number;
  reset: number;
  day: number;
  bridge: boolean;
  bridgeStarted: boolean;
  campStarted: boolean;
  camp: boolean;
  defeated: boolean;
  rooms: Partial<Record<Site, Room>>;
  echoes?:{source:keyof typeof echoes;branch:"take"|"listen";day:number;actor:string;seen:string[]}[];
  sacks?:{key:string;owner:string;site:Site;until:number;counts:number[]}[];
  miners: Record<string, Miner>;
}
export function createShallow(seed: number, start = 1, residents = 1): Shallow {
  let state = (seed ^ Math.imul(start, 2654435761)) >>> 0;
  const draw = (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * n) / 4294967296);
  };
  const rooms: Shallow["rooms"] = {};
  function room(id: Site): Room {
    const veins:Partial<Record<Site,number>>={copper:10,west:14,ice:8,gold:6,geode:11,chimney:9};
    const pockets:Partial<Record<Site,number>>={station:1,fork:2,bend:3,ford:2,cart:2,
      pump:2,ledge:3,quay:2,mirror:3,tide:1,ridge:2,shelf:2,reef:2};
    const capacity = veins[id] ? veins[id]!+Math.min(3,residents-1) : pockets[id]??0;
    return (rooms[id] ??= {
      links: [],
      marks: [],
      capacity,
      fifths: 5 * capacity,
    });
  }
  function link(a: Site, b: Site) {
    room(a).links.push(b);
    room(b).links.push(a);
  }
  link("station", "fork");
  link("fork", "copper");
  link("fork", "ford");
  link(draw(2) ? "copper" : "fork", "camp");
  link("camp", "bend");
  link("bend", "west");
  link("west", "nest");
  link("station","blue");
  link("station","vent");

  const pool: Site[] = ["pool", "cart", "moss", "post", "wind"];
  const count = draw(6);
  for (let i = 0; i < count; i++) {
    const id = pool.splice(draw(pool.length), 1)[0]!;
    const anchors: Site[] = ["camp", "copper", "bend", "ford"];
    link(anchors[draw(4)]!, id);
    if (i === 0) link(id, "fork");
  }
  function path(...nodes:Site[]){
    nodes.slice(1).forEach((id,i)=>link(nodes[i]!,id));
  }
  function branches(pool:Site[],anchors:Site[],limit:number){
    const n=draw(limit+1);
    for(let i=0;i<n;i++){
      const a=draw(anchors.length),id=pool.splice(draw(pool.length),1)[0]!;
      link(anchors[a]!,id);
      if(i%2===0)link(id,anchors[(a+2)%anchors.length]!);
    }
  }
  const east=draw(2)?"pump":"shoal", west=east==="pump"?"shoal":"pump";
  path("blue","ice",east,"quay","falls","crab");
  path("blue","ledge",west,"wheel","geode","falls");
  link("quay","wheel");
  const mirror=draw(5)===0;
  branches(["silk","bell","moth","raft","reed","shell"],["ice","pump","quay","ledge","wheel"],mirror?5:6);
  if(mirror)link("mirror",draw(2)?"quay":"falls");
  path("vent","bath");
  path("vent","tide","gold","steam","chimney","eel");
  const flank=draw(2)?"ridge":"shelf";
  path("vent",flank,"reef","gold","arch",flank==="ridge"?"shelf":"ridge","chimney");
  link(draw(2)?"reef":"gold","bath");
  branches(["shrimp","snail","flute","drift","pearl"],["reef","ridge","arch","shelf","gold"],4);
  return {
    seed,
    depths:{blue:{start,reset:start+5,defeated:false},vent:{start,reset:start+5,defeated:false}},
    start,
    day: start,
    reset: start + 5,
    bridge: false,
    bridgeStarted: false,
    campStarted: false,
    camp: false,
    defeated: false,
    rooms,
    miners: {},
  };
}
export function advanceShallow(z: Shallow, day: number, residents: number) {
  if(day>z.day)delete z.sacks;
  if(z.echoes)z.echoes=z.echoes.filter(e=>day<=e.day+2);
  if (day <= z.day) return;
  for (const p of Object.values(z.miners)) {
    delete p.cover;
    delete p.team;
    delete p.teamInvite;
    delete p.trail;
    delete p.at;
    delete p.request;
    delete p.waited;
    delete p.feedback;
    p.rev++;
  }
  const oldDay=z.day;
  for(const r of Object.values(z.rooms)){
    if(r.event?.left){r.event.left=0;r.event.done="救援队封住了坍塌的支道。";}
    if(r.event?.until)r.event.done="水已经退了。";
  }
  function rebuild(key:"blue"|"vent"|undefined,start:number){
    const next=createShallow(z.seed,start,residents);
    const belongs=(s:string)=>(s==="cache"?"blue":s==="extra"?"vent":depth(s as Site))===key;
    for(const s of Object.keys(z.rooms) as Site[])if(belongs(s))delete z.rooms[s];
    for(const s of Object.keys(next.rooms) as Site[])if(belongs(s))z.rooms[s]=next.rooms[s]!;
    for(const p of Object.values(z.miners))
      p.seen=p.seen.filter(k=>!belongs(k.replace(/^(find|wild|watch|trace|story|idle):/,"").split(":")[0]!));
    if(key)z.depths![key]=next.depths![key];
    else Object.assign(z,{start,reset:start+5,bridge:false,bridgeStarted:false,camp:false,campStarted:false,defeated:false});
  }
  if(day>=z.reset)rebuild(undefined,day-(day-z.reset)%5);
  if(z.depths)for(const key of ["blue","vent"] as const){
    const reset=z.depths[key].reset;
    if(day>=reset)rebuild(key,day-(day-reset)%5);
  }
  for (const r of Object.values(z.rooms))
    r.fifths = Math.min(5 * r.capacity, r.fifths + (day - oldDay) * r.capacity);
  z.day = day;
}
function depth(at?:Site){
  if(at&&Object.hasOwn(river,at)||at==="blue"||at==="ice"||at==="crab")return "blue";
  if(at&&Object.hasOwn(trench,at)||at==="vent"||at==="gold"||at==="eel")return "vent";
}
function clockAt(z:Shallow,at?:Site){
  const key=depth(at);
  return key?z.depths![key]:z;
}
function guardian(at?:Site){
  const id=at==="eel"?"boss_core_wyrm":at==="crab"?"boss_frost_crab":"boss_crystal_golem";
  return MINE_MONSTERS.find(m=>m.id===id)!;
}
function finishGuard(z:Shallow,at:Site,members:Bot[]){
  const clock=clockAt(z,at);
  clock.defeated=true;
  clock.reset=z.day+1;
  for(const b of members){
    const p=z.miners[b.id]!;
    logAnimal(z,b,animal(z,at)!,3,b===members[0]);
    if(at==="eel")p.ventCleared=true;
    else if(at==="crab")p.blueCleared=true;
    else p.cleared=true;
    b.maxMineFloor=Math.max(b.maxMineFloor??0,at==="eel"?12:at==="crab"?8:4);
  }
}
function grantSeed(world:GameWorld|undefined,at:Site,b:Bot){
  if(!world||at!=="eel"||seedIssued(world))return;
  const delivery=deliverLoot(world,b,[itemStack(catalogItem("strange_seed")!,1)],"热泉鳗首胜");
  world.townProjects.strangeSeedIssued=true;
  return delivery.gained[0];
}
export function oreYield(b:Bot,z:Shallow){
  const p=z.miners[b.id]!;
  const base=Math.ceil(4*pickaxeSpec(toolLevel(b,"pickaxe")).delveLootMult);
  const bonus=(p.remainder??0)+((b.research?.mining.level??0)>=2?base*20:0)+(p.accessory==="矿工徽章"?base*15:0);
  return {amount:base+Math.floor(bonus/100),remainder:bonus%100};
}
export function expeditionStats(b:Bot,z:Shallow){
  return armedCombatStats(b,z.day,0,z.miners[b.id]?.weapon??"长剑");
}
function recordTrip(p:Miner,lost:number,name:string,count:number){
  if(!p.trip)return;
  p.trip.lost+=lost;
  if(count)p.trip.loot[name]=(p.trip.loot[name]??0)+count;
}
function fallen(z:Shallow,b:Bot,site:Site,time:number,down=new Set<string>()){
  const p=z.miners[b.id]!;
  if(tryConsumeReviveElixir(b)){
    b.hp=30;
    return "倒下后辉羽复苏剂自动生效，恢复至30健康。";
  }
  b.hp=1;
  const rescuer=Object.entries(z.miners).find(([id,m])=>id!==b.id&&!down.has(id)&&p.team&&m.team===p.team&&m.at===site&&m.cover===site&&!emergency(z,id));
  if(rescuer){
    const [helper,m]=rescuer;
    delete m.cover;
    p.rescue={time,helper};
    const line=(m.name??"队友")+"收紧安全绳，拉住了"+b.name+"。剩1健康，留在原地。";
    m.last=line;
    m.trip?.events.push(line);
    return line;
  }
  b.energy=Math.max(0,b.energy-(b.research?.adventure.mastery==="survive"?14:20));
  const line="倒下后被送回井口，剩1健康，损失至多20体力。"+dropSack(z,b,site,time);
  leaveTeam(z,b.id);
  delete p.at;
  delete p.trip;
  p.homecoming=line;
  return line;
}
function partyFighters(z:Shallow,members:Bot[]){
  const ward=members.some(b=>z.miners[b.id]?.accessory==="守望者徽记")?4:0;
  return members.map(bot=>{
    const stats=expeditionStats(bot,z);
    return {bot,stats,armorLevel:bot.gear?.armorLevel??0,hpBefore:bot.hp,hp:bot.hp,
      shieldLeft:(stats.mineShield??0)+ward,alive:bot.hp>0,revivedByElixir:false,revivedByTeammate:false};
  });
}
export function jointGuard(z:Shallow,members:Bot[],time:number,world?:GameWorld){
  const at=z.miners[members[0]!.id]!.at!;
  if(!["nest","crab","eel"].includes(at)||clockAt(z,at).defeated||members.some(b=>z.miners[b.id]?.at!==at))return "守卫已败或成员不在同一地点";
  const boss=guardian(at);
  const fighters=partyFighters(z,members);
  const monster=scalePartyMonster(boss,members.length);
  const result=simulatePartyEncounter(fighters,monster);
  const down=new Set(result.downedIds);
  const teamCount=boss.dropCount+Math.round(boss.dropCount*0.6*(members.length-1));
  const shares=distributePartyLootRoundRobin(result.won?[itemStack(catalogItem(boss.dropId)!,teamCount)]:[],members.map(x=>x.id));
  if(!world&&members.some(b=>!canAddItemsToBag(b,shares.get(b.id)!)))return "队员背包装不下，先腾出空间";
  const partyMembers=fighters.map(f=>({botId:f.bot.id,weapon:z.miners[f.bot.id]?.weapon??"长剑" as const,name:f.bot.name,hpBefore:f.hpBefore,hpAfter:f.hp,
    fainted:false,victory:result.won,totalHpLost:f.hpBefore-f.hp,gained:shares.get(f.bot.id)!.map(x=>x.name+"×"+x.count)}));
  if(result.won)finishGuard(z,at,members);
  let seed:string|undefined;
  for(const [index,b] of members.entries()){
    const me=partyMembers[index]!,p=z.miners[b.id]!;
    if(world&&result.won)me.gained=deliverLoot(world,b,shares.get(b.id)!,"浅岩合战").gained;
    else for(const item of shares.get(b.id)!)addToBag(b,item);
    spendWork(b,workCost(b,25,z.day));
    b.hp=me.hpAfter;
    if(world)grantResearchXp(world,b,"adventure",result.won?30:6);
    if(result.won && !down.has(b.id) && b.research?.adventure.mastery==="pursue")b.energy=Math.min(100,b.energy+3);
    p.rev++;
    const consequence=down.has(b.id)?fallen(z,b,at,time,down):"";
    me.hpAfter=b.hp;
    me.fainted=!p.at;
    result.memberHpDeltas[b.id]=b.hp-me.hpBefore;
    if(!index&&result.won){
      seed=grantSeed(world,at,b);
      if(seed)me.gained.push(seed);
    }
    if(me.gained.length&&!p.discoveries?.includes(boss.dropId))(p.discoveries??=[]).push(boss.dropId);
    p.last=partyMembers.map(x=>x.name).join("、")+(result.won?"联手击败":"联手挑战未能击败")+boss.name+"，历时"+result.rounds+"回合。"+consequence+deadline(z,at)
      +(seed?"。"+members[0]!.name+"获得"+seed+"，请带去翻新后的图书馆鉴定。":"");
    p.guardLog={day:z.day,summary:p.last,rounds:result.roundLog};
    recordTrip(p,me.totalHpLost,catalogItem(boss.dropId)!.name,shares.get(b.id)![0]?.count??0);
    p.trip?.events.push(p.last);
    b.lastMineReport={day:z.day,time,site:"mine",weapon:me.weapon,floor:0,zone:boss.zone,floorName:places[at][0],
      thermal:at==="eel"?{site:at}:undefined,
      lake:at==="crab"?{site:at}:undefined,
      shallowScene:at==="nest"?{kind:"nest",cleared:false}:undefined,
      expeditionId:"shallow:"+z.start+":"+time,partyMembers,summary:p.last,victory:result.won,
      hpBefore:me.hpBefore,hpAfter:b.hp,totalHpLost:me.totalHpLost,gained:me.gained,
      encounters:[{...monster,won:result.won,hpLost:me.totalHpLost,rounds:result.rounds,skillsTriggered:result.skillsTriggered,roundLog:result.roundLog}],
      playback:[{kind:"boss",label:p.last,memberHpDeltas:result.memberHpDeltas,hpDelta:-me.totalHpLost}]};
  }
}
function battle(b: Bot, z: Shallow) {
  const stats = expeditionStats(b,z);
  if(z.miners[b.id]?.accessory==="守望者徽记")stats.mineShield+=4;
  return simulateTowerBattle(stats, b.hp, guardian(z.miners[b.id]?.at),b.name);
}
export function deadline(z: Shallow,at?:Site) {
  const clock=clockAt(z,at);
  const key=depth(at);
  return (
    (key==="blue"?"幽蓝·":key==="vent"?"热泉·":"浅岩·") +
    (clock.defeated ? "守卫已败，" : "") +
    "第" +
    clock.reset +
    "天06:00改道（还剩" +
    (clock.reset - z.day) +
    "天，设施和留言届时清空）"
  );
}
type Choice = {
  gift?: {recipient:string;item:string;quality:number};
  id: string;
  label: string;
  minutes: number;
  energy: number;
  to?: Site;
};
function clearInvites(z: Shallow, id: string) {
  delete z.miners[id]!.teamInvite;
  for (const m of Object.values(z.miners))
    if (m.teamInvite === id) delete m.teamInvite;
}
function leaveTeam(z: Shallow, id: string) {
  clearInvites(z,id);
  const p=z.miners[id]!, leader=p.team;
  delete p.trail;
  delete p.cover;
  delete p.team;
  if (!leader) return;
  const rest=Object.values(z.miners).filter(m=>m.team===leader);
  if (leader===id || rest.length<2)
    for (const m of rest) delete m.team;
}

// Only traverse personally visited, safe rooms. A bridge is a separate edge.
function ore(site:Site){return depth(site)==="blue"?"铁":depth(site)==="vent"?"金":"铜";}
function revisits(z: Shallow,p: Miner,b: Bot,origin:Site="station") {
  const routes = new Map<Site,Choice>();
  const done = new Set<Site>();
  routes.set(origin,{id:"station",label:"",minutes:0,energy:0});
  for (;;) {
    const next=[...routes].filter(([id])=>!done.has(id)).sort((a,b)=>a[1].minutes-b[1].minutes)[0];
    if(!next) break;
    const [at,route]=next;
    done.add(at);
    const links=[...z.rooms[at]!.links];
    if(z.bridge && (at==="west"||at==="ford")) links.push(at==="west"?"ford":"west");
    for(const to of links){
      if(depth(to)!==depth(origin)||!p.seen.includes(to)||["nest","crab","eel","tide","steam"].includes(to)||done.has(to))continue;
      const bridge=(at==="west"&&to==="ford")||(at==="ford"&&to==="west");
      const minutes=route.minutes+(bridge?5:at==="bend"||to==="bend"?25:15);
      if((routes.get(to)?.minutes??Infinity)<=minutes)continue;
      routes.set(to,{id:"return:"+to,to,minutes,energy:route.energy+workCost(b,bridge?1:4,z.day),label:"沿熟路回访"+places[to][0]});
    }
  }
  routes.delete(origin);
  for(const id of z.rooms[origin]!.links)routes.delete(id);
  return [...routes.values()];
}
export function gearChoices(p:Miner):Choice[]{
  const result:Choice[]=[];
  for(const name of charms){
    if(!(name==="矿工徽章"?p.badgeOwned:p.collection?.includes(name)))continue;
    const label=p.accessory===name?"摘下"+name:"戴上"+name+"，"+kitRecipes.find(x=>x.name===name)!.effect;
    result.push({id:name==="矿工徽章"?"badge":"wear:"+name,label,minutes:1,energy:0});
  }
  for(const weapon of p.unlocked??["长剑"])
    if(weapon!==(p.weapon??"长剑"))result.push({id:"equip:"+weapon,label:"换用"+weapon,minutes:1,energy:0});
  return result;
}
export function changeGear(p:Miner,id:string){
  if(id.startsWith("equip:"))p.weapon=id.slice(6) as Weapon;
  else {
    const name=id==="badge"?"矿工徽章":id.slice(5) as Charm;
    p.accessory=p.accessory===name?undefined:name;
  }
}
const finds:Partial<Record<Site,[string,string,number]>>={
  falls:["沿帘后的细光拾取寒晶","crystal_shard",3],
  reef:["翻看管虫遗蜕","hard_carapace",2],
  moth:["拾起晶翼蛾落翅","monster_wing",3],
  shrimp:["沿磷光搜寻腺体","glow_gland",2],
  snail:["剥取冷却的熔壳","obsidian_core",2],
  copper:["翻看空蜕，收集甲壳","hard_carapace",2],
  bend:["石缝有振翅声，搜寻薄翼","monster_wing",2],
  west:["沿着微光寻找腺体","glow_gland",2],
  moss:["从苔藓下取出腺体","glow_gland",1],
  wind:["收集卡在石孔里的薄翼","monster_wing",2],
  post:["捡拾木柱后的甲壳","hard_carapace",2],
  pool:["观察水母，捡拾寒晶","crystal_shard",2],
  cart:["清理矿车道，取回凝胶","slime_gel",2],
  ford:["检查暗河边的黏液","slime_gel",2],
  nest:["搜寻守卫留下的精华","monster_essence",1],
};
function availableFind(p:Miner,site:Site,z:Shallow){
  return !p.seen.includes("find:"+site)&&(site!=="nest"||z.defeated&&p.cleared)?finds[site]:undefined;
}
const metals=["copper_ore","iron_ore","gold_ore"];
function holdings(b:Bot){
  return metals.map(id=>b.bag.reduce((n,x)=>n+(x.id===id?x.count:0),0));
}
function dropSack(z:Shallow,b:Bot,site:Site,time:number){
  const trip=z.miners[b.id]!.trip;
  if(!trip?.initial||!trip.mined)return "物品保留。";
  const counts=holdings(b).map((n,j)=>Math.max(0,Math.min(n-trip.initial![j]!,Math.round(Math.floor(trip.mined![j]!/4)*(b.research?.adventure.mastery==="survive"?.7:1)))));
  if(!counts.some(Boolean))return "物品保留。";
  metals.forEach((id,j)=>{
    let left=counts[j]!;
    for(const x of b.bag)if(x.id===id&&left){
      const n=Math.min(left,x.count);
      x.count-=n;left-=n;
    }
  });
  b.bag=b.bag.filter(x=>x.count>0);
  (z.sacks??=[]).push({key:b.id+":"+time,owner:b.id,site,until:time+60,counts});
  return "在"+places[site][0]+"遗落矿石"+counts.reduce((a,n)=>a+n,0)+"份，60分钟内可自行取回或请同伴代捡。";
}
function trackAnchor(z:Shallow,site:string,id:string,dig=false,node?:number){
  const {span,seam}=copperLayout(z.seed,z.start);
  const offset=site==="copper"?span:0;
  const slot=(Number(id.split("_").at(-1))||1)-1;
  return dig?{x:offset+seam+(node??slot%4)*1.35-.85,z:3.18}:{x:offset+6+slot%4,z:5};
}
import {district,field,itinerary,type RoomState,type District} from "./expedition-map.ts";
function roomState(z:Shallow,site:Site):RoomState{
  const r=z.rooms[site]!,zone=depth(site);
  return {...zone?{zone}:{},capacity:r.capacity,remaining:Math.floor(r.fifths/5),
    stage:site==="ford"?(z.bridge?2:z.bridgeStarted?1:0):site==="camp"?(z.camp?2:z.campStarted?1:0):0,
    drained:!!z.depths?.blue.drained,lowered:!!z.depths?.blue.wheel,
    cleared:zone?!!z.depths?.[zone].defeated:z.defeated};
}
const stations:Record<string,[number,number,number]>={
  bridge:[4.25,5,1.57],start_bridge:[4.25,5,1.57],repair:[4,4.65,Math.PI],start_repair:[4,4.65,Math.PI],
  rest:[5,4.65,Math.PI],drain:[5.2,3.42,Math.PI],hoist:[4.7,3.86,Math.PI],soak:[7,2.7,0],
  smelt:[9,3.8,Math.PI],spin:[4.7,3.86,Math.PI],"ev:dig":[3.2,5,-1.57]
};
function mineJourney(map:District,site:Site,id:string,start:number,end:number,choice:string,dest?:Site,node?:number,previous?:number){
  const lift=dest&&depth(site)!==depth(dest)?dest:undefined;
  const track=itinerary(map,site,id,start,end,lift?undefined:dest,choice==="dig"?node??0:undefined,previous);
  if(lift){
    const c=map.rooms.find(r=>r.id===site)!;
    track.lift=lift;
    track.to={x:c.x-2.3*c.rx/7,z:c.z-.75};
    track.via=[{x:track.from.x,z:c.z},{x:track.to.x,z:c.z}];
    track.work=true;
    track.facing=Math.PI;
  }
  if(choice.startsWith("rush:"))track.rush=dest;
  const target=stations[choice];
  if(target){
    const c=map.rooms.find(r=>r.id===site)!;
    const [x,z,yaw]=target;
    track.station={x:c.x+(x-7)*c.rx/7,z:c.z+(z-5)*c.rz/5};
    track.via=[{x:track.from.x,z:c.z},{x:track.station.x,z:c.z}];
    track.facing=yaw;
  }
  return track;
}
export function mineDistrict(z:Shallow,zone?:"blue"|"vent"){
  const root=zone??"station";
  const rows=(Object.keys(z.rooms) as Site[]).filter(s=>depth(s)===zone).map(id=>{
    const room=z.rooms[id]!;
    const extra:Site[]=[];
    const links=room.links.filter(s=>{
      if(depth(s)!==zone)return false;
      const pair=[id,s].sort().join(":");
      if(s===room.shortcut||pair==="geode:ice"||pair==="falls:ledge"){
        extra.push(s);
        return false;
      }
      return true;
    });
    if(z.bridge&&id==="ford")extra.push("west");
    return {id,links,extra};
  });
  return district(z.seed,clockAt(z,root).start??z.start,root,rows);
}
export function mineRooms(w:GameWorld){
  const z=w.townLife.shallow;
  if(!z)return;
  const miners=Object.entries(z.miners);
  const districts=new Map<string,ReturnType<typeof mineDistrict>>();
  const known=new Set((Object.keys(z.rooms) as Site[]).filter(site=>miners.some(([,m])=>m.at===site||m.seen.includes(site))));
  return [...known].map(site=>{
    const region=depth(site)??"shallow";
    const map=districts.get(region)??mineDistrict(z,depth(site));
    districts.set(region,map);
    const r=z.rooms[site]!;
    const links=[...r.links];
    const layout=site==="fork"||site==="copper"?copperLayout(z.seed,z.start):undefined;
    if(z.bridge&&(site==="ford"||site==="west"))links.push(site==="west"?"ford":"west");
    const side=(to:Site)=>site==="ford"?(to==="west"?1:-1):to==="ford"&&site==="west"?-1:
      Object.keys(places).indexOf(site)<Object.keys(places).indexOf(to)?1:-1;
    const people=miners.flatMap(([id,m])=>{
      if(m.at!==site)return [];
      const bot=w.bots.get(id);
      if(!bot)return [];
      const current=bot.currentAction;
      const action=current?.target==="shallow_trip"?current:w.queue.find(e=>e.type==="action_done"&&e.bot===id&&e.action.target==="shallow_trip"&&e.action.startedAt<=w.time);
      const a=action&&"action" in action?action.action:current;
      const active=a&&!a.interrupted&&a.startedAt<=w.time&&a.until>w.time?a:undefined;
      const intent=active?.args?.intent as Intent|undefined;
      const choice=intent?.choice??active?.type??"";
      const dest=({hidden:"falls",light:"camp",climb:"west",rope:"station"} as Record<string,Site>)[choice]??choice.split(":").at(-1) as Site;
      const leaving=links.includes(dest)||choice==="exit"||choice==="rope";
      const from=m.footing??trackAnchor(z,site,id);
      const to=choice==="dig"?trackAnchor(z,site,id,true,intent?.node):
        leaving && (dest==="fork"||dest==="copper")?trackAnchor(z,dest,id):
        leaving&&layout?{x:(site==="fork"?1:layout.span+13),z:5}:from;
      const track=layout?{from,to,start:active?.startedAt??w.time,end:active?.until??w.time,work:choice==="dig"}:undefined;
      const preview=!active&&!m.request?.reply?m.request?.preview??w.expeditionViews.get(id):undefined;
      const journey=mineJourney(map,site,id,active?.startedAt??w.time,active?.until??w.time,choice,leaving?dest:undefined,intent?.node,m.lastNode);
      return [{id,track,journey,preview,hp:bot.hp,weapon:m.weapon??"长剑" as const,choice,label:active?.desc??(preview?"正在决策":m.request?.reply?"已选定行动":"待命"),leaving,
        fromCopper:site==="fork"&&m.arrivedFrom==="copper",
        toCopper:site==="fork"&&leaving&&dest==="copper",
        arrival:m.arrivedFrom&&links.includes(m.arrivedFrom)?side(m.arrivedFrom):-1,
        departure:leaving&&links.includes(dest)?side(dest):-1}];
    });
    const zone=depth(site);
    return {site,layout,...roomState(z,site),surveyNote:r.surveyNote,shortcut:r.shortcut,name:places[site][0],links:links.filter(x=>known.has(x)),unknown:links.filter(x=>!known.has(x)).length,
      east:links.some(x=>side(x)>0),
      field:field(map,site,known),nodes:r.capacity?oreNodes(r):undefined,people,
      trapped:!!r.event?.left,sack:z.sacks?.some(s=>s.site===site&&s.until>=w.time)};
  });
}

export function sackHints(z:Shallow,minute:number){
  return z.sacks?.filter(s=>s.until>=minute).map(s=>(z.miners[s.owner]?.name??s.owner)+"的矿袋在"+places[s.site][0]+"，剩"+(s.until-minute)+"分钟，原地取回需5分钟。").join("");
}
export function mineNotebook(z:Shallow,b:Bot) {
  const p = z.miners[b.id];
  if (!p) return [];
  const seen = new Set(p.seen);
  if (p.at) seen.add(p.at);
  const notes:string[] = [];
  const areas = new Set<string>();
  for (const site of Object.keys(z.rooms) as Site[]) {
    if (!seen.has(site)) continue;
    const room = z.rooms[site]!;
    const unexplored = room.links.filter(to=>!seen.has(to)).length;
    const info:string[] = [];
    if (room.capacity) info.push(ore(site)+"矿余"+Math.floor(room.fifths/5)+"/"+room.capacity+"份");
    if (room.capacity) info.push("带镐，每次采掘耗"+workCost(b,pickaxeDelveEnergy(8,toolLevel(b,"pickaxe")),z.day)+"体力");
    if (unexplored) info.push("未探索出口"+unexplored+"处");
    if (room.shortcut && seen.has(room.shortcut)) info.push("近路至"+places[room.shortcut][0]);
    if (["station","blue","vent"].includes(site)) info.push("升降梯");
    if (!info.length) continue;
    const area = depth(site) ?? "shallow";
    if (!areas.has(area)) {
      areas.add(area);
      notes.push((area==="blue"?"幽蓝":area==="vent"?"热泉":"浅岩")+" 第"+clockAt(z,site).reset+"天06:00改道");
    }
    notes.push(places[site][0]+"："+info.join("，"));
  }
  if (notes.length) notes.push("矿脉每天补充容量的五分之一，改道后需重新勘察。");
  return notes;
}

export function survey(z: Shallow, b: Bot, minute=0) {
  const p = z.miners[b.id],
    at = p?.at,
    r = at && z.rooms[at];
  const mining=b.research?.mining, adv=b.research?.adventure;
  const choices: Choice[] = [];
  const offer = (
    id: string,
    label: string,
    minutes: number,
    cost: number,
    to?: Site,
  ) => {
    if(id==="dig" && mining?.level)cost=Math.round(cost*.85);
    if(mining?.spec==="delve_warden" && ["bridge","start_bridge","repair","start_camp","drain","hoist","tunnel"].includes(id)){
      minutes=Math.round(minutes*.7);
      cost=Math.round(cost*.75);
    }
    if(adv?.spec==="explorer" && !["fight","joint_guard","hunt","ev:wait"].includes(id)){
      cost=Math.round(cost*.85);
      if(to && id===to && adv.mastery==="trek")minutes=Math.round(minutes*.85);
    }
    choices.push({ id, label, minutes, energy: workCost(b, cost, z.day), to });
  };
  if (!at || !r)
    offer(
      "enter",
      p?.kit ? "乘梯入井" : "免费领自选旧武器、旧矿灯和素材袋（每种20件），乘梯入井",
      5,
      0,
      "station",
    );
  else {
    const nearby = Object.entries(z.miners).filter(
      ([id, m]) => id !== b.id && m.at === at,
    );
    if(at==="station"||at==="blue"||at==="vent") choices.push(...revisits(z,p,b,at));
    if(at==="station"||(at==="camp"&&z.camp))choices.push(...gearChoices(p));
    const has=(id:string)=>b.bag.some(x=>x.id===id&&x.count>0);
    const areaSites=(Object.keys(z.rooms) as Site[]).filter(s=>depth(s)===depth(at));
    if(mining?.mastery==="vein" && r.capacity && !areaSites.some(s=>z.rooms[s]?.rich))
      offer("vein","勘出隐藏富脉，补充4份储量（本区本轮一次）",20,5);
    if(at==="camp" && z.camp){
      if(mining?.spec==="delve_warden" && mining.level>=4 && !r.improved)offer("improve","整备营地，全员休整额外回10体力5健康",15,3);
      if(mining?.mastery==="forge"){
        offer("smelt","营地冶炼：铜矿石5换铜锭1",40,6);
        offer("spin","营地制作：木材6换回程绳1",25,4);
      }
    }
    if(mining?.mastery==="tunnel" && !areaSites.some(s=>z.rooms[s]?.shortcut)){
      const safe=(s:Site)=>p.seen.includes(s)&&depth(s)===depth(at)&&!["nest","crab","eel","steam","tide","ford","west"].includes(s)&&!z.rooms[s]?.event;
      if(safe(at))for(const dest of areaSites){
        if(dest!==at && safe(dest) && !r.links.includes(dest) && r.links.some(v=>safe(v)&&!z.rooms[v]?.hazard&&(!animal(z,v)||z.rooms[v]?.quiet||animal(z,v)?.kind==="领地")&&z.rooms[v]?.links.includes(dest)))
          offer("cut:"+dest,"木材4修共享近路至"+places[dest][0]+"（本区本轮一次）",30,8);
      }
    }
    const idle=diversions[at];
    const danger=hazards[at];
    if(danger&&!r.hazard?.end){
      if(!r.hazard)offer("haz:start",danger.start+"（可能有险）",10,3);
      else if(minute>=r.hazard.until)offer("haz:late","沿痕迹搜寻，安全取矿1份",10,2);
      else if(minute+5<=r.hazard.until)offer("haz:grab",danger.grab+"，取矿3份，损失8健康",5,4);
    }
    for(const s of z.sacks??[])if(s.site===at&&minute+5<=s.until)
      offer("recover:"+s.key,"捡回矿袋，归还"+(z.miners[s.owner]?.name??s.owner),5,1);
    const thread=threads[at];
    if(thread&&!r.thread?.ending){
      if(!r.thread)offer("thread:start",thread[0],5,0);
      else{
        offer("thread:take",thread[2],15,3);
        offer("thread:listen",thread[5],5,0);
      }
    }
    if(idle&&!p.seen.includes("idle:"+at))offer("idle",idle[0]+"（闲趣）",5,0);
    const wild=r.quiet?undefined:animal(z,at);
    if(wild?.kind==="领地"&&at!=="chimney"&&p.team&&nearby.some(([,m])=>m.team===p.team)&&!p.cover)
      offer("cover","架好安全绳，掩护同处队友一次，离开即失效",10,4);
    if(wild&&!p.seen.includes("wild:"+at)&&!(wild.kind==="守卫"&&clockAt(z,at).defeated)){
      const m=wild.monster;
      const ridge=at==="chimney";
      if(!p.seen.includes("watch:"+at))offer("watch",ridge?"熄灯远观山脊，可能发现裸露的金矿":"远观"+m.name+"，记录习性",10,1);
      if(wild.kind!=="守卫"){
        if(wild.kind!=="敌对")offer("track",ridge?"等它游远，沿岸搜寻魔物精华，不交战":(wild.kind==="温和"?"跟随":"等它走远再查看遗迹：")+m.name+"，不交战",30,6);
        if(wild.kind!=="温和"){
          offer("hunt",ridge?"击碎鳞晶，尝试驱退巨兽":"迎战"+m.name,35,12);
        }
      }
    }
    const blue=z.depths?.blue;
    if(at==="pump"&&!blue?.drained)offer("drain","抽干沉井，打通冰湖到富脉的河床，全员通行",35,10);
    if(at==="wheel"&&!blue?.wheel)offer("hoist","校正水轮，放下栈道到长廊的吊桥，全员通行",30,9);
    if(at==="bath"&&p.bathDay!==z.day)offer("soak","泡汤，恢复全部健康和体力，每人每天一次",75,0);
    if(p.collection?.includes("萤光矿灯")||p.accessory==="萤光坠饰"){
      if(at==="ice")offer("hidden","循微光穿过冰缝到帘后长廊",10,2,"falls");
      if(at==="falls"&&!p.seen.includes("find:cache"))offer("cache","照亮瀑布下的暗格，取出寒晶",15,3);
    }
    if(at==="chimney"&&!p.seen.includes("find:extra")){
      offer("pry","撬开深层裂隙取金矿4，损失12健康；也可留言下次再来",30,10);
      if(has("rock_breaker_pack"))offer("charge","消耗破岩包安全取金矿4",15,3);
    }
    const find=availableFind(p,at,z);
    if(find)offer("search",find[0]+"（本期一次）",25,7);
    if(at==="west"&&!p.seen.includes("spring"))offer("spring","顺着温热的水汽探查泉眼",25,6);
    if(at!=="station"&&has("return_rope"))offer("rope","用回程绳直返值班室，保留所得",5,0,"station");
    if(!p.incense&&has("repellent_incense"))offer("incense","点燃驱兽香，接下来两个新地点降低遇袭率",5,0);
    if(at==="fork"&&p.collection?.includes("萤光矿灯"))offer("light","灯下浮出一排白箭头，沿暗道去营地",10,2,"camp");
    if(at==="camp"&&p.collection?.includes("攀岩绳"))offer("climb","沿竖井下到西岸富脉",10,3,"west");
    if(at==="ford"&&has("rock_breaker_pack")&&!p.seen.includes("blast"))
      offer("blast","破岩包炸开河床，取坚硬甲壳；巨响震落碎石，损失"+(p.accessory==="岩甲胸针"?7:10)+"健康",20,6);
    for(const [id,m] of nearby){
      if(p.team && m.team===p.team){
        for(const item of b.bag){
          if(item.count<=0||item.id==="lumen_revive_elixir"||item.kind!=="food")continue;
          const quality=item.quality??0;
          const key="share:"+id+":"+item.id+":"+quality;
          if(!choices.some(c=>c.id===key))
            choices.push({id:key,minutes:5,energy:0,label:"递给"+(m.name??id)+"一份"+item.name+(quality?"（"+quality+"星）":""),gift:{recipient:id,item:item.id,quality}});
        }
      }
      if(m.teamInvite===b.id && !p.team && (!m.team||m.team===id))
        offer("accept_team_"+id,"接受"+(m.name??id)+"的小队邀请",5,0);
      if(!m.team && (!p.team||p.team===b.id) && !p.teamInvite && m.teamInvite!==b.id)
        offer("invite_team_"+id,"邀请"+(m.name??id)+"加入临时采矿小队",5,0);
    }
    if (p.teamInvite) offer("cancel_team_invite", "撤回小队邀请", 5, 0);
    if (p.team) offer("leave_team",p.team===b.id?"解散小队，各自行动":"退出临时小队",5,0);
    for (const dest of r.links){
      if(dest==="tide"||dest==="steam"){
        const tide=dest==="tide", phase=minute%(tide?120:75), wait=phase<(tide?65:40)?(tide?65:40)-phase:0;
        const bypass=tide?"可经暖石汤池绕行":"可走鲸骨拱门一侧绕行";
        offer(dest,places[dest][0]+(wait?"，等"+wait+"分钟再安全通过；"+bypass:"，当前可安全通过"),wait+10,3,dest);
        if(wait)offer("rush:"+dest,"立即强穿"+places[dest][0]+"，损失"+(tide?8:12)+"健康",10,6,dest);
        continue;
      }
      if(dest==="blue"&&at==="station"||dest==="vent"&&at==="station"){
        if(toolLevel(b,"pickaxe")>=3&&(dest==="blue"?p.cleared:p.blueCleared))
          offer(dest,"换乘至"+places[dest][0]+"，"+deadline(z,dest),dest==="blue"?15:25,0,dest);
        continue;
      }
      offer(
        dest,
        places[dest][0],
        dest==="station"&&at==="vent"?25:dest === "bend" || at === "bend" ? 25 : 15,
        4,
        dest,
      );
    }
    if (at === "ford" || at === "west") {
      const dest = at === "ford" ? "west" : "ford";
      if (z.bridge) offer(dest, "过桥到" + places[dest][0], 5, 1, dest);
      else if(z.bridgeStarted) offer("bridge","续建木桥，补木材3",15,4);
      else {
        offer("bridge", "木材6修桥；也可经旧营地绕行", 30, 9);
        offer("start_bridge","木材3搭桥架，剩余一半可由同伴接手，改道清空",15,5);
      }
    }
    if (r.fifths >= 5) {
      const level = toolLevel(b, "pickaxe");
      offer(
        "dig",
        (r.capacity<=3?"采路边":"采")+ore(at)+"，余" + Math.floor(r.fifths / 5) + "份",
        pickaxeWorkMinutes(25, level),
        pickaxeDelveEnergy(8, level),
      );
    }
    if (at === "camp") {
      if (!z.camp) {
        if(z.campStarted)offer("repair","补木材4、石头3修好营地",15,4);
        else {
          offer("repair", "木材8、石头6修营地", 30, 8);
          offer("start_repair","木材4、石头3打地基，剩余一半可由同伴接手，改道清空",15,4);
        }
      }
      else if (p.restDay !== z.day)
        offer("rest", "休整，回20体力、"+(p.accessory==="温泉护符"?23:8)+"健康，每天一次", 30, 0);
    }
    if (["nest","crab","eel"].includes(at) && !clockAt(z,at).defeated) {
      const boss=guardian(at);
      if(p.team&&nearby.some(([,m])=>m.team===p.team))
        offer("joint_guard","联手挑战"+boss.name+"：至少两人，集合25分钟，自动战斗75分钟",100,25);
      offer("fight","独自挑战"+boss.name,75,25);
    }
    for(const c of choices){
      if(!c.to||c.id==="rope")continue;
      if(r.shortcut===c.to)c.label="共享近路："+c.label;
      if(p.accessory==="风羽吊坠"&&depth(at)===depth(c.to)){
        const walk=c.to==="steam"||c.to==="tide"?10:c.minutes;
        c.minutes+=Math.round(walk*0.85)-walk;
      }
      const target=z.rooms[c.to]!;
      if(mining?.spec==="ore_prospector" && target.capacity)c.label+="（"+(p.collection?.includes("探矿罗盘")?Math.floor(target.fifths/5)+"份":target.fifths<5?"枯竭":target.fifths>=target.capacity*3?"充盈":"尚有余矿")+"）";
      if(mining?.mastery==="echo" && !p.seen.includes(c.to) && r.links.length>=3 && (target.event||target.hazard||hazards[c.to]||threads[c.to]))c.label+="（"+places[c.to][1]+"）";
      if(p.collection?.includes("探矿罗盘")&&z.rooms[c.to]!.fifths>=5)c.label+="（罗盘："+ore(c.to)+"）";
    }
    const leader=p.team&&p.team!==b.id?z.miners[p.team]:undefined;
    const trail=leader?.trail;
    if(leader && trail && trail.from===at && trail.to===leader.at){
      const path=choices.find(c=>c.to===trail.to&&c.id!=="rope");
      if(path) choices.push({...path,id:"follow:"+p.team+":"+trail.revision+":"+trail.to,
        label:"跟上"+leader.name+"："+path.label});
    }
    offer("mark", "写或修改自己的粉笔留言，附 mark，最多60字", 5, 0);
    offer("exit", "乘梯返程", at === "station" ? 5 : 30, 0);
  }
  if(!at&&p?.kit&&b.position.map===homePosition(b).map)choices.push(...gearChoices(p));
  const event=r?.event;
  const stuck=emergency(z,b.id);
  if(stuck){
    choices.length=0;
    offer("ev:escape","应急撤离，损失至多12健康和20体力，保留物品",5,0);
  }
  if(event?.until&&!event.done&&event.until>minute){
    const wait=event.until-minute;
    for(let j=choices.length-1;j>=0;j--)if(choices[j]?.to&&choices[j]?.id!=="rope")choices.splice(j,1);
    offer("ev:wait","等待水退，也可直接返程",wait,0);
  }
  if(event)eventOptions(event,b,offer);
  if(p&&r)for(const c of choices){
    if(at&&provokes(z,p,at,c.id))c.label+="（会激怒"+animal(z,at)!.monster.name+"，强制迎战；可先等它离开）";
    if(c.to&&!p.seen.includes(c.to)&&!z.rooms[c.to]?.quiet&&animal(z,c.to)?.kind==="敌对")
      c.label+="（可能遭伏击，自动迎战；败北无复苏剂会撤回井口）";
    else if(c.to&&!p.seen.includes(c.to)&&["west","wind","moss"].includes(c.to))
      c.label+="（有窸窣声，可能遇袭）";
  }
  const hint = !at
    ? "带镐、饭和木材；少量矿可在山上露天寻矿。"
      : at === "station"
        ? "值班牌：岔口往赤纹铜脉可避战，暗河桥缺六根木材。三级镐加本人击败上区守卫可换乘幽蓝、热泉。"
        : "可先吃背包里的食物，也可直接返程。";
  return {
    个人路线: mineNotebook(z,b),
    revision: p?.rev ?? 0,
    首次领用:!p?.kit?"enter 可填 weapon：长剑（稳攻）、双刃（敏捷）、战锤（慢速重击）、长枪（首击强）。免费任选一把，省略沿用长剑。":undefined,
    连采:choices.some(c=>c.id==="dig")?"dig 可填 repeat 为次数或 until_empty，minEnergy 为保留体力，默认只采一次。":undefined,
    cycle: z.start,
    地点: at ? places[at][0] : "井外",
    勘察记录: Object.values(z.rooms).flatMap(room=>room.surveyNote?[room.surveyNote]:[]),
    救援:rescueHints(z,b,at??"station",places),
    失物:sackHints(z,minute)||undefined,
    险情:r?.hazard&&at?(r.hazard.end??r.hazard.author+"发现："+(minute<r.hazard.until?hazards[at]!.warning+"还剩"+(r.hazard.until-minute)+"分钟，过后可安全找余矿。":"动静平息了，附近还留着痕迹。")):undefined,
    奇遇:event?.done??(event?.until&&event.until<=minute?"水已退":event?.kind),
    余音:r?.thread&&at?(r.thread.ending??r.thread.author+"留下的线索："+threads[at]![1]):undefined,
    矿具:p?.kit?[p.collection?.includes("萤光矿灯")?"萤光矿灯":"旧矿灯",...(p.collection??[]).filter(x=>x==="攀岩绳"||x==="探矿罗盘")]:undefined,
    驱兽剩余:p?.incense||undefined,
    掩护:p?.team?Object.values(z.miners).filter(m=>m.team===p.team&&m.at===at&&at&&m.cover===at).map(m=>m.name):undefined,
    装备: (p?.weapon??"长剑")+" "+(b.gear?.weaponLevel??0)+"级，护戒 "+(b.gear?.armorLevel??0)+"级",
    上次归来:!at?p?.homecoming:undefined,
    素材记录:!at?p?.discoveries?.map(id=>catalogItem(id)?.name):undefined,
    饰品:p?.accessory??(p?.badgeOwned?"矿工徽章未佩戴":p?.badgePlan?"白石铁艺可制作矿工徽章":undefined),
    最近战报:p?.guardLog?"第"+p.guardLog.day+"天，mine(zone=shallow,report=true) 回看":undefined,
    小队: p?.team ? Object.entries(z.miners).filter(([,m])=>m.team===p.team).map(([id,m])=>({姓名:m.name??id,领队:id===p.team,同处:m.at===at})) : undefined,
    生物: at&&p&&!r?.quiet&&!p.seen.includes("wild:"+at)?at==="chimney"&&animal(z,at)&&!p.seen.includes("watch:chimney")
      ?"山脊苏醒：可用 talk 告诉同伴来黑烟富脉一起看，也可沿来路悄悄退走。":animal(z,at)?.monster.name:undefined,
    改道: deadline(z,at),
    提示: stuck?"受困中。可先 talk 报位置、吃东西，再分段挖掘或用破岩包。无需等回复；体力不足可应急撤离，午夜仍受困会损失健康和体力。":at==="blue"?"冰湖有铁，泵房和水轮能开近路；沿水声找帘后长廊。":at==="vent"?"暖石汤池无需战斗。经礁盘去硫金花园，或看潮走近道。":hint,
    留言: r?.marks.map((m) => [m.author, m.day, m.text]),
    choices,
  };
}

export type Intent = {
  weapon?:Weapon;
  repeat?:number|"until_empty";
  minEnergy?:number;
  startedAt?:number;
  node?:number;
  departure?:number;
  jointUntil?: number;
  jointResult?: string;
  divided?: boolean;
  reserved?: number;
  cycle: number;
  revision: number;
  choice: string;
  mark?: string;
};
export function construction(id:string,z:Shallow) {
  const bridge=id==="bridge"||id==="start_bridge";
  if(!bridge && id!=="repair" && id!=="start_repair")return;
  const first=id.startsWith("start_");
  const units=first||(bridge?z.bridgeStarted:z.campStarted)?1:2;
  return {bridge,first,wood:units*(bridge?3:4),stone:bridge?0:units*3};
}
export function validate(z: Shallow, b: Bot, i: Intent) {
  const p = z.miners[b.id];
  const v = survey(z, b,i.departure),
    c = v.choices.find((x) => x.id === i.choice);
  if (v.cycle !== i.cycle || v.revision !== i.revision)
    return "现场已变化，请重新查看矿区路线";
  if (!c) return "当前没有这条路线，请用 choices 中的 id 选路";
  if(i.weapon!==undefined && (!weapons.includes(i.weapon)||c.id!=="enter"||p?.kit))
    return "仅首次入井可选长剑、双刃、战锤或长枪";
  if(i.repeat!==undefined||i.minEnergy!==undefined){
    if(c.id!=="dig"||!(i.repeat===undefined||i.repeat==="until_empty"||Number.isSafeInteger(i.repeat)&&i.repeat>=1)||
        !Number.isSafeInteger(i.minEnergy??0)||(i.minEnergy??0)<0)return "仅采矿可指定正整数次数或 until_empty，以及非负整数保留体力";
    if(b.energy-c.energy<(i.minEnergy??0))return "采矿后将低于保留体力";
  }
  if (c.energy > b.energy) return "体力不足，先吃东西或返程";
  if(b.hp<=injury(c.id))return "健康不足以冒险，请先补给或改道";
  if(c.id==="blast"&&b.hp<=(p?.accessory==="岩甲胸针"?7:10))return "碎石会让你倒下，先补给";
  if(c.to&&p&&!p.seen.includes(c.to)&&["west","wind","moss"].includes(c.to)&&b.hp<=6)
    return "前方可能遇袭，健康过低，先补给";
  if (c.id === "mark") {
    if (!i.mark?.trim() || [...i.mark].length > 60) return "留言限1至60字";
    const marks = z.rooms[z.miners[b.id]!.at!]!.marks;
    if (marks.length >= 3 && !marks.some((m) => m.id === b.id))
      return "这里已有三条留言，不能覆盖其他人的话";
  }
  const project=construction(c.id,z);
  const count = (id: string) =>
    b.bag.reduce((s, x) => s + (x.id === id ? x.count : 0), 0);
  if (project && (count("wood") < project.wood || count("stone") < project.stone))
    return "材料不足：" + c.label;
  return c;
}
function provokes(z:Shallow,p:Miner,site:Site,id:string){
  return (id==="dig"||id==="blast")&&site!=="chimney"&&!z.rooms[site]?.quiet&&
    !p.seen.includes("wild:"+site)&&animal(z,site)?.kind==="领地";
}
function injury(id:string){return id==="rush:tide"||id==="haz:grab"?8:id==="rush:steam"||id==="pry"?12:0;}
export function predictableMine(z:Shallow,b:Bot,i:Intent){
  const p=z.miners[b.id],c=validate(z,b,i);
  if(!p?.at||typeof c==="string"||p.team||p.request)return false;
  const r=z.rooms[p.at];
  if(!r||r.event?.left||r.hazard&&!r.hazard.end)return false;
  if(c.id==="dig")return !provokes(z,p,p.at,c.id);
  if(c.id==="rest"||c.id==="exit")return true;
  return !!c.to&&p.seen.includes(c.to)&&r.links.includes(c.to)&&!z.rooms[c.to]?.event&&!z.rooms[c.to]?.hazard&&
    !["nest","crab","eel","tide","steam","ford","west"].includes(c.to)&&!c.id.startsWith("rush:");
}
export function settle(z: Shallow, b: Bot, i: Intent, time: number, bots?:ReadonlyMap<string,Bot>,world?:GameWorld) {
  const c = validate(z, b, i);
  if (typeof c === "string") return { error: c };
  if(c.id==="joint_guard") return {error:"须在小队集合结束后统一结算"};
  const p: Miner = (z.miners[b.id] ??= {
    rev: 0,
    seen: [],
    kit: false,
    tips: [],
  });
  if(c.id.startsWith("equip:")||c.id==="badge"||c.id.startsWith("wear:")){
    changeGear(p,c.id);
    if(!p.at){p.rev++;return {summary:c.label};}
  }
  const origin=p.at;
  const site = c.to ?? p.at!,
    r = z.rooms[site]!,
    name = places[site][0];
  const hpBefore = b.hp,
    gained: string[] = [];
  const before=Math.floor(r.fifths/5);
  const prevNode=p.lastNode;
  const beforeNodes=oreNodes(r);
  const beforeState=roomState(z,site);
  const sourceState=origin&&origin!==site?roomState(z,origin):beforeState;
  const gallery=site==="fork"||site==="copper";
  const snapshot=()=>[oreNodes(z.rooms.fork!),oreNodes(z.rooms.copper!)];
  const prior=gallery?snapshot():undefined;
  const startPoint=origin==="fork"||origin==="copper"?p.footing??trackAnchor(z,origin,b.id):trackAnchor(z,site,b.id);
  const encounters: MineCombatReport["encounters"] = [];
  let party:Pick<MineCombatReport,"partyMembers"|"expeditionId">|undefined;
  let text = c.label;
  function reward(id:string,n:number){
    const item=itemStack(catalogItem(id)!,n);
    if(world)gained.push(...deliverLoot(world,b,[item],"矿区奇遇").gained);
    else if(addToBag(b,item))gained.push(item.name+"×"+n);
    else return false;
    recordTrip(p,0,item.name,n);
    return true;
  }
  if(c.id==="vein"){r.rich=true;r.capacity+=4;r.fifths+=20;}
  if(c.id==="improve")r.improved=true;
  if(c.id==="spin"||c.id==="smelt"||c.id.startsWith("cut:")){
    const input=c.id==="smelt"?"copper_ore":"wood";
    let need=c.id==="smelt"?5:c.id==="spin"?6:4;
    if(b.bag.reduce((s,x)=>s+(x.id===input?x.count:0),0)<need)return {error:"施工或加工材料不足"};
    if(c.id.startsWith("cut:")){
      const dest=c.id.slice(4) as Site;
      r.shortcut=dest;
      z.rooms[dest]!.shortcut=site;
      r.links.push(dest);
      z.rooms[dest]!.links.push(site);
    }else if(!reward(c.id==="smelt"?"copper_bar":"return_rope",1))return {error:"背包已满"};
    for(const x of b.bag)if(x.id===input&&need){const used=Math.min(need,x.count);x.count-=used;need-=used;}
    b.bag=b.bag.filter(x=>x.count>0);
  }
  if(c.id.startsWith("haz:")){
    const danger=hazards[site]!;
    if(c.id==="haz:start"){
      r.hazard={author:b.name,until:time+30};
      text=danger.warning+"30分钟内可冒险抢收，也可以等险情过去。";
    }else{
      const rush=c.id==="haz:grab";
      if(rush&&time>r.hazard!.until)return {error:"已经来不及抢收，可重新查看余矿。"};
      if(!reward(danger.ore,rush?3:1))return {error:"背包装不下"};
      text=r.hazard!.end=b.name+"接着"+r.hazard!.author+"的线索，"+(rush?danger.grab+"，损失8健康。":danger.late)+gained.join("、");
    }
    p.trip?.events.push(text);
  }
  if(c.id.startsWith("recover:")){
    const sack=z.sacks?.find(s=>"recover:"+s.key===c.id);
    if(!sack||time>sack.until)return {error:"矿袋已滑入深处。"};
    const owner=sack.owner===b.id?b:bots?.get(sack.owner);
    if(!owner)return {error:"找不到失主"};
    const items=metals.flatMap((id,j)=>sack.counts[j]?[itemStack(catalogItem(id)!,sack.counts[j]!)]:[]);
    if(world)deliverLoot(world,owner,items,"矿袋找回");
    else{
      const copy={...owner,bag:structuredClone(owner.bag)};
      if(!items.every(x=>addToBag(copy,x)))return {error:"失主背包已满"};
      owner.bag=copy.bag;
    }
    z.sacks=z.sacks!.filter(s=>s!==sack);
    text=b.name+"找回了"+owner.name+"的矿袋："+items.map(x=>x.name+"×"+x.count).join("、");
    const target=z.miners[owner.id]!;
    target.homecoming=target.last=text;
    target.trip?.events.push(text);
  }
  if(c.id.startsWith("thread:")){
    const story=threads[site]!;
    if(c.id==="thread:start"){
      r.thread={author:b.name};
      text=c.label+"。"+story[1];
    }else{
      const take=c.id==="thread:take";
      if(take&&!reward(story[4],1))return {error:"背包装不下，线索仍在。"};
      text=r.thread!.author+"发现了线索。"+b.name+"："+c.label+"。"+(take?story[3]+gained.join("、"):story[6]);
      r.thread!.ending=text;
      const source=site as keyof typeof echoes;
      (z.echoes??=[]).push({source,branch:take?"take":"listen",day:z.day,actor:b.name,seen:[]});
      text+="。"+({camp:"敲击声沿着升降梯的铁索往上跑。",mirror:"水流拐向了幽蓝河站。",arch:"一串气泡朝汤池的方向漂去。"} as const)[source];
    }
    p.trip?.events.push(text);
  }
  const e=r.event;
  if(e&&c.id.startsWith("ev:")){
    if(c.id==="ev:escape"){
      retreat(z,b);
      p.rev++;
      return {summary:p.homecoming!};
    }
    if(c.id==="ev:dig"||c.id==="ev:pack"){
      const helpers=e.hands??=[];
      if(!helpers.includes(b.id))helpers.push(b.id);
      e.left=c.id==="ev:pack"?0:e.left!-1;
      text="清理塌方，剩"+e.left+"段";
      if(!e.left){
        e.cleared=z.day;
        text=e.done=helpers.map(id=>z.miners[id]?.name??id).join("、")+"挖开了"+name+"的通道，"+e.trapped!.map(id=>z.miners[id]?.name??id).join("、")+"脱困。";
        for(const id of new Set([...helpers,...e.trapped!])){
          const miner=z.miners[id]!;
          miner.last=text;miner.trip?.events.push(text);
        }
      }
    }else if(c.id==="ev:wait")text=e.done="水退了，石阶重新露出来。";
    else if(c.id==="ev:watch")text=e.done="水母游向镜湖，最亮的一只像水里的第二轮月亮。";
    else if(c.id==="ev:pair"&&!e.worker){
      e.worker=b.id;text="清理了半辆矿车，需要另一人接手。";
    }else if(c.id==="ev:risk"&&e.roll<45){
      const loss=Math.min(b.hp-1,p.accessory==="岩甲胸针"?4:9);
      b.hp-=loss;recordTrip(p,loss,"",0);
      text=e.kind+"抢采失败，损失"+loss+"健康";
      if(e.kind==="塌方"){
        e.left=3;e.trapped=Object.keys(z.miners).filter(id=>{
          const m=z.miners[id]!;
          return id===b.id||(p.team&&m.team===p.team&&m.at===site);
        });
        for(const id of e.trapped){
          if(id!==b.id)z.miners[id]!.last=name+"塌方，全队受困，可共同挖掘。";
        }
        text+="。被困在"+name+"，可用 talk 联系同伴，同时分三段自救，每段30分钟。";
      }else e.done="危险处已封闭。";
    }else{
      const id=e.kind==="漂箱"||e.kind==="饭盒"?"bread":e.kind==="共鸣"?"crystal_shard":depth(site)==="blue"?"iron_ore":depth(site)==="vent"?"gold_ore":"copper_ore";
      const count=c.id==="ev:small"||id==="bread"||e.kind==="沉积"?1:c.id==="ev:risk"||c.id==="ev:pair"?4:2;
      if(!reward(id,count))return {error:"背包已满，原地保留"};
      text=e.kind+"："+gained.join("、");e.done=e.kind+"已清理完。";
    }
  }
  if(c.id==="idle"){
    p.seen.push("idle:"+site);
    text=diversions[site]!.join("。");
  }
  const wild=r.quiet?undefined:animal(z,site);
  const discovery=wild&&c.to&&!p.seen.includes(site)&&!(wild.kind==="守卫"&&clockAt(z,site).defeated);
  if(wild&&discovery){
    if(site==="chimney"){
      text+="。山脊苏醒：水面忽然静了。对岸的黑色山脊上，橙红的光一处接一处亮起来。然后，整条山脊开始移动。";
      if(z.journal?.chimney_wild?.wins)text+="它左眼下方缺了一小块鳞片，看着有些眼熟。";
      const company=Object.entries(z.miners).filter(([id,m])=>id!==b.id&&m.at===site);
      for(const [,m] of company){
        const shared=b.name+"和"+m.name+"在黑烟富脉一起看见了移动的山脊。";
        m.trip?.events.push(shared);
        p.trip?.events.push(shared);
        text+="。"+shared;
      }
    }else{
      logAnimal(z,b,wild,1);
      text+="。发现"+wild.monster.name+"（"+wild.kind+"），已记入矿区图鉴";
    }
  }
  if(wild&&c.id==="watch"){
    if(site==="chimney"){
      logAnimal(z,b,wild,1);
      text="熄掉矿灯，才看清那是黑曜海龙";
      if(((z.seed^(z.depths!.vent.start??z.start))&1)===0&&reward("gold_ore",1))
        text+="。浪头退去，捡到一块裸露的金矿";
    }
    logAnimal(z,b,wild,2);
    p.seen.push("watch:"+site);
    text+="："+wild.note;
  }
  const duel=c.id==="fight"?battle(b,z):c.id==="hunt"&&wild?simulateTowerBattle(expeditionStats(b,z),b.hp,wild.monster,b.name):undefined;
  if(duel&&!duel.won){
    const opponent=c.id==="fight"?guardian(site):wild!.monster;
    encounters.push({...opponent,...duel});
    recordTrip(p,duel.hpLost,"",0);
    b.hp=duel.hpAfter;
    text="挑战"+opponent.name+"战败。";
  }else if(wild&&(c.id==="track"||c.id==="hunt")){
    const m=wild.monster,hunt=c.id==="hunt";
    const fight=duel;
    const n=hunt?m.dropCount+1:1;
    const item=itemStack(catalogItem(m.dropId)!,n);
    if(world)gained.push(...deliverLoot(world,b,[item],"矿区生物").gained);
    else if(addToBag(b,item))gained.push(item.name+"×"+n);
    else return {error:"背包已满，先整理"};
    if(fight){
      r.quiet=true;
      b.hp=fight.hpAfter;
      encounters.push({...m,...fight});
    }
    if(site==="chimney"&&!p.seen.includes("watch:chimney"))logAnimal(z,b,wild,1);
    logAnimal(z,b,wild,3,hunt);
    recordTrip(p,fight?.hpLost??0,item.name,n);
    p.seen.push("wild:"+site);
    text=m.name+"："+wild.note+(hunt?"战胜后":"沿途")+"获得"+gained.join("、");
    if(site==="chimney")text=(hunt?"驱退黑曜海龙。它眼下的鳞晶碎了，巨大的身影潜回深海。":"黑曜海龙游远了。岸上留下长长的擦痕。")+"获得"+gained.join("、");
    if(site==="camp"){b.wallet+=80;text+="，饭盒里还有80G";}
    p.trip?.events.push(text);
  }
  if(c.id==="drain"||c.id==="hoist"){
    const drain=c.id==="drain";
    z.depths!.blue[drain?"drained":"wheel"]=true;
    const a=drain?"ice":"ledge",d=drain?"geode":"falls";
    z.rooms[a]!.links.push(d);
    z.rooms[d]!.links.push(a);
    p.trip?.events.push(text);
  }
  if(c.id==="soak"){
    p.bathDay=z.day;
    b.hp=b.energy=100;
    text="热水漫过肩膀，今天背过的那袋矿好像终于卸下来了。健康和体力已恢复。";
  }
  if(["pry","charge","cache"].includes(c.id)){
    const cache=c.id==="cache",item=itemStack(catalogItem(cache?"crystal_shard":"gold_ore")!,cache?2:4);
    if(world)gained.push(...deliverLoot(world,b,[item],"矿区暗藏").gained);
    else if(addToBag(b,item))gained.push(item.name+"×"+item.count);
    else return {error:"背包已满，原地保留"};
    recordTrip(p,0,item.name,cache?2:4);
    p.seen.push(cache?"find:cache":"find:extra");
  }
  if(injury(c.id)){
    b.hp-=injury(c.id);
    recordTrip(p,injury(c.id),"",0);
  }
  if(c.id==="search"||c.id==="blast"||c.id==="spring"){
    const [,id,n]=c.id==="blast"?["","hard_carapace",3] as const:
      c.id==="spring"?["","obsidian_core",1] as const:availableFind(p,site,z)!;
    const item=itemStack(catalogItem(id)!,n);
    if(world)gained.push(...deliverLoot(world,b,[item],"浅岩探索").gained);
    else if(addToBag(b,item))gained.push(item.name+"×"+n);
    else return {error:"背包已满，原地保留"};
    recordTrip(p,0,item.name,n);
    if(!p.discoveries?.includes(id))(p.discoveries??=[]).push(id);
    text+="，获得"+gained.join("、");
    if(c.id!=="blast")p.seen.push(c.id==="spring"?"spring":"find:"+site);
    const plan=c.id==="spring"?"发现热泉":site==="pool"?"观察水母":site==="cart"?"修通矿车道":undefined;
    if(plan&&!p.plans?.includes(plan)){
      (p.plans??=[]).push(plan);
      text+="。白石铁艺可以制作"+kitRecipes.find(x=>x.plan===plan)!.name;
    }
  }
  p.name=b.name;
  if(c.id==="enter"){
    b.materialPouch=true;
    p.hinted=false;
    p.trip={loot:{},lost:0,events:[],initial:holdings(b),mined:[0,0,0]};
  }
  const consumable=c.id==="rope"?"return_rope":c.id==="incense"?"repellent_incense":(c.id==="blast"||c.id==="charge"||c.id==="ev:pack")?"rock_breaker_pack":undefined;
  if(consumable){
    const stack=b.bag.find(x=>x.id===consumable&&x.count>0)!;
    if(--stack.count===0)b.bag.splice(b.bag.indexOf(stack),1);
    if(c.id==="incense")p.incense=2;
    if(c.id==="blast"){
      p.seen.push("blast");
      b.hp-=p.accessory==="岩甲胸针"?7:10;
      recordTrip(p,hpBefore-b.hp,"",0);
    }
  }
  if(c.to) {
    p.arrivedFrom=origin;
    clearInvites(z,b.id);
    if(p.team===b.id && p.at)p.trail={from:p.at,to:c.to,revision:p.rev+1};
  }
  if(c.gift){
    const gift=c.gift, recipient=bots?.get(gift.recipient);
    const food=b.bag.find(x=>x.id===gift.item && x.kind==="food" && (x.quality??0)===gift.quality && x.count>0);
    if(!recipient||!food||!addToBag(recipient,{...food,count:1}))
      return {error:"没能递出补给，请检查队友的位置和背包"};
    if(--food.count===0)b.bag.splice(b.bag.indexOf(food),1);
    z.miners[recipient.id]!.last=b.name+"递来一份"+food.name+"，已放进背包";
  } else if (c.id.startsWith("invite_team_")) {
    p.teamInvite = c.id.slice(12);
    text = "向同伴发出临时小队邀请；对方同意前各自行动";
  } else if (c.id.startsWith("accept_team_")) {
    const leader = c.id.slice(12),
      other = z.miners[leader];
    if (!other || other.teamInvite !== b.id || other.at !== p.at)
      return { error: "小队邀请已失效，请重新查看现场" };
    clearInvites(z,b.id);
    p.team = leader;
    other.team = leader;
    delete other.teamInvite;
    text = "和同伴组成临时采矿小队；各自背包和体力仍独立结算";
  } else if (c.id === "cancel_team_invite") {
    delete p.teamInvite;
    text = "撤回了小队邀请";
  } else if (c.id === "leave_team") {
    leaveTeam(z,b.id);
    text = "退出了临时采矿小队";
  } else if (c.id === "dig" || (c.id === "fight"&&duel?.won)) {
    const boss=guardian(site);
    const mining = c.id === "dig";
    const amount = mining
      ? Math.min(
          Math.floor(r.fifths / 5),
          i.reserved ??
            oreYield(b,z).amount,
        )
      : boss.dropCount;
    const item = itemStack(
      catalogItem(mining ? depth(site)==="blue"?"iron_ore":depth(site)==="vent"?"gold_ore":"copper_ore" : boss.dropId)!,
      amount,
    );
    if(world&&!mining)gained.push(...deliverLoot(world,b,[item],"浅岩守卫战").gained);
    else if (!addToBag(b, item))
      return { error: "背包装不下，先腾出空间或返程；矿脉与守卫未变" };
    else gained.push(item.name + "×" + amount);
    recordTrip(p,0,item.name,amount);
    if (mining) {
      r.nodes=oreNodes(r);
      r.fifths -= amount * 5;
      r.nodes=oreNodes(r,i.node);
      if(p.trip?.mined)p.trip.mined[metals.indexOf(item.id)]!+=amount;
      p.remainder=oreYield(b,z).remainder;
      text = "采得" + gained[0];
      if (
        item.id==="copper_ore"&&!b.knowledge.has("field:copper") &&
        !b.knowledge.has("tv:sprinkler")
      ) {
        text += "。5份铜矿炼1锭，白石铁艺升级铜剑需要2锭";
        b.knowledge.add("field:copper");
      }
    } else {
      const fight = duel!;
      b.hp = fight.hpAfter;
      recordTrip(p,fight.hpLost,"",0);
      p.trip?.events.push("独自击败"+boss.name);
      encounters.push({ ...boss, ...fight });
      finishGuard(z,site,[b]);
      const seed=grantSeed(world,site,b);
      if(seed){
        gained.push(seed);
        p.trip?.events.push(seed+"，请带到翻新后的图书馆鉴定");
      }
      if(!p.discoveries?.includes(boss.dropId))(p.discoveries??=[]).push(boss.dropId);
      text = "击败"+boss.name+"，获得" + gained.join("、") + "。" + deadline(z,site)+(seed?"。请带奇异种子到翻新后的图书馆鉴定":"");
    }
  }
  const project=construction(c.id,z);
  if (project) {
    const {bridge,first}=project;
    for (const id of ["wood", "stone"]) {
      let left = id === "wood" ? project.wood : project.stone;
      for (const x of b.bag)
        if (x.id === id) {
          const n = Math.min(left, x.count);
          x.count -= n;
          left -= n;
        }
    }
    b.bag = b.bag.filter((x) => x.count > 0);
    if (bridge) { z.bridgeStarted=first; z.bridge=!first; }
    else { z.campStarted=first; z.camp=!first; }
    text = first ? (bridge?"搭稳了桥架，还差3根木材铺桥面":"垒好了营地地基，还差4根木材和3块石头") : bridge
      ? "修好了暗河木桥，过桥只需5分钟"
      : "修好了营地，每人每天可休整一次";
  }
  if (c.id === "rest") {
    p.restDay = z.day;
    b.energy = Math.min(100, b.energy + (r.improved?30:20));
    b.hp = Math.min(100, b.hp + (r.improved?5:0) + (p.accessory==="温泉护符"?23:8));
    text = "在旧营地休整";
  }
  if (c.id === "mark") {
    r.marks = r.marks.filter((m) => m.id !== b.id);
    r.marks.push({
      id: b.id,
      author: b.name,
      day: z.day,
      text: i.mark!.trim(),
    });
    text = "留下粉笔字：" + i.mark;
  }
  if(c.id==="cover")p.cover=site;
  if(c.to||c.id==="exit")delete p.cover;
  spendWork(b, c.energy);
  if(r.capacity && b.research?.mining.spec==="ore_prospector" && b.research.mining.level>=4 && !r.surveyNote)
    r.surveyNote=b.name+"第"+z.day+"日勘察"+name+"："+ore(site)+"当时余"+Math.floor(r.fifths/5)+"份";
  if(world && (["dig","bridge","repair","drain","hoist","improve","smelt","spin","vein"].includes(c.id)||c.id.startsWith("cut:"))) grantResearchXp(world,b,"mining",12);
  if(c.id==="repair"&&!p.badgePlan){
    p.badgePlan=true;
    text+="。从旧工牌背面认出了矿工徽章的做法：白石铁艺，石英3、铁锭2、500G";
  }
  if(project||c.gift)p.trip?.events.push(text);
  if(c.to||c.id==="dig")p.lastNode=c.id==="dig"?i.node??0:undefined;
  if(c.to||c.id==="dig")p.footing=gallery?trackAnchor(z,site,b.id,c.id==="dig",i.node):undefined;
  p.rev++;
  if(!p.kit&&c.id==="enter"){
    const first=i.weapon??"长剑";
    p.unlocked=[...new Set([...(p.unlocked??[]),first])];
    p.weapon=first;
    text="领到旧"+first+"、旧矿灯和素材袋。"+text;
  }
  p.kit = true;
  if (c.id === "exit") {
    leaveTeam(z,b.id);
    delete p.at;
    const loot=Object.entries(p.trip?.loot??{}).map(([k,v])=>k+"×"+v);
    const paths=revisits(z,p,b).map(c=>places[c.to!][0]);
    text=["第"+z.day+"天回到矿口",loot.length?"采获"+loot.join("、"):"未采获物资",
      "途中损失"+(p.trip?.lost??0)+"健康",...new Set(p.trip?.events),
      paths.length?"本期可回访："+paths.join("、"):"",deadline(z,site)].filter(Boolean).join("。");
    p.homecoming=text;
    delete p.trip;
  } else p.at = site;
  const key = site + (site === "ford" && z.bridge ? ":fixed" : c.id.startsWith("start_")?":started":"");
  let note = "";
  const entering=!p.seen.includes(key)&&c.to&&c.id!=="enter";
  const protectedBySmoke=(p.incense??0)>0;
  if(entering&&protectedBySmoke)p.incense!--;
  if(duel&&!duel.won){
    if(b.hp<=0)text+=fallen(z,b,site,time);
    p.trip?.events.push(text);
  }else if(wild&&(provokes(z,p,site,c.id)||(entering&&discovery&&wild.kind==="敌对"&&ambush(z,site,protectedBySmoke)))){
    const allies=Object.entries(z.miners).flatMap(([id,miner])=>{
      if(id===b.id||!p.team||miner.team!==p.team||miner.at!==site)return [];
      const ally=(bots??world?.bots)?.get(id);
      return ally&&ally.hp>0?[ally]:[];
    });
    if(allies.length){
      const members=[b,...allies],fighters=partyFighters(z,members);
      const monster=wild.monster;
      const result=simulatePartyEncounter(fighters,monster);
      const down=new Set(result.downedIds);
      const drop=catalogItem(monster.dropId)!;
      const shares=distributePartyLootRoundRobin(result.won?[itemStack(drop,monster.dropCount+1)]:[],members.map(x=>x.id));
      if(result.won)r.quiet=true;
      const line=members.map(x=>x.name).join("、")+"共同迎战"+monster.name+(result.won?"，获胜。":"，战败。");
      const reports=fighters.map(f=>{
        const x=f.bot,miner=z.miners[x.id]!,items=shares.get(x.id)!;
        const lost=f.hpBefore-f.hp;
        recordTrip(miner,lost,"",0);
        x.hp=f.hp;
        const outcome=down.has(x.id)?fallen(z,x,site,time,down):"";
        if(!miner.at&&x!==b)miner.rev++;
        const loot=world&&items.length?deliverLoot(world,x,items,"矿区共同迎战").gained:
          items.filter(item=>addToBag(x,item)).map(item=>item.name+"×"+item.count);
        if(loot.length)recordTrip(miner,0,drop.name,items[0]!.count);
        if(result.won)logAnimal(z,x,wild,3,true);
        const summary=line+outcome+(loot.length?"获得"+loot.join("、"):"");
        miner.trip?.events.push(summary);
        result.memberHpDeltas[x.id]=x.hp-f.hpBefore;
        const encounter={...monster,won:result.won,hpLost:lost,rounds:result.rounds,skillsTriggered:result.skillsTriggered,roundLog:result.roundLog};
        if(x===b){text+="。"+summary;gained.push(...loot);encounters.push(encounter);}
        return {summary,encounter,member:{botId:x.id,name:x.name,weapon:miner.weapon??"长剑" as const,hpBefore:f.hpBefore,hpAfter:x.hp,fainted:!miner.at,totalHpLost:lost,victory:result.won,gained:loot}};
      });
      party={partyMembers:reports.map(x=>x.member),expeditionId:"ambush:"+z.start+":"+time+":"+site+":"+b.id};
      for(const {member,summary,encounter} of reports.slice(1)){
        const miner=z.miners[member.botId]!;
        miner.last=summary;
        miner.guardLog={day:z.day,summary,rounds:result.roundLog};
        const log=miner.log??=[];
        log.push({day:z.day,time,summary,note:"",rounds:result.roundLog});
        if(log.length>60)log.shift();
      }
    }else{
        const m=wild.monster;
        const result=simulateTowerBattle(expeditionStats(b,z),b.hp,m,b.name);
        encounters.push({...m,...result});
        recordTrip(p,result.hpLost,"",0);
        b.hp=result.hpAfter;
        text+="。"+wild.note+m.name+"扑了过来！";
        if(result.won){
          r.quiet=true;
          logAnimal(z,b,wild,3,true);
          text+="迎战获胜，本期此处已安全。";
          if(reward(m.dropId,m.dropCount+1))text+="获得"+gained.at(-1);
        }else text+="战败，"+fallen(z,b,site,time);
        p.trip?.events.push(text);
    }
  }else if(entering&&["west","wind","moss"].includes(site)){
        const roll=Math.abs(z.seed*31+z.start*17+site.charCodeAt(0)*7)%100;
        if(roll<(protectedBySmoke?10:45)){
          b.hp-=6;
          recordTrip(p,6,"",0);
          text+="。岩缝里伸出的细爪擦伤手背，损失6健康";
        }else if(protectedBySmoke)text+="。烟缕飘进石缝，窸窣声渐渐远了";
  }
  if (!p.seen.includes(key)) {
    p.seen.push(key);
    if(world && entering)grantResearchXp(world,b,"adventure",5);
    note =
      key.endsWith(":started")
        ? project?.bridge?"木桩落入河床，水流在它背后梳出一道细细的白线。":"墙脚那块石头翻过来，底下还留着半枚褪色的手印。"
        : key === "ford:fixed"
        ? "桥面上还有一溜新鲜的刨花，卷得像小小的弹簧。"
        : places[site][(z.seed + (clockAt(z,site).start??z.start) + site.length) & 1 ? 1 : 2];
  }
  if(p.accessory==="萤光坠饰"&&!p.hinted&&c.to){
    const missed=r.links.find(dest=>p.seen.includes(dest)&&availableFind(p,dest,z));
    if(missed){p.hinted=true;text+="。坠饰轻轻一亮，"+places[missed][0]+"还有遗漏的线索";}
  }
  let hazard:MineCombatReport["hazard"]=c.id==="rush:steam"?"steam":undefined;
  if(p.at&&c.to&&origin&&origin!==site&&!(discovery&&site==="chimney")){
    const story=visit(z,b,site,depth(site)??"rock",time,origin,places);
    const event=r.event;
    if(story&&event?.kind==="倒灌"&&p.at===origin){hazard="surge";p.arrivedFrom=site;}
    if(story&&event?.kind==="灼汽")hazard="steam";
    if(event&&!event.done&&(event.kind==="饭盒"||event.kind==="沉积")&&reward(event.kind==="饭盒"?"bread":"gold_ore",1)){
      event.done=event.kind+"已经取走。";
      text+="。获得"+gained.join("、");
    }
    if(story)note=story;
  }
  if(c.to&&p.at===site&&origin!==site){
    for(const echo of z.echoes??[]){
      const continuation=echoes[echo.source];
      if(continuation.at!==site||z.day<=echo.day||echo.seen.includes(b.id))continue;
      echo.seen.push(b.id);
      const line=continuation[echo.branch];
      note=[note,line].filter(Boolean).join(" ");
      p.trip?.events.push(line);
    }
  }
  if(world && encounters.length){
    const won=encounters.every(e=>e.won);
    const participants=party?.partyMembers?.map(m=>world.bots.get(m.botId))??[b];
    for(const member of participants){
      if(!member)continue;
      if(won && z.miners[member.id]?.at && member.research?.adventure.mastery==="pursue")
        member.energy=Math.min(100,member.energy+3);
      grantResearchXp(world,member,"adventure",won?20:6);
    }
  }else if(world && (c.id.startsWith("thread:")||c.id.startsWith("haz:")||c.id==="search"||c.id==="spring")){
    grantResearchXp(world,b,"adventure",8);
  }
  const summary = name + "：" + text;
  const route:NonNullable<NonNullable<Bot["lastMineReport"]>["route"]>=c.id==="enter"?[]:[...(b.lastMineReport?.route??[])];
  const districtMap=mineDistrict(z,depth(site));
  const fromSite=origin??site;
  const sourceMap=depth(fromSite)===depth(site)?districtMap:mineDistrict(z,depth(fromSite));
  const visited=new Set([fromSite,site]);
  const travel={
    track:mineJourney(sourceMap,fromSite,b.id,i.startedAt??time-c.minutes,time,c.id,site,i.node,prevNode),
    rooms:[...visited].map(id=>({field:field(id===site?districtMap:sourceMap,id,visited),state:id===site?beforeState:sourceState,
      nodes:id===site?beforeNodes:oreNodes(z.rooms[id]!)})),
    after:oreNodes(r),settled:roomState(z,site),
    ...sourceMap!==districtMap?{arrival:itinerary(districtMap,site,b.id,time,time)}:{}
  };
  route.push({time,day:z.day,site,name,action:c.id,detail:text,hp:b.hp,remaining:Math.floor(r.fifths/5),
    travel,
    gallery:prior?{layout:copperLayout(z.seed,z.start),before:prior,after:snapshot(),
      track:{from:startPoint,to:p.footing??startPoint,start:time-c.minutes,end:time,work:c.id==="dig"}}:undefined,
    capacity:r.capacity,zone:depth(site),before,enemy:encounters[0]?.id,won:encounters.every(x=>x.won),
    arrival:origin&&Object.keys(places).indexOf(origin)>Object.keys(places).indexOf(site)?1:-1,
    stage:site==="ford"?(z.bridge?2:z.bridgeStarted?1:0):(z.camp?2:z.campStarted?1:0)});
  if(encounters.length)p.guardLog={day:z.day,summary,rounds:encounters[0]!.roundLog!};
  p.last = summary;
  b.lastMineReport = {
    route,
    ...party,
    hazard,
    weapon:p.weapon??"长剑",
    day: z.day,
    time,
    site: "mine",
    zone: depth(site)==="blue"?"幽蓝矿渊区":depth(site)==="vent"?"海底热泉区":"浅岩铜脉区",
    floor: 0,
    floorName: name,
    passage:site==="station"||site==="fork"||site==="bend"||site==="pool"||site==="moss"||site==="wind"||site==="cart"||site==="post"||site==="blue"||site==="pump"||site==="wheel"
      ? {site,drained:!!z.depths?.blue.drained,lowered:!!z.depths?.blue.wheel}:undefined,
    leviathan:site==="chimney"&&wild&&(discovery||["watch","track","hunt"].includes(c.id))||undefined,
    thermal: site==="vent"||site==="gold"||site==="eel"||isTrench(site)
      ? {site,rush:c.id.startsWith("rush:"),cleared:site==="eel"&&c.id!=="fight"&&z.depths?.vent.defeated,
         ore:site==="gold"||site==="chimney"?Math.floor(z.rooms[site]!.fifths/5)/z.rooms[site]!.capacity:undefined}:undefined,
    lake: site==="ice"||site==="geode"||site==="falls"||site==="crab"||site==="mirror"||site==="ledge"||site==="shoal"||site==="quay"||site==="silk"||site==="bell"||site==="moth"||site==="raft"||site==="reed"||site==="shell"
      ? {site,ore:site==="ice"||site==="geode"?Math.floor(z.rooms[site]!.fifths/5)/z.rooms[site]!.capacity:undefined,
          cleared:site==="crab" && c.id!=="fight" && z.depths?.blue.defeated}:undefined,
    shallowScene: site==="camp" ? {kind:site,stage:z.camp?2:z.campStarted?1:0}
      : site==="copper"||site==="west" ? {kind:site,remaining:Math.floor(z.rooms[site]!.fifths/5),capacity:z.rooms[site]!.capacity}
      : site==="nest" ? {kind:site,cleared:z.defeated&&c.id!=="fight"} : undefined,
    ford:site==="ford"||origin==="ford"&&site==="west"&&z.bridge?{
      stage:z.bridge?2:z.bridgeStarted?1:0,
      crossing:z.bridge&&origin==="west"&&site==="ford"?"west":origin==="ford"&&site==="west"?"east":undefined,
      chalk:z.rooms.ford!.marks.map(m=>m.author+"（第"+m.day+"天）："+m.text).join(" · "),
    }:undefined,
    summary,
    victory: encounters.every(x=>x.won),
    hpBefore,
    hpAfter: b.hp,
    totalHpLost: Math.max(0, hpBefore - b.hp),
    encounters,
    gained,
    playback: [
      { kind: "enter", label: name },
      {
        kind:
          encounters.length&&c.id!=="fight" ? "combat" : c.id === "fight"
            ? "boss"
            : c.id === "exit"
              ? "exit"
              : c.id === "dig"
                ? "mine"
                : "enter",
        label: text,
        detail: note,
        hpDelta: b.hp - hpBefore,
      },
    ],
  };
  if(party?.partyMembers){
    const deltas=Object.fromEntries(party.partyMembers.map(m=>[m.botId,m.hpAfter-m.hpBefore]));
    b.lastMineReport.playback[1]!.memberHpDeltas=deltas;
    for(const m of party.partyMembers.slice(1)){
      const x=(bots??world?.bots)!.get(m.botId)!;
      const label=z.miners[m.botId]!.guardLog!.summary;
      x.lastMineReport={...b.lastMineReport,...m,hazard:undefined,summary:label,
        route:[...(x.lastMineReport?.route??[]),{...route.at(-1)!,detail:label,hp:x.hp}],
        encounters:[{...encounters[0]!,hpLost:m.totalHpLost}],
        playback:[{kind:"combat",label,memberHpDeltas:deltas,hpDelta:deltas[m.botId]}]};
    }
  }
  return { summary, note };
}

export function retreat(z:Shallow,b:Bot){
  const e=emergency(z,b.id);
  if(!e)return;
  const p=z.miners[b.id]!;
  b.hp=Math.max(1,b.hp-12);b.energy=Math.max(0,b.energy-20);
  p.last=p.homecoming="从"+places[p.at!][0]+"紧急撤离，剩余健康"+b.hp+"、体力"+b.energy+"，物品保留。";
  e.trapped=e.trapped!.filter(id=>id!==b.id);
  if(!e.trapped.length){e.left=0;e.done="救援队封住了坍塌的支道。";}
  leaveTeam(z,b.id);delete p.at;delete p.trip;
}

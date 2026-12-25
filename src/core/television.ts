import type {Action,Bot} from "../types.ts";
import type {GameWorld} from "./world.ts";
import {kitchenShows} from "../data/kitchen-shows.ts";
import {CULINARY_RECIPES,formatCulinaryIngredients} from "./culinary.ts";
import {dayOfSeason,seasonForDay,DAYS_PER_SEASON} from "./time.ts";
import {SEASON_LABEL,WEATHER_LABEL} from "./day-prefix.ts";
import {remember} from "./memory.ts";

export const channels={weather:"天气预报",farming:"田园生活",kitchen:"家常厨房",workshop:"动手工坊",outing:"出门转转",nature:"自然放映室"};
type Channel=keyof typeof channels;
export interface Episode {id:string;channel:Channel;title:string;day:number;body:string;preview?:string;icon?:string;recipe?:string;forecast?:string}
function lesson(channel:"farming"|"workshop"|"outing",day:number,id:string,title:string,preview:string,body:string,icon:string):Episode {
  return {channel,day,id,title,preview,body,icon};
}
const courses:Episode[]=[
  lesson("outing",22,"out_dream","谁把摄影师落在梦里了？","两人入梦，一人先醒","主持人醒在古坛旁，对着空地讲完了整段结束语。片尾却多出一段云海，原来摄影师还在树上。字幕：世界树二阶可在树下进入年轮之梦，四阶开放云冠。每人每天只能进一次，随时能带着收获离开。最后一人醒来，今天的梦就关了，明天再来。","root_dew"),
  lesson("outing",3,"out_lamp","第一次下矿","矿灯照哪儿","摄影师的灯一直照着天花板。主持人把镜头往下一压：「看脚下，绿锈！」带镐从浅岩岔口去赤纹铜脉。各区每五天改道，守卫一倒，那一区第二天就换路。","copper_ore"),
  lesson("outing",8,"out_lunch","矿工的午餐盒","开打之前先开饭","「你刚才说打不过，现在怎么又敢去了？」镜头推近，饭盒里只剩一粒米。井下也能吃饭。若遇塌方，先报地点再挖，每段半小时，同伴来了能接着挖。","copper_ore"),
  lesson("outing",12,"out_pair","两个人的矿灯","分头准备","昨天，河边石壁上写着「缺木头」。今天，摄影师背来一捆柴。主持人蹲在河对岸举起一块牌子：「我也带了。」两人各出三根木材，刚好把暗河木桥修好。","wood"),
  lesson("outing",2,"out_sand","今天不带鱼竿，能吃上海鲜吗？","零预算晚餐","主持人把镜头按到沙上：「看这两个孔！」第一锄下去，黏土。四十五分钟后，摄影师在捡蛤蜊，主持人在追逃出桶的海蟹。字幕：赶海记得带锄头。","clam"),
  lesson("outing",4,"out_woods","说好去砍柴，怎么带回来一篮菜","斧头开路","「我把柴放哪了？」镜头慢慢移向他坐着的木头。探林一小时，斧头劈开枯枝，底下另有收成。赶海、探林和寻矿都能攒博物学心得。等图书馆翻新了，三阶选专精，五阶选大师。春找蕨菜，夏摘浆果，秋天留心蘑菇。","wild_fern"),
  lesson("outing",6,"out_rock","不敢下矿也能挖矿吗？","沿山脊找铜","摄影师站在洞口等了整整一小时。主持人从背后拍了拍他：「我一直在外头啊。」带镐在山上寻矿，石头好找，偶尔还有铜和石英。","copper_ore"),
  lesson("outing",9,"out_rain","下雨还进林子吗？","伞下的收成","「今天的收音有点问题。」雨打在伞上，几乎听不清他说话。镜头往下一转，树桩边全是菇。雨天探林更容易找到野蘑菇。","wild_mushroom"),
  lesson("outing",13,"out_twice","同一片滩挖一天","第三趟开始数","第一趟，桶底铺满了。第二趟，摄影师也借了把锄头。第五趟，两人开始数沙粒。每人每天同一区域前两趟最容易有额外发现，隔天恢复。","clay"),
  lesson("outing",17,"out_tools","借来的工具好用吗？","铁匠铺的赌约","拿旧镐的还在喘气，借了升级镐的已经坐下喝茶了。升级能省力，二级镐起寻矿还能碰上铁矿。字幕：归还工具时请带上茶钱。","iron_ore"),
  lesson("farming",1,"seeds","第一畦菜","从播种到第一笔收成","带上应季种子，在空地开垦，再播种、浇水。次日先看看土壤，雨天露地已经湿润。成熟后收进背包，放进出货箱的收成要等次晨结账。","parsnip"),
  lesson("farming",2,"field","扩地之前算一算","扩地前估算浇水量","新开一片地和沿旧田扩垦都可以。先数每天能浇多少格，再决定买几包种子。两人一起种，分清哪一畦、各管几格，能省下不少往返。","carrot"),
  lesson("workshop",3,"machine","第一台机器","奶酪机的建造与使用","拿奶酪机为例：先在制作目录查材料和占地，建好后投入鲜奶。看机器写的完工日，到时再收奶酪。机器放在农舍占双倍槽，独立工坊更省空间。","cheese_wheel"),
  lesson("farming",5,"bait","钓竿之外","鱼饵、钓点和鱼竿","野浆果能当鱼饵。同一片水面也分浅水和深水，鱼种还受季节、天气与时间影响。常断线，不妨查查鱼竿的升级材料。","wild_berry"),
  lesson("workshop",7,"sprinkler","给水壶放个假","洒水器的制作与布置","铜矿先用熔炉炼成铜锭。查制作目录里的洒水器配方和覆盖格数，做成后还要安装到田里。清晨核对有没有漏浇的边角。","sprinkler"),
  lesson("farming",9,"animals","养鸡的第一天","围栏和饲料怎么选","鸡用低矮围栏，牛要半高围栏。先给牧草留块地。成年后，围栏里的鸡牛隔天产蛋奶，搬进正式鸡舍、牛棚就能天天收。想养大出栏，得先备好肉品台。","egg"),
  lesson("outing",18,"out_trap","昨天的鱼还在吗？","鱼笼容量和收鱼","摄影师把两天的鱼数了三遍。「怎么今天一条也没多？」芬恩指了指满满当当的笼子。鱼笼每天清晨进鱼，装满就得先收。升级能扩容，渔场管事还能多捕几条。","fish_roe"),
  lesson("workshop",11,"preserve","把夏天装进罐子","果蔬加工与风干","鲜果做果酱，蔬菜做腌菜；想留作干粮，可以把蘑菇、蕨菜和鱼送上风干架。决定加工之前，比较原料直卖和成品的差价。","berry_jam"),
  lesson("farming",14,"orchard","果园里的空隙","果树间距与收获季节","栽果树前先看成熟季节和周围空间。果子可用来做甜点、榨汁或熬成果浆，别把这周做饭的份也卖掉。","apple"),
  lesson("workshop",17,"kettle","一锅好汤的底子","用骨料或鹅脂熬高汤","红铜慢熬釜能把鸡骨料、牛骨料或鹅脂熬成高汤冻，需四天。换用蔬菜得到菜酱，鲜鱼子则做成鱼子酱。","simmered_stock_jelly"),
  lesson("farming",21,"season","换季前最后一茬","换季前如何选种","每季二十八天。播种前先比较生长天数和本季剩余天数；跨季作物先查适种季节。温室可用来安排反季种植。","wheat"),
  lesson("workshop",24,"pantry","灶台边的小瓶子","自制调料与品质","压榨油、菜酱可以补充共用调料槽。高星调料能影响成品品质。开火前查一下调料余量，别只看背包。","simmered_veggie_sauce"),
  lesson("workshop",29,"automation","当机器开始合作","自动化设施入门","工程研究关系到自动化设施。准备好工坊料仓和调度中枢，再选一条稳定的原料来源。先试一台机器，留够日常维护费，再考虑扩建。","gear_assembly"),
  lesson("workshop",32,"line","先想好最后一站","生产线连接与成品去向","先给最后一台机器选成品仓或出货箱，再把上游接到它的机器编号。原料放进原料仓，进入成品仓的货不会自动回流。先接好一条短线，第二天看报表。","flour"),
  lesson("workshop",35,"trouble","停工的早晨","排查停工原因","检查维护金、槽位和原料仓，再看下游是否忙碌。料理机还要核对食谱和共用调料。缺的是慢工序的货时，盲目加快上游只会堆库存。","bread"),
  ...kitchenShows.map(d=>{
    const r=CULINARY_RECIPES.find(x=>x.id===d.id)!;
    return {channel:"kitchen" as const,id:d.id,day:d.day,recipe:d.id,icon:d.id,title:d.name,
      preview:"用"+r.ingredients[0]!.label+"做"+d.name+"，看完学会食谱",
      body:"准备："+formatCulinaryIngredients(r)+"。"+d.tip};
  })
].sort((a,b)=>a.day-b.day);
const nature=[
  ["雪原上的脚印","狐狸竖起耳朵，在雪地里停了好一会儿。忽然，它一头扎进雪堆，只剩毛茸茸的尾巴在外面晃。"],
  ["海浪退去之后","潮水在岩石间留下一面面小镜子。寄居蟹拖着螺壳，逐个拜访这些临时的池塘。"],
  ["雾中的松林","细小的水珠顺着松针滴下来。枝头一抖，一只红松鼠抱着松果蹿上了树梢。"],
  ["芦苇荡的黄昏","一群小鸭钻出芦苇，水面上荡开一长串金色的圆圈。最后一只终于赶上了队伍。"],
];
export function availableShows(day:number, initial: Parameters<typeof seasonForDay>[1]="spring", lighthouseDay?:number) {
  const shows=courses.filter(e=>e.id!=="out_trap").map(e=>{
    const season = e.recipe && kitchenShows.find(d=>d.id===e.recipe)?.season;
    if (!season) return e;
    for (let offset=0; offset<4; offset++) {
      const premiere = offset*DAYS_PER_SEASON+dayOfSeason(e.day);
      if (seasonForDay(premiere,initial)===season) return {...e,day:premiere};
    }
    return e;
  });
  if(lighthouseDay!==undefined && day>lighthouseDay){
    let premiere=lighthouseDay+1;
    while(shows.some(e=>e.day===premiere))premiere++;
    shows.push({...courses.find(e=>e.id==="out_trap")!,day:premiere});
  }
  return shows.filter(e=>e.day<=day).sort((a,b)=>a.day-b.day);
}
export const showsFor = (w:GameWorld)=>availableShows(w.day,w.townProfile?.initialSeason,w.townProjects?.projects.rebuild_lighthouse?.completedDay);
export function schedule(w:GameWorld,b:Bot){
  const open=showsFor(w);
  return (Object.keys(channels) as Channel[]).map(channel=>{
    const series=open.filter(e=>e.channel===channel);
    const fresh=series.find(e=>e.day===w.day);
    const e=fresh??series[(w.day-1)%series.length];
    return {channel,name:channels[channel],title:channel==="weather"?"今天和明天":channel==="nature"?nature[(w.day-1)%nature.length]![0]:e?.title??"尚未开播",
      preview:channel==="weather"?"今天和明天的天气，1分钟":channel==="nature"?"自选时长放松，每6分钟回1体力":e?.preview,
      episode:e?.id,premiere:!!fresh,seen:e?b.knowledge.has("tv:"+e.id):undefined};
  });
}
export function episode(w:GameWorld,b:Bot,args:Record<string,unknown>):Episode|undefined{
  if(args.action==="replay")return showsFor(w).find(e=>e.id===args.episode||e.title===args.episode);
  const ch=args.channel;
  if(ch==="weather"){
    const next=w.forecast(),season=seasonForDay(w.day+1,w.townProfile?.initialSeason);
    const tip=next.type==="rain"?"露天耕地明晨会被雨水浇透，温室另算。":"";
    return {channel:ch,id:"weather",forecast:next.type,title:"明日天气",day:w.day,body:
      "今天"+WEATHER_LABEL[w.weather.type]+"，"+w.weather.temp+"℃。明天是"+SEASON_LABEL[season]+"季第"+dayOfSeason(w.day+1)+"天，"+WEATHER_LABEL[next.type]+"，"+next.temp+"℃。"+tip+
      (dayOfSeason(w.day)===DAYS_PER_SEASON?"明天换季，请留意露天作物。":"")};
  }
  if(ch==="nature"){
    const [title,body]=nature[(w.day-1)%nature.length]!;
    return {channel:ch,id:"nature",title,body,day:w.day};
  }
  const id=schedule(w,b).find(s=>s.channel===ch)?.episode;
  return showsFor(w).find(e=>e.id===id);
}
// Room scenery survives a prior passing notice. Only the daily bulletin is one-shot.
export function liveTV(w:GameWorld,b:Bot){
  const viewers=w.queue.flatMap(e=>e.type==="action_done"&&e.bot!==b.id&&playing(e.action,w.time)
    ? [{name:w.bots.get(e.bot)!.name,action:e.action}]:[]);
  if(!viewers.length)return;
  const show=playing(viewers[0]!.action)!;
  const until=Math.max(...viewers.map(v=>Number(v.action.args!.tvUntil)));
  const names=viewers.map(v=>v.name).join("、");
  return {show,until,names,hint:names+"正在看《"+show.title+"》，还剩"+(until-w.time)+"分钟。"+
    (viewers.length>=3?"沙发已满。":"可用 watch_tv(action=join) 一起看。")};
}
export function roomTelevision(w:GameWorld,b:Bot){
  const first=b.lastTvNoticeDay!==w.day;
  const guide=schedule(w,b).filter(s=>s.preview).map(s=>
    s.name+"("+s.channel+")"+(first&&s.premiere&&!s.seen?"今天首播":"")+"《"+s.title+"》："+s.preview);
  const unseen=first?showsFor(w).filter(e=>!b.knowledge.has("tv:"+e.id)).length:0;
  return "【客厅】"+(liveTV(w,b)?.hint??"")+"沙发朝着电视。教程10分钟，可用 eat 加 channel 边吃边看。"+guide.join("；")+
    "。"+(unseen?unseen+"期未看，":"")+"watch_tv(action=list) 查节目与回放。";
}
export function tvNotice(w:GameWorld,b:Bot){
  const unseen=showsFor(w).filter(e=>!b.knowledge.has("tv:"+e.id));
  if(!unseen.length)return "";
  const fresh=unseen.filter(e=>e.day===w.day).map(e=>"《"+e.title+"》："+e.preview).join("、");
  return "农舍电视 · "+(fresh?"今天首播 "+fresh+"；":"")+unseen.length+"期教程未看，可随时回放。watch_tv(action=list) 查节目。";
}
export function recallTV(b:Bot){
  return courses.filter(e=>b.knowledge.has("tv:"+e.id)).map(({title,body,channel})=>({title,body,channel}));
}
export function playing(a?:Action,at?:number){
  const e=a?.args?.broadcast as Episode|undefined;
  if(!a||!e||a.interrupted||at!==undefined&&(at<a.startedAt||at>=Math.min(a.until,Number(a.args?.tvUntil))))return;
  return e;
}
export function advanceTV(b:Bot,from:number,to:number){
  const a=b.currentAction;
  if(a?.args?.tvJoin&&playing(a,from)&&to>=Number(a.args.tvStart)+1)learnTV(b,playing(a)!);
  if(!a||playing(a)?.channel!=="nature")return;
  const start=Number(a.args?.tvStart),end=Math.min(a.until,Number(a.args?.tvUntil));
  const ticks=(t:number)=>Math.floor((Math.min(t,end)-start)/6);
  if(end>from)b.energy=Math.min(100,b.energy+ticks(to)-ticks(from));
}
function learnTV(b:Bot,e:Episode){
  if(e.channel!=="weather"&&e.channel!=="nature")b.knowledge.add("tv:"+e.id);
  if(e.recipe&&!(b.learnedRecipes??=[]).includes(e.recipe))b.learnedRecipes.push(e.recipe);
}
export function finishTV(w:GameWorld,b:Bot,a:Action){
  const e=playing(a);
  if(!e||w.time!==a.args?.tvUntil)return;
  learnTV(b,e);
  const text=(a.args?.tvJoin?"和"+a.args.tvJoin+"一起看了《":"看完《")+e.title+"》："+e.body+(e.recipe?" 已学会这道料理。":"");
  remember(b,w.time,text,e.channel==="nature"?3:7);
  w.log("action",text,b.name);
  // Knowledge is additive. Drafts replay on live state; first calls compare prompts.
}

import { catalogItem } from "../data/items.ts";
import type { Action, Bot, Item, TownProjectProgress, TownProjectsState } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { remember } from "./memory.ts";
import { enqueueMail } from "./mailbox.ts";

export const springHint="森林世界树旁的万愿之泉：每个愿望自愿一次交齐个人金币与材料，只改变景观，没有报酬、能力加成或期限。";
export function springOpen(world:Pick<GameWorld,"day"|"townProjects">){
  return (world.townProjects.worldTree?.stage??0)>=7 && world.day>=(world.townProjects.springDay??0);
}
const wishes:Record<string,{wish:string;sender:string;body:string}>={
  breakwater:{wish:"要是起风的时候，爸爸也能早点回来就好了。",sender:"守堤人",body:"先前那孩子总在堤头等船。昨晚风大，我拎着灯去找他，倒教他爸喊住了。爷俩已经吃过晚饭，出来散步呢。谢谢你们修了这道堤。"},
  hospital:{wish:"希望下次有人在半夜生病的时候，不必再坐几个小时的车。",sender:"温蒂",body:"昨晚一位病人的老伴问我，能不能借两把椅子拼起来睡一晚。我带她去了新楼的陪护室。她在门口站了好一会儿，问我，这也是给她住的吗？我想，这件事应该告诉你们。"},
  museum:{wish:"我想看看，海底和天上的东西放在一起是什么样子。",sender:"博物馆讲解员",body:"一个孩子把海螺和云冠的羽毛画在同一张纸上。我问他画的是什么，他说，是一只还没学会飞的船。谢谢你们给了他这一整条长廊。"},
  aqueduct:{wish:"今年夏天，山那边的田地还会干裂吗？",sender:"渠尾的农人",body:"水到了。家父扛着锄头沿渠走了一里地，又折回来把门口那两只接雨的大缸洗干净了。他说今年可以拿来腌菜了。"},
  academy:{wish:"爷爷说天上有一颗星星是我的。可我怎么也找不到它。",sender:"天文台值夜人",body:"昨夜有个小姑娘领着爷爷来看星星。她找了很久，最后挑了一对挨得很近的。说是一颗给自己，一颗给爷爷。谢谢你们，观星席的高度正好。"},
  skywalk:{wish:"明明隔着山谷就能看见她家的炊烟，走过去却要花上两天。",sender:"回廊另一头的邻居",body:"以前去看姐姐，得带两天的干粮。今早我端着锅走过回廊，她揭开盖子的时候，粥还烫嘴呢。谢谢你们。"}
};

type Design = {id:string; name:string; cost:number; story:string; materials:Record<string,number>; art:boolean};
function design(id:string,name:string,cost:number,story:string,materials:Record<string,number>,art=false):Design {
  return {id,name,cost,story,materials,art};
}
export const designs = [
  design("breakwater","归帆防波堤",500000,"外港有了避风的水面，守夜人会在堤头为晚归的船点灯。",{stone:300,iron_bar:50,deep_sea_ore:40,world_tree_resin:20}),
  design("hospital","长明医院",800000,"夜诊楼留着一扇亮窗，陪护的家人也有了过夜的地方。",{wood:200,down_cloth:20,root_dew:60,lumen_ore:25}),
  design("museum","潮汐自然博物馆",1200000,"从海床到云冠的标本排成一条长廊，孩子们可以在这里上自然课。",{crystal_shard:50,deep_sea_ore:50,lumen_feather:30}),
  design("aqueduct","千拱引水渠",1800000,"山泉跨过山谷，流向旱季也要用水的远郊村落。",{stone:500,pressure_valve:15,obsidian_ore:100,world_tree_resin:60}),
  design("academy","北辰天文台",3000000,"圆顶下设有公共观星席，镇上的学徒也能参与编写星历。",{gear_assembly:25,gold_bar:60,lumen_ore:100,lumen_feather:50}),
  design("skywalk","云海通天回廊",5000000,"悬空栈桥连起群峰，昔日隔谷相望的村庄终于有了探亲的路。",{iron_bar:150,obsidian_ore:150,lumen_ore:150,lumen_feather:90}),
  design("album","四季纪念册",100000,"树脂封住了四季的叶脉。",{wool_cloth:5,world_tree_resin:10},true),
  design("vial","深海琉璃瓶",160000,"摇一摇，瓶底会浮起一线潮光。",{deep_sea_ore:20,root_dew:15},true),
  design("dragon","海龙雕塑",240000,"黑曜石刻成的长尾没入银浪。",{obsidian_core:8,obsidian_ore:25,lumen_feather:6},true),
  design("globe","云冠水晶球",320000,"一小片浮岛悬在晶体中央。",{crystal_shard:20,lumen_ore:20},true),
  design("music","星夜八音盒",400000,"黄铜齿轮托起一轮弯月。",{gear_assembly:8,lumen_feather:20},true),
  design("portrait","同行者群像",560000,"画框里留着大家初到山谷时的样子。",{down_cloth:8,gold_bar:20,world_tree_resin:30},true),
  design("valley","山谷模型",880000,"掀开屋顶，里面还有一座更小的山谷。",{wood:99,deep_sea_ore:30,lumen_ore:40,lumen_feather:20},true),
];
export type HeritageRecord = TownProjectProgress & {
  names:Record<string,string>; dedication?:{from:string; to:string; recipient:string; text:string};
};
export function heritageList(state:TownProjectsState,art:boolean) {
  return designs.filter(d=>d.art===art).map(d=>{
    const record=state.heritage?.[d.id];
    return {wish:wishes[d.id]?.wish,id:d.id,art:d.art,name:d.name,story:d.story,cost:d.cost,paid:record?.goldContributed??0,
      day:record?.completedDay,dedication:record?.dedication,
      contributors:Object.entries(record?.names??{}).map(([id,name])=>({name,gold:record?.goldBy?.[id]??0,
        items:Object.entries(record?.contributedBy?.[id]??{}).map(([key,n])=>catalogItem(key)!.name+"×"+n)})),
      materials:Object.entries(d.materials).map(([id,need])=>({name:catalogItem(id)!.name,need,have:record?.contributed[id]??0}))};
  });
}
export type HeritageOrder={kind:"heritage"; design:string; gold?:number; recipient?:string; text?:string; settled?:boolean};
export function quoteHeritage(world:GameWorld,bot:Bot,order:HeritageOrder) {
  const d=designs.find(d=>d.id===order.design);
  if(!d)return "未找到委托";
  if(d.art ? !world.farmUpgrades.includes("house_upgrade") : !springOpen(world))
    return d.art?"升级农舍后才有典藏柜":"世界树七阶次日，万愿之泉才会出现";
  const prev=world.townProjects.heritage?.[d.id];
  if(prev?.completedDay!==undefined)return "已经落成，不会重复扣款";
  const recipient=world.bots.get(order.recipient??bot.id);
  if(!recipient)return "找不到受赠居民";
  if((order.text?.length??0)>80)return "题词最多80字";
  const due=d.cost-(prev?.goldContributed??0);
  if(order.gold!==undefined&&order.gold!==due)return "须一次付清 "+due+" G，不支持分批出资";
  const gold=due;
  if(bot.wallet<gold)return "个人金币不足";
  const takes:{stack:Item;count:number}[]=[];
  for(const [id,n] of Object.entries(d.materials)){
    let left=n-(prev?.contributed[id]??0);
    for(const stack of [...bot.bag,...(world.farm.chest??[])]){
      if(!left)break;
      if(stack.id!==id||stack.kind!==catalogItem(id)!.kind)continue;
      const count=Math.min(stack.count,left);
      if(count>0){takes.push({stack,count});left-=count;}
    }
    if(left)return "尚缺"+catalogItem(id)!.name+"×"+left+"，未扣款或取材";
  }
  if(!gold&&!takes.length)return "没有可交材料，也没有待付工程款入账，请指定 gold 或备好物资";
  return {d,recipient,gold,takes};
}
export function finishHeritage(world:GameWorld,bot:Bot,action:Action){
  const order=action.interaction;
  if(order?.kind!=="heritage")return false;
  if(order.settled)return true;
  order.settled=true;
  if(action.interrupted)return true;
  const bill=quoteHeritage(world,bot,order);
  if(typeof bill==="string")action.desc="未交付："+bill;
  else{
    const {d,recipient,gold,takes}=bill;
    const records=world.townProjects.heritage??={};
    const r:HeritageRecord=records[d.id]??={names:{},contributed:{}};
    r.names[bot.id]=bot.name;
    bot.wallet-=gold;
    r.goldContributed=(r.goldContributed??0)+gold;
    const money=r.goldBy??={};
    money[bot.id]=(money[bot.id]??0)+gold;
    const items=(r.contributedBy??={})[bot.id]??={};
    for(const {stack,count} of takes){
      stack.count-=count;
      items[stack.id]=(items[stack.id]??0)+count;
      r.contributed[stack.id]=(r.contributed[stack.id]??0)+count;
    }
    bot.bag=bot.bag.filter(i=>i.count>0);
    if(world.farm.chest)world.farm.chest=world.farm.chest.filter(i=>i.count>0);
    const done=r.goldContributed===d.cost&&Object.entries(d.materials).every(([id,n])=>r.contributed[id]===n);
    if(done)r.completedDay=world.day;
    action.desc="万愿之泉 · "+d.name+" · "+gold+" G，"+(done?"金叶开花了。"+d.story:"一圈水纹托起了金叶。");
    if(done&&!d.art){
      const letter=wishes[d.id]!;
      enqueueMail(world,{day:world.day+1,fromId:d.id==="hospital"?"npc_18":"spring_"+d.id,
        fromName:letter.sender,subject:d.name+" · 给泉边的朋友",body:letter.body});
    }
    if(d.art){
      r.dedication={from:bot.name,to:recipient.name,recipient:recipient.id,text:order.text??""};
      action.desc=bot.name+"为"+recipient.name+"委托的「"+d.name+"」已入柜。"+r.dedication.text;
      if(bot!==recipient)remember(recipient,world.time,action.desc,7);
    }
  }
  world.log("narration",action.desc,bot.name);
  remember(bot,world.time,action.desc,5);
  return true;
}

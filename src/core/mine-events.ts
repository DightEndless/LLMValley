import type { Bot } from "../types.ts";
import {toolLevel} from "./tool-levels.ts";
import type { Shallow, Site } from "./shallow.ts";
import { stories } from "./mine-stories.ts";

const lists = {
  rock:["饭盒","矿车","路标","支架","涌水","塌方"],
  blue:["共鸣","倒影","漂箱","迁徙","薄冰","涨水"],
  vent:["沉积","暖泉","黑烟","灼汽","倒灌","震动"],
} as const;
type Region=keyof typeof lists;
type Kind=typeof lists[Region][number];
export type Incident={
  kind:Kind; day:number; roll:number; done?:string; until?:number;
  trapped?:string[]; hands?:string[]; left?:number; cleared?:number;
  worker?:string;
};
function roll(seed:number,key:string){
  let x=seed;
  for(const c of key)x=Math.imul(x^c.charCodeAt(0),16777619);
  x=Math.imul(x^(x>>>16),0x45d9f3b);
  return (x^(x>>>16))>>>0;
}
const natural=new Set<Kind>(["涨水","迁徙","暖泉","灼汽","倒灌","震动","涌水"]);
export function visit(z:Shallow,b:Bot,site:Site,region:Region,time:number,origin:Site,names:Record<Site,readonly string[]>){
  const p=z.miners[b.id]!,r=z.rooms[site]!;
  if(["station","blue","vent","nest","crab","eel"].includes(site))return "";
  const old=r.event;
  if(old?.cleared){
    const key="trace:"+site+":"+old.cleared;
    if(p.seen.includes(key))return "";
    p.seen.push(key);
    const names=(old.hands??[]).filter(id=>id!==b.id).map(id=>z.miners[id]?.name??id);
    return old.hands?.includes(b.id)
      ?"第"+old.cleared+"天你"+(names.length?"和"+names.join("、"):"独自")+"挖开的通道还在。今天看起来倒比记忆里宽敞些。"
      :"碎石堆已经被人挖开了，石壁上还留着几道很深的镐痕。";
  }
  if(old&&(!old.done||!natural.has(old.kind)||old.day===z.day))return "";
  const start=region==="rock"?z.start:z.depths![region].start??z.start;
  const n=roll(z.seed,site+":"+start);
  const kind=lists[region][(n>>>8)%6]!;
  const key="story:"+site+":"+z.day;
  if(p.seen.includes(key))return "";
  p.seen.push(key);
  if(n%100<27&&(!old||natural.has(kind))){
    const e:Incident={kind,day:z.day,roll:roll(n,String(z.day))%100};
    r.event=e;
    const hint=r.links.find(k=>!p.seen.includes(k))??r.links[0];
    switch(kind){
      case "路标":case "倒影":
        return e.done=(kind==="路标"?"旧箭头":"水中倒影")+"指向"+(hint?names[hint][0]:"来路")+"，可沿现有路线查看。";
      case "暖泉":
        b.energy=Math.min(100,b.energy+8);b.hp=Math.min(100,b.hp+4);
        return e.done="泉水暖了手脚，恢复至多8体力、4健康。";
      case "灼汽":{
        const loss=Math.min(b.hp-1,p.accessory==="岩甲胸针"?2:6);
        b.hp-=loss;if(p.trip)p.trip.lost+=loss;
        return e.done="白汽从石缝里喷出，灼伤损失"+loss+"健康。";
      }
      case "倒灌":
        if(origin&&r.links.includes(origin)){p.at=origin;delete p.trail;}
        b.energy=Math.max(0,b.energy-5);
        return e.done="潮水倒灌，损失至多5体力"+(p.at===origin?"，退回上一处安全地点。":"。");
      case "涨水":
        e.until=time+30;
        return "水漫过石阶，前路封闭30分钟，可返程或等水退。";
      case "震动":return e.done=stories.vent[e.roll%3]!;
      case "饭盒":case "沉积":return kind==="饭盒"?"密封饭盒里有块面包。":"新鲜沉积里露出了一小块金矿。";
      default:return "遇到"+kind+"。查看现场选项，可以先留言再走。";
    }
  }
  if(n%100>=54)return "";
  const pool=stories[region];
  const read=p.readings??=[];
  const offset=roll(n,b.id+":"+z.day)%pool.length;
  for(let i=0;i<pool.length;i++){
    const j=(offset+i)%pool.length,k=region+j;
    if(!read.includes(k)){read.push(k);return pool[j]!;}
  }
  return "";
}

type Offer=(id:string,label:string,minutes:number,cost:number)=>void;
export function eventOptions(e:Incident,b:Bot,offer:Offer){
  if(e.done)return;
  if(e.left){
    offer("ev:dig","清理一段塌方，余"+e.left+"段；可同时用 talk 求援，每人每段30分钟",30,4);
    if(b.bag.some(x=>x.id==="rock_breaker_pack"&&x.count>0))offer("ev:pack","消耗一个破岩包打通通道",10,0);
    return;
  }
  switch(e.kind){
    case "饭盒":case "沉积":offer("ev:take","取走"+e.kind,5,0);break;
    case "矿车":
      offer("ev:small","捡散落铜矿，余矿随车滑落",10,3);
      offer("ev:risk","清空整车，有落石受伤风险",40,15);
      if(e.worker!==b.id)offer("ev:pair",e.worker?"接手另一侧，取出整车铜矿":"先清理半边，需另一人再接手25分钟",25,8);
      break;
    case "支架":case "薄冰":case "塌方":
      offer("ev:safe","加固"+e.kind+"附近的矿道，安全取矿",35,9);
      offer("ev:risk",e.kind+"危险区抢采，可能受伤"+(e.kind==="塌方"?"并受困，自救90分钟，可求援":""),10,4);
      break;
    case "黑烟":case "涌水":
      offer("ev:safe","等"+e.kind+"平息再取矿",45,4);
      offer("ev:risk","趁"+e.kind+"抢采更多，可能受伤",15,9);
      break;
    case "漂箱":offer("ev:safe","捞取漂流的补给箱",20,5);break;
    case "迁徙":offer("ev:watch","停下观察水母迁徙，寻找月光水母线索",15,0);break;
    case "共鸣":offer("ev:safe","借矿灯追踪晶体共鸣，采集晶片",15,4);break;
  }
}
export function emergency(z:Shallow,id:string){
  const at=z.miners[id]?.at;
  if(!at)return;
  const e=z.rooms[at]?.event;
  if(e?.left&&e.trapped?.includes(id))return e;
}
export function rescueHints(z:Shallow,b:Bot,origin:Site,names:Record<Site,readonly string[]>){
  if(!Object.values(z.rooms).some(r=>r.event?.left))return;
  const p=z.miners[b.id];
  const queue:Site[]=[origin],first=new Map<Site,Site>([[origin,origin]]);
  const hints:string[]=[];
  for(const at of queue){
    const room=z.rooms[at]!;
    const e=room.event;
    if(e?.left)hints.push((e.trapped??[]).map(id=>z.miners[id]?.name??id).join("、")+"困在"+names[at][0]+"，"+(at===origin?"可合挖":"向"+names[first.get(at)!][0]+"走")+"，余"+e.left+"段");
    for(const next of room.links)if(!first.has(next)){
      if(at==="station"&&(next==="blue"||next==="vent")&&
        (toolLevel(b,"pickaxe")<3||!(next==="blue"?p?.cleared:p?.blueCleared)))continue;
      first.set(next,at===origin?next:first.get(at)!);queue.push(next);
    }
  }
  return hints.length?hints:undefined;
}

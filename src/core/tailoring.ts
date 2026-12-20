import {randomUUID} from "node:crypto";
import type {Bot} from "../types.ts";
import type {GameWorld} from "./world.ts";
import {isShopOpen} from "./calendar.ts";
import {takeCulinaryIngredients} from "./culinary.ts";
import {enqueueMail} from "./mailbox.ts";
import {slots, patterns, type Garment, type CustomSlot} from "../../client/modules/character/pattern.ts";

export interface Order {
  id:string; day:number; recipient:string; slot:CustomSlot; idea:string;
  state:"赴约"|"排队"|"缝制"|"搭建"|"待审"|"暂停"|"寄出"|"已领"|"取消";
  fit:Bot["appearance"]; version:number; ready:number;
  reviews?:number; piece?:Garment; note?:string; reason?:string;
}

// Permission is session-local. Never accept spending authority from an imported save.
export const proofs=new WeakMap<Order,string>();
export const quality=new WeakMap<GameWorld,Map<string,number>>();
export const permissions = new WeakMap<GameWorld,Map<string,string>>();
export function orders(world:GameWorld) {
  return [...world.bots.values()].flatMap(bot => (bot.tailoring ?? []).map(order=>({bot,order})));
}
export function quote(slot:CustomSlot){
  return slot==="layer" ? {cloth:2,gold:80,hours:3} : slot==="hair" ? {cloth:2,gold:80,hours:2} : {cloth:1,gold:30,hours:1};
}
function materials(bot:Bot,slot:CustomSlot){
  const {cloth,gold}=quote(slot);
  const taken=takeCulinaryIngredients(bot.bag,[{kind:"anyOf",ids:["wool_cloth","down_cloth"],count:cloth,label:"织物"}]);
  if(!taken.ok || bot.wallet<gold) throw Error("需织物×"+cloth+"、"+gold+" G，备齐后再来吧。");
  return taken.nextBag;
}
export function finishAt(start:number,minutes:number){
  let t=start;
  while(minutes>0){
    const day=Math.floor(t/1440), open=day*1440+540, close=open+540;
    if(!isShopOpen("shop_flower",day+1)||t>=close){t=(day+1)*1440;continue}
    t=Math.max(t,open);
    const used=Math.min(minutes,close-t); t+=used; minutes-=used;
  }
  return t;
}
export function status(bot:Bot){
  return (bot.tailoring??[]).slice(-8).map(o=>({id:o.id,recipient:o.recipient,state:o.state,
    idea:o.idea,version:o.version,name:o.piece?.name,reason:o.reason,price:quote(o.slot),ready:o.ready}));
}
export function placeOrder(world:GameWorld,bot:Bot,slot:string,idea:string,to:string,arrival:number){
  if(!permissions.get(world)?.has(bot.id)) throw Error("尚未获准自主委托，请人类在裁缝铺授权。");
  if(!Object.hasOwn(slots,slot)||!idea.trim()||idea.length>500) throw Error("请填写部位和 1–500 字设计想法");
  const target=to ? world.bots.get(to)??[...world.bots.values()].find(b=>b.name===to) : bot;
  if(!target) throw Error("找不到收件居民");
  if(target.appearance.body!=="human")throw Error("请为人形居民量衣");
  if(arrival%1440<540 || arrival%1440>=1080 || !isShopOpen("shop_flower",Math.floor(arrival/1440)+1)) throw Error("语花量衣时间 09:00–18:00，休店日除外");
  const today=orders(world).filter(x=>x.order.day===world.day);
  if(today.length>=3||today.some(x=>x.bot===bot)) throw Error("今天已满单（全镇三单，每人一单）");
  if(bot.tailoring?.some(o=>!["已领","取消","寄出"].includes(o.state))) throw Error("请先处理上次委托");
  const part=slot as CustomSlot;
  materials(bot,part);
  const order:Order={id:randomUUID().slice(0,12),day:world.day,recipient:target.id,slot:part,idea,
    fit:structuredClone(target.appearance),state:"赴约",version:1,ready:0};
  (bot.tailoring??=[]).push(order);
  return order;
}
export function arriveAtTailor(world:GameWorld,bot:Bot,id:unknown,interrupted=false){
  const o=bot.tailoring?.find(o=>o.id===id && o.state==="赴约");
  if(!o)return;
  if(interrupted){o.state="取消";return}
  o.state="排队";
  const freeAt=orders(world).reduce((t,x)=>x.order.state==="取消"?t:Math.max(t,x.order.ready),world.time);
  o.ready=finishAt(freeAt,quote(o.slot).hours*60);
}
export function decide(world:GameWorld,bot:Bot,id:string,action:string,text:string){
  const o=bot.tailoring?.find(o=>o.id===id);
  if(!o || ["寄出","已领","取消"].includes(o.state)) throw Error("没有这份未结委托");
  if(action==="cancel"){o.state="取消";return "已撤单，已发出的模型请求仍可能计费"}
  if(!["待审","暂停"].includes(o.state)) throw Error("还没到审稿时间");
  const target=world.bots.get(o.recipient);
  if(!target)throw Error("收件人已离镇");
  if(action==="revise"){
    if(!permissions.get(world)?.has(bot.id)) throw Error("请先重新授权");
    if(!text.trim()||text.length>500) throw Error("请填写修改要求或重试原因");
    proofs.delete(o);o.note=text;o.version++;o.ready=finishAt(world.time,60);o.state="排队";delete o.reason;
    o.fit=structuredClone(target.appearance);
    return "已安排返修，另计一次调用";
  }
  if(action!=="approve"||!o.piece) throw Error("没有合格试样，可 revise 或 cancel");
  if(world.time<o.ready)throw Error("请等营业工时结束再确认");
  const {gold}=quote(o.slot);
  patterns({...patterns((target.appearance.outfit as Record<string,unknown>)?.customParts),[o.slot]:o.piece});
  bot.bag=materials(bot,o.slot);
  bot.wallet-=gold;
  o.state="寄出";
  enqueueMail(world,{day:world.day,recipient:target.id,fromId:bot.id,fromName:"克莱儿 · 语花",designId:o.id,
    subject:"给"+target.name+"的「"+o.piece.name+"」",
    body:bot.name+"委托我做了这件"+slots[o.slot]+"。"+o.idea+"。领取后可用 wardrobe 的 designId="+o.id+" 试穿或保存。"});
  return "已结算，成衣寄往"+target.name+"的邮箱";
}

import { randomUUID } from "node:crypto";
import type { Bot } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { takeCulinaryIngredients } from "./culinary.ts";
import { captureImmediateResources } from "./resource-timeline.ts";
import { offering, parseReflection } from "../../client/modules/character/reflection.ts";

const previews = new WeakMap<Bot,{token:string; baseline:string}>();

export function visitReflection(world:GameWorld, data:Record<string,unknown>){
  if(!world.townProjects?.worldTree?.planted)throw Error("请先在古坛种下世界树");
  const bot=world.bots.get(String(data.botId));
  if(!bot || bot.appearance.body!=="human")throw Error("请先选择人形居民");
  const baseline=JSON.stringify(bot.appearance);
  if(data.action==="open"){
    const token=randomUUID();
    previews.set(bot,{token,baseline});
    return {token,appearance:bot.appearance,bag:bot.bag.map(({id,count})=>({id,count}))};
  }
  const preview=previews.get(bot);
  if(data.action!=="confirm" || !preview || data.token!==preview.token || preview.baseline!==baseline)
    throw Error("水中倒影已改变，请重新打开照影花");
  const before=parseReflection(bot.appearance.reflection??{});
  const after=parseReflection(data.reflection);
  const price=offering(before,after);
  const taken=takeCulinaryIngredients(bot.bag,price.map(p=>({...p,kind:"item" as const})));
  if(!taken.ok)throw Error("随身材料不足："+taken.missing.join("、"));
  const record=captureImmediateResources(world,bot);
  world.discardPrefetch(bot.id);
  bot.bag=taken.nextBag;
  if(Object.keys(after).length)bot.appearance={...bot.appearance,reflection:after};
  else delete bot.appearance.reflection;
  record();
  previews.delete(bot);
  world.log("narration","照影花轻轻合拢，又在溪面上绽开。",bot.name);
  return {appearance:bot.appearance};
}

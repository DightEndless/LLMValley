import type {Bot, ResearchProgress} from "../types.ts";
import {ensureBotResearch} from "../core/research.ts";
import {catalogItem} from "../data/items.ts";
import {itemSellPrice} from "../core/inventory.ts";

export const profiles = ["零阶","讨伐","探险","破敌","乘胜","求生","跋涉","混编"] as const;
export type Profile = typeof profiles[number];
export function pin(bot:Bot, profile:Profile, index=0) {
  const name=profile==="混编" ? profiles[3+index%4]! : profile;
  const level=name==="零阶"?0:name==="讨伐"||name==="探险"?3:5;
  const mastery={破敌:"breaker",乘胜:"pursue",求生:"survive",跋涉:"trek"} as Record<string,string>;
  const progress:ResearchProgress={level,xp:level===5?2000:level===3?650:0};
  if(level)progress.spec=["讨伐","破敌","乘胜"].includes(name)?"slayer":"explorer";
  if(level===5)progress.mastery=mastery[name]!;
  const research=ensureBotResearch(bot);
  research.adventure=progress;
  research.mining={level:0,xp:0};
}

export function proceeds(bag:Bot["bag"]){
  let sale=0,locked=0;
  for(const item of bag){
    if(item.nonSellable||catalogItem(item.id)?.nonSellable)locked+=item.count;
    else sale+=itemSellPrice(item)*item.count;
  }
  return {sale,locked};
}

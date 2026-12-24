import {resourceItem} from "../data/items.ts";
import type {Season} from "../types.ts";

export const routes = {
  beach:{name:"赶海", tool:"hoe", minutes:45, energy:8, spots:[[16,17],[23,18],[42,18],[49,16]]},
  forest:{name:"探林", tool:"axe", minutes:60, energy:9, spots:[[14,22],[23,22],[33,15],[42,34]]},
  mountain:{name:"山野寻矿", tool:"pickaxe", minutes:60, energy:12, spots:[[13,27],[18,26],[26,13],[35,15]]}
} as const;
export type Area=keyof typeof routes;
export function outingCost(area:Area,level:number){
  const route=routes[area];
  return {
    minutes:Math.round(route.minutes*[1,1,.95,.9,.9,.85,.75][level-1]!),
    energy:Math.round(route.energy*[1,.85,.85,.8,.65,.65,.55][level-1]!),
    bonus:[0,.05,.15,.2,.25,.4,.5][level-1]!
  };
}
export function searchArea(area:Area,level:number,prior:number,season:Season,rain:boolean,random=Math.random,rare=false){
  const rate=prior<2?1:prior<4?.75:.5;
  const counts=new Map<string,number>();
  const add=(id:string,n=1)=>counts.set(id,(counts.get(id)??0)+n);
  const pair=()=>1+Math.floor(random()*2);
  const chance=(p:number)=>random()<p*rate;
  if(area==="beach"){
    add("clam",pair());
    const roll=random(), crab=(season==="autumn"?.18:.1)*(rare?1.5:1);
    if(roll<crab*rate)add("sea_crab");
    else if(roll<(crab+.2)*rate)add("clam",pair());
    if(chance(.25))add("clay",pair());
    if(chance(.2))add("bait_worm",1+pair());
  }else if(area==="forest"){
    add("wood",season==="winter"?4+Math.floor(random()*3):1+pair());
    const winter=season==="winter"?.5:1;
    if(chance((rare?1.4:1)*((season==="autumn"?.7:.4)+(rain?.2:0))*winter))add("wild_mushroom",pair());
    if(chance((season==="summer"?.75:.45)*winter))add("wild_berry",pair());
    if(chance((season==="spring"?.7:.4)*winter))add("wild_fern",pair());
    if(counts.size===1)add(season==="spring"?"wild_fern":season==="summer"?"wild_berry":"wild_mushroom");
  }else{
    add("stone",4+Math.floor(random()*3));
    if(chance(.35))add("clay",pair());
    if(chance(.55))add("copper_ore",pair());
    if(chance(rare?.18:.12))add("quartz");
    if(level>=2&&chance(rare?.12:.08))add("iron_ore");
  }
  if(chance(outingCost(area,level).bonus))add({beach:"clam",forest:"wood",mountain:"stone"}[area]);
  return [...counts].map(([id,n])=>resourceItem(id,n).item);
}

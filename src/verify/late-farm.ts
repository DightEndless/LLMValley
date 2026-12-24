import assert from "node:assert/strict";
import {makeWorld} from "../data/init-world.ts";
import {ensureBotResearch} from "../core/research.ts";
import {ensureTownProjects,tickFishTrapsAtDawn,trapUpgradeCost,trapForecast} from "../core/town-projects.ts";
import {proceeds} from "./t5-profile.ts";
import {cropById} from "../data/game-data.ts";
import {catalogItem,itemStack} from "../data/items.ts";
import {resolveMachineJob} from "../core/crafting.ts";
import {itemSellPrice} from "../core/inventory.ts";
import {TIME_COST} from "../agent/tools.ts";
const w=makeWorld({botPersona:{name:"甲",background:"",likes:[],dislikes:[],traits:[],speechStyle:"简短"}});
ensureBotResearch(w.bots.get("bot_1")!).fishing={level:5,xp:2000,spec:"trap_master",mastery:"catch"};
const price=(id:string)=>itemSellPrice(itemStack(catalogItem(id)!,1));
for(const season of ["spring","autumn"] as const){
w.season=season;
let base=0;
for(const level of [1,5,10,14,15,20,24]){
  let sale=0,count=0,cost=0;
  for(let i=1;i<level;i++){
    const u=trapUpgradeCost(i);
    cost+=2*(u.gold+u.materials.copper_bar!*price("copper_bar")+u.materials.iron_bar!*price("iron_bar"));
  }
  const t=ensureTownProjects(w);
  t.seaTrapLevel=t.lakeTrapLevel=level;
  for(let day=1;day<=28;day++){
    w.day=day;
    const before=ensureTownProjects(w);
    const carry=structuredClone(before.trapCarry);
    const predicted=trapForecast(before,w,"sea");
    assert.deepEqual(trapForecast(before,w,"sea"),predicted);
    assert.deepEqual(before.trapCarry,carry);
    tickFishTrapsAtDawn(w);
    const state=ensureTownProjects(w);
    assert.equal(state.seaTrapCatch.reduce((n,i)=>n+i.count,0),predicted.next);
    const bag=[...state.seaTrapCatch.splice(0),...state.lakeTrapCatch.splice(0)];
    sale+=proceeds(bag).sale;
    count+=bag.reduce((s,x)=>s+x.count,0);
  }
  if(level===1)base=sale;
  console.log(season,level,count/28,sale/28,cost,level===1?0:cost*28/(sale-base));
}
}
const traps=ensureTownProjects(w);
traps.seaTrapLevel=traps.lakeTrapLevel=20;
for(const expected of [35,70,70]){
  w.day++;
  const forecast=trapForecast(ensureTownProjects(w),w,"lake");
  assert.equal(forecast.next,Math.min(35,70-ensureTownProjects(w).lakeTrapCatch.reduce((n,i)=>n+i.count,0)));
  tickFishTrapsAtDawn(w);
  const state=ensureTownProjects(w);
  for(const bag of [state.seaTrapCatch,state.lakeTrapCatch])
    assert.equal(bag.reduce((n,x)=>n+x.count,0),expected);
}
for(const id of ["melon","pumpkin","blueberry"]){
  const c=cropById(id)!;
  const unit=itemSellPrice({kind:"crop",name:c.name,id,count:1,quality:2});
  const net=(c.harvestQuantity.min+.25)*unit-c.seedBuyPrice;
  console.log(id,c.growDays,c.harvestQuantity.min,unit,c.seedBuyPrice,net*120/c.growDays,net*60/(TIME_COST.plant+TIME_COST.harvest));
}
for(const [id,machine] of [["large_egg","mayo_maker"],["large_milk","cheese_press"]] as const){
  const raw={...itemStack(catalogItem(id)!,1),quality:5};
  const job=resolveMachineJob(machine,raw,1);
  assert.ok(job.ok);
  console.log(id,itemSellPrice(raw),job.consume,job.job.readyDay-1,proceeds([job.job.output]).sale);
}
console.log("零星出栏日净，普通草10，不含成年当日产物",
  12*((6*price("fresh_chicken")+price("chicken_bone")-300)/3-10),
  12*((14*price("fresh_beef")+price("cowhide")+price("beef_bone")-1200)/6-10));

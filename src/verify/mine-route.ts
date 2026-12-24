import assert from "node:assert/strict";
import { makeWorld } from "../data/init-world.ts";
import { BREAD, catalogItem, itemStack } from "../data/items.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { createShallow, settle, survey, weapons } from "../core/shallow.ts";
import { MINE_ENTRANCE_POS } from "../core/mine.ts";
import { DEFAULT_TOOL_LEVELS } from "../core/tool-levels.ts";
import { executeTool } from "../agent/tools.ts";

function expedition(seed:number,level:number,supply:number,weapon:typeof weapons[number],zones:number){
  const w=new GameWorld(makeWorld({botPersona:{name:"小深",traits:[],likes:[],dislikes:[],background:"农场",speechStyle:"简短"}}),
    {agent:async()=>({nextWakeIn:120})});
  const b=w.bots.get("bot_1")!;
  const z=w.townLife.shallow=createShallow(seed);
  b.gear={weaponLevel:level,armorLevel:level};
  b.position={...MINE_ENTRANCE_POS};
  b.tools={...DEFAULT_TOOL_LEVELS,pickaxe:3};
  b.bag=[itemStack(catalogItem("wood")!,14),itemStack(catalogItem("stone")!,6)];
  if(supply)b.bag.push({id:BREAD.id,name:BREAD.name,kind:"food",count:supply});
  const value=()=>b.bag.reduce((sum,item)=>{
    const data=catalogItem(item.id);
    return sum+(item.id===BREAD.id||data?.nonSellable?0:(data?.sellPrice??0)*item.count);
  },0);
  const initial=value();
  const start=w.time;
  let eaten=0,guards=0,reason="完成";
  const steps=[];
  const transfer=z.rooms.ice!.links.includes("pump")?"pump":"shoal";
  const route=["enter","fork","ford","bridge","west","nest","fight","exit",
    "enter","blue","ice","dig",transfer,"quay","falls","crab","fight","exit",
    "enter","vent","tide","gold","dig","steam","chimney","eel","fight","exit"];
  for(const choice of route){
    const view=survey(z,b,w.time);
    const c=view.choices.find(x=>x.id===choice);
    if(!c){reason="无选项:"+choice;break;}
    while(b.energy<c.energy && eaten<supply){
      const plan=new ActionPlan(w.time);
      const food=executeTool({world:w,bot:b,plan},"eat",{item:BREAD.name});
      if(!food.ok){reason=String(food.error);break;}
      eaten++;
      w.time=plan.cursor;
      steps.push({choice:"eat",hp:b.hp,energy:b.energy,time:w.time});
    }
    if(reason!=="完成")break;
    const departure=w.time;
    const outcome=settle(z,b,{cycle:view.cycle,revision:view.revision,choice,departure},departure+c.minutes,w.bots,w);
    if(outcome.error){reason=choice+":"+outcome.error;break;}
    w.time+=c.minutes;
    if(choice==="enter")z.miners[b.id]!.weapon=weapon;
    steps.push({choice,hp:b.hp,energy:b.energy,time:w.time,summary:outcome.summary,
      battles:b.lastMineReport?.time===w.time?b.lastMineReport.encounters:[]});
    if(choice!=="exit"&&!z.miners[b.id]?.at){reason="离场:"+choice;break;}
    if(choice==="fight")guards++;
    if(choice==="exit"&&guards===zones)break;
  }
  const minutes=w.time-start,cost=eaten*BREAD.price,net=value()-initial-cost;
  const hourly=z.miners[b.id]?.at?null:Math.round(net*60/minutes);
  const sacks=(z.sacks??[]).map(({site,counts:[copper,iron,gold],until})=>({site,copper,iron,gold,until}));
  if(reason==="完成"){
    assert.equal(guards,zones);
    assert.equal(sacks.length,0);
    assert.ok(!z.miners[b.id]?.at);
  }
  return {seed,level,weapon,zones,supply,guards,reason,eaten,cost,minutes,net,hourly,hp:b.hp,energy:b.energy,steps,bag:b.bag,sacks};
}

const rows=[];
for(const seed of [17,44,87])for(const level of [0,1,2,3,4,5,6])for(const food of [0,6])
  for(const weapon of weapons)for(const zones of [1,2,3])
    rows.push(expedition(seed,level,food,weapon,zones));
const samples=rows.filter(r=>r.weapon==="长剑"&&r.level===3&&r.supply===6&&r.zones===3);
for(const r of samples){
  assert.equal(r.steps.filter(s=>s.choice==="fight"&&s.battles?.length).length,3);
  if(r.reason==="离场:fight"){
    assert.equal(r.hp,1);
    assert.ok(r.sacks.some(s=>s.gold));
  }
}
if(process.argv.includes("--json"))console.log(JSON.stringify(rows));
else if(process.argv.includes("--sample"))console.log(samples.map(r=>[r.seed,r.sacks,r.steps.filter(s=>s.battles?.length).map(s=>s.choice)]));
else for(const r of rows)console.log(r.seed,r.level,r.supply,r.weapon,r.zones,r.guards,r.reason,r.minutes,r.hp,r.energy,r.eaten,r.net,r.hourly);

import assert from "node:assert/strict";
import { makeWorld, makeBot } from "../data/init-world.ts";
import { BREAD, catalogItem, itemStack } from "../data/items.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { advanceShallow, createShallow, jointGuard, settle, survey, weapons } from "../core/shallow.ts";
import { MINE_ENTRANCE_POS } from "../core/mine.ts";
import { DEFAULT_TOOL_LEVELS } from "../core/tool-levels.ts";
import { executeTool, travelMinutes } from "../agent/tools.ts";
import { itemSellPrice } from "../core/inventory.ts";

import {pin,profiles,proceeds,type Profile} from "./t5-profile.ts";
import {digest} from "../core/appetite.ts";
import {DAY_END} from "../core/world.ts";
import {MINUTES_PER_DAY} from "../types.ts";
import {computeAutomationUpkeep} from "../core/automation.ts";
function run(seed:number, levels:number[], offset:number, shared=false,profile?:Profile){
  const persona={name:"甲",traits:[],likes:[],dislikes:[],background:"农场",speechStyle:"简短"};
  const data=makeWorld({botPersona:persona});
  for(let i=1;i<levels.length;i++){
    const id="bot_"+(i+1);
    data.bots.set(id,makeBot({id,persona:{...persona,name:"甲乙丙丁"[i]!}}));
  }
  const w=new GameWorld(data,{agent:async()=>({nextWakeIn:120})});
  const z=w.townLife.shallow=createShallow(seed,w.day,levels.length);
  const team=[...w.bots.values()];
  const start=w.time;
  const home={...team[0]!.position};
  const out=travelMinutes(home,MINE_ENTRANCE_POS,w),back=travelMinutes(MINE_ENTRANCE_POS,home,w);
  assert.ok(out!==null&&back!==null);
  for(const [i,b] of team.entries()){
    b.gear={weaponLevel:levels[i]!,armorLevel:levels[i]!};
    b.position={...MINE_ENTRANCE_POS};
    b.tools={...DEFAULT_TOOL_LEVELS,pickaxe:3};
    b.bag=[{id:BREAD.id,name:BREAD.name,kind:"food",count:6}];
    if(!i)b.bag.push(itemStack(catalogItem("wood")!,6));
  }
  const value=()=>team.reduce((sum,b)=>sum+b.bag.reduce((s,it)=>{
    const item=catalogItem(it.id);
    return s+(it.id===BREAD.id||it.nonSellable||item?.nonSellable?0:itemSellPrice(it)*it.count);
  },0),0);
  const initial=value();
  function advance(to:number){
    if(profile)for(const b of team)digest(b,w.time,to);
    w.time=to;
  }
  if(profile)advance(start+out);
  const cutoff=start-start%MINUTES_PER_DAY+DAY_END-back;
  const transfer=z.rooms.ice!.links.includes("pump")?"pump":"shoal";
  let guards=0,eaten=0,reason="完成";
  const history=[];
  outer:for(const action of ["enter","fork","ford","bridge","west","nest","joint_guard","exit",
    "enter","blue","ice","dig",transfer,"quay","falls","crab","joint_guard","exit",
    "enter","vent","tide","gold","dig","steam","chimney","eel","joint_guard","exit"]){
    const choice=team.length===1&&action==="joint_guard"?"fight":action;
    const moving=choice==="bridge"||(choice==="dig"&&!shared)?team.slice(0,1):team;
    if(profile){
      moving.forEach((b,i)=>pin(b,profile,i));
      for(;;){
        let ready=w.time;
        for(const b of moving){
          const action=survey(z,b,w.time).choices.find(x=>x.id===choice);
          if(!action||b.energy>=action.energy)continue;
          const plan=new ActionPlan(w.time);
          const food=executeTool({world:w,bot:b,plan},"eat",{item:BREAD.name});
          if(!food.ok){reason=String(food.error);break outer;}
          eaten++;
          ready=Math.max(ready,plan.cursor);
        }
        if(ready===w.time)break;
        advance(ready);
      }
      if(moving.some(b=>w.time+(survey(z,b,w.time).choices.find(x=>x.id===choice)?.minutes??0)>cutoff)){
        reason="超时";break;
      }
    }
    let end=w.time;
    for(const [i,b] of moving.entries()){
      const view=survey(z,b,w.time);
      const c=view.choices.find(x=>x.id===choice);
      if(!c&&shared&&choice==="dig"&&i>0&&z.rooms[z.miners[b.id]!.at!]!.fifths<5)break;
      assert.ok(c,b.id+":"+choice+":"+view.choices.map(x=>x.id));
      while(b.energy<c.energy){
        const plan=new ActionPlan(w.time);
        const food=executeTool({world:w,bot:b,plan},"eat",{item:BREAD.name});
        if(!food.ok){reason=String(food.error);break outer;}
        eaten++;
        advance(plan.cursor);
      }
      end=Math.max(end,w.time+c.minutes);
      if(choice==="joint_guard")continue;
      const result=settle(z,b,{cycle:view.cycle,revision:view.revision,choice,departure:w.time},w.time+c.minutes,w.bots,w);
      assert.ok(!result.error,choice+":"+result.error);
      if(choice==="enter")Object.assign(z.miners[b.id]!,{team:team[0]!.id,weapon:weapons[(i+offset)%4]});
    }
    advance(end);
    if(choice==="joint_guard"){
      assert.equal(jointGuard(z,team,w.time,w),undefined);
      if(team[0]!.lastMineReport?.victory)guards++;
    }
    if(choice==="fight"&&team[0]!.lastMineReport?.victory)guards++;
    history.push({choice,time:w.time,hp:team.map(b=>b.hp),guards});
    const lost=team.filter(b=>!z.miners[b.id]?.at);
    if(choice!=="exit"&&lost.length){reason=choice+":"+lost.map(b=>b.name);break;}
  }
  const upkeep=profile?computeAutomationUpkeep(w.automation,w):0;
  const locked=team.reduce((s,b)=>s+proceeds(b.bag.filter(x=>x.id!==BREAD.id)).locked,0);
  const net=value()-initial-eaten*BREAD.price-upkeep;
  const minutes=w.time-start-(profile?out:0);
  if(reason==="完成")assert.equal(guards,3);
  const personMinutes=(minutes+out+back)*team.length;
  return {seed,levels,offset,reason,guards,minutes,eaten,net,upkeep,locked,travel:out+back,personMinutes,
    perResidentHour:net*60/personMinutes,hourly:reason==="完成"?Math.round(net*60/minutes):null,
    survivors:team.filter(b=>reason==="完成"||z.miners[b.id]?.at).map(b=>b.name),
    bag:team.map(b=>b.bag),history};
}

if(process.argv.includes("--economy")){
  const w=new GameWorld(makeWorld({botPersona:{name:"甲",traits:[],likes:[],dislikes:[],background:"农场",speechStyle:"简短"}}),{agent:async()=>{throw Error("offline")}});
  const b=w.bots.get("bot_1")!,home={...b.position};
  const out=travelMinutes(home,MINE_ENTRANCE_POS,w)!,back=travelMinutes(MINE_ENTRANCE_POS,home,w)!;
  const z=w.townLife.shallow=createShallow(44,1,1);
  let net=0,minutes=0;
  for(let day=1;day<=5;day++){
    advanceShallow(z,day,1);
    w.day=day;
    w.time=(day-1)*MINUTES_PER_DAY+360;
    const start=w.time;
    Object.assign(b,{gear:{weaponLevel:3,armorLevel:3},position:{...MINE_ENTRANCE_POS},bag:[],hp:100,hunger:100,energy:100,tools:{...DEFAULT_TOOL_LEVELS,pickaxe:3}});
    digest(b,w.time,w.time+out);
    w.time+=out;
    function step(choice:string){
      pin(b,"零阶");
      const view=survey(z,b,w.time);
      const c=view.choices.find(x=>x.id===choice);
      assert.ok(c,choice);
      const result=settle(z,b,{cycle:view.cycle,revision:view.revision,choice,departure:w.time},w.time+c.minutes,w.bots,w);
      assert.ok(!result.error,result.error);
      digest(b,w.time,w.time+c.minutes);
      w.time+=c.minutes;
    }
    step("enter");step("fork");step("copper");
    while(z.rooms.copper!.fifths>=5)step("dig");
    step("exit");
    const cost=w.time-start+back;
    assert.ok(cost<=DAY_END-360);
    const {sale,locked}=proceeds(b.bag);
    minutes+=cost;net+=sale;
    console.log(day,b.bag.map(i=>[i.id,i.count]),sale,locked,cost);
  }
  console.log({net,minutes,hourly:60*net/minutes});
  process.exit(0);
}
if(process.argv.includes("--t5")){
  for(const profile of profiles)for(const n of [1,2,3,4]){
    if(profile==="混编"&&n===1)continue;
    const group=[17,44,87].flatMap(seed=>[0,1,2,3].map(offset=>run(seed,Array(n).fill(process.argv.includes("--late")?6:3),offset,true,profile)));
    const total=(key:"net"|"personMinutes"|"eaten"|"locked"|"upkeep")=>group.reduce((s,r)=>s+r[key],0);
    if(process.argv.includes("--json"))console.log(JSON.stringify({profile,n,group}));
    else console.log(profile,n,group.filter(r=>r.reason==="完成").length,group.filter(r=>r.reason==="超时").length,
      (total("net")/12).toFixed(1),(60*total("net")/total("personMinutes")).toFixed(2),total("eaten"),total("locked"),total("upkeep"));
  }
  process.exit(0);
}
if(process.argv.includes("--compare")){
  for(const n of [1,2,3,4])for(const shared of n===1?[false]:[false,true]){
    const group=[17,44,87].flatMap(seed=>[0,1,2,3].map(offset=>run(seed,Array(n).fill(3),offset,shared)));
    const sum=(fn:(r:typeof group[number])=>number)=>group.reduce((s,r)=>s+fn(r),0);
    console.log("含往返分钟",sum(r=>r.personMinutes/n)/group.length,
      "未完成",group.filter(r=>r.reason!=="完成").map(r=>[r.guards,r.reason,r.history.at(-1)?.choice]));
    console.log(n,shared?"全员":"领队","全返",sum(r=>Number(r.reason==="完成")),"净值",sum(r=>r.net)/group.length,
      "人时",(sum(r=>r.net)*60/sum(r=>r.personMinutes)).toFixed(2),"面包",sum(r=>r.eaten)/group.length);
  }
  process.exit(0);
}
const rows=[];
for(const seed of [17,44,87])for(const n of [2,3,4])for(const level of [3,4,6])
  for(const mixed of [false,true])for(let offset=0;offset<4;offset++)
    rows.push(run(seed,Array.from({length:n},(_,i)=>mixed&&i===n-1?1:level),offset));
if(process.argv.includes("--json"))console.log(JSON.stringify(rows));
else for(const key of new Set(rows.map(r=>r.levels.join("")))){
  const group=rows.filter(r=>r.levels.join("")===key);
  console.log(key,"三胜",group.filter(r=>r.guards===3).length,"全返",group.filter(r=>r.reason==="完成").length,
    group.map(r=>r.reason==="完成"?r.hourly:r.guards+":"+r.reason).join(" "));
}

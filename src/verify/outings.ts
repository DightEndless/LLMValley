import assert from "node:assert/strict";
import {test} from "node:test";
import {makeWorld,makeBot} from "../data/init-world.ts";
import {GameWorld,ActionPlan} from "../core/world.ts";
import {executeTool} from "../agent/tools.ts";
import {searchArea} from "../core/outings.ts";
import {stories,sighting} from "../data/sightings.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {availableShows} from "../core/television.ts";
import {normalizePantry} from "../core/culinary.ts";
import {resourceItem} from "../data/items.ts";

function setup(){
  const persona={name:"小禾",background:"",traits:[],speechStyle:"自然",likes:[],dislikes:[]};
  const data=makeWorld({botPersona:persona});
  data.queue=[];data.npcs.clear();
  for(const id of ["b","c"])data.bots.set(id,makeBot({id,persona:{...persona,name:id}}));
  const w=new GameWorld(data,{agent:async()=>({nextWakeIn:720}),lookaheadMinutes:0});
  for(const bot of w.bots.values()){
    bot.position={map:"farm",x:25,y:12};bot.bag=[];bot.energy=100;
  }
  return w;
}
for(const node of ["beach","forest","mountain"] as const)test(node+" 三人独立探索，中断回退",async()=>{
  const w=setup();
  for(const bot of w.bots.values()){
    const plan=new ActionPlan(w.time);
    const res=executeTool({world:w,bot,plan},"forage",{node});
    assert.ok(res.ok,JSON.stringify(res));
    const action=plan.actions.at(-1)!;
    assert.equal(action.target,"outing_"+node);
    const trail=action.args!.workTiles as Array<{x:number;y:number}>;
    assert.ok(trail.length>=3);
    assert.deepEqual(trail.at(-1),trail[0]);
    action.interrupted=bot.id==="b";
    w.schedule({type:"action_done",bot:bot.id,action,at:action.until});
  }
  while(w.queue.length&&w.queue[0]!.at<800)await w.step();
  const data=deserializeWorld(serializeWorld(w));
  for(const b of data.bots.values()){
    assert.equal(b.outings?.counts[node],b.id==="b"?0:1);
    assert.equal(b.bag.length>0,b.id!=="b");
  }
  assert.equal(w.usedResourceNodes.size,0);
  assert.equal(stories[node].split("\n").length,30);
});
test("无工具或背包满不消耗次数和体力",()=>{
 const w=setup(),bot=w.bots.get("b")!;
 const act=()=>executeTool({world:w,bot,plan:new ActionPlan(w.time)},"forage",{node:"beach"});
 w.farm.tools.delete("hoe");assert.ok(!act().ok);
 w.farm.tools.set("hoe",1);bot.bag=Array.from({length:100},()=>resourceItem("wood",99).item);
 assert.ok(!act().ok);assert.equal(bot.energy,100);assert.equal(bot.outings,undefined);
});
test("彩蛋不入锅，额外掉落和天气条件",()=>{
 const roll=(p:number)=>()=>p;
 assert.ok(sighting("beach",[],[],"spring",false,600,roll(0)).includes("眼熟"));
 assert.ok(sighting("mountain",[],[],"spring",false,600,roll(0)).includes("小白龙"));
 assert.ok(!searchArea("mountain",1,0,"spring",false,roll(0)).some(i=>i.id==="iron_ore"));
 assert.ok(searchArea("mountain",2,0,"spring",false,roll(0)).some(i=>i.id==="iron_ore"));
 assert.ok(searchArea("forest",1,0,"spring",true,roll(.5)).some(i=>i.id==="wild_mushroom"));
 assert.ok(!searchArea("forest",1,0,"spring",false,roll(.5)).some(i=>i.id==="wild_mushroom"));
});
test("四季开档与海鲜节目",()=>{
 for(const season of ["spring","summer","autumn","winter"] as const){
 const shows=availableShows(112,season);
 assert.deepEqual(shows.filter(s=>s.channel==="outing").map(s=>[s.id,s.day]),[
   ["out_sand",2],["out_lamp",3],["out_woods",4],["out_rock",6],["out_lunch",8],
   ["out_rain",9],["out_pair",12],["out_twice",13],["out_tools",17],["out_dream",22],
 ],season);
 for(const done of [1,7,17,21,120]){
   const date=availableShows(200,season,done).find(e=>e.id==="out_trap")!.day;
   assert.ok(date>done&&!shows.some(e=>e.day===date));
   for(let d=done+1;d<date;d++)assert.ok(shows.some(e=>e.day===d));
   assert.ok(!availableShows(date-1,season,done).some(e=>e.id==="out_trap"));
   assert.equal(availableShows(date,season,done).filter(e=>e.id==="out_trap").length,1);
 }
 for(const id of ["garlic_clams","crab_congee"]){
 const d=shows.find(s=>s.id===id)!.day;
 assert.equal((d-1)%28,7);
 assert.equal(shows.filter(s=>s.channel==="kitchen"&&s.day===d).length,1);
 }
 }
});
test("清蒸料理别名和盐",()=>{
 const w=setup(),bot=w.bots.get("b")!;
 bot.position={map:"house",x:7,y:3};
 bot.bag=[resourceItem("clam",2).item,resourceItem("sea_crab",1).item];
 w.farm.pantry=normalizePantry({salt:2});
 for(const item of ["清蒸螃蟹","清蒸花蛤"]){
 const r=executeTool({world:w,bot,plan:new ActionPlan(w.time)},"craft",{action:"cook",item});
 assert.ok(r.ok,JSON.stringify(r));
 }
 assert.equal(w.farm.pantry.salt,0);
});

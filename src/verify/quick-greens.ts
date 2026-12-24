import {test} from "node:test";
import assert from "node:assert/strict";
import {createTown} from "../core/new-town.ts";
import {ActionPlan, GameWorld} from "../core/world.ts";
import {checkAllVillagersMetReward} from "../core/npcs.ts";
import {readMailbox,claimMailboxAttachments} from "../core/mailbox.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {availableShows} from "../core/television.ts";
import {executeTool,toolPlant,toolWater,toolHarvest} from "../agent/tools.ts";
import {cropById} from "../data/game-data.ts";
import {catalogItem,itemStack} from "../data/items.ts";

for (const [initialSeason, veg, show] of [
  ["spring","pea_shoot","garlic_shoots"],["summer","water_spinach","chili_spinach"],
  ["autumn","lettuce","garden_sandwich"],["winter","winter_turnip",null],
] as const) test(initialSeason+"：三人领种、个人食谱、共享盐、读档、种植和下厨",async()=>{
  const created=createTown({initialSeason,residents:["阿春","阿夏","阿秋"].map(name=>({name}))});
  assert.ok(created.ok);
  const opts={agent:async()=>({nextWakeIn:60}),weatherRoller:()=>({type:"sunny" as const,temp:14})};
  const w=new GameWorld(created.world,opts);
  if(show) assert.ok(availableShows(3,initialSeason).some(e=>e.id===show));
  const initial=w.farm.pantry?.salt??0;
  const letters=new Set<string>();
  let i=0;
  for(const b of w.bots.values()){
    const seeds=b.bag.filter(x=>x.kind==="seed");
    assert.equal(seeds.length,show?2:1);
    assert.ok(seeds.every(x=>x.count===6));
    assert.ok(seeds.some(x=>x.id===veg));
    for(const n of [...w.npcs.values()].slice(0,5)){
      n.memoryCounters[b.id]={visitCount:1,giftsThisWeek:0,weekResetDay:1,seenSpecial:[],unlockedSecrets:[]};
    }
    assert.ok(checkAllVillagersMetReward(w,b));
    const letter=w.mailbox.find(m=>m.recipient===b.id && m.saltPortions)!;
    letters.add(letter.body);
    assert.ok(!b.learnedRecipes?.includes("egg_drop_soup"));
    if(i===1) claimMailboxAttachments(w,b);
    readMailbox(w,b.id);
    claimMailboxAttachments(w,b);
    assert.ok(b.learnedRecipes?.includes("egg_drop_soup"));
    assert.equal(w.farm.pantry?.salt,initial+5*++i);
  }
  assert.equal(letters.size,3);
  const loaded=new GameWorld(deserializeWorld(serializeWorld(w)),opts);
  const b=[...loaded.bots.values()][0]!;
  readMailbox(loaded,b.id);
  assert.equal(loaded.farm.pantry?.salt,initial+15);
  const area="north_field",crop=cropById(veg)!;
  loaded.farm.plots=Array.from({length:3},(_,i)=>({id:"nf_"+i,area,x:20+i,y:12,tilled:true,wateredToday:false}));
  const ctx=()=>({world:loaded,bot:b,plan:new ActionPlan(loaded.time)});
  assert.ok(toolPlant(ctx(),{area,seed:crop.seedName}).ok);
  for(let day=0;day<crop.growDays;day++){
    assert.ok(toolWater(ctx(),{area}).ok);
    const today=loaded.day;
    while(loaded.day===today)assert.ok(await loaded.step());
  }
  assert.ok(toolHarvest(ctx(),{area}).ok);
  assert.ok(b.bag.some(x=>x.kind==="crop"&&x.id===veg&&x.count>=3));
  b.position={map:"house",x:7,y:3};
  b.bag.push({...itemStack(catalogItem("egg")!,1),nonSellable:true});
  for(const item of show?["清炒时蔬","鲜蔬蛋花汤"]:["鲜蔬蛋花汤"]){
    const res=executeTool({world:loaded,bot:b,plan:new ActionPlan(loaded.time)},"craft",{action:"cook",item});
    assert.ok(res.ok,JSON.stringify(res));
  }
  assert.equal(loaded.farm.pantry?.salt,initial+14);
});

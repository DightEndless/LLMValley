// Offline: actual dawn scheduling and shipping. No LLM or save access.
import assert from "node:assert/strict";
import { makeWorld } from "../src/data/init-world.ts";
import { catalogItem, itemStack } from "../src/data/items.ts";
import { cropById } from "../src/data/game-data.ts";
import { GameWorld, ActionPlan } from "../src/core/world.ts";
import { executeTool } from "../src/agent/tools.ts";
import { normalizePantry, addPantrySeasoning, PANTRY_PACKS, pantrySeasoningTotal } from "../src/core/culinary.ts";
import { machineSlotCost } from "../src/core/crafting.ts";
import { serializeWorld, deserializeWorld } from "../src/core/save.ts";
const options = {agent: async()=>({nextWakeIn:720}),weatherRoller:()=>({type:"sunny",temp:18}),maxDay:60};
const persona = {name:"禾",background:"",traits:[],likes:[],dislikes:[],speechStyle:""};
function stack(id,count=1) {
  const c=cropById(id);
  return c ? {id,name:c.name,count,kind:"crop"} : itemStack(catalogItem(id),count);
}
const oil=PANTRY_PACKS.find(p=>p.id==="oil");
async function run(route) {
  let w=new GameWorld(makeWorld({botPersona:persona}),options);
  const resident=()=>w.bots.get("bot_1");
  const start=10000;
  resident().wallet=start;
  resident().learnedRecipes=["caviar_butter_toast","garlic_baguette"];
  w.farmUpgrades.push("house_upgrade","workshop");
  w.farm.pantry=normalizePantry();
  Object.assign(w.automation,{siloBuilt:true,siloTier:1,hubLevel:1});
  w.farm.machines=[];
  const self=route==="C"||route==="S";
  const deep=self||route==="D";
  function machine(id,kind,item,to="shipping_bin"){
    w.farm.machines.push({id,kind,location:"workshop"});
    const res=executeTool({world:w,bot:resident(),plan:new ActionPlan(w.time,240)},"craft",{action:"line",target:id,item,to});
    assert.ok(res.ok,res.error);
  }
  if(deep) machine("toast","auto_cooker","caviar_butter_toast");
  if(route!=="A"){
    machine("kettle","simmering_kettle","fish_roe",deep?"toast":undefined);
    machine("cheese","cheese_press","milk",deep?"toast":undefined);
  }
  if(self){
    machine("oven","auto_cooker","garlic_baguette","toast");
    machine("mill","stone_mill","wheat","oven");
  }
  const slots=w.farm.machines.reduce((n,m)=>n+machineSlotCost(m.kind,m.location),0);
  let paid=0,upkeep=0,revenue=0,main=0,first=0;
  const days=[], shipDays=[];
  for(let t=1;t<=28;t++){
    const stock=w.automation.inputBin;
    if(t%5===1) {
      const basic=[stack("wheat",2),stack("garlic")];
      const animal=[stack("milk"),stack("fish_roe")];
      (self ? stock : w.farm.storage).push(...basic);
      if(route==="S" && t===11) animal.pop();
      (route==="A"?w.farm.storage:stock).push(...animal);
    }
    if(route==="S" && t===16) stock.push(stack("fish_roe"));
    // Standard shop prices, supplies purchased in packs ahead of demand. No simulated discounts.
    let expense=0;
    if(deep && (t===1 || (self && t===26))){
      addPantrySeasoning(w.farm,"oil",oil.packPortions);
      expense+=oil.packPrice;
    }
    if(route==="D" && t%5===1 && t>1){
      stock.push(stack("garlic_baguette"));
      expense+=catalogItem("garlic_baguette").buyPrice;
    }
    paid+=expense;
    resident().wallet-=expense;
    const day=w.day;
    while(w.day===day) assert.ok(await w.step());
    if(t===14) w=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),options);
    const report=w.farm.lastShippingReport;
    const shipment=report?.day===w.day ? report : null;
    const auto=w.automation.lastReport;
    assert.ok(auto.ran && auto.day===w.day);
    upkeep+=auto.upkeepPaid;
    revenue+=shipment?.total??0;
    for(const item of shipment?.items??[]) if(item.id===(deep?"caviar_butter_toast":route==="B"?"caviar":"fish_roe")){
      main+=item.count;
      first||=t;
      shipDays.push(t);
    }
    const cash=resident().wallet-start;
    assert.equal(cash,revenue-upkeep-paid,route+" 晨"+t+" 钱包不平");
    days.push([shipment?.total??0,expense,cash]);
  }
  const oilLeft=pantrySeasoningTotal(w.farm.pantry,"oil");
  const stock=[...w.automation.inputBin,...w.farm.machines.filter(m=>m.job).map(m=>({...m.job.output,name:m.job.output.name+(m.job.readyDay>w.day?"(在制)":"(待交接)")}))];
  return {route,slots,first,main,shipDays,revenue,upkeep,paid,cash:resident().wallet-start,oilLeft,stock:stock.map(x=>x.name+"×"+x.count).join("、")||"无",days};
}
const results=[];
for(const route of "ABCDS") results.push(await run(route));
assert.deepEqual(results.map(r=>r.cash), [752,3222,7450,6982,5804]);
for(const r of results.slice(2)) {
  assert.deepEqual(r.shipDays,r.route==="S"?[8,13,23,28]:[8,13,18,23,28]);
}
console.log(JSON.stringify(results));

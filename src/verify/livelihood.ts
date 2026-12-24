// Offline comparison: spring, clear weather, no bait, sellable inventory only.
import assert from "node:assert/strict";
import {makeWorld} from "../data/init-world.ts";
import {GameWorld,ActionPlan} from "../core/world.ts";
import {executeTool,travelMinutes,TIME_COST} from "../agent/tools.ts";
import {DEFAULT_TOOL_LEVELS} from "../core/tool-levels.ts";
import {itemSellPrice} from "../core/inventory.ts";
import {cropById} from "../data/game-data.ts";
import {hoeWorkMinutes,wateringWorkTime} from "../core/tool-levels.ts";
import {catalogItem,itemStack} from "../data/items.ts";
import {resolveMachineJob} from "../core/crafting.ts";
import {proceeds} from "./t5-profile.ts";

const base=makeWorld({botPersona:{name:"甲",background:"",likes:[],dislikes:[],traits:[],speechStyle:"简短"}});
base.queue=[];
base.npcs.clear();
base.weather.type="sunny";
assert.equal(base.season,"spring");
for(const id of ["parsnip","pea_shoot"]){
  const c=cropById(id)!;
  const profit=c.cropSellPrice-c.seedBuyPrice;
  const n=12;
  const labor=hoeWorkMinutes(n,3)+n*(TIME_COST.plant+TIME_COST.harvest)+c.growDays*wateringWorkTime(n,3,false).totalMinutes;
  console.log(c.name,c.growDays,"天",profit/c.growDays,"G/格日",n*profit,"G",labor,"min",n*profit*60/labor,"G/h");
}
const hay=itemSellPrice(itemStack(catalogItem("hay")!,1));
for(const [id,kind] of [["egg","mayo_maker"],["milk","cheese_press"]] as const){
  const raw=itemStack(catalogItem(id)!,1);
  const job=resolveMachineJob(kind,raw,1);
  assert.ok(job.ok);
  assert.ok(!job.extraConsume);
  const margin=proceeds([job.job.output]).sale-itemSellPrice(raw)*job.consume;
  console.log(raw.name,"成年单只日净",itemSellPrice(raw)-hay,"加工增值",margin,"机器天",job.job.readyDay-1,"手动G/h",60*margin/(TIME_COST.craft+2));
}
const original=Math.random;
try{
  for(const node of ["beach","forest","mountain","fish"] as const){
    const totals=Array.from({length:4},()=>({gain:0,minutes:0,energy:0}));
    const samples=128;
    for(let seed=1;seed<=samples;seed++){
      let x=Math.imul(seed,0x9e3779b1);
      Math.random=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296};
      const w=new GameWorld(structuredClone(base),{agent:async()=>{throw Error("offline")}});
      const b=w.bots.get("bot_1")!,home={...b.position},start=w.time;
      b.tools={...DEFAULT_TOOL_LEVELS,hoe:3,axe:3,pickaxe:3,fishingRod:3};
      b.bag=[];b.energy=100;
      for(const row of totals){
        const plan=new ActionPlan(w.time,480);
        const ctx={world:w,bot:b,plan};
        const result=node==="fish"?executeTool(ctx,"fish",{spot:"lake_pier",depth:"shallow",technique:"steady"}):executeTool(ctx,"forage",{node});
        assert.ok(result.ok,String(result.error));
        for(const action of plan.actions)w.schedule({at:action.until,type:"action_done",bot:b.id,action});
        while(w.queue.some(e=>e.type==="action_done"&&plan.actions.includes(e.action)))assert.ok(await w.step());
        const back=travelMinutes(b.position,home,w);
        assert.notEqual(back,null);
        row.minutes+=w.time-start+back!;
        row.energy+=100-b.energy;
        row.gain+=proceeds(b.bag).sale;
      }
    }
    const a=totals[1]!,b=totals[3]!;
    console.log(node,"前两次、追加两次、四次合计 [分钟,体力,G,G/h]",[a,{gain:b.gain-a.gain,minutes:b.minutes-a.minutes,energy:b.energy-a.energy},b].map(r=>[r.minutes/samples,r.energy/samples,r.gain/samples,r.gain*60/r.minutes].map(x=>+x.toFixed(2))));
  }
}finally{Math.random=original}

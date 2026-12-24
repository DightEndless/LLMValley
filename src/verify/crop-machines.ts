import assert from "node:assert/strict";
import test from "node:test";
import { crops } from "../data/game-data.ts";
import { FRUIT_TREE_DEFS } from "../core/orchard.ts";
import { resolveMachineJob } from "../core/crafting.ts";
import { itemSellPrice } from "../core/inventory.ts";

test("田间与果园：逐星核对直售、加工增值和占机日数",()=>{
  const rows=[];
  for(const {id,name} of [...crops(),...FRUIT_TREE_DEFS.map(t=>({id:t.fruitId,name:t.fruitName}))]){
    for(let quality=0;quality<=5;quality++){
      const raw={id,name,kind:"crop" as const,count:1,quality};
      const direct=itemSellPrice(raw);
      for(const [kind,days] of [["drying_rack",1],["preserves_jar",2],["simmering_kettle",4]] as const){
        const result=resolveMachineJob(kind,raw,7);
        if(!result.ok)continue;
        const {output,readyDay}=result.job;
        const gain=itemSellPrice(output)*output.count-direct*result.consume;
        const label=name+" "+quality+"星 "+kind;
        assert.equal(readyDay,7+days,label);
        assert.equal(output.quality??0,quality,label);
        assert.ok(direct>0&&gain>0,label+" 直售"+direct+" 加工增值"+gain);
        rows.push({label,gain,perDay:gain/days});
      }
    }
  }
  rows.sort((a,b)=>a.perDay-b.perDay);
  console.log("加工组合",rows.length,"每机日增值两端",rows[0],rows.at(-1));
});

test("田间与果园全部产物：晾晒、压榨、慢熬",()=>{
  const fruit = ["dried_fruit","cold_pressed_juice","simmered_fruit_syrup"];
  const special:Record<string,(string|null)[]> = {
    coffee_bean:[null,null,null],
    sunflower:["dried_flowers","pressed_oil",null],
    ...Object.fromEntries(["rice","wheat","corn"].map(id=>[id,[null,"pressed_oil",null]])),
  };
  for(const {id,name,category} of [...crops(),...FRUIT_TREE_DEFS.map(t=>({id:t.fruitId,name:t.fruitName,category:"fruit"}))]){
    const actual=(["drying_rack","preserves_jar","simmering_kettle"] as const).map(kind=>{
      const result=resolveMachineJob(kind,{id,name,kind:"crop",count:1,quality:2},1);
      if(!result.ok) return null;
      assert.equal(result.job.output.quality,2);
      return result.job.output.id;
    });
    assert.deepEqual(actual,special[id] ?? (category==="flower"?["dried_flowers","floral_oil",null]:
      category==="fruit" && id!=="hot_pepper"?fruit:["dried_veggie","veggie_juice","simmered_veggie_sauce"]),name);
  }
});

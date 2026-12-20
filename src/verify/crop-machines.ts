import assert from "node:assert/strict";
import test from "node:test";
import { crops } from "../data/game-data.ts";
import { FRUIT_TREE_DEFS } from "../core/orchard.ts";
import { resolveMachineJob } from "../core/crafting.ts";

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

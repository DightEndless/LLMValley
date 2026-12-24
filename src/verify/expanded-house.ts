import test from "node:test";
import assert from "node:assert/strict";
import { GREAT_HOUSE as house } from "../data/interiors.ts";
import { route } from "../core/navigation.ts";
import { roomSpots } from "../../client/modules/character/life-motion.ts";

test("扩建后四个床位、收藏厅、厨卫与农场双向连通",()=>{
  const beds=roomSpots(house.furniture,true,true).filter(s=>s.bed);
  assert.equal(beds.length,4);
  assert.equal(new Set(beds.map(b=>[b.x,b.z].join())).size,4);
  assert.deepEqual(beds.map(b=>Math.floor(b.x)),[19,20,22,23]);
  for(const [x,y] of [[19,3],[20,3],[22,3],[23,3],[21,7],[10,13],[3,2],[7,3],[13,2],[18,15]] as const){
    const p={map:"house" as const,x,y};
    const out=house.outsideDoor;
    for(const path of [route(out,p,{expandedHouse:true}),route(p,out,{expandedHouse:true})]){
      assert.ok(path?.some(t=>t.map==="house"&&t.x===house.door.x&&t.y===house.door.y));
    }
  }
});

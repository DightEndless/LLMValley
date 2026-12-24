import test from "node:test";
import assert from "node:assert/strict";
import {route,routeNpc,isWalkableCell} from "../core/navigation.ts";
import {FOREST,MOUNTAIN} from "../data/uplands.ts";
import {LAKE,BEACH} from "../data/waterfront.ts";
import type {Position} from "../types.ts";

const opts={heritage:Object.fromEntries(["hospital","museum","breakwater","academy","aqueduct","skywalk"].map(id=>[id,{completedDay:7}]))};
test("completed footprints are isolated by save",()=>{
  const at:Position={map:"town",x:56,y:3};
  assert.ok(isWalkableCell(at));
  assert.ok(isWalkableCell(at,{heritage:{hospital:{}}}));
  assert.ok(!isWalkableCell(at,opts));
  assert.ok(isWalkableCell(at));
  for(const p of [{map:"lake",x:13,y:3},{map:"mountain",x:8,y:6},{map:"forest",x:31,y:30},{map:"beach",x:37,y:0},{map:"beach",x:66,y:17}] as Position[]){
    assert.ok(!isWalkableCell(p,opts),JSON.stringify(p));
  }
});
test("all wonders leave destinations reachable",()=>{
  const destinations:Position[]=[{map:"forest",x:35,y:29},{map:"town",x:56,y:10}];
  for(const m of [FOREST,MOUNTAIN,LAKE,BEACH]){
    for(const {x,y} of "resourceNodes" in m?m.resourceNodes:m.fishingSpots)
      destinations.push({map:m.id,x,y});
  }
  for(const p of destinations){
    const start:Position={map:"town",x:55,y:10};
    for(const walk of [route,routeNpc]){
      const path=walk(start,p,opts);
      assert.ok(path,JSON.stringify(p));
      for(const step of path)assert.ok(isWalkableCell(step,opts),JSON.stringify(step));
    }
  }
});

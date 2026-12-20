import test from "node:test";
import assert from "node:assert/strict";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import type { TownBlueprint, TownTileSpec } from "../town/blocks.ts";
import { dressWilds, forestTrail } from "./wilds.ts";

test("forest paths bend only on straight sections; forks, bridge approaches and endpoints retain their tiles",()=>{
  const ground=new Map<number,TownTileSpec["kind"]>([[-1,"road_dirt"],[0,"road_dirt"],[1,"road_dirt"]]);
  const at=(x:number,z:number)=>ground.get(x+z*10)??"forest_floor";
  const trail=new VoxelBuilder();
  assert.equal(forestTrail(trail,0,0,at,"spring"),true);
  const geo=trail.toGeometry();
  geo.computeBoundingBox();
  assert.equal(geo.boundingBox!.min.x,0);
  assert.equal(geo.boundingBox!.max.x,1);
  geo.dispose();
  const untouched=new VoxelBuilder();
  ground.set(10,"road_dirt");
  assert.equal(forestTrail(untouched,0,0,at,"spring"),false);
  ground.delete(10);
  for(const end of ["bridge_wood","forest_floor"] as const){
    ground.set(1,end);
    assert.equal(forestTrail(untouched,0,0,at,"spring"),false);
  }
  assert.ok(untouched.isEmpty);
});

test("seasonal scene dressing preserves the blueprint, boats and gathering props",()=>{
  const bp:TownBlueprint={id:"beach",width:68,height:34,defaultGround:"sand",tiles:[],buildings:[],
    props:[{type:"rock",x:7,y:14},{type:"shell",x:10,y:14},{type:"boat",x:28,y:21}]};
  const before=structuredClone(bp);
  const dress=(season:string)=>dressWilds(new VoxelBuilder(),bp,()=>"sand",season);
  assert.deepEqual(dress("summer"),before.props.slice(1));
  assert.deepEqual(dress("winter"),before.props);
  assert.deepEqual(bp,before);
  const forest:TownBlueprint={...bp,id:"forest",width:52,height:44,defaultGround:"forest_floor",
    buildings:[{id:"cabin",type:"forest_cabin",x:18,y:5,w:6,h:5}],
    props:[{type:"wild_tree",x:20,y:12},{type:"berry_bush",x:34,y:14},{type:"stump_log",x:22,y:14}]};
  const trees=new VoxelBuilder();
  assert.deepEqual(dressWilds(trees,forest,()=>"forest_floor","spring"),forest.props.slice(1));
  assert.ok(!trees.isEmpty);
});

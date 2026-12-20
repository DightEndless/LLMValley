import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../vendor/three.module.min.js";
import { seededRand, VoxelBuilder } from "../../engine/voxel-builder.ts";
import { FarmObstacleSystem, type RenderFarmObstacle } from "../farm-obstacles.ts";
import { appendBroadleafTree, appendPineTree, buildFarmTrees } from "./trees.ts";

test("each tree stays rooted and preserves the surrounding layout's random stream",()=>{
  for(const append of [appendBroadleafTree,appendPineTree]){
    for(const season of ["spring","summer","autumn","winter"]){
      const vb=new VoxelBuilder(), rand=seededRand(931);
      append(vb,2,1,3,.55,rand,season);
      const control=seededRand(931);
      for(let i=0;i<4;i++)control();
      assert.equal(rand(),control());
      const geometry=vb.toGeometry();
      geometry.computeBoundingBox();
      const box=geometry.boundingBox!;
      assert.ok(Math.abs(box.min.y-1)<1e-5);
      assert.ok(box.max.y>2.5 && box.max.y<3.6);
      geometry.dispose();
    }
  }
  const trees=buildFarmTrees([{x:2,y:4,seed:1},{x:4,y:8,seed:32}],"spring");
  const [wood,leaves]=trees.group.children;
  trees.update(1);
  assert.equal(wood.position.x,0);
  assert.notEqual(leaves.position.x,0);
  assert.ok(new THREE.Box3().setFromObject(leaves).min.y>0);
});

test("1,000 harvestable obstacles use five batches; clearing, growth and snow refresh the right instances",()=>{
  const system=new FarmObstacleSystem();
  const list:RenderFarmObstacle[]=Array.from({length:1000},(_,i)=>({
    id:String(i),kind:i<700?"tree":"rock",species:i%4<2?"pine":"oak",
    x:i%50,y:Math.floor(i/50),stage:2,seed:i
  }));
  system.sync(list,"spring");
  const batches=()=>system.group.children as THREE.InstancedMesh[];
  assert.equal(batches().length,5);
  assert.equal(batches().reduce((n,m)=>n+m.count,0),1000);
  const first=batches()[0];
  system.sync(structuredClone(list),"spring");
  assert.equal(batches()[0],first);
  const height=()=>{
    const matrix=new THREE.Matrix4();
    batches()[0].getMatrixAt(0,matrix);
    return new THREE.Vector3().setFromMatrixScale(matrix).y;
  };
  const mature=height();
  list[0].stage=0;
  system.sync(list,"spring");
  const sprout=height();
  list[0].stage=1;
  system.sync(list,"spring");
  assert.ok(sprout<height() && height()<mature);
  list[0].stage=2;list[4].stage=1;
  system.sync(list,"spring");
  assert.equal(height(),mature);
  assert.equal(batches()[0].geometry,first.geometry);
  let released=false;
  first.geometry.addEventListener("dispose",()=>{released=true});
  system.sync(list,"winter");
  assert.ok(released);
  assert.notEqual(batches()[0].geometry,first.geometry);
  system.sync([],"winter");
  assert.equal(batches().length,0);
});

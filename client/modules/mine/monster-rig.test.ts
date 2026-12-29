import { faunaIds } from "./fauna-models.ts";
import { fauna } from "../../../src/core/mine-fauna.ts";
import { WORLD_TREE_MONSTERS } from "../../../src/core/world-tree.ts";
import { buildVoxelMonster } from "./scene.ts";
import { caldera } from "./leviathan.ts";
import * as T from "../../vendor/three.module.min.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const mine=fauna.map(f=>f.monster);
test("矿洞模型与生物志一致",()=>{
  assert.deepEqual(new Set(faunaIds),new Set(mine.map(m=>m.id)));
});
for(const monster of [...mine,...WORLD_TREE_MONSTERS]){
  test(monster.name+"：关节响应、受击、倒下与回放复位",()=>{
    const model=buildVoxelMonster(monster,"wt_roots");
    function sample(t:number,hit=0,death=0,reduced=false){
      model.userData.attack(t,hit,reduced,death);
      model.updateMatrixWorld(true);
      const local:number[]=[],world:number[]=[];
      model.traverse(node=>{
        if(node===model||node.parent===model)return;
        local.push(...node.matrix.elements);
        world.push(...node.matrixWorld.elements);
      });
      assert.ok(world.length&&world.every(Number.isFinite));
      return {local,world};
    }
    const start=sample(-2);
    assert.notDeepEqual(start.world,sample(-1.38).world);
    assert.notDeepEqual(sample(-.35).local,sample(0).local);
    assert.notDeepEqual(sample(-.7).world,sample(-.7,1).world);
    assert.notDeepEqual(sample(1.8).world,sample(1.8,0,1).world);
    sample(0,0,0,true);
    assert.deepEqual(sample(-2),start);
  });
}
test("海龙湾独立巨龙：张颚、咬合、按战果沉水",()=>{
  const bay=new T.Group(),play=caldera(bay,true,true);
  const jaw=bay.getObjectByName("jaw")!;
  play(3.28);
  const open=jaw.rotation.z;
  play(3.55);
  assert.ok(open>jaw.rotation.z+.4);
  play(4.9);
  assert.ok(jaw.parent!.rotation.x>.45);
});

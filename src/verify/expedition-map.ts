import test from "node:test";
import assert from "node:assert/strict";
import {createShallow,mineDistrict} from "../core/shallow.ts";
import {traverse,reveal} from "../core/expedition-map.ts";
test("不同矿区的每个实际出口都有路径，修桥只增加通路",()=>{
  for(let seed=0;seed<24;seed++){
    const z=createShallow(seed,6,3);
    for(const zone of [undefined,"blue","vent"] as const){
      const map=mineDistrict(z,zone);
      for(const r of map.rooms){
        for(const dest of z.rooms[r.id as keyof typeof z.rooms]!.links){
          const target=map.rooms.find(x=>x.id===dest);
          if(!target)continue;
          const path=traverse(map,r.id,dest)!;
          assert.deepEqual(path[0],{x:r.x,z:r.z});
          assert.deepEqual(path.at(-1),{x:target.x,z:target.z});
          for(let i=1;i<path.length;i++){
            const a=path[i-1]!,b=path[i]!;
            assert.ok(a.x===b.x||a.z===b.z);
          }
        }
      }
      assert.equal(reveal(map,new Set([map.rooms[0]!.id])).paths.length,0);
    }
    const before=mineDistrict(z);
    assert.equal(traverse(before,"ford","west"),undefined);
    z.bridge=true;
    const after=mineDistrict(z);
    assert.deepEqual(before.rooms,after.rooms);
    assert.ok(traverse(after,"ford","west"));
    const blue=mineDistrict(z,"blue");
    z.rooms.ice!.links.push("geode");
    z.rooms.geode!.links.push("ice");
    const drained=mineDistrict(z,"blue");
    assert.deepEqual(blue.rooms,drained.rooms);
    assert.ok(traverse(drained,"ice","geode"));
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import {createShallow,mineDistrict} from "../core/shallow.ts";
import {traverse,reveal,itinerary} from "../core/expedition-map.ts";
import {trackAt} from "../core/copper-track.ts";
test("黑烟富脉：两侧各两处采矿位，换矿点和返程沿用上次落脚点",()=>{
  const map=mineDistrict(createShallow(42),"vent");
  const room=map.rooms.find(r=>r.id==="chimney")!;
  for(let k=0;k<4;k++){
    const trip=itinerary(map,room.id,"bot_1",0,20,undefined,k);
    const p=trackAt(trip,12);
    assert.equal(p.yaw,(k<2?-1:1)*Math.PI/2);
    assert.ok(Math.abs(p.x-room.x)<3.1&&p.z>room.z);
    for(const next of [itinerary(map,room.id,"bot_1",20,40,"steam",undefined,k),itinerary(map,room.id,"bot_1",20,40,undefined,(k+1)%4,k)])
      assert.deepEqual(next.from,trip.to);
  }
});
test("不同矿区的每个实际出口都有路径，修桥只增加通路",()=>{
  for(let seed=0;seed<24;seed++){
    const z=createShallow(seed,6,3);
    for(const zone of [undefined,"blue","vent"] as const){
      const map=mineDistrict(z,zone);
      if(zone==="vent"){
        const bay=map.rooms.find(r=>r.id==="chimney")!;
        for(const r of map.rooms)if(r!==bay)assert.ok(r.z-r.rz>bay.z+13);
        for(const p of map.paths){
          for(const pt of p.path)if(pt.z<bay.z+13)assert.deepEqual(pt,{x:bay.x,z:bay.z});
        }
      }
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

test("暗河：进出与待机留在左岸，修桥后往返沿桥轴过河",()=>{
  for(let seed=0;seed<48;seed++){
    const state=createShallow(seed);
    for(const fixed of [false,true]){
      state.bridge=fixed;
      const map=mineDistrict(state),r=map.rooms.find(r=>r.id==="ford")!;
      const bot="bot_"+(seed%4+1);
      const idle=itinerary(map,"ford",bot,0,100);
      assert.deepEqual(idle.to,idle.from);
      assert.ok(idle.from.x<r.x-3*r.rx/7);
      for(const other of fixed?["fork","west"]:["fork"]){
        const arrival=itinerary(map,other,bot,0,100,"ford");
        const exit=itinerary(map,"ford",bot,0,100,other);
        assert.deepEqual(arrival.to,idle.from);
        assert.deepEqual(exit.from,idle.from);
        for(const trip of [arrival,exit]){
          let crossed=false;
          for(let t=0;t<=100;t++){
            const p=trackAt(trip,t);
            if(Math.abs(p.z-r.z)<=r.rz&&Math.abs(p.x-r.x)<2.25*r.rx/7){
              assert.equal(p.z,r.z);
              crossed=true;
            }
          }
          assert.equal(crossed,other==="west");
        }
      }
    }
  }
});

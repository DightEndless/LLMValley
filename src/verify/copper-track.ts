import {test} from "node:test";
import assert from "node:assert/strict";
import {copperLayout,trackAt} from "../core/copper-track.ts";

test("同一周期复用布局，过道随周期刷新",()=>{
  for(let seed=0;seed<200;seed++){
    const layout=copperLayout(seed,1);
    assert.deepEqual(layout,copperLayout(seed,1));
    assert.notDeepEqual(layout,copperLayout(seed,6));
  }
});
test("采矿后原地等待，返程经铁轨，重载时按游戏时间定位",()=>{
  const from={x:28,z:3.18},to={x:7,z:5};
  const trip={from,to,start:300,end:315,work:false};
  for(let time=300;time<=315;time+=.25){
    const p=trackAt(trip,time);
    assert.deepEqual(p,trackAt(JSON.parse(JSON.stringify(trip)),time));
    if(p.x<28)assert.equal(p.z,5);
  }
  assert.equal(trackAt(trip,315).walking,false);
  const dig={...trip,from:to,to:from,work:true};
  assert.deepEqual(trackAt(dig,304),trackAt({...trip,to:from},316));
});

import test from "node:test";
import assert from "node:assert/strict";
import {createTown} from "../core/new-town.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {reflectSelf,recall,profile} from "../core/growth.ts";
import {recordToday} from "../core/memory.ts";
import {buildSystemPrompt} from "../agent/context.ts";

test("通信关系随居民存读，单人跨次元，多人独立",()=>{
  const single=createTown({driverMode:"fake",residents:[{name:"小奇"}]});
  if(!single.ok) throw Error(single.error);
  assert.equal(single.world.bots.get("bot_1")!.persona.userBond,"用户与 AI");
  const pair=createTown({driverMode:"fake",residents:[{name:"小奇",persona:{userBond:"以前的同桌"}},{name:"小文"}]});
  if(!pair.ok) throw Error(pair.error);
  const world=deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(pair.world))));
  const first=world.bots.get("bot_1")!, second=world.bots.get("bot_2")!;
  assert.equal(second.persona.userBond,"远方的朋友");
  for(const asSelf of [true,false]){
    assert.match(buildSystemPrompt(first,{asSelf}),/以前的同桌/);
    assert.doesNotMatch(buildSystemPrompt(second,{asSelf}),/以前的同桌/);
  }
});

test("七天同样钓鱼，动机不同，存读档不改变人设",()=>{
  const result=createTown({driverMode:"fake",residents:[{name:"小奇",persona:{wish:"去看海"}},{name:"小文"}]});
  if(!result.ok) throw Error(result.error);
  let state=result.world;
  for(let day=1;day<=7;day++){
    state.day=day;
    for(const b of state.bots.values()){
      b.todayLog=[];
      const t=(day-1)*1440+420;
      recordToday(b,t,"湖边钓到一条鱼");
      const args={kind:"自我认识",topic:"钓鱼",text:"我喜欢等鱼上钩",source:b.todayLog[0],motive:"谋生"};
      assert.equal(reflectSelf(b,day,t-1,{...args,motive:"自愿"}).ok,false);
      assert.equal(reflectSelf(b,day,t,args).ok,false);
      const chosen=b.name==="小奇"?{...args,kind:"习惯",text:"手头紧时去钓鱼"}:{...args,motive:"自愿"};
      assert.ok(reflectSelf(b,day,t,chosen).ok);
      assert.equal(reflectSelf(b,day,t,chosen).ok,false);
    }
    state=deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(state))));
  }
  const a=state.bots.get("bot_1")!,b=state.bots.get("bot_2")!;
  assert.match(recall(a,7,[]),/去看海/);
  assert.doesNotMatch(recall(a,7,[]),/喜欢/);
  assert.match(recall(b,7,[]),/喜欢/);
  assert.equal(profile(b,7).length,1);
  recordToday(a,480,"到了海边");
  assert.ok(reflectSelf(a,7,480,{source:"08:00 到了海边",kind:"愿望",topic:"最初的愿望",motive:"自愿",text:"海水真凉",end:"完成"}).ok);
  assert.doesNotMatch(recall(a,7,[]),/去看海/);
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {companionScene,recordMoment} from "./companion-scene.ts";
import type {Bot} from "../types.ts";

function pair(){
  const a={id:"a",position:{map:"lake"},currentAction:{type:"talk",desc:"给搭档远程传话",
    interaction:{kind:"talk",recipients:["b"]}}} as Bot;
  const b={id:"b",position:{map:"farm"}} as Bot;
  return {a,b,bots:new Map([[a.id,a],[b.id,b]])};
}
test("陪伴只记本人，每日保留一个情景名额，存档恢复不重复",()=>{
  const {a}=pair();
  a.memory=[];
  assert.equal(recordMoment(a,500,"poke"),false);
  assert.equal(recordMoment(a,501,"pat"),true);
  assert.equal(recordMoment(a,502,"hug"),false);
  const back=structuredClone(a);
  assert.equal(recordMoment(back,503,"pat"),false);
  assert.equal(recordMoment(back,504,"flower"),true);
  assert.equal(recordMoment(back,505,"umbrella"),false);
  assert.equal(back.memory.length,2);
  back.todayLog=[];
  assert.equal(recordMoment(back,506,"pat"),true);
});
test("远程传话两端各自接听，不打断工作或睡眠",()=>{
  const {a,b,bots}=pair();
  assert.deepEqual(companionScene(bots,a),{activity:"phone",peer:"b",speaking:true});
  assert.deepEqual(companionScene(bots,b),{activity:"phone",peer:"a",speaking:false});
  b.currentAction={...a.currentAction!,type:"water",interaction:undefined};
  assert.equal(companionScene(bots,b).activity,"water");
  b.asleep=true;
  assert.equal(companionScene(bots,b).activity,"sleep");
});
test("交谈双方换位，只有相同钓点才合景",()=>{
  const {a,b,bots}=pair();
  b.position.map="lake";
  a.currentAction!.desc="和邻居说话";
  assert.equal(companionScene(bots,b).activity,"talk");
  b.currentAction={...a.currentAction!,interaction:{kind:"talk",recipients:["a"],threadId:"t",text:"好",tone:"friendly"}};
  a.currentAction=undefined;
  assert.equal(companionScene(bots,b).speaking,true);
  assert.equal(companionScene(bots,a).peer,"b");
  a.currentAction={...b.currentAction,type:"fish",interaction:undefined,target:"north"};
  b.currentAction={...a.currentAction,target:"south"};
  assert.equal(companionScene(bots,b).peer,null);
  b.currentAction.target="north";
  assert.equal(companionScene(bots,b).peer,"a");
});
import {buildLiveContext} from "../agent/context.ts";
import {deserializeWorld,serializeWorld} from "../core/save.ts";
import {GameWorld,DAY_END} from "../core/world.ts";
import {makeWorld} from "../data/init-world.ts";
import {DAY_START,MINUTES_PER_DAY} from "../types.ts";

test("陪伴随存档进入决策和日记，跨日重置，旧档不带未来互动",async()=>{
  const raw=makeWorld({botPersona:{name:"小深",background:"种地",traits:[],speechStyle:"温和",likes:[],dislikes:[]}});
  raw.queue=[{type:"day_end",at:DAY_END,day:1}];
  const options={agent:async()=>({nextWakeIn:720})};
  const world=new GameWorld(raw,options);
  const snapshot=()=>JSON.parse(JSON.stringify(serializeWorld(world)));
  const before=snapshot();
  const bot=world.bots.get("bot_1")!;
  assert.ok(recordMoment(bot,world.time,"flower"));
  const loaded=new GameWorld(deserializeWorld(snapshot()),options);
  const resident=loaded.bots.get(bot.id)!;
  assert.match(buildLiveContext(resident,loaded),/玩家送了我一朵花/);
  assert.equal(recordMoment(resident,loaded.time,"flower"),false);
  while((loaded.nextStepAt??Infinity)<=MINUTES_PER_DAY+DAY_START)assert.ok(await loaded.step());
  const events = resident.diary[0]?.events;
  assert.ok(events);
  assert.match(events.join(" "),/玩家送了我一朵花/);
  assert.ok(recordMoment(resident,loaded.time,"flower"));
  const old=new GameWorld(deserializeWorld(before),options);
  assert.doesNotMatch(buildLiveContext(old.bots.get(bot.id)!,old),/玩家送了我一朵花/);
});

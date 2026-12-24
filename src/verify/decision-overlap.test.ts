import {test} from "node:test";
import assert from "node:assert/strict";
import {makeWorld} from "../data/init-world.ts";
import {GameWorld,ActionPlan} from "../core/world.ts";
import {toolTalk} from "../agent/tools.ts";
import {finishInteraction} from "../core/town-life.ts";
import {npcPose} from "../core/npcs.ts";
import {makeAgentRunner} from "../agent/loop.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";

for(const interrupted of [false,true]) test("心声等待末步完成，读档后中断="+interrupted,async()=>{
  const world=new GameWorld(fresh(),{agent:async(_b,_w,plan)=>{
    plan.push({type:"idle",minutes:5});
    plan.push({type:"idle",minutes:10});
    return {aside:"捡到木材了"};
  }});
  await world.thinkFor("bot_1");
  assert.equal(world.userChats?.length??0,0);
  const loaded=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))),{agent:async()=>({})});
  await loaded.step();
  assert.equal(loaded.userChats?.length??0,0);
  const last=loaded.queue.find(e=>e.type==="action_done");
  assert.ok(last?.type==="action_done");
  last.action.interrupted=interrupted;
  await loaded.step();
  assert.deepEqual((loaded.userChats??[]).map(m=>m.at),interrupted?[]:[375]);
});

function fresh(){
  const raw=makeWorld({botPersona:{name:"禾",traits:[],background:"",speechStyle:"",likes:[],dislikes:[]}});
  raw.queue=[];
  return raw;
}

for(const mode of ["ready","late","reload","interrupted","away","question","preview"]){
  test("NPC casual "+mode,async()=>{
    const world=new GameWorld(fresh(),{agent:async()=>({})});
    const bot=world.bots.get("bot_1")!,npc=world.npcs.get("npc_01")!;
    const plan=new ActionPlan(world.time);
    plan.push({type:"idle",minutes:10});
    bot.position={...npcPose(npc,plan.cursor)};
    const gate=Promise.withResolvers<void>();
    let calls=0;
    const caller=async()=>{calls++;await gate.promise;return {content:"风从海湾吹来了",toolCalls:[]};};
    const ctx={world,bot,plan,casualCaller:mode==="preview"?undefined:caller,casualPreview:mode==="preview"};
    const out=toolTalk(ctx,{to:[npc.id],text:mode==="question"?"种子多少钱？":"早啊",casual:true},caller);
    if(mode==="question"){
      assert.ok(out instanceof Promise);
      gate.resolve();
      assert.ok((await out).ok);
      return;
    }
    assert.ok(!(out instanceof Promise)&&out.ok);
    assert.equal(calls,mode==="preview"?0:1);
    if(mode==="preview")return;
    if(mode==="ready")gate.resolve();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(world.recentDialogues.length,0);
    world.time=plan.cursor;
    const action=mode==="reload"?structuredClone(plan.actions.at(-1)!):plan.actions.at(-1)!;
    action.position=bot.position;
    if(mode==="interrupted")action.interrupted=true;
    if(mode==="away")action.position={map:"farm",x:99,y:99};
    finishInteraction(world,bot,action);
    const before=structuredClone(world.recentDialogues);
    gate.resolve();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(world.recentDialogues,before);
    assert.equal(before.length,["interrupted","away"].includes(mode)?0:2);
    assert.equal(before.some(d=>d.text==="风从海湾吹来了"),mode==="ready");
  });
}

test("预想跨越短动作，普通接话后仅提交一次",async()=>{
  const raw=fresh(),bot=raw.bots.get("bot_1")!;
  for(const at of [365,395]){
    const action={type:"idle" as const,startedAt:at===365?360:365,until:at,energyCost:0,desc:"等候"};
    raw.queue.push({type:"action_done",at,bot:bot.id,action});
    if(at===365)bot.currentAction=action;
  }
  raw.queue.push({type:"wakeup",bot:bot.id,at:400});
  let calls=0;
  const world=new GameWorld(raw,{lookaheadMinutes:15,agent:makeAgentRunner({llm:async()=>{
    calls++;
    return {content:null,toolCalls:[{name:"done",id:"1",arguments:{next_wake_in:30}}]};
  }})});
  assert.equal(world.nextStepAt,365);
  await world.step();
  await world.step();
  assert.equal(world.time,385);
  world.socialUpdate(bot.id);
  await world.step();
  await world.step();
  assert.equal(calls,1);
});

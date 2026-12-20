import assert from "node:assert/strict";
import { test } from "node:test";
import { makeWorld } from "../data/init-world.ts";
import { remember } from "../core/memory.ts";
import { captureDayPrefix } from "../core/day-prefix.ts";
import { recordCommitment } from "../core/commitments.ts";
import { GameWorld, ActionPlan } from "../core/world.ts";
import { buildContext } from "../agent/context.ts";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { consolidateNightlyNotes } from "../core/notes.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { appendUserChat, appendBotReply, consumeUnreadUserMessages } from "../core/comm.ts";

const opts = {agent:async()=>({nextWakeIn:720})};
function fresh() {
  return new GameWorld(makeWorld({botPersona:{name:"小禾",background:"",traits:[],likes:[],dislikes:[],speechStyle:""}}),opts);
}
function turn(world:GameWorld,chatOnly=true) {
  return {world,bot:world.bots.get("bot_1")!,plan:new ActionPlan(world.time,240),chatOnly};
}

test("跨日目标及重要往事，约定以实时状态为准",async()=>{
  const w=fresh(), t=turn(w,false), b=t.bot;
  const goal=(action:string)=>executeTool(t,"personal_goal",{action,title:"建工坊",next:"攒铁矿"});
  assert.ok(goal("start").ok);
  assert.equal(goal("start").ok,false);
  remember(b,w.time,"瓦特送的旧图纸",9);
  for(let i=0;i<130;i++)remember(b,w.time,"劳动"+i,3);
  assert.equal(b.memory.length,100);
  assert.equal(b.memory.at(-1)?.text,"劳动129");
  await w.step();
  while(w.day===1)assert.ok(await w.step());
  const r=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),opts);
  const u=turn(r,false);
  captureDayPrefix(u.bot,r);
  recordCommitment(r,u.bot,{id:"npc_06",name:"瓦特"},{text:"修磨坊",createdDay:r.day,dueDay:r.day+1});
  const live=buildContext(u.bot,r);
  assert.match(live,/我的长期目标】.*攒铁矿/);
  assert.match(live,/想起的往事.*瓦特送的旧图纸/);
  assert.match(live,/当前未完约定.*\n.*修磨坊/);
  assert.ok(executeTool(u,"complete_commitment",{id:u.bot.commitments[0]!.id}).ok);
  assert.match(buildContext(u.bot,r),/当前未完约定.*\n无/);
  assert.ok(executeTool(u,"personal_goal",{action:"update",next:"买机器"}).ok);
  assert.equal(u.bot.personalGoal?.next,"买机器");
  assert.ok(executeTool(u,"personal_goal",{action:"finish"}).ok);
  assert.equal(u.bot.personalGoal,undefined);
  assert.ok(goal("drop").ok);
});

test("食谱不随接线消失，查询不消费材料，两仓能查尾项",()=>{
  const w=fresh(), t=turn(w), b=t.bot;
  b.learnedRecipes=["cheese_gratin","omelette"];
  b.bag=[{id:"broccoli",kind:"crop",name:"西兰花",count:2}];
  assert.match(buildContext(b,w),/奶酪焗时蔬/);
  w.farmUpgrades.push("workshop");
  w.farm.machines=[{id:"m",kind:"auto_cooker",location:"workshop"}];
  const mark=(i:number)=>({id:"stock"+i,name:"样本"+i,kind:"crop",count:1});
  Object.assign(w.automation,{siloBuilt:true,siloTier:3,hubLevel:1,inputBin:Array.from({length:13},(_,i)=>mark(i+1)),outputBin:[mark(14)]});
  const line=executeTool(turn(w,false),"craft",{action:"line",target:"m",item:"农家煎蛋卷",to:"shipping_bin"});
  assert.ok(line.ok,String(line.error));
  const before=JSON.stringify([b.bag,w.farm.pantry,w.automation]);
  for(const chatOnly of [true,false]){
    assert.match(buildContext(b,w,{chatOnly}),/奶酪焗时蔬/);
    assert.match(JSON.stringify(executeTool(turn(w,chatOnly),"look",{topic:"recipes"})),/奶酪焗时蔬/);
    assert.match(JSON.stringify(executeTool(turn(w,chatOnly),"look",{topic:"workshop"})),/样本13.*样本14/);
  }
  assert.equal(JSON.stringify([b.bag,w.farm.pantry,w.automation]),before);
});

test("后台对话中明确答应才产生玩家约定",async()=>{
  const agent=makeAgentRunner({llm:async()=>({content:"",toolCalls:[
    {id:"1",name:"reply_user",arguments:{text:"好，明天去看。",commitment:"检查奶酪机",due_days:1}},
    {id:"2",name:"done",arguments:{summary:"已回应"}},
  ]})});
  const world=new GameWorld(makeWorld({botPersona:{name:"小禾",background:"",traits:[],likes:[],dislikes:[],speechStyle:""}}),{agent});
  world.deliverUserMessage("bot_1",{text:"有空看看奶酪机？"});
  await world.chatFor("bot_1",{background:true});
  const bot=world.bots.get("bot_1")!;
  assert.equal(bot.commitments[0]?.dueDay,world.day+1);
  assert.match(buildContext(bot,world),/对玩家的约定】检查奶酪机/);
  const report=turn(world,false);
  report.plan.push({type:"talk",minutes:5,desc:"闲聊"});
  const task=bot.commitments[0]!;
  assert.ok(executeTool(report,"reply_user",{text:"看过了",completed_id:task.id}).ok);
  assert.equal(task.done,false);
  const action=report.plan.actions.at(-1)!;
  world.queue=[];
  world.schedule({type:"action_done",at:action.until,action,bot:bot.id});
  await world.step();
  assert.equal(task.done,true);
  assert.equal(world.userChats.at(-1)?.text,"看过了");
});

test("追问过去聊天时上下文要求先查原话",()=>{
  const w=fresh(), b=w.bots.get("bot_1")!;
  const msg={id:"u",seq:1,botId:b.id,role:"user" as const,sender:"玩家",source:"web",text:"昨天我托你查看蓝风铃，记得当时说什么吗？",at:w.time,realAt:Date.now()};
  w.userChats.push(msg);
  assert.ok(buildContext(b,w,{chatOnly:true,incomingUserMessages:[msg]}).includes("先用 look(topic=chat"));
});

test("跨日读档后能查原话、唤起手记、履约，不混入他人消息",async()=>{
  const w=fresh(), t=turn(w), b=t.bot;
  b.knowledge.add("book:watt-workshop");
  consolidateNightlyNotes(w,b);
  appendUserChat(w,b.id,{text:"去看蓝风铃"});
  assert.ok(executeTool(t,"reply_user",{text:"明天去",commitment:"查看蓝风铃",due_days:1}).ok);
  for(let i=0;i<5;i++){
    appendUserChat(w,b.id,{text:"最近如何"});
    appendBotReply(w,b,"还好");
  }
  consumeUnreadUserMessages(w,b.id);
  while(w.day===1)assert.ok(await w.step());
  const restored=new GameWorld(deserializeWorld(structuredClone(serializeWorld(w))),opts);
  const next=turn(restored);
  appendUserChat(restored,"bot_2",{text:"蓝风铃私事"});
  const incoming=appendUserChat(restored,b.id,{text:"料理机怎么接？"});
  const context=buildContext(next.bot,restored,{chatOnly:true,incomingUserMessages:[incoming]});
  assert.match(context,/先给终点定去向/);
  assert.match(buildContext(next.bot,restored),/对玩家的约定】查看蓝风铃/);
  const result=JSON.stringify(executeTool(next,"look",{topic:"chat",keyword:"蓝风铃"}));
  assert.match(result,/去看蓝风铃/);
  assert.doesNotMatch(result,/私事/);
  assert.equal(next.bot.commitments.length,1);
  assert.equal(next.bot.commitments[0]?.playerRequest,"去看蓝风铃");
  assert.ok(executeTool(turn(restored,false),"complete_commitment",{id:next.bot.commitments[0]!.id}).ok);
  assert.doesNotMatch(buildContext(next.bot,restored),/对玩家的约定】查看蓝风铃/);
});

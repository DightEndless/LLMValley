import assert from "node:assert/strict";
import {test} from "node:test";
import {makeWorld,makeBot} from "../data/init-world.ts";
import {GameWorld,ActionPlan} from "../core/world.ts";
import {makeAgentRunner,activeToolSchemas} from "../agent/loop.ts";
import {executeTool} from "../agent/tools.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {observeJointWork,plansFor} from "../core/joint-plans.ts";
import {toRenderWorld} from "../render/export-state.ts";
import {buildLiveContext} from "../agent/context.ts";
import {journalHTML} from "../../client/modules/ui/plan-journal.ts";

const persona={name:"小禾",background:"",traits:[],speechStyle:"自然",likes:[],dislikes:[]};
const options={agent:async()=>({nextWakeIn:720}),lookaheadMinutes:0};
function fresh(){
  const d=makeWorld({botPersona:persona});
  d.queue=[];
  d.npcs.clear();
  for(const [id,name] of [["b","阿青"],["c","小林"]])d.bots.set(id,makeBot({id,persona:{...persona,name}}));
  for(const bot of d.bots.values()){
    bot.bag=[{id:"wood",name:"木材",kind:"material",count:8}];
    bot.position={map:"house",x:13,y:2};
  }
  return new GameWorld(d,options);
}
function call(w:GameWorld,id:string,args:Record<string,unknown>,ok=true){
  const bot=w.bots.get(id)!;
  const r=executeTool({world:w,bot,plan:new ActionPlan(w.time)},"joint_plan",args);
  assert.equal(r.ok,ok,JSON.stringify(r));
}
async function work(w:GameWorld,id:string,task:string,count:number){
  const plan=new ActionPlan(w.time),bot=w.bots.get(id)!;
  const r=executeTool({world:w,bot,plan},task,{item:"木材",count});
  assert.ok(r.ok,JSON.stringify(r));
  for(const action of plan.actions)w.schedule({type:"action_done",bot:id,at:action.until,action});
  while(w.queue[0]&&w.queue[0].at<=plan.cursor)await w.step();
  return plan.actions.at(-1)!;
}
const proposal={action:"propose",title:"准备修围栏",with:["b"],next:"先备木材",steps:[
  {who:"小禾",task:"store",item:"木材",count:3},{who:"b",task:"take",item:"wood",count:2,after:[1]}]};
test("真正存取箱接力：提前取不算、部分交付、去重、读档、通知、全员收尾",async()=>{
  let w=fresh();call(w,"bot_1",proposal);
  const ref={id:w.townLife.jointPlans![0]!.id,revision:1};
  const current=()=>w.townLife.jointPlans![0]!;
  call(w,"c",{...ref,action:"accept"},false);
  call(w,"b",{...ref,action:"accept"});
  await work(w,"bot_1","store",1);
  await work(w,"b","take",1);
  assert.deepEqual(current().steps.map(s=>s.done),[1,0]);
  const act=await work(w,"bot_1","store",2);
  observeJointWork(w,w.bots.get("bot_1")!,act);
  assert.match(buildLiveContext(w.bots.get("b")!,w),/现在可接手/);
  assert.equal(plansFor(w,"c").length,0);
  w=new GameWorld(deserializeWorld(serializeWorld(w)),options);
  assert.ok(plansFor(w,"b")[0].steps[1].ready);
  call(w,"b",{...ref,action:"finish"},false);
  await work(w,"b","take",2);
  call(w,"b",{...ref,action:"finish"});
  assert.equal(current().state,"active");
  call(w,"bot_1",{...ref,action:"finish"});
  assert.equal(current().state,"completed");
  const view=toRenderWorld(w).bots.find(b=>b.id==="b")!;
  assert.match(journalHTML(view,w.day),/往日计划与约定/);
});
test("只定共同愿望、重新协商、暂停与退出均由本人决定",async()=>{
  const w=fresh();
  call(w,"bot_1",{action:"propose",title:"一起养鸡",with:["b","c"]});
  const p=w.townLife.jointPlans![0]!;
  const ref={id:p.id,revision:1};
  call(w,"b",{...ref,action:"revise",next:"先备木材",steps:proposal.steps});
  call(w,"c",{...ref,action:"accept"},false);
  ref.revision++;
  call(w,"c",{...ref,action:"accept"});
  assert.equal(p.state,"invited");
  call(w,"bot_1",{...ref,action:"accept"});
  call(w,"c",{...ref,action:"pause"});
  await work(w,"bot_1","store",3);
  assert.equal(p.steps[0].done,0);
  call(w,"b",{...ref,action:"resume"},false);
  call(w,"c",{...ref,action:"resume"});
  call(w,"b",{...ref,action:"leave"});
  assert.equal(p.state,"closed");
});
test("并行贡献和前置条件，禁止自引用、越权、重复使用同一批",async()=>{
  const w=fresh();
  call(w,"bot_1",{...proposal,steps:[{...proposal.steps[0],after:[1]}]},false);
  const steps=[proposal.steps[0],{...proposal.steps[0],who:"b"},{...proposal.steps[1],after:[1,2]}];
  for(const title of ["鸡舍","牛棚"]){
    call(w,"bot_1",{...proposal,title,steps});
    call(w,"b",{id:w.townLife.jointPlans!.at(-1)!.id,revision:1,action:"accept"});
  }
  const act=await work(w,"bot_1","store",3);
  observeJointWork(w,w.bots.get("bot_1")!,act);
  assert.deepEqual(plansFor(w,"b").map(p=>p.steps[0].done),[3,0]);
  assert.equal(plansFor(w,"b")[0].steps[2].ready,false);
  await work(w,"b","store",3);
  assert.equal(plansFor(w,"b")[0].steps[2].ready,true);
});
test("跨日接力：交付后隔日接手，改下一步不清除完成记录",async()=>{
  const w=fresh();
  call(w,"bot_1",proposal);
  const p=w.townLife.jointPlans![0]!;
  const ref={id:p.id,revision:1};
  call(w,"b",{...ref,action:"accept"});
  await work(w,"bot_1","store",3);
  w.schedule({at:1320,type:"day_end",day:1});
  while(w.day===1) assert.ok(await w.step());
  assert.equal(w.day,2);
  assert.ok(plansFor(w,"b")[0].steps[1].ready);
  call(w,"b",{...ref,action:"revise",next:"去农舍取木材"});
  ref.revision++;
  call(w,"bot_1",{...ref,action:"accept"});
  assert.equal(p.steps[0].done,3);
  await work(w,"b","take",2);
  assert.equal(p.steps[1].done,2);
});

test("手账不带私人便笺、玩家原信或草稿，标题按纯文本展示",()=>{
  const w=fresh(),b=w.bots.get("bot_1")!;
  b.pocketNote="PRIVATE_NOTE";
  b.personalGoal={title:"<img onerror=oops>",next:"去看小鸡",startedDay:1,updatedDay:1};
  b.commitments.push({id:"a",withId:"user",withName:"玩家",text:"明天去镇上",playerRequest:"PRIVATE_MESSAGE",done:false,createdDay:1,dueDay:2});
  const view=toRenderWorld(w).bots[0]!;
  const html=journalHTML(view,1);
  assert.match(html,/&lt;img/);
  assert.match(html,/明天去镇上/);
  assert.doesNotMatch(html,/PRIVATE_|<img/);
  assert.doesNotMatch(JSON.stringify(view.planJournal),/PRIVATE_/);
});

test("生活轮能发起和回应，玩家聊天轮与单居民不提供共同计划工具",async()=>{
  const w=fresh();
  const allowed=(chat:boolean)=>activeToolSchemas(w,chat).some(t=>t.function.name==="joint_plan");
  assert.ok(allowed(false)&&!allowed(true));
  const agent=makeAgentRunner({llm:async({messages,tools},{bot})=>{
    assert.ok((tools as Array<{function:{name:string}}>).some(t=>t.function.name==="joint_plan"));
    const first=bot.id==="bot_1";
    if(!first)assert.match(JSON.stringify(messages),/准备修围栏/);
    return {content:null,toolCalls:[
      {id:"plan",name:"joint_plan",arguments:first?proposal:{action:"accept",revision:1,id:w.townLife.jointPlans![0]!.id}},
      {id:"done",name:"done",arguments:{summary:"已商量"}}
    ]};
  }});
  for(const id of ["bot_1","b"])await agent(w.bots.get(id)!,w,new ActionPlan(w.time),{});
  assert.equal(w.townLife.jointPlans![0]!.state,"active");
  const solo=fresh();
  solo.bots.delete("b");solo.bots.delete("c");
  assert.ok(!activeToolSchemas(solo,false).some(t=>t.function.name==="joint_plan"));
});

test("交接阶段修订留痕，拒绝后不再记功，旧版本不能替新版本确认",async()=>{
  const w=fresh();call(w,"bot_1",proposal);
  const p=w.townLife.jointPlans![0]!;
  const ref={id:p.id,revision:p.revision};
  call(w,"b",{...ref,action:"accept"});
  await work(w,"bot_1","store",2);
  call(w,"b",{...ref,action:"revise",steps:[{who:"b",task:"take",item:"木材",count:2}],next:"先拿两块试试"});
  assert.match(JSON.stringify(p.history),/上阶段记录.*2\/3/);
  call(w,"bot_1",{...ref,action:"accept"},false);
  call(w,"bot_1",{id:p.id,revision:2,action:"decline"});
  await work(w,"b","take",2);
  assert.equal(p.steps[0].done,0);
});

test("本轮已排定动作后允许 finish 确认达标目标，仍拦截 propose 等变更",async()=>{
  const w=fresh();call(w,"bot_1",proposal);
  const p=w.townLife.jointPlans![0]!;
  const ref={id:p.id,revision:p.revision};
  call(w,"b",{...ref,action:"accept"});
  await work(w,"bot_1","store",3);
  await work(w,"b","take",2);
  call(w,"b",{...ref,action:"finish"});
  const plan=new ActionPlan(w.time),bot=w.bots.get("bot_1")!;
  const act=executeTool({world:w,bot,plan},"store",{item:"木材",count:1});
  assert.ok(act.ok && plan.elapsed>0);
  const blocked=executeTool({world:w,bot,plan},"joint_plan",{action:"propose",title:"另起计划",with:["b"]});
  assert.equal(blocked.ok,false);
  const finished=executeTool({world:w,bot,plan},"joint_plan",{...ref,action:"finish"});
  assert.equal(finished.ok,true,JSON.stringify(finished));
  assert.equal(p.state,"completed");
});

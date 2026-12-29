import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { delegateResident, stopDelegates, type ServerState } from "../server/web.ts";
import { GameWorld } from "../core/world.ts";
import { createTown } from "../core/new-town.ts";
import { codexArgs } from "../server/codex-turn.ts";
import { serializeWorld, deserializeWorld } from "../core/save.ts";

test("Codex 委派只保存驱动偏好，CLI 使用临时会话和本机 MCP",()=>{
  const town=createTown({driverMode:"fake",residents:[{name:"小深",assistantDriver:"codex"}]});
  if (!town.ok) throw Error(town.error);
  const bot=deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(town.world)))).bots.get("bot_1")!;
  assert.equal(bot.assistantDriver,"codex");
  assert.equal(bot.waitForAssistant,true);
  const args=codexArgs("http://127.0.0.1:4567/mcp");
  for(const option of ["--ignore-user-config","--ephemeral","read-only",'forced_login_method="chatgpt"'])
    assert.ok(args.includes(option));
  assert.throws(()=>codexArgs("https://example.org/mcp"));
});
import { residentEndpoint } from "../server/resident-mcp.ts";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("Claude Code 插件与短访配置：按需连接，放弃与开工均交还居民",async t=>{
  const plugin=JSON.parse(readFileSync("plugins/valley/.claude-plugin/plugin.json","utf8"));
  assert.equal(plugin.name,"llm-valley");
  assert.match(readFileSync("plugins/valley/skills/valley-resident/SKILL.md","utf8"),/^name: valley-resident\s*$/m);
  const config=JSON.parse(readFileSync("plugins/claude-visit.json","utf8")).mcpServers.valley;
  assert.equal(config.type,"stdio");
  assert.equal(config.command,"node");
  assert.deepEqual(config.args,["src/server/valley-visit.ts"]);
  assert.deepEqual(config.env,{VALLEY_MCP_URL:"${VALLEY_MCP_URL}",VALLEY_MCP_TOKEN:"${VALLEY_MCP_TOKEN}"});
  const world=fixture(["小深"]);
  const ep=residentEndpoint({world,currentSlot:"test",running:true,started:true},"test","bot_1","fixture");
  let requests=0;
  const host=createServer((req,res)=>{requests++;void ep.handle(req,res)});
  await new Promise<void>(ok=>host.listen(0,"127.0.0.1",ok));
  const addr=host.address();
  if(!addr || typeof addr==="string") throw Error();
  const c=new Client({name:"test",version:"1"});
  t.after(async()=>{await c.close();ep.close();host.close()});
  await c.connect(new StdioClientTransport({command:process.execPath,args:config.args,
    env:{VALLEY_MCP_URL:"http://127.0.0.1:"+addr.port+"/mcp",VALLEY_MCP_TOKEN:"fixture"}}));
  assert.deepEqual((await c.listTools()).tools.map(t=>t.name),["valley_visit_resident"]);
  assert.equal(requests,0);
  const call=async(action:string,args={})=>{
    const r=await c.callTool({name:"valley_visit_resident",arguments:{action,args}});
    assert.ok(!r.isError,JSON.stringify(r.content));
    return JSON.parse((r.content as {text:string}[])[0]!.text);
  };
  assert.ok((await call("enter")).actions.includes("plant"));
  assert.equal((await call("help",{name:"plant"})).name,"valley_plant");
  await call("write_note",{title:"测试",content:"不保留"});
  await call("leave");
  assert.equal(world.residentOnline("bot_1"),false);
  assert.equal(world.bots.get("bot_1")!.notes?.length??0,0);
  await call("enter");
  const tick=setInterval(()=>void world.step(),30);
  try {assert.equal((await call("done",{note:"明天见"})).status,"执行中")}
  finally {clearInterval(tick)}
  assert.equal(world.bots.get("bot_1")!.pocketNote,"明天见");
  assert.equal(world.residentOnline("bot_1"),false);
});

function fixture(names:string[]) {
  const town = createTown({driverMode:"fake",residents:names.map(name => ({name,assistantDriver:"agy"}))});
  if (!town.ok) throw Error(town.error);
  return new GameWorld(town.world,{agent:async () => assert.fail("internal fallback")});
}

test("三人同醒：旧驱动迟交不得执行，断线和超时只停止当事人，重接恢复",async()=>{
  for(const fault of ["客户端响应超时","客户端已退出","迟交"]){
    const world=fixture(["小深","小言","小星"]);
    const state={world,currentSlot:"test",started:true,running:true} as ServerState;
    const gate=Promise.withResolvers<void>();
    let stale=0,fresh=0;
    const id="bot_1";
    const replace=()=>world.setResidentDriver(id,async()=>()=>{fresh++;return {nextWakeIn:120}});
    for(const peer of ["bot_2","bot_3"])world.setResidentDriver(peer,async()=>{
      gate.resolve();
      return ()=>({nextWakeIn:60,pocketNote:"照常出门"});
    });
    if(fault==="迟交")world.setResidentDriver(id,async()=>{
      await gate.promise;
      replace();
      return ()=>{stale++;return {nextWakeIn:60}};
    });
    else await delegateResident(state,id,"mock","http://127.0.0.1",false,async()=>{
      await gate.promise;
      throw Error(fault);
    });
    for(let n=0;n<30&&!world.bots.get("bot_3")!.pocketNote;n++)await world.step();
    if(fault!=="迟交"){
      assert.equal(state.delegates?.get(id)?.status,fault);
      assert.equal(state.turnEndpoints?.size,0);
      replace();
    }
    for(let n=0;n<100&&!fresh;n++)await world.step();
    assert.equal(stale,0);
    assert.equal(fresh,1);
    for(const peer of ["bot_2","bot_3"])assert.equal(world.bots.get(peer)?.pocketNote,"照常出门");
    stopDelegates(state);
  }
});

test("自动居民的报价、视觉和主动回信：演练不落档，提交不重复请求", async t => {
  const world = fixture(["小深"]);
  const bot = world.bots.get("bot_1")!;
  world.npcs.get("npc_02")!.position = bot.position = {map:"in_shop_general",x:7,y:7};
  bot.wallet=100;
  bot.todayLog=["06:00 在店里见到麦琪"];
  let calls=0, proactive=false;
  const draft: import("../server/resident-mcp.ts").DraftTurn = {
    ahead:false, compact:true, vision:true, proactive:()=>proactive, report:()=>{},
    context:{interrupted:"正好遇见麦琪"},
    npc:async()=>{ calls++; return {content:null,toolCalls:[{id:"1",name:"quote",arguments:{item:"海盐可颂",count:1}}]}; },
  };
  const ep=residentEndpoint({world,currentSlot:"test",running:true,started:true},"test",bot.id,"fixture",draft);
  const host=createServer((req,res)=>void ep.handle(req,res));
  await new Promise<void>(ok=>host.listen(0,"127.0.0.1",ok));
  const addr=host.address();
  if(!addr || typeof addr==="string") throw Error();
  const c=new Client({name:"test",version:"1"});
  t.after(async()=>{await c.close(); ep.close(); host.close()});
  await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+addr.port+"/mcp"),
    {requestInit:{headers:{Authorization:"Bearer fixture"}}}));
  const call=async(name:string,args:Record<string,unknown>={},fail=false)=>{
    const r=await c.callTool({name:"valley_"+name,arguments:args});
    assert.equal(!!r.isError,fail,JSON.stringify(r.content).slice(0,200));
    if(name==="see") assert.equal((r.content as {type:string}[])[1]?.type,"image");
    return fail ? null : JSON.parse((r.content as {text:string}[])[0]!.text);
  };
  assert.ok((await call("begin")).context.join("").includes("正好遇见麦琪"));
  await call("see",{mode:"2d"});
  await call("reflect_self",{kind:"心事",topic:"麦琪",text:"忘了问她什么时候开门",source:"06:00 在店里见到麦琪",motive:"其他"});
  assert.equal(bot.growth?.length??0,0);
  await call("reply_user",{text:"早安"},true);
  proactive=true;
  await call("reply_user",{text:"早安"});
  const answer=await call("talk",{to:["npc_02"],text:"海盐可颂多少钱？"});
  assert.equal(answer.报价?.总价G,28);
  await call("visit",answer.报价.visit);
  await call("done");
  assert.equal(bot.wallet,100);
  assert.equal(world.userChats.length,0);
  assert.ok(draft.intent);
  const result=await draft.intent(world,bot,world.decisionPlan());
  assert.ok(!result.recovery);
  assert.equal(calls,1);
  assert.equal(bot.wallet,72);
  assert.equal(bot.growth?.[0]?.topic,"麦琪");
  assert.equal(bot.bag.find(i=>i.name==="海盐可颂")?.count,1);
  assert.equal(world.userChats.length,1);
});

test("预想在唤醒时复用，不提前提交；撤销丢弃在途结果",async () => {
  for (const cancel of [false,true]) {
    const world = fixture(["小深"]);
    const bot = world.bots.get("bot_1")!;
    const gate = Promise.withResolvers<void>();
    let calls = 0;
    world.setResidentDriver(bot.id,async (view,signal,ahead) => {
      calls++;
      if (!ahead) return () => ({nextWakeIn:40});
      assert.notEqual(view,world);
      await gate.promise;
      assert.equal(signal.aborted,cancel);
      return () => ({pocketNote:"去海边"});
    });
    for (let i=0;i<100 && calls<2;i++) await world.step();
    assert.equal(calls,2);
    assert.equal(bot.pocketNote,undefined);
    if (cancel) world.setResidentDriver(bot.id);
    gate.resolve();
    const due = bot.nextWakeAt;
    for (let i=0;i<100 && bot.nextWakeAt===due;i++) await world.step();
    assert.equal(bot.pocketNote,cancel ? undefined : "去海边");
    assert.equal(calls,2);
  }
});

for(const mode of ["same","different","partial","watered","picked","halfPicked","machine"]) test(mode==="machine"?"同轮造炉后用预演编号投料":"提交时队友已操作田块："+mode,async t=>{
  const harvest=mode==="picked"||mode==="halfPicked";
  const same=mode!=="different", partial=mode==="partial", count=partial?2:4;
  const town = createTown({driverMode:"fake",initialFields:"tilled",initialSeason:"spring",
    residents:["小深"].map(name=>({name,assistantDriver:"agy"}))});
  if (!town.ok) throw Error(town.error);
  const world = new GameWorld(town.world,{agent:async()=>assert.fail("internal fallback")});
  const s = {world,currentSlot:"test",started:true,running:true} as ServerState;
  const server = createServer((req,res) => {
    const endpoint = s.turnEndpoints?.get(req.headers.authorization!);
    if (!endpoint) return res.writeHead(403).end();
    void endpoint.handle(req,res);
  });
  await new Promise<void>(ok => server.listen(0,"127.0.0.1",ok));
  t.after(()=>{stopDelegates(s); server.close();});
  const addr = server.address();
  if (!addr || typeof addr==="string") throw Error();
  const url = "http://127.0.0.1:"+addr.port+"/mcp";
  const bot=world.bots.get("bot_1")!;
  const before=structuredClone(bot.bag);
  const {resolveFieldPlots}=await import("../core/farm-patches.ts");
  const field=resolveFieldPlots(world,bot,"1号田")!.plots;
  if(harvest)for(const p of field)p.crop={id:"parsnip",stage:4,daysWatered:4,plantedAt:0};
  if(mode==="machine")bot.bag=[
    {id:"copper_ore",name:"铜矿石",kind:"mineral",count:20},
    {id:"stone",name:"石头",kind:"material",count:20},
    {id:"coal",name:"煤炭",kind:"material",count:10}
  ];
  let ready=false;
  await delegateResident(s,bot.id,"mock",url,true,async(_,url,key)=>{
    const c=new Client({name:"fixture",version:"1"});
    try{
      await c.connect(new StreamableHTTPClientTransport(new URL(url),{requestInit:{headers:{Authorization:"Bearer "+key}}}));
      const call=async(name:string,args:Record<string,unknown>={})=>{
        const r=await c.callTool({name:"valley_"+name,arguments:args});
        assert.ok(!r.isError,JSON.stringify(r.content));
        return JSON.stringify(r.content);
      };
      await call("begin");
      if(mode==="machine"){
        const made=await call("craft",{action:"make",item:"熔炉"});
        const target=made.match(/machine_[a-f0-9]{6}/)?.[0];
        assert.ok(target,made);
        await call("craft",{action:"load",target,item:"铜矿石"});
        await call("done");
        ready=true;
        return;
      }
      if(harvest){
        await call("farm",{steps:[{action:"harvest",area:"1号田",count:2}]});
        if(mode==="picked"){
          await call("ship",{item:"防风草",count:1});
          await call("farm",{steps:[{action:"water",area:"1号田",count:1}]});
        }
        await call("done");
        for(const p of field.slice(0,mode==="picked"?2:1))delete p.crop;
        ready=true;
        return;
      }
      await call("farm",{steps:[{action:"plant",area:"1号田",count,seed:"防风草种子"},
        {action:"water",area:"1号田",count}]});
      await call("done");
      const {resolveFieldPlots}=await import("../core/farm-patches.ts");
      const target=resolveFieldPlots(world,bot,"1号田")!.plots.slice().sort((a,b)=>a.y-b.y||a.x-b.x);
      for(const plot of target.slice(0,partial?1:4)){
        plot.crop={id:same?"parsnip":"potato",stage:0,daysWatered:0,plantedAt:world.time};
        plot.wateredToday=partial||mode==="watered";
      }
      ready=true;
    }finally{await c.close()}
  });
  await world.step();
  assert.ok(ready,s.delegates?.get(bot.id)?.status);
  if(mode==="machine"){
    assert.equal(world.farm.machines?.length,1);
    assert.match(JSON.stringify(world.farm.machines),/copper/);
    return;
  }
  if(harvest){
    assert.ok(field.slice(2).every(p=>p.crop?.stage===4));
    assert.equal(field.filter(p=>!p.crop).length,2);
    if(mode==="picked"){
      assert.deepEqual(bot.bag,before);
      assert.match(bot.todayLog?.join("")??"",/跳过了这次出货/);
      assert.ok(field.slice(2).some(p=>p.wateredToday));
    }
    assert.equal(s.delegates?.get(bot.id)?.status.startsWith("计划未执行"),false);
    return;
  }
  if (!partial) assert.deepEqual(bot.bag,before);
  assert.equal(world.farm.plots.filter(p=>p.crop).length,count);
  assert.equal(world.farm.plots.filter(p=>p.wateredToday).length,same?count:0);
  const work=world.queue.flatMap(e=>e.type==="action_done"&&["plant","water"].includes(e.action.type)?[e.action.args?.count]:[]);
  assert.deepEqual(work,partial?[1,1]:mode==="same"?[4]:[]);
  assert.equal(s.delegates?.get(bot.id)?.status.startsWith("计划未执行"),!same);
});

test("外部暂停聊天只确认读到的消息，停止后保留未读",async t=>{
  const world=fixture(["小深"]);
  const s={world,currentSlot:"test",started:true,running:false} as ServerState;
  const host=createServer((req,res)=>{
    const ep=s.turnEndpoints?.get(req.headers.authorization!);
    if(ep) void ep.handle(req,res);
    else res.writeHead(403).end();
  });
  await new Promise<void>(ok=>host.listen(0,"127.0.0.1",ok));
  t.after(()=>{stopDelegates(s);host.close()});
  const addr=host.address();
  if(!addr || typeof addr==="string") throw Error();
  const id="bot_1", at=world.time;
  let rounds=0;
  await delegateResident(s,id,"mock","http://127.0.0.1:"+addr.port+"/mcp",false,async(_,url,key)=>{
    const c=new Client({name:"fixture",version:"1"});
    try {
      await c.connect(new StreamableHTTPClientTransport(new URL(url),{requestInit:{headers:{Authorization:"Bearer "+key}}}));
      assert.deepEqual((await c.listTools()).tools.map(x=>x.name).sort(),["valley_begin","valley_reply_user"]);
      await c.callTool({name:"valley_begin",arguments:{}});
      if(++rounds===1) world.deliverUserMessage(id,{text:"后来的一条"});
      await c.callTool({name:"valley_reply_user",arguments:{text:"收到"+rounds}});
      if(rounds===2) stopDelegates(s);
    } finally {await c.close()}
  });
  const first=world.deliverUserMessage(id,{text:"早安"});
  await world.processUserChatNow(id);
  assert.equal(first.delivered,true);
  await world.processUserChatNow(id);
  assert.equal(rounds,2);
  assert.deepEqual(world.userChats.filter(x=>x.role==="bot").map(x=>x.text),["收到1"]);
  assert.ok(!world.userChats.find(x=>x.text==="后来的一条")?.delivered);
  assert.equal(world.time,at);
  assert.equal(s.turnEndpoints?.size,0);
});

test("两个独立 HTTP MCP 会话跨日写日记，客户端退出不自动重试",async t => {
  const town = createTown({driverMode:"fake",initialFields:"tilled",initialSeason:"spring",
    residents:["小深","小克"].map(name=>({name,assistantDriver:"agy"}))});
  if (!town.ok) throw Error(town.error);
  const world = new GameWorld(town.world,{agent:async()=>assert.fail("internal fallback")});
  const s = {world,currentSlot:"test",started:true,running:true} as ServerState;
  const server = createServer((req,res) => {
    const endpoint = s.turnEndpoints?.get(req.headers.authorization!);
    if (!endpoint) return res.writeHead(403).end();
    void endpoint.handle(req,res);
  });
  await new Promise<void>(ok => server.listen(0,"127.0.0.1",ok));
  t.after(()=>{stopDelegates(s); server.close();});
  const addr = server.address();
  if (!addr || typeof addr==="string") throw Error();
  const url = "http://127.0.0.1:"+addr.port+"/mcp";
  let rejected = false;
  for (const bot of world.bots.values()) {
    assert.equal(bot.waitForAssistant,true);
    await delegateResident(s,bot.id,"mock",url,false,async (_,url,key) => {
      if (world.day>2) throw Error("客户端已退出");
      const c = new Client({name:"fixture",version:"1"});
      try {
        await c.connect(new StreamableHTTPClientTransport(new URL(url),{requestInit:{headers:{Authorization:"Bearer "+key}}}));
        if (bot.id==="bot_1") {
          const name = bot.name;
          const call = async (name:string,args:Record<string,unknown>={},failure=false) => {
            const response = await c.callTool({name:"valley_"+name,arguments:args});
            assert.equal(!!response.isError,failure,JSON.stringify(response.content).slice(0,300));
            return JSON.parse((response.content as {text:string}[])[0]!.text);
          };
          const names = (await c.listTools()).tools.map(t=>t.name);
          assert.ok(names.includes("valley_visit"));
          assert.ok(!names.includes("valley_plan") && !names.includes("valley_observe"));
          const begin = await call("begin");
          assert.match(begin.context.join(" "),/小深/);
          if (!begin.ahead) {
            const { initialMessages } = await import("../agent/loop.ts");
            const view = world.decisionView();
            const expected = initialMessages(view.bots.get(bot.id)!,view,view.decisionPlan(),{}).messages;
            assert.ok(JSON.stringify(begin.context)===JSON.stringify(expected.map(m=>m.content)), "内外决策上下文应一致");
          }
          const { activeToolSchemas } = await import("../agent/loop.ts");
          for (const schema of activeToolSchemas(world,false)) assert.ok(names.includes("valley_"+schema.function.name));
          if (world.day===2) assert.match(begin.context.join(" "),/小深1/);
          await call("talk",{to:["海克"]},true);
          if (world.day===1) {
            const steps = Array<string>(5).fill("防风草").map((crop,i)=>({
              action:"plant",area:i<4?"1号田":"2号田",seed:crop+"种子",count:1,
            }));
            const water = [{action:"water",area:"1号田",count:4},{action:"water",area:"2号田",count:1}];
            const partial = await call("farm",{steps:[steps[0],{...steps[1],seed:"不存在的种子"},...water]},true);
            assert.equal(partial.failedStep,2);
            assert.equal(partial.completed.length,1);
            await call("begin",{},true);
            const batch = await call("farm",{steps:[...steps.slice(1),...water]});
            assert.equal(batch.completed.length,6);
            assert.equal(world.farm.plots.filter(p=>p.crop).length,0);
          }
          await call("write_note",{title:"自述",content:name});
          assert.match(JSON.stringify(await call("read_note",{title:"自述"})),/小深/);
          await call("sleep",{aside:"明天去湖边看看。"});
          assert.equal((await call("done",{note:name,diary:name+world.day})).steps,world.day===1?10:3);
          await call("done",{},true);
          if (world.day===1) assert.equal(bot.notes?.length ?? 0,0);
          return;
        }
        const obs = await c.callTool({name:"valley_observe",arguments:{}});
        const {ticket,name} = JSON.parse((obs.content as {text:string}[])[0]!.text);
        assert.equal(name,bot.name);
        if (!rejected) {
          rejected = true;
          const bad = await c.callTool({name:"valley_plan",arguments:{ticket,
            steps:[{action:"go",place:"不存在的车站"}]}});
          assert.ok(!bad.isError);
          return;
        }
        if (world.day===1) assert.match(bot.todayLog?.join(" ") ?? "",/安排有变/);
        const result = await c.callTool({name:"valley_plan",arguments:{ticket,note:name,
          steps:[{action:"write_note",title:"自述",content:name},{action:"sleep",diary:name+world.day}]}});
        assert.ok(!result.isError);
      } finally { await c.close(); }
    },bot.id==="bot_1");
  }
  for (let i=0;i<2000 && world.day<4;i++) await world.step();
  assert.equal(world.day,4,JSON.stringify([world.time,world.queue[0],...s.delegates!.values()]));
  for (const bot of world.bots.values()) {
    const job = s.delegates!.get(bot.id)!;
    assert.equal(job.status,"客户端已退出");
    assert.equal(job.used,bot.id==="bot_1" ? 3 : 4);
    assert.equal(bot.pocketNote,bot.name);
    assert.equal(bot.diary[1]?.text,bot.name+"2");
    assert.ok(bot.notes?.length);
  }
  assert.ok(world.userChats.some(m=>m.role==="aside" && m.text==="明天去湖边看看。"));
  assert.ok(world.bots.get("bot_1")!.memory.some(m=>m.text.includes("防风草")));
  assert.equal(s.turnEndpoints?.size,0);
});

test("矿区行动尚未结算时不预读旧路线",async()=>{
  const world=fixture(["甲","乙","丙"]);
  const bot=world.bots.get("bot_3")!;
  world.queue=[];
  const calls:boolean[]=[];
  world.setResidentDriver(bot.id,async (_,signal,ahead)=>{
    calls.push(ahead);
    return ()=>({nextWakeIn:50});
  });
  const plan=world.decisionPlan();
  const meal=plan.push({type:"eat",minutes:5});
  const action=plan.push({type:"mine",target:"shallow_trip",minutes:15});
  bot.currentAction=meal;
  world.schedule({type:"action_done",at:meal.until,action:meal,bot:bot.id});
  world.schedule({type:"action_done",at:action.until,action,bot:bot.id});
  bot.nextWakeAt=action.until+1;
  world.schedule({type:"wakeup",at:bot.nextWakeAt,bot:bot.id});
  assert.equal(world.nextStepAt,meal.until);
  world.queue=world.queue.filter(e=>e.type!=="action_done"||e.action!==meal);
  bot.currentAction=action;
  assert.equal(world.nextStepAt,action.until);
  assert.deepEqual(calls,[]);
});

for (const changed of [false,true]) test("三居民：旧传话不阻塞预想，新传话废弃旧方案 "+changed, async()=>{
  const world=fixture(["甲","乙","丙"]);
  const bot=world.bots.get("bot_3")!;
  const start=world.time;
  world.queue=[];
  world.townLife.threads.push({id:"old",participants:["bot_1",bot.id],turns:[
    {at:start,speakerId:"bot_1",text:"早",tone:"friendly",map:"farm"}
  ]});
  world.townLife.socialInbox=[{threadId:"old",botId:bot.id,heardTurns:[0],at:start}];
  const calls:boolean[]=[];
  world.setResidentDriver(bot.id,async (_,signal,ahead)=>{
    calls.push(ahead);
    return ()=>({pocketNote:ahead?"预想":"新方案",nextWakeIn:50});
  });
  const action=world.decisionPlan().push({type:"idle",minutes:40});
  world.schedule({type:"action_done",at:action.until,action,bot:bot.id});
  bot.currentAction=action;
  bot.nextWakeAt=start+45;
  world.schedule({type:"wakeup",at:bot.nextWakeAt,bot:bot.id});
  await world.step();
  assert.deepEqual(calls,[true]);
  if(changed) {
    world.townLife.threads.at(-1)!.turns.push({at:start,speakerId:"bot_1",text:"回家",tone:"friendly",map:"farm"});
    world.townLife.socialInbox[0]!.heardTurns.push(1);
  }
  for(let i=0;i<15 && world.time<start+45;i++)await world.step();
  assert.deepEqual(calls,changed?[true,false]:[true]);
  assert.equal(bot.pocketNote,changed?"新方案":"预想");
});

test("连续来信合并补算，补算再次失效仍按时醒来",async()=>{
  const world=fixture(["小双"]),id="bot_1",calls:boolean[]=[];
  world.queue=[];
  world.setResidentDriver(id,async(_w,_s,ahead)=>{
    calls.push(ahead);
    return ()=>({nextWakeIn:30});
  });
  world.schedule({type:"wakeup",at:world.time+45,bot:id});
  await world.step();
  await new Promise(r=>setImmediate(r));
  world.socialUpdate(id);
  const start=world.time;
  world.time++;
  world.socialUpdate(id);
  await world.step();
  assert.equal(world.time,start+4);
  assert.deepEqual(calls,[true,true]);
  await new Promise(r=>setImmediate(r));
  world.socialUpdate(id);
  await world.step();
  assert.deepEqual(calls,[true,true,false]);
  assert.equal(world.time,start+45);
});

for(const mode of ["电视","逐步下矿","批量下矿","AGY分段","AGY传话","钱包"])test("HTTP MCP 收尾："+mode,async t=>{
  const mine=mode.includes("下矿") || mode==="AGY分段";
  const world=fixture(mode==="AGY传话"||mode==="钱包"?["小双","小言"]:["小双"]);
  const bot=world.bots.get("bot_1")!;
  bot.position=mine?{...(await import("../core/mine.ts")).MINE_ENTRANCE_POS}:{map:"house",x:7,y:3};
  const draft: import("../server/resident-mcp.ts").DraftTurn={ahead:false,compact:mode!=="批量下矿"&&mode!=="钱包",report:()=>{}};
  let updated=false,submitted=false;
  if(mode.startsWith("AGY")){
    draft.agy=true;
    draft.context={watchMessages:()=>()=>{const changed=updated;updated=false;return changed;}};
    draft.onCommitted=()=>{submitted=true;};
  }
  const ep=residentEndpoint({world,currentSlot:"test",running:true,started:true},"test",bot.id,"fixture",draft);
  const host=createServer((req,res)=>void ep.handle(req,res));
  await new Promise<void>(ok=>host.listen(0,"127.0.0.1",ok));
  const addr=host.address();
  if(!addr || typeof addr==="string") throw Error();
  const c=new Client({name:"test",version:"1"});
  t.after(async()=>{await c.close(); ep.close(); host.close()});
  await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+addr.port+"/mcp"),
    {requestInit:{headers:{Authorization:"Bearer fixture"}}}));
  const call=async(name:string,args:Record<string,unknown>={},fail=false)=>{
    const r=await c.callTool({name:"valley_"+name,arguments:args});
    assert.equal(!!r.isError,fail,JSON.stringify(r.content).slice(0,200));
    if(name==="see") assert.equal((r.content as {type:string}[])[1]?.type,"image");
    return fail ? null : JSON.parse((r.content as {text:string}[])[0]!.text);
  };

  if(mode==="AGY传话"||mode==="钱包"){
    const at=world.time;
    const peer=world.bots.get("bot_2")!;
    peer.wallet=492;
    world.resourceTimeline=[{order:1,botId:peer.id,startedAt:at,effectiveAt:at+10,committed:true,
      values:{wallet:{before:300,after:492,smooth:false,operation:"delta"}}}];
    world.townLife.threads.push({id:"ask",participants:[peer.id,bot.id],turns:[
      {at,speakerId:peer.id,text:"忙完一起去酒馆吧",tone:"friendly",map:"farm"}
    ]});
    world.townLife.socialInbox=[{threadId:"ask",botId:bot.id,heardTurns:[0],at}];
    if(mode==="钱包"){
      const snapshot=await call("observe");
      assert.equal(snapshot.家庭资金.居民[1].wallet,300);
      return;
    }
    const begin=await call("begin");
    assert.match(JSON.stringify(begin.context),/小言 300G/);
    assert.equal(begin.calls[0].turns[0].text,"忙完一起去酒馆吧");
    const result=await call("plan",{steps:[{action:"talk",args:{thread_id:"ask",text:"好呀，忙完再一起去"}}],commit:true});
    assert.ok(result.committed,JSON.stringify(result));
    const plan=world.decisionPlan();
    await draft.intent!(world,bot,plan);
    assert.equal(plan.actions.filter(a=>a.interaction?.kind==="talk").length,1);
    return;
  }
  if(mode==="AGY分段"){
    await call("begin");
    updated=true;
    assert.deepEqual((await call("done")).new_calls,[]);
    assert.equal(submitted,false);
    const result=await call("plan",{steps:[{action:"go",args:{place:"小镇"}}],commit:true});
    assert.ok(result.committed,JSON.stringify(result));
    assert.ok(submitted);
    await call("done",{},true);
    const plan=world.decisionPlan();
    await draft.intent!(world,bot,plan);
    assert.ok(plan.elapsed>0);
    return;
  }
  if(mode==="批量下矿"){
    const {ticket,mine:route}=await call("observe");
    const {zone,cycle,revision}=route;
    const enter={action:"mine",zone,cycle,revision,choice:route.choices.find((x:{id:string})=>x.id==="enter").id};
    await call("plan",{ticket,steps:[enter,{action:"sleep"}]},true);
    assert.equal(typeof draft.intent,"undefined");
    await call("plan",{ticket,steps:[enter]});
    const plan=world.decisionPlan();
    await draft.intent!(world,bot,plan);
    assert.equal(plan.actions.filter(a=>a.target==="shallow_trip").length,1);
    return;
  }
  await call("begin");
  const view=mine?await call("mine",{zone:"shallow"}):undefined;
  assert.ok(!view?.end_turn);
  const result=mine?await call("mine",{zone:"shallow",choice:"enter",cycle:view.cycle,revision:view.revision}):await call("watch_tv",{channel:"weather"});
  assert.equal(result.next_tool,"valley_done");
  assert.equal(result.end_turn,true);
  await call("look",{},true);
  if(mine){
    await call("farm",{steps:[{action:"water",area:"1号田",count:1}]},true);
    // Recreate the extra calls from day three after a route was already selected.
    for(const name of ["forage","go","forage","forage","look","forage","forage","forage","mine","mine","mine","go"]){
      const args=name==="forage"?{node:"mountain"}:name==="go"?{place:"home"}:name==="mine"?{zone:"shallow"}:{};
      const blocked=await c.callTool({name:"valley_"+name,arguments:args});
      assert.ok(blocked.isError);
      assert.match(JSON.stringify(blocked.content),/valley_done/);
    }
  }
  await call("done");
  const plan=world.decisionPlan();
  await draft.intent!(world,bot,plan);
  if(mine)assert.equal(plan.actions.length,1);
  assert.equal(plan.actions.filter(a=>mine?a.target==="shallow_trip":a.args?.broadcast).length,1);
});

test("AGY 外部驱动记录匿名社交展示索引、回复线程与结束原因，区分已回复、看过未答与中断未答", async (t) => {
  async function runCase(driverFn: (url: string, key: string) => Promise<void>) {
    const town = createTown({
      driverMode: "fake",
      initialSeason: "spring",
      residents: [{ name: "小双", assistantDriver: "agy" }, { name: "小深" }],
    });
    if (!town.ok) throw Error(town.error);
    const world = new GameWorld(town.world, { agent: async () => ({ nextWakeIn: 120 }) });
    const [b1, b2] = [...world.bots.values()];
    world.townLife.threads.push({
      id: "thread_obs_1",
      participants: [b1!.id, b2!.id],
      turns: [{ speakerId: b2!.id, text: "私密测试文本不应进日志", at: world.time, tone: "neutral", map: "farm" }],
    });
    world.townLife.socialInbox = [{ botId: b1!.id, threadId: "thread_obs_1", heardTurns: [0], at: world.time }];

    const logs: Array<Record<string, unknown>> = [];
    const s = {
      world,
      currentSlot: "test",
      started: true,
      running: true,
      diagnose: (ev: Record<string, unknown>) => { logs.push(ev); },
    } as ServerState;
    const server = createServer((req, res) => {
      const endpoint = s.turnEndpoints?.get(req.headers.authorization!);
      if (!endpoint) return res.writeHead(403).end();
      void endpoint.handle(req, res);
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    t.after(() => { stopDelegates(s); server.close(); });
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error();
    const url = "http://127.0.0.1:" + addr.port + "/mcp";

    await delegateResident(s, b1!.id, "mock", url, true, async (_, mcpUrl, key) => driverFn(mcpUrl, key));
    await world.step();
    const obs = logs.findLast((e) => e.type === "driver_social_obs");
    assert.ok(obs, JSON.stringify(logs));
    assert.doesNotMatch(JSON.stringify(obs), /私密测试文本/);
    return obs;
  }

  // 场景 1：读到来信但提交计划未回复 → seen_unreplied + committed
  const obs1 = await runCase(async (mcpUrl, key) => {
    const c = new Client({ name: "fixture", version: "1" });
    try {
      await c.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: "Bearer " + key } } }));
      await c.callTool({ name: "valley_begin", arguments: {} });
      await c.callTool({ name: "valley_done", arguments: {} });
    } finally { await c.close(); }
  });
  assert.equal(obs1.endReason, "committed");
  assert.equal(obs1.socialStatus, "seen_unreplied");
  assert.deepEqual(obs1.shown, [{ threadId: "thread_obs_1", turns: [0], source: "begin" }]);
  assert.deepEqual(obs1.repliedThreads, []);

  // 场景 2：读到来信并回复该线程 → replied + committed
  const obs2 = await runCase(async (mcpUrl, key) => {
    const c = new Client({ name: "fixture", version: "1" });
    try {
      await c.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: "Bearer " + key } } }));
      await c.callTool({ name: "valley_begin", arguments: {} });
      await c.callTool({ name: "valley_talk", arguments: { thread_id: "thread_obs_1", text: "好的马上来" } });
      await c.callTool({ name: "valley_done", arguments: {} });
    } finally { await c.close(); }
  });
  assert.equal(obs2.endReason, "committed");
  assert.equal(obs2.socialStatus, "replied");
  assert.deepEqual(obs2.repliedThreads, ["thread_obs_1"]);

  // 场景 3：读到来信后超时失败 → interrupted_before_reply + timeout
  const obs3 = await runCase(async (mcpUrl, key) => {
    const c = new Client({ name: "fixture", version: "1" });
    try {
      await c.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: "Bearer " + key } } }));
      await c.callTool({ name: "valley_begin", arguments: {} });
      throw new Error("客户端响应超时");
    } finally { await c.close(); }
  });
  assert.equal(obs3.endReason, "timeout");
  assert.equal(obs3.socialStatus, "interrupted_before_reply");
});

test("AGY 外部驱动安排带等候的寻人后返回 end_turn，阻止同轮继续预排过期台词", async (t) => {
  const town = createTown({
    driverMode: "fake",
    initialSeason: "spring",
    residents: [{ name: "小双", assistantDriver: "agy" }, { name: "小深" }],
  });
  if (!town.ok) throw Error(town.error);
  const world = new GameWorld(town.world, { agent: async () => ({ nextWakeIn: 120 }) });
  const [b1, b2] = [...world.bots.values()];
  const s = { world, currentSlot: "test", started: true, running: true } as ServerState;
  const server = createServer((req, res) => {
    const endpoint = s.turnEndpoints?.get(req.headers.authorization!);
    if (!endpoint) return res.writeHead(403).end();
    void endpoint.handle(req, res);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => { stopDelegates(s); server.close(); });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const url = "http://127.0.0.1:" + addr.port + "/mcp";

  let verified = false;
  let driverErr = "";
  await delegateResident(s, b1!.id, "mock", url, true, async (_, mcpUrl, key) => {
    const c = new Client({ name: "fixture", version: "1" });
    try {
      await c.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: "Bearer " + key } } }));
      await c.callTool({ name: "valley_begin", arguments: {} });
      const goRes = await c.callTool({ name: "valley_go", arguments: { place: b2!.name, wait_minutes: 30 } });
      assert.ok(!goRes.isError, JSON.stringify(goRes.content));
      const payload = JSON.parse((goRes.content as Array<{ text: string }>)[0]!.text);
      assert.equal(payload.end_turn, true, JSON.stringify(payload));
      assert.equal(payload.next_tool, "valley_done");
      const blockedTalk = await c.callTool({ name: "valley_talk", arguments: { to: [b2!.name], text: "你人呢？" } });
      assert.equal(blockedTalk.isError, true, JSON.stringify(blockedTalk));
      assert.match(JSON.stringify(blockedTalk.content), /valley_done/);
      await c.callTool({ name: "valley_done", arguments: {} });
      verified = true;
    } catch (err) {
      driverErr = String(err);
      throw err;
    } finally { await c.close(); }
  });
  await world.step();
  assert.equal(verified, true, driverErr || s.delegates?.get(b1!.id)?.status);
});

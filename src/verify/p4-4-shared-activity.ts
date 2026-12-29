import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAgentRunner } from "../agent/loop.ts";
import { executeTool } from "../agent/tools.ts";
import { commandSharedActivity, observeSharedActivityAction, sharedActivitiesFor } from "../core/shared-activities.ts";
import { finishResidentExchange } from "../core/resident-exchange.ts";
import { socialFacts } from "../core/resident-social.ts";
import { residentPosition } from "../core/resident-presence.ts";
import { executeResidentSocialTool } from "../core/resident-social.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { recordCommitment } from "../core/commitments.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { makeBot, makeWorld } from "../data/init-world.ts";
const HOUSE_CHEST_POS = { map: "house" as const, x: 13, y: 2 };
import { toRenderWorld } from "../render/export-state.ts";
import type { Bot, Item, SharedActivity } from "../types.ts";

const persona = { name: "阿青", background: "", traits: [], speechStyle: "简短", likes: [], dislikes: [] };
const idle = async () => ({ nextWakeIn: 720 });
function fresh(count = 2) {
  const data = makeWorld({ botPersona: persona });
  data.queue = [];
  data.npcs.clear();
  for (let i = 2; i <= count; i++) data.bots.set(`bot_${i}`, makeBot({ id: `bot_${i}`, persona: { ...persona, name: i === 2 ? "阿梨" : "小禾" } }));
  for (const bot of data.bots.values()) bot.position = { map: "farm", x: 22, y: 12 };
  return new GameWorld(data, { agent: idle, lookaheadMinutes: 0 });
}
function bots(world: GameWorld) { return [...world.bots.values()] as [Bot, Bot, Bot]; }
function command(world: GameWorld, bot: Bot, args: Record<string, unknown>, succeed = true) {
  const result = executeTool({ world, bot, plan: new ActionPlan(world.time) }, "shared_activity", args);
  assert.equal(result.ok, succeed, JSON.stringify(result));
  return result;
}
function propose(world: GameWorld, kind: SharedActivity["kind"] = "gathering", objectives?: unknown, end = world.time + 120) {
  const [a] = bots(world);
  command(world, a, { action: "propose", kind, title: "一起把今天过好", participants: [...world.bots.keys()],
    position: a.position, starts_at: world.time, ends_at: end, objectives });
  return world.townLife.sharedActivities!.at(-1)!;
}
function agree(world: GameWorld, activity: SharedActivity) {
  for (const id of activity.participants) if (activity.responses[id]!.status !== "accepted") {
    command(world, world.bots.get(id)!, { action: "accept", id: activity.id, revision: activity.revision });
  }
  assert.equal(activity.status, "accepted");
  command(world, world.bots.get(activity.proposerId)!, { action: "schedule", id: activity.id, revision: activity.revision });
  assert.equal(activity.status, "scheduled");
}
for (const interrupted of [true,false]) test("动作结束协商，跨日排期与取消；中断="+interrupted, async () => {
  const world = fresh();
  const [a,b] = bots(world);
  const plan = new ActionPlan(world.time);
  const action = plan.push({ type:"idle", minutes:10 });
  assert.ok(executeTool({world,bot:a,plan},"shared_activity",{
    action:"propose", kind:"meal", with:[b.name], when:"明天08:00", place:"红砖酒馆"
  }).ok);
  action.interrupted = interrupted;
  world.schedule({type:"action_done", at:action.until, bot:a.id, action});
  await through(world, action.until-1);
  assert.equal(world.townLife.sharedActivities?.length ?? 0,0);
  await through(world, action.until);
  const act = world.townLife.sharedActivities?.[0];
  if(interrupted) return assert.equal(act,undefined);
  assert.ok(act,JSON.stringify(a.memory.slice(-1)));
  const ref={id:act.id,revision:1};
  command(world,b,{action:"accept",...ref});
  assert.equal(act.status,"scheduled");
  assert.equal(act.startsAt,1920);
  assert.equal(b.commitments.at(-1)?.dueDay,2);
  command(world,a,{action:"cancel",...ref});
  assert.equal(b.commitments.length,0);
});

test("同一邀请只发一次；钓点改期须重新确认", () => {
  const world = fresh();
  const [a,b] = bots(world);
  const invite = { action:"propose", kind:"gathering", place:"林荫栈桥", when:"今天12:00", with:[b.name] };
  command(world,a,invite);
  command(world,a,invite);
  assert.equal(world.townLife.sharedActivities?.length,1);
  const act = world.townLife.sharedActivities![0]!;
  command(world,b,{action:"reschedule", id:act.id, revision:1, when:"今天13:10"});
  assert.equal(act.startsAt,790);
  assert.equal(act.responses[a.id]?.status,"pending");
  command(world,a,{action:"accept",id:act.id, revision:2});
  assert.equal(act.status,"scheduled");
});

test("碰面当场付460G后离开，旧等候不能再报扑空", async () => {
  const world = fresh();
  const [a,b] = bots(world);
  const start = world.time;
  const activity = propose(world,"gathering",undefined,start+60);
  agree(world,activity);
  await through(world,start);
  const wait = new ActionPlan(start,60).push({type:"idle",minutes:55,interaction:{
    kind:"resident-seek",residentId:a.id,activityId:activity.id,revision:activity.revision,waiting:true
  }});
  world.schedule({type:"action_done",at:wait.until,bot:b.id,action:wait});
  a.wallet = 460;
  const plan = new ActionPlan(start,60);
  assert.ok(executeTool({world,bot:a,plan},"give",{to:b.id,gold:460}).ok);
  finishResidentExchange(world,a,plan.actions[0]!);
  assert.equal(wait.until,world.time);
  assert.equal(activity.status,"completed");
  a.position = {map:"farm",x:4,y:4};
  await through(world,start+55);
  assert.match(wait.desc ?? "",/已与.+碰面/);
  assert.equal(socialFacts(world,b).已结束的合作记录.length,1);
  assert.deepEqual(socialFacts(world,b).今日金币交接,["已收到阿青的460G"]);
  await through(world,start+60);
  assert.equal(activity.status,"completed");
});

test("付款目标只认指定版本的到账记录，重试不补挂约定", async () => {
  const world = fresh();
  const [a,b] = bots(world);
  const activity = propose(world,"handoff",[
    {bot_id:a.id,with_id:b.id,action:"give",item:"金币",count:460},
    {bot_id:b.id,with_id:a.id,action:"receive",item:"金币",count:460}
  ]);
  agree(world,activity);
  await through(world,world.time);
  const pay = (operation_id:string,revision?:number) => executeTool({world,bot:a,plan:new ActionPlan(world.time)},
    "transfer_gold",{target:b.id,amount:460,operation_id,activity_id:activity.id,revision});
  a.wallet = 0;
  assert.equal(pay("不足",activity.revision).ok,false);
  a.wallet = 920;
  assert.ok(pay("另付",activity.revision+1).ok);
  assert.equal(pay("另付",activity.revision).ok,false);
  assert.equal(activity.status,"active");
  assert.ok(pay("履约",activity.revision).ok);
  assert.equal(activity.status,"completed");
  assert.equal(a.wallet,0);
});

async function through(world: GameWorld, time: number) {
  world.schedule({ type: "weather_change", at: time, weather: { ...world.weather } });
  let steps = 0;
  while (world.queue[0] && world.queue[0].at <= time) {
    assert.ok(++steps < 2000);
    await world.step();
  }
}
function use(world: GameWorld, bot: Bot, name: string, args: Record<string, unknown>) {
  const plan = new ActionPlan(world.time, 720);
  const result = executeTool({ world, bot, plan }, name, args);
  assert.ok(result.ok, `${name}: ${JSON.stringify(result)}`);
  for (const action of plan.actions) {
    action.position ??= { ...bot.position };
    world.schedule({ type: "action_done", bot: bot.id, at: action.until, action });
  }
  return plan.actions.at(-1)!;
}
test("休闲按真实地点、天气和到达时刻排期，满体力也可做",async()=>{
  const w=fresh(),[a]=bots(w);
  a.energy=100;
  const plan=new ActionPlan(w.time);
  for(const activity of ["看海","听雨","看星星","看日落"])
    assert.equal(executeTool({world:w,bot:a,plan},"leisure",{activity}).ok,false);
  assert.equal(plan.actions.length,0);
  const walk=use(w,a,"leisure",{activity:"散步",minutes:30});
  assert.ok(walk.path && walk.path.length>2);
  assert.deepEqual(walk.path[0],walk.path.at(-1));
  await through(w,walk.until);
  assert.match(a.todayLog?.join(" ") ?? "",/散步/);
  w.time=19*60;
  const night=use(w,a,"leisure",{activity:"看日落"});
  assert.match(night.desc!,/夜景/);
});
test("从农舍门口走到不同窗位，路程不占用听雨时间",()=>{
  const w=fresh(),[a,b]=bots(w);
  w.weather.type="rain";
  for(const who of [a,b]){
    who.position={map:"house",x:10,y:11};
    const plan=new ActionPlan(w.time,120);
    const result=executeTool({world:w,bot:who,plan},"leisure",{activity:"听雨",minutes:30});
    assert.ok(result.ok);
    assert.deepEqual(plan.actions.map(x=>x.type),["go","leisure"]);
    const [walk,listen]=plan.actions;
    assert.ok(walk.until>w.time);
    assert.deepEqual(walk.path?.at(-1),who.position);
    assert.equal(listen.startedAt,walk.until);
    assert.equal(listen.until-listen.startedAt,30);
  }
  assert.notDeepEqual(a.position,b.position);
});

test("听雨途中放晴，今日经过记下变化",async()=>{
  const w=fresh(),[a]=bots(w);
  a.position={map:"house",x:13,y:2};
  w.weather.type="rain";
  const action=use(w,a,"leisure",{activity:"听雨"});
  w.schedule({type:"weather_change",at:w.time+10,weather:{type:"sunny",temp:18}});
  await through(w,action.until);
  assert.match(a.todayLog?.join(" ") ?? "",/雨停后窗边小坐/);
});
test("看海被打断时不记满预定时长",async()=>{
  const w=fresh(),[a]=bots(w);
  a.position={map:"beach",x:10,y:10};
  const plan=new ActionPlan(w.time);
  assert.ok(executeTool({world:w,bot:a,plan},"leisure",{activity:"看海",minutes:30}).ok);
  assert.doesNotMatch(a.todayLog?.join(" ")??"",/看海/);
  const action=plan.actions[0]!;
  action.interrupted=true;
  action.until=w.time+7;
  w.schedule({type:"action_done",bot:a.id,at:action.until,action});
  await through(w,action.until);
  assert.match(a.todayLog?.at(-1)??"",/看海.*中断/);
  assert.doesNotMatch(a.todayLog?.at(-1)??"",/30分钟/);
});
test("三人小聚只给两位实际看海者记录重叠时间，重复结算不重记",async()=>{
  const w=fresh(3),[a,b,c]=bots(w);
  for(const who of [a,b,c])who.position={map:"beach",x:10,y:10};
  const meeting=propose(w);
  agree(w,meeting);
  const start=w.time;
  const args={activity:"看海",activity_id:meeting.id,minutes:20};
  use(w,a,"leisure",args);
  await through(w,start+10);
  const second=use(w,b,"leisure",args);
  await through(w,start+30);
  observeSharedActivityAction(w,b,second);
  for(const who of [a,b,c])
    assert.equal(who.memory.filter(m=>m.text.includes("一起看海，共10分钟")).length,who===c?0:1);
});
test("两人在窗边相伴，雨停后只记录小坐",async()=>{
  const w=fresh(),[a,b]=bots(w);
  a.position={map:"house",x:1,y:3};
  b.position={map:"house",x:2,y:4};
  w.weather.type="rain";
  const meeting=propose(w);
  agree(w,meeting);
  for(const who of [a,b])use(w,who,"leisure",{activity:"听雨",activity_id:meeting.id,minutes:30});
  w.schedule({type:"weather_change",at:w.time+12,weather:{type:"sunny",temp:18}});
  await through(w,w.time+30);
  for(const who of [a,b]){
    assert.ok(who.memory.some(m=>m.text.includes("一起听雨，共12分钟")));
    assert.ok(who.memory.some(m=>m.text.includes("一起窗边小坐，共18分钟")));
  }
});
test("先结束一方的休闲记录随存档保留，读档后双方只记一次",async()=>{
  const w=fresh(),[a,b]=bots(w);
  const meeting=propose(w);
  agree(w,meeting);
  const args={activity:"翻书",activity_id:meeting.id};
  use(w,a,"leisure",{...args,minutes:15});
  use(w,b,"leisure",{...args,minutes:25});
  const start=w.time;
  await through(w,start+16);
  const restored=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),{agent:idle,lookaheadMinutes:0});
  await through(restored,start+26);
  for(const who of restored.bots.values())
    assert.equal(who.memory.filter(m=>m.text.includes("一起翻书，共15分钟")).length,1);
});
test("独自赴约散步，途中读档保留路线，不给缺席者写共同回忆",async()=>{
  const w=fresh(),[a,b]=bots(w);
  const meeting=propose(w);
  agree(w,meeting);
  b.position={map:"farm",x:3,y:6};
  const origin={...a.position};
  const walk=use(w,a,"leisure",{activity:"散步",minutes:30,activity_id:meeting.id});
  await through(w,walk.until-15);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),{agent:idle,lookaheadMinutes:0});
  const pending=copy.queue.find(e=>e.type==="action_done"&&e.bot===a.id&&e.at===walk.until);
  assert.ok(pending?.type==="action_done");
  assert.deepEqual(pending.action.path,walk.path);
  const midpoint=walk.path![Math.floor(walk.path!.length/2)]!;
  assert.notDeepEqual(midpoint,origin);
  assert.deepEqual(residentPosition(copy,bots(copy)[0],walk.until-15),midpoint);
  assert.deepEqual(residentPosition(copy,bots(copy)[0],walk.until-5),residentPosition(w,a,walk.until-5));
  await through(copy,meeting.endsAt+1);
  const [walker,absent]=bots(copy);
  assert.deepEqual(walker.position,origin);
  assert.match(walker.todayLog?.join(" ")??"",/散步/);
  for(const who of [walker,absent])assert.ok(!who.memory.some(m=>m.text.includes("一起散步")));
});

test("中途离开只截取散步前段，读档后同伴继续原路线",async()=>{
  const w=fresh(),[a,b]=bots(w);
  const start=w.time;
  const meeting=propose(w);
  agree(w,meeting);
  const plan=new ActionPlan(start);
  const args={activity:"散步",activity_id:meeting.id,minutes:60};
  assert.ok(executeTool({world:w,bot:a,plan},"leisure",args).ok);
  const action=plan.actions.at(-1)!;
  action.interrupted=true;
  action.until=start+15;
  w.schedule({type:"action_done",bot:a.id,at:action.until,action});
  const other=use(w,b,"leisure",args);
  await through(w,start+16);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),{agent:idle,lookaheadMinutes:0});
  const span=copy.townLife.sharedActivities?.find(m=>m.id===meeting.id)?.leisureSpans?.[0];
  assert.equal(span?.end,start+15);
  assert.equal(span?.walk?.until,start+60);
  assert.deepEqual(span?.walk?.path,other.path);
  await through(copy,start+60);
  for(const who of copy.bots.values())assert.equal(who.memory.filter(m=>m.text.includes("一起散步，共15分钟")).length,1);
});

test("读档后散步改道，分开和重逢按实际距离累计",async()=>{
  const w=fresh(),[a,b]=bots(w);
  for(const who of [a,b])who.position={map:"beach",x:22,y:10};
  const meeting=propose(w);
  agree(w,meeting);
  const start=w.time;
  const args={activity:"散步",activity_id:meeting.id,minutes:40};
  use(w,a,"leisure",args);
  use(w,b,"leisure",args);
  await through(w,start+5);
  const copy=new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w)))),{agent:idle,lookaheadMinutes:0});
  for(const e of copy.queue){
    if(e.type!=="action_done"||e.action.type!=="leisure")continue;
    e.action.path=[0,1,2,3,4,3,2,1,0].map(dx=>({map:"beach",x:22+(e.bot===a.id?dx:-dx),y:10}));
  }
  await through(copy,start+40);
  for(const who of copy.bots.values())
    assert.equal(who.memory.filter(m=>m.text.includes("一起散步，共15分钟")).length,1);
});

test("小聚结束不加速散步，同行只记约定内的时间",async()=>{
  const w=fresh(),[a,b]=bots(w);
  const start=w.time;
  const meeting=propose(w,"gathering",undefined,start+30);
  agree(w,meeting);
  for(const who of [a,b])use(w,who,"leisure",{activity:"散步",activity_id:meeting.id,minutes:60});
  await through(w,start+60);
  assert.equal(meeting.leisureSpans?.[0]?.walk?.until,start+60);
  assert.equal(meeting.leisureSpans?.[0]?.end,start+30);
  assert.ok(a.memory.some(m=>m.text.includes("一起散步，共30分钟")));
});
function crops(world: GameWorld) {
  world.farm.plots = [0, 1].map((i) => ({ id: `activity_plot_${i}`, x: 21 + i, y: 12, area: "north_field", tilled: true,
    wateredToday: false, crop: { id: "parsnip", plantedAt: 0, stage: 4, daysWatered: 4 } }));
}
const wood = (count: number): Item => ({ id: "wood", name: "木材", kind: "material", count, quality: 2, unitPrice: 11 });

test("WP06 双人分工浇水与收获只认真实完成，不认规划预留、重复事件或个人勾选", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  crops(world);
  const activity = propose(world, "labor", [
    { bot_id: a.id, action: "water", count: 2 }, { bot_id: b.id, action: "harvest", item: "parsnip", count: 2 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  const water = use(world, a, "water", { area: "north_field", count: 2 });
  assert.deepEqual(activity.objectives.map((o) => o.done), [0, 0]);
  await through(world, water.until);
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 0]);
  observeSharedActivityAction(world, a, water);
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 0]);
  const harvest = use(world, b, "harvest", { area: "north_field", count: 2 });
  assert.equal(activity.status, "active");
  await through(world, harvest.until);
  assert.equal(activity.status, "completed");
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 2]);
  assert.ok(activity.objectives.every((o) => o.evidence.length === 1));
});

test("WP06 拒绝、第三人新邀、改期重新确认和旧版本事件隔离，不机械扣关系", async () => {
  const world = fresh(3);
  const [a, b, c] = bots(world);
  const original = propose(world);
  agree(world, original);
  const relations = bots(world).map((bot) => [...bot.relationships]);
  command(world, c, { action: "propose", kind: "gathering", title: "第三人的新邀请", participants: [a.id, b.id],
    position: c.position, starts_at: world.time + 10, ends_at: world.time + 40 });
  const next = world.townLife.sharedActivities!.at(-1)!;
  command(world, b, { action: "decline", id: next.id, revision: 1, reason: "今天想独处整理私人的家事" });
  assert.equal(next.status, "declined");
  assert.ok(!JSON.stringify(sharedActivitiesFor(world, a.id)).includes("私人的家事"));
  assert.ok(JSON.stringify(sharedActivitiesFor(world, b.id)).includes("私人的家事"));
  assert.ok(!JSON.stringify(toRenderWorld(world)).includes("私人的家事"));
  const oldStart = world.queue.find((e) => e.type === "shared_activity_start" && e.activityId === original.id)!;
  command(world, c, { action: "reschedule", id: original.id, revision: 1, starts_at: world.time + 60, ends_at: world.time + 120, reason: "先帮另一位朋友" });
  assert.equal(original.revision, 2);
  assert.deepEqual(original.participants.map((id) => original.responses[id]!.status), ["pending", "pending", "accepted"]);
  command(world, a, { action: "accept", id: original.id, revision: 1 }, false);
  world.schedule(oldStart);
  await through(world, world.time);
  assert.equal(original.status, "proposed");
  agree(world, original);
  await through(world, original.startsAt);
  assert.equal(original.status, "active");
  assert.deepEqual(bots(world).map((bot) => [...bot.relationships]), relations);
});

test("WP06 三人聚会必须共同在场五分钟，不能用两两先后来过拼完成", async () => {
  const world = fresh(3);
  const [a, b, c] = bots(world);
  const activity = propose(world);
  agree(world, activity);
  c.position = { map: "town", x: 12, y: 12 };
  await through(world, 366);
  a.position = { map: "town", x: 12, y: 12 };
  c.position = { ...b.position };
  await through(world, 372);
  assert.equal(activity.status, "active");
  a.position = { ...b.position };
  await through(world, 376);
  assert.equal(activity.status, "active");
  await through(world, 378);
  assert.equal(activity.status, "completed");
});

test("WP06 中途离开可返回，截止才缺席；同刻完成先于截止且没有好感惩罚", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  const activity = propose(world, "gathering", undefined, 370);
  agree(world, activity);
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, 362);
  assert.equal(activity.status, "active");
  b.position = { ...a.position };
  await through(world, 364);
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, 370);
  assert.equal(activity.status, "missed");
  assert.equal(a.relationships.get(b.id), undefined);
  b.position = { ...a.position };
  const later = propose(world, "gathering", undefined, 380);
  agree(world, later);
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, 374);
  b.position = { ...a.position };
  await through(world, 380);
  assert.equal(later.status, "completed");
});

test("WP06 储物箱按实际批次交接，第三人取走不算给约定收件人", async () => {
  const world = fresh(3);
  const [a, b, c] = bots(world);
  world.bots.delete(c.id);
  a.position = b.position = { ...HOUSE_CHEST_POS };
  a.bag = [wood(2)];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "store", item: "wood", with_id: b.id, count: 2 },
    { bot_id: b.id, action: "take", item: "wood", with_id: a.id, count: 2 },
  ]);
  world.bots.set(c.id, c);
  c.position = { ...HOUSE_CHEST_POS };
  c.bag = [];
  agree(world, activity);
  await through(world, world.time);
  await through(world, use(world, a, "store", { item: "wood", count: 2 }).until);
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 0]);
  await through(world, use(world, c, "take", { item: "wood", count: 2 }).until);
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 0]);
  await through(world, use(world, c, "store", { item: "wood", count: 2 }).until);
  await through(world, use(world, b, "take", { item: "wood", count: 2 }).until);
  assert.equal(activity.status, "active");
  assert.equal(activity.objectives[1]!.done, 0);
  a.bag = [wood(2)];
  await through(world, use(world, a, "store", { item: "wood", count: 2 }).until);
  await through(world, use(world, b, "take", { item: "wood", count: 2 }).until);
  assert.equal(activity.status, "completed");
  assert.ok(b.bag.filter((i) => i.id === "wood").every((i) => i.quality === 2 && i.unitPrice === 11));
});

test("WP06 同一次存入不能重复分给两位收件人，取出再存回也不能伪造交接", async () => {
  const world = fresh(3);
  const [a, b, c] = bots(world);
  for (const bot of bots(world)) { bot.position = { ...HOUSE_CHEST_POS }; bot.bag = []; }
  world.farm.chest = [];
  a.bag = [wood(1)];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "store", item: "wood", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "take", item: "wood", with_id: a.id, count: 1 },
    { bot_id: a.id, action: "store", item: "wood", with_id: c.id, count: 1 },
    { bot_id: c.id, action: "take", item: "wood", with_id: a.id, count: 1 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  await through(world, use(world, a, "store", { item: "wood", count: 1 }).until);
  const stored = structuredClone(activity.chestBatches);
  await through(world, use(world, b, "take", { item: "wood", count: 1 }).until);
  await through(world, use(world, b, "store", { item: "wood", count: 1 }).until);
  await through(world, use(world, c, "take", { item: "wood", count: 1 }).until);
  assert.equal(activity.status, "active");
  assert.deepEqual(activity.objectives.map((o) => o.done), [1, 1, 0, 0]);
  assert.equal(stored!.reduce((n, batch) => n + batch.remaining, 0), 1);
  a.bag = [wood(1)];
  await through(world, use(world, a, "store", { item: "wood", count: 1 }).until);
  await through(world, use(world, c, "take", { item: "wood", count: 1 }).until);
  assert.equal(activity.status, "completed");
});

test("WP06 存入数量池扣除未领取覆盖，超额与再次存入不生成多余批次", async () => {
  const world = fresh(3);
  const [a, b, c] = bots(world);
  for (const bot of bots(world)) { bot.position = { ...HOUSE_CHEST_POS }; bot.bag = []; }
  world.farm.chest = [];
  a.bag = [wood(5)];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "store", item: "wood", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "take", item: "wood", with_id: a.id, count: 1 },
    { bot_id: a.id, action: "store", item: "wood", with_id: c.id, count: 2 },
    { bot_id: c.id, action: "take", item: "wood", with_id: a.id, count: 2 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  const store = use(world, a, "store", { item: "wood", count: 2 });
  await through(world, store.until);
  observeSharedActivityAction(world, a, store);
  assert.deepEqual(activity.objectives.map((o) => o.done), [1, 0, 1, 0]);
  await through(world, use(world, a, "store", { item: "wood", count: 2 }).until);
  await through(world, use(world, a, "store", { item: "wood", count: 1 }).until);
  assert.deepEqual(activity.objectives.map((o) => o.done), [1, 0, 2, 0]);
  assert.equal(activity.chestBatches!.reduce((n, batch) => n + batch.remaining, 0), 3);
  await through(world, use(world, b, "take", { item: "wood", count: 1 }).until);
  await through(world, use(world, c, "take", { item: "wood", count: 2 }).until);
  assert.equal(activity.status, "completed");
  assert.equal(world.farm.chest!.reduce((n, item) => n + item.count, 0), 2);
});

test("WP06 批次读档后只记对应 take 目标，不重复计入同物品别名", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  a.position = b.position = { ...HOUSE_CHEST_POS };
  a.bag = [wood(2)];
  b.bag = [];
  world.farm.chest = [];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "store", item: "wood", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "take", item: "wood", with_id: a.id, count: 1 },
    { bot_id: a.id, action: "store", item: "木材", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "take", item: "木材", with_id: a.id, count: 1 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  await through(world, use(world, a, "store", { item: "wood", count: 2 }).until);
  const copy = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
  copy.queue = copy.queue.filter((e) => "activityId" in e);
  const restored = copy.townLife.sharedActivities![0]!;
  const receiver = copy.bots.get(b.id)!;
  await through(copy, use(copy, receiver, "take", { item: "wood", count: 1 }).until);
  assert.deepEqual(restored.objectives.map((o) => o.done), [1, 1, 1, 0]);
  assert.equal(restored.status, "active");
  await through(copy, use(copy, receiver, "take", { item: "wood", count: 1 }).until);
  assert.equal(restored.status, "completed");
  assert.equal(restored.chestBatches!.reduce((n, batch) => n + batch.remaining, 0), 0);
});

test("WP06 旧批次缺少 take 索引仍可恢复领取，已有覆盖不被再次存入复制", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  a.position = b.position = { ...HOUSE_CHEST_POS };
  a.bag = [wood(3)];
  b.bag = [];
  world.farm.chest = [];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "store", item: "wood", with_id: b.id, count: 2 },
    { bot_id: b.id, action: "take", item: "wood", with_id: a.id, count: 2 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  await through(world, use(world, a, "store", { item: "wood", count: 2 }).until);
  await through(world, use(world, b, "take", { item: "wood", count: 1 }).until);
  const saved = JSON.parse(JSON.stringify(serializeWorld(world)));
  for (const batch of saved.world.townLife.sharedActivities[0].chestBatches) delete batch.takeObjectiveIndex;
  const copy = new GameWorld(deserializeWorld(saved), { agent: idle });
  copy.queue = copy.queue.filter((e) => "activityId" in e);
  const restored = copy.townLife.sharedActivities![0]!;
  await through(copy, use(copy, copy.bots.get(a.id)!, "store", { item: "wood", count: 1 }).until);
  assert.equal(restored.chestBatches!.reduce((n, batch) => n + batch.remaining, 0), 1);
  await through(copy, use(copy, copy.bots.get(b.id)!, "take", { item: "wood", count: 1 }).until);
  assert.deepEqual(restored.objectives.map((o) => o.done), [2, 2]);
  assert.equal(restored.status, "completed");
});

test("WP06 批次只为约定地点的 take 目标记账，其他地点领取仍消耗批次", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  a.position = b.position = { ...HOUSE_CHEST_POS };
  a.bag = [wood(1)];
  b.bag = [];
  world.farm.chest = [];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "store", item: "wood", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "take", item: "wood", with_id: a.id, count: 1, target: "workshop_silo" },
  ]);
  agree(world, activity);
  await through(world, world.time);
  await through(world, use(world, a, "store", { item: "wood", count: 1 }).until);
  await through(world, use(world, b, "take", { item: "wood", count: 1 }).until);
  assert.deepEqual(activity.objectives.map((o) => o.done), [1, 0]);
  assert.equal(activity.chestBatches![0]!.remaining, 0);
  assert.equal(activity.status, "active");
});

test("WP06 给与收的同物品别名各自共享数量池，但交付双方都记账", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  a.bag = [wood(2)];
  b.bag = [];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "give", item: "wood", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "receive", item: "wood", with_id: a.id, count: 1 },
    { bot_id: a.id, action: "give", item: "木材", with_id: b.id, count: 1 },
    { bot_id: b.id, action: "receive", item: "木材", with_id: a.id, count: 1 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  const gift = use(world, a, "give", { to: b.id, item: "wood", count: 1 });
  await through(world, gift.until);
  observeSharedActivityAction(world, a, gift);
  assert.deepEqual(activity.objectives.map((o) => o.done), [1, 1, 0, 0]);
  assert.equal(activity.status, "active");
  await through(world, use(world, a, "give", { to: b.id, item: "wood", count: 1 }).until);
  assert.deepEqual(activity.objectives.map((o) => o.done), [1, 1, 1, 1]);
  assert.equal(activity.status, "completed");
});

for (const action of ["buy", "harvest", "water"] as const) {
  test(`WP06 ${action} 的别名或通配重叠分工不能复用同一份实物证据`, async () => {
    const world = fresh();
    const [a, b] = bots(world);
    world.time = 540;
    crops(world);
    const activity = propose(world, "labor", [
      { bot_id: a.id, action, ...(action === "water" ? {} : { item: "parsnip" }), count: 1 },
      { bot_id: a.id, action, item: action === "buy" ? "防风草种子" : action === "harvest" ? "防风草" : "parsnip", count: 1 },
      { bot_id: b.id, action: action === "water" ? "harvest" : "water", count: 1 },
    ], 1000);
    agree(world, activity);
    await through(world, world.time);
    const perform = () => use(world, a, action === "buy" ? "shop" : action,
      action === "buy" ? { action: "buy", item: "防风草种子", count: 1 } : { area: "north_field", count: 1 });
    const first = perform();
    await through(world, first.until);
    observeSharedActivityAction(world, a, first);
    assert.deepEqual(activity.objectives.map((o) => o.done), [1, 0, 0]);
    await through(world, use(world, b, action === "water" ? "harvest" : "water", { area: "north_field", count: 1 }).until);
    assert.equal(activity.status, "active");
    await through(world, perform().until);
    assert.deepEqual(activity.objectives.map((o) => o.done), [1, 1, 1]);
    assert.equal(activity.status, "completed");
  });
}

test("WP06 存档恢复保留分工和改期原因，补齐并去重边界，旧存档缺字段无影响", async () => {
  const world = fresh();
  const activity = propose(world);
  agree(world, activity);
  const end = world.queue.find((e) => e.type === "shared_activity_end")!;
  world.queue.push(structuredClone(end));
  world.queue = world.queue.filter((e) => e.type !== "shared_activity_start");
  const saved = JSON.parse(JSON.stringify(serializeWorld(world)));
  const copy = new GameWorld(deserializeWorld(saved), { agent: idle, lookaheadMinutes: 0 });
  copy.queue = copy.queue.filter((e) => "activityId" in e);
  assert.equal(copy.queue.filter((e) => e.type === "shared_activity_start").length, 1);
  assert.equal(copy.queue.filter((e) => e.type === "shared_activity_end").length, 1);
  await through(copy, 365);
  assert.equal(copy.townLife.sharedActivities![0]!.status, "completed");
  delete saved.world.townLife.sharedActivities;
  delete saved.world.townLife.residentGifts;
  const legacy = new GameWorld(deserializeWorld(saved), { agent: idle });
  assert.deepEqual(sharedActivitiesFor(legacy), []);
});

test("WP06 公开 give 工具与共同交接一同读档，真正交付才完成双方分工", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  a.bag = [wood(3)];
  b.bag = [];
  const activity = propose(world, "handoff", [
    { bot_id: a.id, action: "give", item: "wood", with_id: b.id, count: 3 },
    { bot_id: b.id, action: "receive", item: "wood", with_id: a.id, count: 3 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  const gift = use(world, a, "give", { to: b.name, item: "wood", count: 3 });
  assert.equal(activity.status, "active");
  assert.deepEqual(toRenderWorld(world).bots.find((bot) => bot.id === a.id)!.bag.map((i) => i.count), [3]);
  const copy = new GameWorld(deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world)))), { agent: idle });
  copy.queue = copy.queue.filter((e) => "activityId" in e || e.type === "action_done");
  await through(copy, gift.until);
  assert.deepEqual(copy.bots.get(a.id)!.bag, []);
  assert.deepEqual(copy.bots.get(b.id)!.bag, [wood(3)]);
  assert.equal(copy.townLife.sharedActivities![0]!.status, "completed");
  assert.deepEqual(copy.townLife.sharedActivities![0]!.objectives.map((o) => o.done), [3, 3]);
  assert.equal(toRenderWorld(copy).townLife.residentGifts!.length, 1);
});

test("WP06 公开 go 按姓名寻人赴约、原地等候与扑空均通过真实寻路完成", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  const activity = propose(world);
  activity.position = { map: "farm", x: 24, y: 12 };
  agree(world, activity);
  await through(world, world.time);
  b.position = { ...activity.position };
  const seek = use(world, a, "go", { place: b.name, activity_id: activity.id, wait_minutes: 2 });
  assert.equal(seek.type, "idle");
  assert.equal(seek.until - seek.startedAt, 2);
  await through(world, seek.until);
  assert.ok(world.events.some((e) => e.type === "resident_seek_found"));
  const waiting = use(world, a, "go", { place: b.id, wait_minutes: 1 });
  b.position = { map: "town", x: 12, y: 12 };
  await through(world, waiting.until);
  assert.equal(world.events.findLast((e) => e.type.startsWith("resident_seek_"))!.type, "resident_seek_missed");
});

test("WP06 买种与浇水按真实入包和田块变化分工", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  world.time = 540;
  crops(world);
  const activity = propose(world, "labor", [
    { bot_id: a.id, action: "buy", item: "parsnip", count: 2 },
    { bot_id: b.id, action: "water", count: 2 },
  ], 1000);
  agree(world, activity);
  await through(world, world.time);
  const bought = use(world, a, "shop", { action: "buy", item: "防风草种子", count: 2 });
  const watered = use(world, b, "water", { area: "north_field", count: 2 });
  await through(world, Math.max(bought.until, watered.until));
  assert.equal(activity.status, "completed");
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 2]);
});

test("WP06 个人承诺仍仅由本人勾选，不冒充共同活动完成", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  const activity = propose(world);
  recordCommitment(world, a, b, { text: "到田边坐一会", dueDay: 1, createdDay: 1 }, b);
  const id = a.commitments[0]!.id;
  const result = executeTool({ world, bot: a, plan: new ActionPlan(world.time) }, "complete_commitment", { id });
  assert.equal(result.ok, true);
  assert.equal(a.commitments[0]!.done, true);
  assert.equal(b.commitments[0]!.done, false);
  assert.equal(activity.status, "proposed");
  assert.deepEqual(activity.objectives.map((o) => o.done), [0, 0]);
});

test("WP06 满包只收一株时，共同分工不得把请求的两株都算完成", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  crops(world);
  const activity = propose(world, "labor", [
    { bot_id: a.id, action: "water", count: 2 }, { bot_id: b.id, action: "harvest", item: "parsnip", count: 2 },
  ]);
  agree(world, activity);
  await through(world, world.time);
  await through(world, use(world, a, "water", { area: "north_field", count: 2 }).until);
  b.bag = [{ id: "parsnip", name: "防风草", kind: "crop", count: 98, quality: 0 }];
  b.bagCapacity = 1;
  await through(world, use(world, b, "harvest", { area: "north_field", count: 2 }).until);
  assert.equal(activity.status, "active");
  assert.deepEqual(activity.objectives.map((o) => o.done), [2, 1]);
  assert.equal(world.farm.plots.filter((p) => p.crop).length, 1);
});

test("WP06 越权代答、虚假分工、未来规划位置、无效参数均不修改约定", () => {
  const world = fresh(3);
  const [a, b, c] = bots(world);
  world.bots.delete(c.id);
  const activity = propose(world);
  world.bots.set(c.id, c);
  const before = structuredClone(activity);
  command(world, c, { action: "accept", id: activity.id, revision: 1 }, false);
  command(world, a, { action: "schedule", id: activity.id, revision: 1 }, false);
  command(world, a, { action: "complete", id: activity.id, revision: 1 }, false);
  assert.deepEqual(activity, before);
  const plan = new ActionPlan(world.time);
  plan.push({ type: "go", minutes: 10 });
  assert.equal(executeTool({ world, bot: b, plan }, "shared_activity", { action: "accept", id: activity.id, revision: 1 }).ok, true);
  assert.equal(plan.actions[0]?.afterSocial?.length, 1);
  assert.deepEqual(activity, before);
  for (const override of [
    { starts_at: NaN }, { position: { map: "farm", x: Infinity, y: 12 } }, { position: { map: "unknown", x: 1, y: 1 } },
    { kind: "handoff", objectives: [{ bot_id: a.id, action: "give", with_id: b.id, item: "wood", count: 1 }] },
    { participants: ["not-a-bot"] },
  ]) {
    command(world, a, { action: "propose", title: "无效邀请", kind: "gathering", participants: [b.id], position: a.position,
      starts_at: world.time, ends_at: world.time + 30, ...override }, false);
  }
  assert.equal(world.townLife.sharedActivities!.length, 1);
  assert.equal(commandSharedActivity(world, a, { action: "list" }).ok, true);
});

function fieldDate(world: GameWorld, task = "water", options = {}) {
  const [a,b] = bots(world);
  command(world,a,{action:"propose",kind:"labor",task,field:"north_field",when:"今天06:00",with:[b.id],...options});
  const date = world.townLife.sharedActivities!.at(-1)!;
  command(world,b,{action:"accept",id:date.id,revision:1});
  return date;
}

for (const task of ["water","harvest"]) test("田块分工按真实格数均分、回读、去重：" + task, async () => {
  const world = fresh();
  crops(world);
  const [a,b] = bots(world);
  const date = fieldDate(world,task);
  assert.deepEqual(date.objectives.map(o=>o.count),[1,1]);
  await through(world,world.time);
  const act = use(world,a,task,{area:"north_field",count:1});
  assert.equal(date.objectives[0]!.done,0);
  await through(world,act.until);
  observeSharedActivityAction(world,a,act);
  assert.equal(date.fieldWork!.contributions[a.id],1);
  const copy = new GameWorld(deserializeWorld(serializeWorld(world)),{agent:idle});
  assert.match(sharedActivitiesFor(copy,b.id)[0]!.guidance!,/可做1格.*1\/1/);
  await through(copy,use(copy,copy.bots.get(b.id)!,task,{area:"north_field",count:1}).until);
  assert.equal(copy.townLife.sharedActivities![0]!.status,"completed");
});

test("超过自己的份额可选择代劳，不给搭档虚记功劳",async()=>{
  const world=fresh();
  crops(world);
  const [a,b]=bots(world);
  const date=fieldDate(world);
  await through(world,world.time);
  const plan=new ActionPlan(world.time);
  const args={area:"north_field",count:2};
  const warn=executeTool({world,bot:a,plan},"water",args);
  assert.equal(warn.ok,false);
  assert.match(JSON.stringify(warn),/proceed=true/);
  assert.equal(plan.actions.length,0);
  assert.ok(world.farm.plots.every(p=>!p.wateredToday));
  await through(world,use(world,a,"water",{...args,proceed:true}).until);
  await through(world,date.endsAt);
  assert.deepEqual(date.objectives.map(o=>o.done),[1,0]);
  assert.equal(date.status,"missed");
  assert.match(date.outcomeSummary!,/代劳/);
  assert.ok(b.memory.some(m=>m.text.includes("代劳")));
});

test("雨天已湿不虚记个人进度",async()=>{
  const world=fresh();
  crops(world);
  const date=fieldDate(world);
  world.weather.type="rain";
  for(const p of world.farm.plots) p.wateredToday=true;
  await through(world,date.endsAt);
  assert.match(date.outcomeSummary!,/无需再浇/);
  assert.ok(date.objectives.every(o=>o.done===0));
});

test("尚未到出发时间也能预判小憩冲突，允许坚持，不自动改约",()=>{
  const world=fresh();
  const [a,b]=bots(world);
  command(world,a,{action:"propose",kind:"gathering",when:"今天06:30",with:[b.id]});
  const date=world.townLife.sharedActivities![0]!;
  command(world,b,{action:"accept",id:date.id,revision:1});
  a.energy=60;
  const ctx={world,bot:a,plan:new ActionPlan(world.time)};
  const result=executeTool(ctx,"nap",{});
  assert.match(JSON.stringify(result),/06:45/);
  assert.equal(ctx.plan.elapsed,0);
  assert.ok(executeTool(ctx,"nap",{proceed:true}).ok);
  assert.equal(ctx.plan.elapsed,45);
  assert.equal(date.status,"scheduled");
});

test("提前浇水可坚持执行，别的田不抵账；改期保留分工但须重新确认",async()=>{
  const world=fresh();
  crops(world);
  const [a,b]=bots(world);
  const date=fieldDate(world,"water",{when:"今天07:00"});
  command(world,a,{action:"reschedule",id:date.id,revision:1,when:"今天08:00"});
  assert.match(sharedActivitiesFor(world,b.id)[0]!.guidance!,/07:00.*重新确认/);
  assert.equal(date.responses[b.id]!.status,"pending");
  command(world,b,{action:"accept",id:date.id,revision:2});
  const args={area:"north_field",count:1};
  assert.match(JSON.stringify(executeTool({world,bot:a,plan:new ActionPlan(world.time)},"water",args)),/时段外/);
  await through(world,use(world,a,"water",{...args,proceed:true}).until);
  await through(world,date.startsAt);
  world.farm.plots.push({...world.farm.plots[1]!,id:"other",area:"south_field",x:23});
  await through(world,use(world,b,"water",{area:"south_field",count:1}).until);
  assert.deepEqual(date.objectives.map(o=>o.done),[0,0]);
  await through(world,use(world,b,"water",args).until);
  await through(world,date.endsAt);
  assert.match(date.outcomeSummary!,/部分完成/);
});

test("同田播种分头完成，不替居民决定好感",async()=>{
  const world=fresh();
  crops(world);
  const [a,b]=bots(world);
  for(const p of world.farm.plots) delete p.crop;
  for(const bot of [a,b]) bot.bag.push({id:"parsnip",name:"防风草种子",kind:"seed",count:1});
  b.position={map:"farm",x:15,y:12};
  const date=fieldDate(world,"plant");
  const prior=a.relationships.get(b.id);
  await through(world,world.time);
  for(const bot of [a,b]) {
    await through(world,use(world,bot,"plant",{area:"north_field",seed:"防风草种子",count:1}).until);
    bot.position={map:"farm",x:15,y:12};
  }
  assert.match(date.outcomeSummary!,/分头完成/);
  assert.equal(date.status,"completed");
  assert.equal(a.relationships.get(b.id),prior);
});

test("小聚 place 支持田号与田名，非法 position 报错提示英文地图 ID",()=>{
  const world=fresh();
  crops(world);
  const [a,b]=bots(world);
  const okRes=commandSharedActivity(world,a,{action:"propose",kind:"gathering",with:[b.id],place:"1号田",when:"今天08:00"});
  assert.equal(okRes.ok,true,JSON.stringify(okRes));
  const act=world.townLife.sharedActivities!.at(-1)!;
  assert.equal(act.position.map,"farm");
  const badRes=commandSharedActivity(world,a,{action:"propose",kind:"gathering",with:[b.id],position:{map:"农场",x:0,y:0},when:"今天09:00"});
  assert.equal(badRes.ok,false);
  assert.match(badRes.error!,/farm\/town/);
});

test("跨窗浇水预占让出：退还体力、保留后续行程、读档保真、搭档自行接手完成分工",async()=>{
  let world=fresh();
  crops(world);
  const [a,b]=bots(world);
  const date=fieldDate(world,"water",{when:"今天08:00"});
  await through(world,date.startsAt);
  // 阿青先完成自己份额的1格，再排小憩+超时浇水（09:00后）
  await through(world,use(world,a,"water",{area:"north_field",count:1}).until);
  a.energy=60;
  const plan=new ActionPlan(world.time);
  const nap1=executeTool({world,bot:a,plan},"nap",{proceed:true});
  assert.equal(nap1.ok,true,JSON.stringify(nap1));
  const nap2=executeTool({world,bot:a,plan},"nap",{proceed:true});
  assert.equal(nap2.ok,true,JSON.stringify(nap2));
  const lateWaterRes=executeTool({world,bot:a,plan},"water",{area:"north_field",count:1,proceed:true});
  assert.equal(lateWaterRes.ok,true,JSON.stringify(lateWaterRes));
  for(const act of plan.actions) world.schedule({type:"action_done",bot:a.id,at:act.until,action:act});
  const lateWater=plan.actions.find(act=>act.type==="water")!;
  assert.ok(lateWater && lateWater.startedAt>date.endsAt);
  const energyAfterReserve=a.energy;
  assert.equal(world.farm.plots.filter(p=>p.area==="north_field"&&!p.wateredToday).length,0);
  // 构造搭档来话线程与收件回执
  const threadId="yield-thread-1";
  world.townLife.threads.push({id:threadId,participants:[a.id,b.id],turns:[{speakerId:b.id,at:world.time,map:b.position.map,text:"最后那格超截止了，能让出来我来浇吗？",tone:"friendly"}]});
  const receipt={botId:a.id,threadId,heardTurns:[0],at:world.time};
  // 越权：阿梨不能替阿青让出
  const badOwner=executeResidentSocialTool(world,b,[{botId:b.id,threadId,heardTurns:[0],at:world.time}],"shared_activity",{action:"yield_water",thread_id:threadId,id:date.id,revision:date.revision,batch:lateWater.startedAt});
  assert.equal(badOwner.ok,false);
  // 本人自愿让出
  const yielded=executeResidentSocialTool(world,a,[receipt],"shared_activity",{action:"yield_water",thread_id:threadId,id:date.id,revision:date.revision,batch:lateWater.startedAt});
  assert.equal(yielded.ok,true,JSON.stringify(yielded));
  assert.equal(lateWater.type,"idle");
  assert.equal(lateWater.energyCost,0);
  assert.ok(a.energy>=energyAfterReserve);
  assert.equal(world.farm.plots.filter(p=>p.area==="north_field"&&!p.wateredToday).length,1);
  // 存读档后地格与活动状态保真
  world=new GameWorld(deserializeWorld(serializeWorld(world)),{agent:idle,lookaheadMinutes:0});
  assert.equal(world.farm.plots.filter(p=>p.area==="north_field"&&!p.wateredToday).length,1);
  const [,bReloaded]=bots(world);
  const takeOver=use(world,bReloaded,"water",{area:"north_field",count:1});
  await through(world,Math.max(takeOver.until,date.endsAt));
  const settled=world.townLife.sharedActivities!.find(x=>x.id===date.id)!;
  assert.deepEqual(settled.objectives.map(o=>o.done),[1,1]);
  assert.equal(settled.status,"completed");
});

test("浇水批次已经开始后拒绝让出",async()=>{
  const world=fresh();
  crops(world);
  const [a,b]=bots(world);
  const date=fieldDate(world,"water",{when:"今天08:00"});
  await through(world,date.startsAt);
  const act=use(world,a,"water",{area:"north_field",count:1});
  // 当前时间已到或超过 startedAt（动作已经开始）
  world.time=act.startedAt;
  const threadId="yield-thread-2";
  world.townLife.threads.push({id:threadId,participants:[a.id,b.id],turns:[{speakerId:b.id,at:world.time,map:b.position.map,text:"这批能让出来吗？",tone:"friendly"}]});
  const receipt={botId:a.id,threadId,heardTurns:[0],at:world.time};
  const res=executeResidentSocialTool(world,a,[receipt],"shared_activity",{action:"yield_water",thread_id:threadId,id:date.id,revision:date.revision,batch:act.startedAt});
  assert.equal(res.ok,false);
  assert.match(String(res.error),/尚未开始/);
});

test("农舍外时间充裕时调 sleep 先改为走回农舍并提示屋里同伴，临近午夜直接兜底入睡",()=>{
  const world=fresh();
  const [a,b]=bots(world);
  b.position={map:"house",x:6,y:5};
  b.currentAction={type:"idle",target:"television",startedAt:world.time,until:world.time+20,energyCost:0,desc:"看电视 · 雾中的松林"};
  // 21:30 在农场：时间充裕，第一次 sleep 先改为走回农舍
  world.time=21*60+30;
  const plan=new ActionPlan(world.time);
  const first=executeTool({world,bot:a,plan,confirmSleepAtHome:true},"sleep",{});
  assert.equal(first.ok,true,JSON.stringify(first));
  assert.equal(first.待确认入睡,true);
  assert.equal(a.position.map,"house");
  assert.equal(plan.actions.some(act=>act.type==="sleep"),false);
  assert.match(JSON.stringify(first.屋里同伴),/阿梨/);
  // 回到农舍后再调 sleep，直接安排上床
  const second=executeTool({world,bot:a,plan,confirmSleepAtHome:true},"sleep",{});
  assert.equal(second.ok,true,JSON.stringify(second));
  assert.equal(second.待确认入睡,undefined);
  // 23:48 在农场：临近午夜，直接兜底安排回家入睡
  const worldLate=fresh();
  const [aLate]=bots(worldLate);
  worldLate.time=23*60+48;
  const planLate=new ActionPlan(worldLate.time);
  const lateRes=executeTool({world:worldLate,bot:aLate,plan:planLate,confirmSleepAtHome:true},"sleep",{});
  assert.equal(lateRes.ok,true,JSON.stringify(lateRes));
  assert.equal(lateRes.待确认入睡,undefined);
});

for (const delay of [2,6]) test("约钓收竿缓冲 "+delay,async()=>{
  const world=fresh();
  const start=world.time;
  const act=propose(world,"fishing",undefined,start+60);
  agree(world,act);
  for(const [i,b] of bots(world).entries()){
    const plan=new ActionPlan(start+(i===0?1:delay));
    const action=plan.push({type:"fish",minutes:60});
    action.position={...b.position};
    world.schedule({type:"action_done",at:action.until,bot:b.id,action});
  }
  await through(world,start+67);
  assert.equal(act.status,delay===2?"completed":"missed");
  assert.equal(act.endsAt,start+60);
});
test("已经睡觉或同轮已在等候时不再追加寻人",()=>{
  const world=fresh();
  const [bot,b]=bots(world);
  const ctx={world,bot,plan:new ActionPlan(world.time)};
  const seek=()=>executeTool(ctx,"go",{place:b.name,wait_minutes:15});
  assert.ok(seek().ok);
  assert.equal(seek().ok,false);
  b.asleep=true;
  assert.equal(executeTool({...ctx,plan:new ActionPlan(world.time)},"go",{place:b.name}).ok,false);
});
test("同轮重复传话，中间查看环境也不会无限重试",async()=>{
  const world=fresh();
  const [bot,b]=bots(world);
  let calls=0;
  const runner=makeAgentRunner({llm:async()=>{
    calls++;
    return {content:null,toolCalls:[{id:String(calls),name:calls===3?"look":"talk",
      arguments:calls===3?{}:{to:[b.name],text:"一起去吗？"}}]};
  }});
  const plan=new ActionPlan(world.time);
  await runner(bot,world,plan,{});
  assert.equal(calls,4);
  assert.equal(plan.actions.filter(a=>a.type==="talk").length,1);
});

test("共餐按实际在场提示，传话不能代替吃饭", async () => {
  const world = fresh();
  const [bot, peer] = bots(world);
  const meal = propose(world, "meal");
  agree(world, meal);
  await through(world, world.time);
  const hint = () => sharedActivitiesFor(world, bot.id)[0]!.guidance ?? "";
  assert.match(hint(), /大家已到齐.*eat/);
  const ctx = {world, bot, plan:new ActionPlan(world.time)};
  assert.equal(executeTool(ctx,"go",{place:peer.name}).ok,false);
  assert.ok(executeTool(ctx,"talk",{to:[peer.name],text:"一起吃吧"}).ok);
  assert.match(hint(), /还需实际进食/);
  peer.asleep = true;
  assert.match(hint(), /当前不在场/);
  assert.equal(meal.sharedMealAt, undefined);
});

for (const [count,minutes,expected] of [[1,40,13],[3,40,12],[3,90,8]]) test("长计划在完整批次后让出多人时钟，居民数="+count+"，分钟="+minutes, async () => {
  const world = fresh(count);
  const [bot] = bots(world);
  let calls = 0;
  const runner = makeAgentRunner({llm:async () => {
    calls++;
    return {content:null,toolCalls:[{id:String(calls), name:calls===13?"done":"look", arguments:{}}]};
  }});
  const plan = new ActionPlan(world.time);
  plan.push({type:"idle",minutes});
  await runner(bot,world,plan,{});
  assert.equal(calls,expected);
  assert.equal(plan.elapsed,minutes);
});

test("三人档空计划连续查看不耗尽整轮模型预算", async () => {
  const world = fresh(3);
  const [bot] = bots(world);
  let calls = 0;
  const runner = makeAgentRunner({llm:async () => ({
    content:null,toolCalls:[{id:String(++calls),name:"look",arguments:{}}]
  })});
  const plan = new ActionPlan(world.time);
  await runner(bot,world,plan,{});
  assert.equal(calls,3);
  assert.equal(plan.actions.length,0);
});

test("等人作为计划结束点：不预排后续催款或转账，取消活动时提前结束等候", async () => {
  const world = fresh();
  const [a, b] = bots(world);
  const start = world.time;
  const activity = propose(world, "gathering", undefined, start + 60);
  agree(world, activity);
  await through(world, start);

  // 模型在同一批里试图先等 60 分钟再催款和转账：必须在等候处收尾，后续工具不执行
  let calls = 0;
  b.wallet = 500;
  const runner = makeAgentRunner({
    llm: async () => {
      calls++;
      return {
        content: null,
        toolCalls: [
          { id: "1", name: "go", arguments: { place: a.id, activity_id: activity.id, wait_minutes: 60 } },
          { id: "2", name: "talk", arguments: { to: [a.id], text: "怎么还没付460G？" } },
          { id: "3", name: "transfer_gold", arguments: { target: a.id, amount: 100, operation_id: "after-wait-1" } },
        ],
      };
    },
  });
  const plan = new ActionPlan(world.time, 180);
  const res = await runner(b, world, plan, {});
  assert.equal(calls, 1);
  assert.equal(res.nextWakeIn, 1);
  assert.equal(plan.actions.some((act) => act.type === "talk"), false);
  assert.equal(b.wallet, 500);
  const wait = plan.actions.at(-1)!;
  assert.equal(wait.type, "idle");
  assert.equal(wait.interaction?.kind, "resident-seek");
  assert.equal(wait.interaction.waiting, true);

  // 取消活动时，等候提前结束且不会误报碰面
  world.schedule({ type: "action_done", at: wait.until, bot: b.id, action: wait });
  world.schedule({ type: "wakeup", at: wait.until + 1, bot: b.id });
  const cancelled = executeTool({ world, bot: a, plan: new ActionPlan(world.time, 60) }, "shared_activity", {
    action: "cancel", id: activity.id, revision: activity.revision, reason: "临时改期",
  });
  assert.ok(cancelled.ok, String(cancelled.error));
  assert.equal(wait.until, world.time);
  assert.equal(b.nextWakeAt, world.time);
  finishResidentExchange(world, b, wait);
  assert.match(wait.desc ?? "", /已取消/);
});

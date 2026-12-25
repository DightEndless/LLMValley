import {createTown} from "../core/new-town.ts";
import {trackAt} from "../core/copper-track.ts";
import {toRenderWorld} from "../render/export-state.ts";
import {scalePartyMonster,simulatePartyEncounter} from "../core/party-expedition.ts";
import {addToBag,bagUsage,canAddToBag} from "../core/inventory.ts";
import {deliverLoot} from "../core/loot-delivery.ts";
import {ensureWorldTree} from "../core/world-tree.ts";
import {armedCombatStats,simulateTowerBattle} from "../core/mine.ts";
import {DEFAULT_TOOL_LEVELS} from "../core/tool-levels.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createShallow,
  jointGuard,
  expeditionStats,
  advanceShallow,
  survey,
  settle,
  type Site,
} from "../core/shallow.ts";
import { makeWorld } from "../data/init-world.ts";
import { townPlaces } from "../data/town.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { executeTool } from "../agent/tools.ts";
import { dailyEntries } from "../agent/context.ts";
import {animal,fauna,fieldGuide} from "../core/mine-fauna.ts";
import {stories} from "../core/mine-stories.ts";

test("同档单挑：武器优势随敌人和装备档位改变",()=>{
  const {b}=setup();
  for(const [site,level,cleared,best] of [
    ["fork",1,0,"长枪"],["steam",1,8,"双刃"],["nest",1,0,"战锤"],["nest",2,0,"长剑"]
  ] as const){
    const enemy=fauna.find(f=>f.site===site)!.monster;
    const bot={...b,maxMineFloor:cleared,gear:{weaponLevel:level,armorLevel:level}};
    const fights=(["长剑","双刃","战锤","长枪"] as const).map(weapon=>({
      weapon,...simulateTowerBattle(armedCombatStats(bot,1,0,weapon),100,enemy,b.name)
    }));
    const winner=fights.find(f=>f.weapon===best)!;
    assert.ok(winner.won&&fights.every(f=>f===winner||!f.won||winner.hpLost<f.hpLost),site+level+best);
  }
});

test("伏击自动战报、胜后共享清场、战败撤离与复苏",()=>{
  const {b}=setup();
  const i={cycle:1,revision:0,choice:"bend",departure:500};
  for(let seed=1;seed<=100;seed++){
    const z=createShallow(seed);
    const arrive=(id:string)=>{z.miners[id]={at:"camp",seen:["camp"],kit:true,rev:0,tips:[]};};
    arrive(b.id);
    i.cycle=z.start;
    b.hp=b.energy=100;
    assert.ok(!settle(z,b,i,525).error);
    if(!b.lastMineReport?.encounters.length)continue;
    assert.ok(z.miners[b.id]?.guardLog?.rounds.length);
    assert.ok(z.rooms.bend?.quiet);
    const friend={...b,id:"friend"};
    arrive(friend.id);
    assert.ok(!settle(z,friend,i,530).error);
    assert.equal(friend.lastMineReport?.encounters.length,0);
    for(const revive of [false,true]){
      const other=createShallow(seed);
      other.miners[b.id]={at:"camp",seen:["camp"],kit:true,rev:0,tips:[]};
      b.hp=1;
      b.bag=revive?[itemStack(catalogItem("lumen_revive_elixir")!,2)]:[];
      assert.ok(!settle(other,b,i,525).error);
      assert.equal(b.lastMineReport.victory,false);
      assert.equal(other.miners[b.id]?.at,revive?"bend":undefined);
      assert.equal(b.hp,revive?30:1);
      if(revive)assert.equal(b.bag[0]?.count,1);
    }
    return;
  }
  assert.fail("未生成伏击");
});

test("伏击只有同队同房自动参战，普通怪不增强，战利品只分一份",()=>{
  for(let seed=1;seed<=100;seed++){
    const {b,w}=setup();
    const z=createShallow(seed);
    const place=(id:string,team:string,at:"camp"|"bend")=>{
      const x=id===b.id?b:{...structuredClone(b),id,name:id};
      w.bots.set(id,x);
      z.miners[id]={at,team,seen:[at],kit:true,rev:0,tips:[]};
      return x;
    };
    place(b.id,b.id,"camp");
    const ally=place("ally",b.id,"bend"),guest=place("guest","other","bend"),away=place("away",b.id,"camp");
    const monster=animal(z,"bend")?.monster;
    if(!monster)continue;
    const count=()=>[b,ally].flatMap(x=>x.bag).filter(x=>x.id===monster.dropId).reduce((n,x)=>n+x.count,0);
    const before=count(),energy=ally.energy;
    assert.ok(!settle(z,b,{cycle:z.start,revision:0,choice:"bend",departure:500},525,w.bots,w).error);
    const report=b.lastMineReport!;
    if(!report.encounters.length)continue;
    assert.deepEqual(report.partyMembers?.map(x=>x.botId),[b.id,ally.id]);
    assert.equal(report.encounters[0]!.hp,monster.hp);
    assert.equal(report.encounters[0]!.atk,monster.atk);
    assert.equal(ally.energy,energy);
    assert.equal(ally.lastMineReport?.expeditionId,report.expeditionId);
    assert.equal(guest.lastMineReport,undefined);
    assert.equal(away.lastMineReport,undefined);
    assert.equal(count()-before,monster.dropCount+1);
    assert.equal(z.miners.ally?.log?.length,1);
    return;
  }
  assert.fail("未触发伏击");
});

test("闲趣只花时间，每期每人一次",()=>{
  const {b,z}=setup();
  z.miners[b.id]={at:"camp",seen:["camp"],kit:true,rev:0,tips:[]};
  const before=JSON.stringify([b.hp,b.energy,b.bag,b.wallet]);
  const result=settle(z,b,{cycle:z.start,revision:0,choice:"idle"},500);
  assert.match(result.summary??"",/老师/);
  assert.equal(JSON.stringify([b.hp,b.energy,b.bag,b.wallet]),before);
  assert.ok(!survey(z,b).choices.some(x=>x.id==="idle"));
});

test("三区自然地图能生成全部18类奇遇，首次到场后不会重复领取",()=>{
  const kinds=new Set<string>();
  const {b}=setup();
  for(let seed=0;seed<120;seed++){
    const z=createShallow(seed);
    for(const site of Object.keys(z.rooms) as Site[]){
      const r=z.rooms[site]!;
      const origin=r.links[0];
      if(!origin||["station","blue","vent","nest","crab","eel"].includes(site))continue;
      z.miners[b.id]={rev:0,at:origin,seen:[origin],tips:[],kit:true};
      b.hp=100;b.energy=100;b.bag=[];
      const result=settle(z,b,{cycle:z.start,revision:0,choice:site,departure:500},530);
      if(result.error||!r.event)continue;
      kinds.add(r.event.kind);
      if(r.event.kind==="倒灌"){
        const miner=z.miners[b.id]!;
        assert.equal(miner.at,origin);
        assert.equal(miner.trail,undefined);
        assert.equal(miner.arrivedFrom,site);
        const next=survey(z,b,530);
        assert.notEqual(next.revision,0);
        const stale=settle(z,b,{cycle:z.start,revision:0,choice:site,departure:530},560);
        assert.ok(stale.error);
        assert.equal(miner.at,origin);
      }
      if(r.event.kind==="饭盒"||r.event.kind==="沉积"){
        assert.ok(r.event.done);
        assert.equal(b.bag.length,1);
        assert.ok(!survey(z,b).choices.some(c=>c.id==="ev:take"));
      }
    }
  }
  assert.equal(kinds.size,18,[...kinds].join("、"));
});

test("奇遇：90条独立见闻，矿车共同清理只结算一次",()=>{
  assert.equal(new Set(Object.values(stories).flat()).size,90);
  const {z,b,step}=setup();
  step("enter");step("fork");
  const other={...structuredClone(b),id:"two",name:"小言"};
  z.miners.two=structuredClone(z.miners[b.id]!);
  z.rooms.fork!.event={kind:"矿车",day:1,roll:0};
  step("ev:pair");
  assert.ok(!survey(z,b).choices.some(c=>c.id==="ev:pair"));
  const intent={...survey(z,other),choice:"ev:pair"};
  assert.ok(settle(z,other,intent,600).summary);
  assert.ok(settle(z,other,intent,601).error);
  assert.equal(other.bag.find(x=>x.id==="copper_ore")?.count,4);
});

test("塌方：单人90分钟、救援读档、再次经过保留共同痕迹",()=>{
  for(const solo of [true,false]){
    const {z,w,b,step}=setup();
    step("enter");step("fork");
    const other={...structuredClone(b),id:"two",name:"小言"};
    if(!solo)z.miners.two={...structuredClone(z.miners[b.id]!),name:"小言"};
    z.rooms.fork!.event={kind:"塌方",day:1,roll:1};
    step("ev:risk");
    assert.ok(!survey(z,b).choices.some(c=>c.id==="exit"));
    assert.equal(survey(z,b).choices.find(c=>c.id==="ev:dig")?.minutes,30);
    step("ev:dig");
    assert.equal(deserializeWorld(serializeWorld(w)).townLife.shallow!.rooms.fork!.event?.left,2);
    step("ev:dig");
    const late={...survey(z,b),choice:"ev:dig"};
    const last=solo?b:other;
    assert.ok(settle(z,last,{...survey(z,last),choice:"ev:dig"},610).summary);
    assert.ok(settle(z,b,late,610).error);
    assert.ok(survey(z,b).choices.some(c=>c.id==="exit"));
    advanceShallow(z,2,1);step("enter");
    assert.match(step("fork").note!,solo?/独自/:/小言/);
    advanceShallow(z,6,1);
    assert.equal(z.rooms.fork!.event,undefined);
  }
});

test("全队受困：可合挖、破岩包只扣一个，午夜兜底不删背包",()=>{
  for(const pack of [true,false]){
    const {z,w,b,step}=setup();
    step("enter");step("fork");
    z.miners[b.id]!.team=b.id;
    z.miners.two={...structuredClone(z.miners[b.id]!),name:"小言"};
    const other={...structuredClone(b),id:"two",name:"小言"};
    w.bots.set("two",other);
    z.rooms.fork!.event={kind:"塌方",day:1,roll:1};
    step("ev:risk");
    assert.ok(survey(z,other).choices.some(c=>c.id==="ev:dig"));
    assert.ok(!survey(z,other).choices.some(c=>c.id==="exit"));
    if(pack){
      b.bag.push(itemStack(catalogItem("rock_breaker_pack")!,2));
      step("ev:pack");
      assert.equal(b.bag.find(x=>x.id==="rock_breaker_pack")?.count,1);
      assert.ok(survey(z,other).choices.some(c=>c.id==="exit"));
    }else{
      const bag=structuredClone(b.bag);
      w["runDailyTick"](2);
      assert.match(z.miners[b.id]!.homecoming!,/紧急撤离/);
      assert.equal(z.miners.two.at,undefined);
      assert.deepEqual(b.bag,bag);
    }
  }
});

test("生物志：跟随完成收录，资料共享，目击独立，读档不重领",()=>{
  const {z,b,w,step}=setup();
  assert.equal(new Set(fauna.map(f=>f.monster.id)).size,21);
  for(const f of fauna)assert.ok(catalogItem(f.monster.dropId),f.monster.name);
  step("enter");step("fork");
  assert.equal(fieldGuide(z,b.id)[0]?.习性,undefined);
  step("watch");step("track");
  assert.ok(!survey(z,b).choices.some(c=>["track","hunt"].includes(c.id)));
  const saved=deserializeWorld(serializeWorld(w)).townLife.shallow!;
  assert.equal(fieldGuide(saved,"other")[0]?.本人目击,0);
  assert.ok(fieldGuide(saved,b.id)[0]?.素材);
  assert.ok(!survey(saved,b).choices.some(c=>c.id==="track"));
  const rolls=new Set<boolean>();
  for(let day=1;day<101;day+=5)rolls.add(!!animal(createShallow(17,day),"camp"));
  assert.equal(rolls.size,2);
});
test("生物志：普通战斗不发守关资格",()=>{
  const {z,b,step}=setup();
  step("enter");step("fork");step("ford");step("hunt");
  assert.equal(b.lastMineReport?.playback[1]?.kind,"combat");
  assert.equal(z.defeated,false);
  assert.ok(!z.miners[b.id]?.cleared);
  assert.ok(z.miners[b.id]?.guardLog?.rounds.length);
  assert.equal(fieldGuide(z,b.id).find(x=>x.名称==="碎石精")?.战胜,1);
});
import { serializeWorld, deserializeWorld } from "../core/save.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { MINE_ENTRANCE_POS } from "../core/mine.ts";
import type { OpenMineSession } from "../core/shallow-turn.ts";
import { busy,divideOre } from "../core/shallow-turn.ts";
import type { Intent } from "../core/shallow.ts";

test("最后五份铜矿按提交顺序预留，存读档后照原数发放", async () => {
  const { w, b, z, step } = setup();
  step("enter");
  step("fork");
  step("copper");
  z.rooms.copper!.fifths = 25;
  w.queue = [];
  for (const id of [b.id, "two", "three"]) {
    const x = id === b.id ? b : { ...structuredClone(b), id };
    w.bots.set(id, x);
    z.miners[id] = structuredClone(z.miners[b.id]!);
    const intent: Intent = {
      cycle: z.start,
      revision: z.miners[id]!.rev,
      choice: "dig",
    };
    const error = busy(w, x, intent);
    if (id === "three") {
      assert.match(error!, /预留/);
      continue;
    }
    assert.equal(error, undefined);
    assert.equal(intent.reserved, id === b.id ? 4 : 1);
    assert.equal(intent.node,id===b.id?0:1);
    const until = w.time + (id === b.id ? 25 : 20);
    w.schedule({
      type: "action_done",
      at: until,
      bot: id,
      action: {
        type: "mine",
        startedAt: w.time,
        until,
        energyCost: 8,
        target: "shallow_trip",
        args: { intent },
      },
    });
  }
  const restored = new GameWorld(deserializeWorld(serializeWorld(w)), {
    agent: async () => ({ nextWakeIn: 120 }),
  });
  for (let j = 0; j < 40 && restored.time < w.time + 25; j++)
    await restored.step();
  assert.equal(restored.townLife.shallow!.rooms.copper!.fifths, 0);
  assert.equal(restored.bots.get("two")!.lastMineReport!.gained[0], "铜矿石×1");
  const first=restored.bots.get("two")!.lastMineReport!.route!.at(-1)!.gallery!;
  const last=restored.bots.get(b.id)!.lastMineReport!.route!.at(-1)!.gallery!;
  assert.deepEqual(first.after[1],[2,0,1,1]);
  assert.deepEqual(last.before,first.after);
  assert.deepEqual(last.after[1],[0,0,0,0]);
  assert.notEqual(first.track.to.x,last.track.to.x);
  restored.townLife.shallow!.rooms.copper!.fifths=60;
  assert.deepEqual(last.after[1],[0,0,0,0]);
});

test("同地居民可组成临时小队，协作采矿提高产量但不共用背包", () => {
  const { z, b, step } = setup();
  const partner = { ...structuredClone(b), id: "partner", name: "小言" };
  step("enter");
  step("fork");
  step("copper");
  z.miners[partner.id] = structuredClone(z.miners[b.id]!);
  z.miners[partner.id]!.at = "copper";
  const view = survey(z, b);
  const invite = view.choices.find((c) => c.id === "invite_team_partner");
  assert.ok(invite);
  const sent = settle(
    z,
    b,
    { cycle: z.start, revision: view.revision, choice: invite!.id },
    0,
  );
  assert.match(sent.summary!, /发出临时小队邀请/);
  assert.equal(z.miners[b.id]!.team, undefined);
  const acceptView = survey(z, partner);
  const accept = acceptView.choices.find((c) => c.id === "accept_team_" + b.id);
  assert.ok(accept);
  const consent = settle(
    z,
    partner,
    { cycle: z.start, revision: acceptView.revision, choice: accept!.id },
    0,
  );
  assert.match(consent.summary!, /组成临时采矿小队/);
  assert.equal(z.miners[b.id]!.team, b.id);
  assert.equal(z.miners.partner!.team, b.id);
  z.rooms.copper!.capacity=14;
  z.rooms.copper!.fifths=70;
  const before = z.rooms.copper!.fifths;
  const mining = settle(
    z,
    b,
    {
      cycle: z.start,
      revision: z.miners[b.id]!.rev,
      choice: "dig",
      reserved: 4,
    },
    0,
  );
  const sharedRun = {
    type: "action_done",
    at: 30,
    bot: b.id,
    action: {
      type: "mine",
      target: "shallow_trip",
      args: {
        intent: {
          cycle: z.start,
          revision: z.miners[b.id]!.rev,
          choice: "dig",
          reserved: 4,
        },
      },
    },
  };
  const simulation = {
    queue: [sharedRun],
    townLife: { shallow: z },
    bots: new Map([
      [b.id, b],
      ["partner", partner],
    ]),
  };
  const partnerIntent: Intent = {
    cycle: z.start,
    revision: z.miners.partner!.rev,
    choice: "dig",
  };
  busy(simulation as never, partner, partnerIntent);
  assert.equal(partnerIntent.reserved, 5);
  const mined = settle(
    z,
    partner,
    {
      cycle: z.start,
      revision: z.miners.partner!.rev,
      choice: "dig",
      reserved: 5,
    },
    0,
  );
  assert.ok(mining.summary);
  assert.ok(mined.summary);
  assert.equal(z.rooms.copper!.fifths, before - 45);
  assert.equal(partner.bag.length, b.bag.length);
});

test("三日三人：留言只在现场可见，后来者可直接过桥", () => {
  const { z, b, step } = setup();
  step("enter");
  step("fork");
  step("ford");
  step("mark", "带木材来");
  step("exit");
  for (const day of [2, 3]) {
    advanceShallow(z, day, 3);
    const x = { ...structuredClone(b), id: "day" + day, energy: 100 };
    for (const choice of [
      "enter",
      "fork",
      "ford",
      day === 2 ? "bridge" : "west",
    ]) {
      const { cycle, revision, 留言 } = survey(z, x);
      if (choice === "ford") assert.deepEqual(留言, []);
      if (choice === "bridge") assert.equal(留言?.[0]?.[2], "带木材来");
      assert.ok(settle(z, x, { cycle, revision, choice }, 0).summary);
    }
  }
  assert.equal(z.miners.day3!.at, "west");
});

function setup(openMineSession?: OpenMineSession) {
  const w = new GameWorld(
    makeWorld({
      botPersona: {
        name: "小深",
        traits: [],
        background: "探矿",
        speechStyle: "简短",
        likes: [],
        dislikes: [],
      },
    }),
    { openMineSession, agent: async () => ({ nextWakeIn: 120 }) },
  );
  const b = w.bots.get("bot_1")!;
  b.position = { ...MINE_ENTRANCE_POS };
  b.bag.push(
    itemStack(catalogItem("wood")!, 14),
    itemStack(catalogItem("stone")!, 6),
  );
  assert.ok(w.townLife.shallow,"新档默认开启远征");
  const z = (w.townLife.shallow = createShallow(17));
  function step(choice: string, mark?: string) {
    const { cycle, revision } = survey(z, b);
    const result = settle(z, b, { cycle, revision, choice, mark }, w.time);
    assert.ok(result.summary, choice + ":" + result.error);
    return result;
  }
  return { w, b, z, step };
}
import { ensureBotResearch } from "../core/research.ts";
for (const [site,metal] of [["copper","铜"],["ice","铁"],["gold","金"]] as const) {
  test("个人路线只展示已发现矿脉，采空、补充和改道："+metal,()=>{
    const {b,z,step}=setup();
    step("enter");
    const notes=()=>survey(z,b).个人路线.join("；");
    const hidden = notes();
    const room=z.rooms[site]!;
    assert.ok(room.capacity>0);
    z.miners[b.id]!.seen.push(site);
    room.fifths=0;
    const location=survey(z,b).个人路线.find(line=>line.includes(metal+"矿余0/"))!.split("：")[0]!;
    assert.ok(!hidden.includes(location));
    assert.match(notes(),new RegExp(metal+"矿余0/"));
    advanceShallow(z,2,1);
    assert.match(notes(),new RegExp(metal+"矿余"+Math.floor(room.capacity/5)+"/"));
    advanceShallow(z,15,1);
    assert.ok(!notes().includes(location));
  });
}

test("勘察共享快照、富矿不可重领，五日刷新",()=>{
  const {b,z,step}=setup();
  ensureBotResearch(b).mining={level:5,xp:2000,spec:"ore_prospector",mastery:"vein"};
  step("enter");step("fork");step("copper");
  const before=z.rooms.copper!.fifths;
  step("vein");
  assert.equal(z.rooms.copper!.fifths,before+20);
  assert.match(survey(z,b).勘察记录.join(""),/第1日/);
  assert.ok(!survey(z,b).choices.some(c=>c.id==="vein"));
  advanceShallow(z,6,1);
  assert.equal(z.rooms.copper!.rich,undefined);
  assert.equal(survey(z,b).勘察记录.length,0);
});
test("近路要求已知双端，施工后双向可走，刷新移除",()=>{
  const {b,z,step}=setup();
  ensureBotResearch(b).mining={level:5,xp:2000,spec:"delve_warden",mastery:"tunnel"};
  step("enter");
  assert.ok(!survey(z,b).choices.some(c=>c.id==="cut:copper"));
  z.miners[b.id]!.seen.push("fork","copper");
  z.rooms.fork!.quiet=true;
  delete z.rooms.fork!.event;
  delete z.rooms.copper!.event;
  step("cut:copper");
  step("copper");
  assert.ok(survey(z,b).choices.some(c=>c.id==="station"&&c.label.includes("近路")));
  advanceShallow(z,6,1);
  assert.ok(!z.rooms.station!.links.includes("copper"));
});

test("素材袋满20后只寄存余量，读档不重复",()=>{
  const {w,b,step}=setup();
  step("enter");
  b.bagCapacity=b.bag.length;
  const gel=(n:number)=>itemStack(catalogItem("slime_gel")!,n);
  assert.ok(addToBag(b,gel(19)));
  assert.equal(canAddToBag(b,gel(2)),false);
  const result=deliverLoot(w,b,[gel(5)],"浅岩");
  assert.equal(result.pending[0]?.count,4);
  assert.equal(result.bagged[0]?.count,1);
  const restored=deserializeWorld(serializeWorld(w)).bots.get(b.id)!;
  assert.equal(restored.materialPouch,true);
  assert.equal(bagUsage(restored.bag,true).slots,b.bagCapacity);
  assert.equal(restored.bag.filter(x=>x.id==="slime_gel").reduce((n,x)=>n+x.count,0),20);
  restored.bagCapacity=b.bagCapacity+1;
  assert.ok(addToBag(restored,gel(1)));
  assert.equal(bagUsage(restored.bag,true).slots,restored.bagCapacity);
});
test("甲壳与破岩包、回程绳及单槽饰品",()=>{
  const {b,z,step,w}=setup();
  step("enter");
  const p=z.miners[b.id]!;
  p.collection=["岩甲胸针","风羽吊坠"];
  step("wear:风羽吊坠");
  assert.equal(survey(z,b).choices.find(x=>x.id==="fork")?.minutes,13);
  step("wear:岩甲胸针");
  assert.equal(survey(z,b).choices.find(x=>x.id==="fork")?.minutes,15);
  for(const id of ["rock_breaker_pack","return_rope"])assert.ok(addToBag(b,itemStack(catalogItem(id)!,1)));
  step("fork");step("copper");step("search");
  const restored=deserializeWorld(serializeWorld(w));
  assert.ok(!survey(restored.townLife.shallow!,restored.bots.get(b.id)!).choices.some(c=>c.id==="search"));
  step("fork");step("ford");
  const hp=b.hp;
  step("blast");
  assert.equal(b.lastMineReport?.encounters.length,1);
  assert.equal(hp-b.hp-b.lastMineReport!.encounters[0]!.hpLost,7);
  assert.equal(b.bag.find(x=>x.id==="hard_carapace")?.count,5);
  step("rope");
  assert.equal(p.at,"station");
  assert.ok(!b.bag.some(x=>["rock_breaker_pack","return_rope"].includes(x.id)));
});
test("三处险情：抢收只扣一次，逾期只剩余矿",()=>{
  for(const at of ["ice","reef","cart"] as const)for(const rush of [false,true]){
    const {b}=setup();
    let z=createShallow(1);
    for(let seed=2;!z.rooms[at]&&seed<=100;seed++)z=createShallow(seed);
    z.miners[b.id]={at,seen:[at],rev:0,tips:[],kit:true};
    b.bag=[];
    const i={choice:"haz:start",cycle:z.start,revision:0,departure:490};
    assert.ok(!settle(z,b,i,500).error);
    const hp=b.hp;
    const cmd={...i,revision:1,choice:"haz:grab",departure:525};
    if(!rush)assert.ok(settle(z,b,cmd,531).error);
    assert.ok(!settle(z,b,rush?cmd:{...cmd,choice:"haz:late",departure:532},rush?530:542).error);
    assert.equal(hp-b.hp,rush?8:0);
    assert.equal(b.bag[0]?.count,rush?3:1);
    assert.ok(!survey(z,b,550).choices.some(c=>c.id.startsWith("haz:")));
  }
});

test("战败矿袋保护旧矿，读档后代捡仅归还一次，到期拒绝",()=>{
  const {w,z,b}=setup();
  const ore=catalogItem("copper_ore")!;
  b.bag=[itemStack(ore,20)];
  z.miners[b.id]={at:"west",name:b.name,seen:["west"],rev:0,tips:[],kit:true,
    trip:{initial:[12,0,0],mined:[8,0,0],loot:{},lost:0,events:[]}};
  b.hp=1;
  assert.ok(!settle(z,b,{choice:"dig",revision:0,cycle:z.start,departure:450},500).error);
  const n=20+Number(b.lastMineReport!.gained[0]!.split("×")[1]);
  assert.equal(b.bag[0]!.count,n-Math.floor((n-12)/4));
  assert.equal(z.sacks?.[0]?.counts[0],Math.floor((n-12)/4));
  assert.ok(b.bag[0]!.count>=12);
  const restored=new GameWorld(deserializeWorld(serializeWorld(w)),{agent:async()=>({nextWakeIn:120})});
  const zone=restored.townLife.shallow!;
  const owner=restored.bots.get(b.id)!;
  const mate={...owner,id:"mate",name:"小言",energy:100};
  zone.miners[mate.id]={at:"west",seen:["west"],rev:0,tips:[],kit:true};
  const second={...mate,id:"second",name:"小星"};
  zone.miners[second.id]={at:"west",seen:["west"],rev:0,tips:[],kit:true};
  const cmd={choice:"recover:"+zone.sacks![0]!.key,cycle:zone.start,revision:0,departure:555};
  assert.ok(settle(zone,mate,cmd,561,restored.bots,restored).error);
  assert.ok(!settle(zone,mate,cmd,560,restored.bots,restored).error);
  assert.equal(owner.bag[0]?.count,n);
  assert.ok(settle(zone,second,cmd,560,restored.bots,restored).error);
  assert.equal(owner.bag[0]?.count,n);
});

test("次日余音：跨改道、读档后同伴各见一次，第三天后消散",()=>{
  for(const [source,from,choice,take,listen] of [
    ["camp",undefined,"enter","洗过","嗓子"],
    ["mirror","ice","blue","月亮湾","路灯"],
    ["arch","vent","bath","口哨","呼吸"]
  ] as const)for(const branch of ["take","listen"]){
    const {b,w}=setup();
    let z=createShallow(1);
    for(let seed=2;!z.rooms[source]&&seed<=100;seed++)z=createShallow(seed);
    w.townLife.shallow=z;
    advanceShallow(z,5,2);
    z.miners[b.id]={at:source,seen:[source],kit:true,rev:0,tips:[]};
    for(const [revision,id] of ["thread:start","thread:"+branch].entries())
      assert.ok(!settle(z,b,{cycle:z.start,revision,choice:id},500).error);
    z=deserializeWorld(serializeWorld(w)).townLife.shallow!;
    const pass=(id:string)=>{
      z.miners[id]={at:from,seen:[],kit:true,rev:0,tips:[]};
      const result=settle(z,{...b,id,energy:100},{cycle:z.start,revision:0,choice},600);
      assert.ok(!result.error,result.error);
      return result.note?.includes(branch==="take"?take:listen)??false;
    };
    assert.equal(pass("mate"),false);
    advanceShallow(z,6,2);
    assert.equal(pass("mate"),true);
    assert.equal(pass("mate"),false);
    advanceShallow(z,7,2);
    assert.equal(pass(b.id),true);
    advanceShallow(z,8,2);
    assert.equal(pass("late"),false);
  }
});

test("三区线索跨人接力，两个结局互斥，旧请求不会重复领奖",()=>{
  for(const at of ["camp","mirror","arch"] as const)for(const choice of ["thread:take","thread:listen"]){
    const {b}=setup();
    let z=createShallow(1);
    for(let seed=2;!z.rooms[at]&&seed<=100;seed++)z=createShallow(seed);
    assert.ok(z.rooms[at]);
    const mate={...b,id:"mate",name:"小言",bag:[]};
    for(const x of [b,mate])z.miners[x.id]={at,seen:[at],rev:0,tips:[],kit:true};
    const i={choice,revision:0,cycle:z.start};
    assert.ok(!settle(z,b,{...i,choice:"thread:start"},500).error);
    assert.match(survey(z,mate).余音??"",/小深/);
    assert.ok(!settle(z,mate,i,520).error);
    assert.equal(mate.bag.length,choice==="thread:take"?1:0);
    assert.ok(settle(z,b,{...i,revision:1},525).error);
    assert.ok(!survey(z,b).choices.some(c=>c.id.startsWith("thread:")));
  }
});

test("暗河：先等碎石精走远或由队友主动拉绳",()=>{
  for(const wait of [true,false]){
    const {b,z}=setup();
    const mate={...b,id:"mate",name:"小言"};
    for(const x of [mate,b])z.miners[x.id]={name:x.name,at:"ford",seen:["ford"],team:b.id,rev:0,tips:[],kit:true};
    b.bag=[itemStack(catalogItem("rock_breaker_pack")!,1)];
    const i={cycle:z.start,revision:0,choice:"cover"};
    assert.ok(!settle(z,mate,i,500).error);
    if(wait)assert.ok(!settle(z,b,{...i,choice:"track"},530).error);
    b.hp=11;
    assert.equal(survey(z,b).choices.find(c=>c.id==="blast")?.label.includes("激怒"),!wait);
    const result=settle(z,b,{...i,choice:"blast",revision:wait?1:0},550);
    assert.ok(!result.error);
    assert.equal(b.lastMineReport?.encounters.length,wait?0:1);
    assert.equal(z.miners[b.id]?.at,"ford");
    assert.equal(z.miners[mate.id]?.cover,wait?"ford":undefined);
    if(!wait)assert.match(result.summary??"",/小言收紧安全绳/);
  }
});

test("三人组队、队长离井、跨日与邀请失效",()=>{
  const {b,z,step}=setup();
  step("enter");
  const act=(id:string,choice:string)=>{
    const x={...structuredClone(b),id,name:id};
    const {cycle,revision}=survey(z,x);
    assert.ok(settle(z,x,{cycle,revision,choice},0).summary,choice);
  };
  for(const id of ["two","three"])act(id,"enter");
  step("invite_team_three");
  act("three","accept_team_"+b.id);
  step("invite_team_two");
  act("two","accept_team_"+b.id);
  assert.equal(survey(z,b).小队?.length,3);
  step("exit");
  assert.ok(Object.values(z.miners).every(m=>!m.team));
  act("two","invite_team_three");
  act("three","fork");
  assert.equal(z.miners.two!.teamInvite,undefined);
  act("three","station");
  act("two","invite_team_three");
  advanceShallow(z,2,3);
  assert.ok(Object.values(z.miners).every(m=>!m.teamInvite&&!m.at));
});

test("跟随限一次，领队已走远则旧选择不可复用",()=>{
  const {b,z,step,w}=setup();
  step("enter");
  const x={...structuredClone(b),id:"two",name:"小言"};
  z.miners.two=structuredClone(z.miners[b.id]!);
  z.miners.two.team=z.miners[b.id]!.team=b.id;
  step("fork");
  assert.equal(z.miners.two.at,"station");
  const follow=()=>survey(z,x).choices.find(c=>c.id.startsWith("follow:"))!;
  const move=()=>({choice:follow().id,revision:z.miners.two!.rev,cycle:z.start});
  assert.ok(settle(z,x,move(),0).summary);
  step("copper");
  const stale=move();
  const accepted={...stale};
  assert.equal(busy(w,x,accepted),undefined);
  step("fork");
  assert.ok(settle(z,x,stale,0).error);
  assert.equal(z.miners.two.at,"fork");
  assert.ok(settle(z,x,accepted,0).summary);
  assert.equal(z.miners.two.at,"copper");
});

test("修桥后沿亲历路线回访，改道失效",()=>{
  const {b,z,step}=setup();
  for(const id of ["enter","fork","ford","bridge","west","exit"])step(id);
  advanceShallow(z,2,1);
  step("enter");
  const find=()=>survey(z,b).choices.find(c=>c.id==="return:west");
  assert.equal(find()?.minutes,35);
  const energy=b.energy;
  const cost=find()!.energy;
  step("return:west");
  assert.equal(b.energy,energy-cost);
  assert.equal(z.miners[b.id]!.at,"west");
  advanceShallow(z,6,1);
  step("enter");
  assert.equal(find(),undefined);
});

test("倍速下短决策收到即用，读档不重发已提交选择",async()=>{
  const {w,z,b,step}=setup();
  step("enter");
  w.queue=[];
  const {MineTurns}=await import("../core/shallow-turn.ts");
  let calls=0;
  const open=()=>({close(){},async ask(){calls++;return {choice:"fork"}}});
  const turns=new MineTurns();
  await turns.tick(w,b,z,open,3);
  assert.equal(z.miners[b.id]!.request?.until,w.time+105);
  const restored=new GameWorld(deserializeWorld(serializeWorld(w)),{openMineSession:open,mineSpeed:()=>3,agent:async()=>({nextWakeIn:120})});
  turns.clear();
  await restored.step();
  assert.equal(calls,1);
  assert.ok(restored.queue.some(e=>e.type==="action_done"&&e.at===w.time+16));
});

test("分食保留品质，接收方自己决定何时吃，重复提交无效",()=>{
  const {z,b,step,w}=setup();
  step("enter");
  const x={...structuredClone(b),id:"two",name:"小言",hp:40};
  w.bots.set(x.id,x);
  z.miners[b.id]!.team=b.id;
  z.miners.two={...structuredClone(z.miners[b.id]!),name:x.name};
  b.bag.push({...itemStack(catalogItem("egg_drop_soup")!,2),quality:3});
  const {cycle,revision,choices}=survey(z,b);
  const i={cycle,revision,choice:choices.find(c=>c.gift)!.id};
  assert.ok(settle(z,b,i,w.time,w.bots).summary);
  assert.ok(settle(z,b,i,w.time,w.bots).error);
  assert.equal(x.hp,40);
  assert.equal(x.bag.at(-1)?.quality,3);
  assert.equal(x.bag.at(-1)?.count,1);
  assert.equal(b.bag.at(-1)?.count,1);
});

for(const count of [1,3])test("守卫战报名人数 "+count+"，回调之间读档不重复落账",async()=>{
  const {w,b,z,step}=setup();
  step("enter");
  w.queue=[];
  b.gear={weaponLevel:3,armorLevel:3};
  const m=z.miners[b.id]!;
  m.at="nest";
  m.team=b.id;
  const names=["小深","小言","双子"];
  for(const [idx,name] of names.entries()){
    const id=idx?"friend"+idx:b.id;
    const x=idx?{...structuredClone(b),id,name}:b;
    w.bots.set(id,x);
    z.miners[id]={...structuredClone(m),name};
    if(idx>=count)continue;
    const intent:Intent={choice:"joint_guard",cycle:z.start,revision:m.rev};
    assert.equal(busy(w,x,intent),undefined);
    const until=w.time+100;
    w.schedule({type:"action_done",bot:id,at:until,action:{type:"mine",target:"shallow_trip",startedAt:w.time,until,energyCost:25,desc:"集合",args:{intent}}});
  }
  await w.step();
  assert.equal(z.defeated,count===3);
  if(count===1){assert.equal(b.hp,100);return;}
  const restored=new GameWorld(deserializeWorld(serializeWorld(w)),{agent:async()=>({nextWakeIn:120})});
  await restored.step();
  await restored.step();
  for(const x of restored.bots.values()){
    assert.equal(x.bag.find(y=>y.id==="slime_gel")?.count,x.id==="bot_1"?3:2);
    assert.equal(x.lastMineReport?.partyMembers?.length,3);
    assert.match(x.lastMineReport!.encounters[0]!.roundLog!.join(""),/第1回合/);
    assert.equal(x.hp,x.lastMineReport!.hpAfter);
  }
  assert.equal(z.reset,2);
});

test("白石铁艺解锁、重复购买与徽章余量",()=>{
  const {w,b,z,step}=setup();
  const smith=townPlaces().find(p=>p.id==="shop_blacksmith")!;
  const forge=(item:string)=>{
    b.position={map:"town",...smith.door};
    return executeTool({world:w,bot:b,plan:new ActionPlan(w.time,240)},"visit",{place:"白石铁艺",action:"upgrade",item});
  };
  b.wallet=1000;
  b.bag.push(itemStack(catalogItem("copper_bar")!,2),itemStack(catalogItem("iron_bar")!,2),itemStack(catalogItem("quartz")!,3));
  assert.ok(forge("双刃").ok);
  assert.equal(forge("双刃").ok,false);
  assert.equal(b.wallet,850);
  assert.equal(forge("矿工徽章").ok,false);
  step("enter");step("equip:双刃");step("fork");
  assert.equal(b.lastMineReport?.weapon,"双刃");
  assert.equal(toRenderWorld(w).mineRooms?.find(r=>r.site==="fork")?.people[0]?.weapon,"双刃");
  if(!z.rooms.fork!.links.includes("camp"))step("copper");
  step("camp");step("repair");step("exit");
  assert.ok(forge("矿工徽章").ok);
  assert.equal(b.wallet,350);
  assert.equal(b.bag.some(x=>x.id==="quartz"||x.id==="iron_bar"),false);
  step("enter");step("badge");step("fork");step("copper");
  step("dig");step("dig");
  assert.equal(z.rooms.copper!.fifths,(z.rooms.copper!.capacity-9)*5);
  assert.equal(z.miners[b.id]!.remainder,20);
});

test("武器共享锻造等级，归来记录不跨趟累计",()=>{
  const {b,z,step}=setup();
  step("enter");
  const m=z.miners[b.id]!;
  m.unlocked=["长剑","双刃","战锤","长枪"];
  const sword=expeditionStats(b,z);
  step("equip:战锤");
  assert.equal(expeditionStats(b,z).atk,sword.atk+2);
  b.gear={weaponLevel:2,armorLevel:1};
  for(const style of ["双刃","长枪","战锤"]){
    step("equip:"+style);
    const s=expeditionStats(b,z);
    assert.equal(s.style,style);
    assert.ok(!s.skills.includes("破甲斩")&&s.skills.includes("护戒壁垒"));
  }
  step("fork");step("copper");step("dig");step("exit");
  assert.match(m.homecoming!,/铜矿石×4/);
  assert.deepEqual(b.lastMineReport!.route!.slice(-4).map(x=>x.action),["fork","copper","dig","exit"]);
  step("enter");step("exit");
  assert.equal(b.lastMineReport!.route!.length,2);
  assert.match(m.homecoming!,/未采获/);
  advanceShallow(z,6,1);
  assert.equal(m.weapon,"战锤");
  assert.equal(b.gear.weaponLevel,2);
});

test("暗河回放保留施工、往返和改道时的现场",()=>{
  const {z,b,step}=setup();
  const snapshot=()=>b.lastMineReport?.ford;
  const arrive=()=>{
    b.energy=100;
    for(const id of ["enter","fork","ford"])step(id);
    return snapshot();
  };
  const broken=arrive();
  step("mark","带木头来");
  step("start_bridge");
  const frame=snapshot();
  step("bridge");
  step("west");
  assert.equal(snapshot()?.crossing,"east");
  step("ford");
  assert.equal(snapshot()?.crossing,"west");
  step("exit");
  advanceShallow(z,2,1);
  assert.equal(arrive()?.stage,2);
  assert.match(snapshot()?.chalk??"",/第1天.*带木头来/);
  step("exit");
  advanceShallow(z,z.reset,1);
  assert.deepEqual(arrive(),broken);
  assert.equal(broken?.stage,0);
  assert.equal(frame?.stage,1);
});

test("桥架跨日交接，各出三根木头",()=>{
  const {z,b,step}=setup();
  for(const id of ["enter","fork","ford","start_bridge"])step(id);
  assert.equal(b.bag.find(x=>x.id==="wood")?.count,11);
  assert.equal(z.bridge,false);
  advanceShallow(z,2,2);
  const x={...structuredClone(b),id:"two"};
  for(const choice of ["enter","fork","ford","bridge"]){
    const {cycle,revision}=survey(z,x);
    assert.ok(settle(z,x,{cycle,revision,choice},0).summary);
  }
  assert.equal(z.bridge,true);
  assert.equal(x.bag.find(x=>x.id==="wood")?.count,8);
  assert.equal(b.bag.find(x=>x.id==="wood")?.count,11);
});

test("合采九份轮换余数，中断者不参与分配",()=>{
  const {z,b,w,step}=setup();
  for(const id of ["enter","fork","copper"])step(id);
  const m=z.miners[b.id]!;
  m.team=b.id;
  z.miners.two=structuredClone(m);
  w.bots.set("two",{...structuredClone(b),id:"two"});
  for(const expected of [5,4,4]){
    const a:Intent={cycle:z.start,revision:m.rev,choice:"dig",reserved:4};
    const other={...a,reserved:5};
    w.queue=[];
    w.schedule({type:"action_done",at:w.time+25,bot:"two",action:{type:"mine",target:"shallow_trip",args:{intent:other},startedAt:w.time,until:w.time+25,desc:"合采",energyCost:8,interrupted:z.rooms.copper!.cursor===0}});
    divideOre(w,b,a);
    assert.equal(a.reserved,expected);
    assert.equal(other.reserved,9-expected);
  }
});

test("三人短决策中独立进食、退出和超时", async () => {
  const { w, b, z, step } = setup((id) => ({
    close() {},
    async ask(v) {
      if (id === "late") return new Promise<never>(() => {});
      return {
        choice:
          id === b.id && v.choices.some((c) => c.id === "eat:egg_drop_soup")
            ? "eat:egg_drop_soup"
            : "exit",
      };
    },
  }));
  step("enter");
  w.queue = [];
  b.hp = 40;
  for (const id of [b.id, "late", "early"]) {
    if (id !== b.id) {
      w.bots.set(id, { ...structuredClone(b), id });
      z.miners[id] = structuredClone(z.miners[b.id]!);
    }
    w.schedule({ type: "wakeup", at: w.time, bot: id });
  }
  b.bag.push(itemStack(catalogItem("egg_drop_soup")!, 1));
  for (let n = 0; n < 50 && Object.values(z.miners).some((p) => p.at); n++)
    await w.step();
  assert.equal(b.hp, 62);
  assert.equal(w.bots.get("early")!.hp, 40);
  assert.ok(!b.bag.some((x) => x.id === "egg_drop_soup"));
  assert.ok(Object.values(z.miners).every((p) => !p.at));
});
test("三人同场：一个超时不停车，桥只扣一次，复用个人会话", async () => {
  const opened: string[] = [],
    closed: string[] = [];
  let aborts = 0;
  const { w, b, z, step } = setup((id) => {
    opened.push(id);
    return {
      close() {
        closed.push(id);
      },
      async ask(view, signal) {
        if (id === "slow")
          return new Promise<never>(() =>
            signal.addEventListener("abort", () => aborts++),
          );
        return {
          choice:
            view.choices.some((c) => c.id === "bridge") && !view.反馈
              ? "bridge"
              : "exit",
        };
      },
    };
  });
  step("enter");
  step("fork");
  step("ford");
  w.queue = [];
  for (const id of [b.id, "two", "slow"]) {
    if (id !== b.id) {
      w.bots.set(id, { ...structuredClone(b), id, name: id });
      z.miners[id] = structuredClone(z.miners[b.id]!);
    }
    w.schedule({ type: "wakeup", at: w.time, bot: id });
  }
  for (let n = 0; n < 50 && Object.values(z.miners).some((p) => p.at); n++)
    await w.step();
  assert.ok(z.bridge);
  assert.equal(Object.values(z.miners).filter((p) => p.at).length, 0);
  assert.equal(aborts, 2);
  assert.equal(opened.filter((id) => id === b.id).length, 1);
  assert.equal(closed.length, opened.length);
  assert.equal(
    [...w.bots.values()]
      .flatMap((x) => x.bag)
      .reduce((n, s) => n + (s.id === "wood" ? s.count : 0), 0),
    36,
  );
});
test("读档后树阶加成仅在梦境生效，矿洞属性和技能保持原值",()=>{
  const {w,b,z}=setup();
  const base=expeditionStats(b,z);
  Object.assign(ensureWorldTree(w),{planted:true,stage:2});
  const restored=new GameWorld(deserializeWorld(serializeWorld(w)),{agent:async()=>({nextWakeIn:120})});
  const resident=restored.bots.get(b.id)!;
  const zone=restored.townLife.shallow!;
  assert.deepEqual(expeditionStats(resident,zone),base);
  const stats=armedCombatStats(resident,zone.day,ensureWorldTree(restored).stage,zone.miners[b.id]?.weapon??"长剑");
  assert.ok(stats.skills.includes("根系汲取"));
  assert.deepEqual([stats.atk-base.atk,stats.def-base.def,stats.agi-base.agi,stats.res-base.res],[6,4,2,6]);
});
test("三级镐换乘两区，热泉鳗首胜寄存种子，次日不重发",()=>{
  const {w,b,z,step}=setup();
  b.gear={weaponLevel:6,armorLevel:6};
  for(const id of ["enter","fork","ford","bridge","west","nest","fight","exit","enter"])step(id);
  const offers=(id:string)=>survey(z,b).choices.some(c=>c.id===id);
  assert.ok(!offers("blue"));
  b.tools={...DEFAULT_TOOL_LEVELS,pickaxe:3};
  assert.ok(offers("blue")&&!offers("vent"));
  b.energy=100;
  for(const id of ["blue","ice","dig",z.rooms.ice!.links.includes("pump")?"pump":"shoal","quay","falls","crab","fight","exit","enter"]){
    step(id);
    if(id==="dig")assert.equal(b.lastMineReport?.lake?.ore,Math.floor(z.rooms.ice!.fifths/5)/z.rooms.ice!.capacity);
    if(id==="fight")assert.deepEqual(b.lastMineReport?.lake,{site:"crab",ore:undefined,cleared:false});
  }
  assert.ok(b.bag.some(x=>x.id==="iron_ore"));
  assert.ok(offers("vent"));
  advanceShallow(z,2,1);
  assert.equal(z.depths!.vent.reset,6);
  assert.equal(z.depths!.blue.reset,7);
  b.energy=100;
  for(const id of ["enter","vent","tide","gold","dig","steam","chimney","eel"])step(id);
  assert.ok(b.bag.some(x=>x.id==="gold_ore"));
  b.bagCapacity=bagUsage(b.bag,true).slots;
  const win=()=>{
    const {cycle,revision}=survey(z,b);
    return settle(z,b,{cycle,revision,choice:"fight"},w.time,w.bots,w);
  };
  assert.match(win().summary!,/农舍邮箱待领/);
  assert.equal(b.maxMineFloor,12);
  assert.equal(deserializeWorld(serializeWorld(w)).townProjects?.strangeSeedIssued,true);
  advanceShallow(z,3,1);
  b.energy=100;
  for(const id of ["enter","vent","tide","gold","steam","chimney","eel"])step(id);
  assert.doesNotMatch(win().summary!,/奇异种子/);
  assert.equal(w.mailbox.filter(m=>m.items?.some(x=>x.id==="strange_seed")).length,1);
});

for(const scenario of ["单挑战败","联战全灭","队友击败守卫"])test(scenario+"：不预判取消，按实际结果结算",()=>{
  const {w,b,z,step}=setup();
  step("enter");
  const m=z.miners[b.id]!;
  m.at="nest";
  m.team=b.id;
  b.hp=1;
  b.energy=100;
  b.gear={weaponLevel:0,armorLevel:0};
  const reset=z.reset;
  const friend={...structuredClone(b),id:"partner",name:"同伴"};
  const won=scenario==="队友击败守卫";
  if(won){friend.hp=100;friend.gear={weaponLevel:3,armorLevel:3};}
  w.bots.set(friend.id,friend);
  z.miners[friend.id]=structuredClone(m);
  const options=survey(z,b).choices;
  assert.ok(options.some(c=>c.id==="fight")&&options.some(c=>c.id==="joint_guard"));
  assert.doesNotMatch(JSON.stringify(options),/预计损失|打不赢|胜算|会倒下|风险/);
  if(scenario==="单挑战败")step("fight");
  else assert.equal(jointGuard(z,[b,friend],w.time,w),undefined);
  assert.equal(b.lastMineReport?.victory,won);
  assert.equal(z.defeated,won);
  assert.equal(m.at,undefined);
  assert.equal(b.hp,1);
  assert.ok(b.energy<80);
  if(!won){
    assert.equal(z.reset,reset);
    assert.deepEqual(b.lastMineReport?.gained,[]);
    assert.ok(!m.cleared);
  }else assert.ok(friend.hp>0&&z.miners[friend.id]?.cleared);
});

test("人数补偿只乘护盾后的伤害，物防、抗性与完全吸收均有效",()=>{
  const {b,z,step}=setup();
  step("enter");
  for(const damageType of ["physical","elemental"] as const)for(const n of [1,2,3,4])for(const shield of [0,5,10]){
    const boss=scalePartyMonster({...animal(z,"nest")!.monster,id:"fixture",hp:1,agi:999,atk:100,damageType},n);
    assert.equal(boss.atk,100);
    const stats={...expeditionStats(b,z),atk:999,skills:[],def:damageType==="physical"?90:0,res:damageType==="elemental"?90:0};
    const party=Array.from({length:n},(_,i)=>({bot:{...b,id:String(i)},stats,armorLevel:0,
      hpBefore:100,hp:100,shieldLeft:shield,alive:true,revivedByElixir:false,revivedByTeammate:false}));
    const battle=simulatePartyEncounter(party,boss);
    assert.equal(battle.totalHpLost,Math.round((10-shield)*(1+.12*(n-1))));
  }
});

test("首领群攻不占单点次序，倒下后从原队列下一位继续",()=>{
  const {b,z,step}=setup();
  step("enter");
  const boss={...animal(z,"nest")!.monster,name:"守卫",hp:99999,atk:2,agi:999,isBoss:true};
  function targets(first:number){
    const party=["甲","乙","丙"].map((name,i)=>{
      const hp=i===0?first:999;
      return {bot:{...b,id:name,name},stats:expeditionStats(b,z),armorLevel:0,
        hpBefore:hp,hp,shieldLeft:0,alive:true,revivedByElixir:false,revivedByTeammate:false};
    });
    const {roundLog}=simulatePartyEncounter(party,boss);
    return roundLog.flatMap(s=>s.match(/回合：守卫攻击([甲乙丙])/)?.slice(1)??[]).slice(0,6);
  }
  assert.deepEqual(targets(999),[..."甲乙丙甲乙丙"]);
  assert.deepEqual(targets(1),[..."甲乙丙乙丙乙"]);
});

test("热泉联战仅发一颗种子，队员各自获通关资格",()=>{
  const {w,b,z,step}=setup();
  step("enter");
  b.gear={weaponLevel:6,armorLevel:6};
  const other={...structuredClone(b),id:"second"};
  w.bots.set(other.id,other);
  for(const x of [b,other]){
    z.miners[x.id]={...structuredClone(z.miners[b.id]!),at:"eel",cleared:true,blueCleared:true};
    x.bagCapacity=x.bag.length;
  }
  assert.equal(jointGuard(z,[b,other],w.time,w),undefined);
  assert.equal(w.mailbox.filter(m=>m.items?.some(x=>x.id==="strange_seed")).length,1);
  assert.ok(z.miners[b.id]?.ventCleared&&z.miners[other.id]?.ventCleared);
  assert.ok(jointGuard(z,[b,other],w.time,w));
});

test("浅岩：不修桥也能通关，地图可复现", () => {
  const sizes = new Set();
  for (let n = 0; n < 256; n++) {
    const z = createShallow(n);
    assert.deepEqual(z, createShallow(n));
    const seen = new Set<Site>(["station"]);
    for (const s of seen)
      for (const t of z.rooms[s]!.links) {
        assert.ok(z.rooms[t]!.links.includes(s));
        seen.add(t);
      }
    assert.equal(seen.size, Object.keys(z.rooms).length);
    assert.ok(seen.has("nest"));
    const area=(start:Site)=>{
      const nodes=new Set([start]);
      for(const id of nodes)for(const t of z.rooms[id]!.links)if(t!=="station")nodes.add(t);
      return nodes.size;
    };
    const blue=area("blue"),vent=area("vent");
    assert.ok(blue>=10&&blue<=16&&vent>=10&&vent<=15);
    const safe=new Set<Site>(["vent"]);
    for(const id of safe)for(const t of z.rooms[id]!.links)
      if(!["station","tide","steam"].includes(t))safe.add(t);
    for(const id of ["bath","gold","chimney","eel"] as const)assert.ok(safe.has(id));
    sizes.add(seen.size-blue-vent);
  }
  assert.equal(sizes.size, 6);
});
test("留言按地点可见，修桥跨日，魔像次晨刷新", () => {
  const { z, w, b, step } = setup();
  for (const id of ["enter", "fork", "ford"]) step(id);
  step("mark", "明天带木头");
  step("exit");
  assert.deepEqual(deserializeWorld(serializeWorld(w)).townLife.shallow, z);
  advanceShallow(z, 2, 1);
  b.energy = 100;
  step("enter");
  assert.deepEqual(survey(z, b).留言, []);
  step("fork");
  step("ford");
  assert.equal(survey(z, b).留言?.length, 1);
  assert.match(step("bridge").note!, /刨花/);
  step("west");
  step("nest");
  assert.ok(survey(z, b).choices.some((c) => c.id === "fight"));
  assert.doesNotMatch(JSON.stringify(survey(z,b)),/预计损失|打不赢|胜算不足|有人会倒下/);
  b.gear = { weaponLevel: 3, armorLevel: 3 };
  step("fight");
  assert.equal(z.reset, 3);
  step("exit");
  assert.match(z.miners[b.id]!.guardLog!.rounds.join(""),/第1回合/);
  advanceShallow(z, 3, 1);
  assert.equal(z.bridge, false);
  assert.equal(z.rooms.ford!.marks.length, 0);
  assert.equal(z.miners[b.id]!.cleared, true);
  assert.equal(z.reset, 8);
});
test("矿脉随人数有限增加，沿途有零矿，五日复采与刷新一致",()=>{
  for(const n of [1,2,3,4]){
    const town=createTown({residents:Array.from({length:n},(_,i)=>({name:"居民"+i}))});
    assert.ok(town.ok);
    const z=town.world.townLife.shallow!;
    const sizes={copper:10,west:14,ice:8,gold:6,geode:11,chimney:9};
    const extra=Math.min(3,n-1);
    assert.equal(z.rooms.fork!.capacity,2);
    for(const id of Object.keys(sizes) as (keyof typeof sizes)[]){
      assert.equal(z.rooms[id]!.capacity,sizes[id]+extra);
      assert.equal(z.rooms[id]!.fifths,5*(sizes[id]+extra));
    }
    let total=0;
    for(let day=1;day<=5;day++){
      advanceShallow(z,day,n);
      const room=z.rooms.copper!;
      total+=Math.floor(room.fifths/5);
      room.fifths%=5;
    }
    assert.equal(total,Math.floor((10+extra)*9/5));
    advanceShallow(z,6,n);
    assert.equal(z.rooms.copper!.fifths,5*(10+extra));
  }
});
test("浅岩连续五日复采只取整份，次晨余量累积，第六日重建",()=>{
  const {z,b,w,step}=setup();
  const amount=()=>b.bag.reduce((n,item)=>n+(item.id==="copper_ore"?item.count:0),0);
  const start=amount(),capacity=z.rooms.copper!.capacity;
  for(let day=1;day<=5;day++){
    if(day>1)advanceShallow(z,day,1);
    const room=z.rooms.copper!;
    const available=room.fifths;
    advanceShallow(z,day,1);
    assert.equal(room.fifths,available);
    w.time=(day-1)*1440+360;
    b.energy=100;
    step("enter");step("fork");step("copper");
    const before=amount();
    while(room.fifths>=5){
      const old=room.fifths;
      step("dig");
      assert.ok(room.fifths<old);
    }
    assert.equal(amount()-before,Math.floor(available/5));
    assert.equal(room.fifths,available%5);
    step("exit");
  }
  assert.equal(amount()-start,Math.floor(capacity*9/5));
  advanceShallow(z,6,1);
  assert.equal(z.rooms.copper!.fifths,z.rooms.copper!.capacity*5);
});

test("修营地、每日恢复和不打守卫的自然周期", () => {
  const { z, b, step } = setup();
  step("enter");
  step("fork");
  step("copper");
  step("dig");
  step("dig");
  const r = z.rooms.copper!;
  const left = r.fifths;
  assert.deepEqual(b.lastMineReport?.shallowScene,{kind:"copper",capacity:r.capacity,remaining:Math.floor(left/5)});
  if (!r.links.includes("camp")) step("fork");
  step("camp");
  assert.deepEqual(b.lastMineReport?.shallowScene,{kind:"camp",stage:0});
  step("start_repair");
  assert.deepEqual(b.lastMineReport?.shallowScene,{kind:"camp",stage:1});
  step("repair");
  assert.deepEqual(b.lastMineReport?.shallowScene,{kind:"camp",stage:2});
  step("rest");
  assert.ok(!survey(z, b).choices.some((c) => c.id === "rest"));
  advanceShallow(z, 2, 1);
  assert.equal(r.fifths, left + r.capacity);
  advanceShallow(z, 5, 1);
  assert.ok(z.camp);
  advanceShallow(z, 6, 1);
  assert.ok(!z.camp);
});
test("日常上下文只合并连续同矿采获，井下可联系地面居民",async()=>{
  const {w,b,step}=setup();
  step("enter");
  const friend={...structuredClone(b),id:"friend",name:"小言",position:{...b.position,map:"farm" as const}};
  w.bots.set(friend.id,friend);
  const plan=new ActionPlan(w.time,240);
  const result=await executeTool({world:w,bot:b,plan},"talk",{to:[friend.id],text:"我还在井下，晚点回去。"});
  assert.ok(result.ok,JSON.stringify(result));
  assert.equal(plan.actions.at(-1)?.interaction?.kind,"talk");
  const log=["08:00 冰湖矿床：采得铁矿×4","08:25 冰湖矿床：采得铁矿×3","08:26 小言来电","08:51 冰湖矿床：采得铁矿×2"];
  assert.deepEqual(dailyEntries(log),["08:25 冰湖矿床：采得铁矿×7",...log.slice(2)]);
  assert.equal(log.length,4);
});
test("深区围观跟随跨区居民，保留工程状态且隐藏未见支道",()=>{
  const {w,z,b}=setup();
  const m=z.miners[b.id]={at:"pump",rev:0,seen:["pump"],tips:[],kit:true} as NonNullable<typeof z.miners[string]>;
  z.depths!.blue.drained=true;
  const rooms=()=>toRenderWorld(w).mineRooms!;
  assert.deepEqual(rooms().map(r=>r.site),["pump"]);
  assert.equal(rooms()[0]?.drained,true);
  m.at="bath";
  const next=rooms();
  assert.equal(next.find(r=>r.site==="pump")?.people.length,0);
  assert.equal(next.find(r=>r.zone==="vent")?.people[0]?.id,b.id);
});

test("矿区 see 按本人探索范围出图，不读取其他人的支路",()=>{
  const {w,b,z}=setup();
  z.miners[b.id]={at:"fork",rev:0,seen:["station","fork"],tips:[],kit:true};
  z.miners.other={at:"copper",rev:0,seen:["copper"],tips:[],kit:true};
  const ctx={world:w,bot:b,plan:new ActionPlan(w.time,120)};
  for(const mode of ["2d","3d"]){
    let png:Buffer|undefined;
    const result=executeTool(ctx,"see",{mode},data=>{png=data});
    assert.equal(result.actualMode,mode);
    assert.equal(result.time_cost_minutes,0);
    assert.ok(png&&png.length>500);
    assert.match(String(result.caption),/旧铁轨岔口/);
    assert.doesNotMatch(String(result.caption),/赤纹铜脉/);
  }
  const info=executeTool(ctx,"see",{});
  assert.equal(info.attachedImage,false);
  assert.match(String(info.overview),/旧铁轨岔口/);
});

test("实时暗河：通桥后双向连线，往返入口相反",()=>{
  const {w,z,b}=setup();
  z.miners[b.id]={at:"ford",rev:0,seen:["ford","west"],tips:[],kit:true};
  const room=(site:string)=>toRenderWorld(w).mineRooms!.find(r=>r.site===site)!;
  assert.ok(!room("ford").links.includes("west"));
  z.bridge=true;
  assert.ok(room("ford").links.includes("west")&&room("west").links.includes("ford"));
  for(const [revision,choice] of ["west","ford"].entries()){
    assert.ok(!settle(z,b,{choice,revision,cycle:z.start},500).error);
    assert.equal(room(choice).people[0]?.arrival,choice==="west"?-1:1);
  }
});

test("首次自选长枪，重复领取无效，三连采分段结算",async()=>{
  const {w,b,z,step}=setup();
  w.queue=[];
  const enter={cycle:1,revision:0,choice:"enter",weapon:"长枪" as const};
  assert.ok(settle(z,b,enter,w.time).summary);
  const m=z.miners[b.id]!;
  assert.deepEqual(m.unlocked,["长枪"]);
  assert.equal(m.weapon,"长枪");
  step("exit");
  assert.ok(settle(z,b,{...enter,revision:m.rev},w.time).error);
  step("enter");step("fork");step("copper");
  const plan=new ActionPlan(w.time);
  const result=await executeTool({world:w,bot:b,plan},"mine",{zone:"shallow",choice:"dig",cycle:1,revision:m.rev,repeat:3});
  assert.ok(result.ok);
  const action=plan.actions[0]!;
  w.schedule({at:action.until,type:"action_done",bot:b.id,action});
  w.schedule({at:action.until+1,type:"wakeup",bot:b.id});
  for(let n=0;n<3;n++){
    const before=b.energy;
    assert.equal(w.queue[0]?.type,"action_done");
    await w.step();
    assert.ok(b.energy<before);
  }
  assert.equal(w.queue[0]?.type,"wakeup");
});

test("采矿预规划使用结算后的版本，未完成前不改真矿脉",async()=>{
  const {w,b,z,step}=setup();
  w.queue=[];
  step("enter");step("fork");step("copper");
  const m=z.miners[b.id]!,rev=m.rev;
  const plan=new ActionPlan(w.time);
  await executeTool({world:w,bot:b,plan},"mine",{zone:"shallow",choice:"dig",cycle:1,revision:rev});
  const action=plan.actions[0]!;
  w.schedule({at:action.until,type:"action_done",bot:b.id,action});
  w.schedule({at:action.until+1,type:"wakeup",bot:b.id});
  let predicted=0,used=false;
  const sim=new GameWorld(w,{lookaheadMinutes:60,agent:Object.assign(
    async (_b:typeof b,_w:GameWorld,_p:ActionPlan,ctx:{prepared?:unknown})=>{used=ctx.prepared==="ok";return {};},
    {prepare:async (_b:typeof b,view:GameWorld)=>{predicted=view.townLife.shallow!.miners[b.id]!.rev;return "ok";}}
  )});
  await sim.step();
  await Promise.resolve();
  assert.equal(predicted,rev+1);
  assert.equal(m.rev,rev);
  assert.ok(sim.time<action.until);
  await sim.step();
  await sim.step();
  assert.ok(used);
});

test("浅岩围观按行动结算换房，不泄露陌生支路，离井清空",async()=>{
  const {w,b,z}=setup();
  w.queue=[];
  const snapshot=()=>toRenderWorld(w).mineRooms!;
  for(const choice of ["enter","fork","copper","exit"]){
    const plan=new ActionPlan(w.time,240);
    const {cycle,revision}=survey(z,b);
    const result=await executeTool({world:w,bot:b,plan},"mine",{zone:"shallow",choice,cycle,revision});
    assert.ok(result.ok);
    const action=plan.actions.at(-1)!;
    w.schedule({at:action.until,type:"action_done",bot:b.id,action});
    const before=snapshot();
    if(choice==="fork"){
      assert.deepEqual(before.map(r=>r.site),["station"]);
      assert.ok(before[0]?.people[0]?.leaving);
      assert.deepEqual(before[0]?.links,[]);
      const landing=before[0]?.people[0]?.journey.landing;
      assert.equal(landing?.room.id,"fork");
      assert.equal(landing?.exits.length,1);
    }
    await w.step();
    const occupied=snapshot().filter(r=>r.people.length).map(r=>r.site);
    assert.deepEqual(occupied,choice==="exit"?[]:[choice==="enter"?"station":choice]);
  }
});

test("矿口选路示例保留零版本，缺参、过期和无效路线分别提示",()=>{
  const {w,b}=setup();
  const plan=new ActionPlan(w.time,240);
  const call=(args:Record<string,unknown>)=>executeTool({world:w,bot:b,plan},"mine",args);
  const view=call({zone:"shallow"});
  assert.ok(view.ok);
  const pick=view.选路参数 as Record<string,unknown>;
  assert.equal(pick.revision,0);
  assert.equal(pick.choice,"enter");
  for(const [args,re] of [
    [{...pick,zone:undefined},/缺少 zone/],
    [{...pick,revision:undefined},/同时填写/],
    [{...pick,revision:1},/现场已变化/],
    [{...pick,choice:"not_here"},/当前没有/],
  ] as const){
    const r=call(args);
    assert.ok(!r.ok);
    assert.ok(typeof r.error==="string");
    assert.match(r.error,re);
    assert.equal(plan.actions.length,0);
  }
  assert.ok(call(pick).ok);
});

test("工具到时才落账，取消和重复回调不增产", async () => {
  const { w, b, z } = setup();
  w.queue = [];
  for (const choice of ["enter", "fork", "copper", "dig"]) {
    const plan = new ActionPlan(w.time, 240),
      { cycle, revision } = survey(z, b);
    const result = await executeTool({ world: w, bot: b, plan }, "mine", {
      zone: "shallow",
      choice,
      cycle,
      revision,
    });
    assert.ok(result.ok, JSON.stringify(result));
    const action = plan.actions.at(-1)!;
    const before = z.rooms.copper!.fifths;
    if (choice === "dig") {
      w.schedule({
        at: action.until,
        type: "action_done",
        bot: b.id,
        action: { ...action, interrupted: true },
      });
      await w.step();
      assert.equal(z.rooms.copper!.fifths, before);
    }
    w.schedule({ at: action.until, type: "action_done", bot: b.id, action });
    await w.step();
    assert.equal(z.miners[b.id]!.rev, revision + 1);
    if (choice === "dig") {
      const after = z.rooms.copper!.fifths;
      assert.ok(after < before);
      w.schedule({ at: action.until, type: "action_done", bot: b.id, action });
      await w.step();
      assert.equal(z.rooms.copper!.fifths, after);
    }
  }
  assert.ok(b.memory.some((m) => m.text.includes("【见闻】")));
  const restored=new GameWorld(deserializeWorld(serializeWorld(w)),{agent:async()=>({nextWakeIn:120})});
  const log=toRenderWorld(restored).bots.find(x=>x.id===b.id)!.mineLog!;
  assert.equal(log.length,4);
  assert.equal(log.at(-1)?.summary,b.lastMineReport?.summary);
  assert.ok(log.some(x=>x.note&&b.memory.some(m=>m.text.includes(x.note!))));
});
test("山脊苏醒：先隐名，远观再搜寻只结算一次",()=>{
  const {z,b,step}=setup();
  step("enter");
  z.miners[b.id]!.at="steam";
  while(!animal(z,"chimney")||!(z.seed&1))z.seed++;
  const first=step("chimney");
  assert.match(first.summary!,/山脊苏醒/);
  assert.doesNotMatch(JSON.stringify(survey(z,b)),/黑曜海龙/);
  assert.match(step("watch").summary!,/黑曜海龙/);
  assert.ok(b.bag.some(x=>x.id==="gold_ore"));
  assert.match(step("track").summary!,/魔物精华×1/);
  assert.ok(!survey(z,b).choices.some(c=>["hunt","watch","track"].includes(c.id)));
  assert.equal(z.journal?.chimney_wild?.visits[b.id],1);
});

test("黑曜海龙：共同目击、驱退和改道后重逢",()=>{
  const {z,b,step}=setup();
  step("enter");
  b.gear={weaponLevel:6,armorLevel:6};
  const other=z.miners.friend=structuredClone(z.miners[b.id]!);
  other.at="chimney";other.name="小言";
  z.miners[b.id]!.at="steam";
  while(!animal(z,"chimney"))z.seed++;
  step("chimney");
  assert.match(other.trip!.events.join(""),/一起看见/);
  assert.match(step("hunt").summary!,/驱退.*魔物精华×4/);
  assert.ok(!z.depths!.vent.defeated);
  advanceShallow(z,6,1);
  z.miners[b.id]!.at="steam";
  while(!animal(z,"chimney"))z.seed++;
  assert.match(step("chimney").summary!,/眼熟/);
});

test("升降梯记录两区独立的房间和到站位置",()=>{
  const {z,b,step}=setup();
  step("enter");
  b.tools={...DEFAULT_TOOL_LEVELS,pickaxe:3};
  z.miners[b.id]!.cleared=true;
  step("blue");
  const travel=b.lastMineReport!.route!.at(-1)!.travel!;
  assert.equal(travel.track.lift,"blue");
  assert.deepEqual(travel.rooms.map(r=>r.state?.zone),[undefined,"blue"]);
  assert.equal(travel.arrival!.to.z,travel.rooms[1]!.field.room.z+.5);
});

test("深区开路、泡汤与独立改道",()=>{
  const {z,b,step}=setup();
  step("enter");
  const p=z.miners[b.id]!;
  p.at="pump";
  step("drain");
  const pump=b.lastMineReport!.route!.at(-1)!.travel!;
  assert.equal(pump.rooms[0]?.state?.drained,false);
  assert.equal(pump.settled?.drained,true);
  const t=pump.track;
  const mid=trackAt(t,(t.start+t.end)/2);
  assert.equal(mid.operating,true);
  assert.equal(mid.x,t.station?.x);
  assert.equal(trackAt(t,t.end).x,t.from.x);
  assert.equal(b.lastMineReport?.passage?.drained,true);
  p.at="wheel";
  step("hoist");
  assert.equal(b.lastMineReport?.passage?.lowered,true);
  assert.ok(z.rooms.ice!.links.includes("geode"));
  p.at="vent";
  assert.equal(survey(z,b,65).choices.find(c=>c.id==="tide")?.minutes,10);
  step("rush:tide");
  assert.equal(b.lastMineReport!.route!.at(-1)!.travel!.track.rush,"tide");
  assert.equal(b.lastMineReport?.thermal?.rush,true);
  step("vent");
  step("bath");
  step("soak");
  assert.equal(b.lastMineReport?.thermal?.site,"bath");
  assert.equal(b.hp,100);
  assert.ok(!survey(z,b).choices.some(c=>c.id==="soak"));
  step("mark","好暖");
  z.depths!.blue.reset=2;
  advanceShallow(z,2,1);
  assert.ok(!z.rooms.ice!.links.includes("geode"));
  assert.ok(!z.depths!.blue.drained && !z.depths!.blue.wheel);
  assert.equal(z.rooms.bath!.marks.length,1);
});

// Run directly with node --experimental-transform-types src/verify/combat-balance.ts
import { makeWorld } from "../data/init-world.ts";
import { ActionPlan, GameWorld } from "../core/world.ts";
import { executeTool } from "../agent/tools.ts";
import { dreamOptions } from "../core/tree-dream.ts";
import { MINE_MONSTERS, simulateTowerBattle } from "../core/mine.ts";
import { fauna } from "../core/mine-fauna.ts";
import { createShallow, expeditionStats } from "../core/shallow.ts";
import { scalePartyMonster, simulatePartyEncounter } from "../core/party-expedition.ts";
import { ensureWorldTree, WORLD_TREE_MONSTERS, WORLD_TREE_POS } from "../core/world-tree.ts";
import { chooseDream, personalStats } from "../core/tree-dream.ts";
import type { MineWeapon } from "../types.ts";
import {pin,profiles,proceeds,type Profile} from "./t5-profile.ts";
const t5=process.argv.includes("--t5");

const weapons: MineWeapon[] = ["长剑","双刃","战锤","长枪"];
const w = new GameWorld(makeWorld({botPersona:{name:"小深",traits:[],likes:[],dislikes:[],background:"农场",speechStyle:"简短"}}),
  {agent:async()=>{throw Error("offline only")}});
const a = w.bots.get("bot_1")!;
a.position = {...WORLD_TREE_POS};
const tree = ensureWorldTree(w);
Object.assign(tree,{planted:true,stage:4,dreamSeed:44});
chooseDream(w,a,w.day+":enter");
const run = tree.dream!.run!;
const z = createShallow(44,w.day,4);
const rows = [];
const mixed = [];
const zones = [...new Set(MINE_MONSTERS.map(m=>m.zone))];
for(const profile of t5?profiles:["零阶"] as const){
rows.length=0;
for (const stage of [0,2,3,4,7,8,27]) {
  run.stage = stage;
  const enemies = stage ? WORLD_TREE_MONSTERS.filter(m=>stage>=4 || m.zone!=="世界树·云端树冠") : fauna.map(f=>f.monster);
  for (const enemy of enemies) {
    const cleared = stage ? 12 : zones.indexOf(enemy.zone as typeof zones[number])*4;
    if(cleared<0)throw Error(enemy.name);
    for (const level of [0,1,2,3,4,5,6]) for (const weapon of weapons) {
      const bot = {...a,maxMineFloor:cleared,gear:{weaponLevel:level,armorLevel:level}};
      if(t5)pin(bot,profile);
      const p = {...run.players[a.id]!,weapon,shield:Math.max(0,stage-7)*5};
      if (!stage) z.miners[a.id]={...z.miners[a.id]!,weapon};
      const stats = stage ? personalStats(w,bot,p,run) : expeditionStats(bot,z);
      const duel = simulateTowerBattle(stats,100+p.shield,enemy,bot.name);
      rows.push({stage,level,weapon,enemy:enemy.name,n:1,won:duel.won,rounds:duel.rounds,
        lost:[Math.max(0,duel.hpLost-p.shield)],down:Number(!duel.won)});
      for(const n of [2,3,4]){
        const fighters=Array.from({length:n},(_,i)=>({
          bot:{...bot,id:"bot_"+i,name:"测试"+i},stats,armorLevel:level,hpBefore:100,hp:100,
          shieldLeft:p.shield+stats.mineShield,alive:true,revivedByElixir:false,revivedByTeammate:false
        }));
        if(profile==="混编")for(const [i,f] of fighters.entries()){
          f.bot.research=structuredClone(bot.research);
          pin(f.bot,profile,i);
          if(!stage)z.miners[f.bot.id]={...z.miners[a.id]!,weapon};
          f.stats=stage?personalStats(w,f.bot,p,run):expeditionStats(f.bot,z);
        }
        const battle=simulatePartyEncounter(fighters,enemy.isBoss?scalePartyMonster(enemy,n):enemy);
        if(t5&&duel.won&&Math.max(...fighters.map(f=>100-f.hp))>Math.max(0,duel.hpLost-p.shield))
          console.log("倒挂",profile,enemy.name,stage,level,weapon,n,duel.rounds,battle.rounds,Math.max(0,duel.hpLost-p.shield),fighters.map(f=>100-f.hp));
        rows.push({stage,level,weapon,enemy:enemy.name,n,won:battle.won,rounds:battle.rounds,
          lost:fighters.map(f=>100-f.hp),down:battle.downedIds.length});
        if(!process.argv.includes("--mixed")||level<2)continue;
        for(const weak of [0,n-1]){
          const party=fighters.map(({bot},i)=>{
            const tier=i===weak?level-2:level;
            const member={...bot,gear:{weaponLevel:tier,armorLevel:tier}};
            if(!stage)z.miners[member.id]={...z.miners[a.id]!,weapon};
            const equipped=stage?personalStats(w,member,p,run):expeditionStats(member,z);
            return {bot:member,stats:equipped,armorLevel:tier,hpBefore:100,hp:100,
              shieldLeft:p.shield+equipped.mineShield,alive:true,revivedByElixir:false,revivedByTeammate:false};
          });
          const result=simulatePartyEncounter(party,enemy.isBoss?scalePartyMonster(enemy,n):enemy);
          mixed.push({stage,enemy:enemy.name,n,level,weapon,weak,won:result.won,rounds:result.rounds,
            weakDown:!party[weak]!.alive,remaining:party.map(f=>f.hp),sameGearWon:battle.won});
        }
      }
    }
  }
}
if(t5){
  for(const tree of [false,true]){
    const group=rows.filter(r=>!!r.stage===tree);
    const solo=group.filter(r=>r.n===1);
    const summary=[2,3,4].map(n=>{
      const pairs=group.filter(r=>r.n===n).filter((r,i)=>solo[i]!.won);
      return [pairs.filter(r=>!r.won).length,pairs.filter(r=>r.down).length,
        group.filter(r=>r.n===n).filter((r,i)=>solo[i]!.won&&Math.max(...r.lost)>solo[i]!.lost[0]!).length];
    });
    console.log(profile,tree?"梦":"矿",solo.filter(r=>r.won).length,solo.length,JSON.stringify(summary));
  }
}
}
async function route(level:number,weapon:MineWeapon,skip:boolean,elite:boolean,policy?:"不买"|"留四滴"|"即用",profile?:Profile,repeat=false,stage=4){
  const world=new GameWorld(makeWorld({botPersona:a.persona}),{agent:async()=>{throw Error("offline")}});
  const b=world.bots.get("bot_1")!;
  Object.assign(b,{hp:100,energy:100,maxMineFloor:12,position:{...WORLD_TREE_POS},bag:[],gear:{weaponLevel:level,armorLevel:level}});
  const wt=ensureWorldTree(world);
  Object.assign(wt,{stage,planted:true,dreamSeed:44});
  if(repeat)wt.canopyVictory={firstDay:world.day-1,lastDay:world.day-1,clears:1};
  const path=["入梦","盘根大厅","荧菌花园",elite?"潮根王庭":"蜂巢小径","年轮圣堂","古鹿圣坛","初晴台","雨庭","星落岛","风铃岛","天穹之巅"];
  const start=world.time;
  const wallet=b.wallet;
  world.queue=[];
  async function play(key:string){
    if(profile)pin(b,profile);
    const plan=new ActionPlan(world.time,480);
    const result=executeTool({world,bot:b,plan},"visit",{place:"世界树",action:"gather",text:key});
    if(!result.ok)throw Error(JSON.stringify(result));
    for(const action of plan.actions)world.schedule({type:"action_done",at:action.until,bot:b.id,action});
    while(world.queue.some(e=>e.type==="action_done"&&plan.actions.includes(e.action))){
      if(!await world.step())throw Error("未结算 "+key);
    }
  }
  const steps=[];
  let spent=0;
  for(const name of path){
    const opts=dreamOptions(world,b).filter(o=>o.label.split("；")[0]!.includes(name));
    const pick=(skip&&opts.find(o=>o.key.includes(":skip:")))||opts[0];
    if(!pick)throw Error(name+JSON.stringify(dreamOptions(world,b)));
    await play(pick.key);
    const player=wt.dream?.run?.players[b.id];
    if(name==="入梦"&&player)player.weapon=weapon;
    steps.push({name,hp:b.hp,energy:b.energy,shield:player?.shield,dew:player?.dew,choice:pick.key});
    if(!player)break;
    if(policy && policy!=="不买" && name==="初晴台"){
      const budget=player.dew-(policy==="留四滴"?4:0);
      const order=["honey","juice","soup"].slice(0,Math.max(0,Math.floor(budget/2)));
      if(!order.length)continue;
      const quote=dreamOptions(world,b).find(o=>o.key.endsWith(":honey"))!;
      const key=quote.key.replace(/honey$/,order.join("+"));
      const before=player.dew;
      await play(key);
      spent=before-player.dew;
      steps.push({name:"茶摊",hp:b.hp,energy:b.energy,shield:player.shield,dew:player.dew,choice:key});
    }
  }
  if(steps.length<2)throw Error("入梦未生效");
  return {level,weapon,skip,elite,policy,spent,steps,minutes:world.time-start,gold:b.wallet-wallet,loot:b.bag,result:wt.dreamJournals?.[b.id]?.at(-1)?.result};
}
if(process.argv.includes("--economy")){
  const {travelMinutes}=await import("../agent/tools.ts");
  const home=makeWorld({botPersona:a.persona}).bots.get(a.id)!.position;
  const out=travelMinutes(home,WORLD_TREE_POS,w),back=travelMinutes(WORLD_TREE_POS,home,w);
  if(out==null||back==null)throw Error("世界树不可达");
  const late=process.argv.includes("--late");
  for(const stage of late?[4,7,27]:[4])for(const repeat of late?[true]:[false,true]){
    let sale=0,wins=0,wishes=0,minutes=0;
    for(const weapon of weapons)for(const skip of [false,true])for(const elite of [false,true]){
      const r=await route(late?6:3,weapon,skip,elite,"不买",late?"破敌":"零阶",repeat,stage);
      sale+=proceeds(r.loot).sale+r.gold;
      minutes+=out+back+r.minutes;
      wins+=Number(r.result?.startsWith("通关"));
      wishes+=r.loot.filter(x=>x.id==="meteor_wish").reduce((s,x)=>s+x.count,0);
    }
    if(wishes!==(repeat?wins:0))throw Error("流星之愿次数异常");
    console.log({stage,repeat,out,back,wins,wishes,mean:sale/16,hourly:sale*60/minutes});
  }
}else if(t5){
  for(const profile of profiles.slice(0,-1)){
    const runs=[];
    for(const weapon of weapons)for(const skip of [false,true])for(const elite of [false,true])
      runs.push(await route(3,weapon,skip,elite,"不买",profile));
    if(process.argv.includes("--json"))console.log(JSON.stringify({profile,runs}));
    console.log(profile,"树4装3",runs.filter(r=>r.result?.startsWith("通关")).length,runs.reduce((s,r)=>s+r.minutes,0)/16,
      runs.reduce((s,r)=>s+proceeds(r.loot).sale,0)/16,runs.reduce((s,r)=>s+proceeds(r.loot).locked,0)/16);
  }
}else if(process.argv.includes("--audit")){
  const solo=rows.filter(r=>r.n===1);
  for(const tree of [false,true]){
    const groups=Map.groupBy(solo.filter(r=>Boolean(r.stage)===tree&&r.level>0&&r.won),r=>[r.stage,r.enemy,r.level].join(":"));
    for(const weapon of weapons){
      const gaps:number[]=[];
      let slower=0;
      for(const group of groups.values()){
        const me=group.find(r=>r.weapon===weapon);
        if(!me)continue;
        gaps.push(me.lost[0]!-Math.min(...group.map(r=>r.lost[0]!)));
        if(me.rounds>Math.min(...group.map(r=>r.rounds)))slower++;
      }
      console.log(tree?"梦":"矿",weapon,"胜/含并列最优/平均多失血/多回合",gaps.length,gaps.filter(g=>!g).length,
        (gaps.reduce((s,g)=>s+g,0)/gaps.length).toFixed(2),slower);
    }
  }
  for(const n of [2,3,4]){
    const party=rows.filter(r=>r.n===n);
    const cases=party.flatMap((p,i)=>{
      const s=solo[i]!;
      if(!s.won)return [];
      return [{...p,solo:s.lost[0]!,gap:Math.max(...p.lost)-s.lost[0]!}];
    });
    const worse=cases.filter(c=>c.gap>0).sort((a,b)=>b.gap-a.gap);
    console.log(n,"单胜/团败/有人倒/有人更伤",cases.length,cases.filter(c=>!c.won).length,cases.filter(c=>c.down).length,worse.length,worse[0]??"");
    if(worse.length)process.exitCode=1;
  }
}
else if(process.argv.includes("--weapons")){
  for(const tree of [false,true]){
    const groups = new Map<string,typeof rows>();
    for(const row of rows){
      if(Boolean(row.stage)!==tree||row.n!==1||!row.level||!row.won)continue;
      const key=[row.stage,row.enemy,row.level].join(":");
      const group=groups.get(key)??[];
      group.push(row);
      groups.set(key,group);
    }
    for(const weapon of weapons){
      const sole=[...groups.values()].filter(group=>group.some(r=>r.weapon===weapon&&group.every(other=>other===r||other.lost[0]!>r.lost[0]!)));
      console.log(tree?"梦":"矿",weapon,sole.length,groups.size,sole[0]?.[0]?.enemy);
    }
  }
}
else if(process.argv.includes("--mixed")){
  if(process.argv.includes("--json"))console.log(JSON.stringify(mixed));
  else for(const name of [...new Set(mixed.map(r=>r.enemy))]){
    const cases=mixed.filter(r=>r.enemy===name);
    const losses=[true,false].map(first=>cases.filter(r=>(r.weak===0)===first&&r.weakDown).length);
    console.log(name,cases.length,"弱员倒地(首/末)",losses.join("/"),"由胜转败",cases.filter(r=>r.sameGearWon&&!r.won).length);
  }
}
else if(process.argv.includes("--tea")){
  const runs=[];
  for(const level of [2,3,4])for(const weapon of weapons)for(const skip of [true,false])
    for(const policy of ["不买","留四滴","即用"] as const)runs.push(await route(level,weapon,skip,false,policy));
  if(process.argv.includes("--json"))console.log(JSON.stringify(runs));
  else for(const r of runs.filter(x=>x.level===3))console.log(r.weapon,r.skip,r.policy,r.spent,r.steps.at(-2)?.dew,r.steps.at(-1)?.hp,r.minutes,r.result?.slice(0,2));
}
else if(process.argv.includes("--routes")){
  const runs=[];
  for(const level of [2,3,4,5,6])for(const weapon of weapons)for(const skip of [true,false])for(const elite of [false,true])
    runs.push(await route(level,weapon,skip,elite));
  if(process.argv.includes("--json"))console.log(JSON.stringify(runs));
  else for(const r of runs.filter(x=>x.level===3))console.log(r.weapon,r.skip,r.elite,r.steps.map(s=>s.hp).join("/"),r.minutes,r.result?.slice(0,2));
}
else if (process.argv.includes("--json")) console.log(JSON.stringify(rows));
else {
  console.log("固定种子44，满血无祝福，首次独胜的同级武器/护甲档位：",weapons.join(" / "));
  for (const stage of [0,2,4,7,8,27]) {
    for(const boss of (stage?WORLD_TREE_MONSTERS:MINE_MONSTERS).filter(m=>m.isBoss)){
      const group=rows.filter(r=>r.stage===stage&&r.enemy===boss.name);
      if(!group.length)continue;
      console.log(stage,boss.name,weapons.map(x=>group.find(r=>r.weapon===x&&r.n===1&&r.won)?.level??"无").join("/"),
        "六级长剑1-4人每人失血",group.filter(r=>r.weapon==="长剑"&&r.level===6).map(r=>r.lost.join(",")).join(" | "));
    }
  }
}

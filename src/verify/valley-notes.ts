import {test} from "node:test";
import assert from "node:assert/strict";
import {makeBot} from "../data/init-world.ts";
import {notice,fieldMemory} from "../core/valley-notes.ts";
import {remember} from "../core/memory.ts";
import type {Action} from "../types.ts";
const fresh=()=>makeBot({id:"test",persona:{name:"小禾",background:"",traits:[],speechStyle:"自然",likes:[],dislikes:[]}});
const harvest={startedAt:390,until:400,energyCost:1,type:"harvest",args:{harvestItems:[{id:"lettuce",count:1},{id:"pea_shoot",count:1}]}} satisfies Action;
test("分栈收菜只提示一次，中断不学",()=>{
 const b=fresh();
 notice(b,{...harvest,interrupted:true},1,400,false);
 assert.ok(!b.knowledge.has("field:greens"));
 for(const time of [410,420])notice(b,harvest,1,time,false,()=>1);
 assert.equal(b.todayLog?.filter(s=>s.includes("清炒时蔬")).length,1);
});
test("看过探林课不重复雨天提示，仍可学风干",()=>{
 const b=fresh();b.knowledge.add("tv:out_rain");
 notice(b,{startedAt:350,until:410,energyCost:9,type:"forage",args:{gatheredItems:[{id:"wild_mushroom",count:1}]}} satisfies Action,1,410,true);
 assert.ok(!b.knowledge.has("field:rain"));
 assert.ok(b.knowledge.has("field:dry"));
});
test("日常记录限额与相关回想",()=>{
 const b=fresh();
 for(const t of [400,450,500])notice(b,{type:"fish",startedAt:t-60,until:t,energyCost:10} satisfies Action,1,t,false,()=>0);
 assert.equal(b.todayLog?.filter(s=>s.includes("【见闻】")).length,2);
 const text="第1天·山区·山野寻矿带回石头×6。小白龙小缇听见镐声。";
 remember(b,520,text,7);
 assert.equal(fieldMemory(b,521,"山上看到了什么",[]),text);
 assert.equal(fieldMemory(b,519,"山上看到了什么",[]),undefined);
 assert.equal(fieldMemory(b,521,"小缇",[text]),undefined);
 assert.equal(fieldMemory(fresh(),521,"小缇",[]),undefined);
});

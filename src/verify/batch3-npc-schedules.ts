import assert from 'node:assert/strict';
import test from 'node:test';
import {INTERIORS,interiorForBuilding,isSafeInteriorStation,interiorGuest} from '../data/interiors.ts';
import {loadNpcRoster,makeNpcs,npcSlotsForDay,resolveNpcPlace,resolveNpcStation} from '../data/npcs.ts';
import {route,MAP_LANDING,withinWalkingSteps} from '../core/navigation.ts';
import {startNpcSlot,settleNpcWalk,npcPose} from '../core/npcs.ts';
import {GameWorld} from '../core/world.ts';
import {toRenderWorld} from '../render/export-state.ts';
import {makeWorld} from '../data/init-world.ts';
import {serializeWorld,deserializeWorld} from '../core/save.ts';
import {interiorVisualFootprints,intersectsFootprint,interiorDoorwayCells} from '../../client/shared/interior-geometry.ts';
import {renderSceneSvg} from '../render/scene-snapshot.ts';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const persona={name:'站位验收',background:'',traits:[],speechStyle:'',likes:[],dislikes:[]};
const key=(p:{map:string;x:number;y:number})=>`${p.map}:${p.x},${p.y}`;
const routeChecked=new Set<string>();
function checkReachable(p:Parameters<typeof route>[1]) {
 assert.ok(withinWalkingSteps(p,p,0),key(p));
 if(!routeChecked.has(key(p))){assert.ok(route(MAP_LANDING.town,p),key(p));routeChecked.add(key(p));}
}

test('23 室内：全部语义与旧编号站位避开真实家具、隔墙端头、门框和通行门洞',()=>{
 assert.equal(Object.keys(INTERIORS).length,23);
 for(const room of Object.values(INTERIORS)){
  const shapes=interiorVisualFootprints(room),doors=interiorDoorwayCells(room);
  const all=[...Object.values(room.spots).filter(p=>p!==room.spots.guest),...Object.values(room.semanticSpots).flat()];
  for(const p of all){
   assert.ok(isSafeInteriorStation(room,p),`${room.id}:${p.x},${p.y}`);
   assert.ok(!shapes.some(r=>intersectsFootprint(p.x,p.y,r)),room.id);
   assert.ok(!doors.some(d=>d.x===p.x&&d.y===p.y),room.id);
   checkReachable({map:room.id,x:p.x,y:p.y});
  }
  for(const pool of Object.values(room.semanticSpots)){
   assert.equal(new Set(pool.map(p=>`${p.x},${p.y}`)).size,pool.length);
   for(const p of pool){assert.ok(['up','down','left','right'].includes(p.facing));assert.ok(room.furniture.some(f=>f.id===p.fixtureId));}
  }
 }
 const room=INTERIORS.in_shop_general;
 assert.equal(isSafeInteriorStation(room,{x:11,y:6}),false,'原托比穿柱位置必须被拒绝');
 assert.equal(withinWalkingSteps({map:room.id,x:11,y:6},{map:room.id,x:11,y:6},0),false);
 assert.ok(route({map:'in_shop_tavern',...INTERIORS.in_shop_tavern.door},{map:'in_shop_tavern',x:7,y:2}),'吧台员工区必须真实可进入');
});

test('全 18 位 NPC 的全部四季/晴雨/公休条目合法；典型时间落点互不重叠',()=>{
 const roster=loadNpcRoster();assert.equal(roster.length,18);let slots=0,samples=0;
 for(const n of roster)for(const list of Object.values(n.schedule))if(Array.isArray(list))for(const slot of list){
  slots++;assert.ok(slot.zone,`${n.id}:${slot.activity}`);const p=resolveNpcStation(slot,n.id);checkReachable(p);
  const room=interiorForBuilding(slot.place);
  if(room&&slot.zone!=='yard'&&slot.zone!=='entrance'){
   const innerHome=Object.values(INTERIORS).find(r=>r.parentInterior===room.id&&r.theme==='home');
   const valid=[room.id,...(innerHome?[innerHome.id]:[])];
   assert.ok(valid.includes(p.map as any),`${n.id}:${p.map}`);
   const targetRoom=INTERIORS[p.map as keyof typeof INTERIORS];
   assert.ok(targetRoom.semanticSpots[slot.zone]!.some(q=>q.x===p.x&&q.y===p.y&&q.facing===p.facing));
  }else assert.equal(p.map,slot.map);
 }
 for(const season of ['spring','summer','autumn','winter'] as const)for(const weather of ['sunny','rain','storm'] as const)for(let day=1;day<=7;day++)for(const minute of [360,570,750,930,1170,1320]){
  const npcs=makeNpcs((day-1)*1440+minute,weather,day,season),used=new Map<string,string>();samples++;
  for(const n of npcs.values()){
   if(n.away)continue;
   checkReachable(n.position);const previous=used.get(key(n.position));assert.equal(previous,undefined,`${season}/${weather}/${day}/${minute}: ${previous} 与 ${n.id} 重叠`);used.set(key(n.position),n.id);
   const slot=npcSlotsForDay(n,weather,day,false,season).findLast(s=>s.from<=minute)!;
   const expected=resolveNpcStation(slot,n.id);assert.deepEqual(n.position,{map:expected.map,x:expected.x,y:expected.y});assert.equal(n.facing,expected.facing);
  }
 }
 console.log(`checked ${slots} schedule rows and ${samples} full-roster snapshots`);
});

test('典型活动有真实语义：百货洗漱/烘焙/看店，酒馆员工在吧台后、顾客在餐桌旁，入睡靠床',()=>{
 const roster=loadNpcRoster();
 const morning=makeNpcs(360,'sunny',1,'spring');
 for(const id of ['npc_01','npc_02','npc_03']){
  const n=morning.get(id)!,room=INTERIORS.in_shop_general_home;
  assert.equal(n.position.map,room.id);
  assert.ok(room.semanticSpots.wash!.some(p=>p.x===n.position.x&&p.y===n.position.y));
  assert.notEqual(key(n.position),'in_shop_general:11,6');
 }
 const shopkeeper=makeNpcs(570,'sunny',1,'spring').get('npc_01')!;
 assert.equal(shopkeeper.position.map,'in_shop_general');assert.ok(shopkeeper.position.y<3);assert.equal(shopkeeper.facing,'down');
 const baker=makeNpcs(420,'sunny',1,'spring').get('npc_02')!;assert.ok(baker.position.x>=12);assert.equal(baker.facing,'up');
 const evening=makeNpcs(1170,'sunny',1,'spring');
 for(const id of ['npc_12','npc_13']){const n=evening.get(id)!;assert.equal(n.position.map,'in_shop_tavern');assert.ok(n.position.y<3);assert.equal(n.facing,'down');}
 const guest=evening.get('npc_01')!;assert.ok(INTERIORS.in_shop_tavern.semanticSpots.seating!.some(p=>p.x===guest.position.x&&p.y===guest.position.y));
 for(const n of makeNpcs(1320,'sunny',1,'spring').values()){
  const slot=npcSlotsForDay(n,'sunny',1,false,'spring').findLast(s=>s.from<=1320)!;
  if(slot.zone==='bed'){const room=INTERIORS[n.position.map as keyof typeof INTERIORS];assert.ok(room.semanticSpots.bed!.some(p=>p.x===n.position.x&&p.y===n.position.y));}
 }
 for(const n of roster)for(const list of Object.values(n.schedule))if(Array.isArray(list))for(const slot of list){
  if(/洗漱|冲凉|沐浴|洗脸|刷牙/.test(slot.activity))assert.equal(slot.zone,'wash',`${n.id}:${slot.activity}`);
  if(/玻璃温室/.test(slot.activity)&&slot.place==='shop_flower')assert.fail(`${n.id} 玻璃温室地点尚未对齐`);
 }
});

test('春季到货：查验后携包返店，理货和核账期间门外不再显示包裹',()=>{
 const world=new GameWorld(makeWorld({botPersona:persona}),{agent:async()=>({})});
 world.queue=[];
 const npc=world.npcs.get('npc_01')!;
 const slots=npcSlotsForDay(npc,'sunny',1,false,'spring');
 const snapshot=()=>toRenderWorld(world).npcs!.find(n=>n.id===npc.id)!;
 for(const from of [390,415,440]){
   world.time=from;
   startNpcSlot(world,npc,slots.find(s=>s.from===from)!);
   const state=snapshot();
   assert.equal(!!state.deliveryCollected,from>=415);
   if(from===415){assert.ok(state.moving);assert.match(state.activity,/抱回/);}
   if(from===440)assert.match(state.activity,/账目/);
   const arrival=npc.currentAction?.until??from;
   assert.ok(arrival<from+25);
   settleNpcWalk(npc,arrival);
   assert.equal(key(npc.position),from===390?'town:15,21':'in_shop_general:7,2');
 }
});

test('日程到达、同格换动作与存档往返都保留语义朝向',()=>{
 const world=new GameWorld(makeWorld({botPersona:persona}),{agent:async()=>({})});world.queue=[];
 const npc=world.npcs.get('npc_01')!;const slot=npc.schedule.default.find(s=>s.zone==='counter')!;
 world.time=slot.from;startNpcSlot(world,npc,slot);
 assert.ok(npc.currentAction);const arrival=npc.currentAction.until;
 const expected=resolveNpcStation(slot,npc.id);
 assert.equal(npcPose(npc,arrival).facing,expected.facing);
 settleNpcWalk(npc,arrival);assert.deepEqual(npc.position,resolveNpcPlace(slot,npc.id));assert.equal(npc.facing,expected.facing);
 npc.facing='left';world.time=arrival;startNpcSlot(world,npc,slot);assert.equal(npc.facing,expected.facing);
 const copy=deserializeWorld(serializeWorld(world));assert.equal(copy.npcs.get(npc.id)!.facing,expected.facing);
});

test('生活空间与诊所均配有独立卫浴（含洗手台/马桶/淋浴）；wash 站位可达、近台且面朝水盆，2D 快照识别新家具',()=>{
 const noWash=new Set(['in_shop_flower_greenhouse','in_shop_flower','in_library','in_town_hall']);
 for(const room of Object.values(INTERIORS)){
  if(noWash.has(room.id)){assert.ok(!room.furniture.some(f=>f.type==='washstand'),room.id);assert.equal(room.semanticSpots.wash,undefined);continue;}
  const stand=room.furniture.find(f=>f.type==='washstand');assert.ok(stand,room.id);assert.equal(stand.w,1);assert.equal(stand.h,1);
  assert.ok(room.semanticSpots.wash!.length>=1);
  for(const p of room.semanticSpots.wash!){
   assert.equal(p.fixtureId,stand.id);assert.ok(Math.hypot(p.x+.5-stand.x-.5,p.y+.5-stand.y-.5)<2.6,room.id);
  }
 }
 const world=new GameWorld(makeWorld({botPersona:persona}),{agent:async()=>({})});const bot=world.bots.get('bot_1')!;bot.position=interiorGuest(INTERIORS.in_shop_general_home);
 const svg=renderSceneSvg(world,bot);
 assert.match(svg,/data-type="washstand"/);assert.match(svg,/data-type="toilet"/);assert.match(svg,/data-type="shower"/);
 assert.throws(()=>resolveNpcPlace({map:'town',place:'shop_general',zone:'not-a-real-zone'},'npc_01'),/没有/);
});

test('改动前端模块具有可剥离的真实 TypeScript 语法',()=>{
 for(const file of ['client/modules/interior/scene.ts','client/modules/interior/architecture.ts','client/shared/interior-geometry.ts'])
  assert.doesNotThrow(()=>stripTypeScriptTypes(readFileSync(file,'utf8')));
});


test('旧存档迁移只重建 NPC 演出，清除旧穿柱落点与旧日程，保留关系和玩家动作',()=>{
 const world=new GameWorld(makeWorld({botPersona:persona}),{agent:async()=>({})});
 const npc=world.npcs.get('npc_03')!;npc.friendship.bot_1=47;
 const payload=serializeWorld(world);delete payload.world.npcScheduleRevision;
 const saved=payload.world.npcs.find(n=>n.id===npc.id)!;saved.position={map:'in_shop_general',x:11,y:6};
 const oldBot=structuredClone(payload.world.bots[0]);
 const restored=deserializeWorld(payload),child=restored.npcs.get(npc.id)!;
 assert.notDeepEqual(child.position,saved.position);assert.equal(child.friendship.bot_1,47);
 assert.deepEqual(serializeWorld(restored).world.bots[0],oldBot);
 assert.ok(restored.queue.filter(e=>e.type==='npc_schedule').every(e=>e.type!=='npc_schedule'||e.slot.zone));
 assert.equal(serializeWorld(restored).world.npcScheduleRevision,5);
});


test('秋日丰收展对账：金斯利到访市政厅时镇长也在桌前，而不是仍在广场',()=>{
 const residents=makeNpcs(56*1440+1055,'sunny',57,'autumn');
 for(const id of ['npc_01','npc_11']){
   const n=residents.get(id)!;assert.equal(n.position.map,'in_town_hall');
   assert.ok(INTERIORS.in_town_hall.semanticSpots.work!.some(p=>p.x===n.position.x&&p.y===n.position.y));
 }
});

test('5 栋大型商住/公建拆分独立二楼/后屋起居室；3 栋工坊独立前店后屋；所有居住空间配齐马桶与淋浴',()=>{
 const splitPairs=[
  ['in_shop_general','in_shop_general_home'],
  ['in_shop_tavern','in_shop_tavern_home'],
  ['in_shop_flower','in_shop_flower_home'],
  ['in_library','in_library_home'],
  ['in_town_hall','in_town_hall_home'],
 ] as const;
 for(const [hallId,homeId] of splitPairs){
  const hall=INTERIORS[hallId],home=INTERIORS[homeId];
  assert.ok(!hall.furniture.some(f=>f.type==='bed'),hallId+'大厅不应放床');
  assert.ok(hall.innerDoors?.some(d=>d.targetMap===homeId),hallId+'缺少通往起居室的内门');
  assert.equal(home.parentInterior,hallId);
  for(const type of ['bed','washstand','toilet','shower','tea_stove','table'] as const)
   assert.ok(home.furniture.some(f=>f.type===type),homeId+'/'+type);
 }
 // 麦金一家三口（双卧室）与酒馆父女（双卧室）各自独立分房
 assert.equal(INTERIORS.in_shop_general_home.furniture.filter(f=>f.type==='bed').length,2);
 assert.equal(INTERIORS.in_shop_tavern_home.furniture.filter(f=>f.type==='bed').length,2);
 // 3 栋小型工坊同屏前店后屋（各自独立方位与卫生间）
 const workshops=['in_shop_blacksmith','in_watermill','in_shop_carpenter'] as const;
 const inside=(p:{x:number;y:number},a:{x:number;y:number;w:number;h:number})=>p.x>=a.x&&p.x<a.x+a.w&&p.y>=a.y&&p.y<a.y+a.h;
 for(const id of workshops){
  const r=INTERIORS[id],a=r.livingArea!;assert.ok(a,id);assert.ok(r.privateArea);
  for(const type of ['bed','washstand','toilet','shower','tea_stove','table'] as const)
   assert.ok(r.furniture.some(f=>f.type===type&&inside(f,a)),id+'/'+type);
  for(const zone of ['wash','bed','dining','rest'])for(const p of r.semanticSpots[zone]!)assert.ok(inside(p,a),id+'/'+zone);
  for(const zone of ['counter','work','display','seating'])for(const p of r.semanticSpots[zone]!)assert.ok(!inside(p,r.privateArea!),id+'/'+zone);
 }
 // 酒馆 22×14 宽敞大厅容纳 8+ 客座
 const r=INTERIORS.in_shop_tavern;assert.equal(r.width,22);assert.equal(r.height,14);
 assert.ok(r.furniture.filter(f=>f.type==='table').length>=5);
 const guests=r.semanticSpots.seating!.slice(0,8);assert.equal(guests.length,8);assert.equal(new Set(guests.map(p=>`${p.x},${p.y}`)).size,8);
 // 诊所无床但配洗手间（马桶+洗手台）
 assert.ok(!INTERIORS.in_shop_clinic.furniture.some(f=>f.type==='bed'));
 assert.ok(INTERIORS.in_shop_clinic.furniture.some(f=>f.type==='toilet'));
 assert.ok(INTERIORS.in_shop_clinic.furniture.some(f=>f.type==='washstand'));
});

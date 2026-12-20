import assert from 'node:assert/strict';
import test from 'node:test';
import { INTERIORS } from '../data/interiors.ts';
import { FIELD_BOUNDS, FARM_PUBLIC_ROAD, isFarmPublicRoad, FARM_EXITS } from '../data/farm-map.ts';
import { route, routeNpc, MAP_LANDING, withinWalkingSteps } from '../core/navigation.ts';
import { makeWorld } from '../data/init-world.ts';
import { GameWorld } from '../core/world.ts';
import { executeTool } from '../agent/tools.ts';
import { toRenderWorld } from '../render/export-state.ts';
import { serializeWorld, deserializeWorld } from '../core/save.ts';
import { renderSceneSvg } from '../render/scene-snapshot.ts';

const persona = {name:'巡检',background:'',traits:[],speechStyle:'',likes:[],dislikes:[]};

test('NPC 从镇到湖区/山区及返程沿南侧公共路，Bot 原最短路合同不变', () => {
  for (const destination of ['lake','mountain'] as const) {
    for (const [from,to] of [[MAP_LANDING.town,MAP_LANDING[destination]],[MAP_LANDING[destination],MAP_LANDING.town]]) {
      const path = routeNpc(from,to)!;
      assert.ok(path);
      assert.deepEqual(path[0],from);
      assert.deepEqual(path.at(-1),to);
      const farm = path.filter(p => p.map === 'farm');
      assert.ok(farm.some(p => p.y === 38));
      assert.ok(farm.some(p => p.x === FARM_EXITS.east.x && p.y === FARM_EXITS.east.y));
      assert.ok(farm.every(p => isFarmPublicRoad(p.x,p.y)));
      for (const p of path) assert.ok(withinWalkingSteps(p,p,0),JSON.stringify(p));
      for (const [i,p] of path.entries()) if (i > 0 && p.map === path[i-1]!.map) {
        assert.equal(Math.abs(p.x-path[i-1]!.x)+Math.abs(p.y-path[i-1]!.y),1);
      }
      assert.ok(!farm.some(p => FIELD_BOUNDS.some(b => p.x>=b.x && p.x<b.x+b.w && p.y>=b.y && p.y<b.y+b.h)));
      assert.ok(route(from,to)!.length < path.length);
    }
  }
  for (const p of FARM_PUBLIC_ROAD) {
    assert.ok(withinWalkingSteps({map:'farm',...p},{map:'farm',...p},0));
    assert.equal(isFarmPublicRoad(p.x,p.y),true);
  }
});

test('全部 23 个室内站位均可达、无家具占格，站位及 guest 间距至少 2.5 格', () => {
  assert.equal(Object.keys(INTERIORS).length,23);
  for (const room of Object.values(INTERIORS)) {
    const spots=Object.values(room.spots);
    for (const [i,p] of spots.entries()) {
      const pos={map:room.id,...p};
      assert.ok(withinWalkingSteps(pos,pos,0),room.id);
      assert.ok(route({map:room.id,...room.door},pos),room.id);
      for(const q of spots.slice(i+1)) assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=2.5,room.id);
    }
  }
});

test('真实 toolWater 预留即写湿，服务端逐格完成才导出湿土；JSON 存档往返和历史湿土兼容', async () => {
  const raw=makeWorld({botPersona:persona});raw.queue=[];
  const world=new GameWorld(raw,{agent:async(bot,world,plan)=>{
    const result=executeTool({bot,world,plan},'water',{area:'north_field',count:2});
    assert.equal(result.ok,true,String(result.error));
    return {nextWakeIn:5};
  }});
  const bot=world.bots.get('bot_1')!;bot.position=MAP_LANDING.town;
  world.farm.plots=[20,21].map((x,i)=>({id:`water_${i}`,area:'north_field',x,y:12,tilled:true,wateredToday:false,crop:{id:'parsnip',plantedAt:0,stage:1,daysWatered:1}}));
  await world.thinkFor(bot.id);
  assert.deepEqual(world.farm.plots.map(p=>p.wateredToday),[true,true],'规划预留立即写湿两格');
  const snap=toRenderWorld(world);
  const action=snap.bots.find(b=>b.id===bot.id)!.timeline!.find(s=>s.type==='water')!;
  assert.equal(action.tiles!.length,2);
  assert.ok(world.time<action.startedAt,'镇上出发，先走路再浇水');
  assert.ok(action.until>action.startedAt);
  const span=(action.until-action.startedAt)/action.tiles!.length;
  const [first,second]=action.tiles!.map((_,index)=>action.startedAt+(index+1)*span);
  assert.equal(second,action.until);
  assert.deepEqual(action.tiles,[
    {x:20,y:12,map:'farm',at:action.startedAt},
    {x:21,y:12,map:'farm',at:action.startedAt+span},
  ]);
  const roundTrip=(source:GameWorld)=>new GameWorld(
    deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(source)))),{agent:async()=>({})});
  for(const [at,expected] of [
    [world.time,[false,false]],
    [action.startedAt-0.001,[false,false]],
    [action.startedAt,[false,false]],
    [first!-0.001,[false,false]],
    [first!,[true,false]],
    [second!-0.001,[true,false]],
    [second!,[true,true]],
    [second!+0.001,[true,true]],
  ] as const){
    world.time=at;
    const projected=toRenderWorld(world);
    assert.deepEqual(projected.plots.map(p=>p.watered),expected,`服务端投影 @ ${at}`);
    assert.deepEqual(world.farm.plots.map(p=>p.wateredToday),[true,true],'投影不改写原始预留');
    const restored=roundTrip(world);
    const copy=toRenderWorld(restored);
    assert.equal(restored.time,at);
    assert.deepEqual(restored.farm.plots.map(p=>p.wateredToday),[true,true]);
    assert.deepEqual(copy.plots,projected.plots,`JSON 往返保持投影 @ ${at}`);
    for(const view of [projected,copy]){
      const water=view.bots.find(b=>b.id===bot.id)!.timeline?.find(s=>s.type==='water');
      if(at<action.until){
        assert.ok(water,`完成前保留浇水时间线 @ ${at}`);
        assert.deepEqual(water.tiles,action.tiles,`逐格时间线保持一致 @ ${at}`);
      }else assert.equal(water,undefined,'完成后不再导出待执行浇水');
    }
  }
  const history=makeWorld({botPersona:persona});history.queue=[];
  history.farm.plots=structuredClone(world.farm.plots);
  const historical=new GameWorld(history,{agent:async()=>({})});
  for(const source of [historical,roundTrip(historical)]){
    assert.deepEqual(source.resourceTimeline,[],'历史已湿、无资源日志');
    assert.deepEqual(toRenderWorld(source).plots.map(p=>p.watered),[true,true],'历史已湿、无未来排期不隐藏');
  }
});

test('2D 农场快照包含与 3D/寻路同源的南侧路格', () => {
  const world=new GameWorld(makeWorld({botPersona:persona}),{agent:async()=>({})});
  const svg=renderSceneSvg(world,world.bots.get('bot_1')!);
  assert.match(svg,/x="0" y="38"/);
  assert.match(svg,/x="0" y="38" width="50" height="1" fill="#c7ad7f"/);
});

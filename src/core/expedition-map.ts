import {findPath} from "./navigation.ts";
import type {Point,Track} from "./copper-track.ts";
export type Field={room:Chamber;exits:Passage[];act?:"根窟"|"树心"|"树冠"};
export type RoomState={
  stage:0|1|2;drained:boolean;lowered:boolean;cleared:boolean;capacity:number;remaining:number;zone?:"blue"|"vent"
};
export type TravelRecord={
  track:Track;rooms:{field:Field;nodes:number[];state?:RoomState}[];after:number[];settled?:RoomState;arrival?:Track;
};
export function field(map:District,id:string,seen:Set<string>):Field{
  return {room:map.rooms.find(r=>r.id===id)!,
    exits:map.paths.filter(p=>p.a===id&&seen.has(p.b)||p.b===id&&seen.has(p.a))};
}
export function itinerary(map:District,id:string,bot:string,start:number,end:number,dest?:string,node?:number,previous?:number):Track{
  const room=map.rooms.find(r=>r.id===id)!;
  const path=dest&&dest!==id?traverse(map,id,dest):undefined;
  const lane=(Number(bot.split("_").at(-1))||1)%4;
  const anchor=(p:Point,k?:number)=>k===undefined?{x:p.x+lane-.5,z:p.z+.5}:{x:p.x-3.25+k*1.5,z:p.z-1.65};
  const from=anchor(room,previous);
  const to=path?anchor(path.at(-1)!):node!==undefined?anchor(room,node):from;
  const via=path?[{x:from.x,z:room.z},...path,{x:to.x,z:path.at(-1)!.z}]:
    node!==undefined&&previous!==node?[{x:from.x,z:room.z},{x:to.x,z:room.z}]:[];
  const landing=path&&dest?field(map,dest,new Set([id,dest])):undefined;
  return {from,to,start,end,via,work:node!==undefined,facing:to.z<room.z&&!path?2.04:0,...landing?{landing}:{}};
}

export type Chamber=Point & {id:string;rx:number;rz:number;variant:number};
export type Passage={a:string;b:string;path:Point[]};
export type District={version:1;rooms:Chamber[];paths:Passage[]};
type Branch={id:string;links:string[];extra?:string[]};
const cache=new Map<string,District>();

// Coordinates belong to one region. Lifts between regions are not walkable tunnels.
export function district(seed:number,cycle:number,root:string,branches:Branch[]):District {
  const key=JSON.stringify([seed,cycle,root,branches]);
  const cached=cache.get(key);
  if(cached)return cached;
  let state=(seed^Math.imul(cycle,0x45d9f3b))>>>0;
  const draw=(n:number)=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor(state*n/4294967296);
  };
  const nodes=new Map(branches.map(r=>[r.id,r]));
  const layers:string[][]=[[root]];
  const seen=new Set([root]);
  for(const row of layers){
    const next:string[]=[];
    for(const id of row){
      for(const link of nodes.get(id)!.links){
        if(!nodes.has(link)||seen.has(link))continue;
        seen.add(link);
        next.push(link);
      }
    }
    if(next.length)layers.push(next);
  }
  if(seen.size!==branches.length)throw Error("探险区域缺少入口："+root);
  const rows=Math.max(...layers.map(r=>r.length));
  const rooms=layers.flatMap((row,i)=>row.map((id,j)=>({
    id,x:13+i*24+draw(5),z:11+9*(rows-row.length)+j*18+draw(4),
    rx:6+draw(3),rz:4+draw(2),variant:draw(6)
  })));
  const width=layers.length*24+9,height=rows*18+9;
  const byId=new Map(rooms.map(r=>[r.id,r]));
  const paths:Passage[]=[];
  for(const {id,links,extra=[]} of branches)for(const link of [...links,...extra]){
    if(!byId.has(link)||paths.some(p=>p.a===link&&p.b===id||p.a===id&&p.b===link))continue;
    paths.push(connect(rooms,width,height,id,link));
  }
  const result:District={version:1,rooms,paths};
  if(cache.size>=24)cache.delete(cache.keys().next().value!);
  cache.set(key,result);
  return result;
}

// Every edge owns its path. Geometric crossings never create new choices.
function connect(rooms:Chamber[],width:number,height:number,a:string,b:string):Passage{
  const blocked=new Set<number>();
  for(const r of rooms){
    if(r.id===a||r.id===b)continue;
    for(let z=r.z-r.rz-1;z<=r.z+r.rz+1;z++)
      for(let x=r.x-r.rx-1;x<=r.x+r.rx+1;x++)blocked.add(z*width+x);
  }
  const cell=(id:string)=>{
    const r=rooms.find(r=>r.id===id)!;
    return {x:r.x,y:r.z};
  };
  const path=findPath({width,height,blocked},cell(a),cell(b));
  if(!path)throw Error("通道不可达："+a+" → "+b);
  return {a,b,path:path.filter((p,i)=>{
    const prev=path[i-1],next=path[i+1];
    return !prev||!next||(prev.x!==next.x&&prev.y!==next.y);
  }).map(({x,y})=>({x,z:y}))};
}

export function traverse(map:District,a:string,b:string){
  const edge=map.paths.find(p=>(p.a===a&&p.b===b)||(p.a===b&&p.b===a));
  if(!edge)return;
  return edge.a===a?edge.path:edge.path.slice().reverse();
}

export function reveal(map:District,known:Set<string>){
  return {version:map.version,rooms:map.rooms.filter(r=>known.has(r.id)),
    paths:map.paths.filter(p=>known.has(p.a)&&known.has(p.b))};
}

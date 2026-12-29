export type Point = {x:number;z:number};
export function shoreVein(k:number){
  const side=k<2?-1:1;
  return {x:side*4.06,z:[1.34,4.52,1.78,4.22][k]!,stand:side*2.94,yaw:side*Math.PI/2};
}
export type GalleryRecord={
  layout:ReturnType<typeof copperLayout>;track:Track;
  before:number[][];after:number[][];
};
// Room fifths remain authoritative, including fractional daily growth.
export function oreNodes(room:{fifths:number;nodes?:number[]},first=0){
  const left=Math.floor(room.fifths/5);
  const nodes=room.nodes?.slice()??[0,0,0,0];
  let delta=left-nodes.reduce((a,b)=>a+b,0);
  while(delta>0){
    const idx=nodes.indexOf(Math.min(...nodes));
    nodes[idx]=nodes[idx]!+1;
    delta--;
  }
  for(let j=0;j<4&&delta<0;j++){
    const k=(first+j)%4,take=Math.min(nodes[k]!,-delta);
    nodes[k]=nodes[k]!-take;
    delta+=take;
  }
  return nodes;
}
export type Track = {from:Point;to:Point;start:number;end:number;work:boolean;via?:Point[];facing?:number;
  landing?:import("../../src/core/expedition-map.ts").Field;
  rush?:string;lift?:string;station?:Point;
};
export function copperLayout(seed:number,cycle:number){
  const variant=(Math.imul(seed,31)+cycle)>>>0;
  return {span:20+(variant>>>1)%5, seam:4+(variant>>>2)%3};
}
export function trackAt(track:Track,now:number):Point&{walking:boolean;yaw:number;operating?:boolean}{
  const {from,to,start,end,work}=track;
  const fraction=Math.max(0,Math.min(1,(now-start)/Math.max(1,end-start)));
  if(track.station){
    const back=fraction>.8;
    const phase=back?(1-fraction)*5:fraction*5;
    const pos=trackAt({from,to:track.station,start:0,end:1,via:track.via,work:false,facing:track.facing},Math.min(1,phase));
    return {...pos,yaw:pos.yaw+(back?Math.PI:0),operating:fraction>=.2&&fraction<=.8};
  }
  const points=track.via?[from,...track.via,to]:[from,{x:from.x,z:5},{x:to.x,z:5},to];
  if(!track.via&&from.x===to.x)points.splice(1,2);
  const length=points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-points[i]!.x,p.z-points[i]!.z),0);
  let left=length*(work?fraction*4:fraction);
  for(let i=1;i<points.length;i++){
    const a=points[i-1]!,b=points[i]!,dx=b.x-a.x,dz=b.z-a.z;
    const d=Math.hypot(dx,dz);
    if(left<d)return {x:a.x+dx*left/d,z:a.z+dz*left/d,yaw:Math.atan2(dx,dz),walking:true};
    left-=d;
  }
  return {...to,yaw:track.facing??(to.z<5?2.04:0),walking:false};
}

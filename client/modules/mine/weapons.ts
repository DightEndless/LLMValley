import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder} from "../../engine/voxel-builder.ts";
import type {MineWeapon} from "../../../src/types.ts";
import {minePose,pulseTrail} from "./motion.ts";

export function weaponMesh(kind:MineWeapon){
  const v=new VoxelBuilder(), box=v.box.bind(v);
  const gold=0xffb64b,steel=0x526784;
  if(kind==="战锤"){
    box(0,0,3,.95,.95,17,0x863d27);
    box(0,0,10,4.5,7,4.4,steel);
    for(const y of [-3.4,3.4])box(0,y,10,5,1.2,5,0xbfd1d8);
    box(0,0,10,4.8,2,4.8,gold);
  }else if(kind==="长枪"){
    box(0,0,2,.86,.86,28,0x9e5232);
    box(0,0,15,1.2,1.3,3,gold);
    box(0,-1.45,14,.7,3,1.4,0xef4840);
    for(let i=0;i<5;i++)box(0,0,17+i,.78,3-i*.55,1.1,0xc8faff);
  }else{
    const n=kind==="双刃"?8:14;
    box(0,0,0,1,1,5,steel);
    box(0,0,2,1.1,5,1.1,gold);
    box(0,0,2+n/2,.79,1.8,n-1,n===8?0x77ecef:0xcbdcff);
    box(0,-.88,2+n/2,.82,.45,n-1,0xffffff);
    box(0,0,2+n,.7,.85,1.5,0xffffff);
  }
  const mesh=v.toMesh({castShadow:true,receiveShadow:true});
  mesh.name="mine:blade";
  mesh.visible=false;
  return mesh;
}

export function weaponTrail(kind:MineWeapon){
  if(kind==="长剑")return pulseTrail("human");
  const v=new VoxelBuilder();
  for(let i=-7;i<=7;i++){
    const t=i/7;
    if(kind==="双刃"){
      for(const d of [-1,1])v.box(t*.6,d*t*.6,0,.16,.13,.13,d>0?0x88fffa:0xe1fbff);
    }else if(kind==="长枪"){
      v.box(t*.92,0,0,.16,.095,.12,0xcdffff);
      for(const d of [-1,1])v.box(t*.7,d*(1-t)*.11,0,.12,.05,.08,0x68cfff);
    }else{
      const a=i*Math.PI*2/15;
      v.box(Math.cos(a),0,Math.sin(a),.26,.09,.25,i%2?0xec9641:0xffdb88);
    }
  }
  return v.toMesh({emissive:0x444444});
}

type Swing=ReturnType<typeof minePose>;
export function swing(kind:MineWeapon,q:Swing,p:number):Swing{
  if(!q.battle||!q.pose||kind==="长剑")return q;
  const pose={...q.pose};
  const {wind:w,strike:s}=q;
  if(kind==="战锤"){
    pose.crouch+=.39*s+.15*w;
    pose.lean+=.46*s-.22*w;
    pose.arm=-.68-1.85*w+.43*s;
    pose.pitch=-.6-.67*w+1.02*s;
    return {...q,pose,surge:q.surge*.55};
  }
  if(kind==="长枪"){
    pose.twist+=.58*w-.32*s;
    pose.arm=-.95-.58*s;
    pose.elbow=-.85*(1-s);
    pose.pitch=-.15-.28*s;
    return {...q,pose,surge:q.surge*.74-.32*w};
  }
  const second=Math.max(0,1-Math.abs(p-(p<.6?.43:.85))/.056)*(p<.6||q.finish?1:0);
  pose.twist+=second*.85;
  pose.arm+=second*.45;
  return {...q,pose,strike:Math.max(second,s),surge:q.surge*.8+.42*second};
}

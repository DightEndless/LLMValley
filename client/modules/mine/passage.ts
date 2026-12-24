import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";
import type {ApiMineCombatReport} from "./scene.ts";

export function buildPassage(group:T.Group,{site,drained,lowered}:NonNullable<ApiMineCombatReport["passage"]>,v=new VoxelBuilder()){
  const b=v.box.bind(v),r=seededRand(82);
  const river=site==="blue"||site==="wheel"||site==="pump";
  const wet=river||site==="pool", dry=site==="pump"&&drained;
  const timber=0x965038,brass=0xe1a557,iron=0x343142;
  const rocks=river?[0x325478,0x344768,0x497991]:[0x494254,0x69595f,0x544959];
  const ticks:((t:number)=>void)[]=[];
  group.add(new T.HemisphereLight(0xc0daff,0x8f99bf,1.1));
  function light(x:number,y:number,z:number,color:number,intensity:number){
    const l=new T.PointLight(color,intensity,6);
    l.position.set(x,y,z);group.add(l);return l;
  }
  function lantern(x:number,z:number){
    b(x,.86,z,.17,1.8,.17,timber);
    for(const y of [1.65,2.16])b(x,y,z,.54,.1,.53,iron);
    b(x,1.9,z,.4,.46,.4,0xffdf8c);
    const l=light(x,1.92,z+.37,0xff9439,13);
    ticks.push(t=>{l.intensity=13+Math.sin(t*6)});
  }
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=i*.5+.25,z=j*.5+.25;
    const bank=wet&&((j>=2&&j<7)||(river&&j>14))&&i>1&&i<26;
    const h=bank?-1.2:j<2||i<2||i>25?(.7+r()*2.4)*(j<5?1:.48):0;
    b(x,h/2-1,z,.501,h+2,.501,rocks[Math.floor(r()*3)]!);
    if(h>0&&r()<.52)b(x,h+.04,z,.5,.09,.5,river?0x9de3ef:0x517664);
    if(site==="fork"&&z<5&&Math.abs(x-7)<1.4)continue;
    if(!bank&&Math.abs(z-5)>1.8&&r()<.14){
      for(let k=0;k<3;k++)b(x+r()*.3,h+.09,z,.12,r()*.47,.13,river?0x84e6f4:0x619871);
    }
  }
  if(wet){
    light(7,1,2.6,0x43d4ff,18);
    if(!dry){
      const glints=new VoxelBuilder();
      for(const z of river?[2.25,8.75]:[2.25]){
        b(7,-.8,z,12,.81,2.5,river?0x136790:0x187d81);
        for(let k=0;k<72;k++)glints.box(1.4+r()*11.2,-.38,z+r()*2.3-1.15,.1+r()*.36,.035,.066,k%4?0x399cb8:0x91fafa);
      }
      const surface=glints.toMesh();group.add(surface);
      ticks.push(t=>{surface.position.x=.18*Math.sin(t*2)});
    }
  }
  lantern(2,3.8);
  if(site==="wheel"){
    const wheel=new VoxelBuilder();
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,x=Math.cos(a),y=Math.sin(a);
      for(const z of [-.32,.32])wheel.box(x*1.8,y*1.8,z,.38,.38,.18,timber);
      if(i%4===0){
        wheel.box(x*1.94,y*1.94,0,.46,.46,.97,brass);
        for(let j=0;j<9;j++)wheel.box(x*j*.2,y*j*.2,0,.26,.26,.23,0xbb7946);
      }
    }
    wheel.box(0,0,0,.61,.61,1.28,iron);
    wheel.box(0,0,.7,.34,.34,.13,brass);
    for(const z of [1.4,2.92]){
      b(4.65,.24,z,.32,3,.24,timber);
      b(4.65,1.73,z,.52,.52,.28,iron);
      b(4.65,1.73,z+.16,.26,.26,.08,brass);
    }
    const rotor=wheel.toMesh();rotor.position.set(4.65,1.73,2.16);group.add(rotor);
    ticks.push(t=>{if(lowered)rotor.rotation.z=-t*.51});
    for(const x of [8,10.6]){
      b(x,1.3,3.6,.28,2.6,.28,timber);
      for(const y of [2,2.22])b(x,y,3.6,.32,.12,.32,brass);
      if(lowered)for(let i=0;i<28;i++)b(x,2.32-i*.08,3.55-i*.09,.082,.13,.12,0xe1bc81);
    }
    for(let i=0;i<8;i++)b(9.3,lowered?.02:.18+i*.33,lowered?3.45-i*.34:3.38,2.52,lowered?.15:.31,lowered?.32:.16,i%2?timber:0xc48048);
  }else if(site==="pump"){
    for(const x of [3.4,4.8,6.2]){
      b(x,1,2,.68,3.5,.68,0x468689);
      for(const y of [.3,1.92,2.5])b(x,y,2,.8,.15,.8,brass);
    }
    b(4.8,2.79,2,3.45,.39,.46,iron);
    b(6.75,2.84,2,1.5,.2,.23,timber);
    for(let i=0;i<4;i++)b(7+i*.12,2.84,2,.12,.28,.3,i%2?0xce4144:0xfdb677);
    b(11,.36,2.6,.4,3,.32,0xffdda2);
    for(let i=0;i<11;i++)b(11,.05+i*.16,2.78,i%2?.2:.34,.06,.05,iron);
    if(dry)for(let i=0;i<6;i++)b(9,-.12-i*.18,3.3-i*.37,1.8,.28,.38,0x808998);
  }else if(site==="blue"||site==="station"){
    const x=4.7;
    for(const dx of [-1.8,1.8])b(x+dx,1.45,3.53,.25,3,.25,timber);
    for(let i=0;i<6;i++)b(x,3.4-i*.14,1.66+i*.44,4.6,.19,.46,i%2?0x337c74:0x439587);
    if(river){
      b(x,.53,3.3,2.84,.22,.91,timber);
      for(const dx of [-1,1])b(x+dx,.26,3.3,.23,.52,.55,iron);
      b(9,1,3.6,.21,2,.21,timber);
      b(9,2,3.6,2.3,.86,.18,0x284455);
      for(let i=0;i<3;i++)b(8.32+i*.67,2,3.71,.32,.28,.07,0xffdd95);
    }else{
      b(x,1.46,2.1,3.6,2.97,.34,0x1b1b29);
      for(let i=0;i<9;i++)b(x-1.56+i*.39,1.34,3,.12,2.7,.16,0x777182);
      b(x,1.36,3,3.68,.18,.19,brass);
      b(9,1,2.8,3.2,2,.84,timber);
      b(9,2,2.8,3.4,.13,1,brass);
      for(const dx of [-.31,.31])b(9+dx,2.1,2.8,.56,.09,.72,0xffe3ab);
    }
    lantern(11,3.7);
  }else if(site==="fork"){
    // The haul line continues across the room; the copper spur enters the rear wall.
    for(let i=0;i<22;i++)b(1.75+i*.5,.026,5.1,.23,.06,1.52,0x694338);
    for(const z of [4.6,5.6])b(7,.079,z,11.2,.07,.12,0x898594);
    for(let i=0;i<6;i++)b(7,.027,1.55+i*.5,1.52,.06,.24,0x754535);
    for(const x of [6.5,7.5])b(x,.08,2.91,.12,.075,3.28,0x99929a);
    b(7,1.35,1.13,3.5,2.9,.32,0x120f1b);
    for(const d of [-1,1]){
      const x=7+d*1.34;
      b(x,1.3,1.5,.32,2.6,.48,timber);
      for(const y of [.22,2.28])b(x,y,1.5,.4,.34,.55,iron);
      for(let j=0;j<5;j++){
        const h=3.15-r()*1.24;
        b(7+d*(1.94+j*.68),h/2,1.24,.72,h,.86,rocks[j%3]!);
      }
      for(let j=0;j<7;j++){
        const h=.3+r()*.86;
        b(7+d*(2+j*.31),h/2,1.98+r()*.48,.26,h,.32,j%2?0xe38b53:0x9d553c);
      }
    }
    b(7,2.68,1.52,3.6,.38,.57,0x82402c);
    b(7,2.98,1.38,4.1,.26,.84,0x594856);
    for(const x of [5.67,8.33])b(x,2.68,1.83,.15,.15,.08,brass);
    lantern(5.1,2.62);
    light(9.6,1.5,2.85,0xff9145,6);
    for(const [x,z] of [[3,8],[4,8.4],[3.4,7.8]] as const){
      b(x,.39,z,.86,.78,.86,0x78432d);
      for(const y of [.12,.68])b(x,y,z,.91,.1,.91,0xac7648);
    }
    for(let i=0;i<18;i++)b(9+r()*3,.12,7.7+r()*1.8,.36,.24+r()*.4,.38,rocks[i%3]!);
  }else if(site==="cart"){
    for(let i=0;i<25;i++){
      const z=9.7-i*.35;
      const x=7;
        b(x,.04,z,1.9,.08,.23,timber);
        for(const d of [-.65,.65])b(x+d,.105,z,.16,.08,.42,0xadb5c2);
      }
    {
      b(7,.6,2.5,2,1.2,1.59,0x786575);
      for(const x of [6.4,7.6])b(x,1.35,2.5,.46,.46,1.85,iron);
      b(7,1.22,2.5,.69,.05,1.4,0x55bbd9);
    }
    lantern(12,3.6);
  }else if(site==="moss"){
    for(let i=0;i<270;i++){
      const x=1+r()*12,z=5+Math.sin(x*.71)*2+r()*1.7;
      b(x,.055,z,.18,.11,.2,i%4?0x278675:0x84ffbc);
    }
    for(let i=0;i<14;i++){
      const x=2+i*.74,z=5+Math.sin(x*.71)*2+(i%2?.5:1.15);
      b(x,.13,z,.41,.05,.23,0xdcffbb);
    }
    for(const x of [3,7,11]){
      const l=light(x,.72,5.8+Math.sin(x*.71)*2,0x41ffb7,5);
      ticks.push(t=>{l.intensity=5+2*Math.sin(t*2+x)});
    }
  }else if(site==="pool"){
    const drop=new T.Mesh(new T.BoxGeometry(.14,.24,.14),new T.MeshBasicMaterial({color:0xa9ffff}));
    group.add(drop);ticks.push(t=>drop.position.set(7,3.4-3.8*(t%1)**2,2.35));
  }else if(site==="post"){
    for(const x of [3,5,8,11]){
      b(x,1.73,2,.44,3.47,.49,timber);
      for(const y of [.4,2.98])b(x,y,2,.52,.19,.56,iron);
      b(x,1.51,2.28,.37,.15,.06,brass);
    }
    b(7,3.46,2,11,.39,.6,0xc48252);
    lantern(10,3.6);
  }else if(site==="bend"){
    for(let i=0;i<14;i++)b(3+i*.67,.1*i,2+.55*Math.cos(i*.45),.68,.2*i+.12,1.46,0x88808b);
    b(3,1.45,3,1,2.9,.41,0x514963);
    for(let i=0;i<11;i++)b(3,.25+i*.21,3.22,i%3?.31:.72,.045,.04,0xffebbe);
    lantern(11,3.58);
  }else{
    for(const x of [4,7,10]){
      const h=1.6+r()*2;
      b(x,h/2,2,2.45,h,1.48,0x665c74);
      b(x,h*.62,2.76,1,h*.35,.05,0x171e31);
      light(x,1,3.4,0x85ceff,7);
    }
  }
  group.add(v.toMesh({castShadow:true,receiveShadow:true}));
  return (t:number)=>{for(const tick of ticks)tick(t)};
}

import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";
import type {ApiMineCombatReport} from "./scene.ts";

export function buildLake(group:T.Group,{site,ore,cleared}:NonNullable<ApiMineCombatReport["lake"]>,v=new VoxelBuilder()){
  const b=v.box.bind(v),r=seededRand(135);
  const ice=0xb6f2ff,wood=0xa86643,stone=0x38476b;
  const ticks:((t:number)=>void)[]=[];
  group.add(new T.HemisphereLight(0xc4eeff,0x959eda,1.25));
  function glow(x:number,y:number,z:number,color:number,power:number){
    const l=new T.PointLight(color,power,7);
    l.position.set(x,y,z);group.add(l);
  }
  const mirror=site==="mirror",falls=site==="falls"||site==="crab";
  const dock=site==="ledge"||site==="quay";
  const stream=new VoxelBuilder();
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=i*.5+.25,z=j*.5+.25;
    const wall=i<2||i>25||j<2;
    const wet=!wall&&(z>(mirror?6.25:7.25)||(z<3.25&&ore===undefined));
    const h=wall?(.4+r()*2.9)*(j<6?1:.42):wet?-.32:0;
    b(x,h/2-1,z,.501,2+h,.501,wet?0x103963:r()<.5?stone:0x364263);
    if(wet){
      if(r()<.54)stream.box(x,h+.024,z,.13+r()*.33,.018,.046,r()<.7?0x3989ab:0x99ebf5);
    }else if(wall){
      if(r()<.64)b(x,h+.04,z,.51,.1,.51,0x81c3df);
      if(r()<.32)b(x,h+.23,z,.14,.42,.16,ice);
    }else if(dock)b(x,.005,z,.47,.05,.49,i%2?wood:0x864a39);
  }
  const water=stream.toMesh();group.add(water);
  ticks.push(t=>{water.position.x=.16*Math.sin(t*2)});
  glow(4,1.5,3,0x49dfff,11);glow(10,1.7,3,cleared?0x64ffc1:0xa890ff,12);
  function spire(x:number,z:number,h:number,c:number){
    b(x,h*.4,z,.4,h*.8,.39,c);
    b(x,h*.88,z,.26,h*.16,.26,ice);
    b(x,h,z,.12,h*.13,.12,0xf8ffff);
  }
  if(mirror){
    // A submerged silhouette, with the crown pointing towards the near shore.
    for(let i=0;i<13;i++){
      const x=7+.19*Math.sin(i*.6),z=6.45+i*.2;
      b(x,-.27,z,.65-i*.035,.05,.26,0x86b0cc);
      if(i===3||i===6||i===9)for(const s of [-1,1]){
        for(let j=0;j<14-i;j++)b(x+s*j*.27,-.26,z+j*.077,.32,.06,.14,0x85afcc);
        for(let k=0;k<37;k++)b(x+s*((14-i)*.27+r()*2-1),-.23,z+(14-i)*.077+r()*.74-.36,.28,.06,.17,k%3?0x327b97:0x56cec9);
      }
    }
    glow(7,1,8,0x4cffff,5);
    const leaf=new VoxelBuilder();leaf.box(0,0,0,.23,.077,.14,0xffce67);
    const m=leaf.toMesh();group.add(m);
    ticks.push(t=>m.position.set(7+Math.sin(t),-.2+t%3,8));
  }else if(falls){
    const foam=new VoxelBuilder();
    for(let i=0;i<42;i++){
      const x=1.36+i*.275;
      if(Math.abs(x-7)<(site==="crab"?2.4:1))continue;
      const h=2.7+r()*1.28;
      b(x,h/2-.32,1.53,.28,h,.35,cleared?0x36aba0:i%3?0x327fbb:0x70bed6);
      for(let j=0;j<3;j++)foam.box(x,.22+j*.79+r()*.68,1.73,.04+r()*.08,.14+r()*.67,.07,ice);
      b(x,-.23,1.9,.32,.23,r()+.28,0xabf5ff);
    }
    const veil=foam.toMesh();group.add(veil);
    ticks.push(t=>{veil.position.y=-(t*2.2%.59)});
    for(const s of [-1,1])for(let i=0;i<7;i++)spire(7+s*(4+r()*1.4),6+r(),.35+r(),0x549ecf);
    if(site==="crab")for(let i=0;i<44;i++){
      const a=i*Math.PI/22;
      b(7+Math.cos(a)*3.55,.02,5.12+Math.sin(a)*1.65,.28,.04,.15,cleared?0x74ecba:0x8cd2fc);
    }
  }else if(ore!==undefined){
    for(let i=0;i<22;i++)b(1.8+i*.5,.27,1.65,.52,.56+r()*.92,1.25,0x46869d);
    for(let i=0;i<ore*42;i++)spire(7+(r()-.5)*9,1.6+r()*.8,.7+r()*(site==="ice"?1.06:2.42),site==="ice"?0x899dab:0x655adc);
    for(let i=0;i<18;i++)b(2+i*.55,.03,6.9+.15*Math.sin(i),.51,.07,.42,ice);
  }else if(dock||site==="raft"){
    const raft=site==="raft";
    for(let i=0;i<(raft?10:21);i++)b(raft?5+i*.42:2+i*.49,0,2.27,.44,.21,2.45,wood);
    for(const x of raft?[5.6,8.2]:[2.3,6.8,11.6]){
      b(x,.4,3.38,.24,1.55,.25,wood);
      for(const y of [.81,.94])b(x,y,3.38,.28,.09,.28,0xe4bd82);
      if(site==="ledge")for(let i=0;i<7;i++)b(x+i*.3,-.14,7.48,.14,r()*.44,.15,ice);
    }
    if(site==="quay")b(10,.48,2,1.48,.95,1.2,ice);
    if(raft)for(let i=0;i<8;i++)spire(5+r()*3,2,.3+r()*.3,0x80e0c9);
  }else if(site==="silk"){
    for(let i=0;i<12;i++)for(let j=0;j<31;j++){
      const a=i*Math.PI/6;
      b(7+Math.cos(a)*j*.15,1.92+Math.sin(a)*j*.063,2,.16,.067,.05,ice);
      if(j%10===0)for(let k=0;k<20;k++){
        const p=a+k*Math.PI/120;
        b(7+Math.cos(p)*j*.15,1.92+Math.sin(p)*j*.063,2,.14,.06,.05,ice);
      }
    }
  }else if(site==="bell"){
    for(let i=0;i<12;i++){
      const x=2+i*.9,h=1+r()*2.6;
      b(x,3.9-h/2,1.21,.64,h,.66,0x7785aa);
      b(x,3.9-h,1.21,.31,.5,.3,ice);
    }
  }else if(site==="moth"){
    for(const x of [3,7,11]){
      b(x,1,2,.22,2.7,.2,wood);
      b(x,2.4,2,.57,.66,.59,0xffdd81);
      b(x,2.8,2,.78,.16,.7,stone);
      glow(x,2.36,2.43,0xff9d47,10);
      const wings=new VoxelBuilder();
      for(let i=0;i<10;i++)for(const s of [-1,1])wings.box(Math.sin(i*5)*1.27+s*.09,Math.cos(i*2)*.86,i*.11,.14,.16,.06,ice);
      const m=wings.toMesh();group.add(m);
      ticks.push(t=>m.position.set(x+.38*Math.sin(t+x),2+.19*Math.sin(t*4+x),2.4));
    }
  }else if(site==="shoal"){
    for(let i=0;i<9;i++)b(7,-.22+i*.18,3.32-i*.27,4-i*.25,.24,.35,0x8194ab);
  }else for(let i=0;i<65;i++){
    const x=1.5+r()*11,z=1.2+r()*1.9;
    if(site==="reed"){
      const h=.53+r()*1.76;
      b(x,h/2-.3,z,.06,h,.06,0x69a495);
      b(x,h-.24,z,.14,.43,.14,i%3?ice:0xe5be91);
    }else{
      b(x,-.24,z,.44,.16,.38,0xb29288);
      b(x,-.09,z,.25,.21,.22,0xffe5c8);
      b(x,.06,z,.13,.13,.14,0xfff9de);
    }
  }
  group.add(v.toMesh({castShadow:true,receiveShadow:true}));
  return (t:number)=>{for(const tick of ticks)tick(t)};
}

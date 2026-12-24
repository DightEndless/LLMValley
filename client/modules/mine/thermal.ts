import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";
import type {ApiMineCombatReport} from "./scene.ts";

export function buildThermal(group:T.Group,{site,rush,ore,cleared}:NonNullable<ApiMineCombatReport["thermal"]>,v=new VoxelBuilder()){
  const b=v.box.bind(v),r=seededRand(91);
  const pale=0xffe7b3,wood=0x985332,iron=0x403645;
  const bath=site==="bath",hot=site==="steam",high=site==="tide"&&rush;
  const ticks:((t:number)=>void)[]=[];
  group.add(new T.HemisphereLight(0xe1eeff,0x957997,1.15));
  function glow(x:number,y:number,z:number,color:number,power:number){
    const l=new T.PointLight(color,power,6);
    l.position.set(x,y,z);group.add(l);return l;
  }
  const ripples=new VoxelBuilder();
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=i*.5+.25,z=j*.5+.25;
    const wall=i<2||i>25||j<2;
    const pool=!wall&&(j>=15||(bath&&j<8&&Math.abs(x-7)<3.5)||(site==="tide"&&j<7));
    const h=wall?(.6+r()*2.5)*(j<6?1:.47):pool?(high?-.04:bath?-.17:-.65):0;
    const rock=site==="pearl"&&!wall?0xc49277:r()<.5?0x4e4050:0x393347;
    b(x,h/2-1,z,.501,h+2,.501,pool?(bath?0x289990:0x155566):rock);
    if(pool&&r()<.5)ripples.box(x,h+.035,z,.15+r()*.32,.04,.06,r()<.5?0x80ebdd:0x419899);
    if(wall&&r()<.48){
      b(x,h+.04,z,.51,.1,.51,0x995542);
      b(x,h+.21,z,.13,.29,.14,0xffb356);
    }
  }
  const water=ripples.toMesh();group.add(water);
  ticks.push(t=>{water.position.x=.16*Math.sin(t*2)});
  glow(7,1,8,0x46e8da,10);
  for(const x of [3,11])glow(x,1.5,3,cleared?0x73ffc0:0xff852e,14);
  function mist(x:number,y:number,z:number,height:number,dark=false){
    const p=new VoxelBuilder();
    for(let i=0;i<13;i++)p.box(r()-.5,r()*.48,r()-.5,.19,.22,.19,dark?0x322c43:0xefeee3);
    const cloud=p.toMesh();group.add(cloud);
    const materials=Array.isArray(cloud.material)?cloud.material:[cloud.material];
    for(const m of materials){m.transparent=true;m.depthWrite=false}
    ticks.push(t=>{
      const u=(t*.67+x*.37)%1;
      cloud.position.set(x+.25*Math.sin(t+x),y+u*height,z);
      cloud.scale.setScalar(.4+u);
      for(const m of materials)m.opacity=.58*Math.sin(Math.PI*u);
    });
  }
  function tubes(x:number,z:number,n:number){
    for(let i=0;i<n;i++){
      const cx=x+r()*1.6-.8,cz=z+r(),h=.4+r()*(site==="flute"?2.6:.92);
      b(cx,h/2,cz,.14,h,.15,pale);
      b(cx,h,cz,.23,.14,.22,0xff5133);
      b(cx,h+.16,cz,.1,.19,.11,0xff9659);
    }
  }
  function bench(x:number,z:number){
    for(const s of [-1,1])b(x+s,.35,z,.22,.7,.74,wood);
    for(let i=0;i<3;i++)b(x,.72,z+i*.31-.31,2.65,.13,.28,0xbf774e);
  }
  if(bath){
    for(let i=0;i<42;i++){
      const a=i*Math.PI/21;
      b(7+3.73*Math.cos(a),.14,2.48+1.69*Math.sin(a),.62,.35+r()*.22,.52,0x89736b);
    }
    for(let i=0;i<7;i++)mist(4+i,.06,2.58,1.65);
    glow(7,.8,2.6,0x55fbd6,7);
    bench(11.32,3.85);
    b(11.5,.87,3.88,.56,.18,.57,0xffefda);
    b(11.5,1.03,3.88,.45,.16,.39,0x9be4cf);
    for(let i=0;i<8;i++)b(2+i*.18,1.8,2,.16,3+r(),.17,0x74854a);
    b(3.5,1.12,2.55,2,.21,.21,0xd2b56d);
    for(let i=0;i<6;i++)b(4.46+i*.08,1-i*.17,2.55,.13,.2,.2,0x83fff3);
  }else if(site==="vent"||site==="tide"){
    for(const x of [3,11]){
      b(x,1.45,2.5,.52,3.55,.56,iron);
      for(const y of [.42,1,2.8])b(x,y,2.5,.58,.14,.62,0xe99f51);
      b(x,2.29,2.85,.37,.59,.29,high?0xff4433:pale);
    }
    b(7,3.21,2.5,9,.43,.68,wood);
    if(site==="vent"){
      bench(7,2.6);
      for(let i=0;i<8;i++)b(7,3.84-i*.11,1.48+i*.34,9.4,.16,.36,0x35887b);
    }else for(let i=0;i<15;i++)b(3.5+i*.5,high?.95:2.77,2.47,.4,high?2.2:.65,.28,0x548487);
  }else if(hot||site==="chimney"||site==="gold"){
    for(let i=0;i<15;i++){
      const x=2.1+i*.69,h=.37+r()*(site==="chimney"?2.4:.86);
      b(x,h/2,1.85,.71,h,1.04,iron);
      b(x,h,1.85,.63,.09,.84,0xa55730);
      if(i%2===0&&site!=="gold")mist(x,h,1.87,rush?3.55:hot?.64:1.55,!hot);
    }
    for(let i=0;i<(ore??0)*48;i++){
      const x=2.6+r()*8.8,h=.25+r()*1.35,z=2.3+r()*.44;
      b(x,h/2,z,.32,h,.31,0xe38b26);b(x,h,z,.26,.18,.25,0xffdc66);
    }
    if(!hot)glow(7,1,3,0xffad24,10);
    if(site==="gold"){tubes(2,6,14);tubes(12,6,14)}
  }else if(site==="arch"){
    for(let k=0;k<3;k++)for(let i=0;i<=36;i++){
      const a=i*Math.PI/36;
      b(7+(4.9-k*.76)*Math.cos(a),(4.1-k*.54)*Math.sin(a),1.6+k*.84,.52,.45,.41,i%4?pale:0xd1ad8b);
    }
    tubes(2,6,12);tubes(12,6,12);
  }else if(site==="eel"){
    for(let i=0;i<12;i++){
      const x=i<6?1.6+i*.54:12.4-(i-6)*.54;
      const length=6+Math.floor(r()*9);
      for(let j=0;j<length;j++){
        const cx=x+.37*Math.sin(j*.56+i);
        b(cx,3.48-j*.23,1.3,.36-j*.02,.28,.3,j<9?0x513344:0x926045);
        if(j===10)b(cx+.19,1.18,1.42,.36,.17,.16,0x86d669);
      }
    }
    for(let i=0;i<50;i++){
      const a=i*Math.PI/25;
      b(7+4.1*Math.cos(a),.02,5+1.86*Math.sin(a),.31,.045,.16,cleared?0x65efac:0xff9948);
    }
    for(const x of [2,3,11,12])mist(x,.15,2.7,2.24);
    const l=glow(7,1.2,2.4,cleared?0x77ff94:0xff5c17,16);
    ticks.push(t=>{l.intensity=16+6*Math.sin(t*3)});
  }else if(site==="ridge"||site==="shelf"){
    for(let i=0;i<18;i++){
      const h=site==="ridge"?.6+2*Math.abs(Math.sin(i*.31)):.25+i*.16;
      b(2.75+i*.5,h/2,2,.52,h,1.76,iron);
      b(2.75+i*.5,h,2,.52,.13,1.78,site==="ridge"?wood:pale);
    }
  }else if(site==="reef"||site==="flute"){
    for(let i=0;i<6;i++)tubes(2+i*2,1.6,17);
  }else if(site==="drift"){
    for(let i=0;i<19;i++)b(3+i*.42,.73+.54*Math.sin(i*.36),2,.47,1,.79,i%4?wood:iron);
    tubes(10,2,15);
  }else if(site==="pearl"){
    for(let i=0;i<65;i++){
      const a=i*Math.PI/64;
      b(7+4*Math.cos(a),.12,3.63-1.94*Math.sin(a),.26,.19+r()*.26,.32,pale);
    }
  }else if(site==="snail"){
    for(let i=0;i<32;i++)b(2+i*.31,.04,2.33+.63*Math.sin(i*.46),.34,.08,.29,0xffb350);
    b(12,.41,2.88,.8,.82,.69,0xce6739);
  }else{
    const swarm=new VoxelBuilder();
    for(let i=0;i<38;i++){
      const x=2+r()*10,z=7.85+r()*1.75;
      swarm.box(x,-.49,z,.31,.13,.16,0xff9987);
      swarm.box(x+.17,-.38,z,.11,.15,.13,pale);
    }
    const shrimp=swarm.toMesh();group.add(shrimp);
    ticks.push(t=>{shrimp.position.x=.47*Math.sin(t*1.8)});
  }
  group.add(v.toMesh({castShadow:true,receiveShadow:true}));
  return (t:number)=>{for(const tick of ticks)tick(t)};
}

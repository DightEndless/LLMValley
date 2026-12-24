import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";
import type {ApiMineCombatReport} from "./scene.ts";
import {vein} from "./diorama.ts";

export function buildShallow(group:T.Group,room:NonNullable<ApiMineCombatReport["shallowScene"]>,v=new VoxelBuilder()){
  const b=v.box.bind(v),rand=seededRand(125);
  const hall=room.kind==="nest",wood=0x935338,iron=0x343142;
  const colors=hall?[0x494269,0x52537a,0x383953,0x514968]:[0x685659,0x514956,0x595060,0x484152];
  group.add(new T.HemisphereLight(0xcfe5ff,0x899cd2,1.15));
  function lamp(x:number,y:number,z:number,color:number,power:number){
    const l=new T.PointLight(color,power,7);
    l.position.set(x,y,z);group.add(l);return l;
  }
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=i*.5+.25,z=j*.5+.25;
    const edge=Math.min(i,27-i,j);
    const h=edge<2?(.7+rand()*1.8)*(j<5?1.25:.55):0;
    b(x,h/2-1,z,.501,h+2,.501,colors[Math.floor(rand()*4)]!);
    if(edge<3&&rand()<.35){
      b(x,h+.04,z,.48,.09,.48,hall?0x9177ae:0x517264);
      b(x,h+.16,z,.13,.2,.12,hall?0xeac6ff:0x83ac76);
    }
  }
  function crystal(x:number,z:number,h:number,w:number,c:number,tip:number){
    b(x,h*.44,z,w,h*.88,w,c);
    b(x,h*.91,z,w*.71,h*.14,w*.71,tip);
    b(x,h,z,w*.35,h*.08,w*.35,tip);
    b(x-w*.28,h*.61,z+w*.5,w*.13,h*.48,.02,tip);
  }
  let animate=(t:number)=>{void t};
  if(room.kind==="camp"){
    const ready=room.stage===2;
    lamp(4,1.7,3.8,ready?0xffb852:0x8ad7ff,14);
    // Canvas shelter and sleeping roll.
    for(let i=-6;i<=6;i++){
      const x=4+i*.31;
      b(x,.075,2.65,.3,.15,2.64,room.stage?wood:0x56424a);
      if(ready){
        b(x,2.58-Math.abs(i)*.31,2.55,.34,.35,2.9,i%3?0x338482:0x52a996);
        b(x,2.58-Math.abs(i)*.31,4.03,.34,.36,.13,0xffcf7c);
      }else if(i<1)b(x,.23,2.65,.29,.16,1.95,0x426765);
    }
    if(room.stage){
      for(const x of [2.15,4,5.85]){
        const h=x===4?2.65:.84;
        b(x,h/2,3.91,.13,h,.15,wood);
        b(x,h-.15,3.91,.18,.15,.19,0xffd69e);
      }
      b(4,2.56,2.6,.18,.19,3.22,wood);
      b(4,1.3,1.22,.2,2.6,.2,wood);
    }
    if(ready){
      b(4,.26,2.68,1.6,.25,2,0xc65642);
      b(4,.42,1.98,1.26,.23,.54,0xffe5b9);
      for(const z of [3.1,3.33])b(4,.4,z,1.62,.05,.09,0xf5b45b);
    }
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      b(8+.83*Math.cos(a),.16,3+.83*Math.sin(a),.43,.32,.43,i%2?0x877470:0x524959);
    }
    b(8,.74,3,1.06,.53,.93,iron);
    b(8,1,3,1.19,.12,1.04,0x625565);
    b(8,1.07,3,.97,.04,.81,ready?0xd67432:iron);
    b(8.84,.92,3,.73,.13,.16,wood);
    for(let i=0;i<3;i++)b(8.86+i*.12,.92,3,.07,.18,.19,0xf4bf87);
    for(const x of [10,11.8])b(x,.35,3,.2,.7,.8,wood);
    b(10.9,.72,3,2.35,.16,1,0xc38a57);
    for(const x of [10.45,11.18]){
      b(x,.99,3,.35,.39,.35,0xffeac9);
      b(x,1.18,3,.39,.06,.39,0x508486);
      b(x+.22,1,3,.13,.17,.1,0xffeac9);
    }
    for(let i=0;i<6;i++){
      const z=7.3+i%3*.37,y=.18+Math.floor(i/3)*.36;
      b(3,y,z,2,.34,.34,wood);b(4,y,z,.03,.24,.24,0xe5ab71);
    }
    if(ready){
      const fire=lamp(8,.54,3.46,0xff7e19,21);
      b(8,.34,3,.78,.34,.8,0xffb52e);
      const steam=Array.from({length:5},()=>{
        const m=new T.Mesh(new T.BoxGeometry(.13,.14,.13),new T.MeshBasicMaterial({color:0xffedd0,transparent:true,opacity:.55}));
        group.add(m);return m;
      });
      animate=t=>{
        fire.intensity=20+2*Math.sin(t*9)+Math.sin(t*17);
        steam.forEach((m,i)=>{
          const u=(i*.2+t*.64)%1;
          m.position.set(8+.26*Math.sin(i+t*3),1.14+u*1.4,3);
          m.scale.setScalar(1-u*.75);
        });
      };
    }
  }else if(room.kind==="nest"){
    for(const s of [-1,1]){
      for(let i=0;i<26;i++){
        const x=7+s*(2+rand()*3.4),z=1.18+rand()*1.8;
        crystal(x,z,.5+rand()*3.9,.3+rand()*.43,i%3?0x6866c8:0x36aec5,0xa7f6ff);
      }
      for(let i=0;i<9;i++)crystal(7+s*(4+rand()*1.6),7+rand()*1.6,.4+rand(),.38,0x766cd0,0xe9bcff);
      lamp(7+4*s,2,3.9,0x64dbff,12);
    }
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24;
      b(7+3.6*Math.cos(a),.012,5.3+2.45*Math.sin(a),.29,.025,.25,room.cleared?0x83ddb6:0xc694eb);
    }
    const core=lamp(7,2.4,2.7,room.cleared?0x59ffc4:0xde74ff,26);
    crystal(7,1.7,3.8,1.28,room.cleared?0x419d93:0xa566c5,0xffe1ff);
    animate=t=>{core.intensity=8+3*Math.sin(t*2)};
  }else{
    const west=room.kind==="west";
    for(const x of [2,12]){
      b(x,1.55,2,.39,3.1,.41,wood);
      for(const y of [.42,2.6])b(x,y,2,.45,.25,.47,iron);
    }
    b(7,3,2,11.6,.35,.44,wood);
    for(let i=0;i<18;i++){
      const x=2.75+i*.5,h=.32+rand()*1.1;
      b(x,h/2,1.6,.54,h,1,0x39736c);
      b(x,.1,7.9,.2,.17,1.65,wood);
    }
    for(const z of [7.4,8.4])b(7,.22,z,9.5,.14,.12,0xaca3a0);
    for(const x of [9.4,10.65])b(x,.45,7.9,.46,.46,1.39,iron);
    b(10,.87,7.9,1.85,.64,1.25,0x716479);
    b(10,1.21,7.9,2,.13,1.35,iron);
    b(10,1.28,7.9,1.75,.03,1.12,0x241f2b);
    const glow=lamp(vein.x,1.7,vein.z+1,0xff9834,15);
    lamp(10,2,6,west?0x66f4ff:0xf7b678,12);
    for(let i=0;i<room.remaining/room.capacity*(west?66:42);i++){
      crystal(vein.x+(rand()-.5)*8,vein.z+rand()*.67,.42+rand()*1.85,.25+rand()*.23,i%3?0xc16639:0xe99345,0xffd08a);
    }
    if(west)for(let i=0;i<11;i++)crystal(1.3+rand()*2,6.5+rand()*2,.3+rand()*.63,.22,0x569f98,0xd7ffeb);
    animate=t=>{glow.intensity=12+room.remaining/room.capacity*(8+2*Math.sin(t*3))};
  }
  group.add(v.toMesh({receiveShadow:true,castShadow:true}));
  return animate;
}

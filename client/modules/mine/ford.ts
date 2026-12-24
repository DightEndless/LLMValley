import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";

export function buildFord(group:T.Group, stage:number, marked:boolean,v=new VoxelBuilder()){
  const  b=v.box.bind(v), rand=seededRand(42);
  const rocks=[0x394159,0x565873,0x635d70,0x444759,0x535269];
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=i/2+.25,z=j/2+.25;
    const wall=j<3||i<2||i>25;
    const edge=Math.abs(x-7);
    if(edge<2.25 && j>=2)continue;
    const h=wall?.6+rand()*1.8:edge<2.6&&Math.abs(z-5)>1?-rand()*.6:0;
    b(x,h/2-1,z,.501,2+h,.501,rocks[Math.floor(rand()*5)]!);
    if(rand()<.25&&Math.abs(z-5)>1.3){
      for(let k=0;k<4;k++)b(x+rand()*.4-.2,h+.04,z+rand()*.4-.2,.13,.1,.14,k%2?0x639474:0x327074);
    }
  }
  group.add(new T.HemisphereLight(0xb8dbff,0x859cd2,1.1));
  b(7,-1.31,5.5,5,1.38,9,0x16778b);
  for(let k=0;k<9;k++){
    const x=5+k*.5;
    b(x,-.28,1.2,.48,.72,.45,k%2?0x258ea3:0x58bdbf);
    b(x,-.57,1.6,.48,.12,.5,0x98e1da);
  }
  for(const s of [-1,1]){
    for(const z of [4.22,5.78]){
      const x=7+s*2.4;
      b(x,-.12,z,.24,1.84,.24,0x814833);
      for(const y of [.46,.57,.8])b(x,y,z,.28,.08,.28,0xe8b078);
      b(7+s*1.9,-.14,z,1.5,.22,.17,0x78432f);
      if(stage)b(7,-.14,z,2.4,.22,.17,0xa86436);
    }
    const x=7+3.35*s,lx=x-s*.62;
    b(x,1,3.65,.17,2.1,.18,0x855037);
    b(x-s*.32,2,3.65,1,.15,.18,0xb16b38);
    b(lx,1.8,3.65,.06,.36,.06,0x31252c);
    for(const y of [1.17,1.68])b(lx,y,3.65,.47,.1,.45,0x392d30);
    const lamp=new T.Mesh(new T.BoxGeometry(.34,.44,.34),new T.MeshBasicMaterial({color:0xffdf81}));
    lamp.position.set(lx,1.43,3.65);
    const light=new T.PointLight(0xff922f,16,5);
    light.position.set(lx,1.42,3.95);group.add(light,lamp);
    for(let i=0;i<18;i++){
      const h=.24+rand()*1.15, cx=7+s*(3+rand()*2),cz=2+rand();
      b(cx,h/2,cz,.24,h,.25,i%2?0xe87e4e:0xffbb71);
      b(cx,h,cz,.15,.15,.15,0xffda93);
    }
    for(let i=0;i<9;i++){
      const cx=7+s*(2.5+rand()*3),cz=6.8+rand()*2.6;
      b(cx,.12,cz,.52,.26,.41,0x394354);
      b(cx,.26,cz,.39,.07,.36,0x407864);
      if(i%2)b(cx,.37,cz,.13,.18,.13,0x9bc785);
    }
  }
  for(let k=-8;k<=8;k++){
    if(stage!==2&&Math.abs(k)<4)continue;
    const x=7+k*.33;
    b(x,0,5,.315,.14,1.74+rand()*.1,k%2?0xcc8348:0xb46739);
    for(const z of [4.34,5.66])b(x,.08,z,.05,.03,.05,0x462e32);
  }
  if(marked){
    b(3.6,.42,6.65,1.45,.9,.36,0x353649);
    for(let i=0;i<3;i++)b(3.5,.63-i*.17,6.84,.97-i*.14,.044,.02,0xffefd0);
  }
  group.add(v.toMesh({receiveShadow:true,castShadow:true}));
  const water=new VoxelBuilder();
  for(let i=0;i<100;i++)water.box(5+rand()*4,-.6,1.65+rand()*7.6,.1+rand()*.42,.025,.08,i%4?0x2a98a8:0x8ee0db);
  const flow=water.toMesh();group.add(flow);
  return (t:number)=>{flow.position.z=.3*Math.sin(t*2);flow.position.x=.06*Math.sin(t*3)};
}

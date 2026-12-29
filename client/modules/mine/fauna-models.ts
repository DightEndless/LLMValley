import { MonsterRig } from "./monster-rig.ts";
import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

export const faunaIds = [
  "cave_slime","rock_beetle","bend_wild","copper_wild","ford_wild","camp_wild","boss_crystal_golem",
  "azure_jelly","frost_spider","falls_wild","ice_wild","geode_wild","mirror_wild","boss_frost_crab",
  "magma_wisp","obsidian_guard","arch_wild","reef_wild","tide_wild","chimney_wild","boss_core_wyrm",
];

export function faunaModel(id: string) {
  if (!faunaIds.includes(id)) return null;
  const root = new THREE.Group();
  root.userData.fauna = true;
  const body = new THREE.Group();
  root.add(body);
  body.scale.setScalar(id === "boss_crystal_golem" ? .107 : id.startsWith("boss_") ? .094 : .075);
  const rig=new MonsterRig(body);
  let v = new VoxelBuilder();
  let torso=v;
  const box = (x:number,y:number,z:number,w:number,h:number,d:number,c:number) => {
    v.box(x,y,z,w,h,d,c);
  };
  function bake() {
    const mesh = torso.toMesh({castShadow:true,receiveShadow:true,roughness:.78});
    body.add(mesh);
    torso=v = new VoxelBuilder();
    return mesh;
  }
  const ink=0x282239, ivory=0xfff4cf;
  const pair=(fn:(s:number)=>void)=>{fn(-1);fn(1)};
  function eyes(x:number,y:number,z:number,h=2) {
    pair(s=>{
      box(s*x,y,z,1.35,h,.45,ink);
      box(s*x-.2,y+h*.24,z+.24,.51,.53,.1,0xffffff);
    });
  }
  function shard(x:number,y:number,z:number,h:number,c:number,tip:number) {
    box(x,y+h*.4,z,2,h*.8,2,c);
    box(x-.46,y+h*.51,z+.95,.65,h*.56,.2,tip);
    box(x,y+h*.88,z,1.25,h*.24,1.25,tip);
  }
  switch(id) {
    case "azure_jelly":
    case "mirror_wild": {
      const moon=id==="mirror_wild";
      const cap=moon?0xd6bcff:0x439de9, rim=moon?0xffeaab:0x60f2fa;
      box(0,10,0,11,4,9,cap);
      box(0,12,0,9,2,8,moon?0xeee2ff:0x79d3ff);
      box(0,13,0,6,1,5,ivory);
      box(0,8,0,13,1,10,rim);
      eyes(2.5,10,4.6);
      for(let i=-2;i<=2;i++){
        const h=i%2?4:6;
        v = rig.part("tendril",i*2.4,8,0);
        box(i*2.4,8-h/2,0,1.3,h,1.5,cap);
        box(i*2.4+.5,8-h,0,1.8,1.5,2,rim);
      }
      if(moon){
        v = torso;
        box(0,14,0,4,1,1,rim);
        pair(s=>{
          box(s*2,15,0,1.4,2,1,rim);
          box(s*1.6,16,0,1,1,1,rim);
          box(s*5,7,3,1,2,1,ivory);
        });
      }
      break;
    }
    case "frost_spider":
      box(0,5,-2,9,6,8,0x426595);
      box(0,5,3,7,5,4,ink);
      eyes(1.6,5,5.15);
      shard(0,7,-2,4,0x6dceff,0xc6ffff);
      pair(s=>{
        v = rig.part("jaw",s,3.7,5);
        box(s,2.7,5,1,2,1,ivory);
        v = torso;
        box(s*3,6,5,.8,.8,.5,0xff648e);
        for(let i=0;i<4;i++){
          const x=6+(i%3?2:0), z=i*3-5;
          v = rig.part("leg",s*3,5,z);
          box(s*(x+3)/2,5,z,x-2,1.6,1.6,0x719fd4);
          box(s*x,3,z,1.4,6,1.4,0x374877);
          box(s*x,5.7,z,2,2,2,0x9eeaff);
        }
      });
      break;
    case "falls_wild":
      box(0,6,0,4,7,4,0x666099);
      box(0,9,1,6,4,4,ivory);
      eyes(1.7,9,3.1);
      pair(s=>{
        box(s*2,12,0,1,3,1,ink);
        box(s*3,13,0,2,1.4,1.4,0xffc775);
      });
      bake();
      pair(s=>{
        for(let i=0;i<4;i++){
          box(s*(1+i*2),i+1,0,2,5+i,1,0x559fcb);
          box(s*(1+i*2),i+2,.6,2,3+i,.5,i===3?0xb3ffff:0x86dfef);
          box(s*(1+i*2),-2-i*.5,0,2,4-i,.8,0x9985e2);
        }
        box(s*5,3,1,2,2,.5,ivory);
        const wing=bake();
        wing.position.set(1.5*s,7,0);
        wing.name="fin"+s;
      });
      return rig.bind(root,id);
    case "ice_wild":
    case "tide_wild": {
      const ice=id==="ice_wild", skin=ice?0x79cfe1:0x556876, fin=ice?0xff839f:0xff7843;
      box(0,3,-1,6,4,10,skin);
      v = rig.part("head",0,3,2);
      box(0,5,4,9,5,6,skin);
      box(0,3,5,8,2,5,ivory);
      eyes(3,5,7.1);
      if(ice) box(0,4,7.6,2,.4,.3,ink);
      else {
        box(0,4,8,5,2,4,skin);
        box(0,3,8,5,1,4,0xf3b16c);
        shard(0,7,3,4,fin,0xffcb63);
        pair(s=>{
          box(s*1.4,5,9,.8,.5,.8,ink);
          box(s*3,6.6,6.9,3,.8,1,fin);
        });
      }
      for(let i=0;i<4;i++){
        v = rig.part("tail",0,3,-5);
        box(i,3,-6-i*2,4-i,3,3,skin);
        if(!ice) shard(0,5,-i*2,4-i*.65,fin,0xffce68);
      }
      pair(s=>{
        for(const z of [-4,2])rig.part("leg",s*3,2,z).box(s*3,1,z,3,2,3,skin);
        v = rig.part("head",0,3,2);
        if(ice) for(let i=0;i<3;i++)box(s*(5+i*.5),4+i*2,3,2+i*.5,1.3,1.4,fin);
        box(s*3,4,7.4,1.5,.5,.4,fin);
      });
      break;
    }
    case "geode_wild":
      box(0,3,2,8,4,7,0xe37767);
      box(0,6,-2,8,6,7,0x9bdcef);
      box(0,9,-2,9,1,8,ivory);
      box(0,9.5,-2,7,.3,6,0x446595);
      box(0,5,-2,8.3,1,7.3,ivory);
      for(const y of [6,8.5])box(5,y,-2,3,.8,1,ivory);
      box(6.5,7,-2,1,3,1,ivory);
      box(6,5,-1.3,.3,3,.3,ink);
      box(6,3.5,-1.3,1.5,1.6,.5,0xffca50);
      pair(s=>{
        box(s*2,5,5,1.6,3,1.5,0xffa674);
        v = rig.part("claw",s*3,3,4);
        box(s*4,2,6,3,3,3,0xff9162);
        v = torso;
        for(const z of [-2,1,3])box(s*4,1,z,3,2,1.3,0xcb5750);
      });
      v = torso;
      eyes(2,6,5.7);
      break;
    case "boss_frost_crab":
      box(0,6,0,14,6,10,0x26305a);
      box(0,9,0,15,3,11,0x426db4);
      box(0,11,0,12,2,9,0x739fea);
      for(let i=-2;i<=2;i++)shard(i*2.25,11,-1,7-Math.abs(i)*2,0x40bddd,0xb9ffff);
      pair(s=>{
        v = torso;
        box(s*3,7,5.3,3,1,1,0xffbb56);
        box(s*2,5,5.5,1.4,2,1,ivory);
        box(s*4,8.5,5.5,5,1,1,0x85faff);
        for(let i=0;i<3;i++){
          v = rig.part("leg",s*6,4,-5+i*3);
          box(s*8,4,-5+i*3,6,2,2,0x506fad);
          box(s*11,2,-5+i*3,2,4,2,0x26305a);
        }
        v = rig.part("claw",s*6,6,4);
        box(s*8,6,5,5,3,3,0x44679b);
        box(s*11,7,7,6,5,5,0x397cc2);
        box(s*11,6,9.5,5,1,1,0x80eeff);
        box(s*13,10,7,2,5,4,0x64d2fc);
        box(s*12,13,7,2.5,2,3,ivory);
        box(s*9,10,7,2,3,3,0x84edff);
        box(s*9.5,12,7,1.4,1.5,2,ivory);
      });
      break;
    case "magma_wisp":
      box(0,7,0,8,6,7,0xef5031);
      box(0,6,0,7,5,8,0xff9630);
      box(0,4,0,5,3,6,0xffdb69);
      eyes(2,7,4);
      for(let i=-1;i<=1;i++)shard(i*2,9,0,5+i-(i?2:0),0xff8426,0xffd863);
      pair(s=>rig.part("orb",s*5,7,0).box(s*5,7,0,2,3,2,0xffbf4a));
      break;
    case "obsidian_guard":
      box(0,1,0,11,2,7,0x413851);
      for(const [x,z,h] of [[-3,0,8],[3,-1,10],[0,2,6]] as const){
        v = rig.part("stem",x,1,z);
        box(x,h/2,z,3,h,3,0x885761);
        box(x,h-1,z,3.5,1,3.5,ivory);
        box(x,h+1,z,2,3,2,0xff905f);
        for(const s of [-1,1])box(x+s,h+2,z,1.3,2,3,0xe33d43);
        box(x,h+2,z,1,2,1,0xffcf6a);
      }
      break;
    case "arch_wild":
      box(0,1,0,6,2,13,0xab463b);
      v = rig.part("head",0,2,4);
      box(0,3,5,5,3,4,0xff995e);
      pair(s=>{
        box(s*2,5,6,1,4,1,0xffb36a);
        box(s*2,7,6,2,2,2,ink);
        box(s*2,7,7,.8,.8,.4,ivory);
      });
      v = rig.part("shell",0,2,-2);
      box(0,6,-2,7,8,8,ink);
      box(0,6,-2,6,6,10,0x583348);
      box(0,6,-2,6,10,6,0x583348);
      pair(s=>{
        box(s*3.6,6,-2,1,6,6,0xff7134);
        box(s*4,6,-2,.6,4,4,0x582b40);
        box(s*4.4,6,-1,.5,1,3,0xffc848);
      });
      break;
    case "reef_wild":
      for(let i=0;i<6;i++){
        v = rig.part("segment",0,4,5-i*2);
        box(0,5-Math.abs(i-2)*.7,5-i*2,6-i*.7,4-i*.4,2.2,i%2?0xffaba2:0xffd4be);
        pair(s=>box(s*1.6,1.8,5-i*2,.6,2.8,.6,0xf6867d));
        v=torso;
      }
      pair(s=>{
        v = rig.part("segment",0,4,5);
        box(s*1.6,4,9,.45,.5,7,0xf57073);
        v = rig.part("segment",0,4,-5);
        box(s*2,2,-6,3,1,4,0xff8e80);
        v = rig.part("segment",0,4,5);
        box(s*2,5,6,1,1,1,ivory);
        v=torso;
      });
      break;
    case "chimney_wild": {
      body.scale.setScalar(.112);
      const spine: THREE.Mesh[]=[];
      for(let i=0;i<15;i++){
        const w=Math.min(9,10-i*.57), h=w*.82;
        box(0,0,0,w,h,2.8,0x27243e);
        box(0,h*.38,0,w*.87,h*.37,2.7,0x49405d);
        box(0,-h*.23,0,w+.1,.55,2.3,0xa63d43);
        const peak=(i%3===1?.92:.56)*w;
        box(0,h*.5+peak*.35,0,w*.46,peak*.78,2.6,0x39324f);
        box(0,h*.5+peak*.8,0,w*.28,peak*.4,1.9,0x605573);
        box(0,h*.5+peak,0,w*.25,.6,1.7,0xf56847);
        if(i===3||i===8) pair(s=>box(s*w*.65,-1,0,w*.65,1.4,4,0x433550));
        const segment=bake();
        segment.position.set(0,4.4+1.8*Math.sin(i*.53),7-i*2);
        segment.name="spine";
        spine.push(segment);
      }
      box(0,6,10,10,7,7,0x453551);
      box(0,4,14,8,4,5,ink);
      v = rig.part("jaw",0,3,12);
      box(0,2,14,7,1,5,0x795361);
      pair(s=>{
        v = torso;
        box(s*3,7,13.5,2.6,1.35,.6,0xff953a);
        box(s*3,8,13.5,4,1,1.2,ink);
        box(s*4,10,9,2,4,3,0x968395);
        box(s*4,12,8,1.5,2,2,ivory);
        box(s*5,6,9,2,3,4,0xd04a4b);
        box(s*3,3,16.6,1,2,1,ivory);
        box(s*2,6,15,1,.6,1,0x905363);
      });
      root.userData.pose=(t:number)=>spine.forEach((part,i)=>{
        part.position.x=Math.min(i*.56,3.6)*Math.sin(i*.55-t*1.65);
      });
      break;
    }
    case "boss_core_wyrm": {
      const skin=0x623044, ember=0xff682a;
      for(let i=0;i<23;i++){
        const a=i*.25,x=8*Math.cos(a),z=5*Math.sin(a),w=Math.min(5.5,1.5+i*.35);
        box(x,w/2,z,w,w,w,skin);
        box(x,w,z,2,1.6,2,ember);
      }
      for(let i=0;i<11;i++){
        const x=6+2*Math.sin(i*.47)-i*.55,z=-3+Math.sin(i*.65);
        v = rig.part("neck",0,4,-3);
        box(x,4+i,z,6,4,6,skin);
        box(x,4+i,z+3,4,1.1,1,0xffab54);
        box(x+3,4+i,z,3,1.8,2,ember);
        box(x+4.5,4+i,z,.8,1.4,1.5,0xffbd59);
      }
      v = torso;
      bake();
      box(0,0,0,11,7,9,skin);
      box(0,2,0,10,4,8,0x963942);
      box(0,-1.5,5,9,3,6,0xb94336);
      box(0,-3.2,5,8,1,6,ink);
      box(0,-4,5,9,1.3,6,0xffb357);
      pair(s=>{
        box(s*3,1,4.6,3,1.6,1,0xffd54b);
        box(s*3,1,5.2,.7,1.5,.4,ink);
        box(s*3,2.2,4.7,4,1,1.2,ember);
        box(s*3,-3,8,1,2,1,ivory);
        box(s*2,-.4,8,1,.55,.4,ink);
        for(let i=0;i<3;i++){
          box(s*(6+i),i*2-1,-1,3+i,1.65,5,ember);
          box(s*(7+i*1.5),i*2-.5,-1,1.2,1.7,5,0xffc458);
        }
      });
      for(let i=-1;i<=1;i++)shard(2*i,4,0,i?2:4,ember,ivory);
      const head=bake();
      head.position.set(-2,16,-1);
      head.name="wyrm-head";
      return rig.bind(root,id);
    }
    case "camp_wild":
    case "cave_slime": {
      const gold=id==="camp_wild";
      const [rim,base,top,shine]=gold?[0xb56524,0xffb327,0xffda49,0xfffac0]:[0x287c79,0x46c6a6,0x7ae3b9,0xd0ffe0];
      box(0,1,0,12,2,9,rim);
      box(0,3.6,0,11,5.2,9.6,base);
      box(0,4,0,12,4,7,base);
      v = rig.part("crest",0,6,0);
      box(0,6.8,0,9,2,7.5,top);
      box(-.6,8,0,6,1,5,top);
      pair(s=>{
        v = torso;
        box(s*5,1.25,3,4,2.4,4,base);
        box(s*4,3.8,4.86,1.4,.6,.35,gold?0xf78248:0xffae97);
      });
      eyes(2.4,4.9,4.9);
      box(0,4,4.9,1.2,.44,.35,ink);
      v = rig.part("crest",0,6,0);
      box(-3,7.2,3.8,2,.8,.26,shine);
      box(-1.5,8.5,1.2,2,.21,1,shine);
      if(gold) {
        for(const x of [-2,0,2]) shard(x,8,0,x?2.5:4,base,shine);
        box(3.6,6.8,3.85,.55,2,.3,shine);
        box(3.6,6.8,3.86,1.7,.55,.31,shine);
      } else {
        v = torso;
        box(-2,1.6,4.86,1.8,1.4,.35,0x587982);
        box(.2,1.4,4.86,1.3,1,.35,0x86a195);
      }
      break;
    }
    case "rock_beetle":
      box(0,3,0,10,4,12,ink);
      box(0,4,5,8,4,4,0x433044);
      pair(s=>{
        for(const z of [-4,0,4]){
          v = rig.part("leg",s*4,2,z);
          box(s*5.4,2,z,3,1.6,1.7,0x633943);
          box(s*6.7,1,z+.4,1.5,2,2.5,ink);
        }
        v = rig.part("shell",s*.4,5,-1);
        box(s*2.65,5.4,-1,5,4,10,0xb95632);
        box(s*2.3,7.6,-1,4,1.5,8,0xe28242);
        box(s*2.1,8.5,-1,2.6,.55,5,0xffbb66);
        box(s*5.25,5,-1,.45,1,8,0x64bfaa);
        v = torso;
        box(s*2.4,4.3,7,2,1,.6,0xffdf76);
        v = rig.part("jaw",s*3,3,6);
        box(s*3,2.6,7.9,1.5,1.5,3,0xf3ae66);
        box(s*2.25,3,9,1.5,1.5,1,ivory);
      });
      v = torso;
      box(0,6,5,9,1.4,4,0xdf7840);
      box(0,7,6,1.5,4,1.6,0x843c30);
      box(0,9,6,3.5,1,1.6,0xffac52);
      break;
    case "bend_wild": {
      box(0,7,0,6,6,5,0x453563);
      box(0,8,1,8,5,5,0x564579);
      pair(s=>{
        box(s*3,11,0,3,4,2,ink);
        box(s*3.5,13,0,2,2,2,ink);
        box(s*3,11,1,1.5,2.6,.4,0xe17d98);
        box(s,6,3.6,.7,1.4,.5,ivory);
        box(s*1.5,4,1,1,1.5,1,0xaa7186);
      });
      eyes(2.3,8.5,3.6);
      box(0,7.4,3.8,1.7,1,1,0xff9395);
      bake();
      pair(s=>{
        for(let i=0;i<5;i++){
          const y=[2,4,5,4,3][i]!, h=[4,6,5,6,3][i]!;
          box(s*(1+2*i),y-h/2,0,2,h,.9,i%2?0x83549e:0x995faf);
          box(s*(1+2*i),y,.1,2.1,1.3,1.3,ink);
        }
        box(5*s,6,0,1,2,1,ivory);
        const wing=bake();
        wing.position.set(3*s,7,0);
        wing.name="wing"+s;
      });
      return rig.bind(root,id);
    }
    case "copper_wild":
      box(0,3,0,10,6,8,0x603f46);
      box(0,6,0,9,6,8.5,0x825448);
      box(0,9,0,7,2,6,0xa06a50);
      box(0,4,4,6,4,2,0xf6c996);
      box(0,5.4,5,4,2,2,0xffdeb2);
      box(0,6.2,6,2.7,1.6,1.4,0xef8581);
      eyes(2.7,7,4.3,1.5);
      pair(s=>{
        v = rig.part("arm",s*4,4,3);
        box(s*4.6,3,4,3,3,3,0xd69072);
        for(let i=-1;i<=1;i++)box(s*4.6+i,2,6,.83,1.5,i?2:2.7,ivory);
        v = torso;
        box(s*4,8,-1,2,2,2,0x533640);
        box(s*3,1,-3,4,2,4,0x65423c);
      });
      box(-1,10,0,3,1,2,0x65423c);
      box(1,10.4,0,1.5,1.5,1.5,0xe38a48);
      break;
    case "ford_wild":
      box(0,4,0,9,6,7,0x383348);
      box(0,7.6,0,11,2.5,9,0x858398);
      box(-1,9,0,7,2,6,0xb0a5a0);
      box(0,2.4,0,10,2.6,8,0x73697a);
      pair(s=>{
        box(s*2,5,3.6,1.4,2,.5,0xffdb72);
        v = rig.part("arm",s*4.5,5,0);
        box(s*5.7,4,0,3,3,5,0x9991a1);
        v = torso;
        box(s*3,1,1,3,2,4,0x51495c);
      });
      v = rig.part("crest",-2,9,0);
      box(-2,10,0,2,2,2,0x789649);
      box(-3.5,11,0,3,1,2,0xb6d461);
      box(-1,11.5,0,1.5,2,1.6,0x96bc57);
      break;
    case "boss_crystal_golem": {
      const stone=0x504562, light=0x786d89, glow=0x65faff;
      box(0,8,0,10,8,7,stone);
      box(0,12,0,8,5,6,ink);
      box(0,14,0,9,2,8,light);
      box(0,15,0,6,1,5,0x97869a);
      box(0,12,3,5,1,1,0x1fabad);
      box(0,12,3.6,1.6,1.8,.6,glow);
      box(0,14,4,2,1.6,.6,0xa693a5);
      box(0,14,4.4,.7,.9,.25,glow);
      box(0,8,3.8,4,4,1,ink);
      box(0,8,4.3,3,3,.7,0x1999bf);
      box(0,8,4.4,1.6,4.4,.65,0x339ad5);
      pair(s=>{
        v=torso;
        box(s*3,2,0,4,4,5,ink);
        box(s*3,1,1,5,2,6,light);
        box(s*4,9,3,4,3,2,light);
        box(s*3,10,4,2,1,.6,0xa495a8);
        box(s*3,7,3.6,1.6,1.2,.5,0x399ab7);
        box(s*4.3,7.6,3.6,1,1,.5,glow);
        v = rig.part("arm",s*6,10,0);
        box(s*7,11,3.6,5.6,1.3,.9,0x94889f);
        box(s*9.7,11,0,1.2,1.3,7,0x94889f);
        shard(s*8.3,12,2.3,2.7,0x356abc,0x72caff);
        shard(s*6.3,12,2.5,1.9,0x3877c7,glow);
        v = torso;
        box(s*3,2.4,3,3,1.8,1.3,stone);
        box(s*3,2.4,3.7,1,.45,.3,glow);
        v = rig.part("arm",s*6,10,0);
        box(s*7,10,0,5,5,7,stone);
        box(s*7,12,0,6,2,7,light);
        for(let i=-1;i<=1;i++) shard(s*(7+i*1.9),12,i, i===0?(s<0?7:5):3.5,0x369bcc,glow);
        box(s*8,6,0,3,5,4,ink);
        box(s*8,5,1,5,1,6,glow);
        box(s*8,3,1,6,3.8,6,stone);
        box(s*10.9,3,1,.6,2.7,4,light);
        box(s*11.3,3,1,.35,1.5,1.5,0x359bb5);
        box(s*8,5.8,1,5.6,.8,5.8,light);
        box(s*5.3,3.7,3,1.7,2.3,3,0x665a79);
        for(let i=-1;i<=1;i++)box(s*8+i*1.8,3,4,1.55,3,1.5,light);
      });
      v = torso;
      bake();
      box(0,8,4.8,1.8,2,.5,glow);
      box(0,8,5.1,.85,1.3,.2,0xeaffff);
      const core=bake().material as THREE.MeshStandardMaterial;
      core.emissive.setHex(0x39ecff);
      root.userData.pose=(t:number)=>{
        core.emissiveIntensity=.4+.35*Math.sin(t*2.4);
      };
      return rig.bind(root,id);
    }
  }
  if(id!=="reef_wild")bake();
  return rig.bind(root,id);
}

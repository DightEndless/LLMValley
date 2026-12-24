import * as T from "../vendor/three.module.min.js";
import {createVoxelCrabRig,createVoxelOrcaRig} from "./character/voxel-mascots.ts";
import {defaultAppearance} from "./character/skeleton.ts";
import type {BotRenderState} from "./character/billboard.ts";

export function wildlife(map:"beach"|"mountain"){
  const root=new T.Group();
  const crabs=map==="beach"?[0xea714c,0xb47d59,0x628792].map(shoreCrab):[];
  for(const c of crabs)root.add(c.root);
  const dragon=map==="mountain"?mountainDragon():undefined;
  const whale=map==="beach"?createVoxelOrcaRig(defaultAppearance()):undefined;
  const guest=map==="beach"?createVoxelCrabRig(defaultAppearance()):undefined;
  function fit(group:T.Group,width:number){
    const size=new T.Box3().setFromObject(group).getSize(new T.Vector3());
    return width/Math.max(size.x,size.y);
  }
  if(whale)whale.root.scale.setScalar(fit(whale.root,1.65));
  const guestScale=guest?fit(guest.root,1.08):1;
  const catchCrab=map==="beach"?shoreCrab(0x628792):undefined;
  const models={dragon,orca:whale,clawd:guest,crab:catchCrab};
  for(const m of Object.values(models))if(m){m.root.visible=false;root.add(m.root);}
  const rings=whale?[0,1].map(()=>{
    const ring=new T.Mesh(new T.RingGeometry(.94,1,32),new T.MeshBasicMaterial({color:0xf1ffff,transparent:true,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.visible=false;root.add(ring);return ring;
  }):[];
  let visitors:BotRenderState[]=[],key="",start=-1;
  let event:BotRenderState["wildlife"];
  const offset=Math.random()*180;
  return {root,sync(bots:BotRenderState[]){
    visitors=bots.filter(b=>b.map===map);
    for(const b of bots){
      const e=b.wildlife;
      if(!e||!models[e.kind])continue;
      const id=[b.id,e.day,e.at].join(":");
      if(id!==key&&(!event||event.day<e.day||event.day===e.day&&event.at<e.at)){
        key=id;event=e;start=-1;
      }
    }
  },update(t:number){
    crabs.forEach((c,i)=>{
      const p=t+i*14, x=[16,27,46][i]!+1.6*Math.sin(.65*p),z=[17,18,16][i]!+.3*Math.cos(.5*p);
      const dist=visitors.reduce((d,b)=>Math.min(d,Math.hypot(b.x+.5-x,b.y+.5-z)),5);
      c.root.position.set(x,.04-.48*Math.max(0,Math.min(1,2-dist)),z);
      c.root.rotation.y=.38*Math.cos(.65*p);
      c.update(p);
    });
    if(start<0)start=t;
    const age=t-start;
    for(const m of Object.values(models))if(m)m.root.visible=false;
    const e=event;
    if(e&&age<6){
      const m=models[e.kind]!;
      m.root.visible=true;
      m.root.position.set(e.x+1.75,.04,e.y+.8);
      if(e.kind==="dragon"&&dragon){
        dragon.update(age);
        dragon.root.scale.setScalar(.071*Math.min(1,age*4,(6-age)*3));
      }
      if(e.kind==="clawd"&&guest){
        guest.root.scale.setScalar(guestScale*Math.min(1,age*4,(6-age)*3));
        guest.armL!.rotation.z=-.6+.5*Math.sin(age*7);
        guest.armR!.rotation.z=.6-.5*Math.sin(age*7);
      }
      if(e.kind==="crab"&&catchCrab){
        catchCrab.update(age);catchCrab.root.position.x-=Math.min(1,age*.7);
        catchCrab.root.visible=age<2;
      }
    }
    if(!whale)return;
    const jump=e?.kind==="orca"&&age<6?age:(t+offset)%180;
    const x=e?.kind==="orca"&&age<6?e.x:19;
    whale.root.visible=jump<2;
    whale.root.position.set(x+jump*2,-1.4+3.5*Math.sin(jump*Math.PI/2),23);
    whale.root.rotation.z=1.1*(1-jump);
    if(whale.orcaTail)whale.orcaTail.rotation.z=.3*Math.sin(jump*9);
    rings.forEach((r,i)=>{
      const p=(jump-1.6-i*.22)/1.4;
      r.visible=p>=0&&p<=1;
      if(r.visible){r.position.set(x+3.5,.03,23);r.scale.setScalar(.3+p*1.5);r.material.opacity=.65*(1-p);}
    });
  }};
}

function blocks(){
  const cube=new T.BoxGeometry();
  const colors=new Map<number,T.MeshStandardMaterial>();
  return (parent:T.Group,c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    if(!colors.has(c))colors.set(c,new T.MeshStandardMaterial({color:c,roughness:.78}));
    const part=new T.Mesh(cube,colors.get(c)!);
    part.position.set(x,y,z);part.scale.set(w,h,d);parent.add(part);
    return part;
  };
}
export function mountainDragon(){
  const box=blocks(),root=new T.Group(),head=new T.Group(),tail=new T.Group(),gem=new T.Group();
  root.add(head,tail,gem);
  const snow=0xfff9e8,shade=0xb8dcd9,jade=0x37a993,ink=0x18354a,gold=0xf2b456;
  box(root,shade,0,5,0,9,9,8);
  box(root,snow,0,5,2,8,8,6);
  head.position.set(0,11,1);
  box(head,snow,0,1,0,13,9,10);
  box(head,snow,0,5,0,11,3,9);
  box(head,shade,0,-3,1,10,2,8);
  box(head,snow,0,-1.6,5,7,3,4);
  for(const s of [-1,1]){
    box(head,jade,4*s,7,-2,2,4,2);
    box(head,jade,5*s,9,-3,2,2,2);
    box(head,gold,5*s,10,-3,1,1,1);
    box(head,shade,7*s,3,-1,2,3,5);
    box(head,jade,8*s,4,-2,1,2,3);
    box(head,ink,3.9*s,1,5,2,3,1);
    box(head,0xffffff,3.9*s-.3,1.85,5.6,.8,.8,.3);
    box(head,0xffb1a2,5*s,-1.1,5,2,1,.4);
    box(head,0x719597,1.7*s,-.7,7,.75,.65,.25);
    box(root,snow,3*s,1,3,4,2,5);
    for(let i=0;i<4;i++){
      box(root,i===3?jade:shade,s*(5+i),7+i,-3,1.3,6-i,5-i);
      box(root,snow,s*(5+i),10+i*.5,-3,1.4,1,5-i);
    }
    box(gem,snow,4*s,0,0,3,3,4);
  }
  box(head,gold,0,4,5,1.6,1.6,.4).rotation.z=.785;
  tail.position.set(3,2,-3);
  for(let i=0;i<6;i++){
    box(tail,i>3?jade:shade,i*1.65,i*i*.17,-i*.5,2.5,4-i*.4,4-i*.4);
    if(i<4)box(tail,jade,i*1.65,2+i*i*.15,-i*.5,1,1.5,1);
  }
  for(const [x,h,z] of [[0,9,0],[2.7,6,1],[-2.6,5,1]] as const){
    box(gem,0xa68ae5,x,h/2-4,z,3,h,3);
    box(gem,0xd7bcff,x-.7,h/2-4,z+1.5,1.4,h,.3);
    box(gem,0xf8eaff,x,h-3.5,z,2,1.4,2);
  }
  root.scale.setScalar(.071);
  return {root,update(t:number){
    const hide=(1-Math.cos(Math.PI*Math.min(1,Math.max(0,(t-2.2)*1.8))))*.5;
    head.rotation.z=.13*Math.sin(t*2.2)-.18*hide;
    head.rotation.y=.45*hide;
    tail.rotation.y=.42*Math.sin(t*4);
    gem.position.set(-6*Math.sin(hide*Math.PI),5+.22*Math.sin(t*3),7-14*hide);
    root.rotation.y=-.38+.45*hide;
    root.position.y=.04*Math.sin(t*4)+.16*Math.sin(hide*Math.PI);
  }};
}

export function shoreCrab(color:number){
  const root=new T.Group(),box=blocks();
  const dark=0x503d42;
  box(root,color,0,3,0,9,3,6);
  box(root,color,0,4,0,7,2,5);
  box(root,0xffd7a5,0,2,2,7,1.5,2.3);
  const arms:T.Group[]=[],legs:T.Group[]=[];
  for(const s of [-1,1]){
    box(root,dark,2.5*s,5,2,1.5,2,1.4);
    box(root,0xffffff,2.5*s,5.4,2.8,.65,.65,.25);
    const arm=new T.Group();arms.push(arm);root.add(arm);arm.position.set(4*s,2.5,2);
    box(arm,color,s,1,1,2,2,3);
    box(arm,color,2*s,2,2,3,2,2);
    box(arm,color,3*s,3,2,1,2,2);
    box(arm,0xffcf95,1*s,3,2,1,1,2);
    const leg=new T.Group();legs.push(leg);root.add(leg);
    for(let i=0;i<3;i++){
      box(leg,color,5*s,1.8,-i*2,2.6,1,1);
      box(leg,dark,6*s,.9,-i*2,1,1.8,1);
    }
  }
  root.scale.setScalar(.045);
  return {root,update(t:number){
    arms[0]!.rotation.z=-.32*(1+Math.sin(t*2));
    arms[1]!.rotation.z=.24*(1+Math.cos(t*2));
    legs.forEach((leg,i)=>leg.position.y=Math.max(0,Math.sin(t*15+i*Math.PI))*.9);
  }};
}

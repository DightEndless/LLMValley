import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder} from "../../engine/voxel-builder.ts";
import type {MineRoom,ApiMineCombatReport} from "./scene.ts";
import {buildPassage} from "./passage.ts";
import {buildLake} from "./lake.ts";
import {buildThermal} from "./thermal.ts";
import {buildShallow} from "./shallow-scene.ts";
import {buildFord} from "./ford.ts";
import {buildDiorama} from "./diorama.ts";
import type {Point} from "../../shared/copper-track.ts";

type Theme=Parameters<typeof buildDiorama>[2];
type Tile={x:number;z:number;horizontal:boolean};

// Local (7,5) is the centre of the old 14 by 10 room.
class Walkable extends VoxelBuilder{
  private lanes:Tile[];
  private sx:number;
  private sz:number;
  private ore:boolean;
  constructor(lanes:Tile[],sx:number,sz:number,ore:boolean){
    super();
    this.lanes=lanes;
    this.sx=sx;
    this.sz=sz;
    this.ore=ore;
  }
  override box(...args:Parameters<VoxelBuilder["box"]>){
    const [x,y,z,w,h,d]=args;
    if(y+h/2>.16&&y-h/2<2.35){
      const u=(x-7)*this.sx,v=(z-5)*this.sz;
      const a=w*this.sx/2,b=d*this.sz/2;
      const blocked=this.lanes.some(p=>Math.abs(p.x-u)<a+.72&&Math.abs(p.z-v)<b+.72)
        ||Math.abs(u)<a+3.05&&v+b>-.65&&v-b<1.14
        ||this.ore&&Math.abs(u)<a+3.72&&v+b>-2.05&&v-b<0;
      if(blocked){
        if(y-h/2>=0)return this;
        args[4]=h/2-y;
        args[1]=-args[4]/2;
      }
    }
    return super.box(...args);
  }
}
function furnish(g:T.Group,r:MineRoom,lanes:Tile[],theme:(key:"wt_roots"|"wt_heart"|"wt_canopy")=>Theme){
  const {rx,rz}=r.field!.room;
  const create=()=>new Walkable(lanes,rx/7,rz/5,!!r.capacity||!!r.nodes?.length);
  const v=create(),site=r.site,cleared=!!r.cleared;
  const ore=r.capacity?r.remaining/r.capacity:undefined;
  if(r.zone==="dream"){
    const key=r.act==="树冠"?"wt_canopy":r.act==="树心"?"wt_heart":"wt_roots";
    return buildDiorama(g,key,theme(key),v,create(),site.split(":").at(-1));
  }
  if(r.zone==="vent")return buildThermal(g,{site,ore,cleared,rush:!!r.rush} as NonNullable<ApiMineCombatReport["thermal"]>,v);
  if(r.zone==="blue"&&!["blue","pump","wheel"].includes(site))
    return buildLake(g,{site,ore,cleared} as NonNullable<ApiMineCombatReport["lake"]>,v);
  if(site==="ford")return buildFord(g,r.stage,false,v);
  if(site==="camp")return buildShallow(g,{kind:site,stage:r.stage},v);
  if(site==="nest")return buildShallow(g,{kind:site,cleared},v);
  if(site==="west"||site==="copper")return buildShallow(g,{kind:site,remaining:0,capacity:1},v);
  return buildPassage(g,{site,lowered:!!r.lowered,drained:!!r.drained} as NonNullable<ApiMineCombatReport["passage"]>,v);
}

export function expeditionField(root:T.Group,rooms:MineRoom[],theme:Parameters<typeof furnish>[3],dispose:(g:T.Group)=>void){
  const mesh=new VoxelBuilder(),box=mesh.box.bind(mesh);
  const tree=rooms[0]?.zone==="dream";
  const tiles=new Map<string,Tile>();
  function path(points:Point[]){
    for(let j=1;j<points.length;j++){
      const a=points[j-1]!,b=points[j]!;
      const dx=Math.sign(b.x-a.x),dz=Math.sign(b.z-a.z);
      const count=Math.abs(a.x-b.x)+Math.abs(a.z-b.z);
      for(let i=0;i<=count;i++){
        const x=a.x+i*dx,z=a.z+i*dz;
        tiles.set(x+":"+z,{x,z,horizontal:!!dx});
      }
    }
  }
  for(const r of rooms){
    for(const e of r.field!.exits)path(e.path);
    for(const p of r.people)if(p.journey?.via?.length)path(p.journey.via.slice(1,-1));
  }
  const cells=rooms.map(r=>{
    const {x,z,rx,rz}=r.field!.room;
    const lanes:Tile[]=[];
    const group=new T.Group();
    group.name="chamber:"+r.site;
    group.scale.set(rx/7,1,rz/5);
    group.position.set(x-rx,0,z-rz);
    root.add(group);
    const accent=r.zone==="blue"?0x77def8:r.zone==="vent"?0xffcc42:0xf19347;
    for(const [k,n] of (r.nodes??[]).entries()){
      const u=x-2.4+1.5*k;
      box(u,.14,z-2.45,1.38,.28,1,0x483745);
      if(n)for(let j=-1;j<=1;j++){
        const h=.3+Math.min(1,n/3)*(j?.62:1.3);
        box(u+j*.39,h/2+.28,z-2.45,.4,h,.55,accent);
        box(u+j*.39,h+.29,z-2.45,.4,.07,.55,0xffefbe);
      }
    }
    return {x,z,rx,rz,r,lanes,group,tick:undefined as undefined|((t:number)=>void)};
  });
  const deck=new Map<string,Tile>();
  for(const {x,z,horizontal:h} of tiles.values()){
    const cell=cells.find(c=>Math.abs(c.x-x)<=c.rx&&Math.abs(c.z-z)<=c.rz);
    if(cell){
      cell.lanes.push({x:x-cell.x,z:z-cell.z,horizontal:h});
      // Recessed boards are only visible where the original ground drops away.
      box(x,-.13,z,h?1:1.84,.24,h?1.84:1,0x955933);
      continue;
    }
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const u=x+i,v=z+j,key=u+":"+v;
      if(cells.some(c=>Math.abs(c.x-u)<c.rx&&Math.abs(c.z-v)<c.rz))continue;
      const prior=deck.get(key);
      if(!prior||tiles.has(key))deck.set(key,tiles.get(key)??{x:u,z:v,horizontal:h});
    }
  }
  const blue=rooms[0]?.zone==="blue",hot=rooms[0]?.zone==="vent";
  const lamp=new VoxelBuilder();
  const directions=[[1,0],[-1,0],[0,1],[0,-1]] as const;
  for(const {x,z,horizontal:h} of deck.values()){
    const sky=tree&&cells.reduce((a,b)=>Math.hypot(a.x-x,a.z-z)<Math.hypot(b.x-x,b.z-z)?a:b).r.act==="树冠";
    const boards=sky?[0xe4b878,0xf1ce8a,0xdca56e]:tree?[0x976134,0xbf8144,0xab7138]:
      blue?[0x587381,0x688b98,0x537181]:hot?[0x755052,0x63454a,0x925a45]:[0x975736,0xa96a40,0x885235];
    const beam=sky?0xa56b41:tree?0x5a3924:blue?0x253950:0x392c34;
    const metal=sky?0xf1bf50:tree?0xc9a061:hot?0xd97843:blue?0x91c7d7:0x998b79;
    const seed=Math.abs(x*31+z*17+x*z);
    box(x,-.24,z,1,.3,1,beam);
    for(const side of [-1,1]){
      box(x+(h?.25*side:0),-.055,z+(h?0:.25*side),h?.462:1,.13,h?1:.462,boards[(seed+side+3)%3]!);
    }
    for(const [dx,dz] of directions){
      const u=x+dx,v=z+dz;
      if(deck.has(u+":"+v)||tiles.has(u+":"+v)||cells.some(c=>Math.abs(c.x-u)<=c.rx&&Math.abs(c.z-v)<=c.rz))continue;
      const px=x+dx*.36,pz=z+dz*.36;
      const along=dx?z:x;
      const edge=(y:number,w:number,height:number,color:number)=>box(px,y,pz,dx?w:1,height,dx?1:w,color);
      edge(-.23,.31,.59,beam);
      edge(.07,.24,.09,metal);
      edge(tree?.52:.42,tree?.065:.105,.09,tree?0xe1b876:metal);
      const post=along%3===0;
      if(post){
        const lit=along%6===0;
        box(px,.18,pz,.25,1.21,.25,beam);
        box(px,.69,pz,.31,.13,.31,metal);
        box(px,-.38,pz,.34,.17,.34,metal);
        if(lit){
          lamp.box(px,.98,pz,.24,.42,.24,sky?0xfff1b5:tree?0xadff83:blue?0x74edff:hot?0xff823f:0xffd064);
          box(px,1.22,pz,.38,.1,.38,beam);
          box(px,1.32,pz,.19,.12,.19,metal);
        }
      }else if(tree){
        const length=2+seed%5;
        for(let k=0;k<length;k++){
          box(px+dx*.22+(k%2)*.08,-.45-k*.19,pz+dz*.22,.18,.21,.17,k%2?0x46773e:0x73933e);
        }
        box(px+dx*.22,-.5,pz+dz*.22,.53,.29,.53,sky?0xf79da0:0x78aa48);
      }else{
        box(px,.13,pz,.08,.07,.08,0xd1c4a9);
        if(blue&&seed%3===0)box(px,-.6,pz,.17,.4+seed%4*.16,.17,0x76cdee);
      }
    }
  }
  root.add(lamp.toMesh({emissive:0xffe5af,emissiveIntensity:.47}));
  const sun=new T.DirectionalLight(0xfff2de,1.06);
  sun.position.set(4,12,8);
  root.add(mesh.toMesh({castShadow:true,receiveShadow:true}),new T.HemisphereLight(0xd4e3ff,0x997784,1.34),sun);
  return (time:number,camera:Point)=>{
    for(const c of cells){
      const dist=Math.hypot(c.x-camera.x,c.z-camera.z);
      if(dist>42&&c.group.children.length){dispose(c.group);c.tick=undefined}
      c.group.visible=dist<31;
      if(!c.group.visible)continue;
      if(!c.group.children.length){
        c.tick=furnish(c.group,c.r,c.lanes,theme);
      }
      for(const child of c.group.children){
        if(child instanceof T.PointLight)child.visible=dist<14;
        else if(child instanceof T.Light)child.visible=false;
      }
      if(dist<19)c.tick?.(time);
    }
  };
}

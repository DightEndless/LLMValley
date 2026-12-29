import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder} from "../../engine/voxel-builder.ts";
import type {MineRoom,ApiMineCombatReport} from "./scene.ts";
import {buildPassage} from "./passage.ts";
import {headworks, isHeadworks} from "./headworks.ts";
import {bedrock} from "./bedrock.ts";
import {trench,thermalLandmark} from "./trench.ts";
import {sideCove} from "./side-cove.ts";
import {lavaField} from "./lava.ts";
import {riverCourse} from "./river-course.ts";
import {riverworks,isRiverworks} from "./riverworks.ts";
import {calderaShore} from "./leviathan.ts";
import {shoreVein} from "../../shared/copper-track.ts";
import {buildLake} from "./lake.ts";
import {buildThermal} from "./thermal.ts";
import {buildDiorama,innerGrove} from "./diorama.ts";
import {shadowGardener} from "./shadow-gardener.ts";
import {cloudSea,skyBloom,rainLeaf,weatherIsland} from "./cloud-sea.ts";
import {starBeach,windBells,driftingStair,updraft} from "./sky-islands.ts";
import type {Point} from "../../shared/copper-track.ts";

type Theme=Parameters<typeof buildDiorama>[2];
type Tile={x:number;z:number;horizontal:boolean};

class Raised extends VoxelBuilder{
  lift=0;
  override box(...args:Parameters<VoxelBuilder["box"]>){
    args[1]+=this.lift;
    return super.box(...args);
  }
}

// Use the same continuous surface at junctions, regardless of travel direction.
export function treeRelief(rooms:MineRoom[]){
  const levels=[-8,-9,-4,2,10,18,26,32,40,49,59];
  const pads=rooms.map(r=>{
    const c=r.field!.room,i=Math.round((c.x-15)/24);
    const offset=i===2?1.15*Math.cos((c.z-13)*Math.PI/18):i===3||i===4?1.15*Math.sin(c.z*.235):i===9?1.9*Math.cos(c.z*.21):0;
    return {...c,y:(levels[i]??12)+offset};
  });
  return (x:number,z:number)=>{
    let sum=0,weight=0;
    // Spread the climb across the whole bridge rather than its middle few tiles.
    for(const p of pads){
      const d=Math.hypot(Math.max(0,Math.abs(x-p.x)-p.rx-.5),Math.max(0,Math.abs(z-p.z)-p.rz-.5));
      if(d===0)return p.y;
      const w=1/(d*(1+(d/13)**6));
      sum+=w*p.y;weight+=w;
    }
    return sum/weight;
  };
}

// Cut a feathered sightline through foreground foliage without hiding the
// whole chamber. The tracked resident is centred at (7,0,5) in scene space.
function treeSightline(obj:T.Object3D,tracking:{value:boolean}){
  if(!(obj instanceof T.Mesh))return;
  const materials:T.Material[]=Array.isArray(obj.material)?obj.material:[obj.material];
  for(const mat of materials){
    if(!("isMeshStandardMaterial" in mat))continue;
    mat.onBeforeCompile=shader=>{
      shader.uniforms.treeTracking=tracking;
      shader.vertexShader="varying vec3 treePoint;\n"+shader.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\n treePoint=(modelMatrix*vec4(transformed,1.)).xyz;");
      shader.fragmentShader="uniform bool treeTracking; varying vec3 treePoint;\n"+shader.fragmentShader.replace("#include <clipping_planes_fragment>",`
        #include <clipping_planes_fragment>
        if(treeTracking){
        vec3 rel=treePoint-vec3(7.,.85,5.);
        vec3 look=normalize(cameraPosition-vec3(7.,.85,5.));
        float front=dot(rel,look);
        float radius=length(rel-look*front);
        float fade=smoothstep(.42,.93,front)*(1.-smoothstep(1.48,2.32,radius))*smoothstep(.14,.5,treePoint.y);
        if(fade>fract(dot(floor(gl_FragCoord.xy),vec2(.754877,.56984))))discard;
        }
      `);
    };
  }
}

// The wet fork connects only revealed rooms. Keep the walking junction open.
function wetFork(root:T.Group,rooms:MineRoom[],height:(x:number,z:number)=>number){
  const find=(name:string)=>rooms.find(r=>r.name===name)?.field?.room;
  const hall=find("盘根大厅"),falls=find("树液瀑布"),garden=find("荧菌花园");
  if(!falls||(!hall&&!garden))return;
  const wood=new VoxelBuilder(),light=new VoxelBuilder(),drops=new VoxelBuilder();
  const box=wood.box.bind(wood),V=T.Vector3;
  function fungi(x:number,y:number,z:number,h:number){
    const r=h*.51;
    box(x,y+h*.46,z,.17*h,h,.17*h,0xba9ec2);
    light.box(x,y+h*.89,z,r*1.6,.12*h,r*1.6,0xffb4f5);
    box(x,y+h,z,r*2,.19*h,r*2,0x9b55bf);
    box(x,y+h*1.14,z,r*1.28,.16*h,r*1.28,0xe099ea);
    light.box(x-r*.35,y+h*1.23,z+r*.24,.17*h,.06*h,.17*h,0xffeced);
  }
  const f=falls,top=height(f.x,f.z);
  if(hall){
    const h=hall,low=height(h.x,h.z);
    const arch=new T.CatmullRomCurve3([
      new V(h.x+2,low-1.6,h.z-3),new V(h.x+2.4,low+3,h.z-h.rz-1),
      new V(h.x+9,top+4,f.z+2),new V(f.x-7,top+2,f.z-1),new V(f.x-4,top-1,f.z+2)]);
    for(let i=0;i<=60;i++){
      const {x,y,z}=arch.getPoint(i/60),r=1.1+1.15*Math.sin(i*Math.PI/60);
      box(x,y-r*1.22,z,r*1.65,r*1.85,r*1.52,0x482926);
      for(let k=-2;k<=2;k++){
        const u=x+k*r*.36,v=y-.17*k*k+.23*Math.sin(i*.31+k),w=z+k*r*.32;
        box(u,v-r*.81,w,r*.77,r*1.65,r*.77,k%2?0x79462c:0x603526);
        box(u,v+.12,w,r*.84,.62,r*.85,k%2?0x527138:0x385a34);
        if(i%3===0&&k===2){
          box(u,v-.2,w+.65,1.4,1,1.4,0x335537);
          box(u,v+.35,w+.65,1.2,.44,1.15,i%2?0x659241:0x497439);
        }
        if(k===2&&i%2===0){
          const len=1.5+2.9*Math.cos(i*2)**2;
          box(u,v-len/2,w+r*.39,.13,len,.13,0x4e753c);
          light.box(u,v-len,w+r*.39,.22,.34,.22,0x70ffc3);
        }
        if(i>7&&i<55&&i%7===2&&k===1)fungi(u,v+.26,w,.68+Math.sin(i)**2);
        if(i>9&&i<48&&k===-2&&i%3===0){
          box(u,v+.42,w,3,1.3,3,0x284f39);
          box(u,v+1.21,w,2.4,.65,2.3,i%2?0x568339:0x78973f);
        }
      }
    }
  }
  if(garden){
    const g=garden,low=height(g.x,g.z),start=f.z+f.rz-.6,end=g.z-g.rz+1;
    for(let i=0;i<=36;i++){
      const t=i/36,x=f.x+(g.x-f.x)*t+2.3*Math.sin(t*3.14)+1.7,z=start+(end-start)*t;
      const y=top+(low-top)*t+.82*Math.sin(Math.PI*t);
      for(let k=-4;k<=4;k++){
        const u=x+k*.65,bank=Math.abs(k)>1;
        const v=y+(bank?.35+.29*Math.sin(k+i*.27):0);
        box(u,v-2,z,.82,4,.85,0x583225);
        if(bank){
          box(u,v,z,.84,.32,.86,i%5?0x466442:0x629043);
          if((i+5*k)%17===0&&Math.abs(k)>=3)fungi(u,v,z,.52+t*1.28);
        }else{
          light.box(u,v,z,.67,.36,.56,k===0?0xffba3c:0xe78b24);
          if((i+k*3)%7===0)drops.box(u,v+.23,z,.14,.09,.42,0xfff6ae);
        }
      }
    }
  }
  root.add(wood.toMesh(),light.toMesh({emissive:0xffbc80,emissiveIntensity:.18}));
  if(!garden)return;
  const glints=drops.toMesh({emissive:0xffde6a,emissiveIntensity:.6});
  root.add(glints);
  return (t:number)=>{glints.position.z=(t*1.7)%1-.5;glints.position.y=-glints.position.z*.5};
}

// A shared, winding heartwood spine. Forks grow up into the room floors.
function heartwood(rooms:MineRoom[],height:(x:number,z:number)=>number,deck:ReadonlyMap<string,Tile>){
  const wood=new VoxelBuilder(),box=wood.box.bind(wood);
  const pads=rooms.filter(r=>r.act!=="树冠").map(r=>r.field!.room);
  if(!pads.length)return;
  const bark=[0x38262a,0x492d2b,0x60372b,0x754331,0x905838];
  const spine=(x:number)=>new T.Vector3(x,height(x,30)-13+1.7*Math.sin(x*.084),30+6*Math.sin(x*.083));
  function grow(points:T.Vector3[],start:number,end:number){
    const curve=new T.CatmullRomCurve3(points);
    const steps=Math.ceil(curve.getLength()/.65);
    for(let j=0;j<=steps;j++){
      const t=j/steps,{x,y,z}=curve.getPoint(t),r=start+(end-start)*t;
      const size=r*1.5;
      box(x,y,z,size,size,size,bark[1]!);
      for(let k=0;k<9;k++){
        const a=k*.698+t*1.6,dy=Math.cos(a),dz=Math.sin(a);
        const u=x+.32*r*Math.cos(a+1),v=y+r*.72*dy,w=z+r*.75*dz;
        const d=r*(.55+.09*Math.sin(k*7+j*.24));
        box(u,v,w,d,d,d,bark[Math.round(1.7+dy+Math.sin(k*31)*.6)]!);
        if(dy>.55&&Math.sin(j*.34+k*4)>.05){
          box(u,v+d*.5,w,d,.27,d,j%4?0x426044:0x60783e);
          if(j%7===0)box(u,v+d*.5+.17,w,d*.63,.35,d*.65,0x809645);
        }
      }
    }
  }
  const V=T.Vector3;
  const last=Math.max(...pads.map(p=>p.x));
  grow([new V(-21,-103,19),new V(-14,-44,26),new V(-5,-24,28),
    ...Array.from({length:16},(_,i)=>spine(4+(last-4)*i/15))],5.6,3.6);
  // A pair of smaller roots twist around the exposed section below the grotto.
  const grottoEnd=Math.min(last,Math.max(0,...rooms.filter(r=>r.act==="根窟").map(r=>r.field!.room.x)));
  for(const side of [-1,1]){
    const ridge=[new V(-13,-41,26+side*4),new V(-6,-24,28+side*4)];
    for(let x=2;x<=grottoEnd;x+=2){
      const p=spine(x),a=.16*x+side*.86;
      const rise=Math.max(0,Math.min(1,(46-x)/12));
      ridge.push(new V(x,p.y+2.5+1.55*Math.cos(a)+rise*(side>0?4.3:3),p.z+side*(3.15+rise*2.35+1.65*Math.sin(a))));
    }
    grow(ridge,1.96,.86);
    for(let i=1;i<ridge.length;i++){
      const {x,y,z}=ridge[i]!,wave=Math.sin(i*.72+side);
      if(wave<-.62)continue;
      const w=3.2+wave*1.48;
      box(x,y+1,z,w,1.19,w,0x31533b);
      box(x-.18,y+1.66,z,w*.88,.52,w*.92,0x51753d);
      box(x+.25,y+2,z+.12,w*.61,.33,w*.64,0x799641);
      if(wave>.42){
        for(let j=0;j<3;j++){
          const len=4+Math.round(3*Math.cos(i*4+j*2));
          for(let k=0;k<len;k++){
            const u=x+.56*(j-1)+.21*Math.sin(k*.74+j);
            box(u,y+1.46-k*.75,z+w*.46,.16,.78,.19,0x3d6034);
            if(k%3!==1)box(u+.12,y+1.22-k*.75,z+w*.47,.46,.32,.42,0x60853b);
          }
        }
      }
      if(i%5===2||i===10){
        for(let j=0;j<3;j++){
          const u=x+j*.59-.6,h=.72+.53*Math.cos(j*3+i);
          box(u,y+2+h/2,z+.34,.23,h,.21,0xd1ba91);
          box(u,y+2+h,z+.34,.78,.24,.83,0xa96c91);
          box(u,y+2.2+h,z+.34,.54,.19,.53,0xe29cb1);
        }
      }
    }
  }
  for(const {x,z,rx,rz} of pads){
    const y=height(x,z),base=spine(x-12);
    grow([base,new V(x-6,y-7,z+(base.z-z)*.38),new V(x,y-4,z),new V(x+rx,y-2,z+1)],3.6,1.35);
    for(const side of [-1,1]){
      for(let j=-rx;j<=rx;j++){
        const wave=Math.sin(j*.82+x+side),depth=.85+wave*.64;
        const edge=z+side*(rz+.3+depth*.5);
        box(x+j,y-1.25,edge,1.04,1.85,depth+.55,0x543528);
        box(x+j,y-.32,edge,1.04,.39,depth+.54,wave>.3?0x547939:0x375739);
        if(wave>.45){
          box(x+j,y-.04,edge,1.07,.36,depth,0x70933e);
          const len=2+wave*3;
          box(x+j,y-len/2,edge+side*(depth*.5+.3),.15,len,.16,0x52763c);
        }
      }
      grow([new V(x-5,y-5,z),new V(x-2,y-3,z+side*rz),new V(x+rx*.64,y-1.56,z+side*(rz+.2)),new V(x+rx+1,y-1.1,z+side*(rz-1))],2.2,.78);
    }
  }
  // The cut face follows the discovered heart chambers, not the camera.
  const heart=rooms.filter(r=>r.act==="树心").map(r=>r.field!.room);
  if(heart.length){
    const left=Math.min(...heart.map(p=>p.x-p.rx)),right=Math.max(...heart.map(p=>p.x+p.rx));
    const back=Math.min(...heart.map(p=>p.z-p.rz)),front=Math.max(...heart.map(p=>p.z+p.rz));
    const cx=(left+right)/2,cz=(back+front)/2,rx=(right-left)/2+5,rz=(front-back)/2+5;
    const rim:T.Vector3[]=[];
    for(let x=left-5;x<=right+5;x++){
      const u=(x-cx)/rx,arc=Math.sqrt(Math.max(0,1-u*u));
      const notch=1.2*Math.sin(x*.39)+.62*Math.sin(x*1.56);
      const rear=Math.round(cz-rz*arc+notch),lip=Math.round(cz+rz*arc+notch);
      for(let z=rear;z<=lip;z++){
        const r=Math.hypot(u,(z-cz)/rz);
        const d=Math.min(...heart.map(p=>Math.hypot(Math.max(0,Math.abs(x-p.x)-p.rx),Math.max(0,Math.abs(z-p.z)-p.rz))));
        const wave=Math.sin(.46*x+.7*z)+.55*Math.cos(z*.43-x*.65);
        const y=height(x,z)-1.36-Math.min(8,d*1.26)+wave*.66;
        const size=4+6*(1-Math.min(1,r))+wave;
        box(x,y-size/2,z,1.03,size,1.03,bark[1+Math.round(1+Math.sin(x*.44+z*.23))]!);
        const ring=Math.sin(35*r+wave*.5);
        box(x,y,z,1.04,.38,1.04,wave>.83?0x435632:ring>.7?0x995534:ring<-.45?0x532e24:0x74402b);
      }
      // Rear ribs curl over the hollow. Keep clear of all discovered routes.
      let z=rear-2;
      const clear=(w:number)=>!pads.some(p=>Math.abs(x-p.x)<p.rx+2&&Math.abs(w-p.z)<p.rz+2)
        && ![-1,0,1].some(i=>[-1,0,1].some(j=>deck.has((x+i)+":"+(w+j))));
      while(!clear(z))z--;
      const top=height(x,z)+5+arc*9+notch*1.8+2*Math.sin(.19*x);
      const base=height(x,z)-13;
      rim.push(new V(x,top,z));
      for(let y=base;y<top;y+=2){
        const t=(y-base)/(top-base),w=z-(2.8+1.65*Math.sin(.44*x+t*4))*Math.sin(t*3.14);
        box(x,y,w-2,1.09,2.16,5,bark[1+Math.round(1+Math.sin(x*.71+t*3))]!);
        if(x%3!==0)box(x,y,w+.54,.67,2.14,.58,x%4?0x643827:0x874e32);
        if(x%8===0&&t>.36&&t<.82)box(x,y,w+.86,.13,1.91,.14,0xe39b49);
        // Fan-shaped shelves emerge directly from the bark at staggered heights.
        if(x%13===3&&Math.abs(y-base-14)<.1){
          for(let j=0;j<4;j++){
            const h=y+j*.86,u=x+1.25*Math.sin(j*1.8+x);
            const width=1.1+.55*Math.cos(j*2+x);
            for(let k=0;k<5;k++){
              const breadth=width*Math.sqrt(1-k*k/23);
              box(u,h+.045*k,w+k*.38,breadth*2,.31,.42,k===4?0xe2ab62:k%2?0x9c4d26:0xbb6a32);
              if(!k)box((u+x)/2,h,w-.88,Math.abs(u-x)+.57,.34,1.97,0x904328);
              box(u,h-.16,w+k*.38,breadth*1.87,.12,.4,0xdda464);
            }
          }
        }
        if(y+2>=top){
          box(x,y+1,w-1.7,1.16,.62,5.64,0x496036);
          const shelf=1.2+Math.sin(x*.42);
          box(x,y+1.3,w-.88,1.2,shelf,2.2+shelf,x%3?0x567836:0x638242);
          if(shelf>1.6){
            box(x,y+1.8,w+.8,1.43,.86,1.52,0x77934a);
            const length=1.6+2*Math.cos(x*.82)**2;
            box(x,y+1.4-length/2,w+1.51,.16,length,.18,0x56712d);
          }
        }
      }
      if(x%5===0)grow([new V(x,base+1,z-1),new V(x-1,base+5,rear+1),
        new V(x,base+6,rear+4),new V(x+2,base+6,rear+7)],2.3,.6);
      if(x%3===0){
        const y=height(x,lip)-5;
        grow([new V(x-5,y-15,lip-8),new V(x-1,y-8,lip-2),new V(x,y-3,lip),new V(x+2,y-1,lip-1)],2.95,1.23);
      }
    }
    // Woody folds sweep across the vertical grain, carrying shelves of moss.
    for(let i=1;i+9<rim.length;i+=11){
      const anchors=rim.slice(i,i+16);
      if(i%2)anchors.reverse();
      const path=anchors.map(({x,y,z},k)=>new V(x,y-14+12*Math.sin(k*.105),z+.35*Math.cos(k*.57)));
      grow(path,2.26,.53);
      for(const k of [4,6,7,9]){
        const {x,y,z}=path[k]!,len=1.6+.65*((i+k)%6);
        box(x,y+.77,z+.3,2.31,.77,1.58,k%2?0x507235:0x3b5b37);
        box(x,y+.94,z+1.06,1.64,.19,.46,0x899340);
        box(x,y+.6-len/2,z+1.15,.18,len,.14,0x496534);
      }
    }
  }
  // Strata end below the walkable cut; roots emerge through its front face.
  for(let x=-17;x<grottoEnd+22;x+=2){
    const front=39+5*Math.sin(x*.108)+2*Math.cos(x*.29);
    const top=height(x,30)-7+1.2*Math.sin(x*.34);
    const low=top-23-6*Math.cos(x*.14)-3*Math.sin(x*.46)-Math.max(0,23-x)*.54;
    for(let j=0;j<7;j++){
      const y=top+(low-top)*j/7,d=(top-low)/7;
      const edge=front+2.1*Math.sin(x*.18+j)+Math.cos(x*.6+j)-j*.87;
      box(x,y-d/2,edge/2-1,2.05,d+.12,edge+2,[0x503329,0x684130,0x53352f,0x423337,0x554042,0x392e39,0x302737][j]!);
      if(Math.sin(x*.13+j)>.04)box(x,y-.37,edge,2.08,.8,1.5,j<3?0x865139:0x63505a);
      if(j===0)box(x,y,edge/2,2.1,.88,edge+1,0x405037);
    }
    if(x%10===3){
      grow([new V(x+6,top+1,front-6),new V(x,top-2,front+1),new V(x-5,top-11,front+4),
        new V(x+1,top-17,front+2),new V(x-8,low-6,front-4)],2.85,.32);
    }
  }
  // The distant trunk stays behind the playable lanes.
  const tx=119;
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    const at=(y:number,r:number)=>new V(tx+r*Math.cos(a+y*.013)+y*.13,y,-15+r*Math.sin(a+y*.013));
    for(let y=-115;y<54;y+=3){
      const r=10+Math.max(0,-y)*.14+Math.sin(i*17+y*.09)-Math.max(0,y-21)*.21;
      const p=at(y,r),d=4.3+Math.max(0,-y)*.044;
      box(p.x,y,p.z,d,4,d,[0x39292a,0x483032,0x53372e,0x654233][i%4]!);
      if(i%3===1&&y%4===0)box(p.x,y+2,p.z,d+.6,.9,d+.6,0x39553c);
    }
  }
  if(last>90)grow([new V(tx,-16,-6),new V(tx-8,-11,8),spine(Math.min(last,tx-14))],6,4);
  function fronds(x:number,y:number,z:number,r:number){
    for(let i=-5;i<=5;i++)for(let k=-3;k<=3;k++){
      const q=1-(i/5.5)**2-(k/3.5)**2+.16*Math.sin(x+i*2.4+k);
      if(q<=0)continue;
      const u=x+i*r*.2,w=z+k*r*.21,d=r*.22;
      const h=y+r*(.36*q+.086*Math.cos(i*2+k+x)+.026*i*Math.sin(x));
      box(u,h-r*.21,w,d,r*.42,d,0x194c40);
      box(u,h,w,d,.16*r,d,q>.54?0x518b3e:0x337445);
      box(u,h+.103*r,w,d,.06*r,d,q>.55?0x9abb47:0x6d9f40);
      if(k===2&&i%3===0)box(u,h-r*.42,w+d*.5,.34,r,.33,0x568538);
    }
  }
  for(const [dx,y,z,r] of [[-67,36,-9,15],[-48,54,-23,19],[-24,44,-10,14],[1,67,-18,23],[23,55,-11,16],[47,62,-24,17],[67,45,-14,16]]){
    const x=tx+dx;
    const fork=new V(tx+dx*.58,y-13+3*Math.sin(dx),z+3);
    grow([new V(tx+4,18+y*.18,-15),new V(tx+dx*.33,y-19,-16),fork,new V(x-4,y-9,z),new V(x,y,z)],5.2,1.7);
    grow([fork,new V(x-7,y-11,z+5),new V(x+7,y-6,z+9)],2.8,.85);
    if(dx===-48||dx===23||dx===67){
      const side=dx===23?-1:1;
      const tip=new V(x+side*13,y-10,z-2);
      grow([fork,new V(x,y-14,z),tip],2.4,.71);
      fronds(tip.x,tip.y,tip.z,r*.54);
    }
    fronds(x,y,z,r);
    fronds(x+7,y-6,z+9,r*.61);
    fronds(x-7,y-9+2*Math.cos(x),z+6,r*.45);
  }
  return wood.toMesh({receiveShadow:true});
}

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
  const create=()=>new Walkable(lanes,rx/7,rz/5,!!r.capacity);
  const v=create(),site=r.site,cleared=!!r.cleared;
  const ore=r.capacity?r.remaining/r.capacity:undefined;
  if(isHeadworks(site))return headworks(g,r,v,lanes);
  if(isRiverworks(site))return riverworks(g,r,v,lanes);
  if(["shrimp","snail","flute","drift","pearl"].includes(site))
    return sideCove(g,v,site,(x,z)=>lanes.some(p=>Math.abs(p.x-(x-7)*rx/7)<1.08&&Math.abs(p.z-(z-5)*rz/5)<1.08));
  if(["vent","gold","arch","reef","steam","bath","tide","ridge","shelf"].includes(site))return thermalLandmark(g,site,v,!!r.rush);
  if(r.zone==="dream"){
    if(r.name==="初晴台")return rainLeaf(g);
    if(r.name==="星落岛")return starBeach(g);
    if(r.name==="风铃岛")return windBells(g);
    if(r.name==="漂流遗迹")return driftingStair(g);
    if(r.name==="倒悬风道")return updraft(g);
    if(r.name==="雨庭"||r.name==="雷鸣岛")return weatherIsland(g,r.name==="雨庭");
    const key=r.act==="树冠"?"wt_canopy":r.act==="树心"?"wt_heart":"wt_roots";
    const animate=buildDiorama(g,key,theme(key),v,create(),site.split(":").at(-1));
    if(r.name!=="无影园丁")return animate;
    const tend=shadowGardener(g,r.gardenerState);
    return (t:number)=>{animate(t);tend(t)};
  }
  if(r.zone==="vent")return buildThermal(g,{site,ore,cleared,rush:!!r.rush} as NonNullable<ApiMineCombatReport["thermal"]>,v);
  if(r.zone==="blue"&&!["blue","pump","wheel"].includes(site))
    return buildLake(g,{site,ore,cleared} as NonNullable<ApiMineCombatReport["lake"]>,v);
  return buildPassage(g,{site,lowered:!!r.lowered,drained:!!r.drained} as NonNullable<ApiMineCombatReport["passage"]>,v);
}

export function expeditionField(root:T.Group,rooms:MineRoom[],theme:Parameters<typeof furnish>[3],dispose:(g:T.Group)=>void){
  const mesh=new Raised(),box=mesh.box.bind(mesh);
  const tree=rooms[0]?.zone==="dream";
  const height=tree?treeRelief(rooms):()=>0;
  const terrain=new T.Group();
  if(tree){root.add(terrain);root=terrain}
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
    group.position.set(x-rx,height(x,z),z-rz);
    if(r.site==="chimney"){
      group.scale.setScalar(1);
      group.position.set(x,0,z);
    }
    root.add(group);
    const accent=r.zone==="blue"?0x77def8:r.zone==="vent"?0xffcc42:0xf19347;
    for(const [k,n] of (r.nodes??[]).entries()){
      if(isHeadworks(r.site)||isRiverworks(r.site))break;
      if(r.site==="chimney"){
        const v=shoreVein(k),u=x+v.x,w=z+v.z;
        box(u,-.29,w,1.12,1.18,1.45,0x272337);
        box(u,.32,w,.95,.26,1.19,0x504055);
        if(n)for(let j=-2;j<=2;j++){
          const h=(.22+.15*Math.cos(k*4+j*2)+.22*n/3);
          const px=u-.22*Math.sign(v.x)+.12*Math.sin(j+k);
          box(px,.37+h/2,w+j*.21,.32,h,.23,0xdb8724);
          box(px,.38+h,w+j*.21,.26,.08,.19,0xffdf78);
        }
        continue;
      }
      const u=x-2.4+1.5*k;
      box(u,.14,z-2.45,1.38,.28,1,0x483745);
      for(let i=0;i<6;i++){
        const h=.1+.08*Math.sin(i*1.8+k);
        box(u-.55+i*.22,.22+h/2,z-2.03,.206,h+.12,.27,i%2?0x635060:0x756270);
      }
      if(n)for(let j=-1;j<=1;j++){
        const h=.3+Math.min(1,n/3)*(j?.62:1.3);
        box(u+j*.39,h/2+.28,z-2.45,.4,h,.55,accent);
        for(let q=0;q<3;q++){
          box(u+j*.39-.125+q*.124,.3+h*(.27+.15*q),z-2.167,.103,.083,.036,q===1?0xffdd92:0xb56740);
        }
        box(u+j*.39,h+.29,z-2.45,.4,.07,.55,0xffefbe);
      }
    }
    return {x,z,rx,rz,r,lanes,group,tick:undefined as undefined|((t:number)=>void)};
  });
  const deck=new Map<string,Tile>();
  for(const {x,z,horizontal:h} of tiles.values()){
    const cell=cells.find(c=>Math.abs(c.x-x)<=c.rx&&Math.abs(c.z-z)<=c.rz);
    if(cell){
      mesh.lift=cell.group.position.y;
      cell.lanes.push({x:x-cell.x,z:z-cell.z,horizontal:h});
      // Recessed boards are only visible where the original ground drops away.
      if(cell.r.site!=="chimney"&&cell.r.site!=="ford")box(x,-.13,z,h?1:1.84,.24,h?1.84:1,cell.r.zone==="blue"?0x465669:0x955933);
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
  const lamp=new Raised();
  // Keep the underground relief outside every room and connecting lane.
  const free=(x:number,z:number)=>!deck.has(Math.round(x)+":"+Math.round(z)) &&
    !cells.some(c=>Math.abs(c.x-x)<c.rx+.55&&Math.abs(c.z-z)<c.rz+.55);
  for(const c of cells){
    mesh.lift=lamp.lift=c.group.position.y;
    if(c.r.site==="chimney")continue;
    const sky=c.r.act==="树冠";
    if(sky)continue;
    const stone=tree?0x573423:blue?0x304f72:hot?0x532f3b:0x524455;
    const band=tree?0x89512e:blue?0x528398:hot?0x9e5241:0x866151;
    const seed=Array.from(c.r.site).reduce((v,ch)=>v+ch.charCodeAt(0),0);
    // Recess the substrate under pools and cut-outs, not at walking height.
    box(c.x,-2.58,c.z,c.rx*2+.85,2.4,c.rz*2+1.08,stone);
    if(blue||hot||(tree&&(innerGrove(c.r.name)||["树洞入口","盘根大厅","树液瀑布","荧菌花园","松针小铺"].includes(c.r.name))))continue;
    for(const side of [-1,1])for(let j=-Math.floor(c.rz);j<=c.rz;j++){
      const z=c.z+j, x=c.x+side*c.rx;
      const a=Math.sin(seed+j*2.3+side),b=Math.cos(j*.63+seed);
      const out=1.7+b*.67;
      box(x,-1.68,z,out+1.4,2.69,1.12,stone);
      box(x+side*out*.55,-2.67,z,1.46,2.7+a,1.18,band);
      if(isHeadworks(c.r.site)||!free(x+side,z)||!free(x+side*2,z))continue;
      const height=sky ? .7+b*.31 : 1.77+b*.83+a*.57;
      box(x+side,-.92+height/2,z,1.76,1.84+height,1.08,stone);
      box(x+side,height,z,1.81,.23,1.12,tree?0x528843:band);
      if(tree){
        box(x+side*(1.4+a*.53),height+.3,z,1.26,.55,1.31,sky?0x8ebb4b:0x326e48);
        box(x+side*(1.7+a*.66),height+.61,z,.92,.27,1.03,sky?0x5e9d47:0x437454);
        if(j%2===0)box(x+side*1.53,height+.66,z,.68,.23,.84,sky?0xf6bd6b:0x65be94);
      }else{
        for(let k=0;k<3;k++)box(x+side*(.26+.29*k),height+.24*k,z,.48,.42+.22*k,.83,band);
        if(j%3===0)lamp.box(x+side*.33,height+.43,z,.23,.74,.28,hot?0xff723b:blue?0x83edff:0xffac4c);
      }
    }
    for(let i=-Math.floor(c.rx);i<=c.rx;i++){
      const x=c.x+i, back=c.z-c.rz-1,front=c.z+c.rz;
      const t=Math.sin(i*1.37+seed),wave=Math.cos(i*.67+seed);
      const h=2.9+wave*1.25+t*.64;
      if(!isHeadworks(c.r.site)&&free(x,back)){
        const top=sky?1.2+wave*.65:h;
        const depth=1.1+t*.3;
        box(x,top/2-2,back,1.03,top+4,depth,stone);
        box(x,top-.14,back,1.05,.34,depth+.12,tree?sky?0x76ab49:0x427452:band);
        if(tree){
          for(let k=0;k<4;k++)
            box(x+.25*Math.sin(k+i),top-.4-k*.71,back+.48,.42,.89,.46,k%2?band:0x683f29);
          if(i%2===0)box(x,top+.24,back,1.21,.58,1.13,sky?0x9dce53:0x39805c);
        }else{
          for(let k=0;k<3;k++)
            box(x,top*(.16+k*.28),back+depth/2,1.02,.16+k*.04,.23,k===1?band:stone);
          if(blue||hot){
            const col=blue?0x75eaff:0xff893d;
            lamp.box(x,top-.05,back+.31,.22,.6+t*.32,.22,col);
            if(blue)box(x,top+.49,back+.31,.14,.68,.14,0xddffff);
          }else if(i%3===0){
            box(x,1.15,back+.6,.31,2.4,.32,0x905430);
            box(x,2.36,back+.6,.89,.25,.4,0xb37847);
          }
        }
      }
      if(free(x,front+1)&&!hot&&!blue){
        const length=2.6+t+wave*.58;
        box(x,-length/2-.24,front-.75,1.06,length,3.6,stone);
        box(x,-.46,front-.3,1.09,.31,2.86,tree?0x486b34:band);
        for(let j=0;j<3;j++){
          const u=front+.87+t*.29-j*.16;
          box(x,-.62-j*.46,u,1.09,.51,.96,j%2?stone:band);
          if(tree)box(x,-.28-j*.49,u+.43,.89,.42,.77,sky?[0x528338,0x70ab44,0x97c95c][j]!:0x385f3d);
        }
        box(x,-length-.37,front+.24,.72,.62,.89,stone);
        if(i%3===0)lamp.box(x,-.76,front+1.44+t*.29,.17,.58,.19,tree?0xaac857:0xe4a264);
      }
    }
    // The rear skyline stays above the combat plane, including north exits.
    const name=c.r.name;
    const mark=(u:number,y:number,w:number,h:number,color:number,light=false,d=.38)=>
      (light?lamp:mesh).box(c.x+u,y+1.38,c.z-c.rz+1.56,w,h,d,color);
    const gold=0xffbf54, leaf=0x63b478;
    if(tree && ["古鹿圣坛","年轮圣堂","天穹之巅","雷鸣岛","倒悬风道"].includes(name)){
      for(const s of [-1,1]){
        mark(s*3.25,1.18,.48,4.96,band,false,.58);
        mark(s*3.25,3.48,.71,.45,leaf,false,.69);
      }
      mark(0,3.76,7,.33,stone,false,.31);
    }
    if(name==="古鹿圣坛"){
      for(const s of [-1,1])for(let i=0;i<9;i++){
        mark(s*(.31+i*.27),3.18+i*i*.028,.36,.43,0xffdfad,true);
        if(i===3||i===6)mark(s*(.31+i*.27),3.68+i*i*.028,.2,1.1,gold,true);
      }
    }else if(name==="无影园丁"){
      for(const side of [-1,1])for(let i=0;i<3;i++){
        const u=side*(2.5+i*.82),y=2.9+Math.sin(i*4+side);
        mark(u,y/2,.19,y,0x407747);
        mark(u,y,.97,.42,leaf);
        mark(u,y+.32,.52,.33,name==="无影园丁"?0xff7091:0xffe29c,true);
      }
    }else if(name==="雷鸣岛"||name==="倒悬风道"){
      for(let i=-4;i<=4;i++){
        const l=1.17+.72*Math.cos(i*2);
        mark(i*.84,4.7,.9,.7,stone);
        mark(i*.84,4.45-l/2,.41,l,name==="雷鸣岛"?0x8a6bea:0x33ab9f);
        mark(i*.84,4.4-l,.19,.41,0x95fff1,true);
      }
    }else if(name==="年轮圣堂"||name==="天穹之巅"){
      for(let k=0;k<3;k++)for(let i=0;i<=24;i++){
        const angle=i*Math.PI/24,r=2.3+k*.41;
        mark(Math.cos(angle)*r,2.36+Math.sin(angle)*r,.42,.42,k===1?gold:band,k===1);
      }
    }
  }
  const directions=[[1,0],[-1,0],[0,1],[0,-1]] as const;
  mesh.lift=lamp.lift=0;
  const roots=new VoxelBuilder();
  const drift=!blue&&!hot&&!tree?bedrock(root,cells,deck.values()):undefined;
  const river=blue?riverCourse(cells):hot?trench(cells,deck.values()):undefined;
  // Let bridges meet on a rocky spur, keeping the original path centre clear.
  const spurs=new Set<string>();
  if(river&&!hot)for(const {x,z} of tiles.values()){
    if(!river.has(x+":"+z))continue;
    if(![1,-1].some(i=>tiles.has((x+i)+":"+z))||
       ![1,-1].some(i=>tiles.has(x+":"+(z+i))))continue;
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      const key=(x+i)+":"+(z+j);
      if(i*i+j*j>4.6+.92*Math.sin(x+i+z+j)||!deck.has(key))continue;
      spurs.add(key);
    }
  }
  if(hot&&river){
    for(const {x,z,horizontal} of tiles.values()){
      if(river.has(x+":"+z)||cells.some(c=>Math.abs(c.x-x)<=c.rx&&Math.abs(c.z-z)<=c.rz))continue;
      const bend=[-1,1].some(s=>tiles.has((x+s)+":"+z))&&[-1,1].some(s=>tiles.has(x+":"+(z+s)));
      const radius=bend?4.7:2.45+.88*Math.sin(x*.36+z*.26);
      for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++){
        const u=x+a,w=z+b,key=u+":"+w;
        if(Math.hypot(a,b)>radius+.6*Math.cos(u*.66+w*.45)||river.has(key)||!free(u,w))continue;
        deck.set(key,{x:u,z:w,horizontal});
      }
    }
  }
  const current=river?bedrock(root,cells,deck.values(),river,hot):undefined;
  const lava=hot&&river?lavaField(root,cells,river,free):undefined;
  // Round the inside of root junctions without moving the simulation's waypoints.
  const bends=new Map<string,number>();
  if(tree)for(const {x,z} of tiles.values()){
    if(!deck.has(x+":"+z))continue;
    const cloud=x>=190&&cells.some(c=>c.r.act==="树冠");
    if(cloud&&directions.filter(([dx,dz])=>tiles.has((x+dx)+":"+(z+dz))).length!==2)continue;
    if(!cloud&&!cells.some(c=>c.r.act==="树心"&&Math.abs(x-c.x)<20&&Math.abs(z-c.z)<20))continue;
    for(const a of [-1,1])for(const b of [-1,1]){
      if(!tiles.has((x+a)+":"+z)||!tiles.has(x+":"+(z+b)))continue;
      const radius=cloud?8:5;
      for(let i=0;i<=radius;i++)for(let j=0;j<=radius;j++){
        const u=x+a*i,v=z+b*j,key=u+":"+v;
        const dist=Math.abs(Math.hypot(radius-i,radius-j)-radius);
        if(dist>(cloud?1.48:2.12))continue;
        if(!deck.has(key)&&free(u,v))deck.set(key,{x:u,z:v,horizontal:i>j});
        bends.set(key,Math.min(dist,bends.get(key)??Infinity));
      }
    }
  }
  for(const {x,z,horizontal:h} of deck.values()){
    const sky=tree&&cells.reduce((a,b)=>Math.hypot(a.x-x,a.z-z)<Math.hypot(b.x-x,b.z-z)?a:b).r.act==="树冠";
    const boards=sky?[0xe4b878,0xf1ce8a,0xdca56e]:tree?[0x976134,0xbf8144,0xab7138]:
      blue?[0x587381,0x688b98,0x537181]:hot?[0x755052,0x63454a,0x925a45]:[0x69504a,0x795846,0x654845];
    const beam=sky?0xa56b41:tree?0x5a3924:blue?0x253950:0x392c34;
    const metal=sky?0xf1bf50:tree?0xc9a061:hot?0xd97843:blue?0x91c7d7:0x998b79;
    const seed=Math.abs(x*31+z*17+x*z);
    if(sky){
      const edge=!tiles.has(x+":"+z),twig=x<190;
      const wave=Math.sin(x*.72+z*.53);
      const size=twig?1.45+.53*wave:.74+.23*wave;
      roots.box(x,-.1-size/2,z,1,size,1,twig?0x926141:0x92b6d7);
      const bend=bends.get(x+":"+z);
      const mist=bend!==undefined?bend<.85:!edge;
      roots.box(x,-.077,z,1,.154,1,twig?(edge?0x93b452:0xe4b672):(mist?0xfff4da:0xd4edf4));
      if(!twig&&mist&&seed%3!==0){
        const d=.16+.055*(seed%4);
        roots.box(x+.19*wave,.017,z+.18*Math.cos(x+z),d,.042,d,0xffcf76);
      }
      if(!edge){
        if(twig)for(const side of [-1,1]){
          const offset=side*.31+.08*wave;
          roots.box(x+(h?0:offset),.009,z+(h?offset:0),h?1:.105,.021,h?.105:1,0xffcf75);
        }
      }else for(const [dx,dz] of directions){
        if(deck.has((x+dx)+":"+(z+dz))||!free(x+dx,z+dz))continue;
        const u=x+dx*.38,v=z+dz*.38,r=.76+.22*wave+.09*(seed%4);
        if(!twig&&wave>-.63){
          const width=1.38+wave*.74+(seed%3)*.24;
          const cx=u+dx*width*.49,cz=v+dz*width*.49;
          roots.box(cx,-.52,cz,width,.96,width,0xb9dced);
          roots.box(cx,-.03,cz,width*.91,.47,width*.91,0xe7f8ff);
          roots.box(cx,.21,cz,width*.62,.27+.27*wave,width*.62,0xfffdf6);
        }
        roots.box(u,-.31,v,r+.31,.62,r+.31,twig?0x60903f:0xb1d6eb);
        roots.box(u,.013,v,r,.31,r,twig?0x9dc649:0xe0f4ff);
        if(seed%3!==1){
          roots.box(u,.22,v,r*.69,.26,r*.69,twig?0xbada63:0xfffefa);
          if(seed%5===0)roots.box(u,.42,v,.23,.18,.23,0xffcb65);
        }
      }
      continue;
    }
    if(tree&&!sky){
      const r=roots.box.bind(roots),edge=directions.some(([a,b])=>!deck.has((x+a)+":"+(z+b)));
      const bend=bends.get(x+":"+z);
      const thickness=1.38+.49*Math.sin(.44*x+.57*z)+(edge?0:.65);
      r(x,-thickness/2-.11,z,1,thickness,1,seed%3?0x583222:0x693922);
      for(let j=-1;j<=1;j++){
        const u=x+(h?0:j/3),w=z+(h?j/3:0);
        r(u,-.073,w,h?1:1/3,.146,h?1/3:1,
          bend!==undefined&&bend<.83?[0x975933,0x8d5836,0xa5673d][(seed+j+1)%3]!:
          edge||bend!==undefined&&bend>1.23?[0x466338,0x536b37,0x67492c][(seed+j+1)%3]!:
          [0x834d31,0x794832,0x70432c][(seed+j+1)%3]!);
      }
      if(edge&&!tiles.has(x+":"+z)){
        if(seed%3===0)r(x,.099,z,.53,.22,.56,0x73913b);
        if(seed%5===0){
          r(x,.28,z,.09,.56,.09,0x87b576);
          r(x,.57,z,.32,.13,.29,0x90ebce);
        }
        for(const [a,b] of directions)if(!deck.has((x+a)+":"+(z+b))){
          const reach=.68+.62*Math.sin(.61*x+.39*z);
          r(x+a*.76,-.62,z+b*.76,1+reach,1.02,1+reach,seed%3?0x603827:0x81452b);
          if(seed%4===0||reach>.76)r(x+a*.94,-.15,z+b*.94,reach+.6,.24,reach+.6,0x486631);
          if(reach>1&&free(x+2*a,z+2*b)){
            r(x+1.46*a,-.61,z+1.46*b,1.51,.95,1.51,0x593729);
            r(x+1.46*a,-.12,z+1.46*b,1.52,.19,1.52,0x395733);
            r(x+1.61*a,.04,z+1.61*b,.74,.21,.76,0x64833d);
          }
          if(seed%4!==1)continue;
          const len=1.5+.51*(seed%6);
          r(x+a*.49,-len/2-.12,z+b*.49,.14,len,.15,0x405a30);
          for(let k=0;k<len;k+=.54)r(x+a*.51+.11*Math.sin(k*6),-.4-k,z+b*.52,.32,.2,.29,0x629138);
        }
      }
      continue;
    }
    mesh.lift=lamp.lift=height(x,z);
    if(spurs.has(x+":"+z)){
      box(x,-.79,z,1.01,1.48,1.01,0x273b52);
      box(x,-.035,z,.99,.073,.99,seed%2?0x495e6c:0x3d5163);
      if(!tiles.has(x+":"+z)){
        const rise=.14+.28*Math.sin(seed)**2;
        box(x,rise/2,z,.67,rise,.74,0x31465b);
        box(x,rise,z,.69,.053,.76,0x497079);
        if(seed%3===0)lamp.box(x,rise+.06,z,.16,.09,.2,0x7ac8d1);
      }
      continue;
    }
    if(river&&!river.has(x+":"+z)){
      if(hot){
        const path=tiles.has(x+":"+z),fold=Math.sin(x*.54+z*.37)+Math.cos(z*.9-x*.22);
        const worn=path||fold<.54;
        const top=path?0:worn?-.017:.07+.12*(fold+1);
        box(x,top/2-.18,z,1.005,.36+top,1.005,(worn?[0x52404a,0x493b44,0x574249]:[0x372936,0x3c303a,0x46323b])[seed%3]!);
        if(!path&&fold>=.54){
          box(x,top+.09,z,.78,.19,.72,0x342632);
          if(seed%4===0)lamp.box(x,top+.19,z,.23,.037,.14,0xff8037);
        }
        if(!path&&(x*7+z*11)%13===0&&directions.some(([dx,dz])=>!deck.has((x+dx)+":"+(z+dz)))){
          box(x,.28,z,.27,.59,.27,0x382734);
          lamp.box(x,.64,z,.18,.19,.18,0xffb04a);
          box(x,.77,z,.33,.08,.33,0x614134);
        }
        continue;
      }
      box(x,-.087,z,1.01,.17,1.01,[0x354456,0x39495c,0x36495b][seed%3]!);
      if(seed%3===0)box(x+.17,.005,z-.12,.24,.02,.064,0x506276);
      if(!tiles.has(x+":"+z)){
        const h=.07+.21*Math.abs(Math.sin(.71*x+.28*z));
        box(x,h/2,z,.63,h,.72,0x314354);
        if(seed%7===0)lamp.box(x,h,z,.14,.07,.13,0x69c9ce);
      }
      continue;
    }
    if(river){
      if(!tiles.has(x+":"+z))continue;
      const width=1.62;
      if(hot){
        box(x,-.14,z,h?1:width,.26,h?width:1,seed%3?0x35303b:0x403944);
        for(const side of [-1,1]){
          const u=x+(h?0:.74*side),w=z+(h?.74*side:0);
          box(u,0,w,h?1:.16,.078,h?.16:1,0x635056);
          box(u,.059,w,.095,.046,.095,0xb88d66);
          lamp.box(u,-.23,w,h?.86:.17,.052,h?.17:.86,0xff6221);
          if((h?x:z)%4===0){
            box(u,.06,w,.17,.84,.17,0x332b35);
            lamp.box(u,.46,w,.15,.11,.15,0xffad45);
          }
        }
        continue;
      }
      box(x,-.21,z,h?1:width,.29,h?width:1,beam);
      for(const side of [-1,1]){
        box(x+(h?.25*side:0),-.052,z+(h?0:.25*side),h?.47:width,.12,h?width:.47,seed%3?0x786253:0x6a564c);
        const end=[-1,1].some(i=>{
          const key=(x+(h?i:0))+":"+(z+(h?0:i));
          return !river.has(key)||spurs.has(key);
        });
        if(end||(h?x:z)%4===0){
          const u=x+(h?0:.83*side),v=z+(h?.83*side:0);
          box(u,-.23,v,.16,1.21,.16,0x563a32);
          box(u,.37,v,.18,.06,.18,0xb68359);
          if(end){
            box(u,.19,v,.2,.082,.2,0x967351);
            lamp.box(u,.46,v,.12,.13,.12,0xe9c992);
          }
        }
      }
      continue;
    }
    box(x,-.24,z,1,.3,1,beam);
    if(drift){
      const stone=[0x51464e,0x584b51,0x605057,0x594b54];
      box(x,-.075,z,1.002,.15,1.002,stone[seed%4]!);
      for(let j=0;j<3;j++){
        const u=((seed*17+j*13)%29-14)*.029,v=((seed*11+j*7)%23-11)*.034;
        box(x+u,.003,z+v,.085+j*.043,.009,.057+j*.012,j===0?0x786155:0x473e48);
      }
    }else for(const side of [-1,1]){
      box(x+(h?.25*side:0),-.055,z+(h?0:.25*side),h?.462:1,.13,h?1:.462,boards[(seed+side+3)%3]!);
    }
    for(const [dx,dz] of directions){
      const u=x+dx,v=z+dz;
      if(deck.has(u+":"+v)||tiles.has(u+":"+v)||cells.some(c=>Math.abs(c.x-u)<=c.rx&&Math.abs(c.z-v)<=c.rz))continue;
      const px=x+dx*.36,pz=z+dz*.36;
      const along=dx?z:x;
      if(drift){
        const strip=(offset:number,y:number,width:number,height:number,color:number)=>
          box(px+dx*offset,y,pz+dz*offset,dx?width:1.002,height,dx?1.002:width,color);
        if(dz<0||dx>0){
          // A rusted pressure line and its smaller return pipe.
          strip(.09,.68,.21,.2,0x854b35);
          strip(-.018,.73,.023,.048,0xc47c4d);
          strip(.09,.94,.11,.11,0x625561);
          if(along%2===0){
            box(px,.68,pz,dx?.36:.13,.29,dx?.13:.36,0x39303d);
            box(px,.46,pz,.12,.92,.12,0x4c3c42);
          }
        }else{
          strip(-.13,.006,.39,.015,0x282433);
          strip(-.14,.018,.18,.012,0x394555);
          strip(-.36,.046,.08,.094,0x736064);
          if(along%4===0)for(let i=-3;i<=3;i++){
            box(px-dx*.14+dz*i*.144,.056,pz-dz*.14+dx*i*.144,
              dx?.44:.093,.065,dx?.093:.44,0x665b61);
          }
        }
        const w=.47+.21*Math.sin(along*1.54);
        box(px+dx*.36,.12,pz+dz*.36,dx?w:1,.29+seed%6*.08,dx?1:w,0x493d49);
        const chips=seed%7;
        if(chips<3)for(let j=0;j<=chips;j++){
          const inset=.42+.28*Math.sin(seed+j),shift=.32*Math.cos(seed+j*2);
          box(px-dx*inset+dz*shift,.029,pz-dz*inset+dx*shift,
            .08+j*.042,.067+j*.025,.11,j?0x765952:0x433745);
        }
      }
      if(drift&&(dz<0||dx)&&along%5===0){
        box(px,1.59,pz,.25,3.18,.25,0x75432e);
        for(const y of [.27,2.76])box(px,y,pz,.31,.19,.31,0x312832);
        box(px,3.15,pz,dx?.67:.42,.21,dx?.42:.67,0x955633);
        if(dx>0||dz<0){
          lamp.box(px-dx*.25,2.4,pz-dz*.25,.18,.32,.18,0xffbd65);
          for(const y of [2.21,2.59])box(px-dx*.25,y,pz-dz*.25,.26,.07,.26,0x433439);
        }
      }
      if(drift)continue;
      const span=1.45+.63*Math.sin(along*.64);
      box(px,-span/2-.33,pz,dx?.78:1.02,span,dx?1.02:.78,tree?0x673c23:hot?0x502d35:blue?0x325775:0x53404b);
      if(seed%4===0)box(px,-span-.41,pz,.52,.66,.52,tree?0x81412c:metal);
      const edge=(y:number,w:number,height:number,color:number)=>box(px,y,pz,dx?w:1,height,dx?1:w,color);
      edge(-.23,.31,.59,beam);
      edge(.07,.24,.09,metal);
      edge(tree?.52:.42,tree?.065:.105,.09,tree?0xe1b876:metal);
      if(!tree){
        edge(-.31,.32,.32,blue?0x354c68:hot?0x663832:0x57455a);
        edge(-.52,.28,.095,blue?0x5b8193:hot?0x975b41:0x766074);
        if(seed%3===1)box(px,-.78,pz,.25,.49,.22,blue?0x477697:0x563c49);
      }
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
  if(tree){
    const span=roots.toMesh(),positions=span.geometry.getAttribute("position");
    for(let i=0;i<positions.count;i++)positions.setY(i,positions.getY(i)+height(positions.getX(i),positions.getZ(i)));
    span.geometry.computeVertexNormals();
    root.add(span);
    const boughs=heartwood(rooms,height,deck);
    if(boughs)root.add(boughs);
  }
  root.add(lamp.toMesh({emissive:0xffe5af,emissiveIntensity:.47}));
  const sun=new T.DirectionalLight(0xfff2de,1.06);
  sun.position.set(4,12,8);
  root.add(mesh.toMesh({castShadow:true,receiveShadow:true}),new T.HemisphereLight(0xd4e3ff,0x997784,1.34),sun);
  const flow=tree?wetFork(root,rooms,height):undefined;
  const breeze=tree?cloudSea(root,rooms,height):undefined;
  const tracking={value:false};
  const prepare=(obj:T.Object3D)=>treeSightline(obj,tracking);
  if(tree)terrain.traverse(prepare);
  const update=(time:number,camera:Point,following=false)=>{
    tracking.value=following;
    flow?.(time);
    breeze?.(time);
    if(tree)terrain.position.y=-height(camera.x,camera.z);
    drift?.(time,camera);
    current?.(time,camera);
    lava?.(time);
    for(const c of cells){
      const dist=Math.hypot(c.x-camera.x,c.z-camera.z);
      const bay=c.r.site==="chimney";
      const summit=c.r.name==="天穹之巅"&&dist<126;
      if(!bay&&!summit&&dist>42&&c.group.children.length){dispose(c.group);c.tick=undefined}
      const behindWall=blue&&camera.z<=c.z-c.rz+1.3&&camera.z>c.z-c.rz-8&&Math.abs(camera.x-c.x)<c.rx+2;
      c.group.visible=bay||summit||dist<31;
      if(!c.group.visible)continue;
      if(!c.group.children.length){
        if(c.r.name==="天穹之巅"){
          c.tick=skyBloom(c.group,(u,v)=>{
            const x=c.x+(u-7)*c.rx/7,z=c.z+(v-5)*c.rz/5;
            let cap=Infinity;
            for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
              const a=Math.round(x)+i,b=Math.round(z)+j;
              if(deck.has(a+":"+b)||tiles.has(a+":"+b))cap=Math.min(cap,height(a,b)-c.group.position.y-.34);
            }
            return cap;
          });
        }else c.tick=bay?calderaShore(c.group):furnish(c.group,c.r,c.lanes,theme);
        if(tree)c.group.traverse(prepare);
      }
      for(const child of c.group.children){
        if(child.name==="river-backwall")child.visible=!behindWall;
        else if(child instanceof T.PointLight)child.visible=dist<14;
        else if(child instanceof T.Light)child.visible=false;
      }
      if(dist<19)c.tick?.(time);
    }
  };
  return Object.assign(update,{height});
}

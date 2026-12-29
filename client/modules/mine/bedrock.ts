import * as T from "../../vendor/three.module.min.js";
import {seededRand} from "../../engine/voxel-builder.ts";

type Chamber={x:number;z:number;rx:number;rz:number};

// Grow strata outwards from the union of rooms and tracks. A cell is
// generated only once even where several branches meet.
export function bedrock(root:T.Group,rooms:Chamber[],deck:Iterable<{x:number;z:number}>,river?:Map<string,number>,thermal=false){
  const flooded=!!river;
  const rand=seededRand(789);
  const queue:{x:number;z:number;depth:number}[]=[];
  const seen=new Set<string>();
  function push(x:number,z:number,depth:number){
    const key=x+":"+z;
    if(seen.has(key))return;
    seen.add(key);queue.push({x,z,depth});
  }
  for(const r of rooms)for(let x=-r.rx;x<=r.rx;x++)for(let z=-r.rz;z<=r.rz;z++)
    push(r.x+x,r.z+z,0);
  for(const p of deck)push(p.x,p.z,0);
  // Only the underside is visible: top-down cameras look through the roof.
  const ceiling=new T.InstancedMesh(new T.PlaneGeometry(1.025,1.025),
    new T.MeshBasicMaterial(),queue.length);
  const panel=new T.Matrix4().makeRotationX(Math.PI/2);
  queue.forEach(({x,z},i)=>{
    ceiling.setMatrixAt(i,panel.setPosition(x,4.95,z));
    ceiling.setColorAt(i,new T.Color((x+z*3)%5?0x201925:0x241d29));
  });
  root.add(ceiling);
  const floor=new Set(seen);
  if(river)for(const key of river.keys()){
    const [x,z]=key.split(":").map(Number);
    push(x!,z!,0);
  }
  const water:number[][]=[];
  const springs:number[][]=[];
  const heat=(x:number,z:number)=>Math.max(0,1-Math.abs(Math.sin(.29*x+.18*z)+.64*Math.cos(.43*z-.13*x)));
  const blocks:number[][]=[];
  const rim:{x:number;z:number;h:number}[]=[];
  const outside:string[]=[];
  const outline=(x:number,z:number)=>11+1.35*Math.sin(.31*x+.21*z)+.95*Math.cos(.5*z-.17*x);
  for(const {x,z,depth:d} of queue){
    if(d<13){
      push(x+1,z,d+1);push(x-1,z,d+1);push(x,z-1,d+1);push(x,z+1,d+1);
    }
    // Keep the bank facing the overhead camera low, including on bends.
    let bank=false;
    for(let j=1;j<=d+2&&!bank;j++)
      bank=floor.has((x+Math.round(j*.26))+":"+(z-j));
    const ridge=Math.sin(x*.48+z*.23)+.7*Math.cos(z*.67-x*.19);
    // Folds cut obliquely across the excavation, independent of grid distance.
    const fault=Math.sin(x*.84-z*.39+.75*ridge);
    const fold=.53*ridge+.54*fault+.18*rand();
    const depth=river?.get(x+":"+z)??0;
    const room=flooded&&rooms.find(r=>Math.abs(x-r.x)<r.rx&&Math.abs(z-r.z)<r.rz);
    const channel=depth>0;
    if(channel&&(!room||thermal))water.push([x,z,rand(),depth]);
    const h=channel?-1.72:room?-1.23:d===0?(flooded?-.07:-.56):bank?-.26+d*.15+fold*.49:
      Math.min(9,d*.81+fold*Math.min(d,2.3))-.23;
    const tone=d===0?.36:Math.max(.23,.85-d*.052)*(.91+fault*.13+rand()*.13);
    if(d>outline(x,z)){
      outside.push(x+":"+z);
      continue;
    }
    if(d>=8)rim.push({x,z,h});
    blocks.push([x,(h-5)/2,z,1.006,h+5,1.006,tone]);
    if(thermal&&d>0&&!bank&&d<6&&fault>.12){
      const rise=.6+1.7*fault;
      blocks.push([x,h+rise/2,z,.79,rise,.82,tone*.75],[x,h+rise,z,.8,.09,.83,tone*1.6]);
    }
    if(thermal&&channel&&depth<1.45&&!floor.has(x+":"+z)&&heat(x,z)>.78)
      springs.push([x,z]);
    if(channel&&depth<.84&&!floor.has(x+":"+z)&&fault>.05){
      const height=.25+.39*fold;
      blocks.push([x,-.6+height*.5,z,.76,height+.24,.93,.81]);
    }
    if(!d||channel)continue;
    const span=1.03+rand()*.39;
    blocks.push([x,h,z,span,.16+rand()*.22,1.12,tone*1.13]);
    if(fault>.25||rand()<.2){
      const rise=.19+rand()*(bank?.38:.95);
      blocks.push([x+.13,h+rise/2,z-.06,.54+rand()*.46,rise,.78,tone*.93]);
      blocks.push([x-.24,h+.13,z+.23,.44,.28,.65,tone*1.21]);
    }
  }
  const stone=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),blocks.length);
  const matrix=new T.Matrix4(),color=new T.Color();
  const ember=new T.Color(0xb34b26);
  blocks.forEach((p,i)=>{
    stone.setMatrixAt(i,matrix.makeScale(p[3]!,p[4]!,p[5]!).setPosition(p[0]!,p[1]!,p[2]!));
    if(thermal){
      const warmth=heat(p[0]!,p[2]!);
      color.setHex(i%5?0x39303e:0x49404d).lerp(ember,.32*warmth**4).multiplyScalar(p[6]!);
    }else color.setHex(flooded?(i%5?0x344860:0x405875):(i%5?0x514454:0x59484d)).multiplyScalar(p[6]!);
    stone.setColorAt(i,color);
  });
  stone.name="copper-bedrock";
  root.add(stone);
  for(const key of outside)seen.delete(key);
  cutaway(root,rim,seen,flooded&&!thermal);
  if(flooded){
    const surface=new T.InstancedMesh(new T.PlaneGeometry(1.002,1.002),new T.MeshLambertMaterial(),water.length);
    const foam=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),water.length);
    const rust=new T.Color(0x99341f),sulfur=new T.Color(0xffb435);
    water.forEach(([x=0,z=0,n=0,depth=0],i)=>{
      surface.setMatrixAt(i,matrix.makeRotationX(-Math.PI/2).setPosition(x,-.469,z));
      const warm=thermal?heat(x,z)*Math.max(0,1-depth*.21):0;
      if(thermal){
        color.setHex(0x123546).lerp(rust,Math.min(1,warm*2))
          .lerp(sulfur,Math.max(0,warm*2-1)).multiplyScalar(.84+n*.17);
      }else color.setHex(0x2086a1).multiplyScalar(.95-.09*Math.min(5,depth)+.07*Math.sin(x*.4+z*.8)+n*.05);
      surface.setColorAt(i,color);
      foam.setMatrixAt(i,matrix.makeScale(.1+.42*n,.013,.035).setPosition(x+n-.5,-.446,z+Math.sin(i)*.39));
      foam.setColorAt(i,color.setHex(thermal?(warm>.56?0xffce70:warm>.2?0xa85638:0x245366):(n>.95?0x66b6c6:0x235877)));
    });
    root.add(surface,foam);
    const steam=thermal?hotSprings(root,springs):undefined;
    return (time:number)=>{foam.position.x=.23*Math.sin(time*1.44);steam?.(time)};
  }

  const dust=new T.InstancedMesh(new T.BoxGeometry(.019,.019,.019),
    new T.MeshBasicMaterial({color:0xffdeaa,transparent:true,opacity:.38,depthWrite:false}),86);
  dust.frustumCulled=false;
  const grains=Array.from({length:dust.count},()=>[rand()*18,rand()*5,rand()*14,rand()*6] as const);
  root.add(dust);
  return (time:number,center:{x:number;z:number})=>{
    grains.forEach(([x,y,z,a],i)=>{
      const u=x+Math.sin(time*.57+a)*.32,v=z+Math.cos(time*.44+a)*.17;
      dust.setMatrixAt(i,matrix.makeTranslation(u+18*Math.round((center.x-u)/18),
        .2+(y+time*.09)%5,v+14*Math.round((center.z-v)/14)));
    });
    dust.instanceMatrix.needsUpdate=true;
  };
}

function hotSprings(root:T.Group,springs:number[][]){
  const rand=seededRand(804);
  const lips=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),springs.length*8);
  const vapor=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    color:0xffd7a0,transparent:true,opacity:.16,depthWrite:false
  }),springs.length*4);
  const m=new T.Matrix4();
  springs.forEach(([x=0,z=0],i)=>{
    for(let j=0;j<8;j++){
      const a=j*.7854,r=.32+rand()*.19,h=.08+rand()*.31;
      lips.setMatrixAt(i*8+j,m.makeScale(.33,h,.31).setPosition(x+r*Math.sin(a),-.49+h/2,z+r*Math.cos(a)));
      lips.setColorAt(i*8+j,new T.Color([0xae5522,0xe79731,0xffda79,0x743229][j%4]!));
    }
  });
  root.add(lips,vapor);
  vapor.frustumCulled=false;
  return (time:number)=>{
    springs.forEach(([x=0,z=0],i)=>{
      for(let j=0;j<4;j++){
        const a=(time*.58+i*.37+j*.25)%1,w=.58*Math.sin(Math.PI*a);
        vapor.setMatrixAt(i*4+j,m.makeScale(w,w*.85,w).setPosition(x+.45*a+.17*Math.sin(i+j+time),-.34+a*1.94,z+.19*Math.cos(j+i)));
      }
    });
    vapor.instanceMatrix.needsUpdate=true;
  };
}

// Follow the exposed cliff only. Bedding planes share world coordinates
// across corners, with occasional thin bands of pale mineral.
function cutaway(root:T.Group,rim:{x:number;z:number;h:number}[],solid:Set<string>,flooded:boolean){
  const rand=seededRand(271);
  const strata:{matrix:T.Matrix4;color:T.Color}[]=[];
  const front=new Map<number,number>();
  for(const {x,z,h} of rim){
    front.set(x,Math.max(front.get(x)??-Infinity,z));
    if(solid.has(x+1+":"+z)&&solid.has(x-1+":"+z)&&
       solid.has(x+":"+(z+1))&&solid.has(x+":"+(z-1)))continue;
    const tilt=.72*Math.sin(.17*x+.13*z)+.31*Math.cos(.34*x-.19*z);
    let top=h;
    for(const [level,blue,copper] of [[4,0x182438,0x39272a],[2,0x101a2c,0x261c23],[1.65,0x31445b,0x624139],
      [-.3,0x1a283d,0x402c2c],[-2,0x111c30,0x30212a],[-2.27,0x273850,0x543633],[-4,0x142036,0x32232a],
      [-6,0x0e1729,0x231922],[-8,0x0a101e,0x191119],[-10,0x080c16,0x100c11]] as const){
      const tint=flooded?blue:copper;
      const bottom=level+Math.round(tilt*(level<0?1.5:1)*4)*.25;
      if(bottom>=top)continue;
      const width=1.04+.23*rand();
      strata.push({matrix:new T.Matrix4().makeScale(width,top-bottom,width).setPosition(x,(top+bottom)/2,z),
        color:new T.Color(tint).multiplyScalar(.76+.35*rand())});
      top=bottom;
    }
  }
  function chip(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,angle=0){
    const matrix=new T.Matrix4().makeRotationZ(angle).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
    strata.push({matrix,color:new T.Color(tint)});
  }
  // Select a single sheltered straight section, never a playable entrance.
  const edge=[...front].sort(([a],[b])=>a-b);
  const gallery=edge.filter(([x,z])=>[-2,-1,1,2].every(dx=>front.get(x+dx)===z))
    .sort((a,b)=>b[1]-a[1])[0];
  let last=-Infinity;
  for(const [x,z] of edge){
    if(x-last<23||Math.abs(x-(gallery?.[0]??Infinity))<7||rand()>.19)continue;
    if(![-1,1].every(dx=>Math.abs((front.get(x+dx)??Infinity)-z)<=1))continue;
    last=x;
    const slope=rand()<.5?-.45:.45;
    for(let i=-8;i<=8;i++){
      const u=i*.19,v=front.get(x+Math.round(u));
      if(v===undefined||Math.abs(v-z)>1||rand()<.14)continue;
      const y=-2.8+Math.round((u*slope+rand()*.32)*6)/6;
      chip(x+u,y,v+.61,.26,.26+rand()*.21,.13,flooded?0x203e50:0x61382b);
      chip(x+u,y,v+.69,.16,.09+rand()*.16,.07,rand()<.22?(flooded?0x699fa5:0xdf995c):(flooded?0x386477:0x9d5636));
    }
  }
  if(gallery){
    const [x,z]=gallery;
    const face=z+.66;
    chip(x,-3.6,face,4.65,2.3,.1,0x050810);
    if(!flooded){
      chip(x-.35,-3.56,face+.07,3.8,.24,.16,0x85482f);
      chip(x-.35,-3.48,face+.12,3.8,.05,.09,0xb67147);
      for(const u of [-1.28,.54,1.43])chip(x+u,-3.56,face+.1,.11,.36,.22,0x594441);
    }
    for(const u of [-1.85,-.48,1.64]){
      chip(x+u,-3.62,face+.12,.19,2.15,.21,0x493737,u*.044);
      chip(x+u,-2.89,face+.18,.14,.74,.16,0x624739,u<0?-.72:.72);
      chip(x+u,-3.13,face+.24,.24,.15,.08,0x283040);
    }
    chip(x-.66,-2.53,face+.22,3.12,.24,.28,0x735240,-.035);
    chip(x+1.62,-2.73,face+.2,1.42,.24,.26,0x503937,.26);
    chip(x,-4.73,face+.16,4.87,.17,.5,0x222937);
    for(let i=0;i<48;i++){
      const u=rand()*4.5-2.25;
      chip(x+u,-4.55+Math.pow(Math.abs(u)/2.25,4)*rand()*2,face+.36,
        .25+rand()*.46,.2+rand()*.36,.42,i%3?(flooded?0x182236:0x2d2024):(flooded?0x26344a:0x493337),rand()-.5);
    }
    chip(x+.67,-4.1,face+.58,1.8,.16,.18,0x584133,-.43);
  }
  const cliff=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),strata.length);
  strata.forEach(({matrix,color},i)=>{cliff.setMatrixAt(i,matrix);cliff.setColorAt(i,color)});
  cliff.name=flooded?"river-cutaway":"copper-cutaway";
  root.add(cliff);
}

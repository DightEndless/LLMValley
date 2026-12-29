import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";
import type {MineRoom} from "./scene.ts";

export function cloudSea(root:T.Group,rooms:MineRoom[],height:(x:number,z:number)=>number){
  const sky=rooms.filter(r=>r.act==="树冠").map(r=>r.field!.room);
  if(!sky.length)return;
  const first=Math.min(...sky.map(c=>c.x)),last=Math.max(...sky.map(c=>c.x));
  const wood=new VoxelBuilder(),b=wood.box.bind(wood);
  const V=T.Vector3;
  function branch(points:T.Vector3[],radius:number){
    const path=new T.CatmullRomCurve3(points),n=Math.ceil(path.getLength());
    for(let i=0;i<=n;i++){
      const t=i/n,{x,y,z}=path.getPoint(t),r=radius*(1-.72*t);
      b(x,y,z,r*2,r*1.68,r*2,0x754127);
      b(x,y+r*.56,z,r*1.94,r*.72,r*1.81,0xb3753c);
      b(x,y+r*.9,z,r*1.86,r*.32,r*1.43,0x69943e);
      if(Math.sin(i*.36)>.24){
        for(const s of [-1,1]){
          const w=r*(1.2+.42*Math.cos(i*.67+s));
          b(x,y+r*.78,z+s*r,w,w*.92,w,0x438047);
          b(x,y+r*.78+w*.41,z+s*r,w*.97,w*.42,w*.92,0x84b63e);
          b(x,y+r*.78+w*.67,z+s*r,w*.63,w*.18,w*.7,0xbadc53);
        }
      }
    }
  }
  const stem=new V(first-19,3,26);
  branch([new V(first-43,-29,4),stem,...[0,19,43].map(d=>new V(first+d,height(first+d,30)-10,30+5*Math.sin(d*.14)))],5);
  for(const {x,z} of sky){
    const y=height(x,z);
    if(x<200){
      branch([new V(x-20,height(x-20,30)-10,30),new V(x-10,y-9,z),new V(x,y-3,z)],3.2);
      for(let j=0;j<18;j++){
        const a=j*2.4,r=4+2*Math.sin(j*17);
        const u=x+9*Math.cos(a),v=z+7*Math.sin(a),h=y-6+1.2*Math.cos(j*4);
        for(let k=-3;k<=3;k++){
          const w=r*Math.sqrt(1-(k/3.5)**2);
          b(u+k*r*.3,h,v,r*.32,w,w*1.8,0x245f40);
          b(u+k*r*.3,h+w*.44,v,r*.32,.99,w*1.72,0x52923d);
          b(u+k*r*.3,h+w*.44+.58,v,r*.32,.32,w*1.32,0x9fc448);
        }
      }
    }
  }
  root.add(wood.toMesh({receiveShadow:true}));
  const layers:T.Mesh[]=[];
  for(let layer=0;layer<3;layer++){
    const mesh=cloudBank(first,last,layer,height);
    root.add(mesh);layers.push(mesh);
  }
  return (t:number)=>layers.forEach((m,i)=>{m.position.x=(2+i)*Math.sin(t*(.017+i*.036)+i);});
}

// Merge overlapping billows before meshing: only the outer steps catch light.
function cloudBank(first:number,last:number,layer:number,height:(x:number,z:number)=>number){
  const far=layer===0,high=layer===2,rand=seededRand(1723+layer);
  const step=far?1.9:high?.51:1.04,dy=step*.62;
  const origin=first-(high?3:16),north=high?-6:-72;
  const nx=Math.ceil((last+48-origin)/step),nz=Math.ceil(((high?68:105)-north)/step);
  const top=new Float32Array(nx*nz).fill(-100),base=new Float32Array(nx*nz).fill(100);
  const space=far?24:high?19:26;
  for(let x=first;x<last+42;x+=space)for(let z=north;z<100;z+=space){
    const u=x+rand()*space*.88,w=z+rand()*space*.89;
    if(!far&&rand()<(high?.59:.39))continue;
    const floor=far?-22+4*rand():high?height(u,w)-8:-4+rand()*6;
    const radius=(far?18:high?3:8)*(.76+.48*rand());
    for(let k=0;k<10;k++){
      const a=k*2.4,d=radius*Math.sqrt(k/10);
      const cx=(u+1.35*d*Math.cos(a)-origin)/step,cz=(w+d*.72*Math.sin(a)-north)/step;
      const r=radius*(1-.065*k)*(.68+rand()*.39),rx=r*(high?1.7:1.23)/step,rz=r*(high?.57:.91)/step;
      const h=r*(high?.23:far?.52:.93)*(.68+rand()*.61);
      for(let i=Math.max(0,Math.ceil(cx-rx));i<=cx+rx&&i<nx;i++)
        for(let j=Math.max(0,Math.ceil(cz-rz));j<=cz+rz&&j<nz;j++){
          const q=1-((i-cx)/rx)**2-((j-cz)/rz)**2;
          if(q<=0)continue;
          const idx=i+j*nx,y=h*Math.sqrt(q);
          top[idx]=Math.max(top[idx]!,Math.round((floor+y)/dy)*dy);
          base[idx]=Math.min(base[idx]!,Math.floor((floor-y*.32)/dy)*dy);
        }
    }
  }
  const pos:number[]=[],col:number[]=[],idx:number[]=[];
  const palette=(far?[0x5587bc,0x6899ce,0x78a7d7,0x93bde1,0xb3d4ed]:[0x779ace,0x96b6dd,0xb9d8eb,0xe4f4ff,0xfffaec]).map(c=>new T.Color(c));
  function face(x:number,y:number,z:number,dx:number,dz:number,h:number,c:number){
    const start=pos.length/3,color=palette[c]!;
    pos.push(x,y,z,x+dx,y,z+dz,x+dx+(h?0:step),y+h,z+dz,x+(h?0:step),y+h,z);
    for(let j=0;j<4;j++)col.push(color.r,color.g,color.b);
    idx.push(start,start+1,start+2,start,start+2,start+3);
  }
  for(let k=0;k<top.length;k++){
    const y=top[k]!,low=base[k]!;
    if(y<=low)continue;
    const i=k%nx,j=Math.floor(k/nx),x=origin+i*step,z=north+j*step;
    const level=(n:number)=>n<0||n>=nx*nz?low:Math.max(low,top[n]!);
    const west=i?level(k-1):low,east=i<nx-1?level(k+1):low;
    const back=level(k-nx),front=level(k+nx);
    const sun=(east-west+.52*(back-front))/step;
    const shade=sun>1?4:sun< -1?2:3;
    face(x,y,z,0,step,0,shade);
    face(x,low,z,0,step,0,0);
    if(y>west)face(x,west,z,0,step,y-west,y-west>step*2?2:shade);
    if(y>east)face(x+step,east,z+step,0,-step,y-east,y-east>step*2?0:shade-1);
    if(y>front)face(x,front,z+step,step,0,y-front,y-front>step*2?1:shade-1);
    if(y>back)face(x+step,back,z,-step,0,y-back,y-back>step*2?1:shade-1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(col,3));
  geo.setIndex(idx);
  return new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false,fog:false}));
}

export function rainLeaf(group:T.Group){
  const leaf=new VoxelBuilder(),b=leaf.box.bind(leaf);
  for(let i=-23;i<=23;i++){
    const t=i/24,w=6.15*(1-t*t)**.6,x=7+i*.42;
    for(const s of [-1,1]){
      const curl=.13+.32*(.5+.5*Math.sin(i*.41+s));
      b(x,-.45,5+s*w*.5,.425,.89,w,0x54883c);
      b(x,-.73,5+s*w*.25,.425,1.29,w*.5,0x396e43);
      for(let k=0;k<7;k++){
        const stripe=(i-Math.round(k*k*.09)+24)%6;
        const color=k===6?0x74ac43:stripe===0?0xbdde65:stripe<3?0x9ac84a:0x90be48;
        b(x,-.08,5+s*w*(k+.5)/7,.42,.21,w/7,color);
        if(k>4)b(x,curl*(k-5)*.42,5+s*(w*(.97+.044*(k-5))),.425,curl+.05,.34,k===6?0xbdd957:0x79ad38);
      }
      if(i%6===0&&i<18)for(let j=0;j<13;j++){
        const u=j/13,z=5+s*u*w*.91,px=x+u*u*1.65;
        b(px,.044,z,.31-u*.13,.035,.46,0xd2e777);
        if(j===5||j===9)for(let a=1;a<6;a++)b(px+a*.19,.041,z+s*a*.13,.21,.024,.14,0xb7da66);
      }
    }
    b(x,.066,5,.43,.065,.27,0xe1df79);
  }
  for(let i=0;i<=20;i++){
    const t=i/20;
    b(3.65+2.46*t*t,4.31*t,2.28,.48,.52,.49,0x4d8538);
    b(3.78+2.46*t*t,4.31*t,2.54,.18,.51,.09,0x91bc42);
  }
  for(let i=0;i<12;i++){
    const a=i*2.4,x=3.67+Math.sin(a)*.8,z=2.3+Math.cos(a)*.69;
    b(x,.24,z,.76,.53,.75,0x58932e);
    b(x,.55,z,.58,.24,.57,0x8ac43f);
    if(i%3===0)b(x,.78,z,.27,.26,.29,0xfff4ba);
  }
  for(let j=-9;j<=9;j++){
    const w=2.46*Math.sqrt(1-j*j/86);
    b(7+j*.33,4.25-.09*j,1.85,.37,.22,w*2,0x639d39);
    b(7+j*.33,4.39-.09*j,1.85,.36,.17,w*1.86,0xa4cf50);
    b(7+j*.33,4.13-.09*j,1.85,.38,.13,.17,0xc0da61);
    for(const side of [-1,1]){
      b(7+j*.33,4.21-.09*j,1.85+side*w,.35,.27,.18,0x91bf38);
      if(j%3===0)for(let k=0;k<8;k++)b(7+j*.33+k*.056,4.2-.09*j-k*.006,1.85+side*w*k/8,.1,.16,w/7,0xcadc63);
    }
  }
  const dew=new VoxelBuilder();
  dew.box(9.97,3.02,1.85,.15,.73,.14,0x85edf8);
  dew.box(9.97,2.69,1.85,.38,.34,.38,0x85edf8);
  dew.box(9.97,2.46,1.85,.55,.33,.55,0x55cde9);
  dew.box(9.97,2.25,1.85,.32,.11,.32,0x28aada);
  dew.box(9.86,2.58,2.13,.14,.16,.07,0xffffff);
  const drop=dew.toMesh({emissive:0x76dbff,emissiveIntensity:.43});
  group.add(leaf.toMesh({receiveShadow:true}),drop);
  return (t:number)=>{drop.position.y=.055*Math.sin(t*2)};
}


// Keep the centre clear for the wisp and falcon encounters.
export function weatherIsland(group:T.Group,rain:boolean){
  const land=new VoxelBuilder(),fx=new VoxelBuilder(),rand=seededRand(rain?92:93);
  const b=land.box.bind(land),f=fx.box.bind(fx);
  const palette=rain?[0x79a58d,0x82ac94,0x74a18b,0x8cb59c]:[0x716c84,0x78738b,0x80798f,0x68667e];
  for(let i=-16;i<=16;i++)for(let j=-13;j<=13;j++){
    const x=7+i*.5,z=5+j*.5;
    const fault=i-2-Math.round(.35*(j-7)+Math.sin(j*.84));
    const r=rain?Math.max(Math.abs(i)/15,Math.abs(j)/12,(Math.abs(i)+Math.abs(j))/24):
      Math.hypot(i/16,j/13)+.064*Math.sin(i*.8+j*.3)+.055*Math.sin(j*.87);
    if(r>1.02)continue;
    const pool=rain&&(Math.hypot((x-9.6)/3.08,(z-2)/2.07)<1||
      (Math.abs(i)>10&&Math.abs(j)>3)||j>=8&&Math.abs(i)>3||j< -8);
    const depth=1+(1-r)*3+rand()*.85;
    if(!rain&&j>=8&&Math.abs(fault)<=(j-7)/3)continue;
    const lift=rain?0:j>=8?Math.min(.58,(j-7)*.14)*Math.max(0,1-Math.abs(fault)*.085)*(fault>0?1:-1):
      j< -6?Math.max(0,(-j-6)*.24+.44*Math.sin(i*.63+j*.32)):0;
    if(!rain&&j>=8&&fault===1+Math.floor((j-7)/3)){
      b(x-Math.sign(fault)*.25,lift-.47,z,.045,.83,.39,0x78588a);
      f(x-Math.sign(fault)*.28,lift-.28,z,.045,.5,.08,0xb595ff);
    }
    b(x,lift-depth/2-.14,z,.501,depth,.501,rain?0x485e62:0x403d55);
    const rim=r>.85;
    b(x,lift-.24,z,.502,.42,.502,rain?0x527869:0x554f69);
    if(rain&&!pool){
      const edge=Math.abs(i)===10||j===7;
      b(x,-.054,z,.48,.12,.48,edge?0xb5be96:palette[Math.floor(rand()*4)]);
    }else{
      b(x,lift-.055,z,.5,.12,.5,pool?0x53b6ca:palette[Math.floor(rand()*4)]);
    }
    if(pool&&rand()<.32)b(x,.014,z,.39,.016,.055,0xb0f2ee);
    if(rim&&Math.abs(j)>6&&rand()<.59){
      const h=rand()*.46;
      b(x,lift+h/2,z,.5,h,.5,rain?0x609155:0x544d67);
      b(x,lift+h,z,.5,.06,.5,rain?0x9ac65e:0x93869e);
      if(!rain)b(x,lift-.71,z,.53,.16,.53,0x685675);
    }
  }
  if(rain){
    // Broken balustrades and spillways frame the surviving pavement.
    for(const side of [-1,1]){
      const x=7+side*6.55;
      for(const z of [1,2.5,8,9.5]){
        b(x,.48,z,.38,1,.38,0x647c76);
        b(x,.98,z,.53,.14,.53,0xd2d6ad);
        b(x,1.11,z,.32,.16,.32,0x8caa74);
        if(z===1||z===8)for(const y of [.36,.73])b(x,y,z+.75,.2,.16,1.5,0x9ab29d);
      }
      for(let k=0;k<6;k++){
        const a=7+side*(2.7+k*.5),h=2.7+rand()*2;
        b(a,-h/2,11.23,.5,h,.21,0x54b6cb);
        b(a,-h/2,11.35,.1,h,.04,0xacebf0);
        b(a,.012,11,.5,.04,.52,0xacebf0);
      }
      for(let k=0;k<14;k++){
        const a=7+side*(2.2+rand()*3.1),z=9.15+rand()*1.34;
        b(a,.036,z,.42,.064,.32,0x45875e);
        b(a,.04,z,.3,.07,.45,0x5b9e59);
        if(k%4===0){
          b(a,.13,z,.23,.12,.23,0xff9ca6);
          b(a,.22,z,.13,.08,.13,0xffedb4);
        }
      }
    }
    // A fragment of a tiled veranda. The middle of the gutter has fallen away.
    for(const x of [2.6,7.25]){
      b(x,1.52,1.55,.36,3.1,.38,0x744731);
      b(x,.28,1.55,.62,.57,.64,0x505565);
      for(const y of [.63,2.61,2.84])b(x,y,1.55,.49,.11,.52,0xbb7844);
      for(const s of [-1,1])for(let k=0;k<6;k++)b(x+s*k*.12,2.31+k*.12,1.55,.23,.21,.24,0x956039);
    }
    b(4.9,3,1.55,6.46,.3,.42,0x603526);
    for(let i=0;i<22;i++){
      const x=1.48+i*.32;
      for(let k=0;k<9;k++){
        if(k>6&&(i===2||i===15||i===16||i===21))break;
        const y=3.69-k*.112+.38*(Math.abs(i-10.5)/10.5)**5,z=.15+k*.34;
        b(x,y-.12,z,.32,.19,.45,0x754631);
        b(x,y,z,.32,.16,.42,rand()<.23?0x527582:0x365568);
        b(x-.13,y+.08,z,.09,.12,.41,0x60848b);
        if(k===8&&rand()<.47)b(x,y+.1,z+.12,.31,.12,.32,0x98b44d);
      }
      if(i<4||i>17){
        const length=3+Math.floor(rand()*9);
        for(let n=0;n<length;n++){
          const y=2.86+.38*(Math.abs(i-10.5)/10.5)**5-n*.119;
          b(x,y,3.13,.065,.15,.064,0x426f49);
          if(n%2===0)b(x+(n%4?.07:-.07),y,3.15,.16,.132,.12,n%4?0x79a34d:0xa6c561);
        }
      }
      f(x,rand()*.31,2.98,.035,.13+rand()*.16,.035,0xb9faff);
    }
    for(let i=0;i<5;i++){
      const x=2.22+i*1.09,z=2.91+.13*Math.sin(i*2),h=[.87,1.31,.66,1.09,.79][i];
      for(let k=0;k<6;k++){
        const w=[.51,.7,.83,.83,.72,.54][k];
        b(x,(k+.5)*h/6,z,w,h/6,w,k===3?0xf3b878:i%2?0x9f5139:0xc87046);
      }
      b(x,h,z,.67,.12,.67,0x753929);
      b(x,h+.066,z,.5,.025,.5,0x7bdfef);
      b(x-.07,h+.084,z,.23,.018,.05,0xffffff);
    }
    for(const side of [-1,1])for(let i=0;i<17;i++){
      const x=side<0?1.72+rand()*1.3:10.65+rand()*1.24,z=2.26+rand()*1.45,h=.32+rand()*.65;
      b(x,h/2,z,.07,h,.07,0x66833b);
      if(i%3===0)b(x,h,z,.12,.28,.12,0xcb8c44);
    }
    for(let i=0;i<14;i++){
      const x=2.3+rand()*8,z=4+rand()*3.7;
      b(x,.018,z,.55,.02,.23,0x729c99);
      b(x-.09,.033,z,.24,.01,.04,0xabcac2);
    }
    const canopy=new VoxelBuilder();
    for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++){
      const r=Math.hypot(i,j);
      if(r>7.5)continue;
      canopy.box(i*.18,.09+r*r*.012,j*.18,.19,.14,.19,r>6.6?0xffcb76:Math.cos(4*Math.atan2(i,j))>0?0xdb4441:0xff8060);
    }
    canopy.box(0,1,0,.1,1.83,.1,0x66352a);
    canopy.box(.14,1.92,0,.39,.12,.12,0xe19237);
    canopy.box(.3,1.82,0,.11,.21,.12,0xe19237);
    const umbrella=canopy.toMesh(),shower=fx.toMesh({emissive:0x9cdfff,emissiveIntensity:.6});
    const curtains=[shower,shower.clone(),shower.clone(),shower.clone()];
    group.add(land.toMesh({receiveShadow:true}),umbrella,...curtains);
    umbrella.position.set(9.65,.03,2.16);
    umbrella.rotation.z=.14;
    return (t:number)=>{
      umbrella.rotation.y=t*.43;
      umbrella.position.y=.045+.028*Math.sin(t*2);
      curtains.forEach((sheet,i)=>{
        const u=(t*1.72+i/4)%1;
        sheet.position.y=2.56-u*1.89;
        sheet.scale.y=Math.min(1,u*12,(1-u)*12);
      });
    };
  }
  // Exposed heartwood, forked like the lightning scar across the slate.
  function limb(x:number,y:number,z:number,dx:number,dy:number,dz:number,w:number){
    const steps=Math.ceil(Math.hypot(dx,dy,dz)*6);
    for(let i=0;i<=steps;i++){
      const t=i/steps,bend=Math.sin(Math.PI*t)*Math.min(.34,w*.36);
      const a=x+t*dx+bend*Math.sign(dx),h=y+t*dy-bend*.78,c=z+t*dz,d=w*(1-.78*t);
      b(a,h,c,d,.36,d,0x382639);
      b(a-d*.21,h,c+d*.47,d*.19,.34,d*.12,0x72414a);
      if(d>.42)f(a+d*.14+.063*Math.sin(i*.71),h,c+d*.51,.075,.26,.065,0x9ca5ff);
    }
  }
  limb(5.1,.1,1.68,-1.75,5.43,-.33,1.83);
  limb(4.1,2.65,1.45,-2.58,1.63,.21,.87);
  limb(5.9,.1,1.68,2.11,3.53,.19,1.49);
  limb(7.38,2.51,1.79,2.31,.48,-.48,.69);
  limb(7.9,3.37,1.83,-.1,1.36,.1,.42);
  limb(2.35,3.19,1.55,-.25,1.49,-.21,.42);
  limb(2.18,4.13,1.45,-.82,.26,0,.23);
  limb(3.57,4.23,1.4,.82,.81,.12,.46);
  limb(8.85,2.52,1.55,.29,1.19,.13,.38);
  limb(9.55,2.94,1.33,1.06,.83,0,.31);
  limb(6.73,1.09,1.74,1.79,.38,.12,.48);
  for(const side of [-1,1])for(let i=0;i<25;i++){
    const u=i/24,x=5.5+side*u*3.42,z=1.72+u*1.62+.19*Math.sin(u*8),w=.94-.8*u;
    b(x,w*.32,z,w,w,w,0x382639);
    b(x,w*.82,z,w*.45,.044,w*.29,0x754555);
  }
  for(let i=0;i<31;i++){
    const x=i%2?10.34+rand()*2.21:1.64+rand()*1.58,z=2.17+rand()*1.56,h=.23+rand()**2*1.28;
    b(x,h/2,z,.44,h,.48,0x494359);
    b(x,h,z,.44,.074,.48,0x8f829e);
  }
  const points=[[3.35,5.48],[4.83,5.98],[4.49,5.48],[6.55,5.89],[5.84,5.21],[7.83,4.73]];
  for(let k=1;k<points.length;k++){
    const [x,y]=points[k-1],[a,h]=points[k],n=Math.ceil(Math.hypot(a-x,h-y)*13);
    for(let j=0;j<=n;j++){
      const u=j/n;
      f(x+(a-x)*u,y+(h-y)*u,1.35+.115*(k-1+u),.106,.112,.09,0xe6edff);
    }
  }
  for(let i=0;i<44;i++){
    const z=2+i*.155,x=5.51+i*.061+.2*Math.sin(i*.49);
    b(x,.022,z,.35,.03,.25,0x30253c);
    if(i%9===4)for(let j=0;j<14;j++){
      const a=x+(i%2?1:-1)*j*.173,c=z+j*.077+.09*Math.sin(j);
      b(a,.025,c,.23,.032,.21-j*.009,0x3a2a3d);
      if(j<8)f(a,.049,c,.2,.014,.054,0x9581ff);
    }
  }
  const arc=fx.toMesh({emissive:0x7250ff,emissiveIntensity:1});
  group.add(land.toMesh({receiveShadow:true}),arc);
  const glow=arc.material as T.MeshStandardMaterial;
  return (t:number)=>{glow.emissiveIntensity=.38+1.48*Math.pow(.5+.5*Math.sin(t*3),8)};
}
export function skyBloom(group:T.Group,clearance:(x:number,z:number)=>number){
  const flower=new VoxelBuilder(),b=flower.box.bind(flower);
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    for(let k=0;k<19;k++){
      const t=k/18,r=4+t*(j%2?6:8.7),w=.39+1.74*Math.sin(t*Math.PI)**.65;
      const y=-1.16+t*t*(j%2?1.4:2.1)-.78*t*Math.sin(a);
      for(let m=-3;m<=3;m++){
        const side=w*m/3,x=7+r*Math.cos(a)-side*Math.sin(a),z=5+.92*(r*Math.sin(a)+side*Math.cos(a));
        const h=Math.min(clearance(x,z),y+(.26+.49*t)*(m/3)**2+.06*(j%2)+.27*Math.sin(j*4)*t*t);
        b(x,h-.41,z,.84,.77,.84,t<.4?0xb95d61:0xe78783);
        b(x,h,z,.85,.26,.85,k===18?0xffdb83:k<6?0xff984e:k<11?0xffbc84:Math.abs(m)===3?0xffc5c1:0xfff7df);
        if(m===0)b(x,h+.14,z,.51,.063,.51,k<11?0xffcb71:0xffe7ba);
      }
    }
  }
  for(let j=-20;j<=20;j++){
    const w=14*Math.sqrt(1-(j/21)**2);
    b(7,-.55,5+j*.25,w,1.1,.26,0xe7a34a);
    b(7,.008,5+j*.25,w*.89,.02,.26,0xffd16b);
    b(7,.022,5+j*.216,w*.72,.016,.23,0xffdf89);
  }
  const pollen=new VoxelBuilder();
  for(let j=0;j<35;j++){
    const a=j*2.4,r=5.63+.47*Math.sin(j*4),h=.51+.82*(1+Math.sin(j*1.74));
    if(Math.sin(a)>-.36)continue;
    for(let k=0;k<12;k++){
      const t=k/11,d=r+.71*t*t,x=7+d*Math.cos(a),z=5+.71*d*Math.sin(a);
      if(Number.isFinite(clearance(x,z)))break;
      b(x,t*h,z,.127,.21,.127,0xffb339);
      if(k===11){
        b(x,h,z,.38,.36,.39,0xf38633);
        b(x,h+.15,z,.31,.21,.31,0xffec88);
      }
    }
  }
  for(let i=0;i<320;i++){
    const a=i*2.4,r=.44+Math.sqrt(i/319)*6.17;
    b(7+r*Math.cos(a),.052,5+r*.72*Math.sin(a),.22,.06,.22,r<4.7?0xf5bb52:0xd48a32);
    if(i%7===0)pollen.box(7+r*Math.cos(a),i%9*.55,5+r*Math.sin(a),.072,.09,.072,0xfff6a3);
  }
  const dust=pollen.toMesh({emissive:0xffd554,emissiveIntensity:1});
  group.add(flower.toMesh({receiveShadow:true}),dust);
  return (t:number)=>{dust.position.y=.5+.48*Math.sin(t*.65);dust.position.x=.46*Math.cos(t*.62)};
}

import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";

type Cell={x:number;z:number;rx:number;rz:number;r:{site:string}};
export function trench(cells:Cell[],deck:Iterable<{x:number;z:number}>){
  const sea=new Map<string,number>();
  function basin(x:number,z:number,a:number,b:number){
    for(let i=-a-2;i<=a+2;i++)for(let j=-b-2;j<=b+2;j++){
      const u=x+i,v=z+j,key=u+":"+v;
      const depth=(1-Math.hypot(i/a,j/b))*Math.min(a,b)+
        Math.sin(.44*u+.21*v)+.66*Math.cos(.57*v-.31*u);
      if(depth>0)sea.set(key,Math.max(depth,sea.get(key)??0));
    }
  }
  const at=(id:string)=>cells.find(c=>c.r.site===id);
  for(const c of cells){
    if(c.r.site==="chimney")basin(c.x,c.z-10,29,19);
    else if(["vent","bath","shrimp","pearl","reef","tide","eel"].includes(c.r.site))
      basin(c.x,c.z,c.rx+2,c.rz+1);
    else if(["snail","steam","arch"].includes(c.r.site))basin(c.x,c.z,c.rx+3,c.rz+2);
  }
  // The volcanic fissures follow the landmarks, not the rectangular walking grid.
  function flow(points:{x:number;z:number}[],width:number){
    for(let i=1;i<points.length;i++){
      const a=points[i-1]!,b=points[i]!,dx=b.x-a.x,dz=b.z-a.z,n=Math.ceil(Math.hypot(dx,dz));
      for(let j=0;j<=n;j+=2){
        const t=j/n,bend=Math.sin(t*Math.PI)*(4*Math.sin(i*3.7)+2*Math.sin(t*7));
        const x=Math.round(a.x+dx*t-bend*dz/n),z=Math.round(a.z+dz*t+bend*dx/n);
        const w=width+.8*Math.cos(.24*x+.13*z);
        for(let u=-7;u<=7;u++)for(let v=-7;v<=7;v++){
          const depth=w-Math.hypot(u,v)+.49*Math.sin(.76*(x+u)+.51*(z+v));
          const key=(x+u)+":"+(z+v);
          if(depth>0)sea.set(key,Math.max(depth,sea.get(key)??0));
        }
      }
    }
  }
  const gold=at("gold"),arch=at("arch"),bay=at("chimney"),steam=at("steam");
  if(gold&&arch&&bay&&steam){
    flow([{x:gold.x-28,z:gold.z+6},{x:gold.x-6,z:gold.z+5},
      {x:arch.x+3,z:arch.z-5},{x:bay.x+15,z:bay.z+24},{x:bay.x+6,z:bay.z+7}],4.3);
    flow([gold,steam,{x:bay.x-10,z:bay.z+15}],2.45);
    for(const c of cells)if(c.r.site==="snail"||c.r.site==="flute")flow([c,arch],1.85);
  }
  // Landings widen on cooled ground instead of exposing a three-tile square road.
  for(const {x,z} of deck)if(sea.has(x+":"+z)&&sea.get(x+":"+z)!<.42)sea.delete(x+":"+z);
  return sea;
}

export function thermalLandmark(g:T.Group,site:string,v:VoxelBuilder,rush=false){
  const rand=seededRand(site==="arch"?93:site==="gold"?65:21);
  const b=v.box.bind(v),glow=new VoxelBuilder(),lit=glow.box.bind(glow);
  const station=site==="vent",garden=site==="gold";
  const reef=site==="reef",bath=site==="bath",steam=site==="steam";
  const vents:number[][]=[];
  for(let i=0;i<14;i++)for(let j=0;j<10;j++){
    const x=i+.5,z=j+.5;
    if(Math.abs(i-6.5)>3.5+rand()*2&&Math.abs(j-4.5)>2.5)continue;
    if(!station&&j>=8&&Math.abs(i-6.5)>1&&Math.sin(i*.95+j*.42)>.15)continue;
    const timber=station||(!garden&&Math.abs(j-4.5)<1);
    if((bath||reef||site==="tide")&&j<4&&i>=2&&i<12)continue;
    b(x,-.69,z,1,1.2,1,0x1a2639);
    if(timber)for(let k=-1;k<=1;k++){
      b(x,-.059,z+k/3,.986,.12,.315,rand()<.5?0x674844:0x80594a);
      if(k===0)b(x+.38,.002,z,.05,.012,.05,0x382e37);
    }else{
      b(x,-.084,z,.995,.16,.997,rand()>.55?0x514043:0x42343a);
      b(x+rand()*.6-.3,.002,z+rand()*.6-.3,.12+rand()*.19,.012,.06,0x516177);
    }
  }
  for(const s of [-1,1]){
    for(let i=0;i<28;i++){
      const x=7+s*(4.4+rand()*2.9),z=rand()*9.3;
      const h=.1+rand()**2*Math.max(.42,4.7-z*.68);
      b(x,h/2-.48,z,.89,h+.96,.85,0x342530);
      b(x,h,z,.91,.1,.87,0x6c4540);
      if(i%4===0){
        lit(x,h+.07,z,.27,.05,.13,0xff9c35);
        for(let k=0;k<h*5;k++)
          lit(x+.1*Math.sin(k*.92),h-.12-k*.2,z+.43,.12,.21,.04,k%3?0xef5315:0xffae32);
      }
    }
    for(let i=0;i<(garden?7:station||site==="arch"?3:0);i++){
      const x=7+s*(3.7+rand()*2.3),z=i%2?7+rand():1+rand()*2;
      b(x,-.26,z,1.1,.68,1.1,0x273549);
      for(let j=0;j<11;j++){
        const u=x+rand()*.85-.43,w=z+rand()*.8-.4,h=.22+rand()*.68;
        b(u,h/2,w,.092,h,.1,0xe9dbb8);
        b(u,h,w,.13,.14,.13,0xad3331);
        lit(u,h+.09,w,.08,.06,.08,0xff7654);
      }
    }
  }
  for(let i=0;i<42;i++){
    const x=rand()*13+.5,z=9.7+rand()*1.3;
    if(Math.abs(x-7)<1.65)continue;
    const h=rand()*.46-.34;
    b(x,h-.51,z,.77,1,.72,0x1b2c40);
    b(x,h,z,.78,.08,.73,i%3?0x33475a:0x466375);
    if(i%4===0)lit(x,h+.05,z,.19,.04,.09,0xffac43);
  }
  if(station){
    for(const x of [3,5.35,8.65,11]){
      b(x,-.24,9.84,.28,1.48,.29,0x49353a);
      b(x,.39,9.84,.32,.12,.33,0xb07540);
      if(x===3||x===11)b(x+Math.sign(7-x)*1.16,.3,9.84,2.34,.13,.15,0x724439);
    }
    for(const x of [3,11]){
      b(x,1.55,2,.37,3.1,.44,0x283b4b);
      for(const y of [.3,2.56,3])b(x,y,2,.49,.17,.56,0xc48149);
      b(x,2.16,2.33,.4,.66,.41,0x332c32);
      lit(x,2.16,2.4,.33,.47,.43,0xffd180);
      for(let k=0;k<3;k++){
        const u=x+(x<7?-1:1)*(.66+k*.36),h=3.6-k*.67;
        b(u,h/2,1,.31,h,.32,0xb46943);
        for(const y of [.5,h-.21])b(u,y,1,.39,.14,.41,0x485562);
      }
    }
    for(let i=0;i<13;i++){
      const z=1.65+(i-6)*.31,y=3.72-Math.abs(i-6)*.116;
      b(7,y,z,9.68,.19,.34,i%3?0x22616a:0x327178);
      for(const x of [2.16,11.84])b(x,y,z,.15,.23,.34,0xb97749);
    }
    b(7,2.88,3.39,9.82,.23,.21,0x473336);
    b(7,2.53,3.46,2.7,.64,.14,0x183143);
    for(const x of [6.5,7,7.5])for(let k=0;k<4;k++)lit(x+.07*Math.sin(k*2),2.37+k*.105,3.55,.12,.11,.05,0xffda88);
    for(const x of [4.7,9.3]){
      for(const dx of [-.84,.84])b(x+dx,.25,2,.13,.5,.71,0x232c38);
      for(let i=0;i<4;i++)b(x,.53,1.68+i*.21,2.15,.12,.19,0xaf6641);
      for(let i=0;i<3;i++)b(x,.73+i*.19,1.64,2.15,.16,.12,0x89503a);
    }
  }else if(garden){
    for(const [x,z,h] of [[1.8,1,3],[3.12,1.4,2],[10.8,1,4],[12.1,2,2.25],[2,7.6,1.3]] as const){
      for(let j=0;j<h*8;j++){
        const w=1.45-.77*j/(h*8)+rand()*.16;
        b(x,j/8,z,w,.14,w,j%5?0x303344:0x765436);
        if(j%3===0)lit(x+.21*Math.sin(j),j/8,z+w/2,.24,.08,.04,0xf39839);
      }
      lit(x,h,z,.59,.08,.59,0xffb941);
      vents.push([x,h,z]);
    }
  }else if(site==="arch"){
    whaleBones(v);
  }
  const animate=reef||bath||steam||garden?ecology(g,v,glow,site,rush):
    station||site==="arch"?undefined:geology(g,v,glow,site,rush);
  g.add(v.toMesh(),glow.toMesh({emissive:0xffbd74,emissiveIntensity:.48}));
  const sources=bath?[[4,2],[9,2]]:station?[[1.7,7.3],[11.9,3.1]]:garden?[[2,7.6],[10.8,1.6]]:[[1.7,3.4],[11.8,7.5]];
  for(const [x=0,z=0] of sources){
    const heat=new T.PointLight(bath||reef?0x56ebdd:0xff6819,19,6);
    heat.position.set(x,1.12,z);g.add(heat);
  }
  const mist=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    color:0xffddab,transparent:true,opacity:.105,depthWrite:false
  }),24);
  mist.visible=station||garden||bath||site==="arch";
  mist.frustumCulled=false;
  g.add(mist);
  const light=new T.PointLight(station?0xffaa59:garden?0xff832e:0xffac5f,22,8);
  light.position.set(7,2.52,3.8);g.add(light);
  const plume=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),96);
  plume.name="thermal-drift";
  const matrix=new T.Matrix4();
  const motes=Array.from({length:plume.count},(_,i)=>{
    const smoke=garden&&i<62;
    const [x=0,y=0,z=0]=smoke?vents[i%vents.length]!:[rand()*14,0,rand()*9];
    plume.setColorAt(i,new T.Color(smoke?(i%4?0x39222a:0x644039):0xffca76));
    return {x,y,z,smoke,phase:rand(),offset:rand()-.5};
  });
  g.add(plume);
  return (t:number)=>{
    animate?.(t);
    for(let i=0;i<mist.count;i++){
      const [x=0,z=0]=sources[i%2]!;
      const a=(t*.38+i*.137)%1,w=.72*Math.sin(a*Math.PI);
      mist.setMatrixAt(i,matrix.makeScale(w,w*.73,w).setPosition(
        x+.42*Math.sin(i*4)+a*.49,.22+a*2.55,z+.36*Math.cos(i*7+a)));
    }
    mist.instanceMatrix.needsUpdate=true;
    motes.forEach(({x,y,z,smoke,phase,offset},i)=>{
      const a=(phase+t*(smoke?.47:.17))%1,size=(smoke?.36:.038)*Math.sin(a*Math.PI);
      plume.setMatrixAt(i,matrix.makeScale(size,size*1.3,size).setPosition(
        x+a*offset+.21*Math.sin(a*6+i),y+a*(smoke?2.4:4),z+offset*a));
    });
    plume.instanceMatrix.needsUpdate=true;
  };
}

function geology(g:T.Group,v:VoxelBuilder,glow:VoxelBuilder,site:string,rush:boolean){
  const rand=seededRand(751),b=v.box.bind(v),lit=glow.box.bind(glow);
  if(site==="tide"){
    const level=rush?-.04:-.36;
    b(7,level-.3,2,10,.6,4,0x166478);
    b(7,-.47,2.61,7.42,.9,1.43,0x384452);
    for(const x of [2.85,11.15]){
      b(x,1.82,1.62,1.15,4.25,1.21,0x324455);
      for(let j=0;j<6;j++){
        b(x,j*.69,1.62,1.32,.17,1.33,j<2?0xc0b79a:0x885338);
        for(const s of [-1,1])b(x+s*.39,j*.69,2.31,.09,.09,.09,0xdbac72);
      }
      b(x,1.79,2.27,.26,2.79,.11,0x192838);
      for(let j=0;j<13;j++)b(x,.54+j*.21,2.35,j%3?.1:.24,.054,.04,0xffdf9c);
      lit(x,3.85,2.16,.44,.49,.4,rush?0xff2712:0x71ffdc);
    }
    b(7,3.54,1.59,9.8,.51,.91,0x344053);
    for(let i=0;i<20;i++)b(3.2+i*.4,3.54,2.06,.35,.22,.04,i%2?0xd58c31:0x1a2432);
    for(let j=0;j<9;j++){
      const y=(rush?.07:2.54)+j*.325;
      b(7,y,1.54,7.33,.31,.38,j%2?0x35717a:0x31636a);
      for(const x of [3.67,5.9,8.1,10.33])b(x,y,1.76,.16,.325,.12,0x9d5835);
    }
    const foam=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0x87d9d5}),72);
    const m=new T.Matrix4();foam.frustumCulled=false;g.add(foam);
    return (t:number)=>{
      for(let i=0;i<72;i++){
        const a=(i*.618+t*(rush?.84:.26))%1;
        foam.setMatrixAt(i,m.makeScale(.24,.033,.085).setPosition(3.5+i%18*.41+.14*Math.sin(i),level+.023+.03*Math.sin(a*8),3.36+a*.6));
      }
      foam.instanceMatrix.needsUpdate=true;
    };
  }
  if(site==="shelf"){
    for(let j=0;j<9;j++)for(let i=0;i<25;i++){
      const x=1+i*.5,z=3.34-j*.39+.35*Math.sin(x*1.15+j*.24);
      if(Math.abs(x-7)<1.45+.34*Math.cos(j))continue;
      const y=.22+j*.28+Math.round(Math.cos(.56*x)*2)*.13-.09*Math.abs(x-7);
      if(y<.07)continue;
      b(x,y*.5-.15,z,.53,y+.3,.84,j%2?0xad6149:0x874938);
      b(x,y,z,.54,.08+rand()*.08,.86,rand()<.42?0xcfb6a5:0xf6e4ca);
      if(rand()<.24)b(x+.08,y+.16,z,.18,.24,.19,0xfff8eb);
    }
    for(let i=0;i<120;i++){
      const x=rand()*12+1,z=3.5+rand()**2*4;
      b(x,.014,z,.05+rand()*.1,.032,.08,0xecd9c0);
    }
    for(const s of [-1,1])for(let j=0;j<16;j++){
      const h=.22+rand()**2*.93,x=7+s*(3.8+rand()*1.5),z=6.9+rand();
      b(x,h/2,z,.26,h,.24,0xd3b5ab);
      b(x,h,z,.23,.1,.24,0xfff6df);
    }
    return;
  }
  for(let i=0;i<33;i++){
    const x=.65+i*.4,z=1.37+.64*Math.sin(x*.62),h=1.62+Math.cos(x*.97)+rand()*.93;
    for(let j=0;j<6;j++){
      b(x+j*.094,h*(j+.5)/6,z-j*.11,.67,h/6+.02,1.93-j*.13,
        [0x462838,0x62353a,0x93503a,0x643541,0x4c3042,0x33293b][j]!);
    }
  }
  // Sheltered rest stop: drying line, work gloves and a sheltered lamp.
  for(const x of [1.85,4.72]){
    b(x,1.14,7.08,.18,2.28,.18,0x895038);
    b(x,2.11,7.08,.28,.21,.28,0x42343b);
  }
  for(let j=0;j<20;j++)b(1.85+j*.15,2.13-.15*Math.sin(j*Math.PI/19),7.08,.17,.045,.052,0xb49369);
  for(const x of [3.07,3.78]){
    b(x,1.79,7.08,.39,.49,.16,0xb57940);
    b(x,1.99,7.08,.46,.14,.2,0x66443a);
    b(x+.18,1.66,7.08,.18,.19,.16,0xd49651);
    for(let j=0;j<4;j++)b(x-.15+j*.096,1.49,7.08,.079,.21,.14,0xc18447);
  }
  for(let i=0;i<4;i++)b(3.32,.54,7.29+i*.22,2.61,.14,.21,0x905537);
  for(const x of [2.38,4.29])b(x,.25,7.59,.29,.5,.82,0x45313b);
  lit(4.26,.93,7.61,.35,.56,.35,0xffbc66);
  b(4.26,1.25,7.61,.48,.11,.48,0x392933);
}

function ecology(g:T.Group,v:VoxelBuilder,glow:VoxelBuilder,site:string,rush:boolean){
  const rand=seededRand(386),b=v.box.bind(v),lit=glow.box.bind(glow);
  const bath=site==="bath",reef=site==="reef",steam=site==="steam";
  const plumes:{x:number;z:number;r:number}[]=[];
  const crowns:{x:number;y:number;z:number;phase:number}[]=[];
  if(bath||reef){
    for(let i=0;i<40;i++)for(let j=0;j<16;j++){
      const x=2.125+i*.25,z=.125+j*.25;
      const rim=Math.hypot((x-7)/4.8,(z-2)/1.88)+.038*Math.sin(i*.73+j*.37);
      const wet=reef||rim<.9;
      const y=wet?-.19:.09+rand()*.11;
      b(x,y/2-.49,z,.255,1+y,.255,wet?(reef?0x105364:0x208f89):rand()<.5?0x73534c:0x916e59);
      if(wet&&rand()<.11)lit(x,-.17,z,.17,.014,.035,bath?0x8cebd1:0x54b4b0);
    }
  }
  if(bath){
    for(let i=0;i<38;i++){
      const a=i*Math.PI/19;
      b(7+4.68*Math.cos(a),.21,2+1.77*Math.sin(a),.69,.24+rand()*.16,.45,i%3?0x988067:0xb79876);
    }
    for(let i=0;i<27;i++){
      const x=2.46+i*.35,h=1.5+.46*Math.sin(i*.4)+rand()*.41;
      b(x,h*.5,.24,.29,h,.23,0x846136);
      b(x,h,.24,.31,.1,.25,0xb7884f);
    }
    for(const y of [.48,1.16])b(7,y,.43,9.8,.13,.14,0x533636);
    for(const x of [3,10.95]){
      b(x,1.39,.63,.11,2.78,.11,0x392628);
      b(x+.32,2.71,.64,.82,.1,.11,0x38262a);
      lit(x+.6,2.28,.65,.45,.67,.41,0xffb251);
      for(const y of [1.94,2.62])b(x+.6,y,.65,.51,.1,.5,0x492933);
    }
    b(3.4,.76,2.04,.27,1.61,.29,0x889049);
    b(4.08,1.46,2.04,1.53,.28,.29,0xbda460);
    for(let j=0;j<12;j++)lit(4.86+.27*(1-Math.exp(-j*.39)),1.43-j*.14,2.04,.14,.18,.15,0x65dacc);
    for(const x of [10.5,11.95])b(x,.28,7,.22,.56,.93,0x643d28);
    for(let j=0;j<4;j++)b(11.23,.62,6.61+j*.26,2.14,.17,.23,0xa5683b);
    b(11.54,.82,7,.73,.21,.54,0xfff3de);
    b(11.54,1,7,.64,.14,.51,0x99c6b9);
    b(10.65,.81,7,.29,.16,.19,0xffd8b4);
    for(let j=0;j<6;j++)plumes.push({x:4+j,z:1.6+rand(),r:.78});
  }else if(steam){
    for(const [x,z,r] of [[2,7,.88],[4,1.9,1.25],[7,1.48,.81],[10.2,2,1.2],[12,7,.95]] as const){
      for(let j=0;j<3;j++)for(let i=0;i<16;i++){
        const a=i*Math.PI/8,d=r*(1-j*.24);
        b(x+d*Math.sin(a),.12+j*.22,z+d*Math.cos(a),.48,.29+rand()*.12,.47,[0x675149,0xb88c54,0xe7ce95][j]!);
      }
      lit(x,.34,z,r*.66,.08,r*.66,0xffcc61);
      plumes.push({x,z,r});
    }
    // A steam lizard basking on the front lip.
    for(let i=0;i<12;i++)b(2.1+i*.12,.32,7.94+.17*Math.sin(i*.53),.15,.23-i*.016,.33-i*.024,0xd26332);
    for(const s of [-1,1]){
      lit(2.06,.41,7.95+s*.13,.06,.06,.07,0xffda52);
      for(const x of [2.26,2.63])b(x,.24,7.97+s*.22,.12,.14,.27,0xb64123);
    }
  }else{
    const count=reef?21:9;
    for(let i=0;i<count;i++){
      const x=reef?(i<14?2.1+i*.76:i%2?2+rand()*1.6:10.6+rand()*1.4):i%2?1.48+rand()*1.52:11.22+rand()*1.52;
      const z=reef?(i<14?1.9+Math.sin(i*1.4)*.95:6.9+rand()*.83):1.2+rand()*2.18;
      const h=.32+rand()**2*1.39;
      for(let j=0;j<6;j++){
        const w=1.62-.16*j;
        b(x,(j+.5)*h/6-.12,z,w,h/6+.04,w*.81,j===5?0xffe6b9:j%2?0xad7449:0x805044);
      }
      for(let j=0;j<12;j++){
        const u=x+rand()*.73-.36,w=z+rand()*.65-.33,y=h+rand()*.65;
        b(u,(h+y)/2-.08,w,.091,y-h+.22,.094,0xe4d6ac);
        if(reef&&z>6&&h<1.3)crowns.push({x:u,y:y+.026,z:w,phase:x*.22+rand()*.18});
        else for(const s of [-1,1])b(u+s*.044,y+.1,w,.072,.19,.104,j%3?0xd63730:0xff7739);
      }
    }
    if(!reef)for(const s of [-1,1])for(let i=0;i<36;i++){
      const x=7+s*(2.43+rand()*2.8),z=7.23+rand()*1.48,h=.19+rand()*.51;
      b(x,-.34,z,.48,.71,.46,0x784532);
      b(x,h/2,z,.18,h,.19,0xc78227);
      lit(x,h,z,.13,.14,.15,0xffce48);
    }
  }
  if(crowns.length){
    const fans=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),crowns.length*2);
    const pose=new T.Matrix4();
    fans.frustumCulled=false;
    for(let i=0;i<fans.count;i++)fans.setColorAt(i,new T.Color(i%3?0xd63730:0xff7739));
    g.add(fans);
    return (t:number)=>{
      crowns.forEach(({x,y,z,phase},i)=>{
        const open=1-Math.max(0,Math.sin(t*1.19-phase))**14;
        for(let j=0;j<2;j++){
          const height=.012+.22*open;
          fans.setMatrixAt(i*2+j,pose.makeScale(.076,height,.105).setPosition(x+(j-.5)*.1*open,y+height/2,z));
        }
      });
      fans.instanceMatrix.needsUpdate=true;
    };
  }
  if(!plumes.length)return;
  const cloud=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    color:bath?0xd4fff6:0xfff6e8,transparent:true,opacity:bath?.088:.22,depthWrite:false
  }),plumes.length*18);
  cloud.frustumCulled=false;g.add(cloud);
  const m=new T.Matrix4();
  return (t:number)=>{
    plumes.forEach(({x,z,r},i)=>{
      const power=bath?.36:rush?1:.27+.68*Math.max(0,Math.sin(t*1.85+i*.68))**3;
      for(let j=0;j<18;j++){
        const a=(t*(bath?.28:.98)+j/18)%1,w=r*(.31+.52*a)*Math.sin(Math.PI*a);
        cloud.setMatrixAt(i*18+j,m.makeScale(w,w*1.32,w).setPosition(
          x+.42*a*Math.sin(j+t)+a*.28,(bath?0:.51)+4*a*power,z+.35*a*Math.cos(j)));
      }
    });
    cloud.instanceMatrix.needsUpdate=true;
  };
}

function whaleBones(v:VoxelBuilder){
  const b=v.box.bind(v),ivory=0xe0cdae,age=0xb59b7b,shade=0x907967;
  // Raised rostrum and paired lower jaws leave the west exit clear.
  for(let j=0;j<18;j++){
    const t=j/17,x=3.72-3.86*t,z=4.8+1.15*t*t,w=1.21-.91*t*t;
    b(x,3.94-.86*t*t,z,.29,.74-.55*t,2*w,j%5?ivory:0xcdb696);
    b(x,4.28-1.12*t*t,z,.28,.22,w*.55,age);
    for(const s of [-1,1]){
      const u=z+s*(w+.47*Math.sin(t*Math.PI));
      b(x,2.71+.28*t*t-.19*Math.sin(t*Math.PI),u,.3,.29-.12*t,.24,j%4?0xc9af8d:age);
    }
  }
  for(const s of [-1,1]){
    b(3.69,3.48,4.8+s*.61,1.38,1.52,1.1,age);
    b(3.47,3.45,4.8+s*1.21,1.13,1.04,.46,ivory);
    b(3.3,3.44,4.8+s*1.46,.67,.59,.06,shade);
    b(3.28,3.44,4.8+s*1.5,.49,.45,.05,0x392c30);
    b(3.43,3.86,4.8+s*1.41,.94,.23,.37,ivory);
    b(3.57,2.95,4.8+s*1.1,.69,.65,.39,age);
  }
  for(let i=0;i<5;i++){
    const h=[.71,1.57,2.61,2.72,1.18][i]!,x=1.4+i*.46,z=3.41+.23*Math.sin(i*2);
    b(x,h/2,z,.52,h,.79,i%2?0x65414a:0x533741);
    b(x,h,z,.55,.12,.82,0x976042);
    b(x,h*.24,z+.42,.54,h*.48,.4,0x724739);
    b(x,h*.48,z+.42,.55,.08,.42,0x9d6144);
  }
  for(const [x,y,z] of [[3.76,4.14,5.96],[3.45,4.12,6.15],[2.07,4.14,6],[8.31,4.11,5.24]] as const){
    b(x,y-.09,z,.27,.19,.24,0x768376);
    for(let i=0;i<5;i++)b(x+.111*Math.cos(i*1.26),y+.05,z+.111*Math.sin(i*1.26),.11,.14,.11,0xfff5ce);
    b(x,y+.13,z,.094,.08,.094,0xffab42);
  }
  for(let i=0;i<13;i++){
    const x=4.28+i*.51,h=4.04-.019*(i-5)**2,z=4.8+.18*Math.sin(i*.42);
    const r=2.96-.034*(i-4)**2;
    b(x,h,z,.47,.49,.66,age);
    b(x,h+.29,z,.19,.31+.13*Math.sin(i*.38),.25,ivory);
    if(i%2)continue;
    for(const s of [-1,1]){
      const segments=s===1?4+i%5:i===6?6:17;
      for(let j=0;j<segments;j++){
        const a=j*.098,w=.34-j*.01;
        b(x+.45*Math.sin(a),.22+(h-.22)*Math.cos(a),z+s*r*Math.sin(a),w,.42,.36,
          j>13?0x948e78:j%5?ivory:0xc9b597);
      }
    }
  }
  for(let i=0;i<16;i++){
    const t=i/15,x=10.76+4.65*t-1.36*t*t,y=3.08-.56*Math.sin(t*2.2),z=4.62-3.82*t*t;
    const d=.57-.4*t;
    b(x,y,z,.41-.16*t,d,d+.29*t,i%3?ivory:age);
    b(x,y+d*.54,z,d*.42,d*.59,d*.42,age);
    if(i<10)b(x,y,z,.17,.14,d*2.44,0xcab495);
  }
}

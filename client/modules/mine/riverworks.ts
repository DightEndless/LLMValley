import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand,pick} from "../../engine/voxel-builder.ts";
import type {MineRoom} from "./scene.ts";

const branches=["silk","bell","moth","raft","reed","shell"];
export const isRiverworks=(site:string)=>branches.includes(site)||["blue","pump","wheel","quay","ledge","shoal","ice","geode","mirror","falls","crab"].includes(site);

export function riverworks(group:T.Group,r:MineRoom,terrain:VoxelBuilder,lanes:{x:number;z:number}[]){
  const rand=seededRand(171),station=r.site==="blue",pump=r.site==="pump";
  const dry=pump&&r.drained;
  const works=new VoxelBuilder(),lit=new VoxelBuilder(),foam=new VoxelBuilder();
  const b=works.box.bind(works),rock=terrain.box.bind(terrain);
  const oak=0x835036,edge=0xc1834d,iron=0x253247,brass=0xd89947,patina=0x357476;
  const slate=[0x263650,0x354865,0x334359,0x3e5068];
  const ticks:((t:number)=>void)[]=[];
  const sx=group.scale.x,sz=group.scale.z;
  const court=r.site==="crab",gallery=r.site==="falls";
  const wear=seededRand(681);
  const rust=[0x713f31,0x995335,0xb26739];
  function stain(x:number,y:number,z:number,length:number){
    const n=3+Math.floor(wear()*4);
    for(let i=0;i<n;i++){
      const w=.045+wear()*.096,h=length*(.17+wear()*.83);
      b(x+i*.052,y-h/2,z,w,h,.018,pick(rust,wear()));
    }
  }
  function light(x:number,y:number,z:number,c:number,power:number){
    const l=new T.PointLight(c,power,6);
    l.position.set(x,y,z);group.add(l);
  }
  function post(x:number,z:number,h:number){
    b(x,h/2-.32,z,.24,h+.64,.24,oak);
    b(x-.064,h/2,z+.123,.038,h,.018,edge);
    for(const y of [.13,h-.18])b(x,y,z,.29,.18,.29,iron);
    b(x,h,z,.31,.08,.31,edge);
  }
  function lamp(x:number,y:number,z:number){
    b(x,y+.44,z,.045,.51,.045,iron);
    for(const s of [-1,1])b(x,y+s*.24,z,.42,.1,.4,iron);
    lit.box(x,y,z,.3,.4,.29,0xffdf91);
    light(x,y,z+.17,0xff993d,8);
  }
  // Continuous river at the front; the pump can drain its own rear sump.
  for(let i=0;i<28;i++){
    const x=.25+i*.5;
    if(court||gallery){
      const reach=court?Math.sqrt(Math.max(0,1-((x-7)/6.9)**2))*3.7:1.49+.22*Math.cos(x*1.8);
      const half=Math.max(1.34,reach);
      b(x,-.43,5,.503,.84,half*2,pick(slate,rand()));
      for(const s of [-1,1]){
        const z=5+s*half;
        b(x,-.23,z,.49,.48,.32,0x35516a);
        b(x,.012,z,.47,.046,.35,0x597987);
        b(x,-.6,z+s*1.78,.51,.28,3.54,0x104961);
      }
      continue;
    }
    if(r.site==="mirror"){
      const edge=6.1+.034*(x-7)**2;
      rock(x,-.46,(3.5+edge)/2,.501,.92,edge-3.5,pick(slate,rand()));
      b(x,-.14,edge,.51,.36,.27,0x305265);
      b(x,-.6,7.05,.501,.28,3,0x104961);
      continue;
    }
    for(let j=0;j<8;j++){
      const z=3.75+j*.5;
      rock(x,-.42,z,.501,.84,.501,pick(slate,rand()),{shade:.85+rand()*.13});
      if(rand()<.56)rock(x,.005,z,.19,.011,.06,0x566579);
    }
    const lip=7.56+wear()*.16+.09*Math.sin(i*1.33);
    b(x,-.28,lip-.16,.496,.51,.32,0x26384b);
    b(x,-.042,lip-.16,.484,.08,.36,pick([0x435569,0x596b79,0x475d70],wear()));
    b(x,-.394,lip,.497,.12+wear()*.11,.045,0x1a4246);
    if(wear()<.62){
      const reach=wear()*.34;
      b(x,-.16,lip+.03,.26,.31,.17,0x31555a);
      b(x,.013,7.42-reach,.34,.026,.28+reach,0x334c4c);
      for(let j=0;j<4;j++)b(x+wear()*.42-.21,.032,7.31-reach-wear()*.26,
        .07+wear()*.11,.034,.09,pick([0x457163,0x395759,0x56705d],wear()));
    }
    for(let j=0;j<3;j++)rock(x,.012,3.7+wear()*3.38,.11+wear()*.16,.015,.059,0x27394d);
    for(const side of [-1,1]){
      const u=side<0?x:14-x;
      if(i>4)continue;
      for(let j=0;j<6;j++){
        const h=(5-i)*.36+rand()*.56;
        rock(u,h/2-.38,j*.53+.28,.54,h+.76,.55,pick(slate,rand()));
      }
    }
  }
  const wall=new VoxelBuilder();
  for(let j=0;j<21;j++){
    const x=.34+j*.666;
    let y=-1.3;
    for(let k=0;k<10;k++){
      const h=.48+rand()*.48,d=.7+rand()*.45+.53*Math.cos(.48*j+k*.31);
      const color=pick(slate,rand());
      if(!lanes.some(p=>Math.abs(p.x-(x-7)*sx)<1.16&&p.z< -3*sz)){
        wall.box(x,y+h/2,d/2-.32,.68,h+.012,d,color,{shade:k>6?.55:.84});
        if(k===2||k===5)wall.box(x,y,d-.32,.69,.08,.1,0x44878e);
      }
      y+=h;
    }
    const length=.3+rand()*1.17;
    wall.box(x,4.84-length/2,1,.23,length,.29,0x56869e);
  }
  const back=wall.toMesh();back.name="river-backwall";group.add(back);
  for(const front of [true,false]){
    const z=front?8.75:1.75;
    b(7,-1.21,z,14,.16,front?2.5:3.5,0x192e43);
    if(!front&&dry)continue;
    b(7,-.61,z,14,.3,front?2.5:3.5,0x104961);
    for(let j=0;j<82;j++)foam.box(.42+rand()*13,-.44,z+(rand()-.5)*(front?2.3:3.2),.08+rand()*.46,.018,.046,j%6?0x28748a:0x85dce4);
  }
  const surface=foam.toMesh();
  group.add(surface);
  ticks.push(t=>{surface.position.x=.19*Math.sin(t*1.6)});
  if(r.site!=="mirror")light(6,.68,7.71,0x43d4ff,4);
  light(6.8,1.36,2.42,0x42cfee,dry?3:11);
  const exit=(x:number,z:number)=>lanes.some(l=>Math.abs(l.x-(x-7)*sx)<1&&Math.abs(l.z-(z-5)*sz)<1);
  // Interlock the dressed bank with the district rock, away from actual exits.
  for(const s of [-1,1])for(let j=0;j<22;j++){
    const z=.37+j*.42,x=7+s*(6.83+Math.sin(j*.58+sx)*.39);
    if(exit(x,z))continue;
    const h=Math.max(.08,(4.45-z)*.65)+.49*Math.abs(Math.cos(j*.47+s));
    rock(x,h/2-.57,z,1.12,h+1.14,.64,pick(slate,rand()));
    rock(x,h,z,.93,.093,.57,0x436476);
    rock(x+s*.71,h*.22-.62,z,.77,h*.48+1.13,.61,0x304558);
  }
  for(const x of [1.42,3.64,10.36,12.58])if(!branches.includes(r.site)&&!court&&!gallery&&r.site!=="mirror"&&!exit(x,7.44)){
    post(x,7.38,.57);
    for(let j=0;j<3;j++)b(x,.23+j*.078,7.38,.31,.053,.32,0xd3ad75);
  }
  if(branches.includes(r.site)){
    const left=!exit(3.8,2.35),center=left?3.8:10.2;
    const animated=(v:VoxelBuilder,x:number,y:number,z:number)=>{
      const m=v.toMesh();m.position.set(x,y,z);group.add(m);return m;
    };
    if(r.site==="silk"){
      for(const [x,y,size] of [[center,2.76,2.36],[14-center,3.58,1.21]] as const){
        const corners=Array.from({length:9},(_,i)=>{
          const a=i*.698+.18;
          return [Math.cos(a)*size*(.92+wear()*.38),Math.sin(a)*size*.79] as const;
        });
        corners.forEach(([dx,dy],i)=>{
          const [ex,ey]=corners[(i+1)%9]!;
          for(let j=0;j<25;j++){
            const t=j/24;
            lit.box(x+dx*t,y+dy*t,2.22-t*.7,.068,.062,.046,0x7398ae);
          }
          for(let k=1;k<6;k+=size<2?2:1){
            if(i===7&&k>2)continue;
            for(let j=0;j<11;j++){
              const t=j/10,u=k*.166;
              lit.box(x+u*(dx+(ex-dx)*t),y+u*(dy+(ey-dy)*t)-.11*Math.sin(t*Math.PI),2.22-u*.7,.105,.045,.04,0x4d7398);
            }
            if(k%2)lit.box(x+dx*k/6,y+dy*k/6,2.26-k*.117,.115,.14,.096,0xdbfaff);
          }
        });
      }
      light(center,2.12,2.64,0x9faaff,7);
    }else if(r.site==="bell"){
      for(let i=0;i<19;i++){
        const x=1.15+i*.65,len=1.04+wear()*1.34+.91*Math.cos(x*1.21);
        const z=1.54+wear()*.95;
        for(let k=0;k<6;k++){
          const w=.88-.116*k;
          rock(x,4.94-len*(k+.5)/6,z,w,len/6+.03,w,k<3?0x4b476b:0x74648e);
        }
        if(!exit(x,z))lit.box(x,4.94-len,z,.18,.095,.19,0xd1afec);
        for(let k=0;k<3;k++)rock(x,k*.26,z,.71-k*.18,.33,.73-k*.18,0x514869);
      }
      for(const x of [3,10])light(x,2.12,2.83,0xcf7fff,13);
    }else if(r.site==="moth"){
      for(let j=0;j<28;j++){
        const x=1.5+j*.4,h=.33+1.73*Math.exp(-((x-center)**2)/6);
        rock(x,h/2-.26,1.89,.42,h+.52,1.9,0x385170);
        rock(x,h,1.89,.43,.12,1.94,0xa7cbdf);
      }
      post(center,2.92,3.49);lamp(center,2.83,3.21);
      for(let i=0;i<11;i++){
        const insect=new VoxelBuilder();
        for(const s of [-1,1])insect.box(.083*s,.03,0,.125,.16,.058,i%3?0x99ebff:0xecc9ff);
        insect.box(0,0,0,.035,.15,.064,iron);
        const m=animated(insect,center,2,3);
        ticks.push(t=>{
          const a=i*2.4+t*(.55+i*.041);
          m.position.set(center+Math.sin(a)*(1+i*.086),2.73+Math.sin(a*2.3)*.78,3.25+Math.cos(a)*.61);
          m.scale.x=.61+.38*Math.sin(15*t+i);m.rotation.z=Math.cos(a)*.6;
        });
      }
    }else if(r.site==="raft"){
      const raft=new VoxelBuilder();
      for(let j=-5;j<=5;j++){
        raft.box(j*.41,0,0,.393,.33,2.26+wear()*.64,j%2?oak:0x674335);
        for(const z of [-.87,.87])raft.box(j*.41,.04,z,.41,.37,.11,0xca9762);
        if(j%2){
          const z=wear()-.5;
          raft.box(j*.41+.19,.32,z,.083,.35,.083,0xb4dad7);
          raft.box(j*.41+.19,.52,z,.33,.12,.31,0x67c9b9);
        }
      }
      for(let i=0;i<42;i++){
        const x=center+wear()*5.4-2.7,z=1+wear()*2.06;
        rock(x,-.26,z,.76,.32+wear()*.58,.68,pick(slate,wear()));
      }
      const m=animated(raft,center,.19,2.25);
      m.rotation.y=.18;m.rotation.x=.22;
      post(center-1.54,3.36,2.32);lamp(center-1.54,1.73,3.59);
      light(center,.87,2.18,0x89efc5,6);
    }else if(r.site==="reed"){
      for(let i=0;i<13;i++){
        const x=1.3+.92*i,z=1.8+wear()*1.37;
        if(exit(x,z))continue;
        const reeds=new VoxelBuilder();
        for(let j=0;j<7;j++){
          const u=wear()*.94-.47,h=1.15+wear()*1.83,v=wear()*.57;
          reeds.box(u,h/2,v,.061,h,.061,j%2?0x438f8b:0x749d83);
          reeds.box(u,h,v,.14,.46,.14,0xd4ebe2);
          reeds.box(u,h+.27,v,.08,.14,.08,0xffffff);
        }
        const m=animated(reeds,x,-.47,z);
        ticks.push(t=>{m.rotation.z=.105*Math.sin(t*1.43+i*.73)});
      }
      light(4,1.26,3.13,0x6ce4c4,11);
    }else{
      for(let i=0;i<36;i++){
        const x=.82+i*.35,d=1.26+.43*Math.cos(x*1.65);
        b(x,.006,6.95,.36,.043,d,0x897c73);
        b(x,-.23,7.42,.36,.53,d,0x726967);
        for(let j=0;j<6;j++)b(x+wear()*.19,.054,6.65+wear()*.78,.14,.057,.12,pick([0xb89a83,0xa39184,0xd6cbac],wear()));
      }
      for(let i=0;i<20;i++){
        const x=i===0?5:1.4+wear()*11.3,z=i===0?6.42:6.78+wear()*.57;
        if(exit(x,z))continue;
        const shell=new VoxelBuilder();
        for(let j=0;j<6;j++)shell.box(.088*j,.04*j,0,.111,.51-j*.07,.53-j*.07,j%2?0xdcbfa4:0xfff2da);
        shell.box(-.067,-.05,0,.027,.23,.28,0x86655b);
        const m=animated(shell,x,.16,z);
        m.rotation.y=wear()*3;
        if(i===0)ticks.push(t=>{m.position.x=x+.18*Math.max(0,Math.sin(t*1.5))});
        else m.scale.setScalar(.35+wear()*.51);
      }
      light(5,1.5,6.92,0xffc992,5);
    }
  }else if(gallery||court){
    const tint=r.cleared?0x54e6be:0x79d9ff;
    const streaks=new VoxelBuilder(),spray=new VoxelBuilder();
    for(let j=0;j<56;j++){
      const x=.4+j*.24,rad=Math.abs(x-7);
      const z=court?Math.max(.63,4.12-3.7*Math.sqrt(Math.max(0,1-(rad/6.9)**2))):2.17+.36*Math.sin(x*1.3);
      const h=court?4.86-.12*rad:3.28+.48*Math.sin(x*1.19);
      if(gallery){
        b(x,4.35+h/2-1.65,z,.27,5.4-h,1.83,pick(slate,rand()));
        b(x,h,z,.27,.16,1.89,0x395e6a);
      }
      if(exit(x,z)||court&&rad<2.56||gallery&&Math.sin(x*2.25)<-.73)continue;
      const depth=.22+rand()*.27;
      b(x,h/2-.21,z,.248,h+.44,depth,r.cleared?0x267d78:pick([0x22689a,0x368dc1,0x327aae],rand()));
      for(let k=0;k<5;k++){
        const y=.15+rand()*(h-.42);
        streaks.box(x,y,z+depth*.51,.045+rand()*.08,.12+rand()*.45,.027,k%3?tint:0xe0ffff);
      }
      for(let k=0;k<5;k++)spray.box(x,-.21+rand()*.43,z+.2+rand()*.48,.17,.18,.19,k%2?tint:0xe2ffff);
      if(court){
        b(x,h,z,.25,.4,depth+.28,pick(slate,rand()));
        if(rad>5.45||rad<3.16){
          const shoulder=.62+rand()*1.59;
          b(x,shoulder/2-.23,z+.34,.28,shoulder+.45,.5,pick(slate,rand()));
          b(x,shoulder,z+.34,.3,.084,.52,0x729ca5);
        }
      }
    }
    const flow=streaks.toMesh({emissive:tint,emissiveIntensity:.26}),mist=spray.toMesh();
    group.add(flow,mist);
    ticks.push(t=>{flow.position.y=.12-(t*1.9)%.53;mist.position.y=Math.sin(t*9)*.064});
    for(const x of [3,11])light(x,1.53,3.56,tint,7);
    if(court){
      for(let j=0;j<80;j++){
        const a=j*Math.PI/40;
        const x=7+4.09*Math.cos(a),z=5+2.39*Math.sin(a);
        b(x,.019,z,.32,.052,.19,0x172939);
        if(j%5!==0)lit.box(x,.051,z,.22,.025,.081,tint);
      }
      for(let j=0;j<5;j++)for(const s of [-1,1]){
        const x=4.3+j*1.26,z=4.13+.45*Math.cos(j);
        for(let k=0;k<4;k++)b(x+s*(.22-.04*k),.012,z+.11*k,.085+.018*j,.029,.112,0x13283a);
      }
      for(const s of [-1,1])for(let i=0;i<7;i++){
        const x=7+s*(4.73+i*.24),z=7.08-i*.11;
        const h=.26+rand()*.86;
        rock(x,h/2,z,.36,h,.45,0x487994);
        rock(x,h,z,.35,.13,.44,0xa5e2ec);
      }
    }else{
      for(let j=0;j<4;j++){
        const x=2.72+.29*j,len=.54+.28*Math.sin(j*2);
        b(x,3.09-len/2,3.1,.028,len+.41,.032,brass);
        b(x,2.82-len,3.1,.14,.41,.14,brass);
        lit.box(x,2.6-len,3.1,.19,.055,.19,0xffd081);
      }
      for(const x of [1.46,12.54])if(!exit(x,6.52)){
        post(x,6.51,1.27);lamp(x,1.51,6.51);
      }
    }
  }else if(r.site==="ice"||r.site==="geode"||r.site==="mirror"){
    const ice=r.site==="ice",mirror=r.site==="mirror";
    for(const [i,n] of (r.nodes??[]).entries()){
      const x=7+(i*1.5-2.4)/sx,z=5-2.43/sz;
      const flat=exit(x,z);
      b(x,-.34,z,1.52/sx,.69,1.23,0x344960);
      if(!n)continue;
      for(let j=0;j<7;j++){
        const h=flat?.04:.12+wear()*.21+n*.065;
        const u=x+(j-3)*.195/sx;
        b(u,h/2,z,.21/sx,h,.64,ice?0x645151:0x286291);
        b(u,h,z,.17/sx,.05,.49,ice?0xc7885a:0x5cbbee);
      }
    }
    if(ice){
      const sheet=new VoxelBuilder();
      for(let j=0;j<26;j++){
        const x=.75+j*.5,z=8.42+.47*Math.sin(x*1.16);
        sheet.box(x,-.17,z,.501,.23,2.92,0x8cd9ec);
        for(let k=0;k<4;k++){
          const h=.04+wear()*.13;
          b(x,-.416+h/2,z+k*.15,.45,h,.39,k%2?0x804c42:0xb67746);
        }
        for(let k=0;k<3;k++)lit.box(x+.2*wear(),-.19,7.85+wear()*.43,.054,.04,.068,0xabecff);
      }
      for(let i=0;i<8;i++){
        const x=1.54+i*1.51;
        for(let j=0;j<11;j++)b(x+.14*j-.7,-.042,8.22+.071*j+.15*Math.cos(i+j*.84),.18,.02,.065,0xd3f9ff);
      }
      for(let j=0;j<34;j++){
        const x=1.13+j*.36,h=.59+wear()*1.6+Math.cos(x)*.54;
        if(exit(x,1.61))continue;
        rock(x,h/2,1.61,.39,h+.52,1.16,0x477da3);
        rock(x,h+.24,1.61,.4,.19,1.19,0xc2ecff);
      }
      const crust=sheet.toMesh();
      for(const mat of [crust.material].flat()){
        mat.transparent=true;mat.opacity=.46;mat.depthWrite=false;
      }
      group.add(crust);
      light(5,1.3,2.91,0x73eaff,3);
    }else if(!mirror){
      for(const side of [-1,1]){
        for(let j=0;j<26;j++){
          const x=7+side*(1.67+wear()*3.93),z=.91+wear()*1.28;
          if(exit(x,z))continue;
          const w=.28+wear()*.38,h=.64+wear()*3.52;
          const c=pick([0x286fc6,0x5354ac,0x327fad,0x3e64b4],wear());
          for(let k=0;k<6;k++){
            const u=x-side*k*h*.051,y=h*(k+.5)/6;
            b(u,y,z,w,h/6+.02,w,c);
            b(u+w*.27,y,z+w/2,.059,h/6,.03,0x6bb1d7);
          }
          for(let k=0;k<3;k++){
            const width=w*(.78-k*.25);
            lit.box(x-side*h*.26,h+k*.13,z,width,.15,width,k===2?0xecffff:0x76dbfd);
          }
        }
        light(7+side*3.62,1.67,2.77,side<0?0x59caff:0x9974ff,13);
      }
    }else{
      // The tree exists only in the water. Thin horizontal slices move independently.
      const strips=Array.from({length:8},()=>new VoxelBuilder());
      for(let j=0;j<36;j++){
        const z=6.31+j*.102,x=7+.15*Math.sin(j*.28);
        const strip=strips[j%8]!;
        strip.box(x,-.32,z,.5-j*.01,.025,.105,0x90ced2);
        if(j<8)continue;
        for(const s of [-1,1]){
          const reach=Math.sin((j-8)*.113)*2.7*(.88+.16*Math.sin(j*.88));
          for(let k=0;k<reach;k+=.24){
            if(wear()<.14)continue;
            strip.box(x+s*k,-.34,z,.25,.025,.104,pick([0x32859a,0x389fac,0x68ddd0,0x357995],wear()));
          }
          if(j%7<2)strip.box(x+s*reach*.37,-.31,z,reach*.74+.01,.018,.066,0x9edddd);
        }
      }
      strips.forEach((strip,j)=>{
        const m=strip.toMesh({emissive:0x154559,emissiveIntensity:.34});group.add(m);
        ticks.push(t=>{m.position.x=.055*Math.sin(t*2+j*.76)});
      });
      for(let j=0;j<28;j++){
        const x=1+j*.45,h=.42+wear()*1.77;
        rock(x,4.73-h/2,1.6,.41,h,.51,0x354761);
        rock(x,4.73-h,1.6,.23,.43,.28,0x516987);
      }
      const leaf=new VoxelBuilder();
      leaf.box(0,0,0,.26,.068,.12,0xffbd55);
      leaf.box(.065,.03,0,.12,.063,.17,0xffec87);
      const m=leaf.toMesh({emissive:0xff9f36,emissiveIntensity:.6});group.add(m);
      ticks.push(t=>{
        const a=t%5;
        m.position.set(7+Math.sin(t*1.3),-.36+a*.71,8.66);
        m.rotation.y=t;m.scale.setScalar(Math.min(1,a*3,(5-a)*3));
      });
    }
  }else if(r.site==="quay"||r.site==="ledge"){
    const frost=r.site==="ledge";
    const timber=frost?[0x566783,0x475673,0x65718b]:[0x714432,0x875736,0x583c36];
    for(let i=0;i<38;i++){
      const x=.34+i*.36;
      const depth=3.81+wear()*.16;
      b(x,.018,5.52,.344,.048,depth,pick(timber,wear()));
      for(const z of [3.89,7.15])b(x,.05,z,.063,.02,.07,iron);
      for(let j=0;j<3;j++)b(x+wear()*.21-.1,.045,4.23+wear()*2.64,.023,.014,.17+wear()*.47,frost?0x859ba9:0x473135);
    }
    if(frost){
      // Frost follows the upper gallery, leaving the central crossing open.
      for(let i=0;i<30;i++){
        const x=1.3+i*.39,h=2.74+.035*i;
        b(x,h,1.99,.4,.27,1.48,0x574135);
        b(x,h+.18,1.99,.41,.12+wear()*.11,1.56,0xc2e4ec);
        const len=.27+wear()*1.36;
        for(let j=0;j<4;j++)b(x,h-.13-len*(j+.5)/4,2.49,.27-j*.054,len*.26,.25-j*.05,j<2?0x6599b7:0xa5deea);
        if(i%4===0)lit.box(x,h-.21-len,2.49,.095,.16,.11,0xabfaff);
        if(i%6===0){
          rock(x,h/2,2,.27,h,.34,oak);
          b(x,h+.65,2.46,.13,1,.13,oak);
        }
        b(x,h+1.01,2.46,.41,.083,.086,0x99938b);
        for(const z of [3.77,7.26])b(x,.065,z,.39,.048,.15+wear()*.38,0x9db8cc);
      }
      light(4.25,1.46,2.87,0x63dfff,13);
      light(10.6,2.12,2.9,0x728dff,9);
    }else{
      const left=!exit(3.5,8.5),u=left?3.5:10.5,s=left?-1:1;
      post(u,7.19,1.04);
      for(let j=0;j<5;j++)b(u,.44+j*.074,7.19,.36,.062,.38,0xd7a767);
      const floe=new VoxelBuilder();
      for(let j=-3;j<=3;j++){
        const depth=1.36-.089*j*j;
        floe.box(j*.29,0,0,.3,.56,depth,0x529eb7);
        floe.box(j*.29,.31,0,.3,.12+wear()*.13,depth+.025,0xb9e3ec);
      }
      const ice=floe.toMesh();group.add(ice);
      ice.position.set(u+s*1.37,-.26,8.74);
      ticks.push(t=>{ice.position.y=-.26+.041*Math.sin(t*1.7)});
      for(let j=0;j<=20;j++){
        const a=j/20;
        b(u+s*1.38*a,.61-.49*a-.14*Math.sin(a*Math.PI),7.19+1.55*a,.105,.081,.106,0xd2a46a);
      }
      // Broken loading crane and pulley.
      const pole=exit(3,2)?10.9:3,d=pole<7?1:-1;
      post(pole,2.25,4.08);
      b(pole+d*1.49,3.79,2.25,3.78,.23,.33,oak);
      for(let j=0;j<11;j++)b(pole+d*j*.13,2.31+j*.13,2.25,.22,.23,.25,edge);
      b(pole+d*2.73,3.58,2.25,.47,.49,.46,iron);
      b(pole+d*2.73,3.58,2.52,.21,.21,.095,brass);
      b(pole+d*2.73,2.54,2.24,.058,2,.081,0xc19867);
      b(pole+d*2.81,1.55,2.24,.25,.11,.15,0x8791a1);
      lamp(pole,2.31,2.64);
      for(let j=0;j<12;j++){
        const x=7+d*(.55+j*.38);
        if(exit(x,2.3))continue;
        const len=.83+wear()*1.51;
        b(x,-.05,3.65-len/2,.34,.16,len,pick(timber,wear()));
        if(j%4===0)post(x,3.57-len,.48+wear()*.67);
      }
    }
    for(const [i,n] of (r.nodes??[]).entries())if(n){
      const x=7+(i*1.5-2.4)/sx;
      const bank=5-2.36/sz;
      const crossing=exit(x,bank);
      b(x,crossing?-.45:-.37,bank,1.34,.84,.9,0x334461);
      for(let k=0;k<7;k++){
        const h=crossing?.032:.18+wear()*.49;
        b(x-.51+k*.17,h/2,bank,.18,h,.53,k%2?0x447d98:0x558da9);
        b(x-.51+k*.17,h,bank,.19,.09,.48,0xaddae6);
      }
    }
  }else if(r.site==="shoal"){
    const side=exit(4,2)?-1:1;
    for(let i=0;i<13;i++){
      const x=7-side*(1.28+.284*i),z=3.51-i*.21,h=.12+i*.214;
      b(x,h/2-.25,z,2.03,h+.5,.43,pick(slate,wear()));
      b(x-side*1.17,h*.35-.31,z,.65,h*.7+.62,.57,0x446178);
      b(x,h,z,2.04,.13,.46,0x73949e);
      if(i%3===0)b(x-.21,h+.074,z,.26,.018,.16,0x3b5666);
      for(let j=0;j<4;j++)b(x-.83+wear()*1.62,h+.073,z,.14,.018,.04,0x9db7b6);
    }
    for(let j=0;j<31;j++){
      const x=.68+j*.42,z=6.57+.68*Math.sin(x*1.26);
      b(x,.013,z,.44,.034,1.34+wear()*.66,0x205878);
      b(x,.032,z+wear()*.64,.18+wear()*.24,.014,.046,0x66bccc);
      const w=.29+wear()*.31;
      b(x,.062,z-.11,w,.09,.55,pick(slate,wear()));
    }
    for(const u of [2.35,10.94]){
      for(let j=0;j<17;j++){
        const x=u+wear()*1.34-.67,h=wear()*2.13;
        rock(x,h/2,1.94+wear(),.42,h,.5,0x395c71);
      }
      light(u,1.25,3,0x46d9dc,12);
    }
  }else if(station){
    for(let i=0;i<26;i++){
      const x=2.23+i*.18;
      b(x,1.5,1.99,.175,2.97,.13,i%4?0x513634:0x683f34);
    }
    for(const x of [3.38,5.58]){
      b(x,1.92,2.09,1.84,1.13,.17,iron);
      for(const s of [-1,1])for(const t of [-1,1])
        lit.box(x+s*.42,1.92+t*.24,2.19,.76,.41,.04,0xf2a45d);
    }
    for(let i=0;i<17;i++)b(2+i*.32,.016,3,.31,.14,2.08,i%3?oak:0x986045);
    for(const x of [2.18,6.87]){
      post(x,2.95,3.28);
      for(let j=0;j<6;j++)b(x+(x<4?1:-1)*.14*j,2.18+j*.14,2.94,.24,.23,.22,edge);
    }
    for(let i=0;i<10;i++){
      const y=3.77-.15*Math.abs(i-4);
      b(4.52,y,1.02+i*.32,5.84,.16,.36,i%3?0x2d5559:0x42706a);
      for(let j=0;j<5;j++)b(2+wear()*5,y+.082,1.02+i*.32,.12+wear()*.4,.016,.14,0x295252);
    }
    b(4.52,2.98,3.62,5.92,.21,.26,oak);
    b(4.52,3.09,3.77,6.02,.055,.07,brass);
    for(const x of [2.32,6.64])lamp(x,2.36,3.62);
    for(let j=0;j<6;j++)b(4.6,.52+j*.18,2.35,2.78,.16,.14,j%2?oak:edge);
    b(4.6,.5,2.64,2.94,.16,.73,edge);
    for(const x of [3.35,5.85])b(x,.26,2.66,.16,.52,.51,iron);
    const boat=new VoxelBuilder(),hull=boat.box.bind(boat);
    for(let i=-8;i<=8;i++){
      const w=1.52-.017*i*i,h=.004*i*i;
      hull(i*.29,h,0,.3,.23,w,0x493534);
      for(const s of [-1,1]){
        hull(i*.29,h+.21,s*w*.49,.3,.36,.14,i%3?0x875237:0x754635);
        hull(i*.29,h+.1,s*w*.49,.3,.19,.155,0x493933);
        hull(i*.29,h+.41,s*w*.49,.31,.081,.17,i%5?0xc18854:0x945e3c);
      }
      if(i%4===0)hull(i*.29,h+.32,0,.23,.11,w,edge);
    }
    const skiff=boat.toMesh();group.add(skiff);
    skiff.position.set(exit(9.5,8.6)?3.3:10.26,-.38,8.69);
    ticks.push(t=>{skiff.position.y=-.38+.05*Math.sin(t*1.6);skiff.rotation.z=.024*Math.sin(t*1.7)});
    for(let i=0;i<3;i++){
      const x=9.27+i*.89;
      b(x,.49,2.78,.85,1.01,.94,oak);
      for(const y of [.1,.88])b(x,y,2.78,.88,.1,.99,edge);
      for(const s of [-1,1])b(x+s*.34,.5,3.28,.085,.94,.09,edge);
    }
  }else if(pump){
    for(const x of [2.97,4.62,6.27]){
      b(x,1.13,1.94,1.12,3.75,1.15,patina);
      for(const y of [.04,.87,2.53,2.96]){
        b(x,y,1.94,1.28,.17,1.28,iron);
        b(x,y+.08,1.94,1.29,.055,1.3,brass);
      }
      b(x,1.73,2.56,.61,1.27,.12,iron);
      for(const side of [-1,1]){
        stain(x+side*.4-.09,2.44,2.529,.53);
        stain(x+side*.42-.09,.79,2.529,.64);
        for(const y of [.87,2.53])b(x+side*.49,y,2.59,.08,.09,.055,0xb9916a);
      }
      b(x,.23,2.526,1.1,.18,.023,0x285255);
      lit.box(x,dry?1.24:1.72,2.64,.32,dry?.2:1.08,.045,0x59e4df);
      b(x,3.37,1.94,.42,.78,.52,0x9c5b39);
    }
    b(6.18,3.8,1.94,7.17,.41,.44,0xa76442);
    for(let j=0;j<6;j++){
      const u=3+j*1.28;
      b(u,3.8,1.94,.13,.54,.57,j%3?0x9e7849:0x578580);
      stain(u-.13,3.86,2.17,.23);
    }
    b(9.62,2.86,1.94,.38,1.78,.44,0x985836);
    for(let j=0;j<24;j++){
      const a=j*Math.PI/12;
      b(9.62+.68*Math.cos(a),2.19+.68*Math.sin(a),2.35,.2,.2,.18,0xc64025);
    }
    for(const h of [true,false])b(9.62,2.19,2.35,h?1.36:.12,h?.12:1.36,.17,0xc64025);
    b(9.62,2.19,2.34,.32,.32,.62,brass);
    post(11.13,2.91,3.18);lamp(11.13,2.56,3.16);
    b(11.13,.53,3.09,.4,3.26,.09,0xf3cd92);
    for(let j=0;j<19;j++)b(11.13,-.92+j*.16,3.15,j%5?.18:.38,.051,.04,iron);
    if(dry)for(let j=0;j<7;j++)b(8.62,-.16-j*.164,3.36-j*.36,1.77,.28,.38,0x687681);
    for(const [i,n] of (r.nodes??[]).entries())if(n){
      const u=7+(-2.4+i*1.5)/sx;
      b(u,-.43,3.27,1.22,1.08,.46,iron);
      for(let k=0;k<6;k++){
        const h=.17+rand()*.31;
        b(u-.5+k*.19,.11+h/2,3.25,.2,h,.38,k%2?0x78bbb6:0x3d8388);
        b(u-.5+k*.19,.11+h,3.25,.17,.05,.34,0xb5e9df);
      }
    }
  }else{
    const wheel=new VoxelBuilder();
    for(let j=0;j<48;j++){
      const a=j*Math.PI/24,x=Math.cos(a),y=Math.sin(a);
      for(const z of [-.42,.42]){
        wheel.box(x*1.86,y*1.86,z,.29,.29,.17,pick([0x714632,0x714632,0x82513b,0x976640],wear()));
        if(j%4===0)wheel.box(x*1.86,y*1.86,z*1.25,.11,.11,.08,brass);
      }
      if(j%4===0){
        wheel.box(x*2,y*2,0,.34,.35,1.17,0x554437);
        wheel.box(x*2,y*2,.595,.25,.22,.045,j%8?0x637064:0x946442);
        for(let k=1;k<=10;k++)wheel.box(x*k*.18,y*k*.18,0,.19,.19,.23,0xaa6636);
      }
    }
    wheel.box(0,0,0,.63,.63,1.64,iron);
    wheel.box(0,0,.89,.33,.33,.19,brass);
    const rotor=wheel.toMesh();rotor.name="river-rotor";group.add(rotor);
    rotor.position.set(4.21,1.61,2.01);
    for(const z of [1.12,2.86]){
      post(4.21,z,1.86);
      b(4.21,1.61,z,.63,.56,.21,iron);
      b(4.21,1.61,z+.14,.37,.35,.12,brass);
      for(const s of [-1,1])for(let j=0;j<9;j++)
        b(4.21+s*(.14+j*.14),1.35-j*.17,z,.23,.26,.17,oak);
    }
    lamp(2.02,3.28,2.98);
    light(4.36,.48,3.32,0x4abbe2,7);
    b(2.04,3.99,2.12,4.11,.26,1.15,oak);
    b(2.04,4.13,2.72,4.11,.18,.14,edge);
    for(let i=0;i<12;i++)b(.21+wear()*3.8,4.06,2.804,.18,.09+wear()*.21,.045,0x506551);
    post(2.01,2.78,3.94);
    if(r.lowered){
      const spray=new VoxelBuilder();
      for(let j=0;j<42;j++)spray.box(2.8+rand()*2.7,-.39+rand()*.3,2.58+rand()*.47,.09,.08,.09,0xb6faff);
      for(let j=0;j<8;j++)b(3.9,3.8,1.71+j*.104,.37,.71,.11,j%3?0x439dc3:0xa5edf7);
      const drops=spray.toMesh();group.add(drops);
      ticks.push(t=>{rotor.rotation.z=-t*.51;drops.position.y=.1*Math.sin(t*12)});
    }
    for(const x of [8.1,10.87]){
      post(x,3.25,3.35);
      for(let i=0;i<23;i++)b(x,2.73-i*.114,3.22-(r.lowered?i*.122:0),.08,.15,.14,brass);
    }
    b(9.48,3.25,3.25,3.49,.24,.33,oak);
    lamp(11,2.64,3.59);
    for(let j=0;j<9;j++)b(9.48,r.lowered?.02:.13+j*.29,r.lowered?3.29-j*.33:3.18,2.55,r.lowered?.14:.27,r.lowered?.31:.17,j%2?oak:edge);
  }
  group.add(works.toMesh(),terrain.toMesh(),lit.toMesh({emissive:0xffcc88,emissiveIntensity:.62}));
  return (t:number)=>{for(const tick of ticks)tick(t)};
}

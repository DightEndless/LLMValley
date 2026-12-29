import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder,seededRand} from "../../engine/voxel-builder.ts";

export function buildLeviathan(group:T.Group,battle:boolean){
  const rand=seededRand(77),land=new VoxelBuilder(),b=land.box.bind(land);
  group.add(new T.HemisphereLight(0xd1eaff,0x899ac9,1.65));
  b(7,-2.3,0,44,1,22,0x105465);
  for(let i=0;i<42;i++){
    const x=i-14,h=rand()*2.8;
    b(x,h/2-1,-6,1.03,h+2,1.6,0x203650);
  }
  for(let i=0;i<28;i++){
    const x=.25+i*.5,z=4.36+rand()*.54;
    b(x,-1.55,(z+10)/2,.501,3.1,10-z,i%3?0x313049:0x38344d);
    b(x,-.07,z,.5,.15,.23,0x589598);
    if(i<4||i>23){
      for(let j=0;j<9;j++){
        const h=rand()*1.36;
        b(x,h/2,5.3+j*.52,.5,h,.53,0x282238);
        b(x,h,5.3+j*.52,.2,.12,.26,0xce6540);
      }
    }
  }
  for(const x of [3,11]){
    b(x,.55,7.8,.17,1.1,.17,0x884934);
    b(x,1.3,7.8,.42,.5,.42,0xffc56a);
    b(x,1.61,7.8,.55,.13,.55,0x27253a);
    const l=new T.PointLight(0xff892b,13,5);l.position.set(x,1.35,7.98);group.add(l);
  }
  group.add(land.toMesh());
  const foam=new VoxelBuilder();
  for(let i=0;i<590;i++)foam.box(rand()*38-12,-1.77,rand()*10-5,.14+rand()*.63,.04,.066,i%4?0x248899:0x72ded2);
  const wake=foam.toMesh();group.add(wake);
  const parts=spine(group);
  function animate(t:number){
    const attack=Math.max(0,t-2.6);
    parts[0]!.getObjectByName("jaw")!.rotation.z=.06+.045*Math.sin(t*3)+(battle?.47*Math.max(0,Math.cos(attack*5))*Math.min(1,t/2.6):0);
    const x=battle?20-9.35*Math.min(1,t/2.6)-Math.max(0,Math.sin(attack*5))*1.25:22-5.95*t;
    wake.position.x=-.67*Math.sin(t*1.8);
    parts.forEach((m,i)=>{
      const u=t*1.56-i*.29;
      m.position.set(x+i*.8,.24+.32*Math.sin(u)+(battle?.86*Math.exp(-i*.19)-Math.max(0,attack-1.96)*16:0),
        1.1+.59*Math.cos(u)+(battle?.86*Math.exp(-i*.19):0));
      m.rotation.x=.1*Math.sin(u);
      m.visible=m.position.x>-13&&m.position.x<29;
    });
  }
  animate(0);return animate;
}

function spine(group:T.Group,giant=false){
  const ink=0x212038,plate=0x433d61,tip=0xff6736;
  const parts:T.Mesh[]=[];
  for(let i=0;i<84;i++){
    const v=new VoxelBuilder(),box=v.box.bind(v);
    const k=Math.min(1,(84-i)/19);
    // Octagonal trunk: both axes span 3.70 before fins and spines.
    box(0,0,0,.87,3.7*k,2.15*k,ink);
    box(0,0,0,.88,2.96*k,3.16*k,ink);
    box(0,0,0,.89,1.82*k,3.7*k,ink);
    for(const s of [-1,1]){
      box(0,.99*k,s*1.44*k,.83,.77*k,.42*k,i%3?plate:0x574f72);
      box(0,.36*k,s*1.86*k,.78,.14*k,.08*k,i%3?0xa44354:tip);
      box(0,1.49*k,s*.97*k,.78,.36*k,.51*k,plate);
      if(i===6||i===7||i===18||i>79){
        for(let j=0;j<5;j++)box(j*.32,-.04+j*.15,s*(1.35+j*.43)*k,.91,.23,.54,j===4?tip:plate);
      }
    }
    const h=(giant?.38+1.48*Math.pow(.5+.5*Math.cos(i*1.24),2)+.36*Math.sin(i*.53):i%4===0?1.55:i%4===1?1:.43)*k;
    box(0,1.77*k+h*.4,0,.8,h,.89*k,plate);
    box(.12,1.77*k+h*.82,0,.58,h*.59,.53*k,0x76638b);
    box(.17,1.77*k+h*1.15,0,.39,.14*k,.36*k,tip);
    if(i===0){
      box(-1,.06,0,2.54,2.94,3.62,ink);
      box(-2.91,-.12,0,1.92,1.25,2.84,plate);
      box(-2.8,-.89,0,2.1,.21,2.59,tip);

      for(const s of [-1,1]){
        // Keep the iris connected around the pupil at thumbnail scale.
        box(-1.71,.42,s*1.86,.92,.42,.16,0xffb32e);
        box(-1.41,.59,s*1.86,.72,.28,.16,0xffb32e);
        box(-1.12,.72,s*1.86,.39,.2,.16,0xff8126);
        box(-1.86,.41,s*1.96,.15,.25,.1,ink);
        box(-1.63,.53,s*1.96,.13,.12,.1,0xfff6b0);
        box(-1.97,.83,s*1.89,.75,.36,.44,plate);
        box(-1.14,1.01,s*1.89,.98,.36,.44,plate);
        box(-3.43,.54,s*.89,.48,.18,.32,ink);
        for(let j=0;j<4;j++){
          box(-3.54+j*.41,-.8,s*1.41,.19,.35,.13,0xffdeb1);
          box(-.84+j*.51,1.44+j*.41,s*(1.21+j*.17),.86,.65,.6,j===3?0xffab63:0xcc835f);
          box(-.71+j*.23,.04,s*1.87,.12,1-j*.12,.14,tip);
        }
      }
    }
    const m=v.toMesh();parts.push(m);group.add(m);
    if(i===0){
      const lower=new VoxelBuilder();
      lower.box(-1.17,0,0,2.34,.46,2.77,ink);
      lower.box(-1.23,.23,0,2.1,.1,2.49,0xac4448);
      const jaw=lower.toMesh();
      jaw.name="jaw";
      jaw.position.set(-1.47,-1.22,0);
      m.add(jaw);
    }
  }
  return parts;
}

// Local coordinates: residents stand on the pier at z=0, facing the inlet (-Z).
export function calderaShore(root:T.Group){
  const rand=seededRand(132), land=new VoxelBuilder(), b=land.box.bind(land);
  root.name="mine:caldera";
  for(let i=0;i<60;i++){
    const x=i*.8-24,z=-26+3*Math.sin(x*.24)+rand()*2,h=4+rand()*6+4*Math.cos(x*.32);
    const rise=h*.55;
    for(let j=0;j<3;j++){
      const top=rise*(1-j*.31);
      b(x,top/2-1,z+j*1.74,.84,top,2.24,j===1?0x382533:0x271f30);
      b(x,top-1,z+j*1.74,.85,.16,2.27,j===2?0x5f393a:0x432d37);
    }
    if(i%7===0)b(x,rise*.18-1,z+4.62,.13,rise*.36,.15,0xb45327);
  }
  for(const s of [-1,1]){
    for(let i=0;i<85;i++){
      const x=s*(4+rand()*13), z=rand()*11-3, h=Math.max(.25,(Math.abs(x)-4)*rand()*.55);
      b(x,h/2-1,z,1.2,h,1.25,0x26243b);
      b(x,h-1,z,1.22,.18,1.27,0x554562);
      if(i%4===0)b(x,h-.85,z,.4,.22,.42,0xf46a37);
    }
    for(let i=0;i<4;i++){
      const x=s*3.56,z=i*2.65-.54;
      b(x,-.7,z,.33,2.54,.34,0x503538);
      b(x,.38,z,.39,.15,.39,0x1b2637);
      if(i%2===0){
        b(x,.84,z,.31,.55,.31,0xffdb81);
        b(x,1.16,z,.51,.13,.51,0x282438);
        const l=new T.PointLight(0xff8129,8,4);l.position.set(x,.93,z);root.add(l);
      }
      if(i<3)b(x,.26,z+1.33,.1,.09,2.65,0x916446);
    }
  }
  for(let i=0;i<35;i++){
    b(0,-.15,i*.38-2.2,7.35+rand()*.22,.3,.35,i%3?0x805047:0x975f49);
    for(const s of [-1,1])b(s*3,.01,i*.38-1,.09,.03,.09,0x292333);
  }
  b(0,-.43,4,7.4,.53,12.8,0x453239);
  b(0,-.25,-2.8,9,.49,1.4,0x333147);
  const smoke=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({
    transparent:true,opacity:.28,depthWrite:false
  }),96);
  smoke.frustumCulled=false;
  const chimneys:number[][]=[];
  for(const s of [-1,1]){
    const x=s*5.65;
    b(x,-.57,2,2.3,1.1,8,0x362c3c);
    for(let i=0;i<16;i++)b(x,-.04,-1.77+i*.5,2.28,.16,.48,i%3?0x704132:0x884e32);
    for(const z of [-1,5.5]){
      b(x,1.39,z,.39,2.82,.42,0x384054);
      for(const y of [.2,1.74,2.7])b(x,y,z,.49,.14,.52,0xb66734);
      b(x-s*.64,2.88,z,1.98,.24,.42,0x9b542e);
      b(x-s*1.36,2.33,z,.055,1.1,.055,0x292333);
      b(x-s*1.36,1.79,z,.23,.19,.21,0xc48846);
      b(x,3.14,z,.23,.32,.23,0xffcb68);
    }
    b(x,2.7,2.25,.19,.19,6.5,0x52383a);
    for(let j=0;j<3;j++){
      const u=s*(6.8+j*.93),z=-1.6+j*1.78,h=[2.71,4.29,2.09][j]!;
      chimneys.push([u,h,z]);
      for(let i=0;i<14;i++){
        const w=1.83-i*.085+rand()*.16;
        b(u,i*h/14-.21,z,w,h/14+.05,w,i%3?0x27263a:0x4b3644);
        b(u+.21*Math.sin(i),i*h/14-.21,z+w*.5,.24,.1,.07,0xe79334);
      }
      b(u,h-.28,z,.59,.14,.59,0xffae3b);
    }
  }
  root.add(land.toMesh());
  const pose=new T.Matrix4();
  for(let i=0;i<smoke.count;i++)smoke.setColorAt(i,new T.Color(i%13?0x141324:0xffb43c));
  root.add(smoke);
  return (t:number)=>{
    for(let i=0;i<smoke.count;i++){
      const [x=0,y=0,z=0]=chimneys[i%6]!,a=(t*.36+Math.floor(i/6)/16+i*.003)%1;
      const w=i%13?.36+.58*Math.sin(a*Math.PI):.09;
      smoke.setMatrixAt(i,pose.makeScale(w,w,w).setPosition(x+a*(.84+.37*Math.sin(i+t)),y-.23+a*3.45,z+a*.37*Math.cos(i)));
    }
    smoke.instanceMatrix.needsUpdate=true;
  };
}

export function caldera(root:T.Group,battle:boolean,won:boolean){
  const rand=seededRand(132);
  root.name="mine:leviathan";
  const parts=spine(root,true);
  const ridge=new VoxelBuilder(),spray=new VoxelBuilder();
  for(let i=0;i<64;i++){
    const h=1.6+rand()*1.8+1.1*Math.cos(i*.47);
    ridge.box(i*.8-25,h*.5-1,0,.85,h,2,0x24263e);
    ridge.box(i*.8-25,h-1,0,.74,.2,1.4,0x685677);
    if(i%3===0)ridge.box(i*.8-25,h-.86,0,.45,.09,.6,0xff7442);
  }
  for(let i=0;i<190;i++)spray.box(rand()*24-12,rand()*.45,rand()*1.5,.12+rand()*.45,.12,.22,i%3?0x6edcde:0xcffcff);
  const coil=ridge.toMesh(),crest=spray.toMesh();root.add(coil,crest);
  const gem=new VoxelBuilder();
  gem.box(-.47,-.68,1.92,.61,.17,.19,0x55dada);
  gem.box(-.25,-.55,1.92,.42,.14,.19,0x71ffff);
  gem.box(-.49,-.65,2.03,.21,.09,.06,0xeaffff);
  const scale=gem.toMesh();parts[0]!.add(scale);
  const S=T.MathUtils.smoothstep;
  return (t:number)=>{
    const rush=S(t,.15,1.8), strike=Math.exp(-(((t-3.55)/.28)**2));
    const dive=S(t,4.29,5.1);
    const load=battle?S(t,2.76,3.28)*(1-S(t,3.32,3.55)):0;
    const recoil=battle?Math.max(0,1-Math.abs(t-2.8)/.19):0;
    const fall=battle&&won?S(t,4.23,4.93):0;
    parts[0]!.getObjectByName("jaw")!.rotation.z=.052+.04*Math.sin(3*t)+.54*load+.25*fall;
    coil.position.set(-3*t,-.4-5*S(t,1,2.8),-15);
    coil.rotation.x=.44*S(t,.6,2);
    crest.position.set(0,-.95,battle?-2.7:-6.2);
    crest.scale.y=battle?rush*(1+2*strike)*(1-dive):S(t,1.35,2.7)*(1-S(t,6.4,7.9));
    const x=battle?16-12*rush-1.6*strike+3*dive:16-12*S(t,1,3)-33*Math.max(0,t-3.18)**1.12;
    scale.visible=!battle||!won||t<4.35;
    parts.forEach((part,i)=>{
      const near=Math.exp(-i*.105),u=t*1.9-i*.29;
      const y=battle?-2.8+near*(4*rush-.75*strike)-9*dive:
        -11+11.3*S(t,1,2.9)-1.1*S(t,3,4)-3*S(t,7.6,8);
      part.scale.setScalar(2.15);
      part.position.set(x+i*1.72,y+.55*Math.sin(u)+.8*Math.cos(i*.29),
        -10+(battle?(3.64*rush+1.4*strike)*near:1.4*Math.sin(i*.18+t))+.5*Math.cos(u));
      part.rotation.x=.1*Math.sin(u)+near*.68*fall;
      part.rotation.z=near*(.23*strike-.17*load-.13*recoil+.31*fall);
      part.position.y+=near*(.61*load+.34*recoil);
      part.visible=Math.abs(part.position.x)<36;
    });
  };
}

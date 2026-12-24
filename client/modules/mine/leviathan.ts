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
    const h=(i%4===0?1.55:i%4===1?1:.43)*k;
    box(0,1.77*k+h*.4,0,.8,h,.89*k,plate);
    box(.12,1.77*k+h*.82,0,.58,h*.59,.53*k,0x76638b);
    box(.17,1.77*k+h*1.15,0,.39,.14*k,.36*k,tip);
    if(i===0){
      box(-1,.06,0,2.54,2.94,3.62,ink);
      box(-2.91,-.12,0,1.92,1.25,2.84,plate);
      box(-2.8,-.89,0,2.1,.21,2.59,tip);
      box(-2.64,-1.22,0,2.34,.46,2.77,ink);
      for(const s of [-1,1]){
        box(-1.66,.46,s*1.85,.93,.49,.16,0xffac38);
        box(-1.77,.45,s*1.96,.17,.47,.1,ink);
        box(-1.36,.91,s*1.89,1.76,.42,.44,plate);
        box(-3.43,.54,s*.89,.48,.18,.32,ink);
        for(let j=0;j<4;j++){
          box(-3.54+j*.41,-.8,s*1.41,.19,.35,.13,0xffdeb1);
          box(-.84+j*.51,1.44+j*.41,s*(1.21+j*.17),.86,.65,.6,j===3?0xffab63:0xcc835f);
          box(-.71+j*.23,.04,s*1.87,.12,1-j*.12,.14,tip);
        }
      }
    }
    const m=v.toMesh();parts.push(m);group.add(m);
  }
  function animate(t:number){
    const attack=Math.max(0,t-2.6);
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

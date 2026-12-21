import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette } from "../../engine/palette.ts";

const bark=0x633a2d, oak=0xa45c30, pine=0xe39e57, iron=0x405065;
const snow=0xf5fbff, gold=0xffc247;

// The headrace, wheel and ridge follow the northern fence. The long sides
// grow from the south so an expansion doesn't move established trees.
export function highlands(v:VoxelBuilder, glow:VoxelBuilder, season:string, north:number){
  const b=v.box.bind(v), p=getSeasonPalette(season), cold=season==="winter";
  const r=seededRand(91832);
  const water=cold?0x9fd8ec:0x319aa9;
  function tree(x:number,y:number,z:number,s:number,birch:boolean){
    const trunk=birch?0xffebc5:bark;
    b(x,y+s,z,.32*s,2*s,.32*s,trunk);
    if(birch){
      for(let j=0;j<4;j++)b(x+.06*s*(j%2?1:-1),y+s*(.32+j*.36),z+.155*s,.21*s,.081*s,.045*s,iron);
      for(let j=0;j<6;j++){
        const a=j*2.4,w=(1.36-.09*j)*s,dx=x+Math.cos(a)*w*.53,dz=z+Math.sin(a)*w*.48;
        const cy=y+(1.86+j*.34)*s;
        b(dx,cy,dz,w,1.26*s,w,pick(j<3?p.foliageDark:p.foliageLight,r()));
        if(cold)b(dx,cy+.68*s,dz,w,.13*s,w,snow);
      }
    }else{
      const shades=cold?[0x275064,0x447587,0x7296a5]:[0x154c42,0x21705a,0x419261];
      for(let j=0;j<5;j++){
        const w=(2.32-j*.44)*s,h=y+(.99+j*.69)*s;
        b(x,h,z,w,.68*s,w,shades[Math.floor(j/2)]!);
        b(x,h+.39*s,z,w*.78,.25*s,w*.78,cold?snow:shades[Math.min(2,1+Math.floor(j/2))]!);
        if(j<3)b(x,h-.09*s,z,w*1.24,.36*s,w*.48,shades[0]!);
      }
    }
  }
  function ledge(x:number,z:number,h:number,w:number){
    b(x,h/2,z,w,h,3.4,0x655d6a);
    b(x,h-.34,z,w+.06,.46,3.48,0x97877c);
    b(x,h,z,w+.1,.29,3.59,cold?snow:pick(p.grass,r()));
    for(let i=0;i<3;i++){
      const t=h*(.31+r()*.57);
      b(x+w*(i-1)*.31,t/2,z+1.7,w*.36,t,.35+r()*.46,pick([0x877774,0xa49788,0x756e78],r()));
    }
  }
  for(let j=-5;j<21;j++){
    const x=j*2.5, z=north-6.1+.67*Math.sin(j);
    const h=2.3+1.25*Math.cos(j*.87)+r();
    ledge(x,z,h,2.53);
    tree(x+r()-.5,h,z+.41,.84+r()*.64,j%4===1);
    ledge(x,north-9.35,h+2+r()*2,2.57);
    tree(x,0,north-12,1.9+r(),false);
    if(x<1||x>6)tree(x,.02,north-2.25+r(),.57+r()*.53,r()<.44);
  }
  for(const side of [-1,1]){
    const random=seededRand(846+side);
    for(let z=24;z>=north-3;z-=2.95){
      const x=20+side*(21+random()*1.88);
      tree(x,0,z+random(),.7+random()*.51,random()<.55);
      const height=1.1+random()*2; ledge(20+side*25,z,height,4.4);
      tree(20+side*25,height,z,1.2+random(),false);
    }
  }
  // Broken bands of meadow soften the straight fence line.
  for(let j=0;j<380-7*north;j++){
    const x=r()*46-3,z=north-3+r()*(30-north);
    if(x>1.7&&x<38.3&&z>1.7+north&&z<22.8)continue;
    if((x>17&&x<23&&z>=22)||(x>1&&x<36&&z<north+2&&z>=north-.4))continue;
    if((x>1&&x<7&&z<north+2)||(x>8&&x<12&&z>=23))continue;
    const k=.12+r()*.3;
    b(x,k*.5,z,k,k,k,pick(p.foliageDark,r()));
    b(x,k,z,k*.62,.13,k*.62,cold?snow:pick(p.flower,r()));
  }

  // Flow across the back of the headland, then through both culverts.
  b(3.5,.034,north+2.67,.74,.065,.68,water);
  b(15.3,.036,north+.81,21.14,.064,.54,water);
  b(25.5,.036,north+2.03,.74,.064,1.94,water);
  for(let j=0;j<21;j++){
    for(const dz of [.48,1.14])b(5.42+j,.082,north+dz,.97,.146,.132,0x95857b);
    if(j%3!==0)b(5.5+j,.073,north+.72+.05*(j%4),.44,.016,.064,0xd6ffff);
  }
  for(const x of [25.055,25.945])b(x,.083,north+2,.14,.142,1.96,0xa08a77);
  for(const x of [9.23,15.24,21.06]){
    for(let j=0;j<5;j++)b(x+.205*j,.175,north+.83,.19,.124,1.13,j%2?pine:oak);
  }

  // Stone-lined channel descending from the high ridge.
  const z=north;
  for(let j=0;j<6;j++){
    const h=(6-j)*.38;
    b(3.49,h/2,z-4.32+j*.48,1.1,h,.51,water);
    b(3.49,h,z-4.13+j*.48,.98,.066,.13,0xc4ffff);
    for(const x of [2.69,4.28])b(x,h*.52,z-4.32+j*.48,.51,h+.19,.52,0x807786);
  }
  b(3.5,.034,z+.54,2.96,.063,4.31,water);
  for(const x of [1.92,5.08])for(let j=0;j<7;j++)
    if(x<5||j!==4)b(x,.154,z-1.33+j*.59,.34,.32+r()*.09,.56,0x918176);
  for(let j=0;j<21;j++)b(2.35+r()*2.25,.074,z+r()*2.27-1.2,.19+r()*.39,.018,.045,0x9debea);
  for(const dz of [-.85,.45]){
    b(3.5,.82,z+dz,.31,1.65,.32,bark);
    b(3.5,1.36,z+dz,.45,.38,.4,oak);
  }
  const wheel=new VoxelBuilder();
  for(let j=0;j<32;j++){
    const a=j*Math.PI/16,x=Math.sin(a),y=Math.cos(a);
    for(const k of [-.39,.39])wheel.box(1.29*x,1.29*y,k,.274,.274,.154,oak);
    if(j%2===0)wheel.box(1.394*x,1.394*y,0,.203,.203,.92,pine);
    if(j%4===0){
      for(let n=1;n<8;n++)wheel.box(.171*n*x,.171*n*y,.34,.196,.196,.163,bark);
      wheel.box(1.29*x,1.29*y,.479,.122,.122,.065,gold);
    }
  }
  wheel.box(0,0,0,.36,.36,1.87,iron);
  wheel.box(0,0,.964,.24,.24,.1,gold);
  const rotor=wheel.toMesh();
  rotor.name="annex:waterwheel";
  rotor.position.set(3.5,1.56,z-.23);

  // Store loft over the existing shed, with clay roof and glowing dormer.
  for(let j=0;j<7;j++){
    const y=2.35+j*.177;
    b(33,y,z+.95,3.66-j*.5,.19,1.54,j%2?oak:pine);
    for(const sign of [-1,1]){
      const x=33+sign*(1.92-j*.29);
      b(x,y+.095,z+1,.41,.178,2.35,0x883c32);
      b(x,y+.21,z+1,.398,.068,2.36,cold?snow:j%2?0xe2773d:0xc54c31);
    }
  }
  b(33,2.7,z+1.76,.86,.72,.105,bark);
  for(const x of [32.84,33.16])for(const y of [2.565,2.853])
    glow.box(x,y,z+1.831,.233,.22,.047,0xffd469);
  for(let j=0;j<10;j++)b(31.22+j*.393,1.958,z+2.16,.389,.216,.19,j%2?0xffefb7:0x24837c);
  for(const x of [31.37,34.63])glow.box(x,1.42,z+1.89,.19,.34,.19,gold);
  // Blue-green entrance canopy and a wheat emblem over the southern path.
  for(let i=0;i<15;i++){
    b(17.02+i*.43,2.49,22.38,.422,.16,.85,cold?snow:i%2?0x246269:0x29847c);
    b(17.02+i*.43,2.61,22.36,.422,.097,.48,cold?0xc8dfef:0x47a393);
  }
  for(const sign of [-1,1]){
    const x=20.03+sign*2.65;
    b(x,.25,22.4,.51,.49,.54,0x847777);
    for(const y of [.57,1.81])b(x,y,22.4,.37,.13,.39,pine);
    glow.box(x-sign*.5,1.88,22.38,.22,.34,.23,gold);
    b(x-sign*.5,1.705,22.38,.31,.066,.31,bark);
  }
  b(20.03,2.365,22.832,.95,.66,.115,bark);
  glow.box(20.03,2.34,22.901,.067,.48,.036,gold);
  for(const dx of [-1,1]){
    for(let j=0;j<3;j++){
      glow.box(20.03+dx*.108,2.28+j*.119,22.905,.128,.077,.045,gold);
      glow.box(20.03+dx*.19,2.32+j*.119,22.905,.065,.062,.045,gold);
    }
  }

  // Hay cart tucked outside the main gate.
  for(const x of [9.45,11.36]){
    for(const dz of [-.58,.58]){
      b(x,.43,24+dz,.77,.55,.19,bark);
      b(x,.43,24+dz,.53,.83,.18,bark);
      b(x,.43,24+dz,.36,.36,.24,pine);
    }
  }
  b(10.4,.78,24,2.85,.22,1.24,oak);
  for(let j=0;j<3;j++){
    const x=9.78+j%2*1.22+(j===2?.61:0),y=j===2?1.87:1.21;
    b(x,y,24,1.19,.64,1.03,0xe8a732);
    b(x,y+.3,24,1.16,.12,1.04,cold?snow:0xffda6e);
    for(const dx of [-.36,.36])b(x+dx,y,24,.083,.738,1.06,0x986632);
  }
  return {rotor,update:(seconds:number)=>{rotor.rotation.z=cold?0:-seconds*.39;}};
}


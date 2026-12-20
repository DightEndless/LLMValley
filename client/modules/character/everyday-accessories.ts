import type {OutlinedVoxelPart as Part} from "./voxel-human.ts";
import type {HeadMetrics, LimbMetrics, TorsoMetrics} from "./voxel-wardrobe.ts";
import {slotHas, type Appearance} from "./skeleton.ts";

const brass=0xffc765, leather=0x633324, cream=0xfff1cf;

export function roundFrames(p:Part,m:HeadMetrics){
  const ink=0x49302b, z=m.fz+.51;
  for(const s of [-1,1]){
    const x=s*m.eyeX, y=m.eyeY;
    for(const a of [-1,1]){
      p.box(x,y+a*1.47,z,1.89,.32,.32,ink,false);
      p.box(x+a*1.5,y,z,.32,1.87,.32,ink,false);
      for(const b of [-1,1]){
        p.box(x+a*1.07,y+b*1.29,z,.53,.35,.31,ink,false);
        p.box(x+a*1.31,y+b*1.02,z,.36,.48,.31,ink,false);
      }
    }
    p.box(x-.93,y+.83,z+.11,.46,.27,.14,0xdaf5fa,false);
    p.box(x+s*1.73,y+.35,z,.5,.53,.34,brass,false);
    p.box(x+s*1.97,y+.35,z-.66,.33,.36,1.55,ink,false);
  }
  p.box(0,m.eyeY+.25,z,2*m.eyeX-2.88,.31,.32,leather,false);
}

// Warm knitted wrap: the two fringed ends fall to different heights.
export function scarfWrap(p:Part,m:TorsoMetrics,clearance:number){
  const red=0xcb343c, shadow=0x91263a, rim=0xf05b4c;
  const z=m.d/2+.75+clearance*.55;
  p.box(0,m.h-.17,.09,m.w+.72,1.49,z*2,shadow);
  p.box(0,m.h-.54,.04,m.w+1.1,1.21,z*2+.15,red);
  p.box(-.54,m.h-1.25,z-.01,m.w-.74,.78,.83,shadow);
  p.box(-.95,m.h-.76,z+.23,4.84,.83,.72,rim);
  p.box(1.77,m.h-.98,z+.56,2.37,1.71,1.02,red);
  for(const s of [-1,1]){
    const x=s>0?2.14:.58, w=s>0?1.52:1.22;
    const h=m.h*(s>0?.53:.39), end=m.h-h, f=z+(s>0?.18:.04);
    p.box(x,m.h-(h+1.3)/2,f,w,h-1.3,.67,s>0?red:shadow);
    p.box(x,end+.79,f,w+.04,.32,.76,cream,false);
    p.box(x,end+.33,f,w+.05,.19,.76,rim,false);
    for(const j of [-1,0,1])p.box(x+j*w*.34,end-.25,f,.33,j===0?.77:.59,.46,red);
  }
}

export function bowTie(p:Part,m:TorsoMetrics,z:number){
  const y=m.h*.843;
  for(const s of [-1,1]){
    p.box(s*.84,y,z,1.1,1.01,.62,0xc02f52);
    p.box(s*1.38,y,z,.69,1.56,.67,0xe44a62);
    p.box(s*.96,y+.26,z+.36,.83,.21,.16,0xff9992,false);
    p.box(s*.85,y-.76,z-.06,.62,1.13,.45,0xa12343);
  }
  p.box(0,y,z+.25,.91,1.15,.71,0xf05b68);
  p.box(0,y,z+.64,.38,.45,.17,brass,false);
}

export function satchel(p:Part,m:TorsoMetrics){
  const z=-m.d/2-1.72, y=m.h*.52;
  const canvas=0xc37d45;
  // Limit pockets to the channel left by fittedHair.
  p.box(0,y,z,5.26,5.54,2.62,canvas);
  p.box(0,y-2.54,z,5.41,.69,2.79,leather);
  p.box(0,y+2.91,z,2.15,.46,.68,leather);
  p.box(0,y+1.75,z-.21,5.51,1.74,2.72,0x935132);
  p.box(0,y+.84,z-1.55,4.85,.52,.34,0x783821);
  p.box(0,y-1.04,z-1.46,3.5,1.78,.88,0x94492b);
  p.box(0,y-.57,z-1.94,3.6,.64,.29,0xdb9556);
  p.box(0,y-.87,z-2.14,.67,.58,.19,brass,false);
  for(const s of [-1,1]){
    p.box(s*.92,y+2.68,z,.34,.61,.63,leather);
    p.box(s*2.75,y-.94,z,.75,2.32,1.98,0x8a4426);
    p.box(s*2.76,y+.15,z,.78,.47,2.03,0xe1a162);
    p.box(s*1.47,y+1.58,z-1.63,.61,2.48,.26,leather,false);
    p.box(s*1.47,y+1.06,z-1.83,.88,.81,.22,brass,false);
    p.box(s*1.47,y+1.1,z-1.96,.45,.34,.14,leather,false);
    const x=s*m.w*.39;
    p.box(s*2.4,m.h*.84,z+.74,.83,m.h*.32,1.16,leather);
    p.box(x,m.h-.46,-.52,.76,1.05,m.d+2.39,leather);
    p.box(x,m.h*.73,m.d/2+.57,.73,m.h*.5,.48,0x85462a);
    p.box(x,m.h*.73,m.d/2+.86,.81,.49,.22,brass,false);
    p.box(x,m.h*.52,.17,.79,.75,m.d+1.64,leather);
  }
}

export function featherWings(p:Part,m:TorsoMetrics,bag:boolean){
  const y=m.h*.64,z=-m.d/2-1.31;
  const ice=0xb1c7e4, sky=0xd6e4f6, white=0xfffdf6;
  for(const s of [-1,1]){
    const root=bag?6.14:4.01;
    p.box(s*(root+2)/2,y,z,root-1.24,1.57,1.88,ice);
    p.box(s*root,y+.17,z-.52,2.2,2.71,1.39,sky);
    // Staggered flight feathers, with the shorter ones tucked under the leading edge.
    for(let i=0;i<3;i++){
      const run=4-i, fz=z-.84+i*.22;
      for(let j=0;j<run;j++){
        const x=root+.74+j*1.13, h=y+1.21-i*1.61+j*(.74-i*.34);
        p.box(s*x,h,fz,1.65,1.77,1.02,i===0?white:sky);
        p.box(s*x,h-.55,fz-.57,1.39,.57,.24,ice,false);
        if(j===run-1)p.box(s*(x+.97),h+.53,fz,1.07,1.16,.87,white);
      }
    }
    p.box(s*(root+.47),y+.25,z-1.35,2.06,1.78,.66,white);
    p.box(s*(root+1.43),y+.83,z-1.36,1.23,1.41,.62,white);
    p.box(s*root,y,z-1.74,.76,.76,.23,brass,false);
  }
}

export function beltPouch(p:Part,m:TorsoMetrics){
  const x=m.hipW*.38,y=m.h*.2,z=m.hipD/2+.73;
  p.box(x,y+.84,z-.33,1.22,1.42,.65,leather);
  p.box(x,y,z,2.25,2.08,1.49,leather);
  p.box(x,y-.2,z+.59,1.89,1.41,.62,0xaf6134);
  p.box(x,y+.57,z+.53,2.38,.89,.98,0xca8046);
  p.box(x,y+.08,z+.97,.72,1.28,.33,leather,false);
  p.box(x,y+.01,z+1.14,.56,.56,.23,brass,false);
}

// A low sweep preserves the bag silhouette. A free tail curls up in a question mark.
export function catTail(p:Part,m:TorsoMetrics,low:boolean,fur:number,tip:number){
  const z=-m.hipD/2-.51;
  p.box(0,.31,z-1.23,1.42,1.53,3.21,fur);
  const path=low
    ? [[0,.11],[1.21,-.53],[2.53,-1.04],[3.86,-1.38],[5.2,-1.22],[6.48,-.78],[7.55,.05],[8.22,1.16],[8.22,2.37],[7.48,3.27]]
    : [[0,.49],[1.14,1.01],[2.43,1.44],[3.62,2.05],[4.6,3.02],[5.19,4.25],[5.28,5.58],[4.74,6.77],[3.59,7.19],[2.62,6.44]];
  for(const [i,[x,y]] of path.entries()){
    const d=i===9?1.15:i>=6?1.68:1.53;
    p.box(x,y,z-2.91-Math.min(i,5)*.31,d,d,1.48,i>=7?tip:fur);
  }
}

export function wristwear(p:Part,o:Appearance["outfit"],m:LimbMetrics,side:"left"|"right"){
  const wrist=o.wristAcc, y=-m.h*.795,z=m.d/2+.55;
  const band=(color:number,h:number)=>p.box(0,y,0,m.w+.96,h,m.d+.96,color);
  if(side==="left"&&(slotHas(wrist,"watch")||slotHas(o.handAcc,"watch"))){
    band(leather,.87);
    p.box(0,y,z,1.48,1.42,.56,brass);
    p.box(0,y,z+.34,1.08,1.04,.21,cream,false);
    p.box(-.16,y+.13,z+.49,.23,.56,.13,leather,false);
    p.box(.03,y-.09,z+.49,.59,.2,.13,leather,false);
  }
  if(side==="right"&&slotHas(wrist,"jade_bangle")){
    band(0x56a99c,.77);
    p.box(0,y+.19,0,m.w+1,.39,m.d+1,0xc5f5dc);
    p.box(.39,y,z,.89,.74,.42,0x93dfc1,false);
    p.box(.78,y+.11,z+.18,.32,.34,.23,cream,false);
  }
  if(slotHas(wrist,"studded_band")){
    band(0x28212f,1.24);
    for(const x of [-.97,0,.97])p.box(x,y,z,.49,.48,.33,0xd9dde9,false);
    for(const s of [-1,1])p.box(s*(m.w/2+.51),y,0,.32,.48,.54,0xcccfdb,false);
  }
  if(slotHas(wrist,"ribbon_cuff")){
    band(0xfff6e9,.92);
    for(const s of [-1,1]){
      p.box(s*.57,y,z,.84,.84,.47,0xd67a96);
      p.box(s*.73,y-.54,z,.43,.71,.33,0xab4861,false);
    }
    p.box(0,y,z+.17,.58,.61,.52,0xffcc83,false);
  }
}

export const lampCenter = {y:-3.14,z:.65};

export function lantern(p:Part){
  const {y,z}=lampCenter, bronze=0x78412b, dark=0x482e29;
  p.box(0,0,z,2.28,.38,.4,dark);
  for(const s of [-1,1]){
    p.box(s*1.01,-.91,z,.3,1.98,.35,bronze);
    p.box(s*1.01,-1.76,z,.48,.49,.54,brass);
    for(const t of [-1,1])p.box(s*.98,y,z+t*.98,.3,2.23,.3,dark);
    p.box(0,y+s*1.06,z,2.62,.36,2.62,bronze);
    p.box(0,y+s*.89,z,2.32,.18,2.32,brass,false);
    p.box(0,y+s*1.36,z,1.88,.33,1.88,dark);
  }
  p.box(0,y,z,1.89,1.76,1.89,0xffbd4a);
  for(const s of [-1,1]){
    p.box(0,y-.13,z+s*.96,.91,1.12,.12,0xffeb85,false);
    p.box(.12,y+.48,z+s*.97,.48,.43,.13,cream,false);
    p.box(s*.96,y,z,.12,1.31,.86,0xffeb85,false);
  }
}

export function milkTea(p:Part){
  const x=-.43,z=1.84, pearl=0x412632;
  p.box(x,.58,z,2.04,1.87,2.04,0xf3ce98);
  p.box(x,-.68,z,1.84,.89,1.84,0xc68559);
  p.box(x,-1.11,z,1.8,.21,1.8,0xffddac);
  for(const s of [-1,1]){
    for(const i of [-1,0,1]){
      const y=i===0?-.8:-.53;
      p.box(x+i*.56,y,z+s*.92,.44,.44,.12,pearl,false);
      p.box(x+s*.92,y,z+i*.56,.12,.44,.44,pearl,false);
    }
  }
  p.box(x,.58,z+1.06,.8,.75,.12,0x8863b6,false);
  p.box(x-.78,1,z+1.04,.23,.72,.14,cream,false);
  p.box(x,1.47,z,2.29,.36,2.29,0xd9e6fa);
  p.box(x,1.76,z,1.79,.29,1.79,0xfffaf1);
  p.box(x+.21,2.27,z,.46,1.23,.46,pearl);
  p.box(x+.41,3.06,z,.46,.76,.46,pearl);
}

export function takeout(p:Part){
  const z=.65, blue=0x238eef, edge=0x154da2;
  for(const s of [-1,1]){
    p.box(0,0,z+s*.21,2.37,.33,.33,edge);
    for(const t of [-1,1])p.box(t*1.05,-.84,z+s*.24,.33,1.81,.39,edge);
    p.box(s*1.79,-3.03,z,.41,2.39,1.82,edge);
    p.box(s*1.9,-3.13,z,.33,1.71,1.52,blue);
  }
  p.box(0,-3.13,z,3.56,2.88,2.39,blue);
  p.box(0,-4.47,z,3.67,.43,2.43,edge);
  p.box(0,-1.66,z,3.44,.56,1.68,edge);
  p.box(0,-1.99,z,3.61,.42,2.52,0x66ceff);
  p.box(.55,-2.7,z+1.31,1.33,1.83,.17,0xfaffff,false);
  p.box(.55,-1.94,z+1.42,.68,.28,.13,brass,false);
  for(let i=0;i<3;i++)p.box(.51,-2.4-i*.35,z+1.42,i===2?.52:.88,.16,.13,0x526689,false);
}

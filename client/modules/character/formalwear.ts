import type {OutlinedVoxelPart as Part} from "./voxel-human.ts";
import type {TorsoMetrics as Torso} from "./voxel-wardrobe.ts";

const gold=0xeac16a, pearl=0xfff7ec, jade=0x129779, silver=0xc1cfe3;
const sides=[-1,1];

function jewel(p:Part,x:number,y:number,z:number,gem:number,metal=gold){
  p.box(x,y,z,1.32,1.27,.4,metal,false);
  p.box(x,y,z+.18,.84,1.61,.33,metal,false);
  p.box(x,y,z+.35,.78,.94,.23,gem,false);
  p.box(x-.16,y+.24,z+.49,.28,.31,.12,pearl,false);
}

export function cardigan(p:Part,m:Torso,cloth:number,edge:number,rib:number){
  const {w,h,d}=m,z=d/2+.46;
  p.box(0,h*.61,0,w+.44,h*.76,d+.51,pearl);
  p.box(0,h*.45,0,w+.91,h*.46,d+.87,cloth);
  p.box(0,h*.62,-d*.27,w+.91,h*.74,d*.52+.89,cloth);
  p.box(0,h*.24,0,w+.98,.78,d+.95,rib);
  for(const s of sides){
    p.box(s*w*.36,h*.81,0,w*.29+.8,h*.38,d+.86,cloth);
    p.box(s*.91,h*.91,z,.95,1.25,.31,0xfdfcff,false);
    p.box(s*.63,h*.83,z+.23,.89,.74,.32,0x763c2b,false);
    for(let i=0;i<4;i++)p.box(s*(1.58-i*.41),h*(.95-i*.09),z,.79,h*.115,.36,edge,false);
    p.box(s*2.37,h*.39,z,1.73,1.54,.28,rib,false);
    p.box(s*2.37,h*.46,z+.17,1.87,.34,.21,edge,false);
    p.box(s*2.41,h*.74,-z,1.39,1.76,.23,rib,false);
  }
  p.box(0,h*.84,z+.41,.55,.67,.31,gold,false);
  p.box(0,h*.44,z,.64,h*.44,.33,edge,false);
  for(const y of [.3,.44,.58])p.box(0,y*h,z+.22,.43,.42,.21,pearl,false);
}

type Jacket="velvet_blazer"|"magician_coat"|"gothic_coat"|"night_cape_coat";
export function jacket(p:Part,m:Torso,style:Jacket){
  const blazer=style==="velvet_blazer", tails=style==="magician_coat", night=style==="night_cape_coat";
  const {w,h,d,hipD,hipW}=m,z=d/2+.52;
  const coat=blazer?0x272535:tails?0x242039:night?0x1d2231:0x211b28;
  const lapel=blazer?0x544055:tails?0x484790:night?0x384560:0x711d38;
  const piping=blazer?0xf15a98:tails?0x9680ec:night?0x639afb:0xc6304c;
  const metal=night?silver:gold;
  p.box(0,h*.64,0,w+.52,h*.72,d+.58,blazer||tails||night?pearl:0x922338);
  p.box(0,h*.43,0,m.waistW+.81,h*.38,d+.71,tails?0x55419b:coat);
  p.box(0,h*.61,-d*.24,w+.94,h*.77,d*.59+.79,coat);
  p.box(0,h*.28,0,m.hipW+1,.71,m.hipD+1.15,coat);
  for(const s of sides){
    p.box(s*w*.35,h*.63,0,w*.31+.94,h*.74,d+.89,coat);
    for(let i=0;i<4;i++){
      const x=s*(tails?1.86-.26*i:2.11-.46*i),y=h*(.917-i*.111);
      p.box(x,y,z,1.33,h*.13,.37,lapel,false);
      p.box(x-s*.55,y,z+.19,.35,h*.124,.2,piping,false);
    }
    for(const y of [.39,.52])p.box(s*1.13,h*y,z+.19,.44,.45,.23,metal,false);
    p.box(s*2.54,h*.36,z,1.72,.29,.22,lapel,false);
    if(!night)p.box(s*.63,h*.85,z+.28,tails?1.49:1.08,tails?1.14:.82,.46,tails||blazer?0xe54379:0xfaf2e4);
  }
  if(blazer){
    p.box(0,h*.81,z+.36,.6,1.11,.61,0x518ad2);
    for(const s of sides)p.box(s*.42,h*.71,z+.14,.5,1.37,.26,piping,false);
    p.box(0,h*.057,0,hipW+1.73,h*.39,hipD+1.69,coat);
    for(let i=-3;i<=3;i++){
      const end=h*(.31-Math.abs(i)*.014);
      p.box(i*1.35,(h*.112-end)/2,0,1.16,h*.112+end,hipD+2.23,i%2?0x3a3146:0x46394e);
      p.box(i*1.35,-end+.34,0,1.27,.36,hipD+2.37,piping,false);
    }
    return;
  }
  if(night){
    for(let i=0;i<4;i++){
      const x=-3.31+i*1.39,drop=h*(.45-i*.072);
      p.box(x,h-drop*.5,0,1.57,drop,d+1.72,lapel);
      p.box(x,h-drop,0,1.59,.38,d+1.84,pearl,false);
    }
    jewel(p,-2.53,h*.82,z+.57,piping,silver);
    for(let i=0;i<6;i++)p.box(i*.51,h*.28-Math.sin(i*.63)*.71,z+.18,.52,.28,.22,silver,false);
  }else{
    jewel(p,0,h*.82,z+.47,tails?0xdc3775:0xa52545);
    if(!tails){
      for(let i=0;i<3;i++)p.box(0,h*(.71-i*.091),z+.23,1.68-i*.44,.63,.35,i===1?silver:pearl,false);
      p.box(0,h*.29,z+.32,1.45,.84,.42,gold,false);
    }
  }
  // Split coat backs and contrasting lining are visible while walking.
  for(const s of sides){
    for(let j=0;j<4;j++){
      const x=s*(.63+j*1.13),len=h*(tails?[.03,.32,.66,.48][j]:night?.68-j*.066:.49-j*.057);
      const rear=-hipD/2-1.11-j*.08;
      p.box(x,(h*.3-len)/2,rear,1.29,h*.3+len,1.04,coat);
      p.box(x,-len+.25,rear,1.32,.46,1.21,lapel);
      p.box(x,-len+.62,rear+.59,1.21,1.24,.22,piping,false);
      if(tails && j===2){
        p.box(x,h*.24,rear-.54,.59,.56,.24,gold,false);
        p.box(x,-len+.61,rear-.55,.41,.52,.24,gold,false);
      }
    }
    if(!tails){
      const x=s*(hipW/2+.67),length=h*(night?.54:.4);
      p.box(x,(h*.28-length)/2,-.38,1.05,h*.28+length,hipD+1.84,coat);
      p.box(x,-length+.47,-.38,1.09,.47,hipD+1.92,lapel);
      p.box(x-s*.31,(h*.22-length)/2,hipD/2+.62,.58,h*.22+length,.33,piping,false);
    }
  }
}

export function gown(p:Part,m:Torso,legLength:number){
  const {w,h,d}=m,z=d/2+.49;
  p.box(0,h*.77,0,w+.73,h*.46,d+.75,0xfffbf4);
  p.box(0,h*.45,0,m.waistW+.81,h*.34,m.waistD+.84,0xdadeea);
  for(const s of sides){
    for(let i=0;i<3;i++)p.box(s*(2.57-i*.86),h*(.95-i*.075),z,1.14,.77,.35,silver,false);
    p.box(s*.93,h*.47,z-.22,.33,h*.28,.23,pearl,false);
    p.box(s*1.26,h*.29,z+.12,1.63,.92,.51,jade);
  }
  jewel(p,0,h*.76,z,jade);
  p.box(0,h*.32,0,m.waistW+1.23,.75,d+1,gold);
  jewel(p,0,h*.31,z+.29,jade);
  // Fit the tiers to actual leg reach rather than extending a tall torso through the floor.
  const reach=legLength*.78;
  for(let j=0;j<3;j++){
    const top=j===0?h*.3:-reach*(j===1?.12:.54),end=-reach*(.19+j*.39);
    const width=m.hipW+1.24+j*2.19,depth=m.hipD+1.52+j*1.23;
    p.box(0,(top+end)/2,0,width,top-end,depth,0xdadbea);
    for(let i=-3;i<=3;i++){
      const x=i*width/7,hem=end+(i%2?.26:0);
      p.box(x,(top+hem)/2,0,width/7-.11,top-hem,depth+.51,i%2?0xf4f2fb:0xfffcf3);
      p.box(x,hem+.27,0,width/7+.12,.58,depth+.81,0xffffff,false);
      p.box(x,hem+.61,0,width/7+.12,.23,depth+.83,j===2?gold:0xc0c9e3,false);
      if(Math.abs(i)===2 && j===0)p.box(x,hem+.91,depth/2+.36,.59,.62,.22,gold,false);
    }
  }
}

export function sash(p:Part,m:Torso){
  const z=m.d/2+.64;
  for(const s of sides){
    for(const y of [.49,.63,.77])p.box(s*2.45,m.h*y,z-.15,.46,.48,.36,gold,false);
    p.box(s*3.6,-m.h*.04,m.hipD/2+.58,.52,m.h*.54,.41,jade,false);
    p.box(s*3.6,-m.h*.274,m.hipD/2+.79,.58,.43,.23,gold,false);
  }
  for(let i=0;i<8;i++){
    const x=-2.63+i*.7,y=m.h*(.957-.078*i);
    p.box(x,y,z,1.14,m.h*.161,.37,jade,false);
    p.box(x+.5,y+.28,z+.19,.36,.48,.23,gold,false);
  }
  jewel(p,-1.97,m.h*.89,z+.42,0x65dac7);
}

export function silverSkirt(p:Part,m:Torso){
  const z=m.d/2+.69;
  for(const s of sides){
    for(let j=0;j<3;j++){
      p.box(s*(2.57-j*.75),m.h*(.83-j*.08),z,1.27,.82,.47,silver,false);
      p.box(s*(2.57-j*.75),m.h*(.86-j*.08),z+.24,1.29,.31,.19,0xffffff,false);
      const x=s*(2.39+j*.39),y=m.h*(.17-.146*j);
      p.box(x,y,z,2.21,m.h*.17,.65,0x8495b5);
      p.box(x,y+.17,z+.25,1.87,m.h*.133,.39,0xe8f1ff);
      p.box(x,y-.42,z+.48,1.75,.28,.18,gold,false);
    }
  }
  p.box(0,0,z-.26,2.57,m.h*.58,.63,0x665d98);
  p.box(0,-m.h*.32,z-.26,1.62,.92,.61,0x9084c3);
  p.box(0,-m.h*.39,z-.26,.84,.49,.61,gold);
  jewel(p,0,m.h*.77,z+.23,0x9277db);
  jewel(p,0,m.h*.29,z+.11,0x625693);
}

import type { VoxelBuilder } from "../engine/voxel-builder.ts";

const walnut = 0x573124, oak = 0xa45f32, honey = 0xd8924c, brass = 0xeab34e;
const pine = 0x205650, cream = 0xffedbc, shade = 0x38232a;

// Coordinates relative to the shop face. Keep the steps and doorway clear.
export function marketFront(v: VoxelBuilder, door: number, front: number, start: number, width: number) {
  const b = (x:number,y:number,z:number,w:number,h:number,d:number,c:number) =>
    v.box(x,y,front+z,w,h,d,c);
  b(door,1.14,.12,.91,1.55,.03,pine);
  for (const s of [-1,1]) {
    b(door+s*.52,1.15,.14,.075,1.65,.1,honey);
    b(door+s*.52,.48,.17,.16,.26,.16,walnut);
    b(door+s*.205,.75,.14,.36,.55,.04,0x133937);
    b(door+s*.205,.75,.17,.29,.48,.035,0x34736a);
    for (const y of [1.31,1.65]) {
      b(door+s*.19,y,.15,.34,.3,.045,0x93c5bb);
      b(door+s*.19,y+.11,.18,.34,.08,.025,0x608b8d);
      b(door+s*.19-.1,y-.04,.18,.055,.12,.025,cream);
    }
  }
  b(door,1.105,.16,.88,.065,.08,honey);
  b(door+.32,1.08,.21,.08,.19,.05,walnut);
  b(door+.31,1.1,.25,.135,.08,.065,brass);
  // Framed seed packet on the blank wall.
  const u = door-1.13;
  b(u,1.24,.08,.76,.98,.15,walnut);
  b(u,1.24,.165,.66,.88,.04,honey);
  b(u,1.24,.19,.58,.80,.025,cream);
  b(u,1.53,.21,.58,.14,.025,0xb44734);
  for (let i=0;i<3;i++) b(u,1.27-i*.087,.21,.24-.07*i,.09,.03,0xe96b23);
  for (const s of [-1,1]) b(u+s*.065,1.38,.21,.09,.13,.03,0x518339);
  b(u,.95,.21,.34,.035,.03,oak);

  const count = Math.max(1,Math.round(width/.85)), span = width/count;
  // Keep the glowing panes visible between the reflections and sill.
  b(start+width/2,1.01,.18,width,.09,.21,walnut);
  b(start+width/2,1.07,.22,width,.04,.17,honey);
  for(let i=0;i<4;i++){
    const x=start+(i+.5)*(width+.1)/4;
    b(x,1.14,.19,(width+.1)/4-.11,.095,.045,pine);
    for(let j=0;j<3;j++){
      b(x-.19+j*.065,1.26+j*.065,.19,.07,.065,.035,0xb4dcd3);
    }
    b(x+.10,1.39,.19,.07,.065,.035,0x91c1bf);
  }
  b(start+width/2,.29,.43,width,.54,.49,walnut);
  b(start+width/2,.56,.43,width+.08,.08,.61,honey);
  const crops = [[0xc63227,0xff7350],[0xe58221,0xffc74d],[0x528839,0xa0ca50],[0x922d51,0xdf5680]];
  for(let i=0;i<count;i++){
    const x=start+(i+.5)*span;
    for(let j=0;j<3;j++) b(x,.15+j*.14,.68,span-.025,.123,.07,j===1?oak:0xb27340);
    for(const s of [-1,1]){
      b(x+s*(span/2-.055),.3,.72,.078,.47,.07,honey);
      b(x+s*(span/2-.043),.71,.44,.058,.23,.55,oak);
    }
    b(x,.66,.7,span-.025,.125,.06,oak);
    b(x,.74,.7,span-.02,.05,.07,honey);
    const [skin,light]=crops[i%crops.length]!;
    for(const row of [-1,1]) for(const col of [-1,0,1]){
      const a=x+col*span*.294, z=.44+row*.123, y=.72+(row<0?.056:0);
      b(a,y,z,.208,.195,.202,skin!);
      b(a,y+.109,z,.158,.056,.145,light!);
      b(a-.03,y+.15,z,.088,.055,.065,0x497332);
    }
    b(x,.582,.761,.28,.14,.035,walnut);
    b(x,.588,.784,.236,.105,.02,cream);
    b(x,.59,.8,.116,.03,.016,oak);
  }
}

export function pantry(v: VoxelBuilder, x:number, z:number, w:number, levels:number[]) {
  const bays=Math.max(1,Math.round((w-.32)/1.32)), span=(w-.32)/bays;
  const colors=[0xa83439,0xe08c27,0x507958,0x465e7e,0x963f5b];
  for(let bay=0;bay<bays;bay++){
    const left=x+.16+bay*span, mid=left+span/2;
    if(bay) v.box(left,1.06,z-.21,.066,1.98,.48,oak);
    for(let row=0;row<4;row++){
      const y=levels[row]!+.08, color=colors[(bay+row*2)%colors.length]!;
      v.box(mid,y+.19,z-.39,span-.04,.38,.025,0x40271e);
      v.box(mid,y+.352,z-.365,span-.04,.055,.03,0x301d1a);
      v.box(mid,y-.052,z+.027,span-.012,.066,.05,honey);
      v.box(mid,y-.05,z+.065,.22,.09,.03,cream);
      if (row === 0) {
        v.box(mid,y+.145,z-.17,span-.11,.29,.36,walnut);
        for(const h of [.07,.21]) v.box(mid,y+h,z+.024,span-.12,.115,.045,oak);
        for(const s of [-1,1]) v.box(mid+s*(span/2-.12),y+.15,z+.05,.075,.30,.045,honey);
        v.box(mid,y+.21,z+.055,.23,.055,.022,shade);
        continue;
      }
      // Featured boxes and printed labels are placed together by the shop interior.
      if (bays === 5 && ((row === 2 && bay % 2 === 0) || (row === 1 && bay === 1))) continue;
      if (row === 3 && bay % 2 === 0) {
        for (const s of [-1,1]) {
          const u=mid+s*span*.21;
          v.box(u,y+.134,z-.14,.38,.268,.28,cream);
          v.box(u,y+.042,z+.002,.38,.072,.008,0xeac994);
          v.box(u-.142,y+.164,z+.004,.035,.19,.01,0xfff6d2);
          v.box(u,y+.251,z+.003,.38,.031,.009,0xe6be86);
          v.box(u,y+.29,z-.14,.27,.05,.18,honey);
          v.box(u,y+.34,z-.14,.32,.056,.15,cream);
          v.box(u,y+.14,z+.012,.19,.11,.03,bay===0?pine:oak);
        }
        continue;
      }
      const bottles=bay===3 || row===3;
      const n=Math.max(1,Math.floor(span/(bottles?.23:.31)));
      for(let j=0;j<n;j++){
        if (n>3 && (bay+row)%2 && j===n-2) continue;
        const a=left+(j+.5)*span/n;
        if(bottles){
          v.box(a,y+.115,z-.095,.158,.23,.16,color);
          v.box(a,y+.213,z-.095,.131,.066,.137,color);
          v.box(a-.052,y+.19,z-.012,.021,.055,.012,0xffdc99);
          v.box(a,y+.024,z-.012,.15,.023,.01,0x59392c);
          v.box(a,y+.267,z-.095,.08,.087,.08,color);
          v.box(a,y+.324,z-.095,.092,.036,.092,brass);
          v.box(a,y+.34,z-.095,.094,.012,.094,0xffda83);
          v.box(a,y+.13,z-.01,.12,.095,.02,cream);
        }else{
          v.box(a,y+.11,z-.12,.243,.22,.228,color);
          v.box(a,y+.194,z-.003,.24,.023,.012,0x86472d);
          v.box(a-.098,y+.132,z-.002,.018,.102,.01,0xffd7a0);
          v.box(a,y+.23,z-.12,.262,.053,.24,row%2?cream:brass);
          v.box(a,y+.255,z-.12,.235,.016,.212,row%2?0xfff7d5:0xffcf71);
          v.box(a,y+.115,z,.188,.11,.02,cream);
          v.box(a,y+.115,z+.016,.066,.063,.02,color);
        }
      }
    }
  }
}

export function grocerCounter(v:VoxelBuilder,x:number,z:number){
  // Brass till, enamel keys and display trays for the native item meshes.
  v.box(x+.4,1.01,z,.63,.1,.59,walnut);
  v.box(x+.4,1.16,z-.11,.5,.24,.32,pine);
  v.box(x+.4,1.3,z-.11,.53,.05,.34,brass);
  v.box(x+.4,1.38,z-.11,.35,.12,.12,shade);
  v.box(x+.4,1.38,z-.045,.27,.072,.02,cream);
  for(let i=0;i<5;i++) v.box(x+.22+i*.09,1.085,z+.15,.06,.05,.08,brass);
  for(const dx of [1.2,2.5]){
    v.box(x+dx,.98,z-.05,.84,.04,.59,walnut);
    v.box(x+dx,1.008,z-.05,.76,.018,.5,cream);
  }
  for(let i=0;i<3;i++){
    const a=x+3.31+i*.38;
    v.box(a,1.15,z,.345,.38,.14,cream);
    v.box(a+.147,1.172,z+.07,.039,.219,.005,0xeac58c);
    v.box(a,1.254,z+.071,.343,.035,.004,0xe8c690);
    v.box(a,1.316,z+.075,.345,.07,.022,[pine,0xbb4530,honey][i]!);
  }
  v.box(x+3.69,1.012,z,1.19,.104,.31,oak);
}

import {VoxelBuilder} from "../../engine/voxel-builder.ts";

export function copperGallery(span:number,seam:number,counts:number[],deposits?:number[][]){
  const v=new VoxelBuilder();
  const box=v.box.bind(v);
  for(let x=0;x<span+14;x++){
    const narrow=x>=14&&x<span;
    const edge=narrow?3:0;
    for(let z=edge;z<10-edge;z++){
      const n=(x*29+z*11+x*z)%7;
      box(x+.5,-.32,z+.5,1,.64,1,[0x584552,0x69525a,0x514357,0x524555][n%4]!);
      if(!n)box(x+.3,.018,z+.24,.3,.036,.21,0x897077);
    }
    for(let j=0;j<4;j++){
      const shade=[0x352f43,0x49394d,0x604957,0x76606a][(x*7+j*3)%4]!;
      box(x+.5,.35+j*.7,edge+.2,1,.7,1+(x+j)%3*.23,shade);
      if(!j)box(x+.5,.12,9.8-edge,1,.42,.5,shade);
    }
    box(x+.5,.04,5,.32,.08,1.68,0x966043);
    for(const z of [4.46,5.54])box(x+.5,.11,z,1,.12,.12,0xb5a3a1);
    if(x%4===1){
      const z=edge+1;
      box(x,.98,z,.36,2.35,.45,0x8d5033);
      box(x,2.23,z,1.75,.28,.6,0xa46a40);
      box(x,1.7,z+.36,.36,.55,.3,0xffcb64);
      box(x,1.71,z+.51,.22,.36,.08,0xfff6bf);
    }
  }
  for(const [i,n] of counts.entries()){
    if(n<0)continue;
    const base=i*span;
    for(let k=0;k<4;k++){
      const x=base+seam+k*1.35;
      box(x,.17,2.36,1.34,.34,1.12,0x453643);
      const remaining=deposits?.[i]?.[k]??Math.max(0,Math.ceil((n-k)/4));
      if(remaining)for(let j=0;j<3;j++){
        const h=.23+Math.min(1,remaining/3)*(j===1?1.48:.84);
        box(x+(j-1)*.36,h/2+.31,2.32+j%2*.26,.39,h,.55,j===1?0xfaa14f:0xc56336);
        box(x+(j-1)*.36,h+.32,2.32+j%2*.26,.39,.09,.55,0xffdf88);
      }
    }
    for(const x of [2,11]){
      box(base+x,.39,7.6,1.36,.78,1,0x874528);
      for(const dx of [-.54,.54])box(base+x+dx,.42,7.6,.13,.85,1.06,0xc38955);
    }
  }
  return v.toMesh({castShadow:true,receiveShadow:true});
}

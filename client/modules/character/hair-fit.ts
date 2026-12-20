import {slotHas, type Appearance} from "./skeleton.ts";
import type {OutlinedVoxelPart} from "./voxel-human.ts";

export type HairWriter = Pick<OutlinedVoxelPart,"box">;

/** Fit at construction, before outlining. The face, hat and saved pattern stay untouched.
 * Coordinates use head space; atelier patterns are scaled to the face after painting. */
export function fittedHair(part:OutlinedVoxelPart, app:Appearance, width:number, height:number):HairWriter {
  const o=app.outfit;
  const hat=slotHas(o.headwear,"straw_hat")||slotHas(o.headwear,"beret");
  const lace=slotHas(o.headwear,"maid_cap");
  const bag=slotHas(o.backAcc,"backpack");
  const wings=slotHas(o.backAcc,"wings");
  if(!hat&&!lace&&!bag&&!wings)return part;
  const unit=app.stretch.shoulder/app.stretch.headSize;
  const gap=bag?3.18*unit:0;
  // Keep the outer locks at the shoulders; leave a channel down the middle for the bag.
  const edge=Math.max(width*.59,gap+1.65);
  const brim=height+1;
  return {
    box(x,y,z,w,h,d,color,outline=true){
      // Only suppress tufts under the narrow headband, not the entire fringe.
      const covered=hat || (lace && Math.abs(z-.85)<d/2+.8);
      const low=y-h/2, high=covered?Math.min(y+h/2,brim):y+h/2;
      if(high<=low)return part;
      const emit=(left:number,right:number,bottom:number,top:number)=>{
        if(right-left>.025 && top-bottom>.025)
          part.box((left+right)/2,(top+bottom)/2,z,right-left,top-bottom,d,color,outline);
      };
      const left=x-w/2,right=x+w/2;
      if(z>=-1 || low>=0 || (!gap&&!wings)){
        emit(left,right,low,high);
        return part;
      }
      emit(left,right,0,high);
      // Sweep from the nape in steps instead of cutting a rectangular hole.
      const strip=(bottom:number,top:number,t:number)=>{
        bottom=Math.max(bottom,low);
        top=Math.min(top,high);
        if(bottom>=top)return;
        const inner=gap*t;
        const outer=wings&&!bag ? Math.max(inner+1.3,edge*(1-.48*t)) : edge;
        const scale=(outer-inner)/edge;
        if(left<0)emit(left*scale-inner,Math.min(right,0)*scale-inner,bottom,top);
        if(right>0)emit(Math.max(left,0)*scale+inner,right*scale+inner,bottom,top);
      };
      strip(-.82,0,.27);
      strip(-1.64,-.82,.64);
      strip(low,-1.64,1);
      return part;
    },
  };
}

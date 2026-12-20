import { pick, seededRand, VoxelBuilder } from "../../engine/voxel-builder.ts";
import { getSeasonPalette } from "../../engine/palette.ts";
import { appendTuft } from "../props/understory.ts";

/** Only decorate exposed shoulders. Keep intersections and the walking line clear. */
export function appendVerge(vb:VoxelBuilder,x:number,z:number,season:string,
                            surface:"path"|"paving"|"sand",edge:(x:number,z:number)=>boolean){
  const pal=getSeasonPalette(season);
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    if(!edge(x+dx,z+dz))continue;
    const rand=seededRand(x*73856093 ^ z*19349663 ^ dx*4231 ^ dz*3167);
    const px=x+.5+dx*.5,pz=z+.5+dz*.5;
    if(surface==="paving"){
      vb.box(px+dx*.045,.056,pz+dz*.045,dx?.14:.965,.105,dx?.965:.14,pick([0xaba997,0xbcb7a6,0xb2ac9b],rand()));
      continue;
    }
    for(let j=-1;j<=1;j++){
      const shift=(rand()-.42)*.23;
      const cx=px+dx*shift+dz*j*.32,cz=pz+dz*shift+dx*j*.32;
      const w=.13+rand()*.13;
      const color=shift>0?pick(pal.dirt,rand()):surface==="sand"?0xe2cb94:pick(pal.grass,rand());
      vb.box(cx,.026+rand()*.009,cz,dx?w:.32,.036,dx?.32:w,color,{skipBottom:true});
      if(surface==="path" && rand()<.12)appendTuft(vb,cx+dx*.09,cz+dz*.09,pick(pal.grassAccent,rand()),season);
    }
  }
}

import { VoxelBuilder, pick, seededRand } from "../../engine/voxel-builder.ts";
import { getSeasonPalette } from "../../engine/palette.ts";

/** Split stone face, stepped shoulders and a detached chip. Origin is the base centre. */
export function appendRock(vb:VoxelBuilder,x:number,z:number,s:number,season:string,seed:number) {
  const rand=seededRand(seed), side=rand()<.5?-1:1, h=s*(.84+rand()*.3);
  function slab(u:number,y:number,v:number,w:number,b:number,d:number,c:number) {
    vb.box(x+side*u*s,(y+b/2)*h,z+v*s,w*s,b*h,d*s,c,{skipBottom:true});
  }
  slab(0,0,0,.95,.47,.79,0x666575);
  slab(-.21,.38,-.08,.55,.43,.64,0x92929d);
  slab(-.25,.79,-.12,.48,.09,.54,season==="winter"?0xe3edf5:0xadacaf);
  slab(.32,0,-.1,.45,.62,.54,0x7d7e8e);
  slab(-.48,0,.19,.38,.34,.57,0x81808a);
  slab(.12,0,.33,.54,.27,.38,0x999499);
  slab(-.19,.20,.29,.28,.38,.24,0x858691);
  slab(-.41,0,.58,.23,.14,.18,0xa19f9e);
}

export function appendTuft(vb:VoxelBuilder,x:number,z:number,color:number,season:string) {
  const rand=seededRand(Math.floor(x*7919)^Math.floor(z*17389));
  const h=.12+rand()*.13;
  vb.box(x,.02+h/2,z,.085,h,.11,color,{skipBottom:true});
  vb.box(x-.08,.02+h*.31,z+.04,.10,h*.62,.09,color,{shade:.76,skipBottom:true});
  if(season==="winter")return;
  vb.box(x+.08,.02+h*.38,z-.03,.08,h*.76,.09,color,{shade:1.2,skipBottom:true});
  if(rand()<.16)vb.box(x,h+.045,z,.14,.085,.14,
    season==="autumn"?0xf1a23f:pick([0xffdc66,0xffede2,0xffaab0],rand()));
}

export function appendBerryBush(vb:VoxelBuilder,x:number,z:number,season:string,berry:number){
  const pal=getSeasonPalette(season);
  vb.box(x,.31,z,1,.61,.83,pal.foliageDark[0]!);
  for(const side of [-1,1]){
    const u=x+side*.37, y=.53+side*.07;
    vb.box(u,y,z,.58,.55,.73,pal.foliageDark[1]!);
    vb.box(u,y+.24,z+.06,.47,.24,.62,pal.foliageLight[0]!);
    vb.box(u,y+.12,z+.38,.16,.17,.16,berry);
    vb.box(u+.12,y+.22,z+.37,.12,.13,.14,berry);
  }
  vb.box(x-.07,.79,z-.11,.55,.5,.65,pal.foliageLight[1]!);
  vb.box(x-.16,1.02,z,.17,.14,.16,berry);
}

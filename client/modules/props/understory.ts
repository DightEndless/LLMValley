import { VoxelBuilder, pick, seededRand } from "../../engine/voxel-builder.ts";
import { getSeasonPalette } from "../../engine/palette.ts";
import type * as THREE from "../../vendor/three.module.min.js";

const meadowDetails = new WeakMap<VoxelBuilder,VoxelBuilder>();

export function addMeadowDetails(group:THREE.Group, terrain:VoxelBuilder){
  const details=meadowDetails.get(terrain);
  if(!details)return;
  meadowDetails.delete(terrain);
  const mesh=details.toMesh({castShadow:false,receiveShadow:true,roughness:.94});
  const mat=mesh.material as THREE.MeshStandardMaterial;
  mat.transparent=true;
  mat.depthWrite=false;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader="varying float meadowFade;\n"+shader.vertexShader.replace("#include <project_vertex>",`
      #include <project_vertex>
      // Normalized projected tile height, valid for both camera types.
      meadowFade = smoothstep(.027, .11, projectionMatrix[1][1] * .5 / max(.001,gl_Position.w));
    `);
    shader.fragmentShader="varying float meadowFade;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      diffuseColor.a *= meadowFade;
      #include <opaque_fragment>
    `);
  };
  group.add(mesh);
}

// Sample the same meadow across tile boundaries. Keep tilled overlays above the flecks.
export function grassTile(terrain:VoxelBuilder,x:number,z:number,season:string,kind:"lawn"|"plot"|"moss"="lawn"){
  const pal=getSeasonPalette(season), snow=season==="winter";
  const rand=seededRand(Math.imul(x,73856093)^Math.imul(z,19349663)^137);
  const moss=kind==="moss";
  const base=moss ? (snow?0x9fb8ad:season==="autumn"?0x72864a:0x50844b) : pal.grass[0]!;
  const wave=Math.sin(.47*x+.28*z+Math.sin(.61*z))+.68*Math.cos(.73*z-.25*x)+.43*Math.sin(1.17*x-.85*z);
  const shade=(kind==="plot"?1.04:.95)+(snow ? .047 : .092)*wave+.045*(rand()-.5);
  terrain.block(x,-.06,z,1,.08,1,base,{topOnly:true,shade});
  let vb=meadowDetails.get(terrain);
  if(!vb){
    vb=new VoxelBuilder();
    meadowDetails.set(terrain,vb);
  }
  const density=Math.cos(.89*x-.34*z+Math.sin(.77*z))+Math.sin(.55*z+.19*x+Math.sin(.68*x));
  const count=2+Math.floor(rand()*3+density*.75);
  for(let i=0;i<count;i++){
    const u=x+.17+rand()*.66,v=z+.12+rand()*.76;
    const tint=shade*(rand()<.48 ? .74 : 1.23);
    const size=.07+rand()*.095;
    vb.box(u,.023,v,size*2,.005,size,base,{topOnly:true,shade:tint});
    vb.box(u+size*.65,.024,v+size*.75,size*1.5,.005,size*.56,base,{topOnly:true,shade:tint});
    if(!snow && rand()<.33+density*.16){
      const h=kind==="plot" ? .012 : .055+rand()*.11;
      for(let j=-1;j<=1;j++){
        const height=h*(j===0?1.38:.68+rand()*.36);
        vb.box(u+j*.061,.02+height/2,v+j*.032,.062,height,.052,base,
          {skipBottom:true,shade:shade*(j===0?1.44:.89)});
      }
    }
  }
  if(kind==="lawn" && rand()<.22+.13*density){
    const u=x+.25+rand()*.5,v=z+.25+rand()*.5;
    appendTuft(terrain,u,v,pick(pal.grassAccent,rand()),season);
    if(!snow && density>.6){
      appendTuft(vb,u-.17,v+.17,pal.grassAccent[1]!,season);
      appendTuft(vb,u+.19,v+.13,pal.grassAccent[0]!,season);
    }
  }
}

/** Split stone face, stepped shoulders and a detached chip. Origin is the base centre. */
export function appendRock(vb:VoxelBuilder,x:number,z:number,s:number,season:string,seed:number) {
  const rand=seededRand(seed), side=rand()<.5?-1:1, h=s*(.84+rand()*.3);
  function slab(u:number,y:number,v:number,w:number,b:number,d:number,c:number) {
    vb.box(x+side*u*s,(y+b/2)*h,z+v*s,w*s,b*h,d*s,c,{skipBottom:true});
  }
  // Raised quartz seams and fractured toes, also visible from the reverse side.
  for (const sign of [-1,1]) {
    for(let n=0;n<4;n++){
      slab(-.41+n*.125,.56+n*.038,-.08+sign*.32,.13,.035,.032,n===2?0xbab2a0:0xaea79c);
      slab(-.34+n*.21,0,sign*(.42+.06*rand()),.14+rand()*.11,.08+rand()*.13,.14,n%2?0x75747b:0x98948e);
    }
    slab(.31,.34,-.1+sign*.27,.38,.036,.04,0x989699);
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

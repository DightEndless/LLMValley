import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, pick, seededRand } from "../../engine/voxel-builder.ts";
import { getSeasonPalette } from "../../engine/palette.ts";
import { appendRock, appendTuft } from "../props/understory.ts";

type WaterKind = "town" | "lake" | "forest" | "beach" | "pond" | "mountain";
type Cell = [number,number];
const directions:Cell[]=[[0,-1],[1,0],[0,1],[-1,0]];

// Half-cell lattice. Seed only actual land edges, then propagate shore distance
// across the shared vertices. Piers and bridges never introduce a new coastline.
export function waterGeometry(cells:Cell[], level:number, openSea:boolean,
                              edge:(x:number,z:number,dx:number,dz:number)=>void) {
  const wet=new Set<string>();
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [x,z] of cells){
    wet.add(x+","+z);
    left=Math.min(left,x);top=Math.min(top,z);
    right=Math.max(right,x+1);bottom=Math.max(bottom,z+1);
  }
  const stride=2*(right-left)+1, rows=2*(bottom-top)+1;
  const dist=new Float32Array(stride*rows).fill(40);
  const positions=new Float32Array(dist.length*3);
  const indices:number[]=[];
  for(const [x,z] of cells){
    const k=2*((z-top)*stride+x-left);
    for(const [dx,dz] of directions){
      if(wet.has((x+dx)+","+(z+dz)))continue;
      if(openSea && (x+dx<left || x+dx>=right || z+dz>=bottom))continue;
      const mid=k+1+dx+(1+dz)*stride, step=dx===0?1:stride;
      dist[mid-step]=dist[mid]=dist[mid+step]=0;
      edge(x,z,dx,dz);
    }
    for(const offset of [0,1,stride,stride+1]){
      const i=k+offset;
      indices.push(i,i+stride,i+1,i+1,i+stride,i+stride+1);
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<stride;i++){
    const k=j*stride+i;
    positions[3*k]=left+i*.5; positions[3*k+1]=level; positions[3*k+2]=top+j*.5;
    if(i)dist[k]=Math.min(dist[k],dist[k-1]+.5);
    if(j)dist[k]=Math.min(dist[k],dist[k-stride]+.5,
      (i?dist[k-stride-1]:40)+.7071,(i+1<stride?dist[k-stride+1]:40)+.7071);
  }
  for(let j=rows-1;j>=0;j--)for(let i=stride-1;i>=0;i--){
    const k=j*stride+i;
    if(i+1<stride)dist[k]=Math.min(dist[k],dist[k+1]+.5);
    if(j+1<rows)dist[k]=Math.min(dist[k],dist[k+stride]+.5,
      (i?dist[k+stride-1]:40)+.7071,(i+1<stride?dist[k+stride+1]:40)+.7071);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.BufferAttribute(positions,3));
  geo.setAttribute("shore",new THREE.BufferAttribute(dist,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Keep the game's Lambert lighting, fog, shadows and tone mapping. Sample a
// world-space pixel grid, not screen pixels, so highlights stay put when panning.
const surface=`
uniform float seconds;
uniform float surf;
uniform float stream;
uniform float reach;
uniform vec2 currentDir;
uniform vec3 shallows;
uniform vec3 lagoon;
uniform vec3 channel;
varying vec3 vWater;
float hashWater(vec2 p){
  vec3 h=fract(p.xyx * vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
float swell(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hashWater(i),hashWater(i+vec2(1,0)),f.x),
             mix(hashWater(i+vec2(0,1)),hashWater(i+1.),f.x),f.y);
}
vec3 waterColor(){
  vec2 p=floor(vWater.xy*20.)*.05;
  float t=seconds;
  vec2 field=p;
  if(dot(currentDir,currentDir)>.5){
    field=vec2(dot(p,currentDir),dot(p,currentDir.yx));
    p-=currentDir*t*1.06;
  }
  vec2 flow=vec2(.12*t,stream*.43*t-.06*t);
  float haze=swell(p*.34-flow*.3);
  float chop=swell(p*vec2(1.7,4.3)-flow*2.);
  float crossWave=swell(p*vec2(2.7,6.1)+vec2(t*.34,-t*.66));
  float d=max(0.,vWater.z+.24*(chop-.5)+.36*(haze-.5));
  float deep=clamp(d/reach+(.12*haze-.06),0.,1.);
  vec3 col=mix(shallows,lagoon,smoothstep(.0,.38,deep));
  col=mix(col,channel,smoothstep(.18,1.,deep));
  col*=.63+.42*haze+.28*chop;
  // Moving, broken ribbons of light below the shallow surface.
  float lines=abs(chop+crossWave-1.);
  col+=vec3(.09,.28,.23)*(1.-smoothstep(.01,.095,lines))*(1.-deep)*(.25+.75*haze);
  float shimmer=smoothstep(.73,.90,chop*.57+crossWave*.43);
  col+=vec3(.62,.81,.94)*shimmer*(.28+surf*.32);
  vec2 cell=floor(p*vec2(4.,10.));
  float star=hashWater(cell);
  col+=vec3(1.5,1.7,1.9)*step(.982,star)*pow(max(0.,sin(t*2.2+star*890.)),6.);
  float lip=1.-smoothstep(.07,.27,d);
  float wave=fract(d*.43+t*.23+.22*haze+.08*chop);
  float foam=(1.-smoothstep(.013,.085,abs(wave-.52)))*(1.-smoothstep(.5,4.8,d))*surf;
  col=mix(col,vec3(1.2,1.48,1.53),clamp((lip*(.15+.7*surf)+foam)*(.14+chop+crossWave*.5),0.,1.));
  col*=mix(1.,.63,(1.-surf)*(1.-smoothstep(.0,.62,d)));
  if(dot(currentDir,currentDir)>.5){
    float lane=field.y+.055*sin(field.x*3.-t*3.);
    float run=field.x-t*1.48;
    float streak=swell(vec2(run*1.6,lane*10.));
    float glint=swell(vec2(run*3.4-t*.36,lane*17.));
    col=mix(col,lagoon,.32)*(.68+.64*streak);
    col+=vec3(.64,.92,1.)*smoothstep(.59,.83,streak*.64+glint*.36);
  }
  return col;
}`;

export function buildWater(cells:Cell[],kind:WaterKind,season:string,bank:VoxelBuilder){
  const sea=kind==="beach", pond=kind==="pond", stream=kind==="forest"||kind==="town";
  const winter=season==="winter", pal=getSeasonPalette(season);
  const level=pond?-.14:-.095;
  const geo=waterGeometry(cells,level,sea,(x,z,dx,dz)=>{
    const rand=seededRand(x*73856093 ^ z*19349663 ^ dx*367 ^ dz*673);
    const px=x+.5+dx*.5, pz=z+.5+dz*.5;
    function ledge(along:number,inset:number,length:number,width:number,y:number,h:number,color:number){
      bank.box(px+dz*along-dx*inset,y,pz+dx*along-dz*inset,
        dx?width:length,h,dx?length:width,color,{skipBottom:true});
    }
    const canal=kind==="town";
    ledge(0,.02,1,.1,-.13,.29,sea?0xdab678:canal?0x847c70:0x845d40);
    if(kind==="forest"||kind==="lake"){
      const creek=kind==="forest";
      for(let j=0;j<4;j++){
        const w=.12+rand()*(creek ? .36:.21),u=(j-1.5)*.25;
        ledge(u,w*.52,.23,w,-.099,.082,pick(creek?[0x827c66,0x958973,0x736f62]:[0xbd9f71,0xa2946f,0x827958],rand()));
        if(rand()<.45) ledge(u,w*.64,.09,.11,-.033,.083,pick([0xb7b298,0x747568,0x958f79],rand()));
        if(rand()<.12) ledge(u,.027,.16,.082,.023,.085,winter?0xd3ded8:0x607745);
      }
    }
    if(canal){
      for(const u of [-.25,.25]){
        const w=.23+rand()*.09;
        ledge(u,w*.4,.49,w,.018,.15,pick([0x99948c,0xaba292,0xb3ae9c],rand()));
        ledge(u,w*.4,.48,w+.018,.11,.055,winter?0xe3ebed:0xd0c5ad);
        if(rand()<.32) ledge(u,w+.06,.35,.23,-.048,.16,0x717c75);
      }
      if(rand()<.36) {
        for(const a of [-.14,0,.14]){
          const h=.19+rand()*.27;
          ledge(a,.37,.073,.07,h/2-.085,h,winter?0xbcaa83:0x75904e);
          if(a===0)ledge(a,.37,.086,.09,h-.05,.14,0x92643d);
        }
      }
      return;
    }
    if(sea && rand()<.63) {
      // 潮线碎贝和被浸湿的砾石。
      for(let i=0;i<4;i++){
        const a=rand()*.86-.43;
        ledge(a,-.13-rand()*.39,.06+rand()*.11,.068,.046,.05,
          pick([0xffedc9,0xcea177,0xb4a48c,0xe7b994],rand()));
      }
      ledge(.12,.36,.28,.17,-.074,.093,0xb9a689);
    }
    for(let j=0;j<3;j++){
      const u=(j-1)/3, width=.09+rand()*(sea ? .23 : .31);
      const cap=sea?pick([0xe2c085,0xe9cd96,0xf2d79f],rand()):pick(pal.grass,rand());
      ledge(u,width*.45,.334,width,level*.46,.16+rand()*.04,cap);
      if(!sea && rand()<.44){
        ledge(u,width+.035,.19+rand()*.17,.18+rand()*.13,level+.008,.10+rand()*.13,
          pick(winter?[0xc9d8df,0xe6eced]:[0xbaa78c,0x8a8b81,0x9b947f,0xc6b89b],rand()));
      }
      if(!sea&&rand()<.22)
        appendTuft(bank,px+dz*u+dx*.04,pz+dx*u+dz*.04,pick(pal.grassAccent,rand()),season);
    }
  });
  return waterSurface(geo,kind,season);
}

export function waterSurface(geo:THREE.BufferGeometry,kind:WaterKind,season:string,currentDir=new THREE.Vector2()){
  const sea=kind==="beach", pond=kind==="pond", stream=kind==="forest"||kind==="town";
  const winter=season==="winter";
  const time={value:0};
  const colors=sea?[0x7aeed9,0x1fd2ea,0x1c83d3]:stream?[0x77c99f,0x31aab0,0x1c7997]:
    pond?[0x85e2b1,0x38b7a8,0x20758a]:[0x69dfb3,0x21bbc9,0x1c79ae];
  const tint=(hex:number)=>new THREE.Color(hex).lerp(new THREE.Color(0xafddf1),winter ? .37 : 0);
  const mat=new THREE.MeshLambertMaterial();
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{seconds:time,currentDir:{value:currentDir},surf:{value:sea?1:0},stream:{value:stream?1:0},
      reach:{value:sea?12:pond?3:stream?1.95:7},
      shallows:{value:tint(colors[0])},lagoon:{value:tint(colors[1])},channel:{value:tint(colors[2])}});
    shader.vertexShader="attribute float shore; varying vec3 vWater; uniform float seconds; uniform float surf;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
      vWater=vec3(position.xz,shore);
      transformed.y+=smoothstep(.1,1.5,shore)*(.012+.026*surf)*
        (sin(position.z*2.6+seconds*1.7)+.44*sin(position.x*2.3-seconds*1.4));`);
    shader.fragmentShader=surface+"\n"+shader.fragmentShader.replace("#include <color_fragment>","diffuseColor.rgb=waterColor();");
  };
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name="water:"+kind;
  mesh.receiveShadow=true;
  return {mesh,update(t:number){time.value=t*(winter&&!sea ? .34 : 1)}};
}

/** Faceted ribbons and spray share one mesh. Positive phase moves down the cliff. */
export function buildCascade(x:number,z:number,base:number,top:number){
  const vb=new VoxelBuilder(), rand=seededRand(601);
  for(let i=0;i<14;i++){
    const u=x+i*.20;
    vb.block(u,base,z-.68,.20,top-base,.65+rand()*.21,pick([0x49b4d5,0x61d4e8,0x89dfed],rand()));
    vb.block(u-.07,base-.05,z+.07,.31,.17+rand()*.2,.33+rand()*.23,0xc7f5fa);
    vb.block(u,base-.035,z+.52,.18,.09+rand()*.12,.14+rand()*.23,0xdffaff);
  }
  const time={value:0};
  const mat=new THREE.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.seconds=time;
    shader.vertexShader="varying vec2 fall;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\n fall=position.xy;");
    shader.fragmentShader="uniform float seconds; varying vec2 fall;\n"+shader.fragmentShader.replace(
      "#include <color_fragment>",`#include <color_fragment>
      float stripe=floor(fall.x*11.);
      float rain=fract(floor(fall.y*12.)*.046+seconds*1.8+sin(stripe*51.));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,1.32,1.4),smoothstep(.64,1.,rain)*.73);`);
  };
  const mesh=new THREE.Mesh(vb.toGeometry(),mat);
  mesh.receiveShadow=true;
  return {mesh,update(t:number){time.value=t}};
}

/** Local plunge pool: keep the stone lip inside the existing cliff footprint. */
export function addFalls(group:THREE.Group,x:number,z:number,base:number,top:number,season:string){
  const falls=buildCascade(x,z,base,top);
  const bank=new VoxelBuilder();
  const pool=buildWater(Array.from({length:8},(_,i)=>[i%4,Math.floor(i/4)]),"pond",season,bank);
  for(const u of [.12,3.86]){
    appendRock(bank,u,.37,.87,season,Math.floor(u*120));
    appendRock(bank,u,1.27,.53,season,Math.floor(u*97));
  }
  for(let i=0;i<8;i++)appendRock(bank,.27+i*.49,1.97,.29+.11*Math.sin(i*2),season,i*233);
  const shelf=new VoxelBuilder();
  for(let i=0;i<9;i++){
    const size=.46+.20*Math.cos(i*1.7);
    appendRock(shelf,i*.49,2.18+.12*Math.sin(i*1.7),size,season,i*703);
  }
  const rubble=shelf.toMesh({castShadow:true,receiveShadow:true});
  rubble.position.set(x-.6,.015,z-.27);
  const basin=new THREE.Group();
  basin.position.set(x-.60,base+.14,z-.27);
  basin.add(pool.mesh,bank.toMesh({castShadow:true,receiveShadow:true}));
  group.add(falls.mesh,basin,rubble);
  return (t:number)=>{falls.update(t);pool.update(t)};
}

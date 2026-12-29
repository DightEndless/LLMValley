import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import type { AtmosphereSystem } from "../../engine/lighting.ts";
import type { TownBlueprint } from "./blocks.ts";

const iron=0x324452, gold=0xe4ae48, cream=0xffedc8, stone=0xede1c9, slate=0x385478;
const timber=0x764329, oak=0xb67142, teal=0x287c80;

// All dimensions are local to the actual entrance, lantern, fountain or pier.
function workshop(name:string, atmosphere?:AtmosphereSystem){
  const group=new THREE.Group(), v=new VoxelBuilder(), glow=new VoxelBuilder();
  group.name=name;
  function lantern(x:number,y:number,z:number){
    v.box(x,y-.24,z,.42,.10,.42,iron);
    glow.box(x,y,z,.32,.42,.32,0xffdb80);
    v.box(x,y+.24,z,.48,.10,.48,iron);
    v.box(x,y+.34,z,.29,.13,.29,gold);
    for(const s of [-1,1])v.box(x+s*.17,y,z+.15,.04,.4,.05,iron);
  }
  function flowers(x:number,z:number,y:number,w:number){
    v.box(x,y+.19,z,w,.38,.56,0xb99372);
    v.box(x,y+.37,z,w+.08,.11,.64,stone);
    for(let i=0;i<5;i++){
      const u=x+w*(i-2)*.19, h=y+.55+(i%2)*.08;
      v.box(u,h-.06,z,w*.24,.3,.48,i%2?0x4a8553:0x74a956);
      v.box(u,h+.12,z+(i%2?-.08:.08),.17,.15,.19,[0xe66066,0xffb949,0xffede8][i%3]);
    }
  }
  function bench(x:number,z:number,y:number,w:number){
    for(const s of [-1,1])v.box(x+s*w*.36,y+.23,z,.13,.46,.46,iron);
    for(let i=0;i<3;i++)v.box(x,y+.46,z-.21+i*.21,w,.12,.19,oak);
    for(let i=0;i<2;i++)v.box(x,y+.63+i*.19,z-.26,w,.17,.12,timber);
  }
  function finish(){
    group.add(v.toMesh({castShadow:true,receiveShadow:true,roughness:.82}));
    if(!glow.isEmpty){
      const mesh=glow.toMesh({castShadow:false,receiveShadow:false});
      const mat=mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(0xffaf38);
      atmosphere?.registerNightTarget({emissiveMaterial:mat,baseIntensity:1.8});
      group.add(mesh);
    }
    return group;
  }
  return {group,v,glow,lantern,flowers,bench,finish};
}

export function buildLighthouseRenovationMesh(atmosphere?:AtmosphereSystem,lampY=8.26,doorZ=1.51){
  const {group,v,glow,lantern,finish}=workshop("rebuild_lighthouse",atmosphere);
  for(let i=0;i<4;i++)v.box(0,.09+i*.16,doorZ+1.12-i*.29,3.18-i*.28,.18+i*.32,.32,stone);
  for(const s of [-1,1]){
    v.box(s*1.69,.34,doorZ+.69,.42,.68,1.33,0x939693);
    v.box(s*1.69,.72,doorZ+.69,.52,.14,1.42,stone);
    v.box(s*1.69,1.39,doorZ+1.10,.14,1.31,.14,iron);
    lantern(s*1.69,2.21,doorZ+1.10);
    for(const y of [.86,1.94])v.box(s*1.69,y,doorZ+1.1,.22,.085,.22,gold);
    for(let k=0;k<4;k++)v.box(s*1.69,.17+k*.134,doorZ+1.36,.39,.026,.03,stone);
    for(const t of [-1,1])v.box(s*.83,lampY,t*.83,.10,1.25,.10,gold);
  }
  for(const y of [lampY-.56,lampY+.55])v.box(0,y,0,1.80,.10,1.80,gold);
  glow.box(0,lampY,0,1.03,.91,1.03,0xffeaa6);
  const light=new THREE.PointLight(0xffd87d,0,18,1.5);
  light.position.set(0,lampY,0);
  atmosphere?.registerNightTarget({pointLight:light,baseIntensity:5});
  const geometry=new THREE.ConeGeometry(2.08,15,24,1,true);
  geometry.rotateZ(Math.PI/2);
  geometry.translate(7.5,0,0);
  const tint=[];
  for(let i=0;i<geometry.attributes.position.count;i++){
    tint.push(1,1,1,Math.max(0,1-geometry.attributes.position.getX(i)/15));
  }
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(tint,4));
  const beam=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    transparent:true,opacity:.24,color:0xffea97,vertexColors:true,depthWrite:false,side:THREE.DoubleSide
  }));
  beam.name="lantern-beam";
  beam.position.copy(light.position);
  group.add(beam,light);
  finish();
  return {group,beam};
}

export function buildLibraryRenovationMesh(atmosphere?:AtmosphereSystem){
  const {v,lantern,bench,flowers,finish}=workshop("rebuild_library",atmosphere);
  for(const s of [-1,1]){
    const x=s*1.53;
    v.box(x,1.42,1.50,.26,2.85,.28,stone);
    for(const y of [.20,2.67])v.box(x,y,1.50,.44,.29,.45,0x99a7b7);
    for(const y of [.42,.55,2.48])v.box(x,y,1.50,.34,.067,.36,gold);
    v.box(x,1.32,1.65,.07,1.42,.042,0x97a5b1);
    lantern(x,2.16,1.76);
    bench(s*2.39,2.03,.04,1.39);
    flowers(s*2.36,1.24,.04,1.22);
    for(let i=0;i<4;i++)v.box(s*(1.87+i*.23),2.75-i*.22,.23,.29,.36,.22,i%2?0x477549:0x649650);
  }
  v.box(0,2.88,1.05,4.12,.22,1.98,gold);
  for(let i=0;i<5;i++){
    v.box(0,3+i*.16,1.06,4.29-i*.67,.19,2.03,i%2?0x47658b:slate);
    for(const s of [-1,1])v.box(s*(2-i*.335),3.08+i*.16,2.09,.34,.07,.08,gold);
  }
  v.box(0,3.85,1.07,1.57,.10,2.19,0x6481a1);
  // Open book, with a raised spine and two page blocks on the pediment.
  for(const s of [-1,1]){
    v.box(s*.32,3.35,2.13,.62,.58,.13,gold);
    v.box(s*.32,3.41,2.21,.49,.42,.07,cream);
    for(const y of [3.36,3.48])v.box(s*.32,y,2.25,.32,.04,.04,0xc8984e);
  }
  v.box(0,3.31,2.22,.09,.60,.11,gold);
  return finish();
}

export function buildClockPlazaRenovationMesh(atmosphere?:AtmosphereSystem){
  const {group,v,glow,lantern,bench,flowers,finish}=workshop("rebuild_clock_plaza",atmosphere);
  const poolLight = new THREE.PointLight(0x83e8ff, 0, 6, 1.65);
  poolLight.position.set(0, 2.52, .35);
  group.add(poolLight);
  atmosphere?.registerNightTarget({ pointLight: poolLight, baseIntensity: 2.3 });
  for(const s of [-1,1]){
    for(const t of [-1,1]){
      const x=s*4.50,z=t*4.20;
      flowers(x,z,.09,1.75);
      v.box(x,1.49,z,.14,2.08,.14,iron);
      v.box(x,2.37,z,.28,.12,.28,gold);
      for(const y of [1.06,2.12])v.box(x,y,z,.215,.09,.215,gold);
      lantern(x,2.78,z);
    }
    bench(s*2.42,-3.80,.09,1.85);
    for(let i=-4;i<=4;i++){
      const hue=i%2?teal:0xffda89;
      v.box(s*1.84,.111,i*.4,.29,.045,.35,hue);
      v.box(i*.4,.111,s*1.84,.35,.045,.29,hue);
    }
    for(const t of [-1,1]){
      v.box(s*1.32,.51,t*1.32,.34,.2,.34,gold);
      glow.box(s*1.32,.71,t*1.32,.22,.23,.22,0xffecab);
    }
    for(let i=0;i<7;i++){
      const u=.20+i*.165,h=1.68-i*i*.029;
      v.box(s*u,h,0,.19,.14+i*.042,.14,0xbef6ff);
      v.box(0,h,s*u,.14,.14+i*.042,.19,0xbef6ff);
    }
  }
  v.box(0,2.09,0,.56,.13,.56,gold);
  glow.box(0,2.42,0,.46,.54,.46,0x78dce8);
  for(let i=0;i<3;i++)v.box(0,2.74+i*.15,0,.63-i*.21,.16,.63-i*.21,gold);
  return finish();
}

export function pierFrame(bp:TownBlueprint){
  const tiles=bp.tiles.filter(t=>t.kind==="pier_wood");
  if(!tiles.length)return;
  // The demo coast has two jetties. Do not span the bay between them.
  const dock=bp.fishingSpots?.find(p=>tiles.some(t=>t.x===p.x&&t.y===p.y))
    ?? tiles.reduce((a,b)=>b.y>a.y?b:a);
  const has=(x:number,y:number)=>tiles.some(t=>t.x===x&&t.y===y);
  let left=dock.x, right=dock.x+1, start=dock.y,end=dock.y+1;
  while(has(left-1,dock.y))left--;
  while(has(right,dock.y))right++;
  while(has(dock.x,start-1))start--;
  while(has(dock.x,end))end++;
  return {x:(left+right)/2,start,end,half:(right-left)/2};
}
export type PierFrame=NonNullable<ReturnType<typeof pierFrame>>;

export function buildPierRenovationMesh(atmosphere?:AtmosphereSystem,half=2){
  const {v,lantern,finish}=workshop("rebuild_pier",atmosphere);
  for(const s of [-1,1]){
    // Keep the central fishing lane intact; side pontoons are working berths.
    for(let i=0;i<18;i++)v.box(s*(half+1),.16,-5.84+i/3,2,.18,.31,[0xaa6c3f,0xb87c48,0xbd8454][i%3]);
    for(const z of [-5.8,-3,-.20]){
      const x=s*(half+1.83);
      v.box(x,.21,z,.31,1.40,.31,timber);
      for(let k=0;k<3;k++)v.box(x,.59+k*.075,z,.356,.06,.356,k%2?0xc59c66:cream);
      v.box(x,.9,z,.38,.13,.38,gold);
      if(z===-.20)lantern(x,1.18,z);
    }
    v.box(s*(half+1.83),.66,-3,.12,.12,5.6,oak);
    v.box(s*(half+1.83),.46,-3,.1,.08,5.6,cream);
    const u=s*(half-.28);
    v.box(u,1.62,-7.5,.25,2.79,.27,timber);
    v.box(u,.51,-7.5,.42,.52,.42,iron);
    lantern(u,2.38,-7.21);
    for(const z of [-5.1,-1.29]){
      v.box(s*(half+.52),.42,z,.32,.37,.32,iron);
      v.box(s*(half+.52),.66,z,.47,.13,.47,gold);
    }
  }
  v.box(0,3.01,-7.5,half*2+.64,.27,.52,timber);
  v.box(0,3.21,-7.5,half*2+.87,.16,.65,teal);
  v.box(0,3.35,-7.5,half*2+.47,.15,.48,0x44978a);
  for(const s of [-1,1]){
    v.box(s*(half-.56),2.76,-7.50,.54,.18,.29,oak);
    v.box(s*(half-.88),2.89,-7.50,.32,.15,.30,gold);
  }
  v.box(0,3.08,-7.19,.65,.63,.12,gold);
  v.box(0,3.08,-7.11,.33,.32,.07,teal);
  // Winch and suspended freight, entirely over the starboard extension.
  const crane=half+.47;
  v.box(crane,1.67,-3.6,.34,2.87,.34,iron);
  v.box(crane+.74,3.09,-3.6,2.49,.25,.37,0xe09d36);
  for(let i=0;i<5;i++)v.box(crane+.2*i,2.02+.2*i,-3.6,.29,.32,.19,0xbd7626);
  v.box(crane+1.54,2.37,-3.6,.055,1.37,.055,iron);
  for(const [x,y,z] of [[crane+1.54,1.38,-3.6],[-half-.93,.68,-4.8],[-half-1.1,.68,-3.83],[-half-.94,1.53,-4.76]]){
    v.box(x,y,z,.84,.84,.84,oak);
    for(const s of [-1,1])v.box(x+s*.25,y,z,.085,.86,.87,timber);
  }
  const group=finish();
  group.add(fishingLaunch(half));
  return group;
}

function fishingLaunch(half:number){
  const v=new VoxelBuilder();
  const boat=-half-3.54;
  for(let i=0;i<3;i++)v.box(boat,.02+i*.20,-3.1,1.48+i*.21,.22,3.83+i*.41,[0x71372b,0x197780,cream][i]);
  v.box(boat,.55,-3.1,1.63,.08,4.22,oak);
  v.box(boat,.98,-3.72,1.38,.86,1.71,cream);
  v.box(boat,1.17,-3.72,1.41,.36,1.75,0x295469);
  v.box(boat,1.53,-3.72,1.6,.18,1.91,0xd74b34);
  for(const s of [-1,1]){
    v.box(boat+s*.54,1.17,-2.83,.09,.39,.09,cream);
    v.box(boat+s*.82,.70,-1.84,.09,.27,1.99,teal);
    v.box(boat+s*.60,.35,-.66,.57,.34,.38,cream);
    v.box(boat+s*.53,.68,-1.29,.35,.20,.38,oak);
  }
  v.box(boat,.25,-.57,.95,.51,.43,teal);
  v.box(boat,.94,-3.02,.13,.52,.43,cream);
  v.box(boat,.68,-1.95,1.52,.15,.32,timber);
  v.box(boat,1.24,-2.82,.085,.39,.07,cream);
  v.box(boat-.49,1.79,-4.15,.24,.42,.22,iron);
  v.box(boat-.49,2.03,-4.15,.27,.08,.26,cream);
  v.box(boat,2.16,-3.73,.09,1.2,.09,iron);
  v.box(boat+.32,2.61,-3.73,.61,.32,.08,0xf6bb44);
  const launch=v.toMesh({castShadow:true,receiveShadow:true});
  launch.position.z=1;
  launch.name="fishing-launch";
  return launch;
}

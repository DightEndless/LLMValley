import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import type { AtmosphereSystem } from "../../engine/lighting.ts";

const oak = 0xa46438, beam = 0x563421, honey = 0xe0ab67, iron = 0x34343c, brass = 0xd39848;

export function workLamp(root: THREE.Group, atmosphere: AtmosphereSystem, v: VoxelBuilder,
  glow: VoxelBuilder, x: number, y: number, z: number, riverside: boolean) {
  const hood = riverside ? 0x396b65 : 0x75432a;
  v.box(x,y+.17,z,.38,.075,.38,hood);
  v.box(x,y+.24,z,.21,.085,.21,brass);
  glow.box(x,y,z,.22,.28,.22,0xffdb86);
  if (riverside) {
    v.box(x,y-.16,z,.29,.055,.29,iron);
    for (const s of [-1,1]) v.box(x+s*.12,y,z,.028,.3,.04,iron);
  }
  const light = new THREE.PointLight(0xffc47e,0,riverside ? 5.6 : 3.5,1.65);
  light.position.set(x+(riverside ? .55 : 0),y-.24,z-(riverside ? .36 : 0));
  root.add(light);
  atmosphere.registerNightTarget({pointLight:light,baseIntensity:riverside ? 4.6 : 1.55});
}

// Local X is the shaft; the wheel, pinion and spray share a single phase.
export function millDrive(root: THREE.Group, v: VoxelBuilder, w: number, depth: number) {
  const x = w + .68, y = 1.57, z = depth * .49;
  const rotor = new VoxelBuilder();
  rotor.box(0,0,0,2.18,.28,.28,beam);
  for (const s of [-1,1]) {
    rotor.box(s*.48,0,0,.2,.56,.56,iron);
    for (let i=0;i<48;i++) {
      const a = i*Math.PI/24, c = Math.cos(a), t = Math.sin(a);
      rotor.box(s*.45,1.44*c,1.44*t,.16,.23,.23,i%3 ? beam : 0x71432a);
      if (i%6===0) {
        for (let j=2;j<11;j++) rotor.box(s*.45,j*.14*c,j*.14*t,.145,.168,.168,oak);
        rotor.box(s*.45,1.44*c,1.44*t,.21,.09,.09,brass);
      }
      if (s===1 && i%3===0) rotor.box(0,1.59*c,1.59*t,1.09,.225,.225,i%2 ? oak : 0xb67a48);
    }
  }
  const wheel = rotor.toMesh({castShadow:true,receiveShadow:true});
  wheel.name = "mill-wheel";
  wheel.position.set(x,y,z);
  root.add(wheel);
  // Outer bearing, piles and a narrow maintenance landing clear of the buckets.
  for (const dz of [-.66,.66]) {
    v.box(x+.76,.75,z+dz,.23,1.95,.23,beam);
    for (const h of [.24,1.36]) v.box(x+.76,h,z+dz,.26,.11,.26,iron);
  }
  v.box(x+.76,1.44,z,.25,.27,1.65,oak);
  v.box(x+.76,y,z,.32,.44,.44,iron);
  for (let j=0;j<8;j++) v.box(w+.1+j*.16,.38,depth-.56,.153,.11,.91,j%3?oak:0xbc8147);
  for (const dx of [.15,1.18]) {
    v.box(w+dx,.49,depth-.22,.14,1.36,.14,beam);
    v.box(w+dx,1.18,depth-.22,.17,.06,.17,brass);
  }
  v.box(w+.66,1.04,depth-.22,1.18,.1,.12,beam);
  v.box(w+1.18,1.91,depth-.22,.125,1.55,.125,beam);
  v.box(w+1.18,2.64,depth-.51,.14,.13,.78,beam);
  v.box(w+1.18,2.52,depth-.79,.055,.17,.055,iron);
  for (const h of [1.32,2.52]) v.box(w+1.18,h,depth-.22,.15,.08,.15,brass);
  function cog(r:number, teeth:number, h:number, color:number) {
    const g = new VoxelBuilder();
    for (let i=0;i<teeth*3;i++) {
      const a=i*Math.PI*2/(teeth*3), c=Math.cos(a), t=Math.sin(a);
      g.box(0,r*c,r*t,.12,.105,.105,color);
      if(i%3===0) g.box(0,(r+.075)*c,(r+.075)*t,.12,.09,.09,color);
    }
    g.box(0,0,0,.14,r*2,.08,color);
    g.box(0,0,0,.14,.08,r*2,color);
    g.box(0,0,0,.22,.16,.16,iron);
    const mesh=g.toMesh({castShadow:true});
    mesh.position.set(x+1.02,h,z);
    root.add(mesh);
    return mesh;
  }
  const gear=cog(.53,16,y,brass), pinion=cog(.265,8,y+.936,0xb76b39);
  v.box(x+.76,y+.5,z,.15,1,.16,beam);
  v.box(x+.88,y+.936,z,.3,.15,.15,iron);
  const foam = new VoxelBuilder();
  for(let i=0;i<7;i++) foam.box((i-3)*.14,(i%3)*.048,(i%2)*.09,.078,.069,.075,i%2?0xb6edf2:0xf0ffff);
  const spray=foam.toMesh({});
  spray.name="mill-spray";
  root.add(spray);
  return (sec:number)=>{
    const phase=sec*.52;
    wheel.rotation.x=gear.rotation.x=phase;
    pinion.rotation.x=Math.PI/8-2*phase;
    const f=(phase*8/Math.PI)%1;
    spray.position.set(x,.08+.32*4*f*(1-f),z-.51-f*.48);
    spray.scale.setScalar(1-f*.82);
  };
}

export function joinery(v:VoxelBuilder, d:number, winter:boolean) {
  // A high ridge above the enclosed shop, a long saltbox slope over the open bay.
  for(let j=0;j<12;j++){
    const left=1.86-(12-j)*.18, right=1.86+(12-j)*.377;
    const y=3.07+j*.185;
    v.block(left+.16,y,.16,right-left-.32,.185,d-.31,0x97582e);
    for(const [u,width] of [[left,.25],[right-.36,.45]] as const){
      for(let k=0;k<10;k++) v.block(u,y,-.31+k*(d+.62)/10,width,.19,(d+.62)/10,
        winter && j>3 ? 0xf2f7fb : [0xb4682c,0xba7236,0xc4803d][(k*7+j)%3]!);
      v.box(u+width/2,y+.09,d+.32,width,.195,.12,beam);
    }
  }
  v.box(1.84,5.34,d/2,.46,.135,d+.86,winter?0xffffff:beam);
  for(let i=0;i<13;i++) v.box(.285+i*.247,1.73,d-.125,.236,2.62,.063,i%3?0xa2673a:0xad7241);
  for(const u of [.24,1.65,3.33,5.74]){
    v.box(u,1.74,d-.05,.18,2.7,.21,beam);
    v.box(u,.51,d-.05,.23,.23,.25,iron);
    for(let i=0;i<4;i++) v.box(u+(u>4?-1:1)*(.1+.115*i),2.49+i*.124,d-.04,.16,.15,.16,beam);
  }
  v.box(3,3,d-.026,6.18,.22,.31,beam);
  v.box(1.85,4.01,d-.062,.16,1.88,.2,beam);
  v.box(2.18,3.84,d-.06,3.46,.13,.19,beam);
  // Yellow pine siding, peg rail and tools inside the recessed work bay.
  for(let j=0;j<10;j++){
    const tint=[0xb87844,0xbb814f,0xb67a46][j%3]!;
    v.box(4.57,.55+j*.256,d-2.61,2.51,.242,.047,tint);
    v.box(5.83,.55+j*.256,(d-2.46)/2,.06,.242,d-2.8,tint);
  }
  v.box(4.61,2.28,d-2.54,2.43,.125,.12,beam);
  for(let j=0;j<4;j++){
    const x=3.8+j*.48;
    v.box(x,2.27,d-2.42,.085,.085,.21,brass);
    v.box(x,1.96,d-2.47,.078,.54,.076,beam);
    v.box(x,1.69,d-2.46,j%2?.32:.165,j%2?.13:.27,.1,j%2?iron:0xb5b4a6);
  }
  for(const z of [.27,d-2.74]) v.box(5.86,1.7,z,.15,2.6,.17,beam);
  for(let j=0;j<4;j++) {
    v.box(1.54-j*.18,3.19+j*.17,d-.067,.208,.18,.2,beam);
    v.box(3.49+j*.21,3.19+j*.17,d-.067,.235,.18,.2,beam);
  }
  for(let i=0;i<6;i++) v.box(4.54,.52+.155*i,d-2.13,2.04,.135,.44,i%2?oak:honey);
  // Saw horse, clamped board, a chair awaiting its back slats.
  for(const z of [d-.32,d-1.39]){
    for(const s of [-1,1]) for(let i=0;i<4;i++)
      v.box(3.99+s*(.29-i*.045),.5+i*.14,z,.105,.16,.13,beam);
    v.box(3.99,1,z,.69,.11,.17,oak);
  }
  v.box(3.99,1.12,d-.81,.46,.115,1.94,honey);
  v.box(4.14,1.23,d-.38,.105,.19,.11,iron);
  v.box(3.98,1.31,d-.38,.41,.075,.1,iron);
  for(const s of [-1,1]){
    v.box(5.02+s*.24,.67,d-.35,.083,.53,.084,oak);
    v.box(5.02+s*.24,.96,d-.86,.083,1.11,.084,oak);
  }
  v.box(5.02,.91,d-.6,.63,.11,.63,honey);
  v.box(5.02,1.48,d-.86,.61,.13,.1,honey);
  // One fitted slat, two matching blanks laid across the seat.
  v.box(4.9,1.22,d-.86,.09,.52,.06,oak);
  for(const s of [-1,1]) v.box(5.04+s*.09,1,d-.55,.087,.063,.49,oak);
  v.box(4.48,2.71,d-.94,.052,.46,.052,iron);
  // Block plane and curls on the clamped board.
  v.box(4,1.22,d-.85,.175,.085,.4,iron);
  v.box(4,1.29,d-.94,.155,.075,.14,oak);
  v.box(4,1.32,d-.76,.11,.135,.063,brass);
  for (let i=0;i<8;i++) {
    const u=3.81+(i*7%9)*.089, z=d-.26-(i%3)*.135;
    v.box(u,.437,z,.085,.026,.042,i%2?honey:0xf1cc8a);
    v.box(u+.035,.459,z,.023,.032,.042,honey);
  }
  for(let row=0;row<3;row++) for(let j=0;j<4-row;j++){
    const u=.45+.304*j+row*.152, h=.18+.265*row;
    v.box(u,h,d+.05,.295,.26,.87,beam);
    v.box(u,h,d+.493,.23,.21,.025,honey);
    v.box(u,h,d+.51,.125,.122,.02,oak);
  }
}

export function hearth(root:THREE.Group,v:VoxelBuilder,d:number) {
  const z=d-1.24, x=1.14;
  for(let j=0;j<9;j++) {
    const y=.56+j*.277;
    for(let i=0;i<6;i++){
      const tint=[0xd7d0be,0xdcd6c6,0xd3cbbd,0xded8ca][(j+i*3+j*i)%4]!;
      v.box(.17,y,.47+i*.531,.045,.262,.518,tint);
      v.box(2.67+i*.751,y,d-.134,.737,.262,.034,tint);
    }
  }
  // Band the coal bin, keep it tucked under the display window.
  v.box(5.85,.31,d+.08,1.13,.5,.55,beam);
  for(const h of [.16,.47]) v.box(5.85,h,d+.08,1.16,.064,.58,iron);
  for(let j=0;j<10;j++) v.box(5.42+(j%5)*.21,.57+.053*(j%3),d-.04+Math.floor(j/5)*.23,.2,.19,.21,j%3?0x353240:0x51454a);
  v.box(x,1.46,z-.38,1.71,2.13,.22,0x302329);
  v.box(x,.61,z,1.85,.41,1.15,0x5e5351);
  for(const s of [-1,1]) {
    for(let j=0;j<6;j++) v.box(x+s*(.78-Math.max(0,j-3)*.088),.93+.217*j,z,
      .34,.206,.88,j%2?0x88523b:0x995d40);
    v.box(x+s*.87,1.63,d-.15,.17,2.44,.19,iron);
  }
  for(let i=0;i<4;i++) v.box(x,2.16+i*.2,z,1.88-.26*i,.19,1.03-.09*i,i%2?iron:0x50515a);
  v.box(x,2.13,z+.53,1.87,.098,.09,brass);
  v.box(x,2.78,d-.55,2.23,.18,1.42,iron);
  const flames=new VoxelBuilder();
  for(let i=0;i<9;i++){
    const u=(i-4)*.129, h=[.22,.35,.59,.43,.78,.52,.31,.48,.24][i]!;
    flames.box(u,h/2,0,.132,h,.21,0xff5615);
    flames.box(u,h*.28,.13,.127,h*.56,.11,i%2?0xffd950:0xffad28);
    v.box(x+u,.85,z+.32,.107,.122,.14,i%2?0x442925:0x632f24);
  }
  const flame=flames.toMesh({emissive:0xff4705,emissiveIntensity:.85,castShadow:false});
  flame.position.set(x,.81,z+.05);
  flame.name="forge-fire";
  root.add(flame);
  const fire=new THREE.PointLight(0xff7428,1,3.8,1.7);
  fire.position.set(x,1.34,z+.46);
  root.add(fire);
  return (sec:number)=>{
    const pulse=.93+.095*Math.sin(sec*8)+.068*Math.sin(sec*13.7);
    flame.scale.y=pulse;
    fire.intensity=2.35*pulse;
  };
}

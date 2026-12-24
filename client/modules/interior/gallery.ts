import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

export function installGallery(group:THREE.Group,v:VoxelBuilder,light:VoxelBuilder){
  const oak=0x884529,walnut=0x532b27,gold=0xffbc58,ivory=0xffe7ac,teal=0x246764;
  const mesh=(builder:VoxelBuilder,name:string)=>{
    const m=builder.toMesh({castShadow:true,receiveShadow:true});
    m.name=name;group.add(m);return m;
  };
  const bedside=new THREE.PointLight(0xffbb69,5,5,1.5);
  bedside.position.set(21.5,1.8,2.1);group.add(bedside);
  v.box(21.5,1,1.5,.88,.08,.87,walnut);
  v.box(21.5,1.25,1.5,.09,.48,.09,gold);
  light.box(21.5,1.55,1.5,.49,.34,.49,ivory);
  v.box(21.5,1.74,1.5,.39,.06,.39,gold);
  for(const x of [19.55,20.45,22.55,23.45]){
    const z=1,color=x<21?teal:0xa24640;
    v.box(x,1.3,z+.1,.94,1.3,.18,walnut);
    v.box(x,1.32,z+.21,.82,1,.08,color);
    v.box(x,.72,z+1.79,.91,.08,.35,color);
    v.box(x,.77,z+1.82,.89,.03,.05,gold);
  }
  for(const [x,w] of [[4,6],[14.5,5]] as const){
    const lamp=new THREE.PointLight(0xffdfae,4,4.5,1.4);
    lamp.position.set(x,2.1,11.9);group.add(lamp);
    v.box(x,1.27,10.1,w,2.54,.18,walnut);
    v.box(x,1.48,10.23,w-.2,1.77,.09,0x164745);
    for(const y of [.09,.69,2.42]){
      v.box(x,y,10.53,w+.08,.16,.94,oak);
      v.box(x,y,11.01,w,.035,.02,gold);
    }
    for(let j=0;j<=w;j++){
      if(j===0||j===w||j%2===0)v.box(x-w/2+j,1.48,10.47,.1,1.8,.8,walnut);
      if(j===w)break;
      const u=x-w/2+j+.5;
      v.box(u,.4,10.57,.94,.44,.76,walnut);
      v.box(u,.41,10.97,.2,.06,.07,gold);
      light.box(u,2.3,10.43,.84,.04,.31,ivory);
    }
  }
  for(const [w,h,c] of [[2,.14,walnut],[1.73,.69,oak],[2,.8,walnut],[1.95,.86,gold]] as const)
    v.box(9,h/2,13,w,h,w,c);
  v.box(9,.49,13,1.87,.66,1.87,walnut);
  v.box(9,.89,13,2,.09,2,oak);
  for(let j=0;j<15;j++)v.box(21.1+j*.2,.45,14,.18,.9,1.75,j%2?oak:0xba7748);
  v.box(22.5,.92,14,2.75,.04,1.51,0x71b6ba);
  for(const z of [13.16,14.84])v.box(22.5,.97,z,3,.15,.19,0xdcac71);
  for(const x of [21.1,23.9])v.box(x,.97,14,.18,.15,1.6,0xdcac71);
  for(const x of [1,2,3,4,5,6])light.box(x,2.31,10.7,.28,.04,.16,gold);
  const placeholders:THREE.Mesh[]=[];
  const works=["album","vial","dragon","globe","music","portrait","valley"].map((id,i)=>{
    const b=new VoxelBuilder(),x=[2,4,6,13,16.5,15,9][i]!,y=i===6?.94:.78;
    const filler=new VoxelBuilder();
    if(i!==6)for(let k=0;k<5;k++)filler.box(x+(k-2)*.12,y+.24,10.67,.11,.48+k*.035,.38,[oak,teal,ivory,walnut,gold][k]!);
    if(i===6)filler.box(9,1.04,13,.61,.2,.56,teal);
    placeholders.push(mesh(filler,"books-"+id));
    function piece(dx:number,h:number,w:number,t:number,c:number,z=0,d=.2){
      const s=i===4?1.6:i===6?2.5:2.2;
      b.box(x+dx*s,y+h*s,(i===6?13:10.6)+z*s,w*s,t*s,d*s,c)
    }
    piece(0,.03,.49,.06,gold,0,.37);
    switch(id){
      case "album":piece(0,.26,.33,.4,0xac4441);piece(-.14,.26,.05,.4,gold,.11);piece(.03,.29,.1,.12,ivory,.11);break;
      case "vial":piece(0,.21,.25,.28,0x41c7cf);piece(0,.4,.12,.13,0xa7ecdd);piece(0,.49,.14,.07,oak);break;
      case "dragon":for(let j=0;j<6;j++)piece((j-2)*.072,.13+j*j*.013,.12,.14,0x363052);piece(.14,.46,.25,.12,0x443861);piece(.14,.46,.04,.04,gold,.11);break;
      case "globe":piece(0,.29,.31,.42,0x9cdde7);piece(0,.29,.43,.28,0x74b6dd,.03,.24);piece(-.08,.38,.08,.08,ivory,.16);break;
      case "music":piece(0,.17,.43,.2,0xb25538);piece(0,.29,.49,.05,gold);piece(0,.41,.12,.22,ivory);break;
      case "portrait":piece(0,.28,.59,.45,gold);piece(0,.28,.51,.36,teal,.03);for(const dx of [-.15,0,.15])piece(dx,.28,.1,.15,ivory,.08);break;
      case "valley":{
        piece(0,.07,.73,.09,0x729954,0,.72);
        for(let j=0;j<12;j++)piece(.09+.054*Math.sin(j*.55),.12,.089,.015,0x66c9da,j*.058-.32,.062);
        piece(-.14,.19,.21,.15,ivory,.08,.17);
        piece(-.14,.17,.045,.1,oak,.17,.02);
        for(let j=0;j<4;j++)piece(-.14,.27+j*.028,.26-j*.06,.03,0xb44931,.08,.23);
        for(const [u,k] of [[-.25,-.22],[-.12,-.17],[.26,.19],[.23,-.18]] as const){
          const s=k===-.18?1.8:1;
          piece(u,.17,.035,.12,oak,k,.035);
          for(let j=0;j<3;j++)piece(u,.21+j*.045*s,(.116-.025*j)*s,.061*s,s>1?0x53c5a3:teal,k,.11*s);
        }
        piece(.09,.14,.2,.026,oak,.23,.065);
        break;
      }
    }
    if(id==="dragon"){
      for(let j=0;j<6;j++)piece((j-2)*.072,.22+j*j*.013,.035,.092,0x99bbd4,-.04,.065);
      piece(.22,.43,.15,.08,0x796a98,.04,.14);
      piece(.08,.56,.033,.13,gold,.05,.04);
      piece(.13,.47,.035,.04,ivory,.12,.03);
    }
    if(id==="album")for(const h of [.1,.41])piece(0,h,.34,.02,gold,.106,.02);
    if(id==="vial"){
      piece(0,.13,.26,.06,0xe6cd98,.103,.02);
      piece(-.08,.25,.03,.12,0xb3fffc,.109,.02);
      piece(0,.42,.17,.025,gold,0,.23);
    }
    if(id==="portrait")for(const [j,c] of [0x443357,0xeeb052,0xca613d].entries()){
      piece((j-1)*.15,.35,.12,.07,c,.15,.05);
      piece((j-1)*.15,.2,.126,.09,c,.15,.05);
    }
    return mesh(b,id);
  });
  return function sync(upgraded:boolean,ids:string[]){
    works.forEach((m,i)=>{m.visible=upgraded&&ids.includes(m.name);placeholders[i]!.visible=!m.visible});
  };
}

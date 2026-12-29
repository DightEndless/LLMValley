import type { InteriorBlueprint, InteriorFurniture } from "./scene.ts";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

const oak=0xa66b3c, pine=0xe1ae6b, beam=0x593522, steel=0x373c44, brass=0xe5ab55, teal=0x295b60;
export function craftFixture(v:VoxelBuilder, glow:VoxelBuilder, bp:InteriorBlueprint, f:InteriorFurniture){
  const {x,y:z,w,h:d,type}=f, cx=x+w/2, cz=z+d/2;
  const mill=bp.id==="in_watermill", forge=bp.id==="in_shop_blacksmith", wood=bp.id==="in_shop_carpenter";
  if(!mill&&!forge&&!wood)return false;
  if(type==="bed"){
    for(const offset of [.31,.43])v.box(cx,.614,z+d-offset,w-.18,.026,.058,0xffe3ae);
    for(const side of [-1,1])v.box(cx+side*(w/2-.09),.62,z+.1,.12,1.24,.14,beam);
    v.box(cx,1.14,z+.1,w-.06,.17,.14,wood?oak:forge?steel:teal);
    v.box(cx,1.14,z+.19,.21,.09,.045,brass);
  }
  if(type==="shower"&&!wood){
    for(let i=0;i<7;i++)v.box(cx,.031,z+1.12+i*.114,.89,.06,.092,i%2?oak:0xb9824d);
    for(let i=0;i<5;i++)v.box(cx,.31+i*.35,z+.124,.84,.028,.01,mill?0x90bdb3:0x957765);
  }
  if(type==="desk"&&mill){
    v.box(cx,.837,cz+.36,1.54,.03,.94,0x275881);
    for(let i=0;i<16;i++)v.box(cx+.33*Math.cos(i*Math.PI/8),.857,cz+.36+.33*Math.sin(i*Math.PI/8),.08,.012,.08,0xffedca);
    for(const s of [-1,1])v.box(cx+s*.76,.89,cz+.36,.1,.12,.98,0xffedca);
  }
  if(type==="bookshelf"){
    v.box(cx,1.14,cz,w-.06,2.28,d-.18,wood?beam:teal);
    for(let j=0;j<4;j++){
      const y=.33+j*.53;
      if(mill){
        for(let i=0;i<5;i++){
          const u=x+.34+i*.58;
          v.box(u,y,z+.91,.54,.48,.15,(i+j)%3?0x347074:0x416364);
          v.box(u,y,z+.995,.22,.115,.04,brass);
          v.box(u,y,z+1.02,.14,.056,.022,beam);
        }
      }else{
        v.box(cx,y-.2,z+.87,w,.12,.26,oak);
        for(let i=0;i<3;i++)v.box(cx+(i%2?-.13:.05),y-.07+i*.127,z+.93,w-.22-i*.17,.11,.22,[pine,oak,0xc3905e][(i+j)%3]!);
      }
    }
    v.box(cx,2.32,cz,w,.12,d,wood?oak:brass);
    return true;
  }
  if(type==="barrel"&&forge){
    v.box(cx,.38,cz,.94,.76,1.91,steel);
    v.box(cx,.77,cz,.79,.03,1.73,0x4a949b);
    for(const s of [-1,1]){
      v.box(cx+s*.438,.81,cz,.08,.12,1.91,brass);
      v.box(cx,.81,cz+s*.92,.94,.12,.08,brass);
    }
    for(let i=0;i<4;i++)v.box(cx+.16*(i%2),.794,z+.32+i*.4,.29,.01,.042,0xa0d6ce);
    return true;
  }
  if(type==="fireplace"&&forge){
    v.box(cx,1.57,z+.21,w,3.14,.39,steel);
    for(const s of [-1,1]){
      for(let j=0;j<6;j++)v.box(cx+s*1.47,.12+j*.23,z+1.12,1,.221,1.68,j%2?0x86432e:0x985339);
      v.box(cx+s*1.76,.77,z+1.96,.14,1.54,.09,steel);
      for(const y of [.23,1.24])v.box(cx+s*1.76,y,z+2.02,.09,.09,.05,brass);
    }
    v.box(cx,.072,cz,w,.144,d,0x261f20);
    for(let j=0;j<11;j++)glow.box(cx+(j-5)*.17,.187,z+1.69,.152,.08,.38,0xff7421);
    for(let j=0;j<6;j++)v.box(cx,1.49+j*.273,cz,4-.48*j,.28,2-.19*j,j%2?0x48484b:0x3b3b41);
    v.box(cx,1.49,cz,4.09,.115,2.07,0xb76a36);
    v.box(cx,3.3,cz,1.34,.67,.96,steel);
    for(const y of [3.1,3.51])v.box(cx,y,cz,1.48,.1,1.06,0x905134);
    for(let j=0;j<5;j++)v.box(x+.28,1.67+j*.093,z+1.5,.55-j*.07,.09,.79-j*.06,j%2?beam:oak);
    v.box(x+.29,2.14,z+1.47,.14,.11,.96,oak);
    return true;
  }
  if(type==="crate"&&forge){
    v.box(cx,.33,cz,1.91,.66,1.9,beam);
    for(const y of [.13,.56])v.box(cx,y,cz,1.97,.104,1.97,steel);
    for(let i=0;i<25;i++)v.box(x+.3+i%5*.35,.69+(i*7%5)*.035,z+.3+Math.floor(i/5)*.35,.33,.24,.32,x<5?(i%3?steel:0x514448):(i%3?0xb56c42:0x936049));
    return true;
  }
  if(type==="workbench"&&wood&&w>=5){
    for(const s of [-1,1]){
      for(const t of [-1,1])v.box(cx+s*2,.45,cz+t*.67,.24,.9,.24,beam);
      v.box(cx,.31,cz+s*.67,4.1,.18,.13,oak);
    }
    for(let j=0;j<5;j++)v.box(cx,.86,z+.22+j*.389,w-.09,.18,.372,j%2?0xd6a168:0xc78a52);
    for(const s of [-1,1]){
      v.box(cx+s*1.28,1.04,cz,.19,.15,1.55,beam);
      for(const t of [-1,1])v.box(cx+s*1.28,1.29,cz+t*.63,.135,.56,.14,oak);
      v.box(cx,1.03,cz+s*.62,2.49,.14,.19,oak);
    }
    for(let i=0;i<4;i++)v.box(cx-.72+i*.45,1.02,cz,.18,.11,1.12,pine);
    v.box(x+.58,1.04,cz,.23,.15,.83,beam);
    v.box(x+.58,1.15,cz-.34,.59,.24,.23,steel);
    for(let i=0;i<27;i++)v.box(x+.16+(i*17%41)*.11,.018,z+d+.09+(i*13%9)*.064,.108,.03,.049,i%3?0xedc082:oak);
    return true;
  }
  if(type==="barrel"&&wood){
    for(let j=0;j<3;j++)for(let i=0;i<5;i++){
      const u=x+.27+i*.36, y=.23+.36*j;
      v.box(u,y,cz,.35,.35,1.83,beam);
      v.box(u,y,cz+.92,.284,.284,.028,pine);
      v.box(u,y,cz+.94,.164,.164,.022,oak);
    }
    return true;
  }
  return false;
}

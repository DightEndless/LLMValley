// ============================================================
// 精细体素树木模块（松树 + 阔叶橡树/枫树，四季变色 + 微风摇曳）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { getSeasonPalette, COMMON_COLORS } from "../../engine/palette.ts";

export interface TreeSpot {
  x: number;
  y: number;
  seed: number;
}

export interface TreeSystem {
  group: THREE.Group;
  update(elapsedSec: number): void;
}

// Preserve the four draws per tree: perimeter placement shares this random stream.
// All dimensions below are in mature tree units, with y measured from the ground.
function tree(vb:VoxelBuilder,x:number,y:number,z:number,s:number,rand:()=>number,
              season:string,pine:boolean,wood:VoxelBuilder) {
  const pal=getSeasonPalette(season);
  const tone=rand(), light=rand(), shape=rand(), bloom=rand();
  const side=shape<.5?-1:1;
  const rise=.92+.16*bloom, spread=1.08-.18*Math.abs(2*shape-1);
  const dark=pick(pine?pal.pineDark:pal.foliageDark,tone);
  const frost=season==="winter";
  const leaf=pine && frost ? pal.pineLight[light<.5?0:1]! : pick(pine?pal.pineLight:pal.foliageLight,light);
  const trunk=COMMON_COLORS.timberDark;
  function block(target:VoxelBuilder,u:number,h:number,v:number,w:number,b:number,d:number,c:number,shade=1){
    target.box(x+side*u*s,y+(h+b/2)*s*rise,z+v*s,w*s,b*s*rise,d*s,c,{skipBottom:h===0,shade});
  }
  function crown(u:number,h:number,v:number,w:number,b:number,d:number,c:number,shade=1){
    block(vb,u*spread,h,v*spread,w*spread,b,d*spread,c,shade);
  }
  block(wood,0,0,0,.39,1.92,.40,trunk);
  block(wood,-.09,0,.08,.7,.20,.42,trunk);
  block(wood,.12,0,.12,.27,.32,.6,COMMON_COLORS.timberMid);
  block(wood,-.10,.21,.2,.11,.66,.035,COMMON_COLORS.timberMid);
  if(pine){
    // Cross-shaped skirts. Offset the tips to break up the four square tiers.
    for(let i=0;i<3;i++){
      const w=[2.04,1.48,1.03][i]!, h=.94+i*.73, u=i===1?-.08:.04;
      const lean=i===1?-1:1;
      crown(u,h,0,w,.39,w*.57,dark,1+i*.14);
      crown(u-.04,h+.06,.04,w*.52,.41,w*.98,dark,1.15);
      crown(u+.02,h+.28,-.03,w*.74,.46,w*.73,leaf,.9+i*.09);
      crown(u,h+.66,0,w*.49,.33,w*.51,leaf,1.08);
      crown(u-w*.32*lean,h-.10,.28*w,.34*w,.43,.30*w,leaf,.86);
      crown(u+w*.41*lean,h+.17,-.23*w,.36*w,.34,.29*w,leaf,1.06);
      if(frost){
        crown(u+.02,h+.71,-.03,w*.77,.12,w*.76,0xe4edf8);
        crown(u-w*.32*lean,h+.30,.28*w,.35*w,.09,.31*w,0xf4faff);
      }
    }
    crown(.06,3.28,0,.44,.38,.45,leaf,1.16);
    crown(.09,3.60,.02,.24,.32,.24,frost?0xfaffff:leaf,1.23);
    return;
  }
  block(wood,-.3,1.05,0,.55,.26,.26,trunk);
  block(wood,-.51,1.2,0,.23,.62,.25,COMMON_COLORS.timberMid);
  block(wood,.28,1.29,.09,.56,.31,.24,trunk);
  // One low limb and a higher sunlit leader; keep the fork visible below the crown.
  const lift=shape>.25&&shape<.75?.24:0;
  crown(0,1.55,0,1.56,1.03,1.56,dark);
  crown(-.73,1.42+lift,.12,1.04,.79,1.26,dark,1.16);
  crown(-.68,2.13+lift,.05,.87,.48,1.13,leaf,.89);
  crown(.70,1.78,-.1,.96,.91,1.34,leaf,.83);
  crown(.69,2.61,-.22,.81,.33,.92,leaf,1.08);
  crown(.09,1.87,.71,1.18,.72,.68,dark,1.21);
  crown(.31,2.52,.67,.87,.43,.65,leaf);
  crown(-.15,2.4,-.27,1.42,.75,1.48,leaf);
  crown(-.23,3.09,-.24,.94,.32+lift,1.02,leaf,1.18);
  crown(-.55,2.68,.41,.64,.43,.53,leaf,1.11);
  crown(.91,1.62,.38,.45,.54,.51,dark,1.09);
  crown(-.67,1.77+lift,.72,.50,.59,.35,leaf,.83);
  crown(.20,3.09,-.11,.74,.18,.73,leaf,1.11);
  if(frost){
    crown(-.23,3.38+lift,-.24,.99,.14,1.04,0xf6fbff);
    crown(.69,2.91,-.22,.86,.13,.94,0xeef6ff);
    crown(-.68,2.58+lift,.05,.92,.12,1.16,0xf5fbff);
  }else if(season==="spring"&&bloom<.34){
    crown(-.82,2.35+lift,.62,.26,.21,.19,0xfba4a7);
    crown(.52,2.83,.96,.24,.19,.18,0xffc8b5);
    crown(-.37,3.36+lift,.05,.19,.14,.21,0xffede0);
  }
}

export function appendPineTree(vb:VoxelBuilder,x:number,y:number,z:number,scale:number,rand:()=>number,season:string,wood=vb){
  tree(vb,x,y,z,scale,rand,season,true,wood);
}

export function appendBroadleafTree(vb:VoxelBuilder,x:number,y:number,z:number,scale:number,rand:()=>number,season:string,wood=vb){
  tree(vb,x,y,z,scale,rand,season,false,wood);
}

export function buildFarmTrees(trees: TreeSpot[], season: string): TreeSystem {
  const group = new THREE.Group();
  group.name = "module:farm-trees";

  const trunkVb = new VoxelBuilder();
  const canopyVb = new VoxelBuilder();

  for (const t of trees) {
    const rand = seededRand(t.seed + 77);
    const scale = 0.88 + rand() * 0.32;
    const cx = t.x + 0.5;
    const cz = t.y + 0.5;

    // 树干静止、树冠微微随风摇曳
    const isPine = rand() < 0.48;
    const append=isPine?appendPineTree:appendBroadleafTree;
    append(canopyVb,cx,0,cz,scale,rand,season,trunkVb);
  }

  let canopyMesh: THREE.Mesh | null = null;
  if (!trunkVb.isEmpty) {
    group.add(trunkVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.92 }));
  }
  if (!canopyVb.isEmpty) {
    canopyMesh = canopyVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.9 });
    group.add(canopyMesh);
  }

  return {
    group,
    update(elapsedSec: number) {
      if (canopyMesh) {
        canopyMesh.position.x = Math.sin(elapsedSec * 1.15) * 0.045;
      }
    },
  };
}

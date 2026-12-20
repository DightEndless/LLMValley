import {fittedHair,type HairWriter} from "./hair-fit.ts";
import * as T from "../../vendor/three.module.min.js";
import {FACE_SHAPES,normalizeSlotList,type Appearance} from "./skeleton.ts";
import {PROPORTIONS,OutlinedVoxelPart,type VoxelHumanRig} from "./voxel-human.ts";
import {hasGrip,prepareGrip,updateAtelierPose} from "./atelier-pose.ts";
import {foldingFan,sleepyEyes,attachCloud} from "./atelier-details.ts";
import {parts} from "./atelier-parts.ts";

import {safePatterns,type Garment} from "./pattern.ts";
export type {Garment} from "./pattern.ts";
export function paint(part:HairWriter,pack:Pick<Garment,"boxes">,color:string) {
  const base=parseInt(color.slice(1),16);
  const tone=(scale:number,white=0)=>[16,8,0].reduce((v,shift)=>
    v+(Math.min(255,Math.round(((base>>shift)&255)*scale+white))<<shift),0);
  const palette:Record<string,number>={base,shade:tone(.79),deep:tone(.56),light:tone(.94,39),shine:tone(.79,93)};
  for(const [c,x,y,z,w,h,d,mirror] of pack.boxes) {
    const hex=palette[c]??parseInt(c.slice(1),16);
    part.box(x,y,z,w,h,d,hex);
    if(mirror) part.box(-x,y,z,w,h,d,hex);
  }
}

interface Accessories {
  extra?:Garment; finsColor?:string; hair?:Garment; coat?:Garment; fins?:Garment; mantles:Garment[];
  hairColor:string; layerColor:string; prop:string; heels:boolean; bandana:boolean;
}
export function dress(rig:VoxelHumanRig,app:Appearance,selection:Accessories){
    const {hair,coat,fins,mantles,hairColor,layerColor,prop,heels,bandana}=selection;
    const style=app.voxelStyle??"outline";
    const base=PROPORTIONS.ratio3;
    const spec=PROPORTIONS[app.proportion]??base;
    const legScale=spec.legH/base.legH, torsoScale=spec.torsoH/base.torsoH, armScale=spec.armH/base.armH;
    const legRatio=legScale*app.stretch.legLength/app.stretch.height;
    function attach(parent:T.Object3D,pack:Pick<Garment,"boxes">,color:string,maxDrop=Infinity){
      const part=new OutlinedVoxelPart(.31);
      paint(pack===hair ? fittedHair(part,app,10,9.6) : part,pack,color);
      const group=part.toGroup(style,maxDrop);
      if (pack===hair) group.userData.flex="hair";
      if (pack===fins || pack===parts.whale_fins) group.userData.flex="fins";
      parent.add(group);
      return group;
    }
    if(app.features.eyeStyle==="sleepy" && app.expression!=="happy" && app.expression!=="sleepy"){
      rig.headGroup.children[0].add(sleepyEyes(app));
      if(rig.eyelidGroup)rig.eyelidGroup.position.z+=.12;
    }
    if(prop==="folding_fan")rig.leftPropAnchor.add(foldingFan(style));

    if(bandana){
      const band=new OutlinedVoxelPart(.16);
      band.box(0,8.6,5.96,5.41,1.76,.41,0x26335c);
      band.box(1.05,8.63,6.25,1.39,1.39,.27,0xffedbd);
      band.box(1.39,8.83,6.42,1.03,1.02,.21,0x26335c,false);
      band.box(-.77,8.81,6.28,.36,.36,.24,0xeeeaff,false);
      rig.headGroup.children[0].add(band.toGroup(style));
    }
    for(const pack of mantles){
      const back=attach(rig.torsoGroup.children[0],pack,pack.color);
      back.userData.flex = pack===parts.dragon_f_tail || pack===parts.dragon_m_tail ? "tail"
        : pack===parts.dragon_f_wings || pack===parts.dragon_m_wings ? "wings" : "mantle";
      back.scale.y=Math.min(1,legRatio);
    }
    if(heels){
      for(const leg of [rig.legLGroup,rig.legRGroup]){
        const shoe=new OutlinedVoxelPart(.21);
        shoe.box(0,-9.14,.43,3.01,1.46,3.75,0xf6f4ff);
        shoe.box(0,-9.71,.48,3.11,.41,3.88,0xb3a8d1);
        shoe.box(0,-7.72,0,2.87,.4,3.01,0xcbc0de);
        shoe.box(0,-8.87,2.25,.76,.69,.41,0xaea0d0);
        const boot=shoe.toGroup(style);
        boot.scale.y=legScale;
        leg.children[0].add(boot);
      }
    }
    if(prop==='cloud')attachCloud(rig,app);
    rig.hold=prepareGrip(rig,prop);
    if(['wine_glass','rice_bowl','obsidian_axe','lantern','blue_takeout','milk_tea'].includes(prop)){
      // Finger silhouettes move with the level palm, not the swinging sleeve.
      const grip=new OutlinedVoxelPart(.18);
      const skin=new T.Color(app.skin).getHex();
      if(prop==='lantern'||prop==='blue_takeout'){
        grip.box(0,-.16,.93,1.51,.85,.64,skin);
        grip.box(.56,.26,.82,.58,.57,.8,skin);
      }else if(prop==='milk_tea'){
        grip.box(-1.42,.05,1.41,.55,.86,1.79,skin);
        grip.box(.58,.35,1.34,.56,.69,1.23,skin);
      }else if(prop==='rice_bowl'){
        grip.box(-.24,.1,.99,1.94,.77,1.63,skin);
        grip.box(.6,.64,1.22,.48,.72,.85,skin);
      }else if(prop==='wine_glass'){
        grip.box(-.48,0,.82,1.27,.94,.82,skin);
        grip.box(-.64,.05,1.31,.89,.64,.45,skin);
      }else{
        grip.box(0,0,.92,1.65,1.27,.91,0x292532);
        grip.box(.51,.45,1.1,.72,.73,.6,0x423943);
      }
      rig.leftPropAnchor.add(grip.toGroup(style));
    }
    const face=FACE_SHAPES[app.faceShape]??FACE_SHAPES.chibi;
    if(app.reflection?.lineage==="whale" && app.outfit.customParts?.fins)
      attach(rig.headGroup.children[0],parts.whale_fins,app.outfit.hairColor??"#305adc").scale.set(face.widthScale,face.heightScale,1);
    if(fins)
      attach(rig.headGroup.children[0],fins,selection.finsColor??hairColor).scale.set(face.widthScale,face.heightScale,1);
    if(hair){
      const reach=(rig.hipY+rig.headGroup.position.y-1)/(app.stretch.headSize*face.heightScale);
      attach(rig.headGroup.children[0],hair,hairColor,reach).scale.set(face.widthScale,face.heightScale,1);
    }
    for(const piece of [coat,selection.extra]){
      if(!piece)continue;
      const coat=piece, layerColor=piece===selection.extra?piece.color:selection.layerColor;
      if(piece.boxes.some(row=>row[2]-row[5]/2 < -6))rig.longSkirt=true;
      const scale=rig.longSkirt ? Math.min(torsoScale,legRatio) : torsoScale;
      const reach=(rig.hipY-.65)/(app.stretch.height*scale);
      const outfit=attach(rig.torsoGroup.children[0],coat,layerColor,reach);
      outfit.userData.flex="hem";
      outfit.scale.y=scale;
      for(const arm of [rig.armLGroup,rig.armRGroup]){
        if(coat.sleeves?.length)attach(arm.children[0],{boxes:coat.sleeves},layerColor).scale.y=armScale;
        if(coat.drape?.length){
          const drop=attach(arm,{boxes:coat.drape},layerColor);
          drop.position.set(0,-6.2*armScale*app.stretch.armLength,-.55);
          drop.scale.set(app.stretch.armThick,app.stretch.height,app.stretch.armThick);
          (rig.drapes??=[]).push(drop);
        }
      }
    }
    rig.legLGroup.rotation.z=-.045;rig.legRGroup.rotation.z=.045;

    rig.atelier=true;
    updateAtelierPose(rig,0);
    if(rig.hold) fitCarryHeight(rig);
}

// Measure once at the palm. Short-legged builds may need a slightly higher
// resting arm; scale the whole attachment only if it still reaches the floor.
function fitCarryHeight(rig:VoxelHumanRig){
  const anchor=rig.leftPropAnchor;
  const palm=new T.Vector3();
  anchor.getWorldPosition(palm);
  const drop=palm.y-new T.Box3().setFromObject(anchor.children[0],true).min.y;
  const margin=.85;
  if(palm.y-drop>=margin)return;
  rig.gripLift=Math.min(.34,(drop+margin-palm.y)/4);
  updateAtelierPose(rig,0);
  anchor.getWorldPosition(palm);
  anchor.scale.setScalar(Math.min(1,(palm.y-margin)/drop));
}

export function buildDressedRig(app:Appearance,buildBase:(a:Appearance, longBack?:boolean)=>VoxelHumanRig){
  const o=app.outfit;
  const get=(key:string|undefined,slot:string)=>key&&Object.hasOwn(parts,key)&&parts[key].slot===slot?parts[key]:undefined;
  const custom=safePatterns(o.customParts);
  const hair=custom.hair??get(o.hairStyle,"hair"),coat=get(o.top,"layer");
  const hats=normalizeSlotList(o.headwear);
  const fins=custom.fins??(hats.includes("whale_fins")?parts.whale_fins:undefined);
  const bandana=hats.includes("moon_bandana");
  const mantles=[...normalizeSlotList(o.backAcc),...normalizeSlotList(o.tailAcc)]
    .flatMap(key=>get(key,"mantle")?[parts[key]]:[]);
  if(custom.mantle)mantles.push(custom.mantle);
  const heels=o.shoes==="cloud_heels";
  const prop=normalizeSlotList(o.handAcc)[0]??"none";
  if(!custom.layer&&!hair&&!coat&&!fins&&!bandana&&!mantles.length&&!heels&&!hasGrip(prop)&&prop!=="cloud"&&app.features.eyeStyle!=="sleepy")return buildBase(app);
  const outfit={...o};
  if(hair)outfit.hairStyle="none";
  if(fins)outfit.headwear=hats.filter(h=>h!=="whale_fins");
  if(heels)outfit.shoes="none";
  if(o.top==="cloud_gown")outfit.top="none";
  if(prop==="folding_fan"||prop==="cloud")outfit.handAcc="none";
  // A custom or atelier cut can hide a short tail even when the underlying style is bald.
  const longBack=hair?.boxes.some(([,x,y,z,w,h])=>z<-1 && Math.abs(x)-w/2<2 && y-h/2 < -4);
  const rig=buildBase({...app,outfit},longBack);
  dress(rig,app,{hair,coat,fins,bandana,mantles,prop,heels,
    extra:custom.layer,finsColor:custom.fins?.color,
    hairColor:custom.hair?.color??o.hairColor??hair?.color??"#305adc",layerColor:coat?.color??"#ffffff"});
  return rig;
}

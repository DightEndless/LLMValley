import test from "node:test";
import assert from "node:assert/strict";
import {starterAppearance} from "../client/modules/ui/title-appearance.ts";
import {selectCloth} from "../client/modules/ui/cloth-dye-control.ts";
import {createVoxelHumanRig} from "../client/modules/character/voxel-human.ts";
import {normalizeAppearance} from "../client/modules/character/voxel-system.ts";
import {fittedHair} from "../client/modules/character/hair-fit.ts";
import {originalDye} from "../client/modules/character/cloth-dye.ts";
import {applyWardrobeChange} from "../src/character/wardrobe-catalog.ts";
import {normalizeAppearance as stored} from "../src/character/appearance.ts";

function hasColor(group,channel){
  let found=false;
  group.traverse(o=>{
    const a=o.geometry?.attributes.color?.array;
    if(!a)return;
    for(let i=0;i<a.length;i+=3)if(a[i+channel]>.5 && a[i+1-channel]===0 && a[i+2]===0){found=true;break;}
  });
  return found;
}
test("everyday dyes reach torso, both sleeves or both trouser legs after save roundtrip",()=>{
  const tops="tshirt dress cardigan plaid_shirt hoodie overalls denim_jacket track_jacket casual_suit sweater".split(" ");
  const bottoms="shorts jeans cargo_pants pants skirt sport_shorts".split(" ");
  for(const [slot,ids] of [["top",tops],["bottom",bottoms]]){
    for(const id of ids){
      const look=starterAppearance();
      selectCloth(look.outfit,slot,id);
      for(const [i,color] of ["#ff0000","#00ff00"].entries()){
        const result=applyWardrobeChange(stored(look),{[slot+"Color"]:color});
        assert.ok(result.ok,id);
        const live=normalizeAppearance(JSON.parse(JSON.stringify(result.next)));
        assert.equal(live.outfit[slot+"Color"],color);
        const rig=createVoxelHumanRig(live);
        assert.ok(hasColor(rig.torsoGroup.children[0],i),id+" torso");
        const limbs=slot==="top"?[rig.armLGroup,rig.armRGroup]:[rig.legLGroup,rig.legRGroup];
        if(!["skirt","overalls"].includes(id))for(const limb of limbs)assert.ok(hasColor(limb,i),id);
      }
    }
  }
});
test("changing cuts restores fabric defaults; locked parts reject dye",()=>{
  const a=starterAppearance();
  selectCloth(a.outfit,"top","hoodie");
  assert.equal(a.outfit.topColor,"#5c7394");
  a.outfit.topColor="#dd9966";
  selectCloth(a.outfit,"top","hoodie");
  assert.equal(a.outfit.topColor,"#dd9966");
  assert.equal(normalizeAppearance({outfit:{top:"hoodie"}}).outfit.topColor,"#5c7394");
  assert.equal(originalDye("top","maid_dress"),undefined);
  for(const args of [{topColor:"pink"},{top:"maid_dress",topColor:"#eeeeee"},{bottom:"none",bottomColor:"#abcdef"}]){
    assert.equal(applyWardrobeChange(stored(a),args).ok,false);
  }
});
test("back locks part below the nape, hat hides crown, unequipping restores all boxes",()=>{
  const a=starterAppearance(),boxes=[];
  const writer={box(...args){boxes.push(args);return this;}};
  const draw=()=>fittedHair(writer,a,10,9.6);
  assert.equal(draw(),writer);
  Object.assign(a.outfit,{backAcc:["backpack","wings"],headwear:["beret"]});
  draw().box(0,0,-5,10,16,2,0xffffff);
  assert.ok(boxes.some(([x,y])=>x<0&&y<0));
  assert.ok(boxes.some(([x,y])=>x>0&&y<0));
  for(const [x,y,,w,h] of boxes)if(y+h/2<=-1.64)assert.ok(Math.abs(x)-w/2>3);
  boxes.length=0;
  draw().box(0,12,0,1,1,1,0xffffff);
  assert.equal(boxes.length,0);
  a.outfit.backAcc=[];a.outfit.headwear=[];
  assert.equal(draw(),writer);
});

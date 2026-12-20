import test from 'node:test';
import assert from 'node:assert/strict';
import {createBaseHumanRig as createVoxelHumanRig} from '../client/modules/character/voxel-human.ts';
import {starterAppearance} from './legacy.ts';
import {STRETCH_PRESETS} from '../client/modules/character/skeleton.ts';
import {Vector3,Box3} from '../client/vendor/three.module.min.js';
import {attachCloud,foldingFan} from './details.js';
import {prepareGrip,pose} from './pose.js';

for(const prop of ['rice_bowl','wine_glass','obsidian_axe','none','book','silver_grimoire','magic_cards','coffee_cup','silver_flute','star_guitar','folding_fan','longsword']){
  test(prop+' / gait across body types',()=>{
    for(const stretch of Object.values(STRETCH_PRESETS)){
      const app=starterAppearance('whale_f');
      app.stretch={...stretch};
      app.outfit.handAcc=prop==='folding_fan'?'none':prop;
      const rig=createVoxelHumanRig(app);
      if(prop==='folding_fan')rig.leftPropAnchor.add(foldingFan());
      const hold=prepareGrip(rig,prop);
      rig.root.rotation.y=.78;
      for(const stride of [-1,-.5,0,.5,1]){
        pose(rig,hold,stride);
        rig.root.updateMatrixWorld(true);
        if(prop==='none'){
          assert.equal(rig.armLGroup.rotation.x,stride*.52);
          continue;
        }
        const item=rig.leftPropAnchor.children[0];
        const up=new Vector3(0,1,0).transformDirection(item.matrixWorld);
        if(prop==='obsidian_axe'){
          assert.ok(up.y>.9&&up.y<.98);
          assert.ok(new Box3().setFromObject(item,true).min.y>0);
        }else if(['rice_bowl','wine_glass','coffee_cup','book','silver_grimoire'].includes(prop)){
          assert.ok(Math.abs(up.y-1)<1e-6);
        }
        assert.ok(new Box3().setFromObject(item,true).min.y>0);
        assert.ok(Math.abs(rig.armLGroup.rotation.x)<.6);
        assert.ok(rig.armLGroup.rotation.x<0);
      }
    }
  });
}

test('white dragon / tool action leaves cloud in place',()=>{
  const app=starterAppearance('dragon_f');
  app.outfit.handAcc='none';
  const rig=createVoxelHumanRig(app);
  attachCloud(rig,app);
  pose(rig,null,0);
  assert.equal(rig.toolAnchor.visible,false);
  const spark=rig.cloud.children[0];
  const start=spark.getWorldPosition(new Vector3());
  const tool=rig.toolAnchor.getWorldPosition(new Vector3());
  for(const phase of [-1,0,1]){
    pose(rig,null,0,phase);
    assert.equal(rig.toolAnchor.visible,true);
    assert.ok(rig.toolAnchor.getWorldPosition(new Vector3()).distanceTo(tool)>1);
    assert.ok(spark.getWorldPosition(new Vector3()).distanceTo(start)<1e-6);
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../vendor/three.module.min.js";
import { starterAppearance } from "../ui/title-appearance.ts";
import { bindLocomotion, gaitFor } from "./human-motion.ts";
import { createVoxelHumanRig } from "./voxel-human.ts";
import { RESIDENT_PRESETS } from "./resident-presets.ts";

test("全预设：收步、急转与坐姿切换，服饰不增加网格，身体和描边共用骨架", () => {
  for(const {id} of RESIDENT_PRESETS) {
    const app = starterAppearance(id);
    const rig = createVoxelHumanRig(app);
    const meshes = () => rig.root.getObjectsByProperty("isMesh",true).length;
    const before = meshes();
    const m = bindLocomotion(rig,gaitFor(app,rig));
    assert.equal(meshes(),before,id);
    const host = new T.Group();
    host.add(rig.root);
    host.position.y=.08;
    host.rotation.x=-(app.tiltDeg ?? 12)*Math.PI/180;
    rig.root.scale.setScalar(app.worldHeight/rig.totalHeightVoxels);
    for(let i=0;i<36;i++) {
      host.rotation.y=Math.sin(i/8)*3;
      m.advance(.05,i/20,i<18 ? .4 : 0,Math.sin(i/5),0,.4);
      host.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(rig.torsoGroup,true);
      assert.ok(box.min.y>=0,id+" "+box.min.y);
    }
    rig.root.traverse(o=>{
      if (!(o instanceof T.SkinnedMesh)) return;
      const peer = o.parent!.children.find(s=>s!==o && s instanceof T.SkinnedMesh);
      if(peer instanceof T.SkinnedMesh) assert.equal(o.skeleton,peer.skeleton,id);
    });
    const lap=rig.root.getObjectByName("follow:lap");
    if(lap) {
      m.life(2,1,false);
      assert.ok(lap.rotation.x< -1);
      m.advance(.05,2.1,0,0,0,0);
      m.life(2.1,0,false);
      assert.ok(Math.abs(lap.rotation.x)<.1);
    }
    m.dispose();
  }
});

test("尾巴与耳鳍从转身回落；龙翼对称，垂袖跟随手肘", () => {
  for(const id of ["dragon_f","whale_f","starcat_f","fox_f","porcelain_f"] as const) {
    const app=starterAppearance(id);
    const rig=createVoxelHumanRig(app);
    const m=bindLocomotion(rig,gaitFor(app,rig));
    const joint=(part:string)=>rig.root.getObjectByName("follow:"+part)!;
    m.advance(.04,0,0,0,0,0);
    m.advance(.04,.04,0,1,0,0);
    m.advance(.04,.08,0,0,0,0);
    if(id==="dragon_f") {
      assert.ok(joint("wingLeft").rotation.z*joint("wingRight").rotation.z<0);
      assert.equal(rig.drapes?.length,2);
      for(const d of rig.drapes!) assert.equal(d.parent!.name,"elbow");
    }
    if(id==="whale_f") assert.ok(joint("finLeft").rotation.z*joint("finRight").rotation.z<0);
    const moving=joint(id==="porcelain_f"?"tassel":"tail");
    const angle=moving.rotation.z;
    m.advance(.04,.12,0,0,0,0);
    assert.notEqual(moving.rotation.z,angle);
    m.dispose();
  }
});

test("自制长发、外搭、垂袖、背饰与耳饰不需要新增字段", () => {
  const app=starterAppearance("basic_tee");
  app.voxelStyle="clean";
  app.outfit.customParts={
    hair:{slot:"hair",name:"长发",color:"#353867",boxes:[["base",0,-4,-5,7,10,2]]},
    layer:{slot:"layer",name:"长衣",color:"#405677",boxes:[["base",0,-3,0,8,9,6]],drape:[["shade",0,-2,0,2,5,2]]},
    mantle:{slot:"mantle",name:"披风",color:"#273552",boxes:[["base",0,1,-4,8,9,2]]},
    fins:{slot:"fins",name:"耳羽",color:"#486099",boxes:[["base",6,4,0,4,1,1,"mirror"]]},
  };
  const rig=createVoxelHumanRig(app);
  const m=bindLocomotion(rig,gaitFor(app,rig));
  for(const name of ["hair","lap","hem","mantle","finLeft","finRight"]) {
    assert.ok(rig.root.getObjectByName("follow:"+name),name);
  }
  assert.equal(rig.drapes?.length,2);
  m.dispose();
});

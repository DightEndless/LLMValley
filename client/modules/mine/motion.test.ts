import assert from "node:assert/strict";
import { test } from "node:test";
import { battleContacts, contactTime, beats, minePose, encounterSeconds } from "./motion.ts";
test("围观节奏区分速胜、苦战、首领并保留海龙专用镜头",()=>{
  assert.equal(encounterSeconds("root_serpent",true,[0]),3.4);
  assert.equal(encounterSeconds("root_serpent",true,[0,18]),5.1);
  assert.equal(encounterSeconds("root_serpent",false,[1]),5.1);
  assert.equal(encounterSeconds("root_serpent",true,[0],6),5.1);
  assert.equal(encounterSeconds("boss_ancient_stag",true,[0]),6.6);
  assert.equal(encounterSeconds("chimney_wild",true,[40]),5.1);
});
import { DEMO_MINE_REPORTS, MinePlaybackScene } from "./scene.ts";
import { defaultAppearance } from "../character/skeleton.ts";
import { createVoxelOrcaRig, createVoxelCrabRig } from "../character/voxel-mascots.ts";
import { mascotPose } from "../character/mascot-motion.ts";

test("交锋、反击、胜负与复苏分开取样", () => {
  const step = {kind:"boss",label:"首领",hpDelta:-9} as const;
  const peak = minePose(step,beats.first,true);
  assert.equal(peak.strike,1);
  assert.equal(peak.counter,0);
  const hurt = minePose(step,peak.hpAt,true);
  assert.ok(hurt.recoil>0 && hurt.counter>0);
  assert.equal(minePose({...step,hpDelta:0},peak.hpAt,true).recoil,0);
  assert.equal(minePose(step,beats.finish,false).finish,0);
  assert.equal(minePose(step,1,false).vanish,0);
  assert.equal(minePose(step,1,true).vanish,1);
  const lost = minePose(step,1,false);
  const revival = {kind:"loot",label:"复苏",hpDelta:50} as const;
  assert.equal(lost.down,minePose(revival,0,false).down);
  assert.equal(minePose(revival,1,false).down,0);
});

test("三种体型在六个场景切换、重播、变速时仅保留当前动作组", () => {
  const scene = new MinePlaybackScene();
  for (const [i,report] of Object.values(DEMO_MINE_REPORTS).entries()) {
    const body = (["human","orca","crab"] as const)[i%3]!;
    scene.loadReport(report,{...defaultAppearance(),body});
    scene.setSpeedMul(1);
    for (let n=0;n<50;n++) scene.update(.04,n*.04);
    assert.equal(scene.getHudState().currentHp,report.hpBefore);
    scene.setSpeedMul(2);
    for (let n=0;n<7;n++) scene.update(.04,2+n*.04);
    const key = "mine:pulse:"+body;
    assert.ok(scene.group.getObjectByName(key)?.visible);
    assert.equal(scene.getHudState().stepIndex,2);
    scene.setSpeedMul(1);
    scene.update(.016,2.3);
    assert.ok(scene.group.getObjectByName(key)?.visible);
    scene.replay();
    assert.equal(scene.group.getObjectsByProperty("name",key).length,1);
    assert.equal(scene.group.getObjectByName(key)?.visible,false);
    assert.equal(scene.getHudState().stepIndex,1);
  }
  scene.dispose();
});

test("虎鲸尾鳍跟随蓄力，小蟹交替迈步，收势还原", () => {
  const orca = createVoxelOrcaRig({...defaultAppearance(),body:"orca"});
  const crab = createVoxelCrabRig({...defaultAppearance(),body:"crab"});
  mascotPose(orca,false,true,0,1,1);
  const tail = orca.orcaTail!.rotation.z;
  mascotPose(orca,false,true,0,1,0,1);
  assert.ok(orca.orcaTail!.rotation.z < tail-1);
  mascotPose(crab,true,false,1,1);
  assert.ok(crab.legsA!.position.y>crab.legsB!.position.y);
  mascotPose(crab,true,false,4,1);
  assert.ok(crab.legsB!.position.y>crab.legsA!.position.y);
  mascotPose(crab,false,true,0,1,0,1);
  assert.ok(crab.armR!.scale.x>1);
  mascotPose(crab,false,false,0,1);
  assert.equal(crab.armR!.scale.x,1);
  assert.equal(crab.legsB!.position.y,0);
});

test("人形仅在遭遇时显示一把剑，离场和特殊形态不残留", () => {
  const scene = new MinePlaybackScene();
  // No damage numbers or loot sprites: this test runs without a DOM.
  const demo = DEMO_MINE_REPORTS.shallow;
  const report = {...demo, playback:demo.playback.filter(s=>s.kind!=="loot").map(s=>({...s,hpDelta:0}))};
  scene.loadReport(report, {...defaultAppearance(),body:"human"});
  const blade = scene.group.getObjectByName("mine:blade");
  assert.ok(blade && !blade.visible);
  const shown = new Set<string>();
  for(let i=0;i<320;i++){
    scene.update(.04,i*.04);
    const step=report.playback[scene.getHudState().stepIndex-1]!;
    if (blade.visible) shown.add(step.kind);
  }
  assert.deepEqual([...shown],["combat","boss"]);
  assert.equal(blade.visible,false);
  scene.loadReport(report, {...defaultAppearance(),body:"crab"});
  assert.equal(scene.group.getObjectByName("mine:blade"),undefined);
  scene.dispose();
});

test("围观顿帧只作用于实际接触，连击不推迟反击和收尾",()=>{
  const safe={totalHpLost:0},down={totalHpLost:10,fainted:true};
  assert.deepEqual(battleContacts([safe],false).map(h=>h.kind),["open"]);
  const hits=battleContacts([down,safe,safe],true);
  assert.deepEqual(hits.map(h=>h.kind),["open","open","open","counter","finish","finish"]);
  assert.equal(hits[4]!.slot,1);
  for(const h of hits){
    assert.equal(contactTime(h.at+.03,hits),h.hold?h.at:h.at+.03);
    assert.equal(contactTime(h.at+.14,hits),h.at+.14);
  }
  for(let t=0;t<5.1;t+=.005)assert.ok(contactTime(t,hits)<=contactTime(t+.005,hits));
  assert.equal(contactTime(5.1,hits),5.1);
});

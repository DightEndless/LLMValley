const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {prepare,preferences,bounds}=require("./profile.cjs");
function profile(){return fs.mkdtempSync(join(tmpdir(),"valley-test-"));}
test("upgrade copies JSON once and preserves originals",()=>{
  const dir=profile();
  prepare(dir,"1");
  const saves=join(dir,"saves");
  fs.mkdirSync(saves);
  fs.writeFileSync(join(saves,"town.json"),"{}");
  fs.writeFileSync(join(saves,"town.tmp"),"partial");
  prepare(dir,"2");
  prepare(dir,"2");
  const backups=join(dir,"backups");
  const names=fs.readdirSync(backups);
  assert.equal(names.length,1);
  assert.deepEqual(fs.readdirSync(join(backups,names[0])),["town.json"]);
  for(const path of [saves,join(backups,names[0])])assert.equal(fs.readFileSync(join(path,"town.json"),"utf8"),"{}");
});
test("failed backup does not advance version",()=>{
  const dir=profile();
  prepare(dir,"1");
  fs.mkdirSync(join(dir,"saves"));
  fs.writeFileSync(join(dir,"saves","town.json"),"{}");
  fs.writeFileSync(join(dir,"backups"),"blocked");
  assert.throws(()=>prepare(dir,"2"));
  assert.equal(fs.readFileSync(join(dir,"last-version.txt"),"utf8"),"1");
});
test("restore preferences and fit disconnected monitor to smaller screen",()=>{
  const dir=profile();
  const rect={x:2000,y:-5,width:1400,height:900};
  preferences(dir).update({bounds:rect,close:"background",maximized:true});
  const prefs=preferences(dir);
  assert.deepEqual(prefs.state,{bounds:rect,close:"background",maximized:true});
  prefs.update({close:null});
  assert.equal(preferences(dir).state.close,null);
  const workArea={x:0,y:25,width:1024,height:720};
  assert.deepEqual(bounds(rect,{getDisplayMatching:()=>({workArea})}),workArea);
});

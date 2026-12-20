import {createPier} from "./pier.ts";
import {careProps} from "./care.ts";
import {valleyAir,type Climate} from "./climate.ts";
import {createVoxelOrcaRig} from "../../client/modules/character/voxel-mascots.ts";
import {mascotPose} from "../../client/modules/character/mascot-motion.ts";
import {normalizeSlotList} from "../../client/modules/character/skeleton.ts";
import {updateDrapes} from "../../client/modules/character/atelier-pose.ts";
import {restMesh,biteAt,mealPose} from "../../client/modules/character/life-motion.ts";
import {dailyScene} from "./daily.ts";
import {phonePose} from "../../client/modules/character/phone-motion.ts";
import {workPhase,workPose} from "../../client/modules/character/work-motion.ts";
import {normalizeAppearance} from "../../client/modules/character/voxel-system.ts";
import * as T from "../../client/vendor/three.module.min.js";
import {createTownDraft,serializeTownDraft,applyPresetTemplate} from "../../client/modules/ui/town-draft.ts";
import {createVoxelHumanRig} from "../../client/modules/character/voxel-human.ts";
import {bindLocomotion,gaitFor} from "../../client/modules/character/human-motion.ts";
import {socialPose} from "../../client/modules/character/social-motion.ts";

const bridge=(window as any).chrome.webview;
const draft=createTownDraft("companion-preview");
draft.residents[0]=applyPresetTemplate(draft.residents[0],(window as any).previewDragon?"dragon_f":"whale_f");
draft.residents[0].name="小深";
const resident=serializeTownDraft(draft).residents[0];
const saved=(window as any).valleyAppearance;
if(saved) resident.appearance=normalizeAppearance(saved) as typeof resident.appearance;
let rig=createVoxelHumanRig(resident.appearance);
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,stencil:true,powerPreference:"low-power"});
const gl=renderer.getContext();
let pixels:Uint8Array, words:Uint32Array;
bridge.addEventListener("sharedbufferreceived",(event:any)=>{
  if(pixels) bridge.releaseBuffer(pixels.buffer);
  pixels=new Uint8Array(event.getBuffer());
  words=new Uint32Array(pixels.buffer);
  renderer.setSize(event.additionalData,event.additionalData,false);
  bridge.postMessage("mapped");
});
const scene=new T.Scene();
const care=careProps(scene);
const key=new T.DirectionalLight(0xfff4dd,1.18);
const atmosphere=valleyAir(scene,key);
let climate:(Climate & {mealId?:string})|null=null;
key.position.set(-4,8,10);
const rim=new T.DirectionalLight(0xbdeaff,1.25);
rim.position.set(5,4,-5);
scene.add(rig.root,key,rim,new T.HemisphereLight(0xfffaff,0xe7e2ff,1.58));
let motion=bindLocomotion(rig,gaitFor(resident.appearance,rig));
motion.advance(0,0,0,0,0,.3);
const bounds=new T.Box3().setFromObject(rig.root);
let h=bounds.max.y-bounds.min.y;
const pier=createPier();
scene.add(pier.root);
const stool=restMesh("stool");
stool.rotation.y=-.34;
stool.position.set(0,bounds.min.y,-h*.038);
scene.add(stool);
function createEntranceDoor(){
  const root=new T.Group();
  const unit=new T.BoxGeometry();
  const make=(w:number,hh:number,d:number,color:number,basic=false)=>{
    const mat=basic?new T.MeshBasicMaterial({color}):new T.MeshLambertMaterial({color});
    const m=new T.Mesh(unit,mat);
    m.scale.set(w,hh,d);
    return m;
  };
  const add=(parent:T.Object3D,x:number,y:number,z:number,w:number,hh:number,d:number,color:number,basic=false)=>{
    const m=make(w,hh,d,color,basic);
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  };
  const oak=0x5a351f, cedar=0x9d6238, groove=0x784828, plaster=0xefe2c6, stone=0x8d887e, stoneHi=0xa8a398;
  const roof=0x7c4126, roofHi=0x965334, iron=0x383c44, brass=0xffd268, warmLight=0xffe9ab;
  // Stone doorstep + cozy welcome mat
  add(root,0,.025,.08,.96,.05,.32,stone);
  add(root,0,.052,.07,.86,.024,.26,stoneHi);
  add(root,0,.068,.16,.50,.014,.16,0xc89558);
  add(root,0,.072,.16,.42,.01,.10,0xae7940);
  // Warm cottage interior glow & floor light spill
  const glow=add(root,0,.64,-.045,.60,1.18,.04,warmLight,true);
  const spillMat=new T.MeshBasicMaterial({color:0xfff1c4,transparent:true,opacity:0});
  const spill=new T.Mesh(unit,spillMat);
  spill.scale.set(.56,.008,.34);
  spill.position.set(0,.078,.19);
  root.add(spill);
  // Plaster cottage wall surround + heavy oak frame posts + lintel
  add(root,-.40,.66,-.02,.10,1.24,.10,plaster);
  add(root,.40,.66,-.02,.10,1.24,.10,plaster);
  add(root,-.33,.66,0,.09,1.26,.13,oak);
  add(root,.33,.66,0,.09,1.26,.13,oak);
  add(root,0,1.27,0,.92,.10,.15,oak);
  // Stepped wooden shingle awning eaves above lintel
  add(root,0,1.35,.04,1.02,.07,.24,roof);
  add(root,0,1.41,.01,.92,.06,.18,roofHi);
  // Hanging porch lantern on right post
  add(root,.41,1.12,.08,.07,.025,.07,iron);
  add(root,.41,1.04,.10,.075,.10,.075,warmLight,true);
  add(root,.41,1.095,.10,.095,.02,.095,iron);
  add(root,.41,.985,.10,.09,.02,.09,iron);
  // Hinged panelled cottage door leaf (pivots on left jamb, swings outward toward +Z)
  const pivot=new T.Group();
  pivot.position.set(-.285,0,.025);
  root.add(pivot);
  add(pivot,.285,.64,0,.57,1.16,.055,cedar);
  // Vertical plank grooves
  for(const px of [.14,.285,.43]) add(pivot,px,.64,0,.016,1.14,.062,groove);
  // Lower raised wood panel
  add(pivot,.285,.31,0,.43,.38,.07,groove);
  add(pivot,.285,.31,0,.36,.30,.078,cedar);
  // Upper 4-pane glowing window with mullions
  add(pivot,.285,.90,0,.38,.36,.068,oak);
  add(pivot,.285,.90,0,.32,.30,.074,warmLight,true);
  add(pivot,.285,.90,0,.34,.028,.08,oak);
  add(pivot,.285,.90,0,.028,.32,.08,oak);
  // Iron strap hinges on left edge + brass doorknob with backplate on right
  for(const hy of [.26,1.02]) add(pivot,.06,hy,.03,.11,.035,.018,iron);
  add(pivot,.495,.59,.032,.045,.11,.015,iron);
  add(pivot,.495,.58,.055,.055,.055,.055,brass);
  root.position.set(0,bounds.min.y,-h*.28);
  root.scale.setScalar(.001);
  scene.add(root);
  return {root,pivot,glow,spillMat};
}
const entranceDoor=createEntranceDoor();
let enterClock=0;
let prevEnterZ=-h*.28;
let half=h*.68;
const camera=new T.OrthographicCamera(-half,half,half,-half,.01,h*10);
const y=bounds.min.y+half*.966;
camera.position.set(0,y+h*.64,h*4);
camera.lookAt(0,y,0);
let seated=false;
let activity="", started=0;
let mealId:string|undefined;
let daily:ReturnType<typeof dailyScene>|undefined;
let open=0, requested="";
let zoom=.68, focus=.68*.966, azimuth=0, altitude=.64, offset=0;
let sit=0, facing=-.34, previousTravel=0;

let reaction=-10, last=0, lift=0, sway=0, speed=0;
let cue="",cueScene="",look=0,aim=0;
let side=0,speaker=false,nextSide=0,nextSpeaker=false;
// Locomotion writes a fresh pose every frame. Layer gestures on its joints.
function bindGestures(){
  const joint=(name:string)=>rig.root.getObjectByName("follow:"+name);
  const sides=[-1,1].map(sign=>{
    const side=sign<0?"Left":"Right";
    return {sign,fin:joint("fin"+side),wing:joint("wing"+side)};
  });
  const tail=joint("tail");
  const app=resident.appearance;
  const lineage=app.reflection?.lineage;
  const whale=lineage ? lineage==="whale" :
    rig.tailKind==="whale" && normalizeSlotList(app.outfit.headwear).includes("whale_fins");
  const orca=whale?createVoxelOrcaRig(app):undefined;
  const prop=normalizeSlotList(app.outfit.handAcc)[0];
  const read=prop==="book" || prop==="silver_grimoire";
  const drink=prop==="coffee_cup" || prop==="milk_tea";
  let idle=0;
  if(orca){
    rig.root.add(orca.root);
    orca.root.visible=false;
  }
  return (t:number,u:number,rest:number,dt:number)=>{
    const hello=Math.sin(Math.PI*u)**2;
    idle=rest && u===1 ? idle+dt : 0;
    const beat=idle%10;
    const stretch=Math.max(0,Math.sin(t*.85))**10*rest;
    for(const {sign,fin,wing} of sides){
      const flick=Math.max(0,Math.sin(t*1.35+sign*.12))**38*rest;
      if(fin)fin.rotation.z+=sign*(.32*flick+hello*(.25+.14*Math.sin(13*u)));
      if(wing){
        wing.rotation.z+=sign*(.23*stretch+.32*hello);
        wing.rotation.y-=sign*(.18*stretch+.24*hello);
      }
    }
    if(tail && rig.tailKind==="fox"){
      tail.rotation.y+=.43*stretch+.55*hello*Math.sin(10*u);
      tail.rotation.x+=.23*stretch+.31*hello;
    }
    if(tail && rig.tailKind==="cat"){
      tail.rotation.y+=.36*stretch+.46*hello*Math.sin(11*u);
      tail.rotation.z+=.22*hello;
    }
    const amount=T.MathUtils.smoothstep(beat,2,2.65)*(1-T.MathUtils.smoothstep(beat,4,4.65));
    if(amount && rig.leftPropAnchor.children.length && (read||drink||prop==="folding_fan")){
      const arm=rig.armLGroup.rotation;
      const palm=rig.leftPropAnchor;
      if(prop==="folding_fan"){
        arm.x-=amount*(.37+.075*Math.sin(beat*12));
        palm.rotateX(amount*(.24+.24*Math.sin(beat*12+.6)));
      }else{
        const raise=read ? .94 : prop==="milk_tea" ? 1.14 : 1.28;
        arm.x-=raise*amount;
        arm.z+=(read ? .5 : .75)*amount;
        arm.y+=.14*amount;
        palm.rotateX(amount*(raise+(read ? -.48 : prop==="milk_tea" ? 0 : .22)));
        rig.headGroup.rotation.x+=amount*(read ? .33 : .22);
        rig.headGroup.rotation.y-=amount*(read?.32+.07*Math.sin(beat*7):.18);
      }
      updateDrapes(rig);
    }
    if(orca){
      orca.root.visible=hello>.001;
      if(!orca.root.visible)return;
      const unit=h/rig.root.scale.y;
      orca.root.scale.setScalar(unit*.011*Math.min(1,hello*4));
      orca.root.position.set(unit*(.43+.10*hello),unit*(.33+.32*hello),unit*.12);
      orca.root.rotation.set(0,-facing,.25*Math.sin(2*Math.PI*u));
      mascotPose(orca,true,false,u*13,t);
    }
  };
}
let gestures=bindGestures();
// Resolve on press, before the native double-click delay or a change in pose.
let picked="",part="";
function pick([x,y,w,height]:number[]){
  const ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(2*(x+.5)/w-1,1-2*(y+.5)/height),camera);
  const meshes:T.Mesh[]=[];
  rig.root.traverseVisible(o=>{
    if(o instanceof T.SkinnedMesh)o.boundingSphere=null;
    if(o instanceof T.Mesh)meshes.push(o);
  });
  const hit=ray.intersectObjects(meshes,false)[0];
  if(!hit?.face)return "";
  const mesh=hit.object;
  if(mesh instanceof T.SkinnedMesh){
    const {skinIndex,skinWeight}=mesh.geometry.attributes;
    for(const i of [hit.face.a,hit.face.b,hit.face.c]){
      const name=mesh.skeleton.bones[skinIndex.getY(i)]?.name;
      if(skinWeight.getY(i)>0 && /^follow:(fin|wing|tail)/.test(name))return name;
    }
  }
  for(let o:T.Object3D|null=mesh;o;o=o.parent){
    if(o===rig.headGroup)return rig.headGroup.worldToLocal(hit.point).y>5?"pat":"poke";
  }
  return "touch";
}
bridge.addEventListener("message",({data}:any)=>{
  if(typeof data==="object"){
    if("pick" in data){picked=pick(data.pick);return;}
    if("look" in data){aim=data.look/10;return;}
    if("climate" in data){climate=data.climate;return;}
    daily?.dispose();
    daily=undefined;
    activity="";
    open=0;
    motion.dispose();
    scene.remove(rig.root);
    rig.root.traverse((o:any)=>{
      if(!o.isMesh)return;
      o.geometry.dispose();
      for(const m of [o.material].flat())m.dispose();
    });
    resident.appearance=normalizeAppearance(data.appearance) as typeof resident.appearance;
    rig=createVoxelHumanRig(resident.appearance);
    scene.add(rig.root);
    motion=bindLocomotion(rig,gaitFor(resident.appearance,rig));
    motion.advance(0,0,0,0,0,.3);
    bounds.setFromObject(rig.root);
    h=bounds.max.y-bounds.min.y;
    half=h*.68;
    gestures=bindGestures();
    picked=part="";
    reaction=-10;
    stool.position.set(0,bounds.min.y,-h*.038);
    camera.far=h*10;
    return;
  }
  const t=performance.now()/1000;
  const canGreet=!daily || activity==="shop" || activity==="talk";
  const tapped=data.startsWith("react:")||data==="touch"||data==="pat";
  if(tapped){
    reaction=t;cue=data.split(":").pop();cueScene=activity;
    if(cue==="pick"){
      part=picked;
      picked="";
      cue=part.startsWith("follow:")?"flick":part;
      if(!cue)reaction=-10;
      if(cue==="pat"||cue==="touch")bridge.postMessage("hit:"+cue);
    }
  }
  if(data.startsWith("drag:") || activity!==cueScene){reaction=-10;cue="";}
  const pat=cue==="pat"||cue==="hug"||cue==="rub";
  const u=Math.min(1,(t-reaction)/1.3);

  const held=data.startsWith("drag:");
  const dt=Math.min(.05,t-last);
  last=t;
  if(held) enterClock=2.65;
  else if(enterClock<2.65) enterClock=Math.min(2.65,enterClock+dt);
  const entering=enterClock<1.95;
  if(!tapped){
    const [scene,slot,role]=data.split(":");
    requested=entering || /^(idle|sit|drag:|walk:)/.test(data)?"":scene;
    nextSide=slot==="left"?1:slot==="right"?-1:0;
    nextSpeaker=(role??slot)==="out";
  }
  // Reverse in place if the resident changes plans before the scenery folds away.
  if(requested!==activity || nextSide!==side) open=held?0:Math.max(0,open-dt/.26);
  else if(daily) open=Math.min(1,open+dt/.38);
  if(open===0)side=nextSide;
  if(requested===activity || open===0)speaker=nextSpeaker;
  const nextMeal=requested==="eat"?climate?.mealId:undefined;
  if((requested!==activity && open===0) || (requested===activity && nextMeal!==mealId)){
    mealId=nextMeal;
    daily?.dispose();
    activity=requested;
    started=t;
    daily=activity?dailyScene(activity,rig,mealId):undefined;
    if(daily)scene.add(daily.root);
  }
  const reveal=T.MathUtils.smoothstep(open,0,1);
  const elapsed=t-started;
  const fishing=activity==="fish",sleep=activity==="sleep",eat=activity==="eat",write=activity==="journal",watchTv=activity==="tv",cooking=activity==="cook";
  const kind=reveal>.15?daily?.kind:undefined;
  const phase=kind?workPhase(kind,elapsed):0;
  const work=kind?workPose(kind,phase):undefined;
  pier.root.visible=fishing && open>0;
  const blend=1-Math.exp(-(held?23:10)*dt);
  const shot=daily && open>.38 ? activity : requested;
  const bed=shot==="sleep";
  const umbrella=cue==="umbrella" && t-reaction<10;
  zoom+=((umbrella?.95:!shot ? .68 : shot==="fish" ? .91 : shot==="shop" ? .85 : .8)-zoom)*blend;
  focus+=((!shot ? .68*.966 : bed ? .31 : .42)-focus)*blend;
  azimuth+=((!shot||side ? 0 : bed ? 1 : 1.83)-azimuth)*blend;
  altitude+=((!shot ? .64 : bed ? 3 : 2.23)-altitude)*blend;
  offset+=((side ? side*(shot==="fish"?.29:.46) : shot ? -.26 : 0)-offset)*blend;
  const span=h*zoom,center=bounds.min.y+h*focus;
  camera.left=camera.bottom=-span;
  camera.right=camera.top=span;
  camera.position.set(h*azimuth,center+h*altitude,h*4);
  camera.lookAt(0,center,0);
  camera.updateProjectionMatrix();
  const recline=sleep?T.MathUtils.smoothstep(open,.32,1):0;
  const angle=recline*Math.PI/2;
  // Rotate around the middle of the body, not around the feet.
  const pivot=bounds.min.y+.49*h;
  let enterZ=0, enterStep=0, enterPush=0, enterLook=0;
  if(enterClock<2.65){
    const appear=T.MathUtils.smoothstep(enterClock,0,.40);
    const bounce=appear<1 ? appear*(1+.10*Math.sin(appear*Math.PI)) : 1;
    const vanish=1-T.MathUtils.smoothstep(enterClock,2.12,2.62);
    const doorScale=Math.max(.001,h*bounce*vanish);
    entranceDoor.root.visible=vanish>.01;
    entranceDoor.root.position.set(0,bounds.min.y,-h*.28);
    entranceDoor.root.scale.setScalar(doorScale);
    const swingOpen=T.MathUtils.smoothstep(enterClock,.38,.92);
    const swingClose=1-T.MathUtils.smoothstep(enterClock,1.65,2.12);
    const openAmt=swingOpen*swingClose;
    entranceDoor.pivot.rotation.y=-1.95*openAmt;
    entranceDoor.glow.visible=openAmt>.03;
    entranceDoor.spillMat.opacity=.48*openAmt*vanish;
    const walkOut=T.MathUtils.smoothstep(enterClock,.78,1.72);
    enterZ=T.MathUtils.lerp(-h*.30,0,walkOut);
    enterStep=Math.max(0,enterZ-prevEnterZ)/Math.max(.001,rig.root.scale.y);
    prevEnterZ=enterZ;
    rig.root.visible=enterClock>=.46;
    const emergScale=T.MathUtils.smoothstep(enterClock,.46,.80);
    rig.root.scale.setScalar(Math.max(.001,emergScale));
    enterPush=Math.sin(T.MathUtils.smoothstep(enterClock,.46,.94)*Math.PI);
    enterLook=Math.sin(T.MathUtils.smoothstep(enterClock,1.65,2.25)*Math.PI)*.28;
  }else{
    entranceDoor.root.visible=false;
    rig.root.visible=true;
    rig.root.scale.setScalar(1);
    prevEnterZ=0;
  }
  rig.root.position.set(h*(offset*(1-recline)+.49*Math.sin(angle)),
    (bounds.min.y+.35*h)*recline+pivot*(recline-1+Math.cos(angle)),enterZ);
  const spread=sleep?T.MathUtils.smoothstep(open,0,.55):reveal;
  const size=h*Math.max(.001,spread);
  const anchorX=h*(offset*(1-spread)+side*(fishing?.61:.59)*spread);
  if(daily){
    daily.root.visible=open>0;
    daily.root.position.set(anchorX,bounds.min.y,0);
    daily.root.scale.setScalar(size);
  }
  lift+=((held?1:0)-lift)*(1-Math.exp(-17*dt));
  const target=held ? T.MathUtils.clamp(-Number(data.slice(5))*.018,-.48,.48) : 0;
  speed+=(120*(target-sway)-12*speed)*dt;
  sway+=speed*dt;
  const walking=data.startsWith("walk:");
  const [,dir,travel]=data.split(":");
  const ease=1-Math.exp(-9*dt);
  if(!tapped && (u===1 || data!=="idle")) seated=data==="sit"||requested==="eat"||requested==="journal"||requested==="tv";
  sit+=((seated?1:0)-sit)*ease;
  facing+=((entering?0:daily?(side?side*1.09:kind?1.06:activity==="phone"?-.21:.65)+.05*Math.sin(t):walking?Number(dir)*1.13:-.34+.15*Math.sin(t*1.2))-facing)*ease;
  const pixelsMoved=walking?Math.max(0,Number(travel)-previousTravel):0;
  previousTravel=walking?Number(travel):0;
  const moved=(entering?enterStep:0)+pixelsMoved*2*half/gl.drawingBufferWidth/rig.root.scale.y;
  const responding=u<1 && !held && !entering && (!daily || activity==="shop" || activity==="talk");
  const greeting=responding && ["touch","cheer","wave"].includes(cue) ? socialPose(u,true,"","happy",true,0)
    : activity==="talk"||activity==="shop"?socialPose(elapsed%3/3,side?speaker:elapsed%6<3,"","happy",false,0):undefined;
  rig.root.rotation.set(0,facing*(1-recline),angle);
  motion.advance(dt,t,moved,0,.22*Math.sin(t*1.3),.3,work,greeting);
  if(enterPush>0){
    rig.armRGroup.rotation.x-=enterPush*1.05;
    rig.armRGroup.rotation.z+=enterPush*.18;
  }
  if(enterLook!==0){
    rig.headGroup.rotation.y+=enterLook;
  }
  motion.life(t,sit,recline>.72,eat?(mealId?mealPose(mealId):"apple"):undefined,biteAt(elapsed));
  phonePose(rig,activity==="phone"?{progress:Math.min(open*.28,elapsed*.65),speaking:speaker}:undefined,resident.appearance);
  if(write){
    rig.headGroup.rotation.x+=.36;
    rig.armRGroup.rotation.x=-1.16+.07*Math.sin(t*6);
  }
  if(watchTv){
    rig.headGroup.rotation.x+=.06+.04*Math.sin(t*1.4);
    rig.headGroup.rotation.y+=.08*Math.sin(t*.7);
  }
  if(cooking){
    rig.headGroup.rotation.x+=.26;
    rig.armRGroup.rotation.x=-1.05+.14*Math.sin(t*4.4);
    rig.armRGroup.rotation.z=.12+.10*Math.cos(t*4.4);
    rig.armLGroup.rotation.x=-.45+.05*Math.sin(t*2.2);
  }
  rig.bodyPivot.position.y+=rig.hipY*.14*sit;
  const pulse=sleep?0:Math.sin(Math.PI*u)**2;
  const nuzzle=pat ? pulse : 0;
  look+=((canGreet && !held && !walking?aim:0)-look)*ease;
  rig.headGroup.rotation.y+=look*.32;
  if(cue==="poke")rig.headGroup.rotation.x-=.32*pulse;
  if(cue==="flick" && pulse){
    const joint=rig.root.getObjectByName(part);
    const sign=part.endsWith("Left")?-1:1;
    const twitch=pulse*Math.sin(15*u);
    if(joint){
      if(part==="follow:tail")joint.rotation.y+=.67*twitch;
      else if(part.includes("wing"))joint.rotation.y-=sign*(.39*pulse+.19*twitch);
      else joint.rotation.z+=sign*.48*twitch;
    }
    rig.headGroup.rotation.y+=sign*.31*pulse;
  }
  if(cue==="rub")rig.headGroup.rotation.z+=pulse*.17*Math.sin(15*u);
  if(cue==="praise" || cue==="wave" || cue==="meal" || !canGreet)rig.headGroup.rotation.x+=.18*pulse*Math.sin(11*u);
  if(canGreet && cue==="five")rig.armRGroup.rotation.x-=pulse*2.18;
  if(canGreet && cue==="hug"){
    rig.armRGroup.rotation.x-=pulse*1.3;
    rig.armLGroup.rotation.x-=pulse*1.3;
    rig.armLGroup.rotation.z-=.4*pulse;
    rig.armRGroup.rotation.z+=.4*pulse;
  }
  rig.headGroup.rotation.z+=nuzzle*.21;
  rig.headGroup.rotation.x-=nuzzle*.14;
  if(rig.eyelidGroup){
    const blink=Math.max(recline,nuzzle,1-Math.abs(t%3.83-.12)/.12);
    rig.eyelidGroup.visible=blink>.02;
    rig.eyelidGroup.scale.y=Math.max(.01,blink);
  }
  const show=T.MathUtils.smoothstep(sit,.015,.55);
  stool.visible=show>0 && !held && !entering && (!daily||eat||write||watchTv);
  stool.position.x=rig.root.position.x;
  stool.rotation.y=daily?.65:-.34;
  stool.scale.set(h*.91*show,rig.hipY*rig.root.scale.y*1.13*show,h*.68*show);
  const kick=Math.sin(t*4.6)*.19*sit;
  rig.armRGroup.rotation.z+=.56*lift;
  rig.headGroup.rotation.z-=sway*.26;
  rig.legRGroup.rotation.x+=.22*lift+kick;
  rig.legLGroup.rotation.x+=.15*lift-kick;
  rig.legRGroup.rotation.z=sway+.10*lift;
  rig.legLGroup.rotation.z=sway-.10*lift;
  gestures(t,responding && cue!=="hug" && cue!=="flick"?u:1,daily||held||walking?0:1-lift,dt);
  if(fishing){
    rig.armRGroup.rotation.x=-1.18+.055*Math.sin(t*2);
    rig.headGroup.rotation.x+=.12;
    pier.root.scale.setScalar(size);
    pier.root.scale.x*=side||1;
    pier.root.position.set(anchorX,bounds.min.y,0);
    pier.update(t,rig.toolAnchor,side!==0);
  }
  daily?.update(elapsed,phase,reveal);
  care(cue,t-reaction,h,bounds.min.y,rig.root.position.x,facing);
  atmosphere(climate,t,h,bounds.min.y,sleep||eat||write||watchTv||cooking||activity==="mine"||activity==="craft",held,daily?.grass);
  renderer.render(scene,camera);
  gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  // The layered window consumes premultiplied BGRA.
  for(let i=0;i<words.length;i++){
    const c=words[i];
    words[i]=(c&0xff00ff00)|((c&255)<<16)|((c>>>16)&255);
  }
  bridge.postMessage("frame");
});
bridge.postMessage("ready");

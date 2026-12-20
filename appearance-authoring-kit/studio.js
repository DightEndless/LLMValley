import * as T from '../client/vendor/three.module.min.js';
import {createBaseHumanRig as createVoxelHumanRig} from '../client/modules/character/voxel-human.ts';
import {FACE_SHAPES,STRETCH_PRESETS} from '../client/modules/character/skeleton.ts';
import {starterAppearance} from './legacy.ts';
import {validate} from './parts.js';
import {pose} from './pose.js';

import {groups,looks,initial} from './collection.js';

import {dress} from '../client/modules/character/atelier.ts';
import {createVoxelTool} from '../client/modules/character/voxel-mascots.ts';

const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas');
const scene=new T.Scene(),camera=new T.OrthographicCamera(-60,60,24,-24,.1,500);
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,stencil:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
scene.add(new T.HemisphereLight(0xfffcf5,0xe8dfd0,1.15));
for(const [color,power,x,y,z] of [[0xfff8ec,.95,10,18,34],[0xd8e6f8,.55,-16,12,20]]){
  const light=new T.DirectionalLight(color,power);
  light.position.set(x,y,z);scene.add(light);
}
const packs=JSON.parse($('parts').textContent).map(validate);
const ids=Object.keys(looks);
const states=ids.map(id=>initial(id,packs));
let visible=[];
const rigs=[],stands=[];
let index=0,original=false,angle=.33,walking=false,watering=false,time=0;
function build(i){
  const state=states[i],app=starterAppearance(ids[i]);
  if(!original){
    const outfit=starterAppearance(state.suit==='dragon_f'?'basic_tee':state.suit).outfit;
    for(const key of ['top','topColor','bottom','bottomColor','shoes'])app.outfit[key]=outfit[key];
    app.stretch={...STRETCH_PRESETS[state.shape]};
    if(state.suit==='dragon_f'&&packs[state.layer]?.name==='浮云纱衣'){
      app.outfit.top='none';app.outfit.bottom='none';
      app.outfit.shoes='none';
    }
    if(state.face)app.faceShape=state.face;
    if(state.eyes)app.features.eyeStyle=state.eyes;
    if(state.mouth)app.features.mouthStyle=state.mouth;
    app.outfit.headwear=state.hat==='maid'?['maid_cap']:state.hat?starterAppearance(state.hat).outfit.headwear:[];
    if(state.fins===-2)app.outfit.headwear=[...app.outfit.headwear,'whale_fins'];
    if(state.mantle!==-1){app.outfit.tailAcc='none';app.outfit.backAcc=[]}
    if(state.prop)app.outfit.handAcc=state.prop;
    app.outfit.hairColor=state.hairColor;
    if(state.hair>=0)app.outfit.hairStyle='none';
  }
  const prop=app.outfit.handAcc;
  if(!original&&(prop==='cloud'||prop==='folding_fan'))app.outfit.handAcc='none';
  const rig=createVoxelHumanRig(app);
  const can=createVoxelTool('浇水','outline');
  can.rotation.x=Math.PI*.42;
  rig.toolAnchor.add(can);
  if(!original) dress(rig,app,{
    prop,hair:packs[state.hair],coat:packs[state.layer],fins:packs[state.fins],
    hairColor:state.hairColor,layerColor:state.layerColor,bandana:state.hat==='moon_m',
    heels:app.outfit.shoes==='none'&&state.suit==='dragon_f',
    mantles:state.mantle>=0?[packs[state.mantle]]:[]
  });
  if(rigs[i]){
    rigs[i].root.removeFromParent();
    rigs[i].root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
  }
  rig.original=original;rigs[i]=rig;scene.add(rig.root);
}
for(let i=0;i<4;i++){
  const stand=new T.Mesh(new T.CylinderGeometry(12,12.5,1,48),new T.MeshStandardMaterial({color:0xfff7df}));
  stand.position.y=-.7;scene.add(stand);stands.push(stand);
}
function draw(){
  const stride=walking?Math.sin(time*.006):0;
  visible.forEach((i,j)=>{
    const r=rigs[i];
    r.root.position.x=stands[j].position.x=((2*j+1)/visible.length-1)*camera.right;
    r.root.rotation.y=angle;
    pose(r,r.hold,stride,watering?Math.sin(time*.004):null);
    if(r.drapes)for(const drop of r.drapes){
      drop.quaternion.copy(drop.parent.quaternion).invert();
      drop.rotateX(drop.parent.rotation.x*.18);
      drop.rotateZ(drop.parent.rotation.z*.21);
    }
    stands[j].material.color.set(i===index?0xffda89:0xfff9e9);
  });
  renderer.render(scene,camera);
}
function resize(){
  const {clientWidth:w,clientHeight:h}=canvas;
  if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);
  camera.top=Math.max(visible.some(i=>ids[i].startsWith('dragon_')||states[i].hat.startsWith('dragon_'))?26:23,15.4*visible.length*h/w);camera.bottom=-camera.top;
  camera.right=camera.top*w/h;camera.left=-camera.right;
  const pitch=26*Math.PI/180;
  camera.position.set(0,15.7+100*Math.sin(pitch),100*Math.cos(pitch));
  camera.lookAt(0,15.7,0);camera.updateProjectionMatrix();draw();
}
for(const face of Object.values(FACE_SHAPES))$('face').add(new Option(face.label,face.id));
const fields=Object.keys(states[0]);
for(const [id,[label]] of Object.entries(looks)){
  $('suit').add(new Option(id==='dragon_f'?'白龙纱裙内搭':label,id));
}
$('suit').add(new Option('白 T 短裤','basic_tee'));
function showGroup(n){
  visible=groups[n].slice(1).map(id=>ids.indexOf(id));
  index=visible[0];
  rigs.forEach(r=>{r.root.visible=false});
  stands.forEach((s,j)=>s.visible=j<visible.length);
  $('tabs').replaceChildren();
  $('tabs').style.gridTemplateColumns='repeat('+visible.length+',1fr)';
  visible.forEach(i=>{
    if(!rigs[i]||rigs[i].original!==original)build(i);
    rigs[i].root.visible=true;
    const btn=document.createElement('button');
    btn.textContent=original&&ids[i]==='dragon_f'?'白龙女骑士':looks[ids[i]][0];
    btn.onclick=()=>{index=i;sync()};
    $('tabs').append(btn);
  });
  [...$('groups').children].forEach((t,j)=>t.classList.toggle('on',n===j));
  sync();
}
groups.forEach(([name],n)=>{
  const btn=document.createElement('button');
  btn.textContent=name;btn.onclick=()=>showGroup(n);$('groups').append(btn);
});
function rebuild(){
  visible.forEach((i,j)=>{
    build(i);
    $('tabs').children[j].textContent=original&&ids[i]==='dragon_f'?'白龙女骑士':looks[ids[i]][0];
  });
}
function sync(){
  [...$('tabs').children].forEach((t,j)=>t.classList.toggle('on',visible[j]===index));
  for(const f of fields)$(f).value=states[index][f];
  $('toggle').textContent=original?'返回试制版':'查看原版';
  $('toggle').classList.toggle('on',original);
  $('status').textContent=original?'原版对照 · 修改选项会返回试制版。':'试制版 · 搭配仅在本页保留，不写入存档。';
  for(const slot of ['hair','layer','fins','mantle']) exportButton(slot).disabled=original||states[index][slot]<0;
  resize();
}
function update(){
  if(original){original=false;rebuild()}else build(index);
  sync();
}
function add(p,i){$(p.slot).add(new Option(p.name,i))}
$('hair').add(new Option('原发型',-1));$('layer').add(new Option('无叠层',-1));packs.forEach(add);
for(const f of fields)$(f).oninput=()=>{
  const st=states[index],v=$(f).value;
  if(f==='hair'||f==='layer'||f==='fins'||f==='mantle'){
    st[f]=Number(v);if(st[f]>=0&&(f==='hair'||f==='layer'))st[f+'Color']=packs[st[f]].color;
  }else st[f]=v;
  update();
};
$('reset').onclick=()=>{states[index]=initial(ids[index],packs);update()};
$('toggle').onclick=()=>{original=!original;rebuild();sync()};
document.querySelectorAll('[data-angle]').forEach(t=>t.onclick=()=>{angle=Number(t.dataset.angle);draw()});
let drag;
canvas.onpointerdown=e=>{drag={x:e.clientX,angle};canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(drag){angle=drag.angle+(e.clientX-drag.x)*.014;draw()}};
canvas.onpointerup=e=>{
  if(drag&&Math.abs(e.clientX-drag.x)<4){index=visible[Math.max(0,Math.min(visible.length-1,Math.floor(e.offsetX*visible.length/canvas.clientWidth)))];sync()}
  drag=null;
};
canvas.onlostpointercapture=()=>drag=null;
let frame;
function tick(t){time=t;draw();if(walking||watering)frame=requestAnimationFrame(tick)}
function motion(mode){
  cancelAnimationFrame(frame);
  walking=mode==='walk'&&!walking;
  watering=mode==='water'&&!watering;
  $('walk').textContent=walking?'停下':'走几步';
  $('water').textContent=watering?'收起水壶':'试浇水';
  tick(0);
}
$('walk').onclick=()=>motion('walk');
$('water').onclick=()=>motion('water');
function save(name,blob){
  if(!blob)return;
  const link=document.createElement('a');link.download=name;link.href=URL.createObjectURL(blob);link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),3000);
}
$('save').onclick=()=>canvas.toBlob(blob=>save('山谷合影.png',blob));
function exportButton(slot){return $('export'+slot[0].toUpperCase()+slot.slice(1))}
for(const slot of ['hair','layer','fins','mantle']){
  exportButton(slot).onclick=()=>{
    const st=states[index],p={...packs[st[slot]],color:slot==='mantle'?packs[st[slot]].color:slot==='fins'?st.hairColor:st[slot+'Color']};
    save(p.name+'.json',new Blob([JSON.stringify(p)],{type:'application/json'}));
  };
}
$('file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  try{
    if(file.size>65536)throw Error('单个文件请控制在 64 KB 内。');
    const p=validate(JSON.parse(await file.text()));
    const i=packs.push(p)-1;add(p,i);
    states[index][p.slot]=i;
    if(p.slot==='hair'||p.slot==='layer')states[index][p.slot+'Color']=p.color;
    update();
    $('status').textContent='已试穿：'+p.name;
  }catch(err){$('status').textContent=err instanceof SyntaxError?'无法读取 JSON，请检查文件格式。':err.message}
};
showGroup(0);new ResizeObserver(resize).observe(canvas);

// node --experimental-transform-types scripts/shallow-preview.mjs
import { writeFileSync, readFileSync } from "node:fs";
import {
  advanceShallow,
  createShallow,
  survey,
  settle,
} from "../src/core/shallow.ts";
import { makeWorld } from "../src/data/init-world.ts";
import { catalogItem, itemStack } from "../src/data/items.ts";
const w = makeWorld({
  botPersona: {
    name: "小深",
    traits: [],
    likes: [],
    dislikes: [],
    background: "",
    speechStyle: "",
  },
});
const b = w.bots.get("bot_1"),
  z = createShallow(17);
function step(choice, mark) {
  const { cycle, revision } = survey(z, b);
  const r = settle(z, b, { cycle, revision, choice, mark }, w.time);
  if (r.error) throw Error(r.error);
  return {
    day: z.day,
    note: r.note,
    bridge: z.bridge,
    mark: survey(z, b).留言?.[0]?.[2],
  };
}
function arrive() {
  step("enter");
  step("fork");
  return step("ford");
}
const first = arrive();
first.mark = step("mark", "水太急了。明天带六根木头来。").mark;
step("exit");
advanceShallow(z, 2, 1);
b.bag.push(itemStack(catalogItem("wood"), 6));
arrive();
const frames = [first, step("bridge")];
const three = readFileSync("client/vendor/three.module.min.js", "utf8");
writeFileSync(
  "tmp/浅岩暗河.html",
  `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>浅岩铜脉区 · 暗河断口</title>
<style>body{margin:0;background:#131923;color:#fff3d6;font:16px/1.7 system-ui}canvas{display:block}header,footer{position:fixed;left:0;right:0;padding:24px 5%;pointer-events:none}header{top:0;background:linear-gradient(#111925ed,transparent)}footer{bottom:0;background:linear-gradient(transparent,#0d1724 48%);padding-top:70px}b{font-size:24px}small{color:#ffcd81;font-size:15px}button{float:right;background:#ffda94;border:none;border-radius:5px;color:#36281f;padding:11px 16px;font:bold 15px system-ui;pointer-events:auto;cursor:pointer}p{margin:4px 0}</style>
<style>footer small,footer p{display:block;text-wrap:balance}@media(max-width:500px){footer{padding-bottom:36px}}</style>
<header><button></button><small>浅岩铜脉区</small><br><b>暗河断口</b></header><footer><small></small><p></p></footer>
<script type=module>import * as T from "data:text/javascript;base64,${Buffer.from(three).toString("base64")}";
const frames=${JSON.stringify(frames)};
const scene=new T.Scene(),cam=new T.OrthographicCamera(),renderer=new T.WebGLRenderer({antialias:true});
document.body.append(renderer.domElement);scene.background=new T.Color(0x142030);
scene.add(new T.HemisphereLight(0xffe2cd,0x6685ba,1.65));
const sun=new T.DirectionalLight(0xffedd5,1.55);sun.position.set(-6,10,4);scene.add(sun);
const box=new T.BoxGeometry(),mats={},boards=[],ripples=[];
function block(x,y,z,w,h,d,c,lit=false){
 const m=mats[c]??=lit?new T.MeshBasicMaterial({color:c}):new T.MeshLambertMaterial({color:c});
 const o=new T.Mesh(box,m);o.position.set(x,y,z);o.scale.set(w,h,d);scene.add(o);return o;
}
let seed=42;function rnd(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
const stone=[0x394159,0x484e60,0x5b5664,0x575265,0x453f50];
for(let x=-16;x<=16;x++)for(let z=-11;z<=10;z++){
 const wall=z<-5||Math.abs(x)>9;
 if(!wall&&Math.abs(x)<4)continue;
 const y=wall?1+Math.floor(rnd()*7):Math.abs(x)===4&&Math.abs(z)>1?-rnd()*1.6:0;
 block(x,y/2-2,z,1.01,4+y,1.01,stone[Math.floor(rnd()*5)]);
 if(rnd()<.25&&Math.abs(z)>1)for(let k=0;k<4;k++)block(x+rnd()-.5,y+.08,z+rnd()-.5,.24,.16,.24,k%2?0x65867b:0x417071);
}
block(0,-1.5,0,8,.6,22,0x146581);
for(let i=0;i<85;i++)ripples.push(block(rnd()*6.8-3.4,-1.18,rnd()*17-7,rnd()*.55+.15,.04,.14,i%4?0x2487a4:0x72cdce));
for(const sign of [-1,1]){
 for(const side of [-1,1]){
   block(sign*4,.56,side*1.13,.34,1.75,.34,0x734432);
   block(sign*4,1.25,side*1.13,.39,.22,.39,0xd9a15c);
   block(sign*2.9,.03,side*.83,2.7,.24,.22,0x683d30);
   boards.push(block(0,.03,side*.83,3.2,.22,.23,0x72402a));
 }
 const x=sign*5.35;
 block(x,1.55,-1.9,.27,3.4,.28,0x734432);block(x-sign*.45,3.1,-1.9,1.5,.22,.24,0x955331);
 const lx=x-sign*.9;
 block(lx,2.46,-1.9,.46,.68,.46,0xffdd79,true);
 for(const y of [2.05,2.85])block(lx,y,-1.9,.58,.15,.57,0x392d30);
 const lamp=new T.PointLight(0xff982f,24,8);lamp.position.set(lx,2.23,-1.5);scene.add(lamp);
 for(let i=0;i<14;i++){
 const h=rnd()*1.5+.3;
 block(sign*(5+rnd()*2.5),h*.5,-3-rnd()*1.7,.37,h,.41,i%2?0xe87e4e:0xffbb71).rotation.z=rnd()-.5;
 }
}
for(let j=-7;j<=7;j++){
 const inner=Math.abs(j)<4;
 const o=block(j*.55,.23,0,.51,.18,2.2+rnd()*.15,inner?(j%2?0xe7ad67:0xd49150):(j%2?0x975d3e:0xad7044));
 if(inner)boards.push(o);
}
function resize(){
 const aspect=innerWidth/innerHeight,w=Math.max(14,aspect*10);
 Object.assign(cam,{left:-w/2,right:w/2,top:w/aspect/2,bottom:-w/aspect/2,near:.1,far:100});
 cam.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);
}
resize();onresize=resize;
const button=document.querySelector("button");let next=0;
function show(){
 const f=frames[next];boards.forEach(o=>o.visible=f.bridge);
 button.textContent=next?"← 回到昨天":"次日修桥 →";
 document.querySelector("header small").textContent="浅岩铜脉区   /   第 "+f.day+" 天";
 document.querySelector("footer small").textContent="石壁上的粉笔字  ·  小深「"+f.mark+"」";
 document.querySelector("p").textContent=f.note;
 next=1-next;
}
button.onclick=show;show();
renderer.setAnimationLoop(t=>{
 cam.position.set(5+Math.sin(t*.0004)*.4,10,17);cam.lookAt(0,.1,0);
 ripples.forEach((o,i)=>o.position.z=(i*1.337+t*.0015)%17-7);
 renderer.render(scene,cam);
});
</script>`,
);

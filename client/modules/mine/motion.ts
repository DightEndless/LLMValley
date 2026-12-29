import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import * as T from "../../vendor/three.module.min.js";
import type { ApiMinePlaybackStep } from "./scene.ts";
import { workPose, type WorkPose } from "../character/work-motion.ts";

const ease = T.MathUtils.smoothstep;
export const beats = { first:.365, counter:.565, finish:.785, ore:.684, recovery:.24 };

// The arena choreography uses a 5.1 s score. Only live spectators retime it.
export function encounterSeconds(enemy:string,won:boolean,losses:number[],rounds=0){
  if(enemy==="chimney_wild")return 5.1; // sea dragon has a separate timed camera
  if(enemy.startsWith("boss_"))return 6.6;
  if(!won||rounds>=5||losses.some(n=>n>=15))return 5.1;
  return losses.some(n=>n>0)?4.2:3.4;
}

// One encounter is an aggregate report, not a per-hit log. Only one reaction
// carries the reported HP change; a lost encounter has no finishing flourish.
export function minePose(step:ApiMinePlaybackStep, p:number, won:boolean) {
  const battle = step.kind==="combat" || step.kind==="boss";
  const boss = step.kind==="boss";
  const revive = (step.hpDelta ?? 0)>0;
  const pulse = (a:number,b:number,c:number,d:number)=>ease(p,a,b)*(1-ease(p,c,d));
  const wind = battle ? pulse(.19,.286,.294,beats.first) +
    (won ? pulse(.60,.702,.714,beats.finish) : 0) : 0;
  const opening = battle ? pulse(.29,beats.first,.38,.49) : 0;
  const finish = battle && won ? pulse(.70,beats.finish,.814,.98) : 0;
  const strike = opening+finish;
  const counter = battle && (step.hpDelta ?? 0)<0 ? pulse(.466,beats.counter,.58,.71) : 0;
  const recoil = battle ? counter*pulse(.535,.58,.64,.74) : 0;
  const down = step.kind==="faint" ? .45+.55*ease(p,.035,.67)
    : battle && !won ? .45*ease(p,.62,.94)
    : revive ? .45*(1-ease(p,.21,.52)) : 0;
  const celebrate = step.kind==="loot" ? pulse(.39,.59,.68,.97) : 0;
  const impact = battle ? pulse(beats.first,.41,.415,.515) +
    (won ? pulse(beats.finish,.84,.87,1) : 0) : 0;
  let pose: WorkPose | undefined;
  if (battle || down || celebrate) {
    const ready = battle ? pulse(.15,.25,.86,1) : 0;
    pose = {
      lean:.075*ready-.18*wind+.29*strike-.24*recoil+.64*down-.12*celebrate,
      twist:.35*wind-.38*strike+.14*recoil, crouch:.14*wind+.1*strike+.19*recoil+.48*down,
      look:.08*wind-.13*strike-.18*recoil+.48*down-.27*celebrate,
      arm:.05-.54*ready+.51*wind-1.03*strike-.71*recoil-1.85*celebrate-.48*down,
      elbow:-.12-.62*ready-.56*wind+.56*strike-.34*recoil-.24*celebrate,
      spread:.19*wind+.34*celebrate+.22*recoil, pitch:0,
    };
  } else if (step.kind==="mine" && p>=.32) {
    pose = workPose("mine",(p-.32)/.68);
    const contact = pulse(.56,beats.ore,.74,.97);
    pose.pitch -= .93*contact;
    pose.lean -= .21*contact;
    pose.crouch *= .42;
    pose.arm -= .35*contact;
  }
  return { battle,boss,wind,strike,finish,counter,recoil,impact,down,celebrate,pose,
    hpAt: battle ? beats.counter : revive ? beats.recovery : beats.ore,
    surge:(boss ? .88 : 1.04)*strike-.18*wind-.29*recoil,
    vanish:battle && won ? ease(p,.825,.995) : 0 };
}

// One unlit mesh per replay. The silhouette stays legible in all six biomes.
export function pulseTrail(body:"human"|"crab"|"orca") {
  const v = new VoxelBuilder();
  for (let i=-7;i<=7;i++) {
    const a=i/7;
    if (body==="crab") {
      for (const sign of [-1,1]) {
        v.box(-.35+.56*a,sign*(.17+.41*a),sign*.08,.16,.13,.12,
          i%3===0 ? 0xffedd1 : 0xff7148);
      }
    } else if (body==="orca") {
      const x=-.23+.63*a, y=.45*Math.sin((a+.4)*2.8);
      v.box(x,y,0,.16,.19,.16,0xa9fcff);
      v.box(x,y-.17,0,.16,.19,.16,0x329ff1);
      if (i%3===0) v.box(x,y+.18+.11*Math.cos(i),0,.11,.12,.13,0xe3ffff);
    } else {
      v.box(-a*a*.6,.91*a,.1*Math.cos(a*3),.31-.18*Math.abs(a),.15,.13,0xffbd43);
      v.box(.09-a*a*.6,.91*a,.1*Math.cos(a*3)+.05,.12,.15,.11,0xfff7da);
    }
  }
  const mesh = new T.Mesh(v.toGeometry(),new T.MeshBasicMaterial({vertexColors:true}));
  mesh.name = "mine:pulse:"+body;
  mesh.visible = false;
  return mesh;
}

// Hold only the first contact of each volley. Recover before the next slot
// so party size never shifts the counter, HP reveal or end of the report.
export function battleContacts(members:readonly {totalHpLost:number;fainted?:boolean}[],won:boolean){
  const hits:{at:number;slot:number;kind:"open"|"counter"|"finish";hold:number}[]=[];
  const victim=members.findIndex(m=>m.totalHpLost>0);
  for(const kind of ["open","finish"] as const){
    if(kind==="finish"&&!won)break;
    let lead=true;
    members.forEach((m,slot)=>{
      if(kind==="finish"&&m.fainted)return;
      hits.push({at:.68+.14*slot+3.56*(kind==="open"?beats.first:beats.finish),slot,kind,
        hold:lead?(kind==="finish"?.068:.044):0});
      lead=false;
    });
  }
  if(victim>=0)hits.push({at:2.7,slot:victim,kind:"counter",hold:.052});
  return hits.sort((a,b)=>a.at-b.at);
}
export function contactTime(age:number,hits:ReturnType<typeof battleContacts>){
  for(const {at,hold} of hits){
    const t=age-at;
    if(hold&&t>=0&&t<.14)return at+.14*Math.max(0,t-hold)/(.14-hold);
  }
  return age;
}

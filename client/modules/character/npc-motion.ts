import * as T from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";

// Match the current schedule, not merely the workplace: family and off-duty
// activities often take place in the shop too.
const duties = {
  inspectDelivery: ["查验到货", /查验春耕种子包裹/],
  carryDelivery: ["搬运种子", /抱回春耕种子包裹/],
  stockDelivery: ["整理货架", /整理货架/],
  npc_01: ["核对账目", /算账|账目|总账|账本|清点|盘货|看店|进货|收购/],
  npc_02: ["擀制面团", /揉面|烘烤|烤制|烘焙|面团|出炉|烤炉|点心柜台/],
  npc_03: ["追蝴蝶", /蝴蝶|追逐|捉虫|草地上玩/],
  npc_04: ["修剪花枝", /修剪|剪枝|侍弄|花苗|盆栽|照料.*花|整理花|打理.*花/],
  npc_05: ["锤炼矿锭", /锤炼|打铁|锻造|锻打|锻制|敲打|打造|锤打/],
  npc_06: ["调校齿轮", /检修|组装|传动|齿轮|拼装电路|调试|维修|发电机/],
  npc_07: ["翻阅藏书", /书架|旧书|修书|看书|阅览室|阅读|古籍|书页|书目|藏书/],
  npc_08: ["添草料", /草料|饲料|照看.*鸡|喂养|鸡舍|饲喂|喂牛/],
  npc_09: ["盘整缆绳", /缆绳|整备船|系缆|修船|绳结|检修船|船只/],
  npc_10: ["喂小鸡", /喂.*鸡|撒.*米|鸡舍|喂食/],
  npc_11: ["公文盖印", /公文|办公|批阅|地契|镇务|档案|审批/],
  npc_12: ["慢炖浓汤", /炖|高汤|掌勺|备菜|熬汤|出菜|备料/],
  npc_13: ["摇雪克壶", /雪克壶|吧台|调饮|调酒|调制.*饮/],
  npc_14: ["擦亮航灯", /透镜|灯罩|点亮|值守台|看顾塔灯|灯塔巡检/],
  npc_15: ["收线提鱼", /抛竿|海钓|垂钓|钓浅水|钓鱼|下竿|钓.*鱼/],
  npc_16: ["观察新叶", /巡查|巡护|巡看|巡林|草木长势|树苗|巡逻/],
  npc_17: ["刨平木料", /刨木|木工台|木板|开榫|木柜|拼装梁架|打磨|刨削/],
  npc_18: ["调配药剂", /药剂|配药|药方|坐诊|调配|整理晒干|研磨|蒸馏/],
} as const;
export type Duty = keyof typeof duties;
export function dutyFor(id: string, activity: string) {
  if(id==="npc_01"){
    if(duties.inspectDelivery[1].test(activity)) return "inspectDelivery";
    if(duties.carryDelivery[1].test(activity)) return "carryDelivery";
  }
  const key = id as Duty;
  if (Object.hasOwn(duties,key) && duties[key][1].test(activity)) return key;
}
export const dutyLabel = (id: Duty) => duties[id][0];

const wood=0x965532, oak=0xe4a357, gold=0xffc44d, cream=0xffedc0, ink=0x304158,
  steel=0x7890a3, white=0xf5fbff, red=0xe34938, jade=0x31957d, leaf=0x89c444, blue=0x46bdda;
type Box = [number,number,number,number,number,number,number];
function part(parent:T.Group, ...boxes:Box[]) {
  const group = new T.Group(), v = new VoxelBuilder();
  for (const b of boxes) v.box(...b);
  group.add(v.toMesh({roughness:.73,castShadow:true}));
  parent.add(group);
  return group;
}
const wave = (p:number) => Math.sin(p*2*Math.PI);
const smooth = T.MathUtils.smoothstep;
const bump = (p:number, a:number,b:number,c:number,d:number) => smooth(p,a,b)*(1-smooth(p,c,d));

// Local workshop space: 9 units per arm, origin midway between shoulders.
// Animate the workpiece and grips together, then solve both arms to the grips.
export function createDuty(id:Duty) {
  const root = new T.Group(), l = new T.Group(), r = new T.Group();
  root.add(l,r);
  root.name = dutyLabel(id);
  const stage = {root,l,r,look:.3,lean:.05,turn:0};
  const at = (x:number,y:number,z:number,u:number,v:number,w:number) => {
    l.position.set(x,y,z); r.position.set(u,v,w);
  };
  function loop(period:number, draw:(p:number)=>void) {
    return {root, sample(t:number) {
      const p = (t/period)%1;
      stage.look=.275+.035*wave(p); stage.lean=.055; stage.turn=.06*wave(p);
      draw(p);
      return stage;
    }};
  }
  switch(id) {
    case "inspectDelivery":
    case "carryDelivery":
    case "stockDelivery": {
      const carry=id==="carryDelivery", inspect=id==="inspectDelivery";
      if(carry) part(l,[4,1,0,8,5,5,0xc89462],[4,1,0,.76,5.1,5.1,cream],
        [4,1,0,8.1,5.1,.64,cream],[6,1,2.56,2,1.45,.1,cream],[6,1,2.63,1.3,.3,.1,red]);
      else if(!inspect) part(r,[0,1,0,2.7,3,.96,cream],[0,2.45,0,2.8,.5,1,jade],[0,1,.5,.8,.9,.1,oak]);
      return loop(carry?1.15:3.6,p=>{
        const lift=bump(p,.08,.38,.62,.94);
        stage.turn=0;
        if(carry){
          const h=-4.6+.15*wave(p);
          at(-4,h,6,4,h,6);stage.look=.12;
        }else if(inspect){
          stage.lean=.06+.2*lift;stage.look=.12+.13*lift;
          at(-3,-4,4+lift,2,-4+5*lift,5+5*lift);
        }else{
          stage.look=.36-.4*lift;
          at(-3,-5+lift,5,3,-5+5*lift,4+3*lift);
        }
      });
    }
    case "npc_01":
    case "npc_11": {
      const stamp=id==="npc_11";
      part(l,[2,.9,0,6,.56,4,stamp?ink:wood],[2,1.26,0,5.6,.3,3.7,cream],
        [1,1.45,-1,2.8,.08,.21,ink],[1.4,1.45,-.42,3.5,.08,.19,steel],
        [.8,1.45,.22,2.3,.08,.19,steel],[-.38,1.45,0,.35,.12,3.7,gold]);
      if(stamp) part(r,[0,-1,0,1.85,.65,1.7,red],[0,.2,0,.72,2,.72,wood],[0,1.25,0,1.45,.66,1.3,gold]);
      else part(r,[0,.1,0,.44,5,.44,ink],[0,-2.4,0,.3,.45,.3,gold],[0,2.6,0,.55,.62,.55,gold]);
      const seal=part(l,[4,1.48,.6,1.12,.12,1.06,red]);
      return loop(stamp?2.4:3.2,p=>{
        const down=bump(p,.28,.43,.51,.8);
        const write=bump(p,.08,.22,.75,.92);
        at(-2.9,-5.4,5.1,stamp?1.1:2+wave(p*5)*.55,stamp?-.48-2.14*down:-.12-1.14*write,5.7+.27*wave(p*3));
        r.rotation.z=stamp?0:-.29;
        seal.visible=stamp && p>.43 && p<.95; stage.lean+=.095*(stamp?down:write);
      });
    }
    case "npc_02": {
      const dough=part(root,[0,-5.7,5,8,.46,4.5,wood],[0,-4.95,5,5,1.05,3.3,cream]);
      part(l,[3.85,0,0,6,1.37,1.4,oak],[3.85,0,0,9,.62,.62,wood]);
      return loop(2.15,p=>{
        const press=.5-.5*wave(2*p+.25),z=5+wave(p)*1.42;
        at(-3.85,-3.55-.23*press,z,3.85,-3.55-.23*press,z);
        dough.scale.x=1+.06*press; stage.lean=.13+.09*wave(p);
      });
    }
    case "npc_03": {
      const bug=part(root,[0,0,0,.43,1.5,.48,ink]);
      const wings=[-1,1].map(s=>part(bug,[s*.96,.46,0,1.56,1.3,.36,0xff9037],
        [s*.8,-.69,0,1.23,.85,.33,gold],[s*1.44,.66,.21,.45,.58,.11,cream]));
      return loop(3.8,p=>{
        const x=10*wave(p), high=wave(2*p);
        at(-5+Math.min(0,x)*.34,-4+3*bump(p,.5,.68,.83,1),5,5+Math.max(x,0)*.34,-4+3*bump(p,0,.16,.34,.5),5);
        bug.scale.setScalar(1.36);bug.position.set(x,5+3.2*high,12+wave(3*p)); bug.rotation.z=-.4*wave(p+.25);
        wings.forEach((w,i)=>w.rotation.y=(i?1:-1)*(.64+.65*wave(18*p)));
        stage.look=-.08-.16*high;stage.turn=.35*wave(p-.04);
      });
    }
    case "npc_04": {
      part(l,[.8,1,0,.38,6,.42,jade],[.05,1.2,0,1.7,.76,.76,leaf],[1.6,2,0,1.72,.74,.65,jade],
        [.8,4.3,0,3,1.22,1.46,0xee5281],[.8,4.3,0,1.26,2.75,1.4,0xff93ab],[.8,4.3,.83,1.16,1.06,.55,gold]);
      const blades=[-1,1].map(s=>part(r,[-1.9,0,s*.15,3.95,.48,.48,steel],[.12,0,.91,1.75,.8,.8,red]));
      const clip=part(root,[0,0,0,1.25,.6,.6,leaf]);
      return loop(2.7,p=>{
        const cut=bump(p,.28,.42,.49,.78);
        at(-3,-4.9,5.8,4-2.22*cut,-2.86+.4*wave(p),6);
        blades.forEach((b,i)=>b.rotation.z=(i?1:-1)*(.34-.31*cut));
        const a=(p-.42)/.42;clip.visible=a>=0&&a<1;clip.position.set(-1+a*3,-2-9*a*a,6.5+a);clip.rotation.z=7*a;
        stage.turn=-.16;
      });
    }
    case "npc_05": {
      part(l,[1.73,0,0,4.3,.48,.58,steel],[3.85,.26,0,2.9,1.05,1.56,0xe95722],[3.85,.86,0,2.73,.23,1.52,gold]);
      part(r,[0,1,0,.67,5.3,.74,wood],[0,3.55,0,2.18,1.94,3.5,ink],[0,3.55,1.74,2.22,1.98,.48,steel]);
      const sparks=Array.from({length:7},(_,i)=>part(root,[0,0,0,.33,.64,.34,i%2?gold:0xff7526]));
      return loop(1.78,p=>{
        const lift=bump(p,0,.32,.36,.54),hit=bump(p,.36,.54,.6,.97);
        // Counter the torso arc to keep the billet on the anvil throughout the stroke.
        const level=1.43+.91*hit-.55*lift;
        at(-3.35,-5.5+level,5.7,3.54+1.2*lift,-1.75+level+3.82*lift-.53*hit,5.68);
        r.rotation.z=.37-1.38*lift+1.68*hit;
        stage.lean=.18*hit-.1*lift;stage.turn=-.09*hit;stage.look=.24+.15*hit;
        sparks.forEach((s,i)=>{const a=(p-.535)/.32;s.visible=a>=0&&a<1;
          s.position.set(.5+Math.cos(i*4)*a*5,level-4+a*(14+i)-21*a*a,6+Math.sin(i*4)*a*3);s.rotation.z=i+a*4;});
      });
    }
    case "npc_06": {
      const gear=part(l,[1.5,1,.4,3.4,3.4,.78,steel],[1.5,1,.9,1.38,1.38,.42,gold]);
      for(let i=0;i<8;i++)part(gear,[1.5+2*Math.cos(i*.785),1+2*Math.sin(i*.785),.4,.91,.91,.69,ink]);
      const key=part(root,[2.12,0,0,4.35,.64,.59,white],[0,.66,0,1.84,.46,.52,white],[0,-.66,0,1.84,.46,.52,white]);
      return loop(2.4,p=>{
        const turn=.28+.71*wave(2*p);
        key.position.set(-1.34,-3,6.6);key.rotation.z=turn;
        at(-2.84,-4,5.2,-1.34+4.6*Math.cos(turn),-3+4.6*Math.sin(turn),6.6);
        stage.turn=-.11*wave(2*p);
      });
    }
    case "npc_07": {
      part(l,[3.25,.75,0,7.65,.58,4.3,0x843547],[3.25,1.24,0,7.27,.58,4.12,cream],[3.25,1.5,0,.25,.1,4.13,wood],
        [3.25,.66,2.21,.54,1.12,.16,gold]);
      const page=part(l,[1.78,0,0,3.53,.14,4,white],[1.75,.09,0,2.47,.06,.2,steel],[1.75,.09,.61,2.47,.06,.2,steel]);
      page.position.set(3.25,1.6,0);
      return loop(3.6,p=>{
        const angle=Math.PI*smooth(p,.29,.76);
        at(-3.25,-4.64,5.32,3.55*Math.cos(angle)+3.55*smooth(p,.77,1)*2,-3.2+3*Math.sin(angle),5.5);
        page.rotation.z=angle;stage.turn=.14*wave(p);
      });
    }
    case "npc_08":
    case "npc_10": {
      const grain=id==="npc_10";
      part(l,[0,.6,0,3.72,2.2,3.65,wood],[0,1.6,0,4,.51,4,oak],[0,1.92,0,3.5,.3,3.5,grain?gold:leaf],
        [0,.25,0,3.81,.43,3.73,oak]);
      const feed=Array.from({length:8},(_,i)=>part(root,[0,0,0,.42,grain ? .41:1.85,.44,grain?gold:i%2?leaf:jade]));
      return loop(grain?2.54:3.1,p=>{
        const scoop=bump(p,.02,.23,.28,.55),toss=bump(p,.29,.57,.68,.99);
        at(-3.64,-5,4.8,3.45-5.72*scoop+2*toss,-4+1.85*scoop+1.11*toss,4.3+2.4*toss);
        stage.lean=.08+.25*toss;stage.look=.29+.14*toss;
        feed.forEach((s,i)=>{
          const a=Math.max(0,(p-.52-i*.012)/.35);s.visible=p>.22&&a<1;
          s.position.copy(r.position);s.position.x+=a*(i-3);s.position.y+=.88+5*a-14*a*a;s.position.z+=a*(3+i*.34);
          s.rotation.z=i+4*a;
        });
      });
    }
    case "npc_09": {
      for(let i=0;i<3;i++){
        const y=i*.88;
        part(l,[.8,y,1.6,4.6,.79,.78,oak],[.8,y,-1.6,4.6,.79,.78,oak],
          [-1.59,y,0,.78,.8,3.24,gold],[3.19,y,0,.78,.8,3.24,wood]);
      }
      const rope=part(root,[0,0,0,.56,1,.56,oak]);
      const up=new T.Vector3(0,1,0), delta=new T.Vector3(), start=new T.Vector3();
      return loop(3.15,p=>{
        const wind=wave(p);
        at(-3,-5,5,3.5+2.6*wind,-2.7+2.3*wave(p+.25),5+.85*wind);
        start.set(2.88,1.8,1.35).add(l.position);
        delta.subVectors(r.position,start);
        rope.position.lerpVectors(start,r.position,.5);
        rope.scale.y=delta.length();rope.quaternion.setFromUnitVectors(up,delta.normalize());
        stage.turn=.22*wind;
      });
    }
    case "npc_12":
    case "npc_18": {
      const meds=id==="npc_18";
      const bowl=meds?white:ink;
      part(l,[2,0,0,5.4,2.81,4.4,bowl],[2,1.31,0,5.92,.57,4.82,meds?jade:steel],
        [2,1.66,0,4.91,.24,3.8,meds?0x92dc91:0xf07c27],[1,1.86,.61,1,.36,.59,leaf],
        [2.56,1.86,-.55,.77,.38,.66,meds?jade:cream]);
      part(r,[0,-.42,0,meds ? .99:.55,4.45,meds ? .96:.55,meds?steel:oak],[0,-2.54,0,1.4,.75,1.1,meds?white:wood]);
      const steam=[0,1,2].map(()=>part(root,[0,0,0,.58,.61,.58,meds?0xb5f4cd:cream]));
      return loop(meds?2.34:3.64,p=>{
        const stir=wave(2*p),down=wave(4*p);
        at(-3.36,-5.59,5.2,1.3+(meds ? .35:1.14)*stir,-1.18+(meds ? .8*down:.24*stir),5.8+wave(2*p+.25));
        r.rotation.z=-.74+.17*stir;stage.lean=.13+.05*down;
        steam.forEach((s,i)=>{const a=(p+i/3)%1;s.position.set(-3+.45*wave(a+i*.3),-3+5*a,7);s.scale.setScalar(Math.sin(Math.PI*a));});
      });
    }
    case "npc_13": {
      const shaker=part(root,[0,0,0,2.87,5.82,2.83,steel],[0,1.4,0,3.02,.5,3.02,gold],
        [0,2.95,0,2.54,.84,2.55,white],[0,3.66,0,1.75,.64,1.7,ink],[0,-2.75,0,2.8,.53,2.8,white],
        [0,0,1.46,1.51,1.5,.15,0xef5889]);
      return loop(2.55,p=>{
        const active=bump(p,.02,.2,.77,.99), shake=wave(7*p)*active;
        const x=.94*shake,y=-3.4+1.16*active+shake;
        shaker.position.set(x,y,6.36);shaker.rotation.z=-.84+.22*shake;
        at(x-2.1,y-1.44,5.79,x+2.1,y+1.44,5.79);
        stage.turn=.18*wave(p);stage.look=.15-.1*active;
      });
    }
    case "npc_14": {
      const lamp=part(l,[1,1,0,3.45,4,3.38,gold],[1,3,0,4,.75,4,wood],[1,-1,0,4,.75,4,wood],
        [1,3.8,0,2.61,1.17,2.62,ink],[1,1,1.72,2.58,3.24,.24,0xffef96]);
      for(const x of [-.63,2.63])part(lamp,[x,1,1.6,.35,4,.4,ink]);
      part(r,[-.77,0,.2,2.51,2.31,.54,0xc4eaf2]);
      const gleam=part(l,[0,0,0,.37,2,.39,white],[0,0,0,1.65,.38,.39,white]);
      return loop(3.65,p=>{
        const lift=bump(p,.56,.8,.88,1);
        at(-3.58,-4.88+2.5*lift,4.8,.85+wave(p*3)+2*lift,-3.29+wave(3*p+.25),6.85);
        gleam.position.set(1.62,2.34,2.1);gleam.scale.setScalar(lift);stage.turn=-.21;stage.look=.31-.21*lift;
      });
    }
    case "npc_15": {
      part(r,[0,3,0,.53,10,.56,wood],[0,8.26,0,.47,.78,.5,gold],[-1,0,0,1.7,1.8,1.6,steel]);
      const line=part(r,[0,-.5,0,.14,1,.14,cream]);
      const fish=part(r,[0,0,0,2.23,3.42,1.26,blue],[0,0,.54,.75,2.5,.22,cream],[0,-2.11,0,2.6,1.15,.8,jade],
        [.53,.88,.71,.52,.52,.23,ink]);
      return loop(3.9,p=>{
        const reel=bump(p,.16,.55,.76,1);
        at(1.48+.62*wave(5*p),-3.62+2*reel+.62*wave(5*p+.25),5,3,-4+2*reel,5.1);
        r.rotation.z=-.63;line.position.set(0,8.4,0);line.rotation.z=.63+.06*wave(2*p);
        line.scale.y=14-6*reel;
        fish.position.set(0,-line.scale.y-1.16,0).applyQuaternion(line.quaternion).add(line.position);
        fish.rotation.z=.63+.41*wave(7*p);stage.turn=.23;stage.look=.37-.28*reel;
      });
    }
    case "npc_16": {
      part(l,[1,1,0,.37,5.7,.43,jade],[0,1.47,0,2,.85,1.1,leaf],[2.11,2.7,0,2.3,1.2,1.15,jade],
        [1.21,3.65,0,1.06,1.35,.8,leaf]);
      part(r,[0,1,0,.61,3.51,.68,wood],[-1.7,3.33,0,.46,3.46,.47,gold],[1.7,3.33,0,.46,3.46,.47,gold],
        [0,1.58,0,3.8,.45,.46,gold],[0,5,0,3.8,.46,.47,gold],[1,4,0,.47,1,.21,0xa9efff]);
      return loop(3.78,p=>{
        const study=bump(p,.05,.32,.7,.98);
        at(-3.22,-5.3+study,4.91,4-4.6*study,-5+.37*wave(p*2),6.21);
        stage.lean=.15*study;stage.turn=-.22*study;
      });
    }
    case "npc_17": {
      part(l,[3.56,.52,0,11.38,1.66,3.18,oak],[3.56,.45,1.61,9.78,.19,.11,wood]);
      part(r,[0,-1.38,0,3.16,1.21,2,wood],[0,-2,0,3.35,.35,2.1,steel],[0,-.42,0,1.22,1.1,1.12,ink]);
      const curl=part(root,[0,0,0,1.28,.39,.65,cream],[.54,.46,0,.32,.9,.65,cream]);
      return loop(2.34,p=>{
        const push=smooth(p,.09,.54)-smooth(p,.64,.99);
        at(-4.14,-5.8,5,4.52-5.5*push,-2.32+1.26*bump(p,.56,.68,.86,1),5.3);
        curl.visible=p>.25&&p<.84;curl.position.set(2.45-6*push,-3.43+1.6*wave(p-.24),6.71);
        curl.rotation.z=p*11;stage.turn=-.21*push;stage.lean=.06+.12*push;
      });
    }
  }
}

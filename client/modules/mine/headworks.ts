import * as T from "../../vendor/three.module.min.js";
import {VoxelBuilder, seededRand, pick} from "../../engine/voxel-builder.ts";
import type {MineRoom} from "./scene.ts";

export const isHeadworks=(site:string)=>["station","fork","copper","ford","camp","bend","west","nest","pool","cart","wind","moss","post"].includes(site);

// The local frame is 14 × 10; ore stations are specified in district units.
export function headworks(group:T.Group,r:MineRoom,rock:VoxelBuilder,lanes:{x:number;z:number}[]){
  const rand=seededRand(357+r.site.length);
  const set=new VoxelBuilder();
  let rear=false;
  const b=(...args:Parameters<VoxelBuilder["box"]>)=>(rear?set:rock).box(...args);
  const copper=r.site==="copper"||r.site==="west",fork=r.site==="fork";
  const river=r.site==="ford";
  const ticks:((t:number)=>void)[]=[];
  const iron=0x33313c,rim=0x817984,oak=0x804429,edge=0xbe7841,coal=0x1c1925;
  const shale=[0x393444,0x443b49,0x524451,0x594955,0x403949];
  const light=new VoxelBuilder();
  // On the near bank leave a sightline to actors crossing a side threshold.
  const nearExit=(s:number,z:number)=>lanes.some(p=>p.x*s>r.field!.room.rx-2&&
    (z-5)*group.scale.z>=p.z&&(z-5)*group.scale.z<p.z+2.7);
  function lantern(x:number,y:number,z:number){
    for(const s of [-1,1])b(x,y+s*.235,z,.37,.09,.34,iron);
    b(x,y+.32,z,.13,.15,.12,edge);
    light.box(x,y,z,.265,.4,.245,0xffdc86);
    const glow=new T.PointLight(0xff9b41,10,6);
    glow.position.set(x,y,z+.33);group.add(glow);
  }
  function timber(x:number,z:number,h:number){
    b(x,h/2,z,.34,h,.36,oak);
    b(x-.105,h/2,z+.183,.055,h,.02,edge);
    for(const y of [.24,h-.3]){
      b(x,y,z,.41,.22,.42,iron);
      b(x,y,z+.22,.08,.08,.035,rim);
    }
    b(x,.12,z,.56,.24,.52,0x615761);
  }
  function wheel(x:number,y:number,z:number,size:number){
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
      const d=i*i+j*j;
      if(d<=20)b(x+i*size,y+j*size,z,size*1.01,size*1.01,.15,
        d>=13?iron:d<2?0xe4aa58:i*j===0?rim:coal);
    }
  }
  // Dark broken strata are continuous behind the set, not a row of fence posts.
  for(let i=0;i<28;i++)for(let j=0;j<20;j++){
    const x=i*.5+.25,z=j*.5+.25;
    if(river&&Math.abs(x-7)<2.25)continue;
    const shade=Math.min(1,.48+.14*Math.min(x,14-x,z)+rand()*.09);
    b(x,-.56,z,.501,1.12,.501,pick([0x67545a,0x69575c,0x615460,0x62515a],rand()),{shade});
    if(rand()<.19)b(x,.008,z,.05+rand()*.19,.016,.05+rand()*.1,pick(shale,rand()));
    if(Math.min(x,14-x)<.6+rand()*.9&&Math.abs(z-5)>1.5){
      const h=Math.min(nearExit(Math.sign(x-7),z)?.23:5,rand()*.67+(z<4?(4-z)*.91:0));
      b(x,h/2,z,.51,h,.53,pick(shale,rand()));
      b(x,h,z,.52,.08,.55,0x765756);
    }
  }
  for(let i=0;i<18;i++){
    const x=.39+i*.78,curve=Math.pow((x-7)/7,4);
    let y=-.5;
    for(let j=0;j<12;j++){
      const h=.38+rand()*.63;
      const front=.39+curve*2.6+.27*Math.sin(i*.81+j*.64)+rand()*.48+(j>6?(j-6)*.27:0);
      b(x,y+h/2,(front-1)/2,.8,h+.02,front+1,pick(shale,rand()),{shade:j>6?.48:.85});
      if(j%3===0)b(x,y+.04,front,.8,.1,.15,j>6?coal:0x735352);
      y+=h;
    }
    const drop=.45+rand()*1.5;
    b(x,6.45-drop/2,1.6,.45,drop,.57,0x302937);
  }
  // Broken shoulders wrap the side exits. Walkable clips the lower courses
  // against the actual route; the southern lip stays below the game camera.
  for(const s of [-1,1])for(let i=0;i<14;i++){
    const z=.36+i*.71;
    const width=.79+rand()*.62+Math.max(0,z-7)*.55;
    const high=nearExit(s,z)?.21:z<3.3?5.7-z*.57:z<6.5?2.8:1.9-(z-6.5)*.4;
    for(let j=0;j<3;j++){
      const w=width*(1-j*.24),h=high*(.24+j*.36)*(.82+rand()*.29);
      const x=7+s*(7.15-w/2+j*.12);
      b(x,h/2-.34,z,w,h+.68,.78,pick(shale,rand()));
      b(x,h-.055,z,w+.05,.13,.79,j===1?0x674c4b:0x534653);
    }
    if(i%2===0)for(let j=0;j<5;j++){
      const u=7+s*(6.94-width-rand()*.91);
      b(u,.05,z+rand()*.51,.14+rand()*.26,.12+rand()*.19,.26,pick(shale,rand()));
    }
  }
  for(let i=0;i<25;i++){
    const x=.28+i*.56,h=.13+rand()*.43;
    if(!river||Math.abs(x-7)>2.3)b(x,h/2-.33,9.87,.59,h+.66,.4+rand()*.9,pick(shale,rand()));
  }
  // Wheel ruts, rock chips and fractures on the compacted working floor.
  const wear=seededRand(182+r.site.length);
  for(let i=0;i<42;i++){
    const x=1.3+wear()*11.4,z=3.25+wear()*5.84;
    if(river&&Math.abs(x-7)<3.1)continue;
    const sign=wear()<.5?-1:1;
    let offset=0;
    const length=2+wear()*5;
    for(let j=0;j<length;j++){
      offset+=wear()>.47?.06:0;
      b(x+j*.117,.004,z+sign*offset,.128,.009,.068,i%4?0x50434a:0x76605a);
    }
    if(copper||z>6.5){
      for(let j=0;j<4;j++)b(x+wear()*.53,.018,z+wear()*.28,.055+wear()*.12,.043,.082,
        pick(copper?[0x774936,0x99522f,0x594344]:shale,wear()));
    }
  }
  if(fork||r.site==="station"){
    // Cable run to the shaft and instrument panel above the siding.
    for(let j=0;j<46;j++){
      const x=1.36+j*.25;
      const y=(fork?3.47:4.48)-.43*Math.abs(Math.sin((x-2)*.86));
      b(x,y,1.92,.264,.081,.093,coal);
      b(x,y-.16,1.91,.264,.057,.09,0x665351);
    }
  }
  if(r.site==="station"){
    // Counterweighted cage, cable sheaves and sliding grille.
    const x=7.65;
    b(x,2.38,1.19,3.85,4.76,.5,coal);
    for(const s of [-1,1]){
      timber(x+s*2,1.76,4.8);
      b(x+s*1.58,2,1.72,.16,4,.23,rim);
      wheel(x+s*.73,4.23,2,.11);
      b(x+s*.74,3.82,1.87,.067,2.8,.08,rim);
      for(let j=0;j<8;j++)b(x+s*(1.88-j*.09),3.04+j*.11,1.93,.23,.2,.23,oak);
    }
    for(const y of [.16,2.85,4.87]){
      b(x,y,1.82,4.68,.28,.75,y>3?oak:iron);
      b(x,y+.09,2.21,4.7,.065,.07,y>3?edge:rim);
    }
    for(let i=0;i<14;i++){
      b(x-1.43+i*.22,1.5,1.91,.055,2.43,.08,0x716975);
      b(x-1.43+i*.22,.51,2,.22,.23,.09,i%2?coal:0xe3a041);
    }
    for(const y of [.8,1.72,2.51])b(x,y,1.97,3.22,.11,.13,iron);
    lantern(x,2.91,2.44);
    b(9.66,1.62,2.02,.46,.86,.24,iron);
    b(9.66,1.62,2.15,.38,.74,.04,rim);
    light.box(9.66,1.81,2.19,.15,.14,.055,0x96ed9a);
    b(9.66,1.44,2.19,.17,.14,.055,0xc44323);
    // Shift desk with pegboard, hanging picks, ledger and spare lamps.
    b(3.6,1.5,1.28,3.21,3,.54,oak);
    for(let j=0;j<8;j++)b(3.6,1.45+j*.2,1.59,3.1,.18,.14,j%2?0x945336:0x82432e);
    for(const u of [2.65,3.32,4]){
      b(u,2.15,1.73,.09,1,.1,edge);
      b(u,2.54,1.73,.55,.13,.17,rim);
      b(u-.23,2.44,1.73,.09,.14,.14,iron);
    }
    b(3.64,.55,2.04,3.35,1.1,.87,0x543433);
    for(let i=0;i<10;i++)b(2.17+i*.33,.55,2.5,.3,1,.09,i%2?oak:0x945331);
    b(3.64,1.13,2.07,3.61,.15,1.11,edge);
    b(3.61,1.24,2.15,.68,.07,.43,0xf9d5a1);
    lantern(2.37,1.51,2.18);
    for(let i=0;i<3;i++){
      const u=10.52+i*.65;
      b(u,1.23,1.75,.63,2.46,.76,0x32545b);
      b(u,1.25,2.14,.55,2.29,.06,0x467070);
      for(let j=0;j<3;j++)b(u,2.16-j*.1,2.18,.36,.04,.03,coal);
      b(u-.17,1.2,2.2,.07,.27,.08,rim);
    }
  }else if(fork){
    // Through line and curved siding, with a loaded ore tub.
    for(let i=0;i<28;i++){
      const x=.25+i*.5;
      b(x,.025,5,.21,.05,1.57,i%2?oak:0x683d30);
      for(const s of [-1,1])b(x,.079,5+s*.53,.501,.07,.095,rim);
    }
    for(let i=0;i<60;i++){
      const u=i/59,x=3.2+u*9,z=5-2.96*u*u*(3-2*u);
      if(i%3===0)b(x,.026,z,.18,.05,1.44,0x704435);
      for(const s of [-1,1])b(x,.085,z+s*.53,.17,.065,.12,0xa59483);
    }
    for(const u of [2,5.1,9.35,12.61])timber(u,1.39,3.8);
    b(7,3.79,1.41,11.36,.31,.45,oak);
    b(7,3.91,1.65,11.38,.06,.04,edge);
    for(const u of [3,10.92]){
      b(u,3.42,1.65,.05,.6,.07,iron);lantern(u,2.93,1.71);
    }
    // Feed from the entry wall into the shutoff valve.
    b(3.9,1.14,1.61,5.6,.22,.23,0x935237);
    b(6.6,1.84,1.61,.22,1.65,.23,0x995637);
    for(const u of [2.61,4.32,6.58])b(u,1.14,1.61,.18,.31,.32,iron);
    b(6.6,2.47,1.72,.89,.76,.18,0x575563);
    b(6.6,2.47,1.83,.69,.57,.07,0xf0cc95);
    for(let j=-2;j<=2;j++){
      b(6.6+j*.12,2.68-j*j*.023,1.88,.045,.073,.02,j===2?0xb73723:coal);
    }
    b(6.58,2.34,1.89,.1,.09,.04,iron);
    b(6.6,1.48,1.81,.2,.2,.32,iron);
    for(let i=0;i<4;i++)b(6.58+i*.046,2.35+i*.073,1.88,.06,.095,.04,0x8b3223);
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
      const d=i*i+j*j;
      if(d<=20&&(d>12||i*j===0))b(6.6+i*.094,1.48+j*.094,1.94,.1,.1,.13,0xbc4226);
    }
    for(const u of [10.25,11.57])wheel(u,.42,2.78,.075);
    for(let j=0;j<5;j++)b(10.92,.72+j*.18,2.2,1.87+j*.15,.19,1.07+j*.065,j===4?rim:iron);
    for(const u of [10.15,11.69])b(u,1.11,2.91,.125,.94,.09,0xa36b43);
    for(let i=0;i<20;i++)b(10+rand()*1.85,1.52+rand()*.28,1.89+rand()*.66,.34,.35,.34,pick(shale,rand()));
    b(2.34,.5,6.53,.11,1,.14,iron);
    b(2.34,1.1,6.53,.64,.36,.12,0xc9472a);
    b(2.34,1.1,6.61,.43,.085,.06,0xffdfac);
  }else if(r.site==="copper"){
    for(const u of [2.14,11.84]){
      timber(u,2.19,3.67);
      b(u,3.61,2.19,1.35,.24,.43,edge);
      lantern(u,2.46,2.56);
    }
  }else{
    const glow=(x:number,y:number,z:number,color:number,power=9)=>{
      const l=new T.PointLight(color,power,6);
      l.position.set(x,y,z);group.add(l);return l;
    };
    const prop=new VoxelBuilder(),p=prop.box.bind(prop);
    const detail=seededRand(724);
    const pillar=(x:number,z:number,h:number,w:number,c:number,tip:number)=>{
      b(x,h*.4,z,w,h*.8,w,c);
      b(x,h*.85,z,w*.71,h*.14,w*.71,c);
      light.box(x,h*.96,z,w*.41,h*.09,w*.41,tip);
      b(x-w*.23,h*.48,z+w*.51,w*.12,h*.44,.03,tip);
    };
    const north=lanes.some(p=>p.z< -2&&Math.abs(p.x)<1);
    switch(r.site){
      case "ford":{
        rear=true;
        b(7,-.58,5.4,4.62,.46,9.3,0x165563);
        for(let j=0;j<16;j++){
          const x=5.05+j*.26,h=1.1+Math.sin(j*.72)*.38;
          b(x,h/2-.24,1.26,.265,h+.3,.55,j%3?0x236678:0x429499);
          p(x,-.27,1.7,.29,.11,.55,0x8ec9bd);
        }
        for(let i=0;i<62;i++)p(5.16+detail()*3.68,-.335,2+detail()*7.24,.23,.035,.12,i%4?0x397d87:0x85b3ad);
        for(const s of [-1,1]){
          timber(7+s*2.58,3.19,2.65);lantern(7+s*2.58,2,3.54);
          for(const z of [4.29,5.71]){
            b(7+s*2.32,.09,z,.21,1.25,.21,oak);
            for(const y of [.41,.51,.61])b(7+s*2.32,y,z,.24,.056,.24,0xd49958);
            b(7+s*1.94,-.13,z,1.36,.25,.16,oak);
            if(r.stage)b(7,-.13,z,2.66,.21,.16,edge);
          }
          if(!r.stage)b(7+s*1.14,-.16,5,.15,.36,1.36,oak);
        }
        for(let i=-8;i<=8;i++){
          if(r.stage!==2&&Math.abs(i)<4)continue;
          b(7+i*.31,.015,5,.29,.105,1.69+detail()*.1,i%3?0xa56438:edge);
          for(const z of [4.36,5.64])b(7+i*.31,.074,z,.054,.02,.06,iron);
        }
        glow(7,.87,2,0x4de0fa);
        break;
      }
      case "camp":{
        rear=true;
        const ready=r.stage===2;
        for(const x of [3,7.5])timber(x,2.65,2.4);
        b(5.25,2.43,2.65,4.94,.16,.2,oak);
        for(let i=0;i<18;i++){
          if(!ready&&i>(r.stage?10:4))continue;
          const x=3+i*.26,y=2.54-.23*Math.sin(i*.18);
          b(x,y,2.06,.27,.16,2.36,i%3?0x3b736a:0x52867b);
          b(x,y-.15,3.18,.27,.26,.12,0xc1894a);
        }
        b(5.28,.17,2.03,3.55,.34,1.23,ready?0x446963:0x684641);
        b(3.95,.43,2,.67,.22,1.1,0xe2bb88);
        for(let i=0;i<12;i++)b(8.92+.85*Math.sin(i*.524),.16,2.44+.67*Math.cos(i*.524),.42,.32,.39,pick(shale,detail()));
        for(const u of [8.14,9.7])b(u,.91,2.38,.1,1.82,.11,iron);
        b(8.92,1.79,2.38,1.9,.12,.12,iron);
        b(8.92,1.45,2.38,.05,.68,.05,rim);
        b(8.92,.97,2.38,.93,.52,.78,coal);
        b(8.92,1.24,2.38,1.02,.09,.86,rim);
        for(const x of [6.05,6.54]){
          b(x,.54,2.38,.25,.32,.25,0xffebce);
          b(x,.707,2.38,.27,.045,.27,0x446287);
          b(x+.16,.55,2.38,.09,.15,.08,0xeee3c6);
        }
        lantern(3,1.79,2.92);
        if(ready){
          for(let j=0;j<8;j++)p(8.58+j*.1,.38,2.49,.12,.25+detail()*.41,.36,j%2?0xff6c22:0xffd558);
          const fire=glow(8.91,.68,2.8,0xff7427,14);
          ticks.push(t=>{fire.intensity=13+Math.sin(t*8)*2});
        }
        break;
      }
      case "bend":{
        rear=true;
        for(let j=0;j<18;j++){
          const x=1.4+j*.59,y=.23+j*.17,z=1.8+.45*Math.cos(j*.37);
          b(x,y/2,z,.61,y,1.15,pick(shale,detail()));
          b(x,y,z,.64,.12,1.25,0x89766c);
          if(j%4===0)b(x,y+.51,z+.52,.1,1.03,.12,oak);
          b(x,y+1,z+.52,.61,.095,.1,edge);
        }
        timber(3,2.94,3.28);
        for(let j=0;j<24;j++)b(3,.42+j*.105,3.14,j%5?.12:.29,.033,.035,0xf5cf8f);
        lantern(3,2.99,3.23);lantern(10.84,3.44,2.61);
        break;
      }
      case "west":{
        for(const s of [-1,1]){
          for(let i=0;i<13;i++){
            const x=7+s*(3.46+detail()*1.7);
            pillar(x,1.54+detail()*1.21,.6+detail()*2.7,.34,0x34787b,0xa3fbea);
          }
          glow(7+s*4,1.84,3,0x53f4e2);
          for(let j=0;j<4;j++)b(7+s*(3.84+j*.115),.23+j*.12,2.91,.22,.16,.17,0xf2efd7);
        }
        for(let i=0;i<22;i++)b(2.8+i*.39,3.32+.32*Math.sin(i*.47),1.14,.42,.24,.47,i%4?0x944a34:0xc0764b);
        break;
      }
      case "nest":{
        const c=r.cleared?0x388c80:0x8055a6,tip=r.cleared?0x87ffca:0xe7aaff;
        for(let i=0;i<28;i++){
          const x=1.72+i*.39;
          pillar(x,1.66+detail()*.62,.64+detail()*2.63,.42,c,tip);
          light.box(x,4.5-detail()*.78,1.34,.086,.14,.086,tip);
        }
        pillar(north?4.53:7,2.36,4.27,1.13,c,tip);
        for(let i=0;i<52;i++)light.box(7+3.65*Math.cos(i*.121),.016,5.48+2.27*Math.sin(i*.121),.21,.026,.17,tip);
        const core=glow(7,2.23,3.24,tip);
        ticks.push(t=>{core.intensity=12+3*Math.sin(t*2)});
        break;
      }
      case "cart":{
        rear=true;
        for(const x of [7.7,10.32])wheel(x,1.71,2.58,.107);
        glow(10,2.3,3.37,0xffac60,7);
        for(let j=0;j<6;j++)b(9,.13+j*.22,2,4.21-.17*j,.23,1.52-j*.09,j%2?0x874933:0x975636);
        for(const u of [7.78,9,10.22]){
          b(u,.67,2.78,.13,1.26,.09,iron);
          for(const y of [.19,1.12])b(u,y,2.85,.08,.08,.06,rim);
        }
        b(9,1.32,2,3.63,.19,1.39,iron);
        for(let i=0;i<13;i++){
          b(1.5+i*.85,.022,3.76,.16,.053,1.25,oak);
          for(const z of [3.33,4.19])b(1.5+i*.85,.078,z,.86,.072,.08,rim);
        }
        timber(3.4,1.95,3.15);lantern(3.4,2.48,2.32);
        break;
      }
      case "post":{
        for(let i=0;i<7;i++){
          const x=1.66+i*1.75,z=1.54+i%2*.99,h=3.52+i%2*.78;
          timber(x,z,h);b(x,h,z,2.31,.29,.41,edge);
          for(const s of [-1,1])for(let j=0;j<6;j++)
            b(x+s*j*.132,h-.87+j*.133,z,.22,.24,.22,oak);
          b(x,1.35,z+.206,.32,.53,.04,0xd3a168);
          for(let j=0;j<=i%3;j++)b(x,1.5-j*.13,z+.24,.21,.048,.04,coal);
          if(i===1||i===5)lantern(x,2.52,z+.29);
        }
        for(let j=0;j<5;j++){
          b(5.72,.16+j*.29,2.55,2.42,.27,.42,j%2?oak:edge);
          b(5.72,.16+j*.29,2.79,2.1,.04,.04,0x643724);
        }
        break;
      }
      case "moss":{
        for(let j=0;j<30;j++)for(let k=0;k<11;k++){
          const x=1.2+j*.4,z=1.12+k*.4;
          if(k>6+1.35*Math.sin(x*1.67)+detail()*2.5)continue;
          const path=lanes.some(q=>Math.abs(q.x-(x-7)*group.scale.x)<.99&&Math.abs(q.z-(z-5)*group.scale.z)<.99);
          const slope=(1.45+.78*Math.cos(x*.62)+.37*Math.sin(x*1.7+z)-k*.29);
          const h=path||k>=7?.025:Math.max(.04,slope+detail()*.21);
          if(h>.04)b(x,h/2,z,.41,h,.41,0x29443d);
          b(x,h,z,.42,.061,.42,pick([0x356742,0x477642,0x296448,0x477d4c],detail()));
          if(detail()<.28)light.box(x,h+.05,z,.09,.055,.07,0x66e599);
          if(!path&&k<7&&detail()<.13){
            b(x,h+.12,z,.06,.24,.06,0xc7d59a);
            light.box(x,h+.25,z,.24,.08,.22,0x6bd5b8);
          }
        }
        for(let i=0;i<16;i++){
          const x=3+i*.53,z=5.95+Math.sin(i*.33)*1.09+i%2*.36;
          light.box(x,.018,z,.23,.035,.16,0x53e8a2);
          light.box(x+.2,.02,z,.09,.038,.17,0x8eea79);
        }
        for(const x of [3.3,9.3]){
          const l=glow(x,2.46,3.22,0x71ffa3);
          ticks.push(t=>{l.intensity=8+2*Math.sin(t*1.4+x)});
        }
        break;
      }
      case "pool":{
        for(let j=-6;j<=6;j++){
          const w=Math.sqrt(43-j*j)+.53*Math.cos(j*1.32);
          b(7,.043,2.72+j*.26,w*1.17,.091,.275,0x186274);
          for(const s of [-1,1]){
            const x=7+s*w*.58,z=2.72+j*.26;
            const h=.26+detail()*.39+(6-j)*.045;
            b(x,h/2,z,.64,h,.42,0x455365);
            b(x,h,z,.65,.08,.43,0x63777b);
            b(x,.19,z,.68,.055,.44,0xb4c6ac);
            b(x+s*.46,h*.23,z,.51,h*.46,.46,0x384351);
          }
        }
        for(let i=0;i<17;i++){
          const x=2.15+i*.58,h=.4+detail()*2.41;
          b(x,4.54-h/2,1.94,.45,h,.49,0x434657);
          b(x,4.54-h,1.94,.21,.37,.27,0x68778b);
        }
        for(let i=0;i<25;i++)b(4+detail()*6,.096,1.88+detail()*1.72,.29,.017,.047,0x62a5ad);
        for(let j=0;j<6;j++)b(7,4.58-j*.29,2.72,.78-j*.12,.32,.81-j*.12,0x597084);
        const ring=new VoxelBuilder();
        for(let j=0;j<32;j++){
          const a=j*Math.PI/16;
          ring.box(Math.cos(a),0,Math.sin(a),.14,.018,.14,0x9ce5ed);
        }
        const ripple=ring.toMesh({emissive:0x62cede,emissiveIntensity:.6});
        ripple.position.set(7,.12,2.72);
        const materials=Array.isArray(ripple.material)?ripple.material:[ripple.material];
        for(const material of materials)material.transparent=true;
        group.add(ripple);
        ticks.push(t=>{
          const age=(t*.79)%1;
          ripple.scale.set(.12+age*1.42,1,.12+age*1.42);
          for(const material of materials)material.opacity=.94*(1-age);
        });
        p(0,0,0,.086,.19,.086,0xc3ffff);
        glow(7,1.34,2.9,0x60dfff,10);
        break;
      }
      case "wind":{
        rear=true;
        for(const [x,y,size] of [[3.48,3.08,.68],[7.44,2.44,1.74],[11.36,1.32,.54]] as const){
          for(let j=-9;j<=9;j++){
            const u=x+j*size*.15,mid=y+.063*j+.13*Math.cos(j*.71);
            const h=Math.sqrt(86-j*j)*size*.076+detail()*.14;
            b(u,mid,1.94,size*.16,2*h,.28,0x121421);
            for(const s of [-1,1]){
              for(let k=0;k<3;k++){
                const v=mid+s*(h+.16+k*.32);
                b(u,v,2.04+detail()*.28,size*.18,.36,.54,
                  pick([0x414153,0x504754,0x605765,0x3b3546],detail()));
                if(k===0&&j%3===0)b(u,v,2.51,size*.19,.078,.21,0x89939b);
              }
            }
          }
        }
        timber(5.1,3,2.25);
        for(let i=0;i<14;i++)p(i*.12,.06*Math.sin(i*.72),0,.14,.23,.06,i%4?0xcc5134:0xffbb62);
        glow(7,1.96,3,0x9cdafa);
        break;
      }
    }
    if(rear){
      const backdrop=set.toMesh();
      group.add(backdrop);
      if(!river){
        const scale=r.capacity?.84:.93;
        backdrop.scale.z=scale;
        for(const child of group.children)if(child instanceof T.PointLight)child.position.z*=scale;
      }
      rear=false;
    }
    if(river||r.site==="pool"||r.site==="wind"||r.site==="camp"&&r.stage===2){
      const moving=prop.toMesh({emissive:river?0x15505d:r.site==="camp"?0xff6622:0x341e15,emissiveIntensity:.4});
      group.add(moving);
      ticks.push(t=>{
        if(river)moving.position.z=.27*Math.sin(2*t);
        else if(r.site==="pool")moving.position.set(7,2.97-2.81*((t*.79)%1)**2,2.72);
        else if(r.site==="wind"){
          moving.position.set(5.1,2.11,3);
          moving.rotation.set(0,.19*Math.sin(t*4),.13*Math.sin(t*6));
        }else moving.scale.y=.94+.1*Math.sin(t*9);
      });
    }
  }
  // Keep the face behind the work strip even in shallow chambers.
  const oreRock=new VoxelBuilder();
  const oreBox=oreRock.box.bind(oreRock);
  const scaleZ=setHasBackdrop(r.site)?(r.capacity?.84:.93):1;
  for(const [k,n] of (r.nodes??[]).entries()){
    if(!copper&&!n)continue;
    const x=7+(-2.4+1.5*k)/group.scale.x;
    if(river){
      for(let j=0;j<5;j++)b(3.21+k*.53,.19+j*.094,2.14,.42,.13,.54,j%2?0x964529:edge);
      continue;
    }
    for(let j=0;j<6;j++){
      const u=x+(j-2.5)*.25/group.scale.x;
      const seam=copper?1.12+Math.sin(u*1.21)*.52+(rand()-.5)*.46:.21;
      const face=5-2.37/group.scale.z-.16+rand()*.16;
      const h=copper?seam+.61+rand()*1.17:.42+rand()*.21;
      oreBox(u,h/2,face-.48,.28/group.scale.x,h,.97,pick(shale,rand()));
      if(copper){
        const foot=seam*.84;
        b(u,foot/2,face-.05,.29/group.scale.x,foot,.45,pick(shale,rand()));
        b(u,foot*.25,face+.15,.31/group.scale.x,foot*.5,.25,0x624847);
      }
      if(!n)continue;
      const thickness=copper?1+Math.floor(rand()*n*2.7):1+Math.floor(rand()*3);
      for(let t=0;t<thickness;t++){
        const y=seam+t*.145;
        oreBox(u,y,face,.26/group.scale.x,.17,.21,pick([0xb44c29,0xe77737,0x98402a,0xd2612c],rand()));
        if(rand()<.31)light.box(u-.046,y+.03,(face+.11)/scaleZ,.126,.07,.035,0xffb755);
      }
      b(u,.09,face+.18,.24,.18,.23,j%3?0x754034:0xe58445);
    }
  }
  const lit=light.toMesh({emissive:0xffa343,emissiveIntensity:.53});
  if(copper||(!river&&r.nodes?.some(Boolean)))group.add(oreRock.toMesh());
  lit.scale.z=scaleZ;
  group.add(rock.toMesh(),lit);
  return ticks.length?(t:number)=>{for(const tick of ticks)tick(t)}:undefined;
}
function setHasBackdrop(site:string){
  return ["camp","cart","bend","wind"].includes(site);
}

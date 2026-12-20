import { normalizeSlotList, type Appearance } from "./skeleton.ts";
import type { HairWriter } from "./hair-fit.ts";

// 横坐标、宽度、发梢离额顶的距离、偏梳量。中央长束从两眼之间落下。
type Fringe = [number, number, number, number][];
const fringes = {
  artist: [[-4.3,1.85,3.8,-.36],[-2.62,2.02,2.7,-.87],[-.5,2.47,2.1,-1.12],[1.35,1.48,1.18,-.83],[3.42,2.76,1.7,.88]],
  ringlet: [[-3.75,2.78,2.56,-.8],[-1.7,1.66,.87,-.66],[.22,2.5,1.26,1],[2.57,2.4,2.04,1.18],[4.46,1.64,3.4,.42]],
  feather: [[-4.36,1.58,3.77,-.4],[-2.59,1.95,2.34,-.51],[-.9,1.63,2.68,.6],[.47,1.45,3.88,-.39],[2.14,1.91,1.93,.76],[4.13,2,3.07,.69]],
  mane: [[-4.2,1.95,2.64,-1.2],[-2.75,1.32,1.61,-.32],[-1.14,2.23,2.81,1.21],[.64,1.58,1.81,.73],[2.18,1.83,2.23,-.48],[4.08,2.15,2.95,1.08]],
  knot: [[-4.1,2.23,3.1,-.29],[-2.11,1.93,1.96,-.85],[-.52,1.55,1,-.7],[1.25,2.1,1.3,.95],[3.76,2.74,2.64,.74]],
  crop: [[-4.3,1.9,2.8,-.25],[-2.5,2.1,2.2,-.6],[-.4,2.4,2.9,-.8],[1.6,1.6,1.2,.2],[3.5,2.4,2.4,.6]],
  page: [[-4.4,1.6,3.6,0],[-2.9,1.6,2.8,0],[-1,2.3,2.65,0],[.9,1.6,2.85,-.2],[2.6,1.9,2.2,.4],[4.3,1.7,3.4,.1]],
  curtain: [[-4.3,1.8,3.4,-.45],[-2.7,2,2.1,-.7],[-1.2,1.6,1.3,-.45],[.8,2.25,2.2,.7],[2.9,2.4,2.7,.85],[4.45,1.5,4,.24]],
  heart: [[-4.4,1.6,3.3,-.25],[-2.7,2.2,2.3,-.35],[-.75,1.65,3,.5],[.75,1.7,2.65,-.48],[2.65,2.1,2.1,.3],[4.3,1.8,3.4,.4]],
  tufts: [[-4.5,1.45,3.4,-.55],[-3,1.9,1.9,.5],[-1.25,1.95,2.7,.6],[.35,1.6,3.75,-.3],[2,2.2,2.35,-.65],[4,2,3.3,.6]],
  swept: [[-4.4,1.5,2.6,-.4],[-2.7,2.3,1.9,-.8],[-.6,2.4,1.35,-.9],[1.45,1.8,.75,.25],[3.5,2.6,1.7,.8]],
  wave: [[-4.2,2,3.5,-.2],[-2.4,2,2.5,-.65],[-.5,2.4,3.1,-.8],[1.4,1.7,2.5,-.8],[3.1,1.8,1.6,.4],[4.45,1.4,3.7,.3]],
} satisfies Record<string, Fringe>;
type Cut = keyof typeof fringes;

// 发束序号、束内偏移、离发根的距离、宽度占比、高度。用发束自己的表面定位，
// 不随镜头闪动。双马尾把光留给发圈下的弧面，额前只保留明暗分区。
type Glint = [number,number,number,number,number];
const sheen: Record<Cut, Glint[]> = {
  artist: [[1,.15,2.06,.63,.37],[2,-.14,1.71,.56,.38],[2,.23,1.34,.17,.28]],
  ringlet: [[3,.03,1.69,.77,.53],[4,-.09,1.99,.55,.35]],
  feather: [[0,.11,2.33,.71,.34],[1,-.19,1.93,.54,.43],[3,.04,1.45,.46,.36]],
  mane: [[2,-.21,1.65,.31,.56],[3,-.19,1.25,.46,.29],[5,.18,2.1,.41,.42]],
  knot: [[0,.24,2.02,.39,.32],[1,-.12,1.6,.68,.32]],
  crop: [[1,-.18,1.82,.48,.36],[2,-.26,1.62,.39,.43],[2,.06,1.29,.21,.28]],
  page: [[0,.26,2.35,.48,.32],[1,-.06,2.06,.94,.54],[2,-.23,2.02,.52,.31]],
  curtain: [[3,.22,1.32,.37,.37],[4,-.15,1.76,.51,.52],[4,.19,2.22,.21,.43]],
  heart: [],
  tufts: [[0,.05,2.12,.39,.61],[2,0,1.34,.52,.34],[3,-.14,1.86,.32,.35]],
  swept: [[0,.06,1.71,.43,.33],[1,.02,1.47,.73,.44],[2,-.23,1.22,.35,.29]],
  wave: [[2,-.24,2.19,.42,.47],[2,.09,1.83,.27,.49],[3,-.18,1.48,.5,.38]],
};

// 镇民用自己的头饰或工作服选分缝，同一人的工作服、便服成对处理。
const signatures: Record<string,Cut> = {
  npc_kingsley_hair:"swept", npc_baker_beret:"wave", npc_baker_casual_dress:"wave",
  npc_toby_hair_tuft:"tufts", npc_florist_hat:"curtain", npc_claire_exoskeleton:"curtain",
  npc_blacksmith_bandana:"swept", npc_renn_spikes:"swept", npc_engineer_goggles:"tufts",
  npc_watt_ahoge:"tufts", npc_vera_hair:"page", npc_marcie_hair:"wave",
  npc_sailor_cap:"crop", npc_belle_straw_hat:"heart", npc_mayor_tophat:"swept",
  npc_buck_hair:"swept", npc_fia_cocktail_clip:"wave", npc_keeper_cap:"swept",
  npc_finn_straw_hat:"crop", npc_oak_leaf_clip:"swept", npc_carpenter_pencil:"tufts",
  npc_doctor_coat:"curtain", npc_wendy_sweater_dress:"curtain",
};

export function everydayHair(part:HairWriter, app:Appearance, width:number, height:number, base:number) {
  const o=app.outfit, style=o.hairStyle??"bob";
  const hats=normalizeSlotList(o.headwear);
  const has=(id:string)=>hats.includes(id);
  const signature=[...hats,o.top??""].find(key=>Object.hasOwn(signatures,key));
  // Keep the paired town costumes on their established cuts.
  const special=o.top?.startsWith("npc_") && (style==="art_long"||style==="dragon_long") ? undefined :
    style==="art_long"?"artist":style==="noble_long"?"ringlet":style==="wild_spiky"?"mane":
    style==="dragon_long"?"feather":style==="guofeng_long"?"knot":undefined;
  const cut=special??(signature?signatures[signature]:style==="short"?"crop":style==="bob"?"page":
    style==="long"?"curtain":style==="twintails"?"heart":style==="whale_short"?"wave":"tufts");
  const covered=hats.some(id=>/hat|beret|_cap$/.test(id));
  const highBrow=has("npc_engineer_goggles")||has("npc_blacksmith_bandana");
  const bob=style==="bob", twin=style==="twintails";
  const long=style==="long"||style==="dragon_long"||style==="art_long";
  const fia=has("npc_fia_cocktail_clip"), ranger=has("npc_oak_leaf_clip");
  const claire=has("npc_florist_hat")||o.top==="npc_claire_exoskeleton";
  const curls=fia||claire;
  const wind=has("npc_marcie_hair")||has("npc_baker_beret");
  const rough=style==="spiky"||style==="whale_short"||cut==="tufts";
  // 以头宽 10、高 9.6 为坐标系；高光混色而非单纯提亮，黑白染发也有层次。
  const mix=(c:number,t:number)=>[0,8,16].reduce((n,i)=>n|
    (Math.round(((base>>i)&255)*(1-t)+((c>>i)&255)*t)<<i),0);
  const deep=mix(0x20152f,.34), shade=mix(0x21162d,.18), soft=mix(0xffeee4,.155);
  const light=mix(0xfff8eb,covered ? .22 : .38);
  const glints=highBrow ? [] : sheen[cut];
  const sunlit=mix(0xffeee4,.08);
  const b=(x:number,y:number,z:number,w:number,h:number,d:number,col=base,edge=true)=>
    part.box(x*width/10,y*height/9.6,z,w*width/10,h*height/9.6,d,col,edge);
  b(0,9.76,-.12,11.35,1.64,10.46);
  b(0,5.62,-4.94,11.32,8.82,1.68,shade);
  b(0,9.25,4.67,10.55,1.84,1.17,shade);
  if(!covered){
    b(0,10.46,-.25,9.6,1.05,8.64);
    const split=cut==="swept"||cut==="artist"?2:cut==="ringlet"?-2:cut==="curtain"?-1:0;
    for(const s of [-1,1]){
      const span=4.65-s*split;
      b(split+s*span/2,10.87,1.47,span-.17,.72,5.62,s<0?soft:base);
      if(s===(cut==="curtain"?1:-1))
        b(split+s*span*.54,11.24,2,span*.53,.16,.66,soft,false);
    }
    if(cut==="crop"||cut==="wave"||cut==="heart"){
      const dir=cut==="wave"?-1:1;
      b(dir*1.31,11.41,.09,1.44,1.2,1.32);
      b(dir*.64,12.09,.13,1.71,.78,.98,soft);
      b(-dir*.47,11.8,.12,.81,.55,.81);
    }
    if(style==="whale_short"){
      b(-2.52,11.39,3.16,3.64,1.29,2.82);
      b(-1.66,12.06,3.34,1.87,.78,1.63,soft);
      b(3.04,10.95,-1.54,2.93,.95,3.64);
    }else if(rough){
      for(const [x,y,z] of [[-4,10.8,2.4],[-1.7,11.4,-1],[2.5,11.22,1.4],[4.8,10.28,-2]]){
        b(x,y,z,2,1.25,1.92);
        b(x-.68,y+.72,z,.94,.68,1.07,soft);
      }
    }
  }
  if(has("npc_toby_hair_tuft")||has("npc_watt_ahoge")||has("npc_engineer_goggles")){
    const s=has("npc_toby_hair_tuft")?-1:1;
    b(s*.9,12.28,1.88,1.13,2.12,1.08);
    b(s*.13,13.31,1.81,1.84,.81,.97,soft);
    b(-s*1.1,12.92,1.75,.81,.91,.79);
  }
  if(has("npc_blacksmith_bandana")||has("npc_renn_spikes")){
    for(const s of [-1,1]){
      b(s*5.25,10.29,1.13,2.47,1.77,3.52);
      b(s*6.49,10.98,1.36,1.46,1.49,2.13,soft);
      b(s*7.44,11.58,1.42,.8,.94,1.14);
      b(s*7,8.71,-2.12,2.41,.91,1.66);
    }
  }
  for(const [i,[x,w,len,dx]] of fringes[cut].entries()){
    const end=9.6-len, z=highBrow?4.86:5.12+(i%3)*.14;
    const root=covered||highBrow?10.12:10.96-(Math.abs(x)*.13);
    const tone=glints.some(([lock])=>lock===i) && !covered ? sunlit : base;
    b(x,(root+end+.53)/2,z,w+.16,root-end-.53,1.53,tone);
    b(x+dx*.54,end+.64,z+.17,w*.81,1.24,1.19,tone);
    if(dx!==0)b(x+dx,end-.12,z+.21,w*.47,.79,.91,tone);
    for(const [lock,offset,drop,span,h] of glints){
      if(lock!==i)continue;
      const y=Math.max(end+.59,root-drop);
      b(x+w*offset,y,z+.79,w*span,h,.16,light,false);
    }
  }
  if(special){
    const wild=cut==="mane", knot=cut==="knot", wave=cut==="ringlet", art=cut==="artist";
    if(!covered){
      if(knot){
        b(0,11.76,-2.51,4.04,2.31,3.88,shade);
        b(0,12.58,-2.41,3.12,1.64,3.08);
        b(0,11.56,-2.38,4.19,.47,4.38,0xb69351);
        b(0,11.58,-.12,.91,.89,.44,0x69ad9a);
      }else if(wild){
        for(const [x,y,z,dir] of [[-4,10.6,1,-1],[-2,11,4,-1],[.4,11.27,2,1],[3,10.78,3,1],[4.7,10,-2,1],[-1,11,-2,1]]){
          b(x,y,z,2.36,1.83,2.12);
          b(x+.8*dir,y+.84,z,1.63,1.36,1.65);
          b(x+1.48*dir,y+1.51,z,.75,.79,1.01,soft);
        }
      }else{
        const dir=art?-1:1;
        b(dir*1.83,11.06,3.21,4.63,1.47,3.06);
        b(dir*1.23,11.88,3.53,2.42,.59,1.74,soft);
        if(cut==="feather"){
          b(-.55,12.13,1.4,.91,2.04,1.1);
          b(.21,13.01,1.4,1.58,.58,.81,soft);
        }
      }
    }
    for(const s of [-1,1]){
      b(s*5.23,6.17,-.32,1.73,7.91,8.74,shade);
      b(s*5.13,6.84,3.94,1.93,6.48,2.8);
      b(s*5.78,7.39,.13,1.13,5.13,5.93);
      b(s*5.02,4.08,4.83,1.33,3.4,1.46);
      if(wild||art){
        for(let j=0;j<3;j++){
          const y=8.85-j*2.43,z=2.85-2.37*j;
          b(s*6.07,y,z,2.18,2.4,2.79);
          b(s*7,y+.11,z,1.42,1.41,1.7,soft);
          if(wild)b(s*7.75,y+.6,z,.86,.8,.99);
        }
      }
      if(wild)continue;
      const len=art?(s<0?4.68:1):wave?5.63:knot?5.84:3.3;
      b(s*5.61,1.73,-1.85,1.73,6.58,5.78,shade);
      b(s*5.12,(4-len)/2,4.46,knot?1.07:1.62,len+4,1.72);
      b(s*4.79,-len+.13,4.61,.88,2.33,1.36,soft);
      if(wave){
        for(const [x,y,z,w] of [[6,5,3,2.18],[6.68,2.86,3.68,2.14],[6.38,.91,4.61,1.88],[5.65,-.65,5,1.75],[6,-2.25,5,1.65],[6.69,-3.73,4.74,1.48],[6.1,-5,4.46,1.16],[5.46,-5.72,4.5,.82]]){
          b(s*x,y+s*.41,z,w,2.46,w+1);
          b(s*x,y+s*.41+.52,z+w/2+.52,w*.8,.41,.19,soft,false);
        }
      }else if(!knot){
        b(s*6.15,.52,1.54,1.46,4.84,2.46);
        b(s*6.77,-1.35,1.9,1.25,2.29,1.74);
        b(s*7.45,-1.89,2.04,.91,.89,1.07,soft);
      }
    }
    // Each cut has its own rear silhouette and broken tips.
    const lengths=wild?[2.53,1.47,.47,1.68,2.75]:art?[-3.26,-6.3,-9.92,-7.82,-4.3]:
      wave?[-7.5,-9.4,-8.12,-10.13,-7.66]:knot?[-5.81,-8.04,-10.54,-8.04,-5.81]:[-5.78,-8.28,-6.14,-8.86,-4.88];
    for(const [i,end] of lengths.entries()){
      const x=(i-2)*2.26,s=Math.sign(x),z=-5.41-(i%2)*.37;
      const drift=art?-.91:knot?-.57*s:wild?s:1.14*s;
      b(x,5,z,2.56,10.1,1.63,i%2?base:shade);
      b(x,(end+4)/2,z,2.38,4-end,1.76);
      b(x+drift*.52,end+1.28,z-.45,1.91,4.07,1.52,i%2?soft:base);
      b(x+drift,end-.83,z-.38,1.16,1.74,1.23);
      b(x+drift*1.49,end-1.78,z-.31,.68,.75,.85,soft);
      if(!knot){
        b(x+drift*.52,4-i*.34,z-.96,1.56,4.21,1.27);
        if(i<3)b(x+drift*.52,5.21-i*.34,z-1.62,i===1?1.49:.93,.39,.16,soft,false);
      }
      if(art){
        b(x-.58,1.84-i*.54,z-1.12,1.35,2.29,1.23,shade);
        b(x-.91,.42-i*.54,z-1.11,.81,1.18,1.16,soft);
      }
      if(wave||cut==="feather"){
        for(let j=0;j<5;j++){
          const offset=wave?Math.sin(i+j*1.43):s*j*.41;
          b(x+offset,.87-j*1.57,z-1.04,1.83-j*.17,2.07,1.04,j===2?soft:j===3?shade:base);
        }
      }
    }
    if(knot){
      for(const s of [-1,1])for(let j=0;j<5;j++)
        b(s*(4.91-j),7.8-j*.61,-6.39,2.04,1.31,1.18,j%2?base:soft);
      b(0,4.32,-6.92,2.12,1.06,.89,0xb69351);
      b(0,4.32,-7.41,.84,.78,.25,0x69ad9a);
      b(0,1.04,-6.79,2.16,5.83,1.76);
      b(.21,-2.67,-6.82,1.55,2.91,1.39,soft);
    }
    return;
  }
  for(const s of [-1,1]){
    const sideEnd = long || bob ? .58 : twin ? 2.85 : 4.9;
    b(s*5.29,(9.72+sideEnd)/2,-.53,1.68,9.72-sideEnd,8.35,shade);
    b(s*5.21,7.9,3.74,1.83,4.87,2.98);
    b(s*5.94,7.84,.31,.86,4.6,4.55);
    if(s<0 || twin)b(s*6.36,bob?7.48:8.14,.47,.13,.49,twin?1.24:2.46,soft,false);
    if(rough||wind||long){
      b(s*6.18,7.67,2.62,1.64,2.41,2.13);
      b(s*6.98,6.93,2.58,.89,1.51,1.23,soft);
      b(s*7.51,6.47,2.63,.53,.64,.68);
    }
    b(s*5.12,5.36,4.64,1.33,3.7,1.65);
    b(s*4.95,3.45,4.56,.78,1.58,1.36,soft);
    if(bob||long){
      b(s*5.52,3.32,2.75,1.8,6.5,3.96);
      b(s*5.03,2.13,4.54,1.22,4.24,1.58,soft);
      b(s*6.02,3.08,-1.46,1.31,6.23,4.53);
      if(bob){
        b(s*5.35,.24,.46,2.15,2.46,6.32);
        b(s*(wind?6.38:4.9),-.57,3.53,1.44,1.87,2.24,shade);
        b(s*(wind?7.02:4.48),-.95,3.89,.91,1.15,1.55);
      }else{
        const length=fia ? (s<0?6.3:2.42) : claire?5.4:s<0?4.15:3.35;
        b(s*5.34,-length*.36,3.84,1.63,length,2.28);
        b(s*4.82,-length*.82,4.04,1.21,length*.54,1.63,soft);
        b(s*4.4,-length*1.12,3.9,.83,1.34,1.18);
        b(s*5.94,-2.53,-2.08,1.84,6.92,3.55,shade);
        b(s*6.4,-4.38,-1.82,1.55,4.23,2.24);
        b(s*(curls?7.13:5.94),-6.41,-1.98,1.14,2.26,1.62);
        if(!curls){
          b(s*6.84,-2.34,-.66,1.21,3.25,1.77,soft);
          b(s*7.56,-3.48,-.88,.82,1.22,1.17);
        }
        if(claire || (fia && s<0)){
          b(s*7.09,1.1,.28,1.77,3.4,2.69,soft);
          b(s*7.88,-.32,.71,1.16,2.08,1.65);
          b(s*7.26,-1.5,1.2,1.18,1.24,1.4);
          // 花房长卷发两侧向外翻；菲娅把一侧发束拢到肩前。
          const reach=fia?8.3:7.65;
          b(s*7.05,-2.91,1.31,1.6,2.52,1.92,shade);
          b(s*reach,-4.21,1.72,1.71,2.19,1.92);
          b(s*(reach+.74),-4.91,1.83,1.13,1.51,1.38,soft);
          b(s*(reach+1.38),-4.52,1.78,.78,.89,1.17);
          b(s*7.08,.95,1.65,1.11,.53,.22,light,false);
        }
        if(fia && s<0){
          b(-5.94,1.83,4.35,1.85,3.27,2.36);
          b(-6.32,.25,4.82,1.33,1.83,1.53,soft);
          b(-5.87,-1.04,4.99,1.23,1.63,1.14);
          b(-5.31,-2.34,5.02,1.09,1.65,1.22,shade);
        }
        if(ranger && s>0){
          // 橡叶夹同侧的细编发，向肩前收束。
          for(let j=0;j<7;j++){
            const odd=j%2===1;
            b(5.28-j*.105+(odd ? .32 : 0),2.82-j*1.04,5.1,1.31,1.45,1.29,odd?shade:base);
          }
          b(4.68,-4.27,5.1,1.23,.67,1.2,0x526046);
          b(4.63,-4.3,5.74,.52,.47,.16,0xe3b957,false);
          b(4.43,-5.27,5.04,1.02,1.52,.99);
        }
      }
    }else{
      b(s*5.36,5.02,-3,1.71,5.33,3.65);
      b(s*5.21,2.55,-3.66,1.3,2.43,2.34,shade);
      if(rough||cut==="crop"){
        b(s*6.15,6.05,2.26,1.38,1.63,1.78);
        b(s*6.79,6.68,2.16,.75,.89,1.33,soft);
      }
      if(has("npc_buck_hair")||has("npc_mayor_tophat"))b(s*5.65,5.53,4.77,.58,2.31,1.55,0xad9c91,false);
    }
    if(twin){
      const band=has("npc_belle_straw_hat")?0x3373af:0xdc5067;
      b(s*6.51,7.35,-1.7,1.69,2.27,2.62,band);
      b(s*6.63,7.46,-.27,.93,1.22,.51,0xffd58e);
      b(s*7.95,7.15,-1.87,2.3,2.57,2.84);
      b(s*8.68,4.73,-1.92,2.77,4.55,3.4);
      b(s*8.18,4.76,-.34,1.37,4.58,1.12,soft);
      b(s*8.26,6.08,.27,1.07,.44,.18,light,false);
      b(s*8.93,1.63,-2.46,2.55,4.23,3.24,shade);
      b(s*9.73,1.38,-1.7,1.47,3.27,2.44);
      b(s*10.38,.53,-1.51,1.19,1.85,1.72);
      b(s*8.72,-.45,-1.37,1.79,2.93,2.1);
      b(s*8.1,-1.97,-1.21,1.24,1.54,1.52,soft);
    }
  }
  if(long)b(0,-2.13,-4.93,11.35,8.87,2.23,deep);
  for(let i=-2;i<=2;i++){
    const end=long ? -8.52+Math.abs(i)*.97 : bob ? -1.26 : 1.44+Math.abs(i)*.31;
    const drift=i===0 ? -.3 : Math.sign(i);
    const z=-5.34-(i%2===0 ? .32 : 0);
    b(i*2.26,(end+10.04)/2,z,2.49,10.04-end,1.61,i%2===0||long?base:shade);
    b(i*2.26-drift*.37,end+.2,z,1.66,1.91,1.41,i%2===0?base:shade);
    if(long){
      b(i*2.26+drift*.52,1.24,z-.51,2.12,6.55,1.46,base);
      b(i*2.26+drift*.86,-2.25,z-.56,1.54,3.31,1.53,soft);
      b(i*2.26+drift*.53,-4.28,z-.61,1.11,1.63,1.22,base);
      b(i*2.26-drift*.85,end-.91,z,.96,1.23,1.17,base);
    }else if(!bob){
      b(i*2.26-.51,3.73+drift*.73,z-.68,1.65,3.05,1.04,base);
      b(i*2.26-.88,2.19+drift*.73,z-.72,.92,1.48,.86,base);
    }
    if(i<1 && !rough){
      const y=7.8-(i+1)**2*.39-(long?1.26:0);
      b(i*2.26,y,z-.86,i===-1?1.84:1.09,.42,.18,soft,false);
    }
  }
  // 后背也要能分辨职业造型：巡林员半束发、花房松卷、酒馆侧卷。
  if(ranger){
    for(const s of [-1,1]){
      for(let j=0;j<4;j++){
        b(s*(4.64-j*1.21),6.1-j*.77,-6.36,2.09,1.33,1.22,shade);
        b(s*(4.64-j*1.21),6.39-j*.77,-6.67,2.04,.87,1.13,base);
      }
    }
    b(0,2.9,-6.77,2.18,1.29,1.18,0x456449);
    b(0,2.89,-7.43,.91,.94,.29,0xd5ac50,false);
    b(.12,.42,-6.93,2.08,3.88,1.15,base);
    b(.42,-1.85,-6.82,1.68,1.73,1.29,soft);
  }else if(curls){
    for(const s of [-1,1]){
      const lift=fia ? s*1.4 : 0;
      for(const [x,y,w] of [[4.69,3.9,2.33],[4.03,2.14,2.22],[3.29,.39,2.08],
                            [3.81,-1.31,1.94],[4.82,-2.73,1.76],[5.45,-4.05,1.45],[5.08,-5.37,1.16]]){
        b(s*x,y+lift,-6.07,w,2.24,1.62,shade);
        b(s*(x+.31),y+lift+.24,-6.52,w*.79,2.14,1.23,y<0?soft:base);
      }
    }
  }
}

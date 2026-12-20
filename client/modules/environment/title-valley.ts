import type { TownBlueprint } from "../town/blocks.ts";
import { getSeasonPalette } from "../../engine/palette.ts";
import { VoxelBuilder, pick, seededRand } from "../../engine/voxel-builder.ts";
import { appendPineTree, appendBroadleafTree } from "../props/trees.ts";

export const valleyMaps = ["lake", "town", "mountain"] as const;
type Maps = Record<typeof valleyMaps[number], TownBlueprint>;

// Each land map owns its detailed 12-tile skirt. Match the gates, not the map centres.
export function valleyLayout({ lake, town, mountain }: Maps, width: number) {
  const west = { y: 0, x: -24 - lake.width, z: 21 - (lake.exits?.east?.y ?? 18) };
  const north = {
    x: west.x + (lake.exits?.north?.x ?? 22) - (mountain.exits?.south?.x ?? 24),
    y: 5.4,
    z: Math.min(west.z - 33, -28) - mountain.height,
  };
  return { lake: west, mountain: north, town: { y: 0, x: width + 24, z: 9 - (town.exits?.west?.y ?? 25) } };
}

export function buildTitleValley(maps: Maps, width: number, height: number, season: string) {
  const at = valleyLayout(maps, width);
  const vb = new VoxelBuilder();
  const pal = getSeasonPalette(season);
  const rand = seededRand(3819);
  // Fill only the negative space: no second lawn over the pond, stream or lake.
  const plots = [
    { left: -12, right: width + 12, top: -16, bottom: height + 26 },
    ...valleyMaps.map(id => ({
      left: at[id].x - 12, right: at[id].x + maps[id].width + 12,
      top: at[id].z - 12, bottom: at[id].z + maps[id].height + 12,
    })),
  ];
  const cuts = [...new Set([-230, 250, ...plots.flatMap(p => [p.left, p.right])])].sort((a,b) => a-b);
  for (let i = 1; i < cuts.length; ++i) {
    const x = cuts[i-1]!, end = cuts[i]!;
    let z = -135;
    const fill = (to: number) => {
      if (to > z) vb.block(x, -.06, z, end-x, .08, to-z, pal.grass[3]!, { topOnly: true });
    };
    for (const p of plots.filter(p => p.left <= x && p.right >= end).sort((a,b) => a.top-b.top)) {
      fill(p.top);
      z = p.bottom;
    }
    fill(120);
  }

  // 山区连同矿井、瀑布一起升高。岩座止于地表之下，留出上方水道。
  const summit = at.mountain.y;
  const foot = at.lake.z - 12;
  const crest = at.mountain.z + maps.mountain.height + 12;
  const pass = at.lake.x + (maps.lake.exits?.north?.x ?? 22);
  const left = at.mountain.x - 12;
  const right = at.mountain.x + maps.mountain.width + 12;
  vb.block(left, -.2, at.mountain.z - 12, right-left, summit+.05, maps.mountain.height+24, 0x605d53);
  const frost = season === "winter";
  const grass = frost ? [0xcadce4,0xdbe8ee,0xedf4f8] :
    season === "autumn" ? [0x989447,0xb5a553,0x8b8844] : [0x739548,0x86a953,0x658b49];
  const stone = [0x70695e,0x847d6e,0x635f56,0x77776a];

  // 接触暗部和树根都以实际台地顶面为基准，不依赖农场范围内的动态阴影。
  function fir(x: number, y: number, z: number, scale: number) {
    vb.box(x, y+.01, z, 1.42, .02, 1.22, frost ? 0x9eb3bf : 0x486739);
    vb.box(x, y+.024, z, .86, .02, .83, frost ? 0x869fa9 : 0x354f31);
    appendPineTree(vb,x,y,z,scale,rand,season);
  }
  function ledge(x: number, z: number, w: number, d: number, y: number, tint: number) {
    const lip = Math.min(.32,y*.35);
    vb.block(x,-.1,z,w,y+.1-lip,d,pick(stone,rand()),{skipBottom:true});
    vb.block(x,y-lip,z,w,lip,d,tint,{skipBottom:true});
  }
  // 山口分两跑，中间留平台；坡面在石阶两侧露出断岩和草甸。
  const run = (foot-crest-1)/2;
  const count = 9, rise = summit/(2*count);
  for (let flight=0; flight<2; flight++) {
    const start = crest + flight*(run+1);
    for (let i=0; i<count; i++) {
      const y = summit+.02 - (flight*count+i)*rise;
      const z = start+i*run/count;
      vb.block(pass-.5,0,z,2,y,run/count,i%2 ? 0xb0a48c : 0xbeb39b);
      for (const x of [pass-.74, pass+1.5]) vb.block(x,0,z,.24,y+.1,run/count,0x807567);
    }
  }
  vb.block(pass-.74,0,crest+run,2.48,summit/2+.02,1,0xb6ac99);
  for (const x of [pass-.86,pass+1.86]) {
    for (const level of [0,1,2]) {
      const z = crest+.2+(foot-crest-.4)*level/2;
      const y = summit*(1-level/2);
      vb.box(x,y+.36,z,.33,1.06,.34,0x64584a);
      vb.box(x,y+.94,z,.46,.14,.48,0xd1b783);
    }
  }
  const scatter = seededRand(5801);
  for (const side of [-1,1]) {
    const edge = side<0 ? left : right;
    const origin = pass+.5+side*1.24;
    for (let offset=0; offset<Math.abs(edge-origin); offset+=2) {
      const w = Math.min(2, Math.abs(edge-origin)-offset);
      const x = origin+side*offset-(side<0?w:0);
      const ripple = .9*Math.sin(x*.46)+rand()*.68;
      for (let row=0; row<4; row++) {
        const depth = (foot-crest)/4;
        const z = crest+row*depth;
        const toe = Math.min(1,offset/5)*(1.7+1.2*Math.sin(x*.41)+scatter());
        const d = depth + (row===3 ? toe : 0);
        const shoulder = Math.max(0,1-(right-x)/12);
        const y = Math.max(.28, summit*(.93-row*.26)+ripple*Math.min(1,offset/5)+shoulder*2.6);
        ledge(x,z,w,d,y,pick(grass,rand()));
        if (offset>1 && w>1.6 && rand()<.31) fir(x+1,y,z+d/2,.7+rand()*.6);
        else if (rand()<.42) {
          const size = .26+scatter()*.67;
          vb.box(x+w*(.35+scatter()*.3),y+.06,z+d*(.25+scatter()*.5),size,.14+size*.24,size*.82,pick(stone,rand()));
        }
        if (row===3 && offset>2 && w>1.6) {
          const base = z+d;
          ledge(x,base,w,.6+scatter()*1.4,Math.max(.14,y*.48),pick(grass,scatter()));
          if (scatter()<.64) fir(x+1,.02,base+2.9,.65+scatter()*.52);
        }
      }
    }
  }
  // The single track from the boathouse broadens into the farm's two-tile lane.
  for (let i=0; i<6; i++) {
    vb.block(-18+i, .02, 21-i/6, 1, .024, 1+i/6, pick(pal.dirt, rand()), { topOnly: true });
  }
  const south = maps.town.exits?.south;
  if (south) {
    const start = at.town.z + maps.town.height + 12;
    for (let z = start; z < 86; z++) {
      vb.block(at.town.x + south.x - 1, .02, z, 3, .02, 1, pick(pal.dirt, rand()), { topOnly: true });
    }
  }
  // 西侧森林随山坡逐级下降到湖岸。疏密随地势变化，避免散落在纯色底上。
  const shore = at.lake.x-12;
  for (let x=shore-60; x<shore; x+=3) {
    for (let z=-72; z<60; z+=3) {
      const inland = shore-x;
      const wave = Math.sin(x*.22+z*.09)+Math.cos(z*.26-x*.07);
      const y = Math.max(.24, Math.round((inland*.16 + wave*1.25 + Math.max(0,-z-6)*.18)*2)/2);
      ledge(x,z,3,3,y,pick(grass,rand()));
      if (rand()<.36+wave*.12) fir(x+1+rand(),y,z+1+rand(),.82+rand()*.86);
      else if (rand()<.34) vb.box(x+1.5,y+.12,z+1.5,1.4,.36,1.15,pick(stone,rand()));
    }
  }

  // 不同尺度的山脊叠加成山谷，近层露岩、松林，中层冷杉绿，远峰带雪线。
  for (let x=right; x<174; x+=2) {
    const front = (x<width+10 ? -16 : Math.min(-20,at.town.z-12)) - 1.6*Math.sin(.29*x);
    const ridge = Math.abs(Math.sin(.088*x+.5)) + .38*Math.sin(.23*x);
    for (let row=0; row<12; row++) {
      const z = front-3*(row+1);
      const detail = 1.45*Math.sin(x*.31+row*.84)+rand()*.85;
      const y = Math.max(.65, Math.round((1+row*1.22+ridge*(1+row*.59)+detail)*2)/2);
      const snow = y > (frost ? 6 : 18) + Math.sin(x*.42);
      const tint = snow ? 0xd6e6ee : row<3 ? pick(grass,rand()) : row<7 ? 0x587866 : 0x608084;
      ledge(x,z,2,3,y,tint);
      if (row<5 && rand()<.41) fir(x+1,y,z+1.5,.68+rand()*.82);
    }
  }

  // Leave breaks in the split-rail fences; small flower drifts soften the grass seams.
  for (const [x, z] of [[width+12, 10], [-12, 21]] as const) {
    for (const side of [-1, 1]) {
      for (let i=-4; i<=4; i+=2) {
        vb.box(x+i, .43, z+side*1.9, .17,.86,.17, 0x865432);
        if (i<4 && i!==0) for (const y of [.31,.67]) vb.box(x+i+1,y,z+side*1.9,2,.12,.11,0xc38c53);
      }
      for (let j=0; j<15; j++) {
        const tx=x+rand()*8-4, tz=z+side*(3+rand()*21);
        if (j%3===0) appendBroadleafTree(vb,tx,0,tz,.8+rand()*.5,rand,season);
        for (let k=0; k<9; k++) {
          const px=tx+rand()*3-1.5, pz=tz+rand()*2-1;
          vb.box(px,.05,pz,.55+rand()*.6,.06,.45,pick(pal.grass,rand()));
          if (!frost && k%2) vb.box(px,.19,pz,.19,.23,.19,pick([0xffecac,0xfff7df,0xf39678],rand()));
        }
      }
    }
  }
  return vb.toMesh({ castShadow: false });
}

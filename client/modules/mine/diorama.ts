import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";
import { waterGeometry } from "../environment/water.ts";
import type { MineZoneKey } from "./scene.ts";

const wood = 0x75402a, oak = 0xad6938, iron = 0x37404b, gold = 0xf6b746;
const bark = 0x513121, moss = 0x548c43, leaf = 0x88bf54;
const seeds: Record<MineZoneKey, number> = {
  shallow: 101, azure: 202, thermal: 303, wt_roots: 404, wt_heart: 505, wt_canopy: 606,
};

export const vein = { x: 7, z: 2.1 };

// 回放走位在 z=5，采集站位 (6.8,3.3)，物品在 z=4.6。
// 外沿由半格组成，中央连贯的地面不生成高装饰，保持角色轮廓清晰。
export function mineMinerals(v:VoxelBuilder, glow:VoxelBuilder, mid:number, frost:boolean, rand:()=>number) {
  const sides=[-1,1];
  function rock(x: number, y: number, z: number, w: number, h: number, d: number, c: number) {
    v.box(x, y + h * .36, z, w, h * .72, d, c);
    v.box(x - w * .045, y + h * .85, z, w * .79, h * .30, d * .82, c, { shade: 1.16 });
  }
  function crystal(x: number, y: number, z: number, h: number, w: number, color: number) {
    v.box(x, y + h * .35, z, w, h * .70, w, color, { shade: .75 });
    for (let i = 0; i < 3; i++) {
      const width = w * (1 - .29 * i);
      glow.box(x, y + h * (.74 + i * .105), z, width, h * .12, width, color);
    }
    glow.box(x - w * .2, y + h * .42, z + w * .5, w * .17, h * .57, .038, color);
    v.box(x + w * .14, y + h * .40, z + w * .51, w * .53, h * .61, .03, color);
  }
  function cluster(x: number, z: number, h: number, col: number) {
    rock(x, -.38, z, 1.33, .74, 1.08, mid);
    crystal(x, .31, z, h, .45, col);
    for (const s of sides) {
      crystal(x + s * .41, .26, z + .15, h * (.55 + rand() * .25), .29, col);
      crystal(x + s * .19, .25, z + .40, h * .33, .22, frost ? 0x94c2ff : col);
    }
  }
  return {rock,crystal,cluster};
}

export function innerGrove(site?:string){
  return !!site&&["潮根王庭","蜂巢小径","滴翠石床","年轮圣堂","无影园丁","古鹿圣坛"].includes(site);
}

export function buildDiorama(group: THREE.Group, zone: MineZoneKey, theme: {
  floorA: number; floorB: number; rockDark: number; rockMid: number; rockLight: number;
  oreCol: number; glowCol: number; lightCol: number;
},v=new VoxelBuilder(), glow=new VoxelBuilder(),site?:string) {
  const rand = seededRand(seeds[zone]);
  const sky = zone === "wt_canopy", swamp = zone === "wt_roots", heart = zone === "wt_heart";
  const frost = zone === "azure", hot = zone === "thermal";
  const inner=heart&&innerGrove(site),court=inner&&site==="潮根王庭",jade=inner&&site==="滴翠石床";
  const garden=inner&&site==="无影园丁",stag=inner&&site==="古鹿圣坛",echo=inner&&site==="年轮圣堂";
  const aura=stag?0xffedaf:garden?0xffba72:court?0x61e4d4:jade?0x55ffc9:inner?0xff921c:theme.glowCol;
  const grove=swamp&&(site==="盘根大厅"||site==="树液瀑布"||site==="荧菌花园"||site==="树洞入口"||site==="松针小铺");
  const dark = theme.rockDark, mid = theme.rockMid, light = theme.rockLight;
  const updates: ((time: number) => void)[] = [];
  const water: [number, number][] = [];
  const sides = [-1, 1];
  const lamps: [number, number, number][] = [];

  const {rock,crystal,cluster}=mineMinerals(v,glow,mid,frost,rand);
  function foliage(x: number, y: number, z: number, w: number) {
    v.box(x, y, z, w, w * .44, w * .86, 0x336c46);
    v.box(x - .07, y + w * .21, z, w * .85, w * .30, w * .81, moss);
    v.box(x + .09, y + w * .37, z, w * .59, w * .18, w * .58, leaf);
    for (let j = 0; j < 5; j++) {
      const u = x + (rand() - .5) * w;
      v.box(u, y + (.04 + rand() * .22) * w, z + .38 * w, .26, .23, .21, j % 2 ? leaf : moss);
    }
  }
  function vine(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      v.box(x, y - i * .20, z, .055, .22, .07, moss);
      v.box(x + (i % 2 ? .078 : -.078), y - i * .20, z, .16, .12, .14, i % 3 ? moss : leaf);
    }
    glow.box(x, y - n * .2, z, .13, .18, .13, theme.glowCol);
  }

  // 连续石岛、湿地与木质浮岛。明暗随整片地层变化，不交替铺棋盘格。
  for (let i = 0; i < 28; i++) for (let j = 0; j < 20; j++) {
    const x = i * .5 + .25, z = j * .5 + .25;
    const r = Math.hypot((x - 7) / 7, (z - 4.6) / 5);
    const rim = r + .037 * Math.sin(i * 1.3) + .049 * Math.sin(j * 1.7);
    const lane = z >= 3 && z <= 6.5 && x >= .9 && x <= 13.4;
    const pool = swamp || frost || hot || court;
    const cut = inner ? court&&!lane&&Math.abs(x-7)>2.35+.62*Math.sin(z*2+x*.5)
      : grove ? site==="树液瀑布" && ((x-4.4)**2/10+(z-2)**2/2.7<1 || (z>6.5&&Math.abs(x-9-.7*Math.sin(z))<.85))
      : !lane && rim > (pool ? .77 : .96) && z > 2.5;
    if (cut && (!pool || (!court&&rim > 1.05))) continue;
    const y = cut ? -.48 : 0;
    const side = sky ? bark : dark;
    const tone = Math.cos(.55 * x + Math.sin(z)) + Math.sin(z * 1.81 + .37 * x);
    const col = cut ? dark : court?tone>.25?0x475053:0x394448 : jade?tone>.25?0x35554b:0x284640
      : stag?tone>.25?0x414451:0x353444:garden?tone>.25?0x466339:0x385738
      : grove&&site==="荧菌花园" ? tone>.25?0x294a48:0x243b43
      : grove&&site==="盘根大厅" ? tone>.25?0x535637:0x44472e : tone > .25 ? theme.floorA : theme.floorB;
    const drop = .65 + (.18 + .14 * Math.sin(i)) * Math.cos(j) + rand() * .34;
    v.block(x - .25, y - drop, z - .25, .50, drop - .16, .50, side, { skipBottom: true });
    v.box(x, y - .15, z, .5, .09, .5, sky ? oak : mid);
    v.box(x, y - .06, z, .5, .12, .5, col, { shade: .94 + rand() * .12 });
    if (cut) {
      water.push([i, j]);
      continue;
    }
    if (rand() < .20) {
      v.box(x, .006, z, .12 + rand() * .28, .012, .055 + rand() * .09, col, { shade: rand() < .5 ? 1.25 : .72 });
    }
    if (lane) continue;
    if (!inner && rim >= .66 && rand() < .30) {
      const size = .12 + rand() * .20;
      rock(x, 0, z, size, size * .67, size, sky || swamp ? moss : light);
    }
  }

  // 使用室外相同的岸距网格，水面只覆盖下凹的格子。
  if (water.length) {
    const geometry = waterGeometry(water, -.14, false, (i, j, dx, dz) => {
      const x = (i + .5 + dx * .40) * .5, z = (j + .5 + dz * .40) * .5;
      v.box(x, -.33, z, dx ? .13 : .5, .33, dz ? .13 : .5, mid);
    });
    const shore = geometry.getAttribute("shore");
    const colors: number[] = [];
    const bank = new THREE.Color(grove ? 0xf3ae49 : swamp||court ? 0x55cfb4 : frost ? 0x67cded : 0xc14e35);
    const deep = new THREE.Color(grove ? 0x86421e : swamp||court ? 0x125c64 : frost ? 0x1a519a : 0x492340);
    for (let i = 0; i < shore.count; i++) colors.push(...bank.clone().lerp(deep, Math.min(1, shore.getX(i) / 1.6)).toArray());
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25 }));
    surface.name = "mine:pool";
    surface.scale.set(.5, 1, .5);
    group.add(surface);
    const gleams = new VoxelBuilder();
    for (const [i, j] of water) if (rand() < .27) {
      gleams.box(i * .5 + .25, -.116, j * .5 + .25, .12 + rand() * .22, .015, .055,
        grove ? 0xffedaa : swamp ? 0xa7ffe1 : hot ? 0xff9042 : 0xb6fcff, { topOnly: true });
    }
    const ripple = gleams.toMesh({ castShadow: false });
    group.add(ripple);
    updates.push(t => {
      ripple.position.x = .07 * Math.sin(1.8 * t);
      surface.position.y = .017 * Math.cos(t * 2.3);
    });
  }

  // 叠岩背景：背后是深色矿层，前景断面与碎石不超过人物膝高。
  if (!sky) {
    for (let i = 0; i < 18; i++) {
      const x = (i - .5) * .84;
      const top = 2.65 + .52 * Math.cos(i * .8) + rand() * .78;
      const baseZ = -.32 + Math.cos(i * .63) * .22;
      v.box(x, top / 2 - .34, baseZ - .53, .88, top + .86, 1.15, dark);
      for (let k = 0; k < 4; k++) {
        const h = top * .25;
        const d = .42 + rand() * .35 + (3 - k) * .12;
        v.box(x, (k + .5) * h, baseZ, .845, h + .01, d, pick([mid, mid, dark, light], rand()));
      }
      rock(x, top - .14, baseZ - .1, .8, .22 + rand() * .37, .83, mid);
      if (i % 2) rock(x, -.05, .58, .64 + rand(), .32 + rand() * .49, .75, mid);
    }
    for (const s of sides) for (let j = 0; j < 8; j++) {
      const x = 7 + s * (6.96 + rand() * .32);
      rock(x, -.62, j + .5, 1.10, .72 + (8 - j) * (.21 + rand() * .14), 1.24, j % 2 ? dark : mid);
    }
  }

  if (sky || heart || swamp) {
    if(!grove&&!inner)for (const s of sides) {
      for (let i=0;i<13;i++) {
        const x=7+s*(sky?5+i*.33:4.9+.52*Math.sin(i*.37));
        const z=sky?5.2-i*.16:4.7-i*.32;
        const y=sky?.08*Math.sin(i*.25):i*.165;
        v.box(x,y,z,sky?.31:1.55,.15,sky?1.46:.31,i%3?oak:wood);
        if(i%3===0){
          const px=x+(sky?0:s*.65),pz=z+(sky?.6:0);
          v.box(px,y+.12,pz,.16,1.36,.16,bark);
          glow.box(px,y+.85,pz,.21,.13,.21,0xffdc80);
        }
      }
    }
  } else {
  // 采集点露出母岩：矿石正面与火星的位置共用 vein。
  rock(vein.x, 0, 1.72, 1.79, .66, 1.31, mid);
  for (let i = -2; i <= 2; i++) {
    crystal(vein.x + i * .29, .50, 1.79 + .18 * Math.cos(i * 2), .86 - Math.abs(i) * .19, .29, theme.oreCol);
    v.box(vein.x + .28 * i, .37 + .085 * Math.cos(i * 3), 2.38, .19, .15, .09, theme.oreCol);
  }

  // 出口梯倚在侧面高台上，顶端和脚下都有结构承托。
  rock(12.62, -.14, 3.26, 1.79, 2.12, 1.59, mid);
  v.box(12.60, 2.02, 3.61, 1.84, .14, 1.04, sky || heart ? oak : light);
  for (const s of sides) {
    v.box(12.60 + s * .37, 1.23, 4.17, .14, 2.46, .17, wood);
    for (const y of [.19, 1.90, 2.39]) v.box(12.60 + s * .37, y, 4.17, .17, .12, .21, gold);
  }
  for (let j = 0; j < 6; j++) v.box(12.60, .30 + j * .34, 4.22, .73, .095, .14, oak);

  }
  if (zone === "shallow") {
    // 废弃支巷：黑色洞口、三重承重木、轨枕和装满铜矿的小车。
    v.box(3.12, 1.37, .53, 2.76, 2.83, .21, 0x1c171b);
    for (const s of sides) {
      for (let j = 0; j < 3; j++) {
        const x = 3.12 + s * (1.08 + .19 * j);
        v.box(x, 1.34, .64 + j * .12, .21, 2.69, .24, j === 2 ? oak : wood);
        v.box(x, 2.77, .84, .29, .21, .48, iron);
        v.box(x, .30, .86, .28, .19, .48, iron);
      }
      for (let j = 0; j < 4; j++) v.box(3.12 + s * (.78 + .15 * j), 2.56 - j * .16, 1, .23, .26, .21, oak);
      for (const x of [5.37, 10.8]) {
        v.box(x + s * .21, 1.51, .55, .32, 3.03, .39, wood);
        v.box(x + s * .21, 2.76, .55, .37, .22, .42, iron);
      }
    }
    v.box(3.12, 2.85, .81, 3.62, .32, .55, oak);
    v.box(3.12, 3.04, .81, 3.85, .12, .64, wood);
    for (const x of [1.62, 4.62, 10.80]) {
      v.box(x, 2.05, 1.06, .06, 1.55, .07, iron);
      for (const y of [1.48, 1.99]) v.box(x, y, 1.12, .44, .10, .41, iron);
      glow.box(x, 1.73, 1.12, .30, .43, .29, 0xffb246);
      lamps.push([x, 1.68, 1.40]);
    }
    for (let j = 0; j < 7; j++) v.box(3.14, .043, .83 + j * .42, 1.44, .08, .19, wood);
    for (const s of sides) v.box(3.14 + s * .48, .12, 2.09, .10, .11, 2.93, 0x818088);
    for (const s of sides) for (const t of sides) v.box(3.14 + s * .47, .33, 2.29 + t * .39, .23, .34, .34, iron);
    for (let j = 0; j < 3; j++) v.box(3.14, .56 + j * .20, 2.29, 1.17 + j * .14, .20, 1.16 + j * .10, j === 1 ? oak : iron);
    for (let j = 0; j < 9; j++) rock(2.73 + (j % 3) * .42, 1.03, 1.86 + Math.floor(j / 3) * .41, .4, .16 + rand() * .26, .38, j % 3 ? 0xdc7938 : light);
    for (const x of [8.7, 12.4]) cluster(x, 1.19, 1.08, 0xea8e4a);
    for (const x of [2.25, 10.74, 11.68]) {
      const z = x < 4 ? 7.04 : 7.25;
      v.box(x, .34, z, .84, .69, .78, wood);
      for (const s of sides) {
        v.box(x + s * .31, .35, z + .4, .08, .68, .06, oak);
        v.box(x, .35 + s * .29, z, .88, .10, .86, oak);
        v.box(x + s * .31, .71, z, .08, .07, .81, iron);
      }
      v.box(x, .44, z + .41, .17, .15, .06, gold);
    }
  } else if (frost) {
    for (const [x, z, h] of [[1.56, 1.65, 2.9], [4.36, 1.25, 1.62], [10.55, 1.10, 3.13], [12.5, 1.50, 1.45], [2.6, 7.53, .89], [11, 7.78, .92]] as const) {
      cluster(x, z, h, 0x47d3ff);
    }
    for (let j = 0; j < 18; j++) {
      const x = (j - .5) * .84, h = .24 + rand() * .86;
      const y = 3.43 + .49 * Math.cos(j * .8) + .30 * rand();
      const d = .55 + rand() * .33;
      v.box(x, y - .25, .01, .86, .68, d * 2, 0x588ec6);
      v.box(x, y + .13, -.02, .88, .16, d * 2 + .09, 0xb2dcf9);
      for (const s of sides) {
        const len = h * (s === 1 ? .66 : 1);
        v.box(x + s * .2, y - .28 - len / 2, d, .19, len, .24, 0x72cbed);
        glow.box(x + s * .2, y - .28 - len, d, .09, .28, .14, 0x99edff);
      }
    }
    lamps.push([2, 1.85, 2.73], [10.6, 2, 2.36]);
  } else if (hot) {
    // 矿物烟囱的环形喷口，中心空出冒泡通道。
    for (const [x, z, h] of [[1.74, 1.7, 2.23], [4.33, 1.36, 1.13], [10.95, 1.40, 2.76], [2.9, 7.6, .57], [11.3, 7.45, .87]] as const) {
      for (let j = 0; j < 4; j++) {
        const w = 1.43 - j * .21;
        v.box(x, h * (j + .5) / 4, z, w, h * .28, w, j % 2 ? mid : dark);
        if (!j) v.box(x, -.17, z, w, .39, w, dark);
        for (const s of sides) glow.box(x + s * (.41 - .055 * j), h * (j + .48) / 4, z + w * .50, .11, h * .26, .055, 0xff6423);
      }
      glow.box(x, h + .04, z, .73, .085, .73, 0xff8b24);
      for (const s of sides) {
        v.box(x + s * .41, h + .06, z, .13, .24, .95, light);
        v.box(x, h + .06, z + s * .41, .72, .24, .13, light);
      }
      lamps.push([x, h + .39, z + .13]);
      const gas = new VoxelBuilder();
      for (let i = 0; i < 4; i++) gas.box(rand() * .33 - .16, i * .31, rand() * .33 - .16, .07 + i * .02, .10, .09, 0xffcf69);
      const plume = gas.toMesh({ castShadow: false, emissive: 0xfe5c17, emissiveIntensity: .85 });
      group.add(plume);
      updates.push(t => {
        const p = (t * .65 + x) % 1;
        plume.position.set(x + .10 * Math.sin(t * 2 + x), h + .16 + p * .88, z);
        plume.scale.setScalar(Math.sin(p * Math.PI));
      });
    }
    for (const s of sides) for (let j = 0; j < 15; j++) {
      const u = 7 + s * (1.63 + j * .26);
      glow.box(u, .013, 7.26 + .22 * Math.sin(j * .8), .32, .022, .22, 0xf36421);
    }
  } else if(inner){
    const b=v.box.bind(v),lit=glow.box.bind(glow);
    // Concave heartwood ribs descend below the sill and wrap both flanks.
    for(let i=0;i<=38;i++){
      const a=i*Math.PI/38,x=7+7.36*Math.cos(a),z=4.6-5.45*Math.sin(a);
      const h=(garden?2.6:stag?7.2:court?5.8:jade?3.3:5.1)*Math.sin(a)+1.4*Math.cos(i*.49)+rand()*.84;
      if(h<.4)continue;
      b(x,h/2-1.7,z,1.23,h+3.4,1.43,i%3?0x42232a:0x552b22);
      b(x,h*.46,z+.69,.32,h*.95,.36,i%4?0x643527:0x824429);
      if(i%3===0){foliage(x,h,z,1.64);vine(x,h,z+.84,3+i%9)}
    }
    function honeyDrop(x:number,top:number,z:number){
      const bead=new VoxelBuilder();
      bead.box(0,0,0,.085,.18,.085,0xffda56);
      const drop=bead.toMesh({castShadow:false,emissive:0xff8919,emissiveIntensity:.65});
      group.add(drop);
      updates.push(time=>{
        const phase=(time*.43+x)%1;
        drop.position.set(x,.12+(top-.12)*(1-phase**2),z);
        drop.scale.y=.45+phase;
      });
    }
    if(echo||stag){
      for(const s of sides)for(let j=0;j<17;j++){
        const x=7+s*(1.57-1.53*(j/16)**6);
        b(x,.09+j*.17,1.56,.49,.22,.63,0x573525);
        lit(x,.09+j*.17,1.91,.086,.18,.07,0xffc468);
      }
    }
    if(echo){
      // Cut end of the tree, with the same growth rings underfoot.
      for(let j=-16;j<=16;j++){
        const w=.4*Math.sqrt(280-j*j);
        b(7,3.67+j*.2,.56,w+.52,.22,.9,0x48251f);
        b(7,3.67+j*.2,.98,w,.21,.24,j%3?0x96542e:0xa76431);
      }
      for(let k=1;k<=7;k++)for(let j=0;j<96;j++){
        const a=j*Math.PI/48,r=k*.455+.083*Math.sin(5*a+k*.4)+.05*Math.cos(8*a);
        const x=7+r*Math.cos(a),dy=r*Math.sin(a);
        b(x,3.67+dy,1.12,.118+k*.017,.118+k*.017,.12,0x683420);
        if(k===4||k===7)lit(x,3.67+dy,1.2,.12,.12,.07,0xffc35a);
        if(k===6&&j%4===0)lit(x,3.67+dy,1.24,.09,.23,.08,0xffdf93);
        if(k%2)b(x,.016,5+dy,.22,.032,.22,j%8?0xa36b42:gold);
      }
      for(let j=0;j<11;j++)lit(6.38+j*.13+(j%2?.13:-.13),.05,7.86-j*.45,.14,.04,.24,0xffca75);
      for(const s of sides)for(let j=0;j<5;j++){
        const x=7+s*(3.75+j*.47),z=2+.55*j,h=3.9-.6*j;
        b(x,h/2,z,.51,h,.64,wood);
        lit(x,h,z,.54,.16,.68,0xffcb70);
        foliage(x,.22,z+.48,.9);
      }
    }else if(garden){
      for(const s of sides){
        for(let j=0;j<4;j++){
          const x=7+s*(2.52+j*1.04),z=1.3+j*.58,h=3.4+.85*Math.sin(j+s);
          b(x,h/2,z,.27,h,.32,wood);
          b(x,h,z,1.69,.32,1.24,oak);
          for(const y of [.38,h+.2]){
            foliage(x,y,z,1.52);
            for(let k=0;k<7;k++){
              const u=x+rand()*1.33-.66,w=z+.25+rand()*.42;
              b(u,y+.61,w,.08,.66,.08,0x6e983e);
              b(u,y+.95,w,.29,.21,.28,[0xf07893,0xffc8b5,0xe4aeed][(j+k)%3]);
              lit(u,y+.98,w+.14,.1,.12,.06,0xffdd82);
            }
          }
          vine(x,h+.32,z+.69,5+j*2);
        }
      }
      for(let j=-9;j<=9;j++){
        const w=.24*Math.sqrt(94-j*j);
        b(9.27,1.86+j*.17,2,w+.31,.19,.29,0xbb8447);
        b(9.27,1.86+j*.17,2.17,w,.18,.08,j>3?0xb4e2ce:j>0?0x78aca6:0x426579);
      }
      b(9.27,.22,2,1.57,.43,.89,wood);
      for(let j=0;j<6;j++)b(8.55+j*.12,2.05+j*.16,2.23,.17,.17,.03,0xd6f8ee);
      b(4.36,1.69,2.52,.19,3.45,.19,wood);
      b(4.84,3.36,2.52,1.44,.17,.24,oak);
      lit(5.34,2.81,2.52,.57,.86,.57,0xffe09a);
      for(const y of [2.37,3.22])b(5.34,y,2.52,.77,.15,.78,iron);
      lamps.push([5.34,2.74,2.96]);
    }else if(stag){
      const lift=.94;
      for(let j=0;j<12;j++){
        const w=.57+.155*Math.min(j,12-j);
        b(7,lift+2.47+j*.147,1.94,w,.16,.89,0xddd0a6);
        if(j<7)b(7,lift+2.47+j*.147,2.43,.48-.026*j,.16,.53-.045*j,0xcfa875);
        if(j===0)b(7,lift+2.47,2.73,.41,.16,.14,0x432333);
        if(j>=6)lit(7,lift+2.47+j*.147,2.42,j===8?.35:.14,.16,.09,gold);
      }
      for(const s of sides){
        // Carved cheeks, recessed eyes and leaf-shaped ears.
        for(let j=0;j<7;j++){
          b(7+s*(.31+j*.067),lift+2.71+j*.14,2.38,.18,.19,.21,0xb17c43);
          b(7+s*(.73+j*.112),lift+3.28+j*.065,2.04,.18,.42-.05*j,.26,0xe8c493);
          b(7+s*(.73+j*.112),lift+3.28+j*.065,2.19,.15,.22-.029*j,.06,0x84402a);
        }
        for(let j=0;j<4;j++){
          const x=7+s*(.28+j*.09),y=3.04+j*.052;
          b(x,lift+y,2.54,.12,.24,.12,0x392437);
          lit(x,lift+y,2.61,.09,.07,.04,0x80ffee);
          b(x,lift+y+.16,2.53,.12,.07,.14,gold);
        }
        for(let j=0;j<4;j++){
          const x=7+s*(2.19+j*.55),h=3.13+.62*Math.sin(j*1.67);
          b(x,h/2,1.1,.44,h,.58,0x51404a);
          b(x,h,1.1,.59,.18,.71,0xb88843);
          lit(x,h-.63,1.41,.068,1.06,.05,0xffc981);
          foliage(x,.19,1.51,.85);
        }
        for(let i=0;i<=40;i++){
          const t=i/40,x=7+s*(.42+4.79*t),y=3.34+.76*t+1.21*t**5,d=.5-.36*t;
          b(x,lift+y,1.63,d,d+.13,d,i<9?0xb48a51:0xffe1a1);
          if(i%10===4)for(let j=0;j<16;j++){
            const u=j/15;
            b(x+s*(.76*u-.97*u*u),lift+y+u*(1.16+.66*Math.sin(t*3)),1.62,.32-.21*u,.23,.31-.18*u,j>12?gold:0xf6d699);
          }
        }
        for(let i=0;i<7;i++){
          const x=7+s*(3.7+i*.39),z=2+i*.35,h=.41+.68*Math.cos(i*.74)**2;
          b(x,h/2,z,.35,h,.37,0xf6dda7);
          lit(x,h+.15,z,.14,.32,.15,0xffce55);
        }
      }
      for(let j=0;j<144;j++){
        const a=j*Math.PI/72;
        for(const r of [2.37,2.83,3.04,1.18+.98*Math.abs(Math.cos(4*a))]){
          const x=7+r*Math.sin(a),z=5.27+r*Math.cos(a);
          if(r===2.83&&j%3===0)lit(x,.026,z,.14,.052,.14,0xffdc81);
          else b(x,.017,z,.13,.034,.13,r===3.04?0x786152:0xb49059);
        }
        if(j%18===0){
          const x=7+2.6*Math.sin(a),z=5.27+2.6*Math.cos(a);
          b(x,.04,z,.39,.08,.39,0x795238);
          lit(x,.09,z,.23,.05,.23,0x9aeac6);
        }
      }
      for(const dx of [-2.4,0,1.1]){
        const beam=new THREE.Mesh(new THREE.CylinderGeometry(.21,.68,10,12),new THREE.MeshBasicMaterial({
          color:0xffe6a5,transparent:true,opacity:.16,depthWrite:false,blending:THREE.AdditiveBlending
        }));
        beam.rotation.z=-.31;
        beam.position.set(8.45+dx,4.69,4.18+dx*.38);
        group.add(beam);
      }
      lamps.push([7,1.25,5.27]);
    }else if(court){
      for(let j=0;j<4;j++)b(7,.1+j*.18,1.4,4.6-j*.53,.21,3.3-j*.48,0x52605e);
      for(let i=-4;i<=4;i++){
        const h=3.1+1.27*Math.cos(i*.46)+.44*(i%2===0?1:0);
        b(7+i*.27,h/2,.67,.27,h,.54,i%2?0x323940:0x455054);
        b(7+i*.27,h,.67,.26,.26,.57,gold);
      }
      b(7,1.09,1.48,2.16,.71,1.32,0x39242d);
      b(7,1.51,1.48,2.12,.16,1.36,0x9d3940);
      for(let j=-4;j<=4;j++)lit(7,3.1+j*.16,.975,.74-.15*Math.abs(j),.17,.09,0x63ffdd);
      for(let i=0;i<64;i++){
        const a=i*Math.PI/32;
        b(7+1.26*Math.sin(a),.014,5.25+1.26*Math.cos(a),.13,.028,.13,i%4?0x8d7951:0x7cd5bf);
      }
      for(const s of sides){
        // A stepped gilt frame echoes the tidal jewel on the throne.
        for(let j=0;j<12;j++){
          const d=.13*Math.min(j,11-j);
          b(7+s*(.12+d),2.13+j*.177,1.01,.15,.2,.12,gold);
        }
        for(let j=0;j<3;j++){
          const x=7+s*(.93+j*.33),h=4.95-j*.64;
          b(x,h/2,.92,.21,h,.28,0x80603a);
          b(x,h,.92,.32,.39,.35,gold);
          lit(x,h+.33,.92,.12,.3,.14,0x90ffdf);
          b(x,2.55-j*.16,1.08,.08,1.21,.06,0xd29c51);
        }
        b(7+s*.99,1.31,2.25,.12,1.06,.07,gold);
        for(let i=0;i<13;i++)b(7+s*i*.074,.022,5.25-.83+i*.128,.1,.044,.13,0xb49257);
        b(7+s,1.36,1.62,.32,1.31,1.24,0x986437);
        b(7+s,2,1.99,.39,.33,.41,gold);
        for(let j=0;j<4;j++){
          const x=7+s*(3.34+j*.84),z=1.52+.34*j,h=1.1+rand()*3.75;
          b(x,h/2-.33,z,.7,h+.66,.75,0x414d50);
          b(x,h,z,.87,.23,.9,0xb68548);
          lit(x,h-.39,z+.39,.09,.49,.05,0x82e9da);
        }
        for(let i=0;i<=34;i++){
          const t=i/34,x=7+s*(5.8-4.26*t+.46*Math.sin(8*t+s)),y=(4.75+s)*(1-t)**(2.2+.68*s),z=1.7+t*(2.11+.65*s);
          b(x,y,z,.86-.38*t,.88-.4*t,.78,wood);
          b(x+.13*s,y-.12,z+.36,.36,.32,.16,i%7?0x562c23:0x643423);
          b(x,y+.34-.18*t,z,.62-.22*t,.19,.62,moss);
          if(i===8||i===19){foliage(x,y+.38,z,.75);vine(x,y+.36,z+.51,5)}
        }
        for(let j=0;j<15;j++)b(7+s*1.6,.015,3.22+j*.43,.094,.03,.34,0xb08953);
      }
    }else if(jade){
      for(const [x,z] of [[10.38,3.73],[2.9,3.76],[12.38,3.13]]){
        for(let i=-5;i<=5;i++){
          const w=Math.sqrt(30-i*i)*.38;
          b(x,.018,z+i*.13,w,.035,.136,0x287269);
          b(x,.038,z+i*.13,w*.74,.018,.136,0x1f5059);
          if(i%3===0)lit(x+.33*Math.sin(i),.055,z+i*.13,.32,.015,.05,0x75cbb3);
        }
        const ring=new VoxelBuilder();
        for(let j=0;j<16;j++){
          const a=j*Math.PI/8;
          ring.box(.48*Math.sin(a),0,.34*Math.cos(a),.12,.014,.09,0x86eec3);
        }
        const ripple=ring.toMesh({castShadow:false});
        ripple.position.set(x-.18,.068,z);
        group.add(ripple);
        updates.push(time=>{
          const t=(time*.58+x)%1;
          ripple.scale.set(t,1,t);
          ripple.position.y=.054+.026*Math.sin(t*Math.PI);
        });
        for(let j=-3;j<=3;j++)for(let k=0;k<6;k++){
          const t=k/5;
          b(x+.85+j*t*.21,.13+t*(1.28-.18*Math.abs(j))-.42*t*t,z+.32+t*Math.cos(j)*.32,.16,.21,.16,k>3?0x88bc58:0x448052);
        }
      }
      for(let j=0;j<14;j++){
        const x=2.46+j*.266,y=.62+.043*Math.sin(j*.51),z=2.28+.12*Math.sin(j*.4);
        b(x,y/2,z,.28,y,1.88,0x3a6962);
        b(x,y,z,.29,.23,1.84,j%4?0x63964e:0x87ac52);
        if(j<4)b(x,y+.24,z,.28,.26,1.44,0xa6c97b);
      }
      for(const s of sides)for(let j=0;j<17;j++){
        const x=7+s*(3.52+rand()*2.58),z=.45+rand()*(s<0?.83:2.73),h=(4.76-z)*(.39+rand()*.82),w=.33+rand()*.63;
        for(let i=0;i<12;i++){
          const t=i/12,u=x+s*t*h*.16,d=w*Math.min(1,(1-t)*3.3);
          b(u,h*(t+.04),z,d,h*.1,d,i>9?0x91ebbd:i>6?0x40bf9e:0x1a796e);
          lit(u-d*.23,h*(t+.04),z+d*.51,.1*d,h*.09,.038,0x8dffdb);
        }
        foliage(x,.16,z+.32,.86);
      }
      for(let i=0;i<19;i++){
        const x=7+5.7*Math.sin(i*2.38),z=8.1+1.2*Math.sin(i*.85);
        foliage(x,.09,z,.76);
        lit(x,.43,z,.13,.11,.14,0xddffb1);
      }
    }else{
      // Staggered combs and a hollow where the old tree repeats a name.
      b(7,1.62,.65,3.16,3.66,.58,0x1f151a);
      for(let i=0;i<=32;i++){
        const a=i*Math.PI/32;
        b(7+1.46*Math.cos(a),.12+3.35*Math.sin(a),1.05,.42,.46,.48,i%3?wood:oak);
      }
      for(const s of sides){
        for(let j=0;j<5;j++)for(let k=0;k<4;k++){
          const x=7+s*(2.03+k*.97+j%2*.48),y=1.22+j*.85+.5*s,z=1.7+.24*k;
          if((s<0&&(j+k>5||(!j&&k!==1)))||(s>0&&(j===0&&k!==3||j===4&&k<2||j===1&&k===0)))continue;
          for(let i=-3;i<=3;i++){
            const w=.93-.25*Math.max(0,Math.abs(i)-1);
            b(x,y+i*.149,z,w,.16,.57,i>1?0xffb639:0xd78226);
            if(Math.abs(i)<3)b(x,y+i*.149,z+.32,w-.22,.15,.09,(k+j)%3?i<0?0x863910:0x542319:0xffbf37);
          }
          if(j===(s<0&&k===1||s>0&&k===3?0:1)&&k%2){
            const len=y-.36;
            lit(x,len*.79,z+.45,.13,len*.44,.13,0xffad22);
            honeyDrop(x,len*.57,z+.45);
            b(x,.041,z+.48,.78,.08,.63,0xd98014);
          }
        }
      }
      for(let row=-2;row<=2;row++)for(let col=-2;col<=2;col++){
        const x=7+col*1.86+row%2*.93,z=5.72+row*1.53;
        for(let i=-5;i<=5;i++){
          const w=1.8-.62*Math.max(0,Math.abs(i)-3);
          b(x,.017,z+i*.17,w,.034,.17,0xbd7126);
          b(x,.039,z+i*.17,w-.14,.015,.17,(row+col)%3?0x80401e:0x9e5420);
        }
      }
    }
    lamps.push([3.2,2,2.8],[10.8,2,2.8]);
  } else if(grove){
    const b=v.box.bind(v),lit=glow.box.bind(glow);
    function cap(x:number,z:number,h:number,r:number,c:number){
      for(let i=0;i<10;i++){
        const t=i/10,w=r*(.28+.35*(1-t)**4);
        b(x+.23*r*Math.sin(3.14*t),h*(t+.05),z,w,h*.11,w,i<3?0x85658e:0xd7b3ba);
      }
      const tilt=.21*Math.sin(x*1.5),rise=.48+.24*Math.cos(x*2);
      for(let i=-7;i<=7;i++){
        const t=i/7,u=x+t*r*.95,w=r*Math.sqrt(1.08-t*t),y=h+r*(tilt*t+.036*Math.sin(i+x));
        lit(u,y,z,.145*r,.105*r,w*1.73,0xffb8e6);
        b(u,y+.1*r,z,.145*r,.19*r,w*1.94,c);
        for(let k=1;k<=4;k++){
          const span=(1-k*.18)**2-t*t;
          if(span<=0)break;
          const d=r*Math.sqrt(span),v=y+r*(.15+rise*(k-.5)/4);
          b(u,v,z,.145*r,r*rise*.28,d*2,c,{shade:1+.13*k});
          if((i+7+k*3)%5===0)lit(u,v+rise*r*.13,z+d*.87,.11*r,.045*r,.15*r,0xffdbba);
        }
        if(h>3&&i%3===0){
          const len=.31+.45*Math.cos(i+x)**2;
          b(u,y-len/2,z+w*.68,.04,len,.04,0xcf91cc);
          lit(u,y-len,z+w*.68,.1,.16,.1,0xffd9bd);
        }
      }
    }
    if(site==="树洞入口"){
      // Receding rings frame the passage back to the waking forest.
      for(let layer=0;layer<4;layer++){
        const r=3.75-layer*.66,z=1.35-layer*.52;
        for(let i=-17;i<=17;i++){
          const a=i*.094,x=7+Math.sin(a)*r,y=.28+Math.cos(a)*r*1.23;
          b(x,y,z,.88,.86,.76,[0x75412b,0x512e28,0x36242a,0x203133][layer]!);
          if(!layer){
            b(x,y,z+.37,.5,.49,.12,i%4?0x965932:0xb57b43);
            if(i%3===0)lit(x,y,z+.46,.14,.23,.09,0x6df7d7);
            if(Math.abs(i)<11&&i%2===0)foliage(x,y+.48,z,1.45);
            if(Math.abs(i)>5&&i%2===0)vine(x,y,z+.55,3+i*i%7);
          }
          if(layer===3)lit(x,y,z+.36,.27,.27,.15,0x3ebcaf);
        }
      }
      b(7,1.3,.07,3.54,3.5,.4,0x102c31);
      for(let i=0;i<24;i++){
        const a=i*2.4,r=.12+i*.043;
        lit(7+r*Math.cos(a),1.22+r*Math.sin(a),.34,.09,.1,.1,0x99ffdc);
      }
      for(let j=0;j<14;j++){
        const z=1+j*.6,x=7+.69*Math.sin(j*.49);
        b(x,.024,z,2.5+rand()*.68,.048,.54,j%3?0x806046:0x6b533b);
        for(const s of sides){
          b(x+s*1.13,.059,z,.074,.026,.08,0xc89b59);
          if(j%3===0)lit(x+s*1.64,.085,z,.18,.16,.17,0x7aead3);
        }
      }
      for(const s of sides)for(let i=0;i<22;i++){
        const x=7+s*(4.2+rand()*2.6),z=rand()*9,h=.32+3.8*Math.exp(-z*.65);
        b(x,h*.5,z,1.06,h,1.23,bark);
        foliage(x,h,z,.8+rand()*.84);
      }
      lamps.push([7,1.1,1.6]);
    }else if(site==="松针小铺"){
      // Hollow trunk, recessed display and a scalloped bracket-fungus awning.
      for(let i=0;i<22;i++){
        const x=1.45+i*.52,h=4.4+Math.sin(i*.53)*.34+.3*rand(),z=Math.abs(x-7)>4?1.1:-.24;
        b(x,h/2,z,.61,h,1.17,i%3?0x532e23:0x72402b);
        foliage(x,h,z,1.19);
        if(i%4===0)vine(x,h,z+.66,5);
      }
      for(let i=0;i<3;i++){
        const y=.92+i*.74;
        for(const s of sides)b(7+s*2.47,y,.79,2.97,.14,.88,0xb76c34);
        for(let j=0;j<14;j++){
          if(j>=5&&j<=8)continue;
          const x=3.5+j*.54,h=.21+rand()*.28;
          b(x,y+.08+h/2,.94,.34,h,.34,[0xcf7344,0x6b9e84,0xe4aa53,0x96517a][(j+i*3)%4]!);
          b(x,y+.11+h,.94,.23,.08,.23,0xd3a261);
          b(x,y+.18,1.12,.18,.13,.03,0xffde98);
        }
      }
      for(let i=0;i<39;i++){
        const t=(i-19)/19,x=7+t*5.3,y=3.16+.94*(1-t*t),d=2.77+.24*Math.cos(i*.85);
        b(x,y,d/2,.29,.39,d,i%5?0xa43923:0xc8532d);
        b(x,y-.21,d-.21,.29,.14,.48,0xf8bd75);
        if(i%4===1)b(x,y+.21,d*.68,.27,.08,.31,0xffda98);
      }
      for(let j=0;j<18;j++)b(3.64+j*.395,.44,2.24,.38,.88,.69,j%3?wood:bark);
      b(7,2.97,1.57,2.34,.22,1.53,wood);
      for(let i=-4;i<=4;i++)b(7+i*.23,2.76+.15*Math.cos(i*.77),2.3,.23,.3,.13,0x37645a);
      for(const s of sides){
        b(7+s*2.42,.92,2.24,2.66,.16,.93,oak);
        b(7+s*1.16,1.53,1.74,.22,3.06,.24,wood);
        for(let i=0;i<3;i++){
          const u=7+s*(1.56+i*.33);
          b(u,1.12,2.23,.27,.26,.29,i===1?0x4b9673:0xb76236);
          b(u,1.29,2.23,.16,.09,.17,0xe9bc6d);
        }
        const x=7+s*3.62;
        b(x,1.83,2.11,.25,3.66,.25,bark);
        b(x,3.01,2.85,.07,.8,.08,wood);
        lit(x,2.43,2.85,.39,.6,.39,0xffa52e);
        for(const y of [2.1,2.76])b(x,y,2.85,.51,.1,.51,bark);
        for(let j=0;j<4;j++)b(x-.69*s,1.06+j*.09,2.23,.72-j*.1,.1,.49,0xd3a361);
      }
      b(11.53,3.05,2.25,2.84,.19,.2,bark);
      for(const x of [11.52,12.45])b(x,2.76,2.25,.06,.58,.07,oak);
      b(12,2.09,2.25,1.72,1.12,.22,wood);
      for(let i=0;i<4;i++)b(12,2.39-i*.17,2.39,.22+i*.21,.19,.08,0x88b557);
      b(12,1.73,2.39,.14,.22,.08,0xe5af63);
      for(let j=0;j<10;j++)b(7,.018,2.97+j*.4,6.7-j*.23,.036,.38,j%3?0x73452e:0x854f34);
      for(const s of sides)for(let j=0;j<6;j++){
        const x=7+s*(4.1+j*.42),z=7.48+.52*Math.cos(j);
        foliage(x,.2,z,1.16);
        if(j%2===0)cap(x,z,.65+rand()*.46,.53,0xab4428);
      }
      lamps.push([3.4,2.4,3],[10.6,2.4,3]);
    }else if(site==="荧菌花园"){
      for(const [x,z,h,r] of [[1,1,3.7,1.82],[3.6,1.7,2.35,1.25],[10,.4,4.7,2.36],[12.8,2.3,3,1.62],[13.5,7.6,1.6,1],[2,8.3,1.1,.84]] as const)
        cap(x,z,h,r,h>3?0x8547b3:0xb157a6);
      for(let i=0;i<46;i++){
        const x=rand()*14,z=i%3?rand()*2.5:7.6+rand()*2.3;
        if(Math.abs(x-7)<1.6)continue;
        const h=.18+rand()*.65;
        b(x,h/2,z,.1,h,.1,0xb8ced1);
        lit(x,h,z,h*.58,.12,h*.58,i%3?0x6cfae0:0xff93ca);
        b(x,h+.1,z,h*.4,.12,h*.4,0x689ac2);
      }
      // Broken arcs of mycelium leave a quiet clearing at the centre.
      for(let i=0;i<105;i++){
        const a=i*.19,r=2.7+.61*Math.sin(3*a)+rand()*.56;
        const x=7+r*1.4*Math.cos(a),z=5+r*Math.sin(a);
        if(Math.abs(z-5)<.72||Math.abs(x-7)<1)continue;
        b(x,.009,z,.35+rand()*.41,.018,.32,i%3?0x36565a:0x416a60);
        if(i%3===0)lit(x,.038,z,.082,.063,.095,0x85ead9);
        if(i%5===0)for(let j=-1;j<=1;j++){
          const h=.18+rand()*.26;
          b(x+j*.17,h/2,z,.065,h,.064,0xa8b3b1);
          lit(x+j*.17,h,z,.16,.1,.16,j?0x78d6db:0xeaa1ec);
        }
      }
      lamps.push([3,1.8,2],[10,2,1.9]);
    }else if(site==="盘根大厅"){
      for(let i=0;i<18;i++){
        const a=i*Math.PI/9,x=4+Math.cos(a)*1.55,z=.6+Math.sin(a)*1.25;
        const h=5.2+Math.sin(a*3)*.64;
        b(x,h/2,z,.88,h,.89,i%2?wood:bark);
        foliage(x,h,z,1.9);
        if(i%2===0)vine(x,h,z+.55,6+i%7);
      }
      for(let k=0;k<7;k++)for(let i=0;i<=42;i++){
        const t=i/42,x=4+([9,7,9,-3,-4,1,6][k]!)*t+.75*Math.sin(t*6+k);
        const z=1+[1,2,7,7,2,8,8][k]!*t+.53*Math.cos(t*7+k);
        const y=4.1*(1-t)**3+(k===0?2.9*Math.sin(t*3.14):0),w=.98-.65*t;
        b(x,y-.38*w,z,w,.96*w,w,k%2?0x563324:0x713e29);
        if(k===0&&i<34&&i%4===0)vine(x,y-.16,z+.22,3+i%6);
        b(x,y+.12,z,w*.74,.16,w*.74,i%6?0x67813f:0x93aa50);
        if(i%11===2)lit(x,y+.26,z,.16,.19,.17,0xffbc52);
      }
      for(let i=0;i<58;i++){
        const a=i*.24,r=.36+i*.061;
        b(7+r*Math.cos(a),.012,5+r*.7*Math.sin(a),.39,.024,.17,i%6?0x937046:0xcc9b56);
      }
    }else{
      // Shallow amber runnel across the walkable ford.
      for(let i=0;i<32;i++){
        const t=i/31,x=5.1+4.22*t+.57*Math.sin(t*6.28),z=2.7+4.22*t;
        const width=.94+.24*Math.sin(i*.47)+.35*Math.cos(i*.22);
        b(x,.014,z,width+.24,.026,.43,0x975126);
        b(x,.031,z,width,.014,.36,i%5?0xd58729:0xedaa41);
        if(i%5===2)lit(x-.16,.048,z,.23,.023,.09,0xffbf59);
        for(const side of sides){
          const u=x+side*(width/2+.18+rand()*.16);
          b(u,.032,z,.24+rand()*.43,.07,.31,i%3?0x55633c:0x77643c);
          if(rand()<.4)b(u+side*.21,.065,z,.17+rand()*.27,.14,.28,i%2?0x78884d:0x454a36);
        }
      }
      for(let i=0;i<23;i++){
        const x=i*.62,h=1.2+4.5*Math.exp(-((x-3)**2)/16)+rand()*.68,z=.27+.45*Math.cos(i*.69);
        b(x,h/2-.2,z,.75,h+.5,1.52,i%3?0x493039:0x603737);
        b(x,h,z,.82,.45,1.8,0x567440);
        if(i%2===0)foliage(x,h+.37,z,1.14);
        if(i%3===0)vine(x,h,z+.91,6);
      }
      for(let i=0;i<16;i++){
        const x=10+i*.25,z=1+i*.13,h=1.8-i*.09;
        b(x,h/2,z,.62,h,1.58,bark);
        b(x,h,z,.67,.18,1.61,0x749450);
      }
    }
  } else if (swamp || heart) {
    for (const s of sides) {
      // 盘曲的树根拱券，根窟垂苔、树心透出琥珀脉络。
      for (const base of [1.43, 5.72]) {
        for (let i = 0; i < 11; i++) {
          const t = i / 10, x = 7 + s * (base + .73 - .72 * t - .80 * t ** 4);
          const y = .18 + i * .36, z = .70 - .28 * t;
          v.box(x, y, z, 1.19 - .29 * t, .41, .8, i % 3 === 0 ? bark : mid);
          v.box(x - s * .31, y, z + .36, .17, .42, .18, light);
          if (heart) glow.box(x + s * .19, y, z + .42, .1, .38, .07, 0xff982e);
        }
        for (let j = 1; j <= 4; j++) rock(7 + s * (base + .71 + j * .18), 0, .91 + j * .42, .78, 1.19 - j * .24, .8, bark);
      }
      if (swamp) {
        for (let k = 0; k < 5; k++) {
          const x = 7 + s * (1.6 + k * 1.11);
          foliage(x, 3.6 + .32 * Math.cos(k * 2), .38, 1.3 + rand() * .56);
          vine(x, 3.75, 1.06, 4 + Math.floor(rand() * 9));
          vine(x + .33, 3.62, 1.12, 3 + Math.floor(rand() * 4));
        }
        for (const [u, z] of [[3.13, 2.2], [5.29, 6.98], [2.76, 8.43]] as const) {
          const x = 7 + s * u;
          rock(x, -.34, z, 1.02, .55, .83, 0x335443);
          for (let k = -1; k <= 1; k++) {
            const h = k ? .51 : .89;
            v.box(x + k * .35, h * .5 + .16, z + k * .12, .125, h, .12, 0x7cb6a0);
            glow.box(x + k * .35, h + .17, z + k * .12, k ? .36 : .61, .14, k ? .37 : .56, 0x47d6c2);
            v.box(x + k * .35, h + .29, z + k * .12, k ? .24 : .43, .12, k ? .24 : .37, 0x6fe8ba);
          }
        }
        lamps.push([7 + s * 3.1, 1.48, 2.12]);
      } else {
        for (const [u,z] of [[3.35,1.82],[4.4,7.33]] as const) {
          for(let j=0;j<7;j++){
            const x=7+s*(u+j*.24-.36), h=.16+j*j*.012;
            v.box(x,h*.5,z-.12*j,.35,h,.76,bark);
            v.box(x,h,z-.12*j,.31,.1,.66,0x598464);
            glow.box(x,h*.5,z-.12*j+.39,.13,.07,.06,0xffb338);
          }
          for(let k=0;k<3;k++){
            const x=7+s*(u+k*.48),h=k===1?.94:.58;
            v.box(x,h*.5,z,.14,h,.14,0xf5c988);
            glow.box(x,h,z,.62,.14,.59,0x55cfb1);
            v.box(x,h+.13,z,.4,.15,.4,0x87edc2);
          }
        }
        for(let j=0;j<4;j++)vine(7+s*(2.3+j*.58),4.3,.99,4+j*2);
        lamps.push([7 + s * 2.18, 1.61, 1.63]);
        for (let j = 0; j < 12; j++) {
          const a = j * Math.PI / 12;
          v.box(7 + s * 1.48 * Math.sin(a), 2.36 + 1.54 * Math.cos(a), .93, .47, .48, .51, oak);
          glow.box(7 + s * 1.30 * Math.sin(a), 2.36 + 1.31 * Math.cos(a), 1.15, .21, .3, .12, 0xfac44a);
        }
      }
    }
    if (heart) {
      v.box(7, 2.33, .80, 2.2, 2.50, .38, 0x341929);
      for (let j = -4; j <= 4; j++) glow.box(7, 2.35 + j * .19, 1.17, 1.25 - Math.abs(j) * .26, .20, .23, 0xff9222);
      for (let j = -2; j <= 2; j++) glow.box(7, 2.35 + j * .18, 1.30, .50 - Math.abs(j) * .18, .19, .10, 0xffec88);
      for (let i = 0; i < 42; i++) {
        const a = i * Math.PI / 21;
        v.box(7 + 3.53 * Math.sin(a), .009, 5.14 + 2.64 * Math.cos(a), .30, .018, .20, i % 3 === 0 ? gold : oak);
      }
    }
  } else {
    // 树冠没有矿壁，浮台两侧由枝杈与叶丛托起。
    const clouds = new VoxelBuilder();
    for (const s of sides) {
      for (let i = 0; i < 8; i++) {
        const x = 7 + s * (6.5 - i * .54), y = .26 + i * .37;
        v.box(x, y, .62, 1.23, .82, .93, bark);
        v.box(x, y + .31, .62, 1.14, .31, 1.03, oak);
        if (i % 2 === 0) {
          foliage(x, y + .71, .61, 1.74 + rand() * .67);
          foliage(x + s * .28, y + .32, 1.35, 1.34);
          vine(x, y + .37, 1.81, 4 + i % 3);
          for (let j = 0; j < 4; j++) v.box(x + (j - 1.5) * .23, y + .62, 1.64, .20, .19, .19, j % 2 ? gold : 0xffede0);
        }
      }
      for (const [u, z, w] of [[5.72, 2.02, 2.04], [6.62, 3.1, 1.62], [4.66, 7.98, 1.9], [2.65, 9.02, 1.43], [6.25, 6.74, 1.41]] as const) {
        foliage(7 + s * u, .10, z, w);
        for (let j = 0; j < 4; j++) v.box(7 + s * u + (j - 1.5) * .23, .48 * w, z, .16, .14, .16, j % 2 ? gold : 0xfffaf0);
      }
      cluster(7 + s * 3.51, 1.65, 1.5, 0xffdf68);
      lamps.push([7 + s * 3.72, 2.06, 1.92]);
      for (const [u, y, z] of [[3.66, 1.70, -2.3], [7.14, -.47, 5.9], [4.9, -.9, 9.15], [1.46, -.99, 10.1]] as const) {
        for (let j = -2; j <= 2; j++) {
          const x = 7 + s * (u + j * .69), h = .53 + rand() * .6;
          const offset = .25 * Math.cos(j * 2);
          clouds.box(x, y, z + offset, .97, h, 1.84, 0x8dbbdd);
          clouds.box(x, y + h * .52, z - .12 + offset, .98, .28 + rand() * .34, 1.57, 0xeaf8ff);
        }
      }
    }
    for (let j = 0; j < 8; j++) {
      const w = 7 - .16 * Math.abs(j - 4), z = 3.02 + j * .53;
      v.box(7, .007, z, w, .016, .50, j % 2 ? 0x966d46 : 0xa0764b);
      for (const s of sides) v.box(7 + s * (w * .5 - .16), .025, z, .095, .03, .095, gold);
    }
    // 云门的日轮，留出与翼尖之间的负空间。
    for (let j = 0; j < 32; j++) {
      const a = j * Math.PI / 16;
      glow.box(7 + 1.45 * Math.cos(a), 2.44 + 1.45 * Math.sin(a), -.37, .18, .18, .14, 0xffdd74);
    }
    for (let i = -3; i <= 3; i++) glow.box(7, 2.44 + i * .23, -.36, .93 - Math.abs(i) * .25, .24, .29, 0xffee86);
    const cloud = clouds.toMesh({ castShadow: false });
    group.add(cloud);
    updates.push(t => { cloud.position.x = .46 * Math.sin(t * .35); cloud.position.y = .11 * Math.sin(t * .68); });
  }

  if(site==="树液瀑布"||site==="雨庭"||site==="听雨根廊"){
    const amber=site==="树液瀑布";
    const spray=new VoxelBuilder();
    for(let i=0;i<22;i++){
      const x=grove?1.75+i*.19:4.45+i*.24,h=grove?5.36-.048*i+.29*Math.cos(i*.71):3.5+.37*Math.cos(i*.71),z=(grove?1.31:2.05)+rand()*.31;
      if(i===10||i===14)continue;
      (amber?v:glow).box(x,h/2,z,grove?.194:.25,h,.26,amber?i%3?0xe2871c:0xffae37:0x47b4e7);
      (amber?v:glow).box(x,.04,z+.41,.31,.19,.9+rand(),amber?0xf2a439:0x90f4fc);
      spray.box(x,rand()*(grove?h-.96:2.8)+.5,z+.17,.07,.58,.08,amber?0xfff194:0xe2ffff);
    }
    const streaks=spray.toMesh({emissive:0xffecaa,emissiveIntensity:.55});
    group.add(streaks);
    updates.push(t=>{streaks.position.y=(amber?-1:1)*(.26-(t*1.6% .6))});
    lamps.push([grove?3:7,1.2,3]);
  }else if((site==="盘根大厅"&&!grove)||site==="断枝长桥"){
    for(const s of sides)for(let i=0;i<28;i++){
      const x=7+s*(1.2+.16*i+.24*Math.sin(i*.6)),z=1.3+i*.23;
      const h=3.5*Math.exp(-i*.12)+.26;
      v.box(x,h/2,z,.98,h,.46,i%3?bark:wood);
      v.box(x,h,z,.63,.15,.48,i%5?moss:leaf);
      if(i%6===0)crystal(x,h,z,.73,.24,0x65fdb6);
    }
  }else if(site==="古鹿圣坛"||site==="年轮圣堂"){
    for(const s of sides)for(let i=0;i<4;i++){
      const x=7+s*(2.3+i*.83),z=2.45+.55*i;
      const h=2.4-.48*i;
      v.box(x,h/2,z,.51,h,.51,0x896343);
      v.box(x,h,z,.75,.21,.75,gold);
      glow.box(x,h+.33,z,.26,.5,.26,0xffde75);
    }
  }else if(site==="风铃岛"||site==="初晴台"){
    for(const s of sides){
      const x=7+3.7*s;
      v.box(x,1.9,2.7,.24,3.8,.24,wood);
      v.box(x,3.7,2.7,3.22,.23,.32,oak);
      for(let i=-2;i<=2;i++){
        const u=x+i*.53,h=.43+.23*(i+2);
        v.box(u,3.65-h/2,2.7,.04,h,.04,wood);
        glow.box(u,3.52-h,2.7,.36,.32,.36,gold);
        v.box(u,3.05-h,2.7,.18,.59,.08,i%2?0xcf4560:0x49bcca);
      }
    }
  }else if(site==="星落岛"||site==="星砂浅滩"){
    for(const s of sides)for(let i=0;i<5;i++)
      crystal(7+s*(2+i*.8),0,2.5+rand(),.8+rand()*2,.6,i%2?0xffcc66:0xc595ff);
  }
  const solid = v.toMesh({ castShadow: true, receiveShadow: true, roughness: .9 });
  solid.name = "mine:ground:" + zone;
  const crystals = glow.toMesh({ castShadow: false, emissive: site==="松针小铺"?0xff9424:aura, emissiveIntensity: .22, roughness: .36 });
  crystals.name = "mine:glow";
  group.add(solid, crystals);
  const dust = new VoxelBuilder();
  for (let i = 0; i < 36; i++) {
    const d = .029 + rand() * .045;
    dust.box(.35 + rand() * 13.3, rand() * 2.68, rand() * 2.9, d, d, d, theme.glowCol);
  }
  const motes = dust.toMesh({ castShadow: false, emissive: theme.glowCol, emissiveIntensity: .68 });
  group.add(motes);
  updates.push(t => {
    motes.position.set(.19 * Math.cos(t * .75), .36 + .29 * Math.sin(t * 1.1), 0);
    (crystals.material as THREE.MeshStandardMaterial).emissiveIntensity = .23 + .08 * Math.sin(t * 1.9);
  });
  for (const [x, y, z] of lamps) {
    const lamp = new THREE.PointLight(site==="松针小铺"||site==="树液瀑布"?0xffae46:aura, 2, 5.8, 1.65);
    lamp.position.set(x, y, z);
    group.add(lamp);
    updates.push(t => { lamp.intensity = 2.25 + .34 * Math.sin(t * (hot ? 6 : 2) + x); });
  }
  const fill = new THREE.HemisphereLight(theme.lightCol, 0x413756, .98);
  const key = new THREE.DirectionalLight(theme.lightCol, 1.12);
  key.position.set(7, 12, 8);
  group.add(fill, key);
  return (elapsedSec: number) => { for (const fn of updates) fn(elapsedSec); };
}

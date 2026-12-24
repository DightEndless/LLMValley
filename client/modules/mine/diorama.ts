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

export function buildDiorama(group: THREE.Group, zone: MineZoneKey, theme: {
  floorA: number; floorB: number; rockDark: number; rockMid: number; rockLight: number;
  oreCol: number; glowCol: number; lightCol: number;
},v=new VoxelBuilder(), glow=new VoxelBuilder(),site?:string) {
  const rand = seededRand(seeds[zone]);
  const sky = zone === "wt_canopy", swamp = zone === "wt_roots", heart = zone === "wt_heart";
  const frost = zone === "azure", hot = zone === "thermal";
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
    const pool = swamp || frost || hot;
    const cut = !lane && rim > (pool ? .77 : .96) && z > 2.5;
    if (cut && (!pool || rim > 1.05)) continue;
    const y = cut ? -.48 : 0;
    const side = sky ? bark : dark;
    const tone = Math.cos(.55 * x + Math.sin(z)) + Math.sin(z * 1.81 + .37 * x);
    const col = cut ? dark : tone > .25 ? theme.floorA : theme.floorB;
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
    if (rim >= .66 && rand() < .30) {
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
    const bank = new THREE.Color(swamp ? 0x55cfb4 : frost ? 0x67cded : 0xc14e35);
    const deep = new THREE.Color(swamp ? 0x125c64 : frost ? 0x1a519a : 0x492340);
    for (let i = 0; i < shore.count; i++) colors.push(...bank.clone().lerp(deep, Math.min(1, shore.getX(i) / 1.6)).toArray());
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25 }));
    surface.name = "mine:pool";
    surface.scale.set(.5, 1, .5);
    group.add(surface);
    const gleams = new VoxelBuilder();
    for (const [i, j] of water) if (rand() < .27) {
      gleams.box(i * .5 + .25, -.116, j * .5 + .25, .12 + rand() * .22, .015, .055,
        swamp ? 0xa7ffe1 : hot ? 0xff9042 : 0xb6fcff, { topOnly: true });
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
    for (const s of sides) {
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
      const x=4.45+i*.24,h=3.5+.37*Math.cos(i*.71),z=2.05+rand()*.31;
      if(i===10||i===14)continue;
      glow.box(x,h/2,z,.25,h,.26,amber?i%3?0xd77916:0xffcd53:0x47b4e7);
      glow.box(x,.1,z+.41,.31,.2,.9+rand(),amber?0xfbb433:0x90f4fc);
      spray.box(x,rand()*2.8+.5,z+.17,.07,.58,.08,amber?0xfff194:0xe2ffff);
    }
    const streaks=spray.toMesh({emissive:0xffecaa,emissiveIntensity:.55});
    group.add(streaks);
    updates.push(t=>{streaks.position.y=.26-(t*1.6% .6)});
    lamps.push([7,1.2,3]);
  }else if(site==="盘根大厅"||site==="断枝长桥"){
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
  const crystals = glow.toMesh({ castShadow: false, emissive: theme.glowCol, emissiveIntensity: .22, roughness: .36 });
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
    const lamp = new THREE.PointLight(theme.glowCol, 2, 5.8, 1.65);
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

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import type { AtmosphereSystem } from "../../engine/lighting.ts";
import type { TownBuildingSpec } from "./blocks.ts";

const iron = 0x253443, gold = 0xe9ac42, cream = 0xffedcc, snow = 0xf3f8ff;
const oak = 0xa36037, wood = 0x603629, green = 0x256956, navy = 0x28527c;
const brick = 0xb54536, mint = 0x66aea1, slate = 0x485767;

// 指针绕同一个表轴转动；游戏暂停或跳日时不依赖渲染耗时。
export function appendTownClock(root: THREE.Group, v: VoxelBuilder, atmosphere: AtmosphereSystem,
  x: number, y: number, z: number, size: number) {
  const r = size * .61;
  const face = new VoxelBuilder();
  for (let i = -6; i <= 6; i++) {
    const w = Math.sqrt(1 - (i / 6.6) ** 2) * r * 2;
    const cy = y + i * r / 6.5;
    v.box(x, cy, z + .04, w + .25, r / 6.5, .14, iron);
    v.box(x, cy, z + .12, w + .14, r / 6.5, .06, gold);
    face.box(x, cy, z + .17, w, r / 6.5, .05, 0xffedb0);
  }
  const dial = face.toMesh({ castShadow: false, receiveShadow: false, emissive: 0xffcd77 });
  atmosphere.registerNightTarget({ emissiveMaterial: dial.material as THREE.MeshStandardMaterial, baseIntensity: 1.35 });
  root.add(dial);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    v.box(x + r * .83 * Math.sin(a), y + r * .83 * Math.cos(a), z + .21,
      i % 6 === 3 ? .21 : .094, i % 6 === 0 ? .21 : .094, .04, iron);
  }
  v.box(x, y, z + .35, .16, .16, .09, gold);
  function hand(name: string, length: number, w: number, depth: number) {
    const b = new VoxelBuilder();
    b.box(0, length * .43, 0, w, length * 1.14, .04, 0x182431);
    const mesh = b.toMesh({ castShadow: false, receiveShadow: false });
    mesh.name = name;
    mesh.position.set(x, y, z + depth);
    root.add(mesh);
    return mesh;
  }
  const hour = hand("clock-hour", r * .49, .12, .26);
  const minute = hand("clock-minute", r * .73, .075, .31);
  return (minutes: number) => {
    hour.rotation.z = -Math.PI * 2 * (minutes % 720) / 720;
    minute.rotation.z = -Math.PI * 2 * (minutes % 60) / 60;
  };
}

// 统一用南立面中心为横坐标原点，d 为从墙面向镜头凸出的距离。
// 直接写入现有建筑批次，不给单个窗棂、吊牌、花叶各建一个网格。
export function appendStreetFront(v: VoxelBuilder, lights: VoxelBuilder, spec: TownBuildingSpec,
  width: number, depth: number, door: number, season: string) {
  const east = spec.facing === "east", west = spec.facing === "west";
  const span = east || west ? depth : width;
  const edge = span / 2;
  const winter = season === "winter";
  const leaf = season === "autumn" ? 0xb5682f : 0x46834f;
  const entry = door - edge;
  function box(u: number, y: number, d: number, w: number, h: number, thick: number, color: number, vb = v) {
    if (east) vb.box(.16 - d, y, edge + u, thick, h, w, color);
    else if (west) vb.box(width - .16 + d, y, edge - u, thick, h, w, color);
    else vb.box(edge + u, y, depth - .16 + d, w, h, thick, color);
  }
  function lantern(x: number, y: number, d = .27) {
    box(x, y + .25, d / 2, .08, .09, d + .08, iron);
    box(x, y + .16, d, .29, .10, .28, iron);
    box(x, y, d, .19, .25, .20, gold, lights);
    box(x, y - .16, d, .25, .08, .24, gold);
  }
  function flowers(x: number, y: number, d: number, n: number, color: number) {
    for (let i = 0; i < n; i++) {
      const u = x + (i - (n - 1) / 2) * .22;
      const h = y + (i % 3) * .055;
      box(u, h, d, .25, .24, .26, i % 2 ? leaf : green);
      box(u, h + .12, d + .06, .15, .13, .18, winter ? snow : i % 3 ? color : cream);
    }
  }
  function shutters(x: number, y: number, col: number) {
    for (const s of [-1, 1]) {
      box(x + s * .68, y, .09, .25, .98, .13, col);
      for (const dy of [-.31, .31]) box(x + s * .68, y + dy, .17, .26, .065, .05, wood);
    }
  }
  function porch(x: number, y: number, w: number, col: number) {
    for (let i = 0; i < 3; i++) box(x, y + .11 * i, .61 - i * .24, w, .14, .30, winter ? snow : col);
    for (const s of [-1, 1]) {
      box(x + s * (w / 2 - .15), y - .13, .34, .12, .16, .68, wood);
      box(x + s * (w / 2 - .15), y - .26, .13, .12, .22, .27, wood);
    }
  }
  function panel(x: number, y: number, w: number, h: number, col: number) {
    box(x, y, .21, w, h, .22, wood);
    box(x, y, .34, w - .09, h - .09, .07, gold);
    box(x, y, .39, w - .18, h - .18, .06, col);
  }
  function barrel(x: number, y: number, d: number) {
    box(x, y + .36, d, .56, .72, .54, oak);
    box(x, y + .36, d, .47, .68, .60, 0xc48543);
    for (const dy of [.13, .58]) box(x, y + dy, d, .59, .085, .62, iron);
    box(x, y + .72, d, .45, .055, .43, 0x905230);
  }
  switch (spec.id) {
    case "town_hall":
      // 公共建筑：蓝金垂旗、石拱门和双侧壁灯。
      for (const s of [-1, 1]) {
        const x = s * 2.12;
        box(x, 3.06, .18, 1.04, .095, .16, gold);
        box(x, 2.19, .17, .80, 1.68, .13, navy);
        for (let i = -2; i <= 2; i++) {
          box(x + i * .16, 1.29 + Math.abs(i) * .08, .17, .16, .29, .13, navy);
          box(x + i * .16, 1.16 + Math.abs(i) * .08, .25, .16, .075, .05, gold);
          box(x + i * .10, 2.3, .255, .10, .60 - Math.abs(i) * .21, .06, gold);
        }
        box(s * .89, 1.58, .20, .29, 2.27, .44, 0xe5d8be);
        for (const y of [.61, 2.59]) box(s * .89, y, .21, .42, .21, .54, 0xb3a898);
        lantern(s * 1.29, 1.94);
      }
      for (let i = 0; i < 4; i++) box(0, 2.77 + i * .15, .23, 2.32 - i * .47, .16, .58, i === 0 ? slate : 0xe6d8bb);
      box(0, 2.92, .55, .32, .34, .11, gold);
      box(0, 1.39, .16, .055, 1.78, .06, gold);
      break;
    case "library":
      // 金属采光顶；门前仍留给图书馆修复工程。
      for (const s of [-1, 1]) {
        for (const a of [.43, 1.31]) box(s * a, 4.65, 1.45 - depth / 2, .095, .79, .14, navy);
        box(s * 2.48, 3.82, .05, .14, .51, .17, gold);
        for (const y of [1.52, 2.22]) box(s * 2.23, y, .18, .82, .055, .06, slate);
      }
      box(0, 4.97, 1.49 - depth / 2, 2.86, .10, .24, gold);
      for (let i = 0; i < 4; i++) box(0, 5.67 + i * .13, .16 - depth / 2, 1.28 - i * .30, .14, 1.18 - i * .29, i === 3 ? gold : navy);
      // 书脊形彩釉檐带在修复工程的门廊上方仍可见。
      for(let i=-13;i<=13;i++){
        const u=i*.17;
        box(u,4.04,.11,.15,.34,.17,[navy,0x446577,0x804239,0x325765][(i+13)%4]!);
        box(u,3.95,.207,.13,.026,.032,gold);
        if(i%3===0)box(u,4.13,.208,.084,.04,.03,cream);
      }
      for(const y of [3.84,4.25]) box(0,y,.11,4.77,.075,.27,slate);
      for(const s of [-1,1]){
        for(const y of [.53,.69,2.83])box(s*2.2,y,.16,1.14,.09,.26,slate);
        for(let i=0;i<4;i++)box(s*(1.81+i*.11),2.65+i*.046,.17,.115,.12,.20,0xd5cbb0);
        for(let i=0;i<4;i++)box(s*(2.58-i*.11),2.65+i*.046,.17,.115,.12,.20,0xd5cbb0);
        box(s*.29,3.27,.756,.53,.36,.076,navy);
        box(s*.27,3.31,.81,.44,.29,.045,cream);
        for(const y of [3.27,3.36])box(s*.27,y,.84,.28,.025,.02,0xb08440);
      }
      box(0,3.25,.82,.062,.38,.08,gold);
      break;
    case "shop_general": {
      box(entry,.08,.53,1.48,.12,.42,0x9a836a);
      for (const s of [-1,1]) {
        box(entry+s*.37,.16,.53,.716,.055,.42,0xe3cfab);
        box(entry+s*.76,.115,.48,.07,.13,.47,0xb29a78);
      }
      // Window box between the delivery bin and the steps.
      box(entry-.99,.17,.46,.40,.28,.43,wood);
      box(entry-.99,.29,.46,.45,.09,.47,oak);
      for (let i=-1;i<=1;i++) {
        const u=entry-.99+i*.135;
        box(u,.39,.47,.15,.19,.29,winter?snow:leaf);
        box(u,.48,.53,.11,.095,.11,winter?snow:i===0?gold:cream);
      }
      const x = entry + .78, w = width - door - 1.20;
      for (let i = 1; i < 4; i++) box(x + i * w / 4, 1.33, .14, .08, 1.12, .07, wood);
      box(x + w / 2, 1.55, .15, w, .065, .07, wood);
      for (let i = 0; i < 18; i++) box(-3.55 + i * .418, 2.12, .81, .405, .15, .09, i % 2 ? cream : 0xe5a537);
      // 从坡屋面探出的麦穗山墙。
      box(0, 3.55, -.40, 2.38, 1.35, 1.16, wood);
      box(0, 3.59, .21, 2.17, 1.19, .10, green);
      for (let i = 0; i < 4; i++) {
        box(0, 4.23 + i * .16, -.32, 2.63 - i * .56, .17, 1.38, winter ? snow : navy);
        box(0, 4.20 + i * .16, .395, 2.65 - i * .56, .07, .075, cream);
      }
      for (const u of [-.51, 0, .51]) {
        box(u, 3.55, .29, .07, .72, .065, gold);
        for (let i = 0; i < 5; i++) box(u + (i % 2 ? .09 : -.09), 3.43 + i * .115, .32, .155, .15, .065, i % 2 ? gold : 0xffda77);
      }
      barrel(-3.27, .02, .43);
      // A hanging wheat sign above the delivery corner.
      box(edge+.34,2.23,.12,1.02,.10,.12,iron);
      for(const u of [edge+.18,edge+.68]) box(u,2.05,.12,.045,.34,.05,gold);
      box(edge+.43,1.65,.12,.83,.65,.12,wood);
      box(edge+.43,1.65,.19,.73,.55,.04,green);
      box(edge+.43,1.65,.22,.04,.43,.04,gold);
      for(let i=0;i<5;i++) box(edge+.43+(i%2?.07:-.07),1.56+i*.069,.24,.12,.078,.04,i%2?gold:cream);
      lantern(-3.35, 1.57);
      break;
    }
    case "shop_tavern":
      // 朝广场开门，酒杯招牌和酒桶放在南山墙。
      box(0, 3.97, .13, span, .18, .20, wood);
      for (const s of [-1, 1]) {
        box(s * 2.43, 2.17, .04, .18, 3.66, .22, wood);
        box(s * 1.26, 2.35, .25, 1.44, .12, .49, oak);
        lantern(s * 2.07, 1.77);
        barrel(s * 2.07, .01, .46);
        for (let i = 0; i < 6; i++) box(s * (.82 + i * .22), 5.14 - i * .19, .08, .24, .24, .17, wood);
      }
      panel(0, 4.54, 1.57, 1.48, 0x752f24);
      box(-.11, 4.46, .47, .57, .65, .13, gold);
      box(-.20, 4.46, .55, .085, .53, .06, 0xffda66);
      for (const s of [-1, 1]) box(.30, 4.51 + s * .18, .48, .27, .085, .09, cream);
      box(.44, 4.51, .48, .09, .42, .10, cream);
      for (let i = 0; i < 3; i++) box(-.36 + i * .25, 4.83 + i % 2 * .07, .52, .26, .21, .17, cream);
      box(0, 2.33, .13, span, .14, .22, wood);
      break;
    case "shop_flower":
      porch(entry, 2.31, 1.71, 0xd98d91);
      for (const x of [entry - .74, entry + .74]) lantern(x, 1.91);
      box(2.03, 2.57, .07, 3.82, .13, .17, green);
      flowers(2, .79, .15, 15, 0xef748a);
      for (const x of [-3.78, -.25]) {
        for (let i = 0; i < 7; i++) flowers(x + .1 * (i % 2), 1.03 + i * .30, .18, 2, 0xe47298);
      }
      for (let i = 0; i < 5; i++) {
        const x = -3.68 + .26 * i + (i % 2) * .14;
        box(x, 3.14 + i * .24, .25 - i * .32, .56, .17, .56, leaf);
        flowers(x, 3.20 + i * .24, .30 - i * .32, i % 2 ? 2 : 3, 0xf68699);
      }
      box(2, .64, .16, 3.44, .14, .30, 0xaf7351);
      break;
    case "shop_clinic":
      for (const s of [-1, 1]) {
        const x = s * 1.28;
        box(x, 2.49, .26, 1.39, .13, .64, mint);
        box(x, 2.4, .55, 1.4, .11, .08, cream);
        box(s * 2.43, 1.62, .08, .13, 2.55, .16, green);
        box(s * 2.43, 2.69, .11, .22, .16, .18, mint);
      }
      box(0, .39, .12, span - .24, .14, .18, green);
      box(0, 2.89, .13, span - .1, .14, .21, green);
      // 双老虎窗压进蓝瓦坡面，窗下是薄荷绿条纹遮阳篷。
      for (const s of [-1, 1]) {
        const u = s * 1.42;
        box(u,3.55,-.49,1.04,.91,1.04,green);
        box(u,3.57,.06,.84,.72,.09,cream);
        for(const side of [-1,1]) for(const row of [-1,1])
          box(u+side*.18,3.57+row*.15,.12,.31,.25,.052,0x558697);
        box(u,3.16,.11,1.13,.1,.29,mint);
        for(let i=0;i<5;i++){
          box(u,4+i*.112,-.55,1.3-i*.23,.12,1.55,winter?snow:navy);
          box(u,4+i*.112,.24,1.3-i*.23,.12,.06,i===4?gold:green);
        }
        for(let j=-4;j<=4;j++){
          const col=j%2?cream:mint;
          box(s*1.76+j*.159,2.37,.61,.158,.17,.09,col);
          box(s*1.76+j*.159,2.51,.48,.158,.11,.34,col);
        }
      }
      break;
    case "shop_blacksmith":
    case "watermill": {
      const forge = spec.id === "shop_blacksmith";
      const metal = forge ? iron : 0x437974;
      const copper = forge ? 0xb97247 : 0xe39d47;
      const top = forge ? 2.91 : 3.03;
      for (const x of [-3.18, -1.52, 1.08, 3.18]) {
        box(x, top / 2 + .19, .10, .15, top - .35, .21, metal);
        for (const y of [.55, 2.59]) box(x, y, .13, .20, .11, .24, copper);
      }
      box(0, top - .09, .14, width - .32, .16, .24, metal);
      box(0, top, .18, width - .29, .065, .21, copper);
      lantern(.45, 1.8);
      if (!forge) {
        box(-2.35, 1.47, .18, 1.24, 1.39, .19, wood);
        box(-2.35, 1.47, .30, 1.08, 1.21, .11, 0x467a85, lights);
        for (let i = 0; i < 8; i++) {
          const t = Math.PI * i / 4;
          box(-2.35 + Math.sin(t) * .39, 1.47 + Math.cos(t) * .39, .41, .19, .19, .12, copper);
        }
        box(-2.35, 1.47, .45, .18, .18, .14, gold);
        for (const x of [-3.05, 2.88]) {
          box(x, 1.51, .27, .13, 2.67, .13, copper);
          for (const y of [.44, 1.82, 2.70]) box(x, y, .27, .19, .12, .19, iron);
        }
      }
      break;
    }
    case "house_west_1":
      for (const s of [-1, 1]) {
        shutters(s * 2.03, 1.45, green);
        for (let i = 0; i < 6; i++) box(s * (1.02 + .24 * i), 3.99 - i * .23, .09, .25, .26, .20, wood);
      }
      porch(0, 2.19, 1.84, green);
      lantern(-.86, 1.54);
      break;
    case "house_west_2":
      for (const s of [-1, 1]) shutters(s * 2.03, 1.45, navy);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        box(.90 + .24 * Math.cos(a), 1.48 + .24 * Math.sin(a), .20, .19, .19, .11, i % 2 ? cream : brick);
      }
      porch(0, 2.13, 1.42, navy);
      lantern(-.86, 1.56);
      break;
    case "house_east_1":
      for (const s of [-1, 1]) {
        box(s * 2.37, 2.88, .08, .16, 1.54, .18, mint);
        shutters(s * 1.54, 2.86, green);
        box(s * 1.54, 2.87, .10, .77, .86, .13, wood);
        box(s * 1.54, 2.87, .18, .58, .69, .08, cream, lights);
        box(s * 1.54, 2.87, .24, .06, .71, .07, green);
        flowers(s * 1.54, 2.39, .26, 4, 0xb793e6);
        for (let i = 0; i < 5; i++) flowers(s * 2.21, 4.96, -.57 - i * .69, 3, 0x9878db);
      }
      flowers(0, 2.61, .67, 9, 0xd69fdf);
      lantern(entry - .73, 1.59);
      break;
    case "house_east_2":
      for (const s of [-1, 1]) {
        shutters(s * 1.26, 1.42, brick);
        box(s * 1.26, 2.08, .24, 1.48, .11, .53, wood);
        box(s * 1.26, 2.17, .24, 1.58, .09, .58, winter ? snow : 0xd79651);
      }
      // 朝南的小木凳与陶盆。
      for (const s of [-1, 1]) box(s * .46, .19, .43, .13, .36, .39, wood);
      for (let i = 0; i < 3; i++) box(0, .40, .26 + i * .16, 1.24, .09, .14, oak);
      for (const x of [-2.22, 2.22]) {
        box(x, .28, .36, .46, .56, .46, 0xb65d3e);
        flowers(x, .65, .36, 2, gold);
      }
      break;
  }
}

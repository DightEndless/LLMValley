// ============================================================
// 农场 3D 加工机器（槽位具象化 + 可选坐标优先）与 3D 季节果树模块
//
// 兼容设计：
// - 加工机器：若后端带 pos 则按精确坐标摆放（预留 AI 看图布局），缺省时按槽位顺序
//   陈列在农舍侧院露台/工坊露台；加工中带微晃动效，完工上方悬浮 3D 伪 2D 成品图标。
// - 跨季果树：按实际 (x, y) 坐标渲染幼苗/生长期/成熟果树，随四季换色并挂对应果实。
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { resolveItemIconSpec } from "../items/item-icons.ts";
import { createExtrudedItemMesh } from "../items/voxel-item.ts";

export interface RenderMachineState {
  lineText?: string;
  line?: { to: string };
  id: string;
  kind: string;
  location: string;
  shedId?: string;
  zone?: string;
  pos?: { x: number; y: number };
  span?: { w: number; h: number };
  job?: {
    inputName: string;
    output: { id: string; name: string; kind?: string; count: number };
    readyDay: number;
  };
}

export interface RenderWorkshopShedState {
  map?: "farm" | "north_annex";
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderFruitTreeState {
  id: string;
  kind: string;
  name: string;
  x: number;
  y: number;
  mature: boolean;
  ageProgress: number;
  growthDays: number;
  readyFruit: number;
  fertilizer?: string;
}

// 院内两排台架；工坊中间留出门道，最南不越过 z=9 的公共路。
function machineStand(workshop: boolean, slot: number) {
  const columns = workshop ? 6 : 3;
  const col = slot % columns;
  const row = Math.floor(slot / columns);
  return workshop
    ? { x: 21.27 + col * 0.54 + (col >= 3 ? 0.76 : 0), z: 8.17 + row * 0.55, scale: 0.48, lift: row ? 0.12 : 0.36 }
    : { x: 31.68 + col * 1.12, z: 5.26 + row * 1.06, scale: 0.87, lift: row ? 0.13 : 0.32 };
}

const FRUIT_COLORS: Record<string, number> = {
  apricot: 0xf59e38,
  cherry: 0xd92b45,
  peach: 0xf799a6,
  orange: 0xf5821f,
  apple: 0xd63232,
  pomegranate: 0xb8243c,
  pear: 0xc2d645,
  tangerine: 0xf79a26,
};

export function buildMachineMesh(kind: string, working: boolean): THREE.Group {
  const g = new THREE.Group();
  const vb = new VoxelBuilder();

  switch (kind) {
    case "furnace": {
      // 精修石砌熔炉：阶梯条石基座 + 红砖拱形炉膛 + 铸铁炉门框 + 炉栅炭火 + 收分烟囱铜箍
      vb.block(-0.44, 0, -0.40, 0.88, 0.20, 0.80, 0x5c5b58, { skipBottom: true });
      vb.block(-0.40, 0.20, -0.36, 0.80, 0.56, 0.72, 0x76736d);
      vb.block(-0.42, 0.76, -0.38, 0.84, 0.10, 0.76, 0x54524e);
      vb.block(-0.24, 0.18, 0.30, 0.48, 0.44, 0.10, 0x35373d);
      vb.block(-0.18, 0.22, 0.34, 0.36, 0.32, 0.08, working ? 0xff781f : 0x262220);
      if (working) vb.block(-0.10, 0.26, 0.39, 0.20, 0.16, 0.05, 0xffd24c);
      vb.block(0.38, 0.24, -0.10, 0.14, 0.22, 0.24, 0x8a5b34);
      vb.block(-0.28, 0.86, -0.26, 0.56, 0.34, 0.52, 0x696661);
      vb.block(-0.18, 1.20, -0.18, 0.36, 0.34, 0.36, 0x585652);
      vb.block(-0.21, 1.32, -0.21, 0.42, 0.07, 0.42, 0xc98a3c);
      vb.block(-0.12, 1.54, -0.12, 0.24, 0.06, 0.24, 0x2b2928);
      for(let i=-2;i<=2;i++){
        vb.box(i*.111,.68-.019*i*i,.389,.105,.118,.087,i%2?0xac573c:0xc97b50);
        vb.box(i*.109,.97,.262,.103,.202,.044,i%2?0x97523c:0xaf6449);
      }
      for(const y of [.9,1.13,1.57])vb.box(0,y,0,y>1.4?.44:.62,.064,y>1.4?.44:.59,0x3e4046);
      for(const x of [-.152,.152])vb.box(x,1.355,.216,.039,.038,.021,0xf0bf66);
      for(let j=0;j<3;j++){
        for(const side of [-1,1])vb.box(side*.318,.30+j*.182,.364,.138,.153,.034,j%2?0x95503c:0xad6044);
        vb.box((j-1)*.108,.35,.438,.026,.272,.028,0x423937);
      }
      break;
    }
    case "preserves_jar": {
      // 精修果酱桶：八角倒角橡木条桶 + 双道铆钉铁箍 + 黄铜龙头 + 压盖与木柄
      vb.block(-0.36, 0, -0.36, 0.72, 0.10, 0.72, 0x5e4024, { skipBottom: true });
      vb.block(-0.34, 0.10, -0.34, 0.68, 0.74, 0.68, 0xa16a3e);
      vb.block(-0.38, 0.18, -0.26, 0.76, 0.58, 0.52, 0x966137);
      vb.block(-0.26, 0.18, -0.38, 0.52, 0.58, 0.76, 0x966137);
      vb.block(-0.40, 0.22, -0.36, 0.80, 0.08, 0.72, 0x3d434d);
      vb.block(-0.40, 0.62, -0.36, 0.80, 0.08, 0.72, 0x3d434d);
      vb.block(-0.05, 0.26, 0.36, 0.10, 0.09, 0.14, 0xd4a03e);
      vb.block(-0.36, 0.84, -0.36, 0.72, 0.10, 0.72, 0x7a4e2b);
      vb.block(-0.06, 0.94, -0.06, 0.12, 0.30, 0.12, 0x4b515c);
      vb.block(-0.32, 1.18, -0.05, 0.64, 0.09, 0.10, 0x875832);
      for(const y of [.26,.66])vb.box(0,y,0,.57,.078,.796,0x384252);
      for(const s of [-1,1]){
        vb.box(s*.27,1.227,0,.047,.107,.119,0xe3ac54);
        vb.box(s*.307,.874,0,.045,.146,.754,0x4a4540);
      }
      for(let i=-2;i<=2;i++)vb.box(i*.106,.951,0,.1,.034,.67,i%2?0xbb824b:0xa8693f);
      vb.box(0,.433,.47,.04,.19,.038,0xc58431);
      vb.box(0,.52,.47,.151,.049,.061,0xeaad49);
      for(let i=-2;i<=2;i++){
        vb.box(i*.101,.459,.385,.093,.306,.016,i%2?0x90532f:0xb07343);
        for(const y of [.26,.66])vb.box(i*.101,y,.402,.033,.033,.028,0xcf994e);
      }
      if (working) vb.block(-0.14, 0.40, 0.36, 0.28, 0.18, 0.06, 0xd94c5c);
      break;
    }
    case "drying_rack": {
      // 精修烘干架：A字榫卯木架 + 双层竹篾晾晒筛 + 顶部遮阳檐 + 晾晒干货
      for (const lx of [-0.44, 0.34]) {
        vb.block(lx, 0, -0.26, 0.10, 1.18, 0.10, 0x734d2c, { skipBottom: true });
        vb.block(lx, 0, 0.16, 0.10, 1.18, 0.10, 0x734d2c, { skipBottom: true });
        vb.block(lx, 0.32, -0.26, 0.10, 0.08, 0.52, 0x8c6038);
        vb.block(lx, 0.72, -0.26, 0.10, 0.08, 0.52, 0x8c6038);
      }
      vb.block(-0.38, 0.38, -0.22, 0.76, 0.06, 0.44, 0xd4b472);
      vb.block(-0.38, 0.78, -0.22, 0.76, 0.06, 0.44, 0xd4b472);
      vb.block(-0.48, 1.16, -0.28, 0.96, 0.09, 0.56, 0x996a3e);
      vb.block(-0.44, 1.25, -0.18, 0.88, 0.07, 0.36, 0xb5824e);
      for(let i=-3;i<=3;i++){
        const fabric=i%2?0xf2dba5:0x34817b;
        vb.box(i*.136,1.328,0,.135,.04,.58,fabric);
        vb.box(i*.136,1.23,.29,.135,.18,.054,fabric);
        for(const y of [.44,.84])vb.box(i*.094,y,0,.068,.023,.46,0xaf753e);
      }
      for(const y of [.405,.805]){
        vb.box(0,y,.243,.71,.074,.048,0xb47c42);
        for(const x of [-.386,.386])vb.box(x,y,.26,.065,.06,.033,0xe3b366);
      }
      if (working) {
        vb.block(-0.28, 0.44, -0.12, 0.18, 0.08, 0.20, 0xd9843b);
        vb.block(0.06, 0.44, -0.10, 0.22, 0.08, 0.18, 0xc45848);
        vb.block(-0.24, 0.86, -0.06, 0.16, 0.24, 0.10, 0xd4964c);
        vb.block(0.08, 0.86, -0.06, 0.16, 0.24, 0.10, 0xba6b4a);
      }
      break;
    }
    case "simmering_kettle": {
      // 精修红铜慢熬釜：石砌灶台 + 炭火 + 锤纹红铜鼓腹大釜 + 黄铜铆钉口沿 + 双耳 + 木勺
      vb.block(-0.44, 0, -0.44, 0.88, 0.34, 0.88, 0x5a5753, { skipBottom: true });
      vb.block(-0.38, 0.34, -0.38, 0.76, 0.08, 0.76, 0x45423f);
      vb.block(-0.18, 0.08, 0.36, 0.36, 0.20, 0.10, working ? 0xff7e24 : 0x292522);
      if (working) vb.block(-0.10, 0.12, 0.42, 0.20, 0.12, 0.05, 0xffd54f);
      vb.block(-0.34, 0.42, -0.34, 0.68, 0.50, 0.68, 0xc9733a);
      vb.block(-0.38, 0.50, -0.26, 0.76, 0.34, 0.52, 0xd68045);
      vb.block(-0.26, 0.50, -0.38, 0.52, 0.34, 0.76, 0xd68045);
      vb.block(-0.36, 0.92, -0.36, 0.72, 0.10, 0.72, 0xe0ad48);
      vb.block(-0.46, 0.76, -0.10, 0.10, 0.16, 0.20, 0x4b4e57);
      vb.block(0.36, 0.76, -0.10, 0.10, 0.16, 0.20, 0x4b4e57);
      vb.block(-0.28, 0.96, -0.28, 0.56, 0.06, 0.56, working ? 0xe8a035 : 0x5e4b3c);
      vb.block(0.08, 0.98, -0.06, 0.09, 0.42, 0.09, 0x8c5e34);
      for(let i=-2;i<=2;i++)vb.box(i*.104,.815,.387,.042,.042,.027,0xffcb75);
      for(const x of [-.365,.365])vb.box(x,.86,0,.056,.148,.16,0xba6937);
      break;
    }
    case "mayo_maker": {
      // 精修蛋黄酱机：木座 + 铜箍白瓷搅拌缸 + 侧面手摇曲柄 + 红瓷圆盖 + 前玻璃瓶
      vb.block(-0.34, 0, -0.32, 0.68, 0.28, 0.64, 0x7d5330, { skipBottom: true });
      vb.block(-0.26, 0.28, -0.26, 0.52, 0.58, 0.52, 0xf4efe0);
      vb.block(-0.28, 0.42, -0.28, 0.56, 0.07, 0.56, 0xd4a03e);
      vb.block(-0.28, 0.72, -0.28, 0.56, 0.07, 0.56, 0xd4a03e);
      vb.block(-0.30, 0.86, -0.30, 0.60, 0.10, 0.60, 0xc94e44);
      vb.block(-0.18, 0.96, -0.18, 0.36, 0.10, 0.36, 0xb84239);
      vb.block(0.26, 0.56, -0.04, 0.18, 0.08, 0.08, 0x4b515c);
      vb.block(0.38, 0.56, -0.04, 0.08, 0.24, 0.08, 0x8a5b34);
      vb.block(-0.10, 0.28, 0.28, 0.20, 0.22, 0.16, 0xfff0b3);
      vb.box(0,.522,.36,.215,.051,.17,0x358584);
      vb.box(0,1.094,0,.114,.079,.11,0xe7b658);
      for(const x of [-.174,.174])vb.box(x,.603,.264,.024,.20,.015,0x45847e);
      break;
    }
    case "cheese_press": {
      // 精修奶酪机：厚重橡木压框 + 压石配重 + 金黄蜡封奶酪轮 + 黄铜螺杆
      vb.block(-0.42, 0, -0.32, 0.84, 0.20, 0.64, 0x6b4528, { skipBottom: true });
      vb.block(-0.38, 0.20, -0.08, 0.12, 0.96, 0.16, 0x825735);
      vb.block(0.26, 0.20, -0.08, 0.12, 0.96, 0.16, 0x825735);
      vb.block(-0.42, 1.06, -0.12, 0.84, 0.14, 0.24, 0x5c3b20);
      vb.block(-0.22, 0.20, -0.22, 0.44, 0.34, 0.44, 0xf5cb4c);
      vb.block(-0.26, 0.54, -0.24, 0.52, 0.09, 0.48, 0x96673d);
      vb.block(-0.18, 0.63, -0.16, 0.36, 0.20, 0.32, 0x7b7e85);
      vb.block(-0.05, 0.83, -0.05, 0.10, 0.36, 0.10, 0xc9963c);
      for(const y of [.86,.93,1])vb.box(0,y,0,.139,.033,.139,0x654736);
      for(const x of [-.32,.32])vb.box(x,1.13,.129,.064,.062,.033,0xd9a247);
      break;
    }
    case "press":
    case "oil_press": {
      // 精修压榨机：橡木压床 + 铁艺龙门架 + 栅条压桶 + 黄铜螺杆十字手轮 + 导流铜嘴与琥珀接液罐
      vb.block(-0.44, 0, -0.36, 0.88, 0.22, 0.72, 0x664226, { skipBottom: true });
      vb.block(-0.40, 0.22, -0.09, 0.12, 1.02, 0.18, 0x454b57);
      vb.block(0.28, 0.22, -0.09, 0.12, 1.02, 0.18, 0x454b57);
      vb.block(-0.42, 1.12, -0.12, 0.84, 0.16, 0.24, 0x3b404a);
      vb.block(-0.24, 0.32, -0.24, 0.48, 0.48, 0.48, 0xa17042);
      vb.block(-0.26, 0.40, -0.26, 0.52, 0.07, 0.52, 0x3c424d);
      vb.block(-0.26, 0.66, -0.26, 0.52, 0.07, 0.52, 0x3c424d);
      vb.block(-0.06, 0.80, -0.06, 0.12, 0.56, 0.12, 0xd4a03e);
      vb.block(-0.30, 1.32, -0.05, 0.60, 0.09, 0.10, 0xe3b44c);
      vb.block(-0.05, 1.32, -0.30, 0.10, 0.09, 0.60, 0xe3b44c);
      vb.block(-0.05, 0.26, 0.22, 0.10, 0.08, 0.14, 0xc9963c);
      vb.block(-0.14, 0.08, 0.30, 0.28, 0.24, 0.22, working ? 0xf0ab2e : 0xb4c8d4);
      for(let i=-2;i<=2;i++)vb.box(i*.092,.566,.241,.082,.184,.022,i%2?0xc28a51:0x965731);
      for(const y of [.86,.94,1.02,1.1])vb.box(0,y,0,.16,.037,.16,0x80552c);
      break;
    }
    case "stone_mill": {
      // 橡木台架、双层花岗岩、偏置进料斗和侧传动轮
      const oak = 0x92502a, edge = 0x5e3423, brass = 0xe3a142;
      for (const x of [-.57,.39]) for (const z of [-.43,.21]) {
        vb.block(x,0,z,.18,.55,.18,edge);
        vb.block(x-.02,.08,z-.02,.22,.09,.22,oak);
      }
      vb.block(-.65,.41,-.5,1.3,.14,1.02,oak);
      vb.block(-.66,.52,-.51,1.32,.06,1.04,0xc68749);
      const disk = (v: VoxelBuilder,y:number,stone:number) => {
        for (const [w,d] of [[.94,.46],[.8,.72],[.46,.94]] as const)
          v.block(-w/2,y,-d/2,w,.19,d,stone);
      };
      disk(vb,.58,0x797b80);
      vb.block(-.34,.77,-.34,.68,.025,.68,0x464752);
      const mill = new VoxelBuilder();
      disk(mill,0,0xb6b3a9);
      for (const x of [-.35,.25]) {
        mill.block(x,.19,-.035,.10,.016,.07,0x817f78);
        mill.block(-.035,.19,x,.07,.016,.10,0x817f78);
      }
      mill.block(-.08,.19,-.08,.16,.12,.16,edge);
      mill.block(-.34,.3,-.045,.42,.055,.09,brass);
      const rotor = mill.toMesh({castShadow:true});
      rotor.position.y=.795;
      g.add(rotor);
      vb.block(-.53,.56,-.47,.11,1,.11,edge);
      vb.block(-.52,1.36,-.46,.48,.1,.12,oak);
      vb.block(-.32,1.17,-.34,.25,.15,.26,edge);
      vb.block(-.42,1.3,-.44,.45,.15,.46,oak);
      vb.block(-.52,1.44,-.54,.65,.14,.66,0xb77439);
      vb.block(-.46,1.58,-.48,.53,.01,.54,working ? 0xeeb23d : edge);
      if (working) {
        vb.block(-.38,1.59,-.41,.36,.055,.4,0xf7d668);
        for (const [x,z] of [[-.34,-.12],[-.27,-.33],[-.14,-.21],[-.08,-.36]] as const)
          vb.block(x,1.645,z,.065,.035,.07,0xfcb235);
      }
      const cog = new VoxelBuilder();
      cog.block(-.05,-.2,-.2,.1,.4,.4,0x44434a);
      for (const sign of [-1,1]) {
        cog.block(-.04,sign*.23-.05,-.055,.08,.10,.11,brass);
        cog.block(-.04,-.055,sign*.23-.05,.08,.11,.10,brass);
      }
      cog.block(.05,-.08,-.08,.06,.16,.16,brass);
      const wheel = cog.toMesh({castShadow:true});
      wheel.position.set(.60,.67,.01);
      g.add(wheel);
      vb.block(-.29,.5,.38,.24,.09,.31,edge);
      vb.block(-.36,.01,.45,.38,.35,.32,0xbd854c);
      vb.block(-.32,.36,.48,.30,.09,.26,0x925529);
      vb.block(-.37,.43,.45,.4,.06,.32,0xd69958);
      vb.block(-.32,.49,.51,.30,.035,.22,0xffebc5);
      vb.block(-.23,.14,.77,.12,.13,.015,0xffdda0);
      if (working) g.userData.animateMachine = (t:number) => {
        rotor.rotation.y = t*1.5;
        wheel.rotation.x = -t*3;
      };
      break;
    }
    case "auto_cooker": {
      // 胡桃木灶座、包铜搪瓷锅、黄铜压力表与偏心搅拌臂
      const brass = 0xf1b64d, dark = 0x343440, copper = 0xbd542c, enamel = 0x316465;
      vb.block(-.77,0,-.47,1.54,.14,.94,0x52342c);
      for (let j=0;j<7;j++) vb.block(-.76+j*.22,.14,-.46,.21,.17,.92,j%2?0x9e5733:0x86442b);
      vb.block(-.8,.31,-.5,1.6,.08,1,brass);
      vb.block(-.68,.39,-.39,1.36,.2,.78,enamel);
      for (const x of [-.66,.59]) vb.block(x,.13,.45,.08,.19,.04,brass);
      vb.block(-.24,.12,.46,.48,.21,.04,dark);
      for (const x of [-.16,-.04,.08]) vb.block(x,.15,.5,.08,.13,.02,working?0xff8034:0x5a4441);
      // 矩形切角锅身，锅盖打开可见汤面
      for (const [y,h,r,c] of [[.54,.08,.44,brass],[.62,.32,.47,copper],[.94,.075,.5,brass],[1.015,.01,.41,working?0xffb442:0x623529]] as const) {
        vb.block(-r-.1,y,-r*.66,2*r,h,1.32*r,c);
        vb.block(-r*.66-.1,y,-r,1.32*r,h,2*r,c);
      }
      for (const x of [-.77,.37]) vb.block(x,.82,-.1,.2,.09,.2,dark);
      vb.block(.46,.39,-.35,.22,1.18,.22,dark);
      vb.block(.42,1.51,-.39,.30,.08,.30,brass);
      vb.block(.46,.53,.07,.18,.58,.17,copper);
      vb.block(.35,.97,.17,.4,.37,.14,brass);
      vb.block(.39,1.01,.31,.32,.29,.025,0xfff2c9);
      vb.block(.53,1.12,.34,.045,.06,.02,dark);
      vb.block(.58,1.18,.34,.05,.05,.02,0xb33027);
      vb.block(-.19,.54,-.42,.18,.86,.12,enamel);
      vb.block(-.2,1.34,-.42,.2,.12,.52,enamel);
      vb.block(-.18,1.46,-.08,.16,.08,.16,brass);
      if (working) {
        vb.block(-.32,1.026,.18,.12,.04,.09,0x64823a);
        vb.block(.02,1.026,.21,.09,.05,.1,0xfff2bd);
        vb.block(.09,1.026,-.16,.1,.04,.12,0xdf5428);
      }
      const rotor = new VoxelBuilder();
      rotor.block(-.035,0,-.035,.07,.38,.07,dark);
      rotor.block(-.32,.16,-.04,.64,.07,.08,brass);
      for (const x of [-.31,.24]) rotor.block(x,0,-.04,.07,.16,.08,0x8c4226);
      const paddle = rotor.toMesh({ castShadow: true });
      paddle.position.set(-.1,1.018,0);
      g.add(paddle);
      if (working) {
        const steam = new THREE.Group();
        for (let i=0;i<3;i++) {
          const puff = new THREE.Mesh(new THREE.BoxGeometry(.13,.11,.13),
            new THREE.MeshBasicMaterial({color:0xfff7dc,transparent:true,opacity:.55,depthWrite:false}));
          steam.add(puff);
        }
        g.add(steam);
        g.userData.animateMachine = (t:number) => {
          paddle.rotation.y = t * 3;
          steam.children.forEach((p,i) => {
            const u = (t*.68+i/3)%1;
            p.position.set(.57+.13*Math.sin(u*5),1.6+.58*u,-.24);
            p.scale.setScalar(Math.sin(Math.PI*u)*1.25);
          });
        };
      }
      break;
    }
    case "loom": {
      // 精修织布机：橡木织机架 + 上下经轴 + 白色经线 + 彩色布匹 + 木梭 + 双脚踏板
      vb.block(-0.46, 0, -0.30, 0.12, 1.18, 0.60, 0x734b2b, { skipBottom: true });
      vb.block(0.34, 0, -0.30, 0.12, 1.18, 0.60, 0x734b2b, { skipBottom: true });
      vb.block(-0.46, 1.08, -0.14, 0.92, 0.14, 0.28, 0x5c3b20);
      vb.block(-0.36, 0.86, -0.08, 0.72, 0.12, 0.16, 0xa87c4f);
      vb.block(-0.36, 0.24, 0.12, 0.72, 0.12, 0.16, 0xa87c4f);
      vb.block(-0.30, 0.34, -0.04, 0.60, 0.54, 0.06, 0xf2ede0);
      vb.block(-0.30, 0.32, 0.02, 0.60, 0.30, 0.08, working ? 0x628ec4 : 0xc96c52);
      vb.block(-0.40, 0.56, 0.06, 0.24, 0.08, 0.08, 0xd4a03e);
      vb.block(-0.20, 0.04, -0.10, 0.14, 0.06, 0.34, 0x8f623a, { skipBottom: true });
      vb.block(0.06, 0.04, -0.10, 0.14, 0.06, 0.34, 0x8f623a, { skipBottom: true });
      break;
    }
    default: {
      vb.block(-0.32, 0, -0.32, 0.64, 0.72, 0.64, 0x7c6f62, { skipBottom: true });
      break;
    }
  }

  g.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.78 }));
  return g;
}

export class FarmFacilitiesSystem {
  readonly group = new THREE.Group();
  private readonly shedGroup = new THREE.Group();
  private readonly machineGroup = new THREE.Group();
  private readonly orchardGroup = new THREE.Group();
  private lastShedSig = "";
  private lastMachineSig = "";
  private lastOrchardSig = "";
  private workingNodes: Array<{ node: THREE.Object3D; scale: number; phase: number }> = [];
  private readyDrops: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  private loadSeq = 0;

  constructor() {
    this.group.name = "module:farm-facilities";
    this.shedGroup.name = "module:farm-workshop-sheds";
    this.machineGroup.name = "module:farm-machines";
    this.orchardGroup.name = "module:farm-orchard";
    this.group.add(this.shedGroup, this.machineGroup, this.orchardGroup);
  }

  sync(
    machines: readonly RenderMachineState[] | undefined,
    fruitTrees: readonly RenderFruitTreeState[] | undefined,
    day: number,
    season: string,
    workshopSheds?: readonly RenderWorkshopShedState[] | undefined,
  ): void {
    this.syncWorkshopSheds(workshopSheds ?? []);
    this.syncMachines(machines ?? [], day);
    this.syncFruitTrees(fruitTrees ?? [], season);
  }

  private syncWorkshopSheds(sheds: readonly RenderWorkshopShedState[]): void {
    const sig = sheds.map((s) => `${s.id}:${s.x},${s.y},${s.w},${s.h}`).join("|");
    if (sig === this.lastShedSig) return;
    this.lastShedSig = sig;
    this.disposeGroup(this.shedGroup);
    if (!sheds.length) return;

    const solid = new VoxelBuilder();
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xe6f0f2,
      transparent: true,
      opacity: 0.24,
      roughness: 0.26,
      metalness: 0.06,
      depthWrite: false,
    });

    for (const shed of sheds) {
      const { x, y, w, h } = shed;
      // 1) 石木拼接地坪（略高于草皮避免 Z-fighting）
      solid.block(x - 0.06, 0.01, y - 0.06, w + 0.12, 0.06, h + 0.12, 0x8f8372, { skipBottom: true });
      for (let ty = 0; ty < h; ty++) {
        for (let tx = 0; tx < w; tx++) {
          const alt = (tx + ty) % 2 === 0;
          solid.block(x + tx + 0.03, 0.07, y + ty + 0.03, 0.94, 0.03, 0.94, alt ? 0xba8f5f : 0xad8254, { skipBottom: true });
        }
      }
      // 2) 四角与长边中点立柱 + 顶圈木檐框 + 采光横梁
      const postH = 2.34;
      const postCoords: Array<[number, number]> = [
        [x + 0.08, y + 0.08],
        [x + w - 0.28, y + 0.08],
        [x + 0.08, y + h - 0.28],
        [x + w - 0.28, y + h - 0.28],
      ];
      if (w >= 6) {
        postCoords.push([x + w / 2 - 0.1, y + 0.08], [x + w / 2 - 0.1, y + h - 0.28]);
      }
      for (const [px, pz] of postCoords) {
        solid.block(px, 0.1, pz, 0.2, postH, 0.2, 0x5d3c22, { skipBottom: true });
        solid.block(px - 0.03, 0.1, pz - 0.03, 0.26, 0.16, 0.26, 0x7c7266, { skipBottom: true });
      }
      // 顶圈四边木梁
      solid.block(x - 0.04, 0.1 + postH - 0.12, y - 0.04, w + 0.08, 0.14, 0.18, 0x6b4527);
      solid.block(x - 0.04, 0.1 + postH - 0.12, y + h - 0.14, w + 0.08, 0.14, 0.18, 0x6b4527);
      solid.block(x - 0.04, 0.1 + postH - 0.12, y + 0.14, 0.18, 0.14, h - 0.28, 0x6b4527);
      solid.block(x + w - 0.14, 0.1 + postH - 0.12, y + 0.14, 0.18, 0.14, h - 0.28, 0x6b4527);
      // 轻质采光椽条（每 2 格一条）
      for (let rx = 2; rx < w; rx += 2) {
        solid.block(x + rx - 0.05, 0.1 + postH - 0.08, y + 0.14, 0.1, 0.08, h - 0.28, 0x7e5635);
      }

      // 3) 低透明度半透明采光棚顶（不遮挡下方机器与悬浮成品图标）
      const canopyGeo = new THREE.BoxGeometry(w + 0.2, 0.05, h + 0.2);
      const canopy = new THREE.Mesh(canopyGeo, canopyMat.clone());
      canopy.position.set(x + w / 2, 0.1 + postH + 0.04, y + h / 2);
      canopy.renderOrder = 4;
      this.shedGroup.add(canopy);
    }

    canopyMat.dispose();
    if (!solid.isEmpty) {
      this.shedGroup.add(solid.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.84 }));
    }
  }

  private selected = "";

  pickLine(ray: THREE.Raycaster): string {
    for (const hit of ray.intersectObject(this.machineGroup, true)) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj && obj !== this.machineGroup) {
        if (obj.userData.lineId) return obj.userData.lineId;
        obj = obj.parent;
      }
    }
    return "";
  }

  selectLine(id: string): void {
    this.selected = id;
    const nodes = this.machineGroup.children;
    const next = nodes.find(n => n.userData.lineId === id)?.userData.to;
    for (const n of nodes) {
      const ring = n.userData.ring;
      if (!ring) continue;
      ring.visible = !!id && (n.userData.lineId === id || n.userData.to === id || n.userData.lineId === next);
      ring.material.color.setHex(n.userData.lineId === id ? 0xffd351 : n.userData.to === id ? 0x59ffc3 : 0x6adfff);
    }
  }

  private syncMachines(machines: readonly RenderMachineState[], day: number): void {
    let sig = `${day}|`;
    for (const m of machines) {
      sig += m.line?.to ?? "";
      sig += `${m.id}:${m.kind}:${m.location}:${m.pos ? `${m.pos.x},${m.pos.y}` : ""}:${m.job ? `${m.job.output.id}@${m.job.readyDay}` : ""}|`;
    }
    if (sig === this.lastMachineSig) return;
    this.lastMachineSig = sig;

    const seq = ++this.loadSeq;
    this.disposeGroup(this.machineGroup);
    this.workingNodes = [];
    this.readyDrops = [];

    const stands = new VoxelBuilder();
    let houseSlot = 0;
    let workshopSlot = 0;

    for (let i = 0; i < machines.length; i++) {
      const m = machines[i]!;
      const workshop = m.location === "workshop";
      const { x: mx, z: mz, scale, lift } = m.pos && Number.isFinite(m.pos.x) && Number.isFinite(m.pos.y)
        ? { x: m.pos.x + 0.5, z: m.pos.y + 0.5, scale: 1, lift: 0 }
        : machineStand(workshop, workshop ? workshopSlot++ : houseSlot++);
      const baseFloorY = m.pos && workshop ? 0.1 : 0;
      const hasJob = Boolean(m.job);
      const isReady = Boolean(m.job && day >= m.job.readyDay);
      const isWorking = hasJob && !isReady;

      const node = buildMachineMesh(m.kind, isWorking);
      if (m.line) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(.77,.87,32),
          new THREE.MeshBasicMaterial({side: THREE.DoubleSide, depthWrite:false}));
        ring.rotation.x = -Math.PI/2;
        ring.position.y = .035;
        ring.raycast = () => {};
        node.add(ring);
        Object.assign(node.userData, {lineId:m.id, to:m.line.to, ring});
      }
      node.position.set(mx, baseFloorY + lift + (lift > 0 ? 0.002 : 0), mz);
      node.scale.setScalar(scale);
      if (lift) {
        const width = workshop ? 0.54 : 1.12;
        const topH = 0.08;
        const baseH = Math.max(0.02, lift - topH);
        // 底座柱体止于台面下方（y=0..lift-topH），台面占 y=lift-topH..lift 且比槽步距窄 0.04，彻底消除顶面与相邻台架共面 Z-fighting
        stands.box(mx, baseH / 2, mz, width - 0.08, baseH, width - 0.12, 0x704534);
        stands.box(mx, lift - topH / 2, mz, width - 0.04, topH, width - 0.08, 0xc18a51);
      }
      this.machineGroup.add(node);

      if (isWorking) {
        this.workingNodes.push({ node, scale, phase: i * 1.3 });
      }

      if (isReady && m.job) {
        const spec = resolveItemIconSpec(m.job.output.id, m.job.output.kind);
        const tall = m.kind === "auto_cooker" || m.kind === "stone_mill";
        const baseY = new THREE.Box3().setFromObject(node).max.y + (tall ? .13 : .47) * scale;
        void createExtrudedItemMesh(spec.extrudeUrl, 0.58 * scale)
          .then((mesh) => {
            if (seq !== this.loadSeq) {
              (mesh.material as THREE.Material).dispose();
              return;
            }
            // 料理机和石磨坊较高；成品悬在机器前，避开棚顶横梁。
            mesh.position.set(mx, baseY, mz + (tall ? .55 * scale : 0));
            this.machineGroup.add(mesh);
            this.readyDrops.push({ mesh, baseY, phase: i * 1.1 });
          })
          .catch(() => {
            // 忽略加载失败
          });
      }
    }
    if (!stands.isEmpty) this.machineGroup.add(stands.toMesh({ receiveShadow: true }));
    this.selectLine(this.selected);
  }

  private syncFruitTrees(trees: readonly RenderFruitTreeState[], season: string): void {
    let sig = `${season}|`;
    for (const t of trees) {
      sig += `${t.id}:${t.kind}:${t.x},${t.y}:${t.mature ? 1 : 0}:${Math.floor(t.ageProgress)}:${t.readyFruit}:${t.fertilizer ?? ""}|`;
    }
    if (sig === this.lastOrchardSig) return;
    this.lastOrchardSig = sig;

    this.disposeGroup(this.orchardGroup);
    if (trees.length === 0) return;

    const vb = new VoxelBuilder();
    const canopyCol =
      season === "spring"
        ? 0x67b85a
        : season === "summer"
          ? 0x459442
          : season === "autumn"
            ? 0xd6893a
            : 0x8ea8b8;
    const canopyHi =
      season === "spring"
        ? 0x92d67c
        : season === "summer"
          ? 0x62b554
          : season === "autumn"
            ? 0xebad4b
            : 0xcfe2ed;

    for (const t of trees) {
      const cx = t.x + 0.5;
      const cz = t.y + 0.5;
      const fruitCol = FRUIT_COLORS[t.kind] ?? 0xf27d3b;

      // 树根营养土圈（施肥果树带明显肥料环）
      vb.box(cx, 0.04, cz, 0.72, 0.08, 0.72, t.fertilizer ? 0x7c5a38 : 0x5c432e, { skipBottom: true });
      if (t.fertilizer) {
        const fertCol = t.fertilizer === "tree_fert_high" ? 0x7ce694 : 0xe8c45e;
        vb.box(cx - 0.24, 0.09, cz + 0.20, 0.10, 0.05, 0.10, fertCol, { skipBottom: true });
        vb.box(cx + 0.22, 0.09, cz - 0.18, 0.10, 0.05, 0.10, fertCol, { skipBottom: true });
      }

      const ratio = t.mature ? 1 : Math.min(0.95, t.ageProgress / Math.max(1, t.growthDays));
      if (ratio < 0.45) {
        // 幼苗期
        vb.box(cx, 0.36, cz, 0.16, 0.64, 0.16, 0x785031, { skipBottom: true });
        vb.box(cx, 0.74, cz, 0.52, 0.42, 0.52, canopyCol);
        vb.box(cx, 0.96, cz, 0.34, 0.22, 0.34, canopyHi);
      } else if (!t.mature) {
        // 生长期
        vb.box(cx, 0.62, cz, 0.24, 1.16, 0.24, 0x734a2c, { skipBottom: true });
        vb.box(cx, 1.38, cz, 0.98, 0.72, 0.98, canopyCol);
        vb.box(cx, 1.82, cz, 0.68, 0.42, 0.68, canopyHi);
      } else {
        // 成熟果树
        vb.box(cx, 0.78, cz, 0.32, 1.48, 0.32, 0x6b4428, { skipBottom: true });
        vb.box(cx, 1.72, cz, 1.46, 0.92, 1.46, canopyCol);
        vb.box(cx, 2.34, cz, 1.06, 0.62, 1.06, canopyHi);
        for (const side of [-1, 1]) {
          vb.box(cx + side * 0.23, 1.13, cz, 0.24, 0.36, 0.19, 0x815437);
          const y = side === 1 ? 1.74 : 1.55;
          vb.box(cx + side * 0.70, y, cz - 0.04, 0.50, 0.65, 0.88, canopyCol);
          vb.box(cx + side * 0.71, y + 0.38, cz, 0.38, 0.17, 0.66, season === "winter" ? 0xf8fcff : canopyHi);
        }
        vb.box(cx - 0.14, 2.69, cz - 0.12, 0.63, 0.16, 0.67, season === "winter" ? 0xf8fcff : canopyHi);
        if (season === "spring" && t.readyFruit === 0) {
          // 春日花苞点缀
          vb.box(cx - 0.44, 1.78, cz + 0.75, 0.18, 0.18, 0.12, 0xffcfe0);
          vb.box(cx + 0.42, 2.04, cz + 0.76, 0.18, 0.18, 0.12, 0xfff0f5);
        }
        // 挂载成熟果实（1..3 颗，正面朝向相机最醒目）
        const fruitSlots: ReadonlyArray<[number, number, number]> = [
          [-0.42, 1.62, 0.74],
          [0.40, 1.88, 0.72],
          [0.02, 2.26, 0.58],
        ];
        const showCount = Math.min(3, Math.max(0, t.readyFruit));
        for (let f = 0; f < showCount; f++) {
          const [fx, fy, fz] = fruitSlots[f]!;
          vb.box(cx + fx, fy, cz + fz, 0.24, 0.24, 0.24, fruitCol);
          vb.box(cx + fx - 0.05, fy + 0.05, cz + fz + 0.12, 0.06, 0.05, 0.02, 0xffe3ac);
          vb.box(cx + fx + 0.06, fy + 0.14, cz + fz, 0.14, 0.06, 0.10, 0x326b36);
        }
      }
    }

    if (!vb.isEmpty) {
      this.orchardGroup.add(vb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));
    }
  }

  update(elapsedSec: number): void {
    for (const w of this.workingNodes) {
      if (w.node.userData.animateMachine) { w.node.userData.animateMachine(elapsedSec + w.phase); continue; }
      const pulse = Math.sin(elapsedSec * 7.5 + w.phase);
      w.node.scale.set(1 + pulse * 0.025, 1 - pulse * 0.03, 1 + pulse * 0.025).multiplyScalar(w.scale);
    }
    for (const d of this.readyDrops) {
      d.mesh.rotation.y = elapsedSec * 1.4 + d.phase;
      d.mesh.position.y = d.baseY + Math.sin(elapsedSec * 2.8 + d.phase) * 0.10;
    }
  }

  private disposeGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0]!;
      g.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
    }
  }
}

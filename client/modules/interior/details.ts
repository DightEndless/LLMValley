import { VoxelBuilder, seededRand } from "../../engine/voxel-builder.ts";
import type { InteriorBlueprint, InteriorFurniture } from "./scene.ts";

const walnut = 0x563124, oak = 0x996039, gilt = 0xe3aa4d, linen = 0xffedca;
const pine = 0x266450, berry = 0xac4247, ink = 0x2d4252, copper = 0xb86634;

// 原有灶台与操作台内嵌升级，不占新地格；切换存档时能独立隐藏。
export function kitchenUpgrade(bp: InteriorBlueprint) {
  const stove = bp.furniture.find(f => f.type === "tea_stove");
  const counter = bp.furniture.find(f => f.type === "counter" && f.w >= 2);
  if (!stove || !counter) return;
  const v = new VoxelBuilder();
  const x = stove.x + stove.w / 2, z = stove.y + stove.h / 2;
  v.box(x, 3.02, z, .57, 1.16, .52, copper);
  v.box(x, 3.52, z * .5, .58, .14, z + .51, walnut);
  for (let i = 0; i < 4; i++) {
    v.box(x, 2.10 + i * .14, z, 1.41 - i * .22, .15, .94 - i * .13, i ? copper : pine);
  }
  v.box(x, 2.17, z + .47, 1.38, .065, .06, gilt);
  const u = counter.x + counter.w / 2, front = counter.y + counter.h;
  v.box(u, .47, front, 1.07, .79, .10, ink);
  v.box(u, .36, front + .06, .87, .43, .045, copper);
  v.box(u, .36, front + .09, .75, .31, .035, walnut);
  v.box(u, .62, front + .09, .86, .06, .10, gilt);
  for (const s of [-1, 0, 1]) v.box(u + .29 * s, .76, front + .07, .11, .11, .09, gilt);
  const mesh = v.toMesh({ castShadow: true, receiveShadow: true });
  mesh.name = "farmhouse-kitchen-upgrade";
  mesh.visible = false;
  return mesh;
}

// 地面板缝压在零高度以下，不和地毯、人物脚底或分区地台抢深度。
export function floorTile(v: VoxelBuilder, x: number, z: number, color: number, wood: boolean) {
  v.block(x, -.35, z, 1, .323, 1, wood ? 0x69442d : 0xa29a8f, { skipBottom: true });
  if (!wood) {
    v.block(x + .013, -.027, z + .013, .974, .027, .974, color, { skipBottom: true });
    return;
  }
  for (let row = 0; row < 2; row++) {
    const offset = (z * 2 + row) % 3;
    const start = (x + offset) % 3 === 0 ? .028 : 0;
    v.block(x + start, -.027, z + row * .5 + .016, 1 - start, .027, .47, color,
      { shade: row ? .94 : 1.04, skipBottom: true });
  }
}

export function weave(v: VoxelBuilder, f: InteriorFurniture, theme: InteriorBlueprint["theme"], border: number, fill: number, motif: number) {
  const { w, h } = f, x = f.x + w / 2, z = f.y + h / 2;
  if (w < 1.5 || h < 1.5) return;
  const step = Math.min(.18, (h - .55) / 9, (w - .55) / 9);
  const stitch = (u: number, t: number, col: number) =>
    v.box(x + u, .055, z + t, step, .018, step, col, { topOnly: true });
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const a = Math.abs(i), b = Math.abs(j), r = a + b;
      if (theme === "greenhouse") {
        if (r < 2 || ((a === 2 || b === 2) && r < 5)) stitch(i * step, j * step, r < 2 ? gilt : border);
      } else if (theme === "tavern") {
        if (r <= 4 || a === b) stitch(i * step, j * step, a === b ? gilt : motif);
      } else if (theme === "library") {
        if (b <= 3 && a < 4) stitch(i * step, j * step, a === 3 || b === 3 || !a ? border : j % 2 ? gilt : fill);
      } else if (theme === "clinic") {
        if (w < 4 ? r === 3 || !r : Math.min(a, b) <= 1) stitch(i * step, j * step, motif);
      } else if (r <= 4) stitch(i * step, j * step, r === 4 ? border : r === 3 ? fill : r === 0 ? gilt : motif);
    }
  }
  for (const s of [-1, 1]) {
    v.box(x, .038, z + s * (h / 2 - .13), w - .23, .015, .045, linen);
    v.box(x + s * (w / 2 - .13), .038, z, .045, .015, h - .23, linen);
    for (const t of [-1, 1]) {
      stitch(s * (w / 2 - .37), t * (h / 2 - .37), motif);
      if (w >= 3 && h >= 3) {
        stitch(s * (w / 2 - .55), t * (h / 2 - .37), gilt);
        stitch(s * (w / 2 - .37), t * (h / 2 - .55), gilt);
      }
    }
    if (w >= 4) for (let j = -1; j <= 1; j++) stitch(s * (w * .30), j * step, j ? motif : border);
    for (let i = 0; i < h * 4; i++) {
      v.box(x + s * (w / 2 - .03), .023, f.y + .12 + i * .25, .06, .022, .10, linen);
    }
  }
}

function bouquet(v: VoxelBuilder, x: number, y: number, z: number, c: number, scale = 1) {
  v.box(x, y + scale * .19, z, .30 * scale, .38 * scale, .28 * scale, 0x4f8e80);
  v.box(x, y + .39 * scale, z, .25 * scale, .07 * scale, .24 * scale, gilt);
  for (const s of [-1, 0, 1]) {
    const h = scale * (s ? .21 : .38);
    v.box(x + s * .10 * scale, y + scale * .42 + h / 2, z, .13 * scale, h, .16 * scale, pine);
    v.box(x + s * .16 * scale, y + scale * .45 + h, z, .20 * scale, .21 * scale, .22 * scale, s ? c : linen);
  }
}

function openBook(v: VoxelBuilder, x: number, y: number, z: number, cover: number) {
  v.box(x, y + .03, z, .61, .06, .43, cover);
  for (const s of [-1, 1]) {
    v.box(x + .14 * s, y + .075, z, .265, .05, .37, linen);
    for (let i = -1; i <= 1; i++) v.box(x + .14 * s, y + .106, z + i * .08, .17, .013, .025, oak);
  }
  v.box(x, y + .089, z + .14, .035, .026, .23, berry);
}

// 织物、浴室釉砖与床头木作分别跟随住户。
export const homeColors: Partial<Record<string, readonly [number, number, number]>> = {
  in_house_west_1: [0x44624c, 0xb8ac87, 0x613f2c],
  in_house_west_2: [0xae4937, 0x929779, 0x854832],
  in_house_east_1: [0x756690, 0xb2d4cb, 0x715747],
  in_house_east_2: [0xb95636, 0xce976c, 0x773d27],
  in_shop_general_home: [0x396875, 0xaa9e86, 0x795334],
  in_shop_tavern_home: [0x873744, 0x648184, 0x613729],
  in_shop_flower_home: [0xbf6073, 0xa8c5a0, 0x986343],
  in_library_home: [0x496058, 0x849e9d, 0x51352c],
  in_town_hall_home: [0x344b70, 0x939dab, 0x583626],
};

function tea(v: VoxelBuilder, x: number, z: number, color: number) {
  v.box(x, .82, z, .4, .05, .38, linen);
  v.box(x, .94, z, .23, .2, .23, color);
  v.box(x, 1.045, z, .19, .015, .19, walnut);
  v.box(x + .14, .95, z, .09, .1, .07, color);
}

function homeTable(v: VoxelBuilder, id: string, x: number, z: number, w: number, d: number, color: number) {
  const u = x + w / 2, t = z + d / 2;
  switch (id) {
    case "in_house_west_1": // 粗麻桌旗、切开的乡村面包
      v.box(u,.81,t,.96,.04,1.93,color);
      for (let i=-3;i<=3;i++) v.box(u+i*.13,.78,t+.97,.06,.17,.06,linen);
      v.box(u,.87,t,.81,.09,.56,oak);
      for (let i=-2;i<=2;i++) v.box(u+i*.14,.99,t,.13,i===2?.12:.19,.38,i===2?0xe6c17c:0xc67938);
      tea(v,x+.43,t, pine);
      break;
    case "in_house_west_2": // 一大一小两份早餐
      for (const s of [-1,1]) {
        v.box(u+s*.97,.81,t,.74,.035,1.29,s===1?pine:color);
        v.box(u+s*.97,.85,t,.56,.05,.51,linen);
        for(let j=0;j<(s===1?2:4);j++) v.box(u+s*.97,.91+j*.061,t,.41,.06,.36,j%2?0xd18b36:0xffca69);
        tea(v,u+s*.55,t-.41,s===1?pine:color);
      }
      break;
    case "in_house_east_1":
      bouquet(v,u+.49,.79,t-.41,0xcc8ae3,.85);
      openBook(v,u-.33,.79,t+.13,color);
      tea(v,u+.34,t+.42,0x90b0ae);
      break;
    case "in_house_east_2": // 陶器与釉色小样
      for (let i=-2;i<=2;i++) {
        const h=.28+(i*i+2)%3*.14, a=u+i*.49;
        const clay=[pine,0xbc6538,0x4c8e94,linen,0xe3ad51][i+2]!;
        v.box(a,.79+h/2,t,.34,h,.34,clay);
        v.box(a,.83+h,t,.21,.1,.21,clay);
        v.box(a,.9+h,t,.27,.06,.27,clay);
        v.box(a,.935+h,t,.16,.02,.16,walnut);
        v.box(a,.91,t,.35,.045,.35,gilt);
      }
      break;
    case "in_shop_general_home": // 铜框算盘、账册
      openBook(v,u-.59,.79,t,pine);
      v.box(u+.4,.83,t,.96,.08,.62,walnut);
      for(let i=0;i<6;i++){
        const a=u+.035+i*.146;
        v.box(a,.88,t,.031,.025,.56,gilt);
        for(let j=0;j<3;j++)v.box(a,.91,t-.21+j*.116+(i%3)*.063,.106,.08,.09,j?oak:berry);
      }
      tea(v,u+1.14,t+.35,color);
      break;
    case "in_shop_tavern_home": // 打烊后留下的棋局
      for(let i=0;i<64;i++){
        const a=u+(i%8-3.5)*.14,b=t+(Math.floor(i/8)-3.5)*.14;
        v.box(a,.82,b,.14,.06,.14,(i+Math.floor(i/8))%2?linen:walnut);
        if([4,6,11,21,32,37,50,59,61].includes(i))v.box(a,.91,b,.10,.12,.10,i<28?ink:0xeab64c);
      }
      for(const s of [-1,1])tea(v,u+s,t+s*.33,s<0?color:pine);
      break;
    case "in_shop_flower_home":
      for(let i=-1;i<=1;i++) bouquet(v,u+i*.46,.79,t+i*.25,[berry,0xa782dd,gilt][i+1]!,.82+i*.15);
      break;
    case "in_library_home":
      openBook(v,u-.27,.79,t,color);
      for(let i=0;i<5;i++)v.box(u+.46,.84+i*.095,t+.13,.49,.092,.38,[oak,berry,pine][i%3]!);
      break;
    case "in_town_hall_home": // 沙盘上的钟楼与两岸
      v.box(u,.84,t,2.13,.10,.85,pine);
      v.box(u,.9,t,2.07,.04,.18,0x508da7);
      for(let i=-2;i<=2;i++){
        const a=u+i*.39,b=t+(i%2?.25:-.23),h=i?.19:.47;
        v.box(a,.9+h/2,b,.23,h,.21,linen);
        v.box(a,.94+h,b,.29,.09,.28,i?berry:ink);
      }
      break;
  }
}

// 家具的所有摆件都由实际台面位置派生，保留展示物品和座位的空位。
export function furnish(v: VoxelBuilder, bp: InteriorBlueprint, f: InteriorFurniture) {
  const { x, y: z, w, h: d } = f;
  const cx = x + w / 2, cz = z + d / 2, front = z + d;
  const accent = bp.theme === "tavern" ? berry : bp.theme === "clinic" ? 0x5ca298 :
    bp.theme === "greenhouse" || bp.theme === "farmhouse" ? pine : bp.theme === "hall" ? 0x3e5880 : oak;
  const palette = homeColors[bp.id];
  if (palette && z === 1) {
    const [cloth, tile, timber] = palette;
    if (f.type === "bed" || f.type === "wardrobe") {
      const top = f.type === "bed" ? 1.07 : 1.65;
      v.box(cx, top/2, .51, w-.04, top, 1.06, timber);
      v.box(cx, top+.035, .54, w-.03, .07, 1.04, oak);
      if (f.type === "bed") {
        for (let i=0;i<3;i++) v.box(x+.34,1.18+i*.081,.62,.43,.08,.29,[cloth,linen,timber][i]!);
        if (w>1) {
          v.box(x+w-.41,1.27,.59,.09,.27,.09,gilt);
          v.box(x+w-.41,1.51,.59,.39,.24,.34,0xffd792);
          v.box(x+w-.41,1.65,.59,.41,.05,.36,cloth);
        }
      }
    }
    if (["washstand","toilet","shower"].includes(f.type)) {
      v.box(cx,1.14,.51,1,2.28,1.02,tile);
      v.box(cx,2.32,.52,1,.08,1.06,timber);
      for (let i=0;i<6;i++) v.box(cx,.21+i*.36,1.025,.99,.017,.009,linen);
      if (f.type === "toilet") {
        v.box(cx,1.57,1.11,.73,.09,.22,timber);
        for (let i=0;i<3;i++) v.box(cx-.23+i*.23,1.72,1.13,.15,.21,.15,[linen,cloth,pine][i]!);
      }
    }
  }
  switch (f.type) {
    case "crate":
      if(bp.id!=="in_beach_hut") break;
      if(w===2){
        for(const u of [x+.11,x+w-.11])v.box(u,.79,cz,.13,1.58,1.72,walnut);
        for(const y of [.13,.79,1.47])v.box(cx,y,cz,w,.10,1.74,oak);
        for(const s of [-1,1]){
          const u=cx+s*.43;
          v.box(u,.41,cz+.3,.78,.46,1.05,0xbd8043);
          v.box(u,.49,cz+.84,.29,.09,.04,walnut);
          for(let i=0;i<3;i++)v.box(u, .91+i*.14,cz+.36,.69-i*.06,.14,.86,[ink,linen,0x478f89][i]!);
        }
        for(let i=0;i<5;i++){
          const u=x+.29+i*.34;
          v.box(u,1.68,cz+.44,.22,.29,.22,[pine,berry,gilt,ink,linen][i]!);
          for(const h of [1.55,1.83]) v.box(u,h,cz+.44,.28,.05,.28,0xeac186);
        }
      }else if(x<7){
        v.box(cx,.38,cz,.78,.76,.74,0x76482d);
        v.box(cx,.8,cz,.88,.09,.8,0xc78a53);
        v.box(cx,.52,cz+.38,.68,.28,.04,oak);
        v.box(cx,.54,cz+.42,.13,.07,.04,gilt);
        v.box(cx,.89,cz,.34,.09,.32,ink);
        v.box(cx,1.09,cz,.08,.36,.08,gilt);
        v.box(cx,1.34,cz,.51,.3,.47,0xffce73);
        v.box(cx,1.51,cz,.41,.055,.38,linen);
      }else{
        v.box(cx,.33,cz,.88,.66,.81,0x305460);
        v.box(cx,.71,cz,.94,.11,.87,oak);
        v.box(cx,.49,cz+.42,.15,.19,.05,gilt);
        v.box(cx,.81,cz,.76,.09,.55,walnut);
        for(let i=0;i<5;i++)v.box(cx-.24+(i%3)*.23,.90,cz+(i<3?.1:-.1),.17,.09,.14,[ink,0x969587,0xdba873,0x688281,0xd9cab2][i]!);
      }
      break;
    case "toilet": {
      // 下侧浴室用格栅遮住入口斜视线，格栅落在原洁具占地内。
      if (!homeColors[bp.id] || z < 5) break;
      const u = cx + (x < bp.width / 2 ? .44 : -.44);
      for (let i=0; i<6; i++) v.box(u,.83,z+.09+i*.16,.072,1.66,.085,homeColors[bp.id]![2]);
      for (const y of [.18,1.66]) v.box(u,y,cz,.11,.09,.99,oak);
      break;
    }
    case "shower": {
      const palette = homeColors[bp.id];
      if (!palette) break;
      const [cloth, tile, timber] = palette;
      const side = x < bp.width / 2 ? -1 : 1;
      for (let i=0; i<5; i++) {
        v.box(cx, .37+i*.37, z+.125, .86, .02, .014, linen);
        v.box(cx+side*.47, .15, z+.18+i*.16, .07, .28, .13, timber);
        v.box(cx, .035, z+1.11+i*.117, .87, .065, .092, i%2 ? timber : oak);
      }
      for(const u of [-.42,.42]) v.box(cx+u,1.08,z+.13,.06,2.15,.053,timber);
      v.box(cx,2.09,z+.13,.9,.13,.09,cloth);
      v.box(cx+side*.42,1.3,cz,.065,.065,.61,gilt);
      v.box(cx+side*.42,.97,cz,.075,.64,.46,cloth);
      v.box(cx+side*.42,.78,cz,.09,.074,.46,tile);
      break;
    }
    case "barrel":
      if (bp.id === "in_shop_tavern") {
        for (let i = 0; i < d; i++) {
          const t = z + i + .5;
          for (let k = -2; k <= 2; k++) v.box(cx + k * .117, .832, t, .11, .025, .58, k % 2 ? oak : 0xb97744);
          v.box(cx + .12, .86, t, .095, .05, .1, walnut);
          v.box(cx, .4, t + .34, .28, .18, .03, linen);
          v.box(cx, .4, t + .36, .16, .066, .02, i % 2 ? berry : pine);
        }
        break;
      }
      if(bp.id!=="in_beach_hut") break;
      for(const u of [x+.19,x+w-.19])v.box(u,.32,cz+.26,.13,.64,.9,walnut);
      v.box(cx,.65,cz+.26,w,.14,1,oak);
      for(const u of [cx-.47,cx-.14]){
        v.box(u,.23,cz+.32,.26,.46,.35,0x315668);
        v.box(u,.12,cz+.54,.26,.24,.35,ink);
        v.box(u,.46,cz+.32,.28,.08,.37,gilt);
      }
      for(let i=0;i<3;i++)v.box(cx+.47,.78+i*.12,cz+.24,.74,.12,.65,[pine,linen,0x528f99][i]!);
      break;
    case "workbench":
      if (bp.id === "in_shop_flower_greenhouse") {
        for (let i = 0; i < 3; i++) {
          const u = cx + (i - 1) * 1.1;
          v.box(u, .49, cz, .97, .34, .62, i === 1 ? oak : walnut);
          v.box(u, .64, cz, 1, .09, .68, oak);
          v.box(u, .5, cz + .33, .44, .14, .04, linen);
          v.box(u, .5, cz + .36, .28, .05, .025, pine);
          v.box(u, .95, cz, .92, .06, .74, pine);
          v.box(u, .99, cz, .83, .045, .63, 0x513825);
          for (let j = 0; j < 4; j++) {
            v.box(u - .3 + .2 * j, 1.06, cz + .19, .13, .11, .13, 0x85ac51);
          }
        }
        break;
      }
      if (bp.id === "in_shop_tavern") {
        v.box(cx, .96, cz, 1.4, .08, .73, 0xe1af6c);
        for (let i = 0; i < 4; i++) v.box(cx - .5 + i * .15, 1.06, cz, .13, .12, .35, i ? 0xe59136 : pine);
        v.box(cx + .31, 1.04, cz, .17, .08, .43, 0xc5c7bb);
        v.box(cx + .31, 1.04, cz + .28, .09, .08, .2, walnut);
        break;
      }
      if(bp.id==="in_beach_hut"){
        v.box(cx,.942,cz,1.8,.044,1.76,0x27555b);
        for(let i=0;i<8;i++){
          v.box(cx-.74+i*.127,.98,cz+.18,.028,.025,1.02,linen);
          v.box(cx-.29,.99,cz-.28+i*.128,.94,.025,.027,0xa6cfbb);
        }
        for(let i=0;i<3;i++){
          v.box(cx+.37+i*.17,1,cz+.32,.1,.08,.51,linen);
          v.box(cx+.37+i*.17,1.01,cz+.18,.105,.09,.17,i===1?berry:gilt);
        }
        v.box(cx+.48,1.08,cz-.52,.67,.23,.47,oak);
        for(let i=0;i<4;i++)v.box(cx+.24+i*.16,1.22,cz-.52,.12,.08,.37,i%2?ink:gilt);
        break;
      }
      if(bp.id==="in_forest_cabin"){
        v.box(cx-.46,.94,cz,1.55,.04,1.18,0xeac88c);
        for(let i=0;i<10;i++){
          v.box(cx-.46+.14*Math.sin(i*.7),.97,cz-.49+i*.11,.17,.02,.116,0x53898a);
          v.box(cx-.84+.22*Math.cos(i*.7),.98,cz-.49+i*.11,.07,.03,.06,berry);
        }
        openBook(v,cx+.86,.92,cz+.32,pine);
        for(let i=0;i<3;i++)v.box(cx+.55+i*.29,1.09,cz-.62,.21,.34,.23,[pine,0x63517b,oak][i]!);
      }
      if (bp.id === "in_shop_carpenter") {
        for (let i = 0; i < 3; i++) {
          v.box(cx, .98 + i * .10, cz - .36, w * .67 - .22 * i, .11, .34, i % 2 ? oak : 0xdeab66);
        }
        v.box(cx, .94, cz + .35, 1.35, .045, .62, 0x46748b);
        for (const s of [-1, 1]) {
          v.box(cx + s * .42, .97, cz + .35, .035, .02, .43, linen);
          v.box(cx, .97, cz + .35 + s * .18, .86, .02, .035, linen);
        }
      }
      break;
    case "counter":
      for (let i = 0; i < w; i++) {
        const u = x + i + .5;
        v.box(u, .47, front - .05, .85, .62, .045, accent);
        v.box(u, .47, front - .022, .70, .46, .025, bp.theme === "clinic" ? 0xe0f0ed : 0x804626);
        v.box(u, .63, front - .006, .15, .06, .025, gilt);
      }
      v.box(cx, .84, front - .03, w - .09, .075, .055, gilt);
      if (w >= 3 && bp.theme === "greenhouse") {
        // 花艺包装台：鼠尾草绿台垫、两卷彩带和展开的牛皮纸。
        v.box(cx, .961, cz, 1.48, .027, .79, 0x648775);
        v.box(cx + .13, .98, cz, .82, .021, .63, 0xe1b581);
        v.box(cx + .13, 1, cz - .28, .85, .068, .08, 0xf0cb97);
        for (const s of [-1, 1]) {
          v.box(cx - .51, 1.044, cz + s * .16, .21, .14, .21, s > 0 ? berry : gilt);
          v.box(cx - .51, 1.12, cz + s * .16, .23, .025, .23, linen);
          v.box(cx - .51, 1.135, cz + s * .16, .085, .01, .085, walnut);
        }
        bouquet(v, x + .85, .96, cz, 0xee6b8c, .87);
        bouquet(v, x + w - .87, .96, cz, 0xffbf4f, .73);
      }
      if (bp.theme === "tavern" && w > 3) {
        for (let i = 0; i < w; i++) {
          const u = x + i + .5;
          v.box(u, .957, cz, .989, .023, .97, i % 2 ? 0xbf854e : 0xc78e56);
          v.box(u, .85, front - .005, .94, .037, .04, 0xe4b96d);
        }
        v.box(x + w - 1.46, .99, cz, 1.31, .042, .65, walnut);
        for (let i = 0; i < 10; i++)
          v.box(x + w - 2 + i * .12, 1.017, cz, .069, .021, .52, copper);
        for (let i = 0; i < 3; i++) {
          const u = x + w - 1.85 + i * .39;
          v.box(u, 1.16, cz, .095, .40, .10, gilt);
          v.box(u, 1.36, cz + .09, .12, .095, .28, copper);
          v.box(u, 1.5, cz, .10, .23, .11, i === 1 ? pine : berry);
        }
      }
      break;
    case "table":
      if (homeColors[bp.id]) {
        homeTable(v, bp.id, x, z, w, d, homeColors[bp.id]![0]);
        break;
      }
      if (bp.theme === "clinic") {
        // 下层读物，台面有纸巾和一盏遮光台灯
        v.box(cx,.19,cz,.82,.08,.82,pine);
        for(let i=0;i<5;i++){
          const u=cx-.25+i*.125, h=.28+(i%3)*.056;
          v.box(u,.23+h/2,cz+.18,.112,h,.38,[pine,0xb15e44,0x678a95,0xc88b48,walnut][i]!);
          v.box(u,.32,cz+.38,.078,.045,.022,linen);
        }
        v.box(cx+.14,.89,cz+.18,.42,.2,.24,0x54958d);
        v.box(cx+.14,1.03,cz+.18,.17,.12,.04,linen);
        v.box(cx-.17,.83,cz-.16,.29,.08,.28,pine);
        v.box(cx-.17,1.1,cz-.16,.065,.48,.065,gilt);
        for(let i=0;i<3;i++) v.box(cx-.17,1.29+i*.1,cz-.16,.48-i*.08,.1,.48-i*.08,0xffdf9f);
        break;
      }
      if(bp.id==="in_forest_cabin"){
        v.box(cx,.81,cz,.96,.04,.65,0x8c5146);
        v.box(cx-.18,.95,cz,.32,.24,.32,0x42583d);
        v.box(cx-.18,1.08,cz,.36,.04,.36,linen);
        v.box(cx-.18,1.104,cz,.28,.012,.28,0xa17635);
        v.box(cx+.25,.91,cz,.17,.16,.17,linen);
        break;
      }
      if(bp.id==="in_beach_hut"){
        openBook(v,cx-.85,.79,cz,ink);
        v.box(cx-.86,.82,cz+.33,.49,.048,.045,gilt);
        v.box(cx+.86,.81,cz,.84,.04,.65,0x427978);
        v.box(cx+.86,.9,cz,.31,.16,.31,linen);
        v.box(cx+.86,1,cz,.4,.07,.4,0x99c3c3);
        v.box(cx+.86,1.04,cz,.32,.03,.32,0xd79044);
        for(const d of [.24,.29])v.box(cx+.86,.86,cz+d,.61,.04,.031,walnut);
        break;
      }
      if (bp.theme === "market" || w < 1.8) break;
      if (bp.theme === "library" || bp.theme === "hall") {
        if (bp.theme === "hall") {
          // 一桌登记，一桌查阅街区图。
          const map = cx > 8;
          v.box(cx,.81,cz,1.68,.04,1.38,0x304562);
          v.box(cx,.84,cz,1.18,.025,.91,linen);
          if (map) {
            for(let i=-3;i<=3;i++) v.box(cx+i*.14,.86,cz+i*.06,.15,.018,.12,0x5b9da5);
            for(const s of [-1,1]) for(let j=0;j<3;j++) v.box(cx+s*(.09+j*.16),.86,cz-s*.24,.12,.02,.15,j===1?berry:gilt);
          } else {
            for(let j=-2;j<=2;j++) v.box(cx-.08,.86,cz+j*.14,.77,.016,.03,ink);
            v.box(cx+.4,.89,cz+.28,.16,.08,.16,berry);
          }
          break;
        }
        openBook(v, cx - .35, .79, cz + .25, berry);
        for (let i = 0; i < 3; i++) {
          v.box(cx + .49, .84 + i * .095, cz + .38, .47 - i * .045, .09, .34, [pine, berry, ink][i]!);
          v.box(cx + .49, .84 + i * .095, cz + .555, .31, .046, .015, linen);
        }
        break;
      }
      if (bp.theme === "greenhouse") {
        // 展示桌上的纸样和捆扎好的花茎。
        v.box(cx, .804, cz, 1.19, .028, .73, 0xd6a26d);
        for (let i = 0; i < 4; i++) {
          const t = cz - .19 + i * .12;
          v.box(cx, .849, t, .78, .055, .048, pine);
          v.box(cx + .33 + .09 * (i % 2), .89, t, .2, .13, .11, i % 2 ? berry : linen);
        }
        v.box(cx - .09, .88, cz, .11, .05, .51, gilt);
        bouquet(v, x + .48, .79, cz, 0xc890de);
        for (let i = 0; i < 3; i++) v.box(x + w - .45 - i * .26, .87, cz, .21, .16, .24, [gilt, pine, berry][i]!);
        break;
      }
      if (bp.id === "in_shop_tavern" && d === 2) {
        v.box(cx, .8, cz, .83, .02, 1.91, x === 2 ? berry : pine);
        for (const s of [-1, 1]) v.box(cx, .817, cz + s * .82, .84, .015, .048, gilt);
        if (x > 2) bouquet(v, cx, .81, cz, 0xf6b547, .71);
      }
      for (const s of [-1, 1]) {
        const u = cx + s * (w * .5 - .49);
        if (bp.id === "in_shop_tavern" && z >= 10 && x !== 2) {
          if (x === 7) {
            openBook(v, cx, .79, cz, berry);
            break;
          }
          v.box(u, .81, cz, .39, .04, .39, walnut);
          v.box(u, .98, cz, .23, .30, .23, copper);
          v.box(u, 1.14, cz, .25, .07, .25, linen);
          v.box(u + s * .15, .99, cz, .1, .17, .08, gilt);
          continue;
        }
        v.box(u, .813, cz, .53, .045, .41, linen);
        v.box(u, .85, cz, .39, .04, .30, 0xe3c592);
        v.box(u, .91, cz, .25, .095, .21, s === 1 ? 0xe2a139 : 0xad552e);
        v.box(u - s * .19, .97, cz - .24, .15, .25, .15, bp.theme === "tavern" ? gilt : pine);
        v.box(u - s * .19, 1.10, cz - .24, .17, .06, .17, linen);
      }
      break;
    case "bed":
      if(bp.id==="in_beach_hut"){
        // 芬恩的灯塔、面包云和打水漂纪录。
        const u=cx-.46;
        v.box(u,1.17,z-.11,1.84,2.34,.15,0x774a32);
        v.box(u,1.72,z,1.62,.96,.09,linen);
        v.box(u,1.72,z+.06,1.5,.84,.04,0x77bdcc);
        v.box(u,1.41,z+.09,1.5,.22,.04,0x276680);
        v.box(u+.38,1.7,z+.12,.18,.52,.04,linen);
        for(const y of [1.69,1.98])v.box(u+.38,y,z+.15,.23,.10,.04,berry);
        v.box(u+.38,1.86,z+.15,.15,.12,.04,gilt);
        for(let i=-1;i<=1;i++)v.box(u-.29+i*.18,1.84,z+.1,.21,i?.12:.25,.04,linen);
        for(let i=0;i<14;i++)v.box(u-.72+i%7*.082,1.13-Math.floor(i/7)*.14,z,.032,.10,.085,0xffca88);
      }
      for (const side of [-1, 1]) {
        const u = cx + side * (w / 2 - .13);
        v.box(u, .86, z + .12, .18, .58, .20, walnut);
        v.box(u, 1.16, z + .12, .20, .10, .21, gilt);
        v.box(u, .61, front - .45, .065, .034, .42, linen);
      }
      for (const t of [.22, .34]) v.box(cx, .61, front - t, w - .19, .025, .055, linen);
      if (d >= 2) for (let i = -1; i <= 1; i++) v.box(cx + i * .11, .62, front - .72, .11, .026, i ? .11 : .31, linen);
      break;
    case "sofa":
      if(bp.id==="house"){
        // 朝电视的沙发背面也能看到搭在扶手上的织毯。
        const cloth=z===4?0xb85740:0xc08c45;
        v.box(x+.56,1.013,z+.81,.59,.045,.29,cloth);
        v.box(x+.56,.75,z+.955,.59,.52,.05,cloth);
        for(const y of [.57,.66])v.box(x+.56,y,z+.984,.59,.034,.018,linen);
        for(let i=0;i<6;i++)v.box(x+.325+i*.094,.46,z+.96,.05,.08,.035,linen);
        v.box(x+w-.54,.73,z+.55,.5,.46,.22,0xe6b764);
        v.box(x+w-.54,.73,z+.43,.16,.16,.03,linen);
        break;
      }
      if(bp.id==="in_forest_cabin")break;
      for (let i = 0; i < w; i++) {
        v.box(x + i + .5, .78, z + .29, .07, .07, .045, gilt);
        if (i > 0) v.box(x + i, .51, cz + .10, .028, .022, d - .40, walnut);
      }
      break;
    case "clinic_bed": {
      const teal = x < 5 ? 0x428b83 : 0x527e93;
      v.box(cx, .74, z+.2, w-.08, .93, .16, teal);
      v.box(cx, .79, z+.29, w-.26, .58, .05, linen);
      v.box(cx, .745, z+1.18, w-.14, .065, .23, linen);
      for (const dz of [1.35,2.54,2.66])
        v.box(cx,.732,z+dz,w-.17,.024,.052,teal);
      for (const side of [-1,1]) {
        const u = cx+side*(w/2-.06);
        for (const dz of [1.65,2.66]) v.box(u,.66,z+dz,.075,.54,.075,teal);
        v.box(u,.93,z+2.155,.095,.08,1.1,teal);
      }
      v.box(cx,.58,z+d-.07,w-.08,.42,.09,teal);
      v.box(cx,.62,z+d,.43,.46,.06,0xa56d43);
      v.box(cx,.62,z+d+.04,.36,.36,.03,linen);
      for(const y of [.56,.63,.7]) v.box(cx,y,z+d+.06,.23,.023,.016,teal);
      break;
    }
    case "desk":
      if (bp.id === "in_library_home") {
        for (let i=0;i<5;i++) {
          v.box(cx+.55,.87+i*.09,cz,.63,.09,.42,i%2?pine:berry);
          v.box(cx+.55,.87+i*.09,cz+.216,.43,.04,.02,gilt);
        }
        v.box(cx, .91, cz+.14,.08,.06,.41,walnut);
      }
      if (bp.id === "in_shop_flower_home") {
        v.box(cx+.54,.85,cz,.57,.05,.69,walnut);
        for(let j=0;j<4;j++){
          v.box(cx+.37+j*.11,.91,cz,.04,.04,.46,pine);
          v.box(cx+.37+j*.11,.96,cz-.15,.095,.1,.14,j%2?berry:gilt);
        }
      }
      if (bp.id === "in_town_hall_home") {
        v.box(cx+.56,.91,cz,.6,.18,.44,walnut);
        for(let i=0;i<4;i++)v.box(cx+.56,1.02,cz-.15+i*.09,.49,.23,.044,i===2?gilt:linen);
      }
      if (bp.id === "in_town_hall" || bp.id === "in_library") {
        const hall = bp.id === "in_town_hall";
        const lacquer = hall ? 0x263f5b : 0x733b34;
        const lip = z+d-.16;
        v.box(cx,.42,lip,w-.34,.62,.08,lacquer);
        for(const y of [.17,.67]) v.box(cx,y,lip+.05,w-.32,.04,.045,gilt);
        for(let i=0;i<w;i++){
          const u=x+.5+i;
          v.box(u,.42,lip+.063,.58,.36,.052,walnut);
          v.box(u,.42,lip+.10,.5,.29,.028,lacquer);
          v.box(u,.42,lip+.123,.12,.10,.03,gilt);
        }
        // 办件托盘；图书馆保留原有种子展品。
        if(hall)for(let i=0;i<2;i++){
          const y=.85+i*.14;
          v.box(cx+.69,y,cz+.17,.59,.06,.41,walnut);
          v.box(cx+.69,y+.056,cz+.17,.51,.055,.36,i?linen:0xc49b68);
          v.box(cx+.69,y+.07,cz-.03,.59,.14,.04,walnut);
        }
      }
      if (bp.theme === "clinic") {
        v.box(cx,.46,cz+.31,w-.38,.68,.1,0x39746d);
        for(let i=-5;i<=5;i++) v.box(cx+i*.31,.46,cz+.37,.265,.61,.046,i%2?0x46857a:0x428075);
        v.box(cx,.46,cz+.41,.55,.55,.06,linen);
        v.box(cx,.46,cz+.45,.36,.12,.03,pine);
        v.box(cx,.46,cz+.45,.12,.36,.03,pine);
        for(let i=0;i<3;i++) {
          v.box(cx+.86,.86+i*.077,cz,.56,.073,.42,i===1?0xaf7447:pine);
          v.box(cx+.86,.86+i*.077,cz+.21,.48,.044,.02,linen);
        }
      }
      if (w >= 2) {
        openBook(v, x + .46, .82, cz, pine);
        v.box(x + w - .25, 1.26, z + .23, .34, .07, .31, accent);
        v.box(x + w - .25, 1.32, z + .23, .11, .08, .11, gilt);
      }
      break;
    case "potted_plant":
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        v.box(cx + .25 * Math.sin(a), .81 + i * .064, cz + .25 * Math.cos(a), .20, .18, .22, i % 2 ? pine : 0x79aa47);
      }
      v.box(cx, 1.34, cz, .22, .17, .20, bp.theme === "clinic" ? linen : 0xf69773);
      break;
    case "fireplace": {
      const face = front - .18;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) v.box(cx + s * (w / 2 - .35), .14 + i * .265, front - .04,
          i % 2 ? .48 : .55, .232, .105, bp.theme === "tavern" ? 0x86402c : 0x6c6861);
        v.box(cx + s * (w / 2 - .35), 2.28, face, .11, 1.59, .14, walnut);
      }
      v.box(cx, 3.07, face, w - .42, .14, .18, walnut);
      v.box(cx, 2.28, face + .03, 1.25, 1.1, .13, walnut);
      v.box(cx, 2.28, face + .11, 1.09, .93, .06, accent);
      if (bp.id === "in_house_west_2") {
        for (let i = 0; i < 12; i++) {
          const a = Math.PI * i / 6;
          v.box(cx + .33 * Math.sin(a), 2.28 + .33 * Math.cos(a), face + .16, .17, .17, .07, i % 3 ? linen : berry);
        }
      } else if (bp.theme === "tavern") {
        v.box(cx - .08, 2.23, face + .16, .43, .53, .07, gilt);
        v.box(cx - .08, 2.53, face + .17, .51, .15, .08, linen);
        for (const s of [-1, 1]) v.box(cx + .25, 2.24 + s * .15, face + .17, .22, .07, .06, linen);
        v.box(cx + .36, 2.24, face + .17, .07, .36, .06, linen);
      } else {
        for (let i = -2; i <= 2; i++) v.box(cx + i * .15, 2.28, face + .16, .15, .76 - Math.abs(i) * .29, .055, gilt);
        v.box(cx, 2.28, face + .20, .17, .17, .04, linen);
      }
      break;
    }
  }
}

export function flowerBed(v: VoxelBuilder, f: InteriorFurniture, nursery = false) {
  const rand = seededRand(f.x * 137 + f.y * 41);
  const { x, y: z, w, h } = f;
  const colors = [0xea6080, 0xffb84c, 0xb685ee, 0xf68eae, 0xffefc7, 0x78cdef];
  const cols = Math.max(1, Math.floor(w * 2)), rows = Math.max(1, Math.floor(h * 2));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const u = x + (i + .5) * w / cols, t = z + (j + .5) * h / rows;
    if (nursery && h > 1) {
      // 从北端刚出土的幼苗到可移栽的盆苗。
      const rise = .08 + j * .032 + rand() * .14;
      const pot = j < 4 ? .07 : .21;
      v.box(u, .62 + pot / 2, t, .35, pot, .35, j < 4 ? pine : i % 2 ? 0xac5632 : 0xc87849);
      v.box(u, .62 + pot, t, .39, .06, .39, j < 4 ? 0x628478 : 0xe79964);
      v.box(u, .65 + pot, t, .31, .022, .31, 0x49382b);
      v.box(u, .66 + pot + rise / 2, t, .05, rise, .05, pine);
      for (const s of [-1, 1]) {
        v.box(u + s * .084, .63 + pot + rise + s * .039, t, .18, .083, .12, s < 0 ? 0x528844 : 0x99bf56);
      }
      if (j > 8 && i % 2) v.box(u, .74 + pot + rise, t, .13, .16, .12, x < 5 ? berry : gilt);
      if (i === (x < 5 ? 3 : 0) && j % 4 === 2) {
        v.box(u, .98, t + .18, .048, .72, .05, oak);
        v.box(u, 1.34, t + .18, .34, .19, .04, linen);
        v.box(u, 1.34, t + .21, .20, .046, .03, pine);
      }
      continue;
    }
    const height = .28 + rand() * .34 + (j % 3 === 0 ? .23 : 0);
    const col = colors[(Math.floor(j / 3) + x + z + Math.floor(i / 2)) % colors.length]!;
    const top = .62 + height;
    v.box(u, .74, t, .37, .24, .36, pine);
    v.box(u, .62 + height / 2, t, .085, height, .09, 0x548844);
    v.box(u - .12, top - .17, t, .23, .12, .18, 0x76ae4e);
    v.box(u + .12, top - .12, t, .22, .14, .20, 0x589242);
    v.box(u, top, t, .32, .17, .18, col);
    v.box(u, top, t, .17, .16, .32, col);
    v.box(u, top + .09, t, .12, .085, .12, 0xffd977);
  }
  for (let i = 0; i < w; i++) v.box(x + i + .5, .30, z + h - .05, .88, .31, .06, 0xaf784b);
}

// 贴墙陈设用室内局部坐标，主通道上不增设落地家具。
export function roomCharacter(v: VoxelBuilder, glow: VoxelBuilder, bp: InteriorBlueprint, wallH: number) {
  const W = bp.width;
  const pale = bp.theme === "clinic" || bp.theme === "greenhouse";
  const frame = pale ? 0x437565 : walnut;
  function sconce(x: number, y: number, z: number) {
    v.box(x, y + .19, z - .12, .08, .09, .34, frame);
    v.box(x, y + .14, z, .31, .09, .28, gilt);
    glow.box(x, y, z, .22, .25, .22, 0xffcd77);
    v.box(x, y - .16, z, .26, .07, .25, frame);
  }
  function vine(x: number, y: number, z: number, length: number) {
    for (let i = 0; i < length; i++) {
      v.box(x + (i % 2 ? .058 : -.058), y - i * .17, z, .25, .22, .18, i % 2 ? 0x609849 : pine);
      if (i % 3 === 1) v.box(x + .08, y - i * .17, z + .09, .14, .15, .14, 0xf38d99);
    }
  }
  if (bp.id === "in_shop_flower_greenhouse") {
    // 两侧育苗槽的黄铜喷淋管，支柱落在花槽角上。
    for (const x of [2.1, 11.9]) {
      for (const t of [2.1, 7.9]) v.box(x, 1.36, t, .072, 1.6, .072, pine);
      v.box(x, 2.16, 5, .09, .09, 5.9, copper);
      for (const t of [3, 5, 7]) {
        const dir = x < 7 ? 1 : -1;
        v.box(x + dir * .45, 2.16, t, .92, .072, .072, copper);
        v.box(x + dir * .9, 2.09, t, .09, .18, .09, walnut);
        v.box(x + dir * .9, 1.98, t, .22, .07, .22, gilt);
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = .15 + i * 2.33;
      v.box(x + 1, 2.19, -.06, 2.26, .065, .09, 0xa7cdb6);
      vine(x, 3.25, .04, 4 + i % 3);
      vine(x + .27, 3.26, .06, 2 + i % 2);
    }
    return;
  }
  if (bp.id === "in_coast_light") return;
  v.box(W / 2, wallH - .13, -.005, W, .11, .13, frame);
  for (let i = 0; i <= W - 1; i++) {
    if (bp.innerDoors?.some(d => d.y === 0 && d.x === i)) continue;
    v.box(i + .5, .48, .018, .065, .78, .06, frame);
  }
  for (const d of bp.innerDoors ?? []) {
    if (d.y !== 0) continue;
    const x = d.x + .5;
    for (const s of [-1, 1]) {
      v.box(x + s * .53, .19, .04, .21, .38, .26, frame);
      v.box(x + s * .53, 2.23, .09, .24, .11, .25, gilt);
    }
    glow.box(x, 2.46, .17, .71, .12, .04, 0xffdc8b);
    v.box(x, 2.86, .15, .35, .35, .10, gilt);
    v.box(x, 2.86, .21, .19, .19, .06, frame);
  }
  if (bp.id === "in_house_west_2") {
    // 贝儿床头的星星吊饰。
    for (let i=0;i<3;i++) {
      const u=15.62+i*.47, h=i===1?.88:.58;
      v.box(u,3.12-h/2,.4,.03,h,.03,linen);
      v.box(u,3.12-h,.4,.32,.12,.13,gilt);
      v.box(u,3.12-h,.4,.12,.32,.13,gilt);
    }
    v.box(16.09,3.12,.22,1.48,.09,.52,oak);
  }
  if (bp.id === "in_library_home") {
    for (const u of [.3,5.47,9.5,13.69]) {
      for (let i=0;i<5;i++) {
        const s=u<7?1:-1;
        v.box(u+s*i*.29,2.37+i*.2,.18,.34,.23,.35,walnut);
      }
    }
  }
  if (bp.theme === "home" || bp.id === "in_forest_cabin") {
    const bed = bp.furniture.find(f => f.type === "bed" && f.y === 1 && f.w >= 2);
    if (bed) {
      const x = bed.x + bed.w / 2;
      if (bp.id === "in_house_east_2") {
        for (let i=-3;i<=3;i++) {
          v.box(x+i*.28,2.16,.16,.24,1.03,.13,i%2?0x41838a:0xaf552e);
          v.box(x+i*.28,2.16,.24,.16,.16,.04,linen);
        }
        for(const y of [1.61,2.71]) v.box(x,y,.16,2.14,.09,.19,walnut);
        return;
      }
      if (bp.id === "in_house_west_1") {
        for (const a of [x-1,x+1]) v.box(a,1.57,.19,.14,3.14,.21,walnut);
        v.box(x,2.94,.2,2.31,.17,.25,oak);
        for(let i=-4;i<=4;i++) {
          v.box(x+i*.18,2.23,.21,.18,1.29-.11*Math.abs(i),.07,pine);
          v.box(x+i*.18,2.51-.14*Math.abs(i),.26,.16,.16,.06,gilt);
          v.box(x+i*.18,2.34-.14*Math.abs(i),.26,.08,.18,.06,linen);
        }
        return;
      }
      const garden = bp.id === "in_shop_flower_home" || bp.id === "in_house_east_1";
      if (garden) {
        v.box(x, 1.95, .15, 1.88, .10, .35, oak);
        for (const s of [-1, 0, 1]) bouquet(v, x + s * .61, 2, .17, s ? 0xe87899 : 0x957acc, .75);
        vine(x - .78, 1.88, .22, 3);
      } else {
        const dusk = bp.id === "in_shop_tavern_home" || bp.id === "in_house_west_2";
        v.box(x, 2.06, .05, 1.78, 1.16, .14, walnut);
        v.box(x, 2.06, .14, 1.59, .97, .06, dusk ? 0xe38f6e : 0x87bec5);
        v.box(x + .38, 2.25, .19, .26, .26, .06, linen);
        for (let i = -3; i <= 3; i++) {
          const h = .18 + .14 * (3 - Math.abs(i + 1));
          v.box(x + i * .22, 1.64 + h / 2, .20, .22, h, .06, dusk ? ink : pine);
        }
        v.box(x, 1.68, .23, 1.56, .20, .07, dusk ? 0x5e819f : 0x539aae);
      }
    }
  }
  switch (bp.id) {
    case "in_forest_cabin": {
      v.box(13,.53,.47,4,1.06,1.14,walnut);
      v.box(12,1,.46,1.95,2,1.13,walnut);
      v.box(6.49,.72,.48,3,1.44,1.11,0x695849);
      v.box(2.49,.46,.49,3,.92,1.09,oak);
      v.box(13.36,.52,6.85,3.28,1.04,.4,walnut);
      v.box(2.5,2.54,.32,4.95,.19,.69,walnut);
      for(let i=0;i<4;i++){
        const u=1.2+i*.46;
        v.box(u,2.23,.57,.032,.45,.032,linen);
        v.box(u,1.94,.57,.18,.29,.16,i%2?pine:0x768a48);
        v.box(u,1.75,.57,.15,.14,.13,i%2?0x976297:gilt);
      }
      // 入户草编垫；南侧边界格留给巡林装备。
      for(let i=0;i<10;i++)v.box(7.5,.028,9.4+i*.105,2.24,.044,.099,i%4===0?pine:0xc69b62);
      for(const x of [4.6,6.05])v.box(x,.32,10.53,.12,.64,.61,walnut);
      v.box(5.32,.64,10.53,1.68,.13,.7,oak);
      for(const x of [5.06,5.36]){
        v.box(x,.22,10.52,.23,.43,.28,0x52372a);
        v.box(x,.11,10.31,.23,.21,.25,walnut);
        v.box(x,.44,10.52,.245,.06,.295,gilt);
      }
      for(let i=0;i<3;i++)v.box(5.77,.76+.11*i,10.56,.51,.11,.5,[pine,linen,0x766092][i]!);
      v.box(9.56,.11,10.52,.72,.2,.61,walnut);
      v.box(9.56,1.05,10.52,.11,2,.11,oak);
      v.box(9.56,1.71,10.52,.9,.1,.11,oak);
      v.box(9.33,1.45,10.52,.26,.51,.24,pine);
      v.box(9.33,.96,10.52,.49,.65,.29,0x375439);
      v.box(9.86,1.47,10.52,.25,.48,.2,0x8364a1);
      v.box(9.56,2.04,10.52,.65,.07,.52,0xe5af63);
      v.box(9.56,2.16,10.52,.39,.19,.35,0xbd8745);
      break;
    }
    case "in_beach_hut":
      // 房间北侧的边界格不可走。把它收进浴室管线墙，保留设备正面的交互格。
      v.box(13.34,1.19,.48,3.32,2.38,1.08,0x62452f);
      for(let i=0;i<12;i++){
        v.box(11.82+i*.276,1.16,1.035,.269,2.32,.04,
          [0x628177,0x709085,0x668578][i%3]!);
      }
      v.box(13.34,2.38,.54,3.32,.105,1.22,walnut);
      v.box(13.49,.55,1.067,.68,1.07,.04,0x587369);
      v.box(12.47,.84,1.067,.8,1.69,.04,oak);
      // 床、衣柜背后接实剖切隔墙，避免压缩床垫或改变睡姿锚点。
      v.box(12.5,1.02,4.86,.96,2.04,.42,walnut);
      v.box(14.04,1.16,4.74,1.84,2.32,.18,walnut);
      v.box(14.04,.52,4.975,1.84,1.04,.14,0x704528);
      // 炉灶与备餐台后沿延伸至北墙。
      v.box(5.5,.35,.54,2.95,.7,1.08,walnut);
      v.box(5.5,.735,.54,2.98,.07,1.09,oak);
      for (let i = 0; i < 7; i++) {
        const x = 1.45 + i * .32;
        v.box(x, 2.1, .13, .035, 1, .045, linen);
        v.box(x, 2.55, .17, .15, .17, .14, i % 2 ? linen : berry);
      }
      for (let i = 0; i < 4; i++) v.box(2.41, 1.69 + i * .23, .15, 2.08, .035, .04, linen);
      sconce(4, 2.28, .21);
      break;
    case "house":
      // 釉陶罐和带刻度的小抽屉沿墙排列，避开升级后铜烟罩。
      for(let i=0;i<3;i++){
        const u=3.24+.55*i;
        v.box(u,1.89,.312,.15,.092,.028,linen);
        v.box(u,2.07,.17,.27,.055,.24,walnut);
        v.box(u,1.45,.16,.52,.28,.29,i===1?0x3c7662:pine);
        v.box(u,1.46,.324,.14,.055,.04,gilt);
      }
      for(let i=0;i<4;i++){
        const u=2.82+i*.49;
        v.box(u,2.57,.13,.45,.52,.20,[0x844633,0x975035,0x86412d,0x985134][i]!);
        v.box(u,2.58,.246,.35,.39,.045,walnut);
        v.box(u,2.58,.28,.25,.27,.04,0x567c68);
        v.box(u,2.4,.31,.07,.06,.05,gilt);
      }
      // 厨房墙砖、挂锅与窗边香草。
      for (let i = 0; i < 10; i++) {
        v.box(1.02 + i * .45, 1.14, .025, .43, .33, .10, i % 2 ? 0x7ca7a0 : 0xeadcc0);
      }
      v.box(1.57, 2.58, .15, 1.96, .13, .33, walnut);
      for (let i = 0; i < 3; i++) {
        const x = 1 + i * .69;
        v.box(x, 2.27, .22, .075, .50, .08, gilt);
        v.box(x, 1.96, .22, .45, .38, .17, i === 1 ? ink : copper);
        v.box(x, 1.96, .31, .31, .26, .07, i === 1 ? 0x536878 : 0xe29a55);
      }
      sconce(5.39, 2.32, .2);
      if(W===26){
        for(const u of [19.99,23.01]){
          v.box(u,2.41,.12,2.2,.12,.32,walnut);
          for(const s of [-1,1]){
            v.box(u+s*.9,2.18,.11,.1,.37,.22,oak);
            v.box(u+s*.68,2.59,.15,.22,.24,.22,0xb45839);
            v.box(u+s*.68,2.81,.15,.31,.24,.26,pine);
          }
          for(let j=-2;j<=2;j++)
            v.box(u+j*.16,2.63,.14,.135,.36-Math.abs(j)*.045,.26,[ink,berry,gilt,pine,oak][j+2]!);
        }
        break;
      }
      sconce(10.35, 2.32, .2);
      // 床头海湾风景。
      v.box(12.61, 2.36, .15, .24, .23, .05, 0xffdc7e);
      for (let i = 0; i < 5; i++) v.box(11.72 + i * .17, 2.11, .17, .18, .50 - .08 * i, .06, pine);
      v.box(12.28, 1.91, .19, 1.5, .19, .04, 0x5599aa);
      break;
    case "in_shop_tavern":
      v.box(7.95, 2.24, .26, 4.28, .12, .58, walnut);
      for (let i = 0; i < 6; i++) {
        const x = 6.20 + i * .70;
        v.box(x, 2.69, .20, .50, .77, .31, i % 2 ? 0x91442c : oak);
        for (const y of [2.46, 2.90]) v.box(x, y, .23, .55, .08, .35, ink);
        v.box(x, 2.62, .41, .13, .14, .13, gilt);
        v.box(x, 2.56, .49, .068, .084, .12, copper);
        v.box(x, 2.50, .54, .063, .085, .065, gilt);
        for (const s of [-1, 1]) v.box(x + s * .17, 2.68, .36, .025, .34, .027, 0x673524);
      }
      for (const x of [5.42, 8.08, 10.72]) {
        v.box(x, 3.76, 1.71, .105, .14, 3.56, walnut);
        v.box(x, 3.29, 3.42, .06, .98, .06, ink);
        v.box(x, 2.91, 3.42, .32, .16, .31, pine);
        v.box(x, 2.78, 3.42, .62, .15, .55, copper);
        glow.box(x, 2.64, 3.42, .41, .16, .36, 0xffc563);
      }
      v.box(18.95, 2.45, .17, 2.68, 1.14, .19, walnut);
      v.box(18.95, 2.45, .29, 2.50, .98, .08, 0x29493f);
      for (let i = 0; i < 4; i++) {
        v.box(18.38, 2.14 + .20 * i, .34, 1.06 + (i % 2) * .19, .05, .055, linen);
        v.box(19.81, 2.14 + .20 * i, .34, .33, .065, .055, gilt);
      }
      break;
    case "in_shop_flower":
      // 柜台下方的卷纸格和垂落的丝带。
      for (let i = 0; i < 4; i++) {
        const u = 5.5 + i;
        v.box(u, .43, 5.02, .64, .34, .055, walnut);
        for (let j = 0; j < 3; j++) {
          const a = u + (j - 1) * .19;
          v.box(a, .44, 5.074, .176, .21, .092, [0xe2bc86, linen, 0xcfa36e][(i+j)%3]!);
          v.box(a, .44, 5.125, .082, .096, .016, oak);
        }
      }
      for (const u of [5.17, 8.83]) {
        v.box(u, 1.24, 4.57, .06, .55, .06, walnut);
        for (let i = 0; i < 3; i++) {
          v.box(u, 1.03 + i * .15, 4.57, .24, .12, .24, [berry, pine, gilt][i]!);
          v.box(u, 1.10 + i * .15, 4.57, .26, .03, .26, linen);
        }
      }
      for (const x of [.74, 5.90, 9.53, 12.89]) {
        v.box(x, 2.54, .12, 1.17, .12, .41, pine);
        bouquet(v, x, 2.60, .18, 0xf97aa7, .77);
        vine(x - .32, 2.46, .20, 5);
        vine(x + .27, 2.45, .19, 3);
      }
      for (const x of [1.77, 5.17, 8.40, 12.35]) sconce(x, 2.08, .23);
      for (let i = 0; i < 7; i++) {
        const u = 3.33 + .24 * (i - 3);
        v.box(u, 3, .11, .25, .24, .24, i % 2 ? pine : 0x71983b);
        v.box(u, 3, .24, .16, .15, .13, i % 2 ? 0xf78ca3 : linen);
      }
      break;
    case "in_library":
      // 二层连廊黄铜托架、壁灯和藏书分区标识。
      v.box(W / 2, 2.75, 1.62, W - .3, .08, .07, gilt);
      for (const x of [2.1, 5.7, 9.3, 12.9]) {
        v.box(x, 2.51, 1.41, .23, .33, .35, walnut);
        v.box(x, 2.52, 1.62, .34, .16, .09, gilt);
        sconce(x, 3.30, 1.73);
      }
      for (const f of bp.furniture) {
        if (f.type !== "bookshelf") continue;
        const n = Math.max(1, Math.round(f.w / 1.8));
        for (let i = 0; i < n; i++) {
          const u = f.x + (i + .5) * f.w / n;
          v.box(u, 2.01, f.y + f.h - .04, .43, .14, .095, gilt);
          v.box(u, 2.01, f.y + f.h + .01, .28, .065, .02, walnut);
        }
        if (f.h > 1) {
          for (let i = 0; i < 4; i++) v.box(f.x + .32 + .45 * i, 2.062, f.y + f.h / 2, .415, .04, f.h - .16, i % 2 ? oak : 0x86532c);
          bouquet(v, f.x + f.w / 2, 2.08, f.y + .57, 0xf0bb65, .78);
        }
      }
      break;
    case "in_town_hall":
      for (const s of [-1, 1]) {
        const u = 8 + s * 2;
        v.box(u, 2.65, .14, 1.04, 2.27, .16, 0x304f75);
        v.box(u, 3.81, .18, 1.25, .11, .22, gilt);
        for (let i = -2; i <= 2; i++) v.box(u + .20 * i, 1.6 + Math.abs(i) * .14, .23, .20, .37, .06, gilt);
      }
      for (let i = -3; i <= 3; i++) v.box(8 + i * .18, 2.93, .18, .18, 1.03 - Math.abs(i) * .30, .10, 0x304f75);
      break;
    case "in_shop_general":
      // Brass hanging rail and the same three wheat heads as the shop gable.
      v.box(5.26, 3.12, .21, 7.06, .075, .09, gilt);
      for (let i = 0; i < 5; i++) {
        const x = 2.56 + i * 1.35;
        v.box(x, 2.65, .16, 1.22, .76, .16, i % 2 ? pine : berry);
        for (const s of [-1, 1]) v.box(x + s * .43, 3.06, .24, .105, .22, .08, i % 2 ? pine : berry);
        v.box(x, 2.32, .26, 1.22, .046, .04, gilt);
        for (let j = -1; j <= 1; j++) {
          const u = x + j * .24;
          v.box(u, 2.62, .27, .042, .40, .05, gilt);
          for (let k = 0; k < 4; k++) {
            v.box(u + (k % 2 ? .048 : -.048), 2.6 + k * .078 - Math.abs(j) * .07, .29, .09, .084, .05, k % 2 ? gilt : linen);
          }
        }
      }
      break;
    case "in_shop_clinic":
      for (const x of [2, 14]) {
        v.box(x, 2.03, .08, 1.17, 1.38, .13, 0x478c80);
        v.box(x, 2.03, .17, 1.02, 1.22, .09, linen);
        v.box(x, 2, .24, .06, .87, .05, pine);
        for (let i = 0; i < 3; i++) v.box(x + (i % 2 ? .13 : -.13), 1.85 + i * .2, .26, .23, .15, .07, 0x70a577);
      }
      break;
  }
}

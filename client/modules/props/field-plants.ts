import type { VoxelBuilder } from "../../engine/voxel-builder.ts";

type Habit = "root" | "vine" | "berry" | "grain" | "ear" | "flower" | "head" | "gourd" | "herb";

// Shapes and accent colours are visual traits only; the simulation owns maturity.
export const fieldPlants: Record<string, [Habit, number]> = {
  parsnip: ["root", 0xffedbb], carrot: ["root", 0xff8028], garlic: ["root", 0xf5e2ed],
  potato: ["root", 0xe3b272], green_bean: ["vine", 0xb6e851], cauliflower: ["head", 0xfff1c7],
  strawberry: ["berry", 0xf53246], tulip: ["flower", 0xff527b], hyacinth: ["flower", 0x9863ec],
  pea_shoot: ["herb", 0xb9ed61], water_spinach: ["herb", 0x47ac53], lettuce: ["head", 0xc4ed68],
  rice: ["grain", 0xf3d37b], kale: ["herb", 0x427b55], coffee_bean: ["berry", 0xc93e34],
  tomato: ["berry", 0xf14526], blueberry: ["berry", 0x5169cf], hot_pepper: ["berry", 0xf43823],
  melon: ["gourd", 0xbadb73], corn: ["ear", 0xffda42], wheat: ["grain", 0xffbd39],
  sunflower: ["flower", 0xffbd1c], summer_squash: ["gourd", 0xffd846], radish: ["root", 0xee4979],
  red_cabbage: ["head", 0x985192], cucumber: ["vine", 0x98ce40], basil: ["herb", 0x8ecb51],
  eggplant: ["berry", 0x733cac], pumpkin: ["gourd", 0xff891c], cranberry: ["berry", 0xda2447],
  grape: ["vine", 0x9756c6], broccoli: ["head", 0x408953], yam: ["root", 0xb76c60],
  artichoke: ["head", 0x8cb558], bok_choy: ["herb", 0xb7db57], snow_pea: ["vine", 0x91e4a5],
  winter_turnip: ["root", 0xdac8ee], winter_cabbage: ["head", 0xbbdfc5], snowdrop: ["flower", 0xf8ffff],
};

/** Attach one plant to the shared field mesh. Returns the height of its harvest glint. */
export function plant(vb: VoxelBuilder, id: string, x: number, z: number, stage: number) {
  const key = ({ "24": "parsnip", "248": "garlic", "271": "rice" } as Record<string, string>)[id] ?? id;
  const [habit, color] = Object.hasOwn(fieldPlants, key) ? fieldPlants[key] : ["berry", 0x4cc9f0];
  const mature = stage === 4, leaf = 0x599f37, dark = 0x357437, sun = 0x8fcd47;
  const sway = (Math.sin(x * 77 + z * 103)) * .05;
  function box(u: number, y: number, v: number, w: number, h: number, d: number, c: number, shade = 1) {
    vb.box(x + u, .17 + y, z + v, w, h, d, c, { shade });
  }
  if (stage === 0) {
    for (const s of [-1, 1]) box(.13 * s, .035, s * .07, .13, .07, .11, 0xe8c584);
    return 0;
  }
  if (stage === 1) {
    box(0, .10, 0, .06, .20, .06, dark);
    box(-.075, .20, 0, .16, .08, .11, leaf);
    box(.07, .24, .03, .14, .09, .10, sun);
    return 0;
  }
  const scale = [0, 0, .54, .79, 1][stage]!;
  const fruit = mature ? color : 0xa7cf59;
  if (key === "pea_shoot" || key === "water_spinach") {
    const tall = key === "water_spinach";
    for (let i=-2;i<=2;i++) {
      const u = i*.106, v = i%2*.13, h = scale*((tall?.65:.42)-Math.abs(i)*.065+sway);
      box(u,h/2,v,.048,h,.048,tall?0x86c66a:0xaad65a);
      for (const side of [-1,1]) {
        const y = h-(side+1)*.046;
        box(u+side*.074,y,v,.155,.069,tall?.22:.115,side===1?color:leaf);
        if(tall) box(u+side*.122,y-.043,v+.12,.085,.066,.135,dark);
      }
      if (!tall && mature && i===0) {
        box(u,h+.07,v,.03,.14,.03,sun);
        box(u+.04,h+.13,v,.1,.03,.03,color);
        box(u+.08,h+.105,v,.03,.05,.03,color);
      }
    }
    return mature ? (tall ? 1.08 : .96) + sway : 0;
  }
  if (habit === "grain") {
    for (let i = -1; i <= 1; i++)for (const s of [-1, 1]) {
      const h = (.74 + .11 * Math.cos(5 * i + s + x) + sway) * scale;
      box(i * .21, h / 2, s * .13, .067, h, .07, mature ? 0xc59436 : leaf);
      box(i * .21 + s * .055, h * .5, s * .13, .14, .10, .07, mature ? 0xe8bc54 : sun);
      if (stage >= 3) {
        box(i * .21, h, s * .13, .14, .26, .14, fruit);
        box(i * .21 + (key === "rice" ? .10 : 0), h + .14, s * .13, .095, .14, .09, fruit, 1.26);
      }
    }
    return 1.42;
  }
  if (habit === "vine" || habit === "ear" || habit === "flower") {
    const vine = habit === "vine", corn = habit === "ear", flower = key === "sunflower";
    const h = (vine || corn || flower ? 1.25 : .83) * scale + sway;
    box(0, h / 2, 0, .09, h, .09, dark);
    if (vine) {
      box(0, .68, -.12, .09, 1.36, .09, 0x986440);
      box(0, 1.13, -.12, .72, .085, .08, 0xbf8a55);
    }
    for (const s of [-1, 1]) {
      box(s * .13, h * (.45 + s * .12), 0, .26, .14, .21, leaf);
      box(s * .23, h * (.52 + s * .12), 0, .12, .16, .18, sun);
      if (corn && stage >= 3) box(s * .11, h * (.68 + s * .09), .09, .155, .33, .16, fruit);
      if (vine && stage >= 3) {
        box(s * .12, h * .88, .01, .30, .21, .31, leaf);
        box(s * .18, h * .73, .14, .14, .34, .13, fruit);
        if (key === "grape") box(s * .18, h * .82, .16, .24, .18, .18, fruit, 1.18);
      }
    }
    if (stage >= 3 && habit === "flower") {
      if (flower) {
        for (let i = 0; i < 8; i++)box(.215 * Math.cos(i * Math.PI / 4), h + .215 * Math.sin(i * Math.PI / 4), .03, .17, .17, .16, fruit);
        box(0, h, .08, .32, .33, .19, 0x824523);
        box(0, h, .19, .18, .20, .045, 0x553321);
      } else if (key === "hyacinth") {
        for (let i = 0; i < 4; i++)box((i % 2 - .5) * .09, h + i * .113, 0, .27 - i * .03, .15, .25, fruit, .8 + i * .18);
      } else {
        box(0, h, .04, .29, .22, .29, fruit);
        for (const s of [-1, 1]) box(.13 * s, h + .1, .03, .10, .17, .22, fruit, 1.22);
        box(0, h + .09, .17, .17, .16, .09, fruit, .86);
      }
    }
    return h + .65;
  }
  for (const s of [-1, 1]) {
    box(s * .18 * scale, .18 * scale, 0, .36 * scale, .21 * scale, .42 * scale, dark);
    box(s * .23 * scale, .30 * scale, s * .09, .27 * scale, .14 * scale, .26 * scale, leaf);
  }
  if (habit === "gourd") {
    const size = (key === "summer_squash" ? .45 : .59) * scale;
    box(0, size * .54, 0, size, size * .94, size, fruit);
    for (const s of [-1, 1]) box(.33 * size * s, size * .54, 0, size * .27, size * .76, size * 1.13, fruit, .82);
    box(0, size + .06, 0, .11, .18, .12, 0x597b2f);
    return 1.10;
  }
  if (habit === "root") {
    box(0, .18 * scale, .16, .31 * scale, .4 * scale, .28 * scale, fruit);
    box(0, .37 * scale, .16, .23 * scale, .09, .23 * scale, fruit, 1.22);
    for (let i = -1; i <= 1; i++)box(i * .105 * scale, .47 * scale, .10, .11, .31 * scale, .13, i ? leaf : sun);
    return 1.00;
  }
  if (habit === "head" || habit === "herb") {
    const h = habit === "herb" ? .55 : .41;
    box(0, .36 * scale, 0, .38 * scale, h * scale, .4 * scale, fruit);
    for (let i = 0; i < 4; i++)box(.19 * scale * Math.cos(i * 1.57), .35 * scale, .19 * scale * Math.sin(i * 1.57),
      .26 * scale, h * scale * .82, .26 * scale, fruit, .68 + .13 * i);
    box(0, (.34 + h * .5) * scale, 0, .25 * scale, .10, .25 * scale, fruit, 1.25);
    return 1.08;
  }
  const h = (["strawberry", "cranberry"].includes(key) ? .43 : .73) * scale + sway;
  box(0, h * .5, 0, .32 * scale, h, .34 * scale, dark);
  box(0, h, -.04, .44 * scale, .21, .41 * scale, sun);
  if (stage >= 3) for (let i = -1; i <= 1; i++) {
    const length = key === "hot_pepper" || key === "eggplant" ? .31 : .18;
    const y = h * (i === 0 ? 1.05 : .74);
    box(.2 * i, y, .19, .17, length, .18, mature ? color : 0xfff4bb);
    box(.2 * i, y + length * .5, .19, .12, .055, .12, leaf);
  }
  return h + .53;
}

// ============================================================
// 调色板与季节主题 —— 集中管理星露谷田园风四季配色
// 方便开源社区二创与换皮
// ============================================================

export type Season = "spring" | "summer" | "autumn" | "winter";

export interface SeasonPalette {
  grass: number[];
  grassAccent: number[];
  foliageLight: number[];
  foliageDark: number[];
  pineLight: number[];
  pineDark: number[];
  flower: number[];
  dirt: number[];
  cliffGrass: number[];
  waterSurface: number;
  waterDeep: number;
}

export const SEASON_PALETTES: Record<Season, SeasonPalette> = {
  spring: {
    grass: [0x7dbb58, 0x74b250, 0x85c35e, 0x6ea94b],
    grassAccent: [0x92ce68, 0x649f44],
    foliageLight: [0x6ab547, 0x7cc453, 0x5ca63e, 0x8ad05e],
    foliageDark: [0x468434, 0x3d762e, 0x4f903a],
    pineLight: [0x3d7d47, 0x468a4f, 0x357140],
    pineDark: [0x2a5b35, 0x244f2f, 0x31663b],
    flower: [0xf7d554, 0xf28c9f, 0xfff3d1, 0x8ecae6, 0xe9a3f0],
    dirt: [0xd9b67c, 0xcfa96d, 0xdec089],
    cliffGrass: [0x6ead4d, 0x7ab956],
    waterSurface: 0x56b4d3,
    waterDeep: 0x3282a3,
  },
  summer: {
    grass: [0x6cb448, 0x64aa42, 0x76bc4f, 0x5da03d],
    grassAccent: [0x82c757, 0x549536],
    foliageLight: [0x51a33a, 0x61b244, 0x479434],
    foliageDark: [0x347329, 0x2c6423, 0x3b7f2f],
    pineLight: [0x31703d, 0x3a7d46],
    pineDark: [0x22512c, 0x1d4726],
    flower: [0xffbe3b, 0xff6b6b, 0xfff1a8, 0x64dfdf],
    dirt: [0xd5ae70, 0xc9a062, 0xdcb87e],
    cliffGrass: [0x5fa440, 0x6cb04a],
    waterSurface: 0x42aacf,
    waterDeep: 0x27779c,
  },
  autumn: {
    grass: [0xc59b4a, 0xba8f40, 0xcfa655, 0xb2873a],
    grassAccent: [0xd9b15f, 0xa87d35],
    foliageLight: [0xd96b38, 0xe8943a, 0xc84b31, 0xeeb749],
    foliageDark: [0xa64626, 0x8f3920, 0xb85e2a],
    pineLight: [0x3f6f46, 0x497b4f],
    pineDark: [0x2c5234, 0x25462b],
    flower: [0xe67e22, 0xf1c40f, 0xd35400, 0xf5cba7],
    dirt: [0xc49a62, 0xb88d55, 0xcca46e],
    cliffGrass: [0xb98e3e, 0xc79d4b],
    waterSurface: 0x4f98b0,
    waterDeep: 0x2f6c82,
  },
  winter: {
    grass: [0xdfe8ee, 0xd5e0e8, 0xe8f0f5, 0xcbd8e2],
    grassAccent: [0xf2f7fa, 0xc0cfd9],
    foliageLight: [0xcfdde6, 0xdfeaf0, 0xbcccd6],
    foliageDark: [0x8ea4b5, 0x7c93a6],
    pineLight: [0x4c786e, 0x5c897e, 0xd8e6ed],
    pineDark: [0x32564e, 0x294842],
    flower: [0xd6e8f2, 0xa8c8dc, 0xffffff],
    dirt: [0xb9a896, 0xad9b88, 0xc4b5a3],
    cliffGrass: [0xdce6ed, 0xe8f0f5],
    waterSurface: 0x7db7cc,
    waterDeep: 0x5289a1,
  },
};

export function getSeasonPalette(season: string): SeasonPalette {
  if (season in SEASON_PALETTES) {
    return SEASON_PALETTES[season as Season];
  }
  return SEASON_PALETTES.spring;
}

/** 通用静态材质色彩 */
export const COMMON_COLORS = {
  // 耕地与湿土
  soilDry: [0x9c6b42, 0x91613a, 0xa67449],
  soilDryRidge: [0xad7a4e, 0x875833],
  soilWet: [0x593a23, 0x4f331e, 0x624128],
  soilWetRidge: [0x6b472c, 0x462c1a],

  // 农舍（经典星露谷暖木 + 砖红瓦顶）
  roofMain: [0xc85a3d, 0xbd5135, 0xd26446],
  roofTrim: 0x8c3a26,
  wallCream: [0xf2e4c9, 0xebdbb9, 0xf7ebd4],
  timberDark: 0x6e472b,
  timberMid: 0x8c5c38,
  timberLight: 0xb57f4e,
  stoneBase: [0x8b8e94, 0x7c8087, 0x989ba1],
  chimneyBrick: [0xa65341, 0x964838, 0xb35e4b],
  windowDay: 0x78a8bd,
  windowNight: 0xffd275,

  // 岩壁与石头
  cliffRock: [0x7b756c, 0x6e685f, 0x878177, 0x635d55],
  cobble: [0xb2aba0, 0xa29b90, 0xc0b9ae],

  // 木材与杂物
  woodFence: [0xa87446, 0x99673c, 0xb58050],
  woodDark: [0x6e482b, 0x5e3c23],
  iron: 0x454a52,
  straw: [0xe6c35c, 0xdab44b],
};

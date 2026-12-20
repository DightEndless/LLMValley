import { defaultAppearance, type Appearance, type EyeStyleId, type HairStyleId, type MouthStyleId } from "../client/modules/character/skeleton.ts";
import type {TitleOutfit} from "../client/modules/ui/title-appearance.ts";
interface ModelOutfitSpec {
  gender: Appearance["gender"];
  proportion: Appearance["proportion"];
  skin: string;
  faceShape: Appearance["faceShape"];
  eyeStyle: EyeStyleId;
  eyeColor: string;
  eyeColorRight?: string;
  mouthStyle: MouthStyleId;
  blush: boolean;
  outfit: Partial<Appearance["outfit"]>;
}

const MODEL_OUTFIT_SPECS: Record<TitleOutfit, ModelOutfitSpec> = {
  basic_tee: {
    gender: "female", proportion: "ratio3", skin: "#ffe4cc", faceShape: "chibi", eyeStyle: "round", eyeColor: "#4a382c", mouthStyle: "smile", blush: true,
    outfit: {
      hairStyle: "bob", hairColor: "#4a382c", headwear: [], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "none",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "tshirt", topColor: "#f4f5f7", bottom: "shorts", bottomColor: "#4f72a0", shoes: "sneakers",
    },
  },
  whale_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "chibi", eyeStyle: "aqua", eyeColor: "#2452e0", mouthStyle: "smile", blush: true,
    outfit: {
      hairStyle: "long", hairColor: "#2c55d8", headwear: ["whale_fins", "maid_cap"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "whale_tail", wristAcc: "none", handAcc: "rice_bowl",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "maid_dress", topColor: "#2c55d8", bottom: "none", bottomColor: "#2c55d8", shoes: "mary_janes",
    },
  },
  whale_m: {
    gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "oval", eyeStyle: "aqua_m", eyeColor: "#2452e0", mouthStyle: "smile", blush: false,
    outfit: {
      hairStyle: "whale_short", hairColor: "#2c55d8", headwear: ["whale_fins"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "whale_tail", wristAcc: "none", handAcc: "rice_bowl",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "butler_vest", topColor: "#324f9c", bottom: "butler_pants", bottomColor: "#324f9c", shoes: "dress_shoes",
    },
  },
  noble_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#a85228", mouthStyle: "small", blush: true,
    outfit: {
      hairStyle: "noble_long", hairColor: "#dc642a", headwear: ["noble_bow"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "book",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "noble_gown", topColor: "#dc642a", bottom: "none", bottomColor: "#dc642a", shoes: "laced_heels",
    },
  },
  noble_m: {
    gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "pointed", eyeStyle: "sharp", eyeColor: "#9e4d20", mouthStyle: "smile", blush: false,
    outfit: {
      hairStyle: "art_long", hairColor: "#d9622b", headwear: [], faceAcc: [], neckAcc: ["choker"], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "wine_glass",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "noble_suit", topColor: "#d9622b", bottom: "white_pants", bottomColor: "#f3f5f8", shoes: "dress_shoes",
    },
  },
  starcat_f: {
    gender: "female", proportion: "ratio3", skin: "#fde3cf", faceShape: "chibi", eyeStyle: "starry", eyeColor: "#f5b82e", eyeColorRight: "#e84c90", mouthStyle: "cat", blush: true,
    outfit: {
      hairStyle: "long", hairColor: "#7e6bf5", headwear: ["cat_ears", "star_clip", "top_hat"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "cat_tail", wristAcc: "none", handAcc: "magic_cards",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "star_cat_dress", topColor: "#7e6bf5", bottom: "none", bottomColor: "#7e6bf5", shoes: "legwarmers",
    },
  },
  starcat_m: {
    gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "chibi", eyeStyle: "starry", eyeColor: "#28b86b", eyeColorRight: "#ff9e2c", mouthStyle: "cat", blush: true,
    outfit: {
      hairStyle: "spiky", hairColor: "#f4c444", headwear: ["cat_ears", "star_clip", "top_hat"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "cat_tail", wristAcc: "none", handAcc: "magic_cards",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "star_magician_coat", topColor: "#f4c444", bottom: "star_shorts", bottomColor: "#323548", shoes: "star_boots",
    },
  },
  dragon_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#8d7ae0", mouthStyle: "small", blush: false,
    outfit: {
      hairStyle: "dragon_long", hairColor: "#f0f3fa", headwear: ["dragon_horns"], faceAcc: [], neckAcc: [], backAcc: ["dragon_wings"], waistAcc: [],
      tailAcc: "dragon_tail", wristAcc: "none", handAcc: "longsword",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "dragon_armor_f", topColor: "#d5ddf0", bottom: "none", bottomColor: "#d5ddf0", shoes: "knight_boots",
    },
  },
  dragon_m: {
    gender: "male", proportion: "ratio3", skin: "#fff0e5", faceShape: "pointed", eyeStyle: "sharp", eyeColor: "#5e54b8", mouthStyle: "line", blush: false,
    outfit: {
      hairStyle: "whale_short", hairColor: "#f0f3fa", headwear: ["dragon_horns"], faceAcc: [], neckAcc: [], backAcc: ["dragon_wings"], waistAcc: [],
      tailAcc: "dragon_tail", wristAcc: "none", handAcc: "longsword",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "dragon_armor_m", topColor: "#c2cce6", bottom: "white_pants", bottomColor: "#f3f5f8", shoes: "knight_boots",
    },
  },
  night_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "chibi", eyeStyle: "starry", eyeColor: "#3878f0", mouthStyle: "cat", blush: true,
    outfit: {
      hairStyle: "twintails", hairColor: "#e8c068", headwear: ["gothic_crown"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "obsidian_axe",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "gothic_dress", topColor: "#3d2233", bottom: "none", bottomColor: "#3d2233", shoes: "gothic_heels",
    },
  },
  night_m: {
    gender: "male", proportion: "ratio3", skin: "#d49a6a", faceShape: "pointed", eyeStyle: "sharp", eyeColor: "#d48a32", mouthStyle: "smirk", blush: false,
    outfit: {
      hairStyle: "wild_spiky", hairColor: "#e8c068", headwear: [], faceAcc: [], neckAcc: ["dog_tag"], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "obsidian_axe",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "biker_jacket", topColor: "#2d3038", bottom: "biker_jeans", bottomColor: "#384152", shoes: "biker_boots",
    },
  },
  fox_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "sleepy", eyeColor: "#505872", mouthStyle: "small", blush: true,
    outfit: {
      hairStyle: "dragon_long", hairColor: "#1f222c", headwear: ["fox_ears", "sleep_mask"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "fox_tail", wristAcc: "none", handAcc: "silver_grimoire",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "fox_scholar_dress", topColor: "#2b2f3c", bottom: "none", bottomColor: "#2b2f3c", shoes: "duo_laced_boots",
    },
  },
  fox_m: {
    gender: "male", proportion: "ratio3", skin: "#fff0e5", faceShape: "pointed", eyeStyle: "sleepy_m", eyeColor: "#4868b8", mouthStyle: "line", blush: false,
    outfit: {
      hairStyle: "whale_short", hairColor: "#1f222c", headwear: ["fox_ears", "sleep_mask"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "fox_tail", wristAcc: "none", handAcc: "coffee_cup",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "lab_coat", topColor: "#dde4ee", bottom: "pants", bottomColor: "#2e3440", shoes: "sneakers",
    },
  },
  moon_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#7884c8", mouthStyle: "small", blush: true,
    outfit: {
      hairStyle: "noble_long", hairColor: "#e6ecf8", headwear: ["moon_prism"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "silver_flute",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "moon_piano_dress", topColor: "#7884c8", bottom: "none", bottomColor: "#7884c8", shoes: "moon_heels",
    },
  },
  moon_m: {
    gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "pointed", eyeStyle: "aqua_m", eyeColor: "#7884c8", mouthStyle: "smile", blush: false,
    outfit: {
      hairStyle: "whale_short", hairColor: "#e2e8f5", headwear: ["moon_bandana"], faceAcc: [], neckAcc: ["moon_pendant"], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "star_guitar",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "star_moon_hoodie", topColor: "#3d4675", bottom: "piano_pants", bottomColor: "#2b3048", shoes: "biker_boots",
    },
  },
  porcelain_f: {
    gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#6866d6", mouthStyle: "smile", blush: true,
    outfit: {
      hairStyle: "noble_long", hairColor: "#7484e8", headwear: ["porcelain_beret"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "folding_fan",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "porcelain_hanfu", topColor: "#6878e0", bottom: "none", bottomColor: "#6878e0", shoes: "porcelain_heels",
    },
  },
  porcelain_m: {
    gender: "male", proportion: "ratio3", skin: "#fff0e5", faceShape: "pointed", eyeStyle: "aqua_m", eyeColor: "#5e66cc", mouthStyle: "smile", blush: false,
    outfit: {
      hairStyle: "guofeng_long", hairColor: "#6e7ee0", headwear: ["jade_hairpin"], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "folding_fan",
      innerwear: "male_trunks", innerColor: "#cfd6e0",
      top: "porcelain_robe", topColor: "#5e6ecc", bottom: "white_pants", bottomColor: "#f3f5f8", shoes: "dress_shoes",
    },
  },
};

export function applyTitleOutfit(appearance: Appearance, preset: TitleOutfit): Appearance {
  const next = structuredClone(appearance);
  const spec = MODEL_OUTFIT_SPECS[preset];
  next.gender = spec.gender;
  next.proportion = spec.proportion;
  next.faceShape = spec.faceShape;
  next.features.eyeStyle = spec.eyeStyle;
  next.features.eyeColor = spec.eyeColor;
  if (spec.eyeColorRight) next.features.eyeColorRight = spec.eyeColorRight;
  else delete next.features.eyeColorRight;
  next.features.mouthStyle = spec.mouthStyle;
  next.features.blush = spec.blush;
  Object.assign(next.outfit, structuredClone(spec.outfit));
  return next;
}

export function starterAppearance(preset: TitleOutfit = "basic_tee"): Appearance {
  const base = defaultAppearance();
  base.skin = MODEL_OUTFIT_SPECS[preset].skin;
  return applyTitleOutfit(base, preset);
}

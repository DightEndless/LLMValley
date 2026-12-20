import { RESIDENT_PRESETS } from "../character/resident-presets.ts";
import { defaultAppearance, type Appearance, type EyeStyleId, type HairStyleId, type MouthStyleId } from "../character/skeleton.ts";

import { choices } from "./wardrobe-controls.ts";

export const HAIR_CHOICES = choices("hair") as Record<HairStyleId,string>;
export const TOP_CHOICES = choices("top");
export const BOTTOM_CHOICES = choices("bottom");
export const SHOES_CHOICES = choices("shoes");

export const OUTFIT_CHOICES = {
  basic_tee: "素体 · 白T短裤",
  whale_f: "深海鲸娘（女）",
  whale_m: "深海执事（男）",
  noble_f: "暖橘大小姐（女）",
  noble_m: "典雅艺术家（男）",
  starcat_f: "星云魔术猫（女）",
  starcat_m: "灿阳魔术猫（男）",
  dragon_f: "白龙少女（女）",
  dragon_m: "白龙男骑士（男）",
  night_f: "暗夜大小姐（女）",
  night_m: "叛逆机车手（男）",
  fox_f: "睡眼黑狐娘（女）",
  fox_m: "科研黑狐郎（男）",
  moon_f: "月影乐手（女）",
  moon_m: "星月吉他手（男）",
  porcelain_f: "青花仙子（女）",
  porcelain_m: "青花公子（男）",
} as const;
export type TitleOutfit = keyof typeof OUTFIT_CHOICES;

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

const basic: ModelOutfitSpec = {
    gender: "female", proportion: "ratio3", skin: "#ffe4cc", faceShape: "chibi", eyeStyle: "round", eyeColor: "#4a382c", mouthStyle: "smile", blush: true,
    outfit: {
      hairStyle: "bob", hairColor: "#4a382c", headwear: [], faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [],
      tailAcc: "none", wristAcc: "none", handAcc: "none",
      innerwear: "female_set", innerColor: "#f3f5f8",
      top: "tshirt", topColor: "#f4f5f7", bottom: "shorts", bottomColor: "#4f72a0", shoes: "sneakers",
    },
};

function modelSpec(id:TitleOutfit):ModelOutfitSpec {
  if(id==="basic_tee")return basic;
  const p=RESIDENT_PRESETS.find(p=>p.id===id)!;
  const {name,color,tag,gender,proportion,skin,faceShape,eyeStyle,eyeColor,mouthStyle,blush,
    id: presetId,headwear,faceAcc,neckAcc,backAcc,waistAcc,...other}=p;
  const {eyeColorRight,...outfit}={eyeColorRight:undefined,...other};
  return {gender,proportion,skin,faceShape,eyeStyle,eyeColor,mouthStyle,blush,eyeColorRight,
    outfit:{...outfit,headwear:[...headwear],faceAcc:[...faceAcc],neckAcc:[...neckAcc],backAcc:[...backAcc],waistAcc:[...waistAcc]}};
}

export function applyTitleOutfit(appearance: Appearance, preset: TitleOutfit): Appearance {
  const next = structuredClone(appearance);
  const spec = modelSpec(preset);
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
  base.skin = modelSpec(preset).skin;
  return applyTitleOutfit(base, preset);
}

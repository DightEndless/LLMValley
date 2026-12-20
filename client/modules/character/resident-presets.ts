// Shared by the town wizard, wardrobe, new residents and AI wardrobe tool.
export const RESIDENT_PRESETS = [
  {
    id: "whale_f", name: "深海鲸娘", color: "#2c55d8", tag: "海蓝女仆", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "chibi", eyeStyle: "aqua", eyeColor: "#2452e0", mouthStyle: "smile", blush: true,
    hairStyle: "atelier_whale_f", hairColor: "#305adc", headwear: ["whale_fins","maid_cap"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "maid_dress", topColor: "#2c55d8", bottom: "none", bottomColor: "#2c55d8", shoes: "mary_janes",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "whale_tail", wristAcc: "none", handAcc: "rice_bowl",
  },
  {
    id: "whale_m", name: "深海执事", color: "#324f9c", tag: "海蓝执事", gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "oval", eyeStyle: "aqua_m", eyeColor: "#2452e0", mouthStyle: "smile", blush: false,
    hairStyle: "atelier_whale_m", hairColor: "#2853c0", headwear: ["whale_fins"], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "butler_vest", topColor: "#324f9c", bottom: "butler_pants", bottomColor: "#324f9c", shoes: "dress_shoes",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "whale_tail", wristAcc: "none", handAcc: "rice_bowl",
  },
  {
    id: "noble_f", name: "暖橘大小姐", color: "#dc642a", tag: "华丽长裙", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#a85228", mouthStyle: "small", blush: true,
    hairStyle: "atelier_noble_f", hairColor: "#e57232", headwear: ["noble_bow"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "noble_gown", topColor: "#dc642a", bottom: "none", bottomColor: "#dc642a", shoes: "laced_heels",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "book",
  },
  {
    id: "noble_m", name: "典雅艺术家", color: "#d9622b", tag: "白金礼服", gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "pointed", eyeStyle: "sharp", eyeColor: "#9e4d20", mouthStyle: "smile", blush: false,
    hairStyle: "atelier_noble_m", hairColor: "#df642b", headwear: [], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "noble_suit", topColor: "#d9622b", bottom: "white_pants", bottomColor: "#f3f5f8", shoes: "dress_shoes",
    faceAcc: [], neckAcc: ["choker"], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "wine_glass",
  },
  {
    id: "starcat_f", name: "星云魔术猫", color: "#7e6bf5", tag: "星云猫耳", gender: "female", proportion: "ratio3", skin: "#fde3cf", faceShape: "chibi", eyeStyle: "starry", eyeColor: "#f5b82e", mouthStyle: "cat", blush: true, eyeColorRight: "#e84c90",
    hairStyle: "atelier_starcat_f", hairColor: "#8762dd", headwear: ["cat_ears","star_clip","top_hat"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "star_cat_dress", topColor: "#7e6bf5", bottom: "none", bottomColor: "#7e6bf5", shoes: "legwarmers",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "cat_tail", wristAcc: "none", handAcc: "magic_cards",
  },
  {
    id: "starcat_m", name: "灿阳魔术猫", color: "#f4c444", tag: "灿阳短装", gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "chibi", eyeStyle: "starry", eyeColor: "#28b86b", mouthStyle: "cat", blush: true, eyeColorRight: "#ff9e2c",
    hairStyle: "atelier_starcat_m", hairColor: "#f1bb3e", headwear: ["cat_ears","star_clip","top_hat"], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "star_magician_coat", topColor: "#f4c444", bottom: "star_shorts", bottomColor: "#323548", shoes: "star_boots",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "cat_tail", wristAcc: "none", handAcc: "magic_cards",
  },
  {
    id: "dragon_f", name: "白龙少女", color: "#d5ddf0", tag: "浮云纱衣", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#8d7ae0", mouthStyle: "small", blush: false,
    hairStyle: "atelier_dragon_f", hairColor: "#f6f3ff", headwear: ["dragon_horns"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "cloud_gown", topColor: "#d5ddf0", bottom: "none", bottomColor: "#d5ddf0", shoes: "cloud_heels",
    faceAcc: [], neckAcc: [], backAcc: ["dragon_f_wings"], waistAcc: [], tailAcc: "dragon_f_tail", wristAcc: "none", handAcc: "cloud",
  },
  {
    id: "dragon_m", name: "白龙男骑士", color: "#c2cce6", tag: "圣殿轻甲", gender: "male", proportion: "ratio3", skin: "#fff0e5", faceShape: "pointed", eyeStyle: "sharp", eyeColor: "#5e54b8", mouthStyle: "line", blush: false,
    hairStyle: "atelier_dragon_m", hairColor: "#d1dbee", headwear: ["dragon_horns"], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "dragon_armor_m", topColor: "#c2cce6", bottom: "white_pants", bottomColor: "#f3f5f8", shoes: "knight_boots",
    faceAcc: [], neckAcc: [], backAcc: ["dragon_m_wings"], waistAcc: [], tailAcc: "dragon_m_tail", wristAcc: "none", handAcc: "longsword",
  },
  {
    id: "night_f", name: "暗夜大小姐", color: "#3d2233", tag: "黑红哥特", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "chibi", eyeStyle: "starry", eyeColor: "#3878f0", mouthStyle: "cat", blush: true,
    hairStyle: "atelier_night_f", hairColor: "#f3c15e", headwear: ["gothic_crown"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "gothic_dress", topColor: "#3d2233", bottom: "none", bottomColor: "#3d2233", shoes: "gothic_heels",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "obsidian_axe",
  },
  {
    id: "night_m", name: "叛逆机车手", color: "#2d3038", tag: "皮衣机车", gender: "male", proportion: "ratio3", skin: "#d49a6a", faceShape: "pointed", eyeStyle: "sharp", eyeColor: "#d48a32", mouthStyle: "smirk", blush: false,
    hairStyle: "atelier_night_m", hairColor: "#eab552", headwear: [], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "biker_jacket", topColor: "#2d3038", bottom: "biker_jeans", bottomColor: "#384152", shoes: "biker_boots",
    faceAcc: [], neckAcc: ["dog_tag"], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "obsidian_axe",
  },
  {
    id: "fox_f", name: "睡眼黑狐娘", color: "#2b2f3c", tag: "黑狐学者", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "sleepy", eyeColor: "#505872", mouthStyle: "small", blush: true,
    hairStyle: "atelier_fox_f", hairColor: "#2a2c43", headwear: ["fox_ears","sleep_mask"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "fox_scholar_dress", topColor: "#2b2f3c", bottom: "none", bottomColor: "#2b2f3c", shoes: "duo_laced_boots",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "fox_tail", wristAcc: "none", handAcc: "silver_grimoire",
  },
  {
    id: "fox_m", name: "科研黑狐郎", color: "#dde4ee", tag: "科研白大褂", gender: "male", proportion: "ratio3", skin: "#fff0e5", faceShape: "pointed", eyeStyle: "sleepy_m", eyeColor: "#4868b8", mouthStyle: "line", blush: false,
    hairStyle: "atelier_fox_m", hairColor: "#24273a", headwear: ["fox_ears","sleep_mask"], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "lab_coat", topColor: "#dde4ee", bottom: "pants", bottomColor: "#2e3440", shoes: "sneakers",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "fox_tail", wristAcc: "none", handAcc: "coffee_cup",
  },
  {
    id: "moon_f", name: "月影乐手", color: "#7884c8", tag: "琴键长裙", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#7884c8", mouthStyle: "small", blush: true,
    hairStyle: "atelier_moon_f", hairColor: "#dde3f7", headwear: ["moon_prism"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "moon_piano_dress", topColor: "#7884c8", bottom: "none", bottomColor: "#7884c8", shoes: "moon_heels",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "silver_flute",
  },
  {
    id: "moon_m", name: "星月吉他手", color: "#3d4675", tag: "星月夹克", gender: "male", proportion: "ratio3", skin: "#fde3cf", faceShape: "pointed", eyeStyle: "aqua_m", eyeColor: "#7884c8", mouthStyle: "smile", blush: false,
    hairStyle: "atelier_moon_m", hairColor: "#f4f6ff", headwear: ["moon_bandana"], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "star_moon_hoodie", topColor: "#3d4675", bottom: "piano_pants", bottomColor: "#2b3048", shoes: "biker_boots",
    faceAcc: [], neckAcc: ["moon_pendant"], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "star_guitar",
  },
  {
    id: "porcelain_f", name: "青花仙子", color: "#6878e0", tag: "青花中式裙", gender: "female", proportion: "ratio3", skin: "#fff0e5", faceShape: "oval", eyeStyle: "almond", eyeColor: "#6866d6", mouthStyle: "smile", blush: true,
    hairStyle: "atelier_porcelain_f", hairColor: "#7789e3", headwear: ["porcelain_beret"], innerwear: "female_set", innerColor: "#f3f5f8",
    top: "porcelain_hanfu", topColor: "#6878e0", bottom: "none", bottomColor: "#6878e0", shoes: "porcelain_heels",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "folding_fan",
  },
  {
    id: "porcelain_m", name: "青花公子", color: "#5e6ecc", tag: "青花长衫", gender: "male", proportion: "ratio3", skin: "#fff0e5", faceShape: "pointed", eyeStyle: "aqua_m", eyeColor: "#5e66cc", mouthStyle: "smile", blush: false,
    hairStyle: "atelier_porcelain_m", hairColor: "#5365c6", headwear: ["jade_hairpin"], innerwear: "male_trunks", innerColor: "#cfd6e0",
    top: "porcelain_robe", topColor: "#5e6ecc", bottom: "white_pants", bottomColor: "#f3f5f8", shoes: "dress_shoes",
    faceAcc: [], neckAcc: [], backAcc: [], waistAcc: [], tailAcc: "none", wristAcc: "none", handAcc: "folding_fan",
  },
] as const;

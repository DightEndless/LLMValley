import { BODY_PRESETS, normalizeSlotList, type Appearance, type BodyPresetId } from "./skeleton.ts";

export const lineages = {
  human:"人类", elf:"精灵", whale:"鲸族", cat:"猫族", fox:"狐族", dragon_f:"白龙 · 羽纱", dragon_m:"白龙 · 骑士",
};
export const figures = { chibi:"小巧", petite:"纤细", standard:"匀称", sturdy:"健壮", tall:"修长" };
export interface Reflection {
  hair?: string;
  left?: string;
  right?: string;
  figure?: BodyPresetId;
  lineage?: keyof typeof lineages;
}

export function parseReflection(raw:unknown): Reflection {
  if(!raw || typeof raw!=="object" || Array.isArray(raw)) throw Error("无效的照影");
  const r:Reflection={};
  for(const [key,value] of Object.entries(raw)){
    if(typeof value!=="string")throw Error("无效的照影选项");
    if(key==="figure" && Object.hasOwn(figures,value))r.figure=value as BodyPresetId;
    else if(key==="lineage" && Object.hasOwn(lineages,value))r.lineage=value as keyof typeof lineages;
    else if((key==="hair"||key==="left"||key==="right") && /^#[0-9a-f]{6}$/i.test(value))r[key]=value.toLowerCase();
    else throw Error("照影花只能改变发色、瞳色、身形和族裔");
  }
  return r;
}

// A separate layer keeps ordinary wardrobe unlocks, salon colors and detachable pieces intact.
export function reflected(app:Appearance):Appearance {
  if(!app.reflection)return app;
  const {hair,left,right,figure,lineage}=app.reflection;
  const outfit={...app.outfit},features={...app.features};
  const next={...app,outfit,features};
  if(hair)outfit.hairColor=hair;
  if(left||right){
    features.eyeColorRight=right??features.eyeColorRight??features.eyeColor;
    features.eyeColor=left??features.eyeColor;
  }
  if(figure && Object.hasOwn(BODY_PRESETS,figure))Object.assign(next,BODY_PRESETS[figure]);
  if(lineage && Object.hasOwn(lineages,lineage)){
    const head=normalizeSlotList(outfit.headwear).filter(k=>!["cat_ears","fox_ears","whale_fins","dragon_horns"].includes(k));
    const back=normalizeSlotList(outfit.backAcc).filter(k=>!/^dragon_[fm]_wings$/.test(k));
    const tail=normalizeSlotList(outfit.tailAcc).filter(k=>!["cat_tail","fox_tail","whale_tail","dragon_f_tail","dragon_m_tail"].includes(k));
    next.exclusiveTags=(app.exclusiveTags??[]).filter(k=>k!=="elf_ears");
    if(lineage==="elf")next.exclusiveTags.push("elf_ears");
    if(lineage==="cat"||lineage==="fox"||lineage==="whale"){
      head.push(lineage==="whale"?"whale_fins":lineage+"_ears");
      tail.push(lineage+"_tail");
    }
    if(lineage==="dragon_f"||lineage==="dragon_m"){
      head.push("dragon_horns");back.push(lineage+"_wings");tail.push(lineage+"_tail");
    }
    outfit.headwear=head;outfit.backAcc=back;outfit.tailAcc=tail;
  }
  return next;
}

export function offering(before:Reflection,after:Reflection){
  const changed=(key:keyof Reflection)=>after[key]!==undefined&&before[key]!==after[key];
  return [
    {id:"root_dew",label:"树根润露",count:Number(changed("hair"))+Number(changed("left")||changed("right"))},
    {id:"world_tree_resin",label:"世界树树脂",count:Number(changed("figure"))},
    {id:"lumen_feather",label:"辉光晶羽",count:Number(changed("lineage"))}
  ].filter(x=>x.count);
}

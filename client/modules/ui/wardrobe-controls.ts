import * as items from "../character/wardrobe-items.ts";
import {normalizeSlotList, type MultiSlotValue, type Appearance} from "../character/skeleton.ts";

type Item = Pick<items.WardrobeCatalogItem,"id"|"name">;
const clear = {id:"none",name:"无"};
export const wardrobeItems = {
  hair:items.HAIR_ITEMS, top:items.TOP_ITEMS, bottom:items.BOTTOM_ITEMS, shoes:items.SHOES_ITEMS,
  inner:items.INNER_ITEMS, headwear:items.HEADWEAR_ITEMS,
  faceacc:[clear,...items.FACE_ACC_ITEMS], neckacc:[clear,...items.NECK_ACC_ITEMS],
  backacc:[clear,...items.BACK_ACC_ITEMS], waistacc:[clear,...items.WAIST_ACC_ITEMS],
  tailacc:items.TAIL_ACC_ITEMS, wristacc:items.WRIST_ACC_ITEMS, handacc:items.HAND_ACC_ITEMS,
} satisfies Record<string,readonly Item[]>;

export const layered = [
  ["headwear","头饰"],["faceAcc","面饰"],["neckAcc","颈饰"],["backAcc","背饰"],["waistAcc","腰饰"],
] as const;
export const single = [["tailAcc","尾巴"],["wristAcc","腕饰"],["handAcc","手持物"]] as const;
type Accessory = (typeof layered | typeof single)[number][0];
export function choices(slot:keyof typeof wardrobeItems) {
  return Object.fromEntries(wardrobeItems[slot].map(({id,name})=>[id,name]));
}
export function accessoryChoices(key:Accessory) {
  return choices(key.toLowerCase() as keyof typeof wardrobeItems);
}
export function equippedNames(o:Appearance["outfit"]){
  return [...layered,...single].flatMap(([key])=>{
    const names=accessoryChoices(key);
    return normalizeSlotList(o[key]).map(id=>names[id]).filter(Boolean);
  });
}
export function toggleAccessory(value:MultiSlotValue,id:string){
  if(id==="none")return [];
  const active=new Set(normalizeSlotList(value));
  if(!active.delete(id))active.add(id);
  return [...active];
}

// Keep the workshop's data attributes: event bindings and thumbnail sheets both read them.
export function mountWorkshopItems(root:ParentNode){
  for(const [slot,parts] of Object.entries(wardrobeItems)){
    const row=root.querySelector('[data-wardrobe-slot="'+slot+'"]');
    if(!row)continue;
    const initial=slot==="hair"?"bob":slot==="inner"?"female_set":"none";
    row.replaceChildren(...parts.map(({id,name})=>{
      const btn=document.createElement("button");
      btn.type="button";
      btn.className=id===initial?"hud-btn active":"hud-btn";
      btn.setAttribute("data-"+slot,id);
      btn.textContent=name;
      return btn;
    }));
  }
}

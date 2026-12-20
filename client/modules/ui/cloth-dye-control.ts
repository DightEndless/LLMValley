import {clothDye, originalDye, type DyeSlot} from "../character/cloth-dye.ts";
import type {Appearance} from "../character/skeleton.ts";

export function selectCloth(o:Appearance["outfit"],slot:DyeSlot,id:string) {
  if(o[slot]===id)return;
  o[slot]=id;
  o[`${slot}Color`]=originalDye(slot,id);
}

export function dyeControl(host:HTMLElement,slot:DyeSlot,change:(color:string)=>void) {
  const name=slot==="top"?"上衣":"下装";
  const key=`${slot}Color` as const;
  const label=document.createElement("span");
  const row=document.createElement("div");
  row.style.cssText="display:flex;align-items:center;gap:8px";
  const picker=document.createElement("input");
  picker.type="color";
  picker.style.cssText="min-width:40px;width:52px;height:30px;padding:2px;cursor:pointer";
  picker.setAttribute("aria-label",name+"配色");
  picker.addEventListener("input",()=>change(picker.value));
  const reset=document.createElement("button");
  reset.type="button";
  reset.className=host.classList.contains("lv-field")?"lv-button":"hud-btn";
  reset.textContent="还原";
  reset.setAttribute("aria-label","还原"+name+"原色");
  let original:string|undefined;
  reset.addEventListener("click",()=>{
    if(original){picker.value=original;change(original);}
  });
  row.append(picker,reset);
  host.append(label,row);
  return (o:Appearance["outfit"])=>{
    original=originalDye(slot,o[slot]);
    const color=clothDye(slot,o[slot],o[key]);
    row.style.display=color?"flex":"none";
    if(color)picker.value=color;
    label.textContent=name+(color?"配色":(!o[slot]||o[slot]==="none")?" · 未穿戴":" · 固定配色");
  };
}

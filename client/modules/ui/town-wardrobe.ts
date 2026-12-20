import {normalizeSlotList, type HairStyleId, type InnerwearId} from "../character/skeleton.ts";
import {buildPartMannequinSpec,queueWardrobeThumbs,type WardrobeThumbSpec} from "../character/wardrobe-thumbs.ts";
import {button,check,el,field,input,select} from "./title-dom.ts";
import {applyTitleOutfit,OUTFIT_CHOICES,starterAppearance,type TitleOutfit} from "./title-appearance.ts";
import type {ResidentDraft} from "./town-draft.ts";
import {layered,single,toggleAccessory,wardrobeItems} from "./wardrobe-controls.ts";
import {dyeControl,selectCloth} from "./cloth-dye-control.ts";

const clothes=[["top","上衣"],["bottom","下装"],["shoes","鞋子"],["hairStyle","发型"],["innerwear","内搭"]] as const;
const groups=[["衣装",clothes],["配饰",layered],["随身",single],["套装",[["preset","套装"]]]] as const;
type Slot = typeof groups[number][1][number][0];
function catalogSlot(slot:Exclude<Slot,"preset">){
  return slot==="hairStyle"?"hair":slot==="innerwear"?"inner":slot.toLowerCase() as keyof typeof wardrobeItems;
}

function faceControls({appearance}:ResidentDraft, preview:()=>void){
  const f=appearance.features;
  const panel=el("div","","lv-face-controls");
  const left=input(f.eyeColor,value=>{
    f.eyeColor=value;
    if(right.disabled) right.value=value;
    preview();
  });
  const right=input(f.eyeColorRight??f.eyeColor,value=>{f.eyeColorRight=value;preview()});
  left.type=right.type="color";
  right.disabled=!f.eyeColorRight;
  panel.append(
    field("眼型",select(f.eyeStyle,{
      round:"圆眼",almond:"清冷杏眼",sleepy:"慵懒圆眼",sleepy_m:"慵懒细眼",starry:"星光大眼",
      starry_m:"星光细眼",aqua:"深海大眼",aqua_m:"深海细眼",dot:"豆豆眼",sharp:"锐利细眼"
    },v=>{f.eyeStyle=v;preview()})),
    field("脸型",select(appearance.faceShape,{chibi:"幼态肉颊",round:"圆脸",oval:"鹅蛋",pointed:"瓜子",softSquare:"方圆"},
      v=>{appearance.faceShape=v;preview()})),
    field("嘴型",select(f.mouthStyle,{smile:"微笑",line:"一字",open:"张嘴",cat:"猫嘴",small:"小嘴",smirk:"微扬笑",big_smile:"大笑"},
      v=>{f.mouthStyle=v;preview()})),
    field("身形",select(appearance.proportion,{chibi25:"2.5 头身",ratio3:"3 头身",ratio4:"4 头身"},
      v=>{appearance.proportion=v;preview()})),
    field("左瞳色",left),field("右瞳色",right),
    check("异色瞳",!right.disabled,enabled=>{
      right.disabled=!enabled;
      if(enabled) f.eyeColorRight=right.value;
      else {delete f.eyeColorRight;right.value=left.value}
      preview();
    }),
    check("腮红",f.blush,v=>{f.blush=v;preview()})
  );
  return panel;
}

export function townWardrobe(resident:ResidentDraft,preview:()=>void){
  const root=el("div","","lv-closet");
  const bar=el("div","","lv-actions");
  const filters=el("div","","lv-actions lv-filters");
  const grid=el("div","","lv-pieces");
  const status=el("div","","lv-selection");
  const caption=el("span");
  caption.setAttribute("aria-live","polite");
  const palette=el("div","","lv-palette");
  status.append(caption,palette);
  root.append(bar,filters,status,grid);
  let cancel:(()=>void)|null=null;
  let slot:Slot="top";
  let group=0;
  const last:Slot[]=groups.map(([,members])=>members[0][0]);
  const tabs=groups.map(([name],i)=>button(name,()=>show(i)));
  tabs.push(button("五官",()=>show(groups.length)));
  bar.append(...tabs);
  tabs[groups.length-1].before(tabs[groups.length]);

  function show(index:number){
    group=index;
    tabs.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(i===index)));
    filters.replaceChildren();
    root.querySelector(".lv-face-controls")?.remove();
    const face=index===groups.length;
    status.hidden=grid.hidden=face;
    if(face){
      filters.hidden=true;
      cancel?.();
      root.append(faceControls(resident,preview));
      return;
    }
    filters.hidden=groups[index][1].length===1;
    for(const [key,label] of groups[index][1]){
      const btn=button(label,()=>open(key));
      btn.value=key;
      filters.append(btn);
    }
    open(last[index]);
  }

  function pick(id:string){
    const o=resident.appearance.outfit;
    switch(slot){
      case "preset":
        resident.selectedOutfit=id as TitleOutfit;
        resident.appearance=applyTitleOutfit(resident.appearance,resident.selectedOutfit);
        break;
      case "hairStyle": o.hairStyle=id as HairStyleId; break;
      case "innerwear": o.innerwear=id as InnerwearId; break;
      case "top": case "bottom": selectCloth(o,slot,id); break;
      case "shoes": case "tailAcc": case "wristAcc": case "handAcc": o[slot]=id; break;
      default: o[slot]=toggleAccessory(o[slot],id);
    }
    refresh();
    preview();
  }

  function refresh(){
    const o=resident.appearance.outfit;
    const active=slot==="preset"?[resident.selectedOutfit??"basic_tee"]:normalizeSlotList(o[slot]);
    const selected:string[]=[];
    for(const btn of grid.querySelectorAll("button")){
      const on=active.length?active.includes(btn.value):btn.value==="none";
      btn.setAttribute("aria-pressed",String(on));
      if(on)selected.push(btn.textContent!);
    }
    filters.querySelectorAll("button").forEach((b,i)=>{
      const [key,name]=groups[group][1][i];
      const n=group===1 && key!=="preset"?normalizeSlotList(o[key]).length:0;
      b.textContent=n?name+" · "+n:name;
      b.setAttribute("aria-pressed",String(key===slot));
    });
    caption.textContent=slot==="preset"?"基础套装 · "+selected.join("、"):
      group===1?"可叠戴 · "+selected.join("、"):selected.join("、");
    palette.replaceChildren();
    if(slot==="top"||slot==="bottom"){
      const key=slot;
      const host=el("div","","lv-field");
      dyeControl(host,key,v=>{o[key==="top"?"topColor":"bottomColor"]=v;preview()})(o);
      palette.append(host);
    }else if(slot==="hairStyle"||slot==="innerwear"){
      const hair=slot==="hairStyle",key=hair?"hairColor":"innerColor";
      const picker=input(o[key]??(hair?"#42587a":"#f3f5f8"),v=>{o[key]=v;preview()});
      picker.type="color";
      palette.append(field(hair?"发色":"内搭配色",picker));
    }
  }

  function open(key:Slot){
    cancel?.();
    slot=last[group]=key;
    grid.replaceChildren();
    grid.scrollTop=0;
    const tasks:{img:HTMLImageElement;spec:WardrobeThumbSpec}[]=[];
    const items=key==="preset"?Object.entries(OUTFIT_CHOICES).map(([id,name])=>({id,name})):wardrobeItems[catalogSlot(key)];
    for(const {id,name} of items){
      const card=button("",()=>pick(id));
      card.className="lv-piece";
      card.value=id;
      const icon=el("span","","lv-icon");
      if(id==="none"){
        icon.classList.add("lv-empty");
      }else{
        const img=el("img");
        img.alt="";
        icon.append(img);
        const spec:WardrobeThumbSpec=key==="preset"
          ? {key:"preset:"+id,id,label:name,slot:"preset",framing:"full",appearance:starterAppearance(id as TitleOutfit)}
          : buildPartMannequinSpec(catalogSlot(key),id,name);
        tasks.push({img,spec});
      }
      card.append(icon,el("span",id==="none"?"无"+groups[group][1].find(([k])=>k===key)![1]:name));
      grid.append(card);
    }
    refresh();
    cancel=queueWardrobeThumbs(tasks);
    // Initial construction happens before the wizard attaches the panel.
    requestAnimationFrame(()=>{
      if(!grid.isConnected || slot!==key)return;
      const current=grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if(current && current.offsetTop+current.offsetHeight>grid.clientHeight)
        grid.scrollTop=current.offsetTop-4;
    });
  }
  show(0);
  return root;
}

import {slots,patterns,safePatterns,parsePattern,maxFile,validate,type Garment,type CustomSlot,type Patterns} from "../character/pattern.ts";
import type {Appearance} from "../character/skeleton.ts";

import {samples,brief,study} from "../character/design-brief.ts";
export {samples,brief};

const key="valley.patterns.v1";
function library():Garment[]{
  const data=JSON.parse(localStorage.getItem(key)??"[]");
  if(!Array.isArray(data))throw Error("本地图纸册无法读取，请先备份。");
  return data.map(validate);
}
export function mountTailor(root:HTMLElement,current:()=>Appearance,change:(parts:Patterns)=>void){
  const byId=(id:string)=>root.querySelector<HTMLElement>("#tailor-"+id)!;
  const slot=byId("slot") as HTMLSelectElement,idea=byId("idea") as HTMLInputElement;
  const text=byId("text") as HTMLTextAreaElement,file=byId("file") as HTMLInputElement;
  const message=(msg:string)=>{byId("status").textContent=msg};
  const error=(e:unknown)=>message(e instanceof Error?e.message:String(e));
  const chosen=()=>slot.value as CustomSlot;
  for(const [id,label] of Object.entries(slots))slot.add(new Option(label,id));
  const worn=()=>safePatterns(current().outfit.customParts);
  function equip(p:Garment){
    change(patterns({...worn(),[p.slot]:p}));
    refresh();
    message("试穿中 · "+p.name+"。保存穿搭后随居民存档。");
  }
  function button(label:string,run:()=>void){
    const b=document.createElement("button");
    b.type="button";b.className="hud-btn";b.textContent=label;
    b.onclick=()=>{try{run()}catch(e){error(e)}};
    return b;
  }
  function row(p:Garment,saved:boolean){
    const line=document.createElement("div"),name=document.createElement("span");
    line.className="pattern-row";
    name.textContent=slots[p.slot]+" · "+p.name;
    name.title=name.textContent;
    const dye=document.createElement("input");
    dye.type="color";dye.value=p.color;dye.title="更改主色";dye.setAttribute("aria-label",p.name+"主色");
    dye.onchange=()=>equip({...p,color:dye.value});
    if(saved){
      const swatch=document.createElement("i");swatch.style.backgroundColor=p.color;
      line.append(swatch,name,button("试穿",()=>equip(p)),button("移除",()=>{
        if(!confirm("从本机图纸册移除「"+p.name+"」？已穿戴的部件不会卸下。"))return;
        localStorage.setItem(key,JSON.stringify(library().filter(g=>JSON.stringify(g)!==JSON.stringify(p))));
        refresh();message("已从本机移除。");
      }));
    }else{
      line.append(dye,name,button("收藏",()=>{
        const list=library();
        if(list.some(g=>JSON.stringify(g)===JSON.stringify(p)))return message("已在本机图纸册中。");
        localStorage.setItem(key,JSON.stringify([p,...list]));
        refresh();message("已收藏在本浏览器。换设备前请导出。");
      }),button("导出",()=>{
        const a=document.createElement("a");
        a.download=p.name.replace(/[^\p{L}\p{N}_-]/gu,"_")+".json";
        a.href=URL.createObjectURL(new Blob([JSON.stringify(p)],{type:"application/json"}));
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
      }),button("卸下",()=>{
        const rest=worn();delete rest[p.slot];change(rest);refresh();message("已卸下 · "+p.name);
      }));
    }
    return line;
  }
  function refresh(){
    const list=Object.values(worn());
    byId("worn").replaceChildren(...list.map(p=>row(p,false)));
    byId("worn").hidden=!list.length;
    try{
      const saved=library();
      byId("library").replaceChildren(...saved.map(p=>row(p,true)));
      byId("count").textContent="本机图纸册 · "+saved.length;
    }catch{message("本机图纸册不可用，仍可试穿和导出。")}
  }
  byId("copy").onclick=async()=>{
    const prompt=brief(chosen(),idea.value);
    byId("fallback").hidden=true;
    try{await navigator.clipboard.writeText(prompt);message("委托词已复制。发给你的 AI，再把 JSON 带回来。")}
    catch{
      const area=byId("fallback") as HTMLTextAreaElement;
      area.hidden=false;area.value=prompt;area.select();message("请手动复制选中的委托词。");
    }
  };
  byId("sample").onclick=()=>equip(structuredClone(study(chosen(),idea.value).piece));
  byId("try").onclick=()=>{try{equip(parsePattern(text.value))}catch(e){error(e)}};
  byId("import").onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files?.[0];file.value="";if(!f)return;
    const target=current();
    try{
      if(f.size>maxFile)throw Error("文件不能超过 64 KiB");
      const part=parsePattern(await f.text());
      if(!root.closest(".open")||target!==current())return message("试穿对象已变化，请重新选择文件。");
      equip(part);
    }catch(e){error(e)}
  };
  return refresh;
}

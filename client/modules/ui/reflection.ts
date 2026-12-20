import { apiFetch } from "../api-client.ts";
import { createResidentPreview } from "./resident-preview.ts";
import { figures,lineages,offering,reflected,type Reflection } from "../character/reflection.ts";
import { normalizeAppearance } from "../character/voxel-system.ts";
import type { Appearance } from "../character/skeleton.ts";

async function contact(body:object){
  const response=await apiFetch("/api/reflection",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error??"溪面泛起了涟漪，请重试");
  return result;
}

export async function openReflection(botId:string,name:string,apply:(app:Appearance)=>void){
  const data=await contact({action:"open",botId});
  const base=normalizeAppearance(data.appearance);
  if(!base||document.querySelector(".reflection"))return;
  const dialog=document.createElement("dialog");
  dialog.className="reflection";
  dialog.setAttribute("aria-labelledby","flower-title");
  dialog.innerHTML=`
    <header><div><small>世界树 · 林间溪流</small><h2 id="flower-title">照影花</h2></div><button data-cancel aria-label="关闭">×</button></header>
    <div class="mirror-body">
      <section><div class="mirror-stage"></div><button data-before>查看原貌</button></section>
      <section><h3></h3><fieldset>
        <label>发色<input type="color" name="hair"></label>
        <label>左瞳<input type="color" name="left"></label>
        <label>右瞳<input type="color" name="right"></label>
        <label>身形<select name="figure"></select></label>
        <label>族裔<select name="lineage"></select></label>
      </fieldset>
      <p>照影会保留到下次改变。换装不影响照影，解除后恢复普通造型。</p>
      <button data-clear>解除全部照影</button>
      </section>
    </div>
    <footer><div role="status"></div><button data-save>确认改貌</button></footer>`;
  const get=<T extends HTMLElement=HTMLElement>(key:string)=>dialog.querySelector<T>(key)!;
  get("h3").textContent=name;
  const before=base.reflection??{};
  let draft:Reflection={...before};
  const preview=createResidentPreview();
  const save=get<HTMLButtonElement>("[data-save]"),status=get('[role="status"]');
  let showingBase=false,busy=false;
  const original={...base,reflection:undefined};
  function draw(){
    get("[data-before]").textContent=showingBase?"返回试照":"查看原貌";
    preview.setAppearance(showingBase?original:{...base!,reflection:draft});
    const cost=offering(before,draft);
    const changed=(["hair","left","right","figure","lineage"] as const).some(k=>draft[k]!==before[k]);
    save.disabled=!changed||showingBase||busy;
    const lines=cost.map(p=>{
      const have=data.bag.reduce((n:number,i:{id:string;count:number})=>n+(i.id===p.id?i.count:0),0);
      if(have<p.count)save.disabled=true;
      return p.label+" × "+p.count+"（随身 "+have+"）";
    });
    status.textContent=lines.join(" · ")||(changed?"解除照影不消耗材料":"试照免费，确认后才消耗材料");
    if(base!.outfit.customParts?.hair)status.textContent+=" · 假发会遮住原发";
  }
  function resetFields(){
    const a=reflected({...base!,reflection:draft});
    const colors={hair:a.outfit.hairColor,left:a.features.eyeColor,right:a.features.eyeColorRight??a.features.eyeColor};
    for(const k of ["hair","left","right"] as const){
      const input=get<HTMLInputElement>('[name="'+k+'"]');
      input.value=colors[k]??"#42587a";
      input.oninput=()=>{
        const source=k==="hair"?original.outfit.hairColor:k==="left"?original.features.eyeColor:original.features.eyeColorRight??original.features.eyeColor;
        if(input.value===source?.toLowerCase())delete draft[k];else draft[k]=input.value;
        showingBase=false;draw();
      };
    }
    for(const key of ["figure","lineage"] as const){
      const select=get<HTMLSelectElement>('[name="'+key+'"]');
      select.replaceChildren(new Option("沿用普通造型",""));
      for(const [value,label] of Object.entries(key==="figure"?figures:lineages))select.add(new Option(label,value));
      select.value=draft[key]??"";
      select.onchange=()=>{
        if(select.value)draft={...draft,[key]:select.value};else delete draft[key];
        showingBase=false;draw();
      };
    }
  }
  get("[data-cancel]").onclick=()=>{if(!busy)dialog.close()};
  get("[data-before]").onclick=()=>{showingBase=!showingBase;draw()};
  get("[data-clear]").onclick=()=>{if(!busy){draft={};showingBase=false;resetFields();draw()}};
  save.onclick=async()=>{
    busy=true;save.disabled=true;
    const fields=get<HTMLFieldSetElement>("fieldset");
    fields.disabled=true;
    try{
      const result=await contact({action:"confirm",botId,token:data.token,reflection:draft});
      const app=normalizeAppearance(result.appearance);
      if(app)apply(app);
      dialog.close();
    }catch(e){status.textContent=(e as Error).message;fields.disabled=false;busy=false}
  };
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>{preview.dispose();dialog.remove()};
  document.body.append(dialog);dialog.showModal();
  preview.attach(get(".mirror-stage"),base);
  resetFields();draw();
}

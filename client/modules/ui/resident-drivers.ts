import { apiFetch } from "../api-client.ts";
const labels = {"@agy":"Antigravity","@codex":"Codex"};
export function driverDefault(driver:string){
  return localStorage.getItem("valley.default."+driver) ?? "";
}
export function modelPicker(driver:"agy"|"codex", current:string | undefined, changed:(id:string)=>void, defaults=false) {
  const box=document.createElement("div");
  box.style.cssText="display:flex;flex-wrap:wrap;gap:10px;min-width:0;align-items:center";
  if(defaults) box.className="assistant-row";
  const picker = document.createElement("select");
  const strength=document.createElement("select");
  strength.setAttribute("aria-label","思考强度");
  for(const control of [picker,strength]){
    const label=document.createElement("label");
    label.style.cssText="display:grid;gap:5px;min-width:0;flex:"+(control===picker?"2 1 180px":"1 1 108px");
    label.append(control===picker?(defaults?"默认模型":"客户端模型"):"思考强度",control);
    control.style.cssText="min-width:0;width:100%;max-width:100%";
    box.append(label);
  }
  strength.parentElement!.hidden=true;
  strength.parentElement!.style.display="none";
  picker.setAttribute("aria-label","客户端模型");
  picker.style.maxWidth = "100%";
  const fallback = driver === "agy" ? "gemini-4-hydrogen-low" : "";
  const selected = current || fallback;
  picker.add(new Option(selected || "Codex 默认模型",selected));
  picker.onchange = () => changed(picker.value);
  picker.disabled = true;
  picker.add(new Option("读取中…","loading"));
  picker.selectedIndex = 1;
  void apiFetch("/api/assistant?models="+driver,{cache:"no-store"}).then(async response=>{
    const data = await response.json();
    if(!response.ok || !Object.keys(data).length || data.title || data.bots) throw Error();
    const names:Record<string,string>={"":"模型默认",minimal:"极低",low:"低",medium:"中",high:"高",xhigh:"极高",max:"最高"};
    const groups=new Map<string,Map<string,string>>();
    let active=selected;
    for(const [id,label] of Object.entries(data)){
      const match=String(label).match(/^(.+) \((minimal|low|medium|high|xhigh|max)\)$/i);
      const name=match?.[1]??String(label);
      if(!groups.has(name)) groups.set(name,new Map());
      groups.get(name)!.set(match?.[2]?.toLowerCase()??"",id);
    }
    picker.replaceChildren();
    if(driver === "codex") picker.add(new Option("Codex 默认模型",""));
    if(selected && !Object.hasOwn(data,selected)) picker.add(new Option(selected+"（目录中未找到）",selected));
    const choices=new Map<string,Map<string,string>>();
    for(const [name,levels] of groups){
      const first=levels.get("")??levels.get("low")??Array.from(levels.values())[0]!;
      choices.set(first,levels);
      picker.add(new Option(name,first));
      if([...levels.values()].includes(selected)) active=first;
    }
    picker.value = active;
    function sync(initial:boolean){
      const levels=choices.get(picker.value);
      const last=strength.selectedOptions[0]?.text;
      strength.replaceChildren();
      for(const [level,title] of Object.entries(names)){
        const id=levels?.get(level);
        if(id) strength.add(new Option(title,id,false,initial?id===selected:title===last));
      }
      const visible=strength.length>1;
      strength.parentElement!.hidden=!visible;
      strength.parentElement!.style.display=visible?"grid":"none";
      if(!initial) changed(strength.value||picker.value);
    }
    picker.onchange=()=>sync(false);
    strength.onchange=()=>changed(strength.value);
    sync(true);
    picker.disabled = false;
  }).catch(()=>{
    picker.replaceChildren(new Option((selected || "Codex 默认模型")+"（读取失败）",selected));
  });
  return box;
}
export let desktopDrivers = false;
export function setDesktopDrivers(enabled:boolean) { desktopDrivers = enabled; }

export function driverOptions(current = ""): Record<string,string> {
  if (desktopDrivers) return labels;
  if (current === "@agy" || current === "@codex")
    return {[current]:labels[current]+"（需 Windows 桌面端）"};
  return {};
}

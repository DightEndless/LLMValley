export const slots = {layer:"外搭",hair:"假发",fins:"耳饰",mantle:"背饰"} as const;
export type CustomSlot=keyof typeof slots;
type Row=[string,number,number,number,number,number,number,"mirror"?];
export interface Garment {
  slot:CustomSlot; name:string; color:string; boxes:Row[]; sleeves?:Row[]; drape?:Row[];
}

export type Patterns=Partial<Record<CustomSlot,Garment>>;
export const maxFile=65536;
const size=(text:string)=>new TextEncoder().encode(text).length;
// Each row is one box in the attachment's local frame. No scripts or expressions.
const colors = ['base','light','shade','deep','shine'];
export function validate(value:unknown):Garment {
  if(!value || typeof value!=="object" || Array.isArray(value))throw Error("请提供一件部件的 JSON 对象");
  const p=value as Garment;
  for(const key of Object.keys(p))if(!["name","slot","color","boxes","sleeves","drape"].includes(key))
    throw Error("不支持字段："+key.slice(0,40));
  if(typeof p.name==="string"&&/[\x00-\x1f\x7f]/.test(p.name))throw Error("名称不能有控制字符");

  if (!p || typeof p.name !== 'string' || !p.name.trim() || p.name.length>32 ||
      !['hair','layer','fins','mantle'].includes(p.slot) || typeof p.color!=="string" || !/^#[0-9a-f]{6}$/i.test(p.color) || !Array.isArray(p.boxes) || !p.boxes.length || p.boxes.length>240)
    throw Error('检查部件名称、槽位、主色和方块数（1–240）。');
  for(const key of ['sleeves','drape'] as const){
    if(p[key]!==undefined && (p.slot!=='layer'||!Array.isArray(p[key])||p[key].length>48))
      throw Error('只有服装可带 '+key+'，最多 48 块。');
  }
  for(const group of ["boxes","sleeves","drape"] as const){
    (p[group]??[]).forEach((row,i)=>{
      const fail=(message:string)=>{throw Error(group+" 第 "+(i+1)+" 行："+message)};
      if(!Array.isArray(row) || !(row.length===7 || (row.length===8 && row[7]==="mirror")))
        fail('需要 [颜色,x,y,z,宽,高,深]，第八项只能是 "mirror"。');
      const [color,...values]=row;
      if(typeof color!=="string"||(!colors.includes(color)&&!/^#[0-9a-f]{6}$/i.test(color)))
        fail("请用 deep、shade、base、light、shine 或六位十六进制颜色。");
      if(!values.slice(0,6).every((v,j)=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=24&&(j<3||v>=0.1)))
        fail("坐标应在 -24 到 24，尺寸应在 0.1 到 24，不能用字符串。");
    });
  }
  if(size(JSON.stringify(p))>maxFile)throw Error("单件不能超过 64 KiB");
  return p;
}

export function parsePattern(text:string):Garment {
  if(size(text)>maxFile)throw Error("文件不能超过 64 KiB");
  const json=text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,"$1");
  let value;
  try{value=JSON.parse(json)}catch{throw Error("请粘贴完整 JSON，不含说明文字或注释。")}
  return validate(value);
}
export function patterns(raw:unknown):Patterns {
  if(raw===undefined)return {};
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("自制服饰格式错误");
  const result:Patterns={};
  for(const [slot,value] of Object.entries(raw)){
    if(!Object.hasOwn(slots,slot))throw Error("未知自制槽位");
    const p=validate(value);
    if(slot!==p.slot)throw Error("自制槽位不匹配");
    result[p.slot]=p;
  }
  if(size(JSON.stringify(result))>192*1024)throw Error("整套自制服饰不能超过 192 KiB");
  return result;
}
export function safePatterns(raw:unknown):Patterns {
  try{return patterns(raw)}catch{return {}}
}

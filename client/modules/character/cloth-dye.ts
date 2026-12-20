/** Only everyday cuts have a dye channel. The same palette drives swatches, sleeves and hems. */
export type DyeSlot = "top" | "bottom";
const originals: Record<DyeSlot, Record<string,string>> = {
  top: {
    tshirt:"#f4f5f7", dress:"#5b8e7d", overalls:"#3e6296", hoodie:"#5c7394",
    denim_jacket:"#4b74ad", plaid_shirt:"#b84642", track_jacket:"#263866",
    casual_suit:"#8d95a3", sweater:"#d97b59", cardigan:"#c97b4b",
  },
  bottom: {
    shorts:"#4b6b94", sport_shorts:"#2b3a5c", jeans:"#3e6296",
    cargo_pants:"#a8926e", pants:"#465466", skirt:"#3b4c70",
  },
};

export function originalDye(slot:DyeSlot, id:unknown) {
  const palette=originals[slot];
  return typeof id==="string" && Object.hasOwn(palette,id) ? palette[id] : undefined;
}

export function clothDye(slot:DyeSlot,id:unknown,value:unknown) {
  const original=originalDye(slot,id);
  if (!original) return undefined;
  return typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value) ? value : original;
}

/** Keep the artist's accent colors at the original dye. Tint only explicitly marked fabric. */
export function fabric(slot:DyeSlot,id:string,value:unknown) {
  const original=originalDye(slot,id);
  const color=clothDye(slot,id,value);
  const active=color && color.toLowerCase()!==original;
  const main=color ? parseInt(color.slice(1),16) : 0;
  function tone(authored:number,amount:number) {
    if(!active)return authored;
    const target=amount>0?255:0;
    return [16,8,0].reduce((rgb,shift)=>{
      const v=(main>>shift)&255;
      return rgb | (Math.round(v+(target-v)*Math.abs(amount))<<shift);
    },0);
  }
  return {main,tone};
}

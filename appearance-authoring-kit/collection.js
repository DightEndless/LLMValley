export const looks={
  whale_f:['深海鲸娘','潮汐长发','浪花围裙'],
  noble_m:['典雅艺术家','琥珀长卷','金边燕尾'],
  night_m:['叛逆机车手','麦金乱翘','铆钉翻领'],
  whale_m:['深海执事','深蓝偏分','潮纹礼领'],
  noble_f:['暖橘大小姐','橘蜜侧卷','日葵舞裙'],
  starcat_f:['星云魔术猫','星云双漩','星屑芭蕾'],
  starcat_m:['灿阳魔术猫','日芒碎发','彩牌披风'],
  dragon_f:['白龙少女','雾雪流苏','浮云纱衣'],
  dragon_m:['白龙骑士','银霜剑锋','霜银肩铠'],
  night_f:['暗夜大小姐','曜金双卷','蔷薇夜宴'],
  fox_f:['睡眼黑狐娘','墨眠姬切','黑白书页'],
  fox_m:['科研黑狐郎','午夜乱发','蓝标实验服'],
  moon_f:['月影乐手','月光长卷','星夜琴裙'],
  moon_m:['星月吉他手','夜空碎发','月轨风衣'],
  porcelain_f:['青花仙子','青瓷垂髻','青花水袖'],
  porcelain_m:['青花公子','流云高束','云纹长衫'],
};
export const groups=[
  ['深海 · 暖橘','whale_f','whale_m','noble_f','noble_m'],
  ['星猫 · 白龙','starcat_f','starcat_m','dragon_f','dragon_m'],
  ['暗夜 · 黑狐','night_f','night_m','fox_f','fox_m'],
  ['月影 · 青花','moon_f','moon_m','porcelain_f','porcelain_m'],
  ['首批三人','whale_f','noble_m','night_m']
];

export function initial(id,packs){
  const find=(slot,name)=>{
    const i=packs.findIndex(p=>p.slot===slot&&p.name===name);
    if(i<0)throw Error('缺少部件：'+name);
    return i;
  };
  const [,h,l]=looks[id];
  const hair=find('hair',h),layer=find('layer',l);
  const bare=['whale_m','noble_m','night_m'].includes(id);
  return {hair,layer,hairColor:packs[hair].color,layerColor:packs[layer].color,
    shape:'standard',suit:id,face:'',eyes:id==='moon_m'?'aqua_m':'',mouth:'',
    hat:bare?'':id==='whale_f'?'maid':id,prop:id==='dragon_f'?'cloud':'',
    mantle:id==='dragon_f'?find('mantle','霞羽龙翼'):id==='dragon_m'?find('mantle','霜锋龙翼'):-1,
    fins:id.startsWith('whale_')?find('fins','潮汐耳鳍'):-1};
}

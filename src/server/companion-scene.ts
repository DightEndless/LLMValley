import type {Bot} from "../types.ts";
import {remember} from "../core/memory.ts";

const moments=new Map(Object.entries({
  pat:"摸了摸我的头",touch:"跟我打了个招呼",five:"和我击了个掌",hug:"抱了抱我",
  praise:"夸了我几句",cheer:"给我打气",flower:"送了我一朵花",quilt:"帮我掖好了被子",
  umbrella:"替我撑了一会儿伞",water:"递给我一杯水",wait:"陪我一起等鱼上钩",
  meal:"祝我用餐愉快",wave:"在我打电话时朝我挥了挥手",sit:"在我身边坐了一会儿",
  wipe:"帮我擦了擦汗",night:"跟我道了晚安",tv:"陪我一起看了一会儿电视",cook:"夸我手艺真香"
}));
export function recordMoment(bot:Bot,at:number,key:string){
  const line=moments.get(key);
  if(!line)return false;
  const today=(bot.todayLog??[]).map(s=>s.slice(6)).filter(s=>s.startsWith("玩家") && [...moments.values()].includes(s.slice(2)));
  const basic=["pat","touch","five","hug","praise","cheer"];
  if(today.length>=2 || today.includes("玩家"+line) ||
    (basic.includes(key) && basic.some(k=>today.includes("玩家"+moments.get(k)))))return false;
  remember(bot,at,"玩家"+line,4);
  return true;
}

export function companionScene(bots:Map<string,Bot>,bot:Bot){
  const action=bot.currentAction;
  const rawActivity = bot.asleep ? "sleep"
    : action?.target === "television" && action.type !== "eat" ? "tv"
    : action?.type === "craft" && (action.args?.action === "cook" || action.args?.action === "refill_pantry") ? "cook"
    : action?.type ?? null;
  const alone={activity:rawActivity,peer:null,speaking:false};
  if(bot.asleep || rawActivity==="tv" || rawActivity==="cook")return alone;
  if(action?.type==="fish" && action.target){
    const group=[...bots.values()].filter(b=>!b.asleep && b.position.map===bot.position.map &&
      b.currentAction?.type==="fish" && b.currentAction.target===action.target);
    const other=group[group.indexOf(bot)^1];
    return {...alone,peer:other?.id??null};
  }
  if(action && action.type!=="talk" && action.type!=="idle")return alone;
  for(const speaker of bots.values()){
    const turn=speaker.currentAction;
    if(speaker.asleep || turn?.type!=="talk" || turn.interaction?.kind!=="talk")continue;
    const speaking=speaker.id===bot.id;
    const targets=turn.interaction.recipients;
    if(!speaking && (!targets.includes(bot.id)||action?.type==="talk"))continue;
    const peer=speaking?targets[0]:speaker.id;
    const remote=turn.desc?.includes("远程");
    return {activity:remote?"phone":"talk",peer:peer??null,speaking};
  }
  return action?.type==="talk" && action.desc?.includes("远程")?
    {...alone,activity:"phone",speaking:true}:alone;
}

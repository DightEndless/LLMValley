import { plansFor } from "../core/joint-plans.ts";
import { MAP_LABEL } from "../core/navigation.ts";
import type { GameWorld } from "../core/world.ts";
import type { Bot } from "../types.ts";

const verbs:Record<string,string>={meet:"到场",fish:"垂钓",water:"浇水",harvest:"收获",plant:"播种",buy:"采购",craft:"加工",forage:"采集",eat:"进食",give:"交给",receive:"收下",store:"存箱",take:"取出",delve:"探险"};
export function planJournal(w:GameWorld,b:Bot){
  const who=(id:string)=>w.bots.get(id)?.name??id;
  return {
    goal:b.personalGoal && {...b.personalGoal},
    plans:plansFor(w,b.id,true),
    dates:(w.townLife.sharedActivities??[]).filter(a=>a.participants.includes(b.id)).map(a=>({
      id:a.id,title:a.title,status:a.status,revision:a.revision,start:a.startsAt,end:a.endsAt,
      where:a.fieldWork?.label??MAP_LABEL[a.position.map],
      peers:a.participants.filter(id=>id!==b.id).map(who),
      pending:a.participants.filter(id=>a.responses[id]?.status==="pending").map(who),
      summary:a.outcomeSummary,
      changes:a.history.filter(h=>h.status==="proposed"&&h.startsAt!==undefined).map(h=>h.startsAt!),
      work:a.objectives.filter(o=>o.action!=="meet").map(o=>({
        label:who(o.botId)+" · "+(verbs[o.action]??o.action)+(o.item?" "+o.item:""),
        done:a.fieldWork?.contributions[o.botId]??o.done,count:o.count
      }))
    }))
  };
}
export type PlanJournal=ReturnType<typeof planJournal>;

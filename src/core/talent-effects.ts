import type {World, Farm, FarmMachine, Item, ResearchDomain} from "../types.ts";

type Team = Partial<Pick<World,"bots">>;
export function trained(team:Team, domain:ResearchDomain, id:string, level=3) {
  for(const b of team.bots?.values() ?? []){
    const p=b.research?.[domain];
    if(p && p.level>=level && (p.spec===id || (p.level===5 && p.mastery===id)))return true;
  }
  return false;
}

export function extra(farm:Farm,key:string,count:number,period:number){
  const ledger=farm.talentCarry??={};
  const total=(ledger[key]??0)+count;
  ledger[key]=total%period;
  return Math.floor(total/period);
}

export function cropExtra(team:Team){
  return trained(team,"farming_ranch","crop_artisan") && Math.random()<(trained(team,"farming_ranch","harvest")?0.25:0.10)?1:0;
}

// 工期按整日结算，未满一天的折扣累积到本机下一批，短单只兑现此前攒满的整日，不能透支本批折扣。
export function processBatch(world:Team & Pick<World,"farm"|"day">, machine:FarmMachine,
    job:{output:Item;readyDay:number},food:boolean,auto:boolean){
  const has=(id:string,level=3)=>trained(world,"engineering",id,level);
  if(food && has("batch")) job.output.count+=extra(world.farm,"batch:"+job.output.id,job.output.count,5);
  const discount=(food && has("food_engineer",4)?15:0)+(auto && has("automation_engineer")?(has("speed")?25:10):0);
  if(!discount)return;
  const days=job.readyDay-world.day;
  if(days<=0)return;
  const credit=(machine.timeCredit??0)+days*discount;
  const saved=Math.min(days,Math.max(Math.floor((machine.timeCredit??0)/100),Math.min(days-1,Math.floor(credit/100))));
  job.readyDay-=saved;
  machine.timeCredit=credit-saved*100;
}

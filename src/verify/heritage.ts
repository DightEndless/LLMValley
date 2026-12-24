import {ensureWorldTree} from "../core/world-tree.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {designs} from "../core/heritage.ts";
import {executeTool} from "../agent/tools.ts";
import {ActionPlan,GameWorld} from "../core/world.ts";
import {createTown} from "../core/new-town.ts";
import {serializeWorld,deserializeWorld} from "../core/save.ts";
import {catalogItem,itemStack} from "../data/items.ts";
import {toRenderWorld} from "../render/export-state.ts";

import {commandSharedActivity} from "../core/shared-activities.ts";
import {MINE_ENTRANCE_POS} from "../core/mine.ts";
test("委托与愿望一次交齐，存读档保留题词和来信",()=>{
  const options={agent:async()=>({nextWakeIn:60}),weatherRoller:()=>({type:"sunny" as const,temp:20})};
  const town=createTown({residents:[{name:"鲸",outfitPreset:"whale_f"},{name:"青",outfitPreset:"porcelain_f"}]});
  assert.ok(town.ok);
  const world=new GameWorld(town.world,options);
  const [a,b]=[...world.bots.values()];
  a.wallet=b.wallet=20000000;
  const invite={action:"propose",kind:"expedition",with:[b.name],when:"明天08:00"};
  assert.equal(commandSharedActivity(world,a,{...invite,floor:8}).ok,false);
  const meet=commandSharedActivity(world,a,invite);
  assert.ok(meet.ok,JSON.stringify(meet));
  assert.deepEqual(world.townLife.sharedActivities?.at(-1)?.position,MINE_ENTRANCE_POS);
  assert.equal(world.townLife.sharedActivities?.at(-1)?.kind,"gathering");
  const visit=(bot:typeof a,args:Record<string,unknown>)=>executeTool({world,bot,plan:new ActionPlan(world.time,240)},"visit",args);
  assert.equal(visit(a,{place:"农舍典藏",action:"browse"}).ok,false);
  world.farmUpgrades.push("house_upgrade");
  Object.assign(ensureWorldTree(world),{stage:7,planted:true});
  world.townProjects.springDay=world.day+1;
  assert.equal(visit(a,{place:"万愿之泉",action:"browse"}).ok,false);
  assert.equal(toRenderWorld(world).townProjects.heritage.length,7);
  world.day++;
  assert.ok(visit(a,{place:"万愿之泉",action:"browse"}).ok);
  for(const d of designs){
    const args={place:d.art?"农舍典藏":"万愿之泉",action:"contribute",item:d.name};
    const before=a.wallet+b.wallet;
    if(!d.art){
      assert.equal(visit(b,args).ok,false);
      assert.equal(a.wallet+b.wallet,before);
    }
    world.farm.chest=Object.entries(d.materials).map(([id,n])=>itemStack(catalogItem(id)!,n));
    if(!d.art){
      const chest=structuredClone(world.farm.chest);
      assert.equal(visit(b,{...args,gold:123}).ok,false);
      assert.deepEqual(world.farm.chest,chest);
    }
    const result=visit(a,d.art?{...args,recipient:b.name,text:" 一起看海 "}:{...args,gold:d.cost});
    assert.ok(result.ok,JSON.stringify(result));
    assert.deepEqual(a.position,d.art?{map:"town",x:62,y:32}:{map:"forest",x:38,y:31});
    assert.equal(a.wallet+b.wallet,before-d.cost);
    assert.equal(world.farm.chest.length,0);
    assert.equal(visit(a,args).ok,false);
  }
  const saved=new GameWorld(deserializeWorld(serializeWorld(world)),options);
  assert.deepEqual(saved.townProjects.heritage,world.townProjects.heritage);
  assert.equal(saved.townProjects.heritage!.album.dedication!.text," 一起看海 ");
  assert.equal(saved.townProjects.heritage!.hospital.goldBy![a.id],800000);
  assert.equal(toRenderWorld(saved).townProjects.heritage.length,13);
  assert.equal(saved.townProjects.springDay,world.day);
  assert.equal(saved.mailbox?.filter(m=>m.subject.includes("给泉边的朋友")&&m.day===world.day+1&&m.claimed).length,6);
});

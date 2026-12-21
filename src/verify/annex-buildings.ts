import assert from "node:assert/strict";
import { test } from "node:test";
import { executeTool } from "../agent/tools.ts";
import { deserializeWorld, serializeWorld } from "../core/save.ts";
import { ActionPlan, GameWorld, type WorldOptions } from "../core/world.ts";
import { makeWorld } from "../data/init-world.ts";
import { catalogItem, itemStack } from "../data/items.ts";
import { toRenderWorld } from "../render/export-state.ts";
import { ensureTownProjects, annexDeedForLevel, buildAnnexPlotsForTier } from "../core/town-projects.ts";
import { annexSites } from "../core/annex-sites.ts";
import { isLivestockBuildingTile } from "../core/livestock.ts";
import { isWorkshopShedTile } from "../core/workshop-sheds.ts";

const persona = {
  name: "牧场主",
  background: "热衷在拉拉米山谷养鸡养牛的居民",
  traits: ["细心"],
  speechStyle: "温和",
  likes: ["牛奶"],
  dislikes: ["饿肚子"],
};

const options: WorldOptions = {
  agent: async () => ({ nextWakeIn: 120 }),
  weatherRoller: () => ({ type: "sunny", temp: 18 }),
};

const freshWorld = () => new GameWorld(makeWorld({ botPersona: persona }), options);

const ctxOf = (world: GameWorld) => ({ world, bot: world.bots.get("bot_1")!, plan: new ActionPlan(world.time, 240) });
test("北方新田：跨图选址、负坐标、畜舍分开照料、工坊及存档",()=>{
  const world=freshWorld(), bot=ctxOf(world).bot;
  bot.wallet=35000;
  bot.bag=[itemStack(catalogItem("wood")!,700),itemStack(catalogItem("stone")!,300),
    itemStack(catalogItem("iron_bar")!,3),itemStack(catalogItem("gear_assembly")!,1)];
  const run=(name:string,args:Record<string,unknown>)=>executeTool(ctxOf(world),name,args);
  const build=(item:string,x?:number,y?:number)=>run("visit",{place:"木木木匠铺",action:"build",item,site_map:"north_annex",x,y});
  const check=(r:ReturnType<typeof run>)=>assert.ok(r.ok,JSON.stringify(r));
  assert.ok(!build("coop").ok);
  ensureTownProjects(world).farmAnnexLevel=7;
  for(let n=1;n<=7;n++)world.farm.plots.push(...buildAnnexPlotsForTier(annexDeedForLevel(n)));
  const plots=world.farm.plots.filter(p=>p.map==="north_annex");
  plots[0]!.tilled=true;
  assert.ok(!build("coop",4,4).ok);
  assert.ok(!build("workshop",13,4).ok);
  assert.ok(!build("barn",15,-5).ok);
  assert.equal(bot.wallet,35000);
  check(run("till",{action:"clear",area:"北方新田",count:1}));
  assert.equal(world.farm.plots.filter(p=>p.map==="north_annex").length,560);
  check(run("visit",{place:"木木木匠铺",action:"build",item:"coop"}));
  check(build("coop",4,-5));
  assert.ok(!build("workshop",4,-2).ok);
  check(build("barn",15,4));
  check(build("workshop",26,4));
  assert.equal(isLivestockBuildingTile(world,4,-5),false);
  assert.equal(isWorkshopShedTile(world,26,4),false);
  assert.equal(annexSites(world.farm).occupied.size,74);
  check(run("till",{area:"北方新田",count:8}));
  assert.ok(!plots.some(p=>p.tilled&&annexSites(world.farm).occupied.has(p.x+","+p.y)));
  for(const building_id of ["coop_1","coop_2"])check(run("visit",{place:"玛茜牧场",action:"buy",item:"小母鸡",building_id}));
  check(run("visit",{place:"鸡舍",action:"contribute",building_id:"coop_2"}));
  assert.equal(bot.position.map,"north_annex");
  assert.deepEqual(world.farm.animals!.map(a=>a.fedToday),[false,true]);
  check(run("visit",{place:"鸡舍",action:"browse"}));
  assert.equal(bot.position.map,"north_annex");
  check(run("visit",{place:"鸡舍",action:"contribute",building_id:"coop_1"}));
  assert.equal(bot.position.map,"farm");
  assert.ok(!run("craft",{action:"make",item:"织布机",location:"workshop",zone:"shed_99"}).ok);
  check(run("craft",{action:"make",item:"织布机",location:"workshop",zone:"shed_1"}));
  assert.equal(bot.position.map,"north_annex");
  const saved=deserializeWorld(serializeWorld(world));
  assert.equal(saved.farm.workshopSheds![0]!.map,"north_annex");
  assert.equal(saved.farm.livestockBuildings![1]!.map,"north_annex");
  const snap=toRenderWorld(world);
  assert.equal(snap.buildings.filter(b=>b.map==="north_annex").length,2);
  assert.equal(snap.machines[0]!.shedId,"shed_1");
});

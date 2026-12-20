import assert from 'node:assert/strict';
import test from 'node:test';
import { cropById } from '../data/game-data.ts';
import { makeWorld } from '../data/init-world.ts';
import { ActionPlan, GameWorld } from '../core/world.ts';
import { executeTool } from '../agent/tools.ts';
import { formatFarm } from '../agent/context.ts';
import { npcNearby } from '../core/npcs.ts';
import { withinWalkingSteps } from '../core/navigation.ts';
import { INTERIORS, interiorGuest } from '../data/interiors.ts';
import { BOOKS } from '../data/town-life.ts';
import { recipesByTeacher } from '../core/culinary.ts';
import { itemStack, catalogItem } from '../data/items.ts';
import type { ToolCtx } from '../agent/tools.ts';
import type { AgentRunner } from '../core/world.ts';

function setup(agent: AgentRunner = async () => ({})) {
  const raw = makeWorld({botPersona: {name:'验收',background:'',traits:[],speechStyle:'',likes:[],dislikes:[]}});
  raw.queue = [];
  const world = new GameWorld(raw, {agent});
  const bot = world.bots.get('bot_1')!;
  bot.energy = 100;
  return {world, bot};
}
const ctx = ({world,bot}: ReturnType<typeof setup>): ToolCtx => ({world,bot,plan:new ActionPlan(world.time,240)});

test('所有三位导师基础菜均在 0/5 好感拒绝、6 好感允许确认并消耗底料', () => {
  for (const [teacher,place] of [['npc_02','麦金百货'],['npc_12','红砖酒馆'],['npc_13','红砖酒馆']] as const) {
    for (const recipe of recipesByTeacher(teacher).filter(r => r.tier === 'basic')) {
      const state = setup();
      const npc = state.world.npcs.get(teacher)!;
      const ingredientId = recipe.teachIngredientIds![0]!;
      if (ingredientId === 'coffee_bean') {
        const crop = cropById(ingredientId)!;
        assert.ok(crop);
        state.bot.bag = [{id:crop.id,name:crop.name,kind:'crop',count:1}];
      } else {
        const ingredient = catalogItem(ingredientId);
        assert.ok(ingredient,ingredientId);
        state.bot.bag = [itemStack(ingredient,1)];
      }
      for (const score of [0,5]) {
        npc.friendship[state.bot.id] = score;
        const c = ctx(state);
        const result = executeTool(c,'visit',{place, action:'learn',item:recipe.name,confirm:true});
        assert.equal(result.ok,false,recipe.name);
        assert.match(String(result.error),/好感达到 6/);
        assert.equal(state.bot.bag[0]!.count,1);
        assert.equal(c.plan.actions.length,0);
        assert.ok(!state.bot.learnedRecipes?.includes(recipe.id));
      }
      npc.friendship[state.bot.id] = 6;
      const prompt = executeTool(ctx(state),'visit',{place,action:'learn',item:recipe.name});
      assert.equal(prompt.ok,true,String(prompt.error));
      assert.equal(state.bot.bag[0]!.count,1);
      assert.ok(!state.bot.learnedRecipes?.includes(recipe.id));
      const result = executeTool(ctx(state),'visit',{place,action:'learn',item:recipe.name,confirm:true});
      assert.equal(result.ok,true,String(result.error));
      assert.ok(state.bot.learnedRecipes?.includes(recipe.id));
      assert.ok(state.bot.bag.some(i => i.id === recipe.id));
      assert.ok(!state.bot.bag.some(i => i.id === ingredientId && i.count > 0));
    }
  }
});

test('同酒馆超过四步也能 talk/give；不同室内及外出 NPC 不可交谈', () => {
  const state = setup();
  const {world,bot} = state;
  const npc = world.npcs.get('npc_06')!;
  bot.position = {map:'in_shop_tavern',x:2,y:6};
  npc.currentAction = undefined;
  npc.position = {map:'in_shop_tavern',x:14,y:6};
  npc.away = undefined;
  assert.equal(withinWalkingSteps(bot.position,npc.position,4),false);
  assert.equal(npcNearby(npc,bot.position,world.time),true);
  assert.equal(executeTool(ctx(state),'talk',{to:[npc.id],text:'同屋打个招呼'}).ok,true);
  bot.bag = [{id:'bread',name:'面包',kind:'food',count:1}];
  assert.equal(executeTool(ctx(state),'give',{to:npc.id,item:'面包'}).ok,true);
  assert.match(world.recentDialogues.at(-2)!.text,/送出一份面包/);
  assert.equal(world.recentDialogues.at(-2)!.fromId,bot.id);
  assert.equal(world.recentDialogues.at(-1)!.fromId,npc.id);
  bot.position = interiorGuest(INTERIORS.in_library);
  assert.equal(npcNearby(npc,bot.position,world.time),false);
  assert.equal(executeTool(ctx(state),'talk',{to:[npc.id]}).ok,false);
  bot.position = {...npc.position};
  npc.away = {reason:'出海',returnDay:world.day+1};
  assert.equal(npcNearby(npc,bot.position,world.time),false);
});

test('图书馆书名/id 参数实际阅读后，browse/read 书目按居民区分已读状态', async () => {
  let itemToRead = '';
  const state = setup(async (bot,world,plan) => {
    const result = executeTool({world,bot,plan},'visit',{place:'图书馆',action:'read',item:itemToRead});
    assert.equal(result.ok,true,String(result.error));
    return {nextWakeIn:60};
  });
  const {world,bot} = state;
  bot.position = interiorGuest(INTERIORS.in_library);
  for (const action of ['browse','read']) {
    const result = executeTool(ctx(state),'visit',{place:'图书馆',action});
    assert.equal(result.ok,true,String(result.error));
    assert.ok((result.books as Array<{已读:boolean}>).every(b => b.已读 === false));
    assert.match(String(result.选书参数),/action="read", item="书名或书目 id"/);
  }
  for (const item of [BOOKS[0]!.title,BOOKS[1]!.id]) {
    itemToRead = item;
    await world.thinkFor(bot.id);
    const end = bot.nextWakeAt! - 60;
    while(world.nextStepAt !== undefined && world.nextStepAt <= end) await world.step();
  }
  const result = executeTool(ctx(state),'visit',{place:'图书馆',action:'browse'});
  assert.deepEqual((result.books as Array<{已读:boolean}>).map(b => b.已读),BOOKS.map((_,i) => i < 2));
});

test('农田总数与空地、生长中、成熟的子集统一，待浇为种植格的独立统计', () => {
  const {world} = setup();
  world.farm.plots = [
    {id:'a',area:'north_field',x:20,y:12,tilled:true,wateredToday:false},
    {id:'b',area:'north_field',x:21,y:12,tilled:true,wateredToday:false,crop:{id:'parsnip',plantedAt:0,stage:1,daysWatered:1}},
    {id:'c',area:'north_field',x:22,y:12,tilled:true,wateredToday:true,crop:{id:'parsnip',plantedAt:0,stage:4,daysWatered:4}},
    {id:'d',area:'north_field',x:23,y:12,tilled:false,wateredToday:false},
  ];
  assert.match(formatFarm(world),/已开垦 3 格（空地 1 \/ 生长中 1 \/ 成熟 1 \/ 今日待浇 1）/);
  assert.doesNotMatch(formatFarm(world),/格空着/);
});

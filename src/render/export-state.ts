import { playing, channels } from "../core/television.ts";
import { planJournal, type PlanJournal } from "./plan-journal.ts";
import { profile } from "../core/growth.ts";
import { FARM_W, FARM_H, FARM_BUILDINGS, TREES, FIELD_BOUNDS } from "../data/farm-map.ts";
import { isWalkableCell } from "../core/navigation.ts";
import { pendingActions, renderPose } from "./action-timeline.ts";
export { FARM_W, FARM_H, FIELD_BOUNDS } from "../data/farm-map.ts";

// ============================================================
// 渲染状态导出 —— 把游戏世界压成前端能画的最小数据
//
// 原则：前端不做游戏逻辑，只画。
// 所以这里要「算好再给」：stage 转成 0-4、位置转成 tile 坐标、活动转成人话。
// ============================================================

import type { GameWorld } from "../core/world.ts";
import { projectResources } from "../core/resource-timeline.ts";
import { sharedActivitiesFor } from "../core/shared-activities.ts";
import { calendarSnapshot, type CalendarSnapshot } from "../core/calendar.ts";
import {fieldGuide,dreamGuide} from "../core/mine-fauna.ts";
import { compendiumEntryName, compendiumSummary } from "../core/compendium.ts";
import { livestockBuildingsOf, livestockSummary } from "../core/livestock.ts";
import { FARM_GREENHOUSE_BUILDING } from "../core/greenhouse.ts";
import { activeCommissions, availableMail, unclaimedMailCount, unreadMailCount } from "../core/mailbox.ts";
import { researchSummary } from "../core/research.ts";
import { automationSummary } from "../core/automation.ts";
import { product } from "../core/production-line.ts";
import { machineLabel } from "../core/crafting.ts";
import { heritageList,springOpen } from "../core/heritage.ts";
import { townProjectsSummary } from "../core/town-projects.ts";
import { PUBLIC_TREASURY_OWNER, publicTreasuryBalance } from "../core/public-treasury.ts";
import { catalogItem } from "../data/items.ts";
import { bagUsage, bagCapacity, chestCapacity, itemSellPrice } from "../core/inventory.ts";
import type { Bot, FarmMachine, Housing, MapId, MineCombatReport, NpcState, Plot, PublicTreasuryEntry, RecentDialogue, ShippingReport, TownLife, TownProfile } from "../types.ts";
import { npcPose, recordSeenNpcFormB, resolveNpcAppearance } from "../core/npcs.ts";
import { npcSlotsForDay } from "../data/npcs.ts";
import { MINUTES_PER_DAY } from "../types.ts";
import { botHousing, TOWN_PROJECT_AUTHOR } from "../data/town-life.ts";
import { landmarkCatalog, noticeRequirements } from "../core/town-life.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";
import { cropById, itemDisplayName } from "../data/game-data.ts";
import { harvestForecast } from "../core/crop-forecast.ts";
import { ensureWorldTree, WORLD_TREE_MONSTERS } from "../core/world-tree.ts";
import { dreamBlessings, dreamOptions } from "../core/tree-dream.ts";

export interface RenderPlot {
  id: string;
  map?: string;
  area: string;
  x: number;
  y: number;
  tilled: boolean;
  watered: boolean;
  fertilizer?: string;
  crop?: { id: string; name?: string; stage: number; ready: boolean; forecast?:string };
}

export interface RenderBot {
  wildlife?: import("../types.ts").Bot["wildlife"];
  id: string;
  name: string;
  x: number;
  y: number;
  /**
   * ★ bot 在哪张地图上。
   *   地图坐标范围互相重叠，光看 x,y 无法判断场景。
   */
  map: MapId;
  facing: "down" | "up" | "left" | "right";
  moving: boolean;
  energy: number;
  hunger: number;
  hp: number;
  wallet: number;
  housing: Housing["kind"];
  homeAssignment: Housing;
  relationships: Array<{ id: string; name: string; affinity: number; familiarity: number; lastMetAt?: number }>;
  speech?: { at: number; text: string; toName: string };
  activity: string;
  bag: Array<{ id: string; name: string; count: number; kind: string; quality?: number; subtotal?: number; nonSellable?: boolean }>;
  bagCapacity: number;
  bagSlots?:number;
  growth?: Array<Pick<import("../core/growth.ts").Moment,"day"|"kind"|"topic"|"text"|"end">>;
  diary: Array<Pick<Bot["diary"][number], "day" | "text">>;
  planJournal?: PlanJournal;
  commitments: Array<Pick<Bot["commitments"][number], "id" | "withName" | "text" | "dueDay" | "done">>;
  /**
   * 角色外观（前端定义结构，后端原样透传）。
   * 前端按 appearance.body 决定用 3D 体素人形 / 虎鲸 / 螃蟹渲染。
   */
  appearance?: Record<string, unknown>;
  /** 性别标签（male/female/machine），纯标签不影响外观 */
  gender?: "male" | "female" | "machine";
  /** 当前及待执行动作时间线（供前端 60 FPS 平滑插值走路与干活） */
  timeline?: Array<{
    type: string;
    target?: string;
    itemId?: string;
    startedAt: number;
    until: number;
    desc?: string;
    path?: Array<{ map: string; x: number; y: number; at: number }>;
    tiles?: Array<{ x: number; y: number; at: number; map?: string }>;
  }>;
  /** 最近一次矿洞探险的结构化战况与播片步骤（供前端矿洞程序化自动播片使用） */
  minePlayback?: MineCombatReport;
  mineRescue?:{time:number;helper:string};
  mineLog?:{day:number;time:number;summary:string;note?:string;rounds?:string[]}[];
  dreamLog?: {day:number;text:string}[];
  dreamNotes?: NonNullable<import("../types.ts").WorldTreeState["dreamJournals"]>[string];
  dreamRoute?:Bot["dreamRoute"];
  /** 正在进行中的单人矿洞/世界树探险（供前端实时围观与时钟同步） */
  liveMine?: { startedAt: number; until: number; report: MineCombatReport };
  research?: ReturnType<typeof researchSummary>;
}

export interface RenderNpc extends Pick<RenderBot, "id" | "name" | "map" | "x" | "y" | "facing" | "moving" | "activity" | "timeline"> {
  deliveryCollected?: boolean;
  role: string;
  servicePlace?: string;
  ageGroup: NpcState["ageGroup"];
  gender: NpcState["gender"];
  appearance: NpcState["appearance"];
  speech?: NpcState["lastSpeech"];
  away?: { reason: string; returnsInDays: number };
}

import {mineRooms} from "../core/shallow.ts";
export interface RenderWorld {
  worldTreeDream?: {
    day: number;
    stage: number;
    active: boolean;
    entered: string[];
    cleared: string[];
    residents: Array<{ id: string; name: string; step: number; position?: string; shield: number; blessings: string[]; relics: string[]; choices: Array<{ key: string; label: string }> }>;
  };
  meteor?:{day:number;time:number};
  dreamRooms?:ReturnType<typeof dreamRooms>;
  dreamBattles?:(import("../core/tree-dream.ts").DreamBattle & {enemyName?:string})[];
  mineRooms?:ReturnType<typeof mineRooms>;
  television?:{title:string;channel:string;station:string;body:string;icon?:string;forecast?:string;viewers:string[];until:number};
  townProfile?: TownProfile;
  time: number;
  day: number;
  season: string;
  calendar: CalendarSnapshot;
  weather: { type: string; temp: number };
  mapW: number;
  mapH: number;
  plots: RenderPlot[];
  bots: RenderBot[];
  thinkingBots: string[];
  npcs: RenderNpc[];
  seenNpcForms: string[];
  chest: Array<{ id: string; name: string; count: number; kind: string; quality?: number }>;
  chestCapacity: number;
  machines: (FarmMachine & { lineText?: string })[];
  workshopSheds: Array<{ map?: "farm" | "north_annex"; id: string; name: string; x: number; y: number; w: number; h: number }>;
  sprinklers: Record<string, { basic: number; quality: number }>;
  fruitTrees: Array<{
    id: string;
    kind: string;
    name: string;
    x: number;
    y: number;
    mature: boolean;
    ageProgress: number;
    growthDays: number;
    readyFruit: number;
    fertilizer?: string;
  }>;
  farmObstacles: Array<{
    id: string;
    kind: "tree" | "rock";
    x: number;
    y: number;
    species?: "pine" | "oak";
    stage?: number;
    seed?: number;
  }>;
  livestock: ReturnType<typeof livestockSummary>;
  compendium: ReturnType<typeof compendiumSummary> & { fauna:Array<ReturnType<typeof fieldGuide>[number]|ReturnType<typeof dreamGuide>[number]>; discovered: string[]; discoveredItems: Array<{ id: string; name: string }> };
  mailbox: { unread: number; unclaimed: number; recent: ReturnType<typeof availableMail> };
  dailyCommissions: ReturnType<typeof activeCommissions>;
  townProjects: ReturnType<typeof townProjectsSummary> & {heritage:ReturnType<typeof heritageList>};
  automation: ReturnType<typeof automationSummary>;
  publicTreasury: number;
  publicLedger: PublicTreasuryEntry[];
  shippingBin: Array<{ id: string; name: string; count: number; kind: string; subtotal: number; quality?: number; ownerId?: string; isPublic?: boolean }>;
  lastShippingReport?: ShippingReport;
  townLife: TownLife & { landmarks: typeof landmarkCatalog };
  board?: {
    id: string; title: string; desc: string;
    requirements: Array<{ item: string; itemId?: string; itemKind?: string; need: number; have: number }>;
    completedCount: number;
    projects: Array<{ id: string; title: string; requirements: Array<{ item: string; itemId?: string; itemKind?: string; need: number; have: number }> }>;
  };
  recentDialogues: RecentDialogue[];
  resourceNodes: Array<{ id: string; map: "forest" | "mountain"; available: boolean }>;
  farmUpgrades: string[];
  buildings: Array<{
    map?: "farm" | "north_annex";
    id: string;
    type: string;
    x: number;
    y: number;
    w: number;
    h: number;
    level?: number;
    residents?: Array<{ kind: string; name: string }>;
  }>;
  trees: Array<{ x: number; y: number; seed: number }>;
  fieldBounds: Array<{ x: number; y: number; w: number; h: number }>;
}

// ---------- 活动转人话 ----------

function activityLabel(bot: Bot, asleep: boolean): string {
  const a = bot.currentAction;
  if(a?.target==="farm_tree" && a.type==="forage")return "砍树";
  if(playing(a) && a?.type==="idle")return "看电视";
  if (!a) {
    if (asleep) return "睡着";
    return "";
  }
  const map: Record<string, string> = {
    till: "开垦",
    plant: "播种",
    water: "浇水",
    harvest: "收获",
    fish: "钓鱼",
    forage: "采集",
    mine: "挖矿",
    craft: "制作",
    livestock: "照料畜牧",
    store: "存物",
    take: "取物",
    ship: "出货",
    go: "走路",
    talk: "说话",
    landmark: "拜访地标",
    shop: "买卖",
    eat: "吃东西",
    sleep: "睡觉",
  };
  if(a.type==="leisure")return a.desc?.split(" · ")[0] || a.target || "休闲";
  if(a.target==="outing_beach")return "赶海";
  if(a.target==="outing_forest")return "探林";
  if(a.target==="outing_mountain")return "山野寻矿";
  return map[a.type] ?? a.type;
}

import {district,field,itinerary} from "../core/expedition-map.ts";
export function dreamRooms(world:GameWorld) {
  const tree=ensureWorldTree(world),day=tree.dream;
  const run=day?.day===world.day?day.run:undefined;
  if(!run)return [];
  const players=Object.entries(run.players);
  const entry="树洞入口";
  const location=(p:typeof run.players[string])=>p.waiting??p.position??entry;
  const known=new Set([entry,...run.visited??[],...run.cleared,...players.map(([,p])=>location(p))]);
  const rows=[[entry],...run.paths.map(row=>row.map(r=>r.name).filter(n=>known.has(n)))];
  const site=(name:string)=>"dream:"+day!.day+":"+name;
  const layers=[[entry],...run.paths.map(row=>row.map(r=>r.name))];
  const map=district(ensureWorldTree(world).dreamSeed??0,world.day,site(entry),
    layers.flatMap((row,i)=>row.map(n=>({id:site(n),links:(layers[i+1]??[]).map(site)}))));
  const visible=new Set([...known].map(site));
  const walk=(id:string,p:typeof run.players[string])=>{
    const queued=world.queue.find(e=>e.type==="action_done"&&e.bot===id&&e.action.args?.action==="dream"&&!e.action.interrupted&&e.action.startedAt<=world.time&&world.time<e.at);
    const action=queued?.type==="action_done"?queued.action:world.bots.get(id)?.currentAction;
    const args=action?.args;
    const key=args?.action==="dream"&&!action?.interrupted?String(args.key):"";
    const parts=key.replace(/:(?:train|take):\d+$|:pass$/,"").split(":");
    const blessing=parts.indexOf("blessing");
    const index=Number(blessing<0?parts.at(-1):parts[blessing+2]);
    const dest=parts[1]===String(p.step)?run.paths[p.step]?.[index]?.name:undefined;
    const track=itinerary(map,site(location(p)),id,action?.startedAt??world.time,action?.until??world.time,dest?site(dest):undefined);
    if(track.landing)track.landing.act=p.step>=5?"树冠":p.step>=2?"树心":"根窟";
    return track;
  }
  return rows.flatMap((row,i)=>row.map(name=>({
    field:field(map,site(name),visible),
    site:site(name),name,zone:"dream" as const,act:i>5?"树冠":i>2?"树心":"根窟",
    ...(name==="无影园丁"?{gardenerByResident:Object.fromEntries(players.map(([id])=>{
      const facts=tree.dreamFacts?.[id]??[];
      return [id,facts.includes("shadow_returned")?"returned":facts.some(f=>f.startsWith("shadow_loan:"))?"loan":"lost"];
    }))}:{}),
    links:[...rows[i-1]??[],...rows[i+1]??[]].map(site),
    unknown:0,stage:0 as const,remaining:0,capacity:0,trapped:false,cleared:run.cleared.includes(name),
    people:players.filter(([,p])=>location(p)===name).map(([id,p])=>({
      id,journey:walk(id,p),preview:world.expeditionViews.get(id),hp:world.bots.get(id)?.hp??0,weapon:p.weapon,leaving:false,choice:p.waiting?"wait":"",
      label:[world.bots.get(id)?.name,p.weapon,p.waiting?"等待同伴":"","梦露 "+p.dew,"护盾 "+p.shield,
        dreamBlessings(p).join("、"),p.relics.join("、")].filter(Boolean).join(" · ")
    }))
  })));
}

export function toRenderWorld(world: GameWorld): RenderWorld {
  const tree = ensureWorldTree(world);
  const dream = tree.dream?.day === world.day ? tree.dream : undefined;
  const dreamResidents = dream?.run ? Object.entries(dream.run.players).map(([id, p]) => {
    const bot = world.bots.get(id);
    return {
      id, name: bot?.name ?? id, step: p.step, ...(p.position ? { position: p.position } : {}),
      shield: p.shield, blessings: dreamBlessings(p), relics: p.relics ?? [],
      choices: bot ? dreamOptions(world, bot) : [],
    };
  }) : [];
  const watchers=[...world.bots.values()].filter(b=>playing(b.currentAction,world.time));
  const program=playing(watchers[0]?.currentAction,world.time);
  const resources = projectResources(world);
  const plots: RenderPlot[] = resources.plots.map((p: Plot) => {
    const base: RenderPlot = {
      id: p.id,
      ...(p.map ? { map: p.map } : {}),
      area: p.area,
      x: p.x,
      y: p.y,
      tilled: p.tilled,
      watered: p.wateredToday,
      ...(p.fertilizer && world.day <= p.fertilizer.expiresDay ? { fertilizer: p.fertilizer.kind } : {}),
    };
    if (p.crop) {
      const ready = p.crop.stage >= 4;
      base.crop = { id: p.crop.id, name: cropById(p.crop.id)?.name, stage: p.crop.stage, ready,
        forecast: ready ? undefined : harvestForecast(world,p.crop.id,p) };
    }
    return base;
  });

  const allPending = pendingActions(world);
  // Reservations remove the whole batch immediately. Project only unfinished
  // targets back into the spectator view, including the approach walk.
  type Obstacle = RenderWorld["farmObstacles"][number];
  const standing:Obstacle[] = [...world.farm.obstacles ?? []];
  const cutting = new Map<string,Obstacle>();
  for(const action of allPending){
    if(action.target!=="farm_tree" && action.target!=="farm_rock")continue;
    const batch=action.args?.clearing as {obstacle:Obstacle;end:number}[]|undefined;
    if(!batch)continue;
    const pending=batch.filter(o=>action.startedAt+o.end>world.time);
    for(const item of pending)standing.push(item.obstacle);
    if(action.startedAt<=world.time && pending.length)cutting.set(action.botId,pending[0]!.obstacle);
  }
  const botName = (id: string) => world.bots.get(id)?.name ?? id;
  const dialogues = world.townLife.threads.flatMap((thread) => thread.turns.map((turn) => ({
    turn, threadId:thread.id, toIds: thread.participants.filter((id) => id !== turn.speakerId),
  }))).sort((a, b) => a.turn.at - b.turn.at);
  const botDialogues = dialogues.map(({ turn, toIds, threadId }) => ({
    threadId,
    at: turn.at, text: turn.text, map: turn.map, fromId: turn.speakerId, fromName: botName(turn.speakerId),
    ...(turn.remote && { remote: true }),
    toId: toIds[0]!, toIds, toName: toIds.map(botName).join("、"),
  }));
  const recentDialogues = [...botDialogues, ...world.recentDialogues].sort((a, b) => a.at - b.at);
  const openNotices = world.townLife.notices.filter((n) => n.completedAt === undefined);
  const featured = openNotices.at(-1);
  const completedCount = world.townLife.completedNotices;
  const bots = [...world.bots.values()].map((b): RenderBot => {
    const visible = resources.bots.get(b.id)!;
    const pose = renderPose(world, b);
    const target=cutting.get(b.id);
    if(target){
      const sides=[[-1,0,"right"],[1,0,"left"],[0,1,"up"],[0,-1,"down"]] as const;
      const cells=sides.map(([dx,dy,facing])=>({map:"farm" as const,x:target.x+dx,y:target.y+dy,facing}))
        .filter(p=>isWalkableCell(p)&&!standing.some(o=>o.x===p.x&&o.y===p.y));
      const dist=(p:{x:number;y:number})=>Math.hypot(p.x-pose.x,p.y-pose.y);
      const spot=cells.sort((a,b)=>dist(a)-dist(b))[0];
      if(spot)Object.assign(pose,spot);
    }
    const timeline = allPending
      .filter((a) => a.botId === b.id)
      .sort((a, c) => a.startedAt - c.startedAt)
      .map((a) => {
        const dur = Math.max(0.01, a.until - a.startedAt);
        const rawPath = a.path;
        const path =
          rawPath && rawPath.length > 0
            ? rawPath.map((pt, idx) => ({
                map: pt.map,
                x: pt.x,
                y: pt.y,
                at:
                  "at" in pt && typeof pt.at === "number"
                    ? pt.at
                    : a.startedAt + (rawPath.length > 1 ? (idx / (rawPath.length - 1)) * dur : 0),
              }))
            : undefined;
        const workTiles = a.args?.workTiles ?? (a.type === "water" ? a.args?.waterTiles : undefined);
        return {
          type: a.type,
          ...(playing(a) ? {target:"television"} : a.target ? {target:a.target} : {}),
          ...(a.type === "eat" && typeof a.args?.itemId === "string" ? { itemId: a.args.itemId } : {}),
          startedAt: a.startedAt,
          until: a.until,
          ...(a.desc ? { desc: a.desc } : {}),
          ...(path ? { path } : {}),
          ...(Array.isArray(workTiles) ? {
            tiles: (workTiles as Array<{x:number;y:number;map:string}>).map(({ x, y, map }, i, ps) => ({
              x, y, map, at: a.startedAt + i * dur / ps.length,
            })),
          } : {}),
        };
      });
    const speech = botDialogues.findLast((line) => line.fromId === b.id && world.time - line.at <= 25);
    const relationships: RenderBot["relationships"] = [
      ...[...b.relationships].map(([id, affinity]) => {
        const shared = dialogues.filter(({ turn, toIds }) =>
          (turn.speakerId === b.id && toIds.includes(id)) || (turn.speakerId === id && toIds.includes(b.id)));
        return { id, name: botName(id), affinity, familiarity: shared.length,
          ...(shared.length ? { lastMetAt: shared.at(-1)!.turn.at } : {}) };
      }),
      ...[...world.npcs.values()]
        .filter((npc) => (npc.friendship[b.id] ?? 0) > 0 || (npc.memoryCounters[b.id]?.visitCount ?? 0) > 0)
        .map((npc) => {
          const affinity = Math.round(npc.friendship[b.id] ?? 0);
          const mem = npc.memoryCounters[b.id];
          const familiarity = mem?.visitCount ?? (affinity > 0 ? 1 : 0);
          return {
            id: npc.id,
            name: npc.name,
            affinity,
            familiarity,
            ...(mem?.encounter?.startedAt !== undefined ? { lastMetAt: mem.encounter.startedAt } : {}),
          };
        }),
    ];
    return {
      id: b.id,
      name: b.name,
      ...pose,
      energy: Math.round(visible.energy),
      hunger: Math.round(visible.hunger),
      hp: Math.round(visible.hp),
      wallet: Math.round(visible.wallet),
      housing: botHousing(b).kind,
      homeAssignment: botHousing(b),
      relationships,
      ...(speech ? { speech: { at: speech.at, text: speech.text, toName: speech.toName } } : {}),
      activity: activityLabel(b, world.viewOrigin(b).asleep),
      ...(b.wildlife?.day===world.day&&world.time-b.wildlife.at<10?{wildlife:b.wildlife}:{}),
      bag: visible.bag.map((i) => ({
        id: i.id,
        name: itemDisplayName(i),
        ...(i.nonSellable||catalogItem(i.id,i.kind)?.nonSellable?{nonSellable:true}:{subtotal:itemSellPrice(i)*i.count}),
        count: i.count,
        kind: i.kind,
        ...(i.quality ? { quality: i.quality } : {}),
      })),
      bagCapacity: bagCapacity(b),
      bagSlots:b.materialPouch?bagUsage(visible.bag,true).slots:undefined,
      growth: profile(b,world.day).map(({day,kind,topic,text,end})=>({day,kind,topic,text,end})),
      diary: b.diary.slice(-5).map(({ day, text }) => ({ day, text })),
      planJournal:planJournal(world,b),
      commitments: b.commitments.map(({ id, withName, text, dueDay, done }) => ({ id, withName, text, dueDay, done })),
      appearance: b.appearance,
      gender: b.persona.gender ?? "female",
      ...(timeline.length > 0 ? { timeline } : {}),
      ...(b.lastMineReport ? { minePlayback: b.lastMineReport } : {}),
      dreamRoute:b.dreamRoute,
      mineLog:world.townLife.shallow?.miners[b.id]?.log,
      dreamLog:tree.dreamLogs?.[b.id],
      dreamNotes:tree.dreamJournals?.[b.id]?.filter(e=>e.text)
        .filter((entry,index,notes)=>entry.bookmarked || index>=notes.length-60),
      mineRescue:world.townLife.shallow?.miners[b.id]?.rescue,
      ...((() => {
        const cur = b.currentAction;
        const pre = cur?.args?._preResolved as { report?: MineCombatReport } | undefined;
        if (cur && !cur.interrupted && pre?.report && (cur.args?.tower !== "world_tree" || pre.report.zone.startsWith("世界树·")) && world.time >= cur.startedAt && world.time < cur.until) {
          return { liveMine: { startedAt: cur.startedAt, until: cur.until, report: pre.report } };
        }
        return {};
      })()),
      research: researchSummary(world, b),
    };
  });
  const npcs = [...world.npcs.values()].map((npc): RenderNpc => {
    const { id, name, role, activity, away, ageGroup, gender, currentAction, lastSpeech } = npc;
    const pose = npcPose(npc, world.time);
    const pickup = id==="npc_01" && !away && world.season==="spring"
      ? npcSlotsForDay(npc,world.weather.type,world.day,false,world.season,world.townProfile?.initialSeason)
          .find(slot=>slot.activity.includes("抱回春耕种子包裹")) : undefined;
    const resolved = resolveNpcAppearance(world, npc, pose.map);
    if (resolved.isFormB && bots.some((b) => b.map === pose.map)) {
      recordSeenNpcFormB(world, npc.id);
    }
    return {
      id, name, role, servicePlace: npc.workplace.place, activity, ageGroup, gender, appearance: resolved.appearance, ...pose,
      ...(pickup && world.time%MINUTES_PER_DAY>=pickup.from ? {deliveryCollected:true} : {}),
      ...(away ? { away: { reason: away.reason, returnsInDays: Math.max(1, away.returnDay - world.day) } } : {}),
      ...(lastSpeech && world.time - lastSpeech.at <= 25 ? { speech: lastSpeech } : {}),
      ...(currentAction && world.time < currentAction.until ? { timeline: [{
        type: currentAction.type, startedAt: currentAction.startedAt, until: currentAction.until,
        desc: currentAction.desc, path: currentAction.path,
      }] } : {}),
    };
  });

  return {
    ...(world.townProfile ? { townProfile: {
      name: world.townProfile.name,
      initialSeason: world.townProfile.initialSeason,
      economy: world.townProfile.economy,
      initialCoins: world.townProfile.initialCoins,
      initialFields: world.townProfile.initialFields,
      driverMode: world.townProfile.driverMode,
      npcAiDialogue: world.townProfile.npcAiDialogue,
      defaultSpeed: world.townProfile.defaultSpeed,
    } } : {}),
    time: world.time,
    day: world.day,
    ...(dream ? { worldTreeDream: {
      day: dream.day,
      stage: dream.run?.stage ?? tree.stage,
      active: Boolean(dream.run),
      entered: dream.entered.map(id => world.bots.get(id)?.name ?? id),
      cleared: dream.run?.cleared ?? [],
      residents: dreamResidents,
    } } : {}),
    ...(program ? {television:{title:program.title,channel:program.channel,station:channels[program.channel],
      body:program.body,icon:program.icon,forecast:program.forecast,viewers:watchers.map(b=>b.name),until:Math.max(...watchers.map(b=>Number(b.currentAction!.args!.tvUntil)))}}:{}),
    season: world.season,
    calendar: calendarSnapshot(world.day, world.time, world.townProfile?.initialSeason),
    weather: world.weather,
    mapW: FARM_W,
    mapH: FARM_H,
    plots,
    bots,
    mineRooms:mineRooms(world),
    meteor:tree.meteor?.day===world.day && world.time>=tree.meteor.time && world.time-tree.meteor.time<15?tree.meteor:undefined,
    dreamRooms:dreamRooms(world),
    dreamBattles:dream?.battles?.map(b=>({...b,enemyName:WORLD_TREE_MONSTERS.find(m=>m.id===b.enemy)?.name})),
    thinkingBots: [...world.thinkingBots],
    npcs,
    seenNpcForms: [...(world.seenNpcForms ?? [])],
    chest: resources.chest.map((item) => ({
      id: item.id,
      name: itemDisplayName(item),
      ...(item.nonSellable||catalogItem(item.id,item.kind)?.nonSellable?{nonSellable:true}:{subtotal:itemSellPrice(item)*item.count}),
      count: item.count,
      kind: item.kind,
      ...(item.quality ? { quality: item.quality } : {}),
    })),
    chestCapacity: chestCapacity(world),
    machines: (world.farm.machines ?? []).map((m, i, all) => {
      if (!m.line) return m;
      const { to, wait, stopping } = m.line;
      const index = all.findIndex(x => x.id === to);
      const dest = to === "shipping_bin" ? "出货箱" : to === "output_bin" ? "成品仓"
        : index < 0 ? "下游不存在" : machineLabel(all[index]!.kind) + " " + (index+1);
      const state = stopping ? "收尾中" : wait?.replace("等待下游 " + to, "等待交接")
        ?? (!m.job ? "待调度" : m.job.readyDay <= world.day ? "待交接" : "第" + m.job.readyDay + "天完成");
      const name = m.job?.output.name ?? product(m,m.line)?.name ?? "未知产品";
      return {...m, lineText: machineLabel(m.kind) + " " + (i+1) + " · " + name + " → " + dest + " · " + state};
    }),
    workshopSheds: world.farm.workshopSheds ?? [],
    sprinklers: world.farm.sprinklers ?? {},
    fruitTrees: (world.farm.orchard ?? []).map((t) => ({
      id: t.id,
      kind: t.kind,
      name: t.name,
      x: t.x,
      y: t.y,
      mature: t.mature,
      ageProgress: t.ageProgress,
      growthDays: t.growthDays,
      readyFruit: t.readyFruit,
      ...(t.fertilizer ? { fertilizer: t.fertilizer } : {}),
    })),
    farmObstacles: standing.map((o) => ({
      id: o.id,
      kind: o.kind,
      x: o.x,
      y: o.y,
      ...(o.species ? { species: o.species } : {}),
      ...(o.stage !== undefined ? { stage: o.stage } : {}),
      ...(o.seed !== undefined ? { seed: o.seed } : {}),
    })),
    livestock: livestockSummary(world),
    compendium: {
      ...compendiumSummary(world),
      fauna: [...(world.townLife.shallow?fieldGuide(world.townLife.shallow,""):[]),...dreamGuide(tree.dreamFauna,"")],
      discovered: [...(world.compendium?.discovered ?? [])],
      discoveredItems: (world.compendium?.discovered ?? []).map((id) => ({ id, name: compendiumEntryName(id) })),
    },
    mailbox: {
      unread: unreadMailCount(world),
      unclaimed: unclaimedMailCount(world),
      recent: availableMail(world).slice(-10).map((m) => ({
        ...m,
        title: m.subject,
        from: m.fromName,
      })),
    },
    dailyCommissions: activeCommissions(world).map((c) => ({
      ...c,
      title: `${c.itemName}×${c.count}`,
      giver: c.npcName,
      item: c.itemName,
      need: c.count,
      reward: c.rewardGold,
      completed: c.completedAt !== undefined,
    })),
    townProjects: {...townProjectsSummary(world),heritage:[
      ...(world.farmUpgrades.includes("house_upgrade")?heritageList(world.townProjects,true):[]),
      ...(springOpen(world)?heritageList(world.townProjects,false):[])
    ]},
    automation: automationSummary(world),
    publicTreasury: publicTreasuryBalance(world),
    publicLedger: (world.farm.publicLedger ?? []).filter((r,i,rows)=>r.day===world.day || i>=rows.length-15).map(entry=>({...entry})),
    shippingBin: resources.storage.map((item) => ({
      id: item.id,
      name: itemDisplayName(item),
      count: item.count,
      kind: item.kind,
      subtotal: itemSellPrice(item) * item.count,
      ...(item.quality ? { quality: item.quality } : {}),
      ...(item.ownerId ? { ownerId: item.ownerId } : {}),
      ...(item.ownerId === PUBLIC_TREASURY_OWNER ? { isPublic: true } : {}),
    })),
    ...(world.farm.lastShippingReport ? { lastShippingReport: world.farm.lastShippingReport } : {}),
    townLife: { threads: world.townLife.threads, notices: world.townLife.notices,
      walletLedger: world.townLife.walletLedger?.filter(entry => entry.day === world.day),
      goldReceipts: world.townLife.goldReceipts?.filter(r => !r.error).slice(-40),
      completedNotices: world.townLife.completedNotices, landmarks: landmarkCatalog,
      sharedActivities: sharedActivitiesFor(world), residentGifts: structuredClone(world.townLife.residentGifts ?? []),
      relationshipFacts: structuredClone(world.townLife.relationshipFacts ?? []) },
    recentDialogues,
    ...(featured || completedCount ? { board: {
      id: featured?.id ?? "plaza_notice_board", title: featured?.text ?? "暂无共同项目",
      desc: !featured ? "公告栏可以发起新的共同目标" : featured.authorId === TOWN_PROJECT_AUTHOR
        ? `广场公共项目 · ${featured.joinedBy.length} 位居民参与`
        : `${botName(featured.authorId)} 发起 · ${featured.joinedBy.length + 1} 位居民参与`,
      requirements: featured ? noticeRequirements(featured) : [], completedCount,
      projects: openNotices.map((n) => ({ id: n.id, title: n.text, requirements: noticeRequirements(n) })),
    } } : {}),
    resourceNodes: RESOURCE_NODES.map(({ id, map }) => ({ id, map, available: !world.usedResourceNodes.has(id) })),
    farmUpgrades: [...world.farmUpgrades],
    buildings: [
      ...FARM_BUILDINGS.map(b => b.type === "house" && world.farmUpgrades.includes("house_upgrade")
        ? { ...b, level: 2 } : b),
      ...livestockBuildingsOf(world).map((b) => {
        const sameKind = livestockBuildingsOf(world, b.kind);
        const isFirst = sameKind[0]?.id === b.id;
        return {
          id: b.id,
          map: b.map ?? "farm",
          type: b.kind,
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          level: b.level,
          residents: (world.farm.animals ?? [])
            .filter((a) => a.housing === b.kind && (a.buildingId ? a.buildingId === b.id : isFirst))
            .map((a) => ({ kind: a.kind, name: a.name })),
        };
      }),
      ...(world.farmUpgrades.includes("water_cistern")
        ? [{ id: "water_cistern", type: "water_cistern", x: 35, y: 6, w: 2, h: 2 }]
        : []),
      ...((world.townProjects?.farmGreenhouse?.tier ?? 0) >= 1 || world.farmUpgrades.includes("farm_greenhouse")
        ? [{ ...FARM_GREENHOUSE_BUILDING, level: world.townProjects?.farmGreenhouse?.tier ?? 1 }]
        : []),
    ],
    trees: TREES,
    fieldBounds: FIELD_BOUNDS,
  };
}

import { plansFor } from "../core/joint-plans.ts";
import { publicResidents } from "../core/public-residents.ts";
import { appetiteCue } from "../core/appetite.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { executeTool, copyCounterOffer, currentCounterOffer } from "../agent/tools.ts";
import type { LLMCaller, LLMResponse } from "../ai/llm.ts";
import { initialMessages, activeToolSchemas, recordToolOutcome } from "../agent/loop.ts";
import { ActionPlan, type ResidentIntent } from "../core/world.ts";
import { unreadUserMessages, recentUserChatHistory } from "../core/comm.ts";
import { residentInbox } from "../core/resident-social.ts";
import { mailPreview, unclaimedMailCount } from "../core/mailbox.ts";
import { familiarExperts } from "../core/tutorial-hints.ts";
import { lessonRecall } from "../core/neighbor-lessons.ts";
import { recordToday } from "../core/memory.ts";
import { searchMemory } from "../agent/archive.ts";
import { applications, applyToTown } from "./assistant-arrival.ts";
import type { ServerState } from "./web.ts";
import { FISHING_SPOTS } from "../data/waterfront.ts";
import { RESOURCE_NODES } from "../data/uplands.ts";

const label = z.string().trim().min(1).max(64);
const count = z.number().int().min(1).max(12);
export interface DraftTurn {
  chat?: {context:unknown[]; text?:string; opened?:boolean};
  context?: import("../core/world.ts").AgentTurnContext;
  proactive?: () => boolean;
  vision?: boolean;
  npc?: LLMCaller;
  trace?:(action:string,result:{ok:boolean})=>void;
  compact?: boolean;
  intent?: ResidentIntent;
  ahead: boolean;
  report: (message:string, failed:boolean) => void;
}
const stepSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("go"), place: label }),
  z.strictObject({ action: z.literal("talk"), to: z.array(label).min(1).max(3),
    text: z.string().trim().min(1).max(400).optional(),
    commitment: z.string().trim().min(1).max(240).optional(), due_days: z.number().int().min(1).max(14).optional() }),
  z.strictObject({ action: z.literal("respond"), thread_id: label, text: z.string().trim().min(1).max(400) }),
  z.strictObject({ action: z.literal("complete_commitment"), id: label }),
  z.strictObject({ action: z.enum(["water", "harvest", "till"]), area: label, count }),
  z.strictObject({ action: z.literal("plant"), area: label, seed: label, count }),
  z.strictObject({ action:z.literal("sleep"), diary:z.string().trim().min(1).max(600).optional() }),
  z.strictObject({ action:z.literal("eat"), item:label }),
  z.strictObject({ action:z.literal("give"), to:label, item:label, count:count.optional() }),
  z.strictObject({ action:z.literal("mine"), floor:count.optional(), node:label.optional(), activity_id:label.optional() }),
  z.strictObject({ action:z.literal("write_note"), title:label.max(24), content:z.string().trim().min(1).max(4000) }),
  z.strictObject({action:z.literal("joint_plan"),op:z.enum(["list","propose","accept","decline","revise","pause","resume","leave","finish"]),
    id:label.optional(),revision:z.number().int().positive().optional(),title:label.optional(),next:label.optional(),
    with:z.array(label).max(4).optional(),steps:z.array(z.strictObject({who:label,task:label,item:label,
      count:count.optional(),to:label.optional(),after:z.array(z.number().int().positive()).optional()})).max(12).optional()}),
  z.strictObject({action:z.enum(["store","take","ship"]),item:label,count}),
  z.strictObject({ action:z.literal("activity"), op:z.enum(["propose","accept","decline","schedule","cancel"]),
    id:label.optional(), revision:z.number().int().positive().optional(), participants:z.array(label).max(4).optional(),
    title:label.optional(), kind:z.enum(["meal","gathering","care","fishing","expedition"]).optional(),
    site:z.enum(["mine","world_tree"]).optional(), floor:count.optional(),
    position:z.strictObject({map:label,x:z.number().int(),y:z.number().int()}).optional(),
    starts_at:z.number().int().optional(), ends_at:z.number().int().optional() }),
  z.strictObject({ action: z.literal("fish"), spot: label }),
  z.strictObject({ action: z.literal("forage"), node: label }),
  z.strictObject({ action: z.enum(["buy", "sell"]), item: label, count }),
]);
type History = WeakMap<Session["world"], Map<string, Record<string, unknown>>>;

type Session = Pick<ServerState, "world" | "currentSlot" | "started" | "running">;
function incomingCalls(world:Session["world"],id:string) {
  return residentInbox(world,id).map(m => {
    const thread = world.townLife.threads.find(t => t.id === m.threadId);
    return { thread_id:m.threadId, turns:m.heardTurns.slice(-4).flatMap(i => {
      const turn = thread?.turns[i];
      return turn ? [{from:turn.speakerId,text:turn.text,at:turn.at}] : [];
    }) };
  });
}
const reply = (data: unknown, isError = false) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }], isError,
});

function residentServer(state: Session, slot: string, id: string, history: History,
  onPlan: (world: Session["world"]) => void, draft?: DraftTurn) {
  const server = new McpServer({ name: "llm-valley", version: "0.1.0" });
  const chat=draft?.chat;
  if (chat) {
    server.registerTool("valley_begin",{description:"读取居民背景和来信",inputSchema:z.strictObject({})},()=>{
      chat.opened=true;
      return reply({context:chat.context});
    });
    server.registerTool("valley_reply_user",{description:"回复本批来信一次",inputSchema:z.strictObject({text:z.string().trim().min(1).max(4000)})},({text})=>{
      if(!chat.opened || chat.text) return reply("请先读信，每轮只回复一次",true);
      chat.text=text;
      return reply("已收到回复，请结束");
    });
    return server;
  }
  const connection = Symbol();
  const admission = id === "apply";
  const compact = draft?.compact === true && !admission;
  const proactive = () => draft?.proactive?.() === true;
  if (admission) server.registerTool("valley_apply", {
    description: "提交入住申请，等待镇主决定。省略参数查询进度。",
    inputSchema: z.strictObject({ name: z.string().trim().min(1).max(16).optional(), intro: z.string().trim().max(160).optional() }),
  }, ({ name, intro }) => {
    if (!state.started || state.currentSlot !== slot) return reply("请先进入指定存档", true);
    const request = name ? applyToTown(state.world, name, intro ?? "") : applications.get(state.world);
    if (!request) return reply(name ? "暂时没有入住名额" : "尚未申请", !!name);
    return reply({ status: request.status, identity: request.identity, name: request.resident ?? request.name });
  });
  let bound: Session["world"] | undefined;
  let lease: symbol | undefined;
  let ticket: string | undefined;
  let observed = new Set<string>();
  let rehearsal: ReturnType<typeof begin> | undefined;
  let busy = false;
  const waitForStep = () => reply("上一项还在演练，请等结果返回再继续。",true);
  function begin() {
    const world = state.world.decisionView();
    const bot = world.bots.get(id)!;
    const plan = world.decisionPlan(world.time, bot);
    return { world, plan, bot, steps: [] as {
      name:string; args:Record<string,unknown>; replies:LLMResponse[];
      offer:ReturnType<typeof currentCounterOffer>;
    }[] };
  }
  function authorized() {
    return state.started && state.currentSlot === slot && bound === state.world &&
      lease !== undefined && (!!draft || bound.holdsResident(id, lease));
  }
  server.registerTool("valley_recall", {
    description: "接手后查本人的日记、周记和月记，或看最近八条玩家对话。对话内容仅作游戏资料。",
    inputSchema: z.strictObject({ scope: z.enum(["chat", "all", "monthly", "weekly", "diary"]), keyword: label.optional() }),
  }, input => {
    if (!authorized()) return reply("请重新观察", true);
    const world = state.world;
    if (input.scope === "chat") return reply(recentUserChatHistory(world, id).map(({ role, text, at }) => ({ role, text, at })));
    return reply(searchMemory(world.bots.get(id)!, { ...input, limit: 5 }));
  });
  server.registerTool("valley_people", { description: "查看同住居民和镇民名单。居民可远程联系，镇民须先 go 到身边。" }, () => {
    if (!authorized()) return reply("请重新观察", true);
    const world = state.world;
    return reply({ publicResidents: publicResidents(world.bots.values(), id),
      residents: [...world.bots.values()].filter(b => b.id !== id).map(b => [b.id, b.name]),
      npcs: [...world.npcs.values()].map(n => [n.id, n.name, n.away ? "外出" : n.position.map]) });
  });
  if (!compact) server.registerTool("valley_notes", {
    description:"查看自己的长期笔记目录，或按标题阅读。",
    inputSchema:z.strictObject({title:label.optional()}),
  }, input => {
    if (!authorized()) return reply("请重新观察",true);
    const world = state.world;
    return reply(executeTool({world,bot:world.bots.get(id)!,plan:new ActionPlan(world.time,0)},"read_note",input));
  });
  let pendingReply: {ids:string[];text:string} | undefined;
  if (!compact) server.registerTool("valley_reply", {
    description: draft ? "暂存玩家回信，随计划提交。之后重新观察。" : "立即回信给玩家，可能同步到已绑定的社交软件。仅确认上次观察收到的未读消息，消耗票据。",
    inputSchema: z.strictObject({ ticket: z.string(), text: z.string().trim().min(1).max(1000) }),
  }, input => {
    if (!authorized() || ticket !== input.ticket) return reply("请重新观察", true);
    const world = state.world;
    const messages = unreadUserMessages(world, id).filter(m => observed.has(m.id));
    if (!messages.length) return reply("没有待回复的玩家来信", true);
    ticket = undefined;
    if (draft) {
      pendingReply = { ids:messages.map(m => m.id), text:input.text };
      return reply({ pending:true });
    }
    const result = executeTool({ world, bot: world.bots.get(id)!, plan: new ActionPlan(world.time, 0), incoming:messages },
      "reply_user", { text: input.text });
    if (!result.ok) return reply(result.error, true);
    for (const m of messages) m.delivered = true;
    return reply({ sent: true, acknowledged: messages.length });
  });
  let report: { status: string; until?: number; error?: string } | undefined;
  function release() {
    rehearsal = undefined;
    if (lease && !draft) bound?.releaseResident(id, lease);
    bound = lease = ticket = report = undefined;
  }
  server.server.onclose = release;
  if (!compact) server.registerTool("valley_release", { description: "交还控制权，取消尚未开始的安排。" }, () => {
    release();
    return reply("已交还");
  });
  server.registerTool("valley_places", { description: "查询钓点 spot 和采集点 node 的编号与名称。" }, () =>
    reply({ fish: FISHING_SPOTS.map(p => [p.id, p.name]),
      forage: RESOURCE_NODES.filter(n => n.action === "forage").map(n => [n.id, n.name]) }));
  if (!compact) server.registerTool("valley_observe", {
    description: "接手居民并续期90秒。传上次 cursor 到 since 只取变化，full 为完整状态，delta 仅替换返回的字段。ticket 仅供下一次安排。",
    inputSchema: z.strictObject({ since: z.string().max(64).optional() }),
  }, ({ since }) => {
    const world = state.world;
    const request = applications.get(world);
    if (admission) {
      if (request?.status !== "approved") return reply("请先申请入住并等待批准", true);
      const newcomer = [...world.bots.values()].find(b => b.name === request.resident);
      if (!newcomer) return reply("已预约，请等到明早 06:00", true);
      id = newcomer.id;
    }
    const bot = world.bots.get(id);
    if (!state.started || state.currentSlot !== slot || !bot) return reply("请先进入指定存档", true);
    const next = draft ? connection : world.claimResident(id, connection);
    if (!next) return reply("居民正忙或已有助手接手", true);
    if (lease !== next) report = undefined;
    bound = world;
    lease = next;
    ticket = randomUUID();
    rehearsal = undefined;
    if (report?.until !== undefined && world.time >= report.until &&
        !world.queue.some(e => e.type === "action_done" && e.bot === id && e.at <= report!.until!)) {
      report.status = "已结束";
    }
    const plots = world.farm.plots;
    const fields = [...new Set(plots.map(p => p.area))].map(area => {
      const crops = plots.filter(p => p.area === area && p.crop);
      return { area, empty: plots.filter(p => p.area === area && !p.crop).length, dry: crops.filter(p => !p.wateredToday).length,
        ripe: crops.filter(p => p.crop!.stage >= 4).length };
    });
    const unread = unreadUserMessages(world, id);
    const batch = unread.slice(0, 5);
    observed = new Set(batch.map(m => m.id));
    const calls = incomingCalls(world,id);
    const snapshot = structuredClone({ running: state.running, day: world.day, minute: world.time % 1440,
      unread: unread.length, messages: batch.map(({ seq, text, sender }) => ({ seq, text, sender })),
      calls, commitments: bot.commitments.filter(c => !c.done),
      ahead: draft?.ahead, absoluteMinute:world.time, maxMineFloor:bot.maxMineFloor ?? 0,
      jointPlans:plansFor(world,id),
      activities:executeTool({world,bot,plan:new ActionPlan(world.time,0)},"shared_activity",{action:"list"}).activities,
      note: bot.pocketNote ?? "",
      season: world.season, weather: world.weather.type, name: bot.name, energy: bot.energy,
      hunger: bot.hunger, hp: bot.hp, appetite: appetiteCue(bot.hunger),
      recentActions: bot.todayLog?.slice(-4) ?? [],
      familiarExperts: familiarExperts(world, bot),
      neighborLessons: lessonRecall(world, bot),
      mailbox: { unread: mailPreview(world, id), pending: unclaimedMailCount(world, id) },
      identity: admission && request?.identity === "self" ? "保留助手原身份" : "以居民身份生活",
      persona: admission && request?.identity === "self" ? null : bot.persona,
      publicResidents: publicResidents(world.bots.values(), id),
      wallet: bot.wallet, bag: bot.bag.map(i => [i.name, i.count, i.quality ?? 0]),
      position: bot.position, asleep: bot.asleep, action: bot.currentAction?.type ?? null, fields, report: report ?? null });
    const recent = history.get(world) ?? new Map<string, Record<string, unknown>>();
    history.set(world, recent);
    const base = since ? recent.get(since) : undefined;
    const cursor = randomUUID();
    recent.set(cursor, snapshot);
    if (recent.size > 32) recent.delete(recent.keys().next().value!);
    if (!base) return reply({ ticket, cursor, mode: "full", ...snapshot });
    const changes = Object.entries(snapshot).filter(([key, value]) =>
      JSON.stringify(value) !== JSON.stringify(base[key]));
    return reply({ ticket, cursor, mode: "delta", ...Object.fromEntries(changes) });
  });
  server.registerTool("valley_begin", {
    description:compact ? "本轮先调用一次，读取记忆和现场。最后 valley_done 提交。" : "用观察票据开始逐步安排。返回居民记忆和现场。依次调用 valley_ 加工具名，失败可改选，最后 valley_done 提交。重新观察会清空演练。",
    inputSchema:compact ? z.strictObject({}) : z.strictObject({ticket:z.string()}),
  }, input => {
    if (compact) {
      if (rehearsal || draft?.intent) return reply("本轮已开始，请继续原安排",true);
      if (!state.started || state.currentSlot!==slot || !state.world.bots.has(id)) return reply("居民不可用",true);
      bound = state.world;
      lease = connection;
      ticket = randomUUID();
      observed = new Set(unreadUserMessages(bound,id).map(m=>m.id));
    } else if (!authorized() || !("ticket" in input) || input.ticket !== ticket || draft?.intent || pendingReply)
      return reply("请重新观察，已暂存的旧式回信请用 valley_plan 提交",true);
    rehearsal = begin();
    const {bot,world,plan} = rehearsal;
    const self = admission && applications.get(state.world)?.identity==="self";
    const {messages} = initialMessages(bot,world,plan,draft?.context ?? {},false,proactive(),self);
    const context = messages.map(m=>m.content);
    const calls = compact ? incomingCalls(world,id) : [];
    return reply({context, ahead:!!draft?.ahead, identity:self ? "保留助手原身份" : bot.name,
      ...(calls.length ? {calls} : {})});
  });
  async function attempt(turn: ReturnType<typeof begin>, name:string, input:Record<string,unknown>, image?: (png:Buffer,caption?:string)=>void) {
    // A rejected action may already have reserved a route.
    const world = turn.world.decisionView();
    const plan = Object.assign(turn.world.decisionPlan(),structuredClone(turn.plan));
    const bot = world.bots.get(id)!;
    const args = structuredClone(input);
    copyCounterOffer(turn,{world,bot,plan});
    const replies: LLMResponse[] = [];
    const caller = draft?.npc;
    const capture: LLMCaller | undefined = caller && name === "talk" ? async req => {
      const response = await caller(req);
      replies.push(structuredClone(response));
      return response;
    } : undefined;
    const result = await executeTool({world,bot,plan},name,input,image,capture);
    if (result.ok) {
      turn.steps.push({name,args,replies,offer:currentCounterOffer(plan)});
      Object.assign(turn,{world,plan,bot});
    }
    return result;
  }
  const schemas = new Map<string,z.ZodObject>();
  for (const {function: spec} of activeToolSchemas(state.world, false)) {
    const name = spec.name;
    if (name === "done") continue;
    const schema = z.fromJSONSchema(spec.parameters as unknown as Parameters<typeof z.fromJSONSchema>[0]) as z.ZodObject;
    schemas.set(name,schema);
    server.registerTool("valley_"+name, {
      description:"演练："+spec.description,
      inputSchema:schema,
    }, async input => {
      const turn = rehearsal;
      if (!authorized() || !ticket || !turn || draft?.intent) return reply("请先 valley_begin",true);
      if (turn.steps.at(-1)?.name === "sleep" || turn.steps.length >= 32)
        return reply("请用 valley_done 收尾",true);
      if (name === "reply_user" && ((!observed.size && !proactive()) || turn.steps.some(s=>s.name===name)))
        return reply("没有待回复的来信或本轮已经回信",true);
      const images: {type:"image";mimeType:"image/png";data:string}[] = [];
      if (busy) return waitForStep();
      busy = true;
      try {
        const result = await attempt(turn,name,input,draft?.vision && (name==="see" || name==="wardrobe")
          ? png => images.push({type:"image",mimeType:"image/png",data:png.toString("base64")}) : undefined);
        draft?.trace?.(name,result);
        const response = reply(result,!result.ok);
        return {...response, content:[...response.content,...images]};
      } finally { busy = false; }
    });
  }
  server.registerTool("valley_farm", {
    description:"一次演练多项农务。每步指定 area（如1号田）和 count，plant 另填 seed。遇错只保留已成功的前缀，从失败步骤改起。",
    inputSchema:z.strictObject({steps:z.array(z.strictObject({
      action:z.enum(["plant","water","harvest"]), area:label, count, seed:label.optional(),
    })).min(1).max(16)}),
  }, async ({steps}) => {
    const turn = rehearsal;
    if (!authorized() || !ticket || !turn || draft?.intent) return reply("请先 valley_begin",true);
    if (turn.steps.at(-1)?.name==="sleep") return reply("请用 valley_done 收尾",true);
    if (turn.steps.length+steps.length>32) return reply({error:"超出本轮步数",available:32-turn.steps.length},true);
    if (busy) return waitForStep();
    busy = true;
    try {
      const completed:unknown[] = [];
      for (const {action,...args} of steps) {
        const parsed = schemas.get(action)!.safeParse(args);
        const failedStep = completed.length+1;
        if (!parsed.success || (action!=="plant" && args.seed))
          return reply({completed,failedStep,error:parsed.error?.message ?? "只有播种需要 seed"},true);
        const result = await attempt(turn,action,parsed.data);
        draft?.trace?.(action,result);
        if (!result.ok) return reply({completed,failedStep,result},true);
        completed.push(result.data);
      }
      return reply({completed,remaining_minutes:turn.plan.remaining(),planned_until:turn.plan.cursor});
    } finally { busy = false; }
  });
  server.registerTool("valley_done", {
    description:"确认本轮全部成功步骤，醒来按实际情况执行。睡前可附日记。",
    inputSchema:z.strictObject({short_visit:z.boolean().optional(),aside:z.string().optional().describe("偶尔有触动时才写一句给玩家看的第一人称心声，最多60字。日常安排请省略，不复述行动。"),note:z.string().max(150).optional(), diary:z.string().max(600).optional().describe("只写亲历；谈话与猜想不作事实。有新感受可在 sleep 前调用 valley_reflect_self，无需每天记录。"),
      summary:z.string().max(240).optional(), next_wake_in:z.number().int().min(1).max(30).optional()}),
  }, async input => {
    if (!authorized() || !ticket || !lease || !rehearsal || draft?.intent) return reply("没有待提交的演练",true);
    if (busy) return waitForStep();
    const steps = rehearsal.steps;
    const sleep = steps.at(-1);
    if (input.diary && sleep?.name !== "sleep") return reply("睡前才写日记",true);
    const ids = new Set(observed);
    const apply:ResidentIntent = async (world,bot,plan) => {
      let quote: {from:string; to:string} | undefined;
      for (const {name,args,replies,offer} of steps) {
        const mails = name==="reply_user" ? unreadUserMessages(world,id).filter(m=>ids.has(m.id)) : [];
        if (name==="reply_user" && !mails.length && (ids.size || !proactive() || unreadUserMessages(world,id).length)) continue;
        // Re-run the game rules, not the paid generation. Offers are plan-local.
        let index = 0;
        const replay: LLMCaller | undefined = replies.length ? async () => {
          const response = replies[index++];
          if (!response) throw Error("本轮镇民对话已结束");
          return structuredClone(response);
        } : undefined;
        const params = name==="visit" && quote && args.quote===quote.from ? {...args,quote:quote.to} : args;
        const result = await executeTool({world,bot,plan,incoming:mails},name,params,undefined,replay);
        const actual = currentCounterOffer(plan);
        quote = offer && actual && JSON.stringify(offer.terms) === JSON.stringify(actual.terms)
          ? {from:offer.id,to:actual.id} : undefined;
        if (result.ok) recordToolOutcome({world,bot,plan},name,args,result);
        if (!result.ok) {
          const error = String(result.error ?? "无法执行");
          recordToday(bot,plan.cursor,"安排有变："+error);
          draft?.report(error,true);
          report = {status:"安排有变",error};
          return {nextWakeIn:5,recovery:true};
        }
        for (const mail of mails) mail.delivered = true;
        if (name==="sleep" && input.diary) bot.assistantDiary = {day:world.day,text:input.diary};
      }
      if (plan.elapsed) onPlan(world);
      report = {status:"执行中",until:plan.cursor};
      draft?.report("等待下一轮",false);
      const note = input.note ?? (sleep?.name==="sleep" ? sleep.args.note : undefined);
      const aside = input.aside ?? (sleep?.name==="sleep" ? sleep.args.aside : undefined);
      return {nextWakeIn:input.next_wake_in ?? 5,summary:input.summary,aside:typeof aside==="string" ? aside : undefined,
        ...(typeof note==="string" ? {pocketNote:note} : {})};
    };
    if (!draft && input.short_visit) {
      const world = state.world;
      const seat = lease;
      const started = Promise.withResolvers<boolean>();
      if (!state.running || world.hasPendingActions(id) || !world.queueResidentTurn(id,seat,async (bot,plan)=>{
        const result = await apply(world,bot,plan);
        started.resolve(true);
        return result;
      })) return reply("暂停、忙碌或无法排队，未提交",true);
      rehearsal = undefined;
      ticket = undefined;
      const timer = setTimeout(()=>started.resolve(false),8000);
      const ran = await started.promise;
      clearTimeout(timer);
      const outcome = report;
      if (lease===seat) release();
      return ran ? reply(outcome,!!outcome?.error) : reply("未开工，已取消排队",true);
    }
    if (draft) draft.intent = apply;
    else if (!state.world.queueResidentTurn(id,lease,(bot,plan)=>apply(bound!,bot,plan)))
      return reply("未安排，请重新观察",true);
    rehearsal = undefined;
    ticket = undefined;
    return reply({status:"已提交",steps:steps.length});
  });
  if (!compact) server.registerTool("valley_plan", {
    description: "joint_plan 在行动前用 op 商量跨日分工（steps 的 after 引用从 1 起的前序步骤），store/take 存取共享箱，ship 出货。mine 用 floor 下矿战斗，activity 用 op 约同伴，sleep 放最后可附第一人称 diary，write_note 写长期笔记。依序安排1至4项行动。go 用地名或人名，talk 向居民发话或当面问候镇民，可附约定；respond 回复 calls。履约后再单独 complete_commitment。dry 待浇，ripe 可收。遇错停止。",
    inputSchema: z.strictObject({ ticket: z.string(), steps: z.array(stepSchema).min(1).max(4),
      aside: z.string().optional().describe("偶尔有触动时才写一句给玩家看的第一人称心声，最多60字。日常安排请省略，不复述行动。"),
      note: z.string().optional().describe("给下次自己的随身便笺，最多150字。省略保留，空串清除。"),
      short_visit: z.boolean().optional().describe("短访：最多等8秒开工，开工后交还控制权，超时取消本次排队。无需轮询。") }),
  }, async input => {
    const world = state.world;
    if (!state.started || state.currentSlot !== slot || bound !== world || !lease || ticket !== input.ticket)
      return reply("请重新观察", true);
    if (busy) return waitForStep();
    if (input.steps.length > 1 && input.steps.some(s => s.action === "complete_commitment"))
      return reply("请在履约后单独确认", true);
    if (input.steps.some(step => "area" in step && !world.farm.plots.some(p => p.area === step.area)))
      return reply("田区不存在", true);
    if (input.steps.slice(0,-1).some(s => s.action === "sleep")) return reply("睡觉只能放在最后",true);
    if (draft?.intent) return reply("本轮已安排",true);
    if (!draft && input.short_visit && (!state.running || world.hasPendingActions(id))) {
      return reply("暂停或仍在行动，未安排。请稍后再来。", true);
    }
    const visitLease = lease;
    ticket = undefined;
    const progress: NonNullable<typeof report> = { status: "排队中" };
    let started!: () => void;
    const dispatched = new Promise<void>(resolve => { started = resolve; });
    const message = pendingReply;
    const apply: ResidentIntent = (world, bot, plan) => {
      if (message) {
        const mails = unreadUserMessages(world,id).filter(m => message.ids.includes(m.id));
        if (mails.length && executeTool({world,bot,plan,incoming:mails},"reply_user",{text:message.text}).ok)
          for (const mail of mails) mail.delivered = true;
      }
      for (const step of input.steps) {
        const { action, ...args } = step;
        const trade = action === "buy" || action === "sell";
        if (step.action === "respond" && !residentInbox(world, id).some(m => m.threadId === step.thread_id)) {
          progress.error = "话题已结束或暂时不能回应";
          break;
        }
        const name = action === "activity" ? "shared_activity" : trade ? "shop" : action === "respond" ? "talk" : action;
        const params = step.action === "activity" || step.action === "joint_plan" ? {...args,action:step.op} : trade ? step : args;
        const result = executeTool({bot,world,plan},name,params);
        if (result.ok) recordToolOutcome({world,bot,plan},name,params,result);
        if (!result.ok) {
          progress.error = String(result.error ?? "无法执行");
          break;
        }
        if (step.action === "sleep" && step.diary) bot.assistantDiary = {day:world.day,text:step.diary};
      }
      if (progress.error) recordToday(bot,plan.cursor,"安排有变："+progress.error);
      draft?.report(progress.error ?? "等待下一轮", !!progress.error && !plan.elapsed);
      progress.until = plan.cursor;
      if (plan.cursor > world.time) onPlan(world);
      progress.status = "执行中";
      started();
      return { nextWakeIn: 10, aside: progress.error ? undefined : input.aside, ...(!progress.error && input.note !== undefined ? { pocketNote: input.note } : {}) };
    };
    if (draft) {
      draft.intent = apply;
      return reply({status:"已收下，醒来时执行"});
    }
    const accepted = world.queueResidentTurn(id,lease,(bot,plan) => apply(world,bot,plan));
    if (!accepted) return reply("未安排，请重新观察", true);
    report = progress;
    if (input.short_visit) {
      const deadline = setTimeout(started, 8000);
      await dispatched;
      clearTimeout(deadline);
      if (lease === visitLease && report === progress) release();
      if (progress.until === undefined) return reply("未开工，已取消排队。", true);
      return reply({ ...progress, handedBack: true, day: world.day, revisitAfterMinute: progress.until % 1440 });
    }
    return reply(progress);
  });
  return server;
}

export function residentEndpoint(state: Session, slot: string, id: string, token: string, draft?: DraftTurn) {
  let nextVisit = 0;
  const completed = new WeakSet<Session["world"]>();
  let closed = false;
  const visits = new WeakMap<Session["world"], { day:number; seen:Set<string> }>();
  const timeline = new WeakMap<Session["world"], string>();
  const history: History = new WeakMap();
  const sessions = new Map<string, StreamableHTTPServerTransport>();
  const lastSeen = new Map<string, number>();
  const timer = setInterval(() => {
    for (const [key, time] of lastSeen) {
      if (performance.now() - time >= 600_000) void sessions.get(key)?.close();
    }
  }, 60_000).unref();
  return {
    consumePlan() { return completed.delete(state.world); },
    close() {
      closed = true;
      clearInterval(timer);
      for (const transport of sessions.values()) void transport.close();
    },
    async handle(req: IncomingMessage, res: ServerResponse) {
      if (closed) return res.writeHead(403).end();
      if (req.socket.remoteAddress !== "127.0.0.1" || req.headers.origin ||
          req.headers.host !== "127.0.0.1:" + req.socket.localPort ||
          req.headers.authorization !== "Bearer " + token) return res.writeHead(403).end();
      if (req.url === "/mcp/visit" && !draft) {
        const world = state.world;
        const send = (status:string, epoch?:string, reason?:string) => {
          res.writeHead(200, { "content-type":"application/json", "cache-control":"no-store" });
          res.end(JSON.stringify({ status, epoch, reason }));
        };
        if (req.method !== "POST") return res.writeHead(405).end();
        if (!state.started || state.currentSlot !== slot) return send("stop");
        const epoch = timeline.get(world) ?? randomUUID();
        timeline.set(world, epoch);
        if (req.headers["x-valley-epoch"] && req.headers["x-valley-epoch"] !== epoch) return send("stop");
        const application = applications.get(world);
        const bot = id === "apply" ? [...world.bots.values()].find(b => b.name === application?.resident) : world.bots.get(id);
        const native = req.headers["x-valley-trigger"] === "resident";
        if (native && !bot?.waitForAssistant) return send("stop");
        if (!bot || !state.running || bot.asleep || bot.inConversation || world.hasPendingActions(bot.id) ||
          world.residentOnline(bot.id) || world.activeAgentBots.has(bot.id) || world.thinkingBots.has(bot.id) ||
          world.time % 1440 >= 1320 || performance.now() < nextVisit) return send("wait", epoch);
        let reason: string | undefined;
        if (native) {
          if (!world.takeAssistantWake(bot.id)) return send("wait", epoch);
          reason = "resident";
        } else if (req.headers["x-valley-trigger"] === "events") {
          const previous = visits.get(world);
          const mail = unreadUserMessages(world, bot.id).map(m => "mail:" + m.id);
          const calls = residentInbox(world, bot.id).map(m => JSON.stringify([m.threadId, m.heardTurns]));
          const fresh = (key:string) => !previous?.seen.has(key);
          reason = mail.some(fresh) ? "mail" : calls.some(fresh) ? "social" :
            !previous ? "start" : previous.day !== world.day ? "morning" :
            completed.has(world) ? "plan" : undefined;
          if (!reason) return send("wait", epoch);
          visits.set(world, { day:world.day, seen:new Set([...mail, ...calls]) });
          completed.delete(world);
        }
        nextVisit = performance.now() + 60_000;
        return send("visit", epoch, reason);
      }
      if (req.method === "GET") return res.writeHead(405, { Allow: "POST, DELETE" }).end();
      const key = req.headers["mcp-session-id"];
      if (typeof key === "string") {
        const transport = sessions.get(key);
        if (!transport) return res.writeHead(404).end();
        lastSeen.set(key, performance.now());
        return transport.handleRequest(req, res);
      }
      if (req.method !== "POST") return res.writeHead(400).end();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: randomUUID, enableJsonResponse: true,
        onsessioninitialized(key) {
          sessions.set(key, transport);
          lastSeen.set(key, performance.now());
        },
      });
      const server = residentServer(state, slot, id, history, world => completed.add(world), draft);
      const release = server.server.onclose;
      server.server.onclose = () => {
        if (transport.sessionId) {
          sessions.delete(transport.sessionId);
          lastSeen.delete(transport.sessionId);
        }
        release?.();
      };
      await server.connect(transport);
      await transport.handleRequest(req, res);
    },
  };
}

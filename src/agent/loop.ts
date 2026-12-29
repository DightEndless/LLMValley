// ============================================================
// Agent 循环 —— 一次唤醒内，模型可以连着做很多件事
//
// 正常退出：模型不再调工具 / 调 done / 时间预算用完
// 安全网：MAX_TURNS 轮、MAX_GAME_TIME 分钟
// ============================================================

import type { Bot, BotTraceEntry, ToolResult, TraceUsage, UsageTotals } from "../types.ts";
import { DEFAULT_WAKE_MINUTES } from "../types.ts";
import type { GameWorld, ActionPlan, AgentResult, AgentRunner, AgentTurnContext } from "../core/world.ts";
import type { ChatMessage, LLMCaller, LLMUsage, ToolCall } from "../ai/llm.ts";
import { buildLiveContext, buildMemoryPrefix, buildSystemPrompt, memoryLine } from "./context.ts";
import { consumeUnreadUserMessages, formatIncomingUserMessages, unreadUserMessages } from "../core/comm.ts";
import { recordToday, trimMemory } from "../core/memory.ts";
import { CHAT_ONLY_TOOL_SCHEMAS, TOOL_SCHEMAS } from "./tool-schemas.ts";
import { currentCounterOffer, executeTool, type ToolCtx } from "./tools.ts";
import { runResidentSocial } from "./resident-social.ts";
import { residentRelationshipContext } from "../core/resident-relationships.ts";

// One instance per wakeup. Only shorten the model's copy, never the tool result.
export function lookProjection(opening: string) {
  let relationship = opening;
  let projects: string | undefined;
  return (result: ToolResult) => {
    if (!result.ok) return result;
    const copy = { ...result };
    const current = result.relationshipUnderstanding;
    if (typeof current === "string") {
      if (current === relationship) copy.relationshipUnderstanding = "与本轮最近一次关系信息相同";
      relationship = current;
    }
    if (result.townProjects) {
      const next = JSON.stringify(result.townProjects);
      if (projects === next) {
        delete copy.townProjects;
        copy.townProjectsStatus = "与本轮上次观察相同";
      }
      projects = next;
    }
    return copy;
  };
}

export const MAX_TURNS = 20;
export const MAX_CHAT_TURNS = 4;
export const MAX_GAME_TIME = 180;
const TOOL_NUDGE = "请直接调用工具行动（例如 look / till / plant / water / visit / go / talk / fish / mine），或调用 done 结束本轮，不要只回复想法。";
const CHAT_NUDGE = "请调用 reply_user 工具直接回复用户（普通文本不会发进聊天框），回复完再调用 done。";

/** 本地规则可以读即时状态；真实模型仍只接收 messages 和 tools。 */
export type AgentCaller = (request: Parameters<LLMCaller>[0],
  ctx: ToolCtx & Pick<AgentTurnContext, "interrupted" | "recovery" | "chatOnly" | "channel" | "socialMessages" | "socialActivities">) => ReturnType<LLMCaller>;

export interface AgentOptions {
  rehearsal?: (call:ToolCall,following?:ToolCall[])=>void;
  afterRehearsal?: (result:ToolResult)=>void;
  llm: AgentCaller;
  visionEnabled?: () => boolean;
  proactiveChat?: () => boolean;
  npcDialogueLlm?: LLMCaller;
  maxTurns?: number;
  maxGameTime?: number;
  /** 每轮调试钩子 */
  onTurn?: (info: {
    turn: number;
    bot: Bot;
    response: { content: string | null; toolCalls: ToolCall[] };
    results: Array<{ name: string; result: ToolResult }>;
    usage?: LLMUsage;
  }) => void;
  /** 本地观测通道钩子（碎碎念 / 工具 I/O，不走外部用户聊天） */
  onTrace?: (entry: Omit<BotTraceEntry, "seq">) => void;
  /** 每次真实/代理模型调用返回用量时触发（含缓存命中） */
  onUsage?: (info: {
    botId: string;
    botName: string;
    at: number;
    chatOnly: boolean;
    turn: number;
    usage: LLMUsage;
  }) => void;
}

type PreparedTurn = { messages: ChatMessage[] } & (
  { ok: true; response: Awaited<ReturnType<LLMCaller>> } | { ok: false; error: unknown }
);

function summarizeToolResult(result: ToolResult): string {
  if (!result.ok) return String(result.error ?? "失败").slice(0, 320);
  const omit = new Set(["ok", "time_cost_minutes", "planned_until", "remaining_minutes", "now"]);
  const entries = Object.entries(result).filter(([k]) => !omit.has(k));
  const raw = entries.length ? JSON.stringify(Object.fromEntries(entries)) : "ok";
  return raw.length > 360 ? `${raw.slice(0, 357)}…` : raw;
}

const MULTI_ONLY_TOOLS = new Set(["joint_plan", "shared_activity", "resolve_intent", "reflect_relationship"]);

export function activeToolSchemas(world: GameWorld, chatOnly: boolean) {
  if (chatOnly) return CHAT_ONLY_TOOL_SCHEMAS;
  if (world.bots.size <= 1) {
    return TOOL_SCHEMAS.filter((schema) => !MULTI_ONLY_TOOLS.has(schema.function.name));
  }
  return TOOL_SCHEMAS;
}

export function initialMessages(
  bot: Bot,
  world: GameWorld,
  plan: ActionPlan,
  ctx: AgentTurnContext,
  consumeIncoming = false,
  proactiveChat = true,
  asSelf = false,
): { messages: ChatMessage[]; hasIncoming: boolean; consumed: ReturnType<typeof unreadUserMessages> } {
  const incoming = consumeIncoming ? consumeUnreadUserMessages(world, bot.id) : unreadUserMessages(world, bot.id);
  return {
    hasIncoming: incoming.length > 0,
    consumed: consumeIncoming ? incoming : [],
    messages: [
      { role: "system", content: `${buildSystemPrompt(bot, { multiResident: world.bots.size > 1, asSelf })}\n\n${buildMemoryPrefix(bot, world)}` },
      {
        role: "user",
        content: buildLiveContext(bot, world, {
          interrupted: ctx.interrupted,
          remainingMinutes: plan.remaining(),
          chatOnly: ctx.chatOnly,
          proactiveChat,
          ...(incoming.length ? { incomingUserMessages: incoming } : {}),
        }),
      },
    ],
  };
}

export function makeAgentRunner(opts: AgentOptions): AgentRunner {
  const runAgent: AgentRunner = async (
    bot: Bot,
    world: GameWorld,
    plan: ActionPlan,
    ctx: AgentTurnContext = {},
  ): Promise<AgentResult> => {
    if (ctx.channel === "resident_social") return runResidentSocial(opts, bot, world, plan, ctx);
    const chatOnly = ctx.chatOnly === true;
    const maxTurns = chatOnly ? MAX_CHAT_TURNS : (opts.maxTurns ?? MAX_TURNS);
    const tools = activeToolSchemas(world, chatOnly);

    const emitTrace = (
      kind: BotTraceEntry["kind"],
      title: string,
      at: number,
      detail?: string,
      ok?: boolean,
      usage?: TraceUsage,
    ) => {
      opts.onTrace?.({
        botId: bot.id,
        botName: bot.name,
        at,
        realAt: Date.now(),
        kind,
        title,
        ...(detail !== undefined ? { detail } : {}),
        ...(ok !== undefined ? { ok } : {}),
        ...(usage ? { usage } : {}),
      });
    };

    const runUsage: UsageTotals = {
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      cachedPromptTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
    };
    let sawCachedField = false;

    const recordTurnUsage = (turn: number, usage?: LLMUsage) => {
      if (!usage) return;
      runUsage.calls += 1;
      runUsage.promptTokens += usage.promptTokens;
      runUsage.completionTokens += usage.completionTokens;
      if (usage.cachedPromptTokens !== undefined) {
        sawCachedField = true;
        runUsage.cachedPromptTokens += usage.cachedPromptTokens;
      }
      if (usage.cacheWriteTokens !== undefined) runUsage.cacheWriteTokens += usage.cacheWriteTokens;
      if (usage.reasoningTokens !== undefined) runUsage.reasoningTokens += usage.reasoningTokens;
      opts.onUsage?.({
        botId: bot.id,
        botName: bot.name,
        at: plan.cursor,
        chatOnly,
        turn,
        usage,
      });
    };

    const summaryUsage = (): TraceUsage | undefined => {
      if (runUsage.calls === 0) return undefined;
      return {
        promptTokens: runUsage.promptTokens,
        completionTokens: runUsage.completionTokens,
        ...(sawCachedField ? { cachedPromptTokens: runUsage.cachedPromptTokens } : {}),
        ...(runUsage.cacheWriteTokens > 0 ? { cacheWriteTokens: runUsage.cacheWriteTokens } : {}),
        ...(runUsage.reasoningTokens > 0 ? { reasoningTokens: runUsage.reasoningTokens } : {}),
      };
    };

    world.activeAgentBots.add(bot.id);
    try {
      const proactiveAllowed = opts.proactiveChat?.() !== false;
      const { messages, hasIncoming, consumed } = initialMessages(bot, world, plan, ctx, true, proactiveAllowed);
      if(!chatOnly && bot.position.map==="house")bot.lastTvNoticeDay=world.day;
      const projectLook = chatOnly ? undefined : lookProjection(residentRelationshipContext(world, bot));
      const unrepliedIncoming = [...consumed];
      const restoreUnrepliedIncoming = () => {
        for (const msg of unrepliedIncoming) msg.delivered = false;
        unrepliedIncoming.length = 0;
      };
      const prepared = chatOnly ? undefined : ctx.prepared as PreparedTurn | undefined;
      emitTrace(
        chatOnly ? "chat_turn" : "wakeup",
        chatOnly ? "收到用户消息（边玩边聊）" : "居民唤醒思考",
        world.time,
        ctx.interrupted,
      );

      let turns = 0;
      let consecutiveFailedTurns = 0;
      let queuedContactRetries = 0;
      let emptyLooks = 0;
      let nudged = false;
      let nudgePending = false;
      let repliedUser = false;
      let hadUserChat = hasIncoming;
      let recovery = ctx.recovery;
      const toolCtx: ToolCtx = { world, bot, plan, chatOnly, incoming: unrepliedIncoming, confirmSleepAtHome: !chatOnly };
      if(opts.rehearsal&&opts.afterRehearsal)toolCtx.farmPreview={
        before:(name,args)=>opts.rehearsal!({id:"farm-step",name,arguments:args}),
        after:opts.afterRehearsal,
      };
      const dialogueCaller = opts.npcDialogueLlm;
      if (!chatOnly && !opts.rehearsal) toolCtx.casualCaller = dialogueCaller;
      const npcLlm: LLMCaller | undefined = dialogueCaller && (async (request) => {
        world.thinkingBots.add(bot.id);
        try {
          return await dialogueCaller(request);
        } finally {
          world.thinkingBots.delete(bot.id);
        }
      });

      while (turns < maxTurns || nudgePending) {
        turns++;
        nudgePending = false;

        // 时间预算用完 → 正常收尾（chatOnly 零耗时轮不按时间预算截断）
        if (!chatOnly && plan.remaining() <= 0) {
          restoreUnrepliedIncoming();
          if (runUsage.calls > 0) emitTrace("summary", "时间预算用完收尾", plan.cursor, "本轮时间预算已用完", true, summaryUsage());
          // 只给排满行动的居民衔接下一轮；零进展时避免高频重试。
          return { nextWakeIn: plan.elapsed > 0 ? 1 : DEFAULT_WAKE_MINUTES };
        }

        let response;
        try {
          const matches=turns===1 && prepared && prepared.messages.length===messages.length && prepared.messages.every((message,i)=>message.content===messages[i]?.content);
          if(turns===1 && prepared)ctx.onPrepared?.(!!matches && prepared.ok);
          if (matches && prepared) {
            if (!prepared.ok) throw prepared.error;
            response = prepared.response;
          } else {
            world.thinkingBots.add(bot.id);
            try {
              response = await opts.llm(
                { messages, tools },
                { ...toolCtx, interrupted: ctx.interrupted, recovery, chatOnly: ctx.chatOnly },
              );
            } finally {
              world.thinkingBots.delete(bot.id);
            }
          }
        } catch (err) {
          // LLM 挂了，保留未回复用户消息待下次重试，不能让世界卡住
          restoreUnrepliedIncoming();
          world.log("narration", `${bot.name} 走神了（${String(err).slice(0, 100)}）`, bot.name);
          return { nextWakeIn: DEFAULT_WAKE_MINUTES, recovery: true };
        }
        recordTurnUsage(turns, response.usage);

        const thought = response.content?.trim();
        if (thought) {
          emitTrace("thought", "内部想法 / 碎碎念", plan.cursor, thought);
        }

        // 尚未安排动作时，给只输出想法的模型一次行动机会。
        if (response.toolCalls.length === 0) {
          if (thought) {
            opts.onTurn?.({ turn: turns, bot, response, results: [], usage: response.usage });
          }
          const late = consumeUnreadUserMessages(world, bot.id);
          if (late.length) {
            unrepliedIncoming.push(...late);
            hadUserChat = true;
            repliedUser = false;
            nudgePending = true;
            messages.push(
              { role: "assistant", content: response.content },
              { role: "user", content: formatIncomingUserMessages(late) },
            );
            continue;
          }
          if (!nudged && ((chatOnly && !repliedUser) || (!chatOnly && plan.actions.length === 0))) {
            nudged = nudgePending = true;
            messages.push(
              { role: "assistant", content: response.content },
              { role: "user", content: chatOnly ? CHAT_NUDGE : TOOL_NUDGE },
            );
            continue;
          }
          if (runUsage.calls > 0) {
            emitTrace("summary", "本轮收尾", plan.cursor, thought || "结束本轮", true, summaryUsage());
          }
          return { nextWakeIn: DEFAULT_WAKE_MINUTES, ...(thought ? { summary: thought } : {}) };
        }

        const results: Array<{ name: string; result: ToolResult }> = [];
        let bedtimeNote: string | undefined;
        let bedtimeAside: string | undefined;
        const sceneImages: ChatMessage[] = [];
        messages.push({ role: "assistant", content: response.content, toolCalls: response.toolCalls });

        let injectedMidDone = false;

        // 依次执行（不并行：工具会改世界状态）
        for (let i = 0; i < response.toolCalls.length; i++) {
          const call = response.toolCalls[i]!;
          if (call.name === "done") {
            response.recordOutcome?.(i, "请求结束本轮", plan.cursor);
            const late = consumeUnreadUserMessages(world, bot.id);
            if (late.length) {
              unrepliedIncoming.push(...late);
              hadUserChat = true;
              repliedUser = false;
              nudgePending = true;
              injectedMidDone = true;
              messages.push({
                role: "tool",
                content: JSON.stringify({ ok: false, error: "结束前收到用户新消息，请先处理并回复用户", time_cost_minutes: 0 }),
                toolCallId: call.id,
              });
              for (const skipped of response.toolCalls.slice(i + 1)) {
                messages.push({
                  role: "tool",
                  content: JSON.stringify({ ok: false, error: "因用户新消息先暂停本批后续调用", time_cost_minutes: 0 }),
                  toolCallId: skipped.id,
                });
              }
              messages.push({ role: "user", content: formatIncomingUserMessages(late) });
              break;
            }
            if (chatOnly && hadUserChat && !repliedUser && !nudged) {
              nudged = nudgePending = true;
              injectedMidDone = true;
              messages.push({
                role: "tool",
                content: JSON.stringify({ ok: false, error: CHAT_NUDGE, time_cost_minutes: 0 }),
                toolCallId: call.id,
              });
              for (const skipped of response.toolCalls.slice(i + 1)) {
                messages.push({
                  role: "tool",
                  content: JSON.stringify({ ok: false, error: "先回复用户后再结束", time_cost_minutes: 0 }),
                  toolCallId: skipped.id,
                });
              }
              break;
            }
            const summary = String(call.arguments.summary ?? "").trim();
            const rawWake = Number(call.arguments.next_wake_in ?? 5);
            const nextWakeIn = Number.isFinite(rawWake)
              ? Math.min(30, Math.max(1, Math.round(rawWake)))
              : 5;
            emitTrace("summary", "本轮收尾", plan.cursor, summary || "结束本轮", true, summaryUsage());
            opts.onTurn?.({ turn: turns, bot, response, results, usage: response.usage });
            return { nextWakeIn, ...(summary ? { summary } : {}),
              ...(!chatOnly && typeof call.arguments.aside === "string" ? { aside: call.arguments.aside } : {}),
              ...(!chatOnly && typeof call.arguments.note === "string" ? { pocketNote: call.arguments.note } : {}),
              ...(results.some(({ result }) => !result.ok) ? { recovery: true } : {}) };
          }

          emitTrace("tool_call", `调用 ${call.name}`, plan.cursor, JSON.stringify(call.arguments));
          opts.rehearsal?.(call,response.toolCalls.slice(i+1));
          const beforeGold = bot.wallet, beforeFood = bot.hunger;
          const attachSceneImage = (call.name === "see" || call.name === "wardrobe") && opts.visionEnabled?.()
            ? (png: Buffer, caption?: string) => sceneImages.push({
              role: "user",
              content: caption ?? "这是刚才 see 拍下的当前场景图，请结合画面继续决策。",
              images: [{ mimeType: "image/png", data: png }],
            })
            : undefined;
          const result: ToolResult =
            chatOnly && !CHAT_ONLY_TOOL_SCHEMAS.some((schema) => schema.function.name === call.name)
              ? { ok: false, time_cost_minutes: 0, now: world.snapshot(bot), error: "玩家聊天模式拒绝未授权工具，请先回复用户" }
              : call.name === "reply_user" && !chatOnly && !hadUserChat && opts.proactiveChat?.() === false
              ? {
                  ok: false,
                  time_cost_minutes: 0,
                  now: world.snapshot(bot),
                  error: "用户已关闭居民主动推送消息，请仅在收到用户新消息时再使用 reply_user",
                }
              : await executeTool(toolCtx, call.name, call.arguments, attachSceneImage, npcLlm);
          results.push({ name: call.name, result });
          opts.afterRehearsal?.(result);
          if (response.recordOutcome) {
            const gold = bot.wallet - beforeGold;
            const food = Math.round((bot.hunger - beforeFood)*10)/10;
            const changes = [gold ? (gold>0?"+":"")+gold+" G" : "", food ? "饱腹 "+(food>0?"+":"")+food : ""].filter(Boolean);
            const raw = JSON.stringify(result, (k,v)=>k==="now" || k==="images" ? undefined : v, 2);
            response.recordOutcome(i, (result.ok ? "成功" : "失败") + "\n" + (raw.length>12000 ? raw.slice(0,12000)+"…（已截断）" : raw), plan.cursor, changes.join(" · "));
          }
          const actuallySlept = result.ok && call.name === "sleep" && !result.待确认入睡;
          if (actuallySlept && typeof call.arguments.note === "string") bedtimeNote = call.arguments.note;
          if (!chatOnly && actuallySlept && typeof call.arguments.aside === "string") bedtimeAside = call.arguments.aside;
          emitTrace("tool_result", `${call.name} ${result.ok ? "成功" : "失败"}`, plan.cursor, summarizeToolResult(result), result.ok);
          if (call.name === "reply_user" && result.ok) {
            repliedUser = true;
            unrepliedIncoming.length = 0;
          }

          recordToolOutcome(toolCtx, call.name, call.arguments, result);

          messages.push({
            role: "tool",
            content: JSON.stringify(call.name === "look" && projectLook ? projectLook(result) : result),
            toolCallId: call.id,
          });
          if (call.name === "transfer_gold" && response.toolCalls.slice(i+1).some(c=>["talk","reply_user","reply_resident"].includes(c.name))) {
            for (const skipped of response.toolCalls.slice(i+1)) {
              messages.push({role:"tool",toolCallId:skipped.id,content:JSON.stringify({ok:false,error:"本步尚未执行。请根据转账回执重新决定后续行动和发言。"})});
            }
            break;
          }
          if (!chatOnly && !result.ok && ["farm","till","plant","water","harvest","go"].includes(call.name)) {
            for (const skipped of response.toolCalls.slice(i+1)) {
              messages.push({role:"tool",toolCallId:skipped.id,content:JSON.stringify({ok:false,error:"前一步失败，本步未执行，请按实际状态调整"})});
            }
            break;
          }
          const lastInteraction = plan.actions.at(-1)?.interaction;
          const waitingSeek = call.name === "go" && lastInteraction?.kind === "resident-seek" && lastInteraction.waiting === true;
          if (!chatOnly && result.ok && waitingSeek) {
            restoreUnrepliedIncoming();
            emitTrace("summary", "等候收尾", plan.cursor, "已安排等候，将在碰面或超时后继续决定", true, summaryUsage());
            opts.onTurn?.({ turn: turns, bot, response, results, usage: response.usage });
            return { nextWakeIn: 1 };
          }
          if (!chatOnly && result.ok && (call.name==="watch_tv" || call.name==="eat" ||
              plan.actions.at(-1)?.args?.action==="dream" || plan.actions.at(-1)?.target==="shallow_trip") && result.scheduled) {
            restoreUnrepliedIncoming();
            return {nextWakeIn:1};
          }
          if (!chatOnly && (bot.asleep || plan.actions.some(a => a.type === "sleep" && !a.interrupted))) break;
        }
        if (injectedMidDone) continue;

        // Supply all results for a batched tool call before the next user message.
        messages.push(...sceneImages);

        // 若执行工具期间用户又发了新消息，仅在下一轮仍能继续调模型时当场消费注入；否则留待外层补一次 chatOnly 唤醒。
        // 回家途中还没入睡，但排好睡眠后本轮已结束，未读消息留到下次。
        const retiring = !chatOnly && (bot.asleep || plan.actions.some(a => a.type === "sleep" && !a.interrupted));
        if (turns < maxTurns && (chatOnly || plan.remaining() > 0) && !retiring) {
          const midMessages = consumeUnreadUserMessages(world, bot.id);
          if (midMessages.length) {
            unrepliedIncoming.push(...midMessages);
            hadUserChat = true;
            repliedUser = false;
            messages.push({ role: "user", content: formatIncomingUserMessages(midMessages) });
          }
        }

        opts.onTurn?.({ turn: turns, bot, response, results, usage: response.usage });
        recovery = results.some(({ result }) => !result.ok);
        const allFailedThisTurn = results.length > 0 && results.every((r) => !r.result.ok);
        consecutiveFailedTurns = allFailedThisTurn ? consecutiveFailedTurns + 1 : 0;
        if (retiring) {
          restoreUnrepliedIncoming();
          if (runUsage.calls > 0) emitTrace("summary", "休息收尾", plan.cursor, "居民入睡，结束本轮", true, summaryUsage());
          return { nextWakeIn: DEFAULT_WAKE_MINUTES, aside: bedtimeAside, ...(bedtimeNote !== undefined ? { pocketNote: bedtimeNote } : {}) };
        }

        // A look between attempts doesn't make an already queued message deliver sooner.
        if (!chatOnly && !unrepliedIncoming.length && allFailedThisTurn &&
            results.every(r => r.result.queuedContact === true) && ++queuedContactRetries >= 2) {
          emitTrace("summary", "传话已排队", plan.cursor, "先执行已排好的动作，下一轮再联系", true, summaryUsage());
          return { nextWakeIn: DEFAULT_WAKE_MINUTES };
        }

        // 空计划反复查看同一时刻不会等到新结果。保留带参数的查询和用户对话。
        emptyLooks = plan.elapsed === 0 && results.length > 0 &&
          response.toolCalls.every(c => c.name === "look" && Object.keys(c.arguments ?? {}).length === 0)
          ? emptyLooks + 1 : 0;
        // 多人共用时钟。整批工具执行完再让出这一轮，不截断用户回复或店铺报价。
        if (world.bots.size > 1 && !chatOnly && !hadUserChat && !unrepliedIncoming.length &&
            !recovery && !currentCounterOffer(plan) && !results.some(r => r.result.待确认入睡) &&
            (emptyLooks >= 3 || (turns >= 8 && plan.elapsed >= 90) || (turns >= 12 && plan.elapsed >= 30))) {
          if (emptyLooks >= 3) {
            emitTrace("summary", "重复查看收尾", plan.cursor, "时间尚未推进，稍后再看", true, summaryUsage());
            return { nextWakeIn: DEFAULT_WAKE_MINUTES };
          }
          emitTrace("summary", "分段安排", plan.cursor, "先执行已排好的动作，再继续规划", true, summaryUsage());
          return { nextWakeIn: 1 };
        }

        // 连续多轮工具调用全部失败时提前收尾，避免死循环。
        if (consecutiveFailedTurns >= 3) {
          restoreUnrepliedIncoming();
          if (runUsage.calls > 0) emitTrace("summary", "连续失败收尾", plan.cursor, "工具连续失败，结束本轮", false, summaryUsage());
          return { nextWakeIn: DEFAULT_WAKE_MINUTES, recovery };
        }
      }

      // 转数用完，安全网收尾
      if (chatOnly && !repliedUser) restoreUnrepliedIncoming();
      if (runUsage.calls > 0) emitTrace("summary", "轮次上限收尾", plan.cursor, "达到单轮最大工具调用次数", true, summaryUsage());
      return { nextWakeIn: !chatOnly && !recovery && plan.elapsed > 0 && plan.remaining() <= 0 ? 1 : DEFAULT_WAKE_MINUTES, recovery };
    } finally {
      world.activeAgentBots.delete(bot.id);
    }
  };
  runAgent.prepare = async (bot, world, plan, ctx): Promise<PreparedTurn | undefined> => {
    if (ctx.channel === "resident_social") return undefined;
    const { messages } = initialMessages(bot, world, plan, ctx, false, opts.proactiveChat?.() !== false);
    try {
      const response = await opts.llm({ messages, tools: activeToolSchemas(world, false) }, { world, bot, plan, ...ctx });
      return { messages, ok: true, response };
    } catch (error) {
      return { messages, ok: false, error };
    }
  };
  runAgent.draft=async(bot,snapshot,plan,ctx,cancelled)=>{
    const day=snapshot.day, at=plan.cursor, id=bot.id;
    const steps:{name:string;args:Record<string,unknown>;plots:Map<string,string>;cost:number;created?:string}[]=[];
    const boundary=new Error("正式唤醒后继续");
    let pending:ToolCall|undefined;
    let deferred:ToolCall[]|undefined;
    let before=bot.wallet;
    let crops=new Map<string,string>();
    const runner=makeAgentRunner({...opts,onTrace:undefined,onTurn:undefined,npcDialogueLlm:undefined,
      llm:async(req,meta)=>{
        if(cancelled())throw boundary;
        const response=await opts.llm(req,meta);
        return {...response,recordOutcome:undefined};
      },
      rehearsal(call,following=[]){
        if(cancelled())throw boundary;
        if(["look","search_memory","read_note"].includes(call.name))return;
        if(call.name==="farm"&&Array.isArray(call.arguments.steps)&&
            call.arguments.steps.every(step=>step?.action!=="till"))return;
        if(!["go","water","plant","harvest","store","craft","visit","shop","fish"].includes(call.name)||
            (call.name==="shop" && call.arguments.action!=="buy")||
            (call.name==="visit" && call.arguments.action!=="buy")){
          deferred=structuredClone([call,...following]);
          throw boundary;
        }
        pending=structuredClone(call);
        before=bot.wallet;
        crops=new Map(snapshot.farm.plots.map(p=>[p.id,p.crop?.id??""]));
      },
      afterRehearsal(outcome){
        if(!outcome.ok)throw boundary;
        if(!pending)return;
        const {name,arguments:args}=pending;
        pending=undefined;
        const last=plan.actions.at(-1);
        const tiles=last?.args?.workTiles;
        const plots=new Map<string,string>();
        if(["water","plant","harvest"].includes(name)){
          if(!Array.isArray(tiles)||last?.type!==name)throw boundary;
          for(const tile of tiles){
            if(!tile.id)throw boundary;
            plots.set(tile.id,crops.get(tile.id)??"");
          }
        }
        const machine=name==="craft"&&last?.type==="craft"?last.target:undefined;
        if(machine&&args.action==="load")args.target=machine;
        steps.push({name,args,plots,cost:Math.max(0,before-bot.wallet),created:args.action==="make"?machine:undefined});
      }
    });
    let result:AgentResult|undefined;
    try{result=await runner(bot,snapshot,plan,ctx);}
    catch(err){if(err!==boundary)throw err;}
    if(cancelled()||(!result&&!steps.length&&!deferred))return;
    let used=false;
    return async(world,resident,live)=>{
      const retry={nextWakeIn:1,recovery:true};
      if(used||cancelled()||world.day!==day||live.cursor!==at||resident.id!==id||world.bots.get(id)!==resident)return retry;
      used=true;
      let changed=false;
      const machines=new Map<string,string>();
      for(const {name,args,plots,cost,created} of steps){
        if(cancelled()||unreadUserMessages(world,id).length)return retry;
        const replayPlots=new Set<string>();
        for(const [key,crop] of plots){
          const p=world.farm.plots.find(p=>p.id===key);
          if(!p||(p.crop?.id??"")!==crop||(name==="water"&&p.wateredToday)||(name==="harvest"&&(!p.crop||p.crop.stage<4))){
            changed=true;
            continue;
          }
          replayPlots.add(key);
        }
        if (plots.size > replayPlots.size) {
          const why = name==="harvest" ? "原定成熟作物已不在" : name==="water" ? "浇水状态或作物已变" : "地块已变";
          recordToday(resident,live.cursor,`跳过${plots.size-replayPlots.size}格：${why}。`);
        }
        if(plots.size&&!replayPlots.size)continue;
        if(resident.wallet<cost){changed=true;recordToday(resident,live.cursor,"余额不足，需重排 "+name);continue;}
        const mapped=name==="craft"&&typeof args.target==="string"&&machines.get(args.target);
        const input=plots.size?{...args,count:replayPlots.size}:mapped?{...args,target:mapped}:args;
        const target={world,bot:resident,plan:live,replayPlots:plots.size?replayPlots:undefined};
        const outcome=await executeTool(target,name,input);
        const placed=live.actions.at(-1)?.target;
        if(created&&outcome.ok&&placed)machines.set(created,placed);
        recordToolOutcome(target,name,input,outcome);
        if(!outcome.ok)changed=true;
      }
      if(!changed&&deferred&&!cancelled()&&!unreadUserMessages(world,id).length){
        const first=deferred;
        let consumed=false;
        const resume=makeAgentRunner({...opts,llm:async(req,meta)=>{
          if(consumed)return opts.llm(req,meta);
          consumed=true;
          return {content:null,toolCalls:first};
        }});
        return resume(resident,world,live,ctx);
      }
      return changed||!result?retry:result;
    };
  };
  return runAgent;
}

/** Only call on an accepted plan, never on an MCP rehearsal. */
export function recordToolOutcome({bot, world, plan}: ToolCtx, name: string, args: Record<string, unknown>, result: ToolResult) {
  const action = String(args.action ?? "list").toLowerCase();
  if (["look", "see", "search_memory", "expand_memory", "read_note"].includes(name) ||
      (name === "wardrobe" && ["list", "look", "mirror", "preview", "orders"].includes(action)) ||
      (name === "craft" && action === "list") || ((name === "shared_activity" || name === "joint_plan") && action === "list")) return;
  if (!result.ok) {
    recordToday(bot, plan.cursor, `尝试 ${name}，没成（${String(result.error ?? "")}）`);
    return;
  }
  if (["complete_commitment", "personal_goal", "joint_plan", "write_note", "reflect_self", "reflect_relationship"].includes(name) ||
      result.scheduled === true || result.conversationClosed === true) return;
  if (name !== "reply_user") world.log("action", memoryLine(world, name, args, result, plan.cursor), bot.name);
  pushMemory(bot, world, name, args, result, plan.cursor);
}

function pushMemory(
  bot: Bot,
  world: GameWorld,
  toolName: string,
  args: Record<string, unknown>,
  result: ToolResult,
  at = world.time,
): void {
  const importance =
    toolName === "harvest" || toolName === "shop" ? 6 : toolName === "sleep" ? 4 : 3;
  bot.memory.push({
    at,
    text: memoryLine(world, toolName, args, result, at),
    importance,
  });
  trimMemory(bot);
}

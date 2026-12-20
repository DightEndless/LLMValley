import type { AgentCaller } from "../agent/loop.ts";
import { socialContext } from "../core/town-life.ts";
import { DAY_START, MINUTES_PER_DAY } from "../types.ts";

const FARM_WORK = new Set(["water", "harvest", "plant"]);

export function makeHybridLLM({ llm, fallback }: { llm: AgentCaller; fallback: AgentCaller }): AgentCaller {
  return async (request, ctx) => {
    const { bot, world, plan } = ctx;
    const priorCalls = request.messages.flatMap((message) => message.toolCalls ?? []);
    if (ctx.recovery || ctx.interrupted || world.time % MINUTES_PER_DAY === DAY_START ||
      bot.position.map !== "farm" || socialContext(world, bot, plan.cursor).nearby.length ||
      bot.commitments.some((entry) => !entry.done && world.day > entry.dueDay) ||
      priorCalls.some((call) => !FARM_WORK.has(call.name))) {
      return llm(request, ctx);
    }

    // 先看规则准备做什么；买卖、跨图和拜访仍由真人格模型决定。
    const decision = await fallback(request, ctx);
    const calls = decision.toolCalls;
    const routine = calls.length > 0 && calls.every((call) => FARM_WORK.has(call.name) || call.name === "done") &&
      (calls.some((call) => FARM_WORK.has(call.name)) || priorCalls.length > 0);
    return routine ? decision : llm(request, ctx);
  };
}

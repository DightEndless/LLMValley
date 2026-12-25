// ============================================================
// 假 LLM —— 不花一分钱验证时序
//
// 两种模式：
//   1. 脚本模式：按轮次返回固定调用，用于精确测时间推进
//   2. 规则模式：读即时状态做简单决策，用于跑完整的农事周期
//
// 规则模式不是要写个小 AI，而是给引擎一个「能自己走完一天」的驱动，
// 这样验证的才是真时序，不是背台词。
// ============================================================

import type { LLMCaller, LLMResponse, ToolCall } from "./llm.ts";
import type { AgentCaller } from "../agent/loop.ts";
import { BREAD, cheapestSeedPrice, cropById, crops, type CropDef } from "../data/game-data.ts";
import { DEFAULT_WAKE_MINUTES, MINUTES_PER_DAY } from "../types.ts";
import { DAYS_PER_SEASON, seasonForDay } from "../core/time.ts";
import { isShopOpen } from "../core/calendar.ts";
import type { AreaId } from "../types.ts";
import { LANDMARKS } from "../data/town-life.ts";
import { canReply, socialContext } from "../core/town-life.ts";
import { affordableFieldCount, MAP_LABEL } from "../agent/tools.ts";

let callIdSeq = 0;
function tc(name: string, args: Record<string, unknown> = {}): ToolCall {
  return { id: `fake_${callIdSeq++}`, name, arguments: args };
}

function countAssistantTurns(messages: Array<{ role: string }>): number {
  return messages.filter((m) => m.role === "assistant").length;
}

function done(summary: string, nextWakeIn = DEFAULT_WAKE_MINUTES): LLMResponse {
  return { content: null, toolCalls: [tc("done", { summary, next_wake_in: nextWakeIn })] };
}

// ============================================================
// 1. 脚本模式
// ============================================================

export interface ScriptedTurn {
  toolCalls: ToolCall[];
  content?: string | null;
}

export function makeScriptedLLM(script: ScriptedTurn[]): LLMCaller {
  return async ({ messages }): Promise<LLMResponse> => {
    const turn = countAssistantTurns(messages);
    const step = script[turn];
    if (!step) return done("这一轮忙完了");
    return { content: step.content ?? null, toolCalls: step.toolCalls };
  };
}

// ============================================================
// 2. 规则模式 —— 同一轮内也读取前一步工具更新过的状态
// ============================================================

const FIELD_IDS: AreaId[] = ["north_field", "east_field", "south_field"];
const STARTER_SEED = cropById("parsnip")!;
const TARGET_PLANTED = 32;
const FOOD_RESERVE = 40;
// 补种时多留一份面包钱，避免把新卖的收成几乎全换成种子。
const REPLANT_RESERVE = FOOD_RESERVE + BREAD.price;

function use(name: string, args: Record<string, unknown> = {}): LLMResponse {
  return { content: null, toolCalls: [tc(name, args)] };
}

export function makeFarmerLLM(options: { townSocial?: boolean } = {}): AgentCaller {
  return async ({ messages }, { bot, world, plan, chatOnly, channel, socialMessages }) => {
    if (channel === "resident_social") {
      if (countAssistantTurns(messages) > 0) return use("done");
      const incoming = socialMessages?.find((message) => message.botId === bot.id && message.heardTurns.length > 0);
      return incoming
        ? use("reply_resident", { thread_id: incoming.threadId, text: "听到了，等手头忙完再聊。", tone: "friendly" })
        : use("done");
    }
    const lastReplyIdx = messages.findLastIndex(
      (m) => m.role === "assistant" && m.toolCalls?.some((c) => c.name === "reply_user"),
    );
    const hasPendingUserChat = messages.some(
      (m, i) => i > lastReplyIdx && m.role === "user" && typeof m.content === "string" && m.content.includes("【用户刚刚插队发来消息】"),
    );
    if (hasPendingUserChat) {
      const status = bot.currentAction?.desc ?? (bot.asleep ? "准备休息了" : `正在${MAP_LABEL[bot.position.map] ?? bot.position.map}活动`);
      return use("reply_user", { text: `收到！我这边${status}，已记下你的消息。` });
    }
    if (chatOnly) {
      return done("已回复用户消息");
    }

    const hour = (plan.cursor % MINUTES_PER_DAY) / 60;
    const tavernTime = options.townSocial && world.bots.size > 1 && hour >= 16 && hour < 20 && bot.energy >= 8;
    if (bot.asleep || countAssistantTurns(messages) >= 2) {
      return tavernTime ? done("歇歇脚", 15) : done("忙了一阵");
    }
    // 周日百货停业，周六保留一天的口粮；收工前也先检查是否需要吃饭。
    const bread = bot.bag.find(item => item.id === BREAD.id);
    if (bot.hunger < 45 && bread) return use("eat", { item: BREAD.name });
    if (hour >= 20) return use("sleep");
    if (isShopOpen("shop_general", world.day) && !isShopOpen("shop_general", world.day + 1)) {
      const reserve = Math.min(3 - (bread?.count ?? 0), Math.floor((bot.wallet - BREAD.price) / BREAD.price));
      if (reserve > 0) return use("shop", { action: "buy", item: BREAD.name, count: reserve });
    }

    if (tavernTime) {
      const tavern = LANDMARKS[2].position;
      if (bot.position.map !== tavern.map) {
        return countAssistantTurns(messages) ? done("晚些再去酒馆", 25) : use("go", { place: "酒馆" });
      }
      if (plan.actions.some((action) => action.interaction)) return done("在酒馆歇歇脚", 15);
      const dayStart = world.time - world.time % MINUTES_PER_DAY;
      const nearby = socialContext(world, bot, plan.cursor + 5).nearby.flatMap((peer) => "botId" in peer ? [peer.botId] : []);
      const today = world.townLife.threads.filter((thread) => thread.turns[0]!.at >= dayStart);
      const reply = today.find((thread) => canReply(thread, bot.id) &&
        !thread.turns.some((turn) => turn.speakerId === bot.id) &&
        thread.participants.every((id) => id === bot.id || nearby.includes(id)));
      if (reply && plan.hasBudget(5)) return use("talk", {
        thread_id: reply.id, text: "正好有空。明天路过广场，再看看公告栏添了什么。", tone: "friendly",
      });
      if (bot.id === "bot_1" && nearby.length && !today.some((thread) => thread.participants[0] === bot.id) && plan.hasBudget(5)) {
        return use("talk", { to: nearby.slice(0, 3), text: "坐一会儿吧。忙了一天，你们今天过得怎么样？", tone: "friendly" });
      }
      if (plan.hasBudget(30)) return use("visit", { place: "shop_tavern", action: "gather" });
      return done("今天就聊到这儿", 15);
    }

    const produce = bot.bag.find((item) => item.kind === "crop");
    const fields = FIELD_IDS.map((id) => {
      const plots = world.farm.plots.filter((p) => p.area === id);
      return {
        id,
        planted: plots.filter((p) => p.crop).length,
        ready: plots.some((p) => (p.crop?.stage ?? 0) >= 4),
        dry: plots.filter((p) => p.crop && !p.wateredToday).length,
        empty: plots.some((p) => p.tilled && !p.crop),
        untilled: plots.some((p) => !p.tilled),
      };
    });
    const planted = fields.reduce((sum, field) => sum + field.planted, 0);
    const generalShopOpen = isShopOpen("shop_general", world.day);

    if (bot.hunger < 40) {
      const food = bot.bag.find((item) => item.kind === "food");
      if (food) return use("eat", { item: food.name });
      if (generalShopOpen && (bot.wallet >= FOOD_RESERVE || (bot.wallet >= BREAD.price && planted > 0 && !produce))) {
        return use("shop", { action: "buy", item: BREAD.name, count: 1 });
      }
      if (produce) return use("eat", { item: produce.name });
    }

    const ready = fields.find((field) => field.ready);
    if (ready) {
      if (bot.position.map !== "farm") return use("go", { place: "farm" });
      return use("harvest", { area: ready.id });
    }

    // 留下面包等口粮，只卖收成（麦金百货周日休息时顺延到周一卖出）。
    if (produce && generalShopOpen) {
      return use("shop", { action: "sell", item: produce.name, count: produce.count });
    }

    // 不依赖背包里有种子：先照顾已投入的钱和还没成熟的作物。
    const dry = fields.find((field) => field.dry > 0);
    if (dry) {
      if (bot.position.map !== "farm") return use("go", { place: "farm" });
      const count = affordableFieldCount({ bot, world, plan }, dry.id, "water");
      if (count > 0) return use("water", { area: dry.id, count });
      return done("今天浇不动了", 180);
    }

    // 周日商店休息，前一天给即将收空的田留一份种子。
    if (planted >= TARGET_PLANTED && generalShopOpen && !isShopOpen("shop_general",world.day+1) &&
        !bot.bag.some(i=>i.kind==="seed" && cropById(i.id)?.seasons.includes(world.season))) {
      const seed = crops().filter(c=>c.seasons.includes(world.season) && c.seedBuyPrice>0 &&
        c.seasons.includes(seasonForDay(world.day+1+c.growDays,world.townProfile?.initialSeason)))
        .sort((a,b)=>a.seedBuyPrice-b.seedBuyPrice)[0];
      if (seed && bot.wallet >= cheapestSeedPrice(seed)+REPLANT_RESERVE)
        return use("visit",{place:"shop_general",action:"buy",item:seed.seedName,count:1});
    }
    if (planted < TARGET_PLANTED) {
      const lastDayOfSeason = Math.ceil(world.day / DAYS_PER_SEASON) * DAYS_PER_SEASON;
      const canMature = (crop: CropDef) => crop.seasons.includes(world.season) &&
        (world.day + crop.growDays <= lastDayOfSeason || crop.seasons.includes(seasonForDay(lastDayOfSeason + 1, world.townProfile?.initialSeason)));
      const seed = bot.bag.find((item) => {
        const crop = item.kind === "seed" ? cropById(item.id) : undefined;
        return crop && canMature(crop);
      });
      if (seed) {
        if (bot.position.map !== "farm") return use("go", { place: "farm" });
        const empty = fields.find((field) => field.empty);
        if (empty) return use("plant", { area: empty.id, seed: seed.name });
        const untilled = fields.find((field) => field.untilled);
        if (untilled) {
          const count = affordableFieldCount({ bot, world, plan }, untilled.id, "till");
          if (count > 0) return use("till", { area: untilled.id, count });
        } else if (bot.energy >= 10 && plan.hasBudget(20)) {
          const count = Math.min(8, Math.max(1, Math.floor((bot.energy - 4) / 2)));
          return use("till", { area: "north_field", count });
        }
      } else if (generalShopOpen) {
        const crop = crops().filter(canMature).sort((a, b) => a.seedBuyPrice - b.seedBuyPrice)[0];
        if (crop) {
          const price = cheapestSeedPrice(crop);
          if (bot.wallet >= price + REPLANT_RESERVE || (planted === 0 && bot.wallet >= price)) {
            if (bot.position.map !== "town") return use("go", { place: "town" });
            const budget = Math.max(price, bot.wallet - REPLANT_RESERVE);
            const count = Math.min(TARGET_PLANTED - planted, Math.floor(budget / price));
            return use("visit", { place: "shop_general", action: "buy", item: crop.seedName, count });
          }
        }
      }
    }

    if (bot.position.map !== "farm") return use("go", { place: "farm" });
    return done("今天地里的活儿差不多了", 180);
  };
}

// ============================================================
// 3. 预设脚本
// ============================================================

/** 精确测时间推进用 */
export const FARMER_DAY: ScriptedTurn[] = [
  { toolCalls: [tc("look")] },
  {
    toolCalls: [
      tc("till", { area: "north_field" }),
      tc("plant", { area: "north_field", seed: STARTER_SEED.seedName }),
    ],
  },
  { toolCalls: [tc("water", { area: "north_field" })] },
  { toolCalls: [tc("done", { summary: "种下第一批防风草，浇了水", next_wake_in: 180 })] },
];

import type { Bot, DiaryEntry, MonthlyChronicle, WeeklyChronicle } from "../types.ts";
import { MINUTES_PER_DAY } from "../types.ts";
import { paymentFacts } from "./wallet-ledger.ts";
import type { GameWorld } from "./world.ts";

type Writer<Input> = (input: Input, bot: Readonly<Pick<Bot, "id" | "name">>) => string | Promise<string>;
export type DiaryWriter = (draft:Readonly<DiaryEntry>, bot:Readonly<Pick<Bot,"id"|"name">> & {
  feelings?:string[]; reflect?:(args:Record<string,unknown>)=>void;
}) => string | Promise<string>;
export type WeeklyWriter = Writer<ReadonlyArray<Readonly<DiaryEntry>>>;
export type MonthlyWriter = Writer<ReadonlyArray<Readonly<WeeklyChronicle>>>;

export function draftWeek(span: { number: number; fromDay: number; toDay: number }, season: string, diaries: readonly DiaryEntry[]): WeeklyChronicle {
  const { number, ...days } = span;
  return { week: number, ...days, season, text: diaries.map((d) => `第 ${d.day} 天：${d.text}`).join("\n") || "本周没有日记。" };
}

export function draftMonth(span: { number: number; fromDay: number; toDay: number }, season: string, weeks: readonly WeeklyChronicle[]): MonthlyChronicle {
  const { number, ...days } = span;
  const themes = [
    /完工|落成|解锁|首通|培育至|升至|获奖|地契|结题|种下/u,
    /完成|收获|钓到|挖到|采到/u,
    /约定|说：|聊|小聚|送给/u,
    /卖了|收入/u,
  ];
  const text = weeks.map((week) => {
    const facts = week.text.replace(/(^|\n)第 \d+ 天：/gu, "$1").split(/[；。\n]+/u).filter(Boolean);
    const highlights = new Set(themes.flatMap((theme) => facts.findLast((fact) => theme.test(fact)) ?? []));
    if (!highlights.size && facts[0]) highlights.add(facts[0]);
    return `第 ${week.week} 周：${[...highlights].join("；")}。`;
  }).join("\n");
  return { month: number, ...days, season, text: text || "本月没有周记。" };
}

export function draftDiary(world: GameWorld, bot: Bot): DiaryEntry {
  const start = (world.day - 1) * MINUTES_PER_DAY;
  const facts = new Map<string, string>();
  const milestones: string[] = [];
  const add = (kind: string, text: string) => facts.set(kind, text.slice(0, 60));
  for (let i = world.events.length - 1; i >= 0; i--) {
    const event = world.events[i]!;
    if (event.at < start) break;
    const isThisBot = event.botId ? event.botId === bot.id : event.bot === bot.name;
    if (event.category === "milestone" && ((!event.bot && !event.botId) || isThisBot)) {
      const clean = event.text.slice(0, 72);
      if (!milestones.includes(clean)) milestones.unshift(clean);
      continue;
    }
    if (!isThisBot || facts.has(event.type)) continue;
    if (event.type.startsWith("day_action:") || ["fishing_result", "forage_result", "mine_result"].includes(event.type)) {
      add(event.type, event.text);
    }
  }
  const botTalk = world.townLife.threads.filter((thread) => thread.participants.includes(bot.id))
    .flatMap((thread) => thread.turns.filter((turn) => turn.at >= start))
    .sort((a, b) => a.at - b.at).at(-1);
  if (botTalk) {
    const speaker = world.bots.get(botTalk.speakerId)?.name;
    add("对话", `${botTalk.speakerId === bot.id ? "我说" : `${speaker}说`}：「${botTalk.text.slice(0, 40)}」`);
  }
  const npcTalk = world.recentDialogues.findLast((line) => line.at >= start && line.toId === bot.id);
  if (npcTalk) add("NPC 对话", `和${npcTalk.fromName}聊了聊：${npcTalk.text.slice(0, 40)}`);
  const highlightGroups = [
    ["day_action:harvest", "fishing_result", "forage_result", "mine_result"],
    ["day_action:water", "day_action:plant", "day_action:till"],
    ["day_action:landmark", "day_action:shop", "day_action:go"],
    ["对话", "NPC 对话"],
  ];
  const dailyParts = [...new Set([
    ...highlightGroups.flatMap((group) => group.find((kind) => facts.has(kind)) ?? []),
    ...facts.keys(),
  ])].map((kind) => facts.get(kind)!);
  const payments = paymentFacts(world,bot.id).map(text=>"账本："+text);
  const combined = [...payments.slice(-2), ...milestones.slice(0, 3), ...dailyParts].slice(0, 6);
  const events = [...(bot.todayLog ?? []), ...payments];
  const text = combined.length ? `${combined.join("；")}。`
    : events?.length ? `${events.slice(0, 3).map((event) => event.slice(6, 66)).join("；")}。`
      : "今天没安排什么特别的事。";
  return { day: world.day, season: world.season, text, ...(events?.length ? { events } : {}) };
}

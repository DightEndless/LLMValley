import type { Bot, NpcState } from "../types.ts";
import type { GameWorld } from "./world.ts";

// Each entry represents one fact. Never forward the speaker's entire notebook.
const facts: Record<string, [string, RegExp, RegExp, string?]> = {
  bait: ["野浆果能当鱼饵", /野浆果|野莓/, /当.{0,3}饵|挂钩|钓.{0,4}鱼|钓月光锦鲤|锦鲤喜欢/, "上回说的野浆果，后来拿去钓鱼了吗？"],
  rod_mine: ["换铜钓竿要用铜锭", /鱼竿|钓竿/, /铜锭|铜矿.{0,6}炼/, "上回聊到铜钓竿，后来有空去矿洞了吗？"],
  can_mine: ["铜锭能用来升级水壶", /水壶/, /铜锭|铜矿.{0,6}炼/],
  sprinkle: ["铜锭能做基础洒水器", /洒水器/, /铜锭/, "后来试过洒水器了吗？早晨能多睡一会儿吗？"],
  pen: ["低矮围栏能养鸡", /低矮.{0,3}围栏/, /[养住圈].{0,4}鸡/, "上回聊到养鸡，你还在考虑吗？"],
  cow_care: ["半高围栏能养牛", /半高.{0,3}围栏/, /养.{0,4}牛|住.{0,4}牛/],
  hay: ["牧草可以自己种", /牧草/, /种子|自己种/, "上次说的牧草，后来播下去了吗？"],
  eggs: ["鸡蛋能用蛋黄酱机加工", /鸡蛋|颗蛋|特大蛋/, /蛋黄酱机/],
  milk: ["牛奶能用奶酪机加工", /牛奶|鲜奶|大瓶奶/, /奶酪机/],
  oil: ["压榨机能把鱼榨成油", /压榨机/, /鱼油|鱼.{0,4}榨成油/],
  juice: ["水果能用压榨机榨汁", /水果|果子/, /压榨机/],
  books: ["图书馆翻修后可查工程科自动化资料", /图书馆.{0,4}翻修/, /工程科.{0,12}自动化/],
  root_soil: ["树根润露能用于配制高级沃土肥", /树根润露/, /高级沃土肥/],
};

export function hearLessons(listener: Bot, speaker: Bot | NpcState, day: number, text: string, question = "") {
  for (const [key, [, a, b]] of Object.entries(facts)) {
    if (listener.neighborLessons?.some(l => l.key === key)) continue;
    if ("wallet" in speaker) {
      if (!speaker.neighborLessons?.some(l => l.key === key)) continue;
    }
    const parts = text.replace(/不过/g,"").match(/[^。！？!?；\n]+[。！？!?；]?/g) ?? [];
    const uncertain = /[不没否吗么?？]|也许|可能|听错|据说|好像|别用|无法/;
    const spoken = parts.some((s,i) => {
      if (uncertain.test(s)) return false;
      if (key === "rod_mine" && /钓竿|鱼竿/.test(question) && !/水壶|镐|锄/.test(question+s) && /铜制.*铜锭/.test(s)) return true;
      if (!a.test(s)) return false;
      if (key === "bait" && /锦鲤最爱吃/.test(s)) return true;
      if (key === "pen" && /鸡配个低矮围栏/.test(s)) return true;
      if (b.test(s)) return true;
      const next = parts[i+1]?.trim() ?? "";
      return /^(它|这种|用它|要|需要|\d+\s*G|加|得用)/.test(next) &&
        !uncertain.test(next) && b.test(next);
    });
    if (spoken) (listener.neighborLessons ??= []).push({ key, source: speaker.id, day });
  }
}

export function lessonRecall(world: GameWorld, bot: Bot) {
  return (bot.neighborLessons ?? []).filter(l => facts[l.key]).slice(-3).map(l =>
    `${world.npcs.get(l.source)?.name ?? world.bots.get(l.source)?.name ?? "邻居"}说过：${facts[l.key]![0]}`);
}

export function neighborFollowup(world: GameWorld, npc: NpcState, bot: Bot, text: string) {
  if (!/^(早安|早上好|你好|下午好|晚上好|好久不见|最近怎么样)[呀啊啦！!，。？?\s]*$/.test(text.trim())) return;
  const prior = bot.neighborLessons?.find(l => l.source === npc.id && !l.followed &&
    l.day < world.day && world.day - l.day <= 7 && facts[l.key]?.[3]);
  if (!prior) return;
  return { id:"follow_"+prior.key, line:facts[prior.key]![3]!, asked:false, said:/上回|上次|后来/ };
}

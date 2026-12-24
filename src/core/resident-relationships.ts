import type { Bot, DialogueThread, Item, RelationshipFact, ResidentRelationship, ResidentRelationshipLabel, ResidentRelationshipPreset, SharedActivity } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { remember } from "./memory.ts";
import { residentPosition } from "./resident-presence.ts";

export const RELATIONSHIP_LABELS: Record<ResidentRelationshipLabel, string> = {
  stranger: "陌生人", neighbor: "邻居", friend: "朋友", family: "家人",
  business_partner: "经营搭档", rival: "竞争对手", lover: "恋人", custom: "自定义",
};
const initialAffinity: Record<ResidentRelationshipLabel, number> = {
  stranger: 0, neighbor: 5, friend: 35, family: 60, business_partner: 30, rival: 10, lover: 70, custom: 15,
};
const validLabel = (value: unknown): value is ResidentRelationshipLabel =>
  typeof value === "string" && Object.hasOwn(RELATIONSHIP_LABELS, value);
const shortText = (value: unknown, max: number) => value === undefined || typeof value === "string" && value.length <= max;

export function validateRelationshipPresets(world: GameWorld, input: unknown):
  { ok: true; presets: ResidentRelationshipPreset[] } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false, error } as const);
  if (input === undefined) return { ok: true, presets: [] };
  if (!Array.isArray(input) || input.length > world.bots.size) return fail("relationships 必须是已有居民的关系数组");
  const presets: ResidentRelationshipPreset[] = [];
  const peers = new Set<string>();
  for (const value of input) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail("每项关系设定必须是对象");
    const entry = value as Record<string, unknown>;
    if (typeof entry.withId !== "string" || !world.bots.has(entry.withId) || peers.has(entry.withId)) return fail("关系对象须为不重复的已有居民 ID");
    if (!validLabel(entry.label)) return fail("关系标签无效");
    if (entry.allowRomance !== undefined && typeof entry.allowRomance !== "boolean") return fail("allowRomance 必须是布尔值");
    if (entry.label === "lover" && entry.allowRomance !== true) return fail("恋人预设需要明确开启允许发展恋爱倾向");
    if (!shortText(entry.customLabel, 32) || entry.label === "custom" && (typeof entry.customLabel !== "string" || !entry.customLabel.trim())) return fail("自定义关系需填写 1–32 字标签");
    if (!shortText(entry.impression, 500) || !shortText(entry.peerImpression, 500)) return fail("双方初始印象各最多 500 字");
    if (!shortText(entry.sharedHistory, 1000)) return fail("共同往事最多 1000 字");
    peers.add(entry.withId);
    presets.push({ withId: entry.withId, label: entry.label, allowRomance: entry.allowRomance === true,
      ...(entry.label === "custom" ? { customLabel: (entry.customLabel as string).trim() } : {}),
      ...(typeof entry.impression === "string" ? { impression: entry.impression.trim() } : {}),
      ...(typeof entry.peerImpression === "string" ? { peerImpression: entry.peerImpression.trim() } : {}),
      ...(typeof entry.sharedHistory === "string" ? { sharedHistory: entry.sharedHistory.trim() } : {}) });
  }
  return { ok: true, presets };
}

export function defaultRelationship(): ResidentRelationship {
  return { label: "neighbor", allowRomance: false, initialImpression: "", impression: "", evidenceIds: [], experiences: [] };
}
function relationship(bot: Bot, peerId: string): ResidentRelationship {
  const states = bot.residentRelationships ??= Object.create(null) as Record<string, ResidentRelationship>;
  if (!Object.hasOwn(states, peerId)) states[peerId] = defaultRelationship();
  return states[peerId]!;
}

export function applyRelationshipPresets(world: GameWorld, bot: Bot, presets: readonly ResidentRelationshipPreset[]): void {
  for (const preset of presets) {
    const peer = world.bots.get(preset.withId)!;
    for (const [self, other, impression] of [[bot, peer, preset.impression], [peer, bot, preset.peerImpression]] as const) {
      const state = relationship(self, other.id);
      Object.assign(state, { label: preset.label, allowRomance: preset.allowRomance === true,
        initialImpression: impression ?? "", impression: impression ?? "",
        ...(preset.customLabel ? { customLabel: preset.customLabel } : {}) });
      self.relationships.set(other.id, initialAffinity[preset.label]);
    }
    const text = `${bot.name}与${peer.name}的入住关系设定：${preset.customLabel ?? RELATIONSHIP_LABELS[preset.label]}${preset.sharedHistory ? `；共同往事（开局设定）：${preset.sharedHistory}` : ""}`;
    publishFact(world, { id: `preset:${bot.id}:${peer.id}`, at: world.time, kind: "preset", participants: [bot.id, peer.id], text, importance: 8 },
      (self, other) => `我与${other.name}以${preset.customLabel ?? RELATIONSHIP_LABELS[preset.label]}的关系开始生活。${preset.sharedHistory ?? ""}`);
  }
}

type Observation = (self: Bot, peer: Bot) => string;
type Gain = (self: Bot, peer: Bot) => number;
function retainFacts(facts: RelationshipFact[]): void {
  while (facts.length > 200) {
    let least = 0;
    for (let i = 1; i < facts.length; i++) {
      if (facts[i]!.importance < facts[least]!.importance ||
        facts[i]!.importance === facts[least]!.importance && facts[i]!.at < facts[least]!.at) least = i;
    }
    facts.splice(least, 1);
  }
}
function changeAffinity(world: GameWorld, self: Bot, peer: Bot, amount: number, dialogue = false): void {
  const state = relationship(self, peer.id);
  if (state.daily?.day !== world.day) state.daily = { day: world.day, dialogueGain: 0, actionGain: 0 };
  const budget = dialogue ? "dialogueGain" : "actionGain";
  const gain = amount > 0 ? Math.min(amount, (dialogue ? 3 : 12) - state.daily[budget]) : amount;
  if (gain > 0) state.daily[budget] += gain;
  if (gain !== 0 || dialogue) self.relationships.set(peer.id, Math.max(0, Math.min(100, (self.relationships.get(peer.id) ?? 0) + gain)));
  if (["stranger", "neighbor"].includes(state.label) && (self.relationships.get(peer.id) ?? 0) >= 30) state.label = "friend";
}

function publishFact(world: GameWorld, fact: RelationshipFact, observe: Observation, gain?: Gain): boolean {
  const facts = world.townLife.relationshipFacts ??= [];
  if (facts.some((entry) => entry.id === fact.id)) return false;
  facts.push(structuredClone(fact));
  retainFacts(facts);
  for (const id of fact.participants) {
    const self = world.bots.get(id);
    if (!self) continue;
    for (const otherId of fact.participants) {
      const peer = world.bots.get(otherId);
      if (!peer || peer.id === self.id) continue;
      const state = relationship(self, peer.id);
      const observation = observe(self, peer);
      state.experiences.push({ factId: fact.id, at: fact.at, observation, importance: fact.importance });
      if (state.experiences.length > 24) state.experiences.splice(0, state.experiences.length - 24);
      if (gain) changeAffinity(world, self, peer, gain(self, peer), fact.kind === "dialogue");
      if (fact.kind !== "dialogue") remember(self, fact.at, observation, fact.importance);
    }
  }
  if (fact.kind !== "dialogue") {
    const actor = (fact.actorId && world.bots.get(fact.actorId)) ||
      fact.participants.map((id) => world.bots.get(id)).find((bot) => bot !== undefined);
    world.pushEvent({ type: "relationship_fact", category: "emotion", baseScore: fact.importance * 5, text: fact.text,
      subjectId: `relationship:${fact.id}`,
      ...(actor ? { focus: { position: residentPosition(world, actor), label: actor.name, botId: actor.id } } : {}) });
  }
  world.discardAllPrefetches();
  return true;
}

export function recordResidentDialogue(world: GameWorld, bot: Bot, peers: readonly Bot[], thread: DialogueThread, previous?: string): void {
  const turn = thread.turns.at(-1)!;
  const id = `dialogue:${thread.id}:${thread.turns.length - 1}`;
  const participants = [bot.id, ...peers.map((peer) => peer.id)];
  const facts = world.townLife.relationshipFacts ??= [];
  if (facts.some((fact) => fact.id === id)) return;
  facts.push({ id, at: world.time, kind: "dialogue", participants, actorId: bot.id,
    text: `${bot.name}说：「${turn.text}」`, importance: 2 });
  retainFacts(facts);
  for (const peer of peers) {
    const delta = turn.tone === "tense" ? -2 : peer.id === previous ? (turn.tone === "friendly" ? 3 : 1) : 0;
    changeAffinity(world, bot, peer, delta, true);
    changeAffinity(world, peer, bot, delta, true);
  }
}

export function recordResidentGift(world: GameWorld, from: Bot, to: Bot, id: string, items: readonly Item[]): void {
  const names = items.map((item) => `${item.name}×${item.count}`).join("、");
  const food = items.some((item) => item.kind === "food");
  publishFact(world, { id: `gift:${id}`, at: world.time, kind: "gift", participants: [from.id, to.id], actorId: from.id,
    text: `${from.name}把${names}当面交给了${to.name}`, importance: food ? 9 : 8 },
  (self, peer) => self.id === from.id ? `我把${names}交给了${peer.name}，对方已经收下；收下礼物不等于表达恋爱倾向。`
    : `${peer.name}${food ? "为我留了食物" : "送来了礼物"}：${names}。${items.some((item) => self.persona.likes.includes(item.name) || self.persona.likes.includes(item.id)) ? "其中有我喜欢的东西，这份心意对我很重要。" : "我会结合平日相处来理解这份心意。"}`,
  (self) => self.id === from.id ? 4 : items.some((item) => self.persona.likes.includes(item.name) || self.persona.likes.includes(item.id)) ? 10 : food ? 8 : 6);
}

export function recordResidentGoldGift(world: GameWorld, from: Bot, to: Bot, id: string, amount: number): void {
  publishFact(
    world,
    {
      id: `gold_gift:${id}`,
      at: world.time,
      kind: "gift",
      participants: [from.id, to.id],
      actorId: from.id,
      text: `${from.name}自愿当面赠予${to.name} ${amount} G`,
      importance: 8,
    },
    (self, peer) =>
      self.id === from.id
        ? `我自愿赠予了${peer.name} ${amount} G，对方已经收下；这属于自愿赠金，不是借贷也不附带恋爱含义。`
        : `${peer.name}自愿当面赠予了我 ${amount} G。我会记住这份支持，并结合平日相处来理解这份心意。`,
    (self) => (self.id === from.id ? 2 : 4),
  );
}

export function recordActivityArrival(world: GameWorld, activity: SharedActivity, actorId: string): void {
  const actor = world.bots.get(actorId)!;
  const late = Math.max(0, world.time - activity.startsAt);
  publishFact(world, { id: `arrival:${activity.id}:${activity.revision}:${actorId}`, at: world.time, kind: "arrival",
    participants: activity.participants, actorId, importance: 7,
    text: `${actor.name}到达「${activity.title}」约定地点${late ? `，比约定开始晚了${late}分钟` : ""}` },
  (self, peer) => self.id === actorId ? `我${late ? `晚了${late}分钟` : "按约定时间"}到达「${activity.title}」。${late ? "需要说明迟到的情况，不能替别人断言已经谅解。" : "接下来还要真正完成约定。"}`
    : peer.id === actorId ? `${peer.name}${late ? `晚了${late}分钟` : "按时"}到达「${activity.title}」。${late ? "还不了解原因，不把迟到直接当成不在意。" : "能碰面是一回事，仍要看之后的行动。"}`
      : `「${activity.title}」已有${actor.name}到场，我与${peer.name}的分工还要各自落实。`);
}

export function recordActivityWork(world: GameWorld, activity: SharedActivity, actor: Bot, key: string,
  progress: Array<{ action: "buy" | "water" | "harvest" | "plant" | "forage" | "craft" | "eat" | "fish"; count: number; item?: string; detail?: string }>): void {
  if (!progress.length) return;
  const labels: Record<typeof progress[number]["action"], string> = {
    buy: "采购",
    water: "浇水",
    harvest: "收获",
    plant: "播种",
    forage: "采集",
    craft: "加工",
    eat: "进食",
    fish: "垂钓",
  };
  const work = progress.map((entry) =>
    `${labels[entry.action]}${entry.item ? `（${entry.item}）` : ""}×${entry.count}${entry.detail ? `（${entry.detail}）` : ""}`
  ).join("、");
  publishFact(world, { id: `work:${activity.id}:${activity.revision}:${key}`, at: world.time, kind: "activity",
    participants: activity.participants, actorId: actor.id, importance: 9,
    text: `${actor.name}在「${activity.title}」中实际完成${work}` },
  (self, peer) => self.id === actor.id ? `我在「${activity.title}」中完成了${work}，落实了自己的分工。`
    : `${actor.name}在「${activity.title}」中完成了${work}；我与${peer.name}的约定按实际行动推进。`,
  activity.fieldWork ? undefined : (self, peer) => self.id === actor.id || peer.id === actor.id ? 4 : 0);
}

export function recordActivityOutcome(world: GameWorld, activity: SharedActivity): void {
  const status = activity.status;
  if (!["completed", "missed", "declined", "cancelled", "expired"].includes(status) && !(status === "proposed" && activity.revision > 1)) return;
  const completed = status === "completed";
  const text = activity.outcomeSummary ? `「${activity.title}」${activity.outcomeSummary}` : completed
    ? `「${activity.title}」已按真实行为完成所有分工`
    : status === "missed"
      ? `「${activity.title}」到期，尚未全部完成`
      : status === "expired"
        ? (activity.closeReason === "unscheduled"
            ? `「${activity.title}」全员已同意但逾期未排期`
            : `「${activity.title}」邀约到期，尚未全员确认`)
        : status === "declined"
          ? `「${activity.title}」有人婉拒`
          : status === "cancelled"
            ? `「${activity.title}」已取消`
            : `「${activity.title}」已改期，等待重新确认`;
  const detailSummary = (activity.outcomeDetails ?? []).length
    ? `（${activity.outcomeDetails!.map((d) => `${world.bots.get(d.botId)?.name ?? d.botId}${d.summary}`).join("；")}）`
    : "";
  publishFact(world, { id: `activity:${activity.id}:${activity.revision}:${status}`, at: world.time, kind: "activity",
    participants: activity.participants, text: completed && detailSummary ? `${text}${detailSummary}` : text, importance: completed ? 9 : status === "missed" ? 7 : 5 },
  (self, peer) => {
    if (activity.fieldWork && activity.outcomeSummary) return text;
    const own = activity.objectives.filter((o) => o.botId === self.id);
    const theirs = activity.objectives.filter((o) => o.botId === peer.id);
    const priorMiss = self.residentRelationships?.[peer.id]?.experiences.some((entry) => entry.factId.startsWith("activity:") && entry.factId.endsWith(":missed"));
    if (completed) {
      if (activity.kind === "meal") {
        return `我与${peer.name}在约定地点一起吃了「${activity.title}」（各自实际进食）${detailSummary}。${priorMiss ? "这次真正落实，是重新积累信任的经历；不代表以前的遗憾已经自动消失。" : "一起好好吃顿饭值得记住。"}`;
      }
      if (activity.kind === "fishing") {
        return `我与${peer.name}完成了「${activity.title}」结伴垂钓${detailSummary}；各自都按约下竿，没钓到鱼也不算爽约。`;
      }
      if (activity.kind === "care") {
        return `我与${peer.name}完成了「${activity.title}」关怀约定${detailSummary}，实实在在彼此照应。`;
      }
      if (activity.kind === "expedition") {
        return `我与${peer.name}一起完成了「${activity.title}」结伴探险${detailSummary}，共同经历了同一场遭遇。`;
      }
      return `我与${peer.name}完成了「${activity.title}」${activity.kind === "labor" ? "的分工劳动，实实在在分担了农活" : "的约定"}。${priorMiss ? "这次真正落实，是重新积累信任的经历；不代表以前的遗憾已经自动消失。" : "比起只说愿意帮忙，这次行动更值得记住。"}`;
    }
    if (status === "missed") {
      const selfArrived = activity.arrivedAt[self.id] !== undefined;
      const peerArrived = activity.arrivedAt[peer.id] !== undefined;
      const attendance = selfArrived && !peerArrived
        ? `我已到场，${peer.name}未能到场`
        : !selfArrived && peerArrived
          ? `${peer.name}已到场，我未能到场`
          : selfArrived && peerArrived
            ? "双方均曾到场"
            : "双方均未能按约到场";
      if (activity.kind === "meal") {
        const selfAte = own.filter((o) => o.action === "eat").every((o) => o.done >= o.count);
        const peerAte = theirs.filter((o) => o.action === "eat").every((o) => o.done >= o.count);
        return `${text}（${attendance}；${selfAte ? "我已实际进食" : "我未进食"}，${peerAte ? `${peer.name}已实际进食` : `${peer.name}未进食`}${detailSummary ? `；${detailSummary.slice(1, -1)}` : ""}）；未形成完整共餐，需要了解原因，不机械归咎。`;
      }
      return `${text}（${attendance}）。我的分工进度${own.reduce((n, o) => n + o.done, 0)}/${own.reduce((n, o) => n + o.count, 0)}，${peer.name}的进度${theirs.reduce((n, o) => n + o.done, 0)}/${theirs.reduce((n, o) => n + o.count, 0)}；需要了解彼此原因，不机械归咎。`;
    }
    if (status === "declined" && activity.kind === "care") {
      return `${text}；尊重对方婉拒关怀的决定，这不算失约。`;
    }
    return `${text}；这不算已成立约定的失约，需要了解彼此原因，不机械归咎。`;
  }, completed && !activity.fieldWork ? () => activity.kind === "labor" ? 10 : 8 : undefined);
}

export function formatActionFacts(facts: RelationshipFact[]): string {
  const plain = JSON.stringify(facts);
  if (facts.length < 2) return plain;
  const columns = [...new Set(facts.flatMap(f => Object.keys(f)))] as (keyof RelationshipFact)[];
  // Missing optional actorId occupies a null cell, never a shifted column.
  const table = JSON.stringify({ columns, data: facts.map(f => columns.map(key => f[key])) });
  return table.length < plain.length ? table : plain;
}

export function residentRelationshipContext(world: GameWorld, bot: Bot, options: { compactFacts?: boolean; speakers?: Set<string> } = {}): string {
  const focus = options.speakers;
  const peers = Object.entries(bot.residentRelationships ?? {}).filter(([id]) => world.bots.has(id) && (!focus?.size || focus.has(id)));
  if (!peers.length) return "【关系边界】未设置恋爱倾向时，亲近不自动变成暧昧；只理解自己经历的事，不揣读别人的内心。";
  const known = (world.townLife.relationshipFacts ?? []).filter(fact =>
    fact.at <= world.time && fact.participants.includes(bot.id) &&
    (!focus?.size || fact.participants.some(id => focus.has(id))) &&
    (fact.kind !== "dialogue" || (!focus && (!options.compactFacts || fact.at >= world.time - 30))));
  // 留两个位置给最近的经历，避免旧的高权重事件挤掉新对话。
  const latest = options.compactFacts ? [...known].reverse().sort((a,b) => b.at - a.at).slice(0, 2) : [];
  const facts = [...new Set([...latest, ...known.sort((a, b) => b.importance - a.importance || b.at - a.at)])]
    .slice(0, 16).sort((a, b) => a.at - b.at);
  const own = peers.map(([id, state]) => ({ peerId: id, name: world.bots.get(id)!.name,
    label: state.customLabel ?? RELATIONSHIP_LABELS[state.label], affinity: bot.relationships.get(id) ?? 0,
    romanceAllowed: state.allowRomance && world.bots.get(id)?.residentRelationships?.[bot.id]?.allowRomance === true,
    initialImpression: state.initialImpression, impression: state.impression, evidenceIds: state.evidenceIds,
    observations: state.experiences.filter((entry) => entry.at <= world.time)
      .sort((a, b) => b.importance - a.importance || b.at - a.at).slice(0, 6) }));
  // 只在行动轮提示新经历，不向对方透露私人印象。
  const prompts = options.compactFacts ? peers.flatMap(([id, state]) => {
    const recent = facts.filter(f => f.participants.includes(id) && f.at > (state.impressionAt ?? -1) &&
      f.kind !== "preset").slice(-2);
    if (!recent.length) return [];
    return [{peer_id:id, fact_ids:recent.map(f=>f.id)}];
  }) : [];
  const hint = prompts.length ? "\n最近一起经历的事有没有改变你对同伴的看法？有变化才用 reflect_relationship 写下完整的新印象 impression，保留仍认同的部分。可引用：" + JSON.stringify(prompts) : "";
  const shared = options.compactFacts ? formatActionFacts(facts) : JSON.stringify(facts);
  return `【关系边界】这些只有我的理解，不是对方的内心。真实行动比刷话重要；未获双方恋爱许可不得把亲近演成暧昧。\n【我经历过的共同事实】${shared}\n【我对邻居的私人理解】${JSON.stringify(own)}\n理解可以随真实经历变化，但不替对方表态，不把自己的猜想当成共同事实。${hint}`;
}

export function reflectResidentRelationship(world: GameWorld, bot: Bot, args: Record<string, unknown>): { ok: boolean; error?: string } {
  const fail = (error: string) => ({ ok: false, error });
  const peer = typeof args.peer_id === "string" ? world.bots.get(args.peer_id) : undefined;
  if (!peer || peer.id === bot.id) return fail("请选择另一位真实居民");
  if (typeof args.impression !== "string" || !args.impression.trim() || args.impression.length > 600) return fail("印象须为 1–600 字");
  if (!Array.isArray(args.fact_ids) || !args.fact_ids.length || args.fact_ids.length > 5 || args.fact_ids.some((id) => typeof id !== "string")) return fail("请引用 1–5 条自己经历过的共同事实 ID");
  if (!args.fact_ids.every((id) => world.townLife.relationshipFacts?.some((fact) => fact.id === id && fact.at <= world.time &&
    fact.participants.includes(bot.id) && fact.participants.includes(peer.id)))) return fail("不能引用未发生、无关或自己未经历的事实");
  if (args.label !== undefined && !validLabel(args.label)) return fail("关系标签无效");
  const state = bot.residentRelationships?.[peer.id];
  if (args.label === "lover" && !(state?.allowRomance && peer.residentRelationships?.[bot.id]?.allowRomance)) return fail("双方尚未允许发展恋爱倾向");
  if (!shortText(args.custom_label, 32) || args.label === "custom" && (typeof args.custom_label !== "string" || !args.custom_label.trim())) return fail("自定义关系需填写 1–32 字标签");
  const next = relationship(bot, peer.id);
  next.impression = args.impression.trim();
  next.impressionAt = world.time;
  next.evidenceIds = [...new Set(args.fact_ids as string[])];
  if (validLabel(args.label)) {
    next.label = args.label;
    if (args.label === "custom") next.customLabel = (args.custom_label as string).trim();
    else delete next.customLabel;
  }
  world.discardPrefetch(bot.id);
  return { ok: true };
}

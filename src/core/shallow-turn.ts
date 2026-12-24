import type { Bot } from "../types.ts";
import { construction, jointGuard, oreYield, survey, validate, type Intent, type Shallow } from "./shallow.ts";
import type { GameWorld } from "./world.ts";
import { catalogItem } from "../data/items.ts";
import { TIME_COST, toolEat } from "../agent/tools.ts";

function available(w: GameWorld, b: Bot, z: Shallow) {
  const at = z.miners[b.id]?.at;
  if (!at) return 0;
  let remaining = Math.floor(z.rooms[at]!.fifths / 5);
  for (const e of w.queue) {
    if (
      e.type !== "action_done" ||
      e.action.interrupted ||
      e.action.target !== "shallow_trip" ||
      z.miners[e.bot]?.at !== at
    )
      continue;
    const intent = e.action.args?.intent as Intent;
    if (intent.choice === "dig" && intent.cycle === z.start)
      remaining -= intent.reserved ?? 0;
  }
  return Math.max(0, remaining);
}

type Reply = Pick<Intent, "choice" | "mark">;
export interface MineSession {
  ask(view: ReturnType<typeof scene>, signal: AbortSignal): Promise<Reply>;
  close(): void;
}
export type OpenMineSession = (id: string) => MineSession;

export function scene(w: GameWorld, b: Bot, z: Shallow) {
  const p = z.miners[b.id]!;
  const nearby = [...w.bots.values()].filter(
    (x) => x.id !== b.id && z.miners[x.id]?.at === p.at,
  );
  const view = survey(z, b,w.time);
  for(const e of w.queue){
    if(e.type!=="action_done"||e.action.target!=="shallow_trip"||e.action.interrupted)continue;
    const intent=e.action.args?.intent as Intent;
    if(z.miners[e.bot]?.at!==p.at||intent.cycle!==z.start||!["fight","joint_guard"].includes(intent.choice))continue;
    const remaining=e.at-w.time;
    const join=intent.choice==="joint_guard"&&p.team&&p.team===z.miners[e.bot]?.team&&remaining>=75;
    view.choices=view.choices.filter(c=>c.id!=="fight"&&(c.id!=="joint_guard"||join));
    const option=view.choices.find(c=>c.id==="joint_guard");
    if(option){
      option.minutes=remaining;
      option.label="加入"+w.bots.get(e.bot)!.name+"的守卫战，集合还剩"+(remaining-75)+"分钟，自动战斗75分钟";
    }
    if(p.at==="nest"&&!join)view.提示="守卫战已排定，等战报或先返程。";
    break;
  }
  for (const item of b.bag) {
    if (item.id === "lumen_revive_elixir" || item.count <= 0) continue;
    const food = catalogItem(item.id, item.kind);
    if (food?.hungerGain === undefined && item.kind !== "food") continue;
    const id = "eat:" + item.id;
    if (!view.choices.some((c) => c.id === id))
      view.choices.push({
        id,
        label: "补给：" + item.name,
        minutes: TIME_COST.eat,
        energy: 0,
      });
  }
  const remaining = available(w, b, z);
  view.choices = view.choices.filter((c) => c.id !== "dig" || remaining > 0);
  for (const c of view.choices)
    if (c.id === "dig") c.label = c.label.split("，")[0]+"，扣除他人预留后余" + remaining + "份";
  return {
    ...view,
    同处: nearby.map((x) => x.name),
    上一步: p.last,
    健康: b.hp,
    体力: b.energy,
    时间: w.time,
    背包: b.bag.map((x) => [x.name, x.count]),
    反馈: p.feedback,
  };
}

// Reservations live in the saved action queue. Cancelling an action frees its claim.
import {oreNodes} from "./copper-track.ts";
export function busy(w: GameWorld, b: Bot, i: Intent) {
  const z = w.townLife.shallow!;
  // Once accepted, this leg no longer depends on where the leader goes next.
  if(i.choice.startsWith("follow:")){
    const path=validate(z,b,i);
    if(typeof path==="string")return path;
    const leg=survey(z,b,w.time).choices.find(c=>c.to===path.to&&!c.id.startsWith("follow:"));
    if(!leg)return "路线已变，请重新查看";
    i.choice=leg.id;
  }
  if (i.choice === "dig") {
    const teammateMining = Object.entries(z.miners).some(
      ([id, m]) =>
        id !== b.id &&
        m.team &&
        m.team === z.miners[b.id]?.team &&
        m.at === z.miners[b.id]?.at &&
        w.queue.some(
          (e) =>
            e.type === "action_done" &&
            e.bot === id &&
            !e.action.interrupted &&
            e.action.target === "shallow_trip" &&
            (e.action.args?.intent as Intent).choice === "dig",
        ),
    );
    i.reserved = Math.min(
      available(w, b, z),
      oreYield(b,z).amount +
        (teammateMining ? 1 : 0),
    );
    if (!i.reserved) return "余矿已被预留，可去另一处矿脉";
    const at=z.miners[b.id]?.at;
    if(at){
      const nodes=oreNodes(z.rooms[at]!);
      const claimed=new Set<number>();
      for(const e of w.queue){
        if(e.type!=="action_done"||e.action.interrupted||e.action.target!=="shallow_trip"||z.miners[e.bot]?.at!==at)continue;
        const other=e.action.args?.intent as Intent;
        if(other.cycle===z.start&&other.node!==undefined)claimed.add(other.node);
      }
      const free=nodes.findIndex((n,k)=>n>0&&!claimed.has(k));
      i.node=free<0?nodes.indexOf(Math.max(...nodes)):free;
    }
  }
  for (const e of w.queue) {
    if (
      e.type !== "action_done" ||
      e.action.interrupted ||
      e.action.target !== "shallow_trip"
    )
      continue;
    const other = e.action.args?.intent as Intent;
    if (other.cycle !== i.cycle) continue;
    if (e.bot === b.id) return "已有行动在进行";
    const work=construction(i.choice,z);
    if(work && construction(other.choice,z)?.bridge===work.bridge)
      return (w.bots.get(e.bot)?.name ?? "同伴")+"正在施工，完成后再查看";
    if(["fight","joint_guard"].includes(i.choice)&&["fight","joint_guard"].includes(other.choice)){
      if(z.miners[e.bot]?.at!==z.miners[b.id]?.at)continue;
      if(i.choice==="joint_guard"&&other.choice==="joint_guard"&&z.miners[b.id]?.team===z.miners[e.bot]?.team&&e.at-w.time>=75){
        i.jointUntil=e.at;
        continue;
      }
      return "守卫战已经排定，请等战报";
    }
    if (i.choice !== other.choice) continue;
    if (["bridge", "repair", "fight","drain","hoist"].includes(i.choice))
      return (w.bots.get(e.bot)?.name ?? "同伴") + "正在处理，完成后再查看";
  }
}

// Freeze shares once, when the first worker finishes. The rest stay in the saved queue.
export function divideOre(w:GameWorld,b:Bot,i:Intent){
  const z=w.townLife.shallow!, p=z.miners[b.id];
  if(i.choice!=="dig"||!i.reserved||i.divided||!p?.team||!p.at||typeof validate(z,b,i)==="string")return;
  const group=[{id:b.id,intent:i}];
  for(const e of w.queue){
    if(e.type!=="action_done"||e.bot===b.id||e.action.interrupted||e.action.target!=="shallow_trip")continue;
    const m=z.miners[e.bot],x=w.bots.get(e.bot),intent=e.action.args?.intent as Intent;
    if(m?.at===p.at&&m.team===p.team&&x&&intent.choice==="dig"&&!intent.divided&&intent.reserved&&typeof validate(z,x,intent)!=="string")
      group.push({id:e.bot,intent});
  }
  if(group.length<2)return;
  group.sort((a,b)=>a.id.localeCompare(b.id));
  const room=z.rooms[p.at]!, start=room.cursor??0;
  const total=group.reduce((n,x)=>n+x.intent.reserved!,0);
  for(let n=0;n<group.length;n++){
    const {intent}=group[(n+start)%group.length]!;
    intent.reserved=Math.floor(total/group.length)+Number(n<total%group.length);
    intent.divided=true;
  }
  room.cursor=(start+total)%group.length;
}

export function resolveGuard(w:GameWorld,b:Bot,i:Intent){
  const z=w.townLife.shallow!,p=z.miners[b.id]!;
  if(i.jointResult===undefined){
    const group=[{bot:b,intent:i}];
    for(const e of w.queue){
      if(e.type!=="action_done"||e.at!==w.time||e.action.interrupted||e.action.target!=="shallow_trip")continue;
      const bot=w.bots.get(e.bot),intent=e.action.args?.intent as Intent;
      if(bot&&p.team&&z.miners[e.bot]?.at===p.at&&z.miners[e.bot]?.team===p.team&&intent.choice==="joint_guard"&&
        !group.some(x=>x.bot.id===bot.id)&&typeof validate(z,bot,intent)!=="string")group.push({bot,intent});
    }
    const check=validate(z,b,i);
    const error=typeof check==="string"?check:group.length<2?"无人响应，取消共同挑战":jointGuard(z,group.map(x=>x.bot),w.time,w);
    for(const x of group)x.intent.jointResult=error??"";
  }
  if(i.jointResult){
    p.last=i.jointResult;
    return {error:i.jointResult};
  }
  return {summary:b.lastMineReport!.summary,note:""};
}

export class MineTurns {
  private active = new Map<
    string,
    { session: MineSession; pending?: AbortController }
  >();
  close(id: string) {
    const entry = this.active.get(id);
    this.active.delete(id);
    entry?.pending?.abort();
    entry?.session.close();
  }
  clear() {
    for (const id of this.active.keys()) this.close(id);
  }
  async tick(w: GameWorld, b: Bot, z: Shallow, open: OpenMineSession, speed?:number) {
    const p = z.miners[b.id]!;
    if (
      w.queue.some(
        (e) =>
          e.type === "action_done" && e.bot === b.id && !e.action.interrupted,
      )
    )
      return;
    const wake = (at: number) => {
      w.cancelWakeups(b.id);
      b.nextWakeAt = at;
      w.schedule({ type: "wakeup", at, bot: b.id });
    };
    const now = w.time;
    const left = 1439 - (now % 1440);
    // A restored world owns the reply, never the old client's pending promise.
    if(speed && p.request && !p.request.reply && !this.active.has(b.id) && p.request.until>now)
      delete p.request;
    const request = p.request;
    if (!request && left > 40) {
      const slot = (p.request = {
        until: now + (speed ? Math.min(left-35,Math.max(5,Math.ceil(speed*35))) : 5),
        revision: p.rev,
        cycle: z.start,
      } as NonNullable<typeof p.request>);
      try {
        const entry = this.active.get(b.id) ?? {
          session: open(b.id),
          pending: undefined,
        };
        this.active.set(b.id, entry);
        const controller = (entry.pending = new AbortController());
        const view=scene(w,b,z);
        slot.preview={started:Date.now(),lines:[
          view.地点+" · 体力 "+view.体力+" · 健康 "+view.健康,
          ...[view.险情,view.生物,view.奇遇,view.提示].filter(Boolean).map(String),
          ...view.choices.map(c=>c.label+" · "+c.minutes+" 分钟")
        ]};
        entry.session
          .ask(view, controller.signal)
          .then((reply) => {
            if (
              !controller.signal.aborted &&
              p.request === slot &&
              w.time < slot.until && typeof reply.choice === "string"
            ) {
              slot.reply = {
                choice: reply.choice,
                mark: typeof reply.mark === "string" ? reply.mark : undefined,
              };
            }
          })
          .catch(() => {
            if (!controller.signal.aborted && p.request === slot) {
              slot.until=w.time;
              this.close(b.id);
            }
          });
      } catch {
        slot.until=now+1;
        this.close(b.id);
      }
      wake(speed?now+1:slot.until);
      return;
    }
    if (request && request.until > now && !(speed && request.reply)) {
      wake(speed?now+1:request.until);
      return;
    }
    delete p.request;
    const entry = this.active.get(b.id);
    if (entry) {
      entry.pending?.abort();
      entry.pending = undefined;
    }
    const intent: Intent = { choice: "exit", cycle: z.start, revision: p.rev };
    let error: string | undefined;
    if (request && left > 35) {
      if (request.reply) {
        Object.assign(intent, request.reply, {
          revision: request.revision,
          departure: now,
          cycle: request.cycle,
        });
        if (
          intent.choice.startsWith("eat:") &&
          intent.cycle === z.start &&
          intent.revision === p.rev &&
          left >= TIME_COST.eat + 35 &&
          scene(w, b, z).choices.some((c) => c.id === intent.choice)
        ) {
          const { ActionPlan } = await import("./world.ts");
          const plan = new ActionPlan(now, TIME_COST.eat);
          const result = toolEat(
            { bot: b, world: w, plan },
            { item: intent.choice.slice(4) },
          );
          if (result.ok) {
            const action = plan.actions[0]!;
            w.schedule({
              type: "action_done",
              at: action.until,
              bot: b.id,
              action,
            });
            p.rev++;
            p.last = action.desc;
            p.waited = false;
            delete p.feedback;
            wake(action.until);
            return;
          }
        }
        const check = validate(z, b, intent);
        error = typeof check === "string" ? check : busy(w, b, intent);
      } else {
        this.close(b.id);
        error = "未在时限内作答";
      }
      if (error && !p.waited) {
        p.feedback = error + "，先在原地等待一次，再无有效决定将返程";
        p.waited = true;
        wake(now + 1);
        return;
      }
    }
    p.waited = false;
    delete p.feedback;
    const check = validate(z, b, intent);
    if (error || typeof check === "string" || check.minutes + 30 > left)
      Object.assign(intent, {
        choice: "exit",
        cycle: z.start,
        revision: p.rev,
      });
    const c = validate(z, b, intent);
    if (typeof c === "string") throw Error(c);
    const until = c.id==="joint_guard" && intent.jointUntil ? intent.jointUntil : now + c.minutes;
    w.schedule({
      type: "action_done",
      at: until,
      bot: b.id,
      action: {
        type: "mine",
        target: "shallow_trip",
        startedAt: now,
        until,
        energyCost: c.energy,
        args: { intent },
        desc: c.label,
      },
    });
    wake(until);
  }
}

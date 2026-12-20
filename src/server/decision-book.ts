import type { Bot, World } from "../types.ts";
import type { LLMResponse } from "../ai/llm.ts";

export type DecisionEntry = {
  id: number; name:string; botId: string; day: number; time: number; model: string;
  chat: boolean; map: Bot["position"]["map"]; weather:World["weather"]["type"]; scene: string; status: string; ms?: number; text?: string;
  summary?: string; usage?: LLMResponse["usage"];
  calls: { name: string; args: string; result?: string; at?:number; change?:string; target:string; action:string }[];
};

export class DecisionBook {
  private rows: DecisionEntry[] = [];
  private drafts = new Map<number, {botId:string; name:string; text:string}>();
  private seq = 0;
  private epoch = 0;

  clear() {
    this.epoch++;
    this.rows = [];
    this.drafts.clear();
  }

  read(bot: string | null) {
    return bot ? this.rows.filter(r => bot === "*" || r.botId === bot).slice(0,60) : [...this.drafts.values()];
  }

  begin(bot: Bot, world: World, model: string, chat: boolean, time = world.time) {
    const epoch = this.epoch, start = Date.now();
    const {map,x,y} = bot.position;
    const row: DecisionEntry = {
      id: ++this.seq, botId:bot.id, day:world.day, time, name:bot.name, model, chat,
      map, weather:world.weather.type, scene: ["(" + x + ", " + y + ")", bot.wallet + " G",
        "饱腹 " + Math.round(bot.hunger), "体力 " + Math.round(bot.energy), "健康 " + Math.round(bot.hp)].join(" · "),
      status:"等待回复", calls:[],
    };
    this.rows.unshift(row);
    if (this.rows.length > 300) this.rows.pop();
    const end = () => {
      row.ms = Date.now() - start;
      this.drafts.delete(row.id);
    };
    return {
      preview: (text:string) => {
        if (epoch === this.epoch && text) this.drafts.set(row.id,{botId:bot.id,name:bot.name,text});
      },
      failed: () => { end(); row.status = "请求失败"; },
      finish: (res: LLMResponse) => {
        end();
        row.status = res.transport ?? "完成";
        row.usage = res.usage;
        row.text = res.content ?? undefined;
        row.summary = res.providerSummary;
        row.calls = res.toolCalls.map(c => {
          const a = c.arguments;
          const target = a.item ?? a.to ?? a.place ?? a.text ?? a.target ?? a.query ?? a.crop ?? "";
          return {name:c.name, action:String(a.action??""), target:String(target),args:JSON.stringify(a)};
        });
      },
      outcome: (index:number, result:string, at=time, change="") => {
        const call = row.calls[index];
        if (call) Object.assign(call,{result,at,change});
      },
    };
  }
}

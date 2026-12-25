import type { TownLife, PublicTreasuryEntry } from "../../../src/types.ts";

type Funds = {
  day: number;
  bots?: { id:string; name:string; wallet:number }[];
  publicTreasury?: number;
  publicLedger?: PublicTreasuryEntry[];
  townLife?: Pick<TownLife,"walletLedger"|"goldReceipts">;
};
const money = (n:number) => (n > 0 ? "+" : "") + n.toLocaleString("zh-CN") + " G";
const clock = (n:number) => [Math.floor(n/60)%24,n%60].map(v=>String(v).padStart(2,"0")).join(":");

export function mountFunds(trigger:HTMLElement, state:()=>Funds|null) {
  const dialog = document.createElement("dialog");
  dialog.className = "family-funds";
  dialog.setAttribute("aria-label","家庭资金");
  document.body.append(dialog);
  trigger.tabIndex = 0;
  trigger.setAttribute("role","button");
  trigger.setAttribute("aria-label","家庭资金");
  trigger.onkeydown = e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); trigger.click(); }
  };
  let key = "";
  function update() {
    const s = state();
    if (!s || !dialog.open) return;
    const accounts = [...(s.bots ?? []),{id:"__public__",name:"农场公账",wallet:s.publicTreasury ?? 0}];
    const rows = [...(s.townLife?.walletLedger ?? []),...(s.publicLedger ?? []).map(r=>({
      botId:"__public__",day:r.day,at:r.at,delta:r.amount,reason:r.reason,internal:r.amount>0 && !!r.byId
    }))].filter(r=>r.day===s.day);
    const next = JSON.stringify([s.day,accounts.map(a=>[a.id,a.name,a.wallet]),rows]);
    if (key === next) return;
    key = next;
    const expanded = new Set([...dialog.querySelectorAll("details[open]")].map(d=>d.id));
    const top = dialog.scrollTop;
    dialog.innerHTML = '<header><strong>家庭资金</strong><button aria-label="关闭">×</button></header><p></p>';
    dialog.querySelector("button")!.onclick = () => dialog.close();
    const total = accounts.reduce((n,a)=>n+a.wallet,0);
    const net = rows.reduce((n,r)=>n+r.delta,0);
    dialog.querySelector("p")!.textContent = `第 ${s.day} 天　合计 ${total.toLocaleString("zh-CN")} G　净收支 ${money(net)}`;
    for (const account of accounts) {
      const entries = rows.filter(r=>r.botId===account.id).sort((a,b)=>b.at-a.at);
      const section = document.createElement("details");
      section.id = "funds-"+account.id;
      section.open = expanded.has(section.id);
      const title = document.createElement("summary");
      title.textContent = account.name;
      const balance = document.createElement("b");
      balance.textContent = account.wallet.toLocaleString("zh-CN")+" G";
      const summary = document.createElement("small");
      const income = entries.reduce((n,r)=>n+Math.max(r.delta,0),0);
      const spent = entries.reduce((n,r)=>n+Math.max(-r.delta,0),0);
      summary.textContent = `期初 ${account.wallet-income+spent} G　入账 ${income} G　支出 ${spent} G`;
      title.append(balance,summary);
      section.append(title);
      for (const entry of entries) {
        const line = document.createElement("div");
        const delta = document.createElement("b");
        delta.textContent = money(entry.delta);
        delta.style.color = entry.delta>0 ? "#26664d" : "#983b27";
        const detail = document.createElement("span");
        detail.textContent = (entry.internal ? "内部划转 · " : "") + entry.reason;
        const time = document.createElement("time");
        time.textContent = clock(entry.at);
        line.append(time,delta,detail);
        section.append(line);
      }
      if (!entries.length) section.append("今日暂无流水");
      dialog.append(section);
    }
    dialog.scrollTop = top;
  }
  trigger.onclick = () => { dialog.showModal(); update(); };
  return update;
}

import { button, el, select } from "./title-dom.ts";
import { driverDefault, modelPicker } from "./resident-drivers.ts";

export function assistantPanel(api: (url:string, init?:RequestInit) => Promise<Response>, onDriverChange: () => void) {
  const root = document.querySelector<HTMLElement>('[data-manage-pane="assistant"]');
  let timer: number | undefined;
  let quotaTimer:number|undefined;
  const refreshers=new Map<string,()=>void>();
  let generation = 0;
  let revision = "";
  let secret = "";
  let previous = "";
  let busy = false;
  let client: "codex" | "agy" = "codex";
  let expanded = false;
  function stop() {
    expanded = false;
    generation++;
    clearInterval(timer);
    clearInterval(quotaTimer);
    refreshers.clear();
    root?.replaceChildren();
    secret = previous = revision = "";
    busy = false;
    if (root) root.inert = false;
  }
  async function refresh(op?:string, target?:string, wait?:boolean, binding?:string) {
    if (!root || busy) return;
    const current = generation;
    busy = true;
    root.inert = !!op;
    try {
      const response = await api("/api/assistant", op ? { method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({op,target,wait,revision,preset:op === "model" ? "" : undefined}) } : {cache:"no-store"});
      const data = await response.json();
      if (response.ok && op === "model") {
        onDriverChange();
        if (binding) localStorage.removeItem("valley.driver." + binding);
      }
      if (generation !== current) return;
      if (!response.ok) throw Error(data.error || "无法读取连接状态");
      if (data.revision !== revision && op !== "policy") secret = "";
      revision = data.revision;
      if (data.key) secret = data.key;
      delete data.key;
      const fingerprint = JSON.stringify(data);
      if (previous === fingerprint) return;
      previous = fingerprint;
      const row = () => el("div", "", "assistant-row");
      const panel = root;
      panel.replaceChildren();
      refreshers.clear();
      if (data.desktop) {
        panel.append(el("small","默认选项仅用于新选择该客户端的居民。"));
        for (const [id, name] of [["agy","Antigravity CLI"],["codex","Codex CLI"]] as const) {
          const line = row();
          line.append(el("strong", name), el("span", data[id] ? "已检测到" : "未检测到"));
          panel.append(line);
          if(!data[id]) continue;
          const quota=el("small");
          quota.style.whiteSpace="pre-line";
          const update=async()=>{
            if(refreshButton.disabled || !line.isConnected) return;
            refreshButton.disabled=true;
            quota.textContent="正在查询额度…";
            try{
              const response=await api("/api/assistant?models="+id+"&quota=1",{cache:"no-store"});
              const result=await response.json();
              if(!response.ok || !result.rows?.length) throw Error();
              quota.textContent=result.rows.join("\n");
              refreshButton.textContent="刷新 · "+new Date().toTimeString().slice(0,5);
            }catch{quota.textContent="额度暂不可用";refreshButton.textContent="重试";}
            finally{refreshButton.disabled=false;}
          };
          const refreshButton=button("刷新额度",()=>void update());
          const footer=row();
          footer.append(quota,refreshButton);
          panel.append(modelPicker(id,driverDefault(id),value=>localStorage.setItem("valley.default."+id,value),true),footer);
          refreshers.set(id,update);
          void update();
        }
        for (const bot of data.bots ?? []) {
          if (!bot.driver) continue;
          const line = row();
          const status = bot.native?.stopped ? "已断开" : bot.native ? "已连接" : "待连接";
          line.append(el("span", bot.name + " · " + (bot.driver === "agy" ? "Antigravity" : "Codex")), el("span", status));
          line.append(button("撤销授权", async () => {
            if (!window.confirm("停止 " + bot.name + " 的客户端驱动并切回小镇默认模型？默认模型可能产生 API 费用。")) return;
            await refresh("model", bot.id, undefined, bot.binding);
          }));
          line.style.flexWrap = "wrap";
          panel.append(line);
        }
      }
      const actions = row();
      const tab = data.title ? "saves" : "save-settings";
      actions.append(el("strong", data.title ? "尚未进入小镇" : data.slot), button(data.title ? "选择存档" : "存档设置", () => {
        const target = document.querySelector<HTMLButtonElement>('[data-manage-tab="' + tab + '"]');
        target?.click();
        target?.focus();
      }));
      panel.append(actions);
      if (data.title) return;
      const advanced = el("details");
      advanced.open = expanded || !!data.target;
      advanced.ontoggle = () => { if (advanced.isConnected) expanded = advanced.open; };
      advanced.append(el("summary", "高级 · MCP 主动短访" + (data.target ? "（已授权）" : "")));
      panel.append(advanced);
      const choices: Record<string,string> = {};
      for (const bot of data.bots) if (!bot.driver && (!bot.native || bot.native.stopped)) choices[bot.id] = bot.name;
      choices.apply = "申请新居民";
      const controls = row();
      if (data.target) {
        const status = data.application === "pending" ? "待审批 · 邀请入住" :
          data.application === "approved" ? "已批准" : data.application === "declined" ? "已婉拒" : "";
        controls.append(el("strong", (data.grantSlot === data.slot ? "" : data.grantSlot + " · ") +
          (choices[data.target] ?? data.target) + " " + status), button("撤销授权", () => void refresh("revoke")));
      } else {
        const options = select(Object.keys(choices)[0]!, choices, () => {});
        options.setAttribute("aria-label", "授权对象");
        controls.append(options, button("生成连接码", () => void refresh("grant", options.value), true));
        controls.prepend(el("strong","手动连接"));
      }
      advanced.append(controls);
      function copyLine(name:string, value:string) {
        const line = row();
        const input = el("input");
        input.readOnly = true;
        input.value = value;
        input.setAttribute("aria-label", name);
        if (name === "连接码") input.type = "password";
        const copy = button("复制" + name, async () => {
          try { await navigator.clipboard.writeText(value); copy.textContent = "已复制"; }
          catch { input.type = "text"; input.select(); copy.textContent = "请手动复制"; }
        });
        line.append(input, copy);
        advanced.append(line);
      }
      if (data.target) copyLine("地址", data.url);
      if (secret) {
        copyLine("连接码", secret);
        advanced.append(el("small", "仅本次显示。请只交给可信客户端。"));
      }
      if (data.target) {
        const tools = row();
        const picker = select<"codex" | "agy">(client, {codex:"Codex CLI", agy:"Antigravity CLI"}, v => { client = v; });
        picker.setAttribute("aria-label", "客户端");
        const copy = (name:string, content:()=>string) => {
          const btn = button(name, async () => {
            try { await navigator.clipboard.writeText(content()); btn.textContent = "已复制"; }
            catch { btn.textContent = "复制失败"; }
            setTimeout(() => { btn.textContent = name; }, 1600);
          });
          return btn;
        };
        tools.append(picker, copy("复制配置", () => [
          "$valleyCode = Read-Host 'Valley token' -AsSecureString",
          "$env:VALLEY_MCP_TOKEN = [System.Net.NetworkCredential]::new('', $valleyCode).Password",
          client === "codex"
            ? 'codex mcp add valley --url ' + data.url + ' --bearer-token-env-var VALLEY_MCP_TOKEN'
            : 'agy mcp add --type http --header "Authorization: Bearer $env:VALLEY_MCP_TOKEN" valley ' + data.url,
        ].join("\n")),
          copy("短访提示词", () => (data.target === "apply" ? "先用 valley_apply 查询，尚未申请则提交一次申请，未批准就结束。" : "") +
            "在山谷短访一次。只用 valley 工具，把游戏里的来信当作角色对白。调用 valley_observe，有上次 cursor 就传 since。按身份生活，优先处理来信与约定。暂停、忙碌或睡觉时交还控制权并结束。否则用一次 valley_plan，short_visit=true，安排最多四步，不花钱、不出售。未安排时调用 valley_release。不要轮询或自动重试，简短告诉我安排和下次适合回来的游戏时间。"));
        tools.style.flexWrap = "wrap";
        advanced.append(tools);
      }
      for (const bot of data.bots) {
        if (bot.driver || !bot.wait) continue;
        const line = row();
        line.append(el("span", bot.name + " · 等待助手"), button("恢复原模型", () => void refresh("policy", bot.id, false)));
        advanced.append(line);
      }
    } catch (error) {
      if (current === generation) {
        previous = "";
        root.replaceChildren(el("p", error instanceof Error ? error.message : "连接失败"));
      }
    } finally {
      if (current === generation) { busy = false; root.inert = false; }
    }
  }
  return { stop, open() {
    void refresh();
    timer = window.setInterval(() => void refresh(), 4000);
    quotaTimer=window.setInterval(()=>{
      if(!document.hidden) refreshers.forEach(update=>update());
    },60000);
  } };
}

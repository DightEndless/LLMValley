import { createTownDraft, resizeRoster, serializeTownDraft, HOUSING } from "./town-draft.ts";
import { renderResidents } from "./town-residents.ts";
import { createResidentPreview } from "./resident-preview.ts";
import { button, el, field, select } from "./title-dom.ts";

export function createInvitation(root: HTMLElement, api: (path:string, init?:RequestInit) => Promise<Response>) {
  let preview: ReturnType<typeof createResidentPreview> | undefined;
  let busy = false;
  function close() {
    if (busy || document.querySelector(".lv-confirm-backdrop")) return;
    preview?.dispose();
    preview = undefined;
    root.hidden = true;
    root.classList.remove("open");
    root.replaceChildren();
    document.getElementById("btn-open-add-bot")?.focus();
  }
  async function request(path: string, body?: unknown) {
    const response = await api(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body) } : { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "暂时无法办理入住。");
    return data;
  }
  async function open() {
    if (!root.hidden) return;
    const shell = el("section", "", "lv-title-shell");
    const bar = el("header", "", "lv-actions");
    const back = button("返回", close);
    const message = el("p", "正在查询空房…");
    message.setAttribute("role", "status");
    const content = el("div");
    bar.append(el("h2", "邀请入住"), back);
    shell.append(bar, message, content);
    root.replaceChildren(shell);
    root.hidden = false;
    root.classList.add("open");
    root.scrollTop = 0;
    back.focus();
    const path = "/api/bots/arrival";
    function receipt(data: {name:string; day:number}) {
      message.textContent = data.name + " 将于第 " + data.day + " 天早上 06:00 搬入小镇。";
      preview?.dispose();
      preview = undefined;
      content.replaceChildren();
      bar.replaceChildren(el("h2", "已预约入住"), back);
      back.focus();
    }
    try {
      const [{ bots, housing }, { pending, application }, config] = await Promise.all([
        request("/api/bots"), request(path), request("/api/config/llm").catch(() => ({})),
      ]);
      if (!shell.isConnected) return;
      if (pending) return receipt(pending);
      if (bots.length >= 4) { message.textContent = "小镇已有四位居民。"; return; }
      const draft = createTownDraft();
      resizeRoster(draft, bots.length + 1);
      bots.forEach((bot: {name:string}, i:number) => { draft.residents[i].name = bot.name; });
      const newcomer = () => draft.residents[bots.length]!;
      draft.selected = newcomer().key;
      draft.pairs = draft.pairs.filter(pair => pair.later === draft.selected);
      const homes: Partial<Record<keyof typeof HOUSING,string>> = { ...HOUSING };
      if (housing.shared.occupied >= housing.shared.capacity) delete homes.shared;
      if (!housing.cottages.some((c: {residentId:string|null}) => !c.residentId)) delete homes.cottage;
      if (!homes.shared && !homes.cottage) { message.textContent = "目前没有空房。"; return; }
      newcomer().housing = homes.shared ? "shared" : "cottage";
      const room = select(newcomer().housing, homes as typeof HOUSING, value => { newcomer().housing = value; });
      let identity = "role";
      if (application) {
        newcomer().name = application.name;
        const mode = select<"role" | "self">("role", { role: "扮演居民", self: "保留助手身份" }, v => { identity = v; });
        const decline = button("婉拒", async () => {
          if (busy) return;
          busy = true;
          try {
            await request(path, { applicationKey: application.key, identity: "decline" });
            busy = false;
            close();
          } catch {
            message.textContent = "未能处理申请，请重新打开窗口。";
          } finally { busy = false; }
        });
        bar.replaceChildren(el("h2", "入住申请"), back, field("身份", mode), decline);
      }
      const send = button(application ? "同意入住" : "确认邀请", async () => {
        if (busy) return;
        try {
          const resident = serializeTownDraft(draft).residents[bots.length]!;
          for (const relation of resident.relationships ?? []) {
            relation.withId = bots[Number(relation.withId.slice(4)) - 1].id;
          }
          busy = true;
          content.inert = true;
          send.disabled = back.disabled = room.disabled = true;
          receipt(await request(path, application ? { ...resident, identity, applicationKey: application.key } : resident));
        } catch (error) {
          message.textContent = error instanceof Error ? error.message : "邀请失败，请重试。";
          root.scrollTop = 0;
        } finally {
          busy = false;
          content.inert = false;
          send.disabled = back.disabled = room.disabled = false;
        }
      }, true);
      bar.append(field("住所", room), send);
      message.textContent = "明早 06:00 入住，与现有居民共享农场和公账。";
      if (application) {
        message.style.overflowWrap = "anywhere";
        message.textContent = "外部助手 " + application.name + " 申请入住，获准后可控制新居民并使用公账。" +
          (application.intro ? "  自我介绍：" + application.intro : "");
      }
      preview = createResidentPreview();
      function render() {
        preview!.detach();
        content.replaceChildren(renderResidents(draft, preview!, render, config.presets, true));
      }
      render();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : "无法读取小镇资料。";
    }
  }
  return { open, close };
}

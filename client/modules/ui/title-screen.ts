import { createResidentPreview } from "./resident-preview.ts";
import { newerRelease, releasePage } from "./release-check.ts";
import { createTownWizard, type TownWizard } from "./town-wizard.ts";
import { createTownDraft } from "./town-draft.ts";
import { createSaveManager, saveCard } from "./title-saves.ts";
import { enteredSlot, parseSaves, readableSaveError, requestSaveApi, type TitleSave } from "./title-save-api.ts";
import { button, el, focusHeading, heading } from "./title-dom.ts";

// Kept in sync with package.json by title-screen.test.ts; browser modules do not fetch project files.
export const TITLE_VERSION = "0.2.1";
export interface TitleScreenOptions {
  root: HTMLElement;
  apiFetch: typeof fetch;
  onFirstVisit?: () => void;
  onEntered: (slot: string) => Promise<void> | void;
  onTownCreated?: () => void;
  onLatestSave?: (save: TitleSave | undefined) => void;
  onVisibilityChange: (visible: boolean) => void;
  onSettings: () => void;
  onConnect?: () => void;
}
export interface TitleScreen {
  sync(started: boolean): void;
  open(): void;
  refresh(): Promise<void>;
  dispose(): void;
}
export function createTitleScreen(options: TitleScreenOptions): TitleScreen {
  const { root, apiFetch } = options;
  const lifetime = new AbortController();
  let latestRelease="", checked=false, checking=false, confirmed=false, failure="";
  const nativeApp=!!document.documentElement.dataset.valleyAndroid ||
    ("chrome" in window && "webview" in (window.chrome as object));
  function paintUpdate(){
    const about=content.querySelector<HTMLElement>('[data-title-action="about"]');
    if(about)about.textContent=latestRelease?"发现新版 v"+latestRelease:"关于游戏";
    const status=content.querySelector<HTMLElement>("[data-release-status]");
    if(status)status.textContent=checking?"正在检查…":failure||
      (latestRelease?"发现新版 v"+latestRelease:confirmed?"暂无新版本":"");
    const visit=content.querySelector<HTMLElement>("[data-release-visit]");
    if(visit)visit.hidden=!latestRelease&&!failure;
    const retry=content.querySelector<HTMLButtonElement>("[data-release-check]");
    if(retry)retry.disabled=checking;
  }
  async function checkUpdate(manual=false){
    if(checking || (!manual && checked))return;
    checking=true; failure=""; paintUpdate();
    try{latestRelease=await newerRelease(TITLE_VERSION);confirmed=true;}
    catch(e){
      if(manual)failure=e instanceof Error && e.name==="Error"?e.message:"无法连接 GitHub，请稍后再试";
      else return;
    }finally{
      checking=false; checked=true;
      if(!lifetime.signal.aborted)paintUpdate();
    }
  }
  const preview = createResidentPreview();
  const previous = { hidden: root.hidden, role: root.getAttribute("role"), label: root.getAttribute("aria-label") };
  root.classList.add("lv-title-root"); root.hidden = true;
  root.setAttribute("role", "region"); root.setAttribute("aria-label", "拉拉米山谷起始页");
  const existingStyle = document.querySelector<HTMLLinkElement>('link[data-lv-title-style]');
  const style = existingStyle ?? el("link");
  if (!existingStyle) {
    style.rel = "stylesheet"; style.href = new URL("./title-screen.css", import.meta.url).href;
    style.dataset.lvTitleStyle = ""; document.head.append(style);
  }
  const shell = el("div", "", "lv-title-shell");
  const notice = el("p", "", "lv-notice"); notice.hidden = true; notice.tabIndex = -1; notice.setAttribute("role", "status"); notice.setAttribute("aria-live", "polite");
  const content = el("fieldset", "", "lv-title-content");
  shell.append(notice, content); root.replaceChildren(shell);
  let page: "home" | "new" | "saves" | "about" = "home";
  let visible = false;
  let visibilityKnown = false;
  let loadFailed = false;
  let disposed = false;
  let busy = false;
  let loaded = false;
  let saves: TitleSave[] = [];
  let recovery: string[] = [];
  let currentSlot: string | null = null;
  let refreshSerial = 0;
  let draft = createTownDraft();
  let wizard: TownWizard | undefined;
  let manager: ReturnType<typeof createSaveManager> | undefined;
  let restoreFocus: HTMLElement | null = null;
  function say(text: string, error = false): void {
    if (disposed) return;
    notice.textContent = text; notice.hidden = false; notice.classList.toggle("lv-error", error);
    notice.setAttribute("role", error ? "alert" : "status");
    if (error && visible) notice.focus();
  }
  function syncBusy(): void {
    content.disabled = busy;
    root.setAttribute("aria-busy", String(busy));
    wizard?.setBusy(busy);
  }
  async function run(work: () => Promise<void>): Promise<void> {
    if (disposed || busy) return;
    busy = true; syncBusy(); say("正在处理，请稍候…");
    try { await work(); }
    catch (error) { say(readableSaveError(error), true); }
    finally {
      busy = false;
      if (!disposed) { if (notice.textContent === "正在处理，请稍候…") notice.hidden = true; syncBusy(); }
    }
  }
  async function refresh(propagateError = false): Promise<void> {
    if (disposed) return;
    const serial = ++refreshSerial;
    try {
      const reply = parseSaves(await requestSaveApi(apiFetch, "list", undefined, lifetime.signal));
      if (disposed || serial !== refreshSerial) return;
      saves = reply.saves; recovery = reply.recovery; currentSlot = reply.currentSlot; loaded = true; loadFailed = false;
      if (visible) options.onLatestSave?.(saves[0]);
      // Refresh data only. An SSE-driven sync(false) or refresh must not rebuild an in-flight wizard/form.
      if (visible && page === "home") renderHome(false);
      if (visible && page === "saves") manager?.refresh();
    } catch (error) {
      if (!disposed && serial === refreshSerial) {
        loadFailed = true;
        if (visible && page === "home") renderHome(false);
        say(readableSaveError(error), true);
        if (propagateError) throw error;
      }
    }
  }
  async function entered(slot: string, firstVisit = false): Promise<void> {
    if (disposed) return;
    try { await options.onEntered(slot); }
    catch { throw new Error(`存档「${slot}」已成功切换，但主界面尚未进入。请刷新列表后加载该存档，不要重复创建。`); }
    if (firstVisit && !disposed) options.onFirstVisit?.();
    // Camera/HUD transition and root hiding belong to the caller, via sync(true).
  }
  function load(slot: string): void {
    void run(async () => {
      const reply = await requestSaveApi(apiFetch, "load", { slot, autoStart: true }, lifetime.signal);
      await entered(enteredSlot(reply, slot));
    });
  }
  function demo(): void {
    void run(async () => {
      const reply = await requestSaveApi(apiFetch, "demo", {}, lifetime.signal);
      let slot: string;
      try { slot = enteredSlot(reply); }
      catch {
        // Some compatible servers return only ok. Resolve the newly active slot, never assume a fixed demo name.
        const state = parseSaves(await requestSaveApi(apiFetch, "list", undefined, lifetime.signal));
        if (!state.currentSlot) throw new Error("体验存档已创建，请刷新存档列表后进入。");
        slot = state.currentSlot;
      }
      await entered(slot, true);
    });
  }
  function go(next: typeof page): void {
    if (busy || disposed) return;
    wizard?.suspend(); manager?.dispose(); manager = undefined; preview.detach();
    page = next; root.dataset.titlePage = page;
    notice.hidden = true; content.classList.remove("lv-home-content"); content.replaceChildren();
    if (page === "home") renderHome();
    else if (page === "new") {
      wizard ??= createTownWizard({
        root: content, preview, draft,
        loadModelPresets: async () => {
          try {
            const res = await apiFetch("/api/config/llm", { cache: "no-store", signal: lifetime.signal });
            if (!res.ok) return [];
            const data = (await res.json()) as { presets?: Array<{ id: string; name: string; model: string }> };
            return Array.isArray(data.presets) ? data.presets : [];
          } catch {
            return [];
          }
        },
        onCancel: () => go("home"),
        onCreate: async (payload) => {
        if (busy || disposed) return;
        busy = true; syncBusy(); say("正在创建小镇，草稿已保留，请勿重复提交…");
        try {
          if (saves.some((save) => save.slot === payload.slot)) throw new Error("该存档标识已存在，请返回第一步换一个标识。已有存档不会被覆盖。");
          const reply = await requestSaveApi(apiFetch, "new", payload, lifetime.signal);
          await entered(enteredSlot(reply, payload.slot), true);
          if (!disposed) {
            options.onTownCreated?.();
            // Clear only after successful creation + handoff, never on navigation or SSE refresh.
            wizard?.dispose(); wizard = undefined; draft = createTownDraft(nextFreeSlot()); page = "home";
            if (visible) renderHome();
          }
        } finally {
          busy = false;
          if (!disposed) { if (notice.textContent?.startsWith("正在创建小镇")) notice.hidden = true; syncBusy(); }
        }
      } });
      wizard.show();
    } else if (page === "saves") {
      manager = createSaveManager({
        root: content, preview, getSaves: () => saves, getRecovery: () => recovery, currentSlot: () => currentSlot,
        load, request: (action, payload) => requestSaveApi(apiFetch, action, payload, lifetime.signal),
        run, refresh: () => refresh(true), message: say, back: () => go("home"),
      });
    } else renderAbout();
    syncBusy();
  }
  function nextFreeSlot(): string {
    let index = 1;
    while (saves.some((save) => save.slot === `my-valley-${index}`)) index++;
    return `my-valley-${index}`;
  }
  function renderHome(focus = true): void {
    if (disposed) return;
    const active = document.activeElement;
    const focusKey = active instanceof HTMLElement && content.contains(active) ? active.dataset.titleAction : undefined;
    root.dataset.titlePage = "home";
    content.replaceChildren(); content.classList.add("lv-home-content");
    const board = el("section", "", "lv-title-board");
    const title = el("h1", "拉拉米山谷"); title.dataset.focusHeading = "";
    title.append(el("span", "LLM Valley", "lv-title-english"));
    board.append(title);
    const latest = saves[0];
    if (latest) {
      const card = saveCard(latest, preview);
      const continueButton = button("继续游戏", () => load(latest.slot), true); continueButton.dataset.titleAction = "continue";
      card.append(continueButton); board.append(card);
    } else if (!loaded || loadFailed) board.append(el("p", loadFailed ? "无法读取存档，请刷新重试。" : "正在读取存档…", "lv-hint"));
    const menu = el("nav", "", "lv-main-menu"); menu.setAttribute("aria-label", "主菜单");
    const newTown = button("新建小镇", () => go("new")); newTown.dataset.titleAction = "new";
    const saveButton = button(`存档管理${loaded && saves.length ? ` (${saves.length})` : ""}`, () => go("saves")); saveButton.dataset.titleAction = "saves";
    if (recovery.length) saveButton.textContent = "存档管理 · 待恢复 " + recovery.length;
    const quick = button("快速体验", demo, !latest); quick.dataset.titleAction = "demo";
    const settings = button("游戏设置", options.onSettings); settings.dataset.titleAction = "settings";
    const about = button("关于游戏", () => go("about")); about.dataset.titleAction = "about";
    const retry = button("刷新存档", () => { void run(refresh); }); retry.dataset.titleAction = "refresh";
    if (!latest) {
      quick.append(el("small", "免费模拟 · 无需密钥"));
      newTown.append(el("small", "自选居民 · 可接入 AI"));
    }
    menu.append(quick, newTown);
    const tools = el("nav", "", "lv-home-tools");
    tools.setAttribute("aria-label", "存档与设置");
    tools.append(saveButton, settings, about);
    if(document.documentElement.dataset.valleyAndroid){
      const scan=button("扫码连接电脑",()=>{
        const open=(window as Window & {valleyScan?:()=>void}).valleyScan;
        if(open)open();else window.alert("正在初始化，请稍后再试。");
      });
      scan.dataset.titleAction="scan";
      tools.append(scan);
    }
    if (options.onConnect) {
      const connect = button("连接服务器", options.onConnect);
      connect.dataset.titleAction = "connect";
      tools.append(connect);
    }
    if (loadFailed) menu.append(retry);
    board.append(menu, tools);
    if (latest) board.append(el("p", "快速体验另建模拟存档，不影响原来的小镇。", "lv-hint"));
    content.append(board);
    paintUpdate();
    if(nativeApp)void checkUpdate();
    if (focus) focusHeading(content);
    else if (focusKey) content.querySelector<HTMLElement>(`[data-title-action="${focusKey}"]`)?.focus();
  }
  function renderAbout(): void {
    content.append(heading("关于游戏"), el("p", `AI-Town-World / 拉拉米山谷 · v${TITLE_VERSION}`));
    const facts = el("div", "", "lv-credits");
    const status=el("p",""); status.dataset.releaseStatus=""; status.setAttribute("role","status");
    const check=button("检查更新",()=>void checkUpdate(true)); check.dataset.releaseCheck="";
    const visit=button("前往 GitHub 发布页",()=>{
      if(nativeApp)location.assign(releasePage);
      else window.open(releasePage,"_blank","noopener,noreferrer");
    });
    visit.dataset.releaseVisit="";
    content.append(status,check,visit);
    paintUpdate();
    facts.append(el("h3", "项目与素材"), el("p", "作者：陸空晴白　·　项目许可：MITNC-1.0（MIT + NO CLAUDE）。"), el("p", "三维渲染：Three.js，Copyright 2010–2024 Three.js Authors，MIT。"), el("p", "界面字体：Fusion Pixel / Warm Town HUD，Copyright 2019–2025 Lee Minseo；SIL Open Font License 1.1，许可见 assets/fonts/fusion-pixel-LICENSE.txt。"));
    facts.append(el("h3", "操作速览"), el("p", "Tab / Shift+Tab 移动焦点；Enter 确认按钮；试衣间左右拖动或 ← / → 旋转，Home 复位；Escape 返回标题并保留建档草稿。游戏内 H 可切换纯观景界面。"), el("h3", "模型连接"), el("p", "模拟模式无需 API 密钥。AI 模式会调用已配置的模型，可能产生费用。"));
    content.append(facts, button("返回标题", () => go("home"))); focusHeading(content);
  }
  function setVisible(next: boolean): void {
    if (disposed || (visibilityKnown && visible === next)) return;
    visibilityKnown = true; visible = next;
    if (next) {
      page = "home";
      restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      root.hidden = false; root.classList.add("open");
      renderHome();
    } else {
      const hadFocus = root.contains(document.activeElement);
      wizard?.suspend(); preview.detach(); root.hidden = true; root.classList.remove("open");
      if (hadFocus && restoreFocus?.isConnected && !root.contains(restoreFocus)) restoreFocus.focus();
    }
    options.onVisibilityChange(next);
    // Refresh on an actual return to the title, not on every repeated SSE sync(false).
    if (next) {
      options.onLatestSave?.(saves[0]);
      void refresh();
    }
  }
  // Isolate keyboard/pointer input from world hotkeys, without a document-level focus trap that would block Settings.
  root.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229 || event.repeat || document.querySelector(".lv-confirm-backdrop")) return;
    event.stopPropagation();
    if (event.key === "Escape" && !busy && page !== "home") { event.preventDefault(); go("home"); }
  }, { signal: lifetime.signal });
  for (const type of ["pointerdown", "pointermove", "pointerup", "wheel"] as const) root.addEventListener(type, (event) => event.stopPropagation(), { signal: lifetime.signal });
  return {
    sync(started) { setVisible(!started); },
    open() { setVisible(true); },
    refresh,
    dispose() {
      if (disposed) return;
      const wasVisible = visible;
      disposed = true; visible = false; refreshSerial++; lifetime.abort();
      manager?.dispose(); wizard?.dispose(); preview.dispose(); root.replaceChildren();
      root.classList.remove("lv-title-root", "open"); root.hidden = previous.hidden; root.removeAttribute("aria-busy"); delete root.dataset.titlePage;
      if (previous.role === null) root.removeAttribute("role"); else root.setAttribute("role", previous.role);
      if (previous.label === null) root.removeAttribute("aria-label"); else root.setAttribute("aria-label", previous.label);
      if (!existingStyle) style.remove();
      if (wasVisible) options.onVisibilityChange(false);
    },
  };
}

import { driverOptions } from "./resident-drivers.ts";
import { DRIVERS, SEASONS, validateSlot } from "./town-draft.ts";
import { button, check, el, field, focusHeading, heading, input, select, showConfirmDialog } from "./title-dom.ts";
import { MAX_IMPORT_BYTES, parseImport, type SaveReply, type TitleSave } from "./title-save-api.ts";
import { portrait } from "./town-summary.ts";
import type { ResidentPreview } from "./resident-preview.ts";
import { getConnectionConfig } from "../api-client.ts";
import { requestSaveApi } from "./title-save-api.ts";

type DocumentPicker = (slot?: string, text?: string) => Promise<string | true | null>;
function androidPicker(): DocumentPicker | undefined {
  if (!document.documentElement.dataset.valleyAndroid) return;
  const picker = (window as Window & { valleyDocument?: DocumentPicker }).valleyDocument;
  if (!picker) throw new Error("文件选择器尚未就绪，请稍后重试。");
  return picker;
}

interface SaveSettingsData {
  slot: string;
  townName: string;
  driverMode: keyof typeof DRIVERS;
  npcAiDialogue: boolean;
  residents: Array<{ id: string; name: string; modelPresetId: string }>;
  presets: Array<{ id: string; name: string; model: string }>;
}

export function saveCard(save: TitleSave, preview: ResidentPreview, showPortraits = true): HTMLElement {
  const card = el("article", "", "lv-save-card");
  card.append(el("p", `存档 / ${save.slot}`, "lv-eyebrow"), el("h3", save.townName || save.slot));
  const season = SEASONS[save.season as keyof typeof SEASONS] ?? save.season;
  const weather = ({ sunny: "晴", rain: "雨", storm: "雷雨", snow: "雪", cloudy: "多云" } as Record<string, string>)[save.weather] ?? save.weather;
  card.append(el("p", `第 ${save.day} 天 · ${season} · ${weather}`));
  const date = new Date(save.savedAt);
  card.append(el("p", `上次保存：${Number.isNaN(date.getTime()) ? "时间未知" : date.toLocaleString("zh-CN")}`, "lv-hint"));
  const residents = el("div", "", "lv-save-residents");
  if (save.residents?.length) {
    save.residents.slice(0, 4).forEach((resident) => {
      const row = el("div", "", "lv-save-resident");
      if (showPortraits) row.append(portrait(preview, resident.appearance, resident.name));
      row.append(el("span", resident.name)); residents.append(row);
    });
    if (save.residents.length > 4) residents.append(el("span", `等 ${save.residents.length} 位居民`));
  } else residents.append(el("p", save.bots.length ? save.bots.join("、") : "居民信息暂无记录", "lv-hint"));
  card.append(residents);
  return card;
}
export interface SaveManagerOptions {
  root: HTMLElement;
  preview: ResidentPreview;
  getSaves(): readonly TitleSave[];
  getRecovery(): readonly string[];
  currentSlot(): string | null;
  load(slot: string): void;
  request(action: "rename" | "delete" | "export" | "import" | "settings" | "history", payload: unknown): Promise<SaveReply>;
  run(work: () => Promise<void>): Promise<void>;
  refresh(): Promise<void>;
  message(text: string): void;
  back(): void;
}
export function createSaveManager(options: SaveManagerOptions) {
  const { root } = options;
  let page = 0;
  let panel:
    | { kind: "history"; save: { slot: string }; data: ReturnType<typeof import("../../../src/core/save-history.ts").saveHistory>["data"] }
    | { kind: "rename"; save: TitleSave }
    | { kind: "import" }
    | { kind: "settings"; save: TitleSave; data: SaveSettingsData }
    | undefined;
  let disposed = false;
  const downloads = new Map<ReturnType<typeof setTimeout>, string>();
  function download(slot: string, payload: unknown): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
    const link = el("a"); link.href = url; link.download = `${slot.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
    root.append(link); link.click(); link.remove();
    const timer = setTimeout(() => { URL.revokeObjectURL(url); downloads.delete(timer); }, 1000);
    downloads.set(timer, url);
  }
  function closePanel(): void { panel = undefined; render(); }

  function history(save: { slot: string }, op = "list", args: Record<string, unknown> = {}) {
    void options.run(async () => {
      const reply = await options.request("history", { slot: save.slot, op, ...args });
      if (disposed) return;
      if (op === "restore" || op === "branch") {
        panel = undefined;
        page = 0;
        await options.refresh();
        render();
        options.message(op === "restore" ? "已回溯。原进度已锁定在历史记录中。" : "已另存为「" + reply.slot + "」。");
        return;
      }
      panel = { kind: "history", save, data: reply as unknown as Extract<NonNullable<typeof panel>, { kind: "history" }>["data"] };
      render();
    });
  }

  function renderSettingsPanel(save: TitleSave, data: SaveSettingsData): void {
    const form = el("form", "", "lv-save-form");
    form.noValidate = true;
    form.append(heading(`存档设置 · ${save.townName || save.slot}`), el("p", `存档标识：${save.slot} · 修改将直接写入该存档文件。`, "lv-hint"));
    const feedback = el("p", "", "lv-error"); feedback.hidden = true; feedback.setAttribute("role", "alert"); feedback.tabIndex = -1;
    form.append(feedback);
    const fail = (text: string) => { feedback.hidden = false; feedback.textContent = text; feedback.focus(); };

    let townName = data.townName;
    let driverMode: keyof typeof DRIVERS = data.driverMode in DRIVERS ? data.driverMode : "fake";
    let npcAiDialogue = data.npcAiDialogue;
    const residentModels: Record<string, string> = {};
    for (const r of data.residents) residentModels[r.id] = r.modelPresetId;

    form.append(
      field("小镇名称", input(townName, (v) => { townName = v; }, 40)),
      field("运行模式", select<string>(driverMode, driverMode === "hybrid" ? DRIVERS : {fake:DRIVERS.fake,live:DRIVERS.live}, (v) => { driverMode = v as keyof typeof DRIVERS; })),
      check("使用 AI 生成镇民对话（可能产生费用）", npcAiDialogue, (v) => { npcAiDialogue = v; }),
    );

    const presetChoices: Record<string, string> = { "": "跟随默认主模型" };
    for (const p of data.presets) presetChoices[p.id] = `${p.name}（${p.model}）`;

    if (data.residents.length > 0) {
      form.append(el("h3", "居民独立 AI 模型分配"));
      for (const r of data.residents) {
        const choices = {...presetChoices,...driverOptions(r.modelPresetId)};
        const cur = r.modelPresetId in choices ? r.modelPresetId : "";
        form.append(field(`居民 · ${r.name}`, select(cur, choices, (v) => { residentModels[r.id] = v; })));
      }
      if (data.presets.length === 0) {
        form.append(el("p", "当前尚未保存额外模型预设；可先在标题页「设置 · 模型 API」中另存预设，再来这里为每位居民分别指定。", "lv-hint"));
      }
    }

    const actions = el("div", "", "lv-actions");
    const submit = button("保存存档设置", () => {}, true);
    submit.type = "submit";
    actions.append(button("返回列表", closePanel), submit);
    form.append(actions);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!townName.trim() || townName.trim().length > 40) { fail("请填写 1–40 字的小镇名称。"); return; }
      void options.run(async () => {
        await options.request("settings", {
          slot: save.slot,
          townName: townName.trim(),
          driverMode,
          npcAiDialogue,
          residentModels,
        });
        if (disposed) return;
        panel = undefined;
        await options.refresh();
        render();
        options.message(`已保存「${townName.trim()}」的存档设置。`);
      });
    });

    root.append(form);
    focusHeading(root);
  }

  function actionForm(): void {
    if (!panel) return;
    if (panel.kind === "history") {
      const { save, data } = panel;
      const recovery = options.getRecovery().includes(save.slot);
      const controls = el("div", "", "lv-actions");
      const days = input(String(data.limit), () => {}, 3);
      days.type = "number"; days.min = "1"; days.max = "112"; days.style.width = "6em";
      controls.append(button("返回列表", closePanel), field("保留份数", days), button("应用", () => {
        const limit = days.valueAsNumber;
        if (!Number.isInteger(limit) || limit < 1 || limit > 112) return options.message("请填 1 至 112 之间的整数。");
        const apply = () => history(save, "limit", { limit });
        const count = data.entries.filter(e => !e.locked).length - limit;
        if (count > 0) showConfirmDialog("将清理最早的 " + count + " 份未锁定记录，确定继续？", apply);
        else apply();
      }));
      if (recovery) controls.replaceChildren(button("返回列表", closePanel));
      root.append(heading("存档历史 · " + save.slot), controls, el("p", recovery ? "恢复后另存为新存档，原文件和历史记录不变。" : "每日 06:00 自动保存 · 已锁定记录不占份数", "lv-hint"));
      if (!data.entries.length) root.append(el("p", "暂无记录，下次换日后将自动保存。", "lv-empty"));
      const grid = el("div", "", "lv-save-grid");
      for (const e of data.entries) {
        const card = el("article", "", "lv-save-card");
        const clock = [Math.floor(e.time / 60) % 24, e.time % 60].map(n => String(n).padStart(2, "0")).join(":");
        const date = "第 " + e.day + " 天 " + clock;
        const weather = ({ sunny:"晴", rain:"雨", cloudy:"多云", storm:"雷雨", snow:"雪" } as Record<string,string>)[e.weather] ?? e.weather;
        card.append(el("h3", date + (e.locked ? " · 已锁定" : "")),
          el("p", (SEASONS[e.season as keyof typeof SEASONS] ?? e.season) + " · " + weather + " · 钱包合计 " + e.wallets + " G"),
          el("p", e.residents.join("、")), el("p", (e.backup ? "回溯前备份" : "自动保存") + " · " + new Date(e.created).toLocaleString("zh-CN"), "lv-hint"));
        const actions = el("div", "", "lv-actions");
        const id = e.id;
        if (!recovery) actions.append(button("回溯", () => showConfirmDialog("回到" + date + "？当前进度会先备份并锁定。存档内的居民记忆与设置也会恢复。", () => history(save, "restore", { id })), true));
          actions.append(button(recovery ? "恢复为新存档" : "另开分支", () => {
            const name = input(save.slot.slice(0, 20) + (recovery ? "-恢复-" : "-分支-") + e.day, () => {}, 32);
            actions.replaceChildren(field("新存档标识", name), button("取消", render), button("创建", () => {
              const error = validateSlot(name.value);
              if (error) return options.message(error);
              history(save, "branch", { id, newSlot: name.value.trim() });
            }, true));
            name.select();
          }, recovery));
        if (!recovery) actions.append(button(e.locked ? "解锁" : "锁定", () => {
            const toggle = () => history(save, "lock", { id, locked: !e.locked });
            if (e.locked && data.entries.filter(v => !v.locked).length >= data.limit) showConfirmDialog("解锁将立即清理最早的未锁定记录，可能包括本条。继续？", toggle);
            else toggle();
          }));
        card.append(actions);
        grid.append(card);
      }
      root.append(grid);
      return;
    }
    if (panel.kind === "settings") {
      renderSettingsPanel(panel.save, panel.data);
      return;
    }
    const state = panel;
    const form = el("form", "", "lv-save-form"); form.noValidate = true;
    form.append(heading(state.kind === "import" ? "导入 JSON 备份" : "重命名小镇存档"));
    const feedback = el("p", "", "lv-error"); feedback.hidden = true; feedback.setAttribute("role", "alert"); feedback.tabIndex = -1;
    form.append(feedback);
    const fail = (text: string) => { feedback.hidden = false; feedback.textContent = text; feedback.focus(); };
    const destination = getConnectionConfig().apiBase;
    let slot = state.kind === "rename" ? state.save.slot : "import-" + Date.now().toString(36);
    let chosen: File | undefined;
    form.append(field("存档标识（不会覆盖已有标识）", input(slot, (v) => { slot = v; }, 32)));
    if (state.kind === "rename") form.append(el("p", "仅更改存档标识，小镇名称与居民资料保持不变。", "lv-hint"));
    else {
      form.append(el("p", destination ? "将上传到服务器：" + destination : "将保存到本机。原存档不变。", "lv-hint"));
      if (document.documentElement.dataset.valleyAndroid) {
        const pick = button("选择 JSON 备份", () => void options.run(async () => {
          const text = await androidPicker()!();
          if (typeof text !== "string" || disposed) return;
          chosen = undefined;
          pick.textContent = "选择 JSON 备份";
          parseImport(text);
          chosen = new File([text], "backup.json");
          feedback.hidden = true;
          pick.textContent = "已选择备份 · 重新选择";
        }));
        form.append(pick);
      } else {
        const file = el("input"); file.type = "file"; file.accept = ".json,application/json";
        file.addEventListener("change", () => { chosen = file.files?.[0]; });
        form.append(field("选择本机 JSON 备份", file));
      }
    }
    const actions = el("div", "", "lv-actions");
    const submit = button("确认", () => {}, true); submit.type = "submit";
    actions.append(button("取消", closePanel), submit); form.append(actions);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const message = validateSlot(slot); if (message) { fail(message); return; }
      if (options.getSaves().some((s) => s.slot === slot.trim() && (state.kind !== "rename" || s.slot !== state.save.slot))) { fail("该存档标识已存在，请使用新的标识。"); return; }
      if (state.kind === "import" && (!chosen || chosen.size > MAX_IMPORT_BYTES)) { fail("请选择不超过 8 MB 的 JSON 备份。"); return; }
      void options.run(async () => {
        if (state.kind === "rename") await options.request("rename", { slot: state.save.slot, newSlot: slot.trim() });
        else {
          const payload = parseImport(await chosen!.text());
          if (disposed) return;
          if (getConnectionConfig().apiBase !== destination) throw Error("连接已更改，请重新选择备份。");
          await options.request("import", { slot: slot.trim(), payload });
        }
        if (disposed) return;
        panel = undefined; render();
        try { await options.refresh(); }
        catch { throw new Error("存档操作已成功，但列表刷新失败。请点击刷新，不要重复提交刚才的操作。"); }
        render();
        options.message(state.kind === "import" ? "已导入为 " + slot.trim() + "，请在列表中加载。" : "存档已重命名。");
      });
    });
    root.append(form); focusHeading(root);
  }
  function render(focus = true): void {
    if (disposed) return;
    root.replaceChildren();
    if (panel) { actionForm(); return; }
    const remote = getConnectionConfig().apiBase;
    root.append(heading("小镇档案室"), el("p", remote ? "服务器存档 · " + remote : "本机存档 · 可导入其他设备的 JSON 备份", "lv-hint"));
    root.append(el("p", "备份可能包含日记和聊天记录，请妥善保管。", "lv-hint"));
    const actions = el("div", "", "lv-actions");
    actions.append(button("返回标题", options.back), button("刷新存档", () => { void options.run(options.refresh); }), button("导入 JSON", () => { panel = { kind: "import" }; render(); }));
    root.append(actions);
    const saves = options.getSaves();
    const pages = Math.max(1, Math.ceil(saves.length / 6)); page = Math.min(page, pages - 1);
    const recovery = options.getRecovery();
    if (recovery.length) {
      root.append(el("p", "以下存档无法读取，可从历史记录恢复。", "lv-hint"));
      for (const slot of recovery) root.append(button("查看历史 · " + slot, () => history({ slot })));
    } else if (!saves.length) root.append(el("p", "暂无存档。可导入备份，或返回主菜单创建小镇。", "lv-empty"));
    const grid = el("div", "", "lv-save-grid");
    for (const save of saves.slice(page * 6, page * 6 + 6)) {
      const card = saveCard(save, options.preview);
      if (save.slot === options.currentSlot()) card.append(el("p", "当前存档", "lv-hint"));
      const commands = el("div", "", "lv-actions");
      const btnDel = button("删除", () => {
        showConfirmDialog(
          `确定把「${save.townName || save.slot}」移入本地存档废纸篓吗？它将从列表移除，不影响其他存档。`,
          () => {
            void options.run(async () => {
              await options.request("delete", { slot: save.slot });
              if (disposed) return;
              await options.refresh();
              render(false);
              options.message("存档已移入本地废纸篓。");
            });
          },
        );
      });
      btnDel.classList.add("lv-danger");
      commands.append(
        button("加载", () => options.load(save.slot), true),
        button("历史", () => history(save)),
        button("设置", () => {
          void options.run(async () => {
            const reply = await options.request("settings", { slot: save.slot });
            if (disposed) return;
            panel = {
              kind: "settings",
              save,
              data: {
                slot: save.slot,
                townName: typeof reply.townName === "string" ? reply.townName : (save.townName || save.slot),
                driverMode: (reply.driverMode === "live" || reply.driverMode === "hybrid" ? reply.driverMode : "fake"),
                npcAiDialogue: reply.npcAiDialogue === true,
                residents: Array.isArray(reply.residents) ? (reply.residents as SaveSettingsData["residents"]) : [],
                presets: Array.isArray(reply.presets) ? (reply.presets as SaveSettingsData["presets"]) : [],
              },
            };
            render();
          });
        }),
        button("重命名", () => { panel = { kind: "rename", save }; render(); }),
        button("导出 JSON", () => {
          void options.run(async () => {
            const reply = await options.request("export", { slot: save.slot });
            if (!Object.hasOwn(reply, "payload")) throw new Error("导出结果缺少备份内容，请重试。");
            if (disposed) return;
            const picker = androidPicker();
            if (picker) {
              const text = JSON.stringify(reply.payload);
              if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES - 128) throw Error("备份超过导入大小限制，无法生成可恢复的文件。");
              const done = await picker("Valley-" + save.slot.replace(/[^a-zA-Z0-9_-]/g, "_"), text);
              if (!disposed) options.message(done ? "JSON 备份已保存。" : "已取消导出。");
            } else { download(save.slot, reply.payload); options.message("JSON 备份已交给浏览器下载。"); }
          });
        }),
        btnDel,
      );
      if (remote) commands.append(button("复制到本机", () => {
        showConfirmDialog(`将「${save.townName || save.slot}」的最近一次存档复制到本机？原存档会保留，模型密钥不会复制。`, () => {
          void options.run(async () => {
            if (remote !== getConnectionConfig().apiBase) throw Error("服务器已切换，请刷新存档列表。");
            const { payload } = await options.request("export", { slot: save.slot });
            if (disposed) return;
            const slot = "copy-" + Date.now().toString(36);
            await requestSaveApi(fetch, "import", { slot, payload });
            options.message("已复制为 " + slot + "。恢复本机连接后可在存档管理中加载。");
          });
        });
      }));
      card.append(commands); grid.append(card);
    }
    root.append(grid);
    if (pages > 1) {
      const pagination = el("div", "", "lv-actions");
      const prev = button("上一页", () => { page--; render(); }); prev.disabled = page === 0;
      const next = button("下一页", () => { page++; render(); }); next.disabled = page === pages - 1;
      pagination.append(prev, el("span", `${page + 1} / ${pages}`), next); root.append(pagination);
    }
    if (focus) focusHeading(root);
  }
  render();
  return {
    refresh() { if (!panel) render(false); },
    dispose() { disposed = true; downloads.forEach((url, timer) => { clearTimeout(timer); URL.revokeObjectURL(url); }); downloads.clear(); },
  };
}

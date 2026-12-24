import { bondEditor, defaultBond } from "./user-bond.ts";
import { showConfirmDialog } from "./title-dom.ts";
import { desktopDrivers, driverOptions, modelPicker } from "./resident-drivers.ts";

export interface PublicLlmPreset {
  id: string;
  name: string;
  protocol: "openai-compatible" | "openai" | "anthropic" | "google";
  baseURL: string;
  model: string;
  reasoningEffort?: "low" | "medium" | "high" | "auto";
  network?:import("../../../src/model-network.ts").ModelNetwork;
  maxTokens?: number;
  hasApiKey: boolean;
  apiKeyMasked: string;
}

export interface ResidentModelSlot {
  userBond?: string;
  id: string;
  name: string;
  modelPresetId: string;
  assistantModel?:string;
  driver?:"agy"|"codex";
  connected?:boolean;
  driverError?:string;
}

export interface LlmPresetsSnapshot {
  started?: boolean;
  currentSlot?: string;
  presets?: PublicLlmPreset[];
  npcPresetId?: string;
  residentModels?: Record<string, string>;
  residents?: ResidentModelSlot[];
}

export interface MainFormValues {
  protocol: PublicLlmPreset["protocol"];
  baseURL: string;
  apiKey: string;
  model: string;
  reasoningEffort: "low" | "medium" | "high" | "auto";
  network?:PublicLlmPreset["network"];
  maxTokens?: number;
}

export interface LlmPresetBarOptions {
  host: HTMLElement;
  readForm: () => MainFormValues;
  onLoadPreset: (preset: PublicLlmPreset) => void;
  onLoadDefault: () => void;
  savePatch: (patch: Record<string, unknown>) => Promise<LlmPresetsSnapshot | null>;
  onNotify: (msg: string) => void;
}

export interface LlmPresetBarHandle {
  sync: (data: LlmPresetsSnapshot) => void;
}

export interface SaveModelAssignOptions {
  changeDriver?:(id:string,value:string,slot:string)=>Promise<void>;
  host: HTMLElement;
  activeBody?: HTMLElement | null;
  onOpenLlmTab: () => void;
  savePatch: (patch: Record<string, unknown>) => Promise<LlmPresetsSnapshot | null>;
  onNotify: (msg: string) => void;
}

export interface SaveModelAssignHandle {
  sync: (data: LlmPresetsSnapshot) => void;
}

const STYLE_ID = "lv-llm-presets-style";
function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .lv-pbar { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; margin-bottom: 10px; background: rgba(138, 98, 60, 0.09); border: 1px solid rgba(138, 98, 60, 0.28); border-radius: 10px; color: #3d2817; font-size: 12px; }
    .lv-pbar-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .lv-pbar-label { font-weight: 700; color: #4a2e18; white-space: nowrap; }
    .lv-pbar-select { flex: 1; min-width: 180px; padding: 5px 8px; border-radius: 6px; border: 1px solid #a8825a; background: #fffaf0; color: #3d2817; font-size: 12px; }
    .lv-pbar-name-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-top: 6px; border-top: 1px dashed rgba(138, 98, 60, 0.3); }
    .lv-pbar-name-row[hidden] { display: none; }
    .lv-pbar-input { flex: 1; min-width: 160px; padding: 5px 8px; border-radius: 6px; border: 1px solid #a8825a; background: #fff; color: #3d2817; font-size: 12px; }
    .lv-pbar-hint { font-size: 11px; color: #7c5c3e; margin: 0; }
    .lv-sassign { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
    .lv-sassign-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .lv-sassign-title { font-size: 13px; font-weight: 700; color: #4a2e18; margin: 0; }
    .lv-sassign-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; }
    .lv-sassign-row { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; background: #fffaf0; border: 1px solid rgba(138, 98, 60, 0.25); border-radius: 8px; }
    .lv-sassign-row label { font-weight: 600; color: #4a2e18; font-size: 12px; }
    .lv-sassign-row select { padding: 5px 8px; border-radius: 6px; border: 1px solid #a8825a; background: #fff; color: #3d2817; font-size: 12px; }
    .lv-sassign-empty { padding: 14px; background: rgba(138, 98, 60, 0.08); border: 1px dashed rgba(138, 98, 60, 0.35); border-radius: 10px; color: #5c3d22; font-size: 12px; line-height: 1.6; }
  `;
  document.head.appendChild(style);
}

function makePresetId(): string {
  return `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function serializeExistingPreset(x: PublicLlmPreset): Record<string, unknown> {
  return {
    id: x.id,
    name: x.name,
    protocol: x.protocol,
    baseURL: x.baseURL,
    model: x.model,
    reasoningEffort: x.reasoningEffort ?? "low",
    network:x.network,
    ...(x.maxTokens ? { maxTokens: x.maxTokens } : {}),
  };
}

/** 全局「模型配置」顶部的单一预设栏：与下方同一套表单联动，不再重复渲染第二套表单。 */
export function createLlmPresetBar(options: LlmPresetBarOptions): LlmPresetBarHandle {
  ensureStyles();

  let presets: PublicLlmPreset[] = [];
  let selectedId = "";
  let namingNew = false;
  let busy = false;

  const root = document.createElement("div");
  root.className = "lv-pbar";
  options.host.replaceChildren(root);

  function render(): void {
    root.replaceChildren();

    const row = document.createElement("div");
    row.className = "lv-pbar-row";

    const lbl = document.createElement("span");
    lbl.className = "lv-pbar-label";
    lbl.textContent = "配置预设";

    const sel = document.createElement("select");
    sel.className = "lv-pbar-select";
    sel.setAttribute("aria-label", "选择已保存的模型预设");
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = "— 当前默认主模型 —";
    sel.appendChild(defOpt);
    for (const p of presets) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.name}（${p.model}）`;
      sel.appendChild(opt);
    }
    if (selectedId && !presets.some((p) => p.id === selectedId)) selectedId = "";
    sel.value = selectedId;
    sel.disabled = busy;
    sel.addEventListener("change", () => {
      selectedId = sel.value;
      namingNew = false;
      const picked = presets.find((p) => p.id === selectedId);
      if (picked) {
        options.onLoadPreset(picked);
      } else {
        options.onLoadDefault();
      }
      render();
    });

    const btnSaveAs = document.createElement("button");
    btnSaveAs.type = "button";
    btnSaveAs.className = "hud-btn";
    btnSaveAs.textContent = namingNew ? "取消另存" : "+ 另存为预设";
    btnSaveAs.disabled = busy;
    btnSaveAs.addEventListener("click", () => {
      namingNew = !namingNew;
      render();
    });

    row.append(lbl, sel, btnSaveAs);

    const activePreset = presets.find((p) => p.id === selectedId);
    if (activePreset) {
      const btnUpdate = document.createElement("button");
      btnUpdate.type = "button";
      btnUpdate.className = "hud-btn";
      btnUpdate.textContent = "更新此预设";
      btnUpdate.disabled = busy;
      btnUpdate.addEventListener("click", () => {
        const f = options.readForm();
        if (!f.model.trim()) { options.onNotify("请先在下方填写模型名称"); return; }
        if (f.protocol === "openai-compatible" && !f.baseURL.trim()) {
          options.onNotify("OpenAI 兼容协议需要填写 Base URL");
          return;
        }
        const updatedEntry: Record<string, unknown> = {
          id: activePreset.id,
          name: activePreset.name,
          protocol: f.protocol,
          baseURL: f.baseURL.trim(),
          model: f.model.trim(),
          reasoningEffort: f.reasoningEffort,
          network:f.network,
          ...(f.maxTokens ? { maxTokens: f.maxTokens } : {}),
          ...(f.apiKey.trim() ? { apiKey: f.apiKey.trim() } : {}),
        };
        const nextList = presets.map((x) => (x.id === activePreset.id ? updatedEntry : serializeExistingPreset(x)));
        void submit({ presets: nextList }, `已更新预设「${activePreset.name}」`);
      });

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "hud-btn";
      btnDel.textContent = "删除";
      btnDel.disabled = busy;
      btnDel.addEventListener("click", () => {
        showConfirmDialog(`确定删除预设「${activePreset.name}」？已使用该预设的居民将回退为跟随默认主模型。`, () => {
          const nextList = presets.filter((x) => x.id !== activePreset.id).map(serializeExistingPreset);
          selectedId = "";
          void submit({ presets: nextList }, `已删除预设「${activePreset.name}」`).then((ok) => {
            if (ok) options.onLoadDefault();
          });
        });
      });

      row.append(btnUpdate, btnDel);
    }

    root.appendChild(row);

    const nameRow = document.createElement("div");
    nameRow.className = "lv-pbar-name-row";
    nameRow.hidden = !namingNew;

    const inpName = document.createElement("input");
    inpName.type = "text";
    inpName.className = "lv-pbar-input";
    inpName.placeholder = "输入预设名称（如：DeepSeek 思考 / 轻量快速）";
    inpName.maxLength = 40;

    const btnConfirmNew = document.createElement("button");
    btnConfirmNew.type = "button";
    btnConfirmNew.className = "hud-btn primary-submit";
    btnConfirmNew.textContent = "保存当前表单为新预设";
    btnConfirmNew.disabled = busy;
    btnConfirmNew.addEventListener("click", () => {
      const name = inpName.value.trim();
      if (!name) { options.onNotify("请输入预设名称"); return; }
      const f = options.readForm();
      if (!f.model.trim()) { options.onNotify("请先在下方填写模型名称"); return; }
      if (f.protocol === "openai-compatible" && !f.baseURL.trim()) {
        options.onNotify("OpenAI 兼容协议需要填写 Base URL");
        return;
      }
      const id = makePresetId();
      const entry: Record<string, unknown> = {
        id,
        name,
        protocol: f.protocol,
        baseURL: f.baseURL.trim(),
        model: f.model.trim(),
        reasoningEffort: f.reasoningEffort,
        network:f.network,
        ...(f.maxTokens ? { maxTokens: f.maxTokens } : {}),
        ...(f.apiKey.trim() ? { apiKey: f.apiKey.trim() } : {}),
      };
      const nextList = [...presets.map(serializeExistingPreset), entry];
      selectedId = id;
      namingNew = false;
      void submit({ presets: nextList }, `已保存新预设「${name}」，可在「存档设置」或建镇时分配给居民`);
    });

    nameRow.append(inpName, btnConfirmNew);
    root.appendChild(nameRow);

    const hint = document.createElement("p");
    hint.className = "lv-pbar-hint";
    hint.textContent = activePreset
      ? `正在编辑预设「${activePreset.name}」：点「更新此预设」保存修改，或点下方「保存为默认主模型」将其设为全局默认。`
      : "填写下方表单后，点「+ 另存为预设」可存成可复用配置（供不同居民/NPC 分别选用），点底部按钮则保存为默认主模型。";
    root.appendChild(hint);
  }

  async function submit(patch: Record<string, unknown>, okMsg: string): Promise<boolean> {
    busy = true;
    render();
    try {
      const updated = await options.savePatch(patch);
      if (updated) {
        presets = Array.isArray(updated.presets) ? updated.presets : [];
        options.onNotify(okMsg);
        return true;
      }
      return false;
    } finally {
      busy = false;
      render();
    }
  }

  function sync(data: LlmPresetsSnapshot): void {
    presets = Array.isArray(data.presets) ? data.presets : [];
    render();
  }

  render();
  return { sync };
}

/** 「存档设置」页签内的居民与 NPC 独立模型分配面板（即选即存，未进存档时自动隐藏）。 */
export function createSaveModelAssignPanel(options: SaveModelAssignOptions): SaveModelAssignHandle {
  ensureStyles();

  let started = false;
  let currentSlot = "";
  let presets: PublicLlmPreset[] = [];
  let residents: ResidentModelSlot[] = [];
  let npcPresetId = "";
  let busy = false;

  const root = document.createElement("div");
  root.className = "lv-sassign";
  options.host.replaceChildren(root);

  function render(): void {
    root.replaceChildren();
    if (options.activeBody) {
      options.activeBody.style.display = started ? "" : "none";
    }
    if (!started) {
      const box = document.createElement("div");
      box.className = "lv-sassign-empty";
      box.textContent = "当前位于起始页，尚未进入具体存档。进入任意存档（或新建小镇）后，可在此调整该存档的运行模式、互动开关，并为每位居民与 NPC 对话单独分配模型。";
      root.appendChild(box);
      return;
    }

    const head = document.createElement("div");
    head.className = "lv-sassign-head";
    const title = document.createElement("h4");
    title.className = "lv-sassign-title";
    title.textContent = `当前存档（${currentSlot || "未命名"}）· 居民与 NPC 独立模型`;
    head.appendChild(title);

    if (presets.length === 0) {
      const btnGo = document.createElement("button");
      btnGo.type = "button";
      btnGo.className = "hud-btn";
      btnGo.textContent = "去「模型配置」添加预设 →";
      btnGo.addEventListener("click", () => options.onOpenLlmTab());
      head.appendChild(btnGo);
    }
    root.appendChild(head);

    const hint = document.createElement("p");
    hint.className = "lv-pbar-hint";
    hint.textContent = presets.length > 0
      ? "下拉切换后立即保存并随存档持久化（下次思考起生效）；未指定时跟随「模型配置」中的默认主模型。"
      : "未指定模型时跟随默认主模型。";
    root.appendChild(hint);

    const grid = document.createElement("div");
    grid.className = "lv-sassign-grid";

    const buildSelect = (currentVal: string, onChange: (nextVal: string) => void): HTMLSelectElement => {
      const sel = document.createElement("select");
      sel.disabled = busy;
      const defOpt = document.createElement("option");
      defOpt.value = "";
      defOpt.textContent = "跟随默认主模型";
      sel.appendChild(defOpt);
      for (const p of presets) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `${p.name}（${p.model}）`;
        sel.appendChild(opt);
      }
      sel.value = presets.some((p) => p.id === currentVal) ? currentVal : "";
      sel.addEventListener("change", () => onChange(sel.value));
      return sel;
    };

    const collectResidentMap = (overrideId?: string, overrideVal?: string): Record<string, string> => {
      const map: Record<string, string> = {};
      for (const r of residents) {
        const val = r.id === overrideId ? (overrideVal ?? "") : r.modelPresetId;
        if (val) map[r.id] = val;
      }
      return map;
    };

    for (const r of residents) {
      const row = document.createElement("div");
      row.className = "lv-sassign-row";
      const lbl = document.createElement("label");
      lbl.textContent = `居民 · ${r.name}`;
      const change=async (value:string)=>{
        if(!options.changeDriver || busy) return;
        busy=true; render();
        try{await options.changeDriver(r.id,value,currentSlot)}finally{busy=false;render()}
      };
      const sel = buildSelect(r.modelPresetId, (nextVal) => {
        if(nextVal.startsWith("@") || r.driver){void change(nextVal);return;}
        const pName = presets.find((p) => p.id === nextVal)?.name ?? "默认主模型";
        void commit(
          { residentModels: collectResidentMap(r.id, nextVal) },
          `已将「${r.name}」切换为：${pName}`,
        );
      });
      for (const [value,label] of Object.entries(driverOptions("@"+r.driver)))
        sel.add(new Option(label,value));
      sel.setAttribute("aria-label",r.name+"的模型");
      row.append(lbl,sel);
      if(r.driver){
        sel.value="@"+r.driver;
        if(desktopDrivers && options.changeDriver && !busy)
          row.append(modelPicker(r.driver,r.assistantModel,id=>void change("@"+r.driver+"#"+id)));
        if(!desktopDrivers || !options.changeDriver) sel.disabled=true;
        if(!r.connected && desktopDrivers && options.changeDriver){
          const retry=document.createElement("button");
          retry.type="button";retry.disabled=busy;retry.className="hud-btn";
          retry.textContent="重新连接";
          retry.onclick=()=>void change("@"+r.driver);
          if(r.driverError) row.append(document.createTextNode(r.driverError));
          row.append(retry);
        }
      }
      grid.appendChild(row);
    }

    const npcRow = document.createElement("div");
    npcRow.className = "lv-sassign-row";
    const npcLbl = document.createElement("label");
    npcLbl.textContent = "NPC 对话（全镇 18 位镇民）";
    const npcSel = buildSelect(npcPresetId, (nextVal) => {
      const pName = presets.find((p) => p.id === nextVal)?.name ?? "默认主模型";
      void commit({ npcPresetId: nextVal }, `已将 NPC 对话切换为：${pName}`);
    });
    npcRow.append(npcLbl, npcSel);
    grid.appendChild(npcRow);

    root.appendChild(grid);
    const heading = document.createElement("h4");
    heading.className = "lv-sassign-title";
    heading.textContent = "居民与你的关系";
    root.append(heading);
    for (const r of residents) {
      const row = document.createElement("div");
      row.className = "lv-sassign-row";
      const label = document.createElement("label");
      label.textContent = r.name;
      const save = document.createElement("button");
      save.type = "button";
      save.className = "hud-btn";
      save.textContent = "保存关系";
      save.disabled = true;
      const original = r.userBond ?? defaultBond(residents.length);
      let next = original;
      const editor = bondEditor(original, value => {
        next = value.trim();
        save.disabled = busy || !next || next === original;
      });
      save.onclick = () => void commit({slot:currentSlot,botId:r.id,userBond:next}, `已保存与${r.name}的关系`);
      editor.append(save);
      row.append(label,editor);
      root.append(row);
    }
  }

  async function commit(patch: Record<string, unknown>, okMsg: string): Promise<void> {
    busy = true;
    render();
    try {
      const updated = await options.savePatch(patch);
      if (updated) {
        applySnapshot(updated);
        options.onNotify(okMsg);
      }
    } finally {
      busy = false;
      render();
    }
  }

  function applySnapshot(data: LlmPresetsSnapshot): void {
    started = data.started === true;
    currentSlot = typeof data.currentSlot === "string" ? data.currentSlot : "";
    presets = Array.isArray(data.presets) ? data.presets : [];
    residents = Array.isArray(data.residents) ? data.residents : [];
    npcPresetId = typeof data.npcPresetId === "string" ? data.npcPresetId : "";
  }

  function sync(data: LlmPresetsSnapshot): void {
    applySnapshot(data);
    render();
  }

  render();
  return { sync };
}

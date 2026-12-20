import { createTownDraft, DRIVERS, ECONOMIES, FIELDS, SEASONS, serializeTownDraft, setEconomy, transitionStep, validateTownDraft, type NewTownPayload, type TownDraft } from "./town-draft.ts";
import { button, check, el, field, focusHeading, heading, input, numberField, select } from "./title-dom.ts";
import { renderResidents, type WizardModelPresetOption } from "./town-residents.ts";
import { renderTownSummary } from "./town-summary.ts";
import type { ResidentPreview } from "./resident-preview.ts";
export { createTownDraft, serializeTownDraft, transitionStep } from "./town-draft.ts";

export interface TownWizardOptions {
  root: HTMLElement;
  preview: ResidentPreview;
  draft?: TownDraft;
  loadModelPresets?: () => Promise<WizardModelPresetOption[]>;
  onCancel(): void;
  onCreate(payload: NewTownPayload): Promise<void>;
}
export interface TownWizard {
  draft: TownDraft;
  show(): void;
  suspend(): void;
  setBusy(busy: boolean): void;
  dispose(): void;
}
export function createTownWizard(options: TownWizardOptions): TownWizard {
  const { root, preview } = options;
  const draft = options.draft ?? createTownDraft();
  let active = false;
  let disposed = false;
  let busy = false;
  let form: HTMLFormElement | undefined;
  let controls: HTMLFieldSetElement | undefined;
  let feedback: HTMLElement | undefined;
  let modelPresets: WizardModelPresetOption[] = [];
  let refreshNpc = () => {};
  function error(message: string): void {
    if (!feedback) return;
    feedback.textContent = message; feedback.hidden = false; feedback.focus();
  }
  function worldRules(): HTMLElement {
    const section = el("section", "", "lv-world-rules");
    const identity = el("div", "", "lv-form-grid");
    const townName = input(draft.townName, (v) => { draft.townName = v; }, 40); townName.required = true;
    const slot = input(draft.slot, (v) => { draft.slot = v; }, 32); slot.required = true;
    identity.append(field("小镇名称", townName), field("初始季节", select(draft.initialSeason, SEASONS, (v) => { draft.initialSeason = v; render(); })));
    section.append(identity);
    const presets = el("div", "", "lv-economies");
    const descriptions = { cozy: "2000 G · 已开垦六格", standard: "500 G · 未开垦" } as const;
    for (const [key, name] of Object.entries({standard: ECONOMIES.standard, cozy: ECONOMIES.cozy})) {
      const economy = key as keyof typeof descriptions;
      const choice = button(`${name}\n${descriptions[economy]}`, () => { setEconomy(draft, economy); render(); });
      choice.setAttribute("aria-pressed", String(economy === draft.economy)); presets.append(choice);
    }
    const seed = {spring:"防风草", summer:"萝卜", autumn:"小白菜", winter:"冬萝卜"}[draft.initialSeason];
    section.append(el("h3", "经济起步"), presets, el("p", "每位居民获赠" + seed + "种子 × 6", "lv-hint"));
    const tuning = el("details", "", "lv-tuning");
    tuning.append(el("summary", `存档标识与起步设置 · ${draft.initialCoins} 金币 / ${FIELDS[draft.initialFields]}`));
    tuning.append(numberField("初始金币", draft.initialCoins, 0, 100000, 1, (v) => { draft.initialCoins = v; }), field("初始田地", select(draft.initialFields, FIELDS, (v) => { draft.initialFields = v; })));
    tuning.append(field("存档标识（已自动生成，可改用字母、数字、_ 或 -）", slot));
    section.append(tuning);
    const driving = el("div", "", "lv-form-grid");
    driving.append(field("运行模式", select(draft.driverMode, DRIVERS, (v) => { draft.driverMode = v; })), numberField("默认倍速（0.25–60）", draft.defaultSpeed, 0.25, 60, 0.25, (v) => { draft.defaultSpeed = v; }));
    if (draft.driverMode !== "hybrid") driving.querySelector('option[value="hybrid"]')?.remove();
    const dialogue=el("div","","lv-form-grid");
    const picker=el("div");
    const sight=el("div");
    sight.append(check("允许居民查看场景图片",!!draft.vision,v=>{draft.vision=v;}),
      el("small","需要支持图片输入的模型，可能增加用量。","lv-hint"));
    refreshNpc=()=>{
      sight.hidden=draft.driverMode==="fake";
      picker.replaceChildren();
      if(!draft.npcAiDialogue || draft.driverMode==="fake") return;
      const choices:Record<string,string>={"":"沿用镇民默认配置"};
      for(const p of modelPresets) choices[p.id]=p.name+"（"+p.model+"）";
      const menu=select(draft.npcPresetId??"",choices,id=>{draft.npcPresetId=id;});
      menu.setAttribute("aria-label","镇民对话模型");
      picker.append(field("镇民对话模型",menu));
      if(!modelPresets.length) picker.append(el("small","暂无 API 预设，可在「设置 → 模型配置」中添加。","lv-hint"));
    };
    driving.addEventListener("change",()=>refreshNpc());
    dialogue.append(check("使用 AI 生成镇民对话",draft.npcAiDialogue,v=>{draft.npcAiDialogue=v;refreshNpc();}),picker);
    section.append(driving,sight,dialogue);
    refreshNpc();
    section.append(el("p", "模拟模式下，居民按游戏规则行动。AI 对话仅在 AI 模式下生效，可能产生费用。进入游戏后可在「存档设置」中更改。", "lv-hint"));
    return section;
  }
  async function advance(): Promise<void> {
    if (busy || !active || disposed) return;
    // Validate pure draft before native hidden-details constraints, so errors remain visible and focusable.
    const message = validateTownDraft(draft, draft.step);
    if (message) {
      if (message.includes("存档")) form?.querySelector("details")?.setAttribute("open", "");
      error(message); return;
    }
    if (draft.step !== 3) {
      const message = transitionStep(draft, 1);
      if (message) error(message); else render();
      return;
    }
    busy = true; syncBusy();
    try { await options.onCreate(serializeTownDraft(draft)); }
    catch (cause) { if (!disposed && active) error(cause instanceof Error ? cause.message : "创建未成功，请稍后重试。草稿已保留。"); }
    finally { busy = false; if (!disposed) syncBusy(); }
  }
  function syncBusy(): void {
    if (controls) controls.disabled = busy;
    form?.setAttribute("aria-busy", String(busy));
  }
  function render(): void {
    if (!active || disposed) return;
    preview.detach();
    root.replaceChildren();
    form = el("form", "", "lv-wizard"); form.noValidate = true;
    form.addEventListener("submit", (event) => { event.preventDefault(); void advance(); });
    const names = ["小镇与世界规则", "居民、换装与关系", "确认并创建"];
    form.append(el("p", "新建小镇", "lv-eyebrow"), heading(`${draft.step} / 3 · ${names[draft.step - 1]}`));
    const steps = el("ol", "", "lv-steps");
    names.forEach((text, index) => {
      const item = el("li", `${index + 1}. ${text}`);
      if (index + 1 === draft.step) item.setAttribute("aria-current", "step");
      steps.append(item);
    });
    form.append(steps);
    feedback = el("p", "", "lv-error"); feedback.hidden = true; feedback.tabIndex = -1; feedback.setAttribute("role", "alert");
    form.append(feedback);
    controls = el("fieldset", "", "lv-wizard-fields");
    controls.append(el("legend", names[draft.step - 1], "lv-sr-only"));
    if (draft.step === 1) controls.append(worldRules());
    else if (draft.step === 2) controls.append(renderResidents(draft, preview, render, modelPresets));
    else controls.append(renderTownSummary(draft, preview,modelPresets.find(p=>p.id===draft.npcPresetId)?.name));
    const footer = el("footer", "", "lv-wizard-footer");
    footer.append(button("返回标题（保留草稿）", () => { if (!busy) options.onCancel(); }));
    if (draft.step > 1) footer.append(button("上一步", () => { if (!busy) { transitionStep(draft, -1); render(); } }));
    const next = button(draft.step === 3 ? "确认入住 · 启程" : "下一步", () => {}, true); next.type = "submit";
    footer.append(next); controls.append(footer); form.append(controls); root.append(form);
    syncBusy(); focusHeading(root);
  }
  return {
    draft,
    show() {
      active = true;
      render();
      if (options.loadModelPresets) {
        void options.loadModelPresets().then((list) => {
          if (disposed || !active) return;
          modelPresets = list;
          if(draft.step===1) refreshNpc();
          if (draft.step === 2) render();
        }).catch(() => {});
      }
    },
    suspend() { active = false; preview.detach(); },
    setBusy(value) { busy = value; syncBusy(); },
    dispose() { active = false; disposed = true; preview.detach(); root.replaceChildren(); },
  };
}

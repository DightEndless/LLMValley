import { bondEditor, defaultBond } from "./user-bond.ts";
import { driverDefault, driverOptions, modelPicker } from "./resident-drivers.ts";
import {designerPanel} from "./designer.ts";
import {patterns} from "../character/pattern.ts";
import { townWardrobe } from "./town-wardrobe.ts";
import {
  applyPersonaTemplate,
  applyPresetTemplate,
  PERSONA_TEMPLATES,
  PRESET_TEMPLATES,
  removeResident,
  resizeRoster,
  type PersonaTemplate,
  type PresetTemplate,
  type TownDraft,
} from "./town-draft.ts";
import { RELATIONSHIP_LABELS } from "./relationship-setup.ts";
import { button, check, el, field, input, select, showConfirmDialog, textarea } from "./title-dom.ts";
import type { ResidentPreview } from "./resident-preview.ts";

export interface WizardModelPresetOption {
  id: string;
  name: string;
  model: string;
}

export function renderResidents(
  draft: TownDraft,
  preview: ResidentPreview,
  redraw: () => void,
  modelPresets: readonly WizardModelPresetOption[] = [],
  invitation = false,
): HTMLElement {
  const root = el("section");
  const roster = el("div", "", "lv-roster-bar");
  const countGroup = el("div", "", "lv-actions");
  countGroup.setAttribute("role", "group");
  countGroup.setAttribute("aria-label", "初始居民人数");
  for (const count of [1, 2, 3, 4]) {
    const apply = () => { resizeRoster(draft, count); redraw(); };
    const choice = button(count + " 人", () => {
      if (count === draft.residents.length) return;
      if (count < draft.residents.length) {
        showConfirmDialog("减少人数会移除末尾居民及相关关系。确定继续吗？", apply);
      } else apply();
    });
    choice.setAttribute("aria-pressed", String(count === draft.residents.length));
    countGroup.append(choice);
  }
  roster.append(el("span", "初始居民人数"), countGroup);
  const tabs = el("div", "", "lv-actions");
  tabs.setAttribute("aria-label", "选择要编辑的居民");
  for (const resident of draft.residents) {
    const tab = button(resident.name || "未命名居民", () => { draft.selected = resident.key; redraw(); });
    tab.setAttribute("aria-pressed", String(resident.key === draft.selected));
    tabs.append(tab);
  }
  roster.append(tabs);
  if (!invitation) root.append(roster);
  const r = draft.residents.find((resident) => resident.key === draft.selected)!;
  const templates = el("div", "", "lv-resident-columns");
  const editor = el("div", "", "lv-resident-editor");

  // 1) 预设模板（外形 + 基础背景，不覆盖性格；涵盖全部男女官方预设）
  const presetChoices = Object.fromEntries(Object.entries(PRESET_TEMPLATES).map(([key, value]) => [key, value.label])) as Record<PresetTemplate, string>;
  let presetTpl: PresetTemplate = r.selectedPreset ?? "whale_f";
  const presetBar = el("div", "", "lv-actions");
  presetBar.append(field("预设模板（外形、姓名与背景来历）", select(presetTpl, presetChoices, (value) => { presetTpl = value; r.selectedPreset = value; })), button("套用预设", () => {
    showConfirmDialog("套用预设模板将更新外形套装与基础背景，已填写的性格设定会保留。继续吗？", () => {
      draft.residents[draft.residents.indexOf(r)] = applyPresetTemplate(r, presetTpl); redraw();
    });
  }));

  // 2) 独立性格模板（仅填充性格/口吻/喜好/厌恶，不改外形与姓名）
  const personaChoices = Object.fromEntries(Object.entries(PERSONA_TEMPLATES).map(([key, value]) => [key, value.label])) as Record<PersonaTemplate, string>;
  let personaTpl: PersonaTemplate = r.selectedPersona ?? "calm_detail";
  const personaBar = el("div", "", "lv-actions");
  personaBar.append(field("性格模板（独立可选）", select(personaTpl, personaChoices, (value) => { personaTpl = value; r.selectedPersona = value; })), button("套用性格", () => {
    showConfirmDialog("套用性格模板将替换性格特征、说话方式、喜好与厌恶；姓名、背景、外形和住房保持不变。继续吗？", () => {
      draft.residents[draft.residents.indexOf(r)] = applyPersonaTemplate(r, personaTpl); redraw();
    });
  }));

  templates.append(presetBar,personaBar);

  const nameControl = input(r.name, (value) => { r.name = value; }, 20);
  const nameLabel = field("姓名", nameControl);
  nameControl.required = true;
  editor.append(nameLabel);
  editor.append(field("与你的关系", bondEditor(r.persona.userBond ?? defaultBond(draft.residents.length), value => { r.persona.userBond = value; })));
  editor.append(field("最初的愿望（选填）", textarea(r.persona.wish ?? "", value => { r.persona.wish = value; }, 60)));
  for (const [key, label] of [["background", "来历与背景"], ["traits", "性格特征"], ["speechStyle", "说话方式"], ["likes", "喜好"], ["dislikes", "厌恶"]] as const) {
    editor.append(field(label, textarea(r.persona[key], (value) => { r.persona[key] = value; }, key === "background" ? 2000 : key === "speechStyle" ? 500 : 1000)));
  }
  editor.append(check("允许这位居民进城后自主换装", r.allowAutonomousOutfit, (value) => { r.allowAutonomousOutfit = value; }));
  editor.append(el("p", "默认允许。取消仅限制自主换装，不妨碍你手动编辑外观。切换模板不会重新勾选。", "lv-hint"));
  const models:Record<string,string>={"":"跟随默认主模型"};
  for (const p of modelPresets) models[p.id]=p.name+"（"+p.model+"）";
  if (!invitation) Object.assign(models,driverOptions());
  const current=r.assistantDriver ? "@"+r.assistantDriver : r.modelPresetId ?? "";
  editor.append(field("居民模型",select(current in models ? current : "",models,value=>{
    r.assistantDriver=value==="@agy"?"agy":value==="@codex"?"codex":undefined;
    r.assistantModel=r.assistantDriver?driverDefault(r.assistantDriver)||undefined:undefined;
    r.modelPresetId=r.assistantDriver?undefined:value||undefined;
    redraw();
  })));
  if(r.assistantDriver) editor.append(modelPicker(r.assistantDriver,r.assistantModel,id=>{r.assistantModel=id;}));
  if(r.assistantDriver) editor.append(el("p","首次进入小镇时确认使用本机账号额度。","lv-hint"));
  if (!r.assistantDriver) editor.append(el("p", modelPresets.length > 0
    ? "可在「设置 → 存档设置」中随时更改每位居民的模型；留空则跟随默认主模型。"
    : "可在「设置 → 模型配置」中另存多个预设，以便建镇时为不同居民分别指定模型；进镇后也可在「存档设置」随时修改。", "lv-hint"));
  if (!invitation && draft.residents.length > 1) editor.append(button("移除此居民", () => {
    showConfirmDialog(`移除「${r.name}」及其关系？其他居民的身份不会错位。`, () => { removeResident(draft, r.key); redraw(); });
  }));
  const dressing = el("aside", "", "lv-dressing");
  const studioName = el("h3", r.name + " · 试衣间");
  nameControl.addEventListener("input", () => {
    studioName.textContent = (r.name || "未命名居民") + " · 试衣间";
    const currentTab = tabs.querySelector('[aria-pressed="true"]');
    if (currentTab) currentTab.textContent = r.name || "未命名居民";
  });
  dressing.append(studioName);
  const stage = el("div", "", "lv-preview-host");
  const studio=el("div","","lv-studio");
  const model=el("div","","lv-model");
  function updatePreview(): void { preview.setAppearance(r.appearance); }
  const skin=input(r.appearance.skin,value=>{ r.appearance.skin=value;updatePreview(); });
  skin.type="color";
  model.append(stage,field("肤色",skin));
  studio.append(model,townWardrobe(r,updatePreview));
  const designer=designerPanel(()=>r.appearance,p=>{
    r.appearance.outfit.customParts=patterns({...r.appearance.outfit.customParts,[p.slot]:p});
    updatePreview();
  });
  designer.root.addEventListener("undress",updatePreview);
  dressing.append(studio,designer.root);
  const profile = el("div", "", "lv-profile");
  profile.append(templates, editor);
  const workshop = el("div", "", "lv-workshop");
  workshop.append(dressing, profile);
  root.append(workshop);
  const relations = el("section", "", "lv-relationships");
  function refreshRelations(): void {
    relations.replaceChildren();
    if (draft.residents.length < 2) return;
    relations.append(el("h3", "关系网 · 两两设定"), el("p", "未启用的关系不额外写入；恋爱默认不允许。双向印象分别保存。", "lv-hint"));
    for (const pair of draft.pairs) {
      const earlier = draft.residents.find((resident) => resident.key === pair.earlier)!;
      const later = draft.residents.find((resident) => resident.key === pair.later)!;
      const detail = el("details", "", "lv-pair");
      detail.open = pair.enabled;
      detail.append(el("summary", `${earlier.name} ↔ ${later.name}`));
      const fields = el("fieldset");
      fields.append(el("legend", `${later.name} 与 ${earlier.name} 的关系`));
      fields.disabled = !pair.enabled;
      fields.hidden = !pair.enabled;
      detail.append(check("为这两位居民设定关系", pair.enabled, (value) => { pair.enabled = value; fields.disabled = !value; fields.hidden = !value; }));
      const custom = field("自定义关系名（1–32 字）", input(pair.customLabel ?? "", (value) => { pair.customLabel = value; }, 32));
      custom.hidden = pair.label !== "custom";
      fields.append(field("关系标签", select(pair.label, RELATIONSHIP_LABELS, (value) => { pair.label = value; custom.hidden = value !== "custom"; })), custom);
      fields.append(check("显式允许这两位居民发展恋爱关系", pair.allowRomance === true, (value) => { pair.allowRomance = value; }));
      fields.append(el("p", "选择「恋人」仍需亲自勾选；不会因模板或标签而自动同意。", "lv-hint"));
      fields.append(field(`${later.name} 对 ${earlier.name} 的印象`, textarea(pair.impression ?? "", (value) => { pair.impression = value; }, 500)));
      fields.append(field(`${earlier.name} 对 ${later.name} 的印象`, textarea(pair.peerImpression ?? "", (value) => { pair.peerImpression = value; }, 500)));
      fields.append(field("共同往事", textarea(pair.sharedHistory ?? "", (value) => { pair.sharedHistory = value; }, 1000)));
      detail.append(fields); relations.append(detail);
    }
  }
  nameControl.addEventListener("change", refreshRelations);
  refreshRelations(); root.append(relations);
  preview.attach(stage, r.appearance);
  return root;
}

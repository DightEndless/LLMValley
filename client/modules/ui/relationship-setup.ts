import type { ResidentRelationshipLabel, ResidentRelationshipPreset } from "../../../src/types.ts";

export const RELATIONSHIP_LABELS = {
  stranger: "陌生人",
  neighbor: "邻居",
  friend: "朋友",
  family: "家人",
  business_partner: "经营搭档",
  rival: "竞争对手",
  lover: "恋人",
  custom: "自定义",
} as const satisfies Record<ResidentRelationshipLabel, string>;

export interface RelationshipDraft extends ResidentRelationshipPreset {
  enabled: boolean;
}

type RelationshipField = keyof ResidentRelationshipPreset;
type SerializationResult =
  | { ok: true; presets: ResidentRelationshipPreset[] }
  | { ok: false; withId: string; field: RelationshipField; message: string };

const TEXT_FIELDS = [
  { key: "impression", label: "新居民对这位居民的印象", max: 500 },
  { key: "peerImpression", label: "这位居民对新居民的印象", max: 500 },
  { key: "sharedHistory", label: "共同经历", max: 1000 },
] as const;

export function serializeRelationshipPresets(drafts: readonly RelationshipDraft[]): SerializationResult {
  const presets: ResidentRelationshipPreset[] = [];
  const seen = new Set<string>();
  for (const draft of drafts) {
    if (!draft.enabled) continue;
    const invalid = (field: RelationshipField, message: string): SerializationResult =>
      ({ ok: false, withId: draft.withId, field, message });
    if (!draft.withId.trim() || seen.has(draft.withId)) {
      return invalid("withId", "居民信息无效，请重新打开入住窗口。");
    }
    if (!Object.hasOwn(RELATIONSHIP_LABELS, draft.label)) {
      return invalid("label", "请选择有效的关系标签。");
    }
    const allowRomance = draft.allowRomance === true;
    if (draft.label === "lover" && !allowRomance) {
      return invalid("allowRomance", "恋人关系需要显式允许恋爱；请勾选开关，或改选其他关系标签。");
    }
    const preset: ResidentRelationshipPreset = {
      withId: draft.withId,
      label: draft.label,
      allowRomance,
    };
    if (draft.label === "custom") {
      const customLabel = draft.customLabel?.trim() ?? "";
      if (!customLabel || customLabel.length > 32) {
        return invalid("customLabel", "自定义关系名称须为 1–32 字。");
      }
      preset.customLabel = customLabel;
    }
    for (const { key, label, max } of TEXT_FIELDS) {
      const value = draft[key]?.trim();
      if (value && value.length > max) return invalid(key, `${label}最多 ${max} 字。`);
      if (value) preset[key] = value;
    }
    seen.add(draft.withId);
    presets.push(preset);
  }
  return { ok: true, presets };
}

interface ResidentOption {
  id: string;
  name: string;
}

export interface RelationshipSetup {
  setResidents(residents: readonly ResidentOption[]): void;
  getPresets(): ResidentRelationshipPreset[] | null;
  reset(): void;
}

export function createRelationshipSetup(details: HTMLDetailsElement): RelationshipSetup {
  const list = details.querySelector<HTMLElement>("[data-relationship-list]")!;
  const feedback = details.querySelector<HTMLElement>("[data-relationship-feedback]")!;
  const rows = new Map<string, {
    name: string;
    read(): RelationshipDraft;
    controls: Record<RelationshipField, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;
  }>();
  let residents: readonly ResidentOption[] = [];
  let invalidControl: HTMLElement | undefined;

  function clearError(): void {
    feedback.hidden = true;
    feedback.textContent = "";
    invalidControl?.removeAttribute("aria-invalid");
    invalidControl?.removeAttribute("aria-errormessage");
    invalidControl = undefined;
  }

  function setResidents(next: readonly ResidentOption[]): void {
    const drafts = new Map([...rows].map(([id, row]) => [id, row.read()]));
    residents = next;
    rows.clear();
    list.replaceChildren();
    clearError();
    details.open = false;
    for (const resident of residents) {
      if (!resident.id.trim() || rows.has(resident.id)) continue;
      const draft = drafts.get(resident.id);
      const prefix = `${details.id}-${rows.size}`;
      const row = document.createElement("div");
      row.className = "relationship-row";
      const enabled = document.createElement("input");
      enabled.type = "checkbox";
      enabled.id = `${prefix}-enabled`;
      enabled.checked = draft?.enabled ?? false;
      const enableLabel = document.createElement("label");
      enableLabel.className = "checkbox-label";
      enableLabel.htmlFor = enabled.id;
      const name = document.createElement("span");
      name.textContent = `为「${resident.name}」设定关系`;
      enableLabel.append(enabled, name);
      const fields = document.createElement("fieldset");
      fields.className = "relationship-fields";
      const legend = document.createElement("legend");
      legend.textContent = `与「${resident.name}」的关系`;
      fields.append(legend);

      function addField(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, key: string, text: string): HTMLDivElement {
        const field = document.createElement("div");
        field.className = "form-field";
        control.id = `${prefix}-${key}`;
        const label = document.createElement("label");
        label.htmlFor = control.id;
        label.textContent = text;
        field.append(label, control);
        fields.append(field);
        return field;
      }

      const label = document.createElement("select");
      for (const [value, text] of Object.entries(RELATIONSHIP_LABELS)) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        label.append(option);
      }
      label.value = draft?.label ?? "stranger";
      addField(label, "label", "关系标签");
      const customLabel = document.createElement("input");
      customLabel.type = "text";
      customLabel.maxLength = 32;
      customLabel.value = draft?.customLabel ?? "";
      const customField = addField(customLabel, "custom", "自定义关系名称（必填，最多 32 字）");
      const allowRomance = document.createElement("input");
      allowRomance.type = "checkbox";
      allowRomance.id = `${prefix}-romance`;
      allowRomance.checked = draft?.allowRomance === true;
      const romanceLabel = document.createElement("label");
      romanceLabel.className = "checkbox-label";
      romanceLabel.htmlFor = allowRomance.id;
      const romanceText = document.createElement("span");
      romanceText.textContent = "显式允许这两位居民发展恋爱关系";
      romanceLabel.append(allowRomance, romanceText);
      const hint = document.createElement("p");
      hint.id = `${prefix}-romance-hint`;
      hint.className = "relationship-hint";
      hint.textContent = "默认不允许恋爱。选择「恋人」也需亲自勾选；取消后须改选其他标签才能提交。";
      allowRomance.setAttribute("aria-describedby", hint.id);
      fields.append(romanceLabel, hint);
      const textControls = {} as Record<typeof TEXT_FIELDS[number]["key"], HTMLTextAreaElement>;
      for (const { key, label: text, max } of TEXT_FIELDS) {
        const input = document.createElement("textarea");
        input.rows = 2;
        input.maxLength = max;
        input.value = draft?.[key] ?? "";
        addField(input, key, `${text}（可选，最多 ${max} 字）`);
        textControls[key] = input;
      }
      function sync(): void {
        fields.disabled = !enabled.checked;
        fields.hidden = !enabled.checked;
        customField.hidden = label.value !== "custom";
        customLabel.disabled = label.value !== "custom";
        customLabel.setAttribute("aria-required", String(label.value === "custom"));
        allowRomance.setAttribute("aria-required", String(label.value === "lover"));
        enabled.setAttribute("aria-expanded", String(enabled.checked));
      }
      fields.id = `${prefix}-fields`;
      enabled.setAttribute("aria-controls", fields.id);
      enabled.addEventListener("change", sync);
      label.addEventListener("change", sync);
      row.addEventListener("input", clearError);
      row.addEventListener("change", clearError);
      sync();
      row.append(enableLabel, fields);
      list.append(row);
      rows.set(resident.id, {
        name: resident.name,
        controls: { withId: enabled, label, customLabel, allowRomance, ...textControls },
        read: () => ({
          enabled: enabled.checked,
          withId: resident.id,
          label: label.value as ResidentRelationshipLabel,
          customLabel: customLabel.value,
          allowRomance: allowRomance.checked,
          impression: textControls.impression.value,
          peerImpression: textControls.peerImpression.value,
          sharedHistory: textControls.sharedHistory.value,
        }),
      });
    }
    details.hidden = rows.size === 0;
  }

  return {
    setResidents,
    getPresets() {
      clearError();
      const result = serializeRelationshipPresets([...rows.values()].map((row) => row.read()));
      if (result.ok) return result.presets;
      const row = rows.get(result.withId)!;
      feedback.textContent = `与「${row.name}」的关系：${result.message}`;
      feedback.hidden = false;
      details.open = true;
      invalidControl = row.controls[result.field];
      invalidControl.setAttribute("aria-invalid", "true");
      invalidControl.setAttribute("aria-errormessage", feedback.id);
      invalidControl.focus();
      return null;
    },
    reset() {
      rows.clear();
      setResidents(residents);
    },
  };
}
